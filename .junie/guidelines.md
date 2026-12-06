# Junie project guidelines — Fearless Draft Desk

Context for the Junie AI coding agent working in this repository.

## Project

Static TypeScript web app (Vite, no framework) for League of Legends
coaching staffs:

- **Fearless Draft organizer** — full Bo3/Bo5 series draft board with the
  Fearless rule: champions picked in an earlier game are locked for both
  teams for the rest of the series (`src/draft.ts`).
- **Draft Tendency Analysis** — opponent pick/ban tendencies, recommended
  bans with sample sizes, player champion pools, and a Fearless
  game-by-game shift table (`src/analysis.ts`, data in
  `src/data/aggregates.json`).

## Hard rules

1. **GRID data license:** never add raw GRID files or derivatives
   (`.zst`, `.jsonl`, `.parquet`, `.sqlite`, `.duckdb`, decompressed feeds,
   extracted CSVs) to this repository. Only aggregated statistics may be
   committed. The ETL reads data from a sibling checkout via the
   `STL_DATA_DIR` environment variable.
2. Keep the app dependency-free at runtime (no framework); build tooling is
   Vite + TypeScript only.
3. Every statistic shown in the UI must carry its sample size — a tendency
   without an `n` is an opinion, not scouting.
4. TypeScript strict mode must stay clean: `npm run build` runs
   `tsc --noEmit` before bundling.

## Commands

- `npm run dev` — local dev server
- `npm run build` — type-check + production build to `dist/`
- `npm run data:sample` — regenerate the sample aggregate dataset
  (`tools/generate_sample_aggregates.py`, fixed seed)
