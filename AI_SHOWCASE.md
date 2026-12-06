# AI Showcase — How Fearless Draft Desk was built with JetBrains AI tooling

*Bonus prize entry: "Best AI-Powered Workflow Story" — Cloud9 × JetBrains "Sky's The Limit" Hackathon 2026.*

## The workflow in one paragraph

Fearless Draft Desk was built by a solo developer directing AI coding agents inside JetBrains tools, with a strict split of responsibilities: the human owns the product decisions (which coach questions the tool must answer, what counts as evidence), and the agents own the typing. The project's rules for the agents are not vibes — they are written down in [`.junie/guidelines.md`](.junie/guidelines.md) and committed to this repo, so every agent session starts from the same constraints, including the GRID data-license rule that raw data and derivatives must never enter the repository.

## What the AI tooling actually did

1. **Junie (JetBrains AI coding agent)** — multi-file, guideline-driven changes. Example: adding a new tendency metric means touching the Python aggregate generator, the TypeScript types, the analysis module, and the UI. Junie was given the guideline file plus the acceptance check (`npm run build` must pass with strict TypeScript) and executed the change across all four layers in one pass, instead of the human context-switching between PyCharm and WebStorm.
2. **WebStorm + AI assistance** — the Fearless rules engine (`src/draft.ts`) was drafted conversationally, then hardened by the human against the actual Fearless rule set (picks lock across games for both teams; bans reset). WebStorm's type-aware rename/refactor kept the state model consistent while the shape of `SeriesState` evolved.
3. **PyCharm** — the aggregate generator was developed with AI-assisted completion, and its output was validated in PyCharm's debugger (aggregate sums vs. game counts) before the front end ever consumed it.

## The guardrail that mattered most

The single most valuable "AI workflow" artifact in this repo is not code — it is the **guideline file**. Encoding the data-license constraint ("aggregates only, never raw GRID files") as a standing instruction for every agent session turned a legal requirement into an automatic habit of the whole toolchain. The same pattern carries the product's statistical honesty rule: every number in the UI must show its sample size.

## Honest limitations

- AI-generated draft logic was **not** trusted blindly: the 20-step pick/ban order and the Fearless lock semantics were verified by hand against professional Fearless series, and the win-probability model is deliberately a transparent logistic formula (visible inputs) rather than a learned black box.
- The shipped aggregate dataset in this build is the real GRID output: `tools/etl_grid.py` reads the official starter dataset from a sibling checkout and emits aggregates only (1,694 pro games; bans and first picks recovered from the event feeds and validated game-by-game against the roster records). An earlier synthetic sample dataset was used during initial development and is kept in the repo only as a fixture.
