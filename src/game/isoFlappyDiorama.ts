/* X5 · Выручаем — «Полёт Пятёрика» Isometric Market-Aisle Diorama Game & Live Preview
   True 3D isometric X5 shelving towers with oblique perspective faces, stocked shelves,
   defringed plush mascot, grounded floor shadows, and substepped deterministic card preview. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoItem,
  drawIsoShadow,
  drawWindowSunbeams,
  preloadIsoBundle,
  spawnIsoBurst,
  spawnIsoFloat,
  stepAndDrawIsoFX,
  stepIsoFXOnly,
  type IsoFloatPill,
  type IsoParticle,
  type IsoShockRing,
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
}

function drawIsoShelfTower(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isTop: boolean,
  depth: number,
  shelfStep: number,
  tagText: string,
): void {
  if (h <= 4) return;
  const dx = depth;
  const dy = -depth * 0.48;

  // 1. Isometric right-side wood-and-emerald depth wall
  const sideG = ctx.createLinearGradient(x + w, y, x + w + dx, y);
  sideG.addColorStop(0, "#235c14");
  sideG.addColorStop(1, "#163d0b");
  ctx.fillStyle = sideG;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w + dx, y + dy);
  ctx.lineTo(x + w + dx, y + h + dy);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  // Isometric side shelf trim ribs wrapping from front to right face!
  ctx.strokeStyle = "rgba(215, 185, 136, 0.35)";
  ctx.lineWidth = 2;
  for (let sy = y + 26; sy < y + h - 14; sy += shelfStep) {
    ctx.beginPath();
    ctx.moveTo(x + w, sy);
    ctx.lineTo(x + w + dx, sy + dy);
    ctx.stroke();
  }

  // 2. Isometric top beveled cap face (visible on bottom shelving tower, or underside on top tower!)
  if (!isTop) {
    ctx.fillStyle = "#eaf7e2";
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x - 4 + dx, y + dy);
    ctx.lineTo(x + w + 4 + dx, y + dy);
    ctx.lineTo(x + w + 4, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(42, 113, 22, 0.22)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  } else {
    // Underside isometric depth lip on top tower
    ctx.fillStyle = "#c8e6b8";
    ctx.beginPath();
    ctx.moveTo(x - 4, y + h);
    ctx.lineTo(x + w + 4, y + h);
    ctx.lineTo(x + w + 4 + dx, y + h + dy);
    ctx.lineTo(x - 4 + dx, y + h + dy);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Main front shelving cabinet frame
  const bodyG = ctx.createLinearGradient(x, 0, x + w, 0);
  bodyG.addColorStop(0, "#63c632");
  bodyG.addColorStop(0.5, "#3d9a25");
  bodyG.addColorStop(1, "#2a7116");
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, isTop ? [0, 0, 12, 12] : [12, 12, 0, 0]);
  ctx.fill();

  // 4. Recessed warm oak shelving interior with 3D-shaded mini products
  if (h > 44) {
    const pad = 7;
    const bayY = isTop ? y + 6 : y + 22;
    const bayH = Math.max(0, h - 28);
    const bayG = ctx.createLinearGradient(x + pad, 0, x + w - pad, 0);
    bayG.addColorStop(0, "#e5cba0");
    bayG.addColorStop(1, "#c9a570");
    ctx.fillStyle = bayG;
    ctx.beginPath();
    ctx.roundRect(x + pad, bayY, w - pad * 2, bayH, 7);
    ctx.fill();

    // Inner top shadow lip inside bay
    ctx.fillStyle = "rgba(84, 54, 22, 0.16)";
    ctx.fillRect(x + pad, bayY, w - pad * 2, 4);

    const colors = ["#ff8c1a", "#3fa535", "#0284c7", "#f59e0b", "#e30613"];
    let row = 0;
    for (let sy = bayY + 24; sy < bayY + bayH - 8; sy += shelfStep) {
      // Shelf plank + bevel highlight
      ctx.fillStyle = "#946838";
      ctx.fillRect(x + pad, sy, w - pad * 2, 4.5);
      ctx.fillStyle = "rgba(255,244,220,0.45)";
      ctx.fillRect(x + pad, sy, w - pad * 2, 1.3);

      // Stocked items with tiny isometric side shadow
      const colW = (w - pad * 2 - 8) / 3;
      for (let b = 0; b < 3; b++) {
        const col = colors[(row * 3 + b) % colors.length];
        const bx = x + pad + 4 + b * colW;
        const bw = Math.max(7, colW - 4);
        const bh = 9 + ((row + b) % 2) * 4;
        // Shadow right
        ctx.fillStyle = "rgba(42, 26, 12, 0.18)";
        ctx.fillRect(bx + 2, sy - bh + 1, bw, bh - 1);
        // Item body
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.roundRect(bx, sy - bh, bw, bh, 3);
        ctx.fill();
        // Glossy top highlight
        ctx.fillStyle = "rgba(255,255,255,0.38)";
        ctx.fillRect(bx + 1.5, sy - bh + 1.5, bw - 3, 2.2);
      }
      row++;
    }
  }

  // 5. Glossy header cap near the gap + mounted X5 / -50% tag on top tower cap
  const capH = 19;
  const capY = isTop ? y + h - capH : y;
  const capG = ctx.createLinearGradient(0, capY, 0, capY + capH);
  capG.addColorStop(0, "#ffffff");
  capG.addColorStop(1, "#d9f0cd");
  ctx.fillStyle = capG;
  ctx.beginPath();
  ctx.roundRect(x - 4, capY, w + 8, capH, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(42, 113, 22, 0.28)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (isTop && tagText) {
    ctx.save();
    ctx.fillStyle = "#e30613";
    ctx.beginPath();
    ctx.roundRect(x + w * 0.16, capY + 3, w * 0.68, 13, 6.5);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${w > 50 ? 9 : 7.5}px 'Instrument Sans', Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagText, x + w / 2, capY + 9.8);
    ctx.restore();
  }

  // Soft vertical studio highlight edge
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(x + 3, y + 6, 3.5, Math.max(0, h - 22));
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
  started: boolean,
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
  const floorH = isGame ? 48 : Math.max(24, h * 0.16);
  const floorTop = h - floorH;

  // 1. Cached Sunlit Isometric Market Aisle Backdrop
  drawCachedBackdrop(ctx, "aisleCard", w, h, 0.48, 0.44, "#e6f4ec", onReady);
  // Subtle airy mist wash so flying mascot & 3D shelving pop crisply
  const veil = ctx.createLinearGradient(0, 0, 0, h);
  veil.addColorStop(0, "rgba(232, 247, 255, 0.56)");
  veil.addColorStop(0.55, "rgba(246, 252, 241, 0.36)");
  veil.addColorStop(1, "rgba(235, 246, 226, 0.20)");
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);

  drawWindowSunbeams(ctx, w, h, timeSec, isGame ? 0.68 : 0.62);

  // 2. Isometric 3D X5 Shelving Towers + Ground Contact Shadows + 3D Collectibles
  const depth = isGame ? 20 : 12;
  for (const g of gates) {
    // Grounded shadow beneath bottom shelf on the tiled floor
    drawIsoShadow(ctx, g.x + g.w * 0.5 + depth * 0.35, floorTop + 8, g.w * 0.65, isGame ? 10 : 6, 0.24, "24, 48, 22");

    drawIsoShelfTower(ctx, g.x, -12, g.w, g.gapY + 12, true, depth, isGame ? 34 : 24, g.tag);
    drawIsoShelfTower(ctx, g.x, g.gapY + g.gap, g.w, floorTop - (g.gapY + g.gap) + 8, false, depth, isGame ? 34 : 24, "");

    if (!g.itemTaken) {
      const bob = Math.sin(timeSec * 4.6 + g.x * 0.04) * (isGame ? 5 : 3);
      const ix = g.x + g.w / 2;
      const iy = g.itemY + bob;
      const glowR = isGame ? 28 : 18;
      const halo = ctx.createRadialGradient(ix, iy, 3, ix, iy, glowR);
      halo.addColorStop(0, g.itemKind === "chizhik" ? "rgba(250, 204, 21, 0.72)" : "rgba(255, 255, 255, 0.85)");
      halo.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ix, iy, glowR, 0, Math.PI * 2);
      ctx.fill();

      drawIsoItem(ctx, g.itemKind, ix, iy, isGame ? 50 : 32, { onReady });
    }
  }

  // 3. Scrolling Isometric Market Floor Strip
  const floorG = ctx.createLinearGradient(0, floorTop, 0, h);
  floorG.addColorStop(0, "#d8b989");
  floorG.addColorStop(0.22, "#c6a16b");
  floorG.addColorStop(1, "#9a7442");
  ctx.fillStyle = floorG;
  ctx.fillRect(0, floorTop, w, floorH);

  const tileW = isGame ? 38 : 26;
  const off = Math.floor(scrollX) % (tileW * 2);
  ctx.fillStyle = "#4caf2c";
  ctx.fillRect(0, floorTop, w, 6);
  ctx.fillStyle = "#8ce04a";
  for (let sx = -tileW * 2; sx < w + tileW * 2; sx += tileW * 2) {
    ctx.beginPath();
    ctx.moveTo(sx - off, floorTop);
    ctx.lineTo(sx - off + tileW, floorTop);
    ctx.lineTo(sx - off + tileW - 8, floorTop + 6);
    ctx.lineTo(sx - off - 8, floorTop + 6);
    ctx.closePath();
    ctx.fill();
  }

  // 4. Dynamic Ground Shadow under Flying Mascot!
  const alt = Math.max(0, Math.min(1, (floorTop - py) / floorTop));
  drawIsoShadow(ctx, px, floorTop + 14, (isGame ? 26 : 17) * (1.2 - alt * 0.55), isGame ? 8 : 5, Math.max(0.08, (1 - alt) * 0.36));

  // 5. Soft Luminous Wind Ribbon Trail
  for (const t of trail) {
    const a = Math.max(0, Math.min(1, t.life * 2.5));
    ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, (isGame ? 7.5 : 4.8) * a, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Defringed Plush 3D Mascot flying through the market aisle!
  const mSize = isGame ? 68 : Math.min(48, h * 0.27);
  const tilt = started ? Math.max(-0.34, Math.min(0.45, vy / 620)) : Math.sin(timeSec * 3.5) * 0.06;
  ctx.save();
  ctx.translate(px, py);
  const mg = ctx.createRadialGradient(0, 0, mSize * 0.1, 0, 0, mSize * 0.62);
  mg.addColorStop(0, "rgba(255, 255, 255, 0.72)");
  mg.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(0, 0, mSize * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawIntegratedMascot(ctx, gender, "cheer", px, py, mSize, {
    rot: tilt,
    shadowAlpha: 0,
    onReady,
  });

  // 7. Particles & Pills
  stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

  // 8. Start hint in game or crisp score pill in preview
  if (isGame && !started) {
    ctx.save();
    ctx.fillStyle = "rgba(22, 46, 28, 0.86)";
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
    drawFastPillBadge(ctx, w - 10, h - 30, scoreBadge, "rgba(255, 255, 255, 0.94)", "#1d5c16");
  }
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
  const px = 122;
  let pipesPassed = 0;
  let bonusPts = 0;
  let chizhik = false;
  let scrollX = 0;
  let shake = 0;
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
    sfx.flap();
    spawnIsoBurst(particles, rings, px - 18, py + 12, "#ffffff", 5, 75);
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
    const gap = Math.max(138, 168 - pipesPassed * 1.1);
    const minGapY = 82;
    const maxGapY = H - 48 - gap - 82;
    const raw = prevGapY + (Math.random() - 0.5) * 240;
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
      tag: pipesCreated % 2 === 0 ? "−50%" : "X5",
    });
  };
  addGate(490);
  addGate(755);

  const triggerHit = () => {
    if (dying || stopped) return;
    dying = true;
    deathTimer = 0.42;
    shake = 12;
    sfx.bad();
    spawnIsoBurst(particles, rings, px, py, "#e30613", 18, 200);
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
    const dt = Math.min((now - last) / 1000, 0.035);
    last = now;
    elapsed += dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 30);

    const speed = 152 + Math.min(82, pipesPassed * 3.5);
    if (!dying) scrollX += (started ? speed : 35) * dt;

    if (dying) {
      deathTimer -= dt;
      if (deathTimer <= 0) { done(); return; }
    } else if (started) {
      vy = Math.min(440, vy + 780 * dt);
      py += vy * dt;

      trail.push({ x: px - 18, y: py + 4, life: 0.36 });
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].x -= speed * dt;
        trail[i].life -= dt;
        if (trail[i].life <= 0) trail.splice(i, 1);
      }

      const lastGate = gates[gates.length - 1];
      if (!lastGate || lastGate.x <= W - 210) {
        addGate(lastGate ? lastGate.x + 265 : W + 60);
      }

      for (let i = gates.length - 1; i >= 0; i--) {
        const p = gates[i];
        p.x -= speed * dt;

        if (!p.passed && p.x + p.w < px) {
          p.passed = true;
          pipesPassed += 1;
          sfx.pickup(1);
          spawnIsoFloat(floats, px + 18, py - 28, "+25", "#ffffff", "#1d5c16", 0.96);
        }
        if (!p.itemTaken && Math.hypot(px - (p.x + p.w / 2), py - p.itemY) < 36) {
          p.itemTaken = true;
          if (p.itemKind === "chizhik") {
            chizhik = true;
            bonusPts += 35;
            sfx.powerup();
            spawnIsoBurst(particles, rings, p.x + p.w / 2, p.itemY, "#eab308", 18, 195);
            spawnIsoFloat(floats, p.x + p.w / 2, p.itemY - 18, "ЧИЖИК ×1.1!", "#eab308", "#1f2937", 1.05);
          } else {
            bonusPts += 15;
            sfx.pickup(4);
            spawnIsoBurst(particles, rings, p.x + p.w / 2, p.itemY, "#ff8c1a", 14, 170);
            spawnIsoFloat(floats, p.x + p.w / 2, p.itemY - 16, "+15", "#ff8c1a", "#ffffff", 0.95);
          }
        }

        const hitTop = circleHitsRect(px, py, 15, p.x, -40, p.w, p.gapY + 40);
        const hitBot = circleHitsRect(px, py, 15, p.x, p.gapY + p.gap, p.w, H - (p.gapY + p.gap));
        if (hitTop || hitBot) {
          triggerHit();
          break;
        }
        if (p.x + p.w < -46) gates.splice(i, 1);
      }

      if (!dying && (py < 18 || py > H - 56)) {
        triggerHit();
      }
    } else {
      py = 250 + Math.sin(elapsed * 3.8) * 10;
    }

    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawFlappyScene(ctx, W, H, "game", scrollX, px, py, vy, started, gates, trail, particles, rings, floats, elapsed, gender, "");
    ctx.restore();

    stepIsoFXOnly(particles, rings, floats, dt);

    const curScore = pipesPassed * 25 + bonusPts;
    const hudKey = `${pipesPassed}|${curScore}|${chizhik ? 1 : 0}`;
    if (hudKey !== lastHudKey) {
      lastHudKey = hudKey;
      hud.innerHTML = `
        <div class="hud-chip"><b>${pipesPassed}</b><span>стеллажей</span></div>
        <div class="hud-chip hot"><b>${curScore}</b><span>очков</span></div>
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

/* ==================== DETERMINISTIC PREVIEW FOR «ПОЛЁТ ПЯТЁРИКА» ==================== */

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
        preloadIsoBundle(["aisleCard", "items", g === "female" ? "squirrelCheer" : "hedgehogCheer"], () => {
          if (!playing && !destroyed) render();
        });
      };

      const reset = () => {
        rng = createSeededRng(7711);
        simTime = 0;
        scrollX = 0;
        score = 0;
        passed = 0;
        py = height * 0.46;
        vy = 0;
        particles = [];
        rings = [];
        floats = [];
        trail = [];
        const gap = Math.max(66, height * 0.44);
        gates = [
          { x: width * 0.52, w: 42, gapY: height * 0.16, gap, passed: false, itemY: height * 0.16 + gap / 2, itemKind: "mandarin", itemTaken: false, tag: "X5" },
          { x: width * 1.00, w: 42, gapY: height * 0.28, gap, passed: false, itemY: height * 0.28 + gap / 2, itemKind: "mandarin", itemTaken: false, tag: "−50%" },
          { x: width * 1.46, w: 42, gapY: height * 0.20, gap, passed: false, itemY: height * 0.20 + gap / 2, itemKind: "chizhik", itemTaken: false, tag: "X5" },
          { x: width * 2.34, w: 42, gapY: height * 0.24, gap, passed: false, itemY: height * 0.24 + gap / 2, itemKind: "chizhik", itemTaken: false, tag: "−50%" },
        ];
      };

      const step = (dt: number) => {
        simTime = Math.min(FLAPPY_PREVIEW_DUR, simTime + dt);
        const speed = width * 0.34;
        const px = width * 0.30;
        scrollX += speed * dt;

        const nextGate = gates.find((g) => g.x + g.w > px - 6) || gates[gates.length - 1];
        const targetY = nextGate ? nextGate.gapY + nextGate.gap * 0.5 : height * 0.42;
        const prevY = py;
        const desiredY = targetY + Math.sin(simTime * 5.2) * 7;
        py += (desiredY - py) * Math.min(1, dt * 6.5);
        vy = (py - prevY) / Math.max(0.008, dt);

        trail.push({ x: px - 14, y: py + 3, life: 0.32 });
        for (let i = trail.length - 1; i >= 0; i--) {
          trail[i].x -= speed * dt;
          trail[i].life -= dt;
          if (trail[i].life <= 0) trail.splice(i, 1);
        }

        for (const g of gates) {
          g.x -= speed * dt;
          if (!g.passed && g.x + g.w < px) {
            g.passed = true;
            passed++;
            score += 25;
            spawnIsoFloat(floats, px + 14, py - 20, "+25", "#ffffff", "#1d5c16", 0.78);
          }
          if (!g.itemTaken && Math.hypot(px - (g.x + g.w / 2), py - g.itemY) < 28) {
            g.itemTaken = true;
            if (g.itemKind === "chizhik") {
              score += 35;
              spawnIsoBurst(particles, rings, g.x + g.w / 2, g.itemY, "#eab308", 16, 120, rng);
              spawnIsoFloat(floats, g.x + g.w / 2, g.itemY - 14, "ЧИЖИК ×1.1!", "#eab308", "#1f2937", 0.80);
            } else {
              score += 15;
              spawnIsoBurst(particles, rings, g.x + g.w / 2, g.itemY, "#ff8c1a", 10, 95, rng);
              spawnIsoFloat(floats, g.x + g.w / 2, g.itemY - 12, "+15", "#ff8c1a", "#ffffff", 0.76);
            }
          }
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const badge = score > 0 ? (passed >= 2 ? `×1.1 · ${score}` : `${score} очк.`) : "";
        drawFlappyScene(
          ctx, width, height, "preview", scrollX, width * 0.30, py, vy, true,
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
