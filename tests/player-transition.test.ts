import { describe, expect, it } from "vitest";
import { isNativePlaybackReady, waitForReplacedSource } from "../lib/player-transition";

describe("native audio source transition", () => {
  it("only reports the new track ready after seeing a native source reset", async () => {
    let status = { isLoaded: true, playbackState: "ready", currentTime: 18, duration: 212, playing: false };
    let listener: ((snapshot: typeof status) => void) | undefined;
    let removed = false;

    const ready = await waitForReplacedSource({
      replace: () => {
        status = { isLoaded: false, playbackState: "buffering", currentTime: 0, duration: 0, playing: false };
        listener?.(status);
        status = { isLoaded: true, playbackState: "ready", currentTime: 0, duration: 187, playing: false };
        listener?.(status);
      },
      getStatus: () => status,
      subscribe: (onStatus) => {
        listener = onStatus as typeof listener;
        return { remove: () => { removed = true; } };
      },
      isCurrent: () => true,
      timeoutMs: 30,
      pollMs: 2,
    });

    expect(ready).toBe(true);
    expect(removed).toBe(true);
  });

  it("does not mistake a frozen ready snapshot of the old track for a source change", async () => {
    const ready = await waitForReplacedSource({
      replace: () => undefined,
      getStatus: () => ({ isLoaded: true, playbackState: "ready", currentTime: 18, duration: 212, playing: false }),
      subscribe: () => ({ remove: () => undefined }),
      isCurrent: () => true,
      timeoutMs: 10,
      pollMs: 2,
    });

    expect(ready).toBe(false);
  });

  it("does not treat an idle or buffering player as prepared", () => {
    expect(isNativePlaybackReady({ isLoaded: false, playbackState: "idle" })).toBe(false);
    expect(isNativePlaybackReady({ isLoaded: true, isBuffering: true, playbackState: "buffering" })).toBe(false);
    expect(isNativePlaybackReady({ isLoaded: true, playbackState: "ready" })).toBe(true);
  });
});
