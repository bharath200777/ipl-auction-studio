import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, Search, Star, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency } from "../lib/format.js";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function WatchlistDrawer({ open, onClose }) {
  const { meta, room, watchlist, toggleWatchlistPlayer, updateWatchlistNote } = useAuction();
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState("ALL"); // ALL | WATCHED | POOL

  const soldSet = useMemo(() => new Set(room?.soldPlayerIds || []), [room?.soldPlayerIds]);
  const poolSet = useMemo(() => {
    const s = new Set(room?.queueIds || []);
    if (room?.currentLot?.playerId) s.add(room.currentLot.playerId);
    return s;
  }, [room?.queueIds, room?.currentLot?.playerId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (meta.players || []).filter((p) => {
      if (filterMode === "WATCHED" && !watchlist[p.player_id]) return false;
      if (filterMode === "POOL" && !poolSet.has(p.player_id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q) ||
        (p.set || "").toLowerCase().includes(q)
      );
    });
  }, [meta.players, query, filterMode, watchlist, poolSet]);

  const watchedCount = Object.keys(watchlist).length;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-stadium-950/60 backdrop-blur-xs"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-md flex-col border-l border-white/10 bg-stadium-900/95 backdrop-blur-xl shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-brass-400/30 bg-brass-400/10 text-brass-400">
                  <Bookmark className="h-4 w-4" strokeWidth={1.75} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Private Watchlist</h3>
                  <p className="text-xs text-slate-400">Stored only on your device &middot; {watchedCount} starred</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Close watchlist"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 border-b border-white/10 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search player, role, country, or set..."
                  className="input-field pl-10"
                />
              </div>
              <div className="flex gap-2">
                {[
                  ["ALL", "All"],
                  ["WATCHED", `Starred (${watchedCount})`],
                  ["POOL", "In Pool"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setFilterMode(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      filterMode === key
                        ? "bg-brass-400 text-stadium-950"
                        : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center text-sm text-slate-400">
                  No matching players found.
                </div>
              ) : (
                filtered.map((p) => {
                  const entry = watchlist[p.player_id];
                  const isSold = soldSet.has(p.player_id);
                  return (
                    <div
                      key={p.player_id}
                      className={`rounded-2xl border p-3 transition ${
                        entry
                          ? "border-brass-400/35 bg-brass-400/[0.06]"
                          : "border-white/[0.07] bg-white/[0.025]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <PlayerPhoto
                          src={p.image_url}
                          alt={p.name}
                          className="h-12 w-12 shrink-0 rounded-xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-display text-sm font-bold text-white">{p.name}</p>
                            {isSold && (
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                SOLD
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {p.role} &middot; {p.country} &middot; OVR {p.overall_rating} &middot; Base{" "}
                            <span className="font-mono text-slate-200">{formatCurrency(p.base_price_lakh)}</span>
                          </p>
                        </div>
                        <button
                          onClick={() => toggleWatchlistPlayer(p.player_id, p.base_price_lakh * 2, "")}
                          className={`rounded-xl p-2 transition ${
                            entry
                              ? "bg-brass-400/20 text-brass-400"
                              : "bg-white/[0.05] text-slate-400 hover:text-brass-300"
                          }`}
                          aria-label={entry ? "Remove from watchlist" : "Add to watchlist"}
                        >
                          <Star className="h-4 w-4" fill={entry ? "currentColor" : "none"} />
                        </button>
                      </div>

                      {entry && (
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Max Bid (Lakhs)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={25}
                              value={entry.maxBidLakhs || ""}
                              onChange={(e) =>
                                updateWatchlistNote(p.player_id, {
                                  maxBidLakhs: Number(e.target.value) || 0,
                                })
                              }
                              placeholder="e.g. 1200"
                              className="w-full rounded-lg border border-white/10 bg-stadium-950/80 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-brass-400/60"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Private Note
                            </label>
                            <input
                              type="text"
                              value={entry.note || ""}
                              onChange={(e) => updateWatchlistNote(p.player_id, { note: e.target.value })}
                              placeholder="Target opener..."
                              className="w-full rounded-lg border border-white/10 bg-stadium-950/80 px-2.5 py-1.5 text-xs text-white outline-none focus:border-brass-400/60"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
