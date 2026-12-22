import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSampleListings } from "../src/listings/sample.js";
import { AREA_ZONE_BUTTONS, customerVisible, isBroadZone, matchesArea, mentionsPets, parseSearch, prefersShortLease, searchRooms, stationChoices, tidyRemark, toCard, visibilityOf } from "../src/listings/search.js";
import { t } from "../src/i18n.js";
import {
  ListingsService,
  isPetFriendlyListing,
  joinSearchIndex,
  parseCsv,
  parseSearchIndex,
  parseSheetValues,
  publicSheetCsvUrl,
} from "../src/listings/sheets.js";
import { buildRichMenu } from "../src/line.js";
import type { Listing } from "../src/types.js";

const now = new Date("2026-12-21T00:00:00.000Z");

function room(partial: Partial<Listing> & Pick<Listing, "code" | "price">): Listing {
  return {
    condoName: partial.condoName || partial.code,
    station: partial.station || "",
    layout: partial.layout || "1BR 1BA",
    sqm: partial.sqm || "30",
    ownerAgent: partial.ownerAgent || "Owner",
    status: partial.status || "Available",
    myPostLink: partial.myPostLink ?? "https://www.facebook.com/gyingyin123/posts/1",
    originalLink: "",
    contact: partial.contact || "",
    remark: partial.remark || "",
    video: "",
    photoUrl: "",
    sourceKey: partial.code,
    rentedDate: "",
    postedAt: partial.postedAt === undefined ? new Date("2026-12-01T00:00:00.000Z").toISOString() : partial.postedAt,
    ...partial,
  };
}

