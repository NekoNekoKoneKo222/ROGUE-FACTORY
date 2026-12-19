import { useState } from 'react';
import { Film, Home, RotateCcw, X } from 'lucide-react';
import type { WeaponId, WorldSnapshot } from '../shared/types.ts';
import { WEAPONS_BY_ID } from '../shared/weapons.ts';
import { WeaponIcon } from './WeaponIcon.tsx';

export interface MasteryGainSummary {
  weaponId: WeaponId;
  xpGained: number;
  prevLevel: number;
  newLevel: number;
}

interface ResultsScreenProps {
  snapshot: WorldSnapshot;
  localPlayerId: string | null;
  isHost: boolean;
  isOnline: boolean;
  hasReplay: boolean;
  masteryGain: MasteryGainSummary | null;
  onStartReplay: () => void;
  onStopReplay: () => void;
  onReturnLobby: () => void;
  onLeaveTitle: () => void;
}

export function ResultsScreen({
  snapshot,
  localPlayerId,
  isHost,
  isOnline,
  hasReplay,
  masteryGain,
  onStartReplay,
  onStopReplay,
  onReturnLobby,
  onLeaveTitle,
}: ResultsScreenProps) {
  const [watchingReplay, setWatchingReplay] = useState(false);
  const stats = snapshot.stats ?? [];

  if (watchingReplay) {
    return (
      <div className="absolute inset-0 pointer-events-none flex items-start justify-end p-5">
        <button
          type="button"
          onClick={() => {
            setWatchingReplay(false);
            onStopReplay();
          }}
          className="pointer-events-auto ink-btn bg-[#111113] text-[#F5F4EE] h-11 px-5 font-bold text-sm flex items-center gap-2"
        >
          <X size={16} />
          <span>リザルトに戻る</span>
        </button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-[#111113]/65 flex items-center justify-center p-4">
      <div className="ink-box w-full max-w-2xl p-5 sm:p-7 flex flex-col max-h-[90dvh]">
        <div className="text-center pb-4 border-b-2 border-[#111113]">
          <div className="text-xs font-mono-num font-bold text-[#52525B]">
            MATCH RESULT · COLOR {Math.round(snapshot.colorLevel)}% · {snapshot.round} ROUNDS
          </div>
          <h2 className="font-display text-3xl sm:text-5xl tracking-tight mt-1 text-[#111113]">
            {snapshot.matchWinnerText ?? 'MATCH OVER'}
          </h2>
          {snapshot.mode === 'TEAM' && (
            <div className="mt-2 font-mono-num font-bold text-sm">
              TEAM A {snapshot.teamScoreA} — {snapshot.teamScoreB} TEAM B
            </div>
          )}
        </div>

        {/* Standings table */}
        <div className="ink-scroll flex-1 my-4 border-2 border-[#111113] bg-white">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-[#111113] text-[#F5F4EE] font-mono-num text-[11px]">
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">PLAYER</th>
                <th className="py-2 px-3">WEAPON</th>
                <th className="py-2 px-3 text-right">PT</th>
                <th className="py-2 px-3 text-right">KO</th>
                <th className="py-2 px-3 text-right">DMG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111113]/15">
              {stats.map((s) => (
                <tr key={s.id} className={s.id === localPlayerId ? 'bg-[#EAE8DF]' : ''}>
                  <td className="py-2.5 px-3 font-display text-base">{s.rank}</td>
                  <td className="py-2.5 px-3 font-bold">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-6 border border-[#111113] shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <div>
                        <div>
                          {s.name}
                          {s.id === localPlayerId ? ' (YOU)' : ''}
                        </div>
                        {s.title && <div className="text-[10px] text-[#52525B]">{s.title}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <WeaponIcon weaponId={s.weaponId} size={22} colored />
                      <span className="hidden sm:inline text-xs font-bold">{WEAPONS_BY_ID[s.weaponId].name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-bold text-base">{s.score}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{s.kos}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{s.damageDealt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mastery XP summary */}
        {masteryGain && (
          <div className="mb-4 px-3 py-2.5 bg-[#EAE8DF] border-2 border-[#111113] flex items-center justify-between text-xs font-bold">
            <div className="flex items-center gap-2">
              <WeaponIcon weaponId={masteryGain.weaponId} size={24} colored />
              <span>
                {WEAPONS_BY_ID[masteryGain.weaponId].name} マスタリー +{masteryGain.xpGained} XP
              </span>
            </div>
            <span className="font-mono-num">
              {masteryGain.newLevel > masteryGain.prevLevel
                ? `LEVEL UP! Lv.${masteryGain.prevLevel} → Lv.${masteryGain.newLevel}`
                : `Lv.${masteryGain.newLevel}`}
            </span>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onLeaveTitle}
              className="ink-btn bg-white text-[#111113] h-11 px-4 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Home size={15} />
              <span>タイトル</span>
            </button>
            {hasReplay && (
              <button
                type="button"
                onClick={() => {
                  setWatchingReplay(true);
                  onStartReplay();
                }}
                className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 px-4 text-xs sm:text-sm font-bold flex items-center gap-1.5"
              >
                <Film size={15} />
                <span>リプレイ再生</span>
              </button>
            )}
          </div>

          {!isOnline || isHost ? (
            <button
              type="button"
              onClick={onReturnLobby}
              className="ink-btn bg-[#111113] text-[#F5F4EE] h-11 px-6 font-display text-sm sm:text-base flex items-center gap-2"
            >
              <RotateCcw size={16} />
              <span>ロビーへ戻る</span>
            </button>
          ) : (
            <span className="text-xs font-bold text-[#52525B]">ホストの操作を待機中...</span>
          )}
        </div>
      </div>
    </div>
  );
}
