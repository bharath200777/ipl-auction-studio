import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Clock, LogOut, Pause, Play, ShieldCheck } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, formatTimer, hexToRgba } from "../lib/format.js";
import CircularCarousel from "./CircularCarousel.jsx";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function RetentionReleasePanel() {
  const { room, meta, playerById, myTeam, isAdmin, session, emitAction, claimTeam } = useAuction();
  const [selectedTeamId, setSelectedTeamId] = useState(myTeam?.teamId || room?.teams?.[0]?.teamId);
  const [ownerNameInput, setOwnerNameInput] = useState(session.ownerName || "");
  const [claiming, setClaiming] = useState(false);

  const isRetention = room?.status === "RETENTION";
  const activeTeam =
    room?.teams?.find((t) => t.teamId === selectedTeamId) ||
    room?.teams?.find((t) => t.teamId === myTeam?.teamId) ||
    room?.teams?.[0];
  // Strictly owner-only: even the auction creator cannot retain/release another franchise's players
  const canEditActive = Boolean(myTeam && myTeam.teamId === activeTeam?.teamId);

  const maxRet = room?.rules?.retention?.max_custom_retentions ?? 6;
  const slabs = room?.rules?.retention?.slabs_lakhs || [1800, 1400, 1100, 1800, 1400, 400];

  const eligibleForRetention = (meta.players || []).filter(
    (p) => p.previous_team_id === activeTeam?.teamId
  );

  const handleToggleRetain = (playerId) => {
    if (!canEditActive) return;
    emitAction("toggle_retention", {
      roomId: room.roomId,
      teamId: activeTeam.teamId,
      playerId,
      ownerToken: session.ownerToken,
    });
  };

  const handleRelease = (playerId) => {
    if (!canEditActive) return;
    emitAction("release_player", {
      roomId: room.roomId,
      teamId: activeTeam.teamId,
      playerId,
      ownerToken: session.ownerToken,
    });
  };

  const handleClaim = async (e) => {
    e.preventDefault();
    if (!activeTeam || claiming) return;
    setClaiming(true);
    try {
      await claimTeam(activeTeam.teamId, ownerNameInput.trim() || activeTeam.shortCode);
    } finally {
      setClaiming(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel rounded-3xl p-5 md:p-7"
    >
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-brass-400/35 bg-brass-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-brass-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {isRetention ? "Custom Retention Phase" : "Mini Auction Release Phase"}
          </div>
          <h2 className="mt-2 font-display text-2xl font-bold text-white md:text-3xl">
            {isRetention
              ? `Lock up to ${maxRet} franchise retentions`
              : "Release players to free up your purse"}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {isRetention
              ? "Each retention deducts the corresponding IPL slab from your franchise purse. Unretained players enter the live pool."
              : "Released players immediately credit their salary back to your purse and join the live auction queue."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-stadium-950/70 px-4 py-2.5">
            <Clock className="h-4 w-4 text-brass-400" />
            <span className="font-mono text-xl font-bold tabular-nums text-white">
              {formatTimer(room?.phaseSecondsLeft)}
            </span>
          </div>
          {isAdmin && (
            <>
              <button
                onClick={() => emitAction("admin_toggle_pause", { roomId: room.roomId, adminToken: session.adminToken })}
                className="btn-ghost"
              >
                {room.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {room.paused ? "Resume" : "Pause"}
              </button>
              <button
                onClick={() => emitAction("admin_start", { roomId: room.roomId, adminToken: session.adminToken })}
                className="btn-primary"
              >
                Start Live Auction
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Floating 3D Franchise Carousel when player hasn't claimed a team yet */}
      {!myTeam && (
        <div className="mt-5 rounded-3xl border border-white/10 bg-stadium-950/45 pt-4 pb-2">
          <p className="text-center font-display text-xs font-bold uppercase tracking-[0.18em] text-brass-300">
            Pick Your Franchise
          </p>
          <div className="h-[290px] w-full sm:h-[320px]">
            <CircularCarousel
              preset="orbit"
              intro="rise"
              cardWidth={138}
              aspectRatio={0.92}
              gap={22}
              speed={12}
              captions
              logoMode
              items={room.teams.map((t) => ({
                id: t.teamId,
                src: t.logoUrl,
                title: t.name,
                shortCode: t.shortCode,
                subtitle: `${formatCurrency(t.purseRemainingLakhs)} · ${t.claimed ? `Taken by ${t.ownerName}` : "Open to claim"}`,
                accent: t.primaryColor,
                badge: t.claimed ? "TAKEN" : "OPEN",
              }))}
              onItemClick={(item) => setSelectedTeamId(item.id)}
            />
          </div>
        </div>
      )}

      {/* Franchise selector */}
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
        {room.teams.map((t) => {
          const active = t.teamId === activeTeam?.teamId;
          const isMine = myTeam?.teamId === t.teamId;
          return (
            <button
              key={t.teamId}
              onClick={() => setSelectedTeamId(t.teamId)}
              className="flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              style={{
                backgroundColor: active ? hexToRgba(t.primaryColor, 0.2) : "rgba(255,255,255,0.03)",
                borderColor: active ? hexToRgba(t.primaryColor, 0.6) : "rgba(255,255,255,0.08)",
              }}
            >
              <img src={t.logoUrl} alt={t.shortCode} className="h-6 w-6 rounded-full" />
              <div className="text-left">
                <div className="flex items-center gap-1.5">
                  <span className="text-white">{t.shortCode}</span>
                  {isMine ? (
                    <span className="rounded bg-brass-400/25 px-1 py-0.5 text-[9px] font-bold uppercase text-brass-300">
                      You
                    </span>
                  ) : t.claimed ? (
                    <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-400">
                      Taken
                    </span>
                  ) : (
                    <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                      Open
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                  {formatCurrency(t.purseRemainingLakhs, true)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {activeTeam && (
        <div className="mt-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-stadium-950/50 px-4 py-3">
            <div className="flex items-center gap-3">
              <img src={activeTeam.logoUrl} alt={activeTeam.shortCode} className="h-10 w-10 rounded-full" />
              <div>
                <p className="font-display text-base font-bold text-white">{activeTeam.name}</p>
                <p className="text-xs text-slate-400">
                  {activeTeam.squadCount} player{activeTeam.squadCount === 1 ? "" : "s"} locked &middot;{" "}
                  {isRetention
                    ? `Next slab: ${formatCurrency(slabs[Math.min(activeTeam.squadCount, slabs.length - 1)])}`
                    : "Click release to return to pool"}
                  {isRetention && room.rtmEnabled && (
                    <>
                      {" "}&middot;{" "}
                      <span className="font-semibold text-sky-300">
                        RTM Cards: {activeTeam.rtmCardsRemaining}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Remaining Purse</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-white">
                {formatCurrency(activeTeam.purseRemainingLakhs)}
              </p>
            </div>
          </div>

          {!myTeam && activeTeam && !activeTeam.claimed && (
            <form
              onSubmit={handleClaim}
              className="mb-4 flex flex-col gap-3 rounded-2xl border border-brass-400/40 bg-brass-400/10 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-display text-sm font-bold text-brass-200">
                  {activeTeam.shortCode} is available — claim this franchise
                </p>
                <p className="text-xs text-slate-300">
                  Claiming locks your seat so you can {isRetention ? "retain" : "release"} players and bid live.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={28}
                  value={ownerNameInput}
                  onChange={(e) => setOwnerNameInput(e.target.value)}
                  placeholder="Your owner name"
                  className="input-field w-44 py-2 text-xs"
                />
                <button type="submit" disabled={claiming} className="btn-primary shrink-0 py-2 text-xs">
                  {claiming ? "Claiming..." : `Claim ${activeTeam.shortCode}`}
                </button>
              </div>
            </form>
          )}

          {!canEditActive && activeTeam && (myTeam || activeTeam.claimed) && (
            <div className="mb-4 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs text-slate-300">
              {myTeam
                ? `Viewing ${activeTeam.shortCode} in read-only mode. You can only ${isRetention ? "retain" : "release"} players for ${myTeam.shortCode}.`
                : `${activeTeam.shortCode} is claimed by ${activeTeam.ownerName}. Pick an Open franchise above to manage your team.`}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(isRetention ? eligibleForRetention : activeTeam.squad.map((s) => playerById.get(s.playerId)).filter(Boolean)).map(
              (player) => {
                const squadEntry = activeTeam.squad.find((s) => s.playerId === player.player_id);
                const isRetained = Boolean(squadEntry);
                return (
                  <div
                    key={player.player_id}
                    className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
                      isRetained
                        ? "border-emerald-500/40 bg-emerald-500/[0.07]"
                        : "border-white/[0.08] bg-white/[0.025]"
                    }`}
                  >
                    <PlayerPhoto src={player.image_url} alt={player.name} className="h-14 w-14 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-white">{player.name}</p>
                      <p className="text-xs text-slate-400">
                        {player.role} &middot; {player.country} &middot; OVR {player.overall_rating}
                      </p>
                      {squadEntry && (
                        <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                          {formatCurrency(squadEntry.priceLakhs)}
                        </p>
                      )}
                    </div>
                    {canEditActive && (
                      isRetention ? (
                        <button
                          onClick={() => handleToggleRetain(player.player_id)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                            isRetained
                              ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-rose-500/20 hover:text-rose-200"
                              : "bg-brass-400 text-stadium-950 hover:bg-brass-300"
                          }`}
                        >
                          {isRetained ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Kept
                            </>
                          ) : (
                            "Retain"
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleRelease(player.player_id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Release
                        </button>
                      )
                    )}
                  </div>
                );
              }
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
