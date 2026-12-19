import { WORLD_HEIGHT, WORLD_WIDTH, createEmptyInput } from './types.ts';
import type { CpuDifficulty, FighterInput } from './types.ts';
import { WEAPONS_BY_ID } from './weapons.ts';
import type { GameEngine, InternalFighter, InternalPlatform, InternalWeapon } from './engine.ts';

export interface CpuMemory {
  thinkTimer: number;
  cached: FighterInput;
  grabHoldTimer: number;
  strafeDir: number;
  strafeTimer: number;
}

export function createCpuMemory(): CpuMemory {
  return {
    thinkTimer: 0,
    cached: createEmptyInput(),
    grabHoldTimer: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    strafeTimer: 1.0,
  };
}

const DIFF_PARAMS: Record<CpuDifficulty, { interval: number; aimJitter: number; skillRate: number; edgeSense: number }> = {
  EASY: { interval: 0.28, aimJitter: 0.42, skillRate: 0.28, edgeSense: 0.55 },
  NORMAL: { interval: 0.14, aimJitter: 0.18, skillRate: 0.58, edgeSense: 0.85 },
  HARD: { interval: 0.06, aimJitter: 0.06, skillRate: 0.88, edgeSense: 0.99 },
};

function hasSolidFloorBelow(engine: GameEngine, f: InternalFighter, x: number, y: number): InternalPlatform | null {
  const rev = engine.hasAnomaly('REVERSE');
  for (const p of engine.platforms.values()) {
    if (p.broken || p.kind === 'CRUSHER') continue;
    if (p.kind === 'WHITE_PASS' && f.polarity === 'WHITE') continue;
    if (p.kind === 'BLACK_PASS' && f.polarity === 'BLACK') continue;
    if (Math.abs(x - p.body.position.x) <= p.w * 0.48) {
      if (!rev && p.body.position.y >= y - 10 && p.body.position.y <= y + 360) return p;
      if (rev && p.body.position.y <= y + 10 && p.body.position.y >= y - 360) return p;
    }
  }
  return null;
}

