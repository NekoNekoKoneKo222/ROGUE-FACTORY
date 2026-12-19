import { clamp, computeColorMixes, lerpHex } from '../shared/color.ts';
import { MAPS_BY_ID } from '../shared/maps.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../shared/types.ts';
import type {
  FighterSnapshot,
  MapId,
  PlatformSnapshot,
  ProjectileSnapshot,
  WeaponSnapshot,
  WorldSnapshot,
} from '../shared/types.ts';
import type { InkSystem } from './ink.ts';
import type { QualityPreset } from './storage.ts';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  angle: number;
  viewW: number;
  viewH: number;
}

export type AimActionKind = 'ATK' | 'SKILL' | 'GRAB';

export interface AimPreviewState {
  active: boolean;
  kind: AimActionKind;
  angle: number;
  power: number;
  cancelled: boolean;
  autoTargetId: string | null;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private preset: QualityPreset;
  private paperPattern: CanvasPattern | null = null;
  public camera: CameraState = { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 - 20, zoom: 0.82, angle: 0, viewW: 1280, viewH: 720 };
  public attractOffset = false;

  constructor(canvas: HTMLCanvasElement, preset: QualityPreset) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.preset = preset;
    this.buildPaperPattern();
    this.resize();
  }

  public setPreset(preset: QualityPreset): void {
    this.preset = preset;
    this.resize();
  }

  private buildPaperPattern(): void {
    const off = document.createElement('canvas');
    off.width = 96;
    off.height = 96;
    const octx = off.getContext('2d');
    if (!octx) return;
    octx.clearRect(0, 0, 96, 96);
    for (let i = 0; i < 240; i += 1) {
      const x = Math.random() * 96;
      const y = Math.random() * 96;
      const a = 0.018 + Math.random() * 0.028;
      octx.fillStyle = Math.random() < 0.65 ? `rgba(17,17,19,${a})` : `rgba(255,255,255,${a})`;
      octx.fillRect(x, y, Math.random() < 0.8 ? 1 : 2, 1);
    }
    this.paperPattern = this.ctx.createPattern(off, 'repeat');
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.preset.maxDpr);
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (this.canvas.width !== tw || this.canvas.height !== th) {
      this.canvas.width = tw;
      this.canvas.height = th;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.viewW = w;
    this.camera.viewH = h;
  }

  public screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const { x, y, zoom, angle, viewW, viewH } = this.camera;
    const shiftX = this.attractOffset && viewW > 860 ? viewW * 0.14 : 0;
    const dx = (sx - viewW * 0.5 - shiftX) / zoom;
    const dy = (sy - viewH * 0.5) / zoom;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    return {
      x: dx * cos - dy * sin + x,
      y: dx * sin + dy * cos + y,
    };
  }

  private updateCamera(snap: WorldSnapshot, dt: number, localPlayerId: string | null, isReplay: boolean): void {
    const alive = snap.fighters.filter((f) => f.alive && f.parts.length >= 2);
    const me =
      !this.attractOffset && !isReplay && localPlayerId
        ? alive.find((f) => f.id === localPlayerId) ?? null
        : null;

    let targetX = WORLD_WIDTH * 0.5;
    let targetY = WORLD_HEIGHT * 0.5;
    let targetZoom = 0.86;

    if (me) {
      // Player-anchored camera: YOU stay large, crisp, and near the center!
      const mt = me.parts[1];
      let focusX = mt.x;
      let focusY = mt.y - 24;
      let nearestDist = Infinity;
      let nearestPos: { x: number; y: number } | null = null;

      for (const f of alive) {
        if (f.id === me.id) continue;
        if (snap.mode === 'TEAM' && f.team === me.team) continue;
        const t = f.parts[1];
        const d = Math.hypot(t.x - mt.x, t.y - mt.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPos = { x: t.x, y: t.y };
        }
      }

      if (nearestPos) {
        // Gentle pull toward nearest threat, strictly capped so YOU never leave center area
        const pull = nearestDist < 540 ? 0.28 : 0.16;
        const maxOffsetX = Math.min(200, (this.camera.viewW * 0.17) / Math.max(0.75, this.camera.zoom));
        const maxOffsetY = Math.min(110, (this.camera.viewH * 0.13) / Math.max(0.75, this.camera.zoom));
        focusX += clamp((nearestPos.x - mt.x) * pull, -maxOffsetX, maxOffsetX);
        focusY += clamp((nearestPos.y - mt.y) * pull, -maxOffsetY, maxOffsetY);

        // Comfortably zoom out slightly only when the opponent is mid-range, never ant-sized!
        const desiredSpanX = clamp(Math.max(660, Math.abs(nearestPos.x - mt.x) * 1.45 + 320), 660, 1180);
        const desiredSpanY = clamp(Math.max(460, Math.abs(nearestPos.y - mt.y) * 1.45 + 250), 460, 760);
        const z = Math.min(this.camera.viewW / desiredSpanX, this.camera.viewH / desiredSpanY);
        targetZoom = clamp(z, 0.72, 1.06);
      } else {
        // Solo / training idle: crisp close-up on YOU
        const z = Math.min(this.camera.viewW / 760, this.camera.viewH / 500);
        targetZoom = clamp(z, 0.78, 1.08);
      }

      // Slight horizontal clamp to keep world inside view without hiding you at map edges
      const halfViewW = (this.camera.viewW * 0.5) / targetZoom;
      const halfViewH = (this.camera.viewH * 0.5) / targetZoom;
      const minCamX = Math.min(WORLD_WIDTH * 0.5, Math.max(-180, halfViewW - 220));
      const maxCamX = Math.max(WORLD_WIDTH * 0.5, Math.min(WORLD_WIDTH + 180, WORLD_WIDTH - halfViewW + 220));
      const minCamY = Math.min(WORLD_HEIGHT * 0.5, Math.max(-140, halfViewH - 220));
      const maxCamY = Math.max(WORLD_HEIGHT * 0.5, Math.min(WORLD_HEIGHT + 160, WORLD_HEIGHT - halfViewH + 200));

      targetX = clamp(focusX, minCamX, maxCamX);
      targetY = clamp(focusY, minCamY, maxCamY);
    } else {
      // Spectator / replay / attract mode: frame all alive fighters
      let minX = WORLD_WIDTH * 0.34;
      let maxX = WORLD_WIDTH * 0.66;
      let minY = 260;
      let maxY = 660;
      if (alive.length > 0) {
        minX = Infinity;
        maxX = -Infinity;
        minY = Infinity;
        maxY = -Infinity;
        for (const f of alive) {
          const t = f.parts[1];
          minX = Math.min(minX, t.x);
          maxX = Math.max(maxX, t.x);
          minY = Math.min(minY, t.y);
          maxY = Math.max(maxY, t.y);
        }
        minX = clamp(minX - 240, -120, WORLD_WIDTH - 400);
        maxX = clamp(maxX + 240, 400, WORLD_WIDTH + 120);
        minY = clamp(minY - 200, -120, WORLD_HEIGHT - 250);
        maxY = clamp(maxY + 210, 320, WORLD_HEIGHT + 120);
      }
      const spanX = Math.max(760, maxX - minX);
      const spanY = Math.max(480, maxY - minY);
      targetZoom = clamp(Math.min(this.camera.viewW / spanX, this.camera.viewH / spanY), 0.52, 1.08);
      targetX = clamp((minX + maxX) * 0.5, 420, WORLD_WIDTH - 420);
      targetY = clamp((minY + maxY) * 0.5 + 15, 220, WORLD_HEIGHT - 210);
    }

    // Rotate camera smoothly so SUCTION player's "up" points upright on screen
    let targetAngle = 0;
    if (me && me.heldWeaponType === 'SUCTION' && me.suctionActive) {
      const upX = me.suctionNormalX;
      const upY = me.suctionNormalY;
      const upAngle = Math.atan2(upY, upX) + Math.PI / 2;
      targetAngle = -upAngle;
    }

    // Wrap angle difference to [-PI, PI] for shortest smooth rotation
    let angleDiff = targetAngle - this.camera.angle;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    // Snap cleanly on big transitions (e.g. round start / teleport) so you're never lost
    const jumpDist = Math.hypot(targetX - this.camera.x, targetY - this.camera.y);
    if (jumpDist > 420) {
      this.camera.x = targetX;
      this.camera.y = targetY;
      this.camera.zoom = targetZoom;
      this.camera.angle = targetAngle;
      return;
    }

    const smooth = 1 - Math.pow(me ? 0.00045 : 0.0018, dt);
    const angleSmooth = 1 - Math.pow(me?.suctionMode === 'AVERAGE' ? 0.0018 : 0.00018, dt);
    this.camera.x += (targetX - this.camera.x) * smooth;
    this.camera.y += (targetY - this.camera.y) * smooth;
    this.camera.zoom += (targetZoom - this.camera.zoom) * smooth;
    this.camera.angle += angleDiff * angleSmooth;
    while (this.camera.angle > Math.PI) this.camera.angle -= Math.PI * 2;
    while (this.camera.angle < -Math.PI) this.camera.angle += Math.PI * 2;
  }

  public render(
    snap: WorldSnapshot,
    ink: InkSystem,
    dt: number,
    localPlayerId: string | null,
    options?: {
      shakeEnabled?: boolean;
      isReplay?: boolean;
      replayProgress?: number;
      aimPreview?: AimPreviewState | null;
      passiveTargetId?: string | null;
      inAttackRange?: boolean;
      nearbyPickupWeaponId?: string | null;
    },
  ): void {
    this.updateCamera(snap, dt, localPlayerId, Boolean(options?.isReplay));
    const ctx = this.ctx;
    const { viewW, viewH, x: camX, y: camY, zoom, angle: camAngle } = this.camera;
    const mixes = computeColorMixes(snap.colorLevel);
    const mapDef = MAPS_BY_ID[snap.mapId];
    const nowSec = snap.time / 1000;

    // 1. Sky / Background gradient (selective coloring at 75%!)
    const skyTop = lerpHex('#F4F3EC', mapDef.colors.skyTop, mixes.background);
    const skyBot = lerpHex('#E6E4DA', mapDef.colors.skyBottom, mixes.background);
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, skyTop);
    grad.addColorStop(1, skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle INVERSION backdrop tint
    if (snap.mapId === 'INVERSION' && snap.invertedState) {
      ctx.fillStyle = 'rgba(17, 17, 19, 0.14)';
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // Parallax architectural sketch backdrop
    if (this.preset.bgDetail >= 1) {
      this.drawMapBackdrop(ctx, snap.mapId, viewW, viewH, camX, nowSec, mixes.background, snap.colorLevel, snap.overcolor);
    }

    // 2. World space transform
    ctx.save();
    const shiftX = this.attractOffset && viewW > 860 ? viewW * 0.14 : 0;
    let shakeX = 0;
    let shakeY = 0;
    if (options?.shakeEnabled !== false && ink.shake > 0.2) {
      shakeX = (Math.random() - 0.5) * ink.shake * 2;
      shakeY = (Math.random() - 0.5) * ink.shake * 2;
    }
    ctx.translate(viewW * 0.5 + shiftX + shakeX, viewH * 0.5 + shakeY);
    ctx.scale(zoom, zoom);
    if (Math.abs(camAngle) > 0.0005) {
      ctx.rotate(camAngle);
    }
    ctx.translate(-camX, -camY);

    const viewSpan = Math.hypot(viewW, viewH) * 0.55;
    const viewMinX = camX - viewSpan / zoom;
    const viewMaxX = camX + viewSpan / zoom;
    const viewMinY = camY - viewSpan / zoom;
    const viewMaxY = camY + viewSpan / zoom;

    // Wind streaks for TRAIN map
    if (snap.mapId === 'TRAIN') {
      this.drawWindStreaks(ctx, nowSec, snap.windX, mixes.background, viewMinX, viewMaxX, viewMinY, viewMaxY);
    }

    // Crusher telegraph beam on FACTORY
    for (const p of snap.platforms) {
      if (p.kind === 'CRUSHER' && (p.telegraph ?? 0) > 0.05) {
        ctx.save();
        ctx.fillStyle = lerpHex('#111113', '#D93829', mixes.terrain);
        ctx.globalAlpha = 0.08 + (p.telegraph ?? 0) * 0.22;
        ctx.fillRect(p.x - p.w * 0.5, p.y + p.h * 0.5, p.w, 300);
        ctx.restore();
      }
    }

    // Weapon aura bloom at early color stages (10-35%): color visibly leaks from weapons first!
    if (mixes.weaponAura > 0.02) {
      for (const w of snap.weapons) {
        const rad = 54 + Math.sin(nowSec * 4 + w.x * 0.02) * 8;
        const ag = ctx.createRadialGradient(w.x, w.y, 4, w.x, w.y, rad);
        ag.addColorStop(0, `${w.color}55`);
        ag.addColorStop(1, `${w.color}00`);
        ctx.save();
        ctx.globalAlpha = mixes.weaponAura * 0.9;
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(w.x, w.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Platforms + clipped surface ink splats
    for (const plat of snap.platforms) {
      this.drawPlatform(ctx, plat, ink, nowSec, mixes.terrain, mixes.ink, snap.inversionTelegraph);
    }

    // v1.1 Ice zones
    if (snap.iceZones) {
      for (const z of snap.iceZones) {
        ctx.save();
        ctx.translate(z.x, z.y);
        ctx.rotate(z.a);
        ctx.fillStyle = lerpHex('rgba(220,220,228,0.68)', 'rgba(56,189,248,0.52)', Math.max(0.25, mixes.weapon));
        ctx.strokeStyle = lerpHex('#52525B', '#0284C7', mixes.weapon);
        ctx.lineWidth = 2;
        ctx.fillRect(-z.w * 0.5, -z.h * 0.5, z.w, z.h);
        ctx.strokeRect(-z.w * 0.5, -z.h * 0.5, z.w, z.h);
        ctx.restore();
      }
    }

    // v1.1 Paint patches
    if (snap.paintPatches) {
      for (const pp of snap.paintPatches) {
        ctx.save();
        ctx.translate(pp.x, pp.y);
        ctx.fillStyle = pp.ink === 'GRAY' ? '#71717A' : lerpHex('#52525B', pp.color, Math.max(0.35, mixes.ink));
        ctx.globalAlpha = Math.min(0.88, 0.35 + (pp.life / pp.maxLife) * 0.55);
        ctx.beginPath();
        ctx.roundRect(-pp.w * 0.5, -pp.h * 0.5, pp.w, pp.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // v1.1 Portals
    if (snap.portals) {
      for (const pt of snap.portals) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.a + Math.PI / 2);
        const pCol = mixes.weapon > 0.2 ? pt.color : pt.pairIndex === 0 ? '#18181B' : '#71717A';
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.strokeStyle = pCol;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 26, 0, nowSec * 3, nowSec * 3 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // v1.1 Time Freeze Zones (CLOCK)
    if (snap.timeZones) {
      for (const tz of snap.timeZones) {
        ctx.save();
        ctx.translate(tz.x, tz.y);
        ctx.strokeStyle = lerpHex('#111113', tz.color, Math.max(0.3, mixes.weapon));
        ctx.fillStyle = mixes.weapon > 0.2 ? 'rgba(202,138,4,0.12)' : 'rgba(17,17,19,0.08)';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, tz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        // Clock hands spinning slowly inside zone
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(nowSec * 0.5) * tz.r * 0.45, Math.sin(nowSec * 0.5) * tz.r * 0.45);
        ctx.stroke();
        ctx.restore();
      }
    }

    // v1.1 Physical ragdoll clones (COPY)
    if (snap.clones) {
      for (const c of snap.clones) {
        ctx.save();
        ctx.globalAlpha = 0.62 * Math.min(1, c.life / 1.5);
        const cCol = mixes.fighter > 0.2 ? '#2563EB' : '#52525B';
        ctx.fillStyle = cCol;
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 2;
        for (const pm of c.parts) {
          ctx.save();
          ctx.translate(pm.x, pm.y);
          ctx.rotate(pm.a);
          if (pm.r) {
            ctx.beginPath();
            ctx.arc(0, 0, pm.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillRect(-pm.w * 0.5, -pm.h * 0.5, pm.w, pm.h);
            ctx.strokeRect(-pm.w * 0.5, -pm.h * 0.5, pm.w, pm.h);
          }
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // Tethers (plunger / fishing / rubber rope / puppet / glue)
    for (const t of snap.tethers) {
      ctx.save();
      ctx.strokeStyle = lerpHex('#111113', t.color, mixes.weapon);
      ctx.lineWidth = t.kind === 'RUBBER' ? 4.5 : t.kind === 'GLUE' ? 5.5 : t.kind === 'PUPPET' ? 2 : 2.5;
      if (t.kind === 'PUPPET') ctx.setLineDash([4, 4]);
      ctx.beginPath();
      if (t.kind === 'RUBBER') {
        const dx = t.x2 - t.x1;
        const dy = t.y2 - t.y1;
        const steps = 10;
        const nx = -dy / (Math.hypot(dx, dy) || 1);
        const ny = dx / (Math.hypot(dx, dy) || 1);
        ctx.moveTo(t.x1, t.y1);
        for (let i = 1; i < steps; i += 1) {
          const u = i / steps;
          const amp = (1 - t.tension * 0.6) * 8 * (i % 2 === 0 ? 1 : -1);
          ctx.lineTo(t.x1 + dx * u + nx * amp, t.y1 + dy * u + ny * amp);
        }
        ctx.lineTo(t.x2, t.y2);
      } else {
        ctx.moveTo(t.x1, t.y1);
        ctx.lineTo(t.x2, t.y2);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Swing trails
    ink.renderTrails(ctx, mixes.ink);

    // Projectiles (under fighters for updraft/tornado)
    for (const pr of snap.projectiles) {
      if (pr.kind === 'UPDRAFT' || pr.kind === 'TORNADO' || pr.kind === 'BLACK_HOLE') {
        this.drawProjectile(ctx, pr, nowSec, mixes.weapon, mixes.ink);
      }
    }

    // Subtle/active target lock reticle for instant split-second combat judgment
    const activePreview = !this.attractOffset && !options?.isReplay ? options?.aimPreview ?? null : null;
    const lockTargetId = activePreview?.active && !activePreview.cancelled
      ? activePreview.autoTargetId
      : (!this.attractOffset && !options?.isReplay ? options?.passiveTargetId ?? null : null);
    if (lockTargetId && localPlayerId) {
      const target = snap.fighters.find((ft) => ft.id === lockTargetId && ft.alive && ft.parts.length >= 11);
      if (target) {
        this.drawTargetReticle(
          ctx,
          target,
          nowSec,
          mixes.fighter,
          Boolean(activePreview?.active && !activePreview.cancelled && activePreview.autoTargetId === lockTargetId),
          Boolean(options?.inAttackRange),
        );
      }
    }

    // Local player spotlight ring + directional aim guide underneath fighters
    if (!this.attractOffset && !options?.isReplay && localPlayerId) {
      const localFighter = snap.fighters.find((ft) => ft.id === localPlayerId && ft.alive && ft.parts.length >= 11);
      if (localFighter) {
        this.drawLocalSpotlight(ctx, localFighter, nowSec, mixes.fighter);
        this.drawAimGuide(ctx, localFighter, nowSec, mixes.fighter, activePreview);
      }
    }

    // Fighters
    for (const f of snap.fighters) {
      if (!f.alive || f.parts.length < 11) continue;
      if (f.heldWeaponType === 'SUCTION' && f.suctionActive) {
        this.drawSuctionAura(ctx, f, nowSec, snap.colorLevel);
      }
      this.drawFighter(ctx, f, nowSec, mixes.fighter, mixes.full, f.id === localPlayerId, snap.mode === 'TEAM');
    }

    // Weapons (drawn over fighters for strong silhouette clarity)
    for (const w of snap.weapons) {
      this.drawWeapon(ctx, w, nowSec, mixes.weapon, mixes.full);
    }

    // Nearby dropped weapon pickup beacon so empty-handed players notice it in 0.1s
    if (!this.attractOffset && !options?.isReplay && options?.nearbyPickupWeaponId) {
      const pw = snap.weapons.find((w) => w.id === options.nearbyPickupWeaponId && !w.holderId);
      if (pw) {
        this.drawPickupBeacon(ctx, pw, nowSec, mixes.weapon);
      }
    }

    // Solid projectiles (cannonballs, hooks, shockwaves)
    for (const pr of snap.projectiles) {
      if (pr.kind !== 'UPDRAFT' && pr.kind !== 'TORNADO' && pr.kind !== 'BLACK_HOLE') {
        this.drawProjectile(ctx, pr, nowSec, mixes.weapon, mixes.ink);
      }
    }

    // Foreground pooled ink particles, shock rings, comic words
    ink.renderForeground(ctx, mixes.ink, viewMinX, viewMaxX, viewMinY, viewMaxY);

    ctx.restore();

    // 3. Subtle archival paper grain overlay
    if (this.preset.paperGrain && this.paperPattern) {
      ctx.save();
      ctx.fillStyle = this.paperPattern;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }

    // 4. OVERCOLOR crisp vignette edge frame (no harsh flashing)
    if (snap.overcolor) {
      const vg = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.36, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72);
      vg.addColorStop(0, 'rgba(217,38,56,0)');
      vg.addColorStop(1, 'rgba(217,38,56,0.22)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 5. Color Awakening phase banner (smooth fade, canvas-rendered)
    if (ink.awakenBanner && !this.attractOffset) {
      const { stage, timer, maxTimer } = ink.awakenBanner;
      const p = 1 - timer / maxTimer;
      const alpha = p < 0.15 ? p / 0.15 : p > 0.78 ? (1 - p) / 0.22 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(viewW * 0.5, viewH * 0.24);
      const scale = p < 0.18 ? 0.85 + (p / 0.18) * 0.15 : 1;
      ctx.scale(scale, scale);
      const label = stage === 'OVERCOLOR' ? 'OVERCOLOR' : stage;
      ctx.font = '900 34px "Archivo Black", sans-serif';
      const tw = ctx.measureText(label).width;
      const bw = tw + 44;
      ctx.fillStyle = stage === 'OVERCOLOR' ? '#D92638' : '#111113';
      ctx.fillRect(-bw / 2 + 4, -24 + 4, bw, 48);
      ctx.fillStyle = '#F5F4EE';
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 3;
      ctx.fillRect(-bw / 2, -24, bw, 48);
      ctx.strokeRect(-bw / 2, -24, bw, 48);
      ctx.fillStyle = stage === 'OVERCOLOR' ? '#D92638' : stage === 'FULL COLOR' ? '#1D56B8' : '#111113';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 1);
      ctx.restore();
    }

    // 6. Replay film frame indicator
    if (options?.isReplay) {
      ctx.save();
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, viewW - 10, viewH - 10);
      ctx.fillStyle = '#111113';
      ctx.fillRect(24, 24, 152, 34);
      ctx.fillStyle = '#F5F4EE';
      ctx.font = '900 15px "Archivo Black", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('HIGHLIGHT REPLAY', 36, 42);
      if (typeof options.replayProgress === 'number') {
        ctx.fillStyle = 'rgba(17,17,19,0.22)';
        ctx.fillRect(24, viewH - 22, viewW - 48, 6);
        ctx.fillStyle = '#D93829';
        ctx.fillRect(24, viewH - 22, (viewW - 48) * clamp(options.replayProgress, 0, 1), 6);
      }
      ctx.restore();
    }

    // 7. Off-screen edge direction markers (enemy direction & safety self-pointer)
    if (!this.attractOffset && !options?.isReplay && localPlayerId) {
      this.drawOffscreenIndicators(ctx, snap, localPlayerId, viewW, viewH, camX, camY, zoom, camAngle, mixes.fighter);
    }
  }

  private drawMapBackdrop(
    ctx: CanvasRenderingContext2D,
    mapId: MapId,
    w: number,
    h: number,
    camX: number,
    t: number,
    bgMix: number,
    _colorLevel: number,
    overcolor: boolean,
  ): void {
    const def = MAPS_BY_ID[mapId];
    const par = -(camX - WORLD_WIDTH / 2) * 0.14;
    const stroke = lerpHex('#BDBAB0', def.colors.horizon, bgMix);
    const fill = lerpHex('#DCDAD0', def.colors.horizon, bgMix * 0.55);

    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.fillStyle = fill;
    ctx.lineWidth = 1.6;

    // Sketchbook horizon sun / graphic disc
    const sunColor = overcolor ? '#D92638' : lerpHex('#D5D2C7', def.colors.accent, bgMix);
    ctx.fillStyle = sunColor;
    ctx.globalAlpha = 0.25 + bgMix * 0.4;
    ctx.beginPath();
    ctx.arc(w * 0.72 + par * 0.25, h * 0.3, Math.min(w, h) * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = fill;

    if (mapId === 'ROOFTOP') {
      const buildings = [
        [0.05, 0.22, 0.08],
        [0.14, 0.36, 0.11],
        [0.27, 0.28, 0.09],
        [0.39, 0.42, 0.1],
        [0.52, 0.31, 0.08],
        [0.64, 0.39, 0.12],
        [0.79, 0.29, 0.1],
        [0.9, 0.2, 0.09],
      ];
      for (const [bx, bh, bw] of buildings) {
        const rx = bx * w + par * 0.5;
        const ry = h * (1 - bh);
        ctx.fillRect(rx, ry, bw * w, bh * h);
        ctx.strokeRect(rx, ry, bw * w, bh * h);
      }
    } else if (mapId === 'FACTORY') {
      // Rotating background sketch gears
      const drawGear = (gx: number, gy: number, r: number, dir: number) => {
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(t * 0.25 * dir);
        ctx.beginPath();
        for (let i = 0; i < 16; i += 1) {
          const a = (i * Math.PI) / 8;
          const rad = i % 2 === 0 ? r : r * 0.84;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      drawGear(w * 0.2 + par * 0.4, h * 0.42, 110, 1);
      drawGear(w * 0.35 + par * 0.4, h * 0.58, 72, -1.4);
      drawGear(w * 0.8 + par * 0.4, h * 0.36, 130, -0.8);
    } else if (mapId === 'BALANCE') {
      // Rolling contour hills
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 60) {
        const y = h * 0.72 + Math.sin((x - par) * 0.005) * 44;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (mapId === 'GLASS_WORLD') {
      // Floating geometric prism shards
      for (let i = 0; i < 7; i += 1) {
        const px = ((i * 230 + par * 0.6) % (w + 160)) - 80;
        const py = h * (0.25 + (i % 3) * 0.22) + Math.sin(t + i) * 14;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(i * 0.6 + t * 0.08);
        ctx.strokeRect(-26, -42, 52, 84);
        ctx.restore();
      }
    } else if (mapId === 'TRAIN') {
      // Fast-scrolling utility poles
      const spacing = 220;
      const off = (t * 620) % spacing;
      for (let x = -off; x < w + spacing; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, h * 0.35);
        ctx.lineTo(x, h);
        ctx.moveTo(x - 18, h * 0.4);
        ctx.lineTo(x + 18, h * 0.4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, h * 0.4);
      ctx.lineTo(w, h * 0.4);
      ctx.stroke();
    } else if (mapId === 'INVERSION') {
      // Split opposing geometric arcs
      ctx.beginPath();
      ctx.arc(w * 0.5 + par * 0.2, h * 0.5, Math.min(w, h) * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + par * 0.2, 0);
      ctx.lineTo(w * 0.5 + par * 0.2, h);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawWindStreaks(
    ctx: CanvasRenderingContext2D,
    t: number,
    windX: number,
    bgMix: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const speed = 900 + Math.abs(windX) * 600;
    ctx.save();
    ctx.strokeStyle = lerpHex('#111113', '#FFFFFF', bgMix);
    ctx.globalAlpha = 0.2 + bgMix * 0.25;
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      const span = maxX - minX + 400;
      const x = maxX - ((t * speed + i * 277) % span);
      const y = minY + ((i * 113) % Math.max(200, maxY - minY));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 90 + (i % 3) * 40, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPlatform(
    ctx: CanvasRenderingContext2D,
    p: PlatformSnapshot,
    ink: InkSystem,
    t: number,
    terrainMix: number,
    inkMix: number,
    invTelegraph: number,
  ): void {
    ctx.save();
    const crumbleShake = (p.crumbling ?? 0) > 0 ? (Math.random() - 0.5) * 6 * (p.crumbling ?? 0) : 0;
    ctx.translate(p.x + crumbleShake, p.y + crumbleShake);
    ctx.rotate(p.a);

    const hw = p.w * 0.5;
    const hh = p.h * 0.5;
    const accent = p.colorHex ?? '#3F3F46';

    if (p.zipped) {
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(-hw, -hh, p.w, p.h);
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    if (p.isPencil) {
      ctx.fillStyle = lerpHex('#27272A', '#CA8A04', terrainMix);
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.fillRect(-hw, -hh, p.w, p.h);
      ctx.strokeRect(-hw, -hh, p.w, p.h);
      ctx.restore();
      return;
    }

    if (p.kind === 'WHITE_PASS') {
      ctx.fillStyle = invTelegraph > 0.1 && Math.sin(t * 20) > 0 ? '#D4D4D8' : 'rgba(255,255,255,0.92)';
      ctx.fillRect(-hw, -hh, p.w, p.h);
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = lerpHex('#111113', accent, terrainMix);
      ctx.lineWidth = 3;
      ctx.strokeRect(-hw, -hh, p.w, p.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#111113';
      ctx.font = '900 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('W', 0, 1);
      ctx.restore();
      return;
    }

    if (p.kind === 'BLACK_PASS') {
      ctx.fillStyle = invTelegraph > 0.1 && Math.sin(t * 20) > 0 ? '#3F3F46' : lerpHex('#141417', accent, terrainMix * 0.45);
      ctx.fillRect(-hw, -hh, p.w, p.h);
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-hw + 3, -hh + 3, p.w - 6, p.h - 6);
      ctx.setLineDash([]);
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-hw, -hh, p.w, p.h);
      ctx.fillStyle = '#F5F4EE';
      ctx.font = '900 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('B', 0, 1);
      ctx.restore();
      return;
    }

    if (p.kind === 'TRAMPOLINE') {
      // Coils + arched pad
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-hw + 12, hh);
      ctx.lineTo(-hw + 18, 0);
      ctx.moveTo(hw - 12, hh);
      ctx.lineTo(hw - 18, 0);
      ctx.stroke();
      ctx.fillStyle = lerpHex('#27272A', p.superBounce ? '#D92638' : '#E09112', Math.max(0.3, terrainMix));
      ctx.fillRect(-hw, -hh, p.w, p.h * 0.72);
      ctx.strokeRect(-hw, -hh, p.w, p.h * 0.72);
      ctx.restore();
      return;
    }

    if (p.kind === 'GLASS') {
      const hpRatio = clamp((p.hp ?? 30) / (p.maxHp ?? 30), 0, 1);
      const glassColor = lerpHex('#E4E4E7', accent, Math.max(0.18, terrainMix * 0.9));
      ctx.fillStyle = glassColor;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(-hw, -hh, p.w, p.h);
      ctx.globalAlpha = 1;
      // Diagonal glint
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw + 16, hh - 4);
      ctx.lineTo(-hw + 34, -hh + 4);
      ctx.stroke();
      // Cracks as damaged
      if (hpRatio < 0.85) {
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 1.6;
        const cracks = hpRatio < 0.45 ? 5 : 2;
        for (let i = 0; i < cracks; i += 1) {
          const cx = ((i - cracks / 2) / cracks) * p.w * 0.65;
          ctx.beginPath();
          ctx.moveTo(cx, -hh);
          ctx.lineTo(cx + 8, 0);
          ctx.lineTo(cx - 6, hh);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-hw, -hh, p.w, p.h);
      ctx.restore();
      return;
    }

    // Offset comic drop shadow
    ctx.fillStyle = 'rgba(17,17,19,0.22)';
    ctx.fillRect(-hw + 5, -hh + 5, p.w, p.h);

    // Base fill
    const fillHex = lerpHex(p.kind === 'SEESAW' ? '#27272A' : '#1E1E22', accent, terrainMix);
    ctx.fillStyle = fillHex;
    ctx.fillRect(-hw, -hh, p.w, p.h);

    // Top surface cap stripe
    ctx.fillStyle = lerpHex('#F5F4EE', '#FFFDF7', terrainMix);
    ctx.fillRect(-hw + 2, -hh + 2, p.w - 4, Math.min(7, p.h * 0.25));

    // Special details
    if (p.kind === 'CONVEYOR' && p.conveyorSpeed) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-hw + 4, -hh + 10, p.w - 8, p.h - 14);
      ctx.clip();
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2.5;
      const dir = Math.sign(p.conveyorSpeed);
      const step = 30;
      const shift = ((t * p.conveyorSpeed * 28) % step + step) % step;
      for (let x = -hw - step + shift; x < hw + step; x += step) {
        ctx.beginPath();
        ctx.moveTo(x - dir * 7, -6);
        ctx.lineTo(x + dir * 7, 2);
        ctx.lineTo(x - dir * 7, 10);
        ctx.stroke();
      }
      ctx.restore();
    } else if (p.kind === 'CRUSHER') {
      // Piston shaft above
      ctx.fillStyle = '#27272A';
      ctx.fillRect(-18, -hh - 280, 36, 280);
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-18, -hh - 280, 36, 280);
      // Hazard diagonal stripes
      ctx.fillStyle = (p.telegraph ?? 0) > 0.2 ? lerpHex('#F5F4EE', '#FACC15', Math.max(0.4, terrainMix)) : '#D4D4D8';
      for (let x = -hw + 10; x < hw - 10; x += 28) {
        ctx.fillRect(x, hh - 16, 14, 12);
      }
    } else if (p.kind === 'SEESAW') {
      ctx.fillStyle = '#F5F4EE';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (p.kind === 'TRAIN_CAR') {
      // Racing stripe + windows
      ctx.fillStyle = lerpHex('#E4E4E7', '#E9C46A', terrainMix);
      ctx.fillRect(-hw + 4, 6, p.w - 8, 12);
      ctx.fillStyle = lerpHex('#F5F4EE', '#FEF9C3', terrainMix);
      for (let x = -hw + 32; x < hw - 52; x += 68) {
        ctx.fillRect(x, -hh + 22, 42, 28);
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, -hh + 22, 42, 28);
      }
    } else if (this.preset.wobbleLines && p.h >= 40) {
      // Subtle diagonal ink hatching
      ctx.save();
      ctx.beginPath();
      ctx.rect(-hw + 2, -hh + 10, p.w - 4, p.h - 12);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.4;
      for (let x = -hw - p.h; x < hw + p.h; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, hh);
        ctx.lineTo(x + p.h, -hh);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Clipped persistent ink splats on platform
    ctx.save();
    ctx.beginPath();
    ctx.rect(-hw, -hh, p.w, p.h);
    ctx.clip();
    ink.renderSplatsOnPlatform(ctx, p, inkMix);
    ctx.restore();

    // Crumble crack overlay in OVERCOLOR
    if ((p.crumbling ?? 0) > 0) {
      ctx.strokeStyle = '#D92638';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.4, -hh);
      ctx.lineTo(-hw * 0.2, 0);
      ctx.lineTo(-hw * 0.35, hh);
      ctx.moveTo(hw * 0.3, -hh);
      ctx.lineTo(hw * 0.1, 4);
      ctx.lineTo(hw * 0.28, hh);
      ctx.stroke();
    }

    // Outer bold ink border
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 3;
    ctx.strokeRect(-hw, -hh, p.w, p.h);
    ctx.restore();
  }

  private drawFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterSnapshot,
    t: number,
    fighterMix: number,
    fullMix: number,
    isLocal: boolean,
    isTeam: boolean,
  ): void {
    const [head, torso, pelvis, uaL, laL, uaR, laR, ulL, llL, ulR, llR] = f.parts;
    const isWhite = f.polarity === 'WHITE';
    const baseBodyFill = isWhite ? '#F7F6F0' : '#141417';
    const coloredFill = isWhite ? lerpHex('#F7F6F0', f.color, fighterMix * 0.42) : lerpHex('#141417', f.color, fighterMix * 0.88);
    const accentBand = lerpHex(isWhite ? '#141417' : '#F7F6F0', f.color, Math.max(0.2, fighterMix));
    const outline = '#111113';

    ctx.save();
    if (f.invuln && Math.sin(t * 36) > 0) ctx.globalAlpha = 0.72;

    // Visual-only squash & stretch pivoted at torso
    if (Math.abs(f.squash) > 0.01) {
      const sy = 1 + f.squash;
      const sx = 1 / sy;
      ctx.translate(torso.x, torso.y);
      ctx.scale(sx, sy);
      ctx.translate(-torso.x, -torso.y);
    }

    // Draw limb capsule helper
    const drawCapsule = (pt: typeof torso, fill: string, extraW = 0) => {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.a);
      const w = pt.w + extraW;
      const h = pt.h;
      const rad = Math.min(w, h) * 0.46;
      ctx.fillStyle = fill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, rad);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    // Back limbs first
    drawCapsule(ulL, baseBodyFill);
    drawCapsule(llL, baseBodyFill);
    drawCapsule(uaL, baseBodyFill);
    drawCapsule(laL, baseBodyFill);

    // Core (pelvis + torso)
    drawCapsule(pelvis, baseBodyFill);
    drawCapsule(torso, coloredFill, 1.5);

    // Signature scarf/sash stripe across torso (clearly shows polarity & color!)
    ctx.save();
    ctx.translate(torso.x, torso.y);
    ctx.rotate(torso.a);
    ctx.fillStyle = accentBand;
    ctx.fillRect(-torso.w * 0.48, -torso.h * 0.16, torso.w * 0.96, 6);
    if (fullMix > 0.6) {
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-torso.w * 0.48, -torso.h * 0.16, torso.w * 0.96, 6);
    }
    ctx.restore();

    // Front limbs
    drawCapsule(ulR, baseBodyFill);
    drawCapsule(llR, baseBodyFill);
    drawCapsule(uaR, baseBodyFill);
    drawCapsule(laR, baseBodyFill);

    // Head
    const hr = head.r ?? head.w * 0.5;
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(head.a);
    ctx.fillStyle = isWhite ? '#FFFFFF' : lerpHex('#141417', f.color, fighterMix * 0.25);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Headband when mastery >= 15 or full color
    if (f.masteryLevel >= 15 || fullMix > 0.5) {
      ctx.fillStyle = accentBand;
      ctx.fillRect(-hr + 2, -hr * 0.55, (hr - 2) * 2, 4.5);
    }

    // Expressive eyes facing aim
    const eyeColor = isWhite ? '#111113' : '#F5F4EE';
    const lookX = f.facing * hr * 0.26;
    const lookY = clamp(Math.sin(f.aimAngle) * 2.5, -2.5, 2.5);
    ctx.fillStyle = eyeColor;
    ctx.strokeStyle = eyeColor;
    ctx.lineWidth = 2;

    if (f.stunTimer > 0) {
      // X eyes
      for (const ox of [-3.8, 3.8]) {
        ctx.beginPath();
        ctx.moveTo(lookX + ox - 2.2, lookY - 2.2);
        ctx.lineTo(lookX + ox + 2.2, lookY + 2.2);
        ctx.moveTo(lookX + ox + 2.2, lookY - 2.2);
        ctx.lineTo(lookX + ox - 2.2, lookY + 2.2);
        ctx.stroke();
      }
    } else if (f.limp) {
      for (const ox of [-3.8, 3.8]) {
        ctx.beginPath();
        ctx.moveTo(lookX + ox - 2.5, lookY);
        ctx.lineTo(lookX + ox + 2.5, lookY);
        ctx.stroke();
      }
    } else if (f.celebrating) {
      for (const ox of [-3.8, 3.8]) {
        ctx.beginPath();
        ctx.arc(lookX + ox, lookY + 1, 2.6, Math.PI, 0);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(lookX - 3.6, lookY - 1, 2.2, 0, Math.PI * 2);
      ctx.arc(lookX + 3.6, lookY - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (f.fallingFast) {
        ctx.beginPath();
        ctx.arc(lookX, lookY + 5, 2.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Shield / Mirror active barrier arcs
    if (f.shielding || f.mirroring) {
      ctx.save();
      ctx.translate(torso.x, torso.y);
      ctx.rotate(f.aimAngle);
      ctx.strokeStyle = f.mirroring ? lerpHex('#111113', '#0284C7', Math.max(0.45, fighterMix)) : lerpHex('#111113', '#2F6690', Math.max(0.45, fighterMix));
      ctx.lineWidth = f.mirroring ? 6 : 8;
      ctx.beginPath();
      ctx.arc(0, 0, 48, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // Grab hand indicators
    if (f.grabbingL || f.grabbingR) {
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2;
      if (f.grabbingL) {
        ctx.beginPath();
        ctx.arc(laL.x, laL.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (f.grabbingR) {
        ctx.beginPath();
        ctx.arc(laR.x, laR.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();

    // v1.1 status overlays (STRETCH arm beam, PROPELLER blades, STATUE stone halo, WHEEL spin ring, REMOTE warning, FROZEN ring, GRAVITY arrow)
    if (f.stretchActive && f.stretchDist) {
      ctx.save();
      ctx.strokeStyle = lerpHex('#111113', '#D97706', Math.max(0.3, fighterMix));
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(laR.x, laR.y);
      ctx.lineTo(laR.x + Math.cos(f.stretchAngle ?? f.aimAngle) * f.stretchDist, laR.y + Math.sin(f.stretchAngle ?? f.aimAngle) * f.stretchDist);
      ctx.stroke();
      ctx.restore();
    }
    if (f.propellerActive) {
      ctx.save();
      ctx.translate(head.x, head.y - hr - 8);
      const bladeW = 14 + Math.abs(Math.sin(t * 28)) * 22;
      ctx.strokeStyle = lerpHex('#111113', '#16A34A', Math.max(0.3, fighterMix));
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-bladeW, 0);
      ctx.lineTo(bladeW, 0);
      ctx.stroke();
      ctx.restore();
    }
    if (f.statueActive) {
      ctx.save();
      ctx.strokeStyle = '#71717A';
      ctx.lineWidth = 3;
      ctx.strokeRect(head.x - 22, head.y - hr - 4, 44, 88);
      ctx.restore();
    }
    if (f.wheelOn) {
      ctx.save();
      ctx.translate(torso.x, torso.y);
      ctx.rotate(t * 14 * f.facing);
      ctx.strokeStyle = lerpHex('#111113', '#F97316', Math.max(0.3, fighterMix));
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (f.frozen) {
      ctx.save();
      ctx.strokeStyle = lerpHex('#111113', '#CA8A04', Math.max(0.4, fighterMix));
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(torso.x, torso.y, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (f.remoteInverted || f.remoteJumpInverted) {
      ctx.save();
      ctx.translate(head.x, head.y - hr - 34);
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(10, 8);
      ctx.lineTo(-10, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 2);
      ctx.restore();
    }

    // Stun spinning stars above head
    if (f.stunTimer > 0) {
      for (let i = 0; i < 3; i += 1) {
        const a = t * 7.5 + (i * Math.PI * 2) / 3;
        const sx = head.x + Math.cos(a) * 20;
        const sy = head.y - hr - 10 + Math.sin(a) * 5;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a);
        ctx.fillStyle = lerpHex('#111113', '#F59E0B', Math.max(0.25, fighterMix));
        ctx.beginPath();
        for (let k = 0; k < 8; k += 1) {
          const rad = k % 2 === 0 ? 5.5 : 2.2;
          const ka = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(ka) * rad, Math.sin(ka) * rad);
          else ctx.lineTo(Math.cos(ka) * rad, Math.sin(ka) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Overhead compact nameplate + HP bar + unmistakable local marker (skip during attract mode)
    if (!this.attractOffset) {
      const labelOffsetY = hr + (f.stunTimer > 0 ? 28 : 18);
      const barW = isLocal ? 54 : 46;
      const barH = isLocal ? 6 : 5;
      const bx = -barW / 2;
      const by = -labelOffsetY - (isLocal ? 8 : 2);

      ctx.save();
      ctx.translate(head.x, head.y);
      if (Math.abs(this.camera.angle) > 0.0005) {
        ctx.rotate(-this.camera.angle);
      }

      if (isLocal) {
        // Bold high-contrast chevron + YOU badge so you spot yourself in 0.05s!
        const bob = Math.sin(t * 7.2) * 2.5;
        const tipY = -labelOffsetY + 11 + bob;
        const badgeCol = lerpHex('#D92638', f.color, fighterMix * 0.45);
        ctx.fillStyle = '#F5F4EE';
        ctx.beginPath();
        ctx.moveTo(0, tipY + 2);
        ctx.lineTo(-9, tipY - 10);
        ctx.lineTo(9, tipY - 10);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = badgeCol;
        ctx.beginPath();
        ctx.moveTo(0, tipY);
        ctx.lineTo(-6.5, tipY - 8);
        ctx.lineTo(6.5, tipY - 8);
        ctx.closePath();
        ctx.fill();

        // Crisp YOU pill above HP bar
        ctx.fillStyle = badgeCol;
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-19, by - 19, 38, 15, 4);
        ctx.fill();
        ctx.stroke();

        ctx.font = '900 9.5px "Archivo Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#F5F4EE';
        ctx.fillText('YOU', 0, by - 11.5);
      }

      ctx.fillStyle = '#F5F4EE';
      ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
      ctx.fillStyle = lerpHex('#111113', f.color, Math.max(0.2, fighterMix));
      ctx.fillRect(bx, by, barW * clamp(f.hp / f.maxHp, 0, 1), barH);
      ctx.strokeStyle = isLocal ? '#111113' : 'rgba(17,17,19,0.85)';
      ctx.lineWidth = isLocal ? 1.8 : 1.2;
      ctx.strokeRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);

      if (!isLocal) {
        ctx.font = '700 10px "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const tag = `${isTeam ? `[${f.team}] ` : ''}${f.name}`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(245,244,238,0.9)';
        ctx.strokeText(tag, 0, by - 2);
        ctx.fillStyle = '#111113';
        ctx.fillText(tag, 0, by - 2);
      }
      ctx.restore();
    }
  }

  private drawOffscreenIndicators(
    ctx: CanvasRenderingContext2D,
    snap: WorldSnapshot,
    localPlayerId: string,
    viewW: number,
    viewH: number,
    camX: number,
    camY: number,
    zoom: number,
    camAngle: number,
    fighterMix: number,
  ): void {
    const me = snap.fighters.find((f) => f.id === localPlayerId && f.alive && f.parts.length >= 2);
    if (!me) return;

    const padX = 42;
    const padTop = 76;
    const padBot = 92;
    const cos = Math.cos(camAngle);
    const sin = Math.sin(camAngle);

    const drawEdgeArrow = (wx: number, wy: number, color: string, label: string, large: boolean) => {
      const rx = wx - camX;
      const ry = wy - camY;
      const sx = (rx * cos - ry * sin) * zoom + viewW * 0.5;
      const sy = (rx * sin + ry * cos) * zoom + viewH * 0.5;
      if (sx >= 24 && sx <= viewW - 24 && sy >= 24 && sy <= viewH - 24) return;

      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      const dx = sx - cx;
      const dy = sy - cy;
      const maxDx = viewW * 0.5 - padX;
      const maxDy = viewH * 0.5 - (dy < 0 ? padTop : padBot);
      const scale = Math.max(Math.abs(dx) / Math.max(1, maxDx), Math.abs(dy) / Math.max(1, maxDy));
      const ex = cx + dx / scale;
      const ey = cy + dy / scale;
      const ang = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(ex, ey);

      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2.5;
      const sz = large ? 13 : 9.5;
      ctx.beginPath();
      ctx.moveTo(sz + 5, 0);
      ctx.lineTo(-sz * 0.65, -sz * 0.78);
      ctx.lineTo(-sz * 0.35, 0);
      ctx.lineTo(-sz * 0.65, sz * 0.78);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();

      if (label) {
        ctx.font = '900 9px "Archivo Black", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#F5F4EE';
        ctx.strokeText(label, 0, large ? -19 : -15);
        ctx.fillStyle = '#111113';
        ctx.fillText(label, 0, large ? -19 : -15);
      }

      ctx.restore();
    };

    // Safety arrow if YOU ever get blasted off-screen
    drawEdgeArrow(me.parts[1].x, me.parts[1].y, '#D92638', 'YOU', true);

    // Subtle directional pointers for off-screen living opponents (so you always know where the fight is)
    const enemies = snap.fighters.filter(
      (f) => f.alive && f.id !== me.id && f.parts.length >= 2 && (snap.mode !== 'TEAM' || f.team !== me.team),
    );
    for (const en of enemies) {
      drawEdgeArrow(en.parts[1].x, en.parts[1].y, lerpHex('#111113', en.color, Math.max(0.45, fighterMix)), '', false);
    }
  }

  private drawSuctionAura(
    ctx: CanvasRenderingContext2D,
    f: FighterSnapshot,
    t: number,
    colorLevel: number,
  ): void {
    const pelvis = f.parts[2];
    const upX = f.suctionNormalX;
    const upY = f.suctionNormalY;
    const downX = -upX;
    const downY = -upY;
    const cyanMix = colorLevel >= 25 ? clamp((colorLevel - 15) / 35, 0.35, 1) : 0;
    const strokeCol = lerpHex('#111113', '#06B6D4', cyanMix);
    const fx = pelvis.x + downX * 36;
    const fy = pelvis.y + downY * 36;
    const angle = Math.atan2(upY, upX) + Math.PI / 2;
    const pulse = 1 + Math.sin(t * 9) * 0.08;

    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = colorLevel >= 50 ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * pulse, 7 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Small suction chevron pointing into the surface
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.lineTo(0, 2);
    ctx.lineTo(6, -4);
    ctx.stroke();
    if (f.suctionTargetKind === 'DYNAMIC' || f.suctionTargetKind === 'ENTITY') {
      ctx.globalAlpha = 0.45;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 34 * pulse, 11 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawLocalSpotlight(
    ctx: CanvasRenderingContext2D,
    f: FighterSnapshot,
    t: number,
    fighterMix: number,
  ): void {
    const pelvis = f.parts[2];
    const suction = f.heldWeaponType === 'SUCTION' && f.suctionActive;
    const downX = suction ? -f.suctionNormalX : 0;
    const downY = suction ? -f.suctionNormalY : 1;
    const footX = pelvis.x + downX * 38;
    const footY = pelvis.y + downY * 38;
    const surfAngle = suction ? Math.atan2(f.suctionNormalY, f.suctionNormalX) + Math.PI / 2 : 0;
    const pulse = 1 + Math.sin(t * 5.2) * 0.05;
    const ringCol = lerpHex('#111113', suction ? '#06B6D4' : f.color, Math.max(0.35, fighterMix));
    ctx.save();
    ctx.translate(footX, footY);
    ctx.rotate(surfAngle);
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = '#F5F4EE';
    ctx.beginPath();
    ctx.ellipse(0, 0, 34 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 30 * pulse, 8.5 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawPickupBeacon(
    ctx: CanvasRenderingContext2D,
    w: WeaponSnapshot,
    t: number,
    weaponMix: number,
  ): void {
    const bob = Math.sin(t * 8.5) * 4;
    const bx = w.x;
    const by = w.y - 36 + bob;
    const col = lerpHex('#111113', '#F59E0B', Math.max(0.6, weaponMix));

    ctx.save();
    ctx.translate(bx, by);
    ctx.fillStyle = '#F5F4EE';
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-17, -11, 34, 20, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 15);
    ctx.lineTo(-5, 9);
    ctx.lineTo(5, 9);
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 10px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111113';
    ctx.fillText('拾う', 0, -1);
    ctx.restore();
  }

  private drawTargetReticle(
    ctx: CanvasRenderingContext2D,
    target: FighterSnapshot,
    t: number,
    fighterMix: number,
    locked: boolean,
    inRange: boolean,
  ): void {
    const torso = target.parts[1];
    const hot = locked || inRange;
    const pulse = hot ? 1 + Math.sin(t * 14) * 0.07 : 1;
    const r = (locked ? 44 : inRange ? 38 : 42) * pulse;
    const stroke = hot ? lerpHex('#111113', '#D92638', Math.max(0.62, fighterMix)) : '#111113';

    ctx.save();
    ctx.translate(torso.x, torso.y);
    ctx.globalAlpha = locked ? 0.94 : inRange ? 0.8 : 0.34;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = hot ? 3.2 : 1.8;
    ctx.lineCap = 'square';

    // Four crisp comic corner brackets around the nearest enemy
    const seg = hot ? 12 : 9;
    const corners: Array<[number, number, number, number]> = [
      [-1, -1, 1, 1],
      [1, -1, -1, 1],
      [1, 1, -1, -1],
      [-1, 1, 1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      const px = cx * r;
      const py = cy * r;
      ctx.beginPath();
      ctx.moveTo(px + dx * seg, py);
      ctx.lineTo(px, py);
      ctx.lineTo(px, py + dy * seg);
      ctx.stroke();
    }

    if (locked) {
      ctx.rotate(t * 1.4);
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawAimGuide(
    ctx: CanvasRenderingContext2D,
    f: FighterSnapshot,
    t: number,
    fighterMix: number,
    preview: AimPreviewState | null,
  ): void {
    const torso = f.parts[1];
    ctx.save();
    ctx.translate(torso.x, torso.y);

    if (!preview || !preview.active) {
      // Subtle directional chevron for PC / idle aim awareness
      ctx.rotate(f.aimAngle);
      const dist = 76;
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(dist - 8, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = lerpHex('#111113', f.color, fighterMix);
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(dist + 8, 0);
      ctx.lineTo(dist - 6, -6);
      ctx.lineTo(dist - 2, 0);
      ctx.lineTo(dist - 6, 6);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.rotate(preview.angle);
    const pwr = clamp(preview.power, 0.2, 1);

    if (preview.cancelled) {
      // Cancel zone feedback: muted dashed red line with X marker
      const len = 105;
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = '#B91C1C';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(len - 9, -9);
      ctx.lineTo(len + 9, 9);
      ctx.moveTo(len + 9, -9);
      ctx.lineTo(len - 9, 9);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const colorBase =
      preview.kind === 'SKILL'
        ? lerpHex('#111113', '#F59E0B', Math.max(0.65, fighterMix))
        : preview.kind === 'GRAB'
          ? lerpHex('#111113', '#1D56B8', Math.max(0.55, fighterMix))
          : lerpHex('#111113', '#D92638', Math.max(0.5, fighterMix));

    if (preview.kind === 'SKILL') {
      // Brawl Stars Super-style wide aim cone with crisp ink chevrons
      const len = 155 + pwr * 85;
      const spread = 0.26;
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = colorBase;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.arc(0, 0, len, -spread, spread);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = colorBase;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.arc(0, 0, len, -spread, spread);
      ctx.closePath();
      ctx.stroke();

      // Animated pulse chevron inside cone
      const slide = ((t * 140) % 52) + 46;
      const chevX = Math.min(len - 18, slide);
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(chevX - 10, -14);
      ctx.lineTo(chevX + 8, 0);
      ctx.lineTo(chevX - 10, 14);
      ctx.stroke();
      ctx.strokeStyle = colorBase;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (preview.kind === 'GRAB') {
      // Grapple / Throw directional lane with bracket head
      const len = 115 + pwr * 85;
      const halfW = 11;
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = colorBase;
      ctx.fillRect(26, -halfW, len - 26, halfW * 2);

      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = colorBase;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(26, -halfW);
      ctx.lineTo(len, -halfW);
      ctx.moveTo(26, halfW);
      ctx.lineTo(len, halfW);
      ctx.stroke();
      ctx.setLineDash([]);

      // Throw arc arrow tip
      ctx.fillStyle = colorBase;
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(len + 16, 0);
      ctx.lineTo(len - 4, -14);
      ctx.lineTo(len + 2, 0);
      ctx.lineTo(len - 4, 14);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    } else {
      // ATK Brawl Stars-style crisp rectangular aim corridor + arrow head
      const len = 128 + pwr * 78;
      const halfW = 14;
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = colorBase;
      ctx.fillRect(26, -halfW, len - 26, halfW * 2);

      ctx.globalAlpha = 0.82;
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(26, -halfW);
      ctx.lineTo(len - 2, -halfW);
      ctx.moveTo(26, halfW);
      ctx.lineTo(len - 2, halfW);
      ctx.stroke();

      ctx.strokeStyle = colorBase;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(26, -halfW);
      ctx.lineTo(len - 2, -halfW);
      ctx.moveTo(26, halfW);
      ctx.lineTo(len - 2, halfW);
      ctx.stroke();

      // Solid arrowhead tip
      ctx.fillStyle = colorBase;
      ctx.strokeStyle = '#F5F4EE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(len + 18, 0);
      ctx.lineTo(len - 4, -20);
      ctx.lineTo(len + 2, 0);
      ctx.lineTo(len - 4, 20);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawWeapon(
    ctx: CanvasRenderingContext2D,
    w: WeaponSnapshot,
    t: number,
    weaponMix: number,
    fullMix: number,
  ): void {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.a);

    const inv = w.skin === 'INVERTED';
    const mastery = w.skin === 'MASTERY';
    const monoBase = inv ? '#F5F4EE' : '#18181B';
    const monoStroke = inv ? '#111113' : '#111113';
    const fill = mastery ? lerpHex('#111113', '#D4A017', Math.max(0.45, weaponMix)) : lerpHex(monoBase, w.color, weaponMix);
    const subFill = inv ? '#18181B' : '#F5F4EE';

    ctx.lineWidth = mastery ? 3.2 : 2.6;
    ctx.strokeStyle = mastery ? '#111113' : monoStroke;
    ctx.fillStyle = fill;

    const hw = w.w * 0.5;
    const hh = w.h * 0.5;

    switch (w.type) {
      case 'HAMMER':
        ctx.fillStyle = subFill;
        ctx.fillRect(-hw, -4, w.w * 0.72, 8);
        ctx.strokeRect(-hw, -4, w.w * 0.72, 8);
        ctx.fillStyle = fill;
        ctx.fillRect(hw - 26, -hh, 26, w.h);
        ctx.strokeRect(hw - 26, -hh, 26, w.h);
        break;
      case 'BOXING':
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w.w, w.h, 11);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.fillRect(-hw, -hh + 3, 7, w.h - 6);
        break;
      case 'RECOIL_CANNON':
        ctx.beginPath();
        ctx.moveTo(-hw, -hh + 2);
        ctx.lineTo(hw, -hh - 2);
        ctx.lineTo(hw, hh + 2);
        ctx.lineTo(-hw, hh - 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.fillRect(-hw + 8, -hh + 4, 8, w.h - 8);
        break;
      case 'FAN':
        ctx.beginPath();
        ctx.arc(4, 0, hh, 0, Math.PI * 2);
        ctx.fillStyle = subFill;
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.translate(4, 0);
        ctx.rotate(t * (w.active ? 26 : 5));
        ctx.fillStyle = fill;
        for (let i = 0; i < 3; i += 1) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.fillRect(-3, -hh + 3, 6, hh - 4);
        }
        ctx.restore();
        break;
      case 'PLUNGER':
        ctx.fillStyle = subFill;
        ctx.fillRect(-hw, -3, w.w - 16, 6);
        ctx.strokeRect(-hw, -3, w.w - 16, 6);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(hw - 8, 0, hh, Math.PI * 0.5, Math.PI * 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'SPRING':
        ctx.beginPath();
        ctx.moveTo(-hw, -hh + 4);
        for (let i = 0; i < 6; i += 1) {
          const sx = -hw + ((i + 0.5) / 6) * w.w;
          ctx.lineTo(sx, i % 2 === 0 ? hh - 4 : -hh + 4);
        }
        ctx.lineTo(hw, 0);
        ctx.strokeStyle = fill;
        ctx.lineWidth = 4.5;
        ctx.stroke();
        ctx.fillStyle = monoStroke;
        ctx.fillRect(hw - 6, -hh, 6, w.h);
        break;
      case 'UMBRELLA':
        ctx.beginPath();
        ctx.moveTo(-hw, 0);
        ctx.lineTo(hw, 0);
        ctx.stroke();
        if (w.open) {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.arc(hw - 6, 0, 32, -Math.PI * 0.5, Math.PI * 0.5, true);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(hw, 0);
          ctx.lineTo(-hw + 12, -9);
          ctx.lineTo(-hw + 12, 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        break;
      case 'FISHING_ROD':
        ctx.beginPath();
        ctx.moveTo(-hw, 0);
        ctx.quadraticCurveTo(0, -10, hw, -2);
        ctx.strokeStyle = fill;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.beginPath();
        ctx.arc(-hw + 14, 4, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = monoStroke;
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
      case 'MAGNET':
        ctx.strokeStyle = fill;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(0, 0, 12, Math.PI * 0.4, Math.PI * 1.6);
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.fillRect(6, -16, 10, 8);
        ctx.fillRect(6, 8, 10, 8);
        break;
      case 'CHAIR':
        ctx.strokeStyle = fill;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-hw + 6, -hh);
        ctx.lineTo(-hw + 6, hh);
        ctx.moveTo(-hw + 6, 0);
        ctx.lineTo(hw - 6, 0);
        ctx.lineTo(hw - 6, hh);
        ctx.stroke();
        ctx.fillStyle = fill;
        ctx.fillRect(-hw + 4, -hh, 12, hh);
        break;
      case 'BALLOON':
        ctx.beginPath();
        ctx.ellipse(0, -4, hw * 0.95, hh * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(-5, -10, 4, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'TRAMPOLINE':
        ctx.fillRect(-hw, -hh, w.w, w.h);
        ctx.strokeRect(-hw, -hh, w.w, w.h);
        break;
      case 'VACUUM':
        ctx.fillRect(-hw, -hh + 3, w.w * 0.68, w.h - 6);
        ctx.strokeRect(-hw, -hh + 3, w.w * 0.68, w.h - 6);
        ctx.fillStyle = subFill;
        ctx.beginPath();
        ctx.moveTo(hw - 18, -5);
        ctx.lineTo(hw, -hh);
        ctx.lineTo(hw, hh);
        ctx.lineTo(hw - 18, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'ROCKET':
        ctx.beginPath();
        ctx.moveTo(hw + 6, 0);
        ctx.lineTo(hw - 14, -hh);
        ctx.lineTo(-hw, -hh + 3);
        ctx.lineTo(-hw, hh - 3);
        ctx.lineTo(hw - 14, hh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'RUBBER_ROPE':
        ctx.strokeStyle = fill;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(0, 0, hw - 4, hh - 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'SHIELD':
        ctx.beginPath();
        ctx.moveTo(-hw, -hh);
        ctx.lineTo(hw, -hh + 8);
        ctx.lineTo(hw, hh - 8);
        ctx.lineTo(-hw, hh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        ctx.fillRect(-3, -hh + 10, 6, w.h - 20);
        break;
      case 'BLACK_HOLE':
        ctx.fillStyle = '#09090B';
        ctx.beginPath();
        ctx.arc(0, 0, hw * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = fill;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, hw, hw * 0.36, t * 4, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'REVERSE_MIRROR':
        ctx.fillStyle = lerpHex('#E4E4E7', '#7DD3FC', Math.max(0.3, weaponMix));
        ctx.fillRect(-hw, -hh, w.w, w.h);
        ctx.strokeRect(-hw, -hh, w.w, w.h);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw + 3, -hh + 8);
        ctx.lineTo(hw - 3, -hh + 20);
        ctx.stroke();
        break;
      case 'STONE': {
        const sc = w.heavy ? 1.32 : 1.0;
        ctx.scale(sc, sc);
        ctx.beginPath();
        ctx.moveTo(-14, -8);
        ctx.lineTo(-2, -15);
        ctx.lineTo(14, -9);
        ctx.lineTo(16, 6);
        ctx.lineTo(3, 14);
        ctx.lineTo(-13, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'SUCTION': {
        // Grip handle
        ctx.fillStyle = subFill;
        ctx.fillRect(-16, -4, 14, 8);
        ctx.strokeRect(-16, -4, 14, 8);
        // Suction cup dome
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(-2, -10);
        ctx.quadraticCurveTo(13, -12, 16, -15);
        ctx.lineTo(16, 15);
        ctx.quadraticCurveTo(13, 12, -2, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Flared cup rim
        ctx.fillStyle = weaponMix > 0.25 ? '#67E8F9' : subFill;
        ctx.beginPath();
        ctx.ellipse(16, 0, 4.5, 14.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'GRAVITY':
      case 'WEIGHT':
      case 'ICE':
      case 'RUBBER':
      case 'WHEEL':
      case 'PORTAL':
      case 'CLOCK':
      case 'SWAP': {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(hw, hh) * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        if (w.type === 'WHEEL') {
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(hw, hh) * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (w.type === 'CLOCK') {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -hh * 0.55);
          ctx.moveTo(0, 0);
          ctx.lineTo(hw * 0.4, 0);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(hw, hh) * 0.32, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'PENCIL':
      case 'PAINT':
      case 'PUPPET':
      case 'PROPELLER':
      case 'STRETCH':
      case 'ZIPPER':
      case 'GLUE':
      case 'BONELESS':
      case 'STATUE':
      case 'COPY':
      case 'REMOTE':
      case 'ERASER': {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w.w, w.h, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = subFill;
        if (w.type === 'PENCIL' || w.type === 'PAINT') {
          ctx.beginPath();
          ctx.moveTo(hw, 0);
          ctx.lineTo(hw - 10, -hh);
          ctx.lineTo(hw - 10, hh);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (w.type === 'ERASER') {
          ctx.fillRect(-hw, -hh, w.w * 0.38, w.h);
          ctx.strokeRect(-hw, -hh, w.w * 0.38, w.h);
        } else if (w.type === 'REMOTE') {
          ctx.fillRect(-hw + 4, -hh + 4, w.w * 0.3, w.h * 0.35);
        } else if (w.type === 'COPY') {
          ctx.fillRect(-hw + 5, -hh + 4, w.w * 0.55, w.h * 0.35);
        } else if (w.type === 'ZIPPER') {
          for (let x = -hw + 6; x < hw - 4; x += 6) {
            ctx.fillRect(x, -3, 3, 6);
          }
        }
        break;
      }
      default:
        break;
    }

    // Full color awakened gold-white inner glint
    if (fullMix > 0.75 || mastery) {
      ctx.strokeStyle = mastery ? '#FACC15' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-hw + 2, -hh + 2, w.w - 4, w.h - 4);
    }

    ctx.restore();
  }

  private drawProjectile(
    ctx: CanvasRenderingContext2D,
    p: ProjectileSnapshot,
    t: number,
    weaponMix: number,
    inkMix: number,
  ): void {
    const col = lerpHex('#111113', p.color, weaponMix);
    ctx.save();
    ctx.translate(p.x, p.y);

    if (p.kind === 'BLACK_HOLE') {
      const pullR = p.awakened ? 220 : 145;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, pullR * (0.7 + 0.3 * Math.sin(t * 6)), t * 2, t * 2 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lerpHex('#F5F4EE', p.color, Math.max(0.4, inkMix));
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r * 1.9, p.r * 0.55, p.a, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'TORNADO') {
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i += 1) {
        const y = -70 + i * 28;
        const rx = 14 + (5 - i) * 7 + Math.sin(t * 18 + i) * 5;
        ctx.beginPath();
        ctx.ellipse(0, y, rx, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.kind === 'UPDRAFT') {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.5 * (p.life / p.maxLife);
      ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i += 1) {
        const shift = ((t * 280 + i * 40) % 160);
        ctx.beginPath();
        ctx.moveTo(i * 28, 80 - shift);
        ctx.lineTo(i * 28, 20 - shift);
        ctx.stroke();
      }
    } else if (p.kind === 'SHOCKWAVE') {
      ctx.fillStyle = col;
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -p.r * 1.4);
      ctx.lineTo(p.r, p.r * 0.5);
      ctx.lineTo(-p.r, p.r * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.rotate(p.a);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}
