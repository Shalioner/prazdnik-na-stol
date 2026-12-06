import { renderQrSvg } from "../components/qrSvg";
import { onVoicesReady, speakRussianText, stopRussianSpeech } from "../components/speech";
import { startInteractiveTour } from "../components/tour";
import {
  renderAchievementTrophySvg,
  renderDeckEmblemSvg,
  renderTierStarBadgeSvg,
  renderX5BannerArtSvg,
} from "../components/x5Vectors";
import { CAMPAIGNS, CHARITY_EVENTS } from "../core/catalogs";
import { splitAmountEqually } from "../core/engine";
import {
  ALLERGEN_LABELS,
  CERTIFICATE_TYPES,
  REGIONS_DATASET,
  buildHolidayBasket,
  calculateBasketNutrition,
  compareAgainstCarbHeavyBaseline,
  formatFamilyMessengerText,
  groupItemsByDepartment,
  loadCustomPriceOverride,
  saveCustomPriceOverride,
  suggestReplacements,
} from "../core/pricing";
import {
  DEFAULT_QR_TTL_SECONDS,
  encodeDemoQrPayload,
  formatTtlCountdown,
  getQrTokenRemainingMs,
  getQrTokenStatus,
  issueDemoQrToken,
  redeemDemoQrToken,
  type DemoQrToken,
} from "../core/qrToken";
import { calculateRounding, ledgerToCsvExport, ledgerToJsonExport } from "../core/rounding";
import { escapeHtml } from "../core/sanitize";
import { playSfx } from "../core/sound";
import { apiClient } from "../core/transport";
import {
  RUSSIAN_SETTLEMENTS,
  searchSettlements,
  type SettlementOption,
} from "../data/settlements";
import type { AllergenKey, CampaignId, CertificateTypeId, DietProfile, SettlementType } from "../core/types";
import { attachSlidingPill, initX5Shell } from "../game/shell";
import { safeStorageGet, safeStorageSet } from "../game/safeStorage";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

function pluralBaskets(n: number, withAdj = false): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const form =
    mod10 === 1 && mod100 !== 11
      ? "набор"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "набора"
        : "наборов";
  if (!withAdj) return `${n} ${form}`;
  const adj = form === "набор" ? "полный праздничный" : "полных праздничных";
  return `${n} ${adj} ${form}`;
}

// Legacy deep-link redirect: holiday.html?tab=fund -> fund.html
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("tab") === "fund") {
  window.location.replace("./fund.html");
}
const isEmbedMode = urlParams.get("embed") === "1";
if (isEmbedMode) {
  document.documentElement.classList.add("x5-embed");
}

const tabsNav = byId("ach-tabs-nav");
const tabsPill = attachSlidingPill(tabsNav, ".ach-tab-btn", "active");

const TAB_IDS = ["constructor", "achievements", "ledger"] as const;
type HolidayTab = (typeof TAB_IDS)[number];

const FONT_STEPS = [0.88, 1.0, 1.15, 1.3, 1.45] as const;

let activeTab: HolidayTab = "constructor";
let activeChSub: "challenges" | "achievements" = "challenges";
let mode: "donor" | "beneficiary" = "donor";
let selectedLocation: SettlementOption = RUSSIAN_SETTLEMENTS[0];
let regionId = selectedLocation.regionId;
let settlement: SettlementType = selectedLocation.settlement;
let certType: CertificateTypeId = "prazdnik";
let budget = 5000;
let x5CharityDiscount = true;
let fontScaleIdx = Math.max(
  0,
  FONT_STEPS.indexOf((Number(safeStorageGet("x5_holiday_font_scale") || "1") as (typeof FONT_STEPS)[number]) || 1),
);
if (!FONT_STEPS[fontScaleIdx]) fontScaleIdx = 1;
let excludedIds: string[] = [];
let pinnedIds: string[] = [];
let qtyOverrides: Record<string, number> = {};
let openReplaceItemId: string | null = null;
let isSpeakingList = false;
let qrViewMode: "checklist" | "token" = "checklist";
let qrTtlSeconds = DEFAULT_QR_TTL_SECONDS;
let activeDemoQrToken: DemoQrToken | null = null;
let qrCountdownTimer: number | null = null;
const diet: DietProfile = {
  household: "family_kids",
  gentleDiet: false,
  noSugar: false,
  noOven: false,
  allergies: [],
};
const collapsedDecks = new Set<string>();
const openQuizTasks = new Set<string>();
const checkedStoreItemIds = new Set<string>();
let currentChecklistStorageKey = "";
let storeModeOpen = window.location.hash === "#checklist";

function syncCheckedStoreItemsForKey(storageKey: string) {
  if (storageKey === currentChecklistStorageKey) return;
  currentChecklistStorageKey = storageKey;
  checkedStoreItemIds.clear();
  try {
    const raw = safeStorageGet(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === "string" && id.length > 0) checkedStoreItemIds.add(id);
        }
      }
    }
  } catch {
    // ignore corrupted local checklist state
  }
}

function persistCheckedStoreItems() {
  if (!currentChecklistStorageKey) return;
  safeStorageSet(currentChecklistStorageKey, JSON.stringify([...checkedStoreItemIds]));
}

function buildCurrentBasket() {
  return buildHolidayBasket({
    regionId,
    settlement,
    budget,
    x5CharityDiscount,
    diet,
    excludedIds,
    pinnedIds,
    qtyOverrides,
  });
}

function buildChecklistShareUrl(): string {
  const baseShareOrigin =
    window.location.origin && !window.location.origin.startsWith("file")
      ? `${window.location.origin}${window.location.pathname}`
      : "https://shalioner.github.io/x5/";
  return `${baseShareOrigin}?r=${encodeURIComponent(regionId)}&s=${encodeURIComponent(settlement)}&b=${budget}&h=${encodeURIComponent(diet.household)}&d=${x5CharityDiscount ? "1" : "0"}#checklist`;
}

// Deep-link hydration (?r=sa&s=city&b=5000&h=family_kids&mode=beneficiary&d=1)
(() => {
  const qReg = urlParams.get("r");
  const qStl = urlParams.get("s") as SettlementType | null;
  const qBud = Number(urlParams.get("b"));
  const qHh = urlParams.get("h") as DietProfile["household"] | null;
  const qMode = urlParams.get("mode");
  const qDisc = urlParams.get("d");
  if (qReg) {
    const matched =
      RUSSIAN_SETTLEMENTS.find((item) => item.regionId === qReg && (!qStl || item.settlement === qStl)) ||
      RUSSIAN_SETTLEMENTS.find((item) => item.regionId === qReg);
    if (matched) {
      selectedLocation = matched;
      regionId = matched.regionId;
      settlement = qStl && ["megapolis", "city", "town", "village"].includes(qStl) ? qStl : matched.settlement;
    }
  }
  if (Number.isFinite(qBud) && qBud >= 100 && qBud <= 500_000) {
    budget = Math.round(qBud);
  }
  if (qHh && ["family_kids", "elderly", "couple"].includes(qHh)) {
    diet.household = qHh;
  }
  if (qMode === "donor" || qMode === "beneficiary") {
    mode = qMode;
  }
  if (qDisc === "0" || qDisc === "1") {
    x5CharityDiscount = qDisc === "1";
  }
})();

let shell: Awaited<ReturnType<typeof initX5Shell>>;
let appState: { gender: string; x5: any; promos: any[] } = { gender: "male", x5: null, promos: [] };

const toastEl = byId("ach-toast");
let toastTimer: number | null = null;

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 3200);
}

type MascotPose = "neutral" | "jump" | "heart";
let mascotPoseTimer: number | null = null;

function setMascotGuide(pose: MascotPose, stepLabel: string, hintText: string, revertMs = 0) {
  const card = document.getElementById("mascot-guide-card");
  const sq = document.getElementById("guide-mascot-squirrel") as HTMLImageElement | null;
  const hh = document.getElementById("guide-mascot-hedgehog") as HTMLImageElement | null;
  const stepEl = document.getElementById("mascot-guide-step");
  const hintEl = document.getElementById("mascot-guide-hint");
  if (!card || !sq || !hh) return;

  const poses: Record<MascotPose, [string, string]> = {
    neutral: ["./assets/mascots/squirrel-neutral-front.webp", "./assets/mascots/hedgehog-neutral-34.webp"],
    jump: ["./assets/mascots/squirrel-jump-wave.webp", "./assets/mascots/hedgehog-jump-wave.webp"],
    heart: ["./assets/mascots/squirrel-hand-heart.webp", "./assets/mascots/hedgehog-hand-heart.webp"],
  };
  const [sqSrc, hhSrc] = poses[pose];
  if (!sq.src.endsWith(sqSrc.slice(1))) sq.src = sqSrc;
  if (!hh.src.endsWith(hhSrc.slice(1))) hh.src = hhSrc;
  if (stepEl) stepEl.textContent = stepLabel;
  if (hintEl) hintEl.textContent = hintText;

  card.classList.remove("pose-bounce");
  if (pose !== "neutral") {
    void card.offsetWidth;
    card.classList.add("pose-bounce");
  }

  if (mascotPoseTimer) {
    window.clearTimeout(mascotPoseTimer);
    mascotPoseTimer = null;
  }
  if (revertMs > 0 && pose !== "neutral") {
    mascotPoseTimer = window.setTimeout(() => {
      mascotPoseTimer = null;
      setMascotGuide(
        "neutral",
        activeTab === "ledger"
          ? "Реестр добра"
          : activeTab === "achievements"
            ? "Задания Х5 Клуба"
            : "Шаг 1 · Подбор корзины",
        "Меняйте город, номинал или диету — Белка и Ёж сразу пересчитают корзину, дни и КБЖУ.",
      );
    }, revertMs);
  }
}

function initMascotGuideToggle() {
  const card = document.getElementById("mascot-guide-card");
  const btn = document.getElementById("btn-toggle-mascot-guide");
  if (!card || !btn) return;
  const savedRaw = safeStorageGet("x5_mascot_guide_collapsed");
  const initialCollapsed = savedRaw === null ? window.innerWidth <= 640 : savedRaw === "1";
  const applyCollapsed = (collapsed: boolean, persist: boolean) => {
    card.classList.toggle("collapsed", collapsed);
    btn.textContent = collapsed ? "Показать" : "Свернуть";
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (persist) {
      safeStorageSet("x5_mascot_guide_collapsed", collapsed ? "1" : "0");
    }
  };
  applyCollapsed(initialCollapsed, false);
  btn.onclick = () => {
    playSfx("click");
    applyCollapsed(!card.classList.contains("collapsed"), true);
  };

  // Interactive hover + click for Squirrel & Hedgehog guide mascots
  const sqBtn = document.getElementById("btn-guide-squirrel");
  const hhBtn = document.getElementById("btn-guide-hedgehog");
  const sqImg = document.getElementById("guide-mascot-squirrel") as HTMLImageElement | null;
  const hhImg = document.getElementById("guide-mascot-hedgehog") as HTMLImageElement | null;

  const sqTips = [
    "Кнопка A+ вверху увеличивает шрифт памятки до 145% и перестраивает её в одну колонку для пожилых.",
    "Нажмите «Убрать» у любого продукта в списке — бюджет автоматически перераспределится.",
    "В блоке «Диета и аллергии» можно исключить орехи, цитрусы, глютен, молочное, рыбу, яйца или свинину.",
  ];
  const hhTips = [
    "Запас дней считается по нормам Роспотребнадзора МР 2.3.1.0253-21 для выбранного состава семьи.",
    "Остаток номинала можно одной кнопкой направить поровну в выбранные акции БФ «Выручаем».",
    "Подробности о расчётах и пилоте собраны по ссылке «Для фонда и жюри» внизу страницы.",
  ];
  let sqIdx = 0;
  let hhIdx = 0;

  if (sqBtn && sqImg) {
    sqBtn.addEventListener("mouseenter", () => {
      if (!mascotPoseTimer) sqImg.src = "./assets/mascots/squirrel-jump-wave.webp";
    });
    sqBtn.addEventListener("mouseleave", () => {
      if (!mascotPoseTimer) sqImg.src = "./assets/mascots/squirrel-neutral-front.webp";
    });
    sqBtn.onclick = () => {
      playSfx("jump");
      setMascotGuide("jump", "Подсказка Белки", sqTips[sqIdx++ % sqTips.length], 4200);
    };
  }
  if (hhBtn && hhImg) {
    hhBtn.addEventListener("mouseenter", () => {
      if (!mascotPoseTimer) hhImg.src = "./assets/mascots/hedgehog-jump-wave.webp";
    });
    hhBtn.addEventListener("mouseleave", () => {
      if (!mascotPoseTimer) hhImg.src = "./assets/mascots/hedgehog-neutral-34.webp";
    });
    hhBtn.onclick = () => {
      playSfx("click");
      setMascotGuide("heart", "Подсказка Ежа", hhTips[hhIdx++ % hhTips.length], 4200);
    };
  }
}

