import type { Aggregates, SeriesState } from "./types";
import { fearlessLockedChampions } from "./draft";

export interface BanRecommendation {
  champion: string;
  reason: string;
  evidence: string;
  priority: number; // higher = ban earlier
}

export const pct = (x: number): string => `${Math.round(x * 100)}%`;

export function championWinRate(data: Aggregates, champion: string): { winRate: number; games: number } {
  const s = data.champions[champion];
  if (!s || s.picks === 0) return { winRate: 0.5, games: 0 };
  return { winRate: s.wins / s.picks, games: s.picks };
}

/**
 * Data-backed ban recommendations against a specific opponent.
 * Combines the opponent's pick rate, their win rate on the champion, and
 * first-pick priority — always with the sample size attached, because a
 * tendency without an n is an opinion, not scouting.
 */
export function recommendBans(
  data: Aggregates,
  opponentTeam: string,
  state: SeriesState,
  limit = 5,
): BanRecommendation[] {
  const team = data.teams[opponentTeam];
  if (!team) return [];
  const locked = fearlessLockedChampions(state);
  const recs: BanRecommendation[] = [];

  for (const t of team.tendencies) {
    if (locked.has(t.champion)) continue; // already fearless-locked: banning wastes a slot
    const pickRate = t.picks / team.gamesAnalyzed;
    const winRate = t.picks > 0 ? t.wins / t.picks : 0;
    const firstPickRate = t.picks > 0 ? t.firstPicks / t.picks : 0;
    const priority = pickRate * 0.5 + Math.max(0, winRate - 0.5) * 0.7 + firstPickRate * 0.25;
    const bits: string[] = [];
    if (pickRate >= 0.25) bits.push(`picked in ${pct(pickRate)} of their games`);
    if (winRate >= 0.58 && t.picks >= 5) bits.push(`${pct(winRate)} win rate on it`);
    if (firstPickRate >= 0.4) bits.push(`first-picked ${pct(firstPickRate)} of the time`);
    if (bits.length === 0) continue;
    recs.push({
      champion: t.champion,
      reason: bits.join(" · "),
      evidence: `n=${t.picks} picks over ${team.gamesAnalyzed} games, patch ${data.patch}`,
      priority,
    });
  }
  return recs.sort((a, b) => b.priority - a.priority).slice(0, limit);
}

/** "How to win" style insight, in the shape the category brief asks for. */
export function headlineInsight(data: Aggregates, opponentTeam: string, state: SeriesState): string | null {
  const recs = recommendBans(data, opponentTeam, state, 1);
  if (recs.length === 0) return null;
  const team = data.teams[opponentTeam];
  const top = team.tendencies[0];
  if (!top) return null;
  const pickRate = top.picks / team.gamesAnalyzed;
  const fearlessRow = data.fearlessByGame[Math.min(state.currentGame, data.fearlessByGame.length - 1)];
  return (
    `${opponentTeam} pick ${top.champion} in ${pct(pickRate)} of Game ${state.currentGame + 1}s ` +
    `(n=${top.picks}/${team.gamesAnalyzed}). By this point in a Fearless series their comfort-pick ` +
    `share typically falls to ${pct(fearlessRow.comfortPickShare)} — removing ${recs[0].champion} ` +
    `(${recs[0].reason}) forces them deeper into their pool.`
  );
}
