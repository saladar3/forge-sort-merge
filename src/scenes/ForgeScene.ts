import Phaser from 'phaser';
import { SoundManager } from '../audio/SoundManager.ts';
import { countClaimableAchievements } from '../core/achievements.ts';
import { TIER_LIST, TIER_MAP, MIDSHIFT_SHELF_COSTS } from '../core/constants.ts';
import {
  createSeededRng,
  getDailyDateKey,
  getDailyModifierCopy,
  getDailyShiftConfig,
  hashDateKeyToSeed
} from '../core/daily.ts';
import { ForgeEngine, MOLTEN_DURATION_MS } from '../core/ForgeEngine.ts';
import {
  getContractLabel,
  getShiftCopy,
  getTierCopy,
  getUiStrings
} from '../core/i18n.ts';
import {
  createDefaultSave,
  getBlueprintGoldMultiplier,
  recordDailyCompletion,
  recordShiftCompletion,
  recordShiftLoss,
  type DailyCompletionResult
} from '../core/SaveManager.ts';
import type {
  ForgeEvent,
  HeroOrder,
  Ingot,
  IngotTier,
  SaveData,
  UpgradeKey
} from '../core/types.ts';
import {
  ensureProceduralTextures,
  getForgedItemTextureKey,
  getIngotTextureKey
} from '../gfx/TextureFactory.ts';
import type { PlatformSDK } from '../sdk/PlatformSDK.ts';
import {
  computeLayout,
  getHeroCardRects,
  getShelfCellWorldPos,
  type Rect,
  type ResponsiveLayout
} from '../ui/Layout.ts';
import { WorkshopOverlay } from '../ui/WorkshopOverlay.ts';

export interface SceneBootData {
  sdk: PlatformSDK;
  save: SaveData;
  sound: SoundManager;
}

interface IngotView {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  moltenGfx: Phaser.GameObjects.Graphics;
  moltenTag: Phaser.GameObjects.Text;
  label: Phaser.GameObjects.Text;
  ingot: Ingot;
  shelfId: number;
  cellIndex: number;
}

export class ForgeScene extends Phaser.Scene {
  private sdk!: PlatformSDK;
  private save!: SaveData;
  private soundMgr!: SoundManager;
  private engine!: ForgeEngine;
  private layout!: ResponsiveLayout;
  private overlay!: WorkshopOverlay;

  private bgForgeImg!: Phaser.GameObjects.Image;
  private bgWallTile!: Phaser.GameObjects.TileSprite;
  private bgGraphics!: Phaser.GameObjects.Graphics;
  private sidePanelsLayer!: Phaser.GameObjects.Container;
  private hudLayer!: Phaser.GameObjects.Container;
  private heroLayer!: Phaser.GameObjects.Container;
  private shelfLayer!: Phaser.GameObjects.Container;
  private boosterLayer!: Phaser.GameObjects.Container;
  private furnaceLayer!: Phaser.GameObjects.Container;
  private ingotLayer!: Phaser.GameObjects.Container;
  private tutorialLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;

  private ingotViews = new Map<string, IngotView>();
  private selectedIngotId: string | null = null;
  private draggingIngotId: string | null = null;
  private dragStartPos = { x: 0, y: 0 };

  private shelfHitZones: {
    shelfId: number;
    rect: Rect;
    highlightGfx: Phaser.GameObjects.Graphics;
    pairBadge: Phaser.GameObjects.Text;
  }[] = [];
  private heroHitZones: {
    slotIndex: number;
    rect: Rect;
    timerBar: Phaser.GameObjects.Graphics;
    timerBg: Phaser.GameObjects.Graphics;
    highlightGfx: Phaser.GameObjects.Graphics;
    portrait: Phaser.GameObjects.Image;
    moodBadge: Phaser.GameObjects.Text;
    basePortraitX: number;
    basePortraitY: number;
  }[] = [];
  private urgentWarnedOrderIds = new Set<string>();
  private hoveredHeroTier: number | null = null;
  private hoveredIngotTier: IngotTier | null = null;
  private sideChainRowHighlights = new Map<IngotTier, Phaser.GameObjects.Graphics>();
  private flameSprites: { img: Phaser.GameObjects.Image; baseScaleY: number; phase: number }[] = [];
  private furnaceBarFill!: Phaser.GameObjects.Graphics;
  private conveyorRollersGfx!: Phaser.GameObjects.Graphics;
  private feverFrameGfx!: Phaser.GameObjects.Graphics;
  private comboText!: Phaser.GameObjects.Text;
  private comboBarGfx!: Phaser.GameObjects.Graphics;
  private shiftDoubleClaimed = false;
  private shiftResultsBanked = false;
  private lastDailyResult: DailyCompletionResult | null = null;
  private rollerPhase = 0;
  private isPaused = false;
  private sdkPaused = false;
  private adPending = false;
  private tutorialTween: Phaser.Tweens.Tween | null = null;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emberEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor() {
    super('ForgeScene');
  }

  public init(data: SceneBootData): void {
    this.sdk = data.sdk;
    this.save = data.save;
    this.soundMgr = data.sound;
  }

  public preload(): void {
    this.load.image('bg_forge', './assets/bg_forge.webp');
    const heroKeys = [
      'hero_knight',
      'hero_ranger',
      'hero_mage',
      'hero_paladin',
      'hero_royal_envoy',
      'hero_siege_commander'
    ];
    for (const k of heroKeys) {
      this.load.image(k, `./assets/${k}.webp`);
    }
    for (let t = 1; t <= 5; t++) {
      this.load.image(`item_${t}`, `./assets/item_${t}.webp`);
      this.load.image(`ingot_${t}`, `./assets/ingot_${t}.webp`);
    }
    this.load.image('magnet_icon', './assets/magnet_icon.webp');
    this.load.image('hammer_icon', './assets/hammer_icon.webp');
  }

