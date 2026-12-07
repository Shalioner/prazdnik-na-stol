export type MascotId = "squirrel" | "hedgehog";
export type MascotPose = "neutral-front" | "neutral-34" | "jump-wave" | "hand-heart";

export type ModuleId = "nutrition" | "labels" | "hidden_hunger" | "smart_shelf";

export interface SourceRef {
  code: string;
  title: string;
  clause: string;
  url: string;
}

export interface StepBase {
  id: string;
  moduleId: ModuleId;
  title: string;
  teacher: MascotId;
  introSpeech: string;
  successSpeech: string;
  hintSpeech: string;
  source: SourceRef;
  disclaimer?: string;
}

export interface FactOption {
  id: string;
  label: string;
}

export interface FactStep extends StepBase {
  kind: "fact";
  facts: string[];
  question: string;
  options: FactOption[];
  correctOptionId: string;
  explanation: string;
}

export interface IngredientToken {
  id: string;
  label: string;
}

export interface FindExtraStep extends StepBase {
  kind: "find_extra";
  productTitle: string;
  productSubtitle: string;
  taskPrompt: string;
  ingredients: IngredientToken[];
  extraIngredientId: string;
  explanation: string;
}

export interface PlateFoodOption {
  id: string;
  nutritionId: string;
  name: string;
  portionGrams: number;
  portionLabel: string;
  group: "protein" | "carbs" | "veggies" | "fat";
}

export interface PlateTarget {
  minKcal: number;
  maxKcal: number;
  minProteinSharePct: number;
  maxFatSharePct: number;
  minItems: number;
  maxItems: number;
  referenceDailyKcal: number;
  referenceLabel: string;
}

export interface BuildPlateStep extends StepBase {
  kind: "build_plate";
  taskPrompt: string;
  foods: PlateFoodOption[];
  target: PlateTarget;
  explanation: string;
}

export interface LabelCardSpec {
  id: string;
  title: string;
  producerNote: string;
  categoryBadge?: string;
  composition: string;
  metaRows: { label: string; value: string }[];
}

export interface CompareLabelsStep extends StepBase {
  kind: "compare_labels";
  taskPrompt: string;
  labels: [LabelCardSpec, LabelCardSpec];
  correctLabelId: string;
  explanation: string;
}

export type LessonStep = FactStep | FindExtraStep | BuildPlateStep | CompareLabelsStep;

export interface LearnModule {
  id: ModuleId;
  title: string;
  subtitle: string;
  leadTeacher: MascotId;
  steps: LessonStep[];
}

export interface PlateNutritionResult {
  totalGrams: number;
  totalKcal: number;
  totalProteinG: number;
  totalFatG: number;
  totalCarbsG: number;
  energySharePct: {
    protein: number;
    fat: number;
    carbs: number;
  };
  dailyCoveragePct: number;
  itemCount: number;
  ok: boolean;
  issues: string[];
}

export interface LearnProgress {
  version: 1;
  completedStepIds: string[];
  completedModuleIds: ModuleId[];
  currentModuleId: ModuleId | null;
  currentStepIndex: number;
  shelfGameBestScore: number;
  shelfGamePlays: number;
  rescueGameBestStars: number;
  rescueGameBestScore: number;
  rescueGamePlays: number;
  updatedAt: number;
}

export interface ShelfCase {
  id: string;
  productTitle: string;
  producerNote: string;
  categoryLine: string;
  composition: string;
  isCompliant: boolean;
  verdictTitle: string;
  explanation: string;
  source: SourceRef;
}
