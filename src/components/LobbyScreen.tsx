import { useState } from 'react';
import { ArrowLeft, Check, Copy, Minus, Plus, Shuffle, UserPlus, Users } from 'lucide-react';
import { ANOMALY_LIST } from '../shared/anomalies.ts';
import { MAP_LIST } from '../shared/maps.ts';
import type { CpuDifficulty, GameMode, MapId, RoomSettings, RoomState } from '../shared/types.ts';
import type { ConnectionStatus } from '../game/controller.ts';
import { MapPreview } from './MapPreview.tsx';
import { WeaponIcon } from './WeaponIcon.tsx';

interface LobbyScreenProps {
  room: RoomState | null;
  localPlayerId: string | null;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  initialJoinCode: string;
  onBack: () => void;
  onOpenLocal: (mode: GameMode) => void;
  onCreateOnline: (mode: GameMode) => Promise<{ ok: boolean; error?: string }>;
  onJoinOnline: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onLeaveRoom: () => void;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onAddCpu: () => void;
  onRemoveCpu: (id?: string) => void;
  onSwapTeam: (targetId?: string) => void;
  onToggleReady: () => void;
  onStartMatch: () => Promise<{ ok: boolean; error?: string }>;
}

const MODES: Array<{ id: GameMode; label: string; desc: string }> = [
  { id: 'QUICK', label: 'QUICK BATTLE', desc: '最大5分・5点先取の個人戦' },
  { id: 'TEAM', label: 'TEAM BATTLE', desc: 'TEAM A vs B の2チーム戦' },
  { id: 'FREE', label: 'FREE BATTLE', desc: '人数・時間・異常ルールを自由設定' },
  { id: 'TRAINING', label: 'TRAINING', desc: '武器・色彩覚醒の自由練習' },
];

