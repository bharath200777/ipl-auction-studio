"""
Full IPL 2018-2027 Dataset ETL + Wikidata Batch Portrait Resolver (Pure Python Stdlib)
======================================================================================
Processes the exact downloaded CSVs in data_prep/raw/:
  - players.csv         (621 players, roles, country, bowling_kind, wikidata_id)
  - player_seasons.csv  (2018-2027, filters left_ipl, 2027 retentions & 2018-2026 stats)
  - auction_bids.csv    (2027 set codes & base_price_lakh)

Also resolves real portrait photo URLs from Wikidata P18 (image) in fast 50-ID batches
(preserving any already-resolved portrait URLs).

Outputs:
  - server/data/players.json
  - data_prep/output/players.json
"""

from __future__ import annotations

import csv
import difflib
import hashlib
import json
import re
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data_prep" / "raw"
OUT_DIR = ROOT / "data_prep" / "output"
SERVER_PLAYERS = ROOT / "server" / "data" / "players.json"
HEADERS = {"User-Agent": "IPLAuctionStudio/1.0 (https://localhost:4000)"}

SET_FRIENDLY_MAP = {
    "M": "Marquee",
    "BA": "Set 1 - Batters",
    "AL": "Set 2 - All-Rounders",
    "WK": "Set 3 - Wicketkeepers",
    "FA": "Set 4 - Fast Bowlers",
    "SP": "Set 5 - Spinners",
    "UBA": "Uncapped Batters",
    "UAL": "Uncapped All-Rounders",
    "UWK": "Uncapped Wicketkeepers",
    "UFA": "Uncapped Fast Bowlers",
    "USP": "Uncapped Spinners",
}

TEAM_CODES = {"CSK", "MI", "RCB", "KKR", "SRH", "RR", "DC", "PBKS", "LSG", "GT"}


def norm_name(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", "", (text or "").lower().strip()))


def norm_role(raw_role: str) -> str:
    t = (raw_role or "").lower().strip()
    if "wicket" in t or "wk" in t:
        return "WK"
    if "all-rounder" in t or "allrounder" in t:
        return "AR"
    if "bowl" in t:
        return "BOWL"
    return "BAT"


def norm_bowling_type(bowling_kind: str, bowling_style: str, role: str) -> str:
    kind = (bowling_kind or "").lower().strip()
    if kind == "pace":
        return "PACE"
    if kind == "spin":
        return "SPIN"
    style = (bowling_style or "").lower().strip()
    if any(k in style for k in ("spin", "offbreak", "legbreak", "orthodox", "chinaman", "wrist", "slow")):
        return "SPIN"
    if any(k in style for k in ("fast", "medium", "seam", "pace")):
        return "PACE"
    return "NONE"


def friendly_set(raw_set: str, overall: int, role: str, bowling_type: str) -> str:
    code = (raw_set or "").strip().upper()
    if code:
        prefix = re.sub(r"\d+$", "", code)
        if prefix in SET_FRIENDLY_MAP:
            return SET_FRIENDLY_MAP[prefix]
        return f"Set {code}"
    if overall >= 86:
        return "Marquee"
    if role == "BAT":
        return "Set 1 - Batters"
    if role == "AR":
        return "Set 2 - All-Rounders"
    if role == "WK":
        return "Set 3 - Wicketkeepers"
    if bowling_type == "PACE":
        return "Set 4 - Fast Bowlers"
    return "Set 5 - Spinners"


def to_float(val: Any) -> float:
    try:
        if val is None or str(val).strip() == "":
            return 0.0
        return float(val)
    except ValueError:
        return 0.0


def clamp(val: float, lo: int = 28, hi: int = 97) -> int:
    return int(round(max(lo, min(hi, val))))


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 1.0
    s = sorted(values)
    idx = min(len(s) - 1, max(0, int(round((len(s) - 1) * pct))))
    return max(s[idx], 1.0)


def commons_thumb_url(filename: str, width: int = 400) -> str:
    clean = filename.replace(" ", "_")
    digest = hashlib.md5(clean.encode("utf-8")).hexdigest()
    quoted = urllib.parse.quote(clean)
    return f"https://upload.wikimedia.org/wikipedia/commons/thumb/{digest[0]}/{digest[:2]}/{quoted}/{width}px-{quoted}"


def fetch_wikidata_images(qids: list[str]) -> dict[str, str]:
    """Fetch P18 image URLs from Wikidata in batches of 50 QIDs."""
    unique = sorted({q.strip() for q in qids if q and q.strip().startswith("Q")})
    out: dict[str, str] = {}
    for i in range(0, len(unique), 50):
        chunk = unique[i : i + 50]
        params = urllib.parse.urlencode(
            {
                "action": "wbgetentities",
                "ids": "|".join(chunk),
                "props": "claims",
                "format": "json",
            }
        )
        url = f"https://www.wikidata.org/w/api.php?{params}"
        req = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=18) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            print(f"[wikidata] batch {i} warn: {exc}", flush=True)
            continue

        for qid, entity in data.get("entities", {}).items():
            claims = entity.get("claims", {})
            p18 = claims.get("P18", [])
            if not p18:
                continue
            val = p18[0].get("mainsnak", {}).get("datavalue", {}).get("value")
            if isinstance(val, str) and val.strip():
                # Skip SVGs/audio/non-photos
                lower = val.lower()
                if lower.endswith((".jpg", ".jpeg", ".png", ".webp")):
                    out[qid] = commons_thumb_url(val.strip(), width=400)
    return out


