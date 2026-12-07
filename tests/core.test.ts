import { describe, expect, it } from "vitest";
import {
  formatPilotSurveyClipboardText,
  PILOT_SURVEY_DISCLAIMER,
  PILOT_SURVEY_QUESTIONS,
} from "../src/core/pilotSurvey";
import { createInitialRootState, dispatchX5Action, splitAmountEqually } from "../src/core/engine";
import { computeFairnessPoints, rankLeague, spinGrantRoulette } from "../src/core/leagues";
import { CAMPAIGNS, INITIAL_COMMUNITIES } from "../src/data/campaigns";
import { CHARITY_EVENTS } from "../src/core/catalogs";
import { RUSSIAN_SETTLEMENTS, searchSettlements } from "../src/data/settlements";
import { REGIONS_DATASET, buildHolidayBasket } from "../src/core/pricing";
import {
  calculateRounding,
  computeReceiptHash,
  createCharityReceipt,
  receiptsToJsonExport,
} from "../src/core/rounding";

describe("Rosstat Regional Dataset & Holiday Basket Calculator", () => {
  it("contains all 85 regions of Russia and 25 base products", () => {
    expect(REGIONS_DATASET.regions.length).toBe(85);
    expect(REGIONS_DATASET.products.length).toBe(25);
  });

  it("never exceeds the certificate budget and applies 5% X5 charity discount", () => {
    const withDiscount = buildHolidayBasket({
      regionId: "per",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });

    expect(withDiscount.totalFinal).toBeLessThanOrEqual(5000);
    expect(withDiscount.savedByDiscount).toBeGreaterThan(0);
    expect(withDiscount.totalRaw - withDiscount.totalFinal).toBe(withDiscount.savedByDiscount);
  });

  it("reflects real regional price disparity (Yakutia village vs Krasnodar city)", () => {
    const south = buildHolidayBasket({
      regionId: "kda",
      settlement: "city",
      budget: 3000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });
    const north = buildHolidayBasket({
      regionId: "sa",
      settlement: "village",
      budget: 3000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });

    expect(south.items.length).toBeGreaterThan(north.items.length);
  });

  it("strictly filters out prohibited items for no-sugar, gentle diet, and no-oven", () => {
    const basket = buildHolidayBasket({
      regionId: "mow",
      settlement: "megapolis",
      budget: 5000,
      x5CharityDiscount: true,
      diet: { household: "elderly", noSugar: true, gentleDiet: true, noOven: true },
    });

    const ids = basket.items.map((i) => i.id);
    expect(ids).not.toContain("sweets");
    expect(ids).not.toContain("sausage");
    expect(ids).not.toContain("pickles");
    expect(ids).not.toContain("herring");
    expect(ids).not.toContain("baked_fish");
  });

  it("filters out all matching items when nut, citrus, dairy, gluten, fish, eggs, and pork allergies are active", () => {
    const basket = buildHolidayBasket({
      regionId: "mow",
      settlement: "city",
      budget: 5000,
      x5CharityDiscount: true,
      diet: {
        household: "family_kids",
        noSugar: false,
        gentleDiet: false,
        noOven: false,
        allergies: ["nuts", "citrus", "dairy", "gluten", "fish", "eggs", "pork"],
      },
    });
    const ids = basket.items.map((i) => i.id);
    for (const excluded of ["sweets", "tangerines", "milk", "cheese", "bread", "herring", "baked_fish", "eggs", "sausage"]) {
      expect(ids).not.toContain(excluded);
    }
    expect(ids).toContain("chicken");
    expect(ids).toContain("apples");
  });

  it("scales unlimited budgets (e.g. 500 000 RUB) into multiple family baskets without clamping", () => {
    const huge = buildHolidayBasket({
      regionId: "mow",
      settlement: "city",
      budget: 500000,
      x5CharityDiscount: true,
      diet: { household: "family_kids", noSugar: false, gentleDiet: false, noOven: false },
    });
    expect(huge.basketCount).toBeGreaterThan(50);
    expect(huge.totalFinal).toBeLessThanOrEqual(500000);
    expect(huge.totalFinal + huge.remaining).toBe(500000);
  });
});

