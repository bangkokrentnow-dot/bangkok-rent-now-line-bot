import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { createAiClient } from "./ai.js";
import { createCeoClient } from "./ceo.js";
import { BotEngine, type StaffResult } from "./engine.js";
import { t } from "./i18n.js";
import { customerVisible, visibilityOf } from "./listings/search.js";
import { forChannel, ListingsService } from "./listings/sheets.js";
import { installRichMenu, lineEventToInbound, linePush, lineReply, toLineMessages, verifyLineSignature } from "./line.js";
import { createStore, type Store } from "./store.js";
import {
  aiConfigured,
  DEFAULT_SHEET_ID,
  effectiveAi,
  readEnv,
  type AppEnv,
  type Channel,
} from "./types.js";

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type FetchLike = typeof fetch;

export type CreateAppOptions = {
  env?: AppEnv;
  store?: Store;
  clock?: () => Date;
  fetchImpl?: FetchLike;
  dataFile?: string | null;
  publicDir?: string;
};

export function publicBase(req: Request, env: AppEnv): string {
  if (env.PUBLIC_BASE_URL) return env.PUBLIC_BASE_URL.replace(/\/$/, "");
  const host = req.get("x-forwarded-host") || req.get("host") || "localhost";
  const proto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
  return `${proto}://${host}`;
}

function tokenHash(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function readCookie(header: string, name: string): string {
  for (const part of header.split(/;\s*/)) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index) === name) return decodeURIComponent(part.slice(index + 1));
  }
  return "";
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function lineEventCount(body: Buffer): number {
  try {
    const payload = JSON.parse(body.toString("utf8") || "{}") as { events?: unknown };
    return Array.isArray(payload.events) ? payload.events.length : 0;
  } catch {
    return 0;
  }
}

function logLineWebhook(signature: "pass" | "fail", events: number, replied: number): void {
  console.log(`[line-webhook] signature=${signature} events=${events} replied=${replied}`);
}

