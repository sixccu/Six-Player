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
} from "../lib/player-layout";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

// Phone from the bug report: 1080x2388 px at ~2.25 density.
const fullScreen = { width: 480, height: 1061, insets: { top: 28, bottom: 20, left: 0, right: 0 } };

function expectNoCollisions(layout: ReturnType<typeof computePlayerLayout>, bottomInset = 0) {
  const scale = layout.compactControlsScale;
  expect(layout.cover.y).toBeGreaterThanOrEqual(24);
  expect(layout.metaTop).toBeGreaterThan(layout.cover.y + layout.cover.size);
  expect(layout.utilityActionsTop).toBeGreaterThan(layout.cover.y + layout.cover.size);
  if (layout.metaTop > layout.utilityActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT) expect(layout.metaTop).toBeGreaterThan(layout.utilityActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT);
  else expect(layout.metaTop).toBeCloseTo(layout.cover.y + layout.cover.size + 8 * scale);
  expect(layout.progressTop).toBeGreaterThan(layout.metaTop);
  expect(layout.progressTop + (PLAYER_SEEK_AREA_HEIGHT + PLAYER_TRANSPORT_CLEARANCE) * scale).toBeLessThanOrEqual(layout.transportTop + 0.001);
  expect(layout.bottomActionsTop + PLAYER_MODE_BUTTONS_HEIGHT).toBeLessThanOrEqual(layout.height - 12);
  expect(layout.transportTop + PLAYER_TRANSPORT_HEIGHT * scale).toBeLessThanOrEqual(layout.height - bottomInset + 0.001);
  expect(PLAYER_BOTTOM_ACTIONS_HEIGHT).toBe(44);
  expect(layout.panelTop).toBeGreaterThan(layout.headerTop + 42);
}

describe("player layout", () => {
  it("keeps the cover fixed, places metadata beside the timeline, and reserves the bottom buttons without collisions", () => {
    const layout = computePlayerLayout(fullScreen);
    expect(layout.compressed).toBe(false);
    expect(layout.cover.y).toBeCloseTo(fullScreen.insets.top + (fullScreen.height - fullScreen.insets.top - fullScreen.insets.bottom) * 0.14);
    expect(layout.cover.size).toBeGreaterThan(layout.contentWidth * 0.9);
    expect(layout.cover.x + layout.cover.size / 2).toBeCloseTo(fullScreen.width / 2);
    expect(layout.utilityActionsTop).toBe(layout.cover.y + layout.cover.size + 16);
    expect(layout.metaTop).toBe(layout.utilityActionsTop + PLAYER_BOTTOM_ACTIONS_HEIGHT + 8);
    expect(layout.progressTop).toBe(layout.metaTop + PLAYER_META_HEIGHT + 10);
    expect(layout.progressTrackLeft).toBe(layout.contentLeft + 24);
    expect(layout.bottomActionsTop).toBe(fullScreen.height - fullScreen.insets.bottom - PLAYER_MODE_BUTTONS_HEIGHT - 12);
    expect(layout.transportTop).toBeCloseTo(fullScreen.insets.top + (fullScreen.height - fullScreen.insets.top - fullScreen.insets.bottom) * 0.8);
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
      expect(layout.cover.size).toBeGreaterThanOrEqual(64);
      expect(layout.cover.x).toBeGreaterThanOrEqual(layout.contentLeft - 0.001);
      expectNoCollisions(layout, window.insets.bottom);
    }
  });

  it("reflows controls in a short portrait window without changing cover geometry", () => {
    const compact = computePlayerLayout({ width: 360, height: 400, insets: { top: 24, bottom: 16, left: 0, right: 0 } });
    expect(compact.cover.x).toBe(148);
    expect(compact.cover.y).toBeCloseTo(74.4);
    expect(compact.cover.size).toBe(64);
    expect(compact.metaTop).toBeCloseTo(compact.cover.y + compact.cover.size + 8 * compact.compactControlsScale);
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
    expect(layout.metaTop).toBeGreaterThan(layout.cover.y + layout.cover.size);
    expect(layout.progressTop).toBeGreaterThanOrEqual(layout.metaTop + 34);
    expect(layout.utilityActionsTop).toBeCloseTo(layout.progressTop + 12);
    expect(layout.progressTrackLeft).toBeGreaterThanOrEqual(layout.contentLeft);
    expect(layout.progressTrackLeft).toBe(layout.cover.x);
    expect(layout.progressTrackLeft + layout.cover.size).toBeLessThanOrEqual(controlsRight);
    expect(layout.progressTrackLeft).toBeLessThan(controlsRight);
    expect(layout.panelLeft).toBeGreaterThan(controlsRight);
    expect(layout.panelLeft).toBeLessThan(layout.width - layout.contentRight);
    expect(layout.progressTop + (PLAYER_SEEK_AREA_HEIGHT + PLAYER_TRANSPORT_CLEARANCE) * layout.compactControlsScale).toBeLessThanOrEqual(layout.transportTop + 0.001);
    expect(layout.transportTop + PLAYER_TRANSPORT_HEIGHT * layout.compactControlsScale).toBeLessThanOrEqual(layout.height - 20 + 0.001);
    expect(layout.headerHeight).toBeGreaterThanOrEqual(72);
    expect(layout.panelTop).toBeGreaterThan(layout.headerTop + layout.headerHeight);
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
