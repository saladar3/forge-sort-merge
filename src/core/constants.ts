import type { HeroArchetype, IngotTier, UpgradeKey } from './types.ts';

export interface TierMeta {
  tier: IngotTier;
  name: string;
  shortName: string;
  roman: string;
  orderItem: string;
  baseColor: number;
  rimColor: number;
  highlightColor: number;
  textColor: string;
  hexCss: string;
  baseGold: number;
  basePatienceMs: number;
}

export const TIER_LIST: TierMeta[] = [
  {
    tier: 1,
    name: 'Медь',
    shortName: 'Медь',
    roman: 'I',
    orderItem: 'Медный кинжал',
    baseColor: 0xd97742,
    rimColor: 0x8f3f1b,
    highlightColor: 0xf4a261,
    textColor: '#fff3e6',
    hexCss: '#d97742',
    baseGold: 28,
    basePatienceMs: 50000
  },
  {
    tier: 2,
    name: 'Железо',
    shortName: 'Железо',
    roman: 'II',
    orderItem: 'Железный меч',
    baseColor: 0x6c8094,
    rimColor: 0x3b4958,
    highlightColor: 0xa8bfd4,
    textColor: '#f0f7ff',
    hexCss: '#6c8094',
    baseGold: 55,
    basePatienceMs: 56000
  },
  {
    tier: 3,
    name: 'Серебро',
    shortName: 'Серебро',
    roman: 'III',
    orderItem: 'Серебряный щит',
    baseColor: 0x9ecae1,
    rimColor: 0x4b7794,
    highlightColor: 0xeef8ff,
    textColor: '#122938',
    hexCss: '#9ecae1',
    baseGold: 115,
    basePatienceMs: 64000
  },
  {
    tier: 4,
    name: 'Золото',
    shortName: 'Золото',
    roman: 'IV',
    orderItem: 'Золотая корона',
    baseColor: 0xe0a81e,
    rimColor: 0x8c5c00,
    highlightColor: 0xffe66d,
    textColor: '#3a2200',
    hexCss: '#e0a81e',
    baseGold: 240,
    basePatienceMs: 74000
  },
  {
    tier: 5,
    name: 'Мифрил',
    shortName: 'Мифрил',
    roman: 'V',
    orderItem: 'Мифриловый доспех',
    baseColor: 0x7b4dff,
    rimColor: 0x371c8f,
    highlightColor: 0x48f0e0,
    textColor: '#f5f0ff',
    hexCss: '#7b4dff',
    baseGold: 500,
    basePatienceMs: 86000
  }
];

export const TIER_MAP: Record<IngotTier, TierMeta> = {
  1: TIER_LIST[0],
  2: TIER_LIST[1],
  3: TIER_LIST[2],
  4: TIER_LIST[3],
  5: TIER_LIST[4]
};

export interface UpgradeDefinition {
  key: UpgradeKey;
  title: string;
  icon: string;
  description: string;
  maxLevel: number;
  costs: number[];
}

export const UPGRADE_DEFINITIONS: UpgradeDefinition[] = [
  {
    key: 'shelfExpand',
    title: 'Больше полок',
    icon: '🪵',
    description: 'Открывает новые полки и добавляет места для слитков.',
    maxLevel: 4,
    costs: [70, 130, 220, 350]
  },
  {
    key: 'smeltSpeed',
    title: 'Быстрая ковка',
    icon: '⏱️',
    description: 'Печь работает быстрее, больше золота и времени на комбо.',
    maxLevel: 3,
    costs: [60, 120, 210]
  },
  {
    key: 'magnet',
    title: 'Магнит',
    icon: '🧲',
    description: 'Сам раскладывает одинаковые слитки по полкам (1 раз за смену).',
    maxLevel: 3,
    costs: [80, 160, 260]
  },
  {
    key: 'furnaceHeat',
    title: 'Сильный жар',
    icon: '🔥',
    description: 'Печь чаще выдаёт сразу Железо и Серебро вместо Меди.',
    maxLevel: 3,
    costs: [75, 150, 250]
  },
  {
    key: 'autoHammer',
    title: 'Молот мастера',
    icon: '🔨',
    description: 'Мгновенно закрывает заказ и сам спасает уходящего героя.',
    maxLevel: 3,
    costs: [110, 220, 360]
  }
];

export const HERO_NAMES: Record<HeroArchetype, string[]> = {
  knight: ['Рыцарь Бран', 'Латник Торн', 'Сэр Роланд'],
  ranger: ['Следопыт Лира', 'Охотник Каэл', 'Лучник Вест'],
  mage: ['Маг Эларион', 'Алхимик Соль', 'Чародей Вейн'],
  paladin: ['Паладин Орик', 'Страж Хельга', 'Рыцарь Света'],
  royal_envoy: ['Королевский гонец', 'Вестник Двора', 'Глашатай'],
  siege_commander: ['Командир стены', 'Капитан осады', 'Маршал']
};

export const BASE_COMBO_WINDOW_MS = 3000;
export const COMBO_WINDOW_PER_LEVEL_MS = 400;
export const ROYAL_OFFER_DECISION_MS = 10000;
export const HERO_RESPAWN_COOLDOWN_MS = 2400;
export const MAX_UNHAPPY_HEROES = 3;
export const MIDSHIFT_SHELF_COSTS: Record<number, number> = {
  4: 70,
  5: 130
};
export const ENDLESS_CASHOUT_MIN_ORDERS = 5;

export function getComboMultiplier(comboCount: number): number {
  if (comboCount <= 1) return 1;
  if (comboCount === 2) return 2;
  if (comboCount === 3) return 3;
  return 5;
}
