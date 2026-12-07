import { REGIONS_DATASET } from "./pricing";
import { getPartnerById, PARTNERS_CONFIG, type PartnerConfig } from "../data/partners";

export const CARD_LINK_STORAGE_KEY = "x5.cardLink.demo";
export const CARD_LINK_SALT_STORAGE_KEY = "x5.cardLink.demoSalt";
/**
 * Соль по умолчанию используется только для воспроизводимых unit-тестов.
 * В браузерном демо применяется случайная соль на устройство (`getOrCreateDeviceDemoSalt`),
 * а в продакшене привязка выполняется строго через официальный X5 ID OAuth и серверный HMAC-токен (152-ФЗ).
 */
export const CARD_HASH_DEFAULT_SALT = "x5-vyruchaem-demo-salt-v1";

export function getOrCreateDeviceDemoSalt(): string {
  try {
    if (typeof localStorage !== "undefined") {
      const existing = localStorage.getItem(CARD_LINK_SALT_STORAGE_KEY);
      if (existing && existing.length >= 16) return existing;
    }
    const buf = new Uint8Array(16);
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(buf);
    } else {
      for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
    }
    const fresh = Array.from(buf)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CARD_LINK_SALT_STORAGE_KEY, fresh);
    }
    return fresh;
  } catch {
    return CARD_HASH_DEFAULT_SALT;
  }
}

export interface LinkedCardRecord {
  partnerId: string;
  partnerName: string;
  /** Отображаемая маска (например, +7 *** ***-**-12). Исходный номер нигде не хранится. */
  masked: string;
  /** SHA-256 хеш (hex) от нормализованного номера с солью */
  hashHex: string;
  linkedAt: string;
  simulatedChecksCount: number;
  totalSimulatedCharityRub: number;
}

export interface SimulatedReceiptItem {
  id: string;
  name: string;
  unit: string;
  priceRub: number;
}

export interface SimulatedReceipt {
  partnerId: string;
  partnerName: string;
  items: SimulatedReceiptItem[];
  checkTotalRub: number;
  charityPercent: number;
  charityRub: number;
  createdAt: string;
}

/**
 * Извлекает только цифры из введённого телефона или номера карты.
 */
export function normalizeIdentifier(raw: string): string {
  const digits = String(raw || "").replace(/\D+/g, "");
  // Приводим российский 11-значный номер на 8 к формату 7XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith("8")) {
    return "7" + digits.slice(1);
  }
  if (digits.length === 10 && digits.startsWith("9")) {
    return "7" + digits;
  }
  return digits;
}

/**
 * Проверяет минимальную валидность (телефон РФ 10–11 цифр или карта лояльности 8–19 цифр).
 */
export function isValidCardOrPhone(raw: string): boolean {
  const digits = normalizeIdentifier(raw);
  return digits.length >= 8 && digits.length <= 19;
}

/**
 * Возвращает строго замаскированное представление номера.
 * - Российский телефон (11 цифр на 7) -> "+7 *** ***-**-12"
 * - Карта лояльности / иной номер -> "**** **** **12" (видны только последние 2 цифры)
 */
export function maskCardOrPhone(raw: string): string {
  const digits = normalizeIdentifier(raw);
  if (digits.length < 4) return "***";
  const last2 = digits.slice(-2);
  if (digits.length === 11 && digits.startsWith("7")) {
    return `+7 *** ***-**-${last2}`;
  }
  return `**** **** **${last2}`;
}

/**
 * Вычисляет SHA-256 (hex) от нормализованного идентификатора с солью через Web Crypto API.
 */
export async function hashIdentifierSha256(
  raw: string,
  salt = CARD_HASH_DEFAULT_SALT,
): Promise<string> {
  const normalized = normalizeIdentifier(raw);
  const payload = `${salt}:${normalized}`;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) недоступен в текущем окружении");
  }
  const bytes = new TextEncoder().encode(payload);
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Расчёт суммы зачисления в фонд по настраиваемому конфигу партнёра.
 */
export function calculateCharityAccrual(
  checkTotalRub: number,
  partner: PartnerConfig,
): number {
  if (!partner.participates) return 0;
  if (!Number.isFinite(checkTotalRub) || checkTotalRub <= 0) return 0;
  if (!Number.isFinite(partner.charityPercent) || partner.charityPercent <= 0) return 0;

  const pctAmount = Math.round((checkTotalRub * partner.charityPercent) / 100);
  const minRub = Math.max(0, Math.round(partner.minCharityRub || 0));
  return Math.min(Math.round(checkTotalRub), Math.max(minRub, pctAmount));
}

