import { describe, expect, it } from "vitest";
import templateCsvRaw from "../docs/pilot-receipts-template.csv?raw";
import storePriceTemplateRaw from "../docs/store-price-template.csv?raw";
import { buildEmptyStorePriceTemplateCsv, parseCustomPricesCsv } from "../src/core/priceOverride";
import {
  buildDemoReceiptReconcileCsv,
  buildEmptyReceiptReconcileTemplateCsv,
  exportReconcileReportCsv,
  reconcileReceiptsCsv,
} from "../src/core/receiptReconcile";

describe("Pilot receipt CSV reconciliation (0-PII, no fabricated data)", () => {
  it("пустой шаблон docs/pilot-receipts-template.csv не содержит выдуманных строк и валиден по заголовкам", () => {
    const rep = reconcileReceiptsCsv(templateCsvRaw, "pilot-receipts-template.csv");
    expect(rep.errors).toEqual([]);
    expect(rep.totalDataLines).toBe(0);
    expect(rep.matchedRows).toBe(0);
    expect(rep.hasDemoRows).toBe(false);

    const genTpl = reconcileReceiptsCsv(buildEmptyReceiptReconcileTemplateCsv(), "tpl.csv");
    expect(genTpl.errors).toEqual([]);
    expect(genTpl.totalDataLines).toBe(0);
  });

  it("демо-пример помечен ДЕМО / 5555 и корректно считает расхождения по регионам и позициям", () => {
    const demoCsv = buildDemoReceiptReconcileCsv();
    expect(demoCsv).toContain("ДЕМО");
    expect(demoCsv).toContain("5555");

    const rep = reconcileReceiptsCsv(demoCsv, "demo-5555.csv");
    expect(rep.errors).toEqual([]);
    expect(rep.hasDemoRows).toBe(true);
    expect(rep.within10PctGate).toBe(false);
    expect(rep.matchedRows).toBe(9);
    expect(rep.receiptsCount).toBe(3);
    expect(rep.byRegion).toHaveLength(3);
    expect(rep.byProduct.length).toBeGreaterThanOrEqual(5);
    expect(rep.totalActualRub).toBeGreaterThan(0);
    expect(rep.totalRosstatRub).toBeGreaterThan(0);
    expect(rep.totalDeltaRub).toBeCloseTo(rep.totalActualRub - rep.totalRosstatRub, 2);
  });

  it("поддерживает точку с запятой, десятичную запятую, строгий qty, лимит 256 КБ, 0-PII в ошибках и CSV-защиту", () => {
    const csv = [
      "receipt_id;region_id;product_id;actual_price_rub;кол-во",
      "=CMD|evil;mow;chicken;460,50;2",
      "R-2;+7 999 111-22-33;chicken;400;1",
      "R-3;sa;potato;-50;1",
      "R-4;mow;eggs;130;0",
      "R-5;mow;eggs;130;-2",
      "R-6;mow;eggs;130;abc",
    ].join("\n");
    const rep = reconcileReceiptsCsv(csv, "user@example.com.csv");
    expect(rep.matchedRows).toBe(1);
    expect(rep.unmatchedRows).toBe(1);
    expect(rep.invalidRows).toBe(4);
    expect(rep.rows[0].actualTotalRub).toBe(921);
    expect(rep.byProduct[0].totalQty).toBe(2);
    expect(rep.fileName).not.toContain("user@example.com");
    expect(rep.errors.join("\n")).not.toContain("+7 999 111-22-33");

    const exported = exportReconcileReportCsv(rep);
    expect(exported).not.toContain("\n=CMD");
    expect(exported).toContain("\n'=CMD|evil,");

    // 256 KB core size limit
    const huge = "receipt_id,region_id,product_id,actual_price_rub\n" + "R1,mow,chicken,460\n".repeat(20_000);
    const hugeRep = reconcileReceiptsCsv(huge, "huge.csv");
    expect(hugeRep.matchedRows).toBe(0);
    expect(hugeRep.errors[0]).toContain("256 КБ");

    // Comment mentioning "демо" must NOT falsely trigger hasDemoRows on real receipts
    const realWithComment = [
      "# Проверка реальных чеков без демо-режима",
      "receipt_id,region_id,product_id,actual_price_rub,qty,chain,date",
      "REAL-1,mow,chicken,450,1,5ka,2026-12-06",
    ].join("\n");
    const realRep = reconcileReceiptsCsv(realWithComment, "real.csv");
    expect(realRep.hasDemoRows).toBe(false);
    expect(realRep.within10PctGate).toBe(true);
    expect(realRep.rows[0].chain).toBe("5ka");
    expect(realRep.rows[0].date).toBe("2026-12-06");
  });

  it("отклоняет неоднозначный поиск по общему слову («масло», «филе»), но сопоставляет точный product_id и полное название", () => {
    const csv = [
      "receipt_id,region_id,product_id,actual_price_rub,qty",
      "R-AMB-1,mow,масло,220,1",
      "R-AMB-2,mow,филе,350,1",
      "R-AMB-3,mow,мясо,450,1",
      "R-BAD-REG,badreg,масло,220,1",
      "R-OK-1,mow,масло подсолнечное,155,1",
      "R-OK-2,mow,sunflower_oil,150,1",
    ].join("\n");
    const rep = reconcileReceiptsCsv(csv, "ambiguous.csv");
    expect(rep.matchedRows).toBe(2);
    expect(rep.unmatchedRows).toBe(4);
    expect(rep.rows.every((r) => r.productId === "sunflower_oil")).toBe(true);
    expect(rep.errors[0]).toContain("неоднозначный товар");
    expect(rep.errors[0]).toContain("sunflower_oil");
    expect(rep.errors[1]).toContain("turkey_fillet");
    expect(rep.errors[1]).toContain("herring");
    expect(rep.errors[2]).toContain("неоднозначный товар");
    expect(rep.errors[3]).toContain('не найден регион "badreg"');
  });

  it("не даёт ложных срабатываний ДЕМО-детектора на CHK-15555 и комментариях, но помечает DEMO-5555 и кириллический ДЕМО-5555, и чистит PII в chain/date", () => {
    const realCsv = [
      "# Полевой чек без демо и без 5555-примера",
      "receipt_id,region_id,product_id,actual_price_rub,qty,chain,date",
      "CHK-15555,mow,chicken,450,1,5ka +7 999 123-45-67,2026-12-06 user@mail.ru",
    ].join("\n");
    const realRep = reconcileReceiptsCsv(realCsv, "field.csv");
    expect(realRep.hasDemoRows).toBe(false);
    expect(realRep.within10PctGate).toBe(true);
    expect(realRep.rows[0].chain).not.toContain("999");
    expect(realRep.rows[0].date).not.toContain("user@mail.ru");
    expect(realRep.rows[0].date).toContain("2026-12-06");

    const demoCsv = [
      "receipt_id,region_id,product_id,actual_price_rub,qty",
      "DEMO-5555-9,mow,chicken,450,1",
    ].join("\n");
    const demoRep = reconcileReceiptsCsv(demoCsv, "demo-row.csv");
    expect(demoRep.hasDemoRows).toBe(true);
    expect(demoRep.within10PctGate).toBe(false);

    const cyrDemoCsv = [
      "receipt_id,region_id,product_id,actual_price_rub,qty",
      "ДЕМО-5555-1,mow,chicken,450,1",
    ].join("\n");
    const cyrDemoRep = reconcileReceiptsCsv(cyrDemoCsv, "cyr-demo.csv");
    expect(cyrDemoRep.hasDemoRows).toBe(true);
    expect(cyrDemoRep.within10PctGate).toBe(false);
  });

  it("шаблон прайса 1 магазина docs/store-price-template.csv и buildEmptyStorePriceTemplateCsv() не содержат выдуманных цен", () => {
    const emptyParsed = parseCustomPricesCsv(storePriceTemplateRaw, "store-price-template.csv");
    expect(emptyParsed.ok).toBe(false);
    const dataLines = storePriceTemplateRaw
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith("#"));
    expect(dataLines.length).toBe(26); // 1 header + 25 products

    const filled = buildEmptyStorePriceTemplateCsv().replace(
      /^(chicken,"[^"]+","[^"]+",)$/m,
      "$1420",
    );
    const parsedFilled = parseCustomPricesCsv(filled, "store-price-template.csv");
    expect(parsedFilled.ok).toBe(true);
    expect(parsedFilled.override?.matchedCount).toBe(1);
    expect(parsedFilled.override?.prices.chicken).toBe(420);
  });
});
