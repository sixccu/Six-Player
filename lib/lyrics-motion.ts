export const LYRICS_FOCUS_RATIO = 0.1;

const FIRST_LINE_TRANSITION_MS = 360;
const PER_LINE_TRANSITION_INCREMENT_MS = 32;
const MAX_LINE_TRANSITION_MS = 900;

/**
 * Cascata das letras.
 *
 * Quando uma linha vira a linha ativa (vai para o centro/topo), as linhas de
 * baixo sobem atrasadas: a linha 2 chega 1 ms depois, a linha 3 depois 2 ms,
 * a linha 4 depois 3 ms e assim por diante. Quanto mais longe do centro,
 * mais atrasada a linha sobe.
 */
export const LYRICS_CASCADE_STEP_MS = 1;
export const LYRICS_CASCADE_MAX_MS = 40;
/** Quanto a linha sobe ao assentar (dp). */
export const LYRICS_CASCADE_RISE = 14;
export const LYRICS_CASCADE_DURATION_MS = 420;

/** Place the active lyric near the top while keeping the scroll offset within content bounds. */
export function getLyricsScrollTarget(lineCenter: number, viewportHeight: number, maxScroll: number): number {
  const focusOffset = Math.max(0, maxScroll);
  const topFocusY = Math.max(0, viewportHeight) * LYRICS_FOCUS_RATIO;
  return Math.min(focusOffset, Math.max(0, lineCenter - topFocusY));
}

/** Reserve enough trailing room for the final line to reach the same upper focus position. */
export function getLyricsBottomPadding(viewportHeight: number, minimumPadding: number): number {
  const spaceNeededAfterLastLine = Math.max(0, viewportHeight) * (1 - LYRICS_FOCUS_RATIO) - 32;
  return Math.max(Math.max(0, minimumPadding), spaceNeededAfterLastLine);
}

/** Each following lyric gets a slightly longer rise, capped so a long song never becomes sluggish. */
export function getLyricsTransitionDuration(lineIndex: number): number {
  const safeIndex = Number.isFinite(lineIndex) ? Math.max(0, Math.floor(lineIndex)) : 0;
  return Math.min(FIRST_LINE_TRANSITION_MS + safeIndex * PER_LINE_TRANSITION_INCREMENT_MS, MAX_LINE_TRANSITION_MS);
}

/** Atraso da cascata: 1 ms para cada linha de distância até a linha ativa. */
export function getLyricsCascadeDelay(distance: number, stepMs = LYRICS_CASCADE_STEP_MS) {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, Math.floor(distance)) : 0;
  const safeStep = Number.isFinite(stepMs) ? Math.max(0, stepMs) : 0;
  return Math.min(LYRICS_CASCADE_MAX_MS, safeDistance * safeStep);
}

/** Distância que cada linha percorre ao subir: linhas mais longe sobem mais. */
export function getLyricsCascadeRise(distance: number, rise = LYRICS_CASCADE_RISE) {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, Math.floor(distance)) : 0;
  const safeRise = Number.isFinite(rise) ? Math.max(0, rise) : 0;
  if (safeDistance === 0) return 0;
  return Math.min(safeRise * 2, safeRise * (0.6 + safeDistance * 0.2));
}

/**
 * Evita o "tremendo" ao centralizar: o mesmo alvo (ou uma diferença menor que
 * 1 dp) não reinicia a animação de rolagem.
 */
export function shouldAnimateLyricsScroll(currentTarget: number, nextTarget: number, tolerance = 1) {
  if (!Number.isFinite(nextTarget)) return false;
  if (!Number.isFinite(currentTarget)) return true;
  return Math.abs(nextTarget - currentTarget) > tolerance;
}
