#!/usr/bin/env python3
"""
Generate SAMPLE draft-tendency aggregates for Fearless Draft Desk.

IMPORTANT — data licensing:
The real pipeline (tools/etl_grid.py, planned) reads the official GRID
starter dataset from a SIBLING checkout pointed to by the STL_DATA_DIR
environment variable and emits ONLY aggregated statistics like the ones
below. Raw GRID files and any row-level derivatives must never be
committed to this repository (see README > "Data & licensing").

This generator exists so the app can be developed and demoed before the
GRID ETL is wired up. It produces realistic, internally consistent
SAMPLE aggregates with a fixed seed. Every number produced here is
synthetic and is labelled as such in the UI and in the JSON itself
("source": "SAMPLE ...").
"""

import json
import random
from pathlib import Path

random.seed(20261207)

OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "aggregates.json"

# champion -> (primary role, base popularity weight)
CHAMPIONS = {
    "Aatrox": ("Top", 7), "Ahri": ("Mid", 6), "Akali": ("Mid", 4),
    "Alistar": ("Support", 6), "Ambessa": ("Top", 5), "Annie": ("Mid", 4),
    "Ashe": ("Bot", 7), "Aurora": ("Mid", 5), "Azir": ("Mid", 8),
    "Bard": ("Support", 4), "Camille": ("Top", 4), "Corki": ("Mid", 6),
    "Elise": ("Jungle", 3), "Ezreal": ("Bot", 7), "Galio": ("Mid", 5),
    "Gnar": ("Top", 5), "Gwen": ("Top", 4), "Hwei": ("Mid", 4),
    "Jayce": ("Top", 6), "Jinx": ("Bot", 5), "Kai'Sa": ("Bot", 8),
    "Kalista": ("Bot", 7), "Karma": ("Support", 6), "Kindred": ("Jungle", 3),
    "K'Sante": ("Top", 7), "LeBlanc": ("Mid", 4), "Lee Sin": ("Jungle", 5),
    "Leona": ("Support", 6), "Lillia": ("Jungle", 4), "Lucian": ("Bot", 5),
    "Lulu": ("Support", 5), "Maokai": ("Jungle", 5), "Mel": ("Mid", 4),
    "Miss Fortune": ("Bot", 5), "Naafiri": ("Jungle", 4),
    "Nautilus": ("Support", 7), "Neeko": ("Support", 4),
    "Nidalee": ("Jungle", 4), "Nocturne": ("Jungle", 5),
    "Orianna": ("Mid", 7), "Pantheon": ("Jungle", 6), "Poppy": ("Jungle", 5),
    "Rakan": ("Support", 6), "Rell": ("Support", 6), "Renata Glasc": ("Support", 4),
    "Renekton": ("Top", 6), "Rumble": ("Top", 7), "Ryze": ("Mid", 5),
    "Sejuani": ("Jungle", 8), "Senna": ("Bot", 5), "Sion": ("Top", 5),
    "Sivir": ("Bot", 4), "Skarner": ("Jungle", 6), "Sylas": ("Mid", 6),
    "Syndra": ("Mid", 6), "Taliyah": ("Mid", 6), "Tristana": ("Mid", 4),
    "Varus": ("Bot", 8), "Vi": ("Jungle", 7), "Viktor": ("Mid", 6),
    "Wukong": ("Jungle", 6), "Xayah": ("Bot", 5), "Xin Zhao": ("Jungle", 7),
    "Yone": ("Mid", 5), "Yunara": ("Bot", 4), "Zeri": ("Bot", 6),
    "Ziggs": ("Bot", 3),
}

TEAMS = {
    "Cloud9": ["Thanatos", "Blaber", "Loki", "Zven", "Vulcan"],
    "T1": ["Doran", "Oner", "Faker", "Gumayusi", "Keria"],
    "Gen.G": ["Kiin", "Canyon", "Chovy", "Ruler", "Duro"],
    "G2 Esports": ["BrokenBlade", "SkewMond", "Caps", "Hans Sama", "Labrov"],
    "FlyQuest": ["Bwipo", "Inspired", "Quad", "Massu", "Busio"],
    "Team Liquid": ["Impact", "UmTi", "APA", "Yeon", "CoreJJ"],
}
ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"]


