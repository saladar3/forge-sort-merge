export type IngotTier = 1 | 2 | 3 | 4 | 5;

export interface Ingot {
  id: string;
  tier: IngotTier;
  moltenRemainingMs?: number;
}

export interface ShelfState {
  id: number;
  unlocked: boolean;
  capacity: number;
  isTemp: boolean;
  cells: (Ingot | null)[];
}

export type HeroArchetype =
  | 'knight'
  | 'ranger'
  | 'mage'
  | 'paladin'
  | 'royal_envoy'
  | 'siege_commander';

export type OrderOfferState = 'active' | 'pending_choice';

export interface HeroOrder {
  id: string;
  slotIndex: number;
  archetype: HeroArchetype;
  heroName: string;
  tier: IngotTier;
  itemName: string;
  rewardGold: number;
  rewardBlueprint: boolean;
  isRoyal: boolean;
  maxMs: number;
  remainingMs: number;
  offerState: OrderOfferState;
  offerDecisionMs: number;
}

export type UpgradeKey =
  | 'shelfExpand'
  | 'smeltSpeed'
  | 'magnet'
  | 'furnaceHeat'
  | 'autoHammer';

export interface UpgradesState {
  shelfExpand: number;
  smeltSpeed: number;
  magnet: number;
  furnaceHeat: number;
  autoHammer: number;
}

export type GameLang = 'ru' | 'en';

export interface LifetimeStats {
  totalOrders: number;
  bestCombo: number;
  totalGoldEarned: number;
}

export type ContractKind = 'combo_2' | 'combo_3' | 'forge_tier_3' | 'forge_tier_4' | 'royal_order';

export interface ShiftContract {
  id: string;
  kind: ContractKind;
  labelRu: string;
  labelEn: string;
  rewardGold: number;
  completed: boolean;
}

export interface SaveData {
  version: number;
  lang: GameLang;
  gold: number;
  blueprints: number;
  currentShift: number;
  highestUnlockedShift: number;
  campaignCompleted: boolean;
  tutorialCompleted: boolean;
  muted: boolean;
  ambienceMuted: boolean;
  bestEndlessOrders: number;
  bestEndlessGold: number;
  discoveredTiers: IngotTier[];
  shiftStars: Record<number, number>;
  claimedAchievements: string[];
  lastDailyCompletedDate: string | null;
  dailyStreak: number;
  dailyCompletedCount: number;
  stats: LifetimeStats;
  upgrades: UpgradesState;
}

export type ShiftStatus = 'playing' | 'won' | 'lost';
export type LossReason = 'board_full' | 'heroes_left' | null;

export interface ShiftConfig {
  shiftNumber: number;
  title: string;
  subtitle: string;
  isBossEvent: boolean;
  isEndless: boolean;
  isDaily?: boolean;
  dailyDateKey?: string;
  targetOrders: number;
  heroSlots: number;
  previewCount: number;
  furnaceIntervalMs: number;
  tierWeights: [number, number, number, number, number];
  orderTiers: IngotTier[];
  royalChance: number;
  patienceScale: number;
}

export type ForgeEvent =
  | { type: 'ingot_moved'; ingotId: string; fromShelfId: number; toShelfId: number }
  | {
      type: 'merge';
      shelfId: number;
      fromTier: IngotTier;
      toTier: IngotTier | null;
      bonusGold: number;
      hotBonus?: boolean;
      moltenBonus?: boolean;
      comboCount: number;
      multiplier: number;
      autoDeliveredOrderId?: string;
    }
  | {
      type: 'order_completed';
      orderId: string;
      slotIndex: number;
      tier: IngotTier;
      goldEarned: number;
      blueprintEarned: boolean;
      isRoyal: boolean;
      comboMultiplier: number;
      viaAutoHammer?: boolean;
      viaMerge?: boolean;
      moltenBonus?: boolean;
      sourceShelfId?: number;
    }
  | {
      type: 'tier_discovered';
      tier: IngotTier;
      itemName: string;
      bonusGold: number;
    }
  | { type: 'order_spawned'; order: HeroOrder }
  | { type: 'hero_left_angry'; orderId: string; slotIndex: number; unhappyLeft: number }
  | { type: 'royal_accepted'; orderId: string; slotIndex: number }
  | { type: 'royal_declined'; orderId: string; slotIndex: number }
  | { type: 'batch_spawned'; manual: boolean; bonusGold: number; spawnedCount: number }
  | { type: 'magnet_sorted'; movedCount: number; usedFreeCharge: boolean }
  | { type: 'auto_hammer'; orderId: string; slotIndex: number; autoClutch: boolean }
  | { type: 'temp_shelf_unlocked' }
  | { type: 'shelf_unlocked_midshift'; shelfId: number; costGold: number }
  | { type: 'fever_started'; durationMs: number }
  | { type: 'fever_ended' }
  | { type: 'contract_completed'; contract: ShiftContract }
  | { type: 'second_chance_used'; clearedCount: number }
  | { type: 'shift_won'; shiftNumber: number; goldEarned: number }
  | { type: 'shift_lost'; reason: Exclude<LossReason, null> };

export interface ForgeState {
  shift: ShiftConfig;
  status: ShiftStatus;
  lossReason: LossReason;
  shelves: ShelfState[];
  tempShelfActive: boolean;
  heroes: (HeroOrder | null)[];
  heroRespawnTimersMs: number[];
  previewQueue: IngotTier[];
  furnaceTimerMs: number;
  furnaceIntervalMs: number;
  ordersCompleted: number;
  unhappyLeft: number;
  maxUnhappy: number;
  shiftGoldEarned: number;
  shiftBlueprintsEarned: number;
  comboCount: number;
  lastMergeAtMs: number;
  comboWindowMs: number;
  magnetCharges: number;
  magnetAdUsed: boolean;
  autoHammerCharges: number;
  tutorialActive: boolean;
  tutorialStep: 0 | 1 | 2 | 3;
  tutorialStepDone: boolean;
  elapsedMs: number;
  nextIngotSeq: number;
  nextOrderSeq: number;
  royalSpawnCounter: number;
  hotShelfId: number | null;
  pinnedHeroSlot: number | null;
  feverCharge: number;
  feverRemainingMs: number;
  maxComboInShift: number;
  contract: ShiftContract | null;
  secondChanceUsed: boolean;
}
