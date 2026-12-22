import { collectSecrets, customerSafeText } from "./redact.js";
import { CUSTOMER_DETAILS_TEMPLATE, customerDetailsLookEmpty, parseCustomerDetails, type CustomerDetails } from "./customerDetails.js";
import {
  AREA_ZONE_BUTTONS,
  isBroadZone,
  stationChoices,
  baht,
  customerVisible,
  describeQuery,
  findListing,
  isConversationalInquiry,
  isFreeTextSearch,
  matchRoomQuery,
  mentionsPets,
  parseBudget,
  parseContract,
  parseRoomType,
  parseSearch,
  roomsAboveBudget,
  searchRooms,
  similarRooms,
  toCard,
  type SearchResult,
} from "./listings/search.js";
import {
  isAnyArea,
  isCancel,
  isChangeTime,
  isCustomerQuestion,
  isGreeting,
  isLanguageCommand,
  isSkipPhoto,
  languageForFindCommand,
  leaseChoiceFromText,
  menuActionFromText,
  parseLangChoice,
  shouldEscalate,
  t,
} from "./i18n.js";
import { langFromRent, normalizeRentValue, parseTenantCommand, rentSummary } from "./tenant.js";
import { newId, type Store } from "./store.js";
import type { AiAnswer, AiClient } from "./ai.js";
import type { CeoClient } from "./ceo.js";
import type {
  Alert,
  AlertType,
  Channel,
  ChatRecord,
  ContractChoice,
  Flow,
  HandleResult,
  Inbound,
  Inventory,
  Lang,
  Listing,
  OutMessage,
  ProfileField,
  QuickReply,
  Relationship,
  RoomCard,
  RoomTypeChoice,
  SearchQuery,
} from "./types.js";
import { PROFILE_FIELDS } from "./types.js";

const PROFILE_TIMEOUT_MS = 30 * 60 * 1000;
const AUTO_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const PAUSE_MS = 12 * 60 * 60 * 1000;

const PROFILE_LABELS: Record<ProfileField, string> = {
  customerName: "Customer Name",
  nationality: "Nationality",
  age: "Age",
  visaType: "Visa type",
  gender: "Gender",
  people: "How many people staying",
  relationship: "Relationship",
  smoke: "Do you smoke",
  career: "Career/Job",
  company: "Company",
  pets: "Pets",
  moveIn: "Move-in date",
  contractLength: "Contract length",
  phone: "Phone number",
};

export type StaffResult = {
  ok: boolean;
  error?: string;
  userId?: string;
  messages: OutMessage[];
};

export type SlipReviewResult = {
  ok: boolean;
  error?: string;
  groupId?: string;
  messages: OutMessage[];
};

const ALERT_TITLES: Record<string, string> = {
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
  "CEO BOT CONFIRM": "CEO Bot Confirm",
};

function alertTitle(type: string): string {
  return ALERT_TITLES[type] || type;
}

type EngineOptions = {
  store: Store;
  clock: () => Date;
  getInventory: (channel: Channel) => Promise<Inventory>;
  ai: AiClient;
  aiEnabled: () => boolean;
  ceo?: CeoClient;
};

export class BotEngine {
  readonly problems: string[] = [];

  constructor(private readonly opts: EngineOptions) {}

  now(): Date {
    return this.opts.clock();
  }

  async handle(input: Inbound): Promise<HandleResult> {
    if (input.eventId && this.opts.store.rememberEvent(input.eventId)) {
      return { messages: [], alerts: [], chat: this.opts.store.getChat(input.sourceId) || null, demo: false };
    }
    await this.sweep();
    if (input.sourceType === "group" || input.sourceType === "room") {
      return this.handleGroup(input);
    }
    const chat = this.opts.store.ensureChat(input.sourceId, this.now().toISOString());
    chat.channel = input.channel;
    this.noteIn(chat, input);
    const messages: OutMessage[] = [];
    const alerts: Alert[] = [];
    if (this.isPaused(chat)) {
      alerts.push(await this.makeAlert(chat, "CONTACT", "Paused chat", this.inboundSummary(input), { paused: true }));
      await this.finish(chat, messages, alerts, input.channel);
      return { messages, alerts, chat, demo: false };
    }
    await this.routeUser(chat, input, messages, alerts);
    const demo = await this.finish(chat, messages, alerts, input.channel);
    return { messages, alerts, chat, demo };
  }

  async sweep(): Promise<Alert[]> {
    const created: Alert[] = [];
    const now = this.now().getTime();
    for (const chat of this.opts.store.chats()) {
      if (chat.profileAlerted || !chat.profileStartedAt) continue;
      if (now - Date.parse(chat.profileStartedAt) < PROFILE_TIMEOUT_MS) continue;
      created.push(await this.raiseViewing(chat, true));
      chat.profileAlerted = true;
      if (chat.flow === "viewing_profile") chat.flow = null;
      chat.updatedAt = this.now().toISOString();
    }
    if (created.length) this.opts.store.save();
    return created;
  }

  setPaused(userId: string, paused: boolean): ChatRecord {
    const chat = this.opts.store.ensureChat(userId, this.now().toISOString());
    chat.pausedUntil = paused ? new Date(this.now().getTime() + PAUSE_MS).toISOString() : null;
    chat.updatedAt = this.now().toISOString();
    this.opts.store.save();
    return chat;
  }

  setRelationship(userId: string, relationship: Relationship): ChatRecord {
    const chat = this.opts.store.ensureChat(userId, this.now().toISOString());
    chat.relationship = relationship;
    chat.updatedAt = this.now().toISOString();
    this.opts.store.save();
    return chat;
  }

  resetChat(userId: string): void {
    this.opts.store.resetChat(userId);
    this.opts.store.save();
  }

  async confirmViewing(alertId: string): Promise<StaffResult> {
    const alert = this.opts.store.getAlert(alertId);
    if (!alert || alert.type !== "VIEWING REQUEST") return { ok: false, error: "Viewing request not found", messages: [] };
    alert.status = "confirmed";
    const chat = this.opts.store.ensureChat(alert.userId, this.now().toISOString());
    const condo = String(alert.payload.condoName || "the condo");
    const time = String(alert.payload.times || "the requested time");
    const map = String(alert.payload.map || mapLink(condo));
    const messages: OutMessage[] = [
      { type: "text", text: t(chat.language, "viewing_confirmed", { condo, time, map }) },
    ];
    this.noteOut(chat, messages);
    this.opts.store.save();
    return { ok: true, userId: alert.userId, messages };
  }

  async otherTime(alertId: string): Promise<StaffResult> {
    const alert = this.opts.store.getAlert(alertId);
    if (!alert || alert.type !== "VIEWING REQUEST") return { ok: false, error: "Viewing request not found", messages: [] };
    alert.status = "other_time";
    const chat = this.opts.store.ensureChat(alert.userId, this.now().toISOString());
    chat.flow = "viewing_change_time";
    chat.openViewingAlertId = alert.id;
    const messages: OutMessage[] = [{ type: "text", text: t(chat.language, "viewing_other") }];
    this.noteOut(chat, messages);
    this.opts.store.save();
    return { ok: true, userId: alert.userId, messages };
  }

