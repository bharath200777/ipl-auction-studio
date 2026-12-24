import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Globe, Radio, Shield } from "lucide-react";
import { HammerOverlay } from "../components/HammerOverlay.jsx";
import LatticeLoader from "../components/LatticeLoader.jsx";
import { PlayerPhoto } from "../components/PlayerPhoto.jsx";
import { TeamBadge } from "../components/TeamBadge.jsx";
import { TimerRing } from "../components/TimerRing.jsx";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, hexToRgba, roleLabel } from "../lib/format.js";

/**
 * High-contrast, read-only big-screen broadcast layout for halls and TVs.
 * Route: /room/:id/projector
 */
export function ProjectorPage({ roomId }) {
  const { room, joinRoom, connected } = useAuction();

  useEffect(() => {
    joinRoom(roomId);
  }, [roomId, joinRoom]);

  if (!room) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center stadium-bg p-6 text-slate-300">
        <div className="glass-panel rounded-3xl px-8 py-7">
          <LatticeLoader
            status="working"
            label={`Connecting projector (${roomId})`}
            pattern="sweep"
            grid={4}
            color="#f5f5f5"
            cellSize={7}
            gap={3}
            fontSize={16}
            glow
            showTimer
          />
        </div>
      </div>
    );
  }

  const lot = room.currentLot;
  const player = lot?.player;
  const leadingTeam = room.teams.find((t) => t.teamId === lot?.currentBidderTeamId) || null;
  const accent = leadingTeam?.primaryColor || "#f5f5f5";

  return (
    <div
      className="relative flex min-h-[100dvh] flex-col justify-between overflow-hidden stadium-bg p-6 lg:p-10"
      style={{
        background: leadingTeam
          ? `radial-gradient(60% 60% at 32% 45%, ${hexToRgba(accent, 0.28)} 0%, #07090f 75%)`
          : undefined,
      }}
    >
      {/* Top Broadcast Ticker */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-[0.2em] text-brass-300">
            <Radio className="h-3.5 w-3.5 text-emerald-400" />
            {connected ? "ON AIR" : "RECONNECTING"} &middot; {room.roomId}
          </span>
          <h1 className="font-display text-xl font-bold text-white lg:text-2xl">{room.name}</h1>
        </div>
        <div className="font-mono text-sm font-semibold text-slate-300 tabular-nums">
          SOLD {room.soldPlayerIds.length} &nbsp;|&nbsp; UNSOLD {room.unsoldPlayerIds.length} &nbsp;|&nbsp; POOL {room.queueCount}
        </div>
      </div>

      {/* Center Stage */}
      <div className="my-auto py-6">
        {!player ? (
          <div className="text-center">
            <p className="font-display text-xs font-bold uppercase tracking-[0.28em] text-brass-400">
              {room.status}
            </p>
            <h2 className="mt-3 font-display text-5xl font-extrabold text-white lg:text-7xl">
              {room.status === "COMPLETED" ? "Auction Complete" : "Standing By for Next Lot"}
            </h2>
            {room.status === "COMPLETED" && room.results?.rankings?.[0] && (
              <p className="mt-4 font-display text-2xl text-brass-300">
                Top Franchise: {room.results.rankings[0].name} ({room.results.rankings[0].finalScore.toFixed(2)} pts)
              </p>
            )}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={player.player_id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -18 }}
              className="mx-auto grid max-w-[1400px] grid-cols-1 items-center gap-8 lg:grid-cols-[360px_1fr_auto]"
            >
              <PlayerPhoto
                src={player.image_url}
                alt={player.name}
                accentColor={accent}
                className="aspect-[4/5] w-full max-w-[360px] rounded-[2rem] mx-auto"
              />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-lg bg-white/15 px-3 py-1 font-display text-sm font-bold uppercase tracking-wider text-white">
                    {player.set}
                  </span>
                  <span className="rounded-lg bg-brass-400/20 px-3 py-1 font-display text-sm font-bold text-brass-300">
                    {roleLabel(player.role)}
                  </span>
                  {player.is_overseas && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-stadium-950">
                      <Globe className="h-3.5 w-3.5" /> {player.country}
                    </span>
                  )}
                  {room.rtmEnabled && player.previous_team_id && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 text-xs font-bold text-sky-300">
                      <Shield className="h-3.5 w-3.5" /> RTM Eligible: {player.previous_team_id}
                    </span>
                  )}
                </div>

                <h2 className="font-display text-5xl font-extrabold leading-none tracking-tight text-white lg:text-7xl">
                  {player.name}
                </h2>

                <div className="flex flex-wrap items-center gap-6 pt-2 text-slate-300">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Overall</p>
                    <p className="font-mono text-3xl font-extrabold text-white tabular-nums">{player.overall_rating}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Matches</p>
                    <p className="font-mono text-3xl font-bold text-slate-200 tabular-nums">{player.stats?.matches ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Runs</p>
                    <p className="font-mono text-3xl font-bold text-slate-200 tabular-nums">{player.stats?.runs ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Wickets</p>
                    <p className="font-mono text-3xl font-bold text-slate-200 tabular-nums">{player.stats?.wickets ?? 0}</p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-end gap-8 rounded-3xl border border-white/15 bg-stadium-950/75 p-6 backdrop-blur-md">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">
                      {leadingTeam ? "Current Bid" : "Base Price"}
                    </p>
                    <p className="font-mono text-6xl font-extrabold text-white tabular-nums lg:text-7xl">
                      {formatCurrency(lot.currentBidLakhs)}
                    </p>
                  </div>
                  <div className="pb-1">
                    {leadingTeam ? (
                      <TeamBadge team={leadingTeam} size="lg" showName />
                    ) : (
                      <span className="text-sm font-semibold uppercase tracking-widest text-slate-400">
                        Opening Call
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center gap-3">
                <TimerRing
                  seconds={lot.timerSeconds}
                  maxSeconds={lot.bidCount > 0 ? room.timerConfig?.resetSeconds || 10 : room.timerConfig?.initialSeconds || 15}
                  phase={lot.phase}
                  paused={room.paused}
                  size={156}
                />
                <span className="font-display text-sm font-extrabold uppercase tracking-[0.22em] text-brass-300">
                  {lot.phase.replace("_", " ")}
                </span>
              </div>
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      {/* Bottom Purse Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
        {room.teams.map((t) => {
          const isLead = leadingTeam?.teamId === t.teamId;
          return (
            <div
              key={t.teamId}
              className="rounded-2xl border px-3 py-2 text-center transition"
              style={{
                backgroundColor: isLead ? hexToRgba(t.primaryColor, 0.25) : "rgba(12,16,25,0.8)",
                borderColor: isLead ? hexToRgba(t.primaryColor, 0.75) : "rgba(255,255,255,0.08)",
              }}
            >
              <div className="flex items-center justify-center gap-1.5">
                <img src={t.logoUrl} alt={t.shortCode} className="h-5 w-5 rounded-full" />
                <span className="font-display text-xs font-bold text-white">{t.shortCode}</span>
              </div>
              <p className="mt-1 font-mono text-xs font-bold text-slate-100 tabular-nums">
                {formatCurrency(t.purseRemainingLakhs, true)}
              </p>
              <p className="text-[10px] text-slate-400 tabular-nums">{t.squadCount} players</p>
            </div>
          );
        })}
      </div>

      <HammerOverlay banner={room.lastBanner} />
    </div>
  );
}
