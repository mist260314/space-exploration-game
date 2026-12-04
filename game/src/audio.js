// Synthesised sound: no audio files. A low ambient drone (two detuned
// oscillators through a slow filter), a scan ping, a discovery chime, a
// slingshot whoosh and a jump swell. Everything is created lazily on the
// first user gesture so browsers allow it; muted with N.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.drone = null;
  }
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.startDrone();
    } catch {
      this.ctx = null;
    }
  }
  startDrone() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const o1 = ctx.createOscillator();
    o1.type = 'sine'; o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sine'; o2.frequency.value = 55.7;
    const o3 = ctx.createOscillator();
    o3.type = 'triangle'; o3.frequency.value = 110.3;
    const g3 = ctx.createGain(); g3.gain.value = 0.25;
    o1.connect(filter); o2.connect(filter); o3.connect(g3); g3.connect(filter);
    filter.connect(gain); gain.connect(ctx.destination);
    o1.start(); o2.start(); o3.start();
    // Slow breathing on the filter.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 140;
    lfo.connect(lg); lg.connect(filter.frequency);
    lfo.start();
    this.drone = { gain };
  }
  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  ping() { this._tone(880, 0.5, 'sine', 0.16, 1320); }
  discover() {
    this._tone(523, 0.35, 'sine', 0.18);
    setTimeout(() => this._tone(659, 0.35, 'sine', 0.18), 90);
    setTimeout(() => this._tone(784, 0.6, 'sine', 0.2), 180);
  }
  slingshot() { this._tone(220, 0.7, 'sawtooth', 0.07, 660); }
  hit() { this._tone(110, 0.25, 'square', 0.12, 55); }
  jump() {
    this._tone(180, 1.1, 'sine', 0.16, 1440);
    this._tone(90, 1.1, 'triangle', 0.12, 720);
  }
  count(final) { this._tone(final ? 880 : 440, final ? 0.5 : 0.22, 'sine', 0.18); }
  setMuted(m) {
    this.muted = m;
    if (this.drone) this.drone.gain.gain.value = m ? 0 : 0.045;
  }
}
