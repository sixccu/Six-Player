package expo.modules.sixmedia3

import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.util.Log

/**
 * Equalização do Six Player, aplicada na sessão de áudio real do ExoPlayer.
 *
 * Mantém o mesmo ajuste que existia na época do expo-audio: +5 dB de volume
 * geral (LoudnessEnhancer) e um realce suave de graves e de voz no Equalizer.
 * Sempre que o Media3 troca a sessão de áudio (troca de faixa, novo decoder,
 * Bluetooth), os efeitos são reanexados à sessão nova.
 */
class SixAudioEffects {
  private var loudness: LoudnessEnhancer? = null
  private var equalizer: Equalizer? = null
  private var attachedSession: Int = 0

  fun attach(audioSessionId: Int) {
    if (audioSessionId <= 0 || audioSessionId == attachedSession) return
    attachedSession = audioSessionId
    release()
    try {
      loudness = LoudnessEnhancer(audioSessionId).apply {
        setTargetGain(500) // +5 dB
        enabled = true
      }
    } catch (error: Exception) {
      Log.w(TAG, "LoudnessEnhancer indisponível: ${error.message}")
    }
    try {
      equalizer = Equalizer(0, audioSessionId).apply {
        // Graves mais presentes e voz à frente, sempre dentro do limite do aparelho.
        val preset = shortArrayOf(450, 400, 150, 250, 200)
        val range = bandLevelRange
        val count = numberOfBands.toInt().coerceAtMost(preset.size)
        for (band in 0 until count) {
          setBandLevel(band.toShort(), preset[band].coerceIn(range[0], range[1]))
        }
        enabled = true
      }
    } catch (error: Exception) {
      Log.w(TAG, "Equalizer indisponível: ${error.message}")
    }
  }

  fun release() {
    try {
      loudness?.release()
    } catch (_: Exception) {
    }
    try {
      equalizer?.release()
    } catch (_: Exception) {
    }
    loudness = null
    equalizer = null
    attachedSession = 0
  }

  private companion object {
    const val TAG = "SixEqualizer"
  }
}
