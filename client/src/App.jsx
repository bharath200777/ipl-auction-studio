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
  const [showWakeLoader, setShowWakeLoader] = useState(false);

  // Only show the cold-start wake loader if the server takes >450ms (e.g. Render free-tier sleep)
  useEffect(() => {
    if (connected && meta?.players?.length > 0) {
      setShowWakeLoader(false);
      return undefined;
    }
    const timer = setTimeout(() => setShowWakeLoader(true), 450);
    return () => clearTimeout(timer);
  }, [connected, meta?.players?.length]);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (route.view === "ROOM" && route.roomId && room?.roomId !== route.roomId) {
      joinRoom(route.roomId);
    }
  }, [route.view, route.roomId, room?.roomId, joinRoom]);

  const navigate = (path) => {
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
      content = (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 stadium-bg p-6 text-center">
          <div className="glass-panel flex flex-col items-center gap-4 rounded-3xl px-8 py-7">
            <LatticeLoader
              status="working"
              label={`Joining room ${route.roomId}`}
              doneLabel="Connected in"
              pattern="orbit"
              grid={3}
              shape="round"
              color="#f5f5f5"
              doneColor="#22c55e"
              errorColor="#ef4444"
              cellSize={8}
              gap={3}
              fontSize={16}
              glow
              showTimer
            />
            <button onClick={() => navigate("/")} className="btn-ghost text-xs">
              Back to Lobby
            </button>
          </div>
        </div>
      );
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
          <FluxLines
            colors={["#ffffff", "#e5e5e5", "#a3a3a3"]}
            glow={1.45}
            rimWidth={0.18}
            lineWidth={1}
            speed={0.42}
            opacity={0.48}
            flowDirection="down"
            transparent
            mouseInteraction
            clickSwirl
          />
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-md"
          >
            <div className="glass-panel flex flex-col items-center gap-3 rounded-3xl px-8 py-7 text-center">
              <LatticeLoader
                status="working"
                label="Connecting to auction server"
                doneLabel="Ready in"
                pattern="orbit"
                grid={3}
                shape="round"
                color="#f5f5f5"
                cellSize={8}
                gap={3}
                fontSize={16}
                glow
                showTimer
              />
              <p className="max-w-xs text-xs text-slate-400">
                Waking up the live server. This usually takes a few seconds after idle sleep.
              </p>
            </div>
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
                toast.tone === "error"
                  ? "rgba(69, 10, 10, 0.92)"
                  : toast.tone === "success"
                    ? "rgba(6, 78, 59, 0.92)"
                    : "rgba(15, 23, 42, 0.92)",
              borderColor:
                toast.tone === "error"
                  ? "rgba(248, 113, 113, 0.45)"
                  : toast.tone === "success"
                    ? "rgba(52, 211, 153, 0.45)"
                    : "rgba(255, 255, 255, 0.16)",
              color: "#f8fafc",
            }}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
