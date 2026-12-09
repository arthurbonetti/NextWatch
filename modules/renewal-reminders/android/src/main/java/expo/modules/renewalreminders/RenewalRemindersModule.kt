package expo.modules.renewalreminders

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.notifications.notifications.interfaces.SchedulableNotificationTrigger
import expo.modules.notifications.notifications.model.NotificationContent
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.triggers.ChannelAwareTrigger
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoSchedulingDelegate
import kotlinx.parcelize.Parcelize
import java.util.Calendar
import java.util.Date

@Parcelize
internal class RenewalDateTrigger(
  override val channelId: String,
  val year: Int,
  val month: Int,
  val day: Int,
  val hour: Int
) : ChannelAwareTrigger(channelId), SchedulableNotificationTrigger {
  private fun localDate(): Date = Calendar.getInstance().apply {
    clear()
    set(year, month - 1, day, hour, 0)
  }.time

  override fun toBundle() = bundleWithChannelId("type" to "date", "value" to localDate().time)

  override fun nextTriggerDate() = localDate().takeIf {
    it.time - System.currentTimeMillis() > EARLY_TRIGGER_GRACE_MS
  }

  companion object {
    private const val serialVersionUID = 1L
    private const val EARLY_TRIGGER_GRACE_MS = 60_000L
  }
}

class RenewalRemindersModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NextWatchRenewalReminders")

    AsyncFunction("schedule") {
      id: String, title: String, body: String, channelId: String, year: Int, month: Int, day: Int, hour: Int ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val content = NotificationContent.Builder()
        .setTitle(title)
        .setText(body)
        .setAutoDismiss(true)
        .build()
      val trigger = RenewalDateTrigger(channelId, year, month, day, hour)
      ExpoSchedulingDelegate(context).scheduleNotification(NotificationRequest(id, content, trigger))
    }

    AsyncFunction("rearm") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      rearmRenewalAlarms(context)
    }
  }
}

class RenewalClockReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val result = goAsync()
    Thread {
      try {
        rearmRenewalAlarms(context)
      } catch (error: Exception) {
        Log.w("NextWatchRenewals", "Could not update renewal alarms after a clock change", error)
      } finally {
        result.finish()
      }
    }.start()
  }
}

private fun rearmRenewalAlarms(context: Context) {
  val alarms = context.getSystemService(AlarmManager::class.java)
  ExpoSchedulingDelegate(context).getAllScheduledNotifications().forEach { request ->
    val trigger = request.trigger as? RenewalDateTrigger ?: return@forEach
    val operation = NotificationsService.createNotificationTrigger(context, request.identifier)
    val date = trigger.nextTriggerDate()
    // Touch only the alarm. If Expo canceled the request, the broadcast has nothing to deliver.
    if (date == null) {
      alarms.cancel(operation)
    } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, date.time, operation)
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, date.time, operation)
    }
  }
}
