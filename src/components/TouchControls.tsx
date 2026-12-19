import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { ArrowUp, Hand, Package, RefreshCw, Swords, Wind, X } from 'lucide-react';
import type { FighterInput, WeaponId } from '../shared/types.ts';
import type { AimActionKind } from '../game/renderer.ts';
import type { HudSnapshot, TouchAimGesture, TouchPulseKey, TouchPulseOptions } from '../game/controller.ts';
import { WeaponIcon } from './WeaponIcon.tsx';

interface TouchControlsProps {
  hudLocal: HudSnapshot['local'];
  colorLevel: number;
  onChange: (patch: Partial<FighterInput> & { aimActive?: boolean }) => void;
  onFirePulse: (key: TouchPulseKey, opts?: TouchPulseOptions) => void;
  onLockAim: (angle?: number, autoAim?: boolean, durationMs?: number) => void;
  onAimPreview: (gesture: TouchAimGesture | null) => void;
}

interface ActionStickState {
  pointerId: number | null;
  originX: number;
  originY: number;
  dragged: boolean;
  cancelled: boolean;
  angle: number;
  power: number;
  downAt: number;
}

const STICK_DRAG_THRESHOLD = 20;
const STICK_CANCEL_RADIUS = 14;
const STICK_MAX_R = 40;
const MOVE_MAX_R = 44;
const MOVE_JUMP_THRESHOLD = -32;

