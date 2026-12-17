import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  computeDesktopPlayerLayout,
  computePlayerLayout,
  mixPlayerSquare,
  MINI_PLAYER_COVER_SIZE,
  PLAYER_BOTTOM_ACTIONS_HEIGHT,
  PLAYER_DRAG_HANDLE_WIDTH,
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
    // Título, estrela e opções compartilham a primeira linha sob a capa.
    expect(layout.metaTop).toBeCloseTo(layout.cover.y + layout.cover.size + 48, 5);
    expect(layout.utilityActionsTop).toBeCloseTo(layout.metaTop, 5);
    expect(layout.bottomActionsTop).toBeCloseTo(fullScreen.height - fullScreen.insets.bottom - 8 - PLAYER_BOTTOM_ACTIONS_HEIGHT, 5);
    expectNoCollisions(layout, fullScreen.insets.bottom);
  });

  it("keeps landscape artwork close to portrait size and balances the cover/action group", () => {
    const portrait = computePlayerLayout(fullScreen);
    const landscape = computeDesktopPlayerLayout({
      width: fullScreen.height,
      height: fullScreen.width,
      insets: { top: 0, bottom: 0, left: fullScreen.insets.top, right: fullScreen.insets.bottom },
    });
    expect(portrait.cover.size - landscape.cover.size).toBeLessThanOrEqual(24);
    expect(landscape.cover.size).toBeGreaterThan(380);
    expect(landscape.bottomActionsTop).toBeCloseTo(landscape.cover.y + landscape.cover.size + 12 * landscape.uiScale, 5);
    const bottomMargin = landscape.height - landscape.bottomActionsTop - PLAYER_BOTTOM_ACTIONS_HEIGHT * landscape.uiScale;
    expect(landscape.cover.y).toBeCloseTo(bottomMargin, 0);
    expect(landscape.bottomActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT * landscape.uiScale).toBeLessThanOrEqual(landscape.height);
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

  it("keeps the player in a left column and reserves the right side for lyrics/playlist", () => {
    for (const window of [
      { width: 820, height: 360, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
      { width: 740, height: 340, insets: { top: 24, bottom: 16, left: 0, right: 24 } },
      { width: 640, height: 300, insets: { top: 20, bottom: 12, left: 0, right: 0 } },
    ]) {
      const layout = computeDesktopPlayerLayout(window);
      const scale = layout.uiScale;
      // Capa, título, progresso, transporte, volume e ações dividem a mesma
      // faixa à esquerda.
      expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft - 0.001);
      expect(layout.cover.x + layout.cover.size).toBeLessThanOrEqual(layout.playerColumnLeft + layout.playerColumnWidth + 0.001);
      expect(layout.cover.size).toBeGreaterThanOrEqual(40);
      // A capa fica um pouco à esquerda do centro da coluna (pedido do usuário).
      const coverCenter = layout.cover.x + layout.cover.size / 2;
      const columnCenter = layout.playerColumnLeft + layout.playerColumnWidth / 2;
      expect(coverCenter).toBeLessThanOrEqual(columnCenter + 0.001);
      // Título logo abaixo da capa, progresso abaixo do título.
      expect(layout.metaTop).toBeCloseTo(layout.cover.y + layout.cover.size + 36 * scale, 5);
      expect(layout.progressTop).toBeCloseTo(layout.metaTop + 44 * scale, 5);
      // Estrela e "mais opções" alinhadas com a primeira linha do título.
      expect(layout.utilityActionsTop).toBeCloseTo(layout.metaTop - 2 * scale, 5);
      expect(layout.progressTrackLeft).toBe(layout.playerColumnLeft);
      expect(layout.progressTrackWidth).toBe(layout.playerColumnWidth);
      // A capa mantém o deslocamento horizontal e a faixa dos seis atalhos
      // começa logo abaixo dela; seek/volume são feitos por gestos na capa.
      expect(Math.abs(layout.cover.x + layout.cover.size / 2 - (layout.playerColumnLeft + layout.playerColumnWidth / 2 - 46 * scale))).toBeLessThanOrEqual(1);
      expect(Math.abs(layout.bottomActionsTop - (layout.cover.y + layout.cover.size + 12 * scale))).toBeLessThanOrEqual(1);
      expect(layout.bottomActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT * scale).toBeLessThanOrEqual(layout.height - window.insets.bottom + 0.001);
      // O painel da direita começa depois da coluna do player e nunca invade.
      expect(layout.panelLeft).toBeGreaterThan(layout.playerColumnLeft + layout.playerColumnWidth);
      expect(layout.panelRight).toBe(layout.width - layout.contentRight);
      expect(layout.panelWidth).toBe(layout.panelRight - layout.panelLeft);
      expect(layout.panelWidth).toBeGreaterThanOrEqual(250);
      expect(layout.panelWidth).toBeLessThanOrEqual(620);
      // O painel começa logo à direita do tracinho central: quase encostado,
      // mas sem invadir o tracinho.
      const dragHandleRight = layout.width / 2 + PLAYER_DRAG_HANDLE_WIDTH / 2;
      expect(layout.panelLeft).toBeGreaterThan(dragHandleRight);
      expect(layout.panelLeft - dragHandleRight).toBeLessThanOrEqual(42);
      expect(layout.headerHeight).toBeGreaterThanOrEqual(44);
      expect(layout.panelTop).toBeCloseTo(layout.headerTop + layout.headerHeight + 8 * scale, 5);
      expect(layout.panelTop).toBeLessThan(layout.height - window.insets.bottom);
    }
  });

  it("starts the landscape panel right beside the centre drag handle", () => {
    const layout = computeDesktopPlayerLayout({ width: 1140, height: 513, insets: { top: 24, bottom: 0, left: 52, right: 0 }, dpiScale: 1 });
    const dragHandleRight = layout.width / 2 + PLAYER_DRAG_HANDLE_WIDTH / 2;
    // Respiro pequeno: o painel encosta quase no tracinho sem cobri-lo.
    expect(layout.panelLeft - dragHandleRight).toBeGreaterThan(30);
    expect(layout.panelLeft - dragHandleRight).toBeLessThan(42);
    expect(layout.panelLeft).toBe(Math.round(dragHandleRight + 36 * layout.uiScale));
    // A capa e os controles continuam inteiramente à esquerda do painel.
    expect(layout.cover.x + layout.cover.size).toBeLessThan(layout.panelLeft);
    expect(layout.playerColumnLeft + layout.playerColumnWidth).toBeLessThan(layout.panelLeft);
  });

  it("clears a stale-orientation root measurement before the rotated layout is painted", () => {
    expect(playerSource).toContain("setPlayerFrame((current) => current && ((current.width > current.height) !== (windowWidth > windowHeight)) ? null : current);");
    expect(playerSource).toContain("useLayoutEffect(() => {");
  });

  it("renders the title and artist block below the cover only in portrait", () => {
    expect(playerSource).toContain("{!panelMode && !isLandscape && <View style={[styles.playerMetaBlock");
  });

  it("centers the six landscape actions directly below the artwork", () => {
    expect(playerSource).toContain("top: playerLayout.bottomActionsTop");
    expect(playerSource).toContain("left: isLandscape ? playerLayout.cover.x : bottomActionRowLeft");
    expect(playerSource).toContain("width: isLandscape ? playerLayout.cover.size : bottomActionRowWidth");
  });
});

