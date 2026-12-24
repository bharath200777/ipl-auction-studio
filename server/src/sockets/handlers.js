function safeAck(ack, payload) {
  if (typeof ack === "function") ack(payload);
}

export function registerSocketHandlers(io, engine) {
  io.on("connection", (socket) => {
    socket.on("join_room", ({ roomId } = {}, ack) => {
      const normalized = String(roomId || "").toUpperCase();
      const room = engine.getRoom(normalized);
      if (!room) {
        return safeAck(ack, { ok: false, error: "Room not found." });
      }
      socket.join(normalized);
      safeAck(ack, { ok: true, room: engine.serializePublicRoom(room) });
    });

    socket.on("leave_room", ({ roomId } = {}) => {
      const normalized = String(roomId || "").toUpperCase();
      if (normalized) socket.leave(normalized);
    });

    socket.on("claim_team", (payload = {}, ack) => {
      const res = engine.claimTeam(payload);
      safeAck(ack, res);
    });

    socket.on("place_bid", (payload = {}, ack) => {
      const res = engine.placeBid(payload);
      safeAck(ack, res);
    });

    socket.on("toggle_retention", (payload = {}, ack) => {
      const res = engine.toggleCustomRetention(payload);
      safeAck(ack, res);
    });

    socket.on("release_player", (payload = {}, ack) => {
      const res = engine.releasePlayer(payload);
      safeAck(ack, res);
    });

    socket.on("respond_rtm", (payload = {}, ack) => {
      const res = engine.respondRtm(payload);
      safeAck(ack, res);
    });

    socket.on("set_playing_xi", (payload = {}, ack) => {
      const res = engine.setPlayingXI(payload);
      safeAck(ack, res);
    });

    socket.on("admin_start", (payload = {}, ack) => {
      safeAck(ack, engine.startAuction(payload));
    });

    socket.on("admin_next", (payload = {}, ack) => {
      safeAck(ack, engine.nextPlayer(payload));
    });

    socket.on("admin_toggle_pause", (payload = {}, ack) => {
      safeAck(ack, engine.togglePause(payload));
    });

    socket.on("admin_update_timer", (payload = {}, ack) => {
      safeAck(ack, engine.updateTimerConfig(payload));
    });

    socket.on("admin_close_lot", (payload = {}, ack) => {
      safeAck(ack, engine.closeCurrentLotNow(payload));
    });

    socket.on("admin_skip", (payload = {}, ack) => {
      safeAck(ack, engine.skipPlayer(payload));
    });

    socket.on("admin_undo", (payload = {}, ack) => {
      safeAck(ack, engine.undoLastPlayer(payload));
    });

    socket.on("admin_accelerated_round", (payload = {}, ack) => {
      safeAck(ack, engine.startAcceleratedRound(payload));
    });

    socket.on("admin_override", (payload = {}, ack) => {
      safeAck(ack, engine.manualOverride(payload));
    });

    socket.on("admin_end_auction", (payload = {}, ack) => {
      safeAck(ack, engine.endAuction(payload));
    });

    socket.on("admin_publish_results", (payload = {}, ack) => {
      safeAck(ack, engine.publishResults(payload));
    });

    socket.on("admin_reopen_auction", (payload = {}, ack) => {
      safeAck(ack, engine.reopenAuction(payload));
    });

    socket.on("send_chat", (payload = {}, ack) => {
      safeAck(ack, engine.sendChatMessage(payload));
    });

    socket.on("disconnect", () => {
      // Connections drop gracefully; claimed teams keep ownership via ownerToken
    });
  });
}
