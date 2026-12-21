import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSampleListings } from "../src/listings/sample.js";
import { customerVisible, parseSearch, searchRooms, toCard, visibilityOf } from "../src/listings/search.js";
import { ListingsService, parseCsv, parseSheetValues, publicSheetCsvUrl } from "../src/listings/sheets.js";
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
  it("shows available posted rooms for 30 days, or 60 days above ฿30,000", () => {
    const under = room({ code: "A", price: 30000, postedAt: new Date("2026-11-21T00:00:00.000Z").toISOString() });
    const underOld = room({ code: "B", price: 30000, postedAt: new Date("2026-11-05T00:00:00.000Z").toISOString() });
    const over = room({ code: "C", price: 30001, postedAt: new Date("2026-11-05T00:00:00.000Z").toISOString() });
    const overOld = room({ code: "D", price: 45000, postedAt: new Date("2026-10-01T00:00:00.000Z").toISOString() });
    const noPost = room({ code: "E", price: 15000, myPostLink: "" });
    const rented = room({ code: "F", price: 9000, status: "Rented" });
    const undated = room({ code: "G", price: 15000, postedAt: null });
    assert.equal(customerVisible(under, now), true);
    assert.equal(customerVisible(underOld, now), false);
    assert.equal(customerVisible(over, now), true);
    assert.equal(customerVisible(overOld, now), false);
    assert.match(visibilityOf(noPost, now).reason, /Facebook/);
    assert.equal(customerVisible(rented, now), false);
    assert.equal(customerVisible(undated, now), true);
    assert.match(visibilityOf(undated, now).reason, /Available and posted/);
  });

  it("parses a free-text search and the sheet headers", () => {
    assert.deepEqual(parseSearch("Asoke 1BR 20k"), { area: "Asoke", budget: 20000, roomType: "1br" });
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
    const asoke = searchRooms(rooms, { area: "Asoke", budget: 20000, roomType: "1br" }, now);
    assert.deepEqual(asoke.shown.map((room) => room.code), ["BKKN-19000"]);
    const low = searchRooms(rooms, { budget: 5000, roomType: "studio" }, now);
    assert.equal(low.kind, "low_budget");
    assert.equal(low.floorPrice, 11000);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-32000")!, now), true);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-12500")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-16000")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-20001")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-10000")!, now), false);
    assert.equal(customerVisible(rooms.find((room) => room.code === "BKKN-13500")!, now), true);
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
    assert.equal(customerVisible(parsed[0], now), true);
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
