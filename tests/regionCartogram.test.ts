import { describe, expect, it } from "vitest";
import {
  classifyTopUpTier,
  formatShortTopUp,
  getTopUpRub,
  renderRegionCartogramHtml,
  RUSSIA_CARTOGRAM_TILES,
} from "../src/components/regionCartogram";
import { computeFundRegionalImpact, REGIONS_DATASET } from "../src/core/pricing";

describe("Offline 85-region Russia cartogram", () => {
  it("покрывает ровно все 85 субъектов РФ без дублей и коллизий координат (col, row)", () => {
    expect(RUSSIA_CARTOGRAM_TILES).toHaveLength(85);
    expect(REGIONS_DATASET.regions).toHaveLength(85);

    const datasetIds = new Set(REGIONS_DATASET.regions.map((r) => r.id));
    const tileIds = new Set<string>();
    const coords = new Set<string>();

    for (const tile of RUSSIA_CARTOGRAM_TILES) {
      expect(datasetIds.has(tile.id), `Unknown tile id ${tile.id}`).toBe(true);
      expect(tileIds.has(tile.id), `Duplicate tile id ${tile.id}`).toBe(false);
      tileIds.add(tile.id);

      expect(tile.col).toBeGreaterThanOrEqual(1);
      expect(tile.col).toBeLessThanOrEqual(17);
      expect(tile.row).toBeGreaterThanOrEqual(1);
      expect(tile.row).toBeLessThanOrEqual(8);
      const key = `${tile.col}:${tile.row}`;
      expect(coords.has(key), `Overlapping tile coordinate ${key} (${tile.id})`).toBe(false);
      coords.add(key);
    }

    for (const r of REGIONS_DATASET.regions) {
      expect(tileIds.has(r.id), `Missing region ${r.id} (${r.name}) in cartogram`).toBe(true);
    }
  });

  it("корректно классифицирует доплаты для Мордовии (0 ₽), Якутии (+2 357 ₽) и Чукотки (+6 302 ₽)", () => {
    const impact = computeFundRegionalImpact(1_000_000);
    const byId = new Map(impact.allRegions.map((r) => [r.regionId, r]));

    const mo = byId.get("mo")!;
    const sa = byId.get("sa")!;
    const chu = byId.get("chu")!;

    expect(getTopUpRub(mo)).toBe(0);
    expect(classifyTopUpTier(getTopUpRub(mo))).toBe("ok");
    expect(formatShortTopUp(getTopUpRub(mo))).toBe("0 ₽");

    expect(getTopUpRub(sa)).toBe(2357);
    expect(classifyTopUpTier(getTopUpRub(sa))).toBe("high");
    expect(formatShortTopUp(getTopUpRub(sa))).toBe("+2,4к");

    expect(getTopUpRub(chu)).toBe(6302);
    expect(classifyTopUpTier(getTopUpRub(chu))).toBe("critical");
    expect(formatShortTopUp(getTopUpRub(chu))).toBe("+6,3к");
  });

  it("рендерит 85 интерактивных кнопок, подсвечивает выбранный регион и фильтрует по округу", () => {
    const impact = computeFundRegionalImpact(1_000_000);
    const htmlAll = renderRegionCartogramHtml({
      rows: impact.allRegions,
      selectedRegionId: "sa",
    });
    const btnMatches = htmlAll.match(/data-cartogram-region="/g) || [];
    expect(btnMatches).toHaveLength(85);
    expect(htmlAll).toContain('data-cartogram-region="sa"');
    expect(htmlAll).toContain('aria-pressed="true"');
    expect(htmlAll).toContain("Республика Саха (Якутия)");

    const htmlDfoGeo = renderRegionCartogramHtml({
      rows: impact.allRegions,
      selectedRegionId: "chu",
      districtFilter: "ДФО",
      sortMode: "geo",
    });
    expect(htmlDfoGeo).toContain("cg-geo-grid");
    expect(htmlDfoGeo).toContain("is-dimmed");
    expect(htmlDfoGeo).toContain('data-cg-district="ДФО" aria-pressed="true"');
    expect(htmlDfoGeo).toContain('data-cg-sort="geo" aria-pressed="true"');

    const htmlDfoTopup = renderRegionCartogramHtml({
      rows: impact.allRegions,
      selectedRegionId: "chu",
      districtFilter: "ДФО",
      sortMode: "topup",
    });
    const dfoBtns = htmlDfoTopup.match(/data-cartogram-region="/g) || [];
    expect(dfoBtns).toHaveLength(11);
    expect(htmlDfoTopup.indexOf('data-cartogram-region="chu"')).toBeLessThan(
      htmlDfoTopup.indexOf('data-cartogram-region="sa"'),
    );

    // XSS escaping check
    const xssRow = {
      ...impact.allRegions[0],
      regionName: '<img src=x onerror=alert(1)>',
      district: '"ЦФО"',
    };
    const xssHtml = renderRegionCartogramHtml({
      rows: [xssRow],
      selectedRegionId: xssRow.regionId,
    });
    expect(xssHtml).not.toContain("<img src=x");
    expect(xssHtml).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