function asyncRoute(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

export function createApp(opts: CreateAppOptions = {}) {
  const env = opts.env ?? readEnv();
  const clock = opts.clock ?? (() => new Date());
  const fetchImpl = opts.fetchImpl ?? fetch;
  const dataFile = opts.dataFile === undefined ? path.join(projectRoot, "data", "store.json") : opts.dataFile;
  const store = opts.store ?? createStore(dataFile);
  const publicDir = opts.publicDir ?? path.join(projectRoot, "public");
  const listings = new ListingsService(env, fetchImpl, clock);
  const engine = new BotEngine({
    store,
    clock,
    getInventory: async (channel: Channel) => forChannel(await listings.get(), channel, env.ALLOW_SAMPLE_ON_LINE === "true"),
    ai: createAiClient(env, fetchImpl),
    aiEnabled: () => effectiveAi(env, store.settings().aiAutoReply),
    ceo: createCeoClient(env, fetchImpl),
  });

  const app = express();
  app.set("trust proxy", true);
  app.disable("x-powered-by");
  app.locals.engine = engine;
  app.locals.listings = listings;
  app.locals.store = store;

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex");
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "bangkok-rent-now-line-bot", time: clock().toISOString() });
  });

  app.get("/api/webhook/line", (_req, res) => {
    res.json({ ok: true, hint: "LINE sends webhooks with POST. This URL is ready." });
  });

  app.post(
    "/api/webhook/line",
    express.raw({ type: "*/*", limit: "2mb" }),
    asyncRoute(async (req, res) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ""));
      const events = lineEventCount(body);
      if (!env.LINE_CHANNEL_SECRET) {
        logLineWebhook("fail", events, 0);
        res.status(503).json({ ok: false, error: "LINE_CHANNEL_SECRET is not configured" });
        return;
      }
      if (!verifyLineSignature(env.LINE_CHANNEL_SECRET, body, req.get("x-line-signature"))) {
        logLineWebhook("fail", events, 0);
        res.status(401).json({ ok: false, error: "invalid signature" });
        return;
      }
      let payload: { events?: Record<string, unknown>[] };
      try {
        payload = JSON.parse(body.toString("utf8") || "{}") as { events?: Record<string, unknown>[] };
      } catch {
        logLineWebhook("pass", 0, 0);
        res.status(200).json({ ok: true, ignored: true });
        return;
      }
      const base = publicBase(req, env);
      const heroUrl = base.startsWith("https://") ? `${base}/assets/card-hero.png` : null;
      let replied = 0;
      for (const event of payload.events || []) {
        const inbound = lineEventToInbound(event, "line");
        if (!inbound) continue;
        try {
          const result = await engine.handle(inbound);
          if (inbound.replyToken && result.messages.length && env.LINE_CHANNEL_ACCESS_TOKEN) {
            const lang = result.chat?.language || "en";
            const messages = toLineMessages(result.messages, {
              heroUrl,
              labels: { view: t(lang, "view_post"), book: t(lang, "book_viewing") },
            });
            try {
              await lineReply(fetchImpl, env.LINE_CHANNEL_ACCESS_TOKEN, inbound.replyToken, messages);
              replied += messages.length;
            } catch (error) {
              console.error("LINE replyMessage failed", error);
              engine.problems.unshift(error instanceof Error ? error.message.slice(0, 240) : "LINE reply failed");
            }
          } else if (result.messages.length && !env.LINE_CHANNEL_ACCESS_TOKEN) {
            console.error("LINE replyMessage skipped: LINE_CHANNEL_ACCESS_TOKEN is not set");
          }
        } catch (error) {
          console.error("LINE webhook event failed", error);
          engine.problems.unshift(error instanceof Error ? error.message.slice(0, 240) : "line event failed");
        }
      }
      logLineWebhook("pass", (payload.events || []).length, replied);
      res.status(200).json({ ok: true });
    }),
  );

  app.post(
    "/api/admin/login",
    express.json({ limit: "32kb" }),
    (req, res) => {
      if (!env.ADMIN_TOKEN) {
        res.json({ ok: true, open: true });
        return;
      }
      if (req.body?.token !== env.ADMIN_TOKEN) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const secure = req.protocol === "https" ? "; Secure" : "";
      res.setHeader(
        "Set-Cookie",
        `brn_admin=${tokenHash(env.ADMIN_TOKEN)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${secure}`,
      );
      res.json({ ok: true });
    },
  );

  app.use("/api/admin", express.json({ limit: "1mb" }));
  app.use("/api/admin", (req, res, next) => {
    const header = req.get("authorization") || "";
    const pushGroup = req.method === "POST" && (req.path === "/push-group" || req.path === "/api/admin/push-group");
    const lineContent =
      req.method === "GET" && (req.path.startsWith("/line-content/") || req.path.startsWith("/api/admin/line-content/"));
    const reminderRoute = pushGroup || lineContent;
    const reminderOk =
      reminderRoute && Boolean(env.REMINDER_API_SECRET) && header === `Bearer ${env.REMINDER_API_SECRET}`;
    if (reminderOk) {
      next();
      return;
    }
    const cookie = readCookie(req.get("cookie") || "", "brn_admin");
    const adminOk = env.ADMIN_TOKEN
      ? header === `Bearer ${env.ADMIN_TOKEN}` || safeEqual(cookie, tokenHash(env.ADMIN_TOKEN))
      : !reminderRoute;
    if (adminOk) {
      next();
      return;
    }
    res.status(401).json({ error: "unauthorized" });
  });

  app.get(
    "/api/admin/status",
    asyncRoute(async (req, res) => {
      const inventory = await listings.get();
      const visible = inventory.rooms.filter((room) => customerVisible(room, clock())).length;
      res.json({
        webhookPath: "/api/webhook/line",
        publicBase: publicBase(req, env),
        aiAutoReply: effectiveAi(env, store.settings().aiAutoReply),
        aiAutoReplySetting: store.settings().aiAutoReply,
        aiConfigured: aiConfigured(env),
        adminProtected: Boolean(env.ADMIN_TOKEN),
        lineQuotesSample: env.ALLOW_SAMPLE_ON_LINE === "true",
        connections: {
          line: { secret: Boolean(env.LINE_CHANNEL_SECRET), token: Boolean(env.LINE_CHANNEL_ACCESS_TOKEN) },
          sheet: {
            configured: inventory.configured,
            source: inventory.source,
            count: inventory.rooms.length,
            visible,
            error: inventory.error || null,
            spreadsheetId: env.GOOGLE_SHEET_ID || DEFAULT_SHEET_ID,
            tab: env.GOOGLE_SHEET_TAB || "Sheet1",
          },
          ai: {
            configured: aiConfigured(env),
            provider: env.AI_PROVIDER || (env.OPENAI_API_KEY ? "openai" : env.XAI_API_KEY ? "xai" : null),
          },
          ceo: { configured: Boolean(env.CEO_BOT_WEBHOOK_URL) },
        },
        problems: engine.problems,
      });
    }),
  );

  app.post("/api/admin/settings", (req, res) => {
    const value = req.body?.aiAutoReply;
    store.settings().aiAutoReply = value === null ? null : Boolean(value);
    store.save();
    res.json({
      ok: true,
      aiAutoReply: effectiveAi(env, store.settings().aiAutoReply),
      aiAutoReplySetting: store.settings().aiAutoReply,
    });
  });

  app.get(
    "/api/admin/alerts",
    asyncRoute(async (_req, res) => {
      await engine.sweep();
      res.json({ alerts: store.alerts() });
    }),
  );

  app.post(
    "/api/admin/alerts/:id/confirm",
    asyncRoute(async (req, res) => {
      const result = await engine.confirmViewing(req.params.id);
      await pushToLine(result, req);
      res.status(result.ok ? 200 : 404).json(result);
    }),
  );
  app.post(
    "/api/admin/alerts/:id/other-time",
    asyncRoute(async (req, res) => {
      const result = await engine.otherTime(req.params.id);
      await pushToLine(result, req);
      res.status(result.ok ? 200 : 404).json(result);
    }),
  );
  app.post(
    "/api/admin/alerts/:id/not-available",
    asyncRoute(async (req, res) => {
      const result = await engine.notAvailable(req.params.id);
      await pushToLine(result, req);
      res.status(result.ok ? 200 : 404).json(result);
    }),
  );

  app.get("/api/admin/customers", (_req, res) => {
    res.json({
      customers: store.chats().map((chat) => ({
        id: chat.id,
        channel: chat.channel,
        language: chat.language,
        relationship: chat.relationship,
        pausedUntil: chat.pausedUntil,
        flow: chat.flow,
        updatedAt: chat.updatedAt,
      })),
    });
  });

  app.get("/api/admin/customers/:id", (req, res) => {
    const chat = store.getChat(req.params.id);
    if (!chat) {
      res.json({ chat: null });
      return;
    }
    res.json({
      chat: {
        id: chat.id,
        channel: chat.channel,
        language: chat.language,
        relationship: chat.relationship,
        pausedUntil: chat.pausedUntil,
        flow: chat.flow,
        profile: chat.profile,
        transcript: chat.transcript,
        updatedAt: chat.updatedAt,
      },
    });
  });

  app.post("/api/admin/customers/:id/pause", (req, res) => {
    const chat = engine.setPaused(req.params.id, req.body?.paused !== false);
    res.json({ ok: true, pausedUntil: chat.pausedUntil });
  });

  app.post("/api/admin/customers/:id/relationship", (req, res) => {
    const relationship = req.body?.relationship;
    if (relationship !== "new" && relationship !== "existing" && relationship !== "tenant") {
      res.status(400).json({ error: "relationship must be new, existing, or tenant" });
      return;
    }
    const chat = engine.setRelationship(req.params.id, relationship);
    res.json({ ok: true, relationship: chat.relationship });
  });

  app.get(
    "/api/admin/rooms",
    asyncRoute(async (_req, res) => {
      const inventory = await listings.get();
      res.json({
        source: inventory.source,
        configured: inventory.configured,
        error: inventory.error || null,
        lineQuotesSample: env.ALLOW_SAMPLE_ON_LINE === "true",
        rooms: inventory.rooms.map((room) => ({
          code: room.code,
          condoName: room.condoName,
          price: room.price,
          station: room.station,
          layout: room.layout,
          sqm: room.sqm,
          status: room.status,
          myPostLink: room.myPostLink,
          ownerAgent: room.ownerAgent,
          contact: room.contact,
          remark: room.remark,
          postedAt: room.postedAt,
          rentedDate: room.rentedDate,
          sourceKey: room.sourceKey,
          visibility: visibilityOf(room, clock()),
        })),
      });
    }),
  );

  app.post(
    "/api/admin/listings/refresh",
    asyncRoute(async (_req, res) => {
      const inventory = await listings.get(true);
      res.json({ ok: true, source: inventory.source, count: inventory.rooms.length, error: inventory.error || null });
    }),
  );

  app.get("/api/admin/groups", (_req, res) => {
    res.json({ groups: store.groups() });
  });

  app.get(
    "/api/admin/line-content/:messageId",
    asyncRoute(async (req, res) => {
      const messageId = String(req.params.messageId || "").trim();
      if (!messageId) {
        res.status(400).json({ error: "messageId is required" });
        return;
      }
      if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
        res.status(503).json({ error: "LINE is not configured" });
        return;
      }
      try {
        const upstream = await fetchImpl(
          `https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`,
          { headers: { authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` } },
        );
        if (!upstream.ok) {
          res.status(502).json({ ok: false, error: `LINE content failed (${upstream.status})` });
          return;
        }
        const contentType = upstream.headers.get("content-type") || "application/octet-stream";
        const bytes = Buffer.from(await upstream.arrayBuffer());
        res.setHeader("content-type", contentType);
        res.status(200).send(bytes);
      } catch (error) {
        res.status(502).json({ ok: false, error: error instanceof Error ? error.message : "LINE content failed" });
      }
    }),
  );

  app.post(
    "/api/admin/push-group",
    asyncRoute(async (req, res) => {
      const groupId = typeof req.body?.groupId === "string" ? req.body.groupId.trim() : "";
      const text = typeof req.body?.text === "string" ? req.body.text : "";
      const imageUrl = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";
      if (!groupId || (!text.trim() && !imageUrl)) {
        res.status(400).json({ error: "groupId and text or imageUrl are required" });
        return;
      }
      if (imageUrl && !imageUrl.startsWith("https://")) {
        res.status(400).json({ error: "imageUrl must start with https://" });
        return;
      }
      if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
        res.status(503).json({ error: "LINE is not configured" });
        return;
      }
      const messages: Record<string, unknown>[] = [];
      if (text.trim()) messages.push({ type: "text", text: text.slice(0, 5000) });
      if (imageUrl) messages.push({ type: "image", originalContentUrl: imageUrl, previewImageUrl: imageUrl });
      try {
        await linePush(fetchImpl, env.LINE_CHANNEL_ACCESS_TOKEN, groupId, messages);
        res.json({ ok: true, groupId, sent: messages.length });
      } catch (error) {
        res.status(502).json({ ok: false, error: error instanceof Error ? error.message : "LINE push failed" });
      }
    }),
  );

  app.post(
    "/api/admin/groups/:id/slips/:slipId",
    asyncRoute(async (req, res) => {
      const verdict = req.body?.verdict;
      if (verdict !== "paid" && verdict !== "not_slip") {
        res.status(400).json({ error: "verdict must be paid or not_slip" });
        return;
      }
      const result = engine.reviewSlip(req.params.id, req.params.slipId, verdict);
      if (result.ok && result.groupId && result.messages.length && env.LINE_CHANNEL_ACCESS_TOKEN) {
        try {
          await linePush(fetchImpl, env.LINE_CHANNEL_ACCESS_TOKEN, result.groupId, toLineMessages(result.messages));
        } catch (error) {
          engine.problems.unshift(error instanceof Error ? error.message.slice(0, 240) : "LINE push failed");
        }
      }
      res.status(result.ok ? 200 : 404).json(result);
    }),
  );

  app.post(
    "/api/admin/simulate",
    asyncRoute(async (req, res) => {
      const userId = String(req.body?.userId || "sim-owner");
      if (req.body?.reset) engine.resetChat(userId);
      if (req.body?.relationship === "new" || req.body?.relationship === "existing" || req.body?.relationship === "tenant") {
        engine.setRelationship(userId, req.body.relationship);
      }
      if (typeof req.body?.paused === "boolean") engine.setPaused(userId, req.body.paused);
      const result = await engine.handle({
        channel: "sim",
        sourceType: "user",
        sourceId: userId,
        userId,
        type: req.body?.image ? "image" : req.body?.postback ? "postback" : req.body?.follow ? "follow" : "text",
        text: typeof req.body?.text === "string" ? req.body.text : "",
        postbackData: typeof req.body?.postback === "string" ? req.body.postback : "",
        imageId: req.body?.image ? "sim-image" : undefined,
      });
      const lang = result.chat?.language || "en";
      res.json({
        messages: result.messages,
        lineMessages: toLineMessages(result.messages, {
          heroUrl: null,
          labels: { view: t(lang, "view_post"), book: t(lang, "book_viewing") },
        }),
        alerts: result.alerts,
        demo: result.demo,
        chat: result.chat
          ? {
              id: result.chat.id,
              language: result.chat.language,
              relationship: result.chat.relationship,
              pausedUntil: result.chat.pausedUntil,
              flow: result.chat.flow,
              profile: result.chat.profile,
              lastAutoMessageAt: result.chat.lastAutoMessageAt,
            }
          : null,
        transcript: result.chat?.transcript || [],
      });
    }),
  );

  app.post(
    "/api/admin/line/rich-menu",
    asyncRoute(async (_req, res) => {
      if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
        res.status(400).json({ error: "LINE_CHANNEL_ACCESS_TOKEN is not configured" });
        return;
      }
      const imagePath = path.join(publicDir, "assets", "richmenu.png");
      const image = fs.readFileSync(imagePath);
      const richMenuId = await installRichMenu(fetchImpl, env.LINE_CHANNEL_ACCESS_TOKEN, image);
      res.json({ ok: true, richMenuId });
    }),
  );

  app.use(express.static(publicDir));
  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = error instanceof Error ? error.message : "Something went wrong";
    if (!res.headersSent) res.status(500).json({ error: message });
  });

  async function pushToLine(result: StaffResult, req: Request): Promise<void> {
    if (!result.ok || !result.userId || !result.messages.length || !env.LINE_CHANNEL_ACCESS_TOKEN) return;
    const chat = store.getChat(result.userId);
    if (!chat || chat.channel === "sim") return;
    const base = publicBase(req, env);
    const heroUrl = base.startsWith("https://") ? `${base}/assets/card-hero.png` : null;
    try {
      await linePush(
        fetchImpl,
        env.LINE_CHANNEL_ACCESS_TOKEN,
        result.userId,
        toLineMessages(result.messages, {
          heroUrl,
          labels: { view: t(chat.language, "view_post"), book: t(chat.language, "book_viewing") },
        }),
      );
    } catch (error) {
      engine.problems.unshift(error instanceof Error ? error.message.slice(0, 240) : "LINE push failed");
    }
  }

  return app;
}
