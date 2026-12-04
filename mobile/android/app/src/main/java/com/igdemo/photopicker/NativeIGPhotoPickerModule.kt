package com.igdemo.photopicker

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.exifinterface.media.ExifInterface
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.igdemo.specs.NativeIGPhotoPickerSpec
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Story photo picker for Android: the system Photo Picker (no storage permission needed),
 * decoded off the main thread with subsampling, EXIF-rotated, downscaled to <= 2160 px,
 * written as JPEG into cacheDir and returned as a file:// URI.
 */
class NativeIGPhotoPickerModule(private val ctx: ReactApplicationContext) :
    NativeIGPhotoPickerSpec(ctx), ActivityEventListener {

  private var pending: Promise? = null
  private val io = Executors.newSingleThreadExecutor()

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName() = NAME

  override fun pickImage(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("E_NO_ACTIVITY", "No foreground activity")
      return
    }
    // Our activity is in the foreground (it just received the tap), so no picker can be on top of
    // it: any pending promise is stale (e.g. the result was lost to activity recreation). Cancel it.
    pending?.resolve(null)
    pending = promise
    val intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
        } else {
          Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE)
        }
    try {
      activity.startActivityForResult(intent, REQUEST_CODE)
    } catch (e: Exception) {
      pending = null
      promise.reject("E_PICK", e.message, e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return
    val promise = pending ?: return
    pending = null
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      promise.resolve(null) // cancelled
      return
    }
    io.execute {
      try {
        promise.resolve(writeJpeg(uri))
      } catch (e: Exception) {
        promise.reject("E_PICK", e.message ?: "could not read image", e)
      }
    }
  }

  override fun onNewIntent(intent: Intent) {}

  private fun writeJpeg(uri: Uri): com.facebook.react.bridge.WritableMap {
    val resolver = ctx.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
    val decoded =
        resolver.openInputStream(uri).use {
          BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: throw IllegalArgumentException("unsupported image")
    val rotation =
        resolver.openInputStream(uri).use { stream ->
          when (stream?.let { ExifInterface(it) }?.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
          }
        }
    val scale = minOf(1f, MAX_SIDE.toFloat() / maxOf(decoded.width, decoded.height))
    val matrix = Matrix().apply {
      postScale(scale, scale)
      postRotate(rotation)
    }
    val out = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    val file = File(ctx.cacheDir, "story_pick_${UUID.randomUUID()}.jpg")
    file.outputStream().use { out.compress(Bitmap.CompressFormat.JPEG, 90, it) }
    return Arguments.createMap().apply {
      putString("uri", Uri.fromFile(file).toString())
      putInt("width", out.width)
      putInt("height", out.height)
    }
  }

  companion object {
    const val NAME = "NativeIGPhotoPicker"
    private const val REQUEST_CODE = 0x1651
    private const val MAX_SIDE = 2160
  }
}
