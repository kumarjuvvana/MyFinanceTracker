export type KeyDataGroup = "Record" | "Contact" | "Identifiers" | "Dates" | "Amounts" | "Links" | "Other details";

export interface KeyDataField {
  label: string;
  value: string;
  group: KeyDataGroup;
}

export const KEY_DATA_GROUP_ORDER: KeyDataGroup[] = ["Record", "Contact", "Identifiers", "Dates", "Amounts", "Links", "Other details"];

const MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const URL = /(?:https?|ftp):\/\/[^\s<>"']+/gi;
const AMOUNT = /(?:₹|Rs\.?|INR|\$|USD|€|£)\s?\d[\d,]*(?:\.\d+)?/gi;
const DATE = new RegExp(`\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+\\d{2,4}\\b|\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi");
const PHONE = /(?<![\w.@/-])\+?\d[\d\s().-]{8,16}\d(?![\w@])/g;
const CODE = /\b(?=[A-Z0-9/-]*\d)(?=[A-Z0-9/-]*[A-Z])[A-Z0-9][A-Z0-9/-]{5,}\b/g;
const LONG_NUMBER = /(?<![\w.,])\d{6,}(?![\w.,])/g;
const KEY_VALUE = /^\s*[-*•]?\s*([A-Za-z][A-Za-z0-9 ./#()&'-]{1,36}?)\s*(?::|=)\s*(\S.{0,239})\s*$/;

function labelGroup(label: string): KeyDataGroup {
  if (/e-?mail|phone|mobile|contact|tel|whats\s?app|address/i.test(label)) return "Contact";
  if (/\b(id|no|num|number|ref|reference|policy|account|a\/c|acct|pan|aadhaar|aadhar|passport|licen[cs]e|vin|reg|registration|code|pin|serial|order|invoice|ticket|booking|membership|customer|claim)\b|#/i.test(label)) return "Identifiers";
  if (/date|due|expiry|expires|valid|renew|dob|birth|anniversary/i.test(label)) return "Dates";
  if (/amount|price|cost|premium|fee|total|balance|emi|rent|salary/i.test(label)) return "Amounts";
  if (/link|url|website|site/i.test(label)) return "Links";
  return "Other details";
}

function trimTrailing(value: string): string {
  return value.replace(/[),.!?;:]+$/, "").trim();
}

/** Pulls emails, phone numbers, IDs, dates, amounts, links and "Label: value" lines out of free text. */
export function extractKeyData(text: string): KeyDataField[] {
  const found: KeyDataField[] = [];
  const seen = new Set<string>();
  const add = (label: string, rawValue: string, group: KeyDataGroup) => {
    const value = rawValue.trim();
    if (!value) return;
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) return;
    for (const existing of seen) if (existing.length > key.length && existing.includes(key)) return;
    seen.add(key);
    found.push({ label, value, group });
  };

  for (const line of text.split(/\r?\n/)) {
    const match = KEY_VALUE.exec(line);
    if (!match) continue;
    const label = match[1].trim();
    const value = trimTrailing(match[2]);
    if (/^https?$/i.test(label) || /https?$/i.test(label) || value.startsWith("//") || !value) continue;
    add(label, value, labelGroup(label));
  }
  for (const match of text.matchAll(EMAIL)) add("Email", trimTrailing(match[0]), "Contact");
  for (const match of text.matchAll(URL)) add("Link", trimTrailing(match[0]), "Links");
  for (const match of text.matchAll(AMOUNT)) add("Amount", trimTrailing(match[0]), "Amounts");
  for (const match of text.matchAll(DATE)) add("Date", match[0], "Dates");
  for (const match of text.matchAll(PHONE)) {
    const value = match[0].trim();
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13 || new RegExp(DATE.source, "i").test(value)) continue;
    add("Phone number", value, "Contact");
  }
  for (const match of text.matchAll(CODE)) add("ID / reference", match[0], "Identifiers");
  for (const match of text.matchAll(LONG_NUMBER)) add("Number", match[0], "Identifiers");
  return found;
}

export async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } finally { area.remove(); }
  }
}
