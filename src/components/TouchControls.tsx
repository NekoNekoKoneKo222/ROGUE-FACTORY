import React, { useRef, useState } from 'react';
import { CharacterId } from '../shared/types';
import {
  ArrowUp,
  Crosshair,
  Zap,
  Sparkles,
  Hand,
  Send,
  Wind,
  Repeat,
  Footprints,
} from 'lucide-react';

export type TouchOneShotAction =
  | 'grab'
  | 'throw'
  | 'kick'
  | 'special'
  | 'dash'
  | 'switchClone'
  | 'cycleWeapon';

export interface AttackStickState {
  active: boolean;
  autoAim: boolean;
  dx: number;
  dy: number;
}

interface TouchControlsProps {
  characterId: CharacterId;
  specialCooldown: number;
  dashCooldown: number;
  hasWeapon: boolean;
  onMove: (dir: 'left' | 'right' | 'crouch', active: boolean) => void;
  onJump: (active: boolean) => void;
  onAttackStick: (state: AttackStickState) => void;
  onCharge: (active: boolean) => void;
  onAction: (action: TouchOneShotAction) => void;
}

interface HoldButtonProps {
  label: string;
  subLabel?: string;
  className?: string;
  activeClassName?: string;
  children?: React.ReactNode;
  onHoldChange: (active: boolean) => void;
}

function HoldButton({
  label,
  subLabel,
  className = '',
  activeClassName = 'scale-92 brightness-125',
  children,
  onHoldChange,
}: HoldButtonProps) {
  const [pressed, setPressed] = useState(false);

  const start = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setPressed(true);
    onHoldChange(true);
  };

  const end = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!pressed) return;
    setPressed(false);
    onHoldChange(false);
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={`flex flex-col items-center justify-center border font-mono select-none transition-transform duration-75 ${
        pressed ? activeClassName : ''
      } ${className}`}
    >
      {children}
      <span className="text-[10px] font-bold leading-none mt-0.5">{label}</span>
      {subLabel && <span className="text-[8px] opacity-85 leading-none mt-0.5 tabular-nums">{subLabel}</span>}
    </button>
  );
}

interface TapButtonProps {
  label: string;
  subLabel?: string;
  className?: string;
  children?: React.ReactNode;
  onTap: () => void;
}

function TapButton({ label, subLabel, className = '', children, onTap }: TapButtonProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setPressed(true);
        onTap();
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setPressed(false);
      }}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={`flex flex-col items-center justify-center border font-mono select-none transition-transform duration-75 ${
        pressed ? 'scale-92 brightness-125' : ''
      } ${className}`}
    >
      {children}
      <span className="text-[10px] font-bold leading-none mt-0.5">{label}</span>
      {subLabel && <span className="text-[8px] opacity-85 leading-none mt-0.5 tabular-nums">{subLabel}</span>}
    </button>
  );
}

const STICK_MAX_RADIUS = 44;
const MOVE_THRESHOLD = 12;
const CROUCH_THRESHOLD = 24;
const JUMP_FLICK_THRESHOLD = -34;

interface VirtualStickProps {
  onMove: (dir: 'left' | 'right' | 'crouch', active: boolean) => void;
  onJump: (active: boolean) => void;
}

