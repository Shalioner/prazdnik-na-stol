import type { DietProfile, PricedProduct, ProductNutrition } from "./types";

/**
 * Официальный первоисточник суточных норм энергии и макронутриентов:
 * Методические рекомендации МР 2.3.1.0253-21 «Нормы физиологических потребностей
 * в энергии и пищевых веществах для различных групп населения Российской Федерации»
 * (утв. Главным государственным санитарным врачом РФ / Роспотребнадзором 22.07.2021).
 *
 * Использованные разделы и таблицы документа:
 * - Таблица 9 «Макронутриенты (мужчины)»:
 *     • 30–44 года, 1-я группа ФА (КФА 1,4): 2300 ккал, белки 81 г, жиры 77 г, углеводы 322 г.
 *     • 65–74 года (желаемая ФА, КФА 1,7):   2400 ккал, белки 84 г, жиры 80 г, углеводы 336 г.
 * - Таблица 14 «Макронутриенты (женщины)»:
 *     • 30–44 года, 1-я группа ФА (КФА 1,4): 1800 ккал, белки 63 г, жиры 60 г, углеводы 252 г.
 *     • 65–74 года (желаемая ФА, КФА 1,7):   1900 ккал, белки 67 г, жиры 63 г, углеводы 266 г.
 * - Таблица 21 «Нормы физиологических потребностей в энергии и пищевых веществах для детей»:
 *     • 7–10 лет:                             2100 ккал, белки 63 г, жиры 70 г, углеводы 305 г.
 * - Приложение № 3 «Энергетическая ценность пищевых веществ»:
 *     • Белки — 4,0 ккал/г, жиры — 9,0 ккал/г, углеводы — 4,0 ккал/г.
 */
export const MR_231_0253_21_SOURCE = {
  code: "МР 2.3.1.0253-21",
  title:
    "Нормы физиологических потребностей в энергии и пищевых веществах для различных групп населения Российской Федерации",
  approvedBy: "Роспотребнадзор",
  approvedDate: "22.07.2021",
  url: "https://docs.cntd.ru/document/727392660",
  tables: "Таблицы 9, 14, 21 и Приложение № 3",
  kcalPerGram: {
    protein: 4.0,
    fat: 9.0,
    carbs: 4.0,
  },
} as const;

/**
 * Первоисточник химического состава и калорийности продуктов (на 100 г съедобной части):
 * Скурихин И.М., Тутельян В.А. «Таблицы химического состава и калорийности
 * российских продуктов питания: Справочник». — М.: ДеЛи принт, 2008.
 */
export const NUTRITION_TABLE_SOURCE = {
  shortTitle: "Таблицы химического состава российских продуктов (И.М. Скурихин, В.А. Тутельян, 2008)",
  note: "Расчёт ведётся по съедобной части (с вычетом костей, кожуры, скорлупы и заливочной жидкости). Позиции без отдельной строки в таблицах 2008 г. помечены как оценочные.",
} as const;

export type HouseholdKey = DietProfile["household"];

export interface HouseholdDailyNorm {
  household: HouseholdKey;
  label: string;
  compositionLabel: string;
  peopleCount: number;
  dailyKcal: number;
  dailyProteinG: number;
  dailyFatG: number;
  dailyCarbsG: number;
  sourceTables: string;
}

