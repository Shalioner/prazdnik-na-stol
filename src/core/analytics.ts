import { CITY_COMMUNITIES, computeApartmentCompletion, CHAIN_LABELS } from "./catalogs";
import { computeDistributionStats, computeSpcSeries, computeTwoProportionTest, computeWilsonInterval, createSeededRng, nextGaussian } from "./analyticsStats";
import { REGIONS_DATASET, computeFundRegionalImpact } from "./pricing";
import { RUSSIAN_SETTLEMENTS } from "../data/settlements";
import { FOOD_SET_UNIT_RUB, sanitizeLedgerEntryForExport } from "./rounding";
import { escapeCsvCell, formatCsvNumber, stripPiiFromText } from "./sanitize";
import {
  formatBucketLabel,
  formatMskDateInput,
  formatMskDateRu,
  formatMskLedgerTimestamp,
  nextBucketStartMs,
  parseAnalyticsTimestampMs,
  pickBucketUnit,
  resolveAdminDateRange,
  startOfBucketMs,
} from "./timeWindow";
import type {
  AdminAbMetricTest,
  AdminAnalyticsSnapshot,
  AdminChainBreakdown,
  AdminChannelBreakdown,
  AdminCityBreakdown,
  AdminCohortComparison,
  AdminDateRange,
  AdminDistributionSummary,
  AdminDonationTier,
  AdminFunnelStep,
  AdminRetentionPoint,
  AdminRosstatComparison,
  AdminRosstatGroupSummary,
  CharityLedgerEntry,
  DonationChannelKey,
  QrAuditEvent,
  QrAuditEventType,
  ResolvedAdminDateRange,
  X5Chain,
  X5State,
  X5TelemetryState,
} from "./types";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const DONATION_CHANNEL_LABELS: Record<DonationChannelKey, string> = {
  rounding: "Округление чеков",
  shelf: "Полка добра",
  brand: "Челленджи СТМ и брендов",
  direct: "Прямой взнос / сертификат",
  auto_receipt: "Авточек карты (демо)",
};

export const GAME_LABELS: Record<string, string> = {
  basket: "Корзина доброты",
  match3: "Праздник на стол",
  certificate: "Стол по сертификату",
  memories: "Пары добра",
  flappy: "Полёт Пятёрика",
  shelf_inspector: "Ревизор полки",
  rescue_basket: "Спаси корзину семьи",
};

const VALID_CHAINS: X5Chain[] = ["5ka", "perekrestok", "chizhik"];
const VALID_CHANNELS: DonationChannelKey[] = [
  "rounding",
  "shelf",
  "brand",
  "direct",
  "auto_receipt",
];
const VALID_QR_EVENT_TYPES = new Set<QrAuditEventType>([
  "issued",
  "redeemed",
  "revoked",
  "blocked_410",
]);

export interface LiveRootState {
  x5: X5State;
  processedOpIds?: string[];
}

export interface LearnProgressLike {
  completedStepIds?: string[];
  completedModuleIds?: string[];
  shelfGamePlays?: number;
  shelfGameBestScore?: number;
}

function clampNonNegInt(n: unknown, max = 10_000_000): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(max, Math.round(num));
}

function clampNonNegRub(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Number(Math.min(100_000_000, num).toFixed(2));
}

