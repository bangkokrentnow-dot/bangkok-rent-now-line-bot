const state = {
  tab: "setup",
  status: null,
  filter: "all",
  userId: localStorage.getItem("brn-sim-user") || "sim-owner",
  paused: false,
  groups: [],
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (response.status === 401) {
    $("#login").classList.remove("hidden");
    throw new Error("unauthorized");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function money(value) {
  if (value == null) return "—";
  return `฿${Number(value).toLocaleString("en-US")}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showTab(name) {
  state.tab = name;
  $$(".tab").forEach((button) => button.classList.toggle("active", button.dataset.tab === name));
  $$(".panel").forEach((panel) => panel.classList.toggle("active", panel.id === name));
  if (name === "alerts") loadAlerts();
  if (name === "rooms") loadRooms();
  if (name === "setup") loadStatus();
}

async function loadStatus() {
  const status = await api("/api/admin/status");
  state.status = status;
  const origin = location.origin;
  $("#webhook-url").textContent = `${origin}${status.webhookPath}`;
  const lineOn = status.connections.line.secret && status.connections.line.token;
  const sheet = status.connections.sheet;
  const cards = [
    ["LINE", lineOn, lineOn ? "Secret and token are set" : "Add the channel secret and access token"],
    ["Google Sheet", sheet.configured && !sheet.error, sheet.configured ? `${sheet.source} · ${sheet.visible} visible` : "Sample list in the simulator"],
    ["AI", status.aiConfigured, status.aiConfigured ? status.connections.ai.provider : "No API key yet"],
    ["CEO Bot Escalation", Boolean(status.connections.ceo?.configured), status.connections.ceo?.configured ? "Configured" : "Not configured"],
  ];
  $("#status-grid").innerHTML = cards
    .map(
      ([label, on, detail]) =>
        `<article class="card status"><h3><span class="dot ${on ? "on" : ""}"></span>${label}</h3><p class="fine">${escapeHtml(detail)}</p></article>`,
    )
    .join("");
  const desired = status.aiAutoReplySetting === null ? status.aiConfigured : status.aiAutoReplySetting === true;
  $("#ai-toggle").setAttribute("aria-checked", desired ? "true" : "false");
  $("#ai-note").textContent = status.aiAutoReply
    ? "On. Free-text questions are answered from the posted room list."
    : status.aiAutoReplySetting
      ? "Waiting for an API key. Questions go to the team for now."
      : "Off. Free-text questions raise a team alert instead of an AI answer.";
  $("#mode-pill").textContent = status.adminProtected ? "Desk locked" : "Demo mode · set ADMIN_TOKEN";
}

async function loadAlerts() {
  const [{ alerts }, { customers }, { groups }] = await Promise.all([
    api("/api/admin/alerts"),
    api("/api/admin/customers"),
    api("/api/admin/groups"),
  ]);
  state.groups = groups;
  const shown = alerts.filter((alert) => state.filter === "all" || alert.type === state.filter);
  $("#alert-list").innerHTML = shown.length
    ? shown.map(renderAlert).join("")
    : `<article class="card"><p>No requests in this filter yet.</p></article>`;
  $("#customer-list").innerHTML = customers.length
    ? customers
        .map((customer) => {
          const paused = customer.pausedUntil && new Date(customer.pausedUntil) > new Date();
          return `<article class="customer">
            <div class="row-between"><strong>${escapeHtml(customer.id)}</strong><span class="tag">${escapeHtml(customer.relationship || "new")}</span></div>
            <p class="fine">${escapeHtml(customer.language || "no language")} · ${escapeHtml(customer.flow || "idle")}${paused ? ` · paused until ${escapeHtml(new Date(customer.pausedUntil).toLocaleString())}` : ""}</p>
            <button type="button" data-pause="${escapeHtml(customer.id)}" data-on="${paused ? "0" : "1"}">${paused ? "Resume" : "Pause 12h"}</button>
          </article>`;
        })
        .join("")
    : `<article class="card"><p>No customer chats yet.</p></article>`;
}

function pendingSlip(alert) {
  const groupId = alert.payload?.groupId;
  const slipId = alert.payload?.slipId;
  if (!alert.payload?.slip || !groupId || !slipId) return null;
  const group = (state.groups || []).find((item) => item.id === groupId);
  const slip = group?.slips?.find((item) => item.id === slipId);
  if (!slip || slip.status !== "pending") return null;
  return { groupId, slipId };
}

function slipActions(groupId, slipId) {
  return `<div class="actions">
    <button type="button" class="gold" data-slip-group="${escapeHtml(groupId)}" data-slip="${escapeHtml(slipId)}" data-verdict="paid">Paid</button>
    <button type="button" data-slip-group="${escapeHtml(groupId)}" data-slip="${escapeHtml(slipId)}" data-verdict="not_slip">Not a slip</button>
  </div>`;
}

function renderAlert(alert) {
  const viewing = alert.type === "VIEWING REQUEST" && alert.status === "open";
  const slip = pendingSlip(alert);
  const actions = viewing
    ? `<div class="actions">
        <button type="button" class="gold" data-act="confirm" data-id="${escapeHtml(alert.id)}">Confirm</button>
        <button type="button" data-act="other-time" data-id="${escapeHtml(alert.id)}">Other time</button>
        <button type="button" data-act="not-available" data-id="${escapeHtml(alert.id)}">Not available</button>
      </div>`
    : slip
      ? slipActions(slip.groupId, slip.slipId)
      : "";
  return `<article class="alert">
    <div class="alert-head"><h3>${escapeHtml(alert.title)}</h3><span class="tag">${escapeHtml(alert.status)}</span></div>
    <p class="fine">${escapeHtml(alert.userId)} · ${escapeHtml(new Date(alert.createdAt).toLocaleString())}${alert.profileMissing ? " · profile missing" : ""}</p>
    <p>${escapeHtml(alert.body)}</p>
    ${actions}
    <button type="button" data-pause="${escapeHtml(alert.userId)}" data-on="1">Pause 12h</button>
  </article>`;
}

async function loadRooms() {
  const [{ source, configured, error, lineQuotesSample, rooms }, { groups }] = await Promise.all([
    api("/api/admin/rooms"),
    api("/api/admin/groups"),
  ]);
  $("#rooms-banner").innerHTML = source === "sample"
    ? `<h2>Sample listings</h2><p>These rooms power the simulator. The live LINE webhook will not quote them until the Google Sheet is connected${lineQuotesSample ? " (sample quotes are currently allowed on LINE)" : ""}.</p>`
    : `<h2>Live sheet</h2><p>${configured ? "Connected" : "Not connected"}${error ? ` · ${escapeHtml(error)}` : ""}. Customers see Available rooms with a Facebook post. A Posted Date limits that to 30 days, or 60 days above ฿30,000.</p>`;
  $("#room-list").innerHTML = rooms
    .map((room) => {
      const visible = room.visibility?.visible;
      return `<article class="room ${visible ? "" : "muted"}">
        <div class="room-top"><div><h3>${escapeHtml(room.condoName)}</h3><p class="fine">${escapeHtml(room.station || "Bangkok")} · ${escapeHtml(room.layout || "layout not stated")} · ${escapeHtml(room.sqm || "—")} sqm</p></div><div class="price-lg">${money(room.price)}</div></div>
        <p><span class="tag ${visible ? "show" : "hide"}">${visible ? "Shown to customers" : "Hidden"}</span> ${escapeHtml(room.visibility?.reason || "")} · ${escapeHtml(room.code)}</p>
        ${room.myPostLink ? `<p><a href="${escapeHtml(room.myPostLink)}" target="_blank" rel="noreferrer">Facebook post</a></p>` : ""}
        <details><summary>Team only · owner contact</summary><p>${escapeHtml(room.ownerAgent || "—")}<br>${escapeHtml(room.contact || "No contact on the row")}</p><p class="fine">${escapeHtml(room.remark || "")}</p></details>
      </article>`;
    })
    .join("");
  $("#group-list").innerHTML = groups.length
    ? groups
        .map(
          (group) => `<article class="group">
            <h3>${escapeHtml(group.condo || "Tenant group")} ${escapeHtml(group.unit || "")}</h3>
            <p class="fine">${escapeHtml(group.id)}</p>
            <p>Amount ${escapeHtml(group.rent?.amount || "—")} · due ${escapeHtml(group.rent?.due || "—")} · pay ${escapeHtml(group.rent?.pay || "—")}</p>
            <p class="fine">Start ${escapeHtml(group.rent?.start || "—")} · end ${escapeHtml(group.rent?.end || "—")} · ${escapeHtml(group.rent?.name || "no name")} · ${escapeHtml(group.rent?.lang || "en")}</p>
            <p>Bank: ${escapeHtml(group.bank || "—")} · QR: ${group.qrImageId ? "saved" : "none"}</p>
            <p class="fine">Tenants ${escapeHtml((group.tenants || []).join(", ") || "—")}<br>Owners ${escapeHtml((group.owners || []).join(", ") || "—")}</p>
            ${renderSlips(group)}
          </article>`,
        )
        .join("")
    : `<article class="card"><p>No tenant group commands yet. In the room group, send #room, #rent, #bank, #qr, #tenant, or #owner. Mark a payment photo Paid or Not a slip here.</p></article>`;
}

function renderSlips(group) {
  const slips = group.slips || [];
  if (!slips.length) return `<p class="fine">Slips: none</p>`;
  return slips
    .map((slip) => {
      const when = slip.at ? new Date(slip.at).toLocaleString() : "";
      const actions = slip.status === "pending" ? slipActions(group.id, slip.id) : "";
      return `<div class="slip"><p class="fine">Slip · ${escapeHtml(slip.status)} · ${escapeHtml(when)}</p>${actions}</div>`;
    })
    .join("");
}

function addBubble(className, node) {
  const thread = $("#thread");
  const bubble = document.createElement("div");
  bubble.className = `bubble ${className}`;
  if (typeof node === "string") bubble.textContent = node;
  else bubble.append(node);
  thread.append(bubble);
  const pin = () => {
    thread.scrollTop = thread.scrollHeight;
  };
  pin();
  requestAnimationFrame(pin);
}

function renderMessages(messages, who) {
  for (const message of messages) {
    if (message.type === "text") addBubble(who, message.text);
    else {
      const wrap = document.createElement("div");
      wrap.className = "cards";
      for (const card of message.cards || []) {
        const article = document.createElement("article");
        article.className = "room-card";
        article.innerHTML = `<div class="band"><strong>${escapeHtml(card.condoName)}</strong><div class="price">${money(card.price)} / month</div></div><div class="body"><div>${escapeHtml([card.station, card.layout, card.sqm ? `${card.sqm} sqm` : ""].filter(Boolean).join(" · "))}</div>${card.note ? `<p>${escapeHtml(card.note)}</p>` : ""}${card.postLink ? `<p><a href="${escapeHtml(card.postLink)}" target="_blank" rel="noreferrer">View post</a></p>` : ""}<p><button type="button" data-postback="action=viewing&room=${encodeURIComponent(card.code)}">Book a viewing</button></p></div>`;
        wrap.append(article);
      }
      addBubble(who, wrap);
    }
  }
  const last = [...messages].reverse().find((message) => message.quickReplies?.length);
  const quick = $("#quick");
  quick.innerHTML = "";
  for (const reply of last?.quickReplies || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = reply.label;
    button.dataset.postback = reply.data;
    quick.append(button);
  }
}

function renderTeam(alerts) {
  const box = $("#team-preview");
  if (!alerts?.length) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `<div class="team"><strong>Team only — not sent to the customer</strong>\n${alerts
    .map((alert) => `${alert.title}\n${alert.body}`)
    .join("\n\n")}</div>`;
}

async function simulate(body, inboundLabel) {
  if (inboundLabel) addBubble("in", inboundLabel);
  const data = await api("/api/admin/simulate", {
    method: "POST",
    body: JSON.stringify({ userId: state.userId, ...body }),
  });
  renderMessages(data.messages || [], "out");
  renderTeam(data.alerts || []);
  const chat = data.chat || {};
  $("#sim-meta").textContent = `${chat.language || "choose a language"} · ${chat.relationship || "new"}${chat.flow ? ` · ${chat.flow}` : ""}${data.demo ? " · sample rooms" : ""}`;
}

function setUser(id) {
  state.userId = id;
  localStorage.setItem("brn-sim-user", id);
  $("#thread").innerHTML = "";
  $("#quick").innerHTML = "";
  $("#team-preview").innerHTML = "";
  $("#sim-meta").textContent = "New customer";
}

$$(".tab").forEach((button) => button.addEventListener("click", () => showTab(button.dataset.tab)));
$$("#alert-filters .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.filter = chip.dataset.filter || "all";
    $$("#alert-filters .chip").forEach((item) => item.classList.toggle("active", item === chip));
    loadAlerts();
  });
});

