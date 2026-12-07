import regionsData from "../data/regions.json";
import { loadCustomPriceOverride } from "./priceOverride";
import { matchRecipesForBasket, type MatchedRecipe } from "./recipes";
import { escapeCsvCell, formatCsvNumber } from "./sanitize";
export {
  HOUSEHOLD_DAILY_NORMS,
  MICRONUTRIENT_LABELS,
  MR_231_0253_21_SOURCE,
  NUTRITION_TABLE_SOURCE,
  PRODUCT_NUTRITION_BY_ID,
  calculateBasketNutrition,
  compareAgainstCarbHeavyBaseline,
  computeRegionalNutrientCostRankings,
  findBestMicronutrientBoost,
  type BaselineComparisonResult,
  type BasketNutritionSummary,
  type HouseholdDailyNorm,
  type HouseholdKey,
  type MicronutrientCompareRow,
  type MicronutrientKey,
  type MicronutrientSummary,
  type NutrientCostLeader,
  type RegionalNutrientCostRankings,
} from "./nutrition";
export {
  buildMealPlanForBasket,
  type MealOption,
  type MealOptionTag,
  type MealPlanResult,
  type MealSlot,
} from "./mealPlanner";
export { matchRecipesForBasket, type MatchedRecipe } from "./recipes";
export {
  buildCustomPriceTemplateCsv,
  buildDemoStorePriceCsv,
  buildEmptyStorePriceTemplateCsv,
  loadCustomPriceOverride,
  parseCustomPricesCsv,
  saveCustomPriceOverride,
  type CsvParseResult,
  type CustomPriceOverride,
} from "./priceOverride";
import type {
  AllergenKey,
  BasketResult,
  CertificateTypeId,
  DietProfile,
  HolidayBasketRequest,
  HolidayBasketResponse,
  PricedProduct,
  ProductItem,
  RegionInfo,
  RegionsDataset,
  SettlementType,
} from "./types";

export const REGIONS_DATASET = regionsData as RegionsDataset;

export const CERTIFICATE_PRESETS = [5000, 3000, 2000, 1000] as const;

export const CERTIFICATE_TYPES: readonly {
  id: CertificateTypeId;
  title: string;
  defaultBudget: number;
  household: "family_kids" | "elderly" | "couple";
  desc: string;
}[] = [
  { id: "prazdnik", title: "Праздник на стол", defaultBudget: 5000, household: "family_kids", desc: "Новогодний стол 5 000 ₽ по Росстату" },
  { id: "korzina", title: "Корзина доброты", defaultBudget: 3000, household: "family_kids", desc: "Базовый продовольственный набор" },
  { id: "elderly", title: "Забота о старших", defaultBudget: 3500, household: "elderly", desc: "Щадящие продукты для пожилых" },
  { id: "kids", title: "Детям и семьям", defaultBudget: 7000, household: "family_kids", desc: "Расширенная семейная корзина" },
  { id: "free", title: "Свободный номинал", defaultBudget: 15000, household: "family_kids", desc: "Любая сумма без потолка" },
];

export const ALLERGEN_LABELS: Record<AllergenKey, { label: string; emoji: string }> = {
  nuts: { label: "Орехи (без конфет/печенья)", emoji: "🌰" },
  citrus: { label: "Цитрусовые", emoji: "🍊" },
  dairy: { label: "Молочное / лактоза", emoji: "🥛" },
  gluten: { label: "Глютен (хлеб/печенье)", emoji: "🌾" },
  fish: { label: "Рыба и сельдь", emoji: "🐟" },
  eggs: { label: "Яйца", emoji: "🥚" },
  pork: { label: "Без свинины (колбаса)", emoji: "🥓" },
};

export const EDLP_FACTOR = 0.86;

const REGION_BY_ID = new Map<string, RegionInfo>(
  REGIONS_DATASET.regions.map((r) => [r.id, r]),
);

export function getRegionById(regionId: string): RegionInfo {
  return REGION_BY_ID.get(regionId) ?? REGIONS_DATASET.regions[0];
}

export function calcItemPrice(
  product: ProductItem,
  region: RegionInfo,
  settlement: SettlementType,
  x5CharityDiscount: boolean,
  customPrices?: Record<string, number> | null,
): { regionalPrice: number; discountedPrice: number; edlpPrice: number } {
  const effectiveCustom = customPrices === undefined ? loadCustomPriceOverride()?.prices : customPrices;
  const overridePrice = effectiveCustom?.[product.id];
  const settlementFactor = REGIONS_DATASET.settlementMultipliers[settlement].factor;
  let regionalPrice: number;
  if (typeof overridePrice === "number" && Number.isFinite(overridePrice) && overridePrice > 0) {
    regionalPrice = Math.round(overridePrice);
  } else {
    const directPrice = region.prices?.[product.id];
    const baseRegional =
      typeof directPrice === "number" && Number.isFinite(directPrice) && directPrice > 0
        ? directPrice
        : product.basePrice * region.priceIndex;
    regionalPrice = Math.round(baseRegional * settlementFactor);
  }
  const discountedPrice =
    x5CharityDiscount && region.chains.length > 0
      ? Math.round(regionalPrice * 0.95)
      : regionalPrice;
  const edlpPrice = Math.round(regionalPrice * EDLP_FACTOR);
  return { regionalPrice, discountedPrice, edlpPrice };
}

