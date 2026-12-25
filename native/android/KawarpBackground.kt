package com.app.onemusicplayer

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi

/** Android Canvas port of the Spicy Player KawarpBackground AGSL renderer. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
internal class KawarpBackground {
  companion object {
    private const val BLUR_SIZE = KawarpBlurCore.BLUR_SIZE
    private const val WARP_INTENSITY = 1f
    private const val SATURATION = 1.5f
    private const val DITHERING = 0.008f
    private const val SCALE = 1f
    private const val TRANSITION_DURATION_MS = 1_000f

    /** The fused AGSL shader from the supplied Spicy Player source. */
    private const val KAWARP_FUSED_AGSL = """
uniform float2 uResolution;
uniform float uTime;
uniform float uBlend;
uniform float uIntensity;
uniform float uSaturation;
uniform float uDithering;
uniform float uScale;
uniform shader texCur;
uniform shader texNext;
const float BLUR_SIZE = 128.0;
float3 mod289v3(float3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float2 mod289v2(float2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float3 permute(float3 x) { return mod289v3(((x * 34.0) + 1.0) * x); }
float snoise(float2 v) {
  const float4 C = float4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  float2 i = floor(v + dot(v, C.yy));
  float2 x0 = v - i + dot(i, C.xx);
  float2 i1 = (x0.x > x0.y) ? float2(1.0, 0.0) : float2(0.0, 1.0);
  float4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289v2(i);
  float3 p = permute(permute(i.y + float3(0.0, i1.y, 1.0)) + i.x + float3(0.0, i1.x, 1.0));
  float3 m = max(0.5 - float3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  float3 x = 2.0 * fract(p * C.www) - 1.0;
  float3 h = abs(x) - 0.5;
  float3 ox = floor(x + 0.5);
  float3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  float3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.y = a0.y * x12.x + h.y * x12.y;
  g.z = a0.z * x12.z + h.z * x12.w;
  return 130.0 * dot(m, g);
}
float hash(float3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
half4 main(float2 fragCoord) {
  float2 vTexCoord = fragCoord / uResolution;
  float2 uv = clamp((vTexCoord - 0.5) / uScale + 0.5, 0.0, 1.0);
  float t = uTime * 0.05;
  float2 center = uv - 0.5;
  float centerWeight = 1.0 - smoothstep(0.0, 0.7, length(center));
  float n1 = snoise(uv * 0.35 + float2(t, t * 0.7));
  float n2 = snoise(uv * 0.35 + float2(-t * 0.8, t * 0.5) + float2(50.0, 50.0));
  float n3 = snoise(uv * 0.9 + float2(t * 1.2, -t) + float2(100.0, 0.0));
  float n4 = snoise(uv * 0.9 + float2(-t, t * 1.1) + float2(0.0, 100.0));
  float2 warp = float2(n1 * 0.65 + n3 * 0.35, n2 * 0.65 + n4 * 0.35) * centerWeight;
  float2 warpedUV = clamp(uv + warp * uIntensity, 0.0, 1.0);
  float2 texPos = warpedUV * BLUR_SIZE;
  half4 c1 = texCur.eval(texPos);
  half4 c2 = texNext.eval(texPos);
  half4 color = mix(c1, c2, half(uBlend));
  float2 vc = vTexCoord - 0.5;
  float vignette = 1.0 - dot(vc, vc) * 0.3;
  color.rgb *= half(vignette);
  half gray = dot(color.rgb, half3(0.299, 0.587, 0.114));
  color.rgb = mix(half3(gray), color.rgb, half(uSaturation));
  float2 pixelPos = floor(vTexCoord * uResolution);
  float noise = hash(float3(pixelPos, floor(uTime * 60.0)));
  color.rgb += half3(half((noise - 0.5) * uDithering));
  color.rgb = clamp(color.rgb, half3(0.0), half3(1.0));
  half cssGray = dot(color.rgb, half3(0.213, 0.715, 0.072));
  color.rgb = mix(half3(cssGray), color.rgb, half(2.5));
  color.rgb = clamp(color.rgb, half3(0.0), half3(1.0));
  color.rgb *= half(0.65);
  return color;
}
"""
    fun prepareAlbum(source: Bitmap, blurPasses: Int = 8): Bitmap {
      val width = source.width
      val height = source.height
      val colors = IntArray(width * height)
      source.getPixels(colors, 0, width, 0, 0, width, height)
      val rgba = FloatArray(width * height * 4)
      for (index in colors.indices) {
        val color = colors[index]
        val offset = index * 4
        rgba[offset] = ((color shr 16) and 0xff) / 255f
        rgba[offset + 1] = ((color shr 8) and 0xff) / 255f
        rgba[offset + 2] = (color and 0xff) / 255f
        rgba[offset + 3] = ((color ushr 24) and 0xff) / 255f
      }
      val processed = KawarpBlurCore.process(
        src = rgba,
        srcW = width,
        srcH = height,
        blurPasses = blurPasses,
        tintColor = floatArrayOf(0.157f, 0.157f, 0.235f),
        tintIntensity = 0f,
      )
      val album = Bitmap.createBitmap(BLUR_SIZE, BLUR_SIZE, Bitmap.Config.RGBA_F16)
      val argb = IntArray(BLUR_SIZE * BLUR_SIZE)
      var component = 0
      for (index in argb.indices) {
        argb[index] = Color.argb(
          processed[component + 3].coerceIn(0f, 1f),
          processed[component].coerceIn(0f, 1f),
          processed[component + 1].coerceIn(0f, 1f),
          processed[component + 2].coerceIn(0f, 1f),
        )
        component += 4
      }
      album.setPixels(argb, 0, BLUR_SIZE, 0, 0, BLUR_SIZE, BLUR_SIZE)
      return album
    }
  }

  private val shader = RuntimeShader(KAWARP_FUSED_AGSL)
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { shader = this@KawarpBackground.shader }
  private val engine = KawarpEngine(
    KawarpOptions(
      warpIntensity = WARP_INTENSITY,
      blurPasses = 8,
      animationSpeed = 0.1f,
      transitionDuration = 500f,
      saturation = SATURATION,
      tintIntensity = 0f,
      dithering = DITHERING,
      scale = SCALE,
    ),
  )
  private val blackAlbum = Bitmap.createBitmap(BLUR_SIZE, BLUR_SIZE, Bitmap.Config.RGBA_F16).apply { eraseColor(Color.BLACK) }
  private var currentAlbum: Bitmap = blackAlbum
  private var nextAlbum: Bitmap = blackAlbum
  private var currentTexture = BitmapShader(currentAlbum, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
  private var nextTexture = BitmapShader(nextAlbum, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
  private var elapsedSinceStartMs = 0L
  private var started = false
  private val retiredAlbums = mutableListOf<Bitmap>()

  fun setPlaying(playing: Boolean) {
    engine.targetAnimationSpeed = if (playing) 1f else 0.1f
  }

  fun tick(deltaSeconds: Float) {
    if (!started) {
      started = true
      elapsedSinceStartMs = 0L
    } else {
      elapsedSinceStartMs += (deltaSeconds * 1000f).toLong()
    }
    if (elapsedSinceStartMs >= 1_000L) engine.transitionDuration = TRANSITION_DURATION_MS
    engine.tick(deltaSeconds)
  }

  fun setBlurredAlbum(bitmap: Bitmap) {
    val oldCurrent = currentAlbum
    currentAlbum = nextAlbum
    nextAlbum = bitmap
    currentTexture = BitmapShader(currentAlbum, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    nextTexture = BitmapShader(nextAlbum, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    engine.startTransition(android.os.SystemClock.uptimeMillis())
    if (oldCurrent !== blackAlbum && oldCurrent !== currentAlbum && oldCurrent !== nextAlbum) {
      // RuntimeShader may still reference the previous texture until the next draw.
      android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
        if (oldCurrent !== currentAlbum && oldCurrent !== nextAlbum && !oldCurrent.isRecycled) oldCurrent.recycle()
      }, 1_100L)
    }
  }

  /** Limpa as texturas da faixa anterior antes de preparar a próxima capa. */
  fun clearAlbum() {
    val oldCurrent = currentAlbum
    val oldNext = nextAlbum
    currentAlbum = blackAlbum
    nextAlbum = blackAlbum
    currentTexture = BitmapShader(blackAlbum, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    nextTexture = currentTexture
    elapsedSinceStartMs = 0L
    if (oldCurrent !== blackAlbum) retiredAlbums += oldCurrent
    if (oldNext !== blackAlbum && oldNext !== oldCurrent) retiredAlbums += oldNext
  }

  fun draw(canvas: Canvas, width: Float, height: Float) {
    if (width <= 0f || height <= 0f) return
    val blend = engine.blendFactor(android.os.SystemClock.uptimeMillis())
    shader.setFloatUniform("uResolution", width, height)
    shader.setFloatUniform("uTime", engine.accumulatedTime)
    shader.setFloatUniform("uBlend", blend)
    shader.setFloatUniform("uIntensity", WARP_INTENSITY)
    shader.setFloatUniform("uSaturation", SATURATION)
    shader.setFloatUniform("uDithering", DITHERING)
    shader.setFloatUniform("uScale", SCALE)
    shader.setInputShader("texCur", currentTexture)
    shader.setInputShader("texNext", nextTexture)
    canvas.drawRect(0f, 0f, width, height, paint)
    retiredAlbums.toList().forEach { if (!it.isRecycled) it.recycle() }
    retiredAlbums.clear()
  }

  fun release() {
    if (currentAlbum !== blackAlbum && !currentAlbum.isRecycled) currentAlbum.recycle()
    if (nextAlbum !== blackAlbum && nextAlbum !== currentAlbum && !nextAlbum.isRecycled) nextAlbum.recycle()
    retiredAlbums.forEach { if (!it.isRecycled) it.recycle() }
    retiredAlbums.clear()
    if (!blackAlbum.isRecycled) blackAlbum.recycle()
  }

}
