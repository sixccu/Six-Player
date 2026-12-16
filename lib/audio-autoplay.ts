export async function ensureNativePlaybackStarted(options: {
  play: () => void | boolean | Promise<unknown>;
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
    let accepted = false;
    try {
      const result = await options.play();
      accepted = result !== false;
    } catch {
      // Retry a rejected bridge call. Once accepted, never resend play while
      // waiting: a notification pause may arrive during buffering.
    }
    await wait(intervalMs);
    if (options.isCurrent && !options.isCurrent()) return false;
    if (options.isPlaying()) return true;
    if (accepted) {
      for (let confirmation = attempt + 1; confirmation < attempts; confirmation += 1) {
        await wait(intervalMs);
        if (options.isCurrent && !options.isCurrent()) return false;
        if (options.isPlaying()) return true;
      }
      return false;
    }
  }
  return false;
}
