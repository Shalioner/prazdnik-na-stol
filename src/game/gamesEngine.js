/* X5 · Выручаем — X5 Studio 60 FPS Isometric Diorama Mini-Games Engine
   Uses Cycles-rendered isometric 3D WebP sprites & dioramas, Web Audio SFX, and tactile studio physics */
import { X5Sprites } from "./sprites";
import { isSoundOn, setSoundOn, SOUND_CHANGE_EVENT } from "../core/sound";
import { startIsoBasketGame } from "./isoBasketDiorama";
import { startIsoFlappyGame } from "./isoFlappyDiorama";
import { renderCertInteractiveTable } from "./isoTabletopPreviews";

const ISO_SPRITE_POS = {
  mandarin: "0% 0%",
  milk: "33.333% 0%",
  chicken: "66.666% 0%",
  cheese: "100% 0%",
  tea: "0% 50%",
  cake: "33.333% 50%",
  gift: "66.666% 50%",
  apple: "100% 50%",
  salad: "0% 100%",
  bad: "33.333% 100%",
  magnet: "66.666% 100%",
  chizhik: "100% 100%",
};

function renderIsoArt(key) {
  if (key === "basketIcon") {
    return `<span class="iso-basket-sprite" aria-hidden="true"></span>`;
  }
  const pos = ISO_SPRITE_POS[key];
  if (pos) {
    return `<span class="iso-sprite" style="background-position:${pos}" aria-hidden="true"></span>`;
  }
  return X5Sprites.svg(key);
}

  /* ==================== PROCEDURAL WEB AUDIO SFX ==================== */
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = !isSoundOn();
      if (typeof window !== "undefined") {
        window.addEventListener(SOUND_CHANGE_EVENT, (ev) => {
          const enabled = ev?.detail?.enabled;
          this.muted = typeof enabled === "boolean" ? !enabled : !isSoundOn();
          if (this.muted && this.ctx && this.ctx.state === "running") {
            this.ctx.suspend().catch(() => {});
          }
        });
      }
    }
    ensure() {
      this.muted = !isSoundOn();
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    setMuted(v) {
      this.muted = Boolean(v);
      setSoundOn(!this.muted);
    }
    tone(freq, dur = 0.09, type = "sine", vol = 0.11, slideTo = null, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    click() { this.tone(540, 0.045, "triangle", 0.08, 660); }
    flap() { this.tone(310, 0.085, "sine", 0.1, 560); }
    pickup(combo = 1) {
      const base = 520 * Math.pow(1.06, Math.min(combo, 10));
      this.tone(base, 0.08, "sine", 0.11, base * 1.25);
      this.tone(base * 1.5, 0.1, "triangle", 0.06, base * 1.6, 0.03);
    }
    powerup() {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.1, "triangle", 0.1, null, i * 0.045));
    }
    scan() {
      this.tone(1180, 0.05, "square", 0.045);
      this.tone(1480, 0.05, "square", 0.035, null, 0.05);
    }
    bad() { this.tone(210, 0.16, "sawtooth", 0.085, 92); }
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.17, "triangle", 0.11, null, i * 0.065)); }
    over() { [392, 349, 311, 246].forEach((f, i) => this.tone(f, 0.15, "sine", 0.1, null, i * 0.085)); }
  }

  const sfx = new SoundFX();

  /* ==================== 1. КОРЗИНА ДОБРОТЫ (ISOMETRIC DIORAMA CATCHER) ==================== */
  function startBasketGame(root, ctxInfo) {
    return startIsoBasketGame(root, ctxInfo, sfx);
  }

  /* ==================== 2. ПРАЗДНИК НА СТОЛ (X5 MATCH-3 SQUIRCLE STYLE) ==================== */
  function startMatch3Game(root, ctxInfo) {
    const SIZE = 6;
    const TILES = [
      { sprite: "mandarin", glow: "rgba(255, 140, 26, 0.24)" },
      { sprite: "milk", glow: "rgba(2, 132, 199, 0.22)" },
      { sprite: "salad", glow: "rgba(95, 175, 45, 0.24)" },
      { sprite: "chicken", glow: "rgba(217, 119, 36, 0.24)" },
      { sprite: "cake", glow: "rgba(227, 6, 19, 0.20)" },
      { sprite: "gift", glow: "rgba(201, 24, 74, 0.22)" },
    ];
    const DISHES = [
      { at: 60, sprite: "tea", label: "Чай" },
      { at: 150, sprite: "mandarin", label: "Мандарины" },
      { at: 260, sprite: "salad", label: "Оливье" },
      { at: 380, sprite: "chicken", label: "Горячее" },
      { at: 520, sprite: "gift", label: "Полный стол" },
    ];

    let moves = 18, score = 0, selected = null, busy = false, bestCascade = 1;
    let dragStart = null;
    const makeCell = (type = Math.floor(Math.random() * TILES.length), special = null, fresh = false) => ({ type, special, fresh });
    const grid = Array.from({ length: SIZE * SIZE }, () => makeCell());

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const progress = document.createElement("div");
    progress.className = "table-progress-x5";
    const boardWrap = document.createElement("div");
    boardWrap.className = "m3-board-x5";
    const board = document.createElement("div");
    board.className = "m3-grid";
    boardWrap.appendChild(board);
    const hint = document.createElement("div");
    hint.className = "studio-hint";
    hint.textContent = "Свайпай соседние · 4 в ряд = логотип «Пятёрочка» (сносит ряд) · 5 в ряд = «Перекрёсток» (салют 3×3 + цвет)";
    root.append(hud, progress, boardWrap, hint);

    const findMatchGroups = () => {
      const groups = [];
      for (let r = 0; r < SIZE; r++) {
        let c = 0;
        while (c < SIZE) {
          const cell = grid[r * SIZE + c];
          const t = cell.type;
          if (cell.special) { c++; continue; }
          let end = c + 1;
          while (end < SIZE && !grid[r * SIZE + end].special && grid[r * SIZE + end].type === t) end++;
          if (end - c >= 3) groups.push(Array.from({ length: end - c }, (_, k) => r * SIZE + c + k));
          c = end;
        }
      }
      for (let c = 0; c < SIZE; c++) {
        let r = 0;
        while (r < SIZE) {
          const cell = grid[r * SIZE + c];
          const t = cell.type;
          if (cell.special) { r++; continue; }
          let end = r + 1;
          while (end < SIZE && !grid[end * SIZE + c].special && grid[end * SIZE + c].type === t) end++;
          if (end - r >= 3) groups.push(Array.from({ length: end - r }, (_, k) => (r + k) * SIZE + c));
          r = end;
        }
      }
      return groups;
    };

    while (findMatchGroups().length > 0) {
      for (const g of findMatchGroups()) for (const i of g) grid[i] = makeCell();
    }

    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
    let destroyed = false;

    const render = (popping = new Set()) => {
      hud.innerHTML = `
        <div class="hud-chip"><b>${score}</b><span>очков</span></div>
        <div class="hud-chip"><b>×${bestCascade}</b><span>каскад</span></div>
        <div class="hud-chip hot"><b>${moves}</b><span>ходов</span></div>
      `;
      progress.innerHTML = DISHES.map((d) => `
        <div class="table-dish-x5 ${score >= d.at ? "unlocked" : ""}">
          <div class="dish-svg">${renderIsoArt(d.sprite)}</div>
          <span>${d.label}</span>
        </div>
      `).join("");

      board.innerHTML = "";
      grid.forEach((cell, idx) => {
        const t = TILES[cell.type] || TILES[0];
        const spriteKey = cell.special === "row" ? "special5ka" : cell.special === "bomb" ? "specialPerek" : t.sprite;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = [
          "m3-squircle",
          selected === idx ? "selected" : "",
          popping.has(idx) ? "popping" : "",
          cell.fresh ? "falling" : "",
          cell.special ? "special-" + cell.special : "",
        ].filter(Boolean).join(" ");
        btn.style.setProperty("--tile-glow", cell.special === "row" ? "rgba(227,6,19,0.34)" : cell.special === "bomb" ? "rgba(95,175,45,0.38)" : t.glow);
        btn.innerHTML = `
          <div class="tile-art">${renderIsoArt(spriteKey)}</div>
          ${cell.special === "row" ? '<span class="sp-pill row">5-КА</span>' : cell.special === "bomb" ? '<span class="sp-pill bomb">СУПЕР</span>' : ""}
        `;

        btn.onpointerdown = (e) => { if (!busy) dragStart = { idx, x: e.clientX, y: e.clientY }; };
        btn.onpointerup = (e) => {
          if (busy || !dragStart) return;
          const dx = e.clientX - dragStart.x;
          const dy = e.clientY - dragStart.y;
          const startIdx = dragStart.idx;
          dragStart = null;
          if (Math.hypot(dx, dy) > 20) {
            const r = Math.floor(startIdx / SIZE), c = startIdx % SIZE;
            let nr = r, nc = c;
            if (Math.abs(dx) > Math.abs(dy)) nc += dx > 0 ? 1 : -1;
            else nr += dy > 0 ? 1 : -1;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) trySwap(startIdx, nr * SIZE + nc);
            return;
          }
          handleClick(idx);
        };
        board.appendChild(btn);
      });
    };

    const handleClick = (idx) => {
      if (busy) return;
      sfx.click();
      if (selected === null) { selected = idx; render(); return; }
      if (selected === idx) { selected = null; render(); return; }
      const r1 = Math.floor(selected / SIZE), c1 = selected % SIZE;
      const r2 = Math.floor(idx / SIZE), c2 = idx % SIZE;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1) {
        const a = selected;
        selected = null;
        trySwap(a, idx);
      } else {
        selected = idx;
        render();
      }
    };

    const expandSpecialInto = (idx, swappedWithType, toClear) => {
      const sp = grid[idx]?.special;
      if (!sp) return;
      toClear.add(idx);
      if (sp === "row") {
        const r = Math.floor(idx / SIZE);
        for (let c = 0; c < SIZE; c++) toClear.add(r * SIZE + c);
      } else if (sp === "bomb") {
        const r = Math.floor(idx / SIZE), c = idx % SIZE;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) toClear.add(nr * SIZE + nc);
          }
        }
        if (typeof swappedWithType === "number") {
          for (let k = 0; k < grid.length; k++) {
            if (grid[k] && !grid[k].special && grid[k].type === swappedWithType) toClear.add(k);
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
            cell.fresh = writeR !== r;
            grid[writeR * SIZE + c] = cell;
            if (writeR !== r) grid[r * SIZE + c] = null;
            writeR--;
          }
        }
        for (let r = writeR; r >= 0; r--) {
          grid[r * SIZE + c] = makeCell(Math.floor(Math.random() * TILES.length), null, true);
        }
      }
      render();
      await sleep(200);
      for (const c of grid) if (c) c.fresh = false;
    };

    const trySwap = async (a, b) => {
      busy = true;
      [grid[a], grid[b]] = [grid[b], grid[a]];
      render();
      await sleep(105);
      if (destroyed) return;

      // Direct activation if either swapped tile is a special (Pyaterochka / Perekrestok)!
      const spA = grid[a]?.special;
      const spB = grid[b]?.special;
      if (spA || spB) {
        moves -= 1;
        const toClear = new Set();
        if (spA) expandSpecialInto(a, grid[b]?.type, toClear);
        if (spB) expandSpecialInto(b, grid[a]?.type, toClear);
        // Chain-detonate any specials caught in the blast
        for (const i of [...toClear]) {
          if (grid[i]?.special && i !== a && i !== b) expandSpecialInto(i, null, toClear);
        }
        score += toClear.size * 22;
        sfx.powerup();
        render(toClear);
        await sleep(240);
        if (destroyed) return;
        for (const i of toClear) grid[i] = null;
        await dropGravity();
        if (destroyed) return;
        await resolveCascade(b);
      } else if (findMatchGroups().length === 0) {
        sfx.bad();
        [grid[a], grid[b]] = [grid[b], grid[a]];
        render();
        busy = false;
        return;
      } else {
        moves -= 1;
        await resolveCascade(b);
      }

      if (destroyed) return;
      busy = false;
      render();

      if (moves <= 0) {
        const dishesCount = DISHES.filter((d) => score >= d.at).length;
        const won = score >= 280;
        won ? sfx.win() : sfx.over();
        ctxInfo.onFinish("match3", score, won, {
          summary: `Накрыто ${dishesCount} из ${DISHES.length} блюд на праздничный стол!`,
        });
      }
    };

    const resolveCascade = async (pivotIdx) => {
      let cascade = 1;
      while (!destroyed) {
        const groups = findMatchGroups();
        if (groups.length === 0) break;
        bestCascade = Math.max(bestCascade, cascade);

        // Merge overlapping same-type groups (detects L/T 5-tile combos too!)
        const merged = [];
        for (const g of groups) {
          const gSet = new Set(g);
          const gType = grid[g[0]].type;
          const overlap = merged.find((m) => m.type === gType && [...gSet].some((x) => m.set.has(x)));
          if (overlap) {
            for (const x of gSet) overlap.set.add(x);
          } else {
            merged.push({ type: gType, set: gSet });
          }
        }

        const toClear = new Set();
        const upgrades = new Map();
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

        score += toClear.size * 16 * cascade;
        if (upgrades.size > 0) sfx.powerup();
        else sfx.pickup(cascade + 1);
        render(toClear);
        await sleep(220);
        if (destroyed) return;

        for (const i of toClear) grid[i] = null;
        for (const [idx, up] of upgrades.entries()) grid[idx] = makeCell(up.type, up.special, false);

        await dropGravity();
        cascade++;
      }
    };

    render();
    return () => { destroyed = true; };
  }

  /* ==================== 3. СТОЛ ПО СЕРТИФИКАТУ (РОССТАТ · GLOSSY STUDIO) ==================== */
  function startCertificateGame(root, ctxInfo) {
    const regionsData = ctxInfo.regionsData;
    const products = (regionsData && regionsData.products && regionsData.products.length)
      ? regionsData.products
      : [
          { id: "chicken", name: "Курица охлаждённая", unit: "1.6 кг", basePrice: 365, tags: ["hot", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "potato", name: "Картофель", unit: "2 кг", basePrice: 108, tags: ["base", "salad", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "mandarin", name: "Мандарины", unit: "1.5 кг", basePrice: 280, tags: ["fruit", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "tea", name: "Чай листовой", unit: "100 г", basePrice: 185, tags: ["drink", "elderly_ok", "no_sugar_ok"], requiresOven: false },
        ];
    const regions = (regionsData && regionsData.regions && regionsData.regions.length)
      ? regionsData.regions
      : [{ id: "mow", name: "Москва", priceIndex: 1.18, chains: ["5ka", "perekrestok", "chizhik"] }];

    const scenarios = [
      { title: "Пожилому человеку", rule: "elderly_ok", ruleLabel: "Мягкие и щадящие продукты", budget: 2200 },
      { title: "Семье без духовки", rule: "no_oven", ruleLabel: "Только плита или готовое", budget: 2600 },
      { title: "Праздник без сахара", rule: "no_sugar_ok", ruleLabel: "Без лишнего сахара", budget: 2300 },
    ];
    const scenario = scenarios[Math.floor(Math.random() * scenarios.length)];
    let region = regions[Math.floor(Math.random() * regions.length)];
    let useCard = true;
    let activeCat = "all";
    let pickedIds = new Set();
    let timeLeft = 50;
    let timer = null;

    const priceOf = (p) => Math.round(p.basePrice * (region.priceIndex || 1) * (useCard ? 0.95 : 1));
    const isAllowed = (p) => {
      if (scenario.rule === "no_oven") return !p.requiresOven;
      return Array.isArray(p.tags) ? p.tags.includes(scenario.rule) : true;
    };
    const catOf = (p) => {
      const tags = p.tags || [];
      if (tags.includes("hot") || tags.includes("protein")) return "hot";
      if (tags.includes("base") || tags.includes("salad")) return "base";
      return "treat";
    };

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const tableVisual = document.createElement("div");
    tableVisual.className = "cert-table-visual";
    const mission = document.createElement("div");
    mission.className = "cert-mission";
    const catBar = document.createElement("div");
    catBar.className = "cert-cats";
    const gridEl = document.createElement("div");
    gridEl.className = "cert-products";
    const footer = document.createElement("div");
    footer.className = "cert-footer";
    root.append(hud, tableVisual, mission, catBar, gridEl, footer);

    const evaluateAndFinish = () => {
      clearInterval(timer);
      const picked = products.filter((p) => pickedIds.has(p.id));
      const total = picked.reduce((s, p) => s + priceOf(p), 0);
      const overBudget = total > scenario.budget;
      const hasHot = picked.some((p) => catOf(p) === "hot");
      const hasBase = picked.some((p) => catOf(p) === "base");
      const hasTreat = picked.some((p) => catOf(p) === "treat");
      const invalidCount = picked.filter((p) => !isAllowed(p)).length;

      const ratio = Math.min(1, total / scenario.budget);
      let score = Math.round(ratio * 240) + (hasHot ? 65 : 0) + (hasBase ? 65 : 0) + (hasTreat ? 65 : 0) + Math.min(45, timeLeft);
      if (overBudget) score = Math.max(25, Math.round(score * 0.35));
      score = Math.max(20, score - invalidCount * 50);
      const won = !overBudget && hasHot && hasBase && hasTreat && invalidCount === 0 && ratio >= 0.55;
      won ? sfx.win() : sfx.over();

      ctxInfo.onFinish("certificate", score, won, {
        chizhikBoost: (region.chains || []).includes("chizhik"),
        summary: `${region.name} (×${(region.priceIndex || 1).toFixed(2)}): собрано ${picked.length} товаров на ${total} ₽ из ${scenario.budget} ₽.`,
      });
    };

    const render = () => {
      const picked = products.filter((p) => pickedIds.has(p.id));
      const total = picked.reduce((s, p) => s + priceOf(p), 0);
      const pct = Math.min(100, Math.round((total / scenario.budget) * 100));
      const hasHot = picked.some((p) => catOf(p) === "hot");
      const hasBase = picked.some((p) => catOf(p) === "base");
      const hasTreat = picked.some((p) => catOf(p) === "treat");
      const idxDelta = Math.round(((region.priceIndex || 1) - 1) * 100);
      const idxStr = idxDelta >= 0 ? `+${idxDelta}%` : `${idxDelta}%`;

      hud.innerHTML = `
        <div class="hud-chip"><b>${region.name}</b><span>Росстат ${idxStr}</span></div>
        <div class="hud-chip ${total > scenario.budget ? "danger" : "hot"}"><b>${total} ₽</b><span>/ ${scenario.budget} ₽</span></div>
        <div class="hud-chip"><b id="cert-timer-val">${timeLeft}с</b></div>
      `;

      let certCanvas = tableVisual.querySelector("canvas.cert-iso-canvas");
      if (!certCanvas) {
        tableVisual.innerHTML = "";
        certCanvas = document.createElement("canvas");
        certCanvas.className = "cert-iso-canvas";
        tableVisual.appendChild(certCanvas);
      }
      renderCertInteractiveTable(
        certCanvas,
        picked.map((p) => X5Sprites.productSpriteKey(p)),
        ctxInfo.gender || "male",
        hasHot && hasBase && hasTreat && total <= scenario.budget,
      );

      mission.innerHTML = `
        <div class="cert-controls">
          <div><b>${scenario.title}:</b> <span style="color:var(--x5-secondary)">${scenario.ruleLabel}</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="cert-toggle ${useCard ? "on" : ""}" id="cert-card-btn">${useCard ? "Карта Выручаем −5%" : "Включить −5%"}</button>
            <button type="button" class="cert-toggle" id="cert-reg-btn">Другой регион</button>
          </div>
        </div>
        <div class="cert-bar-wrap"><div class="cert-bar ${total > scenario.budget ? "over" : ""}" style="width:${pct}%"></div></div>
        <div class="cert-checklist">
          <span class="cert-chip ${hasHot ? "ok" : ""}">${hasHot ? "✓" : "•"} Горячее</span>
          <span class="cert-chip ${hasBase ? "ok" : ""}">${hasBase ? "✓" : "•"} Гарнир / салат</span>
          <span class="cert-chip ${hasTreat ? "ok" : ""}">${hasTreat ? "✓" : "•"} Фрукты / чай</span>
          <span class="cert-chip ${total <= scenario.budget ? "ok" : ""}">${total <= scenario.budget ? `Остаток ${scenario.budget - total} ₽` : `Перерасход +${total - scenario.budget} ₽`}</span>
        </div>
      `;
      document.getElementById("cert-card-btn").onclick = () => { sfx.click(); useCard = !useCard; render(); };
      document.getElementById("cert-reg-btn").onclick = () => { sfx.click(); region = regions[Math.floor(Math.random() * regions.length)]; render(); };

      const cats = [
        { id: "all", label: "Все товары" },
        { id: "hot", label: "Горячее" },
        { id: "base", label: "Гарнир и салат" },
        { id: "treat", label: "Фрукты и чай" },
      ];
      catBar.innerHTML = cats.map((c) => `
        <button type="button" class="cert-cat-btn ${activeCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>
      `).join("");
      catBar.querySelectorAll("[data-cat]").forEach((b) => {
        b.onclick = () => { sfx.click(); activeCat = b.getAttribute("data-cat"); render(); };
      });

      const list = activeCat === "all" ? products : products.filter((p) => catOf(p) === activeCat);
      gridEl.innerHTML = list.map((p) => {
        const pickedNow = pickedIds.has(p.id);
        const allowed = isAllowed(p);
        const spKey = X5Sprites.productSpriteKey(p);
        return `
          <button type="button" class="cert-prod-x5 ${pickedNow ? "picked" : ""} ${!allowed ? "forbidden" : ""}" data-pid="${p.id}">
            <div class="cert-prod-top">
              <div class="cert-prod-art">${renderIsoArt(spKey)}</div>
              <span class="cert-price-tag">${priceOf(p)} ₽</span>
            </div>
            <div class="cert-prod-name">${p.name}</div>
            <div class="cert-prod-meta">${p.unit}${!allowed ? " · не по условию" : ""}</div>
          </button>
        `;
      }).join("");

      gridEl.querySelectorAll("[data-pid]").forEach((btn) => {
        btn.onclick = () => {
          const pid = btn.getAttribute("data-pid");
          if (pickedIds.has(pid)) { pickedIds.delete(pid); sfx.click(); }
          else { pickedIds.add(pid); sfx.scan(); }
          render();
        };
      });

      footer.innerHTML = `
        <span style="font-size:12.5px;color:var(--x5-secondary);">В корзине: <b>${picked.length}</b> · Реальные цены Росстата (85 регионов)</span>
        <button type="button" class="game-play-btn" id="cert-submit" ${picked.length === 0 ? "disabled" : ""}>Пробить Чек добра</button>
      `;
      document.getElementById("cert-submit").onclick = evaluateAndFinish;
    };

    render();
    timer = setInterval(() => {
      timeLeft -= 1;
      if (timeLeft <= 0) evaluateAndFinish();
      else {
        const el = document.getElementById("cert-timer-val");
        if (el) el.textContent = `${timeLeft}с`;
      }
    }, 1000);

    return () => clearInterval(timer);
  }

  /* ==================== 4. ПАРЫ ДОБРА X5 (X5 MEMORIES AQUA STYLE) ==================== */
  function startMemoriesGame(root, ctxInfo) {
    const PAIRS = [
      { sprite: "badge5ka", label: "Пятёрочка" },
      { sprite: "badgePerek", label: "Перекрёсток" },
      { sprite: "chizhik", label: "Чижик ×1.1" },
      { sprite: "badgeFund", label: "Выручаем" },
      { sprite: "gift", label: "Праздник" },
      { sprite: "basketIcon", label: "Корзина" },
      { sprite: "mandarin", label: "Мандарины" },
      { sprite: "milk", label: "Свежесть" },
    ];
    const deck = [...PAIRS, ...PAIRS].sort(() => Math.random() - 0.5);
    const revealed = new Array(deck.length).fill(true);
    const matched = new Array(deck.length).fill(false);
    let lives = 7, found = 0, score = 0, combo = 1, locked = true, open = [];

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const previewBar = document.createElement("div");
    previewBar.className = "mem-preview-bar";
    previewBar.innerHTML = `<div class="mem-preview-fill"></div>`;
    const grid = document.createElement("div");
    grid.className = "mem-grid-x5";
    root.append(hud, previewBar, grid);

    let previewT = null, flipT = null;

    const cardsDom = deck.map((card, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mem-tile-3d is-flipped";
      btn.innerHTML = `
        <div class="mem-tile-inner">
          <div class="mem-face-x5 mem-back-x5">
            <div class="mem-back-mark">X5</div>
          </div>
          <div class="mem-face-x5 mem-front-x5">
            <div class="mem-art">${renderIsoArt(card.sprite)}</div>
            <span class="mem-label-x5">${card.label}</span>
          </div>
        </div>
      `;
      btn.onclick = () => onPick(idx);
      grid.appendChild(btn);
      return btn;
    });

    const syncUI = (wrongPair = null) => {
      hud.innerHTML = `
        <div class="hud-chip"><b>${found}/${PAIRS.length}</b><span>пар</span></div>
        <div class="hud-chip"><b>${score}</b><span>очков</span></div>
        <div class="hud-chip ${combo > 1 ? "hot" : ""}"><b>×${combo}</b><span>комбо</span></div>
        <div class="hud-chip"><b>${lives}</b><span>жизней</span></div>
      `;
      cardsDom.forEach((btn, idx) => {
        const up = revealed[idx] || matched[idx];
        btn.classList.toggle("is-flipped", up);
        btn.classList.toggle("is-matched", matched[idx]);
        btn.classList.toggle("is-wrong", Boolean(wrongPair && wrongPair.includes(idx)));
      });
    };

    const onPick = (idx) => {
      if (locked || revealed[idx] || matched[idx]) return;
      sfx.click();
      revealed[idx] = true;
      open.push(idx);
      syncUI();
      if (open.length === 2) {
        locked = true;
        const [a, b] = open;
        if (deck[a].label === deck[b].label) {
          matched[a] = matched[b] = true;
          found += 1;
          score += 40 * combo;
          sfx.pickup(combo + 2);
          combo = Math.min(4, combo + 1);
          open = [];
          locked = false;
          syncUI();
          if (found === PAIRS.length) {
            sfx.win();
            setTimeout(() => {
              ctxInfo.onFinish("memories", score + lives * 25, true, {
                summary: `Все ${PAIRS.length} пар добра X5 найдены! Осталось жизней: ${lives}`,
              });
            }, 340);
          }
        } else {
          lives -= 1;
          combo = 1;
          sfx.bad();
          syncUI([a, b]);
          flipT = setTimeout(() => {
            revealed[a] = revealed[b] = false;
            open = [];
            locked = false;
            syncUI();
            if (lives <= 0) {
              sfx.over();
              ctxInfo.onFinish("memories", score, false, {
                summary: `Найдено ${found} из ${PAIRS.length} пар. Попробуй ещё раз!`,
              });
            }
          }, 650);
        }
      }
    };

    syncUI();
    requestAnimationFrame(() => {
      const fill = previewBar.querySelector(".mem-preview-fill");
      if (fill) fill.style.width = "0%";
    });
    previewT = setTimeout(() => {
      revealed.fill(false);
      locked = false;
      previewBar.style.display = "none";
      syncUI();
    }, 3000);

    return () => { clearTimeout(previewT); clearTimeout(flipT); };
  }

  /* ==================== 5. ПОЛЁТ ПЯТЁРИКА (ISOMETRIC MARKET AISLE ARCADE) ==================== */
  function startFlappyGame(root, ctxInfo) {
    return startIsoFlappyGame(root, ctxInfo, sfx);
  }

export const X5GamesEngine = {
    sfx,
    start(gameId, root, ctxInfo) {
      switch (gameId) {
        case "basket": return startBasketGame(root, ctxInfo);
        case "match3": return startMatch3Game(root, ctxInfo);
        case "certificate": return startCertificateGame(root, ctxInfo);
        case "memories": return startMemoriesGame(root, ctxInfo);
        case "flappy": return startFlappyGame(root, ctxInfo);
        default: return () => {};
      }
    },
  };
if (typeof window !== "undefined") {
  window.X5GamesEngine = X5GamesEngine;
}
