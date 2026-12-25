"""Fill missing player photos in server/data/players.json (and data_prep/output/players.json).

Sources (in priority order):
1. Fuzzy / token match against data_prep/raw/players_data_with_all_info.csv (rejecting placeholder.png)
2. English Wikipedia pageimages API (exact + redirect title lookup, batched)
3. English Wikipedia cricket-filtered search -> pageimages thumbnail lookup (concurrent)

Uses only Python stdlib.
"""

from __future__ import annotations

import csv
import json
import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER_PLAYERS = ROOT / "server" / "data" / "players.json"
OUTPUT_PLAYERS = ROOT / "data_prep" / "output" / "players.json"
KAGGLE_CSV = ROOT / "data_prep" / "raw" / "players_data_with_all_info.csv"

USER_AGENT = "IPLAuctionStudio/1.0 (https://ipl-auction-studio.onrender.com; cricket-auction-app)"
CRICKET_WORDS = re.compile(
    r"\b(cricketer|cricket|ipl|indian premier league|bowler|batsman|batter|wicket-?keeper|all-?rounder|t20|ranji|syed mushtaq)\b",
    re.I,
)
BAD_IMG = re.compile(r"(placeholder|default-silhouette|no[_-]?image|blank|icon|flag|logo|commons-logo|svg$)", re.I)


def norm(name: str) -> str:
    s = name.lower().strip()
    s = re.sub(r"[^a-z0-9\s]", "", s)
    s = re.sub(r"\s+", " ", s)
    return s


def is_missing(url: str | None) -> bool:
    if not url:
        return True
    u = url.strip().lower()
    if not u or "default-silhouette" in u or "placeholder" in u:
        return True
    return False


def valid_photo_url(url: str | None) -> bool:
    if not url:
        return False
    u = url.strip()
    if not u.startswith(("http://", "https://")):
        return False
    if BAD_IMG.search(u):
        return False
    return True


def fetch_json(url: str, timeout: int = 12) -> dict | None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def load_kaggle_index() -> tuple[dict[str, str], dict[tuple[str, str], list[tuple[str, str]]]]:
    exact: dict[str, str] = {}
    by_first_last: dict[tuple[str, str], list[tuple[str, str]]] = {}
    if not KAGGLE_CSV.exists():
        return exact, by_first_last

    with KAGGLE_CSV.open("r", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            img = (row.get("Image_path") or row.get("image_path") or "").strip()
            if not valid_photo_url(img):
                continue
            full = (row.get("Fullname") or row.get("fullname") or row.get("name") or "").strip()
            first = (row.get("Firstname") or "").strip()
            last = (row.get("Lastname") or "").strip()
            for candidate in (full, f"{first} {last}".strip()):
                if not candidate:
                    continue
                n = norm(candidate)
                if n and n not in exact:
                    exact[n] = img
                toks = n.split()
                if len(toks) >= 2:
                    key = (toks[0], toks[-1])
                    by_first_last.setdefault(key, []).append((n, img))
    return exact, by_first_last


def match_kaggle(name: str, exact: dict[str, str], by_fl: dict[tuple[str, str], list[tuple[str, str]]]) -> str | None:
    n = norm(name)
    if n in exact:
        return exact[n]
    toks = n.split()
    if len(toks) >= 2:
        key = (toks[0], toks[-1])
        cands = by_fl.get(key)
        if cands and len(cands) == 1:
            return cands[0][1]
        # Try dropping middle name
        short = f"{toks[0]} {toks[-1]}"
        if short in exact:
            return exact[short]
        # Common spelling swap: Abhishek / Abishek, Mohd / Mohammed
        alt = n.replace("abishek", "abhishek").replace("choudhary", "chaudhary").replace("mohd ", "mohammed ")
        if alt in exact:
            return exact[alt]
    return None


def wiki_batch_pageimages(names: list[str]) -> dict[str, str]:
    found: dict[str, str] = {}
    batch_size = 20
    for i in range(0, len(names), batch_size):
        batch = names[i : i + batch_size]
        titles = "|".join(batch)
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "format": "json",
                "redirects": "1",
                "prop": "pageimages|extracts",
                "piprop": "thumbnail",
                "pithumbsize": "420",
                "exintro": "1",
                "explaintext": "1",
                "exsentences": "2",
                "titles": titles,
            }
        )
        data = fetch_json(f"https://en.wikipedia.org/w/api.php?{params}")
        if not data or "query" not in data:
            continue
        q = data["query"]
        # Map redirects/normalizations back to original requested names
        norm_map: dict[str, str] = {}
        for item in q.get("normalized", []):
            norm_map[item["to"]] = item["from"]
        for item in q.get("redirects", []):
            src = norm_map.get(item["from"], item["from"])
            norm_map[item["to"]] = src

        pages = q.get("pages", {})
        for page in pages.values():
            if "missing" in page:
                continue
            title = page.get("title", "")
            extract = page.get("extract", "") or ""
            thumb = (page.get("thumbnail") or {}).get("source", "")
            if not valid_photo_url(thumb):
                continue
            if not CRICKET_WORDS.search(title + " " + extract):
                continue
            orig = norm_map.get(title, title)
            found[norm(orig)] = thumb
        time.sleep(0.15)
    return found


