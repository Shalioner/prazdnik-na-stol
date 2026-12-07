import regionsData from "../data/regions.json";
import { escapeCsvCell, formatCsvNumber, stripPiiFromText } from "./sanitize";
import type { RegionsDataset } from "./types";

const DATASET = regionsData as RegionsDataset;

export const CUSTOM_PRICE_STORAGE_KEY = "x5_custom_price_override_v1";
export const MAX_CUSTOM_CSV_BYTES = 256 * 1024;
const MIN_PRICE_RUB = 10;
const MAX_PRICE_RUB = 50_000;

export interface CustomPriceOverride {
  fileName: string;
  uploadedAt: string;
  regionScope: string;
  matchedCount: number;
  skippedCount: number;
  prices: Record<string, number>;
}

export interface CsvParseResult {
  ok: boolean;
  override?: CustomPriceOverride;
  error?: string;
}

const KNOWN_PRODUCT_IDS = new Set(DATASET.products.map((p) => p.id));

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      out.push(cell.trim());
      cell = "";
    } else {
      cell += ch;
    }
  }
  out.push(cell.trim());
  return out;
}

/**
 * Безопасный клиентский парсер CSV-прайса магазина (файл не покидает браузер).
 * Поддерживает разделители ',' и ';', UTF-8 BOM и колонки productId, priceRub.
 */
function sanitizePriceFileName(raw: unknown): string {
  const noPii = stripPiiFromText(raw).replace(
    /\[(email|phone|card|passport)-redacted\]/g,
    "redacted",
  );
  const cleaned = noPii
    .replace(/[^A-Za-zА-Яа-яЁё0-9._ -]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
  if (!cleaned || /^redacted(\.csv)?$/i.test(cleaned)) {
    return "store-price.csv";
  }
  return cleaned;
}

export function parseCustomPricesCsv(
  rawCsv: string,
  fileName = "store-price.csv",
  regionScope = "all",
): CsvParseResult {
  if (typeof rawCsv !== "string" || !rawCsv.trim()) {
    return { ok: false, error: "Файл CSV пуст." };
  }
  if (rawCsv.length > MAX_CUSTOM_CSV_BYTES) {
    return { ok: false, error: "Файл слишком большой (лимит 256 КБ)." };
  }

  const cleaned = rawCsv.replace(/^\uFEFF/, "");
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  if (lines.length < 2) {
    return { ok: false, error: "В CSV должна быть строка заголовков и хотя бы одна позиция товара." };
  }

  const headerLine = lines[0];
  const delim = headerLine.split(";").length > headerLine.split(",").length ? ";" : ",";
  const headers = splitCsvLine(headerLine, delim).map((h) =>
    h
      .toLowerCase()
      .replace(/₽|руб\.?/g, "rub")
      .replace(/[^a-zа-яё0-9]+/gi, ""),
  );

  const idIdx = headers.findIndex(
    (h) =>
      h === "productid" ||
      h === "id" ||
      h === "sku" ||
      h === "кодтовара" ||
      h === "код" ||
      h === "артикул",
  );
  const priceIdx = headers.findIndex(
    (h) =>
      h === "pricerub" ||
      h === "price" ||
      h === "цена" ||
      h === "ценаруб" ||
      h === "ценаrub" ||
      h.startsWith("цена"),
  );

  if (idIdx === -1 || priceIdx === -1) {
    return {
      ok: false,
      error:
        "Не найдены обязательные колонки «Код товара» (productId) и «Цена на полке (₽)» (priceRub) — скачайте шаблон CSV.",
    };
  }

  const prices: Record<string, number> = {};
  let skippedCount = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delim);
    const pid = (cols[idIdx] || "").trim().toLowerCase();
    const rawPrice = (cols[priceIdx] || "").replace(/\s+/g, "").replace(",", ".");
    const num = Number(rawPrice);
    if (!KNOWN_PRODUCT_IDS.has(pid) || !Number.isFinite(num) || num < MIN_PRICE_RUB || num > MAX_PRICE_RUB) {
      skippedCount += 1;
      continue;
    }
    prices[pid] = Math.round(num);
  }

  const matchedCount = Object.keys(prices).length;
  if (matchedCount === 0) {
    return {
      ok: false,
      error: "Не удалось распознать ни одной валидной цены для товаров каталога (10..50 000 ₽).",
    };
  }

  const safeName = sanitizePriceFileName(fileName);
  return {
    ok: true,
    override: {
      fileName: safeName,
      uploadedAt: new Date().toISOString().slice(0, 10),
      regionScope,
      matchedCount,
      skippedCount,
      prices,
    },
  };
}

