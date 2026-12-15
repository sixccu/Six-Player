export type SearchableTrack = { title: string; artist: string };

export function normalizeTrackSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim().replace(/\s+/g, " ");
}

export function filterTracksByQuery<T extends SearchableTrack>(tracks: T[], query: string) {
  const normalizedQuery = normalizeTrackSearch(query);
  if (!normalizedQuery) return tracks;
  return tracks.filter((track) => normalizeTrackSearch(`${track.title} ${track.artist}`).includes(normalizedQuery));
}