/**
 * Возвращает карту эффективных цен всех 25 позиций с теми же условиями
 * (коэффициент НП, скидка −5% карты X5 Добро, локальный прайс магазина),
 * чтобы сравнение «До / После» было строго симметричным по цене.
 */
export function buildEffectivePriceMap(
  region: RegionInfo,
  settlement: SettlementType,
  x5CharityDiscount: boolean,
  customPrices?: Record<string, number> | null,
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const product of REGIONS_DATASET.products) {
    map[product.id] = calcItemPrice(
      product,
      region,
      settlement,
      x5CharityDiscount,
      customPrices,
    ).discountedPrice;
  }
  return map;
}

export function filterProductsByDiet(
  products: ProductItem[],
  diet: DietProfile,
): ProductItem[] {
  const excludedAllergies = new Set(diet.allergies ?? []);
  return products.filter((item) => {
    if (diet.noOven && item.requiresOven) return false;
    if (diet.noSugar && !item.tags.includes("no_sugar_ok")) return false;
    if (diet.gentleDiet && !item.tags.includes("elderly_ok")) return false;
    if (diet.household === "elderly" && !item.tags.includes("elderly_ok")) {
      return false;
    }
    if (
      excludedAllergies.size > 0 &&
      (item.allergens ?? []).some((a) => excludedAllergies.has(a))
    ) {
      return false;
    }
    return true;
  });
}

export function getPriorityOrder(diet: DietProfile): string[] {
  if (diet.household === "elderly") {
    return [
      "turkey_fillet",
      "chicken",
      "buckwheat",
      "potato",
      "bread",
      "milk",
      "cottage_cheese",
      "apples",
      "tangerines",
      "carrot",
      "eggs",
      "cheese",
      "tea",
      "zephyr_nosugar",
      "sour_cream",
      "sunflower_oil",
      "beetroot",
      "onion",
    ];
  }
  if (diet.household === "family_kids") {
    return [
      "chicken",
      "potato",
      "buckwheat",
      "baked_fish",
      "bread",
      "eggs",
      "milk",
      "cottage_cheese",
      "tangerines",
      "apples",
      "carrot",
      "peas",
      "sour_cream",
      "sausage",
      "cheese",
      "sweets",
      "zephyr_nosugar",
      "tea",
      "juice",
      "sunflower_oil",
      "pickles",
      "beetroot",
      "onion",
      "herring",
      "turkey_fillet",
    ];
  }
  return [
    "turkey_fillet",
    "chicken",
    "potato",
    "buckwheat",
    "bread",
    "eggs",
    "baked_fish",
    "milk",
    "carrot",
    "apples",
    "tangerines",
    "peas",
    "cottage_cheese",
    "sour_cream",
    "cheese",
    "sausage",
    "herring",
    "beetroot",
    "tea",
    "sweets",
    "zephyr_nosugar",
    "sunflower_oil",
  ];
}

