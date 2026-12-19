import { useState } from 'react';
import { ArrowLeft, Check, Lock } from 'lucide-react';
import type { WeaponId, WeaponSkin } from '../shared/types.ts';
import { WEAPON_LIST, WEAPONS_BY_ID } from '../shared/weapons.ts';
import {
  MASTERY_MILESTONES,
  getMasteryEntry,
  getMasteryLevel,
  xpForLevel,
} from '../game/storage.ts';
import type { MasteryMap } from '../game/storage.ts';
import { WeaponIcon } from './WeaponIcon.tsx';

interface MasteryScreenProps {
  mastery: MasteryMap;
  onChangeSkin: (weaponId: WeaponId, skin: WeaponSkin) => void;
  onBack: () => void;
}

export function MasteryScreen({ mastery, onChangeSkin, onBack }: MasteryScreenProps) {
  const [selected, setSelected] = useState<WeaponId>('HAMMER');
  const def = WEAPONS_BY_ID[selected];
  const entry = getMasteryEntry(mastery, selected);
  const lv = getMasteryLevel(entry.xp);
  const curBase = xpForLevel(lv);
  const nextReq = lv >= 30 ? curBase : xpForLevel(lv + 1);
  const pct = lv >= 30 ? 100 : Math.round(((entry.xp - curBase) / Math.max(1, nextReq - curBase)) * 100);

  const skins: Array<{ id: WeaponSkin; label: string; req: number }> = [
    { id: 'DEFAULT', label: '基本スキン', req: 1 },
    { id: 'INVERTED', label: '白黒反転スキン', req: 5 },
    { id: 'MASTERY', label: 'マスタリースキン', req: 30 },
  ];

  return (
    <div className="absolute inset-0 bg-[#F5F4EE]/95 flex flex-col p-4 sm:p-6 overflow-hidden">
      <div className="max-w-6xl w-full mx-auto flex flex-col h-full">
        <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-[#111113]">
          <button
            type="button"
            onClick={onBack}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
          >
            <ArrowLeft size={16} />
            <span>戻る</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl">MASTERY</h2>
          <div className="text-xs font-bold text-[#52525B]">見た目専用 · 性能変化なし</div>
        </div>

        <div className="flex-1 min-h-0 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 ink-scroll pr-1 grid grid-cols-2 sm:grid-cols-4 gap-2 content-start">
            {WEAPON_LIST.map((w) => {
              const e = getMasteryEntry(mastery, w.id);
              const l = getMasteryLevel(e.xp);
              const isSel = w.id === selected;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelected(w.id)}
                  className={`border-2 border-[#111113] p-2.5 flex flex-col items-center gap-1 ${
                    isSel ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                  }`}
                >
                  <WeaponIcon
                    weaponId={w.id}
                    size={34}
                    colored={w.id !== 'EMPTY_HAND'}
                    skin={isSel && w.id === 'EMPTY_HAND' ? 'INVERTED' : e.skin}
                  />
                  <div className="font-display text-[10px] truncate w-full text-center">{w.name}</div>
                  <div className="font-mono-num text-[11px] font-bold">Lv.{l}</div>
                </button>
              );
            })}
          </div>

          <aside className="lg:col-span-5 ink-box p-5 ink-scroll flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-2xl">{def.name}</h3>
                <p className="text-xs font-bold text-[#52525B]">
                  {def.jpName} · 試合 {entry.matches} · 勝利 {entry.wins} · KO {entry.kos}
                </p>
              </div>
              <WeaponIcon weaponId={def.id} size={48} colored skin={entry.skin} />
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-num font-bold mb-1">
                <span>LEVEL {lv} / 30</span>
                <span>{lv >= 30 ? 'MAX' : `${entry.xp} / ${nextReq} XP`}</span>
              </div>
              <div className="h-3 bg-white border-2 border-[#111113]">
                <div className="h-full" style={{ width: `${pct}%`, backgroundColor: def.color }} />
              </div>
            </div>

            <div>
              <h4 className="font-display text-xs mb-2">SKIN SELECT</h4>
              <div className="grid grid-cols-3 gap-2">
                {skins.map((sk) => {
                  const unlocked = lv >= sk.req;
                  const active = entry.skin === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onChangeSkin(selected, sk.id)}
                      className={`border-2 border-[#111113] p-2 flex flex-col items-center gap-1 text-[10px] font-bold ${
                        active ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                      } disabled:opacity-45`}
                    >
                      <WeaponIcon weaponId={selected} size={28} skin={sk.id} colored={sk.id === 'MASTERY'} />
                      <span className="text-center leading-tight">{sk.label}</span>
                      <span className="font-mono-num opacity-75">Lv.{sk.req}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#111113]/20 pt-3">
              <h4 className="font-display text-xs mb-2">MILESTONES</h4>
              <ul className="space-y-1.5 text-xs">
                {MASTERY_MILESTONES.map((m) => {
                  const done = lv >= m.level;
                  return (
                    <li
                      key={m.level}
                      className={`flex items-center justify-between px-2.5 py-1.5 border border-[#111113] ${
                        done ? 'bg-[#EAE8DF] font-bold' : 'bg-white text-[#71717A]'
                      }`}
                    >
                      <span>
                        Lv.{m.level} · {m.label}
                        {m.level === 20 ? `「${def.masteryTitle}」` : ''}
                      </span>
                      {done ? <Check size={14} /> : <Lock size={13} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
