import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { broadcastAudio } from "../lib/sound.js";

const AuctionContext = createContext(null);

const SESSION_KEY_PREFIX = "ipl_auction_session_";
const WATCHLIST_KEY_PREFIX = "ipl_auction_watchlist_";

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function AuctionProvider({ children }) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [meta, setMeta] = useState({ players: [], teams: [], rules: null });
  const [room, setRoom] = useState(null);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [session, setSession] = useState({ adminToken: null, teamId: null, ownerToken: null, ownerName: null });
  const [toast, setToast] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [watchlist, setWatchlist] = useState({}); // { [playerId]: { maxBidLakhs, note } }
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const chatOpenRef = useRef(false);
  const toastTimerRef = useRef(null);
  const prevTimerRef = useRef(null);
  const activeRoomIdRef = useRef(null);

  const setChatDrawerOpen = useCallback((isOpen) => {
    chatOpenRef.current = isOpen;
    if (isOpen) setUnreadChatCount(0);
  }, []);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  const showToast = useCallback((message, tone = "info") => {
    setToast({ message, tone, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    broadcastAudio.muted = !soundEnabled;
  }, [soundEnabled]);

  // Fetch static metadata (players, teams, rules) once
  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((data) => {
        if (data?.players) setMeta(data);
      })
      .catch(() => {});
  }, []);

  // Connect Socket.io once (never tear down when switching rooms)
  useEffect(() => {
    const socket = io(window.location.origin, {
      transports: ["websocket", "polling"],
      reconnectionDelay: 600,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      const rid = activeRoomIdRef.current;
      if (rid) {
        socket.emit("join_room", { roomId: rid }, (res) => {
          if (res?.ok && res.room) setRoom(res.room);
        });
      }
    });
    socket.on("disconnect", () => setConnected(false));

    socket.on("room_state", (snapshot) => {
      setRoom(() => {
        // Subtle countdown tick in last 5 seconds
        const secs = snapshot?.currentLot?.timerSeconds;
        const phase = snapshot?.currentLot?.phase;
        if (
          snapshot?.status === "LIVE" &&
          !snapshot?.paused &&
          ["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(phase) &&
          typeof secs === "number" &&
          secs <= 5 &&
          secs > 0 &&
          secs !== prevTimerRef.current
        ) {
          prevTimerRef.current = secs;
          broadcastAudio.playTick();
        }
        return snapshot;
      });
    });

    socket.on("bid_placed", () => {
      broadcastAudio.playBid();
    });

    socket.on("hammer_drop", (banner) => {
      if (banner?.type === "SOLD" || banner?.type === "RTM") broadcastAudio.playSold();
      else broadcastAudio.playUnsold();
    });

    socket.on("rtm_prompt", () => {
      broadcastAudio.playRtm();
    });

    socket.on("chat_message", (msg) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const existing = prev.chatMessages || [];
        if (existing.some((m) => m.id === msg.id)) return prev;
        return { ...prev, chatMessages: [...existing, msg].slice(-120) };
      });
      if (!chatOpenRef.current) {
        setUnreadChatCount((c) => c + 1);
      }
    });

    socket.on("auction_ended", (payload) => {
      if (payload?.results) {
        showToast("Auction concluded! Results are now live.", "success");
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [showToast]);

  // Load private watchlist whenever room or team changes
  useEffect(() => {
    if (!activeRoomId) {
      setWatchlist({});
      return;
    }
    const key = `${WATCHLIST_KEY_PREFIX}${activeRoomId}_${session.teamId || "guest"}`;
    setWatchlist(readJsonStorage(key, {}));
  }, [activeRoomId, session.teamId]);

  const saveWatchlist = useCallback(
    (next) => {
      setWatchlist(next);
      if (activeRoomId) {
        const key = `${WATCHLIST_KEY_PREFIX}${activeRoomId}_${session.teamId || "guest"}`;
        localStorage.setItem(key, JSON.stringify(next));
      }
    },
    [activeRoomId, session.teamId]
  );

  const toggleWatchlistPlayer = useCallback(
    (playerId, maxBidLakhs = 0, note = "") => {
      const next = { ...watchlist };
      if (next[playerId]) {
        delete next[playerId];
      } else {
        next[playerId] = { maxBidLakhs, note };
      }
      saveWatchlist(next);
    },
    [watchlist, saveWatchlist]
  );

  const updateWatchlistNote = useCallback(
    (playerId, patch) => {
      const next = {
        ...watchlist,
        [playerId]: { ...(watchlist[playerId] || { maxBidLakhs: 0, note: "" }), ...patch },
      };
      saveWatchlist(next);
    },
    [watchlist, saveWatchlist]
  );

  const persistSession = useCallback((roomId, nextSession) => {
    setSession(nextSession);
    if (roomId) {
      localStorage.setItem(`${SESSION_KEY_PREFIX}${roomId.toUpperCase()}`, JSON.stringify(nextSession));
    }
  }, []);

  const joinRoom = useCallback(
    async (roomId, overrideSession = null) => {
      const normalized = String(roomId || "").toUpperCase();
      setActiveRoomId(normalized);
      activeRoomIdRef.current = normalized;
      const saved = overrideSession || readJsonStorage(`${SESSION_KEY_PREFIX}${normalized}`, {});
      setSession({
        adminToken: saved.adminToken || null,
        teamId: saved.teamId || null,
        ownerToken: saved.ownerToken || null,
        ownerName: saved.ownerName || null,
      });

      const sock = socketRef.current;
      if (sock && sock.connected) {
        return new Promise((resolve) => {
          sock.emit("join_room", { roomId: normalized }, (res) => {
            if (res?.ok && res.room) {
              setRoom(res.room);
            } else {
              setRoom(null);
              showToast(res?.error || "Room not found.", "error");
            }
            resolve(res || { ok: false, error: "Could not join room." });
          });
        });
      }

      // Fallback via REST if socket is still connecting
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(normalized)}`);
        const data = await res.json();
        if (!res.ok || !data?.ok || !data.room) {
          const msg = data?.error || "Room not found.";
          setRoom(null);
          showToast(msg, "error");
          return { ok: false, error: msg };
        }
        setRoom(data.room);
        return { ok: true, room: data.room };
      } catch {
        const msg = "Cannot reach auction server. Start it with `npm start` or `npm run dev:server`.";
        showToast(msg, "error");
        return { ok: false, error: msg };
      }
    },
    [showToast]
  );

  const emitAction = useCallback(
    (event, payload = {}) => {
      return new Promise((resolve) => {
        const sock = socketRef.current;
        if (!sock || !connected) {
          const err = { ok: false, error: "Disconnected from auction server. Reconnecting..." };
          showToast(err.error, "error");
          resolve(err);
          return;
        }
        sock.emit(event, payload, (res) => {
          if (res && !res.ok && res.error && res.code !== "ACTIVE_LOT" && res.code !== "BELOW_MIN_SQUAD") {
            showToast(res.error, "error");
          }
          resolve(res || { ok: false });
        });
      });
    },
    [connected, showToast]
  );

  const createRoom = useCallback(
    async (options) => {
      try {
        const res = await fetch("/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options),
        });

        let data = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }

        if (!res.ok || !data?.ok || !data?.room) {
          const msg =
            data?.error ||
            `Server error (${res.status}). Make sure the backend server is running on port 4000.`;
          showToast(msg, "error");
          return { ok: false, error: msg };
        }

        const nextSess = {
          adminToken: data.adminToken,
          teamId: null,
          ownerToken: null,
          ownerName: options.adminName || "Auctioneer",
        };
        const roomId = data.room.roomId.toUpperCase();
        persistSession(roomId, nextSess);
        setActiveRoomId(roomId);
        activeRoomIdRef.current = roomId;
        setRoom(data.room);

        // Subscribe socket to room broadcasts immediately
        const sock = socketRef.current;
        if (sock && sock.connected) {
          sock.emit("join_room", { roomId }, (joinRes) => {
            if (joinRes?.ok && joinRes.room) {
              setRoom(joinRes.room);
            }
          });
        }

        return data;
      } catch {
        const msg = "Cannot reach auction server. Start it with `npm start` (port 4000) or `npm run dev:server`.";
        showToast(msg, "error");
        return { ok: false, error: msg };
      }
    },
    [persistSession, showToast]
  );

  const claimTeam = useCallback(
    async (teamId, ownerName) => {
      if (!activeRoomId) return { ok: false };
      const res = await emitAction("claim_team", {
        roomId: activeRoomId,
        teamId,
        ownerName,
        ownerToken: session.teamId === teamId ? session.ownerToken : null,
      });
      if (res?.ok) {
        const nextSess = {
          ...session,
          teamId: res.teamId,
          ownerToken: res.ownerToken,
          ownerName,
        };
        persistSession(activeRoomId, nextSess);
        showToast(`You are now bidding for ${res.teamId}.`, "success");
      }
      return res;
    },
    [activeRoomId, emitAction, persistSession, session, showToast]
  );

  const playerById = useMemo(() => {
    const map = new Map();
    for (const p of meta.players || []) map.set(p.player_id, p);
    return map;
  }, [meta.players]);

  // Preload a rolling buffer of the next 6 players in queue for instant zero-lag transitions
  const preloadedUrlsRef = useRef(new Set());
  useEffect(() => {
    const urls = [];
    if (room?.nextPlayer?.image_url) urls.push(room.nextPlayer.image_url);
    if (Array.isArray(room?.queueIds)) {
      for (const pid of room.queueIds.slice(0, 6)) {
        const p = playerById.get(pid);
        if (p?.image_url) urls.push(p.image_url);
      }
    }
    for (const url of urls) {
      if (!url || url.includes("default-silhouette") || preloadedUrlsRef.current.has(url)) continue;
      preloadedUrlsRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.src = url;
    }
  }, [room?.nextPlayer?.image_url, room?.queueIds, playerById]);

  const isAdmin = Boolean(session.adminToken);
  const myTeam = useMemo(
    () => room?.teams?.find((t) => t.teamId === session.teamId) || null,
    [room, session.teamId]
  );

  const value = {
    connected,
    meta,
    playerById,
    room,
    activeRoomId,
    session,
    isAdmin,
    myTeam,
    toast,
    soundEnabled,
    setSoundEnabled,
    showToast,
    watchlist,
    toggleWatchlistPlayer,
    updateWatchlistNote,
    unreadChatCount,
    setChatDrawerOpen,
    createRoom,
    joinRoom,
    claimTeam,
    emitAction,
  };

  return <AuctionContext.Provider value={value}>{children}</AuctionContext.Provider>;
}

export function useAuction() {
  const ctx = useContext(AuctionContext);
  if (!ctx) throw new Error("useAuction must be used inside AuctionProvider");
  return ctx;
}
