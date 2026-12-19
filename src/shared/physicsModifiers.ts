import type { BonelessMode, PaintInk, WeightMode } from './types.ts';

export interface Vec2 {
  x: number;
  y: number;
}

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

export function normalizeVec(x: number, y: number, fallbackX = 0, fallbackY = 1): Vec2 {
  const len = Math.hypot(x, y);
  if (!Number.isFinite(len) || len < 1e-5) return { x: fallbackX, y: fallbackY };
  return { x: x / len, y: y / len };
}

// 1. ColorAwakeningManager
export const ColorAwakeningManager = {
  tier(colorLevel: number, overcolor = false): 0 | 1 | 2 | 3 | 4 {
    if (overcolor || colorLevel >= 100) return 4;
    if (colorLevel >= 75) return 3;
    if (colorLevel >= 50) return 2;
    if (colorLevel >= 25) return 1;
    return 0;
  },
  has25(colorLevel: number, overcolor = false): boolean {
    return overcolor || colorLevel >= 25;
  },
  has50(colorLevel: number, overcolor = false): boolean {
    return overcolor || colorLevel >= 50;
  },
  has75(colorLevel: number, overcolor = false): boolean {
    return overcolor || colorLevel >= 75;
  },
  has100(colorLevel: number, overcolor = false): boolean {
    return overcolor || colorLevel >= 100;
  },
  availablePaintInks(colorLevel: number, overcolor = false): PaintInk[] {
    const inks: PaintInk[] = ['GRAY'];
    if (overcolor || colorLevel >= 25) inks.push('RED', 'BLUE');
    if (overcolor || colorLevel >= 50) inks.push('YELLOW', 'GREEN');
    if (overcolor || colorLevel >= 75) inks.push('PURPLE');
    if (overcolor || colorLevel >= 100) {
      inks.push('MIX_BOUNCE', 'MIX_SLIP_PULL', 'MIX_DELAY_BOUNCE', 'MIX_CYCLE');
    }
    return inks;
  },
  paintColor(ink: PaintInk, timeSec = 0): string {
    switch (ink) {
      case 'GRAY':
        return '#71717A';
      case 'RED':
        return '#DC2626';
      case 'BLUE':
        return '#0EA5E9';
      case 'YELLOW':
        return '#EAB308';
      case 'GREEN':
        return '#16A34A';
      case 'PURPLE':
        return '#7C3AED';
      case 'MIX_BOUNCE':
        return '#F97316';
      case 'MIX_SLIP_PULL':
        return '#4F46E5';
      case 'MIX_DELAY_BOUNCE':
        return '#84CC16';
      case 'MIX_CYCLE': {
        const colors = ['#DC2626', '#0EA5E9', '#EAB308', '#16A34A', '#7C3AED'];
        return colors[Math.floor(timeSec * 1.4) % colors.length];
      }
    }
  },
};

// 2. GravityModifier — priority-based single final gravity vector per fighter
export interface GravitySource {
  priority: number; // higher wins
  gx: number;
  gy: number;
  strength: number; // relative to world scale (~1.05)
}

export const GRAVITY_PRIORITY = {
  WORLD: 10,
  GRAVITY_WEAPON: 30,
  SUCTION: 50,
  GRAVITY_WAVE_100: 70,
  LAB_OVERRIDE: 90,
  TIME_FREEZE: 100,
} as const;

export const GravityModifier = {
  resolve(sources: GravitySource[]): { gx: number; gy: number; strength: number } {
    if (sources.length === 0) return { gx: 0, gy: 1, strength: 1.05 };
    let best = sources[0];
    for (let i = 1; i < sources.length; i += 1) {
      if (sources[i].priority >= best.priority) best = sources[i];
    }
    const n = normalizeVec(best.gx, best.gy, 0, 1);
    return { gx: n.x, gy: n.y, strength: clampNum(best.strength, 0, 2.2) };
  },
};

