import { describe, expect, it, vi } from "vitest";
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
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import { HttpApiClient, LocalBrowserStoreClient } from "../src/core/transport";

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

  it("handles OpenAPI POST /x5/charity/qr-token and POST /x5/charity/qr-redeem in engine.ts (200, 403 forged, 410 replay & revoked)", () => {
    const now = Date.UTC(2026, 11, 6, 15, 0, 0);
    let st = createInitialRootState(now);

    const badAmt = dispatchX5Action(st, "POST", "/x5/charity/qr-token", { amountRub: 0, regionId: "mow" }, now);
    expect(badAmt.status).toBe(400);

    const issued1 = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-token",
      { amountRub: 5000, regionId: "sa", ttlSeconds: 60 },
      now,
    );
    expect(issued1.status).toBe(200);
    st = issued1.state;
    const jti1 = String(issued1.payload.data?.jti || "");
    const sig1 = String(issued1.payload.data?.signature || "");
    expect(jti1).toMatch(/^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(sig1.length).toBeGreaterThan(6);

    // Reissue revokes jti1
    const issued2 = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-token",
      { amountRub: 5000, regionId: "sa", ttlSeconds: 60, revokePreviousJti: jti1 },
      now + 1000,
    );
    expect(issued2.status).toBe(200);
    expect(issued2.payload.data?.revokedPreviousJti).toBe(jti1);
    st = issued2.state;
    const jti2 = String(issued2.payload.data?.jti || "");
    const sig2 = String(issued2.payload.data?.signature || "");

    // Forged signature -> 403
    const forged = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-redeem",
      { jti: jti2, signature: "FORGED_SIG", posTerminalId: "DEMO-POS-5555" },
      now + 2000,
    );
    expect(forged.status).toBe(403);

    // Revoked token -> 410
    const revokedRes = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-redeem",
      { jti: jti1, signature: sig1, posTerminalId: "DEMO-POS-5555" },
      now + 2000,
    );
    expect(revokedRes.status).toBe(410);
    st = revokedRes.state;

    // First valid redeem -> 200
    const redeemOk = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-redeem",
      { jti: jti2, signature: sig2, posTerminalId: "DEMO-POS-5555" },
      now + 3000,
    );
    expect(redeemOk.status).toBe(200);
    st = redeemOk.state;

    // Second replay redeem -> 410
    const replay = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-redeem",
      { jti: jti2, signature: sig2, posTerminalId: "DEMO-POS-5555" },
      now + 4000,
    );
    expect(replay.status).toBe(410);

    // Expired token -> 410
    const issuedExp = dispatchX5Action(
      st,
      "POST",
      "/x5/charity/qr-token",
      { amountRub: 3000, regionId: "mo", ttlSeconds: 60 },
      now + 5000,
    );
    expect(issuedExp.status).toBe(200);
    const expRes = dispatchX5Action(
      issuedExp.state,
      "POST",
      "/x5/charity/qr-redeem",
      {
        jti: String(issuedExp.payload.data?.jti || ""),
        signature: String(issuedExp.payload.data?.signature || ""),
        posTerminalId: "DEMO-POS-5555",
      },
      now + 66_000,
    );
    expect(expRes.status).toBe(410);
  });

  it("persists POST /x5/charity/qr-token and POST /x5/charity/qr-redeem across LocalBrowserStoreClient instances (200, 400, 403, 410)", async () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };
    const clientA = new LocalBrowserStoreClient(storage);

    const invalidAmt = await clientA.post<{ status?: number }>("/x5/charity/qr-token", {
      amountRub: 0,
      regionId: "mow",
    });
    expect(invalidAmt.success).toBe(false);
    expect(invalidAmt.data?.status).toBe(400);

    const issue1 = await clientA.post<{ jti: string; signature: string }>("/x5/charity/qr-token", {
      amountRub: 5000,
      regionId: "sa",
      ttlSeconds: 300,
    });
    expect(issue1.success).toBe(true);
    const jti1 = issue1.data!.jti;
    const sig1 = issue1.data!.signature;

    const issue2 = await clientA.post<{ jti: string; signature: string; revokedPreviousJti: string | null }>(
      "/x5/charity/qr-token",
      {
        amountRub: 5000,
        regionId: "sa",
        ttlSeconds: 300,
        revokePreviousJti: jti1,
      },
    );
    expect(issue2.success).toBe(true);
    expect(issue2.data?.revokedPreviousJti).toBe(jti1);
    const jti2 = issue2.data!.jti;
    const sig2 = issue2.data!.signature;

    // Simulate reload with a fresh LocalBrowserStoreClient bound to the same storage
    const clientB = new LocalBrowserStoreClient(storage);

    const forged = await clientB.post<{ status?: number }>("/x5/charity/qr-redeem", {
      jti: jti2,
      signature: "BAD_SIG",
      posTerminalId: "DEMO-POS-5555",
    });
    expect(forged.success).toBe(false);
    expect(forged.data?.status).toBe(403);

    const revoked = await clientB.post<{ status?: number; code?: string }>("/x5/charity/qr-redeem", {
      jti: jti1,
      signature: sig1,
      posTerminalId: "DEMO-POS-5555",
    });
    expect(revoked.success).toBe(false);
    expect(revoked.data?.status).toBe(410);
    expect(revoked.data?.code).toBe("TOKEN_REVOKED");

    const redeemed = await clientB.post<{ redeemed: boolean; jti: string }>("/x5/charity/qr-redeem", {
      jti: jti2,
      signature: sig2,
      posTerminalId: "DEMO-POS-5555",
    });
    expect(redeemed.success).toBe(true);
    expect(redeemed.data?.redeemed).toBe(true);
    expect(redeemed.data?.jti).toBe(jti2);

    const replay = await clientB.post<{ status?: number; code?: string }>("/x5/charity/qr-redeem", {
      jti: jti2,
      signature: sig2,
      posTerminalId: "DEMO-POS-5555",
    });
    expect(replay.success).toBe(false);
    expect(replay.data?.status).toBe(410);
    expect(replay.data?.code).toBe("TOKEN_ALREADY_USED");

    // Expired token via LocalBrowserStoreClient (410 / TOKEN_EXPIRED)
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.UTC(2026, 11, 6, 18, 0, 0));
      const issueExp = await clientB.post<{ jti: string; signature: string }>("/x5/charity/qr-token", {
        amountRub: 2500,
        regionId: "mo",
        ttlSeconds: 60,
      });
      expect(issueExp.success).toBe(true);
      vi.advanceTimersByTime(61_000);
      const expiredRes = await clientB.post<{ status?: number; code?: string }>("/x5/charity/qr-redeem", {
        jti: issueExp.data!.jti,
        signature: issueExp.data!.signature,
        posTerminalId: "DEMO-POS-5555",
      });
      expect(expiredRes.success).toBe(false);
      expect(expiredRes.data?.status).toBe(410);
      expect(expiredRes.data?.code).toBe("TOKEN_EXPIRED");
    } finally {
      vi.useRealTimers();
    }
  });

  it("HttpApiClient avoids double /api/v1, preserves 410 JSON error codes, and sends X5IdOAuth headers", async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(input),
        headers: (init?.headers as Record<string, string>) || {},
      });
      if (String(input).endsWith("/x5/charity/qr-redeem")) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "Токен уже погашен",
            data: { status: 410, code: "TOKEN_ALREADY_USED", jti: "X5Q-1111-2222-3333" },
          }),
          { status: 410, statusText: "Gone", headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { ok: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", mockFetch);
    try {
      const client = new HttpApiClient("https://api.x5-dobro.example/api/v1", {
        getAuthHeaders: () => ({ Authorization: "Bearer demo-x5id-token" }),
      });

      const okRes = await client.get<{ ok: boolean }>("/x5/state");
      expect(okRes.success).toBe(true);
      expect(calls[0].url).toBe("https://api.x5-dobro.example/api/v1/x5/state");
      expect(calls[0].headers.Authorization).toBe("Bearer demo-x5id-token");

      const goneRes = await client.post<{ status?: number; code?: string }>("/x5/charity/qr-redeem", {
        jti: "X5Q-1111-2222-3333",
      });
      expect(goneRes.success).toBe(false);
      expect(goneRes.error).toBe("Токен уже погашен");
      expect(goneRes.data?.status).toBe(410);
      expect(goneRes.data?.code).toBe("TOKEN_ALREADY_USED");
      expect(calls[1].url).toBe("https://api.x5-dobro.example/api/v1/x5/charity/qr-redeem");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