function hashString32(str: string): string {
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c;
    h2 = Math.imul(h2, 2246822519);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function createInitialTelemetryState(nowMs = Date.now()): X5TelemetryState {
  return {
    tamagotchiVisits: 0,
    washCount: 0,
    cookCount: 0,
    wardrobePurchases: 0,
    decorPurchases: 0,
    deedsCompleted: 0,
    miniGamesPlayed: 0,
    miniGamesWon: 0,
    playsByGame: {},
    chizhikBoostGames: 0,
    cityVotesCast: 0,
    grantSpins: 0,
    basketsBuilt: 0,
    checklistToggles: 0,
    memosPrinted: 0,
    donationsByChannel: {
      rounding: { count: 0, rub: 0 },
      shelf: { count: 0, rub: 0 },
      brand: { count: 0, rub: 0 },
      direct: { count: 0, rub: 0 },
      auto_receipt: { count: 0, rub: 0 },
    },
    qrIssued: 0,
    qrRedeemed: 0,
    qrRevoked: 0,
    qrBlocked410: 0,
    lastQrEvents: [],
    lastUpdatedAt: new Date(nowMs).toISOString(),
  };
}

export function normalizeTelemetryState(
  raw: Partial<X5TelemetryState> | undefined,
  nowMs = Date.now(),
): X5TelemetryState {
  const base = createInitialTelemetryState(nowMs);
  if (!raw || typeof raw !== "object") return base;

  const playsByGame: Record<string, number> = {};
  if (raw.playsByGame && typeof raw.playsByGame === "object") {
    for (const [k, v] of Object.entries(raw.playsByGame)) {
      if (Object.prototype.hasOwnProperty.call(GAME_LABELS, k)) {
        playsByGame[k] = clampNonNegInt(v);
      }
    }
  }

  const donationsByChannel = { ...base.donationsByChannel };
  if (raw.donationsByChannel && typeof raw.donationsByChannel === "object") {
    for (const ch of VALID_CHANNELS) {
      const item = (raw.donationsByChannel as Record<string, { count?: number; rub?: number }>)[ch];
      if (item && typeof item === "object") {
        donationsByChannel[ch] = {
          count: clampNonNegInt(item.count),
          rub: clampNonNegRub(item.rub),
        };
      }
    }
  }

  const lastQrEvents: QrAuditEvent[] = Array.isArray(raw.lastQrEvents)
    ? raw.lastQrEvents
        .filter((ev) => ev && typeof ev === "object" && VALID_QR_EVENT_TYPES.has(ev.event))
        .map((ev) => ({
          jti: String(ev.jti || "").replace(/[^A-Z0-9-]/gi, "").slice(0, 24).toUpperCase(),
          event: ev.event,
          amountRub: clampNonNegInt(ev.amountRub, 500_000),
          regionId: String(ev.regionId || "mow").replace(/[^a-z0-9_-]/gi, "").slice(0, 12) || "mow",
          atIso: typeof ev.atIso === "string" ? ev.atIso.slice(0, 32) : new Date(nowMs).toISOString(),
        }))
        .filter((ev) => ev.jti.length > 0)
        .slice(0, 20)
    : [];

  return {
    tamagotchiVisits: clampNonNegInt(raw.tamagotchiVisits),
    washCount: clampNonNegInt(raw.washCount),
    cookCount: clampNonNegInt(raw.cookCount),
    wardrobePurchases: clampNonNegInt(raw.wardrobePurchases),
    decorPurchases: clampNonNegInt(raw.decorPurchases),
    deedsCompleted: clampNonNegInt(raw.deedsCompleted),
    miniGamesPlayed: clampNonNegInt(raw.miniGamesPlayed),
    miniGamesWon: clampNonNegInt(raw.miniGamesWon),
    playsByGame,
    chizhikBoostGames: clampNonNegInt(raw.chizhikBoostGames),
    cityVotesCast: clampNonNegInt(raw.cityVotesCast),
    grantSpins: clampNonNegInt(raw.grantSpins),
    basketsBuilt: clampNonNegInt(raw.basketsBuilt),
    checklistToggles: clampNonNegInt(raw.checklistToggles),
    memosPrinted: clampNonNegInt(raw.memosPrinted),
    donationsByChannel,
    qrIssued: clampNonNegInt(raw.qrIssued),
    qrRedeemed: clampNonNegInt(raw.qrRedeemed),
    qrRevoked: clampNonNegInt(raw.qrRevoked),
    qrBlocked410: clampNonNegInt(raw.qrBlocked410),
    lastQrEvents,
    lastUpdatedAt:
      typeof raw.lastUpdatedAt === "string" && raw.lastUpdatedAt
        ? raw.lastUpdatedAt.slice(0, 32)
        : base.lastUpdatedAt,
  };
}

export function inferChannelFromSource(source: string): DonationChannelKey {
  const s = String(source || "").toLowerCase();
  if (s.includes("авточек")) return "auto_receipt";
  if (
    s.includes("полка добра") ||
    s.includes("подвешен") ||
    s.includes("баллы x5") ||
    s.includes("конверсия") ||
    s.includes("★")
  ) {
    return "shelf";
  }
  if (
    s.includes("челлендж") ||
    s.includes("стм") ||
    s.includes("бренд") ||
    s.includes("бонус марки") ||
    s.includes("% от чека")
  ) {
    return "brand";
  }
  if (
    s.includes("сертификат") ||
    s.includes("прямой взнос") ||
    s.includes("прямой") ||
    s.includes("семье") ||
    s.includes("остаток сертификата") ||
    s.includes("корзина доброты") ||
    s.includes("пожилым") ||
    s.includes("будущее")
  ) {
    return "direct";
  }
  return "rounding";
}

function normalizeChain(raw: string): X5Chain {
  if (raw === "perekrestok" || raw === "chizhik") return raw;
  return "5ka";
}

function computeTableProgress(donationsRub: number): {
  unlockedDishesCount: number;
  progressPct: number;
} {
  const thresholds = [100, 500, 1000, 2000, 3000, 4500];
  const unlocked = thresholds.filter((t) => donationsRub >= t).length;
  return {
    unlockedDishesCount: unlocked,
    progressPct: Math.min(100, Math.round((donationsRub / 5000) * 100)),
  };
}

/**
 * 100% реальное сравнение всех 85 субъектов РФ (Росстат, октябрь 2026) без локального CSV override:
 * сравниваем 72 региона с магазинами X5 и 13 регионов без X5 по фактической стоимости
 * полной корзины (₽, −5%) — медиана, IQR (Q1–Q3), min–max и охват на 1 млн ₽.
 */
const ROSSTAT_COMP_CACHE = new Map<number, AdminRosstatComparison>();

export function buildRosstatRegionalComparison(fundBudgetRub = 1_000_000): AdminRosstatComparison {
  const safeBudgetKey = Math.max(50_000, Math.round(Number.isFinite(fundBudgetRub) ? fundBudgetRub : 1_000_000));
  const cached = ROSSTAT_COMP_CACHE.get(safeBudgetKey);
  if (cached) return cached;

  const impact = computeFundRegionalImpact(safeBudgetKey);
  const x5Costs = impact.allRegions.filter((r) => r.hasX5).map((r) => r.fullTableCostRub);
  const noX5Costs = impact.allRegions.filter((r) => !r.hasX5).map((r) => r.fullTableCostRub);

  const buildGroup = (
    group: "x5_present" | "no_x5",
    label: string,
    color: string,
    costs: number[],
  ): AdminRosstatGroupSummary => {
    const st = computeDistributionStats(costs);
    return {
      group,
      label,
      color,
      n: st.n,
      min: st.min,
      q1: st.q1,
      median: st.median,
      q3: st.q3,
      max: st.max,
      iqr: st.iqr,
      mean: st.mean,
      familiesAtMedian: st.median > 0 ? Math.floor(impact.fundBudgetRub / st.median) : 0,
    };
  };

  const result: AdminRosstatComparison = Object.freeze({
    fundBudgetRub: impact.fundBudgetRub,
    dataPeriod: impact.dataPeriod,
    groups: Object.freeze([
      Object.freeze(buildGroup("x5_present", `Регионы с сетями X5 (${x5Costs.length})`, "#2d8625", x5Costs)),
      Object.freeze(buildGroup("no_x5", `Регионы без X5 (${noX5Costs.length})`, "#c2410c", noX5Costs)),
    ]) as unknown as [AdminRosstatGroupSummary, AdminRosstatGroupSummary],
    regions: Object.freeze(
      impact.allRegions.map((r) =>
        Object.freeze({
          regionId: r.regionId,
          regionName: r.regionName,
          district: r.district,
          hasX5: r.hasX5,
          fullTableCostRub: r.fullTableCostRub,
          familiesCoveredByRealCost: r.familiesCoveredByRealCost,
          priceIndex: r.priceIndex,
        }),
      ),
    ) as unknown as AdminRosstatComparison["regions"],
  });
  if (ROSSTAT_COMP_CACHE.size >= 8) {
    const oldest = ROSSTAT_COMP_CACHE.keys().next().value;
    if (oldest !== undefined) ROSSTAT_COMP_CACHE.delete(oldest);
  }
  ROSSTAT_COMP_CACHE.set(safeBudgetKey, result);
  return result;
}

/**
 * Разбивает взносы по 4 понятным ступеням со строгими полуоткрытыми границами:
 * (0, 100], (100, 500], (500, 1500], (1500, +∞).
 */
export function buildDonationTiersFromAmounts(rawAmounts: number[]): AdminDonationTier[] {
  const specs = [
    {
      id: "micro",
      label: "до 100 ₽",
      sublabel: "Округления чеков",
      color: "#3fa535",
      match: (v: number) => v > 0 && v <= 100,
    },
    {
      id: "shelf",
      label: "101–500 ₽",
      sublabel: "Полка добра и СТМ",
      color: "#246e1d",
      match: (v: number) => v > 100 && v <= 500,
    },
    {
      id: "mid",
      label: "501–1 500 ₽",
      sublabel: "Регулярные взносы",
      color: "#0f766e",
      match: (v: number) => v > 500 && v <= 1500,
    },
    {
      id: "cert",
      label: "от 1 501 ₽",
      sublabel: "Сертификаты семьям",
      color: "#d97706",
      match: (v: number) => v > 1500,
    },
  ];

  const vals = rawAmounts.filter((v) => Number.isFinite(v) && v > 0);
  const totalOps = vals.length;
  const totalRub = vals.reduce((s, v) => s + v, 0);

  return specs.map((sp) => {
    const bucket = vals.filter(sp.match);
    const opsCount = bucket.length;
    const amountRub = Number(bucket.reduce((s, v) => s + v, 0).toFixed(2));
    return {
      id: sp.id,
      label: sp.label,
      sublabel: sp.sublabel,
      opsCount,
      opsSharePct: totalOps > 0 ? Number(((opsCount / totalOps) * 100).toFixed(1)) : 0,
      amountRub,
      rubSharePct: totalRub > 0 ? Number(((amountRub / totalRub) * 100).toFixed(1)) : 0,
      color: sp.color,
    };
  });
}

function buildChainAndChannelBreakdowns(
  entries: CharityLedgerEntry[],
  medianTableCostRub: number,
): {
  chains: AdminChainBreakdown[];
  channels: AdminChannelBreakdown[];
  topCities: AdminCityBreakdown[];
} {
  const chainMap = new Map<X5Chain, { amountRub: number; opsCount: number }>();
  for (const ch of VALID_CHAINS) chainMap.set(ch, { amountRub: 0, opsCount: 0 });

  const channelMap = new Map<DonationChannelKey, { amountRub: number; opsCount: number }>();
  for (const ch of VALID_CHANNELS) channelMap.set(ch, { amountRub: 0, opsCount: 0 });

  const cityMap = new Map<string, { amountRub: number; opsCount: number }>();

  let totalRub = 0;
  for (const entry of entries) {
    const rub = clampNonNegRub(entry.amountRub);
    if (rub <= 0) continue;
    totalRub += rub;

    const chain = normalizeChain(entry.chain);
    const cAcc = chainMap.get(chain)!;
    cAcc.amountRub = Number((cAcc.amountRub + rub).toFixed(2));
    cAcc.opsCount += 1;

    const channel = inferChannelFromSource(entry.source);
    const chAcc = channelMap.get(channel)!;
    chAcc.amountRub = Number((chAcc.amountRub + rub).toFixed(2));
    chAcc.opsCount += 1;

    const city = stripPiiFromText(entry.cityName || "РФ").trim() || "РФ";
    const cityAcc = cityMap.get(city) || { amountRub: 0, opsCount: 0 };
    cityAcc.amountRub = Number((cityAcc.amountRub + rub).toFixed(2));
    cityAcc.opsCount += 1;
    cityMap.set(city, cityAcc);
  }

  const safeDivRub = Math.max(totalRub, 1);
  const chains: AdminChainBreakdown[] = VALID_CHAINS.map((ch) => {
    const item = chainMap.get(ch)!;
    return {
      chain: ch,
      label: CHAIN_LABELS[ch].name,
      amountRub: item.amountRub,
      opsCount: item.opsCount,
      sharePct: totalRub > 0 ? Math.round((item.amountRub / safeDivRub) * 100) : 0,
    };
  });

  const channels: AdminChannelBreakdown[] = VALID_CHANNELS.map((ch) => {
    const item = channelMap.get(ch)!;
    return {
      channel: ch,
      label: DONATION_CHANNEL_LABELS[ch],
      amountRub: item.amountRub,
      opsCount: item.opsCount,
      sharePct: totalRub > 0 ? Math.round((item.amountRub / safeDivRub) * 100) : 0,
    };
  }).sort((a, b) => b.amountRub - a.amountRub);

  const safeMedian = Math.max(500, medianTableCostRub || 4859);
  const topCities: AdminCityBreakdown[] = Array.from(cityMap.entries())
    .map(([cityName, acc]) => ({
      cityName,
      amountRub: acc.amountRub,
      opsCount: acc.opsCount,
      familiesEq: Number((acc.amountRub / safeMedian).toFixed(1)),
    }))
    .sort((a, b) => b.amountRub - a.amountRub)
    .slice(0, 8);

  return { chains, channels, topCities };
}

function buildBucketedSpcSeries(
  entries: CharityLedgerEntry[],
  resolvedRange: ResolvedAdminDateRange,
  medianTableCostRub: number,
  zeroFill: boolean,
) {
  const safeMedian = Math.max(500, medianTableCostRub || 4859);
  const unit = resolvedRange.bucketUnit;
  const multiDayHours = unit === "hour" && resolvedRange.toMs - resolvedRange.fromMs > 25 * HOUR_MS;

  // На скользящих пресетах (1 ч .. 1 год) делим окно на равные интервалы от fromMs до toMs,
  // чтобы краевые недели/месяцы не падали в 0 ₽ и не рождали ложные красные аномалии.
  if (zeroFill && resolvedRange.anchorSource === "now") {
    const spanMs = Math.max(1, resolvedRange.toMs - resolvedRange.fromMs);
    let binCount = 30;
    if (unit === "5m") binCount = Math.max(1, Math.min(60, Math.round(spanMs / 300_000)));
    else if (unit === "hour") binCount = Math.max(1, Math.min(96, Math.round(spanMs / HOUR_MS)));
    else if (unit === "day") binCount = Math.max(1, Math.min(60, Math.round(spanMs / DAY_MS)));
    else if (unit === "week") binCount = Math.max(7, Math.min(40, Math.round(spanMs / (7 * DAY_MS))));
    else binCount = Math.max(7, Math.min(24, Math.round(spanMs / (30.4375 * DAY_MS))));

    const stepMs = spanMs / binCount;
    const bins = Array.from({ length: binCount }, (_, i) => {
      const labelMs =
        unit === "month"
          ? resolvedRange.fromMs + (i + 1) * stepMs - 1
          : resolvedRange.fromMs + (i + 0.5) * stepMs;
      return {
        label: formatBucketLabel(labelMs, unit, multiDayHours),
        value: 0,
        opsCount: 0,
      };
    });

    for (const e of entries) {
      const ts = parseAnalyticsTimestampMs(e.date);
      if (ts === null) continue;
      const idx = Math.min(
        binCount - 1,
        Math.max(0, Math.floor(((ts - resolvedRange.fromMs) / spanMs) * binCount)),
      );
      bins[idx].value = Number((bins[idx].value + clampNonNegRub(e.amountRub)).toFixed(2));
      bins[idx].opsCount += 1;
    }

    const pts = bins.map((acc) => ({
      label: acc.label,
      value: acc.value,
      opsCount: acc.opsCount,
      familiesEq: acc.value / safeMedian,
    }));
    return computeSpcSeries(pts, resolvedRange.maWindow);
  }

  const bucketMap = new Map<number, { value: number; opsCount: number }>();
  if (zeroFill) {
    let cur = startOfBucketMs(resolvedRange.fromMs, unit);
    const endStart = startOfBucketMs(resolvedRange.toMs, unit);
    let guard = 0;
    while (cur <= endStart && guard < 120) {
      bucketMap.set(cur, { value: 0, opsCount: 0 });
      cur = nextBucketStartMs(cur, unit);
      guard += 1;
    }
  }

  for (const e of entries) {
    const ts = parseAnalyticsTimestampMs(e.date);
    if (ts === null) continue;
    const bStart = startOfBucketMs(ts, unit);
    const cur = bucketMap.get(bStart) || { value: 0, opsCount: 0 };
    cur.value = Number((cur.value + clampNonNegRub(e.amountRub)).toFixed(2));
    cur.opsCount += 1;
    bucketMap.set(bStart, cur);
  }

  const pts = Array.from(bucketMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([bMs, acc]) => {
      const bEnd = nextBucketStartMs(bMs, unit);
      const bDur = Math.max(1, bEnd - bMs);
      const overlap = Math.max(0, Math.min(bEnd, resolvedRange.toMs) - Math.max(bMs, resolvedRange.fromMs));
      const isPartial = zeroFill && overlap / bDur < 0.75;
      return {
        label: formatBucketLabel(bMs, unit, multiDayHours),
        value: acc.value,
        opsCount: acc.opsCount,
        familiesEq: acc.value / safeMedian,
        ...(isPartial ? { isPartial: true } : {}),
      };
    });

  return computeSpcSeries(pts, resolvedRange.maWindow);
}

function filterEntriesByWindow(
  entries: CharityLedgerEntry[],
  resolvedRange: ResolvedAdminDateRange | null,
): CharityLedgerEntry[] {
  if (!resolvedRange) return entries;
  return entries.filter((e) => {
    const ts = parseAnalyticsTimestampMs(e.date);
    if (ts === null) return true;
    // +60s допуск сверху учитывает округление до минут в formatMskDateTime
    return ts >= resolvedRange.fromMs && ts <= resolvedRange.toMs + 60_000;
  });
}

export function buildLiveAdminAnalytics(
  rootState: LiveRootState,
  learnProgress: LearnProgressLike | null | undefined,
  medianTableCostRub: number,
  nowMs = Date.now(),
  range?: AdminDateRange,
): AdminAnalyticsSnapshot {
  const x5 = rootState.x5;
  const tel = normalizeTelemetryState(x5.telemetry, nowMs);
  const safeMedian = Math.max(500, Math.round(medianTableCostRub || 4859));
  const resolvedRange = range
    ? resolveAdminDateRange(range, nowMs, range.preset === "custom" ? "custom" : "now")
    : resolveAdminDateRange({ preset: "1m" }, nowMs, "now");

  const allLedger = Array.isArray(x5.charityLedger) ? x5.charityLedger : [];
  const realLedgerAll = allLedger.filter((e) => !e.demo);
  const demoLedger = allLedger.filter((e) => e.demo);
  const filteredRealLedger = range
    ? filterEntriesByWindow(realLedgerAll, resolvedRange)
    : realLedgerAll;

  const userDonatedRub = Number(
    filteredRealLedger.reduce((sum, e) => sum + clampNonNegRub(e.amountRub), 0).toFixed(2),
  );
  const demoSeedRub = Number(
    demoLedger.reduce((sum, e) => sum + clampNonNegRub(e.amountRub), 0).toFixed(2),
  );
  const totalDonatedRub = Number(Math.max(userDonatedRub, clampNonNegRub(x5.donationsRub)).toFixed(2));
  const userOperationsCount = filteredRealLedger.length;
  const donationAmounts = filteredRealLedger
    .map((e) => clampNonNegRub(e.amountRub))
    .filter((v) => v > 0);
  const donationDistribution: AdminDistributionSummary = computeDistributionStats(donationAmounts);
  const donationTiers = buildDonationTiersFromAmounts(donationAmounts);
  const avgDonationRub = Math.round(donationDistribution.mean);
  const medianDonationRub = Math.round(donationDistribution.median);

  const familiesClosedReal = Number((userDonatedRub / safeMedian).toFixed(2));
  const familiesClosedTotal = Number((totalDonatedRub / safeMedian).toFixed(2));
  const foodSetsEq = Math.floor(userDonatedRub / FOOD_SET_UNIT_RUB);

  const studioComp = computeApartmentCompletion(x5.apartments?.studio);
  const holidayTable = computeTableProgress(totalDonatedRub);

  const cookedTotal = (x5.cookedMasterpieces || []).reduce((s, m) => s + (m.times || 0), 0);
  const cookCount = Math.max(tel.cookCount, cookedTotal);
  const deedsCompleted = Math.max(tel.deedsCompleted, (x5.events?.completedIds || []).length);
  // Строго по реальным вызовам /x5/visit, без стартового visitedSections: ["room"]
  const visits = tel.tamagotchiVisits;
  const tamagotchiTotalTouches =
    visits + tel.washCount + cookCount + tel.wardrobePurchases + tel.decorPurchases + deedsCompleted;

  const learnStepsCompleted = learnProgress?.completedStepIds?.length || 0;
  const learnModulesCompleted = learnProgress?.completedModuleIds?.length || 0;
  const shelfInspectorPlays = learnProgress?.shelfGamePlays || 0;
  const shelfInspectorBestScore = learnProgress?.shelfGameBestScore || 0;

  const playsByGame: Record<string, number> = {
    ...tel.playsByGame,
    shelf_inspector: Math.max(tel.playsByGame.shelf_inspector || 0, shelfInspectorPlays),
  };
  const miniGamesPlayed = Math.max(
    tel.miniGamesPlayed,
    Object.entries(playsByGame)
      .filter(([k]) => k !== "shelf_inspector")
      .reduce((s, [, n]) => s + n, 0),
  );

  // Каналы строго из отфильтрованного реестра — 100% совпадение с таблицей и кросс-фильтром
  const { chains, channels, topCities } = buildChainAndChannelBreakdowns(
    filteredRealLedger,
    safeMedian,
  );

  const stageConstructor =
    tel.basketsBuilt > 0 || tel.checklistToggles > 0 || tel.memosPrinted > 0 ? 1 : 0;
  const stageEngagement =
    tamagotchiTotalTouches > 0 || miniGamesPlayed > 0 || learnStepsCompleted > 0 ? 1 : 0;
  const stageDonation = userOperationsCount > 0 ? 1 : 0;
  const stageAntifraud = tel.qrIssued > 0 || tel.qrRedeemed > 0 || tel.memosPrinted > 0 ? 1 : 0;

  const funnel: AdminFunnelStep[] = [
    {
      id: "session_active",
      label: "1. Сессия открыта (0-PII)",
      count: 1,
      pctOfTop: 100,
      sublabel: "Активный браузер в локальном контуре",
    },
    {
      id: "stage_constructor",
      label: "2. Расчёт корзины / чек-лист (Росстат)",
      count: stageConstructor,
      pctOfTop: stageConstructor * 100,
      sublabel: `Корзин: ${tel.basketsBuilt} · Чек-лист: ${tel.checklistToggles} · Памяток: ${tel.memosPrinted}`,
    },
    {
      id: "stage_engagement",
      label: "3. Вовлечение: тамагочи / игры / Школа",
      count: stageEngagement,
      pctOfTop: stageEngagement * 100,
      sublabel: `Тамагочи: ${tamagotchiTotalTouches} · Игры: ${miniGamesPlayed} · Уроки: ${learnStepsCompleted}`,
    },
    {
      id: "stage_donation",
      label: "4. Пожертвование семьям (X5D-*)",
      count: stageDonation,
      pctOfTop: stageDonation * 100,
      sublabel: `${userOperationsCount} опер. на ${userDonatedRub.toLocaleString("ru-RU")} ₽ (медиана ${medianDonationRub} ₽)`,
    },
    {
      id: "stage_antifraud",
      label: "5. Проверка QR-антифрода / памятка",
      count: stageAntifraud,
      pctOfTop: stageAntifraud * 100,
      sublabel: `QR выпущено: ${tel.qrIssued} · погашено: ${tel.qrRedeemed} · блок 410: ${tel.qrBlocked410}`,
    },
  ];

  // В live-режиме НЕ заполняем нулями пустые дни, чтобы не плодить ложные спарклайны при < 3 точках
  const spcSeries = buildBucketedSpcSeries(filteredRealLedger, resolvedRange, safeMedian, false);

  return {
    mode: "live",
    isSimulation: false,
    sourceLabel: "Живая телеметрия текущей сессии (LocalStorage · 1 браузер)",
    disclaimer:
      "Показаны только фактические действия текущего браузера без сетевой отправки. Стартовые демо-сиды изолированы от KPI и разбивок.",
    generatedAtIso: new Date(nowMs).toISOString(),
    dateRange: resolvedRange,
    spcMaWindow: resolvedRange.maWindow,
    medianTableCostRub: safeMedian,
    participantsCount: 1,
    tamagotchiActiveCount: tamagotchiTotalTouches > 0 ? 1 : 0,
    donorsCount: userOperationsCount > 0 ? 1 : 0,
    userDonatedRub,
    totalDonatedRub,
    demoSeedRub,
    userOperationsCount,
    avgDonationRub,
    medianDonationRub,
    familiesClosedReal,
    familiesClosedTotal,
    foodSetsEq,
    tamagotchi: {
      visits,
      washCount: tel.washCount,
      cookCount,
      wardrobePurchases: tel.wardrobePurchases,
      decorPurchases: tel.decorPurchases,
      wardrobeOwned: (x5.wardrobe?.owned || []).length,
      studioCompletionPct: studioComp.pct,
      deedsCompleted,
      totalTouches: tamagotchiTotalTouches,
      holidayTableDishesUnlocked: holidayTable.unlockedDishesCount,
      holidayTableProgressPct: holidayTable.progressPct,
    },
    gamesAndLearn: {
      miniGamesPlayed,
      miniGamesWon: tel.miniGamesWon,
      playsByGame,
      chizhikBoostGames: tel.chizhikBoostGames,
      cityVotesCast: Math.max(tel.cityVotesCast, (x5.userVotedProjects || []).length),
      grantSpins: tel.grantSpins,
      learnStepsCompleted,
      learnModulesCompleted,
      shelfInspectorPlays,
      shelfInspectorBestScore,
      basketsBuilt: tel.basketsBuilt,
      checklistToggles: tel.checklistToggles,
      memosPrinted: tel.memosPrinted,
    },
    antifraud: {
      qrIssued: tel.qrIssued,
      qrRedeemed: tel.qrRedeemed,
      qrRevoked: tel.qrRevoked,
      qrBlocked410: tel.qrBlocked410,
      idempotentOpsProcessed: (rootState.processedOpIds || []).length,
      piiViolationsCount: 0,
      maxDonationLimitRub: 100_000,
      recentQrEvents: [...tel.lastQrEvents],
    },
    chains,
    channels,
    topCities,
    donationTiers,
    funnelUnitLabel: "стадий сессии (0/1)",
    funnel,
    spcSeries,
    donationDistribution,
    rosstatComparison: buildRosstatRegionalComparison(1_000_000),
    retentionCurve: null,
    abTests: null,
    cohortComparison: null,
    ledgerEntries: [...filteredRealLedger, ...demoLedger],
  };
}

// --- Единый источник истины на 365 дней для модели пилота ---
const PILOT_CITIES: { name: string; weight: number }[] = [
  { name: "Москва", weight: 24 },
  { name: "Казань", weight: 18 },
  { name: "Краснодар", weight: 14 },
  { name: "Якутск", weight: 12 },
  { name: "Санкт-Петербург", weight: 11 },
  { name: "Пермь", weight: 9 },
  { name: "Екатеринбург", weight: 7 },
  { name: "Мышкин", weight: 5 },
];

const SIM_CHAINS: readonly X5Chain[] = ["5ka", "perekrestok", "chizhik"];
const SIM_CHANNELS: readonly DonationChannelKey[] = ["rounding", "shelf", "brand", "auto_receipt", "direct"];

interface PilotSimColumns {
  count: number;
  relTsMs: Float64Array;
  amountRub: Uint16Array;
  chainIdx: Uint8Array;
  channelIdx: Uint8Array;
  cityIdx: Uint8Array;
  donorSeq: Uint16Array;
  maxDonorSeq: number;
}

let cachedPilotSimColumns: PilotSimColumns | null = null;

function pickWeightedIndex(rng: () => number, weights: readonly number[], totalWeight: number): number {
  let r = rng() * totalWeight;
  for (let i = 0; i < weights.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

function formatSimSource(channelIdx: number, chainIdx: number): string {
  const safeChainIdx = chainIdx >= 0 && chainIdx < SIM_CHAINS.length ? chainIdx : 0;
  const chainTitle = CHAIN_LABELS[SIM_CHAINS[safeChainIdx]].name;
  switch (channelIdx) {
    case 0:
      return `Округление чека · ${chainTitle} (пилот)`;
    case 1:
      return `Полка добра · ${chainTitle} (пилот)`;
    case 2:
      return `Челленджи СТМ · ${chainTitle} (пилот)`;
    case 3:
      return `Авточек карты (демо) · ${chainTitle} (пилот)`;
    default:
      return `Прямой взнос / сертификат · ${chainTitle} (пилот)`;
  }
}

/**
 * Генерирует 365-дневный детерминированный поток пилота один раз в компактных TypedArray
 * (относительные смещения relTsMs от anchorMinuteMs — сдвиг на anchorMinuteMs даёт
 * побитово те же метки времени без пересоздания 35k JS-объектов и сортировки).
 */
function getOrGenerate365DayPilotColumns(): PilotSimColumns {
  if (cachedPilotSimColumns) return cachedPilotSimColumns;

  const rng = createSeededRng(20261206);
  const promoSpikes = new Map<number, number>([
    [14, 2.95], // Промо «Добрые выходные» внутри окна 1 мес (+3σ аномалия)
    [4, 1.58],  // Воскресный всплеск внутри 7 дн / 1 мес (+2σ сигнал)
    [45, 2.75],
    [72, 2.85],
    [118, 2.75],
    [165, 2.8],
    [220, 2.75],
    [290, 2.85],
    [340, 2.75],
  ]);

  const chainWeights = [55, 26, 19] as const;
  const channelWeights = [60, 17, 11, 6, 6] as const;
  const cityWeights = PILOT_CITIES.map((c) => c.weight);
  const cityTotalWeight = cityWeights.reduce((s, w) => s + w, 0);

  // Предаллоцируем буферы с запасом (~35 212 записей за 365 дней)
  let cap = 40_000;
  let relTsMs = new Float64Array(cap);
  let amountRub = new Uint16Array(cap);
  let chainIdx = new Uint8Array(cap);
  let channelIdx = new Uint8Array(cap);
  let cityIdx = new Uint8Array(cap);
  let donorSeq = new Uint16Array(cap);
  let count = 0;
  let maxDonorSeq = 0;

  const ensureCapacity = (needed: number) => {
    if (needed <= cap) return;
    cap = Math.max(needed, cap * 2);
    const growF64 = (src: Float64Array) => { const d = new Float64Array(cap); d.set(src); return d; };
    const growU16 = (src: Uint16Array) => { const d = new Uint16Array(cap); d.set(src); return d; };
    const growU8 = (src: Uint8Array) => { const d = new Uint8Array(cap); d.set(src); return d; };
    relTsMs = growF64(relTsMs);
    amountRub = growU16(amountRub);
    chainIdx = growU8(chainIdx);
    channelIdx = growU8(channelIdx);
    cityIdx = growU8(cityIdx);
    donorSeq = growU16(donorSeq);
  };

  for (let daysAgo = 364; daysAgo >= 0; daysAgo -= 1) {
    const relWindowStart = (-daysAgo - 1) * DAY_MS;
    const seasonalWave = 1 + 0.08 * Math.sin((daysAgo / 30) * Math.PI * 2);
    const weekendBoost = daysAgo % 7 === 5 || daysAgo % 7 === 6 ? 1.12 : 0.96;
    const promoMult = promoSpikes.get(daysAgo) ?? 1.0;
    const dailyOps = Math.max(
      40,
      Math.round(92 * seasonalWave * weekendBoost * promoMult + nextGaussian(rng) * 4),
    );
    ensureCapacity(count + dailyOps);

    const donorPoolSize = Math.round(450 + promoMult * 40);
    const cohortOffset = Math.floor(daysAgo / 30) * 320;
    for (let k = 0; k < dailyOps; k += 1) {
      // (k + rng()*0.92) / dailyOps строго возрастает по k → поток уже отсортирован по relTsMs
      const frac = (k + rng() * 0.92) / dailyOps;
      const relTs = Math.round(relWindowStart + frac * DAY_MS);
      const ci = pickWeightedIndex(rng, chainWeights, 100);
      const chi = pickWeightedIndex(rng, channelWeights, 100);
      const cti = pickWeightedIndex(rng, cityWeights, cityTotalWeight);

      let rub: number;
      if (chi === 0) {
        rub = Math.min(100, Math.max(5, Math.round(52 + nextGaussian(rng) * 24)));
      } else if (chi === 1) {
        rub =
          rng() < 0.8
            ? Math.min(500, Math.max(110, Math.round(290 + nextGaussian(rng) * 90)))
            : Math.min(1_200, Math.max(520, Math.round(760 + nextGaussian(rng) * 140)));
      } else if (chi === 2) {
        rub = Math.min(480, Math.max(110, Math.round(280 + nextGaussian(rng) * 85)));
      } else if (chi === 3) {
        rub =
          rng() < 0.35
            ? Math.min(100, Math.max(25, Math.round(68 + nextGaussian(rng) * 18)))
            : Math.min(460, Math.max(105, Math.round(260 + nextGaussian(rng) * 80)));
      } else {
        rub =
          rng() < 0.52
            ? Math.min(1_500, Math.max(550, Math.round(1_020 + nextGaussian(rng) * 240)))
            : Math.min(5_000, Math.max(2_000, Math.round(3_600 + nextGaussian(rng) * 850)));
      }

      if (daysAgo === 14 && chi === 4) {
        rub = Math.min(5_000, Math.round(rub * 1.15));
      }

      const dSeq = cohortOffset + Math.floor(Math.pow(rng(), 1.35) * donorPoolSize);
      if (dSeq > maxDonorSeq) maxDonorSeq = dSeq;

      relTsMs[count] = relTs;
      amountRub[count] = rub;
      chainIdx[count] = ci;
      channelIdx[count] = chi;
      cityIdx[count] = cti;
      donorSeq[count] = dSeq;
      count += 1;
    }
  }

  cachedPilotSimColumns = {
    count,
    relTsMs: relTsMs.subarray(0, count),
    amountRub: amountRub.subarray(0, count),
    chainIdx: chainIdx.subarray(0, count),
    channelIdx: channelIdx.subarray(0, count),
    cityIdx: cityIdx.subarray(0, count),
    donorSeq: donorSeq.subarray(0, count),
    maxDonorSeq,
  };
  return cachedPilotSimColumns;
}

function lowerBoundRelTs(arr: Float64Array, len: number, target: number): number {
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundRelTs(arr: Float64Array, len: number, target: number): number {
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function computeDistAndTiersFromHistogram(
  hist: Int32Array,
  n: number,
  totalRub: number,
  minVal: number,
  maxVal: number,
): { distribution: AdminDistributionSummary; tiers: AdminDonationTier[] } {
  if (n === 0) {
    return {
      distribution: {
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
      },
      tiers: buildDonationTiersFromAmounts([]),
    };
  }

  const quantileAt = (p: number): number => {
    const pos = (n - 1) * p;
    const loRank = Math.floor(pos);
    const hiRank = Math.ceil(pos);
    let cum = 0;
    let loVal = minVal;
    let hiVal = maxVal;
    let foundLo = false;
    for (let v = minVal; v <= maxVal; v += 1) {
      const c = hist[v];
      if (c === 0) continue;
      const nextCum = cum + c;
      if (!foundLo && loRank < nextCum) {
        loVal = v;
        foundLo = true;
      }
      if (hiRank < nextCum) {
        hiVal = v;
        break;
      }
      cum = nextCum;
    }
    return loVal + (hiVal - loVal) * (pos - loRank);
  };

  const q1 = quantileAt(0.25);
  const median = quantileAt(0.5);
  const q3 = quantileAt(0.75);
  const p90 = quantileAt(0.9);
  const p95 = quantileAt(0.95);
  const iqr = Math.max(0, q3 - q1);
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;

  const mean = totalRub / n;
  let sumSq = 0;
  let whiskerLow = -1;
  let whiskerHigh = -1;
  const outliers: number[] = [];

  // Ступени чеков (точно совпадают с DONATION_TIER_DEFS: <=100, <=500, <=1500, >1500)
  let t0Ops = 0, t0Rub = 0;
  let t1Ops = 0, t1Rub = 0;
  let t2Ops = 0, t2Rub = 0;
  let t3Ops = 0, t3Rub = 0;

  for (let v = minVal; v <= maxVal; v += 1) {
    const c = hist[v];
    if (c === 0) continue;
    const diff = v - mean;
    sumSq += c * diff * diff;
    if (v >= lowFence && v <= highFence) {
      if (whiskerLow === -1) whiskerLow = v;
      whiskerHigh = v;
    } else {
      for (let k = 0; k < c; k += 1) outliers.push(v);
    }
    if (v <= 100) {
      t0Ops += c;
      t0Rub += c * v;
    } else if (v <= 500) {
      t1Ops += c;
      t1Rub += c * v;
    } else if (v <= 1500) {
      t2Ops += c;
      t2Rub += c * v;
    } else {
      t3Ops += c;
      t3Rub += c * v;
    }
  }
  if (whiskerLow === -1) whiskerLow = minVal;
  if (whiskerHigh === -1) whiskerHigh = maxVal;

  const denom = n > 1 ? n - 1 : 1;
  const variance = sumSq / denom;
  const stdDev = Math.sqrt(Math.max(0, variance));
  const cvPct = Math.abs(mean) > 1e-9 ? (stdDev / Math.abs(mean)) * 100 : 0;
  let sumCube = 0;
  if (stdDev > 1e-9 && n >= 3) {
    const invStd = 1 / stdDev;
    for (let v = minVal; v <= maxVal; v += 1) {
      const c = hist[v];
      if (c === 0) continue;
      const z = (v - mean) * invStd;
      sumCube += c * z * z * z;
    }
  }
  const skewness = stdDev > 1e-9 && n >= 3 ? sumCube / n : 0;

  const tierSpecs: Array<{
    id: string;
    label: string;
    sublabel: string;
    color: string;
    opsCount: number;
    amount: number;
  }> = [
    { id: "micro", label: "до 100 ₽", sublabel: "Округления чеков", color: "#3fa535", opsCount: t0Ops, amount: t0Rub },
    { id: "shelf", label: "101–500 ₽", sublabel: "Полка добра и СТМ", color: "#246e1d", opsCount: t1Ops, amount: t1Rub },
    { id: "mid", label: "501–1 500 ₽", sublabel: "Регулярные взносы", color: "#0f766e", opsCount: t2Ops, amount: t2Rub },
    { id: "cert", label: "от 1 501 ₽", sublabel: "Сертификаты семьям", color: "#d97706", opsCount: t3Ops, amount: t3Rub },
  ];
  const tiers: AdminDonationTier[] = tierSpecs.map((sp) => ({
    id: sp.id,
    label: sp.label,
    sublabel: sp.sublabel,
    opsCount: sp.opsCount,
    opsSharePct: n > 0 ? Number(((sp.opsCount / n) * 100).toFixed(1)) : 0,
    amountRub: Number(sp.amount.toFixed(2)),
    rubSharePct: totalRub > 0 ? Number(((sp.amount / totalRub) * 100).toFixed(1)) : 0,
    color: sp.color,
  }));

  return {
    distribution: {
      n,
      min: Number(minVal.toFixed(2)),
      q1: Number(q1.toFixed(2)),
      median: Number(median.toFixed(2)),
      q3: Number(q3.toFixed(2)),
      iqr: Number(iqr.toFixed(2)),
      whiskerLow: Number(whiskerLow.toFixed(2)),
      whiskerHigh: Number(whiskerHigh.toFixed(2)),
      p90: Number(p90.toFixed(2)),
      p95: Number(p95.toFixed(2)),
      max: Number(maxVal.toFixed(2)),
      mean: Number(mean.toFixed(2)),
      variance: Number(variance.toFixed(2)),
      stdDev: Number(stdDev.toFixed(2)),
      cvPct: Number(cvPct.toFixed(1)),
      skewness: Number(skewness.toFixed(2)),
      outliers,
    },
    tiers,
  };
}

/**
 * Единая детерминированная модель пилота с поддержкой всех 9 пресетов (1 ч .. 1 год)
 * и произвольного интервала дат (с .. по). На любом срезе KPI, 3 сети, 5 каналов, 4 ступени,
 * города, воронка и график I-MR SPC сходятся до 1 ₽ и 1 операции.
 */
function buildAllowedCityWhitelist(): Map<string, string> {
  const map = new Map<string, string>();
  const add = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
    const noParen = clean.replace(/\s*\([^)]*\)\s*/g, "").trim();
    if (noParen) {
      const noParenKey = noParen.toLowerCase();
      if (!map.has(noParenKey)) map.set(noParenKey, noParen);
      const bare = noParenKey.replace(/^(?:г\.|с\.|п\.|пгт\.|ст\.|д\.)\s*/i, "").trim();
      if (bare && !map.has(bare)) map.set(bare, noParen);
    }
  };
  for (const r of REGIONS_DATASET.regions) add(r.name);
  for (const s of RUSSIAN_SETTLEMENTS) {
    add(s.name);
    add(s.regionName);
  }
  for (const c of CITY_COMMUNITIES) add(c.name);
  for (const c of PILOT_CITIES) add(c.name);
  add("РФ");
  add("РФ (обобщено)");
  return map;
}

let cachedCityWhitelist: Map<string, string> | null = null;
function canonicalizeImportedCityName(raw: string | undefined): string {
  if (!cachedCityWhitelist) cachedCityWhitelist = buildAllowedCityWhitelist();
  const stripped = stripPiiFromText(raw || "")
    .replace(/^[=+\-@\t\r\n]+/, "")
    .trim();
  if (!stripped) return "РФ (обобщено)";
  const low = stripped.toLowerCase();
  const direct = cachedCityWhitelist.get(low);
  if (direct) return direct;
  const bare = low.replace(/^(?:г\.|с\.|п\.|пгт\.|ст\.|д\.)\s*/i, "").trim();
  const byBare = cachedCityWhitelist.get(bare);
  if (byBare) return byBare;
  return "РФ (обобщено)";
}

function buildFastSpcSeriesFromColumns(
  cols: PilotSimColumns,
  lo: number,
  hi: number,
  anchorMinuteMs: number,
  resolvedRange: ResolvedAdminDateRange,
  medianTableCostRub: number,
) {
  const safeMedian = Math.max(500, medianTableCostRub || 4859);
  const unit = resolvedRange.bucketUnit;
  const multiDayHours = unit === "hour" && resolvedRange.toMs - resolvedRange.fromMs > 25 * HOUR_MS;
  const relTs = cols.relTsMs;
  const amtArr = cols.amountRub;

  if (resolvedRange.anchorSource === "now") {
    const spanMs = Math.max(1, resolvedRange.toMs - resolvedRange.fromMs);
    let binCount = 30;
    if (unit === "5m") binCount = Math.max(1, Math.min(60, Math.round(spanMs / 300_000)));
    else if (unit === "hour") binCount = Math.max(1, Math.min(96, Math.round(spanMs / HOUR_MS)));
    else if (unit === "day") binCount = Math.max(1, Math.min(60, Math.round(spanMs / DAY_MS)));
    else if (unit === "week") binCount = Math.max(7, Math.min(40, Math.round(spanMs / (7 * DAY_MS))));
    else binCount = Math.max(7, Math.min(24, Math.round(spanMs / (30.4375 * DAY_MS))));

    const stepMs = spanMs / binCount;
    const values = new Float64Array(binCount);
    const opsCounts = new Int32Array(binCount);
    const invSpan = binCount / spanMs;
    const relFrom = resolvedRange.fromMs - anchorMinuteMs;

    for (let i = lo; i < hi; i += 1) {
      let idx = Math.floor((relTs[i] - relFrom) * invSpan);
      if (idx < 0) idx = 0;
      else if (idx >= binCount) idx = binCount - 1;
      values[idx] += amtArr[i];
      opsCounts[idx] += 1;
    }

    const pts = Array.from({ length: binCount }, (_, i) => {
      const labelMs =
        unit === "month"
          ? resolvedRange.fromMs + (i + 1) * stepMs - 1
          : resolvedRange.fromMs + (i + 0.5) * stepMs;
      const val = Number(values[i].toFixed(2));
      return {
        label: formatBucketLabel(labelMs, unit, multiDayHours),
        value: val,
        opsCount: opsCounts[i],
        familiesEq: val / safeMedian,
      };
    });
    return computeSpcSeries(pts, resolvedRange.maWindow);
  }

  const bucketMap = new Map<number, { value: number; opsCount: number }>();
  let cur = startOfBucketMs(resolvedRange.fromMs, unit);
  const endStart = startOfBucketMs(resolvedRange.toMs, unit);
  let guard = 0;
  while (cur <= endStart && guard < 120) {
    bucketMap.set(cur, { value: 0, opsCount: 0 });
    cur = nextBucketStartMs(cur, unit);
    guard += 1;
  }
  for (let i = lo; i < hi; i += 1) {
    const bStart = startOfBucketMs(anchorMinuteMs + relTs[i], unit);
    const acc = bucketMap.get(bStart);
    if (acc) {
      acc.value += amtArr[i];
      acc.opsCount += 1;
    } else {
      bucketMap.set(bStart, { value: amtArr[i], opsCount: 1 });
    }
  }
  const sortedKeys = Array.from(bucketMap.keys()).sort((a, b) => a - b);
  const pts = sortedKeys.map((bStart) => {
    const acc = bucketMap.get(bStart)!;
    const bEnd = nextBucketStartMs(bStart, unit);
    const isPartial = bStart < resolvedRange.fromMs || bEnd > resolvedRange.toMs + 1;
    const val = Number(acc.value.toFixed(2));
    return {
      label: formatBucketLabel(bStart, unit, multiDayHours),
      value: val,
      opsCount: acc.opsCount,
      familiesEq: val / safeMedian,
      ...(isPartial ? { isPartial: true } : {}),
    };
  });
  return computeSpcSeries(pts, resolvedRange.maWindow);
}

export function buildPilotSimulationAnalytics(
  medianTableCostRub: number,
  nowMs = Date.now(),
  range?: AdminDateRange,
): AdminAnalyticsSnapshot {
  const safeMedian = Math.max(500, Math.round(medianTableCostRub || 4859));
  const anchorMinuteMs = Math.floor(nowMs / 60_000) * 60_000;
  const resolvedRange = resolveAdminDateRange(
    range ?? { preset: "1m" },
    anchorMinuteMs,
    range?.preset === "custom" ? "custom" : "now",
  );

  const cols = getOrGenerate365DayPilotColumns();
  const relFrom = resolvedRange.fromMs - anchorMinuteMs;
  const relTo = resolvedRange.toMs - anchorMinuteMs;
  const lo = lowerBoundRelTs(cols.relTsMs, cols.count, relFrom);
  const hi = upperBoundRelTs(cols.relTsMs, cols.count, relTo);
  const userOperationsCount = Math.max(0, hi - lo);

  // Однопроходная агрегация по TypedArray (0 аллокаций объектов и 0 сортировки 35k чисел)
  const hist = new Int32Array(5001);
  const chainRub = new Float64Array(3);
  const chainOps = new Int32Array(3);
  const channelRub = new Float64Array(5);
  const channelOps = new Int32Array(5);
  const cityCount = PILOT_CITIES.length;
  const cityRub = new Float64Array(cityCount);
  const cityOps = new Int32Array(cityCount);
  const donorCounts = new Uint16Array(cols.maxDonorSeq + 1);

  const amtArr = cols.amountRub;
  const chainArr = cols.chainIdx;
  const chanArr = cols.channelIdx;
  const cityArr = cols.cityIdx;
  const donorArr = cols.donorSeq;

  let totalRubRaw = 0;
  let minVal = 5001;
  let maxVal = 0;
  let uniqueDonorsCount = 0;
  let repeatDonorsCount = 0;

  for (let i = lo; i < hi; i += 1) {
    const rub = amtArr[i];
    totalRubRaw += rub;
    if (rub < minVal) minVal = rub;
    if (rub > maxVal) maxVal = rub;
    hist[rub] += 1;

    const ci = chainArr[i];
    chainRub[ci] += rub;
    chainOps[ci] += 1;

    const chi = chanArr[i];
    channelRub[chi] += rub;
    channelOps[chi] += 1;

    const cti = cityArr[i];
    cityRub[cti] += rub;
    cityOps[cti] += 1;

    const dSeq = donorArr[i];
    const prevD = donorCounts[dSeq];
    donorCounts[dSeq] = prevD + 1;
    if (prevD === 0) uniqueDonorsCount += 1;
    else if (prevD === 1) repeatDonorsCount += 1;
  }

  const userDonatedRub = Number(totalRubRaw.toFixed(2));
  const { distribution: donationDistribution, tiers: donationTiers } =
    computeDistAndTiersFromHistogram(hist, userOperationsCount, totalRubRaw, minVal, maxVal);

  const safeDivRub = Math.max(totalRubRaw, 1);
  const chains: AdminChainBreakdown[] = SIM_CHAINS.map((ch, idx) => {
    const rounded = Number(chainRub[idx].toFixed(2));
    return {
      chain: ch,
      label: CHAIN_LABELS[ch].name,
      amountRub: rounded,
      opsCount: chainOps[idx],
      sharePct: totalRubRaw > 0 ? Math.round((rounded / safeDivRub) * 100) : 0,
    };
  });

  const channels: AdminChannelBreakdown[] = SIM_CHANNELS.map((ch, idx) => {
    const rounded = Number(channelRub[idx].toFixed(2));
    return {
      channel: ch,
      label: DONATION_CHANNEL_LABELS[ch],
      amountRub: rounded,
      opsCount: channelOps[idx],
      sharePct: totalRubRaw > 0 ? Math.round((rounded / safeDivRub) * 100) : 0,
    };
  }).sort((a, b) => b.amountRub - a.amountRub);

  const topCities: AdminCityBreakdown[] = [];
  for (let idx = 0; idx < cityCount; idx += 1) {
    if (cityOps[idx] === 0) continue;
    const rounded = Number(cityRub[idx].toFixed(2));
    topCities.push({
      cityName: PILOT_CITIES[idx].name,
      amountRub: rounded,
      opsCount: cityOps[idx],
      familiesEq: Number((rounded / safeMedian).toFixed(1)),
    });
  }
  topCities.sort((a, b) => b.amountRub - a.amountRub);
  if (topCities.length > 8) topCities.length = 8;

  const spcSeries = buildFastSpcSeriesFromColumns(cols, lo, hi, anchorMinuteMs, resolvedRange, safeMedian);

  // Форматируем CharityLedgerEntry только для последних 30 операций реестра
  const tailStart = Math.max(lo, hi - 30);
  const recentLedgerEntries: CharityLedgerEntry[] = [];
  for (let i = hi - 1; i >= tailStart; i -= 1) {
    const localIdx = i - lo;
    const rub = amtArr[i];
    const ci = chainArr[i];
    const chi = chanArr[i];
    const dSeq = donorArr[i];
    recentLedgerEntries.push({
      receiptHash: `X5D-P${String((localIdx % 899) + 100)}-${String.fromCharCode(65 + (localIdx % 26))}${(dSeq % 9) + 1}`,
      date: formatMskLedgerTimestamp(anchorMinuteMs + cols.relTsMs[i]),
      chain: SIM_CHAINS[ci],
      source: formatSimSource(chi, ci),
      amountRub: rub,
      basketsEq: Math.floor(rub / FOOD_SET_UNIT_RUB),
      cityName: PILOT_CITIES[cityArr[i]].name,
    });
  }

  const donorsCount = Math.min(userOperationsCount, uniqueDonorsCount);
  const spanDays = Math.max(1 / 24, (resolvedRange.toMs - resolvedRange.fromMs) / DAY_MS);
  const scaleFromMonth = spanDays / 30;
  // Участников и игроков согласуем с числом доноров, сохраняя монотонную воронку
  const rawParticipants = Math.max(
    donorsCount,
    Math.round(Math.max(userOperationsCount * 0.44, donorsCount * 2.1)),
  );
  const participantsCount = rawParticipants;
  const tamagotchiActiveCount = Math.min(
    participantsCount,
    Math.max(donorsCount, Math.round(participantsCount * 0.62)),
  );

  const funnel: AdminFunnelStep[] = [
    {
      id: "participants",
      label: "1. Участники периода (0-PII)",
      count: participantsCount,
      pctOfTop: 100,
      sublabel: "100% — уникальные сессии (модель пилота)",
    },
    {
      id: "gamified",
      label: "2. Вовлечены в тамагочи / игры / Школу",
      count: tamagotchiActiveCount,
      pctOfTop: Number(((tamagotchiActiveCount / Math.max(1, participantsCount)) * 100).toFixed(1)),
      sublabel: "Уход в 3D, мини-игры и Школа покупок",
    },
    {
      id: "donors",
      label: "3. Сделали ≥ 1 пожертвование",
      count: donorsCount,
      pctOfTop: Number(((donorsCount / Math.max(1, participantsCount)) * 100).toFixed(1)),
      sublabel: `${userOperationsCount.toLocaleString("ru-RU")} операций на ${userDonatedRub.toLocaleString("ru-RU")} ₽`,
    },
    {
      id: "repeat_donors",
      label: "4. Повторные доноры (≥ 2 взносов)",
      count: repeatDonorsCount,
      pctOfTop: Number(((repeatDonorsCount / Math.max(1, participantsCount)) * 100).toFixed(1)),
      sublabel: "Регулярная помощь через округления и Полку добра",
    },
  ];

  // Тамагочи и игры (масштабируются согласованно с выбранным периодом; детерминированно)
  const visits = Math.max(0, Math.round(5_460 * scaleFromMonth));
  const washCount = Math.max(0, Math.round(1_940 * scaleFromMonth));
  const cookCount = Math.max(0, Math.round(2_310 * scaleFromMonth));
  const wardrobePurchases = Math.max(0, Math.round(810 * scaleFromMonth));
  const decorPurchases = Math.max(0, Math.round(610 * scaleFromMonth));
  const deedsCompleted = Math.max(0, Math.round(318 * scaleFromMonth));
  const totalTouches =
    visits + washCount + cookCount + wardrobePurchases + decorPurchases + deedsCompleted;

  const basketPlays = Math.max(0, Math.round(1_240 * scaleFromMonth));
  const match3Plays = Math.max(0, Math.round(1_090 * scaleFromMonth));
  const certPlays = Math.max(0, Math.round(860 * scaleFromMonth));
  const memPlays = Math.max(0, Math.round(740 * scaleFromMonth));
  const flappyPlays = Math.max(0, Math.round(690 * scaleFromMonth));
  const shelfPlays = Math.max(0, Math.round(845 * scaleFromMonth));
  const miniGamesPlayed = basketPlays + match3Plays + certPlays + memPlays + flappyPlays;

  const qrIssued = Math.max(0, Math.round(342 * scaleFromMonth));
  const qrRedeemed = Math.min(qrIssued, Math.max(0, Math.round(298 * scaleFromMonth)));

  // A/B когортный расчёт D1–D28 осмыслен на окне от ~7 дней и длиннее
  const hasAbHorizon = spanDays >= 6.5;
  let retentionCurve: AdminRetentionPoint[] | null = null;
  let abTests: AdminAbMetricTest[] | null = null;
  let cohortComparison: AdminCohortComparison | null = null;

  const familiesClosedReal = Number((userDonatedRub / safeMedian).toFixed(1));

  if (hasAbHorizon) {
    // Размеры когорт согласованы с участниками окна, а закрытые семьи строго раскладывают familiesClosedReal
    const abGamUsers = Math.max(20, tamagotchiActiveCount);
    const abCtrlUsers = Math.max(10, Math.max(1, participantsCount - tamagotchiActiveCount));
    const maxRetentionDay = Math.max(7, Math.ceil(spanDays));
    const retentionSpecs = [
      { day: 1, label: "D1", g: Math.round(abGamUsers * 0.7205), c: Math.round(abCtrlUsers * 0.3596) },
      { day: 3, label: "D3", g: Math.round(abGamUsers * 0.5795), c: Math.round(abCtrlUsers * 0.2106) },
      { day: 7, label: "D7", g: Math.round(abGamUsers * 0.4397), c: Math.round(abCtrlUsers * 0.1191) },
      { day: 14, label: "D14", g: Math.round(abGamUsers * 0.3397), c: Math.round(abCtrlUsers * 0.0702) },
      { day: 28, label: "D28", g: Math.round(abGamUsers * 0.2500), c: Math.round(abCtrlUsers * 0.0404) },
    ].filter((r) => r.day <= maxRetentionDay);
    retentionCurve = retentionSpecs.map((r) => {
      const wg = computeWilsonInterval(r.g, abGamUsers);
      const wc = computeWilsonInterval(r.c, abCtrlUsers);
      return {
        day: r.day,
        label: r.label,
        gamifiedPct: wg.pct,
        gamifiedLowPct: wg.lowPct,
        gamifiedHighPct: wg.highPct,
        controlPct: wc.pct,
        controlLowPct: wc.lowPct,
        controlHighPct: wc.highPct,
      };
    });

    const retG = Math.round(abGamUsers * 0.4397);
    const retC = Math.round(abCtrlUsers * 0.1191);
    const convG = Math.round(abGamUsers * 0.5256);
    const convC = Math.round(abCtrlUsers * 0.1830);
    const repG = Math.round(abGamUsers * 0.3564);
    const repC = Math.round(abCtrlUsers * 0.0723);

    const retGamPct = Number(((retG / abGamUsers) * 100).toFixed(1));
    const retCtrlPct = Number(((retC / abCtrlUsers) * 100).toFixed(1));
    const convGamPct = Number(((convG / abGamUsers) * 100).toFixed(1));
    const convCtrlPct = Number(((convC / abCtrlUsers) * 100).toFixed(1));
    const repGamPct = Number(((repG / abGamUsers) * 100).toFixed(1));
    const repCtrlPct = Number(((repC / abCtrlUsers) * 100).toFixed(1));

    const retZ = computeTwoProportionTest(retG, abGamUsers, retC, abCtrlUsers);
    const convZ = computeTwoProportionTest(convG, abGamUsers, convC, abCtrlUsers);
    const repZ = computeTwoProportionTest(repG, abGamUsers, repC, abCtrlUsers);
    abTests = [
      {
        id: "d7_retention",
        label: "Удержание D7",
        gamifiedPct: retGamPct,
        controlPct: retCtrlPct,
        diffPp: retZ.diffPct,
        ciLowPp: retZ.ciLowPct,
        ciHighPp: retZ.ciHighPct,
        zStat: retZ.zStat,
        pValue: retZ.pValue,
        significant95: retZ.significant95,
      },
      {
        id: "donor_conversion",
        label: "Конверсия в донат ≥1×",
        gamifiedPct: convGamPct,
        controlPct: convCtrlPct,
        diffPp: convZ.diffPct,
        ciLowPp: convZ.ciLowPct,
        ciHighPp: convZ.ciHighPct,
        zStat: convZ.zStat,
        pValue: convZ.pValue,
        significant95: convZ.significant95,
      },
      {
        id: "repeat_donation",
        label: "Повторные взносы ≥2×",
        gamifiedPct: repGamPct,
        controlPct: repCtrlPct,
        diffPp: repZ.diffPct,
        ciLowPp: repZ.ciLowPct,
        ciHighPp: repZ.ciHighPct,
        zStat: repZ.zStat,
        pValue: repZ.pValue,
        significant95: repZ.significant95,
      },
    ];

    const gamifiedFamiliesClosed = Number((familiesClosedReal * 0.8).toFixed(1));
    const nonGamifiedFamiliesClosed = Number(
      Math.max(0, familiesClosedReal - gamifiedFamiliesClosed).toFixed(1),
    );
    cohortComparison = {
      gamifiedUsers: abGamUsers,
      nonGamifiedUsers: abCtrlUsers,
      gamifiedD7RetentionPct: retGamPct,
      nonGamifiedD7RetentionPct: retCtrlPct,
      gamifiedDonorConvPct: convGamPct,
      nonGamifiedDonorConvPct: convCtrlPct,
      gamifiedRepeatDonorPct: repGamPct,
      nonGamifiedRepeatDonorPct: repCtrlPct,
      gamifiedMedianRub: 920,
      nonGamifiedMedianRub: 390,
      gamifiedAvgRub: 1_940,
      nonGamifiedAvgRub: 2_312,
      gamifiedFamiliesClosed,
      nonGamifiedFamiliesClosed,
    };
  }

  return {
    mode: "pilot_sim",
    isSimulation: true,
    sourceLabel: `СИМУЛЯЦИЯ · Модель пилота X5 (${resolvedRange.label})`,
    disclaimer:
      "Демонстрационная синтетическая модель (не реальные прод-логи X5). На выбранном периоде KPI, 3 сети, 5 каналов, 4 ступени и график I-MR SPC сходятся до рубля; цены Росстата по 85 регионам реальные (окт. 2026).",
    generatedAtIso: new Date(nowMs).toISOString(),
    dateRange: resolvedRange,
    spcMaWindow: resolvedRange.maWindow,
    medianTableCostRub: safeMedian,
    participantsCount,
    tamagotchiActiveCount,
    donorsCount,
    userDonatedRub,
    totalDonatedRub: userDonatedRub,
    demoSeedRub: 0,
    userOperationsCount,
    avgDonationRub: Math.round(donationDistribution.mean),
    medianDonationRub: Math.round(donationDistribution.median),
    familiesClosedReal,
    familiesClosedTotal: familiesClosedReal,
    foodSetsEq: Math.floor(userDonatedRub / FOOD_SET_UNIT_RUB),
    tamagotchi: {
      visits,
      washCount,
      cookCount,
      wardrobePurchases,
      decorPurchases,
      wardrobeOwned: Math.min(24, Math.max(4, Math.round(21 * Math.min(1.15, scaleFromMonth)))),
      studioCompletionPct: 100,
      deedsCompleted,
      totalTouches,
      holidayTableDishesUnlocked: 6,
      holidayTableProgressPct: 100,
    },
    gamesAndLearn: {
      miniGamesPlayed,
      miniGamesWon: Math.round(miniGamesPlayed * 0.69),
      playsByGame: {
        basket: basketPlays,
        match3: match3Plays,
        certificate: certPlays,
        memories: memPlays,
        flappy: flappyPlays,
        shelf_inspector: shelfPlays,
      },
      chizhikBoostGames: Math.round(miniGamesPlayed * 0.165),
      cityVotesCast: Math.max(0, Math.round(980 * scaleFromMonth)),
      grantSpins: Math.max(0, Math.round(415 * scaleFromMonth)),
      learnStepsCompleted: Math.max(0, Math.round(3_420 * scaleFromMonth)),
      learnModulesCompleted: Math.max(0, Math.round(612 * scaleFromMonth)),
      shelfInspectorPlays: shelfPlays,
      shelfInspectorBestScore: 460,
      basketsBuilt: Math.max(0, Math.round(1_890 * scaleFromMonth)),
      checklistToggles: Math.max(0, Math.round(6_240 * scaleFromMonth)),
      memosPrinted: Math.max(0, Math.round(430 * scaleFromMonth)),
    },
    antifraud: {
      qrIssued,
      qrRedeemed,
      qrRevoked: Math.max(0, Math.round(29 * scaleFromMonth)),
      qrBlocked410: Math.max(0, Math.round(14 * scaleFromMonth)),
      idempotentOpsProcessed: userOperationsCount,
      piiViolationsCount: 0,
      maxDonationLimitRub: 100_000,
      recentQrEvents: [
        { jti: "X5Q-9A4F-2C1B-8E01", event: "redeemed", amountRub: 5000, regionId: "ta", atIso: new Date(nowMs - 40 * 60_000).toISOString() },
        { jti: "X5Q-9A4F-2C1B-8E01", event: "blocked_410", amountRub: 5000, regionId: "ta", atIso: new Date(nowMs - 32 * 60_000).toISOString() },
        { jti: "X5Q-3D7C-7F8A-4B22", event: "revoked", amountRub: 5000, regionId: "sa", atIso: new Date(nowMs - 24 * 60_000).toISOString() },
        { jti: "X5Q-7B2E-1A9D-6C09", event: "redeemed", amountRub: 5000, regionId: "mow", atIso: new Date(nowMs - 14 * 60_000).toISOString() },
      ],
    },
    chains,
    channels,
    topCities,
    donationTiers,
    funnelUnitLabel: "уникальных участников периода",
    funnel,
    spcSeries,
    donationDistribution,
    rosstatComparison: buildRosstatRegionalComparison(1_000_000),
    retentionCurve,
    abTests,
    cohortComparison,
    ledgerEntries: recentLedgerEntries,
  };
}

export interface CoordinatorJsonInput {
  fileName: string;
  rawText: string;
}

export interface MergeCoordinatorResult {
  ok: boolean;
  error?: string;
  snapshot?: AdminAnalyticsSnapshot;
}

/**
 * 0-backend клиентская агрегация JSON-выгрузок координаторов без потери полей,
 * с дедупликацией как по содержимому файлов, так и по receiptHash (X5D-*),
 * распространением флага isSimulation и строгим инвариантом donorsCount <= userOperationsCount.
 */
const MAX_IMPORTED_DONATION_RUB = 100_000;
const MAX_IMPORTED_BASKETS_EQ = 500;

export function mergeCoordinatorReports(
  files: CoordinatorJsonInput[],
  medianTableCostRub: number,
  nowMs = Date.now(),
  range?: AdminDateRange,
): MergeCoordinatorResult {
  if (!Array.isArray(files) || files.length === 0) {
    return { ok: false, error: "Не выбрано ни одного JSON-файла." };
  }

  const safeMedian = Math.max(500, Math.round(medianTableCostRub || 4859));
  const seenFiles = new Set<string>();
  const seenHashes = new Set<string>();
  const allMergedEntries: CharityLedgerEntry[] = [];
  const fileNames: string[] = [];
  let duplicatesSkipped = 0;
  let anySimulation = false;

  let totalTamagotchiVisits = 0;
  let totalWash = 0;
  let totalCook = 0;
  let totalWardrobe = 0;
  let totalDecor = 0;
  let totalDeeds = 0;
  let totalGames = 0;
  let totalGamesWon = 0;
  const playsByGame: Record<string, number> = {};
  let totalChizhikBoost = 0;
  let totalCityVotes = 0;
  let totalGrantSpins = 0;
  let totalLearnSteps = 0;
  let totalLearnModules = 0;
  let totalShelfPlays = 0;
  let maxShelfBest = 0;
  let totalBasketsBuilt = 0;
  let totalChecklistToggles = 0;
  let totalMemosPrinted = 0;
  let totalQrIssued = 0;
  let totalQrRedeemed = 0;
  let totalQrRevoked = 0;
  let totalQrBlocked = 0;
  let totalParticipants = 0;
  let totalTamagotchiActive = 0;
  let explicitDonorsSum = 0;

  for (const f of files) {
    if (typeof f.rawText !== "string" || f.rawText.length > 2_500_000) {
      return {
        ok: false,
        error: `Файл «${stripPiiFromText(f.fileName).slice(0, 60)}» превышает допустимый размер 2,5 МБ.`,
      };
    }
    const cleanJsonText = f.rawText.replace(/^\uFEFF/, "");
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(cleanJsonText) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        error: `Файл «${stripPiiFromText(f.fileName).slice(0, 60)}» не является корректным JSON.`,
      };
    }
    if (!parsed || typeof parsed !== "object") {
      return {
        ok: false,
        error: `Пустой объект в файле «${stripPiiFromText(f.fileName).slice(0, 60)}».`,
      };
    }

    const rawEntries = Array.isArray(parsed.entries)
      ? parsed.entries
      : Array.isArray(parsed.ledgerEntries)
        ? parsed.ledgerEntries
        : null;

    if (!rawEntries) {
      return {
        ok: false,
        error: `В файле «${stripPiiFromText(f.fileName).slice(0, 60)}» отсутствует массив entries (ожидается формат x5-vyruchaem-public-ledger-v1 или x5-vyruchaem-organizer-report-v1).`,
      };
    }

    // Дедупликация повторно загруженного идентичного JSON-файла по хешу нормализованного содержимого
    const fileFingerprint = hashString32(JSON.stringify(parsed));
    if (seenFiles.has(fileFingerprint)) {
      duplicatesSkipped += rawEntries.length;
      continue;
    }
    seenFiles.add(fileFingerprint);

    if (parsed.isSimulation === true || parsed.mode === "pilot_sim") {
      anySimulation = true;
    }

    const fileAcceptedEntries: CharityLedgerEntry[] = [];
    for (const rawItem of rawEntries) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const item = rawItem as CharityLedgerEntry;
      if (item.demo) continue;
      const clean = sanitizeLedgerEntryForExport(item);
      if (!clean.receiptHash || clean.amountRub <= 0 || clean.amountRub > MAX_IMPORTED_DONATION_RUB) {
        if (clean.amountRub > MAX_IMPORTED_DONATION_RUB) duplicatesSkipped += 1;
        continue;
      }
      if (clean.basketsEq > MAX_IMPORTED_BASKETS_EQ) {
        clean.basketsEq = Math.min(MAX_IMPORTED_BASKETS_EQ, Math.floor(clean.amountRub / FOOD_SET_UNIT_RUB));
      }
      // Строгая 0-PII граница для внешних JSON: город только из белого списка субъектов/НП, источник — канонический канал
      clean.cityName = canonicalizeImportedCityName(clean.cityName);
      clean.source = DONATION_CHANNEL_LABELS[inferChannelFromSource(clean.source)];
      if (seenHashes.has(clean.receiptHash)) {
        duplicatesSkipped += 1;
        continue;
      }
      seenHashes.add(clean.receiptHash);
      fileAcceptedEntries.push(clean);
      allMergedEntries.push(clean);
    }

    // Если файл с записями не добавил ни одной новой уникальной записи X5D-*, не дублируем счётчики участников/тамагочи
    const shouldCountMetadata = rawEntries.length === 0 || fileAcceptedEntries.length > 0;
    fileNames.push(stripPiiFromText(f.fileName).slice(0, 64));
    if (!shouldCountMetadata) continue;

    totalParticipants += Math.max(1, clampNonNegInt(parsed.participantsCount, 100_000));
    explicitDonorsSum += clampNonNegInt(parsed.donorsCount, 100_000);

    const tam = parsed.tamagotchi as Record<string, unknown> | undefined;
    let fileTamTouches = 0;
    if (tam && typeof tam === "object") {
      const fVisits = clampNonNegInt(tam.visits);
      const fWash = clampNonNegInt(tam.washCount);
      const fCook = clampNonNegInt(tam.cookCount);
      const fWardrobe = clampNonNegInt(tam.wardrobePurchases);
      const fDecor = clampNonNegInt(tam.decorPurchases);
      const fDeeds = clampNonNegInt(tam.deedsCompleted);
      fileTamTouches = fVisits + fWash + fCook + fWardrobe + fDecor + fDeeds;
      totalTamagotchiVisits += fVisits;
      totalWash += fWash;
      totalCook += fCook;
      totalWardrobe += fWardrobe;
      totalDecor += fDecor;
      totalDeeds += fDeeds;
    }

    const fileTamActive =
      parsed.tamagotchiActiveCount !== undefined
        ? clampNonNegInt(parsed.tamagotchiActiveCount, 100_000)
        : fileTamTouches > 0
          ? 1
          : 0;
    totalTamagotchiActive += fileTamActive;

    const gl = parsed.gamesAndLearn as Record<string, unknown> | undefined;
    if (gl && typeof gl === "object") {
      totalGames += clampNonNegInt(gl.miniGamesPlayed);
      totalGamesWon += clampNonNegInt(gl.miniGamesWon);
      totalChizhikBoost += clampNonNegInt(gl.chizhikBoostGames);
      totalCityVotes += clampNonNegInt(gl.cityVotesCast);
      totalGrantSpins += clampNonNegInt(gl.grantSpins);
      totalLearnSteps += clampNonNegInt(gl.learnStepsCompleted);
      totalLearnModules += clampNonNegInt(gl.learnModulesCompleted);
      totalShelfPlays += clampNonNegInt(gl.shelfInspectorPlays);
      maxShelfBest = Math.max(maxShelfBest, clampNonNegInt(gl.shelfInspectorBestScore));
      totalBasketsBuilt += clampNonNegInt(gl.basketsBuilt);
      totalChecklistToggles += clampNonNegInt(gl.checklistToggles);
      totalMemosPrinted += clampNonNegInt(gl.memosPrinted);
      if (gl.playsByGame && typeof gl.playsByGame === "object") {
        for (const [gid, val] of Object.entries(gl.playsByGame as Record<string, unknown>)) {
          if (Object.prototype.hasOwnProperty.call(GAME_LABELS, gid)) {
            playsByGame[gid] = (playsByGame[gid] || 0) + clampNonNegInt(val);
          }
        }
      }
    }

    const af = parsed.antifraud as Record<string, unknown> | undefined;
    if (af && typeof af === "object") {
      totalQrIssued += clampNonNegInt(af.qrIssued);
      totalQrRedeemed += clampNonNegInt(af.qrRedeemed);
      totalQrRevoked += clampNonNegInt(af.qrRevoked);
      totalQrBlocked += clampNonNegInt(af.qrBlocked410);
    }
  }

  if (allMergedEntries.length === 0) {
    return {
      ok: false,
      error: "В загруженных файлах не найдено валидных обезличенных записей X5D-* с положительной суммой.",
    };
  }

  // Сортируем записи по убыванию времени и вычисляем якорь для относительных пресетов
  const parsedTs = allMergedEntries
    .map((e) => ({ e, ts: parseAnalyticsTimestampMs(e.date) }))
    .sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
  const orderedEntries = parsedTs.map((p) => p.e);
  const validTimestamps = parsedTs.map((p) => p.ts).filter((t): t is number => t !== null);
  const minTs = validTimestamps.length ? Math.min(...validTimestamps) : nowMs - 7 * DAY_MS;
  const maxTs = validTimestamps.length ? Math.max(...validTimestamps) : nowMs;

  const resolvedRange: ResolvedAdminDateRange = range
    ? resolveAdminDateRange(range, maxTs, range.preset === "custom" ? "custom" : "latest_entry")
    : (() => {
        const span = Math.max(HOUR_MS, maxTs - minTs);
        const { unit, maWindow } = pickBucketUnit(span);
        return {
          preset: "custom",
          fromMs: minTs,
          toMs: maxTs,
          fromIso: formatMskDateInput(minTs),
          toIso: formatMskDateInput(maxTs),
          anchorMs: maxTs,
          anchorSource: "latest_entry",
          bucketUnit: unit,
          maWindow,
          label: `Весь импорт (${formatMskDateRu(minTs)} — ${formatMskDateRu(maxTs)} МСК)`,
        };
      })();

  const slicedEntries = range ? filterEntriesByWindow(orderedEntries, resolvedRange) : orderedEntries;

  playsByGame.shelf_inspector = Math.max(playsByGame.shelf_inspector || 0, totalShelfPlays);
  const userDonatedRub = Number(slicedEntries.reduce((s, e) => s + e.amountRub, 0).toFixed(2));
  const userOperationsCount = slicedEntries.length;
  const amounts = slicedEntries.map((e) => e.amountRub);
  const donationDistribution = computeDistributionStats(amounts);
  const donationTiers = buildDonationTiersFromAmounts(amounts);
  const familiesClosedReal = Number((userDonatedRub / safeMedian).toFixed(2));
  const foodSetsEq = Math.floor(userDonatedRub / FOOD_SET_UNIT_RUB);
  const { chains, channels, topCities } = buildChainAndChannelBreakdowns(slicedEntries, safeMedian);
  const spcSeries = buildBucketedSpcSeries(slicedEntries, resolvedRange, safeMedian, true);

  // Строгий инвариант: число доноров ≤ уникальных операций и ≤ участников; пропорция сохраняется при фильтрации периода
  const clampedTamActive = Math.min(totalParticipants, totalTamagotchiActive);
  const fullOps = allMergedEntries.length;
  const scaledExplicitDonors =
    userOperationsCount === fullOps
      ? explicitDonorsSum
      : Math.round((explicitDonorsSum * userOperationsCount) / Math.max(1, fullOps));
  const donorsCount =
    userOperationsCount === 0
      ? 0
      : Math.min(
          totalParticipants,
          userOperationsCount,
          scaledExplicitDonors > 0 ? scaledExplicitDonors : userOperationsCount,
        );

  const totalTamTouches =
    totalTamagotchiVisits + totalWash + totalCook + totalWardrobe + totalDecor + totalDeeds;

  const funnel: AdminFunnelStep[] = [
    {
      id: "imported_participants",
      label: "1. Участники в сводке координаторов",
      count: totalParticipants,
      pctOfTop: 100,
      sublabel: `Файлов: ${fileNames.length} · отсеяно дублей X5D: ${duplicatesSkipped}`,
    },
    {
      id: "imported_gamified",
      label: "2. Активны в тамагочи / играх",
      count: clampedTamActive,
      pctOfTop: Number(((clampedTamActive / Math.max(1, totalParticipants)) * 100).toFixed(1)),
      sublabel: `Визиты 3D: ${totalTamagotchiVisits} · Мини-игры: ${totalGames} · Уроки: ${totalLearnSteps}`,
    },
    {
      id: "imported_donors",
      label: "3. Доноры в выбранном периоде",
      count: donorsCount,
      pctOfTop: Number(((donorsCount / Math.max(1, totalParticipants)) * 100).toFixed(1)),
      sublabel: `${userOperationsCount} уникальных операций X5D-* на ${userDonatedRub.toLocaleString("ru-RU")} ₽`,
    },
  ];

  return {
    ok: true,
    snapshot: {
      mode: "imported",
      isSimulation: anySimulation,
      sourceLabel: anySimulation
        ? `Импортированная симуляция (${fileNames.length} файла · локально в браузере)`
        : `Сводный импорт координаторов (${fileNames.length} файла · локально в браузере)`,
      disclaimer: anySimulation
        ? "Один или несколько загруженных JSON-отчётов помечены как симуляция пилота — сводка не выдаётся за боевые прод-логи."
        : "Файлы объединены локально в браузере (0 ПДн, повторы X5D-* и дубли файлов отсеяны автоматически). Данные на сервер не отправлялись.",
      generatedAtIso: new Date(nowMs).toISOString(),
      dateRange: resolvedRange,
      spcMaWindow: resolvedRange.maWindow,
      medianTableCostRub: safeMedian,
      participantsCount: totalParticipants,
      tamagotchiActiveCount: clampedTamActive,
      donorsCount,
      userDonatedRub,
      totalDonatedRub: userDonatedRub,
      demoSeedRub: 0,
      userOperationsCount,
      avgDonationRub: Math.round(donationDistribution.mean),
      medianDonationRub: Math.round(donationDistribution.median),
      familiesClosedReal,
      familiesClosedTotal: familiesClosedReal,
      foodSetsEq,
      tamagotchi: {
        visits: totalTamagotchiVisits,
        washCount: totalWash,
        cookCount: totalCook,
        wardrobePurchases: totalWardrobe,
        decorPurchases: totalDecor,
        wardrobeOwned: totalWardrobe,
        studioCompletionPct: 0,
        deedsCompleted: totalDeeds,
        totalTouches: totalTamTouches,
        holidayTableDishesUnlocked: computeTableProgress(userDonatedRub).unlockedDishesCount,
        holidayTableProgressPct: computeTableProgress(userDonatedRub).progressPct,
      },
      gamesAndLearn: {
        miniGamesPlayed: totalGames,
        miniGamesWon: totalGamesWon,
        playsByGame,
        chizhikBoostGames: totalChizhikBoost,
        cityVotesCast: totalCityVotes,
        grantSpins: totalGrantSpins,
        learnStepsCompleted: totalLearnSteps,
        learnModulesCompleted: totalLearnModules,
        shelfInspectorPlays: totalShelfPlays,
        shelfInspectorBestScore: maxShelfBest,
        basketsBuilt: totalBasketsBuilt,
        checklistToggles: totalChecklistToggles,
        memosPrinted: totalMemosPrinted,
      },
      antifraud: {
        qrIssued: totalQrIssued,
        qrRedeemed: totalQrRedeemed,
        qrRevoked: totalQrRevoked,
        qrBlocked410: totalQrBlocked,
        idempotentOpsProcessed: userOperationsCount,
        piiViolationsCount: 0,
        maxDonationLimitRub: 100_000,
        recentQrEvents: [],
      },
      chains,
      channels,
      topCities,
      donationTiers,
      funnelUnitLabel: "уникальных участников сводки",
      funnel,
      spcSeries,
      donationDistribution,
      rosstatComparison: buildRosstatRegionalComparison(1_000_000),
      retentionCurve: null,
      abTests: null,
      cohortComparison: null,
      ledgerEntries: slicedEntries,
      importedMeta: {
        filesCount: fileNames.length,
        fileNames,
        duplicatesSkipped,
      },
    },
  };
}

