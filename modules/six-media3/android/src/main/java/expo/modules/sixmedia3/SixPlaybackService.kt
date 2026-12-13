package expo.modules.sixmedia3

import android.app.PendingIntent
import android.content.Intent
import android.media.audiofx.Visualizer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject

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
  private val persistenceHandler = Handler(Looper.getMainLooper())
  private var restoringPlaybackState = false
  private val persistPlaybackStateRunnable = object : Runnable {
    override fun run() {
      mediaSession?.player?.let(::persistPlaybackState)
      persistenceHandler.postDelayed(this, STATE_PERSIST_INTERVAL_MS)
    }
  }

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
    // Mantém os comandos padrão anterior/play/próxima nos slots principais;
    // estrela e X usam apenas os slots secundários, sem substituir avançar.
    sessionBuilder.setMediaButtonPreferences(notificationButtons())
    sessionBuilder.setCallback(object : MediaSession.Callback {
      private val favoriteCommand = SessionCommand("SIX_FAVORITE", Bundle.EMPTY)
      private val closeCommand = SessionCommand("SIX_CLOSE_NOTIFICATION", Bundle.EMPTY)

      override fun onConnect(session: MediaSession, controllerInfo: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
        val commands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
          .add(favoriteCommand)
          .add(closeCommand)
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
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        restoreNotificationAfterPlaybackChange()
        persistPlaybackState(player)
      }

      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        restoreNotificationAfterPlaybackChange()
        persistPlaybackState(player)
      }

      override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) {
        persistPlaybackState(player)
      }

      override fun onRepeatModeChanged(repeatMode: Int) {
        persistPlaybackState(player)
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
    restorePlaybackState(player)
    persistenceHandler.postDelayed(persistPlaybackStateRunnable, STATE_PERSIST_INTERVAL_MS)
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

  override fun onUpdateNotification(session: MediaSession, startInForegroundRequired: Boolean) {
    if (notificationDismissed) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      return
    }
    super.onUpdateNotification(session, startInForegroundRequired)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Se o processo da atividade for encerrado pelo Android, o serviço de
    // reprodução deve ser recriado em vez de perder a fila em andamento.
    super.onStartCommand(intent, flags, startId)
    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // A tarefa React Native pode ser removida dos recentes enquanto o serviço
    // está tocando. Não parar aqui evita cortes e reinicializações do ExoPlayer.
    // A ação X também só dispensa a notificação; não encerra a reprodução.
    mediaSession?.player?.let(::persistPlaybackState)
  }

  override fun onDestroy() {
    mediaSession?.player?.let(::persistPlaybackState)
    persistenceHandler.removeCallbacks(persistPlaybackStateRunnable)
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

  /** A fila sobrevive à morte do processo :playback e é restaurada por START_STICKY. */
  private fun persistPlaybackState(player: Player) {
    if (restoringPlaybackState) return
    val preferences = getSharedPreferences(PLAYBACK_STATE_PREFERENCES, MODE_PRIVATE)
    val currentIndex = player.currentMediaItemIndex
    if (player.mediaItemCount == 0 || currentIndex !in 0 until player.mediaItemCount) {
      preferences.edit().clear().apply()
      return
    }
    val items = JSONArray()
    for (index in 0 until player.mediaItemCount) {
      val item = player.getMediaItemAt(index)
      val uri = item.localConfiguration?.uri?.toString() ?: continue
      val metadata = item.mediaMetadata
      items.put(
        JSONObject()
          .put("id", item.mediaId)
          .put("uri", uri)
          .put("title", metadata.title?.toString().orEmpty())
          .put("artist", metadata.artist?.toString().orEmpty())
          .put("album", metadata.albumTitle?.toString().orEmpty())
          .put("artwork", metadata.artworkUri?.toString().orEmpty()),
      )
    }
    if (items.length() == 0) {
      preferences.edit().clear().apply()
      return
    }
    preferences.edit()
      .putString(KEY_QUEUE, items.toString())
      .putInt(KEY_INDEX, currentIndex.coerceIn(0, items.length() - 1))
      .putLong(KEY_POSITION_MS, player.currentPosition.coerceAtLeast(0L))
      .putInt(KEY_REPEAT_MODE, player.repeatMode)
      .putBoolean(KEY_PLAY_WHEN_READY, player.playWhenReady)
      .apply()
  }

  private fun restorePlaybackState(player: ExoPlayer) {
    val preferences = getSharedPreferences(PLAYBACK_STATE_PREFERENCES, MODE_PRIVATE)
    val encodedQueue = preferences.getString(KEY_QUEUE, null) ?: return
    restoringPlaybackState = true
    try {
      val encodedItems = JSONArray(encodedQueue)
      val items = ArrayList<MediaItem>(encodedItems.length())
      for (index in 0 until encodedItems.length()) {
        val saved = encodedItems.optJSONObject(index) ?: continue
        val uri = saved.optString("uri")
        if (uri.isBlank()) continue
        val artwork = saved.optString("artwork")
        val metadata = androidx.media3.common.MediaMetadata.Builder()
          .setTitle(saved.optString("title"))
          .setArtist(saved.optString("artist"))
          .setAlbumTitle(saved.optString("album"))
          .apply { if (artwork.isNotBlank()) setArtworkUri(Uri.parse(artwork)) }
          .build()
        items.add(
          MediaItem.Builder()
            .setMediaId(saved.optString("id"))
            .setUri(Uri.parse(uri))
            .setMediaMetadata(metadata)
            .build(),
        )
      }
      if (items.isEmpty()) {
        preferences.edit().clear().apply()
        return
      }
      val index = preferences.getInt(KEY_INDEX, 0).coerceIn(0, items.lastIndex)
      player.repeatMode = preferences.getInt(KEY_REPEAT_MODE, Player.REPEAT_MODE_OFF)
        .coerceIn(Player.REPEAT_MODE_OFF, Player.REPEAT_MODE_ALL)
      player.setMediaItems(items, index, preferences.getLong(KEY_POSITION_MS, 0L).coerceAtLeast(0L))
      player.prepare()
      if (preferences.getBoolean(KEY_PLAY_WHEN_READY, false)) player.play()
    } catch (error: Exception) {
      Log.w("SixPlayback", "Não foi possível restaurar a fila salva: ${error.message}")
      preferences.edit().clear().apply()
    } finally {
      restoringPlaybackState = false
    }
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

  private fun restoreNotificationAfterPlaybackChange() {
    if (!notificationDismissed) return
    notificationDismissed = false
    // Media3 1.6.1 atualiza a notificação a partir da próxima mudança do Player;
    // não há triggerNotificationUpdate() nesta versão.
  }

  /** Apenas ações customizadas; os botões de reprodução vêm do estado do Player. */
  private fun notificationButtons(): List<CommandButton> = listOf(
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_notification_favorite_off)
      .setSessionCommand(SessionCommand("SIX_FAVORITE", Bundle.EMPTY))
      .setDisplayName("Favorito")
      .setSlots(CommandButton.SLOT_BACK_SECONDARY)
      .build(),
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_notification_close)
      .setSessionCommand(SessionCommand("SIX_CLOSE_NOTIFICATION", Bundle.EMPTY))
      .setDisplayName("Fechar")
      .setSlots(CommandButton.SLOT_FORWARD_SECONDARY)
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
    private const val PLAYBACK_STATE_PREFERENCES = "six_playback_state_v1"
    private const val KEY_QUEUE = "queue"
    private const val KEY_INDEX = "index"
    private const val KEY_POSITION_MS = "position_ms"
    private const val KEY_REPEAT_MODE = "repeat_mode"
    private const val KEY_PLAY_WHEN_READY = "play_when_ready"
    private const val STATE_PERSIST_INTERVAL_MS = 2_000L
  }
}
