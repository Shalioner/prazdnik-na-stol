import { CHAIN_LABELS } from "../core/catalogs";
import { escapeHtml } from "../core/sanitize";
import type { ImpactStatus, ImpactTrailRecord } from "../core/types";

export const IMPACT_STATUS_META: Record<
  ImpactStatus,
  { badge: string; shortBadge: string; cls: string }
> = {
  pooled: {
    badge: "В пуле сбора",
    shortBadge: "В пуле",
    cls: "warn",
  },
  issued: {
    badge: "Сертификат выдан семье",
    shortBadge: "Выдан семье",
    cls: "info",
  },
  redeemed: {
    badge: "Погашен на кассе ✓ (воспользовались)",
    shortBadge: "Погашен ✓",
    cls: "",
  },
};

export function renderImpactStatusBadge(status: ImpactStatus, compact = false): string {
  const meta = IMPACT_STATUS_META[status] || IMPACT_STATUS_META.pooled;
  return `<span class="admin-pill-tag ${meta.cls}">${escapeHtml(compact ? meta.shortBadge : meta.badge)}</span>`;
}

export function renderImpactTrailCard(
  trail: ImpactTrailRecord,
  options?: { allowSimulate?: boolean; buttonId?: string },
): string {
  const meta = IMPACT_STATUS_META[trail.status] || IMPACT_STATUS_META.pooled;
  const chainTitle = CHAIN_LABELS[trail.chain as keyof typeof CHAIN_LABELS]?.name || trail.chain;
  const stepOrder: Record<ImpactStatus, number> = { pooled: 1, issued: 2, redeemed: 3 };
  const activeStep = stepOrder[trail.status] || 1;

  const stepHtml = [
    { num: 1, label: "Взнос принят в пул" },
    { num: 2, label: "Сертификат выдан семье" },
    { num: 3, label: "Отоварен на кассе ✓" },
  ]
    .map((st) => {
      const done = activeStep >= st.num;
      const cur = activeStep === st.num;
      return `<div class="impact-step ${done ? "is-done" : ""} ${cur ? "is-current" : ""}"><span>${done ? "✓" : st.num}</span><b>${escapeHtml(st.label)}</b></div>`;
    })
    .join("");

  const catHtml = trail.categories.length
    ? trail.categories
        .map(
          (cat) => `
          <div class="impact-cat-row">
            <div class="impact-cat-head">
              <span>${escapeHtml(cat.department)} <span class="x5-sub">(${cat.itemsCount} поз.)</span></span>
              <b>${cat.totalRub.toLocaleString("ru-RU")}&nbsp;₽ · ${cat.sharePct}%</b>
            </div>
            <div class="admin-bar-track">
              <div class="admin-bar-fill" style="width:${Math.max(4, cat.sharePct)}%;background:#2d8625;"></div>
            </div>
          </div>
        `,
        )
        .join("")
    : `<div class="x5-sub">Категории будут уточнены после формирования корзины.</div>`;

  const itemsPreview = trail.items.slice(0, 6);
  const extraCount = Math.max(0, trail.items.length - itemsPreview.length);
  const itemsHtml = itemsPreview
    .map(
      (it) =>
        `<span class="impact-item-chip">${escapeHtml(it.name)} (${escapeHtml(it.unit)} × ${it.qty}) · <b>${it.totalRub.toLocaleString("ru-RU")}&nbsp;₽</b></span>`,
    )
    .join("");

  const shareStr =
    trail.poolSharePct > 0 && trail.poolSharePct < 0.1
      ? trail.poolSharePct.toFixed(2)
      : trail.poolSharePct.toFixed(1);
  const poolBarHtml = trail.isPooledContribution
    ? `
      <div class="impact-pool-box">
        <div class="impact-cat-head">
          <span>Доля вашего взноса в семейном столе (${trail.basketBudgetRub.toLocaleString("ru-RU")}&nbsp;₽)</span>
          <b>${trail.amountRub.toLocaleString("ru-RU")}&nbsp;₽ (${shareStr}%)</b>
        </div>
        <div class="admin-bar-track">
          <div class="admin-bar-fill" style="width:${Math.max(3, Math.min(100, trail.poolSharePct))}%;background:#d97706;"></div>
        </div>
      </div>
    `
    : "";

  const canSimulate = Boolean(options?.allowSimulate && trail.status !== "redeemed");
  const nextLabel =
    trail.status === "pooled"
      ? "Выдать сертификат семье (демо) →"
      : "Отметить гашение на кассе ✓ (демо)";

  return `
    <div class="impact-trace-card">
      <div class="impact-trace-head">
        <div>
          <span class="hash-pill">${escapeHtml(trail.receiptHash)}</span>
          <b style="margin-left:6px;font-size:13.5px;color:var(--x5-ink);">Трек помощи · ${escapeHtml(trail.caseCode)}</b>
          <span class="admin-pill-tag warn" style="margin-left:6px;">ДЕМО-ПРИМЕР МАРШРУТА</span>
          <span class="admin-pill-tag" style="margin-left:6px;">0-PII · 152-ФЗ</span>
        </div>
        <span class="admin-pill-tag ${meta.cls}">${escapeHtml(meta.badge)}</span>
      </div>

      <div class="impact-steps-row">${stepHtml}</div>

      <div class="impact-meta-grid">
        <div class="impact-meta-box">
          <div class="admin-kpi-label">Пример профиля получателя (демо по хэшу · 0-PII)</div>
          <div style="font-size:13.5px;font-weight:800;color:var(--x5-ink);margin-top:3px;">${escapeHtml(trail.recipientLabel)}</div>
          <div class="x5-sub" style="margin-top:2px;">Локация: <b>${escapeHtml(trail.locationLabel)}</b> · Сеть: <b>${escapeHtml(chainTitle)}</b></div>
          <div class="x5-sub" style="margin-top:2px;">Профиль: ${escapeHtml(trail.dietNote)}</div>
          <div class="x5-sub" style="margin-top:2px;">QR-сертификат: <code>${escapeHtml(trail.linkedQrJtiMasked)}</code></div>
        </div>
        <div class="impact-meta-box">
          <div class="admin-kpi-label">${escapeHtml(trail.compositionTitle)}</div>
          <div style="margin-top:6px;">${catHtml}</div>
          ${poolBarHtml}
        </div>
      </div>

      ${
        itemsHtml
          ? `<div style="margin-top:8px;">
              <div class="admin-kpi-label" style="margin-bottom:4px;">Продуктовые позиции (Росстат, окт. 2026)</div>
              <div class="impact-items-chips">${itemsHtml}${extraCount > 0 ? `<span class="impact-item-chip">+ ещё ${extraCount} поз.</span>` : ""}</div>
            </div>`
          : ""
      }

      <div class="impact-honesty-foot">
        <div>
          <div><b>${escapeHtml(trail.restrictionsNote)}</b></div>
          <div class="x5-sub">${escapeHtml(trail.statusHonestyNote)}</div>
        </div>
        ${
          canSimulate && options?.buttonId
            ? `<button type="button" class="btn-secondary" id="${escapeHtml(options.buttonId)}" data-impact-hash="${escapeHtml(trail.receiptHash)}" style="padding:5px 10px;font-size:12px;white-space:nowrap;">${escapeHtml(nextLabel)}</button>`
            : ""
        }
      </div>
    </div>
  `;
}
