import { BASKET_GOOD_ITEMS } from "../gamesEngine.js";
import type { GamePreviewSnapshot } from "./types";

export const DEFAULT_PREVIEW_SEED = 5052026;
export const DEFAULT_PREVIEW_DURATION_MS = 4800;

export type BasketDropKind = "good" | "bad" | "magnet" | "chizhik";

export interface ScriptedDropDef {
  id: string;
  kind: BasketDropKind;
  sprite: string;
  color: string;
  pts: number;
  spawnT: number;
  catchT: number;
  startX: number;
  endX: number;
  spinSpeed: number;
  phase: number;
  magnetized?: boolean;
  /** Если true — пролетает мимо корзины (уклонение от переплаты). */
  dodged?: boolean;
}

export interface EvaluatedDrop {
  id: string;
  kind: BasketDropKind;
  sprite: string;
  color: string;
  x: number;
  y: number;
  rot: number;
  scale: number;
  alpha: number;
  trail: Array<{ x: number; y: number; alpha: number }>;
  magnetPull: number;
}

export interface CatchBurst {
  id: string;
  x: number;
  y: number;
  color: string;
  label: string;
  age: number; // seconds-like normalized 0..1
  isSpecial: boolean;
  seedOffset: number;
}

export interface CaughtShelfItem {
  sprite: string;
  color: string;
  slotIndex: number;
  settle: number; // 0..1 spring settle into basket
  isChizhik?: boolean;
}

export interface BasketFrameState {
  t: number;
  basketX: number;
  basketTilt: number;
  squashX: number;
  squashY: number;
  basketBounceY: number;
  magnetStrength: number; // 0..1
  chizhikBoost: boolean;
  chizhikGlow: number; // 0..1
  combo: number;
  comboMult: number;
  score: number;
  scorePop: number; // 0..1
  comboPop: number; // 0..1
  feverGlow: number; // 0..1
  drops: EvaluatedDrop[];
  bursts: CatchBurst[];
  caughtItems: CaughtShelfItem[];
  hasHazardVisible: boolean;
  finalPoseFactor: number; // 0..1 smoothly enters hero freeze
  snapshot: GamePreviewSnapshot;
}

/** Детерминированный PRNG Mulberry32 — никаких Math.random() в превью. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(x: number): number {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutCubic(x: number): number {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutBack(x: number): number {
  const t = clamp01(x);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function goodItemBySprite(sprite: string) {
  return (
    BASKET_GOOD_ITEMS.find((it) => it.sprite === sprite) || {
      sprite,
      id: sprite,
      name: sprite,
      color: "#5faf2d",
      pts: 16,
    }
  );
}

/**
 * Скриптованный 4.8-секундный хайлайт реальной игры «Корзина доброты».
 * Набор продуктов и базовые очки берутся напрямую из BASKET_GOOD_ITEMS движка.
 */
export function buildBasketScript(seed: number = DEFAULT_PREVIEW_SEED): ScriptedDropDef[] {
  const rng = createSeededRng(seed);
  const mandarin = goodItemBySprite("mandarin");
  const milk = goodItemBySprite("milk");
  const cheese = goodItemBySprite("cheese");
  const cake = goodItemBySprite("cake");
  const tea = goodItemBySprite("tea");

  return [
    {
      id: "d-mandarin-1",
      kind: "good",
      sprite: mandarin.sprite,
      color: mandarin.color,
      pts: mandarin.pts,
      spawnT: 0.01,
      catchT: 0.20,
      startX: 0.29,
      endX: 0.29,
      spinSpeed: -1.1,
      phase: rng() * 6.28,
    },
    {
      id: "d-hazard-dodge",
      kind: "bad",
      sprite: "bad",
      color: "#e30613",
      pts: 0,
      spawnT: 0.05,
      catchT: 0.34,
      startX: 0.80,
      endX: 0.83,
      spinSpeed: 2.3,
      phase: rng() * 6.28,
      dodged: true,
    },
    {
      id: "d-milk-2",
      kind: "good",
      sprite: milk.sprite,
      color: milk.color,
      pts: milk.pts,
      spawnT: 0.14,
      catchT: 0.36,
      startX: 0.60,
      endX: 0.60,
      spinSpeed: 0.8,
      phase: rng() * 6.28,
    },
    {
      id: "d-magnet-3",
      kind: "magnet",
      sprite: "magnet",
      color: "#6366f1",
      pts: 20,
      spawnT: 0.26,
      catchT: 0.48,
      startX: 0.43,
      endX: 0.43,
      spinSpeed: -0.9,
      phase: rng() * 6.28,
    },
    {
      id: "d-apple-4",
      kind: "good",
      sprite: "apple",
      color: "#5faf2d",
      pts: 18,
      spawnT: 0.36,
      catchT: 0.58,
      startX: 0.20,
      endX: 0.46,
      spinSpeed: 1.4,
      phase: rng() * 6.28,
      magnetized: true,
    },
    {
      id: "d-cheese-5",
      kind: "good",
      sprite: cheese.sprite,
      color: cheese.color,
      pts: cheese.pts,
      spawnT: 0.41,
      catchT: 0.63,
      startX: 0.78,
      endX: 0.52,
      spinSpeed: -1.3,
      phase: rng() * 6.28,
      magnetized: true,
    },
    {
      id: "d-chizhik-6",
      kind: "chizhik",
      sprite: "chizhik",
      color: "#eab308",
      pts: 35,
      spawnT: 0.50,
      catchT: 0.72,
      startX: 0.55,
      endX: 0.51,
      spinSpeed: 1.6,
      phase: rng() * 6.28,
      magnetized: true,
    },
    {
      id: "d-cake-7",
      kind: "good",
      sprite: cake.sprite,
      color: cake.color,
      pts: cake.pts,
      spawnT: 0.55,
      catchT: 0.78,
      startX: 0.32,
      endX: 0.50,
      spinSpeed: 0.9,
      phase: rng() * 6.28,
      magnetized: true,
    },
    {
      id: "d-tea-8",
      kind: "good",
      sprite: tea.sprite,
      color: tea.color,
      pts: tea.pts,
      spawnT: 0.59,
      catchT: 0.82,
      startX: 0.68,
      endX: 0.50,
      spinSpeed: -0.9,
      phase: rng() * 6.28,
      magnetized: true,
    },
  ];
}

