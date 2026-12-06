#!/usr/bin/env python3
"""
ETL: official GRID starter dataset -> Fearless Draft Desk aggregates.

Reads the official GRID starter checkout (sibling directory, or the
STL_DATA_DIR environment variable) and emits ONLY aggregated statistics
to src/data/aggregates.json, in exactly the schema the app consumes
(see src/types.ts). Raw GRID files and any row-level derivatives are
never written into this repository — see README > "Data & licensing".

Sources used:
  meta/games.csv     game results, sides, patches, session validity
  meta/rosters.csv   champion pick per player per game (rows are in
                     role order: Top, Jungle, Mid, Bot, Support)
  lol/*.jsonl.zst    per-series event feeds, used ONLY for draft-phase
                     events (team-banned-character / team-picked-character)
                     to recover bans and first picks, which the meta
                     tables do not carry. Feed-derived numbers are only
                     counted for games whose feed pick set exactly
                     matches the roster pick set for that game.

Inclusion rule for a game: finished, session_valid, and exactly five
active roster rows per team.

Requires: Python 3.11+ and the `zstandard` package
(tools/.venv in this repo has it: tools/.venv/bin/python tools/etl_grid.py).
"""

import csv
import io
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

try:
    import zstandard
except ImportError:
    sys.exit("zstandard is required: use tools/.venv/bin/python or pip install zstandard")

ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"]
ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "stl-hackathon-2026-grid-starter"))
OUT = ROOT / "src" / "data" / "aggregates.json"
MIN_TEAM_GAMES = 15       # teams below this sample are omitted from the teams map
TOP_TENDENCIES = 14       # champions per team tendency list (matches sample schema use)
TOP_POOL = 6              # champions per player pool
MAX_PLAYERS_PER_TEAM = 8  # starters + regular subs


def load_meta(name: str) -> list[dict]:
    with open(DATA_DIR / "meta" / name, newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["title"] == "lol"]
    # a few exported names carry trailing spaces ('Loki ') — strip so the
    # same player/team/champion is not split into two identities
    for r in rows:
        for k in ("player_name", "team_name", "character_name"):
            if k in r:
                r[k] = r[k].strip()
    return rows


