/* X5 · Выручаем — «Корзина доброты» Studio-Isometric Diorama Game & Live Preview
   Blender Cycles isometric diorama + Drinkit-grade studio food atlas + seamless
   2-layer basket + D motion trails / hit-stop / combo bubble + B reactive mascot. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoBasketLayer,
  drawIsoComboBubble,
  drawIsoItem,
  drawIsoMotionTrail,
  drawIsoShadow,
  drawWindowSunbeams,
  preloadIsoBundle,
  spawnIsoBurst,
  spawnIsoFloat,
  stepAndDrawIsoFX,
  stepIsoFXOnly,
  type IsoFloatPill,
  type IsoItemKey,
  type IsoOutlineKind,
  type IsoParticle,
  type IsoShockRing,
  type MascotPose,
} from "./isoAssets";
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

export interface BasketGoodItem {
  sprite: IsoItemKey;
  id: string;
  name: string;
  color: string;
  pts: number;
}

export const BASKET_GOOD_ITEMS: BasketGoodItem[] = [
  { sprite: "mandarin", id: "apples", name: "Мандарины и яблоки X5", color: "#ff8c1a", pts: 15 },
  { sprite: "milk", id: "cream", name: "Молоко «Станция Молочная»", color: "#0284c7", pts: 16 },
  { sprite: "chicken", id: "chicken", name: "Филе куриной грудки", color: "#d97724", pts: 18 },
  { sprite: "cheese", id: "tvorog", name: "Сыр и творог X5", color: "#f59e0b", pts: 15 },
  { sprite: "tea", id: "flour", name: "Чай и выпечка к столу", color: "#3fa535", pts: 16 },
  { sprite: "cake", id: "apples", name: "Праздничный десерт", color: "#e30613", pts: 20 },
  { sprite: "bread", id: "bread", name: "Хлеб свежей выпечки", color: "#d97724", pts: 15 },
  { sprite: "apple", id: "apples", name: "Сочные яблоки X5", color: "#e11d48", pts: 15 },
];

interface DropTrailSample {
  x: number;
  y: number;
  rot: number;
}

interface DropEntity {
  x: number;
  y: number;
  vy: number;
  rot: number;
  vrot: number;
  kind: "good" | "bad" | "magnet" | "chizhik";
  item: BasketGoodItem;
  scale?: number;
  nearMissed?: boolean;
  trail: DropTrailSample[];
}

interface NestledItem {
  sprite: IsoItemKey;
  slotX: number;
  slotY: number;
  rot: number;
  age: number;
  life: number;
}

interface BasketVisualState {
  bx: number;
  prevBx: number;
  tilt: number;
  squash: number;
  squashVel: number;
  cheerTimer: number;
  hurtTimer: number;
  comboFlash: number;
  flashGold: number;
  flashGreen: number;
  comboBubbleText: string;
  comboBubbleTimer: number;
  mascotTag: string;
  mascotTagTone: "green" | "gold" | "red";
  mascotTagTimer: number;
  camKick: number;
  magnet: number;
  combo: number;
  score: number;
  chizhik: boolean;
  nestled: NestledItem[];
}

function drawDioramaScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mode: "game" | "preview",
  state: BasketVisualState,
  drops: DropEntity[],
  particles: IsoParticle[],
  rings: IsoShockRing[],
  floats: IsoFloatPill[],
  timeSec: number,
  gender: string,
  shakeX: number,
  shakeY: number,
  flashBad: number,
  onAssetReady?: () => void,
): void {
  const isGame = mode === "game";
  const floorY = isGame ? h - 76 : h * 0.79;
  const basketY = isGame ? h - 102 : h * 0.695;
  const basketSize = isGame ? 156 : Math.min(110, h * 0.56);
  const itemSize = isGame ? 82 : Math.min(56, h * 0.30);

  ctx.save();
  if (state.camKick > 0.001) {
    const z = 1 + state.camKick * 0.026;
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(z, z);
    ctx.translate(-w * 0.5, -h * 0.5);
  }
  if (shakeX || shakeY) ctx.translate(shakeX, shakeY);

  // 1. Cached Blender Cycles Isometric Diorama Backdrop
  drawCachedBackdrop(
    ctx,
    isGame ? "shopStage" : "shopCard",
    w,
    h,
    0.5,
    isGame ? 0.50 : 0.48,
    "#eef5e9",
    onAssetReady,
  );

  // Fever golden sunlit wash & combo flash
  const fever = state.combo >= 10;
  if (fever || state.comboFlash > 0 || state.flashGold > 0) {
    const auraAlpha =
      (fever ? 0.14 + 0.05 * Math.sin(timeSec * 5) : 0) +
      state.comboFlash * 0.14 +
      state.flashGold * 0.22;
    const fg = ctx.createRadialGradient(w * 0.46, h * 0.50, 20, w * 0.46, h * 0.50, Math.max(w, h) * 0.68);
    fg.addColorStop(0, `rgba(255, 224, 102, ${Math.min(0.42, auraAlpha * 1.15).toFixed(3)})`);
    fg.addColorStop(0.65, `rgba(120, 218, 66, ${(auraAlpha * 0.46).toFixed(3)})`);
    fg.addColorStop(1, "rgba(255, 224, 102, 0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Soft dynamic window sunbeams + floating dust motes
  drawWindowSunbeams(ctx, w, h, timeSec, isGame ? 0.90 : 0.76);

  // 3. Dynamic Floor Shadows & pulsing hazard danger rings
  for (const d of drops) {
    const normH = Math.max(0, Math.min(1, (floorY - d.y) / (floorY + 24)));
    const sRadius = (isGame ? 31 : 20) * (1.24 - normH * 0.50);
    const sAlpha = Math.max(0.08, (1 - normH) * 0.36);
    const tint = d.kind === "bad" ? "175, 16, 28" : d.kind === "magnet" ? "55, 65, 195" : "36, 28, 16";
    drawIsoShadow(ctx, d.x, floorY + 2, sRadius, sRadius * 0.37, sAlpha, tint);

    if (d.kind === "bad") {
      ctx.save();
      ctx.translate(d.x, floorY + 2);
      ctx.scale(1, 0.37);
      ctx.strokeStyle = `rgba(227, 6, 19, ${(0.28 + 0.28 * (1 - normH) * (0.6 + 0.4 * Math.sin(timeSec * 12))).toFixed(3)})`;
      ctx.lineWidth = isGame ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, sRadius * 0.94, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  const mascotX = isGame ? w * 0.84 : w * 0.845;
  const mascotY = isGame ? h * 0.58 : h * 0.61;
  const mascotH = isGame ? 124 : Math.min(82, h * 0.44);

  const drawSingleDrop = (d: DropEntity) => {
    const normH = Math.max(0, Math.min(1, (floorY - d.y) / (floorY + 24)));
    const depthScale = 0.89 + 0.16 * (1 - normH);
    const key: IsoItemKey =
      d.kind === "bad" ? "bad" : d.kind === "magnet" ? "magnet" : d.kind === "chizhik" ? "chizhik" : d.item.sprite;
    const sz = itemSize * depthScale * (d.scale ?? (d.kind === "bad" ? 1.0 : d.kind === "good" ? 1.0 : 1.07));
    const outline: IsoOutlineKind =
      d.kind === "bad" ? "red" : d.kind === "chizhik" ? "gold" : d.kind === "magnet" ? "indigo" : "soft";

    // Velocity-stretched motion blur trail & crisp speed lines (D)
    drawIsoMotionTrail(ctx, d.trail, key, sz, d.kind, d.vy, onAssetReady);

    // Subtle vivid halo behind powerups & hazard
    if (d.kind === "bad" || d.kind === "chizhik" || d.kind === "magnet") {
      ctx.save();
      const glowCol =
        d.kind === "bad"
          ? "rgba(227, 6, 19, 0.34)"
          : d.kind === "chizhik"
            ? "rgba(250, 204, 21, 0.48)"
            : "rgba(99, 102, 241, 0.42)";
      const rGlow = sz * (0.58 + 0.07 * Math.sin(timeSec * 9));
      const g = ctx.createRadialGradient(d.x, d.y, sz * 0.12, d.x, d.y, rGlow);
      g.addColorStop(0, glowCol);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(d.x, d.y, rGlow, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawIsoItem(ctx, key, d.x, d.y, sz, {
      rot: d.rot * 0.36,
      outline,
      onReady: onAssetReady,
    });
  };

  // 4. Back-depth drops (behind mascot plane)
  for (const d of drops) {
    if (d.y < mascotY + mascotH * 0.16) drawSingleDrop(d);
  }

  // 5. Reactive Defringed Plush 3D Mascot grounded beside checkout counter (B)
  const pose: MascotPose =
    state.hurtTimer > 0
      ? "wince"
      : fever && state.cheerTimer <= 0
        ? "heart"
        : state.cheerTimer > 0
          ? "cheer"
          : "idle";
  const hop =
    state.hurtTimer > 0
      ? 0
      : state.cheerTimer > 0
        ? Math.abs(Math.sin(timeSec * 14)) * (isGame ? 12 : 8)
        : Math.sin(timeSec * 2.6) * 2.0;
  const lookTilt =
    state.hurtTimer > 0
      ? -0.08
      : Math.max(-0.07, Math.min(0.07, ((state.bx - mascotX) / w) * 0.11));
  drawIntegratedMascot(ctx, gender, pose, mascotX, mascotY, mascotH, {
    rot: lookTilt,
    hop,
    shadowAlpha: 0.26,
    wincePhase: state.hurtTimer,
    sparkle: state.cheerTimer > 0 ? Math.min(1, state.cheerTimer) : fever ? 0.9 : 0,
    timeSec,
    reactionText: state.mascotTagTimer > 0 ? state.mascotTag : undefined,
    reactionTone: state.mascotTagTone,
    canvasWidth: w,
    onReady: onAssetReady,
  });

  // 6. Isometric Basket: Ground Shadow + Aura + Back Shell + Nestled Studio Products + Front Shell
  const squashScaleX = 1 + state.squash * 0.15;
  const squashScaleY = 1 - state.squash * 0.13;
  const magnetOn = state.magnet > 0;

  drawIsoShadow(
    ctx,
    state.bx,
    floorY + 3,
    basketSize * 0.44 * squashScaleX,
    basketSize * 0.155,
    0.31,
    magnetOn ? "38, 42, 145" : "24, 48, 18",
  );

  if (magnetOn || fever || state.combo >= 5) {
    const ringCol = magnetOn ? "99, 102, 241" : fever ? "245, 158, 11" : "63, 165, 53";
    const pulse = 1 + 0.065 * Math.sin(timeSec * (magnetOn ? 10 : 6));
    ctx.save();
    ctx.translate(state.bx, floorY + 2);
    ctx.scale(1, 0.37);
    ctx.strokeStyle = `rgba(${ringCol}, ${(0.56 + 0.22 * Math.sin(timeSec * 7)).toFixed(3)})`;
    ctx.lineWidth = isGame ? 3.8 : 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, basketSize * 0.54 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (magnetOn) {
    ctx.save();
    for (const d of drops) {
      if (d.kind === "bad" || d.y < h * 0.14) continue;
      ctx.strokeStyle = `rgba(99, 102, 241, ${(0.34 + 0.22 * Math.sin(timeSec * 14)).toFixed(3)})`;
      ctx.lineWidth = isGame ? 2.6 : 1.7;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.quadraticCurveTo((d.x + state.bx) / 2, Math.min(d.y, basketY) - 24, state.bx, basketY - 12);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(state.bx, basketY);
  ctx.rotate(state.tilt);
  ctx.scale(squashScaleX, squashScaleY);
  const hasIsoBasket = drawIsoBasketLayer(ctx, magnetOn, "back", 0, 0, basketSize, onAssetReady);

  for (const n of state.nestled) {
    const settle = n.age < 0.22 ? Math.sin((n.age / 0.22) * Math.PI) * (isGame ? 16 : 10) : 0;
    const fade = n.age > n.life - 0.3 ? Math.max(0, (n.life - n.age) / 0.3) : 1;
    const nx = n.slotX * basketSize * 0.20;
    const ny = -basketSize * 0.13 + n.slotY * basketSize * 0.06 - settle;
    drawIsoItem(ctx, n.sprite, nx, ny, basketSize * 0.36, {
      rot: n.rot,
      alpha: fade,
      outline: "soft",
      onReady: onAssetReady,
    });
  }

  if (hasIsoBasket) {
    drawIsoBasketLayer(ctx, magnetOn, "front", 0, 0, basketSize, onAssetReady);
  } else {
    const bw = basketSize * 0.44;
    const bh = basketSize * 0.22;
    const bg = ctx.createLinearGradient(0, -bh, 0, bh);
    bg.addColorStop(0, magnetOn ? "#6366f1" : "#64c932");
    bg.addColorStop(1, magnetOn ? "#3730a3" : "#2f7a16");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(-bw, -bh, bw * 2, bh * 2, 14);
    ctx.fill();
  }

  if (magnetOn && isGame) {
    const frac = Math.max(0, Math.min(1, state.magnet / 6));
    ctx.strokeStyle = "#6366f1";
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, basketSize * 0.49, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * frac);
    ctx.stroke();
  }
  ctx.restore();

  // 7. Foreground drops (in front of mascot plane)
  for (const d of drops) {
    if (d.y >= mascotY + mascotH * 0.16) drawSingleDrop(d);
  }

  // 8. Particles, Shockwave Rings & Tactile Score Pills
  stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

  // 9. Dynamic «КОМБО ×N!» Bubble directly above basket (D)
  const mult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
  const showBubble = state.comboBubbleTimer > 0 || mult >= 2;
  if (showBubble) {
    const label = state.comboBubbleTimer > 0 && state.comboBubbleText
      ? state.comboBubbleText
      : `КОМБО ×${mult}!`;
    const isGold = mult >= 3 || label.includes("ЧИЖИК") || label.includes("×3");
    const isMag = label.includes("МАГНИТ");
    const popAlpha = state.comboBubbleTimer > 0 ? Math.min(1, state.comboBubbleTimer * 3.5) : 0.96;
    drawIsoComboBubble(ctx, state.bx, basketY - basketSize * 0.45, label, {
      bgTop: isGold ? "#fbbf24" : isMag ? "#6366f1" : "#3fa535",
      bgBot: isGold ? "#d97706" : isMag ? "#4338ca" : "#1f6e1a",
      fg: isGold ? "#3b1d02" : "#ffffff",
      alpha: popAlpha,
      maxW: w,
      compact: !isGame,
    });
  }

  // 10. Post-FX Edge Flashes (Green combo / Crimson damage)
  if (state.flashGreen > 0) {
    const eg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.68);
    eg.addColorStop(0, "rgba(63, 165, 53, 0)");
    eg.addColorStop(1, `rgba(63, 165, 53, ${(state.flashGreen * 0.22).toFixed(3)})`);
    ctx.fillStyle = eg;
    ctx.fillRect(0, 0, w, h);
  }
  if (flashBad > 0) {
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.65);
    vg.addColorStop(0, "rgba(227, 6, 19, 0)");
    vg.addColorStop(1, `rgba(227, 6, 19, ${(flashBad * 0.42).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  // 11. Miniature Live HUD Pill on Card Preview (bottom-right, clear of badge & replay button)
  if (!isGame && state.score > 0) {
    const label = mult > 1 ? `×${mult} · ${state.score}` : `${state.score} очк.`;
    drawFastPillBadge(
      ctx,
      w - 10,
      h - 30,
      label,
      mult >= 3 ? "rgba(245, 158, 11, 0.96)" : "rgba(255, 255, 255, 0.95)",
      mult >= 3 ? "#ffffff" : "#1d5c16",
    );
  }

  ctx.restore();
}

function advanceBasketPhysics(state: BasketVisualState, dt: number): void {
  const springK = 195;
  const damping = 16;
  state.squashVel += (-springK * state.squash - damping * state.squashVel) * dt;
  state.squash += state.squashVel * dt;
  if (Math.abs(state.squash) < 0.002 && Math.abs(state.squashVel) < 0.01) {
    state.squash = 0;
    state.squashVel = 0;
  }

  if (state.cheerTimer > 0) state.cheerTimer = Math.max(0, state.cheerTimer - dt);
  if (state.hurtTimer > 0) state.hurtTimer = Math.max(0, state.hurtTimer - dt);
  if (state.comboFlash > 0) state.comboFlash = Math.max(0, state.comboFlash - dt * 2.2);
  if (state.flashGold > 0) state.flashGold = Math.max(0, state.flashGold - dt * 2.1);
  if (state.flashGreen > 0) state.flashGreen = Math.max(0, state.flashGreen - dt * 2.4);
  if (state.comboBubbleTimer > 0) state.comboBubbleTimer = Math.max(0, state.comboBubbleTimer - dt);
  if (state.mascotTagTimer > 0) state.mascotTagTimer = Math.max(0, state.mascotTagTimer - dt);
  if (state.camKick > 0) state.camKick = Math.max(0, state.camKick - dt * 4.5);

  for (let i = state.nestled.length - 1; i >= 0; i--) {
    state.nestled[i].age += dt;
    if (state.nestled[i].age >= state.nestled[i].life) {
      state.nestled.splice(i, 1);
    }
  }
}

function pushNestled(state: BasketVisualState, sprite: IsoItemKey, slotSeed: number, life = 2.6): void {
  if (state.nestled.length >= 4) state.nestled.shift();
  const slots = [-0.66, -0.20, 0.24, 0.68];
  const slotX = slots[slotSeed % slots.length];
  state.nestled.push({
    sprite,
    slotX,
    slotY: slotSeed % 2 === 0 ? -0.35 : 0.25,
    rot: ((slotSeed % 5) - 2) * 0.09,
    age: 0,
    life,
  });
}

/* ==================== 1. PLAYABLE ISOMETRIC «КОРЗИНА ДОБРОТЫ» ==================== */

