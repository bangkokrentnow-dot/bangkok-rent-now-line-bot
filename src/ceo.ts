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

export type CeoClient = {
  notify(event: CeoEscalation): Promise<void>;
};

export function createCeoClient(env: AppEnv, fetchImpl: FetchLike): CeoClient {
  return {
    async notify(event) {
      if (!env.CEO_BOT_WEBHOOK_URL) return;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (env.CEO_BOT_WEBHOOK_SECRET) headers.authorization = `Bearer ${env.CEO_BOT_WEBHOOK_SECRET}`;
      const response = await fetchImpl(env.CEO_BOT_WEBHOOK_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(event),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`CEO bot webhook failed (${response.status}): ${detail.slice(0, 180)}`);
      }
    },
  };
}
