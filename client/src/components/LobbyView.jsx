import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Globe, Lock } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import CometDial from "./CometDial.jsx";
import SlideCommit from "./SlideCommit.jsx";
import Crosshair from "./Crosshair.jsx";
import SpecularButton from "./SpecularButton.jsx";

export function LobbyView({ onEnterRoom }) {
  const { meta, createRoom, joinRoom, connected } = useAuction();
  const [tab, setTab] = useState("CREATE"); // CREATE | JOIN
  const [name, setName] = useState("IPL 2027 Mega Auction");
  const [adminName, setAdminName] = useState("Auctioneer");
  const [mode, setMode] = useState("MEGA"); // MEGA | MINI
  const [visibility, setVisibility] = useState("PUBLIC"); // PUBLIC | PRIVATE
  const [bidTimerSeconds, setBidTimerSeconds] = useState(15); // 5..15
  const [retentionsEnabled, setRetentionsEnabled] = useState(true);
  const [rtmEnabled, setRtmEnabled] = useState(true);
  const [releasePhaseEnabled, setReleasePhaseEnabled] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [rooms, setRooms] = useState([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const createdRoomIdRef = useRef(null);
  const joinedRoomIdRef = useRef(null);
  const createCardRef = useRef(null);

  // Enforce IPL rules automatically when mode or retentions toggle changes
  const effectiveRetentions = mode === "MINI" ? true : retentionsEnabled;
  const effectiveRtm = mode === "MEGA" && retentionsEnabled ? rtmEnabled : false;

  useEffect(() => {
    fetch("/api/rooms")
      .then((r) => r.json())
      .then((d) => setRooms(d.rooms || []))
      .catch(() => {});
  }, []);

  const performCreateRoom = async () => {
    setFormError("");
    if (!name.trim()) {
      const msg = "Please enter a room title before creating.";
      setFormError(msg);
      throw new Error(msg);
    }
    setBusy(true);
    createdRoomIdRef.current = null;
    try {
      const res = await createRoom({
        name: name.trim(),
        adminName,
        mode,
        visibility,
        bidTimerSeconds,
        retentionsEnabled: effectiveRetentions,
        retentionType: mode === "MINI" ? "AUTO" : "CUSTOM",
        rtmEnabled: effectiveRtm,
        releasePhaseEnabled: mode === "MINI" ? releasePhaseEnabled : false,
        teamIds: (meta.teams || []).map((t) => t.team_id),
      });
      if (res?.ok && res.room?.roomId) {
        createdRoomIdRef.current = res.room.roomId;
        return res.room.roomId;
      }
      const msg = res?.error || "Could not create room. Check that the backend server is running.";
      setFormError(msg);
      throw new Error(msg);
    } catch (err) {
      const msg = err?.message || "Could not create room. Check that the backend server is running.";
      setFormError(msg);
      throw new Error(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const roomId = await performCreateRoom();
      if (roomId) onEnterRoom(roomId);
    } catch {
      // formError already populated
    }
  };

  const performJoinRoom = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      const msg = "Please enter a room code first.";
      setFormError(msg);
      throw new Error(msg);
    }
    setFormError("");
    setBusy(true);
    joinedRoomIdRef.current = null;
    try {
      const res = await joinRoom(code);
      if (res?.ok) {
        joinedRoomIdRef.current = code;
        return code;
      }
      const msg = res?.error || "Could not join room.";
      setFormError(msg);
      throw new Error(msg);
    } catch (err) {
      const msg = err?.message || "Could not join room.";
      setFormError(msg);
      throw new Error(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    try {
      const code = await performJoinRoom();
      if (code) onEnterRoom(code);
    } catch {
      // formError already populated
    }
  };

  return (
    <div className="min-h-[100dvh] stadium-bg">
      <div className="mx-auto grid min-h-[100dvh] max-w-[1200px] grid-cols-1 content-center gap-6 px-4 py-6 md:gap-10 md:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:py-10">
        {/* Compact Brand Header shown FIRST on mobile only */}
        <div className="flex items-center gap-3 lg:hidden">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-2xl border border-white/25 bg-white">
            <img src="/logo.jpg" alt="IPL Auction Studio" className="h-full w-full object-cover" />
          </div>
          <div>
            <p className="font-display text-lg font-extrabold leading-tight tracking-tight text-white">
              IPL Auction Studio
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Live Multiplayer Auction
            </p>
          </div>
        </div>

        {/* Left Interactive Brand & Live Tables Column */}
        <div className="order-3 space-y-6 lg:order-1">
          <div className="hidden items-center gap-3 lg:flex">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-white/25 bg-white">
              <img src="/logo.jpg" alt="IPL Auction Studio" className="h-full w-full object-cover" />
            </div>
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight text-white">IPL Auction Studio</p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                Live Multiplayer Auction
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-3xl font-extrabold leading-[1.06] tracking-tight text-white sm:text-4xl lg:text-5xl">
              Host live IPL bidding in real time.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-400 sm:text-base">
              Create a room, share the code, and draft across all 10 franchises.
            </p>
          </div>

          {/* Active Public Rooms Quick-Join */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="font-display text-xs font-bold uppercase tracking-[0.16em] text-white/80">
                Live Public Tables
              </p>
              <span className="font-mono text-[11px] text-slate-500">
                {rooms.length} active
              </span>
            </div>
            {rooms.length > 0 ? (
              <div className="space-y-2">
                {rooms.slice(0, 4).map((r) => (
                  <button
                    key={r.roomId}
                    onClick={async () => {
                      const res = await joinRoom(r.roomId);
                      if (res?.ok) onEnterRoom(r.roomId);
                    }}
                    className="glass-subtle flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left transition hover:border-white/30 hover:bg-white/[0.06]"
                  >
                    <div>
                      <p className="font-display text-sm font-bold text-white">{r.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {r.mode} &middot; {r.status} &middot; {r.soldCount} sold &middot; {r.teamCount} teams
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white">
                      {r.roomId} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="glass-subtle flex items-center justify-between gap-4 rounded-2xl px-4 py-3.5">
                <p className="text-xs text-slate-400">No active public rooms right now.</p>
                <button
                  type="button"
                  onClick={() => setTab("JOIN")}
                  className="shrink-0 font-display text-xs font-bold text-white underline-offset-4 hover:underline"
                >
                  Enter Code
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Setup Card */}
        <motion.div
          ref={createCardRef}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 160, damping: 22 }}
          className="glass-panel relative order-2 overflow-hidden rounded-3xl p-5 md:p-7 lg:order-2"
        >
          <Crosshair
            containerRef={createCardRef}
            color="#ffffff"
            targetEffect="lock"
            thickness={1}
            opacity={0.85}
            smoothing={0.35}
            showCoordinates
          />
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
                  ].map(([key, title, desc, Icon]) => {
                    const active = visibility === key;
                    return (
                      <SpecularButton
                        key={key}
                        type="button"
                        size="sm"
                        radius={16}
                        tint="#ffffff"
                        tintOpacity={active ? 0.14 : 0.03}
                        textColor={active ? "#ffffff" : "#d4d4d4"}
                        lineColor="#ffffff"
                        baseColor={active ? "#a3a3a3" : "#404040"}
                        intensity={active ? 1.15 : 0.9}
                        idleIntensity={active ? 0.85 : 0.25}
                        shineSize={active ? 14 : 10}
                        shineFade={34}
                        thickness={active ? 1.4 : 1.1}
                        glow={active ? 1.1 : 0.7}
                        onClick={() => setVisibility(key)}
                        className="w-full !justify-start !p-3 text-left"
                      >
                        <div className="flex items-start gap-2.5 text-left">
                          <Icon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              active ? "text-white" : "text-slate-400"
                            }`}
                          />
                          <div>
                            <p className="font-display text-sm font-bold leading-tight text-white">{title}</p>
                            <p className="mt-1 text-[11px] font-normal leading-snug text-slate-400">{desc}</p>
                          </div>
                        </div>
                      </SpecularButton>
                    );
                  })}
                </div>
              </div>

              {/* Lot Clock Selector (5s - 15s) using CometDial */}
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-stadium-950/50 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">Lot Clock</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Range: 5s&ndash;15s per player
                  </p>
                  <p className="mt-1.5 inline-flex rounded-lg bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] font-semibold text-brass-300 tabular-nums">
                    Resets to {Math.max(4, Math.min(bidTimerSeconds, 10))}s on bid
                  </p>
                </div>
                <CometDial
                  value={bidTimerSeconds}
                  min={5}
                  max={15}
                  step={1}
                  unit="s"
                  label="Lot Clock"
                  accent="#f5f5f5"
                  ink="#f5f5f5"
                  size={124}
                  sweep={300}
                  thickness={5}
                  onChange={(v) => setBidTimerSeconds(v)}
                />
              </div>

              {/* Format Switch */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Auction Format</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    ["MEGA", "Mega Auction", "Full reset or custom retentions"],
                    ["MINI", "Mini Auction", "2027 squads + release window"],
                  ].map(([key, title, desc]) => {
                    const active = mode === key;
                    return (
                      <SpecularButton
                        key={key}
                        type="button"
                        size="sm"
                        radius={16}
                        tint="#ffffff"
                        tintOpacity={active ? 0.14 : 0.03}
                        textColor={active ? "#ffffff" : "#d4d4d4"}
                        lineColor="#ffffff"
                        baseColor={active ? "#a3a3a3" : "#404040"}
                        intensity={active ? 1.15 : 0.9}
                        idleIntensity={active ? 0.85 : 0.25}
                        shineSize={active ? 14 : 10}
                        shineFade={34}
                        thickness={active ? 1.4 : 1.1}
                        glow={active ? 1.1 : 0.7}
                        onClick={() => setMode(key)}
                        className="w-full !justify-start !p-3.5 text-left"
                      >
                        <div className="text-left">
                          <p className="font-display text-sm font-bold leading-tight text-white">{title}</p>
                          <p className="mt-1 text-[11px] font-normal leading-snug text-slate-400">{desc}</p>
                        </div>
                      </SpecularButton>
                    );
                  })}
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
                    <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-slate-300">
                      <span className="font-semibold text-white">Custom 2.5m Retention Phase</span> — owners pick up to 6 players to retain.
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
                      className="h-5 w-5 rounded accent-brass-400"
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

              <div className="pt-1">
                <SlideCommit
                  label="Slide to create room"
                  doneLabel="Room Created"
                  errorLabel="Could not create room"
                  width="100%"
                  height={56}
                  radius={28}
                  trackColor="#141414"
                  handleColor="#f5f5f5"
                  successColor="#ffffff"
                  dangerColor="#e5484d"
                  disabled={busy}
                  holdMs={700}
                  onConfirm={performCreateRoom}
                  onDone={() => {
                    const id = createdRoomIdRef.current;
                    if (id) {
                      setTimeout(() => onEnterRoom(id), 420);
                    }
                  }}
                />
              </div>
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
              <div className="pt-1">
                <SlideCommit
                  label="Slide to enter room"
                  doneLabel="Room Joined"
                  errorLabel="Could not join room"
                  width="100%"
                  height={56}
                  radius={28}
                  trackColor="#141414"
                  handleColor="#f5f5f5"
                  successColor="#ffffff"
                  dangerColor="#e5484d"
                  disabled={busy || !connected}
                  holdMs={700}
                  onConfirm={performJoinRoom}
                  onDone={() => {
                    const id = joinedRoomIdRef.current;
                    if (id) {
                      setTimeout(() => onEnterRoom(id), 420);
                    }
                  }}
                />
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