export function buildHolidayBasket(params: {
  regionId: string;
  settlement: SettlementType;
  budget: number;
  x5CharityDiscount: boolean;
  diet: DietProfile;
  excludedIds?: string[];
  pinnedIds?: string[];
  qtyOverrides?: Record<string, number>;
  customPrices?: Record<string, number> | null;
}): BasketResult & { matchedRecipes: MatchedRecipe[] } {
  const region = getRegionById(params.regionId);
  const effectiveCustom = params.customPrices === undefined ? loadCustomPriceOverride()?.prices ?? null : params.customPrices;
  const excluded = new Set(params.excludedIds ?? []);
  const pinned = params.pinnedIds ?? [];
  const qtyOverrides = params.qtyOverrides ?? {};
  const eligible = filterProductsByDiet(REGIONS_DATASET.products, params.diet).filter(
    (p) => !excluded.has(p.id),
  );

  const priority = getPriorityOrder(params.diet);
  const rankMap = new Map<string, number>();
  for (let i = 0; i < priority.length; i += 1) rankMap.set(priority[i], i);
  const pinMap = pinned.length ? new Map<string, number>(pinned.map((id, i) => [id, i])) : null;
  const sorted = [...eligible].sort((a, b) => {
    if (pinMap) {
      const pa = pinMap.get(a.id);
      const pb = pinMap.get(b.id);
      if (pa !== undefined || pb !== undefined) {
        return (pa ?? 999) - (pb ?? 999);
      }
    }
    return (rankMap.get(a.id) ?? 999) - (rankMap.get(b.id) ?? 999);
  });

  const selected: PricedProduct[] = [];
  let spentFinal = 0;
  let spentRaw = 0;
  let spentEdlp = 0;

  const effectiveCharityDiscount = Boolean(params.x5CharityDiscount && region.chains.length > 0);
  for (const item of sorted) {
    const { regionalPrice, discountedPrice, edlpPrice } = calcItemPrice(
      item,
      region,
      params.settlement,
      effectiveCharityDiscount,
      effectiveCustom,
    );
    const desiredQty =
      typeof qtyOverrides[item.id] === "number" && Number.isFinite(qtyOverrides[item.id])
        ? Math.max(1, Math.min(5, Math.round(qtyOverrides[item.id])))
        : 1;
    let fittedQty = 0;
    for (let q = desiredQty; q >= 1; q -= 1) {
      if (spentFinal + discountedPrice * q <= params.budget) {
        fittedQty = q;
        break;
      }
    }
    if (fittedQty > 0) {
      selected.push({
        ...item,
        regionalPrice,
        discountedPrice,
        edlpPrice,
        qty: fittedQty,
      });
      spentFinal += discountedPrice * fittedQty;
      spentRaw += regionalPrice * fittedQty;
      spentEdlp += edlpPrice * fittedQty;
    }
  }

  if (params.budget >= 4000 && params.diet.household === "family_kids") {
    const boostIds = ["buckwheat", "potato", "bread", "milk", "apples", "tangerines", "cottage_cheese"];
    for (const id of boostIds) {
      if (qtyOverrides[id] !== undefined) continue;
      const target = selected.find((s) => s.id === id);
      if (target && spentFinal + target.discountedPrice <= params.budget) {
        target.qty += 1;
        spentFinal += target.discountedPrice;
        spentRaw += target.regionalPrice;
        spentEdlp += target.edlpPrice;
      }
    }
  }

  const ids = new Set(selected.map((s) => s.id));
  const dishes: string[] = [];

  if (ids.has("turkey_fillet") || ids.has("chicken")) {
    dishes.push(
      params.diet.noOven
        ? "Горячее на плите: тушёная курица/индейка с картофелем и морковью"
        : "Горячее: запечённая птица с картофелем",
    );
  }
  if (ids.has("baked_fish")) {
    dishes.push("Праздничная запечённая рыба");
  }
  if (
    ids.has("potato") &&
    ids.has("eggs") &&
    ids.has("peas") &&
    (ids.has("sausage") || ids.has("chicken"))
  ) {
    dishes.push(
      params.diet.gentleDiet
        ? "Лёгкий салат «Оливье» с курицей и сметаной"
        : "Классический новогодний «Оливье»",
    );
  }
  if (ids.has("herring") && ids.has("beetroot") && ids.has("potato")) {
    dishes.push("Сельдь под шубой");
  }
  if (ids.has("tangerines") && ids.has("apples")) {
    dishes.push("Фруктовая тарелка (мандарины и яблоки)");
  } else if (ids.has("tangerines")) {
    dishes.push("Фруктовая тарелка (новогодние мандарины)");
  } else if (ids.has("apples")) {
    dishes.push("Фруктовая тарелка (сезонные яблоки, без цитрусовых)");
  }
  if (ids.has("tea") && (ids.has("sweets") || ids.has("zephyr_nosugar"))) {
    dishes.push(
      params.diet.noSugar
        ? "Праздничное чаепитие с пастилой/зефиром без сахара"
        : "Праздничное чаепитие со сладостями",
    );
  }
  if (ids.has("buckwheat") && ids.has("milk")) {
    dishes.push("Базовый запас продуктов на праздничную неделю");
  }

  const singleBasketFinal = spentFinal;
  const singleBasketRaw = spentRaw;
  const singleBasketEdlp = spentEdlp;
  const basketCount =
    singleBasketFinal > 0 && params.budget >= singleBasketFinal * 2
      ? Math.max(1, Math.floor(params.budget / singleBasketFinal))
      : 1;
  const totalFinal = singleBasketFinal * basketCount;
  const totalRaw = singleBasketRaw * basketCount;
  const totalEdlp = singleBasketEdlp * basketCount;

  const matchedRecipes = matchRecipesForBasket(selected, params.diet);

  return {
    region,
    settlement: params.settlement,
    budget: params.budget,
    x5CharityDiscount: effectiveCharityDiscount,
    items: selected,
    totalRaw,
    totalFinal,
    totalEdlp,
    savedByDiscount: Math.max(0, totalRaw - totalFinal),
    savedByEdlpPct:
      totalRaw > 0 ? Math.round(((totalRaw - totalEdlp) / totalRaw) * 100) : 14,
    remaining: Math.max(0, params.budget - totalFinal),
    dishes,
    matchedRecipes,
    basketCount,
    singleBasketFinal,
    singleBasketRaw,
    singleBasketEdlp,
    customPriceApplied: Boolean(effectiveCustom && Object.keys(effectiveCustom).length > 0),
  };
}

export interface ReplacementOption {
  id: string;
  name: string;
  unit: string;
  department: string;
  discountedPrice: number;
  priceDeltaRub: number;
  fitsBudget: boolean;
}

/**
 * Подбирает до 3 подходящих по диете и аллергиям замен для выбранного товара корзины
 * с точной разницей в рублях (дешевле / дороже) и проверкой бюджета.
 */
