import { ArrowLeft } from 'lucide-react';
import type { QualityLevel, TouchControlMode } from '../shared/types.ts';
import { QUALITY_PRESETS } from '../game/storage.ts';
import type { UserSettings } from '../game/storage.ts';

interface SettingsScreenProps {
  settings: UserSettings;
  onChange: (next: UserSettings) => void;
  onBack: () => void;
}

const QUALITIES: QualityLevel[] = ['ULTRA_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA'];
const TOUCH_MODES: Array<{ id: TouchControlMode; label: string }> = [
  { id: 'AUTO', label: '自動判定' },
  { id: 'ON', label: '常に表示' },
  { id: 'OFF', label: '非表示' },
];

export function SettingsScreen({ settings, onChange, onBack }: SettingsScreenProps) {
  return (
    <div className="absolute inset-0 bg-[#F5F4EE]/95 flex flex-col p-4 sm:p-8 overflow-hidden">
      <div className="max-w-3xl w-full mx-auto flex flex-col h-full">
        <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-[#111113]">
          <button
            type="button"
            onClick={onBack}
            className="ink-btn bg-[#F5F4EE] text-[#111113] h-10 px-4 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
          >
            <ArrowLeft size={16} />
            <span>戻る</span>
          </button>
          <h2 className="font-display text-2xl sm:text-3xl">SETTINGS</h2>
          <div className="w-20" />
        </div>

        <div className="ink-scroll flex-1 py-6 space-y-5">
          {/* Quality */}
          <section className="ink-box p-5">
            <h3 className="font-display text-base mb-1">GRAPHICS QUALITY</h3>
            <p className="text-xs text-[#52525B] mb-3">
              インク量・残存時間・解像度のみ調整します。物理演算や勝敗判定はすべての画質で同一です。
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {QUALITIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onChange({ ...settings, quality: q })}
                  className={`border-2 border-[#111113] py-2.5 px-2 font-display text-[11px] whitespace-nowrap ${
                    settings.quality === q ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                  }`}
                >
                  {QUALITY_PRESETS[q].label}
                </button>
              ))}
            </div>
          </section>

          {/* Audio */}
          <section className="ink-box p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base">AUDIO</h3>
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.muted}
                  onChange={(e) => onChange({ ...settings, muted: e.target.checked })}
                  className="w-4 h-4 accent-[#111113]"
                />
                <span>ミュート</span>
              </label>
            </div>
            <label className="block text-xs font-bold">
              <div className="flex justify-between mb-1">
                <span>BGM 音量（色彩率連動）</span>
                <span className="font-mono-num">{Math.round(settings.bgmVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.bgmVolume * 100)}
                onChange={(e) => onChange({ ...settings, bgmVolume: Number(e.target.value) / 100 })}
                className="w-full accent-[#111113]"
              />
            </label>
            <label className="block text-xs font-bold">
              <div className="flex justify-between mb-1">
                <span>効果音 (SFX) 音量</span>
                <span className="font-mono-num">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.sfxVolume * 100)}
                onChange={(e) => onChange({ ...settings, sfxVolume: Number(e.target.value) / 100 })}
                className="w-full accent-[#111113]"
              />
            </label>
          </section>

          {/* Controls & Comfort */}
          <section className="ink-box p-5 space-y-4">
            <h3 className="font-display text-base">CONTROLS & DISPLAY</h3>
            <div>
              <div className="text-xs font-bold mb-2">タッチ操作パネル (iPad / スマホ)</div>
              <div className="grid grid-cols-3 gap-2">
                {TOUCH_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ ...settings, touchControls: m.id })}
                    className={`border-2 border-[#111113] py-2 text-xs font-bold ${
                      settings.touchControls === m.id ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-2 border-t border-[#111113]/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="text-xs font-bold">武器を自動で拾う（オート拾う）</div>
                <div className="text-[11px] text-[#52525B]">
                  素手のときに落ちている武器へ近づくと、ボタンを押さずに自動装備します（投げた直後は除外）。
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 shrink-0 w-36">
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, autoPickup: true })}
                  className={`border-2 border-[#111113] py-2 text-xs font-display ${
                    settings.autoPickup ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, autoPickup: false })}
                  className={`border-2 border-[#111113] py-2 text-xs font-display ${
                    !settings.autoPickup ? 'bg-[#111113] text-[#F5F4EE]' : 'bg-white text-[#111113]'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>
            <div className="flex flex-col gap-2 text-xs font-bold pt-2 border-t border-[#111113]/20">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.screenShake}
                  onChange={(e) => onChange({ ...settings, screenShake: e.target.checked })}
                  className="w-4 h-4 accent-[#111113]"
                />
                <span>ヒット時の画面シェイクを有効にする</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.reducedFlash}
                  onChange={(e) => onChange({ ...settings, reducedFlash: e.target.checked })}
                  className="w-4 h-4 accent-[#111113]"
                />
                <span>色彩覚醒時の拡散リング演出を控えめにする</span>
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