// 3. MassModifier — consistent density/inertia scaling with bounds
export const MassModifier = {
  MIN_SCALE: 0.1,
  MAX_SCALE: 5.0,
  scaleForMode(mode: WeightMode, fineStep = false): number {
    if (mode === 'LIGHT') return fineStep ? 0.25 : 0.1;
    if (mode === 'HEAVY') return fineStep ? 3.2 : 5.0;
    return 1.0;
  },
  combine(scales: number[]): number {
    let prod = 1;
    for (const s of scales) {
      if (Number.isFinite(s) && s > 0) prod *= s;
    }
    return clampNum(prod, MassModifier.MIN_SCALE, MassModifier.MAX_SCALE);
  },
};

// 4. FrictionModifier — stacks ICE + PAINT + Anomaly cleanly with hard floor/ceiling
export const FrictionModifier = {
  MIN_FRICTION: 0.008,
  MAX_FRICTION: 1.2,
  resolve(base: number, factors: number[]): number {
    let f = base;
    for (const mul of factors) {
      if (Number.isFinite(mul) && mul >= 0) f *= mul;
    }
    return clampNum(f, FrictionModifier.MIN_FRICTION, FrictionModifier.MAX_FRICTION);
  },
};

// 5. RestitutionModifier — stacks RUBBER + PAINT + SUPER_BOUNCE with velocity cap
export const RestitutionModifier = {
  MIN_REST: 0.05,
  MAX_REST: 1.02,
  MAX_BOUNCE_SPEED: 26,
  resolve(base: number, additive: number): number {
    return clampNum(base + additive, RestitutionModifier.MIN_REST, RestitutionModifier.MAX_REST);
  },
};

// 6. JointModifier — resolves BONELESS, STATUE, WHEEL, NO_BONES posture stiffness
export interface JointProfile {
  postureMul: number;
  kbAbsorption: number;
  armMul: number;
  legMul: number;
  locked: boolean;
}

export const JointModifier = {
  resolve(opts: {
    bonelessMode: BonelessMode;
    statueActive: boolean;
    wheelOn: boolean;
    noBones: boolean;
    has75: boolean;
  }): JointProfile {
    if (opts.statueActive) {
      return { postureMul: 0, kbAbsorption: 0.28, armMul: 0, legMul: 0, locked: true };
    }
    if (opts.noBones) {
      return { postureMul: 0.28, kbAbsorption: 0.72, armMul: 0.4, legMul: 0.4, locked: false };
    }
    if (opts.wheelOn) {
      return { postureMul: 0.55, kbAbsorption: 0.85, armMul: 0.25, legMul: 0.25, locked: false };
    }
    if (opts.bonelessMode === 'HARD') {
      return { postureMul: 1.55, kbAbsorption: 0.88, armMul: 1.15, legMul: 1.15, locked: false };
    }
    if (opts.bonelessMode === 'LIQUID') {
      return { postureMul: 0.14, kbAbsorption: opts.has75 ? 0.52 : 0.65, armMul: 0.3, legMul: 0.25, locked: false };
    }
    // SOFT
    return { postureMul: 0.62, kbAbsorption: opts.has75 ? 0.58 : 0.74, armMul: 0.8, legMul: 0.78, locked: false };
  },
};

// 7. ForceAccumulator — safe finite force clamping so bodies never explode
export const ForceAccumulator = {
  MAX_FORCE: 0.42,
  safeForce(fx: number, fy: number, mass: number): Vec2 {
    if (!Number.isFinite(fx) || !Number.isFinite(fy) || !Number.isFinite(mass)) {
      return { x: 0, y: 0 };
    }
    const maxF = ForceAccumulator.MAX_FORCE * Math.max(0.5, Math.min(mass, 12));
    const mag = Math.hypot(fx, fy);
    if (mag > maxF && mag > 1e-6) {
      const s = maxF / mag;
      return { x: fx * s, y: fy * s };
    }
    return { x: fx, y: fy };
  },
};

// 8. AttachmentManager — caps & tracks GLUE bond limits cleanly
export const AttachmentManager = {
  MAX_TOTAL_BONDS: 28,
  maxPerOwner(has100: boolean): number {
    return has100 ? 4 : 2;
  },
};

