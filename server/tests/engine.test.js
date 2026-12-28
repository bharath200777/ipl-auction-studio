import assert from "node:assert/strict";
import test from "node:test";
import { PLAYERS, RULES, TEAMS } from "../src/config.js";
import { AuctionEngine } from "../src/engine/auctionEngine.js";
import { getBidIncrement, getNextBidAmount } from "../src/engine/rules.js";
import { computeRoomResults, pickBestPlayingXI, scoreTeam } from "../src/engine/scoring.js";

class MemoryRepo {
  constructor() {
    this.map = new Map();
  }
  getAll() {
    return Array.from(this.map.values());
  }
  get(id) {
    return this.map.get(id) || null;
  }
  set(id, val) {
    this.map.set(id, val);
  }
  delete(id) {
    this.map.delete(id);
  }
}

function createHarness() {
  const repo = new MemoryRepo();
  const events = [];
  const engine = new AuctionEngine({
    repository: repo,
    players: PLAYERS,
    teams: TEAMS,
    rules: RULES,
    onRoomUpdate: () => {},
    onRoomEvent: (roomId, name, payload) => events.push({ roomId, name, payload }),
  });
  return { engine, repo, events };
}

test("bid increment slabs follow IPL rules exactly", () => {
  assert.equal(getBidIncrement(0, RULES), 20);
  assert.equal(getBidIncrement(180, RULES), 20);
  assert.equal(getBidIncrement(200, RULES), 25);
  assert.equal(getBidIncrement(475, RULES), 25);
  assert.equal(getBidIncrement(500, RULES), 50);
  assert.equal(getBidIncrement(1850, RULES), 50);

  assert.equal(getNextBidAmount({ basePriceLakhs: 200, currentBidLakhs: 200, currentBidderTeamId: null }, RULES), 200);
  assert.equal(getNextBidAmount({ basePriceLakhs: 200, currentBidLakhs: 200, currentBidderTeamId: "CSK" }, RULES), 225);
  assert.equal(getNextBidAmount({ basePriceLakhs: 50, currentBidLakhs: 140, currentBidderTeamId: "MI" }, RULES), 160);
  assert.equal(getNextBidAmount({ basePriceLakhs: 200, currentBidLakhs: 650, currentBidderTeamId: "RCB" }, RULES), 700);
});

test("mega full reset disables RTM and gives equal ₹120 Cr purse", () => {
  const { engine } = createHarness();
  const { room } = engine.createRoom({
    mode: "MEGA",
    retentionsEnabled: false,
    rtmEnabled: true, // Should be forced false
  });
  assert.equal(room.rtmEnabled, false);
  assert.equal(room.retentionsEnabled, false);
  assert.equal(room.status, "LOBBY");
  assert.equal(room.queueCount, PLAYERS.length);
  assert.ok(room.teams.every((t) => t.purseRemainingLakhs === 12000 && t.squadCount === 0));
  engine.shutdown();
});

test("mini auction loads retained squads, forces RTM off, and release refunds purse", () => {
  const { engine } = createHarness();
  const { room, adminToken } = engine.createRoom({
    mode: "MINI",
    releasePhaseEnabled: true,
    rtmEnabled: true, // Must be forced false
  });
  assert.equal(room.rtmEnabled, false);
  assert.equal(room.status, "RELEASE");
  const mi = room.teams.find((t) => t.teamId === "MI");
  assert.ok(mi.squadCount >= 2);
  const beforePurse = mi.purseRemainingLakhs;
  const releasedEntry = mi.squad[0];

  // Admin without owning MI must be blocked from releasing MI's players
  const blockedAdmin = engine.releasePlayer({
    roomId: room.roomId,
    teamId: "MI",
    playerId: releasedEntry.playerId,
    adminToken,
  });
  assert.equal(blockedAdmin.ok, false);

  // Claim MI and release with ownerToken
  const miClaim = engine.claimTeam({ roomId: room.roomId, teamId: "MI", ownerName: "MI Owner" });
  assert.equal(miClaim.ok, true);
  const relRes = engine.releasePlayer({
    roomId: room.roomId,
    teamId: "MI",
    playerId: releasedEntry.playerId,
    ownerToken: miClaim.ownerToken,
  });
  assert.equal(relRes.ok, true);
  const miAfter = relRes.room.teams.find((t) => t.teamId === "MI");
  assert.equal(miAfter.purseRemainingLakhs, beforePurse + releasedEntry.priceLakhs);
  assert.equal(miAfter.squadCount, mi.squadCount - 1);
  assert.ok(relRes.room.queueIds.includes(releasedEntry.playerId));
  engine.shutdown();
});