describe("listing rules", () => {
  it("shows only Available rooms posted within the last 14 days", () => {
    const day = 24 * 60 * 60 * 1000;
    const fresh = room({ code: "A", price: 50000, postedAt: new Date(now.getTime() - 13 * day).toISOString() });
    const stale = room({ code: "B", price: 50000, postedAt: new Date(now.getTime() - 15 * day).toISOString() });
    const cheapStale = room({ code: "C", price: 15000, postedAt: new Date(now.getTime() - 15 * day).toISOString() });
    const noPost = room({ code: "E", price: 15000, myPostLink: "" });
    const rented = room({ code: "F", price: 9000, status: "Rented" });
    const undated = room({ code: "G", price: 15000, postedAt: null });
    assert.equal(customerVisible(fresh, now), true);
    assert.match(visibilityOf(fresh, now).reason, /13 days ago/);
    assert.equal(customerVisible(stale, now), false);
    assert.match(visibilityOf(stale, now).reason, /limit 14 days/);
    assert.equal(customerVisible(cheapStale, now), false);
    assert.match(visibilityOf(noPost, now).reason, /Facebook/);
    assert.equal(customerVisible(rented, now), false);
    assert.equal(customerVisible(undated, now), false);
    assert.match(visibilityOf(undated, now).reason, /No post date/);
    const older = room({
      code: "old",
      price: 18000,
      condoName: "Older On Nut",
      station: "BTS On Nut",
      postedAt: new Date(now.getTime() - 10 * day).toISOString(),
    });
    const newer = room({
      code: "new",
      price: 22000,
      condoName: "Newer On Nut",
      station: "BTS On Nut",
      postedAt: new Date(now.getTime() - 1 * day).toISOString(),
    });
    const found = searchRooms([older, newer], { area: "On Nut", budget: 25000, roomType: "1br" }, now);
    assert.deepEqual(found.shown.map((item) => item.code), ["new", "old"]);
  });

  it("parses a free-text search and the sheet headers", () => {
    assert.deepEqual(parseSearch("Asoke 1BR 20k"), { area: "Asoke", budget: 20000, roomType: "1br" });
    assert.equal(parseSearch("February 2027")?.budget, undefined);
    assert.equal(parseSearch("move in in 2027")?.budget, undefined);
    const parsed = parseSheetValues([
      ["Code", "Condo Name", "Price", "Station", "LO", "Sqm", "Owner/Agent", "Status", "My Post Link", "Contact", "Remark", "Posted Date", "Source Key"],
      ["BKKN-1", "Quintara Phume", "19,000", "BTS Phrom Phong", "1BR 1BA", "34", "CANARY-OWNER", "Available", "https://facebook.com/p/1", "099-000-0000", "Room 12/345", "2026-12-11", "SRC-1"],
    ]);
    assert.equal(parsed[0].price, 19000);
    assert.equal(parsed[0].contact, "099-000-0000");
    assert.equal(parsed[0].postedAt?.slice(0, 10), "2026-12-11");
  });

  it("uses the sample list for Asoke, low budget, and hidden rows", () => {
    const rooms = buildSampleListings(now);
    const phrom = searchRooms(rooms, { area: "Phrom Phong", budget: 20000, roomType: "1br" }, now);
    assert.deepEqual(phrom.shown.map((room) => room.code), ["BKKN-19000"]);
    const asoke = searchRooms(rooms, { area: "Asoke", budget: 20000, roomType: "1br" }, now);
    assert.equal(asoke.nearby, true);
    assert.equal(asoke.shown.some((room) => room.code === "BKKN-19000"), true);
    const low = searchRooms(rooms, { budget: 5000, roomType: "studio" }, now);
    assert.equal(low.kind, "low_budget");
    assert.equal(low.floorPrice, 11000);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-32000")!, now), true);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-12500")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-16000")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-20001")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-10000")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-13500")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-55000")!, now), false);
  });

  it("reads a public CSV sheet with quoted commas and no posted date", async () => {
    const csv = [
      "Code,Condo Name,Price,Station,LO,Sqm,Owner/Agent,Status,My Post Link,Original Link,Contact,Remark,Video,Source Key,Rented Date",
      'BKKN-9,"Quintara, Phume","19,000","BTS Phrom Phong","1BR, 1BA",34,CANARY-OWNER,Available,https://facebook.com/p/9,https://secret.example/x,099-000-0000,"Room 12/345, ""near"" lift"',
      'BKKN-8,"Tower\nTwo",15000,BTS Asok,Studio,22,Owner,Available,https://facebook.com/p/8,,,,,',
    ].join("\n");
    const rows = parseCsv(csv);
    assert.equal(rows[1][1], "Quintara, Phume");
    assert.equal(rows[1][4], "1BR, 1BA");
    assert.equal(rows[1][11], 'Room 12/345, "near" lift');
    assert.equal(rows[2][1], "Tower\nTwo");
    const parsed = parseSheetValues(rows);
    assert.equal(parsed[0].price, 19000);
    assert.equal(parsed[0].postedAt, null);
    assert.equal(parsed[0].layout, "1BR, 1BA");
    assert.equal(customerVisible(parsed[0], now), false);
    const card = toCard(parsed[0]);
    assert.ok(card);
    const packed = JSON.stringify(card);
    assert.equal(packed.includes("CANARY-OWNER"), false);
    assert.equal(packed.includes("099-000-0000"), false);
    assert.equal(packed.includes("12/345"), false);
    assert.equal(packed.includes("secret.example"), false);
    assert.match(packed, /Quintara, Phume/);
    assert.match(packed, /facebook\.com\/p\/9/);

    const calls: string[] = [];
    const service = new ListingsService(
      {},
      async (input) => {
        calls.push(String(input));
        return new Response(csv, { status: 200 });
      },
      () => now,
    );
    const inventory = await service.get();
    assert.equal(inventory.source, "sheet");
    assert.equal(inventory.configured, true);
    assert.equal(inventory.rooms[0]?.condoName, "Quintara, Phume");
    assert.equal(calls[0], publicSheetCsvUrl({}));
    assert.match(calls[0], /\/d\/13rt8pCAiW5DKu9qVo6LmrffUn4e1XJDhsLqIr_TOfjA\/gviz\/tq\?tqx=out:csv&sheet=Sheet1/);
    assert.equal(calls[1], publicSheetCsvUrl({}, "Search Index"));
    assert.match(calls[1], /sheet=Search%20Index/);
  });

  it("joins Search Index for posted date, cover photo, and area search", () => {
    const sheet = parseSheetValues([
      ["Code", "Condo Name", "Price", "Station", "LO", "Status", "My Post Link"],
      ["BKKN-1", "Quintara Phume", "19000", "", "1BR 1BA", "Available", ""],
    ]);
    const index = parseSearchIndex([
      [
        "Code",
        "Condo",
        "Area",
        "Station",
        "Price",
        "Type",
        "Layout",
        "Beds",
        "Sqm",
        "Floor",
        "Sale price",
        "Pets",
        "Available from",
        "Posted",
        "Post link",
        "Cover photo",
        "Search text",
        "Updated",
      ],
      [
        "BKKN-1",
        "Quintara Phume",
        "Sukhumvit",
        "BTS Phrom Phong",
        "19000",
        "Condo",
        "1BR 1BA",
        "1",
        "34",
        "8",
        "",
        "No",
        "",
        "2026-12-20T09:57:31.873Z",
        "https://facebook.com/p/1",
        "https://lh3.googleusercontent.com/d/abc",
        "On Nut Sukhumvit Bangna Quintara",
        "2026-12-21T10:00:00.000Z",
      ],
    ]);
    const joined = joinSearchIndex(sheet, index);
    assert.equal(joined[0].postedAt, "2026-12-20T09:57:31.873Z");
    assert.equal(joined[0].photoUrl, "https://lh3.googleusercontent.com/d/abc");
    assert.equal(joined[0].myPostLink, "https://facebook.com/p/1");
    assert.equal(joined[0].station, "BTS Phrom Phong");
    assert.equal(joined[0].area, "Sukhumvit");
    assert.match(joined[0].searchText || "", /Bangna/);
    assert.equal(joined[0].petFriendly, false);
    assert.equal(customerVisible(joined[0], now), true);
    assert.equal(searchRooms(joined, { area: "Bangna" }, now).shown[0]?.code, "BKKN-1");
    assert.equal(searchRooms(joined, { area: "Sukhumvit" }, now).shown[0]?.code, "BKKN-1");
    const card = toCard(joined[0]);
    assert.equal(card?.photoUrl, "https://lh3.googleusercontent.com/d/abc");
    assert.equal(JSON.stringify(card).includes("Bangna"), false);
    assert.equal(JSON.stringify(card).includes("Sukhumvit"), false);
  });

  it("filters pet-friendly rooms from Search Index and pet friendly text", () => {
    const sheet = parseSheetValues([
      ["Code", "Condo Name", "Price", "Station", "LO", "Status", "My Post Link", "Remark"],
      ["PET-1", "Paw Asoke", "18000", "BTS Asok", "1BR", "Available", "https://facebook.com/p/pet", ""],
      ["PET-2", "Plain Asoke", "17000", "BTS Asok", "1BR", "Available", "https://facebook.com/p/plain", ""],
      ["PET-3", "Old Paw", "16000", "BTS On Nut", "1BR", "Available", "https://facebook.com/p/old", "pets allowed"],
    ]);
    const index = parseSearchIndex([
      ["Code", "Condo", "Area", "Station", "Price", "Posted", "Post link", "Pets", "Search text"],
      ["PET-1", "Paw Asoke", "Sukhumvit", "BTS Asok", "18000", "2026-12-18T00:00:00.000Z", "https://facebook.com/p/pet", "yes", "Asoke"],
      ["PET-2", "Plain Asoke", "Sukhumvit", "BTS Asok", "17000", "2026-12-18T00:00:00.000Z", "https://facebook.com/p/plain", "", "Asoke"],
      ["PET-3", "Old Paw", "On Nut", "BTS On Nut", "16000", "2026-11-01T00:00:00.000Z", "https://facebook.com/p/old", "yes", ""],
    ]);
    assert.equal(isPetFriendlyListing("yes"), true);
    assert.equal(isPetFriendlyListing(""), false);
    assert.equal(isPetFriendlyListing("", "A pet-friendly studio"), true);
    assert.equal(isPetFriendlyListing("", "", "สัตว์เลี้ยงได้"), true);
    const joined = joinSearchIndex(sheet, index);
    assert.equal(joined.find((room) => room.code === "PET-1")?.petFriendly, true);
    assert.equal(joined.find((room) => room.code === "PET-2")?.petFriendly, false);
    assert.equal(joined.find((room) => room.code === "PET-3")?.petFriendly, true);
    assert.equal(customerVisible(joined.find((room) => room.code === "PET-3")!, now), false);
    const query = parseSearch("pet friendly Asoke");
    assert.equal(query?.pets, true);
    assert.equal(query?.area, "Asoke");
    assert.equal(mentionsPets("หมา"), true);
    const found = searchRooms(joined, query || {}, now);
    assert.deepEqual(found.shown.map((room) => room.code), ["PET-1"]);
    assert.match(toCard(found.shown[0])?.note || "", /🐾 Pet-friendly/);
    assert.equal(JSON.stringify(found.shown).includes("Plain Asoke"), false);
    const elsewhere = searchRooms(joined, { area: "Thong Lo", budget: 20000, pets: true }, now);
    assert.equal(elsewhere.widened, true);
    assert.deepEqual(elsewhere.shown.map((room) => room.code), ["PET-1"]);
  });

  it("asks the search to put 6-month remarks ahead of newer 1-year rooms", () => {
    const day = 24 * 60 * 60 * 1000;
    const newer = room({
      code: "NEW",
      price: 20000,
      condoName: "New Thong Lo",
      station: "BTS Thong Lo",
      postedAt: new Date(now.getTime() - 1 * day).toISOString(),
      remark: "Standard lease.",
    });
    const shorter = room({
      code: "SHORT",
      price: 22000,
      condoName: "Short Thong Lo",
      station: "BTS Thong Lo",
      postedAt: new Date(now.getTime() - 10 * day).toISOString(),
      remark: "6-month lease available",
    });
    assert.equal(prefersShortLease(shorter), true);
    assert.equal(prefersShortLease(newer), false);
    const six = searchRooms([newer, shorter], { area: "Thong Lo", budget: 30000, contract: "6m" }, now);
    assert.deepEqual(six.shown.map((item) => item.code), ["SHORT", "NEW"]);
    const year = searchRooms([newer, shorter], { area: "Thong Lo", budget: 30000, contract: "1y" }, now);
    assert.deepEqual(year.shown.map((item) => item.code), ["NEW", "SHORT"]);
  });

  it("keeps Sheet1 rooms when Search Index fails", async () => {
    const csv = [
      "Code,Condo Name,Price,Station,Status,My Post Link,Posted Date",
      "BKKN-1,Quintara,19000,BTS Phrom Phong,Available,https://facebook.com/p/1,2026-12-20",
    ].join("\n");
    const service = new ListingsService(
      {},
      async (input) => {
        if (String(input).includes("Search")) return new Response("down", { status: 500 });
        return new Response(csv, { status: 200 });
      },
      () => now,
    );
    const inventory = await service.get();
    assert.equal(inventory.configured, true);
    assert.equal(inventory.error, undefined);
    assert.equal(inventory.rooms[0]?.condoName, "Quintara");
    assert.equal(inventory.rooms[0]?.postedAt?.slice(0, 10), "2026-12-20");
    assert.equal(customerVisible(inventory.rooms[0]!, now), true);
  });

  it("keeps Phra Ram 9 away from Phra Khanong and other Rama roads", () => {
    const posted = "2026-12-18T00:00:00.000Z";
    const link = "https://facebook.com/p/1";
    const base = {
      price: 20000,
      layout: "1BR",
      sqm: "30",
      ownerAgent: "Owner",
      status: "Available",
      myPostLink: link,
      originalLink: "",
      contact: "",
      remark: "",
      video: "",
      photoUrl: "",
      sourceKey: "",
      rentedDate: "",
      postedAt: posted,
    };
    const rooms = [
      { ...base, code: "RAM9", condoName: "TC Green", station: "MRT Phra Ram 9", sourceKey: "RAM9" },
      { ...base, code: "ASPIRE", condoName: "Aspire Sukhumvit-Rama 4", station: "BTS Phra Khanong", sourceKey: "ASPIRE" },
      { ...base, code: "RAMA4", condoName: "Rama 4 House", station: "Rama 4", sourceKey: "RAMA4" },
      { ...base, code: "ASOK", condoName: "Asok House", station: "BTS Asok", area: "Sukhumvit", sourceKey: "ASOK" },
      { ...base, code: "SALA", condoName: "Sala House", station: "BTS Sala Daeng", area: "Silom", sourceKey: "SALA" },
      { ...base, code: "ASOK9", condoName: "Life Asoke-Rama 9", station: "MRT Phra Ram 9", sourceKey: "ASOK9" },
    ];
    for (const query of ["MRT Phra Ram 9", "Phra Ram 9", "Rama 9", "พระราม 9"]) {
      const shown = searchRooms(rooms, { area: query }, now).shown.map((room) => room.code);
      assert.deepEqual(shown.sort(), ["ASOK9", "RAM9"], query);
      assert.equal(shown.includes("ASPIRE"), false, query);
      assert.equal(shown.includes("RAMA4"), false, query);
    }
    const khanong = searchRooms(rooms, { area: "BTS Phra Khanong" }, now).shown.map((room) => room.code);
    assert.deepEqual(khanong, ["ASPIRE"]);
    assert.equal(matchesArea(rooms[0], "BTS Phra Khanong"), false);
    assert.equal(matchesArea(rooms[1], "Sukhumvit"), true);
    assert.equal(matchesArea(rooms[0], "Sukhumvit"), false);
    assert.equal(matchesArea(rooms[3], "Sukhumvit"), true);
    assert.equal(matchesArea(rooms[4], "Sathorn / Silom"), true);
    assert.equal(matchesArea(rooms[1], "Sathorn / Silom"), false);
    assert.equal(matchesArea(rooms[4], "Rama 9"), false);
    assert.equal(tidyRemark(". 19,000-20,000 negotiable"), "19,000-20,000 negotiable");
    const card = toCard({ ...rooms[0], remark: ". 19,000-20,000 negotiable" });
    assert.match(card?.note || "", /^19,000-20,000 negotiable/);
    assert.equal(card?.note.startsWith("."), false);
    const noted = toCard({ ...rooms[0], remark: "Negotiable. SIC sheet", petFriendly: false });
    assert.match(noted?.note || "", /Negotiable/);
    assert.equal(/sic\s*sheet/i.test(noted?.note || ""), false);
    assert.equal(toCard({ ...rooms[0], remark: "SIC sheet" })?.note, "");
    assert.equal(toCard({ ...rooms[0], remark: "Co-agent" })?.note, "");
    assert.equal(toCard({ ...rooms[0], remark: "internal" })?.note, "");
    assert.equal(toCard({ ...rooms[0], remark: "Owner" })?.note, "");
    assert.equal(toCard({ ...rooms[0], remark: "sheet" })?.note, "");
    assert.equal(toCard({ ...rooms[0], remark: "SIC sheet", petFriendly: true })?.note, "🐾 Pet-friendly");
  });

  it("narrows a zone to one station and skips the station step for a typed station", () => {
    const posted = "2026-12-18T00:00:00.000Z";
    const link = "https://facebook.com/p/1";
    const base = {
      price: 20000,
      layout: "1BR",
      sqm: "30",
      ownerAgent: "Owner",
      status: "Available",
      myPostLink: link,
      originalLink: "",
      contact: "",
      remark: "",
      video: "",
      photoUrl: "",
      sourceKey: "",
      rentedDate: "",
      postedAt: posted,
    };
    const rooms = [
      { ...base, code: "NUT", condoName: "On Nut House", station: "BTS On Nut", sourceKey: "NUT" },
      { ...base, code: "KHANONG", condoName: "Khanong House", station: "BTS Phra Khanong", sourceKey: "KHANONG" },
      { ...base, code: "RAM9", condoName: "TC Green", station: "MRT Phra Ram 9", sourceKey: "RAM9" },
      { ...base, code: "RAMA4", condoName: "Aspire Sukhumvit-Rama 4", station: "BTS Phra Khanong", sourceKey: "RAMA4" },
    ];
    assert.equal(isBroadZone("Sukhumvit"), true);
    assert.equal(isBroadZone("On Nut"), false);
    assert.equal(isBroadZone("MRT Phra Ram 9"), false);
    const sukhumvit = searchRooms(rooms, { area: "Sukhumvit" }, now).shown.map((room) => room.code).sort();
    assert.deepEqual(sukhumvit, ["KHANONG", "NUT", "RAMA4"]);
    assert.deepEqual(searchRooms(rooms, { area: "On Nut" }, now).shown.map((room) => room.code), ["NUT"]);
    assert.deepEqual(searchRooms(rooms, { area: "Rama 9" }, now).shown.map((room) => room.code), ["RAM9"]);
    const choices = stationChoices("Bang Na / On Nut");
    assert.equal(choices.some((choice) => choice.query === "On Nut"), true);
    assert.equal(choices.some((choice) => choice.allKey === "all_bangna"), true);
    for (const zone of AREA_ZONE_BUTTONS) {
      for (const choice of stationChoices(zone.query)) {
        assert.equal([...choice.label].length <= 20, true, choice.label);
      }
    }
    for (const lang of ["en", "my", "th"] as const) {
      for (const key of ["all_sukhumvit", "all_sathorn", "all_rama9", "all_ratchada", "all_ari", "all_bangna", "qr_any_area"]) {
        assert.equal([...t(lang, key)].length <= 20, true, `${lang} ${key}`);
      }
    }
  });

  it("falls back to the two closest stops before a higher budget", () => {
    const day = 24 * 60 * 60 * 1000;
    const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * day).toISOString();
    const rooms = [
      room({ code: "PUN", price: 16500, condoName: "Punnawithi High", station: "BTS Punnawithi", postedAt: at(1) }),
      room({ code: "UDOM", price: 14800, condoName: "Udom Suk Room", station: "BTS Udom Suk", postedAt: at(1) }),
      room({ code: "CHAK", price: 14000, condoName: "Bang Chak Room", station: "BTS Bang Chak", postedAt: at(8) }),
      room({ code: "NUT", price: 13000, condoName: "On Nut Room", station: "BTS On Nut", postedAt: at(0) }),
      room({ code: "BNA", price: 12000, condoName: "Bang Na Room", station: "BTS Bang Na", postedAt: at(2) }),
      room({ code: "KHA", price: 11000, condoName: "Aspire Sukhumvit-Rama 4", station: "BTS Phra Khanong", postedAt: at(0) }),
    ];
    const nearby = searchRooms(rooms, { area: "Punnawithi", budget: 15000, roomType: "1br" }, now);
    assert.equal(nearby.nearby, true);
    assert.deepEqual(nearby.shown.map((item) => item.code), ["UDOM", "CHAK", "NUT"]);
    assert.equal(nearby.zoneLabel, "Bang Na / On Nut");
    assert.equal(nearby.shown.some((item) => item.code === "KHA" || item.code === "PUN"), false);
    const exact = room({ code: "PUNOK", price: 14000, condoName: "Punnawithi Fit", station: "BTS Punnawithi", postedAt: at(4) });
    const only = searchRooms([exact, ...rooms], { area: "Punnawithi", budget: 15000, roomType: "1br" }, now);
    assert.deepEqual(only.shown.map((item) => item.code), ["PUNOK"]);
    assert.equal(only.nearby, undefined);
    const ram = room({ code: "RAM", price: 20000, condoName: "TC Green", station: "MRT Phra Ram 9", postedAt: at(1) });
    const aspire = room({ code: "ASP", price: 10000, condoName: "Aspire Sukhumvit-Rama 4", station: "BTS Phra Khanong", postedAt: at(1) });
    const rama4 = room({ code: "R4", price: 9000, condoName: "Rama 4 House", station: "Rama IV", postedAt: at(1) });
    const far = searchRooms([ram, aspire, rama4], { area: "MRT Phra Ram 9", budget: 15000, roomType: "1br" }, now);
    assert.equal(far.kind, "low_budget");
    assert.equal(far.floorPrice, 20000);
    assert.equal(JSON.stringify(far).includes("Aspire"), false);
    assert.equal(JSON.stringify(far).includes("Rama 4 House"), false);
  });

  it("offers the broad area zones before individual stations", () => {
    assert.deepEqual(
      AREA_ZONE_BUTTONS.map((zone) => zone.label),
      ["Sukhumvit", "Sathorn / Silom", "Rama 9", "Ratchada/Huai Khwang", "Ari / Phaya Thai", "Bang Na / On Nut"],
    );
    assert.equal([...AREA_ZONE_BUTTONS[3].label].length <= 20, true);
  });

  it("builds a six-button rich menu", () => {
    const menu = buildRichMenu() as { areas: { action: { data: string } }[] };
    assert.equal(menu.areas.length, 6);
    assert.deepEqual(
      menu.areas.map((area) => area.action.data),
      ["action=find", "action=viewing", "action=contact", "action=tm30", "action=repairs", "action=lease"],
    );
  });
});
