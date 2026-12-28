// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/targets/android-exact-alarm/kotlin/com/sparkyapps/sparkyfitness/exactalarm/ExactAlarmModule.kt
// Copyright and license: see LICENSE. Changes: the package name and the comments.
package app.sparkylifting.exactalarm

import android.app.AlarmManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Whether Android lets the rest notification come on the second, and the page in the settings of
 * Android where the person allows it.
 */
class ExactAlarmModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    /** Below Android 12 nobody has to allow it. */
    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        try {
            val allowed = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                true
            } else {
                val alarmManager =
                    reactApplicationContext.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                alarmManager.canScheduleExactAlarms()
            }
            promise.resolve(allowed)
        } catch (e: Exception) {
            promise.reject("E_ALARM_CHECK_FAILED", e)
        }
    }

    /** Opens the page "Alarms & reminders" of this app. */
    @ReactMethod
    fun openExactAlarmSettings(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val ctx = reactApplicationContext
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:" + ctx.packageName)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                try {
                    ctx.startActivity(intent)
                } catch (e: ActivityNotFoundException) {
                    // Some phones don't open the page of one app. The list of all apps works there.
                    intent.data = null
                    ctx.startActivity(intent)
                }
            }
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("E_ALARM_SETTINGS_FAILED", e)
        }
    }

    companion object {
        const val NAME = "ExactAlarm"
    }
}
