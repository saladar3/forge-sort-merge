import {
  BASE_COMBO_WINDOW_MS,
  COMBO_WINDOW_PER_LEVEL_MS,
  ENDLESS_CASHOUT_MIN_ORDERS,
  HERO_NAMES,
  HERO_RESPAWN_COOLDOWN_MS,
  MAX_UNHAPPY_HEROES,
  MIDSHIFT_SHELF_COSTS,
  ROYAL_OFFER_DECISION_MS,
  TIER_MAP,
  getComboMultiplier
} from './constants.ts';
import { getBlueprintGoldMultiplier } from './SaveManager.ts';
import { getShiftConfig } from './shifts.ts';
import type {
  ForgeEvent,
  ForgeState,
  HeroArchetype,
  HeroOrder,
  Ingot,
  IngotTier,
  SaveData,
  ShelfState,
  ShiftConfig,
  ShiftContract
} from './types.ts';

const FEVER_DURATION_MS = 10_000;
export const MOLTEN_DURATION_MS = 14_000;

function createShiftContract(shiftNumber: number): ShiftContract {
  if (shiftNumber === 1) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'combo_2',
      labelRu: 'Собери цепное комбо ×2',
      labelEn: 'Hit a ×2 chain combo',
      rewardGold: 35,
      completed: false
    };
  }
  if (shiftNumber === 2) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'forge_tier_3',
      labelRu: 'Выкуй Серебро (III)',
      labelEn: 'Forge Silver (III)',
      rewardGold: 45,
      completed: false
    };
  }
  if (shiftNumber === 3) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'combo_2',
      labelRu: 'Собери цепное комбо ×2',
      labelEn: 'Hit a ×2 chain combo',
      rewardGold: 50,
      completed: false
    };
  }
  if (shiftNumber === 4) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'forge_tier_4',
      labelRu: 'Выкуй Золото (IV)',
      labelEn: 'Forge Gold (IV)',
      rewardGold: 70,
      completed: false
    };
  }
  if (shiftNumber === 5 || shiftNumber === 10) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'royal_order',
      labelRu: 'Закрой Королевский заказ',
      labelEn: 'Complete a Royal Order',
      rewardGold: shiftNumber === 10 ? 120 : 80,
      completed: false
    };
  }
  const cycle = shiftNumber % 3;
  if (cycle === 0) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'combo_3',
      labelRu: 'Собери цепное комбо ×3',
      labelEn: 'Hit a ×3 chain combo',
      rewardGold: 85,
      completed: false
    };
  }
  if (cycle === 1) {
    return {
      id: `contract_${shiftNumber}`,
      kind: 'forge_tier_4',
      labelRu: 'Выкуй Золото (IV)',
      labelEn: 'Forge Gold (IV)',
      rewardGold: 85,
      completed: false
    };
  }
  return {
    id: `contract_${shiftNumber}`,
    kind: 'royal_order',
    labelRu: 'Закрой Королевский заказ',
    labelEn: 'Complete a Royal Order',
    rewardGold: 95,
    completed: false
  };
}

export class ForgeEngine {
  private state: ForgeState;
  private save: SaveData;
  private rng: () => number;

  constructor(
    shiftOrConfig: number | ShiftConfig,
    save: SaveData,
    rng: () => number = Math.random
  ) {
    this.save = save;
    this.rng = rng;
    const shift =
      typeof shiftOrConfig === 'number' ? getShiftConfig(shiftOrConfig) : shiftOrConfig;

    const shelfExpand = save.upgrades.shelfExpand;
    const shelves: ShelfState[] = [];
    for (let i = 0; i < 6; i++) {
      const unlocked = i < 4 || (i === 4 && shelfExpand >= 1) || (i === 5 && shelfExpand >= 2);
      let capacity = 4;
      if ((i === 0 || i === 1) && shelfExpand >= 3) capacity = 5;
      if ((i === 2 || i === 3) && shelfExpand >= 4) capacity = 5;
      shelves.push({
        id: i,
        unlocked,
        capacity,
        isTemp: false,
        cells: Array<Ingot | null>(capacity).fill(null)
      });
    }

    const smeltSpeed = save.upgrades.smeltSpeed;
    const furnaceIntervalMs = Math.max(
      4500,
      Math.round(shift.furnaceIntervalMs * (1 - smeltSpeed * 0.12))
    );
    const comboWindowMs = BASE_COMBO_WINDOW_MS + smeltSpeed * COMBO_WINDOW_PER_LEVEL_MS;
    const tutorialActive =
      !shift.isDaily && shift.shiftNumber === 1 && !save.tutorialCompleted;

    this.state = {
      shift,
      status: 'playing',
      lossReason: null,
      shelves,
      tempShelfActive: false,
      heroes: Array<HeroOrder | null>(shift.heroSlots).fill(null),
      heroRespawnTimersMs: Array<number>(shift.heroSlots).fill(0),
      previewQueue: [],
      furnaceTimerMs: furnaceIntervalMs,
      furnaceIntervalMs,
      ordersCompleted: 0,
      unhappyLeft: 0,
      maxUnhappy: MAX_UNHAPPY_HEROES,
      shiftGoldEarned: 0,
      shiftBlueprintsEarned: 0,
      comboCount: 0,
      lastMergeAtMs: -100_000,
      comboWindowMs,
      magnetCharges: save.upgrades.magnet,
      magnetAdUsed: false,
      autoHammerCharges: save.upgrades.autoHammer,
      tutorialActive,
      tutorialStep: tutorialActive ? 1 : 0,
      tutorialStepDone: false,
      elapsedMs: 0,
      nextIngotSeq: 1,
      nextOrderSeq: 1,
      royalSpawnCounter: 0,
      hotShelfId: tutorialActive ? null : 0,
      pinnedHeroSlot: null,
      feverCharge: 0,
      feverRemainingMs: 0,
      maxComboInShift: 0,
      contract: createShiftContract(shift.isDaily ? 6 : shift.shiftNumber),
      secondChanceUsed: false
    };

    this.setupInitialBoard();
  }

  public getState(): ForgeState {
    return this.state;
  }

  public getSave(): SaveData {
    return this.save;
  }

  public getAvailableGold(): number {
    return this.save.gold + this.state.shiftGoldEarned;
  }

  public getComboMultiplierAt(nowMs: number = this.state.elapsedMs): number {
    if (this.state.comboCount <= 0) return 1;
    if (nowMs - this.state.lastMergeAtMs > this.state.comboWindowMs) return 1;
    return getComboMultiplier(this.state.comboCount);
  }

  private createIngot(tier: IngotTier, molten = false): Ingot {
    const id = `ingot_${this.state.nextIngotSeq++}`;
    return molten ? { id, tier, moltenRemainingMs: MOLTEN_DURATION_MS } : { id, tier };
  }

