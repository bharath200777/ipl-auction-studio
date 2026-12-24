import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Gavel, Globe, Lock, ShieldCheck, Users, Zap } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";

export function LobbyView({ onEnterRoom }) {
  const { meta, createRoom, joinRoom, connected } = useAuction();
  const [tab, setTab] = useState("CREATE"); // CREATE | JOIN
  const [name, setName] = useState("IPL 2027 Mega Auction");
  const [adminName, setAdminName] = useState("Auctioneer");
  const [mode, setMode] = useState("MEGA"); // MEGA | MINI
  const [visibility, setVisibility] = useState("PUBLIC"); // PUBLIC | PRIVATE
  const [bidTimerSeconds, setBidTimerSeconds] = useState(15); // 5..15
  const [retentionsEnabled, setRetentionsEnabled] = useState(true);
  const [retentionType, setRetentionType] = useState("AUTO"); // AUTO | CUSTOM
  const [rtmEnabled, setRtmEnabled] = useState(true);
  const [releasePhaseEnabled, setReleasePhaseEnabled] = useState(true);
  const [selectedTeamIds, setSelectedTeamIds] = useState([]);
  const [joinCode, setJoinCode] = useState("");
  const [rooms, setRooms] = useState([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Enforce IPL rules automatically when mode or retentions toggle changes
  const effectiveRetentions = mode === "MINI" ? true : retentionsEnabled;
  const effectiveRtm = mode === "MEGA" && retentionsEnabled ? rtmEnabled : false;

  useEffect(() => {
    if (meta.teams?.length && selectedTeamIds.length === 0) {
      setSelectedTeamIds(meta.teams.map((t) => t.team_id));
    }
  }, [meta.teams, selectedTeamIds.length]);

  useEffect(() => {
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((d) => setRooms(d.rooms || []))
      .catch(() => {});
  }, []);

  const toggleTeam = (tid) => {
    setSelectedTeamIds((prev) => {
      if (prev.includes(tid)) {
        return prev.length > 2 ? prev.filter((x) => x !== tid) : prev;
      }
      return [...prev, tid];
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError("");
    setBusy(true);
    try {
      const res = await createRoom({
        name,
        adminName,
        mode,
        visibility,
        bidTimerSeconds,
        retentionsEnabled: effectiveRetentions,
        retentionType: mode === "MINI" ? "AUTO" : retentionType,
        rtmEnabled: effectiveRtm,
        releasePhaseEnabled: mode === "MINI" ? releasePhaseEnabled : false,
        teamIds: selectedTeamIds,
      });
      if (res?.ok && res.room?.roomId) {
        onEnterRoom(res.room.roomId);
      } else {
        setFormError(res?.error || "Could not create room. Check that the backend server is running.");
      }
    } catch (err) {
      setFormError(err?.message || "Could not create room. Check that the backend server is running.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setFormError("");
    setBusy(true);
    try {
      const res = await joinRoom(code);
      if (res?.ok) {
        onEnterRoom(code);
      } else {
        setFormError(res?.error || "Could not join room.");
      }
    } catch (err) {
      setFormError(err?.message || "Could not join room.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] stadium-bg">
      <div className="mx-auto grid max-w-[1380px] grid-cols-1 gap-5 px-4 py-5 md:gap-8 md:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:py-16">
        {/* Compact Brand Header shown FIRST on mobile only */}
        <div className="flex items-center gap-3 lg:hidden">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brass-400/40 bg-brass-400/15 text-brass-400">
            <Gavel className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-lg font-extrabold leading-tight tracking-tight text-white">
              IPL Auction Studio
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Live Multiplayer Broadcast Console
            </p>
          </div>
        </div>

        {/* Left Asymmetric Broadcast Intro */}
        <div className="order-3 space-y-6 lg:order-1 lg:space-y-8 lg:pt-8">
          <div className="hidden items-center gap-3 lg:flex">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brass-400/40 bg-brass-400/15 text-brass-400">
              <Gavel className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-lg font-extrabold tracking-tight text-white">IPL Auction Studio</p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                Server-Authoritative Broadcast Console
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="font-display text-4xl font-extrabold leading-[1.04] tracking-tight text-white md:text-5xl">
              Run live franchise bidding with zero-lag authority.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-400">
              Built for Mega and Mini auction nights with synchronized countdowns, smart IPL bid slabs,
              RTM match windows, custom retentions, OBS overlays, and deterministic Best-XI scoring.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { icon: Zap, title: "Atomic Bidding Engine", desc: "Concurrent clicks serialized cleanly on the server." },
              { icon: ShieldCheck, title: "Mega, Mini & RTM Rules", desc: "Automatic purse slabs, squad caps, and RTM locks." },
              { icon: Users, title: "Projector & OBS Ready", desc: "Dedicated read-only TV and transparent overlay routes." },
              { icon: Gavel, title: "Algorithmic Best-XI", desc: "Instant leaderboard, pitch view, superlatives & exports." },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="glass-subtle rounded-2xl p-4">
                  <Icon className="h-5 w-5 text-brass-400" strokeWidth={1.75} />
                  <h3 className="mt-2.5 font-display text-sm font-bold text-white">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Active Rooms Quick-Join */}
          {rooms.length > 0 && (
            <div className="space-y-2.5">
              <p className="font-display text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                Active Rooms on Server
              </p>
              <div className="space-y-2">
                {rooms.slice(0, 4).map((r) => (
                  <button
                    key={r.roomId}
                    onClick={async () => {
                      const res = await joinRoom(r.roomId);
                      if (res?.ok) onEnterRoom(r.roomId);
                    }}
                    className="glass-subtle flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition hover:border-brass-400/40"
                  >
                    <div>
                      <p className="font-display text-sm font-bold text-white">{r.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {r.mode} &middot; {r.status} &middot; {r.soldCount} sold &middot; {r.teamCount} teams
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-brass-300">
                      {r.roomId} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Setup Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 160, damping: 22 }}
          className="glass-panel order-2 rounded-3xl p-5 md:p-7 lg:order-2"
        >
          <div className="mb-5 flex items-center justify-between">
            <div className="grid w-full grid-cols-2 gap-1.5 rounded-xl bg-stadium-950/75 p-1">
              <button
                type="button"
                onClick={() => setTab("CREATE")}
                className={`rounded-lg py-2 font-display text-sm font-bold transition ${
                  tab === "CREATE" ? "bg-brass-400 text-stadium-950" : "text-slate-400 hover:text-white"
                }`}
              >
                Create Room
              </button>
              <button
                type="button"
                onClick={() => setTab("JOIN")}
                className={`rounded-lg py-2 font-display text-sm font-bold transition ${
                  tab === "JOIN" ? "bg-brass-400 text-stadium-950" : "text-slate-400 hover:text-white"
                }`}
              >
                Join Room
              </button>
            </div>
          </div>

          {!connected && (
            <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              Backend server offline. Run <span className="font-mono font-bold">npm start</span> (or{" "}
              <span className="font-mono font-bold">npm run dev:server</span>) and open{" "}
              <span className="font-mono font-bold">http://localhost:4000</span>.
            </div>
          )}

          {formError && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {formError}
            </div>
          )}

          {tab === "CREATE" ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">Room Title</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="input-field"
                    placeholder="Weekend IPL Mega"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">Auctioneer Name</label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    className="input-field"
                    placeholder="Host name"
                  />
                </div>
              </div>

              {/* Room Visibility */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Room Visibility</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    ["PUBLIC", "Public Room", "Listed in lobby for anyone to join", Globe],
                    ["PRIVATE", "Private Room", "Hidden — join only via link or code", Lock],
                  ].map(([key, title, desc, Icon]) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setVisibility(key)}
                      className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                        visibility === key
                          ? "border-brass-400/60 bg-brass-400/12"
                          : "border-white/10 bg-white/[0.025] hover:border-white/20"
                      }`}
                    >
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          visibility === key ? "text-brass-300" : "text-slate-400"
                        }`}
                      />
                      <div>
                        <p className="font-display text-sm font-bold text-white">{title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Bid Timer Selector (5s - 15s) */}
              <div className="rounded-2xl border border-white/10 bg-stadium-950/50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Bidding Countdown Timer</p>
                    <p className="text-[11px] text-slate-400">
                      Per-lot timer (resets to {Math.max(4, Math.min(bidTimerSeconds, 10))}s on each new bid)
                    </p>
                  </div>
                  <span className="rounded-xl border border-brass-400/40 bg-brass-400/15 px-3 py-1 font-mono text-base font-extrabold text-brass-300 tabular-nums">
                    {bidTimerSeconds}s
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <span className="font-mono text-[11px] text-slate-500">5s</span>
                  <input
                    type="range"
                    min={5}
                    max={15}
                    step={1}
                    value={bidTimerSeconds}
                    onChange={(e) => setBidTimerSeconds(Number(e.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-brass-400"
                  />
                  <span className="font-mono text-[11px] text-slate-500">15s</span>
                </div>
              </div>

              {/* Format Switch */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Auction Format</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    ["MEGA", "Mega Auction", "Full reset or custom retentions"],
                    ["MINI", "Mini Auction", "2027 squads + release window"],
                  ].map(([key, title, desc]) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setMode(key)}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        mode === key
                          ? "border-brass-400/60 bg-brass-400/12"
                          : "border-white/10 bg-white/[0.025] hover:border-white/20"
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-white">{title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Mega Retentions + RTM */}
              {mode === "MEGA" ? (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-stadium-950/50 p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Retentions</p>
                      <p className="text-[11px] text-slate-400">
                        {retentionsEnabled
                          ? "Keep franchise cores & deduct retention slabs."
                          : "Full Reset: 0 players & ₹120 Cr equal purse."}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={retentionsEnabled}
                      onChange={(e) => setRetentionsEnabled(e.target.checked)}
                      className="h-5 w-5 rounded accent-brass-400"
                    />
                  </label>

                  {retentionsEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {[
                        ["AUTO", "Auto / 2027 Real"],
                        ["CUSTOM", "Custom 2.5m Phase"],
                      ].map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setRetentionType(k)}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            retentionType === k
                              ? "border-brass-400/60 bg-brass-400/15 text-brass-200"
                              : "border-white/10 bg-white/[0.03] text-slate-300"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}

                  <label
                    className={`flex items-center justify-between gap-3 border-t border-white/[0.08] pt-3 ${
                      !retentionsEnabled ? "cursor-not-allowed opacity-45" : "cursor-pointer"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">RTM (Right to Match)</p>
                      <p className="text-[11px] text-slate-400">
                        {!retentionsEnabled
                          ? "Disabled automatically on Full Reset."
                          : "Allows previous franchise to match the winning bid."}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!retentionsEnabled}
                      checked={effectiveRtm}
                      onChange={(e) => setRtmEnabled(e.target.checked)}
                      className="h-5 w-5 rounded accent-sky-400"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-white/10 bg-stadium-950/50 p-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Optional 2-Min Release Phase</p>
                      <p className="text-[11px] text-slate-400">
                        Owners can release players back to the pool to reclaim purse.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={releasePhaseEnabled}
                      onChange={(e) => setReleasePhaseEnabled(e.target.checked)}
                      className="h-5 w-5 rounded accent-brass-400"
                    />
                  </label>
                  <p className="text-[11px] text-slate-500">RTM is automatically disabled for Mini Auctions.</p>
                </div>
              )}

              {/* Participating Franchises */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">
                    Franchises ({selectedTeamIds.length}/10)
                  </label>
                  <button
                    type="button"
                    onClick={() => setSelectedTeamIds((meta.teams || []).map((t) => t.team_id))}
                    className="text-[11px] font-semibold text-brass-400 hover:text-brass-300"
                  >
                    Select All
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(meta.teams || []).map((t) => {
                    const active = selectedTeamIds.includes(t.team_id);
                    return (
                      <button
                        type="button"
                        key={t.team_id}
                        onClick={() => toggleTeam(t.team_id)}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                          active
                            ? "border-white/25 bg-white/[0.1] text-white"
                            : "border-white/[0.06] bg-white/[0.02] text-slate-500"
                        }`}
                      >
                        <img src={t.logo_url} alt={t.short_code} className="h-4 w-4 rounded-full" />
                        {t.short_code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button type="submit" disabled={busy} className="btn-primary w-full py-3.5 text-base">
                {busy ? "Creating Room..." : "Create Auction Room"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">6-Character Room Code</label>
                <input
                  type="text"
                  required
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A7K9P2"
                  className="input-field text-center font-mono text-xl font-bold uppercase tracking-[0.22em]"
                />
                <p className="mt-1.5 text-xs text-slate-400">
                  Once inside, claim any open franchise to start bidding or watch as a spectator.
                </p>
              </div>
              <button type="submit" disabled={busy || !connected} className="btn-primary w-full py-3.5 text-base">
                {busy ? "Joining..." : "Enter Auction Room"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
