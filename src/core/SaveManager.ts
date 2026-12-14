import { VALID_ACHIEVEMENT_IDS } from './achievements.ts';
import { UPGRADE_DEFINITIONS } from './constants.ts';
import { getDailyRewardPreview } from './daily.ts';
import type { GameLang, IngotTier, SaveData, UpgradeKey } from './types.ts';

export const SAVE_VERSION = 1;

export function createDefaultSave(lang: GameLang = 'ru'): SaveData {
  return {
    version: SAVE_VERSION,
    lang,
    gold: 0,
    blueprints: 0,
    currentShift: 1,
    highestUnlockedShift: 1,
    campaignCompleted: false,
    tutorialCompleted: false,
    muted: false,
    ambienceMuted: false,
    bestEndlessOrders: 0,
    bestEndlessGold: 0,
    discoveredTiers: [1],
    shiftStars: {},
    claimedAchievements: [],
    lastDailyCompletedDate: null,
    dailyStreak: 0,
    dailyCompletedCount: 0,
    stats: {
      totalOrders: 0,
      bestCombo: 0,
      totalGoldEarned: 0
    },
    upgrades: {
      shelfExpand: 0,
      smeltSpeed: 0,
      magnet: 0,
      furnaceHeat: 0,
      autoHammer: 0
    }
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function sanitizeSaveData(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') {
    return def;
  }
  const obj = raw as Record<string, unknown>;
  const rawUpgrades =
    obj.upgrades && typeof obj.upgrades === 'object'
      ? (obj.upgrades as Record<string, unknown>)
      : {};

  const rawStars =
    obj.shiftStars && typeof obj.shiftStars === 'object'
      ? (obj.shiftStars as Record<string, unknown>)
      : {};
  const shiftStars: Record<number, number> = {};
  for (let s = 1; s <= 10; s++) {
    const v = rawStars[String(s)];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 1) {
      shiftStars[s] = Math.min(3, Math.floor(v));
    }
  }

  const tierSet = new Set<IngotTier>([1]);
  if (Array.isArray(obj.discoveredTiers)) {
    for (const t of obj.discoveredTiers) {
      if (typeof t === 'number' && t >= 1 && t <= 5 && Number.isInteger(t)) {
        tierSet.add(t as IngotTier);
      }
    }
  }
  const discoveredTiers = Array.from(tierSet).sort((a, b) => a - b);

  const claimedSet = new Set<string>();
  if (Array.isArray(obj.claimedAchievements)) {
    for (const id of obj.claimedAchievements) {
      if (typeof id === 'string' && VALID_ACHIEVEMENT_IDS.has(id)) {
        claimedSet.add(id);
      }
    }
  }
  const claimedAchievements = Array.from(claimedSet);
  const lastDailyRaw = obj.lastDailyCompletedDate;
  const lastDailyCompletedDate =
    typeof lastDailyRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastDailyRaw)
      ? lastDailyRaw
      : null;

  const rawStats =
    obj.stats && typeof obj.stats === 'object'
      ? (obj.stats as Record<string, unknown>)
      : {};
  const lang: GameLang = obj.lang === 'en' ? 'en' : 'ru';

  return {
    version: SAVE_VERSION,
    lang,
    gold: clampInt(obj.gold, 0, 99_999_999, def.gold),
    blueprints: clampInt(obj.blueprints, 0, 9999, def.blueprints),
    currentShift: clampInt(obj.currentShift, 1, 9999, def.currentShift),
    highestUnlockedShift: clampInt(
      obj.highestUnlockedShift,
      1,
      9999,
      def.highestUnlockedShift
    ),
    campaignCompleted: Boolean(obj.campaignCompleted),
    tutorialCompleted: Boolean(obj.tutorialCompleted),
    muted: Boolean(obj.muted),
    ambienceMuted: Boolean(obj.ambienceMuted),
    bestEndlessOrders: clampInt(obj.bestEndlessOrders, 0, 999_999, def.bestEndlessOrders),
    bestEndlessGold: clampInt(obj.bestEndlessGold, 0, 99_999_999, def.bestEndlessGold),
    discoveredTiers,
    shiftStars,
    claimedAchievements,
    lastDailyCompletedDate,
    dailyStreak: clampInt(obj.dailyStreak, 0, 9999, 0),
    dailyCompletedCount: clampInt(obj.dailyCompletedCount, 0, 9999, 0),
    stats: {
      totalOrders: clampInt(rawStats.totalOrders, 0, 99_999_999, 0),
      bestCombo: clampInt(rawStats.bestCombo, 0, 999, 0),
      totalGoldEarned: clampInt(rawStats.totalGoldEarned, 0, 999_999_999, 0)
    },
    upgrades: {
      shelfExpand: clampInt(rawUpgrades.shelfExpand, 0, 4, 0),
      smeltSpeed: clampInt(rawUpgrades.smeltSpeed, 0, 3, 0),
      magnet: clampInt(rawUpgrades.magnet, 0, 3, 0),
      furnaceHeat: clampInt(rawUpgrades.furnaceHeat, 0, 3, 0),
      autoHammer: clampInt(rawUpgrades.autoHammer, 0, 3, 0)
    }
  };
}

export function serializeSave(data: SaveData): string {
  return JSON.stringify(sanitizeSaveData(data));
}

