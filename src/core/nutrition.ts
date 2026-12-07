import regionsData from "../data/regions.json";
import type { DietProfile, PricedProduct, ProductNutrition, RegionsDataset } from "./types";

const DATASET = regionsData as RegionsDataset;

export type MicronutrientKey = "calcium" | "iron" | "vitaminC" | "vitaminA" | "fiber";

export const MICRONUTRIENT_LABELS: Record<MicronutrientKey, string> = {
  calcium: "Кальций",
  iron: "Железо",
  vitaminC: "Витамин C",
  vitaminA: "Витамин A",
  fiber: "Клетчатка",
};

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
  dailyCalciumMg: number;
  dailyIronMg: number;
  dailyVitaminCMg: number;
  dailyVitaminAMcg: number;
  dailyFiberG: number;
  sourceTables: string;
}

export const HOUSEHOLD_DAILY_NORMS: Record<HouseholdKey, HouseholdDailyNorm> = {
  // 1 мужчина 30–44 (КФА 1.4: 2300/81/77/322) + 1 женщина 30–44 (КФА 1.4: 1800/63/60/252) + 1 ребёнок 7–10 лет (2100/63/70/305)
  // Микронутриенты по МР 2.3.1.0253-21 (раздел 4.2, табл. 9, 14, 21): Ca 1000+1000+1100, Fe 10+18+12, VitC 100+100+60, VitA 900+800+700, Fiber 22+22+16
  family_kids: {
    household: "family_kids",
    label: "Семья с детьми",
    compositionLabel: "2 взрослых (30–44, КФА 1,4) + ребёнок (7–10 лет)",
    peopleCount: 3,
    dailyKcal: 2300 + 1800 + 2100, // 6200
    dailyProteinG: 81 + 63 + 63, // 207
    dailyFatG: 77 + 60 + 70, // 207
    dailyCarbsG: 322 + 252 + 305, // 879
    dailyCalciumMg: 3100,
    dailyIronMg: 40,
    dailyVitaminCMg: 260,
    dailyVitaminAMcg: 2400,
    dailyFiberG: 60,
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14, 21 и разд. 4.2",
  },
  // 1 мужчина 65–74 (КФА 1.7: 2400/84/80/336) + 1 женщина 65–74 (КФА 1.7: 1900/67/63/266)
  // Микронутриенты по МР 2.3.1.0253-21 (65+): Ca 1200+1200, Fe 10+10, VitC 100+100, VitA 900+800, Fiber 20+20
  elderly: {
    household: "elderly",
    label: "Пожилая пара",
    compositionLabel: "мужчина и женщина 65–74 лет (КФА 1,7)",
    peopleCount: 2,
    dailyKcal: 2400 + 1900, // 4300
    dailyProteinG: 84 + 67, // 151
    dailyFatG: 80 + 63, // 143
    dailyCarbsG: 336 + 266, // 602
    dailyCalciumMg: 2400,
    dailyIronMg: 20,
    dailyVitaminCMg: 200,
    dailyVitaminAMcg: 1700,
    dailyFiberG: 40,
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14 и разд. 4.2",
  },
  // 1 мужчина 30–44 (КФА 1.4: 2300/81/77/322) + 1 женщина 30–44 (КФА 1.4: 1800/63/60/252)
  // Микронутриенты по МР 2.3.1.0253-21: Ca 1000+1000, Fe 10+18, VitC 100+100, VitA 900+800, Fiber 22+23
  couple: {
    household: "couple",
    label: "1–2 взрослых",
    compositionLabel: "мужчина и женщина 30–44 лет (КФА 1,4)",
    peopleCount: 2,
    dailyKcal: 2300 + 1800, // 4100
    dailyProteinG: 81 + 63, // 144
    dailyFatG: 77 + 60, // 137
    dailyCarbsG: 322 + 252, // 574
    dailyCalciumMg: 2000,
    dailyIronMg: 28,
    dailyVitaminCMg: 200,
    dailyVitaminAMcg: 1700,
    dailyFiberG: 45,
    sourceTables: "МР 2.3.1.0253-21: Табл. 9, 14 и разд. 4.2",
  },
};

