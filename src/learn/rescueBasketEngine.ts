import {
  ALLERGEN_LABELS,
  REGIONS_DATASET,
  buildEffectivePriceMap,
  calculateBasketNutrition,
  computeRegionalNutrientCostRankings,
  filterProductsByDiet,
  getRegionById,
  type HouseholdKey,
  type MicronutrientKey,
  type RegionalNutrientCostRankings,
} from "../core/pricing";
import type { DietProfile, PricedProduct, ProductItem, RegionInfo } from "../core/types";

export type RescueScenarioId = "yakutia_5k" | "primorye_5k" | "krasnodar_elderly_3k";

export interface RescueScenarioDef {
  id: RescueScenarioId;
  title: string;
  subtitle: string;
  defaultRegionId: string;
  budgetRub: number;
  diet: DietProfile;
  maxSwaps: number;
  targetHint: string;
}

export const RESCUE_SCENARIOS: readonly RescueScenarioDef[] = [
  {
    id: "yakutia_5k",
    title: "Якутия · 5 000 ₽ для семьи с ребёнком",
    subtitle: "Дорогая логистика и высокий риск «скрытого голода» при спонтанной закупке",
    defaultRegionId: "sa",
    budgetRub: 5000,
    diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    maxSwaps: 5,
    targetHint: "Доведите животный белок до ≥50%, вытяните кальций, железо, витамины C и A и уберите сладкие/колбасные ловушки.",
  },
  {
    id: "primorye_5k",
    title: "Приморье · 5 000 ₽: обходим шринкфляцию",
    subtitle: "Выгодная замена переплат за упаковку и сладких напитков на реальный белок",
    defaultRegionId: "pri",
    budgetRub: 5000,
    diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    maxSwaps: 5,
    targetHint: "За 5 замен выведите корзину из дефицита кальция и витамина A, сохранив запас бюджета.",
  },
  {
    id: "krasnodar_elderly_3k",
    title: "Кубань · 3 000 ₽ для пожилой пары (без сахара)",
    subtitle: "Щадящий рацион 65+: кальций для костей, мягкий белок и контроль сахара",
    defaultRegionId: "kda",
    budgetRub: 3000,
    diet: { household: "elderly", noSugar: true, gentleDiet: true, noOven: false },
    maxSwaps: 5,
    targetHint: "Замените конфеты, сок и колбасу на щадящие источники белка, кальция и клетчатки строго в пределах 3 000 ₽.",
  },
] as const;

export interface RescueSlot {
  slotIndex: number;
  productId: string;
  name: string;
  unit: string;
  department: string;
  qty: number;
  unitPriceRub: number;
  lineTotalRub: number;
  isTrapItem: boolean;
  swapped: boolean;
  note: string;
}

export interface RescueSwapOption {
  productId: string;
  name: string;
  unit: string;
  qty: number;
  unitPriceRub: number;
  lineTotalRub: number;
  priceDeltaRub: number;
  fitsBudget: boolean;
  badges: string[];
  isMarketingTrap: boolean;
  trapWarning?: string;
}

export interface RescueBasketMetrics {
  totalRub: number;
  remainingRub: number;
  overBudgetRub: number;
  totalKcal: number;
  totalProteinG: number;
  animalProteinG: number;
  animalProteinSharePct: number;
  perDayCoveragePct: Record<MicronutrientKey, number>;
  junkSlotsCount: number;
}

export interface RescueCriterionResult {
  id: "budget" | "protein" | "minerals" | "vitamins" | "clean";
  label: string;
  passed: boolean;
  detail: string;
}

export interface RescueReceiptResult {
  stars: number;
  maxStars: 5;
  score: number;
  criteria: RescueCriterionResult[];
  before: RescueBasketMetrics;
  after: RescueBasketMetrics;
  rankings: RegionalNutrientCostRankings;
  summarySpeech: string;
}