function formatDaysRu(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "0 дн.";
  const str = days.toLocaleString("ru-RU", { minimumFractionDigits: days < 10 ? 1 : 0, maximumFractionDigits: 1 });
  return `${str} дн.`;
}

function applyFontScale() {
  const scale = FONT_STEPS[fontScaleIdx] ?? 1.0;
  safeStorageSet("x5_holiday_font_scale", String(scale));
  const shellEl = byId("holiday-main-shell");
  shellEl.style.setProperty("--x5-scale", String(scale));
  const isLarge = scale >= 1.25;
  shellEl.classList.toggle("holiday-scale-high", isLarge);
  byId("font-scale-val").textContent = `${Math.round(scale * 100)}%`;
  const donorDetails = document.getElementById("donor-info-details") as HTMLDetailsElement | null;
  if (donorDetails && isLarge) donorDetails.open = false;
}

function setActiveTab(tab: HolidayTab) {
  activeTab = tab;
  document.querySelectorAll<HTMLElement>(".ach-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  for (const id of TAB_IDS) {
    byId(`tab-${id}`).style.display = id === tab ? "flex" : "none";
  }
  tabsPill.update(true);
  if (tab === "ledger") {
    setMascotGuide(
      "neutral",
      "Шаг 3 · Реестр и округление",
      "Округлите тестовый чек или выгрузите обезличенный реестр (X5D-*) в JSON и CSV.",
    );
  } else if (tab === "achievements") {
    setMascotGuide(
      "neutral",
      "Задания Х5 Клуба",
      "Выполняйте челленджи или подвесьте продуктовый набор на Полку добра за баллы.",
    );
  } else {
    setMascotGuide(
      "neutral",
      "Шаг 1 · Подбор корзины",
      "Выберите город, номинал и состав семьи — сразу посчитаем запас дней и баланс КБЖУ по нормам Роспотребнадзора.",
    );
  }
}

document.querySelectorAll<HTMLElement>(".ach-tab-btn").forEach((btn) => {
  btn.onclick = () => {
    const t = btn.dataset.tab as HolidayTab;
    if (TAB_IDS.includes(t)) setActiveTab(t);
  };
});

// --- Tab 1: Rosstat 85-Region Constructor + Cert Slider/Unlimited + Allergy Bubble + Remainder Routing ---
function syncBudgetControlsUI() {
  const inp = byId<HTMLInputElement>("c-budget-input");
  const slider = byId<HTMLInputElement>("c-budget-slider");
  if (document.activeElement !== inp) inp.value = String(budget);
  slider.value = String(Math.min(100000, Math.max(500, budget)));
  document.querySelectorAll<HTMLElement>("[data-budget]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.budget) === budget);
  });
}

function getActiveCampaignIds(): CampaignId[] {
  const raw = appState.x5?.selectedCampaignIds;
  return Array.isArray(raw) && raw.length ? raw : ["prazdnik"];
}

function renderLocationDropdown(query: string) {
  const drop = byId("c-location-dropdown");
  const matches = searchSettlements(query, 14);
  if (!matches.length) {
    drop.innerHTML = `<div class="x5-sub" style="padding:8px 10px;">Ничего не найдено — попробуйте ввести область или город</div>`;
    return;
  }
  drop.innerHTML = matches
    .map(
      (opt) => `
      <button type="button" class="loc-opt ${opt.id === selectedLocation.id ? "selected" : ""}" data-loc-id="${opt.id}">
        <span style="display:flex;flex-direction:column;gap:1px;">
          <b style="font-size:13px;color:var(--x5-ink);">${opt.name}</b>
          <span class="x5-sub" style="font-size:11px;">${opt.regionName} (${opt.district})</span>
        </span>
        <span class="loc-opt-kind">${opt.kindLabel}</span>
      </button>
    `,
    )
    .join("");
  drop.querySelectorAll<HTMLElement>("[data-loc-id]").forEach((btn) => {
    btn.onclick = () => {
      const opt = RUSSIAN_SETTLEMENTS.find((s) => s.id === btn.dataset.locId);
      if (opt) applySelectedLocation(opt);
    };
  });
}

function applySelectedLocation(opt: SettlementOption) {
  selectedLocation = opt;
  regionId = opt.regionId;
  settlement = opt.settlement;
  const inp = byId<HTMLInputElement>("c-location-input");
  if (inp) inp.value = opt.name;
  const meta = byId("c-location-meta");
  if (meta) meta.textContent = `${opt.regionName} (${opt.district}) · ${opt.kindLabel}`;
  byId("c-location-dropdown").classList.remove("open");
  renderConstructor();
}

function populateConstructorStaticControls() {
  applySelectedLocation(selectedLocation);
  const locInp = byId<HTMLInputElement>("c-location-input");
  const locDrop = byId("c-location-dropdown");
  locInp.onfocus = () => {
    renderLocationDropdown(locInp.value === selectedLocation.name ? "" : locInp.value);
    locDrop.classList.add("open");
  };
  locInp.oninput = () => {
    renderLocationDropdown(locInp.value);
    locDrop.classList.add("open");
  };
  byId("c-location-clear").onclick = () => {
    const isOpen = locDrop.classList.toggle("open");
    if (isOpen) renderLocationDropdown("");
  };
  document.addEventListener("click", (e) => {
    const box = byId("c-loc-box");
    if (box && !box.contains(e.target as Node)) locDrop.classList.remove("open");
  });

  const certWrap = byId("c-cert-types");
  certWrap.innerHTML = CERTIFICATE_TYPES.map(
    (ct, idx) => `<button type="button" class="c-chip-btn ${ct.id === certType ? "active" : ""}" data-cert-type="${ct.id}" ${idx === CERTIFICATE_TYPES.length - 1 ? 'style="grid-column:span 2;"' : ""}>${ct.title}</button>`,
  ).join("");
  certWrap.querySelectorAll<HTMLElement>("[data-cert-type]").forEach((btn) => {
    btn.onclick = () => {
      const nextId = (btn.dataset.certType as CertificateTypeId) || "prazdnik";
      const def = CERTIFICATE_TYPES.find((c) => c.id === nextId);
      certType = nextId;
      certWrap.querySelectorAll<HTMLElement>("[data-cert-type]").forEach((b) => b.classList.toggle("active", b === btn));
      if (def) {
        budget = def.defaultBudget;
        diet.household = def.household;
        if (nextId === "elderly") diet.gentleDiet = true;
        document.querySelectorAll<HTMLElement>("[data-household]").forEach((x) => x.classList.toggle("active", x.dataset.household === diet.household));
        document.querySelectorAll<HTMLElement>("[data-diet-flag='gentleDiet']").forEach((x) => x.classList.toggle("active", Boolean(diet.gentleDiet)));
        syncBudgetControlsUI();
      }
      renderConstructor();
    };
  });

  const allergiesWrap = byId("diet-allergies-grid");
  allergiesWrap.innerHTML = (Object.keys(ALLERGEN_LABELS) as AllergenKey[])
    .map((key) => `<button type="button" class="c-chip-btn" data-allergy="${key}">${ALLERGEN_LABELS[key].label}</button>`)
    .join("");
  allergiesWrap.querySelectorAll<HTMLElement>("[data-allergy]").forEach((btn) => {
    btn.onclick = () => {
      const key = btn.dataset.allergy as AllergenKey;
      const list = new Set(diet.allergies || []);
      if (list.has(key)) list.delete(key);
      else list.add(key);
      diet.allergies = [...list];
      btn.classList.toggle("active", list.has(key));
      renderConstructor();
    };
  });

  const remPicksEl = byId("c-remainder-campaigns-list");
  if (remPicksEl) {
    const activeIds = getActiveCampaignIds();
    remPicksEl.innerHTML = CAMPAIGNS.map((c) => {
      const isActive = activeIds.includes(c.id);
      return `
        <button type="button" class="camp-pick-chip ${isActive ? "active" : ""}" data-rem-camp="${c.id}">
          <b style="font-size:12px;">${isActive ? "✓ " : ""}${c.title}</b>
          <span style="font-size:10.5px;opacity:0.85;">с ${c.dateRangeLabel.replace(" – ", " по ")}</span>
        </button>
      `;
    }).join("");
    remPicksEl.querySelectorAll<HTMLElement>("[data-rem-camp]").forEach((btn) => {
      btn.onclick = async () => {
        const cid = btn.dataset.remCamp as CampaignId;
        const cur = new Set<CampaignId>(getActiveCampaignIds());
        if (cur.has(cid)) {
          if (cur.size > 1) cur.delete(cid);
          else return;
        } else {
          cur.add(cid);
        }
        const res = await shell.postAction("/x5/profile", { selectedCampaignIds: [...cur] });
        if (!res?.success) {
          showToast(res?.error || "Не удалось обновить список акций.");
        }
      };
    });
  }

  const south = buildHolidayBasket({
    regionId: "kda",
    settlement: "village",
    budget: 5000,
    x5CharityDiscount: true,
    diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
  });
  const north = buildHolidayBasket({
    regionId: "sa",
    settlement: "city",
    budget: 5000,
    x5CharityDiscount: true,
    diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
  });
  byId("contrast-south").textContent = `${south.items.length} поз. · ${south.dishes.length} блюд (×${south.region.priceIndex})`;
  byId("contrast-north").textContent = `${north.items.length} поз. · ${north.dishes.length} блюд (×${north.region.priceIndex})`;
  byId("ch-banner-art").innerHTML = renderX5BannerArtSvg();
}

function getActiveDietLabels(): string[] {
  const tags: string[] = [];
  if (diet.gentleDiet) tags.push("Щадящая диета");
  if (diet.noSugar) tags.push("Без сахара");
  if (diet.noOven) tags.push("Без духовки");
  for (const a of diet.allergies || []) {
    const info = ALLERGEN_LABELS[a];
    if (info) tags.push(`Без: ${info.label.split(" (")[0]}`);
  }
  return tags;
}

const MAX_DEMO_SINGLE_DONATION_RUB = 100_000;

