import { describe, expect, it } from "vitest";
import {
  HOUSEHOLD_DAILY_NORMS,
  MR_231_0253_21_SOURCE,
  NUTRITION_TABLE_SOURCE,
  PRODUCT_NUTRITION_BY_ID,
  REGIONS_DATASET,
  buildEffectivePriceMap,
  buildHolidayBasket,
  calculateBasketNutrition,
  compareAgainstCarbHeavyBaseline,
  computeRegionalNutrientCostRankings,
} from "../src/core/pricing";

describe("Расчёт дней и КБЖУ по МР 2.3.1.0253-21", () => {
  it("содержит подтверждённые метаданные первоисточника и номера таблиц", () => {
    expect(MR_231_0253_21_SOURCE.code).toBe("МР 2.3.1.0253-21");
    expect(MR_231_0253_21_SOURCE.url).toBe("https://docs.cntd.ru/document/727392660");
    expect(MR_231_0253_21_SOURCE.tables).toContain("9");
    expect(MR_231_0253_21_SOURCE.tables).toContain("14");
    expect(MR_231_0253_21_SOURCE.tables).toContain("21");
    expect(NUTRITION_TABLE_SOURCE.shortTitle).toContain("Скурихин");
  });

  it("все 25 продуктов в regions.json имеют заполненные данные КБЖУ", () => {
    expect(REGIONS_DATASET.products.length).toBe(25);
    for (const product of REGIONS_DATASET.products) {
      expect(product.nutrition, `missing nutrition for ${product.id}`).toBeDefined();
      expect(PRODUCT_NUTRITION_BY_ID[product.id]).toBeDefined();
      expect(product.nutrition!.edibleGrams).toBeGreaterThanOrEqual(0);
      expect(product.nutrition!.kcalPer100g).toBeGreaterThanOrEqual(0);
    }
  });

  it("безопасно обрабатывает пустую корзину (0 ккал, 0 дней, без NaN/Infinity)", () => {
    const res = calculateBasketNutrition([], "family_kids", 1);
    expect(res.totalKcal).toBe(0);
    expect(res.totalProteinG).toBe(0);
    expect(res.totalFatG).toBe(0);
    expect(res.totalCarbsG).toBe(0);
    expect(res.daysByEnergy).toBe(0);
    expect(res.daysByProtein).toBe(0);
    expect(res.totalCertificateDaysByEnergy).toBe(0);
    expect(res.energySharePct).toEqual({ protein: 0, fat: 0, carbs: 0 });
    expect(res.dailyCoveragePct).toEqual({ energy: 0, protein: 0, fat: 0, carbs: 0 });
    expect(res.missingNutritionIds).toEqual([]);
  });

  it("безопасно обрабатывает позицию с 0 ккал (чай) и нулевое/отрицательное количество", () => {
    const res = calculateBasketNutrition(
      [
        { id: "tea", qty: 3 },
        { id: "chicken", qty: 0 },
        { id: "potato", qty: -2 },
      ],
      "couple",
      1,
    );
    expect(res.totalKcal).toBe(0);
    expect(res.daysByEnergy).toBe(0);
    expect(res.daysByProtein).toBe(0);
    expect(res.edibleWeightKg).toBe(0);
    expect(res.energySharePct).toEqual({ protein: 0, fat: 0, carbs: 0 });
  });

  it("отслеживает незнакомые ID товаров и не ломает расчёт", () => {
    const res = calculateBasketNutrition(
      [
        { id: "unknown_sku_xyz", qty: 2 },
        { id: "buckwheat", qty: 1 },
      ],
      "couple",
      1,
    );
    expect(res.missingNutritionIds).toEqual(["unknown_sku_xyz"]);
    // 900 г гречки * 308 ккал / 100 г = 2772 ккал
    expect(res.totalKcal).toBe(2772);
    expect(res.daysByEnergy).toBe(0.7);
  });

  it("корректно различает суточные нормы для family_kids, elderly и couple по МР 2.3.1.0253-21", () => {
    expect(HOUSEHOLD_DAILY_NORMS.family_kids.dailyKcal).toBe(6200);
    expect(HOUSEHOLD_DAILY_NORMS.family_kids.dailyProteinG).toBe(207);
    expect(HOUSEHOLD_DAILY_NORMS.elderly.dailyKcal).toBe(4300);
    expect(HOUSEHOLD_DAILY_NORMS.elderly.dailyProteinG).toBe(151);
    expect(HOUSEHOLD_DAILY_NORMS.couple.dailyKcal).toBe(4100);
    expect(HOUSEHOLD_DAILY_NORMS.couple.dailyProteinG).toBe(144);

    const sampleItems = [
      { id: "chicken", qty: 1 },
      { id: "buckwheat", qty: 1 },
      { id: "potato", qty: 1 },
      { id: "eggs", qty: 1 },
      { id: "bread", qty: 1 },
    ];

    const fam = calculateBasketNutrition(sampleItems, "family_kids", 1);
    const eld = calculateBasketNutrition(sampleItems, "elderly", 1);
    const cpl = calculateBasketNutrition(sampleItems, "couple", 1);

    // Одинаковая корзина даёт разный запас дней в зависимости от состава семьи
    expect(fam.totalKcal).toBe(eld.totalKcal);
    expect(eld.totalKcal).toBe(cpl.totalKcal);
    expect(cpl.daysByEnergy).toBeGreaterThan(eld.daysByEnergy);
    expect(eld.daysByEnergy).toBeGreaterThan(fam.daysByEnergy);
    expect(cpl.daysByProtein).toBeGreaterThan(fam.daysByProtein);
  });

  it("корректно масштабирует запас дней для реальной корзины 5 000 ₽ и 50 000 ₽", () => {
    const b5k = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
    });
    const nut5k = calculateBasketNutrition(b5k.items, "family_kids", b5k.basketCount);
    expect(nut5k.totalKcal).toBeGreaterThan(15000);
    expect(nut5k.daysByEnergy).toBeGreaterThan(2);
    expect(nut5k.daysByProtein).toBeGreaterThan(2);
    expect(
      nut5k.energySharePct.protein + nut5k.energySharePct.fat + nut5k.energySharePct.carbs,
    ).toBeGreaterThanOrEqual(98);

    const b50k = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 50000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
    });
    const nut50k = calculateBasketNutrition(b50k.items, "family_kids", b50k.basketCount);
    expect(b50k.basketCount).toBeGreaterThan(5);
    expect(nut50k.totalCertificateDaysByEnergy).toBeGreaterThan(nut5k.daysByEnergy * 5);
  });

  it("учитывает реалистичную порцию подсолнечного масла в 4–5-дневном рационе и честно показывает остаток бутылки", () => {
    const basket = buildHolidayBasket({
      regionId: "mo",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const nut = calculateBasketNutrition(basket.items, "family_kids", basket.basketCount);
    expect(nut.oilTotalGrams).toBe(920);
    expect(nut.oilConsumedGrams).toBeGreaterThan(100);
    expect(nut.oilConsumedGrams).toBeLessThan(350);
    expect(nut.oilReserveGrams).toBe(920 - nut.oilConsumedGrams);
    expect(nut.oilReserveDays).toBeGreaterThan(10);
    expect(nut.pantryReserveNote).toContain("Масло подсолнечное");

    // Краевой случай: если в корзине ТОЛЬКО масло, возвращаем его полную калорийность без занижения
    const onlyOil = calculateBasketNutrition([{ id: "sunflower_oil", qty: 1 }], "couple", 1);
    expect(onlyOil.totalKcal).toBe(Math.round(920 * 8.99));
    expect(onlyOil.oilReserveGrams).toBe(0);

    // Во всех 7 базовых сценариях доля жиров не превышает 38% и корзина сбалансирована
    for (const [r, s, h, b] of [
      ["mow", "megapolis", "family_kids", 5000],
      ["mo", "city", "family_kids", 5000],
      ["kda", "village", "family_kids", 5000],
      ["sa", "city", "family_kids", 5000],
      ["mow", "megapolis", "elderly", 3500],
      ["mow", "megapolis", "couple", 3000],
      ["mow", "megapolis", "family_kids", 1000],
    ] as const) {
      const bk = buildHolidayBasket({
        regionId: r,
        settlement: s,
        budget: b,
        x5CharityDiscount: true,
        diet: { household: h, gentleDiet: false, noSugar: false, noOven: false },
        customPrices: null,
      });
      const res = calculateBasketNutrition(bk.items, h, bk.basketCount);
      expect(res.energySharePct.fat, `${r}/${s}/${h}/${b} fat%`).toBeLessThanOrEqual(38);
      expect(res.balanceLabel, `${r}/${s}/${h}/${b} label`).toContain("Сбалансированный набор");
    }
  });

  it("синхронизирует актуальные значения курицы и творога 5% между PRODUCT_NUTRITION_BY_ID и regions.json", () => {
    expect(PRODUCT_NUTRITION_BY_ID.chicken.kcalPer100g).toBe(190);
    expect(PRODUCT_NUTRITION_BY_ID.chicken.edibleGrams).toBe(1040);
    expect(PRODUCT_NUTRITION_BY_ID.chicken.proteinPer100g).toBe(16.0);
    expect(PRODUCT_NUTRITION_BY_ID.chicken.fatPer100g).toBe(14.0);
    expect(PRODUCT_NUTRITION_BY_ID.chicken.carbsPer100g).toBe(0.0);

    expect(PRODUCT_NUTRITION_BY_ID.cottage_cheese.kcalPer100g).toBe(121);
    expect(PRODUCT_NUTRITION_BY_ID.cottage_cheese.proteinPer100g).toBe(16.0);

    for (const product of REGIONS_DATASET.products) {
      const ref = PRODUCT_NUTRITION_BY_ID[product.id];
      expect(ref, `missing PRODUCT_NUTRITION_BY_ID for ${product.id}`).toBeDefined();
      expect(product.nutrition?.edibleGrams, `${product.id}.edibleGrams`).toBe(ref.edibleGrams);
      expect(product.nutrition?.kcalPer100g, `${product.id}.kcalPer100g`).toBe(ref.kcalPer100g);
      expect(product.nutrition?.proteinPer100g, `${product.id}.proteinPer100g`).toBe(ref.proteinPer100g);
      expect(product.nutrition?.fatPer100g, `${product.id}.fatPer100g`).toBe(ref.fatPer100g);
      expect(product.nutrition?.carbsPer100g, `${product.id}.carbsPer100g`).toBe(ref.carbsPer100g);
    }
  });

  it("симметрично рассчитывает контрольный пример Якутии на 5 000 ₽ для заявки", () => {
    const basket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const effPrices = buildEffectivePriceMap(basket.region, "city", false, null);
    const ba = compareAgainstCarbHeavyBaseline(
      basket.items,
      "family_kids",
      basket.singleBasketFinal || 5000,
      effPrices,
    );
    expect(ba.balancedAnimalProteinG).toBe(593);
    expect(ba.balancedAnimalProteinSharePct).toBe(70);
    expect(ba.balancedProteinSharePct).toBe(20);
    expect(ba.baselineProteinSharePct).toBe(13);
    expect(ba.balancedProduceAndDairyCount).toBe(9);
    expect(ba.baselineProduceAndDairyCount).toBe(1);
  });

  it("считает 5 микронутриентов «скрытого голода» и рейтинг доступных источников по ценам региона", () => {
    for (const product of REGIONS_DATASET.products) {
      const ref = PRODUCT_NUTRITION_BY_ID[product.id];
      expect(ref.calciumMgPer100g, `${product.id}.Ca`).toBeGreaterThanOrEqual(0);
      expect(ref.ironMgPer100g, `${product.id}.Fe`).toBeGreaterThanOrEqual(0);
      expect(ref.vitaminCMgPer100g, `${product.id}.VitC`).toBeGreaterThanOrEqual(0);
      expect(ref.vitaminAMcgPer100g, `${product.id}.VitA`).toBeGreaterThanOrEqual(0);
      expect(ref.fiberGPer100g, `${product.id}.Fiber`).toBeGreaterThanOrEqual(0);
    }

    const saBasket = buildHolidayBasket({
      regionId: "sa",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: false,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const nut = calculateBasketNutrition(saBasket.items, "family_kids", 1);
    expect(nut.micronutrients.perDayCoveragePct.calcium).toBeGreaterThan(20);
    expect(nut.micronutrients.perDayCoveragePct.iron).toBeGreaterThan(20);
    expect(nut.micronutrients.perDayCoveragePct.vitaminC).toBeGreaterThan(20);
    expect(nut.micronutrients.perDayCoveragePct.vitaminA).toBeGreaterThan(20);
    expect(nut.micronutrients.perDayCoveragePct.fiber).toBeGreaterThan(20);
    expect(PRODUCT_NUTRITION_BY_ID[nut.micronutrients.recommendedBoostProductId]).toBeDefined();

    const effPrices = buildEffectivePriceMap(saBasket.region, "city", false, null);
    const cmp = compareAgainstCarbHeavyBaseline(
      saBasket.items,
      "family_kids",
      saBasket.singleBasketFinal || 5000,
      effPrices,
    );
    expect(cmp.micronutrientCompare).toHaveLength(5);
    const caRow = cmp.micronutrientCompare.find((r) => r.key === "calcium")!;
    const vitARow = cmp.micronutrientCompare.find((r) => r.key === "vitaminA")!;
    const vitCRow = cmp.micronutrientCompare.find((r) => r.key === "vitaminC")!;
    expect(caRow.balancedDayPct).toBeGreaterThan(caRow.baselineDayPct);
    expect(vitARow.balancedDayPct).toBeGreaterThan(vitARow.baselineDayPct);
    expect(vitCRow.balancedDayPct).toBeGreaterThan(vitCRow.baselineDayPct);

    const rankings = computeRegionalNutrientCostRankings(effPrices);
    expect(rankings.cheapestProtein100g).toHaveLength(3);
    expect(rankings.cheapestCalcium1000mg).toHaveLength(3);
    expect(rankings.cheapestVitaminC100mg).toHaveLength(3);
    expect(rankings.cheapestProtein100g[0].costPerTargetUnitRub).toBeLessThanOrEqual(
      rankings.cheapestProtein100g[1].costPerTargetUnitRub,
    );
  });
});
