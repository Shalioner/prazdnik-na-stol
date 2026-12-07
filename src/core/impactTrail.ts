import { INITIAL_COMMUNITIES } from "../data/campaigns";
import { RUSSIAN_SETTLEMENTS } from "../data/settlements";
import { buildHolidayBasket, calcItemPrice, getRegionById, REGIONS_DATASET } from "./pricing";
import type {
  CharityLedgerEntry,
  DietProfile,
  ImpactCategoryBreakdown,
  ImpactPurchasedItem,
  ImpactStatus,
  ImpactTrailRecord,
  ImpactTrailSummary,
} from "./types";

const IMPACT_STATUS_LABELS: Record<ImpactStatus, string> = {
  pooled: "В пуле сбора",
  issued: "Сертификат выдан семье",
  redeemed: "Погашен на кассе ✓ (воспользовались)",
};

const RECIPIENT_ARCHETYPES: Record<DietProfile["household"], string[]> = {
  family_kids: [
    "Семья с 2 детьми",
    "Многодетная семья (3 детей)",
    "Мама с ребёнком",
    "Семья с детьми",
  ],
  elderly: ["Пожилая пара", "Одинокий пенсионер"],
  couple: ["Молодая семья", "Выпускник детского дома"],
};

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeCityKey(str: string): string {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/^(?:г\.|с\.|пгт|пос\.|ст\.|д\.)\s+/i, "")
    .trim();
}

function resolveRegionContext(entry: CharityLedgerEntry): {
  regionId: string;
  locationLabel: string;
  regionCode3: string;
} {
  if (entry.regionId) {
    const known = REGIONS_DATASET.regions.find((r) => r.id === entry.regionId);
    if (known) {
      const code = known.id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "X");
      return { regionId: known.id, locationLabel: known.name, regionCode3: code };
    }
  }

  const cityKey = normalizeCityKey(entry.cityName || "");
  if (cityKey) {
    const stl = RUSSIAN_SETTLEMENTS.find(
      (s) =>
        normalizeCityKey(s.name) === cityKey ||
        normalizeCityKey(s.name).startsWith(cityKey) ||
        normalizeCityKey(s.regionName) === cityKey,
    );
    if (stl) {
      const reg = getRegionById(stl.regionId);
      // k-анонимность (152-ФЗ): малые города и сёла обобщаются до уровня субъекта РФ
      const loc =
        stl.settlement === "village" || stl.settlement === "town"
          ? reg.name
          : stl.name;
      const code = reg.id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "X");
      return { regionId: reg.id, locationLabel: loc, regionCode3: code };
    }

    const comm = INITIAL_COMMUNITIES.find((c) => normalizeCityKey(c.name) === cityKey);
    if (comm) {
      const reg = getRegionById(comm.regionId);
      const code = reg.id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "X");
      return {
        regionId: reg.id,
        locationLabel: comm.tier === "small" ? reg.name : `г. ${comm.name}`,
        regionCode3: code,
      };
    }

    const directReg = REGIONS_DATASET.regions.find((r) =>
      normalizeCityKey(r.name).includes(cityKey),
    );
    if (directReg) {
      const code = directReg.id.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "X");
      return { regionId: directReg.id, locationLabel: directReg.name, regionCode3: code };
    }
  }

  return { regionId: "mow", locationLabel: "г. Москва", regionCode3: "MOW" };
}

function resolveDefaultStatus(entry: CharityLedgerEntry): ImpactStatus {
  if (entry.receiptHash === "X5D-4N8R-3L") return "redeemed";
  if (entry.receiptHash === "X5D-7K2M-9P") return "issued";

  const amount = Number(entry.amountRub || 0);
  if (amount > 0 && amount < 300) {
    return "pooled";
  }
  if (entry.demo) {
    return "issued";
  }
  const h = fnv1aHash(`${entry.receiptHash}|${entry.date}|${amount}`) % 100;
  if (h < 55) return "redeemed";
  if (h < 85) return "issued";
  return amount < 500 ? "pooled" : "issued";
}

