#!/usr/bin/env node
/**
 * Локальный тестовый стенд ОФД / X5 API (FundCore, docs/openapi-core.yaml).
 * Нулевые внешние зависимости (stdlib Node.js http + crypto + fs).
 *
 * Запуск:
 *   npm run mock:ofd
 *   VITE_X5_API_BASE=http://127.0.0.1:8787 npm run dev
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  escapeCsvCell,
  formatCsvNumber,
  isValidOperationId,
  isValidReceiptHash,
  sanitizeRegionId,
  stripPiiFromText,
} from "../src/core/sanitizeCore.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const REGIONS_DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/regions.json"), "utf8"),
);

const ALLOWED_CHAINS = new Set(["5ka", "perekrestok", "chizhik"]);
const ALLOWED_HOUSEHOLDS = new Set(["couple", "family_kids", "elderly"]);
const ALLOWED_STEPS = new Set([1, 10, 50, 100]);
const ALLOWED_TELEMETRY = new Set([
  "basket_built",
  "checklist_toggle",
  "memo_printed",
  "qr_issued",
  "qr_redeemed",
  "qr_revoked",
  "qr_blocked_410",
]);
const REGION_IDS = new Set(REGIONS_DATA.regions.map((r) => r.id));
const FOOD_SET_UNIT_RUB = 300;
const EDLP_FACTOR = 0.86;
const MAX_MAP_ENTRIES = 60;
const STATUS_LABELS = {
  pooled: "В пуле сбора",
  issued: "Сертификат выдан семье",
  redeemed: "Погашен на кассе (тестовый стенд ОФД)",
};

function trimMap(map, limit = MAX_MAP_ENTRIES) {
  while (map.size > limit) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
}

function makeX5dHash(seed) {
  const digest = crypto.createHash("sha256").update(seed).digest("hex").toUpperCase();
  return `X5D-${digest.slice(0, 8)}-${digest.slice(8, 13)}`;
}

function makeJti() {
  const hex = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `X5Q-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function signQr(jti, amountRub, regionId, expiresAtMs) {
  const mac = crypto
    .createHash("sha256")
    .update(`TEST_STAND_5555:${jti}:${amountRub}:${regionId}:${expiresAtMs}`)
    .digest("hex")
    .toUpperCase()
    .slice(0, 12);
  return `MOCK_OFD_HMAC_${mac}`;
}

const PRIORITY_ORDER = {
  elderly: [
    "turkey_fillet", "chicken", "buckwheat", "potato", "bread", "milk", "cottage_cheese",
    "apples", "tangerines", "carrot", "eggs", "cheese", "tea", "zephyr_nosugar",
    "sour_cream", "sunflower_oil", "beetroot", "onion",
  ],
  family_kids: [
    "chicken", "potato", "buckwheat", "baked_fish", "bread", "eggs", "milk", "cottage_cheese",
    "tangerines", "apples", "carrot", "peas", "sour_cream", "sausage", "cheese", "sweets",
    "zephyr_nosugar", "tea", "juice", "sunflower_oil", "pickles", "beetroot", "onion",
    "herring", "turkey_fillet",
  ],
  couple: [
    "turkey_fillet", "chicken", "potato", "buckwheat", "bread", "eggs", "baked_fish", "milk",
    "carrot", "apples", "tangerines", "peas", "cottage_cheese", "sour_cream", "cheese",
    "sausage", "herring", "beetroot", "tea", "sweets", "zephyr_nosugar", "sunflower_oil",
  ],
};

function computeSimpleBasket(
  regionId,
  settlementKey,
  budget,
  x5CharityDiscount,
  excludedIds = [],
  diet = null,
) {
  const region =
    REGIONS_DATA.regions.find((r) => r.id === regionId) || REGIONS_DATA.regions[0];
  const settlementObj =
    REGIONS_DATA.settlementMultipliers &&
    Object.prototype.hasOwnProperty.call(REGIONS_DATA.settlementMultipliers, settlementKey)
      ? REGIONS_DATA.settlementMultipliers[settlementKey]
      : REGIONS_DATA.settlementMultipliers?.city || { label: "Город", factor: 1 };
  const factor = Number(settlementObj.factor) || 1;
  const hasX5 = Array.isArray(region.chains) && region.chains.length > 0;
  const applyDiscount = Boolean(x5CharityDiscount && hasX5);
  const excluded = new Set(Array.isArray(excludedIds) ? excludedIds.map(String) : []);
  const dietObj = diet && typeof diet === "object" && !Array.isArray(diet) ? diet : {};
  const household = ALLOWED_HOUSEHOLDS.has(dietObj.household) ? dietObj.household : "couple";
  const noSugar = Boolean(dietObj.noSugar);
  const gentleDiet = Boolean(dietObj.gentleDiet);
  const noOven = Boolean(dietObj.noOven);
  const excludedAllergies = new Set(
    Array.isArray(dietObj.allergies) ? dietObj.allergies.map(String) : [],
  );

  const eligible = REGIONS_DATA.products.filter((product) => {
    if (excluded.has(product.id)) return false;
    const tags = Array.isArray(product.tags) ? product.tags : [];
    const allergens = Array.isArray(product.allergens) ? product.allergens : [];
    if (noOven && product.requiresOven) return false;
    if (noSugar && !tags.includes("no_sugar_ok")) return false;
    if ((gentleDiet || household === "elderly") && !tags.includes("elderly_ok")) return false;
    if (excludedAllergies.size > 0 && allergens.some((a) => excludedAllergies.has(a))) return false;
    return true;
  });

  const order = PRIORITY_ORDER[household] || PRIORITY_ORDER.couple;
  const rankMap = new Map(order.map((id, idx) => [id, idx]));
  const sorted = [...eligible].sort((a, b) => (rankMap.get(a.id) ?? 999) - (rankMap.get(b.id) ?? 999));

  const items = [];
  let totalFinal = 0;
  let totalReg = 0;
  let totalEdlp = 0;
  for (const product of sorted) {
    const direct = region.prices?.[product.id];
    const baseReg =
      typeof direct === "number" && direct > 0 ? direct : product.basePrice * region.priceIndex;
    const regPrice = Math.round(baseReg * factor);
    const discountedPrice = applyDiscount ? Math.round(regPrice * 0.95) : regPrice;
    const edlpPrice = Math.round(regPrice * EDLP_FACTOR);
    if (totalFinal + discountedPrice <= budget) {
      totalFinal += discountedPrice;
      totalReg += regPrice;
      totalEdlp += edlpPrice;
      items.push({
        id: product.id,
        name: product.name,
        unit: product.unit,
        department: product.department,
        qty: 1,
        regPrice,
        edlpPrice,
        discountedPrice,
      });
    }
  }
  if (budget >= 4000 && household === "family_kids") {
    const boostIds = ["buckwheat", "potato", "bread", "milk", "apples", "tangerines", "cottage_cheese"];
    for (const id of boostIds) {
      const target = items.find((it) => it.id === id);
      if (target && totalFinal + target.discountedPrice <= budget) {
        target.qty += 1;
        totalFinal += target.discountedPrice;
        totalReg += target.regPrice;
        totalEdlp += target.edlpPrice;
      }
    }
  }
  const basketCount = totalFinal > 0 ? Math.max(1, Math.floor(budget / totalFinal)) : 0;
  const multiFinal = basketCount > 1 ? totalFinal * basketCount : totalFinal;
  const multiReg = basketCount > 1 ? totalReg * basketCount : totalReg;
  const multiEdlp = basketCount > 1 ? totalEdlp * basketCount : totalEdlp;
  return {
    region: { id: region.id, name: region.name, chains: region.chains },
    settlement: settlementObj,
    budget,
    x5CharityDiscount: applyDiscount,
    totalRegRub: multiReg,
    totalEdlpRub: multiEdlp,
    totalFinalRub: multiFinal,
    basketCount,
    remaining: Math.max(0, budget - multiFinal),
    items,
  };
}

function buildCategoriesFromItems(items) {
  const byDept = new Map();
  let sum = 0;
  for (const it of items) {
    const lineRub = (it.discountedPrice || it.regPrice || 0) * (it.qty || 1);
    sum += lineRub;
    const cur = byDept.get(it.department) || { department: it.department, totalRub: 0, itemsCount: 0 };
    cur.totalRub += lineRub;
    cur.itemsCount += 1;
    byDept.set(it.department, cur);
  }
  return [...byDept.values()]
    .sort((a, b) => b.totalRub - a.totalRub)
    .map((c) => ({
      ...c,
      sharePct: sum > 0 ? Math.round((c.totalRub / sum) * 100) : 0,
    }));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > 512 * 1024) {
        tooLarge = true;
        reject(new Error("Body too large"));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (tooLarge) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("JSON body must be an object"));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", (err) => {
      if (!tooLarge) reject(err);
    });
  });
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "X-X5-Stand": "mock-ofd-5555",
  });
  res.end(JSON.stringify(payload));
}

export function createMockOfdHandler() {
  const qrTokens = new Map();
  const ledger = [];
  const impactStatuses = new Map();
  const seenOpIds = new Map();
  const telemetry = {
    basketBuilt: 0,
    checklistToggle: 0,
    memoPrinted: 0,
    qrIssued: 0,
    qrRedeemed: 0,
    qrRevoked: 0,
    qrBlocked410: 0,
  };
  let totalDonatedRub = 0;

  async function dispatch(req, res) {
    if (req.method === "OPTIONS") {
      sendJson(res, 200, { success: true, data: {} });
      return;
    }

    const urlObj = new URL(req.url || "/", "http://127.0.0.1");
    const rawPath = urlObj.pathname;
    const pathname = rawPath.replace(/^\/api\/v\d+(?=\/)/i, "");

    if (req.method === "GET" && (pathname === "/health" || rawPath === "/health")) {
      sendJson(res, 200, {
        success: true,
        data: {
          stand: "mock-ofd-5555",
          contract: "docs/openapi-core.yaml",
          piiMode: "0-PII",
        },
      });
      return;
    }

    let body = {};
    if (req.method === "POST") {
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          success: false,
          error: err instanceof Error ? err.message : "Bad JSON",
          data: { status: 400 },
        });
        return;
      }
    }

    if (req.method === "GET" && pathname === "/x5/regions") {
      sendJson(res, 200, {
        success: true,
        data: { dataset: REGIONS_DATA },
      });
      return;
    }

    if (req.method === "POST" && pathname === "/x5/charity/holiday-basket") {
      const regionId = sanitizeRegionId(body.regionId) || "mow";
      const settlementKey = typeof body.settlement === "string" ? body.settlement : "city";
      const rawBudget =
        body.budget === undefined || body.budget === null ? 5000 : Number(body.budget);
      if (!Number.isFinite(rawBudget)) {
        sendJson(res, 400, {
          success: false,
          error: "Invalid budget: must be a finite number",
          data: { status: 400 },
        });
        return;
      }
      const budget = Math.max(100, Math.min(500_000, Math.round(rawBudget)));
      const profileKey = typeof body.familyProfile === "string" ? body.familyProfile : "all";
      const rawDiet = body.diet && typeof body.diet === "object" && !Array.isArray(body.diet) ? body.diet : {};
      const derivedDiet = {
        household:
          rawDiet.household ??
          (profileKey === "elderly" ? "elderly" : profileKey === "kids" ? "family_kids" : "couple"),
        noSugar: rawDiet.noSugar ?? profileKey === "no_sugar",
        gentleDiet: rawDiet.gentleDiet ?? profileKey === "elderly",
        noOven: rawDiet.noOven ?? profileKey === "elderly",
        allergies: Array.isArray(rawDiet.allergies) ? rawDiet.allergies : [],
      };
      const basket = computeSimpleBasket(
        regionId,
        settlementKey,
        budget,
        Boolean(body.x5CharityDiscount),
        body.excludedIds,
        derivedDiet,
      );
      sendJson(res, 200, { success: true, data: { ...basket } });
      return;
    }

    if (req.method === "POST" && pathname === "/x5/charity/qr-token") {
      const amountRub = Number(body.amountRub);
      const ttlSeconds = body.ttlSeconds === undefined ? 28800 : Number(body.ttlSeconds);
      const regionId = sanitizeRegionId(body.regionId);
      if (!Number.isInteger(amountRub) || amountRub < 1 || amountRub > 500_000) {
        sendJson(res, 400, {
          success: false,
          error: "Invalid amountRub: must be integer 1..500000",
          data: { status: 400 },
        });
        return;
      }
      if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 86400) {
        sendJson(res, 400, {
          success: false,
          error: "Invalid ttlSeconds: must be 60..86400",
          data: { status: 400 },
        });
        return;
      }
      if (!regionId || !REGION_IDS.has(regionId)) {
        sendJson(res, 400, {
          success: false,
          error: "Valid Rosstat regionId (85 RF subjects) is required",
          data: { status: 400 },
        });
        return;
      }
      const prevJti = typeof body.revokePreviousJti === "string" ? body.revokePreviousJti.trim() : "";
      let revokedPreviousJti;
      if (prevJti && qrTokens.get(prevJti)?.status === "active") {
        qrTokens.get(prevJti).status = "revoked";
        revokedPreviousJti = prevJti;
        telemetry.qrRevoked += 1;
      }

      const nowMs = Date.now();
      const expiresAtMs = nowMs + ttlSeconds * 1000;
      const jti = makeJti();
      const signature = signQr(jti, amountRub, regionId, expiresAtMs);
      const record = {
        jti,
        amountRub,
        regionId,
        issuedAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
        issuedAtMs: nowMs,
        expiresAtMs,
        ttlSeconds,
        singleUse: true,
        status: "active",
        signature,
        qrPayload: `X5DOBRO:1:${jti}:${amountRub}:${regionId}:${signature}`,
        ...(revokedPreviousJti ? { revokedPreviousJti } : {}),
      };
      qrTokens.set(jti, record);
      trimMap(qrTokens);
      telemetry.qrIssued += 1;
      sendJson(res, 200, { success: true, data: record });
      return;
    }

    if (req.method === "POST" && pathname === "/x5/charity/qr-redeem") {
      const jti = typeof body.jti === "string" ? body.jti.trim() : "";
      const signature = typeof body.signature === "string" ? body.signature.trim() : "";
      const stored = qrTokens.get(jti);
      if (!jti || !signature || !stored || stored.signature !== signature) {
        sendJson(res, 403, {
          success: false,
          error: "Invalid cryptographic signature (forged or tampered QR)",
          data: { status: 403, code: "INVALID_SIGNATURE" },
        });
        return;
      }
      if (stored.status === "redeemed") {
        telemetry.qrBlocked410 += 1;
        sendJson(res, 410, {
          success: false,
          error: "QR token already redeemed",
          data: { status: 410, httpStatus: 410, code: "TOKEN_ALREADY_USED", jti },
        });
        return;
      }
      if (stored.status === "revoked") {
        telemetry.qrBlocked410 += 1;
        sendJson(res, 410, {
          success: false,
          error: "QR token revoked on reissue",
          data: { status: 410, httpStatus: 410, code: "TOKEN_REVOKED", jti },
        });
        return;
      }
      if (Date.now() > stored.expiresAtMs) {
        stored.status = "expired";
        telemetry.qrBlocked410 += 1;
        sendJson(res, 410, {
          success: false,
          error: "QR token expired",
          data: { status: 410, httpStatus: 410, code: "TOKEN_EXPIRED", jti },
        });
        return;
      }
      stored.status = "redeemed";
      telemetry.qrRedeemed += 1;
      sendJson(res, 200, {
        success: true,
        data: {
          redeemed: true,
          code: "REDEEMED",
          jti: stored.jti,
          amountRub: stored.amountRub,
          regionId: stored.regionId,
          redeemedAtIso: new Date().toISOString(),
          message: "Погашено на тестовом стенде ОФД (5555)",
        },
      });
      return;
    }

    if (req.method === "POST" && (pathname === "/x5/event-donate" || pathname === "/x5/charity/suspend")) {
      const chain = typeof body.chain === "string" ? body.chain : "5ka";
      let amountRub = 0;
      if (pathname === "/x5/event-donate" && body.receiptTotal !== undefined && body.receiptTotal !== null) {
        const receiptTotal = Number(body.receiptTotal);
        if (!Number.isFinite(receiptTotal) || receiptTotal <= 0 || receiptTotal > 1_000_000) {
          sendJson(res, 400, { success: false, error: "Invalid receiptTotal", data: { status: 400 } });
          return;
        }
        const step = ALLOWED_STEPS.has(Number(body.step)) ? Number(body.step) : 10;
        const remainder = Math.ceil(receiptTotal / step) * step - receiptTotal;
        amountRub = Math.max(1, Math.round(remainder || step));
      } else if (pathname === "/x5/charity/suspend") {
        const base = Number(body.amountRub ?? 0);
        const rem = Number(body.remainderRub ?? 0);
        if (!Number.isFinite(base) || !Number.isFinite(rem) || base < 0 || rem < 0) {
          sendJson(res, 400, { success: false, error: "Invalid suspend amount", data: { status: 400 } });
          return;
        }
        amountRub = Math.round(base + rem);
      } else {
        amountRub = Math.round(Number(body.amountRub) || 0);
      }

      if (amountRub < 1 || amountRub > 100_000 || !ALLOWED_CHAINS.has(chain)) {
        sendJson(res, 400, {
          success: false,
          error: "Invalid amountRub (1..100000) or unsupported chain",
          data: { status: 400 },
        });
        return;
      }
      const rawOpId = body.operationId;
      let opId = "";
      if (rawOpId !== undefined && rawOpId !== null) {
        if (typeof rawOpId !== "string") {
          sendJson(res, 400, {
            success: false,
            error: "Invalid operationId format (allowed: [A-Za-z0-9_.:-], max 128 chars)",
            data: { status: 400 },
          });
          return;
        }
        const trimmedOp = rawOpId.trim();
        if (trimmedOp.length > 0) {
          if (!isValidOperationId(trimmedOp)) {
            sendJson(res, 400, {
              success: false,
              error: "Invalid operationId format (allowed: [A-Za-z0-9_.:-], max 128 chars)",
              data: { status: 400 },
            });
            return;
          }
          opId = trimmedOp;
        }
      }
      if (opId && seenOpIds.has(opId)) {
        const prev = seenOpIds.get(opId);
        if (prev.amountRub !== amountRub || prev.pathname !== pathname) {
          sendJson(res, 400, {
            success: false,
            error: "Conflicting operationId",
            data: { status: 400 },
          });
          return;
        }
        sendJson(res, 200, {
          success: true,
          data: {
            idempotentReplay: true,
            receiptHash: prev.entry.receiptHash,
            ledgerEntry: prev.entry,
          },
        });
        return;
      }

      const regionId = sanitizeRegionId(body.regionId) || "mow";
      const region =
        REGIONS_DATA.regions.find((r) => r.id === regionId) || REGIONS_DATA.regions[0];
      const household = ALLOWED_HOUSEHOLDS.has(body.dietHousehold)
        ? body.dietHousehold
        : "family_kids";
      const receiptHash = makeX5dHash(
        `${Date.now()}|${chain}|${amountRub}|${region.id}|${opId || Math.random()}`,
      );
      const entry = {
        receiptHash,
        date: new Date().toISOString(),
        chain,
        source: stripPiiFromText(body.source).slice(0, 120) || "Тестовый стенд ОФД (5555)",
        amountRub,
        basketsEq: Math.floor(amountRub / FOOD_SET_UNIT_RUB),
        cityName: region.name,
        regionId: region.id,
        household,
      };
      ledger.unshift(entry);
      if (ledger.length > MAX_MAP_ENTRIES) ledger.length = MAX_MAP_ENTRIES;
      impactStatuses.set(receiptHash, amountRub >= 5000 ? "issued" : "pooled");
      trimMap(impactStatuses);
      totalDonatedRub += amountRub;
      if (opId) {
        seenOpIds.set(opId, { amountRub, pathname, entry });
        trimMap(seenOpIds, 200);
      }
      sendJson(res, 200, {
        success: true,
        data: {
          amountRub,
          receiptHash,
          ledgerEntry: entry,
          idempotentReplay: false,
        },
      });
      return;
    }

    if (req.method === "GET" && pathname === "/x5/charity/ledger") {
      const chainRu = { "5ka": "Пятёрочка", perekrestok: "Перекрёсток", chizhik: "Чижик" };
      const header = "Код квитанции (0-PII);Дата (МСК);Сеть;Источник;Сумма (₽);Наборов (300 ₽);Город";
      const rows = ledger.map((e) =>
        [
          escapeCsvCell(e.receiptHash),
          escapeCsvCell(e.date),
          escapeCsvCell(chainRu[e.chain] || e.chain),
          escapeCsvCell(e.source),
          formatCsvNumber(e.amountRub),
          formatCsvNumber(e.basketsEq),
          escapeCsvCell(e.cityName),
        ].join(";"),
      );
      const totalBaskets = ledger.reduce((s, e) => s + e.basketsEq, 0);
      const totalRow = [
        "ИТОГО",
        escapeCsvCell(`Записей (стенд ОФД 5555): ${ledger.length}`),
        "—",
        "Общий итог стенда (0-PII)",
        formatCsvNumber(totalDonatedRub),
        formatCsvNumber(totalBaskets),
        "—",
      ].join(";");
      const csv = `\uFEFF${[header, ...rows, totalRow].join("\r\n")}\r\n`;
      sendJson(res, 200, {
        success: true,
        data: {
          ledger,
          totalDonatedRub,
          basketsDonated: ledger.reduce((s, e) => s + e.basketsEq, 0),
          csv,
          json: JSON.stringify({
            schema: "x5-vyruchaem-public-ledger-v1",
            stand: "mock-ofd-5555",
            ledgerScope: "last60",
            totalEntries: ledger.length,
            totalDonatedRub,
            entries: ledger,
          }),
        },
      });
      return;
    }

    if (req.method === "POST" && pathname === "/x5/charity/impact/simulate-step") {
      const hash = String(body.receiptHash || "").trim().toUpperCase();
      if (!isValidReceiptHash(hash)) {
        sendJson(res, 400, { success: false, error: "Invalid receiptHash", data: { status: 400 } });
        return;
      }
      const entry = ledger.find((e) => e.receiptHash === hash);
      if (!entry) {
        sendJson(res, 404, { success: false, error: "Receipt not found", data: { status: 404 } });
        return;
      }
      const rawTarget = typeof body.targetStatus === "string" ? body.targetStatus.trim() : "";
      let next;
      if (rawTarget === "pooled" || rawTarget === "issued" || rawTarget === "redeemed") {
        next = rawTarget;
      } else if (rawTarget) {
        sendJson(res, 400, {
          success: false,
          error: "Invalid targetStatus (must be pooled, issued, or redeemed)",
          data: { status: 400 },
        });
        return;
      } else {
        next = impactStatuses.get(hash) === "pooled" ? "issued" : "redeemed";
      }
      impactStatuses.set(hash, next);
      const basket = computeSimpleBasket(
        entry.regionId || "mow",
        "city",
        Math.max(500, entry.amountRub),
        false,
        [],
        { household: entry.household || "family_kids" },
      );
      const impact = {
        receiptHash: hash,
        caseCode: `X5F-${hash.slice(4, 12)}`,
        status: next,
        statusLabel: STATUS_LABELS[next],
        recipientLabel: "Семья с детьми (k-анонимная группа, тестовый стенд 5555)",
        locationLabel: entry.cityName,
        regionId: entry.regionId,
        isPooledContribution: entry.amountRub < 5000,
        poolSharePct: Math.min(100, Math.round((entry.amountRub / 5000) * 100)),
        basketBudgetRub: entry.amountRub,
        isDemoModel: true,
        amountRub: entry.amountRub,
        chain: entry.chain,
        date: entry.date,
        source: entry.source,
        categories: buildCategoriesFromItems(basket.items),
        items: basket.items,
      };
      sendJson(res, 200, { success: true, data: { receiptHash: hash, impactStatus: next, impact } });
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/x5/charity/impact/")) {
      const hash = pathname.slice("/x5/charity/impact/".length).trim().toUpperCase();
      if (!isValidReceiptHash(hash)) {
        sendJson(res, 400, { success: false, error: "Invalid receiptHash", data: { status: 400 } });
        return;
      }
      const entry = ledger.find((e) => e.receiptHash === hash);
      if (!entry) {
        sendJson(res, 404, { success: false, error: "Receipt not found", data: { status: 404 } });
        return;
      }
      const status = impactStatuses.get(hash) || "pooled";
      const basket = computeSimpleBasket(
        entry.regionId || "mow",
        "city",
        Math.max(500, entry.amountRub),
        false,
        [],
        { household: entry.household || "family_kids" },
      );
      sendJson(res, 200, {
        success: true,
        data: {
          impact: {
            receiptHash: hash,
            caseCode: `X5F-${hash.slice(4, 12)}`,
            status,
            statusLabel: STATUS_LABELS[status],
            recipientLabel: "Семья с детьми (k-анонимная группа, тестовый стенд 5555)",
            locationLabel: entry.cityName,
            regionId: entry.regionId,
            isPooledContribution: entry.amountRub < 5000,
            poolSharePct: Math.min(100, Math.round((entry.amountRub / 5000) * 100)),
            basketBudgetRub: entry.amountRub,
            isDemoModel: true,
            amountRub: entry.amountRub,
            chain: entry.chain,
            date: entry.date,
            source: entry.source,
            categories: buildCategoriesFromItems(basket.items),
            items: basket.items,
          },
        },
      });
      return;
    }

    if (req.method === "GET" && pathname === "/x5/admin/analytics") {
      sendJson(res, 200, {
        success: true,
        data: {
          analytics: {
            mode: "live",
            isSimulation: true,
            sourceLabel: "ТЕСТОВЫЙ СТЕНД ОФД (5555)",
            generatedAtIso: new Date().toISOString(),
            medianTableCostRub: 4859,
            userDonatedRub: totalDonatedRub,
            totalDonatedRub,
            familiesClosedReal: Number((totalDonatedRub / 4859).toFixed(2)),
            chains: [],
            channels: [],
            funnel: [],
            dailyTrend: [],
            ledger,
            antifraud: telemetry,
          },
        },
      });
      return;
    }

    if (req.method === "POST" && pathname === "/x5/admin/telemetry") {
      const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
      if (!ALLOWED_TELEMETRY.has(eventType)) {
        sendJson(res, 400, {
          success: false,
          error: `Unknown telemetry eventType: ${eventType}`,
          data: { status: 400 },
        });
        return;
      }
      if (eventType === "basket_built") telemetry.basketBuilt += 1;
      if (eventType === "checklist_toggle") telemetry.checklistToggle += 1;
      if (eventType === "memo_printed") telemetry.memoPrinted += 1;
      if (eventType === "qr_issued") telemetry.qrIssued += 1;
      if (eventType === "qr_redeemed") telemetry.qrRedeemed += 1;
      if (eventType === "qr_revoked") telemetry.qrRevoked += 1;
      if (eventType === "qr_blocked_410") telemetry.qrBlocked410 += 1;
      sendJson(res, 200, { success: true, data: { recorded: eventType, telemetry } });
      return;
    }

    sendJson(res, 404, {
      success: false,
      error: `Route not in FundCore OpenAPI: ${req.method} ${pathname}`,
      data: { status: 404 },
    });
  }

  return async function handleRequest(req, res) {
    try {
      await dispatch(req, res);
    } catch (err) {
      sendJson(res, 500, {
        success: false,
        error: err instanceof Error ? err.message : "Internal mock server error",
        data: { status: 500 },
      });
    }
  };
}

export async function startMockOfdServer(port = 8787, host = "127.0.0.1") {
  const server = http.createServer(createMockOfdHandler());
  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  return {
    server,
    port: actualPort,
    baseUrl: `http://${host}:${actualPort}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  const port = Number(process.env.MOCK_OFD_PORT || 8787);
  startMockOfdServer(port).then(({ baseUrl }) => {
    console.log(
      `[mock:ofd] FundCore OFD/X5 test stand listening on ${baseUrl}/api/v1 (contract: docs/openapi-core.yaml)`,
    );
  });
}
