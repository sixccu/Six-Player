import { describe, expect, it } from "vitest";
import { isAudioCacheForUri, parseId3Bytes } from "../lib/audio-metadata";
import { parseTrackMetadata } from "../lib/track-metadata";

const textFrame = (id: string, value: string, version: 3 | 4 = 3) => {
  const body = new TextEncoder().encode(`\u0003${value}\u0000`);
  const header = new Uint8Array(10);
  header.set(new TextEncoder().encode(id), 0);
  const size = version === 4 ? [0, 0, (body.length >> 7) & 0x7f, body.length & 0x7f] : [0, 0, 0, body.length];
  header.set(size, 4);
  return new Uint8Array([...header, ...body]);
};

const artworkFrame = (id: string, image: Uint8Array, version: 3 | 4 = 3) => {
  const body = new Uint8Array([...new TextEncoder().encode("\u0003image/jpeg\u0000"), 3, 0, ...image]);
  const header = new Uint8Array(10);
  header.set(new TextEncoder().encode(id), 0);
  const size = version === 4 ? [0, 0, (body.length >> 7) & 0x7f, body.length & 0x7f] : [0, 0, 0, body.length];
  header.set(size, 4);
  return new Uint8Array([...header, ...body]);
};

const tag = (frames: Uint8Array[], version: 3 | 4 = 3) => {
  const payload = new Uint8Array(frames.reduce((sum, frame) => sum + frame.length, 0));
  let offset = 0;
  for (const frame of frames) { payload.set(frame, offset); offset += frame.length; }
  const header = new Uint8Array([0x49, 0x44, 0x33, version, 0, 0, 0, (payload.length >> 14) & 0x7f, (payload.length >> 7) & 0x7f, payload.length & 0x7f]);
  return new Uint8Array([...header, ...payload]);
};

describe("audio metadata parser", () => {
  it("reads ID3v2.3 title, artist, album and JPEG APIC", () => {
    const result = parseId3Bytes(tag([
      textFrame("TIT2", "Faixa de Teste"),
      textFrame("TPE1", "João D’Ávila"),
      textFrame("TALB", "Álbum Um"),
      artworkFrame("APIC", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02])),
    ]));
    expect(result.title).toBe("Faixa de Teste");
    expect(result.artist).toBe("João D’Ávila");
    expect(result.album).toBe("Álbum Um");
    expect(result.artwork?.mimeType).toBe("image/jpeg");
    expect([...result.artwork!.bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  });

  it("reads ID3v2.4 and PNG APIC", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const result = parseId3Bytes(tag([textFrame("TPE1", "Artista Português", 4), artworkFrame("APIC", png, 4)], 4));
    expect(result.artist).toBe("Artista Português");
    expect(result.artwork?.mimeType).toBe("image/png");
    expect([...result.artwork!.bytes.slice(0, 8)]).toEqual([...png.slice(0, 8)]);
  });

  it("falls back to ID3v1 title, artist and album", () => {
    const body = new Uint8Array(128);
    body.set(new TextEncoder().encode("TAG"), 0);
    body.set(new TextEncoder().encode("Titulo ID3v1"), 3);
    body.set(new TextEncoder().encode("Artista ID3v1"), 33);
    body.set(new TextEncoder().encode("Album ID3v1"), 63);
    const result = parseId3Bytes(body);
    expect(result.title).toBe("Titulo ID3v1");
    expect(result.artist).toBe("Artista ID3v1");
    expect(result.album).toBe("Album ID3v1");
  });

  it("reuses cached metadata or artwork only when the local URI still matches", () => {
    const cached = { uri: "file:///music/old.mp3", coverUri: "file:///cache/old.jpg" };
    expect(isAudioCacheForUri(cached, "file:///music/old.mp3")).toBe(true);
    expect(isAudioCacheForUri(cached, "file:///music/new.mp3")).toBe(false);
    expect(isAudioCacheForUri(undefined, "file:///music/new.mp3")).toBe(false);
  });

  it("does not invent artist or artwork when absent", () => {
    const result = parseId3Bytes(tag([textFrame("TIT2", "Sem artista") ]));
    expect(result.title).toBe("Sem artista");
    expect(result.artist).toBeUndefined();
    expect(result.artwork).toBeUndefined();
  });

  it("uses the local filename as the displayed title even when embedded tags add edit suffixes", () => {
    expect(parseTrackMetadata("melancolia.mp3", "Artista ID3", "melancolia super slowed")).toEqual({
      title: "melancolia",
      artist: "Artista ID3",
    });
    expect(parseTrackMetadata("Artista - melancolia.flac", undefined, "melancolia super slowed")).toEqual({
      title: "melancolia",
      artist: "Artista",
    });
  });
});
