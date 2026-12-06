/**
 * Интерактивный 2-минутный тур для жюри и координаторов БФ «Выручаем» (`?tour=1`).
 * Работает полностью автономно в браузере без сторонних зависимостей.
 */

export interface TourStep {
  title: string;
  body: string;
  selector?: string;
  onEnter?: () => void;
  actionLabel?: string;
  actionHref?: string;
}

const TOUR_STYLE_ID = "x5-jury-tour-style";

function ensureTourStyles(): void {
  if (document.getElementById(TOUR_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = TOUR_STYLE_ID;
  style.textContent = `
    .x5-tour-highlight {
      position: relative;
      z-index: 95 !important;
      outline: 3px solid #e30613 !important;
      outline-offset: 4px;
      box-shadow: 0 0 0 8px rgba(227, 6, 19, 0.16) !important;
      border-radius: 18px;
      transition: outline-color 0.2s ease, box-shadow 0.2s ease;
    }
    .x5-tour-card {
      position: fixed;
      right: 16px;
      bottom: 84px;
      z-index: 1200;
      width: min(390px, calc(100vw - 24px));
      background: #ffffff;
      color: #162119;
      border: 2px solid #2e8b22;
      border-radius: 18px;
      padding: 14px 16px;
      box-shadow: 0 18px 46px rgba(15, 29, 18, 0.24);
      font-family: inherit;
    }
    .x5-tour-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }
    .x5-tour-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 999px;
      background: #e9f6e8;
      color: #1f6b18;
      font-size: 11.5px;
      font-weight: 800;
    }
    .x5-tour-close {
      border: none;
      background: transparent;
      color: #5b6b5e;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 8px;
    }
    .x5-tour-title {
      margin: 0 0 5px;
      font-size: 15px;
      font-weight: 900;
      line-height: 1.25;
    }
    .x5-tour-body {
      margin: 0 0 12px;
      font-size: 13px;
      line-height: 1.45;
      color: #37453a;
    }
    .x5-tour-bar {
      height: 5px;
      border-radius: 999px;
      background: #e6efe6;
      overflow: hidden;
      margin-bottom: 10px;
    }
    .x5-tour-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, #3fa535, #e30613);
      transition: width 0.25s ease;
    }
    .x5-tour-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .x5-tour-btn {
      border: 1px solid #d4e0d4;
      background: #f5faf4;
      color: #162119;
      font-weight: 700;
      font-size: 12.5px;
      padding: 7px 12px;
      border-radius: 10px;
      cursor: pointer;
      text-decoration: none;
    }
    .x5-tour-btn.primary {
      background: #2e8b22;
      border-color: #2e8b22;
      color: #ffffff;
    }
    @media (max-width: 640px) {
      .x5-tour-card {
        left: 12px;
        right: 12px;
        bottom: 78px;
        width: auto;
      }
    }
    @media print {
      .x5-tour-card { display: none !important; }
    }
  `;
  document.head.appendChild(style);
}

export function startInteractiveTour(steps: TourStep[], initialStep = 0): void {
  if (!steps.length) return;
  ensureTourStyles();

  let current = Math.max(0, Math.min(steps.length - 1, initialStep));
  let highlighted: HTMLElement | null = null;

  const existing = document.getElementById("x5-jury-tour-card");
  if (existing) existing.remove();

  const card = document.createElement("aside");
  card.id = "x5-jury-tour-card";
  card.className = "x5-tour-card no-print";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Тур по проекту за 2 минуты");
  document.body.appendChild(card);

  const clearHighlight = () => {
    if (highlighted) {
      highlighted.classList.remove("x5-tour-highlight");
      highlighted = null;
    }
  };

  const cleanup = () => {
    clearHighlight();
    card.remove();
  };

  const render = () => {
    clearHighlight();
    const step = steps[current];
    try {
      step.onEnter?.();
    } catch {
      // ignore step side-effect error
    }
    if (step.selector) {
      const el = document.querySelector<HTMLElement>(step.selector);
      if (el) {
        highlighted = el;
        el.classList.add("x5-tour-highlight");
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    const pct = Math.round(((current + 1) / steps.length) * 100);
    const isLast = current === steps.length - 1;
    card.innerHTML = `
      <div class="x5-tour-head">
        <span class="x5-tour-badge">Тур для жюри · Шаг ${current + 1} из ${steps.length}</span>
        <button type="button" class="x5-tour-close" id="x5-tour-close" aria-label="Закрыть тур">×</button>
      </div>
      <div class="x5-tour-bar"><div class="x5-tour-bar-fill" style="width:${pct}%"></div></div>
      <h3 class="x5-tour-title">${step.title}</h3>
      <p class="x5-tour-body">${step.body}</p>
      <div class="x5-tour-actions">
        <button type="button" class="x5-tour-btn" id="x5-tour-prev" ${current === 0 ? "disabled" : ""}>← Назад</button>
        <div style="display:flex;gap:6px;align-items:center;">
          ${step.actionHref && step.actionLabel ? `<a class="x5-tour-btn" href="${step.actionHref}">${step.actionLabel}</a>` : ""}
          <button type="button" class="x5-tour-btn primary" id="x5-tour-next">${isLast ? "Завершить" : "Далее →"}</button>
        </div>
      </div>
    `;

    card.querySelector("#x5-tour-close")?.addEventListener("click", cleanup);
    card.querySelector("#x5-tour-prev")?.addEventListener("click", () => {
      if (current > 0) {
        current -= 1;
        render();
      }
    });
    card.querySelector("#x5-tour-next")?.addEventListener("click", () => {
      if (isLast) {
        cleanup();
      } else {
        current += 1;
        render();
      }
    });
  };

  render();
}
