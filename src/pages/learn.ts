import { initX5Shell } from "../game/shell";
import { LEARN_MODULES } from "../learn/curriculum";
import {
  calculatePlateNutrition,
  checkCompareLabelsAnswer,
  checkFactAnswer,
  checkFindExtraAnswer,
  getModuleById,
  getModuleProgressStats,
  isGameUnlocked,
  isModuleCompleted,
  loadLearnProgress,
  markStepCompleted,
  resetLearnProgress,
  saveLearnProgress,
} from "../learn/engine";
import { playSfx } from "../learn/sfxAdapter";
import { mountShelfInspectorGame } from "../learn/shelfGame";
import type {
  BuildPlateStep,
  CompareLabelsStep,
  FactStep,
  FindExtraStep,
  LearnProgress,
  LessonStep,
  MascotId,
  MascotPose,
  ModuleId,
} from "../learn/types";

type ScreenMode =
  | { view: "home" }
  | { view: "lesson"; moduleId: ModuleId; stepIndex: number }
  | { view: "module_done"; moduleId: ModuleId; unlockedGameNow: boolean }
  | { view: "game" };

const MASCOT_NAME: Record<MascotId, string> = {
  squirrel: "Белка",
  hedgehog: "Ёжик",
};

const MASCOT_TAP_LINES: Record<MascotId, string[]> = {
  squirrel: [
    "Нажимай на любой модуль — я покажу, как считать КБЖУ по действующим нормам РФ.",
    "В тарелке важен баланс: белок для сытности, сложные углеводы для энергии, жиры в меру.",
    "Любой факт в уроках можно перепроверить по ссылке «Источник» под карточкой.",
  ],
  hedgehog: [
    "Состав всегда читаю с первого слова: чего больше по массе, то и стоит в начале.",
    "На этикетке молока и мяса буква и точное наименование говорят больше, чем дизайн пачки.",
    "Пройди оба модуля — и откроется смена «Ревизора полки» на время.",
  ],
};

function mascotSrc(id: MascotId, pose: MascotPose): string {
  return `./assets/mascots/${id}-${pose}.webp`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const workspaceEl = document.getElementById("learn-workspace") as HTMLElement;
const mascotFigureWrap = document.getElementById("mascot-figure-wrap") as HTMLElement;
const mascotSpeakerEl = document.getElementById("mascot-speaker") as HTMLElement;
const mascotSpeechTextEl = document.getElementById("mascot-speech-text") as HTMLElement;
const mascotSwitchRow = document.getElementById("mascot-switch-row") as HTMLElement;
const resetBtn = document.getElementById("learn-reset-btn") as HTMLButtonElement;

let progress: LearnProgress = loadLearnProgress();
let screen: ScreenMode = { view: "home" };
let activeMascot: MascotId = "squirrel";
let activePose: MascotPose = "neutral-front";
let tapCounter = 0;
let cleanupShelfGame: (() => void) | null = null;
let selectedPlateIds: string[] = [];

resetBtn.addEventListener("click", () => {
  playSfx("click");
  if (cleanupShelfGame) {
    cleanupShelfGame();
    cleanupShelfGame = null;
  }
  progress = resetLearnProgress();
  selectedPlateIds = [];
  screen = { view: "home" };
  render();
});

function setSpeech(speaker: string, text: string) {
  mascotSpeakerEl.textContent = speaker;
  mascotSpeechTextEl.textContent = text;
}

function renderMascotPanel(mode: "duo" | "single", mascot: MascotId, pose: MascotPose) {
  activeMascot = mascot;
  activePose = pose;

  mascotSwitchRow.querySelectorAll<HTMLButtonElement>("[data-mascot-tap]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mascotTap === mascot);
  });

  if (mode === "duo") {
    mascotFigureWrap.innerHTML = `
      <div class="mascot-duo-row">
        <button type="button" class="mascot-stage-btn" data-mascot-click="squirrel" aria-label="Поговорить с Белкой">
          <img class="mascot-img" src="${mascotSrc("squirrel", pose === "hand-heart" ? "hand-heart" : "neutral-34")}" alt="Белка-учитель" />
        </button>
        <button type="button" class="mascot-stage-btn" data-mascot-click="hedgehog" aria-label="Поговорить с Ёжиком">
          <img class="mascot-img" src="${mascotSrc("hedgehog", pose === "hand-heart" ? "hand-heart" : "neutral-34")}" alt="Ёжик-учитель" />
        </button>
      </div>
    `;
  } else {
    const jumpClass = pose === "jump-wave" ? " is-jumping" : "";
    mascotFigureWrap.innerHTML = `
      <button type="button" class="mascot-stage-btn" data-mascot-click="${mascot}" aria-label="Реакция учителя ${MASCOT_NAME[mascot]}">
        <img class="mascot-img${jumpClass}" src="${mascotSrc(mascot, pose)}" alt="${MASCOT_NAME[mascot]}-учитель" />
      </button>
    `;
  }

  mascotFigureWrap.querySelectorAll<HTMLButtonElement>("[data-mascot-click]").forEach((btn) => {
    const id = (btn.dataset.mascotClick as MascotId) || "squirrel";
    btn.addEventListener("click", () => handleMascotInteract(id));
    btn.addEventListener("mouseenter", () => {
      const img = btn.querySelector<HTMLImageElement>("img");
      if (img && activePose === "neutral-front") {
        img.src = mascotSrc(id, "neutral-34");
      }
    });
    btn.addEventListener("mouseleave", () => {
      const img = btn.querySelector<HTMLImageElement>("img");
      if (img && activePose === "neutral-front") {
        img.src = mascotSrc(id, "neutral-front");
      }
    });
  });
}

