# IPL Auction Studio — Real-Time Multiplayer Web Application

A production-ready, server-authoritative **IPL Auction Web Application** featuring live synchronized bidding, Mega & Mini auction modes, custom/auto retentions, release windows, RTM match prompts, projector & OBS streaming overlays, and an algorithmic Best-XI Scoring Engine with downloadable exports.

## Architecture
- **`client/`** — React 18 + Vite + Tailwind CSS + Framer Motion + Lucide Icons
- **`server/`** — Node.js + Express + Socket.io (server-authoritative bidding & timers, atomic JSON persistence structured for drop-in PostgreSQL migration via `server/schema.sql`)
- **`data_prep/`** — Python (`pandas`, `numpy`) ETL script (`prepare_data.py`) to merge the three IPL datasets into clean JSON files, plus asset generator (`generate_assets.py`)

## Quick Start

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Run in Development (two terminals)
```bash
# Terminal 1 — Server (http://localhost:4000)
npm run dev:server

# Terminal 2 — Client (http://localhost:5173)
npm run dev:client
```

### 3. Production Build & Single-Server Start
```bash
npm run build
npm start
```
The Express server automatically serves the compiled React app from `client/dist` alongside the API and Socket.io engine on `http://localhost:4000`.

### 4. Run Automated Backend Verification
```bash
npm test
```
Tests cover smart IPL bid increment slabs, Mega/Mini room setup rules, RTM auto-locks, race-condition simultaneous bids, purse/overseas/squad lockouts, RTM match & undo refunding, End Auction guardrails, 15-minute re-open safety net, and the deterministic Best-XI scoring engine.

## Routes
- `/` — Lobby (Create Room / Join Room / Quick-Join Active Rooms)
- `/room/:roomId` — Live Bidding Arena, Retention/Release Phase, and Results Dashboard
- `/room/:roomId/projector` — High-contrast, read-only big-screen broadcast mode
- `/room/:roomId/overlay` — Transparent-background OBS Browser Source / YouTube Live lower-third overlay

## Integrating the Full Datasets
The app runs immediately with a realistic **70-player starter dataset** in `server/data/players.json`, **10 franchise SVG emblems** in `client/public/logos/`, and a local portrait fallback in `client/public/players/default-silhouette.png`.

To load the full 2018–2027 dataset:
1. Install Python dependencies: `pip install -r data_prep/requirements.txt`
2. Place `players.csv`, `player_seasons.csv`, `auction_bids.csv`, and `cricket_players_worldwide.csv` inside `data_prep/raw/` (see `data_prep/raw/README.md` for dataset links).
3. Run:
   ```bash
   python data_prep/prepare_data.py --sync-server
   ```
4. Restart the server to serve the full processed dataset.
