import { describe, expect, it } from 'vitest';
import { SoundManager } from '../src/audio/SoundManager.ts';
import {
  claimAchievement,
  countClaimableAchievements,
  getAchievementCopy,
  getAchievementStatuses
} from '../src/core/achievements.ts';
import {
  createSeededRng,
  getDailyModifierCopy,
  getDailyShiftConfig,
  hashDateKeyToSeed
} from '../src/core/daily.ts';
import { ForgeEngine, MOLTEN_DURATION_MS } from '../src/core/ForgeEngine.ts';
import {
  getRewardedAdCopy,
  getShiftCopy,
  getTierCopy,
  getUiStrings,
  getUpgradeCopy
} from '../src/core/i18n.ts';
import { getShiftConfig } from '../src/core/shifts.ts';
import { TIER_MAP, UPGRADE_DEFINITIONS } from '../src/core/constants.ts';
import {
  buyUpgradeWithBlueprint,
  buyUpgradeWithGold,
  createDefaultSave,
  deserializeSave,
  recordDailyCompletion,
  recordShiftCompletion,
  serializeSave
} from '../src/core/SaveManager.ts';
import {
  PlatformSDK,
  type GamePushLike,
  type PikabuSDKGlobal
} from '../src/sdk/PlatformSDK.ts';

function fixedRng(val = 0.25): () => number {
  return () => val;
}