$("#copy-webhook").addEventListener("click", async () => {
  const url = $("#webhook-url").textContent;
  try {
    await navigator.clipboard.writeText(url);
    $("#copy-note").textContent = "Copied.";
  } catch {
    $("#copy-note").textContent = url;
  }
});

$("#ai-toggle").addEventListener("click", async () => {
  const on = $("#ai-toggle").getAttribute("aria-checked") !== "true";
  await api("/api/admin/settings", { method: "POST", body: JSON.stringify({ aiAutoReply: on }) });
  await loadStatus();
});

$("#install-menu").addEventListener("click", async () => {
  $("#setup-note").textContent = "Installing the rich menu…";
  try {
    const result = await api("/api/admin/line/rich-menu", { method: "POST", body: "{}" });
    $("#setup-note").textContent = `Rich menu installed (${result.richMenuId}).`;
  } catch (error) {
    $("#setup-note").textContent = error.message;
  }
});

$("#refresh-sheet").addEventListener("click", async () => {
  try {
    const result = await api("/api/admin/listings/refresh", { method: "POST", body: "{}" });
    $("#setup-note").textContent = `Sheet refreshed · ${result.count} rows · ${result.source}`;
    await loadStatus();
  } catch (error) {
    $("#setup-note").textContent = error.message;
  }
});

