export const CUSTOMER_DETAIL_FIELDS = [
  "customerName",
  "nationality",
  "age",
  "visaType",
  "gender",
  "peopleStaying",
  "relationship",
  "smoking",
  "career",
  "company",
  "moveInDate",
  "phoneNumber",
] as const;

export type CustomerDetailField = (typeof CUSTOMER_DETAIL_FIELDS)[number];
export type CustomerDetails = Record<CustomerDetailField, string>;

/** Exact copy-paste form sent after the customer gives a viewing time. */
export const CUSTOMER_DETAILS_TEMPLATE = `Customer details
Customer Name : 
Nationality : 
Age : 
Visa type : 
Gender : 2man or 2girl
How many people staying : 
Relationship : 
Do you smoke : 
Career : 
Company : 
Move in date : 
Phone number : `;

const LABEL_ALIASES: Record<CustomerDetailField, string[]> = {
  customerName: ["customer name", "my name is", "name is", "ชื่อลูกค้า", "ชื่อ", "အမည်", "နာမည်", "name"],
  nationality: ["nationality", "สัญชาติ", "နိုင်ငံသား"],
  age: ["age", "อายุ", "အသက်"],
  visaType: ["visa type", "ประเภทวีซ่า", "วีซ่า", "ဗီဇာ", "visa"],
  gender: ["gender", "sex", "เพศ", "ကျားမ"],
  peopleStaying: ["how many people staying", "people staying", "how many people", "จำนวนผู้เข้าอยู่", "จำนวนคน", "กี่คน", "ဘယ်နှစ်ယောက်"],
  relationship: ["relationship", "ความสัมพันธ์", "ဆက်နွယ်"],
  smoking: ["do you smoke", "smoking", "smoke", "สูบบุหรี่", "สูบไหม", "ဆေးလိပ်"],
  career: ["career", "occupation", "job", "อาชีพ", "အလုပ်"],
  company: ["company", "บริษัท", "ကုမ္ပဏီ"],
  moveInDate: ["move in date", "move-in date", "move in", "move-in", "วันที่ย้ายเข้า", "ย้ายเข้า", "ပြောင်းဝင်"],
  phoneNumber: ["phone number", "mobile number", "เบอร์โทร", "เบอร์โทรศัพท์", "ဖုန်းနံပါတ်", "phone", "mobile", "เบอร์", "ဖုန်း"],
};

const ACK = /^(?:ok|okay|okey|k|kk|wait|waiting|thanks|thank you|ty|yes|no|yep|nope|sure|later|hold on|ครับ|ค่ะ|คะ|โอเค|รอ|รอหน่อย|ขอบคุณ|ဟုတ်|ရပြီ|စောင့်|ဟုတ်ကဲ့)[.!?\s]*$/i;

export function emptyCustomerDetails(): CustomerDetails {
  return {
    customerName: "",
    nationality: "",
    age: "",
    visaType: "",
    gender: "",
    peopleStaying: "",
    relationship: "",
    smoking: "",
    career: "",
    company: "",
    moveInDate: "",
    phoneNumber: "",
  };
}

export function parseCustomerDetails(text: string): CustomerDetails {
  const details = emptyCustomerDetails();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(.+?)\s*[:：]\s*(.*?)\s*$/);
    if (!match) continue;
    const field = fieldForLabel(match[1]);
    if (!field || details[field]) continue;
    details[field] = cleanField(field, match[2]);
  }
  fillFromLabels(text, details);
  fillHints(text, details);
  return details;
}

export function filledCustomerDetailCount(details: CustomerDetails): number {
  return CUSTOMER_DETAIL_FIELDS.filter((field) => details[field].trim()).length;
}

/** True when the reply is an acknowledgement or does not carry customer details yet. */
export function customerDetailsLookEmpty(text: string, details: CustomerDetails): boolean {
  const filled = filledCustomerDetailCount(details);
  if (filled >= 3) return false;
  if (details.phoneNumber && filled >= 2) return false;
  const trimmed = text.trim();
  if (!trimmed || ACK.test(trimmed)) return true;
  if (trimmed.length <= 16 && filled === 0) return true;
  return filled < 2;
}

