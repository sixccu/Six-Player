import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LrclibError, lookupLrclibLyrics, resetLrclibClientState, selectBestSearchResult } from "../lib/lrclib";

function response(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
  } as unknown as Response;
}

function requestedUrl(input: RequestInfo | URL) {
  return new URL(String(input));
}

const yellow = { title: "Yellow", artist: "Coldplay", album: "Parachutes", duration: 266.7 };

describe("cliente direto do LRCLIB", () => {
  beforeEach(() => {
    resetLrclibClientState();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("consulta /api/get com metadados, duração inteira e cabeçalhos exigidos pelo serviço", async () => {
    const fetchMock = vi.fn(async () => response(200, {
      trackName: "Yellow",
      artistName: "Coldplay",
      duration: 267,
      plainLyrics: "Look at the stars",
      syncedLyrics: "[00:01.00]Look at the stars\n[00:04.00]Look how they shine for you",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await lookupLrclibLyrics(yellow);

    expect(result?.synced).toBe(true);
    expect(result?.plainText).toBe("Look at the stars");
    expect(result?.lines[0]).toEqual({ time: 1, text: "Look at the stars." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0] as unknown as [RequestInfo | URL, RequestInit];
    const url = requestedUrl(input);
    expect(url.origin).toBe("https://lrclib.net");
    expect(url.pathname).toBe("/api/get");
    expect(url.searchParams.get("track_name")).toBe("Yellow");
    expect(url.searchParams.get("artist_name")).toBe("Coldplay");
    expect(url.searchParams.get("album_name")).toBe("Parachutes");
    expect(url.searchParams.get("duration")).toBe("267");
    const headers = new Headers(init.headers);
    expect(headers.get("User-Agent")).toBe("SixPlayer/1.1.0 (https://github.com/sixccu/Six-Player)");
    expect(headers.get("Lrclib-Client")).toBe("SixPlayer/1.1.0");
    expect(headers.get("Accept")).toBe("application/json");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("cai para /api/search no 404 e prefere identidade exata antes de sincronização", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (requestedUrl(input).pathname === "/api/get") return response(404, { code: 404, name: "TrackNotFound" });
      return response(200, [
        { trackName: "Yellow", artistName: "Coldplay", duration: 267, plainLyrics: "Só a letra simples", syncedLyrics: null },
        { trackName: "Yellow (Live)", artistName: "Coldplay", duration: 269, plainLyrics: "Ao vivo", syncedLyrics: "[00:02.00]Ao vivo" },
        { trackName: "Yellow (Remix)", artistName: "Coldplay", duration: 420, plainLyrics: "Remix", syncedLyrics: "[00:02.00]Remix" },
      ]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await lookupLrclibLyrics(yellow);

    expect(result?.synced).toBe(false);
    expect(result?.plainText).toBe("Só a letra simples");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const searchUrl = requestedUrl(fetchMock.mock.calls[1]?.[0] as RequestInfo | URL);
    expect(searchUrl.pathname).toBe("/api/search");
    expect(searchUrl.searchParams.get("track_name")).toBe("Yellow");
    expect(searchUrl.searchParams.get("artist_name")).toBe("Coldplay");
  });

  it("descarta candidatos da busca com duração fora da tolerância de ~5 s", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (requestedUrl(input).pathname === "/api/get") return response(404, {});
      return response(200, [
        { trackName: "Yellow", artistName: "Coldplay", duration: 240, syncedLyrics: "[00:01.00]Versão errada" },
      ]);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(lookupLrclibLyrics(yellow)).resolves.toBeNull();
  });

  it("devolve null quando nem a busca encontra a faixa", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => (
      requestedUrl(input).pathname === "/api/get" ? response(404, {}) : response(200, [])
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(lookupLrclibLyrics(yellow)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("trata 429 como erro amigável e respeita o Retry-After sem tentar a busca", async () => {
    const fetchMock = vi.fn(async () => response(429, {}, { "Retry-After": "30" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(lookupLrclibLyrics(yellow)).rejects.toThrow(/limitou temporariamente as consultas/);
    await expect(lookupLrclibLyrics(yellow)).rejects.toThrow(/pediu uma pausa nas consultas/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("trata 5xx como erro amigável e retentável", async () => {
    const fetchMock = vi.fn(async () => response(503, {}));
    vi.stubGlobal("fetch", fetchMock);

    const error = await lookupLrclibLyrics(yellow).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LrclibError);
    expect((error as Error).message).toContain("HTTP 503");
    expect((error as LrclibError).retryable).toBe(true);
  });

  it("envia uma requisição por vez, com pelo menos 1 s entre chamadas", async () => {
    const startedAt: number[] = [];
    let active = 0;
    let maxActive = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      startedAt.push(Date.now());
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      active -= 1;
      const url = requestedUrl(input);
      return response(200, { trackName: url.searchParams.get("track_name"), artistName: "Artista", syncedLyrics: "[00:01.00]Fila" });
    });
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      lookupLrclibLyrics({ title: "Uma", artist: "Artista" }),
      lookupLrclibLyrics({ title: "Duas", artist: "Artista" }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(maxActive).toBe(1);
    expect(startedAt[1] - startedAt[0]).toBeGreaterThanOrEqual(950);
  }, 15_000);

  it("escolhe letra simples exata quando não há candidato sincronizado", () => {
    const result = selectBestSearchResult([
      { trackName: "Yellow", artistName: "Coldplay", duration: 300, plainLyrics: "Longe", syncedLyrics: null },
      { trackName: "Yellow", artistName: "Coldplay", duration: 267, plainLyrics: "Exata", syncedLyrics: null },
    ], yellow);

    expect(result?.synced).toBe(false);
    expect(result?.plainText).toBe("Exata");
  });

  it("ignora uma letra de outra banda mesmo quando o título é idêntico", () => {
    const result = selectBestSearchResult([
      { trackName: "Yellow", artistName: "The Beatles", duration: 267, syncedLyrics: "[00:01.00]Falsa" },
      { trackName: "Yellow", artistName: "Coldplay", duration: 267, plainLyrics: "Correta" },
    ], yellow);
    expect(result?.plainText).toBe("Correta");
  });

  it("normaliza acentos e pontuação ao comparar metadados", () => {
    const result = selectBestSearchResult([
      { trackName: "Coração, de Ouro!", artistName: "João & Maria", duration: 180, plainLyrics: "Letra correta" },
    ], { title: "Coracao de Ouro", artist: "Joao Maria", duration: 180 });
    expect(result?.plainText).toBe("Letra correta");
  });

  it("aceita sufixos comuns de versão sem casar títulos apenas por prefixo", () => {
    const result = selectBestSearchResult([
      { trackName: "Hate (Remastered 2019)", artistName: "ThxSoMch", duration: 198, plainLyrics: "Versão compatível" },
      { trackName: "Hate You", artistName: "ThxSoMch", duration: 198, plainLyrics: "Título diferente" },
    ], { title: "Hate", artist: "ThxSoMch", duration: 198 });
    expect(result?.plainText).toBe("Versão compatível");
  });

  it("normaliza artista com crédito feat. ao comparar a faixa principal", () => {
    const result = selectBestSearchResult([
      { trackName: "Hate", artistName: "ThxSoMch feat. Artist X", duration: 198, plainLyrics: "Letra encontrada" },
    ], { title: "Hate", artist: "ThxSoMch", duration: 198 });
    expect(result?.plainText).toBe("Letra encontrada");
  });

  it("preserva título e artista em japonês e ainda recusa artista diferente", () => {
    const result = selectBestSearchResult([
      { trackName: "夜に駆ける", artistName: "Outro Artista", duration: 261, plainLyrics: "Letra incorreta" },
      { trackName: "夜に駆ける", artistName: "YOASOBI", duration: 261, plainLyrics: "Letra correta" },
    ], { title: "夜に駆ける", artist: "YOASOBI", duration: 261 });
    expect(result?.plainText).toBe("Letra correta");
  });

  it("tenta a busca com título limpo de tags de vídeo sem mudar a faixa exibida", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = requestedUrl(input);
      if (url.pathname === "/api/get") return response(404, {});
      if (url.searchParams.get("track_name")?.includes("Official Music Video")) return response(200, []);
      return response(200, [{ trackName: "Música", artistName: "Artista", duration: 180, plainLyrics: "Letra achada" }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await lookupLrclibLyrics({ title: "Música [Official Music Video]", artist: "Artista", duration: 180 });

    expect(result?.plainText).toBe("Letra achada");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestedUrl(fetchMock.mock.calls[1]?.[0] as RequestInfo | URL).searchParams.get("track_name")).toBe("Música [Official Music Video]");
    expect(requestedUrl(fetchMock.mock.calls[2]?.[0] as RequestInfo | URL).searchParams.get("track_name")).toBe("Música");
  }, 15_000);
});
