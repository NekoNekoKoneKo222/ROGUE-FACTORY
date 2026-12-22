import Phaser from 'phaser';
import { io, Socket } from 'socket.io-client';
import { CPU_NAMES, FIXED_DT, WORLD_HEIGHT, WORLD_WIDTH } from '../shared/constants';
import { DEFAULT_CHARACTER_ID, pickCpuCharacterId, resolveCharacterColors } from '../shared/characters/CharacterRegistry';
import { SimulationEngine } from '../shared/SimulationEngine';
import {
  AppCommand,
  CharacterId,
  CommandResult,
  CpuDifficulty,
  GameMode,
  GameSnapshot,
  GraphicsQuality,
  MapId,
  NotificationItem,
  PlayerInput,
  ProcessEntry,
  RoomState,
  TeamId,
  WallpaperTheme,
  WindowSnapshot,
} from '../shared/types';
import { BreakOsScene } from './BreakOsScene';
import { soundFX } from './SoundFX';

export interface ControllerCallbacks {
  onSnapshot: (snap: GameSnapshot) => void;
  onNotify: (item: NotificationItem) => void;
  onRoomState: (room: RoomState | null) => void;
  onToggleMenu: () => void;
  onPing: (ping: number) => void;
  onConnectionStatus: (connected: boolean) => void;
}

export class GameController {
  private game: Phaser.Game | null = null;
  private scene: BreakOsScene | null = null;
  private localSim: SimulationEngine | null = null;
  private localRafId: number | null = null;
  private localLastTs = 0;
  private localAccum = 0;
  private socket: Socket | null = null;
  private isOnline = false;
  public localPlayerId = 'local_p1';
  public sessionToken = `tok_${Math.random().toString(36).slice(2, 12)}`;
  private callbacks: ControllerCallbacks;
  private latestSnapshot: GameSnapshot | null = null;
  private pingTimer: number | null = null;
  private container: HTMLElement | null = null;
  private cachedCanvasRect: DOMRect | null = null;
  private lastHudPushAt = 0;
  private lastHudPhase = '';
  private quality: GraphicsQuality = 'HIGH';
  private theme: WallpaperTheme = 'GRAPHITE';
  private touchAutoAimActive = false;
  private touchAttackManual = false;
  private touchManualAngle = 0;

  private input: PlayerInput = {
    left: false,
    right: false,
    jump: false,
    jumpPressed: false,
    crouch: false,
    aimAngle: 0,
    attackPressed: false,
    attackHeld: false,
    shiftHeld: false,
    chargeHeld: false,
    chargeReleased: false,
    grabPressed: false,
    throwPressed: false,
    kickPressed: false,
    specialPressed: false,
    dashPressed: false,
    interactPressed: false,
    possessPressed: false,
    switchClonePressed: false,
  };
  private inputSendTimer: number | null = null;

