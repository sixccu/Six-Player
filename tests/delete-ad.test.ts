import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const configSource = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");

describe("ad-free delete flow", () => {
  it("contains no AdMob integration or production identifiers", () => {
    expect(configSource).not.toMatch(/google-mobile-ads|admob|ca-app-pub/i);
    expect(playerSource).not.toMatch(/google-mobile-ads|admob|ca-app-pub|InterstitialAd|BannerAd/i);
  });

  it("deletes the track file from the device instead of only hiding it", () => {
    expect(playerSource).toContain("function moveTracksToTrash(items: Track[])");
    expect(playerSource).toContain("function removeTrackFromLibrary(track: Track)");
    expect(playerSource).toContain("onPress={() => actionTrack && removeTrackFromLibrary(actionTrack)}");
    expect(playerSource).toContain("function removeFolderFromLibrary(folder: TrackFolder)");
    expect(playerSource).toContain("onPress={() => { if (actionFolder) removeFolderFromLibrary(actionFolder); }}");
    // A exclusão agora apaga o arquivo de verdade (MediaStore + arquivo avulso).
    expect(playerSource).toContain("async function deleteTracksFromDevice(items: Track[])");
    expect(playerSource).toContain("await MediaLibrary.deleteAssetsAsync(assetIds);");
    expect(playerSource).toContain("void deleteTracksFromDevice(unique)");
    expect(playerSource).toContain("FileSystem.deleteAsync(track.uri, { idempotent: true })");
  });
});
