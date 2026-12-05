import { escapeCsvCell, stripPiiFromText } from "./sanitize";
import type {
  CampaignId,
  CharityLedgerEntry,
  CharityReceipt,
  RoundingCalculation,
  X5Chain,
} from "./types";

export const VALID_ROUNDING_STEPS = [1, 10, 50, 100] as const;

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
  const safeTotal = Math.max(1, checkTotal);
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

export function computeReceiptHash(
  timestamp: string,
  chain: X5Chain | string,
  checkTotal: number,
  regionId: string,
  operationId = "",
): string {
  const payload = `${timestamp}|${chain}|${checkTotal.toFixed(2)}|${regionId}|${operationId}`;
  const h1 = fnv1aHash(payload).toString(36).toUpperCase().padStart(4, "0").slice(0, 4);
  const h2 = fnv1aHash(`${payload}:sum`).toString(36).toUpperCase().padStart(2, "0").slice(0, 2);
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

export function sanitizeLedgerEntryForExport(
  entry: CharityLedgerEntry,
): CharityLedgerEntry {
  const safeAmount = Number(entry.amountRub ?? 0);
  const safeBaskets = Number(entry.basketsEq ?? 0);
  return {
    receiptHash: stripPiiFromText(entry.receiptHash || "").slice(0, 32),
    date: stripPiiFromText(entry.date || "").slice(0, 32),
    chain: stripPiiFromText(entry.chain || "5ka").slice(0, 24),
    source: stripPiiFromText(entry.source || "").slice(0, 120),
    amountRub: Number.isFinite(safeAmount) ? Math.max(0, safeAmount) : 0,
    basketsEq: Number.isFinite(safeBaskets) ? Math.max(0, safeBaskets) : 0,
    cityName: stripPiiFromText(entry.cityName || "").slice(0, 64),
  };
}

export function ledgerToJsonExport(
  entries: CharityLedgerEntry[],
  exportedAt = new Date().toISOString(),
): string {
  const safe = entries.map(sanitizeLedgerEntryForExport);
  return JSON.stringify(
    {
      format: "x5-vyruchaem-public-ledger-v1",
      privacyPolicy: "0-PII (no phone, email, card, fio or coordinates)",
      exportedAt,
      totalEntries: safe.length,
      totalDonatedRub: Number(
        safe.reduce((sum, r) => sum + r.amountRub, 0).toFixed(2),
      ),
      entries: safe,
    },
    null,
    2,
  );
}

export function ledgerToCsvExport(entries: CharityLedgerEntry[]): string {
  const header = SAFE_LEDGER_EXPORT_KEYS.join(",");
  const rows = entries.map((e) => {
    const clean = sanitizeLedgerEntryForExport(e);
    return [
      clean.receiptHash,
      clean.date,
      clean.chain,
      clean.source,
      clean.amountRub,
      clean.basketsEq,
      clean.cityName,
    ]
      .map(escapeCsvCell)
      .join(",");
  });
  return "\uFEFF" + [header, ...rows].join("\r\n");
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
    basketsEq: Math.max(1, Math.round(r.donationRub / 300)),
    cityName: r.cityName || r.regionName,
  }));
  return ledgerToJsonExport(safeEntries, exportedAt);
}