describe('ForgeEngine — Core Mechanics', () => {
  it('merges 3 identical ingots (3x Медь -> Железо) and completes tutorial order immediately', () => {
    const save = createDefaultSave();
    const engine = new ForgeEngine(1, save, fixedRng(0.1));
    const state = engine.getState();

    expect(state.tutorialActive).toBe(true);
    const copperOnShelf1 = state.shelves[1].cells[0];
    expect(copperOnShelf1?.tier).toBe(1);

    const events = engine.moveIngot(copperOnShelf1!.id, 0, 100);
    const mergeEv = events.find((e) => e.type === 'merge');
    const orderEv = events.find((e) => e.type === 'order_completed');

    expect(mergeEv).toBeDefined();
    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.fromTier : 0).toBe(1);
    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.toTier : 0).toBe(2);
    expect(orderEv).toBeDefined();
    expect(state.ordersCompleted).toBe(1);
    expect(state.shiftGoldEarned).toBeGreaterThanOrEqual(55);
    expect(save.tutorialCompleted).toBe(true);
  });

  it('supports cascade merges on a 5-cell master shelf', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    save.upgrades.shelfExpand = 3; // Shelf 0 has 5 cells
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();

    // Clear orders so merged Tier-2 stays on shelf and cascades with existing 2x Tier-2
    state.heroes = [null, null];
    state.shelves[0].cells = [
      { id: 'c1', tier: 1 },
      { id: 'c2', tier: 1 },
      { id: 'f1', tier: 2 },
      { id: 'f2', tier: 2 },
      null
    ];
    state.shelves[1].cells = [{ id: 'c3', tier: 1 }, null, null, null, null];

    const events = engine.moveIngot('c3', 0, 500);
    const merges = events.filter((e) => e.type === 'merge');

    expect(merges.length).toBe(2);
    expect(state.shelves[0].cells[0]?.tier).toBe(3); // Silver!
    expect(state.comboCount).toBe(2);
  });

  it('escalates chain combos (x1 -> x2 -> x3 -> x5) within 3000ms and resets after > 3000ms', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.1));
    const state = engine.getState();
    state.heroes = [null, null, null];

    // Setup 4 separate pairs on shelves 0..3 and triggers on shelf 4 (unlock via expand)
    save.upgrades.shelfExpand = 1;
    const e2 = new ForgeEngine(3, save, fixedRng(0.1));
    const s2 = e2.getState();
    s2.heroes = [null, null, null];

    s2.shelves[0].cells = [{ id: 'a1', tier: 1 }, { id: 'a2', tier: 1 }, null, null];
    s2.shelves[1].cells = [{ id: 'b1', tier: 1 }, { id: 'b2', tier: 1 }, null, null];
    s2.shelves[2].cells = [{ id: 'c1', tier: 1 }, { id: 'c2', tier: 1 }, null, null];
    s2.shelves[3].cells = [{ id: 'd1', tier: 1 }, { id: 'd2', tier: 1 }, null, null];
    s2.shelves[4].cells = [
      { id: 't1', tier: 1 },
      { id: 't2', tier: 1 },
      { id: 't3', tier: 1 },
      { id: 't4', tier: 1 }
    ];

    const ev1 = e2.moveIngot('t1', 0, 1000);
    expect(ev1.find((e) => e.type === 'merge' && e.multiplier === 1)).toBeDefined();

    const ev2 = e2.moveIngot('t2', 1, 2500);
    expect(ev2.find((e) => e.type === 'merge' && e.multiplier === 2)).toBeDefined();

    const ev3 = e2.moveIngot('t3', 2, 4000);
    expect(ev3.find((e) => e.type === 'merge' && e.multiplier === 3)).toBeDefined();

    const ev4 = e2.moveIngot('t4', 3, 6000);
    expect(ev4.find((e) => e.type === 'merge' && e.multiplier === 5)).toBeDefined();

    // After > 3000ms gap, multiplier drops back to x1
    s2.shelves[0].cells = [{ id: 'x1', tier: 2 }, { id: 'x2', tier: 2 }, null, null];
    s2.shelves[4].cells = [{ id: 'x3', tier: 2 }, null, null, null];
    const ev5 = e2.moveIngot('x3', 0, 9500);
    expect(ev5.find((e) => e.type === 'merge' && e.multiplier === 1)).toBeDefined();
  });

  it('supports direct shelf-to-hero delivery and Royal Order accept/decline with Blueprint reward', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();

    // Inject a pending Royal Order in slot 0
    state.heroes[0] = {
      id: 'royal_1',
      slotIndex: 0,
      archetype: 'royal_envoy',
      heroName: 'Вестник Двора',
      tier: 3,
      itemName: 'Серебряный щит',
      rewardGold: 253,
      rewardBlueprint: true,
      isRoyal: true,
      maxMs: 30000,
      remainingMs: 30000,
      offerState: 'pending_choice',
      offerDecisionMs: 10000
    };

    // Declining does NOT count as unhappy hero
    const decl = engine.declineRoyalOrder(0);
    expect(decl.some((e) => e.type === 'royal_declined')).toBe(true);
    expect(state.unhappyLeft).toBe(0);

    // Put another Royal Order and accept it, then deliver tier 3 directly
    state.heroes[0] = {
      id: 'royal_2',
      slotIndex: 0,
      archetype: 'royal_envoy',
      heroName: 'Королевский гонец',
      tier: 3,
      itemName: 'Серебряный щит',
      rewardGold: 253,
      rewardBlueprint: true,
      isRoyal: true,
      maxMs: 30000,
      remainingMs: 30000,
      offerState: 'pending_choice',
      offerDecisionMs: 10000
    };
    engine.acceptRoyalOrder(0);
    expect(state.heroes[0]?.offerState).toBe('active');

    state.shelves[0].cells[0] = { id: 'silv_1', tier: 3 };
    const deliv = engine.deliverIngotToHero('silv_1', 0, 1000);
    expect(deliv.some((e) => e.type === 'order_completed' && e.blueprintEarned)).toBe(true);
    expect(state.shiftBlueprintsEarned).toBe(1);
    expect(state.ordersCompleted).toBe(1);
  });

  it('triggers board_full loss when all unlocked cells are full and no moves/orders match', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();

    // Heroes want Tier 5 (none on board)
    state.heroes = [
      {
        id: 'h0',
        slotIndex: 0,
        archetype: 'knight',
        heroName: 'Рыцарь',
        tier: 5,
        itemName: 'Мифриловый доспех',
        rewardGold: 500,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 60000,
        remainingMs: 60000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null
    ];

    // Fill shelves 0..2 with non-merging pairs and leave 1 empty cell on shelf 3; move last ingot into it
    state.shelves[0].cells = [
      { id: 's0a', tier: 1 },
      { id: 's0b', tier: 1 },
      { id: 's0c', tier: 2 },
      { id: 's0d', tier: 2 }
    ];
    state.shelves[1].cells = [
      { id: 's1a', tier: 1 },
      { id: 's1b', tier: 1 },
      { id: 's1c', tier: 2 },
      { id: 's1d', tier: 2 }
    ];
    state.shelves[2].cells = [
      { id: 's2a', tier: 3 },
      { id: 's2b', tier: 3 },
      { id: 's2c', tier: 4 },
      { id: 's2d', tier: 4 }
    ];
    state.shelves[3].cells = [
      { id: 's3a', tier: 3 },
      { id: 's3b', tier: 3 },
      { id: 's3c', tier: 4 },
      null
    ];
    // Move s2d onto shelf 3's last cell? No, shelf 3 has two 3s and one 4 -> moving s2d (tier 4) wouldn't make 3 of a kind.
    // Wait: let's add a temporary ingot on shelf 2? No, shelf 2 has 4. If shelf 3 has 3,3,4,null and shelf 2 has 3,3,4,1 -> moving 1 leaves space on shelf 2!
    // To truly fill all 16 cells, trigger a furnace batch when 15 cells are filled and 1 empty cell gets filled by batch of 1!
    state.previewQueue = [1];
    state.furnaceTimerMs = 50;
    const events = engine.tick(100, 100);

    expect(state.status).toBe('lost');
    expect(state.lossReason).toBe('board_full');
    expect(events.some((e) => e.type === 'shift_lost' && e.reason === 'board_full')).toBe(true);
  });

  it('triggers heroes_left loss when 3 unhappy heroes run out of patience', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.1));
    const state = engine.getState();

    // Ensure no auto-hammer saves them
    state.autoHammerCharges = 0;

    for (let i = 0; i < 3; i++) {
      state.heroes[i]!.remainingMs = 500;
    }

    const events = engine.tick(600, 600);
    expect(state.unhappyLeft).toBe(3);
    expect(state.status).toBe('lost');
    expect(state.lossReason).toBe('heroes_left');
    expect(events.some((e) => e.type === 'shift_lost' && e.reason === 'heroes_left')).toBe(true);
  });

  it('supports Magnet auto-sort, Auto-Hammer, Temp Shelf, and Workshop upgrades + Cloud Save', async () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    save.gold = 300;
    save.blueprints = 1;

    expect(buyUpgradeWithGold(save, 'magnet')).toBe(true); // -80 gold -> 220
    expect(buyUpgradeWithGold(save, 'autoHammer')).toBe(true); // -110 gold -> 110
    expect(buyUpgradeWithBlueprint(save, 'shelfExpand')).toBe(true); // -1 blueprint
    expect(save.gold).toBe(110);
    expect(save.blueprints).toBe(0);
    expect(save.upgrades.magnet).toBe(1);
    expect(save.upgrades.autoHammer).toBe(1);
    expect(save.upgrades.shelfExpand).toBe(1);

    const engine = new ForgeEngine(3, save, fixedRng(0.1));
    const state = engine.getState();

    // Temp shelf unlock
    const tempEv = engine.unlockTempShelf();
    expect(tempEv.some((e) => e.type === 'temp_shelf_unlocked')).toBe(true);
    expect(state.shelves.length).toBe(7);

    // Scatter 3x Tier-1 ingots across shelves and run Magnet
    for (const s of state.shelves) {
      s.cells.fill(null);
    }
    state.shelves[0].cells[0] = { id: 'm1', tier: 1 };
    state.shelves[2].cells[0] = { id: 'm2', tier: 1 };
    state.shelves[4].cells[0] = { id: 'm3', tier: 1 };

    const magEv = engine.magnetSort(200);
    expect(magEv.some((e) => e.type === 'magnet_sorted')).toBe(true);
    expect(magEv.some((e) => e.type === 'merge')).toBe(true);

    // Auto-hammer finishes an active hero order
    const beforeOrders = state.ordersCompleted;
    const hamEv = engine.useAutoHammer(undefined, 300);
    expect(hamEv.some((e) => e.type === 'auto_hammer')).toBe(true);
    expect(state.ordersCompleted).toBe(beforeOrders + 1);

    // Record Shift 10 completion -> unlocks Endless Mode (11+)
    recordShiftCompletion(save, 10, 500, 1, 10, true);
    expect(save.campaignCompleted).toBe(true);
    expect(save.currentShift).toBe(11);
    expect(save.gold).toBe(1110);

    // Serialization + SDK load/save roundtrip
    const json = serializeSave(save);
    const restored = deserializeSave(json);
    expect(restored).toEqual(save);

    const sdk = new PlatformSDK();
    await sdk.init();
    await sdk.saveProgress(save);
    const loaded = await sdk.loadProgress();
    expect(loaded.gold).toBe(1110);
    expect(loaded.campaignCompleted).toBe(true);
  });

  it('awards Hot Shelf bonus gold, rotates hotShelfId, and grants first-time tier discovery bonus', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.25));
    const state = engine.getState();

    state.heroes = [null, null];
    expect(state.hotShelfId).toBe(0);

    state.shelves[0].cells = [{ id: 'h1', tier: 1 }, { id: 'h2', tier: 1 }, null, null];
    state.shelves[1].cells = [{ id: 'h3', tier: 1 }, null, null, null];

    const evs = engine.moveIngot('h3', 0, 100);
    const mergeEv = evs.find((e) => e.type === 'merge');
    const discEv = evs.find((e) => e.type === 'tier_discovered');

    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.hotBonus : false).toBe(true);
    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.bonusGold : 0).toBe(25); // 5*2 + 15 hot
    expect(discEv && discEv.type === 'tier_discovered' ? discEv.tier : 0).toBe(2);
    expect(save.discoveredTiers).toContain(2);
    expect(state.hotShelfId).not.toBe(0);
    expect(state.shiftGoldEarned).toBe(50); // 25 merge+hot + 25 discovery
  });

  it('supports 1-tap deliverMatchingToHero (preferring lone ingots over pairs)', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();

    state.heroes = [
      {
        id: 'o0',
        slotIndex: 0,
        archetype: 'knight',
        heroName: 'Рыцарь',
        tier: 2,
        itemName: 'Железный меч',
        rewardGold: 55,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 50000,
        remainingMs: 50000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null
    ];

    // Shelf 0 has a pair of Tier 2; Shelf 2 has a lone Tier 2
    state.shelves[0].cells = [{ id: 'pair1', tier: 2 }, { id: 'pair2', tier: 2 }, null, null];
    state.shelves[2].cells = [{ id: 'lone1', tier: 2 }, null, null, null];

    expect(engine.canQuickDeliverToHero(0)).toBe(true);
    const evs = engine.deliverMatchingToHero(0, 100);
    expect(evs.some((e) => e.type === 'order_completed')).toBe(true);
    // Pair on shelf 0 should stay intact; lone ingot on shelf 2 was consumed!
    expect(state.shelves[0].cells[0]?.id).toBe('pair1');
    expect(state.shelves[0].cells[1]?.id).toBe('pair2');
    expect(state.shelves[2].cells[0]).toBeNull();
  });

  it('holds lower-tier merged ingots on shelf when a higher-tier Hero is pinned', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.1));
    const state = engine.getState();

    // Slot 0 wants Tier 2, Slot 1 wants Tier 3 (Royal) -> pin Slot 1!
    state.heroes = [
      {
        id: 'low',
        slotIndex: 0,
        archetype: 'knight',
        heroName: 'Рыцарь',
        tier: 2,
        itemName: 'Железный меч',
        rewardGold: 55,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 50000,
        remainingMs: 50000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      {
        id: 'high',
        slotIndex: 1,
        archetype: 'royal_envoy',
        heroName: 'Гонец',
        tier: 3,
        itemName: 'Серебряный щит',
        rewardGold: 253,
        rewardBlueprint: true,
        isRoyal: true,
        maxMs: 40000,
        remainingMs: 40000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null
    ];

    expect(engine.togglePinHero(1)).toBe(true);
    expect(state.pinnedHeroSlot).toBe(1);

    state.shelves[0].cells = [{ id: 'c1', tier: 1 }, { id: 'c2', tier: 1 }, null, null];
    state.shelves[1].cells = [{ id: 'c3', tier: 1 }, null, null, null];

    const evs = engine.moveIngot('c3', 0, 200);
    // Tier 2 stays on shelf 0 instead of auto-completing unpinned Slot 0!
    expect(evs.some((e) => e.type === 'order_completed')).toBe(false);
    expect(state.shelves[0].cells[0]?.tier).toBe(2);
    expect(state.heroes[0]).not.toBeNull();
  });

  it('persists 1-3 star ratings for completed campaign shifts', () => {
    const save = createDefaultSave();
    recordShiftCompletion(save, 1, 100, 0, 3, false, 1); // 1 unhappy -> 2 stars
    expect(save.shiftStars[1]).toBe(2);

    recordShiftCompletion(save, 1, 120, 0, 3, false, 0); // 0 unhappy -> upgrades to 3 stars
    expect(save.shiftStars[1]).toBe(3);

    const restored = deserializeSave(serializeSave(save));
    expect(restored.shiftStars[1]).toBe(3);
  });

  it('activates Forge Fever at 100% charge, freezes hero timers, and doubles order gold', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.1));
    const state = engine.getState();

    state.heroes = [
      {
        id: 'f_hero',
        slotIndex: 0,
        archetype: 'knight',
        heroName: 'Рыцарь',
        tier: 3,
        itemName: 'Серебряный щит',
        rewardGold: 115,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 60000,
        remainingMs: 30000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null,
      null
    ];

    state.feverCharge = 80;
    state.shelves[0].cells = [{ id: 'fv1', tier: 1 }, { id: 'fv2', tier: 1 }, null, null];
    state.shelves[1].cells = [{ id: 'fv3', tier: 1 }, null, null, null];

    const evs = engine.moveIngot('fv3', 0, 100);
    expect(evs.some((e) => e.type === 'fever_started')).toBe(true);
    expect(engine.isFeverActive()).toBe(true);

    // Tick 4 seconds: hero patience MUST remain frozen at 30000ms during Fever!
    engine.tick(4000, 4100);
    expect(state.heroes[0]?.remainingMs).toBe(30000);

    // Deliver Tier-3 during Fever -> x2 gold (230 instead of 115)
    state.shelves[2].cells = [{ id: 'silv_fv', tier: 3 }, null, null, null];
    const delEvs = engine.deliverIngotToHero('silv_fv', 0, 4200);
    const ord = delEvs.find((e) => e.type === 'order_completed');
    expect(ord && ord.type === 'order_completed' ? ord.goldEarned : 0).toBe(230);
  });

  it('completes Shift Contract bonus and detects passive merge hints', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();
    state.heroes = [null, null];

    // Passive hint: shelf 0 has 2x Iron, shelf 1 has 1x Iron -> shelf 0 highlighted!
    state.shelves[0].cells = [{ id: 'p1', tier: 2 }, { id: 'p2', tier: 2 }, null, null];
    state.shelves[1].cells = [{ id: 'p3', tier: 2 }, null, null, null];
    state.shelves[2].cells = [null, null, null, null];
    state.shelves[3].cells = [null, null, null, null];

    expect(engine.getPassiveMergeShelfIds()).toEqual([0]);

    // Merging 3x Iron -> Silver (tier 3) completes Shift 2 contract (+45 gold)
    const evs = engine.moveIngot('p3', 0, 500);
    expect(evs.some((e) => e.type === 'contract_completed')).toBe(true);
    expect(state.contract?.completed).toBe(true);
  });

  it('supports Second Chance rescue on both board_full and heroes_left losses', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.1));
    const state = engine.getState();

    // Force board_full loss
    state.heroes = [null, null];
    for (let s = 0; s < 4; s++) {
      state.shelves[s].cells = [
        { id: `f_${s}_0`, tier: 1 },
        { id: `f_${s}_1`, tier: 1 },
        { id: `f_${s}_2`, tier: 2 },
        { id: `f_${s}_3`, tier: 2 }
      ];
    }
    state.status = 'lost';
    state.lossReason = 'board_full';

    const rescueEvs = engine.useSecondChance();
    expect(rescueEvs.some((e) => e.type === 'second_chance_used' && e.clearedCount === 4)).toBe(true);
    expect(state.status).toBe('playing');
    expect(engine.countEmptyUnlockedCells()).toBe(4);
    expect(state.secondChanceUsed).toBe(true);
    // Cannot use Second Chance twice in the same shift
    state.status = 'lost';
    expect(engine.useSecondChance()).toEqual([]);
  });

  it('guides new players through the 3-step onboarding (merge -> quick deliver -> new batch)', () => {
    const save = createDefaultSave();
    const engine = new ForgeEngine(1, save, fixedRng(0.1));
    const state = engine.getState();

    // Step 1: clean board with ONLY 3 copper ingots (no distracting ready Iron!)
    expect(state.tutorialStep).toBe(1);
    expect(engine.canQuickDeliverToHero(1)).toBe(false);

    // Move 3rd copper onto Shelf 0 -> Step 2 spawns ready Iron on Shelf 2
    const c3 = state.shelves[1].cells[0]!;
    engine.moveIngot(c3.id, 0, 100);
    expect(state.tutorialStep).toBe(2);
    expect(engine.canQuickDeliverToHero(1)).toBe(true);

    // Step 2: 1-tap deliver Iron to Hero 1 -> Step 3 teaches "Новая партия"
    engine.deliverMatchingToHero(1, 200);
    expect(state.tutorialStep).toBe(3);

    // Step 3: click "Новая партия" -> completes onboarding & activates Hot Shelf!
    engine.triggerNewBatch(300);
    expect(state.tutorialStep).toBe(0);
    expect(state.tutorialActive).toBe(false);
    expect(state.hotShelfId).not.toBeNull();
  });
});

