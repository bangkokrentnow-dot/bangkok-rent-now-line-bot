import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { createApp } from "../src/app.js";
import { createCeoClient } from "../src/ceo.js";
import type { AiClient } from "../src/ai.js";
import type { BotEngine } from "../src/engine.js";
import { toLineMessages } from "../src/line.js";
import { createStore, type Store } from "../src/store.js";
import { CUSTOMER_DETAILS_TEMPLATE, customerDetailsLookEmpty, parseCustomerDetails } from "../src/customerDetails.js";
import type { Listing } from "../src/types.js";
import { chooseLanguage, inbound, listen, testContext, textOf } from "./helpers.js";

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
    assert.equal(/please wait/i.test(englishText), false);
    assert.match(englishText, /Which BTS\/MRT area are you looking for/);
    const prompt = await engine.handle(inbound("u1", { text: "Language" }));
    assert.match(textOf(prompt), /choose a language/i);
    const thai = await engine.handle(inbound("u1", { type: "postback", postbackData: "action=lang&lang=th" }));
    assert.match(textOf(thai), /ภาษาไทย/);
    const burmese = await engine.handle(inbound("u1", { type: "postback", postbackData: "action=lang&lang=my" }));
    assert.match(textOf(burmese), /မြန်မာ/);
  });

  it("finds a Phrom Phong 1BR under 20k and hides owner details", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u2");
    const result = await engine.handle(inbound("u2", { text: "Phrom Phong 1BR 20k" }));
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
    const contract = await engine.handle(inbound("u5", { text: "2BR" }));
    assert.match(textOf(contract), /contract length/i);
    assert.match(JSON.stringify(contract.messages), /action=contract&len=1y/);
    assert.match(JSON.stringify(contract.messages), /action=contract&len=6m/);
    const found = await engine.handle(inbound("u5", { type: "postback", postbackData: "action=contract&len=1y" }));
    assert.match(JSON.stringify(found.messages), /Waterford Park/);
    assert.equal(JSON.stringify(found.messages).includes("Noble Form"), false);
  });

  it("collects a viewing profile and confirms without private room data", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "u6");
    const ask = await engine.handle(inbound("u6", { type: "postback", postbackData: "action=viewing&room=BKKN-19000" }));
    assert.match(textOf(ask), /Quintara/);
    assert.match(textOf(ask), /times work/i);
    const form = await engine.handle(inbound("u6", { text: "Saturday 11:00" }));
    const formText = textOf(form);
    assert.match(formText, /Please copy & fill in your details below so we can confirm the viewing:/);
    for (const line of CUSTOMER_DETAILS_TEMPLATE.split("\n")) {
      assert.equal(formText.includes(line.trimEnd()), true, line);
    }
    const reminded = await engine.handle(inbound("u6", { text: "ok" }));
    assert.match(textOf(reminded), /template above/i);
    assert.equal(store.alerts().some((item) => item.type === "VIEWING REQUEST"), false);
    const waited = await engine.handle(inbound("u6", { text: "wait" }));
    assert.match(textOf(waited), /template above/i);
    const filled = `Customer details
Customer Name : Aung Min
Nationality : Burmese
Age : 29
Visa type : Work
Gender : Male
How many people staying : 2
Relationship : Couple
Do you smoke : No
Career : Designer
Company : Studio M
Move in date : 1 Feb 2027
Phone number : 0812345678`;
    const last = await engine.handle(inbound("u6", { text: filled }));
    assert.match(textOf(last), /sent your viewing request/i);
    assert.match(textOf(last), /owner/i);
    const alert = store.alerts().find((item) => item.type === "VIEWING REQUEST");
    assert.ok(alert);
    assert.equal(alert.profileMissing, false);
    const payload = alert.payload as Record<string, string>;
    assert.equal(payload.customerName, "Aung Min");
    assert.equal(payload.nationality, "Burmese");
    assert.equal(payload.age, "29");
    assert.equal(payload.visaType, "Work");
    assert.equal(payload.gender, "Male");
    assert.equal(payload.peopleStaying, "2");
    assert.equal(payload.relationship, "Couple");
    assert.equal(payload.smoking, "No");
    assert.equal(payload.career, "Designer");
    assert.equal(payload.company, "Studio M");
    assert.equal(payload.moveInDate, "1 Feb 2027");
    assert.equal(payload.phoneNumber, "0812345678");
    assert.equal(payload.preferredTime, "Saturday 11:00");
    assert.equal(payload.roomCode, "BKKN-19000");
    assert.match(payload.condoName, /Quintara/);
    assert.equal(payload.rawDetails, filled);
    assert.equal((alert.payload.profile as { phone: string }).phone, "0812345678");
    const natural = parseCustomerDetails(
      "My name is Aung Min, nationality Burmese, age 29, visa type Work, gender Male, how many people staying 2, relationship Couple, do you smoke No, career Designer, company Studio M, move in date 1 Feb 2027, phone number 0812345678",
    );
    assert.equal(natural.customerName, "Aung Min");
    assert.equal(natural.phoneNumber, "0812345678");
    assert.equal(natural.moveInDate, "1 Feb 2027");
    assert.equal(customerDetailsLookEmpty("ok", parseCustomerDetails("ok")), true);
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

  it("posts a completed viewing to the CEO bot webhook", async () => {
    const calls: { url: string; headers: HeadersInit | undefined; body: string }[] = [];
    const logs: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map((item) => String(item)).join(" "));
    };
    const filled = `Customer details
Customer Name : Aung Min
Nationality : Burmese
Age : 29
Visa type : Work
Gender : Male
How many people staying : 2
Relationship : Couple
Do you smoke : No
Career : Designer
Company : Studio M
Move in date : 1 Feb 2027
Phone number : 0812345678`;
    try {
      const ceo = createCeoClient(
        { CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook", CEO_BOT_WEBHOOK_SECRET: "ceo-secret" },
        async (url, init) => {
          calls.push({ url: String(url), headers: init?.headers, body: String(init?.body || "") });
          return new Response("ok", { status: 200 });
        },
      );
      const { engine } = testContext({ ceo });
      await chooseLanguage(engine, "book");
      await engine.handle(inbound("book", { type: "postback", postbackData: "action=viewing&room=BKKN-19000" }));
      await engine.handle(inbound("book", { text: "Saturday 11:00" }));
      const done = await engine.handle(inbound("book", { text: filled }));
      assert.match(textOf(done), /sent your viewing request/i);
      assertClean(textOf(done));
      assert.equal(JSON.stringify(done.messages).includes("0812345678"), false);
      const post = calls.find((call) => call.url === "https://ceo.example/hook");
      assert.ok(post);
      assertBrnSignature(post.headers, post.body, "ceo-secret");
      assert.equal(headerValue(post.headers, "content-type"), "application/json");
      const body = JSON.parse(post.body) as {
        eventType: string;
        roomCode: string;
        condoName: string;
        price: number;
        location: string;
        preferredTime: string;
        contractLength: string;
        customerDetails: Record<string, string>;
        rawDetailsReply: string;
        lineUserId: string;
        language: string;
        createdAt: string;
      };
      assert.equal(body.eventType, "viewing_booking");
      assert.equal(body.roomCode, "BKKN-19000");
      assert.match(body.condoName, /Quintara/);
      assert.equal(body.price, 19000);
      assert.equal(body.location, "BTS Phrom Phong");
      assert.equal(body.preferredTime, "Saturday 11:00");
      assert.equal(body.contractLength, "");
      assert.equal(body.customerDetails.customerName, "Aung Min");
      assert.equal(body.customerDetails.nationality, "Burmese");
      assert.equal(body.customerDetails.age, "29");
      assert.equal(body.customerDetails.visaType, "Work");
      assert.equal(body.customerDetails.gender, "Male");
      assert.equal(body.customerDetails.peopleStaying, "2");
      assert.equal(body.customerDetails.relationship, "Couple");
      assert.equal(body.customerDetails.smoking, "No");
      assert.equal(body.customerDetails.career, "Designer");
      assert.equal(body.customerDetails.company, "Studio M");
      assert.equal(body.customerDetails.moveInDate, "1 Feb 2027");
      assert.equal(body.customerDetails.phoneNumber, "0812345678");
      assert.equal(body.rawDetailsReply, filled);
      assert.equal(body.lineUserId, "book");
      assert.equal(body.language, "en");
      assert.equal(body.createdAt, "2026-12-21T10:00:00.000Z");
      assert.equal(post.body.includes("CANARY-OWNER"), false);
      assert.equal(post.body.includes("originalLink"), false);
      assert.equal(logs.includes("[viewing-webhook] room=BKKN-19000 status=200"), true);
      assert.equal(logs.some((line) => line.includes("0812345678") || line.includes("Aung Min")), false);
    } finally {
      console.log = original;
    }
  });

  it("raises a profile-missing viewing after 30 minutes and only once", async () => {
    const { engine, store, advance } = testContext();
    await chooseLanguage(engine, "u7");
    await engine.handle(inbound("u7", { type: "postback", postbackData: "action=viewing&room=BKKN-19000" }));
    const form = await engine.handle(inbound("u7", { text: "Friday 18:00" }));
    assert.match(textOf(form), /Customer Name :/);
    const reminded = await engine.handle(inbound("u7", { text: "ok" }));
    assert.match(textOf(reminded), /template above/i);
    advance(29 * 60 * 1000);
    assert.equal((await engine.sweep()).length, 0);
    advance(60 * 1000);
    const created = await engine.sweep();
    assert.equal(created.length, 1);
    assert.equal(created[0].profileMissing, true);
    assert.match(created[0].body, /profile missing/);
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
    assert.match(textOf(tenant), /BTS\/MRT/);
    assert.equal(/please wait/i.test(textOf(tenant)), false);
    const quiet = await engine.handle(inbound("old", { text: "Can you help me?" }));
    assert.equal(textOf(quiet).includes("Please wait"), false);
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
    assert.match(textOf(resumed), /BTS\/MRT/);
    assert.equal(/please wait/i.test(textOf(resumed)), false);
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

  it("saves multiline bank details and keeps the other group commands", async () => {
    const calls: string[] = [];
    const ceo = createCeoClient(
      { CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook", CEO_BOT_WEBHOOK_SECRET: "ceo-secret" },
      async (_url, init) => {
        calls.push(String(init?.body || ""));
        return new Response("ok", { status: 200 });
      },
    );
    const { engine, store } = testContext({ ceo });
    const group = (text: string) =>
      engine.handle({ channel: "line", sourceType: "group", sourceId: "G-bank", userId: "staff", type: "text", text });

    const multiline = "#bank Bangkok bank\n005-8-199167\n-Ingyin khine";
    const saved = await group(multiline);
    assert.match(textOf(saved), /bank/i);
    const record = store.groups().find((item) => item.id === "G-bank");
    assert.equal(record?.bank, "Bangkok bank · 005-8-199167 · Ingyin khine");
    const event = JSON.parse(calls.at(-1) || "{}") as { eventType: string; command: string; groupRecord: { bank: string | null } };
    assert.equal(event.eventType, "tenant_group_update");
    assert.equal(event.command, "#bank");
    assert.equal(event.groupRecord.bank, "Bangkok bank · 005-8-199167 · Ingyin khine");

    await group("#bank KBANK 123-4-56789");
    assert.equal(store.groups().find((item) => item.id === "G-bank")?.bank, "KBANK 123-4-56789");
    assert.match(textOf(await group("#room Ideo Mobi\n12A")), /Ideo Mobi/);
    assert.equal(store.groups().find((item) => item.id === "G-bank")?.unit, "12A");
    assert.match(textOf(await group("#rent 9500 due 20 pay 5 start 2026-12-20 end 2027-12-19 name Ko Aung lang mm")), /9500/);
    assert.match(textOf(await group("#qr")), /QR/);
    await group("#bank clear");
    assert.equal(store.groups().find((item) => item.id === "G-bank")?.bank, null);
    await group("#qr clear");
    assert.equal(store.groups().find((item) => item.id === "G-bank")?.qrImageId, null);
  });

  it("saves a combined rent line and keeps the single-field rent commands", async () => {
    const calls: string[] = [];
    const ceo = createCeoClient(
      { CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook", CEO_BOT_WEBHOOK_SECRET: "ceo-secret" },
      async (_url, init) => {
        calls.push(String(init?.body || ""));
        return new Response("ok", { status: 200 });
      },
    );
    const { engine, store } = testContext({ ceo });
    const group = (text: string) =>
      engine.handle({ channel: "line", sourceType: "group", sourceId: "G-rent", userId: "staff", type: "text", text });

    const full = await group("#rent 9500 due 20 pay 5 start 2026-12-20 end 2027-12-19 name Ko Aung lang mm");
    const saved = store.groups().find((item) => item.id === "G-rent");
    assert.equal(saved?.rent.amount, "9500");
    assert.equal(saved?.rent.due, "20");
    assert.equal(saved?.rent.pay, "5");
    assert.equal(saved?.rent.start, "2026-12-20");
    assert.equal(saved?.rent.end, "2027-12-19");
    assert.equal(saved?.rent.name, "Ko Aung");
    assert.equal(saved?.rent.lang, "my");
    assert.equal(full.messages.length, 1);
    assert.match(textOf(full), /9500/);
    assert.match(textOf(full), /Ko Aung/);
    assert.match(textOf(full), /2026-12-20/);
    const event = JSON.parse(calls.at(-1) || "{}") as {
      eventType: string;
      command: string;
      groupRecord: { rent: { amount?: string; due?: string; name?: string; lang?: string } };
    };
    assert.equal(event.eventType, "tenant_group_update");
    assert.equal(event.command, "#rent");
    assert.equal(event.groupRecord.rent.amount, "9500");
    assert.equal(event.groupRecord.rent.due, "20");
    assert.equal(event.groupRecord.rent.name, "Ko Aung");
    assert.equal(event.groupRecord.rent.lang, "my");

    await group("#rent 9,500 baht due 20");
    assert.equal(store.groups().find((item) => item.id === "G-rent")?.rent.amount, "9500");
    await group("#rent due 21 pay 6");
    const partial = store.groups().find((item) => item.id === "G-rent");
    assert.equal(partial?.rent.due, "21");
    assert.equal(partial?.rent.pay, "6");
    assert.equal(partial?.rent.name, "Ko Aung");

    assert.match(textOf(await group("#rent amount 9500")), /9500/);
    assert.match(textOf(await group("#rent due 20")), /20/);
    assert.match(textOf(await group("#rent lang mm")), /lang/i);
    assert.equal(store.groups().find((item) => item.id === "G-rent")?.rent.lang, "my");
    const summary = await group("#rent");
    assert.match(textOf(summary), /9500/);
    assert.match(textOf(summary), /Ko Aung/);
  });

  it("thanks the group for a slip and posts tenant webhooks", async () => {
    const calls: { body: string; headers: HeadersInit | undefined }[] = [];
    const ceo = createCeoClient(
      { CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook", CEO_BOT_WEBHOOK_SECRET: "ceo-secret" },
      async (_url, init) => {
        calls.push({ body: String(init?.body || ""), headers: init?.headers });
        return new Response("ok", { status: 200 });
      },
    );
    const { engine } = testContext({ ceo });
    const group = (text: string) =>
      engine.handle({ channel: "line", sourceType: "group", sourceId: "G-slip", userId: "U-slip", type: "text", text });
    await group("#room Ideo Mobi 12A");
    await group("#rent amount 15000");
    await group("#bank KBANK 123");
    const updates = calls.map((call) => JSON.parse(call.body) as { eventType: string; command?: string; groupId?: string });
    assert.deepEqual(
      updates.map((item) => item.command),
      ["#room", "#rent", "#bank"],
    );
    assert.equal(updates.every((item) => item.eventType === "tenant_group_update" && item.groupId === "G-slip"), true);
    const slip = await engine.handle({
      channel: "line",
      sourceType: "group",
      sourceId: "G-slip",
      userId: "U-slip",
      type: "image",
      imageId: "msg-slip-1",
    });
    assert.equal(textOf(slip), "🙏 Thank you! We received your slip and will confirm shortly.");
    assert.equal(/paid|not a slip/i.test(textOf(slip)), false);
    const payment = JSON.parse(calls.at(-1)?.body || "{}") as {
      eventType: string;
      groupId: string;
      messageId: string;
      senderId: string;
      slipId: string;
    };
    assert.equal(payment.eventType, "payment_slip");
    assert.equal(payment.groupId, "G-slip");
    assert.equal(payment.messageId, "msg-slip-1");
    assert.equal(payment.senderId, "U-slip");
    assert.ok(payment.slipId);
    assertBrnSignature(calls.at(-1)?.headers, calls.at(-1)?.body || "", "ceo-secret");
  });

  it("escalates a negotiation question instead of reading a year as a budget", async () => {
    const calls: string[] = [];
    const ceo = createCeoClient(
      { CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook", CEO_BOT_WEBHOOK_SECRET: "ceo-secret" },
      async (_url, init) => {
        calls.push(String(init?.body || ""));
        return new Response("ok", { status: 200 });
      },
    );
    const { engine } = testContext({ ceo });
    await chooseLanguage(engine, "talk");
    const question = "I'm interested in your room. Would it be possible to negotiate the rent? I'm ready to move in in February 2027";
    const reply = await engine.handle(inbound("talk", { text: question }));
    const text = textOf(reply);
    assert.match(text, /team will check and get back to you shortly/i);
    assert.equal(text.includes(question), false);
    assert.equal(text.includes("2,027"), false);
    assert.equal(/฿\s*2,?027/.test(text), false);
    const event = JSON.parse(calls.at(-1) || "{}") as { eventType: string; message: string };
    assert.equal(event.eventType, "ai_escalation");
    assert.equal(event.message, question);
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

  it("shows only pet-friendly rooms for a pet friendly search", async () => {
    const posted = "2026-12-18T00:00:00.000Z";
    const base = {
      station: "BTS Asok",
      layout: "1BR 1BA",
      sqm: "30",
      ownerAgent: "Owner",
      status: "Available",
      originalLink: "",
      contact: "",
      remark: "",
      video: "",
      photoUrl: "",
      sourceKey: "",
      rentedDate: "",
      postedAt: posted,
    } satisfies Partial<Listing>;
    const rooms: Listing[] = [
      { ...base, code: "PET", condoName: "Paw House", price: 18000, myPostLink: "https://facebook.com/p/pet", petFriendly: true, sourceKey: "PET" },
      { ...base, code: "PLAIN", condoName: "Plain House", price: 17000, myPostLink: "https://facebook.com/p/plain", petFriendly: false, sourceKey: "PLAIN" },
    ];
    const { engine } = testContext({ inventory: { rooms, source: "sample", configured: false } });
    await chooseLanguage(engine, "pets");
    const result = await engine.handle(inbound("pets", { text: "pet friendly" }));
    const blob = JSON.stringify(result.messages);
    assert.match(blob, /Paw House/);
    assert.match(blob, /🐾 Pet-friendly/);
    assert.equal(blob.includes("Plain House"), false);
    const button = await engine.handle(inbound("pets", { type: "postback", postbackData: "action=pets" }));
    assert.match(JSON.stringify(button.messages), /Pet-friendly/);
  });

  it("asks 1 year or 6 months, prefers short-lease remarks, and skips the profile question", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "term");
    await engine.handle(inbound("term", { type: "postback", postbackData: "action=find" }));
    await engine.handle(inbound("term", { text: "Thong Lo" }));
    await engine.handle(inbound("term", { text: "40k" }));
    const asked = await engine.handle(inbound("term", { text: "2BR" }));
    const askedBlob = JSON.stringify(asked.messages);
    assert.match(textOf(asked), /contract length/i);
    assert.match(askedBlob, /1 Year/);
    assert.match(askedBlob, /6 Months/);
    const six = await engine.handle(inbound("term", { text: "6 months" }));
    assert.match(textOf(six), /1-year lease/i);
    assert.equal(store.getChat("term")?.profile.contractLength, "6 Months");
    assert.equal(store.getChat("term")?.lastSearch?.contract, "6m");
    await engine.handle(inbound("term", { type: "postback", postbackData: "action=viewing&room=BKKN-32000" }));
    const form = await engine.handle(inbound("term", { text: "Saturday 11:00" }));
    assert.match(textOf(form), /Customer details/);
    assert.equal(textOf(form).includes("How long do you want the contract"), false);
    const done = await engine.handle(
      inbound("term", {
        text: `Customer Name : Aung
Nationality : Burmese
Age : 29
Visa type : Work
Gender : Male
How many people staying : 2
Relationship : Couple
Do you smoke : No
Career : Designer
Company : Studio M
Move in date : 1 Feb 2027
Phone number : 0812345678`,
      }),
    );
    assert.match(textOf(done), /sent your viewing request/i);
    assert.equal(store.getChat("term")?.profile.contractLength, "6 Months");
    const viewing = store.alerts().find((item) => item.userId === "term" && item.type === "VIEWING REQUEST");
    assert.equal((viewing?.payload as { contractLength?: string }).contractLength, "6 Months");
  });

  it("goes Zone, then station, then budget, and skips station for Any Area or a typed station", async () => {
    const { engine } = testContext();
    await chooseLanguage(engine, "zones");
    const menu = await engine.handle(inbound("zones", { type: "postback", postbackData: "action=find" }));
    assert.match(JSON.stringify(menu.messages), /Sukhumvit/);
    const sukhumvit = await engine.handle(inbound("zones", { type: "postback", postbackData: "action=area&value=Sukhumvit" }));
    const stationBlob = JSON.stringify(sukhumvit.messages);
    assert.match(textOf(sukhumvit), /station or sub-area/i);
    assert.match(stationBlob, /Nana \/ Asok/);
    assert.match(stationBlob, /On Nut/);
    assert.match(stationBlob, /All Sukhumvit/);
    assert.equal(/highest monthly rent/i.test(textOf(sukhumvit)), false);
    const narrowed = await engine.handle(inbound("zones", { type: "postback", postbackData: "action=station&value=On%20Nut" }));
    assert.match(textOf(narrowed), /highest monthly rent/i);

    await engine.handle(inbound("zones", { type: "postback", postbackData: "action=find" }));
    const anyArea = await engine.handle(inbound("zones", { type: "postback", postbackData: "action=area&value=" }));
    assert.match(textOf(anyArea), /highest monthly rent/i);
    assert.equal(/station or sub-area/i.test(textOf(anyArea)), false);

    await engine.handle(inbound("zones", { type: "postback", postbackData: "action=find" }));
    const typed = await engine.handle(inbound("zones", { text: "MRT Phra Ram 9" }));
    assert.match(textOf(typed), /highest monthly rent/i);
    assert.equal(/station or sub-area/i.test(textOf(typed)), false);
    const typedNut = await engine.handle(inbound("zones", { type: "postback", postbackData: "action=find" }));
    assert.match(JSON.stringify(typedNut.messages), /Sukhumvit/);
    const onNut = await engine.handle(inbound("zones", { text: "On Nut" }));
    assert.match(textOf(onNut), /highest monthly rent/i);
  });

  it("shows nearby stops in the zone before a higher budget", async () => {
    const posted = "2026-12-18T00:00:00.000Z";
    const link = "https://facebook.com/p/1";
    const base = {
      layout: "1BR 1BA",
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
    } satisfies Partial<Listing>;
    const rooms: Listing[] = [
      { ...base, code: "PUN", condoName: "Punnawithi High", price: 16500, station: "BTS Punnawithi", sourceKey: "PUN" },
      { ...base, code: "NUT", condoName: "On Nut Room", price: 14000, station: "BTS On Nut", sourceKey: "NUT" },
    ];
    const { engine } = testContext({ inventory: { rooms, source: "sample", configured: false } });
    await chooseLanguage(engine, "near");
    await engine.handle(inbound("near", { type: "postback", postbackData: `action=area&value=${encodeURIComponent("Bang Na / On Nut")}` }));
    await engine.handle(inbound("near", { type: "postback", postbackData: "action=station&value=Punnawithi" }));
    await engine.handle(inbound("near", { text: "15000" }));
    await engine.handle(inbound("near", { text: "1BR" }));
    const found = await engine.handle(inbound("near", { type: "postback", postbackData: "action=contract&len=1y" }));
    const blob = JSON.stringify(found.messages);
    assert.match(blob, /don't have a posted room at Punnawithi/i);
    assert.match(blob, /Bang Na \/ On Nut/);
    assert.match(blob, /On Nut Room/);
    assert.equal(/starts from/i.test(blob), false);
    assert.equal(blob.includes("Punnawithi High"), false);
  });

  it("starts the room finder after Hello then English and never says please wait", async () => {
    const { engine } = testContext();
    const hello = await engine.handle(inbound("greet", { text: "Hello" }));
    assert.match(textOf(hello), /choose a language/i);
    const english = await engine.handle(inbound("greet", { type: "postback", postbackData: "action=lang&lang=en" }));
    const text = textOf(english);
    assert.match(text, /I'll reply in English/);
    assert.equal(/please wait/i.test(text), false);
    assert.match(text, /Which BTS\/MRT area are you looking for/);
    const blob = JSON.stringify(english.messages);
    assert.match(blob, /Sukhumvit/);
    assert.match(blob, /Sathorn%20%2F%20Silom|Sathorn \/ Silom/);
    assert.match(blob, /Rama 9/);
    assert.match(blob, /Bang Na \/ On Nut|Bang%20Na/);
    assert.match(blob, /action=area&value=/);
    assert.match(blob, /Any Area/);
    const again = await engine.handle(inbound("greet", { text: "Hi" }));
    assert.match(textOf(again), /Which BTS\/MRT area are you looking for/);
    assert.equal(/please wait/i.test(textOf(again)), false);
  });

  it("switches to English when the customer types Find a Room", async () => {
    const { engine, store } = testContext();
    await chooseLanguage(engine, "switch", "th");
    assert.equal(store.getChat("switch")?.language, "th");
    const english = await engine.handle(inbound("switch", { text: "Find a Room" }));
    assert.equal(store.getChat("switch")?.language, "en");
    assert.match(textOf(english), /Which area or BTS\/MRT station/);
    assert.equal(/สนใจทำเล/.test(textOf(english)), false);
    const thai = await engine.handle(inbound("switch", { text: "หาห้อง" }));
    assert.equal(store.getChat("switch")?.language, "th");
    assert.match(textOf(thai), /สนใจทำเลหรือสถานีไหนคะ/);
    const burmese = await engine.handle(inbound("switch", { text: "အခန်းရှာမယ်" }));
    assert.equal(store.getChat("switch")?.language, "my");
    assert.match(textOf(burmese), /ဘယ်ဧရိယာ/);
  });

  it("answers Find a Room immediately and shows matching rooms", async () => {
    const { engine } = testContext();
    await chooseLanguage(engine, "finder");
    const waited = await engine.handle(inbound("finder", { text: "Can you help me?" }));
    assert.match(textOf(waited), /Please wait/);
    for (const typed of ["fine room", "Find a Room", "find room", "room"]) {
      const reply = await engine.handle(inbound("finder", { text: typed }));
      assert.match(textOf(reply), /area or BTS\/MRT/i, typed);
      assert.equal(/please wait/i.test(textOf(reply)), false, typed);
    }
    await engine.handle(inbound("finder", { text: "Phrom Phong" }));
    await engine.handle(inbound("finder", { text: "20000" }));
    const contract = await engine.handle(inbound("finder", { text: "1BR" }));
    assert.match(textOf(contract), /contract length/i);
    const rooms = await engine.handle(inbound("finder", { type: "postback", postbackData: "action=contract&len=1y" }));
    const blob = JSON.stringify(rooms.messages);
    assert.match(blob, /Quintara Phume/);
    assert.match(blob, /19000/);
    assert.match(blob, /Phrom Phong/);
    assert.match(blob, /facebook\.com/);
    assert.match(blob, /Est\. 1BR/);
    assert.equal(blob.includes("CANARY-OWNER"), false);
    const line = JSON.stringify(toLineMessages(rooms.messages));
    assert.match(line, /19,000/);
  });

  it("holds an uncertain AI answer, records CEO Bot Confirm, and posts the CEO webhook", async () => {
    const calls: { url: string; headers: HeadersInit | undefined; body: string }[] = [];
    const app = createApp({
      env: {
        OPENAI_API_KEY: "test-key",
        CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook",
        CEO_BOT_WEBHOOK_SECRET: "ceo-secret",
      },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        const body = String(init?.body || "");
        calls.push({ url, headers: init?.headers, body });
        if (url === "https://ceo.example/hook") return new Response("{}", { status: 200 });
        if (!url.includes("api.openai.com")) return new Response("not a sheet", { status: 200 });
        const asked = (JSON.parse(body) as { messages: { content: string }[] }).messages.at(-1)?.content || "";
        const content = asked.includes("deposit")
          ? JSON.stringify({
              confident: false,
              reply: "Guess: the deposit is ฿99,000 and we can make an exception.",
              reason: "Deposit is not in the room list",
              suggestedDraft: "I'll confirm the deposit with the team.",
            })
          : JSON.stringify({
              confident: true,
              reply: "Quintara Phume is ฿19,000 a month near BTS Phrom Phong.",
              reason: "Listed on the posted rooms",
            });
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      },
    });
    const engine = app.locals.engine as BotEngine;
    const store = app.locals.store as Store;
    await engine.handle(inbound("ceo", { type: "postback", postbackData: "action=lang&lang=en" }));
    const sure = await engine.handle(inbound("ceo", { text: "How much is Quintara?" }));
    assert.match(textOf(sure), /19,000/);
    assert.equal(calls.some((call) => call.url.includes("ceo.example")), false);
    const prompt = calls.find((call) => call.url.includes("api.openai.com"))?.body || "";
    assert.match(prompt, /confident/);
    assert.match(prompt, /owner negotiation/);
    assert.match(prompt, /deposit or contract exceptions/);

    const unsure = await engine.handle(inbound("ceo", { text: "What is the deposit for Quintara?" }));
    const customer = textOf(unsure);
    assert.match(customer, /The team is checking this and will confirm shortly/);
    assert.equal(customer.includes("99,000"), false);
    assert.equal(customer.includes("exception"), false);
    assert.equal(customer.includes("Guess"), false);
    const alert = store.alerts().find((item) => item.type === "CEO BOT CONFIRM");
    assert.ok(alert);
    assert.equal(alert.title, "CEO Bot Confirm");
    assert.match(alert.body, /What is the deposit for Quintara/);
    assert.match(alert.body, /Deposit is not in the room list/);
    assert.match(alert.body, /I'll confirm the deposit with the team/);
    const post = calls.find((call) => call.url === "https://ceo.example/hook");
    assert.ok(post);
    assertBrnSignature(post.headers, post.body, "ceo-secret");
    assert.equal(headerValue(post.headers, "content-type"), "application/json");
    assert.deepEqual(JSON.parse(post.body), {
      event: "ai_unsure",
      alertId: alert.id,
      customerId: "ceo",
      customerName: "",
      language: "en",
      message: "What is the deposit for Quintara?",
      reason: "Deposit is not in the room list",
      suggestedDraft: "I'll confirm the deposit with the team.",
      timestamp: alert.createdAt,
    });

    const { server, base } = await listen(app);
    try {
      const status = await (await fetch(`${base}/api/admin/status`)).json();
      assert.equal(status.connections.ceo.configured, true);
      const packed = JSON.stringify(status);
      assert.equal(packed.includes("ceo-secret"), false);
      assert.equal(packed.includes("https://ceo.example/hook"), false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("logs a failed CEO webhook without guessing to the customer", async () => {
    const app = createApp({
      env: {
        OPENAI_API_KEY: "test-key",
        CEO_BOT_WEBHOOK_URL: "https://ceo.example/hook",
        CEO_BOT_WEBHOOK_SECRET: "ceo-secret",
      },
      store: createStore(null),
      dataFile: null,
      fetchImpl: async (input) => {
        if (String(input).includes("ceo.example")) return new Response("down", { status: 502 });
        const content = JSON.stringify({
          confident: false,
          reply: "Maybe the rent is ฿12,000.",
          reason: "Not listed",
          suggestedDraft: "Check the price.",
        });
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      },
    });
    const engine = app.locals.engine as BotEngine;
    await engine.handle(inbound("fail-ceo", { type: "postback", postbackData: "action=lang&lang=th" }));
    const result = await engine.handle(inbound("fail-ceo", { text: "Is the deposit two months?" }));
    assert.match(textOf(result), /ทีมกำลังตรวจสอบเรื่องนี้อยู่/);
    assert.equal(textOf(result).includes("12,000"), false);
    assert.match(engine.problems.join("\n"), /CEO bot webhook failed \(502\)/);
  });
});

function assertBrnSignature(headers: HeadersInit | undefined, rawBody: string, secret: string) {
  const header = headerValue(headers, "x-brn-signature");
  const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header);
  assert.ok(match, header);
  const t = Number(match[1]);
  assert.ok(Math.abs(Math.floor(Date.now() / 1000) - t) <= 5);
  const digest = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  assert.equal(match[2], digest);
  assert.equal(headerValue(headers, "authorization"), "");
}

function headerValue(headers: HeadersInit | undefined, name: string): string {
  if (!headers) return "";
  if (headers instanceof Headers) return headers.get(name) || "";
  if (Array.isArray(headers)) {
    const found = headers.find(([key]) => key.toLowerCase() === name.toLowerCase());
    return found?.[1] || "";
  }
  const record = headers as Record<string, string>;
  return record[name] || record[name.toLowerCase()] || "";
}
