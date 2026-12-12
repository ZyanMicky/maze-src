// Original WebAudio synthesis for Lantern Depths: a slow plucked-string
// descent theme whose root note drops with each depth, plus every effect
// built from oscillators and filtered noise. No audio files, no network.
export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.nextNoteAt = 0;
    this.noteIndex = 0;
    this.depth = 0;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.nextNoteAt = this.ctx.currentTime + 0.2;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, type, vol, when, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = when || this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol || 0.15, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  noise(dur, vol, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, (this.ctx.sampleRate * dur) | 0);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq || 900;
    const gain = this.ctx.createGain();
    gain.gain.value = vol || 0.12;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t);
  }

  // A minor-pentatonic pluck pattern; each depth transposes it down.
  updateMusic(playing) {
    if (!this.ctx || this.muted || !playing) return;
    const scale = [0, 3, 5, 7, 10, 12, 10, 7];
    const roots = [220, 196, 174.61];
    while (this.nextNoteAt < this.ctx.currentTime + 0.35) {
      const step = scale[this.noteIndex % scale.length];
      const freq = roots[this.depth] * Math.pow(2, step / 12);
      this.tone(freq, 0.9, 'triangle', 0.055, this.nextNoteAt);
      if (this.noteIndex % 4 === 0) this.tone(freq / 2, 1.8, 'sine', 0.05, this.nextNoteAt);
      this.noteIndex++;
      this.nextNoteAt += 0.46;
    }
  }

  footstep(sprinting) { this.noise(0.05, sprinting ? 0.05 : 0.03, 500); }
  pickupGem() { const t = this.ctx ? this.ctx.currentTime : 0; this.tone(880, 0.18, 'sine', 0.14, t); this.tone(1318, 0.28, 'sine', 0.12, t + 0.07); }
  pickupKey() { const t = this.ctx ? this.ctx.currentTime : 0; [659, 880, 1108].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, t + i * 0.09)); }
  unlockGate() { this.noise(0.5, 0.16, 300); const t = this.ctx ? this.ctx.currentTime : 0; this.tone(196, 0.8, 'sawtooth', 0.05, t, 392); this.tone(784, 0.6, 'triangle', 0.14, t + 0.35); }
  lockedRattle() { this.noise(0.12, 0.14, 1400); this.tone(140, 0.15, 'square', 0.05); }
  hurt() { this.tone(220, 0.3, 'sawtooth', 0.16, 0, 82); this.noise(0.2, 0.12, 700); }
  trapSnap() { this.noise(0.08, 0.2, 2600); this.tone(1200, 0.12, 'square', 0.06, 0, 300); }
  wraithNear() { this.tone(1244, 0.5, 'sine', 0.035, 0, 1174); }
  descend() { const t = this.ctx ? this.ctx.currentTime : 0; [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.14, t + i * 0.16)); }
  winFanfare() {
    const t = this.ctx ? this.ctx.currentTime : 0;
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.16, t + i * 0.15));
    this.tone(261, 1.6, 'sine', 0.1, t);
  }
  gameOver() { const t = this.ctx ? this.ctx.currentTime : 0; [330, 262, 196, 131].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.15, t + i * 0.28)); }
}
