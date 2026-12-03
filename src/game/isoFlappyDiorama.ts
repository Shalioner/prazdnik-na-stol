/* X5 · Выручаем — «Полёт Пятёрика» 2.5D Sunlit Supermarket Aisle Game & Live Preview
   Seamlessly scrolling Blender Cycles 2.5D market aisle + stocked X5 gondola shelving
   towers + studio mandarin/chizhik collectibles + elastic squash-stretch flying mascot. */

import {
  advanceSubsteps,
  createSeededRng,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoComboBubble,
  drawIsoItem,
  drawIsoShadow,
  drawScrollingBackdrop,
  drawWindowSunbeams,
  preloadIsoBundle,
  spawnIsoBurst,
  spawnIsoFloat,
  stepAndDrawIsoFX,
  stepIsoFXOnly,
  type IsoFloatPill,
  type IsoParticle,
  type IsoShockRing,
  type MascotPose,
} from "./isoAssets";
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

interface ShelfGate {
  x: number;
  w: number;
  gapY: number;
  gap: number;
  passed: boolean;
  itemY: number;
  itemKind: "mandarin" | "chizhik";
  itemTaken: boolean;
  tag: string;
  bottomTag: string;
  seed: number;
}

const SHELF_STOCK = ["mandarin", "milk", "bread", "apple", "cheese", "cake", "tea", "salad", "gift"] as const;
const TOP_TAGS = ["X5 ХИТ", "−50%", "СВЕЖЕЕ", "АКЦИЯ"] as const;
const BOT_TAGS = ["X5", "ВЫРУЧАЕМ", "СВЕЖЕЕ"] as const;