export function suggestReplacements(
  itemId: string,
  basket: BasketResult,
  diet: DietProfile,
  excludedIds: string[] = [],
  customPrices?: Record<string, number> | null,
): ReplacementOption[] {
  const current = basket.items.find((it) => it.id === itemId);
  if (!current) return [];
  const inBasketIds = new Set(basket.items.map((it) => it.id));
  const excluded = new Set(excludedIds);
  const currentTotalCost = current.discountedPrice * current.qty;
  const perPackRemaining = Math.floor(basket.remaining / Math.max(1, basket.basketCount));
  const availableBudget = perPackRemaining + currentTotalCost;

  const candidates = filterProductsByDiet(REGIONS_DATASET.products, diet)
    .filter((p) => p.id !== itemId && !inBasketIds.has(p.id) && !excluded.has(p.id))
    .map((p) => {
      const priced = calcItemPrice(
        p,
        basket.region,
        basket.settlement,
        basket.x5CharityDiscount,
        customPrices,
      );
      const priceDeltaRub = priced.discountedPrice - currentTotalCost;
      return {
        id: p.id,
        name: p.name,
        unit: p.unit,
        department: p.department,
        discountedPrice: priced.discountedPrice,
        priceDeltaRub,
        fitsBudget: priced.discountedPrice <= availableBudget,
        sameDept: p.department === current.department,
        hasProtein: p.tags.includes("protein"),
      };
    })
    .sort((a, b) => {
      if (a.fitsBudget !== b.fitsBudget) return a.fitsBudget ? -1 : 1;
      if (a.sameDept !== b.sameDept) return a.sameDept ? -1 : 1;
      if (a.hasProtein !== b.hasProtein) return a.hasProtein ? -1 : 1;
      return Math.abs(a.priceDeltaRub) - Math.abs(b.priceDeltaRub);
    });

  return candidates.slice(0, 3).map(({ sameDept: _s, hasProtein: _p, ...rest }) => rest);
}

/**
 * Формирует готовое 0-PII сообщение для отправки семье в WhatsApp или Telegram.
 */
export function formatFamilyMessengerText(
  basket: BasketResult,
  locationLabel: string,
  recipes: MatchedRecipe[],
  checklistUrl: string,
): string {
  const grouped = groupItemsByDepartment(basket.items);
  const deptLines = Object.entries(grouped)
    .map(([dept, items]) => {
      const rows = items
        .map(
          (it) =>
            `  - ${it.name}${it.qty > 1 ? ` x${it.qty}` : ""} (${it.unit}) ~ ${(it.discountedPrice * it.qty).toLocaleString("ru-RU")} руб.`,
        )
        .join("\n");
      return `${dept}:\n${rows}`;
    })
    .join("\n\n");

  const recipeLines = recipes.length
    ? `\n\nЧто получится приготовить:\n${recipes
        .slice(0, 4)
        .map((r) => `- ${r.title} (${r.minutes} мин, ${r.cookwareLabel})`)
        .join("\n")}`
    : "";

  const chainNote = basket.region.chains.some((c) => c === "5ka" || c === "perekrestok")
    ? "Сертификат действует в магазинах «Пятёрочка» и «Перекрёсток»."
    : "В этом регионе пока нет магазинов X5, расчёт по Росстату подойдёт для локальных закупок НКО.";

  const totalsLine =
    basket.basketCount > 1
      ? `Бюджет: ${basket.budget.toLocaleString("ru-RU")} руб. | Наборов: ${basket.basketCount} × ~${basket.singleBasketFinal.toLocaleString("ru-RU")} руб. = ~${basket.totalFinal.toLocaleString("ru-RU")} руб. (остаток ~${basket.remaining.toLocaleString("ru-RU")} руб.) | Позиций в наборе: ${basket.items.length}`
      : `Бюджет: ${basket.budget.toLocaleString("ru-RU")} руб. | Позиций: ${basket.items.length} | Итого ~${basket.totalFinal.toLocaleString("ru-RU")} руб. (остаток ~${basket.remaining.toLocaleString("ru-RU")} руб.)`;

  return [
    `Список продуктов «Праздник на стол» (${locationLabel})`,
    totalsLine,
    chainNote,
    "",
    deptLines + recipeLines,
    "",
    `Открыть офлайн чек-лист на телефоне: ${checklistUrl}`,
  ].join("\n");
}

export function buildHolidayApiResponse(req: HolidayBasketRequest): HolidayBasketResponse {
  const settlement: SettlementType =
    req.settlement in REGIONS_DATASET.settlementMultipliers ? req.settlement : "city";
  const profileKey = req.familyProfile || "all";

  const derivedDiet: DietProfile = {
    household:
      req.diet?.household ??
      (profileKey === "elderly"
        ? "elderly"
        : profileKey === "kids"
          ? "family_kids"
          : "couple"),
    noSugar: req.diet?.noSugar ?? profileKey === "no_sugar",
    gentleDiet: req.diet?.gentleDiet ?? profileKey === "elderly",
    noOven: req.diet?.noOven ?? profileKey === "elderly",
    allergies: Array.isArray(req.diet?.allergies) ? req.diet.allergies : [],
  };

  const rawBudget = Number(req.budget ?? 5000);
  const budget = Number.isFinite(rawBudget)
    ? Math.min(500_000, Math.max(100, Math.round(rawBudget)))
    : 5000;
  const basket = buildHolidayBasket({
    regionId: req.regionId || "mow",
    settlement,
    budget,
    x5CharityDiscount: req.x5CharityDiscount ?? false,
    diet: derivedDiet,
    excludedIds: req.excludedIds,
    customPrices: null,
  });

  return {
    region: basket.region,
    settlement: REGIONS_DATASET.settlementMultipliers[settlement],
    profileKey,
    items: basket.items.slice(0, req.budget ? basket.items.length : 8).map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit,
      emoji: p.emoji || "🧺",
      department: p.department || "Продукты",
      regPrice: p.regionalPrice,
      edlpPrice: p.edlpPrice,
      discountedPrice: p.discountedPrice,
      qty: p.qty,
    })),
    totalRegRub: basket.totalRaw,
    totalEdlpRub: basket.totalEdlp,
    totalFinalRub: basket.totalFinal,
    basketCount: basket.basketCount,
    remaining: basket.remaining,
    savingsPct: basket.savedByEdlpPct,
    dishes: basket.dishes,
    rosstatMeta: REGIONS_DATASET.meta,
  };
}