export function startIsoBasketGame(
  root: HTMLElement,
  ctxInfo: {
    gender?: string;
    onFinish: (gameId: string, score: number, won: boolean, extras?: Record<string, unknown>) => void;
  },
  sfx: {
    pickup(combo?: number): void;
    powerup(): void;
    bad(): void;
    win(): void;
    over(): void;
  },
): () => void {
  const W = 440;
  const H = 560;
  const gender = ctxInfo.gender || "male";

  preloadIsoBundle([
    "shopStage",
    "items",
    "basket",
    gender === "female" ? "squirrelIdle" : "hedgehogIdle",
    gender === "female" ? "squirrelCheer" : "hedgehogCheer",
    gender === "female" ? "squirrelHeart" : "hedgehogHeart",
  ]);

  const hud = document.createElement("div");
  hud.className = "studio-hud iso-hud";
  const canvas = document.createElement("canvas");
  canvas.className = "studio-canvas iso-stage-canvas";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = "100%";
  canvas.style.maxWidth = `${W}px`;
  canvas.style.aspectRatio = `${W} / ${H}`;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  root.append(hud, canvas);

  const MIN_X = 76;
  const MAX_X = W - 118;

  const state: BasketVisualState = {
    bx: W * 0.44,
    prevBx: W * 0.44,
    tilt: 0,
    squash: 0,
    squashVel: 0,
    cheerTimer: 0.7,
    hurtTimer: 0,
    comboFlash: 0,
    flashGold: 0,
    flashGreen: 0,
    comboBubbleText: "",
    comboBubbleTimer: 0,
    mascotTag: "",
    mascotTagTone: "green",
    mascotTagTimer: 0,
    camKick: 0,
    magnet: 0,
    combo: 0,
    score: 0,
    chizhik: false,
    nestled: [],
  };

  let targetBx = W * 0.44;
  let lives = 3;
  let timeLeft = 35;
  let maxCombo = 0;
  let shake = 0;
  let flashBad = 0;
  let hitStop = 0;
  let caughtCount = 0;
  let stopped = false;
  let elapsed = 0;
  let magnetsSpawned = 0;
  let chizhikSpawned = 0;
  let nextMagnetAt = 7.5;
  let nextChizhikAt = 10.0;
  let lastSpawnX = W * 0.44;
  let nestSlot = 0;

  const keys = { left: false, right: false };
  const drops: DropEntity[] = [];
  const particles: IsoParticle[] = [];
  const rings: IsoShockRing[] = [];
  const floats: IsoFloatPill[] = [];
  let spawnT = 0.22;
  let last = performance.now();
  let raf = 0;

  const setTarget = (clientX: number) => {
    const r = canvas.getBoundingClientRect();
    targetBx = Math.max(MIN_X, Math.min(MAX_X, ((clientX - r.left) / r.width) * W));
  };
  const onPtrDown = (e: PointerEvent) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    setTarget(e.clientX);
  };
  const onPtrMove = (e: PointerEvent) => setTarget(e.clientX);
  const onKeyD = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
  };
  const onKeyU = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
  };
  canvas.addEventListener("pointermove", onPtrMove);
  canvas.addEventListener("pointerdown", onPtrDown);
  window.addEventListener("keydown", onKeyD);
  window.addEventListener("keyup", onKeyU);

  const finish = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    const won = state.score >= 240;
    won ? sfx.win() : sfx.over();
    const drop = won ? BASKET_GOOD_ITEMS[Math.floor(Math.random() * BASKET_GOOD_ITEMS.length)] : null;
    ctxInfo.onFinish("basket", state.score, won, {
      chizhikBoost: state.chizhik,
      pantryDrop: drop ? { id: drop.id, name: drop.name, unit: "уп", category: "produce" } : null,
      summary: `Собрано ${caughtCount} продуктов (макс. комбо ×${Math.max(1, Math.min(3, 1 + Math.floor(maxCombo / 5)))})!`,
    });
  };

  let lastHudKey = "";

  const loop = (now: number) => {
    if (stopped) return;
    const rawDt = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += rawDt;

    if (hitStop > 0) {
      hitStop = Math.max(0, hitStop - rawDt);
    }
    const simDt = hitStop > 0 ? rawDt * 0.08 : rawDt;

    timeLeft -= simDt;
    if (state.magnet > 0) state.magnet = Math.max(0, state.magnet - simDt);
    if (shake > 0) shake = Math.max(0, shake - rawDt * 28);
    if (flashBad > 0) flashBad = Math.max(0, flashBad - rawDt * 2.4);

    if (keys.left) targetBx = Math.max(MIN_X, targetBx - 440 * rawDt);
    if (keys.right) targetBx = Math.min(MAX_X, targetBx + 440 * rawDt);
    state.prevBx = state.bx;
    state.bx += (targetBx - state.bx) * Math.min(1, rawDt * 18);
    state.tilt = Math.max(-0.20, Math.min(0.20, (state.bx - state.prevBx) * 0.015));

    advanceBasketPhysics(state, rawDt);

    if (timeLeft <= 0 || lives <= 0) {
      finish();
      return;
    }

    const progress = 1 - timeLeft / 35;
    spawnT -= simDt;
    if (spawnT <= 0) {
      spawnT = Math.max(0.28, 0.48 - progress * 0.16);
      const hasMagnetOnScreen = drops.some((d) => d.kind === "magnet");
      const hasChizhikOnScreen = drops.some((d) => d.kind === "chizhik");
      const canMagnet = state.magnet <= 0 && !hasMagnetOnScreen && magnetsSpawned < 2 && elapsed >= nextMagnetAt;
      const canChizhik = !state.chizhik && !hasChizhikOnScreen && chizhikSpawned < 2 && elapsed >= nextChizhikAt;

      const roll = Math.random();
      let kind: DropEntity["kind"] = "good";
      if (canMagnet && roll > 0.86) {
        kind = "magnet";
        magnetsSpawned += 1;
        nextMagnetAt = elapsed + 15.0;
      } else if (canChizhik && roll < 0.14) {
        kind = "chizhik";
        chizhikSpawned += 1;
        nextChizhikAt = elapsed + 14.0;
      } else if (roll < 0.23) {
        kind = "bad";
      }

      let sx = MIN_X + Math.random() * (MAX_X - MIN_X);
      if (Math.abs(sx - lastSpawnX) < 54) {
        sx = lastSpawnX < (MIN_X + MAX_X) / 2 ? Math.min(MAX_X, lastSpawnX + 88) : Math.max(MIN_X, lastSpawnX - 88);
      }
      lastSpawnX = sx;

      const g = BASKET_GOOD_ITEMS[Math.floor(Math.random() * BASKET_GOOD_ITEMS.length)];
      drops.push({
        x: sx,
        y: -38,
        vy: 180 + progress * 115 + Math.random() * 80,
        rot: (Math.random() - 0.5) * 0.42,
        vrot: (Math.random() - 0.5) * 1.7,
        kind,
        item: g,
        trail: [],
      });
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (simDt > 0.002) {
        d.trail.unshift({ x: d.x, y: d.y, rot: d.rot });
        if (d.trail.length > 3) d.trail.pop();
      }
      if (state.magnet > 0 && d.kind !== "bad" && d.y > 100) {
        d.x += (state.bx - d.x) * Math.min(1, simDt * 8.5);
      }
      d.y += d.vy * simDt;
      d.rot += d.vrot * simDt;

      // Near-miss dodge spice!
      if (
        d.kind === "bad" &&
        !d.nearMissed &&
        d.y >= H - 122 &&
        d.y <= H - 60 &&
        Math.abs(d.x - state.bx) >= 68 &&
        Math.abs(d.x - state.bx) < 112
      ) {
        d.nearMissed = true;
        spawnIsoBurst(particles, rings, (d.x + state.bx) / 2, H - 94, "#fb7185", 8, 130, Math.random, true);
        spawnIsoFloat(floats, d.x, d.y - 26, "УВОРОТ!", "#e30613", "#ffffff", 0.94, { minY: 46, maxX: W - 64 });
      }

      if (d.y >= H - 118 && d.y <= H - 46 && Math.abs(d.x - state.bx) < 68) {
        if (d.kind === "bad") {
          lives -= 1;
          state.combo = 0;
          shake = 14;
          hitStop = 0.055;
          flashBad = 0.78;
          state.hurtTimer = 0.75;
          state.squash = -0.36;
          state.comboBubbleTimer = 0;
          state.mascotTag = "Ой!";
          state.mascotTagTone = "red";
          state.mascotTagTimer = 0.9;
          sfx.bad();
          spawnIsoBurst(particles, rings, d.x, d.y, "#e30613", 20, 225, Math.random, true);
          spawnIsoFloat(floats, d.x, d.y - 24, "−1 ЖИЗНЬ", "#e30613", "#ffffff", 1.06, { minY: 46, maxX: W - 64 });
        } else if (d.kind === "magnet") {
          state.magnet = 6;
          hitStop = 0.048;
          state.camKick = 0.85;
          state.squash = 0.88;
          state.cheerTimer = 1.3;
          state.comboFlash = 0.9;
          state.comboBubbleText = "МАГНИТ 6с!";
          state.comboBubbleTimer = 1.35;
          state.mascotTag = "Магнит!";
          state.mascotTagTone = "green";
          state.mascotTagTimer = 1.0;
          sfx.powerup();
          spawnIsoBurst(particles, rings, d.x, d.y, "#6366f1", 22, 235, Math.random, true);
          spawnIsoFloat(floats, d.x, d.y - 24, "МАГНИТ 6с!", "#4338ca", "#ffffff", 1.08, { minY: 46, maxX: W - 64 });
        } else if (d.kind === "chizhik") {
          state.chizhik = true;
          const mult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
          const add = 35 * mult;
          state.score += add;
          state.combo += 1;
          maxCombo = Math.max(maxCombo, state.combo);
          hitStop = 0.062;
          shake = 6;
          state.camKick = 1.0;
          state.squash = 0.94;
          state.cheerTimer = 1.5;
          state.comboFlash = 1.0;
          state.flashGold = 0.9;
          state.comboBubbleText = "ЧИЖИК ×1.1!";
          state.comboBubbleTimer = 1.5;
          state.mascotTag = "×1.1!";
          state.mascotTagTone = "gold";
          state.mascotTagTimer = 1.2;
          sfx.powerup();
          spawnIsoBurst(particles, rings, d.x, d.y, "#f59e0b", 24, 245, Math.random, true);
          spawnIsoFloat(floats, d.x, d.y - 26, `ЧИЖИК +${add}!`, "#eab308", "#1f2937", 1.12, { minY: 46, maxX: W - 64 });
        } else {
          const prevMult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
          state.combo += 1;
          maxCombo = Math.max(maxCombo, state.combo);
          caughtCount += 1;
          const mult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
          const add = d.item.pts * mult;
          state.score += add;
          state.squash = 0.72;
          if (mult > prevMult || state.combo % 5 === 0) {
            hitStop = 0.045;
            state.camKick = 0.75;
            state.cheerTimer = 1.25;
            state.comboFlash = 0.9;
            state.flashGreen = mult >= 3 ? 0.55 : 0.8;
            if (mult >= 3) state.flashGold = 0.75;
            state.comboBubbleText = `КОМБО ×${mult}!`;
            state.comboBubbleTimer = 1.35;
            state.mascotTag = mult >= 3 ? "Огонь ×3!" : "Класс ×2!";
            state.mascotTagTone = mult >= 3 ? "gold" : "green";
            state.mascotTagTimer = 1.1;
          } else {
            state.cheerTimer = Math.max(state.cheerTimer, 0.35);
          }
          pushNestled(state, d.item.sprite, nestSlot++, 2.6);
          sfx.pickup(state.combo);
          spawnIsoBurst(particles, rings, d.x, d.y, d.item.color, mult > 1 ? 18 : 13, 185, Math.random, true);
          // Offset float cleanly above combo bubble when combo/powerup bubble is visible
          const bubbleShown = state.comboBubbleTimer > 0 || mult >= 2;
          if (!(mult > prevMult || state.combo % 5 === 0)) {
            spawnIsoFloat(
              floats,
              d.x,
              bubbleShown ? d.y - 62 : d.y - 24,
              mult > 1 ? `+${add} ×${mult}` : `+${add}`,
              mult >= 3 ? "#f59e0b" : mult === 2 ? "#2d8625" : "#ffffff",
              mult > 1 ? "#ffffff" : "#1d5c16",
              mult > 1 ? 1.04 : 0.96,
              { minY: 42, maxX: W - 64 },
            );
          }
        }
        drops.splice(i, 1);
      } else if (d.y > H + 36) {
        if (d.kind === "good") state.combo = 0;
        drops.splice(i, 1);
      }
    }

    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    drawDioramaScene(ctx, W, H, "game", state, drops, particles, rings, floats, elapsed, gender, sx, sy, flashBad);
    stepIsoFXOnly(particles, rings, floats, rawDt);

    const mult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
    const sec = Math.ceil(timeLeft);
    const hudKey = `${state.score}|${mult}|${lives}|${sec}|${state.magnet > 0 ? 1 : 0}`;
    if (hudKey !== lastHudKey) {
      lastHudKey = hudKey;
      hud.innerHTML = `
        <div class="hud-chip iso-score"><b>${state.score}</b><span>очк.</span></div>
        <div class="hud-chip ${mult >= 3 ? "fever" : mult === 2 ? "hot" : ""}"><b>×${mult}</b><span>комбо</span></div>
        <div class="hud-chip lives">${Array.from({ length: 3 }, (_, idx) => `<i class="heart ${idx < lives ? "on" : ""}"></i>`).join("")}</div>
        <div class="hud-chip ${sec <= 7 ? "danger" : ""}"><b>${sec}с</b></div>
      `;
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener("pointermove", onPtrMove);
    canvas.removeEventListener("pointerdown", onPtrDown);
    window.removeEventListener("keydown", onKeyD);
    window.removeEventListener("keyup", onKeyU);
  };
}

