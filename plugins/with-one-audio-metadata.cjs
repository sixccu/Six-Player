const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const moduleSource = `package com.app.onemusicplayer

import android.graphics.BitmapFactory
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

class OneAudioMetadataModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  private val executor = Executors.newSingleThreadExecutor()
  private val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var audioDeviceCallback: AudioDeviceCallback? = null
  private var routeReceiver: BroadcastReceiver? = null
  private var lastRouteConnected: Boolean? = null

  override fun getName(): String = "OneAudioMetadata"

  override fun initialize() {
    super.initialize()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      val callback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<AudioDeviceInfo>) = emitAudioRouteChanged()
        override fun onAudioDevicesRemoved(removedDevices: Array<AudioDeviceInfo>) = emitAudioRouteChanged()
      }
      audioDeviceCallback = callback
      audioManager.registerAudioDeviceCallback(callback, null)
    }
    routeReceiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) = emitAudioRouteChanged()
    }
    @Suppress("DEPRECATION")
    reactContext.registerReceiver(routeReceiver, IntentFilter(AudioManager.ACTION_HEADSET_PLUG))
    emitAudioRouteChanged()
  }

  @ReactMethod
  fun getLyrics(uriString: String, promise: Promise) {
    executor.execute {
      try {
        promise.resolve(readId3Lyrics(Uri.parse(uriString)))
      } catch (_: Exception) {
        promise.resolve(null)
      }
    }
  }
  private fun readId3Lyrics(uri: Uri): String? {
    val input = reactContext.contentResolver.openInputStream(uri) ?: return null
    input.use { stream ->
      val header = ByteArray(10)
      var headerRead = 0
      while (headerRead < header.size) {
        val count = stream.read(header, headerRead, header.size - headerRead)
        if (count <= 0) return null
        headerRead += count
      }
      if (header[0] != 0x49.toByte() || header[1] != 0x44.toByte() || header[2] != 0x33.toByte()) return null
      val version = header[3].toInt() and 0xff
      if (version !in 2..4) return null
      val tagSize = ((header[6].toInt() and 0x7f) shl 21) or
        ((header[7].toInt() and 0x7f) shl 14) or
        ((header[8].toInt() and 0x7f) shl 7) or
        (header[9].toInt() and 0x7f)
      if (tagSize <= 0 || tagSize > 8 * 1024 * 1024) return null
      val tag = ByteArray(tagSize)
      var tagRead = 0
      while (tagRead < tag.size) {
        val count = stream.read(tag, tagRead, tag.size - tagRead)
        if (count <= 0) break
        tagRead += count
      }
      val frameHeaderSize = if (version == 2) 6 else 10
      val idLength = if (version == 2) 3 else 4
      var offset = 0
      while (offset + frameHeaderSize <= tagRead) {
        val id = String(tag, offset, idLength, Charsets.ISO_8859_1)
        if (id.all { it == 0.toChar() }) break
        var frameSize = 0
        if (version == 2) {
          frameSize = ((tag[offset + 3].toInt() and 0xff) shl 16) or
            ((tag[offset + 4].toInt() and 0xff) shl 8) or
            (tag[offset + 5].toInt() and 0xff)
        } else if (version == 4) {
          frameSize = ((tag[offset + 4].toInt() and 0x7f) shl 21) or
            ((tag[offset + 5].toInt() and 0x7f) shl 14) or
            ((tag[offset + 6].toInt() and 0x7f) shl 7) or
            (tag[offset + 7].toInt() and 0x7f)
        } else {
          frameSize = ((tag[offset + 4].toInt() and 0xff) shl 24) or
            ((tag[offset + 5].toInt() and 0xff) shl 16) or
            ((tag[offset + 6].toInt() and 0xff) shl 8) or
            (tag[offset + 7].toInt() and 0xff)
        }
        if (frameSize <= 0 || frameSize > tagRead - offset - frameHeaderSize) break
        val payloadStart = offset + frameHeaderSize
        if ((id == "USLT" || id == "ULT") && frameSize > 4) {
          val encoding = tag[payloadStart].toInt() and 0xff
          val delimiterWidth = if (encoding == 1 || encoding == 2) 2 else 1
          var lyricsStart = payloadStart + 4
          while (lyricsStart + delimiterWidth <= payloadStart + frameSize) {
            val isDelimiter = tag[lyricsStart] == 0.toByte() &&
              (delimiterWidth == 1 || tag[lyricsStart + 1] == 0.toByte())
            if (isDelimiter) {
              lyricsStart += delimiterWidth
              break
            }
            lyricsStart += delimiterWidth
          }
          if (lyricsStart < payloadStart + frameSize) {
            var charset = Charsets.ISO_8859_1
            if (encoding == 1) charset = Charsets.UTF_16
            else if (encoding == 2) charset = Charsets.UTF_16BE
            else if (encoding == 3) charset = Charsets.UTF_8
            val lyrics = String(tag, lyricsStart, payloadStart + frameSize - lyricsStart, charset)
              .replace(0.toChar().toString(), "")
              .trim()
            if (lyrics.isNotEmpty()) return lyrics
          }
        }
        offset = payloadStart + frameSize
      }
    }
    return null
  }

  @ReactMethod
  fun getMetadata(uriString: String, promise: Promise) {
    executor.execute {
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(reactContext, Uri.parse(uriString))
        val result: WritableMap = Arguments.createMap()
        putIfPresent(result, "title", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE))
        putIfPresent(result, "artist", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST))
        putIfPresent(result, "album", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM))
        putIfPresent(result, "bitrate", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE))
        val picture = retriever.embeddedPicture
        if (picture != null && picture.isNotEmpty()) {
          // Do not decode a full-resolution embedded artwork just to extract
          // colours. A small sampled bitmap is enough and avoids large heap
          // spikes/OOMs on album art exported at 4K or higher.
          val bounds = BitmapFactory.Options()
          bounds.inJustDecodeBounds = true
          BitmapFactory.decodeByteArray(picture, 0, picture.size, bounds)
          val maxDimension = maxOf(bounds.outWidth, bounds.outHeight)
          var sampleSize = 1
          while (maxDimension / sampleSize > 1024) sampleSize *= 2
          val options = BitmapFactory.Options()
          options.inSampleSize = sampleSize
          options.inPreferredConfig = android.graphics.Bitmap.Config.ARGB_8888
          val bitmap = BitmapFactory.decodeByteArray(picture, 0, picture.size, options)
          if (bitmap != null) {
            // Persist only the sampled square-friendly source used by the UI and
            // notification. This prevents ImageView/blur from decoding a 4K
            // embedded original during a track change.
            val cover = File(reactContext.filesDir, "one-cover-\${stableHash(uriString)}.jpg")
            FileOutputStream(cover).use { output -> bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 94, output) }
            result.putString("coverUri", Uri.fromFile(cover).toString())
            val step = maxOf(1, maxOf(bitmap.width, bitmap.height) / 48)
            var red = 0L
            var green = 0L
            var blue = 0L
            var count = 0L
            var fallbackRed = 0L
            var fallbackGreen = 0L
            var fallbackBlue = 0L
            var fallbackCount = 0L
            // Coarse hue/saturation/value histogram used to recover a small
            // palette from the artwork instead of a single averaged colour.
            val bucketCounts = LongArray(144)
            val bucketRed = LongArray(144)
            val bucketGreen = LongArray(144)
            val bucketBlue = LongArray(144)
            val hsv = FloatArray(3)
            var y = 0
            while (y < bitmap.height) {
              var x = 0
              while (x < bitmap.width) {
                val pixel = bitmap.getPixel(x, y)
                val alpha = (pixel ushr 24) and 0xff
                val sampleRed = (pixel shr 16) and 0xff
                val sampleGreen = (pixel shr 8) and 0xff
                val sampleBlue = pixel and 0xff
                if (alpha > 20) {
                  fallbackRed += sampleRed
                  fallbackGreen += sampleGreen
                  fallbackBlue += sampleBlue
                  fallbackCount += 1
                  val maximum = maxOf(sampleRed, sampleGreen, sampleBlue)
                  val minimum = minOf(sampleRed, sampleGreen, sampleBlue)
                  val brightness = (sampleRed + sampleGreen + sampleBlue) / 3
                  if (maximum - minimum >= 18 && brightness in 28..238) {
                    red += sampleRed
                    green += sampleGreen
                    blue += sampleBlue
                    count += 1
                  }
                  android.graphics.Color.RGBToHSV(sampleRed, sampleGreen, sampleBlue, hsv)
                  if (hsv[2] >= 0.12f && hsv[1] >= 0.12f) {
                    val hueBucket = minOf(11, (hsv[0] / 30f).toInt())
                    val saturationBucket = minOf(2, (hsv[1] * 3f).toInt())
                    val valueBucket = minOf(2, (hsv[2] * 3f).toInt())
                    val bucket = (hueBucket * 12) + (saturationBucket * 3) + valueBucket
                    bucketCounts[bucket] += 1L
                    bucketRed[bucket] += sampleRed
                    bucketGreen[bucket] += sampleGreen
                    bucketBlue[bucket] += sampleBlue
                  }
                }
                x += step
              }
              y += step
            }
            if (count == 0L) {
              red = fallbackRed
              green = fallbackGreen
              blue = fallbackBlue
              count = fallbackCount
            }
            if (count > 0) {
              result.putString("dominantColor", "#%02x%02x%02x".format((red / count).toInt(), (green / count).toInt(), (blue / count).toInt()))
            }
            val ranked = ArrayList<Int>()
            for (bucket in 0 until 144) if (bucketCounts[bucket] > 0L) ranked.add(bucket)
            ranked.sortWith(Comparator { first, second ->
              val firstScore = bucketCounts[first] * (10L + (first % 3) * 4L)
              val secondScore = bucketCounts[second] * (10L + (second % 3) * 4L)
              secondScore.compareTo(firstScore)
            })
            val coverColors: WritableArray = Arguments.createArray()
            val selectedHues = ArrayList<Float>()
            val minimumSamples = maxOf(2L, fallbackCount / 400L)
            for (bucket in ranked) {
              if (selectedHues.size >= 5) break
              if (bucketCounts[bucket] < minimumSamples) continue
              val averageRed = (bucketRed[bucket] / bucketCounts[bucket]).toInt()
              val averageGreen = (bucketGreen[bucket] / bucketCounts[bucket]).toInt()
              val averageBlue = (bucketBlue[bucket] / bucketCounts[bucket]).toInt()
              android.graphics.Color.RGBToHSV(averageRed, averageGreen, averageBlue, hsv)
              val bucketHue = hsv[0]
              var tooClose = false
              for (existing in selectedHues) {
                val difference = if (existing > bucketHue) existing - bucketHue else bucketHue - existing
                val separation = if (difference < 180f) difference else 360f - difference
                if (separation < 32f) {
                  tooClose = true
                  break
                }
              }
              if (tooClose) continue
              selectedHues.add(bucketHue)
              coverColors.pushString("#%02x%02x%02x".format(averageRed, averageGreen, averageBlue))
            }
            if (coverColors.size() > 0) result.putArray("coverColors", coverColors)
            bitmap.recycle()
          }
        }
        promise.resolve(result)
      } catch (_: Exception) {
        promise.resolve(Arguments.createMap())
      } finally {
        try { retriever.release() } catch (_: Exception) { }
      }
    }
  }

  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
        promise.resolve(true)
        return
      }
      val powerManager = reactContext.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
      promise.resolve(powerManager.isIgnoringBatteryOptimizations(reactContext.packageName))
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getAudioRoute(promise: Promise) {
    try {
      promise.resolve(audioRouteMap())
    } catch (_: Exception) {
      promise.resolve(Arguments.createMap())
    }
  }

  private fun audioRouteMap(): WritableMap {
    val result = Arguments.createMap()
    val route = connectedAudioRoute()
    result.putBoolean("connected", route.first)
    if (route.second != null) result.putString("type", route.second)
    return result
  }

  private fun connectedAudioRoute(): Pair<Boolean, String?> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return Pair(false, null)
    val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    val device = outputs.firstOrNull { info ->
      when (info.type) {
        AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        AudioDeviceInfo.TYPE_WIRED_HEADSET,
        AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
        AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
        AudioDeviceInfo.TYPE_USB_HEADSET -> true
        else -> false
      }
    }
    val type = when (device?.type) {
      AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "bluetooth"
      AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired"
      else -> null
    }
    return Pair(device != null, type)
  }

  private fun emitAudioRouteChanged() {
    val route = connectedAudioRoute()
    if (lastRouteConnected == route.first && lastRouteConnected != null) return
    lastRouteConnected = route.first
    val payload = audioRouteMap()
    reactContext.runOnUiQueueThread {
      if (reactContext.hasActiveCatalystInstance()) {
        reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("oneAudioRouteChanged", payload)
      }
    }
  }

  private fun putIfPresent(result: WritableMap, key: String, value: String?) {
    val cleaned = value?.trim()
    if (!cleaned.isNullOrEmpty()) result.putString(key, cleaned)
  }

  private fun stableHash(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).take(12).joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }

  override fun invalidate() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) audioDeviceCallback?.let { audioManager.unregisterAudioDeviceCallback(it) }
    routeReceiver?.let {
      try { reactContext.unregisterReceiver(it) } catch (_: Exception) { }
    }
    audioDeviceCallback = null
    routeReceiver = null
    executor.shutdownNow()
    super.invalidate()
  }
}
`;

