import { describe, expect, it, vi } from "vitest";
import openapiCoreRaw from "../docs/openapi-core.yaml?raw";
import openapiFullRaw from "../docs/openapi.yaml?raw";
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import {
  createIsolatedMemoryTransport,
  runOfdIntegrationStand,
} from "../src/core/ofdMockStand";
import { HttpApiClient } from "../src/core/transport";

interface NodeIncomingMsg {
  url?: string;
  method?: string;
  on(event: "data", cb: (chunk: string | Uint8Array) => void): void;
  on(event: "end", cb: () => void): void;
}
interface NodeServerRes {
  writeHead(status: number, headers: Record<string, string>): void;
  end(body: string): void;
}
interface NodeHttpServer {
  listen(port: number, host: string, cb: () => void): void;
  address(): { port: number } | string | null;
  close(cb: () => void): void;
}
interface NodeHttpModule {
  createServer(handler: (req: NodeIncomingMsg, res: NodeServerRes) => void): NodeHttpServer;
}

function extractOpenApiPaths(yamlText: string): string[] {
  const pathsIdx = yamlText.indexOf("\npaths:\n");
  if (pathsIdx < 0) return [];
  const slice = yamlText.slice(pathsIdx + 7);
  const out: string[] = [];
  for (const line of slice.split("\n")) {
    const m = /^  (\/[^\s:]+):\s*$/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

function extractComponentSchemas(yamlText: string): Set<string> {
  const out = new Set<string>();
  const schemasIdx = yamlText.indexOf("  schemas:\n");
  const pathsIdx = yamlText.indexOf("\npaths:\n");
  if (schemasIdx < 0 || pathsIdx < 0) return out;
  for (const line of yamlText.slice(schemasIdx, pathsIdx).split("\n")) {
    const m = /^    ([A-Za-z0-9_]+):\s*$/.exec(line);
    if (m) out.add(m[1]);
  }
  return out;
}

describe("OpenAPI FundCore contract & OFD/X5 mock stand", () => {
  it("docs/openapi-core.yaml выделяет ровно 11 маршрутов FundCore без игровых эндпоинтов и все $ref валидны", () => {
    const corePaths = extractOpenApiPaths(openapiCoreRaw);
    const fullPaths = new Set(extractOpenApiPaths(openapiFullRaw));

    expect(corePaths.length).toBe(11);
    const expectedCore = [
      "/x5/regions",
      "/x5/charity/holiday-basket",
      "/x5/charity/qr-token",
      "/x5/charity/qr-redeem",
      "/x5/event-donate",
      "/x5/charity/suspend",
      "/x5/charity/ledger",
      "/x5/charity/impact/{receiptHash}",
      "/x5/charity/impact/simulate-step",
      "/x5/admin/analytics",
      "/x5/admin/telemetry",
    ];
    expect(corePaths).toEqual(expectedCore);

    const gamingTokens = ["roulette", "wardrobe", "wash", "cook", "apartment", "decor", "mascot", "family"];
    for (const p of corePaths) {
      for (const tok of gamingTokens) {
        expect(p).not.toContain(tok);
      }
      expect(fullPaths.has(p)).toBe(true);
    }

    // Verify all $ref schema targets exist in both YAML contracts
    const coreSchemas = extractComponentSchemas(openapiCoreRaw);
    for (const m of openapiCoreRaw.matchAll(/#\/components\/schemas\/([A-Za-z0-9_]+)/g)) {
      expect(coreSchemas.has(m[1]), `Missing schema ${m[1]} in openapi-core.yaml`).toBe(true);
    }
    const fullSchemas = extractComponentSchemas(openapiFullRaw);
    for (const m of openapiFullRaw.matchAll(/#\/components\/schemas\/([A-Za-z0-9_]+)/g)) {
      expect(fullSchemas.has(m[1]), `Missing schema ${m[1]} in openapi.yaml`).toBe(true);
    }

    expect(openapiCoreRaw).toContain("x-stage-split");
    expect(openapiFullRaw).toContain("docs/openapi-core.yaml");
  });

  it("engine.ts проходит полный сквозной цикл FundCore + ошибки 400/403/404/410 через реальный HTTP", async () => {
    // @ts-expect-error Node built-in module (no @types/node in browser-first project)
    const http = (await import("node:http")) as unknown as NodeHttpModule;
    let state = createInitialRootState();
    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || "/", "http://127.0.0.1");
      const strippedPath = urlObj.pathname.replace(/^\/api\/v\d+(?=\/)/i, "") + urlObj.search;
      let raw = "";
      req.on("data", (c) => {
        raw += typeof c === "string" ? c : new TextDecoder().decode(c);
      });
      req.on("end", () => {
        const body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
        const method = req.method === "POST" ? "POST" : "GET";
        const dispatched = dispatchX5Action(state, method, strippedPath, body);
        state = dispatched.state;
        res.writeHead(dispatched.status, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(dispatched.payload));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    try {
      const httpClient = new HttpApiClient(`http://127.0.0.1:${port}`);
      const report = await runOfdIntegrationStand(httpClient, {
        regionId: "sa",
        amountRub: 5000,
        posTerminalId: "X5-TEST-POS-5555",
        standMode: "http_mock_server",
      });

      expect(report.steps.filter((s) => !s.ok)).toEqual([]);
      expect(report.allPassed).toBe(true);
      expect(report.steps).toHaveLength(5);
      expect(report.qrJti).toMatch(/^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
      expect(report.forgedBlocked403).toBe(true);
      expect(report.replayBlocked410).toBe(true);
      expect(report.receiptHash).toMatch(/^X5D-[A-Z0-9]{4,16}-[A-Z0-9]{2,8}$/);
      expect(report.caseCode).toMatch(/^X5F-[A-Z0-9-]+$/);
      expect(report.finalImpactStatus).toBe("redeemed");
      expect(report.ledgerContainsReceipt).toBe(true);
      expect(report.piiFreeVerified).toBe(true);

      // Remaining FundCore routes: regions, suspend, analytics, telemetry
      const regionsRes = await httpClient.get<Record<string, unknown>>("/x5/regions");
      expect(regionsRes.success).toBe(true);
      const suspendRes = await httpClient.post<Record<string, unknown>>("/x5/charity/suspend", {
        chain: "5ka",
        amountRub: 0,
        remainderRub: 500,
        regionId: "sa",
      });
      expect(suspendRes.success).toBe(true);
      const analyticsRes = await httpClient.get<Record<string, unknown>>("/x5/admin/analytics");
      expect(analyticsRes.success).toBe(true);
      const telemetryRes = await httpClient.post<Record<string, unknown>>("/x5/admin/telemetry", {
        eventType: "qr_redeemed",
        jti: report.qrJti,
        amountRub: 5000,
        regionId: "sa",
      });
      expect(telemetryRes.success).toBe(true);

      // Error contracts: 400, 404, 410 TOKEN_REVOKED
      const badDonate = await httpClient.post<Record<string, unknown>>("/x5/event-donate", {
        amountRub: 500_000,
        chain: "5ka",
      });
      expect(badDonate.success).toBe(false);
      expect(badDonate.data?.httpStatus).toBe(400);

      const missingImpact = await httpClient.get<Record<string, unknown>>(
        "/x5/charity/impact/X5D-AAAAAAAA-99999",
      );
      expect(missingImpact.success).toBe(false);
      expect(missingImpact.data?.httpStatus).toBe(404);

      const badTel = await httpClient.post<Record<string, unknown>>("/x5/admin/telemetry", {
        eventType: "unknown_event_5555",
      });
      expect(badTel.success).toBe(false);
      expect(badTel.data?.httpStatus).toBe(400);

      const tokA = await httpClient.post<Record<string, unknown>>("/x5/charity/qr-token", {
        amountRub: 5000,
        regionId: "sa",
        ttlSeconds: 300,
      });
      const tokB = await httpClient.post<Record<string, unknown>>("/x5/charity/qr-token", {
        amountRub: 5000,
        regionId: "sa",
        ttlSeconds: 300,
        revokePreviousJti: tokA.data?.jti,
      });
      expect(tokB.success).toBe(true);
      const revokedRedeem = await httpClient.post<Record<string, unknown>>("/x5/charity/qr-redeem", {
        jti: tokA.data?.jti,
        signature: tokA.data?.signature,
      });
      expect(revokedRedeem.success).toBe(false);
      expect(revokedRedeem.data?.httpStatus).toBe(410);
      expect(revokedRedeem.data?.code).toBe("TOKEN_REVOKED");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("standalone scripts/mock_ofd_server.mjs соответствует контракту FundCore, блокирует игры (404) и чистит PII/CSV", async () => {
    // @ts-expect-error ESM script without .d.ts
    const { startMockOfdServer } = await import("../scripts/mock_ofd_server.mjs");
    const stand = await startMockOfdServer(0, "127.0.0.1");
    try {
      const httpClient = new HttpApiClient(stand.baseUrl);
      const report = await runOfdIntegrationStand(httpClient, {
        regionId: "sa",
        amountRub: 5000,
        posTerminalId: "X5-TEST-POS-5555",
        standMode: "http_mock_server",
      });
      expect(report.steps.filter((s) => !s.ok)).toEqual([]);
      expect(report.allPassed).toBe(true);
      expect(report.forgedBlocked403).toBe(true);
      expect(report.replayBlocked410).toBe(true);
      expect(report.finalImpactStatus).toBe("redeemed");
      expect(report.ledgerContainsReceipt).toBe(true);

      // Regions, analytics, telemetry, suspend, rounding receiptTotal
      const reg = await httpClient.get<Record<string, unknown>>("/x5/regions");
      expect(reg.success).toBe(true);
      expect(reg.data?.dataset).toBeTruthy();

      const roundingDonate = await httpClient.post<Record<string, unknown>>("/x5/event-donate", {
        receiptTotal: 1423,
        step: 50,
        chain: "5ka",
        regionId: "sa",
        source: "=CMD|'+7 999 <b>123</b>-45-67 ４２７６ ００００ ００００ ００４８ test@example.com",
      });
      expect(roundingDonate.success).toBe(true);
      const ledgerRes = await httpClient.get<Record<string, unknown>>("/x5/charity/ledger");
      const csvStr = String(ledgerRes.data?.csv || "");
      expect(csvStr).not.toContain("+7 999");
      expect(csvStr).not.toContain("123-45-67");
      expect(csvStr).not.toContain("4276");
      expect(csvStr).not.toContain("４２７６");
      expect(csvStr).not.toContain("test@example.com");
      expect(csvStr).not.toContain(",=CMD");
      expect(csvStr).toContain("'=CMD");

      // Validate strict regionId, operationId, EDLP 0.86 & multi-basket parity
      const badRegionTok = await httpClient.post<Record<string, unknown>>("/x5/charity/qr-token", {
        amountRub: 5000,
        regionId: "NONEXISTENT_999",
      });
      expect(badRegionTok.success).toBe(false);
      expect(badRegionTok.data?.httpStatus).toBe(400);

      const badOpDonate = await httpClient.post<Record<string, unknown>>("/x5/event-donate", {
        amountRub: 500,
        chain: "5ka",
        operationId: "bad id with spaces <script>",
      });
      expect(badOpDonate.success).toBe(false);
      expect(badOpDonate.data?.httpStatus).toBe(400);

      const multiMo = await httpClient.post<Record<string, unknown>>("/x5/charity/holiday-basket", {
        regionId: "mo",
        settlement: "city",
        budget: 15_000,
      });
      expect(multiMo.success).toBe(true);
      expect(Number(multiMo.data?.basketCount)).toBeGreaterThanOrEqual(3);

      const badTarget = await httpClient.post<Record<string, unknown>>(
        "/x5/charity/impact/simulate-step",
        { receiptHash: report.receiptHash, targetStatus: "invalid_status" },
      );
      expect(badTarget.success).toBe(false);
      expect(badTarget.data?.httpStatus).toBe(400);

      const badTel = await httpClient.post<Record<string, unknown>>("/x5/admin/telemetry", {
        eventType: "bad_event",
      });
      expect(badTel.success).toBe(false);
      expect(badTel.data?.httpStatus).toBe(400);

      // Stage-2 gaming route must return 404 on FundCore stand
      const gameRoute = await httpClient.post<Record<string, unknown>>("/x5/roulette/spin", {});
      expect(gameRoute.success).toBe(false);
      expect(gameRoute.data?.httpStatus).toBe(404);

      // A-F5: null / array JSON body must return HTTP 400 (never 500)
      for (const rawPayload of ["null", "[]", '"str"', "123"]) {
        const resp = await fetch(`${stand.baseUrl}/api/v1/x5/event-donate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: rawPayload,
        });
        expect(resp.status).toBe(400);
      }

      // A-F5: holiday-basket respects diet filters (noSugar, allergies, household parity for Yakutia)
      const saDiet = await httpClient.post<Record<string, unknown>>("/x5/charity/holiday-basket", {
        regionId: "sa",
        settlement: "city",
        budget: 5000,
        x5CharityDiscount: false,
        diet: {
          household: "family_kids",
          noSugar: true,
          gentleDiet: false,
          noOven: false,
          allergies: ["dairy"],
        },
      });
      expect(saDiet.success).toBe(true);
      const dietItems = (saDiet.data?.items as Array<{ id: string }>) || [];
      expect(dietItems.length).toBeGreaterThan(5);
      expect(dietItems.some((i) => i.id === "sweets")).toBe(false);
      expect(dietItems.some((i) => i.id === "milk" || i.id === "cheese")).toBe(false);

      // A-F5: GET /x5/charity/impact/{hash} returns non-empty categories matching items
      const getImpact = await httpClient.get<Record<string, unknown>>(
        `/x5/charity/impact/${report.receiptHash}`,
      );
      expect(getImpact.success).toBe(true);
      const impactObj = getImpact.data?.impact as { categories?: unknown[]; items?: unknown[] };
      expect(Array.isArray(impactObj?.categories)).toBe(true);
      expect((impactObj?.categories || []).length).toBeGreaterThan(0);
      expect((impactObj?.items || []).length).toBeGreaterThan(0);

      // A-F3: budget=0 clamps to 100 (not 5000) and non-numeric budget returns 400
      const zeroBudget = await httpClient.post<Record<string, unknown>>("/x5/charity/holiday-basket", {
        regionId: "mo",
        budget: 0,
      });
      expect(zeroBudget.success).toBe(true);
      expect(zeroBudget.data?.budget).toBe(100);

      const badBudget = await httpClient.post<Record<string, unknown>>("/x5/charity/holiday-basket", {
        regionId: "mo",
        budget: "abc",
      });
      expect(badBudget.success).toBe(false);
      expect(badBudget.data?.httpStatus).toBe(400);
    } finally {
      await stand.close();
    }
  });

  it("браузерный in-process стенд изолирован: 0 вызовов fetch и 0 открытий BroadcastChannel", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const origBC = (globalThis as Record<string, unknown>).BroadcastChannel;
    const bcCalls: string[] = [];
    (globalThis as Record<string, unknown>).BroadcastChannel = class MockBC {
      constructor(name: string) {
        bcCalls.push(name);
      }
      postMessage() {}
      close() {}
    };
    try {
      const report = await runOfdIntegrationStand(createIsolatedMemoryTransport(), {
        regionId: "chu",
        amountRub: 5000,
      });
      expect(report.steps.filter((s) => !s.ok)).toEqual([]);
      expect(report.allPassed).toBe(true);
      expect(report.standMode).toBe("in_process_mock");
      expect(report.finalImpactStatus).toBe("redeemed");
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(bcCalls).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
      if (origBC === undefined) {
        delete (globalThis as Record<string, unknown>).BroadcastChannel;
      } else {
        (globalThis as Record<string, unknown>).BroadcastChannel = origBC;
      }
    }
  });
});
