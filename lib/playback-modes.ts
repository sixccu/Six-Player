/** Three playback functions behind one control. */
export type PlaybackMode = "off" | "auto" | "repeat";
export type TrackEndAction = "repeat" | "next" | "stop";

/** Cycle: selected track once → entire queue once → repeat current track. */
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

/** Decide the end-of-track action; an automatic queue stops after its last item. */
export function getTrackEndAction(mode: PlaybackMode, hasNextTrack = true): TrackEndAction {
  if (mode === "repeat") return "repeat";
  if (mode === "auto") return hasNextTrack ? "next" : "stop";
  return "stop";
}

/** Short label used by the repeat button's accessibility announcement. */
export function getPlaybackModeLabel(mode: PlaybackMode) {
  if (mode === "auto") return "Percorrer a fila uma vez";
  if (mode === "repeat") return "Repetir a música atual";
  return "Tocar apenas esta música";
}
