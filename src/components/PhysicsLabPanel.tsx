import { useState } from 'react';
import { ChevronDown, ChevronUp, FlaskConical } from 'lucide-react';
import { WEAPON_LIST } from '../shared/weapons.ts';
import type { PhysicsLabSettings, WeaponId } from '../shared/types.ts';

interface PhysicsLabPanelProps {
  settings: PhysicsLabSettings;
  onChangeSettings: (partial: Partial<PhysicsLabSettings>) => void;
  onSetColor: (level: number, overcolor?: boolean) => void;
  onSwitchPlayerWeapon: (weaponId: WeaponId) => void;
  onSetCpuWeapon: (weaponId: WeaponId) => void;
  onAddCpu: () => void;
  onRemoveCpu: () => void;
  onTriggerRagdoll: () => void;
  onBreakTerrain: () => void;
  onSpawnProp: (kind: 'STONE' | 'SPRING' | 'HAMMER' | 'BALLOON' | 'BLACK_HOLE') => void;
  onResetStage: () => void;
}

export function PhysicsLabPanel({
  settings,
  onChangeSettings,
  onSetColor,
  onSwitchPlayerWeapon,
  onSetCpuWeapon,
  onAddCpu,
  onRemoveCpu,
  onTriggerRagdoll,
  onBreakTerrain,
  onSpawnProp,
  onResetStage,
}: PhysicsLabPanelProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="pointer-events-auto fixed right-2 top-16 z-30 w-56 sm:w-64">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full ink-btn bg-[#111113] text-[#F5F4EE] px-3 py-1.5 flex items-center justify-between text-xs font-bold"
      >
        <span className="flex items-center gap-1.5">
          <FlaskConical size={13} />
          <span>PHYSICS LAB</span>
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {open && (
        <div className="mt-1 ink-box bg-[#F5F4EE]/95 p-2.5 space-y-2 text-[10px] max-h-[70vh] overflow-y-auto">
          <div>
            <div className="font-bold mb-1">色彩覚醒</div>
            <div className="grid grid-cols-6 gap-1">
              {[0, 25, 50, 75, 100].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => onSetColor(lv, false)}
                  className="border border-[#111113] bg-white py-0.5 font-mono-num font-bold hover:bg-[#EAE8DF]"
                >
                  {lv}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSetColor(100, true)}
                className="border border-[#111113] bg-[#EC4899] text-white py-0.5 font-bold"
              >
                OV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onChangeSettings({ cooldownsDisabled: !settings.cooldownsDisabled })}
              className={`border border-[#111113] py-1 font-bold ${
                settings.cooldownsDisabled ? 'bg-[#16A34A] text-white' : 'bg-white'
              }`}
            >
              CD無効: {settings.cooldownsDisabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onChangeSettings({ slowMo: !settings.slowMo })}
              className={`border border-[#111113] py-1 font-bold ${
                settings.slowMo ? 'bg-[#CA8A04] text-white' : 'bg-white'
              }`}
            >
              スロー: {settings.slowMo ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onChangeSettings({ freezeCpu: !settings.freezeCpu })}
              className={`border border-[#111113] py-1 font-bold ${
                settings.freezeCpu ? 'bg-[#0EA5E9] text-white' : 'bg-white'
              }`}
            >
              CPU停止: {settings.freezeCpu ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onChangeSettings({ gravityOverride: !settings.gravityOverride })}
              className={`border border-[#111113] py-1 font-bold ${
                settings.gravityOverride ? 'bg-[#9333EA] text-white' : 'bg-white'
              }`}
            >
              重力変更: {settings.gravityOverride ? 'ON' : 'OFF'}
            </button>
          </div>

          {settings.gravityOverride && (
            <div>
              <div className="font-bold flex justify-between">
                <span>重力角度</span>
                <span className="font-mono-num">{Math.round((settings.gravityAngle * 180) / Math.PI)}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                value={Math.round((settings.gravityAngle * 180) / Math.PI)}
                onChange={(e) => onChangeSettings({ gravityAngle: (Number(e.target.value) * Math.PI) / 180 })}
                className="w-full"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block font-bold">
              自武器切替
              <select
                onChange={(e) => onSwitchPlayerWeapon(e.target.value as WeaponId)}
                className="mt-0.5 w-full border border-[#111113] bg-white p-1"
                defaultValue=""
              >
                <option value="" disabled>武器を選択...</option>
                {WEAPON_LIST.map((w) => (
                  <option key={w.id} value={w.id}>{w.jpName} ({w.name})</option>
                ))}
              </select>
            </label>
            <label className="block font-bold">
              CPU武器
              <select
                onChange={(e) => onSetCpuWeapon(e.target.value as WeaponId)}
                className="mt-0.5 w-full border border-[#111113] bg-white p-1"
                defaultValue=""
              >
                <option value="" disabled>CPU武器を選択...</option>
                {WEAPON_LIST.map((w) => (
                  <option key={w.id} value={w.id}>{w.jpName}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button type="button" onClick={onAddCpu} className="border border-[#111113] bg-white py-1 font-bold hover:bg-[#EAE8DF]">CPU追加</button>
            <button type="button" onClick={onRemoveCpu} className="border border-[#111113] bg-white py-1 font-bold hover:bg-[#EAE8DF]">CPU削除</button>
            <button type="button" onClick={onTriggerRagdoll} className="border border-[#111113] bg-white py-1 font-bold hover:bg-[#EAE8DF]">吹き飛ばし</button>
            <button type="button" onClick={onBreakTerrain} className="border border-[#111113] bg-white py-1 font-bold hover:bg-[#EAE8DF]">地形破壊</button>
          </div>

          <div>
            <div className="font-bold mb-1">物理オブジェクト</div>
            <div className="grid grid-cols-3 gap-1">
              {(['STONE', 'SPRING', 'HAMMER', 'BALLOON', 'BLACK_HOLE'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onSpawnProp(k)}
                  className="border border-[#111113] bg-white py-0.5 font-bold hover:bg-[#EAE8DF]"
                >
                  {k === 'STONE' ? '石' : k === 'SPRING' ? 'バネ' : k === 'HAMMER' ? '槌' : k === 'BALLOON' ? '風船' : '黒穴'}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onResetStage}
            className="w-full border-2 border-[#111113] bg-[#D93829] text-white py-1 font-bold"
          >
            ステージリセット
          </button>
        </div>
      )}
    </div>
  );
}
