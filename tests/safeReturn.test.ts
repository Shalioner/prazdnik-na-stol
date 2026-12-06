import { describe, expect, it } from "vitest";
import { DEFAULT_RETURN_TO, sanitizeReturnTo } from "../src/core/safeReturn";

describe("sanitizeReturnTo", () => {
  it("accepts all whitelisted relative pages", () => {
    const allowed = [
      "./index.html",
      "./holiday.html",
      "./games.html",
      "./fund.html",
      "./learn.html",
      "./bathroom.html",
      "./deeds.html",
    ];
    for (const page of allowed) {
      expect(sanitizeReturnTo(page)).toBe(page);
    }
  });

  it("accepts whitelisted pages with single-segment base path and safe query parameters", () => {
    expect(sanitizeReturnTo("./holiday.html?x=1")).toBe("./holiday.html?x=1");
    expect(sanitizeReturnTo("/holiday.html")).toBe("./holiday.html");
    expect(sanitizeReturnTo("/holiday.html?x=1")).toBe("./holiday.html?x=1");
    expect(sanitizeReturnTo("/x5/holiday.html?tab=ledger")).toBe("./holiday.html?tab=ledger");
    expect(sanitizeReturnTo("/sub/index.html")).toBe("./index.html");
    expect(sanitizeReturnTo("/x5-app_2/games.html?q=a+b,c.d&mode=hard_1-2%20")).toBe(
      "./games.html?q=a+b,c.d&mode=hard_1-2%20",
    );
    expect(sanitizeReturnTo("./index.html?")).toBe("./index.html");
  });

  it("drops unsafe query parameters while preserving a whitelisted page", () => {
    expect(sanitizeReturnTo('./holiday.html?x=1"><img src=x onerror=alert(1)>')).toBe("./holiday.html");
    expect(sanitizeReturnTo("./holiday.html?x=1#hash")).toBe("./holiday.html");
    expect(sanitizeReturnTo("./holiday.html?a=1?b=2")).toBe("./holiday.html");
    expect(sanitizeReturnTo("/x5/games.html?bad=<script>")).toBe("./games.html");
  });

  it("rejects XSS, javascript:, protocol-relative, nested paths, and external URLs", () => {
    const malicious = [
      '/a"><img src=x onerror=alert(1)>',
      "javascript:alert(1)",
      "//evil.com",
      "//holiday.html",
      "//x5/holiday.html",
      "https://evil.com",
      "http://evil.com/index.html",
      './holiday.html"><script>alert(1)</script>',
      "./unknown.html",
      "/unknown.html",
      "/x5/unknown.html",
      "../index.html",
      "/../index.html",
      "/a/b/holiday.html",
      "data:text/html,<script>alert(1)</script>",
      "",
      "   ",
    ];
    for (const raw of malicious) {
      expect(sanitizeReturnTo(raw)).toBe(DEFAULT_RETURN_TO);
    }
    expect(sanitizeReturnTo(null)).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo(undefined)).toBe(DEFAULT_RETURN_TO);
  });
});
