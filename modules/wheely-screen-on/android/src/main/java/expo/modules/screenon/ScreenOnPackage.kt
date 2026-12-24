package expo.modules.screenon

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.view.WindowManager
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Keeps the screen lit while Wheely is in front. Set on the window natively, every
 * time Android creates or resumes it, so it does not depend on JavaScript state.
 */
class ScreenOnPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> {
    return listOf(object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) = keepOn(activity)
      override fun onResume(activity: Activity) = keepOn(activity)
    })
  }

  private fun keepOn(activity: Activity) {
    activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }
}