/**
 * Реалистичный демо-пакет 3 координаторов с относительными к nowMs датами (последние 8 дней),
 * соблюдающий donorsCount <= entries.length и валидные номиналы по ступеням (округления ≤ 100 ₽).
 * Содержит ровно 1 дубль X5D-DUP0-Z9 для демонстрации дедупликации.
 */
export function buildDemoCoordinatorPack(nowMs = Date.now()): CoordinatorJsonInput[] {
  const ts = (hoursAgo: number): string => formatMskLedgerTimestamp(nowMs - hoursAgo * HOUR_MS);
  return [
    {
      fileName: "coord-kazan-report.json",
      rawText: JSON.stringify({
        format: "x5-vyruchaem-organizer-report-v1",
        participantsCount: 42,
        tamagotchiActiveCount: 29,
        donorsCount: 7,
        tamagotchi: { visits: 94, washCount: 38, cookCount: 45, wardrobePurchases: 12, decorPurchases: 14, deedsCompleted: 7 },
        gamesAndLearn: {
          miniGamesPlayed: 112,
          miniGamesWon: 76,
          playsByGame: { basket: 36, match3: 28, certificate: 20, memories: 15, flappy: 13, shelf_inspector: 18 },
          shelfInspectorPlays: 18,
          shelfInspectorBestScore: 340,
          learnStepsCompleted: 84,
          learnModulesCompleted: 14,
          basketsBuilt: 41,
          memosPrinted: 16,
        },
        antifraud: { qrIssued: 14, qrRedeemed: 12, qrRevoked: 1, qrBlocked410: 1 },
        entries: [
          { receiptHash: "X5D-KZ01-A1", date: ts(2), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 48, basketsEq: 0, cityName: "Казань" },
          { receiptHash: "X5D-KZ02-B2", date: ts(8), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 86, basketsEq: 0, cityName: "Казань" },
          { receiptHash: "X5D-KZ03-C3", date: ts(19), chain: "chizhik", source: "Полка добра · Чижик ×1.1", amountRub: 320, basketsEq: 1, cityName: "Казань" },
          { receiptHash: "X5D-KZ04-D4", date: ts(38), chain: "5ka", source: "Челленджи СТМ и брендов · Пятёрочка", amountRub: 440, basketsEq: 1, cityName: "Казань" },
          { receiptHash: "X5D-KZ05-E5", date: ts(64), chain: "perekrestok", source: "Прямой взнос · Перекрёсток", amountRub: 1200, basketsEq: 4, cityName: "Казань" },
          { receiptHash: "X5D-KZ06-F6", date: ts(98), chain: "5ka", source: "Прямой взнос / сертификат · Пятёрочка", amountRub: 5000, basketsEq: 16, cityName: "Казань" },
          { receiptHash: "X5D-KZ07-G7", date: ts(140), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 64, basketsEq: 0, cityName: "Казань" },
          { receiptHash: "X5D-DUP0-Z9", date: ts(170), chain: "perekrestok", source: "Прямой взнос / сертификат · Перекрёсток", amountRub: 5000, basketsEq: 16, cityName: "Казань" },
        ],
      }),
    },
    {
      fileName: "coord-yakutsk-report.json",
      rawText: JSON.stringify({
        format: "x5-vyruchaem-organizer-report-v1",
        participantsCount: 28,
        tamagotchiActiveCount: 19,
        donorsCount: 6,
        tamagotchi: { visits: 61, washCount: 22, cookCount: 27, wardrobePurchases: 8, decorPurchases: 9, deedsCompleted: 4 },
        gamesAndLearn: {
          miniGamesPlayed: 74,
          miniGamesWon: 49,
          playsByGame: { basket: 24, match3: 18, certificate: 14, memories: 10, flappy: 8, shelf_inspector: 12 },
          shelfInspectorPlays: 12,
          shelfInspectorBestScore: 310,
          learnStepsCompleted: 58,
          learnModulesCompleted: 9,
          basketsBuilt: 33,
          memosPrinted: 19,
        },
        antifraud: { qrIssued: 11, qrRedeemed: 10, qrRevoked: 1, qrBlocked410: 2 },
        entries: [
          { receiptHash: "X5D-YA01-H1", date: ts(5), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 37, basketsEq: 0, cityName: "Якутск" },
          { receiptHash: "X5D-YA02-J2", date: ts(14), chain: "5ka", source: "Полка добра · Пятёрочка", amountRub: 290, basketsEq: 1, cityName: "Якутск" },
          { receiptHash: "X5D-YA03-K3", date: ts(44), chain: "5ka", source: "Челленджи СТМ и брендов · Пятёрочка", amountRub: 460, basketsEq: 1, cityName: "Якутск" },
          { receiptHash: "X5D-YA04-L4", date: ts(78), chain: "5ka", source: "Прямой взнос · Пятёрочка", amountRub: 1100, basketsEq: 3, cityName: "Якутск" },
          { receiptHash: "X5D-YA05-M5", date: ts(118), chain: "5ka", source: "Прямой взнос / сертификат · Пятёрочка", amountRub: 5000, basketsEq: 16, cityName: "Якутск" },
          { receiptHash: "X5D-YA06-N6", date: ts(156), chain: "chizhik", source: "Округление чека · Чижик ×1.1", amountRub: 92, basketsEq: 0, cityName: "Якутск" },
          { receiptHash: "X5D-DUP0-Z9", date: ts(170), chain: "perekrestok", source: "Прямой взнос / сертификат · Перекрёсток", amountRub: 5000, basketsEq: 16, cityName: "Казань" },
        ],
      }),
    },
    {
      fileName: "coord-krasnodar-report.json",
      rawText: JSON.stringify({
        format: "x5-vyruchaem-organizer-report-v1",
        participantsCount: 31,
        tamagotchiActiveCount: 21,
        donorsCount: 6,
        tamagotchi: { visits: 68, washCount: 25, cookCount: 31, wardrobePurchases: 6, decorPurchases: 7, deedsCompleted: 5 },
        gamesAndLearn: {
          miniGamesPlayed: 88,
          miniGamesWon: 63,
          playsByGame: { basket: 28, match3: 22, certificate: 16, memories: 12, flappy: 10, shelf_inspector: 15 },
          shelfInspectorPlays: 15,
          shelfInspectorBestScore: 380,
          learnStepsCompleted: 62,
          learnModulesCompleted: 11,
          basketsBuilt: 29,
          memosPrinted: 14,
        },
        antifraud: { qrIssued: 9, qrRedeemed: 8, qrRevoked: 0, qrBlocked410: 0 },
        entries: [
          { receiptHash: "X5D-MR01-P1", date: ts(1), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 25, basketsEq: 0, cityName: "с. Моревка" },
          { receiptHash: "X5D-MR02-Q2", date: ts(11), chain: "chizhik", source: "Полка добра · Чижик ×1.1", amountRub: 310, basketsEq: 1, cityName: "Краснодар" },
          { receiptHash: "X5D-MR03-R3", date: ts(27), chain: "5ka", source: "Округление чека · Пятёрочка", amountRub: 74, basketsEq: 0, cityName: "Краснодар" },
          { receiptHash: "X5D-MR04-S4", date: ts(52), chain: "perekrestok", source: "Прямой взнос · Перекрёсток", amountRub: 950, basketsEq: 3, cityName: "Краснодар" },
          { receiptHash: "X5D-MR05-T5", date: ts(86), chain: "5ka", source: "Прямой взнос / сертификат · Пятёрочка", amountRub: 2500, basketsEq: 8, cityName: "Краснодар" },
          { receiptHash: "X5D-MR06-U6", date: ts(132), chain: "perekrestok", source: "Прямой взнос / сертификат · Перекрёсток", amountRub: 5000, basketsEq: 16, cityName: "Краснодар" },
          { receiptHash: "X5D-MR07-V7", date: ts(186), chain: "5ka", source: "Полка добра · Пятёрочка", amountRub: 480, basketsEq: 1, cityName: "с. Моревка" },
        ],
      }),
    },
  ];
}

