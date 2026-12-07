import {
  MR_231_0253_21_SOURCE,
  PRODUCT_NUTRITION_BY_ID,
} from "../core/nutrition";
import { LEARN_MODULES } from "./curriculum";
import type {
  BuildPlateStep,
  CompareLabelsStep,
  FactStep,
  FindExtraStep,
  LearnModule,
  LearnProgress,
  LessonStep,
  ModuleId,
  PlateNutritionResult,
} from "./types";

export const LEARN_STORAGE_KEY = "x5.learn.v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createInitialProgress(): LearnProgress {
  return {
    version: 1,
    completedStepIds: [],
    completedModuleIds: [],
    currentModuleId: null,
    currentStepIndex: 0,
    shelfGameBestScore: 0,
    shelfGamePlays: 0,
    rescueGameBestStars: 0,
    rescueGameBestScore: 0,
    rescueGamePlays: 0,
    updatedAt: Date.now(),
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // restricted storage
  }
  return null;
}

export function loadLearnProgress(storage: StorageLike | null = getDefaultStorage()): LearnProgress {
  const fallback = createInitialProgress();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(LEARN_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LearnProgress>;
    const validStepIds = new Set(LEARN_MODULES.flatMap((m) => m.steps.map((s) => s.id)));
    const validModuleIds = new Set<ModuleId>(LEARN_MODULES.map((m) => m.id));

    const completedStepIds = Array.isArray(parsed.completedStepIds)
      ? Array.from(new Set(parsed.completedStepIds.filter((id) => validStepIds.has(String(id)))))
      : [];

    const completedModuleIds = computeCompletedModules(completedStepIds);

    const currentModuleId =
      parsed.currentModuleId && validModuleIds.has(parsed.currentModuleId)
        ? parsed.currentModuleId
        : null;

    const currentModule = currentModuleId ? getModuleById(currentModuleId) : null;
    const maxStepIdx = currentModule ? Math.max(0, currentModule.steps.length - 1) : 0;
    const currentStepIndex =
      typeof parsed.currentStepIndex === "number" && Number.isFinite(parsed.currentStepIndex)
        ? Math.max(0, Math.min(maxStepIdx, Math.floor(parsed.currentStepIndex)))
        : 0;

    return {
      version: 1,
      completedStepIds,
      completedModuleIds,
      currentModuleId,
      currentStepIndex,
      shelfGameBestScore:
        typeof parsed.shelfGameBestScore === "number" && parsed.shelfGameBestScore > 0
          ? Math.round(parsed.shelfGameBestScore)
          : 0,
      shelfGamePlays:
        typeof parsed.shelfGamePlays === "number" && parsed.shelfGamePlays > 0
          ? Math.round(parsed.shelfGamePlays)
          : 0,
      rescueGameBestStars:
        typeof parsed.rescueGameBestStars === "number" && parsed.rescueGameBestStars > 0
          ? Math.min(5, Math.round(parsed.rescueGameBestStars))
          : 0,
      rescueGameBestScore:
        typeof parsed.rescueGameBestScore === "number" && parsed.rescueGameBestScore > 0
          ? Math.round(parsed.rescueGameBestScore)
          : 0,
      rescueGamePlays:
        typeof parsed.rescueGamePlays === "number" && parsed.rescueGamePlays > 0
          ? Math.round(parsed.rescueGamePlays)
          : 0,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return fallback;
  }
}

export function saveLearnProgress(
  progress: LearnProgress,
  storage: StorageLike | null = getDefaultStorage(),
): LearnProgress {
  const next: LearnProgress = {
    ...progress,
    version: 1,
    completedStepIds: Array.from(new Set(progress.completedStepIds)),
    completedModuleIds: computeCompletedModules(progress.completedStepIds),
    updatedAt: Date.now(),
  };
  if (storage) {
    try {
      storage.setItem(LEARN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export function resetLearnProgress(storage: StorageLike | null = getDefaultStorage()): LearnProgress {
  if (storage) {
    try {
      storage.removeItem(LEARN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return createInitialProgress();
}

export function getModuleById(id: ModuleId): LearnModule | undefined {
  return LEARN_MODULES.find((m) => m.id === id);
}

export function computeCompletedModules(completedStepIds: string[]): ModuleId[] {
  const doneSet = new Set(completedStepIds);
  return LEARN_MODULES.filter((mod) => mod.steps.every((s) => doneSet.has(s.id))).map((m) => m.id);
}

export function isModuleCompleted(progress: LearnProgress, moduleId: ModuleId): boolean {
  const mod = getModuleById(moduleId);
  if (!mod) return false;
  const doneSet = new Set(progress.completedStepIds);
  return mod.steps.every((s) => doneSet.has(s.id));
}

export function isGameUnlocked(progress: LearnProgress): boolean {
  return isModuleCompleted(progress, "nutrition") && isModuleCompleted(progress, "labels");
}

export function isAcademyCompleted(progress: LearnProgress): boolean {
  return LEARN_MODULES.every((m) => isModuleCompleted(progress, m.id));
}

export function getModuleProgressStats(progress: LearnProgress, moduleId: ModuleId): {
  done: number;
  total: number;
  pct: number;
} {
  const mod = getModuleById(moduleId);
  if (!mod) return { done: 0, total: 0, pct: 0 };
  const doneSet = new Set(progress.completedStepIds);
  const done = mod.steps.filter((s) => doneSet.has(s.id)).length;
  const total = mod.steps.length;
  return {
    done,
    total,
    pct: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export function markStepCompleted(
  progress: LearnProgress,
  step: LessonStep,
  storage: StorageLike | null = getDefaultStorage(),
): {
  progress: LearnProgress;
  newlyCompletedModule: boolean;
  newlyUnlockedGame: boolean;
} {
  const wasModuleDone = isModuleCompleted(progress, step.moduleId);
  const wasGameUnlocked = isGameUnlocked(progress);

  const nextStepIds = progress.completedStepIds.includes(step.id)
    ? progress.completedStepIds
    : [...progress.completedStepIds, step.id];

  const saved = saveLearnProgress(
    {
      ...progress,
      completedStepIds: nextStepIds,
    },
    storage,
  );

  const isModuleNowDone = isModuleCompleted(saved, step.moduleId);
  const isGameNowUnlocked = isGameUnlocked(saved);

  return {
    progress: saved,
    newlyCompletedModule: !wasModuleDone && isModuleNowDone,
    newlyUnlockedGame: !wasGameUnlocked && isGameNowUnlocked,
  };
}

export function checkFactAnswer(step: FactStep, optionId: string): boolean {
  return step.correctOptionId === optionId;
}

export function checkFindExtraAnswer(step: FindExtraStep, ingredientId: string): boolean {
  return step.extraIngredientId === ingredientId;
}

export function checkCompareLabelsAnswer(step: CompareLabelsStep, labelId: string): boolean {
  return step.correctLabelId === labelId;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function calculatePlateNutrition(
  step: BuildPlateStep,
  selectedFoodIds: string[],
): PlateNutritionResult {
  const uniqueIds = Array.from(new Set(selectedFoodIds));
  const selectedFoods = uniqueIds
    .map((id) => step.foods.find((f) => f.id === id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  let totalGrams = 0;
  let totalKcal = 0;
  let totalProteinG = 0;
  let totalFatG = 0;
  let totalCarbsG = 0;

  for (const food of selectedFoods) {
    const nut = PRODUCT_NUTRITION_BY_ID[food.nutritionId];
    if (!nut) continue;
    const factor = food.portionGrams / 100;
    totalGrams += food.portionGrams;
    totalKcal += nut.kcalPer100g * factor;
    totalProteinG += nut.proteinPer100g * factor;
    totalFatG += nut.fatPer100g * factor;
    totalCarbsG += nut.carbsPer100g * factor;
  }

  const macroKcal =
    totalProteinG * MR_231_0253_21_SOURCE.kcalPerGram.protein +
    totalFatG * MR_231_0253_21_SOURCE.kcalPerGram.fat +
    totalCarbsG * MR_231_0253_21_SOURCE.kcalPerGram.carbs;

  const energySharePct =
    macroKcal > 0
      ? {
          protein: Math.round(
            ((totalProteinG * MR_231_0253_21_SOURCE.kcalPerGram.protein) / macroKcal) * 100,
          ),
          fat: Math.round(
            ((totalFatG * MR_231_0253_21_SOURCE.kcalPerGram.fat) / macroKcal) * 100,
          ),
          carbs: Math.round(
            ((totalCarbsG * MR_231_0253_21_SOURCE.kcalPerGram.carbs) / macroKcal) * 100,
          ),
        }
      : { protein: 0, fat: 0, carbs: 0 };

  const roundedKcal = Math.round(totalKcal);
  const dailyCoveragePct =
    step.target.referenceDailyKcal > 0
      ? Math.round((totalKcal / step.target.referenceDailyKcal) * 100)
      : 0;

  const issues: string[] = [];
  if (selectedFoods.length < step.target.minItems) {
    issues.push(`Добавь минимум ${step.target.minItems} продукта в тарелку.`);
  }
  if (selectedFoods.length > step.target.maxItems) {
    issues.push(`Убери лишнее: максимум ${step.target.maxItems} продуктов.`);
  }
  if (roundedKcal < step.target.minKcal) {
    issues.push(`Маловато энергии (${roundedKcal} ккал): цель от ${step.target.minKcal} ккал.`);
  }
  if (roundedKcal > step.target.maxKcal) {
    issues.push(`Слишком калорийно (${roundedKcal} ккал): цель до ${step.target.maxKcal} ккал.`);
  }
  if (selectedFoods.length > 0 && energySharePct.protein < step.target.minProteinSharePct) {
    issues.push(
      `Низкая доля белка (${energySharePct.protein}%): нужно не ниже ${step.target.minProteinSharePct}%.`,
    );
  }
  if (selectedFoods.length > 0 && energySharePct.fat > step.target.maxFatSharePct) {
    issues.push(
      `Слишком высокая доля жиров (${energySharePct.fat}%): цель не выше ${step.target.maxFatSharePct}%.`,
    );
  }

  return {
    totalGrams: Math.round(totalGrams),
    totalKcal: roundedKcal,
    totalProteinG: round1(totalProteinG),
    totalFatG: round1(totalFatG),
    totalCarbsG: round1(totalCarbsG),
    energySharePct,
    dailyCoveragePct,
    itemCount: selectedFoods.length,
    ok: issues.length === 0,
    issues,
  };
}

export function evaluateShelfInspectorAnswer(
  isCompliant: boolean,
  userSaysCompliant: boolean,
  streak: number,
  remainingSec: number,
): {
  correct: boolean;
  pointsDelta: number;
  nextStreak: number;
} {
  const correct = isCompliant === userSaysCompliant;
  if (!correct) {
    return { correct: false, pointsDelta: 0, nextStreak: 0 };
  }
  const nextStreak = streak + 1;
  const speedBonus = remainingSec >= 35 ? 10 : remainingSec >= 15 ? 5 : 0;
  const streakBonus = Math.min(30, (nextStreak - 1) * 5);
  return {
    correct: true,
    pointsDelta: 25 + speedBonus + streakBonus,
    nextStreak,
  };
}
