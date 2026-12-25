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
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

private const val NAME_PREFIX = "HONDA BTU"
private const val RETRY_MS = 8000L
/** A link that just dropped is tried again at once, then less eagerly. */
private val QUICK_RETRY_MS = longArrayOf(500L, 1500L, 3000L)
private const val SCAN_MS = 6000L
private const val BOND_POLL_MS = 500L
/** Android may take a moment to show that pairing has begun. */
private const val BOND_START_MS = 3000L
private const val BOND_LIMIT_MS = 30000L
private const val LARGEST_MTU = 517

/**
 * Connects to a Honda Bluetooth unit, pairs with it if needed, has BikeSetup set
 * its handlebar buttons up, and passes the presses on. All of that happens again
 * whenever the bike comes back after ignition-off. Permissions are requested from
 * JS before start().
 */
@SuppressLint("MissingPermission")
class BikeButtonsModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var running = false
  private var gatt: BluetoothGatt? = null
  private var scan: ScanCallback? = null
  private var setup: BikeSetup? = null
  private var discovering = false
  private var drops = 0

  private val manager: BluetoothManager?
    get() = appContext.reactContext?.getSystemService(BluetoothManager::class.java)

  private val retry = Runnable { connect() }
  private val scanTimeout = Runnable {
    stopScan()
    retryLater("not-found")
  }

  override fun definition() = ModuleDefinition {
    Name("WheelyBikeButtons")

    Events("onButton", "onState", "onSetup", "onLog")

    Function("start") {
      handler.post {
        if (!running) {
          running = true
          connect()
        }
      }
      Unit
    }

    Function("setUp") {
      handler.post { setup?.start() }
      Unit
    }

    Function("phoneScreen") {
      handler.post { setup?.phoneScreen() }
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
    setup?.cancel()
    setup = null
    discovering = false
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
    val quick = if (reason == "disconnected") QUICK_RETRY_MS.getOrNull(drops++) else null
    handler.postDelayed(retry, quick ?: RETRY_MS)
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

  private fun step(value: String) = sendEvent("onSetup", mapOf("step" to value))

  /** Pairs first if the phone has not, then looks for the bike's services. */
  private fun whenPaired(source: BluetoothGatt, waited: Long) {
    if (source !== gatt) return
    try {
      val bond = source.device.bondState
      if (bond == BluetoothDevice.BOND_BONDED) {
        if (!source.requestMtu(LARGEST_MTU)) discover(source)
        return
      }
      if (waited == 0L && bond == BluetoothDevice.BOND_NONE) {
        step("Pairing: tap Pair if the phone asks")
        source.device.createBond()
      }
      val gaveUp = waited > BOND_LIMIT_MS || (bond == BluetoothDevice.BOND_NONE && waited > BOND_START_MS)
      if (gaveUp) {
        step("Failed: pairing did not finish")
        closeGatt()
        retryLater("refused")
        return
      }
      handler.postDelayed({ whenPaired(source, waited + BOND_POLL_MS) }, BOND_POLL_MS)
    } catch (e: SecurityException) {
      closeGatt()
      retryLater("no-permission")
    }
  }

  private fun discover(source: BluetoothGatt) {
    if (source !== gatt || discovering) return
    discovering = true
    source.discoverServices()
  }

  private fun emit(value: ByteArray, at: Long) {
    val first = value.firstOrNull() ?: return
    sendEvent("onButton", mapOf("value" to (first.toInt() and 0xFF), "at" to at.toDouble()))
  }

  /** Runs a Bluetooth result on the main thread, unless its connection is gone. */
  private fun current(source: BluetoothGatt, action: () -> Unit) {
    handler.post {
      if (source === gatt) action()
    }
  }

  private fun received(source: BluetoothGatt, id: UUID, value: ByteArray) {
    val at = System.currentTimeMillis()
    current(source) {
      if (id == BUTTONS) emit(value, at)
      setup?.onNotify(id, value)
    }
  }

  private val gattCallback = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(source: BluetoothGatt, status: Int, newState: Int) {
      if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
        current(source) { whenPaired(source, 0L) }
      } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
        current(source) { sendEvent("onLog", mapOf("text" to "link lost, Bluetooth status $status")) }
        drop(source, "disconnected")
      }
    }

    override fun onMtuChanged(source: BluetoothGatt, mtu: Int, status: Int) {
      current(source) { discover(source) }
    }

    override fun onServicesDiscovered(source: BluetoothGatt, status: Int) {
      current(source) {
        val context = appContext.reactContext ?: return@current
        if (setup != null) return@current
        if (source.getService(DATA_SERVICE) == null) {
          drop(source, "unsupported")
          return@current
        }
        setup = BikeSetup(
          context,
          source,
          handler,
          log = { step(it) },
          listening = {
            drops = 0
            state("listening")
          },
          refused = { drop(source, "refused") },
        ).also { it.start() }
      }
    }

    override fun onDescriptorWrite(source: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
      val id = descriptor.characteristic.uuid
      current(source) { setup?.onWritten(id, status == BluetoothGatt.GATT_SUCCESS) }
    }

    override fun onCharacteristicWrite(
      source: BluetoothGatt,
      characteristic: BluetoothGattCharacteristic,
      status: Int,
    ) {
      current(source) { setup?.onWritten(characteristic.uuid, status == BluetoothGatt.GATT_SUCCESS) }
    }

    // Android 13 and later.
    override fun onCharacteristicRead(
      source: BluetoothGatt,
      characteristic: BluetoothGattCharacteristic,
      value: ByteArray,
      status: Int,
    ) {
      val copy = value.copyOf()
      current(source) { setup?.onRead(characteristic.uuid, status == BluetoothGatt.GATT_SUCCESS, copy) }
    }

    @Deprecated("Android 12 and earlier")
    override fun onCharacteristicRead(
      source: BluetoothGatt,
      characteristic: BluetoothGattCharacteristic,
      status: Int,
    ) {
      @Suppress("DEPRECATION")
      val copy = characteristic.value?.copyOf()
      current(source) { setup?.onRead(characteristic.uuid, status == BluetoothGatt.GATT_SUCCESS, copy) }
    }

    // Android 13 and later.
    override fun onCharacteristicChanged(
      source: BluetoothGatt,
      characteristic: BluetoothGattCharacteristic,
      value: ByteArray,
    ) {
      received(source, characteristic.uuid, value.copyOf())
    }

    @Deprecated("Android 12 and earlier")
    override fun onCharacteristicChanged(source: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
      @Suppress("DEPRECATION")
      val copy = characteristic.value?.copyOf() ?: return
      received(source, characteristic.uuid, copy)
    }
  }
}
