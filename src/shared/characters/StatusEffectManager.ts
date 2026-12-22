import { CharacterId } from '../types';

export interface RewindSample {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PlayerAbilityState {
  characterId: CharacterId;
  // Charging state (Shift + LMB)
  isCharging: boolean;
  chargeTime: number;
  chargeMax: number;
  // Rhythm / Combo / Passive
  passiveGauge: number; // 0..100
  passiveStacks: number; // GREEN 0..5 rhythm, BLUE 0..3 chill on target
  passiveReady: boolean; // RED Fighting Spirit / YELLOW Static / SILVER Reflection empowered next attack
  passiveTimer: number; // decay/reset timer
  // RED Rush Punch 3-hit combo
  comboStep: number; // 0, 1, 2
  comboResetTimer: number;
  // Timed status effects
  slowTimer: number;
  slowMult: number; // e.g. 0.65
  chillStacks: number;
  chillResetTimer: number;
  speedBoostTimer: number;
  speedBoostMult: number;
  burnCooldown: number; // prevents overlapping HEAT UP DoT on same target
  portalCooldown: number; // prevents infinite portal ping-pong
  musicAnimTimer: number; // GREEN playing instrument pose
  chargeSlowMult: number;
  // New 12 characters states
  stealthTimer: number; // NAVY stealth max 4s
  bubbleShieldHp: number; // CYAN bubble shield HP 45
  bubbleShieldTimer: number; // max 4s
  counterReflectTimer: number; // SILVER counter reflect 0.7s
  cloneSwitchCooldown: number; // WHITE clone switch CT 12s
  timeSenseCooldown: number; // GOLD time sense internal CT
  bindTimer: number; // PINK string hook max 1s bind
  rewindHistory: RewindSample[]; // GOLD 3s position/velocity buffer
  wallCrawlTimer: number; // LIME wall/ceiling stick timer
  // Anti-spam tracking
  lastNormalAt: number;
  lastSpecialAt: number;
  lastChargeAt: number;
}

export interface WindowAbilityStatus {
  heatedTimer: number;
  heatedBy: string | null;
  frozenTimer: number;
  originalFriction: number;
  disabledTimer: number;
  vibrateTimer: number;
  stickyTimer: number;
}

export function createPlayerAbilityState(characterId: CharacterId): PlayerAbilityState {
  return {
    characterId,
    isCharging: false,
    chargeTime: 0,
    chargeMax: 1.5,
    passiveGauge: 0,
    passiveStacks: 0,
    passiveReady: false,
    passiveTimer: 0,
    comboStep: 0,
    comboResetTimer: 0,
    slowTimer: 0,
    slowMult: 1,
    chillStacks: 0,
    chillResetTimer: 0,
    speedBoostTimer: 0,
    speedBoostMult: 1,
    burnCooldown: 0,
    portalCooldown: 0,
    musicAnimTimer: 0,
    chargeSlowMult: 1,
    stealthTimer: 0,
    bubbleShieldHp: 0,
    bubbleShieldTimer: 0,
    counterReflectTimer: 0,
    cloneSwitchCooldown: 0,
    timeSenseCooldown: 0,
    bindTimer: 0,
    rewindHistory: [],
    wallCrawlTimer: 0,
    lastNormalAt: -10,
    lastSpecialAt: -20,
    lastChargeAt: -10,
  };
}

export function createWindowAbilityStatus(originalFriction = 0.65): WindowAbilityStatus {
  return {
    heatedTimer: 0,
    heatedBy: null,
    frozenTimer: 0,
    originalFriction,
    disabledTimer: 0,
    vibrateTimer: 0,
    stickyTimer: 0,
  };
}

export class StatusEffectManager {
  public tickPlayer(st: PlayerAbilityState, dt: number) {
    st.slowTimer = Math.max(0, st.slowTimer - dt);
    if (st.slowTimer <= 0) st.slowMult = 1;

    st.chillResetTimer = Math.max(0, st.chillResetTimer - dt);
    if (st.chillResetTimer <= 0) st.chillStacks = 0;

    st.speedBoostTimer = Math.max(0, st.speedBoostTimer - dt);
    if (st.speedBoostTimer <= 0) st.speedBoostMult = 1;

    st.burnCooldown = Math.max(0, st.burnCooldown - dt);
    st.portalCooldown = Math.max(0, st.portalCooldown - dt);
    st.musicAnimTimer = Math.max(0, st.musicAnimTimer - dt);
    st.stealthTimer = Math.max(0, st.stealthTimer - dt);
    st.counterReflectTimer = Math.max(0, st.counterReflectTimer - dt);
    st.cloneSwitchCooldown = Math.max(0, st.cloneSwitchCooldown - dt);
    st.timeSenseCooldown = Math.max(0, st.timeSenseCooldown - dt);
    st.bindTimer = Math.max(0, st.bindTimer - dt);
    st.wallCrawlTimer = Math.max(0, st.wallCrawlTimer - dt);

    if (st.bubbleShieldTimer > 0) {
      st.bubbleShieldTimer = Math.max(0, st.bubbleShieldTimer - dt);
      if (st.bubbleShieldTimer <= 0) st.bubbleShieldHp = 0;
    }

    st.comboResetTimer = Math.max(0, st.comboResetTimer - dt);
    if (st.comboResetTimer <= 0) st.comboStep = 0;

    if (st.characterId === 'GREEN' && st.passiveStacks > 0) {
      st.passiveTimer = Math.max(0, st.passiveTimer - dt);
      if (st.passiveTimer <= 0) {
        st.passiveStacks = 0;
        st.passiveGauge = 0;
      }
    } else if (st.characterId === 'RED' && !st.passiveReady && st.passiveGauge > 0) {
      st.passiveTimer = Math.max(0, st.passiveTimer - dt);
      if (st.passiveTimer <= 0) {
        st.passiveGauge = Math.max(0, st.passiveGauge - 18 * dt);
      }
    } else if (st.characterId === 'PURPLE') {
      st.passiveGauge = st.speedBoostTimer > 0 ? Math.round((st.speedBoostTimer / 3.0) * 100) : 0;
    } else if (st.characterId === 'NAVY') {
      st.passiveGauge = st.stealthTimer > 0 ? Math.round((st.stealthTimer / 4.0) * 100) : 0;
    } else if (st.characterId === 'CYAN') {
      st.passiveGauge = st.bubbleShieldHp > 0 ? Math.round((st.bubbleShieldHp / 45) * 100) : 0;
    } else if (st.characterId === 'WHITE') {
      st.passiveGauge = st.cloneSwitchCooldown > 0 ? Math.round((1 - st.cloneSwitchCooldown / 12) * 100) : 100;
    } else if (st.characterId === 'GOLD') {
      st.passiveGauge = st.timeSenseCooldown > 0 ? Math.round((1 - st.timeSenseCooldown / 6) * 100) : 100;
    }
  }

