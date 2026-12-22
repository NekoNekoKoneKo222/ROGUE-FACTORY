import React from 'react';
import { getCharacterDef } from '../shared/characters/CharacterRegistry';
import { WEAPON_DEFS } from '../shared/constants';
import { PlayerSnapshot } from '../shared/types';

interface AbilityHUDProps {
  me: PlayerSnapshot;
}

export function AbilityHUD({ me }: AbilityHUDProps) {
  const def = getCharacterDef(me.characterId);
  const specCd = Math.max(0, me.specialCooldown);
  const specMax = Math.max(0.1, me.specialMaxCooldown || def.special.cooldown || 8);
  const specPct = Math.max(0, Math.min(100, (1 - specCd / specMax) * 100));
  const dashPct = me.dashCooldown > 0 ? Math.max(0, Math.min(100, (1 - me.dashCooldown / 1.4) * 100)) : 100;
  const equipped = me.equippedWeapon ? WEAPON_DEFS[me.equippedWeapon] : null;

  return (
    <div className="pointer-events-none absolute bottom-12 left-1/2 -translate-x-1/2 z-20 flex items-end gap-2 px-2 max-w-full">
      {/* キャラ名 & パッシブ */}
      <div className="hidden sm:flex flex-col justify-center px-2.5 py-1.5 bg-[#0B111C]/90 border border-slate-700/90 rounded-md min-w-[104px]">
        <div className="flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full border shrink-0"
            style={{ backgroundColor: me.color, borderColor: me.trimColor || '#FFFFFF' }}
          />
          <span className="text-[11px] font-mono font-bold text-white truncate">{def.name}</span>
        </div>
        <div className="text-[9px] font-mono text-emerald-400 truncate mt-0.5">
          {me.passiveLabel || def.passive.name}
          {me.passiveStacks > 0 ? ` ×${me.passiveStacks}` : ''}
        </div>
        {me.passiveGauge > 0 && (
          <div className="mt-1 h-1 w-full bg-slate-800 rounded overflow-hidden">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${Math.min(100, me.passiveGauge)}%`,
                backgroundColor: me.passiveReady ? '#FACC15' : def.accentColor,
              }}
            />
          </div>
        )}
      </div>

      {/* 通常 (左クリック / 武器切替 Tab) */}
      <div className="px-2.5 py-1.5 bg-[#0B111C]/90 border border-slate-700/90 rounded-md min-w-[92px]">
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400">
          <span>左</span>
          <span>Tab切替</span>
        </div>
        <div
          className="text-[11px] font-semibold truncate mt-0.5"
          style={{ color: equipped ? equipped.color : '#E2E8F0' }}
        >
          {equipped ? `${equipped.ext}` : def.normal.name}
        </div>
      </div>

      {/* 特殊 (R) */}
      <div
        className={`px-2.5 py-1.5 bg-[#0B111C]/90 border rounded-md min-w-[100px] ${
          specCd <= 0 ? 'border-orange-500/80' : 'border-slate-700/90'
        }`}
      >
        <div className="flex items-center justify-between text-[9px] font-mono">
          <span className={specCd <= 0 ? 'text-orange-400 font-bold' : 'text-slate-400'}>R</span>
          <span className="tabular-nums text-slate-300">{specCd > 0 ? `${specCd.toFixed(1)}s` : 'OK'}</span>
        </div>
        <div className="text-[11px] font-semibold text-white truncate mt-0.5">{def.special.name}</div>
        <div className="mt-1 h-1 w-full bg-slate-800 rounded overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{ width: `${specPct}%`, backgroundColor: specCd <= 0 ? '#F97316' : '#64748B' }}
          />
        </div>
      </div>

      {/* チャージ (Shift+左) */}
      <div
        className={`px-2.5 py-1.5 bg-[#0B111C]/90 border rounded-md min-w-[104px] ${
          me.isCharging ? 'border-amber-400' : 'border-slate-700/90'
        }`}
      >
        <div className="flex items-center justify-between text-[9px] font-mono">
          <span className={me.isCharging ? 'text-amber-300 font-bold' : 'text-slate-400'}>Shift+左</span>
          <span className="tabular-nums text-slate-300">
            {me.isCharging ? `${Math.round(me.chargeRatio * 100)}%` : '溜め'}
          </span>
        </div>
        <div className="text-[11px] font-semibold text-white truncate mt-0.5">{def.charge.name}</div>
        <div className="mt-1 h-1 w-full bg-slate-800 rounded overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{ width: `${Math.round(me.chargeRatio * 100)}%`, backgroundColor: '#FACC15' }}
          />
        </div>
      </div>

      {/* ダッシュ & ウィンドウ2.0操作ヒント */}
      <div className="hidden md:flex flex-col justify-center px-2.5 py-1.5 bg-[#0B111C]/90 border border-slate-700/90 rounded-md min-w-[96px]">
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400">
          <span>Q · K · V</span>
          <span className={dashPct >= 100 ? 'text-sky-300' : 'text-slate-500'}>
            {me.dashCooldown > 0 ? `${me.dashCooldown.toFixed(1)}s` : 'OK'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-slate-300 mt-0.5">
          {me.possessingWindowId
            ? 'V: 窓から脱出'
            : me.characterId === 'WHITE'
              ? '蹴/入/C交換'
              : '回避/蹴/入'}
        </div>
        <div className="mt-1 h-1 w-full bg-slate-800 rounded overflow-hidden">
          <div className="h-full bg-sky-400 transition-[width] duration-75" style={{ width: `${dashPct}%` }} />
        </div>
      </div>
    </div>
  );
}