function renderConstructor() {
  byId("btn-mode-donor").classList.toggle("active", mode === "donor");
  byId("btn-mode-beneficiary").classList.toggle("active", mode === "beneficiary");
  const donorInfoEl = document.getElementById("donor-info-details");
  if (donorInfoEl) donorInfoEl.style.display = mode === "donor" ? "block" : "none";
  applyFontScale();
  syncBudgetControlsUI();

  const basket = buildCurrentBasket();
  const customOverride = loadCustomPriceOverride();
  const customBanner = document.getElementById("c-custom-price-banner");
  const customBannerText = document.getElementById("c-custom-price-text");
  if (customBanner && customBannerText) {
    const isCustom = Boolean(basket.customPriceApplied && customOverride);
    customBanner.classList.toggle("active", isCustom);
    if (isCustom && customOverride) {
      customBannerText.textContent = `Активен прайс магазина: ${customOverride.fileName} (${customOverride.matchedCount} поз. · вместо Росстата 10-2026).`;
    }
  }

  const activeTags = getActiveDietLabels();
  byId("diet-active-count").textContent = String(activeTags.length);
  const tagsHtml = activeTags.map((t) => `<span class="diet-mini-tag">${t}</span>`).join("");
  byId("diet-summary-tags").innerHTML = tagsHtml;
  byId("c-diet-card-note").innerHTML = tagsHtml;

  const certInfo = CERTIFICATE_TYPES.find((c) => c.id === certType) || CERTIFICATE_TYPES[0];
  byId("c-card-cert-kicker").textContent = `${certInfo.title.toUpperCase()} · БФ X5 «ВЫРУЧАЕМ» · ${mode === "donor" ? "ДЛЯ ДОНОРА" : "ПО СЕРТИФИКАТУ"}`;

  byId("c-card-title").textContent = `${selectedLocation.name} · ${selectedLocation.regionName}`;
  byId("c-card-summary").innerHTML =
    `<span class="summary-pill">Номинал: <b>${budget.toLocaleString("ru-RU")} ₽</b></span>` +
    `<span class="summary-pill accent">По списку: <b>${basket.totalFinal.toLocaleString("ru-RU")} ₽</b></span>` +
    `<span class="summary-pill">Остаток: <b>${basket.remaining.toLocaleString("ru-RU")} ₽</b></span>` +
    (basket.savedByDiscount > 0 ? `<span class="summary-pill">Скидка −5%: <b>${basket.savedByDiscount.toLocaleString("ru-RU")} ₽</b></span>` : "");

  const statusPill = document.getElementById("c-budget-status-pill");
  if (statusPill) {
    const isTight = basket.remaining < 150;
    statusPill.className = `budget-status-pill ${isTight ? "tight" : "ok"}`;
    statusPill.textContent = isTight
      ? `Денег хватает, почти впритык · Остаток ${basket.remaining.toLocaleString("ru-RU")} ₽`
      : `Денег хватает · Останется ${basket.remaining.toLocaleString("ru-RU")} ₽`;
  }

  const chainsBanner = document.getElementById("c-chains-status-banner");
  if (chainsBanner) {
    if (basket.region.chains.length > 0) {
      const chainNames = basket.region.chains
        .map((c) => (c === "5ka" ? "«Пятёрочка»" : c === "perekrestok" ? "«Перекрёсток»" : "«Чижик»"))
        .join(", ");
      chainsBanner.className = "chains-banner ok";
      chainsBanner.textContent = `Сети X5 в регионе: ${chainNames} — сертификат «Праздник на стол» работает на кассе.`;
    } else {
      chainsBanner.className = "chains-banner warn";
      chainsBanner.textContent = `В регионе «${basket.region.name}» пока нет магазинов X5 — расчёт по ценам Росстата подходит для локальных закупок НКО, а помочь семьям можно на праздникнастол.рф.`;
    }
  }

  const famTag = byId("c-budget-families-tag");
  const multiBanner = byId("c-multi-basket-banner");
  if (basket.basketCount > 1) {
    famTag.textContent = pluralBaskets(basket.basketCount);
    multiBanner.style.display = "block";
    multiBanner.textContent = `На ${budget.toLocaleString("ru-RU")} ₽ соберётся ${pluralBaskets(basket.basketCount, true)} для семей (по ${basket.singleBasketFinal.toLocaleString("ru-RU")} ₽). Ниже список 1 набора:`;
  } else {
    famTag.textContent = "1 набор";
    multiBanner.style.display = "none";
  }

  const activeCids = getActiveCampaignIds();
  const remPicksEl = byId("c-remainder-campaigns-list");
  if (remPicksEl) {
    remPicksEl.querySelectorAll<HTMLElement>("[data-rem-camp]").forEach((btn) => {
      const cid = btn.dataset.remCamp as CampaignId;
      const isAct = activeCids.includes(cid);
      btn.classList.toggle("active", isAct);
      const bEl = btn.querySelector("b");
      const cfg = CAMPAIGNS.find((c) => c.id === cid);
      if (bEl && cfg) bEl.textContent = `${isAct ? "✓ " : ""}${cfg.title}`;
    });
  }
  const splitShares = splitAmountEqually(basket.remaining, activeCids);
  byId("c-remainder-amt").textContent = `${basket.remaining.toLocaleString("ru-RU")} ₽`;
  byId("c-remainder-print-note").textContent =
    basket.remaining > 0
      ? splitShares.length > 1
        ? `Поровну (${splitShares.length}): ${splitShares.map((s) => `${s.title} (${s.amountRub} ₽ · ${s.dateRangeLabel})`).join(" + ")}`
        : `В акцию «${splitShares[0].title}» (с ${splitShares[0].dateRangeLabel.replace(" – ", " по ")})`
      : "Бюджет использован полностью — можно добавить любую сумму сверх списка";
  const routeBtn = byId<HTMLButtonElement>("btn-route-remainder");
  routeBtn.disabled = basket.remaining <= 0;

  const donateBtn = byId<HTMLButtonElement>("btn-donate-holiday-basket");
  const overDemoLimit =
    budget > MAX_DEMO_SINGLE_DONATION_RUB ||
    (basket.totalFinal || basket.totalEdlp || 0) > MAX_DEMO_SINGLE_DONATION_RUB ||
    basket.remaining > MAX_DEMO_SINGLE_DONATION_RUB;
  donateBtn.classList.toggle("is-limit-disabled", overDemoLimit);
  donateBtn.dataset.limitDisabled = overDemoLimit ? "true" : "false";
  donateBtn.title = overDemoLimit ? "Демо-лимит одного взноса — 100 000 ₽" : "";
  const limitHintEl = document.getElementById("c-donate-limit-hint");
  if (limitHintEl) limitHintEl.style.display = overDemoLimit ? "block" : "none";

  const qrPayload = buildChecklistShareUrl();
  const qrWrapEl = byId("c-qr-wrap");
  const qrTitleEl = document.getElementById("c-qr-title");
  const qrHashEl = byId("c-qr-hash");
  const qrSafetyEl = document.getElementById("c-qr-safety-note");
  const qrTtlBox = document.getElementById("c-qr-ttl-controls");
  const qrStatusBadge = document.getElementById("c-qr-status-badge");
  const qrAmountLbl = document.getElementById("c-qr-amount-lbl");
  const redeemBtn = document.getElementById("btn-test-redeem-qr") as HTMLButtonElement | null;

  document.querySelectorAll<HTMLElement>("#qr-mode-tabs [data-qr-mode]").forEach((b) => {
    b.classList.toggle("active", b.dataset.qrMode === qrViewMode);
  });
  document.querySelectorAll<HTMLElement>("#c-qr-ttl-controls [data-qr-ttl]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.qrTtl) === qrTtlSeconds);
  });

  if (qrViewMode === "checklist") {
    qrWrapEl.classList.remove("is-expired");
    qrWrapEl.innerHTML = renderQrSvg(qrPayload, { sizePx: 96, margin: 2 });
    if (qrTitleEl) qrTitleEl.innerHTML = "<b>праздникнастол.рф</b>";
    qrHashEl.textContent = "Офлайн-чеклист";
    if (qrSafetyEl) qrSafetyEl.textContent = "Только список покупок · не для оплаты на кассе";
    qrTtlBox?.classList.remove("active");
  } else {
    if (
      !activeDemoQrToken ||
      activeDemoQrToken.amountRub !== budget ||
      activeDemoQrToken.regionId !== regionId ||
      activeDemoQrToken.ttlSeconds !== qrTtlSeconds
    ) {
      activeDemoQrToken = issueDemoQrToken({
        amountRub: budget,
        regionId,
        ttlSeconds: qrTtlSeconds,
        previousToken: activeDemoQrToken,
      });
    }
    const tok = activeDemoQrToken;
    const tokStatus = getQrTokenStatus(tok);
    const remMs = getQrTokenRemainingMs(tok);
    qrWrapEl.classList.toggle("is-expired", tokStatus !== "active");
    qrWrapEl.innerHTML = renderQrSvg(encodeDemoQrPayload(tok), { sizePx: 96, margin: 2 });
    if (qrTitleEl) qrTitleEl.innerHTML = "<b>Демо-QR кассы (1 раз)</b>";
    qrHashEl.textContent = tok.jti;
    if (qrSafetyEl) {
      qrSafetyEl.textContent =
        tokStatus === "active"
          ? "Демо-превью · боевой QR подписывает только сервер X5"
          : tokStatus === "redeemed"
            ? "Погашен 1 раз · повторный скан вернёт 410 Gone"
            : "Токен истёк · нажмите «Новый QR»";
    }
    qrTtlBox?.classList.add("active");
    if (qrAmountLbl) qrAmountLbl.textContent = `Любая сумма: ${tok.amountRub.toLocaleString("ru-RU")} ₽`;
    if (qrStatusBadge) {
      qrStatusBadge.className = `qr-status-badge ${tokStatus === "active" ? "active" : tokStatus === "redeemed" ? "redeemed" : "expired"}`;
      qrStatusBadge.textContent =
        tokStatus === "active"
          ? `Активен · ${formatTtlCountdown(remMs)}`
          : tokStatus === "redeemed"
            ? "Погашен (1/1)"
            : "Истёк (410 Gone)";
    }
    if (redeemBtn) {
      redeemBtn.textContent = tokStatus === "redeemed" ? "Повторный скан (410)" : "Тест списания (1 раз)";
    }
  }

  const dishesList = byId("c-dishes-list");
  dishesList.innerHTML = basket.matchedRecipes.length
    ? basket.matchedRecipes
        .map(
          (r) => `
          <details class="recipe-card" data-recipe-id="${escapeHtml(r.id)}">
            <summary>
              <span>${escapeHtml(r.title)}</span>
              <span class="recipe-meta">${r.minutes} мин · ${escapeHtml(r.cookwareLabel)}</span>
            </summary>
            <div class="recipe-body">
              <div class="recipe-ings"><b>Из вашей корзины:</b> ${escapeHtml(r.ingredientLabels.join(", "))}</div>
              <ol class="recipe-steps">
                ${r.steps.map((st) => `<li>${escapeHtml(st)}</li>`).join("")}
              </ol>
            </div>
          </details>
        `,
        )
        .join("")
    : `<div class="x5-sub">Попробуйте увеличить бюджет или снять ограничения, чтобы собрать готовые блюда.</div>`;

  // Nutrition & days coverage per MP 2.3.1.0253-21
  const nut = calculateBasketNutrition(basket.items, diet.household, basket.basketCount);
  const nutHouseholdEl = document.getElementById("c-nut-household-note");
  const nutKpisEl = document.getElementById("c-nut-kpis");
  const nutMacrosEl = document.getElementById("c-nut-macros");
  const nutSourceEl = document.getElementById("c-nut-source-note");
  if (nutHouseholdEl) {
    nutHouseholdEl.textContent = `${nut.householdNorm.label}: ${nut.householdNorm.compositionLabel} · ${nut.householdNorm.dailyKcal.toLocaleString("ru-RU")} ккал/сут`;
  }
  if (nutKpisEl) {
    const certDaysBlock =
      basket.basketCount > 1
        ? `<div class="nutrition-kpi primary">
            <div class="nutrition-kpi-val">${formatDaysRu(nut.totalCertificateDaysByEnergy)}</div>
            <div class="nutrition-kpi-lbl">Весь сертификат (${basket.basketCount} наб.)</div>
          </div>`
        : "";
    nutKpisEl.innerHTML = `
      <div class="nutrition-kpi primary">
        <div class="nutrition-kpi-val" id="c-nut-days-energy">${formatDaysRu(nut.daysByEnergy)}</div>
        <div class="nutrition-kpi-lbl">Хватит 1 набора по энергии</div>
      </div>
      ${certDaysBlock}
      <div class="nutrition-kpi">
        <div class="nutrition-kpi-val" id="c-nut-days-protein">${formatDaysRu(nut.daysByProtein)}</div>
        <div class="nutrition-kpi-lbl">По суточной норме белка</div>
      </div>
      <div class="nutrition-kpi">
        <div class="nutrition-kpi-val">${nut.totalKcal.toLocaleString("ru-RU")} ккал</div>
        <div class="nutrition-kpi-lbl">Съедобная масса ~${nut.edibleWeightKg.toLocaleString("ru-RU")} кг</div>
      </div>
    `;
  }
  if (nutMacrosEl) {
    nutMacrosEl.innerHTML = `
      <div class="macro-bar-card">
        <div class="macro-bar-top">
          <span>Белки · ${nut.totalProteinG} г</span>
          <span>${nut.energySharePct.protein}% ккал</span>
        </div>
        <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, nut.energySharePct.protein * 3)}%"></div></div>
      </div>
      <div class="macro-bar-card">
        <div class="macro-bar-top">
          <span>Жиры · ${nut.totalFatG} г</span>
          <span>${nut.energySharePct.fat}% ккал</span>
        </div>
        <div class="macro-bar-track"><div class="macro-bar-fill fat" style="width:${Math.min(100, nut.energySharePct.fat * 2)}%"></div></div>
      </div>
      <div class="macro-bar-card">
        <div class="macro-bar-top">
          <span>Углеводы · ${nut.totalCarbsG} г</span>
          <span>${nut.energySharePct.carbs}% ккал</span>
        </div>
        <div class="macro-bar-track"><div class="macro-bar-fill carb" style="width:${Math.min(100, Math.round(nut.energySharePct.carbs * 1.4))}%"></div></div>
      </div>
    `;
  }
  if (nutSourceEl) {
    nutSourceEl.innerHTML =
      `<span><b>Оценка рациона:</b> ${nut.balanceLabel}. Цены: <b>${REGIONS_DATASET.meta.dataPeriod || "октябрь 2026"}</b> (Росстат, 85 субъектов РФ). Нормы <a href="./fund.html#fund-sources">${nut.source.code}</a>.</span>`;
  }

  // Before / After comparison vs carb-heavy baseline on the same budget
  const baEl = document.getElementById("c-nut-before-after");
  if (baEl) {
    const ba = compareAgainstCarbHeavyBaseline(
      basket.items,
      diet.household,
      basket.singleBasketFinal || budget,
      basket.region.prices,
    );
    const maxProtein = Math.max(1, ba.baselineProteinG, ba.balancedProteinG);
    const basePct = Math.max(8, Math.round((ba.baselineProteinG / maxProtein) * 100));
    const balPct = Math.max(8, Math.round((ba.balancedProteinG / maxProtein) * 100));
    baEl.innerHTML = `
      <div style="font-weight:900;color:#1b6615;">Сравнение «До / После» на те же ${ba.budgetRub.toLocaleString("ru-RU")} ₽ (защита от «скрытого голода»)</div>
      <div class="ba-compare-grid">
        <div class="ba-col">
          <div style="font-weight:800;color:#64748b;">Обычная дешёвая закупка</div>
          <div class="x5-sub">Крупы, хлеб, картофель, сладкое</div>
          <div style="margin-top:4px;">Полноценный белок: <b>${ba.baselineProteinG} г</b> (${ba.baselineDaysByProtein} дн. нормы)</div>
          <div class="ba-bar-track" aria-hidden="true"><div class="ba-bar-fill base" style="width:${basePct}%"></div></div>
          <div>Свежие овощи / молочка: <b>${ba.baselineProduceAndDairyCount} поз.</b></div>
        </div>
        <div class="ba-col good">
          <div style="font-weight:800;color:#1b6615;">Наш сбалансированный набор</div>
          <div class="x5-sub">Птица/рыба, яйца, молочка, овощи и фрукты</div>
          <div style="margin-top:4px;">Белок: <b>${ba.balancedProteinG} г</b> (${ba.balancedDaysByProtein} дн. нормы${ba.deltaProteinPct > 0 ? ` · <span style="color:#15803d;">+${ba.deltaProteinPct}%</span>` : ""})</div>
          <div class="ba-bar-track" aria-hidden="true"><div class="ba-bar-fill good" style="width:${balPct}%"></div></div>
          <div>Свежие овощи / молочка: <b>${ba.balancedProduceAndDairyCount} поз.</b></div>
        </div>
      </div>
      <div class="x5-sub" style="margin-top:6px;">${ba.summaryText}</div>
    `;
  }

  const renderReplaceTrayHtml = (item: (typeof basket.items)[number]) => {
    const options = suggestReplacements(item.id, basket, diet, excludedIds);
    const optionsHtml = options.length
      ? options
          .map((opt) => {
            const deltaText =
              opt.priceDeltaRub < 0
                ? `дешевле на ${Math.abs(opt.priceDeltaRub)} ₽`
                : opt.priceDeltaRub > 0
                  ? `дороже на ${opt.priceDeltaRub} ₽`
                  : "та же цена";
            const deltaCls = opt.priceDeltaRub < 0 ? "cheaper" : opt.priceDeltaRub > 0 ? "pricier" : "";
            return `
              <div class="replace-opt-row">
                <div>
                  <b>${escapeHtml(opt.name)}</b> <span class="x5-sub">(${escapeHtml(opt.unit)})</span>
                  <div class="x5-sub">${opt.discountedPrice.toLocaleString("ru-RU")} ₽ · <span class="replace-delta ${deltaCls}">${deltaText}</span></div>
                </div>
                <button type="button" class="c-chip-btn" data-apply-replace="${escapeHtml(opt.id)}" data-replace-from="${escapeHtml(item.id)}">Возьму это</button>
              </div>
            `;
          })
          .join("")
      : `<div class="x5-sub">Подходящих замен с учётом диеты и аллергий не осталось — можно изменить количество или убрать позицию.</div>`;
    return `
      <div class="replace-tray no-print" data-replace-tray="${escapeHtml(item.id)}">
        <div class="replace-tray-head">
          <div class="qty-stepper-inline">
            <span>Количество:</span>
            <button type="button" class="c-chip-btn" data-qty-dec="${escapeHtml(item.id)}" aria-label="Уменьшить количество">−</button>
            <b>${item.qty} шт.</b>
            <button type="button" class="c-chip-btn" data-qty-inc="${escapeHtml(item.id)}" aria-label="Увеличить количество">+</button>
          </div>
          <button type="button" class="c-chip-btn" data-close-replace="1">Закрыть</button>
        </div>
        ${optionsHtml}
      </div>
    `;
  };

  // Render Interactive Offline Store Checklist panel (persisted in localStorage per trip key)
  syncCheckedStoreItemsForKey(`x5_store_checked_${regionId}_${settlement}_${budget}_${diet.household}`);
  const storePanel = document.getElementById("c-store-checklist-panel");
  const storeItemsWrap = document.getElementById("c-store-items-wrap");
  const storeTallyEl = document.getElementById("c-store-tally");
  if (storePanel && storeItemsWrap && storeTallyEl) {
    storePanel.classList.toggle("open", storeModeOpen);
    const totalItems = basket.items.length;
    const checkedItems = basket.items.filter((it) => checkedStoreItemIds.has(it.id));
    const spentRub = checkedItems.reduce((s, it) => s + it.discountedPrice * it.qty, 0);
    const leftBudget = Math.max(0, (basket.singleBasketFinal || budget) - spentRub);
    storeTallyEl.innerHTML = `В тележке: <b>${checkedItems.length} из ${totalItems}</b> · Набрано: <b>${spentRub.toLocaleString("ru-RU")} ₽</b> · Остаток по списку: <b>${leftBudget.toLocaleString("ru-RU")} ₽</b>`;
    const groupedStore = groupItemsByDepartment(basket.items);
    storeItemsWrap.innerHTML = Object.entries(groupedStore)
      .map(
        ([dept, items]) => `
        <div>
          <div style="font-size:12px;font-weight:800;color:#2e8b22;margin-bottom:4px;">${escapeHtml(dept)}</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${items
              .map((item) => {
                const isDone = checkedStoreItemIds.has(item.id);
                const isTrayOpen = openReplaceItemId === item.id;
                return `
                  <div>
                    <div class="store-item-check ${isDone ? "done" : ""}">
                      <label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;">
                        <input type="checkbox" data-store-check="${escapeHtml(item.id)}" ${isDone ? "checked" : ""} />
                        <span><b>${escapeHtml(item.name)}${item.qty > 1 ? ` ×${item.qty}` : ""}</b> <span class="x5-sub">(${escapeHtml(item.unit)})</span></span>
                      </label>
                      <div style="display:flex;align-items:center;gap:8px;">
                        <b style="white-space:nowrap;">${(item.discountedPrice * item.qty).toLocaleString("ru-RU")} ₽</b>
                        <button type="button" class="c-chip-btn ${isTrayOpen ? "active" : ""}" data-toggle-replace="${escapeHtml(item.id)}" style="padding:3px 7px;font-size:11px;">Нет на полке</button>
                      </div>
                    </div>
                    ${isTrayOpen ? renderReplaceTrayHtml(item) : ""}
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `,
      )
      .join("");
  }

  const grouped = groupItemsByDepartment(basket.items);
  const checklistEl = byId("c-checklist-wrap");
  checklistEl.innerHTML = Object.entries(grouped)
    .map(([dept, items]) => `
      <div class="checklist-dept-block">
        <h3 class="checklist-dept-title">Отдел: ${escapeHtml(dept)}</h3>
        <div class="checklist-group">
          ${items
            .map((item) => {
              const isTrayOpen = openReplaceItemId === item.id;
              return `
                <div>
                  <div class="checklist-row">
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span class="print-checkbox" aria-hidden="true"></span>
                      <span class="checklist-dot" style="width:8px;height:8px;border-radius:999px;background:#3fa535;flex-shrink:0;" aria-hidden="true"></span>
                      <div>
                        <div><b>${escapeHtml(item.name)}${item.qty > 1 ? ` ×${item.qty}` : ""}</b></div>
                        <div class="checklist-unit x5-sub">${escapeHtml(item.unit)}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
                      <div style="text-align:right;white-space:nowrap;">
                        <b>${(item.discountedPrice * item.qty).toLocaleString("ru-RU")} ₽</b>
                        ${x5CharityDiscount ? `<div class="x5-sub" style="text-decoration:line-through;">${(item.regionalPrice * item.qty).toLocaleString("ru-RU")} ₽</div>` : ""}
                      </div>
                      <button type="button" class="c-chip-btn no-print" data-exclude-item="${escapeHtml(item.id)}">Есть дома</button>
                      <button type="button" class="c-chip-btn no-print ${isTrayOpen ? "active" : ""}" data-toggle-replace="${escapeHtml(item.id)}">Заменить</button>
                    </div>
                  </div>
                  ${isTrayOpen ? renderReplaceTrayHtml(item) : ""}
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `)
    .join("");

  const bindReplaceTrayHandlers = (container: HTMLElement | null) => {
    if (!container) return;
    container.querySelectorAll<HTMLElement>("[data-exclude-item]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.excludeItem;
        if (id && !excludedIds.includes(id)) {
          excludedIds = [...excludedIds, id];
          pinnedIds = pinnedIds.filter((p) => p !== id);
          delete qtyOverrides[id];
          if (openReplaceItemId === id) openReplaceItemId = null;
          renderConstructor();
        }
      };
    });
    container.querySelectorAll<HTMLElement>("[data-toggle-replace]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleReplace || "";
        openReplaceItemId = openReplaceItemId === id ? null : id;
        renderConstructor();
      };
    });
    container.querySelectorAll<HTMLElement>("[data-close-replace]").forEach((b) => {
      b.onclick = () => {
        openReplaceItemId = null;
        renderConstructor();
      };
    });
    container.querySelectorAll<HTMLElement>("[data-qty-inc]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.qtyInc || "";
        const curItem = basket.items.find((it) => it.id === id);
        if (!curItem) return;
        qtyOverrides[id] = Math.min(5, curItem.qty + 1);
        renderConstructor();
      };
    });
    container.querySelectorAll<HTMLElement>("[data-qty-dec]").forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.qtyDec || "";
        const curItem = basket.items.find((it) => it.id === id);
        if (!curItem) return;
        if (curItem.qty <= 1) {
          if (!excludedIds.includes(id)) excludedIds = [...excludedIds, id];
          delete qtyOverrides[id];
          openReplaceItemId = null;
        } else {
          qtyOverrides[id] = curItem.qty - 1;
        }
        renderConstructor();
      };
    });
    container.querySelectorAll<HTMLElement>("[data-apply-replace]").forEach((b) => {
      b.onclick = () => {
        const nextId = b.dataset.applyReplace || "";
        const prevId = b.dataset.replaceFrom || "";
        if (!nextId || !prevId) return;
        if (!excludedIds.includes(prevId)) excludedIds = [...excludedIds, prevId];
        excludedIds = excludedIds.filter((x) => x !== nextId);
        pinnedIds = [nextId, ...pinnedIds.filter((x) => x !== nextId && x !== prevId)];
        delete qtyOverrides[prevId];
        openReplaceItemId = null;
        playSfx("click");
        renderConstructor();
        showToast("Замена применена — список и рецепты обновлены.");
      };
    });
  };
  bindReplaceTrayHandlers(checklistEl);
  bindReplaceTrayHandlers(storeItemsWrap);

  const editsCount = excludedIds.length + pinnedIds.length + Object.keys(qtyOverrides).length;
  const restoreBtn = byId("btn-restore-excluded");
  restoreBtn.style.display = editsCount > 0 ? "inline-flex" : "none";
  restoreBtn.textContent = `↩ Сбросить правки списка (${editsCount})`;

  const chainsLabel =
    basket.region.chains.length > 0
      ? `Сети X5 в регионе: ${basket.region.chains.map((c) => (c === "5ka" ? "Пятёрочка" : c === "perekrestok" ? "Перекрёсток" : "Чижик")).join(", ")}.`
      : "В этом регионе магазины X5 пока не представлены — расчёт по Росстату справочный, поддержать семьи можно на праздникнастол.рф.";
  const priceOriginLabel = basket.customPriceApplied && customOverride
    ? `Пользовательский CSV-прайс (${customOverride.fileName})`
    : `Официальные средние цены Росстата (${REGIONS_DATASET.meta.dataPeriod || "октябрь 2026"}, 85 субъектов РФ)`;
  byId("c-meta-footer").textContent =
    `${priceOriginLabel} · ${basket.region.district}. ${chainsLabel} Не является публичной офертой и медицинской рекомендацией.`;
}

