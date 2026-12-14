package expo.modules.sixmedia3

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.os.Bundle
import android.util.Log
import java.security.MessageDigest
import androidx.core.app.NotificationCompat
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaNotification
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaStyleNotificationHelper
import com.google.common.collect.ImmutableList

/**
 * Notificação de mídia do Six Player.
 *
 * O provedor padrão do Media3 usava o `artworkUri` (que pode apontar para um
 * arquivo interno) e descartava qualquer botão que não estivesse nos slots
 * principais da sessão. Aqui a notificação é montada à mão: a capa entra como
 * `largeIcon` (bitmap já redimensionado, pronto para o cartão de mídia do
 * Android 13+) e anterior/play/próxima ocupam as ações compactas, enquanto
 * favorito e fechar aparecem nas ações expandidas.
 */
class SixNotificationProvider(private val service: SixPlaybackService) : MediaNotification.Provider {

  private val context: Context = service.applicationContext
  private var cachedArtworkKey: String? = null
  private var cachedArtwork: Bitmap? = null

  override fun createNotification(
    mediaSession: MediaSession,
    mediaButtonPreferences: ImmutableList<CommandButton>,
    actionFactory: MediaNotification.ActionFactory,
    onNotificationChangedCallback: MediaNotification.Provider.Callback,
  ): MediaNotification {
    ensureChannel()
    val player = mediaSession.player
    val metadata = player.mediaMetadata
    val playing = player.playWhenReady && player.playbackState != Player.STATE_ENDED

    val builder = NotificationCompat.Builder(context, SixPlaybackService.CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_notification_app)
      .setContentTitle(metadata.title?.toString().orEmpty().ifEmpty { "Six Player" })
      .setContentText(metadata.artist?.toString().orEmpty())
      .setSubText(notificationSubText(metadata, player.repeatMode, player.mediaItemCount))
      .setLargeIcon(loadArtwork(metadata, player.currentMediaItem?.mediaId.orEmpty()))
      .setContentIntent(contentIntent())
      .setShowWhen(false)
      .setOnlyAlertOnce(true)
      .setOngoing(playing)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
      .addAction(
        R.drawable.ic_notification_previous,
        "Faixa anterior",
        actionFactory.createMediaActionPendingIntent(mediaSession, Player.COMMAND_SEEK_TO_PREVIOUS.toLong()),
      )
      .addAction(
        if (playing) R.drawable.ic_notification_pause else R.drawable.ic_notification_play,
        if (playing) "Pausar" else "Reproduzir",
        actionFactory.createMediaActionPendingIntent(mediaSession, Player.COMMAND_PLAY_PAUSE.toLong()),
      )
      .addAction(
        R.drawable.ic_notification_next,
        "Próxima faixa",
        actionFactory.createMediaActionPendingIntent(mediaSession, Player.COMMAND_SEEK_TO_NEXT.toLong()),
      )
      .setStyle(MediaStyleNotificationHelper.MediaStyle(mediaSession).setShowActionsInCompactView(0, 1, 2))

    // Estrela e X: as ações são criadas a partir dos botões que o serviço
    // registrou na MediaSession, então o comando chega ao mesmo onCustomCommand.
    customAction(mediaSession, mediaButtonPreferences, actionFactory, SixPlaybackService.ACTION_FAVORITE)
      ?.let { builder.addAction(it) }
    customAction(mediaSession, mediaButtonPreferences, actionFactory, SixPlaybackService.ACTION_CLOSE)
      ?.let { builder.addAction(it) }

    return MediaNotification(SixPlaybackService.NOTIFICATION_ID, builder.build())
  }

  /** O X é tratado aqui mesmo: pausa a reprodução e remove a notificação. */
  override fun handleCustomCommand(session: MediaSession, action: String, extras: Bundle): Boolean {
    if (action == SixPlaybackService.ACTION_CLOSE) {
      service.closeFromNotification()
      return true
    }
    return false
  }

