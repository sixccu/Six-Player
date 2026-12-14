function cleanTrackTitle(value: string) {
  return value
    .trim()
    .replace(/\s*\.(?:mp3|wav|flac|m4a|aac|ogg|opus)$/i, "")
    .trim();
}

/**
 * Prefer the visible audio filename for the displayed title; embedded titles
 * often contain re-upload/edit suffixes that do not match the local file name.
 * Embedded artist tags remain preferred, with "Artist - Title" filename
 * parsing as a useful fallback.
 */
export function parseTrackMetadata(filename: string, metadataArtist?: string, _metadataTitle?: string) {
  const clean = cleanTrackTitle(filename.replace(/\s*\((?:MP3|WAV|FLAC)[^)]*\)/gi, ""));
  const separator = clean.match(/\s[-–—]\s/);
  const filenameArtist = separator?.index !== undefined ? clean.slice(0, separator.index).trim() : "";
  const filenameTitle = separator?.index !== undefined
    ? clean.slice(separator.index + separator[0].length).trim()
    : clean;

  return {
    title: cleanTrackTitle(filenameTitle),
    artist: metadataArtist?.trim() || filenameArtist || "Artista desconhecido",
  };
}
