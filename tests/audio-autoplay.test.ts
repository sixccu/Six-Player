import { describe, expect, it, vi } from "vitest";
import { ensureNativePlaybackStarted } from "../lib/audio-autoplay";

describe("native background autoplay", () => {
  it("requests native playback before trusting a possibly stale playing snapshot", async () => {
    const play = vi.fn();
    const wait = vi.fn(async () => undefined);

    const started = await ensureNativePlaybackStarted({
      play,
      isPlaying: () => true,
      wait,
      attempts: 1,
      intervalMs: 1,
    });

    expect(started).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenCalledWith(1);
  });

  it("retries a rejected background play command until the native player reports playing", async () => {
    let playing = false;
    const play = vi.fn()
      .mockRejectedValueOnce(new Error("temporary bridge error"))
      .mockImplementationOnce(() => { playing = true; });
    const wait = vi.fn(async () => undefined);

    const started = await ensureNativePlaybackStarted({
      play,
      isPlaying: () => playing,
      wait,
      attempts: 3,
      intervalMs: 1,
    });

    expect(started).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("stops sending play when a newer track transition replaces the current request", async () => {
    let current = true;
    const play = vi.fn();
    const wait = vi.fn(async () => { current = false; });

    const started = await ensureNativePlaybackStarted({
      play,
      isPlaying: () => false,
      isCurrent: () => current,
      wait,
      attempts: 3,
      intervalMs: 1,
    });

    expect(started).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("does not resend an accepted play while waiting, so a remote notification pause cannot be undone", async () => {
    let playing = false;
    const play = vi.fn(async () => true);
    const wait = vi.fn(async () => undefined);

    const started = await ensureNativePlaybackStarted({
      play,
      isPlaying: () => playing,
      wait,
      attempts: 4,
      intervalMs: 1,
    });

    expect(started).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
    expect(wait).toHaveBeenCalledTimes(4);
  });
});
