import { escapeCsvCell, formatCsvNumber, stripPiiFromText } from "./sanitize";
import type {
  CampaignId,
  CharityLedgerEntry,
  CharityReceipt,
  RoundingCalculation,
  X5Chain,
} from "./types";

export const VALID_ROUNDING_STEPS = [1, 10, 50, 100] as const;

/** Единая расчётная единица базового продуктового набора (руб.), без завышения 1–2 ₽ до «1 корзины». */
export const FOOD_SET_UNIT_RUB = 300;

/** Strictly allowed non-PII keys in public ledger exports (152-ФЗ 0-PII guarantee). */
export const SAFE_LEDGER_EXPORT_KEYS = [
  "receiptHash",
  "date",
  "chain",
  "source",
  "amountRub",
  "basketsEq",
  "cityName",
] as const;

export function calculateRounding(
  checkTotal: number,
  step: 1 | 10 | 50 | 100,
): RoundingCalculation {
  const safeTotal = Number.isFinite(checkTotal) ? Math.max(1, checkTotal) : 1;
  const safeStep = VALID_ROUNDING_STEPS.includes(step) ? step : 10;
  let roundedTo = Math.ceil(safeTotal / safeStep) * safeStep;
  if (Math.abs(roundedTo - safeTotal) < 0.005) {
    roundedTo = safeTotal + safeStep;
  }
  const donationRub = Number((roundedTo - safeTotal).toFixed(2));
  return {
    checkTotal: safeTotal,
    step: safeStep,
    roundedTo,
    donationRub,
  };
}

