import fs from "node:fs/promises";
import path from "node:path";
import { DATA_PATHS } from "../config.js";

/**
 * Clean async persistence repository backed by atomic JSON file writes.
 * Interface mirrors a PostgreSQL repository (see server/schema.sql) so
 * swapping to `pg` requires zero changes in the auction engine.
 */
export class RoomRepository {
  constructor(filePath = DATA_PATHS.roomsFile) {
    this.filePath = filePath;
    this.cache = new Map();
    this.persistTimer = null;
    this.writing = false;
    this.dirty = false;
  }

  async init() {
    try {
      const raw = await fs.readFile(this.filePath, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const room of parsed) {
          if (room && room.roomId) {
            this.cache.set(room.roomId, room);
          }
        }
      }
    } catch (err) {
      if (err.code !== "ENOENT") {
        console.warn("[repository] Could not load persisted rooms:", err.message);
      }
    }
    return this.cache.size;
  }

  getAll() {
    return Array.from(this.cache.values());
  }

  get(roomId) {
    return this.cache.get(roomId) || null;
  }

  set(roomId, room) {
    this.cache.set(roomId, room);
    this.scheduleFlush();
  }

  delete(roomId) {
    this.cache.delete(roomId);
    this.scheduleFlush();
  }

  scheduleFlush() {
    this.dirty = true;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flush().catch((err) => {
        console.error("[repository] Flush failed:", err.message);
      });
    }, 150);
  }

  async flush() {
    if (this.writing || !this.dirty) return;
    this.writing = true;
    this.dirty = false;
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const serializable = Array.from(this.cache.values()).map((room) => ({
        ...room,
        // Strip runtime-only handles before serializing
        runtime: undefined,
      }));
      const tmpPath = `${this.filePath}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(serializable, null, 2), "utf-8");
      await fs.rename(tmpPath, this.filePath);
    } finally {
      this.writing = false;
      if (this.dirty) {
        this.scheduleFlush();
      }
    }
  }
}