  public recordRewind(st: PlayerAbilityState, t: number, x: number, y: number, vx: number, vy: number) {
    if (st.characterId !== 'GOLD') return;
    const last = st.rewindHistory[st.rewindHistory.length - 1];
    if (last && t - last.t < 0.1) return;
    st.rewindHistory.push({ t, x, y, vx, vy });
    while (st.rewindHistory.length > 0 && t - st.rewindHistory[0].t > 3.6) {
      st.rewindHistory.shift();
    }
  }

  public getRewindPoint(st: PlayerAbilityState, t: number, secondsBack = 3.0): RewindSample | null {
    if (st.rewindHistory.length === 0) return null;
    const target = t - secondsBack;
    let best = st.rewindHistory[0];
    let bestDiff = Math.abs(best.t - target);
    for (const s of st.rewindHistory) {
      const d = Math.abs(s.t - target);
      if (d < bestDiff) {
        bestDiff = d;
        best = s;
      }
    }
    return best;
  }

  public applySlow(st: PlayerAbilityState, duration: number, mult: number, isChill = false) {
    if (isChill) {
      st.chillStacks = Math.min(3, st.chillStacks + 1);
      st.chillResetTimer = 4.0;
      const stackedMult = Math.max(0.52, mult - (st.chillStacks - 1) * 0.08);
      st.slowMult = Math.min(st.slowMult, stackedMult);
    } else {
      st.slowMult = Math.min(st.slowMult, mult);
    }
    st.slowTimer = Math.max(st.slowTimer, duration);
  }

