import type {
  GameLang,
  HeroArchetype,
  HeroOrder,
  IngotTier,
  ShiftContract,
  UpgradeKey
} from './types.ts';
import type { RewardedPlacement } from '../sdk/PlatformSDK.ts';

export interface LocalizedTierCopy {
  name: string;
  shortName: string;
  orderItem: string;
}

const TIER_COPY: Record<GameLang, Record<IngotTier, LocalizedTierCopy>> = {
  ru: {
    1: { name: 'Медь', shortName: 'Медь', orderItem: 'Медный кинжал' },
    2: { name: 'Железо', shortName: 'Железо', orderItem: 'Железный меч' },
    3: { name: 'Серебро', shortName: 'Серебро', orderItem: 'Серебряный щит' },
    4: { name: 'Золото', shortName: 'Золото', orderItem: 'Золотая корона' },
    5: { name: 'Мифрил', shortName: 'Мифрил', orderItem: 'Мифриловый доспех' }
  },
  en: {
    1: { name: 'Copper', shortName: 'Copper', orderItem: 'Copper Dagger' },
    2: { name: 'Iron', shortName: 'Iron', orderItem: 'Iron Sword' },
    3: { name: 'Silver', shortName: 'Silver', orderItem: 'Silver Shield' },
    4: { name: 'Gold', shortName: 'Gold', orderItem: 'Gold Crown' },
    5: { name: 'Mithril', shortName: 'Mithril', orderItem: 'Mithril Armor' }
  }
};

export function getTierCopy(tier: IngotTier, lang: GameLang): LocalizedTierCopy {
  return TIER_COPY[lang][tier];
}

export interface LocalizedUpgradeCopy {
  title: string;
  description: string;
}

const UPGRADE_COPY: Record<GameLang, Record<UpgradeKey, LocalizedUpgradeCopy>> = {
  ru: {
    shelfExpand: {
      title: 'Больше полок',
      description: 'Открывает новые полки и добавляет места для слитков.'
    },
    smeltSpeed: {
      title: 'Быстрая ковка',
      description: 'Печь работает быстрее, больше золота и времени на комбо.'
    },
    magnet: {
      title: 'Магнит',
      description: 'Сам раскладывает одинаковые слитки по полкам (1 раз за смену).'
    },
    furnaceHeat: {
      title: 'Сильный жар',
      description: 'Печь чаще выдаёт сразу Железо, Серебро и Золото.'
    },
    autoHammer: {
      title: 'Молот мастера',
      description: 'Мгновенно закрывает заказ и сам спасает уходящего героя.'
    }
  },
  en: {
    shelfExpand: {
      title: 'More Shelves',
      description: 'Unlocks extra shelves and adds more ingot slots.'
    },
    smeltSpeed: {
      title: 'Faster Forging',
      description: 'Faster furnace batches, bonus gold, and wider combo window.'
    },
    magnet: {
      title: 'Magnet',
      description: 'Auto-sorts matching ingots onto shelves (once per shift).'
    },
    furnaceHeat: {
      title: 'Furnace Heat',
      description: 'Furnace spawns higher-tier Iron, Silver, and Gold more often.'
    },
    autoHammer: {
      title: 'Master Hammer',
      description: 'Instantly finishes an order and auto-saves an expiring hero.'
    }
  }
};

export function getUpgradeCopy(key: UpgradeKey, lang: GameLang): LocalizedUpgradeCopy {
  return UPGRADE_COPY[lang][key];
}

const HERO_NAMES_LOCALIZED: Record<GameLang, Record<HeroArchetype, string[]>> = {
  ru: {
    knight: ['Рыцарь Бран', 'Латник Торн', 'Сэр Роланд'],
    ranger: ['Следопыт Лира', 'Охотник Каэл', 'Лучник Вест'],
    mage: ['Маг Эларион', 'Алхимик Соль', 'Чародей Вейн'],
    paladin: ['Паладин Орик', 'Страж Хельга', 'Рыцарь Света'],
    royal_envoy: ['Королевский гонец', 'Вестник Двора', 'Глашатай'],
    siege_commander: ['Командир стены', 'Капитан осады', 'Маршал']
  },
  en: {
    knight: ['Sir Bran', 'Knight Thorne', 'Sir Roland'],
    ranger: ['Ranger Lyra', 'Hunter Kael', 'Archer West'],
    mage: ['Mage Elaryon', 'Alchemist Sol', 'Wizard Vane'],
    paladin: ['Paladin Orik', 'Warden Helga', 'Dawn Knight'],
    royal_envoy: ['Royal Envoy', 'Court Herald', 'Crown Courier'],
    siege_commander: ['Wall Commander', 'Siege Captain', 'Marshal']
  }
};

