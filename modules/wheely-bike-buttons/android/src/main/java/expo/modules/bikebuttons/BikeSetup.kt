package expo.modules.bikebuttons

import android.annotation.SuppressLint
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.content.Context
import android.os.Build
import android.os.Handler
import android.util.Base64
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.security.spec.RSAKeyGenParameterSpec
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec

internal val DATA_SERVICE: UUID = UUID.fromString("8536E103-6771-4D4B-9702-287CB5E1340F")
internal val BUTTONS: UUID = UUID.fromString("6C060578-D1D9-460A-B86F-EB97F01B2227")
private val DATA_CONTROL = UUID.fromString("D2E23443-F1AD-4293-A70B-A9FD163F7B00")
private val ASSIGN_SERVICE = UUID.fromString("F0746E98-61D6-4570-BE7E-7635C65C21CB")
private val ASSIGN_CONTROL = UUID.fromString("4F5FBE6B-474B-4820-833F-95BFBF525D9F")
private val SECURITY_SERVICE = UUID.fromString("592C1017-9C7B-4A35-ABA6-F268592FB8FC")
private val SECURITY_CONTROL = UUID.fromString("4FA28B27-6938-48F8-980E-7C7C9ACC6C1E")
private val SECURITY_DATA = UUID.fromString("EBB3656F-03A5-44CE-A22C-70CFCCF5E247")
private val SECURITY_STATUS = UUID.fromString("A65B7152-589E-4933-A426-8F729BFAD439")
private val NOTIFY_CONFIG = UUID.fromString("00002902-0000-1000-8000-00805F9B34FB")

private const val OPERATION_MS = 6000L
private const val REPLY_MS = 3000L
/** The bike reports its screen mode shortly after being asked or set up. */
private const val MODE_MS = 2000L
private const val RETRY_SETUP_MS = 4000L
private const val KEY_STORE = "wheely-bike"

private fun bytes(vararg values: Int) = ByteArray(values.size) { values[it].toByte() }

/** Function and settings of each button to set up, in RoadSync's order. */
private val ASSIGNMENTS = listOf(
  bytes(0x05, 0x01, 0x07, 0x80, 0x00),
  bytes(0x06, 0x01, 0x07, 0x81, 0x00),
  bytes(0x01, 0x02),
  bytes(0x02, 0x02),
  bytes(0x03, 0x02),
  bytes(0x04, 0x02),
  bytes(0x07, 0x02),
  bytes(0x08, 0x02),
  bytes(0x09, 0x02),
  bytes(0x0A, 0x02),
)

/**
 * Sets the bike's buttons up over one connection, the way RoadSync does after
 * each ignition-on: turn on notifications, assign the buttons, ask for the phone
 * screen, then prove who we are with a key the bike gave this app. Nothing is
 * written to the screen, colour or firmware parts of the bike.
 *
 * Protocol notes: github.com/gdorgian/ScooterLink docs/PROTOCOL.md (PCX), checked
 * against a RoadSync Bluetooth log from an H'ness.
 *
 * Everything here runs on the main thread, one Bluetooth operation at a time.
 */