export interface RescueGameState {
  scenario: RescueScenarioDef;
  region: RegionInfo;
  effectivePrices: Record<string, number>;
  slots: RescueSlot[];
  initialMetrics: RescueBasketMetrics;
  currentMetrics: RescueBasketMetrics;
  swapsUsed: number;
  maxSwaps: number;
  lastFeedback: string;
  finished: boolean;
}

const JUNK_TRAP_IDS = new Set(["sweets", "sausage", "juice"]);
const ANIMAL_PROTEIN_IDS = new Set([
  "chicken",
  "turkey_fillet",
  "eggs",
  "milk",
  "cottage_cheese",
  "cheese",
  "sour_cream",
  "sausage",
  "herring",
  "baked_fish",
]);

const TRAP_SLOTS_SPEC: ReadonlyArray<{ productId: string; note: string }> = [
  { productId: "sweets", note: "Много добавленного сахара и переплата за обёртку" },
  { productId: "sausage", note: "Много насыщенных жиров и соли, мало чистого белка" },
  { productId: "juice", note: "Свободный сахар и почти 0 г пищевых волокон" },
  { productId: "bread", note: "Быстрая энергия, но нет витамина A и витамина C" },
  { productId: "sunflower_oil", note: "Лишний запас жиров без кальция, железа и белка" },
  { productId: "potato", note: "Нужна белковая и каротиновая пара на тарелке" },
];

const PRODUCT_MAP = new Map<string, ProductItem>(
  REGIONS_DATASET.products.map((p) => [p.id, p]),
);

const SLOT_SWAP_CANDIDATES: Record<string, Array<{ id: string; trapWarning?: string }>> = {
  sweets: [
    { id: "tangerines" },
    { id: "zephyr_nosugar" },
    { id: "juice", trapWarning: "Ловушка напитка: 2 л сока — это жидкий сахар почти без клетчатки." },
  ],
  sausage: [
    { id: "turkey_fillet" },
    { id: "chicken" },
    { id: "baked_fish" },
  ],
  juice: [
    { id: "cheese" },
    { id: "milk" },
    { id: "cottage_cheese" },
  ],
  bread: [
    { id: "buckwheat" },
    { id: "eggs" },
    { id: "peas" },
  ],
  sunflower_oil: [
    { id: "carrot" },
    { id: "cottage_cheese" },
    { id: "apples" },
  ],
  potato: [
    { id: "eggs" },
    { id: "beetroot" },
    { id: "chicken" },
  ],
};

function computeMetricsFromSlots(
  slots: RescueSlot[],
  household: HouseholdKey,
  budgetRub: number,
): RescueBasketMetrics {
  const totalRub = slots.reduce((s, slot) => s + slot.lineTotalRub, 0);
  const pricedLike: Pick<PricedProduct, "id" | "qty" | "nutrition">[] = slots.map((s) => ({
    id: s.productId,
    qty: s.qty,
    nutrition: PRODUCT_MAP.get(s.productId)?.nutrition,
  }));
  const nut = calculateBasketNutrition(pricedLike, household, 1);

  let animalProteinRaw = 0;
  for (const s of slots) {
    if (!ANIMAL_PROTEIN_IDS.has(s.productId)) continue;
    const ref = PRODUCT_MAP.get(s.productId)?.nutrition;
    const p100 = ref?.proteinPer100g ?? 0;
    const edible = ref?.edibleGrams ?? 0;
    animalProteinRaw += (edible / 100) * p100 * s.qty;
  }
  const animalProteinG = Math.round(animalProteinRaw);
  const animalProteinSharePct =
    nut.totalProteinG > 0
      ? Math.min(100, Math.round((animalProteinG / nut.totalProteinG) * 100))
      : 0;
  const junkSlotsCount = slots.filter((s) => JUNK_TRAP_IDS.has(s.productId)).length;

  return {
    totalRub,
    remainingRub: Math.max(0, budgetRub - totalRub),
    overBudgetRub: Math.max(0, totalRub - budgetRub),
    totalKcal: nut.totalKcal,
    totalProteinG: nut.totalProteinG,
    animalProteinG,
    animalProteinSharePct,
    perDayCoveragePct: nut.micronutrients.perDayCoveragePct,
    junkSlotsCount,
  };
}

