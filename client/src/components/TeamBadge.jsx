import React from "react";
import { hexToRgba } from "../lib/format.js";

export function TeamBadge({ team, size = "md", showName = false, className = "" }) {
  if (!team) return null;
  const dims =
    size === "xs"
      ? "h-5 w-5"
      : size === "sm"
        ? "h-7 w-7"
        : size === "lg"
          ? "h-11 w-11"
          : "h-9 w-9";

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border pr-3 pl-1 py-0.5 ${className}`}
      style={{
        backgroundColor: hexToRgba(team.primaryColor || team.primary_color, 0.14),
        borderColor: hexToRgba(team.primaryColor || team.primary_color, 0.42),
      }}
    >
      <img
        src={team.logoUrl || team.logo_url || `/logos/${team.shortCode || team.short_code}.png`}
        alt={team.shortCode || team.short_code}
        className={`${dims} shrink-0 rounded-full object-contain`}
      />
      <span className="font-display text-xs font-bold tracking-wide text-slate-100">
        {showName ? team.name : team.shortCode || team.short_code}
      </span>
    </div>
  );
}