export function resolveEffectiveImpactStatus(
  entry: CharityLedgerEntry,
  overrideStatus?: ImpactStatus,
): ImpactStatus {
  if (overrideStatus === "pooled" || overrideStatus === "issued" || overrideStatus === "redeemed") {
    return overrideStatus;
  }
  if (entry.demo && entry.receiptHash !== "X5D-4N8R-3L" && entry.receiptHash !== "X5D-7K2M-9P") {
    return "issued";
  }
  // Для новых пользовательских микро-округлений (<300 ₽) честно начинаем с «В пуле сбора»
  if (Number(entry.amountRub || 0) < 300) {
    return "pooled";
  }
  return entry.receiptHash.startsWith("X5D-P") || entry.receiptHash.startsWith("X5D-C") || entry.receiptHash.startsWith("X5D-KZ") || entry.receiptHash.startsWith("X5D-YA") || entry.receiptHash.startsWith("X5D-MR")
    ? resolveDefaultStatus(entry)
    : "issued";
}

function resolveRecipientProfile(entry: CharityLedgerEntry, seed: number): {
  household: DietProfile["household"];
  recipientLabel: string;
  dietNote: string;
} {
  const s = String(entry.source || "");
  if (entry.household === "elderly" || /пожил|старш/i.test(s)) {
    const list = RECIPIENT_ARCHETYPES.elderly;
    return {
      household: "elderly",
      recipientLabel: list[seed % list.length],
      dietNote: "Щадящий набор без лишнего сахара",
    };
  }
  if (entry.household === "couple" || /будущ|молод|выпуск/i.test(s)) {
    const list = RECIPIENT_ARCHETYPES.couple;
    return {
      household: "couple",
      recipientLabel: list[seed % list.length],
      dietNote: "Базовый набор (приготовление без духовки)",
    };
  }
  if (/подарок семье|адресный/i.test(s)) {
    return {
      household: "family_kids",
      recipientLabel: "Адресный сертификат семье",
      dietNote: "Баланс белка и овощей по МР 2.3.1.0253-21",
    };
  }
  const list = RECIPIENT_ARCHETYPES.family_kids;
  return {
    household: "family_kids",
    recipientLabel: list[seed % list.length],
    dietNote: /молоч/i.test(s)
      ? "Акцент на молочные продукты и завтрак"
      : /овощ/i.test(s)
        ? "Свежие овощи и базовый рацион"
        : "Сбалансированный семейный стол (МР 2.3.1.0253-21)",
  };
}

export function buildImpactSummary(
  entry: CharityLedgerEntry,
  overrideStatus?: ImpactStatus,
  medianTableCostRub = 4859,
): ImpactTrailSummary {
  const { regionId, locationLabel, regionCode3 } = resolveRegionContext(entry);
  const seed = fnv1aHash(`${entry.receiptHash}|${regionId}`);
  const caseNum4 = String(100 + (seed % 8900)).padStart(4, "0");
  const caseCode = `X5F-${regionCode3}-${caseNum4}`;
  const status =
    overrideStatus ??
    (entry.receiptHash === "X5D-4N8R-3L"
      ? "redeemed"
      : entry.receiptHash === "X5D-7K2M-9P"
        ? "issued"
        : resolveEffectiveImpactStatus(entry, overrideStatus));

  const amount = Math.max(1, Number(entry.amountRub || 0));
  const isPooledContribution = amount < 300;
  const basketBudgetRub = isPooledContribution
    ? Math.max(1000, Math.round(medianTableCostRub || 5000))
    : Math.min(5000, Math.max(300, Math.round(amount)));
  const poolSharePct = isPooledContribution
    ? Number(Math.min(100, (amount / Math.max(1, basketBudgetRub)) * 100).toFixed(2))
    : 100;
  const { recipientLabel } = resolveRecipientProfile(entry, seed);

  return {
    receiptHash: entry.receiptHash,
    caseCode,
    status,
    statusLabel: IMPACT_STATUS_LABELS[status],
    recipientLabel,
    locationLabel,
    regionId,
    isPooledContribution,
    poolSharePct,
    basketBudgetRub,
    isDemoModel: true,
  };
}

/**
 * Детерминированный 0-PII «Трек помощи» по реальным ценам Росстата (октябрь 2026) без обращения
 * к внешним API и без хранения ПДн в X5State.
 */