test("simultaneous bidding enforces server authority and rejects stale version", () => {
  const { engine } = createHarness();
  const { room, adminToken } = engine.createRoom({
    mode: "MEGA",
    retentionsEnabled: false,
    teamIds: ["CSK", "MI", "RCB"],
  });

  const cskClaim = engine.claimTeam({ roomId: room.roomId, teamId: "CSK", ownerName: "Owner 1" });
  const miClaim = engine.claimTeam({ roomId: room.roomId, teamId: "MI", ownerName: "Owner 2" });
  assert.equal(cskClaim.ok, true);
  assert.equal(miClaim.ok, true);

  engine.startAuction({ roomId: room.roomId, adminToken });

  // Both owners click at version 0 simultaneously
  const bid1 = engine.placeBid({
    roomId: room.roomId,
    teamId: "CSK",
    ownerToken: cskClaim.ownerToken,
    expectedVersion: 0,
  });
  const bid2 = engine.placeBid({
    roomId: room.roomId,
    teamId: "MI",
    ownerToken: miClaim.ownerToken,
    expectedVersion: 0,
  });

  assert.equal(bid1.ok, true);
  assert.equal(bid1.bidVersion, 1);
  assert.equal(bid2.ok, false);
  assert.equal(bid2.code, "STALE_BID");

  // MI retries with fresh version 1 and succeeds
  const bid3 = engine.placeBid({
    roomId: room.roomId,
    teamId: "MI",
    ownerToken: miClaim.ownerToken,
    expectedVersion: 1,
  });
  assert.equal(bid3.ok, true);
  assert.equal(bid3.bidVersion, 2);
  assert.equal(bid3.bidAmountLakhs, 225);

  // Same leader cannot outbid themselves
  const selfBid = engine.placeBid({
    roomId: room.roomId,
    teamId: "MI",
    ownerToken: miClaim.ownerToken,
  });
  assert.equal(selfBid.ok, false);
  assert.equal(selfBid.code, "ALREADY_LEADING");

  // Purse lockout test
  engine.manualOverride({
    roomId: room.roomId,
    adminToken,
    action: "UPDATE_PURSE",
    payload: { teamId: "CSK", purseRemainingLakhs: 100 },
  });
  const brokeBid = engine.placeBid({
    roomId: room.roomId,
    teamId: "CSK",
    ownerToken: cskClaim.ownerToken,
  });
  assert.equal(brokeBid.ok, false);
  assert.equal(brokeBid.code, "INSUFFICIENT_PURSE");

  engine.shutdown();
});

