"""Generates crisp vector SVG franchise logos and the default player silhouette PNG."""

import json
import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOGOS_DIR = ROOT / "client" / "public" / "logos"
PLAYERS_DIR = ROOT / "client" / "public" / "players"
TEAMS_PATH = ROOT / "server" / "data" / "teams.json"


def generate_logos() -> int:
    LOGOS_DIR.mkdir(parents=True, exist_ok=True)
    teams = json.loads(TEAMS_PATH.read_text(encoding="utf-8"))
    for t in teams:
        code = t["short_code"]
        p = t["primary_color"]
        s = t["secondary_color"]
        fs = 26 if len(code) <= 2 else (21 if len(code) == 3 else 17)
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">
  <defs>
    <linearGradient id="g_{code}" x1="10" y1="6" x2="86" y2="90" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{p}"/>
      <stop offset="100%" stop-color="{s}"/>
    </linearGradient>
    <linearGradient id="shine_{code}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.28"/>
      <stop offset="55%" stop-color="#ffffff" stop-opacity="0.0"/>
    </linearGradient>
  </defs>
  <path d="M48 5 L84 18 V49 C84 71 67 84 48 91 C29 84 12 71 12 49 V18 Z" fill="#0b0f17" stroke="url(#g_{code})" stroke-width="4"/>
  <path d="M48 12 L77 23 V48 C77 66 63 77 48 83 C33 77 19 66 19 48 V23 Z" fill="url(#g_{code})" fill-opacity="0.22"/>
  <path d="M48 12 L77 23 V48 C77 66 63 77 48 83 C33 77 19 66 19 48 V23 Z" fill="url(#shine_{code})"/>
  <path d="M24 27 H72" stroke="{p}" stroke-opacity="0.55" stroke-width="1.5" stroke-linecap="round"/>
  <text x="48" y="54" text-anchor="middle" font-family="Outfit, system-ui, -apple-system, sans-serif" font-size="{fs}" font-weight="800" letter-spacing="1" fill="#f8fafc">{code}</text>
  <path d="M36 66 H60" stroke="{p}" stroke-width="2.5" stroke-linecap="round"/>
</svg>
"""
        (LOGOS_DIR / f"{code}.svg").write_text(svg, encoding="utf-8")
    return len(teams)


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    return (
        struct.pack("!I", len(data))
        + chunk_type
        + data
        + struct.pack("!I", zlib.crc32(chunk_type + data) & 0xFFFFFFFF)
    )


def generate_silhouette() -> int:
    PLAYERS_DIR.mkdir(parents=True, exist_ok=True)
    w, h = 320, 380
    cx = w / 2.0
    rows = []

    for y in range(h):
        row = bytearray()
        ny = y / float(h)
        for x in range(w):
            dx = x - cx
            nx = dx / (w / 2.0)

            rad = math.sqrt((nx * 0.85) ** 2 + ((ny - 0.34) * 1.1) ** 2)
            glow = max(0.0, 1.0 - rad * 1.18)
            br = int(12 + 22 * glow)
            bg = int(17 + 28 * glow)
            bb = int(28 + 42 * glow)

            # Soft head + neck + shoulders cricket jersey silhouette
            head = (dx / 52.0) ** 2 + ((y - 116.0) / 62.0) ** 2 <= 1.0
            neck = abs(dx) <= 22.0 and 166.0 <= y <= 212.0
            sh_y = y - 204.0
            shoulders = False
            if sh_y >= 0:
                half_w = 24.0 + 114.0 * min(1.0, (sh_y / 72.0) ** 0.56)
                shoulders = abs(dx) <= half_w

            # Collar V cutout hint
            collar = 206.0 <= y <= 246.0 and abs(dx) <= max(0.0, 22.0 - (y - 206.0) * 0.55)

            if (head or neck or shoulders) and not collar:
                rim = max(0.0, 1.0 - abs(dx) / 138.0)
                shade = 0.72 + 0.28 * (1.0 - ny)
                r = min(255, int(30 * shade + 24 * rim))
                g = min(255, int(39 * shade + 30 * rim))
                b = min(255, int(56 * shade + 44 * rim))
                # Subtle edge highlight on jersey top
                if shoulders and not neck and not head and 0 <= sh_y < 3.5:
                    r = min(255, r + 28)
                    g = min(255, g + 34)
                    b = min(255, b + 46)
                row.extend((r, g, b, 255))
            else:
                row.extend((br, bg, bb, 255))
        rows.append(b"\x00" + bytes(row))

    raw = b"".join(rows)
    ihdr = struct.pack("!IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(raw, 9))
        + _png_chunk(b"IEND", b"")
    )
    out = PLAYERS_DIR / "default-silhouette.png"
    out.write_bytes(png)
    return len(png)


if __name__ == "__main__":
    count = generate_logos()
    size = generate_silhouette()
    print(f"Generated {count} SVG logos and default-silhouette.png ({size} bytes)")
