import { lerpHex, mixInkHex } from '../shared/color.ts';
import type { ColorStage, PlatformSnapshot } from '../shared/types.ts';
import type { QualityPreset } from './storage.ts';

interface InkParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  forceColor: boolean;
  life: number;
  maxLife: number;
  shard: boolean;
  rot: number;
  vrot: number;
}

interface InkSplat {
  active: boolean;
  platformId: string;
  lx: number;
  ly: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
  seed: number;
}

interface SwingTrail {
  active: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: string;
  fancy: boolean;
  life: number;
  maxLife: number;
}

interface ComicPop {
  active: boolean;
  x: number;
  y: number;
  word: string;
  color: string;
  intensity: number;
  life: number;
  maxLife: number;
  rot: number;
}

interface ShockRing {
  active: boolean;
  x: number;
  y: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
  isAwaken?: boolean;
}

export class InkSystem {
  private particles: InkParticle[] = [];
  private splats: InkSplat[] = [];
  private trails: SwingTrail[] = [];
  private pops: ComicPop[] = [];
  private rings: ShockRing[] = [];
  private pCursor = 0;
  private sCursor = 0;
  private tCursor = 0;
  private preset: QualityPreset;
  public shake = 0;
  public awakenBanner: { stage: ColorStage; timer: number; maxTimer: number } | null = null;

  constructor(preset: QualityPreset) {
    this.preset = preset;
    this.allocatePools();
  }

  public setPreset(preset: QualityPreset): void {
    this.preset = preset;
    this.allocatePools();
  }

