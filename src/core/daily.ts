import type { GameLang, IngotTier, SaveData, ShiftConfig } from './types.ts';

export type DailyModifierId = 'speed_forge' | 'gold_rush' | 'royal_court' | 'mithril_trial';

export interface DailyModifierMeta {
  id: DailyModifierId;
  titleRu: string;
  titleEn: string;
  subtitleRu: string;
  subtitleEn: string;
  isBossEvent: boolean;
  targetOrders: number;
  furnaceIntervalMs: number;
  tierWeights: [number, number, number, number, number];
  orderTiers: IngotTier[];
  royalChance: number;
  patienceScale: number;
}

const DAILY_MODIFIERS: DailyModifierMeta[] = [
  {
    id: 'speed_forge',
    titleRu: 'Скоростной горн',
    titleEn: 'Speed Forge',
    subtitleRu: 'Ускоренная печь и ритмичные комбо',
    subtitleEn: 'Fast furnace batches and rhythmic combos',
    isBossEvent: false,
    targetOrders: 6,
    furnaceIntervalMs: 8000,
    tierWeights: [36, 34, 22, 8, 0],
    orderTiers: [2, 3, 4],
    royalChance: 0.35,
    patienceScale: 0.96
  },
  {
    id: 'gold_rush',
    titleRu: 'Золотая лихорадка',
    titleEn: 'Gold Rush',
    subtitleRu: 'Богатые заказы III–IV тира и щедрая печь',
    subtitleEn: 'Rich Tier III–IV orders & generous hearth',
    isBossEvent: false,
    targetOrders: 6,
    furnaceIntervalMs: 9000,
    tierWeights: [26, 36, 26, 12, 0],
    orderTiers: [3, 3, 4],
    royalChance: 0.4,
    patienceScale: 1.0
  },
  {
    id: 'royal_court',
    titleRu: 'Королевский двор',
    titleEn: 'Royal Court',
    subtitleRu: 'Частые срочные заказы знати с чертежами',
    subtitleEn: 'Frequent urgent royal orders with blueprints',
    isBossEvent: true,
    targetOrders: 6,
    furnaceIntervalMs: 8600,
    tierWeights: [32, 34, 24, 10, 0],
    orderTiers: [2, 3, 4],
    royalChance: 0.55,
    patienceScale: 0.95
  },
  {
    id: 'mithril_trial',
    titleRu: 'Испытание Мифрила',
    titleEn: 'Mithril Trial',
    subtitleRu: 'Редкий Мифрил (V) и высокие награды',
    subtitleEn: 'Rare Mithril (V) orders and high payouts',
    isBossEvent: false,
    targetOrders: 6,
    furnaceIntervalMs: 8800,
    tierWeights: [20, 32, 26, 16, 6],
    orderTiers: [3, 4, 5],
    royalChance: 0.38,
    patienceScale: 0.98
  }
];

export const DAILY_BASE_BONUS_GOLD = 250;
export const DAILY_STREAK_STEP_GOLD = 25;
export const DAILY_STREAK_MAX_EXTRA_GOLD = 150;
export const DAILY_BONUS_BLUEPRINTS = 1;

export function getDailyDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return '';
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateKeyToSeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  const input = `forge_daily_${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyModifier(dateKey: string): DailyModifierMeta {
  const seed = hashDateKeyToSeed(dateKey);
  return DAILY_MODIFIERS[seed % DAILY_MODIFIERS.length];
}

export function getDailyModifierCopy(
  dateKey: string,
  lang: GameLang
): { title: string; subtitle: string } {
  const mod = getDailyModifier(dateKey);
  return lang === 'en'
    ? { title: mod.titleEn, subtitle: mod.subtitleEn }
    : { title: mod.titleRu, subtitle: mod.subtitleRu };
}

export function getDailyShiftConfig(dateKey: string = getDailyDateKey()): ShiftConfig {
  const mod = getDailyModifier(dateKey);
  return {
    shiftNumber: 0,
    title: `Смена дня: ${mod.titleRu}`,
    subtitle: mod.subtitleRu,
    isBossEvent: mod.isBossEvent,
    isEndless: false,
    isDaily: true,
    dailyDateKey: dateKey,
    targetOrders: mod.targetOrders,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: mod.furnaceIntervalMs,
    tierWeights: [...mod.tierWeights] as [number, number, number, number, number],
    orderTiers: [...mod.orderTiers],
    royalChance: mod.royalChance,
    patienceScale: mod.patienceScale
  };
}

export function isDailyCompletedOnDate(
  save: SaveData,
  dateKey: string = getDailyDateKey()
): boolean {
  return save.lastDailyCompletedDate === dateKey;
}

export function getDailyRewardPreview(
  save: SaveData,
  dateKey: string = getDailyDateKey()
): { bonusGold: number; bonusBlueprints: number; nextStreak: number; alreadyClaimed: boolean } {
  if (isDailyCompletedOnDate(save, dateKey)) {
    return {
      bonusGold: 0,
      bonusBlueprints: 0,
      nextStreak: save.dailyStreak,
      alreadyClaimed: true
    };
  }
  const prevKey = getPreviousDateKey(dateKey);
  const nextStreak = save.lastDailyCompletedDate === prevKey ? save.dailyStreak + 1 : 1;
  const streakExtra = Math.min(
    DAILY_STREAK_MAX_EXTRA_GOLD,
    Math.max(0, nextStreak - 1) * DAILY_STREAK_STEP_GOLD
  );
  return {
    bonusGold: DAILY_BASE_BONUS_GOLD + streakExtra,
    bonusBlueprints: DAILY_BONUS_BLUEPRINTS,
    nextStreak,
    alreadyClaimed: false
  };
}
