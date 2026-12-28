import crypto from "node:crypto";
import { getBidIncrement, getNextBidAmount, getRetentionSlabPrice, getTeamCounts, validateBid } from "./rules.js";
import { computeRoomResults } from "./scoring.js";

const REOPEN_WINDOW_MS = 15 * 60 * 1000;
const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;
const INACTIVITY_SWEEP_MS = 30 * 1000;

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function nowIso() {
  return new Date().toISOString();
}

export class AuctionEngine {
  constructor({ repository, players, teams, rules, onRoomUpdate, onRoomEvent }) {
    this.repo = repository;
    this.players = players;
    this.teamsTemplate = teams;
    this.rules = rules;
    this.playerById = new Map(players.map((p) => [p.player_id, p]));
    this.onRoomUpdate = onRoomUpdate || (() => {});
    this.onRoomEvent = onRoomEvent || (() => {});
    this.timers = new Map(); // roomId -> IntervalHandle
    this.actionLocks = new Set(); // lightweight per-room guard against re-entrancy
    this.inactivityTimer = null;
  }

  /** Re-arm ticking for any in-progress rooms loaded from disk on boot. */
  bootstrap() {
    for (const room of this.repo.getAll()) {
      if (room.status === "LIVE" || room.status === "RETENTION" || room.status === "RELEASE") {
        // Pause on server restart so nobody loses a player unexpectedly
        room.paused = true;
        this.repo.set(room.roomId, room);
      }
    }
    // Sweep inactive rooms every 30s and auto-end after 10 minutes of inactivity
    if (this.inactivityTimer) clearInterval(this.inactivityTimer);
    this.inactivityTimer = setInterval(() => this.checkInactiveRooms(), INACTIVITY_SWEEP_MS);
    this.inactivityTimer.unref?.();
    this.checkInactiveRooms();
  }

  shutdown() {
    if (this.inactivityTimer) {
      clearInterval(this.inactivityTimer);
      this.inactivityTimer = null;
    }
    for (const handle of this.timers.values()) {
      clearInterval(handle);
    }
    this.timers.clear();
  }

  /** Automatically end any non-completed room idle for >= 10 minutes. */
  checkInactiveRooms(nowMs = Date.now()) {
    const endedRoomIds = [];
    for (const room of this.repo.getAll()) {
      if (room.status === "COMPLETED") continue;
      const lastActivityMs = Date.parse(room.updatedAt || room.createdAt || "");
      if (!Number.isFinite(lastActivityMs) || lastActivityMs <= 0) continue;
      if (nowMs - lastActivityMs < INACTIVITY_TIMEOUT_MS) continue;

      this.stopTicker(room.roomId);
      room.paused = true;
      room.currentLot = null;
      room.rtmPrompt = null;
      room.endedByInactivity = true;
      room.endReason = "Ended automatically after 10 minutes of inactivity.";
      this.publishResultsInternal(room);
      this.repo.set(room.roomId, room);
      this.emitEvent(room.roomId, "notice", { message: room.endReason });
      this.emitUpdate(room);
      endedRoomIds.push(room.roomId);
    }
    return endedRoomIds;
  }

  getRoom(roomId) {
    return this.repo.get(String(roomId || "").toUpperCase());
  }

  listPublicRooms() {
    return this.repo
      .getAll()
      .filter((r) => (r.visibility || "PUBLIC") === "PUBLIC" && r.status !== "COMPLETED")
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .map((r) => ({
        roomId: r.roomId,
        name: r.name,
        mode: r.mode,
        visibility: r.visibility || "PUBLIC",
        status: r.status,
        teamCount: r.teams.length,
        claimedTeams: r.teams.filter((t) => Boolean(t.ownerName)).length,
        soldCount: r.soldPlayerIds.length,
        poolCount: r.queue.length + (r.currentLot ? 1 : 0),
        rtmEnabled: r.rtmEnabled,
        retentionsEnabled: r.retentionsEnabled,
        createdAt: r.createdAt,
      }));
  }

  createRoom(options = {}) {
    const mode = options.mode === "MINI" ? "MINI" : "MEGA";
    const visibility = options.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC";
    const retentionsEnabled = mode === "MINI" ? true : Boolean(options.retentionsEnabled);
    let retentionType = "NONE";
    if (mode === "MINI") {
      retentionType = "AUTO";
    } else if (retentionsEnabled) {
      retentionType = options.retentionType === "CUSTOM" ? "CUSTOM" : "AUTO";
    }
    // Rules: RTM is ONLY allowed in Mega Auction with Retentions ON
    const rtmEnabled = mode === "MEGA" && retentionsEnabled ? Boolean(options.rtmEnabled) : false;
    const releasePhaseEnabled = mode === "MINI" ? Boolean(options.releasePhaseEnabled) : false;

    const initialPurseLakhs = Number(options.initialPurseLakhs) || this.rules.initial_purse_lakhs || 12000;
    const rawTimer = Number(options.bidTimerSeconds);
    const bidTimerSeconds = Number.isFinite(rawTimer)
      ? Math.max(5, Math.min(15, Math.round(rawTimer)))
      : this.rules.timer.initial_seconds || 15;
    const resetTimerSeconds = Math.max(4, Math.min(bidTimerSeconds, 10));
    const requestedTeamIds = Array.isArray(options.teamIds) && options.teamIds.length >= 2 ? options.teamIds : null;
    const selectedTemplates = requestedTeamIds
      ? this.teamsTemplate.filter((t) => requestedTeamIds.includes(t.team_id))
      : this.teamsTemplate;
    const teamTemplates = selectedTemplates.length >= 2 ? selectedTemplates : this.teamsTemplate;

    let roomId = makeRoomCode();
    while (this.repo.get(roomId)) {
      roomId = makeRoomCode();
    }

    const adminToken = crypto.randomBytes(18).toString("hex");
    const adminName = String(options.adminName || "Auctioneer").trim().slice(0, 32) || "Auctioneer";

    const teams = teamTemplates.map((tpl) => ({
      teamId: tpl.team_id,
      name: tpl.name,
      shortCode: tpl.short_code,
      logoUrl: tpl.logo_url,
      primaryColor: tpl.primary_color,
      secondaryColor: tpl.secondary_color,
      homeCity: tpl.home_city || "",
      ownerName: null,
      ownerTokenHash: null,
      purseInitialLakhs: initialPurseLakhs,
      purseRemainingLakhs: initialPurseLakhs,
      rtmCardsRemaining: rtmEnabled ? (this.rules.retention?.default_rtm_cards ?? 1) : 0,
      playingXiMode: "AUTO",
      customXiIds: [],
      playingXiConfirmed: false,
      squad: [],
    }));

    const teamMap = new Map(teams.map((t) => [t.teamId, t]));
    const retainedIds = new Set();
    const auditLog = [];

    // Pre-load 2027 retained squads when AUTO retention or MINI auction
    const maxRet = this.rules.retention?.max_custom_retentions ?? 6;
    if (retentionType === "AUTO") {
      // In MEGA + AUTO mode, cap each team at max 6 highest-paid retained players (real IPL Mega rule).
      // In MINI mode, carry over the entire existing 2027 squad.
      const candidates = this.players.filter(
        (p) => p.retained_2027 && p.previous_team_id && teamMap.has(p.previous_team_id)
      );
      if (mode === "MEGA") {
        candidates.sort((a, b) => (b.retention_price_lakh || 0) - (a.retention_price_lakh || 0) || b.overall_rating - a.overall_rating);
      }

      for (const p of candidates) {
        const team = teamMap.get(p.previous_team_id);
        if (mode === "MEGA" && team.squad.length >= maxRet) continue;
        const price = Number(p.retention_price_lakh) || this.rules.retention?.slabs_lakhs?.[0] || 1100;
        if (team.purseRemainingLakhs >= price) {
          team.purseRemainingLakhs -= price;
          team.squad.push({
            playerId: p.player_id,
            acquisitionType: mode === "MINI" ? "CARRIED" : "RETAINED",
            priceLakhs: price,
            acquiredAt: nowIso(),
          });
          retainedIds.add(p.player_id);
          auditLog.push({
            id: crypto.randomUUID(),
            timestamp: nowIso(),
            roundType: "RETENTION",
            eventType: "RETAIN",
            playerId: p.player_id,
            playerName: p.name,
            basePriceLakhs: p.base_price_lakh,
            teamId: team.teamId,
            amountLakhs: price,
            note: mode === "MINI" ? "Carried over from 2027 squad" : "Auto-retained (2027 top core)",
          });
        }
      }
    }

    // Real IPL RTM rule: total retentions + RTM cards = 6 per franchise
    for (const team of teams) {
      team.rtmCardsRemaining = rtmEnabled ? Math.max(0, maxRet - team.squad.length) : 0;
    }

    const queue = this.players
      .filter((p) => !retainedIds.has(p.player_id))
      .map((p) => p.player_id);

    const status =
      mode === "MEGA" && retentionType === "CUSTOM"
        ? "RETENTION"
        : mode === "MINI" && releasePhaseEnabled
          ? "RELEASE"
          : "LOBBY";

    const room = {
      roomId,
      name: String(options.name || "IPL 2027 Mega Auction").trim().slice(0, 60) || "IPL 2027 Mega Auction",
      mode,
      visibility,
      retentionsEnabled,
      retentionType,
      rtmEnabled,
      releasePhaseEnabled,
      status,
      roundType: "REGULAR",
      paused: status === "LOBBY",
      phaseSecondsLeft:
        status === "RETENTION"
          ? this.rules.timer.retention_phase_seconds
          : status === "RELEASE"
            ? this.rules.timer.release_phase_seconds
            : 0,
      phaseEndsAt:
        status === "RETENTION"
          ? Date.now() + this.rules.timer.retention_phase_seconds * 1000
          : status === "RELEASE"
            ? Date.now() + this.rules.timer.release_phase_seconds * 1000
            : null,
      adminName,
      adminTokenHash: hashToken(adminToken),
      queue,
      unsoldPlayerIds: [],
      soldPlayerIds: Array.from(retainedIds),
      currentLot: null,
      rtmPrompt: null,
      lastFinalized: null,
      lastBanner: null,
      teams,
      auditLog,
      chatMessages: [],
      results: null,
      endedAt: null,
      reopenExpiresAt: null,
      timerConfig: {
        initialSeconds: bidTimerSeconds,
        resetSeconds: resetTimerSeconds,
      },
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };

    this.repo.set(roomId, room);
    if (status === "RETENTION" || status === "RELEASE") {
      this.ensureTicker(roomId);
    }

    return {
      room: this.serializePublicRoom(room),
      adminToken,
    };
  }