export function fnv1aHash(raw: string): number {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256FirstThreeWords(raw: string): [number, number, number] {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    let cp = raw.charCodeAt(i);
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < raw.length) {
      const next = raw.charCodeAt(++i);
      cp = 0x10000 + (((cp & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  bytes.push(
    (hiBits >>> 24) & 0xff, (hiBits >>> 16) & 0xff, (hiBits >>> 8) & 0xff, hiBits & 0xff,
    (loBits >>> 24) & 0xff, (loBits >>> 16) & 0xff, (loBits >>> 8) & 0xff, loBits & 0xff,
  );

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i += 1) {
      const j = off + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0 >>> 0, h1 >>> 0, h2 >>> 0];
}

/**
 * Единый паттерн валидации 0-PII кодов квитанций (реэкспорт из src/core/sanitizeCore.mjs).
 * Принимает как исторические 6-символьные демо-сиды (X5D-7K2M-9P), так и 67-битные / ≥64-битные серверные коды.
 */
import { RECEIPT_HASH_RE } from "./sanitize";
export { RECEIPT_HASH_RE };

/**
 * Детерминированный 0-PII идентификатор квитанции на 67.2 бита энтропии SHA-256
 * (13 символов base36: 36^8 × 36^5 ≈ 1.7 × 10^20 комбинаций, парадокс дней рождения > 10^10 чеков).
 * В боевом контуре (Этап 2, docs/openapi.yaml) сервер подписывает код через HMAC.
 */
export function computeReceiptHash(
  timestamp: string,
  chain: X5Chain | string,
  checkTotal: number,
  regionId: string,
  operationId = "",
): string {
  const payload = `${timestamp}|${chain}|${checkTotal.toFixed(2)}|${regionId}|${operationId}`;
  const [w0, w1, w2] = sha256FirstThreeWords(payload);
  // Комбинируем 96 бит SHA-256 в 67.2-битный base36 ключ (8 + 5 символов) без потери равномерности
  const hiBits = BigInt(w0) * 4_294_967_296n + BigInt(w1);
  const loBits = BigInt((w1 ^ w2) >>> 0);
  const h1 = (hiBits % 2_821_109_907_456n).toString(36).toUpperCase().padStart(8, "0"); // 36^8
  const h2 = (loBits % 60_466_176n).toString(36).toUpperCase().padStart(5, "0"); // 36^5
  return `X5D-${h1}-${h2}`;
}

export function createCharityReceipt(params: {
  chain: X5Chain;
  checkTotal: number;
  roundedTo: number;
  campaignId: CampaignId;
  regionId: string;
  regionName: string;
  cityName: string;
  timestamp?: string;
  operationId?: string;
}): CharityReceipt {
  const timestamp = params.timestamp ?? new Date().toISOString();
  const donationRub = Number(
    Math.max(0.01, params.roundedTo - params.checkTotal).toFixed(2),
  );
  const hash = computeReceiptHash(
    timestamp,
    params.chain,
    params.checkTotal,
    params.regionId,
    params.operationId ?? "",
  );
  const idSeed = fnv1aHash(`${hash}|${timestamp}`).toString(36).toUpperCase();
  return {
    id: `rcp_${idSeed}`,
    hash,
    timestamp,
    chain: params.chain,
    checkTotal: params.checkTotal,
    roundedTo: params.roundedTo,
    donationRub,
    campaignId: params.campaignId,
    regionId: params.regionId,
    regionName: params.regionName,
    cityName: params.cityName,
  };
}

const STRICT_MSK_DATE_RE = /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/;
const STRICT_ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const VALID_EXPORT_CHAINS = new Set<string>(["5ka", "perekrestok", "chizhik"]);

function sanitizeExportDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (STRICT_MSK_DATE_RE.test(s) || STRICT_ISO_DATE_RE.test(s)) {
    return s;
  }
  return "";
}

function sanitizeExportReceiptHash(raw: unknown): string {
  const s = String(raw ?? "").trim().toUpperCase();
  return RECEIPT_HASH_RE.test(s) ? s : "";
}

function sanitizeExportChain(raw: unknown): string {
  const s = String(raw ?? "").trim();
  return VALID_EXPORT_CHAINS.has(s) ? s : "5ka";
}

export function sanitizeLedgerEntryForExport(
  entry: CharityLedgerEntry,
): CharityLedgerEntry {
  const safeAmount = Number(entry.amountRub ?? 0);
  const safeBaskets = Number(entry.basketsEq ?? 0);
  return {
    receiptHash: sanitizeExportReceiptHash(entry.receiptHash),
    date: sanitizeExportDate(entry.date),
    chain: sanitizeExportChain(entry.chain),
    source: stripPiiFromText(entry.source || "").slice(0, 120),
    amountRub: Number.isFinite(safeAmount) ? Math.max(0, safeAmount) : 0,
    basketsEq: Number.isFinite(safeBaskets) ? Math.max(0, safeBaskets) : 0,
    cityName: stripPiiFromText(entry.cityName || "").slice(0, 64),
  };
}

export function ledgerToJsonExport(
  entries: CharityLedgerEntry[],
  exportedAt = new Date().toISOString(),
  donationsRubTotal?: number,
): string {
  const realEntries = entries.filter((e) => !e.demo);
  const demoEntriesExcluded = entries.length - realEntries.length;
  const safe = realEntries.map(sanitizeLedgerEntryForExport);
  const ledgerSumRub = Number(safe.reduce((sum, r) => sum + r.amountRub, 0).toFixed(2));
  const totalRub =
    typeof donationsRubTotal === "number" && Number.isFinite(donationsRubTotal)
      ? Number(Math.max(0, donationsRubTotal).toFixed(2))
      : ledgerSumRub;
  const note =
    totalRub > ledgerSumRub
      ? `Выгружены последние ${safe.length} пользовательских записей (исключено демо-сидов: ${demoEntriesExcluded}; ledgerSumRub = ${ledgerSumRub} ₽); общий итог donationsRubTotal (${totalRub} ₽) включает демо-стартовый баланс или записи сверх окна 60.`
      : `Выгружены последние ${safe.length} пользовательских записей (исключено демо-сидов: ${demoEntriesExcluded}; ledgerSumRub = ${ledgerSumRub} ₽); итог совпадает с суммой выгруженных записей.`;
  return JSON.stringify(
    {
      format: "x5-vyruchaem-public-ledger-v1",
      privacyPolicy: "0-PII (no phone, email, card, coordinates or raw check totals)",
      exportedAt,
      ledgerScope: "last60",
      totalEntries: safe.length,
      demoEntriesExcluded,
      ledgerSumRub,
      totalDonatedRub: ledgerSumRub,
      donationsRubTotal: totalRub,
      note,
      entries: safe,
    },
    null,
    2,
  );
}

const CHAIN_DISPLAY_RU: Record<string, string> = {
  "5ka": "Пятёрочка",
  perekrestok: "Перекрёсток",
  chizhik: "Чижик",
  mnogo_lososya: "Много лосося",
};

export function ledgerToCsvExport(
  entries: CharityLedgerEntry[],
  donationsRubTotal?: number,
): string {
  const realEntries = entries.filter((e) => !e.demo);
  const safe = realEntries.map(sanitizeLedgerEntryForExport);
  const ledgerSumRub = Number(safe.reduce((sum, r) => sum + r.amountRub, 0).toFixed(2));
  const totalRub =
    typeof donationsRubTotal === "number" && Number.isFinite(donationsRubTotal)
      ? Number(Math.max(0, donationsRubTotal).toFixed(2))
      : ledgerSumRub;
  const totalBaskets = safe.reduce((sum, r) => sum + r.basketsEq, 0);
  const header = "Код квитанции (0-PII);Дата (МСК);Сеть;Источник;Сумма (₽);Наборов (300 ₽);Город";
  const rows = safe.map((clean) =>
    [
      escapeCsvCell(clean.receiptHash),
      escapeCsvCell(clean.date),
      escapeCsvCell(CHAIN_DISPLAY_RU[clean.chain] || clean.chain),
      escapeCsvCell(clean.source),
      formatCsvNumber(clean.amountRub),
      formatCsvNumber(clean.basketsEq),
      escapeCsvCell(clean.cityName),
    ].join(";"),
  );
  const totalRow = [
    "ИТОГО",
    escapeCsvCell(`Записей (без демо): ${safe.length}`),
    "—",
    "Общий итог с учётом баланса",
    formatCsvNumber(totalRub),
    formatCsvNumber(totalBaskets),
    "—",
  ].join(";");
  return `\uFEFF${[header, ...rows, totalRow].join("\r\n")}\r\n`;
}

export function receiptsToJsonExport(
  receipts: CharityReceipt[],
  exportedAt = new Date().toISOString(),
): string {
  const safeEntries: CharityLedgerEntry[] = receipts.map((r) => ({
    receiptHash: r.hash,
    date: r.timestamp,
    chain: r.chain,
    source: `Округление чека (${r.campaignId})`,
    amountRub: r.donationRub,
    basketsEq: Math.floor(r.donationRub / FOOD_SET_UNIT_RUB),
    cityName: r.cityName || r.regionName,
  }));
  return ledgerToJsonExport(safeEntries, exportedAt);
}
