// Lightweight procedural Web Audio battle music loop (zero external MP3 dependencies).
class BattleMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private running = false;
  private intense = false;
  private enabled = true;
  private volume = 0.28;

  constructor() {
    if (typeof window !== 'undefined') {
      const savedOn = localStorage.getItem('chaos_blast_music_enabled');
      if (savedOn === '0') this.enabled = false;
      const savedVol = Number(localStorage.getItem('chaos_blast_music_volume'));
      if (!Number.isNaN(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_blast_music_enabled', enabled ? '1' : '0');
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? this.volume : 0, this.ctx.currentTime, 0.05);
    }
    if (enabled && this.running && !this.timer) {
      this.startLoop();
    } else if (!enabled && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_blast_music_volume', String(this.volume));
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.04);
    }
  }

  public setIntense(intense: boolean): void {
    this.intense = intense;
  }

  public start(): void {
    this.running = true;
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.timer) {
      this.startLoop();
    }
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startLoop(): void {
    const stepMs = 113; // ~132 BPM 16th notes
    this.step = 0;
    this.timer = setInterval(() => {
      if (!this.running || !this.enabled) return;
      const ctx = this.ctx;
      const out = this.masterGain;
      if (!ctx || !out || ctx.state !== 'running') return;
      this.triggerStep(ctx, out, this.step % 16);
      this.step++;
    }, stepMs);
  }

  private triggerStep(ctx: AudioContext, out: GainNode, s: number): void {
    const now = ctx.currentTime;

    // Punchy low kick on 0, 4, 8, 12 (+ syncopated kick when intense)
    if (s % 4 === 0 || (this.intense && (s === 6 || s === 14))) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.13);
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Crisp offbeat closed hi-hat
    if (s % 2 === 1 || this.intense) {
      const len = Math.floor(ctx.sampleRate * 0.032);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6500, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(s % 4 === 2 ? 0.14 : 0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      src.connect(hp);
      hp.connect(g);
      g.connect(out);
      src.start(now);
    }

    // Driving dark minor bassline (D minor / F / G / C)
    const bassPattern = [
      73.42, 0, 73.42, 73.42,
      87.31, 0, 73.42, 0,
      65.41, 0, 65.41, 65.41,
      82.41, 0, 73.42, 0,
    ];
    const freq = bassPattern[s];
    if (freq > 0) {
      const osc = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(this.intense ? freq * 1.122 : freq, now);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(this.intense ? 520 : 340, now);
      flt.Q.setValueAtTime(2.5, now);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(flt);
      flt.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // Subtle tactical arpeggio pluck
    const arp = [293.66, 0, 349.23, 0, 440, 0, 392, 0, 293.66, 0, 349.23, 523.25, 440, 0, 392, 0];
    const af = arp[s];
    if (af > 0 && (this.intense || s % 4 === 0 || s === 11)) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(af, now);
      g.gain.setValueAtTime(this.intense ? 0.09 : 0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.14);
    }
  }
}

export const battleMusic = new BattleMusicEngine();