test("RTM match flow deducts card and undo restores purse & card", () => {
  const { engine, events } = createHarness();
  const { room, adminToken } = engine.createRoom({
    mode: "MEGA",
    retentionsEnabled: true,
    retentionType: "CUSTOM",
    rtmEnabled: true,
    teamIds: ["CSK", "MI", "RCB", "DC", "KKR"],
  });

  // Real IPL rule: with 0 retained in CUSTOM mode, every team starts with 6 RTM cards
  const initialDc = room.teams.find((t) => t.teamId === "DC");
  assert.equal(initialDc.rtmCardsRemaining, 6);

  // Pick a real unretained player formerly with DC so RTM applies cleanly
  const rtmTarget = PLAYERS.find((p) => !p.retained_2027 && p.previous_team_id === "DC");
  assert.ok(rtmTarget, "Expected an unretained former DC player in dataset");
  const internalRoom = engine.getRoom(room.roomId);
  internalRoom.queue = [rtmTarget.player_id, ...internalRoom.queue.filter((id) => id !== rtmTarget.player_id)];
  engine.startAuction({ roomId: room.roomId, adminToken });

  const cskClaim = engine.claimTeam({ roomId: room.roomId, teamId: "CSK", ownerName: "CSK Owner" });
  const dcClaim = engine.claimTeam({ roomId: room.roomId, teamId: "DC", ownerName: "DC Owner" });
  const cskBid = engine.placeBid({ roomId: room.roomId, teamId: "CSK", ownerToken: cskClaim.ownerToken });
  assert.equal(cskBid.ok, true);

  engine.closeCurrentLotNow({ roomId: room.roomId, adminToken });
  const afterClose = engine.serializePublicRoom(engine.getRoom(room.roomId));
  assert.equal(afterClose.currentLot.phase, "RTM_WAIT");
  assert.equal(afterClose.rtmPrompt.eligibleTeamId, "DC");
  assert.ok(events.some((e) => e.name === "rtm_prompt"));

  const dcBefore = afterClose.teams.find((t) => t.teamId === "DC");
  // Stage 1: DC chooses to exercise RTM -> moves to RTM_RAISE for CSK
  const exerciseRes = engine.respondRtm({
    roomId: room.roomId,
    teamId: "DC",
    decision: "EXERCISE",
    ownerToken: dcClaim.ownerToken,
  });
  assert.equal(exerciseRes.ok, true);
  assert.equal(engine.getRoom(room.roomId).currentLot.phase, "RTM_RAISE");

  // Stage 2: CSK raises once by +300L
  const raisedBid = rtmTarget.base_price_lakh + 300;
  const raiseRes = engine.respondRtm({
    roomId: room.roomId,
    teamId: "CSK",
    decision: "RAISE",
    raisedAmountLakhs: raisedBid,
    ownerToken: cskClaim.ownerToken,
  });
  assert.equal(raiseRes.ok, true);
  assert.equal(engine.getRoom(room.roomId).currentLot.phase, "RTM_MATCH_FINAL");

  // Stage 3: DC matches the raised final bid and wins player with 1 RTM card deducted
  const rtmRes = engine.respondRtm({
    roomId: room.roomId,
    teamId: "DC",
    decision: "MATCH",
    ownerToken: dcClaim.ownerToken,
  });
  assert.equal(rtmRes.ok, true);

  const afterRtm = engine.serializePublicRoom(engine.getRoom(room.roomId));
  const dcAfter = afterRtm.teams.find((t) => t.teamId === "DC");
  assert.equal(dcAfter.rtmCardsRemaining, dcBefore.rtmCardsRemaining - 1);
  assert.equal(dcAfter.purseRemainingLakhs, dcBefore.purseRemainingLakhs - raisedBid);
  assert.ok(dcAfter.squad.some((s) => s.playerId === rtmTarget.player_id && s.acquisitionType === "RTM"));

  // Undo restores purse and RTM card
  const undoRes = engine.undoLastPlayer({ roomId: room.roomId, adminToken });
  assert.equal(undoRes.ok, true);
  const afterUndo = engine.serializePublicRoom(engine.getRoom(room.roomId));
  const dcUndo = afterUndo.teams.find((t) => t.teamId === "DC");
  assert.equal(dcUndo.rtmCardsRemaining, dcBefore.rtmCardsRemaining);
  assert.equal(dcUndo.purseRemainingLakhs, dcBefore.purseRemainingLakhs);
  assert.equal(afterUndo.currentLot.playerId, rtmTarget.player_id);

  engine.shutdown();
});

