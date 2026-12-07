import { describe, expect, it } from "vitest";
import { renderQrSvg } from "../src/components/qrSvg";
import { CITY_COMMUNITIES, STUDIO_REQUIRED_SLOTS } from "../src/core/catalogs";
import {
  computeHolidayTableMilestones,
  createInitialRootState,
  decorateX5State,
  dispatchX5Action,
} from "../src/core/engine";
import { rankLeague, spinGrantRoulette } from "../src/core/leagues";
import { INITIAL_COMMUNITIES } from "../src/data/campaigns";
import {
  CERTIFICATE_PRESETS,
  REGIONS_DATASET,
  buildHolidayApiResponse,
  buildHolidayBasket,
  calcItemPrice,
  groupItemsByDepartment,
} from "../src/core/pricing";
import {
  calculateRounding,
  computeReceiptHash,
  createCharityReceipt,
  ledgerToCsvExport,
  ledgerToJsonExport,
  sanitizeLedgerEntryForExport,
} from "../src/core/rounding";
import { LocalBrowserStoreClient } from "../src/core/transport";

describe("X5 Unified Core Engine (PR-3)", () => {
  it("loads all 85 Rosstat regions and 25 products cleanly", () => {
    expect(REGIONS_DATASET.regions.length).toBe(85);
    expect(REGIONS_DATASET.products.length).toBe(25);
    expect(CERTIFICATE_PRESETS).toEqual([5000, 3000, 2000, 1000]);
  });

  it("applies -5% charity discount and -14% Chizhik EDLP price reliably", () => {
    const prod = REGIONS_DATASET.products[0];
    const msk = REGIONS_DATASET.regions.find((r) => r.id === "mow")!;
    const p = calcItemPrice(prod, msk, "city", true);
    expect(p.discountedPrice).toBeLessThan(p.regionalPrice);
    expect(p.edlpPrice).toBeLessThan(p.regionalPrice);
    const full = calcItemPrice(prod, msk, "city", false);
    expect(full.discountedPrice).toBe(full.regionalPrice);
  });

  it("filters out oven-only, sugar-heavy, and heavy items for elderly/gentle profiles", () => {
    const basket = buildHolidayBasket({
      regionId: "mow",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "elderly", noSugar: true, gentleDiet: true, noOven: true },
    });
    expect(basket.items.length).toBeGreaterThan(3);
    expect(basket.items.every((i) => !i.requiresOven)).toBe(true);
    expect(basket.items.every((i) => i.tags.includes("no_sugar_ok"))).toBe(true);
    expect(basket.items.every((i) => i.tags.includes("elderly_ok"))).toBe(true);
    expect(basket.totalFinal).toBeLessThanOrEqual(5000);
  });

  it("shows regional buying-power difference between Yakutia and Krasnodar", () => {
    const yakutia = buildHolidayBasket({
      regionId: "sa",
      settlement: "village",
      budget: 3000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });
    const krasnodar = buildHolidayBasket({
      regionId: "kda",
      settlement: "village",
      budget: 3000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });
    expect(yakutia.region.priceIndex).toBeGreaterThan(krasnodar.region.priceIndex);
    const yQty = yakutia.items.reduce((s, i) => s + i.qty, 0);
    const kQty = krasnodar.items.reduce((s, i) => s + i.qty, 0);
    expect(kQty).toBeGreaterThanOrEqual(yQty);
  });

  it("respects excludedIds and department grouping in Holiday API response", () => {
    const resp = buildHolidayApiResponse({
      regionId: "mow",
      settlement: "city",
      budget: 5000,
      excludedIds: ["chicken", "sweets"],
      familyProfile: "all",
    });
    expect(resp.items.some((i) => i.id === "chicken" || i.id === "sweets")).toBe(false);
    const grouped = groupItemsByDepartment(resp.items);
    expect(Object.keys(grouped).length).toBeGreaterThan(1);
    expect(resp.totalEdlpRub).toBeLessThan(resp.totalRegRub);
  });

  it("calculates all 85 regions under 50 ms", () => {
    const t0 = performance.now();
    const results = REGIONS_DATASET.regions.map((r) =>
      buildHolidayBasket({
        regionId: r.id,
        settlement: "city",
        budget: 5000,
        x5CharityDiscount: true,
        diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
      }),
    );
    const elapsedMs = performance.now() - t0;
    expect(results.length).toBe(85);
    expect(elapsedMs).toBeLessThan(50);
  });

  it("produces deterministic X5D receipt hashes without random drift", () => {
    const h1 = computeReceiptHash("2026-12-01T12:00:00.000Z", "5ka", 437.5, "mow", "op-1");
    const h2 = computeReceiptHash("2026-12-01T12:00:00.000Z", "5ka", 437.5, "mow", "op-1");
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^X5D-[A-Z0-9]{8}-[A-Z0-9]{5}$/);

    const r1 = calculateRounding(490, 10);
    expect(r1.roundedTo).toBe(500);
    expect(r1.donationRub).toBe(10);

    const receipt = createCharityReceipt({
      chain: "chizhik",
      checkTotal: 463,
      roundedTo: 500,
      campaignId: "prazdnik",
      regionId: "kda",
      regionName: "Краснодарский край",
      cityName: "Краснодар",
      timestamp: "2026-12-01T12:00:00.000Z",
      operationId: "op-r1",
    });
    expect(receipt.donationRub).toBe(37);
    expect(receipt.hash).toMatch(/^X5D-[A-Z0-9]{8}-[A-Z0-9]{5}$/);
  });

  it("enforces 0-PII allowlist in both JSON and RFC-4180 CSV ledger exports", () => {
    const dirtyEntry = sanitizeLedgerEntryForExport({
      receiptHash: "X5D-AB12-CD",
      date: "05.12.2026 12:00",
      chain: "5ka",
      source: 'Округление "Пятёрочка"',
      amountRub: 150,
      basketsEq: 1,
      cityName: "Казань",
      ...({ phone: "+79991112233", email: "user@example.com", fio: "Иванов И.", card: "4276" } as object),
    });
    expect(dirtyEntry.date).toBe("05.12.2026 12:00");
    expect(Object.keys(dirtyEntry)).toEqual([
      "receiptHash",
      "date",
      "chain",
      "source",
      "amountRub",
      "basketsEq",
      "cityName",
    ]);

    const jsonText = ledgerToJsonExport([dirtyEntry], "2026-12-01T12:00:00.000Z");
    expect(jsonText).not.toContain("+79991112233");
    expect(jsonText).not.toContain("user@example.com");
    expect(jsonText).not.toContain("Иванов");

    const csvText = ledgerToCsvExport([dirtyEntry]);
    expect(csvText.startsWith("\uFEFF")).toBe(true);
    expect(csvText).toContain('"Округление ""Пятёрочка"""');
    expect(csvText).not.toContain("user@example.com");
  });

  it("guarantees weighted roulette targetAngleDeg lands inside winner wedge across 20 rolls", () => {
    const ranked = rankLeague(INITIAL_COMMUNITIES, "small");
    expect(ranked.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 20; i += 1) {
      const roll = i / 20;
      const res = spinGrantRoulette(ranked, roll);
      expect(res).not.toBeNull();
      if (!res) continue;
      expect(res.winnerIndex).toBe(ranked.findIndex((c) => c.id === res.winner.id));
      expect(res.targetAngleDeg).toBeGreaterThanOrEqual(res.sectorStartDeg);
      expect(res.targetAngleDeg).toBeLessThanOrEqual(res.sectorEndDeg);
    }
  });

  it("defaults studio sofa to visible cream_plaid and computes holiday table milestones", () => {
    const s = createInitialRootState(1796132000000);
    expect(s.x5.apartments.studio.cfg.sofa).toBe("cream_plaid");
    const m0 = computeHolidayTableMilestones(0);
    expect(m0.unlockedDishesCount).toBe(0);
    expect(m0.garlandLit).toBe(false);
    const m6 = computeHolidayTableMilestones(4600);
    expect(m6.unlockedDishesCount).toBe(6);
    expect(m6.garlandLit).toBe(true);
  });

  it("prevents double-credit when replaying operationId on event-donate", () => {
    const s0 = createInitialRootState(1796132000000);
    const op = { amountRub: 250, chain: "chizhik", operationId: "idem-donate-1" };
    const r1 = dispatchX5Action(s0, "POST", "/x5/event-donate", op, 1796132005000);
    expect(r1.payload.success).toBe(true);
    expect(r1.state.x5.donationsRub).toBe(s0.x5.donationsRub + 250);
    const pts1 = r1.state.x5.x5Points;

    const r2 = dispatchX5Action(r1.state, "POST", "/x5/event-donate", op, 1796132006000);
    expect(r2.payload.success).toBe(true);
    expect(r2.payload.data.idempotentReplay).toBe(true);
    expect(r2.state.x5.donationsRub).toBe(r1.state.x5.donationsRub);
    expect(r2.state.x5.x5Points).toBe(pts1);
  });

  it("handles wardrobe buy, insufficient funds guard, and equip cleanly", () => {
    let s = createInitialRootState(1796132000000);
    const buyOk = dispatchX5Action(s, "POST", "/x5/wardrobe/buy", {
      category: "hat",
      itemId: "hat_crown",
    });
    expect(buyOk.payload.success).toBe(true);
    s = buyOk.state;
    expect(s.x5.wardrobe.equipped.hat).toBe("hat_crown");

    // Equip unowned expensive item should fail
    const equipUnowned = dispatchX5Action(s, "POST", "/x5/wardrobe/equip", {
      category: "acc",
      itemId: "acc_aura",
    });
    expect(equipUnowned.payload.success).toBe(false);
    expect(equipUnowned.status).toBe(400);

    // Exhaust points -> buy should fail gracefully without mutating state
    s.x5.x5Points = 5;
    const buyFail = dispatchX5Action(s, "POST", "/x5/wardrobe/buy", {
      category: "acc",
      itemId: "acc_aura",
    });
    expect(buyFail.payload.success).toBe(false);
    expect(buyFail.state.x5.x5Points).toBe(5);
  });

  it("requires 12/12 studio decor slots before buying whitebox apartment", () => {
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 9999;

    const blocked = dispatchX5Action(s, "POST", "/x5/apartment/buy", {
      apartmentId: "whitebox_jk",
    });
    expect(blocked.payload.success).toBe(false);

    // Fill every studio slot
    for (const slot of STUDIO_REQUIRED_SLOTS) {
      s.x5.apartments.studio.cfg[slot] = s.x5.apartments.studio.cfg[slot] === "none" ? "filled_test" : s.x5.apartments.studio.cfg[slot];
    }
    const unlocked = dispatchX5Action(s, "POST", "/x5/apartment/buy", {
      apartmentId: "whitebox_jk",
    });
    expect(unlocked.payload.success).toBe(true);
    expect(unlocked.state.x5.apartments.whitebox_jk.unlocked).toBe(true);
    expect(unlocked.state.x5.activeApartment).toBe("whitebox_jk");
  });

  it("supports family food gifts and collective pool completion auto-equipping decor", () => {
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 1000;
    const giftRes = dispatchX5Action(s, "POST", "/x5/family/gift-food", {
      memberId: "fam_grandma",
      amountRub: 3000,
    });
    expect(giftRes.payload.success).toBe(true);
    s = giftRes.state;
    expect(s.x5.family.gifts[0].cityName).toBe(CITY_COMMUNITIES.find((c) => c.id === "c_myshkin")?.name);
    expect(s.x5.donationsRub).toBe(1750 + 3000);

    const poolCreate = dispatchX5Action(s, "POST", "/x5/family/pool/create", {
      isSelf: true,
      slot: "tv",
      itemId: "tv_modern",
    });
    expect(poolCreate.payload.success).toBe(true);
    s = poolCreate.state;
    const poolId = s.x5.family.pools[0].id;
    const targetCost = s.x5.family.pools[0].targetCost;

    const contribute = dispatchX5Action(s, "POST", "/x5/family/pool/contribute", {
      poolId,
      amount: targetCost,
      isFamilyChipIn: true,
    });
    expect(contribute.payload.success).toBe(true);
    expect(contribute.state.x5.family.pools[0].completed).toBe(true);
    expect(contribute.state.x5.apartments.studio.cfg.tv).toBe("tv_modern");
  });

  it("supports visit tracking, achievement claim co-funding, brand challenges, and suspended shelf", () => {
    let s = createInitialRootState(1796132000000);
    for (const sec of ["bathroom", "games", "deeds", "achievements"]) {
      s = dispatchX5Action(s, "POST", "/x5/visit", { section: sec }).state;
    }
    const dec = decorateX5State(s.x5);
    expect(dec.achievements.find((a) => a.id === "all_sections_tour")?.unlocked).toBe(true);

    const claim = dispatchX5Action(s, "POST", "/x5/achievements/claim", {
      id: "all_sections_tour",
    });
    expect(claim.payload.success).toBe(true);
    expect(claim.state.x5.donationsRub).toBe(s.x5.donationsRub);
    expect(claim.state.x5.charityLedger.length).toBe(s.x5.charityLedger.length);
    expect(claim.state.x5.x5Points).toBeGreaterThan(s.x5.x5Points);
    s = claim.state;

    const brandRes = dispatchX5Action(s, "POST", "/x5/charity/brand-purchase", {
      brandId: "chizhik_edlp",
      amountRub: 1000,
    });
    expect(brandRes.payload.success).toBe(true);
    expect(brandRes.payload.data.milestoneReached).toBe(true);
    s = brandRes.state;

    const suspendRes = dispatchX5Action(s, "POST", "/x5/charity/suspend", {
      productName: "Гречка 900 г",
      chain: "chizhik",
      amountRub: 150,
    });
    expect(suspendRes.payload.success).toBe(true);
    expect(suspendRes.state.x5.suspendedItemsCount).toBe(s.x5.suspendedItemsCount + 1);
  });

  it("handles game-finish with Chizhik 1.1x boost, roulette spin alignment, and unknown 404", () => {
    let s = createInitialRootState(1796132000000);
    const gf = dispatchX5Action(s, "POST", "/x5/game-finish", {
      gameId: "certificate",
      score: 200,
      won: true,
      chizhikBoost: true,
      pantryDrop: { id: "tangerines", name: "Мандарины", unit: "кг", category: "produce" },
    });
    expect(gf.payload.success).toBe(true);
    const reward = gf.payload.data.reward as { ratingGain: number; donatedAdded: number };
    expect(reward.ratingGain).toBe(220);
    expect(reward.donatedAdded).toBe(0);
    s = gf.state;

    const spin = dispatchX5Action(s, "POST", "/x5/roulette/spin", {
      league: "all",
      roll: 0.42,
    });
    expect(spin.payload.success).toBe(true);
    const d = spin.payload.data as unknown as {
      sectorStartDeg: number;
      sectorEndDeg: number;
      targetAngleDeg: number;
    };
    expect(d.targetAngleDeg).toBeGreaterThanOrEqual(d.sectorStartDeg);
    expect(d.targetAngleDeg).toBeLessThanOrEqual(d.sectorEndDeg);

    const notFound = dispatchX5Action(s, "GET", "/x5/nonexistent");
    expect(notFound.status).toBe(404);
    expect(notFound.payload.success).toBe(false);
  });

  it("persists state and enforces operationId idempotency in LocalBrowserStoreClient", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };

    const client1 = new LocalBrowserStoreClient(storage);
    const res1 = await client1.post("/x5/event-donate", {
      amountRub: 333,
      chain: "5ka",
      operationId: "persist-op-1",
    });
    expect(res1.success).toBe(true);
    const totalAfterFirst = (res1.data.x5 as { donationsRub: number }).donationsRub;

    // Fresh client instance reading same storage preserves donation
    const client2 = new LocalBrowserStoreClient(storage);
    const replay = await client2.post("/x5/event-donate", {
      amountRub: 333,
      chain: "5ka",
      operationId: "persist-op-1",
    });
    expect(replay.data.idempotentReplay).toBe(true);
    expect((replay.data.x5 as { donationsRub: number }).donationsRub).toBe(totalAfterFirst);

    const ledgerRes = await client2.get("/x5/charity/ledger");
    expect(ledgerRes.success).toBe(true);
    expect(typeof ledgerRes.data.csv).toBe("string");
    expect(typeof ledgerRes.data.json).toBe("string");

    client2.resetState();
    const afterReset = await client2.get("/x5/state");
    expect((afterReset.data.x5 as { donationsRub: number }).donationsRub).toBe(1750);
  });

  it("handles cook outcomes (ideal, burnt, raw, spoiled) cleanly", () => {
    const t0 = 1796132000000;
    const s0 = createInitialRootState(t0);
    // Real-time hunger decay (1% / 6m = 10%/h, ~2-3 feedings/day) + active play burn + floor at 5%
    const decayed = dispatchX5Action(s0, "POST", "/x5/hunger-tick", { burn: 2 }, t0 + 18 * 60_000);
    expect(decayed.state.x5.satiety).toBe(s0.x5.satiety - 5);
    const floored = dispatchX5Action(decayed.state, "POST", "/x5/hunger-tick", {}, t0 + 24 * 3600_000);
    expect(floored.state.x5.satiety).toBe(5);

    const ideal = dispatchX5Action(floored.state, "POST", "/x5/cook", {
      recipeId: "charlotte",
      title: "Шарлотка",
      outcome: "ideal",
      quality: 96,
    }, t0 + 24 * 3600_000);
    expect(ideal.state.x5.cookedMasterpieces.length).toBe(1);
    expect(ideal.state.x5.satiety).toBe(100);

    const burnt = dispatchX5Action(s0, "POST", "/x5/cook", {
      recipeId: "omelette",
      title: "Омлет",
      outcome: "burnt",
      quality: 20,
    }, t0);
    expect(burnt.state.x5.mood).toBeLessThan(s0.x5.mood);
    expect(burnt.state.x5.cleanliness).toBeLessThan(s0.x5.cleanliness);
  });

  it("supports wash dirty/clean states and mascot gender switching", () => {
    const s0 = createInitialRootState(1796132000000);
    const fem = dispatchX5Action(s0, "POST", "/x5/mascot", { gender: "female" });
    expect(fem.state.mascotGender).toBe("female");

    const dirty = dispatchX5Action(fem.state, "POST", "/x5/wash", { dirty: true });
    expect(dirty.state.x5.cleanliness).toBe(20);

    const clean = dispatchX5Action(dirty.state, "POST", "/x5/wash", { dirty: false });
    expect(clean.state.x5.cleanliness).toBe(100);
    expect(clean.state.x5.x5Points).toBe(dirty.state.x5.x5Points + 15);
  });

  it("handles region support switching, project proposals, and single-vote guard", () => {
    let s = createInitialRootState(1796132000000);
    s = dispatchX5Action(s, "POST", "/x5/region", {
      homeRegionId: "c_msk",
      supportedRegionId: "c_myshkin",
      supportNote: "Поддерживаю малый город",
    }).state;
    expect(s.x5.supportedRegionId).toBe("c_myshkin");

    const badProp = dispatchX5Action(s, "POST", "/x5/city/project/propose", {
      cityId: "c_myshkin",
      title: "Кр",
      summary: "Мало",
    });
    expect(badProp.payload.success).toBe(false);

    const goodProp = dispatchX5Action(s, "POST", "/x5/city/project/propose", {
      cityId: "c_myshkin",
      title: "Тёплая пекарня для пенсионеров",
      summary: "Организация горячих обедов и праздничных наборов в городе Мышкин.",
    });
    expect(goodProp.payload.success).toBe(true);
    const projId = (goodProp.payload.data.project as { id: string }).id;
    s = goodProp.state;

    // Duplicate vote on already-voted project yields 0 bonus points
    const vote2 = dispatchX5Action(s, "POST", "/x5/city/project/vote", {
      projectId: projId,
      cityId: "c_myshkin",
    });
    expect(vote2.payload.data.bonusPoints).toBe(0);
  });

  it("handles decor buy/equip, receipt scanning, and promo claims", () => {
    let s = createInitialRootState(1796132000000);
    s.x5.x5Points = 500;
    const decBuy = dispatchX5Action(s, "POST", "/x5/decor/buy", {
      apartmentId: "studio",
      slot: "tv",
      itemId: "tv_modern",
    });
    expect(decBuy.payload.success).toBe(true);
    s = decBuy.state;
    expect(s.x5.apartments.studio.cfg.tv).toBe("tv_modern");

    const rec = dispatchX5Action(s, "POST", "/x5/receipt", {
      items: [{ id: "eggs", name: "Яйца", qty: 4 }],
    });
    expect(rec.state.x5.purchasedProducts.find((p) => p.id === "eggs")?.qty).toBe(14);
    s = rec.state;

    const promo = dispatchX5Action(s, "POST", "/x5/promo/claim", {
      promoId: "charity-fresh-50",
    });
    expect(promo.payload.success).toBe(true);
    expect(promo.state.x5.claimedPromos.some((p) => p.id === "charity-fresh-50")).toBe(true);
  });

  it("returns weekly leaderboard with reset preview", () => {
    const s = createInitialRootState(1796132000000);
    const lb = dispatchX5Action(s, "GET", "/x5/leaderboard");
    expect(lb.payload.success).toBe(true);
    expect((lb.payload.data.leaderboard as { entries: unknown[] }).entries.length).toBeGreaterThanOrEqual(8);

    const rst = dispatchX5Action(s, "POST", "/x5/leaderboard/reset");
    expect(rst.payload.success).toBe(true);
    expect((rst.payload.data.leaderboard as { weekKey: string }).weekKey).toContain("-S");
  });

  it("supports event completion and region dataset endpoint", () => {
    const s = createInitialRootState(1796132000000);
    const done = dispatchX5Action(s, "POST", "/x5/event-complete", { eventId: "family" });
    expect(done.payload.success).toBe(true);
    expect(done.state.x5.events.completedIds).toContain("family");

    const regs = dispatchX5Action(done.state, "GET", "/x5/regions");
    expect(regs.payload.success).toBe(true);
    expect((regs.payload.data.dataset as { regions: unknown[] }).regions.length).toBe(85);
  });

  it("renders valid offline inline SVG QR code with >100 modules and zero external URLs", () => {
    const svg = renderQrSvg("X5-VYRUCHAEM|REG:sa|SET:village|BUD:5000|HASH:X5D-AB12-CD|N:11");
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('role="img"');
    expect(svg.replace("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:\/\//i);
    const rectCount = (svg.match(/<rect /g) || []).length;
    expect(rectCount).toBeGreaterThan(100);
  });

  it("routes basket remainder to user-chosen campaign and validates interactive challenge quiz + deck claim", () => {
    const s0 = createInitialRootState(1796132000000);
    const susp = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      productName: "Корзина «Праздник на стол» (Москва)",
      chain: "chizhik",
      amountRub: 4940,
      remainderRub: 60,
      remainderCampaignId: "elderly",
      operationId: "op_rem_route_1",
    });
    expect(susp.payload.success).toBe(true);
    expect(susp.payload.data.remainderRub).toBe(60);
    expect(
      susp.state.x5.charityLedger.some(
        (e) => /Остаток сертификата/.test(e.source) && /пожилым/i.test(e.source) && e.amountRub === 60,
      ),
    ).toBe(true);

    const badQuiz = dispatchX5Action(susp.state, "POST", "/x5/challenges/complete", {
      taskId: "ch_quiz_holiday",
      answer: "15",
      operationId: "op_quiz_bad",
    });
    expect(badQuiz.payload.success).toBe(false);

    const goodQuiz = dispatchX5Action(susp.state, "POST", "/x5/challenges/complete", {
      taskId: "ch_quiz_holiday",
      answer: "5",
      operationId: "op_quiz_good",
    });
    expect(goodQuiz.payload.success).toBe(true);
    expect(goodQuiz.state.x5.completedChallengeTasks).toContain("ch_quiz_holiday");
    expect(goodQuiz.state.x5.x5Points).toBe(susp.state.x5.x5Points + 120);

    // Повторный клейм уже выполненного quiz-задания не начисляет повторную награду
    const repeatQuiz = dispatchX5Action(goodQuiz.state, "POST", "/x5/challenges/complete", {
      taskId: "ch_quiz_holiday",
      answer: "5",
      operationId: "op_quiz_repeat",
    });
    expect(repeatQuiz.status).toBe(200);
    expect(repeatQuiz.payload.success).toBe(true);
    expect((repeatQuiz.payload.data as any).alreadyClaimed).toBe(true);
    expect((repeatQuiz.payload.data as any).rewardValue).toBe(0);
    expect(repeatQuiz.state.x5.x5Points).toBe(goodQuiz.state.x5.x5Points);
  });

  it("не-quiz задания челленджа требуют выполнения условия и защищены от повторного клейма", () => {
    const s0 = createInitialRootState();
    const pointsBefore = s0.x5.x5Points;
    const donationsBefore = s0.x5.donationsRub;
    const ledgerLenBefore = s0.x5.charityLedger.length;

    // Невыполненное задание с наградой в баллах (ch_xp_5000 требует 5000 ★)
    const unfulfilledPts = dispatchX5Action(s0, "POST", "/x5/challenges/complete", {
      taskId: "ch_xp_5000",
      operationId: "op_unfulfilled_xp_5000",
    });
    expect(unfulfilledPts.status).toBe(400);
    expect(unfulfilledPts.payload.success).toBe(false);
    expect(unfulfilledPts.payload.error).toContain("Сначала выполните условие задания");
    expect(unfulfilledPts.state.x5.x5Points).toBe(pointsBefore);
    expect(unfulfilledPts.state.x5.completedChallengeTasks).not.toContain("ch_xp_5000");

    // Невыполненное задание с наградой в рублях в реестр (ch_build_basket требует корзину)
    const unfulfilledRub = dispatchX5Action(s0, "POST", "/x5/challenges/complete", {
      taskId: "ch_build_basket",
      operationId: "op_unfulfilled_basket",
    });
    expect(unfulfilledRub.status).toBe(400);
    expect(unfulfilledRub.payload.success).toBe(false);
    expect(unfulfilledRub.payload.error).toContain("Сначала выполните условие задания");
    expect(unfulfilledRub.state.x5.donationsRub).toBe(donationsBefore);
    expect(unfulfilledRub.state.x5.charityLedger.length).toBe(ledgerLenBefore);
    expect(unfulfilledRub.state.x5.completedChallengeTasks).not.toContain("ch_build_basket");

    // Выполняем условие ch_build_basket через отправку корзины «Праздник на стол»
    const basketRes = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      productName: "Корзина «Праздник на стол» (г. Москва)",
      chain: "5ka",
      amountRub: 5000,
      operationId: "op_basket_for_challenge",
    });
    expect(basketRes.status).toBe(200);
    const pointsAfterBasket = basketRes.state.x5.x5Points;
    const donationsAfterBasket = basketRes.state.x5.donationsRub;
    const ledgerAfterBasket = basketRes.state.x5.charityLedger.length;

    const claimed = dispatchX5Action(basketRes.state, "POST", "/x5/challenges/complete", {
      taskId: "ch_build_basket",
      operationId: "op_claim_basket_task_1",
    });
    expect(claimed.status).toBe(200);
    expect(claimed.payload.success).toBe(true);
    expect(claimed.state.x5.completedChallengeTasks).toContain("ch_build_basket");
    expect(
      claimed.state.x5.x5Points > pointsAfterBasket ||
        claimed.state.x5.donationsRub > donationsAfterBasket,
    ).toBe(true);

    const pointsAfterClaim = claimed.state.x5.x5Points;
    const donationsAfterClaim = claimed.state.x5.donationsRub;
    const ledgerAfterClaim = claimed.state.x5.charityLedger.length;

    // Повторный клейм той же задачи с новым operationId — idempotent no-op без повторной награды
    const repeatClaim = dispatchX5Action(claimed.state, "POST", "/x5/challenges/complete", {
      taskId: "ch_build_basket",
      operationId: "op_claim_basket_task_2",
    });
    expect(repeatClaim.status).toBe(200);
    expect(repeatClaim.payload.success).toBe(true);
    expect((repeatClaim.payload.data as any).alreadyClaimed).toBe(true);
    expect((repeatClaim.payload.data as any).rewardValue).toBe(0);
    expect(repeatClaim.state.x5.x5Points).toBe(pointsAfterClaim);
    expect(repeatClaim.state.x5.donationsRub).toBe(donationsAfterClaim);
    expect(repeatClaim.state.x5.charityLedger.length).toBe(ledgerAfterClaim);
    expect(ledgerAfterClaim).toBe(ledgerAfterBasket);
    expect(donationsAfterClaim).toBe(donationsAfterBasket);
  });

  it("rejects malformed operationId on donation/suspend with 400 and selects league leader deterministically on /x5/roulette/spin without roll", () => {
    const s0 = createInitialRootState(1_765_000_000_000);
    const badDonate = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 50,
      chain: "5ka",
      operationId: "bad op id with spaces",
    });
    expect(badDonate.status).toBe(400);
    expect(badDonate.payload.success).toBe(false);
    expect(badDonate.state.x5.donationsRub).toBe(s0.x5.donationsRub);

    const badSuspend = dispatchX5Action(s0, "POST", "/x5/charity/suspend", {
      productName: "Гречка",
      chain: "5ka",
      amountRub: 150,
      operationId: "bad op id",
    });
    expect(badSuspend.status).toBe(400);
    expect(badSuspend.payload.success).toBe(false);
    expect(badSuspend.state.x5.donationsRub).toBe(s0.x5.donationsRub);

    const lb = dispatchX5Action(s0, "GET", "/x5/city-leaderboard?league=small", {});
    const expectedLeaderId = (lb.payload.data.cityLeaderboard as any).entries[0].id;
    const spinA = dispatchX5Action(s0, "POST", "/x5/roulette/spin", { league: "small" }, 1_765_000_001_000);
    const spinB = dispatchX5Action(s0, "POST", "/x5/roulette/spin", { league: "small" }, 1_765_099_999_000);
    expect(spinA.status).toBe(200);
    expect((spinA.payload.data.winner as any).id).toBe(expectedLeaderId);
    expect((spinB.payload.data.winner as any).id).toBe(expectedLeaderId);
  });
});
