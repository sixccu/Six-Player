export type PlaybackMode = "off" | "auto" | "repeat";
export type TrackEndAction = "repeat" | "next" | "stop";

/** Cycle the repeat control: off → play the queue → repeat current track → off. */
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

/** Decide what should happen at a track boundary from the selected mode and queue state. */
export function getTrackEndAction(mode: PlaybackMode, hasNextTrack: boolean): TrackEndAction {
  if (mode === "repeat") return "repeat";
  if (mode === "auto" && hasNextTrack) return "next";
  return "stop";
}