describe("track change playback state", () => {
  it("keeps the play/pause button steady while the next song loads", () => {
    expect(playerSource).toContain("const visualPlaying = playIntent ?? transportCommandIntentRef.current ?? Boolean(status?.playWhenReady ?? status?.playing);");
    expect(playerSource).toContain('<PlayPauseGlyph playing={visualPlaying} size={48} />');
    expect(playerSource).toContain("else togglePlayRef.current();");
    expect(playerSource).toContain('<PlayPauseGlyph playing={visualPlaying} size={34} />');
    expect(playerSource).toContain("updatePlayIntent(shouldPlay ? true : null);");
    expect(playerSource).not.toContain("playing={Boolean(status?.playing)}");
  });

  it("ignores stale React status while native Media3 transitions are in flight", () => {
    expect(playerSource).toContain("if ((!nativeQueueConfiguredRef.current && !status?.mediaItemId) || playbackTransitionRef.current || playIntentRef.current !== null) return;");
    expect(playerSource).toContain("mediaItemIndex?: number");
    expect(playerSource).toContain("const nextTrack = Number.isInteger(index) && index >= 0 ? nativeQueueTracksRef.current[index] : undefined;");
    expect(playerSource).not.toContain("finishTrackRef");
  });

  it("scales the main artwork only from stable playback intent, not track-change animation", () => {
    expect(playerSource).toContain("const stateScale = 1 + (coverPlayScale.value - 1) * (1 - collapse) * (1 - panel);");
    expect(playerSource).toContain("visualPlaying ? 1 : 0.94");
    expect(playerSource).toContain("playIntent ?? transportCommandIntentRef.current ?? Boolean(status?.playWhenReady ?? status?.playing)");
  });
});
