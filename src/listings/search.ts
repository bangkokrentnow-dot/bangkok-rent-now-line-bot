import { collectSecrets, customerSafeText } from "../redact.js";
import type { ContractChoice, Listing, RoomCard, RoomType, RoomTypeChoice, SearchQuery } from "../types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 14 * DAY_MS;

const AREA_GROUPS: string[][] = [
  ["asoke", "asok", "phrom phong", "phloen chit", "ploenchit", "sukhumvit 21", "sukhumvit 23", "wireless"],
  ["thong lo", "thonglor", "sukhumvit 38", "sukhumvit 53", "sukhumvit 55", "phra khanong", "ekkamai"],
  ["on nut", "onnut", "udom suk", "sukhumvit 77", "sukhumvit 81", "punnawithi"],
  ["bang na", "bangna", "bearing", "eastgate", "eastpoint", "bang chak"],
  ["sathorn", "taksin", "wongwian yai"],
  ["rama 9", "rama9", "phra ram 9", "ratchada", "huai khwang"],
  ["srinakarin", "suan luang"],
  ["ramkhamhaeng", "lam sali", "lamsali"],
  ["ladprao", "sena nikhom", "wanghin"],
  ["hua mak"],
  ["kaset", "nawamin"],
];

export function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(bts|mrt|arl|station)\b/g, " ")
    .replace(/[^a-z0-9\u0e00-\u0e7f\u1000-\u109f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePrice(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  const k = text.match(/(\d+(?:\.\d+)?)\s*k\b/);
  if (k) return Math.round(parseFloat(k[1]) * 1000);
  const withComma = text.match(/(\d{1,3}(?:,\d{3})+)/);
  if (withComma) return parseInt(withComma[1].replace(/,/g, ""), 10);
  const digits = text.match(/(\d{4,7})/);
  if (!digits) return null;
  return parseInt(digits[1], 10);
}

export function roomTypeOf(layout: string): RoomType {
  const s = layout.toLowerCase();
  if (s.includes("studio") || s.includes("สตูดิโอ")) return "studio";
  if (/3\s*br|3\s*bed|three[\s-]*bed|3\s*ห้องนอน/.test(s)) return "3br";
  if (/2\s*br|2\s*bed|two[\s-]*bed|2\s*ห้องนอน/.test(s)) return "2br";
  if (/1\s*br|1\s*bed|one[\s-]*bed|1\s*ห้องนอน/.test(s)) return "1br";
  return "other";
}

export function hasPostLink(link: string): boolean {
  return /^https?:\/\/\S+$/i.test(link.trim());
}

export function visibilityOf(listing: Listing, now: Date): { visible: boolean; reason: string } {
  if (listing.status.trim().toLowerCase() !== "available") {
    return { visible: false, reason: `Status is ${listing.status || "blank"}` };
  }
  if (!hasPostLink(listing.myPostLink)) {
    return { visible: false, reason: "No Facebook Page post (My Post Link)" };
  }
  if (listing.price == null || listing.price <= 0) {
    return { visible: false, reason: "Price missing" };
  }
  if (!listing.postedAt) return { visible: false, reason: "No post date" };
  const posted = Date.parse(listing.postedAt);
  if (Number.isNaN(posted)) return { visible: false, reason: "Post date is invalid" };
  const ageMs = now.getTime() - posted;
  if (ageMs < 0) return { visible: false, reason: "Post date is in the future" };
  const ageDays = Math.floor(ageMs / DAY_MS);
  if (ageMs > FRESH_MS) {
    return { visible: false, reason: `Posted ${ageDays} days ago (limit 14 days)` };
  }
  return { visible: true, reason: `Posted ${ageDays} days ago` };
}

export function customerVisible(listing: Listing, now: Date): boolean {
  return visibilityOf(listing, now).visible;
}

function aliasHit(area: string, alias: string): boolean {
  if (area === alias) return true;
  if (alias.length >= 4 && area.includes(alias)) return true;
  return area.split(" ").includes(alias);
}

export function matchesArea(listing: Listing, areaRaw: string | undefined): boolean {
  if (!areaRaw || !areaRaw.trim()) return true;
  const area = norm(areaRaw);
  if (!area) return true;
  const hay = norm(`${listing.station} ${listing.condoName} ${listing.area || ""} ${listing.searchText || ""}`);
  if (!hay) return false;
  if (hay.includes(area)) return true;
  const groups = AREA_GROUPS.filter((group) => group.some((alias) => aliasHit(area, alias)));
  if (groups.length) {
    const aliases = new Set(groups.flat());
    if ([...aliases].some((alias) => hay.includes(alias))) return true;
  }
  const tokens = area.split(" ").filter((token) => token.length >= 4);
  if (tokens.length && tokens.every((token) => hay.includes(token))) return true;
  return false;
}

function matchesType(listing: Listing, roomType: RoomTypeChoice | undefined): boolean {
  if (!roomType || roomType === "any") return true;
  return roomTypeOf(listing.layout) === roomType;
}

function matchesPets(listing: Listing, pets: boolean | undefined): boolean {
  if (!pets) return true;
  return listing.petFriendly === true;
}

function postedStamp(room: Listing): number {
  if (!room.postedAt) return 0;
  const stamp = Date.parse(room.postedAt);
  return Number.isNaN(stamp) ? 0 : stamp;
}

export function prefersShortLease(listing: Listing): boolean {
  return /6[\s-]*months?|short[\s-]*term|6\s*เดือน/i.test(`${listing.remark || ""}\n${listing.searchText || ""}`);
}

function sortMatches(rooms: Listing[], budget?: number, contract?: ContractChoice): Listing[] {
  return [...rooms].sort((a, b) => {
    if (contract === "6m") {
      const preferred = Number(prefersShortLease(b)) - Number(prefersShortLease(a));
      if (preferred !== 0) return preferred;
    }
    const byDate = postedStamp(b) - postedStamp(a);
    if (byDate !== 0) return byDate;
    if (budget != null) {
      const byPrice = Math.abs((a.price ?? 0) - budget) - Math.abs((b.price ?? 0) - budget);
      if (byPrice !== 0) return byPrice;
    }
    return (a.price ?? 0) - (b.price ?? 0);
  });
}

export type SearchResult = {
  kind: "results" | "low_budget" | "none";
  shown: Listing[];
  floorPrice?: number;
  floorRooms?: Listing[];
  /** Pet filter matched other fresh rooms outside the exact area or budget. */
  widened?: boolean;
};

export function searchRooms(all: Listing[], query: SearchQuery, now: Date): SearchResult {
  const visible = all.filter((room) => customerVisible(room, now));
  const pool = visible.filter(
    (room) => matchesArea(room, query.area) && matchesType(room, query.roomType) && matchesPets(room, query.pets),
  );
  if (query.pets) {
    const within = query.budget != null ? pool.filter((room) => (room.price ?? 0) <= query.budget!) : pool;
    if (within.length) return { kind: "results", shown: sortMatches(within, query.budget, query.contract).slice(0, 3) };
    const others = sortMatches(
      visible.filter((room) => room.petFriendly === true),
      query.budget,
      query.contract,
    ).slice(0, 3);
    if (others.length) return { kind: "results", shown: others, widened: true };
    return { kind: "none", shown: [] };
  }
  if (query.budget != null) {
    const within = pool.filter((room) => (room.price ?? 0) <= query.budget!);
    if (within.length) {
      return { kind: "results", shown: sortMatches(within, query.budget, query.contract).slice(0, 3) };
    }
    if (pool.length) {
      const floorPrice = Math.min(...pool.map((room) => room.price ?? Number.POSITIVE_INFINITY));
      const floorRooms = sortMatches(
        pool.filter((room) => room.price === floorPrice),
        floorPrice,
        query.contract,
      ).slice(0, 3);
      return { kind: "low_budget", shown: [], floorPrice, floorRooms };
    }
    return { kind: "none", shown: [] };
  }
  if (!pool.length) return { kind: "none", shown: [] };
  return { kind: "results", shown: sortMatches(pool, undefined, query.contract).slice(0, 3) };
}

export function roomsAboveBudget(
  all: Listing[],
  query: SearchQuery,
  now: Date,
): { shown: Listing[]; nextBudget?: number } {
  const prev = query.budget ?? 0;
  const pool = all.filter(
    (room) =>
      customerVisible(room, now) &&
      matchesArea(room, query.area) &&
      matchesType(room, query.roomType) &&
      matchesPets(room, query.pets) &&
      (room.price ?? 0) > prev,
  );
  const shown = sortMatches(pool, undefined, query.contract).slice(0, 3);
  const nextBudget = shown.length ? Math.max(...shown.map((room) => room.price ?? prev)) : undefined;
  return { shown, nextBudget };
}

export function similarRooms(all: Listing[], code: string, now: Date): Listing[] {
  const current = all.find((room) => room.code === code);
  const visible = all.filter((room) => customerVisible(room, now) && room.code !== code);
  if (!current) return [];
  const type = roomTypeOf(current.layout);
  const scored = visible.map((room) => {
    let score = 0;
    if (type !== "other" && roomTypeOf(room.layout) === type) score += 5;
    if (current.station && (matchesArea(room, current.station) || matchesArea(current, room.station))) {
      score += 4;
    }
    const base = current.price || room.price || 1;
    const diff = Math.abs((room.price ?? 0) - (current.price ?? 0)) / base;
    if (current.price && room.price && diff <= 0.2) score += 3;
    return { room, score, diff };
  });
  return scored
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score || a.diff - b.diff)
    .slice(0, 3)
    .map((item) => item.room);
}

export function toCard(listing: Listing, secrets?: string[]): RoomCard | null {
  if (listing.price == null) return null;
  const bag = secrets || collectSecrets([listing]);
  const noteBody = customerSafeText(listing.remark, bag);
  const note = [listing.petFriendly ? "🐾 Pet-friendly" : "", noteBody].filter(Boolean).join("\n");
  return {
    code: listing.code,
    condoName: customerSafeText(listing.condoName, bag) || listing.condoName,
    price: listing.price,
    station: listing.station,
    layout: listing.layout,
    sqm: listing.sqm,
    postLink: /^https:\/\/\S+$/i.test(listing.myPostLink.trim()) ? listing.myPostLink.trim() : "",
    photoUrl: /^https:\/\/\S+$/i.test(listing.photoUrl.trim()) ? listing.photoUrl.trim() : "",
    note: note.length > 140 ? `${note.slice(0, 137)}…` : note,
  };
}

export function parseContract(text: string): ContractChoice | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  if (/6[\s-]*months?|6\s*เดือน|၆\s*လ|หกเดือน/.test(s)) return "6m";
  if (/1[\s-]*years?|one year|1\s*ปี|၁\s*နှစ်|หนึ่งปี/.test(s)) return "1y";
  return null;
}

