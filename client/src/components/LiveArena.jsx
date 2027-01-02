import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bookmark,
  Check,
  Copy,
  Gavel,
  Globe,
  Link2,
  ListOrdered,
  Lock,
  MessageSquare,
  MonitorPlay,
  Radio,
  RotateCw,
  Shield,
  Star,
  Tv,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency, getCountryCode, hexToRgba, roleLabel } from "../lib/format.js";
import { AdminControlBar } from "./AdminControlBar.jsx";
import { AuctionQueueDrawer } from "./AuctionQueueDrawer.jsx";
import CircularCarousel from "./CircularCarousel.jsx";
import FlipCard from "./FlipCard.jsx";
import { HammerOverlay } from "./HammerOverlay.jsx";
import { LiveChatDrawer } from "./LiveChatDrawer.jsx";
import { LiveChatPanel } from "./LiveChatPanel.jsx";
import { PlayerPhoto } from "./PlayerPhoto.jsx";
import { RetentionReleasePanel } from "./RetentionReleasePanel.jsx";
import { RtmPromptModal } from "./RtmPromptModal.jsx";
import { SquadPanel } from "./SquadPanel.jsx";
import { TeamBadge } from "./TeamBadge.jsx";
import { TimerRing } from "./TimerRing.jsx";
import { WatchlistDrawer } from "./WatchlistDrawer.jsx";

