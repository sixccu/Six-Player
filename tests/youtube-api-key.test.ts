import { describe, expect, it } from "vitest";

describe("YouTube Data API configuration", () => {
  it("accepts the configured API key for a lightweight videos request", async () => {
    const apiKey = process.env.YOUTUBE_DATA_API_KEY;
    expect(apiKey, "YOUTUBE_DATA_API_KEY must be configured").toBeTruthy();

    const params = new URLSearchParams({
      part: "id",
      id: "M7lc1UVf-VE",
      key: apiKey!,
    });
    const response = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${params.toString()}`,
    );

    expect(response.ok, `YouTube API returned HTTP ${response.status}`).toBe(true);
    const body = (await response.json()) as { items?: Array<{ id?: string }> };
    expect(body.items?.[0]?.id).toBe("M7lc1UVf-VE");
  }, 15_000);
});
