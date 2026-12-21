import crypto from "node:crypto";
import type { OutMessage, QuickReply, RoomCard } from "./types.js";

export function signLineBody(secret: string, body: Buffer | string): string {
  return crypto.createHmac("sha256", secret).update(body).digest("base64");
}

export function verifyLineSignature(secret: string, body: Buffer, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = Buffer.from(signLineBody(secret, body));
  const received = Buffer.from(signature);
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

export type LineMessage = Record<string, unknown>;

function clipLabel(label: string): string {
  const chars = [...label];
  return chars.length <= 20 ? label : chars.slice(0, 20).join("");
}

function quickReply(items: QuickReply[] | undefined): Record<string, unknown> | undefined {
  if (!items?.length) return undefined;
  return {
    items: items.slice(0, 13).map((item) => ({
      type: "action",
      action: {
        type: "postback",
        label: clipLabel(item.label),
        data: item.data.slice(0, 300),
        displayText: clipLabel(item.label),
      },
    })),
  };
}

function bubble(card: RoomCard, labels: { view: string; book: string }, hero: string | null): Record<string, unknown> {
  const facts = [card.station, card.layout, card.sqm ? `${card.sqm} sqm` : ""].filter(Boolean).join(" · ");
  const body: Record<string, unknown>[] = [
    {
      type: "box",
      layout: "vertical",
      backgroundColor: "#F3E6C8",
      paddingAll: "14px",
      contents: [
        { type: "text", text: card.condoName, weight: "bold", size: "lg", color: "#3E261C", wrap: true },
        {
          type: "text",
          text: `฿${card.price.toLocaleString("en-US")} / month`,
          weight: "bold",
          size: "md",
          color: "#8A6A2F",
          margin: "sm",
        },
      ],
    },
    {
      type: "text",
      text: facts || "Bangkok",
      size: "sm",
      color: "#6B3E2E",
      wrap: true,
      margin: "lg",
    },
  ];
  if (card.note) {
    body.push({ type: "text", text: card.note, size: "xs", color: "#6B3E2E", wrap: true, margin: "md" });
  }
  body.push({ type: "text", text: `Ref ${card.code}`, size: "xs", color: "#A89070", margin: "md" });
  const image = card.photoUrl || hero;
  const footerButtons: Record<string, unknown>[] = [];
  if (card.postLink) {
    footerButtons.push({
      type: "button",
      style: "link",
      height: "sm",
      action: { type: "uri", label: clipLabel(labels.view), uri: card.postLink },
    });
  }
  footerButtons.push({
    type: "button",
    style: "primary",
    height: "sm",
    color: "#C4A15A",
    action: {
      type: "postback",
      label: clipLabel(labels.book),
      data: `action=viewing&room=${encodeURIComponent(card.code)}`,
      displayText: clipLabel(labels.book),
    },
  });
  const contents: Record<string, unknown> = {
    type: "bubble",
    body: { type: "box", layout: "vertical", backgroundColor: "#FFF9F2", paddingAll: "0px", contents: body },
    footer: { type: "box", layout: "vertical", spacing: "sm", contents: footerButtons },
  };
  if (image) {
    contents.hero = {
      type: "image",
      url: image,
      size: "full",
      aspectRatio: "20:9",
      aspectMode: "cover",
    };
  }
  return contents;
}

export function toLineMessages(
  messages: OutMessage[],
  opts: { heroUrl?: string | null; labels?: { view: string; book: string } } = {},
): LineMessage[] {
  const labels = opts.labels || { view: "View post", book: "Book viewing" };
  const hero = opts.heroUrl && opts.heroUrl.startsWith("https://") ? opts.heroUrl : null;
  const out: LineMessage[] = [];
  for (const message of messages) {
    if (message.type === "text") {
      const line: LineMessage = { type: "text", text: message.text.slice(0, 5000) };
      const reply = quickReply(message.quickReplies);
      if (reply) line.quickReply = reply;
      out.push(line);
      continue;
    }
    const bubbles = message.cards.slice(0, 3).map((card) => bubble(card, labels, hero));
    if (!bubbles.length) continue;
    const contents = bubbles.length === 1 ? bubbles[0] : { type: "carousel", contents: bubbles };
    const line: LineMessage = {
      type: "flex",
      altText: message.altText.slice(0, 400),
      contents,
    };
    const reply = quickReply(message.quickReplies);
    if (reply) line.quickReply = reply;
    out.push(line);
  }
  return out.slice(0, 5);
}

export function buildRichMenu(): Record<string, unknown> {
  const cols = [0, 833, 1667];
  const widths = [833, 834, 833];
  const actions: [string, string][] = [
    ["action=find", "Find a Room"],
    ["action=viewing", "Book a Viewing"],
    ["action=contact", "Contact Agent"],
    ["action=tm30", "TM30"],
    ["action=repairs", "Repairs"],
    ["action=lease", "Lease & Move-out"],
  ];
  return {
    size: { width: 2500, height: 1686 },
    selected: true,
    name: "Bangkok Rent Now",
    chatBarText: "Menu",
    areas: actions.map((item, index) => ({
      bounds: {
        x: cols[index % 3],
        y: Math.floor(index / 3) * 843,
        width: widths[index % 3],
        height: 843,
      },
      action: { type: "postback", data: item[0], displayText: item[1] },
    })),
  };
}

type FetchLike = typeof fetch;

export async function lineReply(
  fetchImpl: FetchLike,
  token: string,
  replyToken: string,
  messages: LineMessage[],
): Promise<void> {
  const response = await fetchImpl("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyToken, messages }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`LINE reply failed (${response.status}): ${detail.slice(0, 240)}`);
  }
}

export async function linePush(
  fetchImpl: FetchLike,
  token: string,
  to: string,
  messages: LineMessage[],
): Promise<void> {
  const response = await fetchImpl("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ to, messages }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`LINE push failed (${response.status}): ${detail.slice(0, 240)}`);
  }
}

export async function installRichMenu(
  fetchImpl: FetchLike,
  token: string,
  image: Buffer,
): Promise<string> {
  const created = await fetchImpl("https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(buildRichMenu()),
  });
  if (!created.ok) {
    const detail = await created.text();
    throw new Error(`Rich menu create failed (${created.status}): ${detail.slice(0, 240)}`);
  }
  const json = (await created.json()) as { richMenuId?: string };
  if (!json.richMenuId) throw new Error("LINE did not return a rich menu id");
  const bytes = new Uint8Array(image.byteLength);
  bytes.set(image);
  const uploaded = await fetchImpl(`https://api-data.line.me/v2/bot/richmenu/${json.richMenuId}/content`, {
    method: "POST",
    headers: { "content-type": "image/png", authorization: `Bearer ${token}` },
    body: bytes,
  });
  if (!uploaded.ok) {
    const detail = await uploaded.text();
    throw new Error(`Rich menu image failed (${uploaded.status}): ${detail.slice(0, 240)}`);
  }
  const linked = await fetchImpl(`https://api.line.me/v2/bot/user/all/richmenu/${json.richMenuId}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
  if (!linked.ok) {
    const detail = await linked.text();
    throw new Error(`Rich menu link failed (${linked.status}): ${detail.slice(0, 240)}`);
  }
  return json.richMenuId;
}

export function lineEventToInbound(event: Record<string, unknown>, channel: "line" | "sim" = "line") {
  const source = (event.source || {}) as Record<string, unknown>;
  const sourceType = source.type === "group" || source.type === "room" ? source.type : "user";
  const sourceId =
    sourceType === "group" ? String(source.groupId || "") : sourceType === "room" ? String(source.roomId || "") : String(source.userId || "");
  if (!sourceId) return null;
  const message = (event.message || {}) as Record<string, unknown>;
  const mention = (message.mention || {}) as { mentionees?: { userId?: string; index?: number; length?: number }[] };
  const text = typeof message.text === "string" ? message.text : "";
  const mentions = (mention.mentionees || []).map((item) => ({
    userId: item.userId,
    label:
      typeof item.index === "number" && typeof item.length === "number"
        ? text.substring(item.index, item.index + item.length)
        : undefined,
  }));
  const base = {
    eventId: typeof event.webhookEventId === "string" ? event.webhookEventId : typeof message.id === "string" ? message.id : undefined,
    channel,
    sourceType: sourceType as "user" | "group" | "room",
    sourceId,
    userId: typeof source.userId === "string" ? source.userId : undefined,
    replyToken: typeof event.replyToken === "string" ? event.replyToken : undefined,
    mentions,
  };
  if (event.type === "follow") return { ...base, type: "follow" as const };
  if (event.type === "postback") {
    const postback = (event.postback || {}) as { data?: string };
    return { ...base, type: "postback" as const, postbackData: postback.data || "" };
  }
  if (event.type === "message") {
    if (message.type === "text") return { ...base, type: "text" as const, text };
    if (message.type === "image") return { ...base, type: "image" as const, imageId: String(message.id || ""), text: "" };
    return { ...base, type: "other" as const, text: "" };
  }
  return null;
}
