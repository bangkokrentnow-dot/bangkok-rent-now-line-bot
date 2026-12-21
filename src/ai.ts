import { customerSafeText } from "./redact.js";
import type { AppEnv, Lang, RoomCard } from "./types.js";

export type AiAnswer = {
  text: string;
  escalate: boolean;
  /** False when the reply is not fully grounded. Omitted only by older callers. */
  confident?: boolean;
  reason?: string;
  suggestedDraft?: string;
};

export type AiClient = {
  answer(input: { lang: Lang; question: string; rooms: RoomCard[]; secrets: string[] }): Promise<AiAnswer>;
};

type FetchLike = typeof fetch;

const LANG_NAME: Record<Lang, string> = { en: "English", th: "Thai", my: "Burmese" };

export function createAiClient(env: AppEnv, fetchImpl: FetchLike): AiClient {
  return {
    async answer({ lang, question, rooms, secrets }) {
      const provider = chooseProvider(env);
      if (!provider) {
        return { text: "", escalate: true, confident: false, reason: "AI is unavailable" };
      }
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
        "The JSON list is the only verified available rooms.",
        "Reply with one JSON object and no other text:",
        '{"confident":boolean,"reply":string,"reason":string,"suggestedDraft":string}',
        "Set confident to true only when reply is 100% grounded in Verified rooms.",
        "ALWAYS set confident to false when the answer is not fully grounded in those room facts, or the question involves owner negotiation, price or discount, deposit or contract exceptions, an unlisted room, or anything uncertain.",
        "When confident is false, leave reply empty. Put why it is uncertain in reason, and a possible team reply in suggestedDraft.",
        "Do not promise a discount, a viewing time, or a contract term.",
        "Keep reply and suggestedDraft under 500 characters.",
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
      return judgementFromModel(raw, secrets);
    },
  };
}

export function judgementFromModel(raw: string, secrets: string[]): AiAnswer {
  const parsed = parseJudgement(raw);
  if (!parsed || parsed.confident !== true) {
    const draft = parsed?.suggestedDraft || parsed?.reply || raw.replace(/^ESCALATE:?\s*/i, "");
    return {
      text: "",
      escalate: true,
      confident: false,
      reason: clip(parsed?.reason || "The answer is not fully grounded in the posted rooms."),
      suggestedDraft: clip(customerSafeText(String(draft || ""), secrets)),
    };
  }
  const reply = customerSafeText(String(parsed.reply || ""), secrets);
  if (reply.length < 8) {
    return {
      text: "",
      escalate: true,
      confident: false,
      reason: clip(parsed.reason || "The reply was empty after safety checks."),
      suggestedDraft: clip(reply || customerSafeText(String(parsed.suggestedDraft || ""), secrets)),
    };
  }
  return {
    text: reply,
    escalate: false,
    confident: true,
    reason: parsed.reason ? clip(parsed.reason) : undefined,
    suggestedDraft: parsed.suggestedDraft ? clip(customerSafeText(String(parsed.suggestedDraft), secrets)) : undefined,
  };
}

function parseJudgement(raw: string): { confident?: boolean; reply?: string; reason?: string; suggestedDraft?: string } | null {
  const fenced = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(fenced.slice(start, end + 1)) as {
      confident?: boolean;
      reply?: string;
      reason?: string;
      suggestedDraft?: string;
    };
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function clip(value: string): string {
  return value.trim().slice(0, 500);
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
