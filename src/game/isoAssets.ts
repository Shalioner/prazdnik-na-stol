/* X5 · Выручаем — Isometric Diorama Asset Loader, Mascot Defringer & Fast Studio FX
   Lazy-loads Cycles-rendered 4x4 WebP atlas & distinct stage dioramas, caches scaled
   backdrops for 60 FPS performance, and integrates plush 3D mascots without white halos. */

import { X5Sprites } from "./sprites";

export type IsoItemKey =
  | "mandarin"
  | "milk"
  | "chicken"
  | "cheese"
  | "tea"
  | "cake"
  | "gift"
  | "apple"
  | "salad"
  | "bad"
  | "magnet"
  | "chizhik"
  | "badge5ka"
  | "badgePerek"
  | "badgeFund"
  | "specialGold";

const ITEM_CELL_INDEX: Record<string, number> = {
  mandarin: 0,
  milk: 1,
  chicken: 2,
  cheese: 3,
  tea: 4,
  cake: 5,
  gift: 6,
  apple: 7,
  salad: 8,
  bad: 9,
  magnet: 10,
  chizhik: 11,
  badge5ka: 12,
  special5ka: 12,
  badgePerek: 13,
  badgeFund: 14,
  specialGold: 15,
  specialPerek: 15,
};

const ASSET_URLS = {
  items: "./assets/iso/x5-iso-items.webp",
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
export type MascotPose = "idle" | "cheer" | "heart";

const imgCache = new Map<IsoAssetKey, HTMLImageElement>();
const loadCallbacks = new Map<IsoAssetKey, Set<() => void>>();
const cleanMascotCache = new Map<IsoAssetKey, HTMLCanvasElement>();
const backdropCache = new Map<string, HTMLCanvasElement>();
const itemCellCache = new Map<string, HTMLCanvasElement>();

function isMascotKey(key: IsoAssetKey): boolean {
  return key.startsWith("hedgehog") || key.startsWith("squirrel");
}

function defringeMascot(img: HTMLImageElement): HTMLCanvasElement {
  const maxH = 260;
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
    // Strip pale white cutout halo on semi-transparent boundary pixels
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0 || a >= 246) continue;
      const r = d[i];
      const gr = d[i + 1];
      const b = d[i + 2];
      const minC = Math.min(r, gr, b);
      if (a < 185 && minC > 185) {
        // Erode outer white fringe smoothly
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
    onReady?: () => void;
  },
): boolean {
  const src = getMascotSource(gender, pose, opts?.onReady);
  if (!src) return false;
  const sw = src instanceof HTMLCanvasElement ? src.width : src.naturalWidth;
  const sh = src instanceof HTMLCanvasElement ? src.height : src.naturalHeight;
  if (!sw || !sh) return false;
  const mw = height * (sw / sh);
  const hop = opts?.hop ?? 0;
  const sAlpha = opts?.shadowAlpha ?? 0.24;

  // Ground contact shadow anchored directly beneath feet
  drawIsoShadow(ctx, x, y + height * 0.43, mw * 0.34, mw * 0.115, Math.max(0.06, sAlpha - hop * 0.005));

  ctx.save();
  ctx.translate(x, y - hop);
  if (opts?.rot) ctx.rotate(opts.rot);
  if (opts?.flipX) ctx.scale(-1, 1);
  ctx.drawImage(src, -mw / 2, -height / 2, mw, height);
  ctx.restore();
  return true;
}

export function drawIsoItem(
  ctx: CanvasRenderingContext2D,
  key: string,
  x: number,
  y: number,
  size: number,
  opts?: { rot?: number; scaleX?: number; scaleY?: number; alpha?: number; onReady?: () => void },
): void {
  const idx = ITEM_CELL_INDEX[key];
  const atlas = idx !== undefined ? getIsoImage("items", opts?.onReady) : null;

  ctx.save();
  ctx.translate(x, y);
  if (opts?.rot) ctx.rotate(opts.rot);
  if (opts?.scaleX !== undefined || opts?.scaleY !== undefined) {
    ctx.scale(opts.scaleX ?? 1, opts.scaleY ?? 1);
  }
  if (opts?.alpha !== undefined) ctx.globalAlpha *= opts.alpha;

  if (atlas) {
    const cacheKey = `${idx}|${Math.round(size * 2)}`;
    let cellCanvas = itemCellCache.get(cacheKey);
    const cols = 4;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cell = atlas.naturalWidth / cols;
    if (!cellCanvas && typeof document !== "undefined") {
      // Pre-slice mipmapped cell once so per-frame drawImage never samples a 1024x1024 atlas
      const res = Math.max(48, Math.min(256, Math.round(size * 2)));
      cellCanvas = document.createElement("canvas");
      cellCanvas.width = res;
      cellCanvas.height = res;
      const cg = cellCanvas.getContext("2d");
      if (cg) {
        cg.drawImage(atlas, col * cell, row * cell, cell, cell, 0, 0, res, res);
        if (itemCellCache.size > 96) itemCellCache.clear();
        itemCellCache.set(cacheKey, cellCanvas);
      }
    }
    if (cellCanvas) {
      ctx.drawImage(cellCanvas, -size / 2, -size / 2, size, size);
    } else {
      ctx.drawImage(atlas, col * cell, row * cell, cell, cell, -size / 2, -size / 2, size, size);
    }
  } else {
    const fallback = X5Sprites.img(key);
    if (fallback && fallback.complete && fallback.naturalWidth > 0) {
      ctx.drawImage(fallback, -size * 0.44, -size * 0.44, size * 0.88, size * 0.88);
    }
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

/** Draw cover-cropped Blender diorama cached into an offscreen canvas for instant 1:1 blitting! */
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
    maxR: isoFlatRing ? 72 : 52,
    color,
    life: 0.42,
    maxLife: 0.42,
    isoFlat: isoFlatRing,
  });
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.45;
    const v = speed * (0.42 + rng() * 0.72);
    const kind = i % 3 === 0 ? "spark" : i % 3 === 1 ? "confetti" : "circle";
    particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 52,
      size: kind === "spark" ? 4.5 + rng() * 3.5 : 3 + rng() * 3.8,
      rot: rng() * Math.PI * 2,
      vrot: (rng() - 0.5) * 9,
      color: i % 4 === 0 ? "#ffffff" : color,
      shape: kind,
      life: 0.46 + rng() * 0.34,
      maxLife: 0.8,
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
): void {
  floats.push({ x, y, vy: -58, text, bg, fg, scale, life: 0.95, maxLife: 0.95 });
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
    f.y += f.vy * dt * (1 - p * 0.45);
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
    ctx.globalAlpha = Math.max(0, (1 - p) * 0.72);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(1.2, 4.2 * (1 - p));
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

  // Fast crisp tactile pills (no expensive shadowBlur!)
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

    // Fast drop shadow pill
    ctx.fillStyle = "rgba(18, 42, 24, 0.22)";
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2 + 3, pw, ph, 12);
    ctx.fill();

    ctx.fillStyle = f.bg;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1.5;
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

  ctx.fillStyle = "rgba(20, 46, 26, 0.20)";
  ctx.beginPath();
  ctx.roundRect(px, y + 2.5, pw, ph, 11);
  ctx.fill();

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(px, y, pw, ph, 11);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 1;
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
