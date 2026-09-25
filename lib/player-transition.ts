export type NativePlaybackSnapshot = {
  isLoaded?: boolean;
  isBuffering?: boolean;
  playbackState?: string;
  currentTime?: number;
  duration?: number;
  playing?: boolean;
};

export type PlaybackStatusSubscription = { remove: () => void };

export function isNativePlaybackReady(status: NativePlaybackSnapshot) {
  const state = status.playbackState?.toLowerCase();
  return status.isLoaded === true
    && status.isBuffering !== true
    && state !== "idle"
    && state !== "buffering"
    && state !== "loading";
}

export async function waitForReplacedSource(options: {
  replace: () => void;
  getStatus: () => NativePlaybackSnapshot;
  subscribe: (listener: (status: NativePlaybackSnapshot) => void) => PlaybackStatusSubscription;
  isCurrent: () => boolean;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const pollMs = options.pollMs ?? 80;
  return new Promise((resolve) => {
    let finished = false;
    let sawSourceReset = false;
    let subscription: PlaybackStatusSubscription | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (ready: boolean) => {
      if (finished) return;
      finished = true;
      subscription?.remove();
      if (pollTimer) clearInterval(pollTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      resolve(ready);
    };

    const inspect = (status: NativePlaybackSnapshot) => {
      if (!options.isCurrent()) {
        finish(false);
        return;
      }
      if (!isNativePlaybackReady(status)) {
        sawSourceReset = true;
        return;
      }
      // A ready status is accepted only after this source has visibly left the
      // previous ready state. This avoids mistaking the old track's cached
      // React/native status for the track just requested by a notification.
      if (sawSourceReset) finish(true);
    };

    subscription = options.subscribe(inspect);
    pollTimer = setInterval(() => {
      try {
        inspect(options.getStatus());
      } catch {
        // A transient native getter failure is retried on the next poll.
      }
    }, pollMs);
    timeoutTimer = setTimeout(() => finish(false), timeoutMs);
    try {
      options.replace();
    } catch {
      finish(false);
      return;
    }
    try {
      inspect(options.getStatus());
    } catch {
      // The event subscription and polling remain active.
    }
  });
}
