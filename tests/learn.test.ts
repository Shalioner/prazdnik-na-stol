import { describe, expect, it } from "vitest";
import { MR_231_0253_21_SOURCE, PRODUCT_NUTRITION_BY_ID } from "../src/core/nutrition";
import { LEARN_MODULES, SHELF_INSPECTOR_CASES } from "../src/learn/curriculum";
import {
  calculatePlateNutrition,
  checkCompareLabelsAnswer,
  checkFactAnswer,
  checkFindExtraAnswer,
  createInitialProgress,
  evaluateShelfInspectorAnswer,
  isGameUnlocked,
  isModuleCompleted,
  LEARN_STORAGE_KEY,
  loadLearnProgress,
  markStepCompleted,
  resetLearnProgress,
  saveLearnProgress,
  type StorageLike,
} from "../src/learn/engine";
import type {
  BuildPlateStep,
  CompareLabelsStep,
  FactStep,
  FindExtraStep,
} from "../src/learn/types";

function createMockStorage(): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("learn curriculum integrity", () => {
  it("contains 2 modules with 4–6 steps each and valid official source links", () => {
    expect(LEARN_MODULES).toHaveLength(2);
    for (const mod of LEARN_MODULES) {
      expect(mod.steps.length).toBeGreaterThanOrEqual(4);
      expect(mod.steps.length).toBeLessThanOrEqual(6);
      for (const step of mod.steps) {
        expect(step.source.code.length).toBeGreaterThan(3);
        expect(step.source.clause.length).toBeGreaterThan(3);
        expect(step.source.url.startsWith("https://")).toBe(true);
      }
    }
  });

  it("includes medical disclaimer on historical Pevzner step", () => {
    const historyStep = LEARN_MODULES[0].steps.find((s) => s.id === "nut-5-history");
    expect(historyStep).toBeDefined();
    expect(historyStep?.disclaimer).toMatch(/не заменяет консультацию врача/i);
  });

  it("provides balanced compliant and non-compliant cases for Shelf Inspector", () => {
    const okCount = SHELF_INSPECTOR_CASES.filter((c) => c.isCompliant).length;
    const badCount = SHELF_INSPECTOR_CASES.filter((c) => !c.isCompliant).length;
    expect(okCount).toBeGreaterThanOrEqual(3);
    expect(badCount).toBeGreaterThanOrEqual(3);
  });
});

describe("learn answer checking", () => {
  it("checks fact step answers", () => {
    const step = LEARN_MODULES[0].steps[0] as FactStep;
    expect(checkFactAnswer(step, step.correctOptionId)).toBe(true);
    expect(checkFactAnswer(step, "wrong-id")).toBe(false);
  });

  it("checks find-extra ingredient step", () => {
    const step = LEARN_MODULES[1].steps.find((s) => s.kind === "find_extra") as FindExtraStep;
    expect(checkFindExtraAnswer(step, step.extraIngredientId)).toBe(true);
    expect(checkFindExtraAnswer(step, "ing-norm-milk")).toBe(false);
  });

  it("checks compare-labels step", () => {
    const step = LEARN_MODULES[1].steps.find((s) => s.kind === "compare_labels") as CompareLabelsStep;
    expect(checkCompareLabelsAnswer(step, step.correctLabelId)).toBe(true);
    expect(checkCompareLabelsAnswer(step, "milk-wrong")).toBe(false);
  });
});

