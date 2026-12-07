import type {
  AdminBucketUnit,
  AdminDateRange,
  AdminRangePreset,
  ResolvedAdminDateRange,
} from "./types";

export const MSK_OFFSET_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MIN_5_MS = 300_000;

export const ADMIN_RANGE_PRESETS: { id: AdminRangePreset; shortLabel: string; longLabel: string }[] = [
  { id: "1h", shortLabel: "1 ч", longLabel: "Последний час" },
  { id: "24h", shortLabel: "24 ч", longLabel: "24 часа (1 день)" },
  { id: "3d", shortLabel: "3 дн", longLabel: "3 дня" },
  { id: "7d", shortLabel: "7 дн", longLabel: "7 дней" },
  { id: "1m", shortLabel: "1 мес", longLabel: "Месяц (30 дн.)" },
  { id: "3m", shortLabel: "3 мес", longLabel: "3 месяца (90 дн.)" },
  { id: "6m", shortLabel: "6 мес", longLabel: "Полгода (180 дн.)" },
  { id: "9m", shortLabel: "9 мес", longLabel: "9 месяцев (270 дн.)" },
  { id: "1y", shortLabel: "1 год", longLabel: "Год (365 дн.)" },
];

const PRESET_DURATIONS_MS: Record<Exclude<AdminRangePreset, "custom">, number> = {
  "1h": HOUR_MS,
  "24h": DAY_MS,
  "3d": 3 * DAY_MS,
  "7d": 7 * DAY_MS,
  "1m": 30 * DAY_MS,
  "3m": 90 * DAY_MS,
  "6m": 180 * DAY_MS,
  "9m": 270 * DAY_MS,
  "1y": 365 * DAY_MS,
};

function isValidMskDateParts(year: number, month1: number, day: number): boolean {
  if (month1 < 1 || month1 > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
    return false;
  }
  const d = new Date(Date.UTC(year, month1 - 1, day, 12, 0, 0));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month1 - 1 && d.getUTCDate() === day;
}

/**
 * Разбирает время из реестра (DD.MM.YYYY[ HH:mm] в МСК UTC+3) или ISO-8601 в UTC epoch ms.
 * Невалидные календарные даты (например, "31.02.2026") отклоняются (возвращается null).
 */
