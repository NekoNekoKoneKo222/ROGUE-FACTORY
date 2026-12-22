import Matter from 'matter-js';
import { FLOOR_Y, WORLD_WIDTH } from '../constants';
import {
  CharacterId,
  FieldZoneSnapshot,
  MatchEventFX,
  ProjectileSnapshot,
  SummonSnapshot,
} from '../types';
import { getCharacterDef } from './CharacterRegistry';
import {
  ExtendedProjectileMeta,
  ProjectileDamageGroup,
  ProjectileManager,
} from './ProjectileManager';
import { PlayerAbilityState, StatusEffectManager } from './StatusEffectManager';

export interface AbilityActor {
  id: string;
  name: string;
  characterId: CharacterId;
  color: string;
  team: 0 | 1;
  alive: boolean;
  isCpu: boolean;
  body: Matter.Body;
  ragdollTorsoPos: { x: number; y: number } | null;
  aimAngle: number;
  facing: 1 | -1;
  grounded: boolean;
  attackCooldown: number;
  specialCooldown: number;
  punchTimer: number;
  grabbedWindowId: string | null;
  ability: PlayerAbilityState;
}

export interface AbilityWindowRef {
  id: string;
  body: Matter.Body;
  w: number;
  h: number;
  mass: number;
  sizeClass: 'SMALL' | 'MEDIUM' | 'LARGE';
  isMetal: boolean;
  ownerId: string | null;
  crashed: boolean;
  grabbedBy: string | null;
  occupantIds: string[];
  heatUp: (ownerId: string, duration: number) => void;
  freeze: (duration: number) => void;
  disable: (duration: number) => void;
  vibrate: (duration: number) => void;
  stick: (duration: number) => void;
  repair: (amount: number) => void;
  damage: (amount: number, attackerId: string | null) => void;
  markThrown: (ownerId: string, duration: number) => void;
}

export interface AbilityVirusRef {
  id: string;
  x: number;
  y: number;
  radius: number;
  damage: (amount: number, attackerId: string | null) => void;
}

