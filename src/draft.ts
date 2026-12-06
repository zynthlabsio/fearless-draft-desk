import type { DraftStep, GameDraft, SeriesState, Side } from "./types";

/**
 * Standard professional pick/ban order (20 steps):
 * Ban phase 1 (6) -> Pick phase 1 (6) -> Ban phase 2 (4) -> Pick phase 2 (4).
 */
export const DRAFT_ORDER: DraftStep[] = [
  { side: "blue", kind: "ban" }, { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" }, { side: "red", kind: "ban" },
  { side: "blue", kind: "ban" }, { side: "red", kind: "ban" },
  { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" }, { side: "red", kind: "pick" },
  { side: "blue", kind: "pick" }, { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" },
  { side: "red", kind: "ban" }, { side: "blue", kind: "ban" },
  { side: "red", kind: "ban" }, { side: "blue", kind: "ban" },
  { side: "red", kind: "pick" },
  { side: "blue", kind: "pick" }, { side: "blue", kind: "pick" },
  { side: "red", kind: "pick" },
];

export function emptyGame(): GameDraft {
  return {
    bans: { blue: [], red: [] },
    picks: { blue: [], red: [] },
    winner: null,
  };
}

export function newSeries(format: 3 | 5, blueTeam: string, redTeam: string): SeriesState {
  return {
    format,
    blueTeam,
    redTeam,
    games: [emptyGame()],
    currentGame: 0,
    stepIndex: 0,
  };
}

/**
 * FEARLESS RULE: a champion PICKED in any earlier game of the series is
 * locked for BOTH teams for the rest of the series. Bans do not carry over.
 */
export function fearlessLockedChampions(state: SeriesState): Map<string, number> {
  const locked = new Map<string, number>();
  state.games.forEach((game, idx) => {
    if (idx >= state.currentGame) return;
    for (const side of ["blue", "red"] as Side[]) {
      for (const champ of game.picks[side]) locked.set(champ, idx + 1);
    }
  });
  return locked;
}

/** Champions unavailable right now: fearless-locked + banned/picked this game. */
export function unavailableChampions(state: SeriesState): Set<string> {
  const set = new Set<string>(fearlessLockedChampions(state).keys());
  const game = state.games[state.currentGame];
  for (const side of ["blue", "red"] as Side[]) {
    game.bans[side].forEach((c) => set.add(c));
    game.picks[side].forEach((c) => set.add(c));
  }
  return set;
}

export function currentStep(state: SeriesState): DraftStep | null {
  return state.stepIndex < DRAFT_ORDER.length ? DRAFT_ORDER[state.stepIndex] : null;
}

export function applySelection(state: SeriesState, champion: string): void {
  const step = currentStep(state);
  if (!step) return;
  const game = state.games[state.currentGame];
  if (step.kind === "ban") game.bans[step.side].push(champion);
  else game.picks[step.side].push(champion);
  state.stepIndex += 1;
}

export function undoLast(state: SeriesState): void {
  if (state.stepIndex === 0) return;
  state.stepIndex -= 1;
  const step = DRAFT_ORDER[state.stepIndex];
  const game = state.games[state.currentGame];
  if (step.kind === "ban") game.bans[step.side].pop();
  else game.picks[step.side].pop();
}

export function isDraftComplete(state: SeriesState): boolean {
  return state.stepIndex >= DRAFT_ORDER.length;
}

export function seriesScore(state: SeriesState): Record<Side, number> {
  const score: Record<Side, number> = { blue: 0, red: 0 };
  for (const g of state.games) if (g.winner) score[g.winner] += 1;
  return score;
}

export function seriesWinner(state: SeriesState): Side | null {
  const needed = Math.floor(state.format / 2) + 1;
  const score = seriesScore(state);
  if (score.blue >= needed) return "blue";
  if (score.red >= needed) return "red";
  return null;
}

/** Advance to the next game after a winner is recorded. Returns false when the series is over. */
export function advanceGame(state: SeriesState): boolean {
  if (seriesWinner(state)) return false;
  if (state.games.length >= state.format) return false;
  state.games.push(emptyGame());
  state.currentGame += 1;
  state.stepIndex = 0;
  return true;
}

/**
 * Live win-probability estimate for the current draft.
 * Logistic model over per-champion historical win rates (shrunk toward 50%
 * by sample size) plus a small blue-side first-pick edge. Deliberately
 * transparent: coaches see the inputs, not a black box.
 */
export function estimateWinProbability(
  state: SeriesState,
  championWinRate: (champion: string) => { winRate: number; games: number },
): number {
  const game = state.games[state.currentGame];
  const strength = (picks: string[]) =>
    picks.reduce((acc, champ) => {
      const { winRate, games } = championWinRate(champ);
      const shrink = games / (games + 12); // small samples count less
      return acc + (winRate - 0.5) * shrink;
    }, 0);
  const diff = strength(game.picks.blue) - strength(game.picks.red) + 0.012; // blue side edge
  return 1 / (1 + Math.exp(-diff * 6));
}