  async notAvailable(alertId: string): Promise<StaffResult> {
    const alert = this.opts.store.getAlert(alertId);
    if (!alert || alert.type !== "VIEWING REQUEST") return { ok: false, error: "Viewing request not found", messages: [] };
    alert.status = "unavailable";
    const chat = this.opts.store.ensureChat(alert.userId, this.now().toISOString());
    const channel: Channel = alert.channel === "sim" ? "sim" : "line";
    const inventory = await this.loadInventory(channel);
    const code = String(alert.payload.roomCode || alert.roomCode || "");
    const similar = similarRooms(inventory.rooms, code, this.now());
    const messages: OutMessage[] = [];
    if (!similar.length || inventory.blocked) {
      messages.push({ type: "text", text: t(chat.language, "viewing_unavailable_none") });
    } else {
      messages.push({ type: "text", text: t(chat.language, "viewing_unavailable_intro") });
      this.pushCards(messages, similar, inventory.rooms, t(chat.language, "viewing_unavailable_intro"));
    }
    chat.flow = null;
    this.noteOut(chat, messages);
    this.opts.store.save();
    return { ok: true, userId: alert.userId, messages };
  }

  reviewSlip(groupId: string, slipId: string, verdict: "paid" | "not_slip"): SlipReviewResult {
    const group = this.opts.store.groups().find((item) => item.id === groupId);
    if (!group) return { ok: false, error: "Tenant group not found", messages: [] };
    const slip = group.slips.find((item) => item.id === slipId);
    if (!slip) return { ok: false, error: "Slip not found", messages: [] };
    if (slip.status !== "pending") return { ok: false, error: "That photo is already reviewed", messages: [] };
    slip.status = verdict;
    group.updatedAt = this.now().toISOString();
    const lang: Lang = group.rent.lang || "en";
    const messages: OutMessage[] = [{ type: "text", text: t(lang, verdict === "paid" ? "group_paid" : "group_not_slip") }];
    this.opts.store.save();
    return { ok: true, groupId, messages };
  }

  private async routeUser(chat: ChatRecord, input: Inbound, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    let text = (input.text || "").trim();
    let postback = input.postbackData || "";
    let params = new URLSearchParams(postback);
    if (params.get("action") === "say") {
      text = params.get("text") || "";
      postback = "";
      params = new URLSearchParams();
    }

    if (!chat.language) {
      const findLang = text ? languageForFindCommand(text) : null;
      if (findLang) {
        chat.language = findLang;
        await this.startMenu(chat, "find", messages, alerts);
        return;
      }
      if (input.type === "image") {
        alerts.push(await this.makeAlert(chat, "PHOTO", "Customer photo", `Image ${input.imageId || ""}`.trim(), { imageId: input.imageId || "" }));
        messages.push(this.languagePrompt());
        return;
      }
      const choice = this.langFrom(text, params);
      if (choice) {
        chat.language = choice;
        const pendingText = chat.draft.pendingText;
        const pendingPostback = chat.draft.pendingPostback;
        delete chat.draft.pendingText;
        delete chat.draft.pendingPostback;
        messages.push(this.say(chat, "lang_set"));
        const replayText = pendingText && !parseLangChoice(pendingText) && !isLanguageCommand(pendingText) ? pendingText : "";
        if (pendingPostback || (replayText && !isGreeting(replayText))) {
          await this.routeUser(
            chat,
            {
              ...input,
              type: pendingPostback ? "postback" : "text",
              text: replayText,
              postbackData: pendingPostback,
              imageId: undefined,
            },
            messages,
            alerts,
          );
        } else {
          await this.startRoomFinder(chat, messages, true);
        }
        return;
      }
      if (input.type !== "follow") {
        if (postback) chat.draft.pendingPostback = postback;
        else if (text) chat.draft.pendingText = text;
      }
      messages.push(this.languagePrompt());
      return;
    }

    if (isLanguageCommand(text)) {
      messages.push(this.languagePrompt());
      return;
    }
    const switchLang = params.get("action") === "lang" ? parseLangChoice(params.get("lang") || "") : null;
    if (switchLang) {
      chat.language = switchLang;
      messages.push(this.say(chat, "lang_set"));
      return;
    }

    if (text && isGreeting(text)) {
      await this.startRoomFinder(chat, messages, true);
      return;
    }

    const findLang = text ? languageForFindCommand(text) : null;
    if (findLang) chat.language = findLang;
    const menu = text ? menuActionFromText(text) : null;
    if (menu) {
      await this.startMenu(chat, menu, messages, alerts);
      return;
    }

    if (text && isCancel(text)) {
      if (this.viewingContext(chat)) {
        await this.cancelViewing(chat, alerts, messages);
      } else if (chat.flow) {
        chat.flow = null;
        messages.push(this.say(chat, "cancelled_flow"));
      } else {
        await this.handoff(chat, input, text, messages, alerts);
      }
      return;
    }
    if (text && isChangeTime(text) && this.viewingContext(chat)) {
      alerts.push(
        await this.makeAlert(chat, "CHANGE TIME", "Customer wants a new time", `Previous time: ${chat.draft.times || "not set"}`, {
          times: chat.draft.times || "",
        }),
      );
      chat.flow = "viewing_change_time";
      messages.push(this.say(chat, "viewing_change_ask"));
      return;
    }

    const action = params.get("action") || "";
    if (action && (await this.handleAction(chat, action, params, messages, alerts))) return;

    const searching = !chat.flow || chat.flow.startsWith("find_");
    if (text && searching && isConversationalInquiry(text)) {
      chat.flow = null;
      await this.escalateConversation(chat, text, messages, alerts);
      return;
    }

    if (chat.flow?.startsWith("find_") && text && isFreeTextSearch(text)) {
      chat.flow = null;
      await this.executeSearch(chat, parseSearch(text) || {}, messages, alerts);
      return;
    }

    if (chat.flow) {
      await this.continueFlow(chat, input, text, messages, alerts);
      return;
    }

    if (text && isFreeTextSearch(text)) {
      await this.executeSearch(chat, parseSearch(text) || {}, messages, alerts);
      return;
    }

    if (input.type === "image") {
      await this.loosePhoto(chat, input, messages, alerts);
      return;
    }

    await this.handoff(chat, input, text, messages, alerts);
  }

  private async handleAction(
    chat: ChatRecord,
    action: string,
    params: URLSearchParams,
    messages: OutMessage[],
    alerts: Alert[],
  ): Promise<boolean> {
    if (["find", "viewing", "contact", "tm30", "repairs", "lease"].includes(action) && action === "viewing" && params.get("room")) {
      await this.selectRoom(chat, params.get("room") || "", messages, alerts);
      return true;
    }
    if (["find", "viewing", "contact", "tm30", "repairs", "lease"].includes(action) && !(action === "lease" && params.get("choice"))) {
      await this.startMenu(chat, action, messages, alerts);
      return true;
    }
    if (action === "lease" && params.get("choice")) {
      this.captureLease(chat, params.get("choice") || "", messages);
      return true;
    }
    if (action === "room") {
      await this.selectRoom(chat, params.get("code") || "", messages, alerts);
      return true;
    }
    if (action === "area") {
      await this.captureArea(chat, params.get("value") || "", messages, alerts);
      return true;
    }
    if (action === "station") {
      await this.captureStation(chat, params.get("value") || "", messages, alerts);
      return true;
    }
    if (action === "budget") {
      await this.captureBudget(chat, Number(params.get("max") || ""), messages, alerts);
      return true;
    }
    if (action === "type") {
      await this.captureType(chat, (params.get("value") || "any") as RoomTypeChoice, messages, alerts);
      return true;
    }
    if (action === "pets") {
      await this.choosePets(chat, messages, alerts);
      return true;
    }
    if (action === "contract") {
      const choice = params.get("len") === "6m" ? "6m" : params.get("len") === "1y" ? "1y" : null;
      if (!choice) return false;
      await this.captureContract(chat, choice, messages, alerts);
      return true;
    }
    if (action === "more_budget") {
      await this.moreBudget(chat, messages, alerts);
      return true;
    }
    if (action === "another_area") {
      chat.flow = "find_area";
      messages.push(await this.areaQuestion(chat));
      return true;
    }
    if (action === "another_type") {
      chat.flow = "find_type";
      messages.push(this.typeQuestion(chat));
      return true;
    }
    if (action === "see_floor") {
      await this.showFloor(chat, messages, alerts);
      return true;
    }
    if (action === "talk") {
      chat.flow = "contact";
      messages.push(this.say(chat, "contact_ask"));
      return true;
    }
    return false;
  }