export function getLocalizedHeroName(hero: HeroOrder, lang: GameLang): string {
  const ruList = HERO_NAMES_LOCALIZED.ru[hero.archetype];
  const targetList = HERO_NAMES_LOCALIZED[lang][hero.archetype];
  const idx = ruList.indexOf(hero.heroName);
  if (idx >= 0 && targetList[idx]) {
    return targetList[idx];
  }
  const enIdx = HERO_NAMES_LOCALIZED.en[hero.archetype].indexOf(hero.heroName);
  if (enIdx >= 0 && targetList[enIdx]) {
    return targetList[enIdx];
  }
  return targetList[0] ?? hero.heroName;
}

export interface LocalizedShiftCopy {
  title: string;
  subtitle: string;
}

const SHIFT_COPY_RU: Record<number, LocalizedShiftCopy> = {
  1: { title: 'Смена 1: Первая наковальня', subtitle: 'Медь и Железо — разогрей горн' },
  2: { title: 'Смена 2: Закалка стали', subtitle: 'Появляется Серебро и первые гонцы' },
  3: { title: 'Смена 3: Полный двор', subtitle: '3 героя у прилавка и больше партия' },
  4: { title: 'Смена 4: Золотая жила', subtitle: 'Слитки IV тира для знатных гостей' },
  5: { title: 'Смена 5: ОСАДА КРЕПОСТИ', subtitle: 'Срочные заказы гарнизона — держи темп!' },
  6: { title: 'Смена 6: Древние руны', subtitle: 'Редкий Мифрил (V) доступен к ковке' },
  7: { title: 'Смена 7: Караван мастеров', subtitle: 'Высокие цепи слияний приносят ×5 золото' },
  8: { title: 'Смена 8: Горячий цех', subtitle: 'Ускоренная подача из доменной печи' },
  9: { title: 'Смена 9: Преддверие турнира', subtitle: 'Проверим все полки перед финалом' },
  10: { title: 'Смена 10: КОРОЛЕВСКИЙ ТУРНИР', subtitle: 'Финальное испытание мастерства кузнеца' }
};

const SHIFT_COPY_EN: Record<number, LocalizedShiftCopy> = {
  1: { title: 'Shift 1: First Anvil', subtitle: 'Copper & Iron — warm up the hearth' },
  2: { title: 'Shift 2: Tempered Steel', subtitle: 'Silver arrives along with Royal Envoys' },
  3: { title: 'Shift 3: Full Courtyard', subtitle: '3 heroes at the counter and bigger batches' },
  4: { title: 'Shift 4: Golden Vein', subtitle: 'Tier IV Gold ingots for noble guests' },
  5: { title: 'Shift 5: FORTRESS SIEGE', subtitle: 'Urgent garrison orders — keep the pace!' },
  6: { title: 'Shift 6: Ancient Runes', subtitle: 'Rare Mithril (V) enters the forge' },
  7: { title: 'Shift 7: Master Caravan', subtitle: 'Fast merge chains earn up to ×5 gold' },
  8: { title: 'Shift 8: Blast Furnace', subtitle: 'Faster deliveries from the roaring hearth' },
  9: { title: 'Shift 9: Eve of the Tourney', subtitle: 'Test every shelf before the grand finale' },
  10: { title: 'Shift 10: ROYAL TOURNAMENT', subtitle: 'The ultimate trial of the master smith' }
};

export function getShiftCopy(shiftNumber: number, lang: GameLang): LocalizedShiftCopy {
  const table = lang === 'en' ? SHIFT_COPY_EN : SHIFT_COPY_RU;
  if (table[shiftNumber]) return table[shiftNumber];
  return lang === 'en'
    ? {
        title: `Endless Shift (${shiftNumber})`,
        subtitle: 'Forge for the guild high score'
      }
    : {
        title: `Бесконечная смена (${shiftNumber})`,
        subtitle: 'Сражайся за рекорд гильдии кузнецов'
      };
}

export function getContractLabel(contract: ShiftContract, lang: GameLang): string {
  return lang === 'en' ? contract.labelEn : contract.labelRu;
}

export interface RewardedAdCopy {
  badge: string;
  title: string;
  description: string;
  watching: string;
  claim: string;
  close: string;
}

