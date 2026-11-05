export type PlayerInsets = { top: number; bottom: number; left: number; right: number };

export type PlayerLayoutInput = {
  width: number;
  height: number;
  insets: PlayerInsets;
  /** React Native font scale; layout dimensions remain logical dp. */
  fontScale?: number;
};

export type PlayerSquare = { x: number; y: number; size: number };

export type PlayerLayout = {
  width: number;
  height: number;
  contentLeft: number;
  contentRight: number;
  contentWidth: number;
  cover: PlayerSquare;
  coverRadius: number;
  metaTop: number;
  utilityActionsTop: number;
  progressGap: number;
  progressTop: number;
  progressTrackLeft: number;
  transportTop: number;
  bottomActionsTop: number;
  headerTop: number;
  headerCover: PlayerSquare;
  panelTop: number;
  panelBottom: number;
  headerHeight: number;
  miniTop: number;
  miniPlayerHeight: number;
  miniCover: PlayerSquare;
  compressed: boolean;
};

export const PLAYER_TOP_BAR_HEIGHT = 48;
export const PLAYER_META_HEIGHT = 52;
export const PLAYER_PROGRESS_HEIGHT = 27;
export const PLAYER_SEEK_AREA_HEIGHT = 56;
export const PLAYER_TRANSPORT_HEIGHT = 72;
export const PLAYER_BOTTOM_ACTIONS_HEIGHT = 44;
export const PLAYER_BOTTOM_ACTIONS_GAP = 10;
export const PLAYER_MODE_BUTTONS_HEIGHT = 52;
export const PLAYER_TRANSPORT_CLEARANCE = 12;
export const PLAYER_HEADER_HEIGHT = 42;
export const PLAYER_PANEL_COVER_SIZE = 36;
export const PLAYER_COVER_RADIUS = 20;
export const MINI_PLAYER_HEIGHT = 64;
export const MINI_PLAYER_COVER_SIZE = 48;
export const MINI_PLAYER_COVER_RADIUS = 8;

const MIN_COVER_SIZE = 64;

function normalizedFontScale(fontScale: number | undefined) {
  return Math.max(1, finite(fontScale ?? 1, 1));
}

export function getPlayerMetaHeight(fontScale = 1) {
  return Math.max(PLAYER_META_HEIGHT, Math.ceil(41 * normalizedFontScale(fontScale)));
}

export function getPlayerHeaderHeight(fontScale = 1) {
  return Math.max(PLAYER_HEADER_HEIGHT, Math.ceil(31 * normalizedFontScale(fontScale)));
}

export function getMiniPlayerHeight(fontScale = 1) {
  return Math.max(MINI_PLAYER_HEIGHT, Math.ceil((14 + 12) * normalizedFontScale(fontScale) + 3 + 16));
}

function finite(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function safeInsets(rawInsets: PlayerInsets): PlayerInsets {
  return {
    top: Math.max(0, finite(rawInsets.top, 0)),
    bottom: Math.max(0, finite(rawInsets.bottom, 0)),
    left: Math.max(0, finite(rawInsets.left, 0)),
    right: Math.max(0, finite(rawInsets.right, 0)),
  };
}

/** Vertical player proportions guided by the supplied screenshot; layout stays safe in compact windows. */
export function computePlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets, fontScale: rawFontScale }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const fontScale = normalizedFontScale(rawFontScale);
  const insets = safeInsets(rawInsets);
  const metaHeight = getPlayerMetaHeight(fontScale);
  const headerHeight = getPlayerHeaderHeight(fontScale);
  const miniPlayerHeight = getMiniPlayerHeight(fontScale);
  const contentLeft = insets.left + 20;
  const contentRight = insets.right + 20;
  const contentWidth = Math.max(160, width - contentLeft - contentRight);
  const usableHeight = Math.max(1, height - insets.top - insets.bottom);
  const coverY = insets.top + usableHeight * 0.14;
  const targetTransportTop = insets.top + usableHeight * 0.8;
  const safeTransportTop = height - insets.bottom - PLAYER_TRANSPORT_HEIGHT - PLAYER_MODE_BUTTONS_HEIGHT - 24;
  const transportTop = Math.max(coverY + MIN_COVER_SIZE + 148, Math.min(targetTransportTop, safeTransportTop));
  const fixedAfterCover = 16 + PLAYER_BOTTOM_ACTIONS_HEIGHT + 8 + metaHeight + 10 + PLAYER_SEEK_AREA_HEIGHT + PLAYER_TRANSPORT_CLEARANCE;
  const maxCoverForStack = Math.max(MIN_COVER_SIZE, transportTop - coverY - fixedAfterCover);
  const desiredCover = Math.min(contentWidth * 0.98, usableHeight * 0.52, 440);
  const coverSize = Math.floor(Math.max(MIN_COVER_SIZE, Math.min(desiredCover, maxCoverForStack)));
  const coverX = contentLeft + (contentWidth - coverSize) / 2;
  const utilityActionsTop = coverY + coverSize + 16;
  const metaTop = utilityActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT + 8;
  const progressTop = metaTop + metaHeight + 10;
  const bottomActionsTop = height - insets.bottom - PLAYER_MODE_BUTTONS_HEIGHT - 12;
  const headerTop = insets.top + 4;
  const headerCover = {
    x: contentLeft + 28 - PLAYER_PANEL_COVER_SIZE / 2,
    y: headerTop + headerHeight / 2 - PLAYER_PANEL_COVER_SIZE / 2,
    size: PLAYER_PANEL_COVER_SIZE,
  };
  const panelTop = Math.max(insets.top + 88, height * 0.13, headerTop + headerHeight + 10);
  const panelBottom = insets.bottom + 12;
  const miniTop = height - insets.bottom - miniPlayerHeight;
  const miniCover = {
    x: insets.left + 12,
    y: miniTop + (miniPlayerHeight - MINI_PLAYER_COVER_SIZE) / 2,
    size: MINI_PLAYER_COVER_SIZE,
  };

  return {
    width,
    height,
    contentLeft,
    contentRight,
    contentWidth,
    cover: { x: coverX, y: coverY, size: coverSize },
    coverRadius: PLAYER_COVER_RADIUS,
    metaTop,
    utilityActionsTop,
    progressGap: 0,
    progressTop,
    progressTrackLeft: contentLeft + 24,
    transportTop,
    bottomActionsTop,
    headerTop,
    headerCover,
    panelTop,
    panelBottom,
    headerHeight,
    miniTop,
    miniPlayerHeight,
    miniCover,
    compressed: coverSize + 1 < desiredCover || transportTop >= safeTransportTop,
  };
}

