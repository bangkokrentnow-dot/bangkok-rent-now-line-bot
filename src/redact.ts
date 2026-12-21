const PHONE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)?\d{3,4}[\s-]?\d{3,4}/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINE_ID = /\bline(?:\s*id)?\s*[:@]?\s*[A-Za-z0-9._-]{3,}/gi;
const LABELED_UNIT =
  /\b(?:room|unit|house|rm|ห้อง|အခန်း)\s*(?:no\.?|number|#)?\s*[:.]?\s*[A-Za-z0-9]{1,6}\s*[/／-]\s*[A-Za-z0-9]{1,6}\b/gi;
const SLASH_UNIT = /\b\d{1,4}\s*[/／]\s*\d{1,5}\b/g;

function stripPhones(text: string): string {
  return text.replace(PHONE, (match) => {
    const digits = match.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) return match;
    if (digits.startsWith("66") || digits.startsWith("0") || digits.startsWith("95")) return "";
    return match;
  });
}

export function customerSafeText(text: string, secrets: string[] = []): string {
  let out = text;
  const unique = [...new Set(secrets.map((s) => s.trim()).filter((s) => s.length >= 4))];
  unique.sort((a, b) => b.length - a.length);
  for (const secret of unique) {
    out = out.split(secret).join("");
  }
  out = out.replace(EMAIL, "").replace(LINE_ID, "");
  out = stripPhones(out);
  out = out.replace(LABELED_UNIT, "").replace(SLASH_UNIT, "");
  return out
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function collectSecrets(rooms: { contact?: string; ownerAgent?: string; remark?: string; originalLink?: string }[]): string[] {
  const secrets: string[] = [];
  for (const room of rooms) {
    if (room.contact) secrets.push(room.contact);
    if (room.ownerAgent && room.ownerAgent.trim().toLowerCase() !== "owner") secrets.push(room.ownerAgent);
    if (room.originalLink) secrets.push(room.originalLink);
    if (room.remark) {
      const phones = room.remark.match(PHONE) || [];
      for (const phone of phones) {
        if (phone.replace(/\D/g, "").length >= 9) secrets.push(phone);
      }
    }
  }
  return secrets;
}

export function digitCount(text: string): number {
  return (text.match(/\d/g) || []).length;
}
