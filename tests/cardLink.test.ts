import { describe, expect, it } from "vitest";
import {
  calculateCharityAccrual,
  generateSimulatedReceipt,
  hashIdentifierSha256,
  isValidCardOrPhone,
  maskCardOrPhone,
  normalizeIdentifier,
} from "../src/core/cardLink";
import {
  getActivePartners,
  getPartnerById,
  PARTNERS_CONFIG,
  type PartnerConfig,
} from "../src/data/partners";

describe("Партнёры и демо-привязка карты (маскирование, SHA-256, авточек)", () => {
  it("конфиг партнёров на старте содержит только Пятёрочку, Перекрёсток и Чижик", () => {
    expect(PARTNERS_CONFIG.map((p) => p.id)).toEqual(["5ka", "perekrestok", "chizhik"]);
    expect(getPartnerById("5ka")?.participates).toBe(true);
    expect(getPartnerById("perekrestok")?.participates).toBe(true);
    expect(getPartnerById("chizhik")?.participates).toBe(true);
    expect(getActivePartners().length).toBe(3);
  });

  it("нормализует и маскирует телефоны РФ и номера карт, оставляя только последние 2 цифры", () => {
    expect(normalizeIdentifier("+7 (912) 345-67-89")).toBe("79123456789");
    expect(normalizeIdentifier("8-912-345-67-89")).toBe("79123456789");
    expect(normalizeIdentifier("9123456789")).toBe("79123456789");

    expect(maskCardOrPhone("+7 (912) 345-67-89")).toBe("+7 *** ***-**-89");
    expect(maskCardOrPhone("89123456712")).toBe("+7 *** ***-**-12");
    expect(maskCardOrPhone("4276 1234 5678 9012")).toBe("**** **** **12");

    expect(isValidCardOrPhone("+7 912 345-67-89")).toBe(true);
    expect(isValidCardOrPhone("1234")).toBe(false);
    expect(isValidCardOrPhone("")).toBe(false);
  });

  it("хеширует идентификатор через SHA-256 с солью и не содержит исходный номер", async () => {
    const raw = "+7 912 345-67-89";
    const hash1 = await hashIdentifierSha256(raw);
    const hash2 = await hashIdentifierSha256("89123456789");
    const hashOtherSalt = await hashIdentifierSha256(raw, "other-salt");

    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashOtherSalt);
    expect(hash1).not.toContain("9123456789");
  });

  it("корректно рассчитывает зачисление в фонд по конфигу партнёра", () => {
    const p5ka = getPartnerById("5ka")!;
    const pChizhik = getPartnerById("chizhik")!;
    const inactive: PartnerConfig = {
      id: "off",
      name: "Отключённый",
      shortName: "Откл",
      participates: false,
      charityPercent: 2,
      minCharityRub: 10,
      chainCode: null,
      inputHint: "",
      note: "",
    };

    expect(calculateCharityAccrual(1500, p5ka)).toBe(15); // 1% от 1500 (условный демо-параметр)
    expect(calculateCharityAccrual(1000, pChizhik)).toBe(10); // 1% от 1000 (единый условный демо-параметр)
    expect(p5ka.charityPercent).toBe(pChizhik.charityPercent);
    expect(calculateCharityAccrual(200, p5ka)).toBe(5); // не ниже minCharityRub
    expect(calculateCharityAccrual(0, p5ka)).toBe(0);
    expect(calculateCharityAccrual(-500, p5ka)).toBe(0);
    expect(calculateCharityAccrual(2000, inactive)).toBe(0);
  });

  it("генерирует воспроизводимый демо-чек из каталога с корректной суммой и зачислением", () => {
    const p5ka = getPartnerById("5ka")!;
    const r = generateSimulatedReceipt(p5ka, 4242);
    expect(r.items.length).toBeGreaterThanOrEqual(3);
    expect(r.items.length).toBeLessThanOrEqual(5);
    const sum = r.items.reduce((s, it) => s + it.priceRub, 0);
    expect(r.checkTotalRub).toBe(sum);
    expect(r.charityRub).toBe(calculateCharityAccrual(sum, p5ka));
    expect(r.charityRub).toBeGreaterThan(0);
  });
});
