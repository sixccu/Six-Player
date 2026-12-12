package expo.modules.sixmedia3

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import java.io.ByteArrayOutputStream
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

/**
 * Módulo JS do player Media3 do Six Player.
 *
 * O JS não fala com o ExoPlayer diretamente: ele conversa com o
 * [SixPlaybackService] por um MediaController, que é a forma recomendada pelo
 * Media3. Assim a reprodução continua no serviço quando a tela do app é
 * desligada, e a notificação/tela de bloqueio ficam sincronizadas.
 */
class SixMedia3Module : Module() {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var controller: MediaController? = null
  private var connectFuture: ListenableFuture<MediaController>? = null
  private var progressRunnable: Runnable? = null
  private var sampleRunnable: Runnable? = null
  private var lastEndedNotified = false
  private val favoriteCommandListener = object : MediaController.Listener {
    override fun onCustomCommand(controller: MediaController, command: SessionCommand, args: Bundle): ListenableFuture<SessionResult> {
      if (command.customAction == FAVORITE_COMMAND) safeSend("onFavoriteToggle")
      return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
    }
  }

  private val playerListener = object : Player.Listener {
    override fun onIsPlayingChanged(isPlaying: Boolean) {
      emitState()
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
      if (playbackState == Player.STATE_ENDED && !lastEndedNotified) {
        lastEndedNotified = true
        safeSend("onQueueEnded", statusMap())
      }
      if (playbackState != Player.STATE_ENDED) lastEndedNotified = false
      emitState()
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
      val current = controller ?: return
      safeSend(
        "onTrackChanged",
        mapOf(
          "index" to current.currentMediaItemIndex,
          "id" to (mediaItem?.mediaId ?: ""),
          "uri" to (mediaItem?.localConfiguration?.uri?.toString() ?: ""),
          "title" to (mediaItem?.mediaMetadata?.title?.toString() ?: ""),
          "artist" to (mediaItem?.mediaMetadata?.artist?.toString() ?: ""),
        ),
      )
      // Uma troca automática pode ocorrer sem uma mudança de play/pause.
      // Emitir o estado completo atualiza título, artista, capa e índice na UI.
      emitState()
    }
  }

