import type { EmoteId } from '../../shared/types';

export type VoiceCategory = 'match' | 'kill' | 'event' | 'emote';

interface QueuedLine {
  text: string;
  priority: number;
  rate: number;
  pitch: number;
  category: VoiceCategory;
  dedupeKey: string;
  sting:
    | 'none'
    | 'war_horn'
    | 'first_blood'
    | 'kill_double'
    | 'kill_triple'
    | 'kill_savage'
    | 'victory'
    | 'defeat'
    | 'ult_ready'
    | 'eliminated'
    | 'emote';
}

const EMOTE_LINES: Record<EmoteId, string> = {
  gg: 'GOOD GAME!',
  wp: 'WELL PLAYED!',
  laugh: 'HA! HA! HA!',
  taunt: 'RECALL? REALLY?!',
  danger: 'WATCH OUT!',
  fire: 'UNSTOPPABLE FIRE!',
};

function scoreVoiceEpicness(v: SpeechSynthesisVoice): number {
  let s = 0;
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  if (lang.startsWith('en-gb') || lang.startsWith('en-us')) s += 40;
  else if (lang.startsWith('en')) s += 25;
  else if (lang.startsWith('id')) s += 20;

  // Prefer deeper / clearer announcer voices across Windows, macOS, Android, Chrome
  if (/google uk english male|george|daniel|david|ryan|andrew|guy|aaron|arthur|alex|fred|bruce|mark|eric/i.test(name)) {
    s += 55;
  }
  if (/natural|neural|enhanced|premium|online/i.test(name)) s += 25;
  if (/female|zira|hazel|susan|samantha|karen|tessa|fiona/i.test(name)) s -= 15;
  return s;
}