export function getRewardedAdCopy(
  placement: RewardedPlacement,
  lang: GameLang
): RewardedAdCopy {
  if (lang === 'en') {
    const map: Record<RewardedPlacement, { title: string; description: string }> = {
      temp_shelf: {
        title: 'Temporary Forge Shelf',
        description: 'Unlocks +4 extra slots until the end of this shift.'
      },
      magnet_sort: {
        title: 'Sorting Magnet',
        description: 'Groups matching ingots together and triggers merges!'
      },
      double_shift_reward: {
        title: 'Double Shift Gold',
        description: 'Doubles all gold earned during this shift!'
      },
      second_chance: {
        title: "Blacksmith's Second Chance",
        description: 'Clears shelf clutter or restores hero patience to continue!'
      }
    };
    return {
      badge: '🎬 REWARDED AD (GamePush Mock)',
      ...map[placement],
      watching: '⏳ Watching...',
      claim: '✨ Claim Reward',
      close: '✕ Close'
    };
  }

  const map: Record<RewardedPlacement, { title: string; description: string }> = {
    temp_shelf: {
      title: 'Временная полка кузнеца',
      description: 'Откроет +4 ячейки до конца текущей смены.'
    },
    magnet_sort: {
      title: 'Магнит сортировки',
      description: 'Соберёт одинаковые слитки вместе и запустит слияния!'
    },
    double_shift_reward: {
      title: 'Двойная казна смены',
      description: 'Удвоит всё золото, заработанное за эту смену!'
    },
    second_chance: {
      title: 'Второй шанс кузнеца',
      description: 'Очистит завал или вернёт терпение героям и продолжит смену!'
    }
  };
  return {
    badge: '🎬 РЕКЛАМА (GamePush / Пикабу Mock)',
    ...map[placement],
    watching: '⏳ Просмотр...',
    claim: '✨ Получить награду',
    close: '✕ Закрыть'
  };
}

export interface UiStrings {
  pageTitle: string;
  sideChainTitle: string;
  sideTips: string;
  sideJournalTitle: string;
  contractDone: (label: string) => string;
  contractActive: (reward: number, label: string) => string;
  journalTreasury: (gold: number, shiftGold: number) => string;
  journalBlueprints: (count: number, pct: number) => string;
  journalCodex: (found: number) => string;
  journalTotals: (orders: number, maxCombo: number) => string;
  journalUpgrades1: (shelves: number, heat: number) => string;
  journalUpgrades2: (speed: number, magnet: number) => string;
  journalUpgrades3: (hammer: number) => string;
  journalEndlessRecord: (orders: number, gold: number) => string;
  journalUnlockEndless: string;
  hudShiftBadge: (num: number) => string;
  hudDailyBadge: string;
  endlessCashoutBtn: string;
  feverComboBanner: (mult: number) => string;
  feverBanner: (secs: number) => string;
  comboBanner: (mult: number) => string;
  bossSiegeBanner: string;
  bossTourneyBanner: string;
  endlessBanner: (record: number) => string;
  dailyBanner: (modTitle: string) => string;
  feverChargeBanner: (pct: number) => string;
  idleBanner: string;
  heroWaiting: string;
  heroPinBadge: string;
  heroDeliverBadge: string;
  heroRiskBadge: string;
  shelfBlockedBy5: string;
  shelfUnlock: string;
  boosterTempShelf: string;
  boosterMagnetCount: (n: number) => string;
  boosterMagnetAd: string;
  boosterEmpty: string;
  boosterHammer: (n: number) => string;
  furnaceLowSpace: (empty: number) => string;
  furnaceHeader: string;
  furnaceMoreIngots: string;
  furnaceFull: string;
  tutorialHeader: Record<1 | 2 | 3, string>;
  tutorialBody: Record<1 | 2 | 3, string>;
  tutorialSkip: string;
  fxCombo: (mult: number) => string;
  fxMoltenMerge: string;
  fxShelfFull: string;
  fxHeroLeft: string;
  fxDiscovery: (itemName: string, bonus: number) => string;
  fxFeverStart: string;
  fxContractComplete: (reward: number) => string;
  fxSecondChanceClear: (count: number) => string;
  fxSecondChancePatience: string;
  workshopTitle: string;
  workshopReset: string;
  workshopResetConfirm: string;
  workshopWallet: (gold: number, bp: number, pct: number) => string;
  workshopShiftGoldNote: (shiftGold: number) => string;
  workshopCodex: (found: number) => string;
  workshopTabUpgrades: string;
  workshopTabTrophies: (claimable: number) => string;
  trophyClaimBtn: (gold: number, bp: number) => string;
  trophyClaimed: string;
  workshopSfxOn: string;
  workshopSfxOff: string;
  workshopAmbienceOn: string;
  workshopAmbienceOff: string;
  workshopLevelTag: (lvl: number, max: number) => string;
  workshopMax: string;
  workshopBlueprintBtn: string;
  workshopResume: string;
  workshopDailyBtn: (bonusGold: number) => string;
  workshopDailyDoneBtn: (streak: number) => string;
  workshopEndlessLabel: (n: number, stars: string) => string;
  workshopShiftLabel: (n: number, stars: string) => string;
  workshopStartSiege: string;
  workshopStartTourney: string;
  workshopStartEndless: (n: number) => string;
  workshopStartShift: (n: number) => string;
  workshopShortShift: (n: number) => string;
  workshopShortEndless: string;
  victoryTourney: string;
  victoryEndless: string;
  victoryDaily: string;
  victoryDailyBonus: (gold: number, bp: number) => string;
  victoryDailyStreak: (streak: number) => string;
  victoryDailyReplayed: string;
  victoryShift: (n: number) => string;
  victoryOrders: (n: number) => string;
  victoryGold: (n: number) => string;
  victoryCombo: (n: number) => string;
  victoryContract: string;
  victoryBlueprints: (n: number) => string;
  victoryTreasury: (n: number) => string;
  victoryUnlockedEndless: string;
  victoryEndlessRecord: (orders: number, gold: number) => string;
  victoryDoubleClaimed: (gold: number) => string;
  victoryDoubleBtn: (gold: number) => string;
  btnWorkshop: string;
  btnNextShift: (n: number) => string;
  defeatTitle: string;
  defeatBoardFull: string;
  defeatHeroesLeft: string;
  defeatSummary: (orders: number, gold: number, bp: number) => string;
  defeatRescueBoard: string;
  defeatRescueHeroes: string;
  btnRetry: string;
  helpTitle: string;
  helpCards: { title: string; body: string; border: number }[];
  helpReplay: string;
  helpClose: string;
  leaderboardTitle: string;
  leaderboardSub: string;
  leaderboardOrdersUnit: string;
  leaderboardBack: string;
}

