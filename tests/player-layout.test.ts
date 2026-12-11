import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  computeDesktopPlayerLayout,
  computePlayerLayout,
  mixPlayerSquare,
  MINI_PLAYER_COVER_SIZE,
  PLAYER_BOTTOM_ACTIONS_HEIGHT,
  PLAYER_META_HEIGHT,
  PLAYER_MODE_BUTTONS_HEIGHT,
  PLAYER_SEEK_AREA_HEIGHT,
  PLAYER_TRANSPORT_CLEARANCE,
  PLAYER_TRANSPORT_HEIGHT,
  PLAYER_VOLUME_CONTROL_HEIGHT,
} from "../lib/player-layout";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

// Phone from the bug report: 1080x2388 px at ~2.25 density.
const fullScreen = { width: 480, height: 1061, insets: { top: 28, bottom: 20, left: 0, right: 0 } };

type AnyLayout = ReturnType<typeof computePlayerLayout>;

/** Topo visual de uma caixa desenhada com `transform: scale` em volta do centro. */
function visualTop(top: number, box: number, scale: number) {
  return top + (box * (1 - scale)) / 2;
}

/**
 * Invariantes do player: nada se sobrepõe, em qualquer janela e qualquer DPI.
 * É isso que impede a tela "dividida" com metade cinza quando a DPI sobe.
 */
function expectNoCollisions(layout: AnyLayout, bottomInset = 0, metaHeight = PLAYER_META_HEIGHT) {
  const scale = layout.uiScale;
  expect(Number.isFinite(layout.cover.size)).toBe(true);
  expect(layout.cover.size).toBeGreaterThan(0);
  expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft - 0.001);
  expect(layout.cover.x + layout.cover.size).toBeLessThanOrEqual(layout.width - layout.contentRight + 0.001);
  // Título e ações ficam abaixo da capa...
  expect(layout.metaTop).toBeGreaterThanOrEqual(layout.cover.y + layout.cover.size - 0.001);
  expect(layout.utilityActionsTop).toBeGreaterThanOrEqual(layout.cover.y + layout.cover.size - 0.001);
  // ...e o título nunca invade a barra de progresso.
  expect(layout.metaTop + metaHeight * scale).toBeLessThanOrEqual(layout.progressTop + 0.001);
  // Pilha de controles, de cima para baixo, sem encostar.
  expect(layout.progressTop + PLAYER_SEEK_AREA_HEIGHT * scale).toBeLessThanOrEqual(visualTop(layout.transportTop, PLAYER_TRANSPORT_HEIGHT, scale) + 0.001);
  expect(visualTop(layout.transportTop, PLAYER_TRANSPORT_HEIGHT, scale) + PLAYER_TRANSPORT_HEIGHT * scale).toBeLessThanOrEqual(visualTop(layout.volumeTop, PLAYER_VOLUME_CONTROL_HEIGHT, scale) + 0.001);
  expect(visualTop(layout.volumeTop, PLAYER_VOLUME_CONTROL_HEIGHT, scale) + PLAYER_VOLUME_CONTROL_HEIGHT * scale).toBeLessThanOrEqual(visualTop(layout.bottomActionsTop, PLAYER_BOTTOM_ACTIONS_HEIGHT, scale) + 0.001);
  expect(visualTop(layout.bottomActionsTop, PLAYER_BOTTOM_ACTIONS_HEIGHT, scale) + PLAYER_BOTTOM_ACTIONS_HEIGHT * scale).toBeLessThanOrEqual(layout.height - bottomInset + 0.001);
  // Letras/playlist usam os mesmos 52dp do botão de transmitir.
  expect(PLAYER_BOTTOM_ACTIONS_HEIGHT).toBe(PLAYER_MODE_BUTTONS_HEIGHT);
  expect(layout.panelTop).toBeGreaterThan(layout.headerTop + 42);
}

