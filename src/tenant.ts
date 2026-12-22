import type { Lang, TenantGroup } from "./types.js";
import { parsePrice } from "./listings/search.js";

export type TenantOp =
  | { op: "room"; condo: string; unit: string }
  | { op: "rent"; key: "amount" | "due" | "pay" | "start" | "end" | "name" | "lang"; value: string }
  | { op: "rent_set"; fields: Partial<Record<"amount" | "due" | "pay" | "start" | "end" | "name" | "lang", string>> }
  | { op: "rent_show" }
  | { op: "bank"; value: string }
  | { op: "bank_clear" }
  | { op: "qr" }
  | { op: "qr_clear" }
  | { op: "tenant"; names: string[] }
  | { op: "owner"; names: string[] }
  | { op: "slip"; verdict: "paid" | "not_slip" };

const RENT_KEYS = ["amount", "due", "pay", "start", "end", "name", "lang"] as const;

export function parseTenantCommand(text: string): TenantOp | null {
  const trimmed = flattenCommand(text);
  if (!trimmed) return null;
  const slip = trimmed.match(/^(?:✅|✔|✓)?\s*paid$/i) || trimmed.match(/^paid\s*(?:✅|✔|✓)$/i);
  if (slip || trimmed === "✅ Paid") return { op: "slip", verdict: "paid" };
  if (/not a slip/i.test(trimmed) && trimmed.length < 40) return { op: "slip", verdict: "not_slip" };

  const room = trimmed.match(/^#room(?:\s+(.+))?$/i);
  if (room) {
    const rest = (room[1] || "").trim();
    if (!rest) return { op: "rent_show" };
    const parts = rest.split(/\s+/);
    const unit = parts.length > 1 ? parts[parts.length - 1] : "";
    const condo = parts.length > 1 ? parts.slice(0, -1).join(" ") : rest;
    if (!/\d/.test(unit) && parts.length > 1) {
      return { op: "room", condo: rest, unit: "" };
    }
    return { op: "room", condo, unit };
  }

  if (/^#rent$/i.test(trimmed)) return { op: "rent_show" };
  const rent = trimmed.match(/^#rent\s+(amount|due|pay|start|end|name|lang)\s+(.+)$/i);
  if (rent) {
    const key = rent[1].toLowerCase() as (typeof RENT_KEYS)[number];
    const value = rent[2].trim();
    if (!value.split(/\s+/).some((token) => isRentKey(token))) return { op: "rent", key, value };
  }
  const combined = trimmed.match(/^#rent\s+(.+)$/i);
  if (combined) return parseCombinedRent(combined[1]);

  if (/^#bank\s+clear$/i.test(trimmed)) return { op: "bank_clear" };
  const bank = trimmed.match(/^#bank\s+(.+)$/i);
  if (bank) return { op: "bank", value: cleanBankDetails(text) };

  if (/^#qr\s+clear$/i.test(trimmed)) return { op: "qr_clear" };
  if (/^#qr$/i.test(trimmed)) return { op: "qr" };

  const tenant = trimmed.match(/^#tenant(?:\s+(.+))?$/i);
  if (tenant) return { op: "tenant", names: mentions(tenant[1] || "") };
  const owner = trimmed.match(/^#owner(?:\s+(.+))?$/i);
  if (owner) return { op: "owner", names: mentions(owner[1] || "") };
  return null;
}

function flattenCommand(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/[\r\n]+/g, " ").replace(/[ \t]+/g, " ").trim();
}

function cleanBankDetails(text: string): string {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const first = (lines[0] || "").replace(/^#bank\s+/i, "").trim();
  const parts = [first, ...lines.slice(1)]
    .map((part) => part.replace(/^[-–—]\s*/, "").trim())
    .filter(Boolean);
  return parts.join(" · ");
}

function isRentKey(token: string): boolean {
  return (RENT_KEYS as readonly string[]).includes(token.toLowerCase());
}

function parseCombinedRent(rest: string): TenantOp | null {
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return { op: "rent_show" };
  const fields: Partial<Record<(typeof RENT_KEYS)[number], string>> = {};
  let index = 0;
  if (!isRentKey(tokens[0]) && /^\d/.test(tokens[0].replace(/,/g, ""))) {
    const amount: string[] = [];
    while (index < tokens.length && !isRentKey(tokens[index])) {
      amount.push(tokens[index]);
      index += 1;
    }
    fields.amount = amount.join(" ");
  }
  while (index < tokens.length) {
    const key = tokens[index].toLowerCase() as (typeof RENT_KEYS)[number];
    if (!isRentKey(key)) return null;
    index += 1;
    const parts: string[] = [];
    if (key === "name" || key === "amount") {
      while (index < tokens.length && !isRentKey(tokens[index])) {
        parts.push(tokens[index]);
        index += 1;
      }
    } else if (index < tokens.length && !isRentKey(tokens[index])) {
      parts.push(tokens[index]);
      index += 1;
    }
    if (!parts.length) return null;
    fields[key] = parts.join(" ");
  }
  if (!Object.keys(fields).length) return null;
  return { op: "rent_set", fields };
}

function mentions(text: string): string[] {
  const found = [...text.matchAll(/@([^\s@]+)/g)].map((match) => `@${match[1]}`);
  if (found.length) return found;
  const plain = text.trim();
  return plain ? [plain.startsWith("@") ? plain : `@${plain}`] : [];
}

export function langFromRent(value: string): Lang | null {
  const s = value.trim().toLowerCase();
  if (["en", "english"].includes(s)) return "en";
  if (["th", "thai", "ไทย"].includes(s)) return "th";
  if (["my", "mm", "burmese", "myanmar", "မြန်မာ"].includes(s)) return "my";
  return null;
}

export function rentSummary(group: TenantGroup): string {
  const lines = [
    group.condo ? `Room: ${group.condo}${group.unit ? ` ${group.unit}` : ""}` : "",
    group.rent.amount ? `Amount: ${group.rent.amount}` : "",
    group.rent.due ? `Due: ${group.rent.due}` : "",
    group.rent.pay ? `Pay: ${group.rent.pay}` : "",
    group.rent.start ? `Start: ${group.rent.start}` : "",
    group.rent.end ? `End: ${group.rent.end}` : "",
    group.rent.name ? `Name: ${group.rent.name}` : "",
    group.rent.lang ? `Lang: ${group.rent.lang}` : "",
    group.bank ? `Bank: ${group.bank}` : "",
    group.qrImageId ? "QR: saved" : "",
    group.tenants.length ? `Tenants: ${group.tenants.join(", ")}` : "",
    group.owners.length ? `Owners: ${group.owners.join(", ")}` : "",
  ].filter(Boolean);
  return lines.join("\n") || "Nothing saved yet.";
}

export function normalizeRentValue(key: string, value: string): string {
  if (key === "amount") {
    const price = parsePrice(value);
    return price == null ? value : String(price);
  }
  if (key === "lang") return langFromRent(value) || value;
  return value;
}
