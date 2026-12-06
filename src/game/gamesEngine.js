/* X5 · Выручаем — X5 Studio 60 FPS Isometric Diorama Mini-Games Engine
   Uses Cycles-rendered isometric 3D WebP sprites & dioramas, Web Audio SFX, and tactile studio physics */
import { X5Sprites } from "./sprites";
import { isSoundOn, setSoundOn, SOUND_CHANGE_EVENT } from "../core/sound";
import { FOOD_ATLAS_CSS_POS } from "./isoAssets";
import { startIsoBasketGame } from "./isoBasketDiorama";
import { startIsoFlappyGame } from "./isoFlappyDiorama";
import { startIsoMatch3Game } from "./isoMatch3Diorama";
import { startIsoMemoriesGame } from "./isoMemoriesDiorama";
import { renderCertInteractiveTable } from "./isoTabletopPreviews";

function renderIsoArt(key) {
  if (key === "basketIcon") {
    return `<span class="iso-basket-sprite" aria-hidden="true"></span>`;
  }
  const pos = FOOD_ATLAS_CSS_POS[key];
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

/* ==================== 2. ПРАЗДНИК НА СТОЛ (ISOMETRIC 3D DIORAMA MATCH-3) ==================== */
function startMatch3Game(root, ctxInfo) {
  return startIsoMatch3Game(root, ctxInfo, sfx);
}

/* ==================== 3. СТОЛ ПО СЕРТИФИКАТУ (РОССТАТ · ISOMETRIC TABLETOP) ==================== */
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
  let lastActionLabel = "";
  let cleanupTable = null;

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
      <div class="hud-chip region-chip"><b>${region.name}</b><span>${idxStr}</span></div>
      <div class="hud-chip ${total > scenario.budget ? "danger" : "hot"}"><b>${total}</b><span>/${scenario.budget} ₽</span></div>
      <div class="hud-chip"><b id="cert-timer-val">${timeLeft}с</b></div>
    `;

    let certCanvas = tableVisual.querySelector("canvas.cert-iso-canvas");
    if (!certCanvas) {
      tableVisual.innerHTML = "";
      certCanvas = document.createElement("canvas");
      certCanvas.className = "cert-iso-canvas";
      tableVisual.appendChild(certCanvas);
    }
    const ready = hasHot && hasBase && hasTreat && total <= scenario.budget;
    cleanupTable = renderCertInteractiveTable(
      certCanvas,
      picked.map((p) => X5Sprites.productSpriteKey(p)),
      ctxInfo.gender || "male",
      ready,
      `${region.name} (${idxStr})`,
      total > 0 ? `${total} / ${scenario.budget} ₽${useCard ? " · −5%" : ""}` : "",
      total > scenario.budget,
      lastActionLabel,
    );
    lastActionLabel = "";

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
      { id: "all", label: "Все" },
      { id: "hot", label: "Горячее" },
      { id: "base", label: "Гарнир" },
      { id: "treat", label: "К чаю" },
    ];
    catBar.innerHTML = cats.map((c) => `
      <button type="button" class="cert-cat-btn ${activeCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>
    `).join("");
    catBar.querySelectorAll("[data-cat]").forEach((b) => {
      b.onclick = () => { sfx.click(); activeCat = b.getAttribute("data-cat"); render(); };
    });

    const catTagLabel = (p) => {
      const c = catOf(p);
      return c === "hot" ? "Горячее" : c === "base" ? "Гарнир" : "К чаю";
    };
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
          <div class="cert-prod-meta"><span>${p.unit}${!allowed ? " · мимо" : ""}</span><span class="cert-cat-tag">${catTagLabel(p)}</span></div>
        </button>
      `;
    }).join("");

    gridEl.querySelectorAll("[data-pid]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.getAttribute("data-pid");
        const prod = products.find((item) => item.id === pid);
        if (pickedIds.has(pid)) {
          pickedIds.delete(pid);
          lastActionLabel = "";
          sfx.click();
        } else {
          pickedIds.add(pid);
          lastActionLabel = prod ? `+${priceOf(prod)} ₽${useCard ? " · −5%" : ""}` : "+блюдо";
          sfx.scan();
        }
        render();
      };
    });

    footer.innerHTML = `
      <span style="font-size:12.5px;color:var(--x5-secondary);">В корзине: <b>${picked.length}</b> · Ориентировочные цены (индексная модель по методике Росстата, 85 субъектов РФ)</span>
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

  return () => {
    clearInterval(timer);
    if (cleanupTable) cleanupTable();
  };
}

/* ==================== 4. ПАРЫ ДОБРА X5 (ISOMETRIC VELVET DIORAMA MEMORIES) ==================== */
function startMemoriesGame(root, ctxInfo) {
  return startIsoMemoriesGame(root, ctxInfo, sfx);
}

/* ==================== 5. ПОЛЁТ ПЯТЁРИКА (ISOMETRIC MARKET AISLE ARCADE) ==================== */
function startFlappyGame(root, ctxInfo) {
  return startIsoFlappyGame(root, ctxInfo, sfx);
}

export const BASKET_GOOD_ITEMS = [
  { sprite: "mandarin", id: "apples", name: "Мандарины и яблоки X5", color: "#ff8c1a", pts: 15 },
  { sprite: "milk", id: "cream", name: "Молоко «Станция Молочная»", color: "#0284c7", pts: 16 },
  { sprite: "chicken", id: "chicken", name: "Филе куриной грудки", color: "#d97724", pts: 18 },
  { sprite: "cheese", id: "tvorog", name: "Сыр и творог X5", color: "#f59e0b", pts: 15 },
  { sprite: "tea", id: "flour", name: "Чай и выпечка к столу", color: "#4d9d22", pts: 16 },
  { sprite: "cake", id: "apples", name: "Праздничный десерт", color: "#e30613", pts: 20 },
];

export function computeBasketComboMultiplier(combo) {
  return combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
}

export function drawStudioOrb(ctx, x, y, r, c1, c2) {
  const g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.1, x, y, r);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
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
