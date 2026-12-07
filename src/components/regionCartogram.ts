import type { FundRegionalImpactRow } from "../core/pricing";
import { escapeHtml } from "../core/sanitize";

export type TopUpTier = "ok" | "mid" | "high" | "critical";

export interface CartogramTileSpec {
  id: string;
  short: string;
  col: number; // 1..17 (CSS grid column)
  row: number; // 1..8 (CSS grid row)
}

/**
 * Географически-ориентированная tile-grid картограмма всех 85 субъектов РФ (17×8),
 * от Калининграда (col 1) на западе до Чукотки и Камчатки (col 17) на востоке.
 * Все 85 координат (col, row) уникальны — проверяется в tests/regionCartogram.test.ts.
 */
export const RUSSIA_CARTOGRAM_TILES: readonly CartogramTileSpec[] = [
  // Row 1 — Крайний Север и Арктика
  { id: "mur", short: "МУР", col: 3, row: 1 },
  { id: "ark", short: "АРХ", col: 5, row: 1 },
  { id: "nen", short: "НАО", col: 6, row: 1 },
  { id: "yan", short: "ЯНАО", col: 8, row: 1 },
  { id: "kya", short: "КЯР", col: 11, row: 1 },
  { id: "sa", short: "ЯКТ", col: 14, row: 1 },
  { id: "chu", short: "ЧУК", col: 17, row: 1 },

  // Row 2 — СЗФО, Север Урала/Сибири, Магадан, Камчатка
  { id: "kgd", short: "КГД", col: 1, row: 2 },
  { id: "kr", short: "КАР", col: 3, row: 2 },
  { id: "spe", short: "СПБ", col: 4, row: 2 },
  { id: "vlg", short: "ВЛГ", col: 5, row: 2 },
  { id: "ko", short: "КОМ", col: 6, row: 2 },
  { id: "khm", short: "ХМАО", col: 8, row: 2 },
  { id: "tom", short: "ТОМ", col: 10, row: 2 },
  { id: "irk", short: "ИРК", col: 12, row: 2 },
  { id: "mag", short: "МАГ", col: 15, row: 2 },
  { id: "kam", short: "КАМ", col: 17, row: 2 },

  // Row 3 — Северо-Запад, Верхняя Волга, Урал, Сибирь, Хабаровск
  { id: "psk", short: "ПСК", col: 2, row: 3 },
  { id: "len", short: "ЛЕН", col: 3, row: 3 },
  { id: "ngr", short: "НОВ", col: 4, row: 3 },
  { id: "yar", short: "ЯРО", col: 5, row: 3 },
  { id: "kos", short: "КОС", col: 6, row: 3 },
  { id: "kir", short: "КИР", col: 7, row: 3 },
  { id: "per", short: "ПРМ", col: 8, row: 3 },
  { id: "sve", short: "СВЕ", col: 9, row: 3 },
  { id: "tyu", short: "ТЮМ", col: 10, row: 3 },
  { id: "oms", short: "ОМС", col: 11, row: 3 },
  { id: "nvs", short: "НВС", col: 12, row: 3 },
  { id: "kem", short: "КЕМ", col: 13, row: 3 },
  { id: "amu", short: "АМУ", col: 15, row: 3 },
  { id: "kha", short: "ХАБ", col: 16, row: 3 },
  { id: "sak", short: "САХ", col: 17, row: 3 },

  // Row 4 — Центр, Москва, Поволжье, Южный Урал, Юг Сибири, ДФО
  { id: "smo", short: "СМО", col: 2, row: 4 },
  { id: "tve", short: "ТВЕ", col: 3, row: 4 },
  { id: "mow", short: "МСК", col: 4, row: 4 },
  { id: "mos", short: "МО", col: 5, row: 4 },
  { id: "iva", short: "ИВА", col: 6, row: 4 },
  { id: "niz", short: "НИЖ", col: 7, row: 4 },
  { id: "me", short: "МЭЛ", col: 8, row: 4 },
  { id: "ud", short: "УДМ", col: 9, row: 4 },
  { id: "che", short: "ЧЕЛ", col: 10, row: 4 },
  { id: "kgn", short: "КРГ", col: 11, row: 4 },
  { id: "alt", short: "АЛТ", col: 12, row: 4 },
  { id: "bu", short: "БУР", col: 13, row: 4 },
  { id: "zab", short: "ЗАБ", col: 14, row: 4 },
  { id: "yev", short: "ЕАО", col: 15, row: 4 },
  { id: "pri", short: "ПРИ", col: 16, row: 4 },

  // Row 5 — Черноземье, Средняя Волга, Башкирия, Алтай, Хакасия, Тыва
  { id: "bry", short: "БРЯ", col: 2, row: 5 },
  { id: "klu", short: "КАЛ", col: 3, row: 5 },
  { id: "tul", short: "ТУЛ", col: 4, row: 5 },
  { id: "vla", short: "ВЛА", col: 5, row: 5 },
  { id: "rya", short: "РЯЗ", col: 6, row: 5 },
  { id: "cu", short: "ЧУВ", col: 7, row: 5 },
  { id: "ta", short: "ТАТ", col: 8, row: 5 },
  { id: "ba", short: "БАШ", col: 9, row: 5 },
  { id: "ore", short: "ОРЕ", col: 10, row: 5 },
  { id: "al", short: "РАЛ", col: 12, row: 5 },
  { id: "kk", short: "ХАК", col: 13, row: 5 },
  { id: "ty", short: "ТЫВ", col: 14, row: 5 },

  // Row 6 — Юг ЦФО, Поволжье
  { id: "krs", short: "КУР", col: 2, row: 6 },
  { id: "orl", short: "ОРЛ", col: 3, row: 6 },
  { id: "lip", short: "ЛИП", col: 4, row: 6 },
  { id: "tam", short: "ТАМ", col: 5, row: 6 },
  { id: "mo", short: "МРД", col: 6, row: 6 },
  { id: "pnz", short: "ПНЗ", col: 7, row: 6 },
  { id: "uly", short: "УЛЬ", col: 8, row: 6 },
  { id: "sam", short: "САМ", col: 9, row: 6 },
  { id: "sar", short: "САР", col: 10, row: 6 },

  // Row 7 — Юг РФ (Крым, Белгород, Воронеж, Ростов, Волгоград, Астрахань)
  { id: "sev", short: "СЕВ", col: 1, row: 7 },
  { id: "cri", short: "КРМ", col: 2, row: 7 },
  { id: "bel", short: "БЕЛ", col: 3, row: 7 },
  { id: "vor", short: "ВОР", col: 4, row: 7 },
  { id: "ros", short: "РОС", col: 5, row: 7 },
  { id: "vgg", short: "ВГГ", col: 6, row: 7 },
  { id: "kl", short: "КЛМ", col: 7, row: 7 },
  { id: "ast", short: "АСТ", col: 8, row: 7 },

  // Row 8 — Кубань и Северный Кавказ (ЮФО + СКФО)
  { id: "kda", short: "КРД", col: 2, row: 8 },
  { id: "ad", short: "АДЫ", col: 3, row: 8 },
  { id: "kc", short: "КЧР", col: 4, row: 8 },
  { id: "sta", short: "СТВ", col: 5, row: 8 },
  { id: "kb", short: "КБР", col: 6, row: 8 },
  { id: "se", short: "ОСЕ", col: 7, row: 8 },
  { id: "in", short: "ИНГ", col: 8, row: 8 },
  { id: "ce", short: "ЧЕЧ", col: 9, row: 8 },
  { id: "da", short: "ДАГ", col: 10, row: 8 },
];

