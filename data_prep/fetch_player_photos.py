"""
Fetches real cricket player portrait URLs from the Wikipedia REST API
and updates server/data/players.json (plus data_prep/output/players.json).

Uses only Python stdlib so it runs with zero extra packages.
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER_PLAYERS = ROOT / "server" / "data" / "players.json"
OUTPUT_PLAYERS = ROOT / "data_prep" / "output" / "players.json"
HEADERS = {"User-Agent": "IPLAuctionStudio/1.0 (https://localhost:4000)"}

# Disambiguation overrides for common cricketer names
WIKI_TITLE_OVERRIDES = {
    "Rashid Khan": "Rashid Khan (cricketer)",
    "Mohammed Shami": "Mohammed Shami",
    "T Natarajan": "T. Natarajan",
    "MS Dhoni": "MS Dhoni",
    "KL Rahul": "KL Rahul",
    "David Miller": "David Miller (cricketer)",
    "Noor Ahmad": "Noor Ahmad",
    "Varun Chakaravarthy": "Varun Chakravarthy",
    "Sai Sudharsan": "Sai Sudharsan",
    "Shashank Singh": "Shashank Singh (cricketer)",
    "Harshal Patel": "Harshal Patel",
    "Prabhsimran Singh": "Prabhsimran Singh",
    "Abhishek Porel": "Abhishek Porel",
    "Ashutosh Sharma": "Ashutosh Sharma (cricketer)",
    "Vaibhav Arora": "Vaibhav Arora",
    "Rasikh Salam": "Rasikh Salam",
    "Suyash Sharma": "Suyash Sharma",
    "Nehal Wadhera": "Nehal Wadhera",
    "Nitish Kumar Reddy": "Nitish Kumar Reddy",
    "Mayank Yadav": "Mayank Yadav",
    "Yash Dayal": "Yash Dayal",
}


def fetch_json(url: str) -> dict | None:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    return None


def get_summary_thumb(title: str) -> str | None:
    encoded = urllib.parse.quote(title.replace(" ", "_"), safe="(),")
    data = fetch_json(f"https://en.wikipedia.org/api/rest_v1/page/summary/{encoded}")
    if not data:
        return None
    # Skip disambiguation pages
    if data.get("type") == "disambiguation":
        return None
    thumb = data.get("thumbnail", {}).get("source")
    if thumb and ("?" in thumb):
        # Strip tracking query params for clean URLs
        thumb = thumb.split("?")[0]
    return thumb


def search_cricketer_title(name: str) -> str | None:
    query = urllib.parse.quote(f"{name} cricketer")
    url = (
        "https://en.wikipedia.org/w/api.php"
        f"?action=query&list=search&srsearch={query}&srlimit=3&format=json"
    )
    data = fetch_json(url)
    if not data:
        return None
    results = data.get("query", {}).get("search", [])
    for item in results:
        title = item.get("title", "")
        snippet = item.get("snippet", "").lower()
        if "cricket" in snippet or "ipl" in snippet or "indian premier" in snippet:
            return title
    return results[0]["title"] if results else None


def resolve_player_photo(name: str) -> str | None:
    candidates = []
    if name in WIKI_TITLE_OVERRIDES:
        candidates.append(WIKI_TITLE_OVERRIDES[name])
    candidates.extend([f"{name} (cricketer)", name])

    seen = set()
    for title in candidates:
        if title in seen:
            continue
        seen.add(title)
        thumb = get_summary_thumb(title)
        if thumb:
            return thumb

    searched = search_cricketer_title(name)
    if searched and searched not in seen:
        thumb = get_summary_thumb(searched)
        if thumb:
            return thumb

    return None


def main() -> None:
    players = json.loads(SERVER_PLAYERS.read_text(encoding="utf-8"))
    found = 0
    missing = []

    for idx, player in enumerate(players, start=1):
        name = player["name"]
        url = resolve_player_photo(name)
        if url:
            player["image_url"] = url
            found += 1
            print(f"[{idx:02d}/{len(players)}] OK   {name}")
        else:
            missing.append(name)
            print(f"[{idx:02d}/{len(players)}] MISS {name}")
        time.sleep(0.05)

    formatted = json.dumps(players, indent=2)
    SERVER_PLAYERS.write_text(formatted, encoding="utf-8")
    if OUTPUT_PLAYERS.parent.exists():
        OUTPUT_PLAYERS.write_text(formatted, encoding="utf-8")

    print(f"\nUpdated {found}/{len(players)} player portraits.")
    if missing:
        print("Missing:", ", ".join(missing))


if __name__ == "__main__":
    main()
