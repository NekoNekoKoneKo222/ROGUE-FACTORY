import { WEAPON_DEFS } from './constants';
import { WeaponId } from './types';

function pairKey(a: WeaponId, b: WeaponId): string {
  return [a, b].sort().join('+');
}

const FUSION_TABLE: Record<string, WeaponId> = {
  [pairKey('TXT', 'ZIP')]: 'EXPLOSIVE_TEXT',
  [pairKey('PNG', 'GIF')]: 'ORBIT_SHIELD',
  [pairKey('MP3', 'EXE')]: 'HOMING_SONIC',
  [pairKey('TXT', 'GIF')]: 'DATA_SHURIKEN',
  [pairKey('ZIP', 'MP3')]: 'SHOCK_HAMMER',
  [pairKey('PNG', 'MP3')]: 'FIREWALL_BOOMERANG',
  [pairKey('ZIP', 'EXE')]: 'VIRUS_ZIP',
  [pairKey('TXT', 'EXE')]: 'OVERCLOCK_BLADE',
  [pairKey('TXT', 'MP3')]: 'HOMING_SONIC',
  [pairKey('TXT', 'PNG')]: 'ORBIT_SHIELD',
  [pairKey('ZIP', 'PNG')]: 'SHOCK_HAMMER',
  [pairKey('ZIP', 'GIF')]: 'EXPLOSIVE_TEXT',
  [pairKey('PNG', 'EXE')]: 'ORBIT_SHIELD',
  [pairKey('MP3', 'GIF')]: 'FIREWALL_BOOMERANG',
  [pairKey('EXE', 'GIF')]: 'DATA_SHURIKEN',
};

export function resolveFusion(a: WeaponId, b: WeaponId): WeaponId | null {
  if (a === b) return null;
  return FUSION_TABLE[pairKey(a, b)] ?? null;
}

export function getFusionLabel(a: WeaponId, b: WeaponId): string | null {
  const result = resolveFusion(a, b);
  if (!result) return null;
  return `${WEAPON_DEFS[result].name} (${WEAPON_DEFS[result].ext})`;
}