export function parseAnalyticsTimestampMs(
  raw: string,
  endOfDayIfDateOnly = false,
): number | null {
  const s = String(raw || "").trim();
  if (!s) return null;

  const ruMatch = s.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ruMatch) {
    const day = Number(ruMatch[1]);
    const month1 = Number(ruMatch[2]);
    const year = Number(ruMatch[3]);
    if (!isValidMskDateParts(year, month1, day)) return null;
    const hasTime = ruMatch[4] !== undefined;
    const hh = hasTime ? Number(ruMatch[4]) : endOfDayIfDateOnly ? 23 : 0;
    const mm = hasTime ? Number(ruMatch[5]) : endOfDayIfDateOnly ? 59 : 0;
    const ss = ruMatch[6] !== undefined ? Number(ruMatch[6]) : endOfDayIfDateOnly && !hasTime ? 59 : 0;
    const msPart = endOfDayIfDateOnly && !hasTime ? 999 : 0;
    if (hh > 23 || mm > 59 || ss > 59) return null;
    return Date.UTC(year, month1 - 1, day, hh, mm, ss, msPart) - MSK_OFFSET_MS;
  }

  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month1 = Number(isoDateOnly[2]);
    const day = Number(isoDateOnly[3]);
    if (!isValidMskDateParts(year, month1, day)) return null;
    return endOfDayIfDateOnly
      ? Date.UTC(year, month1 - 1, day, 23, 59, 59, 999) - MSK_OFFSET_MS
      : Date.UTC(year, month1 - 1, day, 0, 0, 0, 0) - MSK_OFFSET_MS;
  }

  const isoLocal = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (isoLocal) {
    const year = Number(isoLocal[1]);
    const month1 = Number(isoLocal[2]);
    const day = Number(isoLocal[3]);
    if (!isValidMskDateParts(year, month1, day)) return null;
    const hh = Number(isoLocal[4]);
    const mm = Number(isoLocal[5]);
    const ss = Number(isoLocal[6] || "0");
    if (hh > 23 || mm > 59 || ss > 59) return null;
    return Date.UTC(year, month1 - 1, day, hh, mm, ss, 0) - MSK_OFFSET_MS;
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatMskDateInput(utcMs: number): string {
  const d = new Date(utcMs + MSK_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function formatMskDateRu(utcMs: number): string {
  const d = new Date(utcMs + MSK_OFFSET_MS);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

export function formatMskDateTimeShort(utcMs: number): string {
  const d = new Date(utcMs + MSK_OFFSET_MS);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function formatMskLedgerTimestamp(utcMs: number): string {
  const d = new Date(utcMs + MSK_OFFSET_MS);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function pickBucketUnit(spanMs: number): { unit: AdminBucketUnit; maWindow: number } {
  if (spanMs <= 3 * HOUR_MS) return { unit: "5m", maWindow: 6 };
  if (spanMs <= 48 * HOUR_MS) return { unit: "hour", maWindow: 6 };
  if (spanMs <= 45 * DAY_MS) return { unit: "day", maWindow: 7 };
  if (spanMs <= 200 * DAY_MS) return { unit: "week", maWindow: 4 };
  return { unit: "month", maWindow: 3 };
}

export function bucketUnitLabel(unit: AdminBucketUnit): string {
  switch (unit) {
    case "5m":
      return "₽ / 5 мин";
    case "hour":
      return "₽ / час";
    case "day":
      return "₽ / день";
    case "week":
      return "₽ / нед.";
    case "month":
      return "₽ / мес.";
  }
}

export function startOfBucketMs(utcMs: number, unit: AdminBucketUnit): number {
  const shifted = utcMs + MSK_OFFSET_MS;
  const d = new Date(shifted);
  switch (unit) {
    case "5m":
      return Math.floor(shifted / MIN_5_MS) * MIN_5_MS - MSK_OFFSET_MS;
    case "hour":
      return Math.floor(shifted / HOUR_MS) * HOUR_MS - MSK_OFFSET_MS;
    case "day":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - MSK_OFFSET_MS;
    case "week": {
      const dowMon0 = (d.getUTCDay() + 6) % 7;
      return (
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dowMon0) - MSK_OFFSET_MS
      );
    }
    case "month":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - MSK_OFFSET_MS;
  }
}

export function nextBucketStartMs(bucketStartUtcMs: number, unit: AdminBucketUnit): number {
  const d = new Date(bucketStartUtcMs + MSK_OFFSET_MS);
  switch (unit) {
    case "5m":
      return bucketStartUtcMs + MIN_5_MS;
    case "hour":
      return bucketStartUtcMs + HOUR_MS;
    case "day":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - MSK_OFFSET_MS;
    case "week":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 7) - MSK_OFFSET_MS;
    case "month":
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - MSK_OFFSET_MS;
  }
}

const RU_MONTH_SHORT = [
  "Янв",
  "Фев",
  "Мар",
  "Апр",
  "Май",
  "Июн",
  "Июл",
  "Авг",
  "Сен",
  "Окт",
  "Ноя",
  "Дек",
] as const;

export function formatBucketLabel(
  bucketStartUtcMs: number,
  unit: AdminBucketUnit,
  multiDayHours = false,
): string {
  const d = new Date(bucketStartUtcMs + MSK_OFFSET_MS);
  switch (unit) {
    case "5m":
      return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
    case "hour":
      return multiDayHours
        ? `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)} ${pad2(d.getUTCHours())}:00`
        : `${pad2(d.getUTCHours())}:00`;
    case "day":
    case "week":
      return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}`;
    case "month": {
      const mName = RU_MONTH_SHORT[d.getUTCMonth()] || pad2(d.getUTCMonth() + 1);
      return `${mName} ${String(d.getUTCFullYear()).slice(-2)}`;
    }
  }
}

export function resolveAdminDateRange(
  range: AdminDateRange | undefined,
  anchorMs: number,
  anchorSource: "now" | "latest_entry" | "custom",
): ResolvedAdminDateRange {
  const preset: AdminRangePreset = range?.preset ?? "1m";
  let fromMs: number;
  let toMs: number;
  let resolvedSource: "now" | "latest_entry" | "custom" = anchorSource;

  if (preset === "custom" && (range?.fromIso || range?.toIso)) {
    const parsedFrom = range?.fromIso ? parseAnalyticsTimestampMs(range.fromIso, false) : null;
    const parsedTo = range?.toIso ? parseAnalyticsTimestampMs(range.toIso, true) : null;
    const fallbackEnd = Date.UTC(
      new Date(anchorMs + MSK_OFFSET_MS).getUTCFullYear(),
      new Date(anchorMs + MSK_OFFSET_MS).getUTCMonth(),
      new Date(anchorMs + MSK_OFFSET_MS).getUTCDate(),
      23,
      59,
      59,
      999,
    ) - MSK_OFFSET_MS;

    let f = parsedFrom ?? fallbackEnd - 29 * DAY_MS - (DAY_MS - 1);
    let t = parsedTo ?? fallbackEnd;
    if (f > t) {
      const fDay = parseAnalyticsTimestampMs(formatMskDateInput(t), false) ?? t;
      const tDay = parseAnalyticsTimestampMs(formatMskDateInput(f), true) ?? f;
      f = fDay;
      t = tDay;
    }
    fromMs = f;
    toMs = t;
    resolvedSource = "custom";
  } else {
    const safePreset = preset === "custom" ? "1m" : preset;
    const dur = PRESET_DURATIONS_MS[safePreset];
    toMs = anchorMs;
    fromMs = anchorMs - dur;
  }

  const spanMs = Math.max(MIN_5_MS, toMs - fromMs);
  const { unit, maWindow } = pickBucketUnit(spanMs);
  const meta = ADMIN_RANGE_PRESETS.find((p) => p.id === preset);
  const label =
    preset === "custom"
      ? `${formatMskDateRu(fromMs)} — ${formatMskDateRu(toMs)} (МСК)`
      : `${meta?.longLabel ?? "Месяц"} (${formatMskDateRu(fromMs)} — ${formatMskDateRu(toMs)} МСК)`;

  return {
    preset,
    fromMs,
    toMs,
    fromIso: formatMskDateInput(fromMs),
    toIso: formatMskDateInput(toMs),
    anchorMs,
    anchorSource: resolvedSource,
    bucketUnit: unit,
    maWindow,
    label,
  };
}