describe('Smart Furnace Director & Shift 1-10 Balance', () => {
  it('boosts spawn weight for tiers sitting at 2/3 on shelves (Pair-Assist)', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(4, save, fixedRng(0.5));
    const state = engine.getState();

    // Clear board and heroes to measure baseline weights cleanly
    state.heroes = [null, null, null];
    for (const shelf of state.shelves) {
      shelf.cells.fill(null);
    }
    const baseWeights = engine.getSmartFurnaceWeights();

    // Place a waiting pair of Silver (tier 3) on shelf 0
    state.shelves[0].cells[0] = { id: 'sv1', tier: 3 };
    state.shelves[0].cells[1] = { id: 'sv2', tier: 3 };
    const boostedWeights = engine.getSmartFurnaceWeights();

    expect(boostedWeights[2]).toBeGreaterThanOrEqual(baseWeights[2] + 28);
    expect(engine.isTierCompletingBoardPair(3)).toBe(true);
    expect(engine.isTierCompletingBoardPair(2)).toBe(false);
  });

  it('favors direct ingredient tier (T-1) for active Hero orders, with higher boost for Royal/Pinned orders', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(4, save, fixedRng(0.5));
    const state = engine.getState();

    state.heroes = [null, null, null];
    for (const shelf of state.shelves) {
      shelf.cells.fill(null);
    }
    const idleWeights = engine.getSmartFurnaceWeights();

    // Active regular Hero wants Gold (tier 4) -> direct ingredient is Silver (tier 3)
    state.heroes[0] = {
      id: 'ord_gold',
      slotIndex: 0,
      archetype: 'knight',
      heroName: 'Рыцарь',
      tier: 4,
      itemName: 'Золотая корона',
      rewardGold: 240,
      rewardBlueprint: false,
      isRoyal: false,
      maxMs: 70000,
      remainingMs: 70000,
      offerState: 'active',
      offerDecisionMs: 0
    };
    const regularOrderWeights = engine.getSmartFurnaceWeights();
    expect(regularOrderWeights[2]).toBeGreaterThan(idleWeights[2]);

    // Pinning that hero amplifies ingredient priority even further
    engine.togglePinHero(0);
    const pinnedOrderWeights = engine.getSmartFurnaceWeights();
    expect(pinnedOrderWeights[2]).toBeGreaterThan(regularOrderWeights[2]);
  });

  it('guarantees a pair-completing mercy ingot in preview queue when board has <= 3 empty cells', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(4, save, fixedRng(0.01));
    const state = engine.getState();

    // Active hero wants Silver (tier 3), so waiting pair of Iron (tier 2) is top rescue priority
    state.heroes = [
      {
        id: 'h_silver',
        slotIndex: 0,
        archetype: 'mage',
        heroName: 'Маг',
        tier: 3,
        itemName: 'Серебряный щит',
        rewardGold: 115,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 60000,
        remainingMs: 60000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null,
      null
    ];

    // Fill 13 of 16 cells (leaving 3 empty cells), including 2x Iron (tier 2) waiting pair
    state.shelves[0].cells = [
      { id: 'c1', tier: 1 },
      { id: 'c2', tier: 1 },
      { id: 'c3', tier: 1 }, // 3x copper -> mod 3 == 0 (not waiting)
      { id: 'i1', tier: 2 }
    ];
    state.shelves[1].cells = [
      { id: 'i2', tier: 2 }, // 2x iron -> waiting pair!
      { id: 's1', tier: 3 },
      { id: 'g1', tier: 4 },
      { id: 'c4', tier: 1 }
    ];
    state.shelves[2].cells = [
      { id: 'g2', tier: 4 }, // 2x gold -> also waiting pair, but Iron directly closes Hero's Silver order!
      { id: 'c5', tier: 1 },
      { id: 'c6', tier: 1 }, // 6x copper -> mod 3 == 0
      { id: 'c7', tier: 1 } // 7x copper -> mod 3 == 1
    ];
    state.shelves[3].cells = [
      { id: 'c8', tier: 1 }, // 8x copper -> wait, make it 1 empty? Let's keep copper at 6 and add 1 tier 3
      null,
      null,
      null
    ];
    // Adjust shelf 2 & 3 so copper = 6 (not a waiting pair), iron = 2 (waiting pair!), gold = 2 (waiting pair!)
    state.shelves[2].cells[3] = { id: 's2', tier: 3 };
    state.shelves[3].cells[0] = { id: 's3', tier: 3 }; // 3x silver (mod 3 == 0)

    expect(engine.countEmptyUnlockedCells()).toBe(3);

    // Trigger batch with a tiny 1-item queue so 2 empty cells remain -> next previewQueue triggers mercy!
    state.previewQueue = [1];
    engine.triggerNewBatch(100);
    expect(state.previewQueue[0]).toBe(2); // Iron (tier 2) prioritized to complete pair & close Silver order!
  });

  it('seeds a ready opening pair on non-tutorial shifts and maintains sane Shift 1-10 economy curve', () => {
    const save = createDefaultSave();
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(2, save, fixedRng(0.2));
    const state = engine.getState();

    // At least one tier should have >= 2 ingots on the initial Shift 2 board for instant < 3s tactics
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const s of state.shelves) {
      if (!s.unlocked) continue;
      for (const c of s.cells) {
        if (c) counts[c.tier] += 1;
      }
    }
    expect(Math.max(...Object.values(counts))).toBeGreaterThanOrEqual(2);

    // Validate Shift 1..10 monotonic targets, weight sums == 100, and affordable Shift 1 upgrades
    let prevOrders = 0;
    for (let n = 1; n <= 10; n++) {
      const cfg = getShiftConfig(n);
      expect(cfg.targetOrders).toBeGreaterThanOrEqual(prevOrders);
      prevOrders = cfg.targetOrders;
      const weightSum = cfg.tierWeights.reduce((a, b) => a + b, 0);
      expect(weightSum).toBe(100);
    }

    // Shift 1 base orders payout alone (3x Tier 2) should easily exceed cheapest Workshop Lv1 upgrades
    const shift1BaseOrdersGold = getShiftConfig(1).targetOrders * TIER_MAP[2].baseGold;
    const cheapestUpgrade = Math.min(...UPGRADE_DEFINITIONS.map((u) => u.costs[0]));
    expect(shift1BaseOrdersGold).toBeGreaterThanOrEqual(cheapestUpgrade * 2);
  });
});

