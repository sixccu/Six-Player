import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeDesktopPlayerLayout, computePlayerLayout, getMiniPlayerHeight, getPlayerHeaderHeight, getPlayerMetaHeight, getResponsiveDpiScale, getResponsiveFolderCardWidth, getResponsiveIconScale, getResponsiveLayoutScale, resolvePlayerFrame, resolveUiScale, PLAYER_BOTTOM_ACTIONS_HEIGHT, PLAYER_SEEK_AREA_HEIGHT, PLAYER_TRANSPORT_HEIGHT, PLAYER_VOLUME_CONTROL_HEIGHT } from "../lib/player-layout";

const homeSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const settingsSource = readFileSync("components/player-settings.tsx", "utf8");
const callbackSource = readFileSync("app/oauth/callback.tsx", "utf8");
const appSettingsSource = readFileSync("app/settings.tsx", "utf8");
const themeLabSource = readFileSync("app/dev/theme-lab.tsx", "utf8");
const fluidPreviewSource = readFileSync("app/dev/fluid-preview.tsx", "utf8");
const rootLayoutSource = readFileSync("app/_layout.tsx", "utf8");
const screenContainerSource = readFileSync("components/screen-container.tsx", "utf8");
const appConfigSource = readFileSync("app.config.ts", "utf8");
const androidResizablePluginSource = readFileSync("plugins/with-android-resizable-activity.cjs", "utf8");

const insetProfiles = [
  { top: 24, bottom: 16, left: 0, right: 0 },
  { top: 28, bottom: 24, left: 0, right: 0 },
];

