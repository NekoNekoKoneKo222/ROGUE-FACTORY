import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { Polarity, WeaponId, WeaponSkin } from '../shared/types.ts';
import { WEAPONS_BY_ID } from '../shared/weapons.ts';

interface WeaponPreviewCanvasProps {
  weaponId: WeaponId;
  awakened: boolean;
  colorLevel?: number;
  skin?: WeaponSkin;
}

interface PreviewParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'DOT' | 'RING';
}

interface PreviewProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  color: string;
  kind: 'BALL' | 'ICE' | 'PAINT' | 'GLUE';
}

interface PreviewState {
  fx: number;
  fy: number;
  fvx: number;
  fvy: number;
  facing: 1 | -1;
  aimAngle: number;
  grounded: boolean;
  airJumpsLeft: number;
  polarity: Polarity;
  walkPhase: number;
  swingTimer: number;
  abilityTimer: number;
  abilityKind: string;
  gravDirY: 1 | -1;
  wheelActive: boolean;
  frozenTimer: number;
  cloneTimer: number;
  cloneX: number;
  cloneY: number;
  platformActive: boolean;
  platformX: number;
  platformY: number;
  patchColor: string | null;
  remoteTimer: number;
  tx: number;
  ty: number;
  tvx: number;
  tvy: number;
  tFlash: number;
  suctionT: number;
  particles: PreviewParticle[];
  projectiles: PreviewProjectile[];
  pointerAim: boolean;
  autoDemo: boolean;
  moveDir: -1 | 0 | 1;
  lastDemoCycle: number;
  weightMode: 'LIGHT' | 'NORMAL' | 'HEAVY';
}

const W = 296;
const H = 124;
const FLOOR_Y = H - 22;
const WALL_L = 18;
const WALL_R = W - 18;
const CEIL_Y = 18;

function createInitialState(): PreviewState {
  return {
    fx: 86,
    fy: FLOOR_Y - 28,
    fvx: 0,
    fvy: 0,
    facing: 1,
    aimAngle: 0,
    grounded: true,
    airJumpsLeft: 0,
    polarity: 'BLACK',
    walkPhase: 0,
    swingTimer: 0,
    abilityTimer: 0,
    abilityKind: '',
    gravDirY: 1,
    wheelActive: false,
    frozenTimer: 0,
    cloneTimer: 0,
    cloneX: 0,
    cloneY: 0,
    platformActive: false,
    platformX: 148,
    platformY: FLOOR_Y - 34,
    patchColor: null,
    remoteTimer: 0,
    tx: 210,
    ty: FLOOR_Y - 28,
    tvx: 0,
    tvy: 0,
    tFlash: 0,
    suctionT: 0,
    particles: [],
    projectiles: [],
    pointerAim: false,
    autoDemo: true,
    moveDir: 0,
    lastDemoCycle: -1,
    weightMode: 'NORMAL',
  };
}

function spawnRing(s: PreviewState, x: number, y: number, r: number, color: string, maxLife = 0.28) {
  if (s.particles.length > 48) s.particles.shift();
  s.particles.push({ x, y, vx: 0, vy: 0, r, life: maxLife, maxLife, color, kind: 'RING' });
}

function spawnBurst(s: PreviewState, x: number, y: number, color: string, count = 7) {
  for (let i = 0; i < count; i += 1) {
    if (s.particles.length > 48) s.particles.shift();
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const sp = 40 + Math.random() * 90;
    s.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 25,
      r: 2 + Math.random() * 2.5,
      life: 0.35 + Math.random() * 0.2,
      maxLife: 0.55,
      color,
      kind: 'DOT',
    });
  }
}

