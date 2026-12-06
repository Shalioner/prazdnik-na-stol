/**
 * Доменная модель 3 равноправных каналов выдачи сертификата («Смартфон / X5 Клуб «Апельсин»»,
 * «Кнопочный телефон (SMS)», «Бумажная памятка A4») и несгораемого остатка.
 *
 * Инвариант 152-ФЗ / 0-PII: модуль НЕ принимает, не хранит и не логирует реальные номера телефонов
 * или ФИО. В статическом демо для SMS-экрана используется только синтетическая маска `+7 900 ***-**-12`;
 * в продакшне отправку SMS выполняет серверный шлюз X5 ID / НКО (оператора ПДн) по обезличенному ID ваучера.
 */

export type CertificateDeliveryChannel = "checklist" | "token" | "sms";

export const DEMO_SYNTHETIC_PHONE_MASK = "+7 555 ***-**-55";
export const DEMO_HOTLINE_MASK = "8-800-555-55-55 (ДЕМО)";
export const PYATEROCHKA_HOTLINE = DEMO_HOTLINE_MASK;
export const DEFAULT_DEMO_VOUCHER_CODE = "5555-5555";

export interface DemoPurchaseRecord {
  amountRub: number;
  remainingAfterRub: number;
  label: string;
}

export interface DemoCertificateWallet {
  voucherCode: string;
  nominalRub: number;
  totalCreditedRub: number;
  spentRub: number;
  remainingRub: number;
  combinedCertificatesCount: number;
  purchases: DemoPurchaseRecord[];
}

export interface PushbuttonSmsMessage {
  id: string;
  sender: string;
  timeLabel: string;
  text: string;
  kind: "issue" | "purchase" | "combine";
}

function clampCertificateRub(raw: number, fallback = 5000): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(100, Math.min(500_000, Math.round(raw)));
}

/**
 * Генерирует синтетический 8-значный демо-код ваучера для кассира формата 5555-XXXX (без ПДн).
 */
export function generateVoucherCode8(): string {
  const digits: number[] = [];
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i += 1) digits.push(bytes[i] % 10);
  } else {
    for (let i = 0; i < 4; i += 1) digits.push(Math.floor(Math.random() * 10));
  }
  return `5555-${digits.join("")}`;
}

/**
 * Инициализирует демо-кошелёк сертификата с несгораемым балансом.
 */
export function createDemoCertificateWallet(
  nominalRub: number,
  voucherCode = DEFAULT_DEMO_VOUCHER_CODE,
): DemoCertificateWallet {
  const safeNominal = clampCertificateRub(nominalRub, 5000);
  const safeCode = /^\d{4}-\d{4}$/.test(voucherCode) ? voucherCode : DEFAULT_DEMO_VOUCHER_CODE;
  return {
    voucherCode: safeCode,
    nominalRub: safeNominal,
    totalCreditedRub: safeNominal,
    spentRub: 0,
    remainingRub: safeNominal,
    combinedCertificatesCount: 1,
    purchases: [],
  };
}

/**
 * Подбирает показательную сумму частичной покупки: на 5 000 ₽ -> 4 990 ₽,
 * чтобы наглядно показать, что оставшиеся 10 ₽ не сгорают.
 */
export function suggestDemoPartialSpendRub(remainingRub: number): number {
  const safe = Math.max(0, Math.round(Number(remainingRub) || 0));
  if (safe === 5000) return 4990;
  if (safe > 100) return safe - 10;
  if (safe > 10) return safe - 5;
  return safe;
}

/**
 * Проводит частичное списание по сертификату: остаток НЕ сгорает и сохраняется на балансе.
 */
export function applyDemoPartialPurchase(
  wallet: DemoCertificateWallet,
  requestedSpendRub?: number,
): {
  ok: boolean;
  wallet: DemoCertificateWallet;
  spentNowRub: number;
  smsText: string;
} {
  if (wallet.remainingRub <= 0) {
    return {
      ok: false,
      wallet,
      spentNowRub: 0,
      smsText: "Баланс сертификата 0 ₽ — при поступлении следующего сертификата счёт пополнится.",
    };
  }
  const desired =
    requestedSpendRub !== undefined && Number.isFinite(requestedSpendRub)
      ? Math.round(requestedSpendRub)
      : suggestDemoPartialSpendRub(wallet.remainingRub);
  const spend = Math.max(1, Math.min(wallet.remainingRub, desired));
  const nextRemaining = wallet.remainingRub - spend;
  const nextSpent = wallet.spentRub + spend;
  const purchase: DemoPurchaseRecord = {
    amountRub: spend,
    remainingAfterRub: nextRemaining,
    label: `Покупка #${wallet.purchases.length + 1}`,
  };
  const nextWallet: DemoCertificateWallet = {
    ...wallet,
    spentRub: nextSpent,
    remainingRub: nextRemaining,
    purchases: [...wallet.purchases, purchase],
  };
  const smsText =
    nextRemaining > 0
      ? `Покупка ${spend.toLocaleString("ru-RU")} ₽. Остаток ${nextRemaining.toLocaleString("ru-RU")} ₽ НЕ сгорает — остался на счёте на следующий визит или сложится с новым сертификатом.`
      : `Покупка ${spend.toLocaleString("ru-RU")} ₽. Баланс сертификата полностью использован (0 ₽).`;
  return {
    ok: true,
    wallet: nextWallet,
    spentNowRub: spend,
    smsText,
  };
}

