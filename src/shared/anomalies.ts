import type { AnomalyId } from './types.ts';

export interface AnomalyDef {
  id: AnomalyId;
  name: string;
  jpName: string;
  desc: string;
}

export const ANOMALY_LIST: AnomalyDef[] = [
  { id: 'NO_GRAVITY', name: 'NO GRAVITY', jpName: '無重力', desc: '重力がほぼ消滅し、全員が宇宙遊泳しながら戦う。' },
  { id: 'HEAVY_HEAD', name: 'HEAVY HEAD', jpName: 'ヘビーヘッド', desc: '全員の頭が超重量化。ふらつく頭突きが強烈になる。' },
  { id: 'LONG_ARM', name: 'LONG ARM', jpName: 'ロングアーム', desc: '両腕が長く伸び、予想外のリーチでパンチやつかみが発生。' },
  { id: 'ICE_WORLD', name: 'ICE WORLD', jpName: 'アイスワールド', desc: 'すべての足場が氷のように滑りやすくなる。' },
  { id: 'SUPER_BOUNCE', name: 'SUPER BOUNCE', jpName: 'スーパーバウンス', desc: '地形と壁の反発力が大幅上昇。ぶつかると大跳躍。' },
  { id: 'ONE_LEG', name: 'ONE LEG', jpName: '片足バトル', desc: '右足が脱力状態になり、全員ケンケンしながら戦う。' },
  { id: 'MAGNET', name: 'MAGNET', jpName: 'マグネット', desc: '選手同士が常にお互いへ引き寄せられる。' },
  { id: 'GIANT', name: 'GIANT', jpName: 'ジャイアント', desc: '全員が巨大化し、足場が狭くぶつかり合いが豪快に。' },
  { id: 'REVERSE', name: 'REVERSE', jpName: '重力反転', desc: '重力が上下反転。天井足場の上で逆さまに戦う。' },
  { id: 'NO_BONES', name: 'NO BONES', jpName: 'ふにゃふにゃ', desc: '姿勢制御が大きく弱まり、全員がぐにゃぐにゃになる。' },
];

export const ANOMALIES_BY_ID: Record<AnomalyId, AnomalyDef> = Object.fromEntries(
  ANOMALY_LIST.map((a) => [a.id, a]),
) as Record<AnomalyId, AnomalyDef>;

export const ALL_ANOMALY_IDS: AnomalyId[] = ANOMALY_LIST.map((a) => a.id);

const INCOMPATIBLE_PAIRS: Array<[AnomalyId, AnomalyId]> = [
  ['NO_GRAVITY', 'REVERSE'],
  ['GIANT', 'NO_BONES'],
  ['HEAVY_HEAD', 'NO_BONES'],
  ['GIANT', 'HEAVY_HEAD'],
  ['ONE_LEG', 'NO_BONES'],
  ['ONE_LEG', 'REVERSE'],
];

export function isValidAnomalyId(v: unknown): v is AnomalyId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ANOMALIES_BY_ID, v);
}

export function areAnomaliesCompatible(a: AnomalyId, b: AnomalyId): boolean {
  if (a === b) return false;
  for (const [x, y] of INCOMPATIBLE_PAIRS) {
    if ((a === x && b === y) || (a === y && b === x)) return false;
  }
  return true;
}

export function drawRoundAnomalies(pool: AnomalyId[], count = 1): AnomalyId[] {
  const valid = pool.filter(isValidAnomalyId);
  if (valid.length === 0 || count <= 0) return [];
  const shuffled = [...valid].sort(() => Math.random() - 0.5);
  const picked: AnomalyId[] = [];
  const maxCount = Math.min(count, 2);
  for (const candidate of shuffled) {
    if (picked.every((p) => areAnomaliesCompatible(p, candidate))) {
      picked.push(candidate);
      if (picked.length >= maxCount) break;
    }
  }
  return picked;
}