def main() -> None:
    games_rows = load_meta("games.csv")
    roster_rows = load_meta("rosters.csv")

    # ---- roster picks per game -------------------------------------------------
    picks_by_game: dict[str, list[dict]] = defaultdict(list)
    for r in roster_rows:
        if r["participation_status"] == "active":
            picks_by_game[r["game_id"]].append(r)

    # ---- game inclusion ---------------------------------------------------------
    games: dict[str, dict] = {}
    for g in games_rows:
        rows = picks_by_game.get(g["game_id"], [])
        per_team = Counter(r["team_id"] for r in rows)
        if (
            g["finished"] == "True"
            and g["session_valid"] == "True"
            and len(rows) == 10
            and all(v == 5 for v in per_team.values())
        ):
            games[g["game_id"]] = g
    print(f"games included: {len(games)} / {len(games_rows)}")

    # role slot of each roster row = its index within (game, team), rows are
    # exported in role order; keep the original CSV order per group.
    pick_records = []  # dicts: game_id, series_id, game_number, team_id, team_name, side, player, champion, role, won
    for gid, g in games.items():
        by_team: dict[str, list[dict]] = defaultdict(list)
        for r in picks_by_game[gid]:
            by_team[r["team_id"]].append(r)
        for team_id, rows in by_team.items():
            side = rows[0]["side"]
            won = g["winner_team_id"] == team_id
            for idx, r in enumerate(rows):
                pick_records.append({
                    "game_id": gid,
                    "series_id": g["series_id"],
                    "game_number": int(g["game_number"]),
                    "team_id": team_id,
                    "team_name": r["team_name"],
                    "side": side,
                    "player": r["player_name"],
                    "champion": r["character_name"],
                    "role": ROLES[idx],
                    "won": won,
                })

    # ---- feed pass: bans + first picks ------------------------------------------
    meta_by_series: dict[str, list[dict]] = defaultdict(list)
    for g in games.values():
        meta_by_series[g["series_id"]].append(g)
    for lst in meta_by_series.values():
        lst.sort(key=lambda g: int(g["game_number"]))

    roster_pick_sets: dict[tuple[str, int], set[str]] = defaultdict(set)
    for p in pick_records:
        roster_pick_sets[(p["series_id"], p["game_number"])].add(p["champion"])

    bans_by_game: dict[tuple[str, int], list[tuple[str, str]]] = {}   # (series, game_no) -> [(champion, side)]
    first_pick_by_game: dict[tuple[str, int], tuple[str, str]] = {}  # (series, game_no) -> (champion, side)
    feed_games_matched = 0
    feed_games_total = 0

    lol_dir = DATA_DIR / "lol"
    files = sorted(lol_dir.glob("events_*_grid.jsonl.zst"))
    print(f"feed files: {len(files)}")
    for path in files:
        series_id = path.name.split("_")[1]
        # Draft events for a game occur BEFORE its series-started-game
        # event (champion select precedes game start), so segment 1 opens
        # at file start and each series-started-game opens the NEXT one.
        segments: list[dict] = [{"bans": [], "picks": []}]
        current = segments[0]
        with open(path, "rb") as fh:
            text = io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(fh), encoding="utf-8")
            for line in text:
                try:
                    env = json.loads(line)
                except json.JSONDecodeError:
                    continue
                for ev in env.get("events", []):
                    ty = ev.get("type")
                    if ty == "series-started-game":
                        current = {"bans": [], "picks": []}
                        segments.append(current)
                    elif ty in ("team-banned-character", "team-picked-character"):
                        champ = ev.get("target", {}).get("state", {}).get("name")
                        side = ev.get("actor", {}).get("state", {}).get("side")
                        if not champ or side not in ("blue", "red"):
                            continue
                        key = "bans" if ty == "team-banned-character" else "picks"
                        current[key].append((champ, side))
        for idx, seg in enumerate(segments, start=1):
            feed_games_total += 1
            feed_pick_set = {c for c, _ in seg["picks"]}
            if feed_pick_set == roster_pick_sets.get((series_id, idx), set()) and len(seg["picks"]) == 10:
                feed_games_matched += 1
                bans_by_game[(series_id, idx)] = seg["bans"]
                if seg["picks"]:
                    first_pick_by_game[(series_id, idx)] = seg["picks"][0]
    print(f"feed games validated: {feed_games_matched} / {feed_games_total}")

    # ---- global champion stats ----------------------------------------------------
    champ_role_votes: dict[str, Counter] = defaultdict(Counter)
    champ_picks: Counter = Counter()
    champ_wins: Counter = Counter()
    for p in pick_records:
        champ_role_votes[p["champion"]][p["role"]] += 1
        champ_picks[p["champion"]] += 1
        if p["won"]:
            champ_wins[p["champion"]] += 1
    champ_role = {c: votes.most_common(1)[0][0] for c, votes in champ_role_votes.items()}

    champ_bans: Counter = Counter()
    champ_first: Counter = Counter()
    for bans in bans_by_game.values():
        for champ, _side in bans:
            champ_bans[champ] += 1
    for champ, _side in first_pick_by_game.values():
        champ_first[champ] += 1

    champions_out = {}
    for champ in sorted(champ_picks):
        champions_out[champ] = {
            "role": champ_role[champ],
            "picks": champ_picks[champ],
            "bans": champ_bans[champ],
            "wins": champ_wins[champ],
            "firstPicks": champ_first[champ],
        }

    # ---- per-team data --------------------------------------------------------------
    game_team_side: dict[tuple[str, int], dict[str, str]] = defaultdict(dict)  # (series, game_no) -> side -> team_id
    team_games: dict[str, set[str]] = defaultdict(set)
    team_series: dict[str, set[str]] = defaultdict(set)
    team_name: dict[str, str] = {}
    for p in pick_records:
        game_team_side[(p["series_id"], p["game_number"])][p["side"]] = p["team_id"]
        team_games[p["team_id"]].add(p["game_id"])
        team_series[p["team_id"]].add(p["series_id"])
        team_name[p["team_id"]] = p["team_name"]

    # team tendency picks/wins
    team_champ: dict[str, dict[str, dict]] = defaultdict(lambda: defaultdict(lambda: {"picks": 0, "wins": 0, "firstPicks": 0, "bansAgainst": 0}))
    for p in pick_records:
        e = team_champ[p["team_id"]][p["champion"]]
        e["picks"] += 1
        if p["won"]:
            e["wins"] += 1
    # first picks attributed to the picking team
    for (series_id, game_no), (champ, side) in first_pick_by_game.items():
        tid = game_team_side.get((series_id, game_no), {}).get(side)
        if tid:
            team_champ[tid][champ]["firstPicks"] += 1
    # bansAgainst: bans by the opponent in games involving the team
    for (series_id, game_no), bans in bans_by_game.items():
        sides = game_team_side.get((series_id, game_no), {})
        for champ, side in bans:
            opp_side = "red" if side == "blue" else "blue"
            opp_team = sides.get(opp_side)
            if opp_team:
                team_champ[opp_team][champ]["bansAgainst"] += 1

    # player pools per team
    player_team_champ: dict[tuple[str, str], Counter] = defaultdict(Counter)
    player_team_champ_wins: dict[tuple[str, str], Counter] = defaultdict(Counter)
    player_team_games: dict[tuple[str, str], set[str]] = defaultdict(set)
    player_role_votes: dict[tuple[str, str], Counter] = defaultdict(Counter)
    for p in pick_records:
        key = (p["team_id"], p["player"])
        player_team_champ[key][p["champion"]] += 1
        if p["won"]:
            player_team_champ_wins[key][p["champion"]] += 1
        player_team_games[key].add(p["game_id"])
        player_role_votes[key][p["role"]] += 1

    teams_out = {}
    for tid, gset in team_games.items():
        if len(gset) < MIN_TEAM_GAMES:
            continue
        tendencies = [
            {"champion": champ, **vals}
            for champ, vals in team_champ[tid].items()
        ]
        tendencies.sort(key=lambda t: (-t["picks"], t["champion"]))
        tendencies = tendencies[:TOP_TENDENCIES]

        players_of_team = [
            (player, len(gs)) for (t, player), gs in player_team_games.items() if t == tid
        ]
        players_of_team.sort(key=lambda x: -x[1])
        players_out = []
        for player, _n in players_of_team[:MAX_PLAYERS_PER_TEAM]:
            key = (tid, player)
            pool = [
                {"champion": champ, "games": n, "wins": player_team_champ_wins[key][champ]}
                for champ, n in player_team_champ[key].most_common(TOP_POOL)
            ]
            players_out.append({
                "player": player,
                "role": player_role_votes[key].most_common(1)[0][0],
                "pool": pool,
            })

        teams_out[team_name[tid]] = {
            "gamesAnalyzed": len(gset),
            "seriesAnalyzed": len(team_series[tid]),
            "tendencies": tendencies,
            "players": players_out,
        }

    # ---- fearless-by-game ---------------------------------------------------------
    player_top3: dict[str, set[str]] = {}
    player_champ_games: dict[str, Counter] = defaultdict(Counter)
    for p in pick_records:
        player_champ_games[p["player"]][p["champion"]] += 1
    for player, counter in player_champ_games.items():
        player_top3[player] = {c for c, _ in counter.most_common(3)}

    team_top5: dict[str, set[str]] = {}
    for tid in team_games:
        top = sorted(team_champ[tid].items(), key=lambda kv: -kv[1]["picks"])[:5]
        team_top5[tid] = {c for c, _ in top}

    series_games: dict[str, list[dict]] = defaultdict(list)
    for p in pick_records:
        series_games[p["series_id"]].append(p)

    fearless_rows = []
    for game_no in range(1, 6):
        games_at_no = [g for g in games.values() if int(g["game_number"]) == game_no]
        if not games_at_no:
            continue
        unique_counts, comfort_hits, flex_hits, pick_total, comfort_ban_counts = [], 0, 0, 0, []
        for g in games_at_no:
            sid = g["series_id"]
            earlier = {
                p["champion"] for p in series_games[sid] if p["game_number"] < game_no
            }
            this_picks = [p for p in series_games[sid] if p["game_id"] == g["game_id"]]
            unique_counts.append(len({p["champion"] for p in this_picks} - earlier))
            for p in this_picks:
                pick_total += 1
                if p["champion"] in player_top3.get(p["player"], set()):
                    comfort_hits += 1
                if champ_role[p["champion"]] != p["role"]:
                    flex_hits += 1
            bans = bans_by_game.get((sid, game_no))
            if bans is not None:
                sides = game_team_side.get((sid, game_no), {})
                hits = 0
                for champ, side in bans:
                    opp_side = "red" if side == "blue" else "blue"
                    opp_team = sides.get(opp_side)
                    if opp_team and champ in team_top5.get(opp_team, set()):
                        hits += 1
                comfort_ban_counts.append(hits)
        fearless_rows.append({
            "game": game_no,
            "uniqueChampionsPerDraft": round(sum(unique_counts) / len(unique_counts), 1) if unique_counts else 0,
            "comfortPickShare": round(comfort_hits / pick_total, 2) if pick_total else 0,
            "flexPickShare": round(flex_hits / pick_total, 2) if pick_total else 0,
            "avgBansOnOpponentComfort": round(sum(comfort_ban_counts) / len(comfort_ban_counts), 1) if comfort_ban_counts else 0,
        })

    # ---- patch label + totals -------------------------------------------------------
    def patch_key(p: str):
        try:
            a, b = p.split(".")
            return (int(a), int(b))
        except Exception:
            return None

    patch_keys = sorted({patch_key(g["patch"]) for g in games.values()} - {None})
    patch_label = f"{patch_keys[0][0]}.{patch_keys[0][1]}–{patch_keys[-1][0]}.{patch_keys[-1][1]}" if patch_keys else "unknown"

    data = {
        "source": (
            "Official GRID starter dataset for the Cloud9 x JetBrains \"Sky's The Limit\" "
            "Hackathon 2026 (GRID pro LoL feeds: LCK, LEC, LTA North/South, LCS, 2025–2026). "
            "Aggregates computed locally by tools/etl_grid.py; raw GRID data is never committed to this repo."
        ),
        "patch": patch_label,
        "totalGamesAnalyzed": len(games),
        "totalSeriesAnalyzed": len({g["series_id"] for g in games.values()}),
        "champions": champions_out,
        "teams": teams_out,
        "fearlessByGame": fearless_rows,
    }

    OUT.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"teams included: {len(teams_out)}")
    print(f"champions: {len(champions_out)}")
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
