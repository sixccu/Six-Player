export async function ensureNativePlaybackStarted(options: {
  play: () => void | Promise<unknown>;
  isPlaying: () => boolean;
  isCurrent?: () => boolean;
  attempts?: number;
  intervalMs?: number;
  wait?: (milliseconds: number) => Promise<void>;
}): Promise<boolean> {
  const attempts = options.attempts ?? 30;
  const intervalMs = options.intervalMs ?? 100;
  const wait = options.wait ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (options.isCurrent && !options.isCurrent()) return false;
    // The cached JS snapshot can remain true from the previous track while a
    // native transition is still settling, so issue the idempotent play request
    // before trusting that snapshot.
    try {
      void Promise.resolve(options.play()).catch(() => undefined);
    } catch {
      // A brief native bridge error is retried on the next iteration.
    }
    await wait(intervalMs);
    if (options.isCurrent && !options.isCurrent()) return false;
    if (options.isPlaying()) return true;
  }
  return false;
}