const BASKET_KEYFRAMES: Array<{ t: number; x: number }> = [
  { t: 0.0, x: 0.50 },
  { t: 0.20, x: 0.29 },
  { t: 0.36, x: 0.60 },
  { t: 0.48, x: 0.43 },
  { t: 0.58, x: 0.46 },
  { t: 0.63, x: 0.52 },
  { t: 0.72, x: 0.51 },
  { t: 0.82, x: 0.50 },
  { t: 1.0, x: 0.50 },
];

function sampleBasketTrack(t: number): { x: number; vx: number } {
  const ct = clamp01(t);
  for (let i = 0; i < BASKET_KEYFRAMES.length - 1; i++) {
    const k0 = BASKET_KEYFRAMES[i];
    const k1 = BASKET_KEYFRAMES[i + 1];
    if (ct >= k0.t && ct <= k1.t) {
      const span = Math.max(0.0001, k1.t - k0.t);
      const u = (ct - k0.t) / span;
      const e = easeInOutCubic(u);
      const x = k0.x + (k1.x - k0.x) * e;
      // derivative of easeInOutCubic for realistic basket tilt
      const de = u < 0.5 ? 12 * u * u : 12 * (1 - u) * (1 - u);
      const vx = ((k1.x - k0.x) / span) * de;
      return { x, vx };
    }
  }
  return { x: 0.5, vx: 0 };
}

function previewComboMultiplier(combo: number): number {
  if (combo >= 5) return 3;
  if (combo >= 3) return 2;
  return 1;
}

/**
 * Чистая детерминированная функция оценки кадра сценария в момент t ∈ [0..1].
 * Гарантирует побитово предсказуемый финальный кадр (t = 1) и воспроизводимую серию кадров.
 */