// 9. TimeFreezeManager — caps stored impact impulses during CLOCK freeze
export const TimeFreezeManager = {
  MAX_STORED_IMPULSE: 28,
  addStored(cur: Vec2, dx: number, dy: number): Vec2 {
    const nx = cur.x + (Number.isFinite(dx) ? dx : 0);
    const ny = cur.y + (Number.isFinite(dy) ? dy : 0);
    const mag = Math.hypot(nx, ny);
    if (mag > TimeFreezeManager.MAX_STORED_IMPULSE) {
      const s = TimeFreezeManager.MAX_STORED_IMPULSE / mag;
      return { x: nx * s, y: ny * s };
    }
    return { x: nx, y: ny };
  },
};

// 10. TerrainModifier — stroke simplification & caps for PENCIL
export const TerrainModifier = {
  MAX_PENCIL_PER_OWNER: 3,
  MAX_PENCIL_TOTAL: 18,
  MAX_PENCIL_SEGMENTS: 10,
  simplifyStroke(points: Vec2[], maxLen: number): Vec2[] {
    if (points.length < 2) return [];
    const out: Vec2[] = [points[0]];
    let accum = 0;
    for (let i = 1; i < points.length && out.length < TerrainModifier.MAX_PENCIL_SEGMENTS + 1; i += 1) {
      const prev = out[out.length - 1];
      const cur = points[i];
      if (!Number.isFinite(cur.x) || !Number.isFinite(cur.y)) continue;
      const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      if (d < 22) continue;
      if (accum + d > maxLen) {
        const remain = maxLen - accum;
        if (remain >= 16) {
          const s = remain / d;
          out.push({ x: prev.x + (cur.x - prev.x) * s, y: prev.y + (cur.y - prev.y) * s });
        }
        break;
      }
      out.push({ x: cur.x, y: cur.y });
      accum += d;
    }
    return out.length >= 2 ? out : [];
  },
};

// 11. TeleportManager — transforms velocity vector cleanly across portal normal pair
export const TeleportManager = {
  COOLDOWN_SEC: 0.72,
  transformVelocity(vx: number, vy: number, inNx: number, inNy: number, outNx: number, outNy: number): Vec2 {
    const inAng = Math.atan2(inNy, inNx);
    const outAng = Math.atan2(outNy, outNx);
    const rot = outAng - (inAng + Math.PI);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const speed = Math.min(27, Math.hypot(vx, vy));
    const rx = vx * cos - vy * sin;
    const ry = vx * sin + vy * cos;
    const rLen = Math.hypot(rx, ry);
    if (rLen < 2.2) {
      return { x: outNx * 6.5, y: outNy * 6.5 };
    }
    const scale = speed / rLen;
    return { x: rx * scale, y: ry * scale };
  },
};

// 12. StatusEffectManager — clean expiration helpers
export interface TimedStatus {
  kind: 'REMOTE_INVERT' | 'REMOTE_JUMP' | 'WEIGHT_DEBUFF' | 'ICE_COAT' | 'GLUE_COAT' | 'PUPPET' | 'FROZEN';
  remaining: number;
  value?: number;
}

export const StatusEffectManager = {
  tickList(list: TimedStatus[], dt: number): TimedStatus[] {
    if (list.length === 0) return list;
    const out: TimedStatus[] = [];
    for (const s of list) {
      const rem = s.remaining - dt;
      if (rem > 0) out.push({ ...s, remaining: rem });
    }
    return out;
  },
  has(list: TimedStatus[], kind: TimedStatus['kind']): boolean {
    return list.some((s) => s.kind === kind && s.remaining > 0);
  },
  addOrRefresh(list: TimedStatus[], kind: TimedStatus['kind'], duration: number, value?: number): void {
    const existing = list.find((s) => s.kind === kind);
    if (existing) {
      existing.remaining = Math.max(existing.remaining, duration);
      if (value !== undefined) existing.value = value;
    } else {
      list.push({ kind, remaining: duration, value });
    }
  },
};
