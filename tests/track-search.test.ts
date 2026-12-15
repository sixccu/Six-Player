import { describe, expect, it } from "vitest";
import { filterTracksByQuery } from "../lib/track-search";

describe("busca local de músicas", () => {
  const tracks = [
    { id: "1", title: "Café da Manhã", artist: "Artista Árvore" },
    { id: "2", title: "Noite", artist: "Banda Azul" },
  ];

  it("filtra em tempo real por título ou artista sem diferenciar maiúsculas e acentos", () => {
    expect(filterTracksByQuery(tracks, "cafe").map((track) => track.id)).toEqual(["1"]);
    expect(filterTracksByQuery(tracks, "arvore").map((track) => track.id)).toEqual(["1"]);
    expect(filterTracksByQuery(tracks, "BANDA AZUL").map((track) => track.id)).toEqual(["2"]);
  });

  it("retorna a biblioteca inteira quando a consulta está vazia ou contém apenas espaços", () => {
    expect(filterTracksByQuery(tracks, "")).toBe(tracks);
    expect(filterTracksByQuery(tracks, "   ")).toBe(tracks);
  });

  it("retorna lista vazia quando não há correspondência", () => {
    expect(filterTracksByQuery(tracks, "inexistente")).toEqual([]);
  });
});
