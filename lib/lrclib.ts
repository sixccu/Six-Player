import { buildLyricsResult, type LyricsResult, type LyricsTrack } from "./lyrics-model";

export const LRCLIB_API_BASE = "https://lrclib.net";
const LRCLIB_CLIENT_VERSION = "SixPlayer/1.1.0";
/** O LRCLIB exige um User-Agent identificável; o mesmo app também vai em Lrclib-Client. */
const LRCLIB_HEADERS: Record<string, string> = {
  Accept: "application/json",
  "User-Agent": `${LRCLIB_CLIENT_VERSION} (https://github.com/sixccu/Six-Player)`,
  "Lrclib-Client": LRCLIB_CLIENT_VERSION,
};
/** Tempo máximo de cada requisição ao LRCLIB. */
const REQUEST_TIMEOUT_MS = 12_000;
/** Intervalo mínimo entre duas chamadas, para respeitar o rate limit do serviço. */
const MIN_REQUEST_INTERVAL_MS = 1_000;
/** Diferença máxima de duração aceita ao escolher um resultado da busca. */
const SEARCH_DURATION_TOLERANCE_SECONDS = 5;
const DEFAULT_RATE_LIMIT_PAUSE_MS = 30_000;

type LrclibRecord = {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
};

/** Erro amigável do LRCLIB: a mensagem é exibida direto no player. */
export class LrclibError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = "LrclibError";
  }
}

// Fila sequencial: só uma requisição ao LRCLIB por vez, sempre com o intervalo mínimo.
let requestQueue: Promise<void> = Promise.resolve();
let lastRequestStartedAt = 0;
let rateLimitedUntil = 0;

/** Zera o estado da fila/cooldown (usado ao limpar o cache e nos testes). */
export function resetLrclibClientState() {
  requestQueue = Promise.resolve();
  lastRequestStartedAt = 0;
  rateLimitedUntil = 0;
}

function retryAfterMs(header: string | null) {
  if (!header) return DEFAULT_RATE_LIMIT_PAUSE_MS;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(1_000, seconds * 1000);
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(1_000, date - Date.now()) : DEFAULT_RATE_LIMIT_PAUSE_MS;
}

/** Duração em segundos inteiros, como o /api/get espera; null quando desconhecida. */
function durationSeconds(track: LyricsTrack) {
  const duration = track.duration;
  if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) return null;
  return Math.round(duration);
}

function normalizeMetadata(value: string | undefined) {
  const decomposed = (value ?? "").normalize("NFKC").normalize("NFD");
  // Ignora acentos latinos ("Coração" = "Coracao"), mas preserva marcas de
  // escrita que mudam letras em japonês, árabe e outros idiomas.
  const withoutLatinDiacritics = decomposed.replace(/(\p{Script=Latin})\p{M}+/gu, "$1");
  return withoutLatinDiacritics.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function stripDecorativeTitleTags(value: string) {
  return value
    .replace(/\s*[\[(]\s*(?:official(?:\s+(?:music\s+)?video|\s+audio)?|lyrics?(?:\s+(?:video|x\s+amv))?|lyric\s+video|amv|music\s+video|visualizer|hd|4k)\s*[\])]\s*$/iu, "")
    .replace(/\s*[-|–—]\s*(?:official\s+(?:music\s+)?video|official\s+audio|lyrics?(?:\s+video)?|lyric\s+video|music\s+video|visualizer)\s*$/iu, "")
    .trim();
}

function normalizeTitle(value: string | undefined) {
  const withoutDecorations = stripDecorativeTitleTags(value ?? "");
  const withoutVersion = withoutDecorations.replace(/\s*\((?:\s*(?:live|remaster(?:ed)?(?:\s+\d{4})?|remix|radio edit|album version|single version|acoustic|karaoke|instrumental|mono|stereo|explicit|clean)(?:\s+version)?\s*)\)\s*$/i, "");
  return normalizeMetadata(withoutVersion);
}

function searchTitleVariants(value: string) {
  const candidates = [value.trim(), stripDecorativeTitleTags(value)];
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = normalizeMetadata(candidate);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeArtist(value: string | undefined) {
  return normalizeMetadata((value ?? "").replace(/\s+(?:feat\.?|featuring|ft\.?)\s+.+$/i, ""));
}

function metadataMatchScore(record: LrclibRecord, track: LyricsTrack) {
  const wantedTitle = normalizeTitle(track.title);
  const foundTitle = normalizeTitle(record.trackName);
  const wantedArtist = normalizeArtist(track.artist);
  const foundArtist = normalizeArtist(record.artistName);
  if (!foundTitle || foundTitle !== wantedTitle) return -1;
  if (wantedArtist && (!foundArtist || (foundArtist !== wantedArtist && !foundArtist.startsWith(`${wantedArtist} `) && !wantedArtist.startsWith(`${foundArtist} `)))) return -1;
  const rawTitleExact = normalizeMetadata(record.trackName) === normalizeMetadata(track.title);
  return (rawTitleExact ? 4 : 3) + (foundArtist === wantedArtist && wantedArtist ? 2 : 0);
}

/**
 * GET no LRCLIB respeitando a fila e o intervalo mínimo.
 * Devolve null em 404 (faixa não encontrada); 429/5xx viram LrclibError e nunca cache negativo.
 */
async function requestLrclib<T>(url: string): Promise<T | null> {
  const previousRequest = requestQueue;
  let releaseQueue: (() => void) | undefined;
  requestQueue = new Promise<void>((resolve) => { releaseQueue = resolve; });
  await previousRequest;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    if (Date.now() < rateLimitedUntil) {
      const seconds = Math.ceil((rateLimitedUntil - Date.now()) / 1000);
      throw new LrclibError(`O LRCLIB pediu uma pausa nas consultas. Tente novamente em ${seconds} s.`, true);
    }
    const delay = MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestStartedAt);
    if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
    lastRequestStartedAt = Date.now();
    const response = await fetch(url, { method: "GET", headers: LRCLIB_HEADERS, signal: controller.signal });
    if (response.status === 404) return null;
    if (response.status === 429) {
      rateLimitedUntil = Date.now() + retryAfterMs(response.headers?.get?.("Retry-After") ?? null);
      throw new LrclibError("O LRCLIB limitou temporariamente as consultas. Tente novamente em instantes.", true);
    }
    if (response.status >= 500) {
      throw new LrclibError(`O LRCLIB respondeu com erro HTTP ${response.status}. Tente novamente em instantes.`, true);
    }
    if (!response.ok) throw new LrclibError(`O LRCLIB respondeu com erro HTTP ${response.status}.`);
    try {
      return await response.json() as T;
    } catch {
      throw new LrclibError("O LRCLIB retornou uma resposta ilegível. Tente novamente.", true);
    }
  } catch (error) {
    if (error instanceof LrclibError) throw error;
    if (controller.signal.aborted) {
      throw new LrclibError("O LRCLIB demorou demais para responder. Tente novamente.", true);
    }
    throw new LrclibError("Não foi possível conectar ao LRCLIB. Verifique sua conexão e tente novamente.", true);
  } finally {
    clearTimeout(timeout);
    releaseQueue?.();
  }
}