function setChallengeSubView(view: "challenges" | "achievements") {
  activeChSub = view;
  document.querySelectorAll<HTMLElement>("[data-ch-sub]").forEach((b) => {
    const isSel = b.dataset.chSub === view;
    b.classList.toggle("active", isSel);
    b.setAttribute("aria-selected", String(isSel));
  });
  byId("subview-challenges").style.display = view === "challenges" ? "flex" : "none";
  byId("subview-achievements").style.display = view === "achievements" ? "flex" : "none";
}

// --- Render Dynamic State Across Tabs 2 & 3 ---
function renderHubState() {
  const x5 = appState.x5 || {};
  const achievements = x5.achievements || [];
  const achDone = achievements.filter((a: any) => a.unlocked).length;
  byId("kpi-ach-done").textContent = `${achDone} / ${achievements.length || 8}`;
  byId("kpi-don-rub").textContent = `${(x5.donationsRub || 0).toLocaleString("ru-RU")} ₽`;
  byId("kpi-shelf-cnt").textContent = String(x5.suspendedItemsCount || 0);
  byId("visited-summary").textContent = `Посещено разделов: ${(x5.visitedSections || []).length} / 5`;

  // --- Subview A: Collapsible X5 Challenge Decks ---
  const decks = x5.challengeDecks || [];
  const decksWrap = byId("challenges-decks-wrap");
  decksWrap.innerHTML = decks.map((deck: any) => {
    const isCollapsed = collapsedDecks.has(deck.id);
    const bonusBadge = deck.deckBonusPoints ? `+${deck.deckBonusPoints} ★` : `+${deck.deckBonusCharityRub} ₽`;
    return `
      <div class="ch-deck ${isCollapsed ? "collapsed" : ""}" data-deck-id="${deck.id}">
        <div class="ch-deck-head" data-toggle-deck="${deck.id}">
          <div class="ch-deck-emblem">
            ${renderDeckEmblemSvg(deck.emblemKey)}
            <span class="ch-reward-pill">${bonusBadge}</span>
          </div>
          <div style="flex:1;min-width:200px;">
            <div style="font-size:17px;font-weight:900;color:var(--x5-ink);">${deck.title}</div>
            <div class="x5-sub" style="margin-top:3px;font-size:12.5px;">${deck.cadenceLabel}</div>
            <div class="ch-deck-meta">
              <span class="ch-deck-count-pill">Выполнено ${deck.completedCount}/${deck.totalCount}</span>
              <span class="ch-deck-timer">⏱ ${deck.countdownLabel}</span>
            </div>
          </div>
          <button type="button" class="ch-deck-chev" aria-label="Свернуть блок" aria-expanded="${!isCollapsed}">⌃</button>
        </div>

        <div class="ch-deck-collapse">
          <div class="ch-deck-collapse-inner">
            <div class="ch-deck-body">
              ${deck.tasks.map((t: any) => {
                const quizOpen = openQuizTasks.has(t.id);
                const rewardCircleBg = t.rewardType === "charity" ? "#e30613" : "#008d30";
                const rightHtml =
                  t.actionType === "auto"
                    ? t.claimed
                      ? `<span class="ch-done-pill">✓ Получено</span>`
                      : t.done
                        ? `<button type="button" class="ch-action-pill ch-task-act-btn" data-task-id="${t.id}" data-act-type="${t.actionType}" data-brand="${t.brandId || ""}">${t.actionLabel || "Забрать"}</button>`
                        : `<button type="button" class="ch-action-pill ch-progress-pill" disabled aria-disabled="true" title="Выполните условие (${t.currentCount}/${t.targetCount})">${t.currentCount}/${t.targetCount}</button>`
                    : t.done
                      ? `<span class="ch-done-pill">✓ Выполнено</span>`
                      : t.actionType === "link" && t.actionHref
                        ? (t.actionHref.startsWith("#")
                            ? `<button type="button" class="ch-action-pill ch-internal-jump" data-jump="${t.actionHref}">${t.actionLabel}</button>`
                            : `<a class="ch-action-pill" href="${t.actionHref}">${t.actionLabel}</a>`)
                        : `<button type="button" class="ch-action-pill ch-task-act-btn" data-task-id="${t.id}" data-act-type="${t.actionType}" data-brand="${t.brandId || ""}">${t.actionLabel}</button>`;
                return `
                  <div class="ch-task-row" data-task-row="${t.id}">
                    <div class="ch-task-top">
                      <div class="ch-task-left">
                        <div class="ch-task-icon">
                          <svg viewBox="0 0 42 42" width="42" height="42" fill="none"><circle cx="21" cy="21" r="19" fill="#eef6ec" stroke="#cce5c8" stroke-width="1.5"/><circle cx="21" cy="21" r="11" fill="${rewardCircleBg}"/><text x="21" y="25" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">${t.rewardType === "charity" ? "₽" : "★"}</text></svg>
                          <span class="ch-reward-pill">${t.rewardLabel}</span>
                        </div>
                        <div>
                          <div style="font-size:13.5px;font-weight:800;color:var(--x5-ink);">
                            ${t.title}<span class="ch-task-prog">${t.currentCount}/${t.targetCount}</span>
                          </div>
                          <div class="x5-sub" style="margin-top:2px;">${t.desc}</div>
                        </div>
                      </div>
                      <div>${rightHtml}</div>
                    </div>
                    ${t.actionType === "quiz" && !t.done ? `
                      <div class="ch-quiz-box ${quizOpen ? "open" : ""}" id="quiz-box-${t.id}">
                        <div class="ch-quiz-box-inner">
                          <span class="x5-sub" style="font-weight:700;color:var(--x5-ink);">${t.quizQuestion}</span>
                          <input type="text" class="c-input" id="quiz-inp-${t.id}" placeholder="Ответ..." style="width:110px;padding:6px 10px;" />
                          <button type="button" class="ch-action-pill ch-quiz-submit" data-quiz-id="${t.id}">Ответить</button>
                        </div>
                      </div>
                    ` : ""}
                  </div>
                `;
              }).join("")}
            </div>

            ${deck.allDone && !deck.deckClaimed ? `
              <div class="ch-deck-claim-bar">
                <button type="button" class="btn-primary ch-claim-deck-btn" data-deck="${deck.id}" style="width:100%;">🎁 Забрать бонус блока: +${deck.deckBonusPoints} ★${deck.deckBonusCharityRub ? ` и +${deck.deckBonusCharityRub} ₽ фонду` : ""}</button>
              </div>
            ` : deck.deckClaimed ? `<div class="ch-deck-claim-bar ch-done-pill" style="align-self:flex-start;">✓ Награда блока получена</div>` : ""}
          </div>
        </div>
      </div>
    `;
  }).join("");

  decksWrap.querySelectorAll<HTMLElement>("[data-toggle-deck]").forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.toggleDeck!;
      const nowCollapsed = !collapsedDecks.has(id);
      if (nowCollapsed) collapsedDecks.add(id);
      else collapsedDecks.delete(id);
      const deckEl = el.closest(".ch-deck");
      if (deckEl) deckEl.classList.toggle("collapsed", nowCollapsed);
      const chevEl = deckEl?.querySelector(".ch-deck-chev");
      if (chevEl) chevEl.setAttribute("aria-expanded", String(!nowCollapsed));
    };
  });

  decksWrap.querySelectorAll<HTMLElement>(".ch-internal-jump").forEach((btn) => {
    btn.onclick = () => {
      const href = btn.dataset.jump || "#tab-constructor";
      if (href === "#tab-ledger") setActiveTab("ledger");
      else {
        setActiveTab("constructor");
        if (href === "#c-remainder-box") {
          byId("c-remainder-box")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    };
  });

  decksWrap.querySelectorAll<HTMLButtonElement>(".ch-task-act-btn").forEach((btn) => {
    btn.onclick = async () => {
      const taskId = btn.dataset.taskId || "";
      const actType = btn.dataset.actType || "";
      if (actType === "quiz") {
        const nowOpen = !openQuizTasks.has(taskId);
        if (nowOpen) openQuizTasks.add(taskId);
        else openQuizTasks.delete(taskId);
        byId(`quiz-box-${taskId}`)?.classList.toggle("open", nowOpen);
        return;
      }
      if (btn.disabled) return;
      btn.disabled = true;
      try {
        if (actType === "brand") {
          const opKey = `ch_brand:${taskId}:${btn.dataset.brand || "stanciya_molochnaya"}`;
          const operationId = getPendingOpId(opKey, "ch_brand");
          const res = await shell.postAction("/x5/charity/brand-purchase", {
            brandId: btn.dataset.brand || "stanciya_molochnaya",
            amountRub: 650,
            operationId,
          });
          if (res?.success && res?.data) {
            pendingOpIds.delete(opKey);
            if (res.data.idempotentReplay) {
              showToast("Уже учтено — повторная запись не создана.");
            } else {
              const d = res.data as { charityAdded: number; pointsAdded: number };
              showToast(`Чек СТМ учтён: +${d.charityAdded} ₽ фонду, +${d.pointsAdded} ★!`);
            }
          } else {
            showToast(res?.error || "Не удалось учесть чек СТМ — попробуйте ещё раз.");
          }
          return;
        }
        if (actType === "suspend") {
          const opKey = `ch_suspend:${taskId}`;
          const operationId = getPendingOpId(opKey, "ch_suspend");
          const res = await shell.postAction("/x5/charity/suspend", {
            productName: "Набор свежих овощей (Челлендж)",
            chain: "5ka",
            amountRub: 150,
            operationId,
          });
          if (res?.success && res?.data) {
            pendingOpIds.delete(opKey);
            if (res.data.idempotentReplay) {
              showToast("Уже учтено — повторная запись не создана.");
            } else {
              showToast(`🥫 Товар добавлен на Полку Добра (+150 ₽ · ${res.data.entry?.receiptHash})!`);
            }
          } else {
            showToast(res?.error || "Не удалось добавить товар на Полку добра.");
          }
          return;
        }
        const taskOpKey = `ch_task:${taskId}`;
        const taskOpId = getPendingOpId(taskOpKey, "ch_task");
        const res = await shell.postAction("/x5/challenges/complete", {
          taskId,
          operationId: taskOpId,
        });
        if (res?.success) {
          pendingOpIds.delete(taskOpKey);
          showToast(res.data?.idempotentReplay ? "Уже учтено — повторная запись не создана." : `🎉 Задание засчитано!`);
        } else {
          showToast(`💡 ${res?.error || "Не удалось засчитать задание — попробуйте ещё раз."}`);
        }
      } finally {
        btn.disabled = false;
      }
    };
  });

  decksWrap.querySelectorAll<HTMLButtonElement>(".ch-quiz-submit").forEach((btn) => {
    btn.onclick = async () => {
      if (btn.disabled) return;
      const taskId = btn.dataset.quizId || "";
      const inp = byId<HTMLInputElement>(`quiz-inp-${taskId}`);
      btn.disabled = true;
      try {
        const answer = inp?.value || "";
        const quizOpKey = `ch_quiz:${taskId}:${answer.trim()}`;
        const quizOpId = getPendingOpId(quizOpKey, "ch_quiz");
        const res = await shell.postAction("/x5/challenges/complete", {
          taskId,
          answer,
          operationId: quizOpId,
        });
        if (res?.success) {
          pendingOpIds.delete(quizOpKey);
          openQuizTasks.delete(taskId);
          showToast(res.data?.idempotentReplay ? "Уже учтено — повторная запись не создана." : `✨ Верно! Награда начислена!`);
        } else {
          showToast(`💡 ${res?.error || "Не удалось проверить ответ — попробуйте ещё раз."}`);
        }
      } finally {
        btn.disabled = false;
      }
    };
  });

  decksWrap.querySelectorAll<HTMLButtonElement>(".ch-claim-deck-btn").forEach((btn) => {
    btn.onclick = async () => {
      if (btn.disabled) return;
      const deckId = btn.dataset.deck || "";
      btn.disabled = true;
      try {
        const deckOpKey = `ch_deck:${deckId}`;
        const deckOpId = getPendingOpId(deckOpKey, "ch_deck");
        const res = await shell.postAction("/x5/challenges/complete", {
          deckId,
          operationId: deckOpId,
        });
        if (res?.success) {
          pendingOpIds.delete(deckOpKey);
          showToast(res.data?.idempotentReplay ? "Уже учтено — повторная запись не создана." : `🏆 Награда челленджа получена!`);
        } else {
          showToast(res?.error || "Не удалось забрать награду блока — попробуйте ещё раз.");
        }
      } finally {
        btn.disabled = false;
      }
    };
  });

  // --- Subview B: Tiered Visual Achievement Cards Grid ---
  const achGrid = byId("achievements-grid");
  achGrid.innerHTML = achievements.map((a: any) => {
    const pct = Math.min(100, Math.round(((a.currentCount || 0) / Math.max(1, a.targetCount || 1)) * 100));
    const giftState = a.claimed ? "claimed" : a.unlocked ? "ready" : "";
    const giftIcon = a.claimed ? "✓" : "🎁";
    const cardCls = a.claimed ? "claimed" : a.unlocked ? "unlocked" : "";
    return `
      <div class="ach-trophy-card ${cardCls}" title="${a.desc}">
        <div class="ach-star-badge">${renderTierStarBadgeSvg(a.tier || 1, a.claimed)}</div>
        <div class="ach-trophy-art">${renderAchievementTrophySvg(a.svgKey)}</div>
        <div class="ach-trophy-title">${a.title}</div>
        <div class="ach-trophy-foot">
          <div class="ach-pill-track">
            <div class="ach-pill-fill" style="width:${pct}%"></div>
            <span class="ach-pill-label">${a.currentCount}/${a.targetCount}</span>
          </div>
          <button
            type="button"
            class="ach-gift-btn ${giftState}"
            data-ach="${a.id}"
            title="${a.claimed ? "Награда получена" : a.unlocked ? `Забрать +${a.bonusPoints} ★` : a.desc}"
          >${giftIcon}</button>
        </div>
      </div>
    `;
  }).join("");

  achGrid.querySelectorAll<HTMLButtonElement>(".ach-gift-btn.ready").forEach((b) => {
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        const res = await shell.postAction("/x5/achievements/claim", { id: b.dataset.ach });
        if (res?.success && res?.data?.claimed) {
          const c = res.data.claimed as { bonusPoints: number; charityMatchRub: number };
          showToast(`Награда получена: +${c.bonusPoints} ★${c.charityMatchRub ? ` и +${c.charityMatchRub} ₽ в фонд` : ""}!`);
        } else {
          showToast(res?.error || "Не удалось забрать награду достижения.");
        }
      } finally {
        b.disabled = false;
      }
    };
  });

  // Tab 3 rounding & 0-PII ledger
  const step = Number(x5.roundingStep || 10);
  document.querySelectorAll<HTMLElement>(".round-pill-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.step) === step);
  });
  byId("rounding-status-txt").textContent = `Активен шаг округления: до ${step} ₽`;

  const ledger = x5.charityLedger || [];
  const shownCount = Math.min(ledger.length, 14);
  const shownNoteEl = byId("ledger-shown-note");
  if (shownNoteEl) {
    shownNoteEl.textContent =
      ledger.length > shownCount
        ? `0-PII (152-ФЗ) · показаны последние ${shownCount} из ${ledger.length} записей`
        : `0-PII (152-ФЗ) · показаны последние ${shownCount} записей`;
  }
  byId("ledger-tbody").innerHTML = ledger.slice(0, 14).map((e: any) => {
    const safeChain = e.chain === "chizhik" || e.chain === "perekrestok" ? e.chain : "5ka";
    const chainLabel = safeChain === "chizhik" ? "Чижик" : safeChain === "perekrestok" ? "Перекрёсток" : "Пятёрочка";
    return `
    <tr>
      <td class="hash-cell">${escapeHtml(e.receiptHash)}</td>
      <td>${escapeHtml(e.date)}</td>
      <td>${escapeHtml(e.source)}</td>
      <td><span class="chain-badge chain-${safeChain}">${chainLabel}</span></td>
      <td>${escapeHtml(e.cityName || "РФ")}</td>
      <td><b>+${Number(e.amountRub || 0).toLocaleString("ru-RU")} ₽</b></td>
    </tr>
  `;
  }).join("");

  const unlockedIds = new Set(x5.events?.unlockedIds || []);
  const completedIds = new Set(x5.events?.completedIds || []);
  const curRub = Number(x5.donationsRub || 0);
  byId("events-bridge-grid").innerHTML = CHARITY_EVENTS.map((ev) => {
    const isUn = unlockedIds.has(ev.id) || curRub >= ev.thresholdRub;
    const isDone = completedIds.has(ev.id);
    const pct = Math.min(100, Math.round((curRub / Math.max(1, ev.thresholdRub)) * 100));
    const badge = isDone ? "✓ Выезд состоялся" : isUn ? "Запустится автоматически" : `Порог ${ev.thresholdRub.toLocaleString("ru-RU")} ₽`;
    return `
      <div class="ach-card ${isDone ? "claimed" : isUn ? "unlocked" : ""}">
        <div class="ach-card-top">
          <div style="font-size:14px;font-weight:800;">${ev.title}</div>
          <span class="ach-badge ${isDone ? "claimed" : isUn ? "unlocked" : "locked"}">${badge}</span>
        </div>
        <div class="x5-sub">${ev.shortDesc}</div>
        <div class="brand-bar"><div class="brand-bar-fill" style="width:${pct}%"></div></div>
        <div class="x5-sub" style="font-weight:700;">${isDone ? "Анимация проиграна 1 раз за достижение порога" : `Прогресс: ${Math.min(curRub, ev.thresholdRub).toLocaleString("ru-RU")} / ${ev.thresholdRub.toLocaleString("ru-RU")} ₽ · сработает автоматически`}</div>
      </div>
    `;
  }).join("");
  renderConstructor();
}

