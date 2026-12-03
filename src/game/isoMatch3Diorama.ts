/* X5 · Выручаем — «Праздник на стол» Studio-Isometric Diorama Match-3 Game & Live Preview
   Blender Cycles oak/porcelain confectionery diorama + Group A studio food sprites +
   Group D swap trails / hit-stop / cascade combo bubbles + Group B reactive grounded mascot. */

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

export function drawIsoPlinthTile(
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
  ctx.fillStyle = leftFill;
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx, cy + ry + thick);
  ctx.lineTo(cx - rx, cy + thick);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightFill;
  ctx.beginPath();
  ctx.moveTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx, cy + ry + thick);
  ctx.lineTo(cx + rx, cy + thick);
  ctx.closePath();
  ctx.fill();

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

interface M3Cell {
  type: number;
  special: "row" | "bomb" | null;
  dropOffsetY: number;
  popScale: number;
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
  { at: 520, sprite: "gift", label: "Полный стол" },
];

/* ==================== 1. PLAYABLE ISOMETRIC «ПРАЗДНИК НА СТОЛ» ==================== */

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
  const H = 472;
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
  hint.textContent = "Свайпай или жми на плитки · 4 в ряд = «5-ка» (ряд) · 5 в ряд = «X5 Супер»";
  root.append(hud, progress, canvas, hint);

  let moves = 18;
  let score = 0;
  let bestCascade = 1;
  let selected: number | null = null;
  let busy = false;
  let destroyed = false;
  let elapsed = 0;
  let cheerTimer = 0.6;
  let hurtTimer = 0;
  let hitStop = 0;
  let shake = 0;
  let flashGold = 0;
  let camKick = 0;
  let comboBubbleText = "";
  let comboBubbleX = W * 0.5;
  let comboBubbleY = H * 0.4;
  let comboBubbleTimer = 0;
  let mascotTag = "";
  let mascotTagTone: "green" | "gold" | "red" = "green";
  let mascotTagTimer = 0;

  let swapAnim: { a: number; b: number; t: number; dur: number; revert: boolean } | null = null;
  let poppingSet = new Set<number>();
  let dragStart: { idx: number; x: number; y: number } | null = null;

  const particles: IsoParticle[] = [];
  const rings: IsoShockRing[] = [];
  const floats: IsoFloatPill[] = [];

  const makeCell = (type = Math.floor(Math.random() * TILES.length), special: "row" | "bomb" | null = null): M3Cell => ({
    type,
    special,
    dropOffsetY: 0,
    popScale: 1,
  });
  const grid: Array<M3Cell | null> = Array.from({ length: SIZE * SIZE }, () => makeCell());

  const stepX = 33.5;
  const stepY = 19.6;
  const ox = W * 0.49;
  const oy = 112;

  const tileCenter = (r: number, c: number) => ({
    x: ox + (c - r) * stepX,
    y: oy + (c + r) * stepY,
  });

  const hitTestTile = (cx: number, cy: number): number | null => {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const p = tileCenter(r, c);
        const nx = (cx - p.x) / (stepX * 0.96);
        const ny = (cy - p.y) / (stepY * 1.12);
        const manhattan = Math.abs(nx) + Math.abs(ny);
        if (manhattan <= 1.24 && manhattan < bestDist) {
          bestDist = manhattan;
          bestIdx = r * SIZE + c;
        }
      }
    }
    return bestIdx >= 0 ? bestIdx : null;
  };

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

  while (findMatchGroups().length > 0) {
    for (const g of findMatchGroups()) {
      for (const i of g) grid[i] = makeCell();
    }
  }

  let lastHudKey = "";
  const syncDomHud = () => {
    const unlockedCount = DISHES.filter((d) => score >= d.at).length;
    const key = `${score}|${bestCascade}|${moves}|${unlockedCount}`;
    if (key === lastHudKey) return;
    lastHudKey = key;
    hud.innerHTML = `
      <div class="hud-chip"><b>${score}</b><span>очков</span></div>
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
            cell.dropOffsetY = (writeR - r) * 34;
            grid[writeR * SIZE + c] = cell;
            grid[r * SIZE + c] = null;
          }
          writeR--;
        }
      }
      for (let r = writeR; r >= 0; r--) {
        const fresh = makeCell();
        fresh.dropOffsetY = (writeR + 1.6) * 34;
        grid[r * SIZE + c] = fresh;
      }
    }
    await sleep(230);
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
        camKick = 0.75;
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
        const r = Math.floor(idx / SIZE);
        const c = idx % SIZE;
        const pt = tileCenter(r, c);
        const t = TILES[grid[idx]?.type ?? 0];
        spawnIsoBurst(particles, rings, pt.x, pt.y - 6, t.color, cascade > 1 ? 12 : 8, 145, Math.random, true);
      }
      const firstIdx = [...toClear][Math.floor(toClear.size / 2)];
      const fp = tileCenter(Math.floor(firstIdx / SIZE), firstIdx % SIZE);
      if (cascade > 1 || upgrades.size > 0) {
        comboBubbleText = upgrades.size > 0 ? "5-КА БОНУС!" : `КАСКАД ×${cascade}!`;
        comboBubbleX = fp.x;
        comboBubbleY = fp.y - 36;
        comboBubbleTimer = 1.15;
      }
      spawnIsoFloat(
        floats,
        fp.x,
        fp.y - 18,
        cascade > 1 ? `×${cascade} +${pts}` : `+${pts}`,
        cascade >= 3 ? "#f59e0b" : cascade === 2 ? "#2d8625" : "#ffffff",
        cascade > 1 ? "#ffffff" : "#1d5c16",
        cascade > 1 ? 1.08 : 0.96,
        { minY: 42, maxX: W - 54 },
      );

      await sleep(225);
      if (destroyed) return;
      poppingSet = new Set();

      for (const i of toClear) grid[i] = null;
      for (const [idx, up] of upgrades.entries()) grid[idx] = makeCell(up.type, up.special);

      await dropGravity();
      cascade++;
    }
  };

  const trySwap = async (a: number, b: number) => {
    if (busy || destroyed) return;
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
        spawnIsoBurst(particles, rings, pt.x, pt.y - 6, "#f59e0b", 13, 175, Math.random, true);
      }
      const mp = tileCenter(Math.floor(b / SIZE), b % SIZE);
      comboBubbleText = "СУПЕР-ВЗРЫВ!";
      comboBubbleX = mp.x;
      comboBubbleY = mp.y - 38;
      comboBubbleTimer = 1.25;
      mascotTag = "Огонь!";
      mascotTagTone = "gold";
      mascotTagTimer = 1.2;
      spawnIsoFloat(floats, mp.x, mp.y - 22, `СУПЕР +${pts}!`, "#e30613", "#ffffff", 1.10, { minY: 42, maxX: W - 54 });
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
    const pt = canvasPos(e.clientX, e.clientY);
    const idx = hitTestTile(pt.x, pt.y);
    if (idx !== null) dragStart = { idx, x: pt.x, y: pt.y };
  };

  const onPtrUp = (e: PointerEvent) => {
    if (busy || destroyed || !dragStart) return;
    const pt = canvasPos(e.clientX, e.clientY);
    const dx = pt.x - dragStart.x;
    const dy = pt.y - dragStart.y;
    const startIdx = dragStart.idx;
    dragStart = null;
    if (Math.hypot(dx, dy) > 16) {
      const dIsoC = dx / stepX + dy / stepY;
      const dIsoR = dy / stepY - dx / stepX;
      const r = Math.floor(startIdx / SIZE);
      const c = startIdx % SIZE;
      let nr = r;
      let nc = c;
      if (Math.abs(dIsoC) > Math.abs(dIsoR)) nc += dIsoC > 0 ? 1 : -1;
      else nr += dIsoR > 0 ? 1 : -1;
      if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        selected = null;
        trySwap(startIdx, nr * SIZE + nc);
      }
      return;
    }
    handleClick(startIdx);
  };

  canvas.addEventListener("pointerdown", onPtrDown);
  canvas.addEventListener("pointerup", onPtrUp);

  let raf = 0;
  let last = performance.now();

  const renderFrame = (now: number) => {
    if (destroyed) return;
    const rawDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += rawDt;
    if (hitStop > 0) hitStop = Math.max(0, hitStop - rawDt);
    const animDt = hitStop > 0 ? rawDt * 0.15 : rawDt;

    if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - rawDt);
    if (hurtTimer > 0) hurtTimer = Math.max(0, hurtTimer - rawDt);
    if (shake > 0) shake = Math.max(0, shake - rawDt * 28);
    if (flashGold > 0) flashGold = Math.max(0, flashGold - rawDt * 2.2);
    if (camKick > 0) camKick = Math.max(0, camKick - rawDt * 4.5);
    if (comboBubbleTimer > 0) comboBubbleTimer = Math.max(0, comboBubbleTimer - rawDt);
    if (mascotTagTimer > 0) mascotTagTimer = Math.max(0, mascotTagTimer - rawDt);
    if (swapAnim) swapAnim.t = Math.min(swapAnim.dur, swapAnim.t + animDt);

    for (const cell of grid) {
      if (cell && cell.dropOffsetY > 0) {
        cell.dropOffsetY = Math.max(0, cell.dropOffsetY - 235 * animDt);
      }
    }

    ctx.save();
    if (camKick > 0.001) {
      const z = 1 + camKick * 0.022;
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(z, z);
      ctx.translate(-W * 0.5, -H * 0.5);
    }
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawCachedBackdrop(ctx, "match3Card", W, H, 0.48, 0.50, "#faf1e4");
    drawWindowSunbeams(ctx, W, H, elapsed, 0.74);

    if (flashGold > 0) {
      const fg = ctx.createRadialGradient(W * 0.5, H * 0.48, 20, W * 0.5, H * 0.48, W * 0.65);
      fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.25).toFixed(3)})`);
      fg.addColorStop(1, "rgba(255, 224, 102, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }

    // Large isometric wooden pedestal tray under the 6x6 ceramic grid
    const boardMid = tileCenter(2.5, 2.5);
    drawIsoShadow(ctx, boardMid.x, boardMid.y + 18, stepX * 6.5, stepY * 6.4, 0.25, "56, 38, 18");
    drawIsoPlinthTile(ctx, boardMid.x, boardMid.y + 8, stepX * 6.4, stepY * 6.4, 15, "#e8d2ad", "#c9a573", "#ad8550", "#fff5e1");
    drawIsoPlinthTile(ctx, boardMid.x, boardMid.y + 5, stepX * 6.1, stepY * 6.1, 4, "#f7f3e6", "#dfd6c0", "#cfc3aa");

    // Draw 6x6 tiles in strict isometric painter's order (r + c)
    for (let sum = 0; sum <= (SIZE - 1) * 2; sum++) {
      for (let r = 0; r < SIZE; r++) {
        const c = sum - r;
        if (c < 0 || c >= SIZE) continue;
        const idx = r * SIZE + c;
        const cell = grid[idx];
        if (!cell) continue;

        const p = tileCenter(r, c);
        let dx = 0;
        let dy = -cell.dropOffsetY;
        if (swapAnim && (swapAnim.a === idx || swapAnim.b === idx)) {
          const otherIdx = swapAnim.a === idx ? swapAnim.b : swapAnim.a;
          const other = tileCenter(Math.floor(otherIdx / SIZE), otherIdx % SIZE);
          const u = swapAnim.t / swapAnim.dur;
          const ease = u * u * (3 - 2 * u);
          const arc = Math.sin(u * Math.PI) * 11;
          dx += (other.x - p.x) * (swapAnim.revert ? Math.sin(u * Math.PI) * 0.45 : ease);
          dy += (other.y - p.y) * (swapAnim.revert ? Math.sin(u * Math.PI) * 0.45 : ease) - arc;
        }

        const isSel = selected === idx;
        const isPop = poppingSet.has(idx);
        const lift = isSel ? 6 + Math.sin(elapsed * 8) * 1.5 : 0;

        // Motion trail streak for falling tiles
        if (cell.dropOffsetY > 4) {
          ctx.save();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
          ctx.lineWidth = 2.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x + dx - 10, p.y + dy - 16);
          ctx.lineTo(p.x + dx - 10, p.y + dy - 32);
          ctx.moveTo(p.x + dx + 10, p.y + dy - 14);
          ctx.lineTo(p.x + dx + 10, p.y + dy - 28);
          ctx.stroke();
          ctx.restore();
        }

        drawIsoShadow(ctx, p.x + dx, p.y + dy + stepY * 0.85 + 3, stepX * 0.72, stepY * 0.55, isSel ? 0.25 : 0.14);
        drawIsoPlinthTile(
          ctx,
          p.x + dx,
          p.y + dy - lift,
          stepX * 0.86,
          stepY * 0.86,
          6,
          isPop ? "#fef08a" : isSel ? "#fffbeb" : "#ffffff",
          isSel ? "#fde68a" : "#dbe7d6",
          isSel ? "#f59e0b" : "#bfd2b8",
          isSel ? "#2d8625" : "rgba(255,255,255,0.92)",
        );

        const spriteKey =
          cell.special === "row"
            ? "badge5ka"
            : cell.special === "bomb"
              ? "specialGold"
              : TILES[cell.type].sprite;
        const itemScale = isPop ? 1.20 : isSel ? 1.10 : 1.0;
        drawIsoItem(ctx, spriteKey, p.x + dx, p.y + dy - lift - stepY * 0.36, stepX * 1.42 * itemScale, {
          alpha: isPop ? 0.55 : 1,
          outline: cell.special ? "gold" : "soft",
        });
      }
    }

    // Grounded Plush Mascot standing solidly on the bottom-right tiled floor beside the oak board
    const unlockedCount = DISHES.filter((d) => score >= d.at).length;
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
          ? Math.abs(Math.sin(elapsed * 13)) * 10
          : Math.sin(elapsed * 2.5) * 2;
    drawIntegratedMascot(ctx, gender, mPose, W * 0.87, H * 0.80, 108, {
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
    canvas.removeEventListener("pointerup", onPtrUp);
  };
}