export function getRescueScenarioById(id?: string | null): RescueScenarioDef {
  return RESCUE_SCENARIOS.find((s) => s.id === id) ?? RESCUE_SCENARIOS[0];
}

export function createRescueGameState(
  scenarioId: RescueScenarioId = "yakutia_5k",
  regionIdOverride?: string,
): RescueGameState {
  const scenario = getRescueScenarioById(scenarioId);
  const region = getRegionById(regionIdOverride || scenario.defaultRegionId);
  const effectivePrices = buildEffectivePriceMap(region, "city", false, null);

  const slots: RescueSlot[] = TRAP_SLOTS_SPEC.map((spec, idx) => {
    const prod = PRODUCT_MAP.get(spec.productId)!;
    const unitPriceRub = Math.max(30, effectivePrices[spec.productId] ?? prod.basePrice);
    return {
      slotIndex: idx,
      productId: prod.id,
      name: prod.name,
      unit: prod.unit,
      department: prod.department,
      qty: 1,
      unitPriceRub,
      lineTotalRub: unitPriceRub,
      isTrapItem: true,
      swapped: false,
      note: spec.note,
    };
  });

  // Scale initial trap quantities evenly up to ~90% of budget so the starting cart mirrors a real spent check
  const capRub = Math.round(scenario.budgetRub * 0.92);
  let total = slots.reduce((s, it) => s + it.lineTotalRub, 0);
  let guard = 0;
  while (guard < 24) {
    guard += 1;
    let added = false;
    for (const slot of slots) {
      if (slot.productId === "sunflower_oil" && slot.qty >= 2) continue;
      if (slot.qty >= 4) continue;
      if (total + slot.unitPriceRub <= capRub) {
        slot.qty += 1;
        slot.lineTotalRub = slot.unitPriceRub * slot.qty;
        total += slot.unitPriceRub;
        added = true;
      }
    }
    if (!added) break;
  }

  const initialMetrics = computeMetricsFromSlots(slots, scenario.diet.household, scenario.budgetRub);

  return {
    scenario,
    region,
    effectivePrices,
    slots,
    initialMetrics,
    currentMetrics: initialMetrics,
    swapsUsed: 0,
    maxSwaps: scenario.maxSwaps,
    lastFeedback:
      `Перед тобой типичная спонтанная закупка в регионе «${region.name}» на ${initialMetrics.totalRub.toLocaleString("ru-RU")} ₽: калории есть, но животного белка только ${initialMetrics.animalProteinSharePct}% и провал по кальцию с витамином A.`,
    finished: false,
  };
}

function buildOptionBadges(productId: string, isMarketingTrap: boolean): string[] {
  if (isMarketingTrap) return ["Сахарная ловушка", "Мало клетчатки"];
  switch (productId) {
    case "turkey_fillet":
      return ["+Животный белок", "Постное филе"];
    case "chicken":
      return ["+Животный белок", "Выгодно за кг"];
    case "baked_fish":
      return ["+Белок 20.5 г", "Щадящая готовка"];
    case "cheese":
      return ["+Кальций 880 мг", "+Витамин A"];
    case "cottage_cheese":
      return ["+Кальций", "+Белок 16 г"];
    case "milk":
      return ["+Кальций", "+Белок без сахара"];
    case "buckwheat":
      return ["+Железо 6.7 мг", "+Клетчатка 11.3 г"];
    case "eggs":
      return ["+Белок и железо", "+Витамин A"];
    case "carrot":
      return ["+Витамин A 2000 мкг", "+Клетчатка"];
    case "tangerines":
      return ["+Витамин C", "+Клетчатка"];
    case "apples":
      return ["+Железо", "+Вит. C и клетчатка"];
    case "beetroot":
      return ["+Клетчатка", "+Железо и Ca"];
    case "peas":
      return ["+Клетчатка 4.3 г", "+Вит. C"];
    case "zephyr_nosugar":
      return ["Без добавленного сахара", "К чаю"];
    default:
      return ["Базовый продукт"];
  }
}