describe("Rounding Engine & Transparent Proof Ledger (0 PII)", () => {
  it("rounds 399 -> 400 with +1 RUB for step 1 and step 10", () => {
    expect(calculateRounding(399, 1)).toEqual({
      checkTotal: 399,
      step: 1,
      roundedTo: 400,
      donationRub: 1,
    });
    expect(calculateRounding(399, 10)).toEqual({
      checkTotal: 399,
      step: 10,
      roundedTo: 400,
      donationRub: 1,
    });
  });

  it("rounds up cleanly for steps 50 and 100", () => {
    expect(calculateRounding(742, 50)).toEqual({
      checkTotal: 742,
      step: 50,
      roundedTo: 750,
      donationRub: 8,
    });
    expect(calculateRounding(1463, 100)).toEqual({
      checkTotal: 1463,
      step: 100,
      roundedTo: 1500,
      donationRub: 37,
    });
    expect(calculateRounding(500, 50)).toEqual({
      checkTotal: 500,
      step: 50,
      roundedTo: 550,
      donationRub: 50,
    });
  });

  it("generates deterministic verification hashes and PII-free JSON export", () => {
    const h1 = computeReceiptHash("2026-11-30T12:00:00.000Z", "5ka", 399, "per", "op-1");
    const h2 = computeReceiptHash("2026-11-30T12:00:00.000Z", "5ka", 399, "per", "op-1");
    expect(h1).toBe(h2);
    expect(h1.startsWith("X5D-")).toBe(true);

    const r = createCharityReceipt({
      chain: "chizhik",
      checkTotal: 399,
      roundedTo: 400,
      campaignId: "prazdnik",
      regionId: "per",
      regionName: "Пермский край",
      cityName: "Кунгур",
      timestamp: "2026-11-30T12:00:00.000Z",
      operationId: "op-1",
    });
    const parsed = JSON.parse(receiptsToJsonExport([r]));
    expect(parsed.privacyPolicy).toContain("0-PII");
    expect(parsed.totalEntries).toBe(1);
    expect(parsed.totalDonatedRub).toBe(1);
  });
});

describe("Fairness Leagues & Weighted Grant Roulette", () => {
  it("applies fairness coefficient so megacities cannot steamroll small towns", () => {
    const msk = INITIAL_COMMUNITIES.find((c) => c.id === "c_msk")!;
    const myshkin = INITIAL_COMMUNITIES.find((c) => c.id === "c_myshkin")!;
    expect(msk.fairnessCoef).toBe(0.15);
    expect(myshkin.fairnessCoef).toBeGreaterThanOrEqual(1.0);
    expect(computeFairnessPoints(msk)).toBe(Math.round(msk.rawDonationsRub * 0.15));
  });

  it("ranks leagues and probabilities sum to ~100%", () => {
    const smallLeague = rankLeague(INITIAL_COMMUNITIES, "small");
    const sumProb = smallLeague.reduce((s, c) => s + c.winProbabilityPct, 0);
    expect(sumProb).toBeGreaterThan(99);
    expect(sumProb).toBeLessThanOrEqual(100.5);

    const pickFirst = spinGrantRoulette(smallLeague, 0.01);
    const pickLast = spinGrantRoulette(smallLeague, 0.99);
    expect(pickFirst?.winner.id).toBe(smallLeague[0].id);
    expect(pickLast?.winner.id).toBe(smallLeague[smallLeague.length - 1].id);
  });
});

describe("Unified Engine Chizhik EDLP bonus & Holiday Table Milestones", () => {
  it("grants +10% rating/points bonus for Chizhik receipts vs Pyaterochka", () => {
    const s0 = createInitialRootState(1796132000000);
    const after5ka = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 1000,
      chain: "5ka",
    });
    const afterChizhik = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 1000,
      chain: "chizhik",
    });
    expect(Number(afterChizhik.payload.data.ratingEarned)).toBeGreaterThan(
      Number(after5ka.payload.data.ratingEarned),
    );
    expect(
      (afterChizhik.payload.data.x5 as { holidayTable: { unlockedDishesCount: number } }).holidayTable
        .unlockedDishesCount,
    ).toBeGreaterThanOrEqual(4);
  });
});