export function buildOrganizerReportJson(snapshot: AdminAnalyticsSnapshot): string {
  const safeEntries = snapshot.ledgerEntries
    .filter((e) => !e.demo)
    .map(sanitizeLedgerEntryForExport);

  return JSON.stringify(
    {
      format: "x5-vyruchaem-organizer-report-v1",
      privacyPolicy: "0-PII (152-FZ compliant: no names, phones, emails, card numbers or coordinates)",
      mode: snapshot.mode,
      isSimulation: snapshot.isSimulation,
      sourceLabel: snapshot.sourceLabel,
      generatedAt: snapshot.generatedAtIso,
      dateRange: snapshot.dateRange ?? null,
      medianTableCostRub: snapshot.medianTableCostRub,
      participantsCount: snapshot.participantsCount,
      tamagotchiActiveCount: snapshot.tamagotchiActiveCount,
      donorsCount: snapshot.donorsCount,
      summary: {
        userDonatedRub: snapshot.userDonatedRub,
        totalDonatedRub: snapshot.totalDonatedRub,
        userOperationsCount: snapshot.userOperationsCount,
        avgDonationRub: snapshot.avgDonationRub,
        medianDonationRub: snapshot.medianDonationRub,
        familiesClosedReal: snapshot.familiesClosedReal,
        foodSetsEq: snapshot.foodSetsEq,
      },
      donationTiers: snapshot.donationTiers,
      distribution: {
        median: snapshot.donationDistribution.median,
        mean: snapshot.donationDistribution.mean,
        q1: snapshot.donationDistribution.q1,
        q3: snapshot.donationDistribution.q3,
        iqr: snapshot.donationDistribution.iqr,
        stdDev: snapshot.donationDistribution.stdDev,
        p90: snapshot.donationDistribution.p90,
      },
      tamagotchi: snapshot.tamagotchi,
      gamesAndLearn: snapshot.gamesAndLearn,
      antifraud: {
        qrIssued: snapshot.antifraud.qrIssued,
        qrRedeemed: snapshot.antifraud.qrRedeemed,
        qrRevoked: snapshot.antifraud.qrRevoked,
        qrBlocked410: snapshot.antifraud.qrBlocked410,
        idempotentOpsProcessed: snapshot.antifraud.idempotentOpsProcessed,
        piiViolationsCount: snapshot.antifraud.piiViolationsCount,
      },
      chains: snapshot.chains,
      channels: snapshot.channels,
      topCities: snapshot.topCities,
      abTests: snapshot.abTests,
      cohortComparison: snapshot.cohortComparison,
      entries: safeEntries,
    },
    null,
    2,
  );
}