describe("player layout", () => {
  it("keeps the cover big and stable and stacks every control below it", () => {
    const layout = computePlayerLayout(fullScreen);
    expect(layout.compressed).toBe(false);
    expect(layout.uiScale).toBe(1);
    expect(layout.cover.size).toBeGreaterThan(layout.contentWidth * 0.85);
    expect(layout.cover.x + layout.cover.size / 2).toBeCloseTo(fullScreen.width / 2, 5);
    // Título logo abaixo da capa (modo "top meta" das telas altas).
    expect(layout.utilityActionsTop).toBeCloseTo(layout.cover.y + layout.cover.size + 12, 5);
    expect(layout.metaTop).toBeCloseTo(layout.utilityActionsTop + 44, 5);
    expect(layout.bottomActionsTop).toBeCloseTo(fullScreen.height - fullScreen.insets.bottom - 8 - PLAYER_BOTTOM_ACTIONS_HEIGHT, 5);
    expectNoCollisions(layout, fullScreen.insets.bottom);
  });

  it("compresses gaps and cover instead of displacing controls in split screen", () => {
    for (const window of [
      { width: 480, height: 520, insets: { top: 0, bottom: 20, left: 0, right: 0 } },
      { width: 480, height: 520, insets: { top: 28, bottom: 0, left: 0, right: 0 } },
      { width: 480, height: 600, insets: { top: 28, bottom: 20, left: 0, right: 0 } },
      { width: 360, height: 400, insets: { top: 24, bottom: 16, left: 0, right: 0 } },
      { width: 360, height: 360, insets: { top: 24, bottom: 16, left: 0, right: 0 } },
      { width: 360, height: 640, insets: { top: 24, bottom: 16, left: 0, right: 0 } },
      { width: 411, height: 869, insets: { top: 24, bottom: 24, left: 0, right: 0 } },
    ]) {
      const layout = computePlayerLayout(window);
      expect(layout.cover.size).toBeGreaterThanOrEqual(40);
      expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft - 0.001);
      expectNoCollisions(layout, window.insets.bottom);
    }
  });

  it("reflows controls in a short portrait window without moving the cover out of place", () => {
    const compact = computePlayerLayout({ width: 360, height: 400, insets: { top: 24, bottom: 16, left: 0, right: 0 } });
    expect(compact.cover.size).toBeGreaterThanOrEqual(40);
    expect(compact.cover.size).toBeLessThanOrEqual(compact.contentWidth);
    expect(compact.cover.x + compact.cover.size / 2).toBeCloseTo(180, 5);
    expect(compact.metaTop).toBeGreaterThanOrEqual(compact.cover.y + compact.cover.size);
    expectNoCollisions(compact, 16);
  });

  it("lets lyrics and playlist run down to the bottom safe area", () => {
    const layout = computePlayerLayout(fullScreen);
    expect(layout.panelBottom).toBe(fullScreen.insets.bottom + 12);
    expect(layout.panelTop).toBeLessThan(layout.height * 0.2);
  });

  it("moves one cover between the player, the panel header and the mini player", () => {
    const layout = computePlayerLayout(fullScreen);
    expect(layout.miniCover.size).toBe(MINI_PLAYER_COVER_SIZE);
    expect(layout.miniCover.x).toBe(12);
    expect(layout.miniCover.y + layout.miniCover.size).toBeLessThanOrEqual(layout.height - fullScreen.insets.bottom);
    expect(mixPlayerSquare(layout.cover, layout.miniCover, 0)).toEqual(layout.cover);
    expect(mixPlayerSquare(layout.cover, layout.miniCover, 1)).toEqual(layout.miniCover);
    const halfway = mixPlayerSquare(layout.cover, layout.miniCover, 0.5);
    expect(halfway.size).toBeCloseTo((layout.cover.size + layout.miniCover.size) / 2);
    expect(layout.headerCover.y).toBeGreaterThanOrEqual(layout.headerTop);
    expect(layout.headerCover.y + layout.headerCover.size).toBeLessThanOrEqual(layout.headerTop + 42);
  });

  it("keeps cover, timeline and transport left while reserving the right column for panels", () => {
    const layout = computeDesktopPlayerLayout({
      width: 820,
      height: 360,
      insets: { top: 24, bottom: 20, left: 0, right: 0 },
    });
    const controlsRight = layout.panelLeft - 16;
    expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft);
    expect(layout.cover.x + layout.cover.size).toBeLessThanOrEqual(controlsRight);
    expect(layout.cover.size).toBeGreaterThanOrEqual(64);
    // Título logo abaixo da capa e acima do progresso.
    expect(layout.metaTop).toBeGreaterThan(layout.cover.y + layout.cover.size);
    expect(layout.metaTop).toBeCloseTo(layout.cover.y + layout.cover.size + 6 * layout.uiScale, 5);
    expect(layout.progressTop).toBeGreaterThanOrEqual(layout.metaTop + 36 * layout.uiScale - 0.001);
    expect(layout.utilityActionsTop).toBeCloseTo(layout.progressTop + 12 * layout.uiScale);
    expect(layout.progressTrackLeft).toBeGreaterThanOrEqual(layout.contentLeft);
    expect(layout.progressTrackLeft).toBe(layout.cover.x);
    expect(layout.progressTrackLeft + layout.cover.size).toBeLessThanOrEqual(controlsRight);
    expect(layout.progressTrackLeft).toBeLessThan(controlsRight);
    expect(layout.panelLeft).toBeGreaterThan(controlsRight);
    expect(layout.panelLeft).toBeLessThan(layout.width - layout.contentRight);
    expect(layout.headerHeight).toBeGreaterThanOrEqual(72);
    expect(layout.panelTop).toBeGreaterThan(layout.headerTop + layout.headerHeight);
    expectNoCollisions(layout, 20, 36);
  });
});

describe("track change playback state", () => {
  it("keeps the play/pause button steady while the next song loads", () => {
    expect(playerSource).toContain("const visualPlaying = playIntent ?? Boolean(status?.playing);");
    expect(playerSource).toContain('<PlayPauseGlyph playing={visualPlaying} size={48} />');
    expect(playerSource).toContain('<PlayPauseGlyph playing={visualPlaying} size={34} />');
    expect(playerSource).toContain("updatePlayIntent(shouldPlay ? true : null);");
    expect(playerSource).not.toContain("playing={Boolean(status?.playing)}");
  });

  it("ignores stale end-of-track status right after a skip", () => {
    expect(playerSource).toContain("if (playbackTransitionRef.current || playIntentRef.current !== null) return;");
    expect(playerSource).toContain("if (Date.now() - trackStartedAtRef.current < 1500) return;");
    const active = playerSource.indexOf("trackStartedAtRef.current = Date.now();");
    const setActive = playerSource.indexOf("setActiveTrack(nextTrack);", active);
    expect(active).toBeGreaterThan(-1);
    expect(setActive).toBeGreaterThan(active);
  });

  it("scales the main artwork only from stable playback intent, not track-change animation", () => {
    expect(playerSource).toContain("const stateScale = 1 + (coverPlayScale.value - 1) * (1 - collapse) * (1 - panel);");
    expect(playerSource).toContain("visualPlaying ? 1 : 0.94");
    expect(playerSource).toContain("playIntent ?? Boolean(status?.playing)");
  });
});
