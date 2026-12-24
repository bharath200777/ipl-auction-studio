import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sliders, X } from "lucide-react";
import { useAuction } from "../context/AuctionContext.jsx";

export function ManualOverrideModal({ open, onClose }) {
  const { room, meta, session, emitAction, showToast } = useAuction();
  const [tab, setTab] = useState("PURSE");
  const [teamId, setTeamId] = useState(room?.teams?.[0]?.teamId || "CSK");
  const [purseLakhs, setPurseLakhs] = useState(10000);
  const [bidLakhs, setBidLakhs] = useState(room?.currentLot?.currentBidLakhs || 200);
  const [playerId, setPlayerId] = useState(meta.players?.[0]?.player_id || "");
  const [priceLakhs, setPriceLakhs] = useState(200);

  const submit = async () => {
    let payload = {};
    let action = "";
    if (tab === "PURSE") {
      action = "UPDATE_PURSE";
      payload = { teamId, purseRemainingLakhs: Number(purseLakhs) };
    } else if (tab === "BID") {
      action = "OVERRIDE_BID";
      payload = { teamId, amountLakhs: Number(bidLakhs) };
    } else {
      action = "ASSIGN_PLAYER";
      payload = { teamId, playerId, priceLakhs: Number(priceLakhs) };
    }
    const res = await emitAction("admin_override", {
      roomId: room.roomId,
      adminToken: session.adminToken,
      action,
      payload,
    });
    if (res?.ok) {
      showToast("Manual override applied.", "success");
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stadium-950/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="glass-panel w-full max-w-md rounded-3xl p-6"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sliders className="h-5 w-5 text-brass-400" />
                <h3 className="font-display text-lg font-bold text-white">Manual Override</h3>
              </div>
              <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-stadium-950/70 p-1">
              {[
                ["PURSE", "Edit Purse"],
                ["BID", "Override Bid"],
                ["ASSIGN", "Assign Player"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    tab === k ? "bg-brass-400 text-stadium-950" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">Franchise</label>
                <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="input-field">
                  {(room?.teams || []).map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      {t.shortCode} &mdash; {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {tab === "PURSE" && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    New Remaining Purse (Lakhs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={purseLakhs}
                    onChange={(e) => setPurseLakhs(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
              )}

              {tab === "BID" && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Override Leading Bid (Lakhs)
                  </label>
                  <input
                    type="number"
                    min={room?.currentLot?.basePriceLakhs || 0}
                    step={25}
                    value={bidLakhs}
                    onChange={(e) => setBidLakhs(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
              )}

              {tab === "ASSIGN" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-300">Player</label>
                    <select value={playerId} onChange={(e) => setPlayerId(e.target.value)} className="input-field">
                      {(meta.players || []).map((p) => (
                        <option key={p.player_id} value={p.player_id}>
                          {p.name} ({p.role}, OVR {p.overall_rating})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-300">Price (Lakhs)</label>
                    <input
                      type="number"
                      min={0}
                      step={25}
                      value={priceLakhs}
                      onChange={(e) => setPriceLakhs(e.target.value)}
                      className="input-field font-mono"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button onClick={onClose} className="btn-ghost">
                Cancel
              </button>
              <button onClick={submit} className="btn-primary">
                Apply Override
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