export function WeaponPreviewCanvas({ weaponId, awakened, colorLevel, skin = 'DEFAULT' }: WeaponPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<PreviewState>(createInitialState());
  const effColor = colorLevel ?? (awakened ? 100 : 0);

  const [autoMode, setAutoMode] = useState(true);
  const [polarityUi, setPolarityUi] = useState<Polarity>('BLACK');
  const [airJumpsUi, setAirJumpsUi] = useState(0);

  const propsRef = useRef({ weaponId, awakened, effColor, skin });
  propsRef.current = { weaponId, awakened, effColor, skin };

  const enterManual = () => {
    const s = stateRef.current;
    if (s.autoDemo) {
      s.autoDemo = false;
      setAutoMode(false);
    }
  };

  const resetPreview = () => {
    const keepAuto = stateRef.current.autoDemo;
    stateRef.current = createInitialState();
    stateRef.current.autoDemo = keepAuto;
    setPolarityUi('BLACK');
    setAirJumpsUi(0);
  };

  const doJump = () => {
    enterManual();
    const s = stateRef.current;
    if (s.grounded) {
      s.fvy = s.polarity === 'WHITE' ? -265 * s.gravDirY : -235 * s.gravDirY;
      s.grounded = false;
      s.airJumpsLeft = s.polarity === 'WHITE' ? 1 : 0;
      setAirJumpsUi(s.airJumpsLeft);
    } else if (s.polarity === 'WHITE' && s.airJumpsLeft > 0) {
      s.fvy = -245 * s.gravDirY;
      s.airJumpsLeft = 0;
      setAirJumpsUi(0);
      spawnRing(s, s.fx, s.fy + 22 * s.gravDirY, 22, propsRef.current.effColor >= 25 ? '#FFFFFF' : '#111113', 0.25);
    }
  };

  const togglePolarity = () => {
    enterManual();
    const s = stateRef.current;
    s.polarity = s.polarity === 'BLACK' ? 'WHITE' : 'BLACK';
    s.airJumpsLeft = s.polarity === 'WHITE' ? 1 : 0;
    setPolarityUi(s.polarity);
    setAirJumpsUi(s.airJumpsLeft);
    spawnRing(s, s.fx, s.fy, 24, s.polarity === 'WHITE' ? '#FFFFFF' : '#111113', 0.22);
  };

  const triggerAttack = (isManual = true) => {
    if (isManual) enterManual();
    const s = stateRef.current;
    const { weaponId: wid, awakened: aw, effColor: ec, skin: sk } = propsRef.current;
    const def = WEAPONS_BY_ID[wid];
    const accent = sk === 'MASTERY' ? '#C99710' : ec >= 25 ? def.color : '#111113';

    s.swingTimer = 0.28;
    const dx = Math.cos(s.aimAngle);
    const dy = Math.sin(s.aimAngle);
    s.facing = dx >= 0 ? 1 : -1;

    // Slight horizontal step on attack (no upward flight!)
    s.fvx += dx * 45;

    const hitX = s.fx + dx * 34;
    const hitY = s.fy + dy * 24;
    const dist = Math.hypot(s.tx - hitX, s.ty - hitY);
    if (dist < (wid === 'HAMMER' ? 68 : 54)) {
      const kb = (aw ? 220 : 160) * (s.weightMode === 'HEAVY' ? 1.25 : 1);
      s.tvx += (dx || s.facing) * kb;
      s.tvy = -125 - (aw ? 55 : 0);
      s.tFlash = 0.18;
      spawnBurst(s, s.tx, s.ty, accent, aw ? 12 : 6);
      if (aw) spawnRing(s, s.tx, s.ty, 34, accent, 0.3);
    } else if (aw) {
      spawnRing(s, hitX, hitY, 18, accent, 0.22);
    }
  };

  const triggerAbility = (isManual = true) => {
    if (isManual) enterManual();
    const s = stateRef.current;
    const { weaponId: wid, awakened: aw, effColor: ec, skin: sk } = propsRef.current;
    const def = WEAPONS_BY_ID[wid];
    const accent = sk === 'MASTERY' ? '#C99710' : ec >= 25 ? def.color : '#111113';
    const dx = Math.cos(s.aimAngle) || s.facing;
    const dy = Math.sin(s.aimAngle);

    s.abilityTimer = 0.55;
    s.abilityKind = wid;

    if (wid === 'RECOIL_CANNON' || wid === 'STONE' || wid === 'ICE' || wid === 'PAINT' || wid === 'GLUE') {
      const pKind = wid === 'ICE' ? 'ICE' : wid === 'PAINT' ? 'PAINT' : wid === 'GLUE' ? 'GLUE' : 'BALL';
      s.projectiles.push({
        x: s.fx + dx * 18,
        y: s.fy - 4 + dy * 10,
        vx: dx * (aw ? 290 : 220),
        vy: dy * 120 - 30,
        r: wid === 'STONE' && aw ? 8 : 5,
        life: 1.4,
        color: accent,
        kind: pKind,
      });
      if (wid === 'RECOIL_CANNON') {
        s.fvx -= dx * (aw ? 170 : 120);
        s.fvy -= dy * 60;
      }
      if (wid === 'ICE' || wid === 'PAINT') s.patchColor = accent;
    } else if (wid === 'ROCKET') {
      s.fvx += dx * (aw ? 280 : 220);
      s.fvy = -120;
      spawnBurst(s, s.fx - dx * 14, s.fy + 8, accent, 10);
    } else if (wid === 'PROPELLER' || wid === 'BALLOON' || wid === 'UMBRELLA') {
      s.fvy = -210;
      s.grounded = false;
      spawnRing(s, s.fx, s.fy + 16, 20, accent, 0.28);
    } else if (wid === 'GRAVITY') {
      s.gravDirY = s.gravDirY === 1 ? -1 : 1;
      s.fvy = -120 * s.gravDirY;
      s.grounded = false;
      spawnRing(s, s.fx, s.fy, 28, accent, 0.3);
    } else if (wid === 'WHEEL') {
      s.wheelActive = !s.wheelActive;
      s.fvx += dx * 210;
    } else if (wid === 'WEIGHT') {
      s.weightMode = s.weightMode === 'NORMAL' ? 'HEAVY' : s.weightMode === 'HEAVY' ? 'LIGHT' : 'NORMAL';
      spawnRing(s, s.fx, s.fy, s.weightMode === 'HEAVY' ? 32 : 16, accent, 0.25);
    } else if (wid === 'PORTAL') {
      const oldX = s.fx;
      s.fx = Math.min(WALL_R - 20, Math.max(WALL_L + 20, s.fx + dx * 110));
      spawnRing(s, oldX, s.fy, 24, ec >= 25 ? '#4F46E5' : '#111113', 0.35);
      spawnRing(s, s.fx, s.fy, 24, ec >= 25 ? '#F97316' : '#52525B', 0.35);
    } else if (wid === 'SWAP') {
      const tx = s.tx;
      const ty = s.ty;
      s.tx = s.fx;
      s.ty = s.fy;
      s.fx = tx;
      s.fy = ty;
      spawnRing(s, s.fx, s.fy, 24, accent, 0.3);
      spawnRing(s, s.tx, s.ty, 24, accent, 0.3);
    } else if (wid === 'CLOCK') {
      s.frozenTimer = 2.0;
      spawnRing(s, s.tx, s.ty, 36, accent, 0.45);
    } else if (wid === 'COPY') {
      s.cloneTimer = 2.4;
      s.cloneX = Math.min(WALL_R - 20, s.fx + s.facing * 32);
      s.cloneY = s.fy;
      spawnRing(s, s.cloneX, s.cloneY, 22, accent, 0.25);
    } else if (wid === 'PENCIL' || wid === 'ZIPPER' || wid === 'ERASER') {
      s.platformActive = wid === 'ERASER' ? false : !s.platformActive;
      s.platformX = Math.min(WALL_R - 46, Math.max(WALL_L + 46, s.fx + s.facing * 52));
      s.platformY = FLOOR_Y - 38;
      spawnRing(s, s.platformX, s.platformY, 26, accent, 0.28);
    } else if (wid === 'FAN' || wid === 'SPRING' || wid === 'TRAMPOLINE' || wid === 'RUBBER') {
      if (Math.abs(s.tx - s.fx) < 180) {
        s.tvx += (s.tx >= s.fx ? 1 : -1) * (aw ? 240 : 175);
        s.tvy = -155;
        s.tFlash = 0.16;
      }
      if (wid === 'RUBBER' || wid === 'TRAMPOLINE') {
        s.fvy = -215;
        s.grounded = false;
      }
      spawnRing(s, s.fx + dx * 24, s.fy, 28, accent, 0.3);
    } else if (wid === 'VACUUM' || wid === 'BLACK_HOLE' || wid === 'MAGNET' || wid === 'FISHING_ROD' || wid === 'PLUNGER' || wid === 'RUBBER_ROPE' || wid === 'PUPPET' || wid === 'STRETCH') {
      const pullX = s.fx - s.tx;
      s.tvx += Math.sign(pullX || 1) * (aw ? 200 : 140);
      s.tvy = -90;
      s.tFlash = 0.14;
      spawnRing(s, (s.fx + s.tx) * 0.5, s.fy, 28, accent, 0.32);
    } else if (wid === 'REMOTE') {
      s.remoteTimer = 2.0;
      spawnRing(s, s.tx, s.ty, 22, accent, 0.3);
    } else {
      triggerAttack(isManual);
      spawnRing(s, s.fx, s.fy, 32, accent, 0.3);
    }
  };

  // Reset sandbox cleanly when weapon changes
  useEffect(() => {
    const prevAuto = stateRef.current.autoDemo;
    stateRef.current = createInitialState();
    stateRef.current.autoDemo = prevAuto;
    setPolarityUi('BLACK');
    setAirJumpsUi(0);
  }, [weaponId]);

  // Keyboard support while focused or hovering (ignored when typing in inputs)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isFocused = () => canvas.matches(':hover') || document.activeElement === canvas;
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target) || !isFocused()) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || e.key === 'ArrowLeft') {
        e.preventDefault();
        enterManual();
        stateRef.current.moveDir = -1;
      } else if (k === 'd' || e.key === 'ArrowRight') {
        e.preventDefault();
        enterManual();
        stateRef.current.moveDir = 1;
      } else if (e.key === ' ' || k === 'w' || e.key === 'ArrowUp') {
        e.preventDefault();
        doJump();
      } else if (k === 'q') {
        e.preventDefault();
        triggerAbility(true);
      } else if (k === 'e') {
        e.preventDefault();
        togglePolarity();
      } else if (k === 'j') {
        e.preventDefault();
        triggerAttack(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'a' || e.key === 'ArrowLeft') && stateRef.current.moveDir === -1) stateRef.current.moveDir = 0;
      if ((k === 'd' || e.key === 'ArrowRight') && stateRef.current.moveDir === 1) stateRef.current.moveDir = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main physics + render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    const start = last;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - start) / 1000;
      const s = stateRef.current;
      const { weaponId: wid, awakened: aw, effColor: ec, skin: sk } = propsRef.current;
      const def = WEAPONS_BY_ID[wid];
      const accent = sk === 'MASTERY' ? '#C99710' : ec >= 25 ? def.color : '#111113';

      // Auto-demo choreography when untouched
      if (s.autoDemo) {
        const cycleIdx = Math.floor(t / 1.85);
        const phase = (t % 1.85) / 1.85;
        if (wid === 'SUCTION') {
          s.suctionT = (t * 0.42) % 1;
          if (s.suctionT < 0.35) {
            const p = s.suctionT / 0.35;
            s.fx = 74 + p * (WALL_R - 102);
            s.fy = FLOOR_Y - 28;
          } else if (s.suctionT < 0.65) {
            const p = (s.suctionT - 0.35) / 0.3;
            s.fx = WALL_R - 22;
            s.fy = FLOOR_Y - 28 - p * (FLOOR_Y - CEIL_Y - 56);
          } else {
            const p = (s.suctionT - 0.65) / 0.35;
            s.fx = WALL_R - 22 - p * (WALL_R - 102);
            s.fy = CEIL_Y + 28;
          }
        } else if (cycleIdx !== s.lastDemoCycle && phase > 0.38) {
          s.lastDemoCycle = cycleIdx;
          s.aimAngle = 0;
          s.facing = 1;
          if (cycleIdx % 2 === 0) triggerAttack(false);
          else triggerAbility(false);
        }
      }

      // Update fighter physics (skip standard gravity during SUCTION auto loop)
      if (!(s.autoDemo && wid === 'SUCTION')) {
        const speed = (s.polarity === 'WHITE' ? 168 : 132) * (s.wheelActive ? 1.45 : 1) * (s.weightMode === 'HEAVY' ? 0.72 : s.weightMode === 'LIGHT' ? 1.25 : 1);
        if (s.moveDir !== 0) {
          s.fvx = s.moveDir * speed;
          s.facing = s.moveDir;
          s.walkPhase += dt * 11;
          if (!s.pointerAim) s.aimAngle = s.moveDir === 1 ? 0 : Math.PI;
        } else {
          const damp = s.patchColor && wid === 'ICE' ? 0.97 : 0.82;
          s.fvx *= damp;
        }

        const grav = 640 * s.gravDirY * (s.weightMode === 'LIGHT' ? 0.62 : s.weightMode === 'HEAVY' ? 1.35 : 1);
        s.fvy += grav * dt;
        s.fx += s.fvx * dt;
        s.fy += s.fvy * dt;

        // Bounds
        if (s.fx < WALL_L + 12) {
          s.fx = WALL_L + 12;
          s.fvx = Math.abs(s.fvx) * 0.25;
        }
        if (s.fx > WALL_R - 12) {
          s.fx = WALL_R - 12;
          s.fvx = -Math.abs(s.fvx) * 0.25;
        }
        if (s.gravDirY === 1) {
          if (s.fy >= FLOOR_Y - 28) {
            s.fy = FLOOR_Y - 28;
            s.fvy = 0;
            s.grounded = true;
            s.airJumpsLeft = s.polarity === 'WHITE' ? 1 : 0;
          }
          if (s.fy < CEIL_Y + 18) {
            s.fy = CEIL_Y + 18;
            s.fvy = Math.max(0, s.fvy);
          }
        } else {
          if (s.fy <= CEIL_Y + 28) {
            s.fy = CEIL_Y + 28;
            s.fvy = 0;
            s.grounded = true;
            s.airJumpsLeft = s.polarity === 'WHITE' ? 1 : 0;
          }
          if (s.fy > FLOOR_Y - 28) {
            s.fy = FLOOR_Y - 28;
            s.fvy = Math.min(0, s.fvy);
          }
        }

        // Drawn / zipper platform collision
        if (s.platformActive && s.fvy >= 0 && Math.abs(s.fx - s.platformX) < 36 && s.fy + 28 >= s.platformY && s.fy + 28 <= s.platformY + 14) {
          s.fy = s.platformY - 28;
          s.fvy = 0;
          s.grounded = true;
          s.airJumpsLeft = s.polarity === 'WHITE' ? 1 : 0;
        }
      }

      // Target dummy physics
      if (s.frozenTimer > 0) {
        s.frozenTimer = Math.max(0, s.frozenTimer - dt);
      } else {
        s.tvy += 620 * dt;
        s.tx += s.tvx * dt;
        s.ty += s.tvy * dt;
        s.tvx *= s.patchColor && wid === 'ICE' ? 0.97 : 0.88;
        if (s.ty >= FLOOR_Y - 28) {
          s.ty = FLOOR_Y - 28;
          s.tvy = Math.abs(s.tvy) > 90 ? -s.tvy * 0.32 : 0;
        }
        if (s.tx < WALL_L + 12) {
          s.tx = WALL_L + 12;
          s.tvx = Math.abs(s.tvx) * 0.55;
        }
        if (s.tx > WALL_R - 12) {
          s.tx = WALL_R - 12;
          s.tvx = -Math.abs(s.tvx) * 0.55;
        }
        // Gently slide dummy back toward resting side when idle
        if (Math.abs(s.tvx) < 12 && Math.abs(s.tx - 210) > 10 && s.abilityTimer <= 0) {
          s.tx += (210 - s.tx) * dt * 1.4;
        }
      }

      // Timers
      if (s.swingTimer > 0) s.swingTimer = Math.max(0, s.swingTimer - dt);
      if (s.abilityTimer > 0) s.abilityTimer = Math.max(0, s.abilityTimer - dt);
      if (s.tFlash > 0) s.tFlash = Math.max(0, s.tFlash - dt);
      if (s.cloneTimer > 0) s.cloneTimer = Math.max(0, s.cloneTimer - dt);
      if (s.remoteTimer > 0) s.remoteTimer = Math.max(0, s.remoteTimer - dt);

      // Update projectiles
      for (let i = s.projectiles.length - 1; i >= 0; i -= 1) {
        const p = s.projectiles[i];
        p.life -= dt;
        p.vy += 320 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y >= FLOOR_Y - p.r) {
          p.y = FLOOR_Y - p.r;
          p.vy = -p.vy * 0.4;
          if (p.kind === 'ICE' || p.kind === 'PAINT' || p.kind === 'GLUE') s.patchColor = p.color;
        }
        if (Math.hypot(p.x - s.tx, p.y - s.ty) < 22) {
          s.tvx += Math.sign(p.vx || 1) * (aw ? 220 : 150);
          s.tvy = -120;
          s.tFlash = 0.16;
          spawnBurst(s, p.x, p.y, p.color, 8);
          s.projectiles.splice(i, 1);
          continue;
        }
        if (p.life <= 0 || p.x < 0 || p.x > W) s.projectiles.splice(i, 1);
      }

      // Update particles
      for (let i = s.particles.length - 1; i >= 0; i -= 1) {
        const pt = s.particles[i];
        pt.life -= dt;
        if (pt.kind === 'DOT') {
          pt.vy += 260 * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
        }
        if (pt.life <= 0) s.particles.splice(i, 1);
      }

      // ---- RENDER ----
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = ec >= 50 ? '#F9F7F1' : '#EFECE3';
      ctx.fillRect(0, 0, W, H);

      // Sketch grid lines
      ctx.strokeStyle = 'rgba(17,17,19,0.08)';
      ctx.lineWidth = 1;
      for (let x = 20; x < W; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }

      // Floor + SUCTION wall/ceiling
      ctx.strokeStyle = '#111113';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(WALL_L, FLOOR_Y);
      ctx.lineTo(WALL_R, FLOOR_Y);
      if (wid === 'SUCTION' || s.gravDirY === -1) {
        ctx.moveTo(WALL_R, FLOOR_Y);
        ctx.lineTo(WALL_R, CEIL_Y);
        ctx.lineTo(WALL_L, CEIL_Y);
      }
      ctx.stroke();

      // Floor patch (ICE / PAINT / GLUE)
      if (s.patchColor) {
        ctx.fillStyle = s.patchColor;
        ctx.globalAlpha = 0.65;
        ctx.fillRect(108, FLOOR_Y - 5, 112, 7);
        ctx.globalAlpha = 1;
      }

      // Drawn / Zipper platform
      if (s.platformActive) {
        ctx.fillStyle = accent;
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 2;
        ctx.fillRect(s.platformX - 36, s.platformY, 72, 9);
        ctx.strokeRect(s.platformX - 36, s.platformY, 72, 9);
      }

      // Ability tether line
      if (s.abilityTimer > 0 && ['FISHING_ROD', 'PLUNGER', 'RUBBER_ROPE', 'PUPPET', 'STRETCH', 'GLUE'].includes(wid)) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = wid === 'STRETCH' ? 4 : 2.5;
        ctx.beginPath();
        ctx.moveTo(s.fx + 8, s.fy - 4);
        ctx.lineTo(s.tx, s.ty - 4);
        ctx.stroke();
      }

      // Copy clone
      if (s.cloneTimer > 0) {
        ctx.globalAlpha = 0.45;
        drawStick(ctx, s.cloneX, s.cloneY, accent, s.facing, s.aimAngle, 0, accent, false, false);
        ctx.globalAlpha = 1;
      }

      // Projectiles
      for (const p of s.projectiles) {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#111113';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Fighter + Target dummy
      const swingOff = s.swingTimer > 0 ? Math.sin((s.swingTimer / 0.28) * Math.PI) * 0.9 : 0;
      const bodyFill = s.polarity === 'WHITE' ? '#FFFFFF' : '#111113';
      drawStick(
        ctx,
        s.fx,
        s.fy,
        bodyFill,
        s.facing,
        s.aimAngle - swingOff * s.facing,
        s.moveDir !== 0 ? Math.sin(s.walkPhase) * 6 : 0,
        accent,
        s.wheelActive,
        wid === 'PROPELLER' && !s.grounded,
      );

      // Weight badge if altered
      if (wid === 'WEIGHT' && s.weightMode !== 'NORMAL') {
        ctx.fillStyle = '#111113';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(s.weightMode === 'HEAVY' ? '重' : '軽', s.fx - 5, s.fy - 32);
      }

      // Target dummy
      drawStick(ctx, s.tx, s.ty, s.tFlash > 0 ? accent : '#FFFFFF', -1, Math.PI, 0, '#111113', false, false);
      if (s.frozenTimer > 0) {
        ctx.strokeStyle = ec >= 25 ? '#0EA5E9' : '#111113';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.tx, s.ty, 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (s.remoteTimer > 0) {
        ctx.fillStyle = accent;
        ctx.font = 'bold 12px monospace';
        ctx.fillText('!', s.tx - 2, s.ty - 32);
      }

      // Particles
      for (const pt of s.particles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = a;
        if (pt.kind === 'RING') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r * (1.25 - a * 0.7), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Sync lightweight HUD badge only when airJumps changes
      if (s.airJumpsLeft !== airJumpsUi && s.polarity === 'WHITE') {
        setAirJumpsUi(s.airJumpsLeft);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [weaponId, awakened, effColor, skin, airJumpsUi]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    const s = stateRef.current;
    s.pointerAim = true;
    s.aimAngle = Math.atan2(my - s.fy, mx - s.fx);
    s.facing = mx >= s.fx ? 1 : -1;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.focus();
    handlePointerMove(e);
    triggerAttack(true);
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          tabIndex={0}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => {
            stateRef.current.pointerAim = false;
          }}
          onPointerDown={handlePointerDown}
          className="w-full h-32 border-2 border-[#111113] block cursor-crosshair focus:outline-none focus:ring-2 focus:ring-[#111113]/40 touch-none"
          aria-label="武器動作プレビュー（クリックで攻撃・キーボード操作可）"
        />
        <span className="pointer-events-none absolute top-1 left-1.5 text-[9px] font-mono-num font-bold bg-[#F5F4EE]/90 border border-[#111113]/40 px-1 text-[#111113]">
          {autoMode ? 'AUTO' : 'LIVE'} · {polarityUi === 'WHITE' ? `WHITE x${airJumpsUi + 1}` : 'BLACK'}
        </span>
      </div>

      {/* Compact tactile controls */}
      <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
        <button
          type="button"
          onPointerDown={() => {
            enterManual();
            stateRef.current.moveDir = -1;
          }}
          onPointerUp={() => {
            if (stateRef.current.moveDir === -1) stateRef.current.moveDir = 0;
          }}
          onPointerLeave={() => {
            if (stateRef.current.moveDir === -1) stateRef.current.moveDir = 0;
          }}
          className="h-7 px-2 border border-[#111113] bg-white hover:bg-[#EAE8DF] flex items-center"
          aria-label="左へ移動"
        >
          <ChevronLeft size={13} />
        </button>
        <button
          type="button"
          onPointerDown={() => {
            enterManual();
            stateRef.current.moveDir = 1;
          }}
          onPointerUp={() => {
            if (stateRef.current.moveDir === 1) stateRef.current.moveDir = 0;
          }}
          onPointerLeave={() => {
            if (stateRef.current.moveDir === 1) stateRef.current.moveDir = 0;
          }}
          className="h-7 px-2 border border-[#111113] bg-white hover:bg-[#EAE8DF] flex items-center"
          aria-label="右へ移動"
        >
          <ChevronRight size={13} />
        </button>
        <button
          type="button"
          onClick={doJump}
          className="h-7 px-2 border border-[#111113] bg-white hover:bg-[#EAE8DF]"
        >
          跳躍
        </button>
        <button
          type="button"
          onClick={() => triggerAttack(true)}
          className="h-7 px-2 border border-[#111113] bg-[#111113] text-[#F5F4EE]"
        >
          攻撃
        </button>
        <button
          type="button"
          onClick={() => triggerAbility(true)}
          className="h-7 px-2 border border-[#111113] text-white"
          style={{ backgroundColor: effColor >= 25 ? WEAPONS_BY_ID[weaponId].color : '#3F3F46' }}
        >
          能力 Q
        </button>
        <button
          type="button"
          onClick={togglePolarity}
          className={`h-7 px-2 border border-[#111113] ${
            polarityUi === 'WHITE' ? 'bg-white text-[#111113]' : 'bg-[#111113] text-[#F5F4EE]'
          }`}
        >
          {polarityUi === 'WHITE' ? '白' : '黒'}
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !stateRef.current.autoDemo;
            stateRef.current.autoDemo = next;
            setAutoMode(next);
          }}
          className="h-7 px-1.5 border border-[#111113] bg-[#F5F4EE] hover:bg-[#EAE8DF] flex items-center gap-0.5 ml-auto"
          title={autoMode ? '自動デモを停止' : '自動デモを再開'}
        >
          {autoMode ? <Pause size={11} /> : <Play size={11} />}
          <span>自動</span>
        </button>
        <button
          type="button"
          onClick={resetPreview}
          className="h-7 px-1.5 border border-[#111113] bg-white hover:bg-[#EAE8DF] flex items-center"
          title="リセット"
          aria-label="プレビューをリセット"
        >
          <RotateCcw size={12} />
        </button>
      </div>
    </div>
  );
}

