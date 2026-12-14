export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ResponsiveLayout {
  width: number;
  height: number;
  u: number;
  stageX: number;
  stageY: number;
  stageW: number;
  stageH: number;
  isDesktopWide: boolean;
  leftPanel: Rect | null;
  rightPanel: Rect | null;
  hud: {
    shiftBadge: Rect;
    orderBadge: Rect;
    goldBadge: Rect;
    helpBtn: Rect;
    muteBtn: Rect;
    workshopBtn: Rect;
    comboBar: Rect;
    patienceBadge: Rect;
    bossBanner: Rect;
    endlessCashoutBtn: Rect;
  };
  heroesY: number;
  heroHeight: number;
  shelves: Rect[];
  tempShelfRect: Rect;
  magnetBtn: Rect;
  hammerBtn: Rect;
  furnaceRect: Rect;
  furnaceBatchBtn: Rect;
  furnacePreviewPositions: Point[];
  pt: (lx: number, ly: number) => Point;
}

export const BASE_STAGE_W = 375;
export const BASE_STAGE_H = 812;

export function computeLayout(width: number, height: number): ResponsiveLayout {
  const safeW = Math.max(320, width);
  const safeH = Math.max(480, height);
  const u = Math.min(safeW / BASE_STAGE_W, safeH / BASE_STAGE_H);
  const stageW = BASE_STAGE_W * u;
  const stageH = BASE_STAGE_H * u;
  const stageX = (safeW - stageW) / 2;
  const stageY = (safeH - stageH) / 2;

  const pt = (lx: number, ly: number): Point => ({
    x: stageX + lx * u,
    y: stageY + ly * u
  });

  const rect = (lx: number, ly: number, lw: number, lh: number): Rect => ({
    x: stageX + lx * u,
    y: stageY + ly * u,
    w: lw * u,
    h: lh * u
  });

  const sideMargin = stageX;
  const isDesktopWide = safeW >= 860 && sideMargin >= 200;
  let leftPanel: Rect | null = null;
  let rightPanel: Rect | null = null;
  if (isDesktopWide) {
    const panelW = Math.min(280, sideMargin - 28);
    const panelH = Math.min(540, stageH * 0.78);
    leftPanel = {
      x: stageX - panelW / 2 - 14,
      y: safeH / 2,
      w: panelW,
      h: panelH
    };
    rightPanel = {
      x: stageX + stageW + panelW / 2 + 14,
      y: safeH / 2,
      w: panelW,
      h: panelH
    };
  }

  // 6 Main shelves: 2 columns x 3 rows
  const shelfCols = [96, 279];
  const shelfRows = [268, 370, 472];
  const shelves: Rect[] = [];
  for (const ry of shelfRows) {
    for (const cx of shelfCols) {
      shelves.push(rect(cx, ry, 172, 88));
    }
  }

  return {
    width: safeW,
    height: safeH,
    u,
    stageX,
    stageY,
    stageW,
    stageH,
    isDesktopWide,
    leftPanel,
    rightPanel,
    hud: {
      shiftBadge: rect(54, 26, 96, 36),
      orderBadge: rect(138, 26, 64, 36),
      goldBadge: rect(208, 26, 68, 36),
      helpBtn: rect(264, 26, 34, 36),
      muteBtn: rect(304, 26, 34, 36),
      workshopBtn: rect(346, 26, 40, 36),
      comboBar: rect(122, 62, 224, 24),
      patienceBadge: rect(303, 62, 124, 24),
      bossBanner: rect(187.5, 62, 355, 24),
      endlessCashoutBtn: rect(187.5, 524, 210, 24)
    },
    heroesY: stageY + 146 * u,
    heroHeight: 126 * u,
    shelves,
    tempShelfRect: rect(110, 578, 200, 78),
    magnetBtn: rect(252, 578, 68, 78),
    hammerBtn: rect(329, 578, 68, 78),
    furnaceRect: rect(187.5, 718, 355, 160),
    furnaceBatchBtn: rect(280, 728, 150, 78),
    furnacePreviewPositions: [pt(48, 728), pt(102, 728), pt(156, 728)],
    pt
  };
}

export function getHeroCardRects(
  layout: ResponsiveLayout,
  slotCount: number
): Rect[] {
  const u = layout.u;
  if (slotCount <= 2) {
    const w = 166 * u;
    const h = layout.heroHeight;
    return [
      { x: layout.stageX + 98 * u, y: layout.heroesY, w, h },
      { x: layout.stageX + 277 * u, y: layout.heroesY, w, h }
    ];
  }
  const w = 113 * u;
  const h = layout.heroHeight;
  return [
    { x: layout.stageX + 67 * u, y: layout.heroesY, w, h },
    { x: layout.stageX + 187.5 * u, y: layout.heroesY, w, h },
    { x: layout.stageX + 308 * u, y: layout.heroesY, w, h }
  ];
}

export function getShelfCellWorldPos(
  shelfRect: Rect,
  capacity: number,
  cellIndex: number
): Point {
  const innerW = shelfRect.w * 0.88;
  const step = innerW / capacity;
  const startX = shelfRect.x - innerW / 2 + step / 2;
  return {
    x: startX + cellIndex * step,
    y: shelfRect.y + shelfRect.h * 0.06
  };
}
