/* X5 · Выручаем — Shared Studio-Isometric Asset Loader, Baked Rim Cache & Juice FX
   Combines Group A studio-lit Cycles food atlas (food-studio-atlas.webp),
   Group E isometric dioramas + seamless 2-layer basket, Group D motion trails /
   combo bubbles / collision-free floats, and Group B reactive mascot animations at 60 FPS. */

import { X5Sprites } from "./sprites";

export type IsoItemKey =
  | "mandarin"
  | "milk"
  | "bread"
  | "apple"
  | "cheese"
  | "cake"
  | "chicken"
  | "salad"
  | "tea"
  | "gift"
  | "chizhik"
  | "magnet"
  | "bad"
  | "badge5ka"
  | "badgePerek"
  | "badgeFund"
  | "specialGold";

export type IsoOutlineKind = "none" | "soft" | "gold" | "red" | "indigo" | "green";
export type MascotPose = "idle" | "cheer" | "heart" | "wince";

interface AtlasCellRect {
  col: number;
  row: number;
}

const ATLAS_CELL_RECT: Record<string, AtlasCellRect> = {
  mandarin: { col: 0, row: 0 },
  milk: { col: 1, row: 0 },
  bread: { col: 2, row: 0 },
  apple: { col: 3, row: 0 },

  cheese: { col: 0, row: 1 },
  cake: { col: 1, row: 1 },
  chicken: { col: 2, row: 1 },
  salad: { col: 3, row: 1 },

  tea: { col: 0, row: 2 },
  gift: { col: 1, row: 2 },
  chizhik: { col: 2, row: 2 },
  magnet: { col: 3, row: 2 },

  bad: { col: 0, row: 3 },
  badge5ka: { col: 1, row: 3 },
  special5ka: { col: 1, row: 3 },
  badgePerek: { col: 2, row: 3 },
  specialPerek: { col: 2, row: 3 },
  badgeFund: { col: 3, row: 3 },
};

export const FOOD_ATLAS_CSS_POS: Record<string, string> = {
  mandarin: "0% 0%",
  milk: "33.333% 0%",
  bread: "66.667% 0%",
  apple: "100% 0%",
  cheese: "0% 25%",
  cake: "33.333% 25%",
  chicken: "66.667% 25%",
  salad: "100% 25%",
  tea: "0% 50%",
  gift: "33.333% 50%",
  chizhik: "66.667% 50%",
  magnet: "100% 50%",
  bad: "0% 75%",
  badge5ka: "33.333% 75%",
  special5ka: "33.333% 75%",
  badgePerek: "66.667% 75%",
  specialPerek: "66.667% 75%",
  badgeFund: "100% 75%",
  specialGold: "66.667% 50%",
};

const ASSET_URLS = {
  items: "./assets/games/food-studio-atlas.webp",
  basket: "./assets/iso/x5-iso-basket.webp",
  shopStage: "./assets/iso/diorama-shop.webp",
  shopCard: "./assets/iso/diorama-shop-card.webp",
  match3Card: "./assets/iso/diorama-match3.webp",
  kitchenCard: "./assets/iso/diorama-kitchen.webp",
  velvetCard: "./assets/iso/diorama-velvet.webp",
  aisleCard: "./assets/iso/diorama-aisle.webp",
  hedgehogIdle: "./assets/mascots/hedgehog-neutral-34.webp",
  hedgehogCheer: "./assets/mascots/hedgehog-jump-wave.webp",
  hedgehogHeart: "./assets/mascots/hedgehog-hand-heart.webp",
  squirrelIdle: "./assets/mascots/squirrel-neutral-34.webp",
  squirrelCheer: "./assets/mascots/squirrel-jump-wave.webp",
  squirrelHeart: "./assets/mascots/squirrel-hand-heart.webp",
} as const;

export type IsoAssetKey = keyof typeof ASSET_URLS;

const imgCache = new Map<IsoAssetKey, HTMLImageElement>();
const loadCallbacks = new Map<IsoAssetKey, Set<() => void>>();
const cleanMascotCache = new Map<IsoAssetKey, HTMLCanvasElement>();
const backdropCache = new Map<string, HTMLCanvasElement>();
const itemCellCache = new Map<string, HTMLCanvasElement>();
const basketCellCache = new Map<string, HTMLCanvasElement>();

function isMascotKey(key: IsoAssetKey): boolean {
  return key.startsWith("hedgehog") || key.startsWith("squirrel");
}