@SuppressLint("MissingPermission")
internal class BikeSetup(
  private val context: Context,
  private val gatt: BluetoothGatt,
  private val handler: Handler,
  private val log: (String) -> Unit,
  private val listening: () -> Unit,
  private val refused: () -> Unit,
) {
  private class Waiter(val uuid: UUID, val match: (ByteArray) -> Boolean, val done: (ByteArray?) -> Unit) {
    var timeout: Runnable? = null
  }

  private var cancelled = false
  private var running = false
  private var retried = false
  private var requestId = (System.currentTimeMillis() % 20000).toInt() + 1

  private var operation: UUID? = null
  private var operationDone: ((Boolean, ByteArray?) -> Unit)? = null
  private var operationTimeout: Runnable? = null
  private val waiters = mutableListOf<Waiter>()

  fun cancel() {
    cancelled = true
    operationTimeout?.let { handler.removeCallbacks(it) }
    waiters.forEach { waiter -> waiter.timeout?.let { handler.removeCallbacks(it) } }
    waiters.clear()
    operation = null
    operationDone = null
  }

  /** Also used to run the setup again on the same connection. */
  fun start() {
    if (cancelled || running) return
    val buttons = characteristic(DATA_SERVICE, BUTTONS) ?: return refused()
    running = true
    subscribe(buttons) { ok ->
      if (!ok) return@subscribe refused()
      listening()
      val assign = characteristic(ASSIGN_SERVICE, ASSIGN_CONTROL)
      val control = characteristic(DATA_SERVICE, DATA_CONTROL)
      if (assign == null || control == null) return@subscribe fail("setup channels not found", false)
      subscribe(assign) { assigned ->
        if (!assigned) return@subscribe fail("could not open the button setup channel")
        subscribe(control) { opened ->
          if (!opened) return@subscribe fail("could not open the control channel")
          log("Assigning buttons")
          assign(assign, control, 0)
        }
      }
    }
  }

  /** Asks for the buttons back, in case the bike has taken them for its own screen. */
  fun phoneScreen() {
    // Setup asks by itself, and only one Bluetooth operation can be under way.
    if (cancelled || running || operation != null) return
    val control = characteristic(DATA_SERVICE, DATA_CONTROL) ?: return
    write(control, bytes(0x0A, requestId++ and 0xFF), false) {}
  }

  private fun fail(reason: String, retry: Boolean = true) {
    running = false
    log("Failed: $reason")
    if (retry && !retried) {
      retried = true
      later(RETRY_SETUP_MS) { start() }
    }
  }

  private fun assign(assign: BluetoothGattCharacteristic, control: BluetoothGattCharacteristic, index: Int) {
    if (index == ASSIGNMENTS.size) return finishAssigning(assign, control)
    val id = requestId++
    val low = (id and 0xFF).toByte()
    val high = (id shr 8 and 0xFF).toByte()
    val message = byteArrayOf(0x01, low, high) + ASSIGNMENTS[index]
    command(assign, message, ASSIGN_CONTROL, REPLY_MS, { it.size >= 4 && it[0] == 1.toByte() && it[1] == low && it[2] == high }) { reply ->
      val number = "${index + 1} of ${ASSIGNMENTS.size}"
      if (reply == null) return@command fail("no answer for button $number")
      val status = reply[3].toInt()
      // 13 means it was already assigned since ignition-on.
      if (status != 1 && status != 13) return@command fail("button $number refused (status $status)")
      assign(assign, control, index + 1)
    }
  }

  private fun finishAssigning(assign: BluetoothGattCharacteristic, control: BluetoothGattCharacteristic) {
    log("Buttons assigned")
    // The bike then says it is on its own screen (0A); ask for the phone's.
    command(assign, bytes(0x03), BUTTONS, MODE_MS, { it.firstOrNull() == 0x0A.toByte() }) { bikeMode ->
      if (bikeMode == null) return@command checkKey()
      log("Asking for the phone screen")
      command(control, bytes(0x0A, requestId++ and 0xFF), BUTTONS, MODE_MS, { it.firstOrNull() == 0x09.toByte() }) { phoneMode ->
        if (phoneMode == null) return@command checkKey()
        // RoadSync confirms once more.
        val id = (requestId++ and 0xFF).toByte()
        command(control, byteArrayOf(0x0A, id), DATA_CONTROL, REPLY_MS, { it.size >= 2 && it[0] == 0x0A.toByte() && it[1] == id }) {
          checkKey()
        }
      }
    }
  }

  private fun checkKey() {
    val status = characteristic(SECURITY_SERVICE, SECURITY_STATUS)
    val control = characteristic(SECURITY_SERVICE, SECURITY_CONTROL)
    val data = characteristic(SECURITY_SERVICE, SECURITY_DATA)
    if (status == null || control == null || data == null) return fail("key channels not found", false)
    read(status) { ok, value ->
      val held = value?.firstOrNull()
      if (!ok || held == null) return@read fail("could not read the key status")
      if (held == 0.toByte()) return@read createKey(control, data)
      val key = savedKey()
      if (key == null) {
        fail("the bike holds another app's key. Forget HONDA BTU in Bluetooth settings", false)
      } else {
        validate(control, data, key)
      }
    }
  }

  /** First time after pairing: the bike sends a shared key, locked to ours. */
  private fun createKey(control: BluetoothGattCharacteristic, data: BluetoothGattCharacteristic) {
    log("Registering with the bike")
    val pair = try {
      KeyPairGenerator.getInstance("RSA")
        .apply { initialize(RSAKeyGenParameterSpec(1024, RSAKeyGenParameterSpec.F4)) }
        .generateKeyPair()
    } catch (e: Exception) {
      return fail("could not create a key pair", false)
    }
    val modulus = unsigned((pair.public as RSAPublicKey).modulus, 128)
    write(control, byteArrayOf(0x02) + modulus, true) { sent ->
      if (!sent) return@write fail("the bike refused the registration")
      read(data) { ok, value ->
        if (!ok || value == null || value.size != 128) return@read fail("no key from the bike")
        val key = try {
          val cipher = Cipher.getInstance("RSA/ECB/NoPadding")
          cipher.init(Cipher.DECRYPT_MODE, pair.private)
          val plain = unsigned(BigInteger(1, cipher.doFinal(value)), 128)
          val candidate = plain.copyOfRange(110, 126)
          val expected = (plain[126].toInt() and 0xFF) or (plain[127].toInt() and 0xFF shl 8)
          if (crc16(candidate) == expected) candidate else null
        } catch (e: Exception) {
          null
        }
        if (key == null) return@read fail("the bike's key could not be read")
        saveKey(key)
        validate(control, data, key)
      }
    }
  }

  /** Every connection: show the bike we hold its key. */
  private fun validate(control: BluetoothGattCharacteristic, data: BluetoothGattCharacteristic, key: ByteArray) {
    val secret = SecretKeySpec(key, "AES")
    val encrypt = Cipher.getInstance("AES/ECB/PKCS5Padding")
    encrypt.init(Cipher.ENCRYPT_MODE, secret)
    val check = crc16(bytes(0x03))
    val message = bytes(0x03, check and 0xFF, check shr 8)
    write(control, bytes(0x01, 0x00) + encrypt.doFinal(message), true) { sent ->
      if (!sent) return@write fail("the bike refused the key check")
      read(data) { ok, value ->
        if (!ok || value == null) return@read fail("no reply to the key check")
        // Two header bytes, then the encrypted answer: 01 means accepted. Only
        // that byte matters, so the padding after it is left alone.
        if (value.size < 18 || (value.size - 2) % 16 != 0) {
          return@read fail("key check reply was ${value.size} bytes")
        }
        val answer = try {
          val cipher = Cipher.getInstance("AES/ECB/NoPadding")
          cipher.init(Cipher.DECRYPT_MODE, secret)
          cipher.doFinal(value.copyOfRange(2, value.size))
        } catch (e: Exception) {
          return@read fail("key check reply could not be read")
        }
        if (answer[0] != 1.toByte()) {
          val header = hex(value.copyOfRange(0, 2))
          return@read fail("the bike did not accept the key (header $header, answer ${hex(answer.copyOfRange(0, 8))}). Forget HONDA BTU and pair again")
        }
        running = false
        retried = false
        log("Ready: set up by Wheely")
      }
    }
  }

  private fun hex(input: ByteArray) = input.joinToString("") { "%02x".format(it) }

  private fun unsigned(number: BigInteger, size: Int): ByteArray {
    val raw = number.toByteArray()
    val trimmed = if (raw.size > size) raw.copyOfRange(raw.size - size, raw.size) else raw
    return ByteArray(size - trimmed.size) + trimmed
  }

  /** CRC-16/ARC. */
  private fun crc16(input: ByteArray): Int {
    var crc = 0
    for (byte in input) {
      crc = crc xor (byte.toInt() and 0xFF)
      repeat(8) { crc = if (crc and 1 != 0) (crc shr 1) xor 0xA001 else crc shr 1 }
    }
    return crc
  }

  private val keys
    get() = context.getSharedPreferences(KEY_STORE, Context.MODE_PRIVATE)

  private fun savedKey(): ByteArray? =
    keys.getString(gatt.device.address, null)?.let { Base64.decode(it, Base64.NO_WRAP) }

  private fun saveKey(key: ByteArray) {
    keys.edit().putString(gatt.device.address, Base64.encodeToString(key, Base64.NO_WRAP)).apply()
  }

  // One operation at a time, each with a time limit.

  private fun characteristic(service: UUID, id: UUID) = gatt.getService(service)?.getCharacteristic(id)

  private fun later(delay: Long, action: () -> Unit) {
    val runnable = Runnable { if (!cancelled) action() }
    handler.postDelayed(runnable, delay)
  }

  private fun perform(id: UUID, start: () -> Boolean, done: (Boolean, ByteArray?) -> Unit) {
    if (cancelled) return
    operation = id
    operationDone = done
    val timeout = Runnable { complete(id, false, null) }
    operationTimeout = timeout
    handler.postDelayed(timeout, OPERATION_MS)
    val started = try {
      start()
    } catch (e: SecurityException) {
      false
    }
    if (!started) handler.post { complete(id, false, null) }
  }

  private fun complete(id: UUID, ok: Boolean, value: ByteArray?) {
    if (cancelled || operation != id) return
    val done = operationDone ?: return
    operationTimeout?.let { handler.removeCallbacks(it) }
    operation = null
    operationDone = null
    done(ok, value)
  }

  @Suppress("DEPRECATION")
  private fun subscribe(characteristic: BluetoothGattCharacteristic, done: (Boolean) -> Unit) {
    val config = characteristic.getDescriptor(NOTIFY_CONFIG) ?: return done(false)
    gatt.setCharacteristicNotification(characteristic, true)
    perform(characteristic.uuid, {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        gatt.writeDescriptor(config, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0
      } else {
        config.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        gatt.writeDescriptor(config)
      }
    }) { ok, _ -> done(ok) }
  }

  @Suppress("DEPRECATION")
  private fun write(
    characteristic: BluetoothGattCharacteristic,
    value: ByteArray,
    withResponse: Boolean,
    done: (Boolean) -> Unit,
  ) {
    val type = if (withResponse) {
      BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
    } else {
      BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
    }
    perform(characteristic.uuid, {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        gatt.writeCharacteristic(characteristic, value, type) == 0
      } else {
        characteristic.writeType = type
        characteristic.value = value
        gatt.writeCharacteristic(characteristic)
      }
    }) { ok, _ -> done(ok) }
  }

  private fun read(characteristic: BluetoothGattCharacteristic, done: (Boolean, ByteArray?) -> Unit) {
    perform(characteristic.uuid, { gatt.readCharacteristic(characteristic) }, done)
  }

  /**
   * Writes a command and waits both for it to leave and for the bike's reply,
   * which can arrive in either order. A missing reply is passed on as null.
   */
  private fun command(
    target: BluetoothGattCharacteristic,
    value: ByteArray,
    replyFrom: UUID,
    replyWithin: Long,
    match: (ByteArray) -> Boolean,
    done: (ByteArray?) -> Unit,
  ) {
    var reply: ByteArray? = null
    var replied = false
    var written = false
    fun proceed() {
      if (replied && written) done(reply)
    }
    val waiter = Waiter(replyFrom, match) {
      reply = it
      replied = true
      proceed()
    }
    val timeout = Runnable {
      if (waiters.remove(waiter)) waiter.done(null)
    }
    waiter.timeout = timeout
    waiters.add(waiter)
    handler.postDelayed(timeout, replyWithin)
    write(target, value, false) {
      written = true
      proceed()
    }
  }

  // Bluetooth results, handed over by the module on the main thread.

  fun onWritten(id: UUID, ok: Boolean) = complete(id, ok, null)

  fun onRead(id: UUID, ok: Boolean, value: ByteArray?) = complete(id, ok, value)

  fun onNotify(id: UUID, value: ByteArray) {
    val waiter = waiters.firstOrNull { it.uuid == id && it.match(value) } ?: return
    waiters.remove(waiter)
    waiter.timeout?.let { handler.removeCallbacks(it) }
    waiter.done(value)
  }
}