export const DISTRICT_ORDER = ["ДФО", "СЗФО", "УФО", "СФО", "ЦФО", "ПФО", "ЮФО", "СКФО"] as const;

export function getTopUpRub(row: Pick<FundRegionalImpactRow, "fullTableCostRub">, nominalRub = 5000): number {
  return Math.max(0, row.fullTableCostRub - nominalRub);
}

export function classifyTopUpTier(topUpRub: number): TopUpTier {
  if (topUpRub <= 0) return "ok";
  if (topUpRub < 1000) return "mid";
  if (topUpRub < 3000) return "high";
  return "critical";
}

export function formatShortTopUp(topUpRub: number): string {
  if (topUpRub <= 0) return "0 ₽";
  if (topUpRub >= 1000) {
    return `+${(topUpRub / 1000).toFixed(1).replace(".", ",")}к`;
  }
  return `+${topUpRub}`;
}

export interface CartogramRenderOptions {
  rows: readonly FundRegionalImpactRow[];
  selectedRegionId: string;
  districtFilter?: string; // "all" or one of DISTRICT_ORDER
  sortMode?: "geo" | "topup";
  nominalRub?: number;
}

export function renderRegionCartogramHtml(options: CartogramRenderOptions): string {
  const nominalRub = options.nominalRub ?? 5000;
  const districtFilter = options.districtFilter || "all";
  const sortMode = options.sortMode || "geo";
  const byId = new Map<string, FundRegionalImpactRow>();
  for (const r of options.rows) byId.set(r.regionId, r);

  const selectedRow = byId.get(options.selectedRegionId) || options.rows[0];
  const selectedTopUp = selectedRow ? getTopUpRub(selectedRow, nominalRub) : 0;
  const selectedCoveragePct =
    selectedRow && selectedRow.fullTableCostRub > 0
      ? Math.min(100, Math.round((nominalRub / selectedRow.fullTableCostRub) * 100))
      : 100;

  let okCount = 0;
  let midCount = 0;
  let highCount = 0;
  let criticalCount = 0;
  for (const r of options.rows) {
    const tier = classifyTopUpTier(getTopUpRub(r, nominalRub));
    if (tier === "ok") okCount += 1;
    else if (tier === "mid") midCount += 1;
    else if (tier === "high") highCount += 1;
    else criticalCount += 1;
  }

  const filterChips = [
    { key: "all", label: `Все (${options.rows.length})` },
    ...DISTRICT_ORDER.map((d) => ({
      key: d,
      label: d,
    })),
  ]
    .map(
      (c) =>
        `<button type="button" class="cg-chip ${districtFilter === c.key ? "active" : ""}" data-cg-district="${escapeHtml(c.key)}" aria-pressed="${districtFilter === c.key ? "true" : "false"}">${escapeHtml(c.label)}</button>`,
    )
    .join("");

  const renderTileButton = (spec: CartogramTileSpec, row: FundRegionalImpactRow, useGridPos: boolean): string => {
    const topUp = getTopUpRub(row, nominalRub);
    const tier = classifyTopUpTier(topUp);
    const isSelected = row.regionId === options.selectedRegionId;
    const isDimmed = districtFilter !== "all" && row.district !== districtFilter;
    const posStyle = useGridPos ? `grid-column:${spec.col};grid-row:${spec.row};` : "";
    const noX5 = !row.hasX5;
    const title = `${row.regionName} (${row.district}): стол ${row.fullTableCostRub.toLocaleString("ru-RU")} ₽ · доплата ${
      topUp > 0 ? `+${topUp.toLocaleString("ru-RU")} ₽` : "0 ₽ (хватает)"
    }${noX5 ? " · нет сетей X5" : ""}`;
    return `
      <button
        type="button"
        class="cg-tile cg-tier-${tier}${isSelected ? " is-selected" : ""}${isDimmed ? " is-dimmed" : ""}"
        style="${posStyle}"
        data-cartogram-region="${escapeHtml(row.regionId)}"
        aria-pressed="${isSelected ? "true" : "false"}"
        aria-label="${escapeHtml(title)}"
        title="${escapeHtml(title)}"
      >
        <span class="cg-code">${escapeHtml(spec.short)}${noX5 ? `<span class="cg-nox5" aria-hidden="true">·</span>` : ""}</span>
        <span class="cg-val">${escapeHtml(formatShortTopUp(topUp))}</span>
      </button>
    `;
  };

  const nominalFmt = nominalRub.toLocaleString("ru-RU");
  let gridHtml = "";
  if (sortMode === "topup") {
    const filteredSpecs = RUSSIA_CARTOGRAM_TILES.filter((spec) => {
      const r = byId.get(spec.id);
      if (!r) return false;
      return districtFilter === "all" || r.district === districtFilter;
    }).sort((a, b) => {
      const ra = byId.get(a.id);
      const rb = byId.get(b.id);
      return (rb?.fullTableCostRub ?? 0) - (ra?.fullTableCostRub ?? 0);
    });
    const listLabel =
      districtFilter === "all"
        ? "Регионы РФ по убыванию доплаты"
        : `Регионы округа ${districtFilter} по убыванию доплаты`;
    gridHtml = `
      <div class="cg-list-grid" role="group" aria-label="${escapeHtml(listLabel)}">
        ${filteredSpecs
          .map((spec) => {
            const r = byId.get(spec.id);
            return r ? renderTileButton(spec, r, false) : "";
          })
          .join("")}
      </div>
    `;
  } else {
    const geoLabel =
      districtFilter === "all"
        ? "Географическая картограмма 85 регионов РФ"
        : `Географическая картограмма РФ (выделен округ ${districtFilter})`;
    gridHtml = `
      <div class="cg-geo-grid" role="group" aria-label="${escapeHtml(geoLabel)}">
        ${RUSSIA_CARTOGRAM_TILES.map((spec) => {
          const r = byId.get(spec.id);
          return r ? renderTileButton(spec, r, true) : "";
        }).join("")}
      </div>
    `;
  }

  const selectedBanner = selectedRow
    ? `
      <div class="cg-selected-bar" id="cg-selected-summary">
        <div style="min-width:0;flex:1 1 220px;">
          <b>${escapeHtml(selectedRow.regionName)}</b>
          <span class="x5-sub">(${escapeHtml(selectedRow.district)}${selectedRow.hasX5 ? "" : " · нет сетей X5"})</span>
          <div class="x5-sub" style="margin-top:2px;">
            Полный стол (25 поз.): <b>${selectedRow.fullTableCostRub.toLocaleString("ru-RU")}\u00a0₽</b> ·
            Доплата к ${nominalFmt}\u00a0₽: <b style="color:${selectedTopUp > 0 ? "#b91c1c" : "#15803d"};">${
              selectedTopUp > 0 ? `+${selectedTopUp.toLocaleString("ru-RU")}\u00a0₽` : "0\u00a0₽ (хватает)"
            }</b> ·
            Покрытие ${nominalFmt}\u00a0₽: <b>${selectedCoveragePct}%</b> (${selectedRow.itemsPer5000Cert}/25 поз.)
          </div>
        </div>
        <a class="btn-secondary" href="./index.html?r=${encodeURIComponent(selectedRow.regionId)}&b=${encodeURIComponent(String(nominalRub))}" style="padding:5px 10px;font-size:12px;text-decoration:none;white-space:nowrap;">Открыть в конструкторе →</a>
      </div>
    `
    : "";

  return `
    <div class="cg-header">
      <div style="min-width:0;flex:1 1 240px;">
        <b style="font-size:14px;">Интерактивная картограмма 85 регионов РФ · доплата до равного стола</b>
        <div class="x5-sub" style="font-size:12px;margin-top:2px;">Нажмите на любой регион — он подставится в калькулятор доплаты ниже. Автономная офлайн-сетка (0 внешних запросов).</div>
      </div>
      <div class="cg-sort-group" role="group" aria-label="Режим отображения карты">
        <button type="button" class="cg-chip ${sortMode === "geo" ? "active" : ""}" data-cg-sort="geo" aria-pressed="${sortMode === "geo" ? "true" : "false"}">Карта РФ</button>
        <button type="button" class="cg-chip ${sortMode === "topup" ? "active" : ""}" data-cg-sort="topup" aria-pressed="${sortMode === "topup" ? "true" : "false"}">По доплате ↓</button>
      </div>
    </div>

    <div class="cg-legend" aria-label="Легенда доплаты к ${escapeHtml(nominalFmt)} ₽">
      <span class="cg-leg-item"><i class="cg-swatch cg-tier-ok"></i>0 ₽ (${okCount})</span>
      <span class="cg-leg-item"><i class="cg-swatch cg-tier-mid"></i>+1..999 ₽ (${midCount})</span>
      <span class="cg-leg-item"><i class="cg-swatch cg-tier-high"></i>+1 000..2 999 ₽ (${highCount})</span>
      <span class="cg-leg-item"><i class="cg-swatch cg-tier-critical"></i>≥ +3 000 ₽ (${criticalCount})</span>
      <span class="cg-leg-item"><span class="cg-nox5-dot">·</span>нет сетей X5</span>
    </div>

    <div class="cg-filters" role="group" aria-label="Фильтр по федеральному округу">
      ${filterChips}
    </div>

    ${selectedBanner}
    ${gridHtml}
  `;
}