export function deserializeSave(json: string | null | undefined): SaveData {
  if (!json) return createDefaultSave();
  try {
    return sanitizeSaveData(JSON.parse(json));
  } catch {
    return createDefaultSave();
  }
}

export function getUpgradeCost(save: SaveData, key: UpgradeKey): number | null {
  const def = UPGRADE_DEFINITIONS.find((d) => d.key === key);
  if (!def) return null;
  const lvl = save.upgrades[key];
  if (lvl >= def.maxLevel) return null;
  return def.costs[lvl] ?? null;
}

export function getBlueprintGoldMultiplier(save: SaveData): number {
  return 1 + save.blueprints * 0.15;
}

export function buyUpgradeWithGold(save: SaveData, key: UpgradeKey): boolean {
  const cost = getUpgradeCost(save, key);
  if (cost === null || save.gold < cost) return false;
  save.gold -= cost;
  save.upgrades[key] += 1;
  return true;
}

export function buyUpgradeWithBlueprint(save: SaveData, key: UpgradeKey): boolean {
  const def = UPGRADE_DEFINITIONS.find((d) => d.key === key);
  if (!def) return false;
  if (save.upgrades[key] >= def.maxLevel) return false;
  if (save.blueprints < 1) return false;
  save.blueprints -= 1;
  save.upgrades[key] += 1;
  return true;
}

export function recordShiftCompletion(
  save: SaveData,
  shiftNumber: number,
  shiftGoldEarned: number,
  shiftBlueprintsEarned: number,
  ordersCompleted: number,
  doubleGold = false,
  unhappyLeft = 0,
  maxCombo = 0
): number {
  const bonusGold = doubleGold ? shiftGoldEarned : 0;
  save.gold += shiftGoldEarned + bonusGold;
  save.blueprints += shiftBlueprintsEarned;
  save.stats.totalOrders += ordersCompleted;
  save.stats.totalGoldEarned += shiftGoldEarned + bonusGold;
  if (maxCombo > save.stats.bestCombo) {
    save.stats.bestCombo = maxCombo;
  }

  if (shiftNumber >= 1 && shiftNumber <= 10) {
    const stars = unhappyLeft === 0 ? 3 : unhappyLeft === 1 ? 2 : 1;
    save.shiftStars[shiftNumber] = Math.max(save.shiftStars[shiftNumber] ?? 0, stars);
  }

  if (shiftNumber >= 10) {
    save.campaignCompleted = true;
  }

  if (shiftNumber < 10) {
    const next = shiftNumber + 1;
    if (next > save.highestUnlockedShift) {
      save.highestUnlockedShift = next;
    }
    save.currentShift = next;
  } else if (shiftNumber === 10) {
    save.highestUnlockedShift = Math.max(save.highestUnlockedShift, 11);
    save.currentShift = 11;
  } else {
    // Endless shift record update
    if (ordersCompleted > save.bestEndlessOrders) {
      save.bestEndlessOrders = ordersCompleted;
    }
    const totalRunGold = shiftGoldEarned + bonusGold;
    if (totalRunGold > save.bestEndlessGold) {
      save.bestEndlessGold = totalRunGold;
    }
    save.currentShift = 11;
  }

  return bonusGold;
}

export interface DailyCompletionResult {
  dailyBonusGold: number;
  dailyBonusBlueprints: number;
  streak: number;
  firstClearToday: boolean;
}

export function recordDailyCompletion(
  save: SaveData,
  dateKey: string,
  shiftGoldEarned: number,
  shiftBlueprintsEarned: number,
  ordersCompleted: number,
  maxCombo = 0
): DailyCompletionResult {
  const preview = getDailyRewardPreview(save, dateKey);
  const firstClearToday = !preview.alreadyClaimed;

  save.gold += shiftGoldEarned + preview.bonusGold;
  save.blueprints += shiftBlueprintsEarned + preview.bonusBlueprints;
  save.stats.totalOrders += ordersCompleted;
  save.stats.totalGoldEarned += shiftGoldEarned + preview.bonusGold;
  if (maxCombo > save.stats.bestCombo) {
    save.stats.bestCombo = maxCombo;
  }

  if (firstClearToday) {
    save.lastDailyCompletedDate = dateKey;
    save.dailyStreak = preview.nextStreak;
    save.dailyCompletedCount += 1;
  }

  return {
    dailyBonusGold: preview.bonusGold,
    dailyBonusBlueprints: preview.bonusBlueprints,
    streak: save.dailyStreak,
    firstClearToday
  };
}

export function recordShiftLoss(
  save: SaveData,
  shiftNumber: number,
  shiftGoldEarned: number,
  shiftBlueprintsEarned: number,
  ordersCompleted: number,
  maxCombo = 0
): void {
  save.gold += shiftGoldEarned;
  save.blueprints += shiftBlueprintsEarned;
  save.stats.totalOrders += ordersCompleted;
  save.stats.totalGoldEarned += shiftGoldEarned;
  if (maxCombo > save.stats.bestCombo) {
    save.stats.bestCombo = maxCombo;
  }
  if (shiftNumber >= 11) {
    if (ordersCompleted > save.bestEndlessOrders) {
      save.bestEndlessOrders = ordersCompleted;
    }
    if (shiftGoldEarned > save.bestEndlessGold) {
      save.bestEndlessGold = shiftGoldEarned;
    }
  }
}
