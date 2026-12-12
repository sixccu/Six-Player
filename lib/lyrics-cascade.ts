import { LYRICS_FOCUS_RATIO } from "./lyrics-motion";

export const LYRICS_COMPACT_ROW_HEIGHT = 104;

/**
 * Respiro lateral do texto das letras.
 *
 * O painel compacto (compactContainer em player-lyrics.tsx) já aplica 8 dp; cada
 * linha soma mais 14 dp, então o texto começa a 22 dp da borda da tela — folga
 * suficiente para nenhuma letra encostar/cortar na lateral do ScrollView, mesmo
 * em telas estreitas.
 */
export const LYRICS_PANEL_PADDING_H = 8;
export const LYRICS_LINE_PADDING_H = 14;

/** Distância total entre a borda da tela e o início do texto. */
export function getLyricsTextInset() {
  return LYRICS_PANEL_PADDING_H + LYRICS_LINE_PADDING_H;
}

/** Scroll offset that places the active row at one stable upper focus point. */
export function getLyricsCenteredScrollOffset(lineCenter: number, viewportHeight: number, maxScroll: number) {
  const desiredCenter = Math.max(0, viewportHeight) * LYRICS_FOCUS_RATIO;
  const safeOffset = Number.isFinite(lineCenter) ? lineCenter - desiredCenter : 0;
  const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
  return Math.min(safeMax, Math.max(0, safeOffset));
}

/** Keeps forward playback moving upward while allowing an intentional backward seek. */
export function getLyricsScrollTarget(desiredOffset: number, currentOffset: number, animatedOffset: number, maxScroll: number, allowBackward: boolean) {
  const safeMax = Number.isFinite(maxScroll) ? Math.max(0, maxScroll) : 0;
  const safeDesired = Number.isFinite(desiredOffset) ? Math.max(0, desiredOffset) : 0;
  const boundedDesired = Math.min(safeMax, safeDesired);
  if (allowBackward) return boundedDesired;
  const safeCurrent = Number.isFinite(currentOffset) ? Math.max(0, currentOffset) : 0;
  const safeAnimated = Number.isFinite(animatedOffset) ? Math.max(0, animatedOffset) : 0;
  return Math.min(safeMax, Math.max(boundedDesired, safeCurrent, safeAnimated));
}

/** Edge room lets the first and last rows reach the same upper focus position. */
export function getLyricsEdgePadding(viewportHeight: number) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return { paddingTop: 8, paddingBottom: 40 };
  const desiredCenter = viewportHeight * LYRICS_FOCUS_RATIO;
  const halfRow = LYRICS_COMPACT_ROW_HEIGHT / 2;
  return {
    paddingTop: Math.max(8, desiredCenter - halfRow),
    paddingBottom: Math.max(40, viewportHeight - desiredCenter - halfRow),
  };
}

/**
 * Altura recortada no topo do painel.
 *
 * A linha ativa fica no ponto de foco; tudo que está acima dela (a linha
 * anterior) fica escondido. Sem esse recorte, a letra de cima aparecia
 * "vazando" no topo do painel.
 */
export function getLyricsTopClip(viewportHeight: number, breathingRoom = 8) {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return 0;
  const desiredCenter = viewportHeight * LYRICS_FOCUS_RATIO;
  const halfRow = LYRICS_COMPACT_ROW_HEIGHT / 2;
  const room = Math.max(0, breathingRoom);
  return Math.max(0, desiredCenter - halfRow - room);
}
