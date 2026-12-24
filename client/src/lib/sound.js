/**
 * Subtle broadcast-style Web Audio chimes (bid pulse, hammer gavel, unsold, countdown tick).
 * Zero external MP3 dependencies; respects user mute toggle.
 */
class BroadcastAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration = 0.09, type = "triangle", gainPeak = 0.06, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playBid() {
    this.tone(520, 0.08, "triangle", 0.055, 0);
    this.tone(740, 0.1, "sine", 0.04, 0.045);
  }

  playTick() {
    this.tone(880, 0.045, "sine", 0.03, 0);
  }

  playSold() {
    this.tone(180, 0.14, "square", 0.06, 0);
    this.tone(523.25, 0.18, "triangle", 0.06, 0.06);
    this.tone(659.25, 0.22, "triangle", 0.055, 0.14);
    this.tone(783.99, 0.36, "sine", 0.05, 0.22);
  }

  playUnsold() {
    this.tone(240, 0.16, "sawtooth", 0.035, 0);
    this.tone(175, 0.24, "triangle", 0.045, 0.12);
  }

  playRtm() {
    this.tone(440, 0.12, "triangle", 0.05, 0);
    this.tone(660, 0.16, "triangle", 0.055, 0.09);
  }
}

export const broadcastAudio = new BroadcastAudio();
