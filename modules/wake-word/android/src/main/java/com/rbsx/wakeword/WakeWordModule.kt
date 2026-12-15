package com.rbsx.wakeword

import android.content.Context
import android.os.Bundle
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.RecognitionListener
import org.vosk.android.SpeechService
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

private const val MODULE_NAME = "WakeWord"
private const val EVENT_WAKE = "onWake"
private const val EVENT_PROGRESS = "onProgress"
private const val EVENT_ERROR = "onError"
private const val SAMPLE_RATE = 16000f
private const val MODEL_DIR = "wake-word/uz"
private const val COOLDOWN_MS = 2500L

/**
 * Listens on the phone itself for one phrase ("salom qarz daftar") and tells
 * JS when it hears it. Nothing leaves the phone: recognition runs offline on a
 * small Vosk model with a tiny grammar, so it is cheap enough to keep running
 * while the app is open. JS decides when it runs; this only starts and stops.
 */
class WakeWordModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()
  private var model: Model? = null
  private var service: SpeechService? = null
  private var lastWake = 0L
  @Volatile private var downloading = false
  // Bumped by every stop: a start queued before it must not begin after it.
  @Volatile private var generation = 0

  override fun definition() = ModuleDefinition {
    Name(MODULE_NAME)
    Events(EVENT_WAKE, EVENT_PROGRESS, EVENT_ERROR)

    Function("isModelReady") {
      modelReady()
    }

    AsyncFunction("downloadModel") { url: String, promise: Promise ->
      if (downloading) {
        promise.reject("BUSY", "Model is already downloading", null)
        return@AsyncFunction
      }
      downloading = true
      worker.execute {
        try {
          download(url)
          promise.resolve(null)
        } catch (error: Exception) {
          promise.reject("DOWNLOAD_FAILED", error.message ?: "Download failed", error)
        } finally {
          downloading = false
        }
      }
    }

    AsyncFunction("start") { phrases: List<String>, decoys: List<String>, promise: Promise ->
      val ticket = generation
      worker.execute {
        try {
          startListening(phrases, decoys, ticket)
          promise.resolve(null)
        } catch (error: Exception) {
          stopService()
          promise.reject("START_FAILED", error.message ?: "Could not start", error)
        }
      }
    }

    // Synchronous on purpose: the microphone must be free before the live
    // talk opens it a moment later.
    Function("stop") {
      stopListening()
    }

    OnDestroy {
      stopListening()
      worker.execute {
        model?.close()
        model = null
      }
      worker.shutdown()
    }
  }

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is unavailable" }

  private val modelDir: File
    get() = File(context.filesDir, MODEL_DIR)

  private fun modelReady(): Boolean = File(modelDir, "am").isDirectory || File(modelDir, "conf").isDirectory

  private fun startListening(phrases: List<String>, decoys: List<String>, ticket: Int) {
    synchronized(this) { if (service != null || ticket != generation) return }
    if (!modelReady()) throw IllegalStateException("Model is not downloaded")
    // The native library loads here, on first use, not at app start.
    val loaded = model ?: run {
      LibVosk.setLogLevel(LogLevel.WARNINGS)
      Model(modelDir.absolutePath)
    }.also { model = it }

    // Only these words can be recognised; anything else becomes [unk]. That
    // keeps it light and makes random speech unlikely to match.
    val grammar = JSONArray().apply {
      phrases.forEach { put(it) }
      // Words heard alone (just "qarz") land here instead of being forced into the phrase.
      decoys.forEach { put(it) }
      put("[unk]")
    }.toString()
    val recognizer = Recognizer(loaded, SAMPLE_RATE, grammar)
    val keys = phrases.map { normalize(it) }.filter { it.isNotEmpty() }

    val listener = object : RecognitionListener {
      override fun onPartialResult(hypothesis: String?) {
        // A partial match must be the full phrase; it fires as soon as it is said.
        val text = read(hypothesis, "partial")
        if (keys.isNotEmpty() && text.contains(keys.first())) wake(recognizer)
      }

      override fun onResult(hypothesis: String?) {
        val text = read(hypothesis, "text")
        if (keys.any { text.contains(it) }) wake(recognizer)
      }

      override fun onFinalResult(hypothesis: String?) = Unit

      override fun onError(exception: Exception?) {
        sendEvent(EVENT_ERROR, Bundle().apply {
          putString("code", "RECOGNIZER")
          putString("message", exception?.message ?: "Recognizer error")
        })
      }

      override fun onTimeout() = Unit
    }

    val next = SpeechService(recognizer, SAMPLE_RATE)
    synchronized(this) {
      if (service != null || ticket != generation) {
        next.shutdown()
        return
      }
      service = next
    }
    next.startListening(listener)
  }

  private fun wake(recognizer: Recognizer) {
    val now = System.currentTimeMillis()
    if (now - lastWake < COOLDOWN_MS) return
    lastWake = now
    recognizer.reset()
    sendEvent(EVENT_WAKE, Bundle())
  }

  private fun stopListening() {
    val current = synchronized(this) {
      generation += 1
      service.also { service = null }
    } ?: return
    try {
      current.stop()
      current.shutdown()
    } catch (_: Exception) {
      // Already stopped by the system.
    }
  }

  private fun stopService() {
    val current = synchronized(this) { service.also { service = null } } ?: return
    try {
      current.shutdown()
    } catch (_: Exception) {
    }
  }

  private fun read(json: String?, key: String): String =
    try {
      normalize(JSONObject(json ?: "{}").optString(key))
    } catch (_: Exception) {
      ""
    }

  private fun normalize(text: String): String =
    text.lowercase().replace("[unk]", " ").replace(Regex("[^a-z' ]"), " ").replace(Regex("\\s+"), " ").trim()

  private fun download(url: String) {
    val root = File(context.filesDir, "wake-word")
    val zip = File(context.cacheDir, "wake-word-model.zip")
    val staging = File(root, "staging")
    staging.deleteRecursively()
    staging.mkdirs()

    val connection = (URL(url).openConnection() as HttpURLConnection).apply {
      connectTimeout = 15000
      readTimeout = 30000
    }
    try {
      if (connection.responseCode !in 200..299) throw IllegalStateException("HTTP ${connection.responseCode}")
      val total = connection.contentLengthLong
      var done = 0L
      var lastPercent = -1
      connection.inputStream.use { input ->
        FileOutputStream(zip).use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            done += read
            if (total > 0) {
              // The last few percent is unpacking.
              val percent = ((done * 95) / total).toInt()
              if (percent != lastPercent) {
                lastPercent = percent
                sendEvent(EVENT_PROGRESS, Bundle().apply { putInt("percent", percent) })
              }
            }
          }
        }
      }
    } finally {
      connection.disconnect()
    }

    val stagingPath = staging.canonicalPath + File.separator
    ZipInputStream(zip.inputStream().buffered()).use { input ->
      while (true) {
        val entry = input.nextEntry ?: break
        val target = File(staging, entry.name)
        // Never write outside the staging folder.
        if (!target.canonicalPath.startsWith(stagingPath)) continue
        if (entry.isDirectory) {
          target.mkdirs()
        } else {
          target.parentFile?.mkdirs()
          FileOutputStream(target).use { input.copyTo(it) }
        }
      }
    }
    zip.delete()

    // The archive holds one top folder; the model is whichever folder has "am".
    val found = staging.walkTopDown().maxDepth(2).firstOrNull { File(it, "am").isDirectory }
      ?: throw IllegalStateException("Model files not found in the archive")
    modelDir.deleteRecursively()
    modelDir.parentFile?.mkdirs()
    if (!found.renameTo(modelDir)) throw IllegalStateException("Could not move the model")
    staging.deleteRecursively()
    sendEvent(EVENT_PROGRESS, Bundle().apply { putInt("percent", 100) })
  }
}