export const HOUSEHOLD_DAILY_NORMS: Record<HouseholdKey, HouseholdDailyNorm> = {
  // 1 мужчина 30–44 (КФА 1.4: 2300/81/77/322) + 1 женщина 30–44 (КФА 1.4: 1800/63/60/252) + 1 ребёнок 7–10 лет (2100/63/70/305)
  family_kids: {
    household: "family_kids",
    label: "Семья с детьми",
    compositionLabel: "2 взрослых (30–44, КФА 1,4) + ребёнок (7–10 лет)",
    peopleCount: 3,
    dailyKcal: 2300 + 1800 + 2100, // 6200
    dailyProteinG: 81 + 63 + 63, // 207
    dailyFatG: 77 + 60 + 70, // 207
    dailyCarbsG: 322 + 252 + 305, // 879
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14, 21",
  },
  // 1 мужчина 65–74 (КФА 1.7: 2400/84/80/336) + 1 женщина 65–74 (КФА 1.7: 1900/67/63/266)
  elderly: {
    household: "elderly",
    label: "Пожилая пара",
    compositionLabel: "мужчина и женщина 65–74 лет (КФА 1,7)",
    peopleCount: 2,
    dailyKcal: 2400 + 1900, // 4300
    dailyProteinG: 84 + 67, // 151
    dailyFatG: 80 + 63, // 143
    dailyCarbsG: 336 + 266, // 602
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14",
  },
  // 1 мужчина 30–44 (КФА 1.4: 2300/81/77/322) + 1 женщина 30–44 (КФА 1.4: 1800/63/60/252)
  couple: {
    household: "couple",
    label: "1–2 взрослых",
    compositionLabel: "мужчина и женщина 30–44 лет (КФА 1,4)",
    peopleCount: 2,
    dailyKcal: 2300 + 1800, // 4100
    dailyProteinG: 81 + 63, // 144
    dailyFatG: 77 + 60, // 137
    dailyCarbsG: 322 + 252, // 574
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14",
  },
};

