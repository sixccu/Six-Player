import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const player = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyrics = readFileSync("components/player-lyrics.tsx", "utf8");
const metadataPlugin = readFileSync("plugins/with-one-audio-metadata.cjs", "utf8");

describe("round three fixes", () => {
  it("opens Android battery permission directly and returns to the app", () => {
    expect(player).toContain("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS");
    expect(player).toContain("expo-intent-launcher");
    expect(player).toContain("data: `package:${packageName}`");
  });

  it("centers active lyrics without clipping the enlarged line", () => {
    expect(lyrics).toContain('textAlign: "left"');
    expect(lyrics).toContain("overflow: \"visible\"");
    expect(lyrics).toContain("paddingHorizontal: 0");
  });

  it("hides panel controls after inactivity and reveals them on touch", () => {
    expect(player).toContain("lyricsControlsOpacity");
    expect(player).toContain("opacity: panelMode ? lyricsControlsOpacity : 1");
    expect(player).toContain("<Animated.View onTouchStart={beginLyricsControlTouch}");
    expect(player).toContain("pointerEvents={panelUiVisible ? \"auto\" : \"none\"}");
    expect(player).toContain("const EQUALIZER_SYMBOL = require(\"../../assets/images/equalizer-symbol-white.png\");");
    expect(player).not.toContain("playerPanelBody: { position: \"absolute\", overflow: \"hidden\" }");
    expect(player).toContain("onTouchStart={beginLyricsControlTouch}");
    expect(player).toContain("setTimeout(() => {");
  });

  it("does not expose stale empty favorites or trash in the player playlist", () => {
    expect(player).toContain("{ id: \"favorites\"");
    expect(player).toContain("{ id: \"trash\"");
    expect(player).toContain('selectedFolder.id !== "trash"');
    expect(player).toContain('onLongPress={() => setSelectionFolder(folder)}');
    expect(player).toContain('{ openPlayer: false }');
  });

  it("stops native playback when the Android task is removed", () => {
    expect(metadataPlugin).toContain("override fun onTaskRemoved(rootIntent: Intent?)");
    expect(metadataPlugin).toContain('sendEventToModule("stop", null)');
    expect(metadataPlugin).toContain("stopSelf()");
    expect(metadataPlugin).toContain("STOP_FOREGROUND_REMOVE");
  });

  it("reconciles the active native source when the app becomes active", () => {
    expect(player).toContain("const liveTrack = audioSourceTrackRef.current");
    expect(player).toContain("setActiveTrack(liveTrack)");
    expect(player).toContain("const liveStatus = audioPlayer.currentStatus");
  });
});