function spriteCssPos(key: IsoItemKey): string {
  return FOOD_ATLAS_CSS_POS[key] || "0% 0%";
}

/* ==================== 2. LIVE DETERMINISTIC CARD PREVIEW FOR «ПРАЗДНИК НА СТОЛ» ==================== */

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
      let comboBubbleX = 0;
      let comboBubbleY = 0;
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

      const isoCenter = (r: number, c: number) => {
        const rx = Math.min(28, width * 0.082);
        const ry = rx * 0.56;
        const ox = width * 0.42;
        const oy = height * 0.35;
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
            const p = isoCenter(0, c);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#ff8c1a", 10, 110, rng, true);
          }
          const mid = isoCenter(0, 1);
          spawnIsoFloat(floats, mid.x, mid.y - 16, "+64", "#ffffff", "#d97706", 0.85, { minY: 34, maxY: height - 42 });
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
            const p = isoCenter(r, 3);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#e30613", 12, 125, rng, true);
          }
          const mid = isoCenter(1, 3);
          comboBubbleText = "КАСКАД ×2!";
          comboBubbleX = mid.x - 10;
          comboBubbleY = mid.y - 28;
          comboBubbleTimer = 1.05;
          spawnIsoFloat(floats, mid.x - 10, mid.y - 18, "×2 КОМБО +140", "#2d8625", "#ffffff", 0.86, { minY: 34, maxY: height - 42 });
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
            const p = isoCenter(r, c);
            spawnIsoBurst(particles, rings, p.x, p.y - 6, "#3fa535", 14, 135, rng, true);
          }
          const mid = isoCenter(2, 2);
          comboBubbleText = "КАСКАД ×3!";
          comboBubbleX = mid.x;
          comboBubbleY = mid.y - 30;
          comboBubbleTimer = 1.4;
          spawnIsoFloat(floats, mid.x, mid.y - 16, "СТОЛ НАКРЫТ! ×3", "#f59e0b", "#ffffff", 0.86, { minY: 34, maxY: height - 42 });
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
          const fg = ctx.createRadialGradient(width * 0.45, height * 0.5, 12, width * 0.45, height * 0.5, width * 0.6);
          fg.addColorStop(0, `rgba(255, 224, 102, ${(flashGold * 0.24).toFixed(3)})`);
          fg.addColorStop(1, "rgba(255, 224, 102, 0)");
          ctx.fillStyle = fg;
          ctx.fillRect(0, 0, width, height);
        }

        const pose: MascotPose = cascade >= 3 && cheerTimer <= 0 ? "heart" : cheerTimer > 0 ? "cheer" : "idle";
        const hop = cheerTimer > 0 ? Math.abs(Math.sin(simTime * 13)) * 8 : Math.sin(simTime * 2.4) * 1.8;
        drawIntegratedMascot(ctx, mountCtx.getGender(), pose, width * 0.84, height * 0.56, Math.min(82, height * 0.45), {
          hop,
          sparkle: cheerTimer > 0 ? 0.85 : cascade >= 3 ? 0.9 : 0,
          timeSec: simTime,
          reactionText: cascade >= 3 ? "×3!" : cascade === 2 && cheerTimer > 0 ? "Каскад!" : undefined,
          reactionTone: cascade >= 3 ? "gold" : "green",
          canvasWidth: width,
          onReady,
        });

        const swap1T = simTime >= 0.68 && simTime < 1.10 ? (simTime - 0.68) / 0.42 : -1;
        const swap2T = simTime >= 2.02 && simTime < 2.45 ? (simTime - 2.02) / 0.43 : -1;
        const popPulse1 = simTime >= 1.10 && simTime < 1.50 ? 1 - (simTime - 1.10) / 0.4 : 0;
        const popPulse2 = simTime >= 2.45 && simTime < 2.85 ? 1 - (simTime - 2.45) / 0.4 : 0;

        for (let sum = 0; sum <= 6; sum++) {
          for (let r = 0; r < 4; r++) {
            const c = sum - r;
            if (c < 0 || c >= 4) continue;
            const idx = r * 4 + c;
            const p = isoCenter(r, c);
            let dx = 0;
            let dy = 0;
            let highlight = false;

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
              highlight ? "#3fa535" : "rgba(255,255,255,0.88)",
            );

            const key = grid[idx] || M3_ITEMS[idx % M3_ITEMS.length];
            const itemSz = p.rx * 1.42;
            drawIsoItem(ctx, key, p.x + dx, p.y + dy - lift - p.ry * 0.36, itemSz, {
              outline: key === "specialGold" || key === "badge5ka" ? "gold" : "soft",
              onReady,
            });
          }
        }

        if (comboBubbleTimer > 0 && comboBubbleText) {
          const isGold = comboBubbleText.includes("×3");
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