// --- Event Listeners ---
byId("btn-mode-donor").onclick = () => { mode = "donor"; renderConstructor(); };
byId("btn-mode-beneficiary").onclick = () => { mode = "beneficiary"; renderConstructor(); };
byId("btn-font-dec").onclick = () => {
  if (fontScaleIdx > 0) fontScaleIdx -= 1;
  applyFontScale();
};
byId("btn-font-inc").onclick = () => {
  if (fontScaleIdx < FONT_STEPS.length - 1) fontScaleIdx += 1;
  applyFontScale();
};
byId("btn-print-card").onclick = () => {
  setMascotGuide("jump", "Памятка готова", "Отлично — список продуктов и QR-код подготовлены к печати или сохранению в PDF.", 4000);
  window.print();
};
document.querySelectorAll<HTMLElement>("[data-quick-location]").forEach((b) => {
  b.onclick = () => {
    const opt = RUSSIAN_SETTLEMENTS.find((s) => s.id === b.dataset.quickLocation);
    if (opt) {
      applySelectedLocation(opt);
      setMascotGuide("jump", "Регион обновлён", `Пересчитали корзину для «${opt.name}» по ценам Росстата (октябрь 2026).`, 3500);
    }
  };
});

byId<HTMLInputElement>("c-budget-input").oninput = (e) => {
  const inp = e.target as HTMLInputElement;
  const num = Number(inp.value || 100);
  if (Number.isFinite(num)) {
    budget = Math.min(500_000, Math.max(100, Math.round(num)));
    if (num > 500_000) inp.value = String(budget);
    renderConstructor();
  }
};
byId<HTMLInputElement>("c-budget-slider").oninput = (e) => {
  budget = Math.max(500, Math.round(Number((e.target as HTMLInputElement).value || 5000)));
  byId<HTMLInputElement>("c-budget-input").value = String(budget);
  renderConstructor();
};
document.querySelectorAll<HTMLElement>("[data-budget]").forEach((b) => {
  b.onclick = () => {
    budget = Number(b.dataset.budget || 5000);
    byId<HTMLInputElement>("c-budget-input").value = String(budget);
    renderConstructor();
    setMascotGuide("jump", "Корзина укладывается в сертификат", `Обновили список и запас дней на номинал ${budget.toLocaleString("ru-RU")} ₽.`, 3500);
  };
});
byId<HTMLInputElement>("c-discount").onchange = (e) => {
  x5CharityDiscount = (e.target as HTMLInputElement).checked;
  renderConstructor();
};
document.querySelectorAll<HTMLElement>("[data-household]").forEach((b) => {
  b.onclick = () => {
    diet.household = (b.dataset.household as DietProfile["household"]) || "family_kids";
    document.querySelectorAll<HTMLElement>("[data-household]").forEach((x) => x.classList.toggle("active", x === b));
    renderConstructor();
    setMascotGuide("jump", "Нормы МР 2.3.1.0253-21 обновлены", "Пересчитали суточную потребность и количество дней под выбранный состав семьи.", 3500);
  };
});