export const PRODUCT_NUTRITION_BY_ID: Record<string, ProductNutrition> = {
  chicken: {
    edibleGrams: 1040, // 1.6 кг тушка, ~65% съедобная часть без костей (МР / Скурихин)
    kcalPer100g: 190,
    proteinPer100g: 16.0,
    fatPer100g: 14.0,
    carbsPer100g: 0.0,
    calciumMgPer100g: 16,
    ironMgPer100g: 1.6,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 70,
    fiberGPer100g: 0,
    sourceItem: "Куры 1 категории (потрошёные)",
  },
  turkey_fillet: {
    edibleGrams: 1000,
    kcalPer100g: 114,
    proteinPer100g: 21.6,
    fatPer100g: 3.0,
    carbsPer100g: 0.0,
    calciumMgPer100g: 12,
    ironMgPer100g: 1.4,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 12,
    fiberGPer100g: 0,
    sourceItem: "Индейка (филе без кожи)",
  },
  potato: {
    edibleGrams: 1600, // 2 кг, ~20% отходы очистки
    kcalPer100g: 77,
    proteinPer100g: 2.0,
    fatPer100g: 0.4,
    carbsPer100g: 16.3,
    calciumMgPer100g: 10,
    ironMgPer100g: 0.9,
    vitaminCMgPer100g: 20,
    vitaminAMcgPer100g: 3,
    fiberGPer100g: 1.4,
    sourceItem: "Картофель свежий",
  },
  carrot: {
    edibleGrams: 800, // 1 кг, ~20% очистка
    kcalPer100g: 35,
    proteinPer100g: 1.3,
    fatPer100g: 0.1,
    carbsPer100g: 6.9,
    calciumMgPer100g: 27,
    ironMgPer100g: 0.7,
    vitaminCMgPer100g: 5,
    vitaminAMcgPer100g: 2000,
    fiberGPer100g: 2.4,
    sourceItem: "Морковь красная свежая",
  },
  beetroot: {
    edibleGrams: 800, // 1 кг, ~20% очистка
    kcalPer100g: 42,
    proteinPer100g: 1.5,
    fatPer100g: 0.1,
    carbsPer100g: 8.8,
    calciumMgPer100g: 37,
    ironMgPer100g: 1.4,
    vitaminCMgPer100g: 10,
    vitaminAMcgPer100g: 2,
    fiberGPer100g: 2.5,
    sourceItem: "Свёкла столовая свежая",
  },
  onion: {
    edibleGrams: 840, // 1 кг, ~16% шелуха
    kcalPer100g: 41,
    proteinPer100g: 1.4,
    fatPer100g: 0.2,
    carbsPer100g: 8.2,
    calciumMgPer100g: 31,
    ironMgPer100g: 0.8,
    vitaminCMgPer100g: 10,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 3.0,
    sourceItem: "Лук репчатый свежий",
  },
  tangerines: {
    edibleGrams: 1125, // 1.5 кг, ~25% кожура
    kcalPer100g: 38,
    proteinPer100g: 0.8,
    fatPer100g: 0.2,
    carbsPer100g: 7.5,
    calciumMgPer100g: 35,
    ironMgPer100g: 0.1,
    vitaminCMgPer100g: 38,
    vitaminAMcgPer100g: 10,
    fiberGPer100g: 1.9,
    sourceItem: "Мандарины свежие",
  },
  apples: {
    edibleGrams: 1320, // 1.5 кг, ~12% сердцевина
    kcalPer100g: 47,
    proteinPer100g: 0.4,
    fatPer100g: 0.4,
    carbsPer100g: 9.8,
    calciumMgPer100g: 16,
    ironMgPer100g: 2.2,
    vitaminCMgPer100g: 10,
    vitaminAMcgPer100g: 5,
    fiberGPer100g: 1.8,
    sourceItem: "Яблоки свежие",
  },
  eggs: {
    edibleGrams: 550, // 10 шт. С1 без скорлупы (~55 г каждое)
    kcalPer100g: 157,
    proteinPer100g: 12.7,
    fatPer100g: 11.5,
    carbsPer100g: 0.7,
    calciumMgPer100g: 55,
    ironMgPer100g: 2.5,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 260,
    fiberGPer100g: 0,
    sourceItem: "Яйцо куриное",
  },
  milk: {
    edibleGrams: 1030, // 1 л ≈ 1030 г
    kcalPer100g: 54,
    proteinPer100g: 2.9,
    fatPer100g: 2.5,
    carbsPer100g: 4.8,
    calciumMgPer100g: 120,
    ironMgPer100g: 0.1,
    vitaminCMgPer100g: 1.3,
    vitaminAMcgPer100g: 20,
    fiberGPer100g: 0,
    sourceItem: "Молоко пастеризованное 2,5%",
  },
  cottage_cheese: {
    edibleGrams: 400,
    kcalPer100g: 121,
    proteinPer100g: 16.0,
    fatPer100g: 5.0,
    carbsPer100g: 3.0,
    calciumMgPer100g: 164,
    ironMgPer100g: 0.4,
    vitaminCMgPer100g: 0.5,
    vitaminAMcgPer100g: 40,
    fiberGPer100g: 0,
    sourceItem: "Творог 5%",
  },
  cheese: {
    edibleGrams: 300,
    kcalPer100g: 364,
    proteinPer100g: 23.2,
    fatPer100g: 29.5,
    carbsPer100g: 0.0,
    calciumMgPer100g: 880,
    ironMgPer100g: 1.0,
    vitaminCMgPer100g: 0.7,
    vitaminAMcgPer100g: 260,
    fiberGPer100g: 0,
    sourceItem: "Сыр «Российский»",
  },
  sour_cream: {
    edibleGrams: 300,
    kcalPer100g: 162,
    proteinPer100g: 2.6,
    fatPer100g: 15.0,
    carbsPer100g: 3.6,
    calciumMgPer100g: 86,
    ironMgPer100g: 0.2,
    vitaminCMgPer100g: 0.3,
    vitaminAMcgPer100g: 120,
    fiberGPer100g: 0,
    sourceItem: "Сметана 15%",
  },
  peas: {
    edibleGrams: 260, // банка 400 г, ~65% основной продукт без заливки
    kcalPer100g: 40,
    proteinPer100g: 3.1,
    fatPer100g: 0.2,
    carbsPer100g: 6.5,
    calciumMgPer100g: 20,
    ironMgPer100g: 0.7,
    vitaminCMgPer100g: 10,
    vitaminAMcgPer100g: 40,
    fiberGPer100g: 4.3,
    sourceItem: "Горошек зелёный консервированный (без заливки)",
  },
  pickles: {
    edibleGrams: 325, // 500 г, ~65% без рассола
    kcalPer100g: 13,
    proteinPer100g: 0.8,
    fatPer100g: 0.1,
    carbsPer100g: 1.7,
    calciumMgPer100g: 23,
    ironMgPer100g: 0.6,
    vitaminCMgPer100g: 5,
    vitaminAMcgPer100g: 3,
    fiberGPer100g: 1.3,
    sourceItem: "Огурцы солёные",
  },
  sausage: {
    edibleGrams: 400,
    kcalPer100g: 257,
    proteinPer100g: 12.8,
    fatPer100g: 22.2,
    carbsPer100g: 1.5,
    calciumMgPer100g: 29,
    ironMgPer100g: 1.7,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 0,
    sourceItem: "Колбаса варёная «Докторская»",
  },
  herring: {
    edibleGrams: 400,
    kcalPer100g: 248,
    proteinPer100g: 17.7,
    fatPer100g: 19.5,
    carbsPer100g: 0.0,
    calciumMgPer100g: 60,
    ironMgPer100g: 1.0,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 40,
    fiberGPer100g: 0,
    sourceItem: "Сельдь атлантическая жирная (филе)",
  },
  buckwheat: {
    edibleGrams: 900,
    kcalPer100g: 308,
    proteinPer100g: 12.6,
    fatPer100g: 3.3,
    carbsPer100g: 57.1,
    calciumMgPer100g: 20,
    ironMgPer100g: 6.7,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 2,
    fiberGPer100g: 11.3,
    sourceItem: "Крупа гречневая (ядрица)",
  },
  sunflower_oil: {
    edibleGrams: 920, // 1 л рафинированного масла ≈ 920 г
    kcalPer100g: 899,
    proteinPer100g: 0.0,
    fatPer100g: 99.9,
    carbsPer100g: 0.0,
    calciumMgPer100g: 0,
    ironMgPer100g: 0,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 0,
    sourceItem: "Масло подсолнечное рафинированное",
  },
  tea: {
    // Сухой чай заваривается; готовый напиток без сахара не даёт существенной энергии
    edibleGrams: 0,
    kcalPer100g: 0,
    proteinPer100g: 0,
    fatPer100g: 0,
    carbsPer100g: 0,
    calciumMgPer100g: 0,
    ironMgPer100g: 0,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 0,
    sourceItem: "Чай чёрный (настой без сахара, 0 ккал в рационе)",
  },
  sweets: {
    edibleGrams: 500,
    kcalPer100g: 450,
    proteinPer100g: 4.5,
    fatPer100g: 16.0,
    carbsPer100g: 72.0,
    calciumMgPer100g: 45,
    ironMgPer100g: 1.8,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 5,
    fiberGPer100g: 2.0,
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
    calciumMgPer100g: 15,
    ironMgPer100g: 0.6,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 1.2,
    sourceItem: "Пастила/зефир без добавления сахара (оценка относительно зефира 326 ккал)",
    estimated: true,
  },
  juice: {
    edibleGrams: 2000, // 2 л
    kcalPer100g: 46,
    proteinPer100g: 0.4,
    fatPer100g: 0.1,
    carbsPer100g: 11.0,
    calciumMgPer100g: 7,
    ironMgPer100g: 1.4,
    vitaminCMgPer100g: 2,
    vitaminAMcgPer100g: 1,
    fiberGPer100g: 0.1,
    sourceItem: "Сок яблочный",
  },
  bread: {
    edibleGrams: 800, // 2 буханки по ~400 г
    kcalPer100g: 214,
    proteinPer100g: 6.6,
    fatPer100g: 1.2,
    carbsPer100g: 40.7,
    calciumMgPer100g: 29,
    ironMgPer100g: 3.1,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 0,
    fiberGPer100g: 5.6,
    sourceItem: "Хлеб ржано-пшеничный столовый",
  },
  baked_fish: {
    edibleGrams: 656, // 800 г стейки, ~82% съедобная часть без костей
    kcalPer100g: 140,
    proteinPer100g: 20.5,
    fatPer100g: 6.5,
    carbsPer100g: 0.0,
    calciumMgPer100g: 20,
    ironMgPer100g: 0.6,
    vitaminCMgPer100g: 0,
    vitaminAMcgPer100g: 30,
    fiberGPer100g: 0,
    sourceItem: "Горбуша (сырая, съедобная часть)",
  },
};

