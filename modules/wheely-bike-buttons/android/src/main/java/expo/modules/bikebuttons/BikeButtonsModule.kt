package expo.modules.bikebuttons

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

private const val NAME_PREFIX = "HONDA BTU"
private const val RETRY_MS = 8000L
private const val SCAN_MS = 6000L

private val DATA_SERVICE = UUID.fromString("8536E103-6771-4D4B-9702-287CB5E1340F")
private val BUTTONS = UUID.fromString("6C060578-D1D9-460A-B86F-EB97F01B2227")
private val NOTIFY_CONFIG = UUID.fromString("00002902-0000-1000-8000-00805F9B34FB")

/**
 * Listens to the handlebar buttons of a Honda Bluetooth unit. It only turns on
 * notifications for the button characteristic and never writes anything else to
 * the bike. The buttons must already be set up (RoadSync does that after each
 * ignition-on). Permissions are requested from JS before start().
 */
@SuppressLint("MissingPermission")
class BikeButtonsModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var running = false
  private var gatt: BluetoothGatt? = null
  private var scan: ScanCallback? = null

  private val manager: BluetoothManager?
    get() = appContext.reactContext?.getSystemService(BluetoothManager::class.java)

  private val retry = Runnable { connect() }
  private val scanTimeout = Runnable {
    stopScan()
    retryLater("not-found")
  }

  override fun definition() = ModuleDefinition {
    Name("WheelyBikeButtons")

    Events("onButton", "onState")

    Function("start") {
      handler.post {
        if (!running) {
          running = true
          connect()
        }
      }
      Unit
    }

    Function("stop") {
      handler.post { shutdown() }
      Unit
    }

    OnDestroy {
      handler.post { shutdown() }
    }
  }

  private fun state(value: String) = sendEvent("onState", mapOf("state" to value))

  private fun shutdown() {
    running = false
    handler.removeCallbacks(retry)
    stopScan()
    closeGatt()
  }

  private fun closeGatt() {
    try {
      gatt?.disconnect()
      gatt?.close()
    } catch (e: Exception) {
      // Bluetooth may already be off.
    }
    gatt = null
  }

  private fun retryLater(reason: String) {
    if (!running) return
    state(reason)
    handler.removeCallbacks(retry)
    handler.postDelayed(retry, RETRY_MS)
  }

  private fun connect() {
    if (!running || gatt != null || scan != null) return
    try {
      val bluetooth = manager
      val adapter = bluetooth?.adapter
      if (bluetooth == null || adapter == null || !adapter.isEnabled) return retryLater("bluetooth-off")
      val known = bluetooth.getConnectedDevices(BluetoothProfile.GATT).firstOrNull { isBike(it.name) }
        ?: adapter.bondedDevices.firstOrNull { isBike(it.name) && it.type != BluetoothDevice.DEVICE_TYPE_CLASSIC }
      if (known != null) open(known) else startScan()
    } catch (e: SecurityException) {
      retryLater("no-permission")
    }
  }

  private fun isBike(name: String?) = name?.startsWith(NAME_PREFIX) == true

  private fun startScan() {
    val scanner = manager?.adapter?.bluetoothLeScanner ?: return retryLater("bluetooth-off")
    val callback = object : ScanCallback() {
      override fun onScanResult(callbackType: Int, result: ScanResult) {
        handler.post {
          if (scan !== this || !isBike(result.scanRecord?.deviceName ?: result.device.name)) return@post
          stopScan()
          open(result.device)
        }
      }

      override fun onScanFailed(errorCode: Int) {
        handler.post {
          stopScan()
          retryLater("not-found")
        }
      }
    }
    scan = callback
    state("searching")
    handler.postDelayed(scanTimeout, SCAN_MS)
    scanner.startScan(callback)
  }

  private fun stopScan() {
    handler.removeCallbacks(scanTimeout)
    val callback = scan ?: return
    scan = null
    try {
      manager?.adapter?.bluetoothLeScanner?.stopScan(callback)
    } catch (e: Exception) {
      // Bluetooth may already be off.
    }
  }

  private fun open(device: BluetoothDevice) {
    val context: Context = appContext.reactContext ?: return
    if (!running) return
    try {
      state("connecting")
      gatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
      if (gatt == null) retryLater("disconnected")
    } catch (e: SecurityException) {
      retryLater("no-permission")
    }
  }

  private fun drop(source: BluetoothGatt, reason: String) {
    handler.post {
      if (source !== gatt) return@post
      closeGatt()
      retryLater(reason)
    }
  }

  private fun emit(value: ByteArray?) {
    val first = value?.firstOrNull() ?: return
    sendEvent("onButton", mapOf("value" to (first.toInt() and 0xFF)))
  }

  private val gattCallback = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(source: BluetoothGatt, status: Int, newState: Int) {
      if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
        source.discoverServices()
      } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
        drop(source, "disconnected")
      }
    }

    override fun onServicesDiscovered(source: BluetoothGatt, status: Int) {
      val buttons = source.getService(DATA_SERVICE)?.getCharacteristic(BUTTONS)
      val config = buttons?.getDescriptor(NOTIFY_CONFIG)
      if (buttons == null || config == null) return drop(source, "unsupported")
      source.setCharacteristicNotification(buttons, true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        source.writeDescriptor(config, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
      } else {
        @Suppress("DEPRECATION")
        config.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        @Suppress("DEPRECATION")
        source.writeDescriptor(config)
      }
    }

    override fun onDescriptorWrite(source: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
      if (status == BluetoothGatt.GATT_SUCCESS) state("listening") else drop(source, "refused")
    }

    // Android 13 and later.
    override fun onCharacteristicChanged(
      source: BluetoothGatt,
      characteristic: BluetoothGattCharacteristic,
      value: ByteArray,
    ) {
      if (characteristic.uuid == BUTTONS) emit(value)
    }

    @Deprecated("Android 12 and earlier")
    override fun onCharacteristicChanged(source: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
      @Suppress("DEPRECATION")
      if (characteristic.uuid == BUTTONS) emit(characteristic.value)
    }
  }
}