byId("btn-diet-bubble").onclick = () => {
  const panel = byId("diet-bubble-panel");
  const open = panel.classList.toggle("open");
  byId("btn-diet-bubble").setAttribute("aria-expanded", open ? "true" : "false");
};
document.querySelectorAll<HTMLElement>("[data-diet-flag]").forEach((btn) => {
  btn.onclick = () => {
    const key = btn.dataset.dietFlag as "gentleDiet" | "noSugar" | "noOven";
    diet[key] = !diet[key];
    btn.classList.toggle("active", Boolean(diet[key]));
    renderConstructor();
  };
});

byId("btn-open-prof-campaigns").onclick = () => shell?.openProfile();

const pendingOpIds = new Map<string, string>();
function getPendingOpId(key: string, prefix: string): string {
  let id = pendingOpIds.get(key);
  if (!id) {
    id = `${prefix}_${makeLedgerOpNonce()}`;
    pendingOpIds.set(key, id);
  }
  return id;
}

let donateBusy = false;
byId("btn-route-remainder").onclick = async () => {
  if (donateBusy) return;
  const btn = byId<HTMLButtonElement>("btn-route-remainder");
  const b = buildCurrentBasket();
  if (b.remaining <= 0) return;
  if (b.remaining > MAX_DEMO_SINGLE_DONATION_RUB) {
    showToast("В демо-режиме один взнос ограничен 100 000 ₽ — уменьшите бюджет.");
    return;
  }
  donateBusy = true;
  btn.disabled = true;
  try {
    const activeCids = getActiveCampaignIds();
    const opKey = `route_remainder:${b.remaining}:${activeCids.join(",")}`;
    const operationId = getPendingOpId(opKey, "rem");
    const res = await shell.postAction("/x5/charity/suspend", {
      productName: "Остаток сертификата",
      chain: "5ka",
      amountRub: 0,
      remainderRub: b.remaining,
      remainderCampaignIds: activeCids,
      operationId,
    });
    if (res?.success && res?.data) {
      pendingOpIds.delete(opKey);
      if (res.data.idempotentReplay) {
        showToast("Этот перевод остатка уже учтён в реестре — повторная запись не создана");
      } else {
        const creditedRem =
          typeof res.data.remainderRub === "number" && Number.isFinite(res.data.remainderRub)
            ? res.data.remainderRub
            : b.remaining;
        setMascotGuide("heart", "Доброе дело записано", `Спасибо! Остаток ${creditedRem.toLocaleString("ru-RU")} ₽ распределён поровну между выбранными акциями (демо-реестр).`, 4500);
        showToast(`Остаток ${creditedRem.toLocaleString("ru-RU")} ₽ направлен поровну: «${res.data.remainderCampaignTitle}» (${res.data.entry?.receiptHash || "X5D"})`);
      }
    } else {
      showToast(res?.error || "Не удалось направить остаток в фонд — попробуйте ещё раз.");
    }
  } finally {
    donateBusy = false;
    btn.disabled = false;
  }
};

