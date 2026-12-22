import React from 'react';
import { GameSnapshot } from '../shared/types';
import { Trophy, RotateCcw, Home } from 'lucide-react';

interface ResultModalProps {
  snapshot: GameSnapshot;
  isOnline: boolean;
  isHost: boolean;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
  onExitTitle: () => void;
}

export function ResultModal({
  snapshot,
  isOnline,
  isHost,
  onPlayAgain,
  onBackToLobby,
  onExitTitle,
}: ResultModalProps) {
  const sorted = [...snapshot.players].sort((a, b) => b.kos - a.kos || b.damageDealt - a.damageDealt);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
      <div className="w-full max-w-xl bg-[#0F172A] border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-6 py-5 bg-slate-950 border-b border-slate-800 text-center space-y-1.5">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-orange-500/20 text-orange-400 mb-1">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="text-xs font-mono text-orange-400">試合結果</div>
          <h2 className="text-2xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
            {snapshot.winnerLabel || '試合終了'}
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-2">順位</th>
                  <th className="py-2 px-2">プレイヤー</th>
                  <th className="py-2 px-2 text-right">撃破</th>
                  <th className="py-2 px-2 text-right">被撃破</th>
                  <th className="py-2 pl-2 text-right">ダメージ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 tabular-nums">
                {sorted.map((p, idx) => (
                  <tr key={p.id} className={idx === 0 ? 'text-white font-semibold' : 'text-slate-300'}>
                    <td className="py-2 pr-2">#{idx + 1}</td>
                    <td className="py-2 px-2">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full border"
                          style={{ backgroundColor: p.color, borderColor: p.trimColor || '#FFFFFF' }}
                        />
                        <span>{p.name}</span>
                        {(p.colorVariant ?? 1) >= 2 && (
                          <span className="text-[10px] text-slate-400">{p.colorVariant}P</span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right text-orange-400">{p.kos}</td>
                    <td className="py-2 px-2 text-right">{p.deaths}</td>
                    <td className="py-2 pl-2 text-right">{p.damageDealt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {(!isOnline || isHost) && (
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                もう一度遊ぶ
              </button>
            )}
            {isOnline && isHost && (
              <button
                type="button"
                onClick={onBackToLobby}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded cursor-pointer"
              >
                ロビーへ
              </button>
            )}
            <button
              type="button"
              onClick={onExitTitle}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              タイトル
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