  verifyAdmin(room, adminToken) {
    if (!room || !adminToken) return false;
    return room.adminTokenHash === hashToken(adminToken);
  }

  claimTeam({ roomId, teamId, ownerName, ownerToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    const team = room.teams.find((t) => t.teamId === teamId);
    if (!team) return { ok: false, error: "Franchise not found in this room." };

    const cleanName = String(ownerName || "").trim().slice(0, 28) || team.shortCode;
    // Allow reconnect if owner provides matching ownerToken
    if (team.ownerTokenHash && ownerToken && team.ownerTokenHash === hashToken(ownerToken)) {
      team.ownerName = cleanName;
      room.updatedAt = nowIso();
      this.repo.set(room.roomId, room);
      this.emitUpdate(room);
      return { ok: true, ownerToken, teamId: team.teamId, room: this.serializePublicRoom(room) };
    }
    if (team.ownerName && team.ownerTokenHash) {
      return { ok: false, error: `${team.shortCode} is already claimed by ${team.ownerName}.` };
    }

    const newOwnerToken = crypto.randomBytes(16).toString("hex");
    team.ownerName = cleanName;
    team.ownerTokenHash = hashToken(newOwnerToken);
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, ownerToken: newOwnerToken, teamId: team.teamId, room: this.serializePublicRoom(room) };
  }

  verifyTeamOwner(room, teamId, ownerToken) {
    const team = room.teams.find((t) => t.teamId === teamId);
    if (!team || !team.ownerTokenHash || !ownerToken) return false;
    return team.ownerTokenHash === hashToken(ownerToken);
  }

