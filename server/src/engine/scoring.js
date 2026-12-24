import { getTeamCounts } from "./rules.js";

/**
 * Deterministic Algorithmic Scoring Engine
 * ----------------------------------------
 * 1. Auto-pick best valid Playing XI (Greedy Constraint Filter)
 *    - Pick 1 Wicketkeeper (role == "WK", highest overall_rating)
 *    - Pick >= 5 bowling options (role == "BOWL" || role == "AR", highest bowling_rating)
 *    - Fill remaining slots up to 11 by highest overall_rating
 *    - Hard Rule: Never exceed 4 overseas players in the Playing XI
 * 2. Base XI Score = sum(XI overall_rating) / 11 (always divide by 11)
 * 3. Penalties & Bonuses:
 *    - No WK in XI: -10 pts
 *    - Fewer than 5 bowling options in XI: -5 pts per missing bowler
 *    - No Spin option in XI: -4 pts
 *    - No Pace option in XI: -4 pts
 *    - Below minimum squad size: -2 pts per missing player
 *    - Bench Depth Bonus: (avg overall_rating of top 4 bench players / 100) * 5 (max +5)
 * 4. Final Score = max(0, Base Score + Bench Bonus - Penalties)
 *    Tie-breaker 1: Higher Remaining Purse
 *    Tie-breaker 2: Higher Playing XI Average
 */

function isBowlingOption(player) {
  return player.role === "BOWL" || player.role === "AR";
}

function hasBowlingType(player, type) {
  return player.bowling_type === type;
}

export function pickBestPlayingXI(squadPlayers, rules) {
  const xiSize = rules?.scoring?.xi_size ?? 11;
  const minBowlers = rules?.scoring?.min_bowlers_in_xi ?? 5;
  const maxOverseasXI = rules?.squad_limits?.max_overseas_xi ?? 4;

  const selected = [];
  const selectedIds = new Set();
  let overseasCount = 0;

  const canAdd = (player) => {
    if (selected.length >= xiSize) return false;
    if (selectedIds.has(player.player_id)) return false;
    if (player.is_overseas && overseasCount >= maxOverseasXI) return false;
    return true;
  };

  const addPlayer = (player) => {
    selected.push(player);
    selectedIds.add(player.player_id);
    if (player.is_overseas) overseasCount += 1;
  };

  // Step 1: Pick 1 Wicketkeeper (highest overall_rating)
  const keepers = [...squadPlayers]
    .filter((p) => p.role === "WK")
    .sort((a, b) => b.overall_rating - a.overall_rating || a.player_id.localeCompare(b.player_id));
  for (const wk of keepers) {
    if (canAdd(wk)) {
      addPlayer(wk);
      break;
    }
  }

  // Step 2: Pick at least 5 bowling options (BOWL / AR), prioritizing highest bowling_rating
  const bowlers = [...squadPlayers]
    .filter(isBowlingOption)
    .sort(
      (a, b) =>
        b.bowling_rating - a.bowling_rating ||
        b.overall_rating - a.overall_rating ||
        a.player_id.localeCompare(b.player_id)
    );

  // Small quality-of-life preference inside the greedy pass: ensure spin & pace balance if available
  const pickedBowlersCount = () => selected.filter(isBowlingOption).length;
  for (const bowler of bowlers) {
    if (pickedBowlersCount() >= minBowlers) break;
    if (canAdd(bowler)) {
      addPlayer(bowler);
    }
  }

  // Step 3: Fill remaining slots up to 11 by highest overall_rating
  const remaining = [...squadPlayers].sort(
    (a, b) => b.overall_rating - a.overall_rating || a.player_id.localeCompare(b.player_id)
  );
  for (const p of remaining) {
    if (selected.length >= xiSize) break;
    if (canAdd(p)) {
      addPlayer(p);
    }
  }

  const bench = squadPlayers
    .filter((p) => !selectedIds.has(p.player_id))
    .sort((a, b) => b.overall_rating - a.overall_rating || a.player_id.localeCompare(b.player_id));

  // Order XI logically for pitch display: BAT/WK top, AR middle, BOWL tail
  const roleOrder = { WK: 1, BAT: 2, AR: 3, BOWL: 4 };
  selected.sort((a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9) || b.overall_rating - a.overall_rating);

  return { xi: selected, bench, overseasInXI: overseasCount };
}

