/**
 * Shared XSS, 0-PII (152-ФЗ), and CSV formula-injection sanitization utilities.
 */

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
};

export function escapeHtml(raw: unknown): string {
  return String(raw ?? "").replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Strips potential personal data (Russian/international phones, emails, card numbers)
 * from free-text strings before storing or exporting to public 0-PII ledgers (152-ФЗ).
 */
export function stripPiiFromText(raw: unknown): string {
  let text = String(raw ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (!text) return "";

  // Email addresses (including Cyrillic / IDN domains)
  text = text.replace(
    /[^\s@<>()[\],;:!?"]+@[^\s@<>()[\],;:!?"]+\.[^\s@<>()[\],;:.!?"]{2,}/g,
    "[email-redacted]",
  );

  // Payment / loyalty card numbers (13-19 digits with optional spaces/dashes)
  text = text.replace(
    /(?<!\d)(?:\d[\s-]?){13,19}(?!\d)/g,
    "[card-redacted]",
  );

  // Russian and international phone numbers (+7..., 8 (9XX)..., 10-11 digits)
  text = text.replace(
    /(?<!\d)(?:\+?\d[\s().-]*){10,12}(?!\d)/g,
    "[phone-redacted]",
  );

  return text.replace(/\s+/g, " ").trim();
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in CSV cells
 * while preserving RFC-4180 quoting.
 */
export function escapeCsvCell(value: string | number): string {
  let str = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