$("#composer").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("#composer-text");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  await simulate({ text }, text);
});

$("#send-photo").addEventListener("click", () => simulate({ image: true }, "[photo]"));
$("#sim-reset").addEventListener("click", async () => {
  const id = `sim-${Date.now()}`;
  setUser(id);
  await simulate({ reset: true, follow: true }, "");
});

$("#sim-rel").addEventListener("change", async () => {
  await api(`/api/admin/customers/${encodeURIComponent(state.userId)}/relationship`, {
    method: "POST",
    body: JSON.stringify({ relationship: $("#sim-rel").value }),
  });
});

$("#sim-pause").addEventListener("click", async () => {
  state.paused = !state.paused;
  await api(`/api/admin/customers/${encodeURIComponent(state.userId)}/pause`, {
    method: "POST",
    body: JSON.stringify({ paused: state.paused }),
  });
  $("#sim-pause").textContent = state.paused ? "Resume chat" : "Pause 12h";
});

document.body.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.postback) {
    await simulate({ postback: button.dataset.postback }, button.textContent.trim());
    return;
  }
  if (button.dataset.slip && button.dataset.verdict) {
    const note = button.dataset.verdict === "paid" ? "Marked paid." : "Marked as not a slip.";
    try {
      await api(
        `/api/admin/groups/${encodeURIComponent(button.dataset.slipGroup)}/slips/${encodeURIComponent(button.dataset.slip)}`,
        { method: "POST", body: JSON.stringify({ verdict: button.dataset.verdict }) },
      );
      $("#alert-note").textContent = note;
      $("#group-note").textContent = note;
    } catch (error) {
      $("#alert-note").textContent = error.message;
      $("#group-note").textContent = error.message;
    }
    await loadAlerts();
    if (state.tab === "rooms") await loadRooms();
    return;
  }
  if (button.dataset.act && button.dataset.id) {
    const result = await api(`/api/admin/alerts/${button.dataset.id}/${button.dataset.act}`, { method: "POST", body: "{}" });
    const preview = (result.messages || [])
      .map((message) =>
        message.type === "text"
          ? message.text
          : (message.cards || []).map((card) => `${card.condoName} · ${money(card.price)}`).join("\n"),
      )
      .filter(Boolean)
      .join("\n\n");
    const note = $("#alert-note");
    note.textContent = preview ? `Sent to the customer:\n${preview}` : "";
    if (preview) note.scrollIntoView({ block: "center" });
    if (result.userId === state.userId && result.messages?.length) renderMessages(result.messages, "out");
    await loadAlerts();
    return;
  }
  if (button.dataset.pause) {
    const turnOn = button.dataset.on !== "0";
    await api(`/api/admin/customers/${encodeURIComponent(button.dataset.pause)}/pause`, {
      method: "POST",
      body: JSON.stringify({ paused: turnOn }),
    });
    await loadAlerts();
  }
});

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = $("#token").value;
  const response = await fetch("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) {
    $("#login-error").hidden = false;
    return;
  }
  $("#login").classList.add("hidden");
  await boot();
});

async function boot() {
  try {
    await loadStatus();
  } catch (error) {
    if (error.message !== "unauthorized") $("#setup-note").textContent = error.message;
  }
}

boot();