/**
 * Реалистичный дневной расход растительного масла на 1 человека (~1 ст. ложка)
 * по ориентирам Роспотребнадзора «Здоровое питание» / МР 2.3.1.0253-21,
 * чтобы бутылка 1 л (920 г = 8 271 ккал) не искажала 4–5-дневный рацион корзины.
 */
export const PANTRY_OIL_DAILY_G_PER_PERSON = 15;

export interface MicronutrientSummary {
  totals: {
    calciumMg: number;
    ironMg: number;
    vitaminCMg: number;
    vitaminAMcg: number;
    fiberG: number;
  };
  perDayCoveragePct: Record<MicronutrientKey, number>;
  weakestKey: MicronutrientKey;
  weakestLabel: string;
  weakestPct: number;
  recommendedBoostProductId: string;
  recommendedBoostProductName: string;
}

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
  /** 5 микронутриентов «скрытого голода» по МР 2.3.1.0253-21 (на 1 день рациона) */
  micronutrients: MicronutrientSummary;
  /** Спокойная информационная сводка по составу без нравоучений */
  balanceLabel: string;
  /** Есть ли в корзине позиции с оценочной пищевой ценностью */
  hasEstimatedItems: boolean;
  /** ID товаров, для которых не найдены данные КБЖУ */
  missingNutritionIds: string[];
  source: typeof MR_231_0253_21_SOURCE;
  tableSource: typeof NUTRITION_TABLE_SOURCE;
}