  sendChatMessage({ roomId, text, senderName, teamId, ownerToken, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };

    const cleanText = String(text || "").trim().slice(0, 300);
    if (!cleanText) return { ok: false, error: "Message cannot be empty." };

    // Resolve trusted sender identity (never spoof another team's badge)
    let verifiedTeam = null;
    if (teamId && ownerToken && this.verifyTeamOwner(room, teamId, ownerToken)) {
      verifiedTeam = room.teams.find((t) => t.teamId === teamId) || null;
    }
    const isAdmin = this.verifyAdmin(room, adminToken);
    const resolvedName = verifiedTeam?.ownerName
      || String(senderName || (isAdmin ? room.adminName : "Spectator")).trim().slice(0, 28)
      || "Spectator";

    const msg = {
      id: crypto.randomUUID(),
      text: cleanText,
      senderName: resolvedName,
      teamId: verifiedTeam?.teamId || null,
      shortCode: verifiedTeam?.shortCode || null,
      teamColor: verifiedTeam?.primaryColor || (isAdmin ? "#d4a64a" : "#94a3b8"),
      logoUrl: verifiedTeam?.logoUrl || null,
      isAdmin,
      timestamp: nowIso(),
    };

    if (!Array.isArray(room.chatMessages)) room.chatMessages = [];
    room.chatMessages.push(msg);
    if (room.chatMessages.length > 200) {
      room.chatMessages = room.chatMessages.slice(-200);
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitEvent(room.roomId, "chat_message", msg);
    return { ok: true, message: msg };
  }

  toggleCustomRetention({ roomId, teamId, playerId, ownerToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status !== "RETENTION") return { ok: false, error: "Retention phase is not active." };
    if (!this.verifyTeamOwner(room, teamId, ownerToken)) {
      return { ok: false, error: "Only the owner of this franchise can retain or remove its players." };
    }
    const team = room.teams.find((t) => t.teamId === teamId);
    const player = this.playerById.get(playerId);
    if (!team || !player) return { ok: false, error: "Invalid team or player." };

    const existingIdx = team.squad.findIndex((s) => s.playerId === playerId);
    if (existingIdx !== -1) {
      // Un-retain & refund full purse, re-calculate slabs cleanly
      const removed = team.squad.splice(existingIdx, 1)[0];
      team.purseRemainingLakhs += removed.priceLakhs;
      room.soldPlayerIds = room.soldPlayerIds.filter((id) => id !== playerId);
      if (!room.queue.includes(playerId)) room.queue.unshift(playerId);
      // Re-index remaining custom retention prices to match slabs
      this.rebalanceRetentionSlabs(team);
      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: "RETENTION",
        eventType: "RELEASE",
        playerId,
        playerName: player.name,
        basePriceLakhs: player.base_price_lakh,
        teamId: team.teamId,
        amountLakhs: removed.priceLakhs,
        note: "Removed from custom retentions",
      });
    } else {
      const maxRet = this.rules.retention?.max_custom_retentions ?? 6;
      if (team.squad.length >= maxRet) {
        return { ok: false, error: `Maximum ${maxRet} retentions allowed.` };
      }
      if (player.previous_team_id && player.previous_team_id !== teamId) {
        return { ok: false, error: "You can only retain players from your franchise." };
      }
      const alreadyOwned = room.teams.some((t) => t.squad.some((s) => s.playerId === playerId));
      if (alreadyOwned) return { ok: false, error: "Player is already retained." };

      const slabPrice = getRetentionSlabPrice(team.squad.length, this.rules);
      if (team.purseRemainingLakhs < slabPrice) {
        return { ok: false, error: "Insufficient purse for next retention slab." };
      }
      team.purseRemainingLakhs -= slabPrice;
      team.squad.push({
        playerId,
        acquisitionType: "RETAINED",
        priceLakhs: slabPrice,
        acquiredAt: nowIso(),
      });
      room.queue = room.queue.filter((id) => id !== playerId);
      if (!room.soldPlayerIds.includes(playerId)) room.soldPlayerIds.push(playerId);
      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: "RETENTION",
        eventType: "RETAIN",
        playerId,
        playerName: player.name,
        basePriceLakhs: player.base_price_lakh,
        teamId: team.teamId,
        amountLakhs: slabPrice,
        note: `Custom retention slab #${team.squad.length}`,
      });
    }

    // Keep RTM cards synced with real IPL rule: max(0, 6 - retained)
    if (room.rtmEnabled) {
      const maxRet = this.rules.retention?.max_custom_retentions ?? 6;
      team.rtmCardsRemaining = Math.max(0, maxRet - team.squad.length);
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, room: this.serializePublicRoom(room) };
  }

  setPlayingXI({ roomId, teamId, mode, playerIds, ownerToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyTeamOwner(room, teamId, ownerToken)) {
      return { ok: false, error: "Only the owner of this franchise can update its Playing XI." };
    }
    const team = room.teams.find((t) => t.teamId === teamId);
    if (!team) return { ok: false, error: "Franchise not found." };

    if (mode === "AUTO") {
      team.playingXiMode = "AUTO";
      team.customXiIds = [];
    } else {
      const xiSize = this.rules.scoring?.xi_size ?? 11;
      const maxOverseasXI = this.rules.squad_limits?.max_overseas_xi ?? 4;
      const ownedSet = new Set(team.squad.map((s) => s.playerId));
      const uniqueIds = Array.from(new Set(Array.isArray(playerIds) ? playerIds : []));

      if (uniqueIds.length === 0) {
        return { ok: false, error: "Select at least 1 player for your custom Playing XI." };
      }
      if (uniqueIds.length > xiSize) {
        return { ok: false, error: `Playing XI cannot exceed ${xiSize} players.` };
      }
      let overseasCount = 0;
      for (const id of uniqueIds) {
        if (!ownedSet.has(id)) {
          return { ok: false, error: "All Playing XI players must belong to your squad." };
        }
        const player = this.playerById.get(id);
        if (player?.is_overseas) overseasCount += 1;
      }
      if (overseasCount > maxOverseasXI) {
        return { ok: false, error: `Playing XI cannot have more than ${maxOverseasXI} overseas players.` };
      }
      team.playingXiMode = "CUSTOM";
      team.customXiIds = uniqueIds;
    }

    team.playingXiConfirmed = true;

    // Auto-publish results once every franchise has locked their Playing XI
    const allConfirmed = room.teams.every((t) => Boolean(t.playingXiConfirmed));
    if (room.status === "XI_SELECTION" && allConfirmed) {
      this.publishResultsInternal(room);
      this.repo.set(room.roomId, room);
      this.emitUpdate(room);
      return {
        ok: true,
        playingXiMode: team.playingXiMode,
        customXiIds: team.customXiIds,
        playingXiConfirmed: true,
        published: true,
      };
    }

    if (room.status === "COMPLETED") {
      room.results = computeRoomResults(room, this.playerById, this.rules);
    }
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return {
      ok: true,
      playingXiMode: team.playingXiMode,
      customXiIds: team.customXiIds,
      playingXiConfirmed: true,
      published: false,
    };
  }

  rebalanceRetentionSlabs(team) {
    let spent = 0;
    team.squad.forEach((entry, idx) => {
      if (entry.acquisitionType === "RETAINED") {
        entry.priceLakhs = getRetentionSlabPrice(idx, this.rules);
      }
      spent += entry.priceLakhs;
    });
    team.purseRemainingLakhs = Math.max(0, team.purseInitialLakhs - spent);
  }

  releasePlayer({ roomId, teamId, playerId, ownerToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status !== "RELEASE") return { ok: false, error: "Release phase is not active." };
    if (!this.verifyTeamOwner(room, teamId, ownerToken)) {
      return { ok: false, error: "Only the owner of this franchise can release its players." };
    }
    const team = room.teams.find((t) => t.teamId === teamId);
    const idx = team?.squad.findIndex((s) => s.playerId === playerId) ?? -1;
    if (!team || idx === -1) return { ok: false, error: "Player is not in your squad." };

    const [removed] = team.squad.splice(idx, 1);
    team.purseRemainingLakhs += removed.priceLakhs;
    room.soldPlayerIds = room.soldPlayerIds.filter((id) => id !== playerId);
    if (!room.queue.includes(playerId)) room.queue.unshift(playerId);

    const player = this.playerById.get(playerId);
    room.auditLog.push({
      id: crypto.randomUUID(),
      timestamp: nowIso(),
      roundType: "RELEASE",
      eventType: "RELEASE",
      playerId,
      playerName: player?.name || playerId,
      basePriceLakhs: player?.base_price_lakh || 0,
      teamId: team.teamId,
      amountLakhs: removed.priceLakhs,
      note: "Released to auction pool",
    });

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, room: this.serializePublicRoom(room) };
  }

  startAuction({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.status === "COMPLETED") return { ok: false, error: "Auction is already completed." };

    room.status = "LIVE";
    room.paused = false;
    room.phaseEndsAt = null;
    room.phaseSecondsLeft = 0;
    room.lastBanner = null;

    if (!room.currentLot && room.queue.length > 0) {
      this.presentNextPlayerInternal(room);
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.ensureTicker(room.roomId);
    this.emitUpdate(room);
    return { ok: true, room: this.serializePublicRoom(room) };
  }

  nextPlayer({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.status !== "LIVE") return { ok: false, error: "Auction is not live." };
    if (room.currentLot && room.currentLot.phase !== "SOLD" && room.currentLot.phase !== "UNSOLD") {
      return { ok: false, error: "Finish or skip the current player first." };
    }
    if (room.queue.length === 0) {
      return { ok: false, error: "Auction pool is empty. Start the Accelerated Round or end the auction." };
    }
    this.presentNextPlayerInternal(room);
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.ensureTicker(room.roomId);
    this.emitUpdate(room);
    return { ok: true, room: this.serializePublicRoom(room) };
  }

  presentNextPlayerInternal(room) {
    const nextId = room.queue.shift();
    if (!nextId) {
      room.currentLot = null;
      return;
    }
    const player = this.playerById.get(nextId);
    if (!player) {
      room.currentLot = null;
      return;
    }
    const initialSecs =
      room.roundType === "ACCELERATED"
        ? Math.max(8, Math.floor(room.timerConfig.initialSeconds * 0.67))
        : room.timerConfig.initialSeconds;

    room.currentLot = {
      playerId: player.player_id,
      basePriceLakhs: player.base_price_lakh,
      currentBidLakhs: player.base_price_lakh,
      currentBidderTeamId: null,
      bidCount: 0,
      bidHistory: [],
      phase: "BIDDING",
      bidVersion: 0,
      timerSeconds: initialSecs,
      timerEndsAt: Date.now() + initialSecs * 1000,
      pausedRemainingMs: null,
      roundType: room.roundType,
    };
    room.rtmPrompt = null;
    room.paused = false;
    room.lastBanner = null;
  }

  placeBid({ roomId, teamId, ownerToken, adminToken, expectedVersion }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (this.actionLocks.has(room.roomId)) {
      return { ok: false, error: "Bid processing, try again." };
    }
    this.actionLocks.add(room.roomId);

    try {
      if (room.status !== "LIVE") return { ok: false, error: "Auction is not live." };
      if (room.paused) return { ok: false, error: "Timer is paused by the auctioneer." };
      if (!room.currentLot || !["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(room.currentLot.phase)) {
        return { ok: false, error: "Bidding is closed for this player." };
      }
      if (!this.verifyTeamOwner(room, teamId, ownerToken, adminToken)) {
        return { ok: false, error: "You can only bid for your own franchise." };
      }

      const lot = room.currentLot;
      // Optional optimistic concurrency guard to prevent double-spend or blind jump on simultaneous click
      if (typeof expectedVersion === "number" && expectedVersion !== lot.bidVersion) {
        return {
          ok: false,
          code: "STALE_BID",
          error: "Another franchise just placed a higher bid. Check the new amount and bid again.",
          currentBidLakhs: lot.currentBidLakhs,
          bidVersion: lot.bidVersion,
        };
      }

      const team = room.teams.find((t) => t.teamId === teamId);
      const player = this.playerById.get(lot.playerId);
      const bidAmountLakhs = getNextBidAmount(lot, this.rules);

      const validation = validateBid({
        team,
        player,
        bidAmountLakhs,
        currentBidderTeamId: lot.currentBidderTeamId,
        rules: this.rules,
        playerById: this.playerById,
      });
      if (!validation.ok) {
        return { ok: false, code: validation.code, error: validation.reason };
      }

      // Commit bid atomically
      const resetSecs =
        room.roundType === "ACCELERATED"
          ? Math.max(6, Math.floor(room.timerConfig.resetSeconds * 0.7))
          : room.timerConfig.resetSeconds;

      lot.currentBidLakhs = bidAmountLakhs;
      lot.currentBidderTeamId = team.teamId;
      lot.bidCount += 1;
      lot.bidVersion += 1;
      lot.phase = "BIDDING";
      lot.timerSeconds = resetSecs;
      lot.timerEndsAt = Date.now() + resetSecs * 1000;
      lot.bidHistory.unshift({
        teamId: team.teamId,
        amountLakhs: bidAmountLakhs,
        timestamp: nowIso(),
        version: lot.bidVersion,
      });
      if (lot.bidHistory.length > 15) lot.bidHistory.length = 15;

      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: room.roundType,
        eventType: "BID",
        playerId: player.player_id,
        playerName: player.name,
        basePriceLakhs: player.base_price_lakh,
        teamId: team.teamId,
        amountLakhs: bidAmountLakhs,
        note: `Bid #${lot.bidCount}`,
      });

      room.updatedAt = nowIso();
      this.repo.set(room.roomId, room);
      this.emitEvent(room.roomId, "bid_placed", {
        playerId: player.player_id,
        teamId: team.teamId,
        amountLakhs: bidAmountLakhs,
        bidVersion: lot.bidVersion,
      });
      this.emitUpdate(room);
      return { ok: true, bidAmountLakhs, bidVersion: lot.bidVersion };
    } finally {
      this.actionLocks.delete(room.roomId);
    }
  }

  respondRtm({ roomId, teamId, decision, raisedAmountLakhs, ownerToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    const phase = room.currentLot?.phase;
    if (!room.rtmPrompt || !["RTM_WAIT", "RTM_RAISE", "RTM_MATCH_FINAL"].includes(phase)) {
      return { ok: false, error: "No RTM decision is currently pending." };
    }

    const rtmSecs = this.rules.timer.rtm_seconds ?? 15;
    const prompt = room.rtmPrompt;

    // Stage 1: Former franchise decides whether to exercise RTM
    if (phase === "RTM_WAIT") {
      if (prompt.eligibleTeamId !== teamId) {
        return { ok: false, error: "Only the eligible franchise can exercise this RTM." };
      }
      if (!this.verifyTeamOwner(room, prompt.eligibleTeamId, ownerToken)) {
        return { ok: false, error: "Only the owner of the eligible franchise can decide this RTM." };
      }
      if (decision === "EXERCISE" || decision === "MATCH") {
        // Real 2025 IPL rule: highest bidder gets ONE final chance to raise the bid
        room.currentLot.phase = "RTM_RAISE";
        room.currentLot.timerSeconds = rtmSecs;
        room.currentLot.timerEndsAt = Date.now() + rtmSecs * 1000;
        prompt.stage = "RAISE";
        prompt.expiresAt = room.currentLot.timerEndsAt;
        this.emitEvent(room.roomId, "rtm_prompt", prompt);
      } else {
        this.finalizeLot(room, {
          winningTeamId: prompt.highestBidderTeamId,
          amountLakhs: prompt.amountLakhs,
          acquisitionType: "AUCTION",
          usedRtm: false,
          rtmPassedBy: prompt.eligibleTeamId,
        });
      }
    }
    // Stage 2: Highest bidder gets ONE final raise opportunity
    else if (phase === "RTM_RAISE") {
      if (prompt.highestBidderTeamId !== teamId) {
        return { ok: false, error: "Only the highest bidder can make the final RTM raise." };
      }
      if (!this.verifyTeamOwner(room, prompt.highestBidderTeamId, ownerToken)) {
        return { ok: false, error: "Only the owner of the highest bidding franchise can raise." };
      }
      const highTeam = room.teams.find((t) => t.teamId === prompt.highestBidderTeamId);
      if (decision === "RAISE") {
        const raised = Math.round(Number(raisedAmountLakhs));
        if (!Number.isFinite(raised) || raised <= prompt.amountLakhs) {
          return { ok: false, error: "Final raise must be higher than the current bid." };
        }
        if (raised > (highTeam?.purseRemainingLakhs ?? 0)) {
          return { ok: false, error: "Insufficient purse for this final raise." };
        }
        prompt.amountLakhs = raised;
        prompt.raised = true;
        room.currentLot.currentBidLakhs = raised;
        room.auditLog.push({
          id: crypto.randomUUID(),
          timestamp: nowIso(),
          roundType: room.roundType,
          eventType: "BID",
          playerId: prompt.playerId,
          playerName: prompt.playerName,
          basePriceLakhs: room.currentLot.basePriceLakhs,
          teamId: prompt.highestBidderTeamId,
          amountLakhs: raised,
          note: "Final RTM counter-raise",
        });
      }
      // Move to Stage 3: former franchise matches final price or declines
      room.currentLot.phase = "RTM_MATCH_FINAL";
      room.currentLot.timerSeconds = rtmSecs;
      room.currentLot.timerEndsAt = Date.now() + rtmSecs * 1000;
      prompt.stage = "FINAL_MATCH";
      prompt.expiresAt = room.currentLot.timerEndsAt;
      this.emitEvent(room.roomId, "rtm_prompt", prompt);
    }
    // Stage 3: Former franchise matches final (possibly raised) price or declines
    else if (phase === "RTM_MATCH_FINAL") {
      if (prompt.eligibleTeamId !== teamId) {
        return { ok: false, error: "Only the eligible franchise can match the final RTM bid." };
      }
      if (!this.verifyTeamOwner(room, prompt.eligibleTeamId, ownerToken)) {
        return { ok: false, error: "Only the owner of the eligible franchise can decide this RTM." };
      }
      const eligibleTeam = room.teams.find((t) => t.teamId === prompt.eligibleTeamId);
      if (decision === "MATCH") {
        if ((eligibleTeam?.purseRemainingLakhs ?? 0) < prompt.amountLakhs) {
          return { ok: false, error: "Insufficient purse to match the raised RTM bid." };
        }
        this.finalizeLot(room, {
          winningTeamId: prompt.eligibleTeamId,
          amountLakhs: prompt.amountLakhs,
          acquisitionType: "RTM",
          usedRtm: true,
        });
      } else {
        this.finalizeLot(room, {
          winningTeamId: prompt.highestBidderTeamId,
          amountLakhs: prompt.amountLakhs,
          acquisitionType: "AUCTION",
          usedRtm: false,
          rtmPassedBy: prompt.eligibleTeamId,
        });
      }
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true };
  }

  togglePause({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.status === "COMPLETED") return { ok: false, error: "Auction already ended." };

    room.paused = !room.paused;
    const now = Date.now();
    if (room.paused) {
      if (room.currentLot?.timerEndsAt) {
        room.currentLot.pausedRemainingMs = Math.max(0, room.currentLot.timerEndsAt - now);
      }
      if (room.phaseEndsAt) {
        room.phaseSecondsLeft = Math.max(0, Math.ceil((room.phaseEndsAt - now) / 1000));
      }
    } else {
      if (room.currentLot && room.currentLot.pausedRemainingMs != null) {
        room.currentLot.timerEndsAt = now + Math.max(1000, room.currentLot.pausedRemainingMs);
        room.currentLot.pausedRemainingMs = null;
      }
      if (room.status === "RETENTION" || room.status === "RELEASE") {
        room.phaseEndsAt = now + Math.max(1000, room.phaseSecondsLeft * 1000);
      }
      this.ensureTicker(room.roomId);
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, paused: room.paused };
  }

  updateTimerConfig({ roomId, adminToken, bidTimerSeconds }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    const parsed = Number(bidTimerSeconds);
    if (!Number.isFinite(parsed)) return { ok: false, error: "Invalid timer value." };

    const initialSeconds = Math.max(5, Math.min(15, Math.round(parsed)));
    const resetSeconds = Math.max(4, Math.min(initialSeconds, 10));
    room.timerConfig = { initialSeconds, resetSeconds };

    // If a live lot currently has more seconds remaining than the new cap, clamp it immediately
    if (
      room.currentLot &&
      ["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(room.currentLot.phase) &&
      room.currentLot.timerSeconds > initialSeconds
    ) {
      room.currentLot.timerSeconds = initialSeconds;
      if (room.paused) {
        room.currentLot.pausedRemainingMs = initialSeconds * 1000;
      } else {
        room.currentLot.timerEndsAt = Date.now() + initialSeconds * 1000;
      }
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, timerConfig: room.timerConfig };
  }

  closeCurrentLotNow({ roomId, adminToken, markUnsold = false }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (!room.currentLot) return { ok: false, error: "No active player on the block." };

    if (markUnsold || !room.currentLot.currentBidderTeamId) {
      this.markCurrentLotUnsold(room);
    } else {
      this.closeBiddingOrPromptRtm(room);
    }
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true };
  }

  skipPlayer({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (!room.currentLot) return { ok: false, error: "No active player to skip." };

    const skippedId = room.currentLot.playerId;
    if (!room.unsoldPlayerIds.includes(skippedId)) {
      room.unsoldPlayerIds.push(skippedId);
    }
    const player = this.playerById.get(skippedId);
    room.auditLog.push({
      id: crypto.randomUUID(),
      timestamp: nowIso(),
      roundType: room.roundType,
      eventType: "UNSOLD",
      playerId: skippedId,
      playerName: player?.name || skippedId,
      basePriceLakhs: room.currentLot.basePriceLakhs,
      teamId: null,
      amountLakhs: 0,
      note: "Skipped by auctioneer",
    });
    room.lastFinalized = {
      type: "UNSOLD",
      playerId: skippedId,
      teamId: null,
      amountLakhs: 0,
      usedRtm: false,
    };
    room.lastBanner = {
      type: "UNSOLD",
      playerId: skippedId,
      playerName: player?.name || skippedId,
      teamId: null,
      amountLakhs: 0,
      at: Date.now(),
    };
    room.currentLot = null;
    room.rtmPrompt = null;
    if (room.queue.length > 0) {
      this.presentNextPlayerInternal(room);
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitEvent(room.roomId, "hammer_drop", room.lastBanner);
    this.emitUpdate(room);
    return { ok: true };
  }

  undoLastPlayer({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (!room.lastFinalized) return { ok: false, error: "Nothing to undo yet." };

    const last = room.lastFinalized;
    const player = this.playerById.get(last.playerId);
    if (!player) return { ok: false, error: "Player record missing." };

    // Push currently live player back to front of queue if one is active
    if (room.currentLot && room.currentLot.playerId !== last.playerId) {
      room.queue.unshift(room.currentLot.playerId);
    }

    if (last.type === "SOLD" || last.type === "RTM") {
      const team = room.teams.find((t) => t.teamId === last.teamId);
      if (team) {
        const sqIdx = team.squad.findIndex((s) => s.playerId === last.playerId);
        if (sqIdx !== -1) {
          const [removed] = team.squad.splice(sqIdx, 1);
          team.purseRemainingLakhs += removed.priceLakhs;
        }
        if (last.usedRtm) {
          team.rtmCardsRemaining += 1;
        }
      }
      room.soldPlayerIds = room.soldPlayerIds.filter((id) => id !== last.playerId);
    } else if (last.type === "UNSOLD") {
      room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => id !== last.playerId);
    }

    room.auditLog.push({
      id: crypto.randomUUID(),
      timestamp: nowIso(),
      roundType: room.roundType,
      eventType: "UNDO",
      playerId: last.playerId,
      playerName: player.name,
      basePriceLakhs: player.base_price_lakh,
      teamId: last.teamId,
      amountLakhs: last.amountLakhs,
      note: "Reverted by auctioneer and returned to block",
    });

    // Place undone player straight back on the block
    room.currentLot = {
      playerId: player.player_id,
      basePriceLakhs: player.base_price_lakh,
      currentBidLakhs: player.base_price_lakh,
      currentBidderTeamId: null,
      bidCount: 0,
      bidHistory: [],
      phase: "BIDDING",
      bidVersion: 0,
      timerSeconds: room.timerConfig.initialSeconds,
      timerEndsAt: Date.now() + room.timerConfig.initialSeconds * 1000,
      pausedRemainingMs: null,
      roundType: room.roundType,
    };
    room.paused = true;
    room.currentLot.pausedRemainingMs = room.timerConfig.initialSeconds * 1000;
    room.rtmPrompt = null;
    room.lastFinalized = null;
    room.lastBanner = null;
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true };
  }

  startAcceleratedRound({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.unsoldPlayerIds.length === 0) {
      return { ok: false, error: "No unsold players available for the accelerated round." };
    }
    if (room.currentLot && !["SOLD", "UNSOLD"].includes(room.currentLot.phase)) {
      return { ok: false, error: "Complete the active player first." };
    }

    room.roundType = "ACCELERATED";
    const unsoldCopy = [...room.unsoldPlayerIds];
    room.unsoldPlayerIds = [];
    room.queue = [...unsoldCopy, ...room.queue];
    room.status = "LIVE";
    this.presentNextPlayerInternal(room);
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.ensureTicker(room.roomId);
    this.emitUpdate(room);
    return { ok: true, count: unsoldCopy.length };
  }

  manualOverride({ roomId, adminToken, action, payload }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };

    if (action === "UPDATE_PURSE") {
      const team = room.teams.find((t) => t.teamId === payload?.teamId);
      const amount = Number(payload?.purseRemainingLakhs);
      if (!team || !Number.isFinite(amount) || amount < 0) {
        return { ok: false, error: "Invalid team or purse value." };
      }
      team.purseRemainingLakhs = Math.round(amount);
    } else if (action === "OVERRIDE_BID") {
      if (!room.currentLot) return { ok: false, error: "No active player on the block." };
      const team = room.teams.find((t) => t.teamId === payload?.teamId);
      const amount = Number(payload?.amountLakhs);
      if (!team || !Number.isFinite(amount) || amount < room.currentLot.basePriceLakhs) {
        return { ok: false, error: "Invalid override team or bid amount." };
      }
      room.currentLot.currentBidderTeamId = team.teamId;
      room.currentLot.currentBidLakhs = Math.round(amount);
      room.currentLot.bidVersion += 1;
      room.currentLot.timerEndsAt = Date.now() + room.timerConfig.resetSeconds * 1000;
      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: room.roundType,
        eventType: "MANUAL",
        playerId: room.currentLot.playerId,
        playerName: this.playerById.get(room.currentLot.playerId)?.name || "",
        basePriceLakhs: room.currentLot.basePriceLakhs,
        teamId: team.teamId,
        amountLakhs: Math.round(amount),
        note: "Manual bid override by admin",
      });
    } else if (action === "ASSIGN_PLAYER") {
      const team = room.teams.find((t) => t.teamId === payload?.teamId);
      const player = this.playerById.get(payload?.playerId);
      const priceLakhs = Math.round(Number(payload?.priceLakhs) || 0);
      if (!team || !player || priceLakhs < 0) {
        return { ok: false, error: "Invalid team, player, or price." };
      }
      // Remove from any existing squad first & refund
      for (const t of room.teams) {
        const i = t.squad.findIndex((s) => s.playerId === player.player_id);
        if (i !== -1) {
          const [old] = t.squad.splice(i, 1);
          t.purseRemainingLakhs += old.priceLakhs;
        }
      }
      team.purseRemainingLakhs = Math.max(0, team.purseRemainingLakhs - priceLakhs);
      team.squad.push({
        playerId: player.player_id,
        acquisitionType: "MANUAL",
        priceLakhs,
        acquiredAt: nowIso(),
      });
      room.queue = room.queue.filter((id) => id !== player.player_id);
      room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => id !== player.player_id);
      if (!room.soldPlayerIds.includes(player.player_id)) room.soldPlayerIds.push(player.player_id);
      if (room.currentLot?.playerId === player.player_id) room.currentLot = null;
      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: room.roundType,
        eventType: "MANUAL",
        playerId: player.player_id,
        playerName: player.name,
        basePriceLakhs: player.base_price_lakh,
        teamId: team.teamId,
        amountLakhs: priceLakhs,
        note: "Manually assigned by admin",
      });
    } else {
      return { ok: false, error: "Unknown override action." };
    }

    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true };
  }

  getEndAuctionCheck(room) {
    const minPlayers = this.rules.squad_limits.min_players;
    const activeLot =
      room.currentLot && !["SOLD", "UNSOLD"].includes(room.currentLot.phase)
        ? {
            playerId: room.currentLot.playerId,
            playerName: this.playerById.get(room.currentLot.playerId)?.name || room.currentLot.playerId,
            currentBidLakhs: room.currentLot.currentBidLakhs,
            currentBidderTeamId: room.currentLot.currentBidderTeamId,
            phase: room.currentLot.phase,
          }
        : null;

    const belowMinTeams = room.teams
      .map((t) => ({
        teamId: t.teamId,
        shortCode: t.shortCode,
        name: t.name,
        squadCount: t.squad.length,
        needed: Math.max(0, minPlayers - t.squad.length),
      }))
      .filter((t) => t.needed > 0);

    return {
      soldCount: room.soldPlayerIds.length,
      unsoldCount: room.unsoldPlayerIds.length,
      remainingCount: room.queue.length + (activeLot ? 1 : 0),
      activeLot,
      belowMinTeams,
      minPlayers,
    };
  }

  endAuction({ roomId, adminToken, resolveActive, force = false, autoFillUnsold = false, skipXiGate = false }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };

    // Guardrail 1: Active Bid Check
    if (room.currentLot && !["SOLD", "UNSOLD"].includes(room.currentLot.phase)) {
      if (resolveActive === "FINALIZE") {
        if (room.currentLot.currentBidderTeamId) {
          this.finalizeLot(room, {
            winningTeamId: room.currentLot.currentBidderTeamId,
            amountLakhs: room.currentLot.currentBidLakhs,
            acquisitionType: "AUCTION",
          });
        } else {
          this.markCurrentLotUnsold(room);
        }
      } else if (resolveActive === "UNSOLD") {
        this.markCurrentLotUnsold(room);
      } else {
        return {
          ok: false,
          code: "ACTIVE_LOT",
          error: "A player is currently on the block. Finalize or mark them Unsold before ending.",
          check: this.getEndAuctionCheck(room),
        };
      }
    }

    // Guardrail 2: Auto-fill missing slots with unsold/remaining base-price players if requested
    if (autoFillUnsold) {
      this.autoFillTeams(room);
    }

    const check = this.getEndAuctionCheck(room);
    // Guardrail 3: Squad Minimum Warning unless force=true
    if (check.belowMinTeams.length > 0 && !force) {
      return {
        ok: false,
        code: "BELOW_MIN_SQUAD",
        error: "One or more franchises are below the minimum squad size.",
        check,
      };
    }

    room.paused = true;
    room.currentLot = null;
    room.rtmPrompt = null;
    this.stopTicker(room.roomId);

    // Move to mandatory Playing XI selection gate before publishing results
    if (!skipXiGate) {
      room.status = "XI_SELECTION";
      for (const t of room.teams) {
        if (typeof t.playingXiConfirmed !== "boolean") {
          t.playingXiConfirmed = false;
        }
      }
      room.updatedAt = nowIso();
      this.repo.set(room.roomId, room);
      this.emitUpdate(room);
      return { ok: true, status: "XI_SELECTION" };
    }

    this.publishResultsInternal(room);
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, status: "COMPLETED", results: room.results };
  }

  publishResults({ roomId, adminToken, force = false }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.status === "COMPLETED") return { ok: true, results: room.results };

    const pending = room.teams.filter((t) => !t.playingXiConfirmed);
    if (pending.length > 0 && !force) {
      return {
        ok: false,
        code: "XI_PENDING",
        error: `Waiting for ${pending.map((t) => t.shortCode).join(", ")} to select or auto-select their Playing XI.`,
        pendingTeamIds: pending.map((t) => t.teamId),
      };
    }

    // If admin forces publish (e.g., disconnected owner), auto-select Best XI for pending teams
    for (const t of pending) {
      t.playingXiMode = "AUTO";
      t.customXiIds = [];
      t.playingXiConfirmed = true;
    }

    this.publishResultsInternal(room);
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, results: room.results };
  }

  publishResultsInternal(room) {
    room.status = "COMPLETED";
    room.paused = true;
    room.currentLot = null;
    room.rtmPrompt = null;
    room.endedAt = nowIso();
    room.reopenExpiresAt = new Date(Date.now() + REOPEN_WINDOW_MS).toISOString();
    room.results = computeRoomResults(room, this.playerById, this.rules);
    room.updatedAt = nowIso();
    this.stopTicker(room.roomId);
    this.emitEvent(room.roomId, "auction_ended", {
      roomId: room.roomId,
      endedAt: room.endedAt,
      results: room.results,
    });
  }

  autoFillTeams(room) {
    const minPlayers = this.rules.squad_limits.min_players;
    const maxOverseas = this.rules.squad_limits.max_overseas;
    const pool = [...room.unsoldPlayerIds, ...room.queue]
      .filter((id, idx, arr) => arr.indexOf(id) === idx)
      .map((id) => this.playerById.get(id))
      .filter(Boolean)
      .sort((a, b) => a.base_price_lakh - b.base_price_lakh || b.overall_rating - a.overall_rating);

    const usedIds = new Set();
    for (const team of room.teams) {
      const counts = getTeamCounts(team, this.playerById);
      let currentTotal = counts.total;
      let currentOverseas = counts.overseas;

      for (const p of pool) {
        if (currentTotal >= minPlayers) break;
        if (usedIds.has(p.player_id)) continue;
        if (p.is_overseas && currentOverseas >= maxOverseas) continue;
        if (team.purseRemainingLakhs < p.base_price_lakh) continue;

        team.purseRemainingLakhs -= p.base_price_lakh;
        team.squad.push({
          playerId: p.player_id,
          acquisitionType: "AUTO_FILL",
          priceLakhs: p.base_price_lakh,
          acquiredAt: nowIso(),
        });
        usedIds.add(p.player_id);
        currentTotal += 1;
        if (p.is_overseas) currentOverseas += 1;
        if (!room.soldPlayerIds.includes(p.player_id)) room.soldPlayerIds.push(p.player_id);
        room.auditLog.push({
          id: crypto.randomUUID(),
          timestamp: nowIso(),
          roundType: "AUTO_FILL",
          eventType: "SOLD",
          playerId: p.player_id,
          playerName: p.name,
          basePriceLakhs: p.base_price_lakh,
          teamId: team.teamId,
          amountLakhs: p.base_price_lakh,
          note: "Auto-filled at base price before closing",
        });
      }
    }

    room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => !usedIds.has(id));
    room.queue = room.queue.filter((id) => !usedIds.has(id));
  }

  reopenAuction({ roomId, adminToken }) {
    const room = this.getRoom(roomId);
    if (!room) return { ok: false, error: "Room not found." };
    if (!this.verifyAdmin(room, adminToken)) return { ok: false, error: "Admin authorization required." };
    if (room.status !== "COMPLETED") return { ok: false, error: "Auction is not completed." };
    if (!room.reopenExpiresAt || Date.now() > new Date(room.reopenExpiresAt).getTime()) {
      return { ok: false, error: "The 15-minute re-open window has expired." };
    }

    room.status = "LIVE";
    room.paused = true;
    room.endedAt = null;
    room.reopenExpiresAt = null;
    room.updatedAt = nowIso();
    this.repo.set(room.roomId, room);
    this.emitUpdate(room);
    return { ok: true, room: this.serializePublicRoom(room) };
  }

  closeBiddingOrPromptRtm(room) {
    const lot = room.currentLot;
    if (!lot) return;
    if (!lot.currentBidderTeamId) {
      this.markCurrentLotUnsold(room);
      return;
    }

    const player = this.playerById.get(lot.playerId);
    const prevTeam = player?.previous_team_id
      ? room.teams.find((t) => t.teamId === player.previous_team_id)
      : null;

    const rtmEligible =
      room.rtmEnabled &&
      prevTeam &&
      prevTeam.teamId !== lot.currentBidderTeamId &&
      prevTeam.rtmCardsRemaining > 0 &&
      validateBid({
        team: prevTeam,
        player,
        bidAmountLakhs: lot.currentBidLakhs,
        currentBidderTeamId: null,
        rules: this.rules,
        playerById: this.playerById,
      }).ok;

    if (rtmEligible) {
      const rtmSecs = this.rules.timer.rtm_seconds ?? 15;
      lot.phase = "RTM_WAIT";
      lot.timerSeconds = rtmSecs;
      lot.timerEndsAt = Date.now() + rtmSecs * 1000;
      room.rtmPrompt = {
        stage: "INTENT",
        playerId: player.player_id,
        playerName: player.name,
        eligibleTeamId: prevTeam.teamId,
        highestBidderTeamId: lot.currentBidderTeamId,
        originalAmountLakhs: lot.currentBidLakhs,
        amountLakhs: lot.currentBidLakhs,
        raised: false,
        expiresAt: lot.timerEndsAt,
      };
      this.emitEvent(room.roomId, "rtm_prompt", room.rtmPrompt);
      return;
    }

    this.finalizeLot(room, {
      winningTeamId: lot.currentBidderTeamId,
      amountLakhs: lot.currentBidLakhs,
      acquisitionType: "AUCTION",
      usedRtm: false,
    });
  }

  finalizeLot(room, { winningTeamId, amountLakhs, acquisitionType = "AUCTION", usedRtm = false, rtmPassedBy = null }) {
    const lot = room.currentLot;
    if (!lot) return;
    const team = room.teams.find((t) => t.teamId === winningTeamId);
    const player = this.playerById.get(lot.playerId);
    if (!team || !player) return;

    team.purseRemainingLakhs = Math.max(0, team.purseRemainingLakhs - amountLakhs);
    if (usedRtm && team.rtmCardsRemaining > 0) {
      team.rtmCardsRemaining -= 1;
    }
    team.squad.push({
      playerId: player.player_id,
      acquisitionType,
      priceLakhs: amountLakhs,
      acquiredAt: nowIso(),
    });
    if (!room.soldPlayerIds.includes(player.player_id)) room.soldPlayerIds.push(player.player_id);
    room.unsoldPlayerIds = room.unsoldPlayerIds.filter((id) => id !== player.player_id);

    if (rtmPassedBy) {
      room.auditLog.push({
        id: crypto.randomUUID(),
        timestamp: nowIso(),
        roundType: room.roundType,
        eventType: "RTM_PASS",
        playerId: player.player_id,
        playerName: player.name,
        basePriceLakhs: lot.basePriceLakhs,
        teamId: rtmPassedBy,
        amountLakhs,
        note: "Declined RTM",
      });
    }

    room.auditLog.push({
      id: crypto.randomUUID(),
      timestamp: nowIso(),
      roundType: room.roundType,
      eventType: usedRtm ? "RTM_MATCH" : "SOLD",
      playerId: player.player_id,
      playerName: player.name,
      basePriceLakhs: lot.basePriceLakhs,
      teamId: team.teamId,
      amountLakhs,
      note: usedRtm ? "Matched via RTM card" : `Sold after ${lot.bidCount} bid(s)`,
    });

    lot.phase = "SOLD";
    lot.timerEndsAt = null;
    lot.currentBidderTeamId = team.teamId;
    room.rtmPrompt = null;
    room.lastFinalized = {
      type: usedRtm ? "RTM" : "SOLD",
      playerId: player.player_id,
      teamId: team.teamId,
      amountLakhs,
      usedRtm,
    };
    room.lastBanner = {
      type: usedRtm ? "RTM" : "SOLD",
      playerId: player.player_id,
      playerName: player.name,
      imageUrl: player.image_url,
      teamId: team.teamId,
      teamShortCode: team.shortCode,
      teamColor: team.primaryColor,
      amountLakhs,
      at: Date.now(),
    };
    this.emitEvent(room.roomId, "hammer_drop", room.lastBanner);
  }

  markCurrentLotUnsold(room) {
    const lot = room.currentLot;
    if (!lot) return;
    const player = this.playerById.get(lot.playerId);
    if (!room.unsoldPlayerIds.includes(lot.playerId)) {
      room.unsoldPlayerIds.push(lot.playerId);
    }
    room.auditLog.push({
      id: crypto.randomUUID(),
      timestamp: nowIso(),
      roundType: room.roundType,
      eventType: "UNSOLD",
      playerId: lot.playerId,
      playerName: player?.name || lot.playerId,
      basePriceLakhs: lot.basePriceLakhs,
      teamId: null,
      amountLakhs: 0,
      note: "No qualifying bids",
    });

    lot.phase = "UNSOLD";
    lot.timerEndsAt = null;
    room.rtmPrompt = null;
    room.lastFinalized = {
      type: "UNSOLD",
      playerId: lot.playerId,
      teamId: null,
      amountLakhs: 0,
      usedRtm: false,
    };
    room.lastBanner = {
      type: "UNSOLD",
      playerId: lot.playerId,
      playerName: player?.name || lot.playerId,
      imageUrl: player?.image_url || "/players/default-silhouette.png",
      teamId: null,
      amountLakhs: 0,
      at: Date.now(),
    };
    this.emitEvent(room.roomId, "hammer_drop", room.lastBanner);
  }

  ensureTicker(roomId) {
    if (this.timers.has(roomId)) return;
    const handle = setInterval(() => this.tickRoom(roomId), 250);
    this.timers.set(roomId, handle);
  }

  stopTicker(roomId) {
    const handle = this.timers.get(roomId);
    if (handle) {
      clearInterval(handle);
      this.timers.delete(roomId);
    }
  }

  tickRoom(roomId) {
    const room = this.getRoom(roomId);
    if (!room || room.paused || room.status === "COMPLETED" || room.status === "LOBBY") {
      return;
    }

    const now = Date.now();
    let changed = false;

    // Handle Retention / Release phase timer
    if ((room.status === "RETENTION" || room.status === "RELEASE") && room.phaseEndsAt) {
      const rem = Math.max(0, Math.ceil((room.phaseEndsAt - now) / 1000));
      if (rem !== room.phaseSecondsLeft) {
        room.phaseSecondsLeft = rem;
        changed = true;
      }
      if (rem <= 0) {
        room.status = "LIVE";
        room.phaseEndsAt = null;
        if (!room.currentLot && room.queue.length > 0) {
          this.presentNextPlayerInternal(room);
        }
        changed = true;
      }
    }

    // Handle Live lot timer
    if (room.status === "LIVE" && room.currentLot) {
      const lot = room.currentLot;
      if (["RTM_WAIT", "RTM_RAISE", "RTM_MATCH_FINAL"].includes(lot.phase) && lot.timerEndsAt) {
        const rem = Math.max(0, Math.ceil((lot.timerEndsAt - now) / 1000));
        if (rem !== lot.timerSeconds) {
          lot.timerSeconds = rem;
          changed = true;
        }
        if (rem <= 0 && room.rtmPrompt) {
          if (lot.phase === "RTM_RAISE") {
            // Timeout on raise -> proceed to final match at current bid
            const rtmSecs = this.rules.timer.rtm_seconds ?? 15;
            lot.phase = "RTM_MATCH_FINAL";
            lot.timerSeconds = rtmSecs;
            lot.timerEndsAt = now + rtmSecs * 1000;
            room.rtmPrompt.stage = "FINAL_MATCH";
            room.rtmPrompt.expiresAt = lot.timerEndsAt;
          } else {
            // Timeout on intent or final match -> award to highest bidder
            this.finalizeLot(room, {
              winningTeamId: room.rtmPrompt.highestBidderTeamId,
              amountLakhs: room.rtmPrompt.amountLakhs,
              acquisitionType: "AUCTION",
              usedRtm: false,
              rtmPassedBy: room.rtmPrompt.eligibleTeamId,
            });
          }
          changed = true;
        }
      } else if (["BIDDING", "GOING_ONCE", "GOING_TWICE"].includes(lot.phase) && lot.timerEndsAt) {
        const rem = Math.max(0, Math.ceil((lot.timerEndsAt - now) / 1000));
        const onceAt = this.rules.timer.going_once_at ?? 6;
        const twiceAt = this.rules.timer.going_twice_at ?? 3;
        let nextPhase = "BIDDING";
        if (rem <= twiceAt) nextPhase = "GOING_TWICE";
        else if (rem <= onceAt) nextPhase = "GOING_ONCE";

        if (rem !== lot.timerSeconds || nextPhase !== lot.phase) {
          lot.timerSeconds = rem;
          lot.phase = nextPhase;
          changed = true;
        }
        if (rem <= 0) {
          this.closeBiddingOrPromptRtm(room);
          changed = true;
        }
      } else if ((lot.phase === "SOLD" || lot.phase === "UNSOLD") && room.lastBanner) {
        // Auto-advance to next player after brief 2.0s celebration stamp
        if (now - room.lastBanner.at >= 2000 && room.queue.length > 0) {
          this.presentNextPlayerInternal(room);
          changed = true;
        }
      }
    }

    if (changed) {
      room.updatedAt = nowIso();
      this.repo.set(room.roomId, room);
      this.emitUpdate(room);
    }
  }

  emitUpdate(room) {
    this.onRoomUpdate(room.roomId, this.serializePublicRoom(room));
  }

  emitEvent(roomId, eventName, payload) {
    this.onRoomEvent(roomId, eventName, payload);
  }

  serializePublicRoom(room) {
    const currentPlayer = room.currentLot ? this.playerById.get(room.currentLot.playerId) || null : null;
    const nextPlayerId = room.queue[0] || null;
    const nextPlayer = nextPlayerId ? this.playerById.get(nextPlayerId) || null : null;
    const nextBidAmountLakhs = room.currentLot ? getNextBidAmount(room.currentLot, this.rules) : 0;
    const bidIncrementLakhs = room.currentLot
      ? room.currentLot.currentBidderTeamId
        ? getBidIncrement(room.currentLot.currentBidLakhs, this.rules)
        : 0
      : 0;

    return {
      roomId: room.roomId,
      name: room.name,
      mode: room.mode,
      visibility: room.visibility || "PUBLIC",
      retentionsEnabled: room.retentionsEnabled,
      retentionType: room.retentionType,
      rtmEnabled: room.rtmEnabled,
      releasePhaseEnabled: room.releasePhaseEnabled,
      status: room.status,
      roundType: room.roundType,
      paused: room.paused,
      phaseSecondsLeft: room.phaseSecondsLeft,
      phaseEndsAt: room.phaseEndsAt,
      adminName: room.adminName,
      queueIds: room.queue,
      queueCount: room.queue.length,
      soldPlayerIds: room.soldPlayerIds,
      unsoldPlayerIds: room.unsoldPlayerIds,
      currentLot: room.currentLot
        ? {
            ...room.currentLot,
            player: currentPlayer,
            nextBidAmountLakhs,
            bidIncrementLakhs,
          }
        : null,
      nextPlayer,
      rtmPrompt: room.rtmPrompt,
      lastBanner: room.lastBanner,
      canUndo: Boolean(room.lastFinalized),
      endedByInactivity: Boolean(room.endedByInactivity),
      endReason: room.endReason || null,
      lastFinalized: room.lastFinalized,
      teams: room.teams.map((t) => {
        const counts = getTeamCounts(t, this.playerById);
        return {
          teamId: t.teamId,
          name: t.name,
          shortCode: t.shortCode,
          logoUrl: t.logoUrl,
          primaryColor: t.primaryColor,
          secondaryColor: t.secondaryColor,
          homeCity: t.homeCity,
          ownerName: t.ownerName,
          claimed: Boolean(t.ownerName),
          purseInitialLakhs: t.purseInitialLakhs,
          purseRemainingLakhs: t.purseRemainingLakhs,
          totalSpentLakhs: t.purseInitialLakhs - t.purseRemainingLakhs,
          rtmCardsRemaining: t.rtmCardsRemaining,
          playingXiMode: t.playingXiMode || "AUTO",
          customXiIds: t.customXiIds || [],
          playingXiConfirmed: Boolean(t.playingXiConfirmed),
          squad: t.squad,
          squadCount: counts.total,
          overseasCount: counts.overseas,
          roleCounts: counts.byRole,
        };
      }),
      auditLog: room.auditLog.slice(-150).reverse(),
      auditTotalCount: room.auditLog.length,
      chatMessages: (room.chatMessages || []).slice(-100),
      results: room.results,
      endedAt: room.endedAt,
      reopenExpiresAt: room.reopenExpiresAt,
      canReopen: Boolean(
        room.status === "COMPLETED" && room.reopenExpiresAt && Date.now() <= new Date(room.reopenExpiresAt).getTime()
      ),
      serverTime: Date.now(),
      rules: this.rules,
      endCheck: this.getEndAuctionCheck(room),
    };
  }
}
