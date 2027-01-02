package app.stash.downloader

import android.app.ActivityManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import kotlinx.coroutines.CompletableDeferred
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Finds, downloads and installs a new version of Stash. The releases are public, so no token is used. */
object Updates {
  private const val RELEASES = "https://github.com/dharshakch97/stash/releases/"

  /** Android's question to the owner, kept here while Stash is not in front. Android does not let it open then. */
  private var question: Intent? = null
  private var result: CompletableDeferred<String?>? = null

  private fun folder(context: Context) = File(context.cacheDir, "update")
  fun clear(context: Context) { folder(context).deleteRecursively() }

  private fun connect(address: String): HttpURLConnection {
    // Redirects are followed, but never from https to http.
    val connection = URL(address).openConnection() as HttpURLConnection
    connection.connectTimeout = 20_000
    connection.readTimeout = 20_000
    if (connection.responseCode != 200) { connection.disconnect(); throw IOException("GitHub answered ${connection.responseCode}.") }
    return connection
  }

  /** The newest release's version.json. */
  fun newest(): String = try {
    val connection = connect("${RELEASES}latest/download/version.json")
    try { connection.inputStream.bufferedReader().use { it.readText() }.also { JSONObject(it) } } finally { connection.disconnect() }
  } catch (e: Exception) {
    throw StashError("Stash could not check for updates. Check your internet connection, then try again.", e)
  }

  /** Android 8 and newer ask the owner to allow this once. Older versions ask while installing. */
  fun allowed(context: Context) = Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()
  fun askToAllow(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
  }

  private fun sumOf(file: File): String {
    val sum = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { from -> val part = ByteArray(1 shl 16); while (true) { val n = from.read(part); if (n < 0) break; sum.update(part, 0, n) } }
    return sum.digest().joinToString("") { "%02x".format(it) }
  }

  /** Downloads the APK and checks it against the sha256 in version.json. A checked file is used again. */
  fun download(context: Context, update: JSONObject, onPercent: (Int) -> Unit): File {
    val url = update.getString("url")
    val sha256 = update.getString("sha256").lowercase()
    if (!url.startsWith("${RELEASES}download/") || !sha256.matches(Regex("[0-9a-f]{64}"))) throw StashError("This update cannot be used. Download Stash from its link instead.")
    val file = File(folder(context).apply { mkdirs() }, "stash.apk")
    if (file.isFile && sumOf(file) == sha256) return file
    try {
      val connection = connect(url)
      try {
        val size = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1
        // Android makes its own copy while installing.
        if (folder(context).usableSpace < size * 2) throw StashError("There is not enough space for the update. Free some space, then try again.")
        connection.inputStream.use { from ->
          file.outputStream().use { to ->
            val part = ByteArray(1 shl 16)
            var done = 0L
            var shown = -1
            while (true) {
              val n = from.read(part)
              if (n < 0) break
              to.write(part, 0, n)
              done += n
              val percent = if (size > 0) (done * 100 / size).toInt() else 0
              if (percent != shown) { shown = percent; onPercent(percent) }
            }
          }
        }
      } finally { connection.disconnect() }
    } catch (e: StashError) { throw e } catch (e: Exception) {
      file.delete()
      throw StashError("The update could not be downloaded. Check your internet connection, then try again.", e)
    }
    if (sumOf(file) != sha256) {
      file.delete()
      throw StashError("The update did not arrive correctly, so it was not installed. Try again.")
    }
    return file
  }

  /** Hands the APK to Android, which asks the owner first. When it works, Android closes Stash before this returns. */
  suspend fun install(context: Context, file: File) {
    val installer = context.packageManager.packageInstaller
    val waiting = CompletableDeferred<String?>()
    result?.complete(null)
    result = waiting
    try {
      val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
      params.setAppPackageName(context.packageName)
      params.setSize(file.length())
      val id = installer.createSession(params)
      installer.openSession(id).use { session ->
        session.openWrite("stash.apk", 0, file.length()).use { to -> file.inputStream().use { it.copyTo(to, 1 shl 16) }; session.fsync(to) }
        // Android fills in the answer, so this one has to be changeable. It can only reach our own receiver.
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        session.commit(PendingIntent.getBroadcast(context, id, Intent(context, UpdateReceiver::class.java), flags).intentSender)
      }
    } catch (e: Exception) {
      throw StashError("The update could not be installed. Try again.", e)
    }
    waiting.await()?.let { throw StashError(it) }
  }

  private fun inFront() = ActivityManager.RunningAppProcessInfo().also { ActivityManager.getMyMemoryState(it) }.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND

  fun answered(context: Context, intent: Intent) {
    when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        @Suppress("DEPRECATION")
        question = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (inFront()) ask(context)
      }
      PackageInstaller.STATUS_SUCCESS -> result?.complete(null)
      else -> {
        Log.w("Stash", "The update was not installed: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        result?.complete(when (status) {
          PackageInstaller.STATUS_FAILURE_ABORTED -> "The update was not installed. You can do it later."
          PackageInstaller.STATUS_FAILURE_STORAGE -> "There is not enough space for the update. Free some space, then try again."
          else -> "Android did not accept the update. Download Stash from its link instead."
        })
      }
    }
  }

  /** Shows Android's question, now that Stash is in front. */
  fun ask(context: Context) { question?.let { question = null; context.startActivity(it) } }
}

/** Android's answers while installing, and the message that Stash has been replaced by a new version. */
class UpdateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return Updates.answered(context, intent)
    Updates.clear(context)
    Notices.updated(context, context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "")
  }
}