function defringeMascot(img: HTMLImageElement): HTMLCanvasElement {
  const maxH = 280;
  const scale = Math.min(1, maxH / Math.max(1, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return c;
  g.drawImage(img, 0, 0, w, h);
  try {
    const id = g.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0 || a >= 246) continue;
      const r = d[i];
      const gr = d[i + 1];
      const b = d[i + 2];
      const minC = Math.min(r, gr, b);
      if (a < 185 && minC > 185) {
        const factor = Math.max(0, (a - 45) / 140);
        d[i + 3] = Math.round(a * factor * 0.65);
        d[i] = Math.round(r * 0.86);
        d[i + 1] = Math.round(gr * 0.84);
        d[i + 2] = Math.round(b * 0.78);
      } else if (minC > 215 && a < 245) {
        d[i + 3] = Math.round(a * 0.82);
      }
    }
    g.putImageData(id, 0, 0);
  } catch {
    // Fallback cleanly if ImageData unavailable
  }
  return c;
}

export function getIsoImage(key: IsoAssetKey, onReady?: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = imgCache.get(key);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    imgCache.set(key, img);
    const cbs = new Set<() => void>();
    loadCallbacks.set(key, cbs);
    img.onload = () => {
      if (isMascotKey(key) && img && img.naturalWidth > 0) {
        cleanMascotCache.set(key, defringeMascot(img));
      }
      for (const fn of cbs) {
        try {
          fn();
        } catch {
          /* ignore */
        }
      }
      cbs.clear();
    };
    img.src = ASSET_URLS[key];
  }
  if (img.complete && img.naturalWidth > 0) {
    if (isMascotKey(key) && !cleanMascotCache.has(key)) {
      cleanMascotCache.set(key, defringeMascot(img));
    }
    return img;
  }
  if (onReady) loadCallbacks.get(key)?.add(onReady);
  return null;
}

export function preloadIsoBundle(keys: IsoAssetKey[], onAnyReady?: () => void): void {
  for (const k of keys) {
    getIsoImage(k, onAnyReady);
  }
}

export function getMascotSource(
  gender: string | undefined,
  pose: MascotPose | boolean,
  onReady?: () => void,
): HTMLCanvasElement | HTMLImageElement | null {
  const isF = gender === "female";
  const resolvedPose: MascotPose = typeof pose === "boolean" ? (pose ? "cheer" : "idle") : pose;
  const key: IsoAssetKey = isF
    ? resolvedPose === "cheer"
      ? "squirrelCheer"
      : resolvedPose === "heart"
        ? "squirrelHeart"
        : "squirrelIdle"
    : resolvedPose === "cheer"
      ? "hedgehogCheer"
      : resolvedPose === "heart"
        ? "hedgehogHeart"
        : "hedgehogIdle";
  const img = getIsoImage(key, onReady);
  if (!img) return null;
  return cleanMascotCache.get(key) || img;
}

export function getMascotImage(
  gender: string | undefined,
  cheer: boolean,
  onReady?: () => void,
): HTMLImageElement | null {
  const isF = gender === "female";
  const key: IsoAssetKey = isF
    ? cheer
      ? "squirrelCheer"
      : "squirrelIdle"
    : cheer
      ? "hedgehogCheer"
      : "hedgehogIdle";
  return getIsoImage(key, onReady);
}

function drawMiniSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  if (alpha <= 0.02 || r <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
  ctx.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
  ctx.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
  ctx.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
  ctx.fill();
  ctx.restore();
}