export const PRODUCT_NUTRITION_BY_ID: Record<string, ProductNutrition> = {
  chicken: {
    edibleGrams: 1040, // 1.6 кг тушка, ~65% съедобная часть без костей (МР / Скурихин)
    kcalPer100g: 190,
    proteinPer100g: 16.0,
    fatPer100g: 14.0,
    carbsPer100g: 0.0,
    sourceItem: "Куры 1 категории (потрошёные)",
  },
  turkey_fillet: {
    edibleGrams: 1000,
    kcalPer100g: 114,
    proteinPer100g: 21.6,
    fatPer100g: 3.0,
    carbsPer100g: 0.0,
    sourceItem: "Индейка (филе без кожи)",
  },
  potato: {
    edibleGrams: 1600, // 2 кг, ~20% отходы очистки
    kcalPer100g: 77,
    proteinPer100g: 2.0,
    fatPer100g: 0.4,
    carbsPer100g: 16.3,
    sourceItem: "Картофель свежий",
  },
  carrot: {
    edibleGrams: 800, // 1 кг, ~20% очистка
    kcalPer100g: 35,
    proteinPer100g: 1.3,
    fatPer100g: 0.1,
    carbsPer100g: 6.9,
    sourceItem: "Морковь красная свежая",
  },
  beetroot: {
    edibleGrams: 800, // 1 кг, ~20% очистка
    kcalPer100g: 42,
    proteinPer100g: 1.5,
    fatPer100g: 0.1,
    carbsPer100g: 8.8,
    sourceItem: "Свёкла столовая свежая",
  },
  onion: {
    edibleGrams: 840, // 1 кг, ~16% шелуха
    kcalPer100g: 41,
    proteinPer100g: 1.4,
    fatPer100g: 0.2,
    carbsPer100g: 8.2,
    sourceItem: "Лук репчатый свежий",
  },
  tangerines: {
    edibleGrams: 1125, // 1.5 кг, ~25% кожура
    kcalPer100g: 38,
    proteinPer100g: 0.8,
    fatPer100g: 0.2,
    carbsPer100g: 7.5,
    sourceItem: "Мандарины свежие",
  },
  apples: {
    edibleGrams: 1320, // 1.5 кг, ~12% сердцевина
    kcalPer100g: 47,
    proteinPer100g: 0.4,
    fatPer100g: 0.4,
    carbsPer100g: 9.8,
    sourceItem: "Яблоки свежие",
  },
  eggs: {
    edibleGrams: 550, // 10 шт. С1 без скорлупы (~55 г каждое)
    kcalPer100g: 157,
    proteinPer100g: 12.7,
    fatPer100g: 11.5,
    carbsPer100g: 0.7,
    sourceItem: "Яйцо куриное",
  },
  milk: {
    edibleGrams: 1030, // 1 л ≈ 1030 г
    kcalPer100g: 54,
    proteinPer100g: 2.9,
    fatPer100g: 2.5,
    carbsPer100g: 4.8,
    sourceItem: "Молоко пастеризованное 2,5%",
  },
  cottage_cheese: {
    edibleGrams: 400,
    kcalPer100g: 121,
    proteinPer100g: 16.0,
    fatPer100g: 5.0,
    carbsPer100g: 3.0,
    sourceItem: "Творог 5%",
  },
  cheese: {
    edibleGrams: 300,
    kcalPer100g: 364,
    proteinPer100g: 23.2,
    fatPer100g: 29.5,
    carbsPer100g: 0.0,
    sourceItem: "Сыр «Российский»",
  },
  sour_cream: {
    edibleGrams: 300,
    kcalPer100g: 162,
    proteinPer100g: 2.6,
    fatPer100g: 15.0,
    carbsPer100g: 3.6,
    sourceItem: "Сметана 15%",
  },
  peas: {
    edibleGrams: 260, // банка 400 г, ~65% основной продукт без заливки
    kcalPer100g: 40,
    proteinPer100g: 3.1,
    fatPer100g: 0.2,
    carbsPer100g: 6.5,
    sourceItem: "Горошек зелёный консервированный (без заливки)",
  },
  pickles: {
    edibleGrams: 325, // 500 г, ~65% без рассола
    kcalPer100g: 13,
    proteinPer100g: 0.8,
    fatPer100g: 0.1,
    carbsPer100g: 1.7,
    sourceItem: "Огурцы солёные",
  },
  sausage: {
    edibleGrams: 400,
    kcalPer100g: 257,
    proteinPer100g: 12.8,
    fatPer100g: 22.2,
    carbsPer100g: 1.5,
    sourceItem: "Колбаса варёная «Докторская»",
  },
  herring: {
    edibleGrams: 400,
    kcalPer100g: 248,
    proteinPer100g: 17.7,
    fatPer100g: 19.5,
    carbsPer100g: 0.0,
    sourceItem: "Сельдь атлантическая жирная (филе)",
  },
  buckwheat: {
    edibleGrams: 900,
    kcalPer100g: 308,
    proteinPer100g: 12.6,
    fatPer100g: 3.3,
    carbsPer100g: 57.1,
    sourceItem: "Крупа гречневая (ядрица)",
  },
  sunflower_oil: {
    edibleGrams: 920, // 1 л рафинированного масла ≈ 920 г
    kcalPer100g: 899,
    proteinPer100g: 0.0,
    fatPer100g: 99.9,
    carbsPer100g: 0.0,
    sourceItem: "Масло подсолнечное рафинированное",
  },
  tea: {
    // Сухой чай заваривается; готовый напиток без сахара не даёт существенной энергии
    edibleGrams: 0,
    kcalPer100g: 0,
    proteinPer100g: 0,
    fatPer100g: 0,
    carbsPer100g: 0,
    sourceItem: "Чай чёрный (настой без сахара, 0 ккал в рационе)",
  },
  sweets: {
    edibleGrams: 500,
    kcalPer100g: 450,
    proteinPer100g: 4.5,
    fatPer100g: 16.0,
    carbsPer100g: 72.0,
    sourceItem: "Конфеты шоколадные ассорти (среднее по диапазону 399–491 ккал)",
    estimated: true,
  },
  zephyr_nosugar: {
    // В таблицах Скурихина 2008 есть классический зефир (326 ккал, У 79.8 г), но нет диетического без сахара;
    // значение отмечено как оценочное для пастилы/зефира без добавления сахара.
    edibleGrams: 250,
    kcalPer100g: 230,
    proteinPer100g: 0.8,
    fatPer100g: 0.1,
    carbsPer100g: 56.0,
    sourceItem: "Пастила/зефир без добавления сахара (оценка относительно зефира 326 ккал)",
    estimated: true,
  },
  juice: {
    edibleGrams: 2000, // 2 л
    kcalPer100g: 46,
    proteinPer100g: 0.4,
    fatPer100g: 0.1,
    carbsPer100g: 11.0,
    sourceItem: "Сок яблочный",
  },
  bread: {
    edibleGrams: 800, // 2 буханки по ~400 г
    kcalPer100g: 214,
    proteinPer100g: 6.6,
    fatPer100g: 1.2,
    carbsPer100g: 40.7,
    sourceItem: "Хлеб ржано-пшеничный столовый",
  },
  baked_fish: {
    edibleGrams: 656, // 800 г стейки, ~82% съедобная часть без костей
    kcalPer100g: 140,
    proteinPer100g: 20.5,
    fatPer100g: 6.5,
    carbsPer100g: 0.0,
    sourceItem: "Горбуша (сырая, съедобная часть)",
  },
};

