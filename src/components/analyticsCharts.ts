import { escapeHtml } from "../core/sanitize";
import type {
  AdminAbMetricTest,
  AdminCohortComparison,
  AdminDonationTier,
  AdminFunnelStep,
  AdminRetentionPoint,
  AdminRosstatComparison,
  AdminSpcSeries,
} from "../core/types";

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("ru-RU");
}

function fmtRub(n: number): string {
  return `${Math.round(n).toLocaleString("ru-RU")} ₽`;
}

function fmtCompactRub(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) {
    const m = v / 1_000_000;
    const str = Number.isInteger(m) ? String(m) : m.toFixed(1).replace(".", ",");
    return `${str} млн ₽`;
  }
  if (abs >= 1000) {
    const k = v / 1000;
    const str = Number.isInteger(k) ? String(k) : k.toFixed(1).replace(".", ",");
    return `${str}к ₽`;
  }
  return `${Math.round(v)} ₽`;
}

function niceCeilRub(rawMax: number): number {
  const safe = Math.max(100, rawMax);
  const exp = Math.floor(Math.log10(safe));
  const unit = Math.pow(10, Math.max(1, exp - 1));
  return Math.ceil(safe / (unit * 5)) * (unit * 5);
}

function pickProportionalIndices(len: number, maxTicks = 6): number[] {
  if (len <= maxTicks) return Array.from({ length: len }, (_, i) => i);
  const out = new Set<number>([0]);
  for (let i = 1; i < maxTicks - 1; i += 1) {
    out.add(Math.round((i / (maxTicks - 1)) * (len - 1)));
  }
  out.add(len - 1);
  return Array.from(out).sort((a, b) => a - b);
}

function svgShell(viewBox: string, cls: string, inner: string, ariaLabel: string): string {
  return `<svg viewBox="${viewBox}" class="${cls}" role="img" aria-label="${escapeHtml(ariaLabel)}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Stripe-style KPI micro sparkline. Returns "" when there are fewer than 3
 * points so live sessions never show misleading dashed placeholders.
 */
export function renderSparklineSvg(values: number[], color = "#2d8625"): string {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 3) {
    return "";
  }
  const w = 96;
  const h = 28;
  const padX = 3;
  const padY = 4;
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min;

  const pts = clean.map((v, idx) => {
    const x = padX + (idx / Math.max(clean.length - 1, 1)) * (w - padX * 2);
    const y =
      span <= 1e-6
        ? h / 2
        : h - padY - ((v - min) / span) * (h - padY * 2);
    return { x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)} ${h - 2} L${pts[0].x.toFixed(1)} ${h - 2} Z`;
  const last = pts[pts.length - 1];

  return svgShell(
    `0 0 ${w} ${h}`,
    "admin-sparkline-svg",
    `
      <path d="${areaPath}" fill="${color}" fill-opacity="0.14"/>
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.4" fill="${color}"/>
    `,
    "Динамика показателя",
  );
}

/**
 * Clean Stripe/Benevity daily area + line trend for Fund staff (no SPC/sigma jargon).
 */
export function renderDailyTrendSvg(spc: AdminSpcSeries, unitLabel = "₽/день"): string {
  const pts = spc.points;
  const W = 540;
  const H = 205;
  const l = 58;
  const r = 20;
  const t = 18;
  const b = 30;
  const plotW = W - l - r;
  const plotH = H - t - b;

  if (pts.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Пока нет операций за выбранный период</text>`,
      `Динамика сборов (${unitLabel})`,
    );
  }

  const vals = pts.map((p) => p.value);
  const rawMax = Math.max(...vals, 0);
  const maxVal = rawMax > 0 ? niceCeilRub(rawMax * 1.08) : 1000;
  const xAt = (i: number): number =>
    pts.length === 1 ? l + plotW / 2 : l + (i / (pts.length - 1)) * plotW;
  const yAt = (v: number): number => t + plotH - (Math.max(0, v) / maxVal) * plotH;

  const gridTicks = [0, maxVal * 0.5, maxVal];
  const gridHtml = gridTicks
    .map((tick) => {
      const y = yAt(tick);
      return `
        <line x1="${l}" y1="${y.toFixed(1)}" x2="${W - r}" y2="${y.toFixed(1)}" stroke="#e3ece4" stroke-width="1"/>
        <text x="${l - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#5c7062">${escapeHtml(fmtCompactRub(tick))}</text>
      `;
    })
    .join("");

  const areaPath =
    pts.length >= 2
      ? `${pts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.value).toFixed(1)}`).join(" ")} L${xAt(pts.length - 1).toFixed(1)} ${(t + plotH).toFixed(1)} L${xAt(0).toFixed(1)} ${(t + plotH).toFixed(1)} Z`
      : "";
  const linePath =
    pts.length >= 2
      ? pts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.value).toFixed(1)}`).join(" ")
      : "";

  const labelIndices = pickProportionalIndices(pts.length, 5);
  const xLabelsHtml = labelIndices
    .map((idx) => {
      const x = xAt(idx);
      const anchor =
        pts.length === 1 ? "middle" : idx === 0 ? "start" : idx === pts.length - 1 ? "end" : "middle";
      return `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="${anchor}" font-size="10" fill="#5c7062">${escapeHtml(pts[idx].label)}</text>`;
    })
    .join("");

  const dotsHtml = pts
    .map((p, idx) => {
      const cx = xAt(idx);
      const cy = yAt(p.value);
      const famStr = p.familiesEq.toFixed(1).replace(".", ",");
      const tip = `${p.label} · ${fmtRub(p.value)}\n${fmtInt(p.opsCount)} операций · ≈${famStr} семей закрыто`;
      const isPeak = p.status === "anomaly" && p.value === Math.max(...vals);
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          ${isPeak ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" fill="#3fa535" fill-opacity="0.18"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isPeak ? "4.2" : "3.2"}" fill="#2d8625" stroke="#ffffff" stroke-width="1.3"/>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `
      <defs>
        <linearGradient id="x5FundTrendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3fa535" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#3fa535" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridHtml}
      ${areaPath ? `<path d="${areaPath}" fill="url(#x5FundTrendFill)"/>` : ""}
      ${linePath ? `<path d="${linePath}" fill="none" stroke="#2d8625" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      ${xLabelsHtml}
      ${dotsHtml}
    `,
    "Ежедневная динамика поступлений в фонд",
  );
}

/**
 * 4-tier contribution structure for Fund staff: paired horizontal bars comparing
 * % of transaction count vs % of total rubles collected (zero boxplot / false outliers).
 */