describe('RU/EN Localization & Forge Ambience Audio', () => {
  it('provides complete RU and EN copy for all tiers, upgrades, shifts, ads, and UI strings', () => {
    for (const lang of ['ru', 'en'] as const) {
      const ui = getUiStrings(lang);
      expect(ui.workshopTitle.length).toBeGreaterThan(3);
      expect(ui.helpCards.length).toBe(4);
      expect(ui.tutorialHeader[1]).toBeTruthy();
      expect(ui.tutorialBody[3]).toBeTruthy();

      for (const tier of [1, 2, 3, 4, 5] as const) {
        const tCopy = getTierCopy(tier, lang);
        expect(tCopy.name.length).toBeGreaterThan(2);
        expect(tCopy.orderItem.length).toBeGreaterThan(4);
      }

      for (const upg of UPGRADE_DEFINITIONS) {
        const uCopy = getUpgradeCopy(upg.key, lang);
        expect(uCopy.title.length).toBeGreaterThan(2);
        expect(uCopy.description.length).toBeGreaterThan(10);
      }

      for (let s = 1; s <= 12; s++) {
        const sCopy = getShiftCopy(s, lang);
        expect(sCopy.title.length).toBeGreaterThan(4);
        expect(sCopy.subtitle.length).toBeGreaterThan(4);
      }

      for (const p of ['temp_shelf', 'magnet_sort', 'double_shift_reward', 'second_chance'] as const) {
        const ad = getRewardedAdCopy(p, lang);
        expect(ad.title.length).toBeGreaterThan(4);
        expect(ad.claim.length).toBeGreaterThan(3);
      }
    }

    // Verify EN strings do not leak Russian characters
    expect(getUiStrings('en').furnaceMoreIngots).toContain('More Ingots');
    expect(getTierCopy(2, 'en').orderItem).toBe('Iron Sword');
    expect(getShiftCopy(5, 'en').title).toContain('SIEGE');
  });

  it('tracks independent SFX and Forge Ambience mute states + persists ambienceMuted in SaveData', () => {
    const sm = new SoundManager(false, false);
    expect(sm.isMuted()).toBe(false);
    expect(sm.isAmbienceMuted()).toBe(false);
    expect(sm.isAmbienceActive()).toBe(true);

    // Muting ambience alone leaves SFX enabled
    sm.setAmbienceMuted(true);
    expect(sm.isMuted()).toBe(false);
    expect(sm.isAmbienceMuted()).toBe(true);
    expect(sm.isAmbienceActive()).toBe(false);

    // Re-enabling ambience & testing SDK ad pause
    sm.setAmbienceMuted(false);
    expect(sm.isAmbienceActive()).toBe(true);
    sm.setSdkPaused(true);
    expect(sm.isAmbienceActive()).toBe(false);
    sm.setSdkPaused(false);
    expect(sm.isAmbienceActive()).toBe(true);

    // Master mute disables ambience too
    sm.setUserMuted(true);
    expect(sm.isAmbienceActive()).toBe(false);
    sm.dispose();

    // Persistence roundtrip in SaveManager
    const save = createDefaultSave('en');
    save.ambienceMuted = true;
    const restored = deserializeSave(serializeSave(save));
    expect(restored.lang).toBe('en');
    expect(restored.ambienceMuted).toBe(true);
  });
});