export function scoreTeam(team, playerById, rules) {
  const scoringCfg = rules?.scoring || {};
  const penCfg = scoringCfg.penalties || {};
  const xiSize = scoringCfg.xi_size ?? 11;
  const minBowlers = scoringCfg.min_bowlers_in_xi ?? 5;
  const minSquad = rules?.squad_limits?.min_players ?? 18;
  const benchTopN = scoringCfg.bench_bonus_top_n ?? 4;
  const benchMax = scoringCfg.bench_bonus_max ?? 5;

  const squadEntries = (team.squad || [])
    .map((entry) => {
      const player = playerById.get(entry.playerId);
      if (!player) return null;
      return { ...player, acquisitionType: entry.acquisitionType, priceLakhs: entry.priceLakhs };
    })
    .filter(Boolean);

  const squadMap = new Map(squadEntries.map((p) => [p.player_id, p]));
  const maxOverseasXI = rules?.squad_limits?.max_overseas_xi ?? 4;
  let xiMode = "AUTO";
  let xi;
  let bench;
  let overseasInXI;

  if (team.playingXiMode === "CUSTOM" && Array.isArray(team.customXiIds) && team.customXiIds.length > 0) {
    const picked = [];
    const seen = new Set();
    let osCnt = 0;
    for (const id of team.customXiIds) {
      if (picked.length >= xiSize || seen.has(id)) continue;
      const p = squadMap.get(id);
      if (!p) continue;
      if (p.is_overseas && osCnt >= maxOverseasXI) continue;
      picked.push(p);
      seen.add(id);
      if (p.is_overseas) osCnt += 1;
    }
    if (picked.length > 0) {
      xiMode = "CUSTOM";
      const roleOrder = { WK: 1, BAT: 2, AR: 3, BOWL: 4 };
      picked.sort((a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9) || b.overall_rating - a.overall_rating);
      xi = picked;
      bench = squadEntries
        .filter((p) => !seen.has(p.player_id))
        .sort((a, b) => b.overall_rating - a.overall_rating || a.player_id.localeCompare(b.player_id));
      overseasInXI = osCnt;
    }
  }

  if (!xi) {
    const auto = pickBestPlayingXI(squadEntries, rules);
    xi = auto.xi;
    bench = auto.bench;
    overseasInXI = auto.overseasInXI;
  }
  const counts = getTeamCounts(team, playerById);

  const xiSum = xi.reduce((acc, p) => acc + Number(p.overall_rating || 0), 0);
  const baseXiScore = round2(xiSum / xiSize);

  const wkCount = xi.filter((p) => p.role === "WK").length;
  const bowlerCount = xi.filter(isBowlingOption).length;
  const hasSpin = xi.some((p) => isBowlingOption(p) && hasBowlingType(p, "SPIN"));
  const hasPace = xi.some((p) => isBowlingOption(p) && hasBowlingType(p, "PACE"));
  const missingSquadPlayers = Math.max(0, minSquad - squadEntries.length);

  const penalties = [];
  let totalPenalty = 0;

  if (wkCount === 0) {
    const pts = penCfg.missing_wicketkeeper ?? 10;
    totalPenalty += pts;
    penalties.push({ code: "NO_WK", label: "No Wicketkeeper in XI", points: -pts });
  }
  if (bowlerCount < minBowlers) {
    const missing = minBowlers - bowlerCount;
    const pts = missing * (penCfg.missing_bowler_each ?? 5);
    totalPenalty += pts;
    penalties.push({
      code: "LOW_BOWLERS",
      label: `Only ${bowlerCount}/${minBowlers} bowling options in XI (-${penCfg.missing_bowler_each ?? 5} each)`,
      points: -pts,
    });
  }
  if (!hasSpin) {
    const pts = penCfg.missing_spin ?? 4;
    totalPenalty += pts;
    penalties.push({ code: "NO_SPIN", label: "No Spin bowling option in XI", points: -pts });
  }
  if (!hasPace) {
    const pts = penCfg.missing_pace ?? 4;
    totalPenalty += pts;
    penalties.push({ code: "NO_PACE", label: "No Pace bowling option in XI", points: -pts });
  }
  if (missingSquadPlayers > 0) {
    const pts = missingSquadPlayers * (penCfg.below_min_squad_each ?? 2);
    totalPenalty += pts;
    penalties.push({
      code: "BELOW_MIN_SQUAD",
      label: `${missingSquadPlayers} short of minimum ${minSquad}-player squad`,
      points: -pts,
    });
  }

  const topBench = bench.slice(0, benchTopN);
  const benchAvg =
    topBench.length > 0
      ? topBench.reduce((acc, p) => acc + Number(p.overall_rating || 0), 0) / topBench.length
      : 0;
  const benchBonus = round2(Math.min(benchMax, (benchAvg / 100) * benchMax));

  const finalScore = round2(Math.max(0, baseXiScore + benchBonus - totalPenalty));
  const totalSpentLakhs = squadEntries.reduce((acc, p) => acc + Number(p.priceLakhs || 0), 0);

  return {
    teamId: team.teamId,
    name: team.name,
    shortCode: team.shortCode,
    logoUrl: team.logoUrl,
    primaryColor: team.primaryColor,
    secondaryColor: team.secondaryColor,
    ownerName: team.ownerName,
    baseXiScore,
    benchBonus,
    totalPenalty: round2(totalPenalty),
    finalScore,
    purseRemainingLakhs: team.purseRemainingLakhs,
    totalSpentLakhs,
    squadCount: squadEntries.length,
    overseasCount: counts.overseas,
    overseasInXI,
    roleCounts: counts.byRole,
    bowlerCountInXI: bowlerCount,
    wkCountInXI: wkCount,
    hasSpin,
    hasPace,
    penalties,
    playingXI: xi,
    playingXiMode: xiMode,
    bench,
    squad: squadEntries,
    topBenchAvg: round2(benchAvg),
  };
}