export interface AbilityHost {
  elapsed: number;
  gravityDir: 1 | -1;
  status: StatusEffectManager;
  projectiles: ProjectileManager;
  getActors: () => AbilityActor[];
  getWindows: () => AbilityWindowRef[];
  getViruses: () => AbilityVirusRef[];
  getSummons: (ownerId: string, kind?: SummonSnapshot['kind']) => SummonSnapshot[];
  applyDamage: (
    targetId: string,
    rawDmg: number,
    attackerId: string | null,
    knockX: number,
    knockY: number,
    forceRagdoll?: boolean,
    damageGroup?: ProjectileDamageGroup
  ) => number;
  applySlowToPlayer: (targetId: string, duration: number, mult: number, isChill: boolean) => void;
  spawnAbilityProjectile: (
    ownerId: string,
    kind: ProjectileSnapshot['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    damage: number,
    knockback: number,
    life: number,
    opts: { color: string; text?: string; maxHits?: number; meta?: ExtendedProjectileMeta }
  ) => void;
  spawnBeam: (
    ownerId: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    color: string,
    accentColor: string,
    life: number
  ) => void;
  spawnLightningArc: (
    ownerId: string,
    points: { x: number; y: number }[],
    color: string,
    life: number
  ) => void;
  spawnIceWall: (ownerId: string, x: number, y: number, w: number, h: number, hp: number, life: number) => void;
  spawnPortalPair: (ownerId: string, ax: number, ay: number, bx: number, by: number, life: number, color: string) => void;
  spawnSummon: (
    ownerId: string,
    kind: SummonSnapshot['kind'],
    x: number,
    y: number,
    w: number,
    h: number,
    hp: number,
    life: number,
    color: string,
    facing: 1 | -1
  ) => void;
  detonateOwnerBombs: (ownerId: string) => number;
  swapTwoWindows: (ownerId: string, a: AbilityWindowRef, b: AbilityWindowRef) => void;
  spawnZone: (
    ownerId: string,
    kind: FieldZoneSnapshot['kind'],
    x: number,
    y: number,
    radius: number,
    life: number,
    color: string
  ) => void;
  spawnTether: (ownerId: string, x1: number, y1: number, x2: number, y2: number, color: string, life: number) => void;
  explodeAt: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    force: number,
    ownerId: string | null,
    color: string,
    pushOnly?: boolean
  ) => void;
  emitFx: (fx: Omit<MatchEventFX, 'id' | 'time'>) => void;
  isFriendly: (aId: string, bId: string) => boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

function rayCircleHit(
  x1: number,
  y1: number,
  dx: number,
  dy: number,
  maxLen: number,
  cx: number,
  cy: number,
  radius: number
): number | null {
  const fx = cx - x1;
  const fy = cy - y1;
  const t = fx * dx + fy * dy;
  if (t < 0 || t > maxLen) return null;
  const px = x1 + dx * t;
  const py = y1 + dy * t;
  return Math.hypot(cx - px, cy - py) <= radius ? t : null;
}

function nextGroupSeq(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export class AbilityController {
  public performNormal(actor: AbilityActor, host: AbilityHost): boolean {
    if (!actor.alive || actor.ragdollTorsoPos) return false;
    const def = getCharacterDef(actor.characterId);
    const cd = def.normal.cooldown ?? 0.4;
    if (actor.attackCooldown > 0 || host.elapsed - actor.ability.lastNormalAt < cd * 0.82) {
      return false;
    }

    // Attacking cancels NAVY stealth
    if (actor.ability.stealthTimer > 0) actor.ability.stealthTimer = 0;

    actor.attackCooldown = cd;
    actor.ability.lastNormalAt = host.elapsed;
    actor.punchTimer = actor.characterId === 'RED' ? 0.18 : 0.22;

    const px = actor.body.position.x;
    const py = actor.body.position.y - 8;
    const dx = Math.cos(actor.aimAngle);
    const dy = Math.sin(actor.aimAngle);
    actor.facing = dx >= 0 ? 1 : -1;

    switch (actor.characterId) {
      case 'BLACK':
        this.fireBeam(actor, host, px + dx * 20, py + dy * 12, dx, dy, 660, 10, 1, 6, '#FFFFFF', '#F97316', 0);
        return true;

      case 'GREEN':
        this.fireNoteShot(actor, host, px + dx * 22, py + dy * 12, dx, dy);
        return true;

      case 'RED':
        this.performRushPunch(actor, host, px, py, dx, dy);
        return true;

      case 'BLUE':
        host.spawnAbilityProjectile(actor.id, 'ICE_SHOT', px + dx * 22, py + dy * 12, dx * 15.5, dy * 15.5, 10, 8, 7, 1.35, {
          color: '#38BDF8',
          meta: { fromCharacter: true, appliesSlow: true, appliesChill: true, passesPortal: true },
        });
        host.emitFx({ type: 'TEXT_POP', x: px + dx * 22, y: py + dy * 12, value: '❄', color: '#7DD3FC' });
        return true;

      case 'YELLOW': {
        const empowered = actor.ability.passiveReady;
        if (empowered) {
          actor.ability.passiveReady = false;
          actor.ability.passiveGauge = 0;
        }
        const dmg = empowered ? 14 : 8;
        host.spawnAbilityProjectile(actor.id, 'SPARK_SHOT', px + dx * 22, py + dy * 12, dx * 18.5, dy * 18.5, empowered ? 12 : 9, dmg, empowered ? 11 : 7, 1.15, {
          color: empowered ? '#FFFFFF' : '#FACC15',
          meta: { fromCharacter: true, empowered, grantsStaticOnHit: !empowered, passesPortal: true },
        });
        host.emitFx({ type: 'TEXT_POP', x: px + dx * 22, y: py + dy * 12, value: empowered ? '⚡MAX' : '⚡', color: '#FACC15' });
        return true;
      }

      case 'PURPLE':
        host.spawnAbilityProjectile(actor.id, 'VOID_BULLET', px + dx * 22, py + dy * 12, dx * 16, dy * 16, 10, 8, 7, 1.45, {
          color: '#A855F7',
          meta: { fromCharacter: true, passesPortal: true },
        });
        return true;

      case 'ORANGE':
        host.spawnAbilityProjectile(actor.id, 'BOMB_THROW', px + dx * 22, py + dy * 10, dx * 13.5, dy * 13.5 - 3 * host.gravityDir, 10, 8, 12, 1.6, {
          color: '#F97316',
          meta: { fromCharacter: true, gravity: 0.28, explodesOnImpact: true, explosionRadius: 105, explosionDamage: 8, passesPortal: true },
        });
        return true;

      case 'PINK': {
        // STRING WHIP: mid-range whip hitbox + visual tether
        const ex = px + dx * 135;
        const ey = py + dy * 95;
        host.spawnTether(actor.id, px, py, ex, ey, '#F472B6', 0.16);
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
          const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
          if (rayCircleHit(px, py, dx, dy, 150, ox, oy, 28) !== null) {
            host.applyDamage(other.id, 8, actor.id, dx * 8.5, -3.5, false);
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed || w.grabbedBy === actor.id) continue;
          if (rayCircleHit(px, py, dx, dy, 150, w.body.position.x, w.body.position.y, Math.max(w.w, w.h) * 0.48) !== null) {
            Matter.Body.setVelocity(w.body, { x: w.body.velocity.x + dx * 6, y: w.body.velocity.y - 2.2 });
            w.damage(8, actor.id);
          }
        }
        for (const v of host.getViruses()) {
          if (rayCircleHit(px, py, dx, dy, 150, v.x, v.y, v.radius + 8) !== null) v.damage(8, actor.id);
        }
        return true;
      }

      case 'GRAY':
        host.spawnAbilityProjectile(actor.id, 'METAL_SHOT', px + dx * 22, py + dy * 12, dx * 17, dy * 17, 9, 9, 9, 1.3, {
          color: '#CBD5E1',
          meta: { fromCharacter: true, passesPortal: true },
        });
        return true;

      case 'MAGENTA':
        host.spawnAbilityProjectile(actor.id, 'GLITCH_BULLET', px + dx * 22, py + dy * 12, dx * 14.5, dy * 14.5, 9, 8, 7, 1.4, {
          color: '#E879F9',
          meta: {
            fromCharacter: true,
            glitchAmp: 4.5 + (Math.sin(host.elapsed * 19) * 2.2),
            glitchFreq: 16,
            glitchPhase: host.elapsed * 7.3,
            passesPortal: true,
          },
        });
        return true;

      case 'NAVY':
        host.spawnAbilityProjectile(actor.id, 'SHADOW_KNIFE', px + dx * 22, py + dy * 12, dx * 20, dy * 20, 8, 8, 6, 1.1, {
          color: '#60A5FA',
          meta: { fromCharacter: true, passesPortal: true },
        });
        return true;

      case 'WHITE': {
        host.spawnAbilityProjectile(actor.id, 'LIGHT_SHOT', px + dx * 22, py + dy * 12, dx * 16.5, dy * 16.5, 9, 7, 6, 1.35, {
          color: '#F8FAFC',
          meta: { fromCharacter: true, passesPortal: true },
        });
        // Clones fire weaker follow-up shots (40% damage)
        const clones = host.getSummons(actor.id, 'CLONE');
        for (const c of clones) {
          host.spawnAbilityProjectile(actor.id, 'LIGHT_SHOT', c.x, c.y - 6, dx * 15, dy * 15, 7, 3, 4, 1.1, {
            color: '#BAE6FD',
            meta: { fromCharacter: true, passesPortal: true },
          });
        }
        return true;
      }

      case 'LIME':
        host.spawnAbilityProjectile(actor.id, 'SLIME_SHOT', px + dx * 22, py + dy * 12, dx * 14.5, dy * 14.5 - 1.5 * host.gravityDir, 10, 6, 5, 1.45, {
          color: '#A3E635',
          meta: { fromCharacter: true, gravity: 0.14, appliesSlow: true, sticksWindow: true, passesPortal: true },
        });
        return true;

      case 'CYAN':
        host.spawnAbilityProjectile(actor.id, 'BARRIER_SHOT', px + dx * 22, py + dy * 12, dx * 16, dy * 16, 10, 7, 6, 1.3, {
          color: '#22D3EE',
          meta: { fromCharacter: true, passesPortal: true },
        });
        return true;

      case 'BROWN': {
        const hitX = px + dx * 48;
        const hitY = py + dy * 24;
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
          const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
          if (dist(hitX, hitY, ox, oy) <= 62) {
            host.applyDamage(other.id, 10, actor.id, dx * 11.5, -5, false);
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed || w.grabbedBy === actor.id) continue;
          if (dist(hitX, hitY, w.body.position.x, w.body.position.y) <= 62 + Math.max(w.w, w.h) * 0.4) {
            Matter.Body.setVelocity(w.body, { x: w.body.velocity.x + dx * 8, y: w.body.velocity.y - 3 });
            w.damage(14, actor.id);
          }
        }
        for (const v of host.getViruses()) {
          if (dist(hitX, hitY, v.x, v.y) <= 62 + v.radius) v.damage(11, actor.id);
        }
        host.emitFx({ type: 'PUNCH_ARC', x: hitX, y: hitY, color: '#D97706', size: 1.25 });
        return true;
      }

      case 'SILVER': {
        const empowered = actor.ability.passiveReady;
        if (empowered) {
          actor.ability.passiveReady = false;
          actor.ability.passiveGauge = 0;
        }
        host.spawnAbilityProjectile(actor.id, 'MIRROR_SHARD', px + dx * 22, py + dy * 12, dx * 17.5, dy * 17.5, empowered ? 11 : 8, empowered ? 13 : 7, empowered ? 10 : 6, 1.3, {
          color: empowered ? '#FFFFFF' : '#CBD5E1',
          meta: { fromCharacter: true, empowered, passesPortal: true },
        });
        return true;
      }

      case 'TEAL':
        host.spawnAbilityProjectile(actor.id, 'TOOL_SHOT', px + dx * 22, py + dy * 12, dx * 16, dy * 16, 9, 7, 6, 1.35, {
          color: '#2DD4BF',
          meta: { fromCharacter: true, repairsOwnedWindow: true, passesPortal: true },
        });
        return true;

      case 'GOLD':
        host.spawnAbilityProjectile(actor.id, 'CLOCK_NEEDLE', px + dx * 22, py + dy * 12, dx * 19, dy * 19, 8, 8, 6.5, 1.25, {
          color: '#FBBF24',
          meta: { fromCharacter: true, passesPortal: true },
        });
        return true;
    }
  }