test("end auction guardrails, auto-fill, scoring lock, and 15-min reopen", () => {
  const { engine, events } = createHarness();
  const { room, adminToken } = engine.createRoom({
    mode: "MEGA",
    retentionsEnabled: false,
    teamIds: ["CSK", "MI"],
  });
  const cskClaim = engine.claimTeam({ roomId: room.roomId, teamId: "CSK", ownerName: "CSK" });
  const miClaim = engine.claimTeam({ roomId: room.roomId, teamId: "MI", ownerName: "MI" });
  engine.startAuction({ roomId: room.roomId, adminToken });
  engine.placeBid({ roomId: room.roomId, teamId: "CSK", ownerToken: cskClaim.ownerToken });

  // Active bid blocks direct end
  const blocked1 = engine.endAuction({ roomId: room.roomId, adminToken });
  assert.equal(blocked1.ok, false);
  assert.equal(blocked1.code, "ACTIVE_LOT");

  // Resolving active still warns for below-min squad
  const blocked2 = engine.endAuction({ roomId: room.roomId, adminToken, resolveActive: "FINALIZE" });
  assert.equal(blocked2.ok, false);
  assert.equal(blocked2.code, "BELOW_MIN_SQUAD");

  // Auto-fill and force end enters XI_SELECTION gate first
  const ended = engine.endAuction({ roomId: room.roomId, adminToken, autoFillUnsold: true, force: true });
  assert.equal(ended.ok, true);
  assert.equal(ended.status, "XI_SELECTION");

  // Publishing before teams confirm must be blocked
  const blockedPublish = engine.publishResults({ roomId: room.roomId, adminToken });
  assert.equal(blockedPublish.ok, false);
  assert.equal(blockedPublish.code, "XI_PENDING");
  assert.equal(blockedPublish.pendingTeamIds.length, 2);

  // First team selects Auto XI -> still waiting for second team
  const cskXi = engine.setPlayingXI({
    roomId: room.roomId,
    teamId: "CSK",
    mode: "AUTO",
    ownerToken: cskClaim.ownerToken,
  });
  assert.equal(cskXi.ok, true);
  assert.equal(cskXi.published, false);

  // Second team picks valid custom XI (<= 4 overseas) -> auto-publishes results!
  const miSquad = engine.getRoom(room.roomId).teams.find((t) => t.teamId === "MI").squad;
  const pMap = new Map(PLAYERS.map((p) => [p.player_id, p]));
  let osSeen = 0;
  const miPick = [];
  for (const s of miSquad) {
    if (miPick.length >= 11) break;
    const p = pMap.get(s.playerId);
    if (p?.is_overseas && osSeen >= 4) continue;
    miPick.push(s.playerId);
    if (p?.is_overseas) osSeen += 1;
  }
  const miXi = engine.setPlayingXI({
    roomId: room.roomId,
    teamId: "MI",
    mode: "CUSTOM",
    playerIds: miPick,
    ownerToken: miClaim.ownerToken,
  });
  assert.equal(miXi.ok, true);
  assert.equal(miXi.published, true);
  assert.ok(events.some((e) => e.name === "auction_ended"));
  assert.equal(engine.getRoom(room.roomId).results.rankings.length, 2);

  const lockedBid = engine.placeBid({ roomId: room.roomId, teamId: "MI", ownerToken: miClaim.ownerToken });
  assert.equal(lockedBid.ok, false);

  // Reopen works inside 15-minute window
  const reopen = engine.reopenAuction({ roomId: room.roomId, adminToken });
  assert.equal(reopen.ok, true);
  assert.equal(reopen.room.status, "LIVE");

  engine.shutdown();
});

test("scoring engine enforces max 4 overseas in XI and computes penalties & bonuses", () => {
  const playerById = new Map(PLAYERS.map((p) => [p.player_id, p]));
  const osPlayers = PLAYERS.filter((p) => p.is_overseas).slice(0, 8);
  const indWK = PLAYERS.find((p) => !p.is_overseas && p.role === "WK");
  const indSpin = PLAYERS.find((p) => !p.is_overseas && (p.role === "BOWL" || p.role === "AR") && p.bowling_type === "SPIN");
  const indPace = PLAYERS.find((p) => !p.is_overseas && (p.role === "BOWL" || p.role === "AR") && p.bowling_type === "PACE");
  const indUsed = new Set([indWK?.player_id, indSpin?.player_id, indPace?.player_id]);
  const indExtras = PLAYERS.filter((p) => !p.is_overseas && !indUsed.has(p.player_id)).slice(0, 4);
  const indPlayers = [indWK, indSpin, indPace, ...indExtras].filter(Boolean);

  // 8 overseas stars + 7 Indian players => valid 11-player XI with <= 4 overseas
  const squad = [...osPlayers, ...indPlayers].map((p) => ({
    playerId: p.player_id,
    acquisitionType: "AUCTION",
    priceLakhs: 500,
  }));

  const mockTeam = {
    teamId: "TEST",
    name: "Test XI",
    shortCode: "TST",
    logoUrl: "",
    primaryColor: "#fff",
    secondaryColor: "#000",
    ownerName: "Owner",
    purseRemainingLakhs: 5000,
    squad,
  };

  const { xi, overseasInXI } = pickBestPlayingXI(
    squad.map((s) => playerById.get(s.playerId)),
    RULES
  );
  assert.equal(xi.length, 11);
  assert.ok(overseasInXI <= 4);

  // With only 6 Indian players + 8 overseas, hard cap leaves slot 11 empty (max 10 players)
  const limitedIndian = squad.slice(0, 14);
  const limitedPick = pickBestPlayingXI(
    limitedIndian.map((s) => playerById.get(s.playerId)),
    RULES
  );
  assert.equal(limitedPick.xi.length, 10);
  assert.equal(limitedPick.overseasInXI, 4);

  const scored = scoreTeam(mockTeam, playerById, RULES);
  assert.ok(scored.benchBonus > 0 && scored.benchBonus <= 5);
  assert.ok(scored.finalScore >= 0);

  // Verify missing squad penalty applies when < 18
  assert.ok(scored.penalties.some((p) => p.code === "BELOW_MIN_SQUAD"));

  // Verify computeRoomResults ranks cleanly
  const results = computeRoomResults(
    { roomId: "X", name: "X", mode: "MEGA", endedAt: "", teams: [mockTeam], auditLog: [] },
    playerById,
    RULES
  );
  assert.equal(results.rankings[0].rank, 1);
});