function VirtualStick({ onMove, onJump }: VirtualStickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const stateRef = useRef({ left: false, right: false, crouch: false, jump: false });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [dirs, setDirs] = useState({ left: false, right: false, crouch: false, jump: false });

  const applyVector = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_MAX_RADIUS) {
      const ratio = STICK_MAX_RADIUS / dist;
      dx *= ratio;
      dy *= ratio;
    }
    setKnob({ x: dx, y: dy });

    const nextLeft = dx < -MOVE_THRESHOLD;
    const nextRight = dx > MOVE_THRESHOLD;
    const nextCrouch = dy > CROUCH_THRESHOLD;
    const nextJump = dy < JUMP_FLICK_THRESHOLD;

    const prev = stateRef.current;
    if (nextLeft !== prev.left) {
      prev.left = nextLeft;
      onMove('left', nextLeft);
    }
    if (nextRight !== prev.right) {
      prev.right = nextRight;
      onMove('right', nextRight);
    }
    if (nextCrouch !== prev.crouch) {
      prev.crouch = nextCrouch;
      onMove('crouch', nextCrouch);
    }
    if (nextJump !== prev.jump) {
      prev.jump = nextJump;
      onJump(nextJump);
    }
    setDirs({ left: nextLeft, right: nextRight, crouch: nextCrouch, jump: nextJump });
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    const prev = stateRef.current;
    if (prev.left) onMove('left', false);
    if (prev.right) onMove('right', false);
    if (prev.crouch) onMove('crouch', false);
    if (prev.jump) onJump(false);
    stateRef.current = { left: false, right: false, crouch: false, jump: false };
    setDirs({ left: false, right: false, crouch: false, jump: false });
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="移動スティック"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        setActive(true);
        applyVector(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        applyVector(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) resetStick();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={`relative w-36 h-36 rounded-full border-2 backdrop-blur-xs flex items-center justify-center select-none transition-colors ${
        active
          ? 'bg-slate-900/65 border-amber-300/90 shadow-[0_0_24px_rgba(250,204,21,0.22)]'
          : 'bg-slate-950/55 border-slate-300/65'
      }`}
    >
      {/* ガイド十字 */}
      <span className={`absolute top-2 text-[11px] font-bold leading-none ${dirs.jump ? 'text-yellow-300 scale-125' : 'text-slate-400/80'}`}>▲</span>
      <span className={`absolute bottom-2 text-[11px] font-bold leading-none ${dirs.crouch ? 'text-amber-300 scale-125' : 'text-slate-400/80'}`}>▼</span>
      <span className={`absolute left-2.5 text-[11px] font-bold leading-none ${dirs.left ? 'text-sky-300 scale-125' : 'text-slate-400/80'}`}>◀</span>
      <span className={`absolute right-2.5 text-[11px] font-bold leading-none ${dirs.right ? 'text-sky-300 scale-125' : 'text-slate-400/80'}`}>▶</span>

      {/* 内側の円 */}
      <div className="absolute w-20 h-20 rounded-full border border-slate-400/25 pointer-events-none" />

      {/* ドラッグするノブ */}
      <div
        className={`w-14 h-14 rounded-full border-2 shadow-lg pointer-events-none flex items-center justify-center ${
          active
            ? 'bg-amber-300/90 border-white'
            : 'bg-slate-200/75 border-white/90'
        }`}
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      >
        <div className="w-6 h-6 rounded-full border border-slate-700/40 bg-white/40" />
      </div>
    </div>
  );
}

const ATTACK_STICK_MAX_RADIUS = 40;
const ATTACK_AIM_DEADZONE = 16;

interface AttackStickProps {
  onAttackStick: (state: AttackStickState) => void;
}

function AttackStick({ onAttackStick }: AttackStickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [autoAim, setAutoAim] = useState(false);

  const applyVector = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > ATTACK_STICK_MAX_RADIUS) {
      const ratio = ATTACK_STICK_MAX_RADIUS / dist;
      dx *= ratio;
      dy *= ratio;
    }
    const isAuto = dist <= ATTACK_AIM_DEADZONE;
    setKnob(isAuto ? { x: 0, y: 0 } : { x: dx, y: dy });
    setAutoAim(isAuto);
    onAttackStick({
      active: true,
      autoAim: isAuto,
      dx: isAuto ? 0 : dx,
      dy: isAuto ? 0 : dy,
    });
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setActive(false);
    setAutoAim(false);
    setKnob({ x: 0, y: 0 });
    onAttackStick({ active: false, autoAim: false, dx: 0, dy: 0 });
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="攻撃スティック（そのまま押すとオートエイム）"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        setActive(true);
        // 押し始めはそのままオートエイムで即攻撃
        setKnob({ x: 0, y: 0 });
        setAutoAim(true);
        onAttackStick({ active: true, autoAim: true, dx: 0, dy: 0 });
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        applyVector(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        resetStick();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) resetStick();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={`relative w-[132px] h-[132px] rounded-full border-2 backdrop-blur-xs flex items-center justify-center select-none transition-colors ${
        active
          ? autoAim
            ? 'bg-red-950/65 border-yellow-300 shadow-[0_0_26px_rgba(250,204,21,0.38)]'
            : 'bg-red-950/65 border-red-300 shadow-[0_0_24px_rgba(239,68,68,0.38)]'
          : 'bg-red-950/45 border-red-300/75'
      }`}
    >
      {/* ガイド十字 */}
      <div className="absolute inset-4 rounded-full border border-red-300/25 pointer-events-none" />
      <span className="absolute top-1.5 text-[9px] font-mono font-bold tracking-wider text-yellow-200/90 pointer-events-none">
        {active ? (autoAim ? 'AUTO' : 'AIM') : '攻撃'}
      </span>
      <span className="absolute bottom-1.5 text-[8px] font-mono text-red-100/80 pointer-events-none">
        押=自動
      </span>

      {/* ドラッグするノブ */}
      <div
        className={`w-14 h-14 rounded-full border-2 shadow-lg pointer-events-none flex flex-col items-center justify-center ${
          active
            ? autoAim
              ? 'bg-yellow-400/92 border-white text-slate-950'
              : 'bg-red-500/95 border-white text-white'
            : 'bg-red-600/88 border-red-100 text-white'
        }`}
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      >
        <Crosshair className="w-6 h-6" />
      </div>
    </div>
  );
}