  public performSpecial(actor: AbilityActor, host: AbilityHost): boolean {
    if (!actor.alive || actor.ragdollTorsoPos) return false;
    const def = getCharacterDef(actor.characterId);
    const cd = def.special.cooldown ?? 8.0;

    // ORANGE special exception: if bombs exist, allow detonating even on cooldown!
    if (actor.characterId === 'ORANGE') {
      const existing = host.getSummons(actor.id, 'REMOTE_BOMB');
      if (existing.length > 0 && host.elapsed - actor.ability.lastSpecialAt > 0.35) {
        const count = host.detonateOwnerBombs(actor.id);
        actor.ability.lastSpecialAt = host.elapsed;
        host.emitFx({ type: 'TEXT_POP', x: actor.body.position.x, y: actor.body.position.y - 30, value: `起爆×${count}!`, color: '#F97316' });
        return true;
      }
    }

    if (actor.specialCooldown > 0 || host.elapsed - actor.ability.lastSpecialAt < cd * 0.85) {
      return false;
    }

    actor.specialCooldown = cd;
    actor.ability.lastSpecialAt = host.elapsed;
    actor.punchTimer = 0.28;

    const px = actor.body.position.x;
    const py = actor.body.position.y - 8;
    const dx = Math.cos(actor.aimAngle);
    const dy = Math.sin(actor.aimAngle);
    actor.facing = dx >= 0 ? 1 : -1;

    switch (actor.characterId) {
      case 'BLACK': {
        const group = host.projectiles.createDamageGroup(nextGroupSeq('fb'), 24);
        host.spawnAbilityProjectile(actor.id, 'FIREBALL', px + dx * 24, py + dy * 12, dx * 14.5, dy * 14.5 - 3.6 * host.gravityDir, 14, 18, 14, 2.2, {
          color: '#F97316',
          text: 'FIRE',
          meta: {
            fromCharacter: true,
            gravity: 0.28,
            heatsOnExplode: true,
            explosionRadius: 135,
            explosionDamage: 10,
            directDamage: 18,
            group,
            passesPortal: true,
          },
        });
        host.emitFx({ type: 'FIREBALL', x: px + dx * 24, y: py + dy * 12, color: '#F97316' });
        return true;
      }

      case 'GREEN': {
        const group = host.projectiles.createDamageGroup(nextGroupSeq('chd'), 15);
        this.bumpRhythmCombo(actor, host);
        const speedBoost = 1 + actor.ability.passiveStacks * 0.09;
        const offsets = [-0.26, 0, 0.26];
        const colors = ['#10B981', '#34D399', '#FDE047'];
        offsets.forEach((off, idx) => {
          const a = actor.aimAngle + off;
          host.spawnAbilityProjectile(actor.id, 'NOTE_SHOT', px + Math.cos(a) * 24, py + Math.sin(a) * 14, Math.cos(a) * 13.5 * speedBoost, Math.sin(a) * 13.5 * speedBoost, 11, 6, 6, 2.1, {
            color: colors[idx],
            maxHits: 1,
            meta: { fromCharacter: true, bouncesLeft: 2, bouncesCount: 0, noteVariant: (actor.ability.passiveStacks + idx) % 4, group, passesPortal: true },
          });
        });
        actor.ability.musicAnimTimer = 0.55;
        host.emitFx({ type: 'CHORD', x: px + dx * 20, y: py, color: '#34D399', value: actor.ability.passiveStacks });
        return true;
      }

      case 'RED': {
        const kickX = px + dx * 48;
        const kickY = py + dy * 28;
        Matter.Body.setVelocity(actor.body, { x: actor.body.velocity.x + dx * 6.5, y: actor.body.velocity.y - 1.5 * host.gravityDir });
        host.emitFx({ type: 'KICK', x: kickX, y: kickY, color: '#EF4444', value: 'KICK!' });
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
          const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
          if (dist(kickX, kickY, ox, oy) <= 68) {
            const dealt = host.applyDamage(other.id, 20, actor.id, dx * 18.5, dy * 8 - 7, true);
            if (dealt > 0) this.chargeFightingSpirit(actor, 28, host);
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed || w.grabbedBy === actor.id) continue;
          if (dist(kickX, kickY, w.body.position.x, w.body.position.y) <= 68 + Math.max(w.w, w.h) * 0.45) {
            const spd = w.sizeClass === 'SMALL' ? 25 : w.sizeClass === 'MEDIUM' ? 20 : 14.5;
            Matter.Body.setVelocity(w.body, { x: dx * spd, y: dy * spd - 3.5 * host.gravityDir });
            Matter.Body.setAngularVelocity(w.body, (dx >= 0 ? 1 : -1) * 0.22);
            w.markThrown(actor.id, 1.8);
            w.damage(18, actor.id);
            host.emitFx({ type: 'TEXT_POP', x: w.body.position.x, y: w.body.position.y - 20, value: '吹飛!', color: '#EF4444' });
          }
        }
        for (const v of host.getViruses()) {
          if (dist(kickX, kickY, v.x, v.y) <= 68 + v.radius) v.damage(22, actor.id);
        }
        return true;
      }

      case 'BLUE': {
        const aimX = px + dx * 240;
        const aimY = py + dy * 240;
        let best: AbilityWindowRef | null = null;
        let bestScore = Infinity;
        for (const w of host.getWindows()) {
          if (w.crashed) continue;
          const dSelf = dist(px, py, w.body.position.x, w.body.position.y);
          if (dSelf > 580) continue;
          const score = dist(aimX, aimY, w.body.position.x, w.body.position.y) * 0.7 + dSelf * 0.3;
          if (score < bestScore) {
            bestScore = score;
            best = w;
          }
        }
        if (best) {
          best.freeze(6.0);
          host.emitFx({ type: 'ICE_FREEZE', x: best.body.position.x, y: best.body.position.y, color: '#38BDF8', value: '凍結6秒!' });
        } else {
          host.emitFx({ type: 'ICE_FREEZE', x: px + dx * 90, y: py + dy * 40, color: '#38BDF8', value: '氷結波!' });
          for (const other of host.getActors()) {
            if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
            if (dist(px + dx * 90, py + dy * 40, other.body.position.x, other.body.position.y) < 120) {
              host.applySlowToPlayer(other.id, 3.0, 0.65, true);
              host.applyDamage(other.id, 8, actor.id, dx * 6, -3, false);
            }
          }
        }
        return true;
      }

      case 'YELLOW': {
        const hits: { id: string; x: number; y: number }[] = [];
        const visited = new Set<string>();
        let curX = px;
        let curY = py;
        const damages = [16, 12, 8];
        for (let step = 0; step < 3; step += 1) {
          let bestId: string | null = null;
          let bestX = 0;
          let bestY = 0;
          let bestD = step === 0 ? 440 : 280;
          for (const other of host.getActors()) {
            if (other.id === actor.id || !other.alive || visited.has(other.id) || host.isFriendly(actor.id, other.id)) continue;
            const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
            const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
            const d = dist(curX, curY, ox, oy);
            if (d < bestD) {
              bestD = d;
              bestId = other.id;
              bestX = ox;
              bestY = oy;
            }
          }
          if (!bestId) break;
          visited.add(bestId);
          hits.push({ id: bestId, x: bestX, y: bestY });
          const ang = Math.atan2(bestY - curY, bestX - curX);
          host.applyDamage(bestId, damages[step], actor.id, Math.cos(ang) * (9 - step * 1.5), -3, step === 0);
          this.chargeStaticGauge(actor, 20, host);
          curX = bestX;
          curY = bestY;
        }
        if (hits.length > 0) {
          host.spawnLightningArc(actor.id, [{ x: px, y: py }, ...hits.map((h) => ({ x: h.x, y: h.y }))], '#FACC15', 0.34);
          host.emitFx({ type: 'LIGHTNING', x: hits[0].x, y: hits[0].y, color: '#FACC15', value: `${hits.length}連鎖!` });
        } else {
          host.spawnLightningArc(actor.id, [{ x: px, y: py }, { x: px + dx * 220, y: py + dy * 220 }], '#FACC15', 0.24);
          host.emitFx({ type: 'LIGHTNING', x: px + dx * 120, y: py + dy * 80, color: '#FACC15' });
        }
        return true;
      }

      case 'PURPLE': {
        const ax = clamp(px + dx * 44, 52, WORLD_WIDTH - 52);
        const ay = clamp(py, 76, FLOOR_Y - 46);
        const bx = clamp(px + dx * 320, 60, WORLD_WIDTH - 60);
        const by = clamp(py + dy * 170, 76, FLOOR_Y - 46);
        host.spawnPortalPair(actor.id, ax, ay, bx, by, 8.0, '#A855F7');
        host.emitFx({ type: 'PORTAL_WARP', x: ax, y: ay, color: '#A855F7', value: 'ポータル設置' });
        return true;
      }

      case 'ORANGE': {
        // Place up to 3 remote bombs (can be detonated with R!)
        for (let i = 0; i < 3; i += 1) {
          const off = (i - 1) * 44;
          host.spawnSummon(
            actor.id,
            'REMOTE_BOMB',
            clamp(px + dx * (60 + i * 26) + off * 0.4, 36, WORLD_WIDTH - 36),
            clamp(py + 12, 60, FLOOR_Y - 18),
            20,
            20,
            15,
            22,
            '#F97316',
            actor.facing
          );
        }
        // Reset special CD short so player can press R again to detonate
        actor.specialCooldown = 0.6;
        host.emitFx({ type: 'TEXT_POP', x: px, y: py - 30, value: '爆弾設置(R起爆)', color: '#F97316' });
        return true;
      }

      case 'PINK': {
        // STRING HOOK: pull window or bind enemy max 1s
        let bestEnemy: AbilityActor | null = null;
        let bestWin: AbilityWindowRef | null = null;
        let bestD = 360;
        for (const o of host.getActors()) {
          if (o.id === actor.id || !o.alive || host.isFriendly(actor.id, o.id)) continue;
          const d = dist(px, py, o.body.position.x, o.body.position.y);
          if (d < bestD) {
            bestD = d;
            bestEnemy = o;
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed || w.grabbedBy) continue;
          const d = dist(px, py, w.body.position.x, w.body.position.y);
          if (d < bestD) {
            bestD = d;
            bestWin = w;
            bestEnemy = null;
          }
        }
        if (bestWin) {
          const a = Math.atan2(py - bestWin.body.position.y, px - bestWin.body.position.x);
          Matter.Body.setVelocity(bestWin.body, { x: Math.cos(a) * 18, y: Math.sin(a) * 14 - 4 });
          host.spawnTether(actor.id, px, py, bestWin.body.position.x, bestWin.body.position.y, '#EC4899', 0.55);
          host.emitFx({ type: 'TEXT_POP', x: bestWin.body.position.x, y: bestWin.body.position.y - 20, value: '牽引!', color: '#EC4899' });
        } else if (bestEnemy) {
          const a = Math.atan2(py - bestEnemy.body.position.y, px - bestEnemy.body.position.x);
          Matter.Body.setVelocity(bestEnemy.body, { x: Math.cos(a) * 14, y: Math.sin(a) * 10 - 3 });
          bestEnemy.ability.bindTimer = 1.0; // Max 1s bind
          host.spawnTether(actor.id, px, py, bestEnemy.body.position.x, bestEnemy.body.position.y, '#EC4899', 0.85);
          host.applyDamage(bestEnemy.id, 6, actor.id, Math.cos(a) * 6, -2, false);
        }
        return true;
      }

      case 'GRAY': {
        // MAGNET PULL: pull nearby metal/all windows toward Gray (never pull enemies directly!)
        let pulled = 0;
        for (const w of host.getWindows()) {
          if (w.crashed || (w.grabbedBy && w.grabbedBy !== actor.id)) continue;
          const d = dist(px, py, w.body.position.x, w.body.position.y);
          if (d < 460) {
            const mult = w.isMetal ? 1.35 : 0.75;
            const a = Math.atan2(py - w.body.position.y, px - w.body.position.x);
            Matter.Body.setVelocity(w.body, {
              x: w.body.velocity.x + Math.cos(a) * 12 * mult,
              y: w.body.velocity.y + Math.sin(a) * 10 * mult - 2.5,
            });
            pulled += 1;
          }
        }
        host.emitFx({ type: 'SONIC', x: px, y: py, color: '#94A3B8', size: 1.5 });
        host.emitFx({ type: 'TEXT_POP', x: px, y: py - 30, value: `磁力吸引(${pulled})`, color: '#CBD5E1' });
        return true;
      }

      case 'MAGENTA': {
        // GLITCH STEP: safe short-distance teleport
        let tx = clamp(px + dx * 210, 48, WORLD_WIDTH - 48);
        let ty = clamp(py + dy * 140, 68, FLOOR_Y - 38);
        // Push out if overlapping a window
        for (const w of host.getWindows()) {
          if (!w.crashed && Math.abs(tx - w.body.position.x) < w.w / 2 + 20 && Math.abs(ty - w.body.position.y) < w.h / 2 + 30) {
            ty = Math.max(68, w.body.position.y - w.h / 2 - 42);
          }
        }
        host.spawnSummon(actor.id, 'AFTERIMAGE', px, py, 28, 60, 1, 2.2, '#D946EF', actor.facing);
        Matter.Body.setPosition(actor.body, { x: tx, y: ty });
        Matter.Body.setVelocity(actor.body, { x: dx * 3, y: -2 });
        host.emitFx({ type: 'PORTAL_WARP', x: tx, y: ty, color: '#D946EF', value: 'GLITCH!' });
        return true;
      }

      case 'NAVY':
        actor.ability.stealthTimer = 4.0;
        host.emitFx({ type: 'TEXT_POP', x: px, y: py - 32, value: 'STEALTH 4秒', color: '#60A5FA' });
        return true;

      case 'WHITE': {
        const existing = host.getSummons(actor.id, 'CLONE');
        if (existing.length < 2) {
          const hp = 20;
          host.spawnSummon(
            actor.id,
            'CLONE',
            clamp(px + actor.facing * 52, 42, WORLD_WIDTH - 42),
            clamp(py, 70, FLOOR_Y - 36),
            26,
            58,
            hp,
            18,
            '#F8FAFC',
            actor.facing
          );
          host.emitFx({ type: 'TEXT_POP', x: px, y: py - 32, value: '分身生成!', color: '#F8FAFC' });
        }
        return true;
      }

      case 'LIME':
        host.spawnZone(actor.id, 'STICKY_SLIME', clamp(px + dx * 120, 60, WORLD_WIDTH - 60), Math.min(FLOOR_Y - 12, py + 24), 105, 7.0, '#84CC16');
        for (const w of host.getWindows()) {
          if (!w.crashed && dist(px + dx * 120, py + 24, w.body.position.x, w.body.position.y) < 160) {
            w.stick(7.0);
          }
        }
        host.emitFx({ type: 'TEXT_POP', x: px + dx * 100, y: py - 10, value: '粘着!', color: '#A3E635' });
        return true;

      case 'CYAN':
        actor.ability.bubbleShieldHp = 45;
        actor.ability.bubbleShieldTimer = 4.0;
        host.emitFx({ type: 'HEAL', x: px, y: py - 24, value: 'バリア45!', color: '#22D3EE' });
        return true;

      case 'BROWN': {
        const sx = clamp(px + dx * 85, 50, WORLD_WIDTH - 50);
        const sy = FLOOR_Y - 56;
        host.spawnSummon(actor.id, 'STONE_PILLAR', sx, sy, 48, 112, 95, 11, '#92400E', actor.facing);
        host.emitFx({ type: 'GROUND_SMASH', x: sx, y: FLOOR_Y - 16, color: '#D97706', size: 0.9, value: '岩柱!' });
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          if (Math.abs(other.body.position.x - sx) < 42 && other.body.position.y > FLOOR_Y - 130) {
            host.applyDamage(other.id, 10, actor.id, (other.body.position.x >= sx ? 1 : -1) * 5, -13, false);
          }
        }
        return true;
      }