def weighted_pick(weights: dict[str, float]) -> str:
    total = sum(weights.values())
    r = random.uniform(0, total)
    acc = 0.0
    for name, w in weights.items():
        acc += w
        if r <= acc:
            return name
    return next(iter(weights))


def main() -> None:
    games_per_team = {t: random.randint(34, 48) for t in TEAMS}

    # Global champion stats
    champ_stats: dict[str, dict] = {}
    for name, (role, pop) in CHAMPIONS.items():
        picks = max(0, int(random.gauss(pop * 6, pop * 2.2)))
        bans = max(0, int(random.gauss(pop * 5, pop * 2.4)))
        wins = int(picks * random.uniform(0.38, 0.64)) if picks else 0
        first_picks = int(picks * random.uniform(0.1, 0.55)) if picks else 0
        champ_stats[name] = {
            "role": role, "picks": picks, "bans": bans, "wins": wins,
            "firstPicks": first_picks,
        }

    teams_out = {}
    for team, players in TEAMS.items():
        n_games = games_per_team[team]
        # Team-specific tendency: bias toward a subset of champions.
        bias = {c: random.uniform(0.4, 2.4) for c in CHAMPIONS}
        weights = {c: CHAMPIONS[c][1] * bias[c] for c in CHAMPIONS}
        tendency = []
        used: set[str] = set()
        for _ in range(14):
            c = weighted_pick(weights)
            guard = 0
            while c in used and guard < 50:
                c = weighted_pick(weights)
                guard += 1
            used.add(c)
            picks = max(1, int(n_games * random.uniform(0.06, 0.42)))
            wins = int(picks * random.uniform(0.35, 0.7))
            tendency.append({
                "champion": c, "picks": picks, "wins": wins,
                "firstPicks": int(picks * random.uniform(0.1, 0.6)),
                "bansAgainst": max(0, int(picks * random.uniform(0.2, 1.6))),
            })
        tendency.sort(key=lambda t: -t["picks"])

        player_pools = []
        for i, player in enumerate(players):
            role = ROLES[i]
            role_champs = [c for c, (r, _) in CHAMPIONS.items() if r == role]
            pool = []
            for c in random.sample(role_champs, k=min(5, len(role_champs))):
                g = random.randint(2, max(3, n_games // 2))
                pool.append({"champion": c, "games": g,
                             "wins": int(g * random.uniform(0.3, 0.75))})
            pool.sort(key=lambda p: -p["games"])
            player_pools.append({"player": player, "role": role, "pool": pool})

        teams_out[team] = {
            "gamesAnalyzed": n_games,
            "seriesAnalyzed": max(6, n_games // 3),
            "tendencies": tendency,
            "players": player_pools,
        }

    # Fearless shift: how an average team's draft changes by game number.
    fearless_by_game = []
    for game_no in range(1, 6):
        fearless_by_game.append({
            "game": game_no,
            "uniqueChampionsPerDraft": round(10 - (game_no - 1) * 0.4, 1),
            "comfortPickShare": round(max(0.18, 0.62 - (game_no - 1) * 0.11), 2),
            "flexPickShare": round(0.14 + (game_no - 1) * 0.05, 2),
            "avgBansOnOpponentComfort": round(1.2 + (game_no - 1) * 0.45, 1),
        })

    data = {
        "source": "SAMPLE aggregate dataset (synthetic, fixed seed) — replace with GRID ETL output before final submission",
        "patch": "25.23 (sample)",
        "totalGamesAnalyzed": sum(games_per_team.values()),
        "totalSeriesAnalyzed": sum(t["seriesAnalyzed"] for t in teams_out.values()),
        "champions": champ_stats,
        "teams": teams_out,
        "fearlessByGame": fearless_by_game,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
