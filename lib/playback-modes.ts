export type PlaybackMode = "off" | "auto" | "repeat";

export function toggleRepeatMode(mode: PlaybackMode): PlaybackMode {
  return mode === "repeat" ? "off" : "repeat";
}

export function toggleAutoNextMode(mode: PlaybackMode): PlaybackMode {
  return mode === "auto" ? "off" : "auto";
}

export function shouldHandleTrackEnd(mode: PlaybackMode): boolean {
  return mode !== "off";
}