      case 'SILVER':
        actor.ability.counterReflectTimer = 0.7;
        host.emitFx({ type: 'REFLECT', x: px + actor.facing * 20, y: py, color: '#E2E8F0' });
        host.emitFx({ type: 'TEXT_POP', x: px, y: py - 32, value: '反射構え!', color: '#E2E8F0' });
        return true;

      case 'TEAL': {
        const bonusHp = Math.round(30 * 1.2); // ENGINEER passive: +20% HP
        host.spawnSummon(
          actor.id,
          'TURRET',
          clamp(px + actor.facing * 52, 46, WORLD_WIDTH - 46),
          clamp(py + 12, 60, FLOOR_Y - 22),
          32,
          32,
          bonusHp,
          20,
          '#14B8A6',
          actor.facing
        );
        host.emitFx({ type: 'TEXT_POP', x: px + actor.facing * 52, y: py - 18, value: 'タレット!', color: '#2DD4BF' });
        return true;
      }

      case 'GOLD':
        host.spawnZone(actor.id, 'TIME_SLOW', clamp(px + dx * 150, 80, WORLD_WIDTH - 80), clamp(py, 90, FLOOR_Y - 40), 150, 3.0, '#F59E0B');
        host.emitFx({ type: 'SONIC', x: px + dx * 150, y: py, color: '#F59E0B', size: 1.6 });
        host.emitFx({ type: 'TEXT_POP', x: px + dx * 150, y: py - 24, value: 'TIME SLOW', color: '#FBBF24' });
        return true;
    }
  }

  public performChargeRelease(actor: AbilityActor, host: AbilityHost, rawRatio: number): boolean {
    if (!actor.alive || actor.ragdollTorsoPos) return false;
    const ratio = clamp(rawRatio, 0.2, 1.0);
    if (host.elapsed - actor.ability.lastChargeAt < 0.45) return false;
    actor.ability.lastChargeAt = host.elapsed;
    actor.punchTimer = 0.32;
    if (actor.ability.stealthTimer > 0) actor.ability.stealthTimer = 0;

    const px = actor.body.position.x;
    const py = actor.body.position.y - 8;
    const dx = Math.cos(actor.aimAngle);
    const dy = Math.sin(actor.aimAngle);
    actor.facing = dx >= 0 ? 1 : -1;

    switch (actor.characterId) {
      case 'BLACK': {
        const dmg = Math.round(10 + 15 * ratio);
        const width = 10 + 14 * ratio;
        this.fireBeam(actor, host, px + dx * 20, py + dy * 12, dx, dy, 880, dmg, 2, width, '#FFFFFF', '#F97316', 1);
        Matter.Body.setVelocity(actor.body, { x: actor.body.velocity.x - dx * (5 + 6 * ratio), y: actor.body.velocity.y - dy * (2.5 + 3 * ratio) });
        return true;
      }

      case 'GREEN': {
        const dmg = Math.round(8 + 12 * ratio);
        this.bumpRhythmCombo(actor, host);
        actor.ability.musicAnimTimer = 0.65;
        host.spawnAbilityProjectile(actor.id, 'SOUND_WAVE', px + dx * 28, py + dy * 14, dx * 15.5, dy * 15.5, Math.round(24 + 18 * ratio), dmg, 12 + 9 * ratio, 0.95, {
          color: '#34D399',
          maxHits: 4,
          meta: { fromCharacter: true, vibratesWindows: true, chargeRatio: ratio, passesPortal: true },
        });
        host.emitFx({ type: 'SONIC', x: px + dx * 24, y: py, color: '#34D399', size: 0.9 + ratio * 0.6 });
        return true;
      }

      case 'RED': {
        const dmg = Math.round(10 + 12 * ratio);
        const rad = 110 + 75 * ratio;
        host.emitFx({ type: 'GROUND_SMASH', x: px, y: py + 24, color: '#EF4444', size: rad / 130, value: '強打!' });
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
          const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
          const d = dist(px, py + 20, ox, oy);
          if (d <= rad) {
            const ang = Math.atan2(oy - (py + 20), ox - px);
            const dealt = host.applyDamage(other.id, Math.max(8, Math.round(dmg * (0.55 + (1 - d / rad) * 0.45))), actor.id, Math.cos(ang) * (10 + 8 * ratio), -10 - 6 * ratio, true);
            if (dealt > 0) this.chargeFightingSpirit(actor, 24, host);
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed) continue;
          const d = dist(px, py + 20, w.body.position.x, w.body.position.y);
          if (d <= rad + 45) {
            const fall = Math.max(0.35, 1 - d / (rad + 45));
            const dir = w.body.position.x >= px ? 1 : -1;
            Matter.Body.setVelocity(w.body, { x: w.body.velocity.x + dir * (9 + 8 * ratio) * fall, y: w.body.velocity.y - (11 + 7 * ratio) * fall });
            w.damage(Math.round(dmg * 1.15 * fall), actor.id);
          }
        }
        return true;
      }

      case 'BLUE': {
        const wx = clamp(px + dx * 74, 50, WORLD_WIDTH - 50);
        const wy = clamp(py + dy * 10, 80, FLOOR_Y - 58);
        host.spawnIceWall(actor.id, wx, wy, 26, Math.round(88 + 38 * ratio), 50, 9.0 + 4.0 * ratio);
        host.emitFx({ type: 'ICE_WALL', x: wx, y: wy, color: '#38BDF8', value: '氷壁生成' });
        return true;
      }

      case 'YELLOW': {
        const dmg = Math.round(8 + 12 * ratio);
        const rad = 125 + 85 * ratio;
        host.emitFx({ type: 'OVERCHARGE', x: px, y: py, color: '#FACC15', size: rad / 130, value: 'OVERCHARGE!' });
        for (const other of host.getActors()) {
          if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
          const d = dist(px, py, other.body.position.x, other.body.position.y);
          if (d <= rad) {
            const ang = Math.atan2(other.body.position.y - py, other.body.position.x - px);
            host.applyDamage(other.id, Math.max(6, Math.round(dmg * (0.5 + 0.5 * (1 - d / rad)))), actor.id, Math.cos(ang) * (12 + 7 * ratio), -5, ratio > 0.45);
            this.chargeStaticGauge(actor, 22, host);
          }
        }
        for (const w of host.getWindows()) {
          if (w.crashed) continue;
          if (dist(px, py, w.body.position.x, w.body.position.y) <= rad + 50) {
            w.disable(4.0 + 2.0 * ratio);
            w.damage(Math.round(dmg * 0.7), actor.id);
          }
        }
        return true;
      }

      case 'PURPLE': {
        const dmg = Math.round(8 + 10 * ratio);
        host.spawnAbilityProjectile(actor.id, 'SPACE_BURST', px + dx * 28, py + dy * 14, dx * 15, dy * 15, Math.round(28 + 18 * ratio), dmg, 13 + 8 * ratio, 0.75, {
          color: '#C084FC',
          maxHits: 5,
          meta: { fromCharacter: true, vibratesWindows: true, chargeRatio: ratio, passesPortal: true },
        });
        host.emitFx({ type: 'SPACE_BURST', x: px + dx * 28, y: py, color: '#C084FC', size: 0.8 + ratio * 0.6 });
        return true;
      }

      case 'ORANGE': {
        const dmg = Math.round(10 + 14 * ratio);
        host.explodeAt(px + dx * 44, py + dy * 16, 130 + 50 * ratio, dmg, 14 + 8 * ratio, actor.id, '#F97316', false);
        return true;
      }

      case 'PINK': {
        const nx = clamp(px + dx * 130, 80, WORLD_WIDTH - 80);
        const ny = clamp(py + dy * 60, 80, FLOOR_Y - 40);
        host.spawnZone(actor.id, 'STRING_NET', nx, ny, 90 + 45 * ratio, 5.0, '#EC4899');
        host.emitFx({ type: 'TEXT_POP', x: nx, y: ny - 24, value: '糸ネット展開', color: '#F9A8D4' });
        return true;
      }

      case 'GRAY': {
        // MAGNETIC REPULSE: launch nearby windows outward at high speed!
        for (const w of host.getWindows()) {
          if (w.crashed || w.grabbedBy) continue;
          const d = dist(px, py, w.body.position.x, w.body.position.y);
          if (d < 360) {
            const a = Math.atan2(w.body.position.y - py, w.body.position.x - px);
            const spd = (w.isMetal ? 24 : 16) * (0.7 + ratio * 0.5);
            Matter.Body.setVelocity(w.body, { x: Math.cos(a) * spd, y: Math.sin(a) * spd - 3 });
            w.markThrown(actor.id, 1.8);
          }
        }
        host.emitFx({ type: 'EXPLOSION', x: px, y: py, color: '#94A3B8', size: 1.3 });
        return true;
      }

      case 'MAGENTA': {
        const avail = host.getWindows().filter((w) => !w.crashed && w.mass < 25 && !w.grabbedBy);
        if (avail.length >= 2) {
          avail.sort((a, b) => dist(px, py, a.body.position.x, a.body.position.y) - dist(px, py, b.body.position.x, b.body.position.y));
          host.swapTwoWindows(actor.id, avail[0], avail[1]);
        }
        return true;
      }

      case 'NAVY': {
        // SHADOW DASH: high-speed lunge stopping on walls/windows
        const dmg = Math.round(10 + 10 * ratio);
        let curX = px;
        let curY = py;
        const maxDist = 180 + 120 * ratio;
        let stopDist = maxDist;
        for (const w of host.getWindows()) {
          if (w.crashed) continue;
          const t = rayCircleHit(px, py, dx, dy, maxDist, w.body.position.x, w.body.position.y, Math.max(w.w, w.h) * 0.45);
          if (t !== null && t < stopDist) stopDist = Math.max(0, t - 26);
        }
        curX = clamp(px + dx * stopDist, 36, WORLD_WIDTH - 36);
        curY = clamp(py + dy * stopDist, 64, FLOOR_Y - 36);
        for (const o of host.getActors()) {
          if (o.id === actor.id || !o.alive || host.isFriendly(actor.id, o.id)) continue;
          if (rayCircleHit(px, py, dx, dy, stopDist + 22, o.body.position.x, o.body.position.y, 32) !== null) {
            host.applyDamage(o.id, dmg, actor.id, dx * 13, -4, ratio > 0.5);
          }
        }
        Matter.Body.setPosition(actor.body, { x: curX, y: curY });
        host.emitFx({ type: 'KICK', x: curX, y: curY, color: '#60A5FA', value: 'SHADOW!' });
        return true;
      }

      case 'WHITE': {
        // CLONE ASSAULT: self + clones attack forward with combined cap 24
        const group = host.projectiles.createDamageGroup(nextGroupSeq('ca'), 24);
        const dmg = Math.round(9 + 9 * ratio);
        host.spawnAbilityProjectile(actor.id, 'LIGHT_SHOT', px + dx * 26, py + dy * 12, dx * 17, dy * 17, 14, dmg, 12, 1.0, {
          color: '#FFFFFF',
          meta: { fromCharacter: true, group, passesPortal: true },
        });
        for (const c of host.getSummons(actor.id, 'CLONE')) {
          host.spawnAbilityProjectile(actor.id, 'LIGHT_SHOT', c.x, c.y, dx * 16, dy * 16, 11, Math.round(dmg * 0.45), 8, 1.0, {
            color: '#BAE6FD',
            meta: { fromCharacter: true, group, passesPortal: true },
          });
        }
        host.emitFx({ type: 'TEXT_POP', x: px, y: py - 32, value: '同時突撃!', color: '#FFFFFF' });
        return true;
      }

      case 'LIME': {
        const dmg = Math.round(9 + 11 * ratio);
        host.spawnAbilityProjectile(actor.id, 'GIANT_SLIME', px + dx * 28, py + dy * 10, dx * 12.5, dy * 12.5 - 3.2 * host.gravityDir, Math.round(20 + 12 * ratio), dmg, 10, 2.0, {
          color: '#84CC16',
          meta: { fromCharacter: true, gravity: 0.22, appliesSlow: true, sticksWindow: true, passesPortal: false },
        });
        return true;
      }

      case 'CYAN': {
        const rx = clamp(px + dx * 68, 48, WORLD_WIDTH - 48);
        const ry = clamp(py, 72, FLOOR_Y - 56);
        host.spawnSummon(actor.id, 'REFLECT_WALL', rx, ry, 22, 108, 60, 5.0, '#22D3EE', actor.facing);
        host.emitFx({ type: 'TEXT_POP', x: rx, y: ry - 48, value: '反射壁!', color: '#67E8F9' });
        return true;
      }

      case 'BROWN': {
        const dmg = Math.round(12 + 13 * ratio);
        const mx = clamp(px + dx * 220, 60, WORLD_WIDTH - 60);
        host.spawnAbilityProjectile(actor.id, 'METEOR_ROCK', mx, 60, dx * 1.5, 11.5 * host.gravityDir, Math.round(22 + 14 * ratio), dmg, 16, 2.2, {
          color: '#92400E',
          meta: { fromCharacter: true, gravity: 0.35, explodesOnImpact: true, explosionRadius: 115, explosionDamage: dmg },
        });
        host.emitFx({ type: 'TEXT_POP', x: mx, y: 90, value: '隕石岩!', color: '#D97706' });
        return true;
      }

      case 'SILVER': {
        const mx = clamp(px + dx * 64, 48, WORLD_WIDTH - 48);
        const my = clamp(py, 72, FLOOR_Y - 54);
        host.spawnSummon(actor.id, 'MIRROR_WALL', mx, my, 18, 104, 50, 8.0, '#E2E8F0', actor.facing);
        host.emitFx({ type: 'TEXT_POP', x: mx, y: my - 48, value: '鏡壁!', color: '#FFFFFF' });
        return true;
      }

      case 'TEAL': {
        // Pull free/own windows nearby into a defensive formation in front of TEAL (never steal held enemy windows)
        const targetX = clamp(px + actor.facing * 88, 60, WORLD_WIDTH - 60);
        let moved = 0;
        for (const w of host.getWindows()) {
          if (w.crashed || (w.grabbedBy && w.grabbedBy !== actor.id)) continue;
          if (w.ownerId && w.ownerId !== actor.id) continue;
          if (dist(px, py, w.body.position.x, w.body.position.y) < 340 && moved < 3) {
            const ty = clamp(FLOOR_Y - w.h / 2 - moved * (w.h * 0.72), 80, FLOOR_Y - 40);
            Matter.Body.setPosition(w.body, { x: targetX, y: ty });
            Matter.Body.setVelocity(w.body, { x: 0, y: 0 });
            Matter.Body.setAngle(w.body, 0);
            w.repair(25);
            moved += 1;
          }
        }
        host.emitFx({ type: 'TEXT_POP', x: targetX, y: py - 32, value: `要塞化(${moved})`, color: '#2DD4BF' });
        return true;
      }

      case 'GOLD': {
        const sample = host.status.getRewindPoint(actor.ability, host.elapsed, 3.0);
        if (sample) {
          host.emitFx({ type: 'PORTAL_WARP', x: px, y: py, color: '#F59E0B', value: '巻戻し!' });
          let rx = clamp(sample.x, 42, WORLD_WIDTH - 42);
          let ry = clamp(sample.y, 64, FLOOR_Y - 38);
          for (const w of host.getWindows()) {
            if (!w.crashed && Math.abs(rx - w.body.position.x) < w.w / 2 + 20 && Math.abs(ry - w.body.position.y) < w.h / 2 + 30) {
              ry = Math.max(64, w.body.position.y - w.h / 2 - 42);
            }
          }
          Matter.Body.setPosition(actor.body, { x: rx, y: ry });
          Matter.Body.setVelocity(actor.body, { x: clamp(sample.vx, -16, 16), y: clamp(sample.vy, -14, 14) });
        }
        return true;
      }
    }
  }

  private fireBeam(
    actor: AbilityActor,
    host: AbilityHost,
    sx: number,
    sy: number,
    dx: number,
    dy: number,
    maxLen: number,
    baseDmg: number,
    maxWindowPierce: number,
    width: number,
    color: string,
    accentColor: string,
    isCharge: number
  ) {
    let piercedWindows = 0;
    let stopDist = maxLen;
    let currentDmg = baseDmg;

    const windowsByDist = host
      .getWindows()
      .filter((w) => !w.crashed && w.grabbedBy !== actor.id)
      .map((w) => ({ w, t: rayCircleHit(sx, sy, dx, dy, maxLen, w.body.position.x, w.body.position.y, Math.max(w.w, w.h) * 0.48) }))
      .filter((x): x is { w: AbilityWindowRef; t: number } => x.t !== null)
      .sort((a, b) => a.t - b.t);

    for (const hit of windowsByDist) {
      if (hit.t > stopDist) break;
      hit.w.damage(Math.round(currentDmg * 0.85), actor.id);
      Matter.Body.setVelocity(hit.w.body, { x: hit.w.body.velocity.x + dx * (isCharge ? 6 : 3), y: hit.w.body.velocity.y + dy * 2 - 1 });
      const canPierce = piercedWindows < maxWindowPierce && (isCharge ? true : hit.w.sizeClass === 'SMALL');
      if (canPierce) {
        piercedWindows += 1;
        currentDmg = Math.max(4, Math.round(currentDmg * 0.72));
      } else {
        stopDist = hit.t;
        break;
      }
    }

    for (const other of host.getActors()) {
      if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
      const ox = other.ragdollTorsoPos ? other.ragdollTorsoPos.x : other.body.position.x;
      const oy = other.ragdollTorsoPos ? other.ragdollTorsoPos.y : other.body.position.y;
      const t = rayCircleHit(sx, sy, dx, dy, stopDist, ox, oy, 26 + width * 0.4);
      if (t !== null) {
        const passed = windowsByDist.filter((w) => w.t < t).length;
        const finalDmg = Math.max(5, Math.round(baseDmg * Math.pow(0.74, passed)));
        host.applyDamage(other.id, finalDmg, actor.id, dx * (isCharge ? 14 : 7.5), dy * 4 - 2, isCharge === 1 && finalDmg >= 16);
      }
    }

    for (const v of host.getViruses()) {
      if (rayCircleHit(sx, sy, dx, dy, stopDist, v.x, v.y, v.radius + width * 0.4) !== null) v.damage(currentDmg, actor.id);
    }

    host.spawnBeam(actor.id, sx, sy, clamp(sx + dx * stopDist, 10, WORLD_WIDTH - 10), clamp(sy + dy * stopDist, 10, FLOOR_Y - 4), width, color, accentColor, isCharge ? 0.28 : 0.16);
    host.emitFx({ type: 'BEAM', x: sx + dx * 40, y: sy + dy * 40, color: accentColor, size: isCharge ? 1.5 : 1 });
  }

  private fireNoteShot(actor: AbilityActor, host: AbilityHost, sx: number, sy: number, dx: number, dy: number) {
    this.bumpRhythmCombo(actor, host);
    const stacks = actor.ability.passiveStacks;
    const speedBoost = 1 + stacks * 0.1;
    const noteColors = ['#10B981', '#34D399', '#FDE047', '#38BDF8'];
    const variant = (Math.floor(host.elapsed * 3) + stacks) % 4;
    actor.ability.musicAnimTimer = 0.4;
    host.spawnAbilityProjectile(actor.id, 'NOTE_SHOT', sx, sy, dx * 13 * speedBoost, dy * 13 * speedBoost, 11, 7, 6.5, 2.2, {
      color: noteColors[variant],
      maxHits: 1,
      meta: { fromCharacter: true, bouncesLeft: 2, bouncesCount: 0, noteVariant: variant, passesPortal: true },
    });
    host.emitFx({ type: 'NOTE', x: sx, y: sy, color: noteColors[variant], value: stacks });
  }

  private bumpRhythmCombo(actor: AbilityActor, host: AbilityHost) {
    actor.ability.passiveStacks = Math.min(5, actor.ability.passiveStacks + 1);
    actor.ability.passiveGauge = Math.round((actor.ability.passiveStacks / 5) * 100);
    actor.ability.passiveTimer = 3.6;
  }

  private performRushPunch(actor: AbilityActor, host: AbilityHost, px: number, py: number, dx: number, dy: number) {
    const step = actor.ability.comboStep;
    const empowered = actor.ability.passiveReady;
    const isFinisher = step === 2;
    actor.ability.comboStep = (step + 1) % 3;
    actor.ability.comboResetTimer = 1.15;

    Matter.Body.setVelocity(actor.body, { x: actor.body.velocity.x * 0.3 + dx * (isFinisher ? 8.5 : 5.2), y: actor.body.velocity.y });
    let baseDmg = isFinisher ? 9 : 6;
    let knock = isFinisher ? 15.5 : 6.5;
    if (empowered) {
      baseDmg = Math.round(baseDmg * 1.8);
      knock *= 1.3;
      actor.ability.passiveReady = false;
      actor.ability.passiveGauge = 0;
    }

    const hitX = px + dx * 42;
    const hitY = py + dy * 24;
    let hitSomething = false;
    for (const other of host.getActors()) {
      if (other.id === actor.id || !other.alive || host.isFriendly(actor.id, other.id)) continue;
      if (dist(hitX, hitY, other.body.position.x, other.body.position.y) <= 58) {
        if (host.applyDamage(other.id, baseDmg, actor.id, dx * knock, isFinisher ? -6.5 : -2.5, isFinisher || empowered) > 0) hitSomething = true;
      }
    }
    for (const w of host.getWindows()) {
      if (w.crashed || w.grabbedBy === actor.id) continue;
      if (dist(hitX, hitY, w.body.position.x, w.body.position.y) <= 56 + Math.max(w.w, w.h) * 0.38) {
        Matter.Body.setVelocity(w.body, { x: w.body.velocity.x + dx * (isFinisher ? 11 : 5), y: w.body.velocity.y - 2.2 });
        w.damage(baseDmg * 1.1, actor.id);
        hitSomething = true;
      }
    }
    if (hitSomething && !empowered) this.chargeFightingSpirit(actor, isFinisher ? 34 : 22, host);
    host.emitFx({ type: 'PUNCH_ARC', x: hitX, y: hitY, color: empowered ? '#FDE047' : '#EF4444', size: isFinisher ? 1.5 : 1, value: empowered ? '闘志!' : isFinisher ? '3段!' : undefined });
  }

  public chargeFightingSpirit(actor: AbilityActor, amount: number, host: AbilityHost) {
    if (actor.characterId !== 'RED' || actor.ability.passiveReady) return;
    actor.ability.passiveGauge = Math.min(100, actor.ability.passiveGauge + amount);
    actor.ability.passiveTimer = 3.5;
    if (actor.ability.passiveGauge >= 100) {
      actor.ability.passiveReady = true;
      host.emitFx({ type: 'TEXT_POP', x: actor.body.position.x, y: actor.body.position.y - 34, value: '闘志MAX!', color: '#FDE047' });
    }
  }

  public chargeStaticGauge(actor: AbilityActor, amount: number, host: AbilityHost) {
    if (actor.characterId !== 'YELLOW' || actor.ability.passiveReady) return;
    actor.ability.passiveGauge = Math.min(100, actor.ability.passiveGauge + amount);
    if (actor.ability.passiveGauge >= 100) {
      actor.ability.passiveReady = true;
      host.emitFx({ type: 'TEXT_POP', x: actor.body.position.x, y: actor.body.position.y - 34, value: '帯電MAX!', color: '#FACC15' });
    }
  }

  public chargeReflectionEnergy(actor: AbilityActor, amount: number, host: AbilityHost) {
    if (actor.characterId !== 'SILVER' || actor.ability.passiveReady) return;
    actor.ability.passiveGauge = Math.min(100, actor.ability.passiveGauge + amount);
    if (actor.ability.passiveGauge >= 100) {
      actor.ability.passiveReady = true;
      host.emitFx({ type: 'TEXT_POP', x: actor.body.position.x, y: actor.body.position.y - 34, value: '反射MAX!', color: '#FFFFFF' });
    }
  }
}
