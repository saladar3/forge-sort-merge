import type { GameLang, SaveData } from './types.ts';

export type AchievementId =
  | 'first_10_orders'
  | 'combo_3'
  | 'perfect_shift'
  | 'combo_5'
  | 'forge_mithril'
  | 'veteran_50';

export interface AchievementDefinition {
  id: AchievementId;
  icon: string;
  target: number;
  rewardGold: number;
  rewardBlueprints: number;
  titleRu: string;
  titleEn: string;
  descRu: string;
  descEn: string;
  getCurrent: (save: SaveData) => number;
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  {
    id: 'first_10_orders',
    icon: '⚔️',
    target: 10,
    rewardGold: 80,
    rewardBlueprints: 0,
    titleRu: 'Первые клиенты',
    titleEn: 'First Clients',
    descRu: 'Выполни 10 заказов героев.',
    descEn: 'Complete 10 hero orders.',
    getCurrent: (save) => save.stats.totalOrders
  },
  {
    id: 'combo_3',
    icon: '🔥',
    target: 3,
    rewardGold: 90,
    rewardBlueprints: 0,
    titleRu: 'Мастер ритма',
    titleEn: 'Rhythm Master',
    descRu: 'Набей цепное комбо ×3.',
    descEn: 'Reach a ×3 merge chain combo.',
    getCurrent: (save) => save.stats.bestCombo
  },
  {
    id: 'perfect_shift',
    icon: '⭐',
    target: 1,
    rewardGold: 100,
    rewardBlueprints: 0,
    titleRu: 'Идеальная смена',
    titleEn: 'Flawless Shift',
    descRu: 'Пройди любую смену на ★★★ (без ушедших).',
    descEn: 'Clear any shift with ★★★ (0 unhappy heroes).',
    getCurrent: (save) =>
      Object.values(save.shiftStars).filter((stars) => stars >= 3).length
  },
  {
    id: 'combo_5',
    icon: '⚡',
    target: 5,
    rewardGold: 150,
    rewardBlueprints: 1,
    titleRu: 'Огненная цепь',
    titleEn: 'Molten Chain',
    descRu: 'Разгони комбо-множитель до максимума ×5.',
    descEn: 'Push the combo multiplier all the way to ×5.',
    getCurrent: (save) => save.stats.bestCombo
  },
  {
    id: 'forge_mithril',
    icon: '💎',
    target: 1,
    rewardGold: 200,
    rewardBlueprints: 1,
    titleRu: 'Кузнец Мифрила',
    titleEn: 'Mithril Smith',
    descRu: 'Выкуй легендарный Мифрил (тир V).',
    descEn: 'Forge legendary Mithril (tier V).',
    getCurrent: (save) => (save.discoveredTiers.includes(5) ? 1 : 0)
  },
  {
    id: 'veteran_50',
    icon: '👑',
    target: 50,
    rewardGold: 220,
    rewardBlueprints: 1,
    titleRu: 'Легенда гильдии',
    titleEn: 'Guild Legend',
    descRu: 'Выполни 50 заказов за всё время.',
    descEn: 'Complete 50 lifetime hero orders.',
    getCurrent: (save) => save.stats.totalOrders
  }
];

export const VALID_ACHIEVEMENT_IDS = new Set<string>(
  ACHIEVEMENT_DEFINITIONS.map((a) => a.id)
);

export interface AchievementStatus {
  def: AchievementDefinition;
  current: number;
  target: number;
  unlocked: boolean;
  claimed: boolean;
  claimable: boolean;
}

export function getAchievementStatuses(save: SaveData): AchievementStatus[] {
  const claimedSet = new Set(save.claimedAchievements);
  return ACHIEVEMENT_DEFINITIONS.map((def) => {
    const current = Math.min(def.target, Math.max(0, def.getCurrent(save)));
    const unlocked = current >= def.target;
    const claimed = claimedSet.has(def.id);
    return {
      def,
      current,
      target: def.target,
      unlocked,
      claimed,
      claimable: unlocked && !claimed
    };
  });
}

export function countClaimableAchievements(save: SaveData): number {
  let count = 0;
  for (const st of getAchievementStatuses(save)) {
    if (st.claimable) count += 1;
  }
  return count;
}

export interface ClaimAchievementResult {
  claimed: boolean;
  rewardGold: number;
  rewardBlueprints: number;
}

export function claimAchievement(
  save: SaveData,
  id: AchievementId
): ClaimAchievementResult {
  const status = getAchievementStatuses(save).find((s) => s.def.id === id);
  if (!status || !status.claimable) {
    return { claimed: false, rewardGold: 0, rewardBlueprints: 0 };
  }
  save.claimedAchievements.push(id);
  save.gold += status.def.rewardGold;
  save.blueprints += status.def.rewardBlueprints;
  save.stats.totalGoldEarned += status.def.rewardGold;
  return {
    claimed: true,
    rewardGold: status.def.rewardGold,
    rewardBlueprints: status.def.rewardBlueprints
  };
}

export function getAchievementCopy(
  def: AchievementDefinition,
  lang: GameLang
): { title: string; description: string } {
  return lang === 'en'
    ? { title: def.titleEn, description: def.descEn }
    : { title: def.titleRu, description: def.descRu };
}