export function parseBudget(text: string): number | null {
  return parsePrice(text);
}

export function parseRoomType(text: string): RoomTypeChoice | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  if (/^(any|all|whatever|ไม่จำกัด|ทุกแบบ|ဘာမဆို)$/.test(s)) return "any";
  if (/studio|สตูดิโอ|စတူဒီယို/.test(s)) return "studio";
  if (/(^|[^\d])3\s*br\b|3\s*bed|three[\s-]*bed|3\s*ห้อง|၃\s*အိပ်/.test(s)) return "3br";
  if (/(^|[^\d])2\s*br\b|2\s*bed|two[\s-]*bed|2\s*ห้อง/.test(s)) return "2br";
  if (/(^|[^\d])1\s*br\b|1\s*bed|one[\s-]*bed|1\s*ห้อง/.test(s)) return "1br";
  if (/^studio$/.test(s)) return "studio";
  return null;
}

export function parseSearch(text: string): SearchQuery | null {
  const pets = mentionsPets(text);
  let working = text.trim();
  if (!working) return null;
  working = working
    .replace(/pet[\s-]*friendly/gi, " ")
    .replace(/\b(?:pets?|dogs?|cats?)\b/gi, " ")
    .replace(/ခွေး|ကြောင်|တိရစ္ဆာန်|สัตว์เลี้ยง|หมา|แมว/g, " ");
  let budget: number | undefined;
  let roomType: RoomTypeChoice | undefined;

  const k = working.match(/(?:฿|thb)?\s*(\d+(?:\.\d+)?)\s*k\b/i);
  if (k) {
    budget = Math.round(parseFloat(k[1]) * 1000);
    working = working.replace(k[0], " ");
  } else {
    const n = working.match(/(?:฿|thb)?\s*(\d{1,3}(?:,\d{3})+|\d{4,7})\b/i);
    if (n) {
      budget = parseInt(n[1].replace(/,/g, ""), 10);
      working = working.replace(n[0], " ");
    }
  }

  const typePatterns: [RoomTypeChoice, RegExp][] = [
    ["studio", /\bstudio\b|สตูดิโอ|စတူဒီယို/i],
    ["3br", /\b3\s*br\b|\b3\s*bed(?:room)?s?\b|\bthree[\s-]*bed(?:room)?s?\b|3\s*ห้องนอน/i],
    ["2br", /\b2\s*br\b|\b2\s*bed(?:room)?s?\b|\btwo[\s-]*bed(?:room)?s?\b|2\s*ห้องนอน/i],
    ["1br", /\b1\s*br\b|\b1\s*bed(?:room)?s?\b|\bone[\s-]*bed(?:room)?s?\b|1\s*ห้องนอน/i],
  ];
  for (const [type, pattern] of typePatterns) {
    if (pattern.test(working)) {
      roomType = type;
      working = working.replace(pattern, " ");
      break;
    }
  }

  const area = working
    .replace(/[฿,]/g, " ")
    .replace(/\b(near|around|at|in|bkk|bangkok)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const query: SearchQuery = {};
  if (area.length >= 3) query.area = area;
  if (budget != null) query.budget = budget;
  if (roomType) query.roomType = roomType;
  if (pets) query.pets = true;
  if (!query.area && query.budget == null && !query.roomType && !query.pets) return null;
  return query;
}

const PET_QUERY = /(?:^|[^\p{L}\p{N}])(?:pets?|pet[\s-]*friendly|dogs?|cats?)(?=[^\p{L}\p{N}]|$)|ခွေး|ကြောင်|တိရစ္ဆာန်|สัตว์เลี้ยง|หมา|แมว/iu;

export function mentionsPets(text: string): boolean {
  return PET_QUERY.test(text.trim());
}

export function isFreeTextSearch(text: string): boolean {
  const parsed = parseSearch(text);
  if (!parsed) return false;
  if (parsed.pets && !parsed.area && parsed.budget == null && !parsed.roomType) return true;
  const signals = [parsed.area, parsed.budget, parsed.roomType, parsed.pets ? "pets" : null].filter((value) => value != null).length;
  return signals >= 2;
}

export function describeQuery(query: SearchQuery): string {
  const bits: string[] = [];
  if (query.area) bits.push(query.area);
  if (query.roomType && query.roomType !== "any") bits.push(query.roomType.toUpperCase());
  if (query.pets) bits.push("pet-friendly");
  if (query.contract === "1y") bits.push("1 year");
  if (query.contract === "6m") bits.push("6 months");
  if (query.budget != null && query.budget < 900000) bits.push(`up to ฿${query.budget.toLocaleString("en-US")}`);
  return bits.join(", ") || "that request";
}

export function baht(amount: number): string {
  return `฿${amount.toLocaleString("en-US")}`;
}

export function findListing(all: Listing[], code: string): Listing | undefined {
  return all.find((room) => room.code.toLowerCase() === code.trim().toLowerCase());
}

export function matchRoomQuery(
  all: Listing[],
  text: string,
  now: Date,
): { kind: "one"; room: Listing } | { kind: "many"; rooms: Listing[] } | { kind: "none" } {
  const visible = all.filter((room) => customerVisible(room, now));
  const exact = visible.find((room) => room.code.toLowerCase() === text.trim().toLowerCase());
  if (exact) return { kind: "one", room: exact };
  const area = norm(text);
  if (area.length < 3) return { kind: "none" };
  const hits = visible.filter((room) => norm(room.condoName).includes(area) || norm(room.code) === area);
  if (hits.length === 1) return { kind: "one", room: hits[0] };
  if (hits.length > 1) return { kind: "many", rooms: hits.slice(0, 3) };
  return { kind: "none" };
}

export function areaSuggestions(all: Listing[], now: Date): string[] {
  const counts = new Map<string, number>();
  for (const room of all) {
    if (!customerVisible(room, now) || !room.station.trim()) continue;
    counts.set(room.station.trim(), (counts.get(room.station.trim()) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([station]) => station);
}
