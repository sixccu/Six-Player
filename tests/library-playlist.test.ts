import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createLibraryPlaylist } from "../lib/library-playlist";

describe("playlist principal da biblioteca", () => {
  it("mantém a mesma coleção depois de excluir músicas e exibe só as faixas visíveis restantes", () => {
    const before = [
      { id: "a", artist: "Artista A" },
      { id: "b", artist: "Artista B" },
    ];
    const afterDeletingOne = before.filter((track) => track.id !== "a");
    const beforePlaylist = createLibraryPlaylist(before);
    const afterPlaylist = createLibraryPlaylist(afterDeletingOne);

    expect(afterPlaylist.id).toBe(beforePlaylist.id);
    expect(afterPlaylist.title).toBe("Minha playlist");
    expect(afterPlaylist.tracks).toEqual([{ id: "b", artist: "Artista B" }]);
    expect(afterPlaylist.subtitle).toBe("1 faixa");
  });

  it("continua sendo uma coleção definida quando o filtro temporário ou a biblioteca fica vazia", () => {
    const emptyPlaylist = createLibraryPlaylist([]);
    expect(emptyPlaylist.id).toBe("playlist");
    expect(emptyPlaylist.tracks).toEqual([]);
    expect(emptyPlaylist.subtitle).toBe("0 faixas");
  });

  it("é montada a partir das faixas visíveis, não das entradas da Lixeira", () => {
    const app = readFileSync("app/(tabs)/index.tsx", "utf8");
    expect(app).toContain("createLibraryPlaylist(visibleTracks)");
    expect(app).toContain('folder.id === "playlist"');
  });
});
