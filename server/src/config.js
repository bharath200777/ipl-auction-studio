import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");

function readJson(filename) {
  const filePath = path.join(DATA_DIR, filename);
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

export const RULES = readJson("auction_rules.json");
export const TEAMS = readJson("teams.json");
export const PLAYERS = readJson("players.json");

export const TEAM_BY_ID = new Map(TEAMS.map((t) => [t.team_id, t]));
export const PLAYER_BY_ID = new Map(PLAYERS.map((p) => [p.player_id, p]));

export const DATA_PATHS = {
  dataDir: DATA_DIR,
  roomsFile: path.join(DATA_DIR, "rooms.json"),
};
