package com.igdemo.mediacache

import android.net.Uri
import com.facebook.common.executors.CallerThreadExecutor
import com.facebook.datasource.BaseDataSubscriber
import com.facebook.datasource.DataSource
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.request.ImageRequest
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.igdemo.specs.NativeIGMediaCacheSpec
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONObject

/**
 * Story media cache for Android.
 *
 * React Native's <Image> on Android is backed by Fresco (Meta's image pipeline,
 * the same one the Instagram Android app uses). Prefetching straight into
 * Fresco's disk cache means the story viewer's <Image> gets a disk hit instead
 * of a network round trip when the user taps into the next reel.
 */
class NativeIGMediaCacheModule(reactContext: ReactApplicationContext) :
    NativeIGMediaCacheSpec(reactContext) {

  private val prefetched = AtomicInteger(0)
  private val alreadyCached = AtomicInteger(0)
  private val failed = AtomicInteger(0)

  private val trayFile: File
    get() = File(reactApplicationContext.cacheDir, "ig_reels_tray.json")

  override fun getName() = NAME

  override fun prefetch(urls: ReadableArray, promise: Promise) {
    val pipeline = Fresco.getImagePipeline()
    val total = urls.size()
    if (total == 0) {
      promise.resolve(0)
      return
    }
    val remaining = AtomicInteger(total)
    val newlyCached = AtomicInteger(0)
    fun done() {
      if (remaining.decrementAndGet() == 0) promise.resolve(newlyCached.get())
    }
    for (i in 0 until total) {
      val url = urls.getString(i) ?: run { done(); null } ?: continue
      val uri = Uri.parse(url)
      if (pipeline.isInDiskCacheSync(uri)) {
        alreadyCached.incrementAndGet()
        done()
        continue
      }
      val source: DataSource<Void?> = pipeline.prefetchToDiskCache(ImageRequest.fromUri(uri), null)
      source.subscribe(
          object : BaseDataSubscriber<Void?>() {
            override fun onNewResultImpl(dataSource: DataSource<Void?>) {
              if (dataSource.isFinished) {
                prefetched.incrementAndGet()
                newlyCached.incrementAndGet()
                done()
              }
            }

            override fun onFailureImpl(dataSource: DataSource<Void?>) {
              failed.incrementAndGet()
              done()
            }
          },
          CallerThreadExecutor.getInstance())
    }
  }

  override fun isCached(url: String): Boolean =
      Fresco.getImagePipeline().let { it.isInBitmapMemoryCache(Uri.parse(url)) || it.isInDiskCacheSync(Uri.parse(url)) }

  override fun persistTray(json: String) {
    try {
      val tmp = File(trayFile.parentFile, trayFile.name + ".tmp")
      tmp.writeText(json)
      tmp.renameTo(trayFile) // atomic swap so a crash never leaves a half-written tray
    } catch (_: Exception) {}
  }

  override fun readPersistedTray(): String? =
      try {
        if (trayFile.exists()) trayFile.readText() else null
      } catch (_: Exception) {
        null
      }

  override fun getStats(): String {
    val diskBytes =
        File(reactApplicationContext.cacheDir, "image_cache")
            .walkTopDown()
            .filter { it.isFile }
            .sumOf { it.length() }
    return JSONObject()
        .put("platform", "android-fresco")
        .put("prefetched", prefetched.get())
        .put("alreadyCached", alreadyCached.get())
        .put("failed", failed.get())
        .put("diskBytes", diskBytes)
        .toString()
  }

  override fun clear() {
    Fresco.getImagePipeline().clearCaches()
    trayFile.delete()
  }

  companion object {
    const val NAME = "NativeIGMediaCache"
  }
}
