import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ambientSource = readFileSync("components/ambient-lights.tsx", "utf8");
const gradientSource = readFileSync("components/player-gradient-background.tsx", "utf8");
const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("player visual motion", () => {
  it("keeps exactly two ambient lights outside the expanded player", () => {
    expect(ambientSource).toContain("styles.ambientOne");
    expect(ambientSource).toContain("styles.ambientTwo");
    expect(ambientSource).not.toContain("styles.ambientThree");
  });

  it("keeps the reference blurred-cover visual with stronger motion", () => {
    expect(gradientSource).toContain("Animated.Image");
    expect(gradientSource).toContain("blurRadius={54}");
    expect(gradientSource).toContain("FluidRegion");
    expect(gradientSource).toContain("phaseA");
    expect(gradientSource).toContain("phaseB");
    expect(gradientSource).toContain("phaseC");
    expect(gradientSource).toContain("makeMotion(phaseA, 14500");
    expect(gradientSource).toContain("makeMotion(phaseB, 17100");
    expect(gradientSource).toContain("makeMotion(phaseC, 21300");
    expect(gradientSource).toContain("Animated.sequence");
    expect(gradientSource).toContain("rotate");
    expect(gradientSource).toContain("scaleX");
    expect(gradientSource).toContain("scaleY");
    expect(gradientSource).toContain("reduceMotion");
    expect(gradientSource).toContain("previousImage");
    expect(gradientSource).toContain("oldOpacity");
    expect(gradientSource).toContain("Animated.loop");
    expect(gradientSource).toContain("isPlaying");
    expect(gradientSource).toContain("if (reduceMotion || !isPlaying) return");
    expect(gradientSource).toContain("widthRatio");
    expect(gradientSource).toContain("heightRatio");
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
});
