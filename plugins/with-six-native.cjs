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
  private val artworkUriCache = LinkedHashMap<String, String>(32, 0.75f, true)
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
  fun getBasicMetadata(uriString: String, promise: Promise) {
    executor.execute {
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(reactContext, Uri.parse(uriString))
        val result: WritableMap = Arguments.createMap()
        putIfPresent(result, "title", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE))
        putIfPresent(result, "artist", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST))
        putIfPresent(result, "album", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM))
        putIfPresent(result, "bitrate", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE))
        promise.resolve(result)
      } catch (_: Exception) {
        promise.resolve(Arguments.createMap())
      } finally {
        try { retriever.release() } catch (_: Exception) { }
      }
    }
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
        val stableArtwork = File(File(reactContext.filesDir, "album-covers"), "one-cover-\${stableHash(uriString)}.jpg")
        val legacyArtwork = File(File(reactContext.cacheDir, "album-covers"), "one-cover-\${stableHash(uriString)}.jpg")
        val cachedArtwork = artworkUriCache[uriString]?.let { File(it) }?.takeIf { it.exists() && it.length() > 0L }
          ?: stableArtwork.takeIf { it.exists() && it.length() > 0L }
          ?: legacyArtwork.takeIf { it.exists() && it.length() > 0L }
        if (cachedArtwork != null) {
          val cachedUri = Uri.fromFile(cachedArtwork).toString()
          artworkUriCache[uriString] = cachedUri
          result.putString("coverUri", cachedUri)
        }
        val picture = retriever.embeddedPicture
        if (cachedArtwork == null && picture != null && picture.isNotEmpty()) {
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
            // Capas descobertas pelo usuário precisam sobreviver à limpeza do
            // cache do Android e continuar legíveis pelo serviço :playback.
            val coverDirectory = File(reactContext.filesDir, "album-covers")
            if (!coverDirectory.exists()) coverDirectory.mkdirs()
            val cover = File(coverDirectory, "one-cover-\${stableHash(uriString)}.jpg")
            FileOutputStream(cover).use { output -> bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 100, output) }
            val coverUri = Uri.fromFile(cover).toString()
            artworkUriCache[uriString] = coverUri
            while (artworkUriCache.size > 128) artworkUriCache.remove(artworkUriCache.keys.first())
            result.putString("coverUri", coverUri)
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

function withSixNative(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const projectRoot = config.modRequest.projectRoot;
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

module.exports = withSixNative;