export function groupItemsByDepartment<T extends { department: string }>(
  items: T[],
): Record<string, T[]> {
  return items.reduce<Record<string, T[]>>((acc, item) => {
    if (!acc[item.department]) acc[item.department] = [];
    acc[item.department].push(item);
    return acc;
  }, {});
}

export interface FundRegionalImpactRow {
  regionId: string;
  regionName: string;
  district: string;
  priceIndex: number;
  hasX5: boolean;
  fullTableCostRub: number;
  familiesCoveredByRealCost: number;
  itemsPer5000Cert: number;
}

export interface FundRegionalImpactSummary {
  fundBudgetRub: number;
  dataSource: string;
  dataPeriod: string;
  medianTableCostRub: number;
  familiesAtMedian: number;
  mostAffordable: FundRegionalImpactRow[];
  mostExpensive: FundRegionalImpactRow[];
  allRegions: FundRegionalImpactRow[];
}

/**
 * Аналитический расчёт для БФ «Выручаем»: сколько полных праздничных столов
 * закрывает заданный бюджет (например, 1 000 000 ₽) по реальным ценам Росстата в 85 субъектах РФ.
 */
export function computeFundRegionalImpact(fundBudgetRub = 1_000_000): FundRegionalImpactSummary {
  const safeFundBudget = Math.max(50_000, Math.round(Number.isFinite(fundBudgetRub) ? fundBudgetRub : 1_000_000));
  const standardDiet: DietProfile = {
    household: "family_kids",
    noSugar: false,
    gentleDiet: false,
    noOven: false,
  };

  const allRegions: FundRegionalImpactRow[] = REGIONS_DATASET.regions.map((region) => {
    const hasX5 = region.chains.length > 0;
    // Чистые официальные цены Росстата (без демо-скидки −5%, тем более для 13 регионов без X5)
    const fullTableCostRub = REGIONS_DATASET.products.reduce((sum, p) => {
      return sum + calcItemPrice(p, region, "city", false, null).discountedPrice;
    }, 0);
    const cert5000 = buildHolidayBasket({
      regionId: region.id,
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: false,
      diet: standardDiet,
      customPrices: null,
    });
    const familiesCoveredByRealCost =
      fullTableCostRub > 0 ? Math.floor(safeFundBudget / fullTableCostRub) : 0;

    return {
      regionId: region.id,
      regionName: region.name,
      district: region.district,
      priceIndex: region.priceIndex,
      hasX5,
      fullTableCostRub,
      familiesCoveredByRealCost,
      itemsPer5000Cert: cert5000.items.length,
    };
  });

  const sortedByCost = [...allRegions].sort((a, b) => a.fullTableCostRub - b.fullTableCostRub);
  const mid = Math.floor(sortedByCost.length / 2);
  const medianTableCostRub = sortedByCost[mid]?.fullTableCostRub ?? 5000;
  const familiesAtMedian = medianTableCostRub > 0 ? Math.floor(safeFundBudget / medianTableCostRub) : 0;

  return {
    fundBudgetRub: safeFundBudget,
    dataSource: REGIONS_DATASET.meta.source,
    dataPeriod: REGIONS_DATASET.meta.dataPeriod ?? REGIONS_DATASET.meta.updatedAt,
    medianTableCostRub,
    familiesAtMedian,
    mostAffordable: sortedByCost.slice(0, 5),
    mostExpensive: sortedByCost.slice(-5).reverse(),
    allRegions: sortedByCost,
  };
}

export interface RegionalTopUpPlan {
  regionId: string;
  regionName: string;
  district: string;
  hasX5: boolean;
  certNominalRub: number;
  familiesCount: number;
  fundBudgetRub: number;
  fullTableCostRub: number;
  totalCatalogItems: number;
  /** Доплата на 1 семью до равного 25-позиционного стола по Росстату (>= 0) */
  topUpPerFamilyRub: number;
  /** Запас сертификата на 1 семью, если стол дешевле номинала (>= 0) */
  surplusPerFamilyRub: number;
  /** Доплата для N семей */
  totalTopUpForNFamiliesRub: number;
  /** Итоговый бюджет на N семей с равным столом (с учётом доплаты или базового номинала) */
  totalEqualTableBudgetForNFamiliesRub: number;
  /** Базовый бюджет на N фиксированных сертификатов без доплаты */
  totalFixedCertBudgetForNFamiliesRub: number;
  /** Без доплаты: сколько фиксированных сертификатов закроет fundBudgetRub */
  fixedCertsOnBudget: number;
  /** Без доплаты: сколько позиций реально помещается в 1 сертификат в этом регионе */
  itemsPerFixedCert: number;
  /** Без доплаты: какая доля стоимости полного стола покрыта 1 сертификатом (%) */
  coveragePctOnFixedCert: number;
  /** С доплатой до равного стола: сколько полных столов (стоимость >= номинала) закроет fundBudgetRub */
  equalTablesOnBudget: number;
  /** Реальная цена 1 равного стола с учётом доплаты: max(certNominalRub, fullTableCostRub) */
  costPerEqualFamilyRub: number;
}

