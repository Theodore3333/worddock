package com.worddock.android.engine

import com.worddock.android.model.TtsSettings
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

class TtsException(message: String, val code: String = "tts") : Exception(message)

/**
 * Pure-Kotlin Microsoft Edge Read Aloud neural TTS client (Sec-MS-GEC v2).
 */
class EdgeTtsClient(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()
) {
    @Volatile
    private var clockSkewSeconds: Double = 0.0

    companion object {
        private const val EDGE_WSS_BASE =
            "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1"
        const val TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
        private const val CHROMIUM_FULL_VERSION = "143.0.3650.75"
        private const val CHROMIUM_MAJOR_VERSION = "143"
        private const val SEC_MS_GEC_VERSION = "2-$CHROMIUM_FULL_VERSION"
        private const val OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3"
        private const val WIN_EPOCH = 11644473600L
        private const val COPYRIGHT = "Copyright (C) Microsoft Corporation. All rights reserved."

        private val CS64_COEFFICIENTS = arrayOf(
            0xE82E91B1.toInt() to 0xB32700D0.toInt(),
            0x44DE24C6.toInt() to 0x88DFF51D.toInt(),
            0x3BEB65BC.toInt() to 0x29514038.toInt(),
            0xC89C5933.toInt() to 0xB328CBDF.toInt(),
            0x8D1EC211.toInt() to 0xD405B4D5.toInt(),
            0x314EF5D5.toInt() to 0x26E55F3C.toInt(),
            0xE92491B1.toInt() to 0x607801C6.toInt(),
            0xF0A5B9D5.toInt() to 0x82B2C1FB.toInt(),
            0x06064CF3.toInt() to 0xFA51A3DA.toInt(),
            0xDA79FA60.toInt() to 0x207CC464.toInt(),
            0xBED20560.toInt() to 0x3C3C74F3.toInt(),
            0x89F9C9F8.toInt() to 0xD2D14B61.toInt(),
            0x35FA38C6.toInt() to 0xBB04A2C1.toInt(),
            0xCB49E3C6.toInt() to 0xC5626167.toInt()
        )
        private const val CS64_FACTOR = 0x82893933.toInt()
        private const val CS64_ADJUSTMENT0 = 0xF2F90B1A.toInt()
        private const val CS64_ADJUSTMENT1 = 0x0B1A0000

        private val RNG = SecureRandom()
        private val CONTROL_CHARS = Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]")
        private val LANG_PREFIX = Regex("^([a-z]{2,3}-[A-Z]{2})\\b")

        private fun rol16(v: Int): Int = (v shl 16) or (v ushr 16)

        private fun wordsLe4Even(data: ByteArray): IntArray {
            val padLen = (4 - (data.size % 4)) % 4
            val padded = ByteArray(data.size + padLen)
            System.arraycopy(data, 0, padded, 0, data.size)
            val wordCount = padded.size / 4
            val finalCount = if (wordCount % 2 == 1) wordCount + 1 else wordCount
            val words = IntArray(finalCount)
            val bb = ByteBuffer.wrap(padded).order(ByteOrder.LITTLE_ENDIAN)
            for (i in 0 until wordCount) {
                words[i] = bb.int
            }
            return words
        }

        private fun cs64DigestHex(dataBuf: ByteArray, shaDigest: ByteArray): String {
            val bb = ByteBuffer.wrap(shaDigest).order(ByteOrder.LITTLE_ENDIAN)
            val keyA = bb.int or 1
            val keyB = bb.int or 1
            val factors = intArrayOf(keyA * CS64_FACTOR, keyB * CS64_FACTOR)

            val terms = ArrayList<Int>(48)
            val offsets = ArrayList<Int>(48)
            for (i in CS64_COEFFICIENTS.indices) {
                val (coeff, off) = CS64_COEFFICIENTS[i]
                terms.add(coeff * factors[i % 2])
                offsets.add(off)
            }

            val prefixed = ByteArray(dataBuf.size + 1)
            System.arraycopy(dataBuf, 0, prefixed, 1, dataBuf.size)
            val words = wordsLe4Even(prefixed)
            for (i in words.indices) {
                val w = words[i]
                var term = w * if (i % 2 == 0) keyA else keyB
                var offset = rol16(w) * if (i % 2 == 0) 0xEF0569FB.toInt() else 0xC31713DB.toInt()
                if (i == 0) {
                    term += CS64_ADJUSTMENT0 * factors[0]
                    offset += CS64_ADJUSTMENT1
                }
                terms.add(term)
                offsets.add(offset)
            }

            var swapAcc = 0
            var swapLast = 0
            var state = 0
            var acc = 0
            var i = 0
            while (i < terms.size) {
                val x = terms[i]
                val y = terms[i + 1]
                var t = rol16(offsets[i] + x)
                var q = t * 0x76F50F34
                swapAcc += rol16(q) * 0xC3EFEA97.toInt() + q
                t = rol16(offsets[i + 1] + y)
                q = t * 0x1881CE3C
                swapLast = rol16(q) * 0x35BD1EC9 + q
                swapAcc += swapLast

                state = state * keyA + x
                state = rol16(state) * 0xCF98B111.toInt()
                state = rol16(state) * 0x87085B9F.toInt()
                state = rol16(state) * 0x12CEB96D
                state = rol16(state) * 0x257E1D83
                acc += state
                t = state * keyB + y
                t = rol16(t) * 0xA27416F5.toInt()
                t = rol16(t) * 0xD38396FF.toInt()
                state = rol16(rol16(t) * 0x7C932B89) * 0xBFA49F69.toInt()
                acc += state
                i += 2
            }

            val out = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
            out.putInt(swapLast xor state)
            out.putInt(swapAcc xor acc)
            return out.array().toHexUpper()
        }

        fun generateSecMsGecV2(unixSeconds: Double = System.currentTimeMillis() / 1000.0): String {
            var ticks = kotlin.math.floor(unixSeconds).toLong() + WIN_EPOCH
            ticks -= ticks % 300L
            val ticks100ns = ticks * 10_000_000L
            val dataBuf = "$ticks100ns$TRUSTED_CLIENT_TOKEN".toByteArray(Charsets.US_ASCII)
            val md = MessageDigest.getInstance("SHA-256")
            md.update(COPYRIGHT.toByteArray(Charsets.US_ASCII))
            md.update(dataBuf)
            val sha = md.digest()
            val cs64 = cs64DigestHex(dataBuf, sha)
            return "$cs64-${sha.toHexUpper()}"
        }

        fun escapeXml(value: String): String = value
            .replace(CONTROL_CHARS, " ")
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")

        fun formatEdgeRate(rate: Float): String {
            val clamped = rate.coerceIn(TtsSettings.MIN_RATE, TtsSettings.MAX_RATE)
            val pct = ((clamped - 1.0f) * 100f).roundToInt()
            return if (pct >= 0) "+$pct%" else "$pct%"
        }

        fun inferVoiceLang(voice: String): String =
            LANG_PREFIX.find(voice)?.groupValues?.get(1) ?: "en-US"

        fun buildSsml(text: String, voice: String, rate: Float): String {
            val lang = inferVoiceLang(voice)
            val safeVoice = escapeXml(voice)
            val safeRate = formatEdgeRate(rate)
            val safeText = escapeXml(text)
            return "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$lang'>" +
                "<voice name='$safeVoice'>" +
                "<prosody pitch='+0Hz' rate='$safeRate' volume='+0%'>$safeText</prosody>" +
                "</voice></speak>"
        }

        private fun randomHex(bytes: Int, upper: Boolean = false): String {
            val buf = ByteArray(bytes)
            RNG.nextBytes(buf)
            val hex = buf.toHexUpper()
            return if (upper) hex else hex.lowercase(Locale.US)
        }

        private fun ByteArray.toHexUpper(): String {
            val chars = CharArray(size * 2)
            val digits = "0123456789ABCDEF"
            for (i in indices) {
                val v = this[i].toInt() and 0xFF
                chars[i * 2] = digits[v ushr 4]
                chars[i * 2 + 1] = digits[v and 0x0F]
            }
            return String(chars)
        }

        private fun utcTimestamp(): String {
            val fmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss 'GMT'", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("GMT")
            return fmt.format(Date())
        }

        private fun parseRfc1123Date(dateHeader: String?): Double? {
            if (dateHeader.isNullOrBlank()) return null
            val fmt = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US)
            return runCatching { fmt.parse(dateHeader)?.time?.div(1000.0) }.getOrNull()
        }
    }

    suspend fun synthesize(text: String, voice: String, rate: Float, timeoutMs: Long = 18_000L): ByteArray {
        return try {
            requestOnce(text, voice, rate, timeoutMs)
        } catch (e: SkewRetrySignal) {
            val nowSec = System.currentTimeMillis() / 1000.0 + clockSkewSeconds
            clockSkewSeconds += (e.serverDateSeconds - nowSec)
            requestOnce(text, voice, rate, timeoutMs)
        }
    }

    private class SkewRetrySignal(val serverDateSeconds: Double) : Exception()

    private suspend fun requestOnce(
        text: String,
        voice: String,
        rate: Float,
        timeoutMs: Long
    ): ByteArray {
        val connId = randomHex(16, upper = false)
        val muid = randomHex(16, upper = true)
        val secMsGec = generateSecMsGecV2(System.currentTimeMillis() / 1000.0 + clockSkewSeconds)
        val url = "$EDGE_WSS_BASE?TrustedClientToken=$TRUSTED_CLIENT_TOKEN" +
            "&ConnectionId=$connId&Sec-MS-GEC=$secMsGec&Sec-MS-GEC-Version=$SEC_MS_GEC_VERSION"

        val request = Request.Builder()
            .url(url)
            .header("Pragma", "no-cache")
            .header("Cache-Control", "no-cache")
            .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
                    "Chrome/$CHROMIUM_MAJOR_VERSION.0.0.0 Safari/537.36 Edg/$CHROMIUM_MAJOR_VERSION.0.0.0"
            )
            .header("Accept-Language", "en-US,en;q=0.9")
            .header("Cookie", "muid=$muid;")
            .build()

        val result = CompletableDeferred<ByteArray>()
        val audioOut = ByteArrayOutputStream()
        var wsRef: WebSocket? = null

        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val dateStr = utcTimestamp()
                val configMsg =
                    "X-Timestamp:$dateStr\r\n" +
                        "Content-Type:application/json; charset=utf-8\r\n" +
                        "Path:speech.config\r\n\r\n" +
                        "{\"context\":{\"synthesis\":{\"audio\":{\"metadataoptions\":{\"sentenceBoundaryEnabled\":\"false\",\"wordBoundaryEnabled\":\"false\"},\"outputFormat\":\"$OUTPUT_FORMAT\"}}}}\r\n"
                val reqId = randomHex(16, upper = false)
                val ssmlMsg =
                    "X-RequestId:$reqId\r\n" +
                        "Content-Type:application/ssml+xml\r\n" +
                        "X-Timestamp:${dateStr}Z\r\n" +
                        "Path:ssml\r\n\r\n" +
                        buildSsml(text, voice, rate)
                webSocket.send(configMsg)
                webSocket.send(ssmlMsg)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (text.contains("Path:turn.end")) {
                    webSocket.close(1000, "done")
                    val bytes = audioOut.toByteArray()
                    if (bytes.isNotEmpty()) {
                        result.complete(bytes)
                    } else {
                        result.completeExceptionally(TtsException("免费神经语音未返回音频", "empty_audio"))
                    }
                }
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                val arr = bytes.toByteArray()
                if (arr.size < 2) return
                val headerLen = ((arr[0].toInt() and 0xFF) shl 8) or (arr[1].toInt() and 0xFF)
                val dataStart = 2 + headerLen
                if (dataStart > arr.size) return
                val header = String(arr, 2, headerLen, Charsets.UTF_8)
                if (header.contains("Path:audio") && dataStart < arr.size) {
                    audioOut.write(arr, dataStart, arr.size - dataStart)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (!result.isCompleted) {
                    val bytes = audioOut.toByteArray()
                    if (bytes.isNotEmpty()) result.complete(bytes)
                    else result.completeExceptionally(TtsException("免费神经语音连接已关闭", "closed"))
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (result.isCompleted) return
                if (response?.code == 403) {
                    val serverSec = parseRfc1123Date(response.header("Date"))
                    if (serverSec != null) {
                        result.completeExceptionally(SkewRetrySignal(serverSec))
                        return
                    }
                }
                result.completeExceptionally(
                    TtsException("无法连接免费神经语音服务，请检查网络", "network")
                )
            }
        }

        wsRef = client.newWebSocket(request, listener)
        return try {
            withTimeout(timeoutMs) { result.await() }
        } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
            wsRef.cancel()
            throw TtsException("免费神经语音合成超时，请稍后重试", "timeout")
        } finally {
            wsRef.cancel()
        }
    }
}
