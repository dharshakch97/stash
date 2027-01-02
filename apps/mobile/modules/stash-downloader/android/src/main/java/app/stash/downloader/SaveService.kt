package app.stash.downloader

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.util.Log
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.yausername.youtubedl_android.YoutubeDL

/** Keeps the app running while the queue is saved, also when Stash is not on the screen. The work itself is in src/queue.ts. */
class SaveService : HeadlessJsTaskService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      ServiceCompat.startForeground(this, SAVING_ID, Notices.saving(this, null, "Getting ready", null, -1), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } catch (e: Exception) {
      // Android can refuse this after a restart. The queue is kept, and goes on when Stash is opened.
      Log.w("Stash", "The queue could not go on in the background.", e)
      stopSelf()
      return START_NOT_STICKY
    }
    super.onStartCommand(intent, flags, startId)
    return START_STICKY
  }

  // No time limit: a long video can take hours.
  override fun getTaskConfig(intent: Intent?) = HeadlessJsTaskConfig("StashQueue", Arguments.createMap(), 0, true)

  /** Android 15 stops this kind of work after six hours in a day. The link stays in the queue. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    YoutubeDL.getInstance().destroyProcessById(Queue.SAVING)
    stopSelf()
  }

  companion object {
    const val SAVING_ID = 1
    fun start(context: Context) {
      try { ContextCompat.startForegroundService(context, Intent(context, SaveService::class.java)) }
      catch (e: Exception) { Log.w("Stash", "The queue could not start.", e) }
    }
  }
}

/** The Cancel button in the notification. */
class CancelReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { intent.getStringExtra("id")?.let { Queue.remove(context, it) } }
}

object Notices {
  private fun channel(context: Context, id: String, name: String, importance: Int) {
    NotificationManagerCompat.from(context).createNotificationChannel(NotificationChannelCompat.Builder(id, importance).setName(name).setShowBadge(false).build())
  }

  private fun openApp(context: Context): PendingIntent? = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
    PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /** `percent` is -1 while it is not known. */
  fun saving(context: Context, id: String?, title: String, text: String?, percent: Int): Notification {
    channel(context, "saving", "Saving", NotificationManagerCompat.IMPORTANCE_LOW)
    val notice = NotificationCompat.Builder(context, "saving")
      .setSmallIcon(R.drawable.stash_notification).setContentTitle(title).setContentText(text).setContentIntent(openApp(context))
      .setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setProgress(100, maxOf(0, percent), percent < 0)
      // Beside the app's name, because the line of text is hidden until the notification is opened.
      .setSubText(if (percent < 0) null else "$percent%")
    if (id != null) {
      val cancel = PendingIntent.getBroadcast(context, id.hashCode(), Intent(context, CancelReceiver::class.java).putExtra("id", id), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      notice.addAction(0, "Cancel", cancel)
    }
    return notice.build()
  }

  fun finished(context: Context, id: String, title: String, text: String) {
    channel(context, "finished", "Saved, or could not be saved", NotificationManagerCompat.IMPORTANCE_DEFAULT)
    show(context, id.hashCode(), NotificationCompat.Builder(context, "finished")
      .setSmallIcon(R.drawable.stash_notification).setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(openApp(context)).setAutoCancel(true).build())
  }

  private const val UPDATED_ID = 2
  fun updated(context: Context, version: String) {
    channel(context, "updated", "Updates to Stash", NotificationManagerCompat.IMPORTANCE_DEFAULT)
    show(context, UPDATED_ID, NotificationCompat.Builder(context, "updated")
      .setSmallIcon(R.drawable.stash_notification).setContentTitle("Stash is updated").setContentText("You now have version $version. Tap to open it.")
      .setContentIntent(openApp(context)).setAutoCancel(true).build())
  }
  fun clearUpdated(context: Context) = NotificationManagerCompat.from(context).cancel(UPDATED_ID)

  fun show(context: Context, id: Int, notice: Notification) {
    // Without permission Android shows nothing. Saving still works.
    try { (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(id, notice) } catch (_: SecurityException) { }
  }
}
