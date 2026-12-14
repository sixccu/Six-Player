import { createVideoPlayer, type VideoPlayer } from "expo-video";
import { isValidWallpaperVideoDuration } from "./app-wallpaper";

export type VideoDurationPlayerFactory = (source: null) => VideoPlayer;

export type VideoDurationValidationOptions = {
  timeoutMs?: number;
  createPlayer?: VideoDurationPlayerFactory;
};

/** Reads the decoder-reported duration and always releases the temporary player. */
export function readVideoDurationMs(
  uri: string,
  { timeoutMs = 10_000, createPlayer = createVideoPlayer }: VideoDurationValidationOptions = {},
): Promise<number> {
  const player = createPlayer(null);
  player.muted = true;
  player.volume = 0;
  player.audioMixingMode = "mixWithOthers";
  player.staysActiveInBackground = false;
  player.showNowPlayingNotification = false;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;
    const subscriptions: { remove: () => void }[] = [];
    const finish = (error?: Error, durationMs?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      subscriptions.forEach((subscription) => subscription.remove());
      try {
        player.pause();
        player.release();
      } catch {
        // The player may already be released after a source loading failure.
      }
      if (error) reject(error);
      else if (isValidWallpaperVideoDuration(durationMs)) resolve(durationMs);
      else reject(new Error("A duração real do vídeo é inválida ou ultrapassa 15 segundos."));
    };

    timeout = setTimeout(() => finish(new Error("Tempo esgotado ao validar o vídeo.")), timeoutMs);
    subscriptions.push(
      player.addListener("sourceLoad", ({ duration }) => finish(undefined, duration * 1000)),
      player.addListener("statusChange", ({ status, error }) => {
        if (status === "error") finish(new Error(error?.message ?? "Não foi possível ler o vídeo."));
      }),
    );
    void player.replaceAsync(uri).catch((error: unknown) => {
      finish(error instanceof Error ? error : new Error("Não foi possível abrir o vídeo."));
    });
  });
}
