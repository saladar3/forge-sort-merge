import { getRewardedAdCopy } from '../core/i18n.ts';
import { createDefaultSave, deserializeSave, serializeSave } from '../core/SaveManager.ts';
import type { GameLang, SaveData } from '../core/types.ts';

export type RewardedPlacement =
  | 'temp_shelf'
  | 'magnet_sort'
  | 'double_shift_reward'
  | 'second_chance';

export interface LeaderboardEntry {
  rank: number;
  name: string;
  orders: number;
  gold: number;
  isPlayer?: boolean;
}

const LOCAL_STORAGE_KEY = 'forge_sort_merge_save_v1';
const INTERSTITIAL_COOLDOWN_MS = 90_000;
const AD_TIMEOUT_MS = 35_000;

export interface GamePushLike {
  language?: string;
  platform?: {
    type?: string;
  };
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  player?: {
    get?: (key: string) => unknown;
    set?: (key: string, value: unknown) => void;
    sync?: () => Promise<void>;
    ready?: Promise<void>;
  };
  ads?: {
    isFullscreenAvailable?: boolean;
    showFullscreen?: () => Promise<boolean>;
    showRewardedVideo?: () => Promise<boolean>;
    on?: (event: string, listener: (...args: unknown[]) => void) => void;
  };
  leaderboard?: {
    publishRecord?: (opts: {
      variant?: string;
      override?: boolean;
      record: Record<string, number>;
    }) => Promise<unknown>;
    open?: (opts?: { variant?: string }) => Promise<unknown>;
    fetch?: (opts?: {
      variant?: string;
      limit?: number;
    }) => Promise<{
      players?: {
        name?: string;
        position?: number;
        score?: number;
        orders?: number;
        gold?: number;
      }[];
    }>;
  };
  gameStart?: () => void;
  gameplayStart?: () => void;
  gameplayStop?: () => void;
}

export interface PikabuAdChannel {
  canShow?: () => Promise<boolean>;
  show?: () => Promise<{ rendered?: boolean; rewarded?: boolean } | boolean>;
}

export interface PikabuSDKInstance {
  gameStarted?: () => void;
  storage?: {
    getItem?: (key: string) => Promise<unknown>;
    setItem?: (key: string, value: unknown) => Promise<void>;
  };
  ads?: {
    fullscreen?: PikabuAdChannel;
    rewarded?: PikabuAdChannel;
  };
}

export interface PikabuSDKGlobal {
  init: () => Promise<PikabuSDKInstance>;
}

declare global {
  interface Window {
    gp?: GamePushLike;
    PkbSDK?: PikabuSDKGlobal;
  }
}

const MOCK_GUILD_SMITHS_RU: Omit<LeaderboardEntry, 'rank'>[] = [
  { name: 'Мастер Торвальд', orders: 28, gold: 9400 },
  { name: 'Кузнец Мира', orders: 21, gold: 6850 },
  { name: 'Сталь Бран', orders: 15, gold: 4620 },
  { name: 'Гном Дорн', orders: 10, gold: 2950 },
  { name: 'Ученик Лира', orders: 6, gold: 1480 }
];

const MOCK_GUILD_SMITHS_EN: Omit<LeaderboardEntry, 'rank'>[] = [
  { name: 'Master Thorvald', orders: 28, gold: 9400 },
  { name: 'Blacksmith Mira', orders: 21, gold: 6850 },
  { name: 'Iron Bran', orders: 15, gold: 4620 },
  { name: 'Dwarf Dorn', orders: 10, gold: 2950 },
  { name: 'Apprentice Lyra', orders: 6, gold: 1480 }
];

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

export class PlatformSDK {
  public readonly isMock: boolean;
  private gp: GamePushLike | null;
  private pkbGlobal: PikabuSDKGlobal | null;
  private pkb: PikabuSDKInstance | null = null;
  private memoryFallback: string | null = null;
  private audioPauseListeners = new Set<(paused: boolean) => void>();
  private initialized = false;
  private lastInterstitialAtMs = -INTERSTITIAL_COOLDOWN_MS;

  constructor(
    injectedGp?: GamePushLike | null,
    injectedPkbGlobal?: PikabuSDKGlobal | null
  ) {
    if (injectedGp !== undefined) {
      this.gp = injectedGp;
    } else {
      this.gp = typeof window !== 'undefined' && window.gp ? window.gp : null;
    }

    if (injectedPkbGlobal !== undefined) {
      this.pkbGlobal = injectedPkbGlobal;
    } else {
      this.pkbGlobal =
        typeof window !== 'undefined' && window.PkbSDK ? window.PkbSDK : null;
    }

    this.isMock = !this.gp && !this.pkbGlobal;
  }

