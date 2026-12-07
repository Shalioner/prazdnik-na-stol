import { calcItemPrice, REGIONS_DATASET } from "./pricing";
import { escapeCsvCell, stripPiiFromText } from "./sanitize";

export interface ReconcileRowResult {
  lineNumber: number;
  receiptId: string;
  regionId: string;
  regionName: string;
  productId: string;
  productName: string;
  unit: string;
  qty: number;
  chain?: string;
  date?: string;
  actualUnitRub: number;
  rosstatUnitRub: number;
  actualTotalRub: number;
  rosstatTotalRub: number;
  deltaRub: number;
  deltaPct: number;
  isDemoRow: boolean;
}

export interface ReconcileRegionSummary {
  regionId: string;
  regionName: string;
  rowsCount: number;
  totalActualRub: number;
  totalRosstatRub: number;
  deltaRub: number;
  deltaPct: number;
}

export interface ReconcileProductSummary {
  productId: string;
  productName: string;
  unit: string;
  rowsCount: number;
  totalQty: number;
  avgActualUnitRub: number;
  avgRosstatUnitRub: number;
  totalDeltaRub: number;
  deltaPct: number;
}

export interface ReceiptReconcileReport {
  fileName: string;
  totalDataLines: number;
  matchedRows: number;
  unmatchedRows: number;
  invalidRows: number;
  receiptsCount: number;
  hasDemoRows: boolean;
  totalActualRub: number;
  totalRosstatRub: number;
  totalDeltaRub: number;
  totalDeltaPct: number;
  meanAbsPctError: number;
  within10PctGate: boolean;
  rows: ReconcileRowResult[];
  byRegion: ReconcileRegionSummary[];
  byProduct: ReconcileProductSummary[];
  errors: string[];
}

export const MAX_RECONCILE_CSV_BYTES = 256 * 1024;
export const MIN_RECONCILE_QTY = 0.05;
const MAX_RECONCILE_ROWS = 5000;
const AMBIGUOUS_GENERIC_TERMS = new Set([
  "масло",
  "филе",
  "рыба",
  "мясо",
  "фрукты",
  "овощи",
  "молочка",
  "сладости",
  "напиток",
]);

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNumberCell(raw: string): number {
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  return Number(normalized);
}

/**
 * Пустой шаблон CSV для полевой сверки реальных чеков (0 строк данных, 0 ПДн).
 */
export function buildEmptyReceiptReconcileTemplateCsv(): string {
  const skuUnitsHint = REGIONS_DATASET.products.map((p) => `${p.id} (${p.unit})`).join(", ");
  return [
    "\uFEFF# Шаблон сверки реальных чеков БФ «Выручаем» (без персональных данных, 152-ФЗ: не указывайте ФИО, телефон, email или номер карты)",
    "# Колонки: receipt_id (обезличенный код чека), region_id (например mow, ta, sa, mo, pri), product_id, actual_price_rub (цена за указанную ниже эталонную фасовку), qty (шт., от 0.05 до 100, по умолчанию 1), chain (5ka/perekrestok/chizhik/other), date (YYYY-MM-DD)",
    `# Эталонные product_id и фасовки (unit): ${skuUnitsHint}`,
    "receipt_id,region_id,product_id,actual_price_rub,qty,chain,date",
    "",
  ].join("\n");
}

/**
 * Синтетический демо-набор (строго помечен ДЕМО и цифрами 5555) для проверки интерфейса сверки.
 * НЕ является реальными чеками магазинов.
 */
export function buildDemoReceiptReconcileCsv(): string {
  return [
    "\uFEFF# ДЕМО-ПРИМЕР (5555) — синтетические строки для проверки инструмента сверки, НЕ реальные чеки",
    "receipt_id,region_id,product_id,actual_price_rub,qty,chain,date",
    "DEMO-5555-MOW-1,mow,chicken,455,1,5ka,2026-12-05",
    "DEMO-5555-MOW-1,mow,potato,115,1,5ka,2026-12-05",
    "DEMO-5555-MOW-1,mow,eggs,135,1,5ka,2026-12-05",
    "DEMO-5555-MOW-1,mow,buckwheat,105,1,5ka,2026-12-05",
    "DEMO-5555-SA-1,sa,chicken,655,1,other,2026-12-05",
    "DEMO-5555-SA-1,sa,milk,155,1,other,2026-12-05",
    "DEMO-5555-SA-1,sa,apples,355,1,other,2026-12-05",
    "DEMO-5555-CHU-1,chu,chicken,955,1,other,2026-12-05",
    "DEMO-5555-CHU-1,chu,eggs,255,1,other,2026-12-05",
  ].join("\n");
}

