import Phaser from 'phaser';
import { SoundManager } from './audio/SoundManager.ts';
import { ForgeScene } from './scenes/ForgeScene.ts';
import { PlatformSDK, type GamePushLike } from './sdk/PlatformSDK.ts';

declare global {
  interface Window {
    __GP_READY_PROMISE__?: Promise<GamePushLike>;
  }
}

async function waitForGamePushIfPresent(): Promise<void> {
  if (typeof window === 'undefined' || window.gp || !window.__GP_READY_PROMISE__) {
    return;
  }
  try {
    // Cap SDK wait to 1200ms so first player interaction always stays well under < 3s
    await Promise.race([
      window.__GP_READY_PROMISE__,
      new Promise<void>((resolve) => setTimeout(resolve, 1200))
    ]);
  } catch {
    // Fall back gracefully to mock mode
  }
}

async function bootstrap(): Promise<void> {
  await waitForGamePushIfPresent();
  const sdk = new PlatformSDK();
  await sdk.init();
  const save = await sdk.loadProgress();
  const sound = new SoundManager(save.muted, save.ambienceMuted);

  sdk.onAudioPause((paused) => {
    sound.setSdkPaused(paused);
  });

  const parent = document.getElementById('app') ?? document.body;

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#160e0a',
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: window.innerWidth || 375,
      height: window.innerHeight || 812
    },
    render: {
      antialias: true,
      roundPixels: false
    },
    scene: [ForgeScene]
  });

  game.scene.start('ForgeScene', { sdk, save, sound });
}

void bootstrap();