export function evaluateBasketScenario(
  tRaw: number,
  seed: number = DEFAULT_PREVIEW_SEED,
): BasketFrameState {
  const t = clamp01(tRaw);
  const script = buildBasketScript(seed);
  const track = sampleBasketTrack(t);
  const basketX = track.x;
  const basketTilt = Math.max(-0.18, Math.min(0.18, track.vx * 0.055));

  let score = 0;
  let combo = 0;
  let chizhikBoost = false;
  let magnetStartT = -1;
  let chizhikStartT = -1;
  let lastCatchDelta = 999;
  let lastComboUpDelta = 999;
  let prevMult = 1;

  const drops: EvaluatedDrop[] = [];
  const bursts: CatchBurst[] = [];
  const caughtItems: CaughtShelfItem[] = [];
  let hasHazardVisible = false;

  script.forEach((def, idx) => {
    if (def.dodged) {
      // Переплата пролетает и уходит за нижнюю границу к t = 0.42 — в финальном кадре мусора нет.
      const exitT = def.catchT + 0.08;
      if (t >= def.spawnT && t <= exitT) {
        const u = (t - def.spawnT) / (exitT - def.spawnT);
        const y = -0.14 + u * 1.28;
        const x = def.startX + (def.endX - def.startX) * u + Math.sin(u * Math.PI * 2) * 0.012;
        if (y >= -0.05 && y <= 1.05) hasHazardVisible = true;
        drops.push({
          id: def.id,
          kind: def.kind,
          sprite: def.sprite,
          color: def.color,
          x,
          y,
          rot: def.phase + u * def.spinSpeed * Math.PI,
          scale: 0.94,
          alpha: u > 0.82 ? clamp01((1 - u) / 0.18) : 1,
          trail: [],
          magnetPull: 0,
        });
      }
      return;
    }

    if (t >= def.catchT) {
      const delta = t - def.catchT;
      if (delta < lastCatchDelta) lastCatchDelta = delta;

      let label = `+${def.pts}`;
      let isSpecial = false;

      if (def.kind === "magnet") {
        magnetStartT = def.catchT;
        score += def.pts;
        label = "МАГНИТ";
        isSpecial = true;
      } else if (def.kind === "chizhik") {
        chizhikBoost = true;
        chizhikStartT = def.catchT;
        combo += 1;
        score += def.pts;
        label = "ЧИЖИК ×1.1";
        isSpecial = true;
      } else {
        combo += 1;
        const mult = previewComboMultiplier(combo);
        const add = Math.round(def.pts * mult * (chizhikBoost ? 1.1 : 1));
        score += add;
        label = mult > 1 ? `+${add} ×${mult}` : `+${add}`;
        if (mult > prevMult) {
          prevMult = mult;
          if (delta < lastComboUpDelta) lastComboUpDelta = delta;
        }
      }

      if (def.kind === "good" || def.kind === "chizhik") {
        caughtItems.push({
          sprite: def.sprite,
          color: def.color,
          slotIndex: caughtItems.length,
          settle: easeOutBack(clamp01(delta / 0.11)),
          isChizhik: def.kind === "chizhik",
        });
      }

      const burstDur = 0.16;
      if (delta <= burstDur) {
        bursts.push({
          id: def.id,
          x: def.endX,
          y: 0.72,
          color: def.color,
          label,
          age: delta / burstDur,
          isSpecial,
          seedOffset: idx * 97 + seed,
        });
      }
      return;
    }

    if (t >= def.spawnT && t < def.catchT) {
      const u = (t - def.spawnT) / (def.catchT - def.spawnT);
      // Гравитационное ускорение + магнитная дуга при активном магните
      const yBase = -0.14 + (0.74 - -0.14) * (0.28 * u + 0.72 * u * u);
      const pull = def.magnetized ? Math.pow(clamp01((u - 0.25) / 0.75), 1.65) : 0;
      const x = def.startX + (def.endX - def.startX) * easeInOutCubic(pull);
      const y = yBase;

      const trail: Array<{ x: number; y: number; alpha: number }> = [];
      for (let k = 1; k <= 3; k++) {
        const ut = Math.max(0, u - k * 0.045);
        const pt = def.magnetized ? Math.pow(clamp01((ut - 0.25) / 0.75), 1.65) : 0;
        const tx = def.startX + (def.endX - def.startX) * easeInOutCubic(pt);
        const ty = -0.14 + (0.74 - -0.14) * (0.28 * ut + 0.72 * ut * ut);
        trail.push({ x: tx, y: ty, alpha: (0.28 / k) * (0.5 + 0.5 * pull) });
      }

      drops.push({
        id: def.id,
        kind: def.kind,
        sprite: def.sprite,
        color: def.color,
        x,
        y,
        rot: def.phase + u * def.spinSpeed * Math.PI * 0.85,
        scale: 0.92 + 0.12 * u,
        alpha: clamp01(u / 0.1),
        trail,
        magnetPull: pull,
      });
    }
  });

  // Пружинный squash & stretch корзины при поимке
  let squashX = 1;
  let squashY = 1;
  let basketBounceY = 0;
  if (lastCatchDelta < 0.14) {
    const p = lastCatchDelta / 0.14;
    const damp = Math.exp(-p * 5.2) * Math.sin(p * Math.PI * 2.2);
    squashX = 1 + damp * 0.16;
    squashY = 1 - damp * 0.14;
    basketBounceY = Math.max(0, damp) * 6;
  }

  const magnetStrength =
    magnetStartT >= 0 && t >= magnetStartT && t <= 0.86
      ? t > 0.78
        ? clamp01((0.86 - t) / 0.08)
        : clamp01((t - magnetStartT) / 0.04)
      : 0;

  const chizhikGlow = chizhikStartT >= 0 ? clamp01((t - chizhikStartT) / 0.08) : 0;
  const comboMult = previewComboMultiplier(combo);
  const feverGlow = comboMult >= 3 ? clamp01((t - 0.68) / 0.14) : 0;
  const scorePop = lastCatchDelta < 0.09 ? 1 - lastCatchDelta / 0.09 : 0;
  const comboPop = lastComboUpDelta < 0.14 ? 1 - lastComboUpDelta / 0.14 : 0;
  const finalPoseFactor = clamp01((t - 0.84) / 0.14);

  const snapshot: GamePreviewSnapshot = {
    t,
    score,
    combo,
    comboMult,
    chizhikBoost,
    magnetActive: magnetStrength > 0.05,
    caughtCount: caughtItems.length,
    caughtSprites: caughtItems.map((c) => c.sprite),
    basketX,
    basketTilt,
    hasHazardVisible,
  };

  return {
    t,
    basketX,
    basketTilt,
    squashX,
    squashY,
    basketBounceY,
    magnetStrength,
    chizhikBoost,
    chizhikGlow,
    combo,
    comboMult,
    score,
    scorePop,
    comboPop,
    feverGlow,
    drops,
    bursts,
    caughtItems,
    hasHazardVisible,
    finalPoseFactor,
    snapshot,
  };
}
