import { describe, expect, it } from "vitest";
import {
  REGIONS_DATASET,
  buildDemoStorePriceCsv,
  buildHolidayBasket,
  compareAgainstCarbHeavyBaseline,
  computeFundRegionalImpact,
  fundImpactToCsv,
  getPriorityOrder,
  parseCustomPricesCsv,
  saveCustomPriceOverride,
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

  it("isolates custom store CSV override from 85-region Rosstat comparisons while applying it to constructor", () => {
    const storageMap = new Map<string, string>();
    const prevStorageDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storageMap.set(k, v);
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
    });

    const baselineImpact = computeFundRegionalImpact(1_000_000);
    const rosstatBasket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });

    const parsed = parseCustomPricesCsv(buildDemoStorePriceCsv(), "demo-5ka.csv");
    expect(parsed.ok).toBe(true);
    expect(parsed.override).toBeTruthy();

    saveCustomPriceOverride(parsed.override!);
    try {
      // Constructor default path DOES use the saved localStorage CSV override
      const constructorWithCsv = buildHolidayBasket({
        regionId: "sa",
        settlement: "city",
        budget: 5000,
        x5CharityDiscount: true,
        diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      });
      expect(constructorWithCsv.customPriceApplied).toBe(true);
      expect(constructorWithCsv.singleBasketFinal).not.toBe(rosstatBasket.singleBasketFinal);

      // 85-region Rosstat calculator remains completely isolated from localStorage store CSV
      const impactWithCsv = computeFundRegionalImpact(1_000_000);
      expect(impactWithCsv.medianTableCostRub).toBe(baselineImpact.medianTableCostRub);
      expect(impactWithCsv.mostAffordable[0].fullTableCostRub).toBe(
        baselineImpact.mostAffordable[0].fullTableCostRub,
      );
      expect(impactWithCsv.mostExpensive[0].fullTableCostRub).toBe(
        baselineImpact.mostExpensive[0].fullTableCostRub,
      );
      expect(impactWithCsv.mostAffordable[0].fullTableCostRub).toBeLessThan(
        impactWithCsv.mostExpensive[0].fullTableCostRub,
      );

      // Explicit customPrices: null keeps Rosstat contrasts intact
      const isolatedContrast = buildHolidayBasket({
        regionId: "sa",
        settlement: "city",
        budget: 5000,
        x5CharityDiscount: true,
        diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
        customPrices: null,
      });
      expect(isolatedContrast.customPriceApplied).toBeFalsy();
      expect(isolatedContrast.singleBasketFinal).toBe(rosstatBasket.singleBasketFinal);
    } finally {
      saveCustomPriceOverride(null);
      if (prevStorageDesc) {
        Object.defineProperty(globalThis, "localStorage", prevStorageDesc);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });

  it("compares animal complete protein & protein kcal share across 4 regions without inversion or fake penalties, and keeps 85-region fund impact on pure Rosstat prices", () => {
    for (const rid of ["mow", "kda", "sa", "chu"]) {
      const b = buildHolidayBasket({
        regionId: rid,
        settlement: "city",
        budget: 5000,
        x5CharityDiscount: true,
        diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
        customPrices: null,
      });
      const cmp = compareAgainstCarbHeavyBaseline(b.items, "family_kids", b.singleBasketFinal, b.region.prices);
      expect(cmp.balancedAnimalProteinG, `${rid} animal protein`).toBeGreaterThan(350);
      expect(cmp.baselineAnimalProteinG).toBe(0);
      expect(cmp.balancedProteinSharePct, `${rid} kcal%`).toBeGreaterThan(cmp.baselineProteinSharePct);
      expect(cmp.balancedProduceAndDairyCount).toBeGreaterThan(cmp.baselineProduceAndDairyCount);
    }

    const impact = computeFundRegionalImpact(1_000_000);
    const chukotka = impact.allRegions.find((r) => r.regionId === "chu")!;
    expect(chukotka.hasX5).toBe(false);
    // Pure Rosstat prices without X5 -5% discount (full 25-item Chukotka basket = 11 302 RUB)
    expect(chukotka.fullTableCostRub).toBe(11302);
  });
});
