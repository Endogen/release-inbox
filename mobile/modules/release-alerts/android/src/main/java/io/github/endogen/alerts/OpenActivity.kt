package io.github.endogen.alerts

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle

private const val TARGET = "target"

/**
 * Notes which notification was opened and shows the app. If the app is still starting, an intent
 * sent to its own activity gets lost.
 */
class OpenActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    Opened.target = intent.getStringExtra(TARGET)
    packageManager.getLaunchIntentForPackage(packageName)?.let(::startActivity)
    Opened.listener?.invoke()
    finish()
  }

  companion object {
    fun intent(context: Context, tag: String, target: String): Intent =
      Intent(context, OpenActivity::class.java)
        // Tells the pending intents of several notifications apart.
        .setData(Uri.fromParts("notification", tag, null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(TARGET, target)
  }
}

/** The opened notification until the app has handled it. */
internal object Opened {
  @Volatile var target: String? = null
  @Volatile var listener: (() -> Unit)? = null
}
