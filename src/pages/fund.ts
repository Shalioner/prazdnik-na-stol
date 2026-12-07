import {
  attachChartTooltipDelegation,
  renderAbForestPlotSvg,
  renderCumulativeGrowthSvg,
  renderDailyTrendSvg,
  renderDonationTiersChartSvg,
  renderExecutiveImpactBarsSvg,
  renderExecutiveRosstatBarsSvg,
  renderPeriodBarsChartSvg,
  renderRetentionCurveSvg,
  renderRosstatRangeComparisonSvg,
  renderSpcControlChartSvg,
  renderUnitConsistentFunnelSvg,
} from "../components/analyticsCharts";
import { renderImpactStatusBadge, renderImpactTrailCard } from "../components/impactTrailView";
import { mountCardLinkWidget } from "../components/cardLinkWidget";
import { renderRegionCartogramHtml } from "../components/regionCartogram";
import { startInteractiveTour } from "../components/tour";
import {
  buildDemoCoordinatorPack,
  buildOrganizerReportCsv,
  buildOrganizerReportJson,
  buildPilotSimulationAnalytics,
  DONATION_CHANNEL_LABELS,
  GAME_LABELS,
  inferChannelFromSource,
  mergeCoordinatorReports,
  type CoordinatorJsonInput,
} from "../core/analytics";
import { computeCupedMde } from "../core/analyticsStats";
import { CAMPAIGNS, CHAIN_LABELS } from "../core/catalogs";
import { buildImpactSummary, buildImpactTrail, resolveEffectiveImpactStatus } from "../core/impactTrail";
import {
  createIsolatedMemoryTransport,
  runOfdIntegrationStand,
  type OfdStandRunReport,
} from "../core/ofdMockStand";
import {
  formatPilotSurveyClipboardText,
  PILOT_SURVEY_DISCLAIMER,
  PILOT_SURVEY_QUESTIONS,
} from "../core/pilotSurvey";
import {
  buildDemoReceiptReconcileCsv,
  buildEmptyReceiptReconcileTemplateCsv,
  exportReconcileReportCsv,
  MAX_RECONCILE_CSV_BYTES,
  reconcileReceiptsCsv,
  type ReceiptReconcileReport,
} from "../core/receiptReconcile";
import {
  buildDemoStorePriceCsv,
  buildEmptyStorePriceTemplateCsv,
  buildHolidayBasket,
  computeFundRegionalImpact,
  computeRegionalStressTest,
  computeRegionalTopUpPlan,
  fundImpactToCsv,
  loadCustomPriceOverride,
  parseCustomPricesCsv,
  REGIONS_DATASET,
  saveCustomPriceOverride,
} from "../core/pricing";
import { escapeHtml } from "../core/sanitize";
import { playSfx } from "../core/sound";
import { bucketUnitLabel, formatMskDateInput, resolveAdminDateRange } from "../core/timeWindow";
import { apiClient } from "../core/transport";
import type {
  AdminAnalyticsSnapshot,
  AdminDataMode,
  AdminDateRange,
  AdminRangePreset,
  AdminViewTab,
  DonationChannelKey,
  ImpactStatus,
  ImpactTrailRecord,
  QrAuditEventType,
} from "../core/types";
import { DEMO_CONDITIONS_DISCLAIMER, PARTNERS_CONFIG } from "../data/partners";
import { initX5Shell, attachSlidingPill } from "../game/shell";
import { loadLearnProgress } from "../learn/engine";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const toastEl = byId("fund-toast");
let toastTimer: number | null = null;
function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 3200);
}

// Section 5: Live Rosstat regional & EDLP comparison (moved from holiday.html)
const metaEl = document.getElementById("fund-rosstat-meta");
if (metaEl) {
  metaEl.textContent = `${REGIONS_DATASET.meta.source} (срез ${REGIONS_DATASET.meta.updatedAt}, ${REGIONS_DATASET.meta.regionsCount} субъектов, ${REGIONS_DATASET.meta.productsCount} товаров)`;
}
const chainsSourceEl = document.getElementById("fund-chains-source-note");
if (chainsSourceEl && REGIONS_DATASET.meta.chainsSource) {
  chainsSourceEl.textContent = REGIONS_DATASET.meta.chainsSource;
}

const defaultDiet = { household: "family_kids" as const, gentleDiet: false, noSugar: false, noOven: false };
const cmpPairs = [
  { key: "south", regionId: "kda", settlement: "village" as const },
  { key: "north", regionId: "sa", settlement: "city" as const },
  { key: "mow", regionId: "mow", settlement: "megapolis" as const },
];
function renderFundRegionComparisons() {
  for (const c of cmpPairs) {
    const b = buildHolidayBasket({
      regionId: c.regionId,
      settlement: c.settlement,
      budget: 5000,
      x5CharityDiscount: false,
      diet: defaultDiet,
      customPrices: null,
    });
    const valEl = document.getElementById(`fund-cmp-${c.key}`);
    const edlpEl = document.getElementById(`fund-cmp-${c.key}-edlp`);
    if (valEl) {
      valEl.textContent = `${b.items.length} поз. · ${b.dishes.length} блюд · ${b.totalFinal.toLocaleString("ru-RU")} ₽ (индекс ×${b.region.priceIndex})`;
    }
    if (edlpEl) {
      edlpEl.textContent = `Ориентир дискаунтера «Чижик» (оценочно −14%): ${b.totalEdlp.toLocaleString("ru-RU")} ₽ (экономия ~${b.savedByEdlpPct}%)`;
    }
  }
}
renderFundRegionComparisons();

// Section 5b: Regional top-up calculator & 85-region impact across all 85 regions (real Rosstat 10-2026)
let activeFundBudget = 1_000_000;
let activeTopUpRegionId = "sa";
let activeTopUpFamilies = 100;
let activeStressPreset: "base" | "shock10" | "shock20" | "no_chicken" = "base";
let activeCartogramDistrict = "all";
let activeCartogramSort: "geo" | "topup" = "geo";
let latestRegionalImpactRows = computeFundRegionalImpact(1_000_000).allRegions;

function renderRegionalCartogram() {
  const host = document.getElementById("fund-region-cartogram");
  if (!host) return;
  host.innerHTML = renderRegionCartogramHtml({
    rows: latestRegionalImpactRows,
    selectedRegionId: activeTopUpRegionId,
    districtFilter: activeCartogramDistrict,
    sortMode: activeCartogramSort,
    nominalRub: 5000,
  });
}

function initTopUpRegionOptions() {
  const sel = document.getElementById("fund-topup-region") as HTMLSelectElement | null;
  if (!sel || sel.options.length > 0) return;
  const sorted = [...REGIONS_DATASET.regions].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  sel.innerHTML = sorted
    .map(
      (r) =>
        `<option value="${escapeHtml(r.id)}"${r.id === activeTopUpRegionId ? " selected" : ""}>${escapeHtml(r.name)} (${r.chains.length > 0 ? "X5" : "без X5"})</option>`,
    )
    .join("");
}

function renderRegionalTopUpCalculator() {
  initTopUpRegionOptions();
  const plan = computeRegionalTopUpPlan(activeTopUpRegionId, activeTopUpFamilies, activeFundBudget, 5000);
  const withoutEl = document.getElementById("fund-topup-without");
  const withEl = document.getElementById("fund-topup-with");
  const fmt = (n: number) => n.toLocaleString("ru-RU");

  if (withoutEl) {
    const gapLine =
      plan.topUpPerFamilyRub > 0
        ? `<div style="color:#b91c1c;font-weight:800;">Дефицит на 1 семью: −${fmt(plan.topUpPerFamilyRub)}&nbsp;₽ (не хватает до полного стола)</div>`
        : `<div style="color:#15803d;font-weight:800;">Дефицита нет: запас +${fmt(plan.surplusPerFamilyRub)}&nbsp;₽ на 1 семью</div>`;
    withoutEl.innerHTML = `
      <div style="font-size:18px;font-weight:900;color:var(--x5-ink);margin-bottom:4px;">${fmt(plan.fixedCertsOnBudget)} сертификатов на ${fmt(plan.fundBudgetRub)}&nbsp;₽</div>
      <div>В регионе <b>${escapeHtml(plan.regionName)}</b> на 5&nbsp;000&nbsp;₽ семья купит <b>${plan.itemsPerFixedCert} из ${plan.totalCatalogItems} поз.</b> (~${plan.coveragePctOnFixedCert}% полного стола стоимостью ${fmt(plan.fullTableCostRub)}&nbsp;₽).</div>
      ${gapLine}
      <div class="x5-sub" style="margin-top:4px;">На ${fmt(plan.familiesCount)} семей без доплаты: ${fmt(plan.totalFixedCertBudgetForNFamiliesRub)}&nbsp;₽.</div>
    `;
  }

  if (withEl) {
    const byRealCost = plan.fullTableCostRub > 0 ? Math.floor(plan.fundBudgetRub / plan.fullTableCostRub) : 0;
    const headlineLine =
      plan.topUpPerFamilyRub > 0
        ? `${fmt(plan.equalTablesOnBudget)} равных полных столов на ${fmt(plan.fundBudgetRub)}&nbsp;₽`
        : `${fmt(plan.equalTablesOnBudget)} сертификатов по 5&nbsp;000&nbsp;₽ (по себест. стола — ${fmt(byRealCost)})`;
    const formulaLine =
      plan.topUpPerFamilyRub > 0
        ? `<b>${fmt(plan.fullTableCostRub)} − 5&nbsp;000 = +${fmt(plan.topUpPerFamilyRub)}&nbsp;₽</b> доплаты на 1 семью`
        : `<b>0&nbsp;₽ доплаты</b> (стол ${fmt(plan.fullTableCostRub)}&nbsp;₽ полностью покрыт сертификатом 5&nbsp;000&nbsp;₽)`;
    withEl.innerHTML = `
      <div style="font-size:18px;font-weight:900;color:#15803d;margin-bottom:4px;">${headlineLine}</div>
      <div>${formulaLine}</div>
      <div>Доплата фонда на <b>${fmt(plan.familiesCount)} семей</b>: <b>+${fmt(plan.totalTopUpForNFamiliesRub)}&nbsp;₽</b> (итого ${fmt(plan.totalEqualTableBudgetForNFamiliesRub)}&nbsp;₽ с базовым номиналом).</div>
      <div class="x5-sub" style="margin-top:4px;">Присутствие сетей X5 в регионе: ${plan.hasX5 ? "есть («Пятёрочка» / «Перекрёсток»)" : "нет сетей X5 — ориентир для локальных партнёров БФ «Выручаем»"}.</div>
    `;
  }

  document.querySelectorAll<HTMLButtonElement>("[data-topup-families]").forEach((btn) => {
    const val = Number(btn.dataset.topupFamilies || 0);
    btn.className = val === activeTopUpFamilies ? "btn-primary" : "btn-secondary";
  });

  renderRegionalStressTest();
}

function renderRegionalStressTest() {
  const resultEl = document.getElementById("fund-stress-result");
  if (!resultEl) return;
  const presetParams =
    activeStressPreset === "shock10"
      ? { priceShockPct: 10, unavailableIds: [] }
      : activeStressPreset === "shock20"
        ? { priceShockPct: 20, unavailableIds: [] }
        : activeStressPreset === "no_chicken"
          ? { priceShockPct: 0, unavailableIds: ["chicken"] }
          : { priceShockPct: 0, unavailableIds: [] };

  const st = computeRegionalStressTest({
    regionId: activeTopUpRegionId,
    familiesCount: activeTopUpFamilies,
    fundBudgetRub: activeFundBudget,
    certNominalRub: 5000,
    ...presetParams,
  });

  document.querySelectorAll<HTMLButtonElement>("[data-stress-preset]").forEach((btn) => {
    const key = btn.dataset.stressPreset;
    btn.className = key === activeStressPreset ? "btn-primary" : "btn-secondary";
  });

  const fmt = (n: number) => n.toLocaleString("ru-RU");
  const deltaBadge =
    st.deltaPerFamilyRub > 0
      ? `<span style="color:#b45309;font-weight:800;">+${fmt(st.deltaPerFamilyRub)} ₽/семья</span>`
      : `<span style="color:#15803d;font-weight:800;">базовый уровень</span>`;
  const extraLine =
    st.extraFundNeededForNFamiliesRub > 0
      ? `Чтобы удержать <b>100% стола на ${fmt(st.familiesCount)} семей</b> в этом сценарии, фонду понадобится дополнительно <b>+${fmt(st.extraFundNeededForNFamiliesRub)} ₽</b> (доплата на 1 семью: <b>${fmt(st.stressedTopUpPerFamilyRub)} ₽</b> вместо ${fmt(st.baseTopUpPerFamilyRub)} ₽).`
      : `При этом сценарии в регионе <b>${escapeHtml(st.regionName)}</b> номинал 5&nbsp;000&nbsp;₽ сохраняет полный стол без дополнительной доплаты.`;
  const lostLine =
    st.familiesLostWithoutExtraBudget > 0
      ? `Без индексации бюджета ${fmt(st.fundBudgetRub)} ₽ закроет на <b>${fmt(st.familiesLostWithoutExtraBudget)} полн. столов меньше</b> (${fmt(st.baseEqualTablesOnBudget)} → ${fmt(st.stressedEqualTablesOnBudget)}).`
      : `Охват фиксированного бюджета ${fmt(st.fundBudgetRub)} ₽ сохраняется (${fmt(st.stressedEqualTablesOnBudget)} полн. столов).`;

  resultEl.innerHTML = `
    <div><b>${escapeHtml(st.regionName)}</b> · Стол 25 поз.: <b>${fmt(st.stressedFullTableCostRub)} ₽</b> (база ${fmt(st.baseFullTableCostRub)} ₽ · ${deltaBadge})</div>
    <div>${extraLine}</div>
    <div>${lostLine} По РФ доплата к 5&nbsp;000&nbsp;₽ нужна в <b>${st.regionsNeedingTopUpStressed} из 85</b> субъектов (в базе: ${st.regionsNeedingTopUpBase}).</div>
    ${st.substitutionNote ? `<div class="x5-sub" style="color:#8a4b08;">${escapeHtml(st.substitutionNote)}</div>` : ""}
  `;
}