const STRINGS: Record<GameLang, UiStrings> = {
  ru: {
    pageTitle: 'Склад Кузнеца — Forge Sort & Merge',
    sideChainTitle: '📖 ЦЕПОЧКА СЛИТКОВ',
    sideTips:
      '3 одинаковых слитка → сплав!\nЦепь < 3с: Комбо ×2 → ×3 → ×5\n\nКлавиши: [Пробел] партия\n[M] магнит • [H] молот • [Esc] цех',
    sideJournalTitle: '⚒️ ЖУРНАЛ СМЕНЫ',
    contractDone: (label) => `✅ Контракт: ${label}`,
    contractActive: (reward, label) => `🎯 Контракт (+${reward}):\n${label}`,
    journalTreasury: (gold, shiftGold) => `Казна: ${gold} (+${shiftGold} за смену)`,
    journalBlueprints: (count, pct) => `Чертежи: ${count} 📜 (+${pct}%)`,
    journalCodex: (found) => `Коллекция ковки: ${found}/5`,
    journalTotals: (orders, maxCombo) => `Всего заказов: ${orders} • Макс. комбо: ×${maxCombo}`,
    journalUpgrades1: (shelves, heat) => `Полки: Ур.${shelves}/4  •  Печь: Ур.${heat}/3`,
    journalUpgrades2: (speed, magnet) => `Плавка: Ур.${speed}/3  •  Магнит: Ур.${magnet}/3`,
    journalUpgrades3: (hammer) => `Авто-молот: Ур.${hammer}/3`,
    journalEndlessRecord: (orders, gold) => `🏆 Бесконечный рекорд:\n${orders} зак. / ${gold} з.`,
    journalUnlockEndless: 'Пройди 10 смен для открытия\nБесконечного режима (11+)!',
    hudShiftBadge: (num) => `⚒️ Смена ${num}/10`,
    hudDailyBadge: '📅 День',
    endlessCashoutBtn: '🏁 Завершить и сохранить рекорд',
    feverComboBanner: (mult) => `🔥 ЖАР ×2 + КОМБО ×${mult}!`,
    feverBanner: (secs) => `🔥 ЖАР КУЗНИЦЫ ×2 (${secs}с)`,
    comboBanner: (mult) => `🔥 КОМБО ×${mult}!`,
    bossSiegeBanner: '⚔️ ОСАДА: срочные заказы!',
    bossTourneyBanner: '👑 КОРОЛЕВСКИЙ ТУРНИР!',
    endlessBanner: (record) => `♾️ Смена 11+ • Рекорд: ${record}`,
    dailyBanner: (modTitle) => `📅 День • ${modTitle}`,
    feverChargeBanner: (pct) => `🔥 Бонус ×2 скоро: ${pct}%`,
    idleBanner: 'Собери 3 одинаковых слитка',
    heroWaiting: '⏳ Новый\nгость...',
    heroPinBadge: '🎯 КОПИМ',
    heroDeliverBadge: '✓ ОТДАТЬ',
    heroRiskBadge: '⚔️ Риск',
    shelfBlockedBy5: 'Сначала\nполка 5',
    shelfUnlock: 'Открыть',
    boosterTempShelf: '🎬 +Временная полка\n(+4 ячейки на смену)',
    boosterMagnetCount: (n) => `Магнит\n(${n})`,
    boosterMagnetAd: 'Магнит\n(🎬)',
    boosterEmpty: 'Пусто',
    boosterHammer: (n) => `Молот\n(${n})`,
    furnaceLowSpace: (empty) => `⚠️ МАЛО МЕСТА (${empty} яч.) — ОБЪЕДИНЯЙ!`,
    furnaceHeader: '🔥 ПЕЧЬ — СЛЕДУЮЩИЕ СЛИТКИ:',
    furnaceMoreIngots: '🔥 Ещё слитки',
    furnaceFull: '🔥 Полки\nзаполнены!',
    tutorialHeader: {
      1: '📖 Обучение 1/3 • Собери 3',
      2: '📖 Обучение 2/3 • Отдай заказ',
      3: '📖 Обучение 3/3 • Ещё слитки'
    },
    tutorialBody: {
      1: 'Перенеси Медь справа на полку слева.\n3 одинаковых сольются в Железо и закроют заказ!',
      2: 'На полке уже есть Железо! Нажми на зелёную\nкарточку «✓ ОТДАТЬ» у героя сверху.',
      3: 'Нажми «🔥 Ещё слитки», чтобы получить металл\nсразу + бонус золота, и закрой последний заказ!'
    },
    tutorialSkip: 'Пропустить ✕',
    fxCombo: (mult) => `КОМБО ×${mult}!`,
    fxMoltenMerge: 'РАСКАЛЁННЫЙ ×2!',
    fxShelfFull: 'Полка полна!',
    fxHeroLeft: 'Ушёл! -1 ❤️',
    fxDiscovery: (itemName, bonus) => `✨ НОВОЕ ИЗДЕЛИЕ: ${itemName} (+${bonus}🪙)`,
    fxFeverStart: '🔥 ЖАР КУЗНИЦЫ! ×2 ЗОЛОТО И ПАУЗА!',
    fxContractComplete: (reward) => `🏆 КОНТРАКТ! +${reward}`,
    fxSecondChanceClear: (count) => `✨ СПАСЕНИЕ! Убрано ${count} сл.`,
    fxSecondChancePatience: '✨ СПАСЕНИЕ! +1❤️ и +15с!',
    workshopTitle: '⚒️ МАСТЕРСКАЯ',
    workshopReset: 'Сброс',
    workshopResetConfirm: 'Точно?',
    workshopWallet: (gold, bp, pct) => `${gold}   |   📜 Чертежи: ${bp} (+${pct}%)`,
    workshopShiftGoldNote: (shiftGold) => `(+${shiftGold} 🪙 за смену зачислится в конце)`,
    workshopCodex: (found) => `Коллекция ${found}/5:`,
    workshopTabUpgrades: '⚒️ Улучшения',
    workshopTabTrophies: (claimable) =>
      claimable > 0 ? `🏆 Трофеи (+${claimable})` : '🏆 Трофеи',
    trophyClaimBtn: (gold, bp) => (bp > 0 ? `Забрать +${gold} +${bp}📜` : `Забрать +${gold}`),
    trophyClaimed: '✅ Получено',
    workshopSfxOn: '🔊 Звук: ВКЛ',
    workshopSfxOff: '🔇 Звук: ВЫКЛ',
    workshopAmbienceOn: '🔥 Горн: ВКЛ',
    workshopAmbienceOff: '🔥 Горн: ВЫКЛ',
    workshopLevelTag: (lvl, max) => `Ур. ${lvl}/${max}`,
    workshopMax: '✅ МАКС',
    workshopBlueprintBtn: '📜 -1 шт',
    workshopResume: '↩️ Вернуться',
    workshopDailyBtn: (bonusGold) => `📅 День (+${bonusGold}+📜)`,
    workshopDailyDoneBtn: (streak) => `📅 День ✅ (🔥${streak})`,
    workshopEndlessLabel: (n, stars) => `Бесконечная смена (${n})${stars}`,
    workshopShiftLabel: (n, stars) => `Смена ${n}/10${stars}`,
    workshopStartSiege: '⚔️ Начать Смену 5 (ОСАДА)',
    workshopStartTourney: '👑 Начать Смену 10 (ТУРНИР)',
    workshopStartEndless: (n) => `♾️ Бесконечная смена (${n})`,
    workshopStartShift: (n) => `🔥 Начать Смену ${n}`,
    workshopShortShift: (n) => `🔥 Смена ${n}`,
    workshopShortEndless: '♾️ Смена 11+',
    victoryTourney: '🏆 ТУРНИР ПОКОРЁН!',
    victoryEndless: '♾️ СМЕНА ЗАВЕРШЕНА!',
    victoryDaily: '📅 СМЕНА ДНЯ ПРОЙДЕНА!',
    victoryDailyBonus: (gold, bp) => `🎁 Награда дня: +${gold} 🪙 +${bp} 📜`,
    victoryDailyStreak: (streak) => `🔥 Серия дней подряд: ${streak}`,
    victoryDailyReplayed: '✅ Бонус дня уже получен сегодня',
    victoryShift: (n) => `✨ СМЕНА ${n} ПРОЙДЕНА!`,
    victoryOrders: (n) => `⚔️ Выполнено заказов: ${n}`,
    victoryGold: (n) => `💰 Заработано за смену: +${n}`,
    victoryCombo: (n) => `🔥 Макс. комбо смены: ×${n}`,
    victoryContract: '🏆 Контракт смены выполнен!',
    victoryBlueprints: (n) => `📜 Новые чертежи: +${n}`,
    victoryTreasury: (n) => `🏦 Общая казна: ${n}`,
    victoryUnlockedEndless: '🎉 Открыт режим «Бесконечная смена (11+)»!',
    victoryEndlessRecord: (orders, gold) => `🏆 Рекорд: ${orders} зак. / ${gold}`,
    victoryDoubleClaimed: (gold) => `✅ Получено ×2 (+${gold} 🪙)`,
    victoryDoubleBtn: (gold) => `🎬 Забрать ×2 золота (+${gold} 🪙)`,
    btnWorkshop: '⚒️ Мастерская',
    btnNextShift: (n) => `▶ Смена ${n}`,
    defeatTitle: 'Смена не пройдена',
    defeatBoardFull: 'На полках закончилось место.',
    defeatHeroesLeft: 'Ушли 3 недовольных героя.',
    defeatSummary: (orders, gold, bp) =>
      `Выполнено заказов: ${orders}\nСохранено золота: +${gold}` +
      (bp > 0 ? `\nЧертежи: +${bp} 📜` : ''),
    defeatRescueBoard: '🎬 Второй шанс (Убрать 4 слитка)',
    defeatRescueHeroes: '🎬 Второй шанс (+1❤️ и +15с)',
    btnRetry: '🔄 Заново',
    helpTitle: '📖 ОБУЧЕНИЕ',
    helpCards: [
      {
        title: '1. Собери 3 одинаковых слитка',
        body: 'Перетащи слиток или нажми «слиток → полка». Три одинаковых на одной полке сольются в металл получше.',
        border: 0xffd166
      },
      {
        title: '2. Отдавай заказы героям сверху',
        body: 'Если получился нужный герою металл — заказ закроется сам! А если слиток уже лежит на полке — жми зелёную кнопку «ОТДАТЬ».',
        border: 0x7cf2a6
      },
      {
        title: '3. Следи за полками и сердцами',
        body: 'Печь снизу подкидывает новые слитки (кнопка «Ещё слитки» ускоряет её за бонус). Не забивай полки и береги 3 сердца ❤️❤️❤️.',
        border: 0xff9f43
      },
      {
        title: '4. Комбо и улучшения',
        body: 'Делай слияния подряд ради ×2, ×3, ×5 золота! Между сменами открывай полки и улучшения в Мастерской.',
        border: 0x6cb8ff
      }
    ],
    helpReplay: '▶ Пройти шаги',
    helpClose: 'Понятно!',
    leaderboardTitle: '🏆 ТАБЛИЦА РЕКОРДОВ',
    leaderboardSub: 'Лучшие мастера Бесконечной смены (11+)',
    leaderboardOrdersUnit: 'зак.',
    leaderboardBack: '↩️ Назад в Мастерскую'
  },
  en: {
    pageTitle: 'Forge Sort & Merge',
    sideChainTitle: '📖 INGOT CHAIN',
    sideTips:
      '3 matching ingots → merge!\nChain < 3s: Combo ×2 → ×3 → ×5\n\nHotkeys: [Space] batch\n[M] magnet • [H] hammer • [Esc] shop',
    sideJournalTitle: '⚒️ SHIFT JOURNAL',
    contractDone: (label) => `✅ Contract: ${label}`,
    contractActive: (reward, label) => `🎯 Contract (+${reward}):\n${label}`,
    journalTreasury: (gold, shiftGold) => `Treasury: ${gold} (+${shiftGold} this shift)`,
    journalBlueprints: (count, pct) => `Blueprints: ${count} 📜 (+${pct}%)`,
    journalCodex: (found) => `Forge Codex: ${found}/5`,
    journalTotals: (orders, maxCombo) => `Total orders: ${orders} • Best combo: ×${maxCombo}`,
    journalUpgrades1: (shelves, heat) => `Shelves: Lv.${shelves}/4  •  Heat: Lv.${heat}/3`,
    journalUpgrades2: (speed, magnet) => `Speed: Lv.${speed}/3  •  Magnet: Lv.${magnet}/3`,
    journalUpgrades3: (hammer) => `Hammer: Lv.${hammer}/3`,
    journalEndlessRecord: (orders, gold) => `🏆 Endless Best:\n${orders} ord. / ${gold} g.`,
    journalUnlockEndless: 'Beat 10 shifts to unlock\nEndless Mode (11+)!',
    hudShiftBadge: (num) => `⚒️ Shift ${num}/10`,
    hudDailyBadge: '📅 Daily',
    endlessCashoutBtn: '🏁 Cash Out & Save Record',
    feverComboBanner: (mult) => `🔥 FEVER ×2 + COMBO ×${mult}!`,
    feverBanner: (secs) => `🔥 FORGE FEVER ×2 (${secs}s)`,
    comboBanner: (mult) => `🔥 COMBO ×${mult}!`,
    bossSiegeBanner: '⚔️ SIEGE: urgent orders!',
    bossTourneyBanner: '👑 ROYAL TOURNAMENT!',
    endlessBanner: (record) => `♾️ Shift 11+ • Best: ${record}`,
    dailyBanner: (modTitle) => `📅 Daily • ${modTitle}`,
    feverChargeBanner: (pct) => `🔥 Fever ×2 charging: ${pct}%`,
    idleBanner: 'Merge 3 matching ingots',
    heroWaiting: '⏳ Next\nguest...',
    heroPinBadge: '🎯 SAVE',
    heroDeliverBadge: '✓ GIVE',
    heroRiskBadge: '⚔️ Risk',
    shelfBlockedBy5: 'Shelf 5\nfirst',
    shelfUnlock: 'Unlock',
    boosterTempShelf: '🎬 +Temp Shelf\n(+4 slots for shift)',
    boosterMagnetCount: (n) => `Magnet\n(${n})`,
    boosterMagnetAd: 'Magnet\n(🎬)',
    boosterEmpty: 'Empty',
    boosterHammer: (n) => `Hammer\n(${n})`,
    furnaceLowSpace: (empty) => `⚠️ LOW SPACE (${empty} left) — MERGE!`,
    furnaceHeader: '🔥 FURNACE — NEXT INGOTS:',
    furnaceMoreIngots: '🔥 More Ingots',
    furnaceFull: '🔥 Shelves\nare full!',
    tutorialHeader: {
      1: '📖 Tutorial 1/3 • Merge 3',
      2: '📖 Tutorial 2/3 • Deliver',
      3: '📖 Tutorial 3/3 • More Ingots'
    },
    tutorialBody: {
      1: 'Move Copper from the right onto the left shelf.\n3 matching ingots merge into Iron & finish the order!',
      2: 'You already have Iron on a shelf! Tap the green\n"✓ GIVE" hero card at the top.',
      3: 'Tap "🔥 More Ingots" to get metal right away\nplus bonus gold, and finish the last order!'
    },
    tutorialSkip: 'Skip ✕',
    fxCombo: (mult) => `COMBO ×${mult}!`,
    fxMoltenMerge: 'MOLTEN ×2!',
    fxShelfFull: 'Shelf full!',
    fxHeroLeft: 'Left! -1 ❤️',
    fxDiscovery: (itemName, bonus) => `✨ NEW ITEM: ${itemName} (+${bonus}🪙)`,
    fxFeverStart: '🔥 FORGE FEVER! ×2 GOLD & FREEZE!',
    fxContractComplete: (reward) => `🏆 CONTRACT! +${reward}`,
    fxSecondChanceClear: (count) => `✨ SAVED! Cleared ${count} ingots`,
    fxSecondChancePatience: '✨ SAVED! +1❤️ & +15s!',
    workshopTitle: '⚒️ WORKSHOP',
    workshopReset: 'Reset',
    workshopResetConfirm: 'Sure?',
    workshopWallet: (gold, bp, pct) => `${gold}   |   📜 Blueprints: ${bp} (+${pct}%)`,
    workshopShiftGoldNote: (shiftGold) => `(+${shiftGold} 🪙 from this shift banks on finish)`,
    workshopCodex: (found) => `Collection ${found}/5:`,
    workshopTabUpgrades: '⚒️ Upgrades',
    workshopTabTrophies: (claimable) =>
      claimable > 0 ? `🏆 Trophies (+${claimable})` : '🏆 Trophies',
    trophyClaimBtn: (gold, bp) => (bp > 0 ? `Claim +${gold} +${bp}📜` : `Claim +${gold}`),
    trophyClaimed: '✅ Claimed',
    workshopSfxOn: '🔊 SFX: ON',
    workshopSfxOff: '🔇 SFX: OFF',
    workshopAmbienceOn: '🔥 Fire: ON',
    workshopAmbienceOff: '🔥 Fire: OFF',
    workshopLevelTag: (lvl, max) => `Lv. ${lvl}/${max}`,
    workshopMax: '✅ MAX',
    workshopBlueprintBtn: '📜 -1 bp',
    workshopResume: '↩️ Back',
    workshopDailyBtn: (bonusGold) => `📅 Daily (+${bonusGold}+📜)`,
    workshopDailyDoneBtn: (streak) => `📅 Daily ✅ (🔥${streak})`,
    workshopEndlessLabel: (n, stars) => `Endless Shift (${n})${stars}`,
    workshopShiftLabel: (n, stars) => `Shift ${n}/10${stars}`,
    workshopStartSiege: '⚔️ Start Shift 5 (SIEGE)',
    workshopStartTourney: '👑 Start Shift 10 (TOURNEY)',
    workshopStartEndless: (n) => `♾️ Endless Shift (${n})`,
    workshopStartShift: (n) => `🔥 Start Shift ${n}`,
    workshopShortShift: (n) => `🔥 Shift ${n}`,
    workshopShortEndless: '♾️ Shift 11+',
    victoryTourney: '🏆 TOURNAMENT WON!',
    victoryEndless: '♾️ SHIFT COMPLETE!',
    victoryDaily: '📅 DAILY FORGE CLEARED!',
    victoryDailyBonus: (gold, bp) => `🎁 Daily Bonus: +${gold} 🪙 +${bp} 📜`,
    victoryDailyStreak: (streak) => `🔥 Daily streak: ${streak} day(s)`,
    victoryDailyReplayed: '✅ Daily bonus already claimed today',
    victoryShift: (n) => `✨ SHIFT ${n} CLEARED!`,
    victoryOrders: (n) => `⚔️ Orders completed: ${n}`,
    victoryGold: (n) => `💰 Earned this shift: +${n}`,
    victoryCombo: (n) => `🔥 Best shift combo: ×${n}`,
    victoryContract: '🏆 Shift contract completed!',
    victoryBlueprints: (n) => `📜 New blueprints: +${n}`,
    victoryTreasury: (n) => `🏦 Total treasury: ${n}`,
    victoryUnlockedEndless: '🎉 Unlocked Endless Mode (11+)!',
    victoryEndlessRecord: (orders, gold) => `🏆 Best: ${orders} ord. / ${gold}`,
    victoryDoubleClaimed: (gold) => `✅ Claimed ×2 (+${gold} 🪙)`,
    victoryDoubleBtn: (gold) => `🎬 Claim ×2 Gold (+${gold} 🪙)`,
    btnWorkshop: '⚒️ Workshop',
    btnNextShift: (n) => `▶ Shift ${n}`,
    defeatTitle: 'Shift Failed',
    defeatBoardFull: 'All shelves are completely full.',
    defeatHeroesLeft: '3 unhappy heroes walked away.',
    defeatSummary: (orders, gold, bp) =>
      `Orders completed: ${orders}\nGold kept: +${gold}` +
      (bp > 0 ? `\nBlueprints: +${bp} 📜` : ''),
    defeatRescueBoard: '🎬 Second Chance (Clear 4 ingots)',
    defeatRescueHeroes: '🎬 Second Chance (+1❤️ & +15s)',
    btnRetry: '🔄 Retry',
    helpTitle: '📖 TUTORIAL',
    helpCards: [
      {
        title: '1. Merge 3 of the Same',
        body: 'Drag an ingot or tap ingot → shelf. Put 3 matching ingots on one shelf to forge a better metal.',
        border: 0xffd166
      },
      {
        title: '2. Serve Heroes at the Top',
        body: 'When you forge what a hero wants, their order finishes automatically! Already have it? Tap green "✓ GIVE".',
        border: 0x7cf2a6
      },
      {
        title: '3. Watch Space & Hearts',
        body: 'The furnace below adds ingots (tap "More Ingots" for bonus gold). Keep shelves clear and guard 3 hearts ❤️❤️❤️.',
        border: 0xff9f43
      },
      {
        title: '4. Combos & Upgrades',
        body: 'Chain merges fast for ×2, ×3, ×5 gold! Unlock extra shelves and upgrades in the Workshop between shifts.',
        border: 0x6cb8ff
      }
    ],
    helpReplay: '▶ Replay Steps',
    helpClose: 'Got it!',
    leaderboardTitle: '🏆 GUILD LEADERBOARD',
    leaderboardSub: 'Top smiths of Endless Mode (11+)',
    leaderboardOrdersUnit: 'ord.',
    leaderboardBack: '↩️ Back to Workshop'
  }
};

export function getUiStrings(lang: GameLang): UiStrings {
  return STRINGS[lang];
}
