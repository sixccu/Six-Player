import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getLocalDayKey, shouldShowDeleteAd } from "../lib/delete-ad";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const configSource = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");

 describe("delete interstitial frequency", () => {
  it("uses the device local calendar day", () => {
    expect(getLocalDayKey(new Date(2026, 8, 20, 23, 59))).toBe("2026-09-20");
    expect(getLocalDayKey(new Date(2026, 8, 21, 0, 1))).toBe("2026-09-21");
  });

  it("shows only when the stored day differs from today", () => {
    expect(shouldShowDeleteAd(null, "2026-09-20")).toBe(true);
    expect(shouldShowDeleteAd("2026-09-19", "2026-09-20")).toBe(true);
    expect(shouldShowDeleteAd("2026-09-20", "2026-09-20")).toBe(false);
  });

  it("keeps the production AdMob identifiers and daily guard in the delete flow", () => {
    expect(configSource).toContain("ca-app-pub-6142746615996556~9773888515");
    expect(playerSource).toContain("ca-app-pub-6142746615996556/5643071815");
    expect(playerSource).toContain("shouldShowDeleteAd(lastShownDay, today)");
    expect(playerSource).toContain("DELETE_AD_LAST_SHOWN_KEY");
    expect(playerSource).toContain("await maybeShowDeleteAd();");
  });

  it("deletes the media-library asset before removing it from the app", () => {
    expect(playerSource).toContain("await MediaLibrary.deleteAssetsAsync([track.assetId]);");
    expect(playerSource).toContain("setTracks((items) => items.filter((item) => item.id !== track.id));");
  });
});