export function computeCpuInput(
  engine: GameEngine,
  f: InternalFighter,
  aliveFighters: InternalFighter[],
  dt: number,
): FighterInput {
  const mem = f.cpuMem;
  const diff = DIFF_PARAMS[engine.isAttractMode ? 'HARD' : engine.settings.cpuDifficulty];
  mem.thinkTimer -= dt;
  mem.strafeTimer -= dt;
  if (mem.strafeTimer <= 0) {
    mem.strafeTimer = 0.7 + Math.random() * 1.1;
    mem.strafeDir = Math.random() < 0.5 ? -1 : 1;
  }

  // If holding a grab, briefly steer toward nearest edge and throw!
  if (f.grabL || f.grabR) {
    mem.grabHoldTimer += dt;
    const pos = f.parts.torso.body.position;
    const throwDir = pos.x < WORLD_WIDTH / 2 ? Math.PI + 0.35 : -0.35;
    if (mem.grabHoldTimer > 0.38) {
      mem.grabHoldTimer = 0;
      return {
        ...mem.cached,
        aimAngle: throwDir,
        leftAction: false,
        rightAction: false,
        ability: false,
      };
    }
  } else {
    mem.grabHoldTimer = 0;
  }

  if (mem.thinkTimer > 0) {
    // Clear one-shot pulses between ticks
    return {
      ...mem.cached,
      jump: false,
      ability: false,
      interact: false,
      polarityFlip: false,
    };
  }
  mem.thinkTimer = diff.interval * (0.8 + Math.random() * 0.4);

  const inp = createEmptyInput();
  const pos = f.parts.torso.body.position;
  const vel = f.parts.torso.body.velocity;
  const heldW = f.heldWeaponId ? engine.weapons.get(f.heldWeaponId) ?? null : null;
  const heldType = heldW ? heldW.type : 'EMPTY_HAND';
  const def = WEAPONS_BY_ID[heldType];

  // 1. Edge / void recovery priority
  const floorHere = hasSolidFloorBelow(engine, f, pos.x, pos.y);
  const floorAheadL = hasSolidFloorBelow(engine, f, pos.x - 95, pos.y);
  const floorAheadR = hasSolidFloorBelow(engine, f, pos.x + 95, pos.y);
  const dangerLow = engine.hasAnomaly('REVERSE') ? pos.y < 170 : pos.y > 670;

  if ((!floorHere || dangerLow) && Math.random() < diff.edgeSense) {
    const towardCenter = pos.x < WORLD_WIDTH / 2 ? 1 : -1;
    inp.moveX = towardCenter;
    inp.jump = true;
    // Use mobility / physics weapons to recover!
    if (
      heldType === 'ROCKET' ||
      heldType === 'BALLOON' ||
      heldType === 'UMBRELLA' ||
      heldType === 'PLUNGER' ||
      heldType === 'PROPELLER' ||
      heldType === 'GRAVITY' ||
      heldType === 'SWAP' ||
      heldType === 'PENCIL' ||
      heldType === 'RUBBER'
    ) {
      inp.aimAngle = Math.atan2(WORLD_HEIGHT * 0.42 - pos.y, WORLD_WIDTH * 0.5 - pos.x);
      if (heldType === 'GRAVITY') {
        if (!f.gravActive && f.abilityCd <= 0) inp.ability = true;
      } else if (heldType === 'PROPELLER') {
        if (f.propellerTimer <= 0 && f.abilityCd <= 0) inp.ability = true;
      } else if (heldType === 'RUBBER') {
        if (!f.rubberOn && f.abilityCd <= 0) inp.ability = true;
      } else {
        inp.ability = f.abilityCd <= 0;
      }
    } else if (heldType === 'RECOIL_CANNON') {
      // Aim opposite center to recoil back onto the arena!
      inp.aimAngle = Math.atan2(pos.y - WORLD_HEIGHT * 0.4, pos.x - WORLD_WIDTH * 0.5);
      inp.ability = f.abilityCd <= 0;
    }
    mem.cached = inp;
    return inp;
  }

  // Dodge telegraphing crusher on FACTORY
  if (engine.mapId === 'FACTORY') {
    const crusher = engine.platforms.get('f_press');
    if (crusher && crusher.telegraph > 0.25 && Math.abs(pos.x - crusher.body.position.x) < 115) {
      inp.moveX = pos.x < WORLD_WIDTH / 2 ? -1 : 1;
      inp.jump = f.grounded && Math.random() < 0.35;
      mem.cached = inp;
      return inp;
    }
  }

  // INVERSION flip awareness
  if (engine.mapId === 'INVERSION' && engine.inversionTelegraph > 0.65 && f.polarityCd <= 0 && floorHere) {
    if ((floorHere.kind === 'WHITE_PASS' && f.polarity === 'BLACK') || (floorHere.kind === 'BLACK_PASS' && f.polarity === 'WHITE')) {
      if (Math.random() < diff.edgeSense) {
        inp.polarityFlip = true;
      }
    }
  }

  // 2. Pick up nearby dropped weapon if disarmed (unless chosen EMPTY_HAND)
  if (!heldW && f.chosenWeapon !== 'EMPTY_HAND' && f.pickupLockTimer <= 0) {
    let bestW: InternalWeapon | null = null;
    let bestDist = 360;
    for (const w of engine.weapons.values()) {
      if (w.holderId) continue;
      const d = Math.hypot(w.body.position.x - pos.x, w.body.position.y - pos.y);
      if (d < bestDist && hasSolidFloorBelow(engine, f, w.body.position.x, w.body.position.y)) {
        bestDist = d;
        bestW = w;
      }
    }
    if (bestW) {
      const dx = bestW.body.position.x - pos.x;
      inp.moveX = Math.abs(dx) > 18 ? Math.sign(dx) : 0;
      if (bestDist < 84) inp.interact = true;
      if (bestW.body.position.y < pos.y - 70 && f.grounded) inp.jump = true;
      mem.cached = inp;
      return inp;
    }
  }

  // 3. Find nearest enemy
  let target: InternalFighter | null = null;
  let bestDist = Infinity;
  for (const other of aliveFighters) {
    if (other.id === f.id) continue;
    if (engine.mode === 'TEAM' && other.team === f.team) continue;
    const d = Math.hypot(other.parts.torso.body.position.x - pos.x, other.parts.torso.body.position.y - pos.y);
    if (d < bestDist) {
      bestDist = d;
      target = other;
    }
  }

  if (!target) {
    inp.moveX = Math.abs(pos.x - WORLD_WIDTH / 2) > 90 ? Math.sign(WORLD_WIDTH / 2 - pos.x) * 0.6 : 0;
    mem.cached = inp;
    return inp;
  }

  const tPos = target.parts.torso.body.position;
  const dx = tPos.x - pos.x;
  const dy = tPos.y - pos.y;
  const aim = Math.atan2(dy, dx) + (Math.random() - 0.5) * diff.aimJitter;
  inp.aimAngle = aim;

  // 4. Maintain preferred range for held weapon
  const pref = def.preferredRange;
  if (bestDist > pref + 28) {
    inp.moveX = Math.sign(dx);
  } else if (bestDist < pref - 55 && pref > 150) {
    inp.moveX = -Math.sign(dx) * 0.85;
  } else {
    inp.moveX = mem.strafeDir * 0.45;
  }

  // Prevent walking blindly off a cliff
  if (inp.moveX < -0.1 && !floorAheadL && Math.random() < diff.edgeSense) inp.moveX = 0.6;
  if (inp.moveX > 0.1 && !floorAheadR && Math.random() < diff.edgeSense) inp.moveX = -0.6;

  // Jump over gaps or toward elevated targets
  if ((dy < -75 || (Math.abs(vel.x) < 0.7 && Math.abs(inp.moveX) > 0.5)) && Math.random() < 0.55) {
    inp.jump = true;
  }

  // 5. Attack / Grab / Skill
  if (bestDist < 120) {
    inp.rightAction = Math.random() < 0.85;
    if (bestDist < 72 && Math.random() < 0.5) {
      inp.leftAction = true;
    }
  } else if (heldType === 'STONE' && bestDist < 290 && Math.random() < 0.16 && f.heldWeaponId) {
    inp.interact = true; // Toss the rock!
  }

  if (f.abilityCd <= 0 && bestDist < Math.max(pref + 120, 180) && Math.random() < diff.skillRate) {
    // Don't recoil-cannon self off a cliff edge
    if (heldType === 'RECOIL_CANNON') {
      const recoilDir = -Math.sign(dx);
      const safeBehind = recoilDir < 0 ? floorAheadL : floorAheadR;
      if (safeBehind) inp.ability = true;
    } else if (heldType === 'ROCKET' || heldType === 'WHEEL') {
      if (Math.abs(dy) < 180 && (dx > 0 ? floorAheadR : floorAheadL)) inp.ability = true;
    } else if (heldType === 'GRAVITY') {
      if (f.gravActive && floorHere) inp.ability = true;
      else if (bestDist < 260 && Math.random() < 0.25) {
        inp.aimAngle = Math.atan2(dy - 90, dx);
        inp.ability = true;
      }
    } else if (heldType === 'WEIGHT') {
      inp.ability = Math.random() < 0.35;
    } else if (heldType === 'BONELESS') {
      inp.ability = Math.random() < 0.3;
    } else if (heldType === 'STATUE') {
      if (f.impact > 75 && bestDist < 130 && f.statueTimer <= 0) inp.ability = true;
    } else if (heldType === 'SWAP') {
      if (f.impact > 90 && bestDist < 420) inp.ability = true;
    } else if (heldType === 'PAINT') {
      if (Math.random() < 0.28) inp.modeSwitch = true;
      inp.ability = true;
    } else {
      inp.ability = true;
    }
  }

  // Smart polarity swap when knocked heavily (go BLACK to resist)
  if (f.polarityCd <= 0 && f.impact > 110 && f.polarity === 'WHITE' && Math.random() < 0.18 * diff.skillRate) {
    inp.polarityFlip = true;
  }

  mem.cached = inp;
  return inp;
}