  private async startRoomFinder(chat: ChatRecord, messages: OutMessage[], welcome: boolean): Promise<void> {
    chat.flow = "find_area";
    chat.draft.area = undefined;
    chat.draft.zone = undefined;
    chat.draft.contract = undefined;
    chat.lastSearch = null;
    const question = await this.areaQuestion(chat);
    if (welcome && question.type === "text") question.text = t(chat.language, "welcome_find");
    messages.push(question);
  }

  private async startMenu(chat: ChatRecord, action: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    if (action === "find") {
      await this.startRoomFinder(chat, messages, false);
      return;
    }
    if (action === "viewing") {
      chat.flow = "viewing_room";
      messages.push(this.say(chat, "viewing_room"));
      return;
    }
    if (action === "contact") {
      chat.flow = "contact";
      messages.push(this.say(chat, "contact_ask"));
      return;
    }
    if (action === "tm30") {
      chat.flow = "tm30_room";
      messages.push(this.say(chat, "tm30_room"));
      return;
    }
    if (action === "repairs") {
      chat.flow = "repair_problem";
      messages.push(this.say(chat, "repair_problem"));
      return;
    }
    chat.flow = "lease_choice";
    messages.push(this.leaseQuestion(chat));
    void alerts;
  }

  private async continueFlow(
    chat: ChatRecord,
    input: Inbound,
    text: string,
    messages: OutMessage[],
    alerts: Alert[],
  ): Promise<void> {
    const flow = chat.flow as Flow;
    if ((flow === "find_area" || flow === "find_station" || flow === "find_budget" || flow === "find_type" || flow === "find_contract") && input.type === "image") {
      await this.loosePhoto(chat, input, messages, alerts);
      return;
    }
    if (flow === "find_area") {
      if (!text) return void messages.push(this.say(chat, "reask"));
      if (mentionsPets(text) && !parseSearch(text)?.area) {
        chat.draft.pets = "yes";
        const question = await this.areaQuestion(chat);
        if (question.type === "text") question.text = t(chat.language, "find_pets_area");
        messages.push(question);
        return;
      }
      if (isCustomerQuestion(text)) {
        chat.flow = null;
        await this.handoff(chat, input, text, messages, alerts);
        return;
      }
      await this.captureArea(chat, isAnyArea(text) ? "" : text, messages, alerts);
      return;
    }
    if (flow === "find_station") {
      if (!text) return void messages.push(this.stationQuestion(chat));
      if (isAnyArea(text) || /^all\b/i.test(text)) {
        await this.captureStation(chat, chat.draft.zone || "", messages, alerts);
        return;
      }
      await this.captureStation(chat, text, messages, alerts);
      return;
    }
    if (flow === "find_budget") {
      const budget = parseBudget(text);
      if (budget == null) return void messages.push(this.say(chat, "find_budget"));
      await this.captureBudget(chat, budget, messages, alerts);
      return;
    }
    if (flow === "find_type") {
      if (mentionsPets(text)) chat.draft.pets = "yes";
      const roomType = parseRoomType(text);
      if (!roomType && mentionsPets(text)) {
        await this.captureType(chat, "any", messages, alerts);
        return;
      }
      if (!roomType) return void messages.push(this.typeQuestion(chat));
      await this.captureType(chat, roomType, messages, alerts);
      return;
    }
    if (flow === "find_contract") {
      const choice = parseContract(text);
      if (!choice) return void messages.push(this.contractQuestion(chat));
      await this.captureContract(chat, choice, messages, alerts);
      return;
    }
    if (flow === "viewing_room") {
      if (input.type === "image") return void this.loosePhoto(chat, input, messages, alerts);
      if (!text) return void messages.push(this.say(chat, "reask"));
      await this.selectRoom(chat, text, messages, alerts);
      return;
    }
    if (flow === "viewing_time" || flow === "viewing_change_time") {
      if (!text) return void messages.push(this.say(chat, "reask"));
      if (flow === "viewing_change_time") {
        chat.draft.times = text;
        alerts.push(await this.makeAlert(chat, "CHANGE TIME", "New viewing time", `New time: ${text}`, { times: text }));
        chat.flow = null;
        messages.push(this.say(chat, "viewing_change_got", { time: text }));
        return;
      }
      chat.draft.times = text;
      this.beginProfile(chat, messages);
      return;
    }
    if (flow === "viewing_profile") {
      if (input.type === "image") {
        alerts.push(await this.makeAlert(chat, "PHOTO", "Photo during viewing profile", `Image ${input.imageId || ""}`.trim(), { imageId: input.imageId || "" }));
        messages.push(this.detailsPrompt(chat));
        return;
      }
      if (!text) return void messages.push(this.say(chat, "reask"));
      await this.captureProfile(chat, text, messages, alerts);
      return;
    }
    if (flow === "contact") {
      if (!text) return void messages.push(this.say(chat, "contact_ask"));
      alerts.push(await this.makeAlert(chat, "CONTACT", "Customer message", text, { need: text }));
      chat.flow = null;
      messages.push(this.say(chat, "contact_got"));
      return;
    }
    if (flow === "tm30_room") {
      if (!text) return void messages.push(this.say(chat, "tm30_room"));
      chat.draft.tm30Room = text;
      chat.flow = "tm30_need";
      messages.push(this.say(chat, "tm30_need"));
      return;
    }
    if (flow === "tm30_need") {
      if (!text) return void messages.push(this.say(chat, "tm30_need"));
      alerts.push(
        await this.makeAlert(chat, "TM30", "TM30 request", `Room: ${chat.draft.tm30Room || ""}\nNeed: ${text}`, {
          room: chat.draft.tm30Room || "",
          need: text,
        }),
      );
      chat.flow = null;
      messages.push(this.say(chat, "tm30_got"));
      return;
    }
    if (flow === "repair_problem") {
      if (input.type === "image") {
        chat.draft.repairImageId = input.imageId || "";
        messages.push(this.say(chat, "repair_problem"));
        return;
      }
      if (!text) return void messages.push(this.say(chat, "repair_problem"));
      chat.draft.repairProblem = text;
      if (chat.draft.repairImageId) {
        await this.finishRepair(chat, messages, alerts);
        return;
      }
      chat.flow = "repair_photo";
      messages.push(this.photoQuestion(chat));
      return;
    }
    if (flow === "repair_photo") {
      if (input.type === "image") {
        chat.draft.repairImageId = input.imageId || "";
        await this.finishRepair(chat, messages, alerts);
        return;
      }
      if (text && isSkipPhoto(text)) {
        await this.finishRepair(chat, messages, alerts);
        return;
      }
      messages.push(this.photoQuestion(chat));
      return;
    }
    if (flow === "lease_choice") {
      const choice = leaseChoiceFromText(text);
      if (!choice) return void messages.push(this.leaseQuestion(chat));
      this.captureLease(chat, choice, messages);
      return;
    }
    if (flow === "lease_detail") {
      if (!text) return void messages.push(this.say(chat, "lease_detail"));
      const choice = chat.draft.leaseChoice || "question";
      const type: AlertType = choice === "moveout" ? "MOVE-OUT" : "LEASE";
      alerts.push(
        await this.makeAlert(chat, type, choice === "moveout" ? "Move-out" : "Lease", `Choice: ${choice}\nDetail: ${text}`, {
          choice,
          detail: text,
        }),
      );
      chat.flow = null;
      messages.push(this.say(chat, "lease_got"));
    }
  }

