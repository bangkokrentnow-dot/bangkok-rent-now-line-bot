export type Lang = "my" | "en" | "th";
export type Channel = "line" | "sim";
export type Relationship = "new" | "existing" | "tenant";
export type RoomType = "studio" | "1br" | "2br" | "3br" | "other";
export type RoomTypeChoice = RoomType | "any";

export const PROFILE_FIELDS = [
  "customerName",
  "nationality",
  "age",
  "visaType",
  "gender",
  "people",
  "relationship",
  "smoke",
  "career",
  "company",
  "pets",
  "moveIn",
  "contractLength",
  "phone",
] as const;

export type ProfileField = (typeof PROFILE_FIELDS)[number];

export type Flow =
  | "find_area"
  | "find_station"
  | "find_budget"
  | "find_type"
  | "find_contract"
  | "viewing_room"
  | "viewing_time"
  | "viewing_profile"
  | "viewing_change_time"
  | "contact"
  | "tm30_room"
  | "tm30_need"
  | "repair_problem"
  | "repair_photo"
  | "lease_choice"
  | "lease_detail";

export type AlertType =
  | "VIEWING REQUEST"
  | "ROOM REQUEST"
  | "CONTACT"
  | "TM30"
  | "REPAIRS"
  | "LEASE"
  | "MOVE-OUT"
  | "LOW BUDGET"
  | "PHOTO"
  | "CANCEL"
  | "CHANGE TIME"
  | "CEO BOT CONFIRM";

export type AlertStatus = "open" | "confirmed" | "other_time" | "unavailable";

export type Listing = {
  code: string;
  condoName: string;
  price: number | null;
  station: string;
  layout: string;
  sqm: string;
  ownerAgent: string;
  status: string;
  myPostLink: string;
  originalLink: string;
  contact: string;
  remark: string;
  video: string;
  photoUrl: string;
  sourceKey: string;
  rentedDate: string;
  postedAt: string | null;
  /** From Search Index. Used for matching, not shown to the customer. */
  area?: string;
  searchText?: string;
  /** Sheet1 Location and Zone. Used for matching, not shown to the customer. */
  location?: string;
  petFriendly?: boolean;
};

export type RoomCard = {
  code: string;
  condoName: string;
  price: number;
  station: string;
  layout: string;
  sqm: string;
  postLink: string;
  photoUrl: string;
  note: string;
};

export type QuickReply = { label: string; data: string };

export type OutMessage =
  | { type: "text"; text: string; quickReplies?: QuickReply[] }
  | { type: "cards"; altText: string; cards: RoomCard[]; quickReplies?: QuickReply[] };

export type ContractChoice = "1y" | "6m";

export type SearchQuery = {
  area?: string;
  budget?: number;
  roomType?: RoomTypeChoice;
  pets?: boolean;
  contract?: ContractChoice;
  /** Parent zone chosen before a station, when the customer used the zone buttons. */
  zone?: string;
};

export type Draft = {
  area?: string;
  zone?: string;
  budget?: string;
  roomType?: string;
  pets?: string;
  contract?: ContractChoice;
  roomCode?: string;
  times?: string;
  detailsText?: string;
  pendingText?: string;
  pendingPostback?: string;
  tm30Room?: string;
  repairProblem?: string;
  repairImageId?: string;
  leaseChoice?: "renewal" | "question" | "moveout";
  profileField?: ProfileField;
  phoneRetried?: string;
};

export type TranscriptItem = {
  at: string;
  direction: "in" | "out";
  text: string;
};

export type ChatRecord = {
  id: string;
  channel: Channel;
  language: Lang | null;
  relationship: Relationship;
  pausedUntil: string | null;
  lastAutoMessageAt: string | null;
  flow: Flow | null;
  draft: Draft;
  profile: Partial<Record<ProfileField, string>>;
  profileStartedAt: string | null;
  profileAlerted: boolean;
  openViewingAlertId: string | null;
  lastSearch: SearchQuery | null;
  createdAt: string;
  updatedAt: string;
  transcript: TranscriptItem[];
};

