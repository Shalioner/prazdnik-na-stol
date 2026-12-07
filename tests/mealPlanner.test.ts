import { describe, expect, it } from "vitest";
import {
  buildHolidayBasket,
  buildMealPlanForBasket,
  calculateBasketNutrition,
} from "../src/core/pricing";

describe("Интерактивный конструктор дневного меню (Завтрак / Обед / Ужин / К чаю)", () => {
  it("собирает реалистичный дневной рацион на 1 человека из малого набора 1 000 ₽ и позволяет отключить перекус", () => {
    const basket1k = buildHolidayBasket({
      regionId: "mo",
      settlement: "city",
      budget: 1000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const nut1k = calculateBasketNutrition(basket1k.items, "family_kids", basket1k.basketCount);
    const plan = buildMealPlanForBasket(basket1k.items, "family_kids", nut1k.totalKcal);

    expect(plan.availableBySlot.breakfast.length).toBeGreaterThanOrEqual(2);
    expect(plan.availableBySlot.lunch.length).toBeGreaterThanOrEqual(2);
    expect(plan.availableBySlot.dinner.length).toBeGreaterThanOrEqual(2);
    expect(plan.availableBySlot.snack.length).toBeGreaterThanOrEqual(2);

    expect(plan.selectedBySlot.breakfast).not.toBeNull();
    expect(plan.selectedBySlot.lunch).not.toBeNull();
    expect(plan.selectedBySlot.dinner).not.toBeNull();
    expect(plan.selectedBySlot.snack).not.toBeNull();

    // На 1 человека в день должно быть реалистично, а не пугающие 10 197 ккал всех сырых пачек
    expect(plan.perPersonDay.kcal).toBeGreaterThanOrEqual(1000);
    expect(plan.perPersonDay.kcal).toBeLessThanOrEqual(1900);
    expect(plan.estimatedDaysByMenu).toBeGreaterThan(1.5);
    expect(plan.estimatedTotalServings).toBeGreaterThanOrEqual(12);
    expect(
      plan.perPersonDay.energySharePct.protein +
        plan.perPersonDay.energySharePct.fat +
        plan.perPersonDay.energySharePct.carbs,
    ).toBe(100);

    // Переключение перекуса на "Без перекуса" (0 ккал) уменьшает ккал/день и увеличивает число дней
    const noSnackPlan = buildMealPlanForBasket(basket1k.items, "family_kids", nut1k.totalKcal, {
      snack: "sn_none",
    });
    expect(noSnackPlan.selectedBySlot.snack?.id).toBe("sn_none");
    expect(noSnackPlan.perPersonDay.kcal).toBeLessThan(plan.perPersonDay.kcal);
    expect(noSnackPlan.estimatedDaysByMenu).toBeGreaterThan(plan.estimatedDaysByMenu);
  });

  it("держит сбалансированные пропорции БЖУ на 5 000 ₽ и переключает завтраки", () => {
    const basket5k = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const nut5k = calculateBasketNutrition(basket5k.items, "family_kids", basket5k.basketCount);

    const defaultPlan = buildMealPlanForBasket(basket5k.items, "family_kids", nut5k.totalKcal);
    expect(defaultPlan.perPersonDay.kcal).toBeGreaterThanOrEqual(1350);
    expect(defaultPlan.perPersonDay.kcal).toBeLessThanOrEqual(1700);
    expect(defaultPlan.perPersonDay.energySharePct.protein).toBeLessThanOrEqual(25);
    expect(defaultPlan.perPersonDay.energySharePct.fat).toBeLessThanOrEqual(38);
    expect(defaultPlan.perPersonDay.energySharePct.carbs).toBeGreaterThanOrEqual(45);
    expect(defaultPlan.estimatedProteinPortionDays).toBeGreaterThan(2);
    expect(defaultPlan.belowMrNormNote).toContain("МР 2.3.1.0253-21");

    const waterPlan = buildMealPlanForBasket(basket5k.items, "family_kids", nut5k.totalKcal, {
      breakfast: "bf_buckwheat_water",
    });
    const milkPlan = buildMealPlanForBasket(basket5k.items, "family_kids", nut5k.totalKcal, {
      breakfast: "bf_buckwheat_milk",
    });

    expect(waterPlan.selectedBySlot.breakfast?.id).toBe("bf_buckwheat_water");
    expect(milkPlan.selectedBySlot.breakfast?.id).toBe("bf_buckwheat_milk");
    expect(milkPlan.perPersonDay.kcal).toBeGreaterThan(waterPlan.perPersonDay.kcal);
    expect(milkPlan.perPersonDay.fatG).toBeGreaterThan(waterPlan.perPersonDay.fatG);
    expect(waterPlan.estimatedDaysByMenu).toBeGreaterThan(milkPlan.estimatedDaysByMenu);
  });

  it("отфильтровывает молочные блюда при исключении молочки и безопасно откатывается от устаревшего ID", () => {
    const noDairyBasket = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: {
        household: "elderly",
        gentleDiet: false,
        noSugar: false,
        noOven: false,
        allergies: ["dairy"],
      },
      customPrices: null,
    });
    const nut = calculateBasketNutrition(noDairyBasket.items, "elderly", noDairyBasket.basketCount);

    // Пытаемся передать молочный завтрак, которого нет в текущей корзине
    const plan = buildMealPlanForBasket(noDairyBasket.items, "elderly", nut.totalKcal, {
      breakfast: "bf_buckwheat_milk",
    });

    expect(plan.availableBySlot.breakfast.some((o) => o.id === "bf_buckwheat_milk")).toBe(false);
    expect(plan.availableBySlot.breakfast.some((o) => o.id === "bf_cottage_apple")).toBe(false);
    expect(plan.selectedBySlot.breakfast).not.toBeNull();
    expect(plan.selectedBySlot.breakfast?.tags).toContain("no_milk");
    expect(plan.familyDailyKcal).toBe(plan.perPersonDay.kcal * 2);
  });

  it("корректно обрабатывает пустую корзину без NaN и отрицательных значений", () => {
    const empty = buildMealPlanForBasket([], "couple", 0);
    expect(empty.availableBySlot).toEqual({ breakfast: [], lunch: [], dinner: [], snack: [] });
    expect(empty.selectedBySlot).toEqual({
      breakfast: null,
      lunch: null,
      dinner: null,
      snack: null,
    });
    expect(empty.perPersonDay.kcal).toBe(0);
    expect(empty.familyDailyKcal).toBe(0);
    expect(empty.estimatedDaysByMenu).toBe(0);
    expect(empty.estimatedTotalServings).toBe(0);
    expect(empty.limitingIngredients).toEqual([]);
    expect(empty.limitingDay).toBe(0);
    expect(empty.limitingSummary).toBeNull();
  });

  it("рассчитывает потоварное исчерпание (per-SKU depletion) и реагирует на смену блюда", () => {
    const basket5k = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: false, noOven: false },
      customPrices: null,
    });
    const nut5k = calculateBasketNutrition(basket5k.items, "family_kids", basket5k.basketCount);

    const milkMenu = buildMealPlanForBasket(basket5k.items, "family_kids", nut5k.totalKcal, {
      breakfast: "bf_buckwheat_milk",
    });
    expect(milkMenu.limitingIngredients.length).toBeGreaterThanOrEqual(2);
    expect(milkMenu.limitingDay).toBeGreaterThan(0);
    expect(milkMenu.limitingDay).toBeLessThanOrEqual(milkMenu.estimatedDaysByMenu);
    expect(milkMenu.limitingIngredients[0].daysLeft).toBeLessThanOrEqual(
      milkMenu.limitingIngredients[1].daysLeft,
    );
    expect(milkMenu.limitingSummary).toContain("Первыми по этому меню закончатся:");
    // 1 л молока при расходе 200 мл × 2.6 экв. = 520 мл/сут → ~1.9 дн.
    expect(milkMenu.limitingIngredients.some((r) => r.id === "milk" && r.daysLeft <= 2.2)).toBe(true);

    // Переключение завтрака на гречку на воде убирает молоко из узкого горлышка
    const waterMenu = buildMealPlanForBasket(basket5k.items, "family_kids", nut5k.totalKcal, {
      breakfast: "bf_buckwheat_water",
    });
    expect(waterMenu.limitingIngredients.some((r) => r.id === "milk")).toBe(false);
    expect(waterMenu.limitingDay).toBeGreaterThan(milkMenu.limitingDay);

    // Режим «Без сахара» использует zephyr_nosugar / juice — в UI не должно быть сырых ASCII ID
    const noSugarBasket = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", gentleDiet: false, noSugar: true, noOven: false },
      customPrices: null,
    });
    const nutNoSugar = calculateBasketNutrition(noSugarBasket.items, "family_kids", noSugarBasket.basketCount);
    const noSugarPlan = buildMealPlanForBasket(noSugarBasket.items, "family_kids", nutNoSugar.totalKcal, {
      snack: "sn_tea_zephyr",
    });
    expect(noSugarPlan.limitingIngredients.length).toBeGreaterThan(0);
    for (const row of noSugarPlan.limitingIngredients) {
      expect(row.name).not.toMatch(/[a-z_]/);
    }
  });
});
