/**
 * Антифрод-модель динамических одноразовых QR-токенов (демо-превью клиента + контракт бэкенда X5).
 * Каждый демо-QR на любую сумму уникален (48-битный CSPRNG jti вида X5Q-XXXX-XXXX-XXXX), живёт ограниченное время (TTL, по умолчанию 8 ч / до 24 ч)
 * и гасится строго 1 раз. В продакшне используется 128-битный серверный UUIDv4, токен подписывает (HMAC-SHA256/JWS) и гасит только сервер X5.
 */

export const QR_TTL_PRESETS_SEC = [
  { seconds: 28_800, label: "8 ч", desc: "На весь день похода в магазин" },
  { seconds: 86_400, label: "24 ч", desc: "Сутки (стандартный TTL сертификата)" },
  { seconds: 60, label: "1 мин", desc: "Быстрый тест протухания" },
] as const;

export const DEFAULT_QR_TTL_SECONDS = 28_800; // 8 hours
export const MIN_QR_TTL_SECONDS = 60;
export const MAX_QR_TTL_SECONDS = 86_400; // 24 hours

export type QrTokenStatus = "active" | "expired" | "redeemed" | "revoked";

export interface DemoQrToken {
  jti: string;
  amountRub: number;
  regionId: string;
  issuedAtMs: number;
  expiresAtMs: number;
  issuedAtIso: string;
  expiresAtIso: string;
  ttlSeconds: number;
  singleUse: true;
  status: "active" | "redeemed" | "revoked";
  redeemedAtIso?: string;
  revokedPreviousJti?: string;
  signature?: string;
}

export interface QrRedeemResult {
  ok: boolean;
  httpStatus: 200 | 410;
  code: "REDEEMED" | "TOKEN_EXPIRED" | "TOKEN_ALREADY_USED" | "TOKEN_REVOKED";
  message: string;
  redeemedAtIso?: string;
}

