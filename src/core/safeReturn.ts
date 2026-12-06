export const DEFAULT_RETURN_TO = "./index.html";

const ALLOWED_PAGES = new Set<string>([
  "index.html",
  "holiday.html",
  "room.html",
  "games.html",
  "fund.html",
  "learn.html",
  "bathroom.html",
  "deeds.html",
]);

const SAFE_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const SAFE_QUERY_RE = /^[A-Za-z0-9_=&%.,+-]*$/;

/**
 * Validates a `returnTo` query parameter against a strict whitelist of relative
 * app pages (`./<page>.html`, `/<page>.html`, or `/<base>/<page>.html`,
 * normalized to `./<page>.html`) and an optional safe query string.
 * Unsafe query strings are stripped while preserving a valid page; any
 * untrusted or malformed page path falls back to `./index.html`.
 */
export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (typeof raw !== "string") return DEFAULT_RETURN_TO;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_RETURN_TO;

  const qIdx = trimmed.indexOf("?");
  const rawPage = qIdx === -1 ? trimmed : trimmed.slice(0, qIdx);

  let normalizedPage: string | null = null;
  if (rawPage.startsWith("./")) {
    const file = rawPage.slice(2);
    if (ALLOWED_PAGES.has(file)) normalizedPage = `./${file}`;
  } else if (rawPage.startsWith("/") && !rawPage.startsWith("//")) {
    const parts = rawPage.slice(1).split("/");
    if (parts.length === 1 && ALLOWED_PAGES.has(parts[0])) {
      normalizedPage = `./${parts[0]}`;
    } else if (
      parts.length === 2 &&
      SAFE_SEGMENT_RE.test(parts[0]) &&
      ALLOWED_PAGES.has(parts[1])
    ) {
      normalizedPage = `./${parts[1]}`;
    }
  }
  if (!normalizedPage) return DEFAULT_RETURN_TO;

  if (qIdx === -1) return normalizedPage;
  const query = trimmed.slice(qIdx + 1);
  if (!query || !SAFE_QUERY_RE.test(query)) return normalizedPage;
  return `${normalizedPage}?${query}`;
}
