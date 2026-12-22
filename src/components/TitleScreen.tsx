import React from 'react';
import { PLAYER_COLORS, resolvePaletteVariant } from '../shared/constants';
import { MonitorPlay, Globe, Target, Settings } from 'lucide-react';

interface TitleScreenProps {
  playerName: string;
  playerColor: string;
  colorVariant: 1 | 2 | 3 | 4;
  onNameChange: (name: string) => void;
  onColorChange: (color: string) => void;
  onVariantChange: (v: 1 | 2 | 3 | 4) => void;
  onPlayLocal: () => void;
  onOpenOnline: () => void;
  onStartTraining: () => void;
  onOpenSettings: () => void;
}

export function TitleScreen({
  playerName,
  playerColor,
  colorVariant,
  onNameChange,
  onColorChange,
  onVariantChange,
  onPlayLocal,
  onOpenOnline,
  onStartTraining,
  onOpenSettings,
}: TitleScreenProps) {
  const preview = resolvePaletteVariant(playerColor, colorVariant);

  return (
    <div className="relative w-full h-full overflow-y-auto touch-scroll bg-[#111722] flex items-start lg:items-center justify-center">
      <img
        src="/src/assets/images/breakos_wallpaper_1797912103185.jpg"
        alt="BREAK OS デスクトップ背景"
        referrerPolicy="no-referrer"
        className="fixed inset-0 w-full h-full object-cover opacity-85 pointer-events-none"
      />
      <div className="fixed inset-0 bg-gradient-to-t from-[#0B111C]/90 via-[#0F172A]/45 to-[#0B111C]/70 pointer-events-none" />

      <div className="relative z-10 w-full max-w-4xl px-6 py-8 my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* 左: タイトルと開始ボタン */}
        <div className="lg:col-span-7 space-y-6">
          <div className="text-xs font-mono tracking-widest text-orange-400">
            BREAK OS · THE DESKTOP WAR (全18キャラ)
          </div>
          <h1
            className="text-5xl sm:text-6xl font-extrabold tracking-tight text-white leading-[1.02]"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            SYSTEM
            <br />
            BREAKER
          </h1>
          <p className="text-sm sm:text-base text-slate-300 max-w-md leading-relaxed">
            ウィンドウを掴んで投げ、蹴り、登り、キャラクター固有能力と拾ったファイル武器で戦う高速2D物理対戦。CPU戦から最大8人のオンライン対戦まで対応。
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={onPlayLocal}
              className="flex items-center gap-2 px-6 py-3 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MonitorPlay className="w-4 h-4" />
              プレイ
            </button>
            <button
              type="button"
              onClick={onOpenOnline}
              className="flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              オンライン対戦
            </button>
            <button
              type="button"
              onClick={onStartTraining}
              className="flex items-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 font-semibold text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Target className="w-4 h-4" />
              トレーニング
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-2 px-4 py-3 bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 font-medium text-sm rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              設定
            </button>
          </div>
        </div>

        {/* 右: キャラクター設定・2Pカラー切替・操作ガイド */}
        <div className="lg:col-span-5 bg-[#0F172A]/88 border border-slate-700/90 rounded-lg p-5 space-y-4 shadow-2xl">
          <div className="flex items-center gap-4">
            {/* リアルタイム棒人間プレビュー */}
            <div className="w-16 h-20 rounded-md bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 60 80" className="w-14 h-18" aria-label="キャラクターカラープレビュー">
                {/* 2P/3P/4P ハチマキ尾 */}
                {colorVariant >= 2 && (
                  <path
                    d="M20 18 L8 22"
                    stroke={preview.trimColor}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                )}
                {/* 胴体・手足 */}
                <line x1="30" y1="30" x2="30" y2="52" stroke={preview.color} strokeWidth="5" strokeLinecap="round" />
                <line x1="30" y1="36" x2="18" y2="48" stroke={preview.color} strokeWidth="4" strokeLinecap="round" />
                <line x1="30" y1="36" x2="44" y2="42" stroke={preview.color} strokeWidth="4" strokeLinecap="round" />
                <line x1="30" y1="52" x2="20" y2="70" stroke={preview.color} strokeWidth="4.5" strokeLinecap="round" />
                <line x1="30" y1="52" x2="40" y2="70" stroke={preview.color} strokeWidth="4.5" strokeLinecap="round" />
                {/* 2P/3P/4P たすき */}
                {colorVariant >= 2 && (
                  <line x1="25" y1="36" x2="35" y2="44" stroke={preview.trimColor} strokeWidth="2.5" strokeLinecap="round" />
                )}
                {/* 頭 */}
                <circle cx="30" cy="20" r="10" fill="#0F172A" stroke={preview.color} strokeWidth="3.5" />
                {colorVariant >= 2 && (
                  <line x1="21" y1="16" x2="39" y2="16" stroke={preview.trimColor} strokeWidth="3" />
                )}
                <circle cx="34" cy="19" r="2" fill="#F8FAFC" />
              </svg>
            </div>

            <div className="flex-1 space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                プレイヤー名
              </label>
              <input
                type="text"
                value={playerName}
                maxLength={16}
                onChange={(e) => onNameChange(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-orange-500"
                placeholder="プレイヤー"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">キャラクターカラー</span>
              <span className="font-mono text-slate-400">{colorVariant}Pカラー</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {PLAYER_COLORS.map((c) => {
                const isSelected = playerColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() => onColorChange(c.hex)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                      isSelected ? 'border-white scale-110' : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.alt[colorVariant - 1] }}
                    aria-label={`${c.name}を選択`}
                  />
                );
              })}
            </div>

            {/* 1P / 2P / 3P / 4P バリアント切替 */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {([1, 2, 3, 4] as const).map((v) => {
                const pal = resolvePaletteVariant(playerColor, v);
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onVariantChange(v)}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded text-[11px] font-mono border cursor-pointer transition-colors ${
                      colorVariant === v
                        ? 'bg-slate-800 border-white text-white font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border"
                      style={{ backgroundColor: pal.color, borderColor: pal.trimColor }}
                    />
                    {v}P
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-1.5 text-[11px] font-mono text-slate-300">
            <div className="flex justify-between"><span>移動・2段ジャンプ・降りる</span><span className="text-slate-400">A D · W/Space · S</span></div>
            <div className="flex justify-between"><span>通常攻撃 / 特殊 / チャージ</span><span className="text-slate-400">左 · R · Shift+左</span></div>
            <div className="flex justify-between"><span>窓掴み・投げる・蹴り・登る</span><span className="text-slate-400">E/右 · F · K · W</span></div>
            <div className="flex justify-between"><span>回避・武器切替・掴み・設定</span><span className="text-slate-400">Q · Tab · E · Esc</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