# Season recency weights so 2024-2026 form carries far more weight than 2018-2021
SEASON_WEIGHTS: dict[int, float] = {
    2026: 2.0,
    2025: 1.6,
    2024: 1.3,
    2023: 0.95,
    2022: 0.85,
    2021: 0.6,
    2020: 0.55,
    2019: 0.5,
    2018: 0.45,
}

# Known name aliases between IPL Auction CSV and Sportmonks/Kaggle CSV
NAME_ALIASES: dict[str, list[str]] = {
    "kl rahul": ["lokesh rahul", "k l rahul"],
    "sai sudharsan": ["b sai sudharsan", "sai sudarshan", "b sai sudarshan"],
    "prabhsimran singh": ["simran singh", "prabh simran singh"],
    "varun chakaravarthy": ["varun chakravarthy"],
    "t natarajan": ["thangarasu natarajan"],
    "phil salt": ["philip salt", "philip dean salt"],
    "jos buttler": ["joseph buttler"],
    "akash maharaj singh": ["akash singh"],
    "digvesh singh rathi": ["digvesh rathi"],
    "arshin kulkarni": ["arshin atul kulkarni"],
    "naman dhir": ["naman dhir"],
    "donovan ferreira": ["donovan ferreira"],
    "ashutosh sharma": ["ashutosh sharma"],
    "priyansh arya": ["priyansh arya"],
    "ayush mhatre": ["ayush mhatre"],
    "lhuan dre pretorious": ["lhuandre pretorious", "lhuan-dre pretorious"],
}


def find_worldwide_csv() -> Path | None:
    """Locate the Kaggle Cricket Players Worldwide CSV in data_prep/raw/."""
    known = {
        "players.csv",
        "player_seasons.csv",
        "auction_bids.csv",
    }
    candidates = [
        RAW_DIR / "cricket_players_worldwide.csv",
        RAW_DIR / "players_worldwide.csv",
        RAW_DIR / "worldwide_players.csv",
    ]
    for path in candidates:
        if path.exists():
            return path
    for path in sorted(RAW_DIR.glob("*.csv")):
        if path.name.lower() not in known:
            return path
    return None


def pick_field(row: dict[str, str], *names: str) -> str:
    lower_map = {k.lower().strip(): v for k, v in row.items()}
    for n in names:
        val = lower_map.get(n.lower())
        if val is not None and str(val).strip():
            return str(val).strip()
    return ""


def load_worldwide_lookup() -> tuple[dict[str, dict[str, str]], dict[str, dict[str, str]]]:
    """Load exact + first/last token lookups from Kaggle Cricket Players Worldwide CSV."""
    csv_path = find_worldwide_csv()
    if not csv_path:
        return {}, {}
    print(f"[etl] Merging Cricket Players Worldwide dataset: {csv_path.name}", flush=True)
    exact: dict[str, dict[str, str]] = {}
    first_last: dict[str, dict[str, str]] = {}
    with open(csv_path, encoding="utf-8-sig", errors="replace") as f:
        for row in csv.DictReader(f):
            full = pick_field(row, "Fullname", "full_name", "fullname", "name", "player_name")
            first = pick_field(row, "firstname", "first_name")
            last = pick_field(row, "lastname", "last_name")
            if not full and (first or last):
                full = f"{first} {last}".strip()
            if not full:
                continue
            img = pick_field(row, "Image_path", "image_path", "image_url", "photo")
            flag = pick_field(row, "Country_image_path", "country_image_path", "flag_url")
            bowl = pick_field(row, "Bowlingstyle", "bowling_style", "bowlingstyle")
            country = pick_field(row, "country_name", "country").lower()
            if img.lower() in {"nan", "none", "null", "n/a"}:
                img = ""
            if flag.lower() in {"nan", "none", "null", "n/a"}:
                flag = ""
            # Prefer real Sportmonks player photos over placeholder.png
            if "placeholder" in img.lower():
                img = ""
            key = norm_name(full)
            if key and (img or flag or bowl):
                rec = {
                    "image_url": img or exact.get(key, {}).get("image_url", ""),
                    "flag_url": flag or exact.get(key, {}).get("flag_url", ""),
                    "bowling_style": bowl or exact.get(key, {}).get("bowling_style", ""),
                    "country": country or exact.get(key, {}).get("country", ""),
                }
                exact[key] = rec
                tokens = key.split()
                if len(tokens) >= 2 and rec["image_url"]:
                    fl_key = f"{tokens[0]} {tokens[-1]}"
                    if fl_key not in first_last:
                        first_last[fl_key] = rec
    print(f"[etl] Loaded {len(exact)} worldwide player entries ({len(first_last)} first/last keys).", flush=True)
    return exact, first_last