  private allocatePools(): void {
    this.particles = Array.from({ length: this.preset.maxParticles }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 3,
      color: '#111113',
      forceColor: false,
      life: 0,
      maxLife: 1,
      shard: false,
      rot: 0,
      vrot: 0,
    }));
    this.splats = Array.from({ length: this.preset.maxSplats }, () => ({
      active: false,
      platformId: '',
      lx: 0,
      ly: 0,
      r: 8,
      color: '#111113',
      life: 0,
      maxLife: 10,
      seed: 0,
    }));
    this.trails = Array.from({ length: this.preset.maxTrails }, () => ({
      active: false,
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      width: 6,
      color: '#111113',
      fancy: false,
      life: 0,
      maxLife: 0.2,
    }));
    this.pCursor = 0;
    this.sCursor = 0;
    this.tCursor = 0;
  }

  public clear(): void {
    for (const p of this.particles) p.active = false;
    for (const s of this.splats) s.active = false;
    for (const t of this.trails) t.active = false;
    this.pops = [];
    this.rings = [];
    this.shake = 0;
  }

  public spawnBurst(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    count: number,
    forceColor = false,
    sizeMul = 1,
  ): void {
    const scaled = Math.max(1, Math.round(count * this.preset.particleScale));
    for (let i = 0; i < scaled; i += 1) {
      const p = this.particles[this.pCursor];
      this.pCursor = (this.pCursor + 1) % this.particles.length;
      const ang = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 10;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 10;
      p.y = y + (Math.random() - 0.5) * 10;
      p.vx = vx + Math.cos(ang) * sp;
      p.vy = vy + Math.sin(ang) * sp - 2;
      p.r = (2.4 + Math.random() * 4.8) * sizeMul;
      p.color = color;
      p.forceColor = forceColor;
      p.maxLife = 0.35 + Math.random() * 0.55;
      p.life = p.maxLife;
      p.shard = false;
      p.rot = ang;
      p.vrot = 0;
    }
  }

  public spawnShards(x: number, y: number, w: number, h: number, color: string): void {
    const count = Math.max(4, Math.round(14 * this.preset.particleScale));
    for (let i = 0; i < count; i += 1) {
      const p = this.particles[this.pCursor];
      this.pCursor = (this.pCursor + 1) % this.particles.length;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * w * 0.85;
      p.y = y + (Math.random() - 0.5) * h * 0.85;
      p.vx = (Math.random() - 0.5) * 12;
      p.vy = -4 - Math.random() * 8;
      p.r = 5 + Math.random() * 8;
      p.color = color;
      p.forceColor = true;
      p.maxLife = 0.7 + Math.random() * 0.5;
      p.life = p.maxLife;
      p.shard = true;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 16;
    }
  }

  public addSplat(platformId: string, lx: number, ly: number, r: number, color: string): void {
    if (this.splats.length === 0) return;
    // Mix color if overlapping an existing splat on the same platform!
    let finalColor = color;
    for (let i = 0; i < this.splats.length; i += 1) {
      const existing = this.splats[i];
      if (!existing.active || existing.platformId !== platformId) continue;
      const d = Math.hypot(existing.lx - lx, existing.ly - ly);
      if (d < existing.r + r * 0.65 && existing.color !== color) {
        finalColor = mixInkHex(existing.color, color, 0.55);
        existing.color = mixInkHex(existing.color, color, 0.35);
        break;
      }
    }
    const s = this.splats[this.sCursor];
    this.sCursor = (this.sCursor + 1) % this.splats.length;
    s.active = true;
    s.platformId = platformId;
    s.lx = lx;
    s.ly = ly;
    s.r = r;
    s.color = finalColor;
    s.maxLife = this.preset.splatLife;
    s.life = s.maxLife;
    s.seed = Math.random() * 100;
  }

  public addTrail(x1: number, y1: number, x2: number, y2: number, width: number, color: string, fancy: boolean): void {
    if (this.trails.length === 0) return;
    const t = this.trails[this.tCursor];
    this.tCursor = (this.tCursor + 1) % this.trails.length;
    t.active = true;
    t.x1 = x1;
    t.y1 = y1;
    t.x2 = x2;
    t.y2 = y2;
    t.width = width;
    t.color = color;
    t.fancy = fancy;
    t.maxLife = 0.22;
    t.life = 0.22;
  }

  public addHitPop(x: number, y: number, intensity: number, color: string, word?: string): void {
    if (this.pops.length > 22) this.pops.shift();
    this.pops.push({
      active: true,
      x,
      y,
      word: word ?? '',
      color,
      intensity,
      life: 0.42,
      maxLife: 0.42,
      rot: (Math.random() - 0.5) * 0.45,
    });
  }

  public addRing(x: number, y: number, maxR: number, color: string, isAwaken = false): void {
    if (this.rings.length > 26) this.rings.shift();
    this.rings.push({
      active: true,
      x,
      y,
      maxR,
      color,
      life: isAwaken ? 0.95 : 0.36,
      maxLife: isAwaken ? 0.95 : 0.36,
      isAwaken,
    });
  }

  public triggerAwaken(stage: ColorStage, x: number, y: number, reducedFlash: boolean): void {
    this.awakenBanner = { stage, timer: 2.1, maxTimer: 2.1 };
    if (!reducedFlash) {
      this.addRing(x, y, stage === 'FULL COLOR' || stage === 'OVERCOLOR' ? 1700 : 760, stage === 'OVERCOLOR' ? '#D92638' : '#1D56B8', true);
    }
  }

  public update(dt: number): void {
    if (this.shake > 0.1) this.shake *= 0.84;
    else this.shake = 0;

    if (this.awakenBanner) {
      this.awakenBanner.timer -= dt;
      if (this.awakenBanner.timer <= 0) this.awakenBanner = null;
    }

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += 26 * dt;
      p.x += p.vx * dt * 60 * 0.55;
      p.y += p.vy * dt * 60 * 0.55;
      p.vx *= 0.96;
      if (p.shard) p.rot += p.vrot * dt;
    }

    for (let i = 0; i < this.splats.length; i += 1) {
      const s = this.splats[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) s.active = false;
    }

    for (let i = 0; i < this.trails.length; i += 1) {
      const t = this.trails[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) t.active = false;
    }

    this.pops = this.pops.filter((p) => {
      p.life -= dt;
      return p.life > 0;
    });

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      return r.life > 0;
    });
  }

  public renderSplatsOnPlatform(ctx: CanvasRenderingContext2D, plat: PlatformSnapshot, inkMix: number): void {
    for (let i = 0; i < this.splats.length; i += 1) {
      const s = this.splats[i];
      if (!s.active || s.platformId !== plat.id) continue;
      const alpha = Math.min(0.88, (s.life / Math.min(3, s.maxLife)) * 0.88);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = lerpHex('#141417', s.color, inkMix);
      ctx.beginPath();
      ctx.arc(s.lx, s.ly, s.r, 0, Math.PI * 2);
      ctx.arc(s.lx + Math.cos(s.seed) * s.r * 0.72, s.ly + Math.sin(s.seed) * s.r * 0.45, s.r * 0.48, 0, Math.PI * 2);
      ctx.arc(s.lx - Math.cos(s.seed * 1.7) * s.r * 0.65, s.ly + Math.sin(s.seed * 2.1) * s.r * 0.4, s.r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  public renderTrails(ctx: CanvasRenderingContext2D, inkMix: number): void {
    ctx.lineCap = 'round';
    for (let i = 0; i < this.trails.length; i += 1) {
      const t = this.trails[i];
      if (!t.active) continue;
      const k = t.life / t.maxLife;
      ctx.globalAlpha = k * 0.65;
      ctx.strokeStyle = lerpHex('#111113', t.color, inkMix);
      ctx.lineWidth = t.width * k;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
      if (t.fancy && k > 0.5) {
        ctx.strokeStyle = '#F5F4EE';
        ctx.lineWidth = Math.max(1.5, t.width * k * 0.3);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  public renderForeground(
    ctx: CanvasRenderingContext2D,
    inkMix: number,
    viewMinX: number,
    viewMaxX: number,
    viewMinY: number,
    viewMaxY: number,
  ): void {
    // Rings
    for (const r of this.rings) {
      const k = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - k, 3);
      ctx.save();
      ctx.globalAlpha = (1 - k) * (r.isAwaken ? 0.55 : 0.85);
      ctx.strokeStyle = lerpHex('#111113', r.color, r.isAwaken ? 0.9 : inkMix);
      ctx.lineWidth = r.isAwaken ? 18 * (1 - k) + 3 : 6 * (1 - k) + 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(2, r.maxR * ease), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles (with viewport culling!)
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      if (p.x < viewMinX || p.x > viewMaxX || p.y < viewMinY || p.y > viewMaxY) continue;
      const k = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, k * 1.4);
      ctx.fillStyle = p.forceColor ? lerpHex('#1A1A1F', p.color, Math.max(0.75, inkMix)) : lerpHex('#141417', p.color, inkMix);
      if (p.shard) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-p.r, -p.r * 0.4);
        ctx.lineTo(p.r, 0);
        ctx.lineTo(-p.r * 0.3, p.r * 0.7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.r * k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Comic impact bursts & words
    for (const pop of this.pops) {
      const k = 1 - pop.life / pop.maxLife;
      const scale = k < 0.2 ? 0.4 + (k / 0.2) * 0.85 : 1.25 - (k - 0.2) * 0.25;
      ctx.save();
      ctx.translate(pop.x, pop.y - k * 24);
      ctx.rotate(pop.rot);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, 1 - Math.pow(k, 2.2));
      const spikes = 7;
      const outer = (16 + pop.intensity * 14);
      const inner = outer * 0.48;
      ctx.fillStyle = lerpHex('#F5F4EE', pop.color, inkMix * 0.85);
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i += 1) {
        const rad = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / spikes;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (pop.word) {
        ctx.font = '900 18px "Archivo Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#F5F4EE';
        ctx.strokeText(pop.word, 0, -2);
        ctx.fillStyle = '#111113';
        ctx.fillText(pop.word, 0, -2);
      }
      ctx.restore();
    }
  }
}