export function getRescueSwapOptions(
  state: RescueGameState,
  slotIndex: number,
): RescueSwapOption[] {
  const slot = state.slots[slotIndex];
  if (!slot) return [];

  const inOtherSlots = new Set(
    state.slots.filter((s) => s.slotIndex !== slotIndex).map((s) => s.productId),
  );
  const eligibleIds = new Set(
    filterProductsByDiet(REGIONS_DATASET.products, state.scenario.diet).map((p) => p.id),
  );

  const rawCandidates = SLOT_SWAP_CANDIDATES[slot.productId] ?? [
    { id: "chicken" },
    { id: "cottage_cheese" },
    { id: "carrot" },
  ];

  // Ensure 3 valid options respecting the scenario diet/allergies (except explicit marketing trap when allowed by diet)
  const usedIds = new Set<string>([slot.productId]);
  const candidateEntries: Array<{ id: string; trapWarning?: string }> = [];
  for (const c of rawCandidates) {
    const prod = PRODUCT_MAP.get(c.id);
    if (!prod || usedIds.has(c.id)) continue;
    if (!eligibleIds.has(c.id)) continue;
    usedIds.add(c.id);
    candidateEntries.push(c);
  }

  // Fallback fill from eligible nutrient-dense staples if diet filtered out some candidates
  const fallbackPriority = [
    "turkey_fillet",
    "cottage_cheese",
    "buckwheat",
    "carrot",
    "tangerines",
    "apples",
    "eggs",
    "milk",
    "cheese",
    "chicken",
    "baked_fish",
  ];
  for (const fid of fallbackPriority) {
    if (candidateEntries.length >= 3) break;
    if (usedIds.has(fid) || !eligibleIds.has(fid) || inOtherSlots.has(fid)) continue;
    usedIds.add(fid);
    candidateEntries.push({ id: fid });
  }

  const otherTotalRub = state.currentMetrics.totalRub - slot.lineTotalRub;
  const availableBudgetRub = Math.max(0, state.scenario.budgetRub - otherTotalRub);

  return candidateEntries.slice(0, 3).map((c) => {
    const prod = PRODUCT_MAP.get(c.id)!;
    const unitPriceRub = Math.max(30, state.effectivePrices[prod.id] ?? prod.basePrice);
    // Double staple pack on bigger budget if it cleanly fits in the slot budget without forcing overspend
    const canDouble =
      !c.trapWarning &&
      prod.id !== "turkey_fillet" &&
      prod.id !== "baked_fish" &&
      unitPriceRub * 2 <= Math.max(slot.lineTotalRub, availableBudgetRub * 0.45);
    const qty = canDouble ? 2 : 1;
    const lineTotalRub = unitPriceRub * qty;
    const priceDeltaRub = lineTotalRub - slot.lineTotalRub;
    const fitsBudget = otherTotalRub + lineTotalRub <= state.scenario.budgetRub;
    const isMarketingTrap = Boolean(c.trapWarning);

    return {
      productId: prod.id,
      name: prod.name,
      unit: prod.unit,
      qty,
      unitPriceRub,
      lineTotalRub,
      priceDeltaRub,
      fitsBudget,
      badges: buildOptionBadges(prod.id, isMarketingTrap),
      isMarketingTrap,
      trapWarning: c.trapWarning,
    };
  });
}