function renderFundImpact(budgetRub: number) {
  activeFundBudget = budgetRub;
  const summary = computeFundRegionalImpact(budgetRub);
  const activeCsv = loadCustomPriceOverride();
  const medianNote = document.getElementById("fund-impact-median-note");
  const fixedCertsCount = Math.floor(budgetRub / 5000);
  if (medianNote) {
    const csvSuffix = activeCsv ? ` · Прайс «${activeCsv.fileName}» (только конструктор)` : "";
    medianNote.textContent = `Бюджет ${budgetRub.toLocaleString("ru-RU")} ₽ = ${fixedCertsCount.toLocaleString("ru-RU")} серт. по 5 000 ₽ · Медиана стола (Росстат, ${summary.dataPeriod}): ${summary.medianTableCostRub.toLocaleString("ru-RU")} ₽ (~${summary.familiesAtMedian} полн. столов)${csvSuffix}`;
  }
  const renderRows = (rows: typeof summary.mostAffordable) =>
    rows
      .map((r) => {
        const topUpRub = Math.max(0, r.fullTableCostRub - 5000);
        const topUpBadge =
          topUpRub > 0
            ? `<span style="color:#b45309;font-weight:700;">+${topUpRub.toLocaleString("ru-RU")}&nbsp;₽ к 5 000 ₽</span>`
            : `<span style="color:#15803d;font-weight:700;">5 000 ₽ хватает полностью</span>`;
        return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.08);">
            <span><b>${escapeHtml(r.regionName)}</b> <span class="x5-sub">(${r.fullTableCostRub.toLocaleString("ru-RU")}&nbsp;₽ · ${r.hasX5 ? "X5" : "без X5"} · ${topUpBadge})</span></span>
            <b style="white-space:nowrap;">${r.familiesCoveredByRealCost} полн. столов</b>
          </div>`;
      })
      .join("");
  const affEl = document.getElementById("fund-impact-affordable");
  const expEl = document.getElementById("fund-impact-expensive");
  if (affEl) affEl.innerHTML = renderRows(summary.mostAffordable);
  if (expEl) expEl.innerHTML = renderRows(summary.mostExpensive);

  document.querySelectorAll<HTMLButtonElement>("[data-fund-budget]").forEach((btn) => {
    const val = Number(btn.dataset.fundBudget || 0);
    btn.className = val === budgetRub ? "btn-primary" : "btn-secondary";
  });
  latestRegionalImpactRows = summary.allRegions;
  renderRegionalCartogram();
  renderRegionalTopUpCalculator();
}
renderFundImpact(1_000_000);

document.getElementById("fund-region-cartogram")?.addEventListener("click", (ev) => {
  const host = document.getElementById("fund-region-cartogram");
  const target = ev.target as HTMLElement | null;
  if (!target || !host) return;

  const restoreFocus = (selector: string) => {
    const el = host.querySelector<HTMLElement>(selector);
    if (el) el.focus({ preventScroll: true });
  };

  const regionBtn = target.closest<HTMLButtonElement>("[data-cartogram-region]");
  if (regionBtn?.dataset.cartogramRegion) {
    activeTopUpRegionId = regionBtn.dataset.cartogramRegion;
    const sel = document.getElementById("fund-topup-region") as HTMLSelectElement | null;
    if (sel) sel.value = activeTopUpRegionId;
    renderRegionalCartogram();
    renderRegionalTopUpCalculator();
    restoreFocus(`[data-cartogram-region="${CSS.escape(activeTopUpRegionId)}"]`);
    playSfx("click");
    return;
  }

  const distBtn = target.closest<HTMLButtonElement>("[data-cg-district]");
  if (distBtn?.dataset.cgDistrict) {
    activeCartogramDistrict = distBtn.dataset.cgDistrict;
    renderRegionalCartogram();
    restoreFocus(`[data-cg-district="${CSS.escape(activeCartogramDistrict)}"]`);
    playSfx("click");
    return;
  }

  const sortBtn = target.closest<HTMLButtonElement>("[data-cg-sort]");
  if (sortBtn?.dataset.cgSort === "geo" || sortBtn?.dataset.cgSort === "topup") {
    activeCartogramSort = sortBtn.dataset.cgSort;
    renderRegionalCartogram();
    restoreFocus(`[data-cg-sort="${CSS.escape(activeCartogramSort)}"]`);
    playSfx("click");
  }
});

document.getElementById("fund-topup-region")?.addEventListener("change", (ev) => {
  const val = (ev.target as HTMLSelectElement).value;
  if (val) {
    activeTopUpRegionId = val;
    renderRegionalCartogram();
    renderRegionalTopUpCalculator();
    playSfx("click");
  }
});

const familiesInp = document.getElementById("fund-topup-families") as HTMLInputElement | null;
familiesInp?.addEventListener("input", () => {
  const raw = Number(familiesInp.value);
  if (Number.isFinite(raw) && raw >= 1) {
    activeTopUpFamilies = Math.min(100_000, Math.round(raw));
    renderRegionalTopUpCalculator();
  }
});
familiesInp?.addEventListener("change", () => {
  const raw = Number(familiesInp.value);
  const clamped = Number.isFinite(raw) && raw >= 1 ? Math.min(100_000, Math.round(raw)) : activeTopUpFamilies;
  activeTopUpFamilies = clamped;
  familiesInp.value = String(clamped);
  renderRegionalTopUpCalculator();
});

document.querySelectorAll<HTMLButtonElement>("[data-topup-families]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const val = Number(btn.dataset.topupFamilies || 100);
    activeTopUpFamilies = val;
    const inp = document.getElementById("fund-topup-families") as HTMLInputElement | null;
    if (inp) inp.value = String(val);
    renderRegionalTopUpCalculator();
    playSfx("click");
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-stress-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.stressPreset;
    if (key === "base" || key === "shock10" || key === "shock20" || key === "no_chicken") {
      activeStressPreset = key;
      renderRegionalStressTest();
      playSfx("click");
    }
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-fund-budget]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const val = Number(btn.dataset.fundBudget || 1_000_000);
    renderFundImpact(val);
    playSfx("click");
  });
});

document.getElementById("btn-export-fund-impact-csv")?.addEventListener("click", () => {
  const summary = computeFundRegionalImpact(activeFundBudget);
  const csv = fundImpactToCsv(summary);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `x5-rosstat-85-regions-impact-${activeFundBudget}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("Выгружен CSV по 85 регионам (Росстат, октябрь 2026)");
});

// Section 5c: Client-side CSV price override (0 backend, instant 1-click demo + file upload)
let adminMonitorReady = false;
function refreshCustomCsvStatus() {
  const active = loadCustomPriceOverride();
  const statusEl = document.getElementById("fund-csv-status");
  const resetBtn = document.getElementById("btn-reset-custom-csv") as HTMLButtonElement | null;
  if (active) {
    if (statusEl) {
      statusEl.textContent = `Активен локальный прайс «${active.fileName}» (${active.matchedCount} поз., ${active.uploadedAt}) для конструктора; карта 85 регионов не меняется.`;
    }
    if (resetBtn) resetBtn.style.display = "inline-flex";
  } else {
    if (statusEl) {
      statusEl.textContent = "Активны цены Росстата (окт. 2026). Свой CSV пересчитает конструктор, не меняя карту 85 регионов.";
    }
    if (resetBtn) resetBtn.style.display = "none";
  }
  renderFundRegionComparisons();
  renderFundImpact(activeFundBudget);
  if (adminMonitorReady) {
    void renderAdminMonitor();
  }
}
refreshCustomCsvStatus();

document.getElementById("btn-load-demo-csv")?.addEventListener("click", () => {
  const res = parseCustomPricesCsv(buildDemoStorePriceCsv(), "demo-5ka-kazan-minus12.csv");
  if (res.ok && res.override) {
    saveCustomPriceOverride(res.override);
    refreshCustomCsvStatus();
    playSfx("click");
    showToast(`Загружен демо-прайс магазина: ${res.override.matchedCount} товаров`);
  }
});

document.getElementById("btn-dl-csv-template")?.addEventListener("click", () => {
  const csv = buildEmptyStorePriceTemplateCsv();
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "store-price-template.csv";
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("Пустой шаблон CSV скачан — впишите цены вашего магазина и загрузите обратно");
});

document.getElementById("fund-csv-file")?.addEventListener("change", async (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > 256 * 1024) {
    input.value = "";
    showToast("CSV-файл превышает допустимый размер 256 КБ");
    return;
  }
  const text = await file.text();
  const res = parseCustomPricesCsv(text, file.name);
  input.value = "";
  if (res.ok && res.override) {
    saveCustomPriceOverride(res.override);
    refreshCustomCsvStatus();
    showToast(`Применён прайс «${res.override.fileName}»: ${res.override.matchedCount} поз.`);
  } else {
    showToast(res.error || "Не удалось прочитать CSV-файл");
  }
});

document.getElementById("btn-reset-custom-csv")?.addEventListener("click", () => {
  saveCustomPriceOverride(null);
  refreshCustomCsvStatus();
  playSfx("click");
  showToast("Возвращены официальные цены Росстата (октябрь 2026)");
});

const isFundCoreOnly = import.meta.env.VITE_FUNDCORE_ONLY === "1";

function initIframeRegionOptions() {
  const sel = document.getElementById("fund-iframe-region") as HTMLSelectElement | null;
  if (!sel || sel.options.length > 0) return;
  const sorted = [...REGIONS_DATASET.regions].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  sel.innerHTML =
    `<option value="">По умолчанию (Москва)</option>` +
    sorted
      .map(
        (r) =>
          `<option value="${escapeHtml(r.id)}"${r.id === "sa" ? " selected" : ""}>${escapeHtml(r.name)} (${escapeHtml(r.id)})</option>`,
      )
      .join("");
}

function sanitizeIframeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(trimmed);
    const isLocalHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalHost)) {
      return "https://shalioner.github.io/prazdnik-na-stol";
    }
    if (!parsed.hostname || parsed.hostname.startsWith(".") || parsed.hostname.includes("..")) {
      return "https://shalioner.github.io/prazdnik-na-stol";
    }
    const cleanPath = parsed.pathname.replace(/\/(holiday|index)\.html$/i, "").replace(/\/+$/, "");
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return "https://shalioner.github.io/prazdnik-na-stol";
  }
}

function buildIframeSnippet(): string {
  initIframeRegionOptions();
  const regEl = document.getElementById("fund-iframe-region") as HTMLSelectElement | null;
  const budEl = document.getElementById("fund-iframe-budget") as HTMLInputElement | null;
  const modeEl = document.getElementById("fund-iframe-mode") as HTMLSelectElement | null;
  const baseEl = document.getElementById("fund-iframe-base-url") as HTMLInputElement | null;
  const params = new URLSearchParams({ embed: "1" });
  const rVal = (regEl?.value || "").trim();
  if (rVal) params.set("r", rVal);
  const bNum = Number(budEl?.value || 5000);
  if (Number.isFinite(bNum) && bNum >= 100 && bNum <= 500_000) {
    params.set("b", String(Math.round(bNum)));
  }
  const mVal = modeEl?.value === "donor" ? "donor" : "beneficiary";
  params.set("mode", mVal);
  const baseUrl = sanitizeIframeBaseUrl(baseEl?.value || "https://shalioner.github.io/prazdnik-na-stol");
  return `<iframe\n  src="${baseUrl}/holiday.html?${params.toString()}"\n  title="X5 Выручаем — Праздник на стол"\n  width="100%"\n  height="760"\n  style="border:0;border-radius:20px;box-shadow:0 8px 30px rgba(0,0,0,0.08)"\n  loading="lazy"\n></iframe>`;
}

let currentIframeCode = buildIframeSnippet();

function refreshIframeSnippet() {
  currentIframeCode = buildIframeSnippet();
  const el = document.getElementById("fund-iframe-code");
  if (el) el.textContent = currentIframeCode;
}

const campaignJson = JSON.stringify(
  {
    platform: "x5-vyruchaem-engine-v2",
    privacy: "0-PII (152-ФЗ)",
    chains: Object.keys(CHAIN_LABELS),
    chainsSource: REGIONS_DATASET.meta.chainsSource,
    partners: PARTNERS_CONFIG.map((p) => ({
      id: p.id,
      name: p.name,
      participates: p.participates,
      charityPercentDemo: p.charityPercent,
      note: DEMO_CONDITIONS_DISCLAIMER,
    })),
    rolloutDays: 180,
    campaigns: CAMPAIGNS,
  },
  null,
  2,
);

refreshIframeSnippet();
byId("fund-campaign-json").textContent = campaignJson;

["fund-iframe-region", "fund-iframe-budget", "fund-iframe-mode", "fund-iframe-base-url"].forEach((id) => {
  const ctrl = document.getElementById(id);
  ctrl?.addEventListener("change", refreshIframeSnippet);
  ctrl?.addEventListener("input", refreshIframeSnippet);
});