  private async captureArea(chat: ChatRecord, area: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    if (!area) {
      chat.draft.zone = undefined;
      chat.draft.area = "";
      await this.afterPlace(chat, messages, alerts);
      return;
    }
    if (isBroadZone(area)) {
      chat.draft.zone = area;
      chat.draft.area = area;
      chat.flow = "find_station";
      messages.push(this.stationQuestion(chat));
      return;
    }
    chat.draft.zone = undefined;
    chat.draft.area = area;
    await this.afterPlace(chat, messages, alerts);
  }

  private async captureStation(chat: ChatRecord, value: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const keepZone = !value || value === chat.draft.zone || isBroadZone(value);
    chat.draft.area = keepZone ? chat.draft.zone || chat.draft.area || "" : value;
    await this.afterPlace(chat, messages, alerts);
  }

  private async afterPlace(chat: ChatRecord, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const area = chat.draft.area;
    const budget = chat.draft.budget ? Number(chat.draft.budget) : chat.lastSearch?.budget;
    const roomType = (chat.draft.roomType || chat.lastSearch?.roomType) as RoomTypeChoice | undefined;
    if (budget != null && roomType) {
      const contract = chat.draft.contract || chat.lastSearch?.contract;
      if (!contract) {
        chat.flow = "find_contract";
        messages.push(this.contractQuestion(chat));
        return;
      }
      chat.flow = null;
      await this.executeSearch(chat, { area, budget, roomType, pets: this.wantsPets(chat), contract }, messages, alerts);
      return;
    }
    chat.flow = "find_budget";
    messages.push(this.budgetQuestion(chat));
  }

  private async captureBudget(chat: ChatRecord, budget: number, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    if (!Number.isFinite(budget)) {
      messages.push(this.say(chat, "find_budget"));
      return;
    }
    chat.draft.budget = String(budget);
    const roomType = chat.lastSearch?.roomType;
    if (roomType && chat.flow !== "find_budget") {
      const contract = chat.draft.contract || chat.lastSearch?.contract;
      if (!contract) {
        chat.flow = "find_contract";
        messages.push(this.contractQuestion(chat));
        return;
      }
      chat.flow = null;
      await this.executeSearch(
        chat,
        { area: chat.draft.area || chat.lastSearch?.area, budget, roomType, pets: this.wantsPets(chat), contract },
        messages,
        alerts,
      );
      return;
    }
    chat.flow = "find_type";
    messages.push(this.typeQuestion(chat));
  }

  private async captureType(
    chat: ChatRecord,
    roomType: RoomTypeChoice,
    messages: OutMessage[],
    alerts: Alert[],
  ): Promise<void> {
    chat.draft.roomType = roomType;
    const contract = chat.draft.contract || chat.lastSearch?.contract;
    if (!contract) {
      chat.flow = "find_contract";
      messages.push(this.contractQuestion(chat));
      return;
    }
    const budget = chat.draft.budget ? Number(chat.draft.budget) : chat.lastSearch?.budget;
    const area = chat.draft.area ?? chat.lastSearch?.area;
    chat.flow = null;
    await this.executeSearch(chat, { area, budget, roomType, pets: this.wantsPets(chat), contract }, messages, alerts);
  }

  private async captureContract(
    chat: ChatRecord,
    contract: ContractChoice,
    messages: OutMessage[],
    alerts: Alert[],
  ): Promise<void> {
    chat.draft.contract = contract;
    chat.profile.contractLength = contract === "6m" ? "6 Months" : "1 Year";
    const budget = chat.draft.budget ? Number(chat.draft.budget) : chat.lastSearch?.budget;
    const area = chat.draft.area ?? chat.lastSearch?.area;
    const roomType = (chat.draft.roomType || chat.lastSearch?.roomType || "any") as RoomTypeChoice;
    chat.flow = null;
    await this.executeSearch(chat, { area, budget, roomType, pets: this.wantsPets(chat), contract }, messages, alerts);
  }

  private searchIntro(chat: ChatRecord, query: SearchQuery, result: SearchResult): string {
    const intro = result.nearby
      ? t(chat.language, result.nearbyStops?.length ? "find_nearby" : "find_nearby_zone", {
          station: result.stationLabel || query.area || "",
          zone: result.zoneLabel || "",
          stops: (result.nearbyStops || []).join(", "),
        })
      : t(chat.language, result.widened ? "find_pets_other" : "find_intro");
    if (query.contract !== "6m") return intro;
    return `${intro}\n\n${t(chat.language, "find_six_month")}`;
  }

  private stationQuestion(chat: ChatRecord): OutMessage {
    const choices = stationChoices(chat.draft.zone || chat.draft.area || "");
    return {
      type: "text",
      text: t(chat.language, "find_station"),
      quickReplies: choices.map((choice) =>
        this.qrLabel(
          choice.allKey ? t(chat.language, choice.allKey) : choice.label,
          `action=station&value=${encodeURIComponent(choice.query)}`,
        ),
      ),
    };
  }

  private contractQuestion(chat: ChatRecord): OutMessage {
    return {
      type: "text",
      text: t(chat.language, "find_contract"),
      quickReplies: [
        this.qr(chat, "contract_1y", {}, "action=contract&len=1y"),
        this.qr(chat, "contract_6m", {}, "action=contract&len=6m"),
      ],
    };
  }

  private wantsPets(chat: ChatRecord): boolean {
    return chat.draft.pets === "yes" || chat.lastSearch?.pets === true;
  }

  private async choosePets(chat: ChatRecord, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    chat.draft.pets = "yes";
    const area = chat.draft.area ?? chat.lastSearch?.area;
    const budget = chat.draft.budget ? Number(chat.draft.budget) : chat.lastSearch?.budget;
    if (chat.flow === "find_type" || (budget != null && area !== undefined)) {
      await this.captureType(chat, (chat.lastSearch?.roomType || "any") as RoomTypeChoice, messages, alerts);
      return;
    }
    if (chat.flow === "find_budget") {
      messages.push(this.budgetQuestion(chat));
      return;
    }
    chat.flow = "find_area";
    const question = await this.areaQuestion(chat);
    if (question.type === "text") question.text = t(chat.language, "find_pets_area");
    messages.push(question);
    void alerts;
  }

  private async executeSearch(chat: ChatRecord, query: SearchQuery, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const inventory = await this.loadInventory(this.channelFor(chat));
    if (inventory.blocked === "sample") {
      alerts.push(await this.makeAlert(chat, "ROOM REQUEST", "Live list not connected", describeQuery(query), { query }));
      messages.push(this.say(chat, "sheet_needed"));
      return;
    }
    if (inventory.configured && inventory.error && inventory.rooms.length === 0) {
      alerts.push(await this.makeAlert(chat, "CONTACT", "Room list unavailable", inventory.error, { query }));
      messages.push(this.say(chat, "sheet_down"));
      return;
    }
    const searchQuery = { ...query, zone: query.zone || chat.draft.zone };
    chat.lastSearch = searchQuery;
    const result = searchRooms(inventory.rooms, searchQuery, this.now());
    if (result.kind === "low_budget" && result.floorPrice != null) {
      alerts.push(
        await this.makeAlert(chat, "LOW BUDGET", "Budget below the list", `${describeQuery(query)}\nStarts from ${baht(result.floorPrice)}`, {
          query,
          floorPrice: result.floorPrice,
        }),
      );
      messages.push({
        type: "text",
        text: t(chat.language, "find_low", { price: baht(result.floorPrice) }),
        quickReplies: [
          this.qr(chat, "qr_see", { price: baht(result.floorPrice) }, "action=see_floor"),
          this.qr(chat, "qr_talk", {}, "action=talk"),
        ],
      });
      return;
    }
    if (result.kind !== "results" || !result.shown.length) {
      alerts.push(await this.makeAlert(chat, "ROOM REQUEST", "No exact room", describeQuery(query), { query }));
      messages.push({
        type: "text",
        text: t(chat.language, query.pets ? "find_pets_none" : "find_none", { what: describeQuery(query) }),
        quickReplies: [
          this.qr(chat, "qr_another_area", {}, "action=another_area"),
          this.qr(chat, "qr_another_type", {}, "action=another_type"),
          this.qr(chat, "qr_talk", {}, "action=talk"),
        ],
      });
      return;
    }
    const intro = this.searchIntro(chat, searchQuery, result);
    messages.push({ type: "text", text: intro });
    this.pushCards(messages, result.shown, inventory.rooms, intro, this.resultReplies(chat));
  }

