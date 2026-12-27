package dev.aven2.home.phone

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import dev.aven2.home.land.Pic
import dev.aven2.home.land.PicSource
import java.io.FileNotFoundException
import java.io.InputStream
import java.nio.ByteBuffer

/** The places' pictures, unpacked by the phone. */
internal class PhonePictures(private val open: (String) -> InputStream) : PicSource {
  override fun open(name: String): Pic {
    val o = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888; inPremultiplied = false; inScaled = false }
    val bm = open.invoke(name).use { BitmapFactory.decodeStream(it, null, o) } ?: throw FileNotFoundException(name)
    val b = ByteBuffer.allocateDirect(bm.width * bm.height * 4); bm.copyPixelsToBuffer(b); b.position(0); val p = Pic(bm.width, bm.height, b); bm.recycle(); return p
  }
}