export function renderDonationTiersChartSvg(tiers: AdminDonationTier[]): string {
  const W = 480;
  const top = 34;
  const rowH = 48;
  const H = top + Math.max(tiers.length, 1) * rowH + 8;
  const l = 148;
  const r = 132;
  const trackW = W - l - r;

  const totalOps = tiers.reduce((s, t) => s + t.opsCount, 0);
  if (totalOps === 0) {
    return svgShell(
      `0 0 ${W} 140`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="72" text-anchor="middle" font-size="12" fill="#5c7062">После первого взноса здесь появится разбивка по ступеням</text>`,
      "Структура взносов по величине чека",
    );
  }

  const maxPct = Math.max(
    55,
    ...tiers.map((t) => Math.max(t.opsSharePct, t.rubSharePct)),
  );

  const legend = `
    <g transform="translate(${l}, 12)">
      <rect x="0" y="-6" width="10" height="8" rx="2" fill="#7aa682"/>
      <text x="15" y="1" font-size="10.5" font-weight="600" fill="#5c7062">Доля операций (%)</text>
      <rect x="132" y="-6" width="10" height="8" rx="2" fill="#2d8625"/>
      <text x="147" y="1" font-size="10.5" font-weight="600" fill="#193022">Доля сборов (₽ %)</text>
    </g>
  `;

  const rowsHtml = tiers
    .map((tier, idx) => {
      const y0 = top + idx * rowH;
      const opsW = Math.max(tier.opsCount > 0 ? 4 : 0, (tier.opsSharePct / maxPct) * trackW);
      const rubW = Math.max(tier.amountRub > 0 ? 4 : 0, (tier.rubSharePct / maxPct) * trackW);
      const tip = `${tier.label} (${tier.sublabel})\nОпераций: ${fmtInt(tier.opsCount)} (${tier.opsSharePct.toFixed(1)}%)\nСобрано: ${fmtRub(tier.amountRub)} (${tier.rubSharePct.toFixed(1)}%)`;

      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          <rect x="0" y="${y0}" width="${W}" height="${rowH - 4}" rx="6" fill="transparent"/>
          <text x="2" y="${y0 + 16}" font-size="12" font-weight="700" fill="#193022">${escapeHtml(tier.label)}</text>
          <text x="2" y="${y0 + 30}" font-size="10" fill="#5c7062">${escapeHtml(tier.sublabel)}</text>

          <rect x="${l}" y="${y0 + 7}" width="${trackW}" height="10" rx="4" fill="#eef4ef"/>
          <rect x="${l}" y="${y0 + 7}" width="${opsW.toFixed(1)}" height="10" rx="4" fill="#7aa682"/>
          <text x="${l + trackW + 8}" y="${y0 + 15.5}" font-size="10.5" fill="#5c7062">${tier.opsSharePct.toFixed(1)}% · ${fmtInt(tier.opsCount)}</text>

          <rect x="${l}" y="${y0 + 21}" width="${trackW}" height="10" rx="4" fill="#eaf6e8"/>
          <rect x="${l}" y="${y0 + 21}" width="${rubW.toFixed(1)}" height="10" rx="4" fill="#2d8625"/>
          <text x="${l + trackW + 8}" y="${y0 + 29.5}" font-size="10.5" font-weight="700" fill="#193022">${tier.rubSharePct.toFixed(1)}% · ${escapeHtml(fmtCompactRub(tier.amountRub))}</text>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${legend}${rowsHtml}`,
    "Соотношение числа операций и суммы по ступеням взноса",
  );
}

/**
 * Clean unit-consistent funnel for pilot_sim and imported coordinator reports.
 */
export function renderUnitConsistentFunnelSvg(steps: AdminFunnelStep[], unitLabel: string): string {
  const W = 480;
  const top = 26;
  const rowH = 52;
  const H = top + Math.max(steps.length, 1) * rowH + 6;
  const l = 6;
  const r = 6;
  const trackW = W - l - r;

  const header = `<text x="${l}" y="14" font-size="10.5" font-weight="600" fill="#5c7062">Единица всех шагов: ${escapeHtml(unitLabel)}</text>`;

  const rowsHtml = steps
    .map((step, idx) => {
      const y0 = top + idx * rowH;
      const pct = Math.max(0, Math.min(100, step.pctOfTop));
      const fillW = step.count > 0 ? Math.max(6, (pct / 100) * trackW) : 0;
      const tip = `${step.label}\n${fmtInt(step.count)} (${pct.toFixed(1)}% от шага 1)\n${step.sublabel}`;
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          <text x="${l}" y="${y0 + 13}" font-size="11.5" font-weight="700" fill="#193022">${escapeHtml(step.label)}</text>
          <text x="${W - r}" y="${y0 + 13}" text-anchor="end" font-size="11.5" font-weight="800" fill="#193022">${fmtInt(step.count)} (${pct.toFixed(1)}%)</text>
          <rect x="${l}" y="${y0 + 18}" width="${trackW}" height="10" rx="5" fill="#eaf2eb"/>
          <rect x="${l}" y="${y0 + 18}" width="${fillW.toFixed(1)}" height="10" rx="5" fill="${idx === 0 ? "#1f6e1b" : idx === 1 ? "#2d8625" : "#3fa535"}"/>
          <text x="${l}" y="${y0 + 40}" font-size="10" fill="#5c7062">${escapeHtml(step.sublabel)}</text>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${header}${rowsHtml}`,
    "Воронка пути участника",
  );
}

/**
 * 1D horizontal range + IQR + median + all-85-region jittered strip plot comparing
 * 72 X5-present regions vs 13 non-X5 regions using Oct 2026 Rosstat food prices.
 */
export function renderRosstatRangeComparisonSvg(comp: AdminRosstatComparison): string {
  const W = 560;
  const H = 276;
  const l = 24;
  const r = 24;
  const plotW = W - l - r;

  const allCosts = comp.regions.map((rg) => rg.fullTableCostRub);
  const rawMin = allCosts.length ? Math.min(...allCosts) : 6500;
  const rawMax = allCosts.length ? Math.max(...allCosts) : 14000;
  if (allCosts.length === 0 || rawMax - rawMin < 50) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Нет регионального разброса цен для сравнения</text>`,
      "Сравнение стоимости праздничного стола по 85 регионам Росстата",
    );
  }
  const minX = Math.floor(rawMin / 500) * 500;
  const spanX = Math.max(Math.ceil(rawMax / 500) * 500 - minX, 1000);
  const maxX = minX + spanX;
  const xAt = (cost: number): number => l + ((cost - minX) / spanX) * plotW;

  const ticks: number[] = [];
  const tickStep = spanX > 6000 ? 1500 : 1000;
  for (let v = Math.ceil(minX / 1000) * 1000; v <= maxX; v += tickStep) {
    ticks.push(v);
  }

  const gridHtml = ticks
    .map((tick) => {
      const x = xAt(tick);
      return `
        <line x1="${x.toFixed(1)}" y1="20" x2="${x.toFixed(1)}" y2="${H - 30}" stroke="#e7efe8" stroke-width="1"/>
        <text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="#5c7062">${escapeHtml(fmtCompactRub(tick))}</text>
      `;
    })
    .join("");

  const tracks: { key: "x5_present" | "no_x5"; yCenter: number; headerY: number }[] = [
    { key: "x5_present", yCenter: 74, headerY: 32 },
    { key: "no_x5", yCenter: 186, headerY: 144 },
  ];

  const tracksHtml = tracks
    .map((tr) => {
      const grp = comp.groups.find((g) => g.group === tr.key);
      if (!grp || grp.n === 0) return "";
      const pts = comp.regions.filter((rg) => (tr.key === "x5_present" ? rg.hasX5 : !rg.hasX5));

      const xMin = xAt(grp.min);
      const xQ1 = xAt(grp.q1);
      const xMed = xAt(grp.median);
      const xQ3 = xAt(grp.q3);
      const xMax = xAt(grp.max);

      const dotsHtml = pts
        .map((rg) => {
          const cx = xAt(rg.fullTableCostRub);
          const jitterNorm = deterministicHash(rg.regionId) - 0.5;
          const cy = tr.yCenter + jitterNorm * 24;
          const tip = `${rg.regionName} (${rg.district})\n${rg.hasX5 ? "Присутствие сетей X5" : "Регион без сетей X5"}\nСтол на семью: ${fmtRub(rg.fullTableCostRub)} · индекс ${rg.priceIndex.toFixed(3)}\nНа 1 млн ₽ фонда: ${rg.familiesCoveredByRealCost.toFixed(1)} семей`;
          return `<circle class="admin-tip-target" tabindex="0" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="${grp.color}" fill-opacity="0.72" stroke="#ffffff" stroke-width="0.9" data-tip="${escapeHtml(tip)}"/>`;
        })
        .join("");

      const sorted = [...pts].sort((a, b) => a.fullTableCostRub - b.fullTableCostRub);
      const extremeCandidates = sorted.length >= 2 ? [sorted[0], sorted[sorted.length - 1]] : sorted;
      let lastLabelRight = -1e9;
      const extremeHtml = extremeCandidates
        .map((rg, idx) => {
          const cx = xAt(rg.fullTableCostRub);
          const label = `${rg.regionName.replace("Республика ", "Респ. ")} (${fmtCompactRub(rg.fullTableCostRub)})`;
          const anchor = idx === 0 && cx < l + 90 ? "start" : cx > W - r - 90 ? "end" : "middle";
          const estHalf = label.length * 3.15;
          const left = anchor === "start" ? cx : anchor === "end" ? cx - estHalf * 2 : cx - estHalf;
          if (left < lastLabelRight + 8) return "";
          lastLabelRight = left + estHalf * 2;
          return `<text x="${cx.toFixed(1)}" y="${tr.yCenter + 29}" text-anchor="${anchor}" font-size="9.5" fill="#5c7062">${escapeHtml(label)}</text>`;
        })
        .join("");

      return `
        <g>
          <text x="${l}" y="${tr.headerY}" font-size="11.5" font-weight="700" fill="#193022">${escapeHtml(grp.label)}</text>
          <text x="${W - r}" y="${tr.headerY}" text-anchor="end" font-size="10.5" fill="#5c7062">Медиана ${escapeHtml(fmtRub(grp.median))} · IQR ${escapeHtml(fmtRub(grp.q1))}–${escapeHtml(fmtRub(grp.q3))}</text>
          <line x1="${xMin.toFixed(1)}" y1="${tr.yCenter}" x2="${xMax.toFixed(1)}" y2="${tr.yCenter}" stroke="${grp.color}" stroke-width="1.5" stroke-opacity="0.55"/>
          <line x1="${xMin.toFixed(1)}" y1="${tr.yCenter - 6}" x2="${xMin.toFixed(1)}" y2="${tr.yCenter + 6}" stroke="${grp.color}" stroke-width="1.5"/>
          <line x1="${xMax.toFixed(1)}" y1="${tr.yCenter - 6}" x2="${xMax.toFixed(1)}" y2="${tr.yCenter + 6}" stroke="${grp.color}" stroke-width="1.5"/>
          <rect x="${xQ1.toFixed(1)}" y="${tr.yCenter - 13}" width="${Math.max(4, xQ3 - xQ1).toFixed(1)}" height="26" rx="5" fill="${grp.color}" fill-opacity="0.16" stroke="${grp.color}" stroke-opacity="0.45" stroke-width="1.1"/>
          ${dotsHtml}
          <line x1="${xMed.toFixed(1)}" y1="${tr.yCenter - 16}" x2="${xMed.toFixed(1)}" y2="${tr.yCenter + 16}" stroke="#193022" stroke-width="2.6" stroke-linecap="round"/>
          ${extremeHtml}
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${gridHtml}${tracksHtml}`,
    "Сравнение стоимости праздничного стола по 85 регионам Росстата (присутствие X5 vs без X5)",
  );
}

/**
 * 28-day Shewhart SPC control chart for Analysts: ±2σ warning, ±3σ anomaly, MA-7.
 */
export function renderSpcControlChartSvg(spc: AdminSpcSeries, maWindow = 7): string {
  const pts = spc.points;
  const W = 540;
  const H = 236;
  const l = 54;
  const r = 88;
  const t = 22;
  const b = 30;
  const plotW = W - l - r;
  const plotH = H - t - b;

  if (pts.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Недостаточно данных для контрольной карты</text>`,
      "Контрольная карта Шухарта (I-MR SPC)",
    );
  }

  const maxV = Math.max(spc.ucl3 * 1.06, ...pts.map((p) => p.value), 100);
  const xAt = (i: number): number =>
    pts.length === 1 ? l + plotW / 2 : l + (i / (pts.length - 1)) * plotW;
  const yAt = (v: number): number => t + plotH - (Math.max(0, v) / maxV) * plotH;

  const yMean = yAt(spc.mean);
  const yUcl2 = yAt(spc.ucl2);
  const yLcl2 = yAt(spc.lcl2);
  const yUcl3 = yAt(spc.ucl3);

  const rawLeftTicks = spc.stdDev > 1e-6 ? [0, spc.mean, spc.ucl2] : [0, spc.mean];
  let prevLeftY = Number.POSITIVE_INFINITY;
  const leftTicksHtml = rawLeftTicks
    .map((tick) => {
      const y = yAt(tick);
      if (Math.abs(prevLeftY - y) < 13) return "";
      prevLeftY = y;
      return `<text x="${l - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#5c7062">${escapeHtml(fmtCompactRub(tick))}</text>`;
    })
    .join("");

  const rightLabelsRaw =
    spc.stdDev > 1e-6
      ? [
          { y: yUcl3, text: `+3σ (${fmtCompactRub(spc.ucl3)})`, color: "#e30613", weight: "700" },
          { y: yUcl2, text: `+2σ (${fmtCompactRub(spc.ucl2)})`, color: "#b45309", weight: "600" },
          { y: yMean, text: `μ = ${fmtCompactRub(spc.mean)}`, color: "#193022", weight: "700" },
        ]
      : [{ y: yMean, text: `μ = ${fmtCompactRub(spc.mean)}`, color: "#193022", weight: "700" }];

  let prevRightY = -Infinity;
  const rightLabelsHtml = rightLabelsRaw
    .sort((a, bItem) => a.y - bItem.y)
    .map((lbl) => {
      const yClamped = Math.min(H - b - 4, Math.max(prevRightY + 12.5, Math.max(t + 6, lbl.y + 3.5)));
      prevRightY = yClamped;
      return `<text x="${W - r + 6}" y="${yClamped.toFixed(1)}" font-size="9.5" font-weight="${lbl.weight}" fill="${lbl.color}">${escapeHtml(lbl.text)}</text>`;
    })
    .join("");

  const corridorHtml = `
    <rect x="${l}" y="${yUcl2.toFixed(1)}" width="${plotW}" height="${Math.max(2, yLcl2 - yUcl2).toFixed(1)}" fill="#3fa535" fill-opacity="0.08"/>
    ${
      spc.stdDev > 1e-6
        ? `
          <line x1="${l}" y1="${yUcl3.toFixed(1)}" x2="${W - r}" y2="${yUcl3.toFixed(1)}" stroke="#e30613" stroke-width="1.2" stroke-dasharray="2 3"/>
          <line x1="${l}" y1="${yUcl2.toFixed(1)}" x2="${W - r}" y2="${yUcl2.toFixed(1)}" stroke="#d97706" stroke-width="1.2" stroke-dasharray="5 3"/>
        `
        : ""
    }
    <line x1="${l}" y1="${yMean.toFixed(1)}" x2="${W - r}" y2="${yMean.toFixed(1)}" stroke="#2d8625" stroke-width="1.2" stroke-dasharray="4 3"/>
    ${
      spc.lcl2 > 0 && spc.stdDev > 1e-6
        ? `<line x1="${l}" y1="${yLcl2.toFixed(1)}" x2="${W - r}" y2="${yLcl2.toFixed(1)}" stroke="#d97706" stroke-width="1" stroke-dasharray="5 3" stroke-opacity="0.65"/>`
        : ""
    }
    ${rightLabelsHtml}
  `;

  const maPath =
    pts.length >= 2
      ? pts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.ma7).toFixed(1)}`).join(" ")
      : "";
  const valPath =
    pts.length >= 2
      ? pts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.value).toFixed(1)}`).join(" ")
      : "";

  const xIndices = pickProportionalIndices(pts.length, 6);
  const xLabelsHtml = xIndices
    .map((idx) => {
      const anchor =
        pts.length === 1 ? "middle" : idx === 0 ? "start" : idx === pts.length - 1 ? "end" : "middle";
      return `<text x="${xAt(idx).toFixed(1)}" y="${H - 10}" text-anchor="${anchor}" font-size="9.5" fill="#5c7062">${escapeHtml(pts[idx].label)}</text>`;
    })
    .join("");

  const dotsHtml = pts
    .map((p, idx) => {
      const cx = xAt(idx);
      const cy = yAt(p.value);
      const fill = p.status === "anomaly" ? "#e30613" : p.status === "warning" ? "#d97706" : "#2d8625";
      const statusText = p.status === "anomaly" ? "Аномалия (|z| ≥ 3.0)" : p.status === "warning" ? "Сигнал (|z| ≥ 2.0)" : "В норме";
      const tip = `${p.label} · ${fmtRub(p.value)}\nMA-${maWindow}: ${fmtRub(p.ma7)} · z = ${p.zScore.toFixed(2)} (σ̂ I-MR)\n${statusText}`;
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          ${p.status === "anomaly" ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7" fill="#e30613" fill-opacity="0.2"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${p.status === "normal" ? "2.8" : "4"}" fill="${fill}" stroke="#ffffff" stroke-width="1.2"/>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `
      <line x1="${l}" y1="${t + plotH}" x2="${W - r}" y2="${t + plotH}" stroke="#cfdfd1" stroke-width="1"/>
      ${leftTicksHtml}
      ${corridorHtml}
      ${maPath ? `<path d="${maPath}" fill="none" stroke="#0e7490" stroke-width="1.6" stroke-dasharray="3 2"/>` : ""}
      ${valPath ? `<path d="${valPath}" fill="none" stroke="#2d8625" stroke-width="1.9" stroke-linejoin="round"/>` : ""}
      ${xLabelsHtml}
      ${dotsHtml}
    `,
    "Контрольная карта Шухарта по дням пилота",
  );
}

/**
 * D1–D28 survival retention curve with Wilson 95% confidence interval ribbons.
 */
export function renderRetentionCurveSvg(points: AdminRetentionPoint[]): string {
  const W = 430;
  const H = 220;
  const l = 42;
  const r = 18;
  const t = 16;
  const b = 32;
  const plotW = W - l - r;
  const plotH = H - t - b;

  if (points.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Нет данных кривой удержания</text>`,
      "Кривые удержания D1–D28",
    );
  }

  const xAt = (i: number): number =>
    points.length <= 1 ? l + plotW / 2 : l + (i / (points.length - 1)) * plotW;
  const yAt = (pct: number): number => t + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

  const yTicks = [0, 25, 50, 75, 100];
  const gridHtml = yTicks
    .map((tick) => {
      const y = yAt(tick);
      return `
        <line x1="${l}" y1="${y.toFixed(1)}" x2="${W - r}" y2="${y.toFixed(1)}" stroke="#e3ece4" stroke-width="1"/>
        <text x="${l - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#5c7062">${tick}%</text>
      `;
    })
    .join("");

  const ribbon = (highKey: "gamifiedHighPct" | "controlHighPct", lowKey: "gamifiedLowPct" | "controlLowPct"): string => {
    const topPts = points.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p[highKey]).toFixed(1)}`);
    const botPts = [...points]
      .reverse()
      .map((p, revIdx) => `${xAt(points.length - 1 - revIdx).toFixed(1)},${yAt(p[lowKey]).toFixed(1)}`);
    return `M${topPts.join(" L")} L${botPts.join(" L")} Z`;
  };

  const gLine = points.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.gamifiedPct).toFixed(1)}`).join(" ");
  const cLine = points.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.controlPct).toFixed(1)}`).join(" ");

  const xLabels = points
    .map((p, i) => `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#5c7062">${escapeHtml(p.label)}</text>`)
    .join("");

  const dotsHtml = points
    .map((p, i) => {
      const cx = xAt(i);
      const gy = yAt(p.gamifiedPct);
      const cy = yAt(p.controlPct);
      const gTip = `${p.label} · Группа А (игры): ${p.gamifiedPct.toFixed(1)}%\nWilson 95% CI: ${p.gamifiedLowPct.toFixed(1)}% – ${p.gamifiedHighPct.toFixed(1)}%`;
      const cTip = `${p.label} · Контроль B: ${p.controlPct.toFixed(1)}%\nWilson 95% CI: ${p.controlLowPct.toFixed(1)}% – ${p.controlHighPct.toFixed(1)}%`;
      return `
        <circle class="admin-tip-target" tabindex="0" cx="${cx.toFixed(1)}" cy="${gy.toFixed(1)}" r="3.6" fill="#2d8625" stroke="#ffffff" stroke-width="1.2" data-tip="${escapeHtml(gTip)}"/>
        <circle class="admin-tip-target" tabindex="0" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="#64748b" stroke="#ffffff" stroke-width="1.2" data-tip="${escapeHtml(cTip)}"/>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `
      ${gridHtml}
      <path d="${ribbon("controlHighPct", "controlLowPct")}" fill="#64748b" fill-opacity="0.14"/>
      <path d="${ribbon("gamifiedHighPct", "gamifiedLowPct")}" fill="#2d8625" fill-opacity="0.16"/>
      <path d="${cLine}" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/>
      <path d="${gLine}" fill="none" stroke="#2d8625" stroke-width="2.4" stroke-linecap="round"/>
      ${xLabels}
      ${dotsHtml}
    `,
    "Кривые удержания D1–D28 с доверительным интервалом Уилсона 95%",
  );
}

/**
 * Unclipped A/B lift Forest Plot: W=468, l=156, r=74 guarantees full Russian labels
 * and right-edge "+34.3 п.п." never overflow SVG viewBox.
 */
export function renderAbForestPlotSvg(tests: AdminAbMetricTest[]): string {
  const W = 468;
  const H = 220;
  const l = 156;
  const r = 74;
  const t = 22;
  const b = 34;
  const plotW = W - l - r;
  const plotH = H - t - b;

  if (tests.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Нет данных для A/B-сравнения</text>`,
      "Forest Plot прироста в A/B-тесте",
    );
  }

  const maxHigh = Math.max(40, ...tests.map((tt) => tt.ciHighPp));
  const minLow = Math.min(0, ...tests.map((tt) => tt.ciLowPp));
  const minX = Math.min(0, Math.floor(minLow / 10) * 10);
  const maxX = Math.ceil((maxHigh + 4) / 10) * 10;
  const spanX = Math.max(maxX - minX, 20);
  const xAt = (pp: number): number => l + ((pp - minX) / spanX) * plotW;

  const xZero = xAt(0);
  const ticks: number[] = [];
  for (let v = minX; v <= maxX; v += 20) ticks.push(v);

  const gridHtml = ticks
    .map((tick) => {
      const x = xAt(tick);
      return `
        <line x1="${x.toFixed(1)}" y1="${t}" x2="${x.toFixed(1)}" y2="${t + plotH}" stroke="#e7efe8" stroke-width="1"/>
        <text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="#5c7062">${tick > 0 ? `+${tick}` : tick} п.п.</text>
      `;
    })
    .join("");

  const zeroLine = `
    <line x1="${xZero.toFixed(1)}" y1="${t - 4}" x2="${xZero.toFixed(1)}" y2="${t + plotH}" stroke="#e30613" stroke-width="1.3" stroke-dasharray="4 3"/>
    <text x="${xZero.toFixed(1)}" y="${t - 7}" text-anchor="middle" font-size="10" font-weight="700" fill="#e30613">H₀ = 0</text>
  `;

  const stepY = plotH / Math.max(tests.length, 1);
  const rowsHtml = tests
    .map((tst, idx) => {
      const cy = t + stepY * (idx + 0.5);
      const xLow = xAt(tst.ciLowPp);
      const xDiff = xAt(tst.diffPp);
      const xHigh = xAt(tst.ciHighPp);
      const pText = tst.pValue < 0.001 ? "p < 0.001" : `p = ${tst.pValue.toFixed(3)}`;
      const diffText = `${tst.diffPp >= 0 ? "+" : ""}${tst.diffPp.toFixed(1)} п.п.`;
      const ciLowStr = `${tst.ciLowPp >= 0 ? "+" : ""}${tst.ciLowPp.toFixed(1)}`;
      const ciHighStr = `${tst.ciHighPp >= 0 ? "+" : ""}${tst.ciHighPp.toFixed(1)}`;
      const tip = `${tst.label}\nИгры: ${tst.gamifiedPct.toFixed(1)}% vs Контроль: ${tst.controlPct.toFixed(1)}%\nПрирост: ${diffText} (95% CI: ${ciLowStr}…${ciHighStr} п.п.)\nz = ${tst.zStat.toFixed(2)} · ${pText}`;

      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          <text x="${l - 10}" y="${(cy - 3).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#193022">${escapeHtml(tst.label)}</text>
          <text x="${l - 10}" y="${(cy + 11).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#5c7062">z=${tst.zStat.toFixed(2)} · ${pText}</text>
          <line x1="${xLow.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${xHigh.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#2d8625" stroke-width="2.2"/>
          <line x1="${xLow.toFixed(1)}" y1="${(cy - 5).toFixed(1)}" x2="${xLow.toFixed(1)}" y2="${(cy + 5).toFixed(1)}" stroke="#2d8625" stroke-width="2"/>
          <line x1="${xHigh.toFixed(1)}" y1="${(cy - 5).toFixed(1)}" x2="${xHigh.toFixed(1)}" y2="${(cy + 5).toFixed(1)}" stroke="#2d8625" stroke-width="2"/>
          <circle cx="${xDiff.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.8" fill="#2d8625" stroke="#ffffff" stroke-width="1.3"/>
          <text x="${(xHigh + 6).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" font-size="10.5" font-weight="800" fill="#193022">${diffText}</text>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${gridHtml}${zeroLine}${rowsHtml}`,
    "Forest Plot прироста в A/B-тесте (95% доверительный интервал)",
  );
}

/**
 * Понятный для совета директоров восходящий график накопленного эффекта (₽ и закрытых семей).
 */
export function renderCumulativeGrowthSvg(
  spc: AdminSpcSeries,
  medianTableCostRub: number,
): string {
  const pts = spc.points;
  const W = 540;
  const H = 224;
  const l = 64;
  const r = 24;
  const t = 24;
  const b = 32;
  const plotW = W - l - r;
  const plotH = H - t - b;
  const safeMedian = Math.max(500, medianTableCostRub || 4619);

  if (pts.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Пока нет операций за выбранный период</text>`,
      "Рост помощи нарастающим итогом",
    );
  }

  let acc = 0;
  const cumPts = pts.map((p) => {
    acc = Number((acc + p.value).toFixed(2));
    return {
      label: p.label,
      cumRub: acc,
      stepRub: p.value,
      cumFamilies: acc / safeMedian,
    };
  });

  const maxRub = Math.max(niceTightCeilRub(acc * 1.12), 1000);
  const xAt = (i: number): number =>
    cumPts.length === 1 ? l + plotW / 2 : l + (i / (cumPts.length - 1)) * plotW;
  const yAt = (v: number): number => t + plotH - (Math.max(0, v) / maxRub) * plotH;

  const gridTicks = [0, maxRub * 0.5, maxRub];
  const gridHtml = gridTicks
    .map((tick) => {
      const y = yAt(tick);
      return `
        <line x1="${l}" y1="${y.toFixed(1)}" x2="${W - r}" y2="${y.toFixed(1)}" stroke="#e3ece4" stroke-width="1"/>
        <text x="${l - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#5c7062">${escapeHtml(fmtCompactRub(tick))}</text>
      `;
    })
    .join("");

  const areaPath =
    cumPts.length >= 2
      ? `${cumPts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.cumRub).toFixed(1)}`).join(" ")} L${xAt(cumPts.length - 1).toFixed(1)} ${(t + plotH).toFixed(1)} L${xAt(0).toFixed(1)} ${(t + plotH).toFixed(1)} Z`
      : "";
  const linePath =
    cumPts.length >= 2
      ? cumPts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)} ${yAt(p.cumRub).toFixed(1)}`).join(" ")
      : "";

  const labelIndices = pickProportionalIndices(cumPts.length, 6);
  const xLabelsHtml = labelIndices
    .map((idx) => {
      const anchor =
        cumPts.length === 1 ? "middle" : idx === 0 ? "start" : idx === cumPts.length - 1 ? "end" : "middle";
      return `<text x="${xAt(idx).toFixed(1)}" y="${H - 10}" text-anchor="${anchor}" font-size="10" fill="#5c7062">${escapeHtml(cumPts[idx].label)}</text>`;
    })
    .join("");

  const dotsHtml = cumPts
    .map((p, idx) => {
      const cx = xAt(idx);
      const cy = yAt(p.cumRub);
      const isLast = idx === cumPts.length - 1;
      const tip = `К ${p.label}: накоплено ${fmtRub(p.cumRub)}\nЗа интервал: +${fmtRub(p.stepRub)} · Всего ≈${p.cumFamilies.toFixed(1).replace(".", ",")} семей`;
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          ${isLast ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="7.5" fill="#2d8625" fill-opacity="0.22"/>` : ""}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isLast ? "4.6" : "3.1"}" fill="#2d8625" stroke="#ffffff" stroke-width="1.3"/>
        </g>
      `;
    })
    .join("");

  const lastPt = cumPts[cumPts.length - 1];
  const lastX = xAt(cumPts.length - 1);
  const lastY = yAt(lastPt.cumRub);
  const badgeText = `${fmtCompactRub(lastPt.cumRub)} · ≈${fmtInt(lastPt.cumFamilies)} сем.`;
  const badgeW = Math.min(180, badgeText.length * 6.4 + 16);
  const badgeX = Math.max(l + 4, Math.min(W - r - badgeW, lastX - badgeW + 6));
  const badgeY = Math.max(4, lastY - 26);

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `
      <defs>
        <linearGradient id="x5ExecCumFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2d8625" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#2d8625" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridHtml}
      ${areaPath ? `<path d="${areaPath}" fill="url(#x5ExecCumFill)"/>` : ""}
      ${linePath ? `<path d="${linePath}" fill="none" stroke="#2d8625" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      <g>
        <rect x="${badgeX.toFixed(1)}" y="${badgeY.toFixed(1)}" width="${badgeW.toFixed(1)}" height="19" rx="9.5" fill="#193022"/>
        <text x="${(badgeX + badgeW / 2).toFixed(1)}" y="${(badgeY + 13).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">${escapeHtml(badgeText)}</text>
      </g>
      ${xLabelsHtml}
      ${dotsHtml}
    `,
    "Восходящий график накопленного эффекта помощи",
  );
}

function niceTightCeilRub(rawMax: number): number {
  const safe = Math.max(100, rawMax);
  const exp = Math.floor(Math.log10(safe));
  const step = Math.pow(10, Math.max(1, exp - 1)) * 2;
  return Math.ceil(safe / step) * step;
}

/**
 * Простая столбчатая диаграмма сборов по периодам (месяцы / недели / дни) без статистического жаргона.
 */
export function renderPeriodBarsChartSvg(spc: AdminSpcSeries, unitLabel = "₽"): string {
  const pts = spc.points;
  const W = 540;
  const H = 228;
  const l = 60;
  const r = 18;
  const t = 28;
  const b = 34;
  const plotW = W - l - r;
  const plotH = H - t - b;

  if (pts.length === 0) {
    return svgShell(
      `0 0 ${W} ${H}`,
      "admin-chart-svg",
      `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="#5c7062">Нет данных для столбчатой диаграммы (${escapeHtml(unitLabel)})</text>`,
      "Столбчатая диаграмма сборов по периодам",
    );
  }

  const maxV = niceTightCeilRub(Math.max(...pts.map((p) => p.value), spc.mean, 100) * 1.15);
  const yAt = (v: number): number => t + plotH - (Math.max(0, v) / maxV) * plotH;
  const slotW = plotW / pts.length;
  const barW = Math.max(4, Math.min(28, slotW * 0.68));

  const gridTicks = [0, maxV * 0.5, maxV];
  const gridHtml = gridTicks
    .map((tick) => {
      const y = yAt(tick);
      return `
        <line x1="${l}" y1="${y.toFixed(1)}" x2="${W - r}" y2="${y.toFixed(1)}" stroke="#e3ece4" stroke-width="1"/>
        <text x="${l - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#5c7062">${escapeHtml(fmtCompactRub(tick))}</text>
      `;
    })
    .join("");

  const meanY = yAt(spc.mean);
  const avgLineHtml =
    spc.mean > 0
      ? `
        <line x1="${l}" y1="${meanY.toFixed(1)}" x2="${W - r}" y2="${meanY.toFixed(1)}" stroke="#0e7490" stroke-width="1.5" stroke-dasharray="4 3"/>
        <line x1="${W - r - 156}" y1="10" x2="${W - r - 138}" y2="10" stroke="#0e7490" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text x="${W - r - 133}" y="13.5" font-size="10" font-weight="700" fill="#0e7490">Среднее: ${escapeHtml(fmtCompactRub(spc.mean))}</text>
      `
      : "";

  const labelStep = pts.length <= 12 ? 1 : Math.ceil(pts.length / 7);
  const showBarValues = pts.length <= 14;

  const barsHtml = pts
    .map((p, idx) => {
      const cx = l + slotW * (idx + 0.5);
      const x = cx - barW / 2;
      const y = yAt(p.value);
      const h = Math.max(p.value > 0 ? 3 : 0, t + plotH - y);
      const famStr = p.familiesEq.toFixed(1).replace(".", ",");
      const tip = `${p.label}\nСобрано: ${fmtRub(p.value)}\nОпераций: ${fmtInt(p.opsCount)} · ≈${famStr} семей`;
      const topLabel = showBarValues && p.value > 0
        ? `<text x="${cx.toFixed(1)}" y="${Math.max(t + 10, y - 5).toFixed(1)}" text-anchor="middle" font-size="8.6" font-weight="700" fill="#193022">${escapeHtml(fmtCompactRub(p.value).replace(" ₽", ""))}</text>`
        : "";
      const xLabel =
        idx % labelStep === 0 || idx === pts.length - 1
          ? `<text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="#5c7062">${escapeHtml(p.label)}</text>`
          : "";
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          <rect x="${(l + slotW * idx).toFixed(1)}" y="${t}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent"/>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3.5" fill="${p.value >= spc.mean ? "#2d8625" : "#67b75d"}"/>
          ${topLabel}
          ${xLabel}
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${gridHtml}${barsHtml}${avgLineHtml}`,
    "Столбчатая диаграмма сборов по периодам",
  );
}

