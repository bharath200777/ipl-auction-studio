import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import FluxLines from "./components/FluxLines.jsx";
import LatticeLoader from "./components/LatticeLoader.jsx";
import { LiveArena } from "./components/LiveArena.jsx";
import { LobbyView } from "./components/LobbyView.jsx";
import { ResultsDashboard } from "./components/ResultsDashboard.jsx";
import { XiSelectionPhase } from "./components/XiSelectionPhase.jsx";
import { useAuction } from "./context/AuctionContext.jsx";
import { OverlayPage } from "./pages/OverlayPage.jsx";
import { ProjectorPage } from "./pages/ProjectorPage.jsx";

function parseRoute(pathname) {
  const projectorMatch = pathname.match(/^\/room\/([^/]+)\/projector\/?$/i);
  if (projectorMatch) return { view: "PROJECTOR", roomId: projectorMatch[1].toUpperCase() };

  const overlayMatch = pathname.match(/^\/room\/([^/]+)\/overlay\/?$/i);
  if (overlayMatch) return { view: "OVERLAY", roomId: overlayMatch[1].toUpperCase() };

  const roomMatch = pathname.match(/^\/room\/([^/]+)\/?$/i);
  if (roomMatch) return { view: "ROOM", roomId: roomMatch[1].toUpperCase() };

  return { view: "LOBBY", roomId: null };
}

export default function App() {
  const { room, joinRoom, toast, connected, meta } = useAuction();
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [joinError, setJoinError] = useState("");
  const [isMobileOrTouch, setIsMobileOrTouch] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px), (pointer: coarse)").matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px), (pointer: coarse)");
    const update = () => setIsMobileOrTouch(mq.matches);
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  const showWakeLoader = !connected || !(meta?.players?.length > 0);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (route.view !== "ROOM") {
      setJoinError("");
      return undefined;
    }
    if (!route.roomId || room?.roomId === route.roomId) {
      setJoinError("");
      return undefined;
    }
    let cancelled = false;
    setJoinError("");
    joinRoom(route.roomId).then((res) => {
      if (cancelled) return;
      if (!res?.ok) {
        setJoinError(res?.error || "This room is closed or no longer exists.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [route.view, route.roomId, room?.roomId, joinRoom]);

  const navigate = (path) => {
    setJoinError("");
    window.history.pushState({}, "", path);
    setRoute(parseRoute(path));
  };

  let content;
  if (route.view === "PROJECTOR") {
    content = <ProjectorPage roomId={route.roomId} />;
  } else if (route.view === "OVERLAY") {
    content = <OverlayPage roomId={route.roomId} />;
  } else if (route.view === "ROOM") {
    if (!room || room.roomId !== route.roomId) {
      if (joinError) {
        content = (
          <div className="flex min-h-[100dvh] items-center justify-center stadium-bg p-6 text-center">
            <div className="glass-panel flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl px-7 py-8">
              <p className="font-display text-lg font-bold text-white">Room Unavailable</p>
              <p className="text-sm text-slate-400">{joinError}</p>
              <button
                type="button"
                onClick={() => navigate("/")}
                className="btn-primary w-full"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        );
      } else {
        content = (
          <div className="flex min-h-[100dvh] items-center justify-center stadium-bg p-6">
            <LatticeLoader
              status="working"
              label=""
              pattern="orbit"
              grid={3}
              shape="round"
              color="#f5f5f5"
              cellSize={10}
              gap={4}
              glow
              showTimer={false}
            />
          </div>
        );
      }
    } else if (room.status === "XI_SELECTION") {
      content = <XiSelectionPhase onLeaveRoom={() => navigate("/")} />;
    } else if (room.status === "COMPLETED") {
      content = <ResultsDashboard onLeaveRoom={() => navigate("/")} />;
    } else {
      content = <LiveArena onLeaveRoom={() => navigate("/")} />;
    }
  } else {
    content = <LobbyView onEnterRoom={(roomId) => navigate(`/room/${roomId}`)} />;
  }

  return (
    <>
      {route.view !== "OVERLAY" && (
        <div className="pointer-events-none fixed inset-0 z-0 bg-stadium-950">
          {isMobileOrTouch ? (
            <div className="h-full w-full mobile-bg-lines" aria-hidden="true" />
          ) : (
            <FluxLines
              colors={["#ffffff", "#e5e5e5", "#a3a3a3"]}
              glow={1.45}
              rimWidth={0.18}
              lineWidth={1}
              speed={0.42}
              opacity={0.48}
              dpr={1.25}
              flowDirection="down"
              transparent
              mouseInteraction
              clickSwirl
            />
          )}
        </div>
      )}

      <div className={route.view !== "OVERLAY" ? "relative z-10" : undefined}>{content}</div>

      {/* Delayed cold-start wake overlay (only appears when server takes >450ms) */}
      <AnimatePresence>
        {showWakeLoader && route.view === "LOBBY" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/85 p-4 backdrop-blur-md"
          >
            <LatticeLoader
              status="working"
              label=""
              pattern="orbit"
              grid={3}
              shape="round"
              color="#f5f5f5"
              cellSize={10}
              gap={4}
              glow
              showTimer={false}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global non-blocking broadcast toast */}
      <AnimatePresence>
        {toast && route.view !== "OVERLAY" && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="no-print fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-2xl border px-4 py-2.5 text-sm font-semibold shadow-2xl backdrop-blur-xl"
            style={{
              backgroundColor:
                toast.tone === "success"
                  ? "rgba(245, 245, 245, 0.96)"
                  : toast.tone === "error"
                    ? "rgba(10, 10, 10, 0.96)"
                    : "rgba(16, 16, 16, 0.94)",
              borderColor:
                toast.tone === "success"
                  ? "rgba(255, 255, 255, 0.9)"
                  : toast.tone === "error"
                    ? "rgba(255, 255, 255, 0.55)"
                    : "rgba(255, 255, 255, 0.22)",
              color: toast.tone === "success" ? "#0a0a0a" : "#ffffff",
            }}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