  public getLanguage(): GameLang {
    const gpLang = this.gp?.language?.toLowerCase();
    if (gpLang?.startsWith('en')) return 'en';
    if (gpLang?.startsWith('ru')) return 'ru';
    return 'ru';
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // 1. Initialize GamePush if present
    if (this.gp?.player?.ready) {
      await withTimeout(this.gp.player.ready, 250, undefined);
    }

    // 2. Initialize native Pikabu Games SDK (PkbSDK) if present (called strictly once)
    if (this.pkbGlobal && !this.pkb) {
      try {
        this.pkb = await withTimeout(this.pkbGlobal.init(), 1200, null);
      } catch {
        this.pkb = null;
      }
    }

    // 3. Subscribe to GamePush native pause/resume and ad lifecycle events
    try {
      this.gp?.on?.('pause', () => this.emitAudioPause(true));
      this.gp?.on?.('resume', () => this.emitAudioPause(false));
      this.gp?.ads?.on?.('start', () => this.emitAudioPause(true));
      this.gp?.ads?.on?.('close', () => this.emitAudioPause(false));
    } catch {
      // Ignore in mock or partial SDK builds
    }

    // 4. Mandatory Pikabu Games auto-pause & background mute on tab switch / blur / pagehide
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.emitAudioPause(document.hidden);
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', () => this.emitAudioPause(true));
      window.addEventListener('focus', () => this.emitAudioPause(false));
      window.addEventListener('pagehide', () => this.emitAudioPause(true));
      window.addEventListener('pageshow', () => this.emitAudioPause(false));
    }
  }

  public gameReady(): void {
    try {
      this.gp?.gameStart?.();
    } catch {
      // Ignore in mock
    }
    try {
      this.pkb?.gameStarted?.();
    } catch {
      // Ignore in mock
    }
  }

  public gameplayStart(): void {
    try {
      this.gp?.gameplayStart?.();
    } catch {
      // Ignore in mock
    }
  }

  public gameplayStop(): void {
    try {
      this.gp?.gameplayStop?.();
    } catch {
      // Ignore in mock
    }
  }

  public onAudioPause(listener: (paused: boolean) => void): () => void {
    this.audioPauseListeners.add(listener);
    return () => {
      this.audioPauseListeners.delete(listener);
    };
  }

  private emitAudioPause(paused: boolean): void {
    for (const listener of this.audioPauseListeners) {
      listener(paused);
    }
  }

  public async loadProgress(): Promise<SaveData> {
    // 1. GamePush Cloud Save
    try {
      const gpRaw = this.gp?.player?.get?.(LOCAL_STORAGE_KEY);
      if (typeof gpRaw === 'string' && gpRaw.length > 0) {
        return deserializeSave(gpRaw);
      }
    } catch {
      // Fall through
    }

    // 2. Native Pikabu Games Cloud Storage (works for both signed-in users and guests)
    try {
      if (this.pkb?.storage?.getItem) {
        const pkbRaw = await withTimeout(
          this.pkb.storage.getItem(LOCAL_STORAGE_KEY),
          800,
          null
        );
        if (typeof pkbRaw === 'string' && pkbRaw.length > 0) {
          return deserializeSave(pkbRaw);
        }
        if (pkbRaw && typeof pkbRaw === 'object') {
          return deserializeSave(JSON.stringify(pkbRaw));
        }
      }
    } catch {
      // Fall through to localStorage
    }

    // 3. Browser localStorage
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (stored) {
          return deserializeSave(stored);
        }
      }
    } catch {
      // Private mode or restricted storage
    }

    if (this.memoryFallback) {
      return deserializeSave(this.memoryFallback);
    }

    return createDefaultSave(this.getLanguage());
  }

  public async saveProgress(data: SaveData): Promise<void> {
    const serialized = serializeSave(data);
    this.memoryFallback = serialized;

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
      }
    } catch {
      // Ignore storage quota / privacy block
    }

    try {
      if (this.gp?.player?.set) {
        this.gp.player.set(LOCAL_STORAGE_KEY, serialized);
        await withTimeout(this.gp.player.sync?.() ?? Promise.resolve(), 1500, undefined);
      }
    } catch {
      // Ignore in mock or offline mode
    }

    try {
      if (this.pkb?.storage?.setItem) {
        await withTimeout(
          this.pkb.storage.setItem(LOCAL_STORAGE_KEY, JSON.parse(serialized)),
          1500,
          undefined
        );
      }
    } catch {
      // Ignore in mock or offline mode
    }
  }

  public async submitEndlessScore(orders: number, gold: number): Promise<void> {
    if (orders <= 0 && gold <= 0) return;
    try {
      if (this.gp?.leaderboard?.publishRecord) {
        await withTimeout(
          this.gp.leaderboard.publishRecord({
            variant: 'endless_orders',
            override: false,
            record: {
              score: orders,
              orders,
              gold
            }
          }),
          2000,
          undefined
        );
      }
    } catch {
      // Ignore offline/mock leaderboard failure
    }
  }

  public async fetchEndlessLeaderboard(
    save: SaveData,
    lang: GameLang = save.lang
  ): Promise<LeaderboardEntry[]> {
    try {
      if (this.gp?.leaderboard?.fetch) {
        const res = await withTimeout(
          this.gp.leaderboard.fetch({
            variant: 'endless_orders',
            limit: 6
          }),
          2000,
          null
        );
        if (res?.players && res.players.length > 0) {
          return res.players.map((p, idx) => ({
            rank: p.position ?? idx + 1,
            name: p.name || (lang === 'en' ? 'Blacksmith' : 'Кузнец'),
            orders: p.orders ?? p.score ?? 0,
            gold: p.gold ?? 0
          }));
        }
      }
    } catch {
      // Fall back to local guild board below
    }

    const base = lang === 'en' ? MOCK_GUILD_SMITHS_EN : MOCK_GUILD_SMITHS_RU;
    const playerName = lang === 'en' ? 'You (Smith)' : 'Вы (Кузнец)';
    const combined: Omit<LeaderboardEntry, 'rank'>[] = [
      ...base,
      {
        name: playerName,
        orders: save.bestEndlessOrders,
        gold: save.bestEndlessGold,
        isPlayer: true
      }
    ];
    combined.sort((a, b) => (b.orders !== a.orders ? b.orders - a.orders : b.gold - a.gold));
    return combined.slice(0, 6).map((entry, idx) => ({
      rank: idx + 1,
      ...entry
    }));
  }

  public async openNativeLeaderboard(): Promise<boolean> {
    try {
      if (this.gp?.leaderboard?.open) {
        await this.gp.leaderboard.open({ variant: 'endless_orders' });
        return true;
      }
    } catch {
      // Fallback to in-game modal
    }
    return false;
  }

  public async showInterstitialBetweenShifts(nowMs: number = Date.now()): Promise<boolean> {
    if (nowMs - this.lastInterstitialAtMs < INTERSTITIAL_COOLDOWN_MS) {
      return false;
    }

    // 1. GamePush Fullscreen Interstitial (AdBlock-safe)
    if (this.gp?.ads?.showFullscreen) {
      this.lastInterstitialAtMs = nowMs;
      this.emitAudioPause(true);
      this.gameplayStop();
      try {
        const ok = await withTimeout(this.gp.ads.showFullscreen(), AD_TIMEOUT_MS, false);
        return Boolean(ok);
      } catch {
        return false;
      } finally {
        this.emitAudioPause(false);
        this.gameplayStart();
      }
    }

    // 2. Native Pikabu Games Fullscreen Interstitial (AdBlock-safe)
    if (this.pkb?.ads?.fullscreen?.show) {
      try {
        const canShow = this.pkb.ads.fullscreen.canShow
          ? await withTimeout(this.pkb.ads.fullscreen.canShow(), 1500, false)
          : true;
        if (!canShow) return false;
      } catch {
        return false;
      }

      this.lastInterstitialAtMs = nowMs;
      this.emitAudioPause(true);
      this.gameplayStop();
      try {
        const res = await withTimeout(this.pkb.ads.fullscreen.show(), AD_TIMEOUT_MS, false);
        return typeof res === 'boolean' ? res : Boolean(res?.rendered);
      } catch {
        return false;
      } finally {
        this.emitAudioPause(false);
        this.gameplayStart();
      }
    }

    return false;
  }

  public async showRewardedVideo(
    placement: RewardedPlacement,
    lang: GameLang = this.getLanguage()
  ): Promise<boolean> {
    this.emitAudioPause(true);
    this.gameplayStop();

    try {
      // 1. GamePush Rewarded Video (AdBlock-safe)
      if (this.gp?.ads?.showRewardedVideo) {
        const ok = await withTimeout(this.gp.ads.showRewardedVideo(), AD_TIMEOUT_MS, false);
        return Boolean(ok);
      }

      // 2. Native Pikabu Games Rewarded Video (AdBlock-safe)
      if (this.pkb?.ads?.rewarded?.show) {
        const canShow = this.pkb.ads.rewarded.canShow
          ? await withTimeout(this.pkb.ads.rewarded.canShow(), 1500, false)
          : true;
        if (!canShow) return false;
        const res = await withTimeout(this.pkb.ads.rewarded.show(), AD_TIMEOUT_MS, false);
        if (typeof res === 'boolean') return res;
        return Boolean(res?.rewarded ?? res?.rendered);
      }

      // 3. Standalone / Mock interactive Rewarded Video overlay
      return await this.showMockAdModal(placement, lang);
    } catch {
      return false;
    } finally {
      this.emitAudioPause(false);
      this.gameplayStart();
    }
  }

  private showMockAdModal(placement: RewardedPlacement, lang: GameLang): Promise<boolean> {
    if (typeof document === 'undefined') {
      return Promise.resolve(true);
    }

    const meta = getRewardedAdCopy(placement, lang);

    return new Promise<boolean>((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.id = 'forge-mock-rewarded-overlay';
      backdrop.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:9999',
        'background:rgba(12,7,5,0.86)',
        'backdrop-filter:blur(4px)',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'padding:16px'
      ].join(';');

      const card = document.createElement('div');
      card.style.cssText = [
        'width:min(340px,100%)',
        'background:linear-gradient(180deg,#2d1d16 0%,#1a100c 100%)',
        'border:2px solid #f4a261',
        'border-radius:16px',
        'padding:20px',
        'color:#fff3e6',
        'text-align:center',
        'box-shadow:0 20px 50px rgba(0,0,0,0.7)'
      ].join(';');

      const badge = document.createElement('div');
      badge.textContent = meta.badge;
      badge.style.cssText =
        'font-size:11px;font-weight:700;letter-spacing:0.6px;color:#ffd166;margin-bottom:10px;';

      const title = document.createElement('div');
      title.textContent = meta.title;
      title.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:6px;';

      const desc = document.createElement('div');
      desc.textContent = meta.description;
      desc.style.cssText = 'font-size:13px;color:#e0c9b8;margin-bottom:16px;line-height:1.35;';

      const barWrap = document.createElement('div');
      barWrap.style.cssText =
        'width:100%;height:10px;background:#120a07;border-radius:99px;overflow:hidden;border:1px solid #593b2e;margin-bottom:16px;';

      const barFill = document.createElement('div');
      barFill.style.cssText =
        'width:0%;height:100%;background:linear-gradient(90deg,#f4a261,#ffd166);transition:width 1.4s linear;';
      barWrap.appendChild(barFill);

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:10px;justify-content:center;';

      const claimBtn = document.createElement('button');
      claimBtn.textContent = meta.watching;
      claimBtn.disabled = true;
      claimBtn.style.cssText = [
        'flex:1',
        'padding:11px 12px',
        'border-radius:10px',
        'border:none',
        'font-weight:800',
        'font-size:14px',
        'background:#4a352b',
        'color:#bba494',
        'cursor:not-allowed'
      ].join(';');

      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = meta.close;
      cancelBtn.style.cssText = [
        'padding:11px 12px',
        'border-radius:10px',
        'border:1px solid #6e4e3f',
        'background:transparent',
        'color:#d4bfb0',
        'font-weight:600',
        'font-size:13px',
        'cursor:pointer'
      ].join(';');

      btnRow.append(claimBtn, cancelBtn);
      card.append(badge, title, desc, barWrap, btnRow);
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);

      let finished = false;
      const cleanup = (rewarded: boolean) => {
        if (finished) return;
        finished = true;
        backdrop.remove();
        resolve(rewarded);
      };

      requestAnimationFrame(() => {
        barFill.style.width = '100%';
      });

      const timer = setTimeout(() => {
        if (finished) return;
        claimBtn.disabled = false;
        claimBtn.textContent = meta.claim;
        claimBtn.style.background = 'linear-gradient(180deg,#f7b733,#e08b1e)';
        claimBtn.style.color = '#241206';
        claimBtn.style.cursor = 'pointer';
      }, 1400);

      claimBtn.addEventListener('click', () => {
        clearTimeout(timer);
        cleanup(true);
      });

      cancelBtn.addEventListener('click', () => {
        clearTimeout(timer);
        cleanup(false);
      });
    });
  }
}