function drawGondolaTower(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isTop: boolean,
  depth: number,
  shelfStep: number,
  tagText: string,
  stockSeed: number,
  onReady?: () => void,
): void {
  if (h <= 6) return;
  const dx = depth;
  const dy = isTop ? depth * 0.24 : -depth * 0.28;

  // 1. 2.5D right-side extruded depth wall (emerald enamel)
  const sideG = ctx.createLinearGradient(x + w, y, x + w + dx, y);
  sideG.addColorStop(0, "#1f6116");
  sideG.addColorStop(1, "#123b0c");
  ctx.fillStyle = sideG;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w + dx, y + dy);
  ctx.lineTo(x + w + dx, y + h + dy);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  // Subtle shelf join lines on side depth wall
  ctx.strokeStyle = "rgba(232, 206, 162, 0.34)";
  ctx.lineWidth = 1.6;
  for (let sy = y + 26; sy < y + h - 14; sy += shelfStep) {
    ctx.beginPath();
    ctx.moveTo(x + w, sy);
    ctx.lineTo(x + w + dx, sy + dy);
    ctx.stroke();
  }

  // 2. Main emerald supermarket cabinet body
  const bodyG = ctx.createLinearGradient(x, 0, x + w, 0);
  bodyG.addColorStop(0, "#56bd2f");
  bodyG.addColorStop(0.55, "#348f20");
  bodyG.addColorStop(1, "#226814");
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, isTop ? [0, 0, 12, 12] : [12, 12, 0, 0]);
  ctx.fill();
  ctx.strokeStyle = "rgba(18, 56, 14, 0.36)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // 3. Recessed warm oak grocery shelving bay stocked with varied Cycles studio items
  const capH = w >= 56 ? 24 : 18;
  const pad = w >= 56 ? 6.5 : 5;
  const bayY = isTop ? y + 4 : y + capH + 3;
  const bayH = h - capH - 8;
  if (bayH > 16) {
    const bayG = ctx.createLinearGradient(x + pad, 0, x + w - pad, 0);
    bayG.addColorStop(0, "#ead3ab");
    bayG.addColorStop(0.7, "#d6b582");
    bayG.addColorStop(1, "#bc945d");
    ctx.fillStyle = bayG;
    ctx.beginPath();
    ctx.roundRect(x + pad, bayY, w - pad * 2, bayH, 6);
    ctx.fill();

    // Top inner recess AO shadow
    ctx.fillStyle = "rgba(74, 46, 16, 0.22)";
    ctx.fillRect(x + pad, bayY, w - pad * 2, 4.5);

    const cols = w >= 56 ? 3 : 2;
    const colW = (w - pad * 2 - 4) / cols;
    const itemSz = Math.min(w >= 56 ? 20 : 17, colW * 0.96);
    let row = 0;
    for (let sy = bayY + Math.min(shelfStep - 4, itemSz + 6); sy < bayY + bayH - 4; sy += shelfStep) {
      // Wooden shelf plank + warm specular edge
      ctx.fillStyle = "#8f6132";
      ctx.fillRect(x + pad, sy, w - pad * 2, 4.2);
      ctx.fillStyle = "rgba(255, 246, 224, 0.48)";
      ctx.fillRect(x + pad, sy, w - pad * 2, 1.3);

      for (let b = 0; b < cols; b++) {
        const kIdx = (stockSeed * 5 + row * 7 + b * 3 + (isTop ? 1 : 4)) % SHELF_STOCK.length;
        const bx = x + pad + 2 + colW * (b + 0.5);
        const by = sy - itemSz * 0.44;
        drawIsoItem(ctx, SHELF_STOCK[kIdx], bx, by, itemSz, { outline: "none", onReady });
      }
      row++;
    }
  }

  // 4. High-contrast gap-edge fascia canopy (crisp contrast against pastel aisle!)
  const capY = isTop ? y + h - capH : y;
  const ov = 4;

  // 2.5D top/bottom bevel on fascia lip
  ctx.fillStyle = isTop ? "#1b5914" : "#f0d4a4";
  ctx.beginPath();
  if (!isTop) {
    ctx.moveTo(x - ov, capY);
    ctx.lineTo(x - ov + dx * 0.85, capY + dy * 0.85);
    ctx.lineTo(x + w + ov + dx * 0.85, capY + dy * 0.85);
    ctx.lineTo(x + w + ov, capY);
  } else {
    ctx.moveTo(x - ov, capY + capH);
    ctx.lineTo(x + w + ov, capY + capH);
    ctx.lineTo(x + w + ov + dx * 0.85, capY + capH + dy * 0.85);
    ctx.lineTo(x - ov + dx * 0.85, capY + capH + dy * 0.85);
  }
  ctx.closePath();
  ctx.fill();

  const capG = ctx.createLinearGradient(0, capY, 0, capY + capH);
  if (isTop) {
    capG.addColorStop(0, "#399e24");
    capG.addColorStop(1, "#1e6314");
  } else {
    capG.addColorStop(0, "#e8c488");
    capG.addColorStop(0.32, "#cf9f5d");
    capG.addColorStop(0.35, "#399e24");
    capG.addColorStop(1, "#1e6314");
  }
  ctx.fillStyle = capG;
  ctx.beginPath();
  ctx.roundRect(x - ov, capY, w + ov * 2, capH, 7);
  ctx.fill();
  ctx.strokeStyle = "rgba(18, 52, 12, 0.45)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Glossy specular top highlight on lip
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  ctx.beginPath();
  ctx.roundRect(x - ov + 3, capY + 2, w + ov * 2 - 6, 3.2, 2);
  ctx.fill();

  // Crisp promo / X5 price-rail badge on BOTH top & bottom gap lips
  if (tagText) {
    ctx.save();
    const pillH = w >= 56 ? 14 : 11.5;
    const pillW = Math.min(w - 4, w * 0.82);
    const pillX = x + (w - pillW) / 2;
    const pillY = isTop ? capY + (capH - pillH) / 2 : capY + capH - pillH - 2.5;
    ctx.fillStyle = isTop ? "#e30613" : "rgba(255, 255, 255, 0.94)";
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = isTop ? "#ffffff" : "#1c6314";
    ctx.font = `900 ${w >= 56 ? 8.8 : 7.2}px 'Instrument Sans', Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagText, x + w / 2, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  // Left specular glaze highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.fillRect(x + 2.5, y + 5, 3, Math.max(0, h - 18));
}

function drawFlappyScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mode: "game" | "preview",
  scrollX: number,
  px: number,
  py: number,
  vy: number,
  flapPulse: number,
  started: boolean,
  dying: boolean,
  chizhikActive: boolean,
  flashGold: number,
  flashBad: number,
  camKick: number,
  comboBubbleText: string,
  comboBubbleTimer: number,
  gates: ShelfGate[],
  trail: Array<{ x: number; y: number; life: number }>,
  particles: IsoParticle[],
  rings: IsoShockRing[],
  floats: IsoFloatPill[],
  timeSec: number,
  gender: string,
  scoreBadge: string,
  onReady?: () => void,
): void {
  const isGame = mode === "game";
  const floorH = isGame ? 46 : Math.max(24, Math.round(h * 0.145));
  const floorTop = h - floorH;

  ctx.save();
  if (camKick > 0.001) {
    const z = 1 + camKick * 0.022;
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(z, z);
    ctx.translate(-w * 0.5, -h * 0.5);
  }

  // 1. Seamlessly Scrolling 2.5D Cycles Supermarket Aisle Parallax Backdrop
  drawScrollingBackdrop(ctx, "aisleCard", w, floorTop + 12, scrollX * 0.34, "#e8f4ec", onReady);

  // Subtle sunlit depth haze so foreground shelves, collectibles & mascot pop cleanly
  const haze = ctx.createLinearGradient(0, 0, 0, floorTop);
  haze.addColorStop(0, "rgba(244, 252, 248, 0.28)");
  haze.addColorStop(0.55, "rgba(252, 250, 240, 0.16)");
  haze.addColorStop(1, "rgba(230, 244, 224, 0.24)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, floorTop);

  if (flashGold > 0) {
    const fg = ctx.createRadialGradient(w * 0.45, h * 0.5, 16, w * 0.45, h * 0.5, w * 0.68);
    fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.28).toFixed(3)})`);
    fg.addColorStop(1, "rgba(255, 224, 102, 0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, w, h);
  }

  drawWindowSunbeams(ctx, w, h, timeSec, isGame ? 0.70 : 0.62);

  // 2. Foreground 2.5D X5 Gondola Shelving Towers + Studio Collectibles
  const depth = isGame ? 18 : 11;
  const shelfStep = isGame ? 32 : 21;
  for (const g of gates) {
    drawIsoShadow(ctx, g.x + g.w * 0.5 + depth * 0.35, floorTop + 6, g.w * 0.64, isGame ? 8.5 : 5.5, 0.26, "20, 44, 18");
    drawGondolaTower(ctx, g.x, -10, g.w, g.gapY + 10, true, depth, shelfStep, g.tag, g.seed, onReady);
    drawGondolaTower(ctx, g.x, g.gapY + g.gap, g.w, floorTop - (g.gapY + g.gap) + 6, false, depth, shelfStep, g.bottomTag, g.seed + 3, onReady);

    if (!g.itemTaken) {
      const bob = Math.sin(timeSec * 4.6 + g.x * 0.04) * (isGame ? 5 : 2.8);
      const ix = g.x + g.w / 2;
      const iy = g.itemY + bob;
      const glowR = isGame ? 34 : 21;
      const halo = ctx.createRadialGradient(ix, iy, 4, ix, iy, glowR);
      halo.addColorStop(0, g.itemKind === "chizhik" ? "rgba(250, 204, 21, 0.80)" : "rgba(255, 232, 175, 0.85)");
      halo.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ix, iy, glowR, 0, Math.PI * 2);
      ctx.fill();

      drawIsoItem(ctx, g.itemKind, ix, iy, isGame ? 62 : 40, {
        outline: g.itemKind === "chizhik" ? "gold" : "soft",
        onReady,
      });
    }
  }

  // 3. Polished 2.5D Supermarket Aisle Floor matching Cycles aisle perspective
  const floorG = ctx.createLinearGradient(0, floorTop, 0, h);
  floorG.addColorStop(0, "#eef5ea");
  floorG.addColorStop(0.26, "#d7c39d");
  floorG.addColorStop(1, "#b48f5a");
  ctx.fillStyle = floorG;
  ctx.fillRect(0, floorTop, w, floorH);

  // Scrolling supermarket tile perspective joints on floor surface
  const tileW = isGame ? 44 : 28;
  const off = ((Math.floor(scrollX) % tileW) + tileW) % tileW;
  ctx.strokeStyle = "rgba(116, 86, 48, 0.22)";
  ctx.lineWidth = 1.4;
  for (let sx = -tileW; sx < w + tileW; sx += tileW) {
    ctx.beginPath();
    ctx.moveTo(sx - off + 6, floorTop + 6);
    ctx.lineTo(sx - off - 6, h);
    ctx.stroke();
  }

  // Emerald X5 market curb trim bar along aisle floor top
  const curbG = ctx.createLinearGradient(0, floorTop, 0, floorTop + 7);
  curbG.addColorStop(0, "#5bc432");
  curbG.addColorStop(1, "#2a7c18");
  ctx.fillStyle = curbG;
  ctx.fillRect(0, floorTop, w, 6.5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
  ctx.fillRect(0, floorTop, w, 1.5);

  // 4. Dynamic Ground Shadow under Flying Mascot
  const alt = Math.max(0, Math.min(1, (floorTop - py) / floorTop));
  drawIsoShadow(ctx, px, floorTop + (isGame ? 16 : 10), (isGame ? 28 : 18) * (1.2 - alt * 0.55), isGame ? 7.5 : 4.5, Math.max(0.08, (1 - alt) * 0.36));

  // 5. Smooth Luminous Flight Ribbon Trail (golden when Chizhik boost active!)
  for (const t of trail) {
    const a = Math.max(0, Math.min(1, t.life * 2.8));
    ctx.fillStyle = chizhikActive
      ? `rgba(253, 224, 71, ${(a * 0.85).toFixed(3)})`
      : `rgba(255, 255, 255, ${(a * 0.86).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, (isGame ? 8.5 : 5.4) * a, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Hero-Sized Elastic Squash-Stretch Flying Mascot
  const mSize = isGame ? 84 : Math.min(60, h * 0.34);
  const tilt = started ? Math.max(-0.32, Math.min(0.42, vy / 620)) : Math.sin(timeSec * 3.5) * 0.06;
  const sx = 1 - flapPulse * 0.10;
  const sy = 1 + flapPulse * 0.12;
  ctx.save();
  ctx.translate(px, py);
  const mg = ctx.createRadialGradient(0, 0, mSize * 0.14, 0, 0, mSize * 0.68);
  mg.addColorStop(0, chizhikActive ? "rgba(254, 240, 138, 0.78)" : "rgba(255, 255, 255, 0.82)");
  mg.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(0, 0, mSize * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const mPose: MascotPose = dying ? "wince" : chizhikActive ? "heart" : "cheer";
  drawIntegratedMascot(ctx, gender, mPose, px, py, mSize, {
    rot: tilt,
    scaleX: sx,
    scaleY: sy,
    shadowAlpha: 0,
    wincePhase: dying ? 0.5 : 0,
    sparkle: chizhikActive ? 0.95 : 0.42,
    timeSec,
    onReady,
  });

  if (comboBubbleTimer > 0 && comboBubbleText) {
    const isGold = comboBubbleText.includes("ЧИЖИК");
    drawIsoComboBubble(ctx, px, Math.max(24, py - mSize * 0.62), comboBubbleText, {
      bgTop: isGold ? "#fbbf24" : "#3fa535",
      bgBot: isGold ? "#d97706" : "#1f6e1a",
      fg: isGold ? "#3b1d02" : "#ffffff",
      alpha: Math.min(1, comboBubbleTimer * 3),
      maxW: w,
      compact: !isGame,
    });
  }

  // 7. Particles & Score Pills
  stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

  if (flashBad > 0) {
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.65);
    vg.addColorStop(0, "rgba(227, 6, 19, 0)");
    vg.addColorStop(1, `rgba(227, 6, 19, ${(flashBad * 0.42).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  // 8. Start hint in game or crisp score pill in preview
  if (isGame && !started) {
    ctx.save();
    ctx.fillStyle = "rgba(22, 46, 28, 0.88)";
    ctx.beginPath();
    ctx.roundRect(w / 2 - 148, 360, 296, 46, 23);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 13.5px 'Instrument Sans', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Нажми, тапни или Пробел — взлететь!", w / 2, 383);
    ctx.restore();
  } else if (!isGame && scoreBadge) {
    drawFastPillBadge(
      ctx,
      w - 10,
      h - 30,
      scoreBadge,
      chizhikActive ? "rgba(245, 158, 11, 0.96)" : "rgba(255, 255, 255, 0.95)",
      chizhikActive ? "#ffffff" : "#1d5c16",
    );
  }

  ctx.restore();
}

/* ==================== PLAYABLE FLAPPY DIORAMA ==================== */

export function startIsoFlappyGame(
  root: HTMLElement,
  ctxInfo: {
    gender?: string;
    onFinish: (gameId: string, score: number, won: boolean, extras?: Record<string, unknown>) => void;
  },
  sfx: {
    flap(): void;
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
  const mascotName = gender === "female" ? "Пятюша" : "Пятёрик";

  preloadIsoBundle([
    "aisleCard",
    "items",
    gender === "female" ? "squirrelCheer" : "hedgehogCheer",
    gender === "female" ? "squirrelHeart" : "hedgehogHeart",
    gender === "female" ? "squirrelIdle" : "hedgehogIdle",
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

  if (document.activeElement && typeof (document.activeElement as HTMLElement).blur === "function") {
    (document.activeElement as HTMLElement).blur();
  }

  let started = false;
  let stopped = false;
  let dying = false;
  let deathTimer = 0;
  let py = 250;
  let vy = 0;
  let flapPulse = 0;
  const px = 122;
  let pipesPassed = 0;
  let bonusPts = 0;
  let chizhik = false;
  let scrollX = 0;
  let shake = 0;
  let hitStop = 0;
  let flashGold = 0;
  let flashBad = 0;
  let camKick = 0;
  let comboBubbleText = "";
  let comboBubbleTimer = 0;
  let prevGapY = 180;
  let pipesCreated = 0;
  let elapsed = 0;
  const gates: ShelfGate[] = [];
  const particles: IsoParticle[] = [];
  const rings: IsoShockRing[] = [];
  const floats: IsoFloatPill[] = [];
  const trail: Array<{ x: number; y: number; life: number }> = [];
  let last = performance.now();
  let raf = 0;
  let lastHudKey = "";

  const circleHitsRect = (cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number) => {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < r * r;
  };

  const flap = () => {
    if (stopped || dying) return;
    if (!started) started = true;
    vy = -295;
    flapPulse = 1.0;
    sfx.flap();
    spawnIsoBurst(particles, rings, px - 20, py + 12, "#ffffff", 6, 80);
  };
  const onPtr = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); flap(); };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Space" || e.code === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      flap();
    }
  };
  canvas.addEventListener("pointerdown", onPtr);
  window.addEventListener("keydown", onKey, true);

  const addGate = (xPos: number) => {
    pipesCreated += 1;
    const gap = Math.max(146, 174 - pipesPassed * 1.1);
    const minGapY = 82;
    const maxGapY = H - 46 - gap - 82;
    const raw = prevGapY + (Math.random() - 0.5) * 230;
    const gapY = Math.max(minGapY, Math.min(maxGapY, raw));
    prevGapY = gapY;
    const isChizhik = !chizhik && pipesCreated % 5 === 0;
    gates.push({
      x: xPos,
      w: 68,
      gapY,
      gap,
      passed: false,
      itemY: gapY + gap / 2,
      itemKind: isChizhik ? "chizhik" : "mandarin",
      itemTaken: false,
      tag: TOP_TAGS[pipesCreated % TOP_TAGS.length],
      bottomTag: BOT_TAGS[pipesCreated % BOT_TAGS.length],
      seed: pipesCreated,
    });
  };
  addGate(490);
  addGate(755);

  const triggerHit = () => {
    if (dying || stopped) return;
    dying = true;
    deathTimer = 0.44;
    shake = 14;
    hitStop = 0.055;
    flashBad = 0.78;
    sfx.bad();
    spawnIsoBurst(particles, rings, px, py, "#e30613", 20, 215);
  };

  const done = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    const totalScore = pipesPassed * 25 + bonusPts;
    const won = pipesPassed >= 5;
    won ? sfx.win() : sfx.over();
    const medal = pipesPassed >= 15 ? "Золото" : pipesPassed >= 8 ? "Серебро" : pipesPassed >= 4 ? "Бронза" : "Старт";
    ctxInfo.onFinish("flappy", totalScore, won, {
      chizhikBoost: chizhik,
      summary: `Медаль «${medal}» · ${mascotName} пролетел ${pipesPassed} стеллажей X5 (+${bonusPts} бонусов)!`,
    });
  };

  const loop = (now: number) => {
    if (stopped) return;
    const rawDt = Math.min((now - last) / 1000, 0.035);
    last = now;
    elapsed += rawDt;
    if (hitStop > 0) hitStop = Math.max(0, hitStop - rawDt);
    const simDt = hitStop > 0 ? rawDt * 0.08 : rawDt;

    if (flapPulse > 0) flapPulse = Math.max(0, flapPulse - rawDt * 4.5);
    if (shake > 0) shake = Math.max(0, shake - rawDt * 30);
    if (flashGold > 0) flashGold = Math.max(0, flashGold - rawDt * 2.2);
    if (flashBad > 0) flashBad = Math.max(0, flashBad - rawDt * 2.4);
    if (camKick > 0) camKick = Math.max(0, camKick - rawDt * 4.5);
    if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - rawDt);

    const speed = 152 + Math.min(82, pipesPassed * 3.5);
    if (!dying) scrollX += (started ? speed : 38) * simDt;

    if (dying) {
      deathTimer -= rawDt;
      if (deathTimer <= 0) { done(); return; }
    } else if (started) {
      vy = Math.min(440, vy + 780 * simDt);
      py += vy * simDt;

      trail.push({ x: px - 22, y: py + 4, life: 0.36 });
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].x -= speed * simDt;
        trail[i].life -= rawDt;
        if (trail[i].life <= 0) trail.splice(i, 1);
      }

      const lastGate = gates[gates.length - 1];
      if (!lastGate || lastGate.x <= W - 210) {
        addGate(lastGate ? lastGate.x + 265 : W + 60);
      }

      for (let i = gates.length - 1; i >= 0; i--) {
        const p = gates[i];
        p.x -= speed * simDt;

        if (!p.passed && p.x + p.w < px) {
          p.passed = true;
          pipesPassed += 1;
          sfx.pickup(1);
          if (pipesPassed % 5 === 0) {
            comboBubbleText = `СЕРИЯ ×${pipesPassed}!`;
            comboBubbleTimer = 1.1;
            camKick = 0.6;
          }
          spawnIsoFloat(floats, px + 18, py - 30, "+25", "#ffffff", "#1d5c16", 0.98, { minY: 34 });
        }
        if (!p.itemTaken && Math.hypot(px - (p.x + p.w / 2), py - p.itemY) < 42) {
          p.itemTaken = true;
          if (p.itemKind === "chizhik") {
            chizhik = true;
            bonusPts += 35;
            hitStop = 0.055;
            camKick = 0.95;
            flashGold = 0.95;
            comboBubbleText = "ЧИЖИК ×1.1!";
            comboBubbleTimer = 1.35;
            sfx.powerup();
            spawnIsoBurst(particles, rings, p.x + p.w / 2, p.itemY, "#eab308", 22, 220);
            spawnIsoFloat(floats, p.x + p.w / 2, p.itemY - 22, "ЧИЖИК ×1.1!", "#eab308", "#1f2937", 1.08, { minY: 34 });
          } else {
            bonusPts += 15;
            camKick = 0.4;
            sfx.pickup(4);
            spawnIsoBurst(particles, rings, p.x + p.w / 2, p.itemY, "#ff8c1a", 15, 180);
            spawnIsoFloat(floats, p.x + p.w / 2, p.itemY - 18, "+15", "#ff8c1a", "#ffffff", 0.98, { minY: 34 });
          }
        }

        const hitTop = circleHitsRect(px, py, 16, p.x, -40, p.w, p.gapY + 40);
        const hitBot = circleHitsRect(px, py, 16, p.x, p.gapY + p.gap, p.w, H - (p.gapY + p.gap));
        if (hitTop || hitBot) {
          triggerHit();
          break;
        }
        if (p.x + p.w < -46) gates.splice(i, 1);
      }

      if (!dying && (py < 18 || py > H - 54)) {
        triggerHit();
      }
    } else {
      py = 250 + Math.sin(elapsed * 3.8) * 10;
    }

    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawFlappyScene(
      ctx, W, H, "game", scrollX, px, py, vy, flapPulse, started, dying, chizhik,
      flashGold, flashBad, camKick, comboBubbleText, comboBubbleTimer,
      gates, trail, particles, rings, floats, elapsed, gender, "",
    );
    ctx.restore();

    stepIsoFXOnly(particles, rings, floats, rawDt);

    const curScore = pipesPassed * 25 + bonusPts;
    const hudKey = `${pipesPassed}|${curScore}|${chizhik ? 1 : 0}`;
    if (hudKey !== lastHudKey) {
      lastHudKey = hudKey;
      hud.innerHTML = `
        <div class="hud-chip"><b>${pipesPassed}</b><span>стеллажей</span></div>
        <div class="hud-chip hot"><b>${curScore}</b><span>очк.</span></div>
        <div class="hud-chip ${chizhik ? "fever" : ""}">${chizhik ? "<b>×1.1</b><span>Чижик</span>" : `<b>+${bonusPts}</b><span>бонус</span>`}</div>
      `;
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener("pointerdown", onPtr);
    window.removeEventListener("keydown", onKey, true);
  };
}