def resolve_worldwide_match(
    name: str,
    full_name: str,
    country: str,
    exact: dict[str, dict[str, str]],
    first_last: dict[str, dict[str, str]],
    all_keys: list[str],
) -> dict[str, str] | None:
    if not exact:
        return None
    n_name = norm_name(name)
    n_full = norm_name(full_name)
    candidates = [n_name, n_full, *NAME_ALIASES.get(n_name, []), *NAME_ALIASES.get(n_full, [])]
    for cand in candidates:
        if cand and cand in exact:
            return exact[cand]
    # First + Last token match (skips middle names)
    for cand in candidates:
        toks = cand.split()
        if len(toks) >= 2:
            fl = f"{toks[0]} {toks[-1]}"
            if fl in first_last:
                return first_last[fl]
    # High-confidence fuzzy match with country sanity check when available
    c_low = (country or "").lower().strip()
    if n_name:
        hits = difflib.get_close_matches(n_name, all_keys, n=3, cutoff=0.86)
        for h in hits:
            rec = exact[h]
            if not rec.get("image_url"):
                continue
            if not c_low or not rec.get("country") or c_low in rec["country"] or rec["country"] in c_low:
                return rec
    return None


def main() -> None:
    # Load Kaggle Cricket Players Worldwide CSV if dropped into data_prep/raw/
    worldwide_lookup, worldwide_fl = load_worldwide_lookup()
    worldwide_keys = list(worldwide_lookup.keys())

    # Preserve existing resolved photos so we don't lose any good URLs
    existing_photos: dict[str, str] = {}
    if SERVER_PLAYERS.exists() and not worldwide_lookup:
        try:
            old = json.loads(SERVER_PLAYERS.read_text(encoding="utf-8"))
            for p in old:
                img = p.get("image_url", "")
                if img.startswith("http"):
                    existing_photos[norm_name(p["name"])] = img
        except Exception:
            pass

    with open(RAW_DIR / "players.csv", encoding="utf-8") as f:
        raw_players = list(csv.DictReader(f))
    with open(RAW_DIR / "player_seasons.csv", encoding="utf-8") as f:
        raw_seasons = list(csv.DictReader(f))
    with open(RAW_DIR / "auction_bids.csv", encoding="utf-8") as f:
        raw_bids = list(csv.DictReader(f))

    # 1. Identify retired / withdrawn players using left_ipl
    left_ids = {
        r["player_id"].strip()
        for r in raw_seasons
        if (r.get("left_ipl") or "").strip().lower() in {"retired", "withdrew", "1", "true", "yes"}
    }

    # 2. Aggregate 2018-2026 raw stats + recency-weighted form metrics
    agg: dict[str, dict[str, float]] = defaultdict(
        lambda: {
            "matches": 0.0,
            "runs": 0.0,
            "balls_faced": 0.0,
            "wickets": 0.0,
            "runs_conceded": 0.0,
            "overs": 0.0,
            "w_matches": 0.0,
            "w_runs": 0.0,
            "w_balls_faced": 0.0,
            "w_wickets": 0.0,
            "w_runs_conceded": 0.0,
            "w_overs": 0.0,
        }
    )
    status_2027: dict[str, dict[str, Any]] = {}
    last_team: dict[str, str] = {}

    for row in raw_seasons:
        pid = row["player_id"].strip()
        yr = row.get("season", "").strip()
        team = (row.get("team") or "").strip().upper()
        if team in TEAM_CODES:
            last_team[pid] = team

        if yr == "2027":
            price = to_float(row.get("price_lakh")) or to_float(row.get("purse_lakh"))
            how = (row.get("how") or "").strip().lower()
            status_2027[pid] = {
                "team_id": team if team in TEAM_CODES else None,
                "how": how,
                "price_lakh": int(round(price)) if price > 0 else 0,
            }
        elif yr.isdigit() and 2018 <= int(yr) <= 2026:
            w = SEASON_WEIGHTS.get(int(yr), 0.5)
            m = to_float(row.get("matches"))
            r = to_float(row.get("runs"))
            bf = to_float(row.get("balls_faced"))
            wk = to_float(row.get("wickets"))
            rc = to_float(row.get("runs_conceded"))
            ov = to_float(row.get("overs"))
            a = agg[pid]
            a["matches"] += m
            a["runs"] += r
            a["balls_faced"] += bf
            a["wickets"] += wk
            a["runs_conceded"] += rc
            a["overs"] += ov
            a["w_matches"] += m * w
            a["w_runs"] += r * w
            a["w_balls_faced"] += bf * w
            a["w_wickets"] += wk * w
            a["w_runs_conceded"] += rc * w
            a["w_overs"] += ov * w

    # 3. Extract 2027 auction bid sets & base prices (fallback to latest bid row)
    bid_2027: dict[str, dict[str, Any]] = {}
    bid_any: dict[str, dict[str, Any]] = {}
    for row in raw_bids:
        pid = row["player_id"].strip()
        yr = (row.get("season") or "").strip()
        base = int(round(to_float(row.get("base_price_lakh"))))
        raw_set = (row.get("set") or "").strip()
        entry = {"set": raw_set, "base_price_lakh": base if base > 0 else None}
        bid_any[pid] = entry
        if yr == "2027":
            bid_2027[pid] = entry

    # Normalization caps using weighted 99th percentile for realistic separation at the top
    w_runs_cap = percentile([a["w_runs"] for a in agg.values() if a["w_runs"] > 0], 0.99)
    w_wkts_cap = percentile([a["w_wickets"] for a in agg.values() if a["w_wickets"] > 0], 0.99)
    w_mat_cap = percentile([a["w_matches"] for a in agg.values() if a["w_matches"] > 0], 0.98)

    # 4. Fetch Wikidata portraits in fast batches
    qids = [r.get("wikidata_id", "").strip() for r in raw_players if r["player_id"].strip() not in left_ids]
    print(f"[etl] Fetching Wikidata portraits for {len(qids)} active players...", flush=True)
    wiki_imgs = fetch_wikidata_images(qids)
    print(f"[etl] Wikidata returned {len(wiki_imgs)} portrait URLs.", flush=True)

    # 5. Build clean player list
    players_out: list[dict[str, Any]] = []
    for row in raw_players:
        pid = row["player_id"].strip()
        if pid in left_ids:
            continue
        name = (row.get("name") or row.get("full_name") or "").strip()
        if not name:
            continue
        country = (row.get("country") or "India").strip() or "India"
        is_overseas = country.lower() != "india"
        role = norm_role(row.get("role", ""))
        bowling_type = norm_bowling_type(row.get("bowling_kind", ""), row.get("bowling_style", ""), role)

        a = agg[pid]
        matches = int(round(a["matches"]))
        runs = int(round(a["runs"]))
        sr = round((a["runs"] / a["balls_faced"]) * 100.0, 1) if a["balls_faced"] > 0 else 0.0
        wickets = int(round(a["wickets"]))
        econ = round(a["runs_conceded"] / a["overs"], 2) if a["overs"] > 0 else 0.0

        # Recency-weighted batting & bowling metrics
        w_sr = (a["w_runs"] / a["w_balls_faced"]) * 100.0 if a["w_balls_faced"] > 0 else 0.0
        w_econ = (a["w_runs_conceded"] / a["w_overs"]) if a["w_overs"] > 0 else 0.0

        # Guard against tiny-sample outliers (e.g. 1 ball bowled at 40 econ)
        if a["w_runs"] > 0 or role in {"BAT", "WK", "AR"}:
            run_vol = (min(1.0, a["w_runs"] / w_runs_cap) ** 0.72) * 44.0
            sr_score = max(0.0, min(1.0, (w_sr - 105.0) / 70.0)) * 20.0 if a["runs"] >= 100 else 6.0
            exp_bat = min(1.0, a["w_matches"] / w_mat_cap) * 10.0
            bat_rating = clamp(24.0 + run_vol + sr_score + exp_bat, 26, 97)
        else:
            bat_rating = 26

        if a["wickets"] >= 2:
            wkt_vol = (min(1.0, a["w_wickets"] / w_wkts_cap) ** 0.72) * 44.0
            econ_score = max(0.0, min(1.0, (10.6 - w_econ) / 4.2)) * 20.0 if a["overs"] >= 8 else 6.0
            exp_bwl = min(1.0, a["w_matches"] / w_mat_cap) * 10.0
            bowl_rating = clamp(24.0 + wkt_vol + econ_score + exp_bwl, 26, 97)
        else:
            bowl_rating = 26

        # Balanced overall rating without flat WK inflation
        if role == "BAT":
            overall = clamp(bat_rating * 0.94 + bowl_rating * 0.06, 30, 96)
        elif role == "WK":
            overall = clamp(bat_rating * 0.96 + 1.5, 30, 95)
        elif role == "BOWL":
            overall = clamp(bowl_rating * 0.94 + bat_rating * 0.06, 30, 96)
        else:
            overall = clamp(bat_rating * 0.50 + bowl_rating * 0.50 + 2.5, 32, 96)

        b_info = bid_2027.get(pid) or bid_any.get(pid) or {}
        base_price = b_info.get("base_price_lakh")
        if not base_price:
            if overall >= 84:
                base_price = 200
            elif overall >= 76:
                base_price = 150
            elif overall >= 66:
                base_price = 100
            elif overall >= 52:
                base_price = 50
            else:
                base_price = 30

        s27 = status_2027.get(pid, {})
        how_27 = s27.get("how", "")
        is_retained = how_27 in {"retained", "traded", "carried"}
        prev_team = s27.get("team_id") or last_team.get(pid)
        retention_price = s27.get("price_lakh", 0) if is_retained else 0

        # Prefer Kaggle Cricket Players Worldwide headshot & flag (exact -> alias -> first/last -> fuzzy),
        # then Wikipedia/Wikidata, else clean silhouette
        qid = (row.get("wikidata_id") or "").strip()
        w_match = resolve_worldwide_match(
            name,
            row.get("full_name") or "",
            country,
            worldwide_lookup,
            worldwide_fl,
            worldwide_keys,
        )
        if w_match and w_match.get("bowling_style") and bowling_type == "NONE":
            bowling_type = norm_bowling_type("", w_match["bowling_style"], role)
        image_url = (
            (w_match or {}).get("image_url")
            or existing_photos.get(norm_name(name))
            or wiki_imgs.get(qid)
            or "/players/default-silhouette.png"
        )
        flag_url = (w_match or {}).get("flag_url") or ""

        players_out.append(
            {
                "player_id": f"p_{pid}",
                "name": name,
                "role": role,
                "country": country,
                "is_overseas": is_overseas,
                "bowling_type": bowling_type,
                "set": friendly_set(b_info.get("set", ""), overall, role, bowling_type),
                "base_price_lakh": int(base_price),
                "batting_rating": bat_rating,
                "bowling_rating": bowl_rating,
                "overall_rating": overall,
                "stats": {
                    "matches": matches,
                    "runs": runs,
                    "strike_rate": sr,
                    "wickets": wickets,
                    "economy": econ,
                },
                "image_url": image_url,
                "flag_url": flag_url,
                "previous_team_id": prev_team,
                "how_2027": how_27 or "auction",
                "retained_2027": is_retained,
                "retention_price_lakh": retention_price,
            }
        )

    # Sort queue smartly: Marquee / highest rated stars first, then active 2027 players, then rest
    def sort_key(p: dict[str, Any]) -> tuple[int, int, int]:
        has_2027 = 0 if p["player_id"][2:] in status_2027 or p["player_id"][2:] in bid_2027 else 1
        marquee = 0 if p["overall_rating"] >= 82 else 1
        return (marquee, has_2027, -p["overall_rating"])

    players_out.sort(key=sort_key)

    formatted = json.dumps(players_out, indent=2)
    SERVER_PLAYERS.write_text(formatted, encoding="utf-8")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "players.json").write_text(formatted, encoding="utf-8")

    with_photos = sum(1 for p in players_out if p["image_url"].startswith("http"))
    retained_cnt = sum(1 for p in players_out if p["retained_2027"])
    print(f"[etl] DONE! Wrote {len(players_out)} active IPL players ({retained_cnt} 2027 retained/traded, {len(left_ids)} retired/withdrawn filtered out).", flush=True)
    print(f"[etl] Players with real portrait photos: {with_photos}/{len(players_out)}", flush=True)


if __name__ == "__main__":
    main()
