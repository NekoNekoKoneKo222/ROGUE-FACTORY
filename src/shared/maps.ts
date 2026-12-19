import type { MapId, PlatformKind } from './types.ts';

export interface PlatformBlueprint {
  id: string;
  kind: PlatformKind;
  x: number;
  y: number;
  w: number;
  h: number;
  angle?: number;
  hp?: number;
  conveyorSpeed?: number;
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  movePhase?: number;
  colorHex: string;
  crumblePriority?: number; // higher = crumbles earlier in OVERCOLOR
}

export interface MapThemeColors {
  skyTop: string;
  skyBottom: string;
  horizon: string;
  accent: string;
  platformMain: string;
  platformAlt: string;
}

export interface MapDef {
  id: MapId;
  name: string;
  jpName: string;
  tagline: string;
  baseWindX: number;
  spawns: Array<{ x: number; y: number }>;
  platforms: PlatformBlueprint[];
  colors: MapThemeColors;
}

export const MAP_LIST: MapDef[] = [
  {
    id: 'ROOFTOP',
    name: 'ROOFTOP',
    jpName: 'ビルの屋上',
    tagline: '両端が切れ落ちた定番ステージ。白通過ゲートと高台で駆け引き。',
    baseWindX: 0,
    spawns: [
      { x: 470, y: 510 },
      { x: 1130, y: 510 },
      { x: 640, y: 510 },
      { x: 960, y: 510 },
      { x: 800, y: 340 },
      { x: 560, y: 400 },
      { x: 1040, y: 400 },
      { x: 800, y: 510 },
    ],
    colors: {
      skyTop: '#2E5B9A',
      skyBottom: '#F2B880',
      horizon: '#C66B4F',
      accent: '#E07A5F',
      platformMain: '#4A5568',
      platformAlt: '#C96A4B',
    },
    platforms: [
      { id: 'r_left', kind: 'SOLID', x: 420, y: 650, w: 300, h: 64, colorHex: '#525E70', crumblePriority: 2 },
      { id: 'r_mid', kind: 'SOLID', x: 800, y: 650, w: 460, h: 64, colorHex: '#3E4858', crumblePriority: 0 },
      { id: 'r_right', kind: 'SOLID', x: 1180, y: 650, w: 300, h: 64, colorHex: '#525E70', crumblePriority: 2 },
      { id: 'r_ac_l', kind: 'SOLID', x: 520, y: 584, w: 96, h: 68, colorHex: '#9A6B52', crumblePriority: 3 },
      { id: 'r_ac_r', kind: 'SOLID', x: 1080, y: 584, w: 96, h: 68, colorHex: '#9A6B52', crumblePriority: 3 },
      { id: 'r_high', kind: 'SOLID', x: 800, y: 430, w: 280, h: 26, colorHex: '#C96A4B', crumblePriority: 1 },
      { id: 'r_wgate', kind: 'WHITE_PASS', x: 800, y: 530, w: 22, h: 170, colorHex: '#E09112', crumblePriority: 4 },
    ],
  },
  {
    id: 'FACTORY',
    name: 'FACTORY',
    jpName: '自動工場',
    tagline: 'ベルトコンベア・稼働リフト・中央プレス機が戦場をかき乱す。',
    baseWindX: 0,
    spawns: [
      { x: 430, y: 510 },
      { x: 1170, y: 510 },
      { x: 610, y: 510 },
      { x: 990, y: 510 },
      { x: 520, y: 360 },
      { x: 1080, y: 360 },
      { x: 740, y: 510 },
      { x: 860, y: 510 },
    ],
    colors: {
      skyTop: '#243B4A',
      skyBottom: '#6C848D',
      horizon: '#C87D28',
      accent: '#E09F1F',
      platformMain: '#47565C',
      platformAlt: '#D97724',
    },
    platforms: [
      { id: 'f_conv_l', kind: 'CONVEYOR', x: 440, y: 650, w: 340, h: 48, conveyorSpeed: 2.3, colorHex: '#D97724', crumblePriority: 2 },
      { id: 'f_mid', kind: 'SOLID', x: 800, y: 660, w: 360, h: 64, colorHex: '#3A474D', crumblePriority: 0 },
      { id: 'f_conv_r', kind: 'CONVEYOR', x: 1160, y: 650, w: 340, h: 48, conveyorSpeed: -2.3, colorHex: '#D97724', crumblePriority: 2 },
      { id: 'f_move_l', kind: 'MOVING', x: 460, y: 450, w: 190, h: 24, moveAxis: 'y', moveRange: 80, moveSpeed: 1.5, movePhase: 0, colorHex: '#2B7A78', crumblePriority: 3 },
      { id: 'f_move_r', kind: 'MOVING', x: 1140, y: 450, w: 190, h: 24, moveAxis: 'y', moveRange: 80, moveSpeed: 1.5, movePhase: Math.PI, colorHex: '#2B7A78', crumblePriority: 3 },
      { id: 'f_press', kind: 'CRUSHER', x: 800, y: 310, w: 170, h: 72, colorHex: '#E09F1F', crumblePriority: 0 },
      { id: 'f_top', kind: 'SOLID', x: 800, y: 240, w: 220, h: 28, colorHex: '#2C373C', crumblePriority: 0 },
    ],
  },
  {
    id: 'BALANCE',
    name: 'BALANCE',
    jpName: '巨大シーソー',
    tagline: '全員の体重と武器の重さで傾く巨大板。黒化やストーンが輝く。',
    baseWindX: 0,
    spawns: [
      { x: 520, y: 470 },
      { x: 1080, y: 470 },
      { x: 640, y: 470 },
      { x: 960, y: 470 },
      { x: 740, y: 470 },
      { x: 860, y: 470 },
      { x: 300, y: 410 },
      { x: 1300, y: 410 },
    ],
    colors: {
      skyTop: '#3C7A89',
      skyBottom: '#E9DFC3',
      horizon: '#8FB339',
      accent: '#C98A1A',
      platformMain: '#7F5539',
      platformAlt: '#6B8F3B',
    },
    platforms: [
      { id: 'b_seesaw', kind: 'SEESAW', x: 800, y: 590, w: 860, h: 36, colorHex: '#9C6644', crumblePriority: 0 },
      { id: 'b_pivot', kind: 'SOLID', x: 800, y: 690, w: 72, h: 120, colorHex: '#4E3829', crumblePriority: 0 },
      { id: 'b_ledge_l', kind: 'SOLID', x: 250, y: 500, w: 170, h: 28, colorHex: '#6B8F3B', crumblePriority: 2 },
      { id: 'b_ledge_r', kind: 'SOLID', x: 1350, y: 500, w: 170, h: 28, colorHex: '#6B8F3B', crumblePriority: 2 },
      { id: 'b_top', kind: 'SOLID', x: 800, y: 360, w: 200, h: 22, colorHex: '#C98A1A', crumblePriority: 1 },
    ],
  },
  {
    id: 'GLASS_WORLD',
    name: 'GLASS WORLD',
    jpName: 'グラスワールド',
    tagline: '強い衝撃で足場が粉砕。割れた断面から鮮烈な色が溢れ出す。',
    baseWindX: 0,
    spawns: [
      { x: 480, y: 310 },
      { x: 1120, y: 310 },
      { x: 800, y: 310 },
      { x: 640, y: 490 },
      { x: 960, y: 490 },
      { x: 420, y: 490 },
      { x: 1180, y: 490 },
      { x: 800, y: 490 },
    ],
    colors: {
      skyTop: '#1E3A5F',
      skyBottom: '#B8E0D2',
      horizon: '#7C5CFA',
      accent: '#E04F7B',
      platformMain: '#38BDF8',
      platformAlt: '#E879A0',
    },
    platforms: [
      { id: 'g_t1', kind: 'GLASS', x: 500, y: 390, w: 250, h: 24, hp: 30, colorHex: '#38A3D1', crumblePriority: 3 },
      { id: 'g_t2', kind: 'GLASS', x: 800, y: 390, w: 260, h: 24, hp: 30, colorHex: '#E05A86', crumblePriority: 3 },
      { id: 'g_t3', kind: 'GLASS', x: 1100, y: 390, w: 250, h: 24, hp: 30, colorHex: '#E8A838', crumblePriority: 3 },
      { id: 'g_m1', kind: 'GLASS', x: 400, y: 560, w: 230, h: 24, hp: 38, colorHex: '#2EB894', crumblePriority: 2 },
      { id: 'g_m2', kind: 'GLASS', x: 660, y: 560, w: 230, h: 24, hp: 38, colorHex: '#6F5CE6', crumblePriority: 2 },
      { id: 'g_m3', kind: 'GLASS', x: 940, y: 560, w: 230, h: 24, hp: 38, colorHex: '#E3643B', crumblePriority: 2 },
      { id: 'g_m4', kind: 'GLASS', x: 1200, y: 560, w: 230, h: 24, hp: 38, colorHex: '#38A3D1', crumblePriority: 2 },
      { id: 'g_b1', kind: 'SOLID', x: 540, y: 710, w: 180, h: 26, colorHex: '#2D4F6C', crumblePriority: 1 },
      { id: 'g_b2', kind: 'SOLID', x: 800, y: 720, w: 210, h: 28, colorHex: '#2D4F6C', crumblePriority: 0 },
      { id: 'g_b3', kind: 'SOLID', x: 1060, y: 710, w: 180, h: 26, colorHex: '#2D4F6C', crumblePriority: 1 },
    ],
  },
  {
    id: 'TRAIN',
    name: 'TRAIN',
    jpName: '疾走トレイン',
    tagline: '走行中の列車屋根。絶え間ない風圧と中央の狭い連結部に注意。',
    baseWindX: -0.00028,
    spawns: [
      { x: 430, y: 490 },
      { x: 1170, y: 490 },
      { x: 580, y: 490 },
      { x: 1020, y: 490 },
      { x: 690, y: 490 },
      { x: 910, y: 490 },
      { x: 350, y: 490 },
      { x: 1250, y: 490 },
    ],
    colors: {
      skyTop: '#264653',
      skyBottom: '#F4A261',
      horizon: '#E76F51',
      accent: '#C1292E',
      platformMain: '#B52B31',
      platformAlt: '#E9C46A',
    },
    platforms: [
      { id: 't_car1', kind: 'TRAIN_CAR', x: 500, y: 635, w: 490, h: 120, colorHex: '#B52B31', crumblePriority: 1 },
      { id: 't_car2', kind: 'TRAIN_CAR', x: 1100, y: 635, w: 490, h: 120, colorHex: '#B52B31', crumblePriority: 0 },
      { id: 't_link', kind: 'MOVING', x: 800, y: 605, w: 78, h: 18, moveAxis: 'y', moveRange: 10, moveSpeed: 4.5, movePhase: 0, colorHex: '#52525B', crumblePriority: 3 },
      { id: 't_vent1', kind: 'SOLID', x: 450, y: 558, w: 120, h: 32, colorHex: '#E9C46A', crumblePriority: 2 },
      { id: 't_vent2', kind: 'SOLID', x: 1150, y: 558, w: 120, h: 32, colorHex: '#E9C46A', crumblePriority: 2 },
    ],
  },
  {
    id: 'INVERSION',
    name: 'INVERSION',
    jpName: '反転空間',
    tagline: '6秒ごとに白黒の足場と壁が反転。白黒反転(E)の判断が勝敗を分ける。',
    baseWindX: 0,
    spawns: [
      { x: 500, y: 490 },
      { x: 1100, y: 490 },
      { x: 800, y: 490 },
      { x: 640, y: 360 },
      { x: 960, y: 360 },
      { x: 420, y: 490 },
      { x: 1180, y: 490 },
      { x: 800, y: 340 },
    ],
    colors: {
      skyTop: '#1E213A',
      skyBottom: '#D6D1C4',
      horizon: '#D1495B',
      accent: '#EDAE49',
      platformMain: '#2A3459',
      platformAlt: '#D1495B',
    },
    platforms: [
      { id: 'i_core', kind: 'SOLID', x: 800, y: 660, w: 280, h: 48, colorHex: '#2A3459', crumblePriority: 0 },
      { id: 'i_wl', kind: 'WHITE_PASS', x: 460, y: 620, w: 300, h: 34, colorHex: '#EDAE49', crumblePriority: 2 },
      { id: 'i_br', kind: 'BLACK_PASS', x: 1140, y: 620, w: 300, h: 34, colorHex: '#D1495B', crumblePriority: 2 },
      { id: 'i_bl_hi', kind: 'BLACK_PASS', x: 590, y: 440, w: 230, h: 28, colorHex: '#D1495B', crumblePriority: 3 },
      { id: 'i_wr_hi', kind: 'WHITE_PASS', x: 1010, y: 440, w: 230, h: 28, colorHex: '#EDAE49', crumblePriority: 3 },
      { id: 'i_mid_wall', kind: 'WHITE_PASS', x: 800, y: 470, w: 22, h: 150, colorHex: '#00798C', crumblePriority: 4 },
    ],
  },
];

export const MAPS_BY_ID: Record<MapId, MapDef> = Object.fromEntries(
  MAP_LIST.map((m) => [m.id, m]),
) as Record<MapId, MapDef>;

export const MAP_IDS: MapId[] = MAP_LIST.map((m) => m.id);

export function isValidMapId(v: unknown): v is MapId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(MAPS_BY_ID, v);
}
