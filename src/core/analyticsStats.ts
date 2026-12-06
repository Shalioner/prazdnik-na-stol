/**
 * Чистый статистический движок для Пульта организатора БФ «Выручаем» × X5 Tech.
 * Включает:
 * - описательную статистику (mean, median, Q1/Q3/IQR, σ, σ², CV, P90/P95, skewness);
 * - контрольную карту Шухарта (SPC: μ, σ, ±2σ предупреждение, ±3σ UCL/LCL, скользящее среднее 7д и детекцию аномалий);
 * - статистический вывод A/B: 95% доверительный интервал Вилсона, двухвыборочный z-тест + p-value,
 *   квантиль нормального распределения (Acklam) и калькулятор MDE / размера выборки / CUPED (1 - ρ²).
 */

export interface DistributionStats {
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  whiskerLow: number;
  whiskerHigh: number;
  p90: number;
  p95: number;
  max: number;
  mean: number;
  variance: number;
  stdDev: number;
  cvPct: number;
  skewness: number;
  outliers: number[];
}

export interface SpcPoint {
  index: number;
  label: string;
  value: number;
  ma7: number;
  opsCount: number;
  familiesEq: number;
  zScore: number;
  status: "normal" | "warning" | "anomaly";
  isPartial?: boolean;
}

export interface SpcSeriesStats {
  points: SpcPoint[];
  mean: number;
  stdDev: number;
  ucl2: number;
  lcl2: number;
  ucl3: number;
  lcl3: number;
  anomalyCount: number;
  warningCount: number;
}

export interface WilsonInterval {
  rate: number;
  low: number;
  high: number;
  pct: number;
  lowPct: number;
  highPct: number;
}

export interface TwoProportionTestResult {
  diffPct: number;
  relativeLiftPct: number;
  zStat: number;
  pValue: number;
  ciLowPct: number;
  ciHighPct: number;
  significant95: boolean;
}

export interface CupedMdeResult {
  mdeRelativePct: number;
  mdeAbsolutePp: number;
  nPerGroupRaw: number;
  nPerGroupCuped: number;
  varianceReductionPct: number;
  daysSavedPct: number;
}