  public getManualBatchBonusGold(): number {
    const effectiveShift = this.state.shift.isDaily ? 5 : this.state.shift.shiftNumber;
    return 10 + effectiveShift * 3;
  }

  public isTierCompletingBoardPair(tier: IngotTier): boolean {
    const counts = this.countBoardIngotsByTier();
    return counts[tier] % 3 === 2;
  }

  private countBoardIngotsByTier(extraTiers: IngotTier[] = []): Record<IngotTier, number> {
    const counts: Record<IngotTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      for (const cell of shelf.cells) {
        if (cell) {
          counts[cell.tier] += 1;
        }
      }
    }
    for (const tier of extraTiers) {
      counts[tier] += 1;
    }
    return counts;
  }

  private countTotalUnlockedCells(): number {
    let total = 0;
    for (const shelf of this.state.shelves) {
      if (shelf.unlocked) total += shelf.capacity;
    }
    return total;
  }

  public getSmartFurnaceWeights(
    pendingQueue: IngotTier[] = []
  ): [number, number, number, number, number] {
    const [w1, w2, w3, w4, w5] = this.state.shift.tierWeights;
    const heat = this.save.upgrades.furnaceHeat;
    const bonusT2Ratio = heat === 1 ? 0.18 : heat === 2 ? 0.35 : heat >= 3 ? 0.52 : 0;

    const shiftedT1ToT2 = w1 * bonusT2Ratio;
    const shiftedT1ToT3 = heat >= 2 && w3 > 0 ? w1 * 0.08 * (heat - 1) : 0;
    const shiftedT2ToT3 = heat >= 2 && w3 > 0 ? w2 * 0.08 * (heat - 1) : 0;
    const shiftedT3ToT4 = heat >= 3 && w4 > 0 ? w3 * 0.12 : 0;

    const baseWeights: [number, number, number, number, number] = [
      w1 > 0 ? Math.max(5, w1 - shiftedT1ToT2 - shiftedT1ToT3) : 0,
      w2 + shiftedT1ToT2 - shiftedT2ToT3,
      w3 + shiftedT1ToT3 + shiftedT2ToT3 - shiftedT3ToT4,
      w4 + shiftedT3ToT4,
      w5
    ];

    const weights: [number, number, number, number, number] = [...baseWeights];
    const counts = this.countBoardIngotsByTier(pendingQueue);
    const totalCells = Math.max(1, this.countTotalUnlockedCells());
    const emptyCells = this.countEmptyUnlockedCells();
    const fillRatio = (totalCells - emptyCells) / totalCells;

    const activeHeroes = this.state.heroes.filter(
      (h): h is HeroOrder => h !== null && h.offerState === 'active'
    );
    const wantedTiers = new Set<IngotTier>(activeHeroes.map((h) => h.tier));
    const directIngredients = new Set<IngotTier>();
    for (const h of activeHeroes) {
      if (h.tier > 1) directIngredients.add((h.tier - 1) as IngotTier);
    }

    // 1. Active Order Ingredient Assist (feeds ingredients toward current heroes, prioritizing pinned & Royal)
    for (const hero of activeHeroes) {
      const priority =
        hero.slotIndex === this.state.pinnedHeroSlot || hero.isRoyal ? 1.5 : 1.0;
      if (hero.tier >= 2) {
        const ing1 = (hero.tier - 1) as IngotTier;
        if (baseWeights[ing1 - 1] > 0) {
          weights[ing1 - 1] += 16 * priority;
        }
      }
      if (hero.tier >= 3) {
        const ing2 = (hero.tier - 2) as IngotTier;
        if (baseWeights[ing2 - 1] > 0) {
          weights[ing2 - 1] += 6 * priority;
        }
      }
      if (
        baseWeights[hero.tier - 1] > 0 &&
        (hero.tier <= 2 || (hero.tier === 3 && baseWeights[2] >= 12))
      ) {
        weights[hero.tier - 1] += 6 * priority;
      }
    }

    // 2. Pair-Assist Boost (smart pity when a tier sits at 2/3 on shelves + pending queue)
    for (const tier of [1, 2, 3, 4] as IngotTier[]) {
      if (baseWeights[tier - 1] <= 0) continue;
      const mod = counts[tier] % 3;
      if (mod === 2) {
        const pairBoost = fillRatio >= 0.7 ? 52 : 28;
        const orderSynergy = directIngredients.has(tier) ? 14 : 0;
        weights[tier - 1] += pairBoost + orderSynergy;
      } else if (mod === 1 && directIngredients.has(tier)) {
        weights[tier - 1] += 10;
      }
    }

    // 3. Anti-Flood Clutter Cap (avoid dumping excess unwanted low-tier ingots on crowded boards)
    for (const tier of [1, 2, 3, 4] as IngotTier[]) {
      if (baseWeights[tier - 1] <= 0) continue;
      const nextTier = (tier + 1) as IngotTier;
      const useful = wantedTiers.has(tier) || wantedTiers.has(nextTier);
      if (counts[tier] >= 4 && !useful) {
        weights[tier - 1] = Math.max(3, weights[tier - 1] * 0.35);
      }
      const inPending = pendingQueue.filter((t) => t === tier).length;
      if (tier === 1 && inPending >= 2 && counts[1] >= 3 && !wantedTiers.has(2)) {
        weights[0] = Math.max(3, weights[0] * 0.4);
      }
    }

    return weights;
  }

  private pickCriticalMercyTier(): IngotTier | null {
    const emptyCells = this.countEmptyUnlockedCells();
    if (emptyCells > 3) return null;

    const counts = this.countBoardIngotsByTier();
    const baseWeights = this.state.shift.tierWeights;
    const activeHeroTiers = new Set<IngotTier>(
      this.state.heroes
        .filter((h): h is HeroOrder => h !== null && h.offerState === 'active')
        .map((h) => h.tier)
    );

    const waitingPairs: IngotTier[] = [];
    for (const tier of [1, 2, 3, 4] as IngotTier[]) {
      if (baseWeights[tier - 1] > 0 && counts[tier] % 3 === 2) {
        waitingPairs.push(tier);
      }
    }
    if (waitingPairs.length === 0) return null;

    // Prefer completing a pair whose result closes an active hero order, otherwise highest tier pair
    waitingPairs.sort((a, b) => {
      const aHelpsOrder = activeHeroTiers.has((a + 1) as IngotTier) ? 1 : 0;
      const bHelpsOrder = activeHeroTiers.has((b + 1) as IngotTier) ? 1 : 0;
      if (aHelpsOrder !== bHelpsOrder) return bHelpsOrder - aHelpsOrder;
      return b - a;
    });
    return waitingPairs[0];
  }

  private rollFurnaceTier(pendingQueue: IngotTier[] = []): IngotTier {
    const weights = this.getSmartFurnaceWeights(pendingQueue);
    const total = weights.reduce((acc, v) => acc + v, 0);
    if (total <= 0) return 1;
    let roll = this.rng() * total;
    for (let i = 0; i < 5; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        return (i + 1) as IngotTier;
      }
    }
    return 1;
  }

  private rollPreviewQueue(): void {
    const queue: IngotTier[] = [];
    const mercyTier = this.pickCriticalMercyTier();
    if (mercyTier !== null && this.state.shift.previewCount > 0) {
      queue.push(mercyTier);
    }
    while (queue.length < this.state.shift.previewCount) {
      queue.push(this.rollFurnaceTier(queue));
    }
    this.state.previewQueue = queue;
  }

  private setupInitialBoard(): void {
    if (this.state.tutorialActive) {
      // Clean Step 1 tutorial board: ONLY 3 Copper ingots so focus is 100% on the first merge!
      this.state.shelves[0].cells[0] = this.createIngot(1);
      this.state.shelves[0].cells[1] = this.createIngot(1);
      this.state.shelves[1].cells[0] = this.createIngot(1);

      // Hero 0 wants Iron (tier 2) so merging 3x Copper immediately closes first order!
      this.state.heroes[0] = this.buildOrder(0, 2, false, 65000);
      this.state.heroes[1] = this.buildOrder(1, 2, false, 72000);
      this.state.previewQueue = [1, 1];
      return;
    }

    // Spawn heroes first so Smart Furnace & opening pair align with actual shift orders
    for (let s = 0; s < this.state.shift.heroSlots; s++) {
      this.state.heroes[s] = this.spawnOrderForSlot(s, true);
    }

    // Guarantee an immediate tactical opening pair matching Hero 0's ingredient (< 3s first action)
    const startCount = this.state.shift.shiftNumber === 1 ? 4 : 6;
    const firstHero = this.state.heroes[0];
    let openingTier: IngotTier = 1;
    if (firstHero && firstHero.tier >= 2) {
      const candidate = (firstHero.tier - 1) as IngotTier;
      if (this.state.shift.tierWeights[candidate - 1] > 0) {
        openingTier = candidate;
      }
    }

    let placed = 0;
    if (this.placeIngotSafely(openingTier)) placed += 1;
    if (this.placeIngotSafely(openingTier)) placed += 1;

    while (placed < startCount) {
      const tier = this.rollFurnaceTier();
      if (!this.placeIngotSafely(tier)) break;
      placed += 1;
    }

    this.rollPreviewQueue();
  }

  private placeIngotSafely(tier: IngotTier): boolean {
    const unlocked = this.state.shelves.filter((s) => s.unlocked);
    // Prefer shelf with empty space and < 2 of same tier so initial board doesn't auto-merge
    let target = unlocked.find(
      (s) =>
        s.cells.some((c) => c === null) &&
        s.cells.filter((c) => c !== null && c.tier === tier).length < 2
    );
    if (!target) {
      target = unlocked.find((s) => s.cells.some((c) => c === null));
    }
    if (!target) return false;
    const emptyIdx = target.cells.indexOf(null);
    if (emptyIdx === -1) return false;
    target.cells[emptyIdx] = this.createIngot(tier);
    return true;
  }

  private buildOrder(
    slotIndex: number,
    tier: IngotTier,
    isRoyal: boolean,
    customMaxMs?: number
  ): HeroOrder {
    const meta = TIER_MAP[tier];
    const archetypePool: HeroArchetype[] = isRoyal
      ? [this.state.shift.isBossEvent ? 'siege_commander' : 'royal_envoy']
      : ['knight', 'ranger', 'mage', 'paladin'];
    const archetype =
      archetypePool[Math.floor(this.rng() * archetypePool.length) % archetypePool.length];
    const names = HERO_NAMES[archetype];
    const heroName = names[Math.floor(this.rng() * names.length) % names.length];

    const basePatience = customMaxMs ?? Math.round(meta.basePatienceMs * this.state.shift.patienceScale);
    const maxMs = isRoyal ? Math.max(26000, Math.round(basePatience * 0.62)) : basePatience;
    const rewardGold = isRoyal ? Math.round(meta.baseGold * 2.2) : meta.baseGold;

    // On Boss shifts (5, 10, Endless), urgent/royal orders are immediately active!
    // On regular shifts, Royal Orders arrive as optional high-risk/high-reward choice.
    const offerState =
      isRoyal && !this.state.shift.isBossEvent ? 'pending_choice' : 'active';

    return {
      id: `order_${this.state.nextOrderSeq++}`,
      slotIndex,
      archetype,
      heroName,
      tier,
      itemName: meta.orderItem,
      rewardGold,
      rewardBlueprint: isRoyal,
      isRoyal,
      maxMs,
      remainingMs: maxMs,
      offerState,
      offerDecisionMs: offerState === 'pending_choice' ? ROYAL_OFFER_DECISION_MS : 0
    };
  }

  private spawnOrderForSlot(slotIndex: number, avoidRoyal = false): HeroOrder {
    const tiers = this.state.shift.orderTiers;
    let tier = tiers[Math.floor(this.rng() * tiers.length) % tiers.length];

    const alreadyHasPendingRoyal = this.state.heroes.some(
      (h) => h !== null && h.isRoyal
    );
    const activeRoyalHigh = this.state.heroes.find(
      (h) => h !== null && h.isRoyal && h.tier >= 3
    );
    const canRoyal =
      !avoidRoyal &&
      !alreadyHasPendingRoyal &&
      this.state.shift.royalChance > 0 &&
      this.rng() < this.state.shift.royalChance;

    if (canRoyal) {
      const highTiers = tiers.filter((t) => t >= 3);
      if (highTiers.length > 0) {
        tier = highTiers[Math.floor(this.rng() * highTiers.length) % highTiers.length];
      }
      this.state.royalSpawnCounter += 1;
    } else if (activeRoyalHigh && tiers.length > 1) {
      const altTiers = tiers.filter((t) => t !== activeRoyalHigh.tier - 1);
      if (altTiers.length > 0) {
        tier = altTiers[Math.floor(this.rng() * altTiers.length) % altTiers.length];
      }
    }

    return this.buildOrder(slotIndex, tier, canRoyal);
  }

  public findIngotLocation(
    ingotId: string
  ): { shelf: ShelfState; cellIndex: number; ingot: Ingot } | null {
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      for (let i = 0; i < shelf.cells.length; i++) {
        const c = shelf.cells[i];
        if (c && c.id === ingotId) {
          return { shelf, cellIndex: i, ingot: c };
        }
      }
    }
    return null;
  }

  public canAcceptMove(ingotId: string, targetShelfId: number): boolean {
    if (this.state.status !== 'playing') return false;
    const loc = this.findIngotLocation(ingotId);
    if (!loc) return false;
    if (loc.shelf.id === targetShelfId) return false;
    const targetShelf = this.state.shelves.find((s) => s.id === targetShelfId);
    if (!targetShelf || !targetShelf.unlocked) return false;
    return targetShelf.cells.some((c) => c === null);
  }

  public getHighlightTargetShelvesForTier(
    tier: IngotTier,
    sourceShelfId: number
  ): number[] {
    const result: number[] = [];
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked || shelf.id === sourceShelfId) continue;
      if (!shelf.cells.some((c) => c === null)) continue;
      const sameCount = shelf.cells.filter((c) => c !== null && c.tier === tier).length;
      if (sameCount >= 2) {
        result.push(shelf.id);
      }
    }
    return result;
  }

  public getPassiveMergeShelfIds(): number[] {
    const totalByTier = new Map<IngotTier, number>();
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      for (const cell of shelf.cells) {
        if (cell) {
          totalByTier.set(cell.tier, (totalByTier.get(cell.tier) ?? 0) + 1);
        }
      }
    }
    const result: number[] = [];
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      if (!shelf.cells.some((c) => c === null)) continue;
      const shelfCounts = new Map<IngotTier, number>();
      for (const cell of shelf.cells) {
        if (cell) {
          shelfCounts.set(cell.tier, (shelfCounts.get(cell.tier) ?? 0) + 1);
        }
      }
      for (const [tier, count] of shelfCounts.entries()) {
        if (count >= 2 && (totalByTier.get(tier) ?? 0) >= 3) {
          result.push(shelf.id);
          break;
        }
      }
    }
    return result;
  }

  public isFeverActive(): boolean {
    return this.state.feverRemainingMs > 0;
  }

  private evaluateContract(opts: {
    comboMultiplier?: number;
    forgedTier?: IngotTier;
    completedRoyal?: boolean;
  }): ForgeEvent[] {
    const c = this.state.contract;
    if (!c || c.completed) return [];
    let met = false;
    if (c.kind === 'combo_2' && (opts.comboMultiplier ?? 1) >= 2) met = true;
    if (c.kind === 'combo_3' && (opts.comboMultiplier ?? 1) >= 3) met = true;
    if (c.kind === 'forge_tier_3' && (opts.forgedTier ?? 0) >= 3) met = true;
    if (c.kind === 'forge_tier_4' && (opts.forgedTier ?? 0) >= 4) met = true;
    if (c.kind === 'royal_order' && opts.completedRoyal) met = true;
    if (!met) return [];

    c.completed = true;
    this.state.shiftGoldEarned += c.rewardGold;
    return [{ type: 'contract_completed', contract: c }];
  }

  public useSecondChance(): ForgeEvent[] {
    if (this.state.status !== 'lost' || this.state.secondChanceUsed) return [];
    this.state.secondChanceUsed = true;
    const prevReason = this.state.lossReason;
    this.state.status = 'playing';
    this.state.lossReason = null;

    let clearedCount = 0;
    if (prevReason === 'board_full') {
      // Vaporize up to 4 lowest-tier ingots across unlocked shelves so player has breathing room
      const all: { shelf: ShelfState; idx: number; tier: IngotTier }[] = [];
      for (const shelf of this.state.shelves) {
        if (!shelf.unlocked) continue;
        shelf.cells.forEach((cell, idx) => {
          if (cell) all.push({ shelf, idx, tier: cell.tier });
        });
      }
      all.sort((a, b) => a.tier - b.tier);
      const toRemove = all.slice(0, 4);
      for (const item of toRemove) {
        item.shelf.cells[item.idx] = null;
        clearedCount += 1;
      }
      for (const shelf of this.state.shelves) {
        if (shelf.unlocked) this.compactShelf(shelf);
      }
      this.state.shiftGoldEarned += clearedCount * 5;
    } else {
      // heroes_left rescue: restore 1 patience heart & add +15s to active heroes
      this.state.unhappyLeft = Math.max(0, this.state.maxUnhappy - 1);
      for (const hero of this.state.heroes) {
        if (hero && hero.offerState === 'active') {
          hero.remainingMs = Math.min(hero.maxMs, hero.remainingMs + 15000);
        }
      }
    }

    this.state.furnaceTimerMs = this.state.furnaceIntervalMs;
    return [{ type: 'second_chance_used', clearedCount }];
  }

  private compactShelf(shelf: ShelfState): void {
    const compacted: (Ingot | null)[] = shelf.cells.filter((c): c is Ingot => c !== null);
    while (compacted.length < shelf.capacity) {
      compacted.push(null);
    }
    shelf.cells = compacted;
  }

  public moveIngot(
    ingotId: string,
    targetShelfId: number,
    nowMs: number = this.state.elapsedMs
  ): ForgeEvent[] {
    if (!this.canAcceptMove(ingotId, targetShelfId)) return [];
    const loc = this.findIngotLocation(ingotId);
    const targetShelf = this.state.shelves.find((s) => s.id === targetShelfId);
    if (!loc || !targetShelf) return [];

    const emptyIdx = targetShelf.cells.indexOf(null);
    if (emptyIdx === -1) return [];

    loc.shelf.cells[loc.cellIndex] = null;
    this.compactShelf(loc.shelf);
    targetShelf.cells[emptyIdx] = loc.ingot;
    this.compactShelf(targetShelf);

    if (this.state.tutorialStep === 1) {
      this.save.tutorialCompleted = true;
    }

    const events: ForgeEvent[] = [
      {
        type: 'ingot_moved',
        ingotId,
        fromShelfId: loc.shelf.id,
        toShelfId: targetShelf.id
      }
    ];

    events.push(...this.resolveShelfMerges(targetShelf.id, nowMs));

    // Advance guided onboarding Step 1 -> Step 2 (spawn ready Iron on Shelf 2 for 1-tap delivery!)
    if (
      this.state.tutorialStep === 1 &&
      events.some((e) => e.type === 'merge')
    ) {
      this.state.tutorialStep = 2;
      const shelf2 = this.state.shelves[2];
      if (shelf2 && shelf2.unlocked && shelf2.cells[0] === null) {
        shelf2.cells[0] = this.createIngot(2);
      }
    }

    events.push(...this.checkPostActionState());
    return events;
  }

  public skipTutorial(): void {
    this.state.tutorialStep = 0;
    this.state.tutorialActive = false;
    this.state.tutorialStepDone = true;
    this.save.tutorialCompleted = true;
    if (this.state.hotShelfId === null) {
      this.state.hotShelfId = 2;
    }
  }

  public deliverIngotToHero(
    ingotId: string,
    heroSlotIndex: number,
    nowMs: number = this.state.elapsedMs
  ): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    const loc = this.findIngotLocation(ingotId);
    const order = this.state.heroes[heroSlotIndex];
    if (!loc || !order || order.offerState !== 'active') return [];
    if (loc.ingot.tier !== order.tier) return [];

    const sourceShelfId = loc.shelf.id;
    const isMolten = (loc.ingot.moltenRemainingMs ?? 0) > 0;
    loc.shelf.cells[loc.cellIndex] = null;
    this.compactShelf(loc.shelf);

    const multiplier = this.getComboMultiplierAt(nowMs);
    const events: ForgeEvent[] = [
      this.completeOrder(order, multiplier, false, false, sourceShelfId, isMolten),
      ...this.tryDiscoverTier(order.tier),
      ...this.evaluateContract({ completedRoyal: order.isRoyal })
    ];

    // Advance guided onboarding Step 2 -> Step 3 (teach "Новая партия" from Furnace!)
    if (this.state.tutorialStep === 2) {
      this.state.tutorialStep = 3;
      const shelf0 = this.state.shelves[0];
      if (shelf0 && shelf0.unlocked && shelf0.cells[0] === null) {
        shelf0.cells[0] = this.createIngot(1);
      }
      this.state.previewQueue = [1, 1];
    }

    events.push(...this.checkPostActionState());
    return events;
  }

  public canQuickDeliverToHero(heroSlotIndex: number): boolean {
    if (this.state.status !== 'playing') return false;
    const order = this.state.heroes[heroSlotIndex];
    if (!order || order.offerState !== 'active') return false;
    return this.findIngotForTierPreferSingle(order.tier) !== null;
  }

  private findIngotForTierPreferSingle(tier: IngotTier): Ingot | null {
    const matches: { ingot: Ingot; sameTierCount: number }[] = [];
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      const sameTierCount = shelf.cells.filter((c) => c !== null && c.tier === tier).length;
      if (sameTierCount === 0) continue;
      for (const cell of shelf.cells) {
        if (cell && cell.tier === tier) {
          matches.push({ ingot: cell, sameTierCount });
        }
      }
    }
    if (matches.length === 0) return null;
    matches.sort((a, b) => a.sameTierCount - b.sameTierCount);
    return matches[0].ingot;
  }

  public deliverMatchingToHero(
    heroSlotIndex: number,
    nowMs: number = this.state.elapsedMs
  ): ForgeEvent[] {
    const order = this.state.heroes[heroSlotIndex];
    if (!order || order.offerState !== 'active') return [];
    const ingot = this.findIngotForTierPreferSingle(order.tier);
    if (!ingot) return [];
    return this.deliverIngotToHero(ingot.id, heroSlotIndex, nowMs);
  }

  public togglePinHero(slotIndex: number): boolean {
    if (this.state.status !== 'playing') return false;
    const hero = this.state.heroes[slotIndex];
    if (!hero || hero.offerState !== 'active') return false;
    this.state.pinnedHeroSlot =
      this.state.pinnedHeroSlot === slotIndex ? null : slotIndex;
    return true;
  }

  private tryDiscoverTier(tier: IngotTier): ForgeEvent[] {
    if (this.save.discoveredTiers.includes(tier)) return [];
    this.save.discoveredTiers.push(tier);
    this.save.discoveredTiers.sort((a, b) => a - b);
    const bonusGold = 25;
    this.state.shiftGoldEarned += bonusGold;
    return [
      {
        type: 'tier_discovered',
        tier,
        itemName: TIER_MAP[tier].orderItem,
        bonusGold
      }
    ];
  }

  private rotateHotShelf(currentShelfId: number): void {
    const unlockedMain = this.state.shelves.filter(
      (s) => !s.isTemp && s.unlocked && s.id !== currentShelfId
    );
    if (unlockedMain.length === 0) return;
    const pick =
      unlockedMain[Math.floor(this.rng() * unlockedMain.length) % unlockedMain.length];
    this.state.hotShelfId = pick.id;
  }

  private findMatchingActiveOrder(tier: IngotTier): HeroOrder | null {
    if (this.state.pinnedHeroSlot !== null) {
      const pinned = this.state.heroes[this.state.pinnedHeroSlot];
      if (pinned && pinned.offerState === 'active' && pinned.tier > tier) {
        return null;
      }
    }

    const candidates = this.state.heroes.filter(
      (h): h is HeroOrder =>
        h !== null && h.offerState === 'active' && h.tier === tier
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      if (a.slotIndex === this.state.pinnedHeroSlot) return -1;
      if (b.slotIndex === this.state.pinnedHeroSlot) return 1;
      if (a.isRoyal !== b.isRoyal) return a.isRoyal ? -1 : 1;
      return a.remainingMs - b.remainingMs;
    });
    return candidates[0];
  }

  private completeOrder(
    order: HeroOrder,
    comboMultiplier: number,
    viaMerge: boolean,
    viaAutoHammer: boolean,
    sourceShelfId?: number,
    moltenBonus = false
  ): ForgeEvent {
    const bpMult = getBlueprintGoldMultiplier(this.save);
    const feverMult = this.isFeverActive() ? 2 : 1;
    const moltenMult = moltenBonus ? 1.3 : 1;
    const goldEarned = Math.round(
      order.rewardGold * comboMultiplier * bpMult * feverMult * moltenMult
    );
    this.state.shiftGoldEarned += goldEarned;
    if (order.rewardBlueprint) {
      this.state.shiftBlueprintsEarned += 1;
    }
    this.state.ordersCompleted += 1;
    if (this.state.pinnedHeroSlot === order.slotIndex) {
      this.state.pinnedHeroSlot = null;
    }
    this.state.heroes[order.slotIndex] = null;
    this.state.heroRespawnTimersMs[order.slotIndex] = HERO_RESPAWN_COOLDOWN_MS;

    return {
      type: 'order_completed',
      orderId: order.id,
      slotIndex: order.slotIndex,
      tier: order.tier,
      goldEarned,
      blueprintEarned: order.rewardBlueprint,
      isRoyal: order.isRoyal,
      comboMultiplier,
      viaAutoHammer,
      viaMerge,
      moltenBonus: moltenBonus || undefined,
      sourceShelfId
    };
  }

  public resolveShelfMerges(
    shelfId: number,
    nowMs: number = this.state.elapsedMs
  ): ForgeEvent[] {
    const shelf = this.state.shelves.find((s) => s.id === shelfId);
    if (!shelf || !shelf.unlocked) return [];

    const events: ForgeEvent[] = [];
    let mergedInPass = true;

    while (mergedInPass) {
      mergedInPass = false;
      for (const tier of [1, 2, 3, 4, 5] as IngotTier[]) {
        const indices: number[] = [];
        for (let i = 0; i < shelf.cells.length; i++) {
          const cell = shelf.cells[i];
          if (cell && cell.tier === tier) {
            indices.push(i);
          }
        }

        if (indices.length >= 3) {
          // Check if any of the 3 merged ingots is still glowing Molten!
          let hasMolten = false;
          for (let k = 0; k < 3; k++) {
            const c = shelf.cells[indices[k]];
            if (c && (c.moltenRemainingMs ?? 0) > 0) {
              hasMolten = true;
            }
            shelf.cells[indices[k]] = null;
          }
          this.compactShelf(shelf);

          // Update combo state
          if (
            this.state.comboCount > 0 &&
            nowMs - this.state.lastMergeAtMs <= this.state.comboWindowMs
          ) {
            this.state.comboCount += 1;
          } else {
            this.state.comboCount = 1;
          }
          this.state.lastMergeAtMs = nowMs;

          const multiplier = getComboMultiplier(this.state.comboCount);
          if (multiplier > this.state.maxComboInShift) {
            this.state.maxComboInShift = multiplier;
          }
          const speedGoldBonus = 1 + this.save.upgrades.smeltSpeed * 0.1;
          const feverMult = this.isFeverActive() ? 2 : 1;
          const moltenMult = hasMolten ? 2 : 1;
          const isHot = this.state.hotShelfId === shelf.id;
          const hotExtra = isHot ? 15 * multiplier * feverMult : 0;

          if (tier < 5) {
            const nextTier = (tier + 1) as IngotTier;
            const bonusGold =
              Math.round(5 * nextTier * multiplier * speedGoldBonus * feverMult * moltenMult) +
              hotExtra;
            this.state.shiftGoldEarned += bonusGold;
            if (isHot) {
              this.rotateHotShelf(shelf.id);
            }

            const matchingOrder = this.findMatchingActiveOrder(nextTier);
            if (matchingOrder) {
              events.push({
                type: 'merge',
                shelfId: shelf.id,
                fromTier: tier,
                toTier: nextTier,
                bonusGold,
                hotBonus: isHot,
                moltenBonus: hasMolten || undefined,
                comboCount: this.state.comboCount,
                multiplier,
                autoDeliveredOrderId: matchingOrder.id
              });
              events.push(
                this.completeOrder(matchingOrder, multiplier, true, false, shelf.id, hasMolten)
              );
              events.push(
                ...this.evaluateContract({
                  comboMultiplier: multiplier,
                  forgedTier: nextTier,
                  completedRoyal: matchingOrder.isRoyal
                })
              );
            } else {
              const emptyIdx = shelf.cells.indexOf(null);
              if (emptyIdx !== -1) {
                shelf.cells[emptyIdx] = this.createIngot(nextTier);
                this.compactShelf(shelf);
              }
              events.push({
                type: 'merge',
                shelfId: shelf.id,
                fromTier: tier,
                toTier: nextTier,
                bonusGold,
                hotBonus: isHot,
                moltenBonus: hasMolten || undefined,
                comboCount: this.state.comboCount,
                multiplier
              });
              events.push(
                ...this.evaluateContract({
                  comboMultiplier: multiplier,
                  forgedTier: nextTier
                })
              );
            }
            events.push(...this.tryDiscoverTier(nextTier));
          } else {
            // 3x Mithril (Tier 5) -> Legendary Forge Payout + closes Tier 5 order if active
            const bonusGold =
              Math.round(250 * multiplier * speedGoldBonus * feverMult * moltenMult) + hotExtra;
            this.state.shiftGoldEarned += bonusGold;
            if (isHot) {
              this.rotateHotShelf(shelf.id);
            }
            const matchingOrder = this.findMatchingActiveOrder(5);
            events.push({
              type: 'merge',
              shelfId: shelf.id,
              fromTier: 5,
              toTier: null,
              bonusGold,
              hotBonus: isHot,
              moltenBonus: hasMolten || undefined,
              comboCount: this.state.comboCount,
              multiplier,
              autoDeliveredOrderId: matchingOrder?.id
            });
            if (matchingOrder) {
              events.push(
                this.completeOrder(matchingOrder, multiplier, true, false, shelf.id, hasMolten)
              );
            }
            events.push(
              ...this.evaluateContract({
                comboMultiplier: multiplier,
                forgedTier: 5,
                completedRoyal: matchingOrder?.isRoyal
              })
            );
            events.push(...this.tryDiscoverTier(5));
          }

          // Charge Forge Fever gauge (Molten merges charge +20 extra!)
          if (!this.isFeverActive()) {
            const chargeGain = (this.state.comboCount >= 2 ? 32 : 22) + (hasMolten ? 20 : 0);
            this.state.feverCharge = Math.min(100, this.state.feverCharge + chargeGain);
            if (this.state.feverCharge >= 100) {
              this.state.feverCharge = 0;
              this.state.feverRemainingMs = FEVER_DURATION_MS;
              events.push({ type: 'fever_started', durationMs: FEVER_DURATION_MS });
            }
          }

          mergedInPass = true;
          break;
        }
      }
    }

    return events;
  }

  public acceptRoyalOrder(slotIndex: number): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    const order = this.state.heroes[slotIndex];
    if (!order || order.offerState !== 'pending_choice') return [];
    order.offerState = 'active';
    order.offerDecisionMs = 0;
    return [{ type: 'royal_accepted', orderId: order.id, slotIndex }];
  }

  public declineRoyalOrder(slotIndex: number): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    const order = this.state.heroes[slotIndex];
    if (!order || order.offerState !== 'pending_choice') return [];
    this.state.heroes[slotIndex] = null;
    this.state.heroRespawnTimersMs[slotIndex] = 800;
    return [{ type: 'royal_declined', orderId: order.id, slotIndex }];
  }

  public triggerNewBatch(nowMs: number = this.state.elapsedMs): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    if (this.countEmptyUnlockedCells() === 0) return [];

    const bonusGold = this.getManualBatchBonusGold();
    this.state.shiftGoldEarned += bonusGold;
    this.state.furnaceTimerMs = this.state.furnaceIntervalMs;

    if (this.state.tutorialStep === 3) {
      this.state.tutorialStep = 0;
      this.state.tutorialActive = false;
      this.state.tutorialStepDone = true;
      this.save.tutorialCompleted = true;
      if (this.state.hotShelfId === null) {
        this.state.hotShelfId = 2;
      }
    }

    return this.spawnPreviewBatch(true, bonusGold, nowMs);
  }

  private spawnPreviewBatch(
    manual: boolean,
    bonusGold: number,
    nowMs: number
  ): ForgeEvent[] {
    const events: ForgeEvent[] = [];
    let spawnedCount = 0;
    const touchedShelves = new Set<number>();

    for (const tier of this.state.previewQueue) {
      const unlocked = this.state.shelves.filter(
        (s) => s.unlocked && s.cells.some((c) => c === null)
      );
      if (unlocked.length === 0) break;

      // Prefer shelf that doesn't already hold 2 of this tier to avoid stealing player merge plans,
      // unless no other option exists
      let target = unlocked.find(
        (s) => s.cells.filter((c) => c !== null && c.tier === tier).length < 2
      );
      if (!target) {
        target = unlocked[0];
      }

      const emptyIdx = target.cells.indexOf(null);
      if (emptyIdx === -1) break;
      const canMolten =
        !this.state.tutorialActive &&
        (this.state.shift.isDaily || this.state.shift.shiftNumber >= 3);
      const moltenChance =
        this.state.shift.isDaily || this.state.shift.shiftNumber >= 6 ? 0.18 : 0.14;
      const spawnMolten = canMolten && this.rng() < moltenChance;
      target.cells[emptyIdx] = this.createIngot(tier, spawnMolten);
      this.compactShelf(target);
      touchedShelves.add(target.id);
      spawnedCount += 1;
    }

    this.rollPreviewQueue();

    events.push({
      type: 'batch_spawned',
      manual,
      bonusGold,
      spawnedCount
    });

    for (const shelfId of touchedShelves) {
      events.push(...this.resolveShelfMerges(shelfId, nowMs));
    }

    events.push(...this.checkPostActionState());
    return events;
  }

  public magnetSort(
    nowMs: number = this.state.elapsedMs,
    fromRewardedAd = false
  ): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    if (!fromRewardedAd) {
      if (this.state.magnetCharges <= 0) return [];
      this.state.magnetCharges -= 1;
    } else {
      if (this.state.magnetAdUsed) return [];
      this.state.magnetAdUsed = true;
    }

    const unlocked = this.state.shelves.filter((s) => s.unlocked);
    const allIngots: Ingot[] = [];
    for (const shelf of unlocked) {
      for (let i = 0; i < shelf.cells.length; i++) {
        const cell = shelf.cells[i];
        if (cell) {
          allIngots.push(cell);
          shelf.cells[i] = null;
        }
      }
    }

    if (allIngots.length === 0) {
      return [
        {
          type: 'magnet_sorted',
          movedCount: 0,
          usedFreeCharge: !fromRewardedAd
        }
      ];
    }

    // Group by tier descending (or frequency descending so 3+ groups sit together cleanly)
    const countByTier = new Map<IngotTier, number>();
    for (const ing of allIngots) {
      countByTier.set(ing.tier, (countByTier.get(ing.tier) ?? 0) + 1);
    }

    allIngots.sort((a, b) => {
      const ca = countByTier.get(a.tier) ?? 0;
      const cb = countByTier.get(b.tier) ?? 0;
      if (ca >= 3 && cb < 3) return -1;
      if (cb >= 3 && ca < 3) return 1;
      if (a.tier !== b.tier) return b.tier - a.tier;
      return a.id.localeCompare(b.id);
    });

    // Pack into unlocked shelves cleanly without splitting triples across shelves when avoidable
    let shelfIdx = 0;
    let cellIdx = 0;
    let prevTier: IngotTier | null = null;
    for (const ing of allIngots) {
      // If starting a new tier and current shelf has < 3 space left while next shelf is empty, advance
      if (prevTier !== null && ing.tier !== prevTier && shelfIdx < unlocked.length - 1) {
        const currentShelf = unlocked[shelfIdx];
        const remainingOnCurrent = currentShelf.capacity - cellIdx;
        const needed = countByTier.get(ing.tier) ?? 1;
        if (needed >= 3 && remainingOnCurrent < 3 && cellIdx > 0) {
          shelfIdx += 1;
          cellIdx = 0;
        }
      }

      while (shelfIdx < unlocked.length && cellIdx >= unlocked[shelfIdx].capacity) {
        shelfIdx += 1;
        cellIdx = 0;
      }
      if (shelfIdx >= unlocked.length) break;

      unlocked[shelfIdx].cells[cellIdx] = ing;
      cellIdx += 1;
      prevTier = ing.tier;
    }

    const events: ForgeEvent[] = [
      {
        type: 'magnet_sorted',
        movedCount: allIngots.length,
        usedFreeCharge: !fromRewardedAd
      }
    ];

    for (const shelf of unlocked) {
      events.push(...this.resolveShelfMerges(shelf.id, nowMs));
    }
    events.push(...this.checkPostActionState());
    return events;
  }

  public useAutoHammer(
    slotIndex?: number,
    nowMs: number = this.state.elapsedMs,
    autoClutch = false
  ): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    if (this.state.autoHammerCharges <= 0) return [];

    let targetOrder: HeroOrder | null = null;
    if (typeof slotIndex === 'number') {
      const candidate = this.state.heroes[slotIndex];
      if (candidate && candidate.offerState === 'active') {
        targetOrder = candidate;
      }
    } else {
      const active = this.state.heroes.filter(
        (h): h is HeroOrder => h !== null && h.offerState === 'active'
      );
      if (active.length > 0) {
        active.sort((a, b) => a.remainingMs - b.remainingMs);
        targetOrder = active[0];
      }
    }

    if (!targetOrder) return [];

    this.state.autoHammerCharges -= 1;
    const multiplier = this.getComboMultiplierAt(nowMs);
    const events: ForgeEvent[] = [
      {
        type: 'auto_hammer',
        orderId: targetOrder.id,
        slotIndex: targetOrder.slotIndex,
        autoClutch
      },
      this.completeOrder(targetOrder, multiplier, false, true)
    ];

    events.push(...this.checkPostActionState());
    return events;
  }

  public unlockTempShelf(): ForgeEvent[] {
    if (this.state.tempShelfActive) return [];
    this.state.tempShelfActive = true;
    const tempShelf: ShelfState = {
      id: 6,
      unlocked: true,
      capacity: 4,
      isTemp: true,
      cells: [null, null, null, null]
    };
    this.state.shelves.push(tempShelf);
    return [{ type: 'temp_shelf_unlocked' }];
  }

  public unlockShelfMidShift(shelfId: number): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];
    if (shelfId !== 4 && shelfId !== 5) return [];
    const shelf = this.state.shelves.find((s) => s.id === shelfId);
    if (!shelf || shelf.unlocked) return [];
    if (shelfId === 5 && !this.state.shelves[4].unlocked) return [];

    const cost = MIDSHIFT_SHELF_COSTS[shelfId];
    if (this.getAvailableGold() < cost) return [];

    if (this.save.gold >= cost) {
      this.save.gold -= cost;
    } else {
      const rem = cost - this.save.gold;
      this.save.gold = 0;
      this.state.shiftGoldEarned = Math.max(0, this.state.shiftGoldEarned - rem);
    }

    shelf.unlocked = true;
    const neededExpand = shelfId === 4 ? 1 : 2;
    if (this.save.upgrades.shelfExpand < neededExpand) {
      this.save.upgrades.shelfExpand = neededExpand;
    }

    return [{ type: 'shelf_unlocked_midshift', shelfId, costGold: cost }];
  }

  public countEmptyUnlockedCells(): number {
    let empty = 0;
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      for (const cell of shelf.cells) {
        if (cell === null) empty += 1;
      }
    }
    return empty;
  }

  public hasAvailableMoves(): boolean {
    if (this.countEmptyUnlockedCells() > 0) return true;

    // Check if any unlocked shelf already has >= 3 of the same tier
    for (const shelf of this.state.shelves) {
      if (!shelf.unlocked) continue;
      const counts = new Map<IngotTier, number>();
      for (const cell of shelf.cells) {
        if (!cell) continue;
        const next = (counts.get(cell.tier) ?? 0) + 1;
        if (next >= 3) return true;
        counts.set(cell.tier, next);
      }
    }

    // Check if any ingot on any unlocked shelf matches an active hero order (direct delivery)
    const wantedTiers = new Set<IngotTier>();
    for (const hero of this.state.heroes) {
      if (hero && hero.offerState === 'active') {
        wantedTiers.add(hero.tier);
      }
    }
    if (wantedTiers.size > 0) {
      for (const shelf of this.state.shelves) {
        if (!shelf.unlocked) continue;
        for (const cell of shelf.cells) {
          if (cell && wantedTiers.has(cell.tier)) {
            return true;
          }
        }
      }
    }

    return false;
  }

  public canCashOutEndless(): boolean {
    return (
      this.state.status === 'playing' &&
      this.state.shift.isEndless &&
      this.state.ordersCompleted >= ENDLESS_CASHOUT_MIN_ORDERS
    );
  }

  public cashOutEndless(): ForgeEvent[] {
    if (!this.canCashOutEndless()) return [];
    this.state.status = 'won';
    return [
      {
        type: 'shift_won',
        shiftNumber: this.state.shift.shiftNumber,
        goldEarned: this.state.shiftGoldEarned
      }
    ];
  }

  private checkPostActionState(): ForgeEvent[] {
    if (this.state.status !== 'playing') return [];

    // Check win condition first
    if (
      !this.state.shift.isEndless &&
      this.state.ordersCompleted >= this.state.shift.targetOrders
    ) {
      this.state.status = 'won';
      return [
        {
          type: 'shift_won',
          shiftNumber: this.state.shift.shiftNumber,
          goldEarned: this.state.shiftGoldEarned
        }
      ];
    }

    // Check loss condition: unhappy heroes
    if (this.state.unhappyLeft >= this.state.maxUnhappy) {
      this.state.status = 'lost';
      this.state.lossReason = 'heroes_left';
      return [{ type: 'shift_lost', reason: 'heroes_left' }];
    }

    // Check loss condition: board full with zero available moves
    if (!this.hasAvailableMoves()) {
      this.state.status = 'lost';
      this.state.lossReason = 'board_full';
      return [{ type: 'shift_lost', reason: 'board_full' }];
    }

    return [];
  }

  public tick(dtMs: number, nowMs: number = this.state.elapsedMs + dtMs): ForgeEvent[] {
    if (this.state.status !== 'playing' || dtMs <= 0) return [];
    this.state.elapsedMs += dtMs;
    const events: ForgeEvent[] = [];

    // Pause automatic timers during guided onboarding so player learns calmly without rush
    if (this.state.tutorialActive && this.state.tutorialStep > 0) {
      return events;
    }

    // 0. Update Forge Fever countdown
    if (this.state.feverRemainingMs > 0) {
      this.state.feverRemainingMs = Math.max(0, this.state.feverRemainingMs - dtMs);
      if (this.state.feverRemainingMs === 0) {
        events.push({ type: 'fever_ended' });
      }
    }

    // 0b. Cool down Molten ingots on shelves (paused during Forge Fever)
    if (!this.isFeverActive()) {
      for (const shelf of this.state.shelves) {
        if (!shelf.unlocked) continue;
        for (const cell of shelf.cells) {
          if (cell && cell.moltenRemainingMs !== undefined) {
            cell.moltenRemainingMs -= dtMs;
            if (cell.moltenRemainingMs <= 0) {
              delete cell.moltenRemainingMs;
            }
          }
        }
      }
    }

    // 1. Update active hero orders and pending royal offers
    for (let i = 0; i < this.state.heroes.length; i++) {
      const hero = this.state.heroes[i];
      if (!hero) {
        if (this.state.heroRespawnTimersMs[i] > 0) {
          this.state.heroRespawnTimersMs[i] -= dtMs;
          if (this.state.heroRespawnTimersMs[i] <= 0) {
            this.state.heroRespawnTimersMs[i] = 0;
            const spawned = this.spawnOrderForSlot(i, false);
            this.state.heroes[i] = spawned;
            events.push({ type: 'order_spawned', order: spawned });
          }
        }
        continue;
      }

      if (hero.offerState === 'pending_choice') {
        hero.offerDecisionMs -= dtMs;
        if (hero.offerDecisionMs <= 0) {
          this.state.heroes[i] = null;
          this.state.heroRespawnTimersMs[i] = 800;
          events.push({ type: 'royal_declined', orderId: hero.id, slotIndex: i });
        }
        continue;
      }

      // Hero patience freezes during Forge Fever!
      if (!this.isFeverActive()) {
        hero.remainingMs -= dtMs;
      }

      // Auto-hammer clutch protection if patience < 2.5s
      if (hero.remainingMs > 0 && hero.remainingMs <= 2500 && this.state.autoHammerCharges > 0) {
        events.push(...this.useAutoHammer(i, nowMs, true));
        if (this.state.status !== 'playing') return events;
        continue;
      }

      if (hero.remainingMs <= 0) {
        if (this.state.pinnedHeroSlot === i) {
          this.state.pinnedHeroSlot = null;
        }
        this.state.heroes[i] = null;
        this.state.unhappyLeft += 1;
        this.state.heroRespawnTimersMs[i] = HERO_RESPAWN_COOLDOWN_MS;
        events.push({
          type: 'hero_left_angry',
          orderId: hero.id,
          slotIndex: i,
          unhappyLeft: this.state.unhappyLeft
        });
        if (this.state.unhappyLeft >= this.state.maxUnhappy) {
          this.state.status = 'lost';
          this.state.lossReason = 'heroes_left';
          events.push({ type: 'shift_lost', reason: 'heroes_left' });
          return events;
        }
      }
    }

    // 2. Update furnace batch timer
    this.state.furnaceTimerMs -= dtMs;
    if (this.state.furnaceTimerMs <= 0) {
      if (this.countEmptyUnlockedCells() === 0) {
        if (!this.hasAvailableMoves()) {
          this.state.status = 'lost';
          this.state.lossReason = 'board_full';
          events.push({ type: 'shift_lost', reason: 'board_full' });
          return events;
        }
        // Grace retry if player still has direct delivery to free space
        this.state.furnaceTimerMs = 1500;
      } else {
        this.state.furnaceTimerMs = this.state.furnaceIntervalMs;
        events.push(...this.spawnPreviewBatch(false, 0, nowMs));
      }
    }

    return events;
  }
}