export function buildImpactTrail(
  entry: CharityLedgerEntry,
  overrideStatus?: ImpactStatus,
  medianTableCostRub = 4859,
): ImpactTrailRecord {
  const summary = buildImpactSummary(entry, overrideStatus, medianTableCostRub);
  const seed = fnv1aHash(`${entry.receiptHash}|${summary.regionId}`);
  const { household, dietNote } = resolveRecipientProfile(entry, seed);
  const region = getRegionById(summary.regionId);
  const useX5Discount = false;

  let items: ImpactPurchasedItem[] = [];
  if (summary.basketBudgetRub >= 1500) {
    const basket = buildHolidayBasket({
      regionId: summary.regionId,
      settlement: "city",
      budget: summary.basketBudgetRub,
      x5CharityDiscount: useX5Discount,
      diet: {
        household,
        noSugar: household === "elderly",
        gentleDiet: household === "elderly",
        noOven: household === "couple",
      },
      customPrices: null,
    });
    items = basket.items.map((it) => {
      const unitPrice = entry.chain === "chizhik" ? it.edlpPrice : it.discountedPrice;
      return {
        productId: it.id,
        name: it.name,
        unit: it.unit,
        department: it.department,
        qty: it.qty,
        unitPriceRub: unitPrice,
        totalRub: unitPrice * it.qty,
      };
    });
  } else {
    // Наборы малого и среднего номинала (300–1 499 ₽) по ценам Росстата (customPrices: null)
    const priorityIds = [
      "chicken",
      "buckwheat",
      "milk",
      "eggs",
      "apples",
      "potato",
      "carrot",
      "bread",
      "cottage_cheese",
      "tea",
    ];
    let spent = 0;
    for (const id of priorityIds) {
      const prod = REGIONS_DATASET.products.find((p) => p.id === id);
      if (!prod) continue;
      const priced = calcItemPrice(prod, region, "city", useX5Discount, null);
      const unitPrice = entry.chain === "chizhik" ? priced.edlpPrice : priced.discountedPrice;
      if (spent + unitPrice <= summary.basketBudgetRub) {
        spent += unitPrice;
        items.push({
          productId: prod.id,
          name: prod.name,
          unit: prod.unit,
          department: prod.department,
          qty: 1,
          unitPriceRub: unitPrice,
          totalRub: unitPrice,
        });
      }
    }
  }

  const totalItemsRub = Math.max(1, items.reduce((s, it) => s + it.totalRub, 0));
  const deptMap = new Map<string, { totalRub: number; itemsCount: number }>();
  for (const it of items) {
    const cur = deptMap.get(it.department) || { totalRub: 0, itemsCount: 0 };
    cur.totalRub += it.totalRub;
    cur.itemsCount += 1;
    deptMap.set(it.department, cur);
  }
  const categories: ImpactCategoryBreakdown[] = Array.from(deptMap.entries())
    .map(([department, acc]) => ({
      department,
      totalRub: acc.totalRub,
      sharePct: Math.round((acc.totalRub / totalItemsRub) * 100),
      itemsCount: acc.itemsCount,
    }))
    .sort((a, b) => b.totalRub - a.totalRub);

  const qrPartA = String(1000 + (seed % 8999));
  const qrPartB = entry.receiptHash.slice(-2);
  const linkedQrJtiMasked = `X5Q-${qrPartA}-••••-${qrPartB}`;

  const statusHonestyNote =
    summary.status === "redeemed"
      ? "Демо-модель: сертификат отмечен погашенным на кассе; примерный перечень товаров рассчитан по ценам Росстата (окт. 2026) без передачи ПДн."
      : summary.status === "issued"
        ? "Демо-модель: пример маршрута выданного сертификата (в продакшене профиль и статус приходят только из агрегатов БФ «Выручаем»)."
        : `Демо-модель: микро-взнос ${Math.round(entry.amountRub || 0).toLocaleString("ru-RU")} ₽ показан в совместном региональном пуле (${summary.poolSharePct.toFixed(1)}% от семейного стола).`;

  const compositionTitle =
    summary.status === "redeemed"
      ? "На что именно пошли средства (категории и позиции чека)"
      : summary.isPooledContribution
        ? `Совместный семейный стол (${summary.basketBudgetRub.toLocaleString("ru-RU")} ₽), часть которого закрыл ваш взнос`
        : "Плановый состав продуктового набора под этот взнос";

  return {
    ...summary,
    amountRub: Number(entry.amountRub || 0),
    chain: entry.chain,
    date: entry.date,
    source: entry.source,
    dietNote,
    linkedQrJtiMasked,
    statusHonestyNote,
    compositionTitle,
    restrictionsNote: "Целевой стоп-лист кассы 54-ФЗ / X5 (Этап 2): только продукты питания · алкоголь, табак и лотереи исключаются на кассе (в прототипе каталог состоит только из 25 продуктов питания).",
    categories,
    items,
  };
}
