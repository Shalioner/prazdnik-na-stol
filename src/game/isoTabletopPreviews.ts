/* X5 · Выручаем — Isometric Diorama Previews & Interactive Tabletop for
   Match-3 («Праздник на стол»), Certificate («Стол по сертификату»), and Memories («Пары добра X5»). */

import {
  createSeededRng,
  drawCoverImage,
  drawIsoItem,
  drawIsoShadow,
  drawWindowSunbeams,
  getIsoImage,
  getMascotImage,
  preloadIsoBundle,
  spawnIsoBurst,
  spawnIsoFloat,
  stepAndDrawIsoFX,
  type IsoFloatPill,
  type IsoItemKey,
  type IsoParticle,
  type IsoShockRing,
} from "./isoAssets";
import type { GamePreviewEntry, PreviewInstance, PreviewMountContext } from "./previewRegistry";

function stepFX(particles: IsoParticle[], rings: IsoShockRing[], floats: IsoFloatPill[], dt: number): void {
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.vy += 340 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.rot += pt.vrot * dt;
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.life -= dt;
    if (f.life <= 0) { floats.splice(i, 1); continue; }
    f.y += f.vy * dt * 0.65;
  }
}

function drawPillBadge(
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
  const pw = tw + 18;
  const px = alignRight ? x - pw : x;
  ctx.shadowColor = "rgba(20, 46, 26, 0.22)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(px, y, pw, 22, 11);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, px + pw / 2, y + 11.5);
  ctx.restore();
}

function drawIsoPlinthTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  thick: number,
  topFill: string,
  leftFill: string,
  rightFill: string,
  strokeCol?: string,
): void {
  // Left beveled wall
  ctx.fillStyle = leftFill;
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx, cy + ry + thick);
  ctx.lineTo(cx - rx, cy + thick);
  ctx.closePath();
  ctx.fill();

  // Right beveled wall
  ctx.fillStyle = rightFill;
  ctx.beginPath();
  ctx.moveTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx, cy + ry + thick);
  ctx.lineTo(cx + rx, cy + thick);
  ctx.closePath();
  ctx.fill();

  // Top diamond face
  ctx.fillStyle = topFill;
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
  ctx.fill();
  if (strokeCol) {
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

/* ==================== 1. MATCH-3 («ПРАЗДНИК НА СТОЛ») LIVE ISOMETRIC PREVIEW ==================== */

const M3_DURATION = 4.8;
const M3_ITEMS: IsoItemKey[] = ["mandarin", "milk", "salad", "chicken", "cake", "gift"];

export function createMatch3PreviewEntry(): GamePreviewEntry {
  return {
    id: "match3",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0, playing = false, paused = false, destroyed = false;
      let simTime = 0, lastTs = 0, score = 0, cascade = 1;
      let rng = createSeededRng(30318);
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];

      // 4x4 isometric tile tray perched over the festive sunlit kitchen table!
      let grid: IsoItemKey[] = [];
      let stageFlags = [false, false, false];
      let cheerTimer = 0;

      const BASE_GRID: IsoItemKey[] = [
        "mandarin", "milk", "mandarin", "gift",
        "salad", "mandarin", "cake", "gift",
        "milk", "chicken", "gift", "salad",
        "cake", "salad", "milk", "gift",
      ];

      const isoCenter = (r: number, c: number) => {
        const rx = Math.min(28, width * 0.082);
        const ry = rx * 0.56;
        const ox = width * 0.44;
        const oy = height * 0.36;
        return {
          x: ox + (c - r) * rx * 1.04,
          y: oy + (c + r) * ry * 1.04,
          rx,
          ry,
        };
      };

      const reset = () => {
        rng = createSeededRng(30318);
        simTime = 0;
        score = 0;
        cascade = 1;
        cheerTimer = 0;
        grid = [...BASE_GRID];
        stageFlags = [false, false, false];
        particles = [];
        rings = [];
        floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(M3_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);

        // Move 1 at t=1.15s: swap (0,1) milk <-> (1,1) mandarin => row 0 matches 3 mandarins!
        if (!stageFlags[0] && simTime >= 1.15) {
          stageFlags[0] = true;
          grid[1] = "mandarin";
          grid[5] = "milk";
          score += 64;
          for (const c of [0, 1, 2]) {
            const p = isoCenter(0, c);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#ff8c1a", 9, 105, rng, true);
          }
          const mid = isoCenter(0, 1);
          spawnIsoFloat(floats, mid.x, mid.y - 16, "+64", "#ffffff", "#d97706", 0.85);
          // Refill row 0 with fresh tiles creating a 4-gift setup!
          grid[0] = "cake";
          grid[1] = "salad";
          grid[2] = "chicken";
        }

        // Move 2 at t=2.55s: swap (2,2) gift <-> (2,3) salad => col 3 matches 4 GIFTS!
        if (!stageFlags[1] && simTime >= 2.55) {
          stageFlags[1] = true;
          grid[11] = "gift";
          grid[10] = "salad";
          cascade = 2;
          score += 140;
          cheerTimer = 1.6;
          for (const r of [0, 1, 2, 3]) {
            const p = isoCenter(r, 3);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#e30613", 11, 120, rng, true);
          }
          const mid = isoCenter(1, 3);
          spawnIsoFloat(floats, mid.x - 10, mid.y - 18, "×2 КОМБО +140", "#2d8625", "#ffffff", 0.86);
          grid[3] = "mandarin";
          grid[7] = "salad";
          grid[11] = "salad";
          grid[15] = "cake";
        }

        // Move 3 at t=3.85s: cascade clear of 3 salads + dish celebration!
        if (!stageFlags[2] && simTime >= 3.85) {
          stageFlags[2] = true;
          cascade = 3;
          score += 176;
          cheerTimer = 1.5;
          for (const [r, c] of [[1, 3], [2, 2], [2, 3]]) {
            const p = isoCenter(r, c);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#3fa535", 13, 130, rng, true);
          }
          const mid = isoCenter(2, 2);
          spawnIsoFloat(floats, mid.x, mid.y - 16, "СТОЛ НАКРЫТ! ×3", "#f59e0b", "#ffffff", 0.88);
          grid[7] = "gift";
          grid[10] = "mandarin";
          grid[11] = "cake";
        }

        stepFX(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        const bg = getIsoImage("kitchenCard", onReady);
        if (bg) drawCoverImage(ctx, bg, width, height, 0.5, 0.5);
        else { ctx.fillStyle = "#f5f1e4"; ctx.fillRect(0, 0, width, height); }
        drawWindowSunbeams(ctx, width, height, simTime, 0.72);

        // Mascot cheering near right counter
        const mascot = getMascotImage(mountCtx.getGender(), cheerTimer > 0, onReady);
        if (mascot) {
          const mx = width * 0.84;
          const my = height * 0.50;
          const mh = Math.min(82, height * 0.45);
          const mw = mh * (mascot.naturalWidth / Math.max(1, mascot.naturalHeight));
          const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 8 : Math.sin(simTime * 2.4) * 2;
          drawIsoShadow(ctx, mx, my + mh * 0.44, mw * 0.34, mw * 0.12, 0.22);
          ctx.drawImage(mascot, mx - mw / 2, my - mh / 2 - hop, mw, mh);
        }

        // Draw 4x4 isometric ceramic tiles back-to-front (painter's order r+c)
        const swap1T = simTime >= 0.72 && simTime < 1.15 ? (simTime - 0.72) / 0.43 : -1;
        const swap2T = simTime >= 2.10 && simTime < 2.55 ? (simTime - 2.10) / 0.45 : -1;
        const popPulse1 = simTime >= 1.15 && simTime < 1.55 ? 1 - (simTime - 1.15) / 0.4 : 0;
        const popPulse2 = simTime >= 2.55 && simTime < 2.95 ? 1 - (simTime - 2.55) / 0.4 : 0;

        for (let sum = 0; sum <= 6; sum++) {
          for (let r = 0; r < 4; r++) {
            const c = sum - r;
            if (c < 0 || c >= 4) continue;
            const idx = r * 4 + c;
            const p = isoCenter(r, c);
            let dx = 0, dy = 0, highlight = false;

            if (swap1T >= 0 && (idx === 1 || idx === 5)) {
              highlight = true;
              const other = isoCenter(idx === 1 ? 1 : 0, 1);
              const u = swap1T * swap1T * (3 - 2 * swap1T);
              dx = (other.x - p.x) * u;
              dy = (other.y - p.y) * u - Math.sin(u * Math.PI) * 7;
            } else if (swap2T >= 0 && (idx === 10 || idx === 11)) {
              highlight = true;
              const other = isoCenter(2, idx === 10 ? 3 : 2);
              const u = swap2T * swap2T * (3 - 2 * swap2T);
              dx = (other.x - p.x) * u;
              dy = (other.y - p.y) * u - Math.sin(u * Math.PI) * 7;
            }

            // Drop-in bounce after clear
            if (popPulse1 > 0 && r === 0 && c < 3) dy -= popPulse1 * 18;
            if (popPulse2 > 0 && c === 3) dy -= popPulse2 * 18;

            const lift = highlight ? 4 : 0;
            drawIsoShadow(ctx, p.x + dx, p.y + dy + p.ry + 6, p.rx * 0.82, p.ry * 0.55, 0.16);
            drawIsoPlinthTile(
              ctx,
              p.x + dx,
              p.y + dy - lift,
              p.rx * 0.90,
              p.ry * 0.90,
              7,
              highlight ? "#fefce8" : "#ffffff",
              highlight ? "#fde68a" : "#dbe7d6",
              highlight ? "#f59e0b" : "#bfd2b8",
              highlight ? "#3fa535" : "rgba(255,255,255,0.85)",
            );

            const itemSz = p.rx * 1.18;
            drawIsoItem(ctx, grid[idx] || M3_ITEMS[idx % M3_ITEMS.length], p.x + dx, p.y + dy - lift - p.ry * 0.42, itemSz, {
              onReady,
            });
          }
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        if (score > 0) {
          drawPillBadge(
            ctx,
            width - 10,
            height - 30,
            cascade > 1 ? `×${cascade} · ${score}` : `${score} очк.`,
            cascade >= 3 ? "rgba(245, 158, 11, 0.95)" : "rgba(255, 255, 255, 0.94)",
            cascade >= 3 ? "#ffffff" : "#1d5c16",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(M3_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        step(dt);
        render();
        if (simTime >= M3_DURATION) {
          playing = false;
          cancelAnimationFrame(raf);
          mountCtx.onComplete();
          return;
        }
        raf = requestAnimationFrame(tick);
      };

      const g = mountCtx.getGender();
      preloadIsoBundle(["kitchenCard", "items", g === "female" ? "squirrelIdle" : "hedgehogIdle", g === "female" ? "squirrelCheer" : "hedgehogCheer"], () => {
        if (!playing && !destroyed) render();
      });
      reset();
      render();

      return {
        resize(w, h) { width = w; height = h; ctx = mountCtx.canvas.getContext("2d")!; seekToTime(simTime); },
        play() { cancelAnimationFrame(raf); reset(); playing = true; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
        pause() { paused = true; cancelAnimationFrame(raf); },
        resume() { if (!playing || destroyed) return; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
        renderFinalFrame() { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(M3_DURATION); },
        seekTo(p) { playing = false; paused = false; cancelAnimationFrame(raf); seekToTime(p * M3_DURATION); },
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

/* ==================== 2. CERTIFICATE («СТОЛ ПО СЕРТИФИКАТУ») LIVE ISOMETRIC PREVIEW & TABLE ==================== */

const CERT_DURATION = 4.8;
const CERT_SCRIPT: Array<{ at: number; item: IsoItemKey; slotX: number; slotY: number; price: number; tag: string; color: string }> = [
  { at: 0.35, item: "chicken", slotX: 0.43, slotY: 0.56, price: 365, tag: "✓ Горячее · 365 ₽", color: "#d97724" },
  { at: 1.25, item: "salad", slotX: 0.56, slotY: 0.62, price: 290, tag: "✓ Салат · 290 ₽", color: "#3fa535" },
  { at: 2.15, item: "mandarin", slotX: 0.33, slotY: 0.61, price: 265, tag: "✓ Фрукты · 265 ₽", color: "#ff8c1a" },
  { at: 3.00, item: "tea", slotX: 0.52, slotY: 0.50, price: 185, tag: "✓ Чай · 185 ₽", color: "#2d8625" },
  { at: 3.80, item: "cake", slotX: 0.41, slotY: 0.68, price: 340, tag: "−5% Стол готов!", color: "#e30613" },
];

export function createCertificatePreviewEntry(): GamePreviewEntry {
  return {
    id: "certificate",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0, playing = false, paused = false, destroyed = false;
      let simTime = 0, lastTs = 0, totalRub = 0, cheerTimer = 0;
      let rng = createSeededRng(85500);
      let placed: Array<{ item: IsoItemKey; x: number; y: number; age: number }> = [];
      let flags: boolean[] = [];
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];

      const reset = () => {
        rng = createSeededRng(85500);
        simTime = 0; totalRub = 0; cheerTimer = 0;
        placed = []; flags = CERT_SCRIPT.map(() => false);
        particles = []; rings = []; floats = [];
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
            if (i >= 3) cheerTimer = 1.6;
            spawnIsoBurst(particles, rings, px, py, sc.color, 11, 105, rng, true);
            spawnIsoFloat(floats, px, py - 18, sc.tag, i === 4 ? "#2d8625" : "#ffffff", i === 4 ? "#ffffff" : "#193022", 0.80);
          }
        }
        for (const p of placed) p.age += dt;
        stepFX(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        const bg = getIsoImage("kitchenCard", onReady);
        if (bg) drawCoverImage(ctx, bg, width, height, 0.5, 0.52);
        else { ctx.fillStyle = "#fbf4e2"; ctx.fillRect(0, 0, width, height); }
        drawWindowSunbeams(ctx, width, height, simTime, 0.85);

        // Live Plush Mascot admiring the festive table!
        const mascot = getMascotImage(mountCtx.getGender(), cheerTimer > 0, onReady);
        if (mascot) {
          const mx = width * 0.80;
          const my = height * 0.54;
          const mh = Math.min(86, height * 0.47);
          const mw = mh * (mascot.naturalWidth / Math.max(1, mascot.naturalHeight));
          const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 12)) * 8 : Math.sin(simTime * 2.5) * 2;
          drawIsoShadow(ctx, mx, my + mh * 0.44, mw * 0.34, mw * 0.12, 0.22);
          ctx.drawImage(mascot, mx - mw / 2, my - mh / 2 - hop, mw, mh);
        }

        // Draw placed 3D dishes sorted top-to-bottom for clean isometric overlap!
        const sorted = [...placed].sort((a, b) => a.y - b.y);
        const sz = Math.min(46, height * 0.25);
        for (const p of sorted) {
          const dropT = Math.min(1, p.age / 0.32);
          const arcY = (1 - dropT) * (1 - dropT) * 52;
          const bounce = dropT >= 1 && p.age < 0.55 ? Math.sin(((p.age - 0.32) / 0.23) * Math.PI) * 5 : 0;
          drawIsoShadow(ctx, p.x, p.y + sz * 0.24, sz * 0.36 * (0.65 + 0.35 * dropT), sz * 0.14, 0.26 * dropT);
          drawIsoItem(ctx, p.item, p.x, p.y - arcY - bounce, sz, { onReady });
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        // Mini region + budget progress pill along bottom-right
        if (totalRub > 0) {
          const done = placed.length >= CERT_SCRIPT.length;
          drawPillBadge(
            ctx,
            width - 10,
            height - 30,
            done ? `✓ ${totalRub} ₽ · −5%` : `${totalRub} / 2 200 ₽`,
            done ? "rgba(45, 134, 37, 0.94)" : "rgba(255, 255, 255, 0.94)",
            done ? "#ffffff" : "#193022",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(CERT_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        step(dt);
        render();
        if (simTime >= CERT_DURATION) {
          playing = false;
          cancelAnimationFrame(raf);
          mountCtx.onComplete();
          return;
        }
        raf = requestAnimationFrame(tick);
      };

      const g = mountCtx.getGender();
      preloadIsoBundle(["kitchenCard", "items", g === "female" ? "squirrelIdle" : "hedgehogIdle", g === "female" ? "squirrelCheer" : "hedgehogCheer"], () => {
        if (!playing && !destroyed) render();
      });
      reset();
      render();

      return {
        resize(w, h) { width = w; height = h; ctx = mountCtx.canvas.getContext("2d")!; seekToTime(simTime); },
        play() { cancelAnimationFrame(raf); reset(); playing = true; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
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
): void {
  const w = 520;
  const h = 152;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = "100%";
    canvas.style.height = "146px";
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const rerender = () => renderCertInteractiveTable(canvas, spriteKeys, gender, allReady);
  const bg = getIsoImage("kitchenCard", rerender);
  if (bg) drawCoverImage(ctx, bg, w, h, 0.5, 0.56);
  else { ctx.fillStyle = "#faf3e0"; ctx.fillRect(0, 0, w, h); }
  drawWindowSunbeams(ctx, w, h, 1.4, 0.65);

  const mascot = getMascotImage(gender, allReady, rerender);
  if (mascot) {
    const mh = 96;
    const mw = mh * (mascot.naturalWidth / Math.max(1, mascot.naturalHeight));
    drawIsoShadow(ctx, w - 62, h - 18, 26, 9, 0.24);
    ctx.drawImage(mascot, w - 62 - mw / 2, h - 14 - mh, mw, mh);
  }

  if (spriteKeys.length === 0) {
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 160, h * 0.5 - 16, 300, 32, 16);
    ctx.fill();
    ctx.fillStyle = "#3a5640";
    ctx.font = "700 12px 'Instrument Sans', Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Выбирай товары ниже — блюда появятся на столе!", w * 0.5 - 10, h * 0.5);
    return;
  }

  // Isometric plate coordinates along the oak table surface
  const slots: Array<[number, number]> = [
    [0.34, 0.58], [0.46, 0.52], [0.56, 0.62], [0.25, 0.66],
    [0.42, 0.70], [0.64, 0.54], [0.51, 0.74], [0.32, 0.48],
  ];
  const visible = spriteKeys.slice(0, slots.length);
  const placed = visible.map((k, idx) => ({ k, x: w * slots[idx][0], y: h * slots[idx][1] }));
  placed.sort((a, b) => a.y - b.y);
  for (const p of placed) {
    drawIsoShadow(ctx, p.x, p.y + 16, 20, 7, 0.26);
    drawIsoItem(ctx, p.k, p.x, p.y, 48, { onReady: rerender });
  }
}

/* ==================== 3. MEMORIES («ПАРЫ ДОБРА X5») LIVE ISOMETRIC PREVIEW ==================== */

const MEM_DURATION = 4.8;

export function createMemoriesPreviewEntry(): GamePreviewEntry {
  return {
    id: "memories",
    mount(mountCtx: PreviewMountContext): PreviewInstance {
      let { ctx, width, height } = mountCtx;
      let raf = 0, playing = false, paused = false, destroyed = false;
      let simTime = 0, lastTs = 0, score = 0, combo = 1, cheerTimer = 0;
      let rng = createSeededRng(40444);
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let matchFlags = [false, false, false];

      // 8 cards (2 rows x 4 cols) laid out in crisp isometric grid on the green velvet tabletop!
      const DECK: IsoItemKey[] = ["mandarin", "chizhik", "gift", "cake", "gift", "mandarin", "cake", "chizhik"];

      const cardPos = (r: number, c: number) => {
        const rx = Math.min(26, width * 0.078);
        const ry = rx * 0.55;
        const ox = width * 0.36;
        const oy = height * 0.46;
        return {
          x: ox + (c - r * 1.1) * rx * 1.12,
          y: oy + (c * 0.52 + r * 1.15) * ry * 1.12,
          rx,
          ry,
        };
      };

      // Return flip factor 0 (face down) .. 1 (face up) for each card at time t
      const flipOf = (idx: number, t: number): number => {
        // Initial quick peek 0.0..0.55s
        if (t < 0.38) return 1;
        if (t < 0.68) return 1 - (t - 0.38) / 0.30;
        // Pair 1: mandarin (0 & 5) opens at 0.9s..1.4s -> stays matched!
        if (idx === 0) return t >= 0.85 ? Math.min(1, (t - 0.85) / 0.28) : 0;
        if (idx === 5) return t >= 1.12 ? Math.min(1, (t - 1.12) / 0.28) : 0;
        // Pair 2: chizhik (1 & 7) opens at 2.0s..2.5s -> stays matched!
        if (idx === 1) return t >= 1.95 ? Math.min(1, (t - 1.95) / 0.28) : 0;
        if (idx === 7) return t >= 2.22 ? Math.min(1, (t - 2.22) / 0.28) : 0;
        // Pair 3: gift (2 & 4) opens at 3.15s..3.65s -> stays matched!
        if (idx === 2) return t >= 3.10 ? Math.min(1, (t - 3.10) / 0.28) : 0;
        if (idx === 4) return t >= 3.38 ? Math.min(1, (t - 3.38) / 0.28) : 0;
        // Pair 4: cake (3 & 6) peeks open on hero final beat!
        if (idx === 3 || idx === 6) return t >= 4.15 ? Math.min(1, (t - 4.15) / 0.30) : 0;
        return 0;
      };

      const isMatched = (idx: number, t: number): boolean => {
        if ((idx === 0 || idx === 5) && t >= 1.42) return true;
        if ((idx === 1 || idx === 7) && t >= 2.52) return true;
        if ((idx === 2 || idx === 4) && t >= 3.68) return true;
        return false;
      };

      const reset = () => {
        rng = createSeededRng(40444);
        simTime = 0; score = 0; combo = 1; cheerTimer = 0;
        matchFlags = [false, false, false];
        particles = []; rings = []; floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(MEM_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);

        if (!matchFlags[0] && simTime >= 1.42) {
          matchFlags[0] = true;
          score += 40;
          combo = 2;
          for (const i of [0, 5]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#ff8c1a", 9, 95, rng, true);
          }
          const p5 = cardPos(1, 1);
          spawnIsoFloat(floats, p5.x, p5.y - 16, "+40 ПАРА!", "#ffffff", "#1d5c16", 0.80);
        }
        if (!matchFlags[1] && simTime >= 2.52) {
          matchFlags[1] = true;
          score += 80;
          combo = 3;
          cheerTimer = 1.4;
          for (const i of [1, 7]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#f59e0b", 12, 115, rng, true);
          }
          const p1 = cardPos(0, 1);
          spawnIsoFloat(floats, p1.x + 12, p1.y - 18, "+80 ×2!", "#2d8625", "#ffffff", 0.84);
        }
        if (!matchFlags[2] && simTime >= 3.68) {
          matchFlags[2] = true;
          score += 120;
          combo = 4;
          cheerTimer = 1.8;
          for (const i of [2, 4]) {
            const p = cardPos(Math.floor(i / 4), i % 4);
            spawnIsoBurst(particles, rings, p.x, p.y - 4, "#e30613", 14, 125, rng, true);
          }
          const p2 = cardPos(0, 2);
          spawnIsoFloat(floats, p2.x, p2.y - 18, "КОМБО ×4!", "#f59e0b", "#ffffff", 0.86);
        }

        stepFX(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        const bg = getIsoImage("aisleCard", onReady);
        if (bg) drawCoverImage(ctx, bg, width, height, 0.5, 0.54);
        else { ctx.fillStyle = "#e8f4ec"; ctx.fillRect(0, 0, width, height); }
        drawWindowSunbeams(ctx, width, height, simTime, 0.72);

        const mascot = getMascotImage(mountCtx.getGender(), cheerTimer > 0, onReady);
        if (mascot) {
          const mx = width * 0.84;
          const my = height * 0.50;
          const mh = Math.min(82, height * 0.45);
          const mw = mh * (mascot.naturalWidth / Math.max(1, mascot.naturalHeight));
          const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 8 : Math.sin(simTime * 2.4) * 2;
          drawIsoShadow(ctx, mx, my + mh * 0.44, mw * 0.34, mw * 0.12, 0.22);
          ctx.drawImage(mascot, mx - mw / 2, my - mh / 2 - hop, mw, mh);
        }

        // Render 8 isometric 3D cards in depth order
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
              drawIsoItem(ctx, DECK[idx], 0, -p.ry * 0.36, p.rx * 1.15, { onReady });
            } else if (!faceUp && flipScale > 0.32) {
              ctx.fillStyle = "rgba(255,255,255,0.92)";
              ctx.font = "900 10px 'Instrument Sans', Inter, sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText("X5", 0, 1);
            }
            ctx.restore();
          }
        }

        stepAndDrawIsoFX(ctx, particles, rings, floats, 0);

        if (score > 0) {
          drawPillBadge(
            ctx,
            width - 10,
            height - 30,
            `×${combo} · ${score}`,
            combo >= 4 ? "rgba(245, 158, 11, 0.95)" : "rgba(255, 255, 255, 0.94)",
            combo >= 4 ? "#ffffff" : "#1d5c16",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(MEM_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        step(dt);
        render();
        if (simTime >= MEM_DURATION) {
          playing = false;
          cancelAnimationFrame(raf);
          mountCtx.onComplete();
          return;
        }
        raf = requestAnimationFrame(tick);
      };

      const g = mountCtx.getGender();
      preloadIsoBundle(["aisleCard", "items", g === "female" ? "squirrelIdle" : "hedgehogIdle", g === "female" ? "squirrelCheer" : "hedgehogCheer"], () => {
        if (!playing && !destroyed) render();
      });
      reset();
      render();

      return {
        resize(w, h) { width = w; height = h; ctx = mountCtx.canvas.getContext("2d")!; seekToTime(simTime); },
        play() { cancelAnimationFrame(raf); reset(); playing = true; paused = false; lastTs = performance.now(); raf = requestAnimationFrame(tick); },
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
