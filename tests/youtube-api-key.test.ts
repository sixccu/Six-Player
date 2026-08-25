import { describe, expect, it } from "vitest";

describe("YouTube Data API credentials", () => {
  it("accepts a minimal search request", async () => {
    const key = process.env.YOUTUBE_DATA_API_KEY;
    if (!key) return;

    const params = new URLSearchParams({
      part: "snippet",
      q: "hahapoison I Love Hate Myself",
      type: "video",
      maxResults: "1",
      fields: "items(id/videoId)",
      key,
    });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    expect(response.ok).toBe(true);
    const body = (await response.json()) as { items?: Array<{ id?: { videoId?: string } }> };
    expect(Array.isArray(body.items)).toBe(true);
  }, 20_000);
});