describe('Achievements / Trophies System', () => {
  it('unlocks, counts, claims rewards once, and persists claimedAchievements safely', () => {
    const save = createDefaultSave('ru');
    expect(countClaimableAchievements(save)).toBe(0);

    // Unlock 3 achievements: 10 orders, x5 combo (also unlocks x3!), perfect shift, and Mithril
    save.stats.totalOrders = 12;
    save.stats.bestCombo = 5;
    save.shiftStars[1] = 3;
    save.discoveredTiers.push(5);

    expect(countClaimableAchievements(save)).toBe(5);

    // Claim combo_5 (+150 gold, +1 blueprint)
    const firstClaim = claimAchievement(save, 'combo_5');
    expect(firstClaim).toEqual({ claimed: true, rewardGold: 150, rewardBlueprints: 1 });
    expect(save.gold).toBe(150);
    expect(save.blueprints).toBe(1);
    expect(countClaimableAchievements(save)).toBe(4);

    // Cannot claim twice
    const secondClaim = claimAchievement(save, 'combo_5');
    expect(secondClaim.claimed).toBe(false);
    expect(save.gold).toBe(150);

    // Cannot claim locked veteran_50 yet
    expect(claimAchievement(save, 'veteran_50').claimed).toBe(false);

    // Verify RU & EN copy and SaveManager serialization/sanitization
    for (const st of getAchievementStatuses(save)) {
      expect(getAchievementCopy(st.def, 'ru').title.length).toBeGreaterThan(3);
      expect(getAchievementCopy(st.def, 'en').title.length).toBeGreaterThan(3);
    }

    const raw = JSON.parse(serializeSave(save));
    raw.claimedAchievements.push('invalid_fake_id');
    const restored = deserializeSave(JSON.stringify(raw));
    expect(restored.claimedAchievements).toEqual(['combo_5']);
  });
});

