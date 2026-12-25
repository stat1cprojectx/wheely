package expo.modules.wheelymedia

import android.app.SearchManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.SoundPool
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** A running music app answers a play command within this. */
private const val FIRST_CHECK_MS = 2000L
private const val RETRY_MS = 1500L
private const val TRIES = 5
/** The try on which the app is asked to "play music" instead of pressing play. */
private const val SEARCH_TRY = 4
private val SOUNDS = listOf("move", "select", "back")
/** Longest side of the saved album cover, in pixels: wide enough to fill a card. */
private const val COVER_PIXELS = 640
/** The brightest a cover's tint may be, so white text stays readable on it. */
private const val TINT_LEVEL = 96

/**
 * Button click sounds, media volume, and control of whatever music app is on the
 * phone. Control needs no permission: it sends the same play/pause/skip buttons a
 * headset would. Only the song's name and cover need "Notification access".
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

  /** The album cover last saved for the app, where, and its tint. */
  private var cover: Bitmap? = null
  private var coverUri = ""
  private var coverTint = ""
  private var coverAccent = ""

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

    Function("hasSongAccess") { hasSongAccess() }

    Function("openSongAccessSettings") { openSongAccessSettings() }

    Function("nowPlaying") { nowPlaying() }

    Function("volume") { volume() }

    Function("setVolume") { level: Int -> setVolume(level) }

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

  private fun listener(context: Context) = ComponentName(context, NowPlayingService::class.java)

  private fun hasSongAccess(): Boolean {
    val context = context ?: return false
    val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      ?: return false
    val mine = listener(context)
    return enabled.split(':').any { ComponentName.unflattenFromString(it) == mine }
  }

  private fun openSongAccessSettings(): Boolean {
    val context = context ?: return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      // Straight to Wheely's own switch, where the phone allows it.
      val detail = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener(context).flattenToString())
      if (open(detail)) return true
    }
    return open(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
  }

  /** Title, artist and cover of what is playing, or else of what was last paused. */
  private fun nowPlaying(): Map<String, String>? {
    val context = context ?: return null
    val manager = context.getSystemService(MediaSessionManager::class.java) ?: return null
    val sessions = try {
      manager.getActiveSessions(listener(context))
    } catch (e: SecurityException) {
      return null
    }
    val playing = sessions.filter { it.playbackState?.state == PlaybackState.STATE_PLAYING }
    for (session in playing.ifEmpty { sessions }) {
      val metadata = session.metadata ?: continue
      val title = metadata.firstText(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
        ?: continue
      val artist = metadata.firstText(
        MediaMetadata.METADATA_KEY_ARTIST,
        MediaMetadata.METADATA_KEY_ALBUM_ARTIST,
        MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE,
      )
      val (art, tint) = coverOf(metadata)
      val accent = if (art.isEmpty()) "" else coverAccent
      return mapOf("title" to title, "artist" to (artist ?: ""), "art" to art, "tint" to tint, "accent" to accent)
    }
    return null
  }

  private fun MediaMetadata.firstText(vararg keys: String): String? =
    keys.firstNotNullOfOrNull { key -> getText(key)?.toString()?.takeIf { it.isNotBlank() } }

  /**
   * The song's cover as a file the app can show, with its tint; both empty
   * without one. The file is only written when the picture changes, under a new
   * name so that the old picture is not shown from a cache.
   */
  private fun coverOf(metadata: MediaMetadata): Pair<String, String> {
    val none = "" to ""
    val context = context ?: return none
    return try {
      val picture = metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
        ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_ART)
        ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)
        ?: return none
      if (cover?.sameAs(picture) == true && File(Uri.parse(coverUri).path ?: "").exists()) {
        return coverUri to coverTint
      }

      val scale = minOf(1f, COVER_PIXELS.toFloat() / maxOf(picture.width, picture.height))
      val small = Bitmap.createScaledBitmap(
        picture,
        maxOf(1, (picture.width * scale).toInt()),
        maxOf(1, (picture.height * scale).toInt()),
        true,
      )
      val folder = File(context.cacheDir, "wheely-covers").apply { mkdirs() }
      val file = File(folder, "${System.currentTimeMillis()}.jpg")
      file.outputStream().use { small.compress(Bitmap.CompressFormat.JPEG, 90, it) }
      // The one before may still be on screen; anything older can go.
      folder.listFiles()?.sortedByDescending { it.name }?.drop(2)?.forEach { it.delete() }
      coverTint = tintOf(small)
      coverAccent = accentOf(small)
      coverUri = Uri.fromFile(file).toString()
      cover = picture
      coverUri to coverTint
    } catch (e: Exception) {
      // No cover is better than no song name.
      none
    }
  }

  /**
   * The cover's most prominent colour, ignoring black, white and grey; empty if
   * there is hardly any. Colours the experimental album theme.
   */
  private fun accentOf(picture: Bitmap): String {
    val weights = FloatArray(12)
    val sums = Array(12) { LongArray(4) }
    val hsv = FloatArray(3)
    var samples = 0
    for (x in 0 until picture.width step maxOf(1, picture.width / 32)) {
      for (y in 0 until picture.height step maxOf(1, picture.height / 32)) {
        val pixel = picture.getPixel(x, y)
        samples++
        Color.colorToHSV(pixel, hsv)
        if (hsv[1] < 0.25f || hsv[2] < 0.2f) continue
        val bucket = (hsv[0] / 30f).toInt() % 12
        weights[bucket] += hsv[1] * hsv[2]
        sums[bucket][0] += Color.red(pixel).toLong()
        sums[bucket][1] += Color.green(pixel).toLong()
        sums[bucket][2] += Color.blue(pixel).toLong()
        sums[bucket][3]++
      }
    }
    val best = weights.indices.maxByOrNull { weights[it] } ?: return ""
    val (red, green, blue, count) = sums[best]
    if (count == 0L || count * 50 < samples) return ""
    return String.format("#%02x%02x%02x", red / count, green / count, blue / count)
  }

  /** The cover's average colour, darkened. */
  private fun tintOf(picture: Bitmap): String {
    var red = 0L
    var green = 0L
    var blue = 0L
    var count = 0
    for (x in 0 until picture.width step maxOf(1, picture.width / 16)) {
      for (y in 0 until picture.height step maxOf(1, picture.height / 16)) {
        val pixel = picture.getPixel(x, y)
        red += Color.red(pixel)
        green += Color.green(pixel)
        blue += Color.blue(pixel)
        count++
      }
    }
    val dim = minOf(1f, TINT_LEVEL.toFloat() * count / maxOf(1L, red, green, blue))
    fun channel(sum: Long) = (sum * dim / count).toInt().coerceIn(0, 255)
    return String.format("#%02x%02x%02x", channel(red), channel(green), channel(blue))
  }

  private fun volume(): Map<String, Int> {
    val audio = audio ?: return mapOf("level" to 0, "max" to 1)
    return mapOf(
      "level" to audio.getStreamVolume(AudioManager.STREAM_MUSIC),
      "max" to audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC),
    )
  }

  /** Sets the media volume and returns what the phone actually took. */
  private fun setVolume(level: Int): Int {
    val audio = audio ?: return 0
    val stream = AudioManager.STREAM_MUSIC
    val target = level.coerceIn(0, audio.getStreamMaxVolume(stream))
    try {
      audio.setStreamVolume(stream, target, 0)
      // Held below the target: let Android show its loud-headphones warning.
      if (audio.getStreamVolume(stream) < target) {
        audio.setStreamVolume(stream, target, AudioManager.FLAG_SHOW_UI)
      }
    } catch (e: SecurityException) {
      // The phone refused; the slider shows where it stayed.
    }
    return audio.getStreamVolume(stream)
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
