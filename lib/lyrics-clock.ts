export type LyricsClockSample = { trackId: string | null; time: number; wallTime: number };
export type LyricsClockTransition = { sample: LyricsClockSample; shouldAnimate: boolean; durationMs: number };

/**
 * Convert two native playback-status samples into a short UI-thread interpolation.
 * The values always snap back to the real player clock after pauses, seeks,
 * track changes, or delayed status updates; this is not a lyric timer.
 */
export function planLyricsClockTransition(
  previous: LyricsClockSample | null,
  next: LyricsClockSample,
  isPlaying: boolean,
  isSeeking: boolean,
  playbackRate: number,
): LyricsClockTransition {
  const safeNext = {
    trackId: next.trackId,
    time: Number.isFinite(next.time) ? Math.max(0, next.time) : 0,
    wallTime: Number.isFinite(next.wallTime) ? next.wallTime : Date.now(),
  };
  if (!previous || !isPlaying || isSeeking || previous.trackId !== safeNext.trackId) {
    return { sample: safeNext, shouldAnimate: false, durationMs: 0 };
  }

  const elapsedMs = safeNext.wallTime - previous.wallTime;
  const audioDelta = safeNext.time - previous.time;
  const normalizedRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;
  const plausibleAudioDelta = Math.max(0.6, (Math.max(0, elapsedMs) / 1000) * normalizedRate + 0.25);
  const discontinuous = elapsedMs < 16 || elapsedMs > 400 || audioDelta < 0 || audioDelta > plausibleAudioDelta;
  const shouldAnimate = !discontinuous;

  return {
    sample: safeNext,
    shouldAnimate,
    // Duration is measured between real native status events, so faster or
    // slower playback changes the media-time slope without accumulating drift.
    durationMs: shouldAnimate ? Math.round(elapsedMs) : 0,
  };
}
