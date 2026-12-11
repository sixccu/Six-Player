package expo.modules.sixmedia3

import android.app.PendingIntent
import android.content.Intent
import android.media.audiofx.Visualizer
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Serviço de reprodução do Six Player (Media3 / ExoPlayer).
 *
 * O Android mantém este serviço em primeiro plano enquanto há música tocando,
 * então o áudio continua com a tela bloqueada, fora do app e em segundo plano.
 * A notificação e os controles da tela de bloqueio são publicados pelo próprio
 * Media3 a partir da MediaSession, sem precisar de um módulo de mídia externo.
 */
class SixPlaybackService : MediaSessionService() {

  private var mediaSession: MediaSession? = null
  private var effects: SixAudioEffects? = null
  private var visualizer: Visualizer? = null

  override fun onCreate() {
    super.onCreate()

    val player = ExoPlayer.Builder(this)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(C.USAGE_MEDIA)
          .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
          .build(),
        /* handleAudioFocus = */ true,
      )
      // Fone desconectado / Bluetooth desligado pausa em vez de tocar no alto-falante.
      .setHandleAudioBecomingNoisy(true)
      .setWakeMode(C.WAKE_MODE_LOCAL)
      .build()

    val notificationProvider = DefaultMediaNotificationProvider.Builder(this)
      .setChannelId(CHANNEL_ID)
      .setChannelName(R.string.six_media3_channel_name)
      .setNotificationId(NOTIFICATION_ID)
      .build()
    setMediaNotificationProvider(notificationProvider)

    val sessionBuilder = MediaSession.Builder(this, player)
    buildSessionActivity()?.let { sessionBuilder.setSessionActivity(it) }
    val session = sessionBuilder.build()
    mediaSession = session

    effects = SixAudioEffects()
    player.addListener(object : Player.Listener {
      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        effects?.attach(audioSessionId)
        SixPlaybackBridge.updateAudioSessionId(audioSessionId)
        createVisualizer(audioSessionId)
      }
    })
    if (player.audioSessionId != C.AUDIO_SESSION_ID_UNSET) {
      effects?.attach(player.audioSessionId)
      SixPlaybackBridge.updateAudioSessionId(player.audioSessionId)
      createVisualizer(player.audioSessionId)
    }
    SixPlaybackBridge.attachPlayer(player)
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

  override fun onTaskRemoved(rootIntent: Intent?) {
    val player = mediaSession?.player
    // Sem música tocando, fechar o app pela lista de recentes encerra o serviço.
    if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
      stopSelf()
    }
  }

  override fun onDestroy() {
    SixPlaybackBridge.detachPlayer()
    releaseVisualizer()
    effects?.release()
    effects = null
    mediaSession?.run {
      player.release()
      release()
    }
    mediaSession = null
    super.onDestroy()
  }

  private fun buildSessionActivity(): PendingIntent? {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      this,
      0,
      launch,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  /**
   * Forma de onda do áudio que está tocando, usada pelo fundo reativo da
   * interface. É o mesmo recurso que o expo-audio oferecia (Visualizer na
   * sessão do player), agora anexado à sessão do ExoPlayer do serviço.
   */
  private fun createVisualizer(audioSessionId: Int) {
    if (audioSessionId <= 0 || visualizer != null) return
    try {
      val instance = Visualizer(audioSessionId)
      instance.captureSize = Visualizer.getCaptureSizeRange()[1]
      instance.setDataCaptureListener(
        object : Visualizer.OnDataCaptureListener {
          override fun onWaveFormDataCapture(instance: Visualizer?, waveform: ByteArray?, samplingRate: Int) {
            if (waveform == null || waveform.isEmpty()) return
            val frames = FloatArray(waveform.size)
            for (index in waveform.indices) {
              // PCM de 8 bits sem sinal, centrado em 128.
              frames[index] = ((waveform[index].toInt() and 0xFF) - 128) / 128f
            }
            SixPlaybackBridge.updateWaveform(frames)
          }

          override fun onFftDataCapture(instance: Visualizer?, fft: ByteArray?, samplingRate: Int) = Unit
        },
        Visualizer.getMaxCaptureRate() / 2,
        true,
        false,
      )
      instance.enabled = true
      visualizer = instance
    } catch (error: Exception) {
      Log.w("SixVisualizer", "Visualizer indisponível: ${error.message}")
      releaseVisualizer()
    }
  }

  private fun releaseVisualizer() {
    try {
      visualizer?.enabled = false
      visualizer?.release()
    } catch (_: Exception) {
      // O Visualizer pode já ter sido liberado pelo sistema.
    }
    visualizer = null
    SixPlaybackBridge.updateWaveform(FloatArray(0))
  }

  companion object {
    const val CHANNEL_ID = "six_media3_playback"
    const val NOTIFICATION_ID = 0x5A1
  }
}