export function LobbyScreen({
  room,
  localPlayerId,
  connectionStatus,
  connectionError,
  initialJoinCode,
  onBack,
  onOpenLocal,
  onCreateOnline,
  onJoinOnline,
  onLeaveRoom,
  onUpdateSettings,
  onAddCpu,
  onRemoveCpu,
  onSwapTeam,
  onToggleReady,
  onStartMatch,
}: LobbyScreenProps) {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCreate = async (mode: GameMode) => {
    setBusy(true);
    setErrorMsg(null);
    const res = await onCreateOnline(mode);
    setBusy(false);
    if (!res.ok) setErrorMsg(res.error ?? '作成に失敗しました。');
  };

  const handleJoin = async () => {
    setBusy(true);
    setErrorMsg(null);
    const res = await onJoinOnline(joinCode);
    setBusy(false);
    if (!res.ok) setErrorMsg(res.error ?? '参加に失敗しました。');
  };

  const handleStart = async () => {
    setErrorMsg(null);
    const res = await onStartMatch();
    if (!res.ok) setErrorMsg(res.error ?? '試合を開始できませんでした。');
  };

  const copyCode = async (code: string) => {
    try {
      const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  // Mode / Entry chooser when not yet inside a room
  if (!room) {
    return (
      <div className="absolute inset-0 bg-[#F5F4EE]/92 flex flex-col p-4 sm:p-8 overflow-hidden">
        <div className="max-w-5xl w-full mx-auto flex flex-col h-full">
          <div className="flex items-center justify-between gap-4 pb-4 border-b-2 border-[#111113]">
            <button
              type="button"
              onClick={onBack}
              className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
            >
              <ArrowLeft size={16} />
              <span>戻る</span>
            </button>
            <h2 className="font-display text-2xl sm:text-3xl tracking-tight">PLAY</h2>
            <div className="w-20" />
          </div>

          <div className="ink-scroll flex-1 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Local / CPU */}
            <section className="lg:col-span-7 ink-box p-5 sm:p-6">
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="font-display text-xl">SOLO / CPU BATTLE</h3>
                <span className="text-xs font-bold text-[#52525B]">すぐに対戦開始</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOpenLocal(m.id)}
                    className="ink-btn bg-[#F5F4EE] hover:bg-[#111113] hover:text-[#F5F4EE] p-4 text-left flex flex-col gap-1 group"
                  >
                    <span className="font-display text-base tracking-wide">{m.label}</span>
                    <span className="text-xs text-[#52525B] group-hover:text-[#D4D4D8]">{m.desc}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Online Multiplayer */}
            <section className="lg:col-span-5 ink-box p-5 sm:p-6">
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="font-display text-xl flex items-center gap-2">
                  <Users size={18} />
                  <span>ONLINE ROOM</span>
                </h3>
                <span className="text-xs font-mono-num text-[#52525B]">最大8人 · Socket.IO</span>
              </div>
              <p className="text-xs text-[#52525B] mb-4 leading-relaxed">
                別端末のプレイヤーとルームコードでリアルタイム対戦。物理演算と勝敗はサーバー側で同期されます。
              </p>

              <div className="flex flex-col gap-2.5 mb-5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreate('QUICK')}
                  className="ink-btn bg-[#111113] text-[#F5F4EE] h-11 px-4 font-bold text-sm flex items-center justify-between whitespace-nowrap"
                >
                  <span>ルームを作成する</span>
                  <span className="font-display text-xs">CREATE</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreate('TEAM')}
                  className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 font-bold text-xs flex items-center justify-between whitespace-nowrap"
                >
                  <span>チーム戦ルームを作成</span>
                  <span className="font-display text-[11px]">TEAM</span>
                </button>
              </div>

              <div className="pt-4 border-t border-[#111113]/25">
                <label htmlFor="room-code-input" className="block text-xs font-bold mb-1.5">
                  ルームコードで参加
                </label>
                <div className="flex gap-2">
                  <input
                    id="room-code-input"
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="例: K7M2P9"
                    className="flex-1 h-11 px-3 bg-white border-2 border-[#111113] font-mono-num font-bold tracking-widest text-base focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || joinCode.length < 4}
                    onClick={() => void handleJoin()}
                    className="ink-btn bg-[#111113] text-[#F5F4EE] h-11 px-5 font-display text-sm whitespace-nowrap"
                  >
                    JOIN
                  </button>
                </div>
              </div>

              {(errorMsg || connectionError) && (
                <p className="mt-3 text-xs font-bold text-[#B91C1C]" role="alert">
                  {errorMsg ?? connectionError}
                </p>
              )}
              {connectionStatus === 'CONNECTING' && (
                <p className="mt-3 text-xs font-bold text-[#52525B]">サーバーへ接続中...</p>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  // Inside an active room lobby
  const me = room.players.find((p) => p.id === localPlayerId) ?? null;
  const isHost = Boolean(me?.isHost);
  const s = room.settings;
  const activePlayers = room.players.filter((p) => !p.isSpectator);
  const spectators = room.players.filter((p) => p.isSpectator);
  const unreadyHumans = activePlayers.filter((p) => !p.isCpu && !p.isHost && !p.ready).length;

  const toggleAnomaly = (id: (typeof ANOMALY_LIST)[number]['id']) => {
    if (!isHost) return;
    const has = s.enabledAnomalies.includes(id);
    const next = has ? s.enabledAnomalies.filter((a) => a !== id) : [...s.enabledAnomalies, id];
    onUpdateSettings({ enabledAnomalies: next });
  };

  return (
    <div className="absolute inset-0 bg-[#F5F4EE]/94 flex flex-col p-4 sm:p-6 overflow-hidden">
      <div className="max-w-6xl w-full mx-auto flex flex-col h-full">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111113]">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
          >
            <ArrowLeft size={16} />
            <span>退室</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="font-display text-xl sm:text-2xl">
              {room.isOnline ? 'ONLINE LOBBY' : 'BATTLE LOBBY'}
            </span>
            {room.isOnline && (
              <button
                type="button"
                onClick={() => void copyCode(room.code)}
                className="ink-btn bg-white text-[#111113] h-9 px-3 flex items-center gap-2 font-mono-num font-bold text-sm tracking-widest"
                title="招待リンクをコピー"
              >
                <span>{room.code}</span>
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            )}
          </div>

          <div className="text-xs font-mono-num font-bold text-[#52525B]">
            {activePlayers.length} / {s.maxPlayers} PLAYERS
          </div>
        </div>

        {/* Main 2-column content */}
        <div className="ink-scroll flex-1 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Roster */}
          <section className="lg:col-span-5 ink-box p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base">PLAYERS</h3>
              {isHost && s.mode !== 'TRAINING' && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activePlayers.length >= s.maxPlayers}
                    onClick={onAddCpu}
                    className="ink-btn bg-[#F5F4EE] h-8 px-2.5 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  >
                    <UserPlus size={14} />
                    <span>CPU追加</span>
                  </button>
                  <button
                    type="button"
                    disabled={!activePlayers.some((p) => p.isCpu)}
                    onClick={() => onRemoveCpu()}
                    className="ink-btn bg-[#F5F4EE] h-8 px-2.5 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Minus size={14} />
                    <span>CPU削除</span>
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-[#111113]/20 border-2 border-[#111113] bg-white">
              {activePlayers.map((p) => (
                <div key={p.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-8 border border-[#111113] shrink-0"
                      style={{ backgroundColor: s.mode === 'TEAM' ? (p.team === 'A' ? '#D93829' : '#1D56B8') : p.color }}
                    />
                    <WeaponIcon weaponId={p.weaponId} size={26} skin={p.weaponSkin} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold truncate">
                        <span className="truncate">{p.name}</span>
                        {p.id === localPlayerId && <span className="text-[11px] font-mono-num text-[#52525B]">(YOU)</span>}
                      </div>
                      <div className="text-[11px] text-[#52525B] flex items-center gap-1.5">
                        <span>{p.isCpu ? `CPU · ${s.cpuDifficulty}` : p.isHost ? 'HOST' : 'PLAYER'}</span>
                        {p.title && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{p.title}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {s.mode === 'TEAM' && (isHost || p.id === localPlayerId) && (
                      <button
                        type="button"
                        onClick={() => onSwapTeam(p.id)}
                        className="border border-[#111113] px-2 py-1 text-xs font-mono-num font-bold bg-[#F5F4EE]"
                      >
                        TEAM {p.team}
                      </button>
                    )}
                    <span className={`text-xs font-bold font-mono-num ${p.ready ? 'text-[#111113]' : 'text-[#71717A]'}`}>
                      {p.isCpu ? 'AUTO' : p.isHost ? 'HOST' : p.ready ? 'READY' : 'WAIT'}
                    </span>
                    {isHost && p.isCpu && s.mode !== 'TRAINING' && (
                      <button
                        type="button"
                        onClick={() => onRemoveCpu(p.id)}
                        aria-label={`${p.name}を削除`}
                        className="w-7 h-7 border border-[#111113] flex items-center justify-center hover:bg-[#111113] hover:text-white"
                      >
                        <Minus size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {spectators.length > 0 && (
              <p className="mt-2 text-xs text-[#52525B]">
                観戦待機: {spectators.map((sp) => sp.name).join(', ')}
              </p>
            )}

            {s.mode !== 'TRAINING' && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={s.autoFillCpu}
                    disabled={!isHost}
                    onChange={(e) => onUpdateSettings({ autoFillCpu: e.target.checked })}
                    className="w-4 h-4 accent-[#111113]"
                  />
                  <span>空き枠CPU自動補充</span>
                </label>

                <div className="flex items-center gap-1">
                  {(['EASY', 'NORMAL', 'HARD'] as CpuDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ cpuDifficulty: d })}
                      className={`px-2 py-1 border border-[#111113] font-mono-num text-[11px] font-bold ${
                        s.cpuDifficulty === d ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Match Rules, Map & Anomalies */}
          <section className="lg:col-span-7 flex flex-col gap-4">
            {/* Mode & numeric rules */}
            <div className="ink-box p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-base">MODE & RULES</h3>
                <div className="flex flex-wrap gap-1">
                  {MODES.filter((m) => !room.isOnline || m.id !== 'TRAINING').map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ mode: m.id })}
                      className={`px-2.5 py-1.5 border-2 border-[#111113] font-display text-[11px] whitespace-nowrap ${
                        s.mode === m.id ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {s.mode !== 'TRAINING' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <Stepper
                    label="最大人数"
                    value={`${s.maxPlayers}人`}
                    disabled={!isHost}
                    onDec={() => onUpdateSettings({ maxPlayers: Math.max(2, s.maxPlayers - 1) })}
                    onInc={() => onUpdateSettings({ maxPlayers: Math.min(8, s.maxPlayers + 1) })}
                  />
                  <Stepper
                    label="勝利ポイント"
                    value={`${s.winPoints}pt`}
                    disabled={!isHost}
                    onDec={() => onUpdateSettings({ winPoints: Math.max(1, s.winPoints - 1) })}
                    onInc={() => onUpdateSettings({ winPoints: Math.min(15, s.winPoints + 1) })}
                  />
                  <Stepper
                    label="試合時間"
                    value={`${Math.round(s.matchSeconds / 60)}分`}
                    disabled={!isHost}
                    onDec={() => onUpdateSettings({ matchSeconds: Math.max(60, s.matchSeconds - 60) })}
                    onInc={() => onUpdateSettings({ matchSeconds: Math.min(600, s.matchSeconds + 60) })}
                  />
                  <Stepper
                    label="1ラウンド"
                    value={`${s.roundSeconds}秒`}
                    disabled={!isHost}
                    onDec={() => onUpdateSettings({ roundSeconds: Math.max(15, s.roundSeconds - 5) })}
                    onInc={() => onUpdateSettings({ roundSeconds: Math.min(90, s.roundSeconds + 5) })}
                  />
                </div>
              )}
            </div>

            {/* Map Selector */}
            <div className="ink-box p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-base">MAP</h3>
                <span className="text-xs text-[#52525B] font-bold">
                  {s.mapId === 'RANDOM' ? '毎ラウンドランダム' : MAP_LIST.find((m) => m.id === s.mapId)?.tagline}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ mapId: 'RANDOM' })}
                  className={`border-2 border-[#111113] text-left overflow-hidden ${
                    s.mapId === 'RANDOM' ? 'ring-2 ring-[#111113] ring-offset-1 bg-[#111113] text-[#F5F4EE]' : 'bg-white'
                  }`}
                >
                  <MapPreview mapId="RANDOM" active={s.mapId === 'RANDOM'} />
                  <div className="px-2 py-1 text-[11px] font-display flex items-center gap-1">
                    <Shuffle size={11} />
                    <span>RANDOM</span>
                  </div>
                </button>
                {MAP_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ mapId: m.id as MapId })}
                    className={`border-2 border-[#111113] text-left overflow-hidden ${
                      s.mapId === m.id ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                    }`}
                  >
                    <MapPreview mapId={m.id} active={s.mapId === m.id} />
                    <div className="px-2 py-1 text-[11px] font-display truncate">{m.name}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Anomalies */}
            {s.mode !== 'TRAINING' && (
              <div className="ink-box p-4 sm:p-5">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="font-display text-base">ANOMALY RULES</h3>
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={s.anomaliesEnabled}
                      disabled={!isHost}
                      onChange={(e) => onUpdateSettings({ anomaliesEnabled: e.target.checked })}
                      className="w-4 h-4 accent-[#111113]"
                    />
                    <span>{s.anomaliesEnabled ? 'ON（ラウンド毎に抽選）' : 'OFF'}</span>
                  </label>
                </div>
                {s.anomaliesEnabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {ANOMALY_LIST.map((a) => {
                      const on = s.enabledAnomalies.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          disabled={!isHost}
                          title={a.desc}
                          onClick={() => toggleAnomaly(a.id)}
                          className={`border border-[#111113] px-2 py-1.5 text-left ${
                            on ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#71717A]'
                          }`}
                        >
                          <div className="font-display text-[10px] truncate">{a.name}</div>
                          <div className="text-[10px] truncate opacity-85">{a.jpName}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Bottom action bar */}
        <div className="pt-3 border-t-2 border-[#111113] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-[#B91C1C]">
            {errorMsg ?? connectionError ?? ''}
          </div>
          {isHost ? (
            <button
              type="button"
              disabled={unreadyHumans > 0}
              onClick={() => void handleStart()}
              className="ink-btn bg-[#111113] text-[#F5F4EE] h-12 px-8 font-display text-lg tracking-wide whitespace-nowrap"
            >
              {s.mode === 'TRAINING' ? 'START TRAINING' : 'SELECT WEAPON & START'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleReady}
              className={`ink-btn h-12 px-8 font-display text-lg tracking-wide whitespace-nowrap ${
                me?.ready ? 'bg-white text-[#111113]' : 'bg-[#111113] text-[#F5F4EE]'
              }`}
            >
              {me?.ready ? 'READY ✓' : 'READY UP'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Stepper({
  label,
  value,
  disabled,
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="border border-[#111113] bg-white p-2">
      <div className="text-[11px] font-bold text-[#52525B] mb-1">{label}</div>
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={onDec}
          aria-label={`${label}を減らす`}
          className="w-7 h-7 border border-[#111113] flex items-center justify-center disabled:opacity-40"
        >
          <Minus size={12} />
        </button>
        <span className="font-mono-num font-bold text-sm">{value}</span>
        <button
          type="button"
          disabled={disabled}
          onClick={onInc}
          aria-label={`${label}を増やす`}
          className="w-7 h-7 border border-[#111113] flex items-center justify-center disabled:opacity-40"
        >
          <Plus size={12} />
        </button>
      </div>
    </div>
  );
}