byId("btn-copy-iframe").onclick = async () => {
  try {
    await navigator.clipboard.writeText(currentIframeCode);
  } catch {
    // ignore clipboard errors in headless mode
  }
  playSfx("click");
  showToast("Код iframe скопирован");
};

byId("btn-copy-campaign-json").onclick = async () => {
  try {
    await navigator.clipboard.writeText(campaignJson);
  } catch {
    // ignore
  }
  playSfx("click");
  showToast("Конфигурация JSON скопирована");
};

const shell = await initX5Shell({
  activePage: "fund",
});

// --- Section 0: Organizer Two-Tab Monitoring Dashboard (Fund View vs Analyst Methodology) ---
let adminMode: AdminDataMode = "live";
let adminViewTab: AdminViewTab = "fund";
let activeRange: AdminDateRange = { preset: "1m" };
let importedFiles: CoordinatorJsonInput[] | null = null;
let importedSnapshot: AdminAnalyticsSnapshot | null = null;
let currentAdminSnapshot: AdminAnalyticsSnapshot | null = null;
let selectedAdminImpactHash: string | null = null;
let liveImpactOverrides: Record<string, ImpactStatus> = {};

attachSlidingPill(document.querySelector<HTMLElement>(".admin-view-tabs"), "button", "active");
attachSlidingPill(document.querySelector<HTMLElement>(".admin-mode-bar"), "button", "active");

const CHAIN_COLORS: Record<string, string> = {
  "5ka": "#3fa535",
  perekrestok: "#166534",
  chizhik: "#eab308",
};

const QR_EVENT_BADGES: Record<QrAuditEventType, { label: string; cls: string }> = {
  issued: { label: "Выпущен", cls: "" },
  redeemed: { label: "Погашен (200)", cls: "" },
  revoked: { label: "Отозван", cls: "warn" },
  blocked_410: { label: "Блок (410 Gone)", cls: "danger" },
};

