import { cpSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import plugin from "../plugins/with-one-audio-metadata.cjs";

type PluginWithHelper = typeof plugin & {
  patchMediaControlService: (projectRoot: string) => void;
  patchMediaControlModule: (projectRoot: string) => void;
};

const mediaControlPlugin = plugin as PluginWithHelper;
const sourceService = join(
  process.cwd(),
  "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol/MediaPlaybackService.kt",
);
const playerSource = join(process.cwd(), "app", "(tabs)", "index.tsx");
const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) rmSync(tempRoots.pop()!, { recursive: true, force: true });
});

describe("with-one-audio-metadata media control patch", () => {
  it("adds shuffle and close actions without exposing favorites, idempotently", () => {
    const root = mkdtempSync(join(tmpdir(), "one-media-control-"));
    tempRoots.push(root);
    const target = join(
      root,
      "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol",
    );
    mkdirSync(target, { recursive: true });
    const targetService = join(target, "MediaPlaybackService.kt");
    cpSync(sourceService, targetService);
    const simulatedFreshInstall = readFileSync(targetService, "utf8")
      .replace(
        "PlaybackStateCompat.ACTION_REWIND\n    )",
        "PlaybackStateCompat.ACTION_REWIND or\n    )",
      )
      .replace(
        '"playPause", "previousTrack", "nextTrack", "shuffle", "stop"\n          ))',
        '"playPause", "previousTrack", "nextTrack",\n          ))',
      );
    writeFileSync(targetService, simulatedFreshInstall);

    mediaControlPlugin.patchMediaControlService(root);
    mediaControlPlugin.patchMediaControlService(root);

    const patched = readFileSync(join(target, "MediaPlaybackService.kt"), "utf8");
    expect(patched).toContain('const val ACTION_SHUFFLE = "expo.modules.mediacontrol.SHUFFLE"');
    expect(patched).toContain("ACTION_SHUFFLE -> sendEventToModule(\"shuffle\", null)");
    expect(patched).toContain('addAction(ACTION_SHUFFLE)');
    expect(patched).toContain('"Shuffle"');
    expect(patched).not.toContain('"Like"');
    expect(patched).not.toContain("ACTION_SET_RATING");
    expect(patched).toContain('android.R.drawable.ic_menu_close_clear_cancel');
    expect(patched).toContain('"Fechar"');
    expect(patched).toContain('"playPause", "previousTrack", "nextTrack", "shuffle", "stop"');
    expect(patched).not.toContain("PlaybackStateCompat.ACTION_REWIND or");
    expect(patched).toContain('"shuffle" -> {');
    expect(patched).toContain('"stop" -> {');
    expect(patched).toContain("METADATA_KEY_DISPLAY_TITLE");
    expect(patched).toContain("METADATA_KEY_DISPLAY_SUBTITLE");
    expect(patched).toContain("private fun fitNotificationArtwork(bitmap: Bitmap): Bitmap");
    expect(patched).toContain("fitNotificationArtwork(bitmap)");
    expect(patched.match(/private fun fitNotificationArtwork/g)?.length ?? 0).toBe(1);
    expect(patched.match(/startForeground\(NOTIFICATION_ID, createNotification\(\)\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(patched.match(/ACTION_SHUFFLE/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  it("requests notification actions in the intended expanded order", () => {
    const player = readFileSync(playerSource, "utf8");
    expect(player).toContain(
      "capabilities: [mediaControl.Command.PREVIOUS_TRACK, mediaControl.Command.PLAY, mediaControl.Command.PAUSE, mediaControl.Command.NEXT_TRACK, shuffleCommand, mediaControl.Command.STOP, mediaControl.Command.SEEK],",
    );
    expect(player).not.toContain("mediaControl.Command.SET_RATING");
  });

  it("dispatches notification events on the main thread", () => {
    const root = mkdtempSync(join(tmpdir(), "one-media-module-"));
    tempRoots.push(root);
    const target = join(root, "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol");
    mkdirSync(target, { recursive: true });
    const targetModule = join(target, "ExpoMediaControlModule.kt");
    cpSync(join(process.cwd(), "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol/ExpoMediaControlModule.kt"), targetModule);
    mediaControlPlugin.patchMediaControlModule(root);
    mediaControlPlugin.patchMediaControlModule(root);
    const patched = readFileSync(targetModule, "utf8");
    expect(patched).toContain("one:queued-media-events");
    expect(patched).toContain("ConcurrentLinkedQueue");
    expect(patched).toContain('moduleScope.launch { sendEvent("mediaControlEvent", event) }');
    expect(patched.match(/one:queued-media-events/g)?.length ?? 0).toBe(1);
  });
});
