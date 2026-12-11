import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getCoverSwipeAction, isHorizontalCoverSwipe, isVerticalCoverSwipe } from "../lib/cover-swipe-action";

const patchSource = readFileSync(join(process.cwd(), "patches", "expo-media-control@1.0.12.patch"), "utf8");
const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");
const mediaPatchPluginSource = readFileSync(join(process.cwd(), "plugins", "with-media-control-notification-actions.cjs"), "utf8");
const pluginSource = readFileSync(join(process.cwd(), "plugins", "with-one-audio-metadata.cjs"), "utf8");
const configSource = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");
const manifestValidatorSource = readFileSync(join(process.cwd(), "scripts", "verify-android-manifest.cjs"), "utf8");
const mediaPatchValidatorSource = readFileSync(join(process.cwd(), "scripts", "ensure-media-control-patch.cjs"), "utf8");

describe("media control lifecycle", () => {
  it("keeps the native patch compilable and background-safe", () => {
    expect(patchSource).toContain('const val ACTION_SHUFFLE = "expo.modules.mediacontrol.SHUFFLE"');
    expect(patchSource).toContain('ACTION_SHUFFLE -> sendEventToModule("shuffle", null)');
    expect(patchSource).toContain('createPendingIntent(ACTION_SHUFFLE)');
    expect(patchSource).toContain("METADATA_KEY_DISPLAY_TITLE");
    expect(pluginSource).toContain("fitNotificationArtwork(bitmap)");
    expect(patchSource).toContain('const val ACTION_FAVORITE = "expo.modules.mediacontrol.FAVORITE"');
    expect(patchSource).toContain('ACTION_FAVORITE -> sendEventToModule("favorite", null)');
    expect(patchSource).toContain('ACTION_DISMISS -> dismissNotificationKeepPlayback()');
    expect(patchSource).toContain("+      addAction(ACTION_FAVORITE)");
    expect(patchSource).toContain("+      addAction(ACTION_DISMISS)");
    expect(patchSource).toContain("addCustomAction(ACTION_FAVORITE, favoriteActionLabel, favoriteActionIcon)");
    expect(patchSource).toContain('addCustomAction(ACTION_DISMISS, "Dispensar"');
    expect(patchSource).toContain("override fun onCustomAction(action: String, extras: Bundle?)");
    expect(patchSource).toContain("incomingTrackId != dismissedTrackId");
    expect(patchSource).toContain('metadata["oneTrackId"]');
    expect(patchSource).toContain('metadata["oneTrackFavorite"]');
    expect(patchSource).toContain("favoriteStateChanged");
    expect(patchSource).toContain("R.drawable.one_favorite_on");
    expect(patchSource).toContain("R.drawable.one_favorite_off");
    expect(patchSource).not.toContain("private fun fitNotificationArtwork(bitmap: Bitmap)");
    expect(patchSource).not.toContain('} else if (uri.startsWith("file://"))');
    expect(patchSource).not.toContain("android.R.drawable.btn_star_big_off");
    expect(patchSource).toContain("setCancelButtonIntent(createPendingIntent(ACTION_DISMISS))");
    expect(patchSource).toContain("notificationDismissed = true");
    expect(patchSource).toContain("mediaSession.isActive = false");
    expect(patchSource).toContain("mediaSession.isActive = true");
    expect(mediaPatchPluginSource).toContain(".setOngoing(false)");
    expect(mediaPatchPluginSource).toContain(".setShowCancelButton(true)");
    expect(mediaPatchValidatorSource).not.toContain('"addCustomAction(ACTION_DISMISS"');
    expect(mediaPatchPluginSource).toContain('withDangerousMod(config, ["android"');
    expect(mediaPatchPluginSource).toContain('"patch", ["--batch", "--forward", "-p1", "-d", packageRoot]');
    expect(configSource).toContain("./plugins/with-media-control-notification-actions.cjs");
    expect(playerSource).toContain('command === "favorite"');
    expect(playerSource).toContain("oneTrackId: track.id");
    expect(playerSource).toContain("oneTrackFavorite: favoriteTrackIds.includes(track.id)");
    expect(playerSource).not.toContain("mediaControl.Command.STOP, mediaControl.Command.SEEK");
    expect(patchSource).not.toMatch(/^\+.*onTaskRemoved/m);
    expect(patchSource).not.toMatch(/^\+.*START_NOT_STICKY/m);
    expect(patchSource).not.toMatch(/^\+.*PlaybackStateCompat\.ACTION_REWIND\s+or/m);
    expect(patchSource).not.toMatch(/^\+.*"setRating" -> PlaybackStateCompat\.ACTION_SET_RATING/m);
    expect(pluginSource).not.toContain("taskRemovalShutdown");
    expect(pluginSource).not.toContain("failed to stop after task removal");
    expect(pluginSource).toContain("Recent-app removal must not be treated as an explicit stop request.");
  });

  it("initializes one session and one listener independently of track changes", () => {
    expect(playerSource).toContain("mediaControlInitRef");
    expect(playerSource).toContain("mediaControlEnabledRef");
    expect(playerSource).toContain('}, [audioPlayer]);');
    expect(playerSource).not.toContain('}, [audioPlayer, activeTrack?.id]);');
    expect(playerSource).toContain('event.command === mediaControl.Command.PLAY || command === "play"');
    expect(playerSource).toContain('event.command === mediaControl.Command.PAUSE || command === "pause"');
    expect(playerSource).toContain('event.command === mediaControl.Command.STOP || command === "stop"');
    expect(playerSource).toContain('debugMediaControl("native media session reused or enabled")');
    expect(playerSource).toContain("The screen owns its JS listener, not the foreground media session.");
    expect(playerSource).not.toContain("disableMediaControls()");
    expect(playerSource).toContain("syncMediaSessionRef.current()");
    expect(playerSource).toContain("command received=");
    expect(playerSource).toContain("play/pause requested");
  });

  it("keeps the prebuild fallback idempotent for hoisted installs", () => {
    expect(pluginSource).toContain("function patchMediaControlService(projectRoot)");
    expect(pluginSource).toContain("function patchMediaControlModule(projectRoot)");
    expect(pluginSource).toContain("function patchExpoAudioPlayer(projectRoot)");
    expect(pluginSource).toContain(".setWakeMode(C.WAKE_MODE_LOCAL)");
    expect(pluginSource).toContain("private fun syncPlaybackWakeLock()");
    expect(pluginSource).toContain("PowerManager.PARTIAL_WAKE_LOCK");
    expect(pluginSource).toContain("releasePlaybackWakeLock()");
    expect(pluginSource).toContain('"SpicyDynamicBackgroundView.kt"');
    expect(pluginSource).toContain('"KawarpBlurCore.kt"');
    expect(pluginSource).toContain("createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = listOf(SpicyDynamicBackgroundManager())");
    expect(pluginSource).toContain("function patchDependencyManifests(projectRoot)");
    expect(pluginSource).toContain("Publish the new text immediately");
    expect(pluginSource).toContain("mediaSession.setMetadata(mediaMetadata)");
    expect(pluginSource).toContain("@react-native-async-storage/async-storage/android/src/main/AndroidManifest.xml");
    expect(pluginSource).toContain("expo-file-system/android/src/main/AndroidManifest.xml");
    expect(pluginSource).toContain("cleanShuffle");
    expect(pluginSource).toContain("return START_STICKY");
    expect(pluginSource).toContain("one:queued-media-events");
    expect(pluginSource).toContain("pendingMediaEvents.offer(Pair(command, data))");
    expect(pluginSource).toContain("!instance.isControlsEnabled");
    expect(pluginSource).toContain("handleMediaCommand(pending.first, pending.second)");
    expect(pluginSource).toContain("moduleInstance === this@ExpoMediaControlModule");
    expect(pluginSource).toContain("foreground playback retained");
    expect(pluginSource).toContain("metadataGeneration");
    expect(pluginSource).toContain("notificationGeneration");
    expect(pluginSource).toContain("return@withContext");
    expect(pluginSource).toContain("const normalizedLocalArtwork = source.replace(");
    expect(pluginSource).toContain("withoutStaleVolatileAnnotations");
    expect(pluginSource).toContain("MediaSession play requested");
    expect(pluginSource).toContain("MediaSession pause requested");
  });

  it("does not reapply the zero-context service patch when only resources are missing", () => {
    expect(mediaPatchPluginSource).toContain("const serviceIsPatched = PATCH_MARKERS.every");
    expect(mediaPatchPluginSource).toContain("if (!serviceIsPatched)");
    expect(mediaPatchPluginSource).toContain('path.join(projectRoot, "native", "android", fileName)');
    expect(mediaPatchPluginSource).not.toContain("!PATCH_MARKERS.every((marker) => source.includes(marker)) || !resourcesExist");
  });

  it("does not stop ExoPlayer from AudioModule.OnDestroy", () => {
    expect(pluginSource).toContain("Do not stop the ExoPlayer here");
    expect(pluginSource).toContain("foreground media service owns");
    expect(pluginSource).toContain("recorders.values.forEach");
  });

  it("waits for the native source to load before updating track metadata", () => {
    expect(playerSource).toContain("activeTrackRef.current = nextTrack;");
    expect(playerSource).toContain("syncMediaControlMetadata(trackWithCover");
    expect(playerSource).toContain("MediaControl.updateMetadata");
    expect(playerSource).toContain("waitForReplacedSource");
    expect(playerSource).toContain("native source ready");
    expect(playerSource).toContain("if (playbackTransitionRef.current) return;");
    expect(playerSource).toContain("audioPlayer.currentStatus?.playing");
    expect(playerSource).toContain("const mediaTrack = activeTrackRef.current");
    expect(playerSource).toContain("current.id !== track.id");
    expect(playerSource).toContain("current.coverUri !== track.coverUri");
  });

  it("does not advance active track state before native source readiness", () => {
    const replace = playerSource.indexOf("replace: () => { if (!nativeQueue) audioPlayer.replace({ uri }); }");
    const ready = playerSource.indexOf("if (!sourceReady) throw");
    const active = playerSource.indexOf("activeTrackRef.current = nextTrack;", ready);
    const playConfirmation = playerSource.indexOf("if (shouldPlay && autoPlayAllowed() && !(await playAudioWithRetry", ready);
    const metadata = playerSource.indexOf("syncMediaSessionRef.current();", playConfirmation);
    expect(replace).toBeGreaterThan(-1);
    expect(playerSource).toContain("setNativeQueue");
    expect(ready).toBeGreaterThan(replace);
    expect(active).toBeGreaterThan(ready);
    expect(playConfirmation).toBeGreaterThan(active);
    expect(metadata).toBeGreaterThan(playConfirmation);
  });

  it("requests background autoplay and publishes the new track before awaiting play confirmation", () => {
    const active = playerSource.indexOf("activeTrackRef.current = nextTrack;");
    const metadata = playerSource.indexOf("syncMediaControlMetadata(nextTrack", active);
    const playConfirmation = playerSource.indexOf("if (shouldPlay && autoPlayAllowed() && !(await playAudioWithRetry", active);
    expect(playerSource).toContain("ensureNativePlaybackStarted");
    expect(playerSource).toContain('uri.startsWith("content://")');
    expect(metadata).toBeGreaterThan(active);
    expect(playConfirmation).toBeGreaterThan(metadata);
  });

  it("restores playback after a background interruption only when playback was intended", () => {
    expect(playerSource).toContain("const backgroundPlaybackIntentRef = useRef(false)");
    expect(playerSource).toContain("if (statusRef.current?.playing) backgroundPlaybackIntentRef.current = true;");
    expect(playerSource).toContain("const shouldResumeBackgroundPlayback = backgroundPlaybackIntentRef.current;");
    expect(playerSource).toContain("if (shouldResumeBackgroundPlayback && activeTrackRef.current && !trackHasEnded && !playbackTransitionRef.current)");
    expect(playerSource).toContain('backgroundPlaybackIntentRef.current = false;\n                if (statusRef.current?.playing) void audioPlayer.pause();');
    expect(playerSource).toContain('backgroundPlaybackIntentRef.current = false;\n                audioPlayer.pause();');
  });

  it("declares the foreground-service permissions needed for background playback", () => {
    expect(configSource).toMatch(/"FOREGROUND_SERVICE"/);
    expect(configSource).toMatch(/"FOREGROUND_SERVICE_MEDIA_PLAYBACK"/);
    expect(configSource).toMatch(/"WAKE_LOCK"/);
    expect(configSource).toMatch(/"MODIFY_AUDIO_SETTINGS"/);
    expect(configSource).toMatch(/"REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"/);
    expect(pluginSource).toContain("isIgnoringBatteryOptimizations");
    expect(playerSource).toContain("backgroundPromptActionRef.current || backgroundPromptAnsweredRef.current");
    expect(playerSource).toContain('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS');
  });

  it("uses upward/downward vertical swipes on the cover for lyrics and collapse", () => {
    expect(isVerticalCoverSwipe(0, -80)).toBe(true);
    expect(getCoverSwipeAction(0, -80)).toBe("show-lyrics");
    expect(getCoverSwipeAction(0, 80)).toBe("collapse-player");
    expect(getCoverSwipeAction(0, -20, -0.9)).toBe("show-lyrics");
    expect(getCoverSwipeAction(0, 20, 0.9)).toBe("collapse-player");
    expect(getCoverSwipeAction(0, -24)).toBeNull();
    expect(isVerticalCoverSwipe(80, 24)).toBe(false);
  });

  it("routes cover swipes left to lyrics and right to playlist instead of changing tracks", () => {
    expect(isHorizontalCoverSwipe(-80, 0)).toBe(true);
    expect(getCoverSwipeAction(-80, 0)).toBe("show-lyrics");
    expect(getCoverSwipeAction(80, 0)).toBe("show-playlist");
    expect(getCoverSwipeAction(-20, 0, -0.9)).toBe("show-lyrics");
    expect(getCoverSwipeAction(20, 0, 0.9)).toBe("show-playlist");
    expect(getCoverSwipeAction(24, 0)).toBeNull();
    expect(playerSource).not.toContain('action === "next-track"');
    expect(playerSource).not.toContain('action === "previous-track"');
  });

  it("attaches navigation gestures to the cover and Lyrics/Playlist panels without extra buttons", () => {
    expect(playerSource).toContain("{...playerVerticalResponder.panHandlers}");
    expect(playerSource).toContain('pointerEvents="box-none"');
    expect(playerSource).toContain("{...coverSwipeResponder.panHandlers}");
    expect(playerSource).toContain("{...lyricsPlaylistSwipeResponder.panHandlers}");
    expect(playerSource).toContain("panelModeRef.current && isHorizontalCoverSwipe(gesture.dx, gesture.dy)");
    expect(playerSource).toContain("playerListMode");
    expect(playerSource).not.toContain("GestureDetector");
    expect(playerSource).not.toContain('accessibilityLabel="Recolher player"');
    expect(playerSource).not.toContain('accessibilityLabel={showLyrics ? "Fechar letras" : "Abrir letras"}');
    expect(playerSource).toContain("const miniPlayerResponder = useMemo");
    expect(playerSource).toContain("if (offset < height * 0.5 || gesture.vy < -0.6) animatePlayerOpenRef.current();");
  });

  it("keeps the Apple Music player free of queue and repeat controls", () => {
    expect(playerSource).not.toContain("playerQueueVisible");
    expect(playerSource).not.toContain('name="format-list-bulleted"');
  });

  it("keeps playback controls touch-only and the cover crisp", () => {
    expect(playerSource).toContain('resizeMethod="scale"');
    expect(playerSource).toContain("computePlayerLayout");
    expect(playerSource).toContain("playerCoverSize");
    expect(playerSource).not.toContain("AppleTransportButton");
    expect(playerSource).not.toContain('type="previous"');
    expect(playerSource).not.toContain('type="next"');
  });

  it("keeps cover navigation gestures and horizontal timeline scrubbing responsive", () => {
    expect(playerSource).not.toContain("playerModalRoot");
    // Tall invisible touch strip; the timeline claims the finger immediately.
    expect(playerSource).toContain('progressTrackWrap: { flex: 1, height: 33, justifyContent: "center" }');
    expect(playerSource).toContain("const nextTime = seekTimeAt(gesture.moveX);");
    expect(playerSource).toContain("onPanResponderTerminationRequest: () => false");
    expect(playerSource).toContain("{...coverSwipeResponder.panHandlers}");
    expect(playerSource).toContain("playerListMode");
    expect(playerSource).toContain("lyricsPlaylistSwipeResponder");
    expect(playerSource).not.toContain("playerDismissGesture");
    expect(playerSource).toContain("useSharedValue(0)");
    expect(playerSource).toContain("useAnimatedStyle");
    expect(playerSource).toContain("onStartShouldSetPanResponder: () => false");
    expect(playerSource).toContain("Math.abs(gesture.dx) > Math.abs(gesture.dy)");
    expect(playerSource).toContain("onPanResponderRelease: () =>");
    expect(playerSource).toContain("audioPlayer.seekTo(finalTime)");
    const seekResponder = playerSource.slice(playerSource.indexOf("const seekResponder"));
    const cancelSeek = seekResponder.match(/onPanResponderTerminate: \(\) => \{([^}]+)\}/)?.[1] ?? "";
    expect(cancelSeek).toContain("publishSeekPreview(null)");
    expect(cancelSeek).not.toContain("audioPlayer.seekTo");
    expect(playerSource).not.toContain("playerDismissOffset.setValue(Math.max(0, gesture.translationY))");
  });

  it("preserves the native media session when the React screen is recreated", () => {
    expect(playerSource).toContain("enableMediaControls({");
    expect(playerSource).toContain('debugMediaControl("native media session reused or enabled")');
    expect(playerSource).toContain("The screen owns its JS listener, not the foreground media session.");
    expect(playerSource).not.toContain('debugMediaControl("reset: previous media notification removed")');
    expect(playerSource).not.toContain('debugMediaControl("disabled before initialization completed")');
  });

  it("uses full-resolution local album art and removes glow around the player cover", () => {
    expect(pluginSource).toContain("decodeFile(android.net.Uri.parse(uri).path, android.graphics.BitmapFactory.Options().apply { inSampleSize = 1");
    expect(playerSource).not.toContain('shadowColor: "#fff", shadowOpacity: 0.12');
    expect(playerSource).toContain("const enrichedById = new Map(validEnriched.map");
    expect(playerSource).toContain("for (let start = 0; start < audioAssets.length; start += 8)");
  });

  it("locks device orientation to portrait at runtime while supporting landscape-shaped windows", () => {
    // A orientação é travada em runtime (expo-screen-orientation); o manifesto
    // não fixa portrait para não criar uma janela física deslocada.
    expect(configSource).toContain('orientation: "default"');
    expect(readFileSync(join(process.cwd(), "app", "_layout.tsx"), "utf8")).toContain("lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)");
    expect(configSource).toContain("requireFullScreen: true");
    expect(configSource).toContain('"UISupportedInterfaceOrientations": ["UIInterfaceOrientationPortrait"]');
    expect(configSource).not.toContain("UIInterfaceOrientationLandscape");
    expect(configSource).toContain('softwareKeyboardLayoutMode: "resize"');
    expect(playerSource).not.toContain("BackHandler.exitApp()");
    expect(playerSource).toContain("const isLandscape = layoutWidth > layoutHeight");
    expect(playerSource).toContain("isLandscape ? computeDesktopPlayerLayout : computePlayerLayout");
    expect(manifestValidatorSource).toContain("ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)");
    expect(playerSource).toContain("const playerCoverSize = Math.floor(");
    expect(playerSource).toContain("const searchWidth = Math.min(190");
    expect(configSource).toContain('minSdkVersion: 24');
    expect(configSource).toContain('buildArchs: ["arm64-v8a"]');
    expect(configSource).not.toContain('"armeabi-v7a"');
    expect(configSource).toContain('visibility: "visible"');
    expect(configSource).toContain('behavior: "inset-touch"');
  });

  it("builds and uploads only the Android APK", () => {
    const workflow = readFileSync(join(process.cwd(), ".github", "workflows", "build-android.yml"), "utf8");
    expect(workflow).toContain("./gradlew assembleRelease");
    expect(workflow).toContain("android/app/build/outputs/apk/release/app-release.apk");
    expect(workflow).not.toContain("bundleRelease");
    expect(workflow).not.toContain("app-release.aab");
    expect(workflow).not.toContain("one-release-aab");
  });
});
