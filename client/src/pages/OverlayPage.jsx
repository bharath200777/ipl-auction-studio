import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PlayerPhoto } from "../components/PlayerPhoto.jsx";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, hexToRgba } from "../lib/format.js";

/**
 * Transparent-background lower-third overlay built for OBS Browser Source / YouTube Live.
 * Route: /room/:id/overlay
 */
export function OverlayPage({ roomId }) {
  const { room, joinRoom } = useAuction();

  useEffect(() => {
    document.body.classList.add("obs-transparent");
    joinRoom(roomId);
    return () => document.body.classList.remove("obs-transparent");
  }, [roomId, joinRoom]);

  const lot = room?.currentLot;
  const player = lot?.player;
  const leadingTeam = room?.teams?.find((t) => t.teamId === lot?.currentBidderTeamId) || null;
  const accent = leadingTeam?.primaryColor || "#f5f5f5";

  return (
    <div className="flex min-h-[100dvh] w-full items-end justify-center bg-transparent p-6">
      <AnimatePresence mode="wait">
        {player && (
          <motion.div
            key={player.player_id}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 24 }}
            className="flex w-full max-w-4xl items-center gap-4 overflow-hidden rounded-2xl border bg-stadium-950/92 pr-5 shadow-2xl backdrop-blur-md"
            style={{
              borderColor: hexToRgba(accent, 0.75),
              boxShadow: `0 18px 50px -12px ${hexToRgba(accent, 0.5)}`,
            }}
          >
            {/* Dynamic color spine */}
            <div className="h-24 w-2 shrink-0" style={{ backgroundColor: accent }} />

            <PlayerPhoto src={player.image_url} alt={player.name} priority className="h-20 w-16 shrink-0 rounded-xl" />

            <div className="min-w-0 flex-1 py-3">
              <div className="flex items-center gap-2">
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-brass-300">
                  {player.role}
                </span>
                <span className="text-[11px] font-semibold text-slate-300">
                  {player.country} &middot; OVR {player.overall_rating}
                </span>
              </div>
              <p className="mt-0.5 truncate font-display text-2xl font-extrabold text-white">{player.name}</p>
            </div>

            <div className="flex items-center gap-5 border-l border-white/10 pl-5">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  {leadingTeam ? leadingTeam.shortCode : "BASE"}
                </p>
                <p className="font-mono text-3xl font-extrabold text-white tabular-nums">
                  {formatCurrency(lot.currentBidLakhs)}
                </p>
              </div>
              {leadingTeam && (
                <img src={leadingTeam.logoUrl} alt={leadingTeam.shortCode} className="h-12 w-12 rounded-full" />
              )}
              <div
                className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border font-mono"
                style={{
                  borderColor: lot.phase === "GOING_TWICE" ? "#ef4444" : "rgba(255,255,255,0.16)",
                  backgroundColor: lot.phase === "GOING_TWICE" ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.06)",
                }}
              >
                <span className="text-xl font-extrabold leading-none text-white tabular-nums">
                  {lot.timerSeconds}
                </span>
                <span className="mt-0.5 text-[8px] font-bold uppercase tracking-widest text-slate-300">SEC</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
