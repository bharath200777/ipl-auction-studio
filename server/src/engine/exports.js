function csvEscape(val) {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSquadsCsv(room, playerById) {
  const headers = [
    "Team Code",
    "Team Name",
    "Owner",
    "Player ID",
    "Player Name",
    "Role",
    "Country",
    "Overseas",
    "Bowling Type",
    "Overall Rating",
    "Acquisition",
    "Price (Lakhs)",
    "Price (Cr)",
    "Remaining Purse (Lakhs)",
  ];
  const rows = [headers.join(",")];
  for (const team of room.teams) {
    if (!team.squad.length) {
      rows.push(
        [
          team.shortCode,
          team.name,
          team.ownerName || "",
          "",
          "(No players)",
          "",
          "",
          "",
          "",
          "",
          "",
          0,
          "0.00",
          team.purseRemainingLakhs,
        ]
          .map(csvEscape)
          .join(",")
      );
      continue;
    }
    for (const entry of team.squad) {
      const p = playerById.get(entry.playerId);
      if (!p) continue;
      rows.push(
        [
          team.shortCode,
          team.name,
          team.ownerName || "",
          p.player_id,
          p.name,
          p.role,
          p.country,
          p.is_overseas ? "Yes" : "No",
          p.bowling_type,
          p.overall_rating,
          entry.acquisitionType,
          entry.priceLakhs,
          (entry.priceLakhs / 100).toFixed(2),
          team.purseRemainingLakhs,
        ]
          .map(csvEscape)
          .join(",")
      );
    }
  }
  return rows.join("\n");
}

export function buildAuditCsv(room, playerById) {
  const headers = [
    "Timestamp",
    "Round",
    "Event",
    "Player ID",
    "Player Name",
    "Base Price (Lakhs)",
    "Team Code",
    "Amount (Lakhs)",
    "Amount (Cr)",
    "Note",
  ];
  const rows = [headers.join(",")];
  for (const e of room.auditLog || []) {
    const p = playerById.get(e.playerId);
    rows.push(
      [
        e.timestamp,
        e.roundType || "REGULAR",
        e.eventType,
        e.playerId,
        p?.name || e.playerName || e.playerId,
        p?.base_price_lakh ?? e.basePriceLakhs ?? 0,
        e.teamId || "",
        e.amountLakhs ?? 0,
        ((e.amountLakhs ?? 0) / 100).toFixed(2),
        e.note || "",
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  return rows.join("\n");
}
