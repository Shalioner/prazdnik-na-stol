/* X5 · Выручаем — «Пары добра X5» 2.5D Emerald Velvet & Brass Card Table Game & Live Preview
   Cycles velvet lounge diorama + elevated oak/brass gaming table + thick 3D flipping cards
   (>= 64px mobile touch targets) with embossed X5 enamel backs & studio Cycles fronts. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoBasketLayer,
  drawIsoComboBubble,
  drawIsoItem,
  drawRoundedPlinthTile,
  drawWindowSunbeams,
  preloadIsoBundle,
  spawnIsoBurst,
  spawnIsoFloat,
  stepAndDrawIsoFX,
  stepIsoFXOnly,
  type IsoFloatPill,
  type IsoItemKey,
  type IsoParticle,
  type IsoShockRing,
  type MascotPose,
} from "./isoAssets";
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

interface MemPairDef {
  sprite: IsoItemKey | "basketIcon";
  label: string;
  color: string;
}

const MEM_PAIRS: MemPairDef[] = [
  { sprite: "badge5ka", label: "Пятёрочка", color: "#e30613" },
  { sprite: "badgePerek", label: "Перекрёсток", color: "#2d8625" },
  { sprite: "chizhik", label: "Чижик ×1.1", color: "#eab308" },
  { sprite: "badgeFund", label: "Выручаем", color: "#0d9488" },
  { sprite: "gift", label: "Праздник", color: "#db2777" },
  { sprite: "basketIcon", label: "Корзина", color: "#3fa535" },
  { sprite: "mandarin", label: "Мандарины", color: "#ff8c1a" },
  { sprite: "milk", label: "Свежесть", color: "#0284c7" },
];

function drawVelvetCardTable(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 22, depth = 11): void {
  // Grounded ambient floor shadow under the velvet gaming table
  ctx.fillStyle = "rgba(18, 42, 24, 0.28)";
  ctx.beginPath();
  ctx.roundRect(x + 3, y + depth + 6, w, h, r);
  ctx.fill();

  // 3D oak outer side thickness
  const wallG = ctx.createLinearGradient(x, y + h, x + w, y + h);
  wallG.addColorStop(0, "#9e753a");
  wallG.addColorStop(0.5, "#7f5b28");
  wallG.addColorStop(1, "#66471c");
  ctx.fillStyle = wallG;
  ctx.beginPath();
  ctx.roundRect(x, y + depth, w, h, r);
  ctx.fill();

  // Warm oak & brass table rim
  const rimG = ctx.createLinearGradient(x, y, x + w, y + h);
  rimG.addColorStop(0, "#e5c687");
  rimG.addColorStop(0.55, "#c59d58");
  rimG.addColorStop(1, "#a67d3d");
  ctx.fillStyle = rimG;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 244, 210, 0.85)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Recessed emerald velvet gaming surface
  const pad = Math.max(8, Math.round(r * 0.48));
  const vx = x + pad;
  const vy = y + pad;
  const vw = w - pad * 2;
  const vh = h - pad * 2;
  const vr = Math.max(8, r - 8);
  const feltG = ctx.createRadialGradient(vx + vw * 0.38, vy + vh * 0.30, 10, vx + vw * 0.5, vy + vh * 0.5, Math.max(vw, vh) * 0.72);
  feltG.addColorStop(0, "#2f8548");
  feltG.addColorStop(0.6, "#1c6132");
  feltG.addColorStop(1, "#124222");
  ctx.fillStyle = feltG;
  ctx.beginPath();
  ctx.roundRect(vx, vy, vw, vh, vr);
  ctx.fill();

  // Brushed gold inlay border inside velvet
  ctx.strokeStyle = "rgba(246, 213, 122, 0.58)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(vx + 3.5, vy + 3.5, vw - 7, vh - 7, Math.max(6, vr - 3));
  ctx.stroke();
}

function drawCardSymbol(ctx: CanvasRenderingContext2D, sprite: IsoItemKey | "basketIcon", x: number, y: number, sz: number, onReady?: () => void): void {
  if (sprite === "basketIcon") {
    drawIsoBasketLayer(ctx, false, "back", x, y, sz * 1.08, onReady);
    drawIsoBasketLayer(ctx, false, "front", x, y, sz * 1.08, onReady);
  } else {
    drawIsoItem(ctx, sprite, x, y, sz, { outline: "soft", onReady });
  }
}

function drawFlippingCard(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  flip01: number,
  matched: boolean,
  isErr: boolean,
  def: MemPairDef,
  compact: boolean,
  onReady?: () => void,
): void {
  const flipScale = Math.max(0.10, Math.abs(Math.cos(flip01 * Math.PI)));
  const faceUp = flip01 >= 0.5;
  const lift = flip01 > 0.04 && flip01 < 0.96 ? Math.sin(flip01 * Math.PI) * (compact ? 9 : 14) : matched ? 2 : 0;
  const rad = compact ? 9 : 14;
  const depth = compact ? 3.5 : 5;

  ctx.save();
  ctx.translate(cx, cy - lift);
  ctx.scale(flipScale, 1);

  if (faceUp) {
    const topFill = matched ? "#eafbe6" : "#ffffff";
    const edgeFill = isErr ? "#dc2626" : matched ? "#7cc96f" : "#c8d9c2";
    const strokeCol = isErr ? "#e30613" : matched ? "#3fa535" : "rgba(180, 202, 174, 0.72)";
    drawRoundedPlinthTile(ctx, -w / 2, -h / 2, w, h - depth, rad, depth, topFill, edgeFill, strokeCol, matched || isErr ? 2.2 : 1.2);

    if (flipScale > 0.28) {
      // Subtle category-tinted studio halo behind emblem
      const hg = ctx.createRadialGradient(0, compact ? -2 : -7, 2, 0, compact ? -2 : -7, w * 0.40);
      hg.addColorStop(0, `${def.color}22`);
      hg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, compact ? -2 : -7, w * 0.40, 0, Math.PI * 2);
      ctx.fill();

      const artSz = compact ? Math.min(w, h) * 0.72 : Math.min(w, h) * 0.62;
      const artY = compact ? -depth * 0.5 : -10;
      drawCardSymbol(ctx, def.sprite, 0, artY, artSz, onReady);

      if (!compact) {
        ctx.fillStyle = matched ? "#1b5e18" : "#223927";
        ctx.font = "800 9.8px 'Instrument Sans', Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(def.label, 0, h / 2 - depth - 10);
      }
    }
  } else {
    // Rich embossed X5 emerald enamel card back with brushed gold inner frame
    const backG = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    backG.addColorStop(0, "#2c914b");
    backG.addColorStop(1, "#16542b");
    drawRoundedPlinthTile(ctx, -w / 2, -h / 2, w, h - depth, rad, depth, backG, "#0e3b1e", "#76d185", 1.5);

    if (flipScale > 0.30) {
      // Inner gold filigree border
      ctx.strokeStyle = "rgba(248, 224, 146, 0.58)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - depth - 10, Math.max(4, rad - 4));
      ctx.stroke();

      // Subtle embossed diamond watermark
      const dw = w * 0.24;
      const dh = (h - depth) * 0.24;
      ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
      ctx.beginPath();
      ctx.moveTo(0, -dh - depth * 0.5);
      ctx.lineTo(dw, -depth * 0.5);
      ctx.lineTo(0, dh - depth * 0.5);
      ctx.lineTo(-dw, -depth * 0.5);
      ctx.closePath();
      ctx.fill();

      // Glossy X5 medallion badge cleanly centered
      const br = compact ? Math.min(w, h) * 0.26 : 19;
      const bg = ctx.createLinearGradient(0, -br, 0, br);
      bg.addColorStop(0, "rgba(255, 255, 255, 0.28)");
      bg.addColorStop(1, "rgba(255, 255, 255, 0.08)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, -depth * 0.5, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(254, 240, 138, 0.72)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${compact ? 11 : 15}px 'Instrument Sans', Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("X5", 0, -depth * 0.5 + 0.6);
    }
  }

  ctx.restore();
}

/* ==================== 1. PLAYABLE 2.5D «ПАРЫ ДОБРА X5» ==================== */

