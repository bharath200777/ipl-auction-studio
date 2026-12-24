import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, ShieldCheck, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { formatCurrency } from "../lib/format.js";

/**
 * Real 2025 IPL 3-Stage RTM Modal (strictly shown ONLY to the acting franchise's owner):
 *   1. RTM_WAIT (INTENT)       -> Eligible team chooses Exercise RTM or Pass
 *   2. RTM_RAISE (RAISE)       -> Highest bidder gets ONE final chance to raise or Keep Bid
 *   3. RTM_MATCH_FINAL (MATCH) -> Eligible team matches final (raised) price or Declines
 */
export function RtmPromptModal() {
  const { room, myTeam, session, emitAction } = useAuction();
  const [raiseLakhs, setRaiseLakhs] = useState(0);

  const prompt = room?.rtmPrompt;
  const phase = room?.currentLot?.phase;

  useEffect(() => {
    if (prompt && phase === "RTM_RAISE") {
      setRaiseLakhs(prompt.amountLakhs + 50);
    }
  }, [prompt?.playerId, prompt?.amountLakhs, phase]);

  const isEligibleOwner = Boolean(prompt && myTeam?.teamId === prompt.eligibleTeamId);
  const isHighestOwner = Boolean(prompt && myTeam?.teamId === prompt.highestBidderTeamId);

  const open = Boolean(
    prompt &&
      ((phase === "RTM_WAIT" && isEligibleOwner) ||
        (phase === "RTM_RAISE" && isHighestOwner) ||
        (phase === "RTM_MATCH_FINAL" && isEligibleOwner))
  );

  const eligibleTeam = room?.teams?.find((t) => t.teamId === prompt?.eligibleTeamId);
  const highestTeam = room?.teams?.find((t) => t.teamId === prompt?.highestBidderTeamId);

  const sendDecision = (teamId, decision, extra = {}) => {
    emitAction("respond_rtm", {
      roomId: room.roomId,
      teamId,
      decision,
      ownerToken: session.ownerToken,
      ...extra,
    });
  };

  const canAffordMatch = eligibleTeam ? eligibleTeam.purseRemainingLakhs >= (prompt?.amountLakhs || 0) : false;
  const canAffordRaise = highestTeam
    ? Number(raiseLakhs) > (prompt?.amountLakhs || 0) && Number(raiseLakhs) <= highestTeam.purseRemainingLakhs
    : false;

  return (
    <AnimatePresence>
      {open && prompt && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            key={phase}
            initial={{ scale: 0.92, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="glass-panel w-full max-w-md rounded-3xl border border-sky-400/40 p-6 text-center"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-400/40 bg-sky-500/15 text-sky-300">
              {phase === "RTM_RAISE" ? <ArrowUpRight className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
            </div>

            <p className="font-display text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              {phase === "RTM_WAIT"
                ? `RTM Opportunity · ${room.currentLot.timerSeconds}s`
                : phase === "RTM_RAISE"
                  ? `Final Counter-Raise · ${room.currentLot.timerSeconds}s`
                  : `Final RTM Match · ${room.currentLot.timerSeconds}s`}
            </p>
            <h3 className="mt-2 font-display text-2xl font-bold text-white">{prompt.playerName}</h3>

            {phase === "RTM_WAIT" && (
              <>
                <p className="mt-2 text-sm text-slate-300">
                  Do you want to exercise RTM against{" "}
                  <span className="font-semibold text-white">{highestTeam?.shortCode}</span>&apos;s bid of{" "}
                  <span className="font-mono font-bold text-brass-300">{formatCurrency(prompt.amountLakhs)}</span>?
                  They will get one final chance to raise.
                </p>
                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button
                    onClick={() => sendDecision(prompt.eligibleTeamId, "PASS")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] py-3 font-display text-sm font-bold text-slate-200 transition hover:bg-white/[0.12]"
                  >
                    <X className="h-4 w-4" /> Pass
                  </button>
                  <button
                    onClick={() => sendDecision(prompt.eligibleTeamId, "EXERCISE")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 font-display text-sm font-bold text-stadium-950 transition hover:bg-sky-400"
                  >
                    <ShieldCheck className="h-4 w-4" /> Exercise RTM
                  </button>
                </div>
              </>
            )}

            {phase === "RTM_RAISE" && (
              <>
                <p className="mt-2 text-sm text-slate-300">
                  <span className="font-semibold text-white">{eligibleTeam?.shortCode}</span> used RTM at{" "}
                  <span className="font-mono font-bold text-brass-300">{formatCurrency(prompt.amountLakhs)}</span>.
                  Make one final raise or keep your current bid.
                </p>
                <div className="mt-4 text-left">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Final Raised Bid (Lakhs) &middot; Purse left:{" "}
                    <span className="font-mono text-white">
                      {formatCurrency(highestTeam?.purseRemainingLakhs || 0)}
                    </span>
                  </label>
                  <input
                    type="number"
                    min={prompt.amountLakhs + 25}
                    max={highestTeam?.purseRemainingLakhs || prompt.amountLakhs}
                    step={25}
                    value={raiseLakhs}
                    onChange={(e) => setRaiseLakhs(Number(e.target.value))}
                    className="input-field font-mono text-base font-bold"
                  />
                  <p className="mt-1 font-mono text-[11px] text-brass-300">
                    = {formatCurrency(raiseLakhs)}
                  </p>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    onClick={() => sendDecision(prompt.highestBidderTeamId, "KEEP")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] py-3 font-display text-sm font-bold text-slate-200 transition hover:bg-white/[0.12]"
                  >
                    Keep Bid
                  </button>
                  <button
                    disabled={!canAffordRaise}
                    onClick={() =>
                      sendDecision(prompt.highestBidderTeamId, "RAISE", {
                        raisedAmountLakhs: Number(raiseLakhs),
                      })
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-brass-400 py-3 font-display text-sm font-bold text-stadium-950 transition hover:bg-brass-300 disabled:opacity-40"
                  >
                    <ArrowUpRight className="h-4 w-4" /> Raise Once
                  </button>
                </div>
              </>
            )}

            {phase === "RTM_MATCH_FINAL" && (
              <>
                <p className="mt-2 text-sm text-slate-300">
                  {prompt.raised ? (
                    <>
                      <span className="font-semibold text-white">{highestTeam?.shortCode}</span> raised the final bid to{" "}
                      <span className="font-mono font-bold text-brass-300">{formatCurrency(prompt.amountLakhs)}</span>.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-white">{highestTeam?.shortCode}</span> kept the bid at{" "}
                      <span className="font-mono font-bold text-brass-300">{formatCurrency(prompt.amountLakhs)}</span>.
                    </>
                  )}{" "}
                  Match to keep {prompt.playerName}?
                </p>
                {!canAffordMatch && (
                  <p className="mt-2 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300">
                    Insufficient purse ({formatCurrency(eligibleTeam?.purseRemainingLakhs || 0)} left).
                  </p>
                )}
                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button
                    onClick={() => sendDecision(prompt.eligibleTeamId, "PASS")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] py-3 font-display text-sm font-bold text-slate-200 transition hover:bg-white/[0.12]"
                  >
                    <X className="h-4 w-4" /> Decline
                  </button>
                  <button
                    disabled={!canAffordMatch}
                    onClick={() => sendDecision(prompt.eligibleTeamId, "MATCH")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 py-3 font-display text-sm font-bold text-stadium-950 transition hover:bg-sky-400 disabled:opacity-40"
                  >
                    <ShieldCheck className="h-4 w-4" /> Match {formatCurrency(prompt.amountLakhs)}
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