describe('Daily Challenge (Смена дня)', () => {
  it('generates identical deterministic boards, heroes, and queues for the same calendar date', () => {
    const dateKey = '2026-12-14';
    const saveA = createDefaultSave('ru');
    const saveB = createDefaultSave('ru');

    const cfgA = getDailyShiftConfig(dateKey);
    const cfgB = getDailyShiftConfig(dateKey);
    const engA = new ForgeEngine(cfgA, saveA, createSeededRng(hashDateKeyToSeed(dateKey)));
    const engB = new ForgeEngine(cfgB, saveB, createSeededRng(hashDateKeyToSeed(dateKey)));

    expect(cfgA.isDaily).toBe(true);
    expect(cfgA.tierWeights.reduce((a, b) => a + b, 0)).toBe(100);
    expect(engA.getState().tutorialActive).toBe(false);
    expect(engA.getState().previewQueue).toEqual(engB.getState().previewQueue);
    expect(engA.getState().heroes.map((h) => h?.tier)).toEqual(
      engB.getState().heroes.map((h) => h?.tier)
    );
    expect(engA.getState().shelves[0].cells.map((c) => c?.tier ?? null)).toEqual(
      engB.getState().shelves[0].cells.map((c) => c?.tier ?? null)
    );

    expect(getDailyModifierCopy(dateKey, 'ru').title.length).toBeGreaterThan(3);
    expect(getDailyModifierCopy(dateKey, 'en').title.length).toBeGreaterThan(3);
  });

  it('grants Daily bonus once per day, increments consecutive streaks, and preserves campaign shift', () => {
    const save = createDefaultSave('ru');
    save.currentShift = 3;

    // Day 1 first clear -> +250 bonus gold, +1 blueprint, streak = 1
    const r1 = recordDailyCompletion(save, '2026-12-14', 120, 0, 6, 3);
    expect(r1).toEqual({
      dailyBonusGold: 250,
      dailyBonusBlueprints: 1,
      streak: 1,
      firstClearToday: true
    });
    expect(save.gold).toBe(370); // 120 shift + 250 bonus
    expect(save.blueprints).toBe(1);
    expect(save.currentShift).toBe(3); // Campaign progress untouched!

    // Replay same day -> no duplicate daily bonus, keeps normal shift gold
    const r1Replay = recordDailyCompletion(save, '2026-12-14', 100, 0, 6, 2);
    expect(r1Replay.firstClearToday).toBe(false);
    expect(r1Replay.dailyBonusGold).toBe(0);
    expect(save.gold).toBe(470);
    expect(save.blueprints).toBe(1);

    // Consecutive Day 2 -> streak = 2, +275 bonus gold (+25 streak bonus), +1 blueprint
    const r2 = recordDailyCompletion(save, '2026-12-15', 100, 0, 6, 2);
    expect(r2).toEqual({
      dailyBonusGold: 275,
      dailyBonusBlueprints: 1,
      streak: 2,
      firstClearToday: true
    });
    expect(save.dailyStreak).toBe(2);
    expect(save.dailyCompletedCount).toBe(2);

    // Skipped days -> streak resets to 1
    const rGap = recordDailyCompletion(save, '2026-12-20', 80, 0, 6, 2);
    expect(rGap.streak).toBe(1);
    expect(rGap.dailyBonusGold).toBe(250);

    // Serialization roundtrip
    const restored = deserializeSave(serializeSave(save));
    expect(restored.lastDailyCompletedDate).toBe('2026-12-20');
    expect(restored.dailyStreak).toBe(1);
    expect(restored.dailyCompletedCount).toBe(3);
  });
});

