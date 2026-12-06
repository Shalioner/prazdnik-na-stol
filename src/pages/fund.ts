import { mountCardLinkWidget } from "../components/cardLinkWidget";
import { startInteractiveTour } from "../components/tour";
import { CAMPAIGNS, CHAIN_LABELS } from "../core/catalogs";
import {
  buildCustomPriceTemplateCsv,
  buildDemoStorePriceCsv,
  buildHolidayBasket,
  computeFundRegionalImpact,
  fundImpactToCsv,
  loadCustomPriceOverride,
  parseCustomPricesCsv,
  REGIONS_DATASET,
  saveCustomPriceOverride,
} from "../core/pricing";
import { playSfx } from "../core/sound";
import { DEMO_CONDITIONS_DISCLAIMER, PARTNERS_CONFIG } from "../data/partners";
import { initX5Shell } from "../game/shell";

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
      x5CharityDiscount: true,
      diet: defaultDiet,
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

// Section 5b: 1M RUB regional impact calculator across all 85 regions (real Rosstat 10-2026)
let activeFundBudget = 1_000_000;
function renderFundImpact(budgetRub: number) {
  activeFundBudget = budgetRub;
  const summary = computeFundRegionalImpact(budgetRub);
  const medianNote = document.getElementById("fund-impact-median-note");
  if (medianNote) {
    medianNote.textContent = `Медиана полной корзины (25 поз., −5%) по 85 субъектам РФ: ${summary.medianTableCostRub.toLocaleString("ru-RU")} ₽ → ~${summary.familiesAtMedian} семей на ${budgetRub.toLocaleString("ru-RU")} ₽ (${summary.dataPeriod})`;
  }
  const renderRows = (rows: typeof summary.mostAffordable) =>
    rows
      .map(
        (r) =>
          `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px dashed rgba(0,0,0,0.08);">
            <span><b>${r.regionName}</b> <span class="x5-sub">(${r.fullTableCostRub.toLocaleString("ru-RU")} ₽ · ${r.hasX5 ? "X5" : "без X5"})</span></span>
            <b style="white-space:nowrap;">${r.familiesCoveredByRealCost} семей</b>
          </div>`,
      )
      .join("");
  const affEl = document.getElementById("fund-impact-affordable");
  const expEl = document.getElementById("fund-impact-expensive");
  if (affEl) affEl.innerHTML = renderRows(summary.mostAffordable);
  if (expEl) expEl.innerHTML = renderRows(summary.mostExpensive);

  document.querySelectorAll<HTMLButtonElement>("[data-fund-budget]").forEach((btn) => {
    const val = Number(btn.dataset.fundBudget || 0);
    btn.className = val === budgetRub ? "btn-primary" : "btn-secondary";
  });
}
renderFundImpact(1_000_000);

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
function refreshCustomCsvStatus() {
  const active = loadCustomPriceOverride();
  const statusEl = document.getElementById("fund-csv-status");
  const resetBtn = document.getElementById("btn-reset-custom-csv") as HTMLButtonElement | null;
  if (active) {
    if (statusEl) {
      statusEl.textContent = `Активен загруженный прайс «${active.fileName}» (${active.matchedCount} товаров, ${active.uploadedAt}). Все расчёты на сайте пересчитаны локально.`;
    }
    if (resetBtn) resetBtn.style.display = "inline-flex";
  } else {
    if (statusEl) {
      statusEl.textContent = "Сейчас активны официальные цены Росстата (октябрь 2026). Файл не отправляется на сервер.";
    }
    if (resetBtn) resetBtn.style.display = "none";
  }
  renderFundRegionComparisons();
  renderFundImpact(activeFundBudget);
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
  const csv = buildCustomPriceTemplateCsv("mow", 1.0);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "x5-store-price-template.csv";
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("Шаблон CSV скачан — отредактируйте цены и загрузите обратно");
});

document.getElementById("fund-csv-file")?.addEventListener("change", async (ev) => {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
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

if (new URLSearchParams(window.location.search).get("tour") === "5") {
  startInteractiveTour(
    [
      {
        title: "Кабинет БФ «Выручаем» и план на 180 дней",
        body: "Здесь собраны реальные цены Росстата (октябрь 2026) по 85 регионам, расчёт охвата семей на 1 млн ₽ с CSV-выгрузкой, честная таблица «реально vs демо», iframe-вставка (?embed=1) и OpenAPI с OAuth2.",
        selector: "#fund-impact-section",
        actionLabel: "К конструктору →",
        actionHref: "./index.html",
      },
    ],
    0,
  );
}

const iframeCode = `<iframe\n  src="https://shalioner.github.io/x5/holiday.html?embed=1"\n  title="X5 Выручаем — Праздник на стол"\n  width="100%"\n  height="760"\n  style="border:0;border-radius:20px;box-shadow:0 8px 30px rgba(0,0,0,0.08)"\n  loading="lazy"\n></iframe>`;

const campaignJson = JSON.stringify(
  {
    platform: "x5-vyruchaem-engine-v2",
    privacy: "0-PII (152-ФЗ)",
    chains: Object.keys(CHAIN_LABELS),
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

byId("fund-iframe-code").textContent = iframeCode;
byId("fund-campaign-json").textContent = campaignJson;

byId("btn-copy-iframe").onclick = async () => {
  try {
    await navigator.clipboard.writeText(iframeCode);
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

mountCardLinkWidget({
  container: byId("fund-card-link-mount"),
  compact: false,
  onDonationCredited: async ({ receipt, receiptHash }) => {
    await shell.refreshState();
    showToast(`Демо-чек: +${receipt.charityRub} ₽ зачислено в фонд (${receiptHash})`);
  },
});