/**
 * Складывает несгораемый остаток со следующим сертификатом (например, 10 ₽ + 5 000 ₽ = 5 010 ₽).
 */
export function combineWalletWithNextCertificate(
  wallet: DemoCertificateWallet,
  nextNominalRub = 5000,
): {
  wallet: DemoCertificateWallet;
  addedRub: number;
  smsText: string;
} {
  const addedRub = clampCertificateRub(nextNominalRub, 5000);
  const nextRemaining = wallet.remainingRub + addedRub;
  const nextTotalCredited = wallet.totalCreditedRub + addedRub;
  const nextWallet: DemoCertificateWallet = {
    ...wallet,
    totalCreditedRub: nextTotalCredited,
    remainingRub: nextRemaining,
    combinedCertificatesCount: wallet.combinedCertificatesCount + 1,
  };
  const smsText = `Добавлен сертификат +${addedRub.toLocaleString("ru-RU")} ₽! Несгораемый остаток перенесён и сложен: доступно ${nextRemaining.toLocaleString("ru-RU")} ₽ (код ${wallet.voucherCode}).`;
  return {
    wallet: nextWallet,
    addedRub,
    smsText,
  };
}

/**
 * Обезличенная проверка маски телефона для демо SMS-ленты: реальные номера сбрасываются на синтетическую маску.
 */
export function sanitizeDemoPhoneMask(phoneMask?: string): string {
  const s = String(phoneMask || "").trim();
  return /^\+7\s555\s\*{3}-\*{2}-\d{2}$/.test(s) ? s : DEMO_SYNTHETIC_PHONE_MASK;
}

/**
 * Генерирует цепочку SMS для экрана кнопочного телефона (без интернета и смартфона, строго 0-PII).
 */
export function buildPushbuttonSmsMessages(
  wallet: DemoCertificateWallet,
  phoneMask = DEMO_SYNTHETIC_PHONE_MASK,
): PushbuttonSmsMessage[] {
  const safeMask = sanitizeDemoPhoneMask(phoneMask);
  const messages: PushbuttonSmsMessage[] = [
    {
      id: "sms_issue",
      sender: `ДЕМО · Выручаем (${safeMask})`,
      timeLabel: "09:15",
      kind: "issue",
      text: `[ДЕМО-ПРИМЕР] Сертификат «Праздник на стол» ${wallet.nominalRub.toLocaleString("ru-RU")} ₽ активен. Код кассиру: ${wallet.voucherCode}. Алкоголь/табак отключены. Остаток НЕ сгорает! Линия баланса: ${DEMO_HOTLINE_MASK}.`,
    },
  ];

  wallet.purchases.forEach((p, idx) => {
    const remStr =
      p.remainingAfterRub > 0
        ? `Остаток ${p.remainingAfterRub.toLocaleString("ru-RU")} ₽ НЕ сгорает — перенесён на след. покупку или к новому сертификату.`
        : "Номинал использован полностью (0 ₽).";
    messages.push({
      id: `sms_buy_${idx + 1}`,
      sender: "ДЕМО · Чек",
      timeLabel: `14:${String(20 + idx * 5).padStart(2, "0")}`,
      kind: "purchase",
      text: `[ДЕМО-ПРИМЕР] Покупка ${p.amountRub.toLocaleString("ru-RU")} ₽. ${remStr}`,
    });
  });

  if (wallet.combinedCertificatesCount > 1) {
    messages.push({
      id: "sms_combine",
      sender: "ДЕМО · Баланс",
      timeLabel: "18:05",
      kind: "combine",
      text: `[ДЕМО-ПРИМЕР] Зачислен ещё сертификат! Остаток сложен: на счёте ${wallet.remainingRub.toLocaleString("ru-RU")} ₽ (код ${wallet.voucherCode}).`,
    });
  }

  return messages;
}
