import React from 'react';
import {
  CHARACTER_LIST,
  getCharacterDef,
  resolveCharacterColors,
} from '../shared/characters/CharacterRegistry';
import { CharacterId } from '../shared/types';
import { Zap, Shield, Sparkles, Crosshair } from 'lucide-react';

interface CharacterSelectUIProps {
  selectedId: CharacterId;
  colorVariant: 1 | 2 | 3 | 4;
  onSelect: (id: CharacterId) => void;
  onVariantChange: (v: 1 | 2 | 3 | 4) => void;
  compact?: boolean;
}

export function CharacterSelectUI({
  selectedId,
  colorVariant,
  onSelect,
  onVariantChange,
  compact = false,
}: CharacterSelectUIProps) {
  const def = getCharacterDef(selectedId);
  const pal = resolveCharacterColors(selectedId, colorVariant);

  return (
    <div className="space-y-3">
      {/* 18キャラクター選択グリッド */}
      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
        <span>キャラクター選択（全{CHARACTER_LIST.length}体）</span>
        <span className="text-slate-200 font-bold">{def.name} · {def.archetype}</span>
      </div>

      <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 max-h-48 overflow-y-auto touch-scroll pr-1">
        {CHARACTER_LIST.map((ch) => {
          const active = ch.id === selectedId;
          const cp = resolveCharacterColors(ch.id, colorVariant);
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelect(ch.id)}
              title={`${ch.name} (${ch.archetype})`}
              className={`flex flex-col items-center justify-center p-1.5 rounded border transition-all cursor-pointer ${
                active
                  ? 'bg-slate-800 border-white shadow-md scale-[1.03]'
                  : 'bg-slate-950/80 border-slate-800 hover:border-slate-500 opacity-85 hover:opacity-100'
              }`}
            >
              <span
                className="w-5 h-5 rounded-full border-2 mb-1"
                style={{ backgroundColor: cp.color, borderColor: cp.trimColor }}
              />
              <span className="text-[9px] font-mono font-semibold text-slate-100 leading-none truncate w-full text-center">
                {ch.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* 選択中キャラの詳細＋ライブプレビュー */}
      <div className="bg-slate-950/90 border border-slate-800 rounded-md p-3 space-y-3">
        <div className="flex items-center gap-3">
          {/* 棒人間プレビュー + 技アニメーション */}
          <div className="relative w-20 h-20 shrink-0 rounded bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center">
            <svg viewBox="0 0 90 80" className="w-full h-full" aria-label={`${def.name} プレビュー`}>
              {/* 簡易攻撃エフェクト */}
              {def.aiStyle === 'RANGED' && (
                <line x1="42" y1="36" x2="86" y2="36" stroke={def.accentColor} strokeWidth="4" strokeLinecap="round" opacity="0.85">
                  <animate attributeName="x2" values="48;86;48" dur="1.1s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.3;1;0.3" dur="1.1s" repeatCount="indefinite" />
                </line>
              )}
              {def.aiStyle === 'RHYTHM' && (
                <text x="58" y="34" fill={def.accentColor} fontSize="18" fontWeight="bold">
                  ♪
                  <animate attributeName="x" values="48;78" dur="1.2s" repeatCount="indefinite" />
                  <animate attributeName="y" values="42;24;38" dur="1.2s" repeatCount="indefinite" />
                </text>
              )}
              {def.aiStyle === 'MELEE' && (
                <circle cx="58" cy="38" r="8" fill="none" stroke={def.accentColor} strokeWidth="3">
                  <animate attributeName="r" values="4;18" dur="0.7s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="1;0" dur="0.7s" repeatCount="indefinite" />
                </circle>
              )}
              {def.aiStyle === 'CONTROL' && (
                <rect x="54" y="20" width="12" height="38" rx="2" fill={def.accentColor} opacity="0.55">
                  <animate attributeName="opacity" values="0.35;0.8;0.35" dur="1.4s" repeatCount="indefinite" />
                </rect>
              )}
              {def.aiStyle === 'CHAIN' && (
                <polyline points="42,36 54,28 62,42 78,24" fill="none" stroke={def.accentColor} strokeWidth="2.8">
                  <animate attributeName="opacity" values="0.2;1;0.1;0.9" dur="0.8s" repeatCount="indefinite" />
                </polyline>
              )}
              {def.aiStyle === 'TRICKSTER' && (
                <g>
                  <circle cx="68" cy="38" r="10" fill="none" stroke={def.accentColor} strokeWidth="2.5">
                    <animate attributeName="r" values="8;13;8" dur="1.1s" repeatCount="indefinite" />
                  </circle>
                </g>
              )}

              {/* 棒人間本体 */}
              {colorVariant >= 2 && (
                <path d="M22 20 L10 24" stroke={pal.trimColor} strokeWidth="3" strokeLinecap="round" />
              )}
              <line x1="30" y1="30" x2="30" y2="52" stroke={pal.color} strokeWidth="5" strokeLinecap="round" />
              <line x1="30" y1="36" x2="18" y2="48" stroke={pal.color} strokeWidth="4" strokeLinecap="round" />
              <line x1="30" y1="36" x2="45" y2="36" stroke={pal.color} strokeWidth="4" strokeLinecap="round" />
              <line x1="30" y1="52" x2="21" y2="69" stroke={pal.color} strokeWidth="4.5" strokeLinecap="round" />
              <line x1="30" y1="52" x2="39" y2="69" stroke={pal.color} strokeWidth="4.5" strokeLinecap="round" />
              {colorVariant >= 2 && (
                <line x1="25" y1="36" x2="35" y2="44" stroke={pal.trimColor} strokeWidth="2.5" strokeLinecap="round" />
              )}
              <circle cx="30" cy="20" r="10" fill="#0F172A" stroke={pal.color} strokeWidth="3.5" />
              {colorVariant >= 2 && (
                <line x1="21" y1="16" x2="39" y2="16" stroke={pal.trimColor} strokeWidth="3" />
              )}
              <circle cx="34" cy="19" r="2" fill="#F8FAFC" />
            </svg>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">{def.name}</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {def.archetype}
              </span>
            </div>
            <div className="text-[11px] font-mono text-orange-400">{def.title}</div>
            <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{def.summary}</p>
          </div>
        </div>

        {/* 1P-4P カラー切替 */}
        <div className="grid grid-cols-4 gap-1">
          {([1, 2, 3, 4] as const).map((v) => {
            const vp = resolveCharacterColors(selectedId, v);
            return (
              <button
                key={v}
                type="button"
                onClick={() => onVariantChange(v)}
                className={`flex items-center justify-center gap-1 py-1 text-[10px] font-mono rounded border cursor-pointer ${
                  colorVariant === v
                    ? 'bg-slate-800 border-white text-white font-semibold'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full border" style={{ backgroundColor: vp.color, borderColor: vp.trimColor }} />
                {v}P
              </button>
            );
          })}
        </div>

        {/* 技カード */}
        {!compact && (
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="p-2 rounded bg-slate-900/90 border border-slate-800">
              <div className="flex items-center gap-1 text-sky-300 font-mono font-bold">
                <Crosshair className="w-3 h-3" />
                通常 (左)
              </div>
              <div className="font-semibold text-white mt-0.5">{def.normal.name}</div>
              <div className="text-slate-400 leading-tight mt-0.5 line-clamp-2">{def.normal.description}</div>
            </div>
            <div className="p-2 rounded bg-slate-900/90 border border-slate-800">
              <div className="flex items-center gap-1 text-orange-400 font-mono font-bold">
                <Zap className="w-3 h-3" />
                特殊 (R) {def.special.cooldown ? `· ${def.special.cooldown}秒` : ''}
              </div>
              <div className="font-semibold text-white mt-0.5">{def.special.name}</div>
              <div className="text-slate-400 leading-tight mt-0.5 line-clamp-2">{def.special.description}</div>
            </div>
            <div className="p-2 rounded bg-slate-900/90 border border-slate-800">
              <div className="flex items-center gap-1 text-amber-300 font-mono font-bold">
                <Sparkles className="w-3 h-3" />
                チャージ (Shift+左)
              </div>
              <div className="font-semibold text-white mt-0.5">{def.charge.name}</div>
              <div className="text-slate-400 leading-tight mt-0.5 line-clamp-2">{def.charge.description}</div>
            </div>
            <div className="p-2 rounded bg-slate-900/90 border border-slate-800">
              <div className="flex items-center gap-1 text-emerald-400 font-mono font-bold">
                <Shield className="w-3 h-3" />
                パッシブ
              </div>
              <div className="font-semibold text-white mt-0.5">{def.passive.name}</div>
              <div className="text-slate-400 leading-tight mt-0.5 line-clamp-2">{def.passive.description}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