function fieldForLabel(label: string): CustomerDetailField | null {
  const norm = normalizeLabel(label);
  let best: { field: CustomerDetailField; len: number } | null = null;
  for (const field of CUSTOMER_DETAIL_FIELDS) {
    for (const alias of LABEL_ALIASES[field]) {
      if (norm === alias && (!best || alias.length > best.len)) best = { field, len: alias.length };
    }
  }
  return best?.field ?? null;
}

function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[.:：]/g, " ").replace(/\s+/g, " ").trim();
}

function cleanField(field: CustomerDetailField, value: string): string {
  let cleaned = value.replace(/\s+/g, " ").trim();
  cleaned = cleaned.replace(/^[:：\-–]+/, "").trim();
  cleaned = cleaned.replace(/^(?:is|are)\s+/i, "").trim();
  cleaned = cleaned.replace(/[,;]+$/, "").trim();
  if (!cleaned) return "";
  if (field === "gender" && /^2\s*man\s*or\s*2\s*girl$/i.test(cleaned)) return "";
  if (/^(?:-|—|n\/a|na)$/i.test(cleaned)) return "";
  return cleaned;
}

function fillFromLabels(text: string, details: CustomerDetails): void {
  const lower = text.toLowerCase();
  const aliases = CUSTOMER_DETAIL_FIELDS.flatMap((field) =>
    LABEL_ALIASES[field].map((alias) => ({ field, alias })),
  ).sort((a, b) => b.alias.length - a.alias.length);
  const taken = new Array<boolean>(text.length).fill(false);
  const hits: { field: CustomerDetailField; start: number; end: number }[] = [];
  for (const { field, alias } of aliases) {
    let from = 0;
    while (from < lower.length) {
      const index = lower.indexOf(alias, from);
      if (index < 0) break;
      const before = index === 0 ? "" : lower[index - 1];
      const after = lower[index + alias.length] || "";
      const boundaryBefore = !before || !/[\p{L}\p{N}]/u.test(before);
      const boundaryAfter = !after || !/[\p{L}\p{N}]/u.test(after);
      const overlaps = taken.slice(index, index + alias.length).some(Boolean);
      if (boundaryBefore && boundaryAfter && !overlaps) {
        hits.push({ field, start: index, end: index + alias.length });
        for (let i = index; i < index + alias.length; i++) taken[i] = true;
      }
      from = index + Math.max(alias.length, 1);
    }
  }
  hits.sort((a, b) => a.start - b.start);
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i];
    if (details[hit.field]) continue;
    const next = hits[i + 1]?.start ?? text.length;
    const raw = text.slice(hit.end, next).split(/\r?\n/)[0] || "";
    const value = cleanField(hit.field, raw);
    if (value) details[hit.field] = value;
  }
}

function fillHints(text: string, details: CustomerDetails): void {
  if (!details.phoneNumber) {
    const match = text.match(/(?:\+?\d[\d\s\-()]{7,}\d)/);
    const digits = match?.[0].replace(/\D/g, "") || "";
    if (digits.length >= 8 && digits.length <= 15) details.phoneNumber = match?.[0].trim() || "";
  }
  if (!details.age) {
    const match = text.match(/(?:age|อายุ|အသက်)\s*[:：]?\s*(\d{1,2})\b/i) || text.match(/\b(\d{1,2})\s*(?:years?\s*old|yo|ขวบ|နှစ်)\b/i);
    if (match) details.age = match[1];
  }
  if (!details.gender) {
    const match = text.match(/\b(male|female|man|woman|ชาย|หญิง|ကျား)\b/i);
    if (match) details.gender = match[1];
  }
  if (!details.smoking) {
    if (/(?:don't|do not|non)[-\s]?smok|ไม่สูบ|ဆေးလိပ်မ|မသောက်/i.test(text)) details.smoking = "No";
    else if (/\bsmok(?:e|er|ing)\b|สูบบุหรี่|ဆေးလိပ်/i.test(text)) details.smoking = "Yes";
  }
  if (!details.peopleStaying) {
    const match = text.match(/\b(\d+)\s*(?:people|persons|pax|คน|ယောက်)\b/i);
    if (match) details.peopleStaying = match[1];
  }
}