  private async moreBudget(chat: ChatRecord, messages: OutMessage[], _alerts: Alert[]): Promise<void> {
    const loaded = await this.loadInventory(this.channelFor(chat));
    if (loaded.blocked === "sample") {
      messages.push(this.say(chat, "sheet_needed"));
      return;
    }
    const last = chat.lastSearch || {};
    const next = roomsAboveBudget(loaded.rooms, last, this.now());
    if (!next.shown.length) {
      messages.push(this.say(chat, "find_more_none"));
      return;
    }
    chat.lastSearch = { ...last, budget: next.nextBudget };
    this.pushCards(messages, next.shown, loaded.rooms, t(chat.language, "find_intro"), this.resultReplies(chat));
  }

  private async showFloor(chat: ChatRecord, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const inventory = await this.loadInventory(this.channelFor(chat));
    if (inventory.blocked === "sample") {
      messages.push(this.say(chat, "sheet_needed"));
      return;
    }
    const result = searchRooms(inventory.rooms, chat.lastSearch || {}, this.now());
    const rooms = result.floorRooms || [];
    if (!rooms.length || result.floorPrice == null) {
      messages.push(this.say(chat, "find_more_none"));
      return;
    }
    chat.lastSearch = { ...(chat.lastSearch || {}), budget: result.floorPrice };
    messages.push({ type: "text", text: t(chat.language, "find_floor_intro", { price: baht(result.floorPrice) }) });
    this.pushCards(messages, rooms, inventory.rooms, t(chat.language, "find_floor_intro", { price: baht(result.floorPrice) }), this.resultReplies(chat));
    void alerts;
  }

  private async selectRoom(chat: ChatRecord, query: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const inventory = await this.loadInventory(this.channelFor(chat));
    if (inventory.blocked === "sample" || (inventory.configured && inventory.error && !inventory.rooms.length)) {
      alerts.push(await this.makeAlert(chat, "VIEWING REQUEST", "Viewing while list unavailable", query, { query, profileMissing: true }));
      messages.push(this.say(chat, inventory.blocked ? "sheet_needed" : "sheet_down"));
      return;
    }
    const matched = matchRoomQuery(inventory.rooms, query, this.now());
    if (matched.kind === "none") {
      chat.flow = "viewing_room";
      messages.push(this.say(chat, "viewing_room_bad"));
      return;
    }
    if (matched.kind === "many") {
      chat.flow = "viewing_room";
      messages.push({
        type: "text",
        text: t(chat.language, "viewing_room_many"),
        quickReplies: matched.rooms.map((room) =>
          this.qrLabel(room.condoName, `action=room&code=${encodeURIComponent(room.code)}`),
        ),
      });
      return;
    }
    chat.draft.roomCode = matched.room.code;
    chat.flow = "viewing_time";
    messages.push(this.say(chat, "viewing_time", { condo: safeCondo(matched.room) }));
  }

  private beginProfile(chat: ChatRecord, messages: OutMessage[]): void {
    const contractLength = chat.profile.contractLength;
    chat.flow = "viewing_profile";
    chat.profile = {};
    if (contractLength) chat.profile.contractLength = contractLength;
    chat.profileStartedAt = this.now().toISOString();
    chat.profileAlerted = false;
    delete chat.draft.profileField;
    delete chat.draft.phoneRetried;
    delete chat.draft.detailsText;
    messages.push(this.detailsPrompt(chat));
  }

  private detailsPrompt(chat: ChatRecord): OutMessage {
    return { type: "text", text: `${t(chat.language, "viewing_details_intro")}\n\n${CUSTOMER_DETAILS_TEMPLATE}` };
  }

  private applyCustomerDetails(chat: ChatRecord, details: CustomerDetails, raw: string): void {
    const contractLength = chat.profile.contractLength;
    chat.profile.customerName = details.customerName;
    chat.profile.nationality = details.nationality;
    chat.profile.age = details.age;
    chat.profile.visaType = details.visaType;
    chat.profile.gender = details.gender;
    chat.profile.people = details.peopleStaying;
    chat.profile.relationship = details.relationship;
    chat.profile.smoke = details.smoking;
    chat.profile.career = details.career;
    chat.profile.company = details.company;
    chat.profile.moveIn = details.moveInDate;
    chat.profile.phone = details.phoneNumber;
    if (contractLength) chat.profile.contractLength = contractLength;
    chat.draft.detailsText = raw;
  }

  private customerDetailsFrom(chat: ChatRecord): CustomerDetails {
    return {
      customerName: chat.profile.customerName || "",
      nationality: chat.profile.nationality || "",
      age: chat.profile.age || "",
      visaType: chat.profile.visaType || "",
      gender: chat.profile.gender || "",
      peopleStaying: chat.profile.people || "",
      relationship: chat.profile.relationship || "",
      smoking: chat.profile.smoke || "",
      career: chat.profile.career || "",
      company: chat.profile.company || "",
      moveInDate: chat.profile.moveIn || "",
      phoneNumber: chat.profile.phone || "",
    };
  }

  private async captureProfile(chat: ChatRecord, text: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const details = parseCustomerDetails(text);
    if (customerDetailsLookEmpty(text, details)) {
      messages.push(this.say(chat, "viewing_details_remind"));
      return;
    }
    this.applyCustomerDetails(chat, details, text);
    const incomplete = Object.values(details).some((value) => !value.trim());
    alerts.push(await this.raiseViewing(chat, incomplete));
    chat.profileAlerted = true;
    chat.flow = null;
    const room = await this.roomFor(chat);
    await this.notifyViewingBooking(chat, room, details, text);
    messages.push(
      this.say(chat, "viewing_got", {
        condo: room ? safeCondo(room) : chat.draft.roomCode || "the room",
        time: chat.draft.times || "",
      }),
    );
  }