test("public rooms appear in lobby listing while private rooms stay hidden", () => {
  const { engine } = createHarness();
  const pub = engine.createRoom({ name: "Open Hall", visibility: "PUBLIC" });
  const priv = engine.createRoom({ name: "Friends Only", visibility: "PRIVATE" });

  assert.equal(pub.room.visibility, "PUBLIC");
  assert.equal(priv.room.visibility, "PRIVATE");

  const listed = engine.listPublicRooms();
  assert.ok(listed.some((r) => r.roomId === pub.room.roomId));
  assert.ok(!listed.some((r) => r.roomId === priv.room.roomId));

  // Direct lookup by room code/link still works for private rooms
  assert.ok(engine.getRoom(priv.room.roomId));
  engine.shutdown();
});

test("live room chat verifies sender identity and keeps message history", () => {
  const { engine, events } = createHarness();
  const { room, adminToken } = engine.createRoom({ name: "Chat Room", teamIds: ["CSK", "MI"] });
  const csk = engine.claimTeam({ roomId: room.roomId, teamId: "CSK", ownerName: "MS Fan" });

  // Empty message rejected
  const empty = engine.sendChatMessage({ roomId: room.roomId, text: "   " });
  assert.equal(empty.ok, false);

  // Valid owner message carries CSK badge & broadcasts chat_message event
  const sent = engine.sendChatMessage({
    roomId: room.roomId,
    text: "All in for Bumrah!",
    teamId: "CSK",
    ownerToken: csk.ownerToken,
  });
  assert.equal(sent.ok, true);
  assert.equal(sent.message.shortCode, "CSK");
  assert.equal(sent.message.senderName, "MS Fan");
  assert.ok(events.some((e) => e.name === "chat_message" && e.payload.text === "All in for Bumrah!"));

  // Spoof attempt claiming MI without MI's ownerToken gets no MI badge
  const spoof = engine.sendChatMessage({
    roomId: room.roomId,
    text: "Fake MI msg",
    teamId: "MI",
    senderName: "Guest",
    ownerToken: csk.ownerToken,
  });
  assert.equal(spoof.ok, true);
  assert.equal(spoof.message.shortCode, null);

  // Admin host badge works with valid adminToken
  const hostMsg = engine.sendChatMessage({
    roomId: room.roomId,
    text: "Round starting now",
    adminToken,
  });
  assert.equal(hostMsg.ok, true);
  assert.equal(hostMsg.message.isAdmin, true);

  const snap = engine.serializePublicRoom(engine.getRoom(room.roomId));
  assert.equal(snap.chatMessages.length, 3);
  engine.shutdown();
});

test("inactive rooms automatically end after 10 minutes", () => {
  const { engine, events } = createHarness();
  const { room } = engine.createRoom({
    name: "Idle Test Room",
    mode: "MEGA",
    retentionsEnabled: false,
    teamIds: ["CSK", "MI"],
  });

  // 9 minutes idle -> still active
  const stored = engine.getRoom(room.roomId);
  const baseMs = Date.parse(stored.updatedAt);
  assert.deepEqual(engine.checkInactiveRooms(baseMs + 9 * 60 * 1000), []);
  assert.equal(engine.getRoom(room.roomId).status, "LOBBY");

  // 10 minutes idle -> automatically ended
  const ended = engine.checkInactiveRooms(baseMs + 10 * 60 * 1000);
  assert.deepEqual(ended, [room.roomId]);

  const finished = engine.serializePublicRoom(engine.getRoom(room.roomId));
  assert.equal(finished.status, "COMPLETED");
  assert.equal(finished.endedByInactivity, true);
  assert.equal(finished.endReason, "Ended automatically after 10 minutes of inactivity.");
  assert.ok(events.some((e) => (e.event || e.eventName || e.name) === "notice"));
  assert.equal(engine.listPublicRooms().length, 0);

  engine.shutdown();
});
