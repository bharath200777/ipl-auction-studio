/**
 * Pure, deterministic IPL auction rule helpers.
 */

export function getBidIncrement(currentBidLakhs, rules) {
  const slabs = rules?.bid_increments || [
    { min_lakhs: 0, max_lakhs: 200, increment_lakhs: 20 },
    { min_lakhs: 200, max_lakhs: 500, increment_lakhs: 25 },
    { min_lakhs: 500, max_lakhs: null, increment_lakhs: 50 },
  ];
  for (const slab of slabs) {
    const aboveMin = currentBidLakhs >= slab.min_lakhs;
    const belowMax = slab.max_lakhs === null || slab.max_lakhs === undefined || currentBidLakhs < slab.max_lakhs;
    if (aboveMin && belowMax) {
      return slab.increment_lakhs;
    }
  }
  return slabs[slabs.length - 1].increment_lakhs;
}

export function getNextBidAmount(lot, rules) {
  if (!lot) return 0;
  if (!lot.currentBidderTeamId) {
    return lot.basePriceLakhs;
  }
  return lot.currentBidLakhs + getBidIncrement(lot.currentBidLakhs, rules);
}

export function getRetentionSlabPrice(indexZeroBased, rules) {
  const slabs = rules?.retention?.slabs_lakhs || [1800, 1400, 1100, 1800, 1400, 400];
  return slabs[Math.min(indexZeroBased, slabs.length - 1)];
}

export function getTeamCounts(team, playerById) {
  let total = 0;
  let overseas = 0;
  let byRole = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
  for (const entry of team.squad || []) {
    const player = playerById.get(entry.playerId);
    if (!player) continue;
    total += 1;
    if (player.is_overseas) overseas += 1;
    byRole[player.role] = (byRole[player.role] || 0) + 1;
  }
  return { total, overseas, byRole };
}

/**
 * Validates whether a franchise can legally place `bidAmountLakhs` on `player`.
 * Returns { ok: true } or { ok: false, code, reason }.
 */
export function validateBid({ team, player, bidAmountLakhs, currentBidderTeamId, rules, playerById }) {
  if (!team) {
    return { ok: false, code: "TEAM_NOT_FOUND", reason: "Franchise not found in this room." };
  }
  if (!player) {
    return { ok: false, code: "NO_ACTIVE_PLAYER", reason: "No player is currently on the block." };
  }
  if (currentBidderTeamId === team.teamId) {
    return { ok: false, code: "ALREADY_LEADING", reason: "Your franchise already holds the highest bid." };
  }

  const limits = rules.squad_limits;
  const counts = getTeamCounts(team, playerById);

  if (counts.total >= limits.max_players) {
    return {
      ok: false,
      code: "SQUAD_FULL",
      reason: `Squad limit reached (${limits.max_players} players max).`,
    };
  }
  if (player.is_overseas && counts.overseas >= limits.max_overseas) {
    return {
      ok: false,
      code: "OVERSEAS_LIMIT",
      reason: `Overseas limit reached (${limits.max_overseas} overseas max).`,
    };
  }
  if (bidAmountLakhs > team.purseRemainingLakhs) {
    return {
      ok: false,
      code: "INSUFFICIENT_PURSE",
      reason: `Insufficient purse (${formatLakhs(team.purseRemainingLakhs)} remaining).`,
    };
  }
  return { ok: true };
}

export function formatLakhs(lakhs) {
  if (lakhs >= 100) {
    const cr = lakhs / 100;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/\.?0+$/, "")} Cr`;
  }
  return `₹${lakhs} L`;
}