class EpicVoiceOverManager {
  private enabled = true;
  private volume = 1.0; // 0.0 to 1.0 for TTS, scaled up for Web Audio trailer stingers
  private sfxBoost = 1.25; // Extra punch for epic horn/impact stings
  private preferredVoiceName = '';
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private availableVoices: SpeechSynthesisVoice[] = [];
  private lastPlayed = new Map<string, number>();
  private currentPriority = 0;
  private speaking = false;
  private queue: QueuedLine[] = [];
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const savedEnabled = localStorage.getItem('chaos_blast_voice_enabled');
      if (savedEnabled === '0') this.enabled = false;
      const savedVol = Number(localStorage.getItem('chaos_blast_voice_volume'));
      if (!Number.isNaN(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
      const savedVoice = localStorage.getItem('chaos_blast_voice_name') || '';
      this.preferredVoiceName = savedVoice;

      if ('speechSynthesis' in window) {
        this.loadVoices();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => this.loadVoices());
      }
    }
  }

  private ensureAudioBus(): { ctx: AudioContext; out: GainNode } | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, ctx.currentTime);
      comp.knee.setValueAtTime(18, ctx.currentTime);
      comp.ratio.setValueAtTime(8, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.18, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(Math.min(1.6, this.volume * this.sfxBoost), ctx.currentTime);

      comp.connect(master);
      master.connect(ctx.destination);

      this.audioCtx = ctx;
      this.compressor = comp;
      this.masterGain = master;
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(
        Math.min(1.6, this.volume * this.sfxBoost),
        this.audioCtx.currentTime,
        0.02,
      );
    }
    return this.audioCtx && this.compressor ? { ctx: this.audioCtx, out: this.compressor as unknown as GainNode } : null;
  }

  private loadVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const list = window.speechSynthesis.getVoices();
    if (!list.length) return;
    this.availableVoices = [...list].sort((a, b) => scoreVoiceEpicness(b) - scoreVoiceEpicness(a));
    if (this.preferredVoiceName) {
      const exact = this.availableVoices.find((v) => v.name === this.preferredVoiceName);
      if (exact) {
        this.preferredVoice = exact;
        return;
      }
    }
    this.preferredVoice = this.availableVoices[0] || null;
  }

  public getAvailableVoices(): SpeechSynthesisVoice[] {
    if (!this.availableVoices.length) this.loadVoices();
    return this.availableVoices;
  }

  public getSelectedVoiceName(): string {
    return this.preferredVoice?.name || this.preferredVoiceName;
  }

  public setVoiceByName(name: string): void {
    this.preferredVoiceName = name;
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_blast_voice_name', name);
    }
    this.loadVoices();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_blast_voice_volume', String(this.volume));
    }
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(
        Math.min(1.6, this.volume * this.sfxBoost),
        this.audioCtx.currentTime,
        0.02,
      );
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (typeof window !== 'undefined') {
      localStorage.setItem('chaos_blast_voice_enabled', enabled ? '1' : '0');
    }
    if (!enabled) this.stopAll();
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public stopAll(): void {
    this.queue = [];
    this.speaking = false;
    this.currentPriority = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel quirk
      }
    }
  }

  // ===== CINEMATIC TRAILER STINGER SYNTHESIZER (LOUD & EPIC!) =====
  private playSubDrop(ctx: AudioContext, out: AudioNode, startFreq: number, endFreq: number, dur: number, amp = 0.65): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + dur);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  private playBrassStab(ctx: AudioContext, out: AudioNode, freqs: number[], dur: number, amp = 0.24): void {
    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + dur);
    filter.Q.setValueAtTime(2.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    filter.connect(g);
    g.connect(out);

    for (const f of freqs) {
      for (const detune of [-7, 0, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.detune.setValueAtTime(detune, now);
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + dur + 0.05);
      }
    }
  }

  private playNoiseBurst(ctx: AudioContext, out: AudioNode, dur: number, cutoff: number, amp = 0.35): void {
    const now = ctx.currentTime;
    const bufLen = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.32));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, now);
    filter.Q.setValueAtTime(0.9, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
  }

  private playEpicSting(sting: QueuedLine['sting']): void {
    if (!this.enabled || sting === 'none' || this.volume <= 0.01) return;
    const bus = this.ensureAudioBus();
    if (!bus) return;
    const { ctx, out } = bus;

    if (sting === 'war_horn') {
      this.playSubDrop(ctx, out, 120, 34, 0.72, 0.72);
      this.playBrassStab(ctx, out, [73.42, 110, 146.83], 0.85, 0.22);
      this.playNoiseBurst(ctx, out, 0.22, 620, 0.28);
    } else if (sting === 'first_blood') {
      this.playSubDrop(ctx, out, 145, 28, 0.8, 0.8);
      this.playNoiseBurst(ctx, out, 0.28, 1600, 0.45);
      this.playBrassStab(ctx, out, [82.41, 123.47, 164.81], 0.9, 0.24);
    } else if (sting === 'kill_double') {
      this.playSubDrop(ctx, out, 130, 36, 0.55, 0.7);
      this.playBrassStab(ctx, out, [110, 164.81, 220], 0.55, 0.23);
    } else if (sting === 'kill_triple') {
      this.playSubDrop(ctx, out, 155, 32, 0.65, 0.75);
      this.playBrassStab(ctx, out, [130.81, 196.0, 261.63], 0.68, 0.25);
      this.playNoiseBurst(ctx, out, 0.22, 2200, 0.3);
    } else if (sting === 'kill_savage') {
      this.playSubDrop(ctx, out, 180, 26, 0.95, 0.85);
      this.playBrassStab(ctx, out, [146.83, 220, 293.66, 369.99], 1.1, 0.28);
      this.playNoiseBurst(ctx, out, 0.36, 1900, 0.42);
    } else if (sting === 'victory') {
      this.playSubDrop(ctx, out, 130, 44, 0.85, 0.72);
      this.playBrassStab(ctx, out, [130.81, 196.0, 261.63, 329.63], 1.35, 0.28);
      setTimeout(() => {
        const b2 = this.ensureAudioBus();
        if (b2) this.playBrassStab(b2.ctx, b2.out, [196, 246.94, 293.66, 392], 1.4, 0.24);
      }, 240);
    } else if (sting === 'defeat') {
      this.playSubDrop(ctx, out, 110, 26, 1.0, 0.78);
      this.playBrassStab(ctx, out, [65.41, 77.78, 98.0], 1.25, 0.22);
    } else if (sting === 'ult_ready') {
      this.playSubDrop(ctx, out, 220, 90, 0.24, 0.42);
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.19);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (sting === 'eliminated') {
      this.playSubDrop(ctx, out, 140, 30, 0.48, 0.62);
      this.playNoiseBurst(ctx, out, 0.2, 520, 0.3);
    } else if (sting === 'emote') {
      this.playBrassStab(ctx, out, [392, 523.25], 0.18, 0.16);
    }
  }

  public speak(
    text: string,
    options?: {
      priority?: number;
      rate?: number;
      pitch?: number;
      category?: VoiceCategory;
      dedupeKey?: string;
      cooldownMs?: number;
      sting?: QueuedLine['sting'];
    },
  ): void {
    if (!this.enabled || typeof window === 'undefined') return;
    const priority = options?.priority ?? 3;
    const cooldownMs = options?.cooldownMs ?? (options?.category === 'emote' ? 2000 : 1000);
    const dedupeKey = options?.dedupeKey ?? text.toLowerCase();
    const now = performance.now();
    const prev = this.lastPlayed.get(dedupeKey) ?? -99999;
    if (now - prev < cooldownMs) return;
    this.lastPlayed.set(dedupeKey, now);

    // Fire loud cinematic trailer stinger immediately for zero-latency epic impact!
    if (options?.sting && options.sting !== 'none') {
      this.playEpicSting(options.sting);
    }

    if (!('speechSynthesis' in window)) return;

    const item: QueuedLine = {
      text,
      priority,
      rate: options?.rate ?? 1.0,
      pitch: options?.pitch ?? 0.78,
      category: options?.category ?? 'event',
      dedupeKey,
      sting: 'none',
    };

    if (this.speaking && priority >= this.currentPriority && priority >= 4) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
      this.speaking = false;
      this.queue = [item, ...this.queue.filter((q) => q.priority >= 4).slice(0, 1)];
      this.flush();
      return;
    }

    if (this.queue.length >= 2) {
      this.queue.sort((a, b) => b.priority - a.priority);
      if (item.priority > this.queue[this.queue.length - 1].priority) {
        this.queue[this.queue.length - 1] = item;
      } else {
        return;
      }
    } else {
      this.queue.push(item);
    }

    if (!this.speaking) this.flush();
  }

  private flush(): void {
    if (!this.enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const next = this.queue.shift();
    if (!next) {
      this.speaking = false;
      this.currentPriority = 0;
      return;
    }
    if (!this.availableVoices.length) this.loadVoices();

    try {
      const utter = new SpeechSynthesisUtterance(next.text);
      if (this.preferredVoice) utter.voice = this.preferredVoice;
      utter.lang = this.preferredVoice?.lang || 'en-US';
      utter.volume = Math.min(1.0, this.volume); // MAX browser loudness!
      utter.rate = next.rate;
      utter.pitch = next.pitch;

      this.speaking = true;
      this.currentPriority = next.priority;

      const done = () => {
        this.speaking = false;
        this.currentPriority = 0;
        setTimeout(() => this.flush(), 70);
      };
      utter.onend = done;
      utter.onerror = done;

      window.speechSynthesis.speak(utter);
    } catch {
      this.speaking = false;
      this.currentPriority = 0;
    }
  }

  public testEpicVoice(): void {
    this.lastPlayed.delete('test_epic');
    this.speak('WELCOME TO CHAOS BLAST! FIRST BLOOD!', {
      priority: 5,
      rate: 0.96,
      pitch: 0.72,
      category: 'kill',
      dedupeKey: 'test_epic',
      cooldownMs: 300,
      sting: 'first_blood',
    });
  }

  public announceMatchStart(modeName?: string): void {
    this.speak(modeName ? `WELCOME TO CHAOS BLAST! ${modeName}!` : 'WELCOME TO CHAOS BLAST! FIGHT!', {
      priority: 5,
      rate: 0.98,
      pitch: 0.76,
      category: 'match',
      dedupeKey: 'match_start',
      cooldownMs: 3000,
      sting: 'war_horn',
    });
  }

  public announceRoundStart(roundNum: number): void {
    this.speak(`ROUND ${roundNum}! FIGHT!`, {
      priority: 5,
      rate: 1.0,
      pitch: 0.78,
      category: 'match',
      dedupeKey: `round_${roundNum}`,
      cooldownMs: 3000,
      sting: 'war_horn',
    });
  }

  public announceVictory(): void {
    this.speak('VICTORY!', {
      priority: 5,
      rate: 0.88,
      pitch: 0.8,
      category: 'match',
      dedupeKey: 'victory',
      cooldownMs: 4000,
      sting: 'victory',
    });
  }

  public announceDefeat(): void {
    this.speak('DEFEAT!', {
      priority: 5,
      rate: 0.85,
      pitch: 0.65,
      category: 'match',
      dedupeKey: 'defeat',
      cooldownMs: 4000,
      sting: 'defeat',
    });
  }

  public announceCallout(title: string): void {
    const clean = title.replace(/!/g, '').trim().toUpperCase();
    let sting: QueuedLine['sting'] = 'kill_double';
    let pitch = 0.76;
    let rate = 0.98;
    if (/FIRST BLOOD/i.test(clean)) {
      sting = 'first_blood';
      pitch = 0.68;
      rate = 0.92;
    } else if (/SAVAGE|MANIAC|GODLIKE/i.test(clean)) {
      sting = 'kill_savage';
      pitch = 0.72;
      rate = 0.94;
    } else if (/TRIPLE|UNSTOPPABLE|RAMPAGE|SHUT DOWN/i.test(clean)) {
      sting = 'kill_triple';
      pitch = 0.74;
      rate = 0.98;
    }

    this.speak(`${clean}!`, {
      priority: 5,
      rate,
      pitch,
      category: 'kill',
      dedupeKey: `callout_${clean.toLowerCase()}`,
      cooldownMs: 1200,
      sting,
    });
  }

  public announceUltReady(): void {
    this.speak('ULTIMATE READY!', {
      priority: 3,
      rate: 1.05,
      pitch: 0.86,
      category: 'event',
      dedupeKey: 'ult_ready',
      cooldownMs: 5000,
      sting: 'ult_ready',
    });
  }

  public announceEliminated(): void {
    this.speak('ELIMINATED!', {
      priority: 3,
      rate: 0.88,
      pitch: 0.66,
      category: 'event',
      dedupeKey: 'eliminated',
      cooldownMs: 3500,
      sting: 'eliminated',
    });
  }

  public announceRespawn(): void {
    this.speak('BACK IN ACTION!', {
      priority: 2,
      rate: 1.04,
      pitch: 0.84,
      category: 'event',
      dedupeKey: 'respawn',
      cooldownMs: 3500,
      sting: 'none',
    });
  }

  public announceModifier(modName: string): void {
    const pretty = modName.replace(/_/g, ' ').toUpperCase();
    this.speak(`CHAOS MUTATOR: ${pretty}!`, {
      priority: 4,
      rate: 1.0,
      pitch: 0.76,
      category: 'event',
      dedupeKey: `mod_${modName}`,
      cooldownMs: 4000,
      sting: 'war_horn',
    });
  }

  public announceEmote(emoteId: EmoteId): void {
    const line = EMOTE_LINES[emoteId] || emoteId.toUpperCase();
    this.speak(line, {
      priority: 1,
      rate: emoteId === 'laugh' ? 1.18 : 1.06,
      pitch: emoteId === 'taunt' ? 0.92 : emoteId === 'danger' ? 0.72 : 0.86,
      category: 'emote',
      dedupeKey: `emote_${emoteId}`,
      cooldownMs: 2000,
      sting: 'emote',
    });
  }
}

export const voiceOver = new EpicVoiceOverManager();
