const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const moduleSource = `package com.app.onemusicplayer

import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

class OneAudioMetadataModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  private val executor = Executors.newSingleThreadExecutor()

  override fun getName(): String = "OneAudioMetadata"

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
        val picture = retriever.embeddedPicture
        if (picture != null && picture.isNotEmpty()) {
          val extension = if (picture.size >= 8 && picture[0] == 0x89.toByte() && picture[1] == 0x50.toByte() && picture[2] == 0x4e.toByte() && picture[3] == 0x47.toByte()) "png" else "jpg"
          val cover = File(reactContext.filesDir, "one-cover-\${stableHash(uriString)}.\$extension")
          if (!cover.exists() || cover.length() != picture.size.toLong()) FileOutputStream(cover).use { it.write(picture) }
          result.putString("coverUri", Uri.fromFile(cover).toString())
          val bitmap = BitmapFactory.decodeByteArray(picture, 0, picture.size)
          if (bitmap != null) {
            val step = maxOf(1, maxOf(bitmap.width, bitmap.height) / 24)
            var red = 0L
            var green = 0L
            var blue = 0L
            var count = 0L
            var fallbackRed = 0L
            var fallbackGreen = 0L
            var fallbackBlue = 0L
            var fallbackCount = 0L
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

  private fun putIfPresent(result: WritableMap, key: String, value: String?) {
    val cleaned = value?.trim()
    if (!cleaned.isNullOrEmpty()) result.putString(key, cleaned)
  }

  private fun stableHash(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).take(12).joinToString("") { "%02x".format(it) }

  override fun invalidate() {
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
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
`;

function withOneAudioMetadata(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const projectRoot = config.modRequest.projectRoot;
    const packageDir = path.join(config.modRequest.platformProjectRoot, "app/src/main/java/com/app/onemusicplayer");
    fs.mkdirSync(packageDir, { recursive: true });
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
