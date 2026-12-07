import { describe, expect, it } from "vitest";
import { createInitialRootState, dispatchX5Action, formatMskDateTime } from "../src/core/engine";
import { buildImpactTrail } from "../src/core/impactTrail";
import {
  buildHolidayApiResponse,
  buildHolidayBasket,
  getPriorityOrder,
  getRegionById,
  REGIONS_DATASET,
} from "../src/core/pricing";
import {
  computeReceiptHash,
  ledgerToCsvExport,
  ledgerToJsonExport,
  sanitizeLedgerEntryForExport,
} from "../src/core/rounding";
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
    expect(escapeCsvCell("a;b")).toBe('"a;b"');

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

  it("/x5/event-donate корректно считает округление по receiptTotal и отклоняет суммы > MAX_DONATION_RUB и невалидные типы (400)", () => {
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

    for (const badBody of [
      { amountRub: 999_999_999, chain: "5ka" },
      { amountRub: 100_001, chain: "5ka" },
      { amountRub: Number.NaN, chain: "5ka" },
      { amountRub: 0, chain: "5ka" },
      { amountRub: -250, chain: "5ka" },
      { amountRub: "100", chain: "5ka" },
      { amountRub: [100], chain: "5ka" },
      { amountRub: { rub: 100 }, chain: "5ka" },
      { amountRub: "not-a-number", chain: "5ka" },
      { receiptTotal: "463", chain: "5ka" },
      { receiptTotal: [463], chain: "5ka" },
      { chain: "5ka" },
      { amountRub: 100, chain: "evil_chain" },
    ]) {
      const resBad = dispatchX5Action(s0, "POST", "/x5/event-donate", badBody);
      expect(resBad.status).toBe(400);
      expect(resBad.payload.success).toBe(false);
      expect(resBad.state).toEqual(s0);
    }
  });

  it("/x5/profile отклоняет addDonationRub (400), направляя денежные взносы строго в /x5/event-donate", () => {
    const s0 = createInitialRootState();
    for (const badVal of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, 1e12, -5, 0, "500", 500]) {
      const res = dispatchX5Action(s0, "POST", "/x5/profile", {
        addDonationRub: badVal,
        username: "ShouldNotApply",
      });
      expect(res.status).toBe(400);
      expect(res.payload.success).toBe(false);
      expect(res.state).toEqual(s0);
    }
  });

  it("/x5/game-finish ограничивает gameId через hasOwn (__proto__/toString), не создаёт рубли из воздуха и санитизирует pantryDrop", () => {
    const s0 = createInitialRootState();
    for (const badGameId of [`<script>alert(1)</script> +79991234567`, "__proto__", "toString", "constructor"]) {
      const res = dispatchX5Action(s0, "POST", "/x5/game-finish", {
        gameId: badGameId,
        score: 250,
        won: true,
      });
      expect(res.status).toBe(200);
      expect(res.payload.success).toBe(true);
      expect((res.payload.data as any).reward.gameId).toBe("basket");
      expect((res.payload.data as any).reward.donatedAdded).toBe(0);
      expect(res.state.x5.donationsRub).toBe(s0.x5.donationsRub);
      expect(res.state.x5.charityLedger.length).toBe(s0.x5.charityLedger.length);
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

  it("XSS-пейлоад в названии проекта города и в полях родственника санитизируется при сохранении", () => {
    const xss = "<img src=x onerror=alert(1)>";
    const s0 = createInitialRootState();
    const propPureTag = dispatchX5Action(s0, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: xss,
      summary: xss,
    });
    expect(propPureTag.status).toBe(400);

    const propMixed = dispatchX5Action(s0, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: `${xss}Тёплая пекарня`,
      summary: `${xss}Горячие обеды и наборы для соседей`,
    });
    expect(propMixed.status).toBe(200);
    expect((propMixed.payload.data as any).project.title).toBe("Тёплая пекарня");
    expect((propMixed.payload.data as any).project.summary).not.toContain("<img");

    const famPureTagName = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: xss,
      relation: xss,
      cityId: "c_kzn",
    });
    expect(famPureTagName.status).toBe(400);

    const famRes = dispatchX5Action(s0, "POST", "/x5/family/add", {
      name: `${xss}Тётя Ольга`,
      relation: xss,
      cityId: "c_kzn",
    });
    expect(famRes.status).toBe(200);
    const savedMember = (famRes.payload.data as any).member;
    expect(savedMember.name).toBe("Тётя Ольга");
    expect(savedMember.name).not.toContain("<img");
    expect(savedMember.relation).toBe("Семья");
    expect(savedMember.relation).not.toContain("<img");

    const giftRes = dispatchX5Action(famRes.state, "POST", "/x5/family/gift-food", {
      memberId: savedMember.id,
      amountRub: 5000,
    });
    expect(giftRes.status).toBe(200);
    expect((giftRes.payload.data as any).gift.memberName).toBe("Тётя Ольга");

    const poolRes = dispatchX5Action(famRes.state, "POST", "/x5/family/pool/create", {
      targetMemberId: savedMember.id,
      slot: "tv",
      itemId: "tv_modern",
    });
    expect(poolRes.status).toBe(200);
    expect((poolRes.payload.data as any).pool.targetName).toBe("Тётя Ольга");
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

  it("/x5/game-finish поддерживает shelf_inspector без ложного basketsDonated+1 и без генерации рублей в реестр", () => {
    const s0 = createInitialRootState();
    const basketsBefore = s0.x5.basketsDonated;
    const rubBefore = s0.x5.donationsRub;
    const ledgerBefore = s0.x5.charityLedger.length;
    const res = dispatchX5Action(s0, "POST", "/x5/game-finish", {
      gameId: "shelf_inspector",
      score: 180,
      won: true,
    });
    expect(res.status).toBe(200);
    expect((res.payload.data as any).reward.gameId).toBe("shelf_inspector");
    expect((res.payload.data as any).reward.donatedAdded).toBe(0);
    expect(res.state.x5.basketsDonated).toBe(basketsBefore);
    expect(res.state.x5.donationsRub).toBe(rubBefore);
    expect(res.state.x5.charityLedger.length).toBe(ledgerBefore);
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
    const expectedSum = Number(
      exported.entries.reduce((acc: number, e: { amountRub: number }) => acc + e.amountRub, 0).toFixed(2),
    );
    expect(exported.ledgerScope).toBe("last60");
    expect(exported.demoEntriesExcluded).toBe(2);
    expect(exported.ledgerSumRub).toBe(expectedSum);
    expect(exported.totalDonatedRub).toBe(expectedSum);
    expect(exported.donationsRubTotal).toBe(spin.state.x5.donationsRub);
    expect(exported.note).toContain(`последние ${exported.entries.length} пользовательских записей`);
    expect(exported.note).toContain("демо-стартовый баланс");

    const csvLines = String((ledgerRes.payload.data as any).csv)
      .replace(/^\uFEFF/, "")
      .trimEnd()
      .split("\r\n");
    expect(csvLines[0]).toBe(
      "Код квитанции (0-PII);Дата (МСК);Сеть;Источник;Сумма (₽);Наборов (300 ₽);Город",
    );
    expect(csvLines[csvLines.length - 1]).toContain(
      `ИТОГО;Записей (без демо): ${exported.entries.length};—;Общий итог с учётом баланса;${String(spin.state.x5.donationsRub).replace(".", ",")};`,
    );
    expect(csvLines.length).toBe(2 + exported.entries.length);
  });

  it("computeReceiptHash равномерно распределяет первый символ (<10%) и минимизирует коллизии на 50 000 входах", () => {
    const N = 50_000;
    const seen = new Set<string>();
    const firstCharCounts = new Map<string, number>();
    let collisions = 0;
    for (let i = 0; i < N; i += 1) {
      const h = computeReceiptHash("2026-12-05T12:00:00.000Z", "5ka", 100 + (i % 900), "mow", `op_${i}`);
      expect(h).toMatch(/^X5D-[0-9A-Z]{8}-[0-9A-Z]{5}$/);
      const first = h[4];
      firstCharCounts.set(first, (firstCharCounts.get(first) || 0) + 1);
      if (seen.has(h)) collisions += 1;
      else seen.add(h);
    }
    const maxFirstShare = Math.max(...firstCharCounts.values()) / N;
    expect(maxFirstShare).toBeLessThan(0.1);
    expect(collisions).toBe(0);
  }, 15_000);

  it("принимает боевые ≥64-битные коды X5D-* из OpenAPI в sanitizeLedgerEntryForExport и /x5/charity/impact/*", () => {
    const prodHash = "X5D-9F3A8B1C2D4E-7A1F";
    const clean = sanitizeLedgerEntryForExport({
      receiptHash: prodHash,
      date: "07.12.2026 10:00",
      chain: "5ka",
      source: "Округление чека · Пятёрочка",
      amountRub: 120,
      basketsEq: 0,
      cityName: "г. Москва",
    });
    expect(clean.receiptHash).toBe(prodHash);

    const st = createInitialRootState();
    st.x5.charityLedger.unshift(clean);
    const impactRes = dispatchX5Action(st, "GET", `/x5/charity/impact/${prodHash}`);
    expect(impactRes.status).toBe(200);
    expect(impactRes.payload.success).toBe(true);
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

  it("экспорт реестра сохраняет дату formatMskDateTime без phone-redaction и проверяет форматы receiptHash и chain", () => {
    const fixedNow = Date.UTC(2026, 11, 6, 0, 40, 0); // 06.12.2026 03:40 MSK
    const mskDate = formatMskDateTime(fixedNow);
    expect(mskDate).toBe("06.12.2026 03:40");

    const clean = sanitizeLedgerEntryForExport({
      receiptHash: "X5D-7K2M-9P",
      date: mskDate,
      chain: "chizhik",
      source: "Округление чека 738 ₽",
      amountRub: 12,
      basketsEq: 1,
      cityName: "Казань",
    });
    expect(clean.date).toBe("06.12.2026 03:40");
    expect(clean.receiptHash).toBe("X5D-7K2M-9P");
    expect(clean.chain).toBe("chizhik");

    const json = ledgerToJsonExport([clean], "2026-12-06T00:40:00.000Z");
    const csv = ledgerToCsvExport([clean]);
    expect(json).toContain("06.12.2026 03:40");
    expect(json).not.toContain("[phone-redacted]");
    expect(csv).toContain("06.12.2026 03:40");
    expect(csv).not.toContain("[phone-redacted]");

    const bad = sanitizeLedgerEntryForExport({
      receiptHash: "INVALID-HASH-+79991112233",
      date: "Иванов +7 999 111-22-33",
      chain: "evil_chain",
      source: "Округление",
      amountRub: 50,
      basketsEq: 1,
      cityName: "Москва",
    });
    expect(bad.receiptHash).toBe("");
    expect(bad.date).toBe("");
    expect(bad.chain).toBe("5ka");
  });

  it("0-PII: ФИО и кириллические email в source (/x5/event-donate) и productName (/x5/charity/suspend) не попадают в экспорт", () => {
    expect(stripPiiFromText("Пишите на иван.петров@почта.рф для связи")).toBe(
      "Пишите на [email-redacted] для связи",
    );

    const s0 = createInitialRootState();
    const don = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 150,
      receiptTotal: 850,
      chain: "5ka",
      source: "От Иванов Пётр Сергеевич иван@почта.рф",
    });
    expect(don.status).toBe(200);
    expect(don.state.x5.charityLedger[0].source).toContain("Округление чека · Пятёрочка");
    expect(don.state.x5.charityLedger[0].source).not.toContain("850");
    expect(don.state.x5.charityLedger[0].source).not.toContain("Иванов");

    const susp = dispatchX5Action(don.state, "POST", "/x5/charity/suspend", {
      productName: "Корзина от Сидорова Мария Ивановна сидорова@яндекс.рф",
      chain: "perekrestok",
      amountRub: 200,
    });
    expect(susp.status).toBe(200);
    expect(susp.state.x5.charityLedger[0].source).toBe("Полка добра · Подвешенная продуктовая корзина");

    const suspById = dispatchX5Action(susp.state, "POST", "/x5/charity/suspend", {
      productId: "dairy_breakfast",
      productName: "Подмена ФИО Кузнецов Олег",
      chain: "chizhik",
      amountRub: 220,
    });
    expect(suspById.status).toBe(200);
    expect(suspById.state.x5.charityLedger[0].source).toBe("Полка добра · Молочный завтрак детям");

    const json = ledgerToJsonExport(suspById.state.x5.charityLedger);
    const csv = ledgerToCsvExport(suspById.state.x5.charityLedger);
    for (const leaked of ["Иванов", "Сидорова", "Кузнецов", "почта.рф", "яндекс.рф"]) {
      expect(json).not.toContain(leaked);
      expect(csv).not.toContain(leaked);
    }
  });

  it("/x5/charity/suspend отклоняет суммы > MAX_DONATION_RUB, нечисловые типы и невалидную сеть (400 без мутации)", () => {
    const s0 = createInitialRootState();
    const badCases: Record<string, unknown>[] = [
      { amountRub: 100_001, chain: "5ka" },
      { amountRub: 999_999, chain: "5ka" },
      { amountRub: "150", chain: "5ka" },
      { amountRub: [150], chain: "5ka" },
      { amountRub: { v: 150 }, chain: "5ka" },
      { amountRub: -50, chain: "5ka" },
      { amountRub: 0, chain: "5ka" },
      { amountRub: 150, chain: "unknown_store" },
      { amountRub: 150, chain: "5ka", remainderRub: 200_000 },
      { amountRub: 150, chain: "5ka", remainderRub: "50" },
      { usePoints: true, pointsCost: "100", chain: "5ka" },
      { usePoints: true, pointsCost: 100_000, chain: "5ka" },
    ];
    for (const badBody of badCases) {
      const res = dispatchX5Action(s0, "POST", "/x5/charity/suspend", badBody);
      expect(res.status, JSON.stringify(badBody)).toBe(400);
      expect(res.payload.success).toBe(false);
      expect(res.state).toEqual(s0);
    }
  });

  it("UGC-санитизация /x5/city/project/propose (проект ≤120, автор ≤24) и /x5/family/pool/contribute (имя ≤24)", () => {
    const s0 = createInitialRootState();
    const longTitle = `<b>Проект</b> ${"А".repeat(160)} +7 999 111-22-33`;
    const longSummary = `<script>x()</script>Описание ${"Б".repeat(160)} тест@почта.рф`;
    const longAuthor = `<i>Иван</i> ${"В".repeat(40)} +7 999 000-00-00`;

    const prop = dispatchX5Action(s0, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: longTitle,
      summary: longSummary,
      author: longAuthor,
    });
    expect(prop.status).toBe(200);
    const project = (prop.payload.data as any).project;
    expect(project.title.length).toBeLessThanOrEqual(120);
    expect(project.summary.length).toBeLessThanOrEqual(120);
    expect(project.title).not.toContain("<b>");
    expect(project.summary).not.toContain("<script>");
    expect(project.summary).not.toContain("тест@почта.рф");
    const rawAuthorPart = project.author.replace(/ · Сообщество$/, "");
    expect(rawAuthorPart.length).toBeLessThanOrEqual(24);
    expect(rawAuthorPart).not.toContain("<i>");

    const poolId = s0.x5.family.pools[0].id;
    const contrib = dispatchX5Action(s0, "POST", "/x5/family/pool/contribute", {
      poolId,
      amount: 50,
      contributorName: `<img src=x>Дядя ${"Д".repeat(40)} +7 912 345-67-89`,
    });
    expect(contrib.status).toBe(200);
    const addedContributor = (contrib.payload.data as any).pool.contributors.at(-1);
    expect(addedContributor.name.length).toBeLessThanOrEqual(24);
    expect(addedContributor.name).not.toContain("<img");
    expect(addedContributor.name).not.toContain("345-67-89");
  });

  it("0-PII и XSS санитизация пользовательских строк в /x5/region, /x5/family/gift-food, /x5/family/pool/create, /x5/cook и /x5/profile", () => {
    const s0 = createInitialRootState();
    const dirtyLong = `<script>alert(1)</script>Привет +7 912 345-67-89 user@example.com ${"Я".repeat(160)}`;

    const reg = dispatchX5Action(s0, "POST", "/x5/region", {
      supportNote: dirtyLong,
    });
    expect(reg.status).toBe(200);
    expect(reg.state.x5.supportNote).not.toContain("<script>");
    expect(reg.state.x5.supportNote).not.toContain("345-67-89");
    expect(reg.state.x5.supportNote).not.toContain("user@example.com");
    expect((reg.state.x5.supportNote || "").length).toBeLessThanOrEqual(140);

    const gift = dispatchX5Action(reg.state, "POST", "/x5/family/gift-food", {
      memberId: "fam_mom",
      amountRub: 1500,
      note: dirtyLong,
    });
    expect(gift.status).toBe(200);
    const giftNote = (gift.payload.data as any).gift.note as string;
    expect(giftNote).not.toContain("<script>");
    expect(giftNote).not.toContain("345-67-89");
    expect(giftNote).not.toContain("user@example.com");
    expect(giftNote.length).toBeLessThanOrEqual(120);

    const pool = dispatchX5Action(gift.state, "POST", "/x5/family/pool/create", {
      isSelf: false,
      targetMemberId: "non_existent",
      targetName: `<img src=x>Бабушка +7 999 111-22-33 ${"Б".repeat(60)}`,
      slot: "tv",
      itemId: "tv_modern",
    });
    expect(pool.status).toBe(200);
    const createdPool = (pool.payload.data as any).pool;
    expect(createdPool.targetName).not.toContain("<img");
    expect(createdPool.targetName).not.toContain("111-22-33");
    expect(createdPool.targetName.length).toBeLessThanOrEqual(32);

    const cook = dispatchX5Action(pool.state, "POST", "/x5/cook", {
      recipeId: "rec_test_pii",
      title: `<b>Оливье</b> +7 911 222-33-44 test@почта.рф ${"В".repeat(120)}`,
      outcome: "ideal",
    });
    expect(cook.status).toBe(200);
    const cooked = cook.state.x5.cookedMasterpieces.find((r) => r.id === "rec_test_pii");
    expect(cooked).toBeTruthy();
    expect(cooked!.title).not.toContain("<b>");
    expect(cooked!.title).not.toContain("222-33-44");
    expect(cooked!.title).not.toContain("test@почта.рф");
    expect(cooked!.title.length).toBeLessThanOrEqual(80);

    const prof = dispatchX5Action(cook.state, "POST", "/x5/profile", {
      username: `<i>Иван</i> +7 900 123-45-67 ${"Г".repeat(50)}`,
    });
    expect(prof.status).toBe(200);
    expect(prof.state.profile.username).not.toContain("<i>");
    expect(prof.state.profile.username).not.toContain("123-45-67");
    expect(prof.state.profile.username.length).toBeLessThanOrEqual(32);
  });

  it("/x5/charity/brand-purchase при достижении порога пишет два разных receiptHash (суффикс _bonus)", () => {
    const s0 = createInitialRootState(1796132000000);
    const res = dispatchX5Action(
      s0,
      "POST",
      "/x5/charity/brand-purchase",
      {
        brandId: "stanciya_molochnaya",
        amountRub: 5000,
        operationId: "op_brand_milestone_1",
      },
      1796132005000,
    );
    expect(res.status).toBe(200);
    expect((res.payload.data as any).milestoneReached).toBe(true);
    const [bonusEntry, purchaseEntry] = res.state.x5.charityLedger;
    expect(bonusEntry.source).toContain("Бонус марки");
    expect(purchaseEntry.source).toContain("от чека");
    expect(bonusEntry.receiptHash).not.toBe(purchaseEntry.receiptHash);
  });

  it("валидирует projectId/cityId в /x5/city/project/vote, recipeId в /x5/cook, promoId в /x5/promo/claim и operationId", () => {
    const s0 = createInitialRootState();

    // /x5/city/project/vote: unknown cityId or projectId -> 400, state unchanged
    const badCityVote = dispatchX5Action(s0, "POST", "/x5/city/project/vote", {
      cityId: "fake_city +7 912 345-67-89",
      projectId: "p_msk_1",
    });
    expect(badCityVote.status).toBe(400);
    expect(badCityVote.state).toEqual(s0);

    const badProjVote = dispatchX5Action(s0, "POST", "/x5/city/project/vote", {
      cityId: "c_msk",
      projectId: "fake_proj ivan@mail.ru",
    });
    expect(badProjVote.status).toBe(400);
    expect(badProjVote.state).toEqual(s0);

    // /x5/cook: invalid recipeId -> 400
    for (const badRecipeId of ["+7 912 345-67-89", "Bad Upper", "a".repeat(65), "rec@mail.ru"]) {
      const badCook = dispatchX5Action(s0, "POST", "/x5/cook", {
        recipeId: badRecipeId,
        outcome: "ideal",
      });
      expect(badCook.status).toBe(400);
      expect(badCook.state).toEqual(s0);
    }

    // /x5/promo/claim: unknown promoId -> 400 and no promo code generated
    const badPromo = dispatchX5Action(s0, "POST", "/x5/promo/claim", {
      promoId: "fake-promo +7 912 345-67-89",
    });
    expect(badPromo.status).toBe(400);
    expect(badPromo.state.x5.claimedPromos).toEqual(s0.x5.claimedPromos);

    // operationId: invalid rejected with 400 (no silent idempotency bypass), valid stored
    const badOpRes = dispatchX5Action(s0, "POST", "/x5/wash", {
      operationId: "+7 912 345-67-89 ivan@mail.ru",
    });
    expect(badOpRes.status).toBe(400);
    expect(badOpRes.state).toEqual(s0);
    expect(badOpRes.state.processedOpIds).not.toContain("+7 912 345-67-89 ivan@mail.ru");

    const goodOpRes = dispatchX5Action(s0, "POST", "/x5/wash", {
      operationId: "op:wash-2026.12.06_1",
    });
    expect(goodOpRes.status).toBe(200);
    expect(goodOpRes.state.processedOpIds).toContain("op:wash-2026.12.06_1");
  });

  it("0-PII тест-цикл: маркер «+7 912 345-67-89 ivan@mail.ru» во всех строковых полях мутирующих маршрутов не попадает в state и экспорты", () => {
    const pii = "+7 912 345-67-89 ivan@mail.ru";
    const poolId = createInitialRootState().x5.family.pools[0]?.id || "pool_1";
    const cases: Array<[string, Record<string, unknown>]> = [
      ["/x5/mascot", { gender: pii }],
      ["/x5/wardrobe/buy", { category: pii, itemId: pii }],
      ["/x5/wardrobe/equip", { category: pii, itemId: pii }],
      ["/x5/decor/buy", { slot: pii, itemId: pii }],
      ["/x5/decor/equip", { slot: pii, itemId: pii }],
      ["/x5/decor/color", { slot: pii, modelId: pii, colorId: pii }],
      ["/x5/apartment/buy", { apartmentId: pii }],
      ["/x5/apartment/switch", { apartmentId: pii }],
      ["/x5/region", { homeRegionId: pii, supportedRegionId: pii, supportNote: `Заметка ${pii}` }],
      ["/x5/family/add", { name: `Имя ${pii}`, relation: `Брат ${pii}`, cityId: pii }],
      ["/x5/family/gift-food", { memberId: "fam_mom", amountRub: 1000, note: `Подарок ${pii}` }],
      ["/x5/family/pool/create", { targetMemberId: pii, targetName: `Цель ${pii}`, slot: "tv", itemId: "tv_modern" }],
      ["/x5/family/pool/contribute", { poolId, amount: 50, contributorName: `Гость ${pii}` }],
      ["/x5/event-donate", { amountRub: 50, chain: "5ka", source: `Чек ${pii}` }],
      ["/x5/event-complete", { eventId: pii }],
      ["/x5/city/project/propose", { cityId: "c_kzn", title: `Проект ${pii}`, summary: `Описание ${pii}`, category: pii, author: `Автор ${pii}` }],
      ["/x5/city/project/vote", { cityId: pii, projectId: pii, league: pii }],
      ["/x5/roulette/spin", { league: pii, candidateIds: [pii] }],
      ["/x5/wash", {}],
      ["/x5/cook", { recipeId: pii, title: `Блюдо ${pii}`, outcome: "ideal" }],
      ["/x5/cook", { recipeId: "olivier", title: `Оливье ${pii}`, outcome: "ideal" }],
      ["/x5/receipt", { items: [{ id: `id_${pii}`, name: `Товар ${pii}`, unit: `шт ${pii}`, category: `cat ${pii}`, qty: 1 }] }],
      ["/x5/profile", { username: `Ник ${pii}`, birthday: pii, selectedCampaignIds: [pii] }],
      ["/x5/visit", { section: pii }],
      ["/x5/achievements/claim", { id: pii }],
      ["/x5/charity/brand-purchase", { brandId: pii, amountRub: 100 }],
      ["/x5/brand/claim", { brandId: pii }],
      ["/x5/charity/suspend", { chain: "5ka", amountRub: 100, productName: `Продукт ${pii}`, remainderCampaignId: pii }],
      ["/x5/challenges/complete", { taskId: pii, deckId: pii }],
      ["/x5/promo/claim", { promoId: pii }],
      ["/x5/leaderboard/reset", {}],
      ["/x5/game-finish", { gameId: pii, score: 150, won: true, pantryDrop: { id: `drop ${pii}`, name: `Приз ${pii}`, unit: `шт ${pii}`, category: `cat ${pii}` } }],
      ["/x5/wash", { operationId: pii }],
    ];

    const fixedNow = Date.UTC(2026, 11, 6, 10, 0, 0);
    let state = createInitialRootState(fixedNow);
    for (const [route, body] of cases) {
      const res = dispatchX5Action(state, "POST", route, body, fixedNow);
      state = res.state;
      const serialized = JSON.stringify(state);
      expect(serialized, `PII phone leaked on ${route}`).not.toContain("345-67-89");
      expect(serialized, `PII phone digits leaked on ${route}`).not.toContain("912");
      expect(serialized, `PII email leaked on ${route}`).not.toContain("ivan@mail.ru");
    }

    const jsonExport = ledgerToJsonExport(state.x5.charityLedger, "2026-12-06T00:00:00.000Z", state.x5.donationsRub);
    const csvExport = ledgerToCsvExport(state.x5.charityLedger);
    for (const exported of [jsonExport, csvExport]) {
      expect(exported).not.toContain("345-67-89");
      expect(exported).not.toContain("912");
      expect(exported).not.toContain("ivan@mail.ru");
    }
  });

  it("stripPiiFromText сохраняет даты формата «12.12.2026 10:00» в supportNote и projectTitle, продолжая маскировать телефоны", () => {
    expect(stripPiiFromText("Встреча 12.12.2026 10:00, звонить +7 912 345-67-89")).toBe(
      "Встреча 12.12.2026 10:00, звонить [phone-redacted]",
    );
    expect(stripPiiFromText("Сбор до 07.12.2026 и 8 (999) 111-22-33")).toBe(
      "Сбор до 07.12.2026 и [phone-redacted]",
    );

    const s0 = createInitialRootState();
    const reg = dispatchX5Action(s0, "POST", "/x5/region", {
      supportNote: "Выдача корзин 12.12.2026 10:00 в клубе",
    });
    expect(reg.status).toBe(200);
    expect(reg.state.x5.supportNote).toContain("12.12.2026 10:00");
    expect(reg.state.x5.supportNote).not.toContain("[phone-redacted]");

    const prop = dispatchX5Action(reg.state, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: "Ярмарка добра 12.12.2026 10:00",
      summary: "Сбор продуктов до 20.12.2026 18:30 для семей района",
    });
    expect(prop.status).toBe(200);
    expect((prop.payload.data as any).project.title).toContain("12.12.2026 10:00");
    expect((prop.payload.data as any).project.title).not.toContain("[phone-redacted]");
    expect((prop.payload.data as any).project.summary).toContain("20.12.2026 18:30");
  });

  it("0-PII: блокирует обходы санитайзера (теги между цифрами, полноширинные цифры NFKC, нестандартные разделители) и сохраняет даты", () => {
    const tagBypassPhone = "+7 912 <b>345</b> 67 89";
    // Негативный контроль: если просто удалить теги без повторной/последующей маскировки PII (старый порядок), телефон утекает целиком
    const rawWithoutPiiPass = tagBypassPhone.replace(/<[^>]*>/g, "").replace(/[<>]/g, "");
    expect(rawWithoutPiiPass).toBe("+7 912 345 67 89");

    const bypassPhones = [
      "+7 912 <b>345</b> 67 89",
      "+7912<span>345</span>6789",
      "＋７ ９１２ ３４５ ６７ ８９",
      "+7\u00A0912\u00A0345\u201367\u201489",
      "8/912/345/67/89",
      "8_912_345_67_89",
      "8.912.345.67.89",
      "8 (912) 345–67—89",
    ];
    for (const payload of bypassPhones) {
      const cleaned = stripPiiFromText(`Контакт: ${payload}`);
      expect(cleaned, `Phone bypass leaked: ${payload}`).toBe("Контакт: [phone-redacted]");
      expect(cleaned).not.toContain("912");
      expect(cleaned).not.toContain("345");
    }

    const bypassCards = [
      "4276 <b>1234</b> 5678 9012",
      "４２７６ １２３４ ５６７８ ９０１２",
      "4276/1234_5678–9012",
      "4276\u00A01234\u20145678.9012",
    ];
    for (const payload of bypassCards) {
      const cleaned = stripPiiFromText(`Карта ${payload}`);
      expect(cleaned, `Card bypass leaked: ${payload}`).toBe("Карта [card-redacted]");
      expect(cleaned).not.toContain("4276");
      expect(cleaned).not.toContain("9012");
    }

    const bypassEmails = [
      "ivan<b>@</b>mail.ru",
      "ivan@<span>example</span>.com",
      "ｉｖａｎ＠ｅｘａｍｐｌｅ．ｃｏｍ",
    ];
    for (const payload of bypassEmails) {
      const cleaned = stripPiiFromText(`Почта ${payload}`);
      expect(cleaned, `Email bypass leaked: ${payload}`).toBe("Почта [email-redacted]");
      expect(cleaned).not.toContain("ivan");
    }

    // Даты формата DD.MM.YYYY и DD.MM.YY с временем и без не маскируются как телефоны
    expect(stripPiiFromText("Выдача 07.12.2026 и 7.12.26, слот 12.12.2026\u00A010:00")).toBe(
      "Выдача 07.12.2026 и 7.12.26, слот 12.12.2026 10:00",
    );

    // Проверка сквозного sanitizeShortLabel на реальных мутирующих маршрутах
    const s0 = createInitialRootState();
    const reg = dispatchX5Action(s0, "POST", "/x5/region", {
      supportNote: "Сбор 12.12.2026 10:00, тел +7 912 <b>345</b> 67 89 и ＋７ ９９９ １１１ ２２ ３３",
    });
    expect(reg.status).toBe(200);
    expect(reg.state.x5.supportNote).toContain("12.12.2026 10:00");
    expect(reg.state.x5.supportNote).not.toContain("912");
    expect(reg.state.x5.supportNote).not.toContain("345");
    expect(reg.state.x5.supportNote).not.toContain("999");

    const prop = dispatchX5Action(reg.state, "POST", "/x5/city/project/propose", {
      cityId: "c_kzn",
      title: "Помощь +7 912 <i>345</i> 67 89 до 20.12.2026",
      summary: "Карта 4276/1234_5678–9012, почта ivan<b>@</b>mail.ru",
      author: "Олег 8_912_345_67_89",
    });
    expect(prop.status).toBe(200);
    const createdProj = (prop.payload.data as any).project;
    expect(createdProj.title).toContain("20.12.2026");
    expect(createdProj.title).not.toContain("912");
    expect(createdProj.summary).not.toContain("4276");
    expect(createdProj.summary).not.toContain("ivan");
    expect(createdProj.author).not.toContain("912");
  });

  it("/x5/event-donate при receiptTotal вычисляет сумму на сервере (игнорируя клиентский amountRub) и отклоняет amountRub < 1 (400)", () => {
    const s0 = createInitialRootState();
    const beforeRub = s0.x5.donationsRub;

    // Клиент подменяет amountRub = 99_999 при чеке 738 ₽ и шаге 10 ₽ -> сервер начисляет строго 2 ₽
    const resSpoof = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      receiptTotal: 738,
      step: 10,
      amountRub: 99_999,
      chain: "5ka",
      source: "Округление чека 738 ₽",
    });
    expect(resSpoof.status).toBe(200);
    expect(resSpoof.payload.success).toBe(true);
    expect((resSpoof.payload.data as any).amountRub).toBe(2);
    expect(resSpoof.state.x5.donationsRub - beforeRub).toBe(2);
    expect((resSpoof.payload.data as any).ledgerEntry.amountRub).toBe(2);
    expect((resSpoof.payload.data as any).ledgerEntry.basketsEq).toBe(0);
    expect((resSpoof.payload.data as any).ledgerEntry.source).toContain("Округление чека · Пятёрочка");
    expect((resSpoof.payload.data as any).ledgerEntry.source).not.toContain("738");

    // Шаг 50 ₽ для чека 738 ₽ -> 12 ₽, игнорируя amountRub: 50_000
    const resStep50 = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      receiptTotal: 738,
      step: 50,
      amountRub: 50_000,
      chain: "chizhik",
    });
    expect(resStep50.status).toBe(200);
    expect((resStep50.payload.data as any).amountRub).toBe(12);

    // Без receiptTotal сумма < 1 ₽ отклоняется (400), а не округляется вверх до 1 ₽
    for (const tiny of [0.01, 0.4, 0.5, 0.99]) {
      const resTiny = dispatchX5Action(s0, "POST", "/x5/event-donate", {
        amountRub: tiny,
        chain: "5ka",
      });
      expect(resTiny.status, `amountRub=${tiny}`).toBe(400);
      expect(resTiny.payload.success).toBe(false);
      expect(resTiny.state).toEqual(s0);
    }
  });

  it("/x5/charity/suspend соблюдает единый лимит MAX_DONATION_RUB (100 000 ₽) на сумму amountRub + remainderRub", () => {
    const s0 = createInitialRootState();
    const sRich = { ...s0, x5: { ...s0.x5, x5Points: 50_000 } };

    // 100 000 + 100 000 = 200 000 > 100 000 -> 400 без мутации
    const over200k = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      amountRub: 100_000,
      remainderRub: 100_000,
      chain: "5ka",
    });
    expect(over200k.status).toBe(400);
    expect(over200k.payload.success).toBe(false);
    expect(over200k.state).toEqual(s0);

    // 60 000 + 40 001 = 100 001 > 100 000 -> 400
    const overBy1 = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      amountRub: 60_000,
      remainderRub: 40_001,
      chain: "5ka",
    });
    expect(overBy1.status).toBe(400);
    expect(overBy1.state).toEqual(s0);

    // usePoints (1000 ★ -> 250 ₽) + remainderRub (100 000 ₽) = 100 250 > 100 000 -> 400 без списания баллов
    const overPoints = dispatchX5Action(sRich, "POST", "/x5/charity/suspend", {
      usePoints: true,
      pointsCost: 1000,
      remainderRub: 100_000,
      chain: "5ka",
    });
    expect(overPoints.status).toBe(400);
    expect(overPoints.state).toEqual(sRich);

    // Граничное значение 60 000 + 40 000 = 100 000 -> 200
    const exactLimit = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      amountRub: 60_000,
      remainderRub: 40_000,
      chain: "5ka",
    });
    expect(exactLimit.status).toBe(200);
    expect(exactLimit.payload.success).toBe(true);
    expect(exactLimit.state.x5.donationsRub - s0.x5.donationsRub).toBe(100_000);
  });

  it("идемпотентность operationId: повтор с теми же параметрами -> 200 replay, повтор с другим маршрутом/суммой -> 400", () => {
    const s0 = createInitialRootState();
    const first = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 100,
      chain: "5ka",
      operationId: "op_fp_test_1",
    });
    expect(first.status).toBe(200);
    expect(first.payload.success).toBe(true);
    const donationsAfterFirst = first.state.x5.donationsRub;

    // Точный повтор -> 200 idempotentReplay без повторного списания
    const replay = dispatchX5Action(first.state, "POST", "/x5/event-donate", {
      amountRub: 100,
      chain: "5ka",
      operationId: "op_fp_test_1",
    });
    expect(replay.status).toBe(200);
    expect(replay.payload.success).toBe(true);
    expect((replay.payload.data as any).idempotentReplay).toBe(true);
    expect(replay.state.x5.donationsRub).toBe(donationsAfterFirst);

    // Повтор ключа с другой суммой -> 400
    const diffAmount = dispatchX5Action(first.state, "POST", "/x5/event-donate", {
      amountRub: 500,
      chain: "5ka",
      operationId: "op_fp_test_1",
    });
    expect(diffAmount.status).toBe(400);
    expect(diffAmount.payload.success).toBe(false);
    expect(diffAmount.payload.error).toBe("operationId уже использован для другой операции");
    expect(diffAmount.state).toEqual(first.state);

    // Повтор ключа на другом маршруте -> 400
    const diffRoute = dispatchX5Action(first.state, "POST", "/x5/charity/suspend", {
      amountRub: 100,
      chain: "5ka",
      operationId: "op_fp_test_1",
    });
    expect(diffRoute.status).toBe(400);
    expect(diffRoute.payload.success).toBe(false);
    expect(diffRoute.payload.error).toBe("operationId уже использован для другой операции");
    expect(diffRoute.state).toEqual(first.state);
  });

  it("stripPiiFromText сохраняет «№», «½», текст между «<»/«>» и ISO-даты YYYY-MM-DD HH:MM, не ослабляя защиту от обходов", () => {
    // 1. Без NFKC-искажения «№» и «½», но с нормализацией полноширинного ASCII и \u3000
    expect(stripPiiFromText("Детский дом №5, ½ пачки")).toBe("Детский дом №5, ½ пачки");
    expect(stripPiiFromText("＋７\u3000９１２\u3000３４５\u3000６７\u3000８９")).toBe("[phone-redacted]");

    // 2. Обычные знаки сравнения «<» и «>» не съедают текст между ними
    expect(stripPiiFromText("Помощь 5 < 7 детям и > 3 семьям")).toBe("Помощь 5 7 детям и 3 семьям");
    const s0 = createInitialRootState();
    const reg = dispatchX5Action(s0, "POST", "/x5/region", {
      supportNote: "Помощь 5 < 7 детям и > 3 семьям, Детский дом №5",
    });
    expect(reg.status).toBe(200);
    expect(reg.state.x5.supportNote).toBe("Помощь 5 7 детям и 3 семьям, Детский дом №5");

    // 3. ISO-даты YYYY-MM-DD[ T]HH:MM не маскируются как телефон и проходят проверку экспорта
    expect(stripPiiFromText("Выдача 2026-12-07 10:00 и 2026-12-07T14:30, тел +7 912 345-67-89")).toBe(
      "Выдача 2026-12-07 10:00 и 2026-12-07T14:30, тел [phone-redacted]",
    );
    const cleanedEntry = sanitizeLedgerEntryForExport({
      receiptHash: "X5D-ISO1-01",
      date: "2026-12-07 10:00",
      chain: "5ka",
      source: "Сбор 2026-12-07 10:00 в Детский дом №5",
      amountRub: 100,
      basketsEq: 1,
      cityName: "Москва",
    });
    expect(cleanedEntry.date).toBe("2026-12-07 10:00");
    expect(cleanedEntry.source).toBe("Сбор 2026-12-07 10:00 в Детский дом №5");
  });

  it("152-ФЗ минимизация: /x5/profile нормализует birthday в 2000-MM-DD, не ломая старые сохранения", () => {
    const s0 = createInitialRootState();
    const nowMs = Date.UTC(2026, 4, 14, 12, 0, 0); // 2026-05-14
    const updated = dispatchX5Action(s0, "POST", "/x5/profile", { birthday: "1987-05-14" }, nowMs);
    expect(updated.status).toBe(200);
    expect(updated.state.x5.birthday).toBe("2000-05-14");
    const promosAfter = (updated.payload.data as any).promos as Array<{ id: string }>;
    expect(promosAfter.some((p) => p.id === "birthday-cashback-15")).toBe(true);

    // Старое сохранение с реальным годом рождения продолжает работать при чтении
    const legacyState = {
      ...s0,
      x5: { ...s0.x5, birthday: "1987-05-14" },
    };
    const readRes = dispatchX5Action(legacyState, "GET", "/x5/state", {}, nowMs);
    expect(readRes.status).toBe(200);
    const legacyPromos = (readRes.payload.data as any).promos as Array<{ id: string }>;
    expect(legacyPromos.some((p) => p.id === "birthday-cashback-15")).toBe(true);
  });

  it("/x5/charity/suspend отклоняет amountRub < 1 (0.5–0.99 ₽) и синхронизирует basketsDonated при переводе остатка", () => {
    const s0 = createInitialRootState();
    for (const tiny of [0.01, 0.5, 0.99]) {
      const res = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
        amountRub: tiny,
        chain: "5ka",
      });
      expect(res.status, `amountRub=${tiny}`).toBe(400);
      expect(res.payload.success).toBe(false);
      expect(res.state).toEqual(s0);
    }

    // Перевод только остатка (amountRub: 0, remainderRub: 600) увеличивает basketsDonated на тот же basketsEqTotal
    const beforeBaskets = s0.x5.basketsDonated;
    const remOnly = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      amountRub: 0,
      remainderRub: 600,
      chain: "5ka",
    });
    expect(remOnly.status).toBe(200);
    const remEntries = (remOnly.payload.data as any).remainderEntries as Array<{ basketsEq: number }>;
    const ledgerBaskets = remEntries.reduce((sum, e) => sum + e.basketsEq, 0);
    expect(ledgerBaskets).toBe(2);
    expect(remOnly.state.x5.basketsDonated - beforeBaskets).toBe(ledgerBaskets);
  });

  it("/x5/family/gift-food возвращает 400 при пустом списке семьи, а /x5/charity/holiday-basket не мутирует prevState", () => {
    const s0 = createInitialRootState();
    const emptyFamilyState = {
      ...s0,
      x5: {
        ...s0.x5,
        family: {
          ...s0.x5.family,
          members: [],
        },
      },
    };
    const giftRes = dispatchX5Action(emptyFamilyState, "POST", "/x5/family/gift-food", {
      memberId: "fam_mom",
      amountRub: 1000,
    });
    expect(giftRes.status).toBe(400);
    expect(giftRes.payload.success).toBe(false);
    expect(giftRes.state).toBe(emptyFamilyState);

    const basketRes = dispatchX5Action(s0, "POST", "/x5/charity/holiday-basket", {
      regionId: "sa",
      settlement: "city",
      budget: 5000,
    });
    expect(basketRes.status).toBe(200);
    expect(basketRes.payload.success).toBe(true);
    expect(basketRes.state).toBe(s0);
  });

  it("Трек помощи (buildImpactTrail + simulate-step) соблюдает 0-PII и не сохраняет вычисляемые товары/цены в X5State", () => {
    let st = createInitialRootState(1_765_000_000_000);
    const donated = dispatchX5Action(st, "POST", "/x5/event-donate", {
      amountRub: 1200,
      chain: "5ka",
      regionId: "sa",
      dietHousehold: "family_kids",
      operationId: "sec_impact_trail_1",
    });
    expect(donated.status).toBe(200);
    st = donated.state;
    const hash = donated.payload.data.receiptHash as string;

    const entry = st.x5.charityLedger.find((e) => e.receiptHash === hash)!;
    const trail = buildImpactTrail(entry);
    const trailStr = JSON.stringify(trail);
    expect(trailStr).not.toMatch(/\+7\s*\d{3}|@\w+\.|ул\.|д\.\s*\d+|кв\.\s*\d+|Иванов|Петров|Сидоров/i);
    expect(trail.restrictionsNote).toMatch(/алкогол|табак/i);

    const stepped = dispatchX5Action(st, "POST", "/x5/charity/impact/simulate-step", {
      receiptHash: hash,
      targetStatus: "issued",
    });
    expect(stepped.status).toBe(200);
    const stateJson = JSON.stringify(stepped.state);
    expect(stateJson).not.toContain("X5F-");
    expect(stateJson).not.toContain("unitPriceRub");
    expect(stepped.state.x5.impactStatusOverrides).toEqual({ [hash]: "issued" });
  });

  it("stripPiiFromText редактирует 20+ значные банковские счета РФ и паспорта с №/номер/N/#, не задевая заказы (A-F11)", () => {
    const cleaned = stripPiiFromText(
      "Счёт 40817810099910004312 и 40817810099910004312999, паспорт 4512 № 123456, серия 4512, номер 654321, p_4512_№_987654.csv от 06.12.2026",
    );
    expect(cleaned).not.toContain("40817810099910004312");
    expect(cleaned).not.toContain("123456");
    expect(cleaned).not.toContain("654321");
    expect(cleaned).not.toContain("987654");
    expect(cleaned).toContain("[card-redacted]");
    expect(cleaned).toContain("[passport-redacted]");
    expect(cleaned).toContain("06.12.2026");

    const safeOrder = stripPiiFromText("Заказ 2026 № 123456");
    expect(safeOrder).toContain("2026 № 123456");
  });
});
