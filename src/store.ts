import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Alert, ChatRecord, TenantGroup } from "./types.js";

export type Database = {
  chats: Record<string, ChatRecord>;
  alerts: Alert[];
  groups: Record<string, TenantGroup>;
  settings: { aiAutoReply: boolean | null };
  seenEvents: string[];
};

export type Store = {
  ensureChat(id: string, nowIso: string): ChatRecord;
  getChat(id: string): ChatRecord | undefined;
  chats(): ChatRecord[];
  resetChat(id: string): void;
  addAlert(alert: Alert): void;
  alerts(): Alert[];
  getAlert(id: string): Alert | undefined;
  ensureGroup(id: string, nowIso: string): TenantGroup;
  groups(): TenantGroup[];
  settings(): Database["settings"];
  rememberEvent(id: string): boolean;
  save(): void;
};

function emptyDb(): Database {
  return { chats: {}, alerts: [], groups: {}, settings: { aiAutoReply: null }, seenEvents: [] };
}

export function createStore(filePath: string | null): Store {
  let db = emptyDb();
  if (filePath && fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<Database>;
      db = {
        chats: parsed.chats || {},
        alerts: parsed.alerts || [],
        groups: parsed.groups || {},
        settings: { aiAutoReply: parsed.settings?.aiAutoReply ?? null },
        seenEvents: parsed.seenEvents || [],
      };
    } catch {
      db = emptyDb();
    }
  }

  const persist = () => {
    if (!filePath) return;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, filePath);
  };

  return {
    ensureChat(id, nowIso) {
      const existing = db.chats[id];
      if (existing) return existing;
      const chat: ChatRecord = {
        id,
        channel: "line",
        language: null,
        relationship: "new",
        pausedUntil: null,
        lastAutoMessageAt: null,
        flow: null,
        draft: {},
        profile: {},
        profileStartedAt: null,
        profileAlerted: false,
        openViewingAlertId: null,
        lastSearch: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        transcript: [],
      };
      db.chats[id] = chat;
      return chat;
    },
    getChat(id) {
      return db.chats[id];
    },
    chats() {
      return Object.values(db.chats);
    },
    resetChat(id) {
      delete db.chats[id];
    },
    addAlert(alert) {
      db.alerts.unshift(alert);
      if (db.alerts.length > 1000) db.alerts.length = 1000;
    },
    alerts() {
      return db.alerts;
    },
    getAlert(id) {
      return db.alerts.find((alert) => alert.id === id);
    },
    ensureGroup(id, nowIso) {
      const existing = db.groups[id];
      if (existing) return existing;
      const group: TenantGroup = {
        id,
        condo: "",
        unit: "",
        rent: {},
        bank: null,
        qrImageId: null,
        awaitingQr: false,
        tenants: [],
        owners: [],
        slips: [],
        updatedAt: nowIso,
      };
      db.groups[id] = group;
      return group;
    },
    groups() {
      return Object.values(db.groups);
    },
    settings() {
      return db.settings;
    },
    rememberEvent(id) {
      if (!id) return false;
      if (db.seenEvents.includes(id)) return true;
      db.seenEvents.push(id);
      if (db.seenEvents.length > 1000) db.seenEvents.splice(0, db.seenEvents.length - 1000);
      return false;
    },
    save: persist,
  };
}

export function newId(prefix: string): string {
  return prefix + crypto.randomBytes(4).toString("hex");
}
