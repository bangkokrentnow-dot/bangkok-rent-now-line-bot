import { createHmac } from "node:crypto";
import type { CustomerDetails } from "./customerDetails.js";
import type { AppEnv, Lang } from "./types.js";

type FetchLike = typeof fetch;

export type CeoEscalation = {
  event: "ai_unsure";
  alertId: string;
  customerId: string;
  customerName: string;
  language: Lang | null;
  message: string;
  reason: string;
  suggestedDraft: string;
  timestamp: string;
};

export type ViewingBookingEvent = {
  eventType: "viewing_booking";
  roomCode: string;
  condoName: string;
  price: number | null;
  location: string;
  preferredTime: string;
  contractLength: string;
  customerDetails: CustomerDetails;
  rawDetailsReply: string;
  lineUserId: string;
  language: Lang | null;
  createdAt: string;
};

export type CeoWebhookEvent = {
  eventType: string;
  [key: string]: unknown;
};

export type CeoClient = {
  notify(event: CeoEscalation): Promise<void>;
  notifyViewing(event: ViewingBookingEvent): Promise<void>;
  notifyEvent(event: CeoWebhookEvent): Promise<void>;
};

export function createCeoClient(env: AppEnv, fetchImpl: FetchLike): CeoClient {
  async function post(payload: unknown): Promise<Response> {
    const rawBody = JSON.stringify(payload);
    const headers: Record<string, string> = { "content-type": "application/json" };
    const secret = env.CEO_BOT_WEBHOOK_SECRET || "";
    if (secret) {
      const t = Math.floor(Date.now() / 1000);
      const v1 = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
      headers["x-brn-signature"] = `t=${t},v1=${v1}`;
    }
    return fetchImpl(env.CEO_BOT_WEBHOOK_URL || "", {
      method: "POST",
      headers,
      body: rawBody,
    });
  }

  return {
    async notify(event) {
      if (!env.CEO_BOT_WEBHOOK_URL) return;
      const response = await post(event);
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`CEO bot webhook failed (${response.status}): ${detail.slice(0, 180)}`);
      }
    },
    async notifyEvent(event) {
      if (!env.CEO_BOT_WEBHOOK_URL) return;
      const response = await post(event);
      if (!response.ok) {
        await response.text().catch(() => "");
        throw new Error(`CEO bot webhook failed (${response.status})`);
      }
    },
    async notifyViewing(event) {
      const room = event.roomCode || "unknown";
      if (!env.CEO_BOT_WEBHOOK_URL) return;
      try {
        const response = await post(event);
        console.log(`[viewing-webhook] room=${room} status=${response.status}`);
        if (!response.ok) {
          await response.text().catch(() => "");
          throw new Error(`CEO bot webhook failed (${response.status})`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("CEO bot webhook failed")) throw error;
        console.log(`[viewing-webhook] room=${room} status=error`);
        throw new Error("CEO bot webhook failed");
      }
    },
  };
}