/**
 * Реалистичный дневной расход растительного масла на 1 человека (~1 ст. ложка)
 * по ориентирам Роспотребнадзора «Здоровое питание» / МР 2.3.1.0253-21,
 * чтобы бутылка 1 л (920 г = 8 271 ккал) не искажала 4–5-дневный рацион корзины.
 */
export const PANTRY_OIL_DAILY_G_PER_PERSON = 15;

export interface BasketNutritionSummary {
  householdNorm: HouseholdDailyNorm;
  /** Масса съедобной части 1 набора, учтённая в рационе (кг) */
  edibleWeightKg: number;
  /** Энергия 1 набора (ккал) */
  totalKcal: number;
  /** Белки 1 набора (г) */
  totalProteinG: number;
  /** Жиры 1 набора (г) */
  totalFatG: number;
  /** Углеводы 1 набора (г) */
  totalCarbsG: number;
  /** Сколько граммов подсолнечного масла учтено в рацион периода */
  oilConsumedGrams: number;
  /** Полная масса масла в корзине (г), например 920 г для бутылки 1 л */
  oilTotalGrams: number;
  /** Неиспользованный за этот период остаток бутылки масла (г) */
  oilReserveGrams: number;
  /** На сколько дополнительных дней хватит остатка бутылки масла */
  oilReserveDays: number;
  /** Пояснение по долгосрочному запасу масла (если остаётся запас) */
  pantryReserveNote: string | null;
  /** На сколько дней хватит 1 набора по калорийности (округл. до 0.1) */
  daysByEnergy: number;
  /** На сколько дней хватит 1 набора по белку (округл. до 0.1) */
  daysByProtein: number;
  /** На сколько дней хватит всего сертификата с учётом basketCount */
  totalCertificateDaysByEnergy: number;
  /** Доли калорийности (Б/Ж/У, %) по Приложению № 3 МР 2.3.1.0253-21 */
  energySharePct: {
    protein: number;
    fat: number;
    carbs: number;
  };
  /** Покрытие суточной нормы домохозяйства 1 набором (%) */
  dailyCoveragePct: {
    energy: number;
    protein: number;
    fat: number;
    carbs: number;
  };
  /** Спокойная информационная сводка по составу без нравоучений */
  balanceLabel: string;
  /** Есть ли в корзине позиции с оценочной пищевой ценностью */
  hasEstimatedItems: boolean;
  /** ID товаров, для которых не найдены данные КБЖУ */
  missingNutritionIds: string[];
  source: typeof MR_231_0253_21_SOURCE;
  tableSource: typeof NUTRITION_TABLE_SOURCE;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function calculateBasketNutrition(
  items: Pick<PricedProduct, "id" | "qty" | "nutrition">[],
  household: HouseholdKey,
  basketCount = 1,
): BasketNutritionSummary {
  const norm = HOUSEHOLD_DAILY_NORMS[household] ?? HOUSEHOLD_DAILY_NORMS.family_kids;
  const safeCount = Number.isFinite(basketCount) && basketCount > 0 ? Math.floor(basketCount) : 1;

  let coreEdibleGrams = 0;
  let coreKcal = 0;
  let coreProteinG = 0;
  let coreFatG = 0;
  let coreCarbsG = 0;
  let oilTotalGrams = 0;
  let oilNut: ProductNutrition | null = null;
  let hasEstimatedItems = false;
  const missingNutritionIds: string[] = [];

  for (const item of items) {
    const qty = Number(item.qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const nut = item.nutrition ?? PRODUCT_NUTRITION_BY_ID[item.id];
    if (!nut) {
      missingNutritionIds.push(item.id);
      continue;
    }
    if (nut.estimated) hasEstimatedItems = true;

    const grams = Math.max(0, nut.edibleGrams) * qty;
    if (item.id === "sunflower_oil") {
      oilTotalGrams += grams;
      oilNut = nut;
      continue;
    }

    const factor = grams / 100;
    coreEdibleGrams += grams;
    coreKcal += Math.max(0, nut.kcalPer100g) * factor;
    coreProteinG += Math.max(0, nut.proteinPer100g) * factor;
    coreFatG += Math.max(0, nut.fatPer100g) * factor;
    coreCarbsG += Math.max(0, nut.carbsPer100g) * factor;
  }

  let oilConsumedGrams = 0;
  let oilReserveGrams = 0;
  let oilReserveDays = 0;
  let totalEdibleGrams = coreEdibleGrams;
  let totalKcal = coreKcal;
  let totalProteinG = coreProteinG;
  let totalFatG = coreFatG;
  let totalCarbsG = coreCarbsG;

  if (oilTotalGrams > 0 && oilNut) {
    const dailyOilForHousehold = Math.max(
      PANTRY_OIL_DAILY_G_PER_PERSON,
      norm.peopleCount * PANTRY_OIL_DAILY_G_PER_PERSON,
    );
    if (coreKcal > 0) {
      const coreDays = Math.max(1, coreKcal / Math.max(1, norm.dailyKcal));
      oilConsumedGrams = Math.min(Math.round(oilTotalGrams), Math.round(dailyOilForHousehold * coreDays));
      oilReserveGrams = Math.max(0, Math.round(oilTotalGrams) - oilConsumedGrams);
      oilReserveDays = oilReserveGrams > 0 ? Math.max(1, Math.round(oilReserveGrams / dailyOilForHousehold)) : 0;
    } else {
      oilConsumedGrams = Math.round(oilTotalGrams);
    }

    const oilFactor = oilConsumedGrams / 100;
    totalEdibleGrams += oilConsumedGrams;
    totalKcal += Math.max(0, oilNut.kcalPer100g) * oilFactor;
    totalProteinG += Math.max(0, oilNut.proteinPer100g) * oilFactor;
    totalFatG += Math.max(0, oilNut.fatPer100g) * oilFactor;
    totalCarbsG += Math.max(0, oilNut.carbsPer100g) * oilFactor;
  }

  const roundedKcal = Math.round(totalKcal);
  const roundedProtein = Math.round(totalProteinG);
  const roundedFat = Math.round(totalFatG);
  const roundedCarbs = Math.round(totalCarbsG);

  const daysByEnergy = norm.dailyKcal > 0 && totalKcal > 0 ? round1(totalKcal / norm.dailyKcal) : 0;
  const daysByProtein = norm.dailyProteinG > 0 && totalProteinG > 0 ? round1(totalProteinG / norm.dailyProteinG) : 0;
  const totalCertificateDaysByEnergy = round1(daysByEnergy * safeCount);

  const macroKcal =
    totalProteinG * MR_231_0253_21_SOURCE.kcalPerGram.protein +
    totalFatG * MR_231_0253_21_SOURCE.kcalPerGram.fat +
    totalCarbsG * MR_231_0253_21_SOURCE.kcalPerGram.carbs;

  const energySharePct =
    macroKcal > 0
      ? {
          protein: Math.round(((totalProteinG * 4) / macroKcal) * 100),
          fat: Math.round(((totalFatG * 9) / macroKcal) * 100),
          carbs: Math.round(((totalCarbsG * 4) / macroKcal) * 100),
        }
      : { protein: 0, fat: 0, carbs: 0 };

  const dailyCoveragePct = {
    energy: norm.dailyKcal > 0 ? Math.round((totalKcal / norm.dailyKcal) * 100) : 0,
    protein: norm.dailyProteinG > 0 ? Math.round((totalProteinG / norm.dailyProteinG) * 100) : 0,
    fat: norm.dailyFatG > 0 ? Math.round((totalFatG / norm.dailyFatG) * 100) : 0,
    carbs: norm.dailyCarbsG > 0 ? Math.round((totalCarbsG / norm.dailyCarbsG) * 100) : 0,
  };

  let balanceLabel = "Корзина пуста — выберите номинал или снимите часть ограничений";
  if (roundedKcal > 0) {
    if (energySharePct.protein >= 12 && energySharePct.fat <= 38) {
      balanceLabel = "Сбалансированный набор с полноценным белком и свежими продуктами (ориентир МР 2.3.1.0253-21)";
    } else if (energySharePct.fat > 38) {
      balanceLabel = "Сытный праздничный набор — при желании можно добавить крупы, овощи или фрукты";
    } else {
      balanceLabel = "Базовый набор — для большей сытности можно добавить птицу, рыбу, яйца или творог";
    }
  }

  const pantryReserveNote =
    oilReserveGrams > 0
      ? `Масло подсолнечное (запас в бутылке ${Math.round(oilTotalGrams)} г): в расчёт на ${daysByEnergy.toFixed(1).replace(".", ",")} дн. учтено ~${oilConsumedGrams} г (~1 ст. л./чел/сут), остатка ~${oilReserveGrams} г хватит ещё примерно на ~${oilReserveDays} дн.`
      : null;

  return {
    householdNorm: norm,
    edibleWeightKg: round1(totalEdibleGrams / 1000),
    totalKcal: roundedKcal,
    totalProteinG: roundedProtein,
    totalFatG: roundedFat,
    totalCarbsG: roundedCarbs,
    oilConsumedGrams,
    oilTotalGrams: Math.round(oilTotalGrams),
    oilReserveGrams,
    oilReserveDays,
    pantryReserveNote,
    daysByEnergy,
    daysByProtein,
    totalCertificateDaysByEnergy,
    energySharePct,
    dailyCoveragePct,
    balanceLabel,
    hasEstimatedItems,
    missingNutritionIds,
    source: MR_231_0253_21_SOURCE,
    tableSource: NUTRITION_TABLE_SOURCE,
  };
}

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

export interface BaselineComparisonResult {
  budgetRub: number;
  balancedProteinG: number;
  baselineProteinG: number;
  balancedAnimalProteinG: number;
  baselineAnimalProteinG: number;
  balancedAnimalProteinSharePct: number;
  baselineTotalProteinG: number;
  deltaProteinG: number;
  deltaProteinPct: number;
  balancedDaysByProtein: number;
  baselineDaysByProtein: number;
  balancedProteinSharePct: number;
  baselineProteinSharePct: number;
  balancedProduceAndDairyCount: number;
  baselineProduceAndDairyCount: number;
  summaryText: string;
}

/**
 * Честное сравнение собранной сбалансированной корзины с типовой «углеводно-сладкой» закупкой
 * на ту же сумму (хлеб, крупа, картофель, сладости, подсолнечное масло), в которой
 * много растительного белка и калорий, но 0 г полноценного животного белка по МР 2.3.1.0253-21 («скрытый голод»).
 */
export function compareAgainstCarbHeavyBaseline(
  balancedItems: Array<Pick<PricedProduct, "id" | "qty" | "department" | "tags">>,
  household: HouseholdKey,
  budgetRub: number,
  regionPrices?: Record<string, number>,
): BaselineComparisonResult {
  const safeBudget = Math.max(100, Math.round(Number.isFinite(budgetRub) ? budgetRub : 5000));
  const balanced = calculateBasketNutrition(balancedItems, household, 1);

  let rawAnimalProteinG = 0;
  for (const item of balancedItems) {
    const qty = Math.max(0, Number(item.qty ?? 1));
    if (qty <= 0 || !ANIMAL_PROTEIN_IDS.has(item.id)) continue;
    const nut = PRODUCT_NUTRITION_BY_ID[item.id];
    if (!nut) continue;
    rawAnimalProteinG += (nut.edibleGrams / 100) * nut.proteinPer100g * qty;
  }
  const balancedAnimalProteinG = Math.round(rawAnimalProteinG);
  const balancedAnimalProteinSharePct =
    balanced.totalProteinG > 0
      ? Math.min(100, Math.round((balancedAnimalProteinG / balanced.totalProteinG) * 100))
      : 0;

  // Типовой дешёвый «сытный» набор: 30% хлеб, 25% крупа, 20% картофель, 15% сладости, 10% масло
  const baselineMix: Array<{ id: string; share: number; fallbackPrice: number }> = [
    { id: "bread", share: 0.30, fallbackPrice: 118 },
    { id: "buckwheat", share: 0.25, fallbackPrice: 83 },
    { id: "potato", share: 0.20, fallbackPrice: 101 },
    { id: "sweets", share: 0.15, fallbackPrice: 277 },
    { id: "sunflower_oil", share: 0.10, fallbackPrice: 160 },
  ];

  const baselineItems = baselineMix.map((entry) => {
    const unitPrice = Math.max(30, regionPrices?.[entry.id] ?? entry.fallbackPrice);
    const qty = Math.max(1, Math.round((safeBudget * entry.share) / unitPrice));
    return { id: entry.id, qty };
  });

  // Масштабируем макронутриенты базового набора пропорционально фактическому бюджету без скрытых штрафов
  const baselineRaw = calculateBasketNutrition(baselineItems, household, 1);
  const actualBaselineCost = baselineItems.reduce((sum, it, idx) => {
    const unitPrice = Math.max(30, regionPrices?.[it.id] ?? baselineMix[idx].fallbackPrice);
    return sum + unitPrice * it.qty;
  }, 0);
  const costRatio = actualBaselineCost > 0 ? safeBudget / actualBaselineCost : 1;

  const baselineTotalProteinG = Math.round(baselineRaw.totalProteinG * costRatio);
  const baselineProteinG = baselineTotalProteinG;
  const baselineAnimalProteinG = 0;
  const baselineDaysByProtein =
    balanced.householdNorm.dailyProteinG > 0
      ? round1(baselineTotalProteinG / balanced.householdNorm.dailyProteinG)
      : 0;
  const baselineProteinSharePct = baselineRaw.energySharePct.protein;

  const deltaProteinG = balancedAnimalProteinG - baselineAnimalProteinG;
  const deltaProteinPct =
    balanced.energySharePct.protein - baselineProteinSharePct;

  const produceDepts = new Set(["Овощи и фрукты", "Молочка и яйца"]);
  const balancedProduceAndDairyCount = balancedItems.filter(
    (it) => produceDepts.has(it.department) && (it.qty ?? 1) > 0,
  ).length;
  const baselineProduceAndDairyCount = 1; // только картофель

  const summaryText =
    `На те же ${safeBudget.toLocaleString("ru-RU")} ₽ сбалансированный набор даёт ${balancedAnimalProteinG} г полноценного животного белка (${balancedAnimalProteinSharePct}% белка при норме МР 2.3.1.0253-21 ≥50%) и ${balanced.energySharePct.protein}% ккал из белка (${balancedProduceAndDairyCount} поз. свежих овощей, фруктов и молочки) против 0 г животного белка и ${baselineProteinSharePct}% ккал в закупке «хлеб + крупа + сладкое» (где все ${baselineTotalProteinG} г — только растительный белок).`;

  return {
    budgetRub: safeBudget,
    balancedProteinG: balanced.totalProteinG,
    baselineProteinG,
    balancedAnimalProteinG,
    baselineAnimalProteinG,
    balancedAnimalProteinSharePct,
    baselineTotalProteinG,
    deltaProteinG,
    deltaProteinPct,
    balancedDaysByProtein: balanced.daysByProtein,
    baselineDaysByProtein,
    balancedProteinSharePct: balanced.energySharePct.protein,
    baselineProteinSharePct,
    balancedProduceAndDairyCount,
    baselineProduceAndDairyCount,
    summaryText,
  };
}
