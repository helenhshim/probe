// Redaction (TDD section 7). Pure functions: callers pass the sensitive terms and names in.
//   Pass 1 runs on the transcript before Claude sees it: emails, phones, private terms, numbers.
//   Pass 2 runs on everything we keep: person names that Claude spotted.

export const PLACEHOLDER = {
  email: "[EMAIL]",
  phone: "[PHONE]",
  term: "[TERM]",
  percent: "[NUM%]",
  currency: "[NUM$]",
  number: "[NUM]",
  person: "[PERSON]",
} as const;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

// 10+ digit numbers in phone shape (optional country code), or 7-digit local "555-0142".
// Needs separators in fixed places, so "2019-2021" and "2019 to 2021" are not phones.
const PHONE = new RegExp(
  [
    String.raw`(?<![\w$])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-]?)\d{3}[\s.-]?\d{4}(?!\d)`,
    String.raw`(?<![\w$.,])\d{3}[.-]\d{4}(?![\d%])`,
  ].join("|"),
  "g",
);

const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const SCALE = String.raw`(?:k|m|mm|b|bn|thousand|million|billion|trillion)`;
const WORD_NUM = String.raw`(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|a)`;
const WORD_RUN = String.raw`\b${WORD_NUM}(?:[\s-]+(?:and[\s-]+)?${WORD_NUM})*`;

// "$2M", "$ 1.2 million", "$300k"; "2 million dollars", "300 bucks"; "two million dollars".
const CURRENCY = new RegExp(
  [
    String.raw`\$\s?${NUM}(?:\s?${SCALE}\b)?`,
    String.raw`(?<![\w.])${NUM}(?:\s?${SCALE})?\s?(?:dollars|usd|bucks)\b`,
    String.raw`${WORD_RUN}\s+(?:dollars|bucks)\b`,
  ].join("|"),
  "gi",
);

// "40%", "20-30%", "12.5 percent", "forty percent".
const PERCENT = new RegExp(
  [
    String.raw`(?<![\w.])${NUM}(?:\s?(?:-|to)\s?${NUM})?\s?(?:%|percent\b|per cent\b)`,
    String.raw`${WORD_RUN}\s+(?:percent|per cent)\b`,
  ].join("|"),
  "gi",
);

// Any other digits, with an optional scale or multiplier: "1,200", "10k", "3x", "2021".
const OTHER_NUMBER = new RegExp(String.raw`${NUM}(?:\s?(?:${SCALE}|x)\b)?`, "gi");

const LETTER = /[A-Za-z]/;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive matcher for a list of terms, longest first. */
function termsRegex(terms: string[], flags = "gi"): RegExp | null {
  const clean = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length > 0))];
  if (clean.length === 0) return null;
  clean.sort((a, b) => b.length - a.length);
  return new RegExp(String.raw`(?<![\w])(?:${clean.map(escapeRegex).join("|")})(?![\w])`, flags);
}

/** SENSITIVE_TERMS env value: comma- or newline-separated. */
export function parseSensitiveTerms(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export function maskContacts(text: string): string {
  return text.replace(EMAIL, PLACEHOLDER.email).replace(PHONE, PLACEHOLDER.phone);
}

export function maskTerms(text: string, terms: string[]): string {
  const re = termsRegex(terms);
  return re ? text.replace(re, PLACEHOLDER.term) : text;
}

export function maskNumbers(text: string): string {
  return text
    .replace(CURRENCY, PLACEHOLDER.currency)
    .replace(PERCENT, PLACEHOLDER.percent)
    .replace(OTHER_NUMBER, (match: string, offset: number, whole: string) =>
      // Leave digits that follow a letter, like "B2B", "P2P" or "Q3": names of things, not values.
      LETTER.test(whole[offset - 1] ?? "") ? match : PLACEHOLDER.number,
    );
}

/** Pass 1: before Claude sees anything. Order matters: contacts before numbers. */
export function redactPass1(text: string, sensitiveTerms: string[]): string {
  return maskNumbers(maskTerms(maskContacts(text), sensitiveTerms));
}

/**
 * Pass 2: person names. Each full name is masked case-insensitively; each part of a
 * multi-word name (2+ letters) is masked when capitalized, so "Will" goes but "will" stays.
 * Possessives keep their "'s": "Dana's" becomes "[PERSON]'s".
 */
export function redactPass2(text: string, names: string[]): string {
  const full = names.map((n) => n.trim()).filter((n) => n.length >= 2);
  let out = text;
  const fullRe = termsRegex(full);
  if (fullRe) out = out.replace(fullRe, PLACEHOLDER.person);
  const parts = full
    .flatMap((n) => n.split(/\s+/))
    .filter((p) => p.length >= 2 && /^\p{Lu}/u.test(p) && !p.startsWith("["));
  const partRe = termsRegex(parts, "g");
  if (partRe) out = out.replace(partRe, PLACEHOLDER.person);
  return out;
}

/**
 * For text Claude wrote (summary, fixes, follow-ups): names, plus contacts and private terms
 * in case any slipped through. Numbers are left, since Claude only saw placeholders and may
 * write delivery advice like "aim for 2 minutes".
 */
export function redactModelText(text: string, names: string[], sensitiveTerms: string[]): string {
  return redactPass2(maskTerms(maskContacts(text), sensitiveTerms), names);
}
