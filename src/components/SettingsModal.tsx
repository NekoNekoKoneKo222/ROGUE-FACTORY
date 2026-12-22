import React from 'react';
import { GraphicsQuality, WallpaperTheme } from '../shared/types';
import { X } from 'lucide-react';

interface SettingsModalProps {
  volume: number;
  muted: boolean;
  quality: GraphicsQuality;
  theme: WallpaperTheme;
  onVolumeChange: (v: number) => void;
  onMutedChange: (m: boolean) => void;
  onQualityChange: (q: GraphicsQuality) => void;
  onThemeChange: (t: WallpaperTheme) => void;
  onClose: () => void;
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  LOW: '軽量',
  MEDIUM: '標準',
  HIGH: '高品質',
};

const THEME_LABELS: Record<WallpaperTheme, string> = {
  GRAPHITE: 'グラファイト',
  BLUEPRINT: 'ブループリント',
  SLATE: 'スレート',
};

export function SettingsModal({
  volume,
  muted,
  quality,
  theme,
  onVolumeChange,
  onMutedChange,
  onQualityChange,
  onThemeChange,
  onClose,
}: SettingsModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4">
      <div className="w-full max-w-md bg-[#0F172A] border border-slate-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950 border-b border-slate-800">
          <h2 className="text-sm font-semibold text-white">設定</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
            aria-label="設定を閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>マスター音量</span>
              <span className="font-mono tabular-nums">{muted ? '消音' : `${Math.round(volume * 100)}%`}</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="flex-1 accent-orange-500"
              />
              <button
                type="button"
                onClick={() => onMutedChange(!muted)}
                className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
              >
                {muted ? '解除' : '消音'}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-slate-300">描画品質</div>
            <div className="grid grid-cols-3 gap-2">
              {(['LOW', 'MEDIUM', 'HIGH'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onQualityChange(q)}
                  className={`py-2 text-xs rounded border cursor-pointer ${
                    quality === q
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {QUALITY_LABELS[q]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs text-slate-300">壁紙テーマ</div>
            <div className="grid grid-cols-3 gap-2">
              {(['GRAPHITE', 'BLUEPRINT', 'SLATE'] as WallpaperTheme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onThemeChange(t)}
                  className={`py-2 text-xs rounded border cursor-pointer ${
                    theme === t
                      ? 'bg-orange-500 text-white border-orange-500'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {THEME_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
