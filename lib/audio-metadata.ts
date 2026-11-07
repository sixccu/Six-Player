export type ParsedEmbeddedMetadata = {
  title?: string;
  artist?: string;
  album?: string;
  artwork?: { bytes: Uint8Array; mimeType: string };
};

function cleanValue(value?: string, rejectPlaceholder = true) {
  let normalized = value
    ?.replace(/[\u0000\uFFFD]/g, "")
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return undefined;
  normalized = normalized.split("\u0000")[0]?.trim() ?? "";
  if (rejectPlaceholder && /^(unknown|unknown artist|artist unknown|artista desconhecido|artista local|sem artista|n\/a|none|null)$/i.test(normalized)) return undefined;
  return normalized;
}

function decodeText(bytes: Uint8Array, rejectPlaceholder = true) {
  if (bytes.length < 2) return undefined;
  const encoding = bytes[0];
  const content = bytes.slice(1);
  try {
    let decoded: string;
    if (encoding === 3) decoded = new TextDecoder("utf-8", { fatal: false }).decode(content);
    else if (encoding === 1) {
      const hasBom = content[0] === 0xff && content[1] === 0xfe || content[0] === 0xfe && content[1] === 0xff;
      decoded = new TextDecoder(content[0] === 0xfe && content[1] === 0xff ? "utf-16be" : "utf-16le").decode(hasBom ? content.slice(2) : content);
    } else if (encoding === 2) {
      decoded = new TextDecoder("utf-16be").decode(content[0] === 0xfe && content[1] === 0xff ? content.slice(2) : content);
    } else decoded = new TextDecoder("windows-1252", { fatal: false }).decode(content);
    return cleanValue(decoded.replace(/^\uFEFF/, ""), rejectPlaceholder);
  } catch {
    return undefined;
  }
}

function syncSafe(bytes: Uint8Array) {
  return ((bytes[0] & 0x7f) << 21) | ((bytes[1] & 0x7f) << 14) | ((bytes[2] & 0x7f) << 7) | (bytes[3] & 0x7f);
}

function bigEndian(bytes: Uint8Array) {
  return (((bytes[0] << 24) >>> 0) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
}

function findSignature(bytes: Uint8Array, signature: number[]) {
  outer: for (let i = 0; i <= bytes.length - signature.length; i += 1) {
    for (let j = 0; j < signature.length; j += 1) if (bytes[i + j] !== signature[j]) continue outer;
    return i;
  }
  return -1;
}

function extractArtwork(frame: Uint8Array, version: number) {
  if (frame.length < 4) return undefined;
  let cursor = 0;
  const encoding = frame[cursor++];
  if (version === 2) {
    if (cursor + 3 > frame.length) return undefined;
    cursor += 3; // image format, e.g. JPG/PNG
  } else {
    const mimeEnd = frame.indexOf(0, cursor);
    if (mimeEnd < 0) return undefined;
    cursor = mimeEnd + 1;
  }
  if (cursor >= frame.length) return undefined;
  cursor += 1; // picture type
  const terminatorLength = encoding === 1 || encoding === 2 ? 2 : 1;
  let descriptionEnd = cursor;
  while (descriptionEnd + terminatorLength <= frame.length) {
    const zero = frame[descriptionEnd] === 0 && (terminatorLength === 1 || frame[descriptionEnd + 1] === 0);
    if (zero) { descriptionEnd += terminatorLength; break; }
    descriptionEnd += terminatorLength;
  }
  const image = frame.slice(Math.min(descriptionEnd, frame.length));
  const jpeg = findSignature(image, [0xff, 0xd8, 0xff]);
  const png = findSignature(image, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const start = jpeg >= 0 ? jpeg : png;
  if (start < 0) return undefined;
  return { bytes: image.slice(start), mimeType: jpeg >= 0 ? "image/jpeg" : "image/png" };
}

function id3v1Field(bytes: Uint8Array) {
  return cleanValue(new TextDecoder("windows-1252", { fatal: false }).decode(bytes));
}

export function parseId3Bytes(bytes: Uint8Array): ParsedEmbeddedMetadata {
  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let artwork: ParsedEmbeddedMetadata["artwork"];
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const version = bytes[3];
    const tagSize = version === 2 ? (bytes[6] << 16) | (bytes[7] << 8) | bytes[8] : syncSafe(bytes.slice(6, 10));
    const headerSize = 10;
    const frameHeaderSize = version === 2 ? 6 : 10;
    const tagEnd = Math.min(bytes.length, headerSize + tagSize);
    let offset = headerSize;
    while (version >= 2 && version <= 4 && offset + frameHeaderSize <= tagEnd) {
      const header = bytes.slice(offset, offset + frameHeaderSize);
      const idLength = version === 2 ? 3 : 4;
      const id = String.fromCharCode(...header.slice(0, idLength));
      if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
      const size = version === 2 ? (header[3] << 16) | (header[4] << 8) | header[5] : version === 4 ? syncSafe(header.slice(4, 8)) : bigEndian(header.slice(4, 8));
      const start = offset + frameHeaderSize;
      const end = Math.min(tagEnd, start + size);
      if (end <= start) break;
      const frame = bytes.slice(start, end);
      if ((id === "TIT2" || id === "TT2") && !title) title = decodeText(frame, false);
      else if ((id === "TPE1" || id === "TP1") && !artist) artist = decodeText(frame);
      else if ((id === "TALB" || id === "TAL") && !album) album = decodeText(frame);
      else if ((id === "APIC" || id === "PIC") && !artwork) artwork = extractArtwork(frame, version);
      offset = end;
    }
  }
  if (bytes.length >= 128 && bytes[bytes.length - 128] === 0x54 && bytes[bytes.length - 127] === 0x41 && bytes[bytes.length - 126] === 0x47) {
    const base = bytes.length - 125;
    title ??= id3v1Field(bytes.slice(base, base + 30));
    artist ??= id3v1Field(bytes.slice(base + 30, base + 60));
    album ??= id3v1Field(bytes.slice(base + 60, base + 90));
  }
  return { title, artist, album, artwork };
}

export function cleanMetadataValue(value?: string) { return cleanValue(value); }

/** Reuse cached audio data only for the exact local URI it was read from. */
export function isAudioCacheForUri<T extends { uri?: string }>(entry: T | null | undefined, uri: string): entry is T & { uri: string } {
  return Boolean(uri) && entry?.uri === uri;
}
