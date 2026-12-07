// Unified X5 Retail Group Shell: Top HUD, 5-button SL UI Dock, Unified Profile (Mascot + Region + Promos) & Family Gifting Modals
import {
  CAMPAIGNS,
  CITY_COMMUNITIES,
  DECOR_CATALOG,
  WARDROBE_CATALOG,
  findDecorItem,
} from "../core/catalogs";
import { escapeHtml } from "../core/sanitize";
import { isSoundOn, playSfx, setSoundOn, SOUND_CHANGE_EVENT } from "../core/sound";
import { apiClient } from "../core/transport";
import { safeStorageGet, safeStorageRemove, safeStorageSet } from "./safeStorage";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const DOCK_INDEX_BY_PAGE: Record<string, number> = {
  holiday: 0,
  achievements: 0,
  room: 1,
  bathroom: 1,
  games: 2,
  learn: 3,
  fund: 4,
  deeds: 4,
};

/**
 * Attaches an animated sliding background pill inside any segmented control / tab row.
 */
export function attachSlidingPill(containerEl: HTMLElement | null, btnSelector = "button", activeClass = "active") {
  if (!containerEl) return { update: () => {} };
  containerEl.classList.add("x5-pill-group");
  let slider = containerEl.querySelector(":scope > .x5-pill-slider") as HTMLElement | null;
  if (!slider) {
    slider = document.createElement("span");
    slider.className = "x5-pill-slider no-anim";
    slider.setAttribute("aria-hidden", "true");
    containerEl.prepend(slider);
  }

  let initialized = false;
  const update = (animate = true) => {
    const active = containerEl.querySelector(`${btnSelector}.${activeClass}`) as HTMLElement | null;
    if (!active || !slider || active.offsetParent === null || active.offsetWidth === 0) {
      slider.style.opacity = "0";
      return;
    }
    if (!animate || !initialized) slider.classList.add("no-anim");
    else slider.classList.remove("no-anim");

    slider.style.opacity = "1";
    slider.style.top = "0px";
    slider.style.bottom = "auto";
    slider.style.width = `${active.offsetWidth}px`;
    slider.style.height = `${active.offsetHeight}px`;
    slider.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;

    if (!initialized) {
      initialized = true;
      requestAnimationFrame(() => slider?.classList.remove("no-anim"));
    }
  };

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => update(false));
    ro.observe(containerEl);
  }
  if (typeof MutationObserver !== "undefined") {
    let mutPending = false;
    const mo = new MutationObserver((muts) => {
      if (muts.every((m: any) => m.target === slider)) return;
      if (mutPending) return;
      mutPending = true;
      queueMicrotask(() => {
        mutPending = false;
        update(true);
      });
    });
    mo.observe(containerEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  requestAnimationFrame(() => update(false));
  return { update };
}

export interface X5ShellOptions {
  activePage?: string;
  onGenderChange?: ((gender: string) => void) | null;
  onWardrobeChange?: ((wardrobe: any) => void) | null;
  onRegionChange?: ((data: any) => void) | null;
  onStateSync?: ((state: any) => void) | null;
  onInteriorClick?: ((cmd: string) => void) | null;
  onCookClick?: (() => void) | null;
  onFamilyOpen?: (() => void) | null;
}

export async function initX5Shell(opts: X5ShellOptions = {}) {
  const {
    activePage = "room",
    onGenderChange = null,
    onWardrobeChange = null,
    onRegionChange = null,
    onStateSync = null,
    onInteriorClick = null,
    onFamilyOpen = null,
  } = opts;

  const state: { gender: string; x5: any; promos: any[] } = { gender: "male", x5: null, promos: [] };
  const isFundCoreOnly = import.meta.env.VITE_FUNDCORE_ONLY === "1";
  const isUtilityPage = activePage === "holiday" || activePage === "fund";
  const useCoreDock = isFundCoreOnly;

  // Defer sibling route prefetch until idle after load so initial page load is never contended
  const schedulePrefetch = () => {
    const run = () => {
      const prefetchUrls = useCoreDock
        ? ["./index.html", "./fund.html"]
        : ["./index.html", "./room.html", "./bathroom.html", "./games.html", "./learn.html", "./fund.html"];
      for (const href of prefetchUrls) {
        if (!document.querySelector(`link[rel="prefetch"][href="${href}"]`)) {
          const l = document.createElement("link");
          l.rel = "prefetch";
          l.href = href;
          document.head.appendChild(l);
        }
      }
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
    if (ric) ric(run, { timeout: 1500 });
    else window.setTimeout(run, 800);
  };
  if (document.readyState === "complete") schedulePrefetch();
  else window.addEventListener("load", schedulePrefetch, { once: true });

  let veil = document.querySelector(".x5-page-veil") as HTMLElement | null;
  if (!veil) {
    veil = document.createElement("div");
    veil.className = "x5-page-veil";
    if (safeStorageGet("x5_nav_fade", "session") === "1") veil?.classList.add("active");
    document.body.appendChild(veil);
  }
  requestAnimationFrame(() => {
    veil?.classList.remove("active");
    safeStorageRemove("x5_nav_fade", "session");
  });
  window.addEventListener("pageshow", () => {
    veil?.classList.remove("active");
    safeStorageRemove("x5_nav_fade", "session");
  });

  function navigateSeamless(url: string, targetDockIdx: number | null = null) {
    const curDockIdx = useCoreDock
      ? activePage === "fund"
        ? 1
        : 0
      : (DOCK_INDEX_BY_PAGE[activePage] ?? 0);
    safeStorageSet("x5_prev_dock", String(curDockIdx), "session");
    safeStorageSet("x5_nav_fade", "1", "session");
    if (targetDockIdx !== null) {
      const dock = document.querySelector(".x5-sl-dock .bottom-dock") as HTMLElement | null;
      const btns = (dock ? [...dock.querySelectorAll("[data-dock]")] : []) as HTMLElement[];
      const targetBtn = btns[targetDockIdx];
      if (dock && targetBtn) {
        btns.forEach((b, idx) => {
          if (idx === targetDockIdx) b.setAttribute("aria-current", "page");
          else b.removeAttribute("aria-current");
        });
        dock.style.setProperty("--dock-x", `${targetBtn.offsetLeft}px`);
        dock.style.setProperty("--dock-width", `${targetBtn.offsetWidth}px`);
      }
    }
    veil?.classList.add("active");
    setTimeout(() => { window.location.href = url; }, 30);
  }

  // --- 1. Build Unified Top HUD ---
  let headerEl = document.getElementById("x5-unified-top");
  if (!headerEl) {
    headerEl = document.createElement("header");
    headerEl.id = "x5-unified-top";
    headerEl.className = "game-top";
    document.body.prepend(headerEl);
  }
  const gameOnlyStyle = isUtilityPage ? ' style="display:none;"' : "";
  const utilityRegionHtml = isUtilityPage
    ? `<span class="hud-ghost" id="x5-hud-context-region" title="Активный регион расчёта">${activePage === "fund" ? "БФ «Выручаем»" : "г. Москва"}</span>`
    : "";
  const utilityRightNavHtml =
    activePage === "holiday" || activePage === "fund"
      ? `<a class="hud-ghost x5-hud-role-pill ${activePage === "holiday" ? "is-active" : ""}" id="x5-hud-family-link" href="./index.html" title="Семье: конструктор корзины 5 000 ₽, меню и офлайн чек-лист">Семье</a><a class="hud-ghost x5-hud-fund-pill ${activePage === "fund" ? "is-active" : ""}" id="x5-hud-fund-link" href="./fund.html" title="Фонду и жюри: карта 85 регионов, доплата, сверка чеков и план 180 дней">Фонду</a>`
      : "";
  headerEl.innerHTML = `
    <div class="game-top-group">
      <a class="hud-ghost" href="./index.html" title="X5 · Выручаем — Праздник на стол">
        <span class="x5-mark">X5</span>
      </a>
      ${utilityRegionHtml}
      <button type="button" class="hud-ghost" id="x5-btn-profile" title="Профиль, персонаж и регион"${gameOnlyStyle}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>
        <span id="x5-hud-mascot">Пятёрик</span>
      </button>
      <div class="hud-ghost" title="Баллы X5 Клуба"${gameOnlyStyle}>
        <span class="hud-coin">★</span>
        <span id="x5-hud-points">2400</span>
      </div>
      <button type="button" class="hud-ghost region-pill" id="x5-btn-region" title="Регион поддержки и городские команды"${gameOnlyStyle}>
        <span class="region-dot"></span>
        <span id="x5-hud-region">За Казань</span>
      </button>
    </div>
    <div class="game-top-group">
      ${utilityRightNavHtml}
      <button type="button" class="hud-ghost" id="x5-btn-family" title="Семья, подарки на продукты и общий сбор на декор"${gameOnlyStyle}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <span>Семья</span>
        <span class="hud-badge" id="x5-family-badge" style="display:none">1</span>
      </button>
      <a class="hud-ghost ${activePage === "holiday" || activePage === "achievements" ? "active-page" : ""}" href="./index.html" title="Праздник на стол, конструктор и реестр добра"${isUtilityPage ? ' style="display:none;"' : ""}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 21s-7-4.5-9-9a5.5 5.5 0 0 1 9-6 5.5 5.5 0 0 1 9 6c-2 4.5-9 9-9 9z"/></svg>
        <span id="x5-hud-donations">450 ₽</span>
      </a>
    </div>
  `;

  // --- 2. Build / Hydrate Unified Bottom Dock (only if page uses shared dock container #x5-dock-mount or replace existing .game-bottom) ---
  const dockWrap = document.getElementById("x5-unified-dock-wrap");
  if (dockWrap) {
    const activeIdx = useCoreDock
      ? activePage === "fund"
        ? 1
        : 0
      : (DOCK_INDEX_BY_PAGE[activePage] ?? 0);
    const isRoom = activePage === "room";
    const isBathroom = activePage === "bathroom";
    const labelSlot3 = isRoom ? "Гардероб" : isBathroom ? "Интерьер" : "Обучение";
    const iconSlot3 = isRoom
      ? '<path d="M14 7.5a2.5 2.5 0 1 0-2.4-3.2M14 7.5v2.2l9.2 6.8a1.6 1.6 0 0 1-.95 2.9H5.75a1.6 1.6 0 0 1-.95-2.9L14 9.7Z"/>'
      : isBathroom
        ? '<path d="M4.5 13h19v4a4 4 0 0 1-4 4h-11a4 4 0 0 1-4-4v-4Zm3-5.5a2.5 2.5 0 0 1 5 0V13M7 21v2m14-2v2"/>'
        : '<path d="M4 7.5 14 4l10 3.5L14 11 4 7.5Zm3 3.2v6.8c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6.8"/>';
    const dockButtonsHtml = useCoreDock
      ? `
            <button type="button" data-dock="0" id="x5-dock-holiday" ${activeIdx === 0 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="gift"><svg viewBox="0 0 28 28"><path d="M5 12h18v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 5 22V12Zm-1-3h20v3H4V9Zm10 0v14.5M14 9c-1.5-3-5.5-3.5-5.5-1S11.5 9 14 9Zm0 0c1.5-3 5.5-3.5 5.5-1S16.5 9 14 9Z"/></svg></i>
              <span>Семье</span>
            </button>
            <button type="button" data-dock="1" id="x5-dock-deeds" ${activeIdx === 1 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="folder"><svg viewBox="0 0 28 28"><path d="M14 23s-7-4.5-9-9a5.5 5.5 0 0 1 9-6 5.5 5.5 0 0 1 9 6c-2 4.5-9 9-9 9z"/></svg></i>
              <span>Фонду</span>
            </button>`
      : `
            <button type="button" data-dock="0" id="x5-dock-holiday" ${activeIdx === 0 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="gift"><svg viewBox="0 0 28 28"><path d="M5 12h18v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 5 22V12Zm-1-3h20v3H4V9Zm10 0v14.5M14 9c-1.5-3-5.5-3.5-5.5-1S11.5 9 14 9Zm0 0c1.5-3 5.5-3.5 5.5-1S16.5 9 14 9Z"/></svg></i>
              <span>Семье</span>
            </button>
            <button type="button" data-dock="1" id="x5-dock-home" ${activeIdx === 1 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="home"><svg viewBox="0 0 28 28"><path d="M4.5 12.5 14 4.5l9.5 8V22a1.5 1.5 0 0 1-1.5 1.5h-5.5V17h-5v6.5H6A1.5 1.5 0 0 1 4.5 22Z"/></svg></i>
              <span>Тамагочи</span>
            </button>
            <button type="button" data-dock="2" id="x5-dock-games" ${activeIdx === 2 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="games"><svg viewBox="0 0 28 28"><rect x="3.5" y="7.5" width="21" height="13" rx="4.5"/><path d="M7.5 14h4.5M9.75 11.75v4.5M17.5 13h.01M20 15.2h.01"/></svg></i>
              <span>Игры</span>
            </button>
            <button type="button" data-dock="3" id="x5-dock-wardrobe" ${activeIdx === 3 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="wardrobe"><svg viewBox="0 0 28 28">${iconSlot3}</svg></i>
              <span>${labelSlot3}</span>
            </button>
            <button type="button" data-dock="4" id="x5-dock-deeds" ${activeIdx === 4 ? 'aria-current="page"' : ""}>
              <i class="menu-glyph" data-icon="folder"><svg viewBox="0 0 28 28"><path d="M14 23s-7-4.5-9-9a5.5 5.5 0 0 1 9-6 5.5 5.5 0 0 1 9 6c-2 4.5-9 9-9 9z"/></svg></i>
              <span>Фонду</span>
            </button>`;
    dockWrap.innerHTML = `
      <div class="nav-demo nav-next x5-sl-dock" data-navigation="dock">
        <div class="nav-surface dock-surface">
          <div class="dock-content" data-dock-content aria-live="polite">
            <i class="menu-glyph" data-icon="gift" aria-hidden="true"><svg viewBox="0 0 28 28"><path d="M5 12h18v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 5 22V12Zm-1-3h20v3H4V9Zm10 0v14.5M14 9c-1.5-3-5.5-3.5-5.5-1S11.5 9 14 9Zm0 0c1.5-3 5.5-3.5 5.5-1S16.5 9 14 9Z"/></svg></i>
            <h3>X5 Выручаем</h3>
            <p>${useCoreDock ? "Конструктор корзины семьи и расчёт региональных доплат БФ «Выручаем»." : "Семье (корзина 5 000 ₽), 3D-тамагочи, игры, обучение и кабинет фонда."}</p>
          </div>
          <nav class="bottom-dock" aria-label="Разделы приложения">
            <span class="dock-indicator" aria-hidden="true"></span>
            ${dockButtonsHtml}
          </nav>
        </div>
      </div>
    `;
    const dockRoot = dockWrap.querySelector(".nav-demo");
    if (dockRoot && window.MatteNavigation) {
      window.SLNavigationInstance = window.MatteNavigation.mount(dockRoot as HTMLElement);
      const rawPrevDock = safeStorageGet("x5_prev_dock", "session");
      const prevIdx = rawPrevDock !== null && rawPrevDock !== "" ? Number(rawPrevDock) : Number.NaN;
      if (Number.isInteger(prevIdx) && prevIdx >= 0 && prevIdx !== activeIdx) {
        safeStorageRemove("x5_prev_dock", "session");
        const dockEl = dockRoot.querySelector(".bottom-dock") as HTMLElement | null;
        const btns = (dockEl ? [...dockEl.querySelectorAll("[data-dock]")] : []) as HTMLElement[];
        if (dockEl && btns[prevIdx] && btns[activeIdx]) {
          dockRoot.removeAttribute("data-ready");
          dockEl?.style.setProperty("--dock-x", `${btns[prevIdx].offsetLeft}px`);
          dockEl?.style.setProperty("--dock-width", `${btns[prevIdx].offsetWidth}px`);
          requestAnimationFrame(() => {
            (dockRoot as HTMLElement).dataset.ready = "true";
            dockEl.style.setProperty("--dock-x", `${btns[activeIdx].offsetLeft}px`);
            dockEl.style.setProperty("--dock-width", `${btns[activeIdx].offsetWidth}px`);
          });
        }
      }
    }

    document.getElementById("x5-dock-holiday")?.addEventListener("click", () => {
      if (activePage !== "holiday" && activePage !== "achievements") navigateSeamless("./index.html", 0);
    });
    document.getElementById("x5-dock-home")?.addEventListener("click", () => {
      if (activePage !== "room") navigateSeamless("./room.html", 1);
      else onInteriorClick?.("close");
    });
    document.getElementById("x5-dock-games")?.addEventListener("click", () => {
      if (activePage !== "games") navigateSeamless("./games.html", 2);
    });
    document.getElementById("x5-dock-wardrobe")?.addEventListener("click", () => {
      if (onInteriorClick) onInteriorClick("toggle");
      else if (activePage !== "learn") navigateSeamless("./learn.html", 3);
    });
    document.getElementById("x5-dock-deeds")?.addEventListener("click", () => {
      if (activePage !== "fund") navigateSeamless("./fund.html", useCoreDock ? 1 : 4);
    });
  }

  // Intercept internal anchor clicks (top HUD + green edge tabs) for seamless fade transitions
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const href = a.getAttribute("href");
    if (!href || a.hasAttribute("download") || a.target === "_blank" || /^(https?:|mailto:|blob:|data:|#)/i.test(href) || href.startsWith("/api/")) return;
    let parsed: URL | null = null;
    try {
      parsed = new URL(href, window.location.href);
    } catch {
      parsed = null;
    }
    if (
      parsed &&
      parsed.origin === window.location.origin &&
      parsed.pathname === window.location.pathname &&
      parsed.search === window.location.search &&
      parsed.hash
    ) {
      profileModal.classList.remove("open");
      familyModal.classList.remove("open");
      cardLinkModal.classList.remove("open");
      return;
    }
    e.preventDefault();
    const targetIdx = href.includes("fund")
      ? useCoreDock
        ? 1
        : 4
      : href.includes("holiday") || href.includes("achievements")
        ? 0
        : href.includes("games")
          ? 2
          : href.includes("deeds")
            ? 4
            : 0;
    navigateSeamless(href, targetIdx);
  });

  // --- 3. Unified Profile & Region Modal ---
  const profileModal = document.createElement("div");
  profileModal.className = "modal-backdrop";
  profileModal.id = "x5-profile-modal";
  profileModal.innerHTML = `
    <div class="modal-box">
      <div class="modal-head">
        <h2>Профиль</h2>
        <button type="button" class="modal-close" id="x5-prof-close">✕</button>
      </div>

      <div class="x5-section-card" data-stage2-only="1"${gameOnlyStyle}>
        <div class="x5-card-title">
          <span>Персонаж</span>
          <button type="button" class="btn-secondary" id="x5-btn-goto-wardrobe">Открыть гардероб</button>
        </div>
        <div class="char-pick-grid">
          <button type="button" class="char-card" id="x5-pick-male">
            <div style="display:flex;align-items:center;gap:10px;">
              <div>
                <div style="font-size:13.5px;font-weight:700;">Пятёрик</div>
                <div class="x5-sub">Кепка X5, свитшоты и джинсы</div>
              </div>
            </div>
            <span class="var-price eq" id="x5-male-tag" style="display:none">Выбран</span>
          </button>
          <button type="button" class="char-card" id="x5-pick-female">
            <div style="display:flex;align-items:center;gap:10px;">
              <div>
                <div style="font-size:13.5px;font-weight:700;">Пятюша</div>
                <div class="x5-sub">Бант X5, кардиганы и аксессуары</div>
              </div>
            </div>
            <span class="var-price eq" id="x5-female-tag" style="display:none">Выбрана</span>
          </button>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div class="chip-row" id="x5-outfit-chips"></div>
          <button type="button" class="btn-secondary" id="x5-btn-undress">Сбросить образ</button>
        </div>
      </div>

      <div class="x5-section-card">
        <div class="x5-card-title">
          <span>Регион поддержки</span>
          <a href="./games.html?tab=city" class="btn-secondary" data-stage2-only="1" style="${useCoreDock ? "display:none;" : "display:inline-flex;"}text-decoration:none;align-items:center;">Проекты и гранты →</a>
        </div>
        <input type="search" class="x5-input" id="x5-prof-city-search" placeholder="Поиск города: Казань, Мышкин, Сочи..." style="margin-bottom:4px;" />
        <div class="x5-grid-2">
          <div>
            <div style="font-size:11.5px;font-weight:600;margin-bottom:4px;">Домашний город</div>
            <select class="x5-select" id="x5-home-region"></select>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:600;margin-bottom:4px;">Команда города</div>
            <select class="x5-select" id="x5-support-region"></select>
          </div>
        </div>
        <div class="fact-box" id="x5-region-project-box"></div>
        <div class="chip-row" id="x5-family-region-presets"></div>
      </div>

      <div class="x5-section-card" id="x5-profile-settings-card">
        <div class="x5-card-title">
          <span>Настройки и разделы</span>
        </div>
        <div class="x5-settings-row">
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--x5-ink);">${useCoreDock ? "Звуки интерфейса" : "Звуки интерфейса и игр"}</div>
            <div class="x5-sub" id="x5-sound-status-text">Единый переключатель для всего сайта</div>
          </div>
          <button type="button" class="x5-sound-switch" id="x5-sound-toggle" role="switch" aria-checked="true">
            <span class="x5-sound-knob" aria-hidden="true"></span>
            <span id="x5-sound-toggle-lbl">Вкл</span>
          </button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;">
          <button type="button" class="btn-secondary" id="x5-btn-open-card-link">Демо авточеков (без ПДн)</button>
          <a href="./learn.html" class="btn-secondary" id="x5-prof-learn-link" data-stage2-only="1" style="${useCoreDock ? "display:none;" : "display:inline-flex;"}text-decoration:none;align-items:center;">Обучение →</a>
        </div>
      </div>

      <div class="x5-section-card" id="x5-profile-campaigns-card">
        <div class="x5-card-title">
          <span>Целевые акции БФ «Выручаем»</span>
        </div>
        <div class="x5-sub" id="x5-campaigns-split-note">Округления и остатки делятся поровну между выбранными акциями.</div>
        <div id="x5-profile-campaigns" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>

      <div class="profile-grid">
        <div class="profile-box">
          <div><b>Округление покупок</b></div>
          <div>Накоплено: <b id="x5-prof-donations">0 ₽</b> (<span id="x5-prof-baskets">0</span> корзин)</div>
          <div class="x5-sub">Раз в 2 недели открывается −50% на свежий товар</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn-secondary" id="x5-prof-donate-500">+500 ₽</button>
          </div>
        </div>
        <div class="profile-box">
          <div><b>Дата рождения</b></div>
          <input type="date" id="x5-prof-birthday" />
          <div class="x5-sub">За 3 дня до и в ДР — кэшбэк 15% баллами X5 Клуба</div>
          <button type="button" class="btn-secondary" id="x5-prof-bday-today">Указать сегодня</button>
        </div>
      </div>
      <div id="x5-promos-list" style="display:flex;flex-direction:column;gap:8px;"></div>
    </div>
  `;
  document.body.appendChild(profileModal);

  // --- 4. Unified Family Gifting & Collective Decor Modal ---
  const familyModal = document.createElement("div");
  familyModal.className = "modal-backdrop";
  familyModal.id = "x5-family-modal";
  familyModal.innerHTML = `
    <div class="modal-box">
      <div class="modal-head">
        <h2>Семья</h2>
        <button type="button" class="modal-close" id="x5-fam-close">✕</button>
      </div>

      <div class="x5-section-card">
        <div class="x5-card-title">
          <span>Близкие и их города</span>
          <button type="button" class="btn-secondary" id="x5-fam-toggle-add">+ Добавить</button>
        </div>
        <div id="x5-fam-add-form" style="display:none;flex-direction:column;gap:8px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input class="x5-input" id="x5-new-fam-handle" maxlength="25" placeholder="@никнейм (например, @galina_5ka)" style="flex:1;min-width:170px;" />
            <input class="x5-input" id="x5-new-fam-name" maxlength="24" placeholder="Как зовёте (без фамилии)" style="flex:1;min-width:160px;" />
            <input class="x5-input" id="x5-new-fam-rel" placeholder="Кто (например, бабушка)" style="width:150px;" />
            <select class="x5-select" id="x5-new-fam-city" style="width:175px;"></select>
            <button type="button" class="btn-primary" id="x5-new-fam-save">Добавить</button>
          </div>
          <div class="x5-sub" style="font-size:11.5px;">Уникальный <b>@никнейм</b> X5 Клуба (латиница, цифры, _) отличает конкретного человека от тёзок — без номера телефона и ФИО (0-PII, 152-ФЗ).</div>
        </div>
        <div id="x5-fam-members-list" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>

      <div class="x5-section-card" id="x5-gift-food-box">
        <div class="x5-card-title">
          <span>Подарить сертификат на продукты</span>
        </div>
        <div class="x5-grid-2">
          <div>
            <div style="font-size:11.5px;font-weight:600;margin-bottom:4px;">Кому</div>
            <select class="x5-select" id="x5-gift-recipient"></select>
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:600;margin-bottom:4px;">Сумма</div>
            <div class="chip-row" id="x5-gift-amounts">
              <button type="button" class="chip-pill clickable" data-amt="1000">1 000 ₽</button>
              <button type="button" class="chip-pill clickable" data-amt="3000">3 000 ₽</button>
              <button type="button" class="chip-pill clickable active" data-amt="5000">5 000 ₽</button>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input class="x5-input" id="x5-gift-note" value="На свежие продукты и ужин для всей семьи" style="flex:1;" />
          <button type="button" class="btn-primary" id="x5-gift-send">Подарить 5 000 ₽</button>
        </div>
        <div id="x5-gifts-history" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>

      <div class="x5-section-card">
        <div class="x5-card-title">
          <span>Общий сбор на декор</span>
          <button type="button" class="btn-secondary" id="x5-pool-toggle-new">+ Новый сбор</button>
        </div>
        <div id="x5-pool-new-form" style="display:none;gap:8px;flex-wrap:wrap;align-items:center;">
          <select class="x5-select" id="x5-pool-target" style="flex:1;min-width:170px;"></select>
          <select class="x5-select" id="x5-pool-item" style="flex:1;min-width:190px;"></select>
          <button type="button" class="btn-primary" id="x5-pool-create-btn">Открыть сбор</button>
        </div>
        <div id="x5-pools-list" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>
    </div>
  `;
  document.body.appendChild(familyModal);

  let selectedGiftAmt = 5000;

  function populateSelects(filterText = "") {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? CITY_COMMUNITIES.filter((c: any) => `${c.name} ${c.leagueLabel}`.toLowerCase().includes(q))
      : CITY_COMMUNITIES;
    const finalList = list.length ? list : CITY_COMMUNITIES;
    const cityOpts = finalList.map((c: any) => `<option value="${c.id}">${c.name} (${c.leagueLabel})</option>`).join("");
    const allOpts = CITY_COMMUNITIES.map((c: any) => `<option value="${c.id}">${c.name} (${c.leagueLabel})</option>`).join("");
    const prevHome = state.x5?.homeRegionId || byId<HTMLSelectElement>("x5-home-region")?.value || "c_msk";
    const prevSup = state.x5?.supportedRegionId || byId<HTMLSelectElement>("x5-support-region")?.value || "c_kzn";
    byId<any>("x5-home-region").innerHTML = cityOpts;
    byId<any>("x5-support-region").innerHTML = cityOpts;
    if (finalList.some((c: any) => c.id === prevHome)) byId<HTMLSelectElement>("x5-home-region").value = prevHome;
    if (finalList.some((c: any) => c.id === prevSup)) byId<HTMLSelectElement>("x5-support-region").value = prevSup;
    if (!filterText) byId<any>("x5-new-fam-city").innerHTML = allOpts;

    if (!filterText) {
      const poolItems = [];
      for (const cat of DECOR_CATALOG) {
        if (cat.key === "lighting") continue;
        for (const it of cat.items) {
          if ((it.price || 0) >= 140) {
            poolItems.push(`<option value="${cat.key}:${it.id}">${cat.label}: ${it.name} (${it.price} ★)</option>`);
          }
        }
      }
      byId<any>("x5-pool-item").innerHTML = poolItems.join("");
    }
  }
  populateSelects();

  function renderTopHud() {
    const x5 = state.x5 || {};
    const mascotEl = document.getElementById("x5-hud-mascot");
    const ptsEl = document.getElementById("x5-hud-points");
    const regEl = document.getElementById("x5-hud-region");
    const donEl = document.getElementById("x5-hud-donations");
    const famBadge = document.getElementById("x5-family-badge");

    if (mascotEl) mascotEl.textContent = state.gender === "female" ? "Пятюша" : "Пятёрик";
    if (ptsEl) ptsEl.textContent = String(x5.x5Points ?? 0);
    if (regEl) regEl.textContent = `За ${x5.supportedCity?.name || "Казань"}`;
    if (donEl) donEl.textContent = `${(x5.donationsRub || 0).toLocaleString("ru-RU")} ₽`;

    const activePools = (x5.family?.pools || []).filter((p: any) => !p.completed).length;
    if (famBadge) {
      famBadge.textContent = String(activePools);
      famBadge.style.display = activePools > 0 ? "inline-flex" : "none";
    }
  }

  function renderProfileModal() {
    const x5 = state.x5 || {};
    const isFemale = state.gender === "female";
    document.getElementById("x5-pick-male")!.classList.toggle("active", !isFemale);
    document.getElementById("x5-pick-female")!.classList.toggle("active", isFemale);
    byId<any>("x5-male-tag").style.display = !isFemale ? "inline-flex" : "none";
    byId<any>("x5-female-tag").style.display = isFemale ? "inline-flex" : "none";

    // Equipped outfit chips with 1-click remove
    const eq: Record<string, string> = x5.wardrobe?.equipped || {};
    const chipsEl = byId("x5-outfit-chips");
    chipsEl.innerHTML = WARDROBE_CATALOG.map((cat) => {
      const id = eq[cat.key];
      const item = cat.items.find((i) => i.id === id);
      if (!item) return "";
      const isClear = id === "hat_none" || id === "acc_none" || id === "top_base" || id === "pants_base";
      return `<span class="chip-pill">${cat.label.split(" ")[0]} ${item.name}${isClear ? "" : ` <button type="button" data-unequip="${cat.key}" style="border:none;background:none;cursor:pointer;color:var(--x5-red);font-weight:700;">✕</button>`}</span>`;
    }).join("");
    chipsEl.querySelectorAll<HTMLElement>("[data-unequip]").forEach((btn) => {
      btn.onclick = async () => {
        const catKey = btn.dataset.unequip || "top";
        const resetMap: Record<string, string> = { top: "top_base", pants: "pants_base", hat: "hat_none", acc: "acc_none" };
        await postAction("/x5/wardrobe/equip", { category: catKey, itemId: resetMap[catKey] });
        onWardrobeChange?.(state.x5.wardrobe);
      };
    });

    // Regions
    const homeSel = byId<HTMLSelectElement>("x5-home-region");
    const supSel = byId<HTMLSelectElement>("x5-support-region");
    homeSel.value = x5.homeRegionId || "c_msk";
    supSel.value = x5.supportedRegionId || "c_kzn";
    const supCity = CITY_COMMUNITIES.find((c: any) => c.id === supSel.value) || CITY_COMMUNITIES[0];
    byId<any>("x5-region-project-box").innerHTML = `
      <b>Команда города ${escapeHtml(supCity.name)} (${supCity.membersCount} участников · коэф. ×${supCity.fairnessCoef})</b><br/>
      Проект X5 Retail Group: ${escapeHtml(supCity.proposedProject)}
    `;
    const presetsEl = byId("x5-family-region-presets");
    const members: any[] = x5.family?.members || [];
    presetsEl.innerHTML = members.slice(0, 4).map((m: any) => {
      const c = CITY_COMMUNITIES.find((ci) => ci.id === m.cityId);
      const isCur = m.cityId === supSel.value;
      return `<button type="button" class="chip-pill clickable ${isCur ? "active" : ""}" data-sup-city="${escapeHtml(m.cityId)}">За ${escapeHtml(m.relation)}: ${escapeHtml(c?.name || "")}</button>`;
    }).join("");
    presetsEl.querySelectorAll<HTMLElement>("[data-sup-city]").forEach((b) => {
      b.onclick = () => updateRegion({ supportedRegionId: b.dataset.supCity });
    });

    byId<any>("x5-prof-donations").textContent = `${(x5.donationsRub || 0).toLocaleString("ru-RU")} ₽`;
    byId<any>("x5-prof-baskets").textContent = String(x5.basketsDonated || 0);
    byId<any>("x5-prof-birthday").value = x5.birthday || "";

    const activeCids = new Set<string>(
      Array.isArray(x5.selectedCampaignIds) && x5.selectedCampaignIds.length
        ? x5.selectedCampaignIds
        : ["prazdnik"],
    );
    const campWrap = byId("x5-profile-campaigns");
    const splitNoteEl = byId("x5-campaigns-split-note");
    if (campWrap) {
      const pickedTitles = CAMPAIGNS.filter((c) => activeCids.has(c.id)).map((c) => c.title);
      if (splitNoteEl) {
        splitNoteEl.textContent = pickedTitles.length > 1
          ? `Выбрано ${pickedTitles.length} акции — средства делятся поровну: ${pickedTitles.join(" + ")}.`
          : `Все округления и остатки идут в акцию «${pickedTitles[0] || "Праздник на стол"}». Отметь несколько для деления поровну.`;
      }
      campWrap.innerHTML = CAMPAIGNS.map((c) => {
        const checked = activeCids.has(c.id);
        return `
          <label style="display:flex;align-items:flex-start;gap:10px;padding:9px 11px;border-radius:12px;border:1px solid ${checked ? "rgba(0,141,48,0.45)" : "var(--x5-rule)"};background:${checked ? "#f2fbf1" : "#fff"};cursor:pointer;">
            <input type="checkbox" data-prof-camp="${c.id}" ${checked ? "checked" : ""} style="margin-top:3px;" />
            <div style="flex:1;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <b style="font-size:13px;color:var(--x5-ink);">${c.title}</b>
                <span class="chip-pill" style="font-size:10.5px;padding:2px 8px;">с ${c.dateRangeLabel.replace(" – ", " по ")}</span>
              </div>
              <div class="x5-sub" style="margin-top:2px;">${c.shortDesc}</div>
            </div>
          </label>
        `;
      }).join("");
      campWrap.querySelectorAll<HTMLInputElement>("[data-prof-camp]").forEach((cb) => {
        cb.onchange = async () => {
          const next = new Set<string>(activeCids);
          const id = cb.dataset.profCamp || "prazdnik";
          if (cb.checked) next.add(id);
          else if (next.size > 1) next.delete(id);
          else {
            cb.checked = true;
            return;
          }
          await postAction("/x5/profile", { selectedCampaignIds: [...next] });
        };
      });
    }

    const promosEl = byId("x5-promos-list");
    if (!state.promos?.length) {
      promosEl.innerHTML = `<div class="fact-box">Округли покупки на 300+ ₽ или укажи дату рождения — откроются купоны X5!</div>`;
    } else {
      promosEl.innerHTML = state.promos.map((p: any) => `
        <div class="promo-card ${p.type === "birthday" ? "birthday" : ""}">
          <div style="font-size:11px;font-weight:800;color:#e30613;text-transform:uppercase;">${p.badge}</div>
          <div style="font-size:15px;font-weight:700;">${p.title}</div>
          <div class="x5-sub">${p.subtitle}</div>
          <div>${p.claimed ? `<span class="promo-code">КУПОН: ${p.code}</span>` : `<button type="button" class="btn-primary" data-claim-promo="${p.id}">Активировать акцию X5</button>`}</div>
        </div>
      `).join("");
      promosEl.querySelectorAll<HTMLButtonElement>("[data-claim-promo]").forEach((b) => {
        b.onclick = async () => {
          if (b.disabled) return;
          b.disabled = true;
          try {
            const res = await postAction("/x5/promo/claim", { promoId: b.dataset.claimPromo });
            if (!res?.success) {
              showShellToast(res?.error || "Не удалось активировать купон.", true);
            }
          } finally {
            b.disabled = false;
          }
        };
      });
    }
  }

  function renderFamilyModal() {
    const x5 = state.x5 || {};
    const fam = x5.family || { members: [], gifts: [], pools: [] };
    const members = fam.members || [];

    byId<any>("x5-fam-members-list").innerHTML = members.map((m: any) => {
      const c = CITY_COMMUNITIES.find((ci) => ci.id === m.cityId);
      const isSupported = x5.supportedRegionId === m.cityId;
      const handleTag = m.handle ? `<span style="font-family:monospace;font-size:12px;color:#2e8b22;font-weight:700;">${escapeHtml(m.handle)}</span>` : "";
      return `
        <div class="family-member-card">
          <div>
            <div style="font-size:13.5px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span>${escapeHtml(m.name)}</span>
              ${handleTag}
              <span class="var-price">${escapeHtml(m.relation)}</span>
            </div>
            <div class="x5-sub">📍 ${escapeHtml(c?.name || "Россия")} · ${escapeHtml(c?.proposedProject?.slice(0, 56) || "")}...</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn-secondary" data-fam-support="${escapeHtml(m.cityId)}">${isSupported ? "✓ Играешь за этот город" : "Играть за город"}</button>
          </div>
        </div>
      `;
    }).join("");

    document.querySelectorAll<HTMLElement>("[data-fam-support]").forEach((b: any) => {
      (b as HTMLElement).onclick = () => updateRegion({ supportedRegionId: (b as HTMLElement).dataset.famSupport });
    });

    byId<any>("x5-gift-recipient").innerHTML = members
      .map((m: any) => {
        const c = CITY_COMMUNITIES.find((ci) => ci.id === m.cityId);
        const handlePart = m.handle ? `${m.handle} · ` : "";
        return `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (${escapeHtml(handlePart + (c?.name || ""))})</option>`;
      })
      .join("");

    const poolTargetSel = byId<HTMLSelectElement>("x5-pool-target");
    poolTargetSel.innerHTML = `<option value="me">Для моей 3D-квартиры (разблокирует предмет мне)</option>` +
      members.map((m: any) => `<option value="${escapeHtml(m.id)}">Для ${escapeHtml(m.name)} (${escapeHtml(m.relation)})</option>`).join("");

    const gifts = fam.gifts || [];
    byId<any>("x5-gifts-history").innerHTML = gifts.slice(0, 4).map((g: any) => `
      <div class="fact-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span>🎁 <b>${escapeHtml(g.memberName)}</b> (${escapeHtml(g.cityName)}) — сертификат на продукты (демо) <b>${Number(g.amountRub || 0).toLocaleString("ru-RU")} ₽</b></span>
        <span class="promo-code">${escapeHtml(g.code)}</span>
      </div>
    `).join("");

    const pools = fam.pools || [];
    byId<any>("x5-pools-list").innerHTML = pools.map((p: any) => {
      const pct = Math.min(100, Math.round((p.collected / Math.max(1, p.targetCost)) * 100));
      const chips = (p.contributors || []).slice(-4).map((c: any) => `<span class="chip-pill">${escapeHtml(c.name)}: +${Number(c.amount || 0)} ★</span>`).join("");
      return `
        <div class="pool-card">
          <div class="x5-card-title">
            <span>${p.completed ? "✅" : "🎯"} ${escapeHtml(p.itemName)} → <b>${escapeHtml(p.targetName)}</b></span>
            <span class="var-price ${p.completed ? "eq" : "buy"}">${Number(p.collected || 0)} / ${Number(p.targetCost || 0)} ★ (${pct}%)</span>
          </div>
          <div class="pool-bar"><div class="pool-bar-fill" style="width:${pct}%"></div></div>
          <div class="chip-row">${chips}</div>
          ${p.completed
            ? `<div class="x5-sub" style="color:var(--x5-green-action);font-weight:600;">Сбор закрыт всей семьёй! ${p.isSelf ? "Декор уже добавлен в твою квартиру." : "Подарок передан получателю!"}</div>`
            : `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                 <button type="button" class="btn-primary" data-pool-pay="${escapeHtml(p.id)}" data-amt="50">Скинуться +50 ★</button>
                 <button type="button" class="btn-secondary" data-pool-pay="${escapeHtml(p.id)}" data-amt="100">+100 ★</button>
                 <button type="button" class="btn-secondary" data-pool-fam="${escapeHtml(p.id)}">👨‍👩‍👧 Попросить семью скинуться</button>
               </div>`
          }
        </div>
      `;
    }).join("");

    document.querySelectorAll<HTMLButtonElement>("[data-pool-pay]").forEach((b) => {
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        try {
          const res = await postAction("/x5/family/pool/contribute", {
            poolId: b.dataset.poolPay,
            amount: Number(b.dataset.amt || 50),
            isFamilyChipIn: false,
          });
          if (!res?.success) {
            showShellToast(res?.error || "Не удалось внести вклад в общий сбор.", true);
          }
        } finally {
          b.disabled = false;
        }
      };
    });
    document.querySelectorAll<HTMLButtonElement>("[data-pool-fam]").forEach((b) => {
      b.onclick = async () => {
        if (b.disabled) return;
        b.disabled = true;
        try {
          const res = await postAction("/x5/family/pool/contribute", {
            poolId: b.dataset.poolFam,
            amount: 60,
            isFamilyChipIn: true,
          });
          if (!res?.success) {
            showShellToast(res?.error || "Не удалось запросить вклад семьи.", true);
          }
        } finally {
          b.disabled = false;
        }
      };
    });
  }

  function syncGiftAmtButtons() {
    document.querySelectorAll<HTMLElement>("#x5-gift-amounts [data-amt]").forEach((btn: any) => {
      btn.classList.toggle("active", Number((btn as HTMLElement).dataset.amt) === selectedGiftAmt);
    });
    byId<any>("x5-gift-send").textContent = `Подарить ${selectedGiftAmt.toLocaleString("ru-RU")} ₽`;
  }

  async function refreshState() {
    try {
      const res = await apiClient.get<any>("/x5/state");
      if (res?.data?.x5) {
        state.gender = String(res.data.gender || state.gender);
        state.x5 = res.data.x5;
        state.promos = (res.data.promos as any[]) || [];
        renderTopHud();
        if (profileModal.classList.contains("open")) renderProfileModal();
        if (familyModal.classList.contains("open")) renderFamilyModal();
        onStateSync?.(state);
      }
    } catch {}
    return state;
  }

  let shellToastTimer: number | null = null;
  function showShellToast(msg: string, isError = false) {
    let el = document.getElementById("x5-shell-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "x5-shell-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.style.cssText =
        "position:fixed;bottom:92px;left:50%;transform:translateX(-50%);z-index:260;max-width:min(420px,calc(100vw - 24px));padding:10px 16px;border-radius:999px;font-weight:700;font-size:13px;line-height:1.35;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,0.22);pointer-events:none;transition:opacity 0.2s ease;";
      document.body.appendChild(el);
    }
    el.style.background = isError ? "#991b1b" : "#193022";
    el.style.color = "#fff";
    el.textContent = msg;
    el.style.opacity = "1";
    if (shellToastTimer) window.clearTimeout(shellToastTimer);
    shellToastTimer = window.setTimeout(() => {
      if (el) el.style.opacity = "0";
    }, 3400);
  }

  let autoRedirectScheduled = false;
  function maybeTriggerAutoMilestone(res: any) {
    const isEmbed =
      document.documentElement.classList.contains("x5-embed") ||
      new URLSearchParams(window.location.search).get("embed") === "1";
    const ev = res?.data?.autoTriggerEvent;
    // Never force-redirect away from utility pages (index.html / fund.html) into 3D Stage-2 deeds.html
    if (isFundCoreOnly || isUtilityPage || isEmbed || !ev?.id || activePage === "deeds" || autoRedirectScheduled) return;
    autoRedirectScheduled = true;
    const existing = document.getElementById("x5-auto-deed-banner");
    if (existing) existing.remove();
    const banner = document.createElement("div");
    banner.id = "x5-auto-deed-banner";
    banner.style.cssText =
      "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:200;background:#193022;color:#fff;padding:10px 18px;border-radius:999px;font-weight:800;font-size:13px;box-shadow:0 10px 28px rgba(0,0,0,0.22);display:flex;align-items:center;gap:8px;";
    banner.textContent = `${ev.emoji || "🎁"} Порог ${Number(ev.thresholdRub || 500).toLocaleString("ru-RU")} ₽ достигнут! Запускаем 3D-выезд «${ev.title}»...`;
    document.body.appendChild(banner);
    const returnTo = `${window.location.pathname}${window.location.search}`;
    const targetUrl = `./deeds.html?autoEvent=${encodeURIComponent(ev.id)}&returnTo=${encodeURIComponent(returnTo)}`;
    setTimeout(() => {
      navigateSeamless(targetUrl, 4);
    }, 680);
  }

  async function postAction(url: string, body: Record<string, unknown> = {}) {
    try {
      const res = await apiClient.post<any>(url, body);
      if (res?.data?.x5) {
        state.x5 = res.data.x5;
        if (res.data.gender) state.gender = String(res.data.gender);
        if (res.data.promos) state.promos = res.data.promos as any[];
        renderTopHud();
        if (profileModal.classList.contains("open")) renderProfileModal();
        if (familyModal.classList.contains("open")) renderFamilyModal();
        await onStateSync?.(state);
        maybeTriggerAutoMilestone(res);
      }
      return res;
    } catch {
      return null;
    }
  }

  async function switchGender(gender: string) {
    state.gender = gender === "female" ? "female" : "male";
    await apiClient.post("/x5/mascot", { gender: state.gender });
    renderTopHud();
    if (profileModal.classList.contains("open")) renderProfileModal();
    onGenderChange?.(state.gender);
  }

  async function updateRegion(patch: Record<string, unknown>) {
    await postAction("/x5/region", patch);
    onRegionChange?.(state.x5);
  }

  // Event listeners
  const openProfile = () => { renderProfileModal(); profileModal.classList.add("open"); };
  const openFamily = () => { renderFamilyModal(); familyModal.classList.add("open"); onFamilyOpen?.(); };

  byId("x5-btn-profile").onclick = openProfile;
  byId("x5-btn-region").onclick = openProfile;
  byId("x5-btn-family").onclick = openFamily;
  byId("x5-prof-close").onclick = () => profileModal.classList.remove("open");
  byId("x5-fam-close").onclick = () => familyModal.classList.remove("open");

  profileModal.addEventListener("click", (e) => { if (e.target === profileModal) profileModal.classList.remove("open"); });
  familyModal.addEventListener("click", (e) => { if (e.target === familyModal) familyModal.classList.remove("open"); });

  byId("x5-pick-male").onclick = () => switchGender("male");
  byId("x5-pick-female").onclick = () => switchGender("female");
  byId("x5-btn-goto-wardrobe").onclick = () => {
    profileModal.classList.remove("open");
    if (onInteriorClick) onInteriorClick("wardrobe");
    else navigateSeamless("./room.html?drawer=wardrobe", 1);
  };
  byId("x5-btn-undress").onclick = async () => {
    await postAction("/x5/wardrobe/equip", { category: "top", itemId: "top_base" });
    await postAction("/x5/wardrobe/equip", { category: "hat", itemId: "hat_none" });
    await postAction("/x5/wardrobe/equip", { category: "acc", itemId: "acc_none" });
    onWardrobeChange?.(state.x5.wardrobe);
  };

  byId<HTMLInputElement>("x5-prof-city-search")?.addEventListener("input", (e) => {
    populateSelects((e.target as HTMLInputElement).value || "");
  });
  byId<HTMLInputElement>("x5-home-region").onchange = (e) => updateRegion({ homeRegionId: (e.target as HTMLSelectElement).value });
  byId<HTMLInputElement>("x5-support-region").onchange = (e) => updateRegion({ supportedRegionId: (e.target as HTMLSelectElement).value });

  const shellPendingOpIds = new Map<string, string>();
  const getShellPendingOpId = (key: string, prefix: string): string => {
    let id = shellPendingOpIds.get(key);
    if (!id) {
      const rand =
        typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
          ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
              .map((b) => b.toString(36).padStart(2, "0"))
              .join("")
              .slice(0, 8)
          : Math.random().toString(36).slice(2, 10);
      id = `${prefix}_${Date.now().toString(36)}_${rand}`;
      shellPendingOpIds.set(key, id);
    }
    return id;
  };

  const profDonateBtn = byId<HTMLButtonElement>("x5-prof-donate-500");
  let profDonateBusy = false;
  profDonateBtn.onclick = async () => {
    if (profDonateBusy) return;
    const opKey = "prof_donate_500";
    const operationId = getShellPendingOpId(opKey, "prof_donate");
    profDonateBusy = true;
    profDonateBtn.disabled = true;
    try {
      const res = await postAction("/x5/event-donate", { amountRub: 500, chain: "5ka", operationId });
      if (res?.success) {
        shellPendingOpIds.delete(opKey);
        const creditedRub =
          typeof res.data?.amountRub === "number" && Number.isFinite(res.data.amountRub)
            ? res.data.amountRub
            : 500;
        showShellToast(
          res.data?.idempotentReplay
            ? "Этот взнос уже учтён в реестре."
            : `Спасибо! +${creditedRub.toLocaleString("ru-RU")} ₽ записаны в демо-реестр.`,
        );
      } else {
        showShellToast(res?.error || "Не удалось отправить пожертвование — попробуйте ещё раз.", true);
      }
    } finally {
      profDonateBusy = false;
      profDonateBtn.disabled = false;
    }
  };
  const dirtyBtn = document.getElementById("x5-prof-dirty");
  if (dirtyBtn) dirtyBtn.onclick = () => postAction("/x5/wash", { dirty: true });
  byId<HTMLInputElement>("x5-prof-birthday").onchange = (e) => postAction("/x5/profile", { birthday: (e.target as HTMLInputElement).value });
  byId("x5-prof-bday-today").onclick = () => {
    const now = new Date();
    const iso = `1998-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    postAction("/x5/profile", { birthday: iso });
  };

  byId("x5-fam-toggle-add").onclick = () => {
    const f = byId("x5-fam-add-form");
    f.style.display = f.style.display === "flex" ? "none" : "flex";
  };
  const famSaveBtn = byId<HTMLButtonElement>("x5-new-fam-save");
  famSaveBtn.onclick = async () => {
    if (famSaveBtn.disabled) return;
    const handle = byId<any>("x5-new-fam-handle").value.trim();
    const name = byId<any>("x5-new-fam-name").value.trim();
    const relation = byId<any>("x5-new-fam-rel").value.trim() || "Семья";
    const cityId = byId<any>("x5-new-fam-city").value;
    if (!handle) {
      showShellToast("Укажите уникальный @никнейм (например, @galina_5ka)", true);
      byId<any>("x5-new-fam-handle").focus();
      return;
    }
    if (!name) {
      showShellToast("Укажите имя близкого (без фамилии)", true);
      byId<any>("x5-new-fam-name").focus();
      return;
    }
    famSaveBtn.disabled = true;
    try {
      const res = await postAction("/x5/family/add", { handle, name, relation, cityId });
      if (res?.success) {
        byId<any>("x5-new-fam-handle").value = "";
        byId<any>("x5-new-fam-name").value = "";
        byId<any>("x5-new-fam-rel").value = "";
        byId<any>("x5-fam-add-form").style.display = "none";
        showShellToast(`Близкий ${res.data?.member?.handle || ""} добавлен в семью!`);
      } else {
        showShellToast(res?.error || "Не удалось добавить участника семьи.", true);
      }
    } finally {
      famSaveBtn.disabled = false;
    }
  };

  document.querySelectorAll<HTMLElement>("#x5-gift-amounts [data-amt]").forEach((btn: any) => {
    btn.onclick = () => {
      selectedGiftAmt = Number((btn as HTMLElement).dataset.amt);
      syncGiftAmtButtons();
    };
  });
  const giftSendBtn = byId<HTMLButtonElement>("x5-gift-send");
  let giftSendBusy = false;
  giftSendBtn.onclick = async () => {
    if (giftSendBusy) return;
    const memberId = byId<any>("x5-gift-recipient").value;
    const note = byId<any>("x5-gift-note").value.trim();
    const opKey = `gift_food:${memberId}:${selectedGiftAmt}:${note}`;
    const operationId = getShellPendingOpId(opKey, "gift_food");
    giftSendBusy = true;
    giftSendBtn.disabled = true;
    try {
      const res = await postAction("/x5/family/gift-food", {
        memberId,
        amountRub: selectedGiftAmt,
        note,
        operationId,
      });
      if (res?.success) {
        shellPendingOpIds.delete(opKey);
        showShellToast(
          res.data?.idempotentReplay
            ? "Этот подарок семье уже учтён."
            : `Подарок ${selectedGiftAmt.toLocaleString("ru-RU")} ₽ отправлен семье!`,
        );
      } else {
        showShellToast(res?.error || "Не удалось отправить подарок семье — попробуйте ещё раз.", true);
      }
    } finally {
      giftSendBusy = false;
      giftSendBtn.disabled = false;
    }
  };

  byId("x5-pool-toggle-new").onclick = () => {
    const f = byId("x5-pool-new-form");
    f.style.display = f.style.display === "flex" ? "none" : "flex";
  };
  const poolCreateBtn = byId<HTMLButtonElement>("x5-pool-create-btn");
  poolCreateBtn.onclick = async () => {
    if (poolCreateBtn.disabled) return;
    const targetVal = byId<any>("x5-pool-target").value;
    const [slot, itemId] = byId<any>("x5-pool-item").value.split(":");
    const item = findDecorItem(slot, itemId);
    poolCreateBtn.disabled = true;
    try {
      const res = await postAction("/x5/family/pool/create", {
        isSelf: targetVal === "me",
        targetMemberId: targetVal === "me" ? null : targetVal,
        slot,
        itemId,
        itemName: item?.name || "Декор",
      });
      if (res?.success) {
        byId<any>("x5-pool-new-form").style.display = "none";
      } else {
        showShellToast(res?.error || "Не удалось создать общий сбор.", true);
      }
    } finally {
      poolCreateBtn.disabled = false;
    }
  };

  // --- 5. Unified Card-Link & Simulated Receipt Modal ---
  const cardLinkModal = document.createElement("div");
  cardLinkModal.className = "modal-backdrop";
  cardLinkModal.id = "x5-card-link-modal";
  cardLinkModal.innerHTML = `
    <div class="modal-box">
      <div class="modal-head">
        <h2>Привязка карты и авточек</h2>
        <button type="button" class="modal-close" id="x5-card-link-close">✕</button>
      </div>
      <div id="x5-card-link-mount"></div>
    </div>
  `;
  document.body.appendChild(cardLinkModal);

  let cardLinkWidget: { refresh: () => void } | null = null;
  async function ensureCardLinkWidget() {
    if (cardLinkWidget) return cardLinkWidget;
    const { mountCardLinkWidget } = await import("../components/cardLinkWidget");
    cardLinkWidget = mountCardLinkWidget({
      container: cardLinkModal.querySelector("#x5-card-link-mount") as HTMLElement,
      compact: true,
      onDonationCredited: async () => {
        await refreshState();
        onStateSync?.(state);
      },
    });
    return cardLinkWidget;
  }

  function openCardLinkModal() {
    profileModal.classList.remove("open");
    cardLinkModal.classList.add("open");
    void ensureCardLinkWidget().then((w) => w.refresh());
  }
  byId("x5-card-link-close").onclick = () => cardLinkModal.classList.remove("open");
  cardLinkModal.addEventListener("click", (e) => {
    if (e.target === cardLinkModal) cardLinkModal.classList.remove("open");
  });
  byId("x5-btn-open-card-link").onclick = () => openCardLinkModal();

  // Global sound switch inside Profile settings
  const soundToggleBtn = byId("x5-sound-toggle");
  const soundToggleLbl = byId("x5-sound-toggle-lbl");
  const syncSoundSwitchUI = () => {
    const on = isSoundOn();
    soundToggleBtn.setAttribute("aria-checked", on ? "true" : "false");
    soundToggleBtn.classList.toggle("is-on", on);
    soundToggleLbl.textContent = on ? "Вкл" : "Выкл";
  };
  syncSoundSwitchUI();
  soundToggleBtn.onclick = () => {
    const next = !isSoundOn();
    setSoundOn(next);
    syncSoundSwitchUI();
    if (next) playSfx("click");
  };
  window.addEventListener(SOUND_CHANGE_EVENT, syncSoundSwitchUI);

  document.addEventListener("click", (e) => {
    const trigger = (e.target as HTMLElement | null)?.closest("[data-open-card-link]");
    if (trigger) {
      e.preventDefault();
      openCardLinkModal();
    }
  });

  await refreshState();
  void postAction("/x5/visit", { section: activePage === "holiday" ? "achievements" : activePage });

  const params = new URLSearchParams(window.location.search);
  if (params.get("modal") === "profile") openProfile();
  if (params.get("modal") === "family") openFamily();
  if (params.get("modal") === "card") openCardLinkModal();

  const setContextRegionLabel = (label: string) => {
    const ctxEl = document.getElementById("x5-hud-context-region");
    if (ctxEl && label.trim()) ctxEl.textContent = label.trim();
  };

  return {
    getState: () => state,
    refreshState,
    postAction,
    switchGender,
    openProfile,
    openFamily,
    openCardLinkModal,
    renderTopHud,
    setContextRegionLabel,
    navigateSeamless,
    maybeTriggerAutoMilestone,
  };
}