/**
 * Расчёт доплаты фонда БФ «Выручаем» до равного праздничного стола по выбранному субъекту РФ.
 * Всегда использует чистые официальные цены Росстата (без демо-скидок и локальных CSV).
 */
export function computeRegionalTopUpPlan(
  regionId: string,
  familiesCount = 100,
  fundBudgetRub = 1_000_000,
  certNominalRub = 5000,
): RegionalTopUpPlan {
  const safeFamilies = Math.max(1, Math.min(100_000, Math.round(Number.isFinite(familiesCount) ? familiesCount : 100)));
  const safeBudget = Math.max(5000, Math.round(Number.isFinite(fundBudgetRub) ? fundBudgetRub : 1_000_000));
  const safeNominal = Math.max(500, Math.round(Number.isFinite(certNominalRub) ? certNominalRub : 5000));
  const region =
    REGIONS_DATASET.regions.find((r) => r.id === regionId) ||
    REGIONS_DATASET.regions.find((r) => r.id === "sa") ||
    REGIONS_DATASET.regions[0];

  const fullTableCostRub = REGIONS_DATASET.products.reduce((sum, p) => {
    return sum + calcItemPrice(p, region, "city", false, null).discountedPrice;
  }, 0);
  const fixedBasket = buildHolidayBasket({
    regionId: region.id,
    settlement: "city",
    budget: safeNominal,
    x5CharityDiscount: false,
    diet: {
      household: "family_kids",
      noSugar: false,
      gentleDiet: false,
      noOven: false,
    },
    customPrices: null,
  });

  const topUpPerFamilyRub = Math.max(0, fullTableCostRub - safeNominal);
  const surplusPerFamilyRub = Math.max(0, safeNominal - fullTableCostRub);
  const costPerEqualFamilyRub = Math.max(safeNominal, fullTableCostRub);
  const coveragePctOnFixedCert =
    fullTableCostRub > 0 ? Math.min(100, Math.round((safeNominal / fullTableCostRub) * 100)) : 100;

  return {
    regionId: region.id,
    regionName: region.name,
    district: region.district,
    hasX5: region.chains.length > 0,
    certNominalRub: safeNominal,
    familiesCount: safeFamilies,
    fundBudgetRub: safeBudget,
    fullTableCostRub,
    totalCatalogItems: REGIONS_DATASET.products.length,
    topUpPerFamilyRub,
    surplusPerFamilyRub,
    totalTopUpForNFamiliesRub: topUpPerFamilyRub * safeFamilies,
    totalEqualTableBudgetForNFamiliesRub: costPerEqualFamilyRub * safeFamilies,
    totalFixedCertBudgetForNFamiliesRub: safeNominal * safeFamilies,
    fixedCertsOnBudget: Math.floor(safeBudget / safeNominal),
    itemsPerFixedCert: fixedBasket.items.length,
    coveragePctOnFixedCert,
    equalTablesOnBudget: Math.floor(safeBudget / costPerEqualFamilyRub),
    costPerEqualFamilyRub,
  };
}

export interface ChecklistShareStateInput {
  regionId: string;
  settlement: SettlementType;
  budget: number;
  x5CharityDiscount: boolean;
  diet: DietProfile;
  excludedIds?: string[];
  pinnedIds?: string[];
  qtyOverrides?: Record<string, number>;
}

export interface DecodedChecklistUrlState {
  noSugar: boolean;
  gentleDiet: boolean;
  noOven: boolean;
  allergies: AllergenKey[];
  excludedIds: string[];
  pinnedIds: string[];
  qtyOverrides: Record<string, number>;
}

const VALID_PRODUCT_IDS = new Set(REGIONS_DATASET.products.map((p) => p.id));
const VALID_ALLERGEN_KEYS = new Set(Object.keys(ALLERGEN_LABELS) as AllergenKey[]);

/**
 * Кодирует полное 0-PII состояние корзины (включая диеты, аллергии, «Есть дома», замены и количества)
 * в компактные query-параметры для QR-кода `#checklist` и кнопки «Текст для семьи».
 */
