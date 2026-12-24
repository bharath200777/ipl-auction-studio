import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Clock,
  FastForward,
  Flag,
  Gavel,
  Pause,
  Play,
  SkipForward,
  Sliders,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import CometDial from "./CometDial.jsx";
import { EndAuctionModal } from "./EndAuctionModal.jsx";
import { ManualOverrideModal } from "./ManualOverrideModal.jsx";

export function AdminControlBar() {
  const { room, session, emitAction } = useAuction();
  const [endOpen, setEndOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [draftTimer, setDraftTimer] = useState(room.timerConfig?.initialSeconds ?? 15);

  const hasLot = Boolean(room?.currentLot && !["SOLD", "UNSOLD"].includes(room.currentLot.phase));
  const currentTimer = room.timerConfig?.initialSeconds ?? 15;

  const openTimerModal = () => {
    setDraftTimer(currentTimer);
    setTimerOpen(true);
  };

  const applyTimer = async () => {
    const res = await emitAction("admin_update_timer", {
      roomId: room.roomId,
      adminToken: session.adminToken,
      bidTimerSeconds: draftTimer,
    });
    if (res?.ok) setTimerOpen(false);
  };

  return (
    <>
      <div className="glass-subtle flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl px-3 py-2 lg:flex-wrap lg:px-3.5 lg:py-2.5">
        <span className="mr-0.5 shrink-0 rounded-md bg-brass-400/15 px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.14em] text-brass-300">
          Auctioneer
        </span>

        {room.status === "LOBBY" ? (
          <button
            onClick={() => emitAction("admin_start", { roomId: room.roomId, adminToken: session.adminToken })}
            className="btn-primary shrink-0 py-1.5 text-xs"
          >
            <Play className="h-3.5 w-3.5" /> Start Auction
          </button>
        ) : (
          <>
            <button
              onClick={() => emitAction("admin_toggle_pause", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost shrink-0 py-1.5 text-xs"
            >
              {room.paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
              {room.paused ? "Resume" : "Pause"}
            </button>

            {hasLot ? (
              <button
                onClick={() =>
                  emitAction("admin_close_lot", {
                    roomId: room.roomId,
                    adminToken: session.adminToken,
                  })
                }
                className="btn-ghost shrink-0 border-emerald-500/30 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/15"
              >
                <Gavel className="h-3.5 w-3.5" />
                {room.currentLot.currentBidderTeamId ? "Hammer Now" : "Mark Unsold"}
              </button>
            ) : (
              <button
                disabled={room.queueCount === 0}
                onClick={() => emitAction("admin_next", { roomId: room.roomId, adminToken: session.adminToken })}
                className="btn-primary shrink-0 py-1.5 text-xs"
              >
                <FastForward className="h-3.5 w-3.5" /> Next Player
              </button>
            )}

            <button
              disabled={!hasLot}
              onClick={() => emitAction("admin_skip", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost shrink-0 py-1.5 text-xs"
            >
              <SkipForward className="h-3.5 w-3.5" /> Skip
            </button>

            <button
              disabled={!room.canUndo}
              onClick={() => emitAction("admin_undo", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost shrink-0 py-1.5 text-xs"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo Last
            </button>

            {room.unsoldPlayerIds?.length > 0 && !hasLot && (
              <button
                onClick={() =>
                  emitAction("admin_accelerated_round", {
                    roomId: room.roomId,
                    adminToken: session.adminToken,
                  })
                }
                className="btn-ghost shrink-0 border-sky-400/35 py-1.5 text-xs text-sky-300 hover:bg-sky-500/15"
              >
                <Zap className="h-3.5 w-3.5" /> Accelerated ({room.unsoldPlayerIds.length})
              </button>
            )}
          </>
        )}

        <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-2">
          <button
            onClick={openTimerModal}
            className="btn-ghost shrink-0 py-1.5 font-mono text-xs text-brass-300"
            title="Adjust live bidding timer (5s–15s)"
          >
            <Clock className="h-3.5 w-3.5 text-brass-400" />
            {currentTimer}s
          </button>
          <button onClick={() => setOverrideOpen(true)} className="btn-ghost shrink-0 py-1.5 text-xs">
            <Sliders className="h-3.5 w-3.5" /> Override
          </button>
          <button
            onClick={() => setEndOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
          >
            <Flag className="h-3.5 w-3.5" /> End Auction
          </button>
        </div>
      </div>

      {/* Live CometDial Timer Modal */}
      <AnimatePresence>
        {timerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="glass-panel flex w-full max-w-xs flex-col items-center rounded-3xl p-6 text-center"
            >
              <div className="flex w-full items-center justify-between">
                <h3 className="font-display text-lg font-bold text-white">Live Bid Timer</h3>
                <button
                  onClick={() => setTimerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Close timer dial"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Spin the dial (5s&ndash;15s) &middot; resets to {Math.max(4, Math.min(draftTimer, 10))}s on bid
              </p>

              <div className="my-5">
                <CometDial
                  value={draftTimer}
                  min={5}
                  max={15}
                  step={1}
                  unit="s"
                  label="Live Bidding Timer"
                  accent="#f5f5f5"
                  ink="#f8fafc"
                  size={190}
                  sweep={300}
                  thickness={6}
                  onChange={(v) => setDraftTimer(v)}
                />
              </div>

              <div className="grid w-full grid-cols-2 gap-2">
                <button onClick={() => setTimerOpen(false)} className="btn-ghost py-2 text-xs">
                  Cancel
                </button>
                <button onClick={applyTimer} className="btn-primary py-2 text-xs">
                  Apply {draftTimer}s
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <EndAuctionModal open={endOpen} onClose={() => setEndOpen(false)} />
      <ManualOverrideModal open={overrideOpen} onClose={() => setOverrideOpen(false)} />
    </>
  );
}
