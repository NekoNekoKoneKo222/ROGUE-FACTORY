import { ProjectileSnapshot } from '../types';

export interface ProjectileDamageGroup {
  groupId: string;
  maxDamagePerTarget: number;
  damageByTarget: Map<string, number>;
}

export interface ExtendedProjectileMeta {
  bouncesLeft?: number;
  bouncesCount?: number;
  noteVariant?: number;
  chargeRatio?: number;
  appliesSlow?: boolean;
  appliesChill?: boolean;
  appliesHeatWindow?: boolean;
  heatsOnExplode?: boolean;
  vibratesWindows?: boolean;
  pushOnlyWindows?: boolean;
  group?: ProjectileDamageGroup;
  gravity?: number;
  passesPortal?: boolean;
  portalCooldown?: number;
  explosionRadius?: number;
  explosionDamage?: number;
  directDamage?: number;
  empowered?: boolean;
  grantsStaticOnHit?: boolean;
  fromCharacter?: boolean;
  // New 12 characters
  glitchAmp?: number;
  glitchFreq?: number;
  glitchPhase?: number;
  sticksWindow?: boolean;
  repairsOwnedWindow?: boolean;
  timeSlowed?: boolean;
  explodesOnImpact?: boolean;
}

export class ProjectileManager {
  public createDamageGroup(groupId: string, maxDamagePerTarget: number): ProjectileDamageGroup {
    return {
      groupId,
      maxDamagePerTarget,
      damageByTarget: new Map<string, number>(),
    };
  }

  public clampGroupDamage(group: ProjectileDamageGroup | undefined, targetId: string, rawDamage: number): number {
    if (!group) return rawDamage;
    const dealt = group.damageByTarget.get(targetId) ?? 0;
    const remaining = Math.max(0, group.maxDamagePerTarget - dealt);
    const applied = Math.min(rawDamage, remaining);
    if (applied > 0) {
      group.damageByTarget.set(targetId, dealt + applied);
    }
    return applied;
  }

  public isCharacterProjectile(kind: ProjectileSnapshot['kind']): boolean {
    return (
      kind === 'FIREBALL' ||
      kind === 'NOTE_SHOT' ||
      kind === 'SOUND_WAVE' ||
      kind === 'ICE_SHOT' ||
      kind === 'SPARK_SHOT' ||
      kind === 'VOID_BULLET' ||
      kind === 'SPACE_BURST' ||
      kind === 'BOMB_THROW' ||
      kind === 'STRING_WHIP' ||
      kind === 'METAL_SHOT' ||
      kind === 'GLITCH_BULLET' ||
      kind === 'SHADOW_KNIFE' ||
      kind === 'LIGHT_SHOT' ||
      kind === 'SLIME_SHOT' ||
      kind === 'GIANT_SLIME' ||
      kind === 'BARRIER_SHOT' ||
      kind === 'METEOR_ROCK' ||
      kind === 'MIRROR_SHARD' ||
      kind === 'TOOL_SHOT' ||
      kind === 'CLOCK_NEEDLE' ||
      kind === 'TURRET_SHOT' ||
      kind === 'ICON_THROW'
    );
  }
}