export function encodeChecklistUrlParams(input: ChecklistShareStateInput): URLSearchParams {
  const params = new URLSearchParams();
  params.set("r", input.regionId);
  params.set("s", input.settlement);
  params.set("b", String(Math.max(100, Math.min(500_000, Math.round(input.budget || 5000)))));
  params.set("h", input.diet.household);
  params.set("d", input.x5CharityDiscount ? "1" : "0");

  if (input.diet.noSugar) params.set("ns", "1");
  if (input.diet.gentleDiet) params.set("gd", "1");
  if (input.diet.noOven) params.set("no", "1");

  const allergies = [...new Set((input.diet.allergies || []).filter((a) => VALID_ALLERGEN_KEYS.has(a)))].sort();
  if (allergies.length > 0) params.set("al", allergies.join(","));

  const excluded = [...new Set((input.excludedIds || []).filter((id) => VALID_PRODUCT_IDS.has(id)))];
  if (excluded.length > 0) params.set("ex", excluded.join(","));

  const pinned = [...new Set((input.pinnedIds || []).filter((id) => VALID_PRODUCT_IDS.has(id)))];
  if (pinned.length > 0) params.set("pn", pinned.join(","));

  const qtyPairs: string[] = [];
  for (const [id, rawQty] of Object.entries(input.qtyOverrides || {})) {
    if (!VALID_PRODUCT_IDS.has(id)) continue;
    const num = Number(rawQty);
    if (!Number.isFinite(num) || num < 1) continue;
    const clamped = Math.max(1, Math.min(20, Math.round(num)));
    qtyPairs.push(`${id}:${clamped}`);
  }
  if (qtyPairs.length > 0) params.set("q", qtyPairs.join(","));

  return params;
}

/**
 * Декодирует и валидирует диеты, аллергии и правки корзины из query-параметров `#checklist`.
 */
export function decodeChecklistUrlParams(params: URLSearchParams): DecodedChecklistUrlState {
  const noSugar = params.get("ns") === "1";
  const gentleDiet = params.get("gd") === "1";
  const noOven = params.get("no") === "1";

  const parseIdList = <T extends string>(raw: string | null, allowSet: Set<T>): T[] => {
    if (!raw) return [];
    const seen = new Set<T>();
    for (const part of raw.split(",")) {
      const clean = part.trim() as T;
      if (clean && allowSet.has(clean)) seen.add(clean);
    }
    return [...seen];
  };

  const allergies = parseIdList(params.get("al"), VALID_ALLERGEN_KEYS);
  const excludedIds = parseIdList(params.get("ex"), VALID_PRODUCT_IDS);
  const pinnedIds = parseIdList(params.get("pn"), VALID_PRODUCT_IDS);

  const qtyOverrides: Record<string, number> = {};
  const rawQty = params.get("q");
  if (rawQty) {
    for (const pair of rawQty.split(",")) {
      const [idRaw, qtyRaw] = pair.split(":");
      const id = (idRaw || "").trim();
      const qtyNum = Number(qtyRaw);
      if (VALID_PRODUCT_IDS.has(id) && Number.isFinite(qtyNum) && qtyNum >= 1) {
        qtyOverrides[id] = Math.max(1, Math.min(20, Math.round(qtyNum)));
      }
    }
  }

  return {
    noSugar,
    gentleDiet,
    noOven,
    allergies,
    excludedIds,
    pinnedIds,
    qtyOverrides,
  };
}

