import { describe, expect, it, vi } from "vitest";
import { ArtworkVariantCache } from "../lib/artwork-variants";

describe("artwork JPEG variants", () => {
  it("separates variants by track, source URI, and JPEG quality while reusing a matching cache entry", async () => {
    const cache = new ArtworkVariantCache(8, 2);
    const convert = vi.fn(async () => "file:///cache/a.jpg");
    const ninety = cache.request("track-a", "file:///cover.jpg", 90, convert);
    await expect(ninety.result).resolves.toBe("file:///cache/a.jpg");

    const same = cache.request("track-a", "file:///cover.jpg", 90, convert);
    await expect(same.result).resolves.toBe("file:///cache/a.jpg");
    const hundred = cache.request("track-a", "file:///cover.jpg", 100, async () => "file:///cache/a-100.jpg");
    const otherTrack = cache.request("track-b", "file:///cover.jpg", 90, async () => "file:///cache/b.jpg");
    await expect(Promise.all([hundred.result, otherTrack.result])).resolves.toEqual([
      "file:///cache/a-100.jpg",
      "file:///cache/b.jpg",
    ]);
    expect(convert).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(3);
  });

  it("evicts least recently used variants at the configured capacity", async () => {
    const evicted: string[] = [];
    const cache = new ArtworkVariantCache(2, 3, (uri) => evicted.push(uri));
    await cache.request("a", "a.jpg", 90, async () => "a90").result;
    await cache.request("b", "b.jpg", 90, async () => "b90").result;
    await cache.request("a", "a.jpg", 90, async () => "unused").result;
    await cache.request("c", "c.jpg", 90, async () => "c90").result;
    expect(cache.size).toBe(2);
    expect(evicted).toEqual(["b90"]);
  });

  it("serializes native conversions and prevents cancelled results from entering the cache", async () => {
    const cache = new ArtworkVariantCache(4, 2);
    let finishFirst!: (uri: string) => void;
    const first = cache.request("a", "a.jpg", 90, () => new Promise<string>((resolve) => { finishFirst = resolve; }));
    const secondConvert = vi.fn(async () => "b90");
    const second = cache.request("b", "b.jpg", 100, secondConvert);
    first.cancel();
    await expect(first.result).rejects.toThrow("cancelled");
    finishFirst("a90");
    await expect(second.result).resolves.toBe("b90");
    expect(secondConvert).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(1);
  });
});
