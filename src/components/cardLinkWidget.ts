import {
  generateSimulatedReceipt,
  linkCardDemo,
  loadLinkedCard,
  saveLinkedCard,
  type LinkedCardRecord,
  type SimulatedReceipt,
} from "../core/cardLink";
import { escapeHtml } from "../core/sanitize";
import { playSfx } from "../core/sound";
import { apiClient } from "../core/transport";
import {
  DEMO_CONDITIONS_DISCLAIMER,
  getActivePartners,
  getPartnerById,
} from "../data/partners";

export interface CardLinkWidgetOptions {
  container: HTMLElement;
  /**
   * Компактный режим для модалок в игре: только короткий бейдж «Демо» и ссылка на fund.html.
   * Полные пояснения для фонда и жюри отображаются на fund.html (compact: false).
   */
  compact?: boolean;
  onDonationCredited?: (info: {
    receipt: SimulatedReceipt;
    receiptHash: string;
  }) => void | Promise<void>;
}

/**
 * Монтирует единый виджет демо-привязки карты лояльности и симуляции автоподтягивания чека.
 * Используется и на странице fund.html, и в глобальном модале из меню/главной.
 */
export function mountCardLinkWidget(opts: CardLinkWidgetOptions): { refresh: () => void } {
  const { container, onDonationCredited, compact = false } = opts;
  const activePartners = getActivePartners();
  let selectedPartnerId = loadLinkedCard()?.partnerId || activePartners[0].id;
  let lastReceipt: SimulatedReceipt | null = null;
  let lastHash = "";
  let statusMsg = "";
  let statusIsError = false;
  let simBusy = false;
  let pendingSim: {
    partnerId: string;
    masked: string;
    receipt: SimulatedReceipt;
    operationId: string;
  } | null = null;

  const makeAutoCheckOpId = (partnerId: string, checkTotalRub: number): string => {
    const rand =
      typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
        ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
            .map((b) => b.toString(36).padStart(2, "0"))
            .join("")
            .slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `autocheck_${partnerId}_${checkTotalRub}_${Date.now().toString(36)}_${rand}`;
  };

  const render = () => {
    const linked = loadLinkedCard();
    if (linked) selectedPartnerId = linked.partnerId;

    const partnerChips = activePartners
      .map((p) => {
        const isSelected = p.id === selectedPartnerId;
        const cls = ["cl-partner-btn", isSelected ? "active" : ""].filter(Boolean).join(" ");
        const rateLabel = compact ? `${p.charityPercent}% · демо` : `${p.charityPercent}% (демо-параметр)`;
        return `
        <button type="button" class="${cls}" data-cl-partner="${p.id}">
          <b>${p.shortName}</b>
          <span>${rateLabel}</span>
        </button>
      `;
      })
      .join("");

    const linkedCardHtml = linked
      ? `
        <div class="cl-linked-box" data-cl-state="linked">
          <div class="cl-linked-row">
            <div>
              <div class="cl-linked-label">Подключена тест-карта (демо) · ${escapeHtml(linked.partnerName)}</div>
              <div class="cl-linked-mask" id="cl-masked-val">${escapeHtml(linked.masked)}</div>
              <div class="cl-linked-hash">Локальная псевдонимизация SHA-256 (только в браузере, не уходит на сервер): <code>${escapeHtml(linked.hashHex.slice(0, 12))}…${escapeHtml(linked.hashHex.slice(-8))}</code></div>
            </div>
            <button type="button" class="btn-secondary" data-cl-unlink style="font-size:12px;padding:6px 11px;">Сбросить</button>
          </div>
          <div class="cl-sim-actions">
            <button type="button" class="btn-primary cl-sim-btn" data-cl-simulate>Симулировать демо-чек</button>
            <span class="x5-sub">Демо-чеков: <b>${linked.simulatedChecksCount}</b> · в фонд (демо): <b>${linked.totalSimulatedCharityRub.toLocaleString("ru-RU")} ₽</b></span>
          </div>
        </div>
      `
      : `
        <div class="cl-form" data-cl-form>
          <div class="cl-field-lbl">ДЕМО · 0-PII — синтетический идентификатор (без ввода реальных ПДн)</div>
          <div class="cl-input-row" style="flex-wrap:wrap;">
            <button type="button" class="btn-primary" data-cl-preset="75555555555">Тестовый телефон (…55 · ДЕМО)</button>
            <button type="button" class="btn-secondary" data-cl-preset="5555000000005555">Тестовая карта (5555 **** 5555 · ДЕМО)</button>
          </div>
          <div class="x5-sub">Ввод реальных телефонов и карт отключён на статическом демо-домене (152-ФЗ и антифишинг). В продакшене привязка выполняется только через официальный <b>X5 ID OAuth</b> и серверную HMAC-токенизацию.</div>
        </div>
      `;

    const receiptHtml = lastReceipt
      ? `
        <div class="cl-receipt-card" data-cl-receipt>
          <div class="cl-receipt-head">
            <b>Демо-чек · ${lastReceipt.partnerName}</b>
            <span class="fund-badge-real">${compact ? `+${lastReceipt.charityRub.toLocaleString("ru-RU")} ₽ (демо)` : `+${lastReceipt.charityRub.toLocaleString("ru-RU")} ₽ в фонд (${lastReceipt.charityPercent}% · условно в демо)`}</span>
          </div>
          <ul class="cl-receipt-items">
            ${lastReceipt.items
              .map(
                (it) =>
                  `<li><span>${it.name} (${it.unit})</span><b>${it.priceRub.toLocaleString("ru-RU")} ₽</b></li>`,
              )
              .join("")}
          </ul>
          <div class="cl-receipt-foot">
            <span>Итого по чеку: <b>${lastReceipt.checkTotalRub.toLocaleString("ru-RU")} ₽</b></span>
            ${lastHash ? `<code>${lastHash}</code>` : ""}
          </div>
        </div>
      `
      : "";

    const demoHeaderHtml = compact
      ? `
        <div class="cl-demo-compact">
          <span class="fund-badge-sim">Демо</span>
          <a href="./fund.html#fund-card-link-section">Как это устроено →</a>
        </div>
      `
      : `
        <div class="cl-demo-banner">
          <span class="fund-badge-sim">Демо-режим</span>
          <span>Симуляция автоподтягивания чеков: публичного API X5 нет, реальных списаний нет. ${DEMO_CONDITIONS_DISCLAIMER}</span>
        </div>
      `;

    container.innerHTML = `
      <div class="cl-widget">
        ${demoHeaderHtml}

        <div class="cl-partners-row" role="group" aria-label="Выбор торговой сети">
          ${partnerChips}
        </div>

        ${linkedCardHtml}

        ${statusMsg ? `<div class="cl-status ${statusIsError ? "err" : "ok"}" role="status" aria-live="polite">${escapeHtml(statusMsg)}</div>` : ""}

        ${receiptHtml}
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>("[data-cl-partner]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.clPartner;
        if (!pid) return;
        const p = getPartnerById(pid);
        if (!p || !p.participates) return;
        playSfx("click");
        selectedPartnerId = pid;
        const cur = loadLinkedCard();
        if (cur) {
          const updated: LinkedCardRecord = {
            ...cur,
            partnerId: p.id,
            partnerName: p.name,
          };
          saveLinkedCard(updated);
        }
        statusMsg = "";
        render();
      };
    });

    container.querySelectorAll<HTMLButtonElement>("[data-cl-preset]").forEach((btn) => {
      btn.onclick = async () => {
        const preset = btn.dataset.clPreset || "75555555555";
        btn.disabled = true;
        try {
          const rec = await linkCardDemo(selectedPartnerId, preset);
          pendingSim = null;
          statusIsError = false;
          statusMsg = `Тестовая карта подключена в демо-режиме (${rec.masked}). Нажмите «Симулировать демо-чек».`;
          playSfx("success");
          render();
        } catch (err: any) {
          statusIsError = true;
          statusMsg = err?.message || "Не удалось подключить тестовую карту";
          playSfx("error");
          render();
        }
      };
    });

    const unlinkBtn = container.querySelector<HTMLButtonElement>("[data-cl-unlink]");
    if (unlinkBtn) {
      unlinkBtn.onclick = () => {
        saveLinkedCard(null);
        pendingSim = null;
        lastReceipt = null;
        lastHash = "";
        statusIsError = false;
        statusMsg = "Демо-привязка удалена из локального хранилища.";
        playSfx("click");
        render();
      };
    }

    const simBtn = container.querySelector<HTMLButtonElement>("[data-cl-simulate]");
    if (simBtn) {
      simBtn.onclick = async () => {
        if (simBusy) return;
        const cur = loadLinkedCard();
        if (!cur) return;
        const partner = getPartnerById(cur.partnerId) || activePartners[0];
        if (
          !pendingSim ||
          pendingSim.partnerId !== cur.partnerId ||
          pendingSim.masked !== cur.masked
        ) {
          const receipt = generateSimulatedReceipt(partner);
          pendingSim = {
            partnerId: cur.partnerId,
            masked: cur.masked,
            receipt,
            operationId: makeAutoCheckOpId(cur.partnerId, receipt.checkTotalRub),
          };
        }
        const { receipt, operationId } = pendingSim;
        simBusy = true;
        simBtn.disabled = true;
        try {
          const res = await apiClient.post<any>("/x5/event-donate", {
            amountRub: receipt.charityRub,
            chain: partner.chainCode || "5ka",
            source: `Авточек (демо) · ${partner.shortName} · ${cur.masked}`,
            operationId,
          });
          if (!res?.success) {
            statusIsError = true;
            statusMsg = res?.error || "Не удалось учесть демо-покупку — попробуйте ещё раз.";
            playSfx("error");
            return;
          }
          pendingSim = null;
          const isReplay = res?.data?.idempotentReplay === true;
          const creditedRub =
            typeof res?.data?.amountRub === "number" && Number.isFinite(res.data.amountRub)
              ? res.data.amountRub
              : receipt.charityRub;
          const responseHash =
            res?.data?.receiptHash ||
            res?.data?.ledgerEntry?.receiptHash ||
            res?.data?.entry?.receiptHash ||
            "";
          const hash = responseHash || (isReplay ? lastHash : "") || "X5D-DEMO";
          const displayReceipt: SimulatedReceipt =
            creditedRub === receipt.charityRub ? receipt : { ...receipt, charityRub: creditedRub };
          if (!isReplay) {
            const nextRec: LinkedCardRecord = {
              ...cur,
              simulatedChecksCount: cur.simulatedChecksCount + 1,
              totalSimulatedCharityRub: cur.totalSimulatedCharityRub + creditedRub,
            };
            saveLinkedCard(nextRec);
          }
          lastReceipt = displayReceipt;
          lastHash = responseHash || (isReplay ? lastHash : hash);
          statusIsError = false;
          statusMsg = isReplay
            ? `Этот демо-чек уже учтён в реестре — повторная запись не создана${lastHash ? ` (${lastHash})` : ""}.`
            : `Демо-покупка на ${displayReceipt.checkTotalRub.toLocaleString("ru-RU")} ₽ обработана: +${creditedRub} ₽ зачислено в фонд (${hash}).`;
          playSfx("success");
          await onDonationCredited?.({ receipt: displayReceipt, receiptHash: lastHash || hash });
        } catch (err: any) {
          statusIsError = true;
          statusMsg = err?.message || "Ошибка симуляции покупки";
          playSfx("error");
        } finally {
          simBusy = false;
          render();
        }
      };
    }
  };

  render();
  return { refresh: render };
}