function downloadTextFile(content: string, fileName: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

function mergeLearnIntoLiveSnapshot(snap: AdminAnalyticsSnapshot): AdminAnalyticsSnapshot {
  const lp = loadLearnProgress();
  const learnStepsCompleted = lp.completedStepIds.length;
  const learnModulesCompleted = lp.completedModuleIds.length;
  const shelfInspectorPlays = lp.shelfGamePlays;
  const shelfInspectorBestScore = lp.shelfGameBestScore;

  const nextPlaysByGame: Record<string, number> = {
    ...snap.gamesAndLearn.playsByGame,
    shelf_inspector: Math.max(snap.gamesAndLearn.playsByGame.shelf_inspector || 0, shelfInspectorPlays),
  };

  const next: AdminAnalyticsSnapshot = {
    ...snap,
    gamesAndLearn: {
      ...snap.gamesAndLearn,
      playsByGame: nextPlaysByGame,
      learnStepsCompleted,
      learnModulesCompleted,
      shelfInspectorPlays,
      shelfInspectorBestScore,
    },
  };

  if (snap.mode === "live") {
    const tamTouches = snap.tamagotchi.totalTouches;
    const stageConstructor =
      next.gamesAndLearn.basketsBuilt > 0 ||
      next.gamesAndLearn.checklistToggles > 0 ||
      next.gamesAndLearn.memosPrinted > 0
        ? 1
        : 0;
    const stageEngagement =
      tamTouches > 0 || next.gamesAndLearn.miniGamesPlayed > 0 || learnStepsCompleted > 0 ? 1 : 0;
    const stageDonation = snap.userOperationsCount > 0 ? 1 : 0;
    const stageAntifraud =
      snap.antifraud.qrIssued > 0 || snap.antifraud.qrRedeemed > 0 || next.gamesAndLearn.memosPrinted > 0
        ? 1
        : 0;
    next.funnel = [
      {
        id: "session_active",
        label: "1. Сессия открыта (без ПДн)",
        count: 1,
        pctOfTop: 100,
        sublabel: "Активный браузер в локальном контуре",
      },
      {
        id: "stage_constructor",
        label: "2. Расчёт корзины / чек-лист (Росстат)",
        count: stageConstructor,
        pctOfTop: stageConstructor * 100,
        sublabel: `Корзин: ${next.gamesAndLearn.basketsBuilt} · Чек-лист: ${next.gamesAndLearn.checklistToggles} · Памяток: ${next.gamesAndLearn.memosPrinted}`,
      },
      ...(isFundCoreOnly
        ? []
        : [
            {
              id: "stage_engagement",
              label: "3. Вовлечение: тамагочи / игры / Школа",
              count: stageEngagement,
              pctOfTop: stageEngagement * 100,
              sublabel: `Тамагочи: ${tamTouches} · Игры: ${next.gamesAndLearn.miniGamesPlayed} · Уроки: ${learnStepsCompleted}`,
            },
          ]),
      {
        id: "stage_donation",
        label: "4. Пожертвование семьям (X5D-*)",
        count: stageDonation,
        pctOfTop: stageDonation * 100,
        sublabel: `${snap.userOperationsCount} опер. на ${snap.userDonatedRub.toLocaleString("ru-RU")} ₽ (медиана ${snap.medianDonationRub} ₽)`,
      },
      {
        id: "stage_antifraud",
        label: "5. Проверка QR-антифрода / памятка",
        count: stageAntifraud,
        pctOfTop: stageAntifraud * 100,
        sublabel: `QR выпущено: ${snap.antifraud.qrIssued} · погашено: ${snap.antifraud.qrRedeemed} · блок 410: ${snap.antifraud.qrBlocked410}`,
      },
    ];
  }
  return next;
}

function syncPeriodControls(resolved: ReturnType<typeof resolveAdminDateRange>) {
  document.querySelectorAll<HTMLButtonElement>("[data-admin-preset]").forEach((btn) => {
    const isAct = activeRange.preset !== "custom" && btn.dataset.adminPreset === activeRange.preset;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-pressed", isAct ? "true" : "false");
  });
  const fromEl = document.getElementById("admin-date-from") as HTMLInputElement | null;
  const toEl = document.getElementById("admin-date-to") as HTMLInputElement | null;
  if (fromEl && document.activeElement !== fromEl) {
    fromEl.value = formatMskDateInput(resolved.fromMs);
  }
  if (toEl && document.activeElement !== toEl) {
    toEl.value = formatMskDateInput(resolved.toMs);
  }
}

async function resolveAdminSnapshot(): Promise<AdminAnalyticsSnapshot | null> {
  const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
  if (adminMode === "pilot_sim") {
    return buildPilotSimulationAnalytics(medianRub, undefined, activeRange);
  }
  if (adminMode === "imported") {
    if (importedFiles && importedFiles.length > 0) {
      const res = mergeCoordinatorReports(importedFiles, medianRub, undefined, activeRange);
      if (res.ok && res.snapshot) {
        importedSnapshot = res.snapshot;
      }
    }
    return importedSnapshot;
  }
  const params = new URLSearchParams({ preset: activeRange.preset });
  if (activeRange.preset === "custom" && activeRange.fromIso && activeRange.toIso) {
    params.set("from", activeRange.fromIso);
    params.set("to", activeRange.toIso);
  }
  const [res, stateRes] = await Promise.all([
    apiClient.get<{ analytics?: AdminAnalyticsSnapshot }>(`/x5/admin/analytics?${params.toString()}`),
    apiClient.get<{ x5?: { impactStatusOverrides?: Record<string, ImpactStatus> } }>("/x5/state"),
  ]);
  liveImpactOverrides =
    stateRes.success && stateRes.data?.x5?.impactStatusOverrides
      ? stateRes.data.x5.impactStatusOverrides
      : {};
  if (!res.success || !res.data?.analytics) return null;
  return mergeLearnIntoLiveSnapshot(res.data.analytics);
}

const IMPACT_FILTER_LABELS: Record<string, string> = {
  pooled: "В пуле сбора",
  issued: "Сертификат выдан семье",
  redeemed: "Погашен на кассе ✓",
};

function updateActiveFilterChip() {
  const chip = document.getElementById("admin-active-filter-chip");
  if (!chip) return;
  const chainVal = (document.getElementById("admin-filter-chain") as HTMLSelectElement | null)?.value || "all";
  const channelVal = (document.getElementById("admin-filter-channel") as HTMLSelectElement | null)?.value || "all";
  const impactVal = (document.getElementById("admin-filter-impact-status") as HTMLSelectElement | null)?.value || "all";
  const query = ((document.getElementById("admin-filter-query") as HTMLInputElement | null)?.value || "").trim();

  const parts: string[] = [];
  if (chainVal !== "all") {
    parts.push(`Сеть: ${CHAIN_LABELS[chainVal as keyof typeof CHAIN_LABELS]?.name || chainVal}`);
  }
  if (channelVal !== "all") {
    parts.push(`Канал: ${DONATION_CHANNEL_LABELS[channelVal as DonationChannelKey] || channelVal}`);
  }
  if (impactVal !== "all") {
    parts.push(`Статус: ${IMPACT_FILTER_LABELS[impactVal] || impactVal}`);
  }
  if (query) parts.push(`Поиск: ${query}`);

  if (parts.length === 0) {
    chip.hidden = true;
    chip.textContent = "";
  } else {
    chip.hidden = false;
    chip.textContent = `Сбросить фильтр (${parts.join(" · ")}) ✕`;
  }
}

function renderAdminBreakdownHtml(snap: AdminAnalyticsSnapshot): string {
  const activeChain = (document.getElementById("admin-filter-chain") as HTMLSelectElement | null)?.value || "all";
  const activeChannel = (document.getElementById("admin-filter-channel") as HTMLSelectElement | null)?.value || "all";

  const chainsHtml = snap.chains
    .map((c) => {
      const color = CHAIN_COLORS[c.chain] || "#3fa535";
      const isSelected = activeChain === c.chain;
      const barPct = c.amountRub > 0 ? Math.max(3, c.sharePct) : 0;
      return `
        <button type="button" class="admin-bar-btn ${isSelected ? "is-filtered" : ""}" data-cross-chain="${escapeHtml(c.chain)}" title="Нажмите, чтобы отфильтровать реестр по сети ${escapeHtml(c.label)}">
          <div class="admin-bar-head">
            <span><b>${escapeHtml(c.label)}</b> <span class="x5-sub">(${c.opsCount.toLocaleString("ru-RU")} опер.)</span></span>
            <b>${c.amountRub.toLocaleString("ru-RU")} ₽ · ${c.sharePct}%</b>
          </div>
          <div class="admin-bar-track">
            ${barPct > 0 ? `<div class="admin-bar-fill" style="width:${barPct}%;background:${color};"></div>` : ""}
          </div>
        </button>
      `;
    })
    .join("");

  const activeChannels = snap.channels.filter((ch) => ch.amountRub > 0 || ch.opsCount > 0);
  const channelsHtml = activeChannels.length
    ? activeChannels
        .map((ch) => {
          const isSelected = activeChannel === ch.channel;
          const barPct = ch.amountRub > 0 ? Math.max(3, ch.sharePct) : 0;
          return `
            <button type="button" class="admin-bar-btn ${isSelected ? "is-filtered" : ""}" data-cross-channel="${escapeHtml(ch.channel)}" title="Нажмите, чтобы отфильтровать реестр по каналу">
              <div class="admin-bar-head">
                <span>${escapeHtml(ch.label)} <span class="x5-sub">(${ch.opsCount.toLocaleString("ru-RU")})</span></span>
                <b>${ch.amountRub.toLocaleString("ru-RU")} ₽ · ${ch.sharePct}%</b>
              </div>
              <div class="admin-bar-track">
                ${barPct > 0 ? `<div class="admin-bar-fill" style="width:${barPct}%;background:#2b7a3d;"></div>` : ""}
              </div>
            </button>`;
        })
        .join("")
    : `<div class="x5-sub" style="padding:4px 0;">Пользовательских операций пока нет — нажмите «+1 округление чека» выше или сделайте взнос на главной (демо-сиды изолированы).</div>`;

  const citiesHtml = snap.topCities.length
    ? `<div class="admin-games-chips">${snap.topCities
        .slice(0, 5)
        .map(
          (city) =>
            `<span>${escapeHtml(city.cityName)}: ${city.amountRub.toLocaleString("ru-RU")} ₽ (${city.familiesEq} сем.)</span>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div style="margin-bottom:8px;">
      <div class="admin-kpi-label" style="margin-bottom:4px;">Торговые сети X5 (клик → фильтр реестра)</div>
      ${chainsHtml}
    </div>
    <div>
      <div class="admin-kpi-label" style="margin-bottom:4px;">Каналы поступлений (клик → фильтр реестра)</div>
      ${channelsHtml}
    </div>
    ${citiesHtml ? `<div style="margin-top:8px;"><div class="admin-kpi-label">Топ городов</div>${citiesHtml}</div>` : ""}
  `;
}

function renderFundPrimaryPanel(snap: AdminAnalyticsSnapshot) {
  const titleEl = document.getElementById("admin-fund-primary-title");
  const subEl = document.getElementById("admin-fund-primary-sub");
  const mountEl = document.getElementById("admin-fund-primary-mount");
  if (!mountEl) return;

  if (snap.mode === "live") {
    if (titleEl) titleEl.textContent = "Живая сессия: 5 шагов пути участника";
    if (subEl) {
      subEl.textContent =
        "Отображаются только фактические действия в этом браузере — симуляция пилота сюда не подмешивается.";
    }
    const listHtml = snap.funnel
      .map((step) => {
        const done = step.count > 0;
        return `
          <li class="admin-check-step ${done ? "is-done" : ""}">
            <div>
              <div style="font-weight:800;color:var(--x5-ink);">${escapeHtml(step.label)}</div>
              <div class="x5-sub">${escapeHtml(step.sublabel)}</div>
            </div>
            <span class="admin-check-badge">${done ? "✓ Выполнено" : "Ожидает"}</span>
          </li>
        `;
      })
      .join("");
    mountEl.innerHTML = `<ul class="admin-checklist">${listHtml}</ul>`;
    return;
  }

  const pts = snap.spcSeries.points;
  const maxDayVal = pts.length ? Math.max(...pts.map((p) => p.value)) : 0;
  const unitLbl = bucketUnitLabel(snap.dateRange?.bucketUnit || "day");
  const periodSuffix = snap.dateRange?.label ? ` (${snap.dateRange.label})` : "";
  if (titleEl) titleEl.textContent = `Динамика сборов (${unitLbl})${periodSuffix}`;
  if (subEl) {
    const unitNoun = pts.length === 1 ? "интервал" : "интерв.";
    subEl.textContent = `${pts.length} ${unitNoun} · Среднее ${Math.round(snap.spcSeries.mean).toLocaleString("ru-RU")} ${unitLbl} · Максимум: ${Math.round(maxDayVal).toLocaleString("ru-RU")} ₽`;
  }
  mountEl.innerHTML = renderDailyTrendSvg(snap.spcSeries, unitLbl);
}

function renderRosstatPanel(snap: AdminAnalyticsSnapshot) {
  const mount = document.getElementById("admin-rosstat-comp-mount");
  if (!mount) return;
  const comp = snap.rosstatComparison;
  const x5Grp = comp.groups.find((g) => g.group === "x5_present");
  const noX5Grp = comp.groups.find((g) => g.group === "no_x5");

  const summaryHtml =
    x5Grp && noX5Grp
      ? `
        <div class="admin-chart-meta" style="margin-top:8px;">
          <span><i style="background:${x5Grp.color};"></i>Регионы X5 (${x5Grp.n}): медиана <b>${x5Grp.median.toLocaleString("ru-RU")} ₽</b> (${x5Grp.familiesAtMedian.toFixed(1)} сем./1 млн ₽)</span>
          <span><i style="background:${noX5Grp.color};"></i>Без X5 (${noX5Grp.n}): медиана <b>${noX5Grp.median.toLocaleString("ru-RU")} ₽</b> (${noX5Grp.familiesAtMedian.toFixed(1)} сем./1 млн ₽)</span>
          <span>Разница медиан Росстата (72 рег. с X5 vs 13 отдалённых без X5): <b>${Math.round(noX5Grp.median - x5Grp.median).toLocaleString("ru-RU")} ₽/стол</b> (+${(x5Grp.familiesAtMedian - noX5Grp.familiesAtMedian).toFixed(1)} семей на 1 млн ₽ · география и логистика)</span>
        </div>
      `
      : "";

  mount.innerHTML = `${renderRosstatRangeComparisonSvg(comp)}${summaryHtml}`;
}

function renderSpcPanel(snap: AdminAnalyticsSnapshot) {
  const spcEl = document.getElementById("admin-spc-mount");
  if (!spcEl) return;

  if (snap.spcSeries.points.length < 7) {
    const modeHint =
      snap.mode === "live"
        ? "Переключите источник на <b>«Модель пилота (симуляция)»</b> или загрузите многодневные JSON-отчёты."
        : "Выберите более широкий временной период выше (например, <b>7 д</b>, <b>1 мес</b> или <b>1 год</b>).";
    spcEl.innerHTML = `
      <div class="admin-banner" style="margin:6px 0 0;">
        <b>Недостаточно интервалов для SPC I-MR (сейчас ${snap.spcSeries.points.length} из ≥ 7):</b>
        контрольная карта Шухарта (μ ± 2σ / 3σ) статистически осмыслена начиная с 7+ временных интервалов.
        ${modeHint}
      </div>
    `;
    return;
  }

  const maW = snap.spcMaWindow || 7;
  spcEl.innerHTML = `
    ${renderSpcControlChartSvg(snap.spcSeries, maW)}
    <div class="admin-chart-meta">
      <span><i style="background:#2d8625;"></i>Факт (₽)</span>
      <span><i style="background:#0e7490;"></i>MA-${maW}</span>
      <span><i style="background:#d97706;"></i>Сигнал |z| ≥ 2σ: <b>${snap.spcSeries.warningCount}</b></span>
      <span><i style="background:#e30613;"></i>Аномалия |z| ≥ 3σ: <b>${snap.spcSeries.anomalyCount}</b></span>
    </div>
  `;
}

function renderCupedCalculator() {
  const mdeSlider = document.getElementById("cuped-mde-slider") as HTMLInputElement | null;
  const rhoSlider = document.getElementById("cuped-rho-slider") as HTMLInputElement | null;
  const powerSel = document.getElementById("cuped-power-select") as HTMLSelectElement | null;
  const mdeValEl = document.getElementById("cuped-mde-val");
  const rhoValEl = document.getElementById("cuped-rho-val");
  const resEl = document.getElementById("admin-cuped-result");
  if (!mdeSlider || !rhoSlider || !powerSel || !resEl) return;

  const mdeRel = Number(mdeSlider.value || 20);
  const rho = Number(rhoSlider.value || 0.6);
  const power = Number(powerSel.value || 0.8);
  if (mdeValEl) mdeValEl.textContent = `${mdeRel}%`;
  if (rhoValEl) rhoValEl.textContent = rho.toFixed(2);

  const calc = computeCupedMde({
    baselineRate: 0.183,
    mdeRelativePct: mdeRel,
    alpha: 0.05,
    power,
    cupedRho: rho,
  });

  resEl.innerHTML = `
    <span>База (контроль): <b>18,3%</b> → цель: <b>+${calc.mdeAbsolutePp} п.п.</b></span>
    <span>Без CUPED: <b>${calc.nPerGroupRaw.toLocaleString("ru-RU")}</b> уч./группу</span>
    <span style="color:#166534;">С CUPED (1−ρ²): <b>${calc.nPerGroupCuped.toLocaleString("ru-RU")}</b> уч./группу</span>
    <span>Снижение дисперсии: <b>−${calc.varianceReductionPct}%</b> (экономия сроков пилота ~${calc.daysSavedPct}%)</span>
  `;
}

function renderExecutiveSummaryTab(snap: AdminAnalyticsSnapshot) {
  const execKpiEl = document.getElementById("admin-exec-kpi-grid");
  const cumSubEl = document.getElementById("admin-exec-cum-sub");
  const cumMount = document.getElementById("admin-exec-cumulative-mount");
  const barsSubEl = document.getElementById("admin-exec-bars-sub");
  const barsMount = document.getElementById("admin-exec-bars-mount");
  const rosstatExecMount = document.getElementById("admin-exec-rosstat-mount");
  const impactSubEl = document.getElementById("admin-exec-impact-sub");
  const impactMount = document.getElementById("admin-exec-impact-mount");

  const pts = snap.spcSeries.points;
  const x5Grp = snap.rosstatComparison.groups.find((g) => g.group === "x5_present");
  const noX5Grp = snap.rosstatComparison.groups.find((g) => g.group === "no_x5");
  const famAdv =
    x5Grp && noX5Grp ? Math.round(x5Grp.familiesAtMedian - noX5Grp.familiesAtMedian) : 21;
  const cc = snap.cohortComparison;
  const convLift = cc
    ? (cc.gamifiedDonorConvPct / Math.max(0.1, cc.nonGamifiedDonorConvPct)).toFixed(1).replace(".", ",")
    : "2,9";

  if (execKpiEl) {
    const periodName = snap.dateRange?.label || "период";
    execKpiEl.innerHTML = `
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Итого за период</div>
        <div class="admin-kpi-val">${snap.userDonatedRub.toLocaleString("ru-RU")}&nbsp;₽</div>
        <div class="admin-kpi-sub">${escapeHtml(periodName)} · ${snap.userOperationsCount.toLocaleString("ru-RU")} опер.</div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Закрыто семей</div>
        <div class="admin-kpi-val">${Math.round(snap.familiesClosedReal).toLocaleString("ru-RU")}</div>
        <div class="admin-kpi-sub">По медиане Росстата (${snap.medianTableCostRub.toLocaleString("ru-RU")}&nbsp;₽/стол)</div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Разрыв регионов РФ</div>
        <div class="admin-kpi-val">+${famAdv} семей</div>
        <div class="admin-kpi-sub">Медиана Росстата: 72 рег. с X5 vs 13 отдалённых (география и логистика)</div>
      </div>
      ${
        isFundCoreOnly
          ? `<div class="admin-kpi-card">
        <div class="admin-kpi-label">Охват 1 млн ₽ (медиана)</div>
        <div class="admin-kpi-val">${Math.floor(1_000_000 / Math.max(1, snap.medianTableCostRub))} семей</div>
        <div class="admin-kpi-sub">Расчёт по чистым ценам Росстата (85 субъектов, без Этапа 2)</div>
      </div>`
          : `<div class="admin-kpi-card">
        <div class="admin-kpi-label">Эффект маскота и игр</div>
        <div class="admin-kpi-val">×${convLift}</div>
        <div class="admin-kpi-sub">${cc ? "Чаще помогают (модель 4-нед. пилота)" : "Ориентир гипотезы пилота"}</div>
      </div>`
      }
    `;
  }

  const switchPilotBtnHtml = `
    <div style="margin-top:8px;">
      <button type="button" class="btn-primary" data-exec-switch-pilot style="padding:6px 12px;font-size:12px;">Показать модель пилота за 1 год (1 клик)</button>
    </div>
  `;

  if (cumMount) {
    if (pts.length === 0) {
      if (cumSubEl) {
        cumSubEl.textContent = "В живой сессии пока нет накопленных взносов — сделайте +1 округление или включите модель пилота.";
      }
      cumMount.innerHTML = `<div class="admin-banner" style="margin:4px 0 0;">Пока нет операций для графика роста.${switchPilotBtnHtml}</div>`;
    } else {
      if (cumSubEl) {
        const bUnit = snap.dateRange?.bucketUnit || "day";
        const shortUnit =
          bUnit === "month"
            ? "мес."
            : bUnit === "week"
              ? "нед."
              : bUnit === "day"
                ? "дн."
                : bUnit === "hour"
                  ? "ч."
                  : "интерв.";
        cumSubEl.textContent = `Накоплено ${snap.userDonatedRub.toLocaleString("ru-RU")} ₽ (≈${Math.round(snap.familiesClosedReal)} семей) за ${pts.length} ${shortUnit}`;
      }
      cumMount.innerHTML = renderCumulativeGrowthSvg(snap.spcSeries, snap.medianTableCostRub);
    }
  }

  if (barsMount) {
    const unitLbl = bucketUnitLabel(snap.dateRange?.bucketUnit || "day");
    if (pts.length === 0) {
      if (barsSubEl) barsSubEl.textContent = "Столбцы появятся после первой операции или при переключении на модель пилота.";
      barsMount.innerHTML = `<div class="admin-banner" style="margin:4px 0 0;">Нет данных для столбцов периода.${switchPilotBtnHtml}</div>`;
    } else {
      if (barsSubEl) {
        barsSubEl.textContent = `Шаг: ${unitLbl.replace("₽ / ", "")} · Среднее: ${Math.round(snap.spcSeries.mean).toLocaleString("ru-RU")} ${unitLbl}`;
      }
      barsMount.innerHTML = renderPeriodBarsChartSvg(snap.spcSeries, unitLbl);
    }
  }

  if (rosstatExecMount) {
    rosstatExecMount.innerHTML = renderExecutiveRosstatBarsSvg(snap.rosstatComparison);
  }

  if (impactMount) {
    if (!cc) {
      if (impactSubEl) {
        impactSubEl.textContent =
          snap.mode === "pilot_sim"
            ? "Сравнение когорт доступно на периодах от 7 дней (7 д, 1 мес, 1 год)."
            : "В живом браузере нет контрольной группы — посмотрите модель пилота за 1 год в 1 клик.";
      }
      impactMount.innerHTML = `<div class="admin-banner" style="margin:4px 0 0;">Режим без A/B-разделения.${switchPilotBtnHtml}</div>`;
    } else {
      if (impactSubEl) {
        impactSubEl.textContent = `Симуляция пилота (n = ${(cc.gamifiedUsers + cc.nonGamifiedUsers).toLocaleString("ru-RU")} чел.): в игровой группе закрыто ${cc.gamifiedFamiliesClosed} семей против ${cc.nonGamifiedFamiliesClosed}.`;
      }
      impactMount.innerHTML = renderExecutiveImpactBarsSvg(cc);
    }
  }
}

function renderAdminCohortSection(snap: AdminAnalyticsSnapshot) {
  const cohortMount = document.getElementById("admin-cohort-mount");
  const badgeEl = document.getElementById("admin-ab-badge");
  if (!cohortMount) return;

  const cc = snap.cohortComparison;
  const retention = snap.retentionCurve;
  const abTests = snap.abTests;

  if (!cc || !retention || !abTests) {
    if (badgeEl) {
      badgeEl.textContent = snap.mode === "pilot_sim" ? "Нужен период ≥ 7 дней" : "Нужна выборка пилота";
    }
    const reasonHtml =
      snap.mode === "pilot_sim"
        ? `<b>Короткий срез (&lt; 7 дн.) для A/B-когорт D1–D28:</b> удержание D7/D14/D28 требует окна наблюдения от 7 дней. Выберите период <b>7 д</b>, <b>1 мес</b> или <b>1 год</b> выше.`
        : `<b>Режим без A/B-рандомизации:</b> в текущем источнике («${escapeHtml(snap.sourceLabel)}») нет разделения на контрольную и игровую когорты, поэтому p-value и Wilson 95% CI не подменяются синтетикой. Переключите источник на <b>«Модель пилота (симуляция)»</b> для просмотра гипотезы эксперимента или рассчитайте размер выборки ниже.`;
    cohortMount.innerHTML = `
      <div class="admin-banner" style="margin:4px 0 8px;">
        ${reasonHtml}
      </div>
    `;
    renderCupedCalculator();
    return;
  }

  if (badgeEl) {
    badgeEl.textContent = `СИМУЛЯЦИЯ ПИЛОТА (n = ${(cc.gamifiedUsers + cc.nonGamifiedUsers).toLocaleString("ru-RU")} · 28 дн.)`;
  }

  const retLift = (cc.gamifiedD7RetentionPct / Math.max(0.1, cc.nonGamifiedD7RetentionPct)).toFixed(1);
  const convLift = (cc.gamifiedDonorConvPct / Math.max(0.1, cc.nonGamifiedDonorConvPct)).toFixed(1);

  cohortMount.innerHTML = `
    <div class="admin-viz-grid" style="margin-bottom:8px;">
      <div style="min-width:0;">
        <div class="admin-kpi-label" style="margin-bottom:4px;">Кривые удержания D1–D28 (Wilson 95% CI)</div>
        ${renderRetentionCurveSvg(retention)}
      </div>
      <div style="min-width:0;">
        <div class="admin-kpi-label" style="margin-bottom:4px;">Forest Plot прироста (95% CI, z-тест, p-value)</div>
        ${renderAbForestPlotSvg(abTests)}
      </div>
    </div>
    <div class="admin-cohort-grid">
      <div class="admin-cohort-card">
        <b>Когорта A · Тамагочи + игры (${cc.gamifiedUsers.toLocaleString("ru-RU")} уч.)</b>
        <div style="margin-top:5px;">D7 удержание: <b>${cc.gamifiedD7RetentionPct}%</b> <span class="admin-pill-tag">×${retLift}</span> · Конверсия: <b>${cc.gamifiedDonorConvPct}%</b> <span class="admin-pill-tag">×${convLift}</span></div>
        <div>Медиана вклада: <b>${cc.gamifiedMedianRub.toLocaleString("ru-RU")} ₽</b> · Суммарно на донора: <b>${cc.gamifiedAvgRub.toLocaleString("ru-RU")} ₽</b> за 28 дн. (серия частых округлений закрывает <b>${cc.gamifiedFamiliesClosed} семей</b>)</div>
      </div>
      <div class="admin-cohort-card baseline">
        <b>Когорта B · Контроль без игры (${cc.nonGamifiedUsers.toLocaleString("ru-RU")} уч.)</b>
        <div style="margin-top:5px;">D7 удержание: <b>${cc.nonGamifiedD7RetentionPct}%</b> · Конверсия: <b>${cc.nonGamifiedDonorConvPct}%</b> · Повтор ≥2×: <b>${cc.nonGamifiedRepeatDonorPct}%</b></div>
        <div>Медиана вклада: <b>${cc.nonGamifiedMedianRub.toLocaleString("ru-RU")} ₽</b> · Суммарно на донора: <b>${cc.nonGamifiedAvgRub.toLocaleString("ru-RU")} ₽</b> (разовые взносы дают редкие сертификаты, суммарно закрыто <b>${cc.nonGamifiedFamiliesClosed} семей</b>)</div>
      </div>
    </div>
  `;
  renderCupedCalculator();
}

function renderAdminTracePanel(
  snap: AdminAnalyticsSnapshot,
  visibleEntries: AdminAnalyticsSnapshot["ledgerEntries"],
) {
  const tracePanel = document.getElementById("admin-trace-panel");
  if (!tracePanel) return;
  if (!selectedAdminImpactHash) {
    tracePanel.hidden = true;
    tracePanel.innerHTML = "";
    return;
  }
  const target = visibleEntries.find((e) => e.receiptHash === selectedAdminImpactHash);
  if (!target) {
    tracePanel.hidden = true;
    tracePanel.innerHTML = "";
    return;
  }
  const override = snap.mode === "live" ? liveImpactOverrides[target.receiptHash] : undefined;
  const trail = buildImpactTrail(target, override, snap.medianTableCostRub);
  tracePanel.hidden = false;
  tracePanel.innerHTML = renderImpactTrailCard(trail, {
    allowSimulate: snap.mode === "live",
    buttonId: "btn-admin-advance-impact",
  });
}

function renderAdminLedgerRows(snap: AdminAnalyticsSnapshot) {
  const tbody = document.getElementById("admin-ledger-tbody");
  if (!tbody) return;

  const chainVal = (document.getElementById("admin-filter-chain") as HTMLSelectElement | null)?.value || "all";
  const channelVal = (document.getElementById("admin-filter-channel") as HTMLSelectElement | null)?.value || "all";
  const impactVal = (document.getElementById("admin-filter-impact-status") as HTMLSelectElement | null)?.value || "all";
  const query = ((document.getElementById("admin-filter-query") as HTMLInputElement | null)?.value || "")
    .trim()
    .toLowerCase();
  const showDemo = Boolean((document.getElementById("admin-filter-show-demo") as HTMLInputElement | null)?.checked);

  updateActiveFilterChip();

  const filtered = snap.ledgerEntries.filter((entry) => {
    if (!showDemo && entry.demo) return false;
    if (chainVal !== "all" && entry.chain !== chainVal) return false;
    if (channelVal !== "all" && inferChannelFromSource(entry.source) !== channelVal) return false;
    const override = snap.mode === "live" ? liveImpactOverrides[entry.receiptHash] : undefined;
    if (impactVal !== "all" && resolveEffectiveImpactStatus(entry, override) !== impactVal) return false;
    if (query) {
      const summary = buildImpactSummary(entry, override, snap.medianTableCostRub);
      const hay = `${entry.receiptHash} ${entry.cityName} ${entry.source} ${summary.caseCode} ${summary.recipientLabel}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="x5-sub" style="text-align:center;padding:14px;">Нет записей по выбранному фильтру (сбросьте фильтр, расширьте период, включите «Демо-сиды» или нажмите «+1 округление чека»).</td></tr>`;
    renderAdminTracePanel(snap, filtered);
    return;
  }

  tbody.innerHTML = filtered
    .slice(0, 30)
    .map((e) => {
      const chainLabel = CHAIN_LABELS[e.chain as keyof typeof CHAIN_LABELS]?.name || e.chain;
      const demoTag = e.demo ? ` <span class="admin-pill-tag warn">демо-сид</span>` : "";
      const override = snap.mode === "live" ? liveImpactOverrides[e.receiptHash] : undefined;
      const summary = buildImpactSummary(e, override, snap.medianTableCostRub);
      const isSelected = selectedAdminImpactHash === e.receiptHash;
      return `
        <tr class="is-selectable ${isSelected ? "is-selected" : ""}" data-trace-hash="${escapeHtml(e.receiptHash)}">
          <td><span class="hash-pill">${escapeHtml(e.receiptHash)}</span></td>
          <td style="white-space:nowrap;">${escapeHtml(e.date)}</td>
          <td>${escapeHtml(chainLabel)}</td>
          <td>${escapeHtml(e.source)}${demoTag}</td>
          <td>${escapeHtml(e.cityName)}</td>
          <td style="white-space:nowrap;"><b>${Number(e.amountRub || 0).toLocaleString("ru-RU")}&nbsp;₽</b></td>
          <td>
            <div style="font-weight:700;color:var(--x5-ink);line-height:1.25;">${escapeHtml(summary.recipientLabel)}</div>
            <div class="x5-sub">${escapeHtml(summary.caseCode)}</div>
          </td>
          <td style="white-space:nowrap;">
            ${renderImpactStatusBadge(summary.status, true)}
            <button type="button" class="btn-secondary" data-open-trace="${escapeHtml(e.receiptHash)}" style="padding:2px 8px;font-size:11px;margin-left:4px;">Путь</button>
          </td>
        </tr>
      `;
    })
    .join("");

  renderAdminTracePanel(snap, filtered);
}

function renderAdminAntifraudHtml(snap: AdminAnalyticsSnapshot): string {
  const af = snap.antifraud;

  const qrRows = af.recentQrEvents.length
    ? af.recentQrEvents
        .slice(0, 6)
        .map((ev) => {
          const badge = QR_EVENT_BADGES[ev.event] || { label: ev.event, cls: "" };
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.08);font-size:11.5px;">
              <span><code>${escapeHtml(ev.jti)}</code> · ${ev.amountRub.toLocaleString("ru-RU")}&nbsp;₽</span>
              <span class="admin-pill-tag ${badge.cls}">${escapeHtml(badge.label)}</span>
            </div>
          `;
        })
        .join("")
    : `<div class="x5-sub" style="margin-top:6px;">Событий QR в этой сессии пока нет — выпустите и проверьте одноразовый QR на <a href="./index.html">главной</a> (вкладка «Демо-QR кассы (TTL)»).</div>`;

  return `
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:10px;">
      <div style="background:#f5faf4;border:1px solid var(--x5-rule);border-radius:10px;padding:8px 10px;font-size:12px;">
        <div class="x5-sub">QR выпущено / погашено</div>
        <b style="font-size:15px;">${af.qrIssued.toLocaleString("ru-RU")} / ${af.qrRedeemed.toLocaleString("ru-RU")}</b>
      </div>
      <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:8px 10px;font-size:12px;">
        <div class="x5-sub">Отозвано / повтор 410</div>
        <b style="font-size:15px;color:#9a3412;">${af.qrRevoked.toLocaleString("ru-RU")} / ${af.qrBlocked410.toLocaleString("ru-RU")}</b>
      </div>
    </div>
    <div class="x5-sub" style="margin-bottom:8px;">
      Уникальных операций: <b>${af.idempotentOpsProcessed.toLocaleString("ru-RU")}</b> · Лимит: <b>≤ ${af.maxDonationLimitRub.toLocaleString("ru-RU")}&nbsp;₽</b> · Персональных данных: <b>${af.piiViolationsCount}</b> (152-ФЗ)
    </div>
    <div class="admin-kpi-label" style="margin-bottom:4px;">Последние события одноразовых QR (X5Q-*)</div>
    <div>${qrRows}</div>
  `;
}

