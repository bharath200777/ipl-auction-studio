import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Flame,
  Image as ImageIcon,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  Wallet,
} from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { downloadSquadGraphicCard, printSquadPdf } from "../lib/exportUtils.js";
import { formatCurrency, hexToRgba } from "../lib/format.js";
import { CricketPitchView } from "./CricketPitchView.jsx";
import LatticeLoader from "./LatticeLoader.jsx";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

export function ResultsDashboard({ onLeaveRoom }) {
  const { room, isAdmin, myTeam, session, emitAction, showToast } = useAuction();
  const [activeTab, setActiveTab] = useState("LEADERBOARD"); // LEADERBOARD | PITCH | SQUADS | AUDIT
  const [expandedRank, setExpandedRank] = useState(1);
  const [selectedTeamId, setSelectedTeamId] = useState(room?.results?.rankings?.[0]?.teamId || null);
  const [auditQuery, setAuditQuery] = useState("");
  const [auditFilter, setAuditFilter] = useState("ALL");
  const [editingXi, setEditingXi] = useState(false);
  const [draftXiIds, setDraftXiIds] = useState([]);
  const [savingXi, setSavingXi] = useState(false);

  const results = room?.results;
  const rankings = results?.rankings || [];
  const sup = results?.superlatives || {};

  const selectedTeam =
    rankings.find((r) => r.teamId === selectedTeamId) || rankings[0] || null;

  const filteredAudit = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return (room?.auditLog || []).filter((e) => {
      if (auditFilter !== "ALL" && e.eventType !== auditFilter) return false;
      if (!q) return true;
      return (
        (e.playerName || "").toLowerCase().includes(q) ||
        (e.teamId || "").toLowerCase().includes(q) ||
        (e.eventType || "").toLowerCase().includes(q)
      );
    });
  }, [room?.auditLog, auditQuery, auditFilter]);

  if (!results) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center stadium-bg p-6 text-center">
        <div className="glass-panel rounded-3xl px-8 py-7">
          <LatticeLoader
            status="working"
            label="Calculating Best-XI scores"
            pattern="ripple"
            grid={3}
            color="#f5f5f5"
            cellSize={8}
            gap={3}
            fontSize={16}
            glow
            showTimer
          />
        </div>
      </div>
    );
  }

  const champion = rankings[0];

  const superlativeCards = [
    {
      label: "Most Expensive Buy",
      icon: Flame,
      accent: "#f59e0b",
      title: sup.mostExpensiveBuy?.playerName || "—",
      sub: sup.mostExpensiveBuy
        ? `${sup.mostExpensiveBuy.teamId} · ${formatCurrency(sup.mostExpensiveBuy.amountLakhs)}`
        : "No auction sales",
    },
    {
      label: "Smartest Steal",
      icon: Sparkles,
      accent: "#10b981",
      title: sup.smartestSteal?.playerName || "—",
      sub: sup.smartestSteal
        ? `${sup.smartestSteal.teamId} · ${formatCurrency(sup.smartestSteal.amountLakhs)} (${sup.smartestSteal.rating} OVR)`
        : "No auction sales",
    },
    {
      label: "Biggest Spender",
      icon: Award,
      accent: "#38bdf8",
      title: sup.biggestSpender?.shortCode || "—",
      sub: sup.biggestSpender
        ? `${formatCurrency(sup.biggestSpender.amountLakhs)} deployed`
        : "—",
    },
    {
      label: "Most Frugal",
      icon: Wallet,
      accent: "#f5f5f5",
      title: sup.mostFrugal?.shortCode || "—",
      sub: sup.mostFrugal
        ? `${formatCurrency(sup.mostFrugal.amountLakhs)} unspent`
        : "—",
    },
    {
      label: "Longest Bidding War",
      icon: Trophy,
      accent: "#ef4444",
      title: sup.longestBiddingWar?.playerName || "—",
      sub: sup.longestBiddingWar
        ? `${sup.longestBiddingWar.bidCount} bids · ${sup.longestBiddingWar.teamId || "Unsold"}`
        : "—",
    },
  ];

  return (
    <div className="min-h-[100dvh] stadium-bg pb-16">
      <div className="mx-auto max-w-[1400px] px-4 pt-6 md:px-6">
        {/* Champion Header */}
        <div
          className="glass-panel relative overflow-hidden rounded-3xl p-6 md:p-8"
          style={
            champion
              ? {
                  borderColor: hexToRgba(champion.primaryColor, 0.5),
                  background: `radial-gradient(60% 110% at 15% 0%, ${hexToRgba(champion.primaryColor, 0.22)} 0%, rgba(12,16,25,0.92) 65%)`,
                }
              : undefined
          }
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-brass-400/40 bg-brass-400/15 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-[0.16em] text-brass-300">
                <Trophy className="h-3.5 w-3.5" /> Official Auction Results
              </div>
              <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white md:text-4xl">
                {champion ? `${champion.name} leads the table` : room.name}
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                {room.name} &middot; Deterministic Best-XI Scoring Engine &middot; Final Score{" "}
                <span className="font-mono font-bold text-brass-300">{champion?.finalScore.toFixed(2)}</span>
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <button onClick={onLeaveRoom} className="btn-ghost text-xs">
                &larr; Lobby
              </button>
              <a
                href={`/api/rooms/${room.roomId}/export/squads.csv`}
                className="btn-ghost text-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Squads CSV
              </a>
              <a
                href={`/api/rooms/${room.roomId}/export/audit.csv`}
                className="btn-ghost text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Audit CSV
              </a>
              <button onClick={printSquadPdf} className="btn-ghost text-xs">
                <Printer className="h-3.5 w-3.5" /> PDF Sheet
              </button>
              {isAdmin && room.canReopen && (
                <button
                  onClick={() =>
                    emitAction("admin_reopen_auction", {
                      roomId: room.roomId,
                      adminToken: session.adminToken,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Re-open Auction
                </button>
              )}
            </div>
          </div>

          {/* Superlatives Row */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {superlativeCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-white/[0.08] bg-stadium-950/60 p-3.5"
                >
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4" style={{ color: card.accent }} />
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                      {card.label}
                    </span>
                  </div>
                  <p className="mt-2 truncate font-display text-sm font-bold text-white">{card.title}</p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-300 tabular-nums">{card.sub}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="no-print mt-5 flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap">
          {[
            ["LEADERBOARD", "Leaderboard"],
            ["PITCH", "Best XI Pitch"],
            ["SQUADS", "Final Squads"],
            ["AUDIT", `Audit Log (${room.auditTotalCount || 0})`],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`shrink-0 rounded-xl px-4 py-2 font-display text-xs font-bold transition md:text-sm ${
                activeTab === key
                  ? "bg-brass-400 text-stadium-950"
                  : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="mt-5">
          {activeTab === "LEADERBOARD" && (
            <div className="space-y-3">
              {rankings.map((team) => {
                const isOpen = expandedRank === team.rank;
                return (
                  <div
                    key={team.teamId}
                    className="glass-subtle overflow-hidden rounded-2xl border transition"
                    style={{
                      borderColor: isOpen ? hexToRgba(team.primaryColor, 0.55) : "rgba(255,255,255,0.08)",
                    }}
                  >
                    <button
                      onClick={() => setExpandedRank(isOpen ? null : team.rank)}
                      className="flex w-full flex-wrap items-center gap-4 px-5 py-4 text-left"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold"
                        style={{
                          backgroundColor: team.rank === 1 ? "#f5f5f5" : "rgba(255,255,255,0.07)",
                          color: team.rank === 1 ? "#07090f" : "#f8fafc",
                        }}
                      >
                        #{team.rank}
                      </span>
                      <img src={team.logoUrl} alt={team.shortCode} className="h-10 w-10 rounded-full" />
                      <div className="min-w-[160px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-base font-bold text-white">{team.name}</p>
                          <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-300">
                            {team.playingXiMode === "CUSTOM" ? "Custom XI" : "Auto XI"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          {team.squadCount} players ({team.overseasCount} OS) &middot; Purse left{" "}
                          <span className="font-mono text-slate-200">{formatCurrency(team.purseRemainingLakhs)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-5 text-right">
                        <div className="hidden sm:block">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Base XI</p>
                          <p className="font-mono text-sm font-bold text-slate-200 tabular-nums">
                            {team.baseXiScore.toFixed(2)}
                          </p>
                        </div>
                        <div className="hidden sm:block">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bench</p>
                          <p className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                            +{team.benchBonus.toFixed(2)}
                          </p>
                        </div>
                        <div className="hidden sm:block">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Penalties</p>
                          <p className="font-mono text-sm font-bold text-rose-400 tabular-nums">
                            -{team.totalPenalty.toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-brass-400">Final</p>
                          <p className="font-mono text-2xl font-extrabold text-white tabular-nums">
                            {team.finalScore.toFixed(2)}
                          </p>
                        </div>
                        <ChevronDown
                          className={`h-5 w-5 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                        />
                      </div>
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden border-t border-white/[0.08] bg-stadium-950/40"
                        >
                          <div className="space-y-4 p-5">
                            {team.penalties.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {team.penalties.map((pen) => (
                                  <span
                                    key={pen.code}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200"
                                  >
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    {pen.label} ({pen.points} pts)
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-slate-400">
                                Top 4 bench average:{" "}
                                <span className="font-mono font-semibold text-white">{team.topBenchAvg}</span> &middot;
                                Bowlers in XI: <span className="font-mono font-semibold text-white">{team.bowlerCountInXI}</span> &middot;
                                Overseas in XI: <span className="font-mono font-semibold text-white">{team.overseasInXI}/4</span>
                              </p>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => downloadSquadGraphicCard(team, room.name)}
                                  className="btn-ghost py-1.5 text-xs"
                                >
                                  <ImageIcon className="h-3.5 w-3.5" /> Share Card PNG
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedTeamId(team.teamId);
                                    setActiveTab("PITCH");
                                  }}
                                  className="btn-primary py-1.5 text-xs"
                                >
                                  View Pitch XI
                                </button>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "PITCH" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {rankings.map((t) => (
                    <button
                      key={t.teamId}
                      onClick={() => {
                        setSelectedTeamId(t.teamId);
                        setEditingXi(false);
                      }}
                      className="flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition"
                      style={{
                        backgroundColor: selectedTeam?.teamId === t.teamId ? hexToRgba(t.primaryColor, 0.22) : "rgba(255,255,255,0.03)",
                        borderColor: selectedTeam?.teamId === t.teamId ? hexToRgba(t.primaryColor, 0.6) : "rgba(255,255,255,0.08)",
                      }}
                    >
                      <img src={t.logoUrl} alt={t.shortCode} className="h-6 w-6 rounded-full" />
                      <span className="text-white">#{t.rank} {t.shortCode}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-300">
                        {t.playingXiMode === "CUSTOM" ? "Custom" : "Auto"}
                      </span>
                    </button>
                  ))}
                </div>

                {selectedTeam && myTeam?.teamId === selectedTeam.teamId && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      disabled={savingXi}
                      onClick={async () => {
                        setSavingXi(true);
                        const res = await emitAction("set_playing_xi", {
                          roomId: room.roomId,
                          teamId: selectedTeam.teamId,
                          mode: "AUTO",
                          ownerToken: session.ownerToken,
                        });
                        setSavingXi(false);
                        setEditingXi(false);
                        if (res?.ok) showToast("Switched to Auto-Select Best Playing XI.", "success");
                      }}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                        selectedTeam.playingXiMode !== "CUSTOM" && !editingXi
                          ? "border-brass-400/60 bg-brass-400/20 text-brass-200"
                          : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      Auto-Select Best XI
                    </button>
                    <button
                      onClick={() => {
                        if (!editingXi) {
                          setDraftXiIds(selectedTeam.playingXI.map((p) => p.player_id));
                        }
                        setEditingXi((v) => !v);
                      }}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                        editingXi || selectedTeam.playingXiMode === "CUSTOM"
                          ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                          : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      {editingXi ? "Close Picker" : "Manual Pick XI"}
                    </button>
                  </div>
                )}
              </div>

              {selectedTeam && editingXi && myTeam?.teamId === selectedTeam.teamId && (
                <div className="glass-subtle rounded-2xl border border-sky-400/35 p-4 md:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-bold text-white">
                        Pick Your Playing XI ({selectedTeam.shortCode})
                      </h4>
                      <p className="text-xs text-slate-400">
                        Select up to 11 players &middot; Max 4 overseas allowed
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-white tabular-nums">
                        {draftXiIds.length}/11 &middot; OS:{" "}
                        {
                          draftXiIds.filter(
                            (id) => selectedTeam.squad.find((p) => p.player_id === id)?.is_overseas
                          ).length
                        }
                        /4
                      </span>
                      <button
                        disabled={savingXi || draftXiIds.length === 0}
                        onClick={async () => {
                          setSavingXi(true);
                          const res = await emitAction("set_playing_xi", {
                            roomId: room.roomId,
                            teamId: selectedTeam.teamId,
                            mode: "CUSTOM",
                            playerIds: draftXiIds,
                            ownerToken: session.ownerToken,
                          });
                          setSavingXi(false);
                          if (res?.ok) {
                            setEditingXi(false);
                            showToast("Custom Playing XI saved and scores updated!", "success");
                          }
                        }}
                        className="btn-primary py-1.5 text-xs"
                      >
                        {savingXi ? "Saving..." : "Save Playing XI"}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {selectedTeam.squad.map((p) => {
                      const picked = draftXiIds.includes(p.player_id);
                      const osCount = draftXiIds.filter(
                        (id) => selectedTeam.squad.find((x) => x.player_id === id)?.is_overseas
                      ).length;
                      const blocked = !picked && (draftXiIds.length >= 11 || (p.is_overseas && osCount >= 4));
                      return (
                        <button
                          key={p.player_id}
                          type="button"
                          disabled={blocked}
                          onClick={() =>
                            setDraftXiIds((prev) =>
                              picked ? prev.filter((id) => id !== p.player_id) : [...prev, p.player_id]
                            )
                          }
                          className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                            picked
                              ? "border-emerald-400/50 bg-emerald-500/15 text-white"
                              : blocked
                                ? "cursor-not-allowed border-white/[0.04] bg-white/[0.02] text-slate-500 opacity-50"
                                : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/25"
                          }`}
                        >
                          <PlayerPhoto src={p.image_url} alt={p.name} className="h-9 w-9 shrink-0 rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold">
                              {p.name}
                              {p.is_overseas ? " (OS)" : ""}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {p.role}
                              {p.bowling_type !== "NONE" ? ` · ${p.bowling_type}` : ""} &middot; {p.overall_rating} OVR
                            </p>
                          </div>
                          <span className="font-mono text-[10px] font-bold uppercase">
                            {picked ? "IN" : "+"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedTeam && <CricketPitchView teamResult={selectedTeam} />}
            </div>
          )}

          {activeTab === "SQUADS" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {rankings.map((team) => (
                <div key={team.teamId} className="glass-subtle rounded-2xl p-5">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-3">
                      <img src={team.logoUrl} alt={team.shortCode} className="h-10 w-10 rounded-full" />
                      <div>
                        <h3 className="font-display text-base font-bold text-white">{team.name}</h3>
                        <p className="text-xs text-slate-400">
                          {team.squadCount} Players &middot; {team.overseasCount} OS &middot; Spent{" "}
                          {formatCurrency(team.totalSpentLakhs)}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => downloadSquadGraphicCard(team, room.name)}
                      className="no-print btn-ghost py-1.5 text-xs"
                    >
                      <ImageIcon className="h-3.5 w-3.5" /> Card
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {["BAT", "WK", "AR", "BOWL"].map((role) => {
                      const list = team.squad.filter((p) => p.role === role);
                      return (
                        <div key={role} className="rounded-xl bg-white/[0.03] p-3">
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-brass-300">
                            {role} ({list.length})
                          </p>
                          <div className="space-y-1.5">
                            {list.length === 0 ? (
                              <p className="text-[11px] text-slate-500">None</p>
                            ) : (
                              list.map((p) => (
                                <div key={p.player_id} className="flex items-center gap-2 text-xs">
                                  <PlayerPhoto src={p.image_url} alt={p.name} className="h-6 w-6 rounded-md" />
                                  <span className="flex-1 truncate text-slate-100">
                                    {p.name}
                                    {p.is_overseas ? " (OS)" : ""}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                                    {formatCurrency(p.priceLakhs, true)}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "AUDIT" && (
            <div className="glass-subtle rounded-2xl p-4 md:p-5">
              <div className="mb-4 flex flex-wrap gap-2.5">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Filter by player, franchise, or event..."
                    className="input-field pl-10"
                  />
                </div>
                <select
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  className="input-field w-auto"
                >
                  <option value="ALL">All Events</option>
                  <option value="SOLD">Sold</option>
                  <option value="RTM_MATCH">RTM Match</option>
                  <option value="BID">Bids</option>
                  <option value="UNSOLD">Unsold</option>
                  <option value="RETAIN">Retained</option>
                  <option value="RELEASE">Released</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      <th className="py-2.5 pr-3">Event</th>
                      <th className="py-2.5 pr-3">Player</th>
                      <th className="py-2.5 pr-3">Base</th>
                      <th className="py-2.5 pr-3">Franchise</th>
                      <th className="py-2.5 pr-3">Amount</th>
                      <th className="py-2.5 pr-3">Round</th>
                      <th className="py-2.5">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredAudit.map((row) => (
                      <tr key={row.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-3 font-mono font-bold text-brass-300">{row.eventType}</td>
                        <td className="py-2.5 pr-3 font-semibold text-white">{row.playerName || row.playerId}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-400 tabular-nums">
                          {formatCurrency(row.basePriceLakhs)}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-slate-200">{row.teamId || "—"}</td>
                        <td className="py-2.5 pr-3 font-mono font-bold text-white tabular-nums">
                          {row.amountLakhs ? formatCurrency(row.amountLakhs) : "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-400">{row.roundType}</td>
                        <td className="py-2.5 font-mono text-slate-500 tabular-nums">
                          {new Date(row.timestamp).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredAudit.length === 0 && (
                  <p className="py-10 text-center text-sm text-slate-500">No log entries match your filter.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
