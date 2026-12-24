package expo.modules.phonecalls

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.CallLog
import android.provider.ContactsContract
import android.provider.Settings
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val IDLE = "idle"
/** The number can arrive in a second broadcast, shortly after the state. */
private const val NUMBER_WAIT_MS = 500L
/** The phone app's call screen takes a moment to appear over Wheely. */
private val RETURN_AFTER_MS = longArrayOf(800L, 2500L)
private const val JUST_LEFT_MS = 4000L

/**
 * Reports phone call state and places, answers and ends calls, without being the
 * default phone app. Permissions are requested from JS; each action returns
 * false when Android refuses it.
 */
@SuppressLint("MissingPermission", "DEPRECATION")
class PhoneCallsModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var receiver: BroadcastReceiver? = null
  private var state = IDLE
  private var number: String? = null
  private var sentNumber: String? = null

  private var inFront = true
  private var leftAt = 0L
  private var activityClass: Class<*>? = null
  /** Wheely was on screen when this call began, so it should come back to it. */
  private var returnToFront = false

  private val context: Context?
    get() = appContext.reactContext

  private val report = Runnable { send() }
  private val comeBack = Runnable { bringToFront() }

  override fun definition() = ModuleDefinition {
    Name("WheelyPhoneCalls")

    Events("onCall")

    Function("start") {
      handler.post { listen() }
      Unit
    }

    Function("stop") {
      handler.post { shutdown() }
      Unit
    }

    /** "idle", "ringing" or "offhook", or null when it cannot be read. */
    Function("state") {
      try {
        when (context?.getSystemService(TelephonyManager::class.java)?.callState) {
          TelephonyManager.CALL_STATE_RINGING -> "ringing"
          TelephonyManager.CALL_STATE_OFFHOOK -> "offhook"
          TelephonyManager.CALL_STATE_IDLE -> IDLE
          else -> null
        }
      } catch (e: SecurityException) {
        null
      }
    }

    Function("call") { dial: String ->
      start(Intent(Intent.ACTION_CALL, Uri.fromParts("tel", dial, null)))
    }

    Function("answer") {
      val telecom = context?.getSystemService(TelecomManager::class.java)
      if (telecom == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        false
      } else {
        try {
          telecom.acceptRingingCall()
          true
        } catch (e: SecurityException) {
          false
        }
      }
    }

    // Declines a ringing call too. Deprecated by Android but still honoured.
    Function("hangUp") {
      val telecom = context?.getSystemService(TelecomManager::class.java)
      if (telecom == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
        false
      } else {
        try {
          telecom.endCall()
        } catch (e: SecurityException) {
          false
        }
      }
    }

    AsyncFunction("contactName") { phone: String -> contactName(phone) }

    /** The newest entry in the phone's call log. */
    AsyncFunction("lastCall") { -> lastCall() }

    Function("canDrawOverlays") {
      context?.let { Settings.canDrawOverlays(it) } ?: false
    }

    Function("openOverlaySettings") {
      val name = context?.packageName
      start(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$name")))
    }

    OnActivityEntersForeground {
      inFront = true
      activityClass = appContext.currentActivity?.javaClass
    }

    OnActivityEntersBackground {
      inFront = false
      leftAt = SystemClock.elapsedRealtime()
    }

    OnDestroy {
      handler.post { shutdown() }
    }
  }

  private fun start(intent: Intent): Boolean {
    val context = context ?: return false
    return try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    } catch (e: Exception) {
      false
    }
  }

  private fun listen() {
    val context = context ?: return
    activityClass = appContext.currentActivity?.javaClass ?: activityClass
    if (receiver != null) return
    val listener = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val next = when (intent.getStringExtra(TelephonyManager.EXTRA_STATE)) {
          TelephonyManager.EXTRA_STATE_RINGING -> "ringing"
          TelephonyManager.EXTRA_STATE_OFFHOOK -> "offhook"
          TelephonyManager.EXTRA_STATE_IDLE -> IDLE
          else -> return
        }
        changed(next, intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER))
      }
    }
    val filter = IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(listener, filter, Context.RECEIVER_EXPORTED)
    } else {
      context.registerReceiver(listener, filter)
    }
    receiver = listener
  }

  private fun shutdown() {
    handler.removeCallbacks(report)
    handler.removeCallbacks(comeBack)
    receiver?.let {
      try {
        context?.unregisterReceiver(it)
      } catch (e: IllegalArgumentException) {
        // Already gone with the context.
      }
    }
    receiver = null
    state = IDLE
    number = null
  }

  private fun changed(next: String, incoming: String?) {
    val found = incoming?.takeIf { it.isNotBlank() }
    if (next != state) {
      if (state == IDLE) {
        returnToFront = inFront || SystemClock.elapsedRealtime() - leftAt < JUST_LEFT_MS
      }
      state = next
      handler.removeCallbacks(report)
      handler.removeCallbacks(comeBack)
      if (next == IDLE) {
        number = null
        send()
        return
      }
      if (found != null) number = found
      if (number == null) handler.postDelayed(report, NUMBER_WAIT_MS) else send()
      if (returnToFront) RETURN_AFTER_MS.forEach { handler.postDelayed(comeBack, it) }
    } else if (found != null && next != IDLE) {
      number = found
      if (found != sentNumber) {
        handler.removeCallbacks(report)
        send()
      }
    }
  }

  private fun send() {
    sentNumber = number
    sendEvent("onCall", mapOf("state" to state, "number" to number))
  }

  /** Android only allows this from behind with "Display over other apps". */
  private fun bringToFront() {
    val context = context ?: return
    val target = activityClass ?: return
    if (inFront || state == IDLE || !Settings.canDrawOverlays(context)) return
    start(
      Intent(context, target)
        .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    )
  }

  private fun contactName(phone: String): String? = try {
    val uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(phone))
    context?.contentResolver
      ?.query(uri, arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME), null, null, null)
      ?.use { if (it.moveToFirst()) it.getString(0) else null }
  } catch (e: SecurityException) {
    null
  }

  private fun lastCall(): Map<String, String?>? = try {
    context?.contentResolver
      ?.query(
        CallLog.Calls.CONTENT_URI,
        arrayOf(CallLog.Calls.NUMBER, CallLog.Calls.CACHED_NAME),
        "${CallLog.Calls.NUMBER} != ''",
        null,
        "${CallLog.Calls.DATE} DESC",
      )
      ?.use {
        if (it.moveToFirst()) mapOf("number" to it.getString(0), "name" to it.getString(1)) else null
      }
  } catch (e: SecurityException) {
    null
  }
}
