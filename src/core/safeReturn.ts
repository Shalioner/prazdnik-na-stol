export const DEFAULT_RETURN_TO = "./index.html";

const ALLOWED_PAGES = new Set<string>([
  "index.html",
  "holiday.html",
  "games.html",
  "fund.html",
  "learn.html",
  "bathroom.html",
  "deeds.html",
]);

const SAFE_QUERY_RE = /^[A-Za-z0-9_=&%-]*$/;

/**
 * Validates a `returnTo` query parameter against a strict whitelist of relative
 * app pages (`./<page>.html` or `/<page>.html`, normalized to `./<page>.html`)
 * and an optional safe query string. Any untrusted or malformed input falls
 * back to `./index.html`.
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
    const file = rawPage.slice(1);
    if (ALLOWED_PAGES.has(file)) normalizedPage = `./${file}`;
  }
  if (!normalizedPage) return DEFAULT_RETURN_TO;

  if (qIdx === -1) return normalizedPage;
  const query = trimmed.slice(qIdx + 1);
  if (!SAFE_QUERY_RE.test(query)) return DEFAULT_RETURN_TO;
  return query ? `${normalizedPage}?${query}` : normalizedPage;
}
