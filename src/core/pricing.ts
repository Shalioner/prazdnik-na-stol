import regionsData from "../data/regions.json";
export {
  HOUSEHOLD_DAILY_NORMS,
  MR_231_0253_21_SOURCE,
  NUTRITION_TABLE_SOURCE,
  PRODUCT_NUTRITION_BY_ID,
  calculateBasketNutrition,
  type BasketNutritionSummary,
  type HouseholdDailyNorm,
  type HouseholdKey,
} from "./nutrition";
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
  { id: "prazdnik", title: "Праздник на стол", defaultBudget: 5000, household: "family_kids", desc: "Новогодний стол 5 000 ₽ со скидкой −5%" },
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

export function getRegionById(regionId: string): RegionInfo {
  return (
    REGIONS_DATASET.regions.find((r) => r.id === regionId) ??
    REGIONS_DATASET.regions[0]
  );
}

export function calcItemPrice(
  product: ProductItem,
  region: RegionInfo,
  settlement: SettlementType,
  x5CharityDiscount: boolean,
): { regionalPrice: number; discountedPrice: number; edlpPrice: number } {
  const settlementFactor = REGIONS_DATASET.settlementMultipliers[settlement].factor;
  const regionalPrice = Math.round(
    product.basePrice * region.priceIndex * settlementFactor,
  );
  const discountedPrice = x5CharityDiscount
    ? Math.round(regionalPrice * 0.95)
    : regionalPrice;
  const edlpPrice = Math.round(regionalPrice * EDLP_FACTOR);
  return { regionalPrice, discountedPrice, edlpPrice };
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
      "chicken",
      "turkey_fillet",
      "buckwheat",
      "potato",
      "milk",
      "cottage_cheese",
      "tangerines",
      "apples",
      "tea",
      "zephyr_nosugar",
      "cheese",
      "bread",
      "carrot",
      "eggs",
      "sunflower_oil",
      "sour_cream",
    ];
  }
  if (diet.household === "family_kids") {
    return [
      "chicken",
      "baked_fish",
      "potato",
      "tangerines",
      "apples",
      "juice",
      "eggs",
      "peas",
      "carrot",
      "sour_cream",
      "sausage",
      "sweets",
      "zephyr_nosugar",
      "milk",
      "cheese",
      "bread",
      "tea",
      "cottage_cheese",
      "sunflower_oil",
      "pickles",
    ];
  }
  return [
    "turkey_fillet",
    "chicken",
    "baked_fish",
    "potato",
    "eggs",
    "peas",
    "carrot",
    "sausage",
    "sour_cream",
    "tangerines",
    "apples",
    "cheese",
    "herring",
    "beetroot",
    "tea",
    "sweets",
    "zephyr_nosugar",
    "bread",
  ];
}

export function buildHolidayBasket(params: {
  regionId: string;
  settlement: SettlementType;
  budget: number;
  x5CharityDiscount: boolean;
  diet: DietProfile;
  excludedIds?: string[];
}): BasketResult {
  const region = getRegionById(params.regionId);
  const excluded = new Set(params.excludedIds ?? []);
  const eligible = filterProductsByDiet(REGIONS_DATASET.products, params.diet).filter(
    (p) => !excluded.has(p.id),
  );

  const priority = getPriorityOrder(params.diet);
  const sorted = [...eligible].sort((a, b) => {
    const ia = priority.indexOf(a.id);
    const ib = priority.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const selected: PricedProduct[] = [];
  let spentFinal = 0;
  let spentRaw = 0;
  let spentEdlp = 0;

  for (const item of sorted) {
    const { regionalPrice, discountedPrice, edlpPrice } = calcItemPrice(
      item,
      region,
      params.settlement,
      params.x5CharityDiscount,
    );
    if (spentFinal + discountedPrice <= params.budget) {
      selected.push({
        ...item,
        regionalPrice,
        discountedPrice,
        edlpPrice,
        qty: 1,
      });
      spentFinal += discountedPrice;
      spentRaw += regionalPrice;
      spentEdlp += edlpPrice;
    }
  }

  if (params.budget >= 4000 && params.diet.household === "family_kids") {
    const boostIds = ["tangerines", "chicken", "eggs", "milk", "juice"];
    for (const id of boostIds) {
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

  return {
    region,
    settlement: params.settlement,
    budget: params.budget,
    x5CharityDiscount: params.x5CharityDiscount,
    items: selected,
    totalRaw,
    totalFinal,
    totalEdlp,
    savedByDiscount: Math.max(0, totalRaw - totalFinal),
    savedByEdlpPct:
      totalRaw > 0 ? Math.round(((totalRaw - totalEdlp) / totalRaw) * 100) : 14,
    remaining: Math.max(0, params.budget - totalFinal),
    dishes,
    basketCount,
    singleBasketFinal,
    singleBasketRaw,
    singleBasketEdlp,
  };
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
    x5CharityDiscount: req.x5CharityDiscount ?? true,
    diet: derivedDiet,
    excludedIds: req.excludedIds,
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
