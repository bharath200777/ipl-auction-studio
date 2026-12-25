"""Second pass: read https://iplt20players.com/sitemaps/players.xml to match remaining missing players."""

from __future__ import annotations

import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER_PLAYERS = ROOT / "server" / "data" / "players.json"
OUTPUT_PLAYERS = ROOT / "data_prep" / "output" / "players.json"
UA = "Mozilla/5.0 (compatible; IPLAuctionStudio/1.0; +https://ipl-auction-studio.onrender.com)"
PORTRAIT_RE = re.compile(r"https?://iplt20players\.com/portraits/[a-z0-9\-]+\.webp|/portraits/[a-z0-9\-]+\.webp", re.I)


def is_missing(url: str | None) -> bool:
    if not url:
        return True
    u = url.strip().lower()
    return not u or "default-silhouette" in u or "placeholder" in u


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", "", s.lower())).strip()


def fetch_text(url: str, timeout: int = 12) -> str | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="ignore")
    except Exception:
        return None


def main() -> None:
    sm = fetch_text("https://iplt20players.com/sitemaps/players.xml")
    if not sm:
        print("Could not fetch sub-sitemap.")
        return

    locs = re.findall(r"<loc>(https://iplt20players\.com/[^<]+)</loc>", sm)
    print(f"Sub-sitemap player URLs: {len(locs)}")
    # Index by normalized tail slug
    index: dict[str, str] = {}
    for loc in locs:
        tail = loc.rstrip("/").split("/")[-1]
        index[norm(tail.replace("-", " "))] = loc

    players = json.loads(SERVER_PLAYERS.read_text(encoding="utf-8"))
    missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Remaining missing: {len(missing)}")

    candidates: list[tuple[dict, str]] = []
    for p in missing:
        n = norm(p["name"])
        if n in index:
            candidates.append((p, index[n]))
            continue
        # Try matching first + last token
        toks = n.split()
        if len(toks) >= 2:
            for k, url in index.items():
                kt = k.split()
                if len(kt) >= 2 and kt[0] == toks[0] and kt[-1] == toks[-1]:
                    candidates.append((p, url))
                    break
            else:
                # Single-letter initial suffix like "manvanth kumar l" -> "manvanth kumar"
                if len(toks[-1]) == 1 and " ".join(toks[:-1]) in index:
                    candidates.append((p, index[" ".join(toks[:-1])]))

    print(f"Matched sub-sitemap URLs to fetch: {len(candidates)}")

    def grab(item: tuple[dict, str]) -> tuple[str, str | None]:
        p, url = item
        html = fetch_text(url)
        if not html:
            return p["player_id"], None
        hits = PORTRAIT_RE.findall(html)
        if not hits:
            return p["player_id"], None
        toks = [t for t in norm(p["name"]).split() if len(t) >= 3]
        last = toks[-1] if toks else ""
        pref = [u for u in hits if last and last in u.lower()]
        pick = pref[0] if pref else None
        if pick and pick.startswith("/"):
            pick = f"https://iplt20players.com{pick}"
        return p["player_id"], pick

    by_id = {p["player_id"]: p for p in players}
    added = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        for pid, img in ex.map(grab, candidates):
            if img:
                by_id[pid]["image_url"] = img
                added += 1

    still_missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Sub-sitemap pass: +{added} | Still missing: {len(still_missing)}")
    if added > 0:
        SERVER_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
        if OUTPUT_PLAYERS.exists():
            OUTPUT_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
        print("Saved updated players.json")
    print("With real photo:", len(players) - len(still_missing), "/", len(players))


if __name__ == "__main__":
    main()
