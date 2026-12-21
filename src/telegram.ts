import type { Alert, AppEnv } from "./types.js";

type FetchLike = typeof fetch;

export type TelegramClient = {
  send(alert: Alert): Promise<void>;
};

const TITLES: Record<string, string> = {
  "VIEWING REQUEST": "📅 VIEWING REQUEST",
  "ROOM REQUEST": "🔎 ROOM REQUEST",
  CONTACT: "💬 CONTACT",
  TM30: "📄 TM30",
  REPAIRS: "🔧 REPAIRS",
  LEASE: "📝 LEASE",
  "MOVE-OUT": "📦 MOVE-OUT",
  "LOW BUDGET": "💸 LOW BUDGET",
  PHOTO: "📷 PHOTO",
  CANCEL: "🚫 CANCEL",
  "CHANGE TIME": "🕑 CHANGE TIME",
};

export function alertTitle(type: string): string {
  return TITLES[type] || type;
}

export function createTelegramClient(env: AppEnv, fetchImpl: FetchLike): TelegramClient {
  return {
    async send(alert) {
      if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
      const buttons: { text: string; callback_data: string }[][] = [];
      if (alert.type === "VIEWING REQUEST") {
        buttons.push([
          { text: "✅ Confirm", callback_data: `ok:${alert.id}` },
          { text: "🕑 Other time", callback_data: `ot:${alert.id}` },
          { text: "❌ Not available", callback_data: `na:${alert.id}` },
        ]);
      }
      buttons.push([{ text: "⏸ Pause 12h", callback_data: `pz:${alert.userId}`.slice(0, 64) }]);
      const response = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: `${alertTitle(alert.type)}\n${alert.body}`.slice(0, 4000),
          reply_markup: { inline_keyboard: buttons },
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Telegram send failed (${response.status}): ${detail.slice(0, 180)}`);
      }
    },
  };
}

export function parseTelegramCallback(data: string):
  | { kind: "confirm" | "other" | "unavailable"; alertId: string }
  | { kind: "pause"; userId: string }
  | null {
  const index = data.indexOf(":");
  if (index <= 0) return null;
  const head = data.slice(0, index);
  const rest = data.slice(index + 1);
  if (!rest) return null;
  if (head === "ok") return { kind: "confirm", alertId: rest };
  if (head === "ot") return { kind: "other", alertId: rest };
  if (head === "na") return { kind: "unavailable", alertId: rest };
  if (head === "pz") return { kind: "pause", userId: rest };
  return null;
}

export async function answerCallback(env: AppEnv, fetchImpl: FetchLike, callbackId: string, text: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text: text.slice(0, 180) }),
  });
}

export async function registerTelegramWebhook(env: AppEnv, fetchImpl: FetchLike, webhookUrl: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const body: Record<string, string> = { url: webhookUrl };
  if (env.TELEGRAM_WEBHOOK_SECRET) body.secret_token = env.TELEGRAM_WEBHOOK_SECRET;
  const response = await fetchImpl(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Telegram setWebhook failed (${response.status}): ${detail.slice(0, 180)}`);
  }
}
