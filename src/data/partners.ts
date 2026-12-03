import type { X5Chain } from "../core/types";

export interface PartnerConfig {
  id: string;
  name: string;
  shortName: string;
  /** Участвует ли сеть в текущей демо-акции автоначисления */
  participates: boolean;
  /** Процент от суммы симулированного чека, направляемый в фонд (настраиваемо) */
  charityPercent: number;
  /** Минимальное зачисление при активном чеке (₽) */
  minCharityRub: number;
  /** Привязка к внутренней сети движка X5 (null для будущих внешних партнёров) */
  chainCode: X5Chain | null;
  /** Подсказка формата ввода для пользователя */
  inputHint: string;
  /** Краткое пояснение роли сети */
  note: string;
}

export const DEMO_CONDITIONS_DISCLAIMER =
  "Условный параметр демо-режима; реальные условия определяются соглашением с сетью.";

/**
 * Расширяемый реестр сетей-партнёров для демо-режима автоподтягивания чеков.
 * Новые сети подключаются добавлением записи в этот массив без правки логики расчёта.
 */
export const PARTNERS_CONFIG: readonly PartnerConfig[] = [
  {
    id: "5ka",
    name: "Пятёрочка",
    shortName: "Пятёрочка",
    participates: true,
    charityPercent: 1.0,
    minCharityRub: 5,
    chainCode: "5ka",
    inputHint: "Телефон X5 Клуба (+7 9XX ...) или номер карты",
    note: `1% — ${DEMO_CONDITIONS_DISCLAIMER.toLowerCase()}`,
  },
  {
    id: "perekrestok",
    name: "Перекрёсток",
    shortName: "Перекрёсток",
    participates: true,
    charityPercent: 1.0,
    minCharityRub: 5,
    chainCode: "perekrestok",
    inputHint: "Телефон X5 Клуба (+7 9XX ...) или номер карты",
    note: `1% — ${DEMO_CONDITIONS_DISCLAIMER.toLowerCase()}`,
  },
  {
    id: "chizhik",
    name: "Чижик",
    shortName: "Чижик",
    participates: true,
    charityPercent: 1.0,
    minCharityRub: 5,
    chainCode: "chizhik",
    inputHint: "Телефон (+7 9XX ...) или номер карты лояльности",
    note: `1% — ${DEMO_CONDITIONS_DISCLAIMER.toLowerCase()}`,
  },
];

export function getPartnerById(partnerId: string): PartnerConfig | undefined {
  return PARTNERS_CONFIG.find((p) => p.id === partnerId);
}

export function getActivePartners(): PartnerConfig[] {
  return PARTNERS_CONFIG.filter((p) => p.participates);
}