export function startIsoMemoriesGame(
  root: HTMLElement,
  ctxInfo: {
    gender?: string;
    onFinish: (gameId: string, score: number, won: boolean, extras?: Record<string, unknown>) => void;
  },
  sfx: {
    click(): void;
    pickup(combo?: number): void;
    bad(): void;
    win(): void;
    over(): void;
  },
): () => void {
  const W = 456;
  const H = 484;
  const gender = ctxInfo.gender || "male";

  preloadIsoBundle([
    "velvetCard",
    "items",
    "basket",
    gender === "female" ? "squirrelIdle" : "hedgehogIdle",
    gender === "female" ? "squirrelCheer" : "hedgehogCheer",
    gender === "female" ? "squirrelHeart" : "hedgehogHeart",
  ]);

  const deck = [...MEM_PAIRS, ...MEM_PAIRS].sort(() => Math.random() - 0.5);
  const revealed = new Array(deck.length).fill(true);
  const matched = new Array(deck.length).fill(false);
  const flipAnim = new Array(deck.length).fill(1);
  const wrongShake = new Array(deck.length).fill(0);

  let lives = 7;
  let found = 0;
  let score = 0;
  let combo = 1;
  let locked = true;
  let open: number[] = [];
  let destroyed = false;
  let elapsed = 0;
  let cheerTimer = 0.6;
  let hurtTimer = 0;
  let hitStop = 0;
  let camKick = 0;
  let flashGold = 0;
  let comboBubbleText = "";
  let comboBubbleX = W * 0.5;
  let comboBubbleY = H * 0.35;
  let comboBubbleTimer = 0;
  let mascotTag = "";
  let mascotTagTone: "green" | "gold" | "red" = "green";
  let mascotTagTimer = 0;
  let previewLeft = 3.0;

  const particles: IsoParticle[] = [];
  const rings: IsoShockRing[] = [];
  const floats: IsoFloatPill[] = [];

  const hud = document.createElement("div");
  hud.className = "studio-hud";
  const previewBar = document.createElement("div");
  previewBar.className = "mem-preview-bar";
  previewBar.innerHTML = `<div class="mem-preview-fill"></div>`;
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
  const hint = document.createElement("div");
  hint.className = "studio-hint";
  hint.textContent = "Запомни карточки за 3 сек и открывай пары подряд до ×4 комбо!";
  root.append(hud, previewBar, canvas, hint);

  let lastHudKey = "";
  const syncHud = () => {
    const key = `${found}|${score}|${combo}|${lives}`;
    if (key === lastHudKey) return;
    lastHudKey = key;
    // Concise labels guarantee single-row HUD on 390px mobile even at 4-digit scores!
    hud.innerHTML = `
      <div class="hud-chip"><b>${found}/${MEM_PAIRS.length}</b><span>пар</span></div>
      <div class="hud-chip"><b>${score}</b><span>очк.</span></div>
      <div class="hud-chip ${combo >= 3 ? "fever" : combo > 1 ? "hot" : ""}"><b>×${combo}</b><span>комбо</span></div>
      <div class="hud-chip ${lives <= 2 ? "danger" : ""}"><b>${lives}</b><span>жизн.</span></div>
    `;
  };
  syncHud();

  requestAnimationFrame(() => {
    const fill = previewBar.querySelector<HTMLElement>(".mem-preview-fill");
    if (fill) fill.style.width = "0%";
  });

  // 2.5D Emerald Velvet Table Geometry: 4x4 grid -> each card is 84x84 logical (~65x65 CSS px on 390px mobile!)
  const tableX = 24;
  const tableY = 12;
  const tableW = 408;
  const tableH = 404;
  const pad = 18;
  const gap = 9;
  const cardW = (tableW - pad * 2 - gap * 3) / 4;
  const cardH = (tableH - pad * 2 - gap * 3) / 4;

  const cardCenter = (r: number, c: number) => ({
    x: tableX + pad + c * (cardW + gap) + cardW / 2,
    y: tableY + pad + r * (cardH + gap) + cardH / 2,
  });

  const hitTestCard = (cx: number, cy: number): number | null => {
    const gx = cx - (tableX + pad);
    const gy = cy - (tableY + pad);
    if (gx < -6 || gy < -6 || gx > tableW - pad * 2 + 6 || gy > tableH - pad * 2 + 6) return null;
    const c = Math.max(0, Math.min(3, Math.floor(gx / (cardW + gap))));
    const r = Math.max(0, Math.min(3, Math.floor(gy / (cardH + gap))));
    return r * 4 + c;
  };

  let previewT: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    if (destroyed) return;
    revealed.fill(false);
    locked = false;
    previewBar.style.display = "none";
  }, 3000);

  let flipT: ReturnType<typeof setTimeout> | null = null;
  let winT: ReturnType<typeof setTimeout> | null = null;

  const onPick = (idx: number) => {
    if (destroyed || locked || revealed[idx] || matched[idx]) return;
    sfx.click();
    revealed[idx] = true;
    open.push(idx);
    if (open.length === 2) {
      locked = true;
      const [a, b] = open;
      const pa = cardCenter(Math.floor(a / 4), a % 4);
      const pb = cardCenter(Math.floor(b / 4), b % 4);
      if (deck[a].label === deck[b].label) {
        matched[a] = true;
        matched[b] = true;
        found += 1;
        const gained = 40 * combo;
        score += gained;
        sfx.pickup(combo + 2);
        cheerTimer = combo >= 2 ? 1.55 : 0.95;
        if (combo >= 2) {
          hitStop = 0.045;
          camKick = 0.7;
          flashGold = combo >= 3 ? 0.8 : 0.45;
          comboBubbleText = `КОМБО ×${combo}!`;
          comboBubbleX = (pa.x + pb.x) / 2;
          comboBubbleY = Math.max(38, Math.min(pa.y, pb.y) - 42);
          comboBubbleTimer = 1.25;
          mascotTag = combo >= 3 ? "Огонь!" : `×${combo}!`;
          mascotTagTone = combo >= 3 ? "gold" : "green";
          mascotTagTimer = 1.1;
        } else {
          mascotTag = "Пара!";
          mascotTagTone = "green";
          mascotTagTimer = 0.85;
          spawnIsoFloat(
            floats,
            (pa.x + pb.x) / 2,
            Math.min(pa.y, pb.y) - 18,
            `+${gained} ПАРА!`,
            "#ffffff",
            "#1d5c16",
            0.98,
            { minY: 42, maxX: W - 54 },
          );
        }

        spawnIsoBurst(particles, rings, pa.x, pa.y, deck[a].color, 15, 160, Math.random, false);
        spawnIsoBurst(particles, rings, pb.x, pb.y, deck[b].color, 15, 160, Math.random, false);

        combo = Math.min(4, combo + 1);
        open = [];
        locked = false;
        syncHud();

        if (found === MEM_PAIRS.length) {
          sfx.win();
          winT = setTimeout(() => {
            if (destroyed) return;
            destroyed = true;
            ctxInfo.onFinish("memories", score + lives * 25, true, {
              summary: `Все ${MEM_PAIRS.length} пар добра X5 найдены! Осталось жизней: ${lives}`,
            });
          }, 420);
        }
      } else {
        lives -= 1;
        combo = 1;
        wrongShake[a] = 0.45;
        wrongShake[b] = 0.45;
        hurtTimer = 0.65;
        comboBubbleTimer = 0;
        mascotTag = "Мимо!";
        mascotTagTone = "red";
        mascotTagTimer = 0.8;
        sfx.bad();
        syncHud();
        flipT = setTimeout(() => {
          if (destroyed) return;
          revealed[a] = false;
          revealed[b] = false;
          open = [];
          locked = false;
          if (lives <= 0) {
            destroyed = true;
            sfx.over();
            ctxInfo.onFinish("memories", score, false, {
              summary: `Найдено ${found} из ${MEM_PAIRS.length} пар. Попробуй ещё раз!`,
            });
          }
        }, 650);
      }
    }
  };

  const onPtrDown = (e: PointerEvent) => {
    if (destroyed) return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const idx = hitTestCard(x, y);
    if (idx !== null) onPick(idx);
  };
  canvas.addEventListener("pointerdown", onPtrDown);

  let raf = 0;
  let last = performance.now();

  const loop = (now: number) => {
    if (destroyed) return;
    const rawDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += rawDt;
    if (hitStop > 0) hitStop = Math.max(0, hitStop - rawDt);
    const animDt = hitStop > 0 ? rawDt * 0.14 : rawDt;

    if (previewLeft > 0) previewLeft = Math.max(0, previewLeft - rawDt);
    if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - rawDt);
    if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - rawDt);
    if (camKick > 0) camKick = Math.max(0, camKick - rawDt * 4.5);
    if (flashGold > 0) flashGold = Math.max(0, flashGold - rawDt * 2.2);
    if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - rawDt);
    if (mascotTagTimer > 0) mascotTagTimer = Math.max(0, mascotTagTimer - rawDt);

    for (let i = 0; i < deck.length; i++) {
      const target = revealed[i] || matched[i] ? 1 : 0;
      const diff = target - flipAnim[i];
      if (Math.abs(diff) > 0.005) {
        flipAnim[i] += Math.sign(diff) * Math.min(Math.abs(diff), animDt * 4.6);
      } else {
        flipAnim[i] = target;
      }
      if (wrongShake[i] > 0) wrongShake[i] = Math.max(0, wrongShake[i] - rawDt);
    }

    ctx.save();
    if (camKick > 0.001) {
      const z = 1 + camKick * 0.020;
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(z, z);
      ctx.translate(-W * 0.5, -H * 0.5);
    }

    drawCachedBackdrop(ctx, "velvetCard", W, H, 0.50, 0.50, "#e5f2e8");
    drawWindowSunbeams(ctx, W, H, elapsed, 0.70);

    if (flashGold > 0) {
      const fg = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, W * 0.65);
      fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
      fg.addColorStop(1, "rgba(255, 224, 102, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }

    // Centered 2.5D Emerald Velvet & Brass Card Table
    drawVelvetCardTable(ctx, tableX, tableY, tableW, tableH, 22, 10);

    // 4x4 3D Flipping Cards
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const idx = r * 4 + c;
        const p = cardCenter(r, c);
        const shk = wrongShake[idx] > 0 ? Math.sin(wrongShake[idx] * 48) * 5 : 0;
        drawFlippingCard(ctx, p.x + shk, p.y, cardW, cardH, flipAnim[idx], matched[idx], wrongShake[idx] > 0, deck[idx], false);
      }
    }

    // Status pill cleanly on lower-left oak floor + grounded mascot on lower-right
    ctx.fillStyle = "rgba(255, 255, 255, 0.90)";
    ctx.beginPath();
    ctx.roundRect(24, H - 46, 236, 30, 15);
    ctx.fill();
    ctx.strokeStyle = "rgba(45, 134, 37, 0.22)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#1d4628";
    ctx.font = "700 11.5px 'Instrument Sans', Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      previewLeft > 0 ? `Запоминай расположение: ${Math.ceil(previewLeft)}с...` : `Открыто пар: ${found} из ${MEM_PAIRS.length} · Серия ×${combo}`,
      38,
      H - 31,
    );

    const mPose: MascotPose =
      hurtTimer > 0
        ? "wince"
        : cheerTimer > 0
          ? "cheer"
          : combo >= 3 || found >= 6
            ? "heart"
            : "idle";
    const mHop =
      hurtTimer > 0
        ? 0
        : cheerTimer > 0
          ? Math.abs(Math.sin(elapsed * 13)) * 8
          : Math.sin(elapsed * 2.4) * 1.8;
    drawIntegratedMascot(ctx, gender, mPose, W - 46, H - 42, 78, {
      hop: mHop,
      wincePhase: hurtTimer,
      sparkle: cheerTimer > 0 ? Math.min(1, cheerTimer) : combo >= 3 ? 0.9 : 0,
      timeSec: elapsed,
      reactionText: mascotTagTimer > 0 ? mascotTag : undefined,
      reactionTone: mascotTagTone,
      canvasWidth: W,
    });

    if (comboBubbleTimer > 0 && comboBubbleText) {
      const isGold = comboBubbleText.includes("×3") || comboBubbleText.includes("×4");
      drawIsoComboBubble(ctx, comboBubbleX, comboBubbleY, comboBubbleText, {
        bgTop: isGold ? "#fbbf24" : "#3fa535",
        bgBot: isGold ? "#d97706" : "#1f6e1a",
        fg: isGold ? "#3b1d02" : "#ffffff",
        alpha: Math.min(1, comboBubbleTimer * 3),
        maxW: W,
      });
    }

    stepAndDrawIsoFX(ctx, particles, rings, floats, rawDt);
    ctx.restore();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    if (previewT) clearTimeout(previewT);
    if (flipT) clearTimeout(flipT);
    if (winT) clearTimeout(winT);
    canvas.removeEventListener("pointerdown", onPtrDown);
  };
}

