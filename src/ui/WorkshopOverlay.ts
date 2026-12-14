import Phaser from 'phaser';
import {
  claimAchievement,
  countClaimableAchievements,
  getAchievementCopy,
  getAchievementStatuses,
  type AchievementId
} from '../core/achievements.ts';
import { TIER_LIST, UPGRADE_DEFINITIONS } from '../core/constants.ts';
import { getDailyModifierCopy, getDailyRewardPreview } from '../core/daily.ts';
import { getShiftCopy, getUiStrings, getUpgradeCopy } from '../core/i18n.ts';
import {
  buyUpgradeWithBlueprint,
  buyUpgradeWithGold,
  getBlueprintGoldMultiplier,
  getUpgradeCost
} from '../core/SaveManager.ts';
import type { SaveData, UpgradeKey } from '../core/types.ts';
import { getForgedItemTextureKey, getIngotTextureKey } from '../gfx/TextureFactory.ts';
import type { LeaderboardEntry } from '../sdk/PlatformSDK.ts';
import type { ResponsiveLayout } from './Layout.ts';

export type OverlayMode = 'none' | 'workshop' | 'victory' | 'defeat' | 'help' | 'leaderboard';

export interface VictorySummary {
  shiftNumber: number;
  shiftTitle: string;
  goldEarned: number;
  blueprintsEarned: number;
  ordersCompleted: number;
  unhappyLeft: number;
  maxCombo: number;
  contractCompleted: boolean;
  isEndless: boolean;
  isDaily?: boolean;
  dailyDateKey?: string;
  dailyBonusGold?: number;
  dailyBonusBlueprints?: number;
  dailyStreak?: number;
  dailyFirstClearToday?: boolean;
  doubleClaimed: boolean;
}

export interface DefeatSummary {
  shiftNumber: number;
  isDaily?: boolean;
  reason: 'board_full' | 'heroes_left';
  goldEarned: number;
  blueprintsEarned: number;
  ordersCompleted: number;
  canSecondChance: boolean;
}

export interface OverlayCallbacks {
  onStartShift: (shiftNumber: number) => void;
  onStartDaily: () => void;
  onResumeMidShift: () => void;
  onOpenWorkshop: () => void;
  onOpenLeaderboard: () => Promise<void>;
  onClaimDoubleGold: () => Promise<void>;
  onSecondChance: () => Promise<void>;
  onPurchase: (key: UpgradeKey, usedBlueprint: boolean) => void;
  onClaimAchievement: (id: AchievementId, rewardGold: number, rewardBlueprints: number) => void;
  onToggleLang: () => void;
  onToggleSfx: () => void;
  onToggleAmbience: () => void;
  onResetProgress: () => void;
  onReplayTutorial: () => void;
}

export class WorkshopOverlay {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container;
  private mode: OverlayMode = 'none';
  private workshopTab: 'upgrades' | 'trophies' = 'upgrades';
  private midShiftMode = false;
  private pendingShiftGold = 0;
  private victoryData: VictorySummary | null = null;
  private defeatData: DefeatSummary | null = null;
  private leaderboardEntries: LeaderboardEntry[] = [];
  private saveRef: SaveData | null = null;
  private selectedShift: number | null = null;
  private resetConfirm = false;
  private layout: ResponsiveLayout;
  private callbacks: OverlayCallbacks;

  constructor(
    scene: Phaser.Scene,
    layout: ResponsiveLayout,
    callbacks: OverlayCallbacks
  ) {
    this.scene = scene;
    this.layout = layout;
    this.callbacks = callbacks;
    this.root = scene.add.container(0, 0).setDepth(500).setVisible(false);
  }

  public isOpen(): boolean {
    return this.mode !== 'none';
  }

  public getMode(): OverlayMode {
    return this.mode;
  }

  public close(): void {
    this.mode = 'none';
    this.root.removeAll(true);
    this.root.setVisible(false);
  }

  public setLayout(layout: ResponsiveLayout): void {
    this.layout = layout;
    if (this.mode !== 'none' && this.saveRef) {
      this.rebuild(this.saveRef);
    }
  }

  public showWorkshop(save: SaveData, midShift = false, pendingShiftGold = 0): void {
    this.saveRef = save;
    this.midShiftMode = midShift;
    this.pendingShiftGold = midShift ? pendingShiftGold : 0;
    this.selectedShift = save.currentShift;
    this.resetConfirm = false;
    this.workshopTab = countClaimableAchievements(save) > 0 ? 'trophies' : 'upgrades';
    this.mode = 'workshop';
    this.rebuild(save);
  }

  public showVictory(save: SaveData, summary: VictorySummary): void {
    this.saveRef = save;
    this.victoryData = summary;
    this.mode = 'victory';
    this.rebuild(save);
  }

  public showDefeat(save: SaveData, summary: DefeatSummary): void {
    this.saveRef = save;
    this.defeatData = summary;
    this.mode = 'defeat';
    this.rebuild(save);
  }

  public showHelp(save: SaveData): void {
    this.saveRef = save;
    this.mode = 'help';
    this.rebuild(save);
  }

  public showLeaderboard(save: SaveData, entries: LeaderboardEntry[]): void {
    this.saveRef = save;
    this.leaderboardEntries = entries;
    this.mode = 'leaderboard';
    this.rebuild(save);
  }