  private fun customAction(
    mediaSession: MediaSession,
    mediaButtonPreferences: ImmutableList<CommandButton>,
    actionFactory: MediaNotification.ActionFactory,
    action: String,
  ): NotificationCompat.Action? {
    val button = mediaButtonPreferences.firstOrNull { it.sessionCommand?.customAction == action } ?: return null
    return actionFactory.createCustomActionFromCustomCommandButton(mediaSession, button)
  }

  private fun contentIntent(): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      0,
      launch,
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  /**
   * Capa da notificação: prefere o bitmap embutido no MediaMetadata (o módulo
   * já envia a capa normalizada) e cai para o `artworkUri`. O bitmap é
   * reduzido a 288 px porque a notificação nunca mostra mais que isso e
   * bitmaps grandes demais estouram o limite do Binder.
   */
  private fun notificationSubText(metadata: MediaMetadata, repeatMode: Int, queueSize: Int): String {
    val explicitMode = metadata.extras?.getString(SixPlaybackService.PLAYBACK_MODE_EXTRA)
    val modeLabel = when (explicitMode) {
      "repeat" -> "Repetir faixa atual"
      "auto" -> "Percorrer a fila uma vez"
      "off" -> "Tocar apenas esta faixa"
      else -> when {
        repeatMode == Player.REPEAT_MODE_ONE -> "Repetir faixa atual"
        queueSize > 1 -> "Percorrer a fila uma vez"
        else -> "Tocar apenas esta faixa"
      }
    }
    return listOfNotNull(metadata.albumTitle?.toString()?.takeIf { it.isNotBlank() }, modeLabel).joinToString(" • ")
  }

  /** Forces a URI reread when a metadata update reuses the same artwork path. */
  fun invalidateCachedArtwork() {
    cachedArtworkKey = null
    cachedArtwork = null
  }

  private fun loadArtwork(metadata: MediaMetadata, mediaId: String): Bitmap? {
    val dataHash = metadata.artworkData?.let { data ->
      MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { byte -> "%02x".format(byte.toInt() and 0xFF) }
    } ?: "no-data"
    val key = listOf(mediaId, metadata.artworkUri?.toString().orEmpty(), dataHash).joinToString("|")
    if (key == cachedArtworkKey) return cachedArtwork
    val bitmap = decodeArtwork(metadata)?.let(::scaleForNotification)
    cachedArtworkKey = key
    cachedArtwork = bitmap
    return bitmap
  }

  private fun decodeArtwork(metadata: MediaMetadata): Bitmap? {
    val data = metadata.artworkData
    if (data != null && data.isNotEmpty()) {
      try {
        BitmapFactory.decodeByteArray(data, 0, data.size)?.let { return it }
      } catch (error: Exception) {
        Log.w("SixNotification", "Capa embutida inválida: ${error.message}")
      }
    }
    val uri = metadata.artworkUri ?: return null
    return try {
      context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
    } catch (error: Exception) {
      Log.w("SixNotification", "Não foi possível ler a capa $uri: ${error.message}")
      null
    }
  }

  private fun scaleForNotification(source: Bitmap): Bitmap {
    if (source.width <= 0 || source.height <= 0) return source
    if (source.width == ARTWORK_MAX_SIZE && source.height == ARTWORK_MAX_SIZE) return source
    val square = Bitmap.createBitmap(ARTWORK_MAX_SIZE, ARTWORK_MAX_SIZE, Bitmap.Config.ARGB_8888)
    val scale = maxOf(ARTWORK_MAX_SIZE.toFloat() / source.width, ARTWORK_MAX_SIZE.toFloat() / source.height)
    val width = source.width * scale
    val height = source.height * scale
    val bounds = RectF(
      (ARTWORK_MAX_SIZE - width) / 2f,
      (ARTWORK_MAX_SIZE - height) / 2f,
      (ARTWORK_MAX_SIZE + width) / 2f,
      (ARTWORK_MAX_SIZE + height) / 2f,
    )
    Canvas(square).drawBitmap(source, null, bounds, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
    return square
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (manager.getNotificationChannel(SixPlaybackService.CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      SixPlaybackService.CHANNEL_ID,
      context.getString(R.string.six_media3_channel_name),
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  private companion object {
    const val ARTWORK_MAX_SIZE = 288
  }
}