/* ==================== 2. 100%-SYNCED 2.5D PREVIEW FOR «ПАРЫ ДОБРА X5» ==================== */

const MEM_DURATION = 4.8;

export function createMemoriesPreviewEntry(): GamePreviewEntry {
  return {
    id: "memories",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0;
      let playing = false;
      let paused = false;
      let destroyed = false;
      let assetsRequested = false;
      let simTime = 0;
      let lastTs = 0;
      let score = 0;
      let combo = 1;
      let cheerTimer = 0;
      let flashGold = 0;
      let comboBubbleText = "";
      let comboBubbleTimer = 0;
      let rng = createSeededRng(40444);
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let matchFlags = [false, false, false];

      const DECK_DEFS: MemPairDef[] = [
        MEM_PAIRS[0], MEM_PAIRS[2], MEM_PAIRS[4], MEM_PAIRS[1],
        MEM_PAIRS[4], MEM_PAIRS[0], MEM_PAIRS[1], MEM_PAIRS[2],
      ];

      const ensureAssets = () => {
        if (assetsRequested) return;
        assetsRequested = true;
        const g = mountCtx.getGender();
        preloadIsoBundle(
          [
            "velvetCard",
            "items",
            g === "female" ? "squirrelIdle" : "hedgehogIdle",
            g === "female" ? "squirrelCheer" : "hedgehogCheer",
            g === "female" ? "squirrelHeart" : "hedgehogHeart",
          ],
          () => {
            if (!playing && !destroyed) render();
          },
        );
      };

      const tableGeom = () => {
        const tw = Math.min(width * 0.61, 214);
        const th = Math.min(height * 0.66, 120);
        const tx = Math.max(30, width * 0.42 - tw / 2);
        const ty = height - th - 15;
        const pad = 10;
        const gap = 5;
        const cw = (tw - pad * 2 - gap * 3) / 4;
        const ch = (th - pad * 2 - gap) / 2;
        return { tx, ty, tw, th, pad, gap, cw, ch };
      };

      const cardPos = (r: number, c: number) => {
        const g = tableGeom();
        return {
          x: g.tx + g.pad + c * (g.cw + g.gap) + g.cw / 2,
          y: g.ty + g.pad + r * (g.ch + g.gap) + g.ch / 2,
          cw: g.cw,
          ch: g.ch,
        };
      };

      const flipOf = (idx: number, t: number): number => {
        if (t < 0.38) return 1;
        if (t < 0.68) return 1 - (t - 0.38) / 0.30;
        if (idx === 0) return t >= 0.82 ? Math.min(1, (t - 0.82) / 0.28) : 0;
        if (idx === 5) return t >= 1.10 ? Math.min(1, (t - 1.10) / 0.28) : 0;
        if (idx === 1) return t >= 1.90 ? Math.min(1, (t - 1.90) / 0.28) : 0;
        if (idx === 7) return t >= 2.18 ? Math.min(1, (t - 2.18) / 0.28) : 0;
        if (idx === 2) return t >= 3.00 ? Math.min(1, (t - 3.00) / 0.28) : 0;
        if (idx === 4) return t >= 3.28 ? Math.min(1, (t - 3.28) / 0.28) : 0;
        // Leave last pair face-down in final frame so embossed X5 backs & studio fronts BOTH shine!
        return 0;
      };

      const isMatched = (idx: number, t: number): boolean => {
        if ((idx === 0 || idx === 5) && t >= 1.40) return true;
        if ((idx === 1 || idx === 7) && t >= 2.48) return true;
        if ((idx === 2 || idx === 4) && t >= 3.58) return true;
        return false;
      };

      const reset = () => {
        rng = createSeededRng(40444);
        simTime = 0;
        score = 0;
        combo = 1;
        cheerTimer = 0;
        flashGold = 0;
        comboBubbleText = "";
        comboBubbleTimer = 0;
        matchFlags = [false, false, false];
        particles = [];
        rings = [];
        floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(MEM_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);
        if (flashGold > 0) flashGold = Math.max(0, flashGold - dt * 2.1);
        if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - dt);

        if (!matchFlags[0] && simTime >= 1.40) {
          matchFlags[0] = true;
          score += 40;
          combo = 2;
          cheerTimer = 0.9;
          for (const i of [0, 5]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y, "#e30613", 10, 105, rng, false);
          }
          const p5 = cardPos(1, 1);
          spawnIsoFloat(floats, p5.x, p5.y - 14, "+40 ПАРА!", "#ffffff", "#1d5c16", 0.80, { minY: 32, maxY: height - 42 });
        }
        if (!matchFlags[1] && simTime >= 2.48) {
          matchFlags[1] = true;
          score += 80;
          combo = 3;
          cheerTimer = 1.4;
          flashGold = 0.6;
          for (const i of [1, 7]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y, "#f59e0b", 13, 120, rng, false);
          }
          comboBubbleText = "КОМБО ×3!";
          comboBubbleTimer = 1.05;
        }
        if (!matchFlags[2] && simTime >= 3.58) {
          matchFlags[2] = true;
          score += 120;
          combo = 4;
          cheerTimer = 1.8;
          flashGold = 0.85;
          for (const i of [2, 4]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y, "#3fa535", 14, 125, rng, false);
          }
          comboBubbleText = "КОМБО ×4!";
          comboBubbleTimer = 1.85;
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        drawCachedBackdrop(ctx, "velvetCard", width, height, 0.5, 0.52, "#e5f2e8", onReady);
        drawWindowSunbeams(ctx, width, height, simTime, 0.72);

        if (flashGold > 0) {
          const fg = ctx.createRadialGradient(width * 0.45, height * 0.5, 12, width * 0.45, height * 0.5, width * 0.6);
          fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
          fg.addColorStop(1, "rgba(255, 224, 102, 0)");
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, width, height);
        }

        // Identical 2.5D Emerald Velvet & Brass Card Table matching real game!
        const g = tableGeom();
        drawVelvetCardTable(ctx, g.tx, g.ty, g.tw, g.th, 15, 7);

        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 4; c++) {
            const idx = r * 4 + c;
            const p = cardPos(r, c);
            drawFlippingCard(ctx, p.x, p.y, p.cw, p.ch, flipOf(idx, simTime), isMatched(idx, simTime), false, DECK_DEFS[idx], true, onReady);
          }
        }

        // Grounded Mascot on right side matching gameplay orientation!
        const pose: MascotPose = combo >= 4 && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 7 : Math.sin(simTime * 2.4) * 1.6;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.85, height * 0.60, Math.min(82, height * 0.44), {
          hop,
          sparkle: cheerTimer > 0 ? 0.85 : combo >= 4 ? 0.9 : 0,
          timeSec: simTime,
          reactionText: combo >= 4 ? "×4!" : combo >= 2 && cheerTimer > 0 ? "Пара!" : undefined,
          reactionTone: combo >= 4 ? "gold" : "green",
          canvasWidth: width,
          onReady,
        });

        // Bubble positioned cleanly above the velvet table top rim — zero overlap with cards!
        if (comboBubbleTimer > 0 && comboBubbleText) {
          const isGold = comboBubbleText.includes("×4");
          drawIsoComboBubble(ctx, g.tx + g.tw * 0.50, Math.max(22, g.ty - 6), comboBubbleText, {
            bgTop: isGold ? "#fbbf24" : "#3fa535",
            bgBot: isGold ? "#d97706" : "#1f6e1a",
            fg: isGold ? "#3b1d02" : "#ffffff",
            alpha: Math.min(1, comboBubbleTimer * 3),
            maxW: width,
            compact: true,
          });
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        if (score > 0) {
          drawFastPillBadge(
            ctx,
            width - 10,
            height - 30,
            `×${combo} · ${score}`,
            combo >= 4 ? "rgba(245, 158, 11, 0.96)" : "rgba(255, 255, 255, 0.95)",
            combo >= 4 ? "#ffffff" : "#1d5c16",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        ensureAssets();
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(MEM_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const wallDt = (now - lastTs) / 1000;
        lastTs = now;
        advanceSubsteps(wallDt, MEM_DURATION - simTime, step);
        render();
        if (simTime >= MEM_DURATION - 0.0005) {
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
        renderFinalFrame() { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(MEM_DURATION); },
        seekTo(p) { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(p * MEM_DURATION); },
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
