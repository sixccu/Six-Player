package expo.modules.sixmedia3

import androidx.media3.exoplayer.ExoPlayer

/**
 * Ponte mínima entre o serviço de reprodução e o módulo JS.
 *
 * O MediaController já expõe todo o controle de reprodução; esta ponte existe
 * apenas para informações que só o serviço conhece, como o identificador da
 * sessão de áudio usada pela equalização.
 */
object SixPlaybackBridge {
  @Volatile
  var player: ExoPlayer? = null
    private set

  @Volatile
  var audioSessionId: Int = 0
    private set

  /** Última forma de onda capturada pelo serviço (amplitudes entre -1 e 1). */
  @Volatile
  var latestWaveform: FloatArray? = null
    private set

  @Volatile
  var samplingEnabled: Boolean = false
    private set

  fun attachPlayer(exoPlayer: ExoPlayer) {
    player = exoPlayer
  }

  fun detachPlayer() {
    player = null
    audioSessionId = 0
    latestWaveform = null
    samplingEnabled = false
  }

  fun updateAudioSessionId(id: Int) {
    audioSessionId = id
  }

  fun updateWaveform(frames: FloatArray) {
    latestWaveform = frames
  }

  fun setSamplingEnabled(enabled: Boolean) {
    samplingEnabled = enabled
    if (!enabled) latestWaveform = null
  }
}
