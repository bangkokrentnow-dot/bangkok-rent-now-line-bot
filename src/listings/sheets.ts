import crypto from "node:crypto";
import { buildSampleListings } from "./sample.js";
import { parsePrice } from "./search.js";
import type { AppEnv, Inventory, Listing } from "../types.js";
import { DEFAULT_SHEET_ID, DEFAULT_SHEET_TAB } from "../types.js";

type FetchLike = typeof fetch;

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

const HEADER_ALIASES: Record<string, keyof Listing | "posted"> = {
  code: "code",
  "condo name": "condoName",
  condo: "condoName",
  price: "price",
  station: "station",
  lo: "layout",
  layout: "layout",
  "room type": "layout",
  sqm: "sqm",
  "owner/agent": "ownerAgent",
  owner: "ownerAgent",
  agent: "ownerAgent",
  status: "status",
  "my post link": "myPostLink",
  "post link": "myPostLink",
  "original link": "originalLink",
  contact: "contact",
  remark: "remark",
  remarks: "remark",
  video: "video",
  "source key": "sourceKey",
  "rented date": "rentedDate",
  photo: "photoUrl",
  image: "photoUrl",
  picture: "photoUrl",
  "room photo": "photoUrl",
  "posted date": "posted",
  "post date": "posted",
  "date posted": "posted",
  posted: "posted",
  "facebook date": "posted",
};

function b64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

let tokenCache: { key: string; token: string; exp: number } | null = null;