describe('Molten Ingots (Раскалённые слитки)', () => {
  it('doubles merge gold, accelerates Forge Fever by +20, and boosts auto-closed order gold by +30%', () => {
    const save = createDefaultSave('ru');
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.5));
    const state = engine.getState();

    state.hotShelfId = 3; // keep shelf 0 non-hot for exact math
    state.feverCharge = 0;
    state.heroes = [
      {
        id: 'm_ord',
        slotIndex: 0,
        archetype: 'knight',
        heroName: 'Рыцарь',
        tier: 2,
        itemName: 'Железный меч',
        rewardGold: 100,
        rewardBlueprint: false,
        isRoyal: false,
        maxMs: 60000,
        remainingMs: 60000,
        offerState: 'active',
        offerDecisionMs: 0
      },
      null,
      null
    ];

    state.shelves[0].cells = [
      { id: 'ml1', tier: 1, moltenRemainingMs: MOLTEN_DURATION_MS },
      { id: 'ml2', tier: 1 },
      null,
      null
    ];
    state.shelves[1].cells = [{ id: 'ml3', tier: 1 }, null, null, null];

    const evs = engine.moveIngot('ml3', 0, 200);
    const mergeEv = evs.find((e) => e.type === 'merge');
    const ordEv = evs.find((e) => e.type === 'order_completed');

    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.moltenBonus : false).toBe(true);
    // Normal tier 1->2 merge gold is 5*2 = 10 -> Molten doubles it to 20
    expect(mergeEv && mergeEv.type === 'merge' ? mergeEv.bonusGold : 0).toBe(20);
    // Normal 1st-merge fever charge is 22 -> Molten adds +20 = 42
    expect(state.feverCharge).toBe(42);
    // Order 100 * 1.3 = 130
    expect(ordEv && ordEv.type === 'order_completed' ? ordEv.goldEarned : 0).toBe(130);
    expect(ordEv && ordEv.type === 'order_completed' ? ordEv.moltenBonus : false).toBe(true);
  });

  it('spawns Molten ingots on Shift 3+ batches, grants +30% on direct delivery, and cools peacefully', () => {
    const save = createDefaultSave('ru');
    save.tutorialCompleted = true;
    const engine = new ForgeEngine(3, save, fixedRng(0.05)); // < 0.14 molten chance!
    const state = engine.getState();

    // Clear shelves and spawn a batch -> newly spawned ingots should arrive Molten
    for (const s of state.shelves) s.cells.fill(null);
    state.heroes = [null, null, null];
    state.previewQueue = [2];
    engine.triggerNewBatch(100);

    const spawned = state.shelves[0].cells[0]!;
    expect(spawned.tier).toBe(2);
    expect(spawned.moltenRemainingMs).toBe(MOLTEN_DURATION_MS);

    // Tick half duration -> still molten; tick remainder -> cools cleanly to normal ingot
    engine.tick(MOLTEN_DURATION_MS / 2, 100 + MOLTEN_DURATION_MS / 2);
    expect(spawned.moltenRemainingMs).toBe(MOLTEN_DURATION_MS / 2);
    engine.tick(MOLTEN_DURATION_MS / 2 + 100, 200 + MOLTEN_DURATION_MS);
    expect(spawned.moltenRemainingMs).toBeUndefined();
    expect(state.status).toBe('playing');

    // Direct delivery of a fresh Molten ingot grants +30% gold
    state.heroes[0] = {
      id: 'dir_m',
      slotIndex: 0,
      archetype: 'mage',
      heroName: 'Маг',
      tier: 3,
      itemName: 'Серебряный щит',
      rewardGold: 100,
      rewardBlueprint: false,
      isRoyal: false,
      maxMs: 60000,
      remainingMs: 60000,
      offerState: 'active',
      offerDecisionMs: 0
    };
    state.shelves[1].cells[0] = { id: 'hot_s', tier: 3, moltenRemainingMs: 5000 };
    const delEvs = engine.deliverIngotToHero('hot_s', 0, 50000);
    const ord = delEvs.find((e) => e.type === 'order_completed');
    expect(ord && ord.type === 'order_completed' ? ord.goldEarned : 0).toBe(130);
    expect(ord && ord.type === 'order_completed' ? ord.moltenBonus : false).toBe(true);
  });
});

