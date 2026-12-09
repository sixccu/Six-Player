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
  panelLeft: number;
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
  compactControlsScale: number;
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

// The player geometry remains in logical dp and does not grow with Android's
// display-size override or text scale. Text itself may scale within the bounded
// app-wide accessibility multiplier configured in the root layout.
export function getPlayerMetaHeight(_fontScale = 1) { return PLAYER_META_HEIGHT; }
export function getPlayerHeaderHeight(_fontScale = 1) { return PLAYER_HEADER_HEIGHT; }
export function getMiniPlayerHeight(_fontScale = 1) { return MINI_PLAYER_HEIGHT; }

function finite(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

export type PlayerFrame = { width: number; height: number };

/** Prefer the measured app-root bounds; window dimensions are only the initial fallback. */
export function resolvePlayerFrame(measured: PlayerFrame | null, fallback: PlayerFrame): PlayerFrame {
  const fallbackWidth = Math.max(1, finite(fallback.width, 1));
  const fallbackHeight = Math.max(1, finite(fallback.height, 1));
  const measuredWidth = measured && Number.isFinite(measured.width) && measured.width > 0 ? measured.width : fallbackWidth;
  const measuredHeight = measured && Number.isFinite(measured.height) && measured.height > 0 ? measured.height : fallbackHeight;
  return { width: measuredWidth, height: measuredHeight };
}

/** Return a bounded control scale from the measured app-window width in dp. */
export function getResponsiveLayoutScale(rawWidth: number) {
  const width = Math.max(1, finite(rawWidth, 360));
  return Math.min(1, Math.max(0.8, width / 360));
}

/** Keep one usable library card in compact/split windows and two on phone widths. */
export function getResponsiveFolderCardWidth(rawWidth: number, rawLeftInset = 0, rawRightInset = 0) {
  const width = Math.max(1, finite(rawWidth, 360));
  const leftInset = Math.max(0, finite(rawLeftInset, 0));
  const rightInset = Math.max(0, finite(rawRightInset, 0));
  const available = Math.max(72, width - leftInset - rightInset - 44);
  if (available < 280) return Math.min(154, available);
  return Math.min(154, Math.max(100, (available - 14) / 2));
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
  const fontScale = finite(rawFontScale ?? 1, 1);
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
  const baseTransportTop = Math.max(coverY + MIN_COVER_SIZE + 148, Math.min(targetTransportTop, safeTransportTop));
  const fixedAfterCover = 16 + PLAYER_BOTTOM_ACTIONS_HEIGHT + 8 + metaHeight + 10 + PLAYER_SEEK_AREA_HEIGHT + PLAYER_TRANSPORT_CLEARANCE;
  const maxCoverForStack = Math.max(MIN_COVER_SIZE, baseTransportTop - coverY - fixedAfterCover);
  const desiredCover = Math.min(contentWidth * 0.98, usableHeight * 0.52, 440);
  const coverSize = Math.floor(Math.max(MIN_COVER_SIZE, Math.min(desiredCover, maxCoverForStack)));
  const coverX = contentLeft + (contentWidth - coverSize) / 2;
  const utilityActionsTop = coverY + coverSize + 16;
  const compactControlsScale = usableHeight < 420 ? Math.max(0.8, Math.min(1, usableHeight / 360)) : 1;
  const compactLayout = usableHeight < 420;
  // Keep artwork coordinates unchanged; only reflow and scale controls in a short window.
  const metaTop = compactLayout ? coverY + coverSize + 8 * compactControlsScale : utilityActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT + 8;
  const progressTop = compactLayout
    ? metaTop + metaHeight * compactControlsScale + 4 * compactControlsScale
    : metaTop + metaHeight + 10;
  let transportTop = baseTransportTop;
  if (compactLayout) {
    const minimumTransportTop = progressTop + PLAYER_SEEK_AREA_HEIGHT * compactControlsScale + PLAYER_TRANSPORT_CLEARANCE * compactControlsScale;
    const maximumTransportTop = height - insets.bottom - PLAYER_TRANSPORT_HEIGHT * compactControlsScale - 4 * compactControlsScale;
    const compactTargetTransportTop = insets.top + usableHeight * 0.68;
    transportTop = maximumTransportTop < minimumTransportTop
      ? maximumTransportTop
      : Math.min(maximumTransportTop, Math.max(minimumTransportTop, compactTargetTransportTop));
  }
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
    panelLeft: contentLeft,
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
    compactControlsScale,
  };
}

/** Landscape geometry keeps artwork and playback controls on the left and the active panel on the right. */
export function computeDesktopPlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets, fontScale: rawFontScale }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const fontScale = finite(rawFontScale ?? 1, 1);
  const insets = safeInsets(rawInsets);
  const base = computePlayerLayout({ width, height, insets, fontScale });
  const contentLeft = insets.left + 24;
  const contentRight = insets.right + 24;
  const contentWidth = Math.max(120, width - contentLeft - contentRight);
  const panelWidth = Math.min(420, Math.max(180, contentWidth * 0.45));
  const panelLeft = Math.max(contentLeft + 190, width - contentRight - panelWidth);
  const playerPaneWidth = Math.max(160, panelLeft - contentLeft - 16);
  const usableHeight = Math.max(1, height - insets.top - insets.bottom);
  const compactControlsScale = Math.max(0.72, Math.min(1, usableHeight / 420));
  const transportTop = height - insets.bottom - PLAYER_TRANSPORT_HEIGHT * compactControlsScale - 8 * compactControlsScale;
  const progressTop = transportTop - (PLAYER_SEEK_AREA_HEIGHT + PLAYER_TRANSPORT_CLEARANCE) * compactControlsScale;
  const coverY = insets.top + 12;
  const desiredCover = Math.min(height * 0.46, playerPaneWidth * 0.48, 280);
  const landscapeMetaHeight = 36;
  const maxCoverForStack = Math.max(MIN_COVER_SIZE, progressTop - coverY - landscapeMetaHeight - 14);
  const coverSize = Math.floor(Math.max(MIN_COVER_SIZE, Math.min(desiredCover, maxCoverForStack)));
  const coverX = contentLeft + (playerPaneWidth - coverSize) / 2;
  const utilityActionsTop = progressTop + 12;
  const metaTop = coverY + coverSize + 8;
  const headerTop = insets.top + 4;
  const headerHeight = Math.max(72, getPlayerHeaderHeight(fontScale));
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
    progressTrackLeft: coverX,
    panelLeft,
    transportTop,
    bottomActionsTop: height - insets.bottom - PLAYER_MODE_BUTTONS_HEIGHT - 12,
    headerTop,
    headerCover: {
      x: width - contentRight - PLAYER_PANEL_COVER_SIZE,
      y: headerTop + 4,
      size: PLAYER_PANEL_COVER_SIZE,
    },
    panelTop,
    panelBottom,
    headerHeight,
    compressed: coverSize + 1 < desiredCover || usableHeight < 300,
    compactControlsScale,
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