  override fun definition() = ModuleDefinition {
    Name("SixMedia3")

    Events("onProgress", "onPlaybackState", "onTrackChanged", "onQueueEnded", "onAudioSample", "onFavoriteToggle")

    /**
     * Abre a conexão com o serviço de reprodução. Pode ser chamado várias
     * vezes: as chamadas seguintes reaproveitam o MediaController existente.
     */
    AsyncFunction("connect") { promise: Promise ->
      runOnMain {
        val context = appContext.reactContext
        if (context == null) {
          promise.reject("E_NO_CONTEXT", "Contexto do Android indisponível.", null)
          return@runOnMain
        }
        if (controller != null) {
          startProgressLoop()
          promise.resolve(true)
          return@runOnMain
        }
        val future = connectFuture
        if (future != null) {
          future.addListener({
            try {
              promise.resolve(future.get() != null)
            } catch (error: Exception) {
              promise.reject("E_CONNECT", error.message ?: "Falha ao conectar ao serviço de mídia.", error)
            }
          }, ContextCompat.getMainExecutor(context))
          return@runOnMain
        }
        try {
          val token = SessionToken(context, ComponentName(context, SixPlaybackService::class.java))
          val newFuture = MediaController.Builder(context, token)
            .setListener(favoriteCommandListener)
            .buildAsync()
          connectFuture = newFuture
          newFuture.addListener({
            try {
              val connected = newFuture.get()
              controller = connected
              connected.addListener(playerListener)
              startProgressLoop()
              promise.resolve(true)
            } catch (error: Exception) {
              connectFuture = null
              promise.reject("E_CONNECT", error.message ?: "Falha ao conectar ao serviço de mídia.", error)
            }
          }, ContextCompat.getMainExecutor(context))
        } catch (error: Exception) {
          connectFuture = null
          promise.reject("E_CONNECT", error.message ?: "Falha ao criar o MediaController.", error)
        }
      }
    }

    /**
     * Instala a fila nativa. `repeatMode`: 0 = toca só esta faixa, 1 = repete
     * a faixa atual, 2 = repete a playlist inteira.
     */
    AsyncFunction("setQueue") { queueJson: String, startIndex: Int, autoPlay: Boolean, repeatMode: Int, startPositionSeconds: Double, promise: Promise ->
      runOnMain {
        val player = controller
        if (player == null) {
          promise.reject("E_NOT_CONNECTED", "O serviço de mídia ainda não está conectado.", null)
          return@runOnMain
        }
        try {
          val items = parseQueue(queueJson)
          if (items.isEmpty()) {
            promise.reject("E_EMPTY_QUEUE", "A fila de reprodução está vazia.", null)
            return@runOnMain
          }
          lastEndedNotified = false
          val safeIndex = startIndex.coerceIn(0, items.size - 1)
          // Trocar de modo (normal → próxima → repetir) remonta a fila sem
          // reiniciar a música: a posição atual é preservada.
          val startPositionMs = (startPositionSeconds.coerceAtLeast(0.0) * 1000).toLong()
          player.setMediaItems(items, safeIndex, startPositionMs)
          val safeRepeat = repeatMode.coerceIn(Player.REPEAT_MODE_OFF, Player.REPEAT_MODE_ALL)
          player.repeatMode = safeRepeat
          // Modo "toca só esta música": o serviço pausa no fim da faixa.
          sendStopAfter(player, safeRepeat == Player.REPEAT_MODE_OFF)
          player.prepare()
          if (autoPlay) player.play()
          // A sessão recebe a fila já preparada, permitindo que a notificação
          // derive imediatamente os comandos anterior/próxima.
          player.sendCustomCommand(SessionCommand(SixPlaybackService.SHOW_NOTIFICATION_COMMAND, Bundle.EMPTY), Bundle.EMPTY)
          promise.resolve(true)
        } catch (error: Exception) {
          promise.reject("E_SET_QUEUE", error.message ?: "Falha ao montar a fila.", error)
        }
      }
    }

    /** Troca a fonte sem fila (uso de reserva quando a fila nativa não é usada). */
    AsyncFunction("replace") { uri: String, autoPlay: Boolean, promise: Promise ->
      runOnMain {
        val player = controller
        if (player == null) {
          promise.reject("E_NOT_CONNECTED", "O serviço de mídia ainda não está conectado.", null)
          return@runOnMain
        }
        try {
          lastEndedNotified = false
          val item = MediaItem.Builder()
            .setUri(Uri.parse(uri))
            .setMediaMetadata(MediaMetadata.Builder().setIsBrowsable(false).setIsPlayable(true).build())
            .build()
          player.setMediaItem(item)
          player.prepare()
          if (autoPlay) player.play()
          promise.resolve(true)
        } catch (error: Exception) {
          promise.reject("E_REPLACE", error.message ?: "Falha ao trocar a faixa.", error)
        }
      }
    }

    AsyncFunction("play") { promise: Promise ->
      withController(promise, "E_PLAY") { it.play() }
    }

    AsyncFunction("pause") { promise: Promise ->
      withController(promise, "E_PAUSE") { it.pause() }
    }

    AsyncFunction("stop") { promise: Promise ->
      withController(promise, "E_STOP") {
        it.stop()
        it.clearMediaItems()
      }
    }

    AsyncFunction("seekTo") { seconds: Double, promise: Promise ->
      withController(promise, "E_SEEK") {
        it.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
      }
    }

    AsyncFunction("setVolume") { value: Double, promise: Promise ->
      withController(promise, "E_VOLUME") {
        it.volume = value.coerceIn(0.0, 1.0).toFloat()
      }
    }

    AsyncFunction("setPlaybackSpeed") { rate: Double, promise: Promise ->
      withController(promise, "E_RATE") {
        // O Build #5 alterava o tom junto com a velocidade. Não use
        // setPlaybackSpeed(), que preserva o pitch automaticamente no Media3.
        val speed = rate.coerceIn(0.25, 4.0).toFloat()
        it.setPlaybackParameters(PlaybackParameters(speed, speed))
      }
    }

    AsyncFunction("setRepeatMode") { mode: Int, promise: Promise ->
      withController(promise, "E_REPEAT") {
        val safeMode = mode.coerceIn(Player.REPEAT_MODE_OFF, Player.REPEAT_MODE_ALL)
        it.repeatMode = safeMode
        sendStopAfter(it, safeMode == Player.REPEAT_MODE_OFF)
      }
    }

    /** Estrela da notificação: cheia quando a faixa atual é favorita. */
    AsyncFunction("setFavorite") { value: Boolean, promise: Promise ->
      withController(promise, "E_FAVORITE") {
        it.sendCustomCommand(
          SessionCommand(SixPlaybackService.SET_FAVORITE_COMMAND, Bundle.EMPTY),
          Bundle().apply { putBoolean("favorite", value) },
        )
      }
    }

    AsyncFunction("skipToNext") { promise: Promise ->
      withController(promise, "E_NEXT") {
        if (it.hasNextMediaItem()) it.seekToNextMediaItem()
      }
    }

    AsyncFunction("skipToPrevious") { promise: Promise ->
      withController(promise, "E_PREVIOUS") {
        if (it.hasPreviousMediaItem()) it.seekToPreviousMediaItem()
      }
    }

    /**
     * Atualiza título, artista e capa do item em reprodução (a capa costuma
     * ser lida do arquivo depois que a música já começou a tocar).
     */
    AsyncFunction("updateMetadata") { title: String, artist: String, artwork: String, mediaId: String, promise: Promise ->
      runOnMain {
        val player = controller
        if (player == null || player.mediaItemCount == 0) {
          promise.reject("E_NOT_CONNECTED", "O serviço de mídia ainda não está conectado.", null)
          return@runOnMain
        }
        try {
          val targetIndex = if (mediaId.isNotEmpty()) {
            (0 until player.mediaItemCount).firstOrNull { index -> player.getMediaItemAt(index).mediaId == mediaId }
          } else null
          val itemIndex = if (mediaId.isNotEmpty()) targetIndex ?: -1 else player.currentMediaItemIndex
          if (itemIndex !in 0 until player.mediaItemCount) {
            promise.reject("E_METADATA_ITEM", "A faixa não está presente na fila nativa.", null)
            return@runOnMain
          }
          val item = player.getMediaItemAt(itemIndex)
          val metadata = item.mediaMetadata.buildUpon()
            .setTitle(title)
            .setArtist(artist)
            .apply {
              val artworkUri = if (artwork.isNotEmpty()) Uri.parse(artwork) else fallbackArtworkUri()
              setArtworkUri(artworkUri)
              // O Builder.populate mantém campos antigos se não forem limpos:
              // sem isso a faixa sem capa herdava o bitmap da faixa anterior.
              setArtworkData(null, null)
              if (artwork.isNotEmpty()) readArtworkBytes(artworkUri)?.let { setArtworkData(it, null) }
            }
            .build()
          player.replaceMediaItem(itemIndex, item.buildUpon().setMediaMetadata(metadata).build())
          promise.resolve(true)
        } catch (error: Exception) {
          promise.reject("E_METADATA", error.message ?: "Falha ao atualizar os metadados.", error)
        }
      }
    }

    /** Estado atual, útil logo depois de reconectar (app voltando do segundo plano). */
    AsyncFunction("getStatus") { promise: Promise ->
      runOnMain {
        val player = controller
        if (player == null) {
          promise.reject("E_NOT_CONNECTED", "O serviço de mídia ainda não está conectado.", null)
          return@runOnMain
        }
        promise.resolve(statusMap())
      }
    }

    /**
     * Liga/desliga o envio da forma de onda (usada pelo fundo reativo). O
     * Visualizer já está anexado à sessão de áudio do serviço; aqui só
     * repassamos as amostras para o JS na cadência da interface.
     */
    AsyncFunction("setAudioSamplingEnabled") { enabled: Boolean ->
      if (enabled) startSampleLoop() else stopSampleLoop()
      true
    }

    AsyncFunction("isIgnoringBatteryOptimizations") { promise: Promise ->
      runOnMain {
        val context = appContext.reactContext
        if (context == null) {
          promise.resolve(false)
          return@runOnMain
        }
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        promise.resolve(powerManager?.isIgnoringBatteryOptimizations(context.packageName) == true)
      }
    }

    /**
     * Abre o diálogo do Android "Permitir execução contínua do app em segundo
     * plano?" direto, sem nenhuma tela intermediária do app.
     */
    AsyncFunction("requestIgnoreBatteryOptimizations") { promise: Promise ->
      runOnMain {
        val context = appContext.reactContext
        if (context == null) {
          promise.resolve(false)
          return@runOnMain
        }
        try {
          val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
          if (powerManager?.isIgnoringBatteryOptimizations(context.packageName) == true) {
            promise.resolve(true)
            return@runOnMain
          }
          val intent = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${context.packageName}"),
          )
          intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          context.startActivity(intent)
          promise.resolve(true)
        } catch (error: Exception) {
          promise.resolve(false)
        }
      }
    }

