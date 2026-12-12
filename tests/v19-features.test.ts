import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const nativePluginSource = readFileSync("plugins/with-six-native.cjs", "utf8");

describe("v19: desempenho da biblioteca e estabilidade das letras", () => {
  it("não pré-carrega capas da biblioteca inteira", () => {
    expect(playerSource).not.toContain("preloadCoversRef.current(enrichedTracks)");
    expect(playerSource).toContain("const coverPromise = track.coverUri ? Promise.resolve(track.coverUri) : readEmbeddedCover(uri)");
    expect(nativePluginSource).toContain("maxDimension / sampleSize > 512");
    expect(nativePluginSource).toContain("CompressFormat.JPEG, 82");
  });

  it("suspende a cascata individual durante o fade de centralização", () => {
    expect(lyricsSource).toContain("motionEnabled?: boolean");
    expect(lyricsSource).toContain("if (!motionEnabled)");
    expect(lyricsSource).toContain("motionEnabled={!manualSettling}");
  });
});
