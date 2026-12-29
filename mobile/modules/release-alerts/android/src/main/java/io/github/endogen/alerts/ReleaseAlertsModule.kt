package io.github.endogen.alerts

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CHANNEL = "releases"

/** Shows notifications made on this device, and tells which one the user opened. */
class ReleaseAlertsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ReleaseAlerts")
    Events("onOpen")

    Function("allowed") {
      createChannel()
      val manager = NotificationManagerCompat.from(context)
      manager.areNotificationsEnabled() &&
        manager.getNotificationChannelCompat(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE
    }

    Function("show") { title: String, body: String, tag: String, target: String ->
      show(title, body, tag, target)
    }

    Function("clear") { NotificationManagerCompat.from(context).cancelAll() }

    /** What the opened notification leads to; only the first call after it returns this. */
    Function("takeTarget") { Opened.target.also { Opened.target = null } }

    OnCreate { Opened.listener = { sendEvent("onOpen") } }
    OnDestroy { Opened.listener = null }
  }

  // Without the permission, Android drops the notification.
  @SuppressLint("MissingPermission")
  private fun show(title: String, body: String, tag: String, target: String) {
    val context = context
    createChannel()
    val open = PendingIntent.getActivity(
      context,
      0,
      OpenActivity.intent(context, tag, target),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.notification)
      .setColor(0xFF5039ED.toInt())
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    NotificationManagerCompat.from(context).notify(tag, 0, notification)
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(CHANNEL, "New releases", NotificationManager.IMPORTANCE_DEFAULT)
    NotificationManagerCompat.from(context).createNotificationChannel(channel)
  }
}