  private createText(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle
  ): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, text, {
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      ...style
    });
    t.setResolution(Math.min(window.devicePixelRatio || 1, 2));
    return t;
  }

  private createButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    bgColor: number,
    borderColor: number,
    textColor: string,
    fontSizePx: number,
    onClick: () => void,
    disabled = false,
    iconKey?: string
  ): Phaser.GameObjects.Container {
    const c = this.scene.add.container(x, y);
    const bg = this.scene.add.graphics();
    const fill = disabled ? 0x3b2b23 : bgColor;
    const stroke = disabled ? 0x5c463a : borderColor;
    bg.fillStyle(fill, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, Math.min(10, h * 0.25));
    bg.lineStyle(2, stroke, 1);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, Math.min(10, h * 0.25));

    const txt = this.createText(iconKey ? 8 * this.layout.u : 0, 0, label, {
      fontSize: `${Math.round(fontSizePx)}px`,
      fontStyle: 'bold',
      color: disabled ? '#968274' : textColor,
      align: 'center'
    }).setOrigin(0.5);

    c.add([bg, txt]);
    if (iconKey) {
      const ico = this.scene.add
        .image(-txt.width / 2 - 2 * this.layout.u, 0, iconKey)
        .setScale(0.5 * this.layout.u);
      if (disabled) ico.setAlpha(0.5);
      c.add(ico);
    }
    if (!disabled) {
      c.setSize(w, h);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerdown', () => {
        c.setScale(0.96);
      });
      c.on('pointerup', () => {
        c.setScale(1);
        onClick();
      });
      c.on('pointerout', () => {
        c.setScale(1);
      });
    }
    return c;
  }

  private rebuild(save: SaveData): void {
    this.root.removeAll(true);
    this.root.setVisible(true);

    const { width, height, u, stageX, stageY, stageW, stageH } = this.layout;

    // Fullscreen dimmer that blocks clicks beneath modal
    const dimmer = this.scene.add.rectangle(
      width / 2,
      height / 2,
      width,
      height,
      0x0b0604,
      0.82
    );
    dimmer.setInteractive();
    this.root.add(dimmer);

    const cx = stageX + stageW / 2;
    const cy = stageY + stageH / 2;

    if (this.mode === 'workshop') {
      this.buildWorkshop(save, cx, cy, u);
    } else if (this.mode === 'help') {
      this.buildHelp(save, cx, cy, u);
    } else if (this.mode === 'leaderboard') {
      this.buildLeaderboard(save, cx, cy, u);
    } else if (this.mode === 'victory' && this.victoryData) {
      this.buildVictory(save, this.victoryData, cx, cy, u);
    } else if (this.mode === 'defeat' && this.defeatData) {
      this.buildDefeat(save, this.defeatData, cx, cy, u);
    }
  }

  private buildWorkshop(save: SaveData, cx: number, cy: number, u: number): void {
    const panelW = 356 * u;
    const panelH = 740 * u;
    const top = cy - panelH / 2;

    const panelBg = this.scene.add.graphics();
    panelBg.fillStyle(0x21150f, 0.98);
    panelBg.fillRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    panelBg.lineStyle(2.5 * u, 0xd49b4b, 1);
    panelBg.strokeRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    this.root.add(panelBg);

    const str = getUiStrings(save.lang);
    const title = this.createText(cx, top + 22 * u, str.workshopTitle, {
      fontSize: `${Math.round(16 * u)}px`,
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);

    const langBtn = this.createButton(
      cx - panelW / 2 + 28 * u,
      top + 22 * u,
      38 * u,
      24 * u,
      save.lang.toUpperCase(),
      0x382419,
      0x8a6149,
      '#ffe5b8',
      10 * u,
      () => {
        this.callbacks.onToggleLang();
        this.rebuild(save);
      }
    );

    const lbBtn = this.createButton(
      cx - panelW / 2 + 65 * u,
      top + 22 * u,
      28 * u,
      24 * u,
      '🏆',
      0x382419,
      0xd49b4b,
      '#ffd166',
      11 * u,
      () => {
        void this.callbacks.onOpenLeaderboard();
      }
    );

    const resetBtn = this.createButton(
      cx + panelW / 2 - 36 * u,
      top + 22 * u,
      56 * u,
      24 * u,
      this.resetConfirm ? str.workshopResetConfirm : str.workshopReset,
      this.resetConfirm ? 0x7c2323 : 0x382419,
      this.resetConfirm ? 0xff6b6b : 0x6b4735,
      this.resetConfirm ? '#ffffff' : '#cfb39d',
      9.5 * u,
      () => {
        if (!this.resetConfirm) {
          this.resetConfirm = true;
          this.rebuild(save);
          return;
        }
        this.resetConfirm = false;
        this.close();
        this.callbacks.onResetProgress();
      }
    );

    const bpPct = Math.round((getBlueprintGoldMultiplier(save) - 1) * 100);
    const hasPendingNote = this.midShiftMode && this.pendingShiftGold > 0;
    const walletY = hasPendingNote ? top + 40 * u : top + 44 * u;
    const walletCoin = this.scene.add
      .image(cx - 102 * u, walletY, 'coin_sm')
      .setScale(0.55 * u);
    const wallet = this.createText(
      cx + 8 * u,
      walletY,
      str.workshopWallet(save.gold, save.blueprints, bpPct),
      {
        fontSize: `${Math.round(12 * u)}px`,
        fontStyle: 'bold',
        color: '#ffd166'
      }
    ).setOrigin(0.5);

    this.root.add([title, langBtn, lbBtn, resetBtn, walletCoin, wallet]);
    if (hasPendingNote) {
      const note = this.createText(
        cx,
        top + 52 * u,
        str.workshopShiftGoldNote(this.pendingShiftGold),
        {
          fontSize: `${Math.round(9 * u)}px`,
          fontStyle: 'bold',
          color: '#ffbe82'
        }
      ).setOrigin(0.5);
      this.root.add(note);
    }

    // Workshop Tabs: Upgrades | Trophies
    const claimableCount = countClaimableAchievements(save);
    const tabY = top + 71 * u;
    const upgTabActive = this.workshopTab === 'upgrades';
    const upgTabBtn = this.createButton(
      cx - 84 * u,
      tabY,
      162 * u,
      25 * u,
      str.workshopTabUpgrades,
      upgTabActive ? 0x5c361d : 0x261811,
      upgTabActive ? 0xffd166 : 0x6b4735,
      upgTabActive ? '#ffe8b8' : '#b89f8d',
      11 * u,
      () => {
        if (this.workshopTab !== 'upgrades') {
          this.workshopTab = 'upgrades';
          this.rebuild(save);
        }
      }
    );
    const trpTabActive = this.workshopTab === 'trophies';
    const trpTabBtn = this.createButton(
      cx + 84 * u,
      tabY,
      162 * u,
      25 * u,
      str.workshopTabTrophies(claimableCount),
      trpTabActive ? 0x5c361d : claimableCount > 0 ? 0x2a4f38 : 0x261811,
      trpTabActive ? 0xffd166 : claimableCount > 0 ? 0x7cf2a6 : 0x6b4735,
      trpTabActive || claimableCount > 0 ? '#ffe8b8' : '#b89f8d',
      11 * u,
      () => {
        if (this.workshopTab !== 'trophies') {
          this.workshopTab = 'trophies';
          this.rebuild(save);
        }
      }
    );
    this.root.add([upgTabBtn, trpTabBtn]);

    // Independent SFX & Forge Ambience toggles
    const audioY = top + 96 * u;
    const sfxBtn = this.createButton(
      cx - 84 * u,
      audioY,
      162 * u,
      22 * u,
      save.muted ? str.workshopSfxOff : str.workshopSfxOn,
      save.muted ? 0x33221a : 0x2c4734,
      save.muted ? 0x6b4735 : 0x63c785,
      save.muted ? '#bba494' : '#e6ffef',
      10 * u,
      () => {
        this.callbacks.onToggleSfx();
        this.rebuild(save);
      }
    );
    const ambOff = save.muted || save.ambienceMuted;
    const ambBtn = this.createButton(
      cx + 84 * u,
      audioY,
      162 * u,
      22 * u,
      ambOff ? str.workshopAmbienceOff : str.workshopAmbienceOn,
      ambOff ? 0x33221a : 0x4d311c,
      ambOff ? 0x6b4735 : 0xf4a261,
      ambOff ? '#bba494' : '#ffe8c2',
      10 * u,
      () => {
        this.callbacks.onToggleAmbience();
        this.rebuild(save);
      }
    );
    this.root.add([sfxBtn, ambBtn]);

    if (this.workshopTab === 'trophies') {
      this.buildTrophiesTab(save, cx, top, u);
    } else {
      // Forged Items Codex strip (5 procedural item icons)
      const codexY = top + 124 * u;
      const codexBg = this.scene.add.graphics();
      codexBg.fillStyle(0x160d09, 0.85);
      codexBg.fillRoundedRect(cx - 167 * u, codexY - 12 * u, 334 * u, 24 * u, 7 * u);
      this.root.add(codexBg);

      const codexLabel = this.createText(
        cx - 156 * u,
        codexY,
        str.workshopCodex(save.discoveredTiers.length),
        {
          fontSize: `${Math.round(10 * u)}px`,
          fontStyle: 'bold',
          color: '#cfb39d'
        }
      ).setOrigin(0, 0.5);
      this.root.add(codexLabel);

      TIER_LIST.forEach((meta, i) => {
        const unlocked = save.discoveredTiers.includes(meta.tier);
        const ix = cx - 20 * u + i * 38 * u;
        const icon = this.scene.add
          .image(ix, codexY, getForgedItemTextureKey(meta.tier))
          .setScale(0.18 * u);
        if (!unlocked) {
          icon.setTint(0x2a1c15);
          icon.setAlpha(0.45);
        }
        this.root.add(icon);
      });

      // 5 Upgrade cards
      const cardW = 334 * u;
      const cardH = 84 * u;
      const startY = top + 183 * u;
      const gapY = 89 * u;

      UPGRADE_DEFINITIONS.forEach((def, idx) => {
        const copy = getUpgradeCopy(def.key, save.lang);
        const cardY = startY + idx * gapY;
        const lvl = save.upgrades[def.key];
        const cost = getUpgradeCost(save, def.key);
        const isMax = cost === null;

        const cardBg = this.scene.add.graphics();
        cardBg.fillStyle(0x2e1d15, 1);
        cardBg.fillRoundedRect(cx - cardW / 2, cardY - cardH / 2, cardW, cardH, 10 * u);
        cardBg.lineStyle(1.5 * u, isMax ? 0x48f0e0 : 0x6b4735, 1);
        cardBg.strokeRoundedRect(cx - cardW / 2, cardY - cardH / 2, cardW, cardH, 10 * u);
        this.root.add(cardBg);

        const leftX = cx - cardW / 2 + 12 * u;
        const head = this.createText(
          leftX,
          cardY - 32 * u,
          `${def.icon} ${copy.title}  (${str.workshopLevelTag(lvl, def.maxLevel)})`,
          {
            fontSize: `${Math.round(12.5 * u)}px`,
            fontStyle: 'bold',
            color: '#ffe5b8'
          }
        );

        const desc = this.createText(leftX, cardY - 15 * u, copy.description, {
          fontSize: `${Math.round(9.8 * u)}px`,
          color: '#cfb39d',
          wordWrap: { width: cardW - 24 * u }
        });

        this.root.add([head, desc]);

        // Bottom row of card: level pips + buy buttons
        const pipStartX = leftX + 6 * u;
        const pipY = cardY + 21 * u;
        const pipG = this.scene.add.graphics();
        for (let p = 0; p < def.maxLevel; p++) {
          pipG.fillStyle(p < lvl ? 0xffd166 : 0x4d3428, 1);
          pipG.fillRoundedRect(pipStartX + p * 18 * u, pipY - 5 * u, 13 * u, 9 * u, 3 * u);
        }
        this.root.add(pipG);

        if (isMax) {
          const maxLbl = this.createText(cx + cardW / 2 - 14 * u, pipY, str.workshopMax, {
            fontSize: `${Math.round(11.5 * u)}px`,
            fontStyle: 'bold',
            color: '#48f0e0'
          }).setOrigin(1, 0.5);
          this.root.add(maxLbl);
        } else {
          const canAffordGold = save.gold >= cost;
          const hasBp = save.blueprints > 0;
          const goldBtnW = hasBp ? 96 * u : 120 * u;
          const goldBtnX = cx + cardW / 2 - goldBtnW / 2 - 10 * u;

          const buyGoldBtn = this.createButton(
            goldBtnX,
            pipY,
            goldBtnW,
            25 * u,
            `${cost}`,
            0xd9821e,
            0xffd166,
            '#211005',
            12 * u,
            () => {
              if (buyUpgradeWithGold(save, def.key)) {
                this.callbacks.onPurchase(def.key, false);
                this.rebuild(save);
              }
            },
            !canAffordGold,
            'coin_sm'
          );
          this.root.add(buyGoldBtn);

          if (hasBp) {
            const bpBtn = this.createButton(
              goldBtnX - goldBtnW / 2 - 48 * u,
              pipY,
              86 * u,
              25 * u,
              str.workshopBlueprintBtn,
              0x4f358c,
              0x9e7bff,
              '#f4eeff',
              11 * u,
              () => {
                if (buyUpgradeWithBlueprint(save, def.key)) {
                  this.callbacks.onPurchase(def.key, true);
                  this.rebuild(save);
                }
              }
            );
            this.root.add(bpBtn);
          }
        }
      });
    }

    // Shift selector + Footer action buttons (always includes 1-tap Daily Challenge!)
    const bottomY = top + panelH - 50 * u;
    const dailyPreview = getDailyRewardPreview(save);
    const dailyLabel = dailyPreview.alreadyClaimed
      ? str.workshopDailyDoneBtn(save.dailyStreak)
      : str.workshopDailyBtn(dailyPreview.bonusGold);

    const makeDailyBtn = (bx: number, bw: number) =>
      this.createButton(
        bx,
        bottomY,
        bw,
        44 * u,
        dailyLabel,
        dailyPreview.alreadyClaimed ? 0x3b2c5c : 0x5c2f96,
        dailyPreview.alreadyClaimed ? 0x8e79c7 : 0xffd166,
        '#ffffff',
        11.5 * u,
        () => {
          this.close();
          this.callbacks.onStartDaily();
        }
      );

    if (this.midShiftMode) {
      const resumeBtn = this.createButton(
        cx - 82 * u,
        bottomY,
        156 * u,
        44 * u,
        str.workshopResume,
        0x3b7a57,
        0x7ae5a8,
        '#ffffff',
        13 * u,
        () => {
          this.close();
          this.callbacks.onResumeMidShift();
        }
      );
      this.root.add([resumeBtn, makeDailyBtn(cx + 82 * u, 156 * u)]);
    } else {
      const maxUnlocked = Math.max(save.highestUnlockedShift, save.currentShift);
      const chosen = Math.max(1, Math.min(maxUnlocked, this.selectedShift ?? save.currentShift));
      this.selectedShift = chosen;

      const selY = top + 618 * u;
      const stars = chosen <= 10 ? save.shiftStars[chosen] ?? 0 : 0;
      const starStr =
        chosen <= 10
          ? stars > 0
            ? ` ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`
            : ' ☆☆☆'
          : ' ♾️';

      const selLabel = this.createText(
        cx,
        selY,
        chosen >= 11
          ? str.workshopEndlessLabel(chosen, starStr)
          : str.workshopShiftLabel(chosen, starStr),
        {
          fontSize: `${Math.round(13 * u)}px`,
          fontStyle: 'bold',
          color: '#ffe5b8'
        }
      ).setOrigin(0.5);

      const prevBtn = this.createButton(
        cx - 134 * u,
        selY,
        44 * u,
        32 * u,
        '◀',
        0x3c271d,
        0x8a6149,
        '#ffe5b8',
        13 * u,
        () => {
          this.selectedShift = Math.max(1, chosen - 1);
          this.rebuild(save);
        },
        chosen <= 1
      );

      const nextCap = save.campaignCompleted ? Math.max(11, maxUnlocked) : Math.min(10, maxUnlocked);
      const nextBtn = this.createButton(
        cx + 134 * u,
        selY,
        44 * u,
        32 * u,
        '▶',
        0x3c271d,
        0x8a6149,
        '#ffe5b8',
        13 * u,
        () => {
          this.selectedShift = Math.min(nextCap, chosen + 1);
          this.rebuild(save);
        },
        chosen >= nextCap
      );
      this.root.add([selLabel, prevBtn, nextBtn]);

      const leftLabel =
        chosen >= 11 ? str.workshopShortEndless : str.workshopShortShift(chosen);
      const startBtn = this.createButton(
        cx - 82 * u,
        bottomY,
        156 * u,
        44 * u,
        leftLabel,
        chosen >= 11 ? 0x3b6e8c : 0xd9821e,
        chosen >= 11 ? 0x48f0e0 : 0xffd166,
        chosen >= 11 ? '#ffffff' : '#211005',
        13 * u,
        () => {
          this.close();
          this.callbacks.onStartShift(chosen);
        }
      );
      this.root.add([startBtn, makeDailyBtn(cx + 82 * u, 156 * u)]);
    }
  }

  private buildTrophiesTab(save: SaveData, cx: number, top: number, u: number): void {
    const str = getUiStrings(save.lang);
    const statuses = getAchievementStatuses(save);
    const cardW = 334 * u;
    const cardH = 72 * u;
    const startY = top + 150 * u;
    const gapY = 77 * u;

    statuses.forEach((st, idx) => {
      const cardY = startY + idx * gapY;
      const copy = getAchievementCopy(st.def, save.lang);
      const borderColor = st.claimable ? 0x7cf2a6 : st.claimed ? 0x48f0e0 : 0x6b4735;

      const cardBg = this.scene.add.graphics();
      cardBg.fillStyle(st.claimable ? 0x243b2d : 0x2e1d15, 1);
      cardBg.fillRoundedRect(cx - cardW / 2, cardY - cardH / 2, cardW, cardH, 10 * u);
      cardBg.lineStyle(st.claimable ? 2 * u : 1.5 * u, borderColor, 1);
      cardBg.strokeRoundedRect(cx - cardW / 2, cardY - cardH / 2, cardW, cardH, 10 * u);
      this.root.add(cardBg);

      const leftX = cx - cardW / 2 + 12 * u;
      const head = this.createText(leftX, cardY - 27 * u, `${st.def.icon} ${copy.title}`, {
        fontSize: `${Math.round(12 * u)}px`,
        fontStyle: 'bold',
        color: st.claimable ? '#b8ffd2' : '#ffe5b8'
      });

      const progTxt = this.createText(
        cx + cardW / 2 - 12 * u,
        cardY - 26 * u,
        `${st.current}/${st.target}`,
        {
          fontSize: `${Math.round(10.5 * u)}px`,
          fontStyle: 'bold',
          color: st.unlocked ? '#7cf2a6' : '#cfb39d'
        }
      ).setOrigin(1, 0);

      const desc = this.createText(leftX, cardY - 10 * u, copy.description, {
        fontSize: `${Math.round(9.5 * u)}px`,
        color: '#cfb39d',
        wordWrap: { width: cardW - 24 * u }
      });
      this.root.add([head, progTxt, desc]);

      // Progress bar (left)
      const barX = leftX;
      const barY = cardY + 17 * u;
      const barW = 152 * u;
      const barH = 8 * u;
      const ratio = Math.max(0, Math.min(1, st.current / Math.max(1, st.target)));
      const barG = this.scene.add.graphics();
      barG.fillStyle(0x160d09, 1);
      barG.fillRoundedRect(barX, barY - barH / 2, barW, barH, 4 * u);
      if (ratio > 0) {
        barG.fillStyle(st.claimed ? 0x48f0e0 : st.claimable ? 0x7cf2a6 : 0xffd166, 1);
        barG.fillRoundedRect(barX, barY - barH / 2, Math.max(4 * u, barW * ratio), barH, 4 * u);
      }
      this.root.add(barG);

      // Right action / reward badge
      if (st.claimed) {
        const doneLbl = this.createText(cx + cardW / 2 - 12 * u, barY, str.trophyClaimed, {
          fontSize: `${Math.round(10.5 * u)}px`,
          fontStyle: 'bold',
          color: '#48f0e0'
        }).setOrigin(1, 0.5);
        this.root.add(doneLbl);
      } else if (st.claimable) {
        const claimBtn = this.createButton(
          cx + cardW / 2 - 74 * u,
          barY,
          132 * u,
          24 * u,
          str.trophyClaimBtn(st.def.rewardGold, st.def.rewardBlueprints),
          0x2f7a4d,
          0x7cf2a6,
          '#ffffff',
          10 * u,
          () => {
            const res = claimAchievement(save, st.def.id);
            if (res.claimed) {
              this.callbacks.onClaimAchievement(
                st.def.id,
                res.rewardGold,
                res.rewardBlueprints
              );
              this.rebuild(save);
            }
          }
        );
        this.root.add(claimBtn);
      } else {
        const rewardStr =
          st.def.rewardBlueprints > 0
            ? `+${st.def.rewardGold} 🪙 +${st.def.rewardBlueprints} 📜`
            : `+${st.def.rewardGold} 🪙`;
        const rewLbl = this.createText(cx + cardW / 2 - 12 * u, barY, rewardStr, {
          fontSize: `${Math.round(10.5 * u)}px`,
          fontStyle: 'bold',
          color: '#ffd166'
        }).setOrigin(1, 0.5);
        this.root.add(rewLbl);
      }
    });
  }

  private buildVictory(
    save: SaveData,
    summary: VictorySummary,
    cx: number,
    cy: number,
    u: number
  ): void {
    const str = getUiStrings(save.lang);
    const shiftCopy = getShiftCopy(summary.shiftNumber, save.lang);
    const panelW = 342 * u;
    const panelH = 420 * u;
    const top = cy - panelH / 2;

    const panelBg = this.scene.add.graphics();
    panelBg.fillStyle(0x231610, 0.98);
    panelBg.fillRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    panelBg.lineStyle(3 * u, 0xffd166, 1);
    panelBg.strokeRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    this.root.add(panelBg);

    const isCampaignFinal = !summary.isDaily && summary.shiftNumber === 10;
    const headerText = summary.isDaily
      ? str.victoryDaily
      : isCampaignFinal
        ? str.victoryTourney
        : summary.isEndless
          ? str.victoryEndless
          : str.victoryShift(summary.shiftNumber);

    const title = this.createText(cx, top + 36 * u, headerText, {
      fontSize: `${Math.round(18 * u)}px`,
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);

    const starsEarned =
      !summary.isEndless && !summary.isDaily
        ? summary.unhappyLeft === 0
          ? '★★★'
          : summary.unhappyLeft === 1
            ? '★★☆'
            : '★☆☆'
        : '';

    const subTitle =
      summary.isDaily && summary.dailyDateKey
        ? `${getDailyModifierCopy(summary.dailyDateKey, save.lang).title} (${summary.dailyDateKey})`
        : shiftCopy.title;

    const sub = this.createText(
      cx,
      top + 64 * u,
      starsEarned ? `${subTitle}  ${starsEarned}` : subTitle,
      {
        fontSize: `${Math.round(12 * u)}px`,
        color: '#ffe680'
      }
    ).setOrigin(0.5);

    const statsText = [
      str.victoryOrders(summary.ordersCompleted),
      str.victoryGold(summary.goldEarned),
      summary.isDaily
        ? summary.dailyFirstClearToday
          ? str.victoryDailyBonus(
              summary.dailyBonusGold ?? 0,
              summary.dailyBonusBlueprints ?? 0
            )
          : str.victoryDailyReplayed
        : '',
      summary.isDaily && (summary.dailyStreak ?? 0) > 0
        ? str.victoryDailyStreak(summary.dailyStreak ?? 1)
        : '',
      summary.maxCombo >= 2 ? str.victoryCombo(summary.maxCombo) : '',
      summary.contractCompleted ? str.victoryContract : '',
      !summary.isDaily
        ? summary.blueprintsEarned > 0
          ? str.victoryBlueprints(summary.blueprintsEarned)
          : str.victoryTreasury(save.gold)
        : '',
      isCampaignFinal
        ? str.victoryUnlockedEndless
        : summary.isEndless
          ? str.victoryEndlessRecord(save.bestEndlessOrders, save.bestEndlessGold)
          : ''
    ]
      .filter(Boolean)
      .join('\n');

    const stats = this.createText(cx, top + 150 * u, statsText, {
      fontSize: `${Math.round(13 * u)}px`,
      color: '#fff3e6',
      align: 'center',
      lineSpacing: 6 * u
    }).setOrigin(0.5);

    this.root.add([title, sub, stats]);

    // Rewarded Video #3: Double shift gold
    const doubleBtn = this.createButton(
      cx,
      top + 252 * u,
      300 * u,
      46 * u,
      summary.doubleClaimed
        ? str.victoryDoubleClaimed(summary.goldEarned)
        : str.victoryDoubleBtn(summary.goldEarned),
      0x2f7a4d,
      0x7cf2a6,
      '#ffffff',
      13.5 * u,
      () => {
        void this.callbacks.onClaimDoubleGold();
      },
      summary.doubleClaimed || summary.goldEarned <= 0
    );

    const workshopBtn = this.createButton(
      cx - 78 * u,
      top + 322 * u,
      146 * u,
      44 * u,
      str.btnWorkshop,
      0x4a3126,
      0xc79557,
      '#ffe5b8',
      13.5 * u,
      () => {
        this.callbacks.onOpenWorkshop();
      }
    );

    const nextShiftNum = summary.isDaily
      ? save.currentShift
      : summary.shiftNumber >= 10
        ? 11
        : summary.shiftNumber + 1;
    const nextBtn = this.createButton(
      cx + 78 * u,
      top + 322 * u,
      146 * u,
      44 * u,
      nextShiftNum >= 11 ? str.workshopShortEndless : str.btnNextShift(nextShiftNum),
      0xd9821e,
      0xffd166,
      '#211005',
      13.5 * u,
      () => {
        this.close();
        this.callbacks.onStartShift(nextShiftNum);
      }
    );

    this.root.add([doubleBtn, workshopBtn, nextBtn]);
  }

  private buildDefeat(
    save: SaveData,
    summary: DefeatSummary,
    cx: number,
    cy: number,
    u: number
  ): void {
    const str = getUiStrings(save.lang);
    const panelW = 336 * u;
    const panelH = (summary.canSecondChance ? 396 : 336) * u;
    const top = cy - panelH / 2;

    const panelBg = this.scene.add.graphics();
    panelBg.fillStyle(0x261311, 0.98);
    panelBg.fillRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    panelBg.lineStyle(3 * u, 0xe05a47, 1);
    panelBg.strokeRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    this.root.add(panelBg);

    const title = this.createText(cx, top + 36 * u, str.defeatTitle, {
      fontSize: `${Math.round(20 * u)}px`,
      fontStyle: 'bold',
      color: '#ff7b6b'
    }).setOrigin(0.5);

    const reasonText =
      summary.reason === 'board_full' ? str.defeatBoardFull : str.defeatHeroesLeft;

    const reason = this.createText(cx, top + 82 * u, reasonText, {
      fontSize: `${Math.round(13.5 * u)}px`,
      color: '#ffd9d1',
      align: 'center',
      wordWrap: { width: panelW - 36 * u }
    }).setOrigin(0.5);

    const kept = this.createText(
      cx,
      top + 150 * u,
      str.defeatSummary(summary.ordersCompleted, summary.goldEarned, summary.blueprintsEarned),
      {
        fontSize: `${Math.round(13.5 * u)}px`,
        color: '#f5dec2',
        align: 'center',
        lineSpacing: 7 * u
      }
    ).setOrigin(0.5);

    this.root.add([title, reason, kept]);

    if (summary.canSecondChance) {
      const rescueLabel =
        summary.reason === 'board_full'
          ? str.defeatRescueBoard
          : str.defeatRescueHeroes;
      const rescueBtn = this.createButton(
        cx,
        top + 236 * u,
        302 * u,
        46 * u,
        rescueLabel,
        0x2f7a4d,
        0x7cf2a6,
        '#ffffff',
        13.5 * u,
        () => {
          void this.callbacks.onSecondChance();
        }
      );
      this.root.add(rescueBtn);
    }

    const rowY = top + (summary.canSecondChance ? 316 : 262) * u;
    const workshopBtn = this.createButton(
      cx - 78 * u,
      rowY,
      146 * u,
      46 * u,
      str.btnWorkshop,
      0x4a3126,
      0xc79557,
      '#ffe5b8',
      13.5 * u,
      () => {
        this.callbacks.onOpenWorkshop();
      }
    );

    const retryBtn = this.createButton(
      cx + 78 * u,
      rowY,
      146 * u,
      46 * u,
      str.btnRetry,
      0xd9821e,
      0xffd166,
      '#211005',
      14 * u,
      () => {
        this.close();
        if (summary.isDaily) {
          this.callbacks.onStartDaily();
        } else {
          this.callbacks.onStartShift(summary.shiftNumber);
        }
      }
    );

    this.root.add([workshopBtn, retryBtn]);
  }

  private buildHelp(save: SaveData, cx: number, cy: number, u: number): void {
    const str = getUiStrings(save.lang);
    const panelW = 352 * u;
    const panelH = 620 * u;
    const top = cy - panelH / 2;

    const panelBg = this.scene.add.graphics();
    panelBg.fillStyle(0x21140e, 0.98);
    panelBg.fillRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    panelBg.lineStyle(2.5 * u, 0xffd166, 1);
    panelBg.strokeRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    this.root.add(panelBg);

    const title = this.createText(cx, top + 28 * u, str.helpTitle, {
      fontSize: `${Math.round(18 * u)}px`,
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    this.root.add(title);

    // Visual Recipe Diagram: 3x Copper -> 1x Iron -> Iron Sword -> Gold!
    const diagY = top + 78 * u;
    const diagBg = this.scene.add.graphics();
    diagBg.fillStyle(0x2f1d14, 1);
    diagBg.fillRoundedRect(cx - 160 * u, diagY - 28 * u, 320 * u, 56 * u, 10 * u);
    diagBg.lineStyle(1.5 * u, 0x8a6149, 1);
    diagBg.strokeRoundedRect(cx - 160 * u, diagY - 28 * u, 320 * u, 56 * u, 10 * u);
    this.root.add(diagBg);

    const i1 = this.scene.add.image(cx - 126 * u, diagY, getIngotTextureKey(1)).setScale(0.28 * u);
    const i2 = this.scene.add.image(cx - 94 * u, diagY, getIngotTextureKey(1)).setScale(0.28 * u);
    const i3 = this.scene.add.image(cx - 62 * u, diagY, getIngotTextureKey(1)).setScale(0.28 * u);
    const arr1 = this.createText(cx - 32 * u, diagY, '➜', {
      fontSize: `${Math.round(16 * u)}px`,
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    const resIng = this.scene.add.image(cx + 2 * u, diagY, getIngotTextureKey(2)).setScale(0.32 * u);
    const arr2 = this.createText(cx + 38 * u, diagY, '➜', {
      fontSize: `${Math.round(16 * u)}px`,
      fontStyle: 'bold',
      color: '#7cf2a6'
    }).setOrigin(0.5);
    const resItem = this.scene.add.image(cx + 76 * u, diagY, getForgedItemTextureKey(2)).setScale(0.32 * u);
    const resCoin = this.scene.add.image(cx + 122 * u, diagY, 'coin_sm').setScale(0.75 * u);
    this.root.add([i1, i2, i3, arr1, resIng, arr2, resItem, resCoin]);

    str.helpCards.forEach((c, idx) => {
      const cyCard = top + 162 * u + idx * 92 * u;
      const g = this.scene.add.graphics();
      g.fillStyle(0x2d1c14, 1);
      g.fillRoundedRect(cx - 160 * u, cyCard - 40 * u, 320 * u, 82 * u, 10 * u);
      g.lineStyle(1.6 * u, c.border, 0.9);
      g.strokeRoundedRect(cx - 160 * u, cyCard - 40 * u, 320 * u, 82 * u, 10 * u);
      this.root.add(g);

      const hTxt = this.createText(cx - 148 * u, cyCard - 32 * u, c.title, {
        fontSize: `${Math.round(12.5 * u)}px`,
        fontStyle: 'bold',
        color: '#ffe5b8'
      });
      const bTxt = this.createText(cx - 148 * u, cyCard - 13 * u, c.body, {
        fontSize: `${Math.round(10 * u)}px`,
        color: '#e5cdb8',
        wordWrap: { width: 296 * u },
        lineSpacing: 2 * u
      });
      this.root.add([hTxt, bTxt]);
    });

    const replayBtn = this.createButton(
      cx - 82 * u,
      top + panelH - 46 * u,
      152 * u,
      44 * u,
      str.helpReplay,
      0x3b2c4a,
      0xa88fff,
      '#f0e6ff',
      12.5 * u,
      () => {
        this.close();
        this.callbacks.onReplayTutorial();
      }
    );

    const closeBtn = this.createButton(
      cx + 82 * u,
      top + panelH - 46 * u,
      152 * u,
      44 * u,
      str.helpClose,
      0x2f7a4d,
      0x7cf2a6,
      '#ffffff',
      14 * u,
      () => {
        this.close();
        this.callbacks.onResumeMidShift();
      }
    );
    this.root.add([replayBtn, closeBtn]);
  }

  private buildLeaderboard(save: SaveData, cx: number, cy: number, u: number): void {
    const str = getUiStrings(save.lang);
    const panelW = 344 * u;
    const panelH = 472 * u;
    const top = cy - panelH / 2;

    const panelBg = this.scene.add.graphics();
    panelBg.fillStyle(0x21140e, 0.98);
    panelBg.fillRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    panelBg.lineStyle(2.5 * u, 0xffd166, 1);
    panelBg.strokeRoundedRect(cx - panelW / 2, top, panelW, panelH, 16 * u);
    this.root.add(panelBg);

    const title = this.createText(cx, top + 30 * u, str.leaderboardTitle, {
      fontSize: `${Math.round(17 * u)}px`,
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    const sub = this.createText(cx, top + 54 * u, str.leaderboardSub, {
      fontSize: `${Math.round(10.5 * u)}px`,
      color: '#cfb39d'
    }).setOrigin(0.5);
    this.root.add([title, sub]);

    const medals = ['🥇', '🥈', '🥉'];
    const rowStartY = top + 96 * u;
    const rowGap = 48 * u;

    this.leaderboardEntries.forEach((entry, idx) => {
      const ry = rowStartY + idx * rowGap;
      const g = this.scene.add.graphics();
      g.fillStyle(entry.isPlayer ? 0x264231 : 0x2d1c14, 1);
      g.fillRoundedRect(cx - 154 * u, ry - 20 * u, 308 * u, 40 * u, 9 * u);
      g.lineStyle(1.5 * u, entry.isPlayer ? 0x7cf2a6 : 0x6b4735, 1);
      g.strokeRoundedRect(cx - 154 * u, ry - 20 * u, 308 * u, 40 * u, 9 * u);
      this.root.add(g);

      const rankStr = medals[entry.rank - 1] ?? `#${entry.rank}`;
      const rankTxt = this.createText(cx - 140 * u, ry, rankStr, {
        fontSize: `${Math.round(13 * u)}px`,
        fontStyle: 'bold',
        color: '#ffd166'
      }).setOrigin(0, 0.5);

      const nameTxt = this.createText(cx - 108 * u, ry, entry.name, {
        fontSize: `${Math.round(12 * u)}px`,
        fontStyle: entry.isPlayer ? 'bold' : 'normal',
        color: entry.isPlayer ? '#b8ffd2' : '#fff3e6'
      }).setOrigin(0, 0.5);

      const scoreTxt = this.createText(
        cx + 142 * u,
        ry,
        `⚔️ ${entry.orders} ${str.leaderboardOrdersUnit}  •  🪙 ${entry.gold}`,
        {
          fontSize: `${Math.round(10.5 * u)}px`,
          fontStyle: 'bold',
          color: '#ffd166'
        }
      ).setOrigin(1, 0.5);

      this.root.add([rankTxt, nameTxt, scoreTxt]);
    });

    const backBtn = this.createButton(
      cx,
      top + panelH - 42 * u,
      260 * u,
      44 * u,
      str.leaderboardBack,
      0x3b7a57,
      0x7ae5a8,
      '#ffffff',
      13.5 * u,
      () => {
        this.showWorkshop(save, this.midShiftMode, this.pendingShiftGold);
      }
    );
    this.root.add(backBtn);
  }
}
