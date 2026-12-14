import type { IngotTier, ShiftConfig } from './types.ts';

const CAMPAIGN_SHIFTS: ShiftConfig[] = [
  {
    shiftNumber: 1,
    title: 'Смена 1: Первая наковальня',
    subtitle: 'Медь и Железо — разогрей горн',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 3,
    heroSlots: 2,
    previewCount: 2,
    furnaceIntervalMs: 11000,
    tierWeights: [82, 18, 0, 0, 0],
    orderTiers: [2, 2],
    royalChance: 0,
    patienceScale: 1.15
  },
  {
    shiftNumber: 2,
    title: 'Смена 2: Закалка стали',
    subtitle: 'Появляется Серебро и первые гонцы',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 4,
    heroSlots: 2,
    previewCount: 2,
    furnaceIntervalMs: 10500,
    tierWeights: [64, 30, 6, 0, 0],
    orderTiers: [2, 3],
    royalChance: 0.2,
    patienceScale: 1.08
  },
  {
    shiftNumber: 3,
    title: 'Смена 3: Полный двор',
    subtitle: '3 героя у прилавка и больше партия',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 5,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 10200,
    tierWeights: [52, 32, 14, 2, 0],
    orderTiers: [2, 3, 3],
    royalChance: 0.22,
    patienceScale: 1.05
  },
  {
    shiftNumber: 4,
    title: 'Смена 4: Золотая жила',
    subtitle: 'Слитки IV тира для знатных гостей',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 6,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 9800,
    tierWeights: [44, 33, 17, 6, 0],
    orderTiers: [2, 3, 4],
    royalChance: 0.26,
    patienceScale: 1.02
  },
  {
    shiftNumber: 5,
    title: 'Смена 5: ОСАДА КРЕПОСТИ',
    subtitle: 'Срочные заказы гарнизона — держи темп!',
    isBossEvent: true,
    isEndless: false,
    targetOrders: 7,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 8400,
    tierWeights: [38, 34, 20, 8, 0],
    orderTiers: [2, 3, 4],
    royalChance: 0.45,
    patienceScale: 0.94
  },
  {
    shiftNumber: 6,
    title: 'Смена 6: Древние руны',
    subtitle: 'Редкий Мифрил (V) доступен к ковке',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 7,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 9500,
    tierWeights: [32, 34, 22, 10, 2],
    orderTiers: [3, 3, 4, 5],
    royalChance: 0.28,
    patienceScale: 1.0
  },
  {
    shiftNumber: 7,
    title: 'Смена 7: Караван мастеров',
    subtitle: 'Высокие цепи слияний приносят ×5 золото',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 8,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 9100,
    tierWeights: [28, 34, 24, 11, 3],
    orderTiers: [3, 4, 4, 5],
    royalChance: 0.3,
    patienceScale: 0.96
  },
  {
    shiftNumber: 8,
    title: 'Смена 8: Горячий цех',
    subtitle: 'Ускоренная подача из доменной печи',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 8,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 8700,
    tierWeights: [25, 33, 25, 13, 4],
    orderTiers: [3, 4, 5],
    royalChance: 0.32,
    patienceScale: 0.94
  },
  {
    shiftNumber: 9,
    title: 'Смена 9: Преддверие турнира',
    subtitle: 'Проверим все полки перед финалом',
    isBossEvent: false,
    isEndless: false,
    targetOrders: 9,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 8300,
    tierWeights: [22, 32, 26, 15, 5],
    orderTiers: [3, 4, 4, 5],
    royalChance: 0.35,
    patienceScale: 0.92
  },
  {
    shiftNumber: 10,
    title: 'Смена 10: КОРОЛЕВСКИЙ ТУРНИР',
    subtitle: 'Финальное испытание мастерства кузнеца',
    isBossEvent: true,
    isEndless: false,
    targetOrders: 10,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs: 7800,
    tierWeights: [18, 30, 28, 17, 7],
    orderTiers: [3, 4, 5],
    royalChance: 0.55,
    patienceScale: 0.9
  }
];

export function getShiftConfig(shiftNumber: number): ShiftConfig {
  if (shiftNumber >= 1 && shiftNumber <= 10) {
    return CAMPAIGN_SHIFTS[shiftNumber - 1];
  }

  const endlessLevel = Math.max(1, shiftNumber - 10);
  const furnaceIntervalMs = Math.max(6000, 7800 - (endlessLevel - 1) * 200);
  const patienceScale = Math.max(0.75, 0.9 - (endlessLevel - 1) * 0.02);
  const orderTiers: IngotTier[] = [3, 4, 4, 5];

  return {
    shiftNumber,
    title: `Бесконечная смена (${shiftNumber})`,
    subtitle: 'Сражайся за рекорд гильдии кузнецов',
    isBossEvent: true,
    isEndless: true,
    targetOrders: Number.POSITIVE_INFINITY,
    heroSlots: 3,
    previewCount: 3,
    furnaceIntervalMs,
    tierWeights: [16, 28, 28, 19, 9],
    orderTiers,
    royalChance: 0.4,
    patienceScale
  };
}
