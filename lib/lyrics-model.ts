import { parseLrc, parsePlainLyrics, type LyricsLine } from "./lyrics-parser";

/** Metadados mínimos usados para localizar a letra de uma faixa. */
export type LyricsTrack = { title: string; artist: string; album?: string; duration?: number };

/** Formato público de letras consumido pelo player. */
export type LyricsResult = {
  lines: LyricsLine[];
  /** Letra simples devolvida pelo LRCLIB, mantida mesmo quando a versão sincronizada é exibida. */
  plainText: string;
  /** LRC original, com timestamps, quando o LRCLIB tem versão sincronizada. */
  syncedText: string | null;
  synced: boolean;
  provider: "LRCLIB";
};

/** Valida um resultado vindo do LRCLIB, do cache ou do proxy antes de entregá-lo à interface. */
export function isLyricsResult(value: unknown): value is LyricsResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<LyricsResult>;
  return result.provider === "LRCLIB" && typeof result.synced === "boolean" && typeof result.plainText === "string"
    && (result.syncedText === null || typeof result.syncedText === "string")
    && Array.isArray(result.lines) && result.lines.length > 0
    && result.lines.every((line) => typeof line?.time === "number" && typeof line?.text === "string"
      && (line.words === undefined || Array.isArray(line.words) && line.words.every((word) => Number.isFinite(word?.time) && typeof word?.text === "string")));
}

/** Monta o resultado a partir dos textos crus do LRCLIB; devolve null quando não há letra utilizável. */
export function buildLyricsResult(texts: { plainLyrics?: string | null; syncedLyrics?: string | null }): LyricsResult | null {
  const plainText = texts.plainLyrics?.trim() ?? "";
  const syncedText = texts.syncedLyrics?.trim() ?? "";
  const syncedLines = syncedText ? parseLrc(syncedText) : [];
  const plainLines = plainText ? parsePlainLyrics(plainText) : [];
  const lines = syncedLines.length > 0 ? syncedLines : plainLines;
  if (lines.length === 0) return null;
  return {
    lines,
    plainText,
    syncedText: syncedLines.length > 0 ? syncedText : null,
    synced: syncedLines.length > 0,
    provider: "LRCLIB",
  };
}

/** Refaz o parse do LRC guardado para reconstruir os tempos de palavra do Enhanced LRC. */
export function reparseSyncedText(result: LyricsResult): LyricsResult {
  if (!result.synced || !result.syncedText) return result;
  const lines = parseLrc(result.syncedText);
  return lines.length > 0 ? { ...result, lines } : result;
}