/* ==================== DETERMINISTIC PHYSICS PREVIEW FOR «ПОЛЁТ ПЯТЁРИКА» ==================== */

const FLAPPY_PREVIEW_DUR = 4.9;

export function createFlappyPreviewEntry(): GamePreviewEntry {
  return {
    id: "flappy",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0;
      let playing = false;
      let paused = false;
      let destroyed = false;
      let assetsRequested = false;
      let simTime = 0;
      let lastTs = 0;
      let scrollX = 0;
      let score = 0;
      let passed = 0;
      let chizhikActive = false;
      let flashGold = 0;
      let camKick = 0;
      let hitFreeze = 0;
      let flapPulse = 0;
      let comboBubbleText = "";
      let comboBubbleTimer = 0;
      let flapCooldown = 0;
      let py = height * 0.45;
      let vy = 0;
      let gates: ShelfGate[] = [];
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let trail: Array<{ x: number; y: number; life: number }> = [];
      let rng = createSeededRng(7711);

      const ensureAssets = () => {
        if (assetsRequested) return;
        assetsRequested = true;
        const g = mountCtx.getGender();
        preloadIsoBundle(
          [
            "aisleCard",
            "items",
            g === "female" ? "squirrelCheer" : "hedgehogCheer",
            g === "female" ? "squirrelHeart" : "hedgehogHeart",
          ],
          () => {
            if (!playing && !destroyed) render();
          },
        );
      };

      const reset = () => {
        rng = createSeededRng(7711);
        simTime = 0;
        scrollX = 0;
        score = 0;
        passed = 0;
        chizhikActive = false;
        flashGold = 0;
        camKick = 0;
        hitFreeze = 0;
        flapPulse = 0;
        comboBubbleText = "";
        comboBubbleTimer = 0;
        flapCooldown = 0;
        py = height * 0.44;
        vy = -height * 0.34;
        particles = [];
        rings = [];
        floats = [];
        trail = [];
        // Proportioned so both top AND bottom gondola towers clearly display stocked product rows!
        const gap = Math.max(66, height * 0.39);
        gates = [
          { x: width * 0.50, w: 46, gapY: height * 0.22, gap, passed: false, itemY: height * 0.22 + gap / 2, itemKind: "mandarin", itemTaken: false, tag: "X5 ХИТ", bottomTag: "X5", seed: 1 },
          { x: width * 0.96, w: 46, gapY: height * 0.27, gap, passed: false, itemY: height * 0.27 + gap / 2, itemKind: "mandarin", itemTaken: false, tag: "−50%", bottomTag: "СВЕЖЕЕ", seed: 2 },
          { x: width * 1.40, w: 46, gapY: height * 0.23, gap, passed: false, itemY: height * 0.23 + gap / 2, itemKind: "chizhik", itemTaken: false, tag: "X5 ХИТ", bottomTag: "X5", seed: 3 },
          { x: width * 2.08, w: 46, gapY: height * 0.24, gap, passed: false, itemY: height * 0.24 + gap / 2, itemKind: "mandarin", itemTaken: false, tag: "−50%", bottomTag: "СВЕЖЕЕ", seed: 4 },
        ];
      };

      const step = (dt: number) => {
        simTime = Math.min(FLAPPY_PREVIEW_DUR, simTime + dt);
        if (hitFreeze > 0) hitFreeze = Math.max(0, hitFreeze - dt);
        const simDt = hitFreeze > 0 ? dt * 0.12 : dt;
        const speed = width * 0.33;
        const px = width * 0.29;
        scrollX += speed * simDt;

        if (flapPulse > 0) flapPulse = Math.max(0, flapPulse - dt * 4.5);
        if (flashGold > 0) flashGold = Math.max(0, flashGold - dt * 2.2);
        if (camKick > 0) camKick = Math.max(0, camKick - dt * 4.5);
        if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - dt);
        if (flapCooldown > 0) flapCooldown = Math.max(0, flapCooldown - dt);

        const nextGate = gates.find((g) => g.x + g.w > px - 6) || gates[gates.length - 1];
        const targetY = nextGate ? nextGate.gapY + nextGate.gap * 0.50 : height * 0.44;
        const gravity = height * 2.15;
        vy = Math.min(height * 1.25, vy + gravity * simDt);
        if (py > targetY + height * 0.025 && vy > -height * 0.12 && flapCooldown <= 0) {
          vy = -height * 0.85;
          flapPulse = 1.0;
          flapCooldown = 0.24;
          spawnIsoBurst(particles, rings, px - 14, py + 8, "#ffffff", 4, 65, rng);
        }
        py = Math.max(height * 0.16, Math.min(height * 0.72, py + vy * simDt));

        trail.push({ x: px - 16, y: py + 3, life: 0.34 });
        for (let i = trail.length - 1; i >= 0; i--) {
          trail[i].x -= speed * simDt;
          trail[i].life -= dt;
          if (trail[i].life <= 0) trail.splice(i, 1);
        }

        for (const g of gates) {
          g.x -= speed * simDt;
          if (!g.passed && g.x + g.w < px) {
            g.passed = true;
            passed++;
            score += 25;
            spawnIsoFloat(floats, px + 14, py - 22, "+25", "#ffffff", "#1d5c16", 0.78, { minY: 36, maxY: height - 42 });
          }
          if (!g.itemTaken && Math.hypot(px - (g.x + g.w / 2), py - g.itemY) < 32) {
            g.itemTaken = true;
            if (g.itemKind === "chizhik") {
              chizhikActive = true;
              score += 35;
              hitFreeze = 0.045;
              camKick = 0.9;
              flashGold = 0.85;
              comboBubbleText = "ЧИЖИК ×1.1!";
              comboBubbleTimer = 1.85;
              spawnIsoBurst(particles, rings, g.x + g.w / 2, g.itemY, "#eab308", 18, 130, rng);
            } else {
              score += 15;
              camKick = 0.4;
              spawnIsoBurst(particles, rings, g.x + g.w / 2, g.itemY, "#ff8c1a", 12, 105, rng);
              spawnIsoFloat(floats, g.x + g.w / 2, g.itemY - 14, "+15", "#ff8c1a", "#ffffff", 0.76, { minY: 36, maxY: height - 42 });
            }
          }
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const badge = score > 0 ? (chizhikActive ? `×1.1 · ${score}` : `${score} очк.`) : "";
        drawFlappyScene(
          ctx, width, height, "preview", scrollX, width * 0.29, py, vy, flapPulse, true, false,
          chizhikActive, flashGold, 0, camKick, comboBubbleText, comboBubbleTimer,
          gates, trail, particles, rings, floats, simTime, mountCtx.getGender(), badge,
          () => { if (!playing && !destroyed) render(); },
        );
      };

      const seekToTime = (tSec: number) => {
        ensureAssets();
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(FLAPPY_PREVIEW_DUR, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const wallDt = (now - lastTs) / 1000;
        lastTs = now;
        advanceSubsteps(wallDt, FLAPPY_PREVIEW_DUR - simTime, step);
        render();
        if (simTime >= FLAPPY_PREVIEW_DUR - 0.0005) {
          playing = false;
          cancelAnimationFrame(raf);
          mountCtx.onComplete();
          return;
        }
        raf = requestAnimationFrame(tick);
      };

      reset();
      render();

      return {
        resize(w, h) { width = w; height = h; ctx = mountCtx.canvas.getContext("2d")!; seekToTime(simTime); },
        play() { ensureAssets(); cancelAnimationFrame(raf); reset(); playing = true; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
        pause() { paused = true; cancelAnimationFrame(raf); },
        resume() { if (!playing || destroyed) return; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
        renderFinalFrame() { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(FLAPPY_PREVIEW_DUR); },
        seekTo(p) { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(p * FLAPPY_PREVIEW_DUR); },
        stop() { playing = false; paused = false; cancelAnimationFrame(raf); },
        destroy() { destroyed = true; playing = false; cancelAnimationFrame(raf); },
        isPlaying() { return playing && !paused; },
      };
    },
    play(i) { i.play(); },
    renderFinalFrame(i) { i.renderFinalFrame(); },
    stop(i) { i.stop(); },
  };
}
