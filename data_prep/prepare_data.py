"""
IPL Auction Data Preparation Pipeline
=====================================
Merges the three recommended datasets into clean JSON files consumed by the
server and client:
  - players.json
  - teams.json
  - auction_rules.json

Sources:
  1. IPL Auction Dataset (2018-2027)
     https://www.kaggle.com/datasets/qrjcz56mnjrxb/ipl-auction-dataset
     Mirror: https://iplt20players.com/data
     Files: players.csv, player_seasons.csv, auction_bids.csv
  2. Cricket Players Worldwide Dataset
     https://www.kaggle.com/datasets/dhavalrupapara/cricket-players-worldwide-dataset/data
     File: cricket_players_worldwide.csv (or players_worldwide.csv)
  3. Franchise Logos (placed in client/public/logos/)
     https://github.com/sachin-dul/openIPL
     https://github.com/PrashobhPaul/IPLBuzz

Usage:
  python data_prep/prepare_data.py
  python data_prep/prepare_data.py --raw-dir data_prep/raw --out-dir server/data
  python data_prep/prepare_data.py --fallback-only
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW_DIR = ROOT / "data_prep" / "raw"
DEFAULT_OUTPUT_DIR = ROOT / "data_prep" / "output"
SERVER_DATA_DIR = ROOT / "server" / "data"

TEAM_CONFIG: list[dict[str, Any]] = [
    {
        "team_id": "CSK",
        "name": "Chennai Super Kings",
        "short_code": "CSK",
        "logo_url": "/logos/CSK.png",
        "primary_color": "#F5B800",
        "secondary_color": "#1E3A8A",
        "home_city": "Chennai",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "MI",
        "name": "Mumbai Indians",
        "short_code": "MI",
        "logo_url": "/logos/MI.png",
        "primary_color": "#0074D9",
        "secondary_color": "#C99A2E",
        "home_city": "Mumbai",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "RCB",
        "name": "Royal Challengers Bengaluru",
        "short_code": "RCB",
        "logo_url": "/logos/RCB.png",
        "primary_color": "#D9232E",
        "secondary_color": "#1C1F26",
        "home_city": "Bengaluru",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "KKR",
        "name": "Kolkata Knight Riders",
        "short_code": "KKR",
        "logo_url": "/logos/KKR.png",
        "primary_color": "#8E63CE",
        "secondary_color": "#D4A64A",
        "home_city": "Kolkata",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "SRH",
        "name": "Sunrisers Hyderabad",
        "short_code": "SRH",
        "logo_url": "/logos/SRH.png",
        "primary_color": "#F26522",
        "secondary_color": "#1F1D1C",
        "home_city": "Hyderabad",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "RR",
        "name": "Rajasthan Royals",
        "short_code": "RR",
        "logo_url": "/logos/RR.png",
        "primary_color": "#EA1A85",
        "secondary_color": "#1A3B8C",
        "home_city": "Jaipur",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "DC",
        "name": "Delhi Capitals",
        "short_code": "DC",
        "logo_url": "/logos/DC.png",
        "primary_color": "#2563EB",
        "secondary_color": "#DC2626",
        "home_city": "New Delhi",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "PBKS",
        "name": "Punjab Kings",
        "short_code": "PBKS",
        "logo_url": "/logos/PBKS.png",
        "primary_color": "#DC2626",
        "secondary_color": "#CBD5E1",
        "home_city": "Mullanpur",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "LSG",
        "name": "Lucknow Super Giants",
        "short_code": "LSG",
        "logo_url": "/logos/LSG.png",
        "primary_color": "#0EA5E9",
        "secondary_color": "#F97316",
        "home_city": "Lucknow",
        "initial_purse_lakhs": 12000,
    },
    {
        "team_id": "GT",
        "name": "Gujarat Titans",
        "short_code": "GT",
        "logo_url": "/logos/GT.png",
        "primary_color": "#38BDF8",
        "secondary_color": "#B8943F",
        "home_city": "Ahmedabad",
        "initial_purse_lakhs": 12000,
    },
]

AUCTION_RULES: dict[str, Any] = {
    "version": "2027.1",
    "initial_purse_lakhs": 12000,
    "squad_limits": {
        "min_players": 18,
        "max_players": 25,
        "max_overseas": 8,
        "max_overseas_xi": 4,
    },
    "timer": {
        "initial_seconds": 15,
        "reset_seconds": 10,
        "going_once_at": 6,
        "going_twice_at": 3,
        "rtm_seconds": 15,
        "retention_phase_seconds": 150,
        "release_phase_seconds": 120,
    },
    "bid_increments": [
        {"min_lakhs": 0, "max_lakhs": 200, "increment_lakhs": 20},
        {"min_lakhs": 200, "max_lakhs": 500, "increment_lakhs": 25},
        {"min_lakhs": 500, "max_lakhs": None, "increment_lakhs": 50},
    ],
    "retention": {
        "max_custom_retentions": 6,
        "default_rtm_cards": 1,
        "slabs_lakhs": [1800, 1400, 1100, 1800, 1400, 400],
    },
    "base_price_tiers_lakhs": {
        "marquee": 200,
        "tier1": 150,
        "tier2": 100,
        "tier3": 50,
        "tier4": 30,
    },
    "scoring": {
        "xi_size": 11,
        "min_bowlers_in_xi": 5,
        "penalties": {
            "missing_wicketkeeper": 10,
            "missing_bowler_each": 5,
            "missing_spin": 4,
            "missing_pace": 4,
            "below_min_squad_each": 2,
        },
        "bench_bonus_top_n": 4,
        "bench_bonus_max": 5,
    },
}

TEAM_ALIAS_MAP = {
    "chennai super kings": "CSK",
    "csk": "CSK",
    "mumbai indians": "MI",
    "mi": "MI",
    "royal challengers bangalore": "RCB",
    "royal challengers bengaluru": "RCB",
    "rcb": "RCB",
    "kolkata knight riders": "KKR",
    "kkr": "KKR",
    "sunrisers hyderabad": "SRH",
    "srh": "SRH",
    "rajasthan royals": "RR",
    "rr": "RR",
    "delhi capitals": "DC",
    "delhi daredevils": "DC",
    "dc": "DC",
    "punjab kings": "PBKS",
    "kings xi punjab": "PBKS",
    "pbks": "PBKS",
    "lucknow super giants": "LSG",
    "lsg": "LSG",
    "gujarat titans": "GT",
    "gt": "GT",
}

SET_ORDER = [
    "Marquee",
    "Set 1 - Batters",
    "Set 2 - All-Rounders",
    "Set 3 - Wicketkeepers",
    "Set 4 - Fast Bowlers",
    "Set 5 - Spinners",
    "Set 6 - Uncapped & Emerging",
]


def normalize_name(value: Any) -> str:
    """Normalize player names for cross-dataset fuzzy-safe joins."""
    if value is None:
        return ""
    text = str(value).lower().strip()
    text = re.sub(r"[^a-z0-9\s]", "", text)
    text = re.sub(r"\s+", " ", text)
    return text


def normalize_team_id(value: Any) -> str | None:
    if value is None:
        return None
    key = normalize_name(value)
    return TEAM_ALIAS_MAP.get(key) or (key.upper() if key.upper() in TEAM_ALIAS_MAP.values() else None)


def normalize_role(value: Any) -> str:
    text = str(value or "").lower().strip()
    if "wk" in text or "keeper" in text:
        return "WK"
    if "all" in text or text in {"ar", "allrounder"}:
        return "AR"
    if "bowl" in text or "pacer" in text or "spinner" in text:
        return "BOWL"
    return "BAT"


def parse_bowling_type(bowling_style: Any, role: str) -> str:
    """Parse raw bowling style string into PACE, SPIN, or NONE."""
    text = str(bowling_style or "").lower().strip()
    if not text or text in {"none", "nan", "n/a", "nil"}:
        return "NONE"
    spin_keywords = ("spin", "orthodox", "offbreak", "off break", "legbreak", "leg break", "chinaman", "wrist", "googly", "slow left")
    pace_keywords = ("fast", "medium", "seam", "pace", "swing")
    if any(kw in text for kw in spin_keywords):
        return "SPIN"
    if any(kw in text for kw in pace_keywords):
        return "PACE"
    return "NONE" if role in {"BAT", "WK"} else "PACE"


def clamp_score(value: float, low: int = 25, high: int = 99) -> int:
    return int(round(max(low, min(high, value))))


def compute_default_base_price(overall_rating: int) -> int:
    if overall_rating >= 88:
        return 200
    if overall_rating >= 82:
        return 150
    if overall_rating >= 75:
        return 100
    if overall_rating >= 66:
        return 50
    return 30


def find_worldwide_csv(raw_dir: Path) -> Path | None:
    candidates = [
        raw_dir / "cricket_players_worldwide.csv",
        raw_dir / "players_worldwide.csv",
        raw_dir / "worldwide_players.csv",
    ]
    for path in candidates:
        if path.exists():
            return path
    for path in raw_dir.glob("*world*.csv"):
        return path
    return None


def pick_col(df_columns: list[str], *candidates: str) -> str | None:
    lower_map = {c.lower().strip(): c for c in df_columns}
    for cand in candidates:
        if cand.lower() in lower_map:
            return lower_map[cand.lower()]
    return None


def build_from_raw_csvs(raw_dir: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]] | None:
    players_csv = raw_dir / "players.csv"
    seasons_csv = raw_dir / "player_seasons.csv"
    bids_csv = raw_dir / "auction_bids.csv"

    if not (players_csv.exists() and seasons_csv.exists()):
        return None

    try:
        import numpy as np
        import pandas as pd
    except ImportError:
        print(
            "[data_prep] Raw CSVs detected, but pandas/numpy are not installed.\n"
            "            Run: pip install -r data_prep/requirements.txt",
            file=sys.stderr,
        )
        return None

    print(f"[data_prep] Loading raw datasets from {raw_dir} ...")
    players_df = pd.read_csv(players_csv)
    seasons_df = pd.read_csv(seasons_csv)
    bids_df = pd.read_csv(bids_csv) if bids_csv.exists() else pd.DataFrame()
    world_csv = find_worldwide_csv(raw_dir)
    world_df = pd.read_csv(world_csv) if world_csv else pd.DataFrame()

    # Detect flexible column names
    pid_col = pick_col(players_df.columns.tolist(), "player_id", "id") or players_df.columns[0]
    name_col = pick_col(players_df.columns.tolist(), "name", "player_name", "fullname") or players_df.columns[1]
    role_col = pick_col(players_df.columns.tolist(), "role", "playing_role", "position")
    country_col = pick_col(players_df.columns.tolist(), "country", "nationality")
    bowl_col = pick_col(players_df.columns.tolist(), "bowling_style", "bowlingstyle")

    # 1. Filter out retired / withdrawn players using left_ipl
    spid_col = pick_col(seasons_df.columns.tolist(), "player_id", "id") or pid_col
    season_col = pick_col(seasons_df.columns.tolist(), "season", "year")
    left_col = pick_col(seasons_df.columns.tolist(), "left_ipl", "retired", "withdrawn")
    team_col = pick_col(seasons_df.columns.tolist(), "team", "team_id", "franchise")
    how_col = pick_col(seasons_df.columns.tolist(), "how", "acquisition", "status")
    purse_col = pick_col(seasons_df.columns.tolist(), "purse_lakh", "price_lakh", "salary_lakh", "amount_lakh")

    retired_ids: set[str] = set()
    if left_col:
        truthy = seasons_df[left_col].astype(str).str.lower().isin({"1", "true", "yes", "y"})
        retired_ids = set(seasons_df.loc[truthy, spid_col].astype(str))

    # 2. Extract 2027 retention/carried/auction/rtm rows
    seasons_2027 = pd.DataFrame()
    if season_col:
        seasons_2027 = seasons_df[seasons_df[season_col].astype(str).str.contains("2027")].copy()

    # 3. Aggregate 2018-2026 historical performance stats
    if season_col:
        year_num = pd.to_numeric(seasons_df[season_col], errors="coerce")
        hist_df = seasons_df[(year_num >= 2018) & (year_num <= 2026)].copy()
    else:
        hist_df = seasons_df.copy()

    def num_col(df: pd.DataFrame, *cands: str) -> pd.Series:
        col = pick_col(df.columns.tolist(), *cands)
        if not col:
            return pd.Series(np.zeros(len(df)), index=df.index)
        return pd.to_numeric(df[col], errors="coerce").fillna(0.0)

    hist_df["_matches"] = num_col(hist_df, "matches", "mat", "m")
    hist_df["_runs"] = num_col(hist_df, "runs", "r")
    hist_df["_sr"] = num_col(hist_df, "strike_rate", "sr")
    hist_df["_wkts"] = num_col(hist_df, "wickets", "wkts", "w")
    hist_df["_econ"] = num_col(hist_df, "economy", "econ", "ec")

    agg_stats = (
        hist_df.groupby(spid_col, as_index=False)
        .agg(
            matches=("_matches", "sum"),
            runs=("_runs", "sum"),
            strike_rate=("_sr", lambda s: float(s[s > 0].mean()) if (s > 0).any() else 0.0),
            wickets=("_wkts", "sum"),
            economy=("_econ", lambda s: float(s[s > 0].mean()) if (s > 0).any() else 0.0),
        )
    )

    # Normalize batting & bowling ratings (1-100) using percentile-blended scores
    max_runs = max(float(agg_stats["runs"].quantile(0.98)), 1.0)
    max_wkts = max(float(agg_stats["wickets"].quantile(0.98)), 1.0)

    def calc_bat_rating(row: pd.Series) -> int:
        run_norm = np.clip(row["runs"] / max_runs, 0, 1) * 58.0
        sr_norm = np.clip((row["strike_rate"] - 95.0) / 75.0, 0, 1) * 28.0 if row["runs"] > 80 else 10.0
        exp_norm = np.clip(row["matches"] / 110.0, 0, 1) * 14.0
        return clamp_score(25.0 + run_norm + sr_norm + exp_norm, 28, 97)

    def calc_bowl_rating(row: pd.Series) -> int:
        if row["wickets"] <= 0:
            return 28
        wkt_norm = np.clip(row["wickets"] / max_wkts, 0, 1) * 58.0
        econ_norm = np.clip((10.5 - row["economy"]) / 4.0, 0, 1) * 28.0 if row["economy"] > 0 else 12.0
        exp_norm = np.clip(row["matches"] / 110.0, 0, 1) * 14.0
        return clamp_score(25.0 + wkt_norm + econ_norm + exp_norm, 28, 97)

    stats_map: dict[str, dict[str, Any]] = {}
    for _, row in agg_stats.iterrows():
        pid = str(row[spid_col])
        stats_map[pid] = {
            "matches": int(row["matches"]),
            "runs": int(row["runs"]),
            "strike_rate": round(float(row["strike_rate"]), 1),
            "wickets": int(row["wickets"]),
            "economy": round(float(row["economy"]), 2),
            "bat_rating": calc_bat_rating(row),
            "bowl_rating": calc_bowl_rating(row),
        }

    # 4. Build 2027 bid info map from auction_bids.csv
    bid_map: dict[str, dict[str, Any]] = {}
    if not bids_df.empty:
        bpid_col = pick_col(bids_df.columns.tolist(), "player_id", "id")
        bseason_col = pick_col(bids_df.columns.tolist(), "season", "year")
        bset_col = pick_col(bids_df.columns.tolist(), "set", "auction_set", "pool")
        bbase_col = pick_col(bids_df.columns.tolist(), "base_price_lakh", "base_price", "base_lakh")
        b2027 = bids_df[bids_df[bseason_col].astype(str).str.contains("2027")] if bseason_col else bids_df
        if bpid_col:
            for _, row in b2027.iterrows():
                pid = str(row[bpid_col])
                raw_base = pd.to_numeric(row[bbase_col], errors="coerce") if bbase_col else np.nan
                bid_map[pid] = {
                    "set": str(row[bset_col]).strip() if bset_col and pd.notna(row[bset_col]) else "",
                    "base_price_lakh": int(raw_base) if pd.notna(raw_base) and raw_base > 0 else None,
                }

    # 5. Build worldwide photo / flag / bowling style lookup
    world_map: dict[str, dict[str, str]] = {}
    if not world_df.empty:
        wname_col = pick_col(world_df.columns.tolist(), "fullname", "full_name", "name", "player_name")
        wimg_col = pick_col(world_df.columns.tolist(), "image_path", "image_url", "photo")
        wflag_col = pick_col(world_df.columns.tolist(), "country_image_path", "flag_url")
        wbowl_col = pick_col(world_df.columns.tolist(), "bowlingstyle", "bowling_style")
        if wname_col:
            for _, row in world_df.iterrows():
                key = normalize_name(row[wname_col])
                if not key:
                    continue
                world_map[key] = {
                    "image_url": str(row[wimg_col]).strip() if wimg_col and pd.notna(row[wimg_col]) else "",
                    "flag_url": str(row[wflag_col]).strip() if wflag_col and pd.notna(row[wflag_col]) else "",
                    "bowling_style": str(row[wbowl_col]).strip() if wbowl_col and pd.notna(row[wbowl_col]) else "",
                }

    # 6. Build 2027 status map
    status_2027_map: dict[str, dict[str, Any]] = {}
    if not seasons_2027.empty:
        for _, row in seasons_2027.iterrows():
            pid = str(row[spid_col])
            raw_how = str(row[how_col]).lower().strip() if how_col and pd.notna(row[how_col]) else ""
            raw_purse = pd.to_numeric(row[purse_col], errors="coerce") if purse_col else np.nan
            status_2027_map[pid] = {
                "team_id": normalize_team_id(row[team_col]) if team_col else None,
                "how": raw_how,
                "purse_lakh": int(raw_purse) if pd.notna(raw_purse) else 0,
            }

    # 7. Assemble clean player objects
    output_players: list[dict[str, Any]] = []
    team_pursets: dict[str, int] = {t["team_id"]: 0 for t in TEAM_CONFIG}

    for _, row in players_df.iterrows():
        pid = str(row[pid_col])
        if pid in retired_ids:
            continue
        name = str(row[name_col]).strip()
        if not name or name.lower() == "nan":
            continue
        country = str(row[country_col]).strip() if country_col and pd.notna(row[country_col]) else "India"
        is_overseas = country.lower() != "india"
        role = normalize_role(row[role_col]) if role_col else "BAT"

        st = stats_map.get(
            pid,
            {"matches": 0, "runs": 0, "strike_rate": 0.0, "wickets": 0, "economy": 0.0, "bat_rating": 55, "bowl_rating": 40},
        )
        bat_r = st["bat_rating"]
        bowl_r = st["bowl_rating"]
        if role == "BAT":
            overall = clamp_score(bat_r * 0.85 + bowl_r * 0.15)
        elif role == "WK":
            overall = clamp_score(bat_r * 0.88 + 10)
        elif role == "BOWL":
            overall = clamp_score(bowl_r * 0.88 + bat_r * 0.12)
        else:
            overall = clamp_score(bat_r * 0.52 + bowl_r * 0.52)

        w_info = world_map.get(normalize_name(name), {})
        raw_bowl_style = w_info.get("bowling_style") or (str(row[bowl_col]).strip() if bowl_col and pd.notna(row[bowl_col]) else "")
        bowling_type = parse_bowling_type(raw_bowl_style, role)

        b_info = bid_map.get(pid, {})
        base_price = b_info.get("base_price_lakh") or compute_default_base_price(overall)
        default_set = (
            "Marquee"
            if overall >= 90
            else "Set 1 - Batters"
            if role == "BAT"
            else "Set 2 - All-Rounders"
            if role == "AR"
            else "Set 3 - Wicketkeepers"
            if role == "WK"
            else "Set 4 - Fast Bowlers"
            if bowling_type == "PACE"
            else "Set 5 - Spinners"
        )
        s27 = status_2027_map.get(pid, {})
        how = s27.get("how", "")
        is_retained = how in {"retained", "carried"}
        prev_team = s27.get("team_id")
        retention_price = s27.get("purse_lakh", 0) if is_retained else 0

        if is_retained and prev_team in team_pursets:
            team_pursets[prev_team] += retention_price

        output_players.append(
            {
                "player_id": pid,
                "name": name,
                "role": role,
                "country": country,
                "is_overseas": is_overseas,
                "bowling_type": bowling_type,
                "set": b_info.get("set") or default_set,
                "base_price_lakh": int(base_price),
                "batting_rating": bat_r,
                "bowling_rating": bowl_r,
                "overall_rating": overall,
                "stats": {
                    "matches": st["matches"],
                    "runs": st["runs"],
                    "strike_rate": st["strike_rate"],
                    "wickets": st["wickets"],
                    "economy": st["economy"],
                },
                "image_url": w_info.get("image_url") or "/players/default-silhouette.png",
                "flag_url": w_info.get("flag_url") or "",
                "previous_team_id": prev_team,
                "how_2027": how or "auction",
                "retained_2027": is_retained,
                "retention_price_lakh": retention_price,
            }
        )

    teams_out = []
    for team in TEAM_CONFIG:
        tid = team["team_id"]
        teams_out.append({**team, "retained_spent_lakhs": team_pursets.get(tid, 0)})

    output_players.sort(key=lambda p: (SET_ORDER.index(p["set"]) if p["set"] in SET_ORDER else 99, -p["overall_rating"]))
    print(f"[data_prep] Built {len(output_players)} active players across {len(teams_out)} franchises.")
    return output_players, teams_out


def write_outputs(out_dir: Path, players: list[dict[str, Any]] | None, teams: list[dict[str, Any]] | None) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    rules_path = out_dir / "auction_rules.json"
    rules_path.write_text(json.dumps(AUCTION_RULES, indent=2), encoding="utf-8")

    if teams is not None:
        (out_dir / "teams.json").write_text(json.dumps(teams, indent=2), encoding="utf-8")
    elif (SERVER_DATA_DIR / "teams.json").exists():
        shutil.copy2(SERVER_DATA_DIR / "teams.json", out_dir / "teams.json")

    if players is not None:
        (out_dir / "players.json").write_text(json.dumps(players, indent=2), encoding="utf-8")
    elif (SERVER_DATA_DIR / "players.json").exists():
        shutil.copy2(SERVER_DATA_DIR / "players.json", out_dir / "players.json")

    print(f"[data_prep] Wrote JSON assets to {out_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare IPL Auction datasets.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--sync-server", action="store_true", help="Also copy generated JSON files to server/data/")
    parser.add_argument("--fallback-only", action="store_true", help="Skip raw CSV parsing and copy starter dataset.")
    args = parser.parse_args()

    result = None if args.fallback_only else build_from_raw_csvs(args.raw_dir)
    if result is None:
        print("[data_prep] Using built-in starter dataset (drop raw CSVs into data_prep/raw/ for full 2018-2027 ETL).")
        write_outputs(args.out_dir, None, None)
    else:
        players, teams = result
        write_outputs(args.out_dir, players, teams)
        if args.sync_server:
            write_outputs(SERVER_DATA_DIR, players, teams)


if __name__ == "__main__":
    main()