/** Busca exata em /api/get; null quando a faixa não existe ou não tem letra utilizável. */
async function lookupExact(track: LyricsTrack): Promise<LyricsResult | null> {
  const params = new URLSearchParams({ track_name: track.title.trim(), artist_name: track.artist.trim() });
  if (track.album?.trim()) params.set("album_name", track.album.trim());
  const duration = durationSeconds(track);
  if (duration !== null) params.set("duration", String(duration));
  const record = await requestLrclib<LrclibRecord>(`${LRCLIB_API_BASE}/api/get?${params.toString()}`);
  if (!record || typeof record !== "object") return null;
  if (metadataMatchScore(record, track) < 0) return null;
  return buildLyricsResult({ plainLyrics: record.plainLyrics ?? null, syncedLyrics: record.syncedLyrics ?? null });
}

/**
 * Seleciona primeiro título/artista compatíveis; entre identidades igualmente
 * exatas, prioriza letra sincronizada e a duração mais próxima.
 */
export function selectBestSearchResult(items: LrclibRecord[], track: LyricsTrack): LyricsResult | null {
  const duration = durationSeconds(track);
  const candidates = items.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const identityScore = metadataMatchScore(item, track);
    if (identityScore < 0) return [];
    const result = buildLyricsResult({ plainLyrics: item.plainLyrics ?? null, syncedLyrics: item.syncedLyrics ?? null });
    if (!result) return [];
    const candidateDuration = item.duration;
    const gap = duration !== null && typeof candidateDuration === "number" && Number.isFinite(candidateDuration)
      ? Math.abs(candidateDuration - duration)
      : null;
    if (gap !== null && gap > SEARCH_DURATION_TOLERANCE_SECONDS) return [];
    return [{ result, gap: gap ?? SEARCH_DURATION_TOLERANCE_SECONDS, identityScore }];
  });
  candidates.sort((a, b) => b.identityScore - a.identityScore || Number(b.result.synced) - Number(a.result.synced) || a.gap - b.gap);
  return candidates[0]?.result ?? null;
}

async function lookupSearch(track: LyricsTrack): Promise<LyricsResult | null> {
  for (const title of searchTitleVariants(track.title)) {
    const params = new URLSearchParams({ track_name: title });
    if (track.artist.trim()) params.set("artist_name", track.artist.trim());
    const items = await requestLrclib<unknown>(`${LRCLIB_API_BASE}/api/search?${params.toString()}`);
    if (!Array.isArray(items)) continue;
    const result = selectBestSearchResult(items as LrclibRecord[], { ...track, title });
    if (result) return result;
  }
  return null;
}

/**
 * Fluxo direto no LRCLIB: /api/get primeiro e, quando ele responde 404,
 * /api/search com escolha do melhor candidato. Erros de rede/429/5xx são
 * propagados como LrclibError para o chamador decidir (reserva/proxy ou erro amigável).
 */
export async function lookupLrclibLyrics(track: LyricsTrack): Promise<LyricsResult | null> {
  const title = track.title.trim();
  if (!title) return null;
  const normalizedTrack: LyricsTrack = { ...track, title, artist: track.artist?.trim() ?? "" };
  if (normalizedTrack.artist) {
    const exact = await lookupExact(normalizedTrack);
    if (exact) return exact;
  }
  return lookupSearch(normalizedTrack);
}
