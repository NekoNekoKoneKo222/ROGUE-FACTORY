import React, { useState } from 'react';
import { GAME_MODES, MAP_DEFS } from '../shared/constants';
import { getCharacterDef, resolveCharacterColors } from '../shared/characters/CharacterRegistry';
import { CharacterId, CpuDifficulty, GameMode, MapId, RoomState } from '../shared/types';
import { ArrowLeft, Copy, Check, Users, Play } from 'lucide-react';
import { CharacterSelectUI } from './CharacterSelectUI';

interface LobbyScreenProps {
  isOnline: boolean;
  room: RoomState | null;
  playerName: string;
  characterId: CharacterId;
  playerColor: string;
  colorVariant: 1 | 2 | 3 | 4;
  mode: GameMode;
  mapId: MapId;
  cpuFill: boolean;
  cpuCount: number;
  cpuDifficulty: CpuDifficulty;
  ping: number;
  connected: boolean;
  localPlayerId: string;
  onModeChange: (m: GameMode) => void;
  onMapChange: (m: MapId) => void;
  onCharacterChange: (id: CharacterId) => void;
  onColorChange: (c: string) => void;
  onVariantChange: (v: 1 | 2 | 3 | 4) => void;
  onCpuFillChange: (v: boolean) => void;
  onCpuCountChange: (n: number) => void;
  onCpuDiffChange: (d: CpuDifficulty) => void;
  onCreateRoom: () => Promise<string | null>;
  onJoinRoom: (code: string) => Promise<string | null>;
  onStartMatch: () => void;
  onBack: () => void;
}

const DIFF_LABELS: Record<CpuDifficulty, string> = {
  EASY: 'かんたん',
  NORMAL: 'ふつう',
  HARD: 'むずかしい',
};