export function applyRescueSwap(
  state: RescueGameState,
  slotIndex: number,
  replacementProductId: string,
): RescueGameState {
  if (state.finished || state.swapsUsed >= state.maxSwaps) {
    return state;
  }
  const targetSlot = state.slots[slotIndex];
  if (!targetSlot || targetSlot.swapped) {
    return state;
  }

  const options = getRescueSwapOptions(state, slotIndex);
  const chosen = options.find((o) => o.productId === replacementProductId);
  if (!chosen) return state;

  const prod = PRODUCT_MAP.get(chosen.productId);
  if (!prod) return state;

  const nextSlots = state.slots.map((s) =>
    s.slotIndex === slotIndex
      ? {
          slotIndex: s.slotIndex,
          productId: prod.id,
          name: prod.name,
          unit: prod.unit,
          department: prod.department,
          qty: chosen.qty,
          unitPriceRub: chosen.unitPriceRub,
          lineTotalRub: chosen.lineTotalRub,
          isTrapItem: JUNK_TRAP_IDS.has(prod.id),
          swapped: true,
          note: chosen.trapWarning || `Замена из отдела «${prod.department}»: ${chosen.badges.join(" · ")}`,
        }
      : { ...s },
  );

  const swapsUsed = state.swapsUsed + 1;
  const currentMetrics = computeMetricsFromSlots(
    nextSlots,
    state.scenario.diet.household,
    state.scenario.budgetRub,
  );
  const finished = swapsUsed >= state.maxSwaps;

  const deltaAnimal = currentMetrics.animalProteinSharePct - state.currentMetrics.animalProteinSharePct;
  const deltaCa = currentMetrics.perDayCoveragePct.calcium - state.currentMetrics.perDayCoveragePct.calcium;
  const deltaVitA = currentMetrics.perDayCoveragePct.vitaminA - state.currentMetrics.perDayCoveragePct.vitaminA;
  const deltaVitC = currentMetrics.perDayCoveragePct.vitaminC - state.currentMetrics.perDayCoveragePct.vitaminC;

  let feedback = "";
  if (chosen.isMarketingTrap && chosen.trapWarning) {
    feedback = `Осторожно: ${chosen.trapWarning} Животный белок сейчас ${currentMetrics.animalProteinSharePct}%.`;
  } else {
    const highlights: string[] = [];
    if (deltaAnimal >= 5) highlights.push(`жив. белок +${deltaAnimal} п.п.`);
    if (deltaCa >= 10) highlights.push(`кальций +${deltaCa}%`);
    if (deltaVitA >= 15) highlights.push(`вит. A +${deltaVitA}%`);
    if (deltaVitC >= 10) highlights.push(`вит. C +${deltaVitC}%`);
    const hlText = highlights.length ? ` (${highlights.join(", ")})` : "";
    const budgetText =
      chosen.priceDeltaRub < 0
        ? `сэкономили ${Math.abs(chosen.priceDeltaRub).toLocaleString("ru-RU")} ₽`
        : chosen.priceDeltaRub > 0
          ? `доплата +${chosen.priceDeltaRub.toLocaleString("ru-RU")} ₽`
          : "та же цена";
    feedback = `Заменили «${targetSlot.name}» на «${prod.name} ×${chosen.qty}» (${budgetText})${hlText}.`;
  }

  return {
    ...state,
    slots: nextSlots,
    currentMetrics,
    swapsUsed,
    lastFeedback: feedback,
    finished,
  };
}

