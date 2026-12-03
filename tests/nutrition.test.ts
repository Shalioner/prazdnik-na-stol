import { describe, expect, it } from "vitest";
import {
  HOUSEHOLD_DAILY_NORMS,
  MR_231_0253_21_SOURCE,
  NUTRITION_TABLE_SOURCE,
  PRODUCT_NUTRITION_BY_ID,
  REGIONS_DATASET,
  buildHolidayBasket,
  calculateBasketNutrition,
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
});