const packageSource = `package com.app.onemusicplayer

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class OneAudioMetadataPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = listOf(OneAudioMetadataModule(reactContext))
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = listOf(SpicyDynamicBackgroundManager())
}
`;

function patchExpoAudioPlayer(projectRoot) {
  const playerPath = path.join(projectRoot, "node_modules/expo-audio/android/src/main/java/expo/modules/audio/AudioPlayer.kt");
  const modulePath = path.join(projectRoot, "node_modules/expo-audio/android/src/main/java/expo/modules/audio/AudioModule.kt");
  if (!fs.existsSync(playerPath) || !fs.existsSync(modulePath)) return;
  let player = fs.readFileSync(playerPath, "utf8");
  let module = fs.readFileSync(modulePath, "utf8");
  const patch = (source, oldValue, newValue) => source.includes(newValue) ? source : source.includes(oldValue) ? source.replace(oldValue, newValue) : source;
  player = patch(player, 'import android.content.Context\n', 'import android.content.Context\nimport android.content.Intent\n');
  player = patch(player, '    .setAudioAttributes(AudioAttributes.DEFAULT, false)\n', '    .setAudioAttributes(AudioAttributes.DEFAULT, false)\n    .setWakeMode(C.WAKE_MODE_LOCAL)\n');
  player = patch(player, '  fun setMediaSource(source: MediaSource) {\n    ref.setMediaSource(source)\n    ref.prepare()\n    startUpdating()\n  }\n', `  fun setMediaSource(source: MediaSource) {
    ref.setMediaSource(source)
    ref.repeatMode = Player.REPEAT_MODE_OFF
    ref.prepare()
    startUpdating()
  }

  /** Queue owned by the same ExoPlayer instance as expo-audio. */
  fun setNativeQueue(queueJson: String, startIndex: Int, repeatMode: Int) {
    val queue = org.json.JSONArray(queueJson)
    val items = mutableListOf<MediaItem>()
    for (index in 0 until queue.length()) {
      val entry = queue.optJSONObject(index) ?: continue
      val uri = entry.optString("uri", "")
      if (uri.isBlank()) continue
      val metadata = androidx.media3.common.MediaMetadata.Builder()
        .setTitle(entry.optString("title", "Six Player"))
        .setArtist(entry.optString("artist", ""))
        .setAlbumTitle(entry.optString("album", "Six Player"))
        .apply {
          val artwork = entry.optString("artwork", "")
          if (artwork.isNotBlank()) setArtworkUri(android.net.Uri.parse(artwork))
        }
        .build()
      items.add(MediaItem.Builder().setMediaId(entry.optString("id", index.toString())).setUri(uri).setMediaMetadata(metadata).build())
    }
    if (items.isEmpty()) return
    ref.setMediaItems(items, startIndex.coerceIn(0, items.lastIndex), 0L)
    ref.repeatMode = when (repeatMode) { 1 -> Player.REPEAT_MODE_ONE; 2 -> Player.REPEAT_MODE_ALL; else -> Player.REPEAT_MODE_OFF }
    ref.prepare()
    startUpdating()
  }
`);
  player = patch(player, '      "didJustFinish" to (ref.playbackState == Player.STATE_ENDED),\n', '      "didJustFinish" to (ref.playbackState == Player.STATE_ENDED),\n      "mediaItemIndex" to ref.currentMediaItemIndex,\n      "mediaItemUri" to (ref.currentMediaItem?.localConfiguration?.uri?.toString() ?: ""),\n');
  player = patch(player, '    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {\n      playerScope.launch {\n', `    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
      val itemMetadata = mediaItem?.mediaMetadata
      if (itemMetadata != null) {
        context.sendBroadcast(Intent("com.app.onemusicplayer.NATIVE_QUEUE_METADATA").apply {
          setPackage(context.packageName)
          putExtra("title", itemMetadata.title?.toString() ?: "Six Player")
          putExtra("artist", itemMetadata.artist?.toString() ?: "")
          putExtra("album", itemMetadata.albumTitle?.toString() ?: "Six Player")
          putExtra("oneTrackId", mediaItem.mediaId)
          putExtra("artworkUri", itemMetadata.artworkUri?.toString() ?: "")
          putExtra("duration", if (ref.duration == C.TIME_UNSET) 0.0 else ref.duration / 1000.0)
        })
      }
      playerScope.launch {
`);
  module = patch(module, '      Function("replace") { player: AudioPlayer, source: AudioSource ->\n', `      Function("setNativeQueue") { player: AudioPlayer, queueJson: String, startIndex: Int, repeatMode: Int ->
        runOnMain { player.setNativeQueue(queueJson, startIndex, repeatMode) }
      }

      Function("replace") { player: AudioPlayer, source: AudioSource ->
`);
  // Bridge teardown is not an explicit playback stop. React Native can
  // recreate its bridge while the foreground media service is still playing.
  module = patch(module, '    OnDestroy {\n      appContext.mainQueue.launch {\n        releaseAudioFocus()\n        players.values.forEach {\n          it.ref.stop()\n        }\n\n        recorders.values.forEach {\n          it.stopRecording()\n        }\n\n        AudioControlsService.clearSession()\n      }\n    }\n', '    OnDestroy {\n      appContext.mainQueue.launch {\n        releaseAudioFocus()\n        // Do not stop the ExoPlayer here. The foreground media service owns\n        // playback while the UI is backgrounded.\n        recorders.values.forEach {\n          it.stopRecording()\n        }\n      }\n    }\n');
  fs.writeFileSync(playerPath, player);
  fs.writeFileSync(modulePath, module);
}