  public applyPortalMomentum(st: PlayerAbilityState, duration = 3.0, mult = 1.38) {
    st.speedBoostTimer = Math.max(st.speedBoostTimer, duration);
    st.speedBoostMult = Math.max(st.speedBoostMult, mult);
    st.passiveGauge = 100;
  }

  public getSpeedMultiplier(st: PlayerAbilityState): number {
    const bindFactor = st.bindTimer > 0 ? 0.18 : 1;
    return st.slowMult * st.speedBoostMult * bindFactor * (st.isCharging ? st.chargeSlowMult : 1);
  }

  public getPassiveLabel(st: PlayerAbilityState): string {
    switch (st.characterId) {
      case 'BLACK': return 'HEAT UP';
      case 'GREEN': return st.passiveStacks > 0 ? `RHYTHM ×${st.passiveStacks}` : 'RHYTHM';
      case 'RED': return st.passiveReady ? '闘志 MAX!' : '闘志';
      case 'BLUE': return 'COLD TOUCH';
      case 'YELLOW': return st.passiveReady ? '帯電 MAX!' : '帯電';
      case 'PURPLE': return st.speedBoostTimer > 0 ? '転送加速中' : 'PORTAL';
      case 'ORANGE': return 'BLAST JUMP';
      case 'PINK': return 'WEB SWING';
      case 'GRAY': return 'MAGNET GRIP';
      case 'MAGENTA': return 'AFTERIMAGE';
      case 'NAVY': return st.stealthTimer > 0 ? '隠密中' : 'STEALTH';
      case 'WHITE': return st.cloneSwitchCooldown > 0 ? '交換CT' : '交換可';
      case 'LIME': return 'WALL CRAWL';
      case 'CYAN': return st.bubbleShieldHp > 0 ? `バリア${Math.round(st.bubbleShieldHp)}` : 'WINDOW DEF';
      case 'BROWN': return 'HEAVY LIFT';
      case 'SILVER': return st.passiveReady ? '反射 MAX!' : '反射';
      case 'TEAL': return 'ENGINEER';
      case 'GOLD': return st.timeSenseCooldown > 0 ? '感知CT' : 'TIME SENSE';
    }
  }

  public tickWindow(wst: WindowAbilityStatus, dt: number): {
    heatedExpired: boolean;
    frozenExpired: boolean;
    disabledExpired: boolean;
    stickyExpired: boolean;
  } {
    const wasHeated = wst.heatedTimer > 0;
    const wasFrozen = wst.frozenTimer > 0;
    const wasDisabled = wst.disabledTimer > 0;
    const wasSticky = wst.stickyTimer > 0;

    wst.heatedTimer = Math.max(0, wst.heatedTimer - dt);
    if (wst.heatedTimer <= 0) wst.heatedBy = null;
    wst.frozenTimer = Math.max(0, wst.frozenTimer - dt);
    wst.disabledTimer = Math.max(0, wst.disabledTimer - dt);
    wst.vibrateTimer = Math.max(0, wst.vibrateTimer - dt);
    wst.stickyTimer = Math.max(0, wst.stickyTimer - dt);

    return {
      heatedExpired: wasHeated && wst.heatedTimer <= 0,
      frozenExpired: wasFrozen && wst.frozenTimer <= 0,
      disabledExpired: wasDisabled && wst.disabledTimer <= 0,
      stickyExpired: wasSticky && wst.stickyTimer <= 0,
    };
  }
}
