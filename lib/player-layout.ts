export type PlayerInsets = { top: number; bottom: number; left: number; right: number };

export type PlayerLayoutInput = {
  width: number;
  height: number;
  insets: PlayerInsets;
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
  progressGap: number;
  progressTop: number;
  progressTrackLeft: number;
  transportTop: number;
  bottomActionsTop: number;
  headerTop: number;
  headerCover: PlayerSquare;
  panelTop: number;
  panelBottom: number;
  miniTop: number;
  miniCover: PlayerSquare;
  compressed: boolean;
};

export const PLAYER_TOP_BAR_HEIGHT = 48;
export const PLAYER_META_HEIGHT = 52;
export const PLAYER_PROGRESS_HEIGHT = 27;
export const PLAYER_TRANSPORT_HEIGHT = 64;
export const PLAYER_BOTTOM_ACTIONS_HEIGHT = 52;
export const PLAYER_BOTTOM_ACTIONS_GAP = 8;
export const PLAYER_TRANSPORT_CLEARANCE = 12;
export const PLAYER_HEADER_HEIGHT = 42;
export const PLAYER_PANEL_COVER_SIZE = 36;
export const PLAYER_COVER_RADIUS = 20;
export const MINI_PLAYER_HEIGHT = 64;
export const MINI_PLAYER_COVER_SIZE = 48;
export const MINI_PLAYER_COVER_RADIUS = 8;

const MIN_COVER_SIZE = 72;
const MIN_TRANSPORT_GAP = 24;
const MIN_COVER_GAP = 8;
const MIN_META_GAP = 12;
const MIN_PROGRESS_GAP = 14;

function finite(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Computes the expanded player geometry in window coordinates.
 *
 * Tall phone windows keep the established full-screen proportions. When the
 * window is short (split screen, pop-up view, small devices), only the vertical
 * gaps and then the cover shrink, so the transport never collides with the
 * Lyrics/Playlist row and nothing is pushed outside the window.
 */
export function computePlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const insets = {
    top: Math.max(0, finite(rawInsets.top, 0)),
    bottom: Math.max(0, finite(rawInsets.bottom, 0)),
    left: Math.max(0, finite(rawInsets.left, 0)),
    right: Math.max(0, finite(rawInsets.right, 0)),
  };
  const contentLeft = insets.left + 20;
  const contentRight = insets.right + 20;
  const contentWidth = Math.max(160, width - contentLeft - contentRight);
  const compactWidth = width < 520 || height < 760;

  let coverGap = compactWidth ? 82 : 126;
  const verticalBudget = Math.max(152, height - insets.top - insets.bottom - 330);
  let coverSize = Math.floor(Math.min(contentWidth, Math.max(152, Math.min(height * 0.42, verticalBudget))));
  let metaGap = 34;
  let progressGap = 30;
  // Raise transport by one additional line while preserving bottom-action clearance.
  let transportGap = Math.max(100, Math.min(150, height * 0.23 - 54));

  const bottomActionsTop = height - insets.bottom - PLAYER_BOTTOM_ACTIONS_GAP - PLAYER_BOTTOM_ACTIONS_HEIGHT;
  const transportLimit = bottomActionsTop - PLAYER_TRANSPORT_CLEARANCE;
  const stackBottom = () => PLAYER_TOP_BAR_HEIGHT + coverGap + coverSize + metaGap + PLAYER_META_HEIGHT
    + progressGap + PLAYER_PROGRESS_HEIGHT + transportGap + PLAYER_TRANSPORT_HEIGHT;

  let overflow = stackBottom() - transportLimit;
  const compressed = overflow > 0;
  const shrink = (current: number, minimum: number) => {
    if (overflow <= 0) return current;
    const amount = Math.min(overflow, Math.max(0, current - minimum));
    overflow -= amount;
    return current - amount;
  };
  transportGap = shrink(transportGap, MIN_TRANSPORT_GAP);
  coverGap = shrink(coverGap, MIN_COVER_GAP);
  coverSize = Math.floor(shrink(coverSize, MIN_COVER_SIZE));
  metaGap = shrink(metaGap, MIN_META_GAP);
  progressGap = shrink(progressGap, MIN_PROGRESS_GAP);

  const coverY = PLAYER_TOP_BAR_HEIGHT + coverGap;
  const coverX = contentLeft + (contentWidth - coverSize) / 2;
  const metaTop = coverY + coverSize + metaGap;
  const progressTop = metaTop + PLAYER_META_HEIGHT + progressGap;
  const transportTop = progressTop + PLAYER_PROGRESS_HEIGHT + transportGap;

  const headerTop = insets.top + 4;
  const headerCover = {
    x: contentLeft + 28 - PLAYER_PANEL_COVER_SIZE / 2,
    y: headerTop + PLAYER_HEADER_HEIGHT / 2 - PLAYER_PANEL_COVER_SIZE / 2,
    size: PLAYER_PANEL_COVER_SIZE,
  };
  const panelTop = Math.max(insets.top + 88, height * 0.13, headerTop + PLAYER_HEADER_HEIGHT + 10);
  const panelBottom = insets.bottom + 12;

  const miniTop = height - insets.bottom - MINI_PLAYER_HEIGHT;
  const miniCover = {
    x: insets.left + 12,
    y: miniTop + (MINI_PLAYER_HEIGHT - MINI_PLAYER_COVER_SIZE) / 2,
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
    progressGap,
    progressTop,
    progressTrackLeft: contentLeft + 12,
    transportTop,
    bottomActionsTop,
    headerTop,
    headerCover,
    panelTop,
    panelBottom,
    miniTop,
    miniCover,
    compressed,
  };
}

