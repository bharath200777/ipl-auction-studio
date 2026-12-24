import React, { useState } from "react";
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
  Zap,
} from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { EndAuctionModal } from "./EndAuctionModal.jsx";
import { ManualOverrideModal } from "./ManualOverrideModal.jsx";

export function AdminControlBar() {
  const { room, session, emitAction } = useAuction();
  const [endOpen, setEndOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);

  const hasLot = Boolean(room?.currentLot && !["SOLD", "UNSOLD"].includes(room.currentLot.phase));

  return (
    <>
      <div className="glass-subtle flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl px-3 py-2 lg:flex-wrap lg:px-3.5 lg:py-2.5">
        <span className="mr-0.5 shrink-0 rounded-md bg-brass-400/15 px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.14em] text-brass-300">
          Host
        </span>

        {room.status === "LOBBY" ? (
          <button
            onClick={() => emitAction("admin_start", { roomId: room.roomId, adminToken: session.adminToken })}
            className="btn-primary py-1.5 text-xs"
          >
            <Play className="h-3.5 w-3.5" /> Start Auction
          </button>
        ) : (
          <>
            <button
              onClick={() => emitAction("admin_toggle_pause", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost py-1.5 text-xs"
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
                className="btn-ghost border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15 py-1.5 text-xs"
              >
                <Gavel className="h-3.5 w-3.5" />
                {room.currentLot.currentBidderTeamId ? "Hammer Now" : "Mark Unsold"}
              </button>
            ) : (
              <button
                disabled={room.queueCount === 0}
                onClick={() => emitAction("admin_next", { roomId: room.roomId, adminToken: session.adminToken })}
                className="btn-primary py-1.5 text-xs"
              >
                <FastForward className="h-3.5 w-3.5" /> Next Player
              </button>
            )}

            <button
              disabled={!hasLot}
              onClick={() => emitAction("admin_skip", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost py-1.5 text-xs"
            >
              <SkipForward className="h-3.5 w-3.5" /> Skip
            </button>

            <button
              disabled={!room.canUndo}
              onClick={() => emitAction("admin_undo", { roomId: room.roomId, adminToken: session.adminToken })}
              className="btn-ghost py-1.5 text-xs"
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
                className="btn-ghost border-sky-400/35 text-sky-300 hover:bg-sky-500/15 py-1.5 text-xs"
              >
                <Zap className="h-3.5 w-3.5" /> Accelerated ({room.unsoldPlayerIds.length})
              </button>
            )}
          </>
        )}

        <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-stadium-950/65 px-2.5 py-1"
            title="Live bidding timer (5s–15s)"
          >
            <Clock className="h-3.5 w-3.5 text-brass-400" />
            <select
              value={room.timerConfig?.initialSeconds ?? 15}
              onChange={(e) =>
                emitAction("admin_update_timer", {
                  roomId: room.roomId,
                  adminToken: session.adminToken,
                  bidTimerSeconds: Number(e.target.value),
                })
              }
              className="cursor-pointer bg-transparent font-mono text-xs font-bold text-white outline-none"
              aria-label="Live bidding timer seconds"
            >
              {[5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((sec) => (
                <option key={sec} value={sec} className="bg-stadium-900 text-white">
                  {sec}s
                </option>
              ))}
            </select>
          </div>
          <button onClick={() => setOverrideOpen(true)} className="btn-ghost py-1.5 text-xs">
            <Sliders className="h-3.5 w-3.5" /> Override
          </button>
          <button
            onClick={() => setEndOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
          >
            <Flag className="h-3.5 w-3.5" /> End Auction
          </button>
        </div>
      </div>

      <EndAuctionModal open={endOpen} onClose={() => setEndOpen(false)} />
      <ManualOverrideModal open={overrideOpen} onClose={() => setOverrideOpen(false)} />
    </>
  );
}