describe('PlatformSDK — GamePush Bridge & Mock Fallback', () => {
  it('ranks player Endless score in mock Guild Leaderboard and skips interstitial in mock mode', async () => {
    const sdk = new PlatformSDK(null);
    expect(sdk.isMock).toBe(true);
    await sdk.init();

    const save = createDefaultSave('ru');
    save.bestEndlessOrders = 25;
    save.bestEndlessGold = 8100;

    const board = await sdk.fetchEndlessLeaderboard(save, 'ru');
    expect(board.length).toBe(6);
    expect(board[1].isPlayer).toBe(true); // 25 orders ranks #2 right behind Master Thorvald (28)
    expect(board[1].orders).toBe(25);

    expect(await sdk.showInterstitialBetweenShifts(100_000)).toBe(false);
    expect(await sdk.openNativeLeaderboard()).toBe(false);
  });

  it('connects to window.gp cloud save, leaderboard, pause events, and 90s interstitial cooldown', async () => {
    const store = new Map<string, unknown>();
    const events = new Map<string, (() => void)[]>();
    let syncCalls = 0;
    let fullscreenCalls = 0;
    let publishedRecord: Record<string, number> | null = null;

    const mockGp: GamePushLike = {
      language: 'en',
      on: (ev, cb) => {
        const list = events.get(ev) ?? [];
        list.push(() => cb());
        events.set(ev, list);
      },
      player: {
        ready: Promise.resolve(),
        get: (k) => store.get(k),
        set: (k, v) => {
          store.set(k, v);
        },
        sync: async () => {
          syncCalls += 1;
        }
      },
      ads: {
        showFullscreen: async () => {
          fullscreenCalls += 1;
          return true;
        },
        showRewardedVideo: async () => true
      },
      leaderboard: {
        publishRecord: async (opts) => {
          publishedRecord = opts.record;
        },
        open: async () => true
      }
    };

    const sdk = new PlatformSDK(mockGp);
    expect(sdk.isMock).toBe(false);
    expect(sdk.getLanguage()).toBe('en');

    const pauseLog: boolean[] = [];
    sdk.onAudioPause((p) => pauseLog.push(p));
    await sdk.init();

    // Native pause/resume events forward to audio pause listeners
    events.get('pause')?.forEach((fn) => fn());
    events.get('resume')?.forEach((fn) => fn());
    expect(pauseLog).toEqual([true, false]);

    // Cloud save roundtrip via gp.player
    const save = createDefaultSave('en');
    save.gold = 777;
    await sdk.saveProgress(save);
    expect(syncCalls).toBe(1);
    const loaded = await sdk.loadProgress();
    expect(loaded.gold).toBe(777);

    // Leaderboard publish + native open
    await sdk.submitEndlessScore(19, 5200);
    expect(publishedRecord).toEqual({ score: 19, orders: 19, gold: 5200 });
    expect(await sdk.openNativeLeaderboard()).toBe(true);

    // Interstitial honors 90s cooldown
    expect(await sdk.showInterstitialBetweenShifts(100_000)).toBe(true);
    expect(await sdk.showInterstitialBetweenShifts(120_000)).toBe(false); // within 90s cooldown
    expect(await sdk.showInterstitialBetweenShifts(200_000)).toBe(true); // > 90s later
    expect(fullscreenCalls).toBe(2);
  });

  it('connects to native Pikabu Games PkbSDK (storage, gameStarted, fullscreen, rewarded) and survives AdBlock errors', async () => {
    const cloudMap = new Map<string, unknown>();
    let startedCalled = false;
    let fsShown = 0;
    let rewShown = 0;

    const mockPkbGlobal: PikabuSDKGlobal = {
      init: async () => ({
        gameStarted: () => {
          startedCalled = true;
        },
        storage: {
          getItem: async (k) => cloudMap.get(k) ?? null,
          setItem: async (k, v) => {
            cloudMap.set(k, v);
          }
        },
        ads: {
          fullscreen: {
            canShow: async () => true,
            show: async () => {
              fsShown += 1;
              return { rendered: true };
            }
          },
          rewarded: {
            canShow: async () => true,
            show: async () => {
              rewShown += 1;
              return { rendered: true, rewarded: true };
            }
          }
        }
      })
    };

    const sdk = new PlatformSDK(null, mockPkbGlobal);
    expect(sdk.isMock).toBe(false);
    await sdk.init();
    sdk.gameReady();
    expect(startedCalled).toBe(true);

    // Native Pikabu Cloud Storage roundtrip
    const save = createDefaultSave('ru');
    save.gold = 999;
    await sdk.saveProgress(save);
    const loaded = await sdk.loadProgress();
    expect(loaded.gold).toBe(999);

    // Native Fullscreen + Rewarded ads with pause/resume safety
    const pauseEvents: boolean[] = [];
    sdk.onAudioPause((p) => pauseEvents.push(p));
    expect(await sdk.showInterstitialBetweenShifts(100_000)).toBe(true);
    expect(await sdk.showRewardedVideo('temp_shelf', 'ru')).toBe(true);
    expect(fsShown).toBe(1);
    expect(rewShown).toBe(1);
    expect(pauseEvents).toEqual([true, false, true, false]);

    // AdBlock / broken ad network throws -> must NOT crash or hang!
    const brokenPkb: PikabuSDKGlobal = {
      init: async () => ({
        ads: {
          rewarded: {
            canShow: async () => true,
            show: async () => {
              throw new Error('Blocked by AdBlock');
            }
          }
        }
      })
    };
    const adBlockSdk = new PlatformSDK(null, brokenPkb);
    await adBlockSdk.init();
    expect(await adBlockSdk.showRewardedVideo('magnet_sort', 'ru')).toBe(false);
  });
});
