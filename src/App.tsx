import { useCallback, useEffect, useRef, useState } from 'react';
import { getHudAccent } from './shared/color.ts';
import type { FighterInput, GameMode, PhysicsLabSettings, RoomSettings, RoomState, WeaponId, WeaponSkin, WorldSnapshot } from './shared/types.ts';
import { GameController } from './game/controller.ts';
import type { ConnectionStatus, HudSnapshot, TouchAimGesture, TouchPulseKey, TouchPulseOptions } from './game/controller.ts';
import {
  awardMasteryXp,
  getMasteryEntry,
  loadMastery,
  loadProfile,
  loadSettings,
  saveMastery,
  saveProfile,
  saveSettings,
} from './game/storage.ts';
import type { MasteryMap, UserProfile, UserSettings } from './game/storage.ts';
import { TitleScreen } from './components/TitleScreen.tsx';
import { LobbyScreen } from './components/LobbyScreen.tsx';
import { WeaponSelectScreen } from './components/WeaponSelectScreen.tsx';
import { BattleHud } from './components/BattleHud.tsx';
import { TouchControls } from './components/TouchControls.tsx';
import { ResultsScreen } from './components/ResultsScreen.tsx';
import type { MasteryGainSummary } from './components/ResultsScreen.tsx';
import { MasteryScreen } from './components/MasteryScreen.tsx';
import { SettingsScreen } from './components/SettingsScreen.tsx';
import { HowToPlayScreen } from './components/HowToPlayScreen.tsx';
import { PhysicsLabPanel } from './components/PhysicsLabPanel.tsx';

