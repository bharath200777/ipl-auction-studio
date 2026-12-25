"""Fetch missing player photos from iplt20players.com portrait pages.

Updates server/data/players.json and data_prep/output/players.json ONLY for
players whose image_url is currently missing or default-silhouette.png.
"""

from __future__ import annotations

import json
import re
import urllib.parse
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


def slugify(name: str) -> str:
    s = name.lower().strip()
    s = re.sub(r"[^a-z0-9\s-]", "", s)
    s = re.sub(r"\s+", "-", s)
    s = re.sub(r"-+", "-", s)
    return s


def fetch_text(url: str, timeout: int = 10) -> str | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="ignore")
    except Exception:
        return None


def find_portrait_for_player(player: dict) -> tuple[str, str | None]:
    name = player["name"]
    slug = slugify(name)
    # Try common route patterns on iplt20players.com
    for path in (f"/players/{slug}/", f"/players/{slug}", f"/player/{slug}/", f"/player/{slug}"):
        html = fetch_text(f"https://iplt20players.com{path}")
        if not html:
            continue
        # Prefer og:image or portrait matching the player slug
        m_all = PORTRAIT_RE.findall(html)
        if not m_all:
            continue
        # Prioritize portraits whose filename starts with the player slug
        preferred = [u for u in m_all if f"/portraits/{slug}" in u.lower()]
        if not preferred:
            last = slug.split("-")[-1]
            preferred = [u for u in m_all if len(last) >= 3 and last in u.lower()]
        pick = preferred[0] if preferred else None
        if pick:
            if pick.startswith("/"):
                pick = f"https://iplt20players.com{pick}"
            return player["player_id"], pick
    return player["player_id"], None


def main() -> None:
    # Quick probe of sitemap first
    sm = fetch_text("https://iplt20players.com/sitemap.xml")
    if sm:
        sample = re.findall(r"<loc>(https://iplt20players\.com/[^<]+)</loc>", sm)
        player_urls = [u for u in sample if "player" in u.lower()][:5]
        print(f"Sitemap entries: {len(sample)} | Sample player URLs: {player_urls}")
    else:
        print("No sitemap.xml, falling back to slug routes.")

    players = json.loads(SERVER_PLAYERS.read_text(encoding="utf-8"))
    missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Missing players to check: {len(missing)}")

    # Build exact URL index from sitemap if available
    slug_to_url: dict[str, str] = {}
    if sm:
        for loc in re.findall(r"<loc>(https://iplt20players\.com/[^<]+)</loc>", sm):
            tail = loc.rstrip("/").split("/")[-1].lower()
            if tail and "/player" in loc.lower():
                slug_to_url[tail] = loc

    def lookup(p: dict) -> tuple[str, str | None]:
        slug = slugify(p["name"])
        if slug in slug_to_url:
            html = fetch_text(slug_to_url[slug])
            if html:
                m_all = PORTRAIT_RE.findall(html)
                preferred = [u for u in m_all if f"/portraits/{slug}" in u.lower()]
                if not preferred:
                    last = slug.split("-")[-1]
                    preferred = [u for u in m_all if len(last) >= 3 and last in u.lower()]
                if preferred:
                    pick = preferred[0]
                    if pick.startswith("/"):
                        pick = f"https://iplt20players.com{pick}"
                    return p["player_id"], pick
        return find_portrait_for_player(p)

    by_id = {p["player_id"]: p for p in players}
    found_count = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(lookup, p) for p in missing]
        for fut in as_completed(futs):
            pid, url = fut.result()
            if url:
                by_id[pid]["image_url"] = url
                found_count += 1

    still_missing = [p for p in players if is_missing(p.get("image_url"))]
    print(f"Matched from iplt20players.com: +{found_count} | Still missing: {len(still_missing)}")

    if found_count > 0:
        SERVER_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
        if OUTPUT_PLAYERS.exists():
            OUTPUT_PLAYERS.write_text(json.dumps(players, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"Saved updated JSON to {SERVER_PLAYERS}")
    if still_missing:
        print("Sample still missing:", [p["name"] for p in still_missing[:25]])


if __name__ == "__main__":
    main()
