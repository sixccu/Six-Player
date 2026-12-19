import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deleteMediaLibraryAssets } from "../lib/media-library-deletion";
const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const configSource = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");

describe("delete flow and rewarded wallpaper access", () => {
  it("configures the production AdMob app and rewarded wallpaper unit", () => {
    expect(configSource).toContain('"react-native-google-mobile-ads"');
    expect(configSource).toContain("ca-app-pub-7332861745212892~7854295359");
    expect(playerSource).toContain("showRewardedWallpaperAd");
    expect(playerSource).toContain("Assista ao anúncio para continuar");
  });

  it("requires the reward before opening the wallpaper picker", () => {
    expect(playerSource).toContain("const rewarded = await showRewardedWallpaperAd();");
    expect(playerSource).toContain("if (!rewarded)");
    expect(playerSource).toContain('mediaTypes: ["images"]');
  });

  it("requires explicit confirmation before permanently deleting a selected track", () => {
    expect(playerSource).toContain("function moveTracksToTrash(items: Track[])");
    expect(playerSource).toContain("function removeTrackFromLibrary(track: Track)");
    expect(playerSource).toContain("onPress={() => actionTrack && removeTrackFromLibrary(actionTrack)}");
    expect(playerSource).toContain("function removeFolderFromLibrary(folder: TrackFolder)");
    expect(playerSource).toContain("onPress={() => { if (actionFolder) removeFolderFromLibrary(actionFolder); }}");
    expect(playerSource).toContain("function trashSelection(trackIds: string[])");
    expect(playerSource).toContain("onDeleteFolder={trashSelection}");
    expect(playerSource).toContain('"Excluir músicas do dispositivo?"');
    expect(playerSource).toContain('"Excluir arquivos"');
    expect(playerSource).toContain("if (failedTracks.length) moveTracksToTrash(failedTracks)");
    expect(playerSource).toContain("createTrashedEntry(track, now)");
    expect(playerSource).toContain('{ id: "trash", title: "Lixeira"');
    expect(playerSource).toContain('"Excluir música do dispositivo?"');
    expect(playerSource).toContain('MediaLibrary.deleteAssetsAsync([id])');
    expect(playerSource).toContain("result.deletedIds.length !== 1");
    expect(playerSource).toContain("Música não excluída");
    expect(playerSource).toContain("setTrash(entries)");
  });

  it("waits for confirmed native deletion and retains failed assets for retry", async () => {
    const calls: string[] = [];
    const result = await deleteMediaLibraryAssets(["a", "b", "a", "", "c"], async (id) => {
      calls.push(id);
      if (id === "b") throw new Error("permission denied or consent canceled");
      return id === "a";
    });
    expect(calls).toEqual(["a", "b", "c"]);
    expect(result).toEqual({ deletedIds: ["a"], failedIds: ["b", "c"] });
  });

  it("does not remove trash records automatically on launch", () => {
    expect(playerSource).toContain("Não apagar arquivos externos automaticamente ao abrir o app");
    expect(playerSource).not.toContain("void MediaLibrary.deleteAssetsAsync(assetIds)");
  });
});