  private async raiseViewing(chat: ChatRecord, profileMissing: boolean): Promise<Alert> {
    const room = await this.roomFor(chat);
    const condo = room ? safeCondo(room) : chat.draft.roomCode || "Unknown room";
    const details = this.customerDetailsFrom(chat);
    const detailLines: [string, string][] = [
      ["Customer Name", details.customerName],
      ["Nationality", details.nationality],
      ["Age", details.age],
      ["Visa type", details.visaType],
      ["Gender", details.gender],
      ["How many people staying", details.peopleStaying],
      ["Relationship", details.relationship],
      ["Do you smoke", details.smoking],
      ["Career", details.career],
      ["Company", details.company],
      ["Move in date", details.moveInDate],
      ["Phone number", details.phoneNumber],
    ];
    const missing = detailLines.filter(([, value]) => !value).map(([label]) => label);
    const roomCode = room?.code || chat.draft.roomCode || "";
    const lines = [
      profileMissing ? "Status: profile missing" : "Status: profile complete",
      `Room: ${condo}${room ? ` (${room.code})` : ""}`,
      room?.station ? `Station: ${room.station}` : "",
      room?.price ? `Price: ${baht(room.price)}` : "",
      `Preferred time: ${chat.draft.times || ""}`,
      `Room code: ${roomCode}`,
      `Contract length: ${chat.profile.contractLength || ""}`,
      `Language: ${chat.language || ""}`,
      "Customer details:",
      ...detailLines.map(([label, value]) => `- ${label}: ${value}`),
      missing.length ? `Missing: ${missing.join(", ")}` : "",
      chat.draft.detailsText ? `Raw reply:\n${chat.draft.detailsText}` : "",
      "Team only — do not forward to the customer:",
      `Owner/agent: ${room?.ownerAgent || ""}`,
      `Contact: ${room?.contact || ""}`,
    ].filter(Boolean);
    const alert = await this.makeAlert(chat, "VIEWING REQUEST", profileMissing ? "Viewing profile missing" : "Viewing request", lines.join("\n"), {
      ...details,
      rawDetails: chat.draft.detailsText || "",
      preferredTime: chat.draft.times || "",
      roomCode,
      condoName: condo,
      contractLength: chat.profile.contractLength || "",
      profile: { ...chat.profile },
      profileMissing,
      times: chat.draft.times || "",
      map: mapLink(condo),
      internalOwner: room?.ownerAgent || "",
      internalContact: room?.contact || "",
    });
    alert.profileMissing = profileMissing;
    alert.roomCode = room?.code || chat.draft.roomCode;
    chat.openViewingAlertId = alert.id;
    return alert;
  }

  private async notifyViewingBooking(chat: ChatRecord, room: Listing | undefined, details: CustomerDetails, raw: string): Promise<void> {
    if (!this.opts.ceo) return;
    try {
      await this.opts.ceo.notifyViewing({
        eventType: "viewing_booking",
        roomCode: room?.code || chat.draft.roomCode || "",
        condoName: room ? safeCondo(room) : chat.draft.roomCode || "",
        price: room?.price ?? null,
        location: room?.location || room?.station || "",
        preferredTime: chat.draft.times || "",
        contractLength: chat.profile.contractLength || "",
        customerDetails: details,
        rawDetailsReply: raw,
        lineUserId: chat.id,
        language: chat.language,
        createdAt: this.now().toISOString(),
      });
    } catch (error) {
      this.rememberProblem(error);
    }
  }

  private async cancelViewing(chat: ChatRecord, alerts: Alert[], messages: OutMessage[]): Promise<void> {
    const incomplete = Boolean(chat.profileStartedAt && !chat.profileAlerted);
    const profileLines = PROFILE_FIELDS.map((field) => `- ${PROFILE_LABELS[field]}: ${chat.profile[field] || ""}`).join("\n");
    alerts.push(
      await this.makeAlert(
        chat,
        "CANCEL",
        "Customer cancelled",
        `Time: ${chat.draft.times || ""}\nRoom: ${chat.draft.roomCode || ""}${incomplete ? "\nStatus: profile missing\n" + profileLines : ""}`,
        {
          times: chat.draft.times || "",
          roomCode: chat.draft.roomCode || "",
          profileMissing: incomplete,
          profile: { ...chat.profile },
        },
      ),
    );
    if (chat.profileStartedAt) chat.profileAlerted = true;
    chat.flow = null;
    messages.push(this.say(chat, "viewing_cancel"));
  }

  private async finishRepair(chat: ChatRecord, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    alerts.push(
      await this.makeAlert(
        chat,
        "REPAIRS",
        "Repair request",
        `Problem: ${chat.draft.repairProblem || ""}\nPhoto: ${chat.draft.repairImageId || "none"}`,
        { problem: chat.draft.repairProblem || "", imageId: chat.draft.repairImageId || "" },
      ),
    );
    chat.flow = null;
    messages.push(this.say(chat, "repair_got"));
  }

  private captureLease(chat: ChatRecord, choice: string, messages: OutMessage[]): void {
    const allowed = choice === "renewal" || choice === "question" || choice === "moveout" ? choice : null;
    if (!allowed) {
      messages.push(this.leaseQuestion(chat));
      return;
    }
    chat.draft.leaseChoice = allowed;
    chat.flow = "lease_detail";
    messages.push(this.say(chat, "lease_detail"));
  }

  private async loosePhoto(chat: ChatRecord, input: Inbound, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    alerts.push(await this.makeAlert(chat, "PHOTO", "Customer photo", `Image ${input.imageId || ""}`.trim(), { imageId: input.imageId || "" }));
    if (this.canAuto(chat)) {
      messages.push(this.say(chat, "photo_thanks"));
      chat.lastAutoMessageAt = this.now().toISOString();
    }
  }

  private async handoff(chat: ChatRecord, input: Inbound, text: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    const question = text || this.inboundSummary(input);
    if (text && shouldEscalate(text)) {
      alerts.push(await this.makeAlert(chat, "CONTACT", "Needs the team", question, { need: question, escalate: true }));
      messages.push(this.say(chat, "escalate"));
      return;
    }
    if (text && this.opts.aiEnabled()) {
      const inventory = await this.loadInventory(this.channelFor(chat));
      const secrets = collectSecrets(inventory.rooms);
      const cards = inventory.blocked
        ? []
        : inventory.rooms
            .filter((room) => customerVisible(room, this.now()))
            .map((room) => toCard(room, secrets))
            .filter((card): card is RoomCard => Boolean(card));
      try {
        const answer = await this.opts.ai.answer({
          lang: chat.language || "en",
          question: text,
          rooms: cards,
          secrets,
        });
        if (!this.answerIsConfident(answer, secrets)) {
          await this.confirmWithCeo(chat, question, answer, secrets, messages, alerts);
          return;
        }
        messages.push({ type: "text", text: customerSafeText(answer.text, secrets) });
        return;
      } catch (error) {
        this.rememberProblem(error);
        await this.confirmWithCeo(
          chat,
          question,
          { text: "", escalate: true, confident: false, reason: "AI is unavailable" },
          secrets,
          messages,
          alerts,
        );
        return;
      }
    }
    alerts.push(await this.makeAlert(chat, "CONTACT", "Customer message", question, { need: question }));
    if (this.canAuto(chat)) {
      messages.push(this.say(chat, "please_wait"));
      chat.lastAutoMessageAt = this.now().toISOString();
    }
  }