byId("btn-restore-excluded").onclick = () => {
  excludedIds = [];
  pinnedIds = [];
  qtyOverrides = {};
  openReplaceItemId = null;
  renderConstructor();
};

document.getElementById("btn-reset-custom-price-hub")?.addEventListener("click", () => {
  saveCustomPriceOverride(null);
  renderConstructor();
  showToast("Сброшено к официальным ценам Росстата (октябрь 2026).");
});

document.getElementById("btn-copy-family-msg")?.addEventListener("click", async () => {
  const b = buildCurrentBasket();
  const msg = formatFamilyMessengerText(b, selectedLocation.name, b.matchedRecipes, buildChecklistShareUrl());
  try {
    await navigator.clipboard.writeText(msg);
  } catch {
    // clipboard may be blocked in restricted contexts
  }
  playSfx("click");
  setMascotGuide("jump", "Текст для семьи готов", "Список продуктов и офлайн-ссылка скопированы — отправьте их в WhatsApp или Telegram.", 3800);
  showToast("Текст списка для семьи скопирован (WhatsApp / Telegram)!");
});

const speakBtnEl = document.getElementById("btn-speak-list") as HTMLButtonElement | null;
if (speakBtnEl) {
  onVoicesReady((available) => {
    speakBtnEl.style.display = available ? "inline-flex" : "none";
  });
  speakBtnEl.addEventListener("click", () => {
    if (isSpeakingList) {
      stopRussianSpeech();
      isSpeakingList = false;
      speakBtnEl.textContent = "Послушать список";
      return;
    }
    const b = buildCurrentBasket();
    const speechText = [
      `Список продуктов Праздник на стол для ${selectedLocation.name}.`,
      `Бюджет ${b.budget} рублей. По списку выйдет примерно ${b.singleBasketFinal} рублей, остаток ${b.remaining} рублей.`,
      ...b.items.map((it) => `${it.name}, ${it.qty > 1 ? `${it.qty} штуки, ` : ""}примерно ${it.discountedPrice * it.qty} рублей.`),
    ].join(" ");
    const started = speakRussianText(speechText, (speaking) => {
      isSpeakingList = speaking;
      speakBtnEl.textContent = speaking ? "Остановить озвучку" : "Послушать список";
    });
    if (!started) {
      showToast("Русский голос озвучки недоступен в этом браузере.");
    }
  });
}

byId("btn-copy-share").onclick = async () => {
  const b = buildCurrentBasket();
  const text = `Я собрал новогодний «Праздник на стол» для ${selectedLocation.name} (${b.region.name}) на ${budget.toLocaleString("ru-RU")} ₽ (${pluralBaskets(b.basketCount)}, ${b.matchedRecipes.length} блюд). Присоединяйтесь на праздникнастол.рф!`;
  try { await navigator.clipboard.writeText(text); } catch {}
  setMascotGuide("jump", "Текст скопирован", "Можно поделиться расчётом корзины в Telegram или VK.", 3500);
  showToast("Текст для Telegram/VK скопирован!");
};

byId("btn-donate-holiday-basket").onclick = async () => {
  if (donateBusy) return;
  const btn = byId<HTMLButtonElement>("btn-donate-holiday-basket");
  const b = buildCurrentBasket();
  const amountRub = b.totalFinal || b.totalEdlp || 980;
  if (budget > MAX_DEMO_SINGLE_DONATION_RUB || amountRub > MAX_DEMO_SINGLE_DONATION_RUB || b.remaining > MAX_DEMO_SINGLE_DONATION_RUB) {
    showToast("В демо-режиме один взнос ограничен 100 000 ₽ — уменьшите бюджет.");
    return;
  }
  donateBusy = true;
  btn.disabled = true;
  try {
    const activeCids = getActiveCampaignIds();
    const opKey = `donate_basket:${regionId}:${budget}:${amountRub}:${b.remaining}:${activeCids.join(",")}`;
    const operationId = getPendingOpId(opKey, "basket");
    const res = await shell.postAction("/x5/charity/suspend", {
      productName: `Корзина «Праздник на стол» (${selectedLocation.name}${b.basketCount > 1 ? ` ×${b.basketCount}` : ""})`,
      chain: "5ka",
      amountRub,
      remainderRub: b.remaining,
      remainderCampaignIds: activeCids,
      operationId,
    });
    if (res?.success && res?.data) {
      pendingOpIds.delete(opKey);
      if (res.data.idempotentReplay) {
        showToast("Эта корзина уже учтена в реестре — повторная запись не создана");
      } else {
        const creditedRem =
          typeof res.data.remainderRub === "number" && Number.isFinite(res.data.remainderRub)
            ? res.data.remainderRub
            : b.remaining;
        const remNote = creditedRem > 0 ? ` + остаток ${creditedRem.toLocaleString("ru-RU")} ₽` : "";
        setMascotGuide("heart", "Спасибо за доброе дело", `Корзина для «${selectedLocation.name}» добавлена в демо-реестр (${res.data.entry?.receiptHash || "X5D"}).`, 4500);
        showToast(`Корзина для «${selectedLocation.name}» записана в демо-реестр${remNote} (${res.data.entry?.receiptHash || "X5D"})`);
      }
    } else {
      showToast(res?.error || "Не удалось записать корзину в демо-реестр.");
    }
  } finally {
    donateBusy = false;
    btn.disabled = false;
  }
};

document.querySelectorAll<HTMLElement>("[data-ch-sub]").forEach((btn) => {
  btn.onclick = () => setChallengeSubView((btn.dataset.chSub as "challenges" | "achievements") || "challenges");
});

document.querySelectorAll<HTMLButtonElement>(".suspend-cash-btn").forEach((btn) => {
  btn.onclick = async () => {
    if (donateBusy) return;
    donateBusy = true;
    btn.disabled = true;
    try {
      const rub = Number(btn.dataset.rub || 150);
      const chain = btn.dataset.chain || "5ka";
      const productName = btn.dataset.name || "Набор на Полку добра";
      const opKey = `suspend_cash:${chain}:${rub}:${productName}`;
      const operationId = getPendingOpId(opKey, "shelf");
      const res = await shell.postAction("/x5/charity/suspend", {
        productName,
        chain,
        amountRub: rub,
        operationId,
      });
      if (res?.success && res?.data) {
        pendingOpIds.delete(opKey);
        if (res.data.idempotentReplay) {
          showToast("Этот товар уже учтён на Полке добра — повторная запись не создана");
        } else {
          setMascotGuide("heart", "Полка добра пополнена", `Набор на ${res.data.amountRub} ₽ записан в демо-реестр (${res.data.entry?.receiptHash || "X5D"}).`, 4500);
          showToast(`Товар добавлен на Полку добра (${res.data.amountRub} ₽ · ${res.data.entry?.receiptHash || "X5D"})`);
        }
      } else {
        showToast(res?.error || "Не удалось добавить товар на Полку добра.");
      }
    } finally {
      donateBusy = false;
      btn.disabled = false;
    }
  };
});

byId("btn-suspend-points").onclick = async () => {
  if (donateBusy) return;
  const btn = byId<HTMLButtonElement>("btn-suspend-points");
  const opKey = "suspend_points:100";
  const operationId = getPendingOpId(opKey, "pts_suspend");
  donateBusy = true;
  btn.disabled = true;
  try {
    const res = await shell.postAction("/x5/charity/suspend", {
      productName: "Набор за баллы X5 Клуба",
      chain: "5ka",
      usePoints: true,
      pointsCost: 100,
      operationId,
    });
    if (res?.success && res?.data) {
      pendingOpIds.delete(opKey);
      if (res.data.idempotentReplay) {
        showToast("Уже учтено — повторная запись не создана.");
      } else if (res.data.entry) {
        setMascotGuide("heart", "Баллы превратились в помощь", `100 ★ X5 Клуба конвертированы в +${res.data.amountRub} ₽ на Полку добра.`, 4500);
        showToast(`Конвертировано 100 ★ → +${res.data.amountRub} ₽ в фонд`);
      }
    } else {
      showToast(res?.error || "Не удалось конвертировать баллы.");
    }
  } finally {
    donateBusy = false;
    btn.disabled = false;
  }
};