const PRODUCT_NAMES_BY_ID = new Map(DATASET.products.map((p) => [p.id, p.name]));

const MICRONUTRIENT_BOOST_ORDER: Record<MicronutrientKey, string[]> = {
  calcium: ["cottage_cheese", "milk", "cheese", "sour_cream"],
  iron: ["buckwheat", "eggs", "apples", "chicken"],
  vitaminC: ["tangerines", "potato", "apples", "carrot"],
  vitaminA: ["carrot", "eggs", "cheese", "chicken"],
  fiber: ["buckwheat", "carrot", "beetroot", "peas", "apples"],
};

export function findBestMicronutrientBoost(
  weakestKey: MicronutrientKey,
  existingIds: Iterable<string> = [],
): { productId: string; productName: string } {
  const present = new Set(existingIds);
  const candidates = MICRONUTRIENT_BOOST_ORDER[weakestKey] ?? ["tangerines", "cottage_cheese"];
  const pickedId = candidates.find((id) => !present.has(id)) ?? candidates[0];
  return {
    productId: pickedId,
    productName: PRODUCT_NAMES_BY_ID.get(pickedId) ?? pickedId,
  };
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
  let totalCalciumMg = 0;
  let totalIronMg = 0;
  let totalVitaminCMg = 0;
  let totalVitaminAMcg = 0;
  let totalFiberG = 0;
  let oilTotalGrams = 0;
  let oilNut: ProductNutrition | null = null;
  let hasEstimatedItems = false;
  const missingNutritionIds: string[] = [];
  const presentIds: string[] = [];

  for (const item of items) {
    const qty = Number(item.qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const nut = item.nutrition ?? PRODUCT_NUTRITION_BY_ID[item.id];
    const microRef = PRODUCT_NUTRITION_BY_ID[item.id] ?? nut;
    if (!nut) {
      missingNutritionIds.push(item.id);
      continue;
    }
    if (nut.estimated) hasEstimatedItems = true;
    presentIds.push(item.id);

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
    totalCalciumMg += Math.max(0, microRef?.calciumMgPer100g ?? 0) * factor;
    totalIronMg += Math.max(0, microRef?.ironMgPer100g ?? 0) * factor;
    totalVitaminCMg += Math.max(0, microRef?.vitaminCMgPer100g ?? 0) * factor;
    totalVitaminAMcg += Math.max(0, microRef?.vitaminAMcgPer100g ?? 0) * factor;
    totalFiberG += Math.max(0, microRef?.fiberGPer100g ?? 0) * factor;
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

  // Оценка обеспеченности 5 микронутриентами на 1 день рациона (при 0 ккал -> 0%)
  const rationDays = totalKcal > 0 ? Math.max(1, totalKcal / Math.max(1, norm.dailyKcal)) : 0;
  const covPct = (totalVal: number, dailyNorm: number): number =>
    rationDays > 0 && dailyNorm > 0
      ? Math.min(200, Math.round((totalVal / (dailyNorm * rationDays)) * 100))
      : 0;

  const perDayCoveragePct: Record<MicronutrientKey, number> = {
    calcium: covPct(totalCalciumMg, norm.dailyCalciumMg),
    iron: covPct(totalIronMg, norm.dailyIronMg),
    vitaminC: covPct(totalVitaminCMg, norm.dailyVitaminCMg),
    vitaminA: covPct(totalVitaminAMcg, norm.dailyVitaminAMcg),
    fiber: covPct(totalFiberG, norm.dailyFiberG),
  };

  const microKeys: MicronutrientKey[] = ["calcium", "iron", "vitaminC", "vitaminA", "fiber"];
  let weakestKey: MicronutrientKey = "calcium";
  let weakestPct = perDayCoveragePct.calcium;
  for (const k of microKeys) {
    if (perDayCoveragePct[k] < weakestPct) {
      weakestKey = k;
      weakestPct = perDayCoveragePct[k];
    }
  }
  const boost = findBestMicronutrientBoost(weakestKey, presentIds);
  const micronutrients: MicronutrientSummary = {
    totals: {
      calciumMg: Math.round(totalCalciumMg),
      ironMg: round1(totalIronMg),
      vitaminCMg: Math.round(totalVitaminCMg),
      vitaminAMcg: Math.round(totalVitaminAMcg),
      fiberG: round1(totalFiberG),
    },
    perDayCoveragePct,
    weakestKey,
    weakestLabel: MICRONUTRIENT_LABELS[weakestKey],
    weakestPct,
    recommendedBoostProductId: boost.productId,
    recommendedBoostProductName: boost.productName,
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
    micronutrients,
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

export interface MicronutrientCompareRow {
  key: MicronutrientKey;
  label: string;
  balancedDayPct: number;
  baselineDayPct: number;
  deltaPp: number;
}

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
  micronutrientCompare: MicronutrientCompareRow[];
  summaryText: string;
}

export interface NutrientCostLeader {
  productId: string;
  productName: string;
  unit: string;
  packPriceRub: number;
  costPerTargetUnitRub: number;
}

export interface RegionalNutrientCostRankings {
  cheapestProtein100g: NutrientCostLeader[];
  cheapestVitaminC100mg: NutrientCostLeader[];
  cheapestCalcium1000mg: NutrientCostLeader[];
}

/**
 * Рейтинг самых доступных по цене источников белка (за 100 г), витамина C (за 100 мг)
 * и кальция (за 1 000 мг) на реальных ценах выбранного региона.
 */
export function computeRegionalNutrientCostRankings(
  regionPrices?: Record<string, number>,
): RegionalNutrientCostRankings {
  const rankBy = (
    extractTotalAmount: (nut: ProductNutrition) => number,
    targetAmount: number,
  ): NutrientCostLeader[] => {
    const rows: NutrientCostLeader[] = [];
    for (const p of DATASET.products) {
      const nut = PRODUCT_NUTRITION_BY_ID[p.id];
      if (!nut || nut.edibleGrams <= 0) continue;
      const totalAmt = extractTotalAmount(nut);
      if (totalAmt <= 0) continue;
      const packPriceRub = Math.max(1, Math.round(regionPrices?.[p.id] ?? p.basePrice));
      const costPerTargetUnitRub = Math.round((packPriceRub / totalAmt) * targetAmount);
      rows.push({
        productId: p.id,
        productName: p.name,
        unit: p.unit,
        packPriceRub,
        costPerTargetUnitRub,
      });
    }
    return rows
      .sort((a, b) => a.costPerTargetUnitRub - b.costPerTargetUnitRub)
      .slice(0, 3);
  };

  return {
    cheapestProtein100g: rankBy((n) => (n.edibleGrams / 100) * n.proteinPer100g, 100),
    cheapestVitaminC100mg: rankBy((n) => (n.edibleGrams / 100) * (n.vitaminCMgPer100g ?? 0), 100),
    cheapestCalcium1000mg: rankBy((n) => (n.edibleGrams / 100) * (n.calciumMgPer100g ?? 0), 1000),
  };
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

  const micronutrientCompare: MicronutrientCompareRow[] = (
    ["calcium", "iron", "vitaminC", "vitaminA", "fiber"] as MicronutrientKey[]
  ).map((key) => {
    const balancedDayPct = balanced.micronutrients.perDayCoveragePct[key];
    const baselineDayPct = baselineRaw.micronutrients.perDayCoveragePct[key];
    return {
      key,
      label: MICRONUTRIENT_LABELS[key],
      balancedDayPct,
      baselineDayPct,
      deltaPp: balancedDayPct - baselineDayPct,
    };
  });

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
    micronutrientCompare,
    summaryText,
  };
}
