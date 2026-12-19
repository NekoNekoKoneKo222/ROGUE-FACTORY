import { Pause, Play, RotateCcw } from 'lucide-react';
import { ANOMALIES_BY_ID } from '../shared/anomalies.ts';
import { getHudAccent, lerpHex } from '../shared/color.ts';
import type { WeaponId } from '../shared/types.ts';
import { WEAPON_LIST, WEAPONS_BY_ID } from '../shared/weapons.ts';
import type { ConnectionStatus, HudSnapshot } from '../game/controller.ts';
import { WeaponIcon } from './WeaponIcon.tsx';

interface BattleHudProps {
  hud: HudSnapshot;
  connectionStatus: ConnectionStatus;
  connectionError: string | null;
  touchVisible: boolean;
  isHost: boolean;
  dummyAggressive: boolean;
  onTogglePause: () => void;
  onReturnLobby: () => void;
  onLeaveTitle: () => void;
  onTrainingWeapon: (weaponId: WeaponId) => void;
  onTrainingColor: (level: number, overcolor?: boolean) => void;
  onTrainingResetDummy: () => void;
  onToggleDummyAggressive: () => void;
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function BattleHud({
  hud,
  connectionStatus,
  connectionError,
  touchVisible,
  isHost,
  dummyAggressive,
  onTogglePause,
  onReturnLobby,
  onLeaveTitle,
  onTrainingWeapon,
  onTrainingColor,
  onTrainingResetDummy,
  onToggleDummyAggressive,
}: BattleHudProps) {
  const accent = getHudAccent(hud.colorLevel, hud.overcolor);
  const loc = hud.local;
  const activeWeaponId: WeaponId = loc?.heldWeaponType ?? 'EMPTY_HAND';
  const weaponDef = WEAPONS_BY_ID[activeWeaponId];
  const colorMix = Math.min(1, Math.max(0, (hud.colorLevel - 20) / 55));

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* Top strip: Scores + Shared COLOR LEVEL + Timers + Pause */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Left: Compact scoreboard */}
        <div className="flex flex-col gap-1 max-w-[34vw] sm:max-w-[260px]">
          {hud.mode === 'TEAM' ? (
            <div className="ink-box-sm px-2.5 py-1.5 flex items-center gap-3 font-mono-num text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 border border-[#111113]" style={{ backgroundColor: lerpHex('#111113', '#D93829', Math.max(0.25, colorMix)) }} />
                <span>A: {hud.teamScoreA}</span>
              </span>
              <span aria-hidden="true">/</span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 border border-[#111113]" style={{ backgroundColor: lerpHex('#71717A', '#1D56B8', Math.max(0.25, colorMix)) }} />
                <span>B: {hud.teamScoreB}</span>
              </span>
              <span className="text-[10px] text-[#52525B]">({hud.winPoints}pt)</span>
            </div>
          ) : hud.mode !== 'TRAINING' ? (
            <div className="ink-box-sm px-2 py-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-bold">
              {hud.fighters.slice(0, 8).map((f) => (
                <div
                  key={f.id}
                  className={`flex items-center gap-1 ${f.alive ? 'opacity-100' : 'opacity-40 line-through'}`}
                >
                  <span
                    className="w-2 h-2 border border-[#111113] shrink-0"
                    style={{ backgroundColor: lerpHex('#111113', f.color, colorMix) }}
                  />
                  <span className="truncate max-w-[60px]">{f.name}</span>
                  <span className="font-mono-num">{f.score}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="ink-box-sm px-2.5 py-1 text-xs font-display">TRAINING</div>
          )}

          {hud.activeAnomalies.length > 0 && (
            <div className="bg-[#111113] text-[#F5F4EE] px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1.5 w-fit">
              <span>RULE:</span>
              {hud.activeAnomalies.map((a) => ANOMALIES_BY_ID[a]?.jpName ?? a).join(' + ')}
            </div>
          )}
        </div>

        {/* Center: COLOR LEVEL Gauge */}
        <div className="flex flex-col items-center w-[40vw] max-w-[340px] min-w-[160px]">
          <div className="w-full ink-box-sm px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[10px] font-bold leading-none mb-1">
              <span className="font-display tracking-wide" style={{ color: accent }}>
                {hud.colorStage}
              </span>
              <span className="font-mono-num">{Math.floor(hud.colorLevel)}%</span>
            </div>
            <div className="relative h-2.5 bg-white border border-[#111113] overflow-hidden">
              <div
                className="h-full"
                style={{
                  width: `${Math.min(100, hud.colorLevel)}%`,
                  background: hud.overcolor
                    ? 'linear-gradient(90deg, #D92638, #E09112, #1D56B8, #D92638)'
                    : hud.colorLevel >= 25
                      ? `linear-gradient(90deg, #111113, ${accent})`
                      : '#111113',
                }}
              />
              {[25, 50, 75].map((mark) => (
                <span
                  key={mark}
                  className="absolute top-0 bottom-0 w-px bg-[#111113]/50"
                  style={{ left: `${mark}%` }}
                />
              ))}
            </div>
          </div>

          {hud.mode !== 'TRAINING' && (
            <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-num font-bold bg-[#F5F4EE]/92 border border-[#111113] px-2 py-0.5">
              <span>R{hud.round}</span>
              <span aria-hidden="true">·</span>
              <span className={hud.roundTimer <= 5 ? 'text-[#D92638]' : ''}>
                {Math.ceil(hud.roundTimer)}s
              </span>
              <span aria-hidden="true">/</span>
              <span>{hud.suddenDeath ? 'SUDDEN DEATH' : fmtClock(hud.matchTimer)}</span>
            </div>
          )}
        </div>

        {/* Right: Pause / Menu button */}
        <div className="flex items-center gap-2">
          {hud.isSpectator && (
            <span className="ink-box-sm px-2 py-1 text-[11px] font-bold">観戦中</span>
          )}
          <button
            type="button"
            onClick={onTogglePause}
            aria-label="メニューを開く"
            className="pointer-events-auto ink-btn bg-[#F5F4EE] text-[#111113] w-10 h-10 flex items-center justify-center"
          >
            <Pause size={18} />
          </button>
        </div>
      </div>

      {/* Training sandbox quick toolbar (left side to avoid overlapping PhysicsLabPanel on right) */}
      {hud.mode === 'TRAINING' && (
        <div className="pointer-events-auto self-start my-auto ink-box-sm p-2.5 w-44 flex flex-col gap-2 text-[11px]">
          <div className="font-display text-xs border-b border-[#111113]/25 pb-1">SANDBOX</div>
          <label className="flex flex-col gap-1 font-bold">
            <span>武器切替</span>
            <select
              value={loc?.chosenWeapon ?? 'HAMMER'}
              onChange={(e) => onTrainingWeapon(e.target.value as WeaponId)}
              className="border border-[#111113] bg-white px-1.5 py-1 text-[11px] font-bold"
            >
              {WEAPON_LIST.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.jpName})
                </option>
              ))}
            </select>
          </label>
          <div>
            <div className="font-bold mb-1">色彩率テスト</div>
            <div className="grid grid-cols-3 gap-1">
              {[0, 25, 50, 75, 100].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onTrainingColor(lvl, false)}
                  className="border border-[#111113] bg-white hover:bg-[#111113] hover:text-white py-1 font-mono-num font-bold text-[10px]"
                >
                  {lvl}%
                </button>
              ))}
              <button
                type="button"
                onClick={() => onTrainingColor(100, true)}
                className="border border-[#111113] bg-[#D92638] text-white py-1 font-mono-num font-bold text-[10px]"
              >
                OVER
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleDummyAggressive}
            className={`border border-[#111113] py-1 font-bold ${
              dummyAggressive ? 'bg-[#111113] text-white' : 'bg-white'
            }`}
          >
            ダミーAI: {dummyAggressive ? '反撃ON' : '待機'}
          </button>
          <button
            type="button"
            onClick={onTrainingResetDummy}
            className="border border-[#111113] bg-white py-1 font-bold flex items-center justify-center gap-1"
          >
            <RotateCcw size={12} />
            <span>ダミー位置リセット</span>
          </button>
        </div>
      )}

      {/* Round-end announcement */}
      {hud.phase === 'ROUND_END' && hud.roundWinnerText && (
        <div className="self-center my-auto ink-box px-8 py-4 text-center">
          <div className="text-xs font-mono-num font-bold text-[#52525B] mb-0.5">
            ROUND {hud.round} COMPLETE
          </div>
          <div
            className="font-display text-3xl sm:text-5xl tracking-tight"
            style={{ color: hud.roundWinnerColor ?? '#111113' }}
          >
            {hud.roundWinnerText}
          </div>
        </div>
      )}

      {/* Reconnecting banner */}
      {connectionStatus === 'RECONNECTING' && (
        <div className="self-center bg-[#111113] text-[#F5F4EE] px-4 py-2 text-xs font-bold">
          {connectionError ?? '再接続中...'}
        </div>
      )}

      {/* Bottom local fighter status strip */}
      <div className={`flex flex-col items-center gap-1.5 ${touchVisible ? 'mb-44 md:mb-1' : ''}`}>
        {loc && activeWeaponId === 'SUCTION' && (
          <div className="ink-box-sm px-2.5 py-1 flex items-center gap-2 sm:gap-3 text-[10px] font-mono-num font-bold bg-[#F5F4EE]">
            <span
              className={`px-1.5 py-0.5 border border-[#111113] leading-none ${
                loc.suctionOn
                  ? hud.colorLevel >= 25
                    ? 'bg-[#06B6D4] text-white'
                    : 'bg-[#111113] text-[#F5F4EE]'
                  : 'bg-white text-[#52525B]'
              }`}
            >
              SUCTION {loc.suctionOn ? 'ON' : 'OFF'}
            </span>
            <span className="px-1.5 py-0.5 border border-[#111113] bg-white text-[#111113] leading-none">
              {loc.suctionMode}
            </span>
            {loc.suctionCd > 0.01 ? (
              <span className="text-[#D92638]">再吸着 {loc.suctionCd.toFixed(1)}s</span>
            ) : (
              <span className="flex items-center gap-1 text-[#111113]">
                <span>重力</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  style={{
                    transform: `rotate(${(Math.atan2(loc.suctionGravY, loc.suctionGravX) * 180) / Math.PI - 90}deg)`,
                  }}
                >
                  <line x1="8" y1="2" x2="8" y2="12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  <polyline points="4,9 8,13 12,9" stroke={hud.colorLevel >= 25 && loc.suctionActive ? '#06B6D4' : 'currentColor'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
            <span className="hidden sm:inline text-[#52525B] border-l border-[#111113]/20 pl-2">
              {hud.colorLevel >= 100
                ? '100% 相手/武器'
                : hud.colorLevel >= 75
                  ? '75% 動く足場'
                  : hud.colorLevel >= 50
                    ? '50% 吸着力・速度+'
                    : hud.colorLevel >= 25
                      ? '25% 水色効果'
                      : '0% 静的地形'}
            </span>
          </div>
        )}
        {loc && (loc.remoteInverted || loc.remoteJumpInverted) && (
          <div className="ink-box-sm px-2.5 py-1 bg-[#DC2626] text-white text-[11px] font-bold tracking-wide">
            操作反転中
            {loc.remoteInverted ? ' (左右逆)' : ''}
            {loc.remoteJumpInverted ? ' (跳躍逆)' : ''}
          </div>
        )}
        {loc && (loc.frozen || loc.glued || loc.gravActive || loc.rubberOn || loc.wheelOn || loc.statueActive || loc.propellerActive || loc.puppetActive || activeWeaponId === 'WEIGHT' || activeWeaponId === 'BONELESS' || activeWeaponId === 'PAINT' || activeWeaponId === 'ERASER' || activeWeaponId === 'ICE') && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono-num font-bold">
            {loc.frozen && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#0EA5E9] text-white leading-none">
                時間停止
              </span>
            )}
            {loc.glued && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F59E0B] text-[#111113] leading-none">
                接着
              </span>
            )}
            {loc.gravActive && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#7C3AED] text-white leading-none">
                重力変更中
              </span>
            )}
            {activeWeaponId === 'WEIGHT' && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F5F4EE] text-[#111113] leading-none">
                WEIGHT {loc.weightMode} ({loc.massScale.toFixed(1)}x)
              </span>
            )}
            {activeWeaponId === 'BONELESS' && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F5F4EE] text-[#111113] leading-none">
                BONELESS {loc.bonelessMode}
              </span>
            )}
            {activeWeaponId === 'PAINT' && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F5F4EE] text-[#111113] leading-none">
                INK: {loc.paintInk}
              </span>
            )}
            {activeWeaponId === 'ERASER' && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F5F4EE] text-[#111113] leading-none">
                {loc.hasErasedPlat ? '消去保持中 (Qで復元)' : '地形消去待機'}
              </span>
            )}
            {activeWeaponId === 'ICE' && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#F5F4EE] text-[#111113] leading-none">
                ICE {loc.iceSlideMode ? '滑走ON' : '通常'}
              </span>
            )}
            {loc.rubberOn && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#EC4899] text-white leading-none">
                反発ON
              </span>
            )}
            {loc.wheelOn && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#10B981] text-white leading-none">
                車輪ON
              </span>
            )}
            {loc.statueActive && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#52525B] text-white leading-none">
                石像化
              </span>
            )}
            {loc.propellerActive && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#14B8A6] text-white leading-none">
                飛行ON
              </span>
            )}
            {loc.puppetActive && (
              <span className="ink-box-sm px-1.5 py-0.5 bg-[#A855F7] text-white leading-none">
                操り中
              </span>
            )}
          </div>
        )}
        {loc && (
          <div className={`ink-box-sm flex items-center max-w-full ${touchVisible ? 'px-2.5 py-1.5 gap-2.5 sm:gap-3' : 'px-3 py-2 gap-3 sm:gap-4'}`}>
            {/* Weapon slot + ability cooldown */}
            <div className="relative w-11 h-11 border-2 border-[#111113] bg-white flex items-center justify-center shrink-0">
              <WeaponIcon weaponId={activeWeaponId} size={32} colored={hud.colorLevel >= 25} />
              {loc.abilityCd > 0 && (
                <div className="absolute inset-0 bg-[#111113]/72 text-[#F5F4EE] flex items-center justify-center font-mono-num font-bold text-xs">
                  {loc.abilityCd.toFixed(1)}
                </div>
              )}
              <span className="absolute -top-2 -left-1.5 bg-[#111113] text-[#F5F4EE] px-1 text-[9px] font-mono-num font-bold">
                Q
              </span>
            </div>

            {/* HP & Impact */}
            <div className="w-36 sm:w-48">
              <div className="flex items-baseline justify-between text-[11px] font-bold mb-0.5">
                <span className="truncate">{loc.name}</span>
                <span className="font-mono-num">
                  HP {loc.hp}/{loc.maxHp}
                </span>
              </div>
              <div className="h-3 bg-white border border-[#111113]">
                <div
                  className="h-full"
                  style={{
                    width: `${(loc.hp / loc.maxHp) * 100}%`,
                    backgroundColor: loc.hp <= 30 ? '#D92638' : accent,
                  }}
                />
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono-num font-bold text-[#52525B]">
                <span>{weaponDef.name}{activeWeaponId === 'MAGNET' ? ` (${loc.magnetMode === 'ATTRACT' ? '吸' : '反'})` : activeWeaponId === 'STONE' ? (loc.stoneHeavy ? ' (重)' : '') : activeWeaponId === 'SUCTION' ? ` (${loc.suctionMode === 'PRECISE' ? '精密' : '平均'})` : activeWeaponId === 'WEIGHT' ? ` (${loc.weightMode})` : activeWeaponId === 'BONELESS' ? ` (${loc.bonelessMode})` : activeWeaponId === 'PAINT' ? ` (${loc.paintInk})` : activeWeaponId === 'ICE' && loc.iceSlideMode ? ' (滑)' : ''}</span>
                <span className={loc.impact >= 120 ? 'text-[#D92638]' : ''}>
                  衝撃 {loc.impact}%
                </span>
              </div>
            </div>

            {/* Polarity slot (E) */}
            <div
              className={`relative w-14 h-11 border-2 border-[#111113] flex flex-col items-center justify-center shrink-0 font-mono-num font-bold text-[10px] ${
                loc.polarity === 'BLACK' ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
              }`}
            >
              <span>{loc.polarity}</span>
              <span className="text-[9px] opacity-80">
                {loc.polarity === 'BLACK' ? '重/耐' : '軽/2段跳'}
              </span>
              {loc.polarity === 'WHITE' && (loc.airJumpsLeft ?? 0) > 0 && (
                <span
                  aria-label="空中ジャンプ可能"
                  className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[#111113]"
                />
              )}
              {loc.polarityCd > 0 && (
                <div className="absolute inset-0 bg-[#111113]/75 text-[#F5F4EE] flex items-center justify-center text-xs">
                  {loc.polarityCd.toFixed(1)}
                </div>
              )}
              <span className="absolute -top-2 -right-1.5 bg-[#F5F4EE] text-[#111113] border border-[#111113] px-1 text-[9px]">
                E
              </span>
            </div>

            {!touchVisible && (
              <div className="hidden md:flex flex-col text-[10px] font-mono-num text-[#52525B] leading-snug pl-2 border-l border-[#111113]/20">
                <span>AD 移動 · SPACE 跳躍</span>
                <span>左 攻撃/武器 · 右 つかみ/投げ · F 拾う</span>
                <span>{activeWeaponId === 'SUCTION' ? 'Q 吸着ON/OFF · R 精密/平均 · E 反転 · SHIFT 脱力' : ['WEIGHT', 'BONELESS', 'PAINT', 'ICE', 'GRAVITY'].includes(activeWeaponId) ? 'Q 能力 · R モード切替 · E 反転 · SHIFT 脱力' : 'Q 能力 · E 反転 · SHIFT 脱力'}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pause Modal */}
      {hud.isPaused && (
        <div className="pointer-events-auto absolute inset-0 bg-[#111113]/55 flex items-center justify-center p-4">
          <div className="ink-box p-6 w-full max-w-xs flex flex-col gap-3 text-center">
            <h3 className="font-display text-2xl">{hud.isOnline ? 'MENU' : 'PAUSED'}</h3>
            {hud.isOnline && (
              <p className="text-xs text-[#52525B]">オンライン対戦は進行したままです。</p>
            )}
            <button
              type="button"
              onClick={onTogglePause}
              className="ink-btn bg-[#111113] text-[#F5F4EE] h-11 font-bold text-sm flex items-center justify-center gap-2"
            >
              <Play size={16} />
              <span>ゲームに戻る</span>
            </button>
            {(!hud.isOnline || isHost) && (
              <button
                type="button"
                onClick={onReturnLobby}
                className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 font-bold text-sm"
              >
                ロビーへ戻る
              </button>
            )}
            <button
              type="button"
              onClick={onLeaveTitle}
              className="ink-btn bg-white text-[#B91C1C] h-11 font-bold text-sm"
            >
              タイトルへ戻る
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