export function fundImpactToCsv(summary: FundRegionalImpactSummary): string {
  const header = [
    "Код региона",
    "Субъект РФ",
    "Федеральный округ",
    "Сети X5",
    "Индекс цен (РФ=1)",
    "Полный стол 25 поз. (₽)",
    "Доплата к 5 000 ₽ (₽)",
    "Позиций на 5 000 ₽",
    "Семей на бюджет фонда",
    "Бюджет фонда (₽)",
  ].join(";");
  const rows = summary.allRegions.map((r) =>
    [
      escapeCsvCell(r.regionId),
      escapeCsvCell(r.regionName),
      escapeCsvCell(r.district),
      r.hasX5 ? "Да" : "Нет",
      formatCsvNumber(r.priceIndex, 3),
      formatCsvNumber(r.fullTableCostRub),
      formatCsvNumber(Math.max(0, r.fullTableCostRub - 5000)),
      formatCsvNumber(r.itemsPer5000Cert),
      formatCsvNumber(r.familiesCoveredByRealCost),
      formatCsvNumber(summary.fundBudgetRub),
    ].join(";"),
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}\r\n`;
}

export interface RegionalStressTestOptions {
  regionId: string;
  familiesCount?: number;
  fundBudgetRub?: number;
  certNominalRub?: number;
  priceShockPct?: number;
  unavailableIds?: string[];
}

export interface RegionalStressTestResult {
  regionId: string;
  regionName: string;
  familiesCount: number;
  fundBudgetRub: number;
  nominalRub: number;
  priceShockPct: number;
  unavailableIds: string[];
  baseFullTableCostRub: number;
  stressedFullTableCostRub: number;
  deltaPerFamilyRub: number;
  baseTopUpPerFamilyRub: number;
  stressedTopUpPerFamilyRub: number;
  extraFundNeededForNFamiliesRub: number;
  baseEqualTablesOnBudget: number;
  stressedEqualTablesOnBudget: number;
  familiesLostWithoutExtraBudget: number;
  regionsNeedingTopUpBase: number;
  regionsNeedingTopUpStressed: number;
  substitutionNote: string | null;
}

/**
 * Стресс-тест устойчивости региональной доплаты фонда к росту цен (+10% / +20%)
 * и выпадению базового белкового SKU (например, курицы с заменой на филе индейки).
 * Работает полностью офлайн на чистых ценах Росстата (без скидок и локальных CSV).
 */
export function computeRegionalStressTest(
  opts: RegionalStressTestOptions,
): RegionalStressTestResult {
  const familiesCount = Math.max(
    1,
    Math.min(100_000, Math.round(Number.isFinite(opts.familiesCount) ? (opts.familiesCount as number) : 100)),
  );
  const fundBudgetRub = Math.max(
    5000,
    Math.round(Number.isFinite(opts.fundBudgetRub) ? (opts.fundBudgetRub as number) : 1_000_000),
  );
  const nominalRub = Math.max(
    500,
    Math.round(Number.isFinite(opts.certNominalRub) ? (opts.certNominalRub as number) : 5000),
  );
  const rawShock = Number(opts.priceShockPct ?? 0);
  const priceShockPct = Number.isFinite(rawShock) ? Math.max(0, Math.min(100, rawShock)) : 0;
  const unavailableIds = [...new Set((opts.unavailableIds ?? []).filter(Boolean))];
  const unavailableSet = new Set(unavailableIds);

  const region =
    REGIONS_DATASET.regions.find((r) => r.id === opts.regionId) ||
    REGIONS_DATASET.regions.find((r) => r.id === "sa") ||
    REGIONS_DATASET.regions[0];

  const productById = new Map(REGIONS_DATASET.products.map((p) => [p.id, p]));
  const turkey = productById.get("turkey_fillet");
  const bakedFish = productById.get("baked_fish");

  const computeTableForRegion = (reg: RegionInfo, shockPct: number, subUnavailable: boolean): number => {
    const shockMult = 1 + shockPct / 100;
    let sum = 0;
    for (const p of REGIONS_DATASET.products) {
      let effectiveProduct = p;
      if (subUnavailable && unavailableSet.has(p.id)) {
        if (p.id === "chicken") {
          effectiveProduct = !unavailableSet.has("turkey_fillet") && turkey
            ? turkey
            : !unavailableSet.has("baked_fish") && bakedFish
              ? bakedFish
              : p;
        }
      }
      const basePrice = calcItemPrice(effectiveProduct, reg, "city", false, null).regionalPrice;
      sum += Math.round(basePrice * shockMult);
    }
    return sum;
  };

  const baseFullTableCostRub = computeTableForRegion(region, 0, false);
  const stressedFullTableCostRub = computeTableForRegion(region, priceShockPct, true);
  const deltaPerFamilyRub = stressedFullTableCostRub - baseFullTableCostRub;

  const baseTopUpPerFamilyRub = Math.max(0, baseFullTableCostRub - nominalRub);
  const stressedTopUpPerFamilyRub = Math.max(0, stressedFullTableCostRub - nominalRub);

  const baseCostPerEqual = Math.max(nominalRub, baseFullTableCostRub);
  const stressedCostPerEqual = Math.max(nominalRub, stressedFullTableCostRub);

  const extraPerFamilyRub = Math.max(0, stressedCostPerEqual - baseCostPerEqual);
  const extraFundNeededForNFamiliesRub = extraPerFamilyRub * familiesCount;

  const baseEqualTablesOnBudget = Math.floor(fundBudgetRub / baseCostPerEqual);
  const stressedEqualTablesOnBudget = Math.floor(fundBudgetRub / stressedCostPerEqual);
  const familiesLostWithoutExtraBudget = Math.max(0, baseEqualTablesOnBudget - stressedEqualTablesOnBudget);

  let regionsNeedingTopUpBase = 0;
  let regionsNeedingTopUpStressed = 0;
  for (const reg of REGIONS_DATASET.regions) {
    if (computeTableForRegion(reg, 0, false) > nominalRub) regionsNeedingTopUpBase += 1;
    if (computeTableForRegion(reg, priceShockPct, true) > nominalRub) regionsNeedingTopUpStressed += 1;
  }

  let substitutionNote: string | null = null;
  if (unavailableSet.has("chicken")) {
    const baseChicken = calcItemPrice(productById.get("chicken")!, region, "city", false, null).regionalPrice;
    const subProd = !unavailableSet.has("turkey_fillet") && turkey ? turkey : bakedFish;
    if (subProd) {
      const subPrice = Math.round(
        calcItemPrice(subProd, region, "city", false, null).regionalPrice * (1 + priceShockPct / 100),
      );
      const diff = subPrice - baseChicken;
      const sign = diff >= 0 ? `+${diff.toLocaleString("ru-RU")}` : `${diff.toLocaleString("ru-RU")}`;
      substitutionNote = `Курица недоступна → замена на ${subProd.name.toLowerCase()} (${sign} ₽ к столу)`;
    }
  }

  return {
    regionId: region.id,
    regionName: region.name,
    familiesCount,
    fundBudgetRub,
    nominalRub,
    priceShockPct,
    unavailableIds,
    baseFullTableCostRub,
    stressedFullTableCostRub,
    deltaPerFamilyRub,
    baseTopUpPerFamilyRub,
    stressedTopUpPerFamilyRub,
    extraFundNeededForNFamiliesRub,
    baseEqualTablesOnBudget,
    stressedEqualTablesOnBudget,
    familiesLostWithoutExtraBudget,
    regionsNeedingTopUpBase,
    regionsNeedingTopUpStressed,
    substitutionNote,
  };
}