export function computeSuperlatives(room, teamResults, playerById) {
  const soldItems = (room.auditLog || []).filter((e) => e.eventType === "SOLD" || e.eventType === "RTM_MATCH");
  const auctionSales = soldItems.filter((e) => e.amountLakhs > 0);

  // Most expensive buy
  let mostExpensive = null;
  for (const s of auctionSales) {
    if (!mostExpensive || s.amountLakhs > mostExpensive.amountLakhs) {
      mostExpensive = s;
    }
  }

  // Smartest steal: highest overall_rating / sold_price (lakhs)
  let smartestSteal = null;
  for (const s of auctionSales) {
    const player = playerById.get(s.playerId);
    if (!player) continue;
    const valueIndex = player.overall_rating / Math.max(s.amountLakhs, 1);
    if (!smartestSteal || valueIndex > smartestSteal.valueIndex) {
      smartestSteal = { ...s, player, valueIndex };
    }
  }

  // Biggest spender & most frugal
  const sortedSpend = [...teamResults].sort((a, b) => b.totalSpentLakhs - a.totalSpentLakhs);
  const biggestSpender = sortedSpend[0] || null;
  const mostFrugal = [...teamResults].sort((a, b) => b.purseRemainingLakhs - a.purseRemainingLakhs)[0] || null;

  // Longest bidding war (most individual BID events for a single player)
  const bidCounts = new Map();
  for (const e of room.auditLog || []) {
    if (e.eventType === "BID") {
      bidCounts.set(e.playerId, (bidCounts.get(e.playerId) || 0) + 1);
    }
  }
  let longestWar = null;
  for (const [playerId, count] of bidCounts.entries()) {
    if (!longestWar || count > longestWar.bidCount) {
      const player = playerById.get(playerId);
      const sale = soldItems.find((s) => s.playerId === playerId);
      longestWar = {
        playerId,
        playerName: player?.name || playerId,
        imageUrl: player?.image_url || "/players/default-silhouette.png",
        teamId: sale?.teamId || null,
        amountLakhs: sale?.amountLakhs || 0,
        bidCount: count,
      };
    }
  }

  const fmtPlayer = (entry, extra = {}) => {
    if (!entry) return null;
    const player = entry.player || playerById.get(entry.playerId);
    return {
      playerId: entry.playerId,
      playerName: player?.name || entry.playerName || entry.playerId,
      imageUrl: player?.image_url || "/players/default-silhouette.png",
      teamId: entry.teamId,
      amountLakhs: entry.amountLakhs,
      rating: player?.overall_rating || 0,
      ...extra,
    };
  };

  return {
    mostExpensiveBuy: fmtPlayer(mostExpensive),
    smartestSteal: smartestSteal
      ? fmtPlayer(smartestSteal, {
          stealScore: round2(smartestSteal.valueIndex * 100),
        })
      : null,
    biggestSpender: biggestSpender
      ? {
          teamId: biggestSpender.teamId,
          shortCode: biggestSpender.shortCode,
          name: biggestSpender.name,
          primaryColor: biggestSpender.primaryColor,
          logoUrl: biggestSpender.logoUrl,
          amountLakhs: biggestSpender.totalSpentLakhs,
        }
      : null,
    mostFrugal: mostFrugal
      ? {
          teamId: mostFrugal.teamId,
          shortCode: mostFrugal.shortCode,
          name: mostFrugal.name,
          primaryColor: mostFrugal.primaryColor,
          logoUrl: mostFrugal.logoUrl,
          amountLakhs: mostFrugal.purseRemainingLakhs,
        }
      : null,
    longestBiddingWar: longestWar,
  };
}

export function computeRoomResults(room, playerById, rules) {
  const teamResults = room.teams.map((team) => scoreTeam(team, playerById, rules));
  teamResults.sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.purseRemainingLakhs !== a.purseRemainingLakhs) return b.purseRemainingLakhs - a.purseRemainingLakhs;
    return b.baseXiScore - a.baseXiScore;
  });

  const ranked = teamResults.map((t, idx) => ({ ...t, rank: idx + 1 }));
  const superlatives = computeSuperlatives(room, ranked, playerById);

  return {
    roomId: room.roomId,
    roomName: room.name,
    mode: room.mode,
    endedAt: room.endedAt,
    rankings: ranked,
    superlatives,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
