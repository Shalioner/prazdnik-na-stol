/* X5 · Выручаем — «Стол по сертификату» Isometric Holiday Dining Diorama
   Live deterministic card preview & interactive animated tabletop inside the playable game. */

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
  type IsoItemKey,
  type IsoParticle,
  type IsoShockRing,
} from "./isoAssets";
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

const CERT_DURATION = 4.8;
const CERT_SCRIPT: Array<{ at: number; item: IsoItemKey; slotX: number; slotY: number; price: number; tag: string; color: string }> = [
  { at: 0.25, item: "chicken", slotX: 0.38, slotY: 0.56, price: 365, tag: "✓ Горячее · 365 ₽", color: "#d97724" },
  { at: 1.00, item: "salad", slotX: 0.52, slotY: 0.63, price: 290, tag: "✓ Оливье · 290 ₽", color: "#3fa535" },
  { at: 1.75, item: "mandarin", slotX: 0.29, slotY: 0.64, price: 265, tag: "✓ Фрукты · 265 ₽", color: "#ff8c1a" },
  { at: 2.50, item: "milk", slotX: 0.45, slotY: 0.49, price: 120, tag: "✓ Молочное · 120 ₽", color: "#0284c7" },
  { at: 3.20, item: "tea", slotX: 0.57, slotY: 0.52, price: 185, tag: "✓ Чай · 185 ₽", color: "#2d8625" },
  { at: 3.85, item: "cake", slotX: 0.41, slotY: 0.70, price: 340, tag: "−5% Стол готов!", color: "#e30613" },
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
        placed = [];
        flags = CERT_SCRIPT.map(() => false);
        particles = [];
        rings = [];
        floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(CERT_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);

        for (let i = 0; i < CERT_SCRIPT.length; i++) {
          if (!flags[i] && simTime >= CERT_SCRIPT[i].at) {
            flags[i] = true;
            const sc = CERT_SCRIPT[i];
            const px = width * sc.slotX;
            const py = height * sc.slotY;
            placed.push({ item: sc.item, x: px, y: py, age: 0 });
            totalRub += sc.price;
            if (i >= 4) cheerTimer = 1.6;
            spawnIsoBurst(particles, rings, px, py, sc.color, 11, 105, rng, true);
            spawnIsoFloat(floats, px, py - 18, sc.tag, i === CERT_SCRIPT.length - 1 ? "#2d8625" : "#ffffff", i === CERT_SCRIPT.length - 1 ? "#ffffff" : "#193022", 0.80);
          }
        }
        for (const p of placed) p.age += dt;
        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        drawCachedBackdrop(ctx, "kitchenCard", width, height, 0.5, 0.52, "#fbf4e2", onReady);
        drawWindowSunbeams(ctx, width, height, simTime, 0.85);

        const done = placed.length >= CERT_SCRIPT.length;
        const pose = done && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 12)) * 7 : Math.sin(simTime * 2.5) * 1.8;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.81, height * 0.54, Math.min(86, height * 0.47), {
          hop,
          onReady,
        });

        const sorted = [...placed].sort((a, b) => a.y - b.y);
        const sz = Math.min(48, height * 0.26);
        for (const p of sorted) {
          const dropT = Math.min(1, p.age / 0.30);
          const arcY = (1 - dropT) * (1 - dropT) * 52;
          const bounce = dropT >= 1 && p.age < 0.55 ? Math.sin(((p.age - 0.30) / 0.25) * Math.PI) * 5 : 0;
          drawIsoShadow(ctx, p.x, p.y + sz * 0.24, sz * 0.36 * (0.65 + 0.35 * dropT), sz * 0.14, 0.26 * dropT);
          drawIsoItem(ctx, p.item, p.x, p.y - arcY - bounce, sz, { onReady });
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        if (totalRub > 0) {
          drawFastPillBadge(
            ctx,
            width - 10,
            height - 30,
            done ? `✓ ${totalRub} ₽ · −5%` : `${totalRub} / 2 200 ₽`,
            done ? "rgba(45, 134, 37, 0.96)" : "rgba(255, 255, 255, 0.94)",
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

/** Interactive isometric table showcase rendered inside playable «Стол по сертификату» */
export function renderCertInteractiveTable(
  canvas: HTMLCanvasElement,
  spriteKeys: string[],
  gender: string,
  allReady: boolean,
  _regionLabel = "",
  _totalLabel = "",
): void {
  const w = 540;
  const h = 176;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const rerender = () => renderCertInteractiveTable(canvas, spriteKeys, gender, allReady, _regionLabel, _totalLabel);
  drawCachedBackdrop(ctx, "kitchenCard", w, h, 0.5, 0.56, "#faf3e0", rerender);
  drawWindowSunbeams(ctx, w, h, 1.4, 0.65);

  if (allReady) {
    const glow = ctx.createRadialGradient(w * 0.44, h * 0.60, 12, w * 0.44, h * 0.60, 180);
    glow.addColorStop(0, "rgba(255, 224, 110, 0.28)");
    glow.addColorStop(1, "rgba(255, 224, 110, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  drawIntegratedMascot(ctx, gender, allReady ? "heart" : spriteKeys.length > 0 ? "cheer" : "idle", w - 66, h - 56, 102, {
    shadowAlpha: 0.24,
    onReady: rerender,
  });

  if (spriteKeys.length === 0) {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.roundRect(w * 0.48 - 160, h * 0.56 - 16, 304, 32, 16);
    ctx.fill();
    ctx.fillStyle = "#193022";
    ctx.font = "700 12px 'Instrument Sans', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Выбирай товары ниже — блюда появятся на столе!", w * 0.48 - 8, h * 0.56);
    return;
  }

  const slots: Array<[number, number]> = [
    [0.34, 0.56], [0.46, 0.50], [0.56, 0.60], [0.25, 0.65],
    [0.42, 0.68], [0.64, 0.54], [0.51, 0.72], [0.33, 0.46],
  ];
  const visible = spriteKeys.slice(0, slots.length);
  const placed = visible.map((k, idx) => ({ k, x: w * slots[idx][0], y: h * slots[idx][1] }));
  placed.sort((a, b) => a.y - b.y);
  for (const p of placed) {
    drawIsoShadow(ctx, p.x, p.y + 18, 22, 8, 0.26);
    drawIsoItem(ctx, p.k, p.x, p.y, 50, { onReady: rerender });
  }
}