/* ==================== 2. DETERMINISTIC LIVE PREVIEW FOR «КОРЗИНА ДОБРОТЫ» ==================== */

const PREVIEW_DURATION = 5.0;

interface ScriptedDrop {
  spawnAt: number;
  xFrac: number;
  kind: DropEntity["kind"];
  goodIdx: number;
  vyFrac: number;
}

const BASKET_SCRIPT: ScriptedDrop[] = [
  { spawnAt: 0.04, xFrac: 0.28, kind: "good", goodIdx: 0, vyFrac: 0.94 }, // Mandarin
  { spawnAt: 0.65, xFrac: 0.58, kind: "good", goodIdx: 1, vyFrac: 0.96 }, // Milk
  { spawnAt: 1.20, xFrac: 0.34, kind: "bad", goodIdx: 0, vyFrac: 0.96 },  // Hazard near-miss!
  { spawnAt: 1.48, xFrac: 0.62, kind: "good", goodIdx: 3, vyFrac: 0.96 }, // Cheese
  { spawnAt: 2.08, xFrac: 0.48, kind: "chizhik", goodIdx: 0, vyFrac: 0.96 }, // Chizhik x1.1
  { spawnAt: 2.68, xFrac: 0.27, kind: "good", goodIdx: 5, vyFrac: 0.96 }, // Cake
  { spawnAt: 3.06, xFrac: 0.54, kind: "good", goodIdx: 4, vyFrac: 1.00 }, // Tea -> Fever x3!
  { spawnAt: 4.10, xFrac: 0.35, kind: "good", goodIdx: 7, vyFrac: 0.45 }, // Hero mid-air apple (well-separated!)
  { spawnAt: 4.24, xFrac: 0.16, kind: "bad", goodIdx: 0, vyFrac: 0.44 },  // Hero hazard clear of apple, badges & replay btn
];

