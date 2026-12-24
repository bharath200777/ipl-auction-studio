import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Globe, Shield, Users } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, hexToRgba } from "../lib/format.js";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function SquadPanel({ teams, currentBidderTeamId, myTeamId, onClaimTeam, showClaimButtons = false }) {
  const { playerById, room } = useAuction();
  const [expandedTeamId, setExpandedTeamId] = useState(myTeamId || null);
  const limits = room?.rules?.squad_limits || { min_players: 18, max_players: 25, max_overseas: 8 };

  return (
    <div className="space-y-2">
      {teams.map((team) => {
        const isLeading = currentBidderTeamId === team.teamId;
        const isMine = myTeamId === team.teamId;
        const isExpanded = expandedTeamId === team.teamId;
        const pursePct = Math.max(0, Math.min(100, (team.purseRemainingLakhs / Math.max(1, team.purseInitialLakhs)) * 100));

        return (
          <div
            key={team.teamId}
            className="overflow-hidden rounded-2xl border transition-all duration-200"
            style={{
              background: isLeading
                ? `linear-gradient(135deg, ${hexToRgba(team.primaryColor, 0.2)} 0%, rgba(12,16,25,0.92) 72%)`
                : "rgba(15, 20, 32, 0.72)",
              borderColor: isLeading
                ? hexToRgba(team.primaryColor, 0.65)
                : isMine
                  ? "rgba(255, 255, 255, 0.45)"
                  : "rgba(255, 255, 255, 0.08)",
            }}
          >
            <button
              type="button"
              onClick={() => setExpandedTeamId(isExpanded ? null : team.teamId)}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
            >
              <img
                src={team.logoUrl}
                alt={team.shortCode}
                className="h-9 w-9 shrink-0 rounded-full object-contain"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-sm font-bold text-white">{team.shortCode}</span>
                  {isMine && (
                    <span className="rounded bg-brass-400/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-brass-300">
                      You
                    </span>
                  )}
                  {isLeading && (
                    <span
                      className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white"
                      style={{ backgroundColor: team.primaryColor }}
                    >
                      Leading
                    </span>
                  )}
                  {room?.rtmEnabled && team.rtmCardsRemaining > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">
                      <Shield className="h-2.5 w-2.5" />
                      {team.rtmCardsRemaining}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="h-3 w-3" />
                    {team.squadCount}/{limits.max_players}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Globe className="h-3 w-3" />
                    {team.overseasCount}/{limits.max_overseas}
                  </span>
                  {team.ownerName && <span className="truncate text-slate-500">{team.ownerName}</span>}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold tabular-nums text-white">
                  {formatCurrency(team.purseRemainingLakhs, true)}
                </div>
                <div className="mt-1 h-1 w-16 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pursePct}%`, backgroundColor: team.primaryColor }}
                  />
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isExpanded ? "rotate-180" : ""}`}
              />
            </button>

            <AnimatePresence initial={false}>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden border-t border-white/[0.07]"
                >
                  <div className="p-3">
                    {showClaimButtons && !team.claimed && onClaimTeam && (
                      <button
                        type="button"
                        onClick={() => onClaimTeam(team.teamId)}
                        className="mb-2.5 w-full rounded-xl border border-brass-400/40 bg-brass-400/15 py-1.5 text-xs font-semibold text-brass-300 transition hover:bg-brass-400/25"
                      >
                        Claim {team.shortCode} Franchise
                      </button>
                    )}

                    <div className="mb-2 grid grid-cols-4 gap-1.5 text-center text-[10px] font-semibold">
                      {["BAT", "BOWL", "AR", "WK"].map((r) => (
                        <div key={r} className="rounded-lg bg-white/[0.04] py-1 text-slate-300 tabular-nums">
                          {r}: <span className="font-mono text-white">{team.roleCounts?.[r] || 0}</span>
                        </div>
                      ))}
                    </div>

                    {team.squad.length === 0 ? (
                      <p className="py-3 text-center text-xs text-slate-500">No players acquired yet.</p>
                    ) : (
                      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                        {team.squad.map((entry) => {
                          const p = playerById.get(entry.playerId);
                          if (!p) return null;
                          return (
                            <div
                              key={entry.playerId}
                              className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5"
                            >
                              <PlayerPhoto src={p.image_url} alt={p.name} className="h-7 w-7 shrink-0 rounded-md" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-slate-100">
                                  {p.name}
                                  {p.is_overseas ? " (OS)" : ""}
                                </p>
                                <p className="text-[10px] text-slate-400">
                                  {p.role} &middot; {entry.acquisitionType}
                                </p>
                              </div>
                              <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-200">
                                {formatCurrency(entry.priceLakhs, true)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
