import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ambientSource = readFileSync("components/ambient-lights.tsx", "utf8");
const backgroundSource = readFileSync("components/player-fluid-background.tsx", "utf8");
const fieldSource = readFileSync("components/fluid-color-field.tsx", "utf8");
const paletteSource = readFileSync("lib/fluid-palette.ts", "utf8");
const shapeSource = readFileSync("lib/fluid-shape.ts", "utf8");
const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");

describe("player visual motion", () => {
  it("keeps exactly two ambient lights outside the expanded player", () => {
    expect(ambientSource).toContain("styles.ambientOne");
    expect(ambientSource).toContain("styles.ambientTwo");
    expect(ambientSource).not.toContain("styles.ambientThree");
  });

  it("draws an animated fluid field instead of a static linear gradient", () => {
    expect(backgroundSource).toContain("FluidColorField");
    expect(fieldSource).toContain("FluidBlob");
    expect(fieldSource).toContain("RadialGradient");
    expect(fieldSource).toContain("buildFluidBlobs");
    expect(fieldSource).toContain("Animated.loop");
    expect(fieldSource).toContain("useNativeDriver: true");
    expect(fieldSource).toContain("translateX");
    expect(fieldSource).toContain("translateY");
    expect(fieldSource).toContain("scaleX");
    expect(fieldSource).toContain("scaleY");
    expect(fieldSource).toContain("rotate");
    expect(fieldSource).toContain("reduceMotion");
    expect(fieldSource).toContain("isPlaying");
    expect(fieldSource).not.toContain("LinearGradient");
    expect(fieldSource).not.toContain("borderRadius");
    expect(paletteSource).toContain("buildFluidPalette");
    expect(paletteSource).toContain("buildFluidBaseColor");
    expect(paletteSource).toContain("buildFluidBlobs");
    expect(paletteSource).toContain("HUE_OFFSETS");
    expect(paletteSource).toContain("dominantColor");
    expect(shapeSource).toContain("organicCorePath");
    expect(shapeSource).toContain("closedCurvePath");
    expect(backgroundSource).toContain("previousLayer");
    expect(backgroundSource).toContain("previousOpacity");
    expect(backgroundSource).toContain("Animated.timing");
    expect(backgroundSource).toContain("reduceMotion");
    expect(backgroundSource).toContain("OVERSCAN_X");
    expect(backgroundSource).toContain("OVERSCAN_Y");
    expect(backgroundSource).toContain("coverWash");
    expect(backgroundSource).toContain("Image");
    expect(backgroundSource).toContain("blurRadius={useGpuCoverBlur ? 0 : COVER_BLUR_RADIUS}");
    expect(backgroundSource).toContain("const COVER_BLUR_RADIUS = 100");
    expect(backgroundSource).toContain("const useGpuCoverBlur = Platform.OS === \"android\"");
    expect(backgroundSource).toContain("filter: [{ blur: 32 }]");
    expect(backgroundSource).toContain('resizeMethod="resize"');
    expect(backgroundSource).toContain('palette={layer.palette.slice(0, 4)}');
    expect(backgroundSource).toContain('quality="medium"');
    expect(backgroundSource).toContain("baseOpacity={0.18}");
    expect(backgroundSource).toContain("function SpicyCoverMotion");
    expect(backgroundSource).toContain("Animated.loop(Animated.timing(angle");
    expect(backgroundSource).toContain("const baseDurations = [100_531, 50_265, 25_133, 33_510]");
    expect(backgroundSource).toContain("borderRadius: circle.size / 2");
    expect(backgroundSource).not.toContain("makeArtworkMasses");
    expect(fieldSource).toContain('quality === "low" ? 3 : quality === "medium" ? 4 : 6');
    expect(fieldSource).toContain("quality?: \"high\" | \"medium\" | \"low\"");
    expect(playerSource).toContain("PlayerFluidBackground");
    expect(playerSource).toContain("coverImage={activeCover}");
    expect(playerSource).toContain("sourceTransitionQueueRef");
    expect(playerSource).toContain("onRequestClose={closePlayerFromSystemBack}");
    expect(playerSource).toContain("const closePlayerFromSystemBack = useCallback(() => {");
    expect(playerSource).toContain("finishPlayerClose();");
    expect(playerSource).toContain("buildFluidPalette");
    expect(playerSource).toContain("buildFluidBaseColor");
    expect(playerSource).not.toContain("PlayerGradientBackground");
    expect(playerSource).toContain("min: 0.65, max: 1.5");
    expect(playerSource).not.toContain("styles.speedSliderThumb");
  });

  it("uses custom Apple Music transport icons with press feedback", () => {
    expect(playerSource).toContain("function AppleTransportIcon");
    expect(playerSource).toContain("function AppleTransportButton");
    expect(playerSource).toContain("onPressIn={() => animate(0.88)}");
    expect(playerSource).toContain('type="previous"');
    expect(playerSource).toContain('type="next"');
    expect(playerSource).toContain('type={status?.playing ? "pause" : "play"}');
  });

  it("keeps the options sheet fully square so no corners leak at the edges", () => {
    expect(playerSource).toContain("borderRadius: 0");
    expect(playerSource).toContain('overflow: "hidden"');
  });

  it("keeps the two initial ambient lights unchanged", () => {
    expect(ambientSource).toContain("width: 420");
    expect(ambientSource).toContain("width: 390");
    expect(ambientSource).toContain("duration: 18000");
    expect(ambientSource).toContain("translateY");
  });

  it("uses the compact player layout in split-screen height", () => {
    expect(playerSource).toContain("windowWidth < 520 || windowHeight < 760");
    expect(playerSource).toContain("const isLandscape = windowWidth > windowHeight");
    expect(playerSource).toContain("styles.playerScreenLandscape");
    expect(playerSource).toContain("styles.playerColumnLandscape");
    expect(playerSource).toContain("playerVerticalBudget");
    expect(playerSource).toContain("Math.min(windowHeight * 0.42, playerVerticalBudget)");
  });

  it("reveals synchronized lyrics with an animated cover lift", () => {
    expect(playerSource).toContain("loadLyricsForTrack");
    expect(playerSource).toContain("coverTranslateY");
    expect(playerSource).toContain("coverTranslateX");
    expect(playerSource).toContain("lyricsCoverScale");
    expect(playerSource).toContain("const lyricsProgressTop");
    expect(playerSource).toContain('overflow: "hidden", zIndex: 2');
    expect(playerSource).not.toContain('backgroundColor: "rgba(0,0,0,0.18)"');
    expect(playerSource).toContain('onPress={() => setShowLyrics((visible) => !visible)}');
    expect(playerSource).toContain('accessibilityLabel={showLyrics ? "Fechar letras" : "Abrir letras"}');
    expect(lyricsSource).toContain("getActiveLyricIndex");
    expect(lyricsSource).toContain("compactLineButton");
    expect(lyricsSource).toContain('source === "local"');
  });
});
