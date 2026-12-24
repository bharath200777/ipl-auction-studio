import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquare, Send, Shield, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { hexToRgba } from "../lib/format.js";

export function LiveChatDrawer({ open, onClose }) {
  const { room, myTeam, isAdmin, session, emitAction } = useAuction();
  const [text, setText] = useState("");
  const [guestName, setGuestName] = useState(session.ownerName || "");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const messages = room?.chatMessages || [];

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending || !room) return;
    setSending(true);
    try {
      const res = await emitAction("send_chat", {
        roomId: room.roomId,
        text: clean,
        senderName: myTeam?.ownerName || guestName.trim() || (isAdmin ? room.adminName : "Spectator"),
        teamId: myTeam?.teamId || null,
        ownerToken: session.ownerToken,
        adminToken: session.adminToken,
      });
      if (res?.ok) {
        setText("");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-stadium-950/55 backdrop-blur-xs"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-lg flex-col border-l border-white/10 bg-stadium-900/95 backdrop-blur-xl shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <MessageSquare className="h-4 w-4" strokeWidth={1.9} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Live Room Chat</h3>
                  <p className="text-xs text-slate-400">
                    Room {room?.roomId} &middot; {messages.length} message{messages.length === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Close chat"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Messages */}
            <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-6 text-center">
                  <MessageSquare className="mb-2 h-7 w-7 text-slate-600" />
                  <p className="font-display text-sm font-bold text-slate-300">No messages yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Drop banter, react to bidding wars, or talk strategy with the room.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine =
                    (myTeam && m.teamId === myTeam.teamId) ||
                    (!myTeam && isAdmin && m.isAdmin && !m.teamId);
                  const accent = m.teamColor || "#94a3b8";

                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl border px-3.5 py-2.5 ${
                        isMine ? "ml-6 bg-white/[0.06]" : "mr-4 bg-white/[0.03]"
                      }`}
                      style={{
                        borderColor: m.teamId ? hexToRgba(accent, 0.35) : "rgba(255,255,255,0.08)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {m.logoUrl && (
                            <img src={m.logoUrl} alt={m.shortCode} className="h-4 w-4 shrink-0 rounded-full" />
                          )}
                          <span
                            className="truncate font-display text-xs font-bold"
                            style={{ color: m.teamId || m.isAdmin ? accent : "#cbd5e1" }}
                          >
                            {m.shortCode ? `${m.shortCode} · ` : ""}
                            {m.senderName}
                          </span>
                          {m.isAdmin && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-brass-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-brass-300">
                              <Shield className="h-2.5 w-2.5" /> Host
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                          {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-sm leading-snug text-slate-100">{m.text}</p>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="border-t border-white/10 p-3.5 space-y-2">
              {!myTeam && !isAdmin && (
                <input
                  type="text"
                  maxLength={28}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your display name (optional)"
                  className="input-field py-1.5 text-xs"
                />
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={300}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={myTeam ? `Message as ${myTeam.shortCode}...` : "Type a message..."}
                  className="input-field flex-1 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || sending}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brass-400 text-stadium-950 transition hover:bg-brass-300 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between px-1 text-[10px] text-slate-500">
                <span>Press Enter to send</span>
                <span className="font-mono tabular-nums">{text.length}/300</span>
              </div>
            </form>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
