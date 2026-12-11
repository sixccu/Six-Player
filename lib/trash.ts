/**
 * Lixeira do Six Player.
 *
 * Toda faixa (ou pasta inteira) excluída vai para a pasta "Lixeira" ao lado de
 * "Favoritas" e é apagada de verdade depois de 30 dias. O app não mostra
 * contagem regressiva nem avisa o usuário sobre esse prazo.
 */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export type TrashedEntry<T> = { track: T; deletedAt: number };

export function createTrashedEntry<T>(track: T, now = Date.now()): TrashedEntry<T> {
  return { track, deletedAt: Number.isFinite(now) ? now : Date.now() };
}

export function createTrashedEntries<T>(tracks: readonly T[], now = Date.now()): TrashedEntry<T>[] {
  return tracks.map((track) => createTrashedEntry(track, now));
}

/** Separa o que ainda está dentro dos 30 dias do que já pode ser apagado. */
export function pruneTrash<T>(
  entries: readonly TrashedEntry<T>[],
  now = Date.now(),
  retentionMs = TRASH_RETENTION_MS,
): { kept: TrashedEntry<T>[]; expired: TrashedEntry<T>[] } {
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const safeRetention = Number.isFinite(retentionMs) && retentionMs > 0 ? retentionMs : TRASH_RETENTION_MS;
  const kept: TrashedEntry<T>[] = [];
  const expired: TrashedEntry<T>[] = [];
  for (const entry of entries) {
    const deletedAt = Number.isFinite(entry?.deletedAt) ? entry.deletedAt : safeNow;
    if (safeNow - deletedAt >= safeRetention) expired.push(entry);
    else kept.push({ track: entry.track, deletedAt });
  }
  return { kept, expired };
}

/** Aceita apenas o formato esperado vindo do AsyncStorage. */
export function parseStoredTrash<T>(value: unknown): TrashedEntry<T>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is TrashedEntry<T> =>
    Boolean(entry) && typeof entry === "object" && "track" in entry && "deletedAt" in entry
    && Number.isFinite((entry as TrashedEntry<T>).deletedAt));
}

export function getTrashedTrackIds<T extends { id: string }>(entries: readonly TrashedEntry<T>[]) {
  return entries.map((entry) => entry.track.id);
}

export function isTrackTrashed<T extends { id: string }>(entries: readonly TrashedEntry<T>[], trackId: string) {
  return entries.some((entry) => entry.track.id === trackId);
}