function renderAdminTamagotchiDetails(snap: AdminAnalyticsSnapshot) {
  const mount = document.getElementById("admin-tamagotchi-details-mount");
  const summaryEl = document.getElementById("admin-tamagotchi-summary-metrics");
  const gl = snap.gamesAndLearn;
  if (summaryEl) {
    summaryEl.textContent = `Тамагочи: ${snap.tamagotchiActiveCount.toLocaleString("ru-RU")} (${snap.tamagotchi.totalTouches.toLocaleString("ru-RU")} действ.) · Игры: ${gl.miniGamesPlayed.toLocaleString("ru-RU")} · Школа: ${gl.learnStepsCompleted} · Раскрыть ▾`;
  }
  if (!mount) return;
  const gameChips = Object.entries(GAME_LABELS)
    .map(([id, title]) => {
      const cnt =
        id === "shelf_inspector"
          ? Math.max(gl.playsByGame[id] || 0, gl.shelfInspectorPlays)
          : gl.playsByGame[id] || 0;
      return `<span>${escapeHtml(title)}: <b>${cnt.toLocaleString("ru-RU")}</b></span>`;
    })
    .join("");

  mount.innerHTML = `
    <div class="admin-details-grid">
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Тамагочи и 3D-уход</div>
        <div class="admin-kpi-val" id="admin-kpi-tamagotchi">${snap.tamagotchiActiveCount.toLocaleString("ru-RU")} акт. · ${snap.tamagotchi.totalTouches.toLocaleString("ru-RU")} действ.</div>
        <div class="admin-kpi-sub">
          Визиты в 3D: <b>${snap.tamagotchi.visits.toLocaleString("ru-RU")}</b> · Уход: <b>${snap.tamagotchi.washCount.toLocaleString("ru-RU")}</b> · Готовка: <b>${snap.tamagotchi.cookCount.toLocaleString("ru-RU")}</b><br/>
          Покупки: <b>${(snap.tamagotchi.wardrobePurchases + snap.tamagotchi.decorPurchases).toLocaleString("ru-RU")}</b> · Блюд на столе: <b>${snap.tamagotchi.holidayTableDishesUnlocked}/6</b>
        </div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Игры, Школа и Конструктор</div>
        <div class="admin-kpi-val">${gl.miniGamesPlayed.toLocaleString("ru-RU")} игр · ${gl.learnStepsCompleted.toLocaleString("ru-RU")} уроков</div>
        <div class="admin-kpi-sub">
          Побед: <b>${gl.miniGamesWon.toLocaleString("ru-RU")}</b> · Модулей: <b>${gl.learnModulesCompleted}</b> · Ревизор: <b>${gl.shelfInspectorPlays}</b> (${gl.shelfInspectorBestScore} ★)<br/>
          Корзин: <b>${gl.basketsBuilt.toLocaleString("ru-RU")}</b> · Памяток: <b>${gl.memosPrinted.toLocaleString("ru-RU")}</b>
        </div>
      </div>
    </div>
    <div style="margin-top:10px;">
      <div class="admin-kpi-label">Партии по мини-играм и «Ревизору полки»</div>
      <div class="admin-games-chips">${gameChips}</div>
    </div>
  `;
}