/** Landscape player geometry: artwork/metadata on the left, playback controls on the right. */
export function computeDesktopPlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets, fontScale: rawFontScale }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const fontScale = normalizedFontScale(rawFontScale);
  const insets = safeInsets(rawInsets);
  const base = computePlayerLayout({ width, height, insets, fontScale });
  const contentLeft = insets.left + 24;
  const contentRight = insets.right + 24;
  const contentWidth = Math.max(120, width - contentLeft - contentRight);
  const utilityActionsTop = insets.top + 58;
  const transportTop = height - insets.bottom - PLAYER_TRANSPORT_HEIGHT - PLAYER_MODE_BUTTONS_HEIGHT - 24;
  const coverAreaHeight = Math.max(88, transportTop - insets.top - 24);
  const coverSize = Math.floor(Math.max(72, Math.min(height * 0.39, contentWidth * 0.29, coverAreaHeight * 0.66, 240)));
  const coverY = insets.top + 12 + Math.max(0, (coverAreaHeight - coverSize - 58) / 2);
  const coverX = contentLeft;
  const metaTop = coverY + coverSize + 10;
  const panelLeft = coverX + coverSize + 32;
  const progressTop = insets.top + Math.max(56, Math.round((height - insets.top - insets.bottom) * 0.28));
  const headerTop = insets.top + 4;
  const headerHeight = getPlayerHeaderHeight(fontScale);
  const panelTop = headerTop + headerHeight + 10;
  const panelBottom = insets.bottom + 12;
  return {
    ...base,
    width,
    height,
    contentLeft,
    contentRight,
    contentWidth,
    cover: { x: coverX, y: coverY, size: coverSize },
    coverRadius: PLAYER_COVER_RADIUS,
    metaTop,
    utilityActionsTop,
    progressGap: 0,
    progressTop,
    progressTrackLeft: panelLeft + 24,
    transportTop,
    bottomActionsTop: height - insets.bottom - PLAYER_MODE_BUTTONS_HEIGHT - 12,
    headerTop,
    headerCover: {
      x: panelLeft + 28 - PLAYER_PANEL_COVER_SIZE / 2,
      y: headerTop + PLAYER_HEADER_HEIGHT / 2 - PLAYER_PANEL_COVER_SIZE / 2,
      size: PLAYER_PANEL_COVER_SIZE,
    },
    panelTop,
    panelBottom,
    headerHeight,
    compressed: coverSize < 120 || height < 300,
  };
}

/** Linear interpolation shared by the JS tests and the UI-thread cover morph. */
export function mixPlayerSquare(from: PlayerSquare, to: PlayerSquare, progress: number): PlayerSquare {
  const t = Math.max(0, Math.min(1, progress));
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    size: from.size + (to.size - from.size) * t,
  };
}