export type Alert = {
  id: string;
  type: AlertType;
  createdAt: string;
  userId: string;
  channel: Channel | "group";
  language: Lang | null;
  title: string;
  body: string;
  roomCode?: string;
  status: AlertStatus;
  profileMissing?: boolean;
  payload: Record<string, unknown>;
};

export type SlipStatus = "pending" | "paid" | "not_slip";

export type TenantGroup = {
  id: string;
  condo: string;
  unit: string;
  rent: {
    amount?: string;
    due?: string;
    pay?: string;
    start?: string;
    end?: string;
    name?: string;
    lang?: Lang;
  };
  bank: string | null;
  qrImageId: string | null;
  awaitingQr: boolean;
  tenants: string[];
  owners: string[];
  slips: { id: string; imageId: string; at: string; status: SlipStatus }[];
  updatedAt: string;
};

export type Inventory = {
  rooms: Listing[];
  source: "sample" | "google_sheet" | "sheet";
  configured: boolean;
  error?: string;
  /** Live LINE must not quote sample rooms. */
  blocked?: "sample";
};

export type Inbound = {
  eventId?: string;
  channel: Channel;
  sourceType: "user" | "group" | "room";
  sourceId: string;
  userId?: string;
  replyToken?: string;
  type: "text" | "image" | "postback" | "follow" | "other";
  text?: string;
  postbackData?: string;
  imageId?: string;
  mentions?: { userId?: string; label?: string }[];
};

export type HandleResult = {
  messages: OutMessage[];
  alerts: Alert[];
  chat: ChatRecord | null;
  demo: boolean;
};

export type AppEnv = {
  LINE_CHANNEL_SECRET?: string;
  LINE_CHANNEL_ACCESS_TOKEN?: string;
  OPENAI_API_KEY?: string;
  XAI_API_KEY?: string;
  AI_MODEL?: string;
  AI_PROVIDER?: string;
  CEO_BOT_WEBHOOK_URL?: string;
  CEO_BOT_WEBHOOK_SECRET?: string;
  GOOGLE_SHEETS_API_KEY?: string;
  GOOGLE_SERVICE_ACCOUNT_JSON?: string;
  GOOGLE_SHEET_ID?: string;
  GOOGLE_SHEET_TAB?: string;
  ADMIN_TOKEN?: string;
  REMINDER_API_SECRET?: string;
  PUBLIC_BASE_URL?: string;
  ALLOW_SAMPLE_ON_LINE?: string;
  PORT?: string;
};

export const DEFAULT_SHEET_ID = "13rt8pCAiW5DKu9qVo6LmrffUn4e1XJDhsLqIr_TOfjA";
export const DEFAULT_SHEET_TAB = "Sheet1";

const ENV_KEYS = [
  "LINE_CHANNEL_SECRET",
  "LINE_CHANNEL_ACCESS_TOKEN",
  "OPENAI_API_KEY",
  "XAI_API_KEY",
  "AI_MODEL",
  "AI_PROVIDER",
  "CEO_BOT_WEBHOOK_URL",
  "CEO_BOT_WEBHOOK_SECRET",
  "GOOGLE_SHEETS_API_KEY",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_SHEET_ID",
  "GOOGLE_SHEET_TAB",
  "ADMIN_TOKEN",
  "REMINDER_API_SECRET",
  "PUBLIC_BASE_URL",
  "ALLOW_SAMPLE_ON_LINE",
  "PORT",
] as const;

export function readEnv(src: NodeJS.ProcessEnv = process.env): AppEnv {
  const out: AppEnv = {};
  for (const key of ENV_KEYS) {
    const value = src[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}

export function aiConfigured(env: AppEnv): boolean {
  return Boolean(env.OPENAI_API_KEY || env.XAI_API_KEY);
}

/** Explicit OFF stays off. Otherwise AI runs only when a key exists. */
export function effectiveAi(env: AppEnv, setting: boolean | null): boolean {
  if (setting === false) return false;
  return aiConfigured(env);
}
