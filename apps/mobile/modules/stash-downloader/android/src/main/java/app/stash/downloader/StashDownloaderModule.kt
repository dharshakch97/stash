package app.stash.downloader

import android.app.Activity
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.util.Log
import android.provider.DocumentsContract.Document
import androidx.core.content.pm.PackageInfoCompat
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantReadWriteLock

private const val PICK_FOLDER = 4310
private const val LOOKING = "look-up"
private const val DAY = 24 * 60 * 60 * 1000L

class StashError(message: String, cause: Throwable? = null) : CodedException("STASH", message, cause)

class StashDownloaderModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw StashError("The app is not ready yet.")
  private val resolver get() = context.contentResolver
  private val prefs get() = context.getSharedPreferences("stash", Context.MODE_PRIVATE)
  private val temp get() = File(context.cacheDir, "downloads")
  private var picking: Promise? = null
  private val reading = Semaphore(2)
  private val inUse = ReentrantReadWriteLock()

  override fun definition() = ModuleDefinition {
    Name("StashDownloader")
    Events("onLine", "onQueue", "onUpdate")
    OnCreate { Queue.onChange = { try { sendEvent("onQueue") } catch (_: Exception) { } } }
    OnDestroy { Queue.onChange = null }
    OnActivityEntersForeground { Notices.clearUpdated(context); Updates.ask(context) }

    // ---------- the folder the owner chose ----------
    AsyncFunction("getFolder") Coroutine { -> withContext(Dispatchers.IO) { chosenTree()?.let { shownName(it) } } }

    AsyncFunction("pickFolder") { promise: Promise ->
      val activity = appContext.currentActivity ?: throw StashError("Open the app and try again.")
      picking?.resolve(null)
      picking = promise
      // Older Android versions hide the phone's own storage in the picker unless asked to show it.
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
        .putExtra("android.content.extra.SHOW_ADVANCED", true)
        .putExtra("android.provider.extra.SHOW_ADVANCED", true)
      activity.startActivityForResult(intent, PICK_FOLDER)
    }

    OnActivityResult { _, result ->
      if (result.requestCode == PICK_FOLDER) {
        val promise = picking
        picking = null
        val tree = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || tree == null) {
          promise?.resolve(null)
        } else {
          try {
            val access = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            resolver.takePersistableUriPermission(tree, access)
            prefs.edit().putString("tree", tree.toString()).apply()
            promise?.resolve(shownName(tree))
          } catch (e: Exception) {
            promise?.reject(StashError("That folder cannot be used. Choose another.", e))
          }
        }
      }
    }

    // ---------- yt-dlp ----------
    AsyncFunction("updateDownloader") Coroutine { -> withContext(Dispatchers.IO) { updateNow() } }
    AsyncFunction("downloaderVersion") Coroutine { -> withContext(Dispatchers.IO) { version() } }
    AsyncFunction("prepare") Coroutine { -> withContext(Dispatchers.IO) { prepare() } }

    AsyncFunction("run") Coroutine { args: List<String>, url: String ->
      withContext(Dispatchers.IO) { ytdlp(args, url, Queue.SAVING) { _, _, line -> sendEvent("onLine", mapOf("line" to line)) } }
    }
    // The answer is one very long line, so it is not sent as events.
    AsyncFunction("lookUp") Coroutine { args: List<String>, url: String, queued: Boolean ->
      withContext(Dispatchers.IO) { ytdlp(args, url, if (queued) Queue.SAVING else LOOKING, null) }
    }

    Function("cancelLookUp") { YoutubeDL.getInstance().destroyProcessById(LOOKING); Unit }

    // ---------- new versions of Stash ----------
    Function("appVersion") { context.packageManager.getPackageInfo(context.packageName, 0).let { mapOf("version" to it.versionName, "code" to PackageInfoCompat.getLongVersionCode(it).toDouble()) } }
    AsyncFunction("newestVersion") Coroutine { -> withContext(Dispatchers.IO) { Updates.newest() } }
    Function("mayInstall") { Updates.allowed(context) }
    Function("askToInstall") { Updates.askToAllow(context) }
    AsyncFunction("installUpdate") Coroutine { update: String -> withContext(Dispatchers.IO) {
      val file = Updates.download(context, JSONObject(update)) { sendEvent("onUpdate", mapOf("percent" to it)) }
      // Installing closes Stash, so it waits for a look-up but not for a whole video.
      if (!inUse.writeLock().tryLock(20, TimeUnit.SECONDS)) throw StashError("A video is being saved. Install the update when it has finished.")
      inUse.writeLock().unlock()
      Updates.install(context, file)
    } }

    // ---------- the queue ----------
    Function("queue") { Queue.json(context) }
    Function("queueAdd") { item: String -> Queue.add(context, JSONObject(item)) }
    Function("queueUpdate") { id: String, change: String -> Queue.update(context, id, JSONObject(change)) }
    Function("queueRemove") { id: String -> Queue.remove(context, id) }
    Function("queueStart") { SaveService.start(context) }
    Function("showProgress") { id: String, title: String, text: String, percent: Int -> Notices.show(context, SaveService.SAVING_ID, Notices.saving(context, id, title, text, percent)) }
    Function("showFinished") { id: String, title: String, text: String -> Notices.finished(context, id, title, text) }
    // A link shared while "Ask each time" is chosen. Given out once.
    Function("takeShared") { prefs.getString("shared", null).also { if (it != null) prefs.edit().remove("shared").apply() } }

    AsyncFunction("newTemp") Coroutine { -> withContext(Dispatchers.IO) { temp.deleteRecursively(); temp.mkdirs(); temp.absolutePath } }
    AsyncFunction("clearTemp") Coroutine { -> withContext(Dispatchers.IO) { temp.deleteRecursively(); Unit } }

    // ---------- files ----------
    AsyncFunction("keep") Coroutine { file: String, app: String, folder: String, name: String ->
      withContext(Dispatchers.IO) { keep(File(file), app, folder, name) }
    }
    AsyncFunction("list") Coroutine { -> withContext(Dispatchers.IO) { list() } }
    AsyncFunction("createFolder") Coroutine { app: String, name: String -> withContext(Dispatchers.IO) { createFolder(app, name) } }
    AsyncFunction("rename") Coroutine { uri: String, app: String, folder: String, name: String -> withContext(Dispatchers.IO) { rename(Uri.parse(uri), app, folder, name) } }
    AsyncFunction("move") Coroutine { uri: String, app: String, folder: String, to: String -> withContext(Dispatchers.IO) { move(Uri.parse(uri), app, folder, to) } }
    AsyncFunction("remove") Coroutine { uri: String, app: String, folder: String -> withContext(Dispatchers.IO) { remove(Uri.parse(uri), app, folder) } }
    AsyncFunction("about") Coroutine { uri: String, version: String -> withContext(Dispatchers.IO) { reading.withPermit { about(uri, version) } } }

    // Text with a link that was copied since the last call. Android only allows this while Stash is in front.
    Function("takeCopied") { copied() }

    // ---------- small settings: name, username, chosen view ----------
    Function("getSetting") { key: String -> prefs.getString("setting.$key", "") }
    Function("setSetting") { key: String, value: String -> prefs.edit().putString("setting.$key", value).apply() }
    Function("joined") { context.packageManager.getPackageInfo(context.packageName, 0).firstInstallTime.toDouble() }
  }

  private fun start() {
    try {
      YoutubeDL.getInstance().init(context)
      FFmpeg.getInstance().init(context)
    } catch (e: Exception) {
      throw StashError("The downloader could not start on this phone.", e)
    }
  }

  @Synchronized
  private fun prepare() {
    start()
    if (System.currentTimeMillis() - prefs.getLong("updated", 0) <= DAY) return
    // Never replace yt-dlp while it is running.
    if (!inUse.writeLock().tryLock()) return
    try { fetchLatest() } catch (e: Exception) { Log.w("Stash", "yt-dlp was not updated.", e) } finally { inUse.writeLock().unlock() }
  }

  private fun fetchLatest() {
    YoutubeDL.getInstance().updateYoutubeDL(context, YoutubeDL.UpdateChannel.STABLE)
    prefs.edit().putLong("updated", System.currentTimeMillis()).apply()
  }

  /** Gets the newest yt-dlp now. Waits a little for a look-up to end, but not for a whole download. */
  @Synchronized
  private fun updateNow(): String {
    start()
    if (!inUse.writeLock().tryLock(20, TimeUnit.SECONDS)) throw StashError("A video is being saved. Update the downloader when it has finished.")
    try {
      fetchLatest()
    } catch (e: Exception) {
      Log.w("Stash", "yt-dlp was not updated.", e)
      throw StashError("The downloader could not be updated. Check your internet connection, then try again.", e)
    } finally { inUse.writeLock().unlock() }
    return version()
  }

  private fun version(): String {
    start()
    // The library only knows the version after an update. Before that, ask yt-dlp itself.
    YoutubeDL.getInstance().version(context)?.let { return it }
    inUse.readLock().lock()
    try { return YoutubeDL.getInstance().execute(YoutubeDLRequest(emptyList<String>()).addOption("--version")).out.trim() } finally { inUse.readLock().unlock() }
  }

  private fun ytdlp(args: List<String>, url: String, process: String, onLine: ((Float, Long, String) -> Unit)?): String {
    // "--" ends the options, so a link can never be read as one.
    val request = YoutubeDLRequest(url).addCommands(args + "--")
    inUse.readLock().lock()
    try {
      return YoutubeDL.getInstance().execute(request, process, false, onLine).out
    } catch (e: YoutubeDL.CanceledException) {
      throw StashError("CANCELLED")
    } catch (e: Exception) {
      throw StashError(e.message ?: "yt-dlp stopped.", e)
    } finally {
      inUse.readLock().unlock()
    }
  }

  private fun copied(): String? {
    if (appContext.currentActivity?.hasWindowFocus() != true) return null
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    // Android tells people when an app reads what they copied, so look at the description first and read each copy once.
    val about = clipboard.primaryClipDescription ?: return null
    if (!about.hasMimeType("text/*")) return null
    if (Build.VERSION.SDK_INT >= 26) {
      if (about.timestamp == prefs.getLong("copiedAt", 0)) return null
      prefs.edit().putLong("copiedAt", about.timestamp).apply()
    }
    val text = clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString() ?: return null
    return text.take(5000).takeIf { it.contains("http://", true) || it.contains("https://", true) }
  }

  private fun chosenTree(): Uri? {
    val saved = prefs.getString("tree", null) ?: return null
    val tree = Uri.parse(saved)
    val allowed = resolver.persistedUriPermissions.any { it.uri == tree && it.isWritePermission }
    return if (allowed && exists(rootOf(tree))) tree else null
  }

  private fun rootOf(tree: Uri): Uri = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))

  private fun exists(doc: Uri) = try {
    resolver.query(doc, arrayOf(Document.COLUMN_DOCUMENT_ID), null, null, null)?.use { it.moveToFirst() } ?: false
  } catch (_: Exception) { false }

  private fun nameOf(doc: Uri): String =
    resolver.query(doc, arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "your folder"

  /** The top of the storage has no useful name of its own: Android calls it "0". */
  private fun shownName(tree: Uri): String = when (val id = DocumentsContract.getTreeDocumentId(tree)) {
    "primary:" -> "Phone storage"
    else -> if (id.endsWith(":")) "SD card" else nameOf(rootOf(tree))
  }

  private class Entry(val uri: Uri, val name: String, val isFolder: Boolean, val size: Long, val time: Long)

  private fun children(folder: Uri): List<Entry> {
    val query = DocumentsContract.buildChildDocumentsUriUsingTree(folder, DocumentsContract.getDocumentId(folder))
    val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)
    val out = mutableListOf<Entry>()
    resolver.query(query, columns, null, null, null)?.use { c ->
      while (c.moveToNext()) {
        out += Entry(DocumentsContract.buildDocumentUriUsingTree(folder, c.getString(0)), c.getString(1) ?: "", c.getString(2) == Document.MIME_TYPE_DIR, c.getLong(3), c.getLong(4))
      }
    }
    return out
  }

  private fun child(folder: Uri, name: String) = children(folder).firstOrNull { it.isFolder && it.name.equals(name, ignoreCase = true) }?.uri

  private fun childOrNew(folder: Uri, name: String): Uri = child(folder, name)
    ?: DocumentsContract.createDocument(resolver, folder, Document.MIME_TYPE_DIR, name)
    ?: throw StashError("The folder $name could not be created.")

  /** The Stash folder. When the owner picks a folder already called Stash, that one is used. */
  private fun stash(create: Boolean): Uri? {
    val tree = chosenTree() ?: throw StashError("Choose a folder for your videos first.")
    val root = rootOf(tree)
    if (nameOf(root).equals("Stash", ignoreCase = true)) return root
    return if (create) childOrNew(root, "Stash") else child(root, "Stash")
  }

  private fun keep(file: File, app: String, folder: String, name: String): String {
    // Only files from our own temporary folder may be moved out.
    if (!file.canonicalPath.startsWith(temp.canonicalPath + File.separator) || !file.isFile) throw StashError("The finished video was not found.")
    val target = childOrNew(childOrNew(stash(true)!!, app), folder)
    // Android adds .mp4 to a name whose type it thinks is wrong.
    val type = when (file.extension) { "mp3" -> "audio/mpeg"; "m4a" -> "audio/mp4"; else -> "video/mp4" }
    // Android adds " (1)" when the name is taken.
    val doc = DocumentsContract.createDocument(resolver, target, type, "$name.${file.extension}") ?: throw StashError("The video could not be put in its folder.")
    try {
      (resolver.openOutputStream(doc) ?: throw FileNotFoundException()).use { out -> file.inputStream().use { it.copyTo(out, 1 shl 20) } }
    } catch (e: Exception) {
      try { DocumentsContract.deleteDocument(resolver, doc) } catch (_: Exception) { }
      throw StashError("The video could not be put in its folder. Check that there is enough space.", e)
    }
    file.delete()
    return doc.toString()
  }

  private fun list(): Map<String, Any> {
    val folders = mutableListOf<Map<String, String>>()
    val files = mutableListOf<Map<String, Any>>()
    val root = stash(false)
    if (root != null) for (app in children(root)) if (app.isFolder && !app.name.startsWith(".")) {
      for (folder in children(app.uri)) if (folder.isFolder && !folder.name.startsWith(".")) {
        folders += mapOf("app" to app.name, "name" to folder.name)
        for (f in children(folder.uri)) if (!f.isFolder && f.name.substringAfterLast('.', "").lowercase() in TYPES) {
          files += mapOf("uri" to f.uri.toString(), "name" to f.name, "app" to app.name, "folder" to folder.name, "size" to f.size.toDouble(), "savedAt" to f.time.toDouble())
        }
      }
    }
    return mapOf("folders" to folders, "files" to files.sortedByDescending { it["savedAt"] as Double })
  }

  private fun createFolder(app: String, name: String) {
    val parent = childOrNew(stash(true)!!, app)
    if (child(parent, name) != null) throw StashError("$app already has a subfolder called $name.")
    childOrNew(parent, name)
  }

  private fun folderOf(app: String, folder: String): Uri = stash(false)?.let { child(it, app) }?.let { child(it, folder) } ?: throw StashError("That folder was not found.")
  /** Only files that are really in this folder may be changed. */
  private fun find(inside: List<Entry>, file: Uri) = inside.firstOrNull { !it.isFolder && it.uri == file } ?: throw StashError("That file is no longer in the folder.")
  private fun namesIn(entries: List<Entry>) = entries.map { it.name.lowercase() }.toSet()

  /** The name, or the name with " (2)" when it is taken. Keeps the ending. */
  private fun freeName(title: String, ending: String, taken: Set<String>): String {
    var wanted = "$title$ending"
    var n = 2
    while (wanted.lowercase() in taken) wanted = "$title (${n++})$ending"
    return wanted
  }
  private fun endingOf(name: String) = name.substringAfterLast('.', "").let { if (it.isEmpty()) "" else ".$it" }

  /** Gives a file a new name in the same folder. Never overwrites. */
  private fun rename(file: Uri, app: String, folder: String, name: String): String {
    val inside = children(folderOf(app, folder))
    val old = find(inside, file)
    val wanted = freeName(name, endingOf(old.name), namesIn(inside.filter { it !== old }))
    try {
      // Android may choose a slightly different name, so read it back.
      return nameOf(DocumentsContract.renameDocument(resolver, file, wanted) ?: file)
    } catch (e: Exception) {
      throw StashError("${old.name} could not be renamed.", e)
    }
  }

  private fun move(file: Uri, app: String, folder: String, to: String): String {
    val from = folderOf(app, folder)
    val inside = children(from)
    val old = find(inside, file)
    val target = childOrNew(childOrNew(stash(true)!!, app), to)
    if (target == from) return old.name
    val there = namesIn(children(target))
    var moving = file
    try {
      // A name taken in the other folder is changed first, because Android does not move onto an existing file.
      if (old.name.lowercase() in there) {
        val ending = endingOf(old.name)
        moving = DocumentsContract.renameDocument(resolver, file, freeName(old.name.removeSuffix(ending), ending, there + namesIn(inside))) ?: file
      }
      return nameOf(DocumentsContract.moveDocument(resolver, moving, from, target) ?: throw FileNotFoundException())
    } catch (e: Exception) {
      if (moving != file) try { DocumentsContract.renameDocument(resolver, moving, old.name) } catch (_: Exception) { }
      throw StashError("${old.name} could not be moved.", e)
    }
  }

  private fun remove(file: Uri, app: String, folder: String) {
    val old = find(children(folderOf(app, folder)), file)
    val gone = try { DocumentsContract.deleteDocument(resolver, file) } catch (e: Exception) { throw StashError("${old.name} could not be deleted.", e) }
    if (!gone) throw StashError("${old.name} could not be deleted.")
  }

  /** Length, quality and a picture. Read once per file, then kept in the cache. */
  private fun about(uri: String, version: String): Map<String, Any?> {
    val key = MessageDigest.getInstance("SHA-1").digest("$uri $version".toByteArray()).joinToString("") { "%02x".format(it) }
    val dir = File(context.cacheDir, "pictures").apply { mkdirs() }
    val picture = File(dir, "$key.jpg")
    val facts = File(dir, "$key.txt")
    if (!facts.exists()) {
      var seconds = 0.0
      var lines = 0
      val reader = MediaMetadataRetriever()
      try {
        reader.setDataSource(context, Uri.parse(uri))
        fun number(what: Int) = reader.extractMetadata(what)?.toDoubleOrNull() ?: 0.0
        seconds = number(MediaMetadataRetriever.METADATA_KEY_DURATION) / 1000
        lines = minOf(number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH), number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)).toInt()
        reader.getFrameAtTime((minOf(5.0, seconds * 0.2) * 1_000_000).toLong())?.let { frame ->
          val scale = minOf(1f, 480f / minOf(frame.width, frame.height))
          val small = Bitmap.createScaledBitmap(frame, maxOf(1, (frame.width * scale).toInt()), maxOf(1, (frame.height * scale).toInt()), true)
          picture.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, 80, it) }
        }
      } catch (_: Exception) { /* unreadable: show it without these details */ } finally {
        try { reader.release() } catch (_: Exception) { }
      }
      facts.writeText("$seconds $lines")
    }
    val (seconds, lines) = facts.readText().split(" ")
    return mapOf("duration" to seconds.toDouble(), "lines" to lines.toInt(), "picture" to if (picture.exists()) Uri.fromFile(picture).toString() else null)
  }
}

private val TYPES = setOf("mp4", "m4v", "mov", "webm", "mkv", "m4a", "mp3")
