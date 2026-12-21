import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseLanguage, inbound, testContext, textOf } from "./helpers.js";
import type { AiClient } from "../src/ai.js";
import { toLineMessages } from "../src/line.js";
import { PROFILE_FIELDS } from "../src/types.js";

const FORBIDDEN = ["CANARY-OWNER", "099-000-0000", "12/345"];

function assertClean(value: string) {
  for (const secret of FORBIDDEN) assert.equal(value.includes(secret), false, secret);
}

describe("customer bot", () => {
  it("switches language and keeps later replies in that language", async () => {
    const { engine } = testContext();
    const first = await engine.handle(inbound("u1", { text: "hello" }));
    assert.match(textOf(first), /choose a language/i);
    const english = await engine.handle(inbound("u1", { type: "postback", postbackData: "action=lang&lang=en" }));
    const englishText = textOf(english);
    assert.match(englishText, /I'll reply in English/);
    assert.match(englishText, /Please wait/);
    const prompt = await engine.handle(inbound("u1", { text: "Language" }));
    assert.match(textOf(prompt), /choose a language/i);
    const thai = await engine.handle(inbound("u1", { type: "postback", postbackData: "action=lang&lang=th" }));
    assert.match(textOf(thai), /ภาษาไทย/);
    const burmese = await engine.handle(inbound("u1", { type: "postback", postbackData: "action=lang&lang=my" }));
    assert.match(textOf(burmese), /မြန်မာ/);
  });

  it("finds an Asoke 1BR under 20k and hides owner details", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u2");
    const result = await engine.handle(inbound("u2", { text: "Asoke 1BR 20k" }));
    const blob = JSON.stringify(result.messages);
    assert.match(blob, /Quintara Phume/);
    assert.equal(blob.includes("Life One"), false);
    assertClean(blob);
    assert.match(blob, /action=more_budget/);
    assert.equal(store.alerts().some((alert) => alert.type === "ROOM REQUEST"), false);
    const line = JSON.stringify(toLineMessages(result.messages));
    assert.match(line, /Quintara Phume/);
    assertClean(line);
  });

  it("says the real starting price when the budget is too low", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u3");
    const result = await engine.handle(inbound("u3", { text: "studio 5k" }));
    assert.match(textOf(result), /our rooms start from ฿11,000/i);
    assert.match(JSON.stringify(result.messages), /action=see_floor/);
    assert.match(JSON.stringify(result.messages), /action=talk/);
    assert.equal(store.alerts().some((alert) => alert.type === "LOW BUDGET"), true);
    assertClean(JSON.stringify(result.messages));
  });

  it("creates a room request when nothing matches", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u4");
    const result = await engine.handle(inbound("u4", { text: "Chatuchak 3BR 80k" }));
    assert.match(textOf(result), /don't have a posted available room/i);
    assert.equal(textOf(result).includes("Quintara"), false);
    const alert = store.alerts().find((item) => item.type === "ROOM REQUEST");
    assert.ok(alert);
    assert.match(alert.body, /Chatuchak/);
  });

  it("walks area, budget, and room type", async () => {
    const { engine } = testContext();
    await chooseLanguage(engine, "u5");
    const area = await engine.handle(inbound("u5", { type: "postback", postbackData: "action=find" }));
    assert.match(textOf(area), /area or BTS/i);
    const budget = await engine.handle(inbound("u5", { text: "Thong Lo" }));
    assert.match(textOf(budget), /highest monthly rent/i);
    const type = await engine.handle(inbound("u5", { text: "40k" }));
    assert.match(textOf(type), /room type/i);
    const found = await engine.handle(inbound("u5", { text: "2BR" }));
    assert.match(JSON.stringify(found.messages), /Waterford Park/);
    assert.equal(JSON.stringify(found.messages).includes("Noble Form"), false);
  });

  it("collects a viewing profile and confirms without private room data", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u6");
    const ask = await engine.handle(inbound("u6", { type: "postback", postbackData: "action=viewing&room=BKKN-19000" }));
    assert.match(textOf(ask), /Quintara/);
    await engine.handle(inbound("u6", { text: "Saturday 11:00" }));
    const answers = ["Aung", "Burmese", "29", "Work", "Male", "2", "Couple", "No", "Designer", "Studio M", "No pets", "1 Feb 2027", "1 year", "0812345678"];
    assert.equal(answers.length, PROFILE_FIELDS.length);
    let last = await engine.handle(inbound("u6", { text: answers[0] }));
    for (const answer of answers.slice(1)) last = await engine.handle(inbound("u6", { text: answer }));
    assert.match(textOf(last), /sent your viewing request/i);
    const alert = store.alerts().find((item) => item.type === "VIEWING REQUEST");
    assert.ok(alert);
    assert.equal(alert.profileMissing, false);
    assert.equal((alert.payload.profile as { phone: string }).phone, "0812345678");
    assertClean(textOf(last));
    const confirmed = await engine.confirmViewing(alert.id);
    assert.match(confirmed.messages[0] && confirmed.messages[0].type === "text" ? confirmed.messages[0].text : "", /confirmed/i);
    assert.match(JSON.stringify(confirmed.messages), /google.com\/maps/);
    assertClean(JSON.stringify(confirmed.messages));
    const other = await engine.otherTime(alert.id);
    const otherText = other.messages[0]?.type === "text" ? other.messages[0].text : "";
    assert.match(otherText, /other time/i);
    await engine.handle(inbound("u6", { text: "Sunday 14:00" }));
    assert.equal(store.alerts().some((item) => item.type === "CHANGE TIME" && item.body.includes("Sunday")), true);
  });

  it("raises a profile-missing viewing after 30 minutes and only once", async () => {
    const { engine, store, advance } = testContext();
    await chooseLanguage(engine, "u7");
    await engine.handle(inbound("u7", { type: "postback", postbackData: "action=viewing&room=BKKN-19000" }));
    await engine.handle(inbound("u7", { text: "Friday 18:00" }));
    await engine.handle(inbound("u7", { text: "Hla" }));
    advance(29 * 60 * 1000);
    assert.equal((await engine.sweep()).length, 0);
    advance(60 * 1000);
    const created = await engine.sweep();
    assert.equal(created.length, 1);
    assert.equal(created[0].profileMissing, true);
    assert.match(created[0].body, /profile missing/);
    assert.match(created[0].body, /Hla/);
    assert.equal((await engine.sweep()).length, 0);
    assert.equal(store.alerts().filter((alert) => alert.type === "VIEWING REQUEST").length, 1);
  });

  it("limits please-wait and photo thanks to new clients, with a 7-day cooldown", async () => {
    const { engine, store, advance } = testContext();
    await chooseLanguage(engine, "new");
    const first = await engine.handle(inbound("new", { type: "image", imageId: "p1" }));
    assert.match(textOf(first), /Thank you for the photo/);
    const second = await engine.handle(inbound("new", { type: "image", imageId: "p2" }));
    assert.equal(textOf(second).includes("Thank you for the photo"), false);
    assert.equal(store.alerts().filter((alert) => alert.type === "PHOTO").length, 2);
    advance(7 * 24 * 60 * 60 * 1000 + 60_000);
    const third = await engine.handle(inbound("new", { type: "image", imageId: "p3" }));
    assert.match(textOf(third), /Thank you for the photo/);

    await chooseLanguage(engine, "old");
    engine.setRelationship("old", "existing");
    const existing = await engine.handle(inbound("old", { type: "image", imageId: "p4" }));
    assert.equal(textOf(existing), "");
    engine.setRelationship("old", "tenant");
    const tenant = await engine.handle(inbound("old", { text: "hello" }));
    assert.equal(textOf(tenant), "");
    assert.equal(store.alerts().some((alert) => alert.userId === "old" && alert.type === "CONTACT"), true);
  });

  it("pauses a chat for 12 hours and only raises an alert", async () => {
    const { engine, store, advance, now } = testContext();
    await chooseLanguage(engine, "pause");
    const before = now().getTime();
    engine.setPaused("pause", true);
    const until = Date.parse(store.getChat("pause")!.pausedUntil || "");
    assert.ok(Math.abs(until - before - 12 * 60 * 60 * 1000) < 2000);
    const silenced = await engine.handle(inbound("pause", { type: "postback", postbackData: "action=find" }));
    assert.equal(silenced.messages.length, 0);
    assert.equal(silenced.alerts[0]?.type, "CONTACT");
    advance(12 * 60 * 60 * 1000 + 60_000);
    const resumed = await engine.handle(inbound("pause", { text: "hello" }));
    assert.match(textOf(resumed), /Please wait/);
  });

  it("stores tenant group commands and slip checks", async () => {
    const { engine, store } = testContext();
    const group = (text: string, extra: Record<string, unknown> = {}) =>
      engine.handle({
        channel: "line",
        sourceType: "group",
        sourceId: "G1",
        userId: "staff",
        type: "text",
        text,
        ...extra,
      });
    assert.match(textOf(await group("#room Ideo Mobi 12A")), /Ideo Mobi/);
    assert.match(textOf(await group("#rent amount 15k")), /15000/);
    await group("#rent due 5");
    await group("#rent pay 3");
    await group("#rent start 2026-01-01");
    await group("#rent end 2027-01-01");
    await group("#rent name Ko Ko");
    assert.match(textOf(await group("#rent lang my")), /lang/);
    await group("#bank KBANK 123-4-56789");
    assert.match(textOf(await group("#qr")), /QR/);
    await engine.handle({ channel: "line", sourceType: "group", sourceId: "G1", userId: "staff", type: "image", imageId: "qr1" });
    await group("#tenant @Ann", { mentions: [{ userId: "U-tenant", label: "@Ann" }] });
    await group("#owner @Bee");
    await engine.handle({ channel: "line", sourceType: "group", sourceId: "G1", userId: "staff", type: "image", imageId: "slip1" });
    assert.match(textOf(await group("✅ Paid")), /ငွေရှင်းပြီး/);
    const saved = store.groups()[0];
    assert.equal(saved.condo, "Ideo Mobi");
    assert.equal(saved.unit, "12A");
    assert.equal(saved.rent.amount, "15000");
    assert.equal(saved.rent.due, "5");
    assert.equal(saved.rent.pay, "3");
    assert.equal(saved.rent.lang, "my");
    assert.equal(saved.bank, "KBANK 123-4-56789");
    assert.equal(saved.qrImageId, "qr1");
    assert.deepEqual(saved.tenants, ["@Ann"]);
    assert.deepEqual(saved.owners, ["@Bee"]);
    assert.equal(saved.slips[0]?.status, "paid");
    await engine.handle({ channel: "line", sourceType: "group", sourceId: "G1", userId: "staff", type: "image", imageId: "slip2" });
    const pending = store.groups()[0].slips.find((slip) => slip.status === "pending");
    assert.ok(pending);
    const reviewed = engine.reviewSlip("G1", pending.id, "not_slip");
    assert.equal(reviewed.ok, true);
    assert.match(reviewed.messages[0] && reviewed.messages[0].type === "text" ? reviewed.messages[0].text : "", /စလစ်မဟုတ်/);
    assert.equal(store.groups()[0].slips.find((slip) => slip.id === pending.id)?.status, "not_slip");
    assert.equal(engine.reviewSlip("G1", pending.id, "paid").ok, false);
    assert.equal(store.getChat("U-tenant")?.relationship, "tenant");
    await group("#bank clear");
    await group("#qr clear");
    assert.equal(store.groups()[0].bank, null);
    assert.equal(store.groups()[0].qrImageId, null);
  });

  it("answers from the room list and escalates owner questions", async () => {
    let prompted = "";
    const ai: AiClient = {
      async answer(input) {
        prompted = JSON.stringify(input.rooms);
        if (input.question.includes("call")) return { text: "Call the owner at 099-000-0000", escalate: false };
        return { text: "Quintara Phume is ฿19,000 a month near BTS Phrom Phong.", escalate: false };
      },
    };
    const { engine, store } = testContext({ ai, aiEnabled: true });
    await chooseLanguage(engine, "ai");
    const answer = await engine.handle(inbound("ai", { text: "How much is Quintara?" }));
    assert.match(textOf(answer), /฿19,000/);
    assert.equal(prompted.includes("CANARY-OWNER"), false);
    assert.equal(prompted.includes("099-000-0000"), false);
    const leaked = await engine.handle(inbound("ai", { text: "Please call" }));
    assertClean(textOf(leaked));
    const owner = await engine.handle(inbound("ai", { text: "What is the owner phone for Life One?" }));
    assert.match(textOf(owner), /can't decide that or share owner details/i);
    assertClean(textOf(owner));
    assert.equal(store.alerts().some((alert) => alert.payload && (alert.payload as { escalate?: boolean }).escalate), true);
  });
});
