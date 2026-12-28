package app.stash.downloader

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import org.json.JSONObject

/** Receives links shared from other apps. It shows nothing itself. */
class ShareActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try { receive(intent) } finally { finish() }
  }

  private fun receive(shared: Intent?) {
    val text = shared?.takeIf { it.action == Intent.ACTION_SEND }?.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.take(5000)
    if (text == null || !text.contains(Regex("https?://", RegexOption.IGNORE_CASE))) return say("There is no link in what you shared.")

    val prefs = getSharedPreferences("stash", Context.MODE_PRIVATE)
    if (prefs.getString("setting.sharedLinks", "") == "ask") {
      prefs.edit().putString("shared", text).commit()
      return openStash()
    }
    val added = Queue.add(this, JSONObject().put("text", text))
    if (prefs.getString("tree", null) == null) {
      say("Choose a folder first. Then Stash saves this link.")
      return openStash()
    }
    say(if (added) "Stash is saving this link." else "This link is already in the queue.")
    SaveService.start(this)
  }

  private fun openStash() { packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }
  private fun say(text: String) = Toast.makeText(applicationContext, text, Toast.LENGTH_LONG).show()
}