  private async handleGroup(input: Inbound): Promise<HandleResult> {
    const group = this.opts.store.ensureGroup(input.sourceId, this.now().toISOString());
    const lang: Lang = group.rent.lang || "en";
    const messages: OutMessage[] = [];
    const alerts: Alert[] = [];
    const chat = this.opts.store.ensureChat(input.userId || input.sourceId, this.now().toISOString());
    chat.language = chat.language || lang;
    if (input.type === "image") {
      if (group.awaitingQr) {
        group.qrImageId = input.imageId || "";
        group.awaitingQr = false;
        messages.push({ type: "text", text: t(lang, "group_qr_saved") });
      } else {
        const slip = {
          id: newId("s"),
          imageId: input.imageId || "",
          at: this.now().toISOString(),
          status: "pending" as const,
        };
        group.slips.unshift(slip);
        alerts.push(
          await this.makeAlert(chat, "PHOTO", "Payment slip", `Group ${group.id}\nImage ${input.imageId || ""}`, {
            groupId: group.id,
            slipId: slip.id,
            imageId: input.imageId || "",
            slip: true,
          }, "group"),
        );
        messages.push({ type: "text", text: "🙏 Thank you! We received your slip and will confirm shortly." });
        await this.postCeoEvent({
          eventType: "payment_slip",
          groupId: group.id,
          messageId: input.imageId || "",
          senderId: input.userId || "",
          slipId: slip.id,
          groupRecord: group,
          timestamp: this.now().toISOString(),
        });
      }
      group.updatedAt = this.now().toISOString();
      this.opts.store.save();
      return { messages, alerts, chat: null, demo: false };
    }
    const op = parseTenantCommand(input.text || "");
    if (!op) {
      this.opts.store.save();
      return { messages, alerts, chat: null, demo: false };
    }
    if (op.op === "room") {
      if (!op.condo && !op.unit) messages.push({ type: "text", text: t(lang, "group_rent_show", { summary: rentSummary(group) }) });
      else {
        group.condo = op.condo;
        group.unit = op.unit;
        messages.push({ type: "text", text: t(group.rent.lang || lang, "group_room", { condo: group.condo, unit: group.unit || "-" }) });
      }
    } else if (op.op === "rent_show") {
      messages.push({ type: "text", text: t(lang, "group_rent_show", { summary: rentSummary(group) }) });
    } else if (op.op === "rent_set") {
      for (const key of ["amount", "due", "pay", "start", "end", "name", "lang"] as const) {
        const raw = op.fields[key];
        if (!raw) continue;
        if (key === "lang") {
          const next = langFromRent(raw);
          if (next) group.rent.lang = next;
          continue;
        }
        group.rent[key] = normalizeRentValue(key, raw);
      }
      const replyLang = group.rent.lang || lang;
      messages.push({ type: "text", text: t(replyLang, "group_rent_show", { summary: rentSummary(group) }) });
    } else if (op.op === "rent") {
      if (op.key === "lang") {
        const next = langFromRent(op.value);
        if (!next) messages.push({ type: "text", text: "Language must be en, th, or my." });
        else {
          group.rent.lang = next;
          messages.push({ type: "text", text: t(next, "group_rent", { key: "lang", value: next }) });
        }
      } else {
        const value = normalizeRentValue(op.key, op.value);
        group.rent[op.key] = value;
        messages.push({ type: "text", text: t(lang, "group_rent", { key: op.key, value }) });
      }
    } else if (op.op === "bank") {
      group.bank = op.value;
      messages.push({ type: "text", text: t(lang, "group_bank") });
    } else if (op.op === "bank_clear") {
      group.bank = null;
      messages.push({ type: "text", text: t(lang, "group_bank_clear") });
    } else if (op.op === "qr") {
      group.awaitingQr = true;
      messages.push({ type: "text", text: t(lang, "group_qr_wait") });
    } else if (op.op === "qr_clear") {
      group.qrImageId = null;
      group.awaitingQr = false;
      messages.push({ type: "text", text: t(lang, "group_qr_clear") });
    } else if (op.op === "tenant" || op.op === "owner") {
      const names = [...op.names];
      for (const mention of input.mentions || []) {
        if (mention.label && !names.includes(mention.label)) names.push(mention.label);
        if (op.op === "tenant" && mention.userId) this.setRelationship(mention.userId, "tenant");
      }
      if (!names.length) {
        messages.push({ type: "text", text: op.op === "tenant" ? "Send #tenant @name" : "Send #owner @name" });
      } else if (op.op === "tenant") {
        for (const name of names) if (!group.tenants.includes(name)) group.tenants.push(name);
        messages.push({ type: "text", text: t(lang, "group_tenant", { name: names.join(", ") }) });
      } else {
        for (const name of names) if (!group.owners.includes(name)) group.owners.push(name);
        messages.push({ type: "text", text: t(lang, "group_owner", { name: names.join(", ") }) });
      }
    } else if (op.op === "slip") {
      const pending = group.slips.find((slip) => slip.status === "pending");
      if (!pending) messages.push({ type: "text", text: t(lang, "group_no_slip") });
      else {
        pending.status = op.verdict === "paid" ? "paid" : "not_slip";
        messages.push({ type: "text", text: t(lang, op.verdict === "paid" ? "group_paid" : "group_not_slip") });
      }
    }
    group.updatedAt = this.now().toISOString();
    this.opts.store.save();
    const command = (input.text || "").trim().split(/\s+/)[0] || "";
    if (/^#(?:room|rent|bank|qr|tenant|owner)$/i.test(command)) {
      await this.postCeoEvent({
        eventType: "tenant_group_update",
        groupId: group.id,
        command: command.toLowerCase(),
        rawText: input.text || "",
        senderId: input.userId || "",
        groupRecord: group,
        timestamp: this.now().toISOString(),
      });
    }
    return { messages, alerts, chat: null, demo: false };
  }

  private async postCeoEvent(event: { eventType: string; [key: string]: unknown }): Promise<void> {
    if (!this.opts.ceo) return;
    try {
      await this.opts.ceo.notifyEvent(event);
    } catch (error) {
      this.rememberProblem(error);
    }
  }

  private async escalateConversation(chat: ChatRecord, text: string, messages: OutMessage[], alerts: Alert[]): Promise<void> {
    alerts.push(await this.makeAlert(chat, "CONTACT", "Customer message", text, { need: text, escalate: true }));
    messages.push(this.say(chat, "team_check"));
    await this.postCeoEvent({
      eventType: "ai_escalation",
      customerId: chat.id,
      customerName: chat.profile.customerName || "",
      language: chat.language,
      message: text,
      timestamp: this.now().toISOString(),
    });
  }

  private async roomFor(chat: ChatRecord): Promise<Listing | undefined> {
    if (!chat.draft.roomCode) return undefined;
    const inventory = await this.loadInventory(this.channelFor(chat));
    return findListing(inventory.rooms, chat.draft.roomCode);
  }

  private channelFor(chat: ChatRecord): Channel {
    return chat.channel;
  }

  private async loadInventory(channel: Channel): Promise<Inventory> {
    return this.opts.getInventory(channel);
  }

  private pushCards(
    messages: OutMessage[],
    rooms: Listing[],
    all: Listing[],
    altText: string,
    quickReplies?: QuickReply[],
  ): void {
    const secrets = collectSecrets(all);
    const cards = rooms.map((room) => toCard(room, secrets)).filter((card): card is RoomCard => Boolean(card));
    if (!cards.length) return;
    messages.push({
      type: "cards",
      altText: altText.slice(0, 400),
      cards,
      quickReplies,
    });
  }

  private resultReplies(chat: ChatRecord): QuickReply[] {
    return [
      this.qr(chat, "qr_more_budget", {}, "action=more_budget"),
      this.qr(chat, "qr_another_area", {}, "action=another_area"),
      this.qr(chat, "qr_another_type", {}, "action=another_type"),
    ];
  }

  private async areaQuestion(chat: ChatRecord): Promise<OutMessage> {
    return {
      type: "text",
      text: t(chat.language, "find_area"),
      quickReplies: [
        ...AREA_ZONE_BUTTONS.map((zone) => this.qrLabel(zone.label, `action=area&value=${encodeURIComponent(zone.query)}`)),
        this.qr(chat, "qr_any_area", {}, "action=area&value="),
        this.qr(chat, "qr_pets", {}, "action=pets"),
      ],
    };
  }

  private budgetQuestion(chat: ChatRecord): OutMessage {
    const steps = [15000, 20000, 30000, 40000];
    return {
      type: "text",
      text: t(chat.language, "find_budget"),
      quickReplies: [
        ...steps.map((max) => this.qrLabel(`≤ ${baht(max).replace("฿", "฿")}`, `action=budget&max=${max}`)),
        this.qrLabel("฿40k+", "action=budget&max=999999"),
      ],
    };
  }