describe("Android responsive layout profiles", () => {
  it("uses measured app-root bounds even when they differ from global window dimensions", () => {
    expect(resolvePlayerFrame({ width: 360, height: 520 }, { width: 800, height: 600 })).toEqual({ width: 360, height: 520 });
    expect(resolvePlayerFrame(null, { width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
    expect(resolvePlayerFrame({ width: Number.NaN, height: 0 }, { width: 360, height: 640 })).toEqual({ width: 360, height: 640 });
  });

  it("scales UI down from 360 to 1440 dpi while preserving player artwork geometry", () => {
    const scaleAt360Dpi = getResponsiveDpiScale(2.25);
    const scaleAt720Dpi = getResponsiveDpiScale(4.5);
    const scaleAt1440Dpi = getResponsiveDpiScale(9);
    expect(scaleAt360Dpi).toBe(1);
    expect(scaleAt720Dpi).toBeLessThanOrEqual(scaleAt360Dpi);
    expect(scaleAt1440Dpi).toBeLessThanOrEqual(scaleAt720Dpi);
    expect(scaleAt1440Dpi).toBeCloseTo(0.25);
    expect(getResponsiveIconScale(9)).toBeCloseTo(0.25);
    expect(resolveUiScale(180, 400, 4.5)).toBeCloseTo(0.5);
    expect(resolveUiScale(90, 200, 9)).toBeCloseTo(0.25);

    const viewport = { width: 360, height: 800, insets: insetProfiles[0] };
    const baseline = computePlayerLayout({ ...viewport, dpiScale: scaleAt360Dpi });
    const highDpi = computePlayerLayout({ ...viewport, dpiScale: scaleAt1440Dpi });
    expect(highDpi.cover.size).toBeGreaterThanOrEqual(baseline.cover.size);
    const baselineArtworkPixels = baseline.cover.size * 2.25;
    for (const density of [4.5, 9]) {
      const densityFactor = 2.25 / density;
      const densityLayout = computePlayerLayout({
        width: viewport.width * densityFactor,
        height: viewport.height * densityFactor,
        insets: { top: insetProfiles[0].top * densityFactor, bottom: insetProfiles[0].bottom * densityFactor, left: 0, right: 0 },
        dpiScale: getResponsiveDpiScale(density),
      });
      // A capa continua sendo o elemento dominante da tela...
      expect(densityLayout.cover.size).toBeGreaterThanOrEqual(Math.min(densityLayout.width * 0.4, densityLayout.contentWidth));
      // ...e o tamanho físico não despenca quando a DPI sobe.
      expect(densityLayout.cover.x).toBeGreaterThanOrEqual(-0.01);
      expect(densityLayout.cover.x + densityLayout.cover.size).toBeLessThanOrEqual(densityLayout.width + 0.01);
      expect(densityLayout.cover.size * density).toBeGreaterThanOrEqual(baselineArtworkPixels * 0.9);
    }
    expect(homeSource).toContain("resolveUiScale(layoutWidth, layoutHeight, PixelRatio.get())");
    expect(homeSource).toContain("DpiScaleContext.Provider value={dpiScale}");
    expect(homeSource).toContain("scaledStyle.fontSize = baseStyle.fontSize * scale");
    expect(homeSource).toContain("const playerCoverSize = Math.floor(playerLayout.cover.size)");
    expect(homeSource).toContain('<Image source={activeCover} style={styles.coverImage}');
  });

  it("keeps player geometry in logical dp independent of physical display density", () => {
    const logical = { width: 360, height: 800, insets: insetProfiles[0] };
    const baseline = computePlayerLayout(logical);
    for (const density of [1, 1.5, 2, 2.75, 3.5]) {
      const physicalWidth = Math.round(logical.width * density);
      const physicalHeight = Math.round(logical.height * density);
      const convertedToDp = { width: physicalWidth / density, height: physicalHeight / density, insets: logical.insets };
      const result = computePlayerLayout(convertedToDp);
      expect(result.cover.x).toBeCloseTo(baseline.cover.x, 0);
      expect(result.cover.y).toBeCloseTo(baseline.cover.y, 0);
      expect(result.cover.size).toBeCloseTo(baseline.cover.size, 0);
      expect(result.progressTop).toBeCloseTo(baseline.progressTop, 0);
      expect(result.transportTop).toBeCloseTo(baseline.transportTop, 0);
    }
  });

  it("keeps core controls and metadata within portrait and split-screen windows at large font scales", () => {
    const windows = [
      { width: 320, height: 568, insets: insetProfiles[0] },
      { width: 360, height: 640, insets: insetProfiles[0] },
      { width: 393, height: 873, insets: insetProfiles[1] },
      { width: 360, height: 520, insets: { top: 0, bottom: 16, left: 0, right: 0 } },
      { width: 360, height: 400, insets: insetProfiles[0] },
      { width: 360, height: 360, insets: insetProfiles[0] },
    ];
    for (const fontScale of [1, 1.3, 1.5, 2]) {
      for (const window of windows) {
        const layout = computePlayerLayout({ ...window, fontScale });
        expect(layout.cover.size).toBeGreaterThanOrEqual(40);
        expect(layout.cover.size).toBeLessThanOrEqual(layout.contentWidth + 0.01);
        expect(layout.metaTop).toBeGreaterThanOrEqual(layout.cover.y + layout.cover.size - 0.01);
        expect(layout.metaTop + getPlayerMetaHeight(fontScale) * layout.uiScale).toBeLessThanOrEqual(layout.progressTop + 0.01);
        expect(layout.transportTop).toBeGreaterThanOrEqual(layout.progressTop);
        expect(layout.progressTop + PLAYER_SEEK_AREA_HEIGHT * layout.uiScale).toBeLessThanOrEqual(layout.transportTop + (PLAYER_TRANSPORT_HEIGHT * (1 - layout.uiScale)) / 2 + 0.01);
        expect(layout.bottomActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT * layout.uiScale).toBeLessThanOrEqual(window.height - window.insets.bottom + 0.01);
        expect(layout.miniPlayerHeight).toBe(getMiniPlayerHeight(fontScale));
        expect(layout.headerHeight).toBe(getPlayerHeaderHeight(fontScale));
        expect(layout.miniCover.y).toBeGreaterThanOrEqual(layout.miniTop);
        expect(layout.miniCover.y + layout.miniCover.size).toBeLessThanOrEqual(window.height - window.insets.bottom + 0.01);
      }
    }
  });

  it("keeps wide split-window player geometry bounded", () => {
    for (const width of [600, 720, 820, 1024]) {
      for (const fontScale of [1, 1.3, 1.5, 2]) {
        const layout = computeDesktopPlayerLayout({
          width,
          height: 360,
          insets: { top: 24, bottom: 20, left: 0, right: 0 },
          fontScale,
        });
        expect(layout.headerHeight).toBeGreaterThanOrEqual(44);
        expect(layout.panelTop).toBeGreaterThan(layout.headerTop + layout.headerHeight);
        expect(layout.miniPlayerHeight).toBeGreaterThanOrEqual(64);
        expect(layout.panelLeft).toBeLessThan(layout.width - layout.contentRight);
        // A coluna do player termina antes de o painel da direita começar.
        expect(layout.playerColumnLeft + layout.playerColumnWidth).toBeLessThan(layout.panelLeft);
        expect(layout.cover.x + layout.cover.size).toBeLessThanOrEqual(layout.playerColumnLeft + layout.playerColumnWidth + 0.01);
        expect(layout.metaTop).toBeGreaterThan(layout.cover.y + layout.cover.size);
        expect(layout.progressTop).toBeGreaterThanOrEqual(layout.metaTop + 36 * layout.uiScale - 0.01);
        expect(layout.utilityActionsTop).toBeCloseTo(layout.metaTop - 2 * layout.uiScale);
        expect(layout.progressTrackLeft).toBe(layout.playerColumnLeft);
        expect(layout.progressTrackWidth).toBe(layout.playerColumnWidth);
        expect(layout.progressTrackLeft + layout.progressTrackWidth).toBeLessThan(layout.panelLeft);
      }
    }
  });

  it("keeps player control dimensions stable and adapts library cards to narrow dp viewports", () => {
    for (const fontScale of [1, 1.3, 1.5, 2, 3]) {
      expect(getPlayerMetaHeight(fontScale)).toBe(getPlayerMetaHeight(1));
      expect(getPlayerHeaderHeight(fontScale)).toBe(getPlayerHeaderHeight(1));
      expect(getMiniPlayerHeight(fontScale)).toBe(getMiniPlayerHeight(1));
    }
    expect(rootLayoutSource).toContain("maxFontSizeMultiplier: 1.15");
    expect(getResponsiveLayoutScale(148)).toBe(0.78);
    expect(getResponsiveLayoutScale(360)).toBe(1);
    expect(getResponsiveFolderCardWidth(148)).toBe(104);
    expect(getResponsiveFolderCardWidth(148, 16, 16)).toBe(72);
    expect(getResponsiveFolderCardWidth(360)).toBe(151);
    expect(homeSource).toContain("resolvePlayerFrame(playerFrame, { width: windowWidth, height: windowHeight })");
    expect(homeSource).not.toContain("BackHandler.exitApp()");
    expect(homeSource).toContain("const layoutScale = getResponsiveLayoutScale(layoutWidth)");
    expect(homeSource).toContain("getResponsiveFolderCardWidth(layoutWidth, insets.left, insets.right)");
    expect(homeSource).toContain("const searchWidth = Math.min(190, Math.max(96, layoutWidth - insets.left - insets.right - 104)) * layoutScale;");
    expect(homeSource).toContain('appRoot: { flex: 1, width: "100%", minWidth: 0');
    expect(homeSource).toContain("width={Math.max(120, Math.min(310, layoutWidth - insets.left - insets.right - 24))}");
    // Uma única escala para controles: nada de escala dupla (que deslocava a tela).
    expect(homeSource).toContain("transform: isLandscape ? [] : [{ scale: dpiScale }]");
    expect(homeSource).not.toContain("layoutScale * dpiScale");
    expect(homeSource).toContain("size={21}");
    expect(homeSource).toContain("fontSize: 18");
    expect(homeSource).toContain("maxHeight: Math.max(180, layoutHeight - insets.top - 24)");
    expect(rootLayoutSource).toContain('GestureHandlerRootView style={{ flex: 1, width: "100%", minWidth: 0, minHeight: 0 }}');
    expect(screenContainerSource).toContain('fillWindow: { flex: 1, width: "100%", minWidth: 0, minHeight: 0 }');
    expect(screenContainerSource).toContain("style={[styles.fillWindow, style]}");
    expect(appConfigSource).toContain('"./plugins/with-android-resizable-activity.cjs"');
    expect(androidResizablePluginSource).toContain('application.$["android:resizeableActivity"] = "true"');
    expect(androidResizablePluginSource).toContain('mainActivity.$["android:resizeableActivity"] = "true"');
  });

  it("sweeps 360 → 1440 dpi without overlapping controls or moving the cover out of place", () => {
    // O Android entrega a janela em dp; a DPI só muda a escala dos controles.
    for (const width of [360, 393, 411, 480]) {
      for (const dpi of [360, 480, 560, 640, 720, 960, 1080, 1200, 1440]) {
        const scale = getResponsiveDpiScale(dpi / 160);
        const portrait = { width, height: Math.round(width * 2.2), insets: { top: 24, bottom: 16, left: 0, right: 0 }, dpiScale: scale };
        const landscape = { width: portrait.height, height: width, insets: { top: 24, bottom: 16, left: 0, right: 0 }, dpiScale: scale };
        for (const [layout, isLandscape] of [
          [computePlayerLayout(portrait), false],
          [computeDesktopPlayerLayout(landscape), true],
        ] as const) {
          const s = layout.uiScale;
          // O retrato desenha os controles com `transform: scale` (topo
          // recuado para o centro); a paisagem usa tamanhos já escalados.
          const visualTop = (top: number, box: number) => (isLandscape ? top : top + (box * (1 - s)) / 2);
          const metaHeight = isLandscape ? 36 : getPlayerMetaHeight(1);
          expect(Number.isFinite(layout.cover.size)).toBe(true);
          expect(layout.cover.size).toBeGreaterThan(0);
          expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft - 0.01);
          expect(layout.cover.x + layout.cover.size).toBeLessThanOrEqual(layout.width - layout.contentRight + 0.01);
          expect(layout.metaTop).toBeGreaterThanOrEqual(layout.cover.y + layout.cover.size - 0.01);
          expect(layout.metaTop + metaHeight * s).toBeLessThanOrEqual(layout.progressTop + 0.01);
          expect(layout.progressTop + PLAYER_SEEK_AREA_HEIGHT * s).toBeLessThanOrEqual(visualTop(layout.transportTop, PLAYER_TRANSPORT_HEIGHT) + 0.01);
          if (!isLandscape) {
            expect(visualTop(layout.transportTop, PLAYER_TRANSPORT_HEIGHT) + PLAYER_TRANSPORT_HEIGHT * s).toBeLessThanOrEqual(visualTop(layout.volumeTop, PLAYER_VOLUME_CONTROL_HEIGHT) + 0.01);
            expect(visualTop(layout.volumeTop, PLAYER_VOLUME_CONTROL_HEIGHT) + PLAYER_VOLUME_CONTROL_HEIGHT * s).toBeLessThanOrEqual(visualTop(layout.bottomActionsTop, PLAYER_BOTTOM_ACTIONS_HEIGHT) + 0.01);
          } else {
            expect(Math.abs(layout.cover.x + layout.cover.size / 2 - (layout.playerColumnLeft + layout.playerColumnWidth / 2))).toBeLessThan(1);
            expect(layout.bottomActionsTop).toBeGreaterThan(layout.cover.y);
          }
          expect(visualTop(layout.bottomActionsTop, PLAYER_BOTTOM_ACTIONS_HEIGHT) + PLAYER_BOTTOM_ACTIONS_HEIGHT * s).toBeLessThanOrEqual(layout.height - 16 + 0.01);
        }
      }
    }
  });

  it("does not disable Android font scaling and scrolls text-heavy overlays", () => {
    expect(lyricsSource).not.toContain("allowFontScaling={false}");
    expect(homeSource).toContain("<ScrollView style={[styles.actionSheetScroll, isLandscape && { flex: 1 }]}");
    expect(settingsSource).toContain("<ScrollView");
    expect(callbackSource).toContain("<ScrollView");
    expect(appSettingsSource).toContain("minWidth: 0, flexShrink: 1");
    expect(themeLabSource).toContain("<ScrollView");
    expect(fluidPreviewSource).toContain("flex: 1");
    expect(homeSource).toContain("PixelRatio.get()");
  });
});