function makeLedgerOpNonce(): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
      ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
          .map((b) => b.toString(36).padStart(2, "0"))
          .join("")
          .slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}_${rand}`;
}

let ledgerOpNonce = makeLedgerOpNonce();
let ledgerDonateBusy = false;
byId<HTMLInputElement>("ledger-check-amt").addEventListener("input", () => {
  ledgerOpNonce = makeLedgerOpNonce();
});
byId<HTMLSelectElement>("ledger-chain").addEventListener("change", () => {
  ledgerOpNonce = makeLedgerOpNonce();
});

byId("rounding-step-pills").addEventListener("click", async (e) => {
  const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>(".round-pill-btn");
  if (!btn) return;
  ledgerOpNonce = makeLedgerOpNonce();
  const step = Number(btn.dataset.step || 10);
  const res = await shell.postAction("/x5/profile", { roundingStep: step });
  if (res?.success) {
    showToast(`Шаг округления чеков установлен: до ${step} ₽`);
  } else {
    showToast(res?.error || "Не удалось обновить шаг округления.");
  }
});

byId("btn-ledger-donate").onclick = async () => {
  if (ledgerDonateBusy) return;
  const btn = byId<HTMLButtonElement>("btn-ledger-donate");
  const checkAmt = Math.max(50, Number(byId<HTMLInputElement>("ledger-check-amt").value || 738));
  const chain = byId<HTMLSelectElement>("ledger-chain").value || "5ka";
  const step = ([1, 10, 50, 100].includes(Number(appState.x5?.roundingStep)) ? appState.x5.roundingStep : 10) as 1 | 10 | 50 | 100;
  const calc = calculateRounding(checkAmt, step);
  const opId = `hub_ledger_${ledgerOpNonce}_${chain}_${step}_${checkAmt}_${calc.donationRub}`;
  ledgerDonateBusy = true;
  btn.disabled = true;
  try {
    const res = await apiClient.post<any>("/x5/event-donate", {
      amountRub: calc.donationRub,
      receiptTotal: checkAmt,
      step,
      chain,
      source: `Округление чека · ${chain}`,
      operationId: opId,
    });
    if (res?.success) {
      await shell.refreshState();
      appState = shell.getState();
      renderHubState();
      if (res.data?.idempotentReplay) {
        showToast("Этот чек уже учтён в реестре — повторная запись не создана");
      } else {
        const creditedRub =
          typeof res.data?.amountRub === "number" && Number.isFinite(res.data.amountRub)
            ? res.data.amountRub
            : calc.donationRub;
        setMascotGuide("heart", "Округление записано", `Спасибо! +${creditedRub} ₽ отражены в обезличенном реестре (${res.data?.receiptHash}).`, 4500);
        showToast(`Записано в реестр: +${creditedRub} ₽ (${res.data?.receiptHash})`);
        shell.maybeTriggerAutoMilestone(res);
      }
    } else {
      showToast(res?.error || "Не удалось записать округление чека — попробуйте ещё раз.");
    }
  } finally {
    ledgerDonateBusy = false;
    btn.disabled = false;
  }
};

function downloadTextFile(filename: string, mime: string, text: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId("btn-dl-json").onclick = () => {
  const entries = appState.x5?.charityLedger || [];
  downloadTextFile(
    "x5-vyruchaem-ledger.json",
    "application/json;charset=utf-8",
    ledgerToJsonExport(entries, new Date().toISOString(), appState.x5?.donationsRub),
  );
  showToast("Реестр выгружен в JSON");
};

byId("btn-dl-csv").onclick = () => {
  const entries = appState.x5?.charityLedger || [];
  downloadTextFile(
    "x5-vyruchaem-ledger.csv",
    "text/csv;charset=utf-8",
    ledgerToCsvExport(entries, appState.x5?.donationsRub),
  );
  showToast("Реестр выгружен в CSV");
};

// --- Dynamic Unique + TTL QR Anti-Fraud Controls ---
function syncQrCountdownOnly() {
  if (qrViewMode !== "token" || !activeDemoQrToken) return;
  const tok = activeDemoQrToken;
  const st = getQrTokenStatus(tok);
  const remMs = getQrTokenRemainingMs(tok);
  const badge = document.getElementById("c-qr-status-badge");
  const qrWrapEl = document.getElementById("c-qr-wrap");
  const qrSafetyEl = document.getElementById("c-qr-safety-note");
  if (qrWrapEl) qrWrapEl.classList.toggle("is-expired", st !== "active");
  if (badge) {
    badge.className = `qr-status-badge ${st === "active" ? "active" : st === "redeemed" ? "redeemed" : "expired"}`;
    badge.textContent =
      st === "active"
        ? `Активен · ${formatTtlCountdown(remMs)}`
        : st === "redeemed"
          ? "Погашен (1/1)"
          : "Истёк (410 Gone)";
  }
  if (qrSafetyEl && st === "expired") {
    qrSafetyEl.textContent = "Токен истёк · нажмите «Новый QR»";
  }
}

function ensureQrTimerRunning() {
  if (qrCountdownTimer !== null) return;
  qrCountdownTimer = window.setInterval(syncQrCountdownOnly, 1000);
}

document.getElementById("qr-mode-tabs")?.addEventListener("click", (ev) => {
  const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-qr-mode]");
  if (!btn) return;
  const nextMode = btn.dataset.qrMode === "token" ? "token" : "checklist";
  if (nextMode !== qrViewMode) {
    qrViewMode = nextMode;
    if (qrViewMode === "token") {
      activeDemoQrToken = issueDemoQrToken({
        amountRub: budget,
        regionId,
        ttlSeconds: qrTtlSeconds,
        previousToken: activeDemoQrToken,
      });
      ensureQrTimerRunning();
    }
    playSfx("click");
    renderConstructor();
  }
});

document.getElementById("c-qr-ttl-controls")?.addEventListener("click", (ev) => {
  const ttlBtn = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-qr-ttl]");
  if (!ttlBtn) return;
  const nextTtl = Number(ttlBtn.dataset.qrTtl || DEFAULT_QR_TTL_SECONDS);
  qrTtlSeconds = nextTtl;
  activeDemoQrToken = issueDemoQrToken({
    amountRub: budget,
    regionId,
    ttlSeconds: qrTtlSeconds,
    previousToken: activeDemoQrToken,
  });
  ensureQrTimerRunning();
  playSfx("click");
  renderConstructor();
  showToast(`Выпущен новый уникальный QR ${activeDemoQrToken.jti} (срок жизни: ${ttlBtn.textContent?.trim()})`);
});

document.getElementById("btn-reissue-qr")?.addEventListener("click", () => {
  const prevJti = activeDemoQrToken?.jti;
  activeDemoQrToken = issueDemoQrToken({
    amountRub: budget,
    regionId,
    ttlSeconds: qrTtlSeconds,
    previousToken: activeDemoQrToken,
  });
  ensureQrTimerRunning();
  playSfx("click");
  renderConstructor();
  showToast(
    prevJti
      ? `Новый QR ${activeDemoQrToken.jti} выпущен (прошлый ${prevJti} отозван)`
      : `Выпущен уникальный QR ${activeDemoQrToken.jti}`,
  );
});

document.getElementById("btn-test-redeem-qr")?.addEventListener("click", () => {
  if (!activeDemoQrToken) return;
  const res = redeemDemoQrToken(activeDemoQrToken);
  playSfx(res.ok ? "success" : "error");
  renderConstructor();
  showToast(res.message);
});

// --- Store Checklist Mode & Interactive Jury Tour ---
document.getElementById("btn-open-store-checklist")?.addEventListener("click", () => {
  storeModeOpen = !storeModeOpen;
  renderConstructor();
  if (storeModeOpen) {
    document.getElementById("c-store-checklist-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  playSfx("click");
});
document.getElementById("btn-close-store-checklist")?.addEventListener("click", () => {
  storeModeOpen = false;
  renderConstructor();
});
document.getElementById("c-store-items-wrap")?.addEventListener("change", (ev) => {
  const input = (ev.target as HTMLElement | null)?.closest<HTMLInputElement>("input[data-store-check]");
  if (!input) return;
  const id = input.dataset.storeCheck || "";
  if (input.checked) checkedStoreItemIds.add(id);
  else checkedStoreItemIds.delete(id);
  persistCheckedStoreItems();
  renderConstructor();
});

function launchJuryTour() {
  startInteractiveTour(
    [
      {
        title: "1. Реальные цены Росстата (октябрь 2026) по 85 регионам",
        body: "На один и тот же сертификат 5 000 ₽ в Краснодарском крае и в Якутии собираются разные по объёму столы. Все 85 субъектов загружены напрямую из официального файла Росстата sred_potreb_cen_10-2026.xlsx.",
        selector: "#donor-info-details",
        onEnter: () => {
          setActiveTab("constructor");
          const det = document.getElementById("donor-info-details") as HTMLDetailsElement | null;
          if (det) det.open = true;
          const yakutsk = RUSSIAN_SETTLEMENTS.find((s) => s.id === "stl_sa_yakutsk");
          if (yakutsk) {
            selectedLocation = yakutsk;
            regionId = yakutsk.regionId;
            settlement = yakutsk.settlement;
            const locInput = document.getElementById("c-location-input") as HTMLInputElement | null;
            if (locInput) locInput.value = yakutsk.name;
            renderConstructor();
          }
        },
      },
      {
        title: "2. Защита от «скрытого голода» — сравнение До / После",
        body: "Сразу показываем, сколько полноценного белка и дней питания по МР 2.3.1.0253-21 семья получает в нашем наборе по сравнению с типовой закупкой «крупы + хлеб + сладкое» на ту же сумму.",
        selector: "#c-nut-before-after",
        onEnter: () => {
          setActiveTab("constructor");
        },
      },
      {
        title: "3. Офлайн QR-чек-лист для магазина и памятка на кассе",
        body: "Вместо сырого кода QR открывает на телефоне офлайн-список по 5 отделам с живым остатком сертификата и спокойной памяткой «На кассе». Плюс печать A4/A5 крупным шрифтом.",
        selector: "#c-store-checklist-panel",
        onEnter: () => {
          setActiveTab("constructor");
          storeModeOpen = true;
          renderConstructor();
        },
      },
      {
        title: "4. Связка донора и 0-PII реестра (152-ФЗ)",
        body: "Округление чека X5 Клуба попадает в обезличенный реестр (SHA-256 код X5D-*, без сумм чеков и без игровых рублей из воздуха) и наполняет 3D-стол Пятёрика.",
        selector: "#tab-ledger",
        onEnter: () => {
          storeModeOpen = false;
          setActiveTab("ledger");
        },
        actionLabel: "Открыть 3D-стол →",
        actionHref: "./room.html",
      },
      {
        title: "5. Готовность к внедрению за 180 дней (Кабинет фонда)",
        body: "Перейдите на страницу «Для фонда и жюри»: там расчёт охвата семей на 1 млн ₽ по 85 регионам с CSV-выгрузкой, матрица «реально vs демо», iframe (?embed=1) и OpenAPI с OAuth2.",
        selector: "#holiday-main-shell",
        onEnter: () => {
          setActiveTab("constructor");
        },
        actionLabel: "Кабинет фонда →",
        actionHref: "./fund.html?tour=5",
      },
    ],
    0,
  );
}

document.getElementById("btn-start-tour")?.addEventListener("click", launchJuryTour);

// --- Bootstrap ---
const requestedTab = urlParams.get("tab") as HolidayTab | null;
if (!isEmbedMode && requestedTab && TAB_IDS.includes(requestedTab)) {
  activeTab = requestedTab;
}
initMascotGuideToggle();
populateConstructorStaticControls();
renderConstructor();
setActiveTab(activeTab);
setChallengeSubView(activeChSub);

shell = await initX5Shell({
  activePage: "holiday",
  onStateSync: (nextState) => {
    appState = nextState;
    renderHubState();
  },
});
appState = shell.getState();
renderHubState();

if (!isEmbedMode && urlParams.get("tour") === "1") {
  launchJuryTour();
}
