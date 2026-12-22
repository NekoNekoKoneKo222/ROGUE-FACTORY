import React, { useState } from 'react';
import { CharacterId } from '../shared/types';
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  Crosshair,
  Zap,
  Sparkles,
  Hand,
  Send,
  Wind,
  Repeat,
  DoorOpen,
  FolderOpen,
  Footprints,
} from 'lucide-react';

export type TouchOneShotAction =
  | 'grab'
  | 'throw'
  | 'kick'
  | 'special'
  | 'dash'
  | 'possess'
  | 'switchClone'
  | 'cycleWeapon'
  | 'openApp';

interface TouchControlsProps {
  characterId: CharacterId;
  specialCooldown: number;
  dashCooldown: number;
  possessing: boolean;
  hasWeapon: boolean;
  onMove: (dir: 'left' | 'right' | 'crouch', active: boolean) => void;
  onJump: (active: boolean) => void;
  onAttack: (active: boolean) => void;
  onCharge: (active: boolean) => void;
  onAction: (action: TouchOneShotAction) => void;
}

interface HoldButtonProps {
  label: string;
  subLabel?: string;
  className?: string;
  activeClassName?: string;
  disabled?: boolean;
  children?: React.ReactNode;
  onHoldChange: (active: boolean) => void;
}

function HoldButton({
  label,
  subLabel,
  className = '',
  activeClassName = 'scale-95 brightness-125',
  disabled = false,
  children,
  onHoldChange,
}: HoldButtonProps) {
  const [pressed, setPressed] = useState(false);

  const start = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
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
      className={`flex flex-col items-center justify-center rounded-xl border font-mono select-none transition-transform duration-75 ${
        pressed ? activeClassName : ''
      } ${className}`}
    >
      {children}
      <span className="text-[10px] font-bold leading-none mt-0.5">{label}</span>
      {subLabel && <span className="text-[8px] opacity-80 leading-none mt-0.5 tabular-nums">{subLabel}</span>}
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
      className={`flex flex-col items-center justify-center rounded-xl border font-mono select-none transition-transform duration-75 ${
        pressed ? 'scale-95 brightness-125' : ''
      } ${className}`}
    >
      {children}
      <span className="text-[10px] font-bold leading-none mt-0.5">{label}</span>
      {subLabel && <span className="text-[8px] opacity-80 leading-none mt-0.5 tabular-nums">{subLabel}</span>}
    </button>
  );
}

