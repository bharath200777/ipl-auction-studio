export function formatCurrency(lakhs, compact = false) {
  const num = Number(lakhs || 0);
  if (num >= 100) {
    const cr = num / 100;
    const formatted = Number.isInteger(cr)
      ? cr.toString()
      : cr.toFixed(compact ? 1 : 2).replace(/\.?0+$/, "");
    return `₹${formatted} Cr`;
  }
  return `₹${Math.round(num)} L`;
}

export function formatTimer(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  if (secs < 60) return `0:${secs.toString().padStart(2, "0")}`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function roleLabel(role) {
  switch (role) {
    case "BAT":
      return "Batter";
    case "BOWL":
      return "Bowler";
    case "AR":
      return "All-Rounder";
    case "WK":
      return "Wicketkeeper";
    default:
      return role || "Player";
  }
}

export function hexToRgba(hex, alpha = 0.2) {
  if (!hex || typeof hex !== "string") return `rgba(255, 255, 255, ${alpha})`;
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (full.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getCountryCode(country) {
  const map = {
    India: "IN",
    Australia: "AU",
    England: "ENG",
    "South Africa": "SA",
    "New Zealand": "NZ",
    "West Indies": "WI",
    Afghanistan: "AFG",
    "Sri Lanka": "SL",
    Bangladesh: "BAN",
    Zimbabwe: "ZIM",
  };
  return map[country] || String(country || "IN").slice(0, 3).toUpperCase();
}