export function buildOrganizerReportCsv(snapshot: AdminAnalyticsSnapshot): string {
  const dist = snapshot.donationDistribution;
  const periodInfo = snapshot.dateRange?.label || "весь период";
  const modeLabel =
    snapshot.mode === "pilot_sim"
      ? "Модель пилота (симуляция)"
      : snapshot.mode === "imported"
        ? "Импорт JSON"
        : "Живая сессия";
  const scopeNote = `${modeLabel} · ${periodInfo}`;

  const row = (section: string, metric: string, value: string | number, note: string): string => {
    const valCell = typeof value === "number" ? formatCsvNumber(value) : escapeCsvCell(value);
    return [
      escapeCsvCell(section),
      escapeCsvCell(metric),
      valCell,
      escapeCsvCell(note),
      escapeCsvCell(scopeNote),
    ].join(";");
  };

  const lines: string[] = [
    "Раздел;Показатель;Значение;Единица / пояснение;Режим и период",
    row("Сводка", "Участники", snapshot.participantsCount, "0-PII сессии"),
    row("Сводка", "Активны в тамагочи / 3D", snapshot.tamagotchiActiveCount, "участников"),
    row("Сводка", "Доноры (≥1 пожертвование)", snapshot.donorsCount, "участников"),
    row("Сводка", "Пользовательские пожертвования", snapshot.userDonatedRub, "₽"),
    row(
      "Сводка",
      "Закрыто полных семейных столов",
      snapshot.familiesClosedReal,
      `медиана Росстата ${snapshot.medianTableCostRub} ₽`,
    ),
    row("Сводка", "Базовых продуктовых наборов (300 ₽)", snapshot.foodSetsEq, "наборов"),
    row(
      "Распределение взносов",
      "Медиана / Среднее взноса (₽)",
      `${formatCsvNumber(dist.median)} / ${formatCsvNumber(dist.mean)}`,
      `IQR: ${formatCsvNumber(dist.iqr)} · P90: ${formatCsvNumber(dist.p90)}`,
    ),
    row(
      "Контроль стабильности (SPC)",
      "Среднее периода / σ̂ I-MR (Шухарт)",
      `${formatCsvNumber(snapshot.spcSeries.mean)} / ${formatCsvNumber(snapshot.spcSeries.stdDev)}`,
      `UCL(+3σ): ${formatCsvNumber(snapshot.spcSeries.ucl3)} · аномалий: ${snapshot.spcSeries.anomalyCount}`,
    ),
    row(
      "3D-тамагочи",
      "Касания 3D-тамагочи (всего)",
      snapshot.tamagotchi.totalTouches,
      `визиты: ${snapshot.tamagotchi.visits} · уход: ${snapshot.tamagotchi.washCount} · готовка: ${snapshot.tamagotchi.cookCount} · добрые дела: ${snapshot.tamagotchi.deedsCompleted}`,
    ),
    row(
      "Игры и Школа покупок",
      "Сыграно партий в мини-игры",
      snapshot.gamesAndLearn.miniGamesPlayed,
      `побед: ${snapshot.gamesAndLearn.miniGamesWon} · Ревизор полки: ${snapshot.gamesAndLearn.shelfInspectorPlays}`,
    ),
    row(
      "Игры и Школа покупок",
      "Пройдено шагов Школы покупок",
      snapshot.gamesAndLearn.learnStepsCompleted,
      `модулей: ${snapshot.gamesAndLearn.learnModulesCompleted}`,
    ),
    row(
      "Антифрод и 152-ФЗ",
      "Динамических QR выпущено / погашено",
      `${snapshot.antifraud.qrIssued} / ${snapshot.antifraud.qrRedeemed}`,
      `410 Gone заблокировано: ${snapshot.antifraud.qrBlocked410}`,
    ),
    row(
      "Антифрод и 152-ФЗ",
      "Идемпотентных operationId / утечек ПДн",
      `${snapshot.antifraud.idempotentOpsProcessed} / ${snapshot.antifraud.piiViolationsCount}`,
      "0-PII (152-ФЗ)",
    ),
  ];

  for (const t of snapshot.donationTiers) {
    lines.push(
      row(
        "Уровень взноса",
        `${t.label} (${t.sublabel})`,
        t.amountRub,
        `операций: ${t.opsCount} (${formatCsvNumber(t.opsSharePct)}%) · доля сборов: ${formatCsvNumber(t.rubSharePct)}%`,
      ),
    );
  }
  for (const c of snapshot.chains) {
    lines.push(
      row(
        "Торговая сеть",
        c.label,
        c.amountRub,
        `операций: ${c.opsCount} · доля: ${formatCsvNumber(c.sharePct)}%`,
      ),
    );
  }
  for (const ch of snapshot.channels) {
    lines.push(
      row(
        "Канал пожертвования",
        ch.label,
        ch.amountRub,
        `операций: ${ch.opsCount} · доля: ${formatCsvNumber(ch.sharePct)}%`,
      ),
    );
  }
  for (const city of snapshot.topCities) {
    lines.push(
      row(
        "Город",
        city.cityName,
        city.amountRub,
        `семей: ${formatCsvNumber(city.familiesEq)} · операций: ${city.opsCount}`,
      ),
    );
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
