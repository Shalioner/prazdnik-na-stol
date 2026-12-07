import { describe, expect, it } from "vitest";
import templateCsvRaw from "../docs/pilot-receipts-template.csv?raw";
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
});
