/* X5 · Выручаем — «Пары добра X5» Studio-Isometric Velvet Lounge Diorama Game & Live Preview
   Blender Cycles emerald velvet & brass gaming table + Group A studio medallions/items +
   Group D hit-stop / combo bubbles / burst FX + Group B grounded reactive mascot. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoBasketLayer,
  drawIsoComboBubble,
  drawIsoItem,
  drawIsoShadow,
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
import { drawIsoPlinthTile } from "./isoMatch3Diorama";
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

function drawCardSymbol(ctx: CanvasRenderingContext2D, sprite: IsoItemKey | "basketIcon", x: number, y: number, sz: number, onReady?: () => void) {
  if (sprite === "basketIcon") {
    drawIsoBasketLayer(ctx, false, "back", x, y, sz * 1.08, onReady);
    drawIsoBasketLayer(ctx, false, "front", x, y, sz * 1.08, onReady);
  } else {
    drawIsoItem(ctx, sprite, x, y, sz, { outline: "soft", onReady });
  }
}

/* ==================== 1. PLAYABLE ISOMETRIC «ПАРЫ ДОБРА X5» ==================== */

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
  const H = 456;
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
  let comboBubbleY = H * 0.4;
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
  hint.textContent = "Запомни расположение карточек за 3 сек и открывай пары подряд до ×4 комбо!";
  root.append(hud, previewBar, canvas, hint);

  let lastHudKey = "";
  const syncHud = () => {
    const key = `${found}|${score}|${combo}|${lives}`;
    if (key === lastHudKey) return;
    lastHudKey = key;
    hud.innerHTML = `
      <div class="hud-chip"><b>${found}/${MEM_PAIRS.length}</b><span>пар</span></div>
      <div class="hud-chip"><b>${score}</b><span>очков</span></div>
      <div class="hud-chip ${combo >= 3 ? "fever" : combo > 1 ? "hot" : ""}"><b>×${combo}</b><span>комбо</span></div>
      <div class="hud-chip ${lives <= 2 ? "danger" : ""}"><b>${lives}</b><span>жизней</span></div>
    `;
  };
  syncHud();

  requestAnimationFrame(() => {
    const fill = previewBar.querySelector<HTMLElement>(".mem-preview-fill");
    if (fill) fill.style.width = "0%";
  });

  const stepX = 48.0;
  const stepY = 27.5;
  const ox = W * 0.475;
  const oy = 110;

  const cardCenter = (r: number, c: number) => ({
    x: ox + (c - r) * stepX,
    y: oy + (c + r) * stepY,
  });

  const hitTestCard = (cx: number, cy: number): number | null => {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const p = cardCenter(r, c);
        const nx = (cx - p.x) / (stepX * 0.94);
        const ny = (cy - p.y) / (stepY * 1.06);
        const d = Math.abs(nx) + Math.abs(ny);
        if (d <= 1.24 && d < bestDist) {
          bestDist = d;
          bestIdx = r * 4 + c;
        }
      }
    }
    return bestIdx >= 0 ? bestIdx : null;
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
          comboBubbleY = Math.min(pa.y, pb.y) - 42;
          comboBubbleTimer = 1.25;
          mascotTag = combo >= 3 ? "Огонь!" : `×${combo}!`;
          mascotTagTone = combo >= 3 ? "gold" : "green";
          mascotTagTimer = 1.1;
        } else {
          mascotTag = "Пара!";
          mascotTagTone = "green";
          mascotTagTimer = 0.85;
        }

        spawnIsoBurst(particles, rings, pa.x, pa.y - 6, deck[a].color, 15, 160, Math.random, true);
        spawnIsoBurst(particles, rings, pb.x, pb.y - 6, deck[b].color, 15, 160, Math.random, true);
        spawnIsoFloat(
          floats,
          (pa.x + pb.x) / 2,
          Math.min(pa.y, pb.y) - 20,
          combo > 1 ? `+${gained} ×${combo}!` : `+${gained} ПАРА!`,
          combo >= 3 ? "#f59e0b" : combo === 2 ? "#2d8625" : "#ffffff",
          combo > 1 ? "#ffffff" : "#1d5c16",
          combo > 1 ? 1.08 : 0.98,
          { minY: 42, maxX: W - 54 },
        );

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
      const z = 1 + camKick * 0.022;
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(z, z);
      ctx.translate(-W * 0.5, -H * 0.5);
    }

    drawCachedBackdrop(ctx, "velvetCard", W, H, 0.50, 0.50, "#e5f2e8");
    drawWindowSunbeams(ctx, W, H, elapsed, 0.72);

    if (flashGold > 0) {
      const fg = ctx.createRadialGradient(W * 0.5, H * 0.48, 20, W * 0.5, H * 0.48, W * 0.65);
      fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
      fg.addColorStop(1, "rgba(255, 224, 102, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }

    // Isometric Oak & Emerald Velvet Gaming Table Plinth under the 4x4 card grid
    const mid = cardCenter(1.5, 1.5);
    drawIsoShadow(ctx, mid.x, mid.y + 20, stepX * 4.7, stepY * 4.7, 0.28, "16, 42, 22");
    drawIsoPlinthTile(ctx, mid.x, mid.y + 8, stepX * 4.55, stepY * 4.55, 15, "#caa76b", "#9b7438", "#7d5b27", "#f6e4ba");
    drawIsoPlinthTile(ctx, mid.x, mid.y + 4, stepX * 4.25, stepY * 4.25, 4, "#1e6132", "#144522", "#0f371b", "#45a15c");

    // Render 4x4 3D Isometric Flipping Cards in strict painter's order (r + c)
    for (let sum = 0; sum <= 6; sum++) {
      for (let r = 0; r < 4; r++) {
        const c = sum - r;
        if (c < 0 || c >= 4) continue;
        const idx = r * 4 + c;
        const p = cardCenter(r, c);
        const fl = flipAnim[idx];
        const isM = matched[idx];
        const flipScale = Math.max(0.14, Math.abs(Math.cos(fl * Math.PI)));
        const faceUp = fl >= 0.5;
        const lift = fl > 0.04 && fl < 0.96 ? Math.sin(fl * Math.PI) * 15 : isM ? 3 : 0;
        const shk = wrongShake[idx] > 0 ? Math.sin(wrongShake[idx] * 48) * 5 : 0;

        drawIsoShadow(ctx, p.x + shk, p.y + stepY * 0.92 + 5, stepX * 0.78, stepY * 0.52, isM ? 0.24 : 0.18);
        ctx.save();
        ctx.translate(p.x + shk, p.y - lift);
        ctx.scale(flipScale, 1);

        const isErr = wrongShake[idx] > 0;
        drawIsoPlinthTile(
          ctx,
          0,
          0,
          stepX * 0.88,
          stepY * 0.88,
          6,
          faceUp ? (isM ? "#eafbe6" : "#ffffff") : "#1f733d",
          faceUp ? (isM ? "#b8e4b0" : "#cfe6ca") : "#15522b",
          faceUp ? (isM ? "#96d48a" : "#b2d5ac") : "#0e3c1f",
          isErr ? "#e30613" : isM ? "#3fa535" : faceUp ? "#ffffff" : "#67c977",
        );

        if (faceUp && flipScale > 0.28) {
          drawCardSymbol(ctx, deck[idx].sprite, 0, -stepY * 0.28, stepX * 1.18);
        } else if (!faceUp && flipScale > 0.34) {
          ctx.fillStyle = "rgba(255,255,255,0.94)";
          ctx.font = "900 13.5px 'Instrument Sans', Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("X5", 0, 1);
        }
        ctx.restore();
      }
    }

    // Grounded Plush Mascot standing cleanly on the bottom-right oak floor beside the velvet table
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
          ? Math.abs(Math.sin(elapsed * 13)) * 10
          : Math.sin(elapsed * 2.4) * 2;
    drawIntegratedMascot(ctx, gender, mPose, W * 0.87, H * 0.80, 108, {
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

/* ==================== 2. LIVE DETERMINISTIC PREVIEW FOR «ПАРЫ ДОБРА X5» ==================== */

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
      let comboBubbleX = 0;
      let comboBubbleY = 0;
      let comboBubbleTimer = 0;
      let rng = createSeededRng(40444);
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let matchFlags = [false, false, false];

      const DECK: IsoItemKey[] = ["badge5ka", "chizhik", "gift", "badgePerek", "gift", "badge5ka", "badgePerek", "chizhik"];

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

      const cardPos = (r: number, c: number) => {
        const rx = Math.min(26, width * 0.078);
        const ry = rx * 0.55;
        const ox = width * 0.46;
        const oy = height * 0.45;
        return {
          x: ox + (c - r * 1.1) * rx * 1.12,
          y: oy + (c * 0.52 + r * 1.15) * ry * 1.12,
          rx,
          ry,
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
        if (idx === 3 || idx === 6) return t >= 4.10 ? Math.min(1, (t - 4.10) / 0.30) : 0;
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
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#e30613", 10, 105, rng, true);
          }
          const p5 = cardPos(1, 1);
          spawnIsoFloat(floats, p5.x, p5.y - 16, "+40 ПАРА!", "#ffffff", "#1d5c16", 0.80, { minY: 36, maxY: height - 42 });
        }
        if (!matchFlags[1] && simTime >= 2.48) {
          matchFlags[1] = true;
          score += 80;
          combo = 3;
          cheerTimer = 1.4;
          flashGold = 0.6;
          for (const i of [1, 7]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#f59e0b", 13, 120, rng, true);
          }
          const p1 = cardPos(0, 1);
          comboBubbleText = "КОМБО ×3!";
          comboBubbleX = p1.x + 12;
          comboBubbleY = p1.y - 28;
          comboBubbleTimer = 1.05;
          spawnIsoFloat(floats, p1.x + 12, p1.y - 18, "+80 ×2!", "#2d8625", "#ffffff", 0.84, { minY: 36, maxY: height - 42 });
        }
        if (!matchFlags[2] && simTime >= 3.58) {
          matchFlags[2] = true;
          score += 120;
          combo = 4;
          cheerTimer = 1.8;
          flashGold = 0.85;
          for (const i of [2, 4]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#3fa535", 15, 130, rng, true);
          }
          const p2 = cardPos(0, 2);
          comboBubbleText = "КОМБО ×4!";
          comboBubbleX = p2.x;
          comboBubbleY = p2.y - 32;
          comboBubbleTimer = 1.85;
          spawnIsoFloat(floats, p2.x, p2.y - 18, "+120 ×4!", "#f59e0b", "#ffffff", 0.84, { minY: 36, maxY: height - 42 });
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        drawCachedBackdrop(ctx, "velvetCard", width, height, 0.5, 0.52, "#e5f2e8", onReady);
        drawWindowSunbeams(ctx, width, height, simTime, 0.72);

        if (flashGold > 0) {
          const fg = ctx.createRadialGradient(width * 0.5, height * 0.5, 12, width * 0.5, height * 0.5, width * 0.6);
          fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
          fg.addColorStop(1, "rgba(255, 224, 102, 0)");
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, width, height);
        }

        const pose: MascotPose = combo >= 4 && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 8 : Math.sin(simTime * 2.4) * 1.8;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.145, height * 0.50, Math.min(82, height * 0.45), {
          flipX: true,
          hop,
          sparkle: cheerTimer > 0 ? 0.85 : combo >= 4 ? 0.9 : 0,
          timeSec: simTime,
          reactionText: combo >= 4 ? "×4!" : combo >= 2 && cheerTimer > 0 ? "Пара!" : undefined,
          reactionTone: combo >= 4 ? "gold" : "green",
          canvasWidth: width,
          onReady,
        });

        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 4; c++) {
            const idx = r * 4 + c;
            const p = cardPos(r, c);
            const fl = flipOf(idx, simTime);
            const matched = isMatched(idx, simTime);
            const flipScale = Math.max(0.14, Math.abs(Math.cos(fl * Math.PI)));
            const faceUp = fl >= 0.5;
            const lift = fl > 0.05 && fl < 0.95 ? Math.sin(fl * Math.PI) * 12 : matched ? 3 : 0;

            drawIsoShadow(ctx, p.x, p.y + p.ry + 6, p.rx * 0.86, p.ry * 0.52, 0.20);
            ctx.save();
            ctx.translate(p.x, p.y - lift);
            ctx.scale(flipScale, 1);
            drawIsoPlinthTile(
              ctx,
              0,
              0,
              p.rx * 0.94,
              p.ry * 0.94,
              6,
              faceUp ? (matched ? "#eaf9e7" : "#ffffff") : "#1e6b3a",
              faceUp ? "#cfe6ca" : "#144d29",
              faceUp ? "#b2d5ac" : "#0e3a1e",
              matched ? "#3fa535" : faceUp ? "#ffffff" : "#62c370",
            );

            if (faceUp && flipScale > 0.28) {
              drawIsoItem(ctx, DECK[idx], 0, -p.ry * 0.34, p.rx * 1.38, { outline: "soft", onReady });
            } else if (!faceUp && flipScale > 0.32) {
              ctx.fillStyle = "rgba(255,255,255,0.94)";
              ctx.font = "900 10.5px 'Instrument Sans', Inter, sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText("X5", 0, 1);
            }
            ctx.restore();
          }
        }

        if (comboBubbleTimer > 0 && comboBubbleText) {
          const isGold = comboBubbleText.includes("×4");
          drawIsoComboBubble(ctx, comboBubbleX, comboBubbleY, comboBubbleText, {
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
