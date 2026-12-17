export type LibraryPlaylist<T> = {
  id: "playlist";
  title: string;
  subtitle: string;
  tracks: T[];
  icon: "playlist-play";
};

/** Playlist de biblioteca permanente: as faixas são sempre fornecidas pelo conjunto visível, nunca pela Lixeira. */
export function createLibraryPlaylist<T>(visibleTracks: T[]): LibraryPlaylist<T> {
  const count = visibleTracks.length;
  return {
    id: "playlist",
    title: "Minha playlist",
    subtitle: `${count} ${count === 1 ? "faixa" : "faixas"}`,
    tracks: visibleTracks,
    icon: "playlist-play",
  };
}