type OverlayScreen = 'TITLE' | 'PLAY' | 'WEAPONS' | 'MASTERY' | 'SETTINGS' | 'HOW_TO_PLAY';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);

  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [mastery, setMastery] = useState<MasteryMap>(() => loadMastery());
  const [screen, setScreen] = useState<OverlayScreen>('TITLE');
  const [initialJoinCode, setInitialJoinCode] = useState('');

  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [dummyAggressive, setDummyAggressive] = useState(false);
  const [labSettings, setLabSettings] = useState<PhysicsLabSettings>({
    cooldownsDisabled: false,
    gravityOverride: false,
    gravityAngle: Math.PI / 2,
    freezeCpu: false,
    slowMo: false,
  });
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('IDLE');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [resultsSnap, setResultsSnap] = useState<WorldSnapshot | null>(null);
  const [hasReplay, setHasReplay] = useState(false);
  const [masteryGain, setMasteryGain] = useState<MasteryGainSummary | null>(null);
  const [isCoarse, setIsCoarse] = useState<boolean>(() => detectTouchDevice());

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const handler = () => setIsCoarse(detectTouchDevice());
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Read ?room=CODE invite query parameter on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      setInitialJoinCode(code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
      setScreen('PLAY');
    }
  }, []);

  // Mount persistent GameController once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctrl = new GameController(canvas, loadSettings(), {
      onRoomChange: (nextRoom, pid) => {
        setRoom(nextRoom);
        setLocalPlayerId(pid);
        if (nextRoom && nextRoom.phase === 'LOBBY') {
          setResultsSnap(null);
          setMasteryGain(null);
          setPaused(false);
          setScreen('PLAY');
        }
      },
      onHudChange: (nextHud) => {
        setHud(nextHud);
        if (nextHud) {
          document.documentElement.style.setProperty(
            '--chaos-accent',
            getHudAccent(nextHud.colorLevel, nextHud.overcolor),
          );
        } else {
          document.documentElement.style.setProperty('--chaos-accent', '#111113');
        }
      },
      onMatchFinished: (snap, pid, replayAvailable) => {
        setResultsSnap(snap);
        setHasReplay(replayAvailable);
        setPaused(false);
        const myStat = pid ? snap.stats?.find((s) => s.id === pid) : undefined;
        if (myStat && snap.mode !== 'TRAINING') {
          const won = myStat.rank === 1;
          const xp = 35 + myStat.score * 22 + myStat.kos * 14 + Math.round(myStat.damageDealt / 18) + (won ? 45 : 0);
          const res = awardMasteryXp(myStat.weaponId, xp, won, myStat.kos);
          setMastery(res.map);
          setMasteryGain({
            weaponId: myStat.weaponId,
            xpGained: xp,
            prevLevel: res.prevLevel,
            newLevel: res.newLevel,
          });
        } else {
          setMasteryGain(null);
        }
      },
      onConnectionChange: (status, err) => {
        setConnectionStatus(status);
        setConnectionError(err ?? null);
      },
      onTogglePause: () => {
        const next = !pausedRef.current;
        setPaused(next);
        controllerRef.current?.setPaused(next);
      },
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, []);

  // Enable gameplay inputs strictly during active battle
  const inBattle = Boolean(room && (room.phase === 'PLAYING' || room.phase === 'ROUND_END'));
  const isSpectator = Boolean(room?.players.find((p) => p.id === localPlayerId)?.isSpectator);
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setInputEnabled(inBattle && !isSpectator);
    ctrl.setAttractMode(!room && screen === 'TITLE');
  }, [inBattle, isSpectator, room, screen]);

  const unlockAudio = useCallback(() => {
    controllerRef.current?.unlockAudio();
  }, []);

  const updateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    saveSettings(next);
    controllerRef.current?.applySettings(next);
  }, []);

  const updateName = useCallback((name: string) => {
    const next = { ...profileRef.current, name };
    setProfile(next);
    saveProfile(next);
  }, []);

  const updateFavoriteWeapon = useCallback((weaponId: WeaponId) => {
    const next = { ...profileRef.current, favoriteWeapon: weaponId };
    setProfile(next);
    saveProfile(next);
  }, []);

  const handleChangeSkin = useCallback((weaponId: WeaponId, skin: WeaponSkin) => {
    setMastery((prev) => {
      const entry = getMasteryEntry(prev, weaponId);
      const next = { ...prev, [weaponId]: { ...entry, skin } };
      saveMastery(next);
      return next;
    });
  }, []);

  const handleOpenLocal = useCallback(
    (mode: GameMode) => {
      unlockAudio();
      setDummyAggressive(false);
      controllerRef.current?.openLocalRoom(profileRef.current.name, mode, profileRef.current.favoriteWeapon);
    },
    [unlockAudio],
  );

  const handleCreateOnline = useCallback(
    async (mode: GameMode) => {
      unlockAudio();
      return (
        controllerRef.current?.createOnlineRoom(profileRef.current.name, mode, profileRef.current.favoriteWeapon) ?? {
          ok: false,
          error: '初期化中です。',
        }
      );
    },
    [unlockAudio],
  );

  const handleJoinOnline = useCallback(
    async (code: string) => {
      unlockAudio();
      return (
        controllerRef.current?.joinOnlineRoom(code, profileRef.current.name, profileRef.current.favoriteWeapon) ?? {
          ok: false,
          error: '初期化中です。',
        }
      );
    },
    [unlockAudio],
  );

  const handleTogglePause = useCallback(() => {
    const next = !pausedRef.current;
    setPaused(next);
    controllerRef.current?.setPaused(next);
  }, []);

  const handleReturnLobby = useCallback(() => {
    setPaused(false);
    setResultsSnap(null);
    controllerRef.current?.returnToLobby();
  }, []);

  const handleLeaveTitle = useCallback(() => {
    setPaused(false);
    setResultsSnap(null);
    setHud(null);
    controllerRef.current?.leaveToTitle();
    setScreen('TITLE');
    if (window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const showTouch =
    inBattle &&
    !isSpectator &&
    !paused &&
    (settings.touchControls === 'ON' || (settings.touchControls === 'AUTO' && isCoarse));

  useEffect(() => {
    controllerRef.current?.setTouchControlsActive(showTouch);
  }, [showTouch]);

  const handleTouchChange = useCallback((patch: Partial<FighterInput> & { aimActive?: boolean }) => {
    controllerRef.current?.updateTouchInput(patch);
  }, []);

  const handleTouchFirePulse = useCallback((key: TouchPulseKey, opts?: TouchPulseOptions) => {
    controllerRef.current?.triggerTouchPulse(key, opts);
  }, []);

  const handleTouchLockAim = useCallback((angle?: number, autoAim?: boolean, durationMs?: number) => {
    controllerRef.current?.lockTouchAimAngle(angle, autoAim, durationMs);
  }, []);

  const handleTouchAimPreview = useCallback((gesture: TouchAimGesture | null) => {
    controllerRef.current?.setTouchAimPreview(gesture);
  }, []);

  const me = room?.players.find((p) => p.id === localPlayerId) ?? null;

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden bg-[#F5F4EE] select-none"
      onPointerDown={unlockAudio}
    >
      {/* Persistent full-viewport Canvas 2D (decoupled from React renders) */}
      <canvas
        ref={canvasRef}
        className="game-touch-surface block w-full h-full cursor-crosshair"
        aria-label="MONO CHAOS ゲームキャンバス"
      />

      {/* Active Battle HUD & Multi-Touch Controls */}
      {inBattle && hud && (
        <BattleHud
          hud={{ ...hud, isPaused: paused }}
          connectionStatus={connectionStatus}
          connectionError={connectionError}
          touchVisible={showTouch}
          isHost={Boolean(me?.isHost)}
          dummyAggressive={dummyAggressive}
          onTogglePause={handleTogglePause}
          onReturnLobby={handleReturnLobby}
          onLeaveTitle={handleLeaveTitle}
          onTrainingWeapon={(wid) => {
            updateFavoriteWeapon(wid);
            controllerRef.current?.selectWeapon(wid);
          }}
          onTrainingColor={(lvl, over) => controllerRef.current?.setTrainingColor(lvl, over)}
          onTrainingResetDummy={() => controllerRef.current?.resetTrainingDummy()}
          onToggleDummyAggressive={() => {
            const next = !dummyAggressive;
            setDummyAggressive(next);
            controllerRef.current?.setTrainingDummyAggressive(next);
          }}
        />
      )}

      {inBattle && hud?.mode === 'TRAINING' && !paused && (
        <PhysicsLabPanel
          settings={labSettings}
          onChangeSettings={(partial) => {
            setLabSettings((prev) => {
              const next = { ...prev, ...partial };
              controllerRef.current?.setPhysicsLabSettings(partial);
              return next;
            });
          }}
          onSetColor={(lvl, over) => controllerRef.current?.setTrainingColor(lvl, over)}
          onSwitchPlayerWeapon={(wid) => {
            updateFavoriteWeapon(wid);
            controllerRef.current?.selectWeapon(wid);
          }}
          onSetCpuWeapon={(wid) => controllerRef.current?.labSetCpuWeapon(wid)}
          onAddCpu={() => controllerRef.current?.labAddCpu()}
          onRemoveCpu={() => controllerRef.current?.labRemoveCpu()}
          onTriggerRagdoll={() => controllerRef.current?.labTriggerRagdoll()}
          onBreakTerrain={() => controllerRef.current?.labBreakTerrain()}
          onSpawnProp={(kind) => controllerRef.current?.labSpawnProp(kind)}
          onResetStage={() => {
            controllerRef.current?.labResetStage();
            const synced = controllerRef.current?.getPhysicsLabSettings();
            if (synced) setLabSettings(synced);
          }}
        />
      )}

      {showTouch && (
        <TouchControls
          hudLocal={hud?.local ?? null}
          colorLevel={hud?.colorLevel ?? 0}
          onChange={handleTouchChange}
          onFirePulse={handleTouchFirePulse}
          onLockAim={handleTouchLockAim}
          onAimPreview={handleTouchAimPreview}
        />
      )}

      {/* Pre-match 15s Weapon Selection */}
      {room && room.phase === 'WEAPON_SELECT' && (
        <WeaponSelectScreen
          mode="MATCH_PICK"
          selectedWeapon={me?.weaponId ?? profile.favoriteWeapon}
          mastery={mastery}
          room={room}
          localPlayerId={localPlayerId}
          onSelect={(wid) => {
            updateFavoriteWeapon(wid);
            controllerRef.current?.selectWeapon(wid);
          }}
          onConfirm={() => controllerRef.current?.lockWeapon()}
        />
      )}

      {/* Results & Highlight Replay */}
      {resultsSnap && (
        <ResultsScreen
          snapshot={resultsSnap}
          localPlayerId={localPlayerId}
          isHost={Boolean(me?.isHost)}
          isOnline={Boolean(room?.isOnline)}
          hasReplay={hasReplay}
          masteryGain={masteryGain}
          onStartReplay={() => controllerRef.current?.startReplay()}
          onStopReplay={() => controllerRef.current?.stopReplay()}
          onReturnLobby={handleReturnLobby}
          onLeaveTitle={handleLeaveTitle}
        />
      )}

      {/* Non-battle screens */}
      {!room && screen === 'TITLE' && (
        <TitleScreen
          playerName={profile.name}
          onChangeName={updateName}
          muted={settings.muted}
          onToggleMute={() => updateSettings({ ...settings, muted: !settings.muted })}
          onNavigate={(next) => {
            unlockAudio();
            setScreen(next);
          }}
        />
      )}

      {((!room && screen === 'PLAY') || (room && room.phase === 'LOBBY')) && (
        <LobbyScreen
          room={room}
          localPlayerId={localPlayerId}
          connectionStatus={connectionStatus}
          connectionError={connectionError}
          initialJoinCode={initialJoinCode}
          onBack={() => setScreen('TITLE')}
          onOpenLocal={handleOpenLocal}
          onCreateOnline={handleCreateOnline}
          onJoinOnline={handleJoinOnline}
          onLeaveRoom={handleLeaveTitle}
          onUpdateSettings={(patch: Partial<RoomSettings>) => controllerRef.current?.updateSettings(patch)}
          onAddCpu={() => controllerRef.current?.addCpu()}
          onRemoveCpu={(id) => controllerRef.current?.removeCpu(id)}
          onSwapTeam={(id) => controllerRef.current?.swapTeam(id)}
          onToggleReady={() => controllerRef.current?.toggleReady()}
          onStartMatch={() => controllerRef.current?.startMatch() ?? Promise.resolve({ ok: false })}
        />
      )}

      {!room && screen === 'WEAPONS' && (
        <WeaponSelectScreen
          mode="BROWSE"
          selectedWeapon={profile.favoriteWeapon}
          mastery={mastery}
          onSelect={updateFavoriteWeapon}
          onBack={() => setScreen('TITLE')}
        />
      )}

      {!room && screen === 'MASTERY' && (
        <MasteryScreen
          mastery={mastery}
          onChangeSkin={handleChangeSkin}
          onBack={() => setScreen('TITLE')}
        />
      )}

      {!room && screen === 'SETTINGS' && (
        <SettingsScreen
          settings={settings}
          onChange={updateSettings}
          onBack={() => setScreen('TITLE')}
        />
      )}

      {!room && screen === 'HOW_TO_PLAY' && (
        <HowToPlayScreen onBack={() => setScreen('TITLE')} />
      )}
    </div>
  );
}