function patchMediaControlService(projectRoot) {
  const servicePath = path.join(
    projectRoot,
    "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol/MediaPlaybackService.kt",
  );
  if (!fs.existsSync(servicePath)) return;

  let source = fs.readFileSync(servicePath, "utf8");
  let changed = false;
  const normalizedSource = source.replace(
    /(import android\.content\.IntentFilter\n[\s\S]*?)import android\.content\.IntentFilter\n/,
    "$1",
  );
  if (normalizedSource !== source) {
    source = normalizedSource;
    changed = true;
  }
  const apply = (oldValue, newValue) => {
    if (source.includes(newValue)) return;
    if (!source.includes(oldValue)) return;
    source = source.replace(oldValue, newValue);
    changed = true;
  };
  apply('    private const val EMPTY_MEDIA_ROOT_ID = "empty_root"\n', '    private const val EMPTY_MEDIA_ROOT_ID = "empty_root"\n    private const val ACTION_NATIVE_QUEUE_METADATA = "com.app.onemusicplayer.NATIVE_QUEUE_METADATA"\n');
  apply('  private var compactCapabilities: List<String>? = null\n', `  private var compactCapabilities: List<String>? = null
  private val nativeQueueMetadataReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action != ACTION_NATIVE_QUEUE_METADATA) return
      val metadata = hashMapOf<String, Any>()
      intent.getStringExtra("title")?.let { metadata["title"] = it }
      intent.getStringExtra("artist")?.let { metadata["artist"] = it }
      intent.getStringExtra("album")?.let { metadata["album"] = it }
      intent.getStringExtra("oneTrackId")?.let { metadata["oneTrackId"] = it }
      intent.getStringExtra("artworkUri")?.let { uri -> if (uri.isNotBlank()) metadata["artwork"] = hashMapOf<String, Any>("uri" to uri) }
      metadata["duration"] = intent.getDoubleExtra("duration", 0.0)
      if (metadata["title"] != null) updateMetadata(metadata)
    }
  }
`);
  apply('      registerMediaActionReceiver()\n', '      registerMediaActionReceiver()\n      if (Build.VERSION.SDK_INT >= 33) registerReceiver(nativeQueueMetadataReceiver, IntentFilter(ACTION_NATIVE_QUEUE_METADATA), RECEIVER_NOT_EXPORTED) else registerReceiver(nativeQueueMetadataReceiver, IntentFilter(ACTION_NATIVE_QUEUE_METADATA))\n');
  apply('    unregisterReceiver(mediaActionReceiver)\n', '    unregisterReceiver(mediaActionReceiver)\n    try { unregisterReceiver(nativeQueueMetadataReceiver) } catch (_: Exception) {}\n');
  apply("import android.os.IBinder\n", "import android.os.IBinder\nimport android.os.PowerManager\n");
  apply(
    "  private var currentPlaybackRate = 1.0f // Default 1.0x speed\n",
    "  private var currentPlaybackRate = 1.0f // Default 1.0x speed\n  private var playbackWakeLock: PowerManager.WakeLock? = null\n",
  );
  apply(
    "  override fun onDestroy() {\n    super.onDestroy()\n",
    "  override fun onDestroy() {\n    releasePlaybackWakeLock()\n    super.onDestroy()\n",
  );
  apply(
    "    updatePlaybackState()\n    updateNotification()\n  }\n\n  private fun updatePlaybackState() {",
    "    syncPlaybackWakeLock()\n    updatePlaybackState()\n    updateNotification()\n  }\n\n  private fun syncPlaybackWakeLock() {\n    val shouldHold = currentPlaybackState == PlaybackStateCompat.STATE_PLAYING && currentPlaybackRate > 0f\n    if (shouldHold) {\n      val lock = playbackWakeLock ?: (getSystemService(Context.POWER_SERVICE) as PowerManager)\n        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, \"$packageName:media-playback\")\n        .apply { setReferenceCounted(false) }\n        .also { playbackWakeLock = it }\n      if (!lock.isHeld) lock.acquire()\n    } else {\n      releasePlaybackWakeLock()\n    }\n  }\n\n  private fun releasePlaybackWakeLock() {\n    playbackWakeLock?.let { if (it.isHeld) it.release() }\n    playbackWakeLock = null\n  }\n\n  private fun updatePlaybackState() {",
  );
  const cleanShuffle = source
    .replace(/\n\s+const val ACTION_SHUFFLE = "expo.modules.mediacontrol.SHUFFLE"/g, "")
    .replace(/\n\s+ACTION_SHUFFLE -> sendEventToModule\("shuffle", null\)/g, "")
    .replace(/\n\s+addAction\(ACTION_SHUFFLE\)/g, "")
    .replace(/, "shuffle"/g, "")
    .replace(/\n\s+"shuffle" -> \{[\s\S]*?\n\s+\}\n/g, "\n");
  if (cleanShuffle !== source) {
    source = cleanShuffle;
    changed = true;
  }

  // Recent-app removal must not be treated as an explicit stop request.
  const withoutTaskRemoval = source.replace(
    /\n\s+override fun onTaskRemoved\(rootIntent: Intent\?\) \{[\s\S]*?\n\s+\}\n(?=\s+override fun onDestroy)/,
    "\n",
  );
  if (withoutTaskRemoval !== source) {
    source = withoutTaskRemoval;
    changed = true;
  }
  const stickySource = source.replace(/return START_NOT_STICKY/g, "return START_STICKY");
  if (stickySource !== source) {
    source = stickySource;
    changed = true;
  }
  const validFallback = source
    .replace(/PlaybackStateCompat\.ACTION_REWIND\s+or\s+\n\s*PlaybackStateCompat\.ACTION_SET_RATING/g, "PlaybackStateCompat.ACTION_REWIND")
    .replace(/PlaybackStateCompat\.ACTION_REWIND\s+or\s*\n\s*\)/g, "PlaybackStateCompat.ACTION_REWIND\n    )");
  if (validFallback !== source) {
    source = validFallback;
    changed = true;
  }
  const cleanMalformedAction = source.replace(
    /\n\s+builder\.addAction\(\s*\n\s+\)\n\s+\}\n(?=\s+"skipForward")/,
    "\n",
  );
  if (cleanMalformedAction !== source) {
    source = cleanMalformedAction;
    changed = true;
  }
  const cleanSetRating = source.replace(
    /\n\s+"setRating" -> PlaybackStateCompat\.ACTION_SET_RATING/g,
    "",
  );
  if (cleanSetRating !== source) {
    source = cleanSetRating;
    changed = true;
  }
  apply(
    '  private fun updateNotification() {\n',
    '  private fun updateNotification() {\n'
      + '    val notificationGeneration = ++this.notificationGeneration\n',
  );
  apply(
    '            val notification = withContext(Dispatchers.IO) {\n              createNotification()\n            }\n',
    '            val notification = withContext(Dispatchers.IO) {\n              createNotification()\n            }\n'
      + '            if (notificationGeneration != this@MediaPlaybackService.notificationGeneration) return@launch\n',
  );
  apply(
    '            withContext(Dispatchers.Main) {\n              if (isForegroundService) {',
    '            withContext(Dispatchers.Main) {\n'
      + '              if (notificationGeneration != this@MediaPlaybackService.notificationGeneration) return@withContext\n'
      + '              if (isForegroundService) {',
  );
  apply(
    '  override fun onCreate() {\n    super.onCreate()\n',
    '  override fun onCreate() {\n    super.onCreate()\n    println("one: MediaPlaybackService MediaSession created")\n',
  );
  apply(
    '  override fun onDestroy() {\n    super.onDestroy()\n',
    '  override fun onDestroy() {\n    super.onDestroy()\n    println("one: MediaPlaybackService MediaSession destroying")\n',
  );
  apply(
    '        sendEventToModule("nextTrack", null)\n',
    '        println("one: MediaSession nextTrack")\n        sendEventToModule("nextTrack", null)\n',
  );
  apply(
    '        sendEventToModule("previousTrack", null)\n',
    '        println("one: MediaSession previousTrack")\n        sendEventToModule("previousTrack", null)\n',
  );
  apply(
    '  fun updateMetadata(metadata: Map<String, Any>) {\n    val generation = ++metadataGeneration\n',
    '  fun updateMetadata(metadata: Map<String, Any>) {\n    val generation = ++metadataGeneration\n'
      + '    println("one: metadata title=${metadata["title"]} artist=${metadata["artist"]} artwork=${metadata.containsKey("artwork")} generation=$generation")\n',
  );
  apply(
    '  fun updatePlaybackState(state: Int, position: Double?, playbackRate: Double?) {\n',
    '  fun updatePlaybackState(state: Int, position: Double?, playbackRate: Double?) {\n'
      + '    println("one: playback state=$state position=$position duration=${mediaMetadata?.getLong(MediaMetadataCompat.METADATA_KEY_DURATION)?.div(1000) ?: 0} rate=$playbackRate")\n',
  );
  apply(
    '    mediaSession.setPlaybackState(stateBuilder.build())\n',
    '    mediaSession.setPlaybackState(stateBuilder.build())\n'
      + '    println("one: MediaSession state updated=$currentPlaybackState positionMs=$currentPosition rate=$currentPlaybackRate")\n',
  );

  apply(
    '        currentPlaybackState = PlaybackStateCompat.STATE_PLAYING\n        updatePlaybackState()\n        sendEventToModule("play", null)\n',
    '        // JavaScript controls the real expo-audio player; its status callback\n'
      + '        // is the only source allowed to publish the resulting state.\n'
      + '        println("one: MediaSession play requested")\n'
      + '        sendEventToModule("play", null)\n',
  );
  apply(
    '        currentPlaybackState = PlaybackStateCompat.STATE_PAUSED\n        updatePlaybackState()\n        sendEventToModule("pause", null)\n',
    '        // Do not mark the session paused until expo-audio confirms it.\n'
      + '        println("one: MediaSession pause requested")\n'
      + '        sendEventToModule("pause", null)\n',
  );
  apply(
    '  private var artworkLoadJob: Job? = null // Cancel stale artwork loads on track change\n',
    '  private var artworkLoadJob: Job? = null // Cancel stale artwork loads on track change\n'
      + '  private var metadataGeneration = 0L\n',
  );
  apply(
    '  private var metadataGeneration = 0L\n',
    '  private var metadataGeneration = 0L\n'
      + '  private var notificationGeneration = 0L\n',
  );
  apply(
    '  fun updateMetadata(metadata: Map<String, Any>) {\n',
    '  fun updateMetadata(metadata: Map<String, Any>) {\n'
      + '    val generation = ++metadataGeneration\n',
  );
  apply(
    '            // Always update metadata, with or without artwork\n'
      + '            mediaMetadata = builder.build()\n',
    '            // Ignore artwork that finished loading after a newer track was selected.\n'
      + '            if (generation != metadataGeneration) return@launch\n'
      + '            // Always update metadata, with or without artwork\n'
      + '            mediaMetadata = builder.build()\n',
  );
  apply(
    '    metadata["album"]?.let { builder.putString(MediaMetadataCompat.METADATA_KEY_ALBUM, it.toString()) }\n',
    '    metadata["album"]?.let { builder.putString(MediaMetadataCompat.METADATA_KEY_ALBUM, it.toString()) }\n'
      + '    metadata["title"]?.let { builder.putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE, it.toString()) }\n'
      + '    metadata["artist"]?.let { builder.putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE, it.toString()) }\n',
  );
  apply(
    '    // Handle artwork\n',
    '    // Publish the new text immediately so next/previous from the background\n'
      + '    // cannot leave the notification showing the previous track. The fresh\n'
      + '    // builder also clears the previous album art before the async load.\n'
      + '    mediaMetadata = builder.build()\n'
      + '    mediaSession.setMetadata(mediaMetadata)\n'
      + '    updateNotification()\n\n'
      + '    // Handle artwork\n',
  );
  apply(
    '      .setContentTitle(mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_TITLE) ?: "Unknown")\n'
      + '      .setContentText(mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_ARTIST) ?: "Unknown Artist")\n',
    '      .setContentTitle(mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_DISPLAY_TITLE)?.takeIf { it.isNotBlank() } ?: mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_TITLE)?.takeIf { it.isNotBlank() } ?: "Six Player")\n'
      + '      .setContentText(mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_DISPLAY_SUBTITLE)?.takeIf { it.isNotBlank() } ?: mediaMetadata?.getString(MediaMetadataCompat.METADATA_KEY_ARTIST)?.takeIf { it.isNotBlank() } ?: "Pronto para tocar")\n',
  );
  apply(
    '            android.R.drawable.ic_media_pause,\n            "Stop",\n',
    '            android.R.drawable.ic_menu_close_clear_cancel,\n            "Fechar",\n',
  );
  apply(
    '  private suspend fun loadArtwork(uri: String): Bitmap? {\n',
    '  private fun fitNotificationArtwork(bitmap: Bitmap): Bitmap {\n'
      + '    return try {\n'
      + '      val side = minOf(bitmap.width, bitmap.height)\n'
      + '      val left = (bitmap.width - side) / 2\n'
      + '      val top = (bitmap.height - side) / 2\n'
      + '      val square = Bitmap.createBitmap(bitmap, left, top, side, side)\n'
      + '      if (square.width == 512) square else Bitmap.createScaledBitmap(square, 512, 512, true)\n'
      + '    } catch (_: Exception) { bitmap }\n'
      + '  }\n\n'
      + '  private suspend fun loadArtwork(uri: String): Bitmap? {\n',
  );
  const fittedArtwork = source.replace(
    /builder\.putBitmap\(MediaMetadataCompat\.METADATA_KEY_ALBUM_ART, bitmap\)/g,
    "builder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, fitNotificationArtwork(bitmap))",
  );
  if (fittedArtwork !== source) {
    source = fittedArtwork;
    changed = true;
  }
  apply(
    '        } else {\n          // Load local artwork\n          contentResolver.openInputStream(android.net.Uri.parse(uri))?.use { inputStream ->\n',
    '        } else if (uri.startsWith("file://")) {\n'
      + '          android.graphics.BitmapFactory.decodeFile(android.net.Uri.parse(uri).path, android.graphics.BitmapFactory.Options().apply { inSampleSize = 1; inPreferredConfig = android.graphics.Bitmap.Config.RGB_565 })\n'
      + '        } else {\n'
      + '          // Load local artwork\n          contentResolver.openInputStream(android.net.Uri.parse(uri))?.use { inputStream ->\n',
  );
  const normalizedLocalArtwork = source.replace(
    /(?:        } else if \(uri\.startsWith\("file:\/\/"\)\) \{\n          android\.graphics\.BitmapFactory\.decodeFile\([^\n]+\)\n)+/g,
    '        } else if (uri.startsWith("file://")) {\n'
      + '          android.graphics.BitmapFactory.decodeFile(android.net.Uri.parse(uri).path, android.graphics.BitmapFactory.Options().apply { inSampleSize = 1; inPreferredConfig = android.graphics.Bitmap.Config.RGB_565 })\n',
  );
  if (normalizedLocalArtwork !== source) {
    source = normalizedLocalArtwork;
    changed = true;
  }
  const sampledArtwork = source.replace(
    'android.graphics.BitmapFactory.decodeStream(inputStream)',
    'android.graphics.BitmapFactory.decodeStream(inputStream, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = 2; inPreferredConfig = android.graphics.Bitmap.Config.RGB_565 })',
  );
  if (sampledArtwork !== source) {
    source = sampledArtwork;
    changed = true;
  }

  const seenNativeFields = new Set();
  const deduplicated = source.split("\n").filter((line) => {
    if (line.trim() === "private var metadataGeneration = 0L" || line.trim() === "private var notificationGeneration = 0L") {
      if (seenNativeFields.has(line.trim())) return false;
      seenNativeFields.add(line.trim());
    }
    return true;
  }).join("\n");
  if (deduplicated !== source) {
    source = deduplicated;
    changed = true;
  }

  const withoutStaleVolatileAnnotations = source.replace(
    /(?:^[ \t]*@Volatile\n)+(?=[ \t]*private var (?:metadataGeneration|notificationGeneration)\b)/gm,
    "",
  );
  if (withoutStaleVolatileAnnotations !== source) {
    source = withoutStaleVolatileAnnotations;
    changed = true;
  }

  if (changed) fs.writeFileSync(servicePath, source);
}

