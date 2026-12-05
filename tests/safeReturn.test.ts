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

  it("accepts whitelisted pages with safe query parameters", () => {
    expect(sanitizeReturnTo("./holiday.html?x=1")).toBe("./holiday.html?x=1");
    expect(sanitizeReturnTo("/holiday.html")).toBe("./holiday.html");
    expect(sanitizeReturnTo("/holiday.html?x=1")).toBe("./holiday.html?x=1");
    expect(sanitizeReturnTo("./games.html?tab=basket&mode=hard_1-2%20")).toBe(
      "./games.html?tab=basket&mode=hard_1-2%20",
    );
    expect(sanitizeReturnTo("./index.html?")).toBe("./index.html");
  });

  it("rejects XSS, javascript:, protocol-relative, and external URLs", () => {
    const malicious = [
      '/a"><img src=x onerror=alert(1)>',
      "javascript:alert(1)",
      "//evil.com",
      "//holiday.html",
      "https://evil.com",
      "http://evil.com/index.html",
      './holiday.html"><script>alert(1)</script>',
      './holiday.html?x=1"><img src=x onerror=alert(1)>',
      "./holiday.html?x=1#hash",
      "./holiday.html?a=1?b=2",
      "./unknown.html",
      "/unknown.html",
      "../index.html",
      "/sub/index.html",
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