/**
 * Простая горизонтальная столбчатая диаграмма для совета директоров:
 * сколько семей обеспечит 1 млн ₽ фонда в регионах присутствия X5 vs без X5 (данные Росстата).
 */
export function renderExecutiveRosstatBarsSvg(comp: AdminRosstatComparison): string {
  const W = 540;
  const x5Grp = comp.groups.find((g) => g.group === "x5_present");
  const noX5Grp = comp.groups.find((g) => g.group === "no_x5");

  const sortedByCost = [...comp.regions].sort((a, b) => a.fullTableCostRub - b.fullTableCostRub);
  const picks: typeof comp.regions = [];
  const pushUnique = (rg: (typeof comp.regions)[number] | undefined) => {
    if (rg && !picks.some((p) => p.regionId === rg.regionId)) picks.push(rg);
  };
  pushUnique(sortedByCost[0]); // самый доступный регион
  pushUnique(sortedByCost.find((r) => r.regionId === "kda") || sortedByCost[Math.floor(sortedByCost.length * 0.25)]);
  pushUnique(sortedByCost.find((r) => r.regionId === "mow") || sortedByCost[Math.floor(sortedByCost.length * 0.5)]);
  pushUnique(sortedByCost.find((r) => r.regionId === "sa"));
  pushUnique(sortedByCost[sortedByCost.length - 1]); // самый дорогой (Чукотка)

  const summaryRows = [
    ...(x5Grp
      ? [{
          label: `С сетями X5 (${x5Grp.n} рег.)`,
          sublabel: `Стол ~${fmtRub(x5Grp.median)}`,
          families: x5Grp.familiesAtMedian,
          color: "#2d8625",
          tip: `72 региона с сетями X5 · медиана стола ${fmtRub(x5Grp.median)} → ${x5Grp.familiesAtMedian} семей на 1 млн ₽`,
        }]
      : []),
    ...(noX5Grp
      ? [{
          label: `Без сетей X5 (${noX5Grp.n} рег.)`,
          sublabel: `Стол ~${fmtRub(noX5Grp.median)}`,
          families: noX5Grp.familiesAtMedian,
          color: "#c2410c",
          tip: `13 отдалённых регионов без X5 · медиана стола ${fmtRub(noX5Grp.median)} → ${noX5Grp.familiesAtMedian} семей на 1 млн ₽`,
        }]
      : []),
  ];

  const exampleRows = picks.map((rg) => ({
    label: rg.regionName.replace("Республика ", "Респ. ").replace(" — ", " / "),
    sublabel: `${fmtRub(rg.fullTableCostRub)}/стол · ${rg.hasX5 ? "есть X5" : "без X5"}`,
    families: rg.familiesCoveredByRealCost,
    color: rg.hasX5 ? "#64b65c" : "#ea8c55",
    tip: `${rg.regionName} (${rg.district})\nСтоимость полной корзины Росстата: ${fmtRub(rg.fullTableCostRub)}\nНа 1 млн ₽ фонда: ${rg.familiesCoveredByRealCost.toFixed(1)} семей`,
  }));

  const rows = [...summaryRows, ...exampleRows];
  const maxFam = Math.max(100, ...rows.map((r) => r.families)) * 1.06;
  const l = 178;
  const r = 104;
  const trackW = W - l - r;
  const rowH = 31;
  const top = 12;
  const dividerGap = summaryRows.length > 0 && exampleRows.length > 0 ? 14 : 0;
  const H = top + rows.length * rowH + dividerGap + 8;

  const diffFam = x5Grp && noX5Grp ? Math.round(x5Grp.familiesAtMedian - noX5Grp.familiesAtMedian) : 0;
  const rowsHtml = rows
    .map((row, idx) => {
      const extraY = idx >= summaryRows.length ? dividerGap : 0;
      const y0 = top + idx * rowH + extraY;
      const barW = Math.max(6, (row.families / maxFam) * trackW);
      const dividerHtml =
        idx === summaryRows.length && dividerGap > 0
          ? `<line x1="6" y1="${y0 - 7}" x2="${W - 6}" y2="${y0 - 7}" stroke="#e2ece3" stroke-dasharray="3 3"/>`
          : "";
      const isSummary = idx < summaryRows.length;
      const extraBadge =
        idx === 0 && diffFam > 0 ? ` (+${diffFam})` : "";
      return `
        ${dividerHtml}
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(row.tip)}">
          <rect x="0" y="${y0}" width="${W}" height="${rowH - 2}" fill="transparent"/>
          <text x="6" y="${y0 + 13}" font-size="${isSummary ? "11.5" : "11"}" font-weight="${isSummary ? "800" : "700"}" fill="#193022">${escapeHtml(row.label)}</text>
          <text x="6" y="${y0 + 25}" font-size="9.5" fill="#5c7062">${escapeHtml(row.sublabel)}</text>
          <rect x="${l}" y="${y0 + 7}" width="${trackW}" height="13" rx="6.5" fill="#edf4ee"/>
          <rect x="${l}" y="${y0 + 7}" width="${barW.toFixed(1)}" height="13" rx="6.5" fill="${row.color}"/>
          <text x="${l + trackW + 8}" y="${y0 + 17}" font-size="11" font-weight="800" fill="#193022">${fmtInt(row.families)} сем.${escapeHtml(extraBadge)}</text>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    rowsHtml,
    "Сколько семей обеспечит 1 млн ₽ по регионам РФ (Росстат)",
  );
}

/**
 * Понятные парные столбцы без z-тестов и Forest Plot: во сколько раз маскот и игры повышают вовлечение.
 */
export function renderExecutiveImpactBarsSvg(cc: AdminCohortComparison): string {
  const W = 540;
  const top = 30;
  const rowH = 54;
  const H = top + 3 * rowH + 10;
  const l = 166;
  const r = 124;
  const trackW = W - l - r;

  const metrics = [
    {
      label: "Возврат через 7 дней",
      gam: cc.gamifiedD7RetentionPct,
      ctrl: cc.nonGamifiedD7RetentionPct,
    },
    {
      label: "Помогают ≥1 раза",
      gam: cc.gamifiedDonorConvPct,
      ctrl: cc.nonGamifiedDonorConvPct,
    },
    {
      label: "Повторно (≥2 раз)",
      gam: cc.gamifiedRepeatDonorPct,
      ctrl: cc.nonGamifiedRepeatDonorPct,
    },
  ];
  const maxPct = Math.max(60, ...metrics.map((m) => Math.max(m.gam, m.ctrl)));

  const legend = `
    <g transform="translate(${l}, 13)">
      <rect x="0" y="-7" width="10" height="8" rx="2" fill="#2d8625"/>
      <text x="15" y="0" font-size="10.5" font-weight="700" fill="#193022">С маскотом и играми</text>
      <rect x="148" y="-7" width="10" height="8" rx="2" fill="#94a3b8"/>
      <text x="163" y="0" font-size="10.5" font-weight="600" fill="#5c7062">Обычная страница</text>
    </g>
  `;

  const rowsHtml = metrics
    .map((m, idx) => {
      const y0 = top + idx * rowH;
      const gW = Math.max(6, (m.gam / maxPct) * trackW);
      const cW = Math.max(4, (m.ctrl / maxPct) * trackW);
      const ratio = (m.gam / Math.max(0.1, m.ctrl)).toFixed(1).replace(".", ",");
      const tip = `${m.label}\nС маскотом и играми: ${m.gam}%\nОбычная страница: ${m.ctrl}%\nРост в ${ratio} раза`;
      return `
        <g class="admin-tip-target" tabindex="0" data-tip="${escapeHtml(tip)}">
          <rect x="0" y="${y0}" width="${W}" height="${rowH - 4}" fill="transparent"/>
          <text x="4" y="${y0 + 20}" font-size="11.5" font-weight="800" fill="#193022">${escapeHtml(m.label)}</text>
          <text x="4" y="${y0 + 34}" font-size="10" font-weight="700" fill="#2d8625">В ${ratio}× выше</text>

          <rect x="${l}" y="${y0 + 8}" width="${trackW}" height="12" rx="4" fill="#eaf6e8"/>
          <rect x="${l}" y="${y0 + 8}" width="${gW.toFixed(1)}" height="12" rx="4" fill="#2d8625"/>
          <text x="${l + trackW + 8}" y="${y0 + 18}" font-size="11" font-weight="800" fill="#193022">${m.gam}% (игры)</text>

          <rect x="${l}" y="${y0 + 25}" width="${trackW}" height="10" rx="4" fill="#f1f5f9"/>
          <rect x="${l}" y="${y0 + 25}" width="${cW.toFixed(1)}" height="10" rx="4" fill="#94a3b8"/>
          <text x="${l + trackW + 8}" y="${y0 + 33.5}" font-size="10.5" fill="#5c7062">${m.ctrl}% (обычно)</text>
        </g>
      `;
    })
    .join("");

  return svgShell(
    `0 0 ${W} ${H}`,
    "admin-chart-svg",
    `${legend}${rowsHtml}`,
    "Эффект вовлечения с маскотом и играми по сравнению с обычной страницей",
  );
}

/**
 * Delegated hover/focus tooltip controller for all SVG chart targets inside rootEl.
 */
export function attachChartTooltipDelegation(rootEl: HTMLElement, tooltipEl: HTMLElement): void {
  const positionAt = (clientX: number, clientY: number): void => {
    const pad = 12;
    const rect = tooltipEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = clientX + pad;
    let top = clientY + pad;
    if (left + rect.width + 8 > vw) left = Math.max(8, clientX - rect.width - pad);
    if (top + rect.height + 8 > vh) top = Math.max(8, clientY - rect.height - pad);
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
  };

  tooltipEl.hidden = true;
  tooltipEl.setAttribute("aria-hidden", "true");

  const showTip = (target: HTMLElement, clientX: number, clientY: number): void => {
    const raw = target.dataset.tip;
    if (!raw) return;
    tooltipEl.innerHTML = escapeHtml(raw).replace(/\n/g, "<br>");
    tooltipEl.hidden = false;
    tooltipEl.setAttribute("aria-hidden", "false");
    tooltipEl.classList.add("is-visible");
    positionAt(clientX, clientY);
  };

  const hideTip = (): void => {
    tooltipEl.classList.remove("is-visible");
    tooltipEl.setAttribute("aria-hidden", "true");
    tooltipEl.hidden = true;
  };

  rootEl.addEventListener("pointerover", (e) => {
    const t = (e.target as HTMLElement | null)?.closest<HTMLElement>(".admin-tip-target[data-tip]");
    if (!t) return;
    showTip(t, e.clientX, e.clientY);
  });

  rootEl.addEventListener("pointermove", (e) => {
    if (tooltipEl.hidden) return;
    positionAt(e.clientX, e.clientY);
  });

  rootEl.addEventListener("pointerout", (e) => {
    const related = e.relatedTarget as HTMLElement | null;
    if (related?.closest(".admin-tip-target[data-tip]")) return;
    hideTip();
  });

  rootEl.addEventListener("focusin", (e) => {
    const t = (e.target as HTMLElement | null)?.closest<HTMLElement>(".admin-tip-target[data-tip]");
    if (!t) return;
    const rect = t.getBoundingClientRect();
    showTip(t, rect.left + rect.width / 2, rect.top);
  });

  rootEl.addEventListener("focusout", () => {
    hideTip();
  });

  rootEl.addEventListener("mouseleave", hideTip);
}