export function LobbyScreen({
  isOnline,
  room,
  playerName,
  characterId,
  colorVariant,
  mode,
  mapId,
  cpuFill,
  cpuCount,
  cpuDifficulty,
  ping,
  connected,
  localPlayerId,
  onModeChange,
  onMapChange,
  onCharacterChange,
  onVariantChange,
  onCpuFillChange,
  onCpuCountChange,
  onCpuDiffChange,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onBack,
}: LobbyScreenProps) {
  const [joinCode, setJoinCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isHost = !isOnline || !room || room.hostId === localPlayerId;
  const preview = resolveCharacterColors(characterId, colorVariant);
  const myCharDef = getCharacterDef(characterId);

  const copyCode = () => {
    if (!room?.code) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="relative w-full h-full flex items-start lg:items-center justify-center bg-[#111722] px-4 py-6 overflow-y-auto touch-scroll">
      <div className="w-full max-w-6xl my-auto bg-[#0F172A] border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            タイトルへ戻る
          </button>
          <div className="font-mono text-xs text-slate-300 tabular-nums">
            {isOnline ? (
              <span>{connected ? `接続済み · ${ping}ms` : '再接続中...'}</span>
            ) : (
              <span>ローカル対戦ロビー</span>
            )}
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 左: モード・マップ・CPU設定 */}
          <div className="lg:col-span-7 space-y-5">
            {isOnline && !room && (
              <div className="p-4 bg-slate-900 border border-slate-700 rounded-md space-y-3">
                <div className="text-sm font-semibold text-white">オンライン対戦（最大8人）</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setErr(null);
                      const e = await onCreateRoom();
                      if (e) setErr(e);
                    }}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded cursor-pointer"
                  >
                    ルーム作成
                  </button>
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={6}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ルームコード"
                    className="w-32 px-3 py-2 bg-slate-950 border border-slate-600 rounded font-mono text-xs text-white uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!joinCode.trim()) {
                        setErr('6桁のルームコードを入力してください');
                        return;
                      }
                      setErr(null);
                      const e = await onJoinRoom(joinCode.trim());
                      if (e) setErr(e);
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded cursor-pointer"
                  >
                    参加する
                  </button>
                </div>
                {err && <div className="text-xs text-red-400 font-mono">{err}</div>}
              </div>
            )}

            {isOnline && room && (
              <div className="flex items-center justify-between p-3.5 bg-slate-900 border border-blue-600/50 rounded-md">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">ルームコード</div>
                  <div className="text-2xl font-mono font-bold tracking-widest text-white tabular-nums">{room.code}</div>
                </div>
                <button
                  type="button"
                  onClick={copyCode}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 rounded cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'コピー済み' : 'コピー'}
                </button>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">ゲームモード</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GAME_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onModeChange(m.id)}
                    className={`p-3 text-left rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      mode === m.id
                        ? 'bg-blue-600/20 border-blue-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-semibold">{m.label}</div>
                    <div className="text-[11px] text-slate-400">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">ステージ選択</div>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(MAP_DEFS) as MapId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onMapChange(id)}
                    className={`p-2.5 text-left rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      mapId === id
                        ? 'bg-orange-500/20 border-orange-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{MAP_DEFS[id].name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isHost}
                  checked={cpuFill}
                  onChange={(e) => onCpuFillChange(e.target.checked)}
                  className="accent-orange-500"
                />
                CPU補充
              </label>

              {!isOnline && cpuFill && (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span>人数:</span>
                  <input
                    type="range"
                    min={1}
                    max={7}
                    value={cpuCount}
                    onChange={(e) => onCpuCountChange(Number(e.target.value))}
                  />
                  <span className="font-mono tabular-nums w-4">{cpuCount}</span>
                </div>
              )}

              <div className="flex items-center gap-1">
                {(['EASY', 'NORMAL', 'HARD'] as CpuDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onCpuDiffChange(d)}
                    className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer disabled:cursor-not-allowed ${
                      cpuDifficulty === d
                        ? 'bg-orange-500 text-white border-orange-500'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    {DIFF_LABELS[d]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 右: プレイヤー一覧・2Pカラー切替・開始ボタン */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-4 bg-slate-950/60 border border-slate-800 rounded-md p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  参加プレイヤー
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {room ? `${room.players.length}/${room.maxPlayers}` : `${1 + (cpuFill ? cpuCount : 0)}/8`}
                </span>
              </div>

              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {room ? (
                  room.players.map((p) => {
                    const pChar = getCharacterDef(p.characterId);
                    return (
                      <div key={p.id} className="flex items-center justify-between px-3 py-2 bg-slate-900 rounded border border-slate-800 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border"
                            style={{ backgroundColor: p.color, borderColor: p.trimColor || '#FFFFFF' }}
                          />
                          <span className="font-medium text-white truncate">{p.name}</span>
                          <span className="text-[10px] font-mono text-orange-300 shrink-0">{pChar.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">{p.colorVariant ?? 1}P</span>
                          {p.isHost && <span className="text-[10px] font-mono text-sky-400">ホスト</span>}
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {p.connected ? `${p.ping}ms` : '切断'}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <>
                    <div className="flex items-center justify-between px-3 py-2 bg-slate-900 rounded border border-slate-700 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full border shrink-0"
                          style={{ backgroundColor: preview.color, borderColor: preview.trimColor }}
                        />
                        <span className="font-medium text-white truncate">{playerName || 'プレイヤー'}</span>
                        <span className="text-[10px] font-mono text-orange-300">{myCharDef.name}</span>
                        <span className="text-[10px] font-mono text-slate-400">{colorVariant}P</span>
                      </div>
                      <span className="font-mono text-[10px] text-blue-400">自分</span>
                    </div>
                    {cpuFill && (
                      <div className="px-3 py-2 text-[11px] font-mono text-slate-400 border border-dashed border-slate-800 rounded">
                        + CPU {cpuCount}体 ({DIFF_LABELS[cpuDifficulty]} · 別キャラ自動割当)
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800">
                <CharacterSelectUI
                  selectedId={characterId}
                  colorVariant={colorVariant}
                  onSelect={onCharacterChange}
                  onVariantChange={onVariantChange}
                />
              </div>
            </div>

            <button
              type="button"
              disabled={(isOnline && !room) || !isHost}
              onClick={onStartMatch}
              className="w-full flex items-center justify-center gap-2 py-3 bg-orange-500 hover:bg-orange-600 disabled:bg-slate-700 disabled:text-slate-400 text-white font-bold text-sm rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              {isOnline && !isHost ? 'ホストの開始待ち...' : '試合開始'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
