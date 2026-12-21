import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createAiClient, type AiClient } from "../src/ai.js";
import type { CeoClient } from "../src/ceo.js";
import { createApp, type CreateAppOptions } from "../src/app.js";
import { BotEngine } from "../src/engine.js";
import { buildSampleListings } from "../src/listings/sample.js";
import { createStore } from "../src/store.js";
import type { HandleResult, Inbound, Inventory } from "../src/types.js";

export function testContext(options?: { ai?: AiClient; aiEnabled?: boolean; inventory?: Inventory; ceo?: CeoClient }) {
  let now = new Date("2026-12-21T10:00:00.000Z");
  const store = createStore(null);
  const rooms = options?.inventory?.rooms || buildSampleListings(now);
  const inventory: Inventory = options?.inventory || { rooms, source: "sample", configured: false };
  const engine = new BotEngine({
    store,
    clock: () => now,
    getInventory: async () => inventory,
    ai: options?.ai || { async answer() { return { text: "", escalate: true }; } },
    aiEnabled: () => options?.aiEnabled ?? false,
    ceo: options?.ceo,
  });
  return {
    engine,
    store,
    now: () => now,
    setNow(date: Date) {
      now = date;
    },
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

export function inbound(userId: string, extra: Partial<Inbound> = {}): Inbound {
  return {
    channel: "sim",
    sourceType: "user",
    sourceId: userId,
    userId,
    type: "text",
    text: "",
    ...extra,
  };
}

export function textOf(result: HandleResult): string {
  return result.messages
    .map((message) => (message.type === "text" ? message.text : message.cards.map((card) => `${card.condoName} ${card.price} ${card.note}`).join(" ")))
    .join("\n");
}

export async function chooseLanguage(engine: BotEngine, userId: string, lang: "en" | "th" | "my" = "en") {
  return engine.handle(inbound(userId, { type: "postback", postbackData: `action=lang&lang=${lang}` }));
}

export async function listen(app: ReturnType<typeof createApp>): Promise<{ server: Server; base: string }> {
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, "127.0.0.1", () => resolve(started));
  });
  const address = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${address.port}` };
}

export function memoryApp(options: CreateAppOptions = {}) {
  return createApp({
    env: {},
    store: createStore(null),
    dataFile: null,
    fetchImpl: async () => new Response("{}", { status: 200 }),
    ...options,
  });
}

export { createAiClient };
