# Fearless Draft Desk

**A Modular Draft Organizer (Fearless Draft ready) + Draft Tendency Analysis tool for League of Legends coaching staffs.**

Built for the **Cloud9 × JetBrains "Sky's The Limit" Hackathon 2026 — Category 2 (LoL): Macro Scouting & Draft Management System**.

**▶ Live demo: https://zynthlabsio.github.io/fearless-draft-desk/** — no install, runs entirely in the browser.

Coaches still prep drafts in spreadsheets: one tab per opponent, hand-copied pick rates, and no tool that understands how a **Fearless Draft** series actually evolves — where every champion picked in Game 1 is gone for the rest of the series. Fearless Draft Desk replaces that spreadsheet chaos with one desk: run the whole series draft, watch the champion pool shrink under Fearless rules, and get ban recommendations backed by numbers (with sample sizes), not vibes.

## Features

- **Full Fearless Draft series simulator (Bo3 / Bo5)**
  - Standard professional pick/ban order (6 bans → 6 picks → 4 bans → 4 picks) with a live phase indicator and per-slot highlighting.
  - **Fearless lock rule enforced:** any champion *picked* in an earlier game is locked for **both** teams for the rest of the series, shown with a `G<game>` badge on the champion grid; the pool visibly shrinks game by game. Bans reset each game, exactly like real Fearless rules.
  - Undo, series score strip, per-game history, and series-winner detection.
- **Draft Tendency Analysis panel** (for the scouted opponent)
  - Most-played champions with pick rate, win rate, first-pick count, and bans received — every figure with its sample size.
  - **Recommended bans** computed from the opponent's pick rate, win rate, and first-pick priority, each with a written reason and evidence line (`n=… picks over … games, patch …`). Champions already Fearless-locked are automatically excluded — no wasted ban slots.
  - A headline "how to win" insight in the shape coaches actually ask about: who the opponent leans on in Game 1, and how their comfort-pick share collapses by Fearless Game 3–5.
  - **Fearless shift table:** comfort-pick share, flex-pick share, and average bans on comfort picks by game number.
  - **Player champion pools** for all five roles of the scouted team.
- **Live draft win-probability estimate** that updates with every pick: a transparent logistic model over historical champion win rates (shrunk by sample size) plus a small blue-side edge. The inputs are visible in the tendency panel — no black box.
- **One-page prep sheet:** print view (🖨️ button) that turns the board + tendency panel into a clean handout for the booth.
- Champion search + role filters; zero runtime dependencies; deployable as a static site so anyone (including judges) can open it with no install.

## Run it locally

```bash
npm install
npm run dev        # dev server (Vite)
npm run build      # type-check (tsc --noEmit) + production build into dist/
npm run preview    # serve the production build
```

## Methodology

1. **Aggregate, don't hoard.** An offline ETL reads pro-play draft data and emits only *aggregated* statistics (pick/ban counts, win rates, first-pick rates, per-player pools, per-game Fearless aggregates) as a single JSON file the static app imports. Row-level data never reaches the browser — or this repository (see licensing below).
2. **Tendencies with receipts.** Every recommendation is a deterministic function of the aggregates: priority = pick rate + win-rate edge + first-pick rate, and the UI always prints the underlying `n`. Small samples are shrunk toward 50% in the win-probability model so a 2-game wonder pick can't hijack the estimate.
3. **Rules as code.** The Fearless lock, the 20-step draft order, and series progression live in one pure TypeScript module (`src/draft.ts`), separate from rendering, so the rules can be unit-tested and reused (e.g. by a future live-draft overlay).

## JetBrains tooling (how this was built)

Stage One of the judging criteria requires real use of JetBrains tools; this project uses them across the whole pipeline, and the configuration folders are committed to this repo as supporting evidence (as the hackathon organizers encourage):

- **WebStorm** — primary IDE for the TypeScript front end: type-aware refactoring of the draft engine, the committed project code style (`.idea/codeStyles/Project.xml`, 2-space, double quotes, enforced semicolons), and the built-in debugger for draft-state transitions.
- **PyCharm** — the data side: the aggregate generator / ETL scripts in `tools/` were written and run in PyCharm, using its Python debugger to validate aggregate consistency before anything reached the front end.
- **Junie (JetBrains AI coding agent)** — used for guided, multi-file changes (e.g. propagating a new aggregate field from the Python generator through the TypeScript types into the UI). The project-specific rules Junie follows live in [`.junie/guidelines.md`](.junie/guidelines.md) — including the GRID data-license rule — and the workflow story is written up in [`AI_SHOWCASE.md`](AI_SHOWCASE.md).

Committed evidence: [`.idea/`](.idea/) (project module, VCS mapping, code style) and [`.junie/guidelines.md`](.junie/guidelines.md).

## Data & licensing

- Draft data comes from the **official GRID starter dataset** for this hackathon (`cloud9esports/stl-hackathon-2026-grid-starter`). That data is proprietary and licensed only for building this hackathon project.
- **Raw GRID files and any derivatives (decompressed feeds, extracted CSV/Parquet/SQLite, caches) are NEVER committed to this repository** — the ETL reads them from a sibling checkout via the `STL_DATA_DIR` environment variable, and `.gitignore` blocks `*.zst`, `*.jsonl`, `*.parquet`, `*.sqlite`, and `*.duckdb`. Only code and **aggregated results** live here, which the license allows.
- ✅ **Current build runs on the real GRID aggregates.** `src/data/aggregates.json` shipped in this repo was produced by `tools/etl_grid.py` from the official GRID starter dataset: **1,694 games / 728 series** of pro LoL (LCK, LEC, LTA North/South, LCS; patches 15.1–16.17), 154 champions and 38 teams. Picks, wins and player pools come from the dataset's meta tables; bans and first picks are recovered from the per-series event feeds and only counted for games whose feed pick set exactly matches the roster record (1,670 of 1,694 games). The earlier synthetic sample generator (`tools/generate_sample_aggregates.py`) is kept only as a development fixture.

## Project layout

```
src/
  draft.ts        Fearless rules engine: draft order, locks, series state, win-probability model
  analysis.ts     Tendency computations + ban recommendations
  main.ts         UI rendering & wiring
  types.ts        Shared types
  data/aggregates.json   Aggregate tendency dataset (real GRID output — see above)
tools/
  etl_grid.py                     GRID -> aggregates ETL (reads STL_DATA_DIR, emits aggregates only)
  generate_sample_aggregates.py   Sample aggregate generator (dev fixture, fixed seed)
.idea/            WebStorm/PyCharm project config (committed as tooling evidence)
.junie/           Junie agent guidelines (committed as tooling evidence)
AI_SHOWCASE.md    AI-powered workflow story (bonus prize entry)
```

## Status

v1.1 — working draft organizer + tendency panel running on the **real GRID aggregates** (1,694 pro games), **live on GitHub Pages** (link above; auto-deployed from `main` via GitHub Actions). Next: unit tests for the rules engine and the ≤3-minute demo video.

## License

[MIT](LICENSE) © Zynth Labs
