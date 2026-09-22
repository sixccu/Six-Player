import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const patchSource = readFileSync(join(process.cwd(), "patches", "expo-media-control@1.0.12.patch"), "utf8");
const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const pluginSource = readFileSync(join(process.cwd(), "plugins", "with-one-audio-metadata.cjs"), "utf8");

describe("media control lifecycle", () => {
  it("keeps the native patch compilable and background-safe", () => {
    expect(patchSource).toContain('const val ACTION_SHUFFLE = "expo.modules.mediacontrol.SHUFFLE"');
    expect(patchSource).toContain('ACTION_SHUFFLE -> sendEventToModule("shuffle", null)');
    expect(patchSource).toContain('createPendingIntent(ACTION_SHUFFLE)');
    expect(patchSource).toContain("METADATA_KEY_DISPLAY_TITLE");
    expect(patchSource).toContain("fitNotificationArtwork(bitmap)");
    expect(patchSource).not.toMatch(/^\+.*onTaskRemoved/m);
    expect(patchSource).not.toMatch(/^\+.*START_NOT_STICKY/m);
    expect(patchSource).not.toMatch(/^\+.*PlaybackStateCompat\.ACTION_REWIND\s+or/m);
    expect(patchSource).not.toMatch(/^\+.*"setRating" -> PlaybackStateCompat\.ACTION_SET_RATING/m);
  });

  it("initializes one session and one listener independently of track changes", () => {
    expect(playerSource).toContain("mediaControlInitRef");
    expect(playerSource).toContain("mediaControlEnabledRef");
    expect(playerSource).toContain('}, [audioPlayer]);');
    expect(playerSource).not.toContain('}, [audioPlayer, activeTrack?.id]);');
    expect(playerSource).not.toContain("togglePlayRef");
    expect(playerSource).toContain('event.command === mediaControl.Command.PLAY || command === "play"');
    expect(playerSource).toContain('event.command === mediaControl.Command.PAUSE || command === "pause"');
    expect(playerSource).toContain('event.command === mediaControl.Command.STOP || command === "stop"');
    expect(playerSource).toContain('debugMediaControl("initialized")');
    expect(playerSource).toContain('debugMediaControl("disabled")');
  });

  it("keeps the prebuild fallback idempotent for hoisted installs", () => {
    expect(pluginSource).toContain("function patchMediaControlService(projectRoot)");
    expect(pluginSource).toContain("function patchMediaControlModule(projectRoot)");
    expect(pluginSource).toContain('const val ACTION_SHUFFLE = "expo.modules.mediacontrol.SHUFFLE"');
    expect(pluginSource).toContain("return START_STICKY");
    expect(pluginSource).toContain("one:queued-media-events");
  });
});
