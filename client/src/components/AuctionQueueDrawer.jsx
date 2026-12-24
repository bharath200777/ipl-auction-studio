import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Globe, ListOrdered, Search, Star, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency } from "../lib/format.js";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function AuctionQueueDrawer({ open, onClose }) {
  const { room, playerById, watchlist, toggleWatchlistPlayer } = useAuction();
  const [tab, setTab] = useState("QUEUE"); // QUEUE | UNSOLD | SOLD
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL"); // ALL | BAT | BOWL | AR | WK | OS

  // Map playerId -> { team, priceLakhs, acquisitionType } for Sold tab
  const soldLookup = useMemo(() => {
    const map = new Map();
    for (const t of room?.teams || []) {
      for (const s of t.squad || []) {
        map.set(s.playerId, {
          team: t,
          priceLakhs: s.priceLakhs,
          acquisitionType: s.acquisitionType,
        });
      }
    }
    return map;
  }, [room?.teams]);

  const activeIds = useMemo(() => {
    if (!room) return [];
    if (tab === "UNSOLD") return room.unsoldPlayerIds || [];
    if (tab === "SOLD") return room.soldPlayerIds || [];
    return room.queueIds || [];
  }, [room, tab]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeIds
      .map((id, idx) => ({ player: playerById.get(id), queuePos: idx + 1 }))
      .filter(({ player }) => {
        if (!player) return false;
        if (roleFilter === "OS" && !player.is_overseas) return false;
        if (roleFilter !== "ALL" && roleFilter !== "OS" && player.role !== roleFilter) return false;
        if (!q) return true;
        return (
          player.name.toLowerCase().includes(q) ||
          player.country.toLowerCase().includes(q) ||
          (player.set || "").toLowerCase().includes(q) ||
          (player.previous_team_id || "").toLowerCase().includes(q)
        );
      });
  }, [activeIds, playerById, query, roleFilter]);

  const visibleItems = filteredItems.slice(0, 180);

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
            className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-lg flex-col border-l border-white/10 bg-stadium-900/95 backdrop-blur-xl shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
                  <ListOrdered className="h-4 w-4" strokeWidth={1.9} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Auction Queue &amp; Pool</h3>
                  <p className="text-xs text-slate-400">
                    Visible to everyone in room {room?.roomId}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Close auction queue"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-3 gap-1.5 border-b border-white/10 p-3">
              {[
                ["QUEUE", `Upcoming (${room?.queueIds?.length || 0})`],
                ["UNSOLD", `Unsold (${room?.unsoldPlayerIds?.length || 0})`],
                ["SOLD", `Sold (${room?.soldPlayerIds?.length || 0})`],
              ].map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-xl py-2 text-xs font-bold transition ${
                    tab === key
                      ? "bg-brass-400 text-stadium-950"
                      : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Search & Role Filters */}
            <div className="space-y-2.5 border-b border-white/10 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search player, set, country, or previous team..."
                  className="input-field pl-10"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["ALL", "BAT", "BOWL", "AR", "WK", "OS"].map((key) => (
                  <button
                    key={key}
                    onClick={() => setRoleFilter(key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      roleFilter === key
                        ? "bg-sky-400/20 text-sky-200 ring-1 ring-sky-400/40"
                        : "bg-white/[0.05] text-slate-400 hover:text-white"
                    }`}
                  >
                    {key === "OS" ? "Overseas" : key}
                  </button>
                ))}
              </div>
            </div>

            {/* Player List */}
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {visibleItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center text-sm text-slate-400">
                  No players match this filter.
                </div>
              ) : (
                <>
                  {visibleItems.map(({ player, queuePos }) => {
                    const sold = soldLookup.get(player.player_id);
                    const isStarred = Boolean(watchlist[player.player_id]);
                    return (
                      <div
                        key={player.player_id}
                        className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 transition hover:border-white/15"
                      >
                        <span className="w-7 shrink-0 text-center font-mono text-[11px] font-bold text-slate-500 tabular-nums">
                          {tab === "QUEUE" ? `#${queuePos}` : ""}
                        </span>
                        <PlayerPhoto
                          src={player.image_url}
                          alt={player.name}
                          className="h-11 w-11 shrink-0 rounded-xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate font-display text-sm font-bold text-white">{player.name}</p>
                            {player.is_overseas && (
                              <Globe className="h-3 w-3 shrink-0 text-amber-400" title="Overseas" />
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">
                            {player.role} &middot; {player.set} &middot; OVR{" "}
                            <span className="font-mono font-semibold text-slate-200">{player.overall_rating}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          {tab === "SOLD" && sold ? (
                            <>
                              <p className="font-display text-xs font-bold text-white">{sold.team.shortCode}</p>
                              <p className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                                {formatCurrency(sold.priceLakhs, true)}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="text-[10px] uppercase tracking-wider text-slate-500">Base</p>
                              <p className="font-mono text-xs font-bold text-brass-300 tabular-nums">
                                {formatCurrency(player.base_price_lakh, true)}
                              </p>
                            </>
                          )}
                        </div>
                        <button
                          onClick={() => toggleWatchlistPlayer(player.player_id, player.base_price_lakh * 2, "")}
                          className={`rounded-lg p-1.5 transition ${
                            isStarred
                              ? "bg-brass-400/20 text-brass-400"
                              : "bg-white/[0.04] text-slate-500 hover:text-brass-300"
                          }`}
                          aria-label={isStarred ? "Remove from watchlist" : "Add to watchlist"}
                        >
                          <Star className="h-3.5 w-3.5" fill={isStarred ? "currentColor" : "none"} />
                        </button>
                      </div>
                    );
                  })}
                  {filteredItems.length > visibleItems.length && (
                    <p className="py-2 text-center text-xs text-slate-500">
                      Showing first {visibleItems.length} of {filteredItems.length} players. Use search or filters to narrow down.
                    </p>
                  )}
                </>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