let cachedRawKey: string | null | undefined = undefined;
let cachedOverride: CustomPriceOverride | null = null;

export function loadCustomPriceOverride(): CustomPriceOverride | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CUSTOM_PRICE_STORAGE_KEY);
    if (raw === cachedRawKey) return cachedOverride;
    cachedRawKey = raw;
    if (!raw) {
      cachedOverride = null;
      return null;
    }
    const parsed = JSON.parse(raw) as CustomPriceOverride;
    if (!parsed || typeof parsed !== "object" || !parsed.prices) {
      cachedOverride = null;
      return null;
    }
    const validPrices: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.prices)) {
      if (KNOWN_PRODUCT_IDS.has(k) && typeof v === "number" && Number.isFinite(v) && v >= MIN_PRICE_RUB && v <= MAX_PRICE_RUB) {
        validPrices[k] = Math.round(v);
      }
    }
    if (!Object.keys(validPrices).length) {
      cachedOverride = null;
      return null;
    }
    cachedOverride = {
      ...parsed,
      fileName: sanitizePriceFileName(parsed.fileName),
      matchedCount: Object.keys(validPrices).length,
      prices: validPrices,
    };
    return cachedOverride;
  } catch {
    return null;
  }
}

export function saveCustomPriceOverride(override: CustomPriceOverride | null): void {
  cachedRawKey = undefined;
  cachedOverride = null;
  try {
    if (typeof localStorage === "undefined") return;
    if (!override) {
      localStorage.removeItem(CUSTOM_PRICE_STORAGE_KEY);
      return;
    }
    const sanitizedOverride: CustomPriceOverride = {
      ...override,
      fileName: sanitizePriceFileName(override.fileName),
    };
    localStorage.setItem(CUSTOM_PRICE_STORAGE_KEY, JSON.stringify(sanitizedOverride));
  } catch {
    // ignore storage quota errors
  }
}

const STORE_PRICE_CSV_HEADER = "Код товара;Наименование товара;Фасовка;Цена на полке (₽)";

/**
 * Формирует готовый шаблон CSV с ценами Росстата для выбранного региона (разделитель ';', UTF-8 BOM),
 * чтобы файл сразу открывался ровными колонками в русском Excel, Numbers и LibreOffice.
 */
export function buildCustomPriceTemplateCsv(regionId = "mow", discountFactor = 1.0): string {
  const region = DATASET.regions.find((r) => r.id === regionId) ?? DATASET.regions[0];
  const rows = DATASET.products.map((p) => {
    const base = region.prices?.[p.id] ?? Math.round(p.basePrice * region.priceIndex);
    const val = Math.max(MIN_PRICE_RUB, Math.round(base * discountFactor));
    return [
      escapeCsvCell(p.id),
      escapeCsvCell(p.name),
      escapeCsvCell(p.unit),
      formatCsvNumber(val),
    ].join(";");
  });
  return `\uFEFF${[STORE_PRICE_CSV_HEADER, ...rows].join("\r\n")}\r\n`;
}

/**
 * Пустой шаблон прайса полки 1 магазина (без подставленных цен Росстата,
 * чтобы незаполненные строки сохраняли базовый расчёт выбранного региона).
 */
export function buildEmptyStorePriceTemplateCsv(): string {
  const rows = DATASET.products.map((p) =>
    [escapeCsvCell(p.id), escapeCsvCell(p.name), escapeCsvCell(p.unit), ""].join(";"),
  );
  return `\uFEFF${[STORE_PRICE_CSV_HEADER, ...rows].join("\r\n")}\r\n`;
}

/**
 * Демо-прайс магазина с акционной скидкой ~12% (для 1-клик проверки жюри на fund.html).
 */
export function buildDemoStorePriceCsv(): string {
  return buildCustomPriceTemplateCsv("ta", 0.88);
}