export function drawIntegratedMascot(
  ctx: CanvasRenderingContext2D,
  gender: string | undefined,
  pose: MascotPose | boolean,
  x: number,
  y: number,
  height: number,
  opts?: {
    flipX?: boolean;
    rot?: number;
    hop?: number;
    shadowAlpha?: number;
    scaleX?: number;
    scaleY?: number;
    wincePhase?: number;
    sparkle?: number;
    timeSec?: number;
    reactionText?: string;
    reactionTone?: "green" | "gold" | "red";
    canvasWidth?: number;
    onReady?: () => void;
  },
): boolean {
  const resolvedPose: MascotPose = typeof pose === "boolean" ? (pose ? "cheer" : "idle") : pose;
  const src = getMascotSource(gender, resolvedPose, opts?.onReady);
  if (!src) return false;
  const sw = src instanceof HTMLCanvasElement ? src.width : src.naturalWidth;
  const sh = src instanceof HTMLCanvasElement ? src.height : src.naturalHeight;
  if (!sw || !sh) return false;
  const mw = height * (sw / sh);
  const hop = opts?.hop ?? 0;
  const sAlpha = opts?.shadowAlpha ?? 0.26;
  const t = opts?.timeSec ?? 0;
  const winceAmt = opts?.wincePhase ?? 0;
  const shakeX = resolvedPose === "wince" && winceAmt > 0 ? Math.sin(winceAmt * 42) * 3.5 : 0;
  const sx = (opts?.scaleX ?? 1) * (resolvedPose === "wince" ? 1.07 : 1);
  const sy = (opts?.scaleY ?? 1) * (resolvedPose === "wince" ? 0.91 : 1);

  if (resolvedPose === "heart" || (opts?.sparkle ?? 0) > 0.15) {
    const auraAlpha = resolvedPose === "heart" ? 0.34 : 0.24 * (opts?.sparkle ?? 0);
    const ag = ctx.createRadialGradient(x, y - hop, height * 0.08, x, y - hop, height * 0.65);
    ag.addColorStop(0, `rgba(255, 224, 102, ${auraAlpha.toFixed(3)})`);
    ag.addColorStop(1, "rgba(255, 224, 102, 0)");
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(x, y - hop, height * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground contact shadow anchored directly beneath feet
  drawIsoShadow(ctx, x + shakeX, y + height * 0.43, mw * 0.36, mw * 0.12, Math.max(0.06, sAlpha - hop * 0.005));

  ctx.save();
  ctx.translate(x + shakeX, y - hop);
  if (opts?.rot) ctx.rotate(opts.rot);
  ctx.scale((opts?.flipX ? -1 : 1) * sx, sy);
  ctx.drawImage(src, -mw / 2, -height / 2, mw, height);
  ctx.restore();

  // Animated B-style mascot star sparkles when cheering or heart pose
  if (resolvedPose === "cheer" || resolvedPose === "heart" || (opts?.sparkle ?? 0) > 0.2) {
    const spAlpha = resolvedPose === "heart" ? 0.9 : Math.max(0.55, opts?.sparkle ?? 0.75);
    const col = resolvedPose === "heart" ? "#fbbf24" : "#fde047";
    drawMiniSparkle(ctx, x - mw * 0.46, y - height * 0.34 - hop + Math.sin(t * 7) * 3, height * 0.09, col, spAlpha);
    drawMiniSparkle(ctx, x + mw * 0.44, y - height * 0.42 - hop + Math.cos(t * 6) * 3, height * 0.075, "#ffffff", spAlpha * 0.9);
  }

  // Optional crisp comic reaction speech bubble tucked at mascot upper-left shoulder (clear of top-right badges)
  if (opts?.reactionText) {
    const tone = opts.reactionTone ?? "green";
    const bg = tone === "red" ? "#e30613" : tone === "gold" ? "#f59e0b" : "#2d8625";
    const bxRaw = opts?.flipX ? x + mw * 0.44 : x - mw * 0.44;
    const by = Math.max(22, y - height * 0.42 - hop);
    ctx.save();
    ctx.font = `800 ${height >= 95 ? 11.5 : 10}px 'Instrument Sans', Inter, sans-serif`;
    const tw = ctx.measureText(opts.reactionText).width;
    const pw = tw + 16;
    const ph = height >= 95 ? 22 : 19;
    const maxW = opts.canvasWidth ?? 9999;
    const bx = Math.max(pw / 2 + 8, Math.min(maxW - pw / 2 - 8, bxRaw));

    ctx.fillStyle = "rgba(18, 42, 24, 0.22)";
    ctx.beginPath();
    ctx.roundRect(bx - pw / 2, by - ph / 2 + 2.5, pw, ph, ph / 2);
    ctx.fill();

    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(bx - pw / 2, by - ph / 2, pw, ph, ph / 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.reactionText, bx, by + 0.5);
    ctx.restore();
  }

  return true;
}

const OUTLINE_COLOR_MAP: Record<IsoOutlineKind, string> = {
  none: "",
  soft: "rgba(255, 255, 255, 0.90)",
  gold: "rgba(250, 204, 21, 0.95)",
  red: "rgba(239, 68, 68, 0.92)",
  indigo: "rgba(99, 102, 241, 0.92)",
  green: "rgba(63, 165, 53, 0.88)",
};

function buildSpecialGoldCell(res: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = res;
  c.height = res;
  const g = c.getContext("2d");
  if (!g) return c;
  const cx = res / 2;
  const cy = res / 2;
  const rOuter = res * 0.42;
  const rInner = res * 0.29;

  // Starburst golden rays
  g.save();
  g.translate(cx, cy);
  g.shadowColor = "rgba(180, 100, 0, 0.35)";
  g.shadowBlur = res * 0.05;
  g.shadowOffsetY = res * 0.025;
  const starG = g.createRadialGradient(-rOuter * 0.25, -rOuter * 0.25, rOuter * 0.1, 0, 0, rOuter);
  starG.addColorStop(0, "#fff7cc");
  starG.addColorStop(0.45, "#facc15");
  starG.addColorStop(1, "#d97706");
  g.fillStyle = starG;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.lineWidth = Math.max(1.5, res * 0.02);
  g.strokeStyle = "#ffffff";
  g.stroke();

  // Inner crimson-emerald X5 jewel disc
  const discG = g.createRadialGradient(-rInner * 0.2, -rInner * 0.25, 2, 0, 0, rInner * 0.85);
  discG.addColorStop(0, "#ff5c72");
  discG.addColorStop(0.6, "#e30613");
  discG.addColorStop(1, "#99020b");
  g.fillStyle = discG;
  g.beginPath();
  g.arc(0, 0, rInner * 0.78, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = Math.max(1.5, res * 0.024);
  g.strokeStyle = "#fef08a";
  g.stroke();

  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  g.fillStyle = "#ffffff";
  g.font = `900 ${Math.round(res * 0.22)}px 'Instrument Sans', Inter, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("X5", 0, res * 0.015);
  g.restore();
  return c;
}

function getBakedItemCell(
  key: string,
  size: number,
  outline: IsoOutlineKind,
  onReady?: () => void,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  // Quantize to 12px buckets so animation scale pulses hit cache effortlessly
  const qSize = Math.max(36, Math.min(180, Math.round((size * 2) / 12) * 12));
  const pad = outline === "none" ? 0 : Math.max(4, Math.round(qSize * 0.085));
  const res = qSize + pad * 2;
  const cacheKey = `${key}|${qSize}|${outline}`;
  let cellCanvas = itemCellCache.get(cacheKey);
  if (cellCanvas) return cellCanvas;

  if (key === "specialGold") {
    cellCanvas = buildSpecialGoldCell(res);
    if (itemCellCache.size > 140) itemCellCache.clear();
    itemCellCache.set(cacheKey, cellCanvas);
    return cellCanvas;
  }

  const rect = ATLAS_CELL_RECT[key];
  const atlas = rect ? getIsoImage("items", onReady) : null;
  if (!atlas || !rect) return null;

  cellCanvas = document.createElement("canvas");
  cellCanvas.width = res;
  cellCanvas.height = res;
  const cg = cellCanvas.getContext("2d");
  if (!cg) return null;

  const sx = rect.col * 256;
  const sy = rect.row * 256;

  if (outline !== "none") {
    const rimCol = OUTLINE_COLOR_MAP[outline];
    // Bake luminous rim aura + crisp dark contact drop ONCE into offscreen canvas (0 per-frame blur!)
    cg.save();
    cg.shadowColor = rimCol;
    cg.shadowBlur = Math.max(3, qSize * 0.065);
    cg.shadowOffsetX = 0;
    cg.shadowOffsetY = 0;
    cg.drawImage(atlas, sx, sy, 256, 256, pad, pad, qSize, qSize);
    cg.restore();

    cg.save();
    cg.shadowColor = "rgba(22, 38, 16, 0.34)";
    cg.shadowBlur = Math.max(2, qSize * 0.04);
    cg.shadowOffsetX = 0;
    cg.shadowOffsetY = Math.max(1.5, qSize * 0.025);
    cg.drawImage(atlas, sx, sy, 256, 256, pad, pad, qSize, qSize);
    cg.restore();
  }

  cg.drawImage(atlas, sx, sy, 256, 256, pad, pad, qSize, qSize);
  if (itemCellCache.size > 140) itemCellCache.clear();
  itemCellCache.set(cacheKey, cellCanvas);
  return cellCanvas;
}

export function drawIsoItem(
  ctx: CanvasRenderingContext2D,
  key: string,
  x: number,
  y: number,
  size: number,
  opts?: {
    rot?: number;
    scaleX?: number;
    scaleY?: number;
    alpha?: number;
    outline?: IsoOutlineKind;
    onReady?: () => void;
  },
): void {
  const outline = opts?.outline ?? "soft";
  const baked = getBakedItemCell(key, size, outline, opts?.onReady);

  ctx.save();
  ctx.translate(x, y);
  if (opts?.rot) ctx.rotate(opts.rot);
  if (opts?.scaleX !== undefined || opts?.scaleY !== undefined) {
    ctx.scale(opts.scaleX ?? 1, opts.scaleY ?? 1);
  }
  if (opts?.alpha !== undefined) ctx.globalAlpha *= opts.alpha;

  if (baked) {
    // Expand draw rect proportionally so the 8.5% outer halo padding surrounds the sprite cleanly
    const padScale = outline === "none" ? 1 : 1.17;
    const drawSz = size * padScale;
    ctx.drawImage(baked, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
  } else {
    const fallback = X5Sprites.img(key);
    if (fallback && fallback.complete && fallback.naturalWidth > 0) {
      ctx.drawImage(fallback, -size * 0.44, -size * 0.44, size * 0.88, size * 0.88);
    }
  }
  ctx.restore();
}

export function drawIsoMotionTrail(
  ctx: CanvasRenderingContext2D,
  trail: ReadonlyArray<{ x: number; y: number; rot: number }>,
  key: string,
  size: number,
  kind: "good" | "bad" | "magnet" | "chizhik",
  vy: number,
  onReady?: () => void,
): void {
  if (vy <= 125 || trail.length === 0) return;

  // 1. Velocity-stretched fading afterimage ghosts
  const baked = getBakedItemCell(key, size, "none", onReady);
  if (baked) {
    for (let k = 0; k < trail.length; k++) {
      const tr = trail[k];
      const frac = 1 - k / trail.length;
      ctx.save();
      ctx.globalAlpha = 0.14 * frac;
      ctx.translate(tr.x, tr.y - k * 3.5);
      ctx.rotate(tr.rot * 0.36);
      ctx.scale(0.90, 1.14);
      ctx.drawImage(baked, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  // 2. Soft tapered translucent aerodynamic speed streaks
  const head = trail[0];
  const streakLen = Math.min(28, Math.max(14, vy * 0.068));
  const rgb =
    kind === "bad"
      ? "227, 6, 19"
      : kind === "chizhik"
        ? "250, 204, 21"
        : kind === "magnet"
          ? "99, 102, 241"
          : "255, 255, 255";
  const maxA = kind === "bad" ? 0.34 : kind === "chizhik" ? 0.62 : 0.56;
  ctx.save();
  ctx.lineCap = "round";
  for (const [oxFrac, oyFrac, lenScale, lw] of [
    [-0.24, -0.30, 1.0, 2.2],
    [0.24, -0.24, 0.78, 1.8],
  ] as const) {
    const x0 = head.x + size * oxFrac;
    const y0 = head.y + size * oyFrac;
    const y1 = y0 - streakLen * lenScale;
    const g = ctx.createLinearGradient(x0, y0, x0, y1);
    g.addColorStop(0, `rgba(${rgb}, ${maxA})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawIsoBasketLayer(
  ctx: CanvasRenderingContext2D,
  magnetMode: boolean,
  layer: "back" | "front",
  x: number,
  y: number,
  size: number,
  onReady?: () => void,
): boolean {
  const atlas = getIsoImage("basket", onReady);
  if (!atlas) return false;
  const col = layer === "back" ? 0 : 1;
  const row = magnetMode ? 1 : 0;
  const cell = atlas.naturalWidth / 2;

  if (typeof document !== "undefined") {
    const qRes = Math.max(128, Math.min(256, Math.round(size * 2)));
    const cacheKey = `${row}|${col}|${qRes}`;
    let c = basketCellCache.get(cacheKey);
    if (!c) {
      c = document.createElement("canvas");
      c.width = qRes;
      c.height = qRes;
      const cg = c.getContext("2d");
      if (cg) {
        cg.drawImage(atlas, col * cell, row * cell, cell, cell, 0, 0, qRes, qRes);
        if (basketCellCache.size > 24) basketCellCache.clear();
        basketCellCache.set(cacheKey, c);
      }
    }
    if (c) {
      ctx.drawImage(c, x - size / 2, y - size / 2, size, size);
      return true;
    }
  }

  ctx.drawImage(atlas, col * cell, row * cell, cell, cell, x - size / 2, y - size / 2, size, size);
  return true;
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  focusX = 0.5,
  focusY = 0.5,
): void {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = Math.max(0, Math.min(iw - sw, (iw - sw) * focusX));
  const sy = Math.max(0, Math.min(ih - sh, (ih - sh) * focusY));
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

/** Draw cover-cropped Blender diorama cached into an offscreen canvas for instant 1:1 blitting. */
export function drawCachedBackdrop(
  ctx: CanvasRenderingContext2D,
  key: IsoAssetKey,
  w: number,
  h: number,
  focusX = 0.5,
  focusY = 0.5,
  fallbackBg = "#f2f6ee",
  onReady?: () => void,
): boolean {
  const img = getIsoImage(key, onReady);
  if (!img) {
    ctx.fillStyle = fallbackBg;
    ctx.fillRect(0, 0, w, h);
    return false;
  }
  const cacheKey = `${key}|${Math.round(w)}|${Math.round(h)}|${focusX.toFixed(2)}|${focusY.toFixed(2)}`;
  let cached = backdropCache.get(cacheKey);
  if (!cached && typeof document !== "undefined") {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cached = document.createElement("canvas");
    cached.width = Math.max(1, Math.round(w * dpr));
    cached.height = Math.max(1, Math.round(h * dpr));
    const cg = cached.getContext("2d");
    if (cg) {
      cg.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCoverImage(cg, img, w, h, focusX, focusY);
      if (backdropCache.size > 20) backdropCache.clear();
      backdropCache.set(cacheKey, cached);
    }
  }
  if (cached) {
    ctx.drawImage(cached, 0, 0, w, h);
  } else {
    drawCoverImage(ctx, img, w, h, focusX, focusY);
  }
  return true;
}

/** Draw seamlessly horizontally tiling Cycles diorama at target height with smooth parallax scroll. */
export function drawScrollingBackdrop(
  ctx: CanvasRenderingContext2D,
  key: IsoAssetKey,
  w: number,
  h: number,
  scrollPx: number,
  fallbackBg = "#e8f4ec",
  onReady?: () => void,
): boolean {
  const img = getIsoImage(key, onReady);
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    ctx.fillStyle = fallbackBg;
    ctx.fillRect(0, 0, w, h);
    return false;
  }
  const tileW = Math.max(w, Math.round((img.naturalWidth / img.naturalHeight) * h));
  const cacheKey = `scroll|${key}|${tileW}|${Math.round(h)}`;
  let cached = backdropCache.get(cacheKey);
  if (!cached && typeof document !== "undefined") {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cached = document.createElement("canvas");
    cached.width = Math.max(1, Math.round(tileW * dpr));
    cached.height = Math.max(1, Math.round(h * dpr));
    const cg = cached.getContext("2d");
    if (cg) {
      cg.setTransform(dpr, 0, 0, dpr, 0, 0);
      cg.drawImage(img, 0, 0, tileW, h);
      if (backdropCache.size > 24) backdropCache.clear();
      backdropCache.set(cacheKey, cached);
    }
  }
  const off = ((scrollPx % tileW) + tileW) % tileW;
  const src: CanvasImageSource = cached || img;
  for (let x = -off; x < w; x += tileW) {
    ctx.drawImage(src, x, 0, tileW + 1, h);
  }
  return true;
}

/** Tactile 2.5D rounded extruded plinth tile/card (top face + 3D front lip + specular bevel). */
export function drawRoundedPlinthTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  depth: number,
  topFill: string | CanvasGradient,
  edgeFill: string,
  borderStroke?: string,
  borderW = 1.4,
): void {
  // Subtle contact drop shadow beneath 3D extrusion
  ctx.fillStyle = "rgba(24, 42, 22, 0.17)";
  ctx.beginPath();
  ctx.roundRect(x + 1, y + depth + 2.5, w, h, radius);
  ctx.fill();

  // 3D extruded lower edge wall
  ctx.fillStyle = edgeFill;
  ctx.beginPath();
  ctx.roundRect(x, y + depth, w, h, radius);
  ctx.fill();

  // Top face
  ctx.fillStyle = topFill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();

  // Warm top-left studio rim highlight
  ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, Math.max(2, radius - 1));
  ctx.stroke();

  if (borderStroke) {
    ctx.strokeStyle = borderStroke;
    ctx.lineWidth = borderW;
    ctx.beginPath();
    ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius);
    ctx.stroke();
  }
}

export function drawIsoShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.22,
  tint = "28, 44, 22",
): void {
  if (alpha <= 0.005 || rx <= 0.5 || ry <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  g.addColorStop(0, `rgba(${tint}, ${alpha.toFixed(3)})`);
  g.addColorStop(0.65, `rgba(${tint}, ${(alpha * 0.45).toFixed(3)})`);
  g.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawWindowSunbeams(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  intensity = 1.0,
): void {
  ctx.save();
  const pulse = 0.90 + 0.10 * Math.sin(timeSec * 0.9);
  const a = 0.13 * intensity * pulse;

  for (let i = 0; i < 2; i++) {
    const shift = i * w * 0.17 + Math.sin(timeSec * 0.55 + i) * 5;
    const g = ctx.createLinearGradient(0, h * 0.12, w * 0.72 + shift, h * 0.82);
    g.addColorStop(0, `rgba(255, 245, 204, ${(a * 1.35).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(255, 238, 178, ${(a * 0.58).toFixed(3)})`);
    g.addColorStop(1, "rgba(255, 238, 178, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h * (0.08 + i * 0.19));
    ctx.lineTo(w * 0.12 + shift * 0.3, h * (0.04 + i * 0.17));
    ctx.lineTo(w * (0.64 + i * 0.14) + shift, h * 0.92);
    ctx.lineTo(w * (0.36 + i * 0.14) + shift, h * 0.96);
    ctx.closePath();
    ctx.fill();
  }

  for (let m = 0; m < 8; m++) {
    const seed = m * 1.73 + 0.4;
    const mx = ((seed * 97 + timeSec * (7 + (m % 3) * 3)) % (w * 0.85)) + w * 0.05;
    const my = h * (0.14 + ((m * 0.082) % 0.65)) + Math.sin(timeSec * 1.1 + seed * 3) * 7;
    const mr = 1.3 + (m % 3) * 0.6;
    const ma = (0.28 + 0.3 * Math.sin(timeSec * 1.8 + seed * 4)) * intensity;
    ctx.fillStyle = `rgba(255, 250, 224, ${Math.max(0, ma).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawIsoComboBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  opts?: {
    bgTop?: string;
    bgBot?: string;
    fg?: string;
    scale?: number;
    alpha?: number;
    maxW?: number;
    compact?: boolean;
  },
): void {
  const alpha = opts?.alpha ?? 1;
  if (alpha <= 0.02) return;
  const compact = opts?.compact ?? false;
  const sc = opts?.scale ?? 1;
  const bgTop = opts?.bgTop ?? "#2e9625";
  const bgBot = opts?.bgBot ?? "#1c6b17";
  const fg = opts?.fg ?? "#ffffff";

  ctx.save();
  ctx.font = `900 ${compact ? 11.5 : 13.5}px 'Instrument Sans', Inter, system-ui, sans-serif`;
  const tw = ctx.measureText(text).width;
  const pw = tw + (compact ? 20 : 26);
  const ph = compact ? 23 : 28;
  const clampX = opts?.maxW ? Math.max(pw / 2 + 10, Math.min(opts.maxW - pw / 2 - 10, x)) : x;

  ctx.translate(clampX, y);
  ctx.scale(sc, sc);
  ctx.globalAlpha = alpha;

  // Drop shadow pill
  ctx.fillStyle = "rgba(18, 42, 24, 0.28)";
  ctx.beginPath();
  ctx.roundRect(-pw / 2, -ph / 2 + 3, pw, ph, ph / 2);
  ctx.fill();

  const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
  g.addColorStop(0, bgTop);
  g.addColorStop(1, bgBot);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
  ctx.fill();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Pointer triangle toward basket/board below
  ctx.fillStyle = bgBot;
  ctx.beginPath();
  ctx.moveTo(-6, ph / 2 - 1);
  ctx.lineTo(6, ph / 2 - 1);
  ctx.lineTo(0, ph / 2 + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5.5, ph / 2);
  ctx.lineTo(0, ph / 2 + 6);
  ctx.lineTo(5.5, ph / 2);
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

export interface IsoParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  shape: "circle" | "spark" | "confetti";
  life: number;
  maxLife: number;
}

export interface IsoShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  isoFlat?: boolean;
}

export interface IsoFloatPill {
  x: number;
  y: number;
  vy: number;
  minY: number;
  text: string;
  bg: string;
  fg: string;
  scale: number;
  life: number;
  maxLife: number;
}

export function spawnIsoBurst(
  particles: IsoParticle[],
  rings: IsoShockRing[],
  x: number,
  y: number,
  color: string,
  count = 14,
  speed = 165,
  rng: () => number = Math.random,
  isoFlatRing = false,
): void {
  rings.push({
    x,
    y,
    r: 10,
    maxR: isoFlatRing ? 76 : 56,
    color,
    life: 0.44,
    maxLife: 0.44,
    isoFlat: isoFlatRing,
  });
  if (count >= 16) {
    rings.push({
      x,
      y,
      r: 4,
      maxR: isoFlatRing ? 52 : 38,
      color: "#ffffff",
      life: 0.34,
      maxLife: 0.34,
      isoFlat: isoFlatRing,
    });
  }
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.45;
    const v = speed * (0.42 + rng() * 0.72);
    const kind = i % 3 === 0 ? "spark" : i % 3 === 1 ? "confetti" : "circle";
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 54,
      size: kind === "spark" ? 4.8 + rng() * 3.8 : 3.2 + rng() * 3.8,
      rot: rng() * Math.PI * 2,
      vrot: (rng() - 0.5) * 9,
      color: i % 4 === 0 ? "#ffffff" : color,
      shape: kind,
      life: 0.48 + rng() * 0.36,
      maxLife: 0.84,
    });
  }
}

export function spawnIsoFloat(
  floats: IsoFloatPill[],
  x: number,
  y: number,
  text: string,
  bg = "#ffffff",
  fg = "#1d5c16",
  scale = 1.0,
  bounds?: { minY?: number; maxY?: number; minX?: number; maxX?: number; vy?: number },
): void {
  let ny = y;
  const minY = bounds?.minY ?? 28;
  const maxY = bounds?.maxY ?? 9999;
  const minX = bounds?.minX ?? 48;
  const maxX = bounds?.maxX ?? 9999;
  const nx = Math.max(minX, Math.min(maxX, x));

  // Avoid overlapping nearby active float pills
  for (let pass = 0; pass < 4; pass++) {
    const clash = floats.find((f) => Math.abs(f.x - nx) < 92 && Math.abs(f.y - ny) < 28);
    if (!clash) break;
    ny -= 28;
  }
  ny = Math.max(minY, Math.min(maxY, ny));
  if (floats.length >= 8) floats.shift();
  floats.push({ x: nx, y: ny, vy: bounds?.vy ?? -52, minY, text, bg, fg, scale, life: 0.96, maxLife: 0.96 });
}

export function stepIsoFXOnly(
  particles: IsoParticle[],
  rings: IsoShockRing[],
  floats: IsoFloatPill[],
  dt: number,
): void {
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    pt.vy += 360 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.rot += pt.vrot * dt;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.life -= dt;
    if (f.life <= 0) {
      floats.splice(i, 1);
      continue;
    }
    const p = 1 - f.life / f.maxLife;
    f.y = Math.max(f.minY, f.y + f.vy * dt * (1 - p * 0.45));
  }
}

export function stepAndDrawIsoFX(
  ctx: CanvasRenderingContext2D,
  particles: IsoParticle[],
  rings: IsoShockRing[],
  floats: IsoFloatPill[],
  dt: number,
): void {
  if (dt > 0) stepIsoFXOnly(particles, rings, floats, dt);

  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const p = 1 - r.life / r.maxLife;
    const ease = 1 - Math.pow(1 - p, 3);
    const rad = r.r + (r.maxR - r.r) * ease;
    ctx.save();
    ctx.translate(r.x, r.y);
    if (r.isoFlat) ctx.scale(1, 0.46);
    ctx.globalAlpha = Math.max(0, (1 - p) * 0.74);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(1.2, 4.4 * (1 - p));
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i];
    const alpha = Math.min(1, (pt.life / pt.maxLife) * 1.45);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    if (pt.shape === "spark") {
      const s = pt.size;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.22, -s * 0.22, s, 0);
      ctx.quadraticCurveTo(s * 0.22, s * 0.22, 0, s);
      ctx.quadraticCurveTo(-s * 0.22, s * 0.22, -s, 0);
      ctx.quadraticCurveTo(-s * 0.22, -s * 0.22, 0, -s);
      ctx.fill();
    } else if (pt.shape === "confetti") {
      ctx.fillRect(-pt.size, -pt.size * 0.45, pt.size * 2, pt.size * 0.9);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, pt.size * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Fast crisp tactile pills (no expensive shadowBlur)
  for (let i = 0; i < floats.length; i++) {
    const f = floats[i];
    const p = 1 - f.life / f.maxLife;
    const pop = p < 0.16 ? 0.72 + (p / 0.16) * 0.36 : 1.08 - Math.min(0.08, (p - 0.16) * 0.4);
    const alpha = p > 0.72 ? Math.max(0, (1 - p) / 0.28) : 1;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(pop * f.scale, pop * f.scale);
    ctx.globalAlpha = alpha;
    ctx.font = "800 13.5px 'Instrument Sans', Inter, system-ui, sans-serif";
    const tw = ctx.measureText(f.text).width;
    const pw = tw + 18;
    const ph = 24;

    ctx.fillStyle = "rgba(18, 42, 24, 0.22)";
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2 + 3, pw, ph, 12);
    ctx.fill();

    ctx.fillStyle = f.bg;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = f.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(f.text, 0, 0.5);
    ctx.restore();
  }
}

export function drawFastPillBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string,
  fg: string,
  alignRight = true,
): void {
  ctx.save();
  ctx.font = "800 11px 'Instrument Sans', Inter, sans-serif";
  const tw = ctx.measureText(text).width;
  const pw = tw + 20;
  const ph = 22;
  const px = alignRight ? x - pw : x;

  ctx.fillStyle = "rgba(20, 46, 26, 0.22)";
  ctx.beginPath();
  ctx.roundRect(px, y + 2.5, pw, ph, 11);
  ctx.fill();

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(px, y, pw, ph, 11);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.78)";
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, px + pw / 2, y + 11.5);
  ctx.restore();
}

/** Substep wall-clock delta so scripted previews ALWAYS complete on schedule regardless of FPS. */
export function advanceSubsteps(
  rawDtSec: number,
  remainingSec: number,
  stepFn: (subDt: number) => void,
  maxWallDt = 0.25,
  maxSubDt = 0.025,
): void {
  let rem = Math.min(Math.max(0.001, rawDtSec), maxWallDt);
  rem = Math.min(rem, Math.max(0, remainingSec));
  while (rem > 0.0001) {
    const sub = Math.min(maxSubDt, rem);
    stepFn(sub);
    rem -= sub;
  }
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