describe("build-plate KBJU calculation", () => {
  const plateStep = LEARN_MODULES[0].steps.find((s) => s.kind === "build_plate") as BuildPlateStep;

  it("rejects empty plate", () => {
    const res = calculatePlateNutrition(plateStep, []);
    expect(res.ok).toBe(false);
    expect(res.totalKcal).toBe(0);
    expect(res.issues.length).toBeGreaterThan(0);
  });

  it("accepts a balanced plate and matches nutrition.ts constants", () => {
    const ids = ["plate-turkey", "plate-buckwheat", "plate-carrot", "plate-apples"];
    const res = calculatePlateNutrition(plateStep, ids);

    const expectedKcal = Math.round(
      PRODUCT_NUTRITION_BY_ID.turkey_fillet.kcalPer100g * 1.5 +
        PRODUCT_NUTRITION_BY_ID.buckwheat.kcalPer100g * 0.7 +
        PRODUCT_NUTRITION_BY_ID.carrot.kcalPer100g * 1.2 +
        PRODUCT_NUTRITION_BY_ID.apples.kcalPer100g * 1.5,
    );

    expect(res.totalKcal).toBe(expectedKcal);
    expect(res.ok).toBe(true);
    expect(res.issues).toHaveLength(0);
    expect(res.energySharePct.protein).toBeGreaterThanOrEqual(plateStep.target.minProteinSharePct);
    expect(res.energySharePct.fat).toBeLessThanOrEqual(plateStep.target.maxFatSharePct);

    // Check energy share sum is ~100% using MR_231_0253_21_SOURCE 4/9/4 coefficients
    const sumPct = res.energySharePct.protein + res.energySharePct.fat + res.energySharePct.carbs;
    expect(sumPct).toBeGreaterThanOrEqual(98);
    expect(sumPct).toBeLessThanOrEqual(102);
    expect(MR_231_0253_21_SOURCE.kcalPerGram.fat).toBe(9);
  });

  it("rejects high-fat plate exceeding MR fat share threshold", () => {
    const res = calculatePlateNutrition(plateStep, ["plate-sausage", "plate-oil", "plate-bread"]);
    expect(res.ok).toBe(false);
    expect(res.energySharePct.fat).toBeGreaterThan(plateStep.target.maxFatSharePct);
    expect(res.issues.some((i) => /жиров/i.test(i))).toBe(true);
  });
});

describe("progress persistence and game unlock", () => {
  it("persists under x5.learn.v1 and unlocks game only after both modules complete", () => {
    const storage = createMockStorage();
    let progress = loadLearnProgress(storage);
    expect(progress.completedStepIds).toHaveLength(0);
    expect(isGameUnlocked(progress)).toBe(false);

    // Complete module 1
    for (const step of LEARN_MODULES[0].steps) {
      const res = markStepCompleted(progress, step, storage);
      progress = res.progress;
    }
    expect(isModuleCompleted(progress, "nutrition")).toBe(true);
    expect(isModuleCompleted(progress, "labels")).toBe(false);
    expect(isGameUnlocked(progress)).toBe(false);

    // Reload from storage
    const reloaded = loadLearnProgress(storage);
    expect(storage.dump()[LEARN_STORAGE_KEY]).toBeDefined();
    expect(reloaded.completedModuleIds).toEqual(["nutrition"]);

    // Complete module 2
    let unlockedTriggered = false;
    for (const step of LEARN_MODULES[1].steps) {
      const res = markStepCompleted(progress, step, storage);
      progress = res.progress;
      if (res.newlyUnlockedGame) unlockedTriggered = true;
    }
    expect(unlockedTriggered).toBe(true);
    expect(isModuleCompleted(progress, "labels")).toBe(true);
    expect(isGameUnlocked(progress)).toBe(true);

    // Reset clears progress and locks game again
    const afterReset = resetLearnProgress(storage);
    expect(afterReset.completedStepIds).toHaveLength(0);
    expect(isGameUnlocked(afterReset)).toBe(false);
    expect(storage.getItem(LEARN_STORAGE_KEY)).toBeNull();
  });

  it("saves and restores best score safely", () => {
    const storage = createMockStorage();
    const initial = createInitialProgress();
    saveLearnProgress({ ...initial, shelfGameBestScore: 240, shelfGamePlays: 2 }, storage);
    const loaded = loadLearnProgress(storage);
    expect(loaded.shelfGameBestScore).toBe(240);
    expect(loaded.shelfGamePlays).toBe(2);
  });
});

describe("shelf inspector scoring", () => {
  it("awards points with streak and speed bonuses, and resets streak on error", () => {
    const r1 = evaluateShelfInspectorAnswer(true, true, 0, 50);
    expect(r1.correct).toBe(true);
    expect(r1.nextStreak).toBe(1);
    expect(r1.pointsDelta).toBe(35);

    const r2 = evaluateShelfInspectorAnswer(false, false, r1.nextStreak, 40);
    expect(r2.correct).toBe(true);
    expect(r2.nextStreak).toBe(2);
    expect(r2.pointsDelta).toBe(40);

    const r3 = evaluateShelfInspectorAnswer(true, false, r2.nextStreak, 30);
    expect(r3.correct).toBe(false);
    expect(r3.nextStreak).toBe(0);
    expect(r3.pointsDelta).toBe(0);
  });
});