function patchMediaControlModule(projectRoot) {
  const modulePath = path.join(
    projectRoot,
    "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol/ExpoMediaControlModule.kt",
  );
  if (!fs.existsSync(modulePath)) return;

  let source = fs.readFileSync(modulePath, "utf8");
  let changed = false;
  const apply = (oldValue, newValue) => {
    if (source.includes(newValue)) return;
    if (!source.includes(oldValue)) return;
    source = source.replace(oldValue, newValue);
    changed = true;
  };
  apply(
    "import java.util.concurrent.ConcurrentHashMap\n",
    "import java.util.concurrent.ConcurrentHashMap\nimport java.util.concurrent.ConcurrentLinkedQueue\n",
  );
  apply(
    "    private var moduleInstance: ExpoMediaControlModule? = null\n",
    "    private var moduleInstance: ExpoMediaControlModule? = null\n"
      + "    // one:queued-media-events\n"
      + "    private val pendingMediaEvents = ConcurrentLinkedQueue<Pair<String, Map<String, Any>?>>()\n",
  );
  apply(
    "        moduleInstance?.handleMediaCommand(command, data)\n",
    "        val instance = moduleInstance\n"
      + "        if (instance == null || !instance.isControlsEnabled) pendingMediaEvents.offer(Pair(command, data)) else instance.handleMediaCommand(command, data)\n",
  );
  const keepMediaServiceOnBridgeDestroy = '    OnDestroy {\n      try {\n'
    + '        // React bridge teardown is not an explicit request to stop audio.\n'
    + '        isControlsEnabled = false\n'
    + '        if (moduleInstance === this@ExpoMediaControlModule) moduleInstance = null\n'
    + '        if (isServiceBound) {\n'
    + '          try { appContext.reactContext?.unbindService(serviceConnection) } catch (_: Exception) { }\n'
    + '          isServiceBound = false\n'
    + '        }\n'
    + '        mediaService = null\n'
    + '        mediaSession = null\n'
    + '        moduleScope.cancel()\n';
  apply(
    '    OnDestroy {\n      try {\n        if (isControlsEnabled) {\n          disableMediaControls()\n        }\n        moduleInstance = null\n        println("🤖 ExpoMediaControl module destroyed")\n',
    keepMediaServiceOnBridgeDestroy + '        println("🤖 ExpoMediaControl module destroyed; foreground playback retained")\n',
  );
  apply(
    '    OnDestroy {\n      try {\n        if (isControlsEnabled) {\n          disableMediaControls()\n        }\n        println("🤖 ExpoMediaControl module destroyed and cleaned up")\n',
    keepMediaServiceOnBridgeDestroy + '        println("🤖 ExpoMediaControl module destroyed; foreground playback retained")\n',
  );
  apply(
    '        moduleInstance = this@ExpoMediaControlModule\n        println("🤖 ExpoMediaControl module created")\n',
    '        moduleInstance = this@ExpoMediaControlModule\n'
      + '        println("🤖 ExpoMediaControl module created")\n',
  );
  apply(
    "        isControlsEnabled = true\n",
    "        isControlsEnabled = true\n"
      + "        while (true) {\n"
      + "          val pending = pendingMediaEvents.poll() ?: break\n"
      + "          handleMediaCommand(pending.first, pending.second)\n"
      + "        }\n",
  );
  if (changed) fs.writeFileSync(modulePath, source);
}

