import { describe, expect, it } from "vitest";
import { computePlayerLayout, resolveUiScale } from "../lib/player-layout";

const RAW_WIDTH = 1080;
const RAW_HEIGHT = 2400;
const insets = { top: 96, bottom: 48, left: 0, right: 0 };

function layoutAt(density: number) {
  return computePlayerLayout({
    width: RAW_WIDTH / density,
    height: RAW_HEIGHT / density,
    insets: {
      top: insets.top / density,
      bottom: insets.bottom / density,
      left: 0,
      right: 0,
    },
    dpiScale: resolveUiScale(RAW_WIDTH, RAW_HEIGHT, density),
    density,
  });
}

describe("capa do player em DPI alta", () => {
  it("mantém o mesmo tamanho físico de 480 dpi a 700 dpi", () => {
    const reference = layoutAt(3.125).cover.size * 3.125; // 500 dpi
    expect(reference).toBeGreaterThan(RAW_WIDTH * 0.8);
    for (const density of [3.0, 3.3, 3.5, 3.75, 3.9, 4.0, 4.375]) {
      const physical = layoutAt(density).cover.size * density;
      expect(Math.abs(physical - reference)).toBeLessThan(6); // arredondamento para dp inteiro
    }
  });

  it("não entra em modo compacto só porque a DPI subiu", () => {
    expect(layoutAt(3.125).compactControlsScale).toBe(1);
    for (const density of [3.125, 3.75, 4.375]) {
      const layout = layoutAt(density);
      expect(layout.cover.y + layout.cover.size).toBeLessThan(layout.progressTop);
      expect(layout.metaTop).toBeGreaterThanOrEqual(layout.cover.y + layout.cover.size);
    }
  });
});
