import { describe, expect, it } from "vitest";
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import {
  buildHolidayApiResponse,
  buildHolidayBasket,
  getPriorityOrder,
  getRegionById,
  REGIONS_DATASET,
} from "../src/core/pricing";
import { computeReceiptHash, ledgerToCsvExport, ledgerToJsonExport } from "../src/core/rounding";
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

  it("/x5/event-donate корректно считает округление по receiptTotal, ограничивает огромные суммы и отклоняет невалидные (400)", () => {
    const s0 = createInitialRootState();
    const resRound = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      receiptTotal: 463,
      step: 10,
      chain: "5ka",
      source: "Чек +7 999 111-22-33",
    });
    expect(resRound.status).toBe(200);
    expect(resRound.payload.success).toBe(true);
    expect((resRound.payload.data as any).amountRub).toBe(7);
    expect((resRound.payload.data as any).ledgerEntry.source).not.toContain("999");

    const resHuge = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 999_999_999,
      chain: "5ka",
    });
    expect(resHuge.status).toBe(200);
    expect((resHuge.payload.data as any).amountRub).toBe(100_000);

    for (const badBody of [
      { amountRub: Number.NaN, chain: "5ka" },
      { amountRub: 0, chain: "5ka" },
      { amountRub: -250, chain: "5ka" },
      { amountRub: "not-a-number", chain: "5ka" },
      { chain: "5ka" },
      { amountRub: 100, chain: "evil_chain" },
    ]) {
      const resBad = dispatchX5Action(s0, "POST", "/x5/event-donate", badBody);
      expect(resBad.status).toBe(400);
      expect(resBad.payload.success).toBe(false);
      expect(resBad.state.x5.charityLedger.length).toBe(s0.x5.charityLedger.length);
      expect(resBad.state.x5.donationsRub).toBe(s0.x5.donationsRub);
    }
  });

  it("/x5/profile addDonationRub принимает только конечное число 0 < x <= 100000, иначе 400 без изменения состояния", () => {
    const s0 = createInitialRootState();
    for (const badVal of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, 1e12, -5, 0, "500"]) {
      const res = dispatchX5Action(s0, "POST", "/x5/profile", {
        addDonationRub: badVal,
        username: "ShouldNotApply",
      });
      expect(res.status).toBe(400);
      expect(res.payload.success).toBe(false);
      expect(res.state).toEqual(s0);
    }

    const resOk = dispatchX5Action(s0, "POST", "/x5/profile", { addDonationRub: 500 });
    expect(resOk.status).toBe(200);
    expect(resOk.payload.success).toBe(true);
    expect(resOk.state.x5.donationsRub).toBe(s0.x5.donationsRub + 500);
  });

  it("/x5/game-finish ограничивает gameId через hasOwn (__proto__/toString) и санитизирует pantryDrop", () => {
    const s0 = createInitialRootState();
    for (const badGameId of [`<script>alert(1)</script> +79991234567`, "__proto__", "toString", "constructor"]) {
      const res = dispatchX5Action(s0, "POST", "/x5/game-finish", {
        gameId: badGameId,
        score: 250,
        won: true,
      });
      expect(res.status).toBe(200);
      expect(res.payload.success).toBe(true);
      const ledgerTop = res.state.x5.charityLedger[0];
      expect(ledgerTop.source).not.toContain("<script>");
      expect(ledgerTop.source).not.toContain("9991234567");
      expect(ledgerTop.source).toContain("Корзина доброты");
    }

    const longName = "А".repeat(120) + " +7 912 345-67-89";
    const resDrop = dispatchX5Action(s0, "POST", "/x5/game-finish", {
      gameId: "basket",
      score: 150,
      won: true,
      pantryDrop: {
        id: "drop_test",
        name: longName,
        unit: "уп. " + "Б".repeat(100),
        category: "cat " + "В".repeat(100),
      },
    });
    const drop = (resDrop.payload.data as any).reward?.pantryDrop;
    expect(drop).toBeTruthy();
    expect(drop.name.length).toBeLessThanOrEqual(80);
    expect(drop.unit.length).toBeLessThanOrEqual(80);
    expect(drop.category.length).toBeLessThanOrEqual(80);
    expect(drop.name).not.toContain("345-67-89");
  });

  it("/x5/family/gift-food не записывает имя родственника в публичный реестр и экспорты JSON/CSV (0-PII)", () => {
    const s0 = createInitialRootState();
    const added = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: "СекретныйИван Петрович",
      relation: "Дядя +7 912 345-67-89",
      cityId: "c_kzn",
    });
    expect(added.status).toBe(200);
    const memberId = (added.payload.data as any).member.id;

    const gifted = dispatchX5Action(added.state, "POST", "/x5/family/gift-food", {
      memberId,
      amountRub: 1500,
    });
    expect(gifted.status).toBe(200);
    const json = ledgerToJsonExport(gifted.state.x5.charityLedger);
    const csv = ledgerToCsvExport(gifted.state.x5.charityLedger);
    expect(json).not.toContain("СекретныйИван");
    expect(json).not.toContain("Петрович");
    expect(json).not.toContain("345-67-89");
    expect(csv).not.toContain("СекретныйИван");
    expect(csv).not.toContain("Петрович");
    expect(csv).not.toContain("345-67-89");
  });

  it("XSS-пейлоад в названии проекта города и relation родственника экранируется и не превращается в тег", () => {
    const xss = "<img src=x onerror=alert(1)>";
    const s0 = createInitialRootState();
    const propRes = dispatchX5Action(s0, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: xss,
      summary: xss,
    });
    expect(propRes.status).toBe(200);
    const escapedProject = escapeHtml((propRes.payload.data as any).project.title);
    expect(escapedProject).not.toContain("<img");
    expect(escapedProject).toContain("&lt;img");

    const famRes = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: "Тест",
      relation: xss,
      cityId: "c_kzn",
    });
    expect(famRes.status).toBe(200);
    const escapedRelation = escapeHtml((famRes.payload.data as any).member.relation);
    expect(escapedRelation).not.toContain("<img");
    expect(escapedRelation).toContain("&lt;img");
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

  it("все ID из getPriorityOrder() для всех профилей существуют в REGIONS_DATASET.products", () => {
    const productIds = new Set(REGIONS_DATASET.products.map((p) => p.id));
    for (const household of ["elderly", "family_kids", "couple"] as const) {
      const order = getPriorityOrder({
        household,
        gentleDiet: false,
        noSugar: false,
        noOven: false,
      });
      expect(order.length).toBeGreaterThan(0);
      expect(new Set(order).size).toBe(order.length);
      for (const id of order) {
        expect(productIds.has(id)).toBe(true);
      }
    }
  });

  it("0-PII whitelist в /x5/family/gift-food и санитизация /x5/family/add: ФИО в relation не попадает в реестр/экспорт", () => {
    const s0 = createInitialRootState();
    const addedFio = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: "Иван +7 912 345-67-89 очень длинное имя для обрезки",
      relation: "Иванов Пётр Сергеевич",
      cityId: "c_kzn",
    });
    expect(addedFio.status).toBe(200);
    const memberFio = (addedFio.payload.data as any).member;
    expect(memberFio.name.length).toBeLessThanOrEqual(24);
    expect(memberFio.name).not.toContain("345-67-89");

    const giftedFio = dispatchX5Action(addedFio.state, "POST", "/x5/family/gift-food", {
      memberId: memberFio.id,
      amountRub: 2000,
    });
    expect(giftedFio.status).toBe(200);
    expect(giftedFio.state.x5.charityLedger[0].source).toBe("Подарок семье · сертификат");
    const json = ledgerToJsonExport(giftedFio.state.x5.charityLedger);
    const csv = ledgerToCsvExport(giftedFio.state.x5.charityLedger);
    expect(json).not.toContain("Иванов");
    expect(csv).not.toContain("Иванов");

    const addedAllowed = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: "Анна",
      relation: "сестра",
      cityId: "c_kzn",
    });
    const giftedAllowed = dispatchX5Action(addedAllowed.state, "POST", "/x5/family/gift-food", {
      memberId: (addedAllowed.payload.data as any).member.id,
      amountRub: 1000,
    });
    expect(giftedAllowed.state.x5.charityLedger[0].source).toBe("Подарок семье · Сестра");
  });

  it("/x5/game-finish поддерживает shelf_inspector без ложного basketsDonated+1 и использует короткий префикс реестра", () => {
    const s0 = createInitialRootState();
    const basketsBefore = s0.x5.basketsDonated;
    const res = dispatchX5Action(s0, "POST", "/x5/game-finish", {
      gameId: "shelf_inspector",
      score: 180,
      won: true,
    });
    expect(res.status).toBe(200);
    expect((res.payload.data as any).reward.gameId).toBe("shelf_inspector");
    expect(res.state.x5.basketsDonated).toBe(basketsBefore);
    const src = res.state.x5.charityLedger[0].source;
    expect(src).toContain("Мини-игра «Ревизор полки» · демо-спонсор");
    expect(src).toContain("→ «Праздник на стол»");
    expect(src.length).toBeLessThanOrEqual(88);
  });

  it("/x5/receipt санитизирует item.name/unit/category от PII и HTML-тегов и ограничивает до 80 символов", () => {
    const s0 = createInitialRootState();
    const res = dispatchX5Action(s0, "POST", "/x5/receipt", {
      items: [
        {
          id: "xss_item",
          name: `<img src=x onerror="alert(1)">Яблоки +7 999 888-77-66 ${"А".repeat(100)}`,
          unit: "<b>уп</b>",
          category: "<script>produce</script>",
          qty: 2,
        },
      ],
    });
    expect(res.status).toBe(200);
    const prod = res.state.x5.purchasedProducts.find((p) => p.id === "xss_item");
    expect(prod).toBeTruthy();
    expect(prod!.name).not.toContain("<img");
    expect(prod!.name).not.toContain("888-77-66");
    expect(prod!.name.length).toBeLessThanOrEqual(80);
    expect(prod!.unit).toBe("уп");
    expect(prod!.category).toBe("produce");
  });

  it("даты в реестре и событиях абсолютные по Москве (ДД.ММ.ГГГГ ЧЧ:ММ), а JSON-экспорт содержит donationsRubTotal и note", () => {
    const fixedNow = Date.UTC(2026, 11, 5, 12, 30, 0); // 15:30 MSK
    const mskRe = /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/;
    const s0 = createInitialRootState(fixedNow);
    expect(s0.x5.charityLedger[0].date).toBe("05.12.2026 15:30");
    expect(s0.x5.charityLedger[1].date).toBe("04.12.2026 15:30");
    expect(s0.x5.family.pools[0].contributors[0].at).toMatch(mskRe);

    const don = dispatchX5Action(s0, "POST", "/x5/event-donate", { amountRub: 100, chain: "5ka" }, fixedNow);
    expect(don.state.x5.charityLedger[0].date).toBe("05.12.2026 15:30");

    const gift = dispatchX5Action(don.state, "POST", "/x5/family/gift-food", { memberId: "fam_mom", amountRub: 1000 }, fixedNow);
    expect(gift.state.x5.family.gifts[0].createdAt).toBe("05.12.2026 15:30");

    const ev = dispatchX5Action(gift.state, "POST", "/x5/event-complete", { eventId: "orphanage" }, fixedNow);
    expect(ev.state.x5.events.history[0].at).toBe("05.12.2026 15:30");

    const spin = dispatchX5Action(ev.state, "POST", "/x5/roulette/spin", { league: "all", roll: 0.5 }, fixedNow);
    expect(spin.state.x5.lastRouletteWinner?.spunAt).toBe("05.12.2026 15:30");

    const ledgerRes = dispatchX5Action(spin.state, "GET", "/x5/charity/ledger", {}, fixedNow);
    const exported = JSON.parse((ledgerRes.payload.data as any).json);
    expect(exported.donationsRubTotal).toBe(spin.state.x5.donationsRub);
    expect(exported.note).toBe(`последние ${exported.entries.length} записей`);
  });

  it("computeReceiptHash равномерно распределяет первый символ (<10%) и минимизирует коллизии на 50 000 входах", () => {
    const N = 50_000;
    const seen = new Set<string>();
    const firstCharCounts = new Map<string, number>();
    let collisions = 0;
    for (let i = 0; i < N; i += 1) {
      const h = computeReceiptHash("2026-12-05T12:00:00.000Z", "5ka", 100 + (i % 900), "mow", `op_${i}`);
      expect(h).toMatch(/^X5D-[0-9A-Z]{4}-[0-9A-Z]{2}$/);
      const first = h[4];
      firstCharCounts.set(first, (firstCharCounts.get(first) || 0) + 1);
      if (seen.has(h)) collisions += 1;
      else seen.add(h);
    }
    const maxFirstShare = Math.max(...firstCharCounts.values()) / N;
    expect(maxFirstShare).toBeLessThan(0.1);
    expect(collisions).toBeLessThanOrEqual(5);
  });

  it("валидация gift-food, pool/contribute, brand-purchase и cook возвращает 400 без мутации при NaN/невалидных числах", () => {
    const s0 = createInitialRootState();
    const poolId = s0.x5.family.pools[0].id;
    const cases: Array<[string, Record<string, unknown>]> = [
      ["/x5/family/gift-food", { memberId: "fam_mom", amountRub: Number.NaN }],
      ["/x5/family/gift-food", { memberId: "fam_mom", amountRub: "5000" }],
      ["/x5/family/gift-food", { memberId: "fam_mom", amountRub: 100 }],
      ["/x5/family/gift-food", { memberId: "fam_mom", amountRub: 100_000 }],
      ["/x5/family/pool/contribute", { poolId, amount: Number.NaN }],
      ["/x5/family/pool/contribute", { poolId, amount: -10 }],
      ["/x5/family/pool/contribute", { poolId, amount: "60" }],
      ["/x5/charity/brand-purchase", { brandId: "stanciya_molochnaya", amountRub: Number.NaN }],
      ["/x5/charity/brand-purchase", { brandId: "stanciya_molochnaya", amountRub: 10 }],
      ["/x5/charity/brand-purchase", { brandId: "stanciya_molochnaya", amountRub: Number.POSITIVE_INFINITY }],
      ["/x5/cook", { recipeId: "olivier", inspectionScore: Number.NaN }],
      ["/x5/cook", { recipeId: "olivier", timingScore: 150 }],
      ["/x5/cook", { recipeId: "olivier", quality: -1 }],
    ];
    for (const [endpoint, body] of cases) {
      const res = dispatchX5Action(s0, "POST", endpoint, body);
      expect(res.status, `${endpoint} ${JSON.stringify(body)}`).toBe(400);
      expect(res.payload.success).toBe(false);
      expect(res.state).toEqual(s0);
    }
  });
});