export function evaluateRescueReceipt(state: RescueGameState): RescueReceiptResult {
  const m = state.currentMetrics;
  const before = state.initialMetrics;
  const mineralsAvg = Math.round((m.perDayCoveragePct.calcium + m.perDayCoveragePct.iron) / 2);

  const budgetOk = m.totalRub <= state.scenario.budgetRub;
  const proteinOk = m.animalProteinSharePct >= 50 && m.totalProteinG > 0;
  const mineralsOk = mineralsAvg >= 55 && m.perDayCoveragePct.calcium >= 35;
  const vitaminsOk = m.perDayCoveragePct.vitaminC >= 55 && m.perDayCoveragePct.vitaminA >= 55;
  const cleanOk = m.junkSlotsCount === 0;

  const criteria: RescueCriterionResult[] = [
    {
      id: "budget",
      label: `Уложиться в сертификат ${state.scenario.budgetRub.toLocaleString("ru-RU")} ₽`,
      passed: budgetOk,
      detail: budgetOk
        ? `Чек ${m.totalRub.toLocaleString("ru-RU")} ₽ (остаток ${m.remainingRub.toLocaleString("ru-RU")} ₽)`
        : `Перерасход +${m.overBudgetRub.toLocaleString("ru-RU")} ₽`,
    },
    {
      id: "protein",
      label: "Животный белок ≥ 50% (МР 2.3.1.0253-21)",
      passed: proteinOk,
      detail: `Было ${before.animalProteinSharePct}% → стало ${m.animalProteinSharePct}% (${m.animalProteinG} г)`,
    },
    {
      id: "minerals",
      label: "Кальций и железо (среднее ≥ 55%/день)",
      passed: mineralsOk,
      detail: `Кальций ${m.perDayCoveragePct.calcium}% · Железо ${m.perDayCoveragePct.iron}% (ср. ${mineralsAvg}%)`,
    },
    {
      id: "vitamins",
      label: "Витамины C и A (оба ≥ 55%/день)",
      passed: vitaminsOk,
      detail: `Вит. C ${m.perDayCoveragePct.vitaminC}% · Вит. A ${m.perDayCoveragePct.vitaminA}%`,
    },
    {
      id: "clean",
      label: "Убрать сладкие и колбасные ловушки",
      passed: cleanOk,
      detail: cleanOk
        ? "Все 3 лишние позиции (конфеты, колбаса, сладкий сок) заменены"
        : `Осталось позиций-ловушек: ${m.junkSlotsCount}`,
    },
  ];

  const stars = criteria.filter((c) => c.passed).length;
  const rawScore =
    stars * 80 +
    Math.min(60, Math.max(0, m.animalProteinSharePct - before.animalProteinSharePct)) +
    Math.min(40, Math.round(m.remainingRub / 50));

  const rankings = computeRegionalNutrientCostRankings(state.effectivePrices);
  const summarySpeech =
    stars === 5
      ? `Отличная работа! Все 5 звёзд в регионе «${state.region.name}»: животный белок вырос с ${before.animalProteinSharePct}% до ${m.animalProteinSharePct}%, а бюджет сертификата спасён.`
      : stars >= 4
        ? `Сильный результат (${stars} из 5 ★)! Корзина сбалансирована, но можно дотянуть ещё 1 критерий — попробуй другой набор замен.`
        : `Собрано ${stars} из 5 ★. Посмотри на красные строки разбора и шпаргалку «Где дешевле нутриенты» ниже.`;

  return {
    stars,
    maxStars: 5,
    score: Math.max(20, rawScore),
    criteria,
    before,
    after: m,
    rankings,
    summarySpeech,
  };
}

/**
 * Помощник автотеста и подсказок: выбирает для каждого слота замену, максимизирующую
 * закрытие белка, кальция, железа, витаминов C/A без маркетинговых ловушек.
 */
export function runGreedySmartRescuePolicy(state: RescueGameState): RescueGameState {
  let cur = state;
  // Swap junk traps first, then bread & oil
  const order = [0, 1, 2, 3, 4, 5];
  for (const slotIdx of order) {
    if (cur.finished || cur.swapsUsed >= cur.maxSwaps) break;
    const opts = getRescueSwapOptions(cur, slotIdx).filter((o) => !o.isMarketingTrap && o.fitsBudget);
    if (!opts.length) continue;
    // Prefer the primary curated replacement (index 0) for each slot
    const preferredOrder = ["tangerines", "chicken", "turkey_fillet", "cheese", "cottage_cheese", "buckwheat", "carrot", "eggs"];
    const pick =
      opts.slice().sort((a, b) => {
        const ia = preferredOrder.indexOf(a.productId);
        const ib = preferredOrder.indexOf(b.productId);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })[0] ?? opts[0];
    cur = applyRescueSwap(cur, slotIdx, pick.productId);
  }
  return cur;
}

export { ALLERGEN_LABELS };
