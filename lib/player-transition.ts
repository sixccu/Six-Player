export type NativePlaybackSnapshot = {
  isLoaded?: boolean;
  isBuffering?: boolean;
  playbackState?: string;
  currentTime?: number;
  duration?: number;
  playing?: boolean;
  mediaItemId?: string;
  mediaItemUri?: string;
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
  replace: () => void | Promise<void>;
  getStatus: () => NativePlaybackSnapshot;
  subscribe: (listener: (status: NativePlaybackSnapshot) => void) => PlaybackStatusSubscription;
  isCurrent: () => boolean;
  targetId?: string;
  targetUri?: string;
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
      const targetMatches = (!options.targetId || status.mediaItemId === options.targetId)
        && (!options.targetUri || status.mediaItemUri === options.targetUri);
      if (!isNativePlaybackReady(status)) {
        sawSourceReset = true;
        return;
      }
      // A native queue can become ready synchronously while setQueue() is
      // running. In that case there is no observable reset after subscribing;
      // the target identity is a stronger confirmation than the old snapshot.
      if (targetMatches && (options.targetId || options.targetUri)) {
        finish(true);
        return;
      }
      // A ready status is accepted only after this source has visibly left the
      // previous ready state. This avoids mistaking the old track's cached
      // React/native status for the track just requested by a notification.
      if (sawSourceReset && targetMatches) finish(true);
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
      Promise.resolve(options.replace()).catch(() => finish(false));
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
