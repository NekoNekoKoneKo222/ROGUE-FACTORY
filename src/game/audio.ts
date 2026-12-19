import type { SoundName } from '../shared/types.ts';
import type { UserSettings } from './storage.ts';

// Pentatonic / Dorian ink-jazz groove notes in Hz
const BASS_SEQ = [110, 0, 110, 0, 130.81, 0, 146.83, 130.81, 98, 0, 98, 0, 123.47, 0, 130.81, 0];
const PLUCK_SEQ = [440, 0, 0, 523.25, 0, 0, 659.25, 0, 587.33, 0, 0, 523.25, 0, 440, 0, 392];
const LEAD_SEQ = [880, 783.99, 659.25, 0, 783.99, 0, 1046.5, 987.77, 880, 0, 659.25, 783.99, 587.33, 0, 659.25, 0];
const CHORD_ROOTS = [220, 261.63, 196, 246.94];
const ARP_SEQ = [440, 523.25, 659.25, 880, 523.25, 659.25, 783.99, 1046.5];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private layerGains: GainNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private seqTimer: number | null = null;
  private stepIdx = 0;
  private bgmPlaying = false;
  private colorLevel = 0;
  private overcolor = false;
  private bgmVol = 0.45;
  private sfxVol = 0.72;
  private muted = false;
  private lastSoundAt = new Map<string, number>();

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    const bgm = ctx.createGain();
    const sfx = ctx.createGain();
    bgm.connect(master);
    sfx.connect(master);
    master.connect(ctx.destination);

    this.masterGain = master;
    this.bgmGain = bgm;
    this.sfxGain = sfx;

    // 6 dynamic BGM layer buses (0%, 25%, 50%, 75%, 100%, OVERCOLOR)
    this.layerGains = [];
    for (let i = 0; i < 6; i += 1) {
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.55 : 0;
      g.connect(bgm);
      this.layerGains.push(g);
    }

    // Short reusable noise buffer for percussion, wind, and ink splashes
    const sampleRate = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sampleRate, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleRate; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    this.syncVolumes();
    if (this.bgmPlaying) {
      this.startSequencer();
    }
  }

  public applySettings(settings: UserSettings): void {
    this.bgmVol = settings.bgmVolume;
    this.sfxVol = settings.sfxVolume;
    this.muted = settings.muted;
    this.syncVolumes();
  }

  private syncVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.04);
    this.bgmGain.gain.setTargetAtTime(this.bgmVol * 0.42, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol * 0.6, now, 0.04);
    this.syncLayers();
  }

  public setColorState(level: number, overcolor: boolean): void {
    this.colorLevel = level;
    this.overcolor = overcolor;
    this.syncLayers();
  }

  private syncLayers(): void {
    if (!this.ctx || this.layerGains.length < 6) return;
    const now = this.ctx.currentTime;
    const c = this.colorLevel;
    const targets = [
      0.55, // L0: Minimal mono pluck (0%+)
      c >= 22 ? Math.min(1, (c - 22) / 14) * 0.6 : 0, // L1: Bass (25%+)
      c >= 46 ? Math.min(1, (c - 46) / 14) * 0.58 : 0, // L2: Drums (50%+)
      c >= 72 ? Math.min(1, (c - 72) / 14) * 0.46 : 0, // L3: Chords + hats (75%+)
      c >= 96 ? 0.52 : 0, // L4: Full lead melody (100%+)
      this.overcolor ? 0.55 : 0, // L5: OVERCOLOR urgent arp
    ];
    for (let i = 0; i < 6; i += 1) {
      this.layerGains[i].gain.setTargetAtTime(targets[i], now, 0.35);
    }
  }

  public startBgm(): void {
    this.bgmPlaying = true;
    if (this.ctx) this.startSequencer();
  }

  public stopBgm(): void {
    this.bgmPlaying = false;
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
  }

  private startSequencer(): void {
    if (this.seqTimer !== null) return;
    // 122 BPM 16th notes (~123ms)
    this.seqTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.bgmPlaying || this.muted) return;
      if (document.hidden) return;
      this.playBgmStep(this.stepIdx);
      this.stepIdx = (this.stepIdx + 1) % 16;
    }, 124);
  }

  private playTone(
    dest: AudioNode,
    type: OscillatorType,
    freq: number,
    endFreq: number,
    dur: number,
    gainPeak: number,
    delay = 0,
  ): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playNoise(dest: AudioNode, dur: number, filterFreq: number, q: number, gainPeak: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    filter.Q.setValueAtTime(q, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private playBgmStep(step: number): void {
    // L0: Sparse mono kalimba pluck + soft metronome tick
    const pNote = PLUCK_SEQ[step];
    if (pNote > 0) {
      this.playTone(this.layerGains[0], 'triangle', pNote, pNote, 0.22, 0.22);
    }
    if (step % 4 === 0) {
      this.playNoise(this.layerGains[0], 0.03, 1800, 3, 0.08);
    }

    // L1: Bass
    const bNote = BASS_SEQ[step];
    if (bNote > 0 && this.colorLevel >= 22) {
      this.playTone(this.layerGains[1], 'triangle', bNote, bNote * 0.99, 0.2, 0.35);
    }

    // L2: Kick & snare
    if (this.colorLevel >= 46) {
      if (step === 0 || step === 6 || step === 8 || step === 14) {
        this.playTone(this.layerGains[2], 'sine', 135, 42, 0.14, 0.45);
      }
      if (step === 4 || step === 12) {
        this.playNoise(this.layerGains[2], 0.11, 1400, 1.1, 0.28);
      }
    }

    // L3: Offbeat hats & warm chords
    if (this.colorLevel >= 72) {
      if (step % 2 === 1) {
        this.playNoise(this.layerGains[3], 0.04, 6200, 2, 0.14);
      }
      if (step % 4 === 0) {
        const root = CHORD_ROOTS[Math.floor(step / 4) % 4];
        this.playTone(this.layerGains[3], 'sine', root, root, 0.42, 0.12);
        this.playTone(this.layerGains[3], 'sine', root * 1.189, root * 1.189, 0.42, 0.1);
        this.playTone(this.layerGains[3], 'sine', root * 1.498, root * 1.498, 0.42, 0.1);
      }
    }

    // L4: Full Color lead melody
    if (this.colorLevel >= 96) {
      const lNote = LEAD_SEQ[step];
      if (lNote > 0) {
        this.playTone(this.layerGains[4], 'sawtooth', lNote, lNote, 0.16, 0.09);
      }
    }

    // L5: OVERCOLOR urgent pulse arp
    if (this.overcolor) {
      const aNote = ARP_SEQ[step % ARP_SEQ.length];
      this.playTone(this.layerGains[5], 'square', aNote, aNote, 0.09, 0.065);
    }
  }

  public playSfx(name: SoundName, volume = 0.7, pitch = 1.0): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;
    const now = performance.now();
    const last = this.lastSoundAt.get(name) ?? 0;
    if (now - last < 48) return; // Prevent ear-piercing stacking
    this.lastSoundAt.set(name, now);

    const v = Math.min(1, Math.max(0.05, volume));
    const p = Math.min(2.0, Math.max(0.4, pitch));
    const dest = this.sfxGain;

    switch (name) {
      case 'punch':
        this.playTone(dest, 'triangle', 190 * p, 58 * p, 0.1, 0.45 * v);
        this.playNoise(dest, 0.07, 900 * p, 1.2, 0.25 * v);
        break;
      case 'weaponHit':
        this.playTone(dest, 'sawtooth', 260 * p, 70 * p, 0.14, 0.35 * v);
        this.playNoise(dest, 0.1, 1600 * p, 0.9, 0.38 * v);
        break;
      case 'fall':
        this.playTone(dest, 'sine', 120 * p, 48 * p, 0.11, 0.32 * v);
        break;
      case 'spring':
        this.playTone(dest, 'sine', 240 * p, 680 * p, 0.2, 0.36 * v);
        this.playTone(dest, 'triangle', 520 * p, 280 * p, 0.16, 0.22 * v, 0.05);
        break;
      case 'wind':
        this.playNoise(dest, 0.22, 650 * p, 0.8, 0.26 * v);
        break;
      case 'ink':
        this.playNoise(dest, 0.09, 2200 * p, 2.2, 0.22 * v);
        break;
      case 'break':
        this.playNoise(dest, 0.24, 3400 * p, 0.7, 0.42 * v);
        this.playTone(dest, 'triangle', 980 * p, 320 * p, 0.12, 0.24 * v);
        this.playTone(dest, 'triangle', 1420 * p, 520 * p, 0.14, 0.18 * v, 0.04);
        break;
      case 'awaken':
        this.playTone(dest, 'triangle', 330 * p, 330 * p, 0.45, 0.28 * v, 0);
        this.playTone(dest, 'triangle', 440 * p, 440 * p, 0.5, 0.28 * v, 0.07);
        this.playTone(dest, 'triangle', 659.25 * p, 659.25 * p, 0.65, 0.32 * v, 0.14);
        this.playTone(dest, 'sine', 880 * p, 880 * p, 0.75, 0.26 * v, 0.21);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.playTone(dest, 'triangle', f, f, 0.32, 0.28 * v, i * 0.09);
        });
        break;
      case 'defeat':
        [392, 349.23, 311.13, 261.63].forEach((f, i) => {
          this.playTone(dest, 'triangle', f, f, 0.3, 0.24 * v, i * 0.11);
        });
        break;
      case 'grab':
        this.playTone(dest, 'sine', 340 * p, 480 * p, 0.06, 0.26 * v);
        break;
      case 'throw':
        this.playTone(dest, 'triangle', 260 * p, 540 * p, 0.12, 0.26 * v);
        this.playNoise(dest, 0.1, 1200 * p, 1.5, 0.2 * v);
        break;
      case 'cannon':
        this.playTone(dest, 'sine', 160 * p, 34, 0.26, 0.55 * v);
        this.playNoise(dest, 0.26, 420 * p, 0.6, 0.45 * v);
        break;
      case 'polarity':
        this.playTone(dest, 'sine', 420 * p, 840 * p, 0.11, 0.24 * v);
        this.playTone(dest, 'sine', 840 * p, 420 * p, 0.11, 0.18 * v, 0.05);
        break;
      case 'pickup':
        this.playTone(dest, 'triangle', 480 * p, 720 * p, 0.08, 0.25 * v);
        break;
      case 'countdown':
        this.playTone(dest, 'sine', 660 * p, 660 * p, 0.08, 0.2 * v);
        break;
      case 'ko':
        this.playTone(dest, 'sawtooth', 180, 32, 0.42, 0.48 * v);
        this.playNoise(dest, 0.36, 700, 0.7, 0.48 * v);
        break;
      case 'rocket':
        this.playNoise(dest, 0.28, 950 * p, 0.7, 0.38 * v);
        this.playTone(dest, 'sawtooth', 110 * p, 220 * p, 0.22, 0.22 * v);
        break;
      case 'blackhole':
        this.playTone(dest, 'sine', 95, 52, 0.55, 0.4 * v);
        this.playTone(dest, 'triangle', 320, 90, 0.5, 0.2 * v);
        break;
    }
  }
}
