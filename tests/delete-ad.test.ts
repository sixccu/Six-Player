import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const configSource = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");

describe("ad-free delete flow", () => {
  it("contains no AdMob integration or production identifiers", () => {
    expect(configSource).not.toMatch(/google-mobile-ads|admob|ca-app-pub/i);
    expect(playerSource).not.toMatch(/google-mobile-ads|admob|ca-app-pub|InterstitialAd|BannerAd/i);
  });

  it("deletes the media-library asset before removing it from the app", () => {
    expect(playerSource).toContain("await MediaLibrary.deleteAssetsAsync([track.assetId]);");
    expect(playerSource).toContain("setTracks((items) => items.filter((item) => item.id !== track.id));");
  });
});
