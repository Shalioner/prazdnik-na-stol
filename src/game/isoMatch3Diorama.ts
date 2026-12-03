/* X5 · Выручаем — «Праздник на стол» 2.5D Oak & 3D Porcelain Tabletop Match-3 & Live Preview
   Cycles confectionery diorama + elevated 3D chamfered oak tray & tactile porcelain tiles
   (>= 44px mobile touch targets, zero sprite overlap) + instant cardinal swipes + deadlock guard. */

import {
  advanceSubsteps,
  createSeededRng,
  drawCachedBackdrop,
  drawFastPillBadge,
  drawIntegratedMascot,
  drawIsoComboBubble,
  drawIsoItem,
  drawRoundedPlinthTile,
  drawWindowSunbeams,
  FOOD_ATLAS_CSS_POS,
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

function drawOakServingTray(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 22, depth = 11): void {
  // Soft warm ambient floor shadow under the elevated oak serving board
  ctx.fillStyle = "rgba(56, 38, 16, 0.24)";
  ctx.beginPath();
  ctx.roundRect(x + 3, y + depth + 6, w, h, r);
  ctx.fill();

  // 3D oak side thickness wall
  const wallG = ctx.createLinearGradient(x, y + h, x + w, y + h);
  wallG.addColorStop(0, "#b88e58");
  wallG.addColorStop(0.5, "#9c7340");
  wallG.addColorStop(1, "#825c2e");
  ctx.fillStyle = wallG;
  ctx.beginPath();
  ctx.roundRect(x, y + depth, w, h, r);
  ctx.fill();

  // Top oak tray rim
  const rimG = ctx.createLinearGradient(x, y, x + w, y + h);
  rimG.addColorStop(0, "#edd8b4");
  rimG.addColorStop(0.55, "#d8b47f");
  rimG.addColorStop(1, "#c29960");
  ctx.fillStyle = rimG;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 248, 234, 0.85)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Recessed warm linen/stone board well
  const inset = Math.max(8, Math.round(r * 0.48));
  const wellG = ctx.createLinearGradient(x + inset, y + inset, x + w - inset, y + h - inset);
  wellG.addColorStop(0, "#ece4d2");
  wellG.addColorStop(1, "#dfd4bc");
  ctx.fillStyle = wellG;
  ctx.beginPath();
  ctx.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(8, r - 8));
  ctx.fill();
  ctx.strokeStyle = "rgba(128, 92, 46, 0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle brass corner rivets
  const dotOff = Math.max(6, Math.round(inset * 0.56));
  for (const [cx, cy] of [
    [x + dotOff, y + dotOff],
    [x + w - dotOff, y + dotOff],
    [x + dotOff, y + h - dotOff],
    [x + w - dotOff, y + h - dotOff],
  ]) {
    ctx.fillStyle = "#f4d37a";
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

interface M3Cell {
  type: number;
  special: "row" | "bomb" | null;
  dropOffsetY: number;
}

const TILES: Array<{ sprite: IsoItemKey; color: string }> = [
  { sprite: "mandarin", color: "#ff8c1a" },
  { sprite: "milk", color: "#0284c7" },
  { sprite: "salad", color: "#3fa535" },
  { sprite: "chicken", color: "#d97724" },
  { sprite: "cake", color: "#e30613" },
  { sprite: "gift", color: "#c9184a" },
];

const DISHES: Array<{ at: number; sprite: IsoItemKey; label: string }> = [
  { at: 60, sprite: "tea", label: "Чай" },
  { at: 150, sprite: "mandarin", label: "Мандарины" },
  { at: 260, sprite: "salad", label: "Оливье" },
  { at: 380, sprite: "chicken", label: "Горячее" },
  { at: 520, sprite: "gift", label: "Весь стол" },
];

/* ==================== 1. PLAYABLE 2.5D «ПРАЗДНИК НА СТОЛ» ==================== */

export function startIsoMatch3Game(
  root: HTMLElement,
  ctxInfo: {
    gender?: string;
    onFinish: (gameId: string, score: number, won: boolean, extras?: Record<string, unknown>) => void;
  },
  sfx: {
    click(): void;
    pickup(combo?: number): void;
    powerup(): void;
    bad(): void;
    win(): void;
    over(): void;
  },
): () => void {
  const SIZE = 6;
  const W = 456;
  const H = 486;
  const gender = ctxInfo.gender || "male";

  preloadIsoBundle([
    "match3Card",
    "items",
    gender === "female" ? "squirrelIdle" : "hedgehogIdle",
    gender === "female" ? "squirrelCheer" : "hedgehogCheer",
    gender === "female" ? "squirrelHeart" : "hedgehogHeart",
  ]);

  const hud = document.createElement("div");
  hud.className = "studio-hud";
  const progress = document.createElement("div");
  progress.className = "table-progress-x5";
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
  hint.textContent = "Свайпай или жми плитки · 4 в ряд = «5-ка» · 5 в ряд = «X5 Супер»";
  root.append(hud, progress, canvas, hint);

  let moves = 18;
  let score = 0;
  let bestCascade = 1;
  let selected: number | null = null;
  let busy = false;
  let destroyed = false;
  let elapsed = 0;
  let idleTime = 0;
  let hintPair: [number, number] | null = null;
  let cheerTimer = 0.6;
  let hurtTimer = 0;
  let hitStop = 0;
  let shake = 0;
  let flashGold = 0;
  let camKick = 0;
  let rowBeam: { row: number; life: number } | null = null;
  let comboBubbleText = "";
  let comboBubbleX = W * 0.5;
  let comboBubbleY = H * 0.35;
  let comboBubbleTimer = 0;
  let mascotTag = "";
  let mascotTagTone: "green" | "gold" | "red" = "green";
  let mascotTagTimer = 0;

  let swapAnim: { a: number; b: number; t: number; dur: number; revert: boolean } | null = null;
  let poppingSet = new Set<number>();
  let dragStart: { idx: number; x: number; y: number; swapped: boolean } | null = null;

  const particles: IsoParticle[] = [];
  const rings: IsoShockRing[] = [];
  const floats: IsoFloatPill[] = [];

  // Crisp 2.5D board geometry: 6x6 porcelain tiles inside elevated chamfered oak tray
  // Each tile is 57x57 (cellStep 62.6) -> >= 44x44 CSS px on 390x844 mobile!
  const trayX = 26;
  const trayY = 12;
  const trayW = 404;
  const trayH = 404;
  const gridPad = 14;
  const gap = 5.5;
  const inner = trayW - gridPad * 2;
  const tileSz = (inner - gap * (SIZE - 1)) / SIZE;
  const cellStep = tileSz + gap;

  const tileTopLeft = (r: number, c: number) => ({
    x: trayX + gridPad + c * cellStep,
    y: trayY + gridPad + r * cellStep,
  });
  const tileCenter = (r: number, c: number) => ({
    x: trayX + gridPad + c * cellStep + tileSz / 2,
    y: trayY + gridPad + r * cellStep + tileSz / 2,
  });

  const hitTestTile = (cx: number, cy: number): number | null => {
    const gx = cx - (trayX + gridPad);
    const gy = cy - (trayY + gridPad);
    if (gx < -6 || gy < -6 || gx > inner + 6 || gy > inner + 6) return null;
    const c = Math.max(0, Math.min(SIZE - 1, Math.floor(gx / cellStep)));
    const r = Math.max(0, Math.min(SIZE - 1, Math.floor(gy / cellStep)));
    return r * SIZE + c;
  };

  const makeCell = (type = Math.floor(Math.random() * TILES.length), special: "row" | "bomb" | null = null): M3Cell => ({
    type,
    special,
    dropOffsetY: 0,
  });
  const grid: Array<M3Cell | null> = Array.from({ length: SIZE * SIZE }, () => makeCell());

  const findMatchGroups = (): number[][] => {
    const groups: number[][] = [];
    for (let r = 0; r < SIZE; r++) {
      let c = 0;
      while (c < SIZE) {
        const cell = grid[r * SIZE + c];
        if (!cell || cell.special) { c++; continue; }
        const t = cell.type;
        let end = c + 1;
        while (end < SIZE && grid[r * SIZE + end] && !grid[r * SIZE + end]!.special && grid[r * SIZE + end]!.type === t) end++;
        if (end - c >= 3) groups.push(Array.from({ length: end - c }, (_, k) => r * SIZE + c + k));
        c = end;
      }
    }
    for (let c = 0; c < SIZE; c++) {
      let r = 0;
      while (r < SIZE) {
        const cell = grid[r * SIZE + c];
        if (!cell || cell.special) { r++; continue; }
        const t = cell.type;
        let end = r + 1;
        while (end < SIZE && grid[end * SIZE + c] && !grid[end * SIZE + c]!.special && grid[end * SIZE + c]!.type === t) end++;
        if (end - r >= 3) groups.push(Array.from({ length: end - r }, (_, k) => (r + k) * SIZE + c));
        r = end;
      }
    }
    return groups;
  };

  const findValidMove = (): [number, number] | null => {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const a = r * SIZE + c;
        if (grid[a]?.special) {
          const nb = c + 1 < SIZE ? a + 1 : a - 1;
          return [a, nb];
        }
        for (const [nr, nc] of [[r, c + 1], [r + 1, c]]) {
          if (nr >= SIZE || nc >= SIZE) continue;
          const b = nr * SIZE + nc;
          [grid[a], grid[b]] = [grid[b], grid[a]];
          const has = findMatchGroups().length > 0;
          [grid[a], grid[b]] = [grid[b], grid[a]];
          if (has) return [a, b];
        }
      }
    }
    return null;
  };

  const ensurePlayableBoard = () => {
    for (let tries = 0; tries < 24; tries++) {
      while (findMatchGroups().length > 0) {
        for (const g of findMatchGroups()) {
          for (const i of g) grid[i] = makeCell();
        }
      }
      if (findValidMove()) return;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] && !grid[i]!.special) grid[i] = makeCell();
      }
    }
  };
  ensurePlayableBoard();

  let lastHudKey = "";
  const syncDomHud = () => {
    const unlockedCount = DISHES.filter((d) => score >= d.at).length;
    const key = `${score}|${bestCascade}|${moves}|${unlockedCount}`;
    if (key === lastHudKey) return;
    lastHudKey = key;
    hud.innerHTML = `
      <div class="hud-chip"><b>${score}</b><span>очк.</span></div>
      <div class="hud-chip ${bestCascade > 1 ? "hot" : ""}"><b>×${bestCascade}</b><span>каскад</span></div>
      <div class="hud-chip ${moves <= 4 ? "danger" : "hot"}"><b>${moves}</b><span>ходов</span></div>
    `;
    progress.innerHTML = DISHES.map((d) => `
      <div class="table-dish-x5 ${score >= d.at ? "unlocked" : ""}">
        <div class="dish-svg"><span class="iso-sprite" style="background-position:${spriteCssPos(d.sprite)}"></span></div>
        <span>${d.label}</span>
      </div>
    `).join("");
  };
  syncDomHud();

  const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

  const expandSpecialInto = (idx: number, swappedWithType: number | undefined, toClear: Set<number>) => {
    const sp = grid[idx]?.special;
    if (!sp) return;
    toClear.add(idx);
    if (sp === "row") {
      const r = Math.floor(idx / SIZE);
      rowBeam = { row: r, life: 0.38 };
      for (let c = 0; c < SIZE; c++) toClear.add(r * SIZE + c);
    } else if (sp === "bomb") {
      const r = Math.floor(idx / SIZE);
      const c = idx % SIZE;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) toClear.add(nr * SIZE + nc);
        }
      }
      if (typeof swappedWithType === "number") {
        for (let k = 0; k < grid.length; k++) {
          if (grid[k] && !grid[k]!.special && grid[k]!.type === swappedWithType) toClear.add(k);
        }
      }
    }
  };

  const dropGravity = async () => {
    for (let c = 0; c < SIZE; c++) {
      let writeR = SIZE - 1;
      for (let r = SIZE - 1; r >= 0; r--) {
        const cell = grid[r * SIZE + c];
        if (cell) {
          if (writeR !== r) {
            cell.dropOffsetY = (writeR - r) * cellStep;
            grid[writeR * SIZE + c] = cell;
            grid[r * SIZE + c] = null;
          }
          writeR--;
        }
      }
      for (let r = writeR; r >= 0; r--) {
        const fresh = makeCell();
        fresh.dropOffsetY = (writeR + 1.4) * cellStep;
        grid[r * SIZE + c] = fresh;
      }
    }
    await sleep(225);
  };

  const resolveCascade = async (pivotIdx: number) => {
    let cascade = 1;
    while (!destroyed) {
      const groups = findMatchGroups();
      if (groups.length === 0) break;
      bestCascade = Math.max(bestCascade, cascade);

      const merged: Array<{ type: number; set: Set<number> }> = [];
      for (const g of groups) {
        const gSet = new Set(g);
        const gType = grid[g[0]]!.type;
        const overlap = merged.find((m) => m.type === gType && [...gSet].some((x) => m.set.has(x)));
        if (overlap) {
          for (const x of gSet) overlap.set.add(x);
        } else {
          merged.push({ type: gType, set: gSet });
        }
      }

      const toClear = new Set<number>();
      const upgrades = new Map<number, { type: number; special: "row" | "bomb" }>();
      for (const m of merged) {
        const arr = [...m.set];
        for (const i of arr) toClear.add(i);
        if (arr.length === 4) {
          const target = arr.includes(pivotIdx) ? pivotIdx : arr[1];
          upgrades.set(target, { type: m.type, special: "row" });
        } else if (arr.length >= 5) {
          const target = arr.includes(pivotIdx) ? pivotIdx : arr[Math.floor(arr.length / 2)];
          upgrades.set(target, { type: m.type, special: "bomb" });
        }
      }

      const pts = toClear.size * 16 * cascade;
      score += pts;
      syncDomHud();
      cheerTimer = cascade >= 2 || upgrades.size > 0 ? 1.55 : 0.75;
      if (upgrades.size > 0 || cascade >= 2) {
        hitStop = 0.048;
        camKick = 0.72;
        shake = upgrades.size > 0 ? 7 : 4;
        flashGold = cascade >= 3 || upgrades.size > 0 ? 0.8 : 0.45;
        mascotTag = upgrades.size > 0 ? "Бонус!" : `×${cascade}!`;
        mascotTagTone = cascade >= 3 || upgrades.size > 0 ? "gold" : "green";
        mascotTagTimer = 1.1;
      }
      if (upgrades.size > 0) sfx.powerup();
      else sfx.pickup(cascade + 1);

      poppingSet = toClear;
      for (const idx of toClear) {
        const pt = tileCenter(Math.floor(idx / SIZE), idx % SIZE);
        const t = TILES[grid[idx]?.type ?? 0];
        spawnIsoBurst(particles, rings, pt.x, pt.y, t.color, cascade > 1 ? 12 : 8, 150, Math.random, false);
      }
      const firstIdx = [...toClear][Math.floor(toClear.size / 2)];
      const fp = tileCenter(Math.floor(firstIdx / SIZE), firstIdx % SIZE);
      if (cascade > 1 || upgrades.size > 0) {
        comboBubbleText = upgrades.size > 0 ? "5-КА БОНУС!" : `КАСКАД ×${cascade}!`;
        comboBubbleX = fp.x;
        comboBubbleY = Math.max(36, fp.y - 34);
        comboBubbleTimer = 1.15;
      } else {
        spawnIsoFloat(floats, fp.x, fp.y - 12, `+${pts}`, "#ffffff", "#1d5c16", 0.98, { minY: 36, maxX: W - 54 });
      }

      await sleep(220);
      if (destroyed) return;
      poppingSet = new Set();

      for (const i of toClear) grid[i] = null;
      for (const [idx, up] of upgrades.entries()) grid[idx] = makeCell(up.type, up.special);

      await dropGravity();
      cascade++;
    }
    if (!findValidMove()) {
      ensurePlayableBoard();
      spawnIsoFloat(floats, W * 0.5, trayY + 34, "ОБНОВЛЯЕМ ПОЛЕ!", "#2d8625", "#ffffff", 0.95);
    }
  };

  const trySwap = async (a: number, b: number) => {
    if (busy || destroyed) return;
    idleTime = 0;
    hintPair = null;
    busy = true;
    swapAnim = { a, b, t: 0, dur: 0.14, revert: false };
    await sleep(145);
    if (destroyed) return;
    swapAnim = null;
    [grid[a], grid[b]] = [grid[b], grid[a]];

    const spA = grid[a]?.special;
    const spB = grid[b]?.special;
    if (spA || spB) {
      moves -= 1;
      const toClear = new Set<number>();
      if (spA) expandSpecialInto(a, grid[b]?.type, toClear);
      if (spB) expandSpecialInto(b, grid[a]?.type, toClear);
      for (const i of [...toClear]) {
        if (grid[i]?.special && i !== a && i !== b) expandSpecialInto(i, undefined, toClear);
      }
      const pts = toClear.size * 22;
      score += pts;
      syncDomHud();
      cheerTimer = 1.6;
      hitStop = 0.06;
      shake = 9;
      flashGold = 0.9;
      camKick = 0.9;
      sfx.powerup();
      poppingSet = toClear;
      for (const idx of toClear) {
        const pt = tileCenter(Math.floor(idx / SIZE), idx % SIZE);
        spawnIsoBurst(particles, rings, pt.x, pt.y, "#f59e0b", 13, 175, Math.random, false);
      }
      const mp = tileCenter(Math.floor(b / SIZE), b % SIZE);
      comboBubbleText = "СУПЕР-ВЗРЫВ!";
      comboBubbleX = mp.x;
      comboBubbleY = Math.max(36, mp.y - 34);
      comboBubbleTimer = 1.25;
      mascotTag = "Огонь!";
      mascotTagTone = "gold";
      mascotTagTimer = 1.2;
      await sleep(240);
      if (destroyed) return;
      poppingSet = new Set();
      for (const i of toClear) grid[i] = null;
      await dropGravity();
      if (destroyed) return;
      await resolveCascade(b);
    } else if (findMatchGroups().length === 0) {
      sfx.bad();
      hurtTimer = 0.45;
      mascotTag = "Мимо!";
      mascotTagTone = "red";
      mascotTagTimer = 0.7;
      [grid[a], grid[b]] = [grid[b], grid[a]];
      swapAnim = { a, b, t: 0, dur: 0.13, revert: true };
      await sleep(140);
      swapAnim = null;
      busy = false;
      return;
    } else {
      moves -= 1;
      syncDomHud();
      await resolveCascade(b);
    }

    if (destroyed) return;
    busy = false;
    syncDomHud();

    if (moves <= 0) {
      destroyed = true;
      const dishesCount = DISHES.filter((d) => score >= d.at).length;
      const won = score >= 280;
      won ? sfx.win() : sfx.over();
      ctxInfo.onFinish("match3", score, won, {
        summary: `Накрыто ${dishesCount} из ${DISHES.length} блюд на праздничный стол!`,
      });
    }
  };

  const handleClick = (idx: number) => {
    if (busy || destroyed) return;
    idleTime = 0;
    hintPair = null;
    sfx.click();
    if (selected === null) { selected = idx; return; }
    if (selected === idx) { selected = null; return; }
    const r1 = Math.floor(selected / SIZE);
    const c1 = selected % SIZE;
    const r2 = Math.floor(idx / SIZE);
    const c2 = idx % SIZE;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1) {
      const a = selected;
      selected = null;
      trySwap(a, idx);
    } else {
      selected = idx;
    }
  };

  const canvasPos = (clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * W,
      y: ((clientY - r.top) / r.height) * H,
    };
  };

  const onPtrDown = (e: PointerEvent) => {
    if (busy || destroyed) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const pt = canvasPos(e.clientX, e.clientY);
    const idx = hitTestTile(pt.x, pt.y);
    if (idx !== null) dragStart = { idx, x: pt.x, y: pt.y, swapped: false };
  };

  const onPtrMove = (e: PointerEvent) => {
    if (busy || destroyed || !dragStart || dragStart.swapped) return;
    const pt = canvasPos(e.clientX, e.clientY);
    const dx = pt.x - dragStart.x;
    const dy = pt.y - dragStart.y;
    if (Math.hypot(dx, dy) > 16) {
      dragStart.swapped = true;
      const r = Math.floor(dragStart.idx / SIZE);
      const c = dragStart.idx % SIZE;
      let nr = r;
      let nc = c;
      if (Math.abs(dx) >= Math.abs(dy)) nc += dx > 0 ? 1 : -1;
      else nr += dy > 0 ? 1 : -1;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        selected = null;
        trySwap(dragStart.idx, nr * SIZE + nc);
      }
    }
  };

  const onPtrUp = () => {
    if (busy || destroyed || !dragStart) { dragStart = null; return; }
    const st = dragStart;
    dragStart = null;
    if (!st.swapped) handleClick(st.idx);
  };

  canvas.addEventListener("pointerdown", onPtrDown);
  canvas.addEventListener("pointermove", onPtrMove);
  canvas.addEventListener("pointerup", onPtrUp);
  canvas.addEventListener("pointercancel", () => { dragStart = null; });

  let raf = 0;
  let last = performance.now();

  const renderFrame = (now: number) => {
    if (destroyed) return;
    const rawDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += rawDt;
    if (!busy) {
      idleTime += rawDt;
      if (idleTime >= 3.4 && !hintPair) hintPair = findValidMove();
    }
    if (hitStop > 0) hitStop = Math.max(0, hitStop - rawDt);
    const animDt = hitStop > 0 ? rawDt * 0.15 : rawDt;

    if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - rawDt);
    if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - rawDt);
    if (shake > 0) shake = Math.max(0, shake - rawDt * 28);
    if (flashGold > 0) flashGold = Math.max(0, flashGold - rawDt * 2.2);
    if (camKick > 0) camKick = Math.max(0, camKick - rawDt * 4.5);
    if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - rawDt);
    if (mascotTagTimer > 0) mascotTagTimer = Math.max(0, mascotTagTimer - rawDt);
    if (rowBeam) {
      rowBeam.life -= rawDt;
      if (rowBeam.life <= 0) rowBeam = null;
    }
    if (swapAnim) swapAnim.t = Math.min(swapAnim.dur, swapAnim.t + animDt);

    for (const cell of grid) {
      if (cell && cell.dropOffsetY > 0) {
        cell.dropOffsetY = Math.max(0, cell.dropOffsetY - 340 * animDt);
      }
    }

    ctx.save();
    if (camKick > 0.001) {
      const z = 1 + camKick * 0.020;
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(z, z);
      ctx.translate(-W * 0.5, -H * 0.5);
    }
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawCachedBackdrop(ctx, "match3Card", W, H, 0.48, 0.50, "#faf1e4");
    drawWindowSunbeams(ctx, W, H, elapsed, 0.72);

    if (flashGold > 0) {
      const fg = ctx.createRadialGradient(W * 0.5, H * 0.44, 24, W * 0.5, H * 0.44, W * 0.65);
      fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.25).toFixed(3)})`);
      fg.addColorStop(1, "rgba(255, 224, 102, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }

    // 2.5D Chamfered Oak Serving Tray
    drawOakServingTray(ctx, trayX, trayY, trayW, trayH, 22, 10);

    // Clip falling tiles neatly inside the recessed wooden serving well
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(trayX + 8, trayY + 8, trayW - 16, trayH - 16, 15);
    ctx.clip();

    // Draw 6x6 elevated 3D glossy porcelain tiles + studio Cycles food items
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const idx = r * SIZE + c;
        const cell = grid[idx];
        if (!cell) continue;
        const tl = tileTopLeft(r, c);
        let dx = 0;
        let dy = -cell.dropOffsetY;
        if (swapAnim && (swapAnim.a === idx || swapAnim.b === idx)) {
          const otherIdx = swapAnim.a === idx ? swapAnim.b : swapAnim.a;
          const other = tileTopLeft(Math.floor(otherIdx / SIZE), otherIdx % SIZE);
          const u = swapAnim.t / swapAnim.dur;
          const ease = u * u * (3 - 2 * u);
          const arc = Math.sin(u * Math.PI) * 8;
          dx += (other.x - tl.x) * (swapAnim.revert ? Math.sin(u * Math.PI) * 0.45 : ease);
          dy += (other.y - tl.y) * (swapAnim.revert ? Math.sin(u * Math.PI) * 0.45 : ease) - arc;
        }

        const isSel = selected === idx;
        const isPop = poppingSet.has(idx);
        const isHint = hintPair !== null && (hintPair[0] === idx || hintPair[1] === idx);
        const hintBob = isHint ? Math.sin(elapsed * 6.5) * 2.5 : 0;
        const lift = isSel ? 5 + Math.sin(elapsed * 8) * 1.5 : hintBob;
        const altTone = (r + c) % 2 === 0;

        const topFill = isPop
          ? "#fef08a"
          : isSel
            ? "#fffbeb"
            : isHint
              ? "#f3fce9"
              : altTone
                ? "#ffffff"
                : "#f6faf3";
        const edgeFill = isSel ? "#eab308" : isHint ? "#86cf75" : altTone ? "#d2dfcb" : "#c4d6bc";
        const strokeCol = isSel ? "#2d8625" : isHint ? "#4eb838" : "rgba(182, 202, 174, 0.55)";

        drawRoundedPlinthTile(
          ctx,
          tl.x + dx,
          tl.y + dy - lift,
          tileSz,
          tileSz - 4,
          13,
          4.5,
          topFill,
          edgeFill,
          strokeCol,
          isSel ? 2.4 : isHint ? 1.8 : 1.1,
        );

        const cx = tl.x + dx + tileSz / 2;
        const cy = tl.y + dy - lift + (tileSz - 4) / 2;
        const spriteKey =
          cell.special === "row"
            ? "badge5ka"
            : cell.special === "bomb"
              ? "specialGold"
              : TILES[cell.type].sprite;
        const itemScale = isPop ? 1.18 : isSel ? 1.09 : 1.0;

        if (cell.special) {
          const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, tileSz * 0.48);
          glow.addColorStop(0, cell.special === "bomb" ? "rgba(250, 204, 21, 0.55)" : "rgba(227, 6, 19, 0.38)");
          glow.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(cx, cy, tileSz * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }

        drawIsoItem(ctx, spriteKey, cx, cy, tileSz * 0.80 * itemScale, {
          alpha: isPop ? 0.55 : 1,
          outline: cell.special ? "gold" : "soft",
        });

        if (cell.special === "row") {
          ctx.fillStyle = "#f59e0b";
          ctx.beginPath();
          ctx.moveTo(tl.x + dx + 4, cy);
          ctx.lineTo(tl.x + dx + 11, cy - 5);
          ctx.lineTo(tl.x + dx + 11, cy + 5);
          ctx.closePath();
          ctx.moveTo(tl.x + dx + tileSz - 4, cy);
          ctx.lineTo(tl.x + dx + tileSz - 11, cy - 5);
          ctx.lineTo(tl.x + dx + tileSz - 11, cy + 5);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Horizontal blast beam for 4-in-a-row special
    if (rowBeam) {
      const rc = tileCenter(rowBeam.row, 0);
      const a = Math.min(1, rowBeam.life / 0.38);
      ctx.save();
      ctx.globalAlpha = a;
      const bg = ctx.createLinearGradient(0, rc.y - 14, 0, rc.y + 14);
      bg.addColorStop(0, "rgba(250, 204, 21, 0)");
      bg.addColorStop(0.5, "rgba(255, 244, 180, 0.95)");
      bg.addColorStop(1, "rgba(227, 6, 19, 0)");
      ctx.fillStyle = bg;
      ctx.fillRect(trayX + 8, rc.y - 14, trayW - 16, 28);
      ctx.restore();
    }

    // Subtle tabletop badge on lower-left oak floor + grounded mascot on lower-right
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.beginPath();
    ctx.roundRect(26, H - 46, 232, 30, 15);
    ctx.fill();
    ctx.strokeStyle = "rgba(196, 174, 138, 0.5)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#3f533a";
    ctx.font = "700 11.5px 'Instrument Sans', Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const unlockedCount = DISHES.filter((d) => score >= d.at).length;
    ctx.fillText(`Накрыто блюд: ${unlockedCount} из ${DISHES.length} · Цель 280+`, 40, H - 31);

    const mPose: MascotPose =
      hurtTimer > 0
        ? "wince"
        : cheerTimer > 0
          ? "cheer"
          : unlockedCount >= 3 || bestCascade >= 2
            ? "heart"
            : "idle";
    const mHop =
      hurtTimer > 0
        ? 0
        : cheerTimer > 0
          ? Math.abs(Math.sin(elapsed * 13)) * 8
          : Math.sin(elapsed * 2.5) * 1.8;
    drawIntegratedMascot(ctx, gender, mPose, W - 46, H - 42, 78, {
      hop: mHop,
      wincePhase: hurtTimer,
      sparkle: cheerTimer > 0 ? Math.min(1, cheerTimer) : unlockedCount >= 3 ? 0.9 : 0,
      timeSec: elapsed,
      reactionText: mascotTagTimer > 0 ? mascotTag : undefined,
      reactionTone: mascotTagTone,
      canvasWidth: W,
    });

    if (comboBubbleTimer > 0 && comboBubbleText) {
      const isGold = comboBubbleText.includes("СУПЕР") || comboBubbleText.includes("×3") || comboBubbleText.includes("5-КА");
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
    raf = requestAnimationFrame(renderFrame);
  };
  raf = requestAnimationFrame(renderFrame);

  return () => {
    destroyed = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener("pointerdown", onPtrDown);
    canvas.removeEventListener("pointermove", onPtrMove);
    canvas.removeEventListener("pointerup", onPtrUp);
  };
}

function spriteCssPos(key: IsoItemKey): string {
  return FOOD_ATLAS_CSS_POS[key] || "0% 0%";
}

/* ==================== 2. 100%-SYNCED 2.5D CARD PREVIEW FOR «ПРАЗДНИК НА СТОЛ» ==================== */

const M3_DURATION = 4.8;
const M3_ITEMS: IsoItemKey[] = ["mandarin", "milk", "salad", "chicken", "cake", "gift"];

export function createMatch3PreviewEntry(): GamePreviewEntry {
  return {
    id: "match3",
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
      let cascade = 1;
      let cheerTimer = 0;
      let flashGold = 0;
      let comboBubbleText = "";
      let comboBubbleTimer = 0;
      let rng = createSeededRng(30318);
      let particles: IsoParticle[] = [];
      let rings: IsoShockRing[] = [];
      let floats: IsoFloatPill[] = [];
      let grid: IsoItemKey[] = [];
      let stageFlags = [false, false, false];

      const BASE_GRID: IsoItemKey[] = [
        "mandarin", "milk", "mandarin", "gift",
        "salad", "mandarin", "cake", "gift",
        "milk", "chicken", "gift", "salad",
        "cake", "salad", "milk", "gift",
      ];

      const ensureAssets = () => {
        if (assetsRequested) return;
        assetsRequested = true;
        const g = mountCtx.getGender();
        preloadIsoBundle(
          [
            "match3Card",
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

      const boardGeom = () => {
        const trayH = Math.min(height * 0.74, 140);
        const trayW = trayH * 1.15;
        const tx = Math.max(24, width * 0.41 - trayW / 2);
        const ty = height - trayH - 10;
        const pad = 8;
        const gap = 3.5;
        const cellW = (trayW - pad * 2 - gap * 3) / 4;
        const cellH = (trayH - pad * 2 - gap * 3) / 4;
        return { tx, ty, trayW, trayH, pad, gap, cellW, cellH };
      };

      const cellRect = (r: number, c: number) => {
        const g = boardGeom();
        const x = g.tx + g.pad + c * (g.cellW + g.gap);
        const y = g.ty + g.pad + r * (g.cellH + g.gap);
        return { x, y, w: g.cellW, h: g.cellH, cx: x + g.cellW / 2, cy: y + g.cellH / 2 };
      };

      const reset = () => {
        rng = createSeededRng(30318);
        simTime = 0;
        score = 0;
        cascade = 1;
        cheerTimer = 0;
        flashGold = 0;
        comboBubbleText = "";
        comboBubbleTimer = 0;
        grid = [...BASE_GRID];
        stageFlags = [false, false, false];
        particles = [];
        rings = [];
        floats = [];
      };

      const step = (dt: number) => {
        simTime = Math.min(M3_DURATION, simTime + dt);
        if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);
        if (flashGold > 0) flashGold = Math.max(0, flashGold - dt * 2.2);
        if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - dt);

        if (!stageFlags[0] && simTime >= 1.10) {
          stageFlags[0] = true;
          grid[1] = "mandarin";
          grid[5] = "milk";
          score += 64;
          cheerTimer = 0.9;
          for (const c of [0, 1, 2]) {
            const p = cellRect(0, c);
            spawnIsoBurst(particles, rings, p.cx, p.cy, "#ff8c1a", 10, 110, rng, false);
          }
          const mid = cellRect(0, 1);
          spawnIsoFloat(floats, mid.cx, mid.cy - 10, "+64", "#ffffff", "#d97706", 0.84, { minY: 28, maxY: height - 40 });
          grid[0] = "cake";
          grid[1] = "salad";
          grid[2] = "chicken";
        }

        if (!stageFlags[1] && simTime >= 2.45) {
          stageFlags[1] = true;
          grid[11] = "gift";
          grid[10] = "salad";
          cascade = 2;
          score += 140;
          cheerTimer = 1.5;
          flashGold = 0.65;
          for (const r of [0, 1, 2, 3]) {
            const p = cellRect(r, 3);
            spawnIsoBurst(particles, rings, p.cx, p.cy, "#e30613", 12, 125, rng, false);
          }
          comboBubbleText = "КАСКАД ×2!";
          comboBubbleTimer = 1.05;
          grid[3] = "badge5ka";
          grid[7] = "salad";
          grid[11] = "salad";
          grid[15] = "cake";
        }

        if (!stageFlags[2] && simTime >= 3.70) {
          stageFlags[2] = true;
          cascade = 3;
          score += 176;
          cheerTimer = 1.6;
          flashGold = 0.85;
          for (const [r, c] of [[1, 3], [2, 2], [2, 3]]) {
            const p = cellRect(r, c);
            spawnIsoBurst(particles, rings, p.cx, p.cy, "#3fa535", 13, 130, rng, false);
          }
          comboBubbleText = "КАСКАД ×3!";
          comboBubbleTimer = 1.5;
          grid[7] = "specialGold";
          grid[10] = "mandarin";
          grid[11] = "cake";
        }

        stepIsoFXOnly(particles, rings, floats, dt);
      };

      const render = () => {
        if (destroyed) return;
        const onReady = () => { if (!playing && !destroyed) render(); };
        drawCachedBackdrop(ctx, "match3Card", width, height, 0.5, 0.5, "#faf1e4", onReady);
        drawWindowSunbeams(ctx, width, height, simTime, 0.72);

        if (flashGold > 0) {
          const fg = ctx.createRadialGradient(width * 0.42, height * 0.5, 12, width * 0.42, height * 0.5, width * 0.58);
          fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
          fg.addColorStop(1, "rgba(255, 224, 102, 0)");
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, width, height);
        }

        const g = boardGeom();
        drawOakServingTray(ctx, g.tx, g.ty, g.trayW, g.trayH, 15, 7);

        const swap1T = simTime >= 0.68 && simTime < 1.10 ? (simTime - 0.68) / 0.42 : -1;
        const swap2T = simTime >= 2.02 && simTime < 2.45 ? (simTime - 2.02) / 0.43 : -1;
        const popPulse1 = simTime >= 1.10 && simTime < 1.50 ? 1 - (simTime - 1.10) / 0.4 : 0;
        const popPulse2 = simTime >= 2.45 && simTime < 2.85 ? 1 - (simTime - 2.45) / 0.4 : 0;

        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const idx = r * 4 + c;
            const cr = cellRect(r, c);
            let dx = 0;
            let dy = 0;
            let highlight = false;

            if (swap1T >= 0 && (idx === 1 || idx === 5)) {
              highlight = true;
              const other = cellRect(idx === 1 ? 1 : 0, 1);
              const u = swap1T * swap1T * (3 - 2 * swap1T);
              dx = (other.x - cr.x) * u;
              dy = (other.y - cr.y) * u - Math.sin(u * Math.PI) * 5;
            } else if (swap2T >= 0 && (idx === 10 || idx === 11)) {
              highlight = true;
              const other = cellRect(2, idx === 10 ? 3 : 2);
              const u = swap2T * swap2T * (3 - 2 * swap2T);
              dx = (other.x - cr.x) * u;
              dy = (other.y - cr.y) * u - Math.sin(u * Math.PI) * 5;
            }
            if (popPulse1 > 0 && r === 0 && c < 3) dy -= popPulse1 * 14;
            if (popPulse2 > 0 && c === 3) dy -= popPulse2 * 14;

            const lift = highlight ? 3 : 0;
            drawRoundedPlinthTile(
              ctx,
              cr.x + dx,
              cr.y + dy - lift,
              cr.w,
              cr.h - 2.5,
              8,
              3,
              highlight ? "#fffbeb" : (r + c) % 2 === 0 ? "#ffffff" : "#f6faf3",
              highlight ? "#eab308" : "#cedcc6",
              highlight ? "#2d8625" : "rgba(182, 202, 174, 0.55)",
              highlight ? 1.8 : 1.0,
            );

            const key = grid[idx] || M3_ITEMS[idx % M3_ITEMS.length];
            const itemSz = Math.min(cr.w, cr.h) * 0.84;
            drawIsoItem(ctx, key, cr.cx + dx, cr.cy + dy - lift - 1, itemSz, {
              outline: key === "specialGold" || key === "badge5ka" ? "gold" : "soft",
              onReady,
            });
          }
        }

        // Grounded Mascot cleanly on the right floor beside the serving board
        const pose: MascotPose = cascade >= 3 && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 7 : Math.sin(simTime * 2.4) * 1.6;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.84, height * 0.60, Math.min(82, height * 0.44), {
          hop,
          sparkle: cheerTimer > 0 ? 0.85 : cascade >= 3 ? 0.9 : 0,
          timeSec: simTime,
          reactionText: cascade >= 3 ? "×3!" : cascade === 2 && cheerTimer > 0 ? "Каскад!" : undefined,
          reactionTone: cascade >= 3 ? "gold" : "green",
          canvasWidth: width,
          onReady,
        });

        // Bubble positioned cleanly above the upper oak rim — zero overlap with tiles!
        if (comboBubbleTimer > 0 && comboBubbleText) {
          const isGold = comboBubbleText.includes("×3");
          drawIsoComboBubble(ctx, g.tx + g.trayW * 0.50, Math.max(17, g.ty - 5), comboBubbleText, {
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
            cascade > 1 ? `×${cascade} · ${score}` : `${score} очк.`,
            cascade >= 3 ? "rgba(245, 158, 11, 0.96)" : "rgba(255, 255, 255, 0.95)",
            cascade >= 3 ? "#ffffff" : "#1d5c16",
          );
        }
      };

      const seekToTime = (tSec: number) => {
        ensureAssets();
        reset();
        const s = 1 / 60;
        const n = Math.round(Math.max(0, Math.min(M3_DURATION, tSec)) / s);
        for (let i = 0; i < n; i++) step(s);
        render();
      };

      const tick = (now: number) => {
        if (!playing || paused || destroyed) return;
        const wallDt = (now - lastTs) / 1000;
        lastTs = now;
        advanceSubsteps(wallDt, M3_DURATION - simTime, step);
        render();
        if (simTime >= M3_DURATION - 0.0005) {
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
