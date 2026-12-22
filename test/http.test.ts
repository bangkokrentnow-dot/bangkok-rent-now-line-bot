import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { createApp } from "../src/app.js";
import type { BotEngine } from "../src/engine.js";
import { createStore, type Store } from "../src/store.js";
import { listen } from "./helpers.js";

function sign(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest("base64");
}

describe("http app", () => {
  it("verifies the LINE signature and does not quote sample rooms on the live webhook", async () => {
    const calls: { url: string; body: string }[] = [];
    const app = createApp({
      env: { LINE_CHANNEL_SECRET: "test-secret", LINE_CHANNEL_ACCESS_TOKEN: "test-token" },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input, init) => {
        calls.push({ url: String(input), body: String(init?.body || "") });
        return new Response("{}", { status: 200 });
      },
    });
    const logs: string[] = [];
    const originalLog = console.log;
    console.log = (...args: unknown[]) => {
      const line = args.map((item) => String(item)).join(" ");
      if (line.startsWith("[line-webhook]")) logs.push(line);
      originalLog(...args);
    };
    const { server, base } = await listen(app);
    try {
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      const missing = await fetch(`${base}/api/webhook/line`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      assert.equal(missing.status, 401);
      assert.equal(logs.at(-1), "[line-webhook] signature=fail events=0 replied=0");

      const payload = JSON.stringify({
        events: [
          {
            type: "postback",
            replyToken: "reply-1",
            webhookEventId: "evt-1",
            source: { type: "user", userId: "U-live" },
            postback: { data: "action=lang&lang=en" },
          },
          {
            type: "message",
            replyToken: "reply-2",
            webhookEventId: "evt-2",
            source: { type: "user", userId: "U-live" },
            message: { type: "text", id: "m-2", text: "Asoke 1BR 20k" },
          },
        ],
      });
      const ok = await fetch(`${base}/api/webhook/line`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-line-signature": sign("test-secret", payload) },
        body: payload,
      });
      assert.equal(ok.status, 200);
      const passed = logs.at(-1) || "";
      assert.match(passed, /^\[line-webhook\] signature=pass events=2 replied=[1-9]\d*$/);
      assert.equal(passed.includes("U-live"), false);
      assert.equal(passed.includes("test-secret"), false);
      const replies = calls.filter((call) => call.url.includes("/message/reply")).map((call) => call.body).join("\n");
      assert.match(replies, /I'll reply in English/);
      assert.match(replies, /live room list isn't connected/i);
      assert.equal(replies.includes("Quintara"), false);
      assert.equal(replies.includes("19,000"), false);
      assert.equal(replies.includes("CANARY-OWNER"), false);

      const tampered = await fetch(`${base}/api/webhook/line`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-line-signature": sign("test-secret", payload) },
        body: payload.replace("Asoke", "Thong Lo"),
      });
      assert.equal(tampered.status, 401);
      assert.equal(logs.at(-1), "[line-webhook] signature=fail events=2 replied=0");
    } finally {
      console.log = originalLog;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("renders the desk and protects it when an admin token is set", async () => {
    const open = createApp({
      env: {},
      store: createStore(null),
      dataFile: null,
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    const openServer = await listen(open);
    try {
      const page = await fetch(`${openServer.base}/`);
      const html = (await page.text()).toLowerCase();
      assert.match(html, /bangkok rent now/);
      assert.match(html, /\/api\/webhook\/line/);
      assert.match(html, /ai auto-reply/);
      assert.match(html, /find a room/);
      assert.match(html, /book a viewing/);
      assert.match(html, /pause 12h/);
      assert.equal(html.includes("telegram"), false);
      const deskJs = await (await fetch(`${openServer.base}/app.js`)).text();
      assert.match(deskJs, /Confirm/);
      assert.match(deskJs, /Other time/);
      assert.match(deskJs, /Not available/);
      assert.match(deskJs, /Pause 12h/);
      assert.match(deskJs, /Not a slip/);
      assert.equal(deskJs.toLowerCase().includes("telegram"), false);
      assert.match(deskJs, /CEO Bot Escalation/);
      assert.match(deskJs, /Not configured/);
      const gone = await fetch(`${openServer.base}/api/webhook/telegram`, { method: "POST", body: "{}" });
      assert.equal(gone.status, 404);
      const css = (await (await fetch(`${openServer.base}/app.css`)).text()).toLowerCase();
      assert.match(css, /#f6f0e6/);
      assert.match(css, /#5c3b2e/);
      assert.match(css, /#c4a15a/);
      const status = await (await fetch(`${openServer.base}/api/admin/status`)).json();
      assert.equal(status.connections.sheet.source, "sample");
      assert.equal(status.connections.ceo.configured, false);
      assert.equal(status.aiAutoReply, false);
      assert.equal(JSON.stringify(status).includes("test-secret"), false);

      const sim = await fetch(`${openServer.base}/api/admin/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: "sim-desk", postback: "action=lang&lang=en" }),
      });
      const chosen = await sim.json();
      assert.match(JSON.stringify(chosen.messages), /English/);
      const search = await fetch(`${openServer.base}/api/admin/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: "sim-desk", text: "Phrom Phong 1BR 30k" }),
      });
      const found = await search.json();
      const customer = JSON.stringify({ messages: found.messages, lineMessages: found.lineMessages });
      assert.match(customer, /Life One|Quintara/);
      assert.equal(customer.includes("CANARY-OWNER"), false);
      assert.equal(customer.includes("099-000-0000"), false);
      assert.equal(customer.includes("12/345"), false);
      assert.equal(found.demo, true);
    } finally {
      await new Promise((resolve) => openServer.server.close(resolve));
    }

    const locked = createApp({
      env: { ADMIN_TOKEN: "desk-token", LINE_CHANNEL_SECRET: "super-secret-value" },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    const lockedServer = await listen(locked);
    try {
      const denied = await fetch(`${lockedServer.base}/api/admin/status`);
      assert.equal(denied.status, 401);
      const health = await fetch(`${lockedServer.base}/api/health`);
      assert.equal(health.status, 200);
      const badLogin = await fetch(`${lockedServer.base}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "nope" }),
      });
      assert.equal(badLogin.status, 401);
      const login = await fetch(`${lockedServer.base}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "desk-token" }),
      });
      assert.equal(login.status, 200);
      const cookie = login.headers.get("set-cookie") || "";
      const status = await fetch(`${lockedServer.base}/api/admin/status`, { headers: { cookie } });
      assert.equal(status.status, 200);
      const body = await status.text();
      assert.equal(body.includes("super-secret-value"), false);
      assert.equal(body.includes("desk-token"), false);
      assert.equal(body.toLowerCase().includes("telegram"), false);
    } finally {
      await new Promise((resolve) => lockedServer.server.close(resolve));
    }
  });

  it("pushes a group reminder only with the reminder secret or admin token", async () => {
    const calls: { url: string; body: string }[] = [];
    const app = createApp({
      env: {
        ADMIN_TOKEN: "desk-token",
        REMINDER_API_SECRET: "reminder-secret",
        LINE_CHANNEL_ACCESS_TOKEN: "line-token",
      },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input, init) => {
        calls.push({ url: String(input), body: String(init?.body || "") });
        return new Response("{}", { status: 200 });
      },
    });
    const { server, base } = await listen(app);
    const post = (body: unknown, authorization?: string) =>
      fetch(`${base}/api/admin/push-group`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(authorization ? { authorization } : {}),
        },
        body: JSON.stringify(body),
      });
    try {
      const denied = await post({ groupId: "G-rent", text: "Rent is due" });
      assert.equal(denied.status, 401);
      assert.deepEqual(await denied.json(), { error: "unauthorized" });
      const wrong = await post({ groupId: "G-rent", text: "Rent is due" }, "Bearer nope");
      assert.equal(wrong.status, 401);
      const status = await fetch(`${base}/api/admin/status`, {
        headers: { authorization: "Bearer reminder-secret" },
      });
      assert.equal(status.status, 401);

      const textOnly = await post({ groupId: "G-rent", text: "Rent is due" }, "Bearer reminder-secret");
      assert.equal(textOnly.status, 200);
      assert.deepEqual(await textOnly.json(), { ok: true, groupId: "G-rent", sent: 1 });
      const withImage = await post(
        { groupId: "G-rent", text: "Rent is due", imageUrl: "https://example.com/qr.png" },
        "Bearer reminder-secret",
      );
      assert.equal(withImage.status, 200);
      assert.deepEqual(await withImage.json(), { ok: true, groupId: "G-rent", sent: 2 });
      const admin = await post({ groupId: "G-rent", text: "Rent is due" }, "Bearer desk-token");
      assert.equal(admin.status, 200);

      const missingGroup = await post({ text: "Rent is due" }, "Bearer reminder-secret");
      assert.equal(missingGroup.status, 400);
      const httpImage = await post(
        { groupId: "G-rent", imageUrl: "http://example.com/qr.png" },
        "Bearer reminder-secret",
      );
      assert.equal(httpImage.status, 400);
      const pushes = calls.filter((call) => call.url.includes("/message/push"));
      assert.equal(pushes.length, 3);
      assert.match(pushes[1]?.body || "", /https:\/\/example.com\/qr.png/);
      assert.equal(pushes.some((call) => call.body.includes("line-token")), false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("returns LINE message content only when the reminder secret or admin token is present", async () => {
    const app = createApp({
      env: {
        ADMIN_TOKEN: "desk-token",
        REMINDER_API_SECRET: "reminder-secret",
        LINE_CHANNEL_ACCESS_TOKEN: "line-token",
      },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.includes("/message/msg-1/content")) {
          assert.equal(String((init?.headers as Record<string, string>).authorization), "Bearer line-token");
          return new Response(Buffer.from("slip-bytes"), { status: 200, headers: { "content-type": "image/jpeg" } });
        }
        return new Response("{}", { status: 200 });
      },
    });
    const { server, base } = await listen(app);
    try {
      const denied = await fetch(`${base}/api/admin/line-content/msg-1`);
      assert.equal(denied.status, 401);
      const status = await fetch(`${base}/api/admin/status`, { headers: { authorization: "Bearer reminder-secret" } });
      assert.equal(status.status, 401);
      const ok = await fetch(`${base}/api/admin/line-content/msg-1`, {
        headers: { authorization: "Bearer reminder-secret" },
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.headers.get("content-type"), "image/jpeg");
      assert.equal(await ok.text(), "slip-bytes");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("marks a payment slip from the desk and keeps the status", async () => {
    const calls: string[] = [];
    const app = createApp({
      env: { LINE_CHANNEL_ACCESS_TOKEN: "test-token" },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input) => {
        calls.push(String(input));
        return new Response("{}", { status: 200 });
      },
    });
    const engine = app.locals.engine as BotEngine;
    const store = app.locals.store as Store;
    await engine.handle({
      channel: "line",
      sourceType: "group",
      sourceId: "G-desk",
      userId: "staff",
      type: "image",
      imageId: "slip-desk",
    });
    const slip = store.groups()[0]?.slips[0];
    assert.ok(slip);
    const { server, base } = await listen(app);
    try {
      const bad = await fetch(`${base}/api/admin/groups/G-desk/slips/${slip.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verdict: "maybe" }),
      });
      assert.equal(bad.status, 400);
      const marked = await fetch(`${base}/api/admin/groups/G-desk/slips/${slip.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verdict: "paid" }),
      });
      assert.equal(marked.status, 200);
      const body = await marked.json();
      assert.equal(body.ok, true);
      assert.match(JSON.stringify(body.messages), /Marked the latest photo as paid/);
      assert.equal(store.groups()[0]?.slips[0]?.status, "paid");
      assert.equal(calls.some((url) => url.includes("/message/push")), true);
      const again = await fetch(`${base}/api/admin/groups/G-desk/slips/${slip.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ verdict: "not_slip" }),
      });
      assert.equal(again.status, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
