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

  it("moves deleted tracks and folders to the trash instead of deleting them immediately", () => {
    expect(playerSource).toContain("function moveTracksToTrash(items: Track[])");
    expect(playerSource).toContain("function removeTrackFromLibrary(track: Track)");
    expect(playerSource).toContain("onPress={() => actionTrack && removeTrackFromLibrary(actionTrack)}");
    expect(playerSource).toContain("function removeFolderFromLibrary(folder: TrackFolder)");
    expect(playerSource).toContain("onPress={() => { if (actionFolder) removeFolderFromLibrary(actionFolder); }}");
    expect(playerSource).toContain("createTrashedEntry(track, now)");
    expect(playerSource).toContain('{ id: "trash", title: "Lixeira"');
    // O arquivo só sai do aparelho quando a Lixeira expira (30 dias), sem aviso.
    const expire = playerSource.indexOf("const { kept, expired } = pruneTrash<Track>(entries);");
    const deleteAssets = playerSource.indexOf("void MediaLibrary.deleteAssetsAsync(assetIds)", expire);
    expect(expire).toBeGreaterThan(-1);
    expect(deleteAssets).toBeGreaterThan(expire);
  });
});