function handleMascotInteract(id: MascotId) {
  playSfx("jump");
  const lines = MASCOT_TAP_LINES[id];
  const line = lines[tapCounter % lines.length];
  tapCounter += 1;
  setSpeech(MASCOT_NAME[id], line);
  renderMascotPanel(screen.view === "home" ? "duo" : "single", id, "jump-wave");
}

mascotSwitchRow.querySelectorAll<HTMLButtonElement>("[data-mascot-tap]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.mascotTap as MascotId;
    handleMascotInteract(id);
  });
});

function openModule(moduleId: ModuleId, resumeStepIndex?: number) {
  const mod = getModuleById(moduleId);
  if (!mod) return;
  const doneSet = new Set(progress.completedStepIds);
  const firstPending = mod.steps.findIndex((s) => !doneSet.has(s.id));
  const stepIndex =
    typeof resumeStepIndex === "number"
      ? Math.max(0, Math.min(mod.steps.length - 1, resumeStepIndex))
      : firstPending >= 0
        ? firstPending
        : 0;

  progress = saveLearnProgress({
    ...progress,
    currentModuleId: moduleId,
    currentStepIndex: stepIndex,
  });
  selectedPlateIds = [];
  screen = { view: "lesson", moduleId, stepIndex };
  render();
}

function renderHome() {
  if (cleanupShelfGame) {
    cleanupShelfGame();
    cleanupShelfGame = null;
  }

  const unlocked = isGameUnlocked(progress);
  const totalSteps = LEARN_MODULES.reduce((acc, m) => acc + m.steps.length, 0);
  const doneSteps = progress.completedStepIds.length;
  const totalPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;

  renderMascotPanel("duo", activeMascot, unlocked ? "hand-heart" : "neutral-34");
  setSpeech(
    "Белка и Ёжик",
    unlocked
      ? "Оба модуля пройдены. Можно повторять уроки или выходить на смену «Ревизора полки»."
      : doneSteps > 0
        ? `Пройдено ${doneSteps} из ${totalSteps} шагов. Продолжай с места остановки — прогресс сохранён.`
        : "Привет. Мы Белка и Ёжик — проведём тебя через два коротких модуля и откроем игру «Ревизор полки».",
  );

  const canResume =
    progress.currentModuleId !== null &&
    doneSteps > 0 &&
    doneSteps < totalSteps;

  const modulesHtml = LEARN_MODULES.map((mod) => {
    const st = getModuleProgressStats(progress, mod.id);
    const done = isModuleCompleted(progress, mod.id);
    const btnText = done ? "Повторить модуль" : st.done > 0 ? "Продолжить" : "Начать модуль";
    return `
      <article class="module-card ${done ? "completed" : ""}">
        <div>
          <div class="learn-step-tag">${done ? "Пройден" : `Шаги: ${st.done} / ${st.total}`}</div>
          <h3>${escapeHtml(mod.title)}</h3>
          <p class="learn-muted">${escapeHtml(mod.subtitle)}</p>
        </div>
        <div>
          <div class="learn-progress-bar" aria-hidden="true">
            <div class="learn-progress-fill" style="width:${st.pct}%"></div>
          </div>
          <div class="learn-actions-row" style="margin-top:12px;">
            <button type="button" class="learn-btn learn-btn-primary" data-open-module="${mod.id}">
              ${btnText}
            </button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  workspaceEl.innerHTML = `
    <div class="learn-card">
      <div class="learn-step-header">
        <span class="learn-step-tag">Прогресс обучения · ${doneSteps} / ${totalSteps}</span>
        ${
          canResume
            ? `<button type="button" class="learn-btn learn-btn-ghost" id="learn-resume-btn">Продолжить с места</button>`
            : ""
        }
      </div>
      <h2 class="learn-card-title">Два модуля и практика на этикетках</h2>
      <p class="learn-muted">
        Все цифры и нормы взяты из действующих МР 2.3.1.0253-21, ТР ТС 022/2011, 033/2013, 034/2013 и ГОСТ.
        На каждой карточке есть прямая ссылка на источник.
      </p>
      <div class="learn-progress-bar" aria-label="Общий прогресс: ${totalPct}%">
        <div class="learn-progress-fill" style="width:${totalPct}%"></div>
      </div>

      <div class="modules-grid">
        ${modulesHtml}
      </div>

      <div class="shelf-unlock-card ${unlocked ? "" : "locked"}">
        <div>
          <h3>Мини-игра «Ревизор полки»</h3>
          <p>
            ${
              unlocked
                ? `Открыта. Проверяй условные этикетки на время и зачисляй очки в общий рейтинг. Рекорд: ${progress.shelfGameBestScore}.`
                : "Откроется автоматически после прохождения обоих модулей («Стандарт питания» и «Чтение состава»)."
            }
          </p>
        </div>
        <button
          type="button"
          class="learn-btn ${unlocked ? "learn-btn-primary" : "learn-btn-ghost"}"
          id="learn-open-game-btn"
          ${unlocked ? "" : "disabled"}
        >
          ${unlocked ? "Запустить «Ревизора полки»" : "Сначала пройди 2 модуля"}
        </button>
      </div>
    </div>
  `;

  workspaceEl.querySelectorAll<HTMLButtonElement>("[data-open-module]").forEach((btn) => {
    btn.addEventListener("click", () => {
      playSfx("click");
      openModule(btn.dataset.openModule as ModuleId);
    });
  });

  workspaceEl.querySelector<HTMLButtonElement>("#learn-resume-btn")?.addEventListener("click", () => {
    playSfx("click");
    if (progress.currentModuleId) {
      openModule(progress.currentModuleId, progress.currentStepIndex);
    }
  });

  workspaceEl
    .querySelector<HTMLButtonElement>("#learn-open-game-btn")
    ?.addEventListener("click", () => {
      if (!isGameUnlocked(progress)) return;
      playSfx("click");
      screen = { view: "game" };
      render();
    });
}

function renderSourceFooter(step: LessonStep): string {
  return `
    <div class="learn-source-footer">
      <span>Нормативная база: <strong>${escapeHtml(step.source.code)}</strong> (${escapeHtml(step.source.clause)})</span>
      <a class="learn-source-link" href="${escapeHtml(step.source.url)}" target="_blank" rel="noopener noreferrer">
        Источник
      </a>
    </div>
  `;
}

function renderLesson(moduleId: ModuleId, stepIndex: number) {
  const mod = getModuleById(moduleId);
  if (!mod) {
    screen = { view: "home" };
    render();
    return;
  }
  const step = mod.steps[stepIndex];
  if (!step) {
    screen = { view: "home" };
    render();
    return;
  }

  const pct = Math.round(((stepIndex + 1) / mod.steps.length) * 100);
  const alreadyDone = progress.completedStepIds.includes(step.id);

  renderMascotPanel("single", step.teacher, "neutral-front");
  setSpeech(MASCOT_NAME[step.teacher], step.introSpeech);

  let bodyHtml = "";
  if (step.kind === "fact") {
    bodyHtml = renderFactBody(step);
  } else if (step.kind === "find_extra") {
    bodyHtml = renderFindExtraBody(step);
  } else if (step.kind === "build_plate") {
    bodyHtml = renderBuildPlateBody(step);
  } else if (step.kind === "compare_labels") {
    bodyHtml = renderCompareLabelsBody(step);
  }

  workspaceEl.innerHTML = `
    <article class="learn-card" data-step-kind="${step.kind}" data-step-id="${step.id}">
      <div class="learn-step-header">
        <span class="learn-step-tag">${escapeHtml(mod.title)} · Шаг ${stepIndex + 1} из ${mod.steps.length}</span>
        <button type="button" class="learn-pill-btn" id="lesson-back-home">К списку модулей</button>
      </div>
      <div class="learn-progress-bar" aria-hidden="true">
        <div class="learn-progress-fill" style="width:${pct}%"></div>
      </div>
      <h2 class="learn-card-title">${escapeHtml(step.title)}</h2>
      ${step.disclaimer ? `<div class="learn-disclaimer">${escapeHtml(step.disclaimer)}</div>` : ""}
      ${bodyHtml}
      <div id="step-feedback" class="learn-feedback" aria-live="polite"></div>
      <div class="learn-actions-row">
        ${
          stepIndex > 0
            ? `<button type="button" class="learn-btn learn-btn-ghost" id="step-prev-btn">Назад</button>`
            : ""
        }
        <button type="button" class="learn-btn learn-btn-primary" id="step-next-btn" ${alreadyDone ? "" : "hidden"}>
          ${stepIndex + 1 < mod.steps.length ? "Следующий шаг" : "Завершить модуль"}
        </button>
      </div>
      ${renderSourceFooter(step)}
    </article>
  `;

  workspaceEl.querySelector<HTMLButtonElement>("#lesson-back-home")?.addEventListener("click", () => {
    playSfx("click");
    screen = { view: "home" };
    render();
  });

  workspaceEl.querySelector<HTMLButtonElement>("#step-prev-btn")?.addEventListener("click", () => {
    playSfx("click");
    openModule(moduleId, stepIndex - 1);
  });

  const onStepSuccess = (explanation: string) => {
    const result = markStepCompleted(progress, step);
    progress = result.progress;
    playSfx(result.newlyUnlockedGame ? "unlock" : "success");
    renderMascotPanel("single", step.teacher, "jump-wave");
    setSpeech(MASCOT_NAME[step.teacher], step.successSpeech);

    const fb = workspaceEl.querySelector<HTMLElement>("#step-feedback");
    if (fb) {
      fb.className = "learn-feedback show ok";
      fb.innerHTML = `<strong>Верно</strong><p>${escapeHtml(explanation)}</p>`;
    }

    const nextBtn = workspaceEl.querySelector<HTMLButtonElement>("#step-next-btn");
    if (nextBtn) {
      nextBtn.hidden = false;
      nextBtn.dataset.unlockedNow = result.newlyUnlockedGame ? "1" : "0";
    }
  };

  const onStepError = (customMsg?: string) => {
    playSfx("error");
    renderMascotPanel("single", step.teacher, "neutral-34");
    setSpeech(MASCOT_NAME[step.teacher], step.hintSpeech);

    const fb = workspaceEl.querySelector<HTMLElement>("#step-feedback");
    if (fb) {
      fb.className = "learn-feedback show err";
      fb.innerHTML = `<strong>Попробуй ещё раз</strong><p>${escapeHtml(customMsg || step.hintSpeech)}</p>`;
    }
  };

  workspaceEl.querySelector<HTMLButtonElement>("#step-next-btn")?.addEventListener("click", (ev) => {
    playSfx("click");
    const btn = ev.currentTarget as HTMLButtonElement;
    if (stepIndex + 1 < mod.steps.length) {
      openModule(moduleId, stepIndex + 1);
    } else {
      screen = {
        view: "module_done",
        moduleId,
        unlockedGameNow: btn.dataset.unlockedNow === "1",
      };
      render();
    }
  });

  if (step.kind === "fact") {
    bindFactStep(step, onStepSuccess, onStepError);
  } else if (step.kind === "find_extra") {
    bindFindExtraStep(step, onStepSuccess, onStepError);
  } else if (step.kind === "build_plate") {
    bindBuildPlateStep(step, onStepSuccess, onStepError);
  } else if (step.kind === "compare_labels") {
    bindCompareLabelsStep(step, onStepSuccess, onStepError);
  }
}

function renderFactBody(step: FactStep): string {
  const factsHtml = step.facts.map((f) => `<li>${escapeHtml(f)}</li>`).join("");
  const optsHtml = step.options
    .map(
      (opt) => `
      <button type="button" class="learn-option-btn" data-fact-opt="${opt.id}">
        ${escapeHtml(opt.label)}
      </button>
    `,
    )
    .join("");
  return `
    <ul class="facts-list">${factsHtml}</ul>
    <p class="learn-question">${escapeHtml(step.question)}</p>
    <div class="learn-options">${optsHtml}</div>
  `;
}

function bindFactStep(
  step: FactStep,
  onSuccess: (explanation: string) => void,
  onError: (msg?: string) => void,
) {
  const buttons = workspaceEl.querySelectorAll<HTMLButtonElement>("[data-fact-opt]");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const optId = btn.dataset.factOpt || "";
      const ok = checkFactAnswer(step, optId);
      buttons.forEach((b) => b.classList.remove("wrong"));
      if (ok) {
        btn.classList.add("correct");
        buttons.forEach((b) => {
          b.disabled = true;
        });
        onSuccess(step.explanation);
      } else {
        btn.classList.add("wrong");
        onError();
      }
    });
  });
}

function renderFindExtraBody(step: FindExtraStep): string {
  const tokensHtml = step.ingredients
    .map(
      (ing) => `
      <button type="button" class="ingredient-chip" data-ing-id="${ing.id}">
        ${escapeHtml(ing.label)}
      </button>
    `,
    )
    .join("");

  return `
    <div class="label-mock-box">
      <h3 class="label-mock-title">${escapeHtml(step.productTitle)}</h3>
      <p class="label-mock-sub">${escapeHtml(step.productSubtitle)}</p>
      <p class="learn-question">${escapeHtml(step.taskPrompt)}</p>
      <div class="ingredients-wrap">${tokensHtml}</div>
    </div>
  `;
}

function bindFindExtraStep(
  step: FindExtraStep,
  onSuccess: (explanation: string) => void,
  onError: (msg?: string) => void,
) {
  const chips = workspaceEl.querySelectorAll<HTMLButtonElement>("[data-ing-id]");
  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const ingId = chip.dataset.ingId || "";
      const ok = checkFindExtraAnswer(step, ingId);
      chips.forEach((c) => c.classList.remove("wrong"));
      if (ok) {
        chip.classList.add("correct");
        chips.forEach((c) => {
          c.disabled = true;
        });
        onSuccess(step.explanation);
      } else {
        chip.classList.add("wrong");
        onError();
      }
    });
  });
}

function renderBuildPlateBody(step: BuildPlateStep): string {
  const foodsHtml = step.foods
    .map((f) => {
      const selected = selectedPlateIds.includes(f.id);
      return `
        <button
          type="button"
          class="plate-food-btn ${selected ? "selected" : ""}"
          data-plate-food="${f.id}"
          draggable="true"
          aria-pressed="${selected ? "true" : "false"}"
        >
          <span class="plate-food-name">${escapeHtml(f.name)}</span>
          <span class="plate-food-meta">${escapeHtml(f.portionLabel)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <p class="learn-muted">${escapeHtml(step.taskPrompt)}</p>
    <div class="plate-builder-grid">
      <div class="plate-foods-list" id="plate-foods-list">${foodsHtml}</div>
      <div class="plate-dropzone" id="plate-dropzone" aria-label="Твоя тарелка">
        <strong>Твоя тарелка (<span id="plate-count">0</span> / ${step.target.maxItems})</strong>
        <div class="learn-muted" style="font-size:12.5px;">${escapeHtml(step.target.referenceLabel)}</div>
        <div class="plate-stats-grid" id="plate-stats-grid"></div>
        <div id="plate-status-box"></div>
        <button type="button" class="learn-btn learn-btn-primary" id="plate-check-btn">
          Проверить тарелку
        </button>
      </div>
    </div>
  `;
}

function bindBuildPlateStep(
  step: BuildPlateStep,
  onSuccess: (explanation: string) => void,
  onError: (msg?: string) => void,
) {
  const statsGrid = workspaceEl.querySelector<HTMLElement>("#plate-stats-grid");
  const statusBox = workspaceEl.querySelector<HTMLElement>("#plate-status-box");
  const countEl = workspaceEl.querySelector<HTMLElement>("#plate-count");
  const dropzone = workspaceEl.querySelector<HTMLElement>("#plate-dropzone");
  const checkBtn = workspaceEl.querySelector<HTMLButtonElement>("#plate-check-btn");

  const updatePlateView = () => {
    const res = calculatePlateNutrition(step, selectedPlateIds);
    if (countEl) countEl.textContent = String(res.itemCount);

    workspaceEl.querySelectorAll<HTMLButtonElement>("[data-plate-food]").forEach((btn) => {
      const isSel = selectedPlateIds.includes(btn.dataset.plateFood || "");
      btn.classList.toggle("selected", isSel);
      btn.setAttribute("aria-pressed", isSel ? "true" : "false");
    });

    if (statsGrid) {
      statsGrid.innerHTML = `
        <div class="plate-stat"><span>Калории (${res.dailyCoveragePct}% сут.)</span><strong>${res.totalKcal} ккал</strong></div>
        <div class="plate-stat"><span>Белки (${res.energySharePct.protein}%)</span><strong>${res.totalProteinG} г</strong></div>
        <div class="plate-stat"><span>Жиры (${res.energySharePct.fat}%)</span><strong>${res.totalFatG} г</strong></div>
        <div class="plate-stat"><span>Углеводы (${res.energySharePct.carbs}%)</span><strong>${res.totalCarbsG} г</strong></div>
      `;
    }

    if (statusBox) {
      if (res.ok) {
        statusBox.innerHTML = `<div class="plate-ok-badge">Баланс в норме — можно проверять.</div>`;
      } else {
        statusBox.innerHTML = `<ul class="plate-issues">${res.issues.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`;
      }
    }
  };

  const toggleFood = (foodId: string) => {
    playSfx("click");
    if (selectedPlateIds.includes(foodId)) {
      selectedPlateIds = selectedPlateIds.filter((id) => id !== foodId);
    } else {
      selectedPlateIds = [...selectedPlateIds, foodId];
    }
    updatePlateView();
  };

  workspaceEl.querySelectorAll<HTMLButtonElement>("[data-plate-food]").forEach((btn) => {
    const id = btn.dataset.plateFood || "";
    btn.addEventListener("click", () => toggleFood(id));
    btn.addEventListener("dragstart", (ev) => {
      ev.dataTransfer?.setData("text/plain", id);
    });
  });

  if (dropzone) {
    dropzone.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      dropzone.classList.add("drag-over");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("drag-over");
    });
    dropzone.addEventListener("drop", (ev) => {
      ev.preventDefault();
      dropzone.classList.remove("drag-over");
      const id = ev.dataTransfer?.getData("text/plain");
      if (id && !selectedPlateIds.includes(id)) {
        toggleFood(id);
      }
    });
  }

  checkBtn?.addEventListener("click", () => {
    const res = calculatePlateNutrition(step, selectedPlateIds);
    if (res.ok) {
      onSuccess(step.explanation);
    } else {
      onError(res.issues[0] || step.hintSpeech);
    }
  });

  updatePlateView();
}

function renderCompareLabelsBody(step: CompareLabelsStep): string {
  const cardsHtml = step.labels
    .map(
      (lbl) => `
      <button type="button" class="label-choice-card" data-label-choice="${lbl.id}">
        ${lbl.categoryBadge ? `<span class="learn-step-tag">${escapeHtml(lbl.categoryBadge)}</span>` : ""}
        <h3 class="label-choice-title">${escapeHtml(lbl.title)}</h3>
        <span class="label-mock-sub">${escapeHtml(lbl.producerNote)}</span>
        <p class="learn-muted" style="color:var(--x5-ink);"><strong>Состав:</strong> ${escapeHtml(lbl.composition)}</p>
        <ul class="label-choice-meta">
          ${lbl.metaRows
            .map(
              (r) =>
                `<li><span>${escapeHtml(r.label)}</span><strong>${escapeHtml(r.value)}</strong></li>`,
            )
            .join("")}
        </ul>
      </button>
    `,
    )
    .join("");

  return `
    <p class="learn-question">${escapeHtml(step.taskPrompt)}</p>
    <div class="compare-grid">${cardsHtml}</div>
  `;
}

function bindCompareLabelsStep(
  step: CompareLabelsStep,
  onSuccess: (explanation: string) => void,
  onError: (msg?: string) => void,
) {
  const cards = workspaceEl.querySelectorAll<HTMLButtonElement>("[data-label-choice]");
  cards.forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.labelChoice || "";
      const ok = checkCompareLabelsAnswer(step, id);
      cards.forEach((c) => c.classList.remove("wrong"));
      if (ok) {
        card.classList.add("correct");
        cards.forEach((c) => {
          c.disabled = true;
        });
        onSuccess(step.explanation);
      } else {
        card.classList.add("wrong");
        onError();
      }
    });
  });
}

function renderModuleDone(moduleId: ModuleId, unlockedGameNow: boolean) {
  const mod = getModuleById(moduleId);
  const teacher: MascotId = mod?.leadTeacher || "squirrel";
  const otherMod = LEARN_MODULES.find((m) => m.id !== moduleId);
  const gameUnlocked = isGameUnlocked(progress);

  renderMascotPanel("single", teacher, "hand-heart");
  setSpeech(
    MASCOT_NAME[teacher],
    gameUnlocked
      ? "Модуль завершён. Оба модуля пройдены — смена «Ревизора полки» открыта."
      : `Модуль «${mod?.title || ""}» пройден. Остался второй модуль — и откроется игра «Ревизор полки».`,
  );

  workspaceEl.innerHTML = `
    <div class="learn-card">
      <span class="learn-step-tag">Модуль завершён</span>
      <h2 class="learn-card-title">${escapeHtml(mod?.title || "Модуль")} пройден</h2>
      <p class="learn-muted">
        ${
          unlockedGameNow || gameUnlocked
            ? "Ты освоил оба модуля: знаешь нормы питания МР 2.3.1.0253-21 и умеешь проверять этикетки по ТР ТС и ГОСТ. Мини-игра «Ревизор полки» разблокирована."
            : `Отличная работа. Переходи к модулю «${escapeHtml(otherMod?.title || "")}», чтобы открыть мини-игру «Ревизор полки».`
        }
      </p>
      <div class="learn-actions-row">
        ${
          gameUnlocked
            ? `<button type="button" class="learn-btn learn-btn-primary" id="done-play-game">Запустить «Ревизора полки»</button>`
            : otherMod
              ? `<button type="button" class="learn-btn learn-btn-primary" id="done-next-mod">Перейти к «${escapeHtml(otherMod.title)}»</button>`
              : ""
        }
        <button type="button" class="learn-btn learn-btn-ghost" id="done-home-btn">На главную обучения</button>
      </div>
    </div>
  `;

  workspaceEl.querySelector<HTMLButtonElement>("#done-play-game")?.addEventListener("click", () => {
    playSfx("click");
    screen = { view: "game" };
    render();
  });

  workspaceEl.querySelector<HTMLButtonElement>("#done-next-mod")?.addEventListener("click", () => {
    playSfx("click");
    if (otherMod) openModule(otherMod.id, 0);
  });

  workspaceEl.querySelector<HTMLButtonElement>("#done-home-btn")?.addEventListener("click", () => {
    playSfx("click");
    screen = { view: "home" };
    render();
  });
}

function renderGame() {
  if (cleanupShelfGame) {
    cleanupShelfGame();
    cleanupShelfGame = null;
  }

  renderMascotPanel("single", "hedgehog", "neutral-front");
  cleanupShelfGame = mountShelfInspectorGame(workspaceEl, {
    onMascotReaction: (pose, speech) => {
      const who: MascotId = pose === "jump-wave" ? "squirrel" : "hedgehog";
      renderMascotPanel("single", who, pose);
      setSpeech(MASCOT_NAME[who], speech);
    },
    onFinish: async ({ score, apiResponse }) => {
      progress = saveLearnProgress({
        ...progress,
        shelfGameBestScore: Math.max(progress.shelfGameBestScore, score),
        shelfGamePlays: progress.shelfGamePlays + 1,
      });
      const shell = x5Shell || (await x5ShellReady);
      if (shell) {
        await shell.refreshState();
        if (apiResponse) shell.maybeTriggerAutoMilestone(apiResponse);
      }
    },
    onBackToMenu: () => {
      if (cleanupShelfGame) {
        cleanupShelfGame();
        cleanupShelfGame = null;
      }
      screen = { view: "home" };
      render();
    },
  });
}

function render() {
  if (screen.view === "home") {
    renderHome();
  } else if (screen.view === "lesson") {
    renderLesson(screen.moduleId, screen.stepIndex);
  } else if (screen.view === "module_done") {
    renderModuleDone(screen.moduleId, screen.unlockedGameNow);
  } else if (screen.view === "game") {
    renderGame();
  }
}

let x5Shell: Awaited<ReturnType<typeof initX5Shell>> | null = null;
const x5ShellReady = initX5Shell({ activePage: "learn" })
  .then((shell) => {
    x5Shell = shell;
    return shell;
  })
  .catch(() => null);
render();
