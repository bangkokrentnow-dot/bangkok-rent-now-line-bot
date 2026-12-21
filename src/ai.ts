import { customerSafeText } from "./redact.js";
import type { AppEnv, Lang, RoomCard } from "./types.js";

export type AiAnswer = { text: string; escalate: boolean };

export type AiClient = {
  answer(input: { lang: Lang; question: string; rooms: RoomCard[]; secrets: string[] }): Promise<AiAnswer>;
};

type FetchLike = typeof fetch;

const LANG_NAME: Record<Lang, string> = { en: "English", th: "Thai", my: "Burmese" };

export function createAiClient(env: AppEnv, fetchImpl: FetchLike): AiClient {
  return {
    async answer({ lang, question, rooms, secrets }) {
      const provider = chooseProvider(env);
      if (!provider) return { text: "", escalate: true };
      const roomLines = rooms.map((room) => ({
        code: room.code,
        condo: room.condoName,
        priceThb: room.price,
        station: room.station,
        layout: room.layout,
        sqm: room.sqm,
        note: room.note,
        post: room.postLink,
      }));
      const system = [
        "You are the Bangkok Rent Now LINE assistant for a Bangkok condo rental agency.",
        "Be calm, brief, and tenant-friendly.",
        `Reply only in ${LANG_NAME[lang]}.`,
        "Never invent room facts, prices, availability, size, or station.",
        "Never share owner or agent names, phone numbers, LINE IDs, emails, or unit and house numbers.",
        "The JSON list is the only verified available rooms. If a room is not in the list, say you do not have it.",
        "Do not promise a discount, a viewing time, or a contract term.",
        "If the customer wants to negotiate, contact an owner, dispute money, or asks something you cannot verify, start the reply with ESCALATE.",
        "Keep the reply under 500 characters. Plain sentences only.",
        `Verified rooms: ${JSON.stringify(roomLines)}`,
      ].join("\n");
      const response = await fetchImpl(provider.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${provider.key}`,
        },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.2,
          messages: [
            { role: "system", content: system },
            { role: "user", content: question },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`AI request failed (${response.status}): ${detail.slice(0, 180)}`);
      }
      const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const raw = json.choices?.[0]?.message?.content?.trim() || "";
      const escalate = /^ESCALATE\b/i.test(raw);
      const stripped = raw.replace(/^ESCALATE:?\s*/i, "");
      const safe = customerSafeText(stripped, secrets);
      return { text: safe, escalate };
    },
  };
}

function chooseProvider(env: AppEnv): { url: string; key: string; model: string } | null {
  const preferXai = env.AI_PROVIDER === "xai" || (!env.OPENAI_API_KEY && Boolean(env.XAI_API_KEY));
  if (preferXai && env.XAI_API_KEY) {
    return {
      url: "https://api.x.ai/v1/chat/completions",
      key: env.XAI_API_KEY,
      model: env.AI_MODEL || "grok-4",
    };
  }
  if (env.OPENAI_API_KEY) {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      key: env.OPENAI_API_KEY,
      model: env.AI_MODEL || "gpt-4o-mini",
    };
  }
  if (env.XAI_API_KEY) {
    return {
      url: "https://api.x.ai/v1/chat/completions",
      key: env.XAI_API_KEY,
      model: env.AI_MODEL || "grok-4",
    };
  }
  return null;
}