export function LiveArena({ onLeaveRoom }) {
  const {
    room,
    connected,
    isAdmin,
    myTeam,
    session,
    soundEnabled,
    setSoundEnabled,
    showToast,
    watchlist,
    toggleWatchlistPlayer,
    unreadChatCount,
    setChatDrawerOpen,
    claimTeam,
    emitAction,
  } = useAuction();
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [claimModalTeamId, setClaimModalTeamId] = useState(null);
  const [ownerNameInput, setOwnerNameInput] = useState("");
  const [bidding, setBidding] = useState(false);

  const lot = room?.currentLot;
  const player = lot?.player;
  const leadingTeam = useMemo(
    () => room?.teams?.find((t) => t.teamId === lot?.currentBidderTeamId) || null,
    [room?.teams, lot?.currentBidderTeamId]
  );

  const accentColor = leadingTeam?.primaryColor || "#f5f5f5";
  const nextBid = lot?.nextBidAmountLakhs || 0;
  const limits = room?.rules?.squad_limits || { max_players: 25, max_overseas: 8 };

  const bidDisabledReason = useMemo(() => {
    if (!myTeam) return "Claim a franchise to bid";
    if (room?.status !== "LIVE") return "Auction not live yet";
    if (room?.paused) return "Timer paused";
    if (!lot || !["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(lot.phase)) return "Bidding closed";
    if (lot.currentBidderTeamId === myTeam.teamId) return "You hold the highest bid";
    if (myTeam.squadCount >= limits.max_players) return `Squad full (${limits.max_players}/${limits.max_players})`;
    if (player?.is_overseas && myTeam.overseasCount >= limits.max_overseas) {
      return `Overseas limit reached (${limits.max_overseas}/${limits.max_overseas})`;
    }
    if (myTeam.purseRemainingLakhs < nextBid) {
      return `Need ${formatCurrency(nextBid)} (have ${formatCurrency(myTeam.purseRemainingLakhs)})`;
    }
    return null;
  }, [myTeam, room?.status, room?.paused, lot, player, limits, nextBid]);

  const handlePlaceBid = async () => {
    if (bidDisabledReason || bidding || !myTeam || !lot) return;
    setBidding(true);
    await emitAction("place_bid", {
      roomId: room.roomId,
      teamId: myTeam.teamId,
      ownerToken: session.ownerToken,
      adminToken: session.adminToken,
      expectedVersion: lot.bidVersion,
    });
    setBidding(false);
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(room.roomId).catch(() => {});
    setCopied(true);
    showToast(`Room code ${room.roomId} copied.`, "success");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyInviteLink = () => {
    const link = `${window.location.origin}/room/${room.roomId}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedLink(true);
    showToast("Room invite link copied! Share it so others can join directly.", "success");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleConfirmClaim = async (e) => {
    e.preventDefault();
    if (!claimModalTeamId) return;
    const res = await claimTeam(claimModalTeamId, ownerNameInput.trim() || claimModalTeamId);
    if (res?.ok) {
      setClaimModalTeamId(null);
      setOwnerNameInput("");
    }
  };

  const phaseLabel =
    lot?.phase === "GOING_TWICE"
      ? "GOING TWICE"
      : lot?.phase === "GOING_ONCE"
        ? "GOING ONCE"
        : lot?.phase === "RTM_WAIT"
          ? "RTM DECISION"
          : lot?.phase === "RTM_RAISE"
            ? "RTM COUNTER-RAISE"
            : lot?.phase === "RTM_MATCH_FINAL"
              ? "RTM FINAL MATCH"
              : lot?.phase === "SOLD"
                ? "SOLD"
                : lot?.phase === "UNSOLD"
                  ? "UNSOLD"
                  : room?.roundType === "ACCELERATED"
                    ? "ACCELERATED ROUND"
                    : "ON THE BLOCK";

  const isStarred = player ? Boolean(watchlist[player.player_id]) : false;
  const maxWatchBid = player ? watchlist[player.player_id]?.maxBidLakhs : 0;

  return (
    <div className="relative min-h-[100dvh] stadium-bg pb-28 lg:pb-10">
      {/* Dynamic ambient franchise wash */}
      <div
        className="pointer-events-none fixed inset-0 transition-all duration-500"
        style={{
          background: leadingTeam
            ? `radial-gradient(58% 48% at 38% 36%, ${hexToRgba(accentColor, 0.16)} 0%, transparent 70%)`
            : "none",
        }}
      />

      <div className="relative mx-auto max-w-[1440px] px-4 pt-4 md:px-6">
        {/* Top Broadcast Bar */}
        <header className="glass-subtle flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
          <div className="flex items-center gap-3">
            <button
              onClick={onLeaveRoom}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-display text-xs font-bold tracking-wide text-slate-200 transition hover:bg-white/[0.09]"
            >
              &larr; Lobby
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                <h1 className="font-display text-sm font-bold text-white md:text-base">{room.name}</h1>
                <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  {room.mode}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    room.visibility === "PRIVATE"
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {room.visibility === "PRIVATE" ? <Lock className="h-2.5 w-2.5" /> : <Globe className="h-2.5 w-2.5" />}
                  {room.visibility === "PRIVATE" ? "Private" : "Public"}
                </span>
                {room.rtmEnabled && (
                  <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                    RTM ON
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {room.soldPlayerIds.length} Sold &middot; {room.unsoldPlayerIds.length} Unsold &middot; {room.queueCount} In Pool
              </p>
            </div>
          </div>

          <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 md:w-auto md:flex-wrap md:overflow-visible md:pb-0">
            <button
              onClick={handleCopyInviteLink}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-brass-400/35 bg-brass-400/12 px-3 py-1.5 text-xs font-bold text-brass-300 transition hover:bg-brass-400/20"
              title="Copy room invite link"
            >
              <span className="font-mono tracking-wide">{room.roomId}</span>
              <span className="h-3.5 w-px bg-brass-400/35" />
              {copiedLink ? (
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Check className="h-3.5 w-3.5" /> Copied
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Link2 className="h-3.5 w-3.5" /> Invite
                </span>
              )}
            </button>

            <button
              onClick={() => setQueueOpen(true)}
              className="btn-ghost shrink-0 py-1.5 text-xs"
              title="View full auction queue"
            >
              <ListOrdered className="h-3.5 w-3.5 text-sky-400" />
              Queue ({room.queueCount})
            </button>

            <button
              onClick={() => setWatchlistOpen(true)}
              className="btn-ghost shrink-0 py-1.5 text-xs"
            >
              <Bookmark className="h-3.5 w-3.5 text-brass-400" />
              Watchlist ({Object.keys(watchlist).length})
            </button>

            <button
              onClick={() => {
                setChatOpen(true);
                setChatDrawerOpen(true);
              }}
              className={`btn-ghost relative shrink-0 py-1.5 text-xs ${room.status === "LIVE" ? "md:hidden" : ""}`}
              title="Open live room chat"
            >
              <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
              Chat
              {unreadChatCount > 0 && (
                <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[10px] font-bold text-stadium-950">
                  {unreadChatCount > 99 ? "99+" : unreadChatCount}
                </span>
              )}
            </button>

            <a
              href={`/room/${room.roomId}/projector`}
              target="_blank"
              rel="noreferrer"
              className="btn-ghost hidden py-1.5 text-xs sm:inline-flex"
              title="Open Big-Screen Projector Mode"
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              Projector
            </a>
            <a
              href={`/room/${room.roomId}/overlay`}
              target="_blank"
              rel="noreferrer"
              className="btn-ghost hidden py-1.5 text-xs md:inline-flex"
              title="Open Transparent OBS Overlay"
            >
              <Tv className="h-3.5 w-3.5" />
              OBS
            </a>

            <button
              onClick={() => setSoundEnabled((s) => !s)}
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/[0.09]"
              aria-label={soundEnabled ? "Mute audio" : "Unmute audio"}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
            </button>

            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                connected ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
              }`}
            >
              <Radio className="h-3 w-3" />
              {connected ? "Live" : "Syncing"}
            </span>
          </div>
        </header>

        {/* Admin Auctioneer Controls */}
        {isAdmin && (
          <div className="mt-3">
            <AdminControlBar />
          </div>
        )}

        {/* Retention / Release Phase Takeover */}
        {(room.status === "RETENTION" || room.status === "RELEASE") && (
          <div className="mt-4">
            <RetentionReleasePanel />
          </div>
        )}

        {/* Main Asymmetric Live Stage */}
        {room.status !== "RETENTION" && room.status !== "RELEASE" && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_370px]">
            {/* Left Primary Stage */}
            <div className="space-y-4">
              {/* Active Lot Broadcast Card */}
              <div
                className="glass-panel relative overflow-hidden rounded-3xl p-5 transition-colors duration-300 md:p-7"
                style={{
                  borderColor: leadingTeam ? hexToRgba(accentColor, 0.55) : "rgba(255,255,255,0.09)",
                  boxShadow: leadingTeam
                    ? `inset 0 1px 0 rgba(255,255,255,0.12), 0 24px 60px -24px ${hexToRgba(accentColor, 0.45)}`
                    : undefined,
                }}
              >
                {!player ? (
                  <div className="flex min-h-[380px] flex-col items-center justify-center text-center">
                    {room.status === "LOBBY" && !myTeam ? (
                      <div className="w-full">
                        <p className="font-display text-xs font-bold uppercase tracking-[0.2em] text-brass-300">
                          Ready on the Podium
                        </p>
                        <h2 className="mt-1.5 font-display text-2xl font-bold text-white md:text-3xl">
                          Pick Your Franchise
                        </h2>
                        <div className="mt-3 h-[300px] w-full sm:h-[340px]">
                          <CircularCarousel
                            preset="orbit"
                            intro="rise"
                            cardWidth={142}
                            aspectRatio={0.92}
                            gap={22}
                            speed={13}
                            captions
                            logoMode
                            items={room.teams.map((t) => ({
                              id: t.teamId,
                              src: t.logoUrl,
                              title: t.name,
                              shortCode: t.shortCode,
                              subtitle: `${formatCurrency(t.purseRemainingLakhs)} · ${t.claimed ? `Taken by ${t.ownerName}` : "Click to claim"}`,
                              accent: t.primaryColor,
                              badge: t.claimed ? "TAKEN" : "OPEN",
                            }))}
                            onItemClick={(item) => {
                              const target = room.teams.find((x) => x.teamId === item.id);
                              if (target && !target.claimed) {
                                setClaimModalTeamId(target.teamId);
                              } else if (target) {
                                showToast(`${target.shortCode} is already claimed by ${target.ownerName}.`, "info");
                              }
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-brass-400/30 bg-brass-400/10 text-brass-400">
                          <Gavel className="h-8 w-8" />
                        </div>
                        <h2 className="font-display text-2xl font-bold text-white md:text-3xl">
                          {room.status === "LOBBY"
                            ? "Ready on the Podium"
                            : room.queueCount === 0
                              ? "Pool Complete"
                              : "Preparing Next Lot"}
                        </h2>
                        <p className="mt-2 max-w-md text-sm text-slate-400">
                          {room.status === "LOBBY"
                            ? `You're locked in as ${myTeam?.shortCode || "Host"}. Bidding opens once the auctioneer starts.`
                            : room.unsoldPlayerIds.length > 0
                              ? `${room.unsoldPlayerIds.length} unsold player(s) are ready for an Accelerated Final Round, or the admin can conclude the auction.`
                              : "Every player in the pool has been presented. The auctioneer can finalize and launch the Scoring Dashboard."}
                        </p>
                      </>
                    )}
                    {room.status === "LOBBY" && isAdmin && (
                      <button
                        onClick={() =>
                          emitAction("admin_start", { roomId: room.roomId, adminToken: session.adminToken })
                        }
                        className="btn-primary mt-5 px-7 py-3 text-base"
                      >
                        <Gavel className="h-5 w-5" /> Open Bidding Now
                      </button>
                    )}
                  </div>
                ) : (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={player.player_id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{ type: "spring", stiffness: 180, damping: 22 }}
                      className="grid grid-cols-1 gap-6 md:grid-cols-[240px_1fr] xl:grid-cols-[270px_1fr]"
                    >
                      {/* Interactive 3D FlipCard Player Portrait (Front: Photo, Back: Stats) */}
                      <div className="flex flex-col items-center gap-3 md:items-stretch">
                        <div className="relative mx-auto w-[220px] sm:w-[240px] md:w-full">
                          <FlipCard
                            key={player.player_id}
                            width="100%"
                            height={325}
                            radius={20}
                            axis="y"
                            flipOnClick
                            draggable
                            tilt
                            tiltMax={11}
                            glare
                            glareOpacity={0.22}
                            hoverScale={1.02}
                            perspective={1100}
                            stiffness={170}
                            damping={20}
                            background="#0c1019"
                            shadow
                            shadowColor={leadingTeam ? accentColor : "#000000"}
                            shadowOpacity={leadingTeam ? 0.5 : 0.45}
                            ariaLabel={`Flip ${player.name} card to view stats`}
                            front={
                              <div className="relative h-full w-full">
                                <PlayerPhoto
                                  src={player.image_url}
                                  alt={player.name}
                                  accentColor={leadingTeam ? accentColor : null}
                                  priority
                                  className="h-full w-full"
                                />
                                <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
                                  <span className="rounded-lg bg-stadium-950/85 px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                                    {player.role}
                                  </span>
                                  {player.is_overseas && (
                                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/90 px-2 py-1 text-[10px] font-bold uppercase text-stadium-950">
                                      <Globe className="h-3 w-3" /> OS
                                    </span>
                                  )}
                                </div>
                                <div className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-stadium-950/75 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
                                  <RotateCw className="h-3 w-3 text-brass-400" />
                                  Stats
                                </div>
                              </div>
                            }
                            back={
                              <div
                                className="flex h-full w-full flex-col justify-between p-4"
                                style={{
                                  background: `radial-gradient(90% 70% at 15% 0%, ${hexToRgba(accentColor, 0.28)} 0%, #0b0f18 65%)`,
                                }}
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="rounded-md bg-white/10 px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-brass-300">
                                      {player.role}
                                      {player.bowling_type !== "NONE" ? ` · ${player.bowling_type}` : ""}
                                    </span>
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                      2018&ndash;2026
                                    </span>
                                  </div>
                                  <h3 className="mt-2 truncate font-display text-lg font-extrabold text-white">
                                    {player.name}
                                  </h3>
                                  <p className="text-[11px] text-slate-400">
                                    {player.country} &middot; Base {formatCurrency(player.base_price_lakh)}
                                  </p>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {[
                                    ["Matches", player.stats?.matches ?? 0],
                                    ["Runs", player.stats?.runs ?? 0],
                                    ["Strike Rate", player.stats?.strike_rate ?? 0],
                                    ["Wickets", player.stats?.wickets ?? 0],
                                    ["Economy", player.stats?.economy ?? 0],
                                    ["BAT / BWL", `${player.batting_rating} / ${player.bowling_rating}`],
                                  ].map(([label, val]) => (
                                    <div
                                      key={label}
                                      className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-2"
                                    >
                                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                        {label}
                                      </p>
                                      <p className="mt-0.5 font-mono text-sm font-extrabold text-white tabular-nums">
                                        {val}
                                      </p>
                                    </div>
                                  ))}
                                </div>

                                <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[10px] font-semibold text-slate-400">
                                  <span>{player.previous_team_id ? `Prev: ${player.previous_team_id}` : player.set}</span>
                                  <span className="inline-flex items-center gap-1 text-brass-300">
                                    <RotateCw className="h-3 w-3" /> Photo
                                  </span>
                                </div>
                              </div>
                            }
                          />
                          {/* Keep Watchlist Star outside FlipCard so clicking it doesn't flip */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWatchlistPlayer(player.player_id, player.base_price_lakh * 2, "");
                            }}
                            className={`absolute top-3 right-3 z-10 rounded-xl p-2 backdrop-blur-sm transition ${
                              isStarred
                                ? "bg-brass-400 text-stadium-950"
                                : "bg-stadium-950/75 text-slate-200 hover:bg-stadium-950"
                            }`}
                            aria-label="Toggle watchlist"
                          >
                            <Star className="h-4 w-4" fill={isStarred ? "currentColor" : "none"} />
                          </button>
                        </div>

                        <p className="text-center text-[10px] font-medium text-slate-500">
                          Tap or drag card to flip for stats
                        </p>

                        {maxWatchBid > 0 && (
                          <div className="w-full rounded-xl border border-brass-400/30 bg-brass-400/10 px-3 py-2 text-xs text-brass-200">
                            Max Bid Target:{" "}
                            <span className="font-mono font-bold">{formatCurrency(maxWatchBid)}</span>
                          </div>
                        )}
                      </div>

                      {/* Player Details & Live Bidding Controls */}
                      <div className="flex flex-col justify-between">
                        <div>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-display text-[11px] font-bold uppercase tracking-[0.14em]"
                                  style={{
                                    backgroundColor:
                                      lot.phase === "GOING_TWICE"
                                        ? "rgba(239,68,68,0.2)"
                                        : lot.phase === "GOING_ONCE"
                                          ? "rgba(245,158,11,0.2)"
                                          : lot.phase === "RTM_WAIT"
                                            ? "rgba(56,189,248,0.2)"
                                            : "rgba(255, 255, 255,0.16)",
                                    color:
                                      lot.phase === "GOING_TWICE"
                                        ? "#fca5a5"
                                        : lot.phase === "GOING_ONCE"
                                          ? "#fcd34d"
                                          : lot.phase === "RTM_WAIT"
                                            ? "#7dd3fc"
                                            : "#ffffff",
                                  }}
                                >
                                  {room.roundType === "ACCELERATED" && <Zap className="h-3 w-3" />}
                                  {phaseLabel}
                                </span>
                                <span className="text-xs font-medium text-slate-400">{player.set}</span>
                              </div>

                              <h2 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight text-white md:text-4xl">
                                {player.name}
                              </h2>

                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                                {player.flag_url ? (
                                  <img
                                    src={player.flag_url}
                                    alt={player.country}
                                    className="h-4 w-6 rounded-sm object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = "none";
                                    }}
                                  />
                                ) : (
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                                    {getCountryCode(player.country)}
                                  </span>
                                )}
                                <span>{player.country}</span>
                                <span className="text-slate-600">&bull;</span>
                                <span>{roleLabel(player.role)}</span>
                                {player.bowling_type !== "NONE" && (
                                  <>
                                    <span className="text-slate-600">&bull;</span>
                                    <span className="font-semibold text-slate-200">{player.bowling_type}</span>
                                  </>
                                )}
                                {room.rtmEnabled && player.previous_team_id && (
                                  <>
                                    <span className="text-slate-600">&bull;</span>
                                    <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                      <Shield className="h-3 w-3" /> Prev: {player.previous_team_id}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <TimerRing
                              seconds={lot.timerSeconds}
                              maxSeconds={
                                lot.phase === "RTM_WAIT"
                                  ? room.rules?.timer?.rtm_seconds || 15
                                  : lot.bidCount > 0
                                    ? room.timerConfig?.resetSeconds || 10
                                    : room.timerConfig?.initialSeconds || 15
                              }
                              phase={lot.phase}
                              paused={room.paused}
                              size={96}
                            />
                          </div>

                          {/* Concise Lot Summary Strip (Full 2018-2026 stats live on FlipCard back) */}
                          <div className="mt-5 grid grid-cols-2 gap-2.5 border-y border-white/[0.08] py-3.5 sm:grid-cols-4">
                            <div className="rounded-xl bg-white/[0.03] px-3 py-2">
                              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                                Base Price
                              </p>
                              <p className="mt-0.5 font-mono text-sm font-bold text-brass-300 tabular-nums">
                                {formatCurrency(lot.basePriceLakhs)}
                              </p>
                            </div>
                            <div className="rounded-xl bg-white/[0.03] px-3 py-2">
                              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                                Pool Set
                              </p>
                              <p className="mt-0.5 truncate text-xs font-bold text-slate-100">
                                {player.set}
                              </p>
                            </div>
                            <div className="rounded-xl bg-white/[0.03] px-3 py-2">
                              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                                {room.rtmEnabled ? "RTM / Prev" : "Prev Team"}
                              </p>
                              <p className="mt-0.5 font-display text-xs font-bold text-sky-300">
                                {player.previous_team_id || "New Entry"}
                              </p>
                            </div>
                            <div className="rounded-xl bg-white/[0.03] px-3 py-2">
                              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                                Total Bids
                              </p>
                              <p className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                                {lot.bidCount}
                              </p>
                            </div>
                          </div>

                          {/* Current Bid Callout */}
                          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-stadium-950/60 p-4">
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                                {leadingTeam ? "Current Highest Bid" : "Opening Base Price"}
                              </p>
                              <motion.p
                                key={lot.currentBidLakhs}
                                initial={{ scale: 1.08, y: -4 }}
                                animate={{ scale: 1, y: 0 }}
                                transition={{ type: "spring", stiffness: 280, damping: 18 }}
                                className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-white md:text-4xl"
                              >
                                {formatCurrency(lot.currentBidLakhs)}
                              </motion.p>
                              <p className="mt-0.5 text-xs text-slate-400">
                                Base: {formatCurrency(lot.basePriceLakhs)} &middot; {lot.bidCount} bid
                                {lot.bidCount === 1 ? "" : "s"}
                              </p>
                            </div>

                            <div className="text-right">
                              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                                {leadingTeam ? "Leading Franchise" : "Awaiting Opening Bid"}
                              </p>
                              {leadingTeam ? (
                                <TeamBadge team={leadingTeam} size="lg" showName />
                              ) : (
                                <span className="inline-flex rounded-full border border-dashed border-white/15 px-4 py-1.5 text-xs font-medium text-slate-400">
                                  No bids yet
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Interactive Bid Action */}
                        <div className="mt-5 space-y-2.5">
                          <motion.button
                            whileTap={!bidDisabledReason ? { scale: 0.985 } : undefined}
                            disabled={Boolean(bidDisabledReason) || bidding}
                            onClick={handlePlaceBid}
                            className="flex w-full items-center justify-between rounded-2xl px-6 py-4 font-display text-lg font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45"
                            style={{
                              backgroundColor: myTeam?.primaryColor || "#f5f5f5",
                              color: "#07090f",
                              boxShadow: !bidDisabledReason
                                ? `0 14px 36px -12px ${hexToRgba(myTeam?.primaryColor || "#f5f5f5", 0.65)}`
                                : "none",
                            }}
                          >
                            <span className="inline-flex items-center gap-2.5">
                              <Gavel className="h-5 w-5" />
                              {myTeam ? `Raise Paddle · ${myTeam.shortCode}` : "Raise Paddle"}
                            </span>
                            <span className="font-mono text-xl tabular-nums">
                              {formatCurrency(nextBid)}
                              {lot.currentBidderTeamId && lot.bidIncrementLakhs > 0 && (
                                <span className="ml-2 text-xs font-semibold opacity-75">
                                  (+{formatCurrency(lot.bidIncrementLakhs)})
                                </span>
                              )}
                            </span>
                          </motion.button>
                          {bidDisabledReason && (
                            <p className="text-center text-xs font-medium text-slate-400">{bidDisabledReason}</p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                )}
              </div>

              {/* Full-Width Inline Live Chat */}
              <LiveChatPanel />
            </div>

            {/* Right Rail: Up Next + Franchises / Purses / Claim */}
            <aside className="space-y-3">
              {/* Up Next Preview Card */}
              <div className="glass-subtle rounded-2xl p-3.5">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Up Next
                </h3>
                {room.nextPlayer ? (
                  <div className="mt-2 flex items-center gap-3">
                    <PlayerPhoto
                      src={room.nextPlayer.image_url}
                      alt={room.nextPlayer.name}
                      className="h-12 w-11 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-bold text-white">
                        {room.nextPlayer.name}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {room.nextPlayer.role} &middot; {room.nextPlayer.country}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] font-semibold text-brass-300 tabular-nums">
                        Base {formatCurrency(room.nextPlayer.base_price_lakh)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">End of current queue.</p>
                )}
              </div>

              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                  Franchises &amp; Purses
                </h3>
                {myTeam ? (
                  <span className="text-[11px] font-semibold text-brass-300">
                    Playing as {myTeam.shortCode}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">Claim a team below</span>
                )}
              </div>

              {!myTeam && (
                <div className="glass-subtle rounded-2xl border border-brass-400/25 p-3">
                  <p className="text-xs font-semibold text-brass-200">Want to bid live?</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Expand any unclaimed franchise and hit &ldquo;Claim&rdquo; to take control of its paddle.
                  </p>
                </div>
              )}

              <div className="lg:max-h-[72vh] lg:overflow-y-auto lg:pr-1">
                <SquadPanel
                  teams={room.teams}
                  currentBidderTeamId={lot?.currentBidderTeamId}
                  myTeamId={myTeam?.teamId}
                  showClaimButtons={!myTeam}
                  onClaimTeam={(tid) => setClaimModalTeamId(tid)}
                />
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Claim Franchise Modal */}
      <AnimatePresence>
        {claimModalTeamId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-sm"
          >
            <motion.form
              onSubmit={handleConfirmClaim}
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="glass-panel w-full max-w-sm rounded-3xl p-6"
            >
              <h3 className="font-display text-xl font-bold text-white">Claim {claimModalTeamId}</h3>
              <p className="mt-1 text-xs text-slate-400">Enter your owner display name shown on the live table.</p>
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Owner Name</label>
                <input
                  autoFocus
                  type="text"
                  maxLength={28}
                  value={ownerNameInput}
                  onChange={(e) => setOwnerNameInput(e.target.value)}
                  placeholder="e.g. Rohan Sharma"
                  className="input-field"
                />
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setClaimModalTeamId(null)} className="btn-ghost">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Confirm Seat
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky thumb-friendly mobile Bid Bar */}
      {player && room.status === "LIVE" && ["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(lot?.phase) && (
        <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-white/15 bg-stadium-950 px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 shrink-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {lot.timerSeconds}s &middot; {leadingTeam ? leadingTeam.shortCode : "BASE"}
              </p>
              <p className="font-mono text-lg font-extrabold leading-tight text-white tabular-nums">
                {formatCurrency(lot.currentBidLakhs)}
              </p>
            </div>
            <button
              disabled={Boolean(bidDisabledReason) || bidding}
              onClick={handlePlaceBid}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-display text-sm font-extrabold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                backgroundColor: myTeam?.primaryColor || "#f5f5f5",
                color: "#07090f",
              }}
            >
              <Gavel className="h-4 w-4" />
              {bidDisabledReason
                ? myTeam
                  ? bidDisabledReason
                  : "Claim Team"
                : `Bid ${formatCurrency(nextBid)}`}
            </button>
          </div>
        </div>
      )}

      <AuctionQueueDrawer open={queueOpen} onClose={() => setQueueOpen(false)} />
      <WatchlistDrawer open={watchlistOpen} onClose={() => setWatchlistOpen(false)} />
      <LiveChatDrawer
        open={chatOpen}
        onClose={() => {
          setChatOpen(false);
          setChatDrawerOpen(false);
        }}
      />
      <RtmPromptModal />
      <HammerOverlay banner={room.lastBanner} />
    </div>
  );
}
