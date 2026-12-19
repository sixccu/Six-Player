package expo.modules.sixmedia3

import android.app.PendingIntent
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.media.audiofx.Visualizer
import android.media.MediaMetadataRetriever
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
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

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
  private val artworkExecutor = Executors.newSingleThreadExecutor()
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

    // Provedor próprio: capa como largeIcon e ações favorito/fechar sempre
    // visíveis (o provedor padrão descartava os botões secundários).
    setMediaNotificationProvider(SixNotificationProvider(this))

    val sessionBuilder = MediaSession.Builder(this, player)
    buildSessionActivity()?.let { sessionBuilder.setSessionActivity(it) }
    // Anterior/play/próxima continuam nos slots principais; estrela e X vão
    // para o overflow, que é o único slot extra que o sistema (PlaybackState)
    // e o provedor de notificação exibem.
    sessionBuilder.setMediaButtonPreferences(notificationButtons())
    sessionBuilder.setCallback(object : MediaSession.Callback {
      private val favoriteCommand = SessionCommand(ACTION_FAVORITE, Bundle.EMPTY)
      private val closeCommand = SessionCommand(ACTION_CLOSE, Bundle.EMPTY)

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
          // O provedor trata o X antes; este ramo é só uma reserva.
          closeCommand.customAction -> closeFromNotification()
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
        resolveCurrentArtworkAsync(player)
        refreshMediaNotification()
      }

      override fun onTimelineChanged(timeline: androidx.media3.common.Timeline, reason: Int) {
        persistPlaybackState(player)
      }

      override fun onRepeatModeChanged(repeatMode: Int) {
        persistPlaybackState(player)
      }

      override fun onPlaybackParametersChanged(playbackParameters: androidx.media3.common.PlaybackParameters) {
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
    // O serviço pode continuar ativo quando a Activity sai do primeiro plano,
    // mas não deve ser recriado depois de uma remoção explícita dos recentes.
    super.onStartCommand(intent, flags, startId)
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    val player = mediaSession?.player
    // Remover o app da tela de recentes é uma ação explícita do usuário para
    // encerrar o app. Não manter o serviço/áudio vivo nesse caso.
    player?.let {
      it.pause()
      it.stop()
      it.clearMediaItems()
      persistPlaybackState(it)
    }
    // Não ressuscitar a faixa quando o Android encerrar o processo depois da
    // remoção dos recentes: esse gesto significa fechar o app de verdade.
    getSharedPreferences(PLAYBACK_STATE_PREFERENCES, MODE_PRIVATE).edit().clear().apply()
    notificationDismissed = true
    stopForeground(STOP_FOREGROUND_REMOVE)
    // Alguns fabricantes mantêm a notificação do MediaSession em cache mesmo
    // depois de stopForeground. O cancelamento explícito garante que limpar os
    // Apps Recentes também remova o cartão de mídia imediatamente.
    getSystemService(android.app.NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
    stopSelf()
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
      artworkExecutor.shutdownNow()
      mediaSession = null
    super.onDestroy()
  }

  /** A fila pode ser restaurada após uma morte inesperada do processo. */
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
      .putFloat(KEY_PLAYBACK_SPEED, player.playbackParameters.speed.coerceIn(0.25f, 4.0f))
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
      val restoredSpeed = preferences.getFloat(KEY_PLAYBACK_SPEED, 1.0f).coerceIn(0.25f, 4.0f)
      player.setPlaybackParameters(androidx.media3.common.PlaybackParameters(restoredSpeed, restoredSpeed))
      player.setMediaItems(items, index, preferences.getLong(KEY_POSITION_MS, 0L).coerceAtLeast(0L))
      // Restaura a fila PAUSADA: o serviço pode ser recriado pelo Android
      // (reconexão do controle, abertura do app ou recuperação do processo) e a música não
      // pode começar sozinha sem o usuário pedir.
      player.playWhenReady = false
      player.prepare()
      resolveCurrentArtworkAsync(player)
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

  /** Publica novamente título, artista e artwork do item que acabou de iniciar. */
  private fun refreshMediaNotification() {
    val session = mediaSession ?: return
    // Media3 pode agrupar a mudança de item com eventos de progresso quando o
    // app está suspenso; executar depois do callback garante o metadata atual.
    persistenceHandler.post { onUpdateNotification(session, true) }
  }

  /**
   * O React pode estar suspenso quando ExoPlayer avança sozinho. Resolva a
   * capa embutida aqui, no processo que continua vivo em segundo plano, antes
   * de repintar a notificação. O item/índice são conferidos no retorno para
   * que uma leitura lenta nunca aplique a capa de uma faixa antiga.
   */
  private fun resolveCurrentArtworkAsync(player: Player) {
    val index = player.currentMediaItemIndex
    val item = player.currentMediaItem ?: return
    if (item.mediaMetadata.artworkData?.isNotEmpty() == true) return
    val uri = item.localConfiguration?.uri ?: return
    val mediaId = item.mediaId
    artworkExecutor.execute {
      val bytes = readEmbeddedArtwork(uri)
      if (bytes == null) return@execute
      persistenceHandler.post {
        val livePlayer = mediaSession?.player ?: return@post
        if (livePlayer !== player || livePlayer.currentMediaItemIndex != index) return@post
        val liveItem = livePlayer.currentMediaItem ?: return@post
        if (liveItem.mediaId != mediaId) return@post
        // Não deixe um URI vazio ou um bitmap antigo impedir a atualização da
        // notificação: a capa resolvida aqui é a fonte de verdade do processo
        // de playback quando o React está suspenso.
        val metadata = liveItem.mediaMetadata.buildUpon()
          .setArtworkData(bytes, androidx.media3.common.MediaMetadata.PICTURE_TYPE_FRONT_COVER)
          .setArtworkUri(null)
          .build()
        livePlayer.replaceMediaItem(index, liveItem.buildUpon().setMediaMetadata(metadata).build())
        refreshMediaNotification()
      }
    }
  }

  private fun readEmbeddedArtwork(uri: Uri): ByteArray? {
    val retriever = MediaMetadataRetriever()
    return try {
      retriever.setDataSource(this, uri)
      val picture = retriever.embeddedPicture ?: return null
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(picture, 0, picture.size, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
      var sampleSize = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / sampleSize > ARTWORK_SIZE * 2) sampleSize *= 2
      val source = BitmapFactory.decodeByteArray(
        picture,
        0,
        picture.size,
        BitmapFactory.Options().apply {
          inSampleSize = sampleSize
          inPreferredConfig = Bitmap.Config.ARGB_8888
        },
      ) ?: return null
      val normalized = Bitmap.createBitmap(ARTWORK_SIZE, ARTWORK_SIZE, Bitmap.Config.ARGB_8888)
      val scale = maxOf(ARTWORK_SIZE.toFloat() / source.width, ARTWORK_SIZE.toFloat() / source.height)
      val width = source.width * scale
      val height = source.height * scale
      val boundsRect = RectF(
        (ARTWORK_SIZE - width) / 2f,
        (ARTWORK_SIZE - height) / 2f,
        (ARTWORK_SIZE + width) / 2f,
        (ARTWORK_SIZE + height) / 2f,
      )
      Canvas(normalized).drawBitmap(source, null, boundsRect, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
      val output = ByteArrayOutputStream()
      normalized.compress(Bitmap.CompressFormat.JPEG, 92, output)
      normalized.recycle()
      source.recycle()
      output.toByteArray()
    } catch (error: Exception) {
      Log.w("SixPlayback", "Não foi possível resolver a capa em segundo plano: ${error.message}")
      null
    } finally {
      try { retriever.release() } catch (_: Exception) { }
    }
  }

  /**
   * Apenas ações customizadas; os botões de reprodução vêm do estado do
   * Player. Estrela e X usam SLOT_OVERFLOW: é o único slot extra que entra no
   * customLayout da sessão e, portanto, no cartão de mídia do Android 13+.
   */
  private fun notificationButtons(): List<CommandButton> = listOf(
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_notification_favorite_off)
      .setSessionCommand(SessionCommand(ACTION_FAVORITE, Bundle.EMPTY))
      .setDisplayName("Favorito")
      .setSlots(CommandButton.SLOT_OVERFLOW)
      .build(),
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
      .setCustomIconResId(R.drawable.ic_notification_close)
      .setSessionCommand(SessionCommand(ACTION_CLOSE, Bundle.EMPTY))
      .setDisplayName("Fechar")
      .setSlots(CommandButton.SLOT_OVERFLOW)
      .build(),
  )

  /**
   * X da notificação: pausa a música e remove a notificação. A fila continua
   * no serviço para o app retomar sem perder o ponto da faixa.
   */
  fun closeFromNotification() {
    val player = mediaSession?.player ?: return
    player.pause()
    // O listener de pausa limpa a flag; marcá-la depois garante que o Media3
    // não publique a notificação de novo em seguida.
    notificationDismissed = true
    stopForeground(STOP_FOREGROUND_REMOVE)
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
    private const val ENABLE_LEGACY_AUDIO_EFFECTS = false
    const val CHANNEL_ID = "six_media3_playback"
    const val NOTIFICATION_ID = 0x5A1
    const val ACTION_FAVORITE = "SIX_FAVORITE"
    const val ACTION_CLOSE = "SIX_CLOSE_NOTIFICATION"
    private const val PLAYBACK_STATE_PREFERENCES = "six_playback_state_v1"
    private const val KEY_QUEUE = "queue"
    private const val KEY_INDEX = "index"
    private const val KEY_POSITION_MS = "position_ms"
    private const val KEY_REPEAT_MODE = "repeat_mode"
    private const val KEY_PLAYBACK_SPEED = "playback_speed"
    private const val STATE_PERSIST_INTERVAL_MS = 10_000L
    private const val ARTWORK_SIZE = 384
  }
}