export const TouchControls = React.memo(function TouchControls({
  characterId,
  specialCooldown,
  dashCooldown,
  hasWeapon,
  onMove,
  onJump,
  onAttackStick,
  onCharge,
  onAction,
}: TouchControlsProps) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-end justify-between px-4 pb-1"
      style={{
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* 左親指: アナログスティック + 補助ボタン */}
      <div className="pointer-events-auto flex flex-col gap-2.5 items-start">
        <div className="flex items-center gap-1.5">
          <TapButton
            label={hasWeapon ? '切替' : '武器'}
            onTap={() => onAction('cycleWeapon')}
            className="w-12 h-11 rounded-xl bg-slate-900/75 border-slate-400/70 text-sky-200 backdrop-blur-xs"
          >
            <Repeat className="w-4 h-4" />
          </TapButton>
        </div>

        <VirtualStick onMove={onMove} onJump={onJump} />
      </div>

      {/* 右親指: エルゴノミック配置（大きな丸ボタン + 周囲に補助技） */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {characterId === 'WHITE' && (
            <TapButton
              label="交換"
              onTap={() => onAction('switchClone')}
              className="w-12 h-11 rounded-xl bg-slate-200/85 border-white text-slate-950 backdrop-blur-xs"
            >
              <Repeat className="w-4 h-4" />
            </TapButton>
          )}
          <TapButton
            label="蹴り"
            onTap={() => onAction('kick')}
            className="w-12 h-11 rounded-xl bg-slate-900/75 border-slate-400/70 text-amber-300 backdrop-blur-xs"
          >
            <Footprints className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="掴む"
            onTap={() => onAction('grab')}
            className="w-12 h-11 rounded-xl bg-slate-900/75 border-slate-400/70 text-slate-100 backdrop-blur-xs"
          >
            <Hand className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="投げる"
            onTap={() => onAction('throw')}
            className="w-12 h-11 rounded-xl bg-slate-900/75 border-slate-400/70 text-orange-300 backdrop-blur-xs"
          >
            <Send className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="回避"
            subLabel={dashCooldown > 0 ? `${dashCooldown.toFixed(1)}` : 'OK'}
            onTap={() => onAction('dash')}
            className={`w-12 h-11 rounded-xl backdrop-blur-xs ${
              dashCooldown > 0
                ? 'bg-slate-950/65 border-slate-700 text-slate-400'
                : 'bg-sky-600/80 border-sky-200 text-white'
            }`}
          >
            <Wind className="w-4 h-4" />
          </TapButton>
        </div>

        <div className="flex items-end gap-2.5">
          <div className="flex flex-col items-center gap-2">
            <TapButton
              label="特殊"
              subLabel={specialCooldown > 0 ? `${specialCooldown.toFixed(1)}` : 'R'}
              onTap={() => onAction('special')}
              className={`w-14 h-14 rounded-full backdrop-blur-xs ${
                specialCooldown > 0
                  ? 'bg-slate-950/70 border-slate-600 text-slate-400'
                  : 'bg-orange-500/90 border-orange-200 text-white shadow-lg'
              }`}
            >
              <Zap className="w-5 h-5" />
            </TapButton>
            <HoldButton
              label="溜め"
              onHoldChange={onCharge}
              className="w-14 h-14 rounded-full bg-amber-400/88 border-amber-100 text-slate-950 backdrop-blur-xs"
            >
              <Sparkles className="w-5 h-5" />
            </HoldButton>
          </div>

          <AttackStick onAttackStick={onAttackStick} />

          <HoldButton
            label="跳ぶ"
            onHoldChange={onJump}
            className="w-16 h-16 rounded-full bg-blue-600/88 border-blue-100 text-white shadow-lg mb-4 backdrop-blur-xs"
          >
            <ArrowUp className="w-7 h-7" />
          </HoldButton>
        </div>
      </div>
    </div>
  );
});
