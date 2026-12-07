import { HOUSEHOLD_DAILY_NORMS, PRODUCT_NUTRITION_BY_ID, type HouseholdKey } from "./nutrition";
import type { PricedProduct } from "./types";

const ANIMAL_PROTEIN_SKU_IDS = new Set<string>([
  "chicken",
  "turkey_fillet",
  "baked_fish",
  "herring",
  "eggs",
  "cottage_cheese",
  "cheese",
  "milk",
  "sausage",
]);

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

export type MealOptionTag = "light" | "no_milk" | "with_milk" | "festive";

export interface MealOption {
  id: string;
  slot: MealSlot;
  title: string;
  shortLabel: string;
  portionNote: string;
  requiredIds: string[];
  optionalAnyOfIds?: string[];
  kcalPerPerson: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  tags?: MealOptionTag[];
}

export interface IngredientDepletion {
  id: string;
  name: string;
  availableGrams: number;
  dailyFamilyGrams: number;
  daysLeft: number;
}

export interface MealPlanResult {
  availableBySlot: Record<MealSlot, MealOption[]>;
  selectedBySlot: Record<MealSlot, MealOption | null>;
  perPersonDay: {
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    energySharePct: { protein: number; fat: number; carbs: number };
  };
  familyDailyKcal: number;
  estimatedDaysByMenu: number;
  estimatedProteinPortionDays: number;
  estimatedTotalServings: number;
  belowMrNormNote: string | null;
  limitingIngredients: IngredientDepletion[];
  limitingDay: number;
  limitingSummary: string | null;
}

const SKU_SHORT_NAMES: Record<string, string> = {
  chicken: "курица",
  turkey_fillet: "индейка",
  baked_fish: "рыба",
  herring: "сельдь",
  sausage: "колбаса",
  eggs: "яйца",
  milk: "молоко",
  cottage_cheese: "творог",
  sour_cream: "сметана",
  cheese: "сыр",
  butter: "сливочное масло",
  buckwheat: "гречка",
  potato: "картофель",
  bread: "хлеб",
  apples: "яблоки",
  tangerines: "мандарины",
  carrot: "морковь",
  beetroot: "свёкла",
  onion: "лук",
  peas: "горошек",
  pickles: "огурцы",
  sweets: "сладости",
  zephyr_nosugar: "зефир без сахара",
  juice: "сок",
  tea: "чай",
  sunflower_oil: "растит. масло",
  sparkling: "напиток",
};

interface MealSpec {
  id: string;
  slot: MealSlot;
  title: string;
  shortLabel: string;
  portionNote: string;
  requiredIds: string[];
  optionalAnyOfIds?: string[];
  ingredients: Array<readonly [productId: string, grams: number]>;
  tags?: MealOptionTag[];
  /** Used only when no primary dishes in this slot match the basket. */
  isFallbackOnly?: boolean;
}

