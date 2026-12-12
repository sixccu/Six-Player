package expo.modules.sixmedia3

import android.app.PendingIntent
import android.content.Intent
import android.media.audiofx.Visualizer
import android.os.Bundle
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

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
  private var notificationDismissed = false
  /** Estado da estrela na notificação (branca quando a faixa é favorita). */
  @Volatile private var favorite = false
  /** Modo "toca só esta música": para a reprodução ao fim da faixa atual. */
  @Volatile private var stopAfterTrack = false

  @OptIn(UnstableApi::class)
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
    // Evita a nota musical genérica do Media3 e mantém o identificador visual
    // do aplicativo no lado esquerdo da notificação.
    notificationProvider.setSmallIcon(R.drawable.ic_notification_app)
    setMediaNotificationProvider(notificationProvider)

    val sessionBuilder = MediaSession.Builder(this, player)
    buildSessionActivity()?.let { sessionBuilder.setSessionActivity(it) }
    // A notificação recebe a capa já recortada em quadrado, então ela preenche
    // o espaço reservado mesmo quando o arquivo tem outra proporção.
    sessionBuilder.setBitmapLoader(SixSquareBitmapLoader(this))
    // Os comandos anterior/play/próxima são derivados do Player. Só estrela e
    // X são customizados, evitando duplicar os controles padrão na notificação.
    sessionBuilder.setMediaButtonPreferences(notificationButtons())
    sessionBuilder.setCallback(object : MediaSession.Callback {
      private val favoriteCommand = SessionCommand("SIX_FAVORITE", Bundle.EMPTY)
      private val closeCommand = SessionCommand("SIX_CLOSE_NOTIFICATION", Bundle.EMPTY)

      override fun onConnect(session: MediaSession, controllerInfo: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
        val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
          .add(favoriteCommand)
          .add(closeCommand)
          .add(SessionCommand(SET_FAVORITE_COMMAND, Bundle.EMPTY))
          .add(SessionCommand(SET_STOP_AFTER_COMMAND, Bundle.EMPTY))
          .add(SessionCommand(SHOW_NOTIFICATION_COMMAND, Bundle.EMPTY))
          .build()
        return MediaSession.ConnectionResult.accept(commands, MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS)
      }

      override fun onCustomCommand(session: MediaSession, controllerInfo: MediaSession.ControllerInfo, customCommand: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
        when (customCommand.customAction) {
          favoriteCommand.customAction -> session.broadcastCustomCommand(favoriteCommand, Bundle.EMPTY)
          closeCommand.customAction -> {
            // X dispensa a notificação; não pausa, limpa a fila nem encerra o serviço.
            notificationDismissed = true
            stopForeground(STOP_FOREGROUND_REMOVE)
          }
          SET_FAVORITE_COMMAND -> {
            favorite = args.getBoolean("favorite", false)
            // A notificação é atualizada na hora com a estrela cheia/vazia.
            session.setMediaButtonPreferences(notificationButtons(favorite))
            onUpdateNotification(session, false)
          }
          SET_STOP_AFTER_COMMAND -> {
            stopAfterTrack = args.getBoolean("stopAfterTrack", false)
          }
          SHOW_NOTIFICATION_COMMAND -> {
            // O app voltou a montar uma fila: a notificação reaparece.
            notificationDismissed = false
            onUpdateNotification(session, false)
          }
        }
        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
      }
    })
    val session = sessionBuilder.build()
    mediaSession = session

    // O ganho legado de +5 dB e o equalizador podem clipar alguns codecs e
    // aparelhos. O player mantém o volume limpo; os efeitos continuam no
    // projeto para compatibilidade, mas não são anexados por padrão.
    effects = null
    player.addListener(object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) = Unit

      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        // Recalcula os comandos padrão assim que a fila passa a ter uma faixa
        // anterior/próxima. Sem esta atualização o Android podia publicar a
        // notificação inicial antes de conhecer a fila e só mostrar "próxima"
        // depois de uma mudança manual no modo de repetição.
        mediaSession?.setMediaButtonPreferences(notificationButtons())
        // A troca automática em segundo plano também precisa reconstruir a
        // notificação para publicar imediatamente título, artista e capa novos.
        mediaSession?.let { onUpdateNotification(it, false) }
        // "Tocar apenas esta música": o ExoPlayer avançaria para a próxima
        // faixa da fila; aqui ele volta para o fim da faixa que terminou e
        // pausa, preservando o comportamento de tocar uma só.
        if (stopAfterTrack && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
          val previousIndex = player.currentMediaItemIndex - 1
          if (previousIndex >= 0) {
            val duration = player.getMediaItemAt(previousIndex).mediaMetadata.durationMs ?: 0L
            player.pause()
            player.seekTo(previousIndex, (duration - 200L).coerceAtLeast(0L))
          }
        }
      }

      override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) {
        mediaSession?.setMediaButtonPreferences(notificationButtons())
        mediaSession?.let { onUpdateNotification(it, false) }
      }

      override fun onMediaMetadataChanged(mediaMetadata: androidx.media3.common.MediaMetadata) {
        // A capa pode ser enriquecida depois que a fila já começou a tocar.
        // Atualizar aqui evita que a notificação fique com os dados da faixa
        // anterior quando o app estiver fora da tela.
        mediaSession?.let { onUpdateNotification(it, false) }
      }

      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        if (ENABLE_LEGACY_AUDIO_EFFECTS) effects?.attach(audioSessionId)
        SixPlaybackBridge.updateAudioSessionId(audioSessionId)
      }
    })
    if (player.audioSessionId != C.AUDIO_SESSION_ID_UNSET) {
      if (ENABLE_LEGACY_AUDIO_EFFECTS) effects?.attach(player.audioSessionId)
      SixPlaybackBridge.updateAudioSessionId(player.audioSessionId)
    }
    SixPlaybackBridge.attachPlayer(player)
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

  override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
    if (notificationDismissed) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      return
    }
    // Garante que a atualização ocorra depois de setMediaItems/prepare, quando
    // hasNextMediaItem() já reflete a fila real.
    session.setMediaButtonPreferences(notificationButtons())
    super.onUpdateNotification(session, startInForegroundRequired)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Se o processo da atividade for encerrado pelo Android, o serviço de
    // reprodução deve ser recriado em vez de perder a fila em andamento.
    super.onStartCommand(intent, flags, startId)
    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Ao apagar o app dos recentes a música deve parar junto. (A ação X da
    // notificação continua só dispensando o aviso, sem parar o áudio.)
    mediaSession?.player?.let { player ->
      player.pause()
      player.stop()
      player.clearMediaItems()
    }
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    super.onTaskRemoved(rootIntent)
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

  /** Apenas ações customizadas; os botões de reprodução vêm do estado do Player. */
  private fun notificationButtons(isFavorite: Boolean = favorite): List<CommandButton> = listOf(
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(if (isFavorite) R.drawable.ic_notification_favorite else R.drawable.ic_notification_favorite_off)
      .setSessionCommand(SessionCommand("SIX_FAVORITE", Bundle.EMPTY))
      .setDisplayName("Favorito")
      .setSlots(CommandButton.SLOT_OVERFLOW)
      .build(),
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_notification_close)
      .setSessionCommand(SessionCommand("SIX_CLOSE_NOTIFICATION", Bundle.EMPTY))
      .setDisplayName("Fechar")
      .setSlots(CommandButton.SLOT_OVERFLOW)
      .build(),
  )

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
    private const val ENABLE_LEGACY_AUDIO_EFFECTS = false
    const val CHANNEL_ID = "six_media3_playback"
    const val NOTIFICATION_ID = 0x5A1
    const val SET_FAVORITE_COMMAND = "SIX_SET_FAVORITE"
    const val SET_STOP_AFTER_COMMAND = "SIX_SET_STOP_AFTER"
    const val SHOW_NOTIFICATION_COMMAND = "SIX_SHOW_NOTIFICATION"
  }
}
