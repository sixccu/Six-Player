import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), "utf8");

const moduleConfig = read("modules/six-media3/expo-module.config.json");
const moduleManifest = read("modules/six-media3/android/src/main/AndroidManifest.xml");
const serviceSource = read("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt");
const notificationProviderSource = read("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixNotificationProvider.kt");
const media3ModuleSource = read("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt");
const effectsSource = read("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixAudioEffects.kt");
const adapterSource = read("lib/media3-player.ts");
const playerSource = read("app/(tabs)/index.tsx");
const configSource = read("app.config.ts");

describe("Media3 playback engine", () => {
  it("registers the local Expo module for Android", () => {
    expect(moduleConfig).toContain('"platforms": ["android"]');
    expect(moduleConfig).toContain("expo.modules.sixmedia3.SixMedia3Module");
    expect(existsSync(join(process.cwd(), "modules/six-media3/android/build.gradle"))).toBe(true);
    const buildGradle = read("modules/six-media3/android/build.gradle");
    expect(buildGradle).toContain("androidx.media3:media3-exoplayer");
    expect(buildGradle).toContain("androidx.media3:media3-session");
  });

  it("declares a mediaPlayback foreground service bound to a MediaSessionService", () => {
    expect(moduleManifest).toContain("expo.modules.sixmedia3.SixPlaybackService");
    expect(moduleManifest).toContain('android:foregroundServiceType="mediaPlayback"');
    expect(moduleManifest).toContain("androidx.media3.session.MediaSessionService");
    expect(moduleManifest).toContain('android:stopWithTask="true"');
    expect(moduleManifest).toContain("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK");
    expect(moduleManifest).toContain("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS");
  });

  it("plays through ExoPlayer and publishes a MediaSession with the custom notification", () => {
    expect(serviceSource).toContain(": MediaSessionService()");
    expect(serviceSource).toContain("ExoPlayer.Builder(this)");
    expect(serviceSource).toContain("setHandleAudioBecomingNoisy(true)");
    expect(serviceSource).toContain("setWakeMode(C.WAKE_MODE_LOCAL)");
    expect(serviceSource).toContain("setMediaNotificationProvider(SixNotificationProvider(this))");
    expect(serviceSource).not.toContain("DefaultMediaNotificationProvider");
    expect(serviceSource).toContain("MediaSession.Builder(this, player)");
    expect(serviceSource).toContain("override fun onGetSession(");
    expect(serviceSource).toContain("player.release()");
    // Remover a tarefa dos recentes encerra explicitamente o serviço e o áudio.
    expect(serviceSource).toContain("Não manter o serviço/áudio vivo nesse caso.");
    expect(serviceSource).toContain("return START_NOT_STICKY");
    expect(serviceSource).toContain("restorePlaybackState(player)");
    expect(serviceSource).toContain("persistPlaybackState(player)");
    // O serviço pode ser recriado pelo Android (START_STICKY); a fila volta
    // pausada para a música nunca começar sozinha com o app fechado.
    expect(serviceSource).not.toContain("KEY_PLAY_WHEN_READY");
    expect(serviceSource).toContain("player.playWhenReady = false");
    const restoreBody = serviceSource.slice(serviceSource.indexOf("private fun restorePlaybackState"), serviceSource.indexOf("private fun buildSessionActivity"));
    expect(restoreBody).not.toContain("player.play()");
    expect(restoreBody).toContain("player.prepare()");
    expect(serviceSource).toContain("KEY_PLAYBACK_SPEED");
    expect(restoreBody).toContain("player.setPlaybackParameters");
    expect(moduleManifest).toContain('android:process=":playback"');
    const taskRemovedBody = serviceSource.slice(serviceSource.indexOf("override fun onTaskRemoved"), serviceSource.indexOf("override fun onDestroy"));
    expect(taskRemovedBody).toContain("stopSelf()");
    expect(taskRemovedBody).toContain("it.stop()");
    expect(taskRemovedBody).toContain("it.clearMediaItems()");
    expect(taskRemovedBody).toContain("stopForeground(STOP_FOREGROUND_REMOVE)");
    expect(taskRemovedBody).toContain("getSystemService(android.app.NotificationManager::class.java)?.cancel(NOTIFICATION_ID)");
  });

  it("uses Player-derived playback controls and keeps favorite/close in the overflow slot", () => {
    expect(serviceSource).toContain("setMediaButtonPreferences(notificationButtons())");
    // Slots secundários são descartados pelo Media3 (CommandButton.
    // getCustomLayoutFromMediaButtonPreferences): só back/forward/overflow
    // chegam ao PlaybackStateCompat e ao customLayout da notificação.
    expect(serviceSource).not.toContain("SLOT_BACK_SECONDARY");
    expect(serviceSource).not.toContain("SLOT_FORWARD_SECONDARY");
    expect(serviceSource.match(/\.setSlots\(CommandButton\.SLOT_OVERFLOW\)/g)?.length).toBe(2);
    expect(serviceSource).not.toContain("setCustomLayout");
    expect(serviceSource).not.toContain("ICON_PREVIOUS");
    expect(serviceSource).not.toContain("ICON_PLAY");
    expect(serviceSource).not.toContain("ICON_NEXT");
    expect(serviceSource).toContain("SIX_FAVORITE");
    expect(serviceSource).toContain("SIX_CLOSE_NOTIFICATION");
    expect(serviceSource).toContain("session.broadcastCustomCommand(favoriteCommand, Bundle.EMPTY)");
    expect(serviceSource).toContain("stopForeground(STOP_FOREGROUND_REMOVE)");
    expect(serviceSource).toContain("refreshMediaNotification()");
    expect(serviceSource).toContain("onUpdateNotification(session, true)");
    expect(serviceSource).not.toContain("session.player.clearMediaItems()");
    expect(serviceSource).not.toContain("session.player.stop()");
    expect(media3ModuleSource).toContain('Events("onProgress", "onPlaybackState", "onTrackChanged", "onQueueEnded", "onAudioSample", "onFavoriteToggle")');
    expect(adapterSource).toContain('nativeModule.addListener("onFavoriteToggle"');
    expect(playerSource).toContain('audioPlayer.addListener("favoriteToggle"');
  });

  it("builds a media notification with artwork and the five visible actions", () => {
    expect(notificationProviderSource).toContain("MediaNotification.Provider");
    expect(notificationProviderSource).toContain("MediaStyleNotificationHelper.MediaStyle(mediaSession).setShowActionsInCompactView(0, 1, 2)");
    expect(notificationProviderSource).toContain(".setLargeIcon(loadArtwork(metadata))");
    expect(notificationProviderSource).toContain("metadata.artworkData");
    expect(notificationProviderSource).toContain("metadata.artworkUri");
    expect(notificationProviderSource).toContain('"${identity}:data:${data.size}:${data.contentHashCode()}"');
    expect(notificationProviderSource).toContain("R.drawable.ic_notification_play");
    expect(notificationProviderSource).toContain("R.drawable.ic_notification_pause");
    expect(notificationProviderSource).toContain("R.drawable.ic_notification_previous");
    expect(notificationProviderSource).toContain("R.drawable.ic_notification_next");
    expect(notificationProviderSource).toContain("SixPlaybackService.ACTION_FAVORITE");
    expect(notificationProviderSource).toContain("SixPlaybackService.ACTION_CLOSE");
    expect(notificationProviderSource).toContain("override fun handleCustomCommand(");
    expect(notificationProviderSource).toContain("service.closeFromNotification()");
    // A notificação exige o canal criado pelo provedor (contrato do Media3).
    expect(notificationProviderSource).toContain("createNotificationChannel(channel)");
    for (const icon of ["play", "pause", "previous", "next"]) {
      expect(existsSync(join(process.cwd(), `modules/six-media3/android/src/main/res/drawable/ic_notification_${icon}.xml`))).toBe(true);
    }
  });

  it("publishes the selected cover before the notification's initial metadata update", () => {
    expect(playerSource).toContain("const coverUri = await coverPromise;");
    expect(playerSource).toContain("{ ...item, ...track, uri: resolvedUri }");
    expect(playerSource).toContain("artwork: item.coverUri ?? \"\"");
    expect(playerSource).toContain("configureNativeQueue(nextTrack, uri, playModeRef.current");
    expect(playerSource).toContain("targetId: track.id");
    expect(notificationProviderSource).toContain("val data = metadata.artworkData");
  });

  it("resolves and persists artwork when the notification advances to an unenriched track", () => {
    expect(playerSource).toContain("readEmbeddedAudioMetadata(current.uri, true)");
    expect(playerSource).toContain("setTracks((items) => items.map((item) => item.id === current.id ? { ...item, ...withCover } : item))");
    expect(playerSource).toContain("persistMetadataCacheEntry(current.id, {");
    expect(playerSource).toContain("syncMediaControlMetadata(withCover");
  });

  it("bypasses the lyrics cache only for the track that was explicitly retried", () => {
    expect(playerSource).toContain("lyricsRetryTrackIdRef.current = activeTrackRef.current?.id ?? null");
    expect(playerSource).toContain("lyricsRetryTrackIdRef.current === lyricsTrackId");
    expect(playerSource).toContain("loadLyricsForTrack(lyricsTrack, { bypassCache })");
  });

  it("reduces background UI work while preserving the foreground playback service", () => {
    expect(media3ModuleSource).toContain('AsyncFunction("setProgressUpdatesEnabled")');
    expect(media3ModuleSource).toContain("if (!progressUpdatesEnabled || controller == null || progressRunnable != null) return");
    expect(adapterSource).toContain("setProgressUpdatesEnabled(enabled)");
    expect(playerSource).toContain('audioPlayer.setProgressUpdatesEnabled(nextState === "active")');
    expect(playerSource).toContain('appState !== "active"');
    expect(serviceSource).toContain("return START_NOT_STICKY");
    expect(serviceSource).toContain("STATE_PERSIST_INTERVAL_MS = 10_000L");
  });

  it("uses a square center-cropped notification icon even for small or non-square art", () => {
    expect(notificationProviderSource).toContain("Canvas(square).drawBitmap(source, null, bounds");
    expect(notificationProviderSource).toContain("Bitmap.createBitmap(ARTWORK_MAX_SIZE, ARTWORK_MAX_SIZE");
    expect(media3ModuleSource).toContain("canvas.drawBitmap(source, null, fillBounds, fillPaint)");
    expect(media3ModuleSource).not.toContain("fitRatio");
  });

  it("keeps the Six equalizer on the real ExoPlayer audio session", () => {
    expect(effectsSource).toContain("LoudnessEnhancer(audioSessionId)");
    expect(effectsSource).toContain("setTargetGain(500)");
    expect(effectsSource).toContain("Equalizer(0, audioSessionId)");
    expect(serviceSource).toContain("onAudioSessionIdChanged");
    expect(serviceSource).toContain("effects?.attach(");
  });

  it("controls the service through a MediaController with native queue and repeat modes", () => {
    expect(media3ModuleSource).toContain("MediaController.Builder(context, token)");
    expect(media3ModuleSource).toContain("SessionToken(context, ComponentName(context, SixPlaybackService::class.java))");
    // A fila nativa começa na posição informada, para trocar de modo sem
    // reiniciar a música que está tocando.
    expect(media3ModuleSource).toContain("player.setMediaItems(items, safeIndex, startPositionMs)");
    expect(media3ModuleSource).toContain("player.repeatMode = repeatMode.coerceIn(Player.REPEAT_MODE_OFF, Player.REPEAT_MODE_ALL)");
    expect(media3ModuleSource).toContain("AsyncFunction(\"setQueue\")");
    expect(media3ModuleSource).toContain("AsyncFunction(\"updateMetadata\")");
    expect(media3ModuleSource).toContain("player.replaceMediaItem(");
    expect(media3ModuleSource).toContain("fallbackArtworkUri()");
    expect(media3ModuleSource).toContain("mediaId.isNotEmpty()) targetIndex ?: -1 else player.currentMediaItemIndex");
    expect(media3ModuleSource).toContain("setArtworkData(null, null)");
    expect(media3ModuleSource).toContain("setArtworkData(it, null)");
    // A faixa que começa já leva a capa na fila: a notificação nasce preenchida.
    expect(media3ModuleSource).toContain("attachInitialArtwork(items, safeIndex)");
    expect(media3ModuleSource).toContain("setArtworkData(bytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)");
    // Bitmap pequeno o bastante para caber no Binder da MediaMetadataCompat.
    expect(media3ModuleSource).toContain("const val ARTWORK_SIZE = 384");
    expect(media3ModuleSource).toContain("Bitmap.createBitmap(ARTWORK_SIZE, ARTWORK_SIZE, Bitmap.Config.ARGB_8888)");
    expect(media3ModuleSource).toContain("inSampleSize = sampleSize");
    expect(media3ModuleSource).toContain("normalized.compress(Bitmap.CompressFormat.JPEG, 100, result)");
    expect(media3ModuleSource).toContain("val fillScale = maxOf(normalized.width.toFloat() / source.width, normalized.height.toFloat() / source.height)");
    expect(media3ModuleSource).toContain("canvas.drawBitmap(source, null, fillBounds, fillPaint)");
    expect(media3ModuleSource).toContain("emitState()");
    expect(media3ModuleSource).toContain("Events(\"onProgress\", \"onPlaybackState\", \"onTrackChanged\", \"onQueueEnded\", \"onAudioSample\", \"onFavoriteToggle\")");
  });

  it("opens the Android battery dialog directly, without an app screen before it", () => {
    expect(media3ModuleSource).toContain("Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS");
    expect(media3ModuleSource).toContain("Uri.parse(\"package:${context.packageName}\")");
    expect(media3ModuleSource).toContain("AsyncFunction(\"requestIgnoreBatteryOptimizations\")");
    expect(playerSource).toContain("requestIgnoreBatteryOptimizations()");
    expect(playerSource).not.toContain("setBackgroundPromptOpen");
    expect(playerSource).not.toContain("styles.permissionBackdrop");
    expect(playerSource).not.toContain("expo-intent-launcher");
  });

  it("drives the screen from the Media3 adapter instead of expo-audio", () => {
    expect(adapterSource).toContain('requireNativeModule<SixMedia3NativeModule>("SixMedia3")');
    expect(adapterSource).toContain("useSyncExternalStore");
    expect(adapterSource).toContain("async setNativeQueue(");
    expect(adapterSource).toContain("async updateMetadata(");
    expect(playerSource).toContain("getSixMedia3Player()");
    expect(playerSource).toContain("useMedia3Status(audioPlayer)");
    expect(playerSource).not.toContain("expo-audio");
    expect(playerSource).not.toContain("expo-media-control");
    expect(playerSource).not.toContain("setAudioModeAsync");
    expect(playerSource).not.toContain("setIsAudioActiveAsync");
    expect(configSource).not.toContain('"expo-audio"');
    expect(configSource).not.toContain('"expo-media-control"');
  });

  it("propagates metadata-only Media3 changes to the React adapter", () => {
    expect(adapterSource).toContain("next.mediaItemUri !== this.status.mediaItemUri");
    expect(adapterSource).toContain("next.mediaItemTitle !== this.status.mediaItemTitle");
    expect(adapterSource).toContain("next.mediaItemArtist !== this.status.mediaItemArtist");
  });

  it("keeps playWhenReady distinct from isPlaying while a seek is buffering", () => {
    expect(media3ModuleSource).toContain('"playWhenReady" to (player.playWhenReady && player.playbackState != Player.STATE_ENDED)');
    expect(media3ModuleSource).toContain('"playing" to player.isPlaying');
    expect(adapterSource).toContain("playWhenReady: payload.playWhenReady ?? payload.playing ?? previous.playWhenReady");
    expect(playerSource).toContain("const finalStatus = resumeAfterSeek && !next.playWhenReady");
    expect(playerSource).toContain("const visualPlaying = playIntent ?? transportCommandIntentRef.current ?? Boolean(status?.playWhenReady ?? status?.playing)");
    expect(playerSource).toContain("seekPlaybackWasPlaying.current = playIntentRef.current ?? Boolean(statusRef.current?.playWhenReady ?? statusRef.current?.playing)");
  });

  it("keeps a user pause authoritative while a new track is being prepared", () => {
    expect(playerSource).toContain("await audioPlayer.pause();\n          const previousSnapshot");
    expect(playerSource).toContain("{ autoPlay: false, queueSnapshot: requestedQueueSnapshot }");
    expect(playerSource).toContain("audioPlayer.replace({ uri }, false)");
    expect(playerSource).toContain("const autoPlayAllowed = () => isCurrentOperation() && userPausedOperationRef.current !== operationId;");
    expect(playerSource).toContain("if (pausedByUser) {\n          // Um play já enviado pode terminar depois do toque em pausar.");
    expect(playerSource).toContain("const pausedStatus = await audioPlayer.refreshStatus();");
  });

  it("syncs notification pause state before a playback-mode change can rebuild the queue", () => {
    expect(playerSource).toContain("const nativeIntent = Boolean(status?.playWhenReady ?? status?.playing);");
    expect(playerSource).toContain("backgroundPlaybackIntentRef.current = nativeIntent;");
    expect(playerSource).toContain("if (!playbackTransitionRef.current && playIntentRef.current === null)");
    expect(playerSource).toContain("autoPlay: backgroundPlaybackIntentRef.current || statusRef.current?.playWhenReady === true");
  });

  it("checks the native session on playback errors and restores a prior track paused", () => {
    expect(playerSource).toContain("const recoveryStatus = await audioPlayer.refreshStatus();");
    expect(playerSource).toContain("backgroundPlaybackIntentRef.current = recoveryStatus.playWhenReady;");
    expect(playerSource).toContain("void playTrack(previouslyLoadedTrack, { openPlayer: false, autoPlay: false });");
    expect(playerSource).not.toContain("void playAudioWithRetry(isCurrentOperation);");
  });

  it("keeps the three playback modes wired to the native repeat mode", () => {
    expect(playerSource).toContain("const nativeRepeatMode = mode === \"repeat\" ? 1 : mode === \"auto\" ? 2 : 0;");
    expect(playerSource).toContain("const queueTracks = playlistTracks;");
    expect(playerSource).toContain("return audioPlayer.setNativeQueue(");
    expect(playerSource).toContain("configureNativeQueueRef.current(current, current.uri!, playMode, {");
  });
});