/** Landscape player geometry: artwork/metadata on the left, playback controls on the right. */
export function computeDesktopPlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const insets = {
    top: Math.max(0, finite(rawInsets.top, 0)),
    bottom: Math.max(0, finite(rawInsets.bottom, 0)),
    left: Math.max(0, finite(rawInsets.left, 0)),
    right: Math.max(0, finite(rawInsets.right, 0)),
  };
  const base = computePlayerLayout({ width, height, insets });
  const contentLeft = insets.left + 24;
  const contentRight = insets.right + 24;
  const contentWidth = Math.max(120, width - contentLeft - contentRight);
  const bottomActionsTop = height - insets.bottom - 10 - PLAYER_BOTTOM_ACTIONS_HEIGHT;
  const coverAreaHeight = Math.max(88, bottomActionsTop - insets.top - 24);
  const coverSize = Math.floor(Math.max(72, Math.min(height * 0.39, contentWidth * 0.29, coverAreaHeight * 0.66, 240)));
  const coverY = insets.top + 12 + Math.max(0, (coverAreaHeight - coverSize - 58) / 2);
  const coverX = contentLeft;
  const metaTop = coverY + coverSize + 10;
  const panelLeft = coverX + coverSize + 32;
  const progressTop = insets.top + Math.max(56, Math.round((height - insets.top - insets.bottom) * 0.28));
  const transportTop = Math.min(bottomActionsTop - PLAYER_TRANSPORT_HEIGHT - PLAYER_TRANSPORT_CLEARANCE, progressTop + 88);
  const headerTop = insets.top + 4;
  const panelTop = headerTop + PLAYER_HEADER_HEIGHT + 10;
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
    progressGap: 0,
    progressTop,
    progressTrackLeft: panelLeft,
    transportTop,
    bottomActionsTop,
    headerTop,
    headerCover: {
      x: panelLeft + 28 - PLAYER_PANEL_COVER_SIZE / 2,
      y: headerTop + PLAYER_HEADER_HEIGHT / 2 - PLAYER_PANEL_COVER_SIZE / 2,
      size: PLAYER_PANEL_COVER_SIZE,
    },
    panelTop,
    panelBottom,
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
