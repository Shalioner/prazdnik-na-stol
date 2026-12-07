import type {
  LeagueCommunity,
  LeagueTier,
  RankedCommunity,
  RouletteSpinResult,
} from "./types";
import { fnv1aHash } from "./rounding";

export function computeFairnessPoints(community: LeagueCommunity): number {
  return Math.round(community.rawDonationsRub * community.fairnessCoef);
}

export function rankLeague(
  communities: LeagueCommunity[],
  tier: LeagueTier,
): RankedCommunity[] {
  const filtered = communities.filter((c) => c.tier === tier);
  const withPoints = filtered.map((c) => ({
    ...c,
    fairnessPoints: computeFairnessPoints(c),
  }));
  const totalPoints = withPoints.reduce((acc, c) => acc + c.fairnessPoints, 0);

  return withPoints
    .map((c) => ({
      ...c,
      winProbabilityPct:
        totalPoints > 0
          ? Number(((c.fairnessPoints / totalPoints) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.fairnessPoints - a.fairnessPoints);
}

export function computeLiveFairness(
  cityId: string,
  activeBuyersPerHour: number,
  leagueFilter: string,
  minLeagueBuyers: number,
  tickSlice: number,
): { liveBuyersPerHour: number; fairnessCoef: number } {
  const baseBuyers = Number(activeBuyersPerHour || 2000);
  const seed = fnv1aHash(`${cityId}:${tickSlice}`);
  const wave = ((seed % 61) - 30) / 1000;
  const liveBuyersPerHour = Math.max(250, Math.round(baseBuyers * (1 + wave)));
  const rawCoef =
    leagueFilter === "all"
      ? Math.max(0.0005, Math.min(1.0, 420 / liveBuyersPerHour))
      : Math.max(0.08, Math.min(1.0, minLeagueBuyers / liveBuyersPerHour));
  const fairnessCoef =
    rawCoef < 0.02 ? Number(rawCoef.toFixed(4)) : Number(rawCoef.toFixed(3));
  return { liveBuyersPerHour, fairnessCoef };
}

/**
 * Deterministic weighted grant roulette.
 * Wheel angles go [0, 360) clockwise from 12 o'clock pointer;
 * targetAngleDeg always falls strictly inside [sectorStartDeg, sectorEndDeg] of the winner.
 */
export function spinGrantRoulette<
  T extends { id: string; name: string; fairnessPoints: number },
>(ranked: T[], roll = Math.random()): RouletteSpinResult<T> | null {
  if (ranked.length === 0) return null;
  const weights = ranked.map((c) => Math.max(1, c.fairnessPoints));
  const total = weights.reduce((s, w) => s + w, 0);
  const clampedRoll = Math.min(Math.max(Number.isFinite(roll) ? roll : 0.5, 0), 0.999999);
  const targetCursor = clampedRoll * total;

  let acc = 0;
  let winnerIndex = ranked.length - 1;
  let winnerWeight = weights[winnerIndex];
  let startWeight = 0;

  for (let i = 0; i < ranked.length; i += 1) {
    const w = weights[i];
    if (targetCursor < acc + w || i === ranked.length - 1) {
      winnerIndex = i;
      winnerWeight = w;
      startWeight = acc;
      break;
    }
    acc += w;
  }

  const sectorStartDeg = Number(((startWeight / total) * 360).toFixed(4));
  const sectorEndDeg = Number((((startWeight + winnerWeight) / total) * 360).toFixed(4));
  const span = Math.max(0.01, sectorEndDeg - sectorStartDeg);
  const rawDeg = clampedRoll * 360;
  // Clamp at least 5% inside sector edges so UI pointer never hovers right on divider line
  const safeMin = sectorStartDeg + span * 0.08;
  const safeMax = sectorEndDeg - span * 0.08;
  const targetAngleDeg = Number(
    Math.min(safeMax, Math.max(safeMin, rawDeg)).toFixed(4),
  );

  return {
    winner: ranked[winnerIndex],
    winnerIndex,
    sectorStartDeg,
    sectorEndDeg,
    targetAngleDeg,
  };
}
