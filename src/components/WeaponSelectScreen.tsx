import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Lock, Search, Star } from 'lucide-react';
import { WEAPON_CATEGORIES, WEAPON_LIST, WEAPONS_BY_ID } from '../shared/weapons.ts';
import type { RoomState, WeaponCategory, WeaponId } from '../shared/types.ts';
import {
  getMasteryEntry,
  getMasteryLevel,
  loadProfile,
  recordRecentWeapon,
  toggleFavoriteWeapon,
} from '../game/storage.ts';
import type { MasteryMap } from '../game/storage.ts';
import { WeaponIcon } from './WeaponIcon.tsx';
import { WeaponPreviewCanvas } from './WeaponPreviewCanvas.tsx';

interface WeaponSelectScreenProps {
  mode: 'BROWSE' | 'MATCH_PICK';
  selectedWeapon: WeaponId;
  mastery: MasteryMap;
  room?: RoomState | null;
  localPlayerId?: string | null;
  onSelect: (weaponId: WeaponId) => void;
  onConfirm?: () => void;
  onBack?: () => void;
}

const PREVIEW_LEVELS = [0, 25, 50, 75, 100] as const;

const CATEGORY_LABELS: Record<WeaponCategory, string> = {
  ALL: 'すべて',
  ATTACK: '攻撃',
  MOVEMENT: '移動',
  PHYSICS: '物理',
  RAGDOLL: '関節',
  TERRAIN: '地形',
  TRICK: '妨害',
  SPECIAL: '特殊',
};

