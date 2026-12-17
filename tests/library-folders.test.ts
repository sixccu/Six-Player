import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const app = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("playlists reais da biblioteca", () => {
  it("não cria uma pasta sintética chamada Minha playlist", () => {
    expect(app).not.toContain("createLibraryPlaylist");
    expect(app).not.toContain("Minha playlist");
    expect(app).not.toContain('id: "playlist"');
  });

  it("mantém a seção Playlists ligada aos grupos reais de faixas por artista", () => {
    expect(app).toContain("const albumGroups = new Map<string, Track[]>()");
    expect(app).toContain("visibleTracks.forEach((track)");
    expect(app).toContain("...albumFolders");
    expect(app).toContain('folder.id !== "all" && folder.id !== "favorites" && folder.id !== "trash"');
    expect(app).toContain(">Playlists</DpiScaledText>");
  });

  it("recalcula os grupos a partir das faixas visíveis após exclusões", () => {
    expect(app).toContain("const availableTracks = tracks.filter((track) => !trashIds.has(track.id))");
    expect(app).toContain("return filterTracksByQuery(availableTracks, searchQuery)");
    expect(app).toContain("}, [trashIds, tracks, searchQuery]);");
    expect(app).toContain("...albumFolders");
  });
});