function patchDependencyManifests(projectRoot) {
  const asyncStorageManifest = path.join(
    projectRoot,
    "node_modules/@react-native-async-storage/async-storage/android/src/main/AndroidManifest.xml",
  );
  if (fs.existsSync(asyncStorageManifest)) {
    const source = fs.readFileSync(asyncStorageManifest, "utf8");
    const cleaned = source.replace(/\s+package="[^"]+"/, "");
    if (cleaned !== source) fs.writeFileSync(asyncStorageManifest, cleaned);
  }

  const fileSystemManifest = path.join(
    projectRoot,
    "node_modules/expo-file-system/android/src/main/AndroidManifest.xml",
  );
  if (fs.existsSync(fileSystemManifest)) {
    const source = fs.readFileSync(fileSystemManifest, "utf8");
    const cleaned = source
      .replace(/\s+xmlns:tools="http:\/\/schemas\.android\.com\/tools"/, "")
      .replace(/\s+tools:replace="android:authorities"/, "");
    if (cleaned !== source) fs.writeFileSync(fileSystemManifest, cleaned);
  }
}

function withOneAudioMetadata(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const projectRoot = config.modRequest.projectRoot;
    patchMediaControlService(projectRoot);
    patchMediaControlModule(projectRoot);
    patchExpoAudioPlayer(projectRoot);
    patchDependencyManifests(projectRoot);
    const packageDir = path.join(config.modRequest.platformProjectRoot, "app/src/main/java/com/app/onemusicplayer");
    fs.mkdirSync(packageDir, { recursive: true });
    const rendererSourceDir = path.join(projectRoot, "native/android");
    for (const fileName of [
      "DynamicBackgroundRenderer.kt",
      "KawarpBackground.kt",
      "KawarpBlurCore.kt",
      "KawarpEngine.kt",
      "SpicyDynamicBackgroundManager.kt",
      "SpicyDynamicBackgroundView.kt",
      "StackBlur.kt",
    ]) {
      const sourcePath = path.join(rendererSourceDir, fileName);
      if (!fs.existsSync(sourcePath)) throw new Error(`Missing Spicy background source: ${sourcePath}`);
      fs.copyFileSync(sourcePath, path.join(packageDir, fileName));
    }
    fs.writeFileSync(path.join(packageDir, "OneAudioMetadataModule.kt"), moduleSource);
    fs.writeFileSync(path.join(packageDir, "OneAudioMetadataPackage.kt"), packageSource);

    const applicationPath = path.join(packageDir, "MainApplication.kt");
    if (fs.existsSync(applicationPath)) {
      const application = fs.readFileSync(applicationPath, "utf8");
      if (!application.includes("add(OneAudioMetadataPackage())")) {
        const marker = "              // Packages that cannot be autolinked yet can be added manually here, for example:\n";
        const updated = application.includes(marker)
          ? application.replace(marker, `${marker}              add(OneAudioMetadataPackage())\n`)
          : application.replace("            PackageList(this).packages.apply {", "            PackageList(this).packages.apply {\n              add(OneAudioMetadataPackage())");
        fs.writeFileSync(applicationPath, updated);
      }
    }
    return config;
  }]);
}

module.exports = withOneAudioMetadata;
module.exports.patchMediaControlService = patchMediaControlService;
module.exports.patchMediaControlModule = patchMediaControlModule;
module.exports.patchDependencyManifests = patchDependencyManifests;
module.exports.patchExpoAudioPlayer = patchExpoAudioPlayer;