async function serviceAccountToken(account: ServiceAccount, fetchImpl: FetchLike): Promise<string> {
  const cacheKey = account.client_email;
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.key === cacheKey && tokenCache.exp > now + 60) return tokenCache.token;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
      aud: account.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const data = `${header}.${claim}`;
  const signature = crypto.createSign("RSA-SHA256").update(data).sign(account.private_key);
  const jwt = `${data}.${b64url(signature)}`;
  const response = await fetchImpl(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google auth failed (${response.status}): ${detail.slice(0, 180)}`);
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google auth did not return an access token");
  tokenCache = { key: cacheKey, token: json.access_token, exp: now + 3300 };
  return json.access_token;
}

function cell(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function placeColumns(headers: string[], row: unknown[]): string {
  const parts: string[] = [];
  headers.forEach((header, index) => {
    const key = header.trim().toLowerCase();
    if (key !== "location" && key !== "zone") return;
    const value = cell(row[index]);
    if (value) parts.push(value);
  });
  return parts.join(" ");
}

/** RFC 4180 CSV: quoted commas, escaped quotes, and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  const pushRow = () => {
    row.push(field);
    field = "";
    if (row.some((item) => item !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (inQuotes) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else if (char !== "\r") {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && src[i + 1] === "\n") i += 1;
      pushRow();
      continue;
    }
    field += char;
  }
  if (inQuotes || field.length || row.length) pushRow();
  return rows;
}

function looksLikeSheet(values: unknown[][]): boolean {
  return values.slice(0, 5).some((row) => {
    const joined = row.map((item) => cell(item).toLowerCase()).join(" | ");
    return joined.includes("condo") && joined.includes("price");
  });
}

function headerIndex(headers: string[]): Map<keyof Listing | "posted", number> {
  const map = new Map<keyof Listing | "posted", number>();
  headers.forEach((header, index) => {
    const key = HEADER_ALIASES[header.trim().toLowerCase().replace(/\s+/g, " ")];
    if (key && !map.has(key)) map.set(key, index);
  });
  return map;
}

function parsePosted(raw: string, sourceKey: string): string | null {
  const candidates = [raw.trim(), sourceKey.trim()];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (/^\d{4}-\d{2}-\d{2}/.test(candidate)) {
      const stamp = Date.parse(candidate.length <= 10 ? `${candidate}T00:00:00.000Z` : candidate);
      if (!Number.isNaN(stamp)) return new Date(stamp).toISOString();
    }
    const stamp = Date.parse(candidate);
    if (!Number.isNaN(stamp) && /[a-z]/i.test(candidate) && /\d/.test(candidate)) {
      return new Date(stamp).toISOString();
    }
  }
  return null;
}

export type SearchIndexFields = {
  code: string;
  area: string;
  station: string;
  postedAt: string | null;
  photoUrl: string;
  postLink: string;
  searchText: string;
  pets: string;
};

const INDEX_ALIASES: Record<string, keyof SearchIndexFields | "posted"> = {
  code: "code",
  area: "area",
  station: "station",
  posted: "posted",
  "post link": "postLink",
  "cover photo": "photoUrl",
  "search text": "searchText",
  pets: "pets",
};

const PET_FLAG = /^(?:yes|true|allowed|pet[\s-]*friendly)$/i;
const PET_PHRASE = /pet[\s-]*friendly|pets allowed|สัตว์เลี้ยง/i;

export function isPetFriendlyListing(pets: string, remark = "", searchText = ""): boolean {
  if (PET_FLAG.test(pets.trim())) return true;
  return PET_PHRASE.test(`${remark}\n${searchText}`);
}

export function parseSearchIndex(values: unknown[][]): Map<string, SearchIndexFields> {
  const index = new Map<string, SearchIndexFields>();
  if (!values.length) return index;
  let headerRow = -1;
  for (let i = 0; i < Math.min(values.length, 5); i += 1) {
    const joined = values[i].map((item) => cell(item).toLowerCase()).join(" | ");
    if (joined.includes("code") && (joined.includes("posted") || joined.includes("condo"))) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) return index;
  const cols = new Map<keyof SearchIndexFields | "posted", number>();
  values[headerRow].forEach((header, column) => {
    const key = INDEX_ALIASES[cell(header).toLowerCase().replace(/\s+/g, " ")];
    if (key && !cols.has(key)) cols.set(key, column);
  });
  if (!cols.has("code")) return index;
  for (const row of values.slice(headerRow + 1)) {
    const read = (key: keyof SearchIndexFields | "posted"): string => {
      const at = cols.get(key);
      if (at == null) return "";
      return cell(row[at]);
    };
    const code = read("code");
    if (!code || index.has(code.toLowerCase())) continue;
    index.set(code.toLowerCase(), {
      code,
      area: read("area"),
      station: read("station"),
      postedAt: parsePosted(read("posted"), ""),
      photoUrl: read("photoUrl"),
      postLink: read("postLink"),
      searchText: read("searchText"),
      pets: read("pets"),
    });
  }
  return index;
}

export function joinSearchIndex(listings: Listing[], index: Map<string, SearchIndexFields>): Listing[] {
  if (!index.size) return listings;
  return listings.map((listing) => {
    const extra = index.get(listing.code.trim().toLowerCase());
    if (!extra) return listing;
    return {
      ...listing,
      postedAt: extra.postedAt || listing.postedAt,
      photoUrl: listing.photoUrl.trim() || extra.photoUrl,
      myPostLink: listing.myPostLink.trim() || extra.postLink,
      station: listing.station.trim() || extra.station,
      area: extra.area || listing.area,
      searchText: extra.searchText || listing.searchText,
      petFriendly:
        listing.petFriendly ||
        isPetFriendlyListing(extra.pets, listing.remark, extra.searchText || listing.searchText || ""),
    };
  });
}

export function parseSheetValues(values: unknown[][]): Listing[] {
  if (!values.length) return [];
  let headerRow = 0;
  for (let i = 0; i < Math.min(values.length, 5); i += 1) {
    const joined = values[i].map((item) => cell(item).toLowerCase()).join(" | ");
    if (joined.includes("condo") && joined.includes("price")) {
      headerRow = i;
      break;
    }
  }
  const headers = values[headerRow].map((item) => cell(item));
  const cols = headerIndex(headers);
  const listings: Listing[] = [];
  for (const row of values.slice(headerRow + 1)) {
    const read = (key: keyof Listing | "posted"): string => {
      const index = cols.get(key);
      if (index == null) return "";
      return cell(row[index]);
    };
    const code = read("code");
    const condoName = read("condoName");
    if (!code && !condoName) continue;
    const sourceKey = read("sourceKey");
    listings.push({
      code: code || sourceKey || condoName,
      condoName,
      price: parsePrice(read("price")),
      station: read("station"),
      layout: read("layout"),
      sqm: read("sqm"),
      ownerAgent: read("ownerAgent"),
      status: read("status"),
      myPostLink: read("myPostLink"),
      originalLink: read("originalLink"),
      contact: read("contact"),
      remark: read("remark"),
      video: read("video"),
      photoUrl: read("photoUrl"),
      sourceKey,
      rentedDate: read("rentedDate"),
      postedAt: parsePosted(read("posted"), sourceKey),
      petFriendly: isPetFriendlyListing("", read("remark"), ""),
      location: placeColumns(headers, row),
    });
  }
  return listings;
}

export function sheetConfigured(env: AppEnv): boolean {
  return Boolean(env.GOOGLE_SHEETS_API_KEY || env.GOOGLE_SERVICE_ACCOUNT_JSON);
}

function sheetIdOf(env: AppEnv): string {
  return env.GOOGLE_SHEET_ID || DEFAULT_SHEET_ID;
}

function sheetTabOf(env: AppEnv): string {
  return env.GOOGLE_SHEET_TAB || DEFAULT_SHEET_TAB;
}

export const SEARCH_INDEX_TAB = "Search Index";

export function publicSheetCsvUrl(env: AppEnv, tab = sheetTabOf(env)): string {
  const id = sheetIdOf(env);
  return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
}

async function fetchValues(env: AppEnv, fetchImpl: FetchLike, tab: string): Promise<unknown[][]> {
  const id = sheetIdOf(env);
  const headers: Record<string, string> = {};
  let url = `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent(tab)}`;
  if (env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    const account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
    if (!account.client_email || !account.private_key) {
      throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key");
    }
    const token = await serviceAccountToken(account, fetchImpl);
    headers.authorization = `Bearer ${token}`;
  } else if (env.GOOGLE_SHEETS_API_KEY) {
    url += `?key=${encodeURIComponent(env.GOOGLE_SHEETS_API_KEY)}`;
  } else {
    url = publicSheetCsvUrl(env, tab);
  }
  const response = await fetchImpl(url, { headers });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google Sheet request failed (${response.status}): ${detail.slice(0, 180)}`);
  }
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON && !env.GOOGLE_SHEETS_API_KEY) {
    return parseCsv(await response.text());
  }
  const json = (await response.json()) as { values?: unknown[][] };
  return json.values || [];
}

