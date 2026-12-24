import React from "react";
import { motion } from "framer-motion";

export function TimerRing({ seconds = 0, maxSeconds = 15, phase = "BIDDING", paused = false, size = 104 }) {
  const safeMax = Math.max(1, maxSeconds);
  const clamped = Math.max(0, Math.min(safeMax, seconds));
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = clamped / safeMax;
  const dashOffset = circumference * (1 - progress);

  const isTwice = phase === "GOING_TWICE";
  const isOnce = phase === "GOING_ONCE";
  const isRtm = phase === "RTM_WAIT";

  const color = paused
    ? "#94a3b8"
    : isRtm
      ? "#38bdf8"
      : isTwice
        ? "#ef4444"
        : isOnce
          ? "#f59e0b"
          : "#f5f5f5";

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span
          key={clamped}
          initial={{ scale: 1.18, opacity: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 20 }}
          className="font-mono text-2xl font-bold tabular-nums leading-none"
          style={{ color }}
        >
          {clamped}
        </motion.span>
        <span className="mt-1 font-display text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          {paused ? "PAUSED" : isRtm ? "RTM" : "SEC"}
        </span>
      </div>
    </div>
  );
}