function hapticTap(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export function TouchControls({
  hudLocal,
  colorLevel,
  onChange,
  onFirePulse,
  onLockAim,
  onAimPreview,
}: TouchControlsProps) {
  // Left floating movement joystick (DOM transforms via refs to avoid React re-renders per frame)
  const movePtr = useRef<number | null>(null);
  const moveCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const moveZoneRef = useRef<HTMLDivElement | null>(null);
  const moveRingRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const moveJumpActive = useRef(false);
  const [moveEngaged, setMoveEngaged] = useState(false);
  const [moveJumpLit, setMoveJumpLit] = useState(false);

  // Action stick refs (ATK, SKILL, GRAB) — direct DOM knob transforms for 60-120fps touch feel
  const atkKnobRef = useRef<HTMLDivElement | null>(null);
  const skillKnobRef = useRef<HTMLDivElement | null>(null);
  const grabKnobRef = useRef<HTMLDivElement | null>(null);
  const atkState = useRef<ActionStickState>({
    pointerId: null, originX: 0, originY: 0, dragged: false, cancelled: false, angle: 0, power: 0, downAt: 0,
  });
  const skillState = useRef<ActionStickState>({
    pointerId: null, originX: 0, originY: 0, dragged: false, cancelled: false, angle: 0, power: 0, downAt: 0,
  });
  const grabState = useRef<ActionStickState>({
    pointerId: null, originX: 0, originY: 0, dragged: false, cancelled: false, angle: 0, power: 0, downAt: 0,
  });

  // Discrete UI state (only flips on engage/cancel/release — never on pointer move)
  const [atkUi, setAtkUi] = useState<'IDLE' | 'AUTO' | 'AIM' | 'CANCEL'>('IDLE');
  const [skillUi, setSkillUi] = useState<'IDLE' | 'AUTO' | 'AIM' | 'CANCEL'>('IDLE');
  const [grabUi, setGrabUi] = useState<'IDLE' | 'HOLD' | 'AIM'>('IDLE');
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const btnPtrs = useRef<Record<string, number | null>>({});

  // Clear all active touches safely on unmount
  useEffect(() => {
    return () => {
      onAimPreview(null);
      onChange({ moveX: 0, jump: false, leftAction: false, limp: false, aimActive: false });
    };
  }, [onAimPreview, onChange]);

  const activeWeaponId: WeaponId = hudLocal?.heldWeaponType ?? hudLocal?.chosenWeapon ?? 'EMPTY_HAND';
  const hasWeapon = Boolean(hudLocal?.heldWeaponType);
  const inAttackRange = Boolean(hudLocal?.inAttackRange);
  const inGrabRange = Boolean(hudLocal?.inGrabRange);
  const pickupNearby = Boolean(hudLocal?.pickupNearby);
  const abilityCd = hudLocal?.abilityCd ?? 0;
  const abilityMaxCd = Math.max(0.1, hudLocal?.abilityMaxCd ?? 1);
  const abilityReady = abilityCd <= 0.01;
  const abilityProgress = abilityReady ? 1 : Math.max(0, Math.min(1, 1 - abilityCd / abilityMaxCd));
  const polarityCd = hudLocal?.polarityCd ?? 0;
  const polarity = hudLocal?.polarity ?? 'BLACK';
  const hasColor = colorLevel >= 25;
  const isSuction = activeWeaponId === 'SUCTION';
  const suctionOn = Boolean(hudLocal?.suctionOn);
  const suctionMode = hudLocal?.suctionMode ?? 'PRECISE';
  const suctionCd = hudLocal?.suctionCd ?? 0;

  // --- Secondary hold/pulse button helpers ---
  const setHoldBtn = (key: 'jump' | 'limp', label: string, down: boolean) => {
    setPressed((prev) => (prev[label] === down ? prev : { ...prev, [label]: down }));
    onChange({ [key]: down });
  };

  const makeHoldHandlers = (key: 'jump' | 'limp', label: string) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      btnPtrs.current[label] = e.pointerId;
      setHoldBtn(key, label, true);
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (btnPtrs.current[label] === e.pointerId) {
        btnPtrs.current[label] = null;
        setHoldBtn(key, label, false);
      }
    },
    onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => {
      if (btnPtrs.current[label] === e.pointerId) {
        btnPtrs.current[label] = null;
        setHoldBtn(key, label, false);
      }
    },
    onLostPointerCapture: () => {
      if (btnPtrs.current[label] !== null) {
        btnPtrs.current[label] = null;
        setHoldBtn(key, label, false);
      }
    },
  });

  const makePulseHandlers = (key: TouchPulseKey, label: string) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      btnPtrs.current[label] = e.pointerId;
      setPressed((prev) => ({ ...prev, [label]: true }));
      onFirePulse(key, { autoAim: key === 'interact' });
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (btnPtrs.current[label] === e.pointerId) {
        btnPtrs.current[label] = null;
        setPressed((prev) => ({ ...prev, [label]: false }));
      }
    },
    onPointerCancel: () => {
      btnPtrs.current[label] = null;
      setPressed((prev) => ({ ...prev, [label]: false }));
    },
    onLostPointerCapture: () => {
      btnPtrs.current[label] = null;
      setPressed((prev) => ({ ...prev, [label]: false }));
    },
  });

  // --- Left floating virtual joystick (anchors under thumb + up-flick jumps) ---
  const handleMoveDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (movePtr.current !== null || !moveZoneRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const zoneRect = moveZoneRef.current.getBoundingClientRect();
    movePtr.current = e.pointerId;
    moveCenter.current = { x: e.clientX, y: e.clientY };

    // Anchor floating ring directly at touch origin (clamped slightly inside zone)
    const ox = e.clientX - zoneRect.left;
    const oy = e.clientY - zoneRect.top;
    if (moveRingRef.current) {
      moveRingRef.current.style.left = `${ox}px`;
      moveRingRef.current.style.top = `${oy}px`;
      moveRingRef.current.style.transform = 'translate(-50%, -50%)';
    }
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    setMoveEngaged(true);
    updateMove(e.clientX, e.clientY);
  };

  const updateMove = (cx: number, cy: number) => {
    const dx = cx - moveCenter.current.x;
    const dy = cy - moveCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(MOVE_MAX_R, dist);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 1 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 1 ? Math.sin(ang) * clamped : 0;

    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = `translate(${kx}px, ${ky}px)`;
    }

    const normX = Math.max(-1, Math.min(1, kx / MOVE_MAX_R));
    const moveX = Math.abs(normX) < 0.14 ? 0 : normX;
    // Pushing sharply upward triggers jump naturally like Brawl Stars/platform brawlers
    const shouldJump = dy < MOVE_JUMP_THRESHOLD && Math.abs(dy) > Math.abs(dx) * 0.72;
    if (shouldJump !== moveJumpActive.current) {
      moveJumpActive.current = shouldJump;
      setMoveJumpLit(shouldJump);
    }
    onChange({ moveX, jump: shouldJump || Boolean(btnPtrs.current.JUMP !== null && btnPtrs.current.JUMP !== undefined) });
  };

  const releaseMove = () => {
    movePtr.current = null;
    if (moveRingRef.current) {
      moveRingRef.current.style.left = '50%';
      moveRingRef.current.style.top = '50%';
      moveRingRef.current.style.transform = 'translate(-50%, -50%)';
    }
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = 'translate(0px, 0px)';
    }
    moveJumpActive.current = false;
    setMoveEngaged(false);
    setMoveJumpLit(false);
    onChange({ moveX: 0, jump: Boolean(btnPtrs.current.JUMP !== null && btnPtrs.current.JUMP !== undefined) });
  };

  // --- Brawl Stars Aim-and-Release stick factory (for ATK & SKILL) ---
  const createAimStick = (
    kind: Extract<AimActionKind, 'ATK' | 'SKILL'>,
    pulseKey: 'rightAction' | 'ability',
    stateRef: typeof atkState,
    knobRef: typeof atkKnobRef,
    setUi: (s: 'IDLE' | 'AUTO' | 'AIM' | 'CANCEL') => void,
  ) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (stateRef.current.pointerId !== null) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = e.currentTarget.getBoundingClientRect();
      stateRef.current = {
        pointerId: e.pointerId,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
        dragged: false,
        cancelled: false,
        angle: 0,
        power: 0.4,
        downAt: performance.now(),
      };
      if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
      setUi('AUTO');
      onAimPreview({
        active: true,
        kind,
        angle: 0,
        power: 0.55,
        cancelled: false,
        autoAim: true,
      });
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const st = stateRef.current;
      if (st.pointerId !== e.pointerId) return;
      const dx = e.clientX - st.originX;
      const dy = e.clientY - st.originY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(STICK_MAX_R, dist);
      const ang = Math.atan2(dy, dx);
      if (knobRef.current) {
        knobRef.current.style.transform = `translate(${dist > 1 ? Math.cos(ang) * clamped : 0}px, ${dist > 1 ? Math.sin(ang) * clamped : 0}px)`;
      }

      if (!st.dragged && dist >= STICK_DRAG_THRESHOLD) {
        st.dragged = true;
      }

      if (st.dragged) {
        const cancelled = dist < STICK_CANCEL_RADIUS;
        st.cancelled = cancelled;
        st.angle = ang;
        st.power = Math.max(0.25, Math.min(1, dist / STICK_MAX_R));
        setUi(cancelled ? 'CANCEL' : 'AIM');
        onAimPreview({
          active: true,
          kind,
          angle: ang,
          power: st.power,
          cancelled,
          autoAim: false,
        });
      }
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const st = stateRef.current;
      if (st.pointerId !== e.pointerId) return;
      st.pointerId = null;
      if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
      setUi('IDLE');
      onAimPreview(null);

      if (st.dragged) {
        if (!st.cancelled) {
          hapticTap(10);
          onFirePulse(pulseKey, { angle: st.angle });
        }
      } else {
        // Quick tap: Brawl Stars instant auto-aim toward nearest living opponent!
        hapticTap(10);
        onFirePulse(pulseKey, { autoAim: true });
      }
    },
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => {
      if (stateRef.current.pointerId === e.pointerId) {
        stateRef.current.pointerId = null;
        if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
        setUi('IDLE');
        onAimPreview(null);
      }
    },
    onLostPointerCapture: () => {
      if (stateRef.current.pointerId !== null) {
        stateRef.current.pointerId = null;
        if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
        setUi('IDLE');
        onAimPreview(null);
      }
    },
  });

  // --- GRAB stick: hold to grab immediately, drag to aim throw, release to throw in exact direction ---
  const grabHandlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (grabState.current.pointerId !== null) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const rect = e.currentTarget.getBoundingClientRect();
      grabState.current = {
        pointerId: e.pointerId,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
        dragged: false,
        cancelled: false,
        angle: 0,
        power: 0.5,
        downAt: performance.now(),
      };
      if (grabKnobRef.current) grabKnobRef.current.style.transform = 'translate(0px, 0px)';
      setGrabUi('HOLD');
      onLockAim(undefined, true, 160);
      onChange({ leftAction: true });
      onAimPreview({
        active: true,
        kind: 'GRAB',
        angle: 0,
        power: 0.5,
        cancelled: false,
        autoAim: true,
      });
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const st = grabState.current;
      if (st.pointerId !== e.pointerId) return;
      const dx = e.clientX - st.originX;
      const dy = e.clientY - st.originY;
      const dist = Math.hypot(dx, dy);
      const maxR = 30;
      const clamped = Math.min(maxR, dist);
      const ang = Math.atan2(dy, dx);
      if (grabKnobRef.current) {
        grabKnobRef.current.style.transform = `translate(${dist > 1 ? Math.cos(ang) * clamped : 0}px, ${dist > 1 ? Math.sin(ang) * clamped : 0}px)`;
      }
      if (dist >= 12) {
        st.dragged = true;
        st.angle = ang;
        st.power = Math.max(0.3, Math.min(1, dist / maxR));
        setGrabUi('AIM');
        onChange({ aimAngle: ang, aimActive: true });
        onAimPreview({
          active: true,
          kind: 'GRAB',
          angle: ang,
          power: st.power,
          cancelled: false,
          autoAim: false,
        });
      }
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const st = grabState.current;
      if (st.pointerId !== e.pointerId) return;
      st.pointerId = null;
      if (grabKnobRef.current) grabKnobRef.current.style.transform = 'translate(0px, 0px)';
      setGrabUi('IDLE');
      onAimPreview(null);
      if (st.dragged) {
        onLockAim(st.angle, false, 140);
      } else {
        onLockAim(undefined, true, 140);
      }
      onChange({ leftAction: false });
    },
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => {
      if (grabState.current.pointerId === e.pointerId) {
        grabState.current.pointerId = null;
        if (grabKnobRef.current) grabKnobRef.current.style.transform = 'translate(0px, 0px)';
        setGrabUi('IDLE');
        onAimPreview(null);
        onChange({ leftAction: false });
      }
    },
    onLostPointerCapture: () => {
      if (grabState.current.pointerId !== null) {
        grabState.current.pointerId = null;
        if (grabKnobRef.current) grabKnobRef.current.style.transform = 'translate(0px, 0px)';
        setGrabUi('IDLE');
        onAimPreview(null);
        onChange({ leftAction: false });
      }
    },
  };

  const atkHandlers = createAimStick('ATK', 'rightAction', atkState, atkKnobRef, setAtkUi);
  const skillHandlers = createAimStick('SKILL', 'ability', skillState, skillKnobRef, setSkillUi);

  const cdCircumference = 2 * Math.PI * 30;
  const cdDashOffset = cdCircumference * (1 - abilityProgress);

  const utilBtnCls = (label: string, dark = false) =>
    `game-touch-surface h-11 min-w-[48px] px-2 rounded-full border-2 border-[#111113] font-display text-[10px] leading-none flex items-center justify-center gap-1 select-none shadow-[2px_2px_0_#111113] transition-colors ${
      pressed[label]
        ? 'bg-[#D92638] text-white translate-y-[1px] shadow-none'
        : dark
          ? 'bg-[#111113]/90 text-[#F5F4EE]'
          : 'bg-[#F5F4EE]/88 text-[#111113]'
    }`;

  return (
    <div
      className="game-touch-surface absolute inset-x-0 bottom-0 pointer-events-none flex items-end justify-between px-3 sm:px-5 pb-[max(0.65rem,env(safe-area-inset-bottom))]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* LEFT: Compact Utility Pills + Brawl Stars Floating Movement Stick */}
      <div className="pointer-events-auto flex flex-col items-start gap-1.5">
        <div className="flex items-center gap-1.5 pl-1">
          <button type="button" className={utilBtnCls('LIMP')} {...makeHoldHandlers('limp', 'LIMP')} aria-label="脱力">
            <Wind size={13} />
            <span>脱力</span>
          </button>

          <button
            type="button"
            className={`relative ${utilBtnCls('FLIP', polarity === 'BLACK')}`}
            {...makePulseHandlers('polarityFlip', 'FLIP')}
            aria-label="白黒反転"
          >
            <RefreshCw size={12} />
            <span>{polarity === 'BLACK' ? '黒' : '白'}</span>
            {polarityCd > 0.05 && (
              <span className="absolute inset-0 rounded-full bg-[#111113]/80 text-[#F5F4EE] font-mono-num text-[11px] flex items-center justify-center">
                {polarityCd.toFixed(1)}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`game-touch-surface h-11 min-w-[54px] px-2.5 rounded-full border-2 border-[#111113] font-display text-[10px] leading-none flex items-center justify-center gap-1 select-none shadow-[2px_2px_0_#111113] transition-all ${
              pressed.PICK
                ? 'bg-[#D92638] text-white translate-y-[1px] shadow-none'
                : pickupNearby
                  ? 'bg-[#F59E0B] text-[#111113] scale-105'
                  : hasWeapon
                    ? 'bg-[#F5F4EE]/88 text-[#111113]'
                    : 'bg-[#F5F4EE]/50 text-[#52525B] opacity-55'
            }`}
            {...makePulseHandlers('interact', 'PICK')}
            aria-label={pickupNearby ? '武器を拾う' : hasWeapon ? '武器を投げる' : '拾う・投げる'}
          >
            <Package size={13} />
            <span>{pickupNearby ? '拾う' : hasWeapon ? '投げる' : '拾/投'}</span>
          </button>

          {isSuction && (
            <button
              type="button"
              className={`game-touch-surface h-11 min-w-[54px] px-2.5 rounded-full border-2 border-[#111113] font-display text-[10px] leading-none flex items-center justify-center gap-1 select-none shadow-[2px_2px_0_#111113] transition-colors ${
                pressed.MODE
                  ? 'bg-[#111113] text-[#F5F4EE] translate-y-[1px] shadow-none'
                  : hasColor
                    ? 'bg-[#06B6D4] text-white'
                    : 'bg-[#F5F4EE]/92 text-[#111113]'
              }`}
              {...makePulseHandlers('modeSwitch', 'MODE')}
              aria-label="吸着モード切替"
            >
              <span>{suctionMode === 'PRECISE' ? 'PRE' : 'AVG'}</span>
            </button>
          )}
        </div>

        {/* Floating Movement Pad — touch anywhere inside to anchor stick under thumb */}
        <div
          ref={moveZoneRef}
          onPointerDown={handleMoveDown}
          onPointerMove={(e) => {
            if (movePtr.current === e.pointerId) updateMove(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (movePtr.current === e.pointerId) releaseMove();
          }}
          onPointerCancel={releaseMove}
          onLostPointerCapture={releaseMove}
          className="game-touch-surface relative w-36 h-36 sm:w-44 sm:h-44 rounded-3xl"
          aria-label="移動スティック（上でジャンプ）"
        >
          <div
            ref={moveRingRef}
            style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}
            className={`pointer-events-none absolute w-28 h-28 sm:w-32 sm:h-32 rounded-full border-2 border-[#111113] flex items-center justify-center transition-opacity ${
              moveEngaged ? 'bg-[#F5F4EE]/70 opacity-100' : 'bg-[#F5F4EE]/42 opacity-80'
            }`}
          >
            {/* Subtle upward jump chevron */}
            <ArrowUp
              size={14}
              className={`absolute top-1.5 transition-colors ${
                moveJumpLit ? 'text-[#D92638]' : 'text-[#111113]/35'
              }`}
            />
            <div className="w-1 h-4 bg-[#111113]/15 absolute left-3 rounded-full" />
            <div className="w-1 h-4 bg-[#111113]/15 absolute right-3 rounded-full" />
            <div
              ref={moveKnobRef}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-[#F5F4EE] shadow-[0_2px_0_rgba(17,17,19,0.45)] flex items-center justify-center ${
                moveJumpLit ? 'bg-[#D92638]' : 'bg-[#111113]/92'
              }`}
            >
              <div className="w-4 h-4 rounded-full border border-[#F5F4EE]/40" />
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Spacious Brawl Stars Thumb-Arc Controls (ATK / SKILL / GRAB / JUMP) */}
      <div className="pointer-events-auto relative w-[206px] h-[196px] sm:w-[238px] sm:h-[222px]">
        {/* JUMP button — upper right above ATK with clear gap */}
        <button
          type="button"
          {...makeHoldHandlers('jump', 'JUMP')}
          aria-label="ジャンプ"
          className={`game-touch-surface absolute right-1 top-0 w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full border-[2.5px] border-[#111113] flex flex-col items-center justify-center shadow-[3px_3px_0_#111113] select-none transition-colors ${
            pressed.JUMP
              ? 'bg-[#111113] text-[#F5F4EE] translate-y-[1px] shadow-none'
              : 'bg-[#F5F4EE]/92 text-[#111113]'
          }`}
        >
          <ArrowUp size={20} strokeWidth={2.8} />
          <span className="font-display text-[9px] leading-none mt-0.5">JUMP</span>
        </button>

        {/* SKILL (Super) aim-and-release joystick — upper left of ATK */}
        <div
          {...skillHandlers}
          role="button"
          aria-label="武器スキル（タップで自動照準・ドラッグで照準）"
          className={`game-touch-surface absolute left-3 top-2 sm:left-4 sm:top-3 w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-full border-[2.5px] border-[#111113] flex items-center justify-center shadow-[3px_3px_0_#111113] select-none transition-transform ${
            skillUi === 'CANCEL'
              ? 'bg-[#B91C1C]/90'
              : abilityReady
                ? hasColor
                  ? 'bg-[#F59E0B] ring-2 ring-[#F5F4EE]'
                  : 'bg-[#111113]/92 ring-2 ring-[#F5F4EE]'
                : 'bg-[#F5F4EE]/70 opacity-80'
          }`}
        >
          {/* SVG cooldown ring */}
          <svg className="pointer-events-none absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 68 68">
            <circle cx="34" cy="34" r="30" fill="none" stroke="rgba(17,17,19,0.16)" strokeWidth="4" />
            <circle
              cx="34"
              cy="34"
              r="30"
              fill="none"
              stroke={abilityReady ? '#F5F4EE' : '#111113'}
              strokeWidth="4"
              strokeDasharray={cdCircumference}
              strokeDashoffset={cdDashOffset}
              strokeLinecap="round"
            />
          </svg>

          <div
            ref={skillKnobRef}
            className={`pointer-events-none w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-[#111113] flex flex-col items-center justify-center ${
              skillUi === 'CANCEL'
                ? 'bg-[#B91C1C] text-white'
                : skillUi === 'AIM' || skillUi === 'AUTO'
                  ? 'bg-[#F5F4EE] text-[#111113] scale-105'
                  : abilityReady
                    ? 'bg-[#F5F4EE] text-[#111113]'
                    : 'bg-[#E5E4DC] text-[#52525B]'
            }`}
          >
            {skillUi === 'CANCEL' ? (
              <X size={20} strokeWidth={3} />
            ) : !abilityReady ? (
              <span className="font-mono-num font-black text-sm leading-none">{abilityCd.toFixed(1)}</span>
            ) : (
              <WeaponIcon weaponId={activeWeaponId} size={28} colored={hasColor} />
            )}
          </div>
          <span
            className={`pointer-events-none absolute -bottom-1.5 px-1.5 py-0.5 text-[8px] font-display leading-none border border-[#111113] ${
              isSuction && suctionCd > 0.01
                ? 'bg-[#D92638] text-white'
                : isSuction && suctionOn
                  ? hasColor
                    ? 'bg-[#06B6D4] text-white'
                    : 'bg-[#111113] text-[#F5F4EE]'
                  : abilityReady
                    ? 'bg-[#111113] text-[#F5F4EE]'
                    : 'bg-[#F5F4EE] text-[#52525B]'
            }`}
          >
            {isSuction
              ? suctionCd > 0.01
                ? `${suctionCd.toFixed(1)}s`
                : suctionOn
                  ? 'ON'
                  : 'OFF'
              : abilityReady
                ? 'OK'
                : 'SKILL'}
          </span>
        </div>

        {/* Context-smart GRAB / THROW stick — lights up when enemy is in grab range */}
        <div
          {...grabHandlers}
          role="button"
          aria-label="つかみ・投げ（長押しでつかみ・ドラッグで投げ方向）"
          className={`game-touch-surface absolute left-0 bottom-2 w-[60px] h-[60px] sm:w-[68px] sm:h-[68px] rounded-full border-[2.5px] border-[#111113] flex items-center justify-center shadow-[3px_3px_0_#111113] select-none transition-all ${
            grabUi !== 'IDLE'
              ? hasColor
                ? 'bg-[#1D56B8] opacity-100 scale-105'
                : 'bg-[#111113] opacity-100 scale-105'
              : inGrabRange
                ? hasColor
                  ? 'bg-[#1D56B8]/92 opacity-100 ring-2 ring-[#F5F4EE] scale-105'
                  : 'bg-[#111113]/92 opacity-100 ring-2 ring-[#F5F4EE] scale-105'
                : 'bg-[#F5F4EE]/70 opacity-58'
          }`}
        >
          <div
            ref={grabKnobRef}
            className={`pointer-events-none w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 border-[#111113] flex flex-col items-center justify-center ${
              grabUi !== 'IDLE' || inGrabRange ? 'bg-[#F5F4EE] text-[#111113]' : 'bg-white text-[#52525B]'
            }`}
          >
            <Hand size={17} strokeWidth={2.5} />
            <span className="font-display text-[8px] leading-none mt-0.5">つかみ</span>
          </div>
        </div>

        {/* ATK Primary Attack aim-and-release joystick — big anchor under right thumb */}
        <div
          {...atkHandlers}
          role="button"
          aria-label="攻撃（タップで自動照準・ドラッグで照準・離して攻撃）"
          className={`game-touch-surface absolute right-0 bottom-0 w-[90px] h-[90px] sm:w-[100px] sm:h-[100px] rounded-full border-[3px] border-[#111113] flex items-center justify-center shadow-[4px_4px_0_#111113] select-none transition-all ${
            atkUi === 'CANCEL'
              ? 'bg-[#B91C1C]/90'
              : atkUi === 'AIM' || atkUi === 'AUTO'
                ? 'bg-[#D92638] scale-105'
                : inAttackRange
                  ? 'bg-[#D92638] ring-[3px] ring-[#F5F4EE]'
                  : hasColor
                    ? 'bg-[#D92638]/92'
                    : 'bg-[#111113]/92'
          }`}
        >
          <div className={`pointer-events-none absolute inset-1.5 rounded-full border border-dashed ${inAttackRange ? 'border-[#F5F4EE]/85' : 'border-[#F5F4EE]/45'}`} />
          <div
            ref={atkKnobRef}
            className={`pointer-events-none w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-[#111113] flex flex-col items-center justify-center shadow-[0_2px_0_rgba(17,17,19,0.35)] ${
              atkUi === 'CANCEL'
                ? 'bg-[#B91C1C] text-white'
                : atkUi === 'AIM' || atkUi === 'AUTO'
                  ? 'bg-[#F5F4EE] text-[#111113] scale-105'
                  : 'bg-[#F5F4EE] text-[#111113]'
            }`}
          >
            {atkUi === 'CANCEL' ? (
              <>
                <X size={22} strokeWidth={3} />
                <span className="font-display text-[8px] leading-none">取消</span>
              </>
            ) : (
              <>
                <Swords size={22} strokeWidth={2.6} />
                <span className="font-display text-[10px] leading-none mt-0.5">
                  {inAttackRange ? 'HIT!' : 'ATK'}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