describe("Round-2 QA: campaign dates, equal split, settlements, auto-milestones, weekly news", () => {
  it("exposes exact calendar date bounds for Prazdnik and year-round campaigns", () => {
    const prazdnik = CAMPAIGNS.find((c) => c.id === "prazdnik");
    expect(prazdnik?.startDate).toBe("2026-12-01");
    expect(prazdnik?.endDate).toBe("2027-01-15");
    expect(prazdnik?.dateRangeLabel).toContain("01.12.2026");
    expect(prazdnik?.dateRangeLabel).toContain("15.01.2027");

    const yearRound = CAMPAIGNS.filter((c) => c.id !== "prazdnik");
    expect(yearRound.length).toBeGreaterThanOrEqual(3);
    for (const c of yearRound) {
      expect(c.startDate).toBe("2026-01-01");
      expect(c.endDate).toBe("2026-12-31");
      expect(c.dateRangeLabel).toContain("01.01.2026");
      expect(c.dateRangeLabel).toContain("31.12.2026");
    }
  });

  it("splits roundings and remainders equally across Profile-selected campaigns", () => {
    const split = splitAmountEqually(101, ["prazdnik", "elderly", "korzina"]);
    expect(split.map((s) => s.amountRub)).toEqual([34, 34, 33]);
    expect(split.reduce((sum, s) => sum + s.amountRub, 0)).toBe(101);

    let s = createInitialRootState(1796132000000);
    const profRes = dispatchX5Action(s, "POST", "/x5/profile", {
      selectedCampaignIds: ["prazdnik", "elderly"],
    });
    expect(profRes.payload.success).toBe(true);
    expect(profRes.state.x5.selectedCampaignIds).toEqual(["prazdnik", "elderly"]);
    s = profRes.state;

    const don = dispatchX5Action(s, "POST", "/x5/event-donate", {
      amountRub: 100,
      chain: "5ka",
      operationId: "op_split_round_1",
    });
    expect(don.payload.success).toBe(true);
    // appendLedgerEntry unshifts newest entries to the front
    const added = don.state.x5.charityLedger.slice(0, 2);
    expect(added.length).toBe(2);
    expect(added.reduce((sum, e) => sum + e.amountRub, 0)).toBe(100);
    expect(added[0]?.amountRub).toBe(50);
    expect(added[1]?.amountRub).toBe(50);
  });

  it("covers all 85 regions and finds Krasnodar Krai settlements + Moscow on query 'Мо'", () => {
    expect(new Set(RUSSIAN_SETTLEMENTS.map((s) => s.regionId)).size).toBe(85);
    const hits = searchSettlements("Мо", 30);
    expect(hits.some((h) => h.regionId === "kda" && /Моревка|Мостовской/.test(h.name))).toBe(true);
    expect(hits.some((h) => h.regionId === "mow" && /Москва/.test(h.name))).toBe(true);
  });

  it("assigns valid non-digit emojis to every CHARITY_EVENTS milestone", () => {
    expect(CHARITY_EVENTS.length).toBeGreaterThanOrEqual(4);
    for (const ev of CHARITY_EVENTS) {
      const emoji = (ev.emoji || "").trim();
      expect(typeof ev.emoji).toBe("string");
      expect(emoji.length).toBeGreaterThan(0);
      expect(/^\d/.test(emoji)).toBe(false);
    }
  });

  it("triggers crossing 3000 RUB milestone once automatically and never replays after completion", () => {
    const s0 = createInitialRootState(1796132000000);
    // Initial donationsRub = 1750; adding 1300 crosses 3000 ("festive")
    const cross = dispatchX5Action(s0, "POST", "/x5/event-donate", {
      amountRub: 1300,
      chain: "5ka",
      operationId: "op_cross_3000",
    });
    expect(cross.payload.success).toBe(true);
    expect((cross.payload.data.autoTriggerEvent as { id: string } | null)?.id).toBe("festive");
    expect(cross.state.x5.events.pendingAutoEventId).toBe("festive");

    const completed = dispatchX5Action(cross.state, "POST", "/x5/event-complete", {
      eventId: "festive",
    });
    expect(completed.payload.success).toBe(true);
    expect(completed.state.x5.events.playedAutoEventIds).toContain("festive");
    expect(completed.state.x5.events.pendingAutoEventId).toBeNull();

    const repeatDonate = dispatchX5Action(completed.state, "POST", "/x5/event-donate", {
      amountRub: 500,
      chain: "5ka",
      operationId: "op_after_festive",
    });
    expect(repeatDonate.payload.success).toBe(true);
    expect(repeatDonate.payload.data.autoTriggerEvent).toBeNull();
  });

  it("tracks voted city projects in weekly projectNewsFeed and advances on weekly reset", () => {
    let s = createInitialRootState(1796132000000);
    const lbBefore = dispatchX5Action(s, "GET", "/x5/city-leaderboard");
    const feedBefore = (
      lbBefore.payload.data.cityLeaderboard as {
        projectNewsFeed: { projectId: string; userVoted: boolean; latest: { headline: string } }[];
      }
    ).projectNewsFeed;
    expect(feedBefore.length).toBeGreaterThan(0);

    const voteRes = dispatchX5Action(s, "POST", "/x5/city/project/vote", {
      cityId: "c_msk",
      projectId: "p_msk_1",
    });
    expect(voteRes.payload.success).toBe(true);
    s = voteRes.state;

    const lbAfterVote = dispatchX5Action(s, "GET", "/x5/city-leaderboard");
    const feedAfterVote = (
      lbAfterVote.payload.data.cityLeaderboard as {
        projectNewsFeed: { projectId: string; userVoted: boolean; latest: { headline: string } }[];
      }
    ).projectNewsFeed;
    const votedNews = feedAfterVote.find((n) => n.projectId === "p_msk_1");
    expect(votedNews).toBeDefined();
    expect(votedNews?.userVoted).toBe(true);

    const resetRes = dispatchX5Action(s, "POST", "/x5/leaderboard/reset");
    expect(resetRes.payload.success).toBe(true);
    const feedAfterReset = (
      resetRes.payload.data.cityLeaderboard as {
        projectNewsFeed: { projectId: string; latest: { headline: string } }[];
      }
    ).projectNewsFeed;
    expect(feedAfterReset.length).toBeGreaterThan(0);
    const resetVoted = feedAfterReset.find((n) => n.projectId === "p_msk_1");
    expect(resetVoted?.latest.headline).not.toBe(votedNews?.latest.headline);
  });

  it("provides honest 0-PII pilot disclaimer and 5-question coordinator/family survey template", () => {
    expect(PILOT_SURVEY_DISCLAIMER).toContain("ещё не собраны");
    expect(PILOT_SURVEY_QUESTIONS).toHaveLength(5);
    const clip = formatPilotSurveyClipboardText();
    expect(clip).toContain("0-PII");
    expect(clip).toContain("5 000");
    for (const q of PILOT_SURVEY_QUESTIONS) {
      expect(clip).toContain(q);
    }
  });
});
