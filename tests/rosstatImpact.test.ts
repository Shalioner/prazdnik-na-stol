import { describe, expect, it } from "vitest";
import {
  REGIONS_DATASET,
  buildHolidayBasket,
  compareAgainstCarbHeavyBaseline,
  computeFundRegionalImpact,
  fundImpactToCsv,
  getPriorityOrder,
} from "../src/core/pricing";
import { calculateRounding, ledgerToCsvExport, ledgerToJsonExport } from "../src/core/rounding";
import { createInitialRootState } from "../src/core/engine";

describe("Real Rosstat 10-2026 Dataset, Before/After Nutrition & 1M RUB Fund Impact", () => {
  it("contains real direct Rosstat prices for all 85 regions and 24/25 direct products", () => {
    expect(REGIONS_DATASET.meta.regionsWithDirectData).toBe(85);
    expect(REGIONS_DATASET.meta.directMatchedProducts).toBe(24);
    expect(REGIONS_DATASET.meta.dataPeriod).toContain("2026");

    const productIds = new Set(REGIONS_DATASET.products.map((p) => p.id));
    for (const region of REGIONS_DATASET.regions) {
      expect(region.prices).toBeDefined();
      for (const pid of productIds) {
        expect(region.prices![pid]).toBeGreaterThan(0);
      }
    }

    // Verify all priority IDs exist in regions.json
    for (const household of ["family_kids", "elderly", "couple"] as const) {
      const order = getPriorityOrder({
        household,
        noSugar: false,
        gentleDiet: false,
        noOven: false,
      });
      for (const id of order) {
        expect(productIds.has(id), `Missing priority product id ${id}`).toBe(true);
      }
    }
  });

  it("compares balanced holiday basket against carb-heavy baseline on the same budget", () => {
    const basket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });
    const cmp = compareAgainstCarbHeavyBaseline(
      basket.items,
      "family_kids",
      basket.singleBasketFinal,
      basket.region.prices,
    );
    expect(cmp.balancedProteinG).toBeGreaterThan(0);
    expect(cmp.baselineProteinG).toBeGreaterThan(0);
    expect(cmp.balancedProduceAndDairyCount).toBeGreaterThan(cmp.baselineProduceAndDairyCount);
    expect(cmp.summaryText.length).toBeGreaterThan(20);
  });

  it("computes 1 000 000 RUB regional fund impact across all 85 subjects and exports valid CSV", () => {
    const summary = computeFundRegionalImpact(1_000_000);
    expect(summary.allRegions.length).toBe(85);
    expect(summary.mostAffordable.length).toBe(5);
    expect(summary.mostExpensive.length).toBe(5);
    expect(summary.mostAffordable[0].familiesCoveredByRealCost).toBeGreaterThan(
      summary.mostExpensive[0].familiesCoveredByRealCost,
    );

    const csv = fundImpactToCsv(summary);
    expect(csv.startsWith("\uFEFF# Бюджет фонда: 1000000 RUB")).toBe(true);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines.length).toBe(87); // 1 comment + 1 header + 85 regions
  });

  it("handles NaN in calculateRounding and excludes demo seed entries from public ledger exports", () => {
    const r = calculateRounding(Number.NaN, 10);
    expect(Number.isFinite(r.checkTotal)).toBe(true);
    expect(Number.isFinite(r.donationRub)).toBe(true);

    const s0 = createInitialRootState();
    const json = JSON.parse(ledgerToJsonExport(s0.x5.charityLedger, "2026-12-06T09:00:00.000Z", s0.x5.donationsRub));
    expect(json.totalEntries).toBe(0);
    expect(json.demoEntriesExcluded).toBe(2);
    expect(json.ledgerSumRub).toBe(0);

    const csv = ledgerToCsvExport(s0.x5.charityLedger, s0.x5.donationsRub).replace(/^\uFEFF/, "").split("\r\n");
    expect(csv.length).toBe(2); // comment + header only, 0 seed rows
  });
});