function applyAdminViewVisibility() {
  const fundViewEl = document.getElementById("admin-view-fund");
  const analystViewEl = document.getElementById("admin-view-analyst");
  const liveActionsEl = document.getElementById("admin-live-actions");

  document.querySelectorAll<HTMLButtonElement>("[data-admin-view]").forEach((btn) => {
    const isAct = btn.dataset.adminView === adminViewTab;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", isAct ? "true" : "false");
  });

  if (fundViewEl) fundViewEl.hidden = adminViewTab !== "fund";
  if (analystViewEl) analystViewEl.hidden = adminViewTab !== "analyst";
  if (liveActionsEl) {
    liveActionsEl.style.display = adminMode === "live" && adminViewTab === "fund" ? "flex" : "none";
  }
}

async function renderAdminMonitor() {
  const bannerEl = document.getElementById("admin-source-banner");
  const importPanel = document.getElementById("admin-import-panel");
  const kpiEl = document.getElementById("admin-kpi-grid");
  const fundPrimaryEl = document.getElementById("admin-fund-primary-mount");
  const tiersEl = document.getElementById("admin-tiers-mount");
  const funnelEl = document.getElementById("admin-funnel-mount");
  const breakdownEl = document.getElementById("admin-breakdown-mount");
  const antifraudEl = document.getElementById("admin-antifraud-mount");

  document.querySelectorAll<HTMLButtonElement>("[data-admin-mode]").forEach((btn) => {
    const isAct = btn.dataset.adminMode === adminMode;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", isAct ? "true" : "false");
  });

  if (importPanel) importPanel.style.display = adminMode === "imported" ? "block" : "none";
  applyAdminViewVisibility();

  const snap = await resolveAdminSnapshot();
  currentAdminSnapshot = snap;

  if (!snap) {
    syncPeriodControls(resolveAdminDateRange(activeRange, Date.now(), "now"));
    if (bannerEl) {
      bannerEl.className = "admin-banner";
      bannerEl.innerHTML = `<b>Режим сводного импорта (без сервера):</b> загрузите 1 или несколько обезличенных JSON-отчётов координаторов выше или нажмите «Демо-пакет 3 регионов (1 клик)».`;
    }
    if (kpiEl) kpiEl.innerHTML = "";
    const tamSummaryEl = document.getElementById("admin-tamagotchi-summary-metrics");
    if (tamSummaryEl) tamSummaryEl.textContent = "Ожидание JSON-файлов";
    const tamMountEl = document.getElementById("admin-tamagotchi-details-mount");
    if (tamMountEl) tamMountEl.innerHTML = "";
    const primaryTitle = document.getElementById("admin-fund-primary-title");
    const primarySub = document.getElementById("admin-fund-primary-sub");
    if (primaryTitle) primaryTitle.textContent = "Динамика сборов по периоду";
    if (primarySub) primarySub.textContent = "";
    if (fundPrimaryEl) fundPrimaryEl.innerHTML = `<div class="x5-sub">Ожидание JSON-файлов для построения динамики сборов.</div>`;
    if (tiersEl) tiersEl.innerHTML = `<div class="x5-sub">Ожидание JSON-файлов для анализа ступеней взноса.</div>`;
    if (funnelEl) {
      funnelEl.innerHTML = "";
      funnelEl.hidden = true;
    }
    if (breakdownEl) breakdownEl.innerHTML = `<div class="x5-sub">Ожидание JSON-файлов для агрегации.</div>`;
    if (antifraudEl) antifraudEl.innerHTML = `<div class="x5-sub">После импорта здесь появятся сводные метрики защиты QR.</div>`;
    const chipEl = document.getElementById("admin-active-filter-chip");
    if (chipEl) {
      chipEl.hidden = true;
      chipEl.textContent = "";
    }
    const traceEl = document.getElementById("admin-trace-panel");
    if (traceEl) {
      traceEl.hidden = true;
      traceEl.innerHTML = "";
    }
    const tbody = document.getElementById("admin-ledger-tbody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="x5-sub" style="text-align:center;padding:14px;">Загрузите файлы JSON или демо-пакет 3 регионов.</td></tr>`;
    const spcEl = document.getElementById("admin-spc-mount");
    if (spcEl) spcEl.innerHTML = `<div class="x5-sub">Ожидание JSON-файлов для контрольной карты.</div>`;
    const cohortEl = document.getElementById("admin-cohort-mount");
    if (cohortEl) cohortEl.innerHTML = `<div class="x5-sub">Загрузите JSON-файлы или выберите «Модель пилота (симуляция)» для оценки A/B-метрик.</div>`;
    const fallbackSim = buildPilotSimulationAnalytics(
      computeFundRegionalImpact(1_000_000).medianTableCostRub,
      undefined,
      activeRange,
    );
    renderExecutiveSummaryTab(fallbackSim);
    renderRosstatPanel(fallbackSim);
    renderCupedCalculator();
    return;
  }

  syncPeriodControls(snap.dateRange || resolveAdminDateRange(activeRange, Date.now(), "now"));

  if (bannerEl) {
    bannerEl.className = snap.isSimulation ? "admin-banner is-sim" : "admin-banner";
    const simPrefix = snap.isSimulation
      ? `<span class="admin-pill-tag warn" style="margin-right:6px;">СИМУЛЯЦИЯ</span>`
      : `<span class="admin-pill-tag" style="margin-right:6px;">РЕАЛЬНЫЕ ДАННЫЕ</span>`;
    bannerEl.innerHTML = `${simPrefix}<b>${escapeHtml(snap.sourceLabel)}</b> — ${escapeHtml(snap.disclaimer)}`;
  }

  if (kpiEl) {
    const avgStr = snap.userOperationsCount > 0 ? `${snap.avgDonationRub.toLocaleString("ru-RU")}&nbsp;₽` : "—";
    const medStr = snap.userOperationsCount > 0 ? `${snap.medianDonationRub.toLocaleString("ru-RU")}&nbsp;₽` : "—";
    kpiEl.innerHTML = `
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Собрано в фонд</div>
        <div class="admin-kpi-val" id="admin-kpi-donated">${snap.userDonatedRub.toLocaleString("ru-RU")}&nbsp;₽</div>
        <div class="admin-kpi-sub">
          Операций: <b>${snap.userOperationsCount.toLocaleString("ru-RU")}</b><br/>
          Медиана: <b>${medStr}</b> · Среднее: <b>${avgStr}</b>
        </div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Семей обеспечено столом</div>
        <div class="admin-kpi-val">${snap.familiesClosedReal.toLocaleString("ru-RU")}</div>
        <div class="admin-kpi-sub">
          По Росстату (окт. 2026): <b>${snap.medianTableCostRub.toLocaleString("ru-RU")}&nbsp;₽</b>/стол<br/>
          Пайков / наборов (300&nbsp;₽): <b>${snap.foodSetsEq.toLocaleString("ru-RU")}</b>
        </div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Доноры и операции</div>
        <div class="admin-kpi-val">${snap.donorsCount.toLocaleString("ru-RU")} / ${snap.userOperationsCount.toLocaleString("ru-RU")}</div>
        <div class="admin-kpi-sub">
          Уникальных доноров (<abbr title="0-PII, 152-ФЗ">без ПДн</abbr>) / операций<br/>
          Сессий: <b>${snap.participantsCount.toLocaleString("ru-RU")}</b> · Ср. на донора: <b>${snap.donorsCount > 0 ? (snap.userOperationsCount / snap.donorsCount).toFixed(1) : "0"} опер.</b>
        </div>
      </div>
      <div class="admin-kpi-card">
        <div class="admin-kpi-label">Защита QR и 152-ФЗ</div>
        <div class="admin-kpi-val">${snap.antifraud.qrRedeemed.toLocaleString("ru-RU")} / ${snap.antifraud.qrIssued.toLocaleString("ru-RU")} QR</div>
        <div class="admin-kpi-sub">
          Блок 410 Gone: <b>${snap.antifraud.qrBlocked410}</b> · Отозвано: <b>${snap.antifraud.qrRevoked}</b><br/>
          Уникальных оп.: <b>${snap.antifraud.idempotentOpsProcessed.toLocaleString("ru-RU")}</b> · ПДн: <b>${snap.antifraud.piiViolationsCount}</b> (<abbr title="0-PII, 152-ФЗ">без ПДн</abbr>)
        </div>
      </div>
    `;
  }

  renderAdminTamagotchiDetails(snap);

  // Вкладка 1: Оперативный пульт фонда
  renderFundPrimaryPanel(snap);
  if (tiersEl) {
    tiersEl.innerHTML = `
      ${renderDonationTiersChartSvg(snap.donationTiers)}
      <div class="admin-chart-meta" style="margin-top:6px;">
        <span>Операций: <b>${snap.donationDistribution.n.toLocaleString("ru-RU")}</b></span>
        <span>Медиана чека: <b>${snap.donationDistribution.n > 0 ? snap.medianDonationRub.toLocaleString("ru-RU") : 0} ₽</b></span>
        <span>Средний чек: <b>${snap.donationDistribution.n > 0 ? snap.avgDonationRub.toLocaleString("ru-RU") : 0} ₽</b></span>
      </div>
    `;
  }
  if (funnelEl) {
    if (snap.mode === "live") {
      funnelEl.innerHTML = "";
      funnelEl.hidden = true;
    } else {
      funnelEl.hidden = false;
      const visibleFunnel = isFundCoreOnly
        ? snap.funnel
            .filter(
              (f) =>
                f.id !== "stage_engagement" &&
                !/тамагочи|игр|школ/i.test(`${f.label} ${f.sublabel || ""}`),
            )
            .map((f, idx) => ({
              ...f,
              label: f.label.replace(/^\d+\.\s*/, `${idx + 1}. `),
            }))
        : snap.funnel;
      funnelEl.innerHTML = renderUnitConsistentFunnelSvg(visibleFunnel, snap.funnelUnitLabel);
    }
  }
  if (breakdownEl) breakdownEl.innerHTML = renderAdminBreakdownHtml(snap);
  renderAdminLedgerRows(snap);
  if (antifraudEl) antifraudEl.innerHTML = renderAdminAntifraudHtml(snap);

  // Вкладка 2: Понятный отчёт для руководства + сворачиваемая методика X5 Tech
  renderExecutiveSummaryTab(snap);
  renderRosstatPanel(snap);
  renderSpcPanel(snap);
  renderAdminCohortSection(snap);
}

document.getElementById("admin-view-analyst")?.addEventListener("click", (ev) => {
  const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-exec-switch-pilot]");
  if (!btn) return;
  adminMode = "pilot_sim";
  activeRange = { preset: "1y" };
  selectedAdminImpactHash = null;
  playSfx("click");
  void renderAdminMonitor();
  showToast("Включена модель пилота за 1 год");
});

const adminRootEl = document.getElementById("fund-admin-monitor");
const adminTooltipEl = document.getElementById("admin-chart-tooltip");
if (adminRootEl && adminTooltipEl) {
  attachChartTooltipDelegation(adminRootEl, adminTooltipEl);
}

document.querySelectorAll<HTMLButtonElement>("[data-admin-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const nextView = btn.dataset.adminView === "analyst" ? "analyst" : "fund";
    adminViewTab = nextView;
    playSfx("click");
    applyAdminViewVisibility();
    window.dispatchEvent(new Event("resize"));
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-admin-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.adminMode as AdminDataMode;
    if (next === "live" || next === "pilot_sim" || next === "imported") {
      adminMode = next;
      selectedAdminImpactHash = null;
      playSfx("click");
      void renderAdminMonitor();
    }
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-admin-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = btn.dataset.adminPreset as AdminRangePreset;
    if (!preset || preset === "custom") return;
    activeRange = { preset };
    playSfx("click");
    void renderAdminMonitor();
  });
});

function handleCustomDateChange() {
  const fromEl = document.getElementById("admin-date-from") as HTMLInputElement | null;
  const toEl = document.getElementById("admin-date-to") as HTMLInputElement | null;
  const fromIso = (fromEl?.value || "").trim();
  const toIso = (toEl?.value || "").trim();
  if (!fromIso || !toIso) return;
  if (fromIso > toIso) {
    showToast("Дата «с» не может быть позже даты «по»");
    return;
  }
  activeRange = { preset: "custom", fromIso, toIso };
  playSfx("click");
  void renderAdminMonitor();
}

document.getElementById("admin-date-from")?.addEventListener("change", handleCustomDateChange);
document.getElementById("admin-date-to")?.addEventListener("change", handleCustomDateChange);

document.getElementById("admin-active-filter-chip")?.addEventListener("click", () => {
  const chainSel = document.getElementById("admin-filter-chain") as HTMLSelectElement | null;
  const channelSel = document.getElementById("admin-filter-channel") as HTMLSelectElement | null;
  const impactSel = document.getElementById("admin-filter-impact-status") as HTMLSelectElement | null;
  const queryIn = document.getElementById("admin-filter-query") as HTMLInputElement | null;
  if (chainSel) chainSel.value = "all";
  if (channelSel) channelSel.value = "all";
  if (impactSel) impactSel.value = "all";
  if (queryIn) queryIn.value = "";
  playSfx("click");
  if (currentAdminSnapshot) {
    const breakdownEl = document.getElementById("admin-breakdown-mount");
    if (breakdownEl) breakdownEl.innerHTML = renderAdminBreakdownHtml(currentAdminSnapshot);
    renderAdminLedgerRows(currentAdminSnapshot);
  }
});