export function reconcileReceiptsCsv(csvText: string, fileName = "receipts.csv"): ReceiptReconcileReport {
  const safeFileName = stripPiiFromText(fileName).slice(0, 80) || "receipts.csv";
  const rawInput = String(csvText || "");
  if (rawInput.length > MAX_RECONCILE_CSV_BYTES) {
    return {
      fileName: safeFileName,
      totalDataLines: 0,
      matchedRows: 0,
      unmatchedRows: 0,
      invalidRows: 0,
      receiptsCount: 0,
      hasDemoRows: false,
      totalActualRub: 0,
      totalRosstatRub: 0,
      totalDeltaRub: 0,
      totalDeltaPct: 0,
      meanAbsPctError: 0,
      within10PctGate: false,
      rows: [],
      byRegion: [],
      byProduct: [],
      errors: [`Файл превышает лимит ${Math.round(MAX_RECONCILE_CSV_BYTES / 1024)} КБ — разбейте CSV на части.`],
    };
  }
  const cleanText = rawInput.replace(/^\uFEFF/, "");
  const rawLines = cleanText.split(/\r?\n/);

  const regionById = new Map(REGIONS_DATASET.regions.map((r) => [r.id.toLowerCase(), r]));
  const regionByName = new Map(REGIONS_DATASET.regions.map((r) => [r.name.toLowerCase(), r]));
  const productById = new Map(REGIONS_DATASET.products.map((p) => [p.id.toLowerCase(), p]));
  const productByName = new Map(REGIONS_DATASET.products.map((p) => [p.name.toLowerCase(), p]));

  let headerIdx = -1;
  let sep = ",";
  let headers: string[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i].trim();
    if (!line || line.startsWith("#")) continue;
    const semiCount = (line.match(/;/g) || []).length;
    const commaCount = (line.match(/,/g) || []).length;
    sep = semiCount > commaCount ? ";" : ",";
    headers = splitCsvLine(line, sep).map((h) => h.toLowerCase().replace(/[\s-]+/g, "_"));
    headerIdx = i;
    break;
  }

  const colIdx = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idxReceipt = colIdx(["receipt_id", "receipt", "check_id", "чек"]);
  const idxRegion = colIdx(["region_id", "region", "регион"]);
  const idxProduct = colIdx(["product_id", "sku", "product", "товар", "позиция"]);
  const idxPrice = colIdx(["actual_price_rub", "price_rub", "price", "цена"]);
  const idxQty = colIdx(["qty", "quantity", "кол_во", "количество"]);
  const idxChain = colIdx(["chain", "сеть", "store"]);
  const idxDate = colIdx(["date", "дата"]);

  const errors: string[] = [];
  if (headerIdx < 0 || idxRegion < 0 || idxProduct < 0 || idxPrice < 0) {
    errors.push(
      "Ожидаются обязательные колонки: region_id, product_id, actual_price_rub (опционально receipt_id, qty).",
    );
  }

  const rows: ReconcileRowResult[] = [];
  const receiptIds = new Set<string>();
  let totalDataLines = 0;
  let unmatchedRows = 0;
  let invalidRows = 0;
  let rawAbsPctSum = 0;
  let hasDemoRows = /^#\s*ДЕМО-ПРИМЕР\s*\(5555\)/m.test(cleanText);

  if (errors.length === 0) {
    for (let i = headerIdx + 1; i < rawLines.length; i += 1) {
      const line = rawLines[i].trim();
      if (!line || line.startsWith("#")) continue;
      if (totalDataLines >= MAX_RECONCILE_ROWS) {
        errors.push(`Превышен лимит ${MAX_RECONCILE_ROWS} строк — лишние строки пропущены.`);
        break;
      }
      totalDataLines += 1;

      const cells = splitCsvLine(line, sep);
      const rawReceipt = idxReceipt >= 0 ? cells[idxReceipt] || "" : `ROW-${i + 1}`;
      const receiptId = stripPiiFromText(rawReceipt).slice(0, 40) || `ROW-${i + 1}`;
      const rawRegion = (cells[idxRegion] || "").trim().toLowerCase();
      const rawProduct = (cells[idxProduct] || "").trim().toLowerCase();
      const actualUnitRub = parseNumberCell(cells[idxPrice] || "");
      const rawQtyCell = idxQty >= 0 ? (cells[idxQty] || "").trim() : "";
      let qty = 1;
      if (rawQtyCell) {
        const parsedQty = parseNumberCell(rawQtyCell);
        if (!Number.isFinite(parsedQty) || parsedQty < MIN_RECONCILE_QTY || parsedQty > 100) {
          invalidRows += 1;
          if (errors.length < 5) {
            const safeQty = stripPiiFromText(rawQtyCell).slice(0, 40);
            errors.push(
              `Строка ${i + 1}: некорректное количество "${safeQty}" (допустимо от ${MIN_RECONCILE_QTY} до 100).`,
            );
          }
          continue;
        }
        qty = parsedQty;
      }

      if (!Number.isFinite(actualUnitRub) || actualUnitRub <= 0 || actualUnitRub > 100_000) {
        invalidRows += 1;
        if (errors.length < 5) {
          const safePrice = stripPiiFromText(cells[idxPrice] || "").slice(0, 40);
          errors.push(`Строка ${i + 1}: некорректная цена "${safePrice}".`);
        }
        continue;
      }

      const region = regionById.get(rawRegion) || regionByName.get(rawRegion);
      let product = productById.get(rawProduct) || productByName.get(rawProduct);
      let ambiguousProductCandidates: string[] | null = null;
      if (!product && rawProduct.length >= 4) {
        const subMatches = REGIONS_DATASET.products.filter((p) =>
          p.name.toLowerCase().includes(rawProduct),
        );
        if (AMBIGUOUS_GENERIC_TERMS.has(rawProduct)) {
          ambiguousProductCandidates = subMatches.map((p) => p.id);
        } else if (subMatches.length === 1) {
          product = subMatches[0];
        } else if (subMatches.length > 1) {
          ambiguousProductCandidates = subMatches.map((p) => p.id);
        }
      }

      if (!region || !product) {
        unmatchedRows += 1;
        if (errors.length < 5) {
          if (!region) {
            const safeReg = stripPiiFromText(cells[idxRegion] || "").slice(0, 40);
            errors.push(`Строка ${i + 1}: не найден регион "${safeReg}".`);
          } else if (ambiguousProductCandidates) {
            const safeProd = stripPiiFromText(cells[idxProduct] || "").slice(0, 40);
            const hint =
              ambiguousProductCandidates.length > 0
                ? `(${ambiguousProductCandidates.join(", ")})`
                : "из шаблона CSV";
            errors.push(
              `Строка ${i + 1}: неоднозначный товар "${safeProd}" — укажите точный product_id ${hint}.`,
            );
          } else {
            const safeProd = stripPiiFromText(cells[idxProduct] || "").slice(0, 40);
            errors.push(`Строка ${i + 1}: не найден продукт "${safeProd}".`);
          }
        }
        continue;
      }

      const chainVal = idxChain >= 0 ? stripPiiFromText(cells[idxChain] || "").slice(0, 24) : undefined;
      const dateVal = idxDate >= 0 ? stripPiiFromText(cells[idxDate] || "").slice(0, 20) : undefined;

      // Всегда сравниваем с чистым Росстатом (5-й аргумент null отключает локальный CSV-оверрайд из localStorage).
      // Относительное отклонение считаем напрямую по цене за единицу, чтобы дробное qty не обнуляло MAPE при округлении.
      const rosstatUnitRub = calcItemPrice(product, region, "city", false, null).regionalPrice;
      const actualTotalRub = Math.round(actualUnitRub * qty * 100) / 100;
      const rosstatTotalRub = Math.round(rosstatUnitRub * qty * 100) / 100;
      const deltaRub = Math.round((actualTotalRub - rosstatTotalRub) * 100) / 100;
      const rawDeltaPct =
        rosstatUnitRub > 0 ? ((actualUnitRub - rosstatUnitRub) / rosstatUnitRub) * 100 : 0;
      rawAbsPctSum += Math.abs(rawDeltaPct);
      const deltaPct = Number(rawDeltaPct.toFixed(1));
      const isDemoRow =
        /(?:^|[^\p{L}\p{N}])(DEMO|ДЕМО)(?=$|[^\p{L}\p{N}])|(?:DEMO|ДЕМО)-?5555|^5555(?=$|[^\p{L}\p{N}])/iu.test(
          receiptId,
        );
      if (isDemoRow) hasDemoRows = true;

      receiptIds.add(receiptId);
      rows.push({
        lineNumber: i + 1,
        receiptId,
        regionId: region.id,
        regionName: region.name,
        productId: product.id,
        productName: product.name,
        unit: product.unit,
        qty,
        ...(chainVal ? { chain: chainVal } : {}),
        ...(dateVal ? { date: dateVal } : {}),
        actualUnitRub,
        rosstatUnitRub,
        actualTotalRub,
        rosstatTotalRub,
        deltaRub,
        deltaPct,
        isDemoRow,
      });
    }
  }

  const rawTotalActual = rows.reduce((s, r) => s + r.actualUnitRub * r.qty, 0);
  const rawTotalRosstat = rows.reduce((s, r) => s + r.rosstatUnitRub * r.qty, 0);
  const totalActualRub = Math.round(rawTotalActual * 100) / 100;
  const totalRosstatRub = Math.round(rawTotalRosstat * 100) / 100;
  const totalDeltaRub = Math.round((rawTotalActual - rawTotalRosstat) * 100) / 100;
  const totalDeltaPct =
    rawTotalRosstat > 0 ? Number((((rawTotalActual - rawTotalRosstat) / rawTotalRosstat) * 100).toFixed(1)) : 0;
  // Среднее абсолютное относительное отклонение от расчёта конструктора (Росстат): avg(|actual - rosstat| / rosstat)
  const meanAbsPctError = rows.length > 0 ? Number((rawAbsPctSum / rows.length).toFixed(1)) : 0;

  const regionAcc = new Map<
    string,
    { regionId: string; regionName: string; rowsCount: number; rawAct: number; rawRos: number }
  >();
  const productAcc = new Map<
    string,
    {
      productId: string;
      productName: string;
      unit: string;
      rowsCount: number;
      sumAct: number;
      sumRos: number;
      sumQty: number;
    }
  >();

  for (const r of rows) {
    const rawAct = r.actualUnitRub * r.qty;
    const rawRos = r.rosstatUnitRub * r.qty;
    const reg = regionAcc.get(r.regionId) || {
      regionId: r.regionId,
      regionName: r.regionName,
      rowsCount: 0,
      rawAct: 0,
      rawRos: 0,
    };
    reg.rowsCount += 1;
    reg.rawAct += rawAct;
    reg.rawRos += rawRos;
    regionAcc.set(r.regionId, reg);

    const prod = productAcc.get(r.productId) || {
      productId: r.productId,
      productName: r.productName,
      unit: r.unit,
      rowsCount: 0,
      sumAct: 0,
      sumRos: 0,
      sumQty: 0,
    };
    prod.rowsCount += 1;
    prod.sumAct += rawAct;
    prod.sumRos += rawRos;
    prod.sumQty += r.qty;
    productAcc.set(r.productId, prod);
  }

  const byRegion: ReconcileRegionSummary[] = [...regionAcc.values()]
    .map((reg) => {
      const act = Math.round(reg.rawAct * 100) / 100;
      const ros = Math.round(reg.rawRos * 100) / 100;
      const delta = Math.round((reg.rawAct - reg.rawRos) * 100) / 100;
      return {
        regionId: reg.regionId,
        regionName: reg.regionName,
        rowsCount: reg.rowsCount,
        totalActualRub: act,
        totalRosstatRub: ros,
        deltaRub: delta,
        deltaPct:
          reg.rawRos > 0 ? Number((((reg.rawAct - reg.rawRos) / reg.rawRos) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));
  const byProduct: ReconcileProductSummary[] = [...productAcc.values()]
    .map((p) => {
      const totalDelta = Math.round((p.sumAct - p.sumRos) * 100) / 100;
      return {
        productId: p.productId,
        productName: p.productName,
        unit: p.unit,
        rowsCount: p.rowsCount,
        totalQty: Math.round(p.sumQty * 100) / 100,
        avgActualUnitRub: p.sumQty > 0 ? Math.round(p.sumAct / p.sumQty) : 0,
        avgRosstatUnitRub: p.sumQty > 0 ? Math.round(p.sumRos / p.sumQty) : 0,
        totalDeltaRub: totalDelta,
        deltaPct:
          p.sumRos > 0 ? Number((((p.sumAct - p.sumRos) / p.sumRos) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  return {
    fileName: safeFileName,
    totalDataLines,
    matchedRows: rows.length,
    unmatchedRows,
    invalidRows,
    receiptsCount: receiptIds.size,
    hasDemoRows,
    totalActualRub,
    totalRosstatRub,
    totalDeltaRub,
    totalDeltaPct,
    meanAbsPctError,
    within10PctGate: !hasDemoRows && rows.length > 0 && meanAbsPctError <= 10,
    rows,
    byRegion,
    byProduct,
    errors,
  };
}

export function exportReconcileReportCsv(report: ReceiptReconcileReport): string {
  const modeTag = report.hasDemoRows ? "ДЕМО-5555 (не реальные чеки)" : "Полевая сверка (0-PII)";
  const meta = `# Отчёт сверки чеков (${modeTag}) · совпало ${report.matchedRows} строк · MAPE ${report.meanAbsPctError}% · дельта ${report.totalDeltaPct}%`;
  const header = "receipt_id,region_id,region_name,product_id,product_name,unit,qty,actual_unit_rub,rosstat_unit_rub,delta_rub,delta_pct";
  const body = report.rows.map((r) =>
    [
      escapeCsvCell(r.receiptId),
      escapeCsvCell(r.regionId),
      escapeCsvCell(r.regionName),
      escapeCsvCell(r.productId),
      escapeCsvCell(r.productName),
      escapeCsvCell(r.unit),
      r.qty,
      r.actualUnitRub,
      r.rosstatUnitRub,
      r.deltaRub,
      r.deltaPct,
    ].join(","),
  );
  return `\uFEFF${meta}\n${header}\n${body.join("\n")}\n`;
}