const BASKET_PATH: Array<[number, number]> = [
  [0.0, 0.48],
  [0.68, 0.28],
  [1.35, 0.58],
  [2.15, 0.63],
  [2.74, 0.44],
  [3.38, 0.27],
  [3.92, 0.54],
  [5.00, 0.47],
];

function samplePath(keys: Array<[number, number]>, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    if (t <= t1) {
      const u = (t - t0) / Math.max(0.0001, t1 - t0);
      const s = u * u * (3 - 2 * u);
      return v0 + (v1 - v0) * s;
    }
  }
  return keys[keys.length - 1][1];
}

export function createBasketPreviewEntry(): GamePreviewEntry {
  return {
    id: "basket",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0;
      let playing = false;
      let paused = false;
      let simTime = 0;
      let lastTs = 0;
      let destroyed = false;
      let assetsRequested = false;

      let state!: BasketVisualState;
      let drops: DropEntity[] = [];
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let spawnedFlags: boolean[] = [];
      let rng = createSeededRng(5052026);
      let nestIdx = 0;
      let hitFreeze = 0;

      const ensureAssets = () => {
        if (assetsRequested) return;
        assetsRequested = true;
        const g = mountCtx.getGender();
        preloadIsoBundle(
          [
            "shopCard",
            "items",
            "basket",
            g === "female" ? "squirrelIdle" : "hedgehogIdle",
            g === "female" ? "squirrelCheer" : "hedgehogCheer",
            g === "female" ? "squirrelHeart" : "hedgehogHeart",
          ],
          () => {
            if (!playing && !destroyed) renderCurrent();
          },
        );
      };

      const resetSim = () => {
        rng = createSeededRng(5052026);
        simTime = 0;
        nestIdx = 0;
        hitFreeze = 0;
        spawnedFlags = BASKET_SCRIPT.map(() => false);
        drops = [];
        particles = [];
        rings = [];
        floats = [];
        state = {
          bx: width * 0.48,
          prevBx: width * 0.48,
          tilt: 0,
          squash: 0,
          squashVel: 0,
          cheerTimer: 0,
          hurtTimer: 0,
          comboFlash: 0,
          flashGold: 0,
          flashGreen: 0,
          comboBubbleText: "",
          comboBubbleTimer: 0,
          mascotTag: "",
          mascotTagTone: "green",
          mascotTagTimer: 0,
          camKick: 0,
          magnet: 0,
          combo: 0,
          score: 0,
          chizhik: false,
          nestled: [],
        };
      };

      const stepSim = (dt: number) => {
        simTime = Math.min(PREVIEW_DURATION, simTime + dt);
        if (hitFreeze > 0) hitFreeze = Math.max(0, hitFreeze - dt);
        const dropDt = hitFreeze > 0 ? dt * 0.12 : dt;
        const catchY = height * 0.67;

        for (let i = 0; i < BASKET_SCRIPT.length; i++) {
          if (!spawnedFlags[i] && simTime >= BASKET_SCRIPT[i].spawnAt) {
            spawnedFlags[i] = true;
            const sc = BASKET_SCRIPT[i];
            drops.push({
              x: width * sc.xFrac,
              y: -18,
              vy: height * sc.vyFrac,
              rot: (rng() - 0.5) * 0.32,
              vrot: (rng() - 0.5) * 1.3,
              kind: sc.kind,
              item: BASKET_GOOD_ITEMS[sc.goodIdx],
              trail: [],
            });
          }
        }

        state.prevBx = state.bx;
        state.bx = width * samplePath(BASKET_PATH, simTime);
        state.tilt = Math.max(-0.18, Math.min(0.18, ((state.bx - state.prevBx) / Math.max(0.008, dt)) * 0.00055));
        advanceBasketPhysics(state, dt);

        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i];
          if (dropDt > 0.002) {
            d.trail.unshift({ x: d.x, y: d.y, rot: d.rot });
            if (d.trail.length > 3) d.trail.pop();
          }
          d.y += d.vy * dropDt;
          d.rot += d.vrot * dropDt;

          if (
            d.kind === "bad" &&
            !d.nearMissed &&
            d.y >= catchY - 12 &&
            d.y <= catchY + 18 &&
            Math.abs(d.x - state.bx) >= 42 &&
            Math.abs(d.x - state.bx) < 80
          ) {
            d.nearMissed = true;
            spawnIsoBurst(particles, rings, (d.x + state.bx) / 2, catchY, "#fb7185", 7, 90, rng, true);
            spawnIsoFloat(floats, Math.max(58, d.x - 16), catchY - 26, "УВОРОТ!", "#e30613", "#ffffff", 0.76, { minY: 42, maxY: height - 42, vy: -32 });
          }

          if (d.kind !== "bad" && d.y >= catchY - 12 && d.y <= catchY + 26 && Math.abs(d.x - state.bx) < 46) {
            state.squash = 0.80;
            if (d.kind === "chizhik") {
              state.chizhik = true;
              state.score += 35;
              state.combo = Math.max(state.combo + 2, 5);
              hitFreeze = 0.045;
              state.camKick = 0.9;
              state.cheerTimer = 1.45;
              state.comboFlash = 0.95;
              state.flashGold = 0.85;
              state.comboBubbleText = "ЧИЖИК ×1.1!";
              state.comboBubbleTimer = 1.15;
              state.mascotTag = "×1.1!";
              state.mascotTagTone = "gold";
              state.mascotTagTimer = 1.0;
              spawnIsoBurst(particles, rings, d.x, d.y, "#f59e0b", 18, 135, rng, true);
            } else {
              const prevMult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
              state.combo += d.item.sprite === "tea" ? 5 : 2;
              const mult = state.combo >= 10 ? 3 : state.combo >= 5 ? 2 : 1;
              const add = d.item.pts * mult + (mult === 3 ? 85 : 14);
              state.score += add;
              const triggeredCombo = mult > prevMult || mult >= 2;
              if (triggeredCombo) {
                hitFreeze = 0.04;
                state.camKick = 0.7;
                state.cheerTimer = 1.4;
                state.comboFlash = 0.88;
                state.flashGreen = mult >= 3 ? 0.5 : 0.75;
                if (mult >= 3) state.flashGold = 0.7;
                state.comboBubbleText = `КОМБО ×${mult}!`;
                state.comboBubbleTimer = 1.4;
                state.mascotTag = mult >= 3 ? "×3!" : "Ура!";
                state.mascotTagTone = mult >= 3 ? "gold" : "green";
                state.mascotTagTimer = 1.0;
              }
              pushNestled(state, d.item.sprite, nestIdx++, 8.0);
              spawnIsoBurst(particles, rings, d.x, d.y, d.item.color, mult >= 3 ? 18 : 11, 125, rng, true);
              // Keep preview frame ultra-clean: don't stack a score float directly behind the active combo bubble
              if (!triggeredCombo) {
                spawnIsoFloat(
                  floats,
                  d.x,
                  d.y - 18,
                  `+${add}`,
                  "#ffffff",
                  "#1d5c16",
                  0.82,
                  { minY: 36, maxY: height - 42 },
                );
              }
            }
            drops.splice(i, 1);
          } else if (d.y > height + 22) {
            if (d.kind === "bad") {
              spawnIsoBurst(particles, rings, d.x, height * 0.80, "#e30613", 7, 70, rng, true);
            }
            drops.splice(i, 1);
          }
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const renderCurrent = () => {
        if (destroyed) return;
        const gender = mountCtx.getGender();
        drawDioramaScene(
          ctx,
          width,
          height,
          "preview",
          state,
          drops,
          particles,
          rings,
          floats,
          simTime,
          gender,
          0,
          0,
          0,
          () => {
            if (!playing && !destroyed) renderCurrent();
          },
        );
      };

      const seekToTime = (targetSec: number) => {
        ensureAssets();
        resetSim();
        const step = 1 / 60;
        const steps = Math.round(Math.max(0, Math.min(PREVIEW_DURATION, targetSec)) / step);
        for (let i = 0; i < steps; i++) stepSim(step);
        renderCurrent();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const wallDt = (now - lastTs) / 1000;
        lastTs = now;
        advanceSubsteps(wallDt, PREVIEW_DURATION - simTime, stepSim);
        renderCurrent();
        if (simTime >= PREVIEW_DURATION - 0.0005) {
          playing = false;
          cancelAnimationFrame(raf);
          mountCtx.onComplete();
          return;
        }
        raf = requestAnimationFrame(tick);
      };

      resetSim();
      renderCurrent();

      return {
        resize(w: number, h: number) {
          width = w;
          height = h;
          ctx = mountCtx.canvas.getContext("2d")!;
          seekToTime(simTime);
        },
        play() {
          ensureAssets();
          cancelAnimationFrame(raf);
          resetSim();
          playing = true;
          paused = false;
          lastTs = performance.now();
          raf = requestAnimationFrame(tick);
        },
        pause() {
          paused = true;
          cancelAnimationFrame(raf);
        },
        resume() {
          if (!playing || destroyed) return;
          paused = false;
          lastTs = performance.now();
          raf = requestAnimationFrame(tick);
        },
        renderFinalFrame() {
          playing = false;
          paused = false;
          cancelAnimationFrame(raf);
          seekToTime(PREVIEW_DURATION);
        },
        seekTo(progress01: number) {
          playing = false;
          paused = false;
          cancelAnimationFrame(raf);
          seekToTime(progress01 * PREVIEW_DURATION);
        },
        stop() {
          playing = false;
          paused = false;
          cancelAnimationFrame(raf);
        },
        destroy() {
          destroyed = true;
          playing = false;
          cancelAnimationFrame(raf);
        },
        isPlaying() {
          return playing && !paused;
        },
      };
    },
    play(inst) {
      inst.play();
    },
    renderFinalFrame(inst) {
      inst.renderFinalFrame();
    },
    stop(inst) {
      inst.stop();
    },
  };
}
