import { afterEach, describe, expect, it, vi } from "vitest";
import type { VideoPlayer } from "expo-video";
import { readVideoDurationMs } from "../lib/wallpaper-video-duration";

vi.mock("expo-video", () => ({ createVideoPlayer: vi.fn() }));

type SourceLoadListener = (event: { duration: number }) => void;
type StatusListener = (event: { status: string; error?: { message: string } }) => void;
type FakePlayer = {
  muted: boolean;
  volume: number;
  audioMixingMode: string;
  staysActiveInBackground: boolean;
  showNowPlayingNotification: boolean;
  pause: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
  replaceAsync: ReturnType<typeof vi.fn>;
  addListener: ReturnType<typeof vi.fn>;
  emitSourceLoad: SourceLoadListener | null;
  emitStatus: StatusListener | null;
  removeListeners: ReturnType<typeof vi.fn>;
};

function createFakePlayer(): FakePlayer {
  const player: FakePlayer = {
    muted: false,
    volume: 1,
    audioMixingMode: "",
    staysActiveInBackground: true,
    showNowPlayingNotification: true,
    pause: vi.fn(),
    release: vi.fn(),
    replaceAsync: vi.fn().mockResolvedValue(undefined),
    addListener: vi.fn((eventName: string, listener: SourceLoadListener | StatusListener) => {
      if (eventName === "sourceLoad") player.emitSourceLoad = listener as SourceLoadListener;
      if (eventName === "statusChange") player.emitStatus = listener as StatusListener;
      return { remove: vi.fn(() => player.removeListeners()) };
    }),
    emitSourceLoad: null,
    emitStatus: null,
    removeListeners: vi.fn(),
  };
  return player;
}

function createReader(player: FakePlayer, timeoutMs = 50) {
  return readVideoDurationMs("file:///wallpaper.mp4", {
    timeoutMs,
    createPlayer: () => player as unknown as VideoPlayer,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("readVideoDurationMs", () => {
  it.each([
    [2.5, 2_500],
    [15, 15_000],
  ])("accepts decoder duration %s seconds", async (durationSeconds, expectedMs) => {
    const player = createFakePlayer();
    const result = createReader(player);

    expect(player.replaceAsync).toHaveBeenCalledWith("file:///wallpaper.mp4");
    expect(player.muted).toBe(true);
    expect(player.volume).toBe(0);
    expect(player.staysActiveInBackground).toBe(false);
    player.emitSourceLoad?.({ duration: durationSeconds });

    await expect(result).resolves.toBe(expectedMs);
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });

  it("rejects durations above 15 seconds and releases player resources", async () => {
    const player = createFakePlayer();
    const result = createReader(player);
    player.emitSourceLoad?.({ duration: 15.001 });

    await expect(result).rejects.toThrow("duração real do vídeo é inválida");
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });

  it("rejects decoder errors and releases the temporary player", async () => {
    const player = createFakePlayer();
    const result = createReader(player);
    player.emitStatus?.({ status: "error", error: { message: "arquivo corrompido" } });

    await expect(result).rejects.toThrow("arquivo corrompido");
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });

  it("rejects replaceAsync failures and releases the temporary player", async () => {
    const player = createFakePlayer();
    player.replaceAsync.mockRejectedValueOnce(new Error("falha de leitura"));

    await expect(createReader(player)).rejects.toThrow("falha de leitura");
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });

  it("times out when no source-load event arrives and removes listeners", async () => {
    vi.useFakeTimers();
    const player = createFakePlayer();
    const result = createReader(player, 25);
    const assertion = expect(result).rejects.toThrow("Tempo esgotado");

    await vi.advanceTimersByTimeAsync(25);
    await assertion;
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });

  it("ignores late events after settlement and cleans up only once", async () => {
    const player = createFakePlayer();
    const result = createReader(player);
    player.emitSourceLoad?.({ duration: 3 });
    player.emitStatus?.({ status: "error", error: { message: "late error" } });

    await expect(result).resolves.toBe(3_000);
    expect(player.pause).toHaveBeenCalledOnce();
    expect(player.release).toHaveBeenCalledOnce();
    expect(player.removeListeners).toHaveBeenCalledTimes(2);
  });
});