export class ListingsService {
  private cache: { at: number; rooms: Listing[]; source: "google_sheet" | "sheet"; error?: string } | null = null;

  constructor(
    private readonly env: AppEnv,
    private readonly fetchImpl: FetchLike,
    private readonly clock: () => Date,
  ) {}

  configured(): boolean {
    return sheetConfigured(this.env);
  }

  private sampleInventory(): Inventory {
    return {
      rooms: buildSampleListings(this.clock()),
      source: "sample",
      configured: false,
    };
  }

  async get(force = false): Promise<Inventory> {
    const fresh = this.cache && !force && this.clock().getTime() - this.cache.at < 60_000;
    if (fresh && this.cache) {
      return {
        rooms: this.cache.rooms,
        source: this.cache.source,
        configured: true,
        error: this.cache.error,
      };
    }
    const credentials = this.configured();
    try {
      const values = await fetchValues(this.env, this.fetchImpl, sheetTabOf(this.env));
      if (!credentials && !looksLikeSheet(values)) return this.sampleInventory();
      let rooms = parseSheetValues(values);
      try {
        const indexValues = await fetchValues(this.env, this.fetchImpl, SEARCH_INDEX_TAB);
        rooms = joinSearchIndex(rooms, parseSearchIndex(indexValues));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Search Index request failed";
        console.error("Search Index fetch failed", message);
      }
      const source = credentials ? "google_sheet" : "sheet";
      this.cache = { at: this.clock().getTime(), rooms, source };
      return { rooms, source, configured: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Sheet request failed";
      console.error("Google Sheet fetch failed", message);
      if (this.cache?.rooms.length) {
        this.cache = { ...this.cache, error: message };
        return {
          rooms: this.cache.rooms,
          source: this.cache.source,
          configured: true,
          error: message,
        };
      }
      if (!credentials) return this.sampleInventory();
      this.cache = { at: this.clock().getTime(), rooms: [], source: "google_sheet", error: message };
      return { rooms: [], source: "google_sheet", configured: true, error: message };
    }
  }
}

export function forChannel(inventory: Inventory, channel: "line" | "sim", allowSampleOnLine: boolean): Inventory {
  if (inventory.source === "sample" && channel === "line" && !allowSampleOnLine) {
    return { ...inventory, rooms: [], blocked: "sample" };
  }
  return inventory;
}
