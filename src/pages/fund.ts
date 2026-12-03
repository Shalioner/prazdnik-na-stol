import { mountCardLinkWidget } from "../components/cardLinkWidget";
import { CAMPAIGNS, CHAIN_LABELS } from "../core/catalogs";
import { buildHolidayBasket, REGIONS_DATASET } from "../core/pricing";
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
  { key: "north", regionId: "sa", settlement: "village" as const },
  { key: "mow", regionId: "mow", settlement: "megapolis" as const },
];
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
    edlpEl.textContent = `Ориентир «Чижик EDLP» (демо ×0,86): ${b.totalEdlp.toLocaleString("ru-RU")} ₽ (экономия ~${b.savedByEdlpPct}%)`;
  }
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
