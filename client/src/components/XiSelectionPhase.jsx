import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Clock, Globe, MessageSquare, ShieldCheck, Sparkles, Trophy, Users } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, hexToRgba } from "../lib/format.js";
import { LiveChatDrawer } from "./LiveChatDrawer.jsx";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function XiSelectionPhase({ onLeaveRoom }) {
  const { room, playerById, myTeam, isAdmin, session, unreadChatCount, setChatDrawerOpen, emitAction, showToast } = useAuction();
  const [selectedTeamId, setSelectedTeamId] = useState(myTeam?.teamId || room?.teams?.[0]?.teamId);
  const [draftIds, setDraftIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const activeTeam =
    room?.teams?.find((t) => t.teamId === selectedTeamId) ||
    room?.teams?.find((t) => t.teamId === myTeam?.teamId) ||
    room?.teams?.[0];

  const isOwnerOfActive = Boolean(myTeam && myTeam.teamId === activeTeam?.teamId);

  const squadPlayers = useMemo(() => {
    if (!activeTeam) return [];
    return (activeTeam.squad || [])
      .map((s) => {
        const p = playerById.get(s.playerId);
        if (!p) return null;
        return { ...p, priceLakhs: s.priceLakhs, acquisitionType: s.acquisitionType };
      })
      .filter(Boolean)
      .sort((a, b) => b.overall_rating - a.overall_rating);
  }, [activeTeam, playerById]);

  useEffect(() => {
    if (activeTeam?.customXiIds?.length) {
      setDraftIds(activeTeam.customXiIds);
    } else {
      setDraftIds([]);
    }
  }, [activeTeam?.teamId, activeTeam?.customXiIds]);

  const confirmedCount = room.teams.filter((t) => t.playingXiConfirmed).length;
  const totalTeams = room.teams.length;
  const pendingTeams = room.teams.filter((t) => !t.playingXiConfirmed);
  const allConfirmed = pendingTeams.length === 0;

  const draftOverseas = draftIds.filter((id) => playerById.get(id)?.is_overseas).length;

  const handleAutoSelect = async () => {
    if (!isOwnerOfActive || busy) return;
    setBusy(true);
    try {
      const res = await emitAction("set_playing_xi", {
        roomId: room.roomId,
        teamId: activeTeam.teamId,
        mode: "AUTO",
        ownerToken: session.ownerToken,
      });
      if (res?.ok) {
        showToast(
          res.published
            ? "All teams locked! Publishing final results..."
            : `${activeTeam.shortCode} locked Auto-Select Best Playing XI.`,
          "success"
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveManual = async () => {
    if (!isOwnerOfActive || busy || draftIds.length === 0) return;
    setBusy(true);
    try {
      const res = await emitAction("set_playing_xi", {
        roomId: room.roomId,
        teamId: activeTeam.teamId,
        mode: "CUSTOM",
        playerIds: draftIds,
        ownerToken: session.ownerToken,
      });
      if (res?.ok) {
        showToast(
          res.published
            ? "All teams locked! Publishing final results..."
            : `${activeTeam.shortCode} locked Custom Playing XI (${draftIds.length} players).`,
          "success"
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (force = false) => {
    setBusy(true);
    try {
      await emitAction("admin_publish_results", {
        roomId: room.roomId,
        adminToken: session.adminToken,
        force,
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleDraft = (player) => {
    if (!isOwnerOfActive) return;
    const picked = draftIds.includes(player.player_id);
    if (picked) {
      setDraftIds((prev) => prev.filter((id) => id !== player.player_id));
      return;
    }
    if (draftIds.length >= 11) {
      showToast("Maximum 11 players allowed in Playing XI.", "error");
      return;
    }
    if (player.is_overseas && draftOverseas >= 4) {
      showToast("Maximum 4 overseas players allowed in Playing XI.", "error");
      return;
    }
    setDraftIds((prev) => [...prev, player.player_id]);
  };

  return (
    <div className="min-h-[100dvh] stadium-bg pb-16">
      <div className="mx-auto max-w-[1380px] px-4 pt-6 md:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel rounded-3xl p-6 md:p-7"
        >
          <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-brass-400/40 bg-brass-400/15 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-[0.16em] text-brass-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Final Step Before Results
              </div>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white">
                Lock Every Franchise&apos;s Playing XI
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Every team must either pick their own Playing XI or press <strong className="text-slate-200">Auto-Select Best XI</strong>. Results publish automatically once all teams confirm.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-white/10 bg-stadium-950/70 px-4 py-2.5 text-center">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Teams Locked</p>
                <p className="font-mono text-2xl font-extrabold text-white tabular-nums">
                  {confirmedCount}/{totalTeams}
                </p>
              </div>
              <button
                onClick={() => {
                  setChatOpen(true);
                  setChatDrawerOpen(true);
                }}
                className="btn-ghost relative text-xs"
              >
                <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
                Chat
                {unreadChatCount > 0 && (
                  <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[10px] font-bold text-stadium-950">
                    {unreadChatCount > 99 ? "99+" : unreadChatCount}
                  </span>
                )}
              </button>
              <button onClick={onLeaveRoom} className="btn-ghost text-xs">
                &larr; Lobby
              </button>
              {isAdmin && (
                allConfirmed ? (
                  <button disabled={busy} onClick={() => handlePublish(false)} className="btn-primary">
                    <Trophy className="h-4 w-4" /> Publish Results
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => handlePublish(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                    title="Auto-select Best XI for pending/disconnected teams and publish"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Auto-Select Remaining &amp; Publish
                  </button>
                )
              )}
            </div>
          </div>

          {/* Franchise Lock Status Tabs */}
          <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
            {room.teams.map((t) => {
              const active = t.teamId === activeTeam?.teamId;
              const locked = Boolean(t.playingXiConfirmed);
              return (
                <button
                  key={t.teamId}
                  onClick={() => setSelectedTeamId(t.teamId)}
                  className="flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
                  style={{
                    backgroundColor: active ? hexToRgba(t.primaryColor, 0.22) : "rgba(255,255,255,0.03)",
                    borderColor: active ? hexToRgba(t.primaryColor, 0.65) : "rgba(255,255,255,0.08)",
                  }}
                >
                  <img src={t.logoUrl} alt={t.shortCode} className="h-7 w-7 rounded-full" />
                  <div className="text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="text-white">{t.shortCode}</span>
                      {myTeam?.teamId === t.teamId && (
                        <span className="rounded bg-brass-400/25 px-1 py-0.5 text-[9px] font-bold uppercase text-brass-300">
                          You
                        </span>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                        locked ? "text-emerald-300" : "text-amber-300"
                      }`}
                    >
                      {locked ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                      {locked ? (t.playingXiMode === "CUSTOM" ? "Locked (Custom)" : "Locked (Auto)") : "Pending"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {activeTeam && (
            <div className="mt-5 space-y-4">
              {/* Active team header + actions */}
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-stadium-950/60 p-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <img src={activeTeam.logoUrl} alt={activeTeam.shortCode} className="h-11 w-11 rounded-full" />
                  <div>
                    <p className="font-display text-lg font-bold text-white">{activeTeam.name}</p>
                    <p className="inline-flex items-center gap-3 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> Squad: {squadPlayers.length}
                      </span>
                      <span>Purse Left: {formatCurrency(activeTeam.purseRemainingLakhs)}</span>
                      {isOwnerOfActive && (
                        <span className="font-mono font-bold text-brass-300">
                          Picked: {draftIds.length}/11 &middot; OS: {draftOverseas}/4
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {isOwnerOfActive ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      disabled={busy}
                      onClick={handleAutoSelect}
                      className="btn-ghost border-brass-400/40 text-brass-200 hover:bg-brass-400/15"
                    >
                      <Sparkles className="h-4 w-4 text-brass-400" />
                      {activeTeam.playingXiConfirmed && activeTeam.playingXiMode === "AUTO"
                        ? "Re-Lock Auto XI"
                        : "Auto-Select Best XI"}
                    </button>
                    <button
                      disabled={busy || draftIds.length === 0}
                      onClick={handleSaveManual}
                      className="btn-primary"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm Manual XI ({draftIds.length}/11)
                    </button>
                  </div>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                      activeTeam.playingXiConfirmed
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {activeTeam.playingXiConfirmed ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Playing XI Locked
                      </>
                    ) : (
                      <>
                        <Clock className="h-4 w-4" /> Waiting for {activeTeam.ownerName || activeTeam.shortCode}
                      </>
                    )}
                  </span>
                )}
              </div>

              {/* Squad Picker Grid */}
              {!isOwnerOfActive ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center text-sm text-slate-400">
                  {activeTeam.playingXiConfirmed
                    ? `${activeTeam.shortCode} has locked their Playing XI. Results will be revealed once all ${totalTeams} franchises finish.`
                    : `Only ${activeTeam.shortCode}'s owner can select or auto-select their Playing XI.`}
                </div>
              ) : squadPlayers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center text-sm text-slate-400">
                  No players in your squad. Press <strong className="text-white">Auto-Select Best XI</strong> above to lock and proceed.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {squadPlayers.map((p) => {
                    const picked = draftIds.includes(p.player_id);
                    const disabled = !picked && (draftIds.length >= 11 || (p.is_overseas && draftOverseas >= 4));
                    return (
                      <button
                        key={p.player_id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleDraft(p)}
                        className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                          picked
                            ? "border-emerald-400/55 bg-emerald-500/15 text-white"
                            : disabled
                              ? "cursor-not-allowed border-white/[0.05] bg-white/[0.02] text-slate-500 opacity-50"
                              : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/25"
                        }`}
                      >
                        <PlayerPhoto src={p.image_url} alt={p.name} className="h-12 w-12 shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate font-display text-sm font-bold">{p.name}</p>
                            {p.is_overseas && <Globe className="h-3 w-3 shrink-0 text-amber-400" />}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {p.role}
                            {p.bowling_type !== "NONE" ? ` · ${p.bowling_type}` : ""} &middot;{" "}
                            <span className="font-mono font-semibold text-slate-200">{p.overall_rating} OVR</span>
                          </p>
                        </div>
                        <span
                          className={`rounded-lg px-2 py-1 font-mono text-[10px] font-bold uppercase ${
                            picked ? "bg-emerald-400 text-stadium-950" : "bg-white/10 text-slate-400"
                          }`}
                        >
                          {picked ? "IN" : "+"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
      <LiveChatDrawer
        open={chatOpen}
        onClose={() => {
          setChatOpen(false);
          setChatDrawerOpen(false);
        }}
      />
    </div>
  );
}
