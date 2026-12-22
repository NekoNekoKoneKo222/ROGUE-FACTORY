import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AbilityHUD } from './components/AbilityHUD';
import { AppWindows } from './components/AppWindows';
import { LobbyScreen } from './components/LobbyScreen';
import { ResultModal } from './components/ResultModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { GameController } from './game/GameController';
import { soundFX } from './game/SoundFX';
import { DEFAULT_CHARACTER_ID, isValidCharacterId, resolveCharacterColors } from './shared/characters/CharacterRegistry';
import { APP_META, PLAYER_COLORS, WEAPON_DEFS } from './shared/constants';
import {
  AppCommand,
  AppType,
  CharacterId,
  CpuDifficulty,
  GameMode,
  GameSnapshot,
  GraphicsQuality,
  MapId,
  NotificationItem,
  ProcessEntry,
  RoomState,
  WallpaperTheme,
  WindowSnapshot,
} from './shared/types';
import {
  Bell,
  Volume2,
  VolumeX,
  Settings,
  Power,
  Grid,
  AlertTriangle,
  Backpack,
  LogOut,
  Play,
  Gamepad2,
} from 'lucide-react';

type Screen = 'TITLE' | 'LOBBY' | 'PLAYING';

export default function App() {
  const [screen, setScreen] = useState<Screen>('TITLE');
  const [isOnline, setIsOnline] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [ping, setPing] = useState(0);

  // プレイヤー設定（localStorage保存）
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('sb_player_name') || 'ブレイカー';
    } catch {
      return 'ブレイカー';
    }
  });
  const [playerColor, setPlayerColor] = useState(() => {
    try {
      return localStorage.getItem('sb_player_color') || PLAYER_COLORS[1].hex;
    } catch {
      return PLAYER_COLORS[1].hex;
    }
  });
  const [characterId, setCharacterId] = useState<CharacterId>(() => {
    try {
      const saved = localStorage.getItem('sb_character_id');
      return isValidCharacterId(saved) ? saved : DEFAULT_CHARACTER_ID;
    } catch {
      return DEFAULT_CHARACTER_ID;
    }
  });
  const [colorVariant, setColorVariant] = useState<1 | 2 | 3 | 4>(() => {
    try {
      const n = Number(localStorage.getItem('sb_color_variant'));
      return [1, 2, 3, 4].includes(n) ? (n as 1 | 2 | 3 | 4) : 1;
    } catch {
      return 1;
    }
  });
  const [volume, setVolume] = useState(0.45);
  const [muted, setMuted] = useState(false);
  const [quality, setQuality] = useState<GraphicsQuality>('HIGH');
  const [theme, setTheme] = useState<WallpaperTheme>('GRAPHITE');

  // 試合設定
  const [mode, setMode] = useState<GameMode>('DESKTOP_BRAWL');
  const [mapId, setMapId] = useState<MapId>('DESKTOP_PRIME');
  const [cpuFill, setCpuFill] = useState(true);
  const [cpuCount, setCpuCount] = useState(3);
  const [cpuDifficulty, setCpuDifficulty] = useState<CpuDifficulty>('NORMAL');

  // 実行時状態
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [activeApp, setActiveApp] = useState<AppType | null>(null);
  const [linkedWindow, setLinkedWindow] = useState<WindowSnapshot | null>(null);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [touchPadEnabled, setTouchPadEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('sb_touch_pad');
      if (saved === '1') return true;
      if (saved === '0') return false;
      return (
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
      );
    } catch {
      return false;
    }
  });
  const [clock, setClock] = useState(() => new Date().toTimeString().slice(0, 5));

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date().toTimeString().slice(0, 5)), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    soundFX.volume = volume;
    soundFX.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    try {
      localStorage.setItem('sb_player_name', playerName);
      localStorage.setItem('sb_character_id', characterId);
      localStorage.setItem('sb_player_color', playerColor);
      localStorage.setItem('sb_color_variant', String(colorVariant));
      localStorage.setItem('sb_touch_pad', touchPadEnabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, [playerName, characterId, playerColor, colorVariant, touchPadEnabled]);

  useEffect(() => {
    const ctrl = new GameController({
      onSnapshot: (snap) => {
        setSnapshot(snap);
        if (snap.phase === 'PLAYING') {
          setScreen('PLAYING');
        }
      },
      onNotify: (item) => {
        setNotifications((prev) => [item, ...prev].slice(0, 18));
      },
      onRoomState: (r) => {
        setRoom(r);
        if (r) {
          setMode(r.mode);
          setMapId(r.mapId);
          setCpuFill(r.cpuFill);
          setCpuDifficulty(r.cpuDifficulty);
          if (r.phase === 'LOBBY') {
            setScreen((prev) => (prev === 'PLAYING' ? 'LOBBY' : prev));
          }
        }
      },
      onOpenNearestApp: (win) => {
        setLinkedWindow(win);
        setActiveApp(win.appType);
        setStartMenuOpen(false);
      },
      onToggleInventory: () => {
        setActiveApp((prev) => (prev === 'EXPLORER' ? null : 'EXPLORER'));
        setStartMenuOpen(false);
      },
      onToggleMenu: () => {
        setStartMenuOpen(false);
        setNotifOpen(false);
        setPauseMenuOpen((p) => !p);
      },
      onPing: setPing,
      onConnectionStatus: setConnected,
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (screen === 'PLAYING' && canvasWrapRef.current) {
      ctrl.setQuality(quality);
      ctrl.setTheme(theme);
      ctrl.mountCanvas(canvasWrapRef.current);
    } else {
      ctrl.unmountCanvas();
    }
  }, [screen, quality, theme]);

  useEffect(() => {
    controllerRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  const handleStartLocal = useCallback(
    (overrideMode?: GameMode) => {
      const m = overrideMode ?? mode;
      setIsOnline(false);
      setActiveApp(null);
      setPauseMenuOpen(false);
      setStartMenuOpen(false);
      setScreen('PLAYING');
      setTimeout(() => {
        const pal = resolveCharacterColors(characterId, colorVariant);
        controllerRef.current?.startLocalMatch({
          mode: m,
          mapId,
          playerName: playerName.trim() || 'ブレイカー',
          characterId,
          playerColor: pal.color,
          playerColorVariant: colorVariant,
          cpuCount: m === 'TRAINING' ? 1 : cpuFill ? cpuCount : 0,
          cpuDifficulty: m === 'TRAINING' ? 'EASY' : cpuDifficulty,
        });
      }, 30);
    },
    [mode, mapId, playerName, characterId, colorVariant, cpuFill, cpuCount, cpuDifficulty]
  );

  const handleCommand = useCallback(async (cmd: AppCommand) => {
    return (await controllerRef.current?.sendAppCommand(cmd)) ?? { ok: false, message: 'コントローラーに接続できません' };
  }, []);

  const handleFetchProcesses = useCallback(async (): Promise<ProcessEntry[]> => {
    return (await controllerRef.current?.getProcesses()) ?? [];
  }, []);

  const handleExitToTitle = useCallback(() => {
    controllerRef.current?.stopLocal();
    if (isOnline) controllerRef.current?.leaveOnlineRoom();
    setSnapshot(null);
    setActiveApp(null);
    setPauseMenuOpen(false);
    setStartMenuOpen(false);
    setNotifOpen(false);
    setIsOnline(false);
    setRoom(null);
    setScreen('TITLE');
  }, [isOnline]);

  const localPlayerId = controllerRef.current?.localPlayerId ?? 'local_p1';
  const me = snapshot?.players.find((p) => p.id === localPlayerId) ?? null;
  const equippedDef = me?.equippedWeapon ? WEAPON_DEFS[me.equippedWeapon] : null;
  const isHost = !isOnline || !room || room.hostId === localPlayerId;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="relative w-full h-full bg-[#111722] overflow-hidden text-slate-100">
      {screen === 'TITLE' && (
        <TitleScreen
          playerName={playerName}
          playerColor={playerColor}
          colorVariant={colorVariant}
          onNameChange={setPlayerName}
          onColorChange={setPlayerColor}
          onVariantChange={setColorVariant}
          onPlayLocal={() => {
            setIsOnline(false);
            setScreen('LOBBY');
          }}
          onOpenOnline={() => {
            setIsOnline(true);
            controllerRef.current?.ensureSocket();
            setScreen('LOBBY');
          }}
          onStartTraining={() => {
            setMode('TRAINING');
            handleStartLocal('TRAINING');
          }}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {screen === 'LOBBY' && (
        <LobbyScreen
          isOnline={isOnline}
          room={room}
          playerName={playerName}
          characterId={characterId}
          playerColor={playerColor}
          colorVariant={colorVariant}
          mode={mode}
          mapId={mapId}
          cpuFill={cpuFill}
          cpuCount={cpuCount}
          cpuDifficulty={cpuDifficulty}
          ping={ping}
          connected={connected}
          localPlayerId={localPlayerId}
          onModeChange={(m) => {
            setMode(m);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ mode: m });
          }}
          onMapChange={(m) => {
            setMapId(m);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ mapId: m });
          }}
          onCharacterChange={(id) => {
            setCharacterId(id);
            const pal = resolveCharacterColors(id, colorVariant);
            setPlayerColor(pal.color);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ characterId: id, color: pal.color, colorVariant });
          }}
          onColorChange={(c) => {
            setPlayerColor(c);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ color: c, colorVariant });
          }}
          onVariantChange={(v) => {
            setColorVariant(v);
            const pal = resolveCharacterColors(characterId, v);
            setPlayerColor(pal.color);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ characterId, color: pal.color, colorVariant: v });
          }}
          onCpuFillChange={(v) => {
            setCpuFill(v);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ cpuFill: v });
          }}
          onCpuCountChange={setCpuCount}
          onCpuDiffChange={(d) => {
            setCpuDifficulty(d);
            if (isOnline) controllerRef.current?.updateOnlineRoom({ cpuDifficulty: d });
          }}
          onCreateRoom={async () => {
            const pal = resolveCharacterColors(characterId, colorVariant);
            const res = await controllerRef.current?.createOnlineRoom(playerName, characterId, pal.color, colorVariant, mode, mapId);
            return res?.ok ? null : res?.error ?? 'ルームを作成できませんでした';
          }}
          onJoinRoom={async (code) => {
            const pal = resolveCharacterColors(characterId, colorVariant);
            const res = await controllerRef.current?.joinOnlineRoom(code, playerName, characterId, pal.color, colorVariant);
            return res?.ok ? null : res?.error ?? 'ルームに参加できませんでした';
          }}
          onStartMatch={() => {
            if (isOnline) {
              controllerRef.current?.startOnlineMatch();
            } else {
              handleStartLocal();
            }
          }}
          onBack={handleExitToTitle}
        />
      )}

      {screen === 'PLAYING' && (
        <div className="relative w-full h-full flex flex-col overflow-hidden">
          {/* Phaser 対戦キャンバス */}
          <div ref={canvasWrapRef} className="relative flex-1 w-full overflow-hidden bg-[#131924] touch-game-area" />

          {/* 上部 HUD */}
          {snapshot && (
            <div className="pointer-events-none absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-4 px-3 py-2 bg-gradient-to-b from-[#0B111C]/90 via-[#0B111C]/65 to-transparent">
              {/* 左: HP / EN / 装備 */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-36 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="font-bold" style={{ color: me?.color || '#F8FAFC' }}>
                      HP {me?.hp ?? 0}/{me?.maxHp ?? 100}
                    </span>
                    <span className="text-sky-300">EN {me?.energy ?? 0}</span>
                  </div>
                  <div className="h-2 w-full bg-slate-900/90 rounded overflow-hidden border border-slate-700">
                    <div
                      className="h-full transition-[width] duration-100"
                      style={{
                        width: `${me ? (me.hp / me.maxHp) * 100 : 0}%`,
                        backgroundColor: (me?.hp ?? 0) > 35 ? me?.color || '#3B82F6' : '#EF4444',
                      }}
                    />
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 bg-[#0F172A]/85 border border-slate-700 rounded text-xs font-mono">
                  <span style={{ color: equippedDef?.color || '#CBD5E1' }}>
                    {equippedDef ? `${equippedDef.ext} ${equippedDef.name}` : '素手'}
                  </span>
                  {me && me.specialCooldown > 0 && (
                    <span className="text-orange-400 tabular-nums">R:{me.specialCooldown.toFixed(1)}秒</span>
                  )}
                  {me && me.dashCooldown > 0 && (
                    <span className="text-slate-400 tabular-nums">Q:{me.dashCooldown.toFixed(1)}秒</span>
                  )}
                </div>
              </div>

              {/* 中央: タイマー・スコア */}
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                {snapshot.mode === 'SYSTEM_CAPTURE' && (
                  <span className="text-blue-400 font-bold">青 {snapshot.teamScores[0]}</span>
                )}
                <span className="px-2.5 py-1 bg-[#0F172A]/90 border border-slate-700 rounded text-sm font-bold text-white">
                  {snapshot.mode === 'TRAINING' ? 'トレーニング' : formatTimer(snapshot.timeRemaining)}
                </span>
                {snapshot.mode === 'SYSTEM_CAPTURE' && (
                  <span className="text-orange-400 font-bold">橙 {snapshot.teamScores[1]}</span>
                )}
                {snapshot.mode === 'VIRUS_INVASION' && (
                  <span className="text-emerald-400">W{snapshot.virusWave} · 残{snapshot.virusRemaining}体</span>
                )}
              </div>

              {/* 右: 撃破数・通貨・Ping */}
              <div className="flex items-center gap-3 font-mono text-xs text-slate-200 tabular-nums">
                <span>撃破 <strong className="text-orange-400">{me?.kos ?? 0}</strong></span>
                <span className="hidden sm:inline text-amber-300">{me?.cycles ?? 0} C</span>
                {isOnline && <span className="text-slate-400">{ping}ms</span>}
                {me?.buff && <span className="text-yellow-300">{me.buff.label}</span>}
              </div>
            </div>
          )}

          {/* システムイベント警告バナー */}
          {snapshot?.activeEvent && (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-4 py-1.5 rounded border shadow-lg font-mono text-xs tabular-nums bg-slate-950/92 border-orange-500 text-orange-300">
              <AlertTriangle className="w-4 h-4 shrink-0 text-orange-400" />
              <span className="font-bold">
                {snapshot.activeEvent.phase === 'WARNING' ? '警告:' : '発生中:'} {snapshot.activeEvent.label}
              </span>
              <span className="text-slate-300">{snapshot.activeEvent.remaining.toFixed(1)}秒</span>
            </div>
          )}

          {/* キャラクター固有能力 HUD（タッチ操作中は上部に控えめ表示・未表示時は下部） */}
          {me && snapshot?.phase === 'PLAYING' && !touchPadEnabled && <AbilityHUD me={me} />}

          {/* iPad / タッチ端末向けバーチャル操作パッド */}
          {me && snapshot?.phase === 'PLAYING' && touchPadEnabled && !activeApp && (
            <TouchControls
              characterId={me.characterId}
              specialCooldown={me.specialCooldown}
              dashCooldown={me.dashCooldown}
              possessing={Boolean(me.possessingWindowId)}
              hasWeapon={Boolean(me.equippedWeapon)}
              onMove={(dir, active) => controllerRef.current?.setTouchMove(dir, active)}
              onJump={(active) => controllerRef.current?.setTouchJump(active)}
              onAttack={(active) => controllerRef.current?.setTouchAttack(active)}
              onCharge={(active) => controllerRef.current?.setTouchCharge(active)}
              onAction={(action) => controllerRef.current?.triggerTouchOneShot(action)}
            />
          )}

          {/* 操作可能なアプリウィンドウ */}
          {activeApp && (
            <AppWindows
              activeApp={activeApp}
              linkedWindow={linkedWindow}
              me={me}
              onClose={() => setActiveApp(null)}
              onSelectApp={(a) => setActiveApp(a)}
              onCommand={handleCommand}
              onFetchProcesses={handleFetchProcesses}
            />
          )}

          {/* スタートメニュー */}
          {startMenuOpen && (
            <div
              className="pointer-events-auto absolute bottom-12 left-2 z-40 w-60 max-h-[65dvh] overflow-y-auto touch-scroll bg-[#0F172A] border border-slate-700 rounded-md shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <div className="px-3 py-2 bg-slate-950 border-b border-slate-800 text-xs font-mono font-bold text-orange-400">
                BREAK OS · v1.0
              </div>
              <div className="p-1.5 space-y-0.5">
                {(Object.keys(APP_META) as AppType[]).map((appKey) => (
                  <button
                    key={appKey}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      setActiveApp(appKey);
                      setLinkedWindow(null);
                      setStartMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 text-xs text-slate-200 hover:bg-slate-800 rounded text-left cursor-pointer"
                  >
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: APP_META[appKey].color }} />
                    <span>{APP_META[appKey].title}</span>
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-800 p-1.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setStartMenuOpen(false);
                    setShowSettings(true);
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 rounded cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  設定
                </button>
                <button
                  type="button"
                  onClick={handleExitToTitle}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs text-red-400 hover:bg-red-950/60 rounded cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  終了
                </button>
              </div>
            </div>
          )}

          {/* 通知センター */}
          {notifOpen && (
            <div
              className="pointer-events-auto absolute bottom-12 right-2 z-40 w-72 max-h-[60dvh] bg-[#0F172A] border border-slate-700 rounded-md shadow-2xl overflow-hidden flex flex-col"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-3 py-2 bg-slate-950 border-b border-slate-800 text-xs font-semibold text-white">
                <span>通知センター</span>
                <button
                  type="button"
                  onClick={() => setNotifications([])}
                  className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                >
                  消去
                </button>
              </div>
              <div className="p-2 space-y-1.5 overflow-y-auto flex-1">
                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">新しい通知はありません</div>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="p-2 bg-slate-900 border border-slate-800 rounded text-[11px]">
                      <div className="flex items-center justify-between font-mono">
                        <span className={n.severity === 'error' ? 'text-red-400' : n.severity === 'warning' ? 'text-amber-400' : 'text-sky-400'}>
                          {n.title}
                        </span>
                        <span className="text-[10px] text-slate-500 tabular-nums">{n.time}</span>
                      </div>
                      <div className="text-slate-300 mt-0.5">{n.body}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 下部 BREAK OS タスクバー */}
          <div className="relative z-30 h-11 shrink-0 bg-[#0B111C] border-t border-slate-800 px-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  setStartMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  startMenuOpen ? 'bg-orange-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                OS
              </button>

              {(Object.keys(APP_META) as AppType[]).map((appKey) => (
                <button
                  key={appKey}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setActiveApp((prev) => (prev === appKey ? null : appKey));
                    setLinkedWindow(null);
                    setStartMenuOpen(false);
                  }}
                  title={APP_META[appKey].title}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeApp === appKey
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: APP_META[appKey].color }} />
                  <span className="hidden md:inline">{APP_META[appKey].short}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 font-mono text-xs text-slate-300">
              <button
                type="button"
                onClick={() => setTouchPadEnabled((v) => !v)}
                className={`p-1.5 rounded cursor-pointer ${
                  touchPadEnabled ? 'bg-orange-500/25 text-orange-300 border border-orange-500/50' : 'hover:bg-slate-800 text-slate-300'
                }`}
                title="タッチ操作パッド ON/OFF"
                aria-label="タッチ操作パッド切替"
              >
                <Gamepad2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveApp((p) => (p === 'EXPLORER' ? null : 'EXPLORER'))}
                className="p-1.5 hover:bg-slate-800 rounded text-slate-300 cursor-pointer"
                title="持ち物 (Tab)"
              >
                <Backpack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="p-1.5 hover:bg-slate-800 rounded text-slate-300 cursor-pointer"
                title="消音 / 解除"
              >
                {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setStartMenuOpen(false);
                }}
                className="relative p-1.5 hover:bg-slate-800 rounded text-slate-300 cursor-pointer"
                title="通知センター"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-0.5 right-0.5 text-[9px] font-bold text-orange-400">
                    {Math.min(9, notifications.length)}
                  </span>
                )}
              </button>
              <span className="px-2 tabular-nums text-slate-200">{clock}</span>
            </div>
          </div>

          {/* Esc メニュー */}
          {pauseMenuOpen && snapshot?.phase !== 'FINISHED' && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4">
              <div className="w-72 bg-[#0F172A] border border-slate-700 rounded-lg p-5 space-y-3 shadow-2xl">
                <div className="text-sm font-bold text-white text-center">BREAK OS · メニュー</div>
                <button
                  type="button"
                  onClick={() => setPauseMenuOpen(false)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  試合に戻る
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPauseMenuOpen(false);
                    setShowSettings(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold rounded cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  設定
                </button>
                <button
                  type="button"
                  onClick={handleExitToTitle}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-900 hover:bg-red-950 text-red-400 border border-slate-700 text-xs font-semibold rounded cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  タイトルへ戻る
                </button>
              </div>
            </div>
          )}

          {/* 試合結果モーダル */}
          {snapshot?.phase === 'FINISHED' && (
            <ResultModal
              snapshot={snapshot}
              isOnline={isOnline}
              isHost={isHost}
              onPlayAgain={() => {
                if (isOnline) controllerRef.current?.startOnlineMatch();
                else handleStartLocal();
              }}
              onBackToLobby={() => {
                if (isOnline) controllerRef.current?.returnOnlineLobby();
                setScreen('LOBBY');
              }}
              onExitTitle={handleExitToTitle}
            />
          )}
        </div>
      )}

      {showSettings && (
        <SettingsModal
          volume={volume}
          muted={muted}
          quality={quality}
          theme={theme}
          onVolumeChange={setVolume}
          onMutedChange={setMuted}
          onQualityChange={setQuality}
          onThemeChange={setTheme}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