  public create(): void {
    ensureProceduralTextures(this);
    this.layout = computeLayout(this.scale.width, this.scale.height);

    this.bgWallTile = this.add
      .tileSprite(0, 0, this.scale.width, this.scale.height, 'forge_wall_tile')
      .setOrigin(0, 0)
      .setDepth(0);
    if (this.textures.exists('bg_forge')) {
      this.bgForgeImg = this.add
        .image(this.scale.width / 2, this.scale.height / 2, 'bg_forge')
        .setDepth(0.5);
    }
    this.bgGraphics = this.add.graphics().setDepth(1);
    this.feverFrameGfx = this.add.graphics().setDepth(15);
    this.sidePanelsLayer = this.add.container(0, 0).setDepth(5);
    this.hudLayer = this.add.container(0, 0).setDepth(20);
    this.heroLayer = this.add.container(0, 0).setDepth(25);
    this.shelfLayer = this.add.container(0, 0).setDepth(30);
    this.boosterLayer = this.add.container(0, 0).setDepth(35);
    this.furnaceLayer = this.add.container(0, 0).setDepth(35);
    this.ingotLayer = this.add.container(0, 0).setDepth(100);
    this.tutorialLayer = this.add.container(0, 0).setDepth(250);
    this.fxLayer = this.add.container(0, 0).setDepth(300);

    this.emberEmitter = this.add
      .particles(this.layout.furnaceRect.x, this.layout.furnaceRect.y + 30 * this.layout.u, 'ember', {
        x: { min: -140 * this.layout.u, max: 140 * this.layout.u },
        speedY: { min: -55, max: -22 },
        speedX: { min: -12, max: 12 },
        scale: { start: 0.9, end: 0.1 },
        alpha: { start: 0.55, end: 0 },
        lifespan: 2100,
        frequency: 260
      })
      .setDepth(2);

    this.sparkEmitter = this.add
      .particles(0, 0, 'spark', {
        speed: { min: 60, max: 210 },
        scale: { start: 0.9, end: 0 },
        alpha: { start: 1, end: 0 },
        lifespan: 420,
        tint: [0xffd166, 0xff7b29, 0xffffff],
        blendMode: 'ADD',
        emitting: false
      })
      .setDepth(310);

    this.overlay = new WorkshopOverlay(this, this.layout, {
      onStartShift: (shiftNum) => {
        this.bankPendingLossIfNeeded();
        this.soundMgr.playButtonClick();
        if (shiftNum >= 3) {
          void this.sdk.showInterstitialBetweenShifts().then(() => {
            this.startShift(shiftNum);
          });
        } else {
          this.startShift(shiftNum);
        }
      },
      onStartDaily: () => {
        this.bankPendingLossIfNeeded();
        this.soundMgr.playButtonClick();
        this.startDailyChallenge();
      },
      onResumeMidShift: () => {
        this.soundMgr.playButtonClick();
        this.isPaused = false;
        this.sdk.gameplayStart();
      },
      onOpenWorkshop: () => {
        this.bankPendingLossIfNeeded();
        this.soundMgr.playButtonClick();
        this.isPaused = true;
        this.overlay.showWorkshop(this.save, false);
      },
      onOpenLeaderboard: async () => {
        this.soundMgr.playButtonClick();
        const openedNative = await this.sdk.openNativeLeaderboard();
        if (!openedNative) {
          const entries = await this.sdk.fetchEndlessLeaderboard(this.save, this.save.lang);
          this.overlay.showLeaderboard(this.save, entries);
        }
      },
      onClaimDoubleGold: async () => {
        await this.handleClaimDoubleGold();
      },
      onSecondChance: async () => {
        await this.handleSecondChance();
      },
      onPurchase: (_key: UpgradeKey) => {
        this.soundMgr.playCoins();
        void this.sdk.saveProgress(this.save);
        this.rebuildStaticPanels();
        this.rebuildHud();
      },
      onClaimAchievement: () => {
        this.soundMgr.playContractComplete();
        void this.sdk.saveProgress(this.save);
        this.rebuildStaticPanels();
        this.rebuildHud();
      },
      onToggleLang: () => {
        this.soundMgr.playButtonClick();
        this.save.lang = this.save.lang === 'ru' ? 'en' : 'ru';
        this.syncDocumentTitle();
        void this.sdk.saveProgress(this.save);
        this.fullRedraw();
      },
      onToggleSfx: () => {
        const nextMute = !this.soundMgr.isMuted();
        this.soundMgr.setUserMuted(nextMute);
        this.save.muted = nextMute;
        if (!nextMute) {
          this.soundMgr.playButtonClick();
        }
        void this.sdk.saveProgress(this.save);
        this.rebuildHud();
      },
      onToggleAmbience: () => {
        if (this.save.muted) {
          this.save.muted = false;
          this.soundMgr.setUserMuted(false);
          this.save.ambienceMuted = false;
          this.soundMgr.setAmbienceMuted(false);
        } else {
          const nextAmb = !this.save.ambienceMuted;
          this.save.ambienceMuted = nextAmb;
          this.soundMgr.setAmbienceMuted(nextAmb);
        }
        this.soundMgr.playButtonClick();
        void this.sdk.saveProgress(this.save);
        this.rebuildHud();
      },
      onResetProgress: () => {
        this.soundMgr.playButtonClick();
        const fresh = createDefaultSave(this.save.lang);
        Object.assign(this.save, fresh);
        void this.sdk.saveProgress(this.save);
        this.startShift(1);
      },
      onReplayTutorial: () => {
        this.soundMgr.playButtonClick();
        this.save.tutorialCompleted = false;
        void this.sdk.saveProgress(this.save);
        this.startShift(1);
      }
    });

    // Require 8px movement before drag starts so taps select cleanly without firing dragstart
    this.input.dragDistanceThreshold = 8;

    // Global first-gesture Web Audio unlock
    this.input.on('pointerdown', () => {
      this.soundMgr.unlock();
    });

    // PC Keyboard Shortcuts (Space = batch, M = magnet, H = hammer, Esc = workshop)
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (this.adPending) return;
      if (event.code === 'Escape') {
        if (this.overlay.isOpen()) {
          const mode = this.overlay.getMode();
          if ((mode === 'workshop' || mode === 'help' || mode === 'leaderboard') && this.engine.getState().status === 'playing') {
            this.overlay.close();
            this.isPaused = false;
            this.sdk.gameplayStart();
          }
        } else {
          this.isPaused = true;
          this.sdk.gameplayStop();
          this.overlay.showWorkshop(this.save, true, this.engine.getState().shiftGoldEarned);
        }
        return;
      }
      if (this.overlay.isOpen() || this.isPaused) return;
      if (event.code === 'Space') {
        event.preventDefault();
        const st = this.engine.getState();
        const before = new Set(this.ingotViews.keys());
        const evs = this.engine.triggerNewBatch(st.elapsedMs);
        this.processEngineEvents(evs, before);
      } else if (event.code === 'KeyM') {
        void this.handleMagnetClick();
      } else if (event.code === 'KeyH') {
        const evs = this.engine.useAutoHammer();
        this.processEngineEvents(evs);
      }
    });

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.handleResize(gameSize.width, gameSize.height);
    });

    this.syncDocumentTitle();
    this.startShift(this.save.currentShift);

    this.sdk.onAudioPause((paused) => {
      this.sdkPaused = paused;
    });

    this.sdk.gameReady();
    this.sdk.gameplayStart();
    this.exposeDebugHandle();
    this.dismissPreloader();
  }

  private dismissPreloader(): void {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('forge-preloader');
    if (!el) return;
    el.classList.add('fade-out');
    setTimeout(() => el.remove(), 320);
  }

  private clearIngotViews(): void {
    for (const view of this.ingotViews.values()) {
      view.container.destroy();
    }
    this.ingotViews.clear();
  }

  public startShift(shiftNumber: number): void {
    this.overlay.close();
    this.clearIngotViews();
    this.selectedIngotId = null;
    this.draggingIngotId = null;
    this.hoveredIngotTier = null;
    this.hoveredHeroTier = null;
    this.urgentWarnedOrderIds.clear();
    this.shiftDoubleClaimed = false;
    this.shiftResultsBanked = false;
    this.lastDailyResult = null;
    this.isPaused = false;

    this.save.currentShift = shiftNumber;
    this.engine = new ForgeEngine(shiftNumber, this.save);
    void this.sdk.saveProgress(this.save);

    this.fullRedraw();
    this.sdk.gameplayStart();
  }

  public startDailyChallenge(dateKey: string = getDailyDateKey()): void {
    this.overlay.close();
    this.clearIngotViews();
    this.selectedIngotId = null;
    this.draggingIngotId = null;
    this.hoveredIngotTier = null;
    this.hoveredHeroTier = null;
    this.urgentWarnedOrderIds.clear();
    this.shiftDoubleClaimed = false;
    this.shiftResultsBanked = false;
    this.lastDailyResult = null;
    this.isPaused = false;

    const config = getDailyShiftConfig(dateKey);
    const rng = createSeededRng(hashDateKeyToSeed(dateKey));
    this.engine = new ForgeEngine(config, this.save, rng);

    this.fullRedraw();
    this.sdk.gameplayStart();
  }

  private handleResize(width: number, height: number): void {
    this.layout = computeLayout(width, height);
    this.overlay.setLayout(this.layout);
    if (this.emberEmitter) {
      this.emberEmitter.setPosition(
        this.layout.furnaceRect.x,
        this.layout.furnaceRect.y + 30 * this.layout.u
      );
    }
    this.fullRedraw();
  }

  private makeText(
    x: number,
    y: number,
    text: string,
    style: Phaser.Types.GameObjects.Text.TextStyle
  ): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, text, {
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      ...style
    });
    t.setResolution(Math.min(window.devicePixelRatio || 1, 2));
    return t;
  }

  private fullRedraw(): void {
    this.drawBackground();
    this.rebuildStaticPanels();
    this.rebuildHud();
    this.rebuildHeroes();
    this.rebuildShelves();
    this.rebuildBoosters();
    this.rebuildFurnace();
    this.syncIngotViews(false);
    this.rebuildTutorial();
  }

  private drawBackground(): void {
    const { width, height, stageX, stageY, stageW, stageH, u } = this.layout;
    if (this.bgWallTile) {
      this.bgWallTile.setSize(width, height);
    }
    if (this.bgForgeImg) {
      const tex = this.textures.get('bg_forge').getSourceImage();
      const tw = (tex as HTMLImageElement).width || 1152;
      const th = (tex as HTMLImageElement).height || 864;
      const coverScale = Math.max(width / tw, height / th);
      this.bgForgeImg
        .setPosition(width / 2, height / 2)
        .setScale(coverScale);
    }
    const g = this.bgGraphics;
    g.clear();

    // Subtle warm darkening so foreground shelves & ingots stay ultra-crisp over hand-painted forge art
    g.fillStyle(0x120906, 0.34);
    g.fillRect(0, 0, width, height);

    // Translucent warm board frame letting stone forge walls & firelight breathe through
    g.fillStyle(0x160c08, 0.62);
    g.fillRoundedRect(stageX + 2 * u, stageY + 2 * u, stageW - 4 * u, stageH - 4 * u, 14 * u);
    g.lineStyle(2.5 * u, 0xc98c4d, 0.9);
    g.strokeRoundedRect(stageX + 2 * u, stageY + 2 * u, stageW - 4 * u, stageH - 4 * u, 14 * u);
  }

  private syncDocumentTitle(): void {
    if (typeof document !== 'undefined') {
      document.title = getUiStrings(this.save.lang).pageTitle;
    }
  }

  private rebuildStaticPanels(): void {
    this.sidePanelsLayer.removeAll(true);
    this.sideChainRowHighlights.clear();
    const { isDesktopWide, leftPanel, rightPanel } = this.layout;
    if (!isDesktopWide || !leftPanel || !rightPanel) return;
    const str = getUiStrings(this.save.lang);

    // Left Panel: Merge Ladder & Controls Guide
    const lp = this.add.graphics();
    lp.fillStyle(0x21150f, 0.94);
    lp.fillRoundedRect(leftPanel.x - leftPanel.w / 2, leftPanel.y - leftPanel.h / 2, leftPanel.w, leftPanel.h, 14);
    lp.lineStyle(2, 0x6b4735, 1);
    lp.strokeRoundedRect(leftPanel.x - leftPanel.w / 2, leftPanel.y - leftPanel.h / 2, leftPanel.w, leftPanel.h, 14);
    this.sidePanelsLayer.add(lp);

    const lTitle = this.makeText(leftPanel.x, leftPanel.y - leftPanel.h / 2 + 26, str.sideChainTitle, {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);
    this.sidePanelsLayer.add(lTitle);

    TIER_LIST.forEach((meta, idx) => {
      const tCopy = getTierCopy(meta.tier, this.save.lang);
      const ry = leftPanel.y - leftPanel.h / 2 + 76 + idx * 52;
      const rowHl = this.add.graphics();
      this.sideChainRowHighlights.set(meta.tier, rowHl);
      const icon = this.add.image(leftPanel.x - leftPanel.w / 2 + 30, ry, getIngotTextureKey(meta.tier)).setScale(0.28);
      const itemIcon = this.add.image(leftPanel.x - leftPanel.w / 2 + 64, ry, getForgedItemTextureKey(meta.tier)).setScale(0.26);
      const txt = this.makeText(
        leftPanel.x - leftPanel.w / 2 + 88,
        ry - 16,
        `${meta.roman}. ${tCopy.name}\n${tCopy.orderItem} (+${meta.baseGold})`,
        {
          fontSize: '11.5px',
          color: '#f5dec2',
          lineSpacing: 3
        }
      );
      this.sidePanelsLayer.add([rowHl, icon, itemIcon, txt]);
    });

    const tip = this.makeText(
      leftPanel.x,
      leftPanel.y + leftPanel.h / 2 - 76,
      str.sideTips,
      {
        fontSize: '11.5px',
        color: '#cfb39d',
        align: 'center',
        lineSpacing: 4
      }
    ).setOrigin(0.5);
    this.sidePanelsLayer.add(tip);

    // Right Panel: Live Shift Journal & Upgrades
    const rp = this.add.graphics();
    rp.fillStyle(0x21150f, 0.94);
    rp.fillRoundedRect(rightPanel.x - rightPanel.w / 2, rightPanel.y - rightPanel.h / 2, rightPanel.w, rightPanel.h, 14);
    rp.lineStyle(2, 0x6b4735, 1);
    rp.strokeRoundedRect(rightPanel.x - rightPanel.w / 2, rightPanel.y - rightPanel.h / 2, rightPanel.w, rightPanel.h, 14);
    this.sidePanelsLayer.add(rp);

    const state = this.engine.getState();
    const shiftCopy =
      state.shift.isDaily && state.shift.dailyDateKey
        ? getDailyModifierCopy(state.shift.dailyDateKey, this.save.lang)
        : getShiftCopy(state.shift.shiftNumber, this.save.lang);
    const rTitle = this.makeText(rightPanel.x, rightPanel.y - rightPanel.h / 2 + 26, str.sideJournalTitle, {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#ffd166'
    }).setOrigin(0.5);

    const bpPct = Math.round((getBlueprintGoldMultiplier(this.save) - 1) * 100);
    const c = state.contract;
    const contractLine = c
      ? c.completed
        ? str.contractDone(getContractLabel(c, this.save.lang))
        : str.contractActive(c.rewardGold, getContractLabel(c, this.save.lang))
      : '';

    const lines = [
      shiftCopy.title,
      shiftCopy.subtitle,
      '',
      contractLine,
      '',
      str.journalTreasury(this.save.gold, state.shiftGoldEarned),
      str.journalBlueprints(this.save.blueprints + state.shiftBlueprintsEarned, bpPct),
      str.journalCodex(this.save.discoveredTiers.length),
      str.journalTotals(
        this.save.stats.totalOrders + state.ordersCompleted,
        Math.max(this.save.stats.bestCombo, state.maxComboInShift, 1)
      ),
      '',
      str.journalUpgrades1(this.save.upgrades.shelfExpand, this.save.upgrades.furnaceHeat),
      str.journalUpgrades2(this.save.upgrades.smeltSpeed, this.save.upgrades.magnet),
      str.journalUpgrades3(this.save.upgrades.autoHammer),
      '',
      this.save.campaignCompleted
        ? str.journalEndlessRecord(this.save.bestEndlessOrders, this.save.bestEndlessGold)
        : str.journalUnlockEndless
    ].join('\n');

    const rBody = this.makeText(rightPanel.x, rightPanel.y + 14, lines, {
      fontSize: '11.5px',
      color: '#ebd4be',
      align: 'center',
      wordWrap: { width: rightPanel.w - 24 },
      lineSpacing: 4
    }).setOrigin(0.5);

    this.sidePanelsLayer.add([rTitle, rBody]);
  }

  private drawPill(
    layer: Phaser.GameObjects.Container,
    r: Rect,
    fill: number,
    stroke: number,
    radius = 8
  ): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(fill, 1);
    g.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, radius * this.layout.u);
    g.lineStyle(1.5 * this.layout.u, stroke, 1);
    g.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, radius * this.layout.u);
    layer.add(g);
    return g;
  }

  private rebuildHud(): void {
    this.hudLayer.removeAll(true);
    const { hud, u } = this.layout;
    const state = this.engine.getState();

    // 1. Shift Badge
    this.drawPill(
      this.hudLayer,
      hud.shiftBadge,
      state.shift.isDaily ? 0x3e2466 : state.shift.isBossEvent ? 0x5c1a1b : 0x322017,
      state.shift.isDaily ? 0xffd166 : state.shift.isBossEvent ? 0xff9f43 : 0x8f623e
    );
    const str = getUiStrings(this.save.lang);
    const shiftStr = state.shift.isDaily
      ? str.hudDailyBadge
      : state.shift.isEndless
        ? `♾️ ${state.shift.shiftNumber}`
        : str.hudShiftBadge(state.shift.shiftNumber);
    const shiftTxt = this.makeText(hud.shiftBadge.x, hud.shiftBadge.y, shiftStr, {
      fontSize: `${Math.round(11 * u)}px`,
      fontStyle: 'bold',
      color: '#ffe5b8'
    }).setOrigin(0.5);
    this.hudLayer.add(shiftTxt);

    // 2. Orders Progress Badge
    this.drawPill(this.hudLayer, hud.orderBadge, 0x2c1d16, 0x8f623e);
    const ordStr = state.shift.isEndless
      ? `⚔️ ${state.ordersCompleted}`
      : `⚔️ ${state.ordersCompleted}/${state.shift.targetOrders}`;
    const ordTxt = this.makeText(hud.orderBadge.x, hud.orderBadge.y, ordStr, {
      fontSize: `${Math.round(11.5 * u)}px`,
      fontStyle: 'bold',
      color: '#9bf2b8'
    }).setOrigin(0.5);
    this.hudLayer.add(ordTxt);

    // 3. Gold + Blueprints Badge (with crisp golden procedural coin icon)
    this.drawPill(this.hudLayer, hud.goldBadge, 0x2c1d16, 0xd49b4b);
    const totalGold = this.engine.getAvailableGold();
    const totalBp = this.save.blueprints + state.shiftBlueprintsEarned;
    const coinImg = this.add
      .image(
        hud.goldBadge.x - hud.goldBadge.w * 0.27,
        totalBp > 0 ? hud.goldBadge.y - 6 * u : hud.goldBadge.y,
        'coin_sm'
      )
      .setScale((totalBp > 0 ? 0.44 : 0.54) * u);
    const goldTxt = this.makeText(
      hud.goldBadge.x + 8 * u,
      totalBp > 0 ? hud.goldBadge.y - 6 * u : hud.goldBadge.y,
      `${totalGold}`,
      {
        fontSize: `${Math.round(totalBp > 0 ? 10.5 * u : 12 * u)}px`,
        fontStyle: 'bold',
        color: '#ffd166',
        align: 'center'
      }
    ).setOrigin(0.5);
    this.hudLayer.add([coinImg, goldTxt]);
    if (totalBp > 0) {
      const bpTxt = this.makeText(
        hud.goldBadge.x,
        hud.goldBadge.y + 8 * u,
        `📜 ${totalBp}`,
        {
          fontSize: `${Math.round(9 * u)}px`,
          fontStyle: 'bold',
          color: '#a8d8ff'
        }
      ).setOrigin(0.5);
      this.hudLayer.add(bpTxt);
    }

    // 4. Help ("?") Button — opens illustrated How-To-Play guide anytime
    this.drawPill(this.hudLayer, hud.helpBtn, 0x293b5c, 0x7cb8ff);
    const helpTxt = this.makeText(hud.helpBtn.x, hud.helpBtn.y, '?', {
      fontSize: `${Math.round(16 * u)}px`,
      fontStyle: 'bold',
      color: '#e6f2ff'
    }).setOrigin(0.5);
    const helpHit = this.add
      .zone(hud.helpBtn.x, hud.helpBtn.y, Math.max(38, hud.helpBtn.w), Math.max(40, hud.helpBtn.h))
      .setInteractive({ useHandCursor: true });
    helpHit.on('pointerup', () => {
      if (this.overlay.isOpen()) return;
      this.soundMgr.playButtonClick();
      this.isPaused = true;
      this.sdk.gameplayStop();
      this.overlay.showHelp(this.save);
    });
    this.hudLayer.add([helpTxt, helpHit]);

    // 5. Mute Button
    this.drawPill(this.hudLayer, hud.muteBtn, 0x332219, 0x8a6149);
    const muteTxt = this.makeText(
      hud.muteBtn.x,
      hud.muteBtn.y,
      this.soundMgr.isMuted() ? '🔇' : '🔊',
      { fontSize: `${Math.round(15 * u)}px` }
    ).setOrigin(0.5);
    const muteHit = this.add
      .zone(hud.muteBtn.x, hud.muteBtn.y, Math.max(38, hud.muteBtn.w), Math.max(40, hud.muteBtn.h))
      .setInteractive({ useHandCursor: true });
    muteHit.on('pointerup', () => {
      const nextMute = !this.soundMgr.isMuted();
      this.soundMgr.setUserMuted(nextMute);
      this.save.muted = nextMute;
      void this.sdk.saveProgress(this.save);
      this.rebuildHud();
    });
    this.hudLayer.add([muteTxt, muteHit]);

    // 5. Workshop Button
    this.drawPill(this.hudLayer, hud.workshopBtn, 0x422a1b, 0xd49b4b);
    const wsTxt = this.makeText(hud.workshopBtn.x, hud.workshopBtn.y, '⚒️', {
      fontSize: `${Math.round(16 * u)}px`
    }).setOrigin(0.5);
    const wsHit = this.add
      .zone(
        hud.workshopBtn.x,
        hud.workshopBtn.y,
        Math.max(42, hud.workshopBtn.w),
        Math.max(42, hud.workshopBtn.h)
      )
      .setInteractive({ useHandCursor: true });
    wsHit.on('pointerup', () => {
      if (this.overlay.isOpen()) return;
      this.isPaused = true;
      this.sdk.gameplayStop();
      this.overlay.showWorkshop(this.save, true, this.engine.getState().shiftGoldEarned);
    });
    this.hudLayer.add([wsTxt, wsHit]);

    // Notification badge on Workshop button when any Trophy reward is ready to claim
    const claimableTrophies = countClaimableAchievements(this.save);
    if (claimableTrophies > 0) {
      const bx = hud.workshopBtn.x + hud.workshopBtn.w * 0.42;
      const by = hud.workshopBtn.y - hud.workshopBtn.h * 0.42;
      const dot = this.add.circle(bx, by, 8 * u, 0x2f9e5b, 1).setStrokeStyle(1.5 * u, 0xb8ffd2, 1);
      const dotTxt = this.makeText(bx, by, `${claimableTrophies}`, {
        fontSize: `${Math.round(9.5 * u)}px`,
        fontStyle: 'bold',
        color: '#ffffff'
      }).setOrigin(0.5);
      this.hudLayer.add([dot, dotTxt]);
    }

    // 6. Sub-HUD: Combo Bar + Patience Hearts
    this.drawPill(this.hudLayer, hud.comboBar, 0x261912, 0x5c3e2e, 7);
    this.comboBarGfx = this.add.graphics();
    this.hudLayer.add(this.comboBarGfx);

    this.comboText = this.makeText(hud.comboBar.x, hud.comboBar.y, '', {
      fontSize: `${Math.round(11 * u)}px`,
      fontStyle: 'bold',
      color: '#ffe5b8'
    }).setOrigin(0.5);
    this.hudLayer.add(this.comboText);
    this.updateComboBarVisual();

    // Patience indicator
    const danger = state.unhappyLeft >= 2;
    this.drawPill(
      this.hudLayer,
      hud.patienceBadge,
      danger ? 0x521b1b : 0x261912,
      danger ? 0xff6b6b : 0x5c3e2e,
      7
    );
    const remLives = Math.max(0, state.maxUnhappy - state.unhappyLeft);
    const hearts = '❤️'.repeat(remLives) + '🖤'.repeat(state.unhappyLeft);
    const patTxt = this.makeText(
      hud.patienceBadge.x,
      hud.patienceBadge.y,
      `${hearts} ${remLives}/${state.maxUnhappy}`,
      {
        fontSize: `${Math.round(10.5 * u)}px`,
        fontStyle: 'bold',
        color: danger ? '#ffb3b3' : '#f0d8c4'
      }
    ).setOrigin(0.5);
    this.hudLayer.add(patTxt);

    // Endless cashout button once >= 5 orders served
    if (this.engine.canCashOutEndless()) {
      const r = hud.endlessCashoutBtn;
      this.drawPill(this.hudLayer, r, 0x3b276b, 0x48f0e0, 8);
      const txt = this.makeText(r.x, r.y, str.endlessCashoutBtn, {
        fontSize: `${Math.round(10.5 * u)}px`,
        fontStyle: 'bold',
        color: '#e8fffc'
      }).setOrigin(0.5);
      const hit = this.add
        .zone(r.x, r.y, r.w, Math.max(28, r.h))
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        const events = this.engine.cashOutEndless();
        this.processEngineEvents(events);
      });
      this.hudLayer.add([txt, hit]);
    }
  }

  private updateComboBarVisual(): void {
    if (!this.comboBarGfx || !this.comboText) return;
    const state = this.engine.getState();
    const { hud, u, stageX, stageY, stageW, stageH } = this.layout;
    const comboBar = hud.comboBar;
    const g = this.comboBarGfx;
    g.clear();

    // Update pulsing golden Fever border around the main stage
    if (this.feverFrameGfx) {
      this.feverFrameGfx.clear();
      if (state.feverRemainingMs > 0) {
        const pulse = 0.55 + 0.4 * Math.sin(state.elapsedMs * 0.012);
        this.feverFrameGfx.lineStyle(4 * u, 0xffd166, pulse);
        this.feverFrameGfx.strokeRoundedRect(
          stageX + 3 * u,
          stageY + 3 * u,
          stageW - 6 * u,
          stageH - 6 * u,
          14 * u
        );
      }
    }

    const elapsedSinceMerge = state.elapsedMs - state.lastMergeAtMs;
    const activeCombo =
      state.comboCount >= 2 && elapsedSinceMerge <= state.comboWindowMs;

    const str = getUiStrings(this.save.lang);
    if (state.feverRemainingMs > 0) {
      const ratio = Math.max(0, Math.min(1, state.feverRemainingMs / 10_000));
      g.fillStyle(0xff9f1c, 0.92);
      g.fillRoundedRect(
        comboBar.x - comboBar.w / 2 + 2 * u,
        comboBar.y - comboBar.h / 2 + 2 * u,
        Math.max(4 * u, (comboBar.w - 4 * u) * ratio),
        comboBar.h - 4 * u,
        5 * u
      );
      this.comboText.setFontSize(Math.round(10 * u));
      this.comboText.setText(
        activeCombo
          ? str.feverComboBanner(this.engine.getComboMultiplierAt(state.elapsedMs))
          : str.feverBanner(Math.ceil(state.feverRemainingMs / 1000))
      );
      this.comboText.setColor('#241206');
    } else if (activeCombo) {
      const ratio = Math.max(0, 1 - elapsedSinceMerge / state.comboWindowMs);
      const mult = this.engine.getComboMultiplierAt(state.elapsedMs);
      g.fillStyle(0xe8731e, 0.85);
      g.fillRoundedRect(
        comboBar.x - comboBar.w / 2 + 2 * u,
        comboBar.y - comboBar.h / 2 + 2 * u,
        Math.max(4 * u, (comboBar.w - 4 * u) * ratio),
        comboBar.h - 4 * u,
        5 * u
      );
      this.comboText.setFontSize(Math.round(10 * u));
      this.comboText.setText(str.comboBanner(mult));
      this.comboText.setColor('#ffffff');
    } else {
      // Subtle Fever charge progress bar behind idle text
      if (state.feverCharge > 0) {
        const fRatio = Math.min(1, state.feverCharge / 100);
        g.fillStyle(0x9e4718, 0.55);
        g.fillRoundedRect(
          comboBar.x - comboBar.w / 2 + 2 * u,
          comboBar.y - comboBar.h / 2 + 2 * u,
          Math.max(4 * u, (comboBar.w - 4 * u) * fRatio),
          comboBar.h - 4 * u,
          5 * u
        );
      }

      this.comboText.setFontSize(Math.round(10 * u));
      if (state.shift.isDaily && state.shift.dailyDateKey) {
        const modCopy = getDailyModifierCopy(state.shift.dailyDateKey, this.save.lang);
        this.comboText.setText(str.dailyBanner(modCopy.title));
        this.comboText.setColor('#ffe082');
      } else if (state.shift.isBossEvent) {
        this.comboText.setText(
          state.shift.shiftNumber === 5
            ? str.bossSiegeBanner
            : state.shift.shiftNumber === 10
              ? str.bossTourneyBanner
              : str.endlessBanner(this.save.bestEndlessOrders)
        );
        this.comboText.setColor('#ffd166');
      } else if (state.feverCharge >= 40) {
        this.comboText.setText(str.feverChargeBanner(state.feverCharge));
        this.comboText.setColor('#ffe5b8');
      } else {
        this.comboText.setText(str.idleBanner);
        this.comboText.setColor('#d8bea8');
      }
    }
  }

  private rebuildHeroes(): void {
    this.heroLayer.removeAll(true);
    this.heroHitZones = [];
    const state = this.engine.getState();
    const { u } = this.layout;
    const str = getUiStrings(this.save.lang);
    const rects = getHeroCardRects(this.layout, state.heroes.length);

    rects.forEach((r, idx) => {
      const hero = state.heroes[idx];
      const cardG = this.add.graphics();

      if (!hero) {
        cardG.fillStyle(0x281a14, 0.7);
        cardG.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 11 * u);
        cardG.lineStyle(1.5 * u, 0x4d3428, 0.8);
        cardG.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 11 * u);
        const waitTxt = this.makeText(r.x, r.y, str.heroWaiting, {
          fontSize: `${Math.round(11 * u)}px`,
          color: '#9c816d',
          align: 'center'
        }).setOrigin(0.5);
        this.heroLayer.add([cardG, waitTxt]);
        return;
      }

      const isPendingRoyal = hero.offerState === 'pending_choice';
      const canQuickDeliver = !isPendingRoyal && this.engine.canQuickDeliverToHero(idx);
      const isPinned = state.pinnedHeroSlot === idx;
      const cardTex = canQuickDeliver
        ? 'hero_card_ready'
        : hero.isRoyal
          ? 'hero_card_royal'
          : 'hero_card_normal';
      const cardImg = this.add.image(r.x, r.y, cardTex).setDisplaySize(r.w, r.h);
      this.heroLayer.add(cardImg);

      if (isPinned) {
        cardG.lineStyle(2.8 * u, 0xffd166, 1);
        cardG.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 11 * u);
        this.heroLayer.add(cardG);
      } else {
        cardG.destroy();
      }

      // Hand-painted Portrait + Forged Item + Target Ingot
      const basePortraitX = r.x - r.w * 0.27;
      const basePortraitY = r.y - r.h * 0.22;
      const portrait = this.add
        .image(basePortraitX, basePortraitY, `hero_${hero.archetype}`)
        .setScale(0.35 * u);
      const moodBadge = this.makeText(
        basePortraitX + 18 * u,
        basePortraitY - 18 * u,
        '',
        {
          fontSize: `${Math.round(13 * u)}px`,
          stroke: '#160e0a',
          strokeThickness: 2.5 * u
        }
      ).setOrigin(0.5);
      this.heroLayer.add([portrait, moodBadge]);

      const tierMeta = TIER_MAP[hero.tier];
      const forgedIcon = this.add
        .image(r.x + r.w * 0.05, r.y - r.h * 0.23, getForgedItemTextureKey(hero.tier))
        .setScale(0.34 * u);
      const ingotIcon = this.add
        .image(r.x + r.w * 0.32, r.y - r.h * 0.23, getIngotTextureKey(hero.tier))
        .setScale(0.27 * u);
      const romanBadge = this.makeText(
        r.x + r.w * 0.32,
        r.y - r.h * 0.25,
        tierMeta.roman,
        {
          fontSize: `${Math.round(9.5 * u)}px`,
          fontStyle: 'bold',
          color: tierMeta.textColor,
          stroke: '#160e0a',
          strokeThickness: 2 * u
        }
      ).setOrigin(0.5);
      this.heroLayer.add([forgedIcon, ingotIcon, romanBadge]);

      if (isPinned) {
        const pinBadge = this.makeText(r.x, r.y - r.h * 0.44, str.heroPinBadge, {
          fontSize: `${Math.round(8.5 * u)}px`,
          fontStyle: 'bold',
          color: '#ffd166',
          backgroundColor: '#2c1b10'
        }).setOrigin(0.5);
        this.heroLayer.add(pinBadge);
      }

      if (canQuickDeliver) {
        const readyPill = this.makeText(
          r.x + r.w * (rects.length === 3 ? 0.18 : 0.22),
          r.y + 22 * u,
          str.heroDeliverBadge,
          {
            fontSize: `${Math.round((rects.length === 3 ? 8 : 8.5) * u)}px`,
            fontStyle: 'bold',
            color: '#0e2918',
            backgroundColor: '#7cf2a6',
            padding: { x: 4, y: 1 }
          }
        ).setOrigin(0.5);
        this.heroLayer.add(readyPill);
      }

      // Order Name & Reward
      const tCopy = getTierCopy(hero.tier, this.save.lang);
      const orderTitle = this.makeText(
        r.x,
        r.y + 4 * u,
        hero.isRoyal ? `👑 ${tCopy.name} (${tierMeta.roman})` : `${tCopy.orderItem}`,
        {
          fontSize: `${Math.round((rects.length === 2 ? 12 : 10.2) * u)}px`,
          fontStyle: 'bold',
          color: hero.isRoyal ? '#ffe680' : '#ffe5b8',
          align: 'center'
        }
      ).setOrigin(0.5);
      this.heroLayer.add(orderTitle);

      const bpMult = getBlueprintGoldMultiplier(this.save);
      const feverMult = this.engine.isFeverActive() ? 2 : 1;
      const estGold = Math.round(hero.rewardGold * bpMult * feverMult);
      const rewardX = canQuickDeliver
        ? r.x - r.w * (rects.length === 3 ? 0.24 : 0.2)
        : r.x;
      const rewardStr = hero.rewardBlueprint ? `+${estGold}  +📜` : `+${estGold}`;
      const rewardTxt = this.makeText(rewardX + 6 * u, r.y + 22 * u, rewardStr, {
        fontSize: `${Math.round(11 * u)}px`,
        fontStyle: 'bold',
        color: '#ffd166'
      }).setOrigin(0.5);
      const rewardCoin = this.add
        .image(rewardX - rewardTxt.width / 2 - 2 * u, r.y + 22 * u, 'coin_sm')
        .setScale(0.46 * u);
      this.heroLayer.add([rewardCoin, rewardTxt]);

      if (isPendingRoyal) {
        // Accept / Decline Royal Risk Order buttons
        const btnW = r.w * 0.56;
        const accBtn = this.makeHeroMiniBtn(
          r.x - r.w * 0.17,
          r.y + r.h * 0.34,
          btnW,
          24 * u,
          str.heroRiskBadge,
          0x2f7a4d,
          0x7cf2a6,
          () => {
            this.soundMgr.playRoyalHorn();
            this.processEngineEvents(this.engine.acceptRoyalOrder(idx));
          }
        );
        const decBtn = this.makeHeroMiniBtn(
          r.x + r.w * 0.32,
          r.y + r.h * 0.34,
          r.w * 0.28,
          24 * u,
          '✕',
          0x5e2828,
          0xff7b6b,
          () => {
            this.processEngineEvents(this.engine.declineRoyalOrder(idx));
          }
        );
        this.heroLayer.add([accBtn, decBtn]);
      } else {
        // Patience bar
        const timerBg = this.add.graphics();
        const barW = r.w * 0.84;
        const barH = 8 * u;
        const barX = r.x - barW / 2;
        const barY = r.y + r.h * 0.34;
        timerBg.fillStyle(0x160d09, 1);
        timerBg.fillRoundedRect(barX, barY, barW, barH, 4 * u);

        const timerBar = this.add.graphics();
        const highlightGfx = this.add.graphics();
        this.heroLayer.add([timerBg, timerBar, highlightGfx]);

        // Click card: deliver selected ingot, OR 1-tap auto-deliver matching ingot, OR toggle tactical priority pin
        const hit = this.add
          .zone(r.x, r.y, r.w, r.h)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => {
          if (this.overlay.isOpen() || this.isPaused || this.adPending) return;
          if (this.selectedIngotId) {
            this.tryDeliverSelectedToHero(idx);
            return;
          }
          if (this.engine.canQuickDeliverToHero(idx)) {
            this.processEngineEvents(
              this.engine.deliverMatchingToHero(idx, this.engine.getState().elapsedMs)
            );
            return;
          }
          if (this.engine.togglePinHero(idx)) {
            this.soundMgr.playPick();
            this.rebuildHeroes();
          }
        });
        hit.on('pointerover', () => {
          this.hoveredHeroTier = hero.tier;
          this.refreshSelectionHighlights();
        });
        hit.on('pointerout', () => {
          if (this.hoveredHeroTier === hero.tier) {
            this.hoveredHeroTier = null;
            this.refreshSelectionHighlights();
          }
        });
        this.heroLayer.add(hit);

        this.heroHitZones.push({
          slotIndex: idx,
          rect: r,
          timerBar,
          timerBg,
          highlightGfx,
          portrait,
          moodBadge,
          basePortraitX,
          basePortraitY
        });
        this.drawHeroTimerBar(hero, r, timerBar);
      }
    });
  }

  private makeHeroMiniBtn(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    bgColor: number,
    strokeColor: number,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const u = this.layout.u;
    const g = this.add.graphics();
    g.fillStyle(bgColor, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6 * u);
    g.lineStyle(1.5 * u, strokeColor, 1);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 6 * u);
    const t = this.makeText(0, 0, label, {
      fontSize: `${Math.round(10 * u)}px`,
      fontStyle: 'bold',
      color: '#ffffff'
    }).setOrigin(0.5);
    c.add([g, t]);
    c.setSize(w, h);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerup', onClick);
    return c;
  }

  private drawHeroTimerBar(
    hero: HeroOrder,
    r: Rect,
    bar: Phaser.GameObjects.Graphics
  ): void {
    const u = this.layout.u;
    const barW = r.w * 0.84;
    const barH = 8 * u;
    const barX = r.x - barW / 2;
    const barY = r.y + r.h * 0.34;
    const ratio = Math.max(0, Math.min(1, hero.remainingMs / hero.maxMs));
    const color = this.engine.isFeverActive()
      ? 0x48f0e0
      : ratio > 0.5
        ? 0x52d681
        : ratio > 0.25
          ? 0xf5b041
          : 0xff5252;

    bar.clear();
    bar.fillStyle(color, 1);
    bar.fillRoundedRect(barX, barY, Math.max(3 * u, barW * ratio), barH, 4 * u);
  }

  private rebuildShelves(): void {
    this.shelfLayer.removeAll(true);
    this.shelfHitZones = [];
    const state = this.engine.getState();
    const { u } = this.layout;
    const showLocked =
      state.shift.isDaily ||
      state.shift.shiftNumber >= 3 ||
      this.save.upgrades.shelfExpand >= 1;

    // 6 Main Shelves (hide locked shelves 5-6 on Shifts 1-2 to keep early UI clean!)
    for (let i = 0; i < 6; i++) {
      const shelf = state.shelves[i];
      if (!shelf.unlocked && !showLocked) continue;
      const r = this.layout.shelves[i];
      this.drawSingleShelf(shelf.id, r, shelf.unlocked, shelf.capacity, false, u);
    }

    // 7th Temp Shelf if active
    if (state.tempShelfActive && state.shelves[6]) {
      this.drawSingleShelf(
        6,
        this.layout.tempShelfRect,
        true,
        state.shelves[6].capacity,
        true,
        u
      );
    }
  }

  private drawSingleShelf(
    shelfId: number,
    r: Rect,
    unlocked: boolean,
    capacity: number,
    isTemp: boolean,
    u: number
  ): void {
    const g = this.add.graphics();

    if (!unlocked) {
      g.destroy();
      const lockedImg = this.add
        .image(r.x, r.y, 'shelf_locked')
        .setDisplaySize(r.w, r.h);

      const lock = this.add
        .image(r.x - 42 * u, r.y, 'lock_icon')
        .setScale(0.56 * u);

      const cost = MIDSHIFT_SHELF_COSTS[shelfId];
      const canUnlockNow =
        cost !== undefined &&
        (shelfId === 4 || this.engine.getState().shelves[4].unlocked) &&
        this.engine.getAvailableGold() >= cost;

      const str = getUiStrings(this.save.lang);
      const isBlockedBy5 = shelfId === 5 && !this.engine.getState().shelves[4].unlocked;
      const txt = this.makeText(
        r.x + 14 * u,
        isBlockedBy5 ? r.y : r.y - 8 * u,
        isBlockedBy5 ? str.shelfBlockedBy5 : str.shelfUnlock,
        {
          fontSize: `${Math.round(11.5 * u)}px`,
          fontStyle: 'bold',
          color: canUnlockNow ? '#ffd166' : '#a88d79',
          align: 'center'
        }
      ).setOrigin(0.5);

      this.shelfLayer.add([lockedImg, lock, txt]);

      if (!isBlockedBy5 && cost !== undefined) {
        const cIcon = this.add
          .image(r.x + 1 * u, r.y + 12 * u, 'coin_sm')
          .setScale(0.48 * u);
        const cTxt = this.makeText(r.x + 21 * u, r.y + 12 * u, `${cost}`, {
          fontSize: `${Math.round(12 * u)}px`,
          fontStyle: 'bold',
          color: canUnlockNow ? '#ffd166' : '#a88d79'
        }).setOrigin(0.5);
        this.shelfLayer.add([cIcon, cTxt]);
      }

      if (cost !== undefined) {
        const hit = this.add
          .zone(r.x, r.y, r.w, r.h)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => {
          const evs = this.engine.unlockShelfMidShift(shelfId);
          if (evs.length > 0) {
            this.soundMgr.playCoins();
            void this.sdk.saveProgress(this.save);
            this.rebuildShelves();
            this.rebuildHud();
            this.rebuildStaticPanels();
          }
        });
        this.shelfLayer.add(hit);
      }
      return;
    }

    // Unlocked painted oak-grain shelf
    const isHot = !isTemp && this.engine.getState().hotShelfId === shelfId;
    const shelfTex = isTemp ? 'shelf_temp' : isHot ? 'shelf_hot' : 'shelf_wood';
    const shelfImg = this.add.image(r.x, r.y, shelfTex).setDisplaySize(r.w, r.h);
    this.shelfLayer.add(shelfImg);

    // Cell sockets
    for (let c = 0; c < capacity; c++) {
      const pos = getShelfCellWorldPos(r, capacity, c);
      const cellW = Math.min(34 * u, (r.w * 0.82) / capacity);
      g.fillStyle(0x140a06, 0.58);
      g.fillRoundedRect(pos.x - cellW / 2, pos.y - 18 * u, cellW, 34 * u, 6 * u);
      g.lineStyle(1 * u, isTemp ? 0x48b5a0 : 0x6e472f, 0.75);
      g.strokeRoundedRect(pos.x - cellW / 2, pos.y - 18 * u, cellW, 34 * u, 6 * u);
    }

    const highlightGfx = this.add.graphics();
    const hit = this.add
      .zone(r.x, r.y, r.w, r.h)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      this.handleShelfTap(shelfId);
    });

    const pairBadge = this.makeText(
      r.x - r.w / 2 + 8 * u,
      r.y - r.h / 2 + 3 * u,
      '2/3',
      {
        fontSize: `${Math.round(9 * u)}px`,
        fontStyle: 'bold',
        color: '#241206',
        backgroundColor: '#ffd166',
        padding: { x: 4, y: 1 }
      }
    )
      .setOrigin(0, 0)
      .setVisible(false);

    this.shelfLayer.add([g, highlightGfx, pairBadge, hit]);
    if (isHot) {
      const hotTag = this.makeText(
        r.x + r.w / 2 - 6 * u,
        r.y - r.h / 2 + 2 * u,
        '🔥+15',
        {
          fontSize: `${Math.round(9 * u)}px`,
          fontStyle: 'bold',
          color: '#ffd166',
          backgroundColor: '#5e230d',
          padding: { x: 4, y: 1 }
        }
      ).setOrigin(1, 0);
      this.shelfLayer.add(hotTag);
    }
    this.shelfHitZones.push({ shelfId, rect: r, highlightGfx, pairBadge });
  }

  private rebuildBoosters(): void {
    this.boosterLayer.removeAll(true);
    const state = this.engine.getState();
    const { tempShelfRect, magnetBtn, hammerBtn, u } = this.layout;

    // Progressive disclosure: keep Shift 1 uncluttered; reveal Magnet/Temp Shelf on Shift 2, Hammer on Shift 3!
    const showTempAndMagnet =
      state.shift.isDaily ||
      state.shift.shiftNumber >= 2 ||
      this.save.upgrades.magnet >= 1 ||
      state.tempShelfActive;
    const showHammer =
      state.shift.isDaily ||
      state.shift.shiftNumber >= 3 ||
      this.save.upgrades.autoHammer >= 1;

    const str = getUiStrings(this.save.lang);
    // 1. Rewarded Video #1: Temp Shelf button (glossy beveled teal button)
    if (showTempAndMagnet && !state.tempShelfActive) {
      const bg = this.add
        .image(tempShelfRect.x, tempShelfRect.y, 'btn_teal')
        .setDisplaySize(tempShelfRect.w, tempShelfRect.h);
      const txt = this.makeText(
        tempShelfRect.x,
        tempShelfRect.y - 2 * u,
        str.boosterTempShelf,
        {
          fontSize: `${Math.round(11.5 * u)}px`,
          fontStyle: 'bold',
          color: '#e0fff9',
          align: 'center',
          lineSpacing: 3 * u
        }
      ).setOrigin(0.5);
      const hit = this.add
        .zone(tempShelfRect.x, tempShelfRect.y, tempShelfRect.w, tempShelfRect.h)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        void this.handleUnlockTempShelfAd();
      });
      this.boosterLayer.add([bg, txt, hit]);
    }

    // 2. Magnet Button (glossy beveled blue button + hand-painted WebP magnet icon)
    if (showTempAndMagnet) {
      const hasFreeMagnet = state.magnetCharges > 0;
      const canAdMagnet = !hasFreeMagnet && !state.magnetAdUsed;
      const magnetEnabled = hasFreeMagnet || canAdMagnet;

      const magBg = this.add
        .image(magnetBtn.x, magnetBtn.y, magnetEnabled ? 'btn_blue' : 'btn_dark')
        .setDisplaySize(magnetBtn.w, magnetBtn.h);
      const magIcon = this.add
        .image(magnetBtn.x, magnetBtn.y - 16 * u, 'magnet_icon')
        .setScale(0.24 * u)
        .setAlpha(magnetEnabled ? 1 : 0.45);
      const magLabel = hasFreeMagnet
        ? str.boosterMagnetCount(state.magnetCharges)
        : canAdMagnet
          ? str.boosterMagnetAd
          : str.boosterEmpty;
      const magTxt = this.makeText(magnetBtn.x, magnetBtn.y + 13 * u, magLabel, {
        fontSize: `${Math.round(10 * u)}px`,
        fontStyle: 'bold',
        color: magnetEnabled ? '#e3f2ff' : '#856e61',
        align: 'center',
        lineSpacing: 1 * u
      }).setOrigin(0.5);
      this.boosterLayer.add([magBg, magIcon, magTxt]);

      if (magnetEnabled) {
        const hit = this.add
          .zone(magnetBtn.x, magnetBtn.y, magnetBtn.w, magnetBtn.h)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => {
          void this.handleMagnetClick();
        });
        this.boosterLayer.add(hit);
      }
    }

    // 3. Auto-Hammer Button (revealed on Shift 3 or once unlocked in Workshop)
    if (showHammer) {
      const hasHammer = state.autoHammerCharges > 0;
      const hamBg = this.add
        .image(hammerBtn.x, hammerBtn.y, hasHammer ? 'btn_orange' : 'btn_dark')
        .setDisplaySize(hammerBtn.w, hammerBtn.h);
      const hamIcon = this.add
        .image(hammerBtn.x, hammerBtn.y - 16 * u, 'hammer_icon')
        .setScale(0.32 * u)
        .setAlpha(hasHammer ? 1 : 0.45);
      const hamTxt = this.makeText(
        hammerBtn.x,
        hammerBtn.y + 13 * u,
        str.boosterHammer(hasHammer ? state.autoHammerCharges : 0),
        {
          fontSize: `${Math.round(10 * u)}px`,
          fontStyle: 'bold',
          color: hasHammer ? '#fff3e0' : '#856e61',
          align: 'center',
          lineSpacing: 1 * u
        }
      ).setOrigin(0.5);
      this.boosterLayer.add([hamBg, hamIcon, hamTxt]);

      if (hasHammer) {
        const hit = this.add
          .zone(hammerBtn.x, hammerBtn.y, hammerBtn.w, hammerBtn.h)
          .setInteractive({ useHandCursor: true });
        hit.on('pointerup', () => {
          const evs = this.engine.useAutoHammer();
          this.processEngineEvents(evs);
        });
        this.boosterLayer.add(hit);
      }
    }
  }

  private rebuildFurnace(): void {
    this.furnaceLayer.removeAll(true);
    this.flameSprites = [];
    const { furnaceRect, furnaceBatchBtn, furnacePreviewPositions, u } = this.layout;
    const state = this.engine.getState();

    // Painted stone & molten hearth furnace panel
    const emptyCells = this.engine.countEmptyUnlockedCells();
    const lowSpace = emptyCells <= 2;
    const fImg = this.add
      .image(furnaceRect.x, furnaceRect.y, 'furnace_bg')
      .setDisplaySize(furnaceRect.w, furnaceRect.h);
    this.furnaceLayer.add(fImg);

    // Live flickering hearth flames along bottom of furnace bay
    const flameXs = [
      furnaceRect.x - furnaceRect.w * 0.36,
      furnaceRect.x - furnaceRect.w * 0.22,
      furnaceRect.x - furnaceRect.w * 0.08
    ];
    flameXs.forEach((fx, idx) => {
      const baseScaleY = (idx === 1 ? 0.56 : 0.44) * u;
      const fl = this.add
        .image(fx, furnaceRect.y + furnaceRect.h * 0.44, 'flame_tongue')
        .setOrigin(0.5, 1)
        .setScale(0.48 * u, baseScaleY)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.68);
      this.furnaceLayer.add(fl);
      this.flameSprites.push({ img: fl, baseScaleY, phase: idx * 2.1 });
    });

    if (lowSpace) {
      const warnG = this.add.graphics();
      warnG.lineStyle(3 * u, 0xff5252, 0.95);
      warnG.strokeRoundedRect(
        furnaceRect.x - furnaceRect.w / 2,
        furnaceRect.y - furnaceRect.h / 2,
        furnaceRect.w,
        furnaceRect.h,
        14 * u
      );
      this.furnaceLayer.add(warnG);
    }

    const str = getUiStrings(this.save.lang);
    const header = this.makeText(
      furnaceRect.x - furnaceRect.w / 2 + 14 * u,
      furnaceRect.y - furnaceRect.h / 2 + 11 * u,
      lowSpace ? str.furnaceLowSpace(emptyCells) : str.furnaceHeader,
      {
        fontSize: `${Math.round(10.5 * u)}px`,
        fontStyle: 'bold',
        color: lowSpace ? '#ff7b6b' : '#ffd4a3'
      }
    );
    this.furnaceLayer.add(header);

    // Timer bar
    const barW = furnaceRect.w - 28 * u;
    const barH = 10 * u;
    const barX = furnaceRect.x - barW / 2;
    const barY = furnaceRect.y - furnaceRect.h / 2 + 31 * u;

    const barBg = this.add.graphics();
    barBg.fillStyle(0x140b07, 1);
    barBg.fillRoundedRect(barX, barY, barW, barH, 5 * u);
    this.furnaceBarFill = this.add.graphics();
    this.conveyorRollersGfx = this.add.graphics();
    this.furnaceLayer.add([barBg, this.furnaceBarFill, this.conveyorRollersGfx]);
    this.updateFurnaceBar();
    this.drawConveyorRollers();

    const highlightedPairs = new Set<number>();
    state.previewQueue.forEach((tier, idx) => {
      const pos = furnacePreviewPositions[idx];
      if (!pos) return;
      const completesPair =
        !highlightedPairs.has(tier) && this.engine.isTierCompletingBoardPair(tier);
      if (completesPair) {
        highlightedPairs.add(tier);
        const aura = this.add.graphics();
        aura.fillStyle(0xffd166, 0.24);
        aura.fillCircle(pos.x, pos.y - 5 * u, 21 * u);
        aura.lineStyle(1.6 * u, 0xffe082, 0.85);
        aura.strokeCircle(pos.x, pos.y - 5 * u, 21 * u);
        this.furnaceLayer.add(aura);
      }
      const img = this.add
        .image(pos.x, pos.y - 5 * u, getIngotTextureKey(tier))
        .setScale(0.38 * u);
      const shortTierName = getTierCopy(tier, this.save.lang).shortName;
      const lbl = this.makeText(pos.x, pos.y + 19 * u, shortTierName, {
        fontSize: `${Math.round(9 * u)}px`,
        fontStyle: 'bold',
        color: completesPair ? '#ffe082' : '#f5dec2'
      }).setOrigin(0.5);
      this.furnaceLayer.add([img, lbl]);
      if (completesPair) {
        const star = this.makeText(pos.x + 16 * u, pos.y - 19 * u, '★', {
          fontSize: `${Math.round(11 * u)}px`,
          fontStyle: 'bold',
          color: '#ffe082',
          stroke: '#160e0a',
          strokeThickness: 2.5 * u
        }).setOrigin(0.5);
        this.furnaceLayer.add(star);
      }
    });

    // Glossy 3D "New Batch (+Gold)" button
    const bonus = this.engine.getManualBatchBonusGold();
    const hasSpace = this.engine.countEmptyUnlockedCells() > 0;
    const btnImg = this.add
      .image(furnaceBatchBtn.x, furnaceBatchBtn.y, hasSpace ? 'btn_orange' : 'btn_dark')
      .setDisplaySize(furnaceBatchBtn.w, furnaceBatchBtn.h);
    this.furnaceLayer.add(btnImg);

    const btnTxt = this.makeText(
      furnaceBatchBtn.x,
      furnaceBatchBtn.y - (hasSpace ? 10 * u : 2 * u),
      hasSpace ? str.furnaceMoreIngots : str.furnaceFull,
      {
        fontSize: `${Math.round(12.5 * u)}px`,
        fontStyle: 'bold',
        color: hasSpace ? '#fffaf0' : '#967c6e',
        align: 'center',
        lineSpacing: 3 * u
      }
    ).setOrigin(0.5);
    this.furnaceLayer.add(btnTxt);

    if (hasSpace) {
      const bCoin = this.add
        .image(furnaceBatchBtn.x - 18 * u, furnaceBatchBtn.y + 11 * u, 'coin_sm')
        .setScale(0.5 * u);
      const bTxt = this.makeText(
        furnaceBatchBtn.x + 8 * u,
        furnaceBatchBtn.y + 11 * u,
        `+${bonus}`,
        {
          fontSize: `${Math.round(12.5 * u)}px`,
          fontStyle: 'bold',
          color: '#fff4a3'
        }
      ).setOrigin(0.5);
      this.furnaceLayer.add([bCoin, bTxt]);
    }

    if (hasSpace) {
      const hit = this.add
        .zone(furnaceBatchBtn.x, furnaceBatchBtn.y, furnaceBatchBtn.w, furnaceBatchBtn.h)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => {
        if (this.overlay.isOpen()) return;
        const before = new Set(this.ingotViews.keys());
        const evs = this.engine.triggerNewBatch(this.engine.getState().elapsedMs);
        this.processEngineEvents(evs, before);
      });
      this.furnaceLayer.add(hit);
    }
  }

  private updateFurnaceBar(): void {
    if (!this.furnaceBarFill) return;
    const { furnaceRect, u } = this.layout;
    const state = this.engine.getState();
    const barW = furnaceRect.w - 28 * u;
    const barH = 10 * u;
    const barX = furnaceRect.x - barW / 2;
    const barY = furnaceRect.y - furnaceRect.h / 2 + 32 * u;

    const ratio = Math.max(
      0,
      Math.min(1, 1 - state.furnaceTimerMs / state.furnaceIntervalMs)
    );
    this.furnaceBarFill.clear();
    this.furnaceBarFill.fillStyle(0xff9f43, 1);
    this.furnaceBarFill.fillRoundedRect(
      barX,
      barY,
      Math.max(4 * u, barW * ratio),
      barH,
      5 * u
    );
  }

  private drawConveyorRollers(): void {
    if (!this.conveyorRollersGfx) return;
    const { furnaceRect, furnaceBatchBtn, u } = this.layout;
    const g = this.conveyorRollersGfx;
    g.clear();
    const left = furnaceRect.x - furnaceRect.w / 2 + 18 * u;
    const beltW = 156 * u;
    const y = furnaceBatchBtn.y + 24 * u;
    const step = 18 * u;
    const offset = (this.rollerPhase % step);
    g.fillStyle(0x4a2f22, 0.9);
    for (let x = left + offset; x < left + beltW; x += step) {
      g.fillCircle(x, y, 2.5 * u);
    }
  }

  private syncIngotViews(animate = true, furnaceBatchBeforeIds?: Set<string>): void {
    const state = this.engine.getState();
    const u = this.layout.u;
    const activeIds = new Set<string>();
    let furnaceFlyIdx = 0;

    for (const shelf of state.shelves) {
      if (!shelf.unlocked) continue;
      const shelfRect =
        shelf.id === 6 ? this.layout.tempShelfRect : this.layout.shelves[shelf.id];
      if (!shelfRect) continue;

      shelf.cells.forEach((ingot, cellIdx) => {
        if (!ingot) return;
        activeIds.add(ingot.id);
        const target = getShelfCellWorldPos(shelfRect, shelf.capacity, cellIdx);

        let view = this.ingotViews.get(ingot.id);
        if (view && view.ingot.tier !== ingot.tier) {
          view.container.destroy();
          this.ingotViews.delete(ingot.id);
          view = undefined;
        }
        if (!view) {
          const flyFromFurnace =
            animate && furnaceBatchBeforeIds !== undefined && !furnaceBatchBeforeIds.has(ingot.id);
          const originPos = flyFromFurnace
            ? this.layout.furnacePreviewPositions[
                Math.min(furnaceFlyIdx, this.layout.furnacePreviewPositions.length - 1)
              ] ?? target
            : target;

          view = this.createIngotView(
            ingot,
            shelf.id,
            cellIdx,
            originPos.x,
            originPos.y,
            u
          );
          this.ingotViews.set(ingot.id, view);
          if (flyFromFurnace) {
            view.container.setScale(0.52);
            view.container.setDepth(180);
            const sx = originPos.x;
            const sy = originPos.y;
            const tx = target.x;
            const ty = target.y;
            const arcSide = tx >= sx ? 20 * u : -20 * u;
            const cx = (sx + tx) / 2 + arcSide;
            const cy = Math.min(sy, ty) - 66 * u;
            const cRef = view.container;

            this.tweens.addCounter({
              from: 0,
              to: 1,
              delay: furnaceFlyIdx * 60,
              duration: 320,
              ease: 'Cubic.easeOut',
              onUpdate: (tween) => {
                if (!cRef.active) return;
                const t = tween.getValue() ?? 0;
                const inv = 1 - t;
                const px = inv * inv * sx + 2 * inv * t * cx + t * t * tx;
                const py = inv * inv * sy + 2 * inv * t * cy + t * t * ty;
                cRef.setPosition(px, py);
                const arcScale = 0.55 + 0.55 * t + Math.sin(t * Math.PI) * 0.14;
                cRef.setScale(arcScale);
              },
              onComplete: () => {
                if (!cRef.active) return;
                cRef.setPosition(tx, ty);
                cRef.setDepth(0);
                cRef.setScale(1.12, 0.88);
                this.tweens.add({
                  targets: cRef,
                  scaleX: 1,
                  scaleY: 1,
                  duration: 95,
                  ease: 'Back.easeOut'
                });
              }
            });
            furnaceFlyIdx += 1;
          } else if (animate) {
            view.container.setScale(0.35);
            this.tweens.add({
              targets: view.container,
              scaleX: 1,
              scaleY: 1,
              duration: 180,
              ease: 'Back.easeOut'
            });
          }
        } else {
          view.shelfId = shelf.id;
          view.cellIndex = cellIdx;
          const imgScale = (shelf.capacity >= 5 ? 0.27 : 0.32) * u;
          view.sprite.setScale(imgScale);
          view.label.setFontSize(Math.round(11 * u));
          if (this.draggingIngotId !== ingot.id) {
            if (animate) {
              this.tweens.add({
                targets: view.container,
                x: target.x,
                y: target.y,
                duration: 170,
                ease: 'Cubic.easeOut'
              });
            } else {
              view.container.setPosition(target.x, target.y);
            }
          }
        }
      });
    }

    // Remove views for merged/delivered ingots
    for (const [id, view] of this.ingotViews.entries()) {
      if (!activeIds.has(id)) {
        view.container.destroy();
        this.ingotViews.delete(id);
        if (this.selectedIngotId === id) {
          this.selectedIngotId = null;
        }
      }
    }

    this.refreshSelectionHighlights();
  }

  private createIngotView(
    ingot: Ingot,
    shelfId: number,
    cellIndex: number,
    x: number,
    y: number,
    u: number
  ): IngotView {
    const meta = TIER_MAP[ingot.tier];
    const container = this.add.container(x, y);
    const moltenGfx = this.add.graphics();
    const ring = this.add.graphics();
    const sprite = this.add
      .image(0, 0, getIngotTextureKey(ingot.tier))
      .setScale(0.32 * u);
    const label = this.makeText(0, -1 * u, meta.roman, {
      fontSize: `${Math.round(11 * u)}px`,
      fontStyle: 'bold',
      color: meta.textColor,
      stroke: '#160e0a',
      strokeThickness: 2.5 * u
    }).setOrigin(0.5);
    const moltenTag = this.makeText(13 * u, -13 * u, '🔥', {
      fontSize: `${Math.round(10 * u)}px`,
      stroke: '#160e0a',
      strokeThickness: 2 * u
    })
      .setOrigin(0.5)
      .setVisible((ingot.moltenRemainingMs ?? 0) > 0);

    container.add([moltenGfx, ring, sprite, label, moltenTag]);
    const hitSize = 40 * u;
    container.setSize(hitSize, hitSize);
    container.setInteractive({ draggable: true, useHandCursor: true });
    this.input.setDraggable(container);
    this.ingotLayer.add(container);

    const view: IngotView = {
      container,
      sprite,
      ring,
      moltenGfx,
      moltenTag,
      label,
      ingot,
      shelfId,
      cellIndex
    };
    this.drawMoltenOverlay(view, 0);

    let wasDragged = false;

    container.on('pointerover', () => {
      if (this.overlay.isOpen() || this.isPaused) return;
      this.hoveredIngotTier = ingot.tier;
      this.refreshSelectionHighlights();
    });

    container.on('pointerout', () => {
      if (this.hoveredIngotTier === ingot.tier) {
        this.hoveredIngotTier = null;
        this.refreshSelectionHighlights();
      }
    });

    container.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.soundMgr.unlock();
      wasDragged = false;
      this.dragStartPos = { x: pointer.x, y: pointer.y };
    });

    container.on('dragstart', () => {
      if (this.overlay.isOpen() || this.isPaused || this.adPending) return;
      wasDragged = true;
      this.draggingIngotId = ingot.id;
      this.selectedIngotId = ingot.id;
      this.soundMgr.playPick();
      container.setDepth(200);
      container.setScale(1.14);
      this.refreshSelectionHighlights();
    });

    container.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number, dragY: number) => {
      if (this.draggingIngotId !== ingot.id) return;
      container.setPosition(dragX, dragY);
    });

    container.on('dragend', (pointer: Phaser.Input.Pointer) => {
      if (this.draggingIngotId !== ingot.id) return;
      this.draggingIngotId = null;
      container.setDepth(0);
      container.setScale(1);

      const handled = this.tryDropAtWorldPoint(ingot.id, pointer.x, pointer.y);
      if (!handled) {
        this.syncIngotViews(true);
      }
      this.refreshSelectionHighlights();
    });

    container.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.overlay.isOpen() || this.isPaused || this.adPending || wasDragged) return;
      const dist = Phaser.Math.Distance.Between(
        this.dragStartPos.x,
        this.dragStartPos.y,
        pointer.x,
        pointer.y
      );
      // Treat small pointer motion as a tap/click (Click-Source -> Click-Target)
      if (dist < 10) {
        this.handleIngotTap(ingot);
      }
    });

    return view;
  }

  private handleIngotTap(ingot: Ingot): void {
    const loc = this.engine.findIngotLocation(ingot.id);
    if (!loc) return;

    // If tapping already-selected ingot -> deselect
    if (this.selectedIngotId === ingot.id) {
      this.selectedIngotId = null;
      this.refreshSelectionHighlights();
      return;
    }

    // If another ingot on a DIFFERENT shelf is already selected and target shelf has space, move it here!
    if (this.selectedIngotId) {
      const prevLoc = this.engine.findIngotLocation(this.selectedIngotId);
      if (
        prevLoc &&
        prevLoc.shelf.id !== loc.shelf.id &&
        this.engine.canAcceptMove(prevLoc.ingot.id, loc.shelf.id)
      ) {
        const evs = this.engine.moveIngot(
          prevLoc.ingot.id,
          loc.shelf.id,
          this.engine.getState().elapsedMs
        );
        this.selectedIngotId = null;
        this.processEngineEvents(evs);
        return;
      }
    }

    this.selectedIngotId = ingot.id;
    this.soundMgr.playPick();
    this.refreshSelectionHighlights();
  }

  private flashShelfFull(shelfId: number): void {
    const r = shelfId === 6 ? this.layout.tempShelfRect : this.layout.shelves[shelfId];
    if (!r) return;
    const u = this.layout.u;
    this.soundMgr.playInvalid();
    const g = this.add.graphics().setDepth(290);
    g.lineStyle(3 * u, 0xff5252, 0.95);
    g.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 11 * u);
    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy()
    });
    this.spawnFloatingText(
      r.x,
      r.y - 16 * u,
      getUiStrings(this.save.lang).fxShelfFull,
      '#ff7b6b',
      0.85
    );
  }

  private drawMoltenOverlay(view: IngotView, tNow: number): void {
    const rem = view.ingot.moltenRemainingMs ?? 0;
    const u = this.layout.u;
    view.moltenGfx.clear();
    if (rem <= 0) {
      view.moltenTag.setVisible(false);
      return;
    }
    view.moltenTag.setVisible(true);
    const pulse = 0.65 + 0.3 * Math.sin(tNow * 0.015);
    view.moltenGfx.fillStyle(0xff7b1c, 0.22 * pulse);
    view.moltenGfx.fillCircle(0, 0, 21 * u);
    view.moltenGfx.lineStyle(2 * u, 0xff9f43, 0.85 * pulse);
    view.moltenGfx.strokeRoundedRect(-19 * u, -15 * u, 38 * u, 30 * u, 7 * u);

    // Compact molten heat countdown bar along bottom of ingot
    const ratio = Math.max(0, Math.min(1, rem / MOLTEN_DURATION_MS));
    const barW = 28 * u;
    view.moltenGfx.fillStyle(0x160a05, 0.85);
    view.moltenGfx.fillRoundedRect(-barW / 2, 13 * u, barW, 4 * u, 2 * u);
    view.moltenGfx.fillStyle(0xffa73b, 1);
    view.moltenGfx.fillRoundedRect(-barW / 2, 13 * u, Math.max(2 * u, barW * ratio), 4 * u, 2 * u);
  }

  private handleShelfTap(shelfId: number): void {
    if (this.overlay.isOpen() || this.isPaused || this.adPending) return;
    if (!this.selectedIngotId) return;
    const loc = this.engine.findIngotLocation(this.selectedIngotId);
    if (!this.engine.canAcceptMove(this.selectedIngotId, shelfId)) {
      if (loc && loc.shelf.id !== shelfId) {
        this.flashShelfFull(shelfId);
      }
      this.selectedIngotId = null;
      this.refreshSelectionHighlights();
      return;
    }
    const evs = this.engine.moveIngot(
      this.selectedIngotId,
      shelfId,
      this.engine.getState().elapsedMs
    );
    this.selectedIngotId = null;
    this.processEngineEvents(evs);
  }

  private tryDeliverSelectedToHero(slotIndex: number): void {
    if (!this.selectedIngotId || this.overlay.isOpen() || this.isPaused || this.adPending) {
      return;
    }
    const evs = this.engine.deliverIngotToHero(
      this.selectedIngotId,
      slotIndex,
      this.engine.getState().elapsedMs
    );
    if (evs.length > 0) {
      this.selectedIngotId = null;
      this.processEngineEvents(evs);
    }
  }

  private tryDropAtWorldPoint(ingotId: string, wx: number, wy: number): boolean {
    // 1. Check Hero cards first for direct delivery
    for (const hz of this.heroHitZones) {
      if (this.pointInRect(wx, wy, hz.rect)) {
        const evs = this.engine.deliverIngotToHero(
          ingotId,
          hz.slotIndex,
          this.engine.getState().elapsedMs
        );
        if (evs.length > 0) {
          this.selectedIngotId = null;
          this.processEngineEvents(evs);
          return true;
        }
      }
    }

    // 2. Check Shelves
    const srcLoc = this.engine.findIngotLocation(ingotId);
    for (const sz of this.shelfHitZones) {
      if (this.pointInRect(wx, wy, sz.rect)) {
        if (this.engine.canAcceptMove(ingotId, sz.shelfId)) {
          const evs = this.engine.moveIngot(
            ingotId,
            sz.shelfId,
            this.engine.getState().elapsedMs
          );
          this.selectedIngotId = null;
          this.processEngineEvents(evs);
          return true;
        }
        if (srcLoc && srcLoc.shelf.id !== sz.shelfId) {
          this.flashShelfFull(sz.shelfId);
        }
      }
    }

    return false;
  }

  private pointInRect(px: number, py: number, r: Rect): boolean {
    return (
      px >= r.x - r.w / 2 &&
      px <= r.x + r.w / 2 &&
      py >= r.y - r.h / 2 &&
      py <= r.y + r.h / 2
    );
  }

  private refreshSelectionHighlights(): void {
    const u = this.layout.u;
    const activeId = this.draggingIngotId ?? this.selectedIngotId;
    let highlightShelves: number[] = [];

    if (activeId) {
      const loc = this.engine.findIngotLocation(activeId);
      if (loc) {
        highlightShelves = this.engine.getHighlightTargetShelvesForTier(
          loc.ingot.tier,
          loc.shelf.id
        );
      }
    }

    const activeTier: IngotTier | null = activeId
      ? this.engine.findIngotLocation(activeId)?.ingot.tier ?? null
      : this.hoveredIngotTier;

    for (const [id, view] of this.ingotViews.entries()) {
      view.ring.clear();
      if (id === activeId) {
        view.ring.lineStyle(2.5 * u, 0xffe66d, 1);
        view.ring.strokeRoundedRect(-20 * u, -16 * u, 40 * u, 32 * u, 7 * u);
      } else if (this.hoveredHeroTier !== null && view.ingot.tier === this.hoveredHeroTier) {
        view.ring.lineStyle(2.5 * u, 0x7cf2a6, 0.95);
        view.ring.strokeRoundedRect(-20 * u, -16 * u, 40 * u, 32 * u, 7 * u);
      } else if (activeTier !== null && view.ingot.tier === activeTier) {
        view.ring.lineStyle(2 * u, 0xffd166, 0.72);
        view.ring.strokeRoundedRect(-19 * u, -15 * u, 38 * u, 30 * u, 7 * u);
      }
    }

    // Highlight hovered/selected tier & its next merge result in left Desktop Ingot Chain
    const { leftPanel } = this.layout;
    if (leftPanel && this.sideChainRowHighlights.size > 0) {
      const nextTier = activeTier !== null && activeTier < 5 ? ((activeTier + 1) as IngotTier) : null;
      TIER_LIST.forEach((meta, idx) => {
        const gfx = this.sideChainRowHighlights.get(meta.tier);
        if (!gfx) return;
        gfx.clear();
        const ry = leftPanel.y - leftPanel.h / 2 + 76 + idx * 52;
        if (meta.tier === activeTier) {
          gfx.fillStyle(0xffd166, 0.16);
          gfx.fillRoundedRect(leftPanel.x - leftPanel.w / 2 + 10, ry - 22, leftPanel.w - 20, 44, 8);
          gfx.lineStyle(1.8, 0xffd166, 0.9);
          gfx.strokeRoundedRect(leftPanel.x - leftPanel.w / 2 + 10, ry - 22, leftPanel.w - 20, 44, 8);
        } else if (meta.tier === nextTier) {
          gfx.fillStyle(0x7cf2a6, 0.13);
          gfx.fillRoundedRect(leftPanel.x - leftPanel.w / 2 + 10, ry - 22, leftPanel.w - 20, 44, 8);
          gfx.lineStyle(1.5, 0x7cf2a6, 0.85);
          gfx.strokeRoundedRect(leftPanel.x - leftPanel.w / 2 + 10, ry - 22, leftPanel.w - 20, 44, 8);
        }
      });
    }

    const passiveShelves = activeId ? [] : this.engine.getPassiveMergeShelfIds();

    // Highlight any active Hero card whose order matches the currently selected/dragged ingot!
    const selectedLoc = activeId ? this.engine.findIngotLocation(activeId) : null;
    const state = this.engine.getState();
    for (const hz of this.heroHitZones) {
      hz.highlightGfx.clear();
      const hero = state.heroes[hz.slotIndex];
      if (
        selectedLoc &&
        hero &&
        hero.offerState === 'active' &&
        hero.tier === selectedLoc.ingot.tier
      ) {
        hz.highlightGfx.lineStyle(3.2 * u, 0x7cf2a6, 0.98);
        hz.highlightGfx.strokeRoundedRect(
          hz.rect.x - hz.rect.w / 2,
          hz.rect.y - hz.rect.h / 2,
          hz.rect.w,
          hz.rect.h,
          11 * u
        );
      }
    }

    for (const sz of this.shelfHitZones) {
      sz.highlightGfx.clear();
      const isPassive = passiveShelves.includes(sz.shelfId);
      sz.pairBadge.setVisible(isPassive);
      if (highlightShelves.includes(sz.shelfId)) {
        sz.highlightGfx.lineStyle(3 * u, 0x7cf2a6, 0.95);
        sz.highlightGfx.strokeRoundedRect(
          sz.rect.x - sz.rect.w / 2,
          sz.rect.y - sz.rect.h / 2,
          sz.rect.w,
          sz.rect.h,
          11 * u
        );
      } else if (isPassive) {
        sz.highlightGfx.lineStyle(2 * u, 0xffd166, 0.65);
        sz.highlightGfx.strokeRoundedRect(
          sz.rect.x - sz.rect.w / 2,
          sz.rect.y - sz.rect.h / 2,
          sz.rect.w,
          sz.rect.h,
          11 * u
        );
      }
    }
  }

  private rebuildTutorial(): void {
    this.tutorialLayer.removeAll(true);
    if (this.tutorialTween) {
      this.tutorialTween.stop();
      this.tutorialTween = null;
    }

    const state = this.engine.getState();
    if (!state.tutorialActive || state.tutorialStep === 0) return;

    const u = this.layout.u;
    const step = state.tutorialStep;

    const cardW = 342 * u;
    const cardH = 82 * u;
    const cardCenter =
      step === 1
        ? this.layout.pt(187.5, 376)
        : step === 2
          ? this.layout.pt(187.5, 472)
          : this.layout.pt(187.5, 472);

    // Friendly Blacksmith Guide Card (positioned over empty area, never blocking active target!)
    const bg = this.add.graphics();
    bg.fillStyle(0x1e120c, 0.96);
    bg.fillRoundedRect(
      cardCenter.x - cardW / 2,
      cardCenter.y - cardH / 2,
      cardW,
      cardH,
      12 * u
    );
    bg.lineStyle(2.2 * u, 0xffd166, 1);
    bg.strokeRoundedRect(
      cardCenter.x - cardW / 2,
      cardCenter.y - cardH / 2,
      cardW,
      cardH,
      12 * u
    );
    this.tutorialLayer.add(bg);

    const str = getUiStrings(this.save.lang);
    const titleTxt = this.makeText(
      cardCenter.x - cardW / 2 + 12 * u,
      cardCenter.y - cardH / 2 + 10 * u,
      str.tutorialHeader[step],
      {
        fontSize: `${Math.round(11.5 * u)}px`,
        fontStyle: 'bold',
        color: '#ffd166'
      }
    );
    const bodyTxt = this.makeText(
      cardCenter.x - cardW / 2 + 12 * u,
      cardCenter.y - cardH / 2 + 30 * u,
      str.tutorialBody[step],
      {
        fontSize: `${Math.round(10.5 * u)}px`,
        color: '#f5e1cc',
        lineSpacing: 3 * u,
        wordWrap: { width: cardW - 24 * u }
      }
    );

    // Compact "Skip" button in top-right of guide card
    const skipX = cardCenter.x + cardW / 2 - 42 * u;
    const skipY = cardCenter.y - cardH / 2 + 16 * u;
    const skipTxt = this.makeText(skipX, skipY, str.tutorialSkip, {
      fontSize: `${Math.round(9.5 * u)}px`,
      fontStyle: 'bold',
      color: '#cfb39d'
    }).setOrigin(0.5);
    const skipHit = this.add
      .zone(skipX, skipY, 76 * u, 24 * u)
      .setInteractive({ useHandCursor: true });
    skipHit.on('pointerup', () => {
      this.soundMgr.playButtonClick();
      this.engine.skipTutorial();
      void this.sdk.saveProgress(this.save);
      this.rebuildShelves();
      this.rebuildTutorial();
    });

    this.tutorialLayer.add([titleTxt, bodyTxt, skipTxt, skipHit]);

    // Animated pointer hand for each onboarding step
    if (step === 1) {
      const fromPos = getShelfCellWorldPos(this.layout.shelves[1], 4, 0);
      const toPos = getShelfCellWorldPos(this.layout.shelves[0], 4, 2);
      const hand = this.add
        .image(fromPos.x + 8 * u, fromPos.y + 18 * u, 'hand_cursor')
        .setScale(0.62 * u);
      this.tutorialLayer.add(hand);

      this.tutorialTween = this.tweens.add({
        targets: hand,
        x: toPos.x + 8 * u,
        y: toPos.y + 18 * u,
        duration: 950,
        ease: 'Sine.easeInOut',
        repeat: -1,
        repeatDelay: 250
      });
    } else if (step === 2) {
      const heroRects = getHeroCardRects(this.layout, state.heroes.length);
      const targetHero = heroRects[1] ?? heroRects[0];
      const hand = this.add
        .image(targetHero.x + 28 * u, targetHero.y + 38 * u, 'hand_cursor')
        .setScale(0.62 * u);
      this.tutorialLayer.add(hand);

      this.tutorialTween = this.tweens.add({
        targets: hand,
        y: targetHero.y + 24 * u,
        duration: 520,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1
      });
    } else if (step === 3) {
      const btn = this.layout.furnaceBatchBtn;
      const hand = this.add
        .image(btn.x + 14 * u, btn.y + 28 * u, 'hand_cursor')
        .setScale(0.62 * u);
      this.tutorialLayer.add(hand);

      this.tutorialTween = this.tweens.add({
        targets: hand,
        y: btn.y + 12 * u,
        duration: 520,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1
      });
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color = '#ffd166',
    scale = 1
  ): void {
    const u = this.layout.u;
    const t = this.makeText(x, y, text, {
      fontSize: `${Math.round(15 * u * scale)}px`,
      fontStyle: 'bold',
      color,
      stroke: '#160e0a',
      strokeThickness: 3 * u
    }).setOrigin(0.5);
    this.fxLayer.add(t);

    this.tweens.add({
      targets: t,
      y: y - 42 * u,
      alpha: 0,
      duration: 850,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy()
    });
  }

  private playFurnaceBurstFx(): void {
    const { furnaceBatchBtn, furnaceRect, u } = this.layout;
    // Spark burst from "More Ingots" button & hearth mouth
    this.sparkEmitter.emitParticleAt(furnaceBatchBtn.x, furnaceBatchBtn.y - 6 * u, 16);
    this.sparkEmitter.emitParticleAt(furnaceRect.x - furnaceRect.w * 0.22, furnaceRect.y + 8 * u, 10);

    // Rising warm bellows smoke puffs
    for (let i = 0; i < 5; i++) {
      const sx = furnaceBatchBtn.x + (i - 2) * 18 * u;
      const sy = furnaceBatchBtn.y - 12 * u;
      const puff = this.add
        .circle(sx, sy, (6 + (i % 3) * 2.5) * u, i % 2 === 0 ? 0xffbe82 : 0x7a5747, 0.45)
        .setDepth(270);
      this.tweens.add({
        targets: puff,
        x: sx + (i - 2) * 12 * u,
        y: sy - (36 + (i % 2) * 16) * u,
        scaleX: 2.3,
        scaleY: 2.3,
        alpha: 0,
        delay: i * 30,
        duration: 460,
        ease: 'Cubic.easeOut',
        onComplete: () => puff.destroy()
      });
    }
  }

  private playMergeSlamFx(
    shelfId: number,
    fromTier: number,
    hotBonus?: boolean,
    multiplier = 1
  ): void {
    const sr =
      shelfId === 6 ? this.layout.tempShelfRect : this.layout.shelves[shelfId];
    if (!sr) return;
    const u = this.layout.u;
    const tex = getIngotTextureKey(fromTier as 1 | 2 | 3 | 4 | 5);
    const highCombo = multiplier >= 3;
    const maxCombo = multiplier >= 5;

    // 3-into-1 convergence slam ghosts
    for (let i = -1; i <= 1; i++) {
      const ghost = this.add
        .image(sr.x + i * 32 * u, sr.y, tex)
        .setScale(0.28 * u)
        .setDepth(280);
      this.tweens.add({
        targets: ghost,
        x: sr.x,
        y: sr.y,
        scaleX: 0.12 * u,
        scaleY: 0.12 * u,
        alpha: 0,
        duration: 140,
        ease: 'Back.easeIn',
        onComplete: () => ghost.destroy()
      });
    }

    // Animated Forging Hammer Slam onto the shelf!
    const hammer = this.add
      .image(sr.x + 26 * u, sr.y - 34 * u, 'hammer_icon')
      .setOrigin(0.25, 0.85)
      .setScale((maxCombo ? 0.74 : highCombo ? 0.68 : 0.62) * u)
      .setAngle(48)
      .setDepth(305);
    this.tweens.add({
      targets: hammer,
      angle: -22,
      x: sr.x + 10 * u,
      y: sr.y - 6 * u,
      duration: 110,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        const shakeDur = maxCombo ? 145 : highCombo ? 110 : 75;
        const shakeInt = maxCombo ? 0.0085 : highCombo ? 0.0055 : 0.003;
        this.cameras.main.shake(shakeDur, shakeInt);
        this.sparkEmitter.emitParticleAt(sr.x, sr.y, maxCombo ? 46 : highCombo ? 34 : 24);
        this.tweens.add({
          targets: hammer,
          angle: 20,
          alpha: 0,
          duration: 180,
          ease: 'Cubic.easeOut',
          onComplete: () => hammer.destroy()
        });
      }
    });

    // Expanding shockwave ring
    const ringColor = maxCombo ? 0x48f0e0 : hotBonus ? 0xff8c2b : 0xffd166;
    const ring = this.add
      .circle(sr.x, sr.y, 12 * u, ringColor, 0)
      .setStrokeStyle((highCombo ? 4 : 3) * u, ringColor, 0.95)
      .setDepth(285);
    this.tweens.add({
      targets: ring,
      scaleX: maxCombo ? 4.4 : highCombo ? 3.8 : 3.2,
      scaleY: maxCombo ? 4.4 : highCombo ? 3.8 : 3.2,
      alpha: 0,
      delay: 80,
      duration: maxCombo ? 340 : 280,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy()
    });

    // Secondary radiant burst ring on ×3 / ×5 combos
    if (highCombo) {
      const outerRing = this.add
        .circle(sr.x, sr.y, 16 * u, 0xffe66d, 0)
        .setStrokeStyle(2.5 * u, 0xffe66d, 0.9)
        .setDepth(284);
      this.tweens.add({
        targets: outerRing,
        scaleX: maxCombo ? 5.2 : 4.2,
        scaleY: maxCombo ? 5.2 : 4.2,
        alpha: 0,
        delay: 120,
        duration: 360,
        ease: 'Cubic.easeOut',
        onComplete: () => outerRing.destroy()
      });
    }
  }

  private playOrderDeliveryFx(
    slotIndex: number,
    tier: number,
    sourceShelfId?: number,
    viaAutoHammer?: boolean
  ): void {
    const heroRects = getHeroCardRects(
      this.layout,
      this.engine.getState().heroes.length
    );
    const hr = heroRects[slotIndex];
    if (!hr) return;
    const u = this.layout.u;

    // Fly forged item sprite into Hero card
    const origin = viaAutoHammer
      ? { x: this.layout.hammerBtn.x, y: this.layout.hammerBtn.y }
      : sourceShelfId !== undefined
        ? (sourceShelfId === 6
            ? this.layout.tempShelfRect
            : this.layout.shelves[sourceShelfId]) ?? hr
        : hr;

    const itemFly = this.add
      .image(origin.x, origin.y, getForgedItemTextureKey(tier as 1 | 2 | 3 | 4 | 5))
      .setScale(0.36 * u)
      .setDepth(290);
    this.soundMgr.playWhoosh();

    this.tweens.add({
      targets: itemFly,
      x: hr.x,
      y: hr.y - 10 * u,
      scaleX: 0.5 * u,
      scaleY: 0.5 * u,
      duration: 240,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        this.sparkEmitter.emitParticleAt(hr.x, hr.y, 14);
        itemFly.destroy();
      }
    });

    // Coin fountain arcing to HUD Gold Badge
    const goldTarget = this.layout.hud.goldBadge;
    for (let i = 0; i < 5; i++) {
      const c = this.add
        .image(hr.x + (i - 2) * 8 * u, hr.y, 'coin_sm')
        .setScale(0.58 * u)
        .setDepth(295);
      this.tweens.add({
        targets: c,
        x: goldTarget.x,
        y: goldTarget.y,
        scaleX: 0.32 * u,
        scaleY: 0.32 * u,
        delay: 70 + i * 45,
        duration: 380,
        ease: 'Cubic.easeIn',
        onComplete: () => c.destroy()
      });
    }
  }

  private processEngineEvents(
    events: ForgeEvent[],
    furnaceBatchBeforeIds?: Set<string>
  ): void {
    if (events.length === 0) return;

    let needHeroes = false;
    let needShelves = false;
    let needBoosters = false;
    let needFurnace = false;
    let hadBatchSpawn = false;

    for (const ev of events) {
      switch (ev.type) {
        case 'ingot_moved':
          this.soundMgr.playPlace();
          needHeroes = true; // Refresh 1-tap quick deliver badges
          if (this.engine.getState().hotShelfId !== null) {
            needShelves = true;
          }
          this.rebuildTutorial();
          break;
        case 'merge': {
          this.soundMgr.playMerge(ev.comboCount, ev.fromTier);
          this.playMergeSlamFx(
            ev.shelfId,
            ev.fromTier,
            Boolean(ev.hotBonus || ev.moltenBonus),
            ev.multiplier
          );
          if (ev.multiplier > this.save.stats.bestCombo) {
            this.save.stats.bestCombo = ev.multiplier;
            void this.sdk.saveProgress(this.save);
          }
          const sr =
            ev.shelfId === 6 ? this.layout.tempShelfRect : this.layout.shelves[ev.shelfId];
          if (sr) {
            const parts: string[] = [];
            const str = getUiStrings(this.save.lang);
            if (ev.moltenBonus) parts.push(str.fxMoltenMerge);
            if (ev.multiplier > 1) parts.push(str.fxCombo(ev.multiplier));
            if (ev.hotBonus) parts.push('🔥');
            parts.push(`+${ev.bonusGold}🪙`);
            this.spawnFloatingText(
              sr.x,
              sr.y - 18 * this.layout.u,
              `⚒️ ${parts.join(' ')}`,
              ev.moltenBonus || ev.hotBonus
                ? '#ff9f43'
                : ev.multiplier > 1
                  ? '#7cf2a6'
                  : '#ffd166',
              ev.moltenBonus || ev.multiplier > 1 ? 1.15 : 1
            );
          }
          if (ev.hotBonus) {
            needShelves = true;
          }
          needHeroes = true;
          needFurnace = true;
          break;
        }
        case 'order_completed': {
          this.soundMgr.playCoins();
          this.playOrderDeliveryFx(
            ev.slotIndex,
            ev.tier,
            ev.sourceShelfId,
            ev.viaAutoHammer
          );
          const heroRects = getHeroCardRects(
            this.layout,
            this.engine.getState().heroes.length
          );
          const hr = heroRects[ev.slotIndex];
          if (hr) {
            this.spawnFloatingText(
              hr.x,
              hr.y - 10 * this.layout.u,
              ev.blueprintEarned
                ? `+${ev.goldEarned}🪙 +📜!`
                : `+${ev.goldEarned}🪙!`,
              '#ffe66d',
              1.18
            );
          }
          needHeroes = true;
          needFurnace = true;
          break;
        }
        case 'tier_discovered': {
          this.soundMgr.playDiscovery();
          const str = getUiStrings(this.save.lang);
          const itemLabel = getTierCopy(ev.tier, this.save.lang).orderItem;
          const center = this.layout.pt(187.5, 224);
          this.spawnFloatingText(
            center.x,
            center.y,
            str.fxDiscovery(itemLabel, ev.bonusGold),
            '#48f0e0',
            1.02
          );
          void this.sdk.saveProgress(this.save);
          break;
        }
        case 'order_spawned':
          if (ev.order.isRoyal) {
            this.soundMgr.playRoyalHorn();
          }
          needHeroes = true;
          break;
        case 'royal_accepted':
        case 'royal_declined':
          needHeroes = true;
          break;
        case 'hero_left_angry': {
          this.soundMgr.playAngryLeave();
          this.cameras.main.shake(105, 0.0045);
          const heroRects = getHeroCardRects(
            this.layout,
            this.engine.getState().heroes.length
          );
          const hr = heroRects[ev.slotIndex];
          if (hr) {
            this.spawnFloatingText(
              hr.x,
              hr.y,
              getUiStrings(this.save.lang).fxHeroLeft,
              '#ff6b6b',
              1.12
            );
          }
          needHeroes = true;
          break;
        }
        case 'batch_spawned':
          hadBatchSpawn = true;
          if (ev.manual) {
            this.soundMgr.playFurnaceBellows();
            this.playFurnaceBurstFx();
            this.spawnFloatingText(
              this.layout.furnaceBatchBtn.x,
              this.layout.furnaceBatchBtn.y - 26 * this.layout.u,
              `+${ev.bonusGold} 🪙`,
              '#ffbe82'
            );
          } else if (ev.spawnedCount > 0) {
            this.soundMgr.playWhoosh();
          }
          needHeroes = true;
          needFurnace = true;
          break;
        case 'magnet_sorted':
          this.soundMgr.playMagnet();
          needBoosters = true;
          needHeroes = true;
          needFurnace = true;
          break;
        case 'auto_hammer':
          this.soundMgr.playMerge(3, 5);
          needBoosters = true;
          needHeroes = true;
          break;
        case 'temp_shelf_unlocked':
          this.soundMgr.playCoins();
          needShelves = true;
          needBoosters = true;
          break;
        case 'fever_started': {
          this.soundMgr.playFeverStart();
          const c = this.layout.pt(187.5, 224);
          this.sparkEmitter.emitParticleAt(c.x, c.y, 28);
          this.spawnFloatingText(
            c.x,
            c.y,
            getUiStrings(this.save.lang).fxFeverStart,
            '#ffe66d',
            1.15
          );
          needHeroes = true;
          break;
        }
        case 'fever_ended':
          needHeroes = true;
          break;
        case 'contract_completed': {
          this.soundMgr.playContractComplete();
          const c = this.layout.pt(187.5, 250);
          this.spawnFloatingText(
            c.x,
            c.y,
            getUiStrings(this.save.lang).fxContractComplete(ev.contract.rewardGold),
            '#7cf2a6',
            1.12
          );
          break;
        }
        case 'second_chance_used': {
          this.soundMgr.playFeverStart();
          const str = getUiStrings(this.save.lang);
          const c = this.layout.pt(187.5, 340);
          this.sparkEmitter.emitParticleAt(c.x, c.y, 24);
          this.spawnFloatingText(
            c.x,
            c.y,
            ev.clearedCount > 0
              ? str.fxSecondChanceClear(ev.clearedCount)
              : str.fxSecondChancePatience,
            '#7cf2a6',
            1.15
          );
          needHeroes = true;
          needFurnace = true;
          break;
        }
        case 'shift_won': {
          this.soundMgr.playVictory();
          this.isPaused = true;
          this.sdk.gameplayStop();
          const st = this.engine.getState();
          if (!this.shiftResultsBanked) {
            this.shiftResultsBanked = true;
            if (st.shift.isDaily) {
              this.lastDailyResult = recordDailyCompletion(
                this.save,
                st.shift.dailyDateKey ?? getDailyDateKey(),
                st.shiftGoldEarned,
                st.shiftBlueprintsEarned,
                st.ordersCompleted,
                st.maxComboInShift
              );
            } else {
              recordShiftCompletion(
                this.save,
                st.shift.shiftNumber,
                st.shiftGoldEarned,
                st.shiftBlueprintsEarned,
                st.ordersCompleted,
                false,
                st.unhappyLeft,
                st.maxComboInShift
              );
              if (st.shift.isEndless) {
                void this.sdk.submitEndlessScore(
                  this.save.bestEndlessOrders,
                  this.save.bestEndlessGold
                );
              }
            }
            void this.sdk.saveProgress(this.save);
          }
          this.overlay.showVictory(this.save, {
            shiftNumber: st.shift.shiftNumber,
            shiftTitle: st.shift.title,
            goldEarned: st.shiftGoldEarned,
            blueprintsEarned: st.shiftBlueprintsEarned,
            ordersCompleted: st.ordersCompleted,
            unhappyLeft: st.unhappyLeft,
            maxCombo: st.maxComboInShift,
            contractCompleted: Boolean(st.contract?.completed),
            isEndless: st.shift.isEndless,
            isDaily: st.shift.isDaily,
            dailyDateKey: st.shift.dailyDateKey,
            dailyBonusGold: this.lastDailyResult?.dailyBonusGold,
            dailyBonusBlueprints: this.lastDailyResult?.dailyBonusBlueprints,
            dailyStreak: this.lastDailyResult?.streak,
            dailyFirstClearToday: this.lastDailyResult?.firstClearToday,
            doubleClaimed: this.shiftDoubleClaimed
          });
          break;
        }
        case 'shift_lost': {
          this.soundMgr.playDefeat();
          this.isPaused = true;
          this.sdk.gameplayStop();
          const st = this.engine.getState();
          this.overlay.showDefeat(this.save, {
            shiftNumber: st.shift.shiftNumber,
            isDaily: st.shift.isDaily,
            reason: ev.reason,
            goldEarned: st.shiftGoldEarned,
            blueprintsEarned: st.shiftBlueprintsEarned,
            ordersCompleted: st.ordersCompleted,
            canSecondChance: !st.secondChanceUsed
          });
          break;
        }
      }
    }

    this.rebuildHud();
    this.rebuildStaticPanels();
    if (needShelves) this.rebuildShelves();
    if (needHeroes) this.rebuildHeroes();
    if (needBoosters) this.rebuildBoosters();
    if (needFurnace) this.rebuildFurnace();
    this.syncIngotViews(true, hadBatchSpawn ? furnaceBatchBeforeIds : undefined);
    this.rebuildTutorial();
  }

  private async handleUnlockTempShelfAd(): Promise<void> {
    if (this.adPending || this.overlay.isOpen()) return;
    this.adPending = true;
    try {
      const ok = await this.sdk.showRewardedVideo('temp_shelf', this.save.lang);
      if (ok) {
        const evs = this.engine.unlockTempShelf();
        this.processEngineEvents(evs);
      }
    } finally {
      this.adPending = false;
    }
  }

  private async handleMagnetClick(): Promise<void> {
    if (this.adPending || this.overlay.isOpen()) return;
    const state = this.engine.getState();
    if (state.magnetCharges > 0) {
      const evs = this.engine.magnetSort(state.elapsedMs, false);
      this.processEngineEvents(evs);
      return;
    }
    if (!state.magnetAdUsed) {
      this.adPending = true;
      try {
        const ok = await this.sdk.showRewardedVideo('magnet_sort', this.save.lang);
        if (ok) {
          const evs = this.engine.magnetSort(this.engine.getState().elapsedMs, true);
          this.processEngineEvents(evs);
        }
      } finally {
        this.adPending = false;
      }
    }
  }

  private async handleClaimDoubleGold(): Promise<void> {
    if (this.adPending || this.shiftDoubleClaimed) return;
    this.adPending = true;
    try {
      const ok = await this.sdk.showRewardedVideo('double_shift_reward', this.save.lang);
      if (ok) {
        const st = this.engine.getState();
        this.shiftDoubleClaimed = true;
        this.save.gold += st.shiftGoldEarned;
        if (st.shift.isEndless) {
          const doubledTotal = st.shiftGoldEarned * 2;
          if (doubledTotal > this.save.bestEndlessGold) {
            this.save.bestEndlessGold = doubledTotal;
          }
        }
        await this.sdk.saveProgress(this.save);
        this.soundMgr.playCoins();
        this.overlay.showVictory(this.save, {
          shiftNumber: st.shift.shiftNumber,
          shiftTitle: st.shift.title,
          goldEarned: st.shiftGoldEarned,
          blueprintsEarned: st.shiftBlueprintsEarned,
          ordersCompleted: st.ordersCompleted,
          unhappyLeft: st.unhappyLeft,
          maxCombo: st.maxComboInShift,
          contractCompleted: Boolean(st.contract?.completed),
          isEndless: st.shift.isEndless,
          isDaily: st.shift.isDaily,
          dailyDateKey: st.shift.dailyDateKey,
          dailyBonusGold: this.lastDailyResult?.dailyBonusGold,
          dailyBonusBlueprints: this.lastDailyResult?.dailyBonusBlueprints,
          dailyStreak: this.lastDailyResult?.streak,
          dailyFirstClearToday: this.lastDailyResult?.firstClearToday,
          doubleClaimed: true
        });
      }
    } finally {
      this.adPending = false;
    }
  }

  private bankPendingLossIfNeeded(): void {
    if (!this.engine || this.shiftResultsBanked) return;
    const st = this.engine.getState();
    if (st.status !== 'lost') return;
    this.shiftResultsBanked = true;
    recordShiftLoss(
      this.save,
      st.shift.shiftNumber,
      st.shiftGoldEarned,
      st.shiftBlueprintsEarned,
      st.ordersCompleted,
      st.maxComboInShift
    );
    if (st.shift.isEndless) {
      void this.sdk.submitEndlessScore(
        this.save.bestEndlessOrders,
        this.save.bestEndlessGold
      );
    }
    void this.sdk.saveProgress(this.save);
  }

  private async handleSecondChance(): Promise<void> {
    if (this.adPending) return;
    this.adPending = true;
    try {
      const ok = await this.sdk.showRewardedVideo('second_chance', this.save.lang);
      if (ok) {
        const evs = this.engine.useSecondChance();
        if (evs.length > 0) {
          this.overlay.close();
          this.isPaused = false;
          this.sdk.gameplayStart();
          this.processEngineEvents(evs);
        }
      }
    } finally {
      this.adPending = false;
    }
  }

  public update(_time: number, delta: number): void {
    if (!this.engine || this.isPaused || this.sdkPaused || this.adPending || this.overlay.isOpen()) {
      return;
    }

    const cappedDt = Math.min(delta, 100);
    const beforeIds = new Set(this.ingotViews.keys());
    const events = this.engine.tick(cappedDt, this.engine.getState().elapsedMs + cappedDt);
    if (events.length > 0) {
      this.processEngineEvents(events, beforeIds);
    }

    // Update smooth progress bars & live hero emotions without rebuilding containers
    const state = this.engine.getState();
    const u = this.layout.u;
    const tNow = state.elapsedMs;
    const inFever = this.engine.isFeverActive();

    for (const hz of this.heroHitZones) {
      const hero = state.heroes[hz.slotIndex];
      if (hero && hero.offerState === 'active') {
        this.drawHeroTimerBar(hero, hz.rect, hz.timerBar);
        const ratio = Math.max(0, Math.min(1, hero.remainingMs / hero.maxMs));
        if (inFever) {
          hz.moodBadge.setText('❄️');
          hz.portrait.clearTint();
          hz.portrait.setPosition(hz.basePortraitX, hz.basePortraitY);
        } else if (ratio <= 0.25) {
          hz.moodBadge.setText('💢');
          hz.portrait.setTint(0xffa8a8);
          hz.portrait.setPosition(
            hz.basePortraitX + Math.sin(tNow * 0.045) * 2.4 * u,
            hz.basePortraitY
          );
          if (ratio <= 0.22 && !this.urgentWarnedOrderIds.has(hero.id)) {
            this.urgentWarnedOrderIds.add(hero.id);
            this.soundMgr.playUrgentTick();
            const warnG = this.add.graphics().setDepth(285);
            warnG.lineStyle(3 * u, 0xff5252, 0.95);
            warnG.strokeRoundedRect(
              hz.rect.x - hz.rect.w / 2,
              hz.rect.y - hz.rect.h / 2,
              hz.rect.w,
              hz.rect.h,
              11 * u
            );
            this.tweens.add({
              targets: warnG,
              alpha: 0,
              duration: 520,
              ease: 'Cubic.easeOut',
              onComplete: () => warnG.destroy()
            });
          }
        } else if (ratio <= 0.5) {
          hz.moodBadge.setText('💧');
          hz.portrait.clearTint();
          hz.portrait.setPosition(
            hz.basePortraitX,
            hz.basePortraitY + Math.sin(tNow * 0.01) * 1.4 * u
          );
        } else {
          hz.moodBadge.setText('');
          hz.portrait.clearTint();
          hz.portrait.setPosition(hz.basePortraitX, hz.basePortraitY);
        }
      }
    }

    // Update Molten Ingot pulsing heat overlays & cooldown bars
    for (const view of this.ingotViews.values()) {
      if (view.ingot.moltenRemainingMs !== undefined || view.moltenTag.visible) {
        this.drawMoltenOverlay(view, tNow);
      }
    }

    // Flicker live hearth flames in bottom furnace
    for (const fl of this.flameSprites) {
      const wave = Math.sin(tNow * 0.014 + fl.phase);
      fl.img.setScale(0.48 * u * (0.94 + wave * 0.08), fl.baseScaleY * (0.9 + wave * 0.16));
      fl.img.setAlpha(0.58 + wave * 0.14);
    }

    this.rollerPhase += cappedDt * 0.032;
    this.drawConveyorRollers();
    this.updateFurnaceBar();
    this.updateComboBarVisual();
  }

  private exposeDebugHandle(): void {
    if (typeof window === 'undefined') return;
    const debugHandle = {
      getSnapshot: () => {
        const st = this.engine.getState();
        return {
          shiftNumber: st.shift.shiftNumber,
          status: st.status,
          ordersCompleted: st.ordersCompleted,
          targetOrders: st.shift.targetOrders,
          shiftGoldEarned: st.shiftGoldEarned,
          saveGold: this.save.gold,
          comboCount: st.comboCount,
          tutorialActive: st.tutorialActive,
          shelves: st.shelves.map((s) => ({
            id: s.id,
            unlocked: s.unlocked,
            capacity: s.capacity,
            tiers: s.cells.map((c) => (c ? c.tier : null))
          })),
          heroes: st.heroes.map((h) =>
            h ? { tier: h.tier, isRoyal: h.isRoyal, offerState: h.offerState } : null
          )
        };
      },
      getLayoutRects: () => ({
        width: this.layout.width,
        height: this.layout.height,
        u: this.layout.u,
        stageX: this.layout.stageX,
        stageY: this.layout.stageY,
        stageW: this.layout.stageW,
        stageH: this.layout.stageH,
        isDesktopWide: this.layout.isDesktopWide
      }),
      getIngotScreenPos: (shelfId: number, cellIndex: number) => {
        const st = this.engine.getState();
        const shelf = st.shelves[shelfId];
        const ingot = shelf?.cells[cellIndex];
        if (!ingot) return null;
        const view = this.ingotViews.get(ingot.id);
        return view ? { x: view.container.x, y: view.container.y, id: ingot.id, tier: ingot.tier } : null;
      },
      getShelfScreenPos: (shelfId: number) => {
        const r = shelfId === 6 ? this.layout.tempShelfRect : this.layout.shelves[shelfId];
        return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
      },
      getTempShelfBtnPos: () => ({
        x: this.layout.tempShelfRect.x,
        y: this.layout.tempShelfRect.y
      }),
      getNewBatchBtnPos: () => ({
        x: this.layout.furnaceBatchBtn.x,
        y: this.layout.furnaceBatchBtn.y
      })
    };
    (window as unknown as { __FORGE_DEBUG__: typeof debugHandle }).__FORGE_DEBUG__ =
      debugHandle;
  }
}
