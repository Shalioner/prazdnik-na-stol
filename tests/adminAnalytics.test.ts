import { describe, expect, it } from "vitest";
import {
  renderCumulativeGrowthSvg,
  renderExecutiveImpactBarsSvg,
  renderExecutiveRosstatBarsSvg,
  renderPeriodBarsChartSvg,
} from "../src/components/analyticsCharts";
import {
  buildDemoCoordinatorPack,
  buildLiveAdminAnalytics,
  buildOrganizerReportCsv,
  buildOrganizerReportJson,
  buildPilotSimulationAnalytics,
  buildRosstatRegionalComparison,
  inferChannelFromSource,
  mergeCoordinatorReports,
} from "../src/core/analytics";
import {
  computeCupedMde,
  computeDistributionStats,
  computeSpcSeries,
  computeTwoProportionTest,
  computeWilsonInterval,
} from "../src/core/analyticsStats";
import { createInitialRootState, dispatchX5Action } from "../src/core/engine";
import { buildImpactTrail } from "../src/core/impactTrail";
import { computeFundRegionalImpact } from "../src/core/pricing";
import { parseAnalyticsTimestampMs } from "../src/core/timeWindow";
import type { AdminAnalyticsSnapshot } from "../src/core/types";

describe("Statistical engine (analyticsStats.ts)", () => {
  it("computes descriptive distribution stats, IQR, skewness, and Tukey outliers", () => {
    const sample = [10, 15, 20, 22, 25, 28, 30, 32, 35, 500];
    const dist = computeDistributionStats(sample);
    expect(dist.n).toBe(10);
    expect(dist.min).toBe(10);
    expect(dist.max).toBe(500);
    expect(dist.median).toBeCloseTo(26.5, 1);
    expect(dist.mean).toBeGreaterThan(dist.median);
    expect(dist.skewness).toBeGreaterThan(1);
    expect(dist.outliers).toEqual([500]);
    expect(dist.iqr).toBeGreaterThan(0);
    expect(dist.stdDev).toBeGreaterThan(0);
  });

  it("enforces strict Shewhart SPC thresholds (|z| >= 2.0 warning, |z| >= 3.0 anomaly), Wilson CI, z-test, and CUPED MDE", () => {
    const spc = computeSpcSeries([
      { label: "Д1", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д2", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д3", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д4", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д5", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д6", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д7", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д8", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д9", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д10", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д11", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д12", value: 100, opsCount: 10, familiesEq: 0.1 },
      { label: "Д13", value: 400, opsCount: 40, familiesEq: 0.4 },
    ]);
    expect(spc.anomalyCount).toBe(1);
    expect(spc.points[12].status).toBe("anomaly");
    expect(Math.abs(spc.points[12].zScore)).toBeGreaterThanOrEqual(3);
    for (const pt of spc.points) {
      if (pt.status === "anomaly") expect(Math.abs(pt.zScore)).toBeGreaterThanOrEqual(3);
      else if (pt.status === "warning") expect(Math.abs(pt.zScore)).toBeGreaterThanOrEqual(2);
      else expect(Math.abs(pt.zScore)).toBeLessThan(2);
    }

    // Check configurable moving-average window (I-MR sigma)
    const spcMa3 = computeSpcSeries(
      [
        { label: "01", value: 100, opsCount: 2, familiesEq: 0.02 },
        { label: "02", value: 110, opsCount: 2, familiesEq: 0.02 },
        { label: "03", value: 90, opsCount: 2, familiesEq: 0.02 },
        { label: "04", value: 105, opsCount: 2, familiesEq: 0.02 },
        { label: "05", value: 95, opsCount: 2, familiesEq: 0.02 },
        { label: "06", value: 102, opsCount: 2, familiesEq: 0.02 },
        { label: "07", value: 300, opsCount: 6, familiesEq: 0.06 },
      ],
      3,
    );
    expect(spcMa3.stdDev).toBeGreaterThan(0);
    expect(spcMa3.points[6].ma7).toBeCloseTo((95 + 102 + 300) / 3, 1);

    expect(parseAnalyticsTimestampMs("06.12.2026 14:30")).not.toBeNull();
    expect(parseAnalyticsTimestampMs("2026-12-06")).not.toBeNull();
    expect(parseAnalyticsTimestampMs("31.02.2026")).toBeNull();

    const wi = computeWilsonInterval(410, 780);
    expect(wi.lowPct).toBeLessThan(wi.pct);
    expect(wi.highPct).toBeGreaterThan(wi.pct);

    const zt = computeTwoProportionTest(410, 780, 86, 470);
    expect(zt.significant95).toBe(true);
    expect(zt.pValue).toBeLessThan(0.001);
    expect(zt.diffPct).toBeGreaterThan(30);

    const cuped = computeCupedMde({
      baselineRate: 0.183,
      mdeRelativePct: 20,
      alpha: 0.05,
      power: 0.8,
      cupedRho: 0.6,
    });
    expect(cuped.varianceReductionPct).toBeCloseTo(36.0, 1);
    expect(cuped.nPerGroupCuped).toBeLessThan(cuped.nPerGroupRaw);
  });
});

describe("Organizer monitoring & analytics (0-PII + regression suite)", () => {
  it("builds genuine 85-region Rosstat X5 vs non-X5 comparison (72 vs 13) without 1/X tautology", () => {
    const comp = buildRosstatRegionalComparison(1_000_000);
    expect(comp.regions).toHaveLength(85);
    expect(comp.groups).toHaveLength(2);
    const x5Grp = comp.groups.find((g) => g.group === "x5_present")!;
    const noX5Grp = comp.groups.find((g) => g.group === "no_x5")!;
    expect(x5Grp.n + noX5Grp.n).toBe(85);
    expect(x5Grp.n).toBe(72);
    expect(noX5Grp.n).toBe(13);
    expect(x5Grp.median).toBeLessThan(noX5Grp.median);
    expect(x5Grp.familiesAtMedian).toBeGreaterThan(noX5Grp.familiesAtMedian);
  });

  it("tracks live Tamagotchi, mini-game, donation, and QR antifraud actions with strict pilot isolation", () => {
    let state = createInitialRootState(1_765_000_000_000);

    // Before any real user donations, live breakdowns and A/B fields MUST remain isolated
    const initialSnap = dispatchX5Action(state, "GET", "/x5/admin/analytics", {}).payload.data
      .analytics as AdminAnalyticsSnapshot;
    expect(initialSnap.userDonatedRub).toBe(0);
    expect(initialSnap.chains.reduce((s, c) => s + c.amountRub, 0)).toBe(0);
    expect(initialSnap.channels.reduce((s, c) => s + c.amountRub, 0)).toBe(0);
    expect(initialSnap.donationTiers.reduce((s, t) => s + t.opsCount, 0)).toBe(0);
    expect(initialSnap.rosstatComparison.regions).toHaveLength(85);
    expect(initialSnap.cohortComparison).toBeNull();
    expect(initialSnap.retentionCurve).toBeNull();
    expect(initialSnap.abTests).toBeNull();

    expect(inferChannelFromSource("Бонус марки Красная цена")).toBe("brand");
    expect(inferChannelFromSource("Конверсия 100 ★ · Гречка")).toBe("shelf");
    expect(inferChannelFromSource("Остаток сертификата · Праздник")).toBe("direct");

    state = dispatchX5Action(state, "POST", "/x5/visit", { section: "room" }).state;
    state = dispatchX5Action(state, "POST", "/x5/wash", {}).state;
    state = dispatchX5Action(state, "POST", "/x5/cook", {
      recipeId: "syrniki",
      title: "Сырники",
      outcome: "ideal",
      inspectionScore: 95,
      timingScore: 92,
    }).state;
    state = dispatchX5Action(state, "POST", "/x5/game-finish", {
      gameId: "basket",
      score: 180,
      won: true,
      chizhikBoost: true,
    }).state;
    state = dispatchX5Action(state, "POST", "/x5/event-donate", {
      receiptTotal: 847,
      step: 50,
      chain: "5ka",
      operationId: "op_analytics_round_1",
    }).state;
    state = dispatchX5Action(state, "POST", "/x5/charity/suspend", {
      chain: "chizhik",
      amountRub: 600,
      productName: "Гречка",
      operationId: "op_analytics_shelf_1",
    }).state;

    state = dispatchX5Action(state, "POST", "/x5/admin/telemetry", { eventType: "basket_built" }).state;
    state = dispatchX5Action(state, "POST", "/x5/admin/telemetry", { eventType: "memo_printed" }).state;
    state = dispatchX5Action(state, "POST", "/x5/admin/telemetry", {
      eventType: "qr_issued",
      jti: "X5Q-1111-2222-3333",
      amountRub: 5000,
      regionId: "sa",
    }).state;
    state = dispatchX5Action(state, "POST", "/x5/admin/telemetry", {
      eventType: "qr_redeemed",
      jti: "X5Q-1111-2222-3333",
      amountRub: 5000,
      regionId: "sa",
    }).state;
    state = dispatchX5Action(state, "POST", "/x5/admin/telemetry", {
      eventType: "qr_blocked_410",
      jti: "X5Q-1111-2222-3333",
      amountRub: 5000,
      regionId: "sa",
    }).state;

    const badTel = dispatchX5Action(state, "POST", "/x5/admin/telemetry", { eventType: "drop_table" });
    expect(badTel.status).toBe(400);
    expect(badTel.state).toBe(state);

    const res = dispatchX5Action(state, "GET", "/x5/admin/analytics", {});
    expect(res.status).toBe(200);
    const snap = res.payload.data.analytics as AdminAnalyticsSnapshot;

    expect(snap.mode).toBe("live");
    expect(snap.isSimulation).toBe(false);
    expect(snap.userDonatedRub).toBe(603);
    expect(snap.userOperationsCount).toBe(2);
    expect(snap.donationDistribution.n).toBe(2);
    expect(snap.donationTiers.reduce((s, t) => s + t.opsCount, 0)).toBe(2);
    expect(snap.donationTiers.reduce((s, t) => s + t.amountRub, 0)).toBe(603);
    expect(snap.foodSetsEq).toBe(2);
    expect(snap.tamagotchi.totalTouches).toBe(
      snap.tamagotchi.visits +
        snap.tamagotchi.washCount +
        snap.tamagotchi.cookCount +
        snap.tamagotchi.wardrobePurchases +
        snap.tamagotchi.decorPurchases +
        snap.tamagotchi.deedsCompleted,
    );
    expect(snap.gamesAndLearn.miniGamesPlayed).toBe(1);
    expect(snap.gamesAndLearn.playsByGame.basket).toBe(1);
    expect(snap.antifraud.qrBlocked410).toBe(1);
    expect(snap.antifraud.idempotentOpsProcessed).toBe(2);
    expect(snap.antifraud.piiViolationsCount).toBe(0);

    const shelfCh = snap.channels.find((c) => c.channel === "shelf");
    const roundCh = snap.channels.find((c) => c.channel === "rounding");
    expect(shelfCh?.amountRub).toBe(600);
    expect(roundCh?.amountRub).toBe(3);
  });

  it("reconciles Pilot Simulation totals (1m default + all 9 presets + custom) across KPI, tiers, SPC & A/B", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;
    const sim = buildPilotSimulationAnalytics(medianRub, nowMs);

    expect(sim.mode).toBe("pilot_sim");
    expect(sim.isSimulation).toBe(true);
    expect(sim.userOperationsCount).toBeGreaterThan(2500);
    expect(sim.userDonatedRub).toBeGreaterThan(500_000);
    expect(sim.donorsCount).toBeLessThanOrEqual(sim.userOperationsCount);
    expect(sim.avgDonationRub).toBe(Math.round(sim.userDonatedRub / sim.userOperationsCount));

    // Exact cross-table reconciliation across KPI, distribution, 4 tiers, chains, channels & SPC
    expect(sim.donationDistribution.n).toBe(sim.userOperationsCount);
    expect(sim.donationTiers).toHaveLength(4);
    expect(sim.donationTiers.reduce((s, t) => s + t.opsCount, 0)).toBe(sim.userOperationsCount);
    expect(sim.donationTiers.reduce((s, t) => s + t.amountRub, 0)).toBe(sim.userDonatedRub);
    expect(sim.chains.reduce((s, c) => s + c.opsCount, 0)).toBe(sim.userOperationsCount);
    expect(sim.chains.reduce((s, c) => s + c.amountRub, 0)).toBe(sim.userDonatedRub);
    expect(sim.channels.reduce((s, c) => s + c.opsCount, 0)).toBe(sim.userOperationsCount);
    expect(sim.channels.reduce((s, c) => s + c.amountRub, 0)).toBe(sim.userDonatedRub);
    expect(sim.spcSeries.points.length).toBeGreaterThanOrEqual(30);
    expect(sim.spcSeries.points.length).toBeLessThanOrEqual(31);
    expect(sim.spcSeries.points.reduce((s, p) => s + p.opsCount, 0)).toBe(sim.userOperationsCount);
    expect(sim.spcSeries.points.reduce((s, p) => s + p.value, 0)).toBe(sim.userDonatedRub);
    expect(sim.spcSeries.anomalyCount).toBeGreaterThanOrEqual(1);
    for (const pt of sim.spcSeries.points) {
      if (pt.status === "anomaly") expect(Math.abs(pt.zScore)).toBeGreaterThanOrEqual(3);
    }

    // Physical check validity: rounding channel avg <= 100 RUB
    const roundingCh = sim.channels.find((c) => c.channel === "rounding")!;
    expect(roundingCh.opsCount).toBeGreaterThan(0);
    expect(roundingCh.amountRub / roundingCh.opsCount).toBeLessThanOrEqual(100);

    expect(sim.funnel[0].count).toBeGreaterThan(0);
    for (let i = 1; i < sim.funnel.length; i += 1) {
      expect(sim.funnel[i].count).toBeLessThanOrEqual(sim.funnel[i - 1].count);
    }

    expect(sim.retentionCurve).toHaveLength(5);
    expect(sim.abTests).toHaveLength(3);
    expect(sim.abTests!.every((t) => t.significant95)).toBe(true);

    // Every time preset + custom slice must maintain donorsCount <= opsCount and physical rounding <= 100
    for (const preset of ["1h", "24h", "3d", "7d", "1m", "3m", "6m", "9m", "1y"] as const) {
      const sliced = buildPilotSimulationAnalytics(medianRub, nowMs, { preset });
      expect(sliced.spcSeries.points.length, `preset ${preset}`).toBeGreaterThan(0);
      expect(sliced.userOperationsCount, `preset ${preset}`).toBeGreaterThan(0);
      expect(sliced.donorsCount, `preset ${preset}`).toBeLessThanOrEqual(sliced.userOperationsCount);
      const rCh = sliced.channels.find((c) => c.channel === "rounding");
      if (rCh && rCh.opsCount > 0) {
        expect(rCh.amountRub / rCh.opsCount, `preset ${preset} rounding avg`).toBeLessThanOrEqual(100);
      }
      if (preset === "1h" || preset === "24h" || preset === "3d") {
        expect(sliced.cohortComparison, `short preset ${preset}`).toBeNull();
      } else {
        expect(sliced.cohortComparison, `long preset ${preset}`).not.toBeNull();
      }
    }

    const customSlice = buildPilotSimulationAnalytics(medianRub, nowMs, {
      preset: "custom",
      fromIso: "2026-11-20",
      toIso: "2026-12-01",
    });
    expect(customSlice.dateRange?.preset).toBe("custom");
    expect(customSlice.spcSeries.points.length).toBeGreaterThanOrEqual(7);
    expect(customSlice.donorsCount).toBeLessThanOrEqual(customSlice.userOperationsCount);
  });

  it("merges multi-coordinator JSON reports losslessly with receiptHash & duplicate-file deduplication", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;
    const pack = buildDemoCoordinatorPack(nowMs);
    const merged = mergeCoordinatorReports(pack, medianRub, nowMs);

    expect(merged.ok).toBe(true);
    const snap = merged.snapshot!;
    expect(snap.mode).toBe("imported");
    expect(snap.isSimulation).toBe(false);
    expect(snap.importedMeta?.duplicatesSkipped).toBe(1);
    expect(snap.userOperationsCount).toBe(21);
    expect(snap.donorsCount).toBeLessThanOrEqual(snap.userOperationsCount);
    expect(snap.donationTiers.reduce((s, t) => s + t.opsCount, 0)).toBe(21);
    expect(snap.donationTiers.reduce((s, t) => s + t.amountRub, 0)).toBe(snap.userDonatedRub);
    expect(snap.chains.reduce((s, c) => s + c.amountRub, 0)).toBe(snap.userDonatedRub);
    expect(snap.channels.reduce((s, c) => s + c.amountRub, 0)).toBe(snap.userDonatedRub);
    expect(snap.gamesAndLearn.playsByGame.basket).toBe(36 + 24 + 28);
    expect(snap.gamesAndLearn.playsByGame.shelf_inspector).toBe(18 + 12 + 15);
    expect(snap.tamagotchi.wardrobePurchases).toBe(12 + 8 + 6);
    expect(snap.tamagotchi.decorPurchases).toBe(14 + 9 + 7);
    const rCh = snap.channels.find((c) => c.channel === "rounding")!;
    expect(rCh.amountRub / rCh.opsCount).toBeLessThanOrEqual(100);

    // Identical coordinator file uploaded twice must not inflate donors/tamagotchi counts
    const mergedWithDupFile = mergeCoordinatorReports([pack[0], pack[0]], medianRub, nowMs);
    expect(mergedWithDupFile.ok).toBe(true);
    const mergedSingleFile = mergeCoordinatorReports([pack[0]], medianRub, nowMs);
    expect(mergedWithDupFile.snapshot!.donorsCount).toBe(mergedSingleFile.snapshot!.donorsCount);
    expect(mergedWithDupFile.snapshot!.tamagotchiActiveCount).toBe(
      mergedSingleFile.snapshot!.tamagotchiActiveCount,
    );

    // Round-trip: exported pilot_sim JSON retains isSimulation: true
    const pilotJson = buildOrganizerReportJson(buildPilotSimulationAnalytics(medianRub, nowMs));
    const reimportedPilot = mergeCoordinatorReports(
      [{ fileName: "pilot.json", rawText: pilotJson }],
      medianRub,
      nowMs,
    );
    expect(reimportedPilot.ok).toBe(true);
    expect(reimportedPilot.snapshot!.isSimulation).toBe(true);

    const invalidRes = mergeCoordinatorReports([{ fileName: "bad.json", rawText: "{not-json" }], medianRub, nowMs);
    expect(invalidRes.ok).toBe(false);
  });

  it("builds deterministic 0-PII impact trails and transitions lifecycle via simulate-step", () => {
    const pooledTrail = buildImpactTrail({
      receiptHash: "X5D-POOL-01",
      date: "06.12.2026 14:15",
      chain: "5ka",
      source: "Округление чека · Пятёрочка",
      amountRub: 48,
      basketsEq: 0,
      cityName: "с. Моревка",
    });
    expect(pooledTrail.caseCode).toMatch(/^X5F-[A-Z0-9]{3}-[0-9]{4}$/);
    expect(pooledTrail.status).toBe("pooled");
    expect(pooledTrail.isPooledContribution).toBe(true);
    expect(pooledTrail.poolSharePct).toBeGreaterThan(0);
    expect(pooledTrail.poolSharePct).toBeLessThan(100);
    // k-anonymity: village "с. Моревка" must generalize to Krasnodar Krai
    expect(pooledTrail.locationLabel).not.toContain("Моревка");
    expect(pooledTrail.locationLabel).toContain("Краснодар");

    // Engine endpoints: GET /x5/charity/impact and POST /x5/charity/impact/simulate-step
    let st = createInitialRootState(1_765_000_000_000);
    const donate = dispatchX5Action(st, "POST", "/x5/event-donate", {
      receiptTotal: 853,
      step: 50,
      chain: "perekrestok",
      regionId: "ta",
      dietHousehold: "elderly",
      operationId: "impact_test_1",
    });
    expect(donate.status).toBe(200);
    st = donate.state;
    const hash = donate.payload.data.receiptHash as string;
    const getRes = dispatchX5Action(st, "GET", `/x5/charity/impact/${hash}`, {});
    expect(getRes.status).toBe(200);
    expect((getRes.payload.data.impact as { status: string }).status).toBe("pooled");

    const step1 = dispatchX5Action(st, "POST", "/x5/charity/impact/simulate-step", {
      receiptHash: hash,
    });
    expect(step1.status).toBe(200);
    expect(step1.payload.data.impactStatus).toBe("issued");
    expect((step1.payload.data.impact as { status: string }).status).toBe("issued");
    expect(step1.state.x5.impactStatusOverrides?.[hash]).toBe("issued");

    const step2 = dispatchX5Action(step1.state, "POST", "/x5/charity/impact/simulate-step", {
      receiptHash: hash,
    });
    expect(step2.status).toBe(200);
    expect(step2.payload.data.impactStatus).toBe("redeemed");
    expect(step2.state.x5.impactStatusOverrides?.[hash]).toBe("redeemed");
  });

  it("enforces 0-PII, strips demo seeds, and neutralizes CSV formula injection in organizer exports", () => {
    const state = createInitialRootState(1_765_000_000_000);
    state.x5.charityLedger.unshift({
      receiptHash: "X5D-TEST-1A",
      date: "06.12.2026 12:00",
      chain: "5ka",
      source: "=HYPERLINK(\"http://evil.example\") +7 999 123-45-67 test@example.com",
      amountRub: 500,
      basketsEq: 1,
      cityName: "+Казань",
    });

    const snap = buildLiveAdminAnalytics(state, null, 4500);
    const parsed = JSON.parse(buildOrganizerReportJson(snap)) as {
      format: string;
      donationTiers: { id: string; opsCount: number }[];
      entries: { receiptHash: string; source: string; cityName: string }[];
    };

    expect(parsed.format).toBe("x5-vyruchaem-organizer-report-v1");
    expect(parsed.donationTiers).toHaveLength(4);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].receiptHash).toBe("X5D-TEST-1A");
    expect(parsed.entries[0].source).not.toMatch(/999\s*123/);
    expect(parsed.entries[0].source).not.toContain("test@example.com");

    const csv = buildOrganizerReportCsv(snap);
    expect(csv.startsWith("\uFEFFРаздел;Показатель;Значение;Единица / пояснение;Режим и период")).toBe(true);
    expect(csv).not.toMatch(/^\uFEFF?#/m);
    expect(csv).toContain("'+Казань");
    expect(csv).not.toMatch(/;\+Казань;/);
  });

  it("handles UTF-8 BOM, rejects >2.5MB JSON, deduplicates overlapping file counters, and caps 7d retention curve at D7", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;

    // 7d retention horizon must not include D14 or D28
    const sim7d = buildPilotSimulationAnalytics(medianRub, nowMs, { preset: "7d" });
    expect(sim7d.retentionCurve?.map((p) => p.label)).toEqual(["D1", "D3", "D7"]);

    // UTF-8 BOM & overlapping re-export must not double-count participants/tamagotchi
    const pack = buildDemoCoordinatorPack(nowMs);
    const bomFirst = { fileName: pack[0].fileName, rawText: "\uFEFF" + pack[0].rawText };
    const firstParsed = JSON.parse(pack[0].rawText);
    firstParsed.generatedAtIso = "2026-12-06T23:59:00.000Z";
    const overlapSecond = { fileName: "coord-kazan-copy.json", rawText: JSON.stringify(firstParsed) };

    const singleRes = mergeCoordinatorReports([bomFirst], medianRub, nowMs);
    const overlapRes = mergeCoordinatorReports([bomFirst, overlapSecond], medianRub, nowMs);
    expect(singleRes.ok).toBe(true);
    expect(overlapRes.ok).toBe(true);
    expect(overlapRes.snapshot!.userOperationsCount).toBe(singleRes.snapshot!.userOperationsCount);
    expect(overlapRes.snapshot!.participantsCount).toBe(singleRes.snapshot!.participantsCount);
    expect(overlapRes.snapshot!.tamagotchi.visits).toBe(singleRes.snapshot!.tamagotchi.visits);

    // Oversized JSON (>2.5M chars) rejected cleanly
    const hugeRes = mergeCoordinatorReports(
      [{ fileName: "huge.json", rawText: "x".repeat(2_600_000) }],
      medianRub,
      nowMs,
    );
    expect(hugeRes.ok).toBe(false);
  });

  it("eliminates false 0 RUB edge drops on long periods (1y=12 months), handles partial SPC flags, and renders all 4 executive boardroom SVG charts", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;

    // 1y must produce 12 full monthly points with no zero-cliff anomalies
    const sim1y = buildPilotSimulationAnalytics(medianRub, nowMs, { preset: "1y" });
    expect(sim1y.spcSeries.points).toHaveLength(12);
    expect(sim1y.spcSeries.points[0].value).toBeGreaterThan(500_000);
    expect(sim1y.spcSeries.points[11].value).toBeGreaterThan(500_000);
    expect(sim1y.spcSeries.anomalyCount).toBe(0);

    // Every >=24h rolling preset has non-zero endpoints and exact ruble/ops totals
    for (const preset of ["24h", "3d", "7d", "1m", "3m", "6m", "9m", "1y"] as const) {
      const s = buildPilotSimulationAnalytics(medianRub, nowMs, { preset });
      const pts = s.spcSeries.points;
      expect(pts[0].value, `${preset} first`).toBeGreaterThan(0);
      expect(pts[pts.length - 1].value, `${preset} last`).toBeGreaterThan(0);
      const sumVal = pts.reduce((acc, p) => acc + p.value, 0);
      const sumOps = pts.reduce((acc, p) => acc + p.opsCount, 0);
      expect(Math.abs(sumVal - s.userDonatedRub)).toBeLessThan(0.05);
      expect(sumOps).toBe(s.userOperationsCount);
    }

    // Partial custom bucket must not trigger a false red anomaly
    const spcWithPartial = computeSpcSeries([
      { label: "01.12", value: 100, opsCount: 1, familiesEq: 0.02, isPartial: true },
      { label: "02.12", value: 10000, opsCount: 20, familiesEq: 2 },
      { label: "03.12", value: 10100, opsCount: 20, familiesEq: 2 },
      { label: "04.12", value: 9900, opsCount: 20, familiesEq: 2 },
      { label: "05.12", value: 10050, opsCount: 20, familiesEq: 2 },
      { label: "06.12", value: 9950, opsCount: 20, familiesEq: 2 },
      { label: "07.12", value: 200, opsCount: 1, familiesEq: 0.04, isPartial: true },
    ]);
    expect(spcWithPartial.anomalyCount).toBe(0);
    expect(spcWithPartial.points[0].status).toBe("normal");
    expect(spcWithPartial.points[6].status).toBe("normal");

    // 4 Executive Boardroom SVG charts render valid non-empty SVG markup
    const cumSvg = renderCumulativeGrowthSvg(sim1y.spcSeries, medianRub);
    const barsSvg = renderPeriodBarsChartSvg(sim1y.spcSeries, "₽ / мес.");
    const rosstatExecSvg = renderExecutiveRosstatBarsSvg(sim1y.rosstatComparison);
    const impactExecSvg = renderExecutiveImpactBarsSvg(sim1y.cohortComparison!);

    for (const [name, svg] of [
      ["cumulative", cumSvg],
      ["bars", barsSvg],
      ["rosstatExec", rosstatExecSvg],
      ["impactExec", impactExecSvg],
    ]) {
      expect(svg, `${name} svg tag`).toContain("<svg ");
      expect(svg, `${name} targets`).toContain("admin-tip-target");
    }
    expect(barsSvg.match(/<rect /g)?.length || 0).toBeGreaterThanOrEqual(24);
  });

  it("reconciles A/B cohort families strictly with total KPI, runs 1y under 20ms, and whitelists imported city/source against FIO/address leaks", () => {
    const medianRub = computeFundRegionalImpact(1_000_000).medianTableCostRub;
    const nowMs = 1_796_580_000_000;

    // 1. Speed & cohort reconciliation on 7d, 1m, 1y (best of 3 fresh-anchor runs < 20ms to avoid parallel-worker CPU jitter)
    buildPilotSimulationAnalytics(medianRub, nowMs - 120_000, { preset: "7d" });
    for (const preset of ["7d", "1m", "1y"] as const) {
      let bestMs = Number.POSITIVE_INFINITY;
      let snap = buildPilotSimulationAnalytics(medianRub, nowMs, { preset });
      if (preset === "1y") {
        for (let run = 0; run < 3; run += 1) {
          const t0 = performance.now();
          snap = buildPilotSimulationAnalytics(medianRub, nowMs + run * 60_000, { preset });
          bestMs = Math.min(bestMs, performance.now() - t0);
        }
        expect(bestMs).toBeLessThan(20);
      }
      const cc = snap.cohortComparison!;
      expect(cc).not.toBeNull();
      const sumCohorts = Number((cc.gamifiedFamiliesClosed + cc.nonGamifiedFamiliesClosed).toFixed(1));
      expect(Math.abs(sumCohorts - snap.familiesClosedReal)).toBeLessThanOrEqual(0.2);
      expect(cc.gamifiedFamiliesClosed).toBeLessThanOrEqual(snap.familiesClosedReal);
      expect(cc.gamifiedUsers + cc.nonGamifiedUsers).toBe(snap.participantsCount);
    }

    // 2. 0-PII boundary in mergeCoordinatorReports: FIO & street addresses must never pass into cityName or source
    const dirtyJson = JSON.stringify({
      schema: "x5-vyruchaem-organizer-report-v1",
      participantsCount: 2,
      entries: [
        {
          receiptHash: "X5D-PII1-AA",
          date: "06.12.2026, 12:00",
          chain: "5ka",
          source: "Иванов Иван Петрович +79123456789 ivan@mail.ru · Округление чека",
          amountRub: 500,
          basketsEq: 1,
          cityName: "ул. Ленина 15, Петров П.П.",
        },
        {
          receiptHash: "X5D-PII2-BB",
          date: "06.12.2026, 12:10",
          chain: "5ka",
          source: "Полка добра · неизвестный текст",
          amountRub: 300,
          basketsEq: 1,
          cityName: "с. Моревка",
        },
        {
          receiptHash: "X5D-9F3A8B1C2D4E-7A1F",
          date: "06.12.2026, 12:15",
          chain: "5ka",
          source: "Округление чека",
          amountRub: 999_999_999,
          basketsEq: 99_999,
          cityName: "г. Москва",
        },
        {
          receiptHash: "X5D-9F3A8B1C2D4E-7A2A",
          date: "06.12.2026, 12:20",
          chain: "5ka",
          source: "Округление чека",
          amountRub: 250,
          basketsEq: 1,
          cityName: "г. Москва",
        },
      ],
    });
    const merged = mergeCoordinatorReports([{ fileName: "dirty.json", rawText: dirtyJson }], medianRub, nowMs);
    expect(merged.ok).toBe(true);
    // Anomalous 999 999 999 RUB entry must be rejected, while valid 64-bit OpenAPI X5D hash passes!
    expect(merged.snapshot?.userDonatedRub).toBe(1050);
    expect(merged.snapshot?.ledgerEntries.some((e) => e.receiptHash === "X5D-9F3A8B1C2D4E-7A1F")).toBe(false);
    expect(merged.snapshot?.ledgerEntries.some((e) => e.receiptHash === "X5D-9F3A8B1C2D4E-7A2A")).toBe(true);
    const importedText = JSON.stringify({
      ledgerEntries: merged.snapshot?.ledgerEntries,
      topCities: merged.snapshot?.topCities,
      channels: merged.snapshot?.channels,
    });
    expect(importedText).not.toContain("Иванов");
    expect(importedText).not.toContain("Петров");
    expect(importedText).not.toContain("Ленина");
    expect(merged.snapshot?.topCities.some((c) => c.cityName === "РФ (обобщено)")).toBe(true);
    expect(merged.snapshot?.topCities.some((c) => c.cityName === "с. Моревка")).toBe(true);
  });
});