// Кросс-фильтрация: клик по полосе сети/канала фильтрует 0-PII реестр операций
document.getElementById("admin-breakdown-mount")?.addEventListener("click", (ev) => {
  const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-cross-chain],[data-cross-channel]");
  if (!btn || !currentAdminSnapshot) return;
  if (btn.dataset.crossChain) {
    const sel = document.getElementById("admin-filter-chain") as HTMLSelectElement | null;
    if (sel) {
      sel.value = sel.value === btn.dataset.crossChain ? "all" : btn.dataset.crossChain;
    }
  }
  if (btn.dataset.crossChannel) {
    const sel = document.getElementById("admin-filter-channel") as HTMLSelectElement | null;
    if (sel) {
      sel.value = sel.value === btn.dataset.crossChannel ? "all" : btn.dataset.crossChannel;
    }
  }
  playSfx("click");
  const breakdownEl = document.getElementById("admin-breakdown-mount");
  if (breakdownEl) breakdownEl.innerHTML = renderAdminBreakdownHtml(currentAdminSnapshot);
  renderAdminLedgerRows(currentAdminSnapshot);
});

for (const cid of ["cuped-mde-slider", "cuped-rho-slider", "cuped-power-select"]) {
  document.getElementById(cid)?.addEventListener("input", renderCupedCalculator);
  document.getElementById(cid)?.addEventListener("change", renderCupedCalculator);
}

document.getElementById("btn-admin-sim-rounding")?.addEventListener("click", async () => {
  const res = await apiClient.post<{ amountRub?: number; receiptHash?: string }>("/x5/event-donate", {
    receiptTotal: 847,
    step: 50,
    chain: "5ka",
    operationId: `admin_round_${Date.now()}`,
  });
  if (res.success) {
    await shell.refreshState();
    await renderAdminMonitor();
    playSfx("success");
    showToast(`Живое округление +${res.data.amountRub ?? 3} ₽ отражено в пульте (${res.data.receiptHash || "X5D"})`);
  }
});

document.getElementById("btn-admin-refresh")?.addEventListener("click", () => {
  playSfx("click");
  void renderAdminMonitor();
  showToast("Срез телеметрии обновлён");
});

document.getElementById("btn-admin-load-demo-pack")?.addEventListener("click", () => {
  const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
  const pack = buildDemoCoordinatorPack();
  const res = mergeCoordinatorReports(pack, medianRub, undefined, activeRange);
  const statusEl = document.getElementById("admin-import-status");
  if (res.ok && res.snapshot) {
    importedFiles = pack;
    importedSnapshot = res.snapshot;
    adminMode = "imported";
    selectedAdminImpactHash = null;
    if (statusEl && res.snapshot.importedMeta) {
      statusEl.textContent = `Объединено ${res.snapshot.importedMeta.filesCount} файла (${res.snapshot.importedMeta.fileNames.join(", ")}), отсеяно дублей X5D: ${res.snapshot.importedMeta.duplicatesSkipped}.`;
    }
    playSfx("success");
    void renderAdminMonitor().then(() => window.dispatchEvent(new Event("resize")));
    showToast("Сводный демо-пакет 3 регионов объединён локально");
  }
});

document.getElementById("admin-json-files")?.addEventListener("change", async (ev) => {
  const input = ev.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = "";
  if (files.length === 0) return;
  const statusEl = document.getElementById("admin-import-status");
  if (files.length > 20) {
    const msg = "За один раз можно объединить не более 20 JSON-файлов.";
    if (statusEl) statusEl.textContent = msg;
    showToast(msg);
    return;
  }
  const oversized = files.find((f) => f.size > 2 * 1024 * 1024);
  if (oversized) {
    const msg = `Файл «${oversized.name.slice(0, 60)}» превышает лимит 2 МБ.`;
    if (statusEl) statusEl.textContent = msg;
    showToast(msg);
    return;
  }
  const payload: CoordinatorJsonInput[] = await Promise.all(
    files.map(async (f) => ({ fileName: f.name, rawText: await f.text() })),
  );
  const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
  const res = mergeCoordinatorReports(payload, medianRub, undefined, activeRange);
  if (res.ok && res.snapshot) {
    importedFiles = payload;
    importedSnapshot = res.snapshot;
    adminMode = "imported";
    selectedAdminImpactHash = null;
    if (statusEl && res.snapshot.importedMeta) {
      statusEl.textContent = `Объединено ${res.snapshot.importedMeta.filesCount} файл(ов), отсеяно дублей X5D: ${res.snapshot.importedMeta.duplicatesSkipped}.`;
    }
    playSfx("success");
    void renderAdminMonitor();
    showToast(`Загружено и объединено файлов: ${files.length}`);
  } else {
    if (statusEl) statusEl.textContent = res.error || "Ошибка импорта JSON";
    showToast(res.error || "Не удалось объединить JSON-отчёты");
  }
});

document.getElementById("admin-ledger-tbody")?.addEventListener("click", (ev) => {
  const row = (ev.target as HTMLElement | null)?.closest<HTMLElement>("tr[data-trace-hash]");
  if (!row || !currentAdminSnapshot) return;
  const hash = (row.dataset.traceHash || "").trim();
  if (!hash) return;
  const openBtn = (ev.target as HTMLElement | null)?.closest("[data-open-trace]");
  selectedAdminImpactHash = selectedAdminImpactHash === hash && !openBtn ? null : hash;
  playSfx("click");
  renderAdminLedgerRows(currentAdminSnapshot);
});

document.getElementById("admin-trace-panel")?.addEventListener("click", async (ev) => {
  const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>("#btn-admin-advance-impact");
  if (!btn || adminMode !== "live") return;
  const hash = (btn.dataset.impactHash || selectedAdminImpactHash || "").trim();
  if (!hash) return;
  const res = await apiClient.post<{
    impactStatus?: ImpactStatus;
    impact?: ImpactTrailRecord;
    receiptHash?: string;
  }>("/x5/charity/impact/simulate-step", {
    receiptHash: hash,
  });
  const nextStatus = res.data?.impact?.status ?? res.data?.impactStatus;
  if (res.success && nextStatus) {
    liveImpactOverrides = { ...liveImpactOverrides, [hash]: nextStatus };
    selectedAdminImpactHash = hash;
    await shell.refreshState();
    await renderAdminMonitor();
    playSfx("success");
    showToast(`Трек помощи ${hash} обновлён`);
  } else {
    showToast(res.error || "Не удалось обновить статус трека");
  }
});

for (const filterId of [
  "admin-filter-chain",
  "admin-filter-channel",
  "admin-filter-impact-status",
  "admin-filter-query",
  "admin-filter-show-demo",
]) {
  document.getElementById(filterId)?.addEventListener("input", () => {
    if (currentAdminSnapshot) {
      const breakdownEl = document.getElementById("admin-breakdown-mount");
      if (breakdownEl) breakdownEl.innerHTML = renderAdminBreakdownHtml(currentAdminSnapshot);
      renderAdminLedgerRows(currentAdminSnapshot);
    }
  });
  document.getElementById(filterId)?.addEventListener("change", () => {
    if (currentAdminSnapshot) {
      const breakdownEl = document.getElementById("admin-breakdown-mount");
      if (breakdownEl) breakdownEl.innerHTML = renderAdminBreakdownHtml(currentAdminSnapshot);
      renderAdminLedgerRows(currentAdminSnapshot);
    }
  });
}

let liveRefreshTimer: number | null = null;
function scheduleLiveRefresh() {
  if (adminMode !== "live") return;
  if (liveRefreshTimer) window.clearTimeout(liveRefreshTimer);
  liveRefreshTimer = window.setTimeout(() => {
    liveRefreshTimer = null;
    if (adminMode === "live") void renderAdminMonitor();
  }, 120);
}

document.getElementById("btn-fund-print-pdf")?.addEventListener("click", () => {
  playSfx("click");
  try {
    window.print();
  } catch {
    // ignore in headless mode
  }
});

document.getElementById("btn-admin-print-pdf")?.addEventListener("click", () => {
  playSfx("click");
  try {
    window.print();
  } catch {
    // ignore in headless mode
  }
});

const skuRefEl = document.getElementById("fund-reconcile-sku-ref-list");
if (skuRefEl) {
  skuRefEl.innerHTML = REGIONS_DATASET.products
    .map(
      (p) =>
        `<span style="display:inline-block;margin:2px 6px 2px 0;padding:1px 6px;border-radius:6px;background:#fff;border:1px solid #d5e6d3;"><code>${escapeHtml(p.id)}</code> — ${escapeHtml(p.name)} (${escapeHtml(p.unit)})</span>`,
    )
    .join(" ");
}

document.getElementById("btn-admin-export-csv")?.addEventListener("click", () => {
  if (!currentAdminSnapshot) {
    showToast("Сначала загрузите данные для выгрузки");
    return;
  }
  const csv = buildOrganizerReportCsv(currentAdminSnapshot);
  downloadTextFile(csv, `x5-organizer-report-${currentAdminSnapshot.mode}.csv`, "text/csv;charset=utf-8;");
  playSfx("click");
  showToast("Управленческий отчёт организатора (обезличенный CSV) скачан");
});

document.getElementById("btn-admin-export-json")?.addEventListener("click", () => {
  if (!currentAdminSnapshot) {
    showToast("Сначала загрузите данные для выгрузки");
    return;
  }
  const json = buildOrganizerReportJson(currentAdminSnapshot);
  downloadTextFile(json, `x5-organizer-report-${currentAdminSnapshot.mode}.json`, "application/json;charset=utf-8;");
  playSfx("click");
  showToast("Управленческий отчёт организатора (обезличенный JSON) скачан");
});

try {
  if (typeof BroadcastChannel !== "undefined") {
    const syncChannel = new BroadcastChannel("x5_vyruchaem_sync_v2");
    syncChannel.onmessage = () => scheduleLiveRefresh();
  }
} catch {
  // ignore in restricted environments
}
window.addEventListener("storage", () => scheduleLiveRefresh());

await renderAdminMonitor();
adminMonitorReady = true;

// Section 6b: Honest pilot readiness notice & 5-question 0-PII coordinator/family survey
const fundPilotNotice = document.getElementById("fund-pilot-honest-notice");
if (fundPilotNotice) fundPilotNotice.textContent = PILOT_SURVEY_DISCLAIMER;
const fundPilotList = document.getElementById("fund-pilot-survey-list");
if (fundPilotList) {
  fundPilotList.innerHTML = PILOT_SURVEY_QUESTIONS.map(
    (q) => `<li>${escapeHtml(q.replace(/^\d+\.\s*/, ""))}</li>`,
  ).join("");
}
document.getElementById("btn-fund-copy-pilot-survey")?.addEventListener("click", async () => {
  const text = formatPilotSurveyClipboardText();
  try {
    await navigator.clipboard.writeText(text);
    showToast("Анкета пилота (5 вопросов, без ПДн) скопирована в буфер");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    let copied = false;
    try {
      ta.select();
      copied = document.execCommand("copy");
    } finally {
      ta.remove();
    }
    showToast(
      copied
        ? "Анкета пилота (5 вопросов, без ПДн) скопирована"
        : "Не удалось скопировать автоматически — выделите вопросы выше вручную",
    );
  }
  playSfx("click");
});

// Section 6b-reconcile: Coordinator real receipt CSV reconciliation tool (0-PII, no fabricated data)
let lastReconcileReport: ReceiptReconcileReport | null = null;

