-- PostgreSQL schema mirror for server/src/store/repository.js
-- Allows seamless drop-in migration from JSON-file persistence to PostgreSQL.

CREATE TABLE IF NOT EXISTS auction_rooms (
  room_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('MEGA', 'MINI')),
  retentions_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  retention_type TEXT CHECK (retention_type IN ('AUTO', 'CUSTOM', 'NONE')),
  rtm_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (status IN ('LOBBY', 'RETENTION', 'RELEASE', 'LIVE', 'COMPLETED')),
  admin_token_hash TEXT NOT NULL,
  config_json JSONB NOT NULL,
  state_json JSONB NOT NULL,
  ended_at TIMESTAMPTZ,
  reopen_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_teams (
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  team_id TEXT NOT NULL,
  owner_name TEXT,
  owner_socket_id TEXT,
  purse_remaining_lakhs INTEGER NOT NULL,
  rtm_cards_remaining INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, team_id)
);

CREATE TABLE IF NOT EXISTS room_squad_entries (
  id BIGSERIAL PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  team_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  acquisition_type TEXT NOT NULL CHECK (acquisition_type IN ('RETAINED', 'CARRIED', 'AUCTION', 'RTM', 'AUTO_FILL', 'MANUAL')),
  price_lakhs INTEGER NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_id, player_id)
);

CREATE TABLE IF NOT EXISTS auction_bid_events (
  id BIGSERIAL PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES auction_rooms(room_id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  team_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('BID', 'SOLD', 'UNSOLD', 'RTM_MATCH', 'RTM_PASS', 'RELEASE', 'RETAIN', 'MANUAL', 'UNDO')),
  amount_lakhs INTEGER NOT NULL DEFAULT 0,
  round_type TEXT NOT NULL DEFAULT 'REGULAR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bid_events_room_player ON auction_bid_events(room_id, player_id);
CREATE INDEX IF NOT EXISTS idx_squad_entries_room_team ON room_squad_entries(room_id, team_id);
