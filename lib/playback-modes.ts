export type PlaybackMode = "off" | "auto" | "repeat";
export type TrackEndAction = "repeat" | "next" | "stop";

export function toggleRepeatMode(mode: PlaybackMode): PlaybackMode {
  return mode === "repeat" ? "off" : "repeat";
}

export function toggleAutoNextMode(mode: PlaybackMode): PlaybackMode {
  return mode === "auto" ? "off" : "auto";
}

/** Decide what should happen at a track boundary from the selected mode and queue state. */
export function getTrackEndAction(mode: PlaybackMode, hasNextTrack: boolean): TrackEndAction {
  if (mode === "repeat") return "repeat";
  if (mode === "auto" && hasNextTrack) return "next";
  return "stop";
}
