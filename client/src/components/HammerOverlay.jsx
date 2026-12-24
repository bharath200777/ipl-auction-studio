import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Gavel, ShieldCheck, XCircle } from "lucide-react";
import { formatCurrency, hexToRgba } from "../lib/format.js";

export function HammerOverlay({ banner }) {
  const show = Boolean(banner && Date.now() - banner.at < 2900);
  const isSold = banner?.type === "SOLD";
  const isRtm = banner?.type === "RTM";
  const accent = isRtm ? "#38bdf8" : isSold ? banner?.teamColor || "#22c55e" : "#64748b";

  return (
    <AnimatePresence>
      {show && banner && (
        <motion.div
          key={`${banner.playerId}-${banner.at}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/65 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.72, rotate: -6, y: 24, opacity: 0 }}
            animate={{ scale: 1, rotate: -2, y: 0, opacity: 1 }}
            exit={{ scale: 1.08, opacity: 0 }}
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
            className="relative flex flex-col items-center rounded-3xl border px-10 py-8 text-center shadow-2xl"
            style={{
              background: `linear-gradient(160deg, ${hexToRgba(accent, 0.25)} 0%, rgba(10,14,22,0.96) 65%)`,
              borderColor: hexToRgba(accent, 0.65),
              boxShadow: `0 25px 70px -15px ${hexToRgba(accent, 0.45)}`,
            }}
          >
            <div
              className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border"
              style={{ borderColor: hexToRgba(accent, 0.5), backgroundColor: hexToRgba(accent, 0.16) }}
            >
              {isRtm ? (
                <ShieldCheck className="h-7 w-7 text-sky-400" strokeWidth={2} />
              ) : isSold ? (
                <Gavel className="h-7 w-7" style={{ color: accent }} strokeWidth={2} />
              ) : (
                <XCircle className="h-7 w-7 text-slate-400" strokeWidth={2} />
              )}
            </div>
            <div
              className="font-display text-5xl font-extrabold uppercase tracking-[0.14em]"
              style={{ color: isSold || isRtm ? accent : "#cbd5e1" }}
            >
              {isRtm ? "RTM MATCHED" : isSold ? "SOLD" : "UNSOLD"}
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-white">{banner.playerName}</p>
            {(isSold || isRtm) && (
              <p className="mt-1 font-mono text-lg font-semibold text-slate-200 tabular-nums">
                {banner.teamShortCode} &middot; {formatCurrency(banner.amountLakhs)}
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
