import { describe, expect, it } from "vitest";
import {
  DEFAULT_QR_TTL_SECONDS,
  encodeDemoQrPayload,
  formatTtlCountdown,
  getQrTokenRemainingMs,
  getQrTokenStatus,
  issueDemoQrToken,
  redeemDemoQrToken,
} from "../src/core/qrToken";
import { renderQrSvg } from "../src/components/qrSvg";

describe("Anti-fraud dynamic QR token model (unique jti, arbitrary amount, TTL, single-use)", () => {
  it("generates 1,000 strictly unique jti tokens even for identical amount and timestamp", () => {
    const fixedNow = Date.UTC(2026, 11, 6, 10, 0, 0);
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const tok = issueDemoQrToken({ amountRub: 5000, regionId: "mow", nowMs: fixedNow });
      expect(tok.jti).toMatch(/^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
      expect(seen.has(tok.jti)).toBe(false);
      seen.add(tok.jti);
    }
    expect(seen.size).toBe(1000);
  });

  it("supports arbitrary amounts (1..500000 RUB), defaults to 8h TTL, and supports 24h and 1m presets", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const t8h = issueDemoQrToken({ amountRub: 1375, regionId: "sa", nowMs: now });
    expect(t8h.ttlSeconds).toBe(DEFAULT_QR_TTL_SECONDS);
    expect(t8h.amountRub).toBe(1375);
    expect(getQrTokenRemainingMs(t8h, now)).toBe(28_800 * 1000);

    const t24h = issueDemoQrToken({ amountRub: 123_456, regionId: "kda", ttlSeconds: 86_400, nowMs: now });
    expect(t24h.ttlSeconds).toBe(86_400);
    expect(t24h.amountRub).toBe(123_456);
    expect(formatTtlCountdown(getQrTokenRemainingMs(t24h, now))).toBe("24:00:00");

    const t1m = issueDemoQrToken({ amountRub: 42, regionId: "mow", ttlSeconds: 60, nowMs: now });
    expect(t1m.ttlSeconds).toBe(60);
    expect(getQrTokenStatus(t1m, now + 59_000)).toBe("active");
    expect(getQrTokenStatus(t1m, now + 60_000)).toBe("expired");
  });

  it("enforces single-use redemption, expires cleanly after TTL, and revokes previous token on reissue", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    const first = issueDemoQrToken({ amountRub: 5000, regionId: "mow", ttlSeconds: 60, nowMs: now });

    // Reissuing revokes the old token immediately
    const second = issueDemoQrToken({
      amountRub: 5000,
      regionId: "mow",
      ttlSeconds: 60,
      previousToken: first,
      nowMs: now + 1000,
    });
    expect(second.revokedPreviousJti).toBe(first.jti);
    expect(getQrTokenStatus(first, now + 1000)).toBe("revoked");
    const revokedAttempt = redeemDemoQrToken(first, now + 2000);
    expect(revokedAttempt.ok).toBe(false);
    expect(revokedAttempt.httpStatus).toBe(410);
    expect(revokedAttempt.code).toBe("TOKEN_REVOKED");

    // First scan of active token succeeds; second scan fails with 410
    const firstScan = redeemDemoQrToken(second, now + 5000);
    expect(firstScan.ok).toBe(true);
    expect(firstScan.httpStatus).toBe(200);
    const replayScan = redeemDemoQrToken(second, now + 6000);
    expect(replayScan.ok).toBe(false);
    expect(replayScan.httpStatus).toBe(410);
    expect(replayScan.code).toBe("TOKEN_ALREADY_USED");

    // Expired token fails with 410
    const expiring = issueDemoQrToken({ amountRub: 3200, regionId: "sa", ttlSeconds: 60, nowMs: now });
    const expiredScan = redeemDemoQrToken(expiring, now + 61_000);
    expect(expiredScan.ok).toBe(false);
    expect(expiredScan.httpStatus).toBe(410);
    expect(expiredScan.code).toBe("TOKEN_EXPIRED");
  });

  it("encodes non-redeemable demo preview payload cleanly into SVG QR (>100 modules, 0-PII)", () => {
    const tok = issueDemoQrToken({ amountRub: 7777, regionId: "tatarstan" });
    const payload = encodeDemoQrPayload(tok);
    expect(payload).toContain("X5-DEMO-PREVIEW");
    expect(payload).toContain("SERVER_SIG_REQUIRED");
    expect(payload).toContain(`JTI:${tok.jti}`);
    expect(payload).toContain("AMT:7777");
    const svg = renderQrSvg(payload, { sizePx: 96, margin: 2 });
    const rects = (svg.match(/<rect /g) || []).length;
    expect(rects).toBeGreaterThan(100);
  });
});
