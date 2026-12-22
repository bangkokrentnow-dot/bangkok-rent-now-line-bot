import { collectSecrets, customerSafeText } from "../redact.js";
import type { ContractChoice, Listing, RoomCard, RoomType, RoomTypeChoice, SearchQuery } from "../types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 14 * DAY_MS;

/** Spelling variants of one station or road. Nearby stations are not grouped together. */
const PLACE_ALIASES: string[][] = [
  ["asok", "asoke", "อโศก"],
  ["phrom phong", "phromphong", "พร้อมพงษ์"],
  ["thong lo", "thonglor", "ทองหล่อ"],
  ["ekkamai", "เอกมัย"],
  ["phra khanong", "พระโขนง"],
  ["on nut", "onnut", "อ่อนนุช"],
  ["bang chak", "บางจาก"],
  ["punnawithi", "ปุณณวิถี"],
  ["udom suk", "udomsuk", "อุดมสุข"],
  ["bang na", "bangna", "บางนา"],
  ["bearing", "แบริ่ง"],
  ["phloen chit", "ploenchit", "ploen chit", "เพลินจิต"],
  ["nana", "นานา"],
  ["chit lom", "chidlom", "ชิดลม"],
  ["siam", "สยาม"],
  ["sala daeng", "ศาลาแดง"],
  ["silom", "si lom", "สีลม"],
  ["saphan taksin", "taksin", "สะพานตากสิน"],
  ["krung thon buri"],
  ["wongwian yai", "วงเวียนใหญ่"],
  ["pho nimit"],
  ["talat phlu"],
  ["wutthakat"],
  ["bang wa"],
  ["national stadium"],
  ["ratchadamri"],
  ["chong nonsi"],
  ["surasak", "สุรศักดิ์"],
  ["saint louis", "st louis"],
  ["khlong toei", "คลองเตย"],
  ["queen sirikit", "queen sirikit national convention center"],
  ["lumphini", "ลุมพินี"],
  ["sam yan"],
  ["hua lamphong"],
  ["wat mangkon"],
  ["sam yot"],
  ["sanam chai"],
  ["itsaraphap"],
  ["phetchaburi", "เพชรบุรี"],
  ["sukhumvit mrt"],
  ["rama 9", "rama9", "phra ram 9", "phraram 9", "พระราม 9", "พระราม9"],
  ["rama 8", "rama8", "phra ram 8", "พระราม 8"],
  ["rama 4", "rama4", "phra ram 4", "พระราม 4", "พระราม4"],
  ["rama 3", "rama3", "phra ram 3", "พระราม 3"],
  ["rama 2", "rama2", "phra ram 2", "พระราม 2"],
  ["ratchadaphisek", "ratchada", "รัชดา"],
  ["huai khwang", "ห้วยขวาง"],
  ["sutthisan"],
  ["rattanakosin"],
  ["lat phrao", "ladprao", "ลาดพร้าว"],
  ["phahon yothin", "phahonyothin"],
  ["chatuchak", "mo chit", "หมอชิต", "จตุจักร"],
  ["ari", "อารีย์"],
  ["saphan khwai", "สะพานควาย"],
  ["sena nikhom", "เสนานิคม"],
  ["kaset", "เกษตรศาสตร์"],
  ["nawamin", "นวมินทร์"],
  ["ramkhamhaeng", "รามคำแหง"],
  ["hua mak", "หัวหมาก"],
  ["srinakarin", "ศรีนครินทร์"],
  ["samrong", "สำโรง"],
  ["sathorn", "sathon", "สาทร"],
  ["phaya thai", "phayathai", "พญาไท"],
  ["victory monument", "อนุสาวรีย์ชัยสมรภูมิ", "อนุสาวรีย์"],
  ["cultural centre", "thailand cultural centre", "ศูนย์วัฒนธรรม"],
  ["asoke rama 9", "asok rama 9"],
];

