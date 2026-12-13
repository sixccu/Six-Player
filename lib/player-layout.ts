export type PlayerInsets = { top: number; bottom: number; left: number; right: number };

export type PlayerLayoutInput = {
  width: number;
  height: number;
  insets: PlayerInsets;
  /** React Native font scale; layout dimensions remain logical dp. */
  fontScale?: number;
  /**
   * Single UI scale applied to text, icons, control boxes and spacing.
   * It normalizes measured dp to the baseline device density, keeping controls
   * and artwork physically consistent when display density changes.
   */
  dpiScale?: number;
};

export type PlayerSquare = { x: number; y: number; size: number };

export type PlayerLayout = {
  width: number;
  height: number;
  /** UI scale used by the player controls (0.25 – 1.15). */
  uiScale: number;
  contentLeft: number;
  contentRight: number;
  contentWidth: number;
  panelLeft: number;
  /** Borda direita do painel de letras/playlist (paisagem usa a metade direita). */
  panelRight: number;
  /** Largura do painel de letras/playlist. */
  panelWidth: number;
  /** Coluna que reúne capa, título e controles. */
  playerColumnLeft: number;
  playerColumnWidth: number;
  cover: PlayerSquare;
  coverRadius: number;
  metaTop: number;
  /** Altura reservada para a linha de título + ações. */
  metaHeight: number;
  utilityActionsTop: number;
  progressGap: number;
  progressTop: number;
  progressTrackLeft: number;
  /** Largura da trilha de progresso (sem os contadores de tempo). */
  progressTrackWidth: number;
  transportTop: number;
  volumeTop: number;
  bottomActionsTop: number;
  /** Topo do rótulo "Six equalizer", logo abaixo dos contadores de tempo. */
  equalizerTop: number;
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
export const PLAYER_VOLUME_CONTROL_HEIGHT = 40;
export const PLAYER_BOTTOM_ACTIONS_HEIGHT = 52;
export const PLAYER_BOTTOM_ACTIONS_GAP = 10;
export const PLAYER_MODE_BUTTONS_HEIGHT = 52;
export const PLAYER_TRANSPORT_CLEARANCE = 12;
/** Respiro entre os contadores de tempo e os botões de transporte (dp). */
export const PLAYER_PROGRESS_TO_TRANSPORT = 28;
/** Respiro entre o transporte e o slider de volume (dp). */
export const PLAYER_TRANSPORT_TO_VOLUME = 30;
export const PLAYER_HEADER_HEIGHT = 42;
/** Largura do tracinho de arraste desenhado no topo do player em tela cheia. */
export const PLAYER_DRAG_HANDLE_WIDTH = 38;
export const PLAYER_PANEL_HEADER_OFFSET = 36;
export const PLAYER_PANEL_COVER_SIZE = 36;
export const PLAYER_COVER_RADIUS = 20;
export const MINI_PLAYER_HEIGHT = 64;
export const MINI_PLAYER_COVER_SIZE = 48;
export const MINI_PLAYER_COVER_RADIUS = 8;

/** Artwork never goes below this logical size; it is the last element to shrink. */
const MIN_COVER_SIZE = 72;
/** Piso absoluto: só é usado quando a janela é tão baixa que nada maior cabe. */
const MIN_COVER_FLOOR = 40;
/** Largest artwork the phone layout draws, in dp. */
const MAX_COVER_SIZE = 460;
const MIN_UI_SCALE = 0.25;
const MIN_RESPONSIVE_WIDTH_SCALE = 0.78;
const MAX_UI_SCALE = 1.15;

// Base player dimensions use logical dp. Density scaling is passed separately
// to control spacing so album art can keep its own size constraints.
export function getPlayerMetaHeight(_fontScale = 1) { return PLAYER_META_HEIGHT; }
export function getPlayerHeaderHeight(_fontScale = 1) { return PLAYER_HEADER_HEIGHT; }
export function getMiniPlayerHeight(_fontScale = 1) { return MINI_PLAYER_HEIGHT; }

function finite(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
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

/**
 * Return a bounded control scale from the measured app-window width in dp.
 * 360 dp is the phone reference; narrower windows (split screen or a raised
 * Android display-size setting) shrink the controls instead of overflowing.
 */
export function getResponsiveLayoutScale(rawWidth: number) {
  const width = Math.max(1, finite(rawWidth, 360));
  return clamp(width / 360, MIN_RESPONSIVE_WIDTH_SCALE, 1);
}

/**
 * Gentle compensation for Android's display-density override.
 *
 * Scale the controls to keep their physical dimensions consistent when Android
 * reduces the available dp after a display-density increase. It never exceeds
 * 1, so low-density screens do not enlarge the interface.
 */
export function getResponsiveDpiScale(rawDensity: number) {
  const density = Math.max(1, finite(rawDensity, 2.25));
  return clamp(2.25 / density, MIN_UI_SCALE, 1);
}

/**
 * Escala só dos ícones e textos. Diferente da escala de layout, ela tem um
 * mesma normalização física dos controles: em DPI alta, mantêm tamanho físico
 * coerente sem impor um piso alto que volte a comprimir a capa.
 */
export function getResponsiveIconScale(rawDensity: number) {
  const density = Math.max(1, finite(rawDensity, 2.25));
  return clamp(2.25 / density, MIN_UI_SCALE, 1);
}

/** Effective UI scale: normalize measured dp to the 360 dp / 2.25 density reference. */
export function resolveUiScale(rawWidth: number, rawHeight: number, rawDensity: number) {
  const width = Math.max(1, finite(rawWidth, 360));
  const height = Math.max(1, finite(rawHeight, 760));
  const densityScale = getResponsiveDpiScale(rawDensity);
  // Sem normalização, a mesma tela física passa a parecer uma janela estreita
  // e baixa em dp; isso fazia os controles ocuparem o espaço reservado à capa.
  const referenceWidth = width / densityScale;
  const referenceHeight = height / densityScale;
  const widthScale = getResponsiveLayoutScale(referenceWidth);
  // Janelas fisicamente baixas (por exemplo, split screen) ainda comprimem a pilha.
  const heightScale = clamp(referenceHeight / 720, 0.72, 1);
  return clamp(Math.min(widthScale, heightScale, densityScale), MIN_UI_SCALE, MAX_UI_SCALE);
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

type StackMetrics = {
  meta: number;
  progress: number;
  transport: number;
  volume: number;
  bottomActions: number;
  gap: number;
  /** Respiro extra entre o tempo e o transporte (o usuário pediu ~2 cm). */
  progressToTransport?: number;
  /** Respiro extra entre o transporte e o volume. */
  transportToVolume?: number;
  /** Linha do rótulo "Six equalizer" abaixo dos contadores de tempo. */
  equalizer?: number;
};

/**
 * Boxes are laid out bottom-up so one control can never land on top of another,
 * whatever the window size or display density. Each control is drawn with
 * `scale` around its own centre, so the returned tops are compensated and the
 * *visual* box starts exactly where the geometry expects it.
 */
function stackFromBottom(height: number, bottomInset: number, scale: number, stack: StackMetrics) {
  const { meta, progress, transport, volume, bottomActions, gap, equalizer = 0 } = stack;
  const progressToTransport = stack.progressToTransport ?? gap;
  const transportToVolume = stack.transportToVolume ?? gap;
  const visualBottom = height - bottomInset - 8 * scale;
  const bottomActionsVisualTop = visualBottom - bottomActions * scale;
  const volumeVisualTop = bottomActionsVisualTop - gap * scale - volume * scale;
  const transportVisualTop = volumeVisualTop - transportToVolume * scale - transport * scale;
  const progressVisualTop = transportVisualTop - progressToTransport * scale - progress * scale;
  // O rótulo fica na folga entre o tempo e o transporte, logo abaixo do tempo.
  const equalizerVisualTop = progressVisualTop + (progress - 26) * scale + equalizer * scale;
  const metaVisualTop = progressVisualTop - meta * scale;
  // Transformações escalam a partir do centro da caixa: recua o topo para
  // que a borda VISUAL da caixa caia exatamente em visualTop.
  const centerOffset = (box: number) => -(box * (1 - scale)) / 2;
  return {
    bottomActionsTop: bottomActionsVisualTop + centerOffset(bottomActions),
    bottomActionsVisualTop,
    volumeTop: volumeVisualTop + centerOffset(volume),
    volumeVisualTop,
    transportTop: transportVisualTop + centerOffset(transport),
    transportVisualTop,
    progressTop: progressVisualTop,
    progressVisualTop,
    equalizerTop: equalizerVisualTop,
    equalizerVisualTop,
    metaTop: metaVisualTop,
    metaVisualTop,
  };
}

/** Vertical player proportions guided by the supplied screenshot; layout stays safe in compact windows. */
export function computePlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets, fontScale: rawFontScale, dpiScale: rawDpiScale }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const fontScale = finite(rawFontScale ?? 1, 1);
  const insets = safeInsets(rawInsets);
  const requestedScale = finite(rawDpiScale ?? 1, 1);
  const usableHeightRaw = Math.max(1, height - insets.top - insets.bottom);
  // Janelas curtas (tela dividida, telas pequenas) comprimem os controles para
  // a capa, o título e o transporte continuarem cabendo sem sobreposição.
  const scale = clamp(Math.min(requestedScale, usableHeightRaw / 620), MIN_UI_SCALE, MAX_UI_SCALE);
  const metaHeight = getPlayerMetaHeight(fontScale);
  const headerHeight = getPlayerHeaderHeight(fontScale);
  const miniPlayerHeight = getMiniPlayerHeight(fontScale);
  const contentLeft = insets.left + 20 * scale;
  const contentRight = insets.right + 20 * scale;
  const contentWidth = Math.max(1, width - contentLeft - contentRight);
  const usableHeight = usableHeightRaw;
  const compactLayout = usableHeight < 620;
  // Toda a compressão vem de `scale`; não há segunda escala nos controles.
  const compactControlsScale = 1;
  const buildStack = (roomy: boolean) => stackFromBottom(height, insets.bottom, scale, {
    meta: metaHeight,
    progress: PLAYER_SEEK_AREA_HEIGHT,
    transport: PLAYER_TRANSPORT_HEIGHT,
    volume: PLAYER_VOLUME_CONTROL_HEIGHT,
    bottomActions: PLAYER_BOTTOM_ACTIONS_HEIGHT,
    gap: compactLayout ? 4 : 8,
    // Os controles ficam mais espaçados, como na imagem enviada: tempo, um
    // respiro grande, transporte, outro respiro, volume e a linha de ações.
    progressToTransport: compactLayout ? 18 : roomy ? PLAYER_PROGRESS_TO_TRANSPORT : 12,
    transportToVolume: compactLayout ? 20 : roomy ? PLAYER_TRANSPORT_TO_VOLUME : 12,
    equalizer: compactLayout ? 0 : 2,
  });
  let stack = buildStack(true);

  const coverY = insets.top + usableHeight * (compactLayout ? 0.05 : 0.1);
  // The artwork is sized from the width, so its physical size stays the same
  // when Android raises the density (the dp window shrinks proportionally).
  const desiredCover = Math.min(contentWidth * 0.95, usableHeight * 0.44, MAX_COVER_SIZE);
  // Se os respiros grandes apertarem a capa, eles encolhem primeiro: a capa é
  // o elemento que o usuário quer ver sempre no mesmo tamanho.
  const roomWithStack = (candidate: typeof stack) => candidate.progressVisualTop - coverY - (12 + 44 + metaHeight) * scale;
  if (!compactLayout && roomWithStack(stack) < Math.min(desiredCover, contentWidth * 0.8)) {
    stack = buildStack(false);
  }
  // Altura reservada para a linha de ações (favorito/mais opções) + título.
  const metaSlotHeight = (12 + 44 + metaHeight) * scale;
  const roomForTopMeta = stack.progressVisualTop - coverY - metaSlotHeight;
  const useTopMeta = roomForTopMeta >= MIN_COVER_SIZE;
  const artworkRoom = Math.max(MIN_COVER_FLOOR, (useTopMeta ? roomForTopMeta : stack.metaVisualTop - coverY - 10 * scale));
  const coverSize = Math.floor(Math.max(Math.min(MIN_COVER_SIZE, artworkRoom), Math.min(desiredCover, artworkRoom)));
  const coverX = contentLeft + (contentWidth - coverSize) / 2;
  // Em telas altas o título fica logo abaixo da capa (como no Apple Music);
  // em janelas curtas ele divide a linha com as ações para nada colidir.
  const utilityActionsTop = useTopMeta ? coverY + coverSize + 12 * scale : stack.metaVisualTop;
  const metaTop = useTopMeta ? utilityActionsTop + 44 * scale : stack.metaTop;

  const headerTop = insets.top + 4 + PLAYER_PANEL_HEADER_OFFSET;
  const headerCover = {
    x: contentLeft + 28 * scale - PLAYER_PANEL_COVER_SIZE / 2,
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
    uiScale: scale,
    contentLeft,
    contentRight,
    contentWidth,
    panelRight: width - contentRight,
    panelWidth: contentWidth,
    playerColumnLeft: contentLeft,
    playerColumnWidth: contentWidth,
    cover: { x: coverX, y: coverY, size: coverSize },
    coverRadius: PLAYER_COVER_RADIUS,
    metaTop,
    metaHeight,
    utilityActionsTop,
    progressGap: 0,
    progressTop: stack.progressTop,
    progressTrackLeft: contentLeft + 24 * scale,
    progressTrackWidth: Math.max(1, contentWidth - 48 * scale),
    panelLeft: contentLeft,
    transportTop: stack.transportTop,
    volumeTop: stack.volumeTop,
    bottomActionsTop: stack.bottomActionsTop,
    equalizerTop: stack.equalizerTop,
    headerTop,
    headerCover,
    panelTop,
    panelBottom,
    headerHeight,
    miniTop,
    miniPlayerHeight,
    miniCover,
    compressed: coverSize + 1 < desiredCover || compactLayout,
    compactControlsScale,
  };
}

/** Linha de título/ações da coluna esquerda no modo paisagem (dp antes da escala). */
const LANDSCAPE_META_HEIGHT = 36;
/** Respiros lógicos entre as caixas da coluna esquerda no modo paisagem. */
const LANDSCAPE_COVER_META_GAP = 6;
const LANDSCAPE_META_PROGRESS_GAP = 8;
const LANDSCAPE_PROGRESS_TRANSPORT_GAP = 14;
const LANDSCAPE_TRANSPORT_VOLUME_GAP = 8;
const LANDSCAPE_VOLUME_ACTIONS_GAP = 4;
const LANDSCAPE_HEADER_HEIGHT = 48;
/** Largura mínima do painel de letras/playlist na paisagem. */
const MIN_LANDSCAPE_PANEL_WIDTH = 250;

/**
 * Paisagem: o player fica na coluna da esquerda (capa, título, progresso,
 * transporte, volume e a linha de ações) e letras/playlist ocupam só a metade
 * direita. Tudo é empilhado de cima para baixo a partir da capa, então nenhum
 * botão encosta no outro e a capa encolhe antes de qualquer controle sair da
 * tela.
 */
export function computeDesktopPlayerLayout({ width: rawWidth, height: rawHeight, insets: rawInsets, fontScale: rawFontScale, dpiScale: rawDpiScale }: PlayerLayoutInput): PlayerLayout {
  const width = Math.max(1, finite(rawWidth, 1));
  const height = Math.max(1, finite(rawHeight, 1));
  const fontScale = finite(rawFontScale ?? 1, 1);
  const requestedScale = clamp(finite(rawDpiScale ?? 1, 1), MIN_UI_SCALE, MAX_UI_SCALE);
  const insets = safeInsets(rawInsets);
  const usableHeight = Math.max(1, height - insets.top - insets.bottom);
  // Paisagem de celular é baixa (≈ 360 dp): comprime a coluna o suficiente
  // para a capa continuar visível sem espremer os botões.
  const scale = clamp(Math.min(requestedScale, usableHeight / 430), 0.5, MAX_UI_SCALE);
  const base = computePlayerLayout({ width, height, insets, fontScale, dpiScale: scale });
  const contentLeft = insets.left + 22 * scale;
  const contentRight = insets.right + 22 * scale;
  const contentWidth = Math.max(1, width - contentLeft - contentRight);
  const gutter = 22 * scale;
  const panelRight = width - contentRight;
  // O painel da direita (cabeçalho + letras/playlist) começa logo à direita do
  // tracinho de arraste que fica no meio do topo: quase encostado, com um
  // respiro pequeno. Em janelas estreitas ele recua para manter 250 dp úteis.
  const dragHandleRight = width / 2 + PLAYER_DRAG_HANDLE_WIDTH / 2;
  const panelGap = 10 * scale;
  const panelLeft = Math.round(Math.max(
    contentLeft + 150,
    Math.min(panelRight - MIN_LANDSCAPE_PANEL_WIDTH, dragHandleRight + panelGap),
  ));
  const playerPaneLeft = contentLeft;
  const playerPaneWidth = Math.max(140, panelLeft - contentLeft - gutter);

  const headerTop = insets.top + 6 * scale;
  const headerHeight = Math.max(44, LANDSCAPE_HEADER_HEIGHT * scale);
  const panelTop = headerTop + headerHeight + 8 * scale;
  const panelBottom = insets.bottom + 8 * scale;

  const coverTopOffset = 8 * scale;
  const stackLogicalHeight = LANDSCAPE_META_HEIGHT
    + LANDSCAPE_COVER_META_GAP
    + PLAYER_SEEK_AREA_HEIGHT
    + LANDSCAPE_META_PROGRESS_GAP
    + PLAYER_TRANSPORT_HEIGHT
    + LANDSCAPE_PROGRESS_TRANSPORT_GAP
    + PLAYER_VOLUME_CONTROL_HEIGHT
    + LANDSCAPE_TRANSPORT_VOLUME_GAP
    + PLAYER_BOTTOM_ACTIONS_HEIGHT
    + LANDSCAPE_VOLUME_ACTIONS_GAP;
  const coverRoom = Math.max(40, usableHeight - coverTopOffset - stackLogicalHeight * scale - 6 * scale);
  const desiredCover = Math.min(playerPaneWidth * 0.82, usableHeight * 0.46, 340);
  const coverSize = Math.floor(Math.max(40, Math.min(desiredCover, coverRoom)));
  const columnWidth = Math.max(coverSize, Math.min(playerPaneWidth, 280 * scale));
  // A coluna é ancorada à esquerda (o usuário pediu a capa mais para o lado
  // esquerdo), com a mesma margem segura do resto do app.
  const columnLeft = playerPaneLeft + 6 * scale;
  // Dentro da coluna a capa fica um pouco à esquerda do centro.
  const coverX = Math.max(contentLeft, Math.floor(columnLeft + (columnWidth - coverSize) / 2 - 8 * scale));
  const coverY = insets.top + coverTopOffset;

  const metaTop = coverY + coverSize + LANDSCAPE_COVER_META_GAP * scale;
  const progressTop = metaTop + (LANDSCAPE_META_HEIGHT + LANDSCAPE_META_PROGRESS_GAP) * scale;
  const transportVisualTop = progressTop + (PLAYER_SEEK_AREA_HEIGHT + LANDSCAPE_PROGRESS_TRANSPORT_GAP) * scale;
  const volumeVisualTop = transportVisualTop + (PLAYER_TRANSPORT_HEIGHT + LANDSCAPE_TRANSPORT_VOLUME_GAP) * scale;
  const bottomActionsVisualTop = volumeVisualTop + (PLAYER_VOLUME_CONTROL_HEIGHT + LANDSCAPE_VOLUME_ACTIONS_GAP) * scale;
  // Na paisagem os controles recebem largura/altura já multiplicadas por
  // `scale` (sem `transform`), então o topo devolvido é o topo visual.
  const transportTop = transportVisualTop;
  const volumeTop = volumeVisualTop;
  const bottomActionsTop = bottomActionsVisualTop;

  return {
    ...base,
    width,
    height,
    uiScale: scale,
    contentLeft,
    contentRight,
    contentWidth,
    panelLeft,
    panelRight,
    panelWidth: panelRight - panelLeft,
    playerColumnLeft: columnLeft,
    playerColumnWidth: columnWidth,
    cover: { x: coverX, y: coverY, size: coverSize },
    coverRadius: PLAYER_COVER_RADIUS,
    metaTop,
    metaHeight: LANDSCAPE_META_HEIGHT,
    // Favorito e "mais opções" dividem a linha do título, alinhados à direita.
    utilityActionsTop: metaTop - 2 * scale,
    progressGap: 0,
    progressTop,
    progressTrackLeft: columnLeft,
    progressTrackWidth: columnWidth,
    transportTop,
    volumeTop,
    bottomActionsTop,
    equalizerTop: progressTop,
    headerTop,
    headerCover: {
      x: panelLeft,
      y: headerTop,
      size: PLAYER_PANEL_COVER_SIZE,
    },
    panelTop,
    panelBottom,
    headerHeight,
    compressed: coverSize + 1 < desiredCover || usableHeight < 300,
    compactControlsScale: 1,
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