def wiki_search_player(name: str, country: str | None = None) -> str | None:
    queries = [f'"{name}" cricketer', f"{name} IPL cricketer"]
    if country:
        queries.append(f"{name} {country} cricket")

    for q in queries:
        params = urllib.parse.urlencode(
            {
                "action": "query",
                "format": "json",
                "generator": "search",
                "gsrsearch": q,
                "gsrlimit": "4",
                "prop": "pageimages|extracts",
                "piprop": "thumbnail",
                "pithumbsize": "420",
                "exintro": "1",
                "explaintext": "1",
                "exsentences": "2",
            }
        )
        data = fetch_json(f"https://en.wikipedia.org/w/api.php?{params}")
        if not data or "query" not in data:
            continue
        pages = list((data["query"].get("pages") or {}).values())
        pages.sort(key=lambda p: p.get("index", 99))
        name_toks = [t for t in norm(name).split() if len(t) >= 3]
        last_tok = name_toks[-1] if name_toks else ""
        for page in pages:
            title = page.get("title", "")
            extract = page.get("extract", "") or ""
            thumb = (page.get("thumbnail") or {}).get("source", "")
            if not valid_photo_url(thumb):
                continue
            if not CRICKET_WORDS.search(title + " " + extract):
                continue
            tn = norm(title)
            if last_tok and last_tok not in tn:
                continue
            # Require at least first token prefix or exact surname+first initial
            first_tok = name_toks[0] if name_toks else ""
            if first_tok and first_tok[:3] not in tn and first_tok[0] not in tn.split()[0][:1]:
                continue
            return thumb
    return None


def main() -> None:
    players = json.loads(SERVER_PLAYERS.read_text(encoding="utf-8"))
    missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Total players: {len(players)} | Currently missing photo: {len(missing)}")

    exact_k, by_fl_k = load_kaggle_index()
    print(f"Kaggle photo index loaded: {len(exact_k)} exact names")

    matched_kaggle = 0
    still_need_wiki: list[dict] = []
    for p in missing:
        url = match_kaggle(p["name"], exact_k, by_fl_k)
        if url:
            p["image_url"] = url
            matched_kaggle += 1
        else:
            still_need_wiki.append(p)
    print(f"Stage 1 (Kaggle fuzzy match): +{matched_kaggle} | Remaining: {len(still_need_wiki)}")

    # Stage 2: Wikipedia direct batch lookup
    direct_names = [p["name"] for p in still_need_wiki]
    direct_hits = wiki_batch_pageimages(direct_names)
    matched_wiki_direct = 0
    still_need_search: list[dict] = []
    for p in still_need_wiki:
        url = direct_hits.get(norm(p["name"]))
        if url:
            p["image_url"] = url
            matched_wiki_direct += 1
        else:
            still_need_search.append(p)
    print(f"Stage 2 (Wikipedia direct batch): +{matched_wiki_direct} | Remaining: {len(still_need_search)}")

    # Stage 3: Wikipedia cricket search (concurrent)
    matched_wiki_search = 0
    with ThreadPoolExecutor(max_workers=6) as ex:
        fut_map = {ex.submit(wiki_search_player, p["name"], p.get("country")): p for p in still_need_search}
        for fut in as_completed(fut_map):
            p = fut_map[fut]
            url = fut.result()
            if url:
                p["image_url"] = url
                matched_wiki_search += 1

    still_missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Stage 3 (Wikipedia cricket search): +{matched_wiki_search}")
    print(f"Summary: Before={len(missing)} | Fixed={len(missing) - len(still_missing)} | Still missing={len(still_missing)}")

    SERVER_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
    if OUTPUT_PLAYERS.exists():
        OUTPUT_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved updated JSON to {SERVER_PLAYERS}")
    if still_missing:
        print("Sample still missing:", [p["name"] for p in still_missing[:30]])


if __name__ == "__main__":
    main()
