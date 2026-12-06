export type Side = "blue" | "red";
export type Role = "Top" | "Jungle" | "Mid" | "Bot" | "Support" | "All";

export interface ChampionStat {
  role: string;
  picks: number;
  bans: number;
  wins: number;
  firstPicks: number;
}

export interface TeamTendency {
  champion: string;
  picks: number;
  wins: number;
  firstPicks: number;
  bansAgainst: number;
}

export interface PlayerPoolEntry {
  champion: string;
  games: number;
  wins: number;
}

export interface PlayerPool {
  player: string;
  role: string;
  pool: PlayerPoolEntry[];
}

export interface TeamData {
  gamesAnalyzed: number;
  seriesAnalyzed: number;
  tendencies: TeamTendency[];
  players: PlayerPool[];
}

export interface FearlessGameRow {
  game: number;
  uniqueChampionsPerDraft: number;
  comfortPickShare: number;
  flexPickShare: number;
  avgBansOnOpponentComfort: number;
}

export interface Aggregates {
  source: string;
  patch: string;
  totalGamesAnalyzed: number;
  totalSeriesAnalyzed: number;
  champions: Record<string, ChampionStat>;
  teams: Record<string, TeamData>;
  fearlessByGame: FearlessGameRow[];
}

export interface DraftStep {
  side: Side;
  kind: "ban" | "pick";
}

export interface GameDraft {
  bans: Record<Side, string[]>;
  picks: Record<Side, string[]>;
  winner: Side | null;
}

export interface SeriesState {
  format: 3 | 5;
  blueTeam: string;
  redTeam: string;
  games: GameDraft[];
  currentGame: number; // 0-based index into games
  stepIndex: number; // index into DRAFT_ORDER
}
