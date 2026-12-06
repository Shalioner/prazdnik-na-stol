import { apiClient } from "../core/transport";
import { SHELF_INSPECTOR_CASES } from "./curriculum";
import { evaluateShelfInspectorAnswer } from "./engine";
import { playSfx } from "./sfxAdapter";
import type { MascotPose, ShelfCase } from "./types";

export interface ShelfGameCallbacks {
  onMascotReaction: (pose: MascotPose, speech: string) => void;
  onFinish: (result: {
    score: number;
    correctCount: number;
    totalCount: number;
    won: boolean;
    ratingGain: number;
    pointsEarned: number;
    cityName: string;
    apiResponse?: unknown;
  }) => void | Promise<void>;
  onBackToMenu: () => void;
}

const ROUND_SECONDS = 60;

export function mountShelfInspectorGame(
  container: HTMLElement,
  callbacks: ShelfGameCallbacks,
): () => void {
  const cases: ShelfCase[] = [...SHELF_INSPECTOR_CASES];
  let index = 0;
  let score = 0;
  let streak = 0;
  let correctCount = 0;
  let remainingSec = ROUND_SECONDS;
  let locked = false;
  let finished = false;
  let timerId: number | null = null;
  let nextTimeoutId: number | null = null;

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function stopTimers() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    if (nextTimeoutId !== null) {
      window.clearTimeout(nextTimeoutId);
      nextTimeoutId = null;
    }
  }

  async function finishGame(reason: "completed" | "timeout") {
    if (finished) return;
    finished = true;
    stopTimers();

    const won = correctCount >= Math.ceil(cases.length * 0.6);
    playSfx(won ? "unlock" : "click");

    let ratingGain = score;
    let pointsEarned = Math.max(10, Math.round(score / 4));
    let donatedAdded = 0;
    let cityName = "";
    let apiResponse: unknown = null;

    try {
      const res = await apiClient.post<Record<string, unknown>>("/x5/game-finish", {
        gameId: "shelf_inspector",
        score,
        won,
      });
      apiResponse = res;
      const data = res?.data as
        | {
            reward?: { ratingGain?: number; pointsEarned?: number; donatedAdded?: number };
            x5?: { supportedCity?: { name?: string } };
          }
        | undefined;
      if (data?.reward?.ratingGain !== undefined) ratingGain = Number(data.reward.ratingGain);
      if (data?.reward?.pointsEarned !== undefined) pointsEarned = Number(data.reward.pointsEarned);
      if (data?.reward?.donatedAdded !== undefined) donatedAdded = Number(data.reward.donatedAdded);
      if (data?.x5?.supportedCity?.name) cityName = String(data.x5.supportedCity.name);
    } catch {
      // fallback to local summary
    }

    callbacks.onMascotReaction(
      won ? "hand-heart" : "neutral-front",
      won
        ? `Проверка завершена. Верных решений: ${correctCount} из ${cases.length}, набрано ${score} очков.`
        : `Раунд завершён (${reason === "timeout" ? "время вышло" : "все этикетки проверены"}). Попробуй ещё раз — нормы уже знакомы.`,
    );

    await callbacks.onFinish({
      score,
      correctCount,
      totalCount: cases.length,
      won,
      ratingGain,
      pointsEarned,
      cityName,
      apiResponse,
    });

    container.innerHTML = `
      <div class="learn-card shelf-result">
        <div class="learn-step-tag">Итоги смены · Ревизор полки</div>
        <h2 class="learn-card-title">${won ? "Полка проверена без промахов" : "Смена завершена"}</h2>
        <p class="learn-muted">
          ${reason === "timeout" ? "Время раунда вышло." : "Все условные этикетки проверены."}
          Верных решений: <strong>${correctCount} из ${cases.length}</strong>.
        </p>
        <div class="shelf-metrics-grid">
          <div class="shelf-metric">
            <span class="shelf-metric-label">Очки раунда</span>
            <strong class="shelf-metric-val">${score}</strong>
          </div>
          <div class="shelf-metric">
            <span class="shelf-metric-label">В общий рейтинг</span>
            <strong class="shelf-metric-val">+${ratingGain}</strong>
          </div>
          <div class="shelf-metric">
            <span class="shelf-metric-label">Баллы X5</span>
            <strong class="shelf-metric-val">+${pointsEarned}</strong>
          </div>
        </div>
        ${
          cityName
            ? `<p class="learn-muted">Очки также зачислены в рейтинг города: <strong>${escapeHtml(cityName)}</strong>.</p>`
            : ""
        }
        ${
          donatedAdded > 0
            ? `<p class="learn-muted">+${donatedAdded} ₽ в реестр фонда (демо: условный взнос партнёра-спонсора).</p>`
            : ""
        }
        <div class="learn-actions-row">
          <button type="button" class="learn-btn learn-btn-primary" id="shelf-replay-btn">Сыграть ещё раз</button>
          <button type="button" class="learn-btn learn-btn-ghost" id="shelf-menu-btn">К модулям обучения</button>
        </div>
      </div>
    `;

    container.querySelector<HTMLButtonElement>("#shelf-replay-btn")?.addEventListener("click", () => {
      playSfx("click");
      index = 0;
      score = 0;
      streak = 0;
      correctCount = 0;
      remainingSec = ROUND_SECONDS;
      locked = false;
      finished = false;
      startRound();
    });

    container.querySelector<HTMLButtonElement>("#shelf-menu-btn")?.addEventListener("click", () => {
      playSfx("click");
      callbacks.onBackToMenu();
    });
  }

  function handleDecision(userSaysCompliant: boolean) {
    if (locked || finished) return;
    const item = cases[index];
    if (!item) return;

    locked = true;
    const res = evaluateShelfInspectorAnswer(
      item.isCompliant,
      userSaysCompliant,
      streak,
      remainingSec,
    );
    streak = res.nextStreak;
    score += res.pointsDelta;
    if (res.correct) correctCount += 1;

    playSfx(res.correct ? "success" : "error");
    callbacks.onMascotReaction(
      res.correct ? "jump-wave" : "neutral-34",
      res.correct
        ? `Верно (+${res.pointsDelta} очков). ${item.explanation}`
        : `Мимо. Правильный вердикт — «${item.verdictTitle}». ${item.explanation}`,
    );

    const feedbackEl = container.querySelector<HTMLElement>("#shelf-feedback");
    if (feedbackEl) {
      feedbackEl.className = `learn-feedback show ${res.correct ? "ok" : "err"}`;
      feedbackEl.innerHTML = `
        <strong>${res.correct ? `Верно (+${res.pointsDelta} очков)` : `Неверно · Правильно: ${item.verdictTitle}`}</strong>
        <p>${escapeHtml(item.explanation)}</p>
        <a class="learn-source-link" href="${escapeHtml(item.source.url)}" target="_blank" rel="noopener noreferrer">
          Источник: ${escapeHtml(item.source.code)} (${escapeHtml(item.source.clause)})
        </a>
      `;
    }

    container.querySelectorAll<HTMLButtonElement>(".shelf-verdict-btn").forEach((btn) => {
      btn.disabled = true;
    });

    const nextBtn = container.querySelector<HTMLButtonElement>("#shelf-next-btn");
    if (nextBtn) {
      nextBtn.hidden = false;
      nextBtn.focus();
    }
  }

  function renderCase() {
    const item = cases[index];
    if (!item) {
      void finishGame("completed");
      return;
    }
    locked = false;

    container.innerHTML = `
      <div class="learn-card shelf-card">
        <div class="shelf-hud">
          <div class="shelf-hud-item">Этикетка <strong>${index + 1} / ${cases.length}</strong></div>
          <div class="shelf-hud-item">Очки <strong id="shelf-score-val">${score}</strong></div>
          <div class="shelf-hud-item">Серия <strong>${streak}</strong></div>
          <div class="shelf-hud-item shelf-timer">Время <strong id="shelf-time-val">${remainingSec} с</strong></div>
        </div>

        <div class="shelf-label-mock">
          <div class="shelf-label-top">
            <span class="shelf-badge">${escapeHtml(item.categoryLine)}</span>
            <span class="shelf-producer">${escapeHtml(item.producerNote)}</span>
          </div>
          <h2 class="shelf-product-title">${escapeHtml(item.productTitle)}</h2>
          <div class="shelf-composition">
            <span class="shelf-composition-label">Состав:</span>
            <span>${escapeHtml(item.composition)}</span>
          </div>
        </div>

        <div class="shelf-verdict-row">
          <button type="button" class="learn-btn learn-btn-primary shelf-verdict-btn" data-verdict="ok">
            По нормам (1)
          </button>
          <button type="button" class="learn-btn learn-btn-danger shelf-verdict-btn" data-verdict="bad">
            Нарушение (2)
          </button>
        </div>

        <div id="shelf-feedback" class="learn-feedback" aria-live="polite"></div>

        <div class="learn-actions-row">
          <button type="button" class="learn-btn learn-btn-primary" id="shelf-next-btn" hidden>
            ${index + 1 < cases.length ? "Следующая этикетка" : "Завершить смену"}
          </button>
          <button type="button" class="learn-btn learn-btn-ghost" id="shelf-exit-btn">
            Выйти к модулям
          </button>
        </div>
      </div>
    `;

    container
      .querySelector<HTMLButtonElement>('[data-verdict="ok"]')
      ?.addEventListener("click", () => handleDecision(true));
    container
      .querySelector<HTMLButtonElement>('[data-verdict="bad"]')
      ?.addEventListener("click", () => handleDecision(false));
    container.querySelector<HTMLButtonElement>("#shelf-next-btn")?.addEventListener("click", () => {
      playSfx("click");
      index += 1;
      renderCase();
    });
    container.querySelector<HTMLButtonElement>("#shelf-exit-btn")?.addEventListener("click", () => {
      playSfx("click");
      stopTimers();
      callbacks.onBackToMenu();
    });
  }

  function startRound() {
    stopTimers();
    callbacks.onMascotReaction(
      "neutral-front",
      "Смена «Ревизора полки» началась. Проверяй условные этикетки на соответствие ТР ТС и ГОСТ — клавиши 1 и 2 тоже работают.",
    );
    renderCase();
    timerId = window.setInterval(() => {
      if (finished) return;
      remainingSec = Math.max(0, remainingSec - 1);
      const timeEl = container.querySelector<HTMLElement>("#shelf-time-val");
      if (timeEl) timeEl.textContent = `${remainingSec} с`;
      if (remainingSec <= 0) {
        void finishGame("timeout");
      }
    }, 1000);
  }

  const onKeyDown = (ev: KeyboardEvent) => {
    if (finished) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
    if (!locked) {
      if (ev.key === "1" || ev.key === "ArrowLeft") {
        ev.preventDefault();
        handleDecision(true);
      } else if (ev.key === "2" || ev.key === "ArrowRight") {
        ev.preventDefault();
        handleDecision(false);
      }
    } else if (ev.key === "Enter" || ev.key === " ") {
      const nextBtn = container.querySelector<HTMLButtonElement>("#shelf-next-btn");
      if (nextBtn && !nextBtn.hidden) {
        ev.preventDefault();
        nextBtn.click();
      }
    }
  };

  window.addEventListener("keydown", onKeyDown);
  startRound();

  return () => {
    stopTimers();
    window.removeEventListener("keydown", onKeyDown);
  };
}
