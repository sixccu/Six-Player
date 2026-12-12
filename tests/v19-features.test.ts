import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const nativePluginSource = readFileSync("plugins/with-six-native.cjs", "utf8");

describe("v19: desempenho da biblioteca e estabilidade das letras", () => {
  it("não pré-carrega capas da biblioteca inteira", () => {
    expect(playerSource).toContain("const COVER_URI_CACHE_LIMIT = 160");
    expect(playerSource).toContain("const coverUriLoads = new Map<string, Promise<string | undefined>>();");
    expect(playerSource).toContain("if (!visible || !sourceUri || resolvedUri) return;");
    expect(playerSource).toContain("onViewableItemsChanged={onPlaylistViewableItemsChanged}");
    expect(playerSource).not.toContain("preloadCoversInBackground");
    expect(nativePluginSource).toContain("maxDimension / sampleSize > 512");
    expect(nativePluginSource).toContain("CompressFormat.JPEG, 82");
  });

  it("suspende a cascata individual durante o fade de centralização", () => {
    expect(lyricsSource).toContain("motionEnabled?: boolean");
    expect(lyricsSource).toContain("if (!motionEnabled)");
    expect(lyricsSource).toContain("motionEnabled={!manualSettling}");
  });
});
