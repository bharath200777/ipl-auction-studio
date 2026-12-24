# Raw Datasets Directory

Place the downloaded CSV files here, then run `python data_prep/prepare_data.py` from the project root.

## 1. IPL Auction Dataset (2018–2027)
- Kaggle: https://www.kaggle.com/datasets/qrjcz56mnjrxb/ipl-auction-dataset
- Direct mirror: https://iplt20players.com/data
- Expected files:
  - `players.csv`
  - `player_seasons.csv`
  - `auction_bids.csv`

## 2. Cricket Players Worldwide Dataset
- Kaggle: https://www.kaggle.com/datasets/dhavalrupapara/cricket-players-worldwide-dataset/data
- Expected file (any matching name works, default below):
  - `cricket_players_worldwide.csv` (or `players_worldwide.csv`)

## 3. Franchise Logos
- Sources:
  - https://github.com/sachin-dul/openIPL
  - https://github.com/PrashobhPaul/IPLBuzz (`logos/` folder)
- Place PNG or SVG franchise logos in `client/public/logos/` matching `CSK.svg`/`.png`, `MI`, `RCB`, `KKR`, `SRH`, `RR`, `DC`, `PBKS`, `LSG`, `GT`.

If any raw CSV is missing, `prepare_data.py` gracefully falls back to the built-in realistic 50+ player starter dataset so the app works immediately out of the box.
