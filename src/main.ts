import aggregatesJson from "./data/aggregates.json";
import {
  DRAFT_ORDER,
  advanceGame,
  applySelection,
  currentStep,
  estimateWinProbability,
  fearlessLockedChampions,
  isDraftComplete,
  newSeries,
  seriesScore,
  seriesWinner,
  undoLast,
  unavailableChampions,
} from "./draft";
import { championWinRate, headlineInsight, pct, recommendBans } from "./analysis";
import type { Aggregates, Role, SeriesState, Side } from "./types";
import "./styles.css";

const data = aggregatesJson as Aggregates;
const TEAM_NAMES = Object.keys(data.teams);
const CHAMPION_NAMES = Object.keys(data.champions).sort();

let state: SeriesState = newSeries(5, "Cloud9 Kia", "T1");
let roleFilter: Role = "All";
let search = "";

const app = document.getElementById("app")!;

function el(html: string): HTMLElement {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function slotsHtml(side: Side): string {
  const game = state.games[state.currentGame];
  const step = currentStep(state);
  const pickSlots = [0, 1, 2, 3, 4]
    .map((i) => {
      const champ = game.picks[side][i];
      const isNext =
        step?.kind === "pick" && step.side === side &&
        game.picks[side].length === i;
      return `<div class="slot pick ${champ ? "filled" : ""} ${isNext ? "next" : ""}">${champ ? esc(champ) : "—"}</div>`;
    })
    .join("");
  const banSlots = [0, 1, 2, 3, 4]
    .map((i) => {
      const champ = game.bans[side][i];
      const isNext =
        step?.kind === "ban" && step.side === side &&
        game.bans[side].length === i;
      return `<div class="slot ban ${champ ? "filled" : ""} ${isNext ? "next" : ""}">${champ ? esc(champ) : "✕"}</div>`;
    })
    .join("");
  return `<div class="slots"><div class="slot-row">${pickSlots}</div><div class="slot-row bans">${banSlots}</div></div>`;
}

function seriesStripHtml(): string {
  const score = seriesScore(state);
  const dots = state.games
    .map((g, i) => {
      const cls = i === state.currentGame ? "current" : g.winner ? "done" : "";
      const label = g.winner ? (g.winner === "blue" ? "B" : "R") : `${i + 1}`;
      return `<span class="game-dot ${cls}" title="Game ${i + 1}">${label}</span>`;
    })
    .join("");
  return `<div class="series-strip">${dots}<span class="score">${esc(state.blueTeam)} ${score.blue} — ${score.red} ${esc(state.redTeam)}</span></div>`;
}

function championGridHtml(): string {
  const unavailable = unavailableChampions(state);
  const locked = fearlessLockedChampions(state);
  const step = currentStep(state);
  const cards = CHAMPION_NAMES.filter((name) => {
    const stat = data.champions[name];
    if (roleFilter !== "All" && stat.role !== roleFilter) return false;
    if (search && !name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  })
    .map((name) => {
      const stat = data.champions[name];
      const isOut = unavailable.has(name);
      const lockGame = locked.get(name);
      const presence = stat.picks + stat.bans > 0
        ? (stat.picks + stat.bans) / Math.max(1, data.totalGamesAnalyzed)
        : 0;
      const cls = ["champ", isOut ? "out" : "", lockGame ? "fearless-locked" : ""].join(" ");
      const badge = lockGame ? `<span class="lock-badge">G${lockGame}</span>` : "";
      return `<button class="${cls}" data-champ="${esc(name)}" ${isOut || !step ? "disabled" : ""}>
        <span class="champ-name">${esc(name)}${badge}</span>
        <span class="champ-meta">${esc(stat.role)} · P/B ${pct(presence)}</span>
      </button>`;
    })
    .join("");
  return `<div class="champ-grid">${cards || '<p class="muted">No champions match the filter.</p>'}</div>`;
}

function winBarHtml(): string {
  const p = estimateWinProbability(state, (c) => championWinRate(data, c));
  return `<div class="winbar-wrap">
    <div class="winbar-labels"><span>${esc(state.blueTeam)} ${pct(p)}</span><span>${pct(1 - p)} ${esc(state.redTeam)}</span></div>
    <div class="winbar"><div class="winbar-blue" style="width:${(p * 100).toFixed(1)}%"></div></div>
    <p class="muted small">Live estimate from historical champion win rates in the aggregate dataset (sample-size shrunk) + blue-side edge. Transparent model — inputs visible in the tendency panel.</p>
  </div>`;
}

function tendencyHtml(): string {
  const opponent = state.redTeam;
  const team = data.teams[opponent];
  const rows = team.tendencies
    .slice(0, 10)
    .map((t) => {
      const wr = t.picks ? t.wins / t.picks : 0;
      return `<tr><td>${esc(t.champion)}</td><td>${t.picks}</td><td>${pct(t.picks / team.gamesAnalyzed)}</td><td>${pct(wr)}</td><td>${t.firstPicks}</td><td>${t.bansAgainst}</td></tr>`;
    })
    .join("");
  const recs = recommendBans(data, opponent, state)
    .map(
      (r) => `<li><strong>Ban ${esc(r.champion)}</strong> — ${esc(r.reason)} <span class="muted">(${esc(r.evidence)})</span></li>`,
    )
    .join("");
  const insight = headlineInsight(data, opponent, state);
  const fearlessRows = data.fearlessByGame
    .map(
      (f) => `<tr class="${f.game === state.currentGame + 1 ? "hl" : ""}"><td>Game ${f.game}</td><td>${pct(f.comfortPickShare)}</td><td>${pct(f.flexPickShare)}</td><td>${f.avgBansOnOpponentComfort}</td></tr>`,
    )
    .join("");
  const pools = team.players
    .map(
      (p) => `<div class="pool"><h4>${esc(p.player)} — ${esc(p.role)}</h4><ul>${p.pool
        .map((e) => `<li>${esc(e.champion)}: ${e.games} games, ${pct(e.games ? e.wins / e.games : 0)} WR</li>`)
        .join("")}</ul></div>`,
    )
    .join("");

  return `<section class="panel tendency">
    <h2>Draft Tendency Analysis — ${esc(opponent)}</h2>
    <p class="muted small">Based on ${team.gamesAnalyzed} games / ${team.seriesAnalyzed} series · patch ${esc(data.patch)} · ${esc(data.source)}</p>
    ${insight ? `<div class="insight">💡 ${esc(insight)}</div>` : ""}
    <h3>Recommended bans for ${esc(state.blueTeam)}</h3>
    <ul class="recs">${recs || '<li class="muted">No standout ban targets in the sample.</li>'}</ul>
    <h3>Most-played champions</h3>
    <table><thead><tr><th>Champion</th><th>Picks</th><th>Pick rate</th><th>Win rate</th><th>First picks</th><th>Bans vs them</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>How ${esc(opponent)}'s draft shifts in Fearless (by game)</h3>
    <table><thead><tr><th>Game</th><th>Comfort-pick share</th><th>Flex-pick share</th><th>Avg bans on their comfort picks</th></tr></thead><tbody>${fearlessRows}</tbody></table>
    <h3>Player champion pools</h3>
    <div class="pools">${pools}</div>
  </section>`;
}

function historyHtml(): string {
  if (state.currentGame === 0) return "";
  const rows = state.games
    .slice(0, state.currentGame)
    .map((g, i) => {
      const lockedCount = g.picks.blue.length + g.picks.red.length;
      return `<li>Game ${i + 1}: ${esc(state.blueTeam)} [${g.picks.blue.map(esc).join(", ")}] vs ${esc(state.redTeam)} [${g.picks.red.map(esc).join(", ")}] — winner: ${g.winner === "blue" ? esc(state.blueTeam) : esc(state.redTeam)} · ${lockedCount} champions fearless-locked from here on</li>`;
    })
    .join("");
  return `<section class="panel"><h2>Series history</h2><ul class="history">${rows}</ul></section>`;
}

function render(): void {
  const step = currentStep(state);
  const complete = isDraftComplete(state);
  const winner = seriesWinner(state);
  const locked = fearlessLockedChampions(state);
  const phaseLabel = complete
    ? "Draft complete"
    : step
      ? `${step.side === "blue" ? state.blueTeam : state.redTeam} to ${step.kind} (${state.stepIndex + 1}/${DRAFT_ORDER.length})`
      : "";

  app.innerHTML = "";
  const root = el(`<div class="layout">
    <header>
      <h1>🗂️ Fearless Draft Desk</h1>
      <p class="tagline">Modular Draft Organizer (Fearless Draft) + Draft Tendency Analysis — a coaching prep tool for League of Legends. Built for the Cloud9 × JetBrains "Sky's The Limit" Hackathon 2026, Category 2.</p>
      <div class="setup">
        <label>Format
          <select id="format"><option value="3" ${state.format === 3 ? "selected" : ""}>Bo3</option><option value="5" ${state.format === 5 ? "selected" : ""}>Bo5</option></select>
        </label>
        <label>Blue team
          <select id="blueTeam">${TEAM_NAMES.map((t) => `<option ${t === state.blueTeam ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        </label>
        <label>Red team (opponent scouted)
          <select id="redTeam">${TEAM_NAMES.map((t) => `<option ${t === state.redTeam ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>
        </label>
        <button id="reset" class="secondary">New series</button>
        <button id="print" class="secondary">🖨️ Prep sheet (print)</button>
      </div>
      ${seriesStripHtml()}
    </header>

    <main>
      <section class="panel board">
        <div class="team-head blue"><h2>${esc(state.blueTeam)} (Blue)</h2>${slotsHtml("blue")}</div>
        <div class="phase">${winner ? `🏆 Series winner: ${winner === "blue" ? esc(state.blueTeam) : esc(state.redTeam)}` : `Game ${state.currentGame + 1} — ${esc(phaseLabel)}`}</div>
        <div class="team-head red"><h2>${esc(state.redTeam)} (Red)</h2>${slotsHtml("red")}</div>
        ${winBarHtml()}
        <div class="controls">
          <button id="undo" class="secondary" ${state.stepIndex === 0 ? "disabled" : ""}>↩ Undo</button>
          ${complete && !winner ? `<span class="winner-btns">Game winner:
            <button id="winBlue">${esc(state.blueTeam)}</button>
            <button id="winRed">${esc(state.redTeam)}</button></span>` : ""}
          <span class="muted small">${locked.size} champions fearless-locked from earlier games (badges on the grid).</span>
        </div>
        <div class="filters">
          <input id="search" type="search" placeholder="Search champion…" value="${esc(search)}" />
          ${(["All", "Top", "Jungle", "Mid", "Bot", "Support"] as Role[]).map((r) => `<button class="chip ${roleFilter === r ? "active" : ""}" data-role="${r}">${r}</button>`).join("")}
        </div>
        ${championGridHtml()}
      </section>
      ${tendencyHtml()}
    </main>
    ${historyHtml()}
    <footer class="muted small">
      Data shown is an aggregate tendency dataset. Sample build: synthetic aggregates (see README → Data &amp; licensing) — the production pipeline reads the official GRID starter dataset from a sibling checkout (STL_DATA_DIR) and commits aggregates only, never raw GRID files.
    </footer>
  </div>`);
  app.appendChild(root);
  wire();
}

function wire(): void {
  const q = <T extends HTMLElement>(sel: string) => app.querySelector(sel) as T | null;

  q<HTMLSelectElement>("#format")?.addEventListener("change", (e) => {
    const f = Number((e.target as HTMLSelectElement).value) as 3 | 5;
    state = newSeries(f, state.blueTeam, state.redTeam);
    render();
  });
  q<HTMLSelectElement>("#blueTeam")?.addEventListener("change", (e) => {
    state.blueTeam = (e.target as HTMLSelectElement).value;
    render();
  });
  q<HTMLSelectElement>("#redTeam")?.addEventListener("change", (e) => {
    state.redTeam = (e.target as HTMLSelectElement).value;
    render();
  });
  q("#reset")?.addEventListener("click", () => {
    state = newSeries(state.format, state.blueTeam, state.redTeam);
    render();
  });
  q("#print")?.addEventListener("click", () => window.print());
  q("#undo")?.addEventListener("click", () => { undoLast(state); render(); });
  q("#winBlue")?.addEventListener("click", () => recordWinner("blue"));
  q("#winRed")?.addEventListener("click", () => recordWinner("red"));

  const searchInput = q<HTMLInputElement>("#search");
  searchInput?.addEventListener("input", (e) => {
    search = (e.target as HTMLInputElement).value;
    const grid = app.querySelector(".champ-grid");
    if (grid) {
      const tmp = document.createElement("div");
      tmp.innerHTML = championGridHtml();
      grid.replaceWith(tmp.firstElementChild!);
      wireChampionButtons();
    }
  });

  app.querySelectorAll<HTMLButtonElement>(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      roleFilter = chip.dataset.role as Role;
      render();
      q<HTMLInputElement>("#search")?.focus();
    });
  });
  wireChampionButtons();
}

function wireChampionButtons(): void {
  app.querySelectorAll<HTMLButtonElement>(".champ").forEach((btn) => {
    btn.addEventListener("click", () => {
      const champ = btn.dataset.champ;
      if (!champ) return;
      applySelection(state, champ);
      render();
    });
  });
}

function recordWinner(side: Side): void {
  state.games[state.currentGame].winner = side;
  if (!advanceGame(state)) {
    // series decided — keep the finished game visible
    state.currentGame = state.games.length - 1;
  }
  render();
}

render();
