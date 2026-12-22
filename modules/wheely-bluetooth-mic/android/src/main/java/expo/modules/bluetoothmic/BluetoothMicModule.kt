package expo.modules.bluetoothmic

import android.media.AudioDeviceInfo
import android.media.AudioManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Routes Android SpeechRecognizer input to a connected Bluetooth intercom/headset (HFP/SCO). */
class BluetoothMicModule : Module() {
  private val audioManager: AudioManager?
    get() = appContext.reactContext?.getSystemService(AudioManager::class.java)

  override fun definition() = ModuleDefinition {
    Name("BluetoothMicModule")

    Function("isBluetoothHeadsetConnected") {
      val manager = audioManager ?: return@Function false
      try {
        manager.getDevices(AudioManager.GET_DEVICES_ALL).any { device ->
          device.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
        }
      } catch (e: Exception) {
        false
      }
    }

    Function("startBluetoothSco") {
      val manager = audioManager ?: return@Function false
      try {
        if (!manager.isBluetoothScoAvailableOffCall) return@Function false
        manager.startBluetoothSco()
        manager.isBluetoothScoOn = true
        true
      } catch (e: Exception) {
        false
      }
    }

    Function("stopBluetoothSco") {
      val manager = audioManager ?: return@Function Unit
      try {
        manager.isBluetoothScoOn = false
        manager.stopBluetoothSco()
      } catch (e: Exception) {
        // Ignore teardown errors; Android releases SCO when the app stops.
      }
    }
  }
}
