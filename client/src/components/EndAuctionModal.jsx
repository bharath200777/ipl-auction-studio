import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Flag, Sparkles, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency } from "../lib/format.js";

export function EndAuctionModal({ open, onClose }) {
  const { room, session, emitAction } = useAuction();
  const [resolveActive, setResolveActive] = useState(null);
  const [autoFillUnsold, setAutoFillUnsold] = useState(false);
  const [confirmedOnce, setConfirmedOnce] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const check = room?.endCheck;
  const hasActive = Boolean(check?.activeLot) && !resolveActive;
  const hasBelowMin = (check?.belowMinTeams?.length || 0) > 0;

  const handleConfirmEnd = async (forceFlag = false) => {
    setSubmitting(true);
    const res = await emitAction("admin_end_auction", {
      roomId: room.roomId,
      adminToken: session.adminToken,
      resolveActive,
      autoFillUnsold,
      force: forceFlag,
    });
    setSubmitting(false);
    if (res?.ok) {
      setConfirmedOnce(false);
      setResolveActive(null);
      setAutoFillUnsold(false);
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && check && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="glass-panel w-full max-w-lg rounded-3xl p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-300">
                  <Flag className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-white">End Auction &amp; Score Teams</h3>
                  <p className="text-xs text-slate-400">Double-checked with active bid &amp; squad guardrails</p>
                </div>
              </div>
              <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Live summary */}
            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-stadium-950/60 p-3 text-center">
                <p className="font-mono text-2xl font-bold tabular-nums text-emerald-400">{check.soldCount}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Sold</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-stadium-950/60 p-3 text-center">
                <p className="font-mono text-2xl font-bold tabular-nums text-amber-400">{check.unsoldCount}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Unsold</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-stadium-950/60 p-3 text-center">
                <p className="font-mono text-2xl font-bold tabular-nums text-sky-400">{check.remainingCount}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Remaining</p>
              </div>
            </div>

            {/* Step 1: Active Bid Check */}
            {check.activeLot && (
              <div className="mt-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <AlertTriangle className="h-4 w-4" /> Player Currently on the Block
                </div>
                <p className="mt-1.5 text-sm text-slate-200">
                  <span className="font-semibold text-white">{check.activeLot.playerName}</span>{" "}
                  {check.activeLot.currentBidderTeamId
                    ? `has a leading bid of ${formatCurrency(check.activeLot.currentBidLakhs)} by ${check.activeLot.currentBidderTeamId}.`
                    : "has no bids yet."}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setResolveActive("FINALIZE")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      resolveActive === "FINALIZE"
                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                        : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"
                    }`}
                  >
                    {check.activeLot.currentBidderTeamId ? "Finalize Current Bid" : "Mark Unsold"}
                  </button>
                  <button
                    onClick={() => setResolveActive("UNSOLD")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      resolveActive === "UNSOLD"
                        ? "border-amber-400 bg-amber-500/25 text-amber-200"
                        : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"
                    }`}
                  >
                    Mark as Unsold
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Squad Minimum Warning */}
            {hasBelowMin && (
              <div className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-300">
                  <AlertTriangle className="h-4 w-4" /> Below Minimum Squad ({check.minPlayers})
                </div>
                <p className="mt-1.5 text-xs text-slate-300">
                  {check.belowMinTeams.map((t) => `${t.shortCode} (${t.squadCount}/${check.minPlayers})`).join(", ")}
                </p>
                <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-stadium-950/60 px-3 py-2.5 text-xs font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={autoFillUnsold}
                    onChange={(e) => setAutoFillUnsold(e.target.checked)}
                    className="h-4 w-4 rounded accent-brass-400"
                  />
                  <Sparkles className="h-3.5 w-3.5 text-brass-400" />
                  Auto-fill empty slots with unsold base-price players before scoring
                </label>
              </div>
            )}

            {/* Step 3: Double Confirmation */}
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
              <button onClick={onClose} className="btn-ghost">
                Cancel
              </button>
              {!confirmedOnce ? (
                <button
                  disabled={hasActive}
                  onClick={() => setConfirmedOnce(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-5 py-2.5 font-display text-sm font-bold text-white transition hover:bg-rose-400 disabled:opacity-40"
                >
                  Continue to Confirm
                </button>
              ) : (
                <button
                  disabled={submitting || hasActive}
                  onClick={() => handleConfirmEnd(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 font-display text-sm font-bold text-stadium-950 transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting ? "Finalizing..." : hasBelowMin && !autoFillUnsold ? "Force End & Pick XIs" : "End & Open XI Selection"}
                </button>
              )}
            </div>
            <p className="mt-2.5 text-right text-[11px] text-slate-500">
              Admin Re-Open safety net stays active for 15 minutes after closing.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
