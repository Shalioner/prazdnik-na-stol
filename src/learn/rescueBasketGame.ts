import {
  MICRONUTRIENT_LABELS,
  REGIONS_DATASET,
  type MicronutrientKey,
} from "../core/pricing";
import { escapeHtml } from "../core/sanitize";
import { apiClient } from "../core/transport";
import {
  RESCUE_SCENARIOS,
  applyRescueSwap,
  createRescueGameState,
  evaluateRescueReceipt,
  getRescueSwapOptions,
  type RescueGameState,
  type RescueScenarioId,
} from "./rescueBasketEngine";
import { playSfx } from "./sfxAdapter";
import type { MascotPose } from "./types";

export interface RescueGameCallbacks {
  onMascotReaction: (pose: MascotPose, speech: string) => void;
  onFinish: (result: {
    stars: number;
    score: number;
    won: boolean;
    ratingGain: number;
    pointsEarned: number;
    apiResponse?: unknown;
  }) => void | Promise<void>;
  onBackToMenu: () => void;
}

const ALL_REGIONS_SORTED = [...REGIONS_DATASET.regions].sort((a, b) =>
  a.name.localeCompare(b.name, "ru"),
);

export function mountRescueBasketGame(
  container: HTMLElement,
  callbacks: RescueGameCallbacks,
): () => void {
  let selectedScenarioId: RescueScenarioId = "yakutia_5k";
  let selectedRegionId: string | undefined;
  let state: RescueGameState = createRescueGameState(selectedScenarioId);
  let activeSlotIndex: number | null = 0;
  let submittedResult = false;
  let unmounted = false;

  const formatRub = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

  function setScenarioOrRegion(scId: RescueScenarioId, regionId?: string) {
    selectedScenarioId = scId;
    selectedRegionId = regionId;
    state = createRescueGameState(selectedScenarioId, selectedRegionId);
    activeSlotIndex = 0;
    submittedResult = false;
    playSfx("click");
    callbacks.onMascotReaction("neutral-front", state.lastFeedback);
    render();
  }

  async function finalizeReceipt() {
    if (unmounted) return;
    if (!state.finished) {
      state = { ...state, finished: true };
    }
    const receipt = evaluateRescueReceipt(state);
    const won = receipt.stars >= 4;
    if (!submittedResult) {
      submittedResult = true;
      playSfx(won ? "unlock" : "click");
      let ratingGain = receipt.score;
      let pointsEarned = Math.max(15, Math.round(receipt.score / 4));
      let apiResponse: unknown = null;
      try {
        const res = await apiClient.post<Record<string, unknown>>("/x5/game-finish", {
          gameId: "rescue_basket",
          score: receipt.score,
          won,
        });
        apiResponse = res;
        const data = res?.data as
          | { reward?: { ratingGain?: number; pointsEarned?: number } }
          | undefined;
        if (data?.reward?.ratingGain !== undefined) ratingGain = Number(data.reward.ratingGain);
        if (data?.reward?.pointsEarned !== undefined) pointsEarned = Number(data.reward.pointsEarned);
      } catch {
        // local fallback
      }
      if (!unmounted) {
        callbacks.onMascotReaction(won ? "hand-heart" : "neutral-34", receipt.summarySpeech);
        await callbacks.onFinish({
          stars: receipt.stars,
          score: receipt.score,
          won,
          ratingGain,
          pointsEarned,
          apiResponse,
        });
      }
    }
    if (!unmounted) render();
  }

  function renderMetersHtml(): string {
    const m = state.currentMetrics;
    const budgetOk = m.overBudgetRub === 0;
    const microKeys: MicronutrientKey[] = ["calcium", "iron", "vitaminC", "vitaminA", "fiber"];
    const bars = [
      {
        label: "Животный белок",
        pct: m.animalProteinSharePct,
        targetText: "цель ≥ 50%",
        ok: m.animalProteinSharePct >= 50,
      },
      ...microKeys.map((k) => {
        const val = m.perDayCoveragePct[k];
        return {
          label: MICRONUTRIENT_LABELS[k],
          pct: val,
          targetText: k === "calcium" || k === "iron" ? "цель ≥ 55%" : "на день",
          ok: val >= 55,
        };
      }),
    ];

    return `
      <div class="rescue-hud">
        <div class="rescue-hud-chip">
          <span>Ходы замен</span>
          <strong>${state.swapsUsed} / ${state.maxSwaps}</strong>
        </div>
        <div class="rescue-hud-chip ${budgetOk ? "ok" : "warn"}">
          <span>Чек / Бюджет</span>
          <strong>${formatRub(m.totalRub)} / ${formatRub(state.scenario.budgetRub)}</strong>
        </div>
        <div class="rescue-hud-chip">
          <span>Животный белок</span>
          <strong>${m.animalProteinSharePct}% (${m.animalProteinG} г)</strong>
        </div>
      </div>

      <div class="rescue-meters-grid">
        ${bars
          .map((b) => {
            const cls = b.ok ? "ok" : b.pct >= 35 ? "mid" : "low";
            const w = Math.min(100, Math.max(4, b.pct));
            return `
              <div class="rescue-meter-card">
                <div class="rescue-meter-head">
                  <span>${escapeHtml(b.label)}</span>
                  <strong>${b.pct}%</strong>
                </div>
                <div class="rescue-meter-track" aria-hidden="true">
                  <div class="rescue-meter-fill ${cls}" style="width:${w}%"></div>
                </div>
                <div class="rescue-meter-sub">${escapeHtml(b.targetText)}</div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderReceiptView(): string {
    const rec = evaluateRescueReceipt(state);
    const starsBar = "★".repeat(rec.stars) + "☆".repeat(rec.maxStars - rec.stars);
    const microKeys: MicronutrientKey[] = ["calcium", "iron", "vitaminC", "vitaminA", "fiber"];
    const rankBlock = (title: string, items: typeof rec.rankings.cheapestProtein100g, unitLbl: string) => `
      <div class="rescue-rank-card">
        <strong>${escapeHtml(title)}</strong>
        <ul>
          ${items
            .map(
              (it) =>
                `<li><span>${escapeHtml(it.productName)}</span><b>${it.costPerTargetUnitRub.toLocaleString("ru-RU")} ₽ / ${escapeHtml(unitLbl)}</b></li>`,
            )
            .join("")}
        </ul>
      </div>
    `;

    return `
      <div class="learn-card rescue-receipt">
        <div class="learn-step-header">
          <span class="learn-step-tag">Чек разбора · ${escapeHtml(state.region.name)}</span>
          <button type="button" class="learn-pill-btn" id="rescue-back-home">К списку модулей</button>
        </div>
        <div class="rescue-stars-banner">
          <div class="rescue-stars-glyph" aria-label="Оценка ${rec.stars} из 5">${starsBar}</div>
          <div>
            <h2 class="learn-card-title" style="margin:0;">${rec.stars} из 5 звёзд · ${rec.score} ★ очков</h2>
            <p class="learn-muted" style="margin:4px 0 0;">${escapeHtml(rec.summarySpeech)}</p>
          </div>
        </div>

        <div class="rescue-criteria-list">
          ${rec.criteria
            .map(
              (c) => `
              <div class="rescue-crit-row ${c.passed ? "ok" : "miss"}">
                <span>${c.passed ? "✓" : "✕"} <b>${escapeHtml(c.label)}</b></span>
                <span>${escapeHtml(c.detail)}</span>
              </div>
            `,
            )
            .join("")}
        </div>

        <div class="rescue-diff-table-wrap">
          <h3 style="margin:0 0 8px;font-size:15px;">До и после твоих замен (МР 2.3.1.0253-21)</h3>
          <div class="rescue-diff-grid">
            <div class="rescue-diff-item">
              <span>Животный белок</span>
              <strong>${rec.before.animalProteinSharePct}% → ${rec.after.animalProteinSharePct}%</strong>
            </div>
            ${microKeys
              .map(
                (k) => `
                <div class="rescue-diff-item">
                  <span>${escapeHtml(MICRONUTRIENT_LABELS[k])}</span>
                  <strong>${rec.before.perDayCoveragePct[k]}% → ${rec.after.perDayCoveragePct[k]}%</strong>
                </div>
              `,
              )
              .join("")}
          </div>
        </div>

        <div>
          <h3 style="margin:0 0 8px;font-size:15px;">Шпаргалка региона «${escapeHtml(state.region.name)}»: где дешевле нутриенты</h3>
          <div class="rescue-ranks-grid">
            ${rankBlock("Самый доступный белок", rec.rankings.cheapestProtein100g, "100 г")}
            ${rankBlock("Самый доступный кальций", rec.rankings.cheapestCalcium1000mg, "1000 мг")}
            ${rankBlock("Самый доступный витамин C", rec.rankings.cheapestVitaminC100mg, "100 мг")}
          </div>
        </div>

        <div class="learn-actions-row">
          <button type="button" class="learn-btn learn-btn-primary" id="rescue-replay-btn">Сыграть ещё раз</button>
          <button type="button" class="learn-btn learn-btn-ghost" id="rescue-home-btn">На главную обучения</button>
        </div>
      </div>
    `;
  }

  function render() {
    if (unmounted) return;
    if (state.finished) {
      container.innerHTML = renderReceiptView();
      container.querySelector<HTMLButtonElement>("#rescue-replay-btn")?.addEventListener("click", () => {
        setScenarioOrRegion(selectedScenarioId, selectedRegionId);
      });
      container.querySelector<HTMLButtonElement>("#rescue-home-btn")?.addEventListener("click", () => {
        playSfx("click");
        callbacks.onBackToMenu();
      });
      container.querySelector<HTMLButtonElement>("#rescue-back-home")?.addEventListener("click", () => {
        playSfx("click");
        callbacks.onBackToMenu();
      });
      return;
    }

    const scenariosHtml = RESCUE_SCENARIOS.map(
      (sc) => `
        <button
          type="button"
          class="learn-pill-btn ${sc.id === state.scenario.id ? "active" : ""}"
          data-rescue-scenario="${sc.id}"
          aria-pressed="${sc.id === state.scenario.id ? "true" : "false"}"
        >
          ${escapeHtml(sc.title.split(" · ")[0])} (${sc.budgetRub.toLocaleString("ru-RU")} ₽)
        </button>
      `,
    ).join("");

    const regionOptionsHtml = ALL_REGIONS_SORTED.map(
      (r) =>
        `<option value="${escapeHtml(r.id)}"${r.id === state.region.id ? " selected" : ""}>${escapeHtml(r.name)}</option>`,
    ).join("");

    const slotsHtml = state.slots
      .map((slot) => {
        const isActive = activeSlotIndex === slot.slotIndex;
        const statusLabel = slot.swapped
          ? slot.isTrapItem
            ? "Ловушка"
            : "Заменено ✓"
          : "Проверить замену";
        return `
          <button
            type="button"
            class="rescue-slot-card ${slot.swapped ? (slot.isTrapItem ? "trap" : "rescued") : "pending"} ${isActive ? "active" : ""}"
            data-rescue-slot="${slot.slotIndex}"
          >
            <div class="rescue-slot-top">
              <span class="rescue-slot-badge">${escapeHtml(statusLabel)}</span>
              <strong>${formatRub(slot.lineTotalRub)}</strong>
            </div>
            <div class="rescue-slot-name">${escapeHtml(slot.name)} ×${slot.qty}</div>
            <div class="rescue-slot-sub">${escapeHtml(slot.unit)} · ${escapeHtml(slot.note)}</div>
          </button>
        `;
      })
      .join("");

    let trayHtml = `<div class="learn-muted">Нажми на любую позицию корзины слева, чтобы выбрать замену с полки.</div>`;
    if (activeSlotIndex !== null && state.slots[activeSlotIndex]) {
      const slot = state.slots[activeSlotIndex];
      if (slot.swapped) {
        trayHtml = `<div class="learn-feedback show ok"><strong>Позиция уже обновлена</strong><p>${escapeHtml(slot.name)} ×${slot.qty} (${formatRub(slot.lineTotalRub)}). Выбери другую строку корзины для оставшихся ходов.</p></div>`;
      } else {
        const opts = getRescueSwapOptions(state, activeSlotIndex);
        trayHtml = `
          <div class="rescue-tray-head">
            <strong>Чем заменить «${escapeHtml(slot.name)}» (${formatRub(slot.lineTotalRub)})?</strong>
            <span class="learn-muted" style="font-size:12.5px;">Региональные цены Росстата (окт. 2026) · регион: ${escapeHtml(state.region.name)}</span>
          </div>
          <div class="rescue-options-list">
            ${opts
              .map((opt) => {
                const deltaStr =
                  opt.priceDeltaRub < 0
                    ? `дешевле на ${formatRub(Math.abs(opt.priceDeltaRub))}`
                    : opt.priceDeltaRub > 0
                      ? `дороже на ${formatRub(opt.priceDeltaRub)}`
                      : "та же цена";
                const badgesHtml = opt.badges
                  .map((b) => `<span class="rescue-opt-tag">${escapeHtml(b)}</span>`)
                  .join("");
                return `
                  <div class="rescue-opt-card">
                    <div>
                      <div class="rescue-opt-title">${escapeHtml(opt.name)} ×${opt.qty} <span class="learn-muted" style="font-size:12px;">(${escapeHtml(opt.unit)})</span></div>
                      <div class="rescue-opt-meta">${formatRub(opt.lineTotalRub)} · <span>${escapeHtml(deltaStr)}</span>${opt.fitsBudget ? "" : " · <b style='color:#b91c1c;'>превысит бюджет</b>"}</div>
                      <div class="rescue-opt-tags">${badgesHtml}</div>
                    </div>
                    <button type="button" class="learn-btn learn-btn-primary" data-apply-rescue-opt="${escapeHtml(opt.productId)}">
                      Взять это
                    </button>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="learn-card">
        <div class="learn-step-header">
          <span class="learn-step-tag">Тренажёр · «Спаси корзину семьи» (85 регионов)</span>
          <button type="button" class="learn-pill-btn" id="rescue-back-home">К списку модулей</button>
        </div>

        <h2 class="learn-card-title">${escapeHtml(state.scenario.title)}</h2>
        <p class="learn-muted">${escapeHtml(state.scenario.targetHint)}</p>

        <div class="rescue-controls-bar">
          <div class="rescue-scenarios-row">${scenariosHtml}</div>
          <label class="rescue-region-label">
            <span>Регион цен:</span>
            <select id="rescue-region-select" class="rescue-region-select" aria-label="Регион цен Росстата">${regionOptionsHtml}</select>
          </label>
        </div>

        ${renderMetersHtml()}

        <div class="learn-feedback show ${state.lastFeedback.startsWith("Осторожно") ? "err" : "ok"}">
          <p>${escapeHtml(state.lastFeedback)}</p>
        </div>

        <div class="rescue-board-grid">
          <div class="rescue-slots-col">
            <h3 style="margin:0 0 8px;font-size:14.5px;">Текущая корзина (выбери позицию для замены)</h3>
            <div class="rescue-slots-list">${slotsHtml}</div>
          </div>
          <div class="rescue-tray-col">
            <h3 style="margin:0 0 8px;font-size:14.5px;">Варианты замены на полке</h3>
            ${trayHtml}
          </div>
        </div>

        <div class="learn-actions-row">
          <button type="button" class="learn-btn learn-btn-primary" id="rescue-finish-btn">
            Завершить и разобрать чек (${state.swapsUsed}/${state.maxSwaps})
          </button>
          <button type="button" class="learn-btn learn-btn-ghost" id="rescue-reset-round-btn">
            Сбросить раунд
          </button>
        </div>
      </div>
    `;

    container.querySelector<HTMLButtonElement>("#rescue-back-home")?.addEventListener("click", () => {
      playSfx("click");
      callbacks.onBackToMenu();
    });

    container.querySelector<HTMLButtonElement>("#rescue-reset-round-btn")?.addEventListener("click", () => {
      setScenarioOrRegion(selectedScenarioId, selectedRegionId);
    });

    container.querySelector<HTMLButtonElement>("#rescue-finish-btn")?.addEventListener("click", () => {
      void finalizeReceipt();
    });

    container.querySelectorAll<HTMLButtonElement>("[data-rescue-scenario]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const scId = btn.dataset.rescueScenario as RescueScenarioId;
        setScenarioOrRegion(scId, undefined);
      });
    });

    container.querySelector<HTMLSelectElement>("#rescue-region-select")?.addEventListener("change", (ev) => {
      const rid = (ev.target as HTMLSelectElement).value;
      if (rid) setScenarioOrRegion(selectedScenarioId, rid);
    });

    container.querySelectorAll<HTMLButtonElement>("[data-rescue-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSfx("click");
        activeSlotIndex = Number(btn.dataset.rescueSlot ?? 0);
        render();
      });
    });

    container.querySelectorAll<HTMLButtonElement>("[data-apply-rescue-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (activeSlotIndex === null) return;
        const pid = btn.dataset.applyRescueOpt || "";
        state = applyRescueSwap(state, activeSlotIndex, pid);
        const nextPending = state.slots.find((s) => !s.swapped);
        activeSlotIndex = nextPending ? nextPending.slotIndex : activeSlotIndex;
        if (state.finished) {
          void finalizeReceipt();
          return;
        }
        playSfx(state.lastFeedback.startsWith("Осторожно") ? "error" : "success");
        callbacks.onMascotReaction(
          state.lastFeedback.startsWith("Осторожно") ? "neutral-34" : "jump-wave",
          state.lastFeedback,
        );
        render();
      });
    });
  }

  callbacks.onMascotReaction("neutral-front", state.lastFeedback);
  render();

  return () => {
    unmounted = true;
  };
}
