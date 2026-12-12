/**
 * Three playback functions behind one button (same as Apple Music's repeat
 * control):
 *
 *  - "off":    toca apenas uma música; ao terminar, para.
 *  - "auto":   continua tocando a próxima música automaticamente e, quando a
 *              playlist (pasta) chega ao fim, volta para a primeira em loop
 *              infinito.
 *  - "repeat": repete a mesma música toda vez que ela termina (🔂 com "1").
 */
export type PlaybackMode = "off" | "auto" | "repeat";
export type TrackEndAction = "repeat" | "next" | "stop";

/** Cycle the repeat control: single song → whole playlist in a loop → repeat one → single song. */
export function cyclePlaybackMode(mode: PlaybackMode): PlaybackMode {
  if (mode === "off") return "auto";
  if (mode === "auto") return "repeat";
  return "off";
}

export function toggleRepeatMode(mode: PlaybackMode): PlaybackMode {
  return mode === "repeat" ? "off" : "repeat";
}

export function toggleAutoNextMode(mode: PlaybackMode): PlaybackMode {
  return mode === "auto" ? "off" : "auto";
}

/**
 * Decide what happens at a track boundary from the selected mode.
 * `hasNextTrack` is kept for callers/tests, but "auto" loops the queue, so the
 * last song always advances to the first one instead of stopping.
 */
export function getTrackEndAction(mode: PlaybackMode, _hasNextTrack = true): TrackEndAction {
  if (mode === "repeat") return "repeat";
  if (mode === "auto") return "next";
  return "stop";
}

/** Short label used by the accessibility announcement of the repeat button. */
export function getPlaybackModeLabel(mode: PlaybackMode) {
  if (mode === "auto") return "Repetir toda a playlist";
  if (mode === "repeat") return "Repetir a música atual";
  return "Tocar apenas esta música";
}

/** Modo de repetição nativo do Media3: 0 = uma faixa, 1 = repete a faixa, 2 = repete a playlist. */
export function getNativeRepeatMode(mode: PlaybackMode) {
  if (mode === "repeat") return 1;
  if (mode === "auto") return 2;
  return 0;
}
