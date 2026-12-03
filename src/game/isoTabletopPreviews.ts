/* X5 · Выручаем — «Стол по сертификату» Studio-Isometric Holiday Dining Diorama
   Shared Cycles kitchen diorama + Group A studio food sprites + live 60 FPS animated
   tabletop bursts when toggling products + Group B reactive mascot + deterministic preview. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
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
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

const CERT_DURATION = 4.8;
const CERT_SCRIPT: Array<{ at: number; item: IsoItemKey; slotX: number; slotY: number; price: number; tag: string; color: string }> = [
  { at: 0.25, item: "chicken", slotX: 0.42, slotY: 0.49, price: 365, tag: "✓ Горячее · 365 ₽", color: "#d97724" },
  { at: 1.00, item: "salad", slotX: 0.50, slotY: 0.57, price: 290, tag: "✓ Оливье · 290 ₽", color: "#3fa535" },
  { at: 1.75, item: "mandarin", slotX: 0.35, slotY: 0.53, price: 265, tag: "✓ Фрукты · 265 ₽", color: "#ff8c1a" },
  { at: 2.50, item: "milk", slotX: 0.48, slotY: 0.45, price: 120, tag: "✓ Молочное · 120 ₽", color: "#0284c7" },
  { at: 3.20, item: "tea", slotX: 0.55, slotY: 0.52, price: 185, tag: "✓ Чай · 185 ₽", color: "#2d8625" },
  { at: 3.85, item: "cake", slotX: 0.43, slotY: 0.60, price: 340, tag: "−5% Стол готов!", color: "#e30613" },
];

export function createCertificatePreviewEntry(): GamePreviewEntry {
  return {
    id: "certificate",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0;
      let playing = false;
      let paused = false;
      let destroyed = false;
      let assetsRequested = false;
      let simTime = 0;
      let lastTs = 0;
      let totalRub = 0;
      let cheerTimer = 0;
      let flashGold = 0;
      let rng = createSeededRng(85500);
      let placed: Array<{ item: IsoItemKey; x: number; y: number; age: number }> = [];
      let flags: boolean[] = [];
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];

      const ensureAssets = () => {
        if (assetsRequested) return;
        assetsRequested = true;
        const g = mountCtx.getGender();
        preloadIsoBundle(
          [
            "kitchenCard",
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

      const reset = () => {
        rng = createSeededRng(85500);
        simTime = 0;
        totalRub = 0;
        cheerTimer = 0;
        flashGold = 0;
        placed = [];
        flags = CERT_SCRIPT.map(() => false);
        particles = [];
        rings = [];
        floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(CERT_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);
        if (flashGold > 0) flashGold = Math.max(0, flashGold - dt * 2.1);

        for (let i = 0; i < CERT_SCRIPT.length; i++) {
          if (!flags[i] && simTime >= CERT_SCRIPT[i].at) {
            flags[i] = true;
            const sc = CERT_SCRIPT[i];
            const px = width * sc.slotX;
            const py = height * sc.slotY;
            placed.push({ item: sc.item, x: px, y: py, age: 0 });
            totalRub += sc.price;
            cheerTimer = i >= 4 ? 1.65 : 0.7;
            if (i === CERT_SCRIPT.length - 1) flashGold = 0.8;
            spawnIsoBurst(particles, rings, px, py, sc.color, i === CERT_SCRIPT.length - 1 ? 16 : 11, 115, rng, true);
            spawnIsoFloat(
              floats,
              px,
              py - 20,
              sc.tag,
              i === CERT_SCRIPT.length - 1 ? "#2d8625" : "#ffffff",
              i === CERT_SCRIPT.length - 1 ? "#ffffff" : "#193022",
              0.80,
              { minY: 36, maxY: height - 42 },
            );
          }
        }
        for (const p of placed) p.age += dt;
        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        drawCachedBackdrop(ctx, "kitchenCard", width, height, 0.5, 0.52, "#fbf4e2", onReady);
        drawWindowSunbeams(ctx, width, height, simTime, 0.88);

        const done = placed.length >= CERT_SCRIPT.length;
        if (done || flashGold > 0) {
          const glowA = (done ? 0.22 : 0) + flashGold * 0.18;
          const glow = ctx.createRadialGradient(width * 0.43, height * 0.58, 12, width * 0.43, height * 0.58, width * 0.48);
          glow.addColorStop(0, `rgba(255, 224, 110, ${glowA.toFixed(3)})`);
          glow.addColorStop(1, "rgba(255, 224, 110, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, width, height);
        }

        const pose: MascotPose = done && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 12)) * 7 : Math.sin(simTime * 2.5) * 1.6;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.82, height * 0.58, Math.min(82, height * 0.45), {
          hop,
          sparkle: done ? 0.95 : cheerTimer > 0 ? 0.75 : 0,
          timeSec: simTime,
          canvasWidth: width,
          onReady,
        });

        const sorted = [...placed].sort((a, b) => a.y - b.y);
        const sz = Math.min(39, height * 0.215);
        for (const p of sorted) {
          const dropT = Math.min(1, p.age / 0.28);
          const arcY = (1 - dropT) * (1 - dropT) * 44;
          const bounce = dropT >= 1 && p.age < 0.55 ? Math.sin(((p.age - 0.28) / 0.27) * Math.PI) * 4 : 0;
          drawIsoShadow(ctx, p.x, p.y + sz * 0.25, sz * 0.36 * (0.65 + 0.35 * dropT), sz * 0.14, 0.26 * dropT);
          drawIsoItem(ctx, p.item, p.x, p.y - arcY - bounce, sz, { outline: "soft", onReady });
        }

        if (done) {
          drawIsoComboBubble(ctx, width * 0.45, height * 0.22, "−5% СТОЛ ГОТОВ!", {
            bgTop: "#3fa535",
            bgBot: "#1f6e1a",
            fg: "#ffffff",
            compact: true,
            maxW: width,
          });
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        if (totalRub > 0) {
          drawFastPillBadge(
            ctx,
            width - 10,
            height - 30,
            done ? `✓ ${totalRub} ₽ · −5%` : `${totalRub} / 2 200 ₽`,
            done ? "rgba(45, 134, 37, 0.96)" : "rgba(255, 255, 255, 0.95)",
            done ? "#ffffff" : "#193022",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        ensureAssets();
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(CERT_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const wallDt = (now - lastTs) / 1000;
        lastTs = now;
        advanceSubsteps(wallDt, CERT_DURATION - simTime, step);
        render();
        if (simTime >= CERT_DURATION - 0.0005) {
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
        renderFinalFrame() { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(CERT_DURATION); },
        seekTo(p) { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(p * CERT_DURATION); },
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

interface CertTableSlot {
  key: string;
  age: number;
}

interface CertLiveState {
  slots: CertTableSlot[];
  gender: string;
  allReady: boolean;
  overBudget: boolean;
  cheerTimer: number;
  hurtTimer: number;
  flashGold: number;
  tag: string;
  tagTone: "green" | "gold" | "red";
  tagTimer: number;
  particles: IsoParticle[];
  rings: IsoShockRing[];
  floats: IsoFloatPill[];
  elapsed: number;
  raf: number;
  destroyed: boolean;
}

const certCanvasControllers = new WeakMap<HTMLCanvasElement, CertLiveState>();

// Coordinates aligned squarely onto the white tablecloth surface in diorama-kitchen.webp
const TABLE_SLOTS: Array<[number, number]> = [
  [0.41, 0.51], [0.49, 0.45], [0.55, 0.57], [0.35, 0.56],
  [0.45, 0.61], [0.58, 0.50], [0.50, 0.66], [0.42, 0.43],
];

/** Live 60 FPS animated interactive tabletop inside playable «Стол по сертификату». */
export function renderCertInteractiveTable(
  canvas: HTMLCanvasElement,
  spriteKeys: string[],
  gender: string,
  allReady: boolean,
  _regionLabel = "",
  totalLabel = "",
  overBudget = false,
  lastActionLabel = "",
): () => void {
  const w = 540;
  const h = 186;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
  }

  let st = certCanvasControllers.get(canvas);
  if (!st) {
    st = {
      slots: [],
      gender,
      allReady,
      overBudget,
      cheerTimer: 0,
      hurtTimer: 0,
      flashGold: 0,
      tag: "",
      tagTone: "green",
      tagTimer: 0,
      particles: [],
      rings: [],
      floats: [],
      elapsed: 0,
      raf: 0,
      destroyed: false,
    };
    certCanvasControllers.set(canvas, st);

    let last = performance.now();
    const tick = (now: number) => {
      if (!st || st.destroyed || !canvas.isConnected) {
        if (st) st.destroyed = true;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      st.elapsed += dt;
      if (st.cheerTimer > 0) st.cheerTimer = Math.max(0, st.cheerTimer - dt);
      if (st.hurtTimer > 0) st.hurtTimer = Math.max(0, st.hurtTimer - dt);
      if (st.flashGold > 0) st.flashGold = Math.max(0, st.flashGold - dt * 2.2);
      if (st.tagTimer > 0) st.tagTimer = Math.max(0, st.tagTimer - dt);
      for (const s of st.slots) s.age += dt;
      stepIsoFXOnly(st.particles, st.rings, st.floats, dt);

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawCachedBackdrop(ctx, "kitchenCard", w, h, 0.5, 0.56, "#faf3e0");
        drawWindowSunbeams(ctx, w, h, st.elapsed, 0.68);

        if (st.allReady || st.flashGold > 0) {
          const ga = (st.allReady ? 0.28 : 0) + st.flashGold * 0.22;
          const glow = ctx.createRadialGradient(w * 0.44, h * 0.58, 12, w * 0.44, h * 0.58, 200);
          glow.addColorStop(0, `rgba(255, 224, 110, ${ga.toFixed(3)})`);
          glow.addColorStop(1, "rgba(255, 224, 110, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, w, h);
        }

        const mPose: MascotPose =
          st.overBudget || st.hurtTimer > 0
            ? "wince"
            : st.allReady && st.cheerTimer <= 0
              ? "heart"
              : st.cheerTimer > 0
                ? "cheer"
                : st.slots.length > 0
                  ? "cheer"
                  : "idle";
        const mHop =
          mPose === "wince"
            ? 0
            : st.cheerTimer > 0
              ? Math.abs(Math.sin(st.elapsed * 13)) * 8
              : Math.sin(st.elapsed * 2.4) * 1.8;

        drawIntegratedMascot(ctx, st.gender, mPose, w - 72, h - 54, 102, {
          hop: mHop,
          shadowAlpha: 0.28,
          wincePhase: st.hurtTimer,
          sparkle: st.allReady ? 0.95 : st.cheerTimer > 0 ? 0.75 : 0,
          timeSec: st.elapsed,
          reactionText: st.tagTimer > 0 ? st.tag : st.overBudget ? "Лимит!" : undefined,
          reactionTone: st.overBudget || st.hurtTimer > 0 ? "red" : st.allReady ? "gold" : st.tagTone,
          canvasWidth: w,
        });

        if (st.slots.length === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.94)";
          ctx.beginPath();
          ctx.roundRect(w * 0.46 - 160, h * 0.56 - 16, 312, 32, 16);
          ctx.fill();
          ctx.fillStyle = "#193022";
          ctx.font = "700 12.5px 'Instrument Sans', Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("Выбирай товары ниже — блюда появятся на столе!", w * 0.46 - 4, h * 0.56);
        } else {
          const placed = st.slots.map((slot, idx) => ({
            k: slot.key,
            age: slot.age,
            x: w * TABLE_SLOTS[idx % TABLE_SLOTS.length][0],
            y: h * TABLE_SLOTS[idx % TABLE_SLOTS.length][1],
          }));
          placed.sort((a, b) => a.y - b.y);
          for (const p of placed) {
            const dropT = Math.min(1, p.age / 0.25);
            const arcY = (1 - dropT) * (1 - dropT) * 32;
            const bounce = dropT >= 1 && p.age < 0.48 ? Math.sin(((p.age - 0.25) / 0.23) * Math.PI) * 4 : 0;
            const popScale = 0.85 + 0.15 * dropT;
            drawIsoShadow(ctx, p.x, p.y + 16, 21 * popScale, 8, 0.26 * dropT);
            drawIsoItem(ctx, p.k, p.x, p.y - arcY - bounce, 52 * popScale, { outline: "soft" });
          }
        }

        stepAndDrawIsoFX(ctx, st.particles, st.rings, st.floats, 0);

        if (st.allReady) {
          drawIsoComboBubble(ctx, w * 0.46, 26, "СТОЛ СОБРАН!", {
            bgTop: "#3fa535",
            bgBot: "#1f6e1a",
            fg: "#ffffff",
            compact: true,
            maxW: w,
          });
        }
      }

      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  }

  const prevCount = st.slots.length;
  const visible = spriteKeys.slice(0, TABLE_SLOTS.length);
  if (visible.length > prevCount) {
    for (let idx = prevCount; idx < visible.length; idx++) {
      const slotPos = TABLE_SLOTS[idx % TABLE_SLOTS.length];
      const sx = w * slotPos[0];
      const sy = h * slotPos[1];
      spawnIsoBurst(st.particles, st.rings, sx, sy, overBudget ? "#e30613" : "#3fa535", 13, 125, Math.random, true);
      if (lastActionLabel) {
        st.floats.length = 0; // Keep only the latest crisp price pop so pills never clutter the table
        spawnIsoFloat(
          st.floats,
          sx,
          Math.max(46, sy - 30),
          lastActionLabel,
          overBudget ? "#e30613" : "#2d8625",
          "#ffffff",
          0.86,
          { minY: 42, maxX: w - 95, vy: -26 },
        );
      }
    }
    st.cheerTimer = overBudget ? 0 : 1.05;
    if (overBudget) {
      st.hurtTimer = 0.7;
      st.tag = "Лимит!";
      st.tagTone = "red";
      st.tagTimer = 1.0;
    } else if (allReady) {
      st.flashGold = 0.85;
      st.tag = "Отлично!";
      st.tagTone = "gold";
      st.tagTimer = 1.2;
    } else {
      st.tag = "+блюдо!";
      st.tagTone = "green";
      st.tagTimer = 0.8;
    }
  }
  st.slots = visible.map((k, idx) => ({
    key: k,
    age: idx < prevCount && st!.slots[idx]?.key === k ? st!.slots[idx].age : 0,
  }));
  st.gender = gender;
  st.allReady = allReady;
  st.overBudget = overBudget;
  if (totalLabel && allReady && !st.flashGold) st.flashGold = 0.25;

  return () => {
    if (st) {
      st.destroyed = true;
      cancelAnimationFrame(st.raf);
    }
  };
}
