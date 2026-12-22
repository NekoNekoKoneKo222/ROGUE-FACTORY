import { CharacterId } from '../types';
import { CharacterDefinition } from './CharacterDefinition';
import { BLACK_CHARACTER } from './definitions/black';
import { BLUE_CHARACTER } from './definitions/blue';
import { BROWN_CHARACTER } from './definitions/brown';
import { CYAN_CHARACTER } from './definitions/cyan';
import { GOLD_CHARACTER } from './definitions/gold';
import { GRAY_CHARACTER } from './definitions/gray';
import { GREEN_CHARACTER } from './definitions/green';
import { LIME_CHARACTER } from './definitions/lime';
import { MAGENTA_CHARACTER } from './definitions/magenta';
import { NAVY_CHARACTER } from './definitions/navy';
import { ORANGE_CHARACTER } from './definitions/orange';
import { PINK_CHARACTER } from './definitions/pink';
import { PURPLE_CHARACTER } from './definitions/purple';
import { RED_CHARACTER } from './definitions/red';
import { SILVER_CHARACTER } from './definitions/silver';
import { TEAL_CHARACTER } from './definitions/teal';
import { WHITE_CHARACTER } from './definitions/white';
import { YELLOW_CHARACTER } from './definitions/yellow';

export const CHARACTER_REGISTRY: Record<CharacterId, CharacterDefinition> = {
  BLACK: BLACK_CHARACTER,
  GREEN: GREEN_CHARACTER,
  RED: RED_CHARACTER,
  BLUE: BLUE_CHARACTER,
  YELLOW: YELLOW_CHARACTER,
  PURPLE: PURPLE_CHARACTER,
  ORANGE: ORANGE_CHARACTER,
  PINK: PINK_CHARACTER,
  GRAY: GRAY_CHARACTER,
  MAGENTA: MAGENTA_CHARACTER,
  NAVY: NAVY_CHARACTER,
  WHITE: WHITE_CHARACTER,
  LIME: LIME_CHARACTER,
  CYAN: CYAN_CHARACTER,
  BROWN: BROWN_CHARACTER,
  SILVER: SILVER_CHARACTER,
  TEAL: TEAL_CHARACTER,
  GOLD: GOLD_CHARACTER,
};

export const CHARACTER_LIST: CharacterDefinition[] = [
  BLACK_CHARACTER,
  GREEN_CHARACTER,
  RED_CHARACTER,
  BLUE_CHARACTER,
  YELLOW_CHARACTER,
  PURPLE_CHARACTER,
  ORANGE_CHARACTER,
  PINK_CHARACTER,
  GRAY_CHARACTER,
  MAGENTA_CHARACTER,
  NAVY_CHARACTER,
  WHITE_CHARACTER,
  LIME_CHARACTER,
  CYAN_CHARACTER,
  BROWN_CHARACTER,
  SILVER_CHARACTER,
  TEAL_CHARACTER,
  GOLD_CHARACTER,
];

export const DEFAULT_CHARACTER_ID: CharacterId = 'BLACK';

export function isValidCharacterId(raw: unknown): raw is CharacterId {
  return typeof raw === 'string' && raw in CHARACTER_REGISTRY;
}

export function getCharacterDef(id?: CharacterId | string | null): CharacterDefinition {
  if (id && isValidCharacterId(id)) {
    return CHARACTER_REGISTRY[id];
  }
  return CHARACTER_REGISTRY[DEFAULT_CHARACTER_ID];
}

export function resolveCharacterColors(
  characterId: CharacterId,
  variant: 1 | 2 | 3 | 4 = 1
): { color: string; trimColor: string; variant: 1 | 2 | 3 | 4 } {
  const def = getCharacterDef(characterId);
  const idx = Math.max(0, Math.min(3, variant - 1));
  return {
    color: def.altColors[idx],
    trimColor: def.trimColors[idx],
    variant,
  };
}

export function pickCpuCharacterId(index: number, excludeIds: CharacterId[] = []): CharacterId {
  const excluded = new Set(excludeIds);
  const candidates = CHARACTER_LIST.filter((c) => !excluded.has(c.id));
  const pool = candidates.length > 0 ? candidates : CHARACTER_LIST;
  return pool[index % pool.length].id;
}
