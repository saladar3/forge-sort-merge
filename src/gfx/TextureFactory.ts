import Phaser from 'phaser';
import type { HeroArchetype, IngotTier } from '../core/types.ts';

function createCanvasTex(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): void {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  draw(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function ensureProceduralTextures(scene: Phaser.Scene): void {
  generateEnvironmentTextures(scene);
  generateShelfTextures(scene);
  generateCardAndButtonTextures(scene);
  generateIngotTextures(scene);
  generateForgedItemIcons(scene);
  generateHeroPortraits(scene);
  generateFxAndUiIcons(scene);
}

export function getIngotTextureKey(tier: IngotTier): string {
  return `ingot_${tier}`;
}

export function getForgedItemTextureKey(tier: IngotTier): string {
  return `item_${tier}`;
}

function generateEnvironmentTextures(scene: Phaser.Scene): void {
  // Rich warm medieval stone masonry tile (256x256)
  createCanvasTex(scene, 'forge_wall_tile', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#140c08';
    ctx.fillRect(0, 0, w, h);

    const rows = 4;
    const cols = 2;
    const bh = h / rows;
    const bw = w / cols;
    const tones = ['#231610', '#2a1a13', '#1f130e', '#2e1c14', '#261711'];

    for (let r = 0; r < rows; r++) {
      const shift = r % 2 === 0 ? 0 : bw / 2;
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + shift + 3;
        const by = r * bh + 3;
        const sw = bw - 6;
        const sh = bh - 6;
        const tone = tones[(r * 3 + c + 5) % tones.length];

        const grad = ctx.createLinearGradient(bx, by, bx, by + sh);
        grad.addColorStop(0, '#362219');
        grad.addColorStop(0.2, tone);
        grad.addColorStop(1, '#160d09');

        roundRectPath(ctx, bx, by, sw, sh, 6);
        ctx.fillStyle = grad;
        ctx.fill();

        // Subtle top bevel & stone speckles
        ctx.strokeStyle = 'rgba(255, 198, 145, 0.06)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  });

  // Detailed Stone & Molten Hearth Furnace Panel (710x320 = 2x of 355x160)
  createCanvasTex(scene, 'furnace_bg', 710, 320, (ctx, w, h) => {
    // Outer stone body
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#40281d');
    bgGrad.addColorStop(0.15, '#2b1912');
    bgGrad.addColorStop(1, '#190d09');
    roundRectPath(ctx, 4, 4, w - 8, h - 8, 28);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Inner firelight glow radiating from bottom coals
    const glow = ctx.createRadialGradient(w * 0.3, h * 0.88, 16, w * 0.3, h * 0.88, 260);
    glow.addColorStop(0, 'rgba(255, 128, 36, 0.38)');
    glow.addColorStop(0.55, 'rgba(217, 72, 24, 0.14)');
    glow.addColorStop(1, 'rgba(255, 80, 0, 0)');
    roundRectPath(ctx, 4, 4, w - 8, h - 8, 28);
    ctx.fillStyle = glow;
    ctx.fill();

    // Metallic rim & rivets
    roundRectPath(ctx, 4, 4, w - 8, h - 8, 28);
    ctx.strokeStyle = '#c97434';
    ctx.lineWidth = 4;
    ctx.stroke();

    roundRectPath(ctx, 10, 10, w - 20, h - 20, 22);
    ctx.strokeStyle = 'rgba(255, 220, 168, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Corner forge rivets
    const rivets = [
      [22, 22],
      [w - 22, 22],
      [22, h - 22],
      [w - 22, h - 22]
    ];
    for (const [rx, ry] of rivets) {
      const rg = ctx.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 7);
      rg.addColorStop(0, '#ffd49e');
      rg.addColorStop(0.5, '#8c5a38');
      rg.addColorStop(1, '#2e1a10');
      ctx.beginPath();
      ctx.arc(rx, ry, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = rg;
      ctx.fill();
    }

    // Conveyor hearth bay on left side
    const bayX = 24;
    const bayY = 122;
    const bayW = 340;
    const bayH = 148;
    const bayGrad = ctx.createLinearGradient(bayX, bayY, bayX, bayY + bayH);
    bayGrad.addColorStop(0, '#120806');
    bayGrad.addColorStop(0.75, '#21100a');
    bayGrad.addColorStop(1, '#3b1508');
    roundRectPath(ctx, bayX, bayY, bayW, bayH, 18);
    ctx.fillStyle = bayGrad;
    ctx.fill();

    // Glowing coal bed along bottom of conveyor bay
    const coalGrad = ctx.createLinearGradient(bayX, bayY + bayH - 28, bayX, bayY + bayH);
    coalGrad.addColorStop(0, 'rgba(255, 106, 20, 0)');
    coalGrad.addColorStop(1, 'rgba(255, 118, 28, 0.55)');
    roundRectPath(ctx, bayX + 4, bayY + bayH - 28, bayW - 8, 24, 10);
    ctx.fillStyle = coalGrad;
    ctx.fill();

    // Steel conveyor track bar
    ctx.fillStyle = '#3a2c26';
    ctx.fillRect(bayX + 10, bayY + bayH - 36, bayW - 20, 14);
    ctx.fillStyle = '#735b4f';
    ctx.fillRect(bayX + 10, bayY + bayH - 36, bayW - 20, 3);

    roundRectPath(ctx, bayX, bayY, bayW, bayH, 18);
    ctx.strokeStyle = '#7a4d34';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
}

function generateShelfTextures(scene: Phaser.Scene): void {
  const variants: {
    key: string;
    woodTop: string;
    woodMid: string;
    woodBot: string;
    border: string;
    glowColor?: string;
    locked?: boolean;
  }[] = [
    {
      key: 'shelf_wood',
      woodTop: '#5b3924',
      woodMid: '#3d2416',
      woodBot: '#24140c',
      border: '#9c6b44'
    },
    {
      key: 'shelf_hot',
      woodTop: '#733519',
      woodMid: '#4c2110',
      woodBot: '#291008',
      border: '#ff9633',
      glowColor: 'rgba(255, 132, 36, 0.35)'
    },
    {
      key: 'shelf_temp',
      woodTop: '#24594c',
      woodMid: '#183d35',
      woodBot: '#0f2621',
      border: '#54f0dd',
      glowColor: 'rgba(72, 240, 224, 0.24)'
    },
    {
      key: 'shelf_locked',
      woodTop: '#2e1f18',
      woodMid: '#211510',
      woodBot: '#150d0a',
      border: '#5e4334',
      locked: true
    }
  ];

  for (const v of variants) {
    createCanvasTex(scene, v.key, 344, 176, (ctx, w, h) => {
      // Drop shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      roundRectPath(ctx, 6, 6, w - 12, h - 14, 20);
      const grad = ctx.createLinearGradient(0, 6, 0, h - 8);
      grad.addColorStop(0, v.woodTop);
      grad.addColorStop(0.55, v.woodMid);
      grad.addColorStop(1, v.woodBot);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // Wood grain horizontal fibers
      ctx.save();
      roundRectPath(ctx, 6, 6, w - 12, h - 14, 20);
      ctx.clip();
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      for (let y = 18; y < h - 16; y += 13) {
        ctx.beginPath();
        ctx.moveTo(8, y);
        ctx.bezierCurveTo(w * 0.33, y + 3, w * 0.66, y - 3, w - 8, y + 1);
        ctx.stroke();
      }

      if (v.glowColor) {
        const rg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.55);
        rg.addColorStop(0, v.glowColor);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }

      // Shelf plank ledge along bottom
      if (!v.locked) {
        const ledgeGrad = ctx.createLinearGradient(0, h - 42, 0, h - 14);
        ledgeGrad.addColorStop(0, 'rgba(255, 210, 160, 0.22)');
        ledgeGrad.addColorStop(0.25, v.woodTop);
        ledgeGrad.addColorStop(1, '#180c07');
        roundRectPath(ctx, 14, h - 42, w - 28, 24, 8);
        ctx.fillStyle = ledgeGrad;
        ctx.fill();
      } else {
        // Diagonal iron bars for locked shelf
        ctx.strokeStyle = 'rgba(130, 110, 96, 0.25)';
        ctx.lineWidth = 6;
        for (let x = -40; x < w + 40; x += 44) {
          ctx.beginPath();
          ctx.moveTo(x, 6);
          ctx.lineTo(x + 48, h - 8);
          ctx.stroke();
        }
      }

      // Top glossy rim highlight
      ctx.fillStyle = 'rgba(255, 232, 200, 0.14)';
      ctx.fillRect(14, 8, w - 28, 5);
      ctx.restore();

      // Iron border & corner rivets
      roundRectPath(ctx, 6, 6, w - 12, h - 14, 20);
      ctx.strokeStyle = v.border;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      const corners = [
        [18, 18],
        [w - 18, 18],
        [18, h - 20],
        [w - 18, h - 20]
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = v.locked ? '#5a4a40' : '#c9a684';
        ctx.fill();
        ctx.strokeStyle = '#1f120b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });
  }
}

function generateCardAndButtonTextures(scene: Phaser.Scene): void {
  // Hero Order Cards (240x252 at 2x)
  const cards: { key: string; top: string; bot: string; border: string; inner: string }[] = [
    {
      key: 'hero_card_normal',
      top: '#442b1d',
      bot: '#24150e',
      border: '#a6764c',
      inner: 'rgba(255,220,175,0.12)'
    },
    {
      key: 'hero_card_royal',
      top: '#631d2f',
      bot: '#2e0d17',
      border: '#ffd166',
      inner: 'rgba(255,225,130,0.22)'
    },
    {
      key: 'hero_card_ready',
      top: '#244d36',
      bot: '#14291d',
      border: '#6bf2a0',
      inner: 'rgba(124,242,166,0.22)'
    }
  ];

  for (const c of cards) {
    createCanvasTex(scene, c.key, 240, 252, (ctx, w, h) => {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      const g = ctx.createLinearGradient(0, 6, 0, h - 8);
      g.addColorStop(0, c.top);
      g.addColorStop(1, c.bot);
      roundRectPath(ctx, 6, 6, w - 12, h - 14, 22);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();

      // Subtle inner sheen
      const sheen = ctx.createLinearGradient(0, 8, 0, 70);
      sheen.addColorStop(0, c.inner);
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      roundRectPath(ctx, 10, 10, w - 20, 62, 16);
      ctx.fillStyle = sheen;
      ctx.fill();

      roundRectPath(ctx, 6, 6, w - 12, h - 14, 22);
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 4;
      ctx.stroke();
    });
  }

  // Glossy 3D RPG Buttons (280x130 at 2x)
  const btns: { key: string; top: string; mid: string; bot: string; border: string }[] = [
    {
      key: 'btn_orange',
      top: '#ffaa44',
      mid: '#e06e19',
      bot: '#9c3e08',
      border: '#ffe08a'
    },
    {
      key: 'btn_teal',
      top: '#327d6e',
      mid: '#1f5449',
      bot: '#12332c',
      border: '#5ef2df'
    },
    {
      key: 'btn_blue',
      top: '#3f63a8',
      mid: '#284173',
      bot: '#19294a',
      border: '#85c4ff'
    },
    {
      key: 'btn_dark',
      top: '#3d2a21',
      mid: '#291b14',
      bot: '#1a100c',
      border: '#704f3c'
    }
  ];

  for (const b of btns) {
    createCanvasTex(scene, b.key, 280, 130, (ctx, w, h) => {
      // Bottom 3D lip shadow
      roundRectPath(ctx, 6, 12, w - 12, h - 16, 22);
      ctx.fillStyle = b.bot;
      ctx.fill();

      // Main face
      const g = ctx.createLinearGradient(0, 6, 0, h - 14);
      g.addColorStop(0, b.top);
      g.addColorStop(0.55, b.mid);
      g.addColorStop(1, b.bot);
      roundRectPath(ctx, 6, 6, w - 12, h - 22, 22);
      ctx.fillStyle = g;
      ctx.fill();

      // Top glass shine
      const shine = ctx.createLinearGradient(0, 10, 0, h * 0.48);
      shine.addColorStop(0, 'rgba(255,255,255,0.34)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      roundRectPath(ctx, 14, 10, w - 28, h * 0.42, 16);
      ctx.fillStyle = shine;
      ctx.fill();

      roundRectPath(ctx, 6, 6, w - 12, h - 22, 22);
      ctx.strokeStyle = b.border;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    });
  }
}

function drawSparkleStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color = '#ffffff'
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.26, y - r * 0.26);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.26, y + r * 0.26);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.26, y + r * 0.26);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.26, y - r * 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function generateIngotTextures(scene: Phaser.Scene): void {
  // 5 3D-faceted hand-painted RPG ingots with distinct silhouettes, specular bevels & warm hearth bounce!

  // Tier 1: Copper — 3D hammered trapezoid copper brick with molten rim bounce & forged stamp
  createCanvasTex(scene, 'ingot_1', 128, 96, (ctx, w, h) => {
    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 10, 50, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer 3D trapezoid silhouette (base & sloped sides)
    const drawBase = () => {
      ctx.beginPath();
      ctx.moveTo(26, 17);
      ctx.lineTo(w - 26, 17);
      ctx.lineTo(w - 10, 58);
      ctx.quadraticCurveTo(w - 9, h - 14, w - 22, h - 14);
      ctx.lineTo(22, h - 14);
      ctx.quadraticCurveTo(9, h - 14, 10, 58);
      ctx.closePath();
    };

    // Front/bottom sloped wall
    const frontG = ctx.createLinearGradient(0, 48, 0, h - 14);
    frontG.addColorStop(0, '#b54d1b');
    frontG.addColorStop(0.55, '#6b280b');
    frontG.addColorStop(1, '#9e3e12'); // warm hearth bounce along bottom edge
    drawBase();
    ctx.fillStyle = frontG;
    ctx.fill();

    // Left sunlit chamfer facet
    const leftG = ctx.createLinearGradient(10, 20, 32, 68);
    leftG.addColorStop(0, '#f7a563');
    leftG.addColorStop(1, '#913912');
    ctx.beginPath();
    ctx.moveTo(26, 17);
    ctx.lineTo(32, 26);
    ctx.lineTo(24, 57);
    ctx.lineTo(10, 58);
    ctx.closePath();
    ctx.fillStyle = leftG;
    ctx.fill();

    // Right shaded chamfer facet
    const rightG = ctx.createLinearGradient(w - 32, 20, w - 10, 68);
    rightG.addColorStop(0, '#87330e');
    rightG.addColorStop(1, '#471806');
    ctx.beginPath();
    ctx.moveTo(w - 26, 17);
    ctx.lineTo(w - 10, 58);
    ctx.lineTo(w - 24, 57);
    ctx.lineTo(w - 32, 26);
    ctx.closePath();
    ctx.fillStyle = rightG;
    ctx.fill();

    // Top hammered plateau face
    const topG = ctx.createLinearGradient(22, 16, w - 22, 62);
    topG.addColorStop(0, '#ffe4bd');
    topG.addColorStop(0.32, '#ef8742');
    topG.addColorStop(0.75, '#c4541d');
    topG.addColorStop(1, '#8c330c');
    ctx.beginPath();
    ctx.moveTo(31, 22);
    ctx.lineTo(w - 31, 22);
    ctx.lineTo(w - 21, 56);
    ctx.lineTo(21, 56);
    ctx.closePath();
    ctx.fillStyle = topG;
    ctx.fill();

    // Subtle hammered surface dimples on copper
    ctx.fillStyle = 'rgba(72, 22, 4, 0.2)';
    for (const [dx, dy, dr] of [
      [38, 34, 4.2],
      [90, 33, 3.8],
      [34, 48, 3.2],
      [94, 47, 3.6]
    ]) {
      ctx.beginPath();
      ctx.ellipse(dx, dy, dr, dr * 0.65, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Diagonal metallic specular streak across top face
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(31, 22);
    ctx.lineTo(w - 31, 22);
    ctx.lineTo(w - 21, 56);
    ctx.lineTo(21, 56);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 246, 228, 0.34)';
    ctx.beginPath();
    ctx.moveTo(36, 18);
    ctx.lineTo(58, 18);
    ctx.lineTo(42, 60);
    ctx.lineTo(22, 60);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp rim highlight along upper bevel edge
    ctx.strokeStyle = 'rgba(255, 232, 198, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 55);
    ctx.lineTo(31, 22);
    ctx.lineTo(w - 31, 22);
    ctx.stroke();

    // Center recessed forge stamp medallion (frames Roman I)
    ctx.beginPath();
    ctx.arc(w / 2, 41, 14.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42, 14, 4, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 165, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Bold hand-painted ink outline
    drawBase();
    ctx.strokeStyle = '#240e05';
    ctx.lineWidth = 3.6;
    ctx.stroke();
  });

  // Tier 2: Iron — 3D chamfered notched forged steel bar with rivets & brushed sheen
  createCanvasTex(scene, 'ingot_2', 128, 96, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 9, 52, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawSteelOutline = () => {
      ctx.beginPath();
      ctx.moveTo(24, 15);
      ctx.lineTo(w - 24, 15);
      ctx.lineTo(w - 13, 30);
      ctx.lineTo(w - 18, 41);
      ctx.lineTo(w - 9, h - 14);
      ctx.lineTo(9, h - 14);
      ctx.lineTo(18, 41);
      ctx.lineTo(13, 30);
      ctx.closePath();
    };

    // Heavy shadowed steel lower body with subtle warm bounce at bottom
    const bodyG = ctx.createLinearGradient(0, 15, 0, h - 14);
    bodyG.addColorStop(0, '#8ba6bf');
    bodyG.addColorStop(0.55, '#3b4e63');
    bodyG.addColorStop(0.88, '#283647');
    bodyG.addColorStop(1, '#4c4648');
    drawSteelOutline();
    ctx.fillStyle = bodyG;
    ctx.fill();

    // Bright left steel bevel
    ctx.beginPath();
    ctx.moveTo(24, 15);
    ctx.lineTo(30, 22);
    ctx.lineTo(24, 54);
    ctx.lineTo(9, h - 14);
    ctx.lineTo(18, 41);
    ctx.lineTo(13, 30);
    ctx.closePath();
    ctx.fillStyle = 'rgba(215, 236, 255, 0.22)';
    ctx.fill();

    // Shaded right steel bevel
    ctx.beginPath();
    ctx.moveTo(w - 24, 15);
    ctx.lineTo(w - 13, 30);
    ctx.lineTo(w - 18, 41);
    ctx.lineTo(w - 9, h - 14);
    ctx.lineTo(w - 24, 54);
    ctx.lineTo(w - 30, 22);
    ctx.closePath();
    ctx.fillStyle = 'rgba(12, 20, 32, 0.36)';
    ctx.fill();

    // Top forged steel plateau
    const topG = ctx.createLinearGradient(22, 18, w - 22, 56);
    topG.addColorStop(0, '#f2f9ff');
    topG.addColorStop(0.35, '#9ab3cc');
    topG.addColorStop(0.75, '#59728c');
    topG.addColorStop(1, '#3b5066');
    ctx.beginPath();
    ctx.moveTo(29, 20);
    ctx.lineTo(w - 29, 20);
    ctx.lineTo(w - 21, 53);
    ctx.lineTo(21, 53);
    ctx.closePath();
    ctx.fillStyle = topG;
    ctx.fill();

    // Brushed steel specular diagonal band
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(29, 20);
    ctx.lineTo(w - 29, 20);
    ctx.lineTo(w - 21, 53);
    ctx.lineTo(21, 53);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.beginPath();
    ctx.moveTo(42, 16);
    ctx.lineTo(62, 16);
    ctx.lineTo(44, 58);
    ctx.lineTo(26, 58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Top plate edge highlight
    ctx.strokeStyle = '#e3f3ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(21, 53);
    ctx.lineTo(29, 20);
    ctx.lineTo(w - 29, 20);
    ctx.stroke();

    // Forged steel rivets on bottom front flange
    for (const rx of [28, w - 28]) {
      const rg = ctx.createRadialGradient(rx - 1.5, h - 25.5, 0.8, rx, h - 24, 4.5);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.55, '#9bb4cc');
      rg.addColorStop(1, '#263545');
      ctx.beginPath();
      ctx.arc(rx, h - 24, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = '#15202b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Recessed center iron groove (frames Roman II)
    roundRectPath(ctx, w / 2 - 18, 25, 36, 25, 5);
    ctx.fillStyle = 'rgba(15, 24, 36, 0.48)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214, 236, 255, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    drawSteelOutline();
    ctx.strokeStyle = '#131d29';
    ctx.lineWidth = 3.6;
    ctx.stroke();
  });

  // Tier 3: Silver — cut faceted octagonal precious silver bullion with icy reflections
  createCanvasTex(scene, 'ingot_3', 128, 96, (ctx, w, h) => {
    const ag = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 58);
    ag.addColorStop(0, 'rgba(205, 244, 255, 0.4)');
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 10, 50, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawHexOutline = () => {
      ctx.beginPath();
      ctx.moveTo(32, 14);
      ctx.lineTo(w - 32, 14);
      ctx.lineTo(w - 8, 45);
      ctx.lineTo(w - 22, h - 14);
      ctx.lineTo(22, h - 14);
      ctx.lineTo(8, 45);
      ctx.closePath();
    };

    // Base silver body
    const baseG = ctx.createLinearGradient(8, 14, w - 8, h - 14);
    baseG.addColorStop(0, '#ffffff');
    baseG.addColorStop(0.38, '#bfe3f7');
    baseG.addColorStop(0.72, '#699dc4');
    baseG.addColorStop(1, '#365d7d');
    drawHexOutline();
    ctx.fillStyle = baseG;
    ctx.fill();

    // Left sunlit facet
    ctx.beginPath();
    ctx.moveTo(32, 14);
    ctx.lineTo(38, 22);
    ctx.lineTo(20, 44);
    ctx.lineTo(8, 45);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();

    // Lower front shadowed facet
    const botG = ctx.createLinearGradient(22, 62, w - 22, h - 14);
    botG.addColorStop(0, '#6a9ec4');
    botG.addColorStop(0.5, '#3b6485');
    botG.addColorStop(1, '#26445e');
    ctx.beginPath();
    ctx.moveTo(28, 63);
    ctx.lineTo(w - 28, 63);
    ctx.lineTo(w - 22, h - 14);
    ctx.lineTo(22, h - 14);
    ctx.closePath();
    ctx.fillStyle = botG;
    ctx.fill();

    // Right dark bevel facet
    ctx.beginPath();
    ctx.moveTo(w - 32, 14);
    ctx.lineTo(w - 8, 45);
    ctx.lineTo(w - 22, h - 14);
    ctx.lineTo(w - 28, 63);
    ctx.lineTo(w - 20, 44);
    ctx.lineTo(w - 38, 22);
    ctx.closePath();
    ctx.fillStyle = 'rgba(24, 52, 78, 0.42)';
    ctx.fill();

    // Top gleaming crystal-silver crown facet
    const topG = ctx.createLinearGradient(24, 20, w - 24, 64);
    topG.addColorStop(0, '#ffffff');
    topG.addColorStop(0.45, '#def4ff');
    topG.addColorStop(0.85, '#8ec2e3');
    topG.addColorStop(1, '#689ec2');
    ctx.beginPath();
    ctx.moveTo(38, 22);
    ctx.lineTo(w - 38, 22);
    ctx.lineTo(w - 20, 44);
    ctx.lineTo(w - 28, 63);
    ctx.lineTo(28, 63);
    ctx.lineTo(20, 44);
    ctx.closePath();
    ctx.fillStyle = topG;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle icy facet diagonal line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(38, 22);
    ctx.lineTo(28, 63);
    ctx.stroke();

    drawHexOutline();
    ctx.strokeStyle = '#173147';
    ctx.lineWidth = 3.6;
    ctx.stroke();

    // Dual crisp 4-point silver glints
    drawSparkleStar(ctx, 97, 23, 11, '#ffffff');
    drawSparkleStar(ctx, 29, 23, 6, '#e6f9ff');
  });

  // Tier 4: Gold — majestic 3D stepped 24K royal bullion with engraved filigree & ruby studs
  createCanvasTex(scene, 'ingot_4', 128, 96, (ctx, w, h) => {
    const ag = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 60);
    ag.addColorStop(0, 'rgba(255, 222, 78, 0.46)');
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 9, 52, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawPlinth = () => {
      ctx.beginPath();
      ctx.moveTo(22, 23);
      ctx.lineTo(w - 22, 23);
      ctx.lineTo(w - 7, h - 13);
      ctx.lineTo(7, h - 13);
      ctx.closePath();
    };

    // Lower gold bullion plinth
    const baseG = ctx.createLinearGradient(8, 23, w - 8, h - 13);
    baseG.addColorStop(0, '#fff099');
    baseG.addColorStop(0.45, '#d68908');
    baseG.addColorStop(0.85, '#8f4f00');
    baseG.addColorStop(1, '#c47506');
    drawPlinth();
    ctx.fillStyle = baseG;
    ctx.fill();

    // Bright left bevel & dark right bevel on plinth
    ctx.beginPath();
    ctx.moveTo(22, 23);
    ctx.lineTo(32, 23);
    ctx.lineTo(22, h - 13);
    ctx.lineTo(7, h - 13);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 250, 198, 0.42)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w - 32, 23);
    ctx.lineTo(w - 22, 23);
    ctx.lineTo(w - 7, h - 13);
    ctx.lineTo(w - 22, h - 13);
    ctx.closePath();
    ctx.fillStyle = 'rgba(72, 32, 0, 0.35)';
    ctx.fill();

    drawPlinth();
    ctx.strokeStyle = '#3b1d00';
    ctx.lineWidth = 3.6;
    ctx.stroke();

    // Raised ornate 24K top crown bar
    const topG = ctx.createLinearGradient(24, 12, w - 24, 59);
    topG.addColorStop(0, '#fffcd4');
    topG.addColorStop(0.32, '#ffdc40');
    topG.addColorStop(0.75, '#d98904');
    topG.addColorStop(1, '#9e5600');
    ctx.beginPath();
    ctx.moveTo(31, 13);
    ctx.lineTo(w - 31, 13);
    ctx.lineTo(w - 19, 57);
    ctx.lineTo(19, 57);
    ctx.closePath();
    ctx.fillStyle = topG;
    ctx.fill();

    // Diagonal liquid-gold specular gloss
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(31, 13);
    ctx.lineTo(w - 31, 13);
    ctx.lineTo(w - 19, 57);
    ctx.lineTo(19, 57);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 235, 0.48)';
    ctx.beginPath();
    ctx.moveTo(40, 10);
    ctx.lineTo(60, 10);
    ctx.lineTo(42, 60);
    ctx.lineTo(24, 60);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(31, 13);
    ctx.lineTo(w - 31, 13);
    ctx.lineTo(w - 19, 57);
    ctx.lineTo(19, 57);
    ctx.closePath();
    ctx.strokeStyle = '#fff9c4';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Engraved inner filigree trim
    ctx.strokeStyle = 'rgba(122, 64, 0, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 19);
    ctx.lineTo(w - 36, 19);
    ctx.lineTo(w - 26, 51);
    ctx.lineTo(26, 51);
    ctx.closePath();
    ctx.stroke();

    // Twin ruby gem studs with specular highlight
    for (const gx of [24, w - 24]) {
      const rubG = ctx.createRadialGradient(gx - 1.5, h - 23.5, 0.8, gx, h - 22, 5);
      rubG.addColorStop(0, '#ff9eb0');
      rubG.addColorStop(0.45, '#ff264e');
      rubG.addColorStop(1, '#75061c');
      ctx.beginPath();
      ctx.arc(gx, h - 22, 5, 0, Math.PI * 2);
      ctx.fillStyle = rubG;
      ctx.fill();
      ctx.strokeStyle = '#3d0c16';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    drawSparkleStar(ctx, 98, 17, 10, '#fffce0');
  });

  // Tier 5: Mithril — multi-faceted arcane violet-cyan crystal-metal ingot!
  createCanvasTex(scene, 'ingot_5', 128, 96, (ctx, w, h) => {
    const ag = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, 62);
    ag.addColorStop(0, 'rgba(94, 248, 255, 0.56)');
    ag.addColorStop(0.5, 'rgba(138, 72, 255, 0.32)');
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ag;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(14, 4, 38, 0.52)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 8, 44, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const cx = w / 2;
    const cy = 46;
    const drawPrism = () => {
      ctx.beginPath();
      ctx.moveTo(cx, 7);
      ctx.lineTo(w - 16, 26);
      ctx.lineTo(w - 11, 61);
      ctx.lineTo(cx, h - 9);
      ctx.lineTo(11, 61);
      ctx.lineTo(16, 26);
      ctx.closePath();
    };

    // Individual faceted crystal planes for true 3D gem-metal refraction
    const facets: { pts: [number, number][]; c0: string; c1: string }[] = [
      // Top-left bright cyan facet
      { pts: [[cx, 7], [cx, cy], [16, 26]], c0: '#d8ffff', c1: '#59e8ff' },
      // Top-right iridescent lilac facet
      { pts: [[cx, 7], [w - 16, 26], [cx, cy]], c0: '#b399ff', c1: '#6e38f5' },
      // Mid-left electric violet facet
      { pts: [[16, 26], [cx, cy], [11, 61]], c0: '#7f52ff', c1: '#491cc7' },
      // Mid-right deep arcane facet
      { pts: [[w - 16, 26], [w - 11, 61], [cx, cy]], c0: '#5a24d6', c1: '#2d0c82' },
      // Bottom-left glowing cyan-indigo facet
      { pts: [[11, 61], [cx, cy], [cx, h - 9]], c0: '#4b33cc', c1: '#23d4e8' },
      // Bottom-right dark royal purple facet
      { pts: [[w - 11, 61], [cx, h - 9], [cx, cy]], c0: '#35118f', c1: '#1a064f' }
    ];

    for (const f of facets) {
      const g = ctx.createLinearGradient(f.pts[0][0], f.pts[0][1], f.pts[2][0], f.pts[2][1]);
      g.addColorStop(0, f.c0);
      g.addColorStop(1, f.c1);
      ctx.beginPath();
      ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      ctx.lineTo(f.pts[1][0], f.pts[1][1]);
      ctx.lineTo(f.pts[2][0], f.pts[2][1]);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    }

    // Crisp luminous cyan edge lines on facets
    drawPrism();
    ctx.strokeStyle = '#99fff8';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Glowing inner arcane diamond core
    ctx.beginPath();
    ctx.moveTo(cx, 19);
    ctx.lineTo(cx + 25, cy);
    ctx.lineTo(cx, 73);
    ctx.lineTo(cx - 25, cy);
    ctx.closePath();
    const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 27);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.42, '#6dfaff');
    cg.addColorStop(0.85, '#7e42ff');
    cg.addColorStop(1, '#3b10a8');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Outer arcane stars
    drawSparkleStar(ctx, 104, 19, 10, '#b5ffff');
    drawSparkleStar(ctx, 22, 74, 7, '#d9b8ff');
  });
}

function generateForgedItemIcons(scene: Phaser.Scene): void {
  const drawBackdrop = (ctx: CanvasRenderingContext2D, w: number, h: number, glow: string) => {
    const rg = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, 38);
    rg.addColorStop(0, glow);
    rg.addColorStop(0.7, 'rgba(30, 18, 12, 0.55)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 38, 0, Math.PI * 2);
    ctx.fill();
  };

  // 1: Gleaming Copper Dagger (88x88)
  createCanvasTex(scene, 'item_1', 88, 88, (ctx, w, h) => {
    drawBackdrop(ctx, w, h, 'rgba(244, 162, 97, 0.45)');
    ctx.save();
    ctx.translate(44, 44);
    ctx.rotate(-Math.PI / 4);
    // Blade
    const bg = ctx.createLinearGradient(0, -30, 0, 12);
    bg.addColorStop(0, '#ffe0bd');
    bg.addColorStop(0.5, '#f49852');
    bg.addColorStop(1, '#9c4319');
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(10, 6);
    ctx.lineTo(0, 10);
    ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#2b1207';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Center highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(0, 6);
    ctx.stroke();
    // Guard & Hilt
    roundRectPath(ctx, -16, 6, 32, 7, 3);
    ctx.fillStyle = '#c47233';
    ctx.fill();
    ctx.strokeStyle = '#2b1207';
    ctx.lineWidth = 2;
    ctx.stroke();
    roundRectPath(ctx, -5, 13, 10, 16, 4);
    ctx.fillStyle = '#633219';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 30, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f4a261';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // 2: Forged Iron Broadsword (88x88)
  createCanvasTex(scene, 'item_2', 88, 88, (ctx, w, h) => {
    drawBackdrop(ctx, w, h, 'rgba(168, 205, 235, 0.45)');
    ctx.save();
    ctx.translate(44, 44);
    ctx.rotate(-Math.PI / 4);
    const bg = ctx.createLinearGradient(-10, 0, 10, 0);
    bg.addColorStop(0, '#f0f8ff');
    bg.addColorStop(0.45, '#b6cde0');
    bg.addColorStop(0.55, '#688099');
    bg.addColorStop(1, '#dcebf7');
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.lineTo(9, -22);
    ctx.lineTo(8, 12);
    ctx.lineTo(-8, 12);
    ctx.lineTo(-9, -22);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#1b2633';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Crossguard
    roundRectPath(ctx, -20, 10, 40, 8, 4);
    ctx.fillStyle = '#d4a34a';
    ctx.fill();
    ctx.stroke();
    // Grip & Pommel
    roundRectPath(ctx, -5, 18, 10, 15, 3);
    ctx.fillStyle = '#5e3420';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 34, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#e8b954';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  // 3: Gleaming Silver Kite Shield (88x88)
  createCanvasTex(scene, 'item_3', 88, 88, (ctx, w, h) => {
    drawBackdrop(ctx, w, h, 'rgba(186, 234, 255, 0.5)');
    ctx.beginPath();
    ctx.moveTo(20, 16);
    ctx.lineTo(68, 16);
    ctx.lineTo(66, 46);
    ctx.quadraticCurveTo(60, 68, 44, 76);
    ctx.quadraticCurveTo(28, 68, 22, 46);
    ctx.closePath();
    const rimG = ctx.createLinearGradient(20, 16, 68, 76);
    rimG.addColorStop(0, '#ffffff');
    rimG.addColorStop(0.5, '#7cb2d4');
    rimG.addColorStop(1, '#3c6787');
    ctx.fillStyle = rimG;
    ctx.fill();
    ctx.strokeStyle = '#162b3b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner blue-silver face
    ctx.beginPath();
    ctx.moveTo(26, 22);
    ctx.lineTo(62, 22);
    ctx.lineTo(60, 44);
    ctx.quadraticCurveTo(55, 62, 44, 69);
    ctx.quadraticCurveTo(33, 62, 28, 44);
    ctx.closePath();
    const faceG = ctx.createLinearGradient(26, 22, 62, 69);
    faceG.addColorStop(0, '#eef9ff');
    faceG.addColorStop(0.5, '#a8d5f0');
    faceG.addColorStop(1, '#5889ab');
    ctx.fillStyle = faceG;
    ctx.fill();

    // Golden heraldic star emblem
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(44, 30);
    ctx.lineTo(48, 40);
    ctx.lineTo(58, 44);
    ctx.lineTo(48, 48);
    ctx.lineTo(44, 58);
    ctx.lineTo(40, 48);
    ctx.lineTo(30, 44);
    ctx.lineTo(40, 40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6b4300';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // 4: Jeweled Royal Gold Crown (88x88)
  createCanvasTex(scene, 'item_4', 88, 88, (ctx, w, h) => {
    drawBackdrop(ctx, w, h, 'rgba(255, 220, 92, 0.55)');
    const g = ctx.createLinearGradient(14, 20, 74, 68);
    g.addColorStop(0, '#fff5a8');
    g.addColorStop(0.45, '#f2b824');
    g.addColorStop(1, '#a66804');
    ctx.beginPath();
    ctx.moveTo(14, 62);
    ctx.lineTo(18, 28);
    ctx.lineTo(32, 44);
    ctx.lineTo(44, 20);
    ctx.lineTo(56, 44);
    ctx.lineTo(70, 28);
    ctx.lineTo(74, 62);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#472800';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Base band
    roundRectPath(ctx, 14, 56, 60, 14, 5);
    ctx.fillStyle = '#ffd954';
    ctx.fill();
    ctx.stroke();

    // Gems
    const gems = [
      [44, 63, '#ff3b5c'],
      [27, 63, '#48f0e0'],
      [61, 63, '#48f0e0']
    ] as const;
    for (const [gx, gy, col] of gems) {
      ctx.beginPath();
      ctx.arc(gx, gy, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = '#361c00';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // 5: Arcane Mithril Breastplate (88x88)
  createCanvasTex(scene, 'item_5', 88, 88, (ctx, w, h) => {
    drawBackdrop(ctx, w, h, 'rgba(110, 240, 255, 0.55)');
    const ag = ctx.createLinearGradient(20, 16, 68, 74);
    ag.addColorStop(0, '#b088ff');
    ag.addColorStop(0.5, '#6b38f0');
    ag.addColorStop(1, '#31128c');

    // Pauldrons
    for (const px of [22, 66]) {
      ctx.beginPath();
      ctx.arc(px, 32, 13, 0, Math.PI * 2);
      ctx.fillStyle = ag;
      ctx.fill();
      ctx.strokeStyle = '#7cf7ff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Chestplate
    ctx.beginPath();
    ctx.moveTo(24, 24);
    ctx.lineTo(64, 24);
    ctx.lineTo(60, 62);
    ctx.lineTo(44, 74);
    ctx.lineTo(28, 62);
    ctx.closePath();
    ctx.fillStyle = ag;
    ctx.fill();
    ctx.strokeStyle = '#7cf7ff';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Glowing arcane crystal core
    ctx.beginPath();
    ctx.moveTo(44, 32);
    ctx.lineTo(54, 46);
    ctx.lineTo(44, 60);
    ctx.lineTo(34, 46);
    ctx.closePath();
    ctx.fillStyle = '#7cf7ff';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(44, 44, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function generateHeroPortraits(scene: Phaser.Scene): void {
  const archetypes: {
    arch: HeroArchetype;
    bgTop: string;
    bgBot: string;
    rim: string;
    cape: string;
  }[] = [
    { arch: 'knight', bgTop: '#4e6f94', bgBot: '#1d2d42', rim: '#d9b578', cape: '#b83227' },
    { arch: 'ranger', bgTop: '#3c7a57', bgBot: '#183625', rim: '#c7a46b', cape: '#2a5e3f' },
    { arch: 'mage', bgTop: '#6b3fa0', bgBot: '#291447', rim: '#9ad4ff', cape: '#4c2678' },
    { arch: 'paladin', bgTop: '#9c7828', bgBot: '#42300c', rim: '#ffe07d', cape: '#e8b931' },
    { arch: 'royal_envoy', bgTop: '#9e263f', bgBot: '#450d1a', rim: '#ffd166', cape: '#b31b37' },
    { arch: 'siege_commander', bgTop: '#8f3021', bgBot: '#38100a', rim: '#ff9640', cape: '#4a1b16' }
  ];

  for (const a of archetypes) {
    createCanvasTex(scene, `hero_${a.arch}`, 112, 112, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const r = 48;

      // Medallion background
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const bg = ctx.createRadialGradient(cx, cy - 16, 6, cx, cy, r);
      bg.addColorStop(0, a.bgTop);
      bg.addColorStop(1, a.bgBot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Shoulders / Cloak
      ctx.fillStyle = a.cape;
      ctx.beginPath();
      ctx.ellipse(cx, h - 8, 38, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Collar trim
      ctx.fillStyle = a.rim;
      ctx.beginPath();
      ctx.ellipse(cx, h - 22, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shaded head / face
      const skin = ctx.createRadialGradient(cx - 5, cy - 4, 4, cx, cy + 2, 24);
      skin.addColorStop(0, '#ffe1c4');
      skin.addColorStop(1, '#d99b72');
      ctx.beginPath();
      ctx.arc(cx, cy + 2, 21, 0, Math.PI * 2);
      ctx.fillStyle = skin;
      ctx.fill();
      ctx.strokeStyle = '#3b2114';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Character-specific headgear & expressive face
      if (a.arch === 'knight') {
        // Red plume
        ctx.fillStyle = '#e03e2d';
        ctx.beginPath();
        ctx.moveTo(cx - 4, 16);
        ctx.quadraticCurveTo(cx + 22, 4, cx + 26, 26);
        ctx.lineTo(cx, 28);
        ctx.closePath();
        ctx.fill();
        // Steel helmet
        const hg = ctx.createLinearGradient(cx - 22, 24, cx + 22, 66);
        hg.addColorStop(0, '#eaf4fc');
        hg.addColorStop(0.5, '#8fa7bd');
        hg.addColorStop(1, '#4b5e70');
        roundRectPath(ctx, cx - 23, 24, 46, 40, 16);
        ctx.fillStyle = hg;
        ctx.fill();
        ctx.strokeStyle = '#1c2630';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Visor slit + gleaming eyes
        roundRectPath(ctx, cx - 16, 46, 32, 9, 4);
        ctx.fillStyle = '#182029';
        ctx.fill();
        ctx.fillStyle = '#a8e4ff';
        ctx.fillRect(cx - 10, 49, 6, 3);
        ctx.fillRect(cx + 4, 49, 6, 3);
      } else if (a.arch === 'ranger') {
        // Pointed forest hood
        const hoodG = ctx.createLinearGradient(cx, 10, cx, 72);
        hoodG.addColorStop(0, '#4fa36d');
        hoodG.addColorStop(1, '#1d4d30');
        ctx.beginPath();
        ctx.moveTo(cx, 12);
        ctx.quadraticCurveTo(cx + 32, 34, cx + 26, 72);
        ctx.lineTo(cx - 26, 72);
        ctx.quadraticCurveTo(cx - 32, 34, cx, 12);
        ctx.closePath();
        ctx.fillStyle = hoodG;
        ctx.fill();
        ctx.strokeStyle = '#10291a';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Face inside hood
        ctx.beginPath();
        ctx.arc(cx, cy + 4, 15, 0, Math.PI * 2);
        ctx.fillStyle = skin;
        ctx.fill();
        // Expressive eyes & grin
        ctx.fillStyle = '#1f1510';
        ctx.beginPath();
        ctx.arc(cx - 6, cy + 2, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 6, cy + 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#733f28';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy + 8, 5, 0.2, Math.PI - 0.2);
        ctx.stroke();
      } else if (a.arch === 'mage') {
        // White beard
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy + 12);
        ctx.quadraticCurveTo(cx, cy + 36, cx + 14, cy + 12);
        ctx.closePath();
        ctx.fill();
        // Wizard hat
        const hatG = ctx.createLinearGradient(cx - 20, 8, cx + 20, 46);
        hatG.addColorStop(0, '#9666e0');
        hatG.addColorStop(1, '#3b1c6b');
        ctx.beginPath();
        ctx.moveTo(cx - 2, 8);
        ctx.lineTo(cx + 24, 42);
        ctx.lineTo(cx - 26, 42);
        ctx.closePath();
        ctx.fillStyle = hatG;
        ctx.fill();
        ctx.strokeStyle = '#1b0a36';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Hat brim
        ctx.beginPath();
        ctx.ellipse(cx, 42, 32, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#4c2685';
        ctx.fill();
        ctx.stroke();
        // Glowing arcane eyes
        ctx.fillStyle = '#5ef7ff';
        ctx.beginPath();
        ctx.arc(cx - 7, cy + 3, 3.2, 0, Math.PI * 2);
        ctx.arc(cx + 7, cy + 3, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (a.arch === 'paladin') {
        // Golden winged helm
        const pg = ctx.createLinearGradient(cx - 22, 20, cx + 22, 60);
        pg.addColorStop(0, '#fff099');
        pg.addColorStop(0.5, '#e0a524');
        pg.addColorStop(1, '#8c5a06');
        ctx.beginPath();
        ctx.arc(cx, cy - 2, 22, Math.PI, 0);
        ctx.lineTo(cx + 22, cy + 12);
        ctx.lineTo(cx - 22, cy + 12);
        ctx.closePath();
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = '#402600';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Open face lower + eyes
        ctx.fillStyle = skin;
        ctx.fillRect(cx - 12, cy - 2, 24, 16);
        ctx.fillStyle = '#241810';
        ctx.beginPath();
        ctx.arc(cx - 6, cy + 3, 2.5, 0, Math.PI * 2);
        ctx.arc(cx + 6, cy + 3, 2.5, 0, Math.PI * 2);
        ctx.fill();
        // Nose guard
        ctx.fillStyle = '#ffd954';
        ctx.fillRect(cx - 2.5, cy - 8, 5, 16);
      } else if (a.arch === 'royal_envoy') {
        // Royal Crown
        const cg = ctx.createLinearGradient(cx - 22, 12, cx + 22, 44);
        cg.addColorStop(0, '#fff5a8');
        cg.addColorStop(1, '#d98f0d');
        ctx.beginPath();
        ctx.moveTo(cx - 22, 42);
        ctx.lineTo(cx - 20, 18);
        ctx.lineTo(cx - 9, 30);
        ctx.lineTo(cx, 14);
        ctx.lineTo(cx + 9, 30);
        ctx.lineTo(cx + 20, 18);
        ctx.lineTo(cx + 22, 42);
        ctx.closePath();
        ctx.fillStyle = cg;
        ctx.fill();
        ctx.strokeStyle = '#472800';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Noble eyes + mustache
        ctx.fillStyle = '#241610';
        ctx.beginPath();
        ctx.arc(cx - 7, cy + 2, 2.6, 0, Math.PI * 2);
        ctx.arc(cx + 7, cy + 2, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c341d';
        ctx.beginPath();
        ctx.ellipse(cx - 5, cy + 12, 7, 3, -0.15, 0, Math.PI * 2);
        ctx.ellipse(cx + 5, cy + 12, 7, 3, 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Siege Commander: horned dark iron helm + glowing orange eyes
        ctx.fillStyle = '#e8c47a';
        ctx.beginPath();
        ctx.moveTo(cx - 20, 34);
        ctx.quadraticCurveTo(cx - 38, 22, cx - 32, 10);
        ctx.quadraticCurveTo(cx - 22, 22, cx - 12, 28);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx + 20, 34);
        ctx.quadraticCurveTo(cx + 38, 22, cx + 32, 10);
        ctx.quadraticCurveTo(cx + 22, 22, cx + 12, 28);
        ctx.closePath();
        ctx.fill();

        const sg = ctx.createLinearGradient(cx - 22, 24, cx + 22, 66);
        sg.addColorStop(0, '#788491');
        sg.addColorStop(1, '#262d36');
        roundRectPath(ctx, cx - 22, 24, 44, 42, 12);
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = '#12161c';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        roundRectPath(ctx, cx - 15, 45, 30, 9, 3);
        ctx.fillStyle = '#140806';
        ctx.fill();
        ctx.fillStyle = '#ff6b35';
        ctx.fillRect(cx - 10, 48, 7, 3.5);
        ctx.fillRect(cx + 3, 48, 7, 3.5);
      }

      ctx.restore();

      // Ornate double gold/bronze medallion ring
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = a.rim;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#1c100a';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }
}

function generateFxAndUiIcons(scene: Phaser.Scene): void {
  createCanvasTex(scene, 'spark', 24, 24, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, 11);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#ffd166');
    g.addColorStop(1, 'rgba(255, 130, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  createCanvasTex(scene, 'ember', 16, 16, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, 7);
    g.addColorStop(0, '#fff1a8');
    g.addColorStop(0.5, '#ff8024');
    g.addColorStop(1, 'rgba(255, 80, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  const drawCoin = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.42;
    const cg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 1, cx, cy, r);
    cg.addColorStop(0, '#fff7b2');
    cg.addColorStop(0.45, '#ffd13b');
    cg.addColorStop(0.85, '#c97b08');
    cg.addColorStop(1, '#754100');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = '#5c3100';
    ctx.lineWidth = Math.max(1.5, w * 0.06);
    ctx.stroke();
    // Inner gleam ring
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 248, 185, 0.7)';
    ctx.lineWidth = Math.max(1, w * 0.04);
    ctx.stroke();
  };

  createCanvasTex(scene, 'coin', 40, 40, drawCoin);
  createCanvasTex(scene, 'coin_sm', 28, 28, drawCoin);

  createCanvasTex(scene, 'scroll_icon', 32, 32, (ctx) => {
    const g = ctx.createLinearGradient(4, 6, 28, 26);
    g.addColorStop(0, '#72b4ff');
    g.addColorStop(1, '#2b5ca8');
    roundRectPath(ctx, 4, 6, 24, 20, 5);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#d4ebff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, 13);
    ctx.lineTo(23, 13);
    ctx.moveTo(9, 19);
    ctx.lineTo(19, 19);
    ctx.stroke();
  });

  createCanvasTex(scene, 'lock_icon', 48, 48, (ctx) => {
    ctx.strokeStyle = '#d6c7b8';
    ctx.lineWidth = 5;
    roundRectPath(ctx, 14, 6, 20, 20, 9);
    ctx.stroke();

    const g = ctx.createLinearGradient(8, 20, 40, 44);
    g.addColorStop(0, '#9c7559');
    g.addColorStop(1, '#4d3323');
    roundRectPath(ctx, 8, 20, 32, 22, 6);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#24140c';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#1b0f08';
    ctx.beginPath();
    ctx.arc(24, 29, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(22.2, 29, 3.6, 7);
  });

  createCanvasTex(scene, 'hand_cursor', 64, 64, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    const g = ctx.createLinearGradient(20, 10, 44, 54);
    g.addColorStop(0, '#fff4e6');
    g.addColorStop(1, '#f0c497');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#3b1e0c';
    ctx.lineWidth = 3;
    // Pointing finger
    roundRectPath(ctx, 24, 10, 12, 28, 6);
    ctx.fill();
    ctx.stroke();
    // Palm
    roundRectPath(ctx, 18, 28, 28, 24, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });

  createCanvasTex(scene, 'magnet_icon', 44, 44, (ctx) => {
    ctx.save();
    ctx.lineWidth = 8;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(22, 24, 12, Math.PI, 0, false);
    ctx.stroke();
    ctx.fillStyle = '#e63946';
    ctx.fillRect(6, 24, 8, 9);
    ctx.fillRect(30, 24, 8, 9);
    ctx.fillStyle = '#dcebf7';
    ctx.fillRect(6, 33, 8, 6);
    ctx.fillRect(30, 33, 8, 6);
    ctx.restore();
  });

  createCanvasTex(scene, 'hammer_icon', 96, 96, (ctx) => {
    ctx.save();
    ctx.translate(48, 48);
    ctx.rotate(-Math.PI / 4);

    // Subtle glowing ember halo behind heated striking face
    const heatHalo = ctx.createRadialGradient(22, -17, 2, 22, -17, 24);
    heatHalo.addColorStop(0, 'rgba(255, 160, 48, 0.55)');
    heatHalo.addColorStop(1, 'rgba(255, 90, 0, 0)');
    ctx.fillStyle = heatHalo;
    ctx.beginPath();
    ctx.arc(22, -17, 24, 0, Math.PI * 2);
    ctx.fill();

    // Leather-wrapped oak handle
    const handleG = ctx.createLinearGradient(-7, -6, 7, 42);
    handleG.addColorStop(0, '#d48d52');
    handleG.addColorStop(0.5, '#8c4c20');
    handleG.addColorStop(1, '#4d260d');
    roundRectPath(ctx, -6, -6, 12, 46, 5);
    ctx.fillStyle = handleG;
    ctx.fill();
    ctx.strokeStyle = '#210e05';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Diagonal leather grip wraps
    ctx.strokeStyle = '#3b1c0a';
    ctx.lineWidth = 2.2;
    for (let wy = 10; wy <= 30; wy += 6.5) {
      ctx.beginPath();
      ctx.moveTo(-5.5, wy);
      ctx.lineTo(5.5, wy + 3);
      ctx.stroke();
    }

    // Brass pommel cap
    const pomG = ctx.createLinearGradient(-7, 36, 7, 43);
    pomG.addColorStop(0, '#ffe699');
    pomG.addColorStop(1, '#8c540b');
    roundRectPath(ctx, -7.5, 36, 15, 7, 3);
    ctx.fillStyle = pomG;
    ctx.fill();
    ctx.strokeStyle = '#241006';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Heavy beveled forging warhammer head
    const headG = ctx.createLinearGradient(-29, -30, 29, -2);
    headG.addColorStop(0, '#e8f4ff');
    headG.addColorStop(0.35, '#7c94ab');
    headG.addColorStop(0.75, '#3b4c5e');
    headG.addColorStop(1, '#1e2833');
    ctx.beginPath();
    ctx.moveTo(-25, -30);
    ctx.lineTo(25, -30);
    ctx.lineTo(30, -24);
    ctx.lineTo(30, -10);
    ctx.lineTo(25, -4);
    ctx.lineTo(-25, -4);
    ctx.lineTo(-30, -10);
    ctx.lineTo(-30, -24);
    ctx.closePath();
    ctx.fillStyle = headG;
    ctx.fill();

    // Top bright steel bevel plane on hammer head
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-24, -29);
    ctx.lineTo(24, -29);
    ctx.lineTo(20, -22);
    ctx.lineTo(-20, -22);
    ctx.closePath();
    ctx.fill();

    // Ornate golden bronze collar band around center of head
    const bandG = ctx.createLinearGradient(-7, -30, 7, -4);
    bandG.addColorStop(0, '#ffe899');
    bandG.addColorStop(0.5, '#cc8418');
    bandG.addColorStop(1, '#6b3b06');
    ctx.fillStyle = bandG;
    ctx.fillRect(-7, -29.5, 14, 25);
    ctx.strokeStyle = '#2b1506';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-7, -29.5, 14, 25);

    // Incandescent molten-orange striking face on right edge
    const hotG = ctx.createLinearGradient(17, -28, 29, -6);
    hotG.addColorStop(0, '#fff9b8');
    hotG.addColorStop(0.45, '#ff9429');
    hotG.addColorStop(1, '#cc3310');
    roundRectPath(ctx, 18, -28, 10.5, 22, 3);
    ctx.fillStyle = hotG;
    ctx.fill();

    // Outer ink outline on head
    ctx.beginPath();
    ctx.moveTo(-25, -30);
    ctx.lineTo(25, -30);
    ctx.lineTo(30, -24);
    ctx.lineTo(30, -10);
    ctx.lineTo(25, -4);
    ctx.lineTo(-25, -4);
    ctx.lineTo(-30, -10);
    ctx.lineTo(-30, -24);
    ctx.closePath();
    ctx.strokeStyle = '#151d26';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();
  });

  // Animated live hearth flame tongue for bottom furnace
  createCanvasTex(scene, 'flame_tongue', 48, 72, (ctx, w, h) => {
    const fg = ctx.createRadialGradient(w / 2, h * 0.72, 4, w / 2, h * 0.55, 34);
    fg.addColorStop(0, '#fff7b2');
    fg.addColorStop(0.45, '#ff9f1c');
    fg.addColorStop(0.8, 'rgba(230, 62, 16, 0.75)');
    fg.addColorStop(1, 'rgba(230, 40, 0, 0)');
    ctx.beginPath();
    ctx.moveTo(w / 2, 4);
    ctx.quadraticCurveTo(w - 4, h * 0.48, w * 0.75, h - 4);
    ctx.quadraticCurveTo(w / 2, h - 10, w * 0.25, h - 4);
    ctx.quadraticCurveTo(4, h * 0.48, w / 2, 4);
    ctx.closePath();
    ctx.fillStyle = fg;
    ctx.fill();
  });
}