  private typeQuestion(chat: ChatRecord): OutMessage {
    const types: [string, RoomTypeChoice][] = [
      ["type_studio", "studio"],
      ["type_1br", "1br"],
      ["type_2br", "2br"],
      ["type_3br", "3br"],
      ["qr_any_type", "any"],
    ];
    return {
      type: "text",
      text: t(chat.language, "find_type"),
      quickReplies: [
        ...types.map(([key, value]) => this.qr(chat, key, {}, `action=type&value=${value}`)),
        this.qr(chat, "qr_pets", {}, "action=pets"),
      ],
    };
  }

  private leaseQuestion(chat: ChatRecord): OutMessage {
    return {
      type: "text",
      text: t(chat.language, "lease_choice"),
      quickReplies: [
        this.qr(chat, "lease_renewal", {}, "action=lease&choice=renewal"),
        this.qr(chat, "lease_question", {}, "action=lease&choice=question"),
        this.qr(chat, "lease_moveout", {}, "action=lease&choice=moveout"),
      ],
    };
  }

  private photoQuestion(chat: ChatRecord): OutMessage {
    return {
      type: "text",
      text: t(chat.language, "repair_photo"),
      quickReplies: [this.qr(chat, "qr_skip_photo", {}, `action=say&text=${encodeURIComponent("skip")}`)],
    };
  }

  private languagePrompt(): OutMessage {
    return {
      type: "text",
      text: t("en", "lang_prompt"),
      quickReplies: [
        this.qrLabel("မြန်မာ", "action=lang&lang=my"),
        this.qrLabel("English", "action=lang&lang=en"),
        this.qrLabel("ไทย", "action=lang&lang=th"),
      ],
    };
  }

  private say(chat: ChatRecord, key: string | undefined, vars: Record<string, string> = {}): OutMessage {
    return { type: "text", text: t(chat.language, key || "reask", vars) };
  }

  private qr(chat: ChatRecord, key: string, vars: Record<string, string>, data: string): QuickReply {
    return this.qrLabel(t(chat.language, key, vars), data);
  }

  private qrLabel(label: string, data: string): QuickReply {
    return { label: [...label].slice(0, 20).join(""), data };
  }

  private answerIsConfident(answer: AiAnswer, secrets: string[]): boolean {
    if (answer.confident === false || answer.escalate) return false;
    return customerSafeText(answer.text, secrets).length >= 8;
  }

  private async confirmWithCeo(
    chat: ChatRecord,
    question: string,
    answer: AiAnswer,
    secrets: string[],
    messages: OutMessage[],
    alerts: Alert[],
  ): Promise<void> {
    const reason = answer.reason?.trim() || "The answer is not fully grounded in the posted rooms.";
    const suggestedDraft = customerSafeText(answer.suggestedDraft || answer.text || "", secrets).trim();
    const body = [`Question: ${question}`, `Reason: ${reason}`, `Suggested draft: ${suggestedDraft}`].join("\n");
    const alert = await this.makeAlert(chat, "CEO BOT CONFIRM", "CEO Bot Confirm", body, {
      question,
      reason,
      suggestedDraft,
    });
    alerts.push(alert);
    if (this.canAuto(chat)) {
      messages.push(this.say(chat, "ceo_checking"));
      chat.lastAutoMessageAt = this.now().toISOString();
    }
    if (!this.opts.ceo) return;
    try {
      await this.opts.ceo.notify({
        event: "ai_unsure",
        alertId: alert.id,
        customerId: chat.id,
        customerName: chat.profile.customerName || "",
        language: chat.language,
        message: question,
        reason,
        suggestedDraft,
        timestamp: alert.createdAt,
      });
    } catch (error) {
      this.rememberProblem(error);
    }
  }

  private canAuto(chat: ChatRecord): boolean {
    if (chat.relationship !== "new" || this.isPaused(chat)) return false;
    if (!chat.lastAutoMessageAt) return true;
    return this.now().getTime() - Date.parse(chat.lastAutoMessageAt) >= AUTO_COOLDOWN_MS;
  }

  private isPaused(chat: ChatRecord): boolean {
    return Boolean(chat.pausedUntil && Date.parse(chat.pausedUntil) > this.now().getTime());
  }

  private viewingContext(chat: ChatRecord): boolean {
    return Boolean(chat.flow?.startsWith("viewing_") || chat.openViewingAlertId);
  }

  private langFrom(text: string, params: URLSearchParams): Lang | null {
    if (params.get("action") === "lang") return parseLangChoice(params.get("lang") || "");
    return parseLangChoice(text);
  }

  private async makeAlert(
    chat: ChatRecord,
    type: AlertType,
    _title: string,
    body: string,
    payload: Record<string, unknown>,
    channel?: Channel | "group",
  ): Promise<Alert> {
    const alert: Alert = {
      id: newId("a"),
      type,
      createdAt: this.now().toISOString(),
      userId: chat.id,
      channel: channel || this.channelFor(chat),
      language: chat.language,
      title: alertTitle(type),
      body,
      status: "open",
      payload,
    };
    this.opts.store.addAlert(alert);
    return alert;
  }

  private noteIn(chat: ChatRecord, input: Inbound): void {
    const text = input.text || input.postbackData || (input.type === "image" ? "[photo]" : `[${input.type}]`);
    this.pushTranscript(chat, "in", text);
  }

  private noteOut(chat: ChatRecord, messages: OutMessage[]): void {
    for (const message of messages) {
      if (message.type === "text") this.pushTranscript(chat, "out", message.text);
      else this.pushTranscript(chat, "out", message.cards.map((card) => `${card.condoName} ${baht(card.price)}`).join(" · "));
    }
    chat.updatedAt = this.now().toISOString();
  }

  private pushTranscript(chat: ChatRecord, direction: "in" | "out", text: string): void {
    chat.transcript.push({ at: this.now().toISOString(), direction, text: text.slice(0, 1000) });
    if (chat.transcript.length > 80) chat.transcript.splice(0, chat.transcript.length - 80);
  }

  private inboundSummary(input: Inbound): string {
    if (input.text) return input.text;
    if (input.type === "image") return `Photo ${input.imageId || ""}`.trim();
    if (input.postbackData) return input.postbackData;
    return input.type;
  }

  private async finish(chat: ChatRecord, messages: OutMessage[], alerts: Alert[], channel: Channel): Promise<boolean> {
    const inventory = await this.loadInventory(channel);
    const secrets = collectSecrets(inventory.rooms);
    for (const message of messages) {
      if (message.type === "text") {
        const cleaned = customerSafeText(message.text, secrets);
        message.text = cleaned || t(chat.language, "escalate");
      } else {
        message.altText = customerSafeText(message.altText, secrets) || message.altText;
        for (const card of message.cards) {
          card.note = customerSafeText(card.note, secrets);
          card.condoName = customerSafeText(card.condoName, secrets) || card.condoName;
        }
      }
    }
    this.noteOut(chat, messages);
    chat.updatedAt = this.now().toISOString();
    this.opts.store.save();
    void alerts;
    return inventory.source === "sample" && !inventory.blocked;
  }

  private rememberProblem(error: unknown): void {
    const message = error instanceof Error ? error.message : "request failed";
    this.problems.unshift(message.slice(0, 240));
    if (this.problems.length > 10) this.problems.length = 10;
  }
}

function safeCondo(room: Listing): string {
  return customerSafeText(room.condoName, collectSecrets([room])) || room.condoName;
}

export function mapLink(condo: string): string {
  const safe = customerSafeText(condo) || condo;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${safe} Bangkok`)}`;
}