function generateCsprngJti(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `X5Q-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function clampQrTtlSeconds(ttlSeconds: number): number {
  if (!Number.isFinite(ttlSeconds)) return DEFAULT_QR_TTL_SECONDS;
  return Math.max(MIN_QR_TTL_SECONDS, Math.min(MAX_QR_TTL_SECONDS, Math.round(ttlSeconds)));
}

export function clampQrAmountRub(amountRub: number): number {
  if (!Number.isFinite(amountRub)) return 1000;
  return Math.max(1, Math.min(500_000, Math.round(amountRub)));
}

export function issueDemoQrToken(params: {
  amountRub: number;
  regionId: string;
  ttlSeconds?: number;
  previousToken?: DemoQrToken | null;
  nowMs?: number;
}): DemoQrToken {
  const nowMs = params.nowMs ?? Date.now();
  const ttlSeconds = clampQrTtlSeconds(params.ttlSeconds ?? DEFAULT_QR_TTL_SECONDS);
  const amountRub = clampQrAmountRub(params.amountRub);
  const safeRegion = String(params.regionId || "mow").replace(/[^a-z0-9_-]/gi, "").slice(0, 12) || "mow";

  let revokedPreviousJti: string | undefined;
  if (params.previousToken && params.previousToken.status === "active") {
    params.previousToken.status = "revoked";
    revokedPreviousJti = params.previousToken.jti;
  }

  const expiresAtMs = nowMs + ttlSeconds * 1000;
  return {
    jti: generateCsprngJti(),
    amountRub,
    regionId: safeRegion,
    issuedAtMs: nowMs,
    expiresAtMs,
    issuedAtIso: new Date(nowMs).toISOString(),
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    ttlSeconds,
    singleUse: true,
    status: "active",
    revokedPreviousJti,
  };
}

export function getQrTokenRemainingMs(token: DemoQrToken, nowMs = Date.now()): number {
  return Math.max(0, token.expiresAtMs - nowMs);
}

export function getQrTokenStatus(token: DemoQrToken, nowMs = Date.now()): QrTokenStatus {
  if (token.status === "redeemed") return "redeemed";
  if (token.status === "revoked") return "revoked";
  if (nowMs >= token.expiresAtMs) return "expired";
  return "active";
}

export function isQrTokenExpired(token: DemoQrToken, nowMs = Date.now()): boolean {
  return getQrTokenStatus(token, nowMs) === "expired";
}

export function redeemDemoQrToken(token: DemoQrToken, nowMs = Date.now()): QrRedeemResult {
  const current = getQrTokenStatus(token, nowMs);
  if (current === "redeemed") {
    return {
      ok: false,
      httpStatus: 410,
      code: "TOKEN_ALREADY_USED",
      message: "410 Gone: QR уже был погашен ранее — повторное списание невозможно.",
    };
  }
  if (current === "revoked") {
    return {
      ok: false,
      httpStatus: 410,
      code: "TOKEN_REVOKED",
      message: "410 Gone: QR отозван при перевыпуске нового токена.",
    };
  }
  if (current === "expired") {
    return {
      ok: false,
      httpStatus: 410,
      code: "TOKEN_EXPIRED",
      message: "410 Gone: срок действия QR истёк — выпустите новый уникальный токен.",
    };
  }
  const redeemedAtIso = new Date(nowMs).toISOString();
  token.status = "redeemed";
  token.redeemedAtIso = redeemedAtIso;
  return {
    ok: true,
    httpStatus: 200,
    code: "REDEEMED",
    message: `Демо-списание ${token.amountRub.toLocaleString("ru-RU")} ₽ выполнено (1 раз). Повторный скан теперь будет отклонён.`,
    redeemedAtIso,
  };
}

export function encodeDemoQrPayload(token: DemoQrToken): string {
  return `X5-DEMO-PREVIEW|JTI:${token.jti}|AMT:${token.amountRub}|REG:${token.regionId}|TTL:${token.ttlSeconds}|EXP:${token.expiresAtIso}|SERVER_SIG_REQUIRED`;
}

export function formatTtlCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function parsePersistedDemoQrToken(raw: string | null | undefined): DemoQrToken | null {
  if (!raw || typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.jti !== "string" || !/^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(parsed.jti)) {
      return null;
    }
    const amountRub = Number(parsed.amountRub);
    const issuedAtMs = Number(parsed.issuedAtMs);
    const expiresAtMs = Number(parsed.expiresAtMs);
    const ttlSeconds = Number(parsed.ttlSeconds);
    if (
      !Number.isFinite(amountRub) ||
      amountRub < 1 ||
      amountRub > 500_000 ||
      !Number.isFinite(issuedAtMs) ||
      !Number.isFinite(expiresAtMs) ||
      !Number.isFinite(ttlSeconds) ||
      ttlSeconds < MIN_QR_TTL_SECONDS ||
      ttlSeconds > MAX_QR_TTL_SECONDS
    ) {
      return null;
    }
    if (
      typeof parsed.regionId !== "string" ||
      !/^[a-z0-9_-]{1,12}$/i.test(parsed.regionId) ||
      typeof parsed.issuedAtIso !== "string" ||
      typeof parsed.expiresAtIso !== "string" ||
      parsed.singleUse !== true ||
      (parsed.status !== "active" && parsed.status !== "redeemed" && parsed.status !== "revoked")
    ) {
      return null;
    }
    return {
      jti: parsed.jti,
      amountRub: Math.round(amountRub),
      regionId: parsed.regionId,
      issuedAtMs,
      expiresAtMs,
      issuedAtIso: parsed.issuedAtIso.slice(0, 40),
      expiresAtIso: parsed.expiresAtIso.slice(0, 40),
      ttlSeconds: Math.round(ttlSeconds),
      singleUse: true,
      status: parsed.status,
      redeemedAtIso: typeof parsed.redeemedAtIso === "string" ? parsed.redeemedAtIso.slice(0, 40) : undefined,
      revokedPreviousJti:
        typeof parsed.revokedPreviousJti === "string" &&
        /^X5Q-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(parsed.revokedPreviousJti)
          ? parsed.revokedPreviousJti
          : undefined,
      signature:
        typeof parsed.signature === "string" && /^[A-Za-z0-9_.-]{4,64}$/.test(parsed.signature)
          ? parsed.signature
          : undefined,
    };
  } catch {
    return null;
  }
}
