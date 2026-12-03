import {
  generateSimulatedReceipt,
  linkCardDemo,
  loadLinkedCard,
  saveLinkedCard,
  type LinkedCardRecord,
  type SimulatedReceipt,
} from "../core/cardLink";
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

  const render = () => {
    const linked = loadLinkedCard();
    if (linked) selectedPartnerId = linked.partnerId;
    const activePartner = getPartnerById(selectedPartnerId) || activePartners[0];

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
              <div class="cl-linked-label">Привязано (демо) · ${linked.partnerName}</div>
              <div class="cl-linked-mask" id="cl-masked-val">${linked.masked}</div>
              <div class="cl-linked-hash">SHA-256: <code>${linked.hashHex.slice(0, 12)}…${linked.hashHex.slice(-8)}</code> · исходный номер не хранится</div>
            </div>
            <button type="button" class="btn-secondary" data-cl-unlink style="font-size:12px;padding:6px 11px;">Отвязать</button>
          </div>
          <div class="cl-sim-actions">
            <button type="button" class="btn-primary cl-sim-btn" data-cl-simulate>Симулировать покупку</button>
            <span class="x5-sub">Демо-чеков: <b>${linked.simulatedChecksCount}</b> · в фонд: <b>${linked.totalSimulatedCharityRub.toLocaleString("ru-RU")} ₽</b></span>
          </div>
        </div>
      `
      : `
        <form class="cl-form" data-cl-form>
          <label class="cl-field-lbl">Номер карты лояльности или телефон</label>
          <div class="cl-input-row">
            <input
              type="text"
              class="x5-input"
              data-cl-input
              inputmode="tel"
              autocomplete="off"
              placeholder="+7 912 345-67-89"
              aria-label="Номер карты лояльности или телефон"
            />
            <button type="submit" class="btn-primary" data-cl-submit>Привязать карту</button>
          </div>
          <div class="x5-sub">${compact ? "Номер показывается маской, локально хранится только SHA-256 хеш." : `${activePartner.note} Номер отображается только маской, локально хранится только SHA-256 хеш с солью.`}</div>
        </form>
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

        ${statusMsg ? `<div class="cl-status ${statusIsError ? "err" : "ok"}" role="status" aria-live="polite">${statusMsg}</div>` : ""}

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

    const form = container.querySelector<HTMLFormElement>("[data-cl-form]");
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const inp = container.querySelector<HTMLInputElement>("[data-cl-input]");
        const raw = inp?.value || "";
        try {
          const rec = await linkCardDemo(selectedPartnerId, raw);
          if (inp) inp.value = "";
          statusIsError = false;
          statusMsg = `Карта привязана в демо-режиме (${rec.masked}). Нажмите «Симулировать покупку», чтобы проверить начисление в фонд.`;
          playSfx("success");
          render();
        } catch (err: any) {
          statusIsError = true;
          statusMsg = err?.message || "Не удалось привязать карту";
          playSfx("error");
          render();
        }
      };
    }

    const unlinkBtn = container.querySelector<HTMLButtonElement>("[data-cl-unlink]");
    if (unlinkBtn) {
      unlinkBtn.onclick = () => {
        saveLinkedCard(null);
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
        const cur = loadLinkedCard();
        if (!cur) return;
        const partner = getPartnerById(cur.partnerId) || activePartners[0];
        const receipt = generateSimulatedReceipt(partner);
        simBtn.disabled = true;
        try {
          const res = await apiClient.post<any>("/x5/event-donate", {
            amountRub: receipt.charityRub,
            receiptTotal: receipt.checkTotalRub,
            step: 10,
            chain: partner.chainCode || "5ka",
            source: `Авточек (демо) · ${partner.shortName} · ${cur.masked}`,
            operationId: `autocheck_${Date.now()}_${receipt.checkTotalRub}`,
          });
          const hash = res?.data?.receiptHash || "X5D-DEMO";
          const nextRec: LinkedCardRecord = {
            ...cur,
            simulatedChecksCount: cur.simulatedChecksCount + 1,
            totalSimulatedCharityRub: cur.totalSimulatedCharityRub + receipt.charityRub,
          };
          saveLinkedCard(nextRec);
          lastReceipt = receipt;
          lastHash = hash;
          statusIsError = false;
          statusMsg = `Демо-покупка на ${receipt.checkTotalRub.toLocaleString("ru-RU")} ₽ обработана: +${receipt.charityRub} ₽ зачислено в фонд (${hash}).`;
          playSfx("success");
          await onDonationCredited?.({ receipt, receiptHash: hash });
        } catch (err: any) {
          statusIsError = true;
          statusMsg = err?.message || "Ошибка симуляции покупки";
          playSfx("error");
        } finally {
          render();
        }
      };
    }
  };

  render();
  return { refresh: render };
}