  private boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private boundMouseMove = (e: MouseEvent) => this.handleMouseMove(e);
  private boundMouseDown = (e: MouseEvent) => this.handleMouseDown(e);
  private boundMouseUp = (e: MouseEvent) => this.handleMouseUp(e);
  private boundTouchAim = (e: TouchEvent) => this.handleTouchAim(e);
  private boundContextMenu = (e: MouseEvent) => e.preventDefault();
  private boundGesture = (e: Event) => e.preventDefault();
  private boundInvalidateRect = () => {
    this.cachedCanvasRect = null;
  };
  private lastTouchEndTime = 0;
  private boundDoubleTapGuard = (e: TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target || this.isTypingTarget(target)) return;
    // Menus/buttons already use CSS touch-action: manipulation (keeps onClick working).
    // Only block Safari double-tap zoom inside the game canvas area.
    if (this.container && this.container.contains(target)) {
      const now = Date.now();
      if (now - this.lastTouchEndTime <= 320 && e.touches.length === 0) {
        e.preventDefault();
      }
      this.lastTouchEndTime = now;
    }
  };

  constructor(callbacks: ControllerCallbacks) {
    this.callbacks = callbacks;
    try {
      const saved = localStorage.getItem('sb_session_token');
      if (saved) this.sessionToken = saved;
      else localStorage.setItem('sb_session_token', this.sessionToken);
    } catch {
      // ignore storage errors
    }
  }

  public mountCanvas(container: HTMLElement) {
    if (this.game && this.container === container) return;
    this.unmountCanvas();
    this.container = container;

    const scene = new BreakOsScene();
    this.scene = scene;
    scene.setLocalPlayerId(this.localPlayerId);
    scene.setQuality(this.quality);
    scene.setTheme(this.theme);

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: container,
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
      backgroundColor: '#131924',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      fps: { target: 60 },
      scene: [scene],
      render: {
        antialias: !(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches),
        powerPreference: 'high-performance',
      },
    });

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    container.addEventListener('mousemove', this.boundMouseMove);
    container.addEventListener('mousedown', this.boundMouseDown);
    container.addEventListener('touchstart', this.boundTouchAim, { passive: true });
    container.addEventListener('touchmove', this.boundTouchAim, { passive: true });
    window.addEventListener('mouseup', this.boundMouseUp);
    container.addEventListener('contextmenu', this.boundContextMenu);
    document.addEventListener('touchend', this.boundDoubleTapGuard, { passive: false });
    document.addEventListener('gesturestart', this.boundGesture, { passive: false });
    document.addEventListener('gesturechange', this.boundGesture, { passive: false });
    window.addEventListener('resize', this.boundInvalidateRect, { passive: true });
    window.addEventListener('scroll', this.boundInvalidateRect, { passive: true });

    if (this.latestSnapshot) {
      scene.pushSnapshot(this.latestSnapshot);
    }
  }

  public unmountCanvas() {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('mouseup', this.boundMouseUp);
    window.removeEventListener('resize', this.boundInvalidateRect);
    window.removeEventListener('scroll', this.boundInvalidateRect);
    document.removeEventListener('touchend', this.boundDoubleTapGuard);
    document.removeEventListener('gesturestart', this.boundGesture);
    document.removeEventListener('gesturechange', this.boundGesture);
    this.cachedCanvasRect = null;
    if (this.container) {
      this.container.removeEventListener('mousemove', this.boundMouseMove);
      this.container.removeEventListener('mousedown', this.boundMouseDown);
      this.container.removeEventListener('touchstart', this.boundTouchAim);
      this.container.removeEventListener('touchmove', this.boundTouchAim);
      this.container.removeEventListener('contextmenu', this.boundContextMenu);
    }
    this.container = null;
    if (this.game) {
      this.game.destroy(true);
      this.game = null;
    }
    this.scene = null;
  }

  public setQuality(q: GraphicsQuality) {
    this.quality = q;
    this.scene?.setQuality(q);
  }

  public setTheme(theme: WallpaperTheme) {
    this.theme = theme;
    this.scene?.setTheme(theme);
  }

  public startLocalMatch(opts: {
    mode: GameMode;
    mapId: MapId;
    playerName: string;
    characterId?: CharacterId;
    playerColor?: string;
    playerColorVariant?: 1 | 2 | 3 | 4;
    cpuCount: number;
    cpuDifficulty: CpuDifficulty;
  }) {
    this.stopLocal();
    this.isOnline = false;
    this.localPlayerId = 'local_p1';
    this.scene?.setLocalPlayerId(this.localPlayerId);

    const sim = new SimulationEngine();
    sim.onNotify = (title, body, severity) => {
      this.callbacks.onNotify({
        id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        severity,
        time: new Date().toTimeString().slice(0, 8),
      });
    };

    const pChar: CharacterId = opts.characterId ?? DEFAULT_CHARACTER_ID;
    const pVar: 1 | 2 | 3 | 4 = opts.playerColorVariant ?? 1;
    const pPal = resolveCharacterColors(pChar, pVar);

    const players: { id: string; name: string; characterId: CharacterId; color: string; colorVariant?: 1 | 2 | 3 | 4; isCpu: boolean; cpuDifficulty?: CpuDifficulty; team?: TeamId }[] = [
      {
        id: this.localPlayerId,
        name: opts.playerName || 'プレイヤー',
        characterId: pChar,
        color: pPal.color,
        colorVariant: pVar,
        isCpu: false,
        team: 0,
      },
    ];
    const usedChars: CharacterId[] = [pChar];
    for (let i = 0; i < opts.cpuCount; i += 1) {
      const cpuChar = pickCpuCharacterId(i, usedChars);
      usedChars.push(cpuChar);
      const cpuVar = (((i % 2) + 1) as 1 | 2);
      const cpuPal = resolveCharacterColors(cpuChar, cpuVar);
      players.push({
        id: `cpu_${i + 1}`,
        name: CPU_NAMES[i % CPU_NAMES.length],
        characterId: cpuChar,
        color: cpuPal.color,
        colorVariant: cpuVar,
        isCpu: true,
        cpuDifficulty: opts.cpuDifficulty,
        team: ((i + 1) % 2) as TeamId,
      });
    }

    sim.startMatch({
      mode: opts.mode,
      mapId: opts.mapId,
      players,
    });
    this.localSim = sim;

    const firstSnap = sim.getSnapshot();
    this.latestSnapshot = firstSnap;
    this.scene?.pushSnapshot(firstSnap);
    this.callbacks.onSnapshot(firstSnap);

    let tickCount = 0;
    this.localLastTs = performance.now();
    this.localAccum = 0;
    const stepLoop = (ts: number) => {
      if (!this.localSim) return;
      const elapsed = Math.min(0.05, Math.max(0, (ts - this.localLastTs) / 1000));
      this.localLastTs = ts;
      this.localAccum += elapsed;

      let steps = 0;
      while (this.localAccum >= FIXED_DT && steps < 2) {
        if (this.touchAutoAimActive) this.applyAutoAim();
        else if (this.touchAttackManual) this.applyManualStickAim();
        this.localSim.setPlayerInput(this.localPlayerId, this.input);
        this.resetOneShot();
        this.localSim.step(FIXED_DT);
        this.localAccum -= FIXED_DT;
        tickCount += 1;
        steps += 1;
      }

      if (steps > 0) {
        const snap = this.localSim.getSnapshot(false);
        this.latestSnapshot = snap;
        this.scene?.pushSnapshot(snap);
        if (tickCount % 3 === 0 || snap.phase === 'FINISHED') {
          this.pushHudSnapshot(snap);
        }
      }

      this.localRafId = window.requestAnimationFrame(stepLoop);
    };
    this.localRafId = window.requestAnimationFrame(stepLoop);
  }

  private pushHudSnapshot(snap: GameSnapshot) {
    const now = performance.now();
    if (snap.phase !== this.lastHudPhase || snap.phase === 'FINISHED' || now - this.lastHudPushAt >= 100) {
      this.lastHudPhase = snap.phase;
      this.lastHudPushAt = now;
      this.callbacks.onSnapshot(snap);
    }
  }

  public stopLocal() {
    if (this.localRafId !== null) {
      window.cancelAnimationFrame(this.localRafId);
      this.localRafId = null;
    }
    this.localAccum = 0;
    if (this.localSim) {
      this.localSim.destroy();
      this.localSim = null;
    }
    soundFX.setMusicPlaying(false);
  }

  public ensureSocket(): Socket {
    if (this.socket) return this.socket;
    const sock = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    sock.on('connect', () => {
      this.callbacks.onConnectionStatus(true);
    });
    sock.on('disconnect', () => {
      this.callbacks.onConnectionStatus(false);
    });
    sock.on('room:state', (room: RoomState) => {
      this.callbacks.onRoomState(room);
    });
    sock.on('game:snapshot', (snap: GameSnapshot) => {
      this.latestSnapshot = snap;
      if (this.touchAutoAimActive) this.applyAutoAim();
      else if (this.touchAttackManual) this.applyManualStickAim();
      this.scene?.pushSnapshot(snap);
      this.pushHudSnapshot(snap);
    });
    sock.on('game:notify', (item: NotificationItem) => {
      this.callbacks.onNotify(item);
    });
    sock.on('ping:pong', (sentAt: number) => {
      if (typeof sentAt === 'number') {
        this.callbacks.onPing(Math.max(1, Math.round(Date.now() - sentAt)));
      }
    });

    if (this.pingTimer === null) {
      this.pingTimer = window.setInterval(() => {
        if (this.socket?.connected) {
          this.socket.emit('ping:check', Date.now());
        }
      }, 2500);
    }

    this.socket = sock;
    return sock;
  }

  public createOnlineRoom(name: string, characterId: CharacterId, color: string, colorVariant: 1 | 2 | 3 | 4, mode: GameMode, mapId: MapId): Promise<{ ok: boolean; code?: string; error?: string }> {
    this.stopLocal();
    const sock = this.ensureSocket();
    return new Promise((resolve) => {
      sock.emit('room:create', { name, characterId, color, colorVariant, mode, mapId, sessionToken: this.sessionToken }, (res: { ok: boolean; code?: string; playerId?: string; room?: RoomState; error?: string }) => {
        if (res.ok && res.playerId) {
          this.isOnline = true;
          this.localPlayerId = res.playerId;
          this.scene?.setLocalPlayerId(res.playerId);
          this.startInputBroadcast();
          if (res.room) this.callbacks.onRoomState(res.room);
        }
        resolve(res);
      });
    });
  }

  public joinOnlineRoom(code: string, name: string, characterId: CharacterId, color: string, colorVariant: 1 | 2 | 3 | 4): Promise<{ ok: boolean; code?: string; error?: string }> {
    this.stopLocal();
    const sock = this.ensureSocket();
    return new Promise((resolve) => {
      sock.emit('room:join', { code, name, characterId, color, colorVariant, sessionToken: this.sessionToken }, (res: { ok: boolean; code?: string; playerId?: string; room?: RoomState; error?: string }) => {
        if (res.ok && res.playerId) {
          this.isOnline = true;
          this.localPlayerId = res.playerId;
          this.scene?.setLocalPlayerId(res.playerId);
          this.startInputBroadcast();
          if (res.room) this.callbacks.onRoomState(res.room);
        }
        resolve(res);
      });
    });
  }

  public updateOnlineRoom(payload: { mode?: GameMode; mapId?: MapId; cpuFill?: boolean; cpuDifficulty?: CpuDifficulty; characterId?: CharacterId; color?: string; colorVariant?: 1 | 2 | 3 | 4; team?: TeamId }) {
    this.socket?.emit('room:update', payload);
  }

  public cycleWeapon() {
    if (this.isOnline && this.socket?.connected) {
      this.socket.emit('game:cycle_weapon');
    } else if (this.localSim) {
      this.localSim.cycleWeapon(this.localPlayerId);
    }
  }

  private flushOnlineInput() {
    if (this.isOnline && this.socket?.connected) {
      this.socket.emit('game:input', this.input);
      this.resetOneShot();
    }
  }

  public setTouchMove(dir: 'left' | 'right' | 'crouch', active: boolean) {
    soundFX.unlock();
    this.input[dir] = active;
  }

  public setTouchJump(active: boolean) {
    soundFX.unlock();
    if (active && !this.input.jump) {
      this.input.jumpPressed = true;
      this.input.jump = active;
      this.flushOnlineInput();
      return;
    }
    this.input.jump = active;
  }

  private findAutoAimTarget(): { x: number; y: number } | null {
    const snap = this.latestSnapshot;
    if (!snap) return null;
    const me = snap.players.find((p) => p.id === this.localPlayerId);
    if (!me) return null;

    let best: { x: number; y: number } | null = null;
    let bestDistSq = Infinity;

    for (const p of snap.players) {
      if (p.id === this.localPlayerId || !p.alive) continue;
      if (snap.mode === 'SYSTEM_CAPTURE' && p.team === me.team) continue;
      const dx = p.x - me.x;
      const dy = p.y - me.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { x: p.x, y: p.y };
      }
    }

    for (const v of snap.viruses) {
      if (v.hp <= 0) continue;
      const dx = v.x - me.x;
      const dy = v.y - me.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { x: v.x, y: v.y };
      }
    }

    if (!best && snap.cursorBoss.active) {
      best = { x: snap.cursorBoss.x, y: snap.cursorBoss.y };
    }

    return best;
  }

  private applyAutoAim() {
    const snap = this.latestSnapshot;
    if (!snap) return;
    const me = snap.players.find((p) => p.id === this.localPlayerId);
    if (!me) return;
    const target = this.findAutoAimTarget();
    if (target) {
      this.input.aimAngle = Math.atan2(target.y - me.y, target.x - me.x);
      this.scene?.setAimWorld(target.x, target.y, true);
    } else {
      const dir = me.facing >= 0 ? 1 : -1;
      this.input.aimAngle = dir > 0 ? 0 : Math.PI;
      this.scene?.setAimWorld(me.x + dir * 130, me.y, false);
    }
  }

  private applyManualStickAim() {
    const snap = this.latestSnapshot;
    if (!snap) return;
    const me = snap.players.find((p) => p.id === this.localPlayerId);
    this.input.aimAngle = this.touchManualAngle;
    if (me) {
      this.scene?.setAimWorld(
        me.x + Math.cos(this.touchManualAngle) * 145,
        me.y + Math.sin(this.touchManualAngle) * 145,
        false
      );
    }
  }

  public setTouchAttackStick(state: { active: boolean; autoAim: boolean; dx: number; dy: number }) {
    soundFX.unlock();
    if (!state.active) {
      this.touchAutoAimActive = false;
      this.touchAttackManual = false;
      this.input.attackHeld = false;
      this.scene?.setAimWorld(
        this.latestSnapshot?.players.find((p) => p.id === this.localPlayerId)?.x ?? WORLD_WIDTH / 2,
        this.latestSnapshot?.players.find((p) => p.id === this.localPlayerId)?.y ?? WORLD_HEIGHT / 2,
        false
      );
      return;
    }

    const wasHeld = this.input.attackHeld;
    if (state.autoAim) {
      this.touchAutoAimActive = true;
      this.touchAttackManual = false;
      this.applyAutoAim();
    } else {
      this.touchAutoAimActive = false;
      this.touchAttackManual = true;
      this.touchManualAngle = Math.atan2(state.dy, state.dx);
      this.applyManualStickAim();
    }

    if (!wasHeld) {
      this.input.attackPressed = true;
      this.input.attackHeld = true;
      this.flushOnlineInput();
      return;
    }
    this.input.attackHeld = true;
  }

  public setTouchAttack(active: boolean) {
    this.setTouchAttackStick({ active, autoAim: true, dx: 0, dy: 0 });
  }

  public setTouchCharge(active: boolean) {
    soundFX.unlock();
    if (active) {
      if (!this.touchAttackManual) this.applyAutoAim();
      this.input.shiftHeld = true;
      this.input.chargeHeld = true;
    } else {
      this.input.shiftHeld = false;
      if (this.input.chargeHeld) {
        if (!this.touchAttackManual) this.applyAutoAim();
        this.input.chargeHeld = false;
        this.input.chargeReleased = true;
      }
    }
  }

  public triggerTouchOneShot(
    action: 'grab' | 'throw' | 'kick' | 'special' | 'dash' | 'switchClone' | 'cycleWeapon'
  ) {
    soundFX.unlock();
    switch (action) {
      case 'grab':
        this.input.grabPressed = true;
        break;
      case 'throw':
        if (!this.touchAttackManual) this.applyAutoAim();
        this.input.throwPressed = true;
        break;
      case 'kick':
        if (!this.touchAttackManual) this.applyAutoAim();
        this.input.kickPressed = true;
        break;
      case 'special':
        if (!this.touchAttackManual) this.applyAutoAim();
        this.input.specialPressed = true;
        this.flushOnlineInput();
        break;
      case 'dash':
        this.input.dashPressed = true;
        this.flushOnlineInput();
        break;
      case 'switchClone':
        this.input.switchClonePressed = true;
        this.flushOnlineInput();
        break;
      case 'cycleWeapon':
        this.cycleWeapon();
        break;
    }
  }

  public startOnlineMatch() {
    this.socket?.emit('room:start');
  }

  public returnOnlineLobby() {
    this.socket?.emit('room:return_lobby');
  }

  public leaveOnlineRoom() {
    this.stopInputBroadcast();
    this.socket?.emit('room:leave');
    this.isOnline = false;
    this.callbacks.onRoomState(null);
  }

  private startInputBroadcast() {
    this.stopInputBroadcast();
    this.inputSendTimer = window.setInterval(() => {
      if (!this.isOnline || !this.socket?.connected) return;
      this.socket.emit('game:input', this.input);
      this.resetOneShot();
    }, 33);
  }

  private stopInputBroadcast() {
    if (this.inputSendTimer !== null) {
      window.clearInterval(this.inputSendTimer);
      this.inputSendTimer = null;
    }
  }

  private isTypingTarget(el: EventTarget | null): boolean {
    if (!el || !(el instanceof HTMLElement)) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  private resetOneShot() {
    this.input.jumpPressed = false;
    this.input.attackPressed = false;
    this.input.chargeReleased = false;
    this.input.grabPressed = false;
    this.input.throwPressed = false;
    this.input.kickPressed = false;
    this.input.specialPressed = false;
    this.input.dashPressed = false;
    this.input.interactPressed = false;
    this.input.possessPressed = false;
    this.input.switchClonePressed = false;
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.code === 'Escape') {
      this.callbacks.onToggleMenu();
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      if (this.latestSnapshot?.phase === 'PLAYING') {
        this.cycleWeapon();
      }
      return;
    }
    if (this.isTypingTarget(e.target)) return;

    soundFX.unlock();

    switch (e.code) {
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.shiftHeld = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'KeyW':
      case 'Space':
      case 'ArrowUp':
        e.preventDefault();
        if (!this.input.jump) this.input.jumpPressed = true;
        this.input.jump = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.crouch = true;
        break;
      case 'KeyQ':
        this.input.dashPressed = true;
        break;
      case 'KeyF':
        this.input.throwPressed = true;
        break;
      case 'KeyK':
        this.input.kickPressed = true;
        break;
      case 'KeyC':
        this.input.switchClonePressed = true;
        break;
      case 'KeyR':
        this.input.specialPressed = true;
        break;
      case 'KeyE':
        this.input.grabPressed = true;
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    switch (e.code) {
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.shiftHeld = false;
        if (this.input.chargeHeld) {
          this.input.chargeHeld = false;
          this.input.chargeReleased = true;
        }
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'KeyW':
      case 'Space':
      case 'ArrowUp':
        this.input.jump = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.crouch = false;
        break;
    }
  }

  private findNearestWindow(): WindowSnapshot | null {
    if (!this.latestSnapshot) return null;
    const me = this.latestSnapshot.players.find((p) => p.id === this.localPlayerId);
    if (!me) return null;
    let best: WindowSnapshot | null = null;
    let bestD = 120;
    for (const w of this.latestSnapshot.windows) {
      if (w.crashed) continue;
      const d = Math.hypot(me.x - w.x, me.y - w.y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  private toWorldCoords(e: { clientX: number; clientY: number }): { x: number; y: number } {
    if (!this.cachedCanvasRect) {
      const canvas = this.container?.querySelector('canvas');
      if (!canvas) return { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };
      this.cachedCanvasRect = canvas.getBoundingClientRect();
    }
    const rect = this.cachedCanvasRect;
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * WORLD_WIDTH,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * WORLD_HEIGHT,
    };
  }

  private handleTouchAim(e: TouchEvent) {
    if (e.touches.length === 0) return;
    if (e.type === 'touchstart') {
      this.cachedCanvasRect = null;
      soundFX.unlock();
    }
    const touch = e.touches[0];
    const pt = this.toWorldCoords({ clientX: touch.clientX, clientY: touch.clientY });
    this.scene?.setAimWorld(pt.x, pt.y);
    const me = this.latestSnapshot?.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      this.input.aimAngle = Math.atan2(pt.y - me.y, pt.x - me.x);
    }
  }

  private handleMouseMove(e: MouseEvent) {
    const pt = this.toWorldCoords(e);
    this.scene?.setAimWorld(pt.x, pt.y);
    const me = this.latestSnapshot?.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      this.input.aimAngle = Math.atan2(pt.y - me.y, pt.x - me.x);
    }
  }

  private handleMouseDown(e: MouseEvent) {
    soundFX.unlock();
    const pt = this.toWorldCoords(e);
    this.scene?.setAimWorld(pt.x, pt.y);
    const me = this.latestSnapshot?.players.find((p) => p.id === this.localPlayerId);
    if (me) {
      this.input.aimAngle = Math.atan2(pt.y - me.y, pt.x - me.x);
    }
    if (e.button === 0) {
      if (this.input.shiftHeld || e.shiftKey) {
        this.input.shiftHeld = true;
        this.input.chargeHeld = true;
      } else {
        this.input.attackPressed = true;
        this.input.attackHeld = true;
      }
    } else if (e.button === 2) {
      this.input.grabPressed = true;
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.input.attackHeld = false;
      if (this.input.chargeHeld) {
        this.input.chargeHeld = false;
        this.input.chargeReleased = true;
      }
    }
  }

  public dispose() {
    this.stopLocal();
    this.stopInputBroadcast();
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.unmountCanvas();
    this.socket?.disconnect();
    this.socket = null;
  }
}
