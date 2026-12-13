// audio.js — every sound in Emberline Command is synthesised with WebAudio:
// no audio files, nothing to load. A tiny helper builds tones and noise
// bursts; named methods give each game event its own voice. The ambient bed
// is two detuned low oscillators through a slow-breathing filter, started on
// the first user gesture (browser autoplay rules) and kept very quiet.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone({ freq = 440, end = null, type = 'sine', dur = 0.15, vol = 0.2, delay = 0 }) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.2, vol = 0.2, delay = 0, low = 400, high = 2400 }) {
    if (!this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(low, t0);
    filter.frequency.exponentialRampToValueAtTime(high, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  click() { this.tone({ freq: 660, end: 520, type: 'triangle', dur: 0.07, vol: 0.12 }); }
  select() { this.tone({ freq: 880, end: 1180, type: 'sine', dur: 0.09, vol: 0.1 }); }
  step() { this.noise({ dur: 0.06, vol: 0.05, low: 300, high: 500 }); }
  sword() { this.noise({ dur: 0.16, vol: 0.16, low: 2600, high: 700 }); }
  bow() { this.tone({ freq: 320, end: 90, type: 'sawtooth', dur: 0.14, vol: 0.07 }); this.noise({ dur: 0.1, vol: 0.08, low: 1800, high: 3200 }); }
  lance() { this.noise({ dur: 0.2, vol: 0.14, low: 900, high: 2400 }); }
  fire() { this.noise({ dur: 0.45, vol: 0.22, low: 300, high: 1600 }); this.tone({ freq: 140, end: 60, type: 'triangle', dur: 0.4, vol: 0.16 }); }
  heal() { [523, 659, 784].forEach((f, i) => this.tone({ freq: f, type: 'sine', dur: 0.35, vol: 0.11, delay: i * 0.09 })); }
  shield() { this.tone({ freq: 392, end: 587, type: 'triangle', dur: 0.3, vol: 0.13 }); }
  hit() { this.noise({ dur: 0.12, vol: 0.2, low: 500, high: 900 }); this.tone({ freq: 180, end: 70, type: 'square', dur: 0.12, vol: 0.08 }); }
  crit() { this.hit(); this.tone({ freq: 1244, end: 1864, type: 'triangle', dur: 0.22, vol: 0.14, delay: 0.03 }); }
  miss() { this.noise({ dur: 0.14, vol: 0.07, low: 1400, high: 2600 }); }
  burn() { this.noise({ dur: 0.3, vol: 0.1, low: 600, high: 2000 }); }
  death() { this.tone({ freq: 330, end: 55, type: 'sawtooth', dur: 0.55, vol: 0.12 }); this.noise({ dur: 0.4, vol: 0.1, low: 800, high: 200 }); }
  banner() { this.tone({ freq: 196, type: 'triangle', dur: 0.4, vol: 0.14 }); this.tone({ freq: 294, type: 'triangle', dur: 0.4, vol: 0.1, delay: 0.1 }); }
  bell() { this.tone({ freq: 784, type: 'sine', dur: 1.1, vol: 0.16 }); this.tone({ freq: 1175, type: 'sine', dur: 0.8, vol: 0.07 }); }
  victory() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.5, vol: 0.15, delay: i * 0.14 })); this.bell(); }
  defeat() { [392, 370, 311, 233].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.6, vol: 0.14, delay: i * 0.2 })); }

  startAmbient() {
    if (!this.ensure() || this.ambientNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(filter.frequency);
    const oscs = [98, 147.5, 196.3].map((f) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(filter);
      o.start();
      return o;
    });
    filter.connect(gain).connect(this.master);
    lfo.start();
    this.ambientNodes = { oscs, lfo, gain };
  }
}
