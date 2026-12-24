import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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
  const { room, joinRoom, toast } = useAuction();
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));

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
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 stadium-bg p-6 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-brass-400" />
          <p className="font-display text-lg font-bold text-white">Entering room {route.roomId}...</p>
          <button onClick={() => navigate("/")} className="btn-ghost text-xs">
            Back to Lobby
          </button>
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
      {content}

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
