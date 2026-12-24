import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, Shield } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";
import { hexToRgba } from "../lib/format.js";

/**
 * Compact inline Live Room Chat panel embedded directly in the Live Arena
 * (in the former Live Bid Feed slot) so every player can chat while bidding.
 */
export function LiveChatPanel() {
  const { room, myTeam, isAdmin, session, emitAction } = useAuction();
  const [text, setText] = useState("");
  const [guestName, setGuestName] = useState(session.ownerName || "");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const messages = room?.chatMessages || [];

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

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
    <div className="glass-subtle flex flex-col rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" strokeWidth={2} />
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-slate-200">
            Live Chat
          </h3>
        </div>
        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {messages.length} msg{messages.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Scrollable message feed */}
      <div ref={listRef} className="mt-3 h-64 space-y-2 overflow-y-auto overscroll-contain pr-1 md:h-72">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-3 text-center text-xs text-slate-500">
            No messages yet — say hi or react to the live bid!
          </div>
        ) : (
          messages.map((m) => {
            const accent = m.teamColor || "#94a3b8";
            return (
              <div
                key={m.id}
                className="flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
                style={{
                  backgroundColor: "rgba(255,255,255,0.03)",
                  borderColor: m.teamId ? hexToRgba(accent, 0.28) : "rgba(255,255,255,0.06)",
                }}
              >
                {m.logoUrl && (
                  <img src={m.logoUrl} alt={m.shortCode} className="mt-0.5 h-4 w-4 shrink-0 rounded-full" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="font-display text-[11px] font-bold"
                      style={{ color: m.teamId || m.isAdmin ? accent : "#cbd5e1" }}
                    >
                      {m.shortCode ? `${m.shortCode} · ` : ""}
                      {m.senderName}
                    </span>
                    {m.isAdmin && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-brass-400/15 px-1 py-0.5 text-[8px] font-bold uppercase text-brass-300">
                        <Shield className="h-2 w-2" /> Host
                      </span>
                    )}
                    <span className="font-mono text-[9px] text-slate-500 tabular-nums">
                      {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-xs leading-snug text-slate-100">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inline composer */}
      <form onSubmit={handleSend} className="mt-3 flex items-center gap-2.5">
        {!myTeam && !isAdmin && (
          <input
            type="text"
            maxLength={24}
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Name"
            className="input-field w-28 shrink-0 px-3 py-2.5 text-xs"
          />
        )}
        <input
          type="text"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={myTeam ? `Chat as ${myTeam.shortCode}...` : "Send a message..."}
          className="input-field flex-1 px-3.5 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brass-400 text-stadium-950 transition hover:bg-brass-300 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