export function WeaponSelectScreen({
  mode,
  selectedWeapon,
  mastery,
  room,
  localPlayerId,
  onSelect,
  onConfirm,
  onBack,
}: WeaponSelectScreenProps) {
  const [previewLevel, setPreviewLevel] = useState<number>(0);
  const [category, setCategory] = useState<WeaponCategory>('ALL');
  const [search, setSearch] = useState('');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [favorites, setFavorites] = useState<WeaponId[]>(() => loadProfile().favorites ?? []);
  const [recents, setRecents] = useState<WeaponId[]>(() => loadProfile().recentWeapons ?? []);

  const def = WEAPONS_BY_ID[selectedWeapon];
  const mEntry = getMasteryEntry(mastery, selectedWeapon);
  const mLv = getMasteryLevel(mEntry.xp);
  const me = room?.players.find((p) => p.id === localPlayerId);
  const locked = Boolean(mode === 'MATCH_PICK' && me?.weaponLocked);
  const remaining = room?.weaponSelectRemaining ?? 15;
  const isFav = favorites.includes(selectedWeapon);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WEAPON_LIST.filter((w) => {
      if (onlyFavs && !favorites.includes(w.id)) return false;
      if (category !== 'ALL' && (w.category ?? 'SPECIAL') !== category) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.jpName.toLowerCase().includes(q) ||
        w.basicDesc.toLowerCase().includes(q)
      );
    });
  }, [category, favorites, onlyFavs, search]);

  const handlePick = (id: WeaponId) => {
    onSelect(id);
    setRecents(recordRecentWeapon(id));
  };

  const handleToggleFav = (id: WeaponId) => {
    setFavorites(toggleFavoriteWeapon(id));
  };

  return (
    <div className="absolute inset-0 bg-[#F5F4EE]/95 flex flex-col p-3 sm:p-5 overflow-hidden">
      <div className="max-w-6xl w-full mx-auto flex flex-col h-full">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-2.5 border-b-2 border-[#111113]">
          {mode === 'BROWSE' && onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="ink-btn bg-[#F5F4EE] text-[#111113] h-9 px-3.5 flex items-center gap-2 text-sm font-bold whitespace-nowrap"
            >
              <ArrowLeft size={16} />
              <span>戻る</span>
            </button>
          ) : (
            <div className="text-xs font-bold text-[#52525B]">
              1種類のみ持ち込み · 途中変更不可
            </div>
          )}

          <h2 className="font-display text-lg sm:text-2xl tracking-tight">
            {mode === 'MATCH_PICK' ? 'SELECT YOUR WEAPON' : 'WEAPONS'}
          </h2>

          {mode === 'MATCH_PICK' ? (
            <div
              className={`px-3 py-1 border-2 border-[#111113] font-mono-num font-bold text-base ${
                remaining <= 5 ? 'bg-[#D93829] text-white' : 'bg-[#111113] text-[#F5F4EE]'
              }`}
            >
              {remaining}s
            </div>
          ) : (
            <div className="text-xs font-mono-num font-bold text-[#52525B]">全{WEAPON_LIST.length}種解放済</div>
          )}
        </div>

        {/* Category Tabs + Search + Favorites */}
        <div className="py-2 flex flex-wrap items-center gap-2 border-b border-[#111113]/20">
          <div className="flex flex-wrap gap-1 flex-1 min-w-[220px]">
            {WEAPON_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setOnlyFavs(false);
                }}
                className={`px-2 py-1 text-[10px] font-bold border border-[#111113] whitespace-nowrap ${
                  !onlyFavs && category === cat
                    ? 'bg-[#111113] text-[#F5F4EE]'
                    : 'bg-white text-[#111113] hover:bg-[#EAE8DF]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlyFavs((v) => !v)}
              className={`px-2 py-1 text-[10px] font-bold border border-[#111113] flex items-center gap-1 whitespace-nowrap ${
                onlyFavs ? 'bg-[#EAB308] text-[#111113]' : 'bg-white text-[#111113]'
              }`}
            >
              <Star size={11} />
              <span>お気に入り ({favorites.length})</span>
            </button>
          </div>

          <div className="relative w-44 sm:w-52">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#52525B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="武器を検索..."
              className="w-full h-8 pl-7 pr-2 text-xs border-2 border-[#111113] bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Recent weapons strip */}
        {recents.length > 0 && (
          <div className="py-1.5 flex items-center gap-1.5 overflow-x-auto text-[10px]">
            <span className="font-bold text-[#52525B] shrink-0">最近:</span>
            {recents.map((id) => {
              const rw = WEAPONS_BY_ID[id];
              if (!rw) return null;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={locked}
                  onClick={() => handlePick(id)}
                  className={`px-2 py-0.5 border border-[#111113] shrink-0 font-bold ${
                    id === selectedWeapon ? 'bg-[#111113] text-white' : 'bg-white hover:bg-[#EAE8DF]'
                  }`}
                >
                  {rw.jpName}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 py-3 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Weapon grid */}
          <div className="lg:col-span-7 ink-scroll pr-1">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-[#52525B]">
                該当する武器がありません
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {filtered.map((w) => {
                  const isSel = w.id === selectedWeapon;
                  const entry = getMasteryEntry(mastery, w.id);
                  const lv = getMasteryLevel(entry.xp);
                  const fav = favorites.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={locked}
                      onClick={() => handlePick(w.id)}
                      className={`relative border-2 border-[#111113] p-2 text-left flex flex-col items-center gap-1 transition-colors ${
                        isSel
                          ? 'bg-[#111113] text-[#F5F4EE] shadow-[3px_3px_0_rgba(17,17,19,0.25)]'
                          : 'bg-white text-[#111113] hover:bg-[#EAE8DF]'
                      }`}
                    >
                      <div className="w-full flex justify-between items-center text-[10px] font-mono-num opacity-80">
                        <span>Lv.{lv}</span>
                        <span className="flex items-center gap-1">
                          {fav && <Star size={10} fill="currentColor" className="text-[#EAB308]" />}
                          {(w.cooldownMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <WeaponIcon
                        weaponId={w.id}
                        size={34}
                        colored={(previewLevel >= 25 || isSel) && w.id !== 'EMPTY_HAND'}
                        skin={isSel && w.id === 'EMPTY_HAND' ? 'INVERTED' : isSel ? 'DEFAULT' : entry.skin}
                      />
                      <div className="w-full text-center">
                        <div className="font-display text-[10px] leading-tight truncate">{w.name}</div>
                        <div className="text-[10px] opacity-80 truncate">{w.jpName}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail + preview panel */}
          <aside className="lg:col-span-5 ink-box p-4 flex flex-col justify-between gap-3 ink-scroll">
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-xl sm:text-2xl leading-none">{def.name}</h3>
                    <button
                      type="button"
                      onClick={() => handleToggleFav(def.id)}
                      title="お気に入り切替"
                      className={`p-1 border border-[#111113] ${isFav ? 'bg-[#EAB308]' : 'bg-white'}`}
                    >
                      <Star size={14} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="text-xs font-bold text-[#52525B] mt-1">
                    {def.jpName} · Lv.{mLv} · CD {(def.cooldownMs / 1000).toFixed(2)}s · 重量 {Math.round(def.weight * 100)}
                  </p>
                </div>
                <WeaponIcon weaponId={def.id} size={44} colored={previewLevel >= 25 || true} skin={mEntry.skin} />
              </div>

              {/* Animated preview with 0/25/50/75/100% switcher */}
              <div className="mb-3">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-bold text-[#52525B]">色彩プレビュー</span>
                  <div className="flex gap-1">
                    {PREVIEW_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setPreviewLevel(lvl)}
                        className={`px-1.5 py-0.5 text-[10px] font-mono-num font-bold border border-[#111113] ${
                          previewLevel === lvl ? 'text-white' : 'bg-white text-[#111113]'
                        }`}
                        style={
                          previewLevel === lvl
                            ? { backgroundColor: lvl >= 25 ? def.color : '#111113' }
                            : undefined
                        }
                      >
                        {lvl}%
                      </button>
                    ))}
                  </div>
                </div>
                <WeaponPreviewCanvas
                  weaponId={def.id}
                  awakened={previewLevel >= 100}
                  colorLevel={previewLevel}
                  skin={mEntry.skin}
                />
              </div>

              {/* 4 Stat bars */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mb-3 text-xs">
                <StatRow label="攻撃力" value={def.stats.attack} color={previewLevel >= 25 ? def.color : '#111113'} />
                <StatRow label="機動力" value={def.stats.mobility} color={previewLevel >= 25 ? def.color : '#111113'} />
                <StatRow label="妨害力" value={def.stats.disruption} color={previewLevel >= 25 ? def.color : '#111113'} />
                <StatRow label="安定性" value={def.stats.stability} color={previewLevel >= 25 ? def.color : '#111113'} />
              </div>

              {/* Abilities */}
              <div className="space-y-2 text-xs leading-relaxed border-t border-[#111113]/20 pt-2.5">
                <div>
                  <span className="font-bold text-[#111113]">基本能力（Q）: </span>
                  <span className="text-[#27272A]">{def.basicDesc}</span>
                </div>
                <div>
                  <span className="font-bold" style={{ color: def.color }}>
                    色彩覚醒（25/50/75/100%）:{' '}
                  </span>
                  <span className="text-[#27272A]">{def.awakenedDesc}</span>
                </div>
                <div>
                  <span className="font-bold text-[#52525B]">弱点: </span>
                  <span className="text-[#52525B]">{def.weakness}</span>
                </div>
              </div>
            </div>

            {mode === 'MATCH_PICK' ? (
              <div className="pt-2">
                {room && room.isOnline && (
                  <div className="mb-1.5 text-[11px] font-mono-num text-[#52525B]">
                    確定済: {room.players.filter((p) => !p.isCpu && !p.isSpectator && p.weaponLocked).length} /{' '}
                    {room.players.filter((p) => !p.isCpu && !p.isSpectator).length}
                  </div>
                )}
                <button
                  type="button"
                  disabled={locked}
                  onClick={onConfirm}
                  className="ink-btn w-full h-11 bg-[#111113] text-[#F5F4EE] font-display text-base flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {locked ? (
                    <>
                      <Lock size={16} />
                      <span>確定済み — 他プレイヤー待機中</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>この武器で出撃する</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onBack}
                className="ink-btn w-full h-10 bg-[#111113] text-[#F5F4EE] font-bold text-sm"
              >
                この武器で戻る
              </button>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function StatRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between font-bold mb-0.5">
        <span>{label}</span>
        <span className="font-mono-num">{value}/5</span>
      </div>
      <div className="grid grid-cols-5 gap-1 h-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className="border border-[#111113]"
            style={{ backgroundColor: i <= value ? color : '#FFFFFF' }}
          />
        ))}
      </div>
    </div>
  );
}
