package expo.modules.wheelymedia

import android.app.SearchManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** A running music app answers a play command within this. */
private const val FIRST_CHECK_MS = 2000L
private const val RETRY_MS = 1500L
private const val TRIES = 5
/** The try on which the app is asked to "play music" instead of pressing play. */
private const val SEARCH_TRY = 4
private val SOUNDS = listOf("move", "select", "back")

/**
 * Button click sounds, and control of whatever music app is on the phone. Needs
 * no permission: it sends the same play/pause/skip buttons a headset would.
 */
@Suppress("DEPRECATION")
class WheelyMediaModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var pool: SoundPool? = null
  private val sounds = mutableMapOf<String, Int>()

  private var inFront = true
  private var activityClass: Class<*>? = null

  /** The music app being started, one at a time. */
  private var starting: Promise? = null
  private var step: Runnable? = null
  private var opened = false

  private val context: Context?
    get() = appContext.reactContext

  private val audio: AudioManager?
    get() = context?.getSystemService(AudioManager::class.java)

  override fun definition() = ModuleDefinition {
    Name("WheelyMedia")

    OnCreate { loadSounds() }

    Function("click") { name: String ->
      sounds[name]?.let { pool?.play(it, 1f, 1f, 1, 0, 1f) }
      Unit
    }

    Function("isPlaying") { isPlaying() }

    Function("send") { key: String ->
      val code = when (key) {
        "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
        "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
        "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
        "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
        else -> null
      }
      if (code != null) press(code)
      Unit
    }

    AsyncFunction("musicApps") { -> musicApps() }

    /** Starts music in the given app; resolves true once something is playing. */
    AsyncFunction("startPlayback") { target: String, promise: Promise ->
      handler.post { begin(target, promise) }
      Unit
    }

    OnActivityEntersForeground {
      inFront = true
      activityClass = appContext.currentActivity?.javaClass
    }

    OnActivityEntersBackground {
      inFront = false
    }

    OnDestroy {
      handler.post {
        step?.let { handler.removeCallbacks(it) }
        step = null
        starting = null
        pool?.release()
        pool = null
        sounds.clear()
      }
    }
  }

  private fun loadSounds() {
    val context = context ?: return
    // Navigation usage follows the media volume into the headset without pausing
    // music, and is told apart from music in isPlaying().
    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    // One stream: a new press cuts off the last sound instead of piling up.
    val created = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(attributes).build()
    for (name in SOUNDS) {
      try {
        context.assets.openFd("$name.ogg").use { sounds[name] = created.load(it, 1) }
      } catch (e: Exception) {
        // A missing clip only means that press is silent.
      }
    }
    pool = created
  }

  private fun isPlaying(): Boolean {
    val audio = audio ?: return false
    if (!audio.isMusicActive) return false
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    // Our clicks and spoken prompts use the music volume too, but aren't music.
    return audio.activePlaybackConfigurations.any {
      val attributes = it.audioAttributes
      (attributes.usage == AudioAttributes.USAGE_MEDIA ||
        attributes.usage == AudioAttributes.USAGE_GAME ||
        attributes.usage == AudioAttributes.USAGE_UNKNOWN) &&
        attributes.contentType != AudioAttributes.CONTENT_TYPE_SONIFICATION &&
        attributes.contentType != AudioAttributes.CONTENT_TYPE_SPEECH
    }
  }

  /** A headset-style button press, taken by whichever app played last. */
  private fun press(code: Int) {
    val audio = audio ?: return
    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
  }

  private fun musicApps(): List<Map<String, String>> {
    val context = context ?: return emptyList()
    val packages = context.packageManager
    val found = mutableSetOf<String>()
    packages.queryIntentServices(Intent("android.media.browse.MediaBrowserService"), 0)
      .forEach { found.add(it.serviceInfo.packageName) }
    packages.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_MUSIC), 0)
      .forEach { found.add(it.activityInfo.packageName) }
    found.remove(context.packageName)
    return found
      .filter { packages.getLaunchIntentForPackage(it) != null }
      .map {
        val label = packages.getApplicationLabel(packages.getApplicationInfo(it, 0)).toString()
        mapOf("id" to it, "label" to label)
      }
      .sortedBy { it["label"]?.lowercase() }
  }

  /** Sends Play to one app only, so another app's paused audio is not woken. */
  private fun pressIn(target: String) {
    val context = context ?: return
    val receiver = context.packageManager
      .queryBroadcastReceivers(Intent(Intent.ACTION_MEDIA_BUTTON).setPackage(target), 0)
      .firstOrNull()
    if (receiver == null) {
      // Only once the app is open is it likely to be the one that answers.
      if (opened) press(KeyEvent.KEYCODE_MEDIA_PLAY)
      return
    }
    val component = ComponentName(target, receiver.activityInfo.name)
    for (action in intArrayOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
      context.sendBroadcast(
        Intent(Intent.ACTION_MEDIA_BUTTON)
          .setComponent(component)
          .putExtra(Intent.EXTRA_KEY_EVENT, KeyEvent(action, KeyEvent.KEYCODE_MEDIA_PLAY))
      )
    }
  }

  private fun open(intent: Intent): Boolean {
    val context = context ?: return false
    return try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      true
    } catch (e: Exception) {
      false
    }
  }

  private fun begin(target: String, promise: Promise) {
    if (starting != null) {
      promise.resolve(false)
      return
    }
    val launch = context?.packageManager?.getLaunchIntentForPackage(target)
    if (launch == null) {
      promise.resolve(false)
      return
    }
    starting = promise
    opened = false
    pressIn(target)
    after(FIRST_CHECK_MS) {
      if (isPlaying()) {
        finish(true)
      } else if (!inCall() && open(launch)) {
        opened = true
        retry(target, 1)
      } else {
        finish(false)
      }
    }
  }

  private fun retry(target: String, attempt: Int) {
    after(RETRY_MS) {
      if (isPlaying()) {
        finish(true)
      } else if (inCall() || attempt > TRIES) {
        finish(false)
      } else {
        if (attempt == SEARCH_TRY) {
          open(
            Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH)
              .setPackage(target)
              .putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*")
              .putExtra(SearchManager.QUERY, "")
          )
        } else {
          pressIn(target)
        }
        retry(target, attempt + 1)
      }
    }
  }

  private fun after(delay: Long, action: () -> Unit) {
    val next = Runnable { action() }
    step = next
    handler.postDelayed(next, delay)
  }

  /** Ringing or on a call: the music app must not be pushed to the front then. */
  private fun inCall() = audio?.mode.let { it != null && it != AudioManager.MODE_NORMAL }

  private fun finish(playing: Boolean) {
    step = null
    if (opened) comeBack()
    opened = false
    starting?.resolve(playing)
    starting = null
  }

  /** Android only allows this from behind with "Display over other apps". */
  private fun comeBack() {
    val context = context ?: return
    val target = activityClass ?: appContext.currentActivity?.javaClass ?: return
    if (inFront || inCall() || !Settings.canDrawOverlays(context)) return
    open(
      Intent(context, target)
        .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    )
  }
}
