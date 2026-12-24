import React from "react";
import { Globe } from "lucide-react";
import { PlayerPhoto } from "./PlayerPhoto.jsx";

/**
 * Displays the auto-picked Best Playing XI on a crisp stadium cricket pitch layout.
 */
export function CricketPitchView({ teamResult }) {
  const xi = teamResult?.playingXI || [];
  const accent = teamResult?.primaryColor || "#d4a64a";

  const topOrder = xi.filter((p) => p.role === "BAT" || p.role === "WK");
  const allRounders = xi.filter((p) => p.role === "AR");
  const bowlers = xi.filter((p) => p.role === "BOWL");

  const renderRow = (label, players) => {
    if (!players.length) return null;
    return (
      <div className="space-y-2">
        <p className="text-center font-display text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-200/75">
          {label}
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 md:gap-3">
          {players.map((p) => (
            <div
              key={p.player_id}
              className="flex w-32 flex-col items-center rounded-2xl border border-white/15 bg-stadium-950/80 px-2.5 py-2 text-center backdrop-blur-md md:w-36"
              style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 8px 20px -10px ${accent}55` }}
            >
              <div className="relative">
                <PlayerPhoto src={p.image_url} alt={p.name} className="h-12 w-12 rounded-full border border-white/20" />
                {p.is_overseas && (
                  <span
                    className="absolute -right-1 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-stadium-950"
                    title="Overseas Player"
                  >
                    <Globe className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>
              <p className="mt-1.5 w-full truncate font-display text-xs font-bold text-white">{p.name}</p>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                <span className="font-semibold text-slate-300">{p.role}</span>
                {p.bowling_type !== "NONE" && (
                  <span className="rounded bg-white/10 px-1 text-[9px] text-emerald-300">{p.bowling_type}</span>
                )}
                <span className="font-mono font-bold text-brass-300">{p.overall_rating}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      className="relative overflow-hidden rounded-3xl border border-emerald-500/25 p-5 md:p-7"
      style={{
        background:
          "radial-gradient(ellipse 85% 65% at 50% 50%, rgba(16, 120, 72, 0.36) 0%, rgba(9, 44, 30, 0.65) 55%, rgba(7, 14, 16, 0.94) 100%)",
      }}
    >
      {/* Subtle pitch markings */}
      <div className="pointer-events-none absolute inset-6 rounded-full border border-white/[0.08]" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 h-32 w-12 -translate-x-1/2 -translate-y-1/2 rounded border border-amber-200/15 bg-amber-100/[0.04]" />

      <div className="relative space-y-5">
        {renderRow("Batters & Wicketkeepers", topOrder)}
        {renderRow("All-Rounders", allRounders)}
        {renderRow("Bowling Attack", bowlers)}
        {xi.length === 0 && (
          <p className="py-12 text-center text-sm text-slate-300">No players in this squad.</p>
        )}
      </div>

      <div className="relative mt-5 flex flex-wrap items-center justify-center gap-4 border-t border-white/10 pt-3 text-[11px] font-semibold text-slate-200">
        <span>XI Count: {xi.length}/11</span>
        <span>Overseas: {teamResult?.overseasInXI ?? 0}/4 max</span>
        <span>Bowlers: {teamResult?.bowlerCountInXI ?? 0}</span>
        <span>Spin: {teamResult?.hasSpin ? "Yes" : "Missing"}</span>
        <span>Pace: {teamResult?.hasPace ? "Yes" : "Missing"}</span>
      </div>
    </div>
  );
}