/** Broad first-step zones. These apply only when the customer picks the zone, not when they name one station. */
const ZONE_STATIONS: Record<string, string[]> = {
  sukhumvit: ["nana", "asok", "phrom phong", "thong lo", "ekkamai", "phra khanong", "on nut", "bang chak", "punnawithi", "udom suk", "phloen chit", "chit lom"],
  "sathorn silom": ["sathorn", "silom", "sala daeng", "chong nonsi", "surasak", "saphan taksin", "saint louis"],
  "rama 9": ["rama 9", "asoke rama 9", "asok rama 9"],
  "ratchada huai khwang": ["ratchada", "huai khwang", "sutthisan", "cultural centre", "ladprao"],
  "ari phaya thai": ["ari", "phaya thai", "saphan khwai", "victory monument"],
  "bang na on nut": ["bang na", "on nut", "bearing", "udom suk", "bang chak", "punnawithi"],
};

const ZONE_CHOICES: Record<string, { label: string; query: string; allKey?: string }[]> = {
  sukhumvit: [
    { label: "Nana / Asok", query: "Nana / Asok" },
    { label: "Phrom Phong", query: "Phrom Phong" },
    { label: "Thong Lo", query: "Thong Lo" },
    { label: "Ekkamai", query: "Ekkamai" },
    { label: "Phra Khanong", query: "Phra Khanong" },
    { label: "On Nut", query: "On Nut" },
    { label: "All Sukhumvit", query: "Sukhumvit", allKey: "all_sukhumvit" },
  ],
  "sathorn silom": [
    { label: "Chong Nonsi", query: "Chong Nonsi" },
    { label: "Sala Daeng", query: "Sala Daeng" },
    { label: "Surasak", query: "Surasak" },
    { label: "Saphan Taksin", query: "Saphan Taksin" },
    { label: "All Sathorn", query: "Sathorn / Silom", allKey: "all_sathorn" },
  ],
  "rama 9": [
    { label: "MRT Phra Ram 9", query: "MRT Phra Ram 9" },
    { label: "Asoke-Rama 9", query: "Asoke-Rama 9" },
    { label: "All Rama 9", query: "Rama 9", allKey: "all_rama9" },
  ],
  "ratchada huai khwang": [
    { label: "Huai Khwang", query: "Huai Khwang" },
    { label: "Cultural Centre", query: "Cultural Centre" },
    { label: "Sutthisan", query: "Sutthisan" },
    { label: "Ladprao", query: "Ladprao" },
    { label: "All Ratchada", query: "Ratchada / Huai Khwang", allKey: "all_ratchada" },
  ],
  "ari phaya thai": [
    { label: "Ari", query: "Ari" },
    { label: "Phaya Thai", query: "Phaya Thai" },
    { label: "Victory Monument", query: "Victory Monument" },
    { label: "Saphan Khwai", query: "Saphan Khwai" },
    { label: "All Ari", query: "Ari / Phaya Thai", allKey: "all_ari" },
  ],
  "bang na on nut": [
    { label: "On Nut", query: "On Nut" },
    { label: "Bang Chak", query: "Bang Chak" },
    { label: "Punnawithi", query: "Punnawithi" },
    { label: "Udom Suk", query: "Udom Suk" },
    { label: "Bang Na", query: "Bang Na" },
    { label: "All Bang Na", query: "Bang Na / On Nut", allKey: "all_bangna" },
  ],
};

export const AREA_ZONE_BUTTONS = [
  { label: "Sukhumvit", query: "Sukhumvit" },
  { label: "Sathorn / Silom", query: "Sathorn / Silom" },
  { label: "Rama 9", query: "Rama 9" },
  { label: "Ratchada/Huai Khwang", query: "Ratchada / Huai Khwang" },
  { label: "Ari / Phaya Thai", query: "Ari / Phaya Thai" },
  { label: "Bang Na / On Nut", query: "Bang Na / On Nut" },
] as const;

const GENERIC_TOKENS = new Set([
  "phra",
  "ram",
  "rama",
  "bts",
  "mrt",
  "arl",
  "bang",
  "sukhumvit",
  "station",
  "road",
  "soi",
  "khlong",
]);

