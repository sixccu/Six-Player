package com.app.onemusicplayer

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.Choreographer
import android.view.View
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max

/**
 * Native view adapter for the Spicy Player dynamic background. API 33+ uses the
 * original Kawarp AGSL pipeline; older Android releases use the source project's
 * original rotating-circles/StackBlur renderer. It intentionally renders no UI.
 */
internal class SpicyDynamicBackgroundView(context: Context) : View(context), Choreographer.FrameCallback {
  private val renderer = DynamicBackgroundRenderer()
  private val kawarp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) KawarpBackground() else null
  private val workGeneration = AtomicInteger(0)
  private var coverUri: String? = null
  private var playing = true
  private var animationEnabled = true
  private var lastFrameNanos = 0L
  private var legacyRotation = 0f
  private var legacyTransitionStartedAt = 0L
  private var disposed = false

  init {
    setLayerType(View.LAYER_TYPE_HARDWARE, null)
    setBackgroundColor(Color.BLACK)
    startFrameLoopIfVisible()
  }

  fun setCoverUri(value: String?) {
    if (coverUri == value) return
    coverUri = value
    val generation = workGeneration.incrementAndGet()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      kawarp?.clearAlbum()
    } else {
      renderer.clear()
      legacyTransitionStartedAt = 0L
    }
    invalidate()
    if (value.isNullOrBlank()) {
      post {
        if (generation == workGeneration.get()) {
          legacyRotation = 0f
        }
      }
      return
    }
    COVER_WORKER.execute {
      if (disposed || generation != workGeneration.get()) return@execute
      val decoded = decodeCover(value)
      if (decoded == null) return@execute
      try {
        if (disposed || generation != workGeneration.get()) {
          decoded.recycle()
          return@execute
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          val prepared = KawarpBackground.prepareAlbum(decoded, blurPasses = 8)
          decoded.recycle()
          post {
            if (disposed || generation != workGeneration.get()) {
              if (!prepared.isRecycled) prepared.recycle()
              return@post
            }
            kawarp?.setBlurredAlbum(prepared)
            invalidate()
          }
        } else {
          val prepared = renderer.prepareImage(decoded, blurIntensity = 60)
          decoded.recycle()
          post {
            if (disposed || generation != workGeneration.get()) {
              if (!prepared.isRecycled) prepared.recycle()
              return@post
            }
            renderer.setPreparedImage(prepared, value)
            legacyTransitionStartedAt = SystemClock.uptimeMillis()
            invalidate()
          }
        }
      } catch (_: Throwable) {
        if (!decoded.isRecycled) decoded.recycle()
      }
    }
  }

  fun setPlaying(value: Boolean) {
    playing = value
    kawarp?.setPlaying(value)
    invalidate()
  }

  fun setAnimationEnabled(value: Boolean) {
    animationEnabled = value
    if (value) startFrameLoopIfVisible() else stopFrameLoop()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    canvas.drawColor(Color.BLACK)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      kawarp?.draw(canvas, width.toFloat(), height.toFloat())
    } else {
      val transition = if (legacyTransitionStartedAt == 0L) 1f
      else ((SystemClock.uptimeMillis() - legacyTransitionStartedAt) / 1_000f).coerceIn(0f, 1f)
      renderer.draw(canvas, width.toFloat(), height.toFloat(), legacyRotation, transition)
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!canAnimate()) return
    if (lastFrameNanos != 0L) {
      val delta = ((frameTimeNanos - lastFrameNanos) / 1_000_000_000f).coerceIn(0f, 0.05f)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        kawarp?.tick(delta)
      } else {
        val speed = if (playing) 1f else 0.1f
        legacyRotation += delta * DynamicBackgroundRenderer.ROTATION_SPEED * speed
      }
    }
    lastFrameNanos = frameTimeNanos
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && legacyTransitionStartedAt != 0L && SystemClock.uptimeMillis() - legacyTransitionStartedAt >= 1_000L) {
      legacyTransitionStartedAt = 0L
    }
    postInvalidateOnAnimation()
    Choreographer.getInstance().postFrameCallback(this)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    disposed = false
    if (coverUri != null) setCoverUri(coverUri)
    startFrameLoopIfVisible()
  }

  override fun onDetachedFromWindow() {
    stopFrameLoop()
    lastFrameNanos = 0L
    super.onDetachedFromWindow()
  }

  fun dispose() {
    disposed = true
    workGeneration.incrementAndGet()
    stopFrameLoop()
    renderer.release()
    kawarp?.release()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility == VISIBLE) startFrameLoopIfVisible() else stopFrameLoop()
  }

  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    if (visibility == VISIBLE) startFrameLoopIfVisible() else stopFrameLoop()
  }

  private fun canAnimate(): Boolean = !disposed && animationEnabled && isAttachedToWindow && isShown && windowVisibility == VISIBLE

  private fun startFrameLoopIfVisible() {
    if (!canAnimate()) return
    Choreographer.getInstance().removeFrameCallback(this)
    lastFrameNanos = 0L
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun stopFrameLoop() {
    Choreographer.getInstance().removeFrameCallback(this)
    lastFrameNanos = 0L
  }

  private fun decodeCover(value: String): Bitmap? {
    val uri = try {
      val parsed = Uri.parse(value)
      if (parsed.scheme.isNullOrEmpty()) Uri.fromFile(File(value)) else parsed
    } catch (_: Throwable) {
      Uri.fromFile(File(value))
    }
    return try {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      openCover(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
      var sample = 1
      while (max(bounds.outWidth, bounds.outHeight) / sample > MAX_COVER_EDGE) sample *= 2
      val options = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
        inDither = true
      }
      openCover(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
    } catch (_: Throwable) {
      null
    }
  }

  private fun openCover(uri: Uri) = when (uri.scheme?.lowercase()) {
    "content", "file", "android.resource" -> context.contentResolver.openInputStream(uri)
    "http", "https" -> java.net.URL(uri.toString()).openConnection().apply {
      connectTimeout = 5_000
      readTimeout = 5_000
      useCaches = true
    }.getInputStream()
    null -> File(uri.path.orEmpty()).inputStream()
    else -> runCatching { context.contentResolver.openInputStream(uri) }.getOrNull()
  }

  companion object {
    private const val MAX_COVER_EDGE = 256
    private val COVER_WORKER = Executors.newSingleThreadExecutor { runnable ->
      Thread(runnable, "spicy-background-cover").apply { isDaemon = true }
    }
  }
}