/**
 * Генерирует условный демо-чек из каталога продуктов и рассчитывает зачисление в фонд.
 */
export function generateSimulatedReceipt(
  partner: PartnerConfig,
  seed?: number,
): SimulatedReceipt {
  const catalog = REGIONS_DATASET.products;
  let state = typeof seed === "number" ? (seed >>> 0) : (Date.now() & 0xffffffff) >>> 0;
  const nextRand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  const count = 3 + Math.floor(nextRand() * 3); // 3..5 позиций
  const picked = new Set<number>();
  const items: SimulatedReceiptItem[] = [];
  let attempts = 0;
  while (items.length < count && attempts < 40 && picked.size < catalog.length) {
    attempts++;
    const idx = Math.floor(nextRand() * catalog.length);
    if (picked.has(idx)) continue;
    picked.add(idx);
    const p = catalog[idx];
    const variance = 0.94 + nextRand() * 0.14;
    items.push({
      id: p.id,
      name: p.name,
      unit: p.unit,
      priceRub: Math.max(25, Math.round(p.basePrice * variance)),
    });
  }

  const checkTotalRub = items.reduce((s, it) => s + it.priceRub, 0);
  const charityRub = calculateCharityAccrual(checkTotalRub, partner);

  return {
    partnerId: partner.id,
    partnerName: partner.name,
    items,
    checkTotalRub,
    charityPercent: partner.charityPercent,
    charityRub,
    createdAt: new Date().toISOString(),
  };
}

export function loadLinkedCard(): LinkedCardRecord | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(CARD_LINK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LinkedCardRecord>;
    if (!parsed || typeof parsed.hashHex !== "string" || typeof parsed.masked !== "string") {
      return null;
    }
    const partner = getPartnerById(String(parsed.partnerId || "")) || PARTNERS_CONFIG[0];
    return {
      partnerId: partner.id,
      partnerName: partner.name,
      masked: parsed.masked,
      hashHex: parsed.hashHex,
      linkedAt: String(parsed.linkedAt || new Date().toISOString()),
      simulatedChecksCount: Number(parsed.simulatedChecksCount || 0),
      totalSimulatedCharityRub: Number(parsed.totalSimulatedCharityRub || 0),
    };
  } catch {
    return null;
  }
}

export function saveLinkedCard(record: LinkedCardRecord | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (!record) {
      localStorage.removeItem(CARD_LINK_STORAGE_KEY);
      return;
    }
    // Явно сохраняем только безопасные поля — никакого исходного номера карты или телефона
    const safe: LinkedCardRecord = {
      partnerId: record.partnerId,
      partnerName: record.partnerName,
      masked: record.masked,
      hashHex: record.hashHex,
      linkedAt: record.linkedAt,
      simulatedChecksCount: record.simulatedChecksCount,
      totalSimulatedCharityRub: record.totalSimulatedCharityRub,
    };
    localStorage.setItem(CARD_LINK_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // ignore storage errors
  }
}

export async function linkCardDemo(
  partnerId: string,
  rawIdentifier: string,
): Promise<LinkedCardRecord> {
  const partner = getPartnerById(partnerId);
  if (!partner) throw new Error("Неизвестная сеть-партнёр");
  if (!partner.participates) {
    throw new Error(`Сеть «${partner.name}» пока не подключена к демо-акции`);
  }
  if (!isValidCardOrPhone(rawIdentifier)) {
    throw new Error("Введите корректный телефон (+7 9XX ...) или номер карты (от 8 цифр)");
  }
  const masked = maskCardOrPhone(rawIdentifier);
  const hashHex = await hashIdentifierSha256(rawIdentifier, getOrCreateDeviceDemoSalt());
  const record: LinkedCardRecord = {
    partnerId: partner.id,
    partnerName: partner.name,
    masked,
    hashHex,
    linkedAt: new Date().toISOString(),
    simulatedChecksCount: 0,
    totalSimulatedCharityRub: 0,
  };
  saveLinkedCard(record);
  return record;
}