    OnDestroy {
      stopProgressLoop()
      stopSampleLoop()
      controller?.let { connected ->
        try {
          connected.removeListener(playerListener)
        } catch (_: Exception) {
        }
      }
      connectFuture?.let { future ->
        try {
          MediaController.releaseFuture(future)
        } catch (_: Exception) {
        }
      }
      controller = null
      connectFuture = null
    }
  }

  private fun runOnMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else mainHandler.post(block)
  }

  private fun withController(promise: Promise, code: String, action: (MediaController) -> Unit) {
    runOnMain {
      val player = controller
      if (player == null) {
        promise.reject("E_NOT_CONNECTED", "O serviço de mídia ainda não está conectado.", null)
        return@runOnMain
      }
      try {
        action(player)
        promise.resolve(true)
      } catch (error: Exception) {
        promise.reject(code, error.message ?: "Falha ao comandar o player.", error)
      }
    }
  }

  private fun startProgressLoop() {
    if (progressRunnable != null) return
    val runnable = object : Runnable {
      override fun run() {
        val player = controller
        if (player != null) safeSend("onProgress", statusMap())
        mainHandler.postDelayed(this, PROGRESS_INTERVAL_MS)
      }
    }
    progressRunnable = runnable
    mainHandler.post(runnable)
  }

  private fun stopProgressLoop() {
    progressRunnable?.let { mainHandler.removeCallbacks(it) }
    progressRunnable = null
  }

  private fun startSampleLoop() {
    if (sampleRunnable != null) return
    val runnable = object : Runnable {
      override fun run() {
        val waveform = SixPlaybackBridge.latestWaveform
        if (waveform != null && waveform.isNotEmpty()) {
          // 128 pontos bastam para o pulso e reduzem o tráfego pela ponte.
          val stride = maxOf(1, waveform.size / 128)
          val frames = ArrayList<Double>(128)
          var index = 0
          while (index < waveform.size) {
            frames.add(waveform[index].toDouble())
            index += stride
          }
          safeSend(
            "onAudioSample",
            mapOf(
              "channels" to listOf(mapOf("frames" to frames)),
              "timestamp" to System.currentTimeMillis() / 1000.0,
            ),
          )
        }
        mainHandler.postDelayed(this, SAMPLE_INTERVAL_MS)
      }
    }
    sampleRunnable = runnable
    mainHandler.post(runnable)
  }

  private fun stopSampleLoop() {
    sampleRunnable?.let { mainHandler.removeCallbacks(it) }
    sampleRunnable = null
  }

  private fun emitState() {
    safeSend("onPlaybackState", statusMap())
  }

  private fun statusMap(): Map<String, Any?> {
    val player = controller ?: return mapOf(
      "isLoaded" to false,
      "playing" to false,
      "currentTime" to 0.0,
      "duration" to 0.0,
      "buffered" to 0.0,
      "isBuffering" to false,
      "state" to "idle",
      "mediaItemIndex" to -1,
      "mediaItemUri" to "",
      "mediaItemId" to "",
      "mediaItemTitle" to "",
      "mediaItemArtist" to "",
    )
    val duration = if (player.duration == C.TIME_UNSET) 0L else player.duration
    return mapOf(
      "isLoaded" to (player.playbackState != Player.STATE_IDLE && player.mediaItemCount > 0),
      "playing" to player.isPlaying,
      "currentTime" to player.currentPosition / 1000.0,
      "duration" to duration / 1000.0,
      "buffered" to player.bufferedPosition / 1000.0,
      "isBuffering" to player.isLoading,
      "state" to stateName(player.playbackState),
      "mediaItemIndex" to player.currentMediaItemIndex,
      "mediaItemUri" to (player.currentMediaItem?.localConfiguration?.uri?.toString() ?: ""),
      "mediaItemId" to (player.currentMediaItem?.mediaId ?: ""),
      "mediaItemTitle" to (player.currentMediaItem?.mediaMetadata?.title?.toString() ?: ""),
      "mediaItemArtist" to (player.currentMediaItem?.mediaMetadata?.artist?.toString() ?: ""),
    )
  }

  private fun stateName(state: Int): String = when (state) {
    Player.STATE_BUFFERING -> "buffering"
    Player.STATE_READY -> "ready"
    Player.STATE_ENDED -> "ended"
    else -> "idle"
  }

  /** Informa ao serviço se ele deve parar ao fim da faixa atual. */
  private fun sendStopAfter(controller: MediaController, stop: Boolean) {
    try {
      controller.sendCustomCommand(
        SessionCommand(SixPlaybackService.SET_STOP_AFTER_COMMAND, Bundle.EMPTY),
        Bundle().apply { putBoolean("stopAfterTrack", stop) },
      )
    } catch (_: Exception) {
      // Comando opcional: se o serviço ainda não aceita, a fila continua tocando.
    }
  }

  private fun parseQueue(queueJson: String): List<MediaItem> {
    val items = ArrayList<MediaItem>()
    val array = JSONArray(queueJson)
    for (index in 0 until array.length()) {
      val entry = array.optJSONObject(index) ?: continue
      val uri = entry.optString("uri")
      if (uri.isEmpty()) continue
      val artwork = entry.optString("artwork")
      val metadata = MediaMetadata.Builder()
        .setTitle(entry.optString("title"))
        .setArtist(entry.optString("artist"))
        .setAlbumTitle(entry.optString("album"))
        // Duração conhecida pelo JS: usada pelo modo "toca só esta música"
        // para voltar ao fim da faixa que terminou.
        .setDurationMs(entry.optDouble("duration", 0.0).takeIf { it > 0.0 }?.let { (it * 1000).toLong() })
        .setIsBrowsable(false)
        .setIsPlayable(true)
        .apply {
          setArtworkUri(if (artwork.isNotEmpty()) Uri.parse(artwork) else fallbackArtworkUri())
        }
        .build()
      items.add(
        MediaItem.Builder()
          .setMediaId(entry.optString("id"))
          .setUri(uri)
          .setMediaMetadata(metadata)
          .build(),
      )
    }
    return items
  }

  private fun fallbackArtworkUri(): Uri {
    val packageName = appContext.reactContext?.packageName ?: "com.app.onemusicplayer"
    return Uri.parse("android.resource://$packageName/${R.drawable.six_app_logo}")
  }

  /** Lê e centraliza a capa em bitmap quadrado para o largeIcon da notificação. */
  private fun readArtworkBytes(uri: Uri): ByteArray? {
    return try {
      val context = appContext.reactContext ?: return null
      context.contentResolver.openInputStream(uri)?.use { input ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        var total = 0
        while (true) {
          val count = input.read(buffer)
          if (count <= 0) break
          total += count
          if (total > 4 * 1024 * 1024) return null
          output.write(buffer, 0, count)
        }
        val sourceBytes = output.toByteArray()
        val source = BitmapFactory.decodeByteArray(sourceBytes, 0, sourceBytes.size) ?: return null
        val side = minOf(source.width, source.height)
        val left = (source.width - side) / 2
        val top = (source.height - side) / 2
        val square = if (source.width == source.height) source
        else Bitmap.createBitmap(source, left, top, side, side)
        val normalized = Bitmap.createScaledBitmap(square, 768, 768, true)
        val result = ByteArrayOutputStream()
        normalized.compress(Bitmap.CompressFormat.JPEG, 92, result)
        if (square !== source) square.recycle()
        if (normalized !== square) normalized.recycle()
        if (source !== square) source.recycle()
        result.toByteArray()
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun safeSend(event: String, payload: Map<String, Any?>? = null) {
    try {
      if (payload == null) sendEvent(event) else sendEvent(event, payload)
    } catch (_: Exception) {
      // A tela pode ter sido destruída entre o evento nativo e a entrega no JS.
    }
  }

  private companion object {
    const val FAVORITE_COMMAND = "SIX_FAVORITE"
    // As letras usam este relógio para escolher a linha ativa. 150 ms deixava
    // defasagem perceptível, mas 60 ms fazia a tela inteira re-renderizar em
    // excesso durante a reprodução. 100 ms equilibra sincronização e fluidez.
    const val PROGRESS_INTERVAL_MS = 100L
    const val SAMPLE_INTERVAL_MS = 70L
  }
}