/** Приближение обратной функции стандартного нормального распределения Φ⁻¹(p) (Acklam, точность ~1e-9). */
export function normPpf(p: number): number {
  const clamped = Math.min(1 - 1e-12, Math.max(1e-12, p));
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];
  const plow = 0.02425;
  const phigh = 1 - plow;
  if (clamped < plow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (clamped > phigh) {
    const q = Math.sqrt(-2 * Math.log(1 - clamped));
    return -(
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  const q = clamped - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}

/** Приближение функции ошибок erf(x) (Abramowitz & Stegun 7.1.26, точность 1.5e-7). */
function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export function normCdf(z: number): number {
  return 0.5 * (1 + erfApprox(z / Math.SQRT2));
}

export function quantileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = Math.min(1, Math.max(0, p)) * (sorted.length - 1);
  const base = Math.floor(pos);
  const rest = pos - base;
  const lo = sorted[base];
  const hi = sorted[Math.min(sorted.length - 1, base + 1)];
  return lo + rest * (hi - lo);
}

export function computeDistributionStats(rawValues: number[]): DistributionStats {
  const vals = rawValues.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = vals.length;
  if (n === 0) {
    return {
      n: 0,
      min: 0,
      q1: 0,
      median: 0,
      q3: 0,
      iqr: 0,
      whiskerLow: 0,
      whiskerHigh: 0,
      p90: 0,
      p95: 0,
      max: 0,
      mean: 0,
      variance: 0,
      stdDev: 0,
      cvPct: 0,
      skewness: 0,
      outliers: [],
    };
  }
  const min = vals[0];
  const max = vals[n - 1];
  const q1 = quantileSorted(vals, 0.25);
  const median = quantileSorted(vals, 0.5);
  const q3 = quantileSorted(vals, 0.75);
  const p90 = quantileSorted(vals, 0.9);
  const p95 = quantileSorted(vals, 0.95);
  const iqr = Math.max(0, q3 - q1);
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const inliers = vals.filter((v) => v >= lowFence && v <= highFence);
  const whiskerLow = inliers.length ? inliers[0] : min;
  const whiskerHigh = inliers.length ? inliers[inliers.length - 1] : max;
  const outliers = vals.filter((v) => v < lowFence || v > highFence);

  const mean = vals.reduce((s, v) => s + v, 0) / n;
  const denom = n > 1 ? n - 1 : 1;
  const variance = vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / denom;
  const stdDev = Math.sqrt(Math.max(0, variance));
  const cvPct = Math.abs(mean) > 1e-9 ? (stdDev / Math.abs(mean)) * 100 : 0;
  const skewness =
    stdDev > 1e-9 && n >= 3
      ? vals.reduce((s, v) => s + Math.pow((v - mean) / stdDev, 3), 0) / n
      : 0;

  return {
    n,
    min: Number(min.toFixed(2)),
    q1: Number(q1.toFixed(2)),
    median: Number(median.toFixed(2)),
    q3: Number(q3.toFixed(2)),
    iqr: Number(iqr.toFixed(2)),
    whiskerLow: Number(whiskerLow.toFixed(2)),
    whiskerHigh: Number(whiskerHigh.toFixed(2)),
    p90: Number(p90.toFixed(2)),
    p95: Number(p95.toFixed(2)),
    max: Number(max.toFixed(2)),
    mean: Number(mean.toFixed(2)),
    variance: Number(variance.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    cvPct: Number(cvPct.toFixed(1)),
    skewness: Number(skewness.toFixed(2)),
    outliers,
  };
}

/**
 * Контрольная карта Шухарта (I-MR): μ, σ̂ = MR̄ / 1.128, ±2σ warning, ±3σ anomaly, MA-k.
 * Использование скользящего размаха (Moving Range) исключает маскировку пиков и ограничение
 * Самуэльсона на коротких горизонтах (n ≥ 7); при нулевом MR̄ откатываемся к выборочному σ.
 */
export function computeSpcSeries(
  rawPoints: { label: string; value: number; opsCount: number; familiesEq: number; isPartial?: boolean }[],
  maWindow = 7,
): SpcSeriesStats {
  const n = rawPoints.length;
  if (n === 0) {
    return {
      points: [],
      mean: 0,
      stdDev: 0,
      ucl2: 0,
      lcl2: 0,
      ucl3: 0,
      lcl3: 0,
      anomalyCount: 0,
      warningCount: 0,
    };
  }
  const safeMa = Math.max(2, Math.round(maWindow));
  const vals = rawPoints.map((p) => p.value);
  const fullVals = rawPoints.filter((p) => !p.isPartial).map((p) => p.value);
  const baseVals = fullVals.length >= 5 ? fullVals : vals;
  const nb = baseVals.length;
  const mean = baseVals.reduce((s, v) => s + v, 0) / nb;
  const variance =
    nb > 1 ? baseVals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (nb - 1) : 0;
  const sampleStdDev = Math.sqrt(Math.max(0, variance));

  let mrSum = 0;
  for (let i = 1; i < nb; i += 1) {
    mrSum += Math.abs(baseVals[i] - baseVals[i - 1]);
  }
  const meanMr = nb > 1 ? mrSum / (nb - 1) : 0;
  const sigmaMr = meanMr / 1.128;
  const stdDev = sigmaMr > 1e-9 ? sigmaMr : sampleStdDev;

  const ucl2 = mean + 2 * stdDev;
  const lcl2 = Math.max(0, mean - 2 * stdDev);
  const ucl3 = mean + 3 * stdDev;
  const lcl3 = Math.max(0, mean - 3 * stdDev);

  let anomalyCount = 0;
  let warningCount = 0;
  const points: SpcPoint[] = rawPoints.map((p, idx) => {
    const winStart = Math.max(0, idx - (safeMa - 1));
    const slice = vals.slice(winStart, idx + 1);
    const ma7 = slice.reduce((s, v) => s + v, 0) / slice.length;
    const zScore = stdDev > 1e-9 ? (p.value - mean) / stdDev : 0;
    const absZ = Math.abs(zScore);
    let status: "normal" | "warning" | "anomaly" = "normal";
    if (!p.isPartial) {
      if (absZ >= 3.0) {
        status = "anomaly";
        anomalyCount += 1;
      } else if (absZ >= 2.0) {
        status = "warning";
        warningCount += 1;
      }
    }
    return {
      index: idx,
      label: p.label,
      value: Number(p.value.toFixed(2)),
      ma7: Number(ma7.toFixed(2)),
      opsCount: p.opsCount,
      familiesEq: Number(p.familiesEq.toFixed(2)),
      zScore: Number(zScore.toFixed(2)),
      status,
      ...(p.isPartial ? { isPartial: true } : {}),
    };
  });

  return {
    points,
    mean: Number(mean.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    ucl2: Number(ucl2.toFixed(2)),
    lcl2: Number(lcl2.toFixed(2)),
    ucl3: Number(ucl3.toFixed(2)),
    lcl3: Number(lcl3.toFixed(2)),
    anomalyCount,
    warningCount,
  };
}

/** 95% доверительный интервал Вилсона для доли (устойчив на малых выборках). */
export function computeWilsonInterval(successes: number, total: number, z = 1.959964): WilsonInterval {
  if (total <= 0) {
    return { rate: 0, low: 0, high: 0, pct: 0, lowPct: 0, highPct: 0 };
  }
  const p = Math.min(1, Math.max(0, successes / total));
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  const low = Math.max(0, center - half);
  const high = Math.min(1, center + half);
  return {
    rate: Number(p.toFixed(4)),
    low: Number(low.toFixed(4)),
    high: Number(high.toFixed(4)),
    pct: Number((p * 100).toFixed(1)),
    lowPct: Number((low * 100).toFixed(1)),
    highPct: Number((high * 100).toFixed(1)),
  };
}

/** Двухвыборочный z-тест долей + 95% CI разности (Unpooled SE для CI, Pooled SE для p-value). */
export function computeTwoProportionTest(
  s1: number,
  n1: number,
  s2: number,
  n2: number,
): TwoProportionTestResult {
  if (n1 <= 0 || n2 <= 0) {
    return {
      diffPct: 0,
      relativeLiftPct: 0,
      zStat: 0,
      pValue: 1,
      ciLowPct: 0,
      ciHighPct: 0,
      significant95: false,
    };
  }
  const p1 = Math.min(1, Math.max(0, s1 / n1));
  const p2 = Math.min(1, Math.max(0, s2 / n2));
  const diff = p1 - p2;
  const pPool = (s1 + s2) / (n1 + n2);
  const sePool = Math.sqrt(Math.max(1e-12, pPool * (1 - pPool) * (1 / n1 + 1 / n2)));
  const zStat = diff / sePool;
  const pValue = Math.min(1, Math.max(0, 2 * (1 - normCdf(Math.abs(zStat)))));

  const seDiff = Math.sqrt(Math.max(1e-12, (p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2));
  const z95 = 1.959964;
  const ciLowPct = (diff - z95 * seDiff) * 100;
  const ciHighPct = (diff + z95 * seDiff) * 100;
  const relativeLiftPct = p2 > 1e-9 ? ((p1 - p2) / p2) * 100 : 0;

  return {
    diffPct: Number((diff * 100).toFixed(1)),
    relativeLiftPct: Number(relativeLiftPct.toFixed(1)),
    zStat: Number(zStat.toFixed(2)),
    pValue: Number(pValue.toFixed(6)),
    ciLowPct: Number(ciLowPct.toFixed(1)),
    ciHighPct: Number(ciHighPct.toFixed(1)),
    significant95: pValue < 0.05,
  };
}

/**
 * Калькулятор MDE / размера выборки и снижения дисперсии CUPED:
 * Var(Y_CUPED) = (1 - ρ²) · Var(Y), где ρ — корреляция предэкспериментальной ковариаты с метрикой.
 */
export function computeCupedMde(params: {
  baselineRate: number;
  mdeRelativePct: number;
  alpha: number;
  power: number;
  cupedRho: number;
}): CupedMdeResult {
  const p0 = Math.min(0.95, Math.max(0.01, params.baselineRate));
  const mdeRel = Math.min(100, Math.max(2, params.mdeRelativePct));
  const alpha = Math.min(0.2, Math.max(0.001, params.alpha));
  const power = Math.min(0.99, Math.max(0.5, params.power));
  const rho = Math.min(0.92, Math.max(0, params.cupedRho));

  const delta = p0 * (mdeRel / 100);
  const p1 = Math.min(0.99, p0 + delta);
  const zAlpha = normPpf(1 - alpha / 2);
  const zBeta = normPpf(power);
  const pooledVar = p0 * (1 - p0) + p1 * (1 - p1);
  const nRaw = Math.ceil(((zAlpha + zBeta) * (zAlpha + zBeta) * pooledVar) / Math.max(1e-9, delta * delta));
  const varFactor = Math.max(0.08, 1 - rho * rho);
  const nCuped = Math.max(20, Math.ceil(nRaw * varFactor));
  const varianceReductionPct = Number(((1 - varFactor) * 100).toFixed(1));
  const daysSavedPct = Number((((nRaw - nCuped) / Math.max(1, nRaw)) * 100).toFixed(1));

  return {
    mdeRelativePct: Number(mdeRel.toFixed(1)),
    mdeAbsolutePp: Number((delta * 100).toFixed(2)),
    nPerGroupRaw: nRaw,
    nPerGroupCuped: nCuped,
    varianceReductionPct,
    daysSavedPct,
  };
}

/** Детерминированный PRNG Mulberry32 для воспроизводимых демонстрационных выборок пилота. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller нормальная случайная величина N(0, 1) поверх детерминированного PRNG. */
export function nextGaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