export function TouchControls({
  characterId,
  specialCooldown,
  dashCooldown,
  possessing,
  hasWeapon,
  onMove,
  onJump,
  onAttack,
  onCharge,
  onAction,
}: TouchControlsProps) {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-12 z-20 flex items-end justify-between px-3 pb-1"
      style={{ paddingLeft: 'max(0.75rem, env(safe-area-inset-left))', paddingRight: 'max(0.75rem, env(safe-area-inset-right))' }}
    >
      {/* 左親指: 移動 + 補助アクション */}
      <div className="pointer-events-auto flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <TapButton
            label={hasWeapon ? '武器切替' : '武器'}
            onTap={() => onAction('cycleWeapon')}
            className="w-12 h-11 bg-slate-900/75 border-slate-500/70 text-sky-200 backdrop-blur-xs"
          >
            <Repeat className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="アプリ"
            onTap={() => onAction('openApp')}
            className="w-12 h-11 bg-slate-900/75 border-slate-500/70 text-slate-100 backdrop-blur-xs"
          >
            <FolderOpen className="w-4 h-4" />
          </TapButton>
          <TapButton
            label={possessing ? '脱出' : '窓入'}
            onTap={() => onAction('possess')}
            className={`w-12 h-11 backdrop-blur-xs ${
              possessing
                ? 'bg-orange-500/80 border-orange-300 text-white'
                : 'bg-slate-900/75 border-slate-500/70 text-slate-100'
            }`}
          >
            <DoorOpen className="w-4 h-4" />
          </TapButton>
        </div>

        <div className="flex items-center gap-2">
          <HoldButton
            label="左"
            onHoldChange={(a) => onMove('left', a)}
            className="w-16 h-16 bg-slate-950/70 border-slate-400/70 text-white backdrop-blur-xs"
          >
            <ArrowLeft className="w-6 h-6" />
          </HoldButton>
          <HoldButton
            label="降"
            onHoldChange={(a) => onMove('crouch', a)}
            className="w-14 h-16 bg-slate-950/70 border-slate-500/70 text-slate-200 backdrop-blur-xs"
          >
            <ArrowDown className="w-5 h-5" />
          </HoldButton>
          <HoldButton
            label="右"
            onHoldChange={(a) => onMove('right', a)}
            className="w-16 h-16 bg-slate-950/70 border-slate-400/70 text-white backdrop-blur-xs"
          >
            <ArrowRight className="w-6 h-6" />
          </HoldButton>
        </div>
      </div>

      {/* 右親指: 戦闘・ジャンプ・ウィンドウ操作 */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {characterId === 'WHITE' && (
            <TapButton
              label="交換"
              onTap={() => onAction('switchClone')}
              className="w-12 h-11 bg-slate-200/80 border-white text-slate-950 backdrop-blur-xs"
            >
              <Repeat className="w-4 h-4" />
            </TapButton>
          )}
          <TapButton
            label="蹴り"
            onTap={() => onAction('kick')}
            className="w-12 h-11 bg-slate-900/75 border-slate-500/70 text-amber-300 backdrop-blur-xs"
          >
            <Footprints className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="掴む"
            onTap={() => onAction('grab')}
            className="w-12 h-11 bg-slate-900/75 border-slate-500/70 text-slate-100 backdrop-blur-xs"
          >
            <Hand className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="投げる"
            onTap={() => onAction('throw')}
            className="w-12 h-11 bg-slate-900/75 border-slate-500/70 text-orange-300 backdrop-blur-xs"
          >
            <Send className="w-4 h-4" />
          </TapButton>
          <TapButton
            label="回避"
            subLabel={dashCooldown > 0 ? `${dashCooldown.toFixed(1)}` : 'OK'}
            onTap={() => onAction('dash')}
            className={`w-12 h-11 backdrop-blur-xs ${
              dashCooldown > 0
                ? 'bg-slate-950/60 border-slate-700 text-slate-400'
                : 'bg-sky-600/75 border-sky-300/80 text-white'
            }`}
          >
            <Wind className="w-4 h-4" />
          </TapButton>
        </div>

        <div className="flex items-center gap-2">
          <HoldButton
            label="溜め"
            onHoldChange={onCharge}
            className="w-14 h-14 bg-amber-500/75 border-amber-200/80 text-slate-950 backdrop-blur-xs"
          >
            <Sparkles className="w-5 h-5" />
          </HoldButton>
          <TapButton
            label="特殊"
            subLabel={specialCooldown > 0 ? `${specialCooldown.toFixed(1)}` : 'R'}
            onTap={() => onAction('special')}
            className={`w-14 h-14 backdrop-blur-xs ${
              specialCooldown > 0
                ? 'bg-slate-950/65 border-slate-700 text-slate-400'
                : 'bg-orange-500/85 border-orange-200/90 text-white'
            }`}
          >
            <Zap className="w-5 h-5" />
          </TapButton>
          <HoldButton
            label="攻撃"
            onHoldChange={onAttack}
            className="w-16 h-16 bg-red-600/80 border-red-200/85 text-white backdrop-blur-xs"
          >
            <Crosshair className="w-6 h-6" />
          </HoldButton>
          <HoldButton
            label="跳ぶ"
            onHoldChange={onJump}
            className="w-16 h-16 bg-blue-600/80 border-blue-200/85 text-white backdrop-blur-xs"
          >
            <ArrowUp className="w-6 h-6" />
          </HoldButton>
        </div>
      </div>
    </div>
  );
}