function drawStick(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fill: string,
  facing: 1 | -1,
  aimAngle: number,
  legSwing: number,
  accent: string,
  wheelOn: boolean,
  propellerOn: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#111113';
  ctx.fillStyle = fill;
  ctx.lineWidth = 2.6;

  // Head
  ctx.beginPath();
  ctx.arc(0, -18, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Propeller blades
  if (propellerOn) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    const bw = 10 + Math.abs(Math.sin(performance.now() * 0.03)) * 14;
    ctx.beginPath();
    ctx.moveTo(-bw, -30);
    ctx.lineTo(bw, -30);
    ctx.stroke();
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 2.6;
  }

  // Torso
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(0, 12);
  ctx.stroke();

  // Legs or wheel
  if (wheelOn) {
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 20, 8, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-7 - legSwing, 28);
    ctx.moveTo(0, 12);
    ctx.lineTo(7 + legSwing, 28);
    ctx.stroke();
  }

  // Aimed arm + weapon tip
  const ax = Math.cos(aimAngle) * 18;
  const ay = Math.sin(aimAngle) * 18;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(ax, -4 + ay);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(ax + Math.cos(aimAngle) * 5, -4 + ay + Math.sin(aimAngle) * 5, 4, 0, Math.PI * 2);
  ctx.fill();

  // Tiny facing eye dot
  ctx.fillStyle = fill === '#111113' ? '#F5F4EE' : '#111113';
  ctx.beginPath();
  ctx.arc(facing * 3, -19, 1.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