export function norm(value: string): string {
  const folded = value
    .toLowerCase()
    .replace(/[๐-๙]/g, (digit) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(digit)));
  return folded
    .replace(/\brama\s+ix\b/g, "rama 9")
    .replace(/\brama\s+viii\b/g, "rama 8")
    .replace(/\brama\s+iv\b/g, "rama 4")
    .replace(/\brama\s+iii\b/g, "rama 3")
    .replace(/\brama\s+ii\b/g, "rama 2")
    .replace(/\b(bts|mrt|arl|airport rail link|station)\b/g, " ")
    .replace(/[^a-z0-9\u0e00-\u0e7f\u1000-\u109f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CALENDAR_YEAR = /^(?:202[4-9]|203[0-5])$/;
const MONTH_BEFORE_YEAR =
  /(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\s+$/i;
const BUDGET_CUE = /(?:฿|thb|baht|budget|under|max|บาท|งบ|ဘတ်)/i;

function calendarYearRejected(text: string, index: number, token: string, value: number): boolean {
  if (!CALENDAR_YEAR.test(String(value))) return false;
  const before = text.slice(0, index);
  if (MONTH_BEFORE_YEAR.test(before) || /\bin\s+$/i.test(before)) return true;
  const around = text.slice(Math.max(0, index - 16), index + token.length + 16);
  return !BUDGET_CUE.test(around);
}

export function parsePrice(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  const k = text.match(/(\d+(?:\.\d+)?)\s*k\b/);
  if (k) return Math.round(parseFloat(k[1]) * 1000);
  const withComma = text.match(/(\d{1,3}(?:,\d{3})+)/);
  if (withComma && withComma.index != null) {
    const value = parseInt(withComma[1].replace(/,/g, ""), 10);
    if (!calendarYearRejected(text, withComma.index, withComma[1], value)) return value;
  }
  for (const match of text.matchAll(/(\d{4,7})/g)) {
    const value = parseInt(match[1], 10);
    if (calendarYearRejected(text, match.index || 0, match[1], value)) continue;
    return value;
  }
  return null;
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

function containsPhrase(hay: string, phrase: string): boolean {
  if (!phrase) return false;
  return ` ${hay} `.includes(` ${phrase} `);
}

function containsAlias(hay: string, alias: string): boolean {
  if (containsPhrase(hay, alias)) return true;
  if (!/\d/.test(alias)) return false;
  const compactHay = hay.replace(/\s+/g, "");
  const compactAlias = alias.replace(/\s+/g, "");
  return new RegExp(`${compactAlias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\d)`).test(compactHay);
}

function groupsFor(area: string): string[][] {
  let best = 0;
  const hits: { group: string[]; len: number }[] = [];
  for (const group of PLACE_ALIASES) {
    let len = 0;
    for (const alias of group) {
      if (containsAlias(area, alias)) len = Math.max(len, [...alias].length);
    }
    if (len > 0) hits.push({ group, len });
    if (len > best) best = len;
  }
  return hits.filter((hit) => hit.len === best).map((hit) => hit.group);
}

export function isBroadZone(areaRaw: string): boolean {
  return Boolean(ZONE_STATIONS[norm(areaRaw)]);
}

export function stationChoices(zoneQuery: string): { label: string; query: string; allKey?: string }[] {
  return ZONE_CHOICES[norm(zoneQuery)] ?? [];
}

function isGenericQuery(area: string): boolean {
  const specific = area
    .split(" ")
    .filter((token) => token && !GENERIC_TOKENS.has(token) && !/^\d+$/.test(token));
  return specific.length === 0;
}

function placeHay(listing: Listing): string {
  return norm(
    [listing.station, listing.area, listing.location, listing.condoName, listing.searchText].filter(Boolean).join(" "),
  );
}

function phrasesForZone(key: string): string[] {
  const names = ZONE_STATIONS[key] ?? [];
  const phrases = new Set<string>();
  for (const name of names) {
    const normalized = norm(name);
    const group = PLACE_ALIASES.find((aliases) => aliases.includes(normalized));
    if (group) group.forEach((alias) => phrases.add(alias));
    else if (normalized) phrases.add(normalized);
  }
  return [...phrases];
}

function matchesZone(listing: Listing, area: string): boolean | null {
  if (!ZONE_STATIONS[area]) return null;
  const hay = placeHay(listing);
  if (phrasesForZone(area).some((alias) => containsAlias(hay, alias))) return true;
  if (area === "sukhumvit") {
    const fields = [listing.station, listing.area, listing.location].map((value) => norm(value || ""));
    if (fields.includes("sukhumvit")) return true;
  }
  return false;
}

export function matchesArea(listing: Listing, areaRaw: string | undefined): boolean {
  if (!areaRaw || !areaRaw.trim()) return true;
  const area = norm(areaRaw);
  if (!area) return true;
  const zone = matchesZone(listing, area);
  if (zone != null) return zone;
  const hay = placeHay(listing);
  if (!hay) return false;
  const groups = groupsFor(area);
  if (groups.length) {
    const aliases = new Set(groups.flat());
    return [...aliases].some((alias) => containsAlias(hay, alias));
  }
  if (isGenericQuery(area)) return false;
  return containsPhrase(hay, area);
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
  /** Pet filter or a nearby-station fallback, not an exact station hit. */
  widened?: boolean;
  /** Shown rooms are from stops near the chosen station. */
  nearby?: boolean;
  stationLabel?: string;
  zoneLabel?: string;
  nearbyStops?: string[];
};

/** Real line order. A station's nearby fallback is two stops either side. */
const LINES: string[][] = [
  [
    "saphan khwai",
    "ari",
    "sanam pao",
    "victory monument",
    "phaya thai",
    "ratchathewi",
    "siam",
    "chit lom",
    "phloen chit",
    "nana",
    "asok",
    "phrom phong",
    "thong lo",
    "ekkamai",
    "phra khanong",
    "on nut",
    "bang chak",
    "punnawithi",
    "udom suk",
    "bang na",
    "bearing",
  ],
  [
    "national stadium",
    "siam",
    "ratchadamri",
    "sala daeng",
    "chong nonsi",
    "saint louis",
    "surasak",
    "saphan taksin",
    "krung thon buri",
    "wongwian yai",
  ],
  [
    "ladprao",
    "ratchadaphisek",
    "sutthisan",
    "huai khwang",
    "cultural centre",
    "phra ram 9",
    "phetchaburi",
    "sukhumvit",
    "queen sirikit",
    "khlong toei",
    "lumphini",
    "silom",
    "sam yan",
  ],
];

const ZONE_LOOKUP = ["bang na on nut", "rama 9", "sathorn silom", "ratchada huai khwang", "ari phaya thai", "sukhumvit"];

const STOP_LABELS: Record<string, string> = {
  "bang chak": "Bang Chak",
  "udom suk": "Udom Suk",
  "on nut": "On Nut",
  "bang na": "Bang Na",
  punnawithi: "Punnawithi",
  "phra khanong": "Phra Khanong",
  "phra ram 9": "MRT Phra Ram 9",
  asok: "Asok",
  "thong lo": "Thong Lo",
  ekkamai: "Ekkamai",
  "chong nonsi": "Chong Nonsi",
};

function lineIdFor(group: string[]): string | null {
  for (const alias of group) {
    if (LINES.some((line) => line.includes(alias))) return alias;
  }
  return null;
}

export function canonicalStop(areaRaw: string | undefined): string | null {
  const area = norm(areaRaw || "");
  if (!area || isBroadZone(area)) return null;
  let bestId = "";
  let bestLen = 0;
  const consider = (id: string, alias: string) => {
    if (!containsAlias(area, alias) && area !== alias) return;
    const len = [...alias].length;
    if (len > bestLen) {
      bestId = id;
      bestLen = len;
    }
  };
  for (const group of PLACE_ALIASES) {
    const id = lineIdFor(group);
    if (!id) continue;
    for (const alias of group) consider(id, alias);
  }
  for (const line of LINES) {
    for (const id of line) consider(id, id);
  }
  return bestId || null;
}

function listingStop(listing: Listing): string | null {
  return canonicalStop(listing.station) || canonicalStop(listing.area) || canonicalStop(listing.location);
}

function nearbyStops(stationId: string, radius = 2): { id: string; distance: number }[] {
  const found = new Map<string, number>();
  for (const line of LINES) {
    const index = line.indexOf(stationId);
    if (index < 0) continue;
    for (let distance = 1; distance <= radius; distance += 1) {
      for (const at of [index - distance, index + distance]) {
        if (at < 0 || at >= line.length) continue;
        const id = line[at];
        const previous = found.get(id);
        if (previous == null || distance < previous) found.set(id, distance);
      }
    }
  }
  return [...found.entries()]
    .map(([id, distance]) => ({ id, distance }))
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
}

function parentZoneKey(stationId: string, preferred?: string): string | null {
  const preferredKey = norm(preferred || "");
  const includes = (key: string) => phrasesForZone(key).includes(stationId);
  if (preferredKey && ZONE_STATIONS[preferredKey] && includes(preferredKey)) return preferredKey;
  return ZONE_LOOKUP.find((key) => includes(key)) ?? null;
}

function zoneLabel(key: string): string {
  return AREA_ZONE_BUTTONS.find((zone) => norm(zone.query) === key)?.label || key;
}

function stopLabel(id: string): string {
  return STOP_LABELS[id] || id;
}

function withinBudget(rooms: Listing[], budget?: number): Listing[] {
  if (budget == null) return rooms;
  return rooms.filter((room) => (room.price ?? 0) <= budget);
}

function lowBudget(pool: Listing[], budget: number, contract?: ContractChoice): SearchResult | null {
  if (!pool.length) return null;
  const floorPrice = Math.min(...pool.map((room) => room.price ?? Number.POSITIVE_INFINITY));
  if (!Number.isFinite(floorPrice) || floorPrice <= budget) return null;
  return {
    kind: "low_budget",
    shown: [],
    floorPrice,
    floorRooms: sortMatches(
      pool.filter((room) => room.price === floorPrice),
      floorPrice,
      contract,
    ).slice(0, 3),
  };
}

export function searchRooms(all: Listing[], query: SearchQuery, now: Date): SearchResult {
  const visible = all.filter((room) => customerVisible(room, now));
  const typed = visible.filter((room) => matchesType(room, query.roomType) && matchesPets(room, query.pets));
  const stopId = query.area && !isBroadZone(query.area) ? canonicalStop(query.area) : null;
  const exact = typed.filter((room) => matchesArea(room, query.area));
  const withinExact = withinBudget(exact, query.budget);
  if (withinExact.length) {
    return { kind: "results", shown: sortMatches(withinExact, query.budget, query.contract).slice(0, 3) };
  }
  if (stopId && query.budget != null) {
    const near = nearbyStops(stopId);
    const nearIds = new Map(near.map((stop) => [stop.id, stop.distance]));
    const nearbyRooms = typed
      .map((room) => {
        const id = listingStop(room);
        const distance = id ? nearIds.get(id) : undefined;
        return distance ? { room, distance, id } : null;
      })
      .filter((item): item is { room: Listing; distance: number; id: string } => Boolean(item))
      .filter((item) => (item.room.price ?? 0) <= query.budget!);
    if (nearbyRooms.length) {
      nearbyRooms.sort((a, b) => {
        if (a.distance !== b.distance) return a.distance - b.distance;
        if (query.contract === "6m") {
          const preferred = Number(prefersShortLease(b.room)) - Number(prefersShortLease(a.room));
          if (preferred !== 0) return preferred;
        }
        const byDate = postedStamp(b.room) - postedStamp(a.room);
        if (byDate !== 0) return byDate;
        return (a.room.price ?? 0) - (b.room.price ?? 0);
      });
      const ordered = nearbyRooms.map((item) => item.room).slice(0, 3);
      const stops: string[] = [];
      for (const item of nearbyRooms) {
        const label = stopLabel(item.id);
        if (!stops.includes(label)) stops.push(label);
        if (stops.length === 3) break;
      }
      const zoneKey = parentZoneKey(stopId, query.zone);
      return {
        kind: "results",
        shown: ordered,
        widened: true,
        nearby: true,
        stationLabel: query.area,
        zoneLabel: zoneKey ? zoneLabel(zoneKey) : "",
        nearbyStops: stops,
      };
    }
    const zoneKey = parentZoneKey(stopId, query.zone);
    if (zoneKey) {
      const zoneRooms = typed.filter((room) => matchesArea(room, zoneKey) && listingStop(room) !== stopId);
      const zoneWithin = withinBudget(zoneRooms, query.budget);
      if (zoneWithin.length) {
        return {
          kind: "results",
          shown: sortMatches(zoneWithin, query.budget, query.contract).slice(0, 3),
          widened: true,
          nearby: true,
          stationLabel: query.area,
          zoneLabel: zoneLabel(zoneKey),
          nearbyStops: [],
        };
      }
      return lowBudget(typed.filter((room) => matchesArea(room, zoneKey) || listingStop(room) === stopId), query.budget, query.contract) || { kind: "none", shown: [] };
    }
    return lowBudget(exact, query.budget, query.contract) || { kind: "none", shown: [] };
  }
  if (query.budget != null) {
    return lowBudget(exact, query.budget, query.contract) || { kind: "none", shown: [] };
  }
  if (!exact.length) return { kind: "none", shown: [] };
  return { kind: "results", shown: sortMatches(exact, undefined, query.contract).slice(0, 3) };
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
  const noteBody = tidyRemark(customerSafeText(listing.remark, bag));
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

const INTERNAL_NOTE_SOURCE = "\\b(?:sic[- ]+sheet|co[-\\s]?agent|internal|sheet|owner)\\b";

/** Drop source tags such as "SIC sheet" before a remark is shown on a customer card. */
export function hideInternalNotes(text: string): string {
  const pattern = new RegExp(INTERNAL_NOTE_SOURCE, "gi");
  if (!pattern.test(text)) return text;
  pattern.lastIndex = 0;
  return text
    .replace(pattern, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/(?:,\s*){2,}/g, ", ")
    .replace(/(?:^[\s,;|/·•\-–—.。]+)|(?:[\s,;|/·•\-–—.。]+$)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function tidyRemark(text: string): string {
  return hideInternalNotes(text).replace(/^(?:[\s.。,，、:;·•\-–—|/]+)+/u, "").trim();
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
    const parsedBudget = parsePrice(working);
    if (parsedBudget != null) {
      budget = parsedBudget;
      const token = working.match(/(?:฿|thb)?\s*(?:\d{1,3}(?:,\d{3})+|\d{4,7})\b/i);
      if (token) working = working.replace(token[0], " ");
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

const CONVERSATION =
  /\b(?:negotiate|discount|possible|move[\s-]*in|interested in (?:your|the|this) room)\b/i;
const PHOTO_REF = /\b(?:screenshot|photo|picture)\b|ภาพ|รูป|ဓာတ်ပုံ/i;

/** Long customer questions that should go to the team instead of a room search. */
export function isConversationalInquiry(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || menuLike(trimmed)) return false;
  if (CONVERSATION.test(trimmed)) return true;
  if (PHOTO_REF.test(trimmed) && !mentionsKnownPlace(trimmed)) return true;
  return false;
}

function menuLike(text: string): boolean {
  return /^(?:find(?:\s+a)?\s+rooms?|fine\s+rooms?|search\s+rooms?|room)$/i.test(text);
}

function mentionsKnownPlace(text: string): boolean {
  const area = norm(text);
  if (!area) return false;
  if (isBroadZone(text)) return true;
  for (const group of PLACE_ALIASES) {
    if (group.some((alias) => alias.length >= 3 && area.includes(alias))) return true;
  }
  return false;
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