const MEAL_SPECS: MealSpec[] = [
  // === BREAKFAST ===
  {
    id: "bf_buckwheat_milk",
    slot: "breakfast",
    title: "Гречка на молоке",
    shortLabel: "Гречка на молоке",
    portionNote: "80 г сухой гречки (~240 г каши) + 200 мл молока",
    requiredIds: ["buckwheat", "milk"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["buckwheat", 80],
      ["milk", 200],
    ],
    tags: ["with_milk"],
  },
  {
    id: "bf_eggs_bread",
    slot: "breakfast",
    title: "Яичница / 2 яйца с хлебом",
    shortLabel: "2 яйца + хлеб",
    portionNote: "2 яйца (108 г) + 2–3 ломтика хлеба (80 г)",
    requiredIds: ["eggs", "bread"],
    optionalAnyOfIds: ["sunflower_oil", "tea"],
    ingredients: [
      ["eggs", 108],
      ["bread", 80],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "bf_cottage_apple",
    slot: "breakfast",
    title: "Творог с яблоком",
    shortLabel: "Творог с яблоком",
    portionNote: "Творог 5% 150 г + яблоко 150 г",
    requiredIds: ["cottage_cheese", "apples"],
    optionalAnyOfIds: ["sour_cream", "tea"],
    ingredients: [
      ["cottage_cheese", 150],
      ["apples", 150],
    ],
    tags: ["light", "with_milk"],
  },
  {
    id: "bf_buckwheat_water",
    slot: "breakfast",
    title: "Гречка на воде (без молочки)",
    shortLabel: "Гречка на воде",
    portionNote: "85 г сухой гречки (~255 г рассыпчатой каши)",
    requiredIds: ["buckwheat"],
    optionalAnyOfIds: ["tea"],
    ingredients: [["buckwheat", 85]],
    tags: ["light", "no_milk"],
  },
  {
    id: "bf_cottage_sour",
    slot: "breakfast",
    title: "Творог со сметаной",
    shortLabel: "Творог со сметаной",
    portionNote: "Творог 5% 150 г + сметана 40 г",
    requiredIds: ["cottage_cheese", "sour_cream"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["cottage_cheese", 150],
      ["sour_cream", 40],
    ],
    tags: ["light", "with_milk"],
  },
  {
    id: "bf_cheese_bread",
    slot: "breakfast",
    title: "Бутерброд с сыром",
    shortLabel: "Хлеб + сыр",
    portionNote: "Хлеб 70 г + полутвёрдый сыр 40 г",
    requiredIds: ["cheese", "bread"],
    optionalAnyOfIds: ["apples", "tea"],
    ingredients: [
      ["bread", 70],
      ["cheese", 40],
    ],
    tags: ["light", "with_milk"],
  },
  {
    id: "bf_eggs_buckwheat",
    slot: "breakfast",
    title: "2 яйца и тёплая гречка",
    shortLabel: "2 яйца + гречка",
    portionNote: "2 яйца (108 г) + 65 г сухой гречки (~195 г каши)",
    requiredIds: ["eggs", "buckwheat"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["eggs", 108],
      ["buckwheat", 65],
    ],
    tags: ["no_milk"],
  },
  {
    id: "bf_sausage_bread",
    slot: "breakfast",
    title: "Бутерброд с варёной колбасой",
    shortLabel: "Хлеб + колбаса",
    portionNote: "Хлеб 70 г + колбаса «Докторская» 55 г",
    requiredIds: ["sausage", "bread"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["bread", 70],
      ["sausage", 55],
    ],
    tags: ["no_milk"],
  },
  {
    id: "bf_bread_apple",
    slot: "breakfast",
    title: "Лёгкий завтрак: тост и яблоко",
    shortLabel: "Хлеб + яблоко",
    portionNote: "Хлеб 70 г + яблоко 150 г",
    requiredIds: ["bread", "apples"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["bread", 70],
      ["apples", 150],
    ],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },
  {
    id: "bf_eggs_only",
    slot: "breakfast",
    title: "2 варёных яйца / омлет",
    shortLabel: "2 яйца",
    portionNote: "2 яйца категории С1 (108 г)",
    requiredIds: ["eggs"],
    ingredients: [["eggs", 108]],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },
  {
    id: "bf_cottage_only",
    slot: "breakfast",
    title: "Порция творога 5%",
    shortLabel: "Творог 5%",
    portionNote: "Творог 5% 170 г",
    requiredIds: ["cottage_cheese"],
    ingredients: [["cottage_cheese", 170]],
    tags: ["light", "with_milk"],
    isFallbackOnly: true,
  },
  {
    id: "bf_bread_only",
    slot: "breakfast",
    title: "Лёгкий завтрак: хлеб к чаю",
    shortLabel: "Хлеб к чаю",
    portionNote: "Хлеб 80 г",
    requiredIds: ["bread"],
    optionalAnyOfIds: ["tea"],
    ingredients: [["bread", 80]],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },

  // === LUNCH ===
  {
    id: "ln_chicken_buckwheat",
    slot: "lunch",
    title: "Курица с гречкой",
    shortLabel: "Курица с гречкой",
    portionNote: "120 г мяса курицы + 100 г сухой гречки (~300 г гарнира)",
    requiredIds: ["chicken", "buckwheat"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["chicken", 120],
      ["buckwheat", 100],
    ],
    tags: ["no_milk"],
  },
  {
    id: "ln_turkey_buckwheat",
    slot: "lunch",
    title: "Индейка с гречкой",
    shortLabel: "Индейка с гречкой",
    portionNote: "130 г филе индейки + 100 г сухой гречки (~300 г гарнира)",
    requiredIds: ["turkey_fillet", "buckwheat"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["turkey_fillet", 130],
      ["buckwheat", 100],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "ln_chicken_potato",
    slot: "lunch",
    title: "Запечённая курица с картофелем",
    shortLabel: "Курица с картофелем",
    portionNote: "120 г мяса курицы + 320 г картофеля",
    requiredIds: ["chicken", "potato"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["chicken", 120],
      ["potato", 320],
    ],
    tags: ["no_milk"],
  },
  {
    id: "ln_olivier_festive",
    slot: "lunch",
    title: "Праздничный «Оливье» с курицей",
    shortLabel: "Салат «Оливье»",
    portionNote: "Курица 90 г + картофель 180 г + 1 яйцо + морковь 60 г + горошек 70 г",
    requiredIds: ["chicken", "potato", "eggs", "carrot", "peas"],
    optionalAnyOfIds: ["pickles", "sour_cream"],
    ingredients: [
      ["chicken", 90],
      ["potato", 180],
      ["eggs", 54],
      ["carrot", 60],
      ["peas", 70],
    ],
    tags: ["festive"],
  },
  {
    id: "ln_fish_potato",
    slot: "lunch",
    title: "Горбуша с картофелем",
    shortLabel: "Рыба с картофелем",
    portionNote: "120 г филе горбуши + 320 г картофеля",
    requiredIds: ["baked_fish", "potato"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["baked_fish", 120],
      ["potato", 320],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "ln_fish_buckwheat",
    slot: "lunch",
    title: "Горбуша с гречкой",
    shortLabel: "Рыба с гречкой",
    portionNote: "120 г филе горбуши + 90 г сухой гречки (~270 г гарнира)",
    requiredIds: ["baked_fish", "buckwheat"],
    optionalAnyOfIds: ["carrot"],
    ingredients: [
      ["baked_fish", 120],
      ["buckwheat", 90],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "ln_turkey_potato",
    slot: "lunch",
    title: "Индейка с картофелем",
    shortLabel: "Индейка с картофелем",
    portionNote: "130 г филе индейки + 320 г картофеля",
    requiredIds: ["turkey_fillet", "potato"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["turkey_fillet", 130],
      ["potato", 320],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "ln_shuba_festive",
    slot: "lunch",
    title: "Сельдь под шубой",
    shortLabel: "Сельдь под шубой",
    portionNote: "Сельдь 90 г + картофель 180 г + свёкла 120 г + морковь 60 г",
    requiredIds: ["herring", "potato", "beetroot", "carrot"],
    optionalAnyOfIds: ["eggs", "onion"],
    ingredients: [
      ["herring", 90],
      ["potato", 180],
      ["beetroot", 120],
      ["carrot", 60],
    ],
    tags: ["festive", "no_milk"],
  },
  {
    id: "ln_chicken_bread",
    slot: "lunch",
    title: "Курица с хлебом",
    shortLabel: "Курица с хлебом",
    portionNote: "130 г мяса курицы + хлеб 80 г",
    requiredIds: ["chicken", "bread"],
    ingredients: [
      ["chicken", 130],
      ["bread", 80],
    ],
    tags: ["no_milk"],
    isFallbackOnly: true,
  },
  {
    id: "ln_potato_only",
    slot: "lunch",
    title: "Отварной картофель",
    shortLabel: "Картофель",
    portionNote: "320 г картофеля",
    requiredIds: ["potato"],
    ingredients: [["potato", 320]],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },

  // === DINNER ===
  {
    id: "dn_fish_potato",
    slot: "dinner",
    title: "Горбуша с отварным картофелем",
    shortLabel: "Рыба с картофелем",
    portionNote: "100 г филе рыбы + 300 г картофеля",
    requiredIds: ["baked_fish", "potato"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["baked_fish", 100],
      ["potato", 300],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "dn_turkey_potato",
    slot: "dinner",
    title: "Индейка с картофелем",
    shortLabel: "Индейка с картофелем",
    portionNote: "110 г филе индейки + 280 г картофеля",
    requiredIds: ["turkey_fillet", "potato"],
    optionalAnyOfIds: ["carrot"],
    ingredients: [
      ["turkey_fillet", 110],
      ["potato", 280],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "dn_fish_buckwheat",
    slot: "dinner",
    title: "Горбуша с гречкой",
    shortLabel: "Рыба с гречкой",
    portionNote: "110 г филе рыбы + 80 г сухой гречки (~240 г гарнира)",
    requiredIds: ["baked_fish", "buckwheat"],
    ingredients: [
      ["baked_fish", 110],
      ["buckwheat", 80],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "dn_cottage_apple",
    slot: "dinner",
    title: "Лёгкий ужин: творог и яблоко",
    shortLabel: "Творог с яблоком",
    portionNote: "Творог 5% 150 г + яблоко 150 г",
    requiredIds: ["cottage_cheese", "apples"],
    optionalAnyOfIds: ["sour_cream"],
    ingredients: [
      ["cottage_cheese", 150],
      ["apples", 150],
    ],
    tags: ["light", "with_milk"],
  },
  {
    id: "dn_herring_potato",
    slot: "dinner",
    title: "Сельдь с отварным картофелем",
    shortLabel: "Сельдь с картофелем",
    portionNote: "Филе сельди 95 г + картофель 260 г",
    requiredIds: ["herring", "potato"],
    optionalAnyOfIds: ["onion"],
    ingredients: [
      ["herring", 95],
      ["potato", 260],
    ],
    tags: ["no_milk"],
  },
  {
    id: "dn_chicken_potato_light",
    slot: "dinner",
    title: "Курица с картофелем (лёгкая порция)",
    shortLabel: "Курица с картофелем",
    portionNote: "100 г мяса курицы + 260 г картофеля",
    requiredIds: ["chicken", "potato"],
    optionalAnyOfIds: ["carrot", "onion"],
    ingredients: [
      ["chicken", 100],
      ["potato", 260],
    ],
    tags: ["no_milk"],
  },
  {
    id: "dn_chicken_buckwheat_light",
    slot: "dinner",
    title: "Курица с гречкой (лёгкая порция)",
    shortLabel: "Курица с гречкой",
    portionNote: "100 г мяса курицы + 75 г сухой гречки",
    requiredIds: ["chicken", "buckwheat"],
    ingredients: [
      ["chicken", 100],
      ["buckwheat", 75],
    ],
    tags: ["no_milk"],
  },
  {
    id: "dn_eggs_bread_light",
    slot: "dinner",
    title: "Лёгкий ужин: 2 яйца и хлеб",
    shortLabel: "Яйца + хлеб",
    portionNote: "2 яйца (108 г) + 2 ломтика хлеба (60 г)",
    requiredIds: ["eggs", "bread"],
    ingredients: [
      ["eggs", 108],
      ["bread", 60],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "dn_fish_only",
    slot: "dinner",
    title: "Запечённая горбуша",
    shortLabel: "Горбуша",
    portionNote: "140 г филе рыбы",
    requiredIds: ["baked_fish"],
    ingredients: [["baked_fish", 140]],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },
  {
    id: "dn_chicken_only",
    slot: "dinner",
    title: "Порция запечённой курицы",
    shortLabel: "Курица",
    portionNote: "130 г мяса курицы",
    requiredIds: ["chicken"],
    ingredients: [["chicken", 130]],
    tags: ["no_milk"],
    isFallbackOnly: true,
  },
  {
    id: "dn_cottage_only",
    slot: "dinner",
    title: "Лёгкий ужин: творог 5%",
    shortLabel: "Творог 5%",
    portionNote: "Творог 5% 160 г",
    requiredIds: ["cottage_cheese"],
    ingredients: [["cottage_cheese", 160]],
    tags: ["light", "with_milk"],
    isFallbackOnly: true,
  },
  {
    id: "dn_potato_only",
    slot: "dinner",
    title: "Лёгкий ужин: отварной картофель",
    shortLabel: "Картофель",
    portionNote: "260 г картофеля",
    requiredIds: ["potato"],
    ingredients: [["potato", 260]],
    tags: ["light", "no_milk"],
    isFallbackOnly: true,
  },

  // === SNACK ("К чаю") ===
  {
    id: "sn_bread_apple",
    slot: "snack",
    title: "Перекус: хлеб и яблоко",
    shortLabel: "Хлеб + яблоко",
    portionNote: "Хлеб 70 г + яблоко 150 г",
    requiredIds: ["bread", "apples"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["bread", 70],
      ["apples", 150],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "sn_tea_sweets",
    slot: "snack",
    title: "Чай с конфетами",
    shortLabel: "Чай + конфеты",
    portionNote: "Чай без сахара + сладости 65 г",
    requiredIds: ["tea", "sweets"],
    ingredients: [["sweets", 65]],
    tags: ["festive"],
  },
  {
    id: "sn_tea_zephyr",
    slot: "snack",
    title: "Чай с зефиром без сахара",
    shortLabel: "Чай + зефир",
    portionNote: "Чай + зефир без сахара 70 г",
    requiredIds: ["tea", "zephyr_nosugar"],
    ingredients: [["zephyr_nosugar", 70]],
    tags: ["light", "no_milk"],
  },
  {
    id: "sn_fruit_duo",
    slot: "snack",
    title: "Фруктовый перекус: яблоко и мандарины",
    shortLabel: "Яблоко + мандарины",
    portionNote: "Яблоко 150 г + мандарины 150 г",
    requiredIds: ["apples", "tangerines"],
    ingredients: [
      ["apples", 150],
      ["tangerines", 150],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "sn_cheese_bread",
    slot: "snack",
    title: "Бутерброд с сыром к чаю",
    shortLabel: "Бутерброд с сыром",
    portionNote: "Хлеб 60 г + сыр 35 г",
    requiredIds: ["cheese", "bread"],
    optionalAnyOfIds: ["tea"],
    ingredients: [
      ["bread", 60],
      ["cheese", 35],
    ],
    tags: ["with_milk"],
  },
  {
    id: "sn_juice_apple",
    slot: "snack",
    title: "Сок и свежее яблоко",
    shortLabel: "Сок + яблоко",
    portionNote: "Сок 200 мл + яблоко 130 г",
    requiredIds: ["juice", "apples"],
    ingredients: [
      ["juice", 200],
      ["apples", 130],
    ],
    tags: ["light", "no_milk"],
  },
  {
    id: "sn_bread_tea",
    slot: "snack",
    title: "Ломтики хлеба к чаю",
    shortLabel: "Хлеб к чаю",
    portionNote: "Хлеб 80 г",
    requiredIds: ["bread"],
    optionalAnyOfIds: ["tea"],
    ingredients: [["bread", 80]],
    tags: ["light", "no_milk"],
  },
];

const SNACK_NONE_SPEC: MealSpec = {
  id: "sn_none",
  slot: "snack",
  title: "Без перекуса",
  shortLabel: "Без перекуса",
  portionNote: "Только 3 основных приёма пищи",
  requiredIds: [],
  ingredients: [],
  tags: ["light", "no_milk"],
};

function compileMealOption(spec: MealSpec): MealOption {
  let kcal = 0;
  let protein = 0;
  let fat = 0;
  let carbs = 0;

  for (const [productId, grams] of spec.ingredients) {
    const nut = PRODUCT_NUTRITION_BY_ID[productId];
    if (!nut) continue;
    const factor = grams / 100;
    kcal += nut.kcalPer100g * factor;
    protein += nut.proteinPer100g * factor;
    fat += nut.fatPer100g * factor;
    carbs += nut.carbsPer100g * factor;
  }

  return {
    id: spec.id,
    slot: spec.slot,
    title: spec.title,
    shortLabel: spec.shortLabel,
    portionNote: spec.portionNote,
    requiredIds: [...spec.requiredIds],
    ...(spec.optionalAnyOfIds ? { optionalAnyOfIds: [...spec.optionalAnyOfIds] } : {}),
    kcalPerPerson: Math.round(kcal),
    proteinG: Math.round(protein * 10) / 10,
    fatG: Math.round(fat * 10) / 10,
    carbsG: Math.round(carbs * 10) / 10,
    ...(spec.tags ? { tags: [...spec.tags] } : {}),
  };
}

const SLOTS: readonly MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

/**
 * Подбирает реалистичные варианты завтрака, обеда, ужина и перекуса строго из продуктов
 * текущей корзины и рассчитывает наглядную дневную норму на 1 человека.
 */
export function buildMealPlanForBasket(
  items: Array<Pick<PricedProduct, "id" | "qty">>,
  household: HouseholdKey,
  totalBasketKcal: number,
  selectedIds?: Partial<Record<MealSlot, string>>,
  basketCount = 1,
): MealPlanResult {
  const presentIds = new Set(items.filter((item) => item.qty > 0).map((item) => item.id));

  const availableBySlot: Record<MealSlot, MealOption[]> = {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
  };

  if (presentIds.size > 0) {
    for (const slot of SLOTS) {
      const slotSpecs = MEAL_SPECS.filter(
        (spec) => spec.slot === slot && spec.requiredIds.every((req) => presentIds.has(req))
      );
      const primary = slotSpecs.filter((spec) => !spec.isFallbackOnly);
      const chosenSpecs = primary.length > 0 ? primary : slotSpecs;
      availableBySlot[slot] = chosenSpecs.map(compileMealOption);
    }
    availableBySlot.snack.push(compileMealOption(SNACK_NONE_SPEC));
  }

  const selectedBySlot: Record<MealSlot, MealOption | null> = {
    breakfast: null,
    lunch: null,
    dinner: null,
    snack: null,
  };

  for (const slot of SLOTS) {
    const options = availableBySlot[slot];
    if (options.length === 0) continue;
    const requestedId = selectedIds?.[slot];
    const matched = requestedId ? options.find((opt) => opt.id === requestedId) : undefined;
    selectedBySlot[slot] = matched ?? options[0];
  }

  const selectedList = SLOTS.map((slot) => selectedBySlot[slot]).filter(
    (opt): opt is MealOption => opt !== null
  );

  const kcal = Math.round(selectedList.reduce((sum, opt) => sum + opt.kcalPerPerson, 0));
  const proteinG = Math.round(selectedList.reduce((sum, opt) => sum + opt.proteinG, 0) * 10) / 10;
  const fatG = Math.round(selectedList.reduce((sum, opt) => sum + opt.fatG, 0) * 10) / 10;
  const carbsG = Math.round(selectedList.reduce((sum, opt) => sum + opt.carbsG, 0) * 10) / 10;

  const pKcal = proteinG * 4;
  const fKcal = fatG * 9;
  const cKcal = carbsG * 4;
  const macroKcal = pKcal + fKcal + cKcal;

  let energySharePct = { protein: 0, fat: 0, carbs: 0 };
  if (macroKcal > 0) {
    const proteinPct = Math.round((pKcal / macroKcal) * 100);
    const fatPct = Math.round((fKcal / macroKcal) * 100);
    const carbsPct = Math.max(0, 100 - proteinPct - fatPct);
    energySharePct = { protein: proteinPct, fat: fatPct, carbs: carbsPct };
  }

  const adultEquivalents = household === "family_kids" ? 2.6 : 2.0;
  const familyDailyKcal = kcal > 0 ? Math.round(kcal * adultEquivalents) : 0;
  const estimatedDaysByMenu =
    familyDailyKcal > 0 && totalBasketKcal > 0
      ? Math.round((totalBasketKcal / familyDailyKcal) * 10) / 10
      : 0;
  const nonZeroMealCount = selectedList.filter((opt) => opt.kcalPerPerson > 0).length;
  const estimatedTotalServings =
    estimatedDaysByMenu > 0 && nonZeroMealCount > 0
      ? Math.max(0, Math.round((totalBasketKcal / familyDailyKcal) * adultEquivalents * nonZeroMealCount))
      : 0;

  // Реальный лимит дней по белковым продуктам корзины (мясо/рыба/яйца/молочка), чтобы не завышать запас за счёт одних круп
  const safePacks = Math.max(1, Number.isFinite(basketCount) ? basketCount : 1);
  let basketAnimalProteinG = 0;
  for (const item of items) {
    if (item.qty <= 0 || !ANIMAL_PROTEIN_SKU_IDS.has(item.id)) continue;
    const nut = PRODUCT_NUTRITION_BY_ID[item.id];
    if (!nut) continue;
    basketAnimalProteinG += (nut.edibleGrams / 100) * nut.proteinPer100g * item.qty * safePacks;
  }
  const specById = new Map<string, MealSpec>(MEAL_SPECS.map((s) => [s.id, s]));
  let perPersonAnimalProteinG = 0;
  for (const opt of selectedList) {
    const spec = specById.get(opt.id);
    if (!spec) continue;
    for (const [prodId, grams] of spec.ingredients) {
      if (!ANIMAL_PROTEIN_SKU_IDS.has(prodId)) continue;
      const nut = PRODUCT_NUTRITION_BY_ID[prodId];
      if (!nut) continue;
      perPersonAnimalProteinG += (grams / 100) * nut.proteinPer100g;
    }
  }
  const familyDailyAnimalProteinG = perPersonAnimalProteinG * adultEquivalents;
  const estimatedProteinPortionDays =
    familyDailyAnimalProteinG > 0 && basketAnimalProteinG > 0
      ? Math.round((basketAnimalProteinG / familyDailyAnimalProteinG) * 10) / 10
      : estimatedDaysByMenu;

  const mrNormKcal = HOUSEHOLD_DAILY_NORMS[household].dailyKcal;
  const belowMrNormNote =
    familyDailyKcal > 0 && familyDailyKcal < mrNormKcal * 0.75
      ? `Выбранное меню (${familyDailyKcal.toLocaleString("ru-RU")} ккал/сут на семью) легче полной нормы МР 2.3.1.0253-21 (${mrNormKcal.toLocaleString("ru-RU")} ккал/сут без учёта доп. перекусов и масла), поэтому дней по меню выходит больше.`
      : null;

  // Потоварный расчёт исчерпания (per-SKU depletion): какой именно продукт из меню закончится первым
  const availableGramsById = new Map<string, number>();
  for (const item of items) {
    if (item.qty <= 0) continue;
    const nut = PRODUCT_NUTRITION_BY_ID[item.id];
    if (!nut || nut.edibleGrams <= 0) continue;
    availableGramsById.set(
      item.id,
      (availableGramsById.get(item.id) || 0) + nut.edibleGrams * item.qty * safePacks,
    );
  }
  const dailyGramsById = new Map<string, number>();
  for (const opt of selectedList) {
    const spec = specById.get(opt.id);
    if (!spec) continue;
    for (const [prodId, grams] of spec.ingredients) {
      if (grams <= 0) continue;
      dailyGramsById.set(prodId, (dailyGramsById.get(prodId) || 0) + grams * adultEquivalents);
    }
  }
  const depletionRows: IngredientDepletion[] = [];
  for (const [prodId, dailyFamilyGrams] of dailyGramsById.entries()) {
    const availableGrams = availableGramsById.get(prodId) || 0;
    if (availableGrams <= 0 || dailyFamilyGrams <= 0) continue;
    depletionRows.push({
      id: prodId,
      name: SKU_SHORT_NAMES[prodId] || prodId,
      availableGrams: Math.round(availableGrams),
      dailyFamilyGrams: Math.round(dailyFamilyGrams),
      daysLeft: Math.round((availableGrams / dailyFamilyGrams) * 10) / 10,
    });
  }
  depletionRows.sort((a, b) => a.daysLeft - b.daysLeft || a.id.localeCompare(b.id));
  const limitingIngredients = depletionRows.slice(0, 3);
  const limitingDay = limitingIngredients.length > 0 ? limitingIngredients[0].daysLeft : 0;
  let limitingSummary: string | null = null;
  if (limitingIngredients.length > 0) {
    const topTwo = limitingIngredients
      .slice(0, 2)
      .map((row) => `${row.name} (~${row.daysLeft.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0дн.)`)
      .join(", ");
    limitingSummary = `Первыми по этому меню закончатся: ${topTwo}; остальные позиции набора продержатся дольше.`;
  }

  return {
    availableBySlot,
    selectedBySlot,
    perPersonDay: {
      kcal,
      proteinG,
      fatG,
      carbsG,
      energySharePct,
    },
    familyDailyKcal,
    estimatedDaysByMenu,
    estimatedProteinPortionDays,
    estimatedTotalServings,
    belowMrNormNote,
    limitingIngredients,
    limitingDay,
    limitingSummary,
  };
}
