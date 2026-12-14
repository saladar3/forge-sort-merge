const COMBO_PENTATONIC_HZ = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

export class SoundManager {
  private ctx: AudioContext | null = null;
  private userMuted = false;
  private ambienceMuted = false;
  private sdkPaused = false;

  private noiseBuffer: AudioBuffer | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceStarted = false;
  private crackleTimer: ReturnType<typeof setInterval> | null = null;

  constructor(initialMuted = false, initialAmbienceMuted = false) {
    this.userMuted = initialMuted;
    this.ambienceMuted = initialAmbienceMuted;
  }

  public isMuted(): boolean {
    return this.userMuted;
  }

  public setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.syncAudioState();
  }

  public isAmbienceMuted(): boolean {
    return this.ambienceMuted;
  }

  public setAmbienceMuted(muted: boolean): void {
    this.ambienceMuted = muted;
    this.syncAmbienceLevel();
  }

  public isAmbienceActive(): boolean {
    return !this.userMuted && !this.ambienceMuted && !this.sdkPaused;
  }

  public setSdkPaused(paused: boolean): void {
    this.sdkPaused = paused;
    this.syncAudioState();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    this.ensureAmbienceGraph();
    this.syncAudioState();
  }

  public dispose(): void {
    if (this.crackleTimer !== null) {
      clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const seconds = 3;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Smooth brown/pinkish noise for cozy hearth warmth
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.8;
    }
    // Gentle 40ms crossfade at loop seam
    const fadeLen = Math.min(2048, Math.floor(len * 0.05));
    for (let i = 0; i < fadeLen; i++) {
      const a = i / fadeLen;
      data[len - fadeLen + i] = data[len - fadeLen + i] * (1 - a) + data[i] * a;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private ensureAmbienceGraph(): void {
    if (!this.ctx || this.ambienceStarted) return;
    const ctx = this.ctx;
    try {
      const buffer = this.createNoiseBuffer(ctx);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, ctx.currentTime);
      filter.Q.setValueAtTime(1.15, ctx.currentTime);

      // Slow breathing bellows LFO modulating hearth warmth
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.15, ctx.currentTime);
      lfoGain.gain.setValueAtTime(65, ctx.currentTime);
      lfo.connect(lfoGain).connect(filter.frequency);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);

      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start();
      lfo.start();

      this.ambienceGain = gain;
      this.ambienceStarted = true;

      if (this.crackleTimer === null && typeof setInterval !== 'undefined') {
        this.crackleTimer = setInterval(() => {
          this.triggerHearthCrackle();
        }, 440);
      }
    } catch {
      // Ignore audio graph errors in restricted contexts
    }
  }

  private syncAmbienceLevel(): void {
    if (!this.ctx || !this.ambienceGain) return;
    try {
      const target = this.isAmbienceActive() ? 0.052 : 0;
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.16);
    } catch {
      // Ignore
    }
  }

  private triggerHearthCrackle(): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.isAmbienceActive()) return;
    if (Math.random() > 0.62) return;

    const ctx = this.ctx;
    const pops = Math.random() > 0.68 ? 2 : 1;
    const baseTime = ctx.currentTime;

    for (let p = 0; p < pops; p++) {
      const start = baseTime + p * (0.04 + Math.random() * 0.08);
      const dur = 0.014 + Math.random() * 0.018;
      const samples = Math.max(64, Math.floor(ctx.sampleRate * dur));
      const popBuf = ctx.createBuffer(1, samples, ctx.sampleRate);
      const ch = popBuf.getChannelData(0);
      for (let i = 0; i < samples; i++) {
        const env = Math.pow(1 - i / samples, 2);
        ch[i] = (Math.random() * 2 - 1) * env;
      }

      const src = ctx.createBufferSource();
      src.buffer = popBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750 + Math.random() * 2400, start);
      bp.Q.setValueAtTime(3.2, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.018 + Math.random() * 0.022, start);
      g.gain.exponentialRampToValueAtTime(0.0005, start + dur);

      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(start);
      src.stop(start + dur + 0.005);
    }
  }

  private syncAudioState(): void {
    if (!this.ctx) return;
    try {
      if (this.userMuted || this.sdkPaused) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend();
        }
      } else if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore browser autoplay restrictions until next user gesture
    }
    this.syncAmbienceLevel();
  }

  private ready(): AudioContext | null {
    if (this.userMuted || this.sdkPaused) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playPick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(740, t + 0.045);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public playPlace(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.07);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  public playMerge(comboCount: number, tier: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const step = Math.max(0, Math.min(comboCount - 1, COMBO_PENTATONIC_HZ.length - 1));
    const pitchBoost = 1 + step * 0.075 + (tier - 1) * 0.035;

    // 1. Hammer impact body
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(165, t);
    thud.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    thudGain.gain.setValueAtTime(0.24, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    thud.connect(thudGain).connect(ctx.destination);
    thud.start(t);
    thud.stop(t + 0.15);

    // 2. Anvil metallic ring partials
    const partials = [980, 1480, 2210];
    const gains = [0.12, 0.08, 0.045];
    partials.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * pitchBoost, t);
      g.gain.setValueAtTime(gains[idx], t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + (idx === 0 ? 0.42 : 0.28));
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    // 3. Ascending pentatonic combo melody (climbs D5 -> E5 -> F#5 -> A5 -> B5 -> D6)
    const rootFreq = COMBO_PENTATONIC_HZ[step] * (1 + (tier - 1) * 0.02);
    const chimeNotes: { freq: number; delay: number; gain: number; dur: number }[] = [
      { freq: rootFreq, delay: 0.015, gain: 0.085, dur: 0.34 }
    ];
    if (comboCount >= 2) {
      chimeNotes.push({ freq: rootFreq * 1.498, delay: 0.055, gain: 0.068, dur: 0.32 });
    }
    if (comboCount >= 4) {
      chimeNotes.push({ freq: rootFreq * 2, delay: 0.095, gain: 0.06, dur: 0.38 });
    }

    for (const note of chimeNotes) {
      const start = t + note.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, start);
      g.gain.setValueAtTime(note.gain, start);
      g.gain.exponentialRampToValueAtTime(0.0008, start + note.dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + note.dur + 0.02);
    }
  }

  public playCoins(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [1568, 2093, 2637];
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  public playFurnaceBellows(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(72, t + 0.16);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, t);

    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);

    // Subtle airy bellows puff
    const puffBuf = this.createNoiseBuffer(ctx);
    const puff = ctx.createBufferSource();
    puff.buffer = puffBuf;
    const puffBp = ctx.createBiquadFilter();
    puffBp.type = 'bandpass';
    puffBp.frequency.setValueAtTime(520, t);
    puffBp.frequency.exponentialRampToValueAtTime(980, t + 0.14);
    puffBp.Q.setValueAtTime(1.4, t);
    const puffGain = ctx.createGain();
    puffGain.gain.setValueAtTime(0.001, t);
    puffGain.gain.linearRampToValueAtTime(0.085, t + 0.04);
    puffGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    puff.connect(puffBp).connect(puffGain).connect(ctx.destination);
    puff.start(t, Math.random() * 1.5, 0.2);
  }

  public playMagnet(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(780, t + 0.24);
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playRoyalHorn(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const freqs = [349.23, 523.25];
    freqs.forEach((f, idx) => {
      const start = t + idx * 0.09;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.26);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  public playAngryLeave(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.linearRampToValueAtTime(115, t + 0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public playVictory(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const start = t + i * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.13, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public playDefeat(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [392, 349.23, 293.66, 220];
    notes.forEach((f, i) => {
      const start = t + i * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playDiscovery(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, i) => {
      const start = t + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.37);
    });
  }

  public playWhoosh(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.11);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playButtonClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.035);
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  public playFeverStart(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const chord = [440, 554.37, 659.25, 880, 1108.73];
    chord.forEach((f, idx) => {
      const start = t + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  public playInvalid(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(92, t + 0.09);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playUrgentTick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [880, 659.25];
    notes.forEach((f, idx) => {
      const start = t + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  public playContractComplete(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = [659.25, 880, 1318.5];
    notes.forEach((f, idx) => {
      const start = t + idx * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }
}
