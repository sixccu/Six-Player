export const LYRICS_FOCUS_RATIO = 0.14;

/**
 * Opacidades das linhas sobre o wallpaper animado (manchas claras/coloridas).
 *
 * O piso é 0.45: abaixo disso o texto branco sumia no fundo claro. O destaque
 * da linha ativa é feito por opacidade (1) e sombra, sem escala — a escala
 * 1.03 antiga era recortada pelos limites horizontais do ScrollView no Android.
 */
export const LYRICS_OPACITY_START = 0.2;
export const LYRICS_OPACITY_ACTIVE = 1;
export const LYRICS_OPACITY_NEAR = 0.68;
export const LYRICS_OPACITY_MID = 0.55;
export const LYRICS_OPACITY_FAR = 0.45;
/** Letras sem sincronização: nenhuma linha é "ativa", então todas ficam legíveis. */
export const LYRICS_OPACITY_UNSYNCED = 0.82;
/** Letras sincronizadas antes do primeiro verso (nenhuma linha ativa ainda). */
export const LYRICS_OPACITY_IDLE = 0.55;
/** Nenhuma linha pode ficar mais apagada que isto. */
export const LYRICS_MIN_LINE_OPACITY = 0.2;
/** Linhas que já passaram começam fortes e diminuem conforme a linha ativa avança. */
export const LYRICS_PAST_LINE_OPACITY = 0.2;

/** Opacidade temporal da linha central: cresce de 20% a 100% até o próximo cue. */
export function getLyricsActiveOpacity(progress: number) {
  const safe = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  return LYRICS_OPACITY_START + (LYRICS_OPACITY_ACTIVE - LYRICS_OPACITY_START) * safe;
}

/** Fade temporal das linhas já passadas, sem torná-las invisíveis ao rolar manualmente. */
export function getLyricsPastOpacity(progress: number) {
  const safe = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  return LYRICS_PAST_LINE_OPACITY + (LYRICS_OPACITY_NEAR - LYRICS_PAST_LINE_OPACITY) * (1 - safe);
}

/**
 * Linhas anteriores recebem fade direcional, mas continuam legíveis durante
 * o scroll manual. Linhas futuras preservam o gradiente de proximidade.
 */
export function getLyricsLineOpacity(index: number, activeIndex: number, synced: boolean): number {
  if (!synced) return LYRICS_OPACITY_UNSYNCED;
  if (!Number.isFinite(activeIndex) || activeIndex < 0) return LYRICS_OPACITY_IDLE;
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const safeActiveIndex = Math.floor(activeIndex);
  const distance = Math.abs(safeIndex - safeActiveIndex);
  if (distance === 0) return LYRICS_OPACITY_ACTIVE;
  if (safeIndex < safeActiveIndex) return LYRICS_PAST_LINE_OPACITY;
  if (distance === 1) return LYRICS_OPACITY_NEAR;
  if (distance === 2) return LYRICS_OPACITY_MID;
  return LYRICS_OPACITY_FAR;
}

/** Sombra escura atrás do texto para separar as letras do fundo colorido. */
export const LYRICS_TEXT_SHADOW_COLOR = "rgba(0,0,0,0.55)";
export const LYRICS_TEXT_SHADOW_RADIUS = 8;
export const LYRICS_TEXT_SHADOW_OFFSET: { width: number; height: number } = { width: 0, height: 2 };

/** Karaokê: parte já cantada em branco puro, parte ainda por cantar mais opaca. */
export const LYRICS_KARAOKE_FILLED_COLOR = "#FFFFFF";
export const LYRICS_KARAOKE_WAITING_COLOR = "rgba(255,255,255,0.62)";

const FIRST_LINE_TRANSITION_MS = 360;
const PER_LINE_TRANSITION_INCREMENT_MS = 32;
const MAX_LINE_TRANSITION_MS = 900;

/**
 * Cascata das letras.
 *
 * Quando uma linha vira a linha ativa (vai para o centro/topo), as linhas de
 * baixo sobem em sequência perceptível, com incrementos curtos para preservar
 * a sincronização musical. Quanto mais longe do centro, mais tarde a linha sobe.
 */
export const LYRICS_CASCADE_STEP_MS = 60;
export const LYRICS_CASCADE_MAX_MS = 360;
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

/** Atraso da cascata: 60 ms para cada linha de distância até a linha ativa. */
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
