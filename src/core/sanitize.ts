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

  // Protect calendar dates (e.g. "12.12.2026 10:00", "06.12.2026") from phone/card redaction
  const preservedDates: string[] = [];
  text = text.replace(
    /(?<!\d)(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?:\d{2}|\d{4})(?:\s+(?:[01]?\d|2[0-3]):[0-5]\d)?(?!\d)/g,
    (match) => {
      const idx = preservedDates.push(match) - 1;
      const tag = idx
        .toString(16)
        .replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d)));
      return `\uE000DATE_${tag}\uE001`;
    },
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

  if (preservedDates.length) {
    text = text.replace(/\uE000DATE_([a-p]+)\uE001/g, (_, tag: string) => {
      const hex = tag.replace(/[g-p]/g, (ch) => String(ch.charCodeAt(0) - 103));
      const idx = parseInt(hex, 16);
      return preservedDates[idx] ?? "";
    });
  }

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
