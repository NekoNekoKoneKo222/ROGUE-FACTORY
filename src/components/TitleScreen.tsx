import { Volume2, VolumeX } from 'lucide-react';

interface TitleScreenProps {
  playerName: string;
  onChangeName: (name: string) => void;
  muted: boolean;
  onToggleMute: () => void;
  onNavigate: (screen: 'PLAY' | 'WEAPONS' | 'MASTERY' | 'SETTINGS' | 'HOW_TO_PLAY') => void;
}

export function TitleScreen({
  playerName,
  onChangeName,
  muted,
  onToggleMute,
  onNavigate,
}: TitleScreenProps) {
  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-5 sm:p-10">
      {/* Top quiet utility bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-2 text-xs font-mono-num text-[#111113] bg-[#F5F4EE]/90 border-2 border-[#111113] px-3 py-1.5">
          <span>v1.0</span>
          <span aria-hidden="true">·</span>
          <span>COLOR AWAKENING</span>
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートする'}
          className="pointer-events-auto ink-btn bg-[#F5F4EE] text-[#111113] w-11 h-11 flex items-center justify-center"
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      </div>

      {/* Main left poster lockup & menu */}
      <div className="my-auto max-w-md w-full pointer-events-auto">
        <div className="mb-7">
          <h1 className="font-display text-5xl sm:text-7xl leading-[0.9] tracking-tight text-[#111113] drop-shadow-[4px_4px_0_#F5F4EE]">
            MONO
            <br />
            CHAOS
          </h1>
          <p className="mt-3 text-sm sm:text-base font-bold text-[#111113] bg-[#F5F4EE]/90 inline-block px-2.5 py-1 border border-[#111113]">
            白黒の静寂から、色彩の大乱闘へ。
          </p>
        </div>

        {/* Player name */}
        <div className="mb-4 max-w-xs">
          <label htmlFor="player-name-input" className="block text-xs font-bold text-[#111113] mb-1">
            プレイヤー名
          </label>
          <input
            id="player-name-input"
            type="text"
            maxLength={14}
            value={playerName}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="PLAYER"
            className="w-full h-11 px-3 bg-[#F5F4EE] border-2 border-[#111113] text-sm font-bold text-[#111113] focus:outline-none focus:bg-white"
          />
        </div>

        {/* Primary menu buttons */}
        <nav className="flex flex-col gap-2.5 max-w-xs" aria-label="メインメニュー">
          <button
            type="button"
            onClick={() => onNavigate('PLAY')}
            className="ink-btn bg-[#111113] text-[#F5F4EE] h-13 px-5 text-left flex items-center justify-between font-display text-xl tracking-wide whitespace-nowrap"
          >
            <span>PLAY</span>
            <span className="text-xs font-sans font-bold opacity-80">対戦する</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('WEAPONS')}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 px-5 text-left flex items-center justify-between font-display text-base tracking-wide whitespace-nowrap"
          >
            <span>WEAPONS</span>
            <span className="text-xs font-sans font-bold text-[#52525B]">武器図鑑 (20)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('MASTERY')}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 px-5 text-left flex items-center justify-between font-display text-base tracking-wide whitespace-nowrap"
          >
            <span>MASTERY</span>
            <span className="text-xs font-sans font-bold text-[#52525B]">熟練度・スキン</span>
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('HOW_TO_PLAY')}
              className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 px-3 font-display text-xs sm:text-sm tracking-wide whitespace-nowrap"
            >
              HOW TO PLAY
            </button>
            <button
              type="button"
              onClick={() => onNavigate('SETTINGS')}
              className="ink-btn bg-[#F5F4EE] text-[#111113] h-11 px-3 font-display text-xs sm:text-sm tracking-wide whitespace-nowrap"
            >
              SETTINGS
            </button>
          </div>
        </nav>
      </div>

      {/* Quiet bottom footer */}
      <div className="flex items-center gap-3 text-xs font-bold text-[#111113]/80">
        <span>2–8 Players</span>
        <span aria-hidden="true">·</span>
        <span>20 Weapons</span>
        <span aria-hidden="true">·</span>
        <span>6 Maps</span>
        <span aria-hidden="true">·</span>
        <span>PC / iPad / Mobile</span>
      </div>
    </div>
  );
}