function renderReconcileReportHtml(rep: ReceiptReconcileReport): string {
  const fmt = (n: number) => n.toLocaleString("ru-RU");
  const fmtDelta = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("ru-RU")}`;
  const demoBanner = rep.hasDemoRows
    ? `<div style="margin-bottom:8px;padding:8px 10px;border-radius:9px;background:#fff4dc;border:1px solid #ecc67b;color:#784a0c;font-weight:800;font-size:12px;">ДЕМО-СТРОКИ (5555) — синтетический пример для проверки парсера. НЕ является реальными чеками магазинов.</div>`
    : "";
  const errBanner =
    rep.errors.length > 0
      ? `<div style="margin-bottom:8px;padding:8px 10px;border-radius:9px;background:#fdecec;border:1px solid #f5c2c2;color:#991b1b;font-size:12px;">${rep.errors.map((e) => escapeHtml(e)).join("<br>")}</div>`
      : "";
  if (rep.matchedRows === 0) {
    return `${demoBanner}${errBanner}<div class="x5-sub">В файле <b>${escapeHtml(rep.fileName)}</b> нет совпавших строк (всего строк данных: ${rep.totalDataLines}, пропущено: ${rep.unmatchedRows + rep.invalidRows}).</div>`;
  }
  const gateBadge = rep.hasDemoRows
    ? `<span style="color:#784a0c;font-weight:900;">Демо-расчёт (ср. |Δ| ${rep.meanAbsPctError}%; <abbr title="Gate 0 — контрольный порог допуска пилота">порог пилота</abbr> проверяется только по реальным чекам)</span>`
    : rep.within10PctGate
      ? `<span style="color:#15803d;font-weight:900;"><abbr title="Gate 0">Порог пилота пройден</abbr> (ср. |Δ| ${rep.meanAbsPctError}% ≤ 10%)</span>`
      : `<span style="color:#b45309;font-weight:900;">Выше <abbr title="Gate 0">порога пилота</abbr> (ср. |Δ| ${rep.meanAbsPctError}% &gt; 10%)</span>`;

  const regRows = rep.byRegion
    .map(
      (r) => `
      <div style="display:flex;justify-content:space-between;gap:6px 8px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.08);flex-wrap:wrap;">
        <span><b>${escapeHtml(r.regionName)}</b> <span class="x5-sub">(${r.rowsCount} поз.)</span></span>
        <span>Чек ${fmt(r.totalActualRub)}\u00a0₽ vs Росстат ${fmt(r.totalRosstatRub)}\u00a0₽ · <b style="color:${Math.abs(r.deltaPct) <= 10 ? "#15803d" : "#b91c1c"};">${fmtDelta(r.deltaPct)}%</b></span>
      </div>`,
    )
    .join("");

  const prodRows = rep.byProduct
    .slice(0, 10)
    .map(
      (p) => `
      <div style="display:flex;justify-content:space-between;gap:6px 8px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.08);flex-wrap:wrap;">
        <span><b>${escapeHtml(p.productName)}</b> <span class="x5-sub">(${escapeHtml(p.unit)} · ${p.totalQty} шт.)</span></span>
        <span>${fmt(p.avgActualUnitRub)}\u00a0₽ vs ${fmt(p.avgRosstatUnitRub)}\u00a0₽ · <b style="color:${Math.abs(p.deltaPct) <= 10 ? "#15803d" : "#b91c1c"};">${fmtDelta(p.deltaPct)}%</b></span>
      </div>`,
    )
    .join("");

  return `
    ${demoBanner}${errBanner}
    <div style="padding:9px 11px;border-radius:10px;background:#fff;border:1px solid #cde4cb;margin-bottom:8px;">
      <div><b>Файл:</b> ${escapeHtml(rep.fileName)} · Чеков: <b>${rep.receiptsCount}</b> · Совпало позиций: <b>${rep.matchedRows}</b>${rep.unmatchedRows + rep.invalidRows > 0 ? ` (пропущено: ${rep.unmatchedRows + rep.invalidRows})` : ""}</div>
      <div style="margin-top:3px;">Сумма чеков: <b>${fmt(rep.totalActualRub)} ₽</b> vs расчёт конструктора (Росстат): <b>${fmt(rep.totalRosstatRub)} ₽</b> · Итого дельта: <b>${fmtDelta(rep.totalDeltaRub)} ₽ (${fmtDelta(rep.totalDeltaPct)}%)</b> · ${gateBadge}</div>
    </div>
    <div class="fund-compare-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr));margin-top:0;">
      <div class="fund-compare-card" style="background:#fff;">
        <b>Расхождение по регионам</b>
        <div style="margin-top:6px;font-size:12px;">${regRows}</div>
      </div>
      <div class="fund-compare-card" style="background:#fff;">
        <b>Расхождение по позициям (топ-10 по |Δ%|)</b>
        <div style="margin-top:6px;font-size:12px;">${prodRows}</div>
      </div>
    </div>
  `;
}

function applyReceiptReconcileCsv(csvText: string, fileName: string) {
  const out = document.getElementById("fund-reconcile-output");
  const exportBtn = document.getElementById("btn-export-reconcile-csv") as HTMLButtonElement | null;
  const rep = reconcileReceiptsCsv(csvText, fileName);
  lastReconcileReport = rep;
  if (out) out.innerHTML = renderReconcileReportHtml(rep);
  if (exportBtn) exportBtn.style.display = rep.matchedRows > 0 ? "inline-flex" : "none";
}

document.getElementById("btn-dl-reconcile-template")?.addEventListener("click", () => {
  const csv = buildEmptyReceiptReconcileTemplateCsv();
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "pilot-receipts-template.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Пустой шаблон CSV (0 строк, без ПДн) скачан");
  playSfx("click");
});

document.getElementById("btn-load-reconcile-demo")?.addEventListener("click", () => {
  applyReceiptReconcileCsv(buildDemoReceiptReconcileCsv(), "DEMO-5555-reconcile.csv");
  showToast("Загружен синтетический пример ДЕМО (5555)");
  playSfx("click");
});

document.getElementById("fund-reconcile-file")?.addEventListener("change", async (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > MAX_RECONCILE_CSV_BYTES) {
    lastReconcileReport = null;
    const out = document.getElementById("fund-reconcile-output");
    const exportBtn = document.getElementById("btn-export-reconcile-csv") as HTMLButtonElement | null;
    if (out) {
      out.innerHTML = `<div style="padding:8px 10px;border-radius:9px;background:#fdecec;border:1px solid #f5c2c2;color:#991b1b;font-size:12px;">CSV чеков слишком большой (лимит 256 КБ) — разбейте файл на части.</div>`;
    }
    if (exportBtn) exportBtn.style.display = "none";
    showToast("CSV чеков слишком большой (лимит 256 КБ)");
    input.value = "";
    return;
  }
  try {
    const text = await file.text();
    applyReceiptReconcileCsv(text, file.name);
    showToast(`Сверка чеков выполнена: ${lastReconcileReport?.fileName || "receipts.csv"}`);
  } catch {
    showToast("Не удалось прочитать CSV-файл");
  } finally {
    input.value = "";
  }
});

document.getElementById("btn-export-reconcile-csv")?.addEventListener("click", () => {
  if (!lastReconcileReport || lastReconcileReport.matchedRows === 0) return;
  const csv = exportReconcileReportCsv(lastReconcileReport);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "x5-receipt-reconcile-report-0pii.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Отчёт сверки (обезличенный CSV) скачан");
  playSfx("click");
});

// Section 6c: Live OFD / X5 OpenAPI integration test stand (FundCore)
function renderOfdStandReport(report: OfdStandRunReport): string {
  const badgeBg = report.allPassed ? "#e9f6e8" : "#fdecec";
  const badgeColor = report.allPassed ? "#15803d" : "#b91c1c";
  const badgeText = report.allPassed
    ? `ПРОЙДЕНО 5/5 ШАГОВ · ${report.totalDurationMs} мс`
    : "ОШИБКА НА ОДНОМ ИЗ ШАГОВ";
  const rows = report.steps
    .map(
      (s) => `
      <div style="padding:8px 10px;border-radius:10px;background:#fff;border:1px solid ${s.ok ? "#cde4cb" : "#f5c2c2"};display:flex;flex-direction:column;gap:3px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <b style="font-size:12.5px;">${s.step}. ${escapeHtml(s.label)}</b>
          <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:11.5px;color:${s.ok ? "#15803d" : "#b91c1c"};font-weight:800;">${escapeHtml(s.method)} ${escapeHtml(s.endpoint)} · HTTP ${s.httpStatus} · ${s.durationMs} мс</span>
        </div>
        <div class="x5-sub" style="font-size:12px;">${escapeHtml(s.summary)}</div>
      </div>`,
    )
    .join("");
  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
      <span style="padding:3px 9px;border-radius:999px;background:${badgeBg};color:${badgeColor};font-weight:900;font-size:12px;">${badgeText}</span>
      <span class="x5-sub" style="font-size:11.5px;">${escapeHtml(report.standLabel)}</span>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px;">${rows}</div>
    <div class="x5-sub" style="margin-top:8px;font-size:11.5px;">
      Контракт: <code>${escapeHtml(report.contractFile)}</code> · QR: <code>${escapeHtml(report.qrJti)}</code> · Чек: <code>${escapeHtml(report.receiptHash)}</code> · Кейс: <code>${escapeHtml(report.caseCode)}</code> (<code>${escapeHtml(report.finalImpactStatus)}</code>) · <abbr title="0-PII, 152-ФЗ">Без ПДн</abbr>: <b>${report.piiFreeVerified ? "подтверждено" : "ошибка"}</b>
    </div>
  `;
}

document.getElementById("btn-run-ofd-stand")?.addEventListener("click", async () => {
  const btn = document.getElementById("btn-run-ofd-stand") as HTMLButtonElement | null;
  const out = document.getElementById("fund-ofd-stand-output");
  if (!out) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Выполняется...";
  }
  try {
    const regionSel = document.getElementById("fund-topup-region") as HTMLSelectElement | null;
    const regionId = regionSel?.value || "sa";
    const report = await runOfdIntegrationStand(createIsolatedMemoryTransport(), {
      regionId,
      amountRub: 5000,
      posTerminalId: "X5-TEST-POS-5555",
      standMode: "in_process_mock",
    });
    out.innerHTML = renderOfdStandReport(report);
    showToast(
      report.allPassed
        ? `Тестовый стенд ОФД: 5/5 шагов пройдено (${report.receiptHash})`
        : "Тестовый стенд: зафиксировано расхождение",
    );
    playSfx("click");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Непредвиденная ошибка стенда";
    out.textContent = `Ошибка тестового стенда: ${msg}`;
    showToast("Ошибка при проверке интеграции");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Проверить интеграцию";
    }
  }
});

if (import.meta.env.VITE_FUNDCORE_ONLY === "1") {
  document.documentElement.classList.add("x5-fundcore-only");
  document
    .querySelectorAll<HTMLElement>(
      '[data-stage2-only], #x5-btn-goto-wardrobe, a[href*="room.html"], a[href*="learn.html"], a[href*="games.html"], a[href*="deeds.html"], a[href*="bathroom.html"]',
    )
    .forEach((el) => {
      el.style.display = "none";
    });
  document.querySelectorAll<HTMLElement>("[data-fundcore-only]").forEach((el) => {
    el.hidden = false;
    el.style.display = "";
  });
}

mountCardLinkWidget({
  container: byId("fund-card-link-mount"),
  compact: false,
  onDonationCredited: async ({ receipt, receiptHash }) => {
    await shell.refreshState();
    await renderAdminMonitor();
    showToast(`Демо-чек: +${receipt.charityRub} ₽ зачислено в фонд (${receiptHash})`);
  },
});

function openDetailsForHash() {
  const rawHash = window.location.hash.replace(/^#/, "");
  if (!rawHash) return;
  let targetId = rawHash;
  try {
    targetId = decodeURIComponent(rawHash);
  } catch {
    // ignore malformed hash
  }
  const target = document.getElementById(targetId);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) {
    target.open = true;
  }
  const parentDetails = target.closest("details");
  if (parentDetails) {
    parentDetails.open = true;
  }
  requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
openDetailsForHash();
window.addEventListener("hashchange", openDetailsForHash);

// Start 60s jury tour AFTER full async layout & listener registration (prevents scroll drift & click races)
{
  const fundUrlParams = new URLSearchParams(window.location.search);
  const tourParam = fundUrlParams.get("tour");
  const stepParam = Number(fundUrlParams.get("step") || (tourParam === "5" ? 5 : 2));
  if (tourParam === "1" || tourParam === "5") {
    const syncStepQuery = (stepNum: number) => {
      try {
        const u = new URL(window.location.href);
        u.searchParams.set("tour", "1");
        u.searchParams.set("step", String(stepNum));
        window.history.replaceState(null, "", `${u.pathname}${u.search}`);
      } catch {
        // ignore history errors in restricted origins
      }
    };
    const fundTourSteps = [
      {
        title: "2. Карта 85 регионов РФ по доплате до равного стола",
        body: "Полностью офлайн-картограмма всех 85 субъектов (0 внешних запросов) с фильтрами по 8 округам и пометкой 13 регионов без X5. Клик по любому региону сразу пересчитывает калькулятор ниже.",
        selector: "#fund-region-cartogram",
        stepNumber: 2,
        totalSteps: 5,
        timeHint: "~10 с",
        prevHref: "./index.html?tour=1&step=1",
        nextLabel: "Далее: Доплата →",
        onEnter: () => syncStepQuery(2),
      },
      {
        title: "3. Калькулятор доплаты фонду на N семей + сверка чеков",
        body: "Сравнение «Без доплаты (5 000 ₽)» vs «С региональной доплатой до равного стола» на N семей и бюджет 1 млн ₽. Ниже в разделе 2 — CSV-сверка реальных чеков без выдуманных данных.",
        selector: "#fund-topup-calculator",
        stepNumber: 3,
        totalSteps: 5,
        timeHint: "~10 с",
        nextHref: "./index.html?r=sa&b=5000&tour=1&step=4#checklist",
        nextLabel: "Далее: Чек-лист семьи →",
        onEnter: () => syncStepQuery(3),
      },
      {
        title: "5. Проверка интеграции ОФД / X5 API (тестовый стенд)",
        body: "Сквозной цикл по контракту ядра docs/openapi-core.yaml (11 маршрутов FundCore без игр): выпуск QR → погашение на кассе (403/410) → обезличенный чек X5D-* → «Трек помощи». Этап 2 (удержание) — строго добровольно, без авто-увода.",
        selector: "#fund-integration-stand",
        stepNumber: 5,
        totalSteps: 5,
        timeHint: "~15 с",
        prevHref: "./index.html?r=sa&b=5000&tour=1&step=4#checklist",
        actionLabel: "Запустить стенд",
        onAction: () => {
          document.getElementById("btn-run-ofd-stand")?.click();
        },
        nextLabel: "Завершить тур",
        onEnter: () => syncStepQuery(5),
      },
    ];
    const startIdx = stepParam === 5 ? 2 : stepParam === 3 ? 1 : 0;
    requestAnimationFrame(() => startInteractiveTour(fundTourSteps, startIdx));
  }
}
