class SoundFXEngine {
  private ctx: AudioContext | null = null;
  public volume = 0.45;
  public muted = false;
  private musicTimer: number | null = null;
  private musicStep = 0;

  private ensureCtx(): AudioContext | null {
    if (this.muted || this.volume <= 0) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureCtx();
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainAmt: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(gainAmt * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, filterFreq: number, gainAmt: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainAmt * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playHit(heavy = false) {
    this.tone(heavy ? 180 : 280, heavy ? 55 : 90, heavy ? 0.14 : 0.09, 'triangle', heavy ? 0.45 : 0.3);
    this.noise(heavy ? 0.1 : 0.05, heavy ? 900 : 1800, heavy ? 0.25 : 0.14);
  }

  public playWindowBreak() {
    this.noise(0.28, 3200, 0.36);
    this.tone(1400, 420, 0.12, 'sawtooth', 0.22);
    this.tone(2200, 880, 0.16, 'triangle', 0.18);
  }

  public playExplosion() {
    this.tone(140, 28, 0.36, 'sawtooth', 0.5);
    this.noise(0.32, 420, 0.42);
  }

  public playSonic() {
    this.tone(620, 140, 0.2, 'sine', 0.35);
    this.tone(310, 88, 0.22, 'triangle', 0.25);
  }

  public playReflect() {
    this.tone(920, 1650, 0.12, 'square', 0.18);
  }

  public playKo() {
    this.tone(440, 880, 0.16, 'square', 0.24);
    setTimeout(() => this.tone(330, 110, 0.35, 'sawtooth', 0.26), 90);
  }

  public playHeal() {
    this.tone(420, 680, 0.12, 'sine', 0.2);
    setTimeout(() => this.tone(680, 960, 0.14, 'sine', 0.18), 70);
  }

  public playClick() {
    this.tone(680, 480, 0.04, 'triangle', 0.16);
  }

  public playBeam(heavy = false) {
    this.tone(heavy ? 1200 : 880, heavy ? 220 : 320, heavy ? 0.28 : 0.13, 'sawtooth', heavy ? 0.3 : 0.2);
    this.noise(heavy ? 0.22 : 0.08, heavy ? 2400 : 3200, heavy ? 0.22 : 0.12);
  }

  public playFireball() {
    this.tone(240, 80, 0.24, 'sawtooth', 0.32);
    this.noise(0.24, 650, 0.28);
  }

  public playNote(combo = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const freq = scale[combo % scale.length];
    this.tone(freq, freq * 1.01, 0.16, 'triangle', 0.22);
  }

  public playChord() {
    this.tone(261.63, 261.63, 0.32, 'triangle', 0.18);
    this.tone(329.63, 329.63, 0.32, 'triangle', 0.16);
    this.tone(392.0, 392.0, 0.34, 'sine', 0.2);
    this.noise(0.18, 1600, 0.14);
  }

  public playIce() {
    this.tone(1800, 740, 0.14, 'triangle', 0.2);
    this.noise(0.12, 4200, 0.18);
  }

  public playLightning() {
    this.tone(1450, 190, 0.16, 'square', 0.2);
    this.noise(0.18, 3600, 0.26);
  }

  public playPortal() {
    this.tone(300, 920, 0.22, 'sine', 0.22);
    this.tone(600, 260, 0.24, 'triangle', 0.16);
  }

  public playPunch(finisher = false) {
    this.tone(finisher ? 190 : 260, finisher ? 45 : 70, finisher ? 0.18 : 0.1, 'square', finisher ? 0.36 : 0.24);
    this.noise(finisher ? 0.14 : 0.06, finisher ? 700 : 1200, finisher ? 0.28 : 0.18);
  }

  public playKick() {
    this.tone(220, 58, 0.16, 'triangle', 0.34);
    this.noise(0.1, 800, 0.24);
  }

  public playGroundSmash() {
    this.tone(120, 32, 0.32, 'sawtooth', 0.42);
    this.noise(0.28, 360, 0.36);
  }

  public playGlitch() {
    this.tone(1200, 240, 0.07, 'square', 0.16);
    setTimeout(() => this.tone(320, 1600, 0.07, 'square', 0.14), 45);
  }

  public playTimeSlow() {
    this.tone(640, 120, 0.4, 'sine', 0.28);
  }

  public playTurret() {
    this.tone(720, 360, 0.08, 'square', 0.16);
  }

  public setMusicPlaying(playing: boolean) {
    if (!playing) {
      if (this.musicTimer !== null) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      return;
    }
    if (this.musicTimer !== null) return;
    const notes = [220, 261.63, 329.63, 293.66, 220, 392, 329.63, 261.63];
    this.musicTimer = window.setInterval(() => {
      if (this.muted) return;
      const n = notes[this.musicStep % notes.length];
      this.tone(n, n * 0.99, 0.19, 'triangle', 0.14);
      if (this.musicStep % 2 === 0) {
        this.tone(110, 55, 0.12, 'sine', 0.22);
      }
      this.musicStep += 1;
    }, 335);
  }
}

export const soundFX = new SoundFXEngine();
