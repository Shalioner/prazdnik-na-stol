/**
 * Single source of truth for XSS, 0-PII (152-ФЗ), CSV formula neutralization,
 * and shared request identifier validators.
 * Imported by both TypeScript browser/test code (src/core/sanitize.ts)
 * and Node.js local mock OFD server (scripts/mock_ofd_server.mjs).
 */

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
};

export const OP_ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
export const RECEIPT_HASH_RE = /^X5D-[A-Z0-9]{4,16}-[A-Z0-9]{2,8}$/;

export function isValidOperationId(raw) {
  return typeof raw === "string" && OP_ID_RE.test(raw.trim());
}

export function isValidReceiptHash(raw) {
  return typeof raw === "string" && RECEIPT_HASH_RE.test(raw.trim());
}

export function sanitizeRegionId(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 16);
}

export function escapeHtml(raw) {
  return String(raw ?? "").replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Strips potential personal data (Russian/international phones, emails, card numbers)
 * from free-text strings before storing or exporting to public 0-PII ledgers (152-ФЗ).
 */
export function stripPiiFromText(raw) {
  // 1. Strip control chars, zero-width obfuscators, normalize fullwidth ASCII ([\uFF01-\uFF5E], \u3000)
  //    without NFKC-mangling symbols like "№" or "½", then strip HTML-like tags and stray angle brackets
  //    FIRST so tags between digits (e.g. "+7 912 <b>345</b> 67 89") cannot bypass redaction.
  let text = String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/<\/?[a-zA-Z!][^>]*>/g, "")
    .replace(/[<>]/g, "")
    .trim();
  if (!text) return "";

  // 2. Email addresses (including Cyrillic / IDN domains)
  text = text.replace(
    /[^\s@<>()[\],;:!?"]+@[^\s@<>()[\],;:!?"]+\.[^\s@<>()[\],;:.!?"]{2,}/g,
    "[email-redacted]",
  );

  // 3. Protect calendar dates (DD.MM.YYYY[ HH:MM], DD.MM.YY, YYYY-MM-DD[ T]HH:MM) from phone/card redaction
  const preservedDates = [];
  text = text.replace(
    /(?<!\d)(?:(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?:\d{2}|\d{4})(?:\s+(?:[01]?\d|2[0-3]):[0-5]\d)?|(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?)(?!\d)/g,
    (match) => {
      const idx = preservedDates.push(match) - 1;
      const tag = idx
        .toString(16)
        .replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d)));
      return `\uE000DATE_${tag}\uE001`;
    },
  );

  // 4. Russian internal passport numbers ("паспорт 4512 № 123456", "серия 4512, номер 123456", "4512 N 123456", "p_4512_№_123456.csv")
  text = text.replace(
    /(?:паспорт|пасп\.?|серия)[\s,_.-]*(?:(?:№|номер|n|#)\s*)?\d{2}[\s_-]?\d{2}[\s,_.-]*(?:(?:№|номер|n|#)\s*)?\d{6}(?!\d)/gi,
    "[passport-redacted]",
  );
  text = text.replace(
    /(?<!(?:[Зз]аказ|[Чч]ек|[Сс]ч[её]т|[Дд]оговор)\s)(?<!\d)\d{2}[\s_-]?\d{2}[\s_-]*(?:№|#|(?<![A-Za-z])N(?![A-Za-z]))[\s_-]*\d{6}(?!\d)/g,
    "[passport-redacted]",
  );

  // 5. Payment / loyalty card numbers & 20+ digit RF bank accounts (13+ digits with separators)
  text = text.replace(
    /(?<!\d)\d(?:[\s\-\u2010-\u2015\u2212/_().]*\d){12,}(?!\d)/g,
    "[card-redacted]",
  );

  // 6. Russian and international phone numbers (+7..., 8 (9XX)..., 10-12 digits with normalized separators)
  text = text.replace(
    /(?<!\d)(?:\+\s*)?\(?\d(?:[\s\-\u2010-\u2015\u2212/_().]*\d){9,11}\)?(?!\d)/g,
    "[phone-redacted]",
  );

  if (preservedDates.length) {
    text = text.replace(/\uE000DATE_([a-p]+)\uE001/g, (_, tag) => {
      const hex = tag.replace(/[g-p]/g, (ch) => String(ch.charCodeAt(0) - 103));
      const idx = parseInt(hex, 16);
      return preservedDates[idx] ?? "";
    });
  }

  return text.replace(/\s+/g, " ").trim();
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in CSV cells
 * while preserving RFC-4180 quoting for both ';' (RU Excel) and ',' delimiters.
 */
export function escapeCsvCell(value) {
  let str = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[";,\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats a finite numeric value for Russian Excel semicolon-delimited CSV
 * (decimal comma so fractional values like 1,05 are never misparsed as dates).
 */
export function formatCsvNumber(value, decimals) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  const raw = typeof decimals === "number" ? num.toFixed(decimals) : String(num);
  return raw.replace(".", ",");
}
