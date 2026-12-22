import Phaser from 'phaser';
import {
  APP_META,
  FLOOR_Y,
  MAX_SHARDS,
  WEAPON_DEFS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../shared/constants';
import {
  GameSnapshot,
  GraphicsQuality,
  MatchEventFX,
  PlayerSnapshot,
  WallpaperTheme,
  WindowSnapshot,
} from '../shared/types';
import { soundFX } from './SoundFX';

interface GlassShard {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export class BreakOsScene extends Phaser.Scene {
  private gridGfx!: Phaser.GameObjects.Graphics;
  private gfx!: Phaser.GameObjects.Graphics;
  private textPool: Phaser.GameObjects.Text[] = [];
  private labelPool: Phaser.GameObjects.Text[] = [];
  private bgImage: Phaser.GameObjects.Image | null = null;
  private snapshot: GameSnapshot | null = null;
  private cachedPlatforms: GameSnapshot['platforms'] = [];
  private prevPlayerMap = new Map<string, PlayerSnapshot>();
  private windowMap = new Map<string, WindowSnapshot>();
  private colorCache = new Map<string, number>();
  private interpT = 1;
  private lastSnapAt = 0;
  private snapInterval = 0.033;
  private localPlayerId = '';
  private quality: GraphicsQuality = 'HIGH';
  private theme: WallpaperTheme = 'GRAPHITE';
  private shards: GlassShard[] = [];
  private rings: ShockRing[] = [];
  private floats: FloatingText[] = [];
  private seenFxIds = new Set<string>();
  private shakeTime = 0;
  private shakeMaxTime = 0.12;
  private shakeIntensity = 0;
  private hitstopTimer = 0;

  private aimX = WORLD_WIDTH / 2;
  private aimY = WORLD_HEIGHT / 2;
  private autoAimLocked = false;

  private parseHex(hex: string): number {
    const cached = this.colorCache.get(hex);
    if (cached !== undefined) return cached;
    const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
    const val = Number.parseInt(clean, 16);
    const num = Number.isNaN(val) ? 0xffffff : val;
    if (this.colorCache.size < 256) this.colorCache.set(hex, num);
    return num;
  }

  constructor() {
    super({ key: 'BreakOsScene' });
    // Pre-allocate shard object pool for zero GC spikes
    for (let i = 0; i < MAX_SHARDS; i += 1) {
      this.shards.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vrot: 0,
        size: 6,
        color: '#E2E8F0',
        life: 0,
        maxLife: 1,
      });
    }
  }

  preload() {
    this.load.image('breakos_bg', '/src/assets/images/breakos_wallpaper_1797912103185.jpg');
  }

  create() {
    this.cameras.main.setBackgroundColor('#131924');
    if (this.textures.exists('breakos_bg')) {
      this.bgImage = this.add.image(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 'breakos_bg');
      this.bgImage.setDisplaySize(WORLD_WIDTH, WORLD_HEIGHT);
      this.bgImage.setAlpha(0.92);
    }

    this.gridGfx = this.add.graphics();
    this.gfx = this.add.graphics();
    this.applyTheme(this.theme);

    // Pre-create reusable text pools for window titles, names, and damage pops
    for (let i = 0; i < 48; i += 1) {
      const t = this.add.text(0, 0, '', {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '12px',
        color: '#FFFFFF',
      });
      t.setOrigin(0.5);
      t.setVisible(false);
      this.labelPool.push(t);
    }
    for (let i = 0; i < 24; i += 1) {
      const t = this.add.text(0, 0, '', {
        fontFamily: 'Archivo, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#FFFFFF',
        stroke: '#0F172A',
        strokeThickness: 3,
      });
      t.setOrigin(0.5);
      t.setVisible(false);
      this.textPool.push(t);
    }
  }

  public setLocalPlayerId(id: string) {
    this.localPlayerId = id;
  }

  public setQuality(q: GraphicsQuality) {
    this.quality = q;
    this.drawStaticGrid();
  }

  public setTheme(theme: WallpaperTheme) {
    this.theme = theme;
    this.applyTheme(theme);
  }

  private drawStaticGrid() {
    if (!this.gridGfx) return;
    this.gridGfx.clear();
    if (this.quality === 'LOW') return;
    this.gridGfx.lineStyle(1, 0x94a3b8, this.theme === 'BLUEPRINT' ? 0.14 : 0.06);
    this.gridGfx.beginPath();
    for (let x = 0; x <= WORLD_WIDTH; x += 80) {
      this.gridGfx.moveTo(x, 0);
      this.gridGfx.lineTo(x, FLOOR_Y);
    }
    for (let y = 0; y <= FLOOR_Y; y += 80) {
      this.gridGfx.moveTo(0, y);
      this.gridGfx.lineTo(WORLD_WIDTH, y);
    }
    this.gridGfx.strokePath();
  }

  private applyTheme(theme: WallpaperTheme) {
    if (!this.cameras?.main) return;
    if (theme === 'BLUEPRINT') {
      this.cameras.main.setBackgroundColor('#163A66');
      this.bgImage?.setTint(0x93c5fd).setAlpha(0.5);
    } else if (theme === 'SLATE') {
      this.cameras.main.setBackgroundColor('#2F3A4A');
      this.bgImage?.setTint(0xf1f5f9).setAlpha(0.4);
    } else {
      this.cameras.main.setBackgroundColor('#253247');
      this.bgImage?.setTint(0xcbd5e1).setAlpha(0.58);
    }
    this.drawStaticGrid();
  }

  private getLuminance(colorNum: number): number {
    const r = (colorNum >> 16) & 255;
    const g = (colorNum >> 8) & 255;
    const b = colorNum & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  public setAimWorld(wx: number, wy: number, autoLocked = false) {
    this.aimX = wx;
    this.aimY = wy;
    this.autoAimLocked = autoLocked;
  }

  public pushSnapshot(next: GameSnapshot) {
    this.prevPlayerMap.clear();
    if (this.snapshot) {
      for (const p of this.snapshot.players) {
        this.prevPlayerMap.set(p.id, p);
      }
    }
    if (next.platforms.length > 0) {
      this.cachedPlatforms = next.platforms;
    }
    const now = performance.now();
    if (this.lastSnapAt > 0) {
      const measured = (now - this.lastSnapAt) / 1000;
      if (measured > 0.008 && measured < 0.2) {
        this.snapInterval = this.snapInterval * 0.7 + measured * 0.3;
      }
    }
    this.lastSnapAt = now;
    this.snapshot = next;
    this.interpT = 0;

    for (const fx of next.fx) {
      if (this.seenFxIds.has(fx.id)) continue;
      this.seenFxIds.add(fx.id);
      if (this.seenFxIds.size > 240) {
        const first = this.seenFxIds.values().next().value;
        if (first) this.seenFxIds.delete(first);
      }
      this.handleFx(fx);
    }
  }

  private handleFx(fx: MatchEventFX) {
    if (fx.type === 'WINDOW_BREAK') {
      soundFX.playWindowBreak();
      this.spawnShards(fx.x, fx.y, this.quality === 'LOW' ? 10 : this.quality === 'MEDIUM' ? 18 : 26, fx.color || '#E2E8F0');
      this.rings.push({ x: fx.x, y: fx.y, r: 10, maxR: 90 * (fx.size ?? 1), color: fx.color || '#38BDF8', life: 0.35, maxLife: 0.35 });
      this.floats.push({ x: fx.x, y: fx.y - 16, vy: -48, text: 'クラッシュ!', color: '#F97316', life: 0.9, maxLife: 0.9, size: 17 });
    } else if (fx.type === 'EXPLOSION') {
      soundFX.playExplosion();
      const s = fx.size ?? 1;
      this.rings.push({ x: fx.x, y: fx.y, r: 12, maxR: 135 * s, color: fx.color || '#F97316', life: 0.38, maxLife: 0.38 });
      this.spawnShards(fx.x, fx.y, this.quality === 'LOW' ? 8 : 14, fx.color || '#FB923C');
    } else if (fx.type === 'HIT') {
      soundFX.playHit(Number(fx.value) >= 15);
      this.floats.push({
        x: fx.x + (Math.random() - 0.5) * 16,
        y: fx.y,
        vy: -58,
        text: `-${fx.value}`,
        color: Number(fx.value) >= 15 ? '#F97316' : '#F8FAFC',
        life: 0.68,
        maxLife: 0.68,
        size: Number(fx.value) >= 15 ? 20 : 14,
      });
    } else if (fx.type === 'KO') {
      soundFX.playKo();
      this.shake(0.14, 1.8);
      this.rings.push({ x: fx.x, y: fx.y, r: 16, maxR: 170, color: '#F97316', life: 0.5, maxLife: 0.5 });
      this.floats.push({ x: fx.x, y: fx.y - 20, vy: -42, text: 'KO!', color: '#F97316', life: 1.25, maxLife: 1.25, size: 28 });
    } else if (fx.type === 'REFLECT') {
      soundFX.playReflect();
      this.rings.push({ x: fx.x, y: fx.y, r: 8, maxR: 46, color: '#10B981', life: 0.24, maxLife: 0.24 });
    } else if (fx.type === 'SONIC') {
      soundFX.playSonic();
      this.rings.push({ x: fx.x, y: fx.y, r: 12, maxR: 100, color: fx.color || '#A855F7', life: 0.3, maxLife: 0.3 });
    } else if (fx.type === 'HEAL' || fx.type === 'PURCHASE' || fx.type === 'TEXT_POP') {
      if (fx.type === 'HEAL') soundFX.playHeal();
      this.floats.push({
        x: fx.x,
        y: fx.y,
        vy: -42,
        text: String(fx.value ?? ''),
        color: fx.color || '#38BDF8',
        life: 0.78,
        maxLife: 0.78,
        size: 14,
      });
    } else if (fx.type === 'BEAM') {
      soundFX.playBeam((fx.size ?? 1) >= 1.5);
    } else if (fx.type === 'FIREBALL') {
      soundFX.playFireball();
      this.rings.push({ x: fx.x, y: fx.y, r: 10, maxR: 70 * (fx.size ?? 1), color: fx.color || '#F97316', life: 0.28, maxLife: 0.28 });
    } else if (fx.type === 'NOTE') {
      soundFX.playNote(Number(fx.value) || 0);
    } else if (fx.type === 'CHORD') {
      soundFX.playChord();
      this.rings.push({ x: fx.x, y: fx.y, r: 16, maxR: 150, color: fx.color || '#4ADE80', life: 0.42, maxLife: 0.42 });
    } else if (fx.type === 'PUNCH_ARC') {
      soundFX.playPunch((fx.size ?? 1) >= 1.4);
      this.rings.push({ x: fx.x, y: fx.y, r: 6, maxR: 42 * (fx.size ?? 1), color: fx.color || '#EF4444', life: 0.18, maxLife: 0.18 });
    } else if (fx.type === 'KICK') {
      soundFX.playKick();
      this.rings.push({ x: fx.x, y: fx.y, r: 8, maxR: 54, color: fx.color || '#F97316', life: 0.22, maxLife: 0.22 });
    } else if (fx.type === 'GROUND_SMASH') {
      soundFX.playGroundSmash();
      this.rings.push({ x: fx.x, y: fx.y, r: 16, maxR: 165 * (fx.size ?? 1), color: fx.color || '#EF4444', life: 0.36, maxLife: 0.36 });
      this.spawnShards(fx.x, fx.y, this.quality === 'LOW' ? 6 : 12, fx.color || '#F97316');
    } else if (fx.type === 'ICE_FREEZE') {
      soundFX.playIce();
      this.rings.push({ x: fx.x, y: fx.y, r: 8, maxR: 48, color: '#7DD3FC', life: 0.28, maxLife: 0.28 });
    } else if (fx.type === 'ICE_WALL') {
      soundFX.playIce();
      this.rings.push({ x: fx.x, y: fx.y, r: 10, maxR: 62, color: '#38BDF8', life: 0.3, maxLife: 0.3 });
    } else if (fx.type === 'LIGHTNING') {
      soundFX.playLightning();
    } else if (fx.type === 'OVERCHARGE') {
      soundFX.playLightning();
      this.rings.push({ x: fx.x, y: fx.y, r: 16, maxR: 145, color: '#FACC15', life: 0.38, maxLife: 0.38 });
    } else if (fx.type === 'PORTAL_WARP') {
      soundFX.playPortal();
      this.rings.push({ x: fx.x, y: fx.y, r: 6, maxR: 58, color: '#A855F7', life: 0.28, maxLife: 0.28 });
    } else if (fx.type === 'SPACE_BURST') {
      soundFX.playPortal();
      this.rings.push({ x: fx.x, y: fx.y, r: 14, maxR: 155, color: '#C084FC', life: 0.4, maxLife: 0.4 });
    }
  }

  private shake(duration: number, intensity: number) {
    if (this.quality === 'LOW') return;
    const clampedDur = Math.min(0.16, duration);
    const clampedInt = Math.min(2.0, intensity);
    this.shakeTime = Math.max(this.shakeTime, clampedDur);
    this.shakeMaxTime = Math.max(0.05, this.shakeTime);
    this.shakeIntensity = Math.min(2.0, Math.max(this.shakeIntensity, clampedInt));
  }

  private spawnShards(x: number, y: number, count: number, color: string) {
    let spawned = 0;
    for (let i = 0; i < this.shards.length && spawned < count; i += 1) {
      const sh = this.shards[i];
      if (sh.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 290;
      sh.active = true;
      sh.x = x + (Math.random() - 0.5) * 32;
      sh.y = y + (Math.random() - 0.5) * 24;
      sh.vx = Math.cos(a) * sp;
      sh.vy = Math.sin(a) * sp - 110;
      sh.rot = Math.random() * Math.PI;
      sh.vrot = (Math.random() - 0.5) * 12;
      sh.size = 5 + Math.random() * 8;
      sh.color = Math.random() > 0.35 ? '#E2E8F0' : color;
      sh.life = 0.85 + Math.random() * 0.55;
      sh.maxLife = sh.life;
      spawned += 1;
    }
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.hitstopTimer = 0;

    this.interpT = Math.min(1, this.interpT + dt / Math.max(0.016, this.snapInterval));

    // Smooth, gentle damped micro-shake (KO only) so the camera stays rock-steady
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const decay = this.shakeTime / this.shakeMaxTime;
      const amp = this.shakeIntensity * decay * decay;
      const ox = (Math.random() - 0.5) * 2 * amp;
      const oy = (Math.random() - 0.5) * 2 * amp;
      this.cameras.main.setScroll(ox, oy);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    } else {
      this.cameras.main.setScroll(0, 0);
    }

    // Step particles
    for (const sh of this.shards) {
      if (!sh.active) continue;
      sh.life -= dt;
      if (sh.life <= 0) {
        sh.active = false;
        continue;
      }
      sh.vy += 680 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vrot * dt;
      if (sh.y > FLOOR_Y - 4) {
        sh.y = FLOOR_Y - 4;
        sh.vy *= -0.35;
        sh.vx *= 0.72;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
      } else {
        const progress = 1 - r.life / r.maxLife;
        r.r = r.maxR * progress;
      }
    }

    for (let i = this.floats.length - 1; i >= 0; i -= 1) {
      const f = this.floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    this.renderFrame();
  }

  private lerp(a: number, b: number): number {
    return a + (b - a) * this.interpT;
  }

  private renderFrame() {
    const g = this.gfx;
    g.clear();
    let labelIdx = 0;
    let textIdx = 0;

    const putLabel = (x: number, y: number, txt: string, color = '#E2E8F0', size = '11px', bg?: string) => {
      if (labelIdx >= this.labelPool.length) return;
      const t = this.labelPool[labelIdx++];
      if (!t.visible) t.setVisible(true);
      if (Math.abs(t.x - x) > 0.25 || Math.abs(t.y - y) > 0.25) t.setPosition(x, y);
      if (t.text !== txt) t.setText(txt);
      const nextBg = bg ?? 'transparent';
      if (t.getData('_sz') !== size) {
        t.setFontSize(size);
        t.setData('_sz', size);
      }
      if (t.getData('_col') !== color) {
        t.setColor(color);
        t.setData('_col', color);
      }
      if (t.getData('_bg') !== nextBg) {
        t.setBackgroundColor(nextBg);
        t.setPadding(bg ? 3 : 0, bg ? 1 : 0);
        t.setData('_bg', nextBg);
      }
    };

    const putFloat = (x: number, y: number, txt: string, color: string, size: number, alpha: number) => {
      if (textIdx >= this.textPool.length) return;
      const t = this.textPool[textIdx++];
      if (!t.visible) t.setVisible(true);
      t.setPosition(x, y);
      if (t.text !== txt) t.setText(txt);
      if (t.getData('_col') !== color) {
        t.setColor(color);
        t.setData('_col', color);
      }
      if (t.getData('_sz') !== size) {
        t.setFontSize(`${size}px`);
        t.setData('_sz', size);
      }
      t.setAlpha(alpha);
    };

    // Hide unused text pool slots at end
    const snap = this.snapshot;
    if (!snap) {
      for (const l of this.labelPool) if (l.visible) l.setVisible(false);
      for (const t of this.textPool) if (t.visible) t.setVisible(false);
      return;
    }

    // Static architectural grid is pre-rendered once into this.gridGfx for zero per-frame overhead.

    // Wallpaper cracks (Desktop Destruction)
    if (snap.wallpaperCracks && snap.wallpaperCracks.length > 0) {
      for (const cr of snap.wallpaperCracks) {
        const alpha = Math.max(0.12, Math.min(0.65, cr.life / 8));
        g.lineStyle(1.8, 0xe2e8f0, alpha);
        const s = cr.size;
        g.beginPath();
        g.moveTo(cr.x - s * 0.7, cr.y - s * 0.4);
        g.lineTo(cr.x, cr.y);
        g.lineTo(cr.x + s * 0.8, cr.y - s * 0.25);
        g.moveTo(cr.x, cr.y);
        g.lineTo(cr.x - s * 0.3, cr.y + s * 0.75);
        g.moveTo(cr.x, cr.y);
        g.lineTo(cr.x + s * 0.45, cr.y + s * 0.6);
        g.strokePath();
      }
    }

    // Interactive Desktop Icons (fall back to decorative if empty)
    if (snap.desktopIcons && snap.desktopIcons.length > 0) {
      for (const ic of snap.desktopIcons) {
        if (ic.broken) continue;
        const col = this.parseHex(ic.color);
        g.fillStyle(col, 0.32);
        g.fillRoundedRect(ic.x - 16, ic.y - 16, 32, 26, 4);
        g.lineStyle(1.5, col, 0.75);
        g.strokeRoundedRect(ic.x - 16, ic.y - 16, 32, 26, 4);
        if (ic.kind === 'FOLDER') {
          g.fillStyle(col, 0.75);
          g.fillRoundedRect(ic.x - 14, ic.y - 21, 14, 6, 2);
        } else if (ic.kind === 'SHORTCUT') {
          g.fillStyle(0xf8fafc, 0.8);
          g.fillTriangle(ic.x - 12, ic.y + 6, ic.x - 6, ic.y + 6, ic.x - 12, ic.y);
        }
        putLabel(ic.x, ic.y + 20, ic.label, '#CBD5E1', '9px');
      }
    } else {
      const deskIcons = [
        { label: 'BREAK_OS', y: 98, col: 0x3b82f6 },
        { label: 'Users', y: 178, col: 0xf59e0b },
        { label: 'Logs', y: 258, col: 0x64748b },
        { label: 'Manual', y: 338, col: 0x10b981 },
      ];
      for (const ic of deskIcons) {
        g.fillStyle(ic.col, 0.25);
        g.fillRoundedRect(34, ic.y - 18, 34, 28, 4);
        g.lineStyle(1, ic.col, 0.55);
        g.strokeRoundedRect(34, ic.y - 18, 34, 28, 4);
        putLabel(51, ic.y + 20, ic.label, '#94A3B8', '10px');
      }
    }

    // Shrinking safe zone walls (LAST_PROCESS)
    if (snap.mode === 'LAST_PROCESS' && snap.safeZoneLeft > 28) {
      g.fillStyle(0xef4444, 0.2);
      g.fillRect(0, 0, snap.safeZoneLeft, FLOOR_Y);
      g.fillRect(snap.safeZoneRight, 0, WORLD_WIDTH - snap.safeZoneRight, FLOOR_Y);
      g.lineStyle(3, 0xef4444, 0.85);
      g.beginPath();
      g.moveTo(snap.safeZoneLeft, 0);
      g.lineTo(snap.safeZoneLeft, FLOOR_Y);
      g.moveTo(snap.safeZoneRight, 0);
      g.lineTo(snap.safeZoneRight, FLOOR_Y);
      g.strokePath();
    }

    // Capture Zones (SYSTEM_CAPTURE)
    if (snap.mode === 'SYSTEM_CAPTURE') {
      for (const cz of snap.captureZones) {
        const zColor = cz.owner === 0 ? 0x3b82f6 : cz.owner === 1 ? 0xf97316 : 0x94a3b8;
        g.fillStyle(zColor, 0.14);
        g.fillRect(cz.x - cz.w / 2, cz.y - cz.h / 2, cz.w, cz.h);
        g.lineStyle(2, zColor, 0.72);
        g.strokeRect(cz.x - cz.w / 2, cz.y - cz.h / 2, cz.w, cz.h);
        const pct = Math.abs(cz.progress) / 100;
        const barCol = cz.progress >= 0 ? 0x3b82f6 : 0xf97316;
        g.fillStyle(barCol, 0.85);
        g.fillRect(cz.x - cz.w / 2, cz.y - cz.h / 2 - 8, cz.w * pct, 5);
        putLabel(cz.x, cz.y - cz.h / 2 - 18, `${cz.id} ${cz.owner === 0 ? '[青]' : cz.owner === 1 ? '[橙]' : ''}`, '#F8FAFC', '11px');
      }
    }

    // Taskbar floor lip (visual foundation of the arena, flickers when damaged)
    const tbDamaged = (snap.taskbarDamagedTimer ?? 0) > 0;
    const tbFlicker = tbDamaged && Math.floor(snap.elapsed * 22) % 2 === 0;
    g.fillStyle(tbFlicker ? 0x7f1d1d : 0x0f172a, 0.96);
    g.fillRect(0, FLOOR_Y, WORLD_WIDTH, WORLD_HEIGHT - FLOOR_Y);
    g.lineStyle(tbDamaged ? 3 : 2, tbDamaged ? 0xef4444 : 0x334155, 1);
    g.beginPath();
    g.moveTo(0, FLOOR_Y);
    g.lineTo(WORLD_WIDTH, FLOOR_Y);
    g.strokePath();
    if (tbDamaged) {
      g.lineStyle(1.5, 0xf97316, 0.8);
      for (let sx = 80; sx < WORLD_WIDTH - 80; sx += 190) {
        g.beginPath();
        g.moveTo(sx, FLOOR_Y);
        g.lineTo(sx + 16, FLOOR_Y + 9);
        g.lineTo(sx + 30, FLOOR_Y + 3);
        g.strokePath();
      }
    }

    // Arena Platforms (Folders / Monitor / Rack / Recycle Bin)
    const platforms = snap.platforms.length > 0 ? snap.platforms : this.cachedPlatforms;
    for (const plat of platforms) {
      const x = plat.x - plat.w / 2;
      const y = plat.y - plat.h / 2;
      if (plat.kind === 'RECYCLE') {
        g.fillStyle(0x334155, 0.95);
        g.fillRoundedRect(x, y, plat.w, plat.h, 4);
        g.lineStyle(2, 0x64748b, 1);
        g.strokeRoundedRect(x, y, plat.w, plat.h, 4);
        putLabel(plat.x, plat.y + 1, 'ゴミ箱', '#CBD5E1', '10px');
      } else if (plat.kind === 'FOLDER') {
        g.fillStyle(0xd97706, 0.9);
        g.fillRoundedRect(x + 8, y - 7, 46, 9, 3);
        g.fillStyle(0xf59e0b, 0.94);
        g.fillRoundedRect(x, y, plat.w, plat.h, 4);
        g.lineStyle(1.5, 0xfef3c7, 0.65);
        g.strokeRoundedRect(x, y, plat.w, plat.h, 4);
        putLabel(plat.x, plat.y + 1, plat.label, '#0F172A', '10px');
      } else {
        g.fillStyle(0x1e293b, 0.96);
        g.fillRoundedRect(x, y, plat.w, plat.h, 3);
        g.lineStyle(2, plat.kind === 'MONITOR' ? 0x3b82f6 : 0x64748b, 0.85);
        g.strokeRoundedRect(x, y, plat.w, plat.h, 3);
        putLabel(plat.x, plat.y + 1, plat.label, '#E2E8F0', '10px');
      }
    }

    // Paint spawned shapes
    for (const s of snap.paintShapes) {
      const col = this.parseHex(s.color);
      this.drawRotatedRect(g, s.x, s.y, s.kind === 'circle' ? s.w : s.w, s.kind === 'circle' ? s.w : s.h, s.angle, col, 0.85, 0xffffff, s.kind === 'circle');
    }

    // Field Zones (STRING_NET, STICKY_SLIME, TIME_SLOW)
    for (const z of snap.zones ?? []) {
      const col = this.parseHex(z.color);
      const fade = Math.max(0.18, Math.min(1, z.life / Math.max(0.01, z.maxLife)));
      if (z.kind === 'STRING_NET') {
        g.fillStyle(col, 0.1 * fade);
        g.fillCircle(z.x, z.y, z.radius);
        g.lineStyle(2, col, 0.65 * fade);
        g.strokeCircle(z.x, z.y, z.radius);
        for (let k = -z.radius + 16; k < z.radius; k += 22) {
          const half = Math.sqrt(Math.max(0, z.radius * z.radius - k * k));
          g.lineStyle(1, col, 0.45 * fade);
          g.beginPath();
          g.moveTo(z.x + k, z.y - half);
          g.lineTo(z.x + k, z.y + half);
          g.moveTo(z.x - half, z.y + k);
          g.lineTo(z.x + half, z.y + k);
          g.strokePath();
        }
      } else if (z.kind === 'STICKY_SLIME') {
        g.fillStyle(col, 0.24 * fade);
        g.fillCircle(z.x, z.y, z.radius);
        g.lineStyle(2.5, col, 0.72 * fade);
        g.strokeCircle(z.x, z.y, z.radius);
      } else if (z.kind === 'TIME_SLOW') {
        g.fillStyle(col, 0.11 * fade);
        g.fillCircle(z.x, z.y, z.radius);
        g.lineStyle(2.5, col, 0.8 * fade);
        g.strokeCircle(z.x, z.y, z.radius);
        // Rotating clock hand
        const a = snap.elapsed * 1.4;
        g.beginPath();
        g.moveTo(z.x, z.y);
        g.lineTo(z.x + Math.cos(a) * (z.radius * 0.6), z.y + Math.sin(a) * (z.radius * 0.6));
        g.moveTo(z.x, z.y);
        g.lineTo(z.x + Math.cos(a * 0.25) * (z.radius * 0.38), z.y + Math.sin(a * 0.25) * (z.radius * 0.38));
        g.strokePath();
      }
    }

    // Physics OS Windows
    for (const w of snap.windows) {
      if (w.crashed) continue;
      this.drawWindow(g, w, snap.elapsed, putLabel);
    }

    // Ice Walls (BLUE)
    for (const iw of snap.iceWalls ?? []) {
      const fade = Math.max(0.25, Math.min(1, iw.life / Math.max(0.01, iw.maxLife)));
      g.fillStyle(0x7dd3fc, 0.45 * fade);
      g.fillRoundedRect(iw.x - iw.w / 2, iw.y - iw.h / 2, iw.w, iw.h, 4);
      g.lineStyle(2.5, 0xe0f2fe, 0.9 * fade);
      g.strokeRoundedRect(iw.x - iw.w / 2, iw.y - iw.h / 2, iw.w, iw.h, 4);
      // Diagonal frost glint
      g.lineStyle(1.5, 0xffffff, 0.7 * fade);
      g.beginPath();
      g.moveTo(iw.x - iw.w * 0.35, iw.y - iw.h * 0.3);
      g.lineTo(iw.x + iw.w * 0.35, iw.y - iw.h * 0.1);
      g.strokePath();
      const hpPct = Math.max(0, iw.hp / Math.max(1, iw.maxHp));
      g.fillStyle(0x0f172a, 0.6);
      g.fillRect(iw.x - iw.w / 2, iw.y - iw.h / 2 - 7, iw.w, 3);
      g.fillStyle(0x38bdf8, 0.95);
      g.fillRect(iw.x - iw.w / 2, iw.y - iw.h / 2 - 7, iw.w * hpPct, 3);
    }

    // Summons (CLONE, TURRET, REMOTE_BOMB, STONE_PILLAR, AFTERIMAGE, REFLECT_WALL, MIRROR_WALL)
    for (const sm of snap.summons ?? []) {
      const col = this.parseHex(sm.color);
      const fade = Math.max(0.25, Math.min(1, sm.life / Math.max(0.01, sm.maxLife)));
      if (sm.kind === 'CLONE' || sm.kind === 'AFTERIMAGE') {
        const a = sm.kind === 'AFTERIMAGE' ? 0.4 * fade : 0.78 * fade;
        g.lineStyle(4, col, a);
        g.beginPath();
        g.moveTo(sm.x, sm.y - 8);
        g.lineTo(sm.x, sm.y + 12);
        g.moveTo(sm.x, sm.y + 12);
        g.lineTo(sm.x - 10, sm.y + 28);
        g.moveTo(sm.x, sm.y + 12);
        g.lineTo(sm.x + 10, sm.y + 28);
        g.moveTo(sm.x, sm.y - 4);
        g.lineTo(sm.x + sm.facing * 16, sm.y + 2);
        g.strokePath();
        g.fillStyle(0x0f172a, a);
        g.fillCircle(sm.x, sm.y - 18, 9);
        g.lineStyle(2.5, col, a);
        g.strokeCircle(sm.x, sm.y - 18, 9);
        if (sm.kind === 'CLONE') {
          putLabel(sm.x, sm.y - 34, '分身', sm.color, '9px');
        }
      } else if (sm.kind === 'TURRET') {
        g.fillStyle(0x1e293b, 0.96);
        g.fillRoundedRect(sm.x - 14, sm.y - 12, 28, 24, 4);
        g.lineStyle(2, col, 1);
        g.strokeRoundedRect(sm.x - 14, sm.y - 12, 28, 24, 4);
        g.fillStyle(col, 0.95);
        g.fillRect(sm.x + (sm.facing > 0 ? 4 : -22), sm.y - 5, 18, 6);
        putLabel(sm.x, sm.y - 22, `砲台 ${Math.round(sm.hp)}`, '#E2E8F0', '9px');
      } else if (sm.kind === 'REMOTE_BOMB') {
        const pulse = Math.sin(snap.elapsed * 14) > 0;
        g.fillStyle(0x0f172a, 0.95);
        g.fillCircle(sm.x, sm.y, 11);
        g.lineStyle(2.5, pulse ? 0xef4444 : 0xf97316, 1);
        g.strokeCircle(sm.x, sm.y, 11);
        g.fillStyle(pulse ? 0xef4444 : 0xfacc15, 1);
        g.fillCircle(sm.x, sm.y, 3.5);
      } else if (sm.kind === 'STONE_PILLAR') {
        g.fillStyle(0x78350f, 0.94);
        g.fillRoundedRect(sm.x - sm.w / 2, sm.y - sm.h / 2, sm.w, sm.h, 3);
        g.lineStyle(2.5, 0xd6d3d1, 0.85);
        g.strokeRoundedRect(sm.x - sm.w / 2, sm.y - sm.h / 2, sm.w, sm.h, 3);
      } else if (sm.kind === 'REFLECT_WALL' || sm.kind === 'MIRROR_WALL') {
        g.fillStyle(sm.kind === 'MIRROR_WALL' ? 0xe2e8f0 : 0x22d3ee, 0.4 * fade);
        g.fillRoundedRect(sm.x - sm.w / 2, sm.y - sm.h / 2, sm.w, sm.h, 3);
        g.lineStyle(3, sm.kind === 'MIRROR_WALL' ? 0xffffff : 0x67e8f9, 0.95 * fade);
        g.strokeRoundedRect(sm.x - sm.w / 2, sm.y - sm.h / 2, sm.w, sm.h, 3);
      }
    }

    // Portals (PURPLE)
    for (const pt of snap.portals ?? []) {
      const col = this.parseHex(pt.color);
      const pulse = Math.sin(snap.elapsed * 8) * 3;
      g.lineStyle(1, col, 0.25);
      g.beginPath();
      g.moveTo(pt.ax, pt.ay);
      g.lineTo(pt.bx, pt.by);
      g.strokePath();
      for (const [px, py] of [[pt.ax, pt.ay], [pt.bx, pt.by]]) {
        g.fillStyle(0x2e1065, 0.55);
        g.fillCircle(px, py, pt.radius * 0.72);
        g.lineStyle(3.5, col, 0.92);
        g.strokeCircle(px, py, pt.radius + pulse * 0.4);
        g.lineStyle(1.5, 0xffffff, 0.75);
        g.strokeCircle(px, py, pt.radius * 0.55);
      }
    }

    // Collectible File Pickups
    for (const pk of snap.pickups) {
      const def = WEAPON_DEFS[pk.weaponId];
      const bob = Math.sin(snap.elapsed * 4 + pk.x * 0.05) * 4;
      const col = this.parseHex(def.color);
      g.fillStyle(0xf8fafc, 0.95);
      g.fillRoundedRect(pk.x - 13, pk.y - 16 + bob, 26, 30, 3);
      g.lineStyle(2, col, 1);
      g.strokeRoundedRect(pk.x - 13, pk.y - 16 + bob, 26, 30, 3);
      // Folded corner
      g.fillStyle(col, 0.9);
      g.fillTriangle(pk.x + 5, pk.y - 16 + bob, pk.x + 13, pk.y - 8 + bob, pk.x + 5, pk.y - 8 + bob);
      putLabel(pk.x, pk.y + 2 + bob, def.ext, '#0F172A', '9px');
    }

    // Viruses (VIRUS_INVASION)
    for (const v of snap.viruses) {
      const col = v.kind === 'RANSOM_CORE' ? 0xdc2626 : v.kind === 'TROJAN' ? 0x22c55e : 0x84cc16;
      g.fillStyle(0x0f172a, 0.9);
      g.fillCircle(v.x, v.y, v.radius);
      g.lineStyle(3, col, 1);
      g.strokeCircle(v.x, v.y, v.radius);
      // Spikes
      for (let i = 0; i < 6; i += 1) {
        const a = snap.elapsed * 2 + (i * Math.PI) / 3;
        g.lineStyle(2, col, 0.9);
        g.beginPath();
        g.moveTo(v.x + Math.cos(a) * v.radius, v.y + Math.sin(a) * v.radius);
        g.lineTo(v.x + Math.cos(a) * (v.radius + 7), v.y + Math.sin(a) * (v.radius + 7));
        g.strokePath();
      }
      // Glowing eyes
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(v.x + v.facing * 6 - 4, v.y - 3, 3.2);
      g.fillCircle(v.x + v.facing * 6 + 5, v.y - 3, 3.2);
      // HP bar
      g.fillStyle(0x0f172a, 0.85);
      g.fillRect(v.x - v.radius, v.y - v.radius - 11, v.radius * 2, 4);
      g.fillStyle(col, 1);
      g.fillRect(v.x - v.radius, v.y - v.radius - 11, v.radius * 2 * (v.hp / v.maxHp), 4);
    }

    // Grab constraint tether lines (with procedural anchor)
    // Grab constraint tether lines (O(1) window lookup)
    this.windowMap.clear();
    for (const w of snap.windows) {
      this.windowMap.set(w.id, w);
    }
    for (const p of snap.players) {
      if (!p.grabbedWindowId) continue;
      const win = this.windowMap.get(p.grabbedWindowId);
      if (!win) continue;
      const tx = p.grabAnchorX ?? win.x;
      const ty = p.grabAnchorY ?? (win.y - win.h * 0.35);
      g.lineStyle(2, 0xf97316, 0.9);
      g.beginPath();
      g.moveTo(p.x + p.facing * 14, p.y - 12);
      g.lineTo(tx, ty);
      g.strokePath();
    }

    // Skill Tethers (PINK string hook etc.)
    for (const tt of snap.tethers ?? []) {
      const col = this.parseHex(tt.color);
      g.lineStyle(2.8, col, 0.92);
      g.beginPath();
      g.moveTo(tt.x1, tt.y1);
      g.lineTo(tt.x2, tt.y2);
      g.strokePath();
    }

    // Players (stickmen or ragdolls)
    for (const p of snap.players) {
      const prev = this.prevPlayerMap.get(p.id);
      const drawP: PlayerSnapshot = prev && !p.ragdollLimbs && !prev.ragdollLimbs
        ? { ...p, x: this.lerp(prev.x, p.x), y: this.lerp(prev.y, p.y) }
        : p;
      this.drawPlayer(g, drawP, putLabel);
    }

    // Beams (BLACK)
    for (const b of snap.beams ?? []) {
      const fade = Math.max(0.15, b.life / Math.max(0.01, b.maxLife));
      const acc = this.parseHex(b.accentColor);
      g.lineStyle(b.width * 2.1, acc, 0.42 * fade);
      g.beginPath();
      g.moveTo(b.x1, b.y1);
      g.lineTo(b.x2, b.y2);
      g.strokePath();
      g.lineStyle(b.width, 0xffffff, 0.95 * fade);
      g.beginPath();
      g.moveTo(b.x1, b.y1);
      g.lineTo(b.x2, b.y2);
      g.strokePath();
    }

    // Lightning Arcs (YELLOW)
    for (const arc of snap.lightningArcs ?? []) {
      if (arc.points.length < 2) continue;
      const fade = Math.max(0.2, arc.life / Math.max(0.01, arc.maxLife));
      const col = this.parseHex(arc.color);
      g.lineStyle(6, col, 0.35 * fade);
      g.beginPath();
      g.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i += 1) {
        g.lineTo(arc.points[i].x, arc.points[i].y);
      }
      g.strokePath();
      g.lineStyle(2.5, 0xfef9c3, 0.98 * fade);
      g.beginPath();
      g.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i += 1) {
        g.lineTo(arc.points[i].x, arc.points[i].y);
      }
      g.strokePath();
    }

    // Projectiles (file weapons + all 18 character abilities)
    for (const pr of snap.projectiles) {
      const col = this.parseHex(pr.color);
      if (pr.kind === 'SONIC_WAVE' || pr.kind === 'HOMING_SONIC' || pr.kind === 'MEDIA_PULSE' || pr.kind === 'SOUND_WAVE' || pr.kind === 'SPACE_BURST') {
        g.lineStyle(3.5, col, 0.95);
        g.strokeCircle(pr.x, pr.y, pr.radius);
        g.lineStyle(1.5, 0xffffff, 0.75);
        g.strokeCircle(pr.x, pr.y, pr.radius * 0.55);
      } else if (pr.kind === 'FIREBALL') {
        g.fillStyle(0xf97316, 0.4);
        g.fillCircle(pr.x, pr.y, pr.radius * 1.45);
        g.fillStyle(0xfb923c, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.fillStyle(0xfef08a, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius * 0.48);
      } else if (pr.kind === 'NOTE_SHOT') {
        const glyphs = ['♪', '♫', '♬'];
        const ch = glyphs[(pr.noteVariant ?? 0) % glyphs.length];
        g.fillStyle(col, 0.25);
        g.fillCircle(pr.x, pr.y, pr.radius + 3);
        putLabel(pr.x, pr.y, ch, pr.color, '17px');
      } else if (pr.kind === 'ICE_SHOT') {
        this.drawRotatedRect(g, pr.x, pr.y, pr.radius * 2.2, pr.radius * 1.1, pr.angle, 0x7dd3fc, 0.95, 0xe0f2fe);
      } else if (pr.kind === 'SPARK_SHOT') {
        g.fillStyle(0xfacc15, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.lineStyle(2, 0xffffff, 0.9);
        g.strokeCircle(pr.x, pr.y, pr.radius + 3);
      } else if (pr.kind === 'VOID_BULLET') {
        g.fillStyle(0x1e1b4b, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.lineStyle(2.5, 0xa855f7, 0.95);
        g.strokeCircle(pr.x, pr.y, pr.radius + 2);
      } else if (pr.kind === 'BOMB_THROW') {
        g.fillStyle(0x0f172a, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.lineStyle(2.5, 0xf97316, 1);
        g.strokeCircle(pr.x, pr.y, pr.radius);
        g.fillStyle(0xfef08a, 1);
        g.fillCircle(pr.x + 2, pr.y - pr.radius + 1, 2.5);
      } else if (pr.kind === 'GLITCH_BULLET') {
        const jx = (Math.random() - 0.5) * 4;
        const jy = (Math.random() - 0.5) * 4;
        g.fillStyle(0xf472b6, 0.9);
        g.fillRect(pr.x - pr.radius + jx, pr.y - pr.radius + jy, pr.radius * 2, pr.radius * 2);
        g.lineStyle(1.5, 0x22d3ee, 0.9);
        g.strokeRect(pr.x - pr.radius - jx * 0.6, pr.y - pr.radius, pr.radius * 2, pr.radius * 2);
      } else if (pr.kind === 'SHADOW_KNIFE' || pr.kind === 'CLOCK_NEEDLE' || pr.kind === 'MIRROR_SHARD') {
        this.drawRotatedRect(g, pr.x, pr.y, pr.radius * 2.8, 5, pr.angle, col, 0.95, 0xffffff);
      } else if (pr.kind === 'LIGHT_SHOT' || pr.kind === 'BARRIER_SHOT' || pr.kind === 'TURRET_SHOT') {
        g.fillStyle(col, 0.9);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.lineStyle(2, 0xffffff, 0.85);
        g.strokeCircle(pr.x, pr.y, pr.radius);
      } else if (pr.kind === 'SLIME_SHOT' || pr.kind === 'GIANT_SLIME') {
        g.fillStyle(col, 0.85);
        g.fillCircle(pr.x, pr.y, pr.radius);
        g.fillStyle(0xecfccb, 0.7);
        g.fillCircle(pr.x - pr.radius * 0.28, pr.y - pr.radius * 0.28, pr.radius * 0.28);
      } else if (pr.kind === 'METEOR_ROCK') {
        this.drawRotatedRect(g, pr.x, pr.y, pr.radius * 1.9, pr.radius * 1.7, snap.elapsed * 4 + pr.angle, 0x78350f, 0.95, 0xf97316);
      } else if (pr.kind === 'TOOL_SHOT' || pr.kind === 'ICON_THROW') {
        this.drawRotatedRect(g, pr.x, pr.y, pr.radius * 2, pr.radius * 2, snap.elapsed * 10, col, 0.95, 0xf8fafc);
        if (pr.text) putLabel(pr.x, pr.y, pr.text.slice(0, 4), '#FFFFFF', '9px');
      } else if (pr.kind === 'ZIP_BOMB' || pr.kind === 'EXPLOSIVE_TEXT') {
        g.fillStyle(col, 0.95);
        g.fillRoundedRect(pr.x - pr.radius, pr.y - pr.radius, pr.radius * 2, pr.radius * 2, 5);
        g.lineStyle(2, 0xffffff, 0.9);
        g.strokeRoundedRect(pr.x - pr.radius, pr.y - pr.radius, pr.radius * 2, pr.radius * 2, 5);
        if (pr.text) putLabel(pr.x, pr.y, pr.text, '#0F172A', '10px');
      } else if (pr.kind === 'GIF_BOOMERANG' || pr.kind === 'DATA_SHURIKEN' || pr.kind === 'FIREWALL_BOOMERANG') {
        const spin = snap.elapsed * 16;
        g.lineStyle(3.5, col, 1);
        g.beginPath();
        g.moveTo(pr.x + Math.cos(spin) * pr.radius, pr.y + Math.sin(spin) * pr.radius);
        g.lineTo(pr.x - Math.cos(spin) * pr.radius, pr.y - Math.sin(spin) * pr.radius);
        g.moveTo(pr.x + Math.cos(spin + 1.57) * pr.radius, pr.y + Math.sin(spin + 1.57) * pr.radius);
        g.lineTo(pr.x - Math.cos(spin + 1.57) * pr.radius, pr.y - Math.sin(spin + 1.57) * pr.radius);
        g.strokePath();
      } else if (pr.kind === 'NOTEPAD_BULLET' || pr.kind === 'TEXT_SLASH') {
        g.fillStyle(0x0f172a, 0.88);
        const bw = Math.max(26, (pr.text?.length ?? 3) * 8 + 10);
        g.fillRoundedRect(pr.x - bw / 2, pr.y - 12, bw, 24, 4);
        g.lineStyle(2, col, 1);
        g.strokeRoundedRect(pr.x - bw / 2, pr.y - 12, bw, 24, 4);
        if (pr.text) putLabel(pr.x, pr.y, pr.text.slice(0, 12), '#F8FAFC', '10px');
      } else {
        g.fillStyle(col, 0.95);
        g.fillCircle(pr.x, pr.y, pr.radius);
      }
    }

    // Cursor Invasion Giant NPC Boss
    if (snap.cursorBoss.active) {
      const { x, y, clicking } = snap.cursorBoss;
      g.fillStyle(clicking ? 0xf97316 : 0xffffff, 0.96);
      g.lineStyle(4, 0x0f172a, 1);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 48, y + 66);
      g.lineTo(x + 22, y + 64);
      g.lineTo(x + 34, y + 96);
      g.lineTo(x + 18, y + 102);
      g.lineTo(x + 6, y + 70);
      g.lineTo(x - 10, y + 86);
      g.closePath();
      g.fillPath();
      g.strokePath();
      putLabel(x + 22, y - 16, '巨大カーソル', '#F97316', '11px', '#0F172A');
    }

    // Glass shards
    for (const sh of this.shards) {
      if (!sh.active) continue;
      const alpha = Math.max(0, sh.life / sh.maxLife);
      const col = this.parseHex(sh.color);
      g.fillStyle(col, alpha);
      const c = Math.cos(sh.rot) * sh.size;
      const s = Math.sin(sh.rot) * sh.size;
      g.fillTriangle(sh.x + c, sh.y + s, sh.x - s, sh.y + c, sh.x - c * 0.7, sh.y - s * 0.7);
    }

    // Shock rings
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      const col = this.parseHex(r.color);
      g.lineStyle(3.5 * alpha + 1, col, alpha);
      g.strokeCircle(r.x, r.y, r.r);
    }

    // Subtle aim reticle (with lock-on ring when touch auto-aim is active)
    const me = snap.players.find((p) => p.id === this.localPlayerId);
    if (me && me.alive && !me.ragdollLimbs) {
      if (this.autoAimLocked) {
        const pulse = 20 + Math.sin(this.time.now * 0.015) * 4;
        g.lineStyle(1.5, 0xfef08a, 0.35);
        g.beginPath();
        g.moveTo(me.x, me.y);
        g.lineTo(this.aimX, this.aimY);
        g.strokePath();

        g.lineStyle(2.5, 0xfacc15, 0.9);
        g.strokeCircle(this.aimX, this.aimY, pulse);
        g.lineStyle(1.8, 0xef4444, 0.92);
        g.strokeCircle(this.aimX, this.aimY, 12);
      } else {
        g.lineStyle(1.5, 0xf97316, 0.72);
        g.strokeCircle(this.aimX, this.aimY, 10);
      }
      g.beginPath();
      g.moveTo(this.aimX - 15, this.aimY);
      g.lineTo(this.aimX - 5, this.aimY);
      g.moveTo(this.aimX + 5, this.aimY);
      g.lineTo(this.aimX + 15, this.aimY);
      g.moveTo(this.aimX, this.aimY - 15);
      g.lineTo(this.aimX, this.aimY - 5);
      g.moveTo(this.aimX, this.aimY + 5);
      g.lineTo(this.aimX, this.aimY + 15);
      g.strokePath();
    }

    // Blue Screen Event overlay
    if (snap.blueScreen) {
      g.fillStyle(0x1d4ed8, 0.36);
      g.fillRect(0, 0, WORLD_WIDTH, FLOOR_Y);
    }

    // Floating combat texts
    for (const f of this.floats) {
      const alpha = Math.max(0, Math.min(1, (f.life / f.maxLife) * 1.4));
      putFloat(f.x, f.y, f.text, f.color, f.size, alpha);
    }

    // Hide unused pool entries
    for (let i = labelIdx; i < this.labelPool.length; i += 1) {
      this.labelPool[i].setVisible(false);
    }
    for (let i = textIdx; i < this.textPool.length; i += 1) {
      this.textPool[i].setVisible(false);
    }
  }

  private drawRotatedRect(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    w: number,
    h: number,
    angle: number,
    fill: number,
    alpha: number,
    stroke: number,
    isCircle = false
  ) {
    if (isCircle) {
      g.fillStyle(fill, alpha);
      g.fillCircle(cx, cy, w / 2);
      g.lineStyle(2, stroke, 0.85);
      g.strokeCircle(cx, cy, w / 2);
      return;
    }
    const hw = w / 2;
    const hh = h / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const pts = [
      { x: cx + (-hw * c - -hh * s), y: cy + (-hw * s + -hh * c) },
      { x: cx + (hw * c - -hh * s), y: cy + (hw * s + -hh * c) },
      { x: cx + (hw * c - hh * s), y: cy + (hw * s + hh * c) },
      { x: cx + (-hw * c - hh * s), y: cy + (-hw * s + hh * c) },
    ];
    g.fillStyle(fill, alpha);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    g.lineTo(pts[1].x, pts[1].y);
    g.lineTo(pts[2].x, pts[2].y);
    g.lineTo(pts[3].x, pts[3].y);
    g.closePath();
    g.fillPath();
    g.lineStyle(2, stroke, 0.85);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    g.lineTo(pts[1].x, pts[1].y);
    g.lineTo(pts[2].x, pts[2].y);
    g.lineTo(pts[3].x, pts[3].y);
    g.closePath();
    g.strokePath();
  }

  private drawWindow(
    g: Phaser.GameObjects.Graphics,
    w: WindowSnapshot,
    elapsed: number,
    putLabel: (x: number, y: number, txt: string, color?: string, size?: string, bg?: string) => void
  ) {
    const meta = APP_META[w.appType];
    const accent = this.parseHex(meta.color);
    const hpRatio = w.hp / w.maxHp;
    const vibX = (w.vibrateTimer ?? 0) > 0 ? Math.sin(elapsed * 55) * 2.5 : 0;
    const vibY = (w.vibrateTimer ?? 0) > 0 ? Math.cos(elapsed * 48) * 1.8 : 0;
    const wx = w.x + vibX;
    const wy = w.y + vibY;

    let borderCol = w.grabbedBy ? 0xf97316 : w.maximized ? 0x2563eb : w.isMetal ? 0x94a3b8 : 0x334155;
    if ((w.heatedTimer ?? 0) > 0) borderCol = 0xef4444;
    else if ((w.frozenTimer ?? 0) > 0) borderCol = 0x38bdf8;
    else if ((w.disabledTimer ?? 0) > 0) borderCol = Math.floor(elapsed * 16) % 2 === 0 ? 0xfacc15 : 0x334155;
    else if ((w.stickyTimer ?? 0) > 0) borderCol = 0x84cc16;

    const fillCol = w.isPopup ? 0xfef2f2 : w.isMetal ? 0xcbd5e1 : (w.frozenTimer ?? 0) > 0 ? 0xe0f2fe : 0xf1f5f9;

    // Body surface
    this.drawRotatedRect(g, wx, wy, w.w, w.h, w.angle, fillCol, 0.96, borderCol);

    // Titlebar band along top edge
    const tbH = 22;
    const localY = -w.h / 2 + tbH / 2;
    const c = Math.cos(w.angle);
    const s = Math.sin(w.angle);
    const tbX = wx - localY * s;
    const tbY = wy + localY * c;
    this.drawRotatedRect(g, tbX, tbY, w.w - 2, tbH, w.angle, w.isPopup ? 0xef4444 : 0x0f172a, 1, accent);

    // Heated / Frozen / Sticky overlay tint
    if ((w.heatedTimer ?? 0) > 0) {
      g.lineStyle(3, 0xf97316, 0.72);
      g.strokeRect(wx - w.w / 2 - 2, wy - w.h / 2 - 2, w.w + 4, w.h + 4);
    }
    if ((w.stickyTimer ?? 0) > 0) {
      g.fillStyle(0x84cc16, 0.5);
      g.fillRoundedRect(wx - w.w * 0.4, wy + w.h * 0.36, w.w * 0.8, 7, 3);
    }

    // Window damage cracks when below 65% HP
    if (hpRatio < 0.65) {
      g.lineStyle(1.6, 0x334155, 0.85);
      g.beginPath();
      g.moveTo(wx - w.w * 0.2, wy - w.h * 0.1);
      g.lineTo(wx + w.w * 0.05, wy + w.h * 0.08);
      g.lineTo(wx + w.w * 0.28, wy - w.h * 0.15);
      g.strokePath();
    }
    if (hpRatio < 0.35) {
      g.lineStyle(2, 0xef4444, 0.9);
      g.beginPath();
      g.moveTo(wx + w.w * 0.05, wy + w.h * 0.08);
      g.lineTo(wx - w.w * 0.15, wy + w.h * 0.32);
      g.strokePath();
    }

    // HP strip along bottom edge
    g.fillStyle(0x94a3b8, 0.35);
    g.fillRect(wx - w.w * 0.38, wy + w.h * 0.32, w.w * 0.76, 4);
    g.fillStyle(hpRatio > 0.5 ? accent : 0xef4444, 0.95);
    g.fillRect(wx - w.w * 0.38, wy + w.h * 0.32, w.w * 0.76 * Math.max(0, hpRatio), 4);

    // Status tags
    const tags: string[] = [];
    if (w.isMetal) tags.push('金属');
    if ((w.heatedTimer ?? 0) > 0) tags.push('加熱');
    if ((w.frozenTimer ?? 0) > 0) tags.push('凍結');
    if ((w.stickyTimer ?? 0) > 0) tags.push('粘着');
    if (w.occupantIds && w.occupantIds.length > 0) tags.push(`入場:${w.occupantIds.length}`);

    // Crisp upright label
    putLabel(tbX, tbY, w.title, '#F8FAFC', '10px');
    putLabel(wx, wy + 8, `[${meta.short}] ${Math.round(w.hp)}${tags.length ? ' · ' + tags.join('/') : ''}`, '#334155', '9px');
  }

  private drawPlayer(
    g: Phaser.GameObjects.Graphics,
    p: PlayerSnapshot,
    putLabel: (x: number, y: number, txt: string, color?: string, size?: string, bg?: string) => void
  ) {
    const col = this.parseHex(p.color);
    const trimHex = p.trimColor || '#FFFFFF';
    const trimCol = this.parseHex(trimHex);
    const variant = p.colorVariant ?? 1;
    const pTag = variant >= 2 ? ` [${variant}P]` : '';
    const isLocal = p.id === this.localPlayerId;
    const isDark = this.getLuminance(col) < 105;
    const outlineCol = isDark ? 0xf8fafc : isLocal ? 0xfef08a : 0x0f172a;
    const bodyFillCol = isDark && isLocal ? 0x334155 : col;
    const hpBarCol = p.hp <= 35 ? 0xef4444 : isLocal ? 0x22c55e : isDark ? 0xe2e8f0 : col;
    const flicker = p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0;
    const stealthMult = p.stealthActive ? (isLocal ? 0.52 : 0.14) : 1;
    const alpha = (p.alive ? (flicker ? 0.6 : 1) : 0.42) * stealthMult;

    if (p.ragdollLimbs) {
      if (isLocal && p.alive) {
        g.fillStyle(0xfef08a, 0.14);
        g.fillCircle(p.x, p.y, 38);
        g.lineStyle(2, 0xfacc15, 0.65);
        g.strokeCircle(p.x, p.y, 38);
      }
      // Render real Matter.js 6-part Ragdoll limbs with bright contrast outline
      for (const limb of p.ragdollLimbs) {
        if (limb.kind === 'head') {
          g.fillStyle(isDark ? 0x1e293b : 0x0f172a, alpha);
          g.fillCircle(limb.x, limb.y, 10.5);
          g.lineStyle(3.2, outlineCol, alpha * (isDark ? 0.9 : 0.55));
          g.strokeCircle(limb.x, limb.y, 12.2);
          g.lineStyle(3.2, bodyFillCol, alpha);
          g.strokeCircle(limb.x, limb.y, 10);
          if (variant >= 2) {
            g.lineStyle(2.4, trimCol, alpha);
            g.beginPath();
            g.moveTo(limb.x - 9, limb.y - 3);
            g.lineTo(limb.x + 9, limb.y - 3);
            g.strokePath();
          }
        } else {
          this.drawRotatedRect(g, limb.x, limb.y, limb.w, limb.h, limb.angle, bodyFillCol, alpha, variant >= 2 ? trimCol : outlineCol);
        }
      }
      if (isLocal) {
        g.fillStyle(0xfacc15, 0.95);
        g.fillTriangle(p.x - 6, p.y - 54, p.x + 6, p.y - 54, p.x, p.y - 46);
      }
      putLabel(p.x, p.y - 36, p.alive ? `${isLocal ? '自分 · ' : ''}${p.name}${pTag}` : `${p.name} (${p.respawnTimer.toFixed(0)}秒)`, isLocal ? '#FEF08A' : isDark ? '#F8FAFC' : p.color, '11px', 'rgba(15,23,42,0.82)');
      return;
    }

    const cx = p.x;
    const cy = p.y;
    const t = p.animTime;
    const f = p.facing;
    const crouchDrop = p.crouching ? 10 : 0;

    // Articulated pose angles for all 14 animations
    let bob = 0;
    let legSwing = 0;
    let armL = 0.25;
    let armR = -0.3;
    let lean = 0;

    switch (p.anim) {
      case 'Idle':
        bob = Math.sin(t * 4.5) * 1.8;
        armL = 0.28 + Math.sin(t * 4.5) * 0.08;
        armR = -0.28 - Math.sin(t * 4.5) * 0.08;
        break;
      case 'Walk':
        bob = Math.abs(Math.sin(t * 10)) * 2.5;
        legSwing = Math.sin(t * 10) * 0.55;
        armL = -legSwing * 0.8;
        armR = legSwing * 0.8;
        lean = f * 0.08;
        break;
      case 'Run':
        bob = Math.abs(Math.sin(t * 16)) * 4;
        legSwing = Math.sin(t * 16) * 0.92;
        armL = -legSwing * 1.0;
        armR = legSwing * 1.0;
        lean = f * 0.22;
        break;
      case 'Jump':
        legSwing = 0.45;
        armL = -1.1;
        armR = -0.8;
        break;
      case 'Fall':
        legSwing = -0.35;
        armL = -1.6;
        armR = -1.4;
        break;
      case 'Land':
        bob = 6;
        legSwing = 0.35;
        break;
      case 'Punch':
        armR = Math.cos(p.aimAngle) >= 0 ? -Math.PI / 2 + p.aimAngle : p.aimAngle;
        lean = f * 0.24;
        break;
      case 'Grab':
      case 'Carry':
        bob = p.anim === 'Carry' ? Math.abs(Math.sin(t * 9)) * 2.5 : 0;
        legSwing = p.anim === 'Carry' ? Math.sin(t * 9) * 0.45 : 0.1;
        armL = -1.35 * f;
        armR = -1.2 * f;
        break;
      case 'Throw':
        lean = f * 0.35;
        armR = p.aimAngle;
        break;
      case 'Hurt':
        lean = -f * 0.3;
        armL = 1.2;
        armR = -1.2;
        break;
      case 'GetUp':
        bob = 8;
        lean = f * 0.2;
        break;
      case 'DoubleJump':
        bob = -4;
        legSwing = Math.sin(t * 24) * 0.85;
        armL = -1.4;
        armR = 1.4;
        lean = f * 0.4;
        break;
      case 'WallSlide':
      case 'WallClimb':
        armL = -1.5 * f;
        armR = -0.8 * f;
        legSwing = Math.sin(t * 14) * 0.35;
        lean = -f * 0.16;
        break;
      case 'Slide':
        bob = 12;
        legSwing = f * 0.95;
        lean = -f * 0.42;
        break;
      case 'Hang':
        bob = -2;
        armL = -2.4;
        armR = -2.2;
        legSwing = Math.sin(t * 6) * 0.2;
        break;
      case 'Kick':
        lean = -f * 0.28;
        legSwing = f * 1.15;
        armL = 0.8;
        armR = -0.9;
        break;
      case 'AirAttack':
        lean = f * 0.35;
        armR = p.aimAngle;
        legSwing = 0.6;
        break;
      case 'Dodge':
        lean = f * 0.45;
        bob = 6;
        legSwing = 0.7;
        break;
      default:
        break;
    }

    const headX = cx + Math.sin(lean) * 14;
    const headY = cy - 22 + bob + crouchDrop;
    const shoulderX = cx + Math.sin(lean) * 6;
    const shoulderY = cy - 10 + bob + crouchDrop;
    const hipX = cx;
    const hipY = cy + 10 + crouchDrop * 0.5;

    // Status rings: Buff / Slow / SpeedBoost / Charge / BubbleShield / CounterReflect
    if (p.buff) {
      g.lineStyle(2, 0xfacc15, 0.65);
      g.strokeCircle(cx, cy, 34 + Math.sin(t * 8) * 3);
    }
    if (p.slowed) {
      g.lineStyle(2, 0x38bdf8, 0.78);
      g.strokeCircle(cx, cy + 2, 26);
    }
    if (p.speedBoosted) {
      g.lineStyle(2, 0xc084fc, 0.75);
      g.strokeCircle(cx - p.vx * 0.03, cy, 24);
    }
    if (p.isCharging && p.chargeRatio > 0) {
      const cr = 18 + p.chargeRatio * 24;
      g.lineStyle(3, col, 0.85);
      g.strokeCircle(cx, cy, cr);
      g.fillStyle(col, 0.14 + p.chargeRatio * 0.16);
      g.fillCircle(cx, cy, cr * 0.65);
    }
    if (p.bubbleShieldHp > 0) {
      g.fillStyle(0x22d3ee, 0.16);
      g.fillCircle(cx, cy, 30);
      g.lineStyle(2.8, 0x67e8f9, 0.9);
      g.strokeCircle(cx, cy, 30);
    }
    if (p.counterReflectTimer > 0) {
      g.lineStyle(3.5, 0xffffff, 0.95);
      g.beginPath();
      g.arc(cx, cy, 28, p.aimAngle - 1.1, p.aimAngle + 1.1, false);
      g.strokePath();
    }
    if (p.playingMusic) {
      const ny = headY - 26 - Math.sin(t * 6) * 4;
      putLabel(cx + f * 18, ny, '♪', '#4ADE80', '16px');
    }

    // Orbiting fused shield (.png + .gif)
    if (p.equippedWeapon === 'ORBIT_SHIELD') {
      const ox = cx + Math.cos(p.orbitShieldAngle) * 38;
      const oy = cy + Math.sin(p.orbitShieldAngle) * 28;
      g.fillStyle(0x10b981, 0.85);
      g.fillRoundedRect(ox - 7, oy - 12, 14, 24, 3);
      g.lineStyle(2, 0xffffff, 0.9);
      g.strokeRoundedRect(ox - 7, oy - 12, 14, 24, 3);
    }

    // Local player bright spotlight halo so you NEVER lose your position
    if (isLocal && p.alive) {
      g.fillStyle(0xfef9c3, 0.16);
      g.fillCircle(cx, cy - 2, 34);
      g.lineStyle(1.8, 0xfacc15, 0.65);
      g.strokeCircle(cx, cy - 2, 34);
    }

    // High-contrast outline behind stickman (bright rim for dark characters & local player)
    const strokeLimb = (x1: number, y1: number, x2: number, y2: number, width: number, c: number) => {
      g.lineStyle(width + (isDark || isLocal ? 4 : 3), outlineCol, alpha * (isDark ? 0.92 : isLocal ? 0.72 : 0.8));
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.strokePath();
      g.lineStyle(width, c, alpha);
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.strokePath();
    };

    // Legs
    const legLen = p.crouching ? 16 : 22;
    strokeLimb(hipX, hipY, hipX - Math.sin(legSwing) * 18, hipY + Math.cos(legSwing) * legLen, 4.5, bodyFillCol);
    strokeLimb(hipX, hipY, hipX + Math.sin(legSwing) * 18, hipY + Math.cos(legSwing) * legLen, 4.5, bodyFillCol);

    // Torso
    strokeLimb(hipX, hipY, shoulderX, shoulderY, 5.5, bodyFillCol);

    // Left arm
    strokeLimb(shoulderX, shoulderY, shoulderX + Math.sin(armL) * 18, shoulderY + Math.cos(armL) * 18, 4, bodyFillCol);

    // Right arm (IK toward grabbed window anchor, cursor when punching/armed/charging, or swing)
    const aimLen = p.anim === 'Punch' ? 25 : 19;
    const rx = p.grabbedWindowId && p.grabAnchorX !== null
      ? shoulderX + Math.max(-28, Math.min(28, p.grabAnchorX - shoulderX))
      : shoulderX + Math.cos(p.aimAngle) * aimLen;
    const ry = p.grabbedWindowId && p.grabAnchorY !== null
      ? shoulderY + Math.max(-26, Math.min(26, p.grabAnchorY - shoulderY))
      : shoulderY + Math.sin(p.aimAngle) * aimLen;
    if (p.equippedWeapon || p.anim === 'Punch' || p.anim === 'AirAttack' || p.isCharging || p.grabbedWindowId) {
      strokeLimb(shoulderX, shoulderY, rx, ry, 4.2, bodyFillCol);
    } else {
      strokeLimb(shoulderX, shoulderY, shoulderX + Math.sin(armR) * 18, shoulderY + Math.cos(armR) * 18, 4, bodyFillCol);
    }

    // Head with crisp contrast rim
    if (isDark || isLocal) {
      g.lineStyle(2.8, outlineCol, alpha * 0.92);
      g.strokeCircle(headX, headY, 12.8);
    }
    g.fillStyle(isDark ? 0x1e293b : 0x0f172a, alpha);
    g.fillCircle(headX, headY, 10.5);
    g.lineStyle(3.8, bodyFillCol, alpha);
    g.strokeCircle(headX, headY, 10.5);

    // 2P / 3P / 4P Color Variant Headband & Scarf Tail
    if (variant >= 2) {
      g.lineStyle(3.0, trimCol, alpha);
      g.beginPath();
      g.moveTo(headX - 10, headY - 4.5);
      g.lineTo(headX + 10, headY - 4.5);
      g.strokePath();
      const tailWave = Math.sin(t * 10) * 3;
      g.lineStyle(2.6, trimCol, alpha);
      g.beginPath();
      g.moveTo(headX - f * 9, headY - 4.5);
      g.lineTo(headX - f * 18, headY - 2 + tailWave);
      g.strokePath();
      // Trim sash on torso
      g.lineStyle(2.4, trimCol, alpha * 0.9);
      g.beginPath();
      g.moveTo(shoulderX - 4, shoulderY + 6);
      g.lineTo(shoulderX + 4, shoulderY + 12);
      g.strokePath();
    }

    // Expressive eye dots
    g.fillStyle(0xf8fafc, alpha);
    g.fillCircle(headX + f * 4.5, headY - 1.5, 2);

    // Equipped weapon visual in hand
    if (p.equippedWeapon) {
      const def = WEAPON_DEFS[p.equippedWeapon];
      const wCol = this.parseHex(def.color);
      if (p.equippedWeapon === 'TXT' || p.equippedWeapon === 'OVERCLOCK_BLADE') {
        const bx = rx + Math.cos(p.aimAngle) * 24;
        const by = ry + Math.sin(p.aimAngle) * 24;
        g.lineStyle(4, wCol, 1);
        g.beginPath();
        g.moveTo(rx, ry);
        g.lineTo(bx, by);
        g.strokePath();
      } else if (p.equippedWeapon === 'PNG' || p.equippedWeapon === 'ORBIT_SHIELD') {
        const domeR = p.crouching ? 26 : 14;
        g.lineStyle(3.5, wCol, p.crouching ? 0.95 : 0.75);
        g.strokeRect(rx - 6, ry - domeR * 0.65, 12, domeR * 1.3);
      } else {
        g.fillStyle(wCol, 0.95);
        g.fillRoundedRect(rx - 7, ry - 7, 14, 14, 3);
      }
    }

    // Overhead name, HP bar & bright local pointer chevron
    const barW = 48;
    const barY = headY - 22;
    g.fillStyle(0x0f172a, 0.9);
    g.fillRect(cx - barW / 2 - 1, barY - 1, barW + 2, 7);
    g.fillStyle(hpBarCol, 1);
    g.fillRect(cx - barW / 2, barY, barW * Math.max(0, p.hp / p.maxHp), 5);
    if (isLocal) {
      const bobArrow = Math.sin(t * 7) * 2.5;
      g.fillStyle(0xfacc15, 0.98);
      g.fillTriangle(cx - 6, barY - 27 + bobArrow, cx + 6, barY - 27 + bobArrow, cx, barY - 19 + bobArrow);
    }
    putLabel(
      cx,
      barY - 11,
      isLocal ? `自分 · ${p.name}${pTag}` : `${p.name}${pTag}`,
      isLocal ? '#FEF08A' : isDark ? '#F8FAFC' : '#E2E8F0',
      isLocal ? '11px' : '10px',
      isLocal ? 'rgba(15,23,42,0.82)' : undefined
    );
  }
}
