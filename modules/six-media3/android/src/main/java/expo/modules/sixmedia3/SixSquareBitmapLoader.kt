package expo.modules.sixmedia3

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import androidx.media3.common.util.BitmapLoader
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceBitmapLoader
import com.google.common.util.concurrent.FutureCallback
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import com.google.common.util.concurrent.SettableFuture

/**
 * Carrega a capa da notificação sempre como um quadrado.
 *
 * O carregador padrão do Media3 mantém a proporção original do arquivo. Capas
 * com proporção diferente de 1:1 (por exemplo 1.1) chegavam à notificação
 * menores que a área reservada e apareciam "sem preenchimento". Aqui a imagem é
 * recortada no centro e desenhada sobre um quadrado, então ela preenche a capa
 * da notificação e da tela de bloqueio em qualquer proporção.
 */
@UnstableApi
class SixSquareBitmapLoader(context: Context) : BitmapLoader {

  private val delegate = DataSourceBitmapLoader(context)
  private val callbackExecutor = MoreExecutors.directExecutor()

  override fun supportsMimeType(mimeType: String): Boolean = delegate.supportsMimeType(mimeType)

  override fun decodeBitmap(data: ByteArray): ListenableFuture<Bitmap> = squared(delegate.decodeBitmap(data))

  override fun loadBitmap(uri: Uri): ListenableFuture<Bitmap> = squared(delegate.loadBitmap(uri))

  private fun squared(source: ListenableFuture<Bitmap>): ListenableFuture<Bitmap> {
    val result = SettableFuture.create<Bitmap>()
    Futures.addCallback(
      source,
      object : FutureCallback<Bitmap> {
        override fun onSuccess(bitmap: Bitmap?) {
          if (bitmap == null) {
            result.setException(IllegalStateException("Capa vazia"))
            return
          }
          try {
            result.set(toSquare(bitmap))
          } catch (error: Throwable) {
            result.setException(error)
          }
        }

        override fun onFailure(error: Throwable) {
          result.setException(error)
        }
      },
      callbackExecutor,
    )
    return result
  }

  private fun toSquare(source: Bitmap): Bitmap {
    val side = minOf(source.width, source.height)
    if (side <= 0) return source
    // Já quadrada e pequena: usa a mesma imagem, sem copiar.
    if (source.width == source.height && side <= MAX_EDGE) return source
    val target = minOf(side, MAX_EDGE)
    val output = Bitmap.createBitmap(target, target, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(output)
    canvas.drawColor(Color.BLACK)
    val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    val left = (source.width - side) / 2
    val top = (source.height - side) / 2
    canvas.drawBitmap(
      source,
      Rect(left, top, left + side, top + side),
      Rect(0, 0, target, target),
      paint,
    )
    return output
  }

  private companion object {
    /** Tamanho máximo da capa publicada na sessão de mídia. */
    const val MAX_EDGE = 768
  }
}
