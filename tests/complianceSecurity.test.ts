import { describe, expect, it } from "vitest";
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import {
  buildHolidayApiResponse,
  buildHolidayBasket,
  getRegionById,
  REGIONS_DATASET,
} from "../src/core/pricing";
import { ledgerToCsvExport, ledgerToJsonExport } from "../src/core/rounding";
import { escapeCsvCell, escapeHtml, stripPiiFromText } from "../src/core/sanitize";

describe("Юридическая, 152-ФЗ и безопасностная защита (XSS, PII, CSV, география X5)", () => {
  it("экранирует HTML-теги и атрибуты (защита от XSS)", () => {
    const payload = `<img src=x onerror="alert('xss')">&\`test\``;
    const escaped = escapeHtml(payload);
    expect(escaped).not.toContain("<img");
    expect(escaped).not.toContain('"');
    expect(escaped).toContain("&lt;img");
    expect(escaped).toContain("&quot;");
  });

  it("вырезает телефоны, email и номера карт из строковых полей реестра (152-ФЗ 0-PII)", () => {
    const dirty = "Иван +7 (912) 345-67-89, ivan@example.com, карта 4276 1234 5678 9012";
    const clean = stripPiiFromText(dirty);
    expect(clean).not.toContain("912");
    expect(clean).not.toContain("ivan@example.com");
    expect(clean).not.toContain("4276");
    expect(clean).toContain("[phone-redacted]");
    expect(clean).toContain("[email-redacted]");
    expect(clean).toContain("[card-redacted]");

    const json = ledgerToJsonExport([
      {
        receiptHash: "X5D-TEST-01",
        date: "2026-12-05",
        chain: "5ka",
        source: dirty,
        amountRub: 100,
        basketsEq: 1,
        cityName: "Москва",
      },
    ]);
    expect(json).not.toContain("912");
    expect(json).not.toContain("ivan@example.com");
    expect(json).not.toContain("4276");
  });

  it("нейтрализует CSV formula injection (=, +, -, @)", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");

    const csv = ledgerToCsvExport([
      {
        receiptHash: "X5D-CSV-01",
        date: "2026-12-05",
        chain: "5ka",
        source: "=HYPERLINK(\"http://evil\",\"click\")",
        amountRub: 50,
        basketsEq: 1,
        cityName: "Москва",
      },
    ]);
    expect(csv).toContain("\"'=HYPERLINK");
  });

  it("/x5/event-donate корректно считает округление по receiptTotal и ограничивает NaN/огромные суммы", () => {
    const s0 = createInitialRootState();
    const resRound = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      receiptTotal: 463,
      step: 10,
      chain: "5ka",
      source: "Чек +7 999 111-22-33",
    });
    expect(resRound.payload.success).toBe(true);
    expect((resRound.payload.data as any).amountRub).toBe(7);
    expect((resRound.payload.data as any).ledgerEntry.source).not.toContain("999");

    const resHuge = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 999_999_999,
      chain: "5ka",
    });
    expect((resHuge.payload.data as any).amountRub).toBe(500_000);

    const resNan = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: Number.NaN,
      chain: "5ka",
    });
    expect((resNan.payload.data as any).amountRub).toBe(500);
  });

  it("/x5/game-finish ограничивает gameId белым списком и не пропускает XSS/PII в реестр", () => {
    const s0 = createInitialRootState();
    const res = dispatchX5Action(s0, "POST", "/x5/game-finish", {
      gameId: `<script>alert(1)</script> +79991234567`,
      score: 250,
      won: true,
    });
    expect(res.payload.success).toBe(true);
    const ledgerTop = res.state.x5.charityLedger[0];
    expect(ledgerTop.source).not.toContain("<script>");
    expect(ledgerTop.source).not.toContain("9991234567");
    expect(ledgerTop.source).toContain("Корзина доброты");
  });

  it("конструктор исключает мандарины из списка блюд при аллергии на цитрусовые и ограничивает бюджет", () => {
    const basket = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: {
        household: "family_kids",
        gentleDiet: false,
        noSugar: false,
        noOven: false,
        allergies: ["citrus"],
      },
    });
    expect(basket.items.some((i) => i.id === "tangerines")).toBe(false);
    expect(basket.dishes.join(" ").toLowerCase()).not.toContain("мандарин");

    const nanResp = buildHolidayApiResponse({
      regionId: "mow",
      settlement: "city",
      budget: Number.NaN,
    });
    expect(Number.isFinite(nanResp.totalFinalRub)).toBe(true);

    const hugeResp = buildHolidayApiResponse({
      regionId: "mow",
      settlement: "city",
      budget: 999_999_999,
    });
    expect(hugeResp.totalFinalRub).toBeLessThanOrEqual(500_000);
  });

  it("regions.json содержит КБЖУ/аллергены и точную матрицу регионов без присутствия X5", () => {
    expect(REGIONS_DATASET.regions.length).toBe(85);
    expect(REGIONS_DATASET.products.length).toBe(25);
    expect(REGIONS_DATASET.products.every((p) => Array.isArray(p.allergens) && Boolean(p.nutrition))).toBe(true);

    for (const absentId of ["kam", "chu", "mag", "sak", "nen", "cri", "sev", "da", "ce", "in"]) {
      expect(getRegionById(absentId).chains).toEqual([]);
    }
    for (const presentId of ["mow", "kda", "sa", "mur", "kha", "ty"]) {
      expect(getRegionById(presentId).chains).toContain("5ka");
    }
  });
});
