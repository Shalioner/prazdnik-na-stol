import { describe, expect, it } from "vitest";
import habr from "../docs/HABR_SUBMISSION.md?raw";
import openapiCore from "../docs/openapi-core.yaml?raw";
import rolloutDoc from "../docs/ROLLOUT_180_DAYS.md?raw";
import indexHtml from "../index.html?raw";
import readme from "../README.md?raw";
import noticesDoc from "../THIRD_PARTY_NOTICES.md?raw";
import { buildPilotSimulationAnalytics } from "../src/core/analytics";
import {
  buildEffectivePriceMap,
  buildHolidayBasket,
  compareAgainstCarbHeavyBaseline,
  computeFundRegionalImpact,
  REGIONS_DATASET,
} from "../src/core/pricing";
import type { AdminRangePreset } from "../src/core/types";

function parseRuNumber(raw: string): number {
  return Number(raw.replace(/[\s\u00a0]/g, "").replace(",", "."));
}

describe("Documentation & UI numeric parity (within 0.1 tolerance)", () => {
  it("matches Rosstat 25-item full table costs in HABR_SUBMISSION.md and index.html hero within 0.1 RUB", () => {
    const impact = computeFundRegionalImpact(1_000_000);
    const byId = new Map(impact.allRegions.map((r) => [r.regionId, r]));

    const checks: Array<{ label: string; regionId: string; habrRe: RegExp; htmlRe?: RegExp }> = [
      {
        label: "Мордовия",
        regionId: "mo",
        habrRe: /Мордовии стоит ([\d\s\u00a0]+)\s*₽/,
        htmlRe: /id="hero-gap-mo">([\d\s\u00a0&;a-z]+?)₽/,
      },
      {
        label: "Краснодарский край",
        regionId: "kda",
        habrRe: /Краснодарском крае\s*[—–-]\s*([\d\s\u00a0]+)\s*₽/,
      },
      {
        label: "Приморский край",
        regionId: "pri",
        habrRe: /Приморском крае\s*[—–-]\s*([\d\s\u00a0]+)\s*₽/,
        htmlRe: /id="hero-gap-pri">([\d\s\u00a0&;a-z]+?)₽/,
      },
      {
        label: "Якутия",
        regionId: "sa",
        habrRe: /Якутии\s*[—–-]\s*([\d\s\u00a0]+)\s*₽/,
        htmlRe: /id="hero-gap-sa">([\d\s\u00a0&;a-z]+?)₽/,
      },
      {
        label: "Чукотка (справочно)",
        regionId: "chu",
        habrRe: /Чукотке\s*[—–-]\s*([\d\s\u00a0]+)\s*₽/,
      },
    ];

    for (const c of checks) {
      const actual = byId.get(c.regionId)!.fullTableCostRub;
      const habrMatch = habr.match(c.habrRe);
      expect(habrMatch, `Missing ${c.label} cost in HABR_SUBMISSION.md`).not.toBeNull();
      expect(Math.abs(parseRuNumber(habrMatch![1]) - actual)).toBeLessThanOrEqual(0.1);

      if (c.htmlRe) {
        const htmlMatch = indexHtml.match(c.htmlRe);
        expect(htmlMatch, `Missing ${c.label} hero cost in index.html`).not.toBeNull();
        const cleaned = htmlMatch![1].replace(/&nbsp;/g, " ");
        expect(Math.abs(parseRuNumber(cleaned) - actual)).toBeLessThanOrEqual(0.1);
      }
    }
  });

  it("matches Yakutia 5 000 RUB pure-Rosstat Before/After nutrition claims in HABR_SUBMISSION.md within 0.1", () => {
    const basket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: false,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
      customPrices: null,
    });
    const effPrices = buildEffectivePriceMap(basket.region, "city", false, null);
    const cmp = compareAgainstCarbHeavyBaseline(
      basket.items,
      "family_kids",
      basket.singleBasketFinal,
      effPrices,
    );

    const proteinMatch = habr.match(/в Якутии на 5\s*000\s*₽ без демо-скидок\s*[—–-]\s*\*\*(\d+)\s*г\s*\/\s*(\d+)%\*\*/);
    expect(proteinMatch).not.toBeNull();
    expect(Math.abs(Number(proteinMatch![1]) - cmp.balancedAnimalProteinG)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(Number(proteinMatch![2]) - cmp.balancedAnimalProteinSharePct)).toBeLessThanOrEqual(0.1);

    const shareMatch = habr.match(/\*\*(\d+)%\s*ккал\*\*\s*против\s*\*\*(\d+)%\s*ккал\*\*/);
    expect(shareMatch).not.toBeNull();
    expect(Math.abs(Number(shareMatch![1]) - cmp.balancedProteinSharePct)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(Number(shareMatch![2]) - cmp.baselineProteinSharePct)).toBeLessThanOrEqual(0.1);

    const produceMatch = habr.match(/\*\*(\d+)\s*поз\.\*\*\s*против\s*\*\*(\d+)\s*поз\.\*\*/);
    expect(produceMatch).not.toBeNull();
    expect(Math.abs(Number(produceMatch![1]) - cmp.balancedProduceAndDairyCount)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(Number(produceMatch![2]) - cmp.baselineProduceAndDairyCount)).toBeLessThanOrEqual(0.1);
  });

  it("keeps A/B cohort familiesClosed reconciled with familiesClosedReal within 0.1 across all presets", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;
    const presets: AdminRangePreset[] = ["7d", "1m", "3m", "6m", "9m", "1y"];
    for (const preset of presets) {
      const snap = buildPilotSimulationAnalytics(medianRub, nowMs, { preset });
      const cc = snap.cohortComparison!;
      expect(cc).not.toBeNull();
      const sumCohorts = Number((cc.gamifiedFamiliesClosed + cc.nonGamifiedFamiliesClosed).toFixed(1));
      expect(
        Math.abs(sumCohorts - snap.familiesClosedReal),
        `Preset ${preset}: gamified+nonGamified=${sumCohorts} vs familiesClosedReal=${snap.familiesClosedReal}`,
      ).toBeLessThanOrEqual(0.1);
    }
  });

  it("matches declared test file count and ACTUAL test count across tests/*.test.ts, README.md, and docs/HABR_SUBMISSION.md", () => {
    const rawModules = import.meta.glob("./*.test.ts", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    const keys = Object.keys(rawModules);
    // Vite omits the importing file itself from relative glob to avoid self-cycle; count self explicitly
    const SELF_TEST_CASES = 7;
    const actualFiles = keys.includes("./docParity.test.ts") ? keys.length : keys.length + 1;
    let actualTests = keys.includes("./docParity.test.ts") ? 0 : SELF_TEST_CASES;
    for (const src of Object.values(rawModules)) {
      const matches = src.match(/^\s*(?:it|test)\s*\(/gm) ?? [];
      actualTests += matches.length;
    }

    const readmeFiles = readme.match(/\((\d+)\s+файлов тестов\)/);
    const habrFiles = habr.match(/\((\d+)\s+тестовых файлов\)/);
    expect(readmeFiles, "Missing test files count in README.md").not.toBeNull();
    expect(habrFiles, "Missing test files count in docs/HABR_SUBMISSION.md").not.toBeNull();
    expect(Number(readmeFiles![1])).toBe(actualFiles);
    expect(Number(habrFiles![1])).toBe(actualFiles);

    const readmeTotal = readme.match(/(\d+)\s*\/\s*(\d+)\s+пройдено/);
    const readmeCliComment = readme.match(/npm test\s+#\s*(\d+)\s+unit-тест/);
    const habrTotal = habr.match(/(\d+)\s*\/\s*(\d+)\s+пройдено/);
    expect(readmeTotal, "Missing passed/total count in README.md").not.toBeNull();
    expect(readmeCliComment, "Missing unit test count in README.md CLI block").not.toBeNull();
    expect(habrTotal, "Missing passed/total count in docs/HABR_SUBMISSION.md").not.toBeNull();
    expect(Number(readmeTotal![1])).toBe(Number(readmeTotal![2]));
    expect(Number(habrTotal![1])).toBe(Number(habrTotal![2]));
    expect(Number(readmeTotal![1])).toBe(actualTests);
    expect(Number(habrTotal![1])).toBe(actualTests);
    expect(Number(readmeCliComment![1])).toBe(actualTests);
  });

  it("matches Rosstat direct vs indexed product counts (23 + 2) across regions.json, index.html, and THIRD_PARTY_NOTICES.md", () => {
    const directCount = REGIONS_DATASET.products.filter(
      (p) => p.priceSource === "rosstat_direct",
    ).length;
    const indexedCount = REGIONS_DATASET.products.filter(
      (p) => p.priceSource === "rosstat_indexed",
    ).length;
    expect(directCount).toBe(23);
    expect(indexedCount).toBe(2);
    expect(REGIONS_DATASET.meta.directMatchedProducts).toBe(directCount);
    expect(indexHtml).toContain("23 прямые позиции");
    expect(noticesDoc).toContain("23 прямые позиции");
  });

  it("syncs docs/openapi-core.yaml route count (11) across README.md, HABR_SUBMISSION.md, and ROLLOUT_180_DAYS.md", () => {
    const corePaths = openapiCore.match(/^  \/x5\/[^\s:]+:/gm) ?? [];
    expect(corePaths.length).toBe(11);

    for (const [label, doc] of [
      ["README.md", readme],
      ["docs/HABR_SUBMISSION.md", habr],
      ["docs/ROLLOUT_180_DAYS.md", rolloutDoc],
    ] as const) {
      expect(doc, `${label} must reference docs/openapi-core.yaml`).toContain("openapi-core.yaml");
      expect(doc, `${label} must declare 11 FundCore routes`).toMatch(/\b11\s+маршрут/);
    }
  });

  it("syncs hero X5-only costs and 60-second tour label across README.md, HABR_SUBMISSION.md, and index.html", () => {
    const impact = computeFundRegionalImpact(1_000_000);
    const byId = new Map(impact.allRegions.map((r) => [r.regionId, r]));
    const fmt = (n: number) => `${Math.floor(n / 1000)} ${String(n % 1000).padStart(3, "0")}`;

    for (const regionId of ["mo", "pri", "sa", "chu"]) {
      const costStr = fmt(byId.get(regionId)!.fullTableCostRub);
      expect(readme, `README.md missing ${regionId} cost ${costStr}`).toContain(costStr);
      expect(habr, `HABR_SUBMISSION.md missing ${regionId} cost ${costStr}`).toContain(costStr);
    }

    expect(indexHtml).toContain("Тур за 60 секунд");
    expect(readme).not.toContain("Проверка за 2 минуты");
    expect(readme).toContain("60 секунд");
  });
});
