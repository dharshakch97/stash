package app.stash.downloader

import android.content.Context
import com.yausername.youtubedl_android.YoutubeDL
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** The links waiting to be saved. Kept on the phone, so they are still there after a restart. */
object Queue {
  const val SAVING = "stash"
  @Volatile var onChange: (() -> Unit)? = null

  private fun prefs(context: Context) = context.getSharedPreferences("stash", Context.MODE_PRIVATE)
  private fun read(context: Context): List<JSONObject> {
    val all = try { JSONArray(prefs(context).getString("queue", "[]")) } catch (_: Exception) { JSONArray() }
    return (0 until all.length()).map { all.getJSONObject(it) }
  }
  private fun write(context: Context, items: List<JSONObject>) {
    // Written at once, because the app may be closed straight after.
    prefs(context).edit().putString("queue", JSONArray(items).toString()).commit()
  }

  @Synchronized fun json(context: Context) = JSONArray(read(context)).toString()

  /** False when the same link is already waiting or being saved. */
  fun add(context: Context, item: JSONObject): Boolean {
    synchronized(this) {
      val items = read(context)
      if (items.any { it.optString("text") == item.optString("text") && it.optString("quality") == item.optString("quality") && it.optString("status") != "failed" }) return false
      item.put("id", UUID.randomUUID().toString()).put("status", "waiting").put("tries", 0)
      write(context, items.filter { it.optString("text") != item.optString("text") || it.optString("status") != "failed" } + item)
    }
    onChange?.invoke()
    return true
  }

  /** False when the item was cancelled in the meantime. */
  fun update(context: Context, id: String, change: JSONObject): Boolean {
    synchronized(this) {
      val items = read(context)
      val item = items.firstOrNull { it.optString("id") == id } ?: return false
      for (key in change.keys()) item.put(key, change.get(key))
      write(context, items)
    }
    onChange?.invoke()
    return true
  }

  /** Takes an item out, and stops yt-dlp if it is the one being saved. */
  fun remove(context: Context, id: String) {
    val saving = synchronized(this) {
      val items = read(context)
      write(context, items.filter { it.optString("id") != id })
      items.any { it.optString("id") == id && it.optString("status") == "saving" }
    }
    if (saving) YoutubeDL.getInstance().destroyProcessById(SAVING)
    onChange?.invoke()
  }
}
