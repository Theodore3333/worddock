'use strict';

const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');

const {
  MAX_TTS_LENGTH,
  normalizeTtsSettings,
  normalizeTtsRate
} = require('./constants');
const { normalizeText } = require('./text');
const { chunkParagraph } = require('./translator');
const {
  detectLanguage,
  getLanguageInfo,
  resolveEdgeVoiceForLang
} = require('./languages');

const EDGE_HOST = 'speech.platform.bing.com';
const EDGE_PORT = 443;
const EDGE_PATH = '/consumer/speech/synthesize/readaloud/edge/v1';
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const CHROMIUM_FULL_VERSION = '143.0.3650.75';
const CHROMIUM_MAJOR_VERSION = '143';
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
const WIN_EPOCH = 11644473600;
const COPYRIGHT = 'Copyright (C) Microsoft Corporation. All rights reserved.';

const DEFAULT_EDGE_TIMEOUT_MS = 18_000;
const DEFAULT_OPENAI_TIMEOUT_MS = 25_000;
const EDGE_CHUNK_CHARS = 900;
const MAX_CACHE_ENTRIES = 48;
const MAX_CACHE_BYTES = 10 * 1024 * 1024;

const CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0],
  [0x44de24c6, 0x88dff51d],
  [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5],
  [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6],
  [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464],
  [0xbed20560, 0x3c3c74f3],
  [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1],
  [0xcb49e3c6, 0xc5626167]
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

class TtsError extends Error {
  constructor(message, code = 'tts') {
    super(message);
    this.name = 'TtsError';
    this.code = code;
  }
}

function u32(v) {
  return v >>> 0;
}

function mul32(a, b) {
  return Math.imul(a, b) >>> 0;
}

function rol16(v) {
  v = v >>> 0;
  return ((v << 16) | (v >>> 16)) >>> 0;
}

function wordsLe4Even(buf) {
  const padLen = (4 - (buf.length % 4)) % 4;
  const padded = padLen ? Buffer.concat([buf, Buffer.alloc(padLen)]) : buf;
  const words = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push(padded.readUInt32LE(i));
  }
  if (words.length % 2 === 1) words.push(0);
  return words;
}

function cs64Digest(dataBuf, shaDigest) {
  const keyA = (shaDigest.readUInt32LE(0) | 1) >>> 0;
  const keyB = (shaDigest.readUInt32LE(4) | 1) >>> 0;
  const factors = [mul32(keyA, CS64_FACTOR), mul32(keyB, CS64_FACTOR)];
  const terms = [];
  const offsets = [];
  for (let i = 0; i < CS64_COEFFICIENTS.length; i += 1) {
    const [coeff, off] = CS64_COEFFICIENTS[i];
    terms.push(mul32(coeff, factors[i % 2]));
    offsets.push(off >>> 0);
  }
  const words = wordsLe4Even(Buffer.concat([Buffer.from([0]), dataBuf]));
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    let term = mul32(w, i % 2 === 0 ? keyA : keyB);
    let offset = mul32(rol16(w), i % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (i === 0) {
      term = u32(term + mul32(CS64_ADJUSTMENT0, factors[0]));
      offset = u32(offset + CS64_ADJUSTMENT1);
    }
    terms.push(term);
    offsets.push(offset);
  }

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i];
    const y = terms[i + 1];
    let t = rol16(u32(offsets[i] + x));
    let q = mul32(t, 0x76f50f34);
    swapAcc = u32(swapAcc + u32(mul32(rol16(q), 0xc3efea97) + q));
    t = rol16(u32(offsets[i + 1] + y));
    q = mul32(t, 0x1881ce3c);
    swapLast = u32(mul32(rol16(q), 0x35bd1ec9) + q);
    swapAcc = u32(swapAcc + swapLast);

    state = u32(mul32(state, keyA) + x);
    state = mul32(rol16(state), 0xcf98b111);
    state = mul32(rol16(state), 0x87085b9f);
    state = mul32(rol16(state), 0x12ceb96d);
    state = mul32(rol16(state), 0x257e1d83);
    acc = u32(acc + state);
    t = u32(mul32(state, keyB) + y);
    t = mul32(rol16(t), 0xa27416f5);
    t = mul32(rol16(t), 0xd38396ff);
    state = mul32(rol16(mul32(rol16(t), 0x7c932b89)), 0xbfa49f69);
    acc = u32(acc + state);
  }

  const out = Buffer.alloc(8);
  out.writeUInt32LE((swapLast ^ state) >>> 0, 0);
  out.writeUInt32LE((swapAcc ^ acc) >>> 0, 4);
  return out.toString('hex').toUpperCase();
}

function generateSecMsGecV2(unixSeconds = Date.now() / 1000) {
  let ticks = Math.floor(unixSeconds) + WIN_EPOCH;
  ticks -= ticks % 300;
  const ticks100ns = BigInt(ticks) * 10000000n;
  const dataBuf = Buffer.from(`${ticks100ns}${TRUSTED_CLIENT_TOKEN}`, 'ascii');
  const sha = crypto
    .createHash('sha256')
    .update(Buffer.from(COPYRIGHT, 'ascii'))
    .update(dataBuf)
    .digest();
  const cs64 = cs64Digest(dataBuf, sha);
  return `${cs64}-${sha.toString('hex').toUpperCase()}`;
}

function escapeXml(value) {
  return String(value || '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatEdgeRate(rate) {
  const safeRate = normalizeTtsRate(rate);
  const pct = Math.round((safeRate - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

function inferVoiceLang(voice) {
  const match = String(voice || '').match(/^([a-z]{2,3}-[A-Z]{2})\b/);
  return match ? match[1] : 'en-US';
}

function buildSsml(text, voice, rate) {
  const lang = inferVoiceLang(voice);
  const safeVoice = escapeXml(voice);
  const safeRate = formatEdgeRate(rate);
  const safeText = escapeXml(text);
  return (
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
    `<voice name='${safeVoice}'>` +
    `<prosody pitch='+0Hz' rate='${safeRate}' volume='+0%'>${safeText}</prosody>` +
    `</voice></speak>`
  );
}

function chunkTtsText(text, maxChars = EDGE_CHUNK_CHARS) {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  const paragraphs = normalized.split('\n').map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  for (const paragraph of paragraphs) {
    for (const part of chunkParagraph(paragraph, maxChars)) {
      if (part) chunks.push(part);
    }
  }
  return chunks;
}

function makeWsFrame(opcode, payloadBuf) {
  const maskKey = crypto.randomBytes(4);
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i += 1) {
    masked[i] = payloadBuf[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, maskKey, masked]);
}

function parseProxyUrl(targetHost) {
  const noProxy = String(process.env.NO_PROXY || process.env.no_proxy || '');
  if (noProxy) {
    const hosts = noProxy
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const lowerTarget = targetHost.toLowerCase();
    for (const entry of hosts) {
      if (entry === '*') return null;
      const clean = entry.replace(/^\./, '');
      if (lowerTarget === clean || lowerTarget.endsWith(`.${clean}`)) {
        return null;
      }
    }
  }
  const raw =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    '';
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function openTlsSocket(host, port, timeoutMs) {
  const proxy = parseProxyUrl(host);
  if (!proxy) {
    return new Promise((resolve, reject) => {
      const socket = tls.connect({
        host,
        port,
        servername: host,
        timeout: timeoutMs
      });
      const onError = (err) => {
        socket.destroy();
        reject(err);
      };
      socket.once('error', onError);
      socket.once('secureConnect', () => {
        socket.off('error', onError);
        resolve(socket);
      });
    });
  }

  return new Promise((resolve, reject) => {
    const proxyHost = proxy.hostname;
    const proxyPort = Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80);
    const rawSocket =
      proxy.protocol === 'https:'
        ? tls.connect({ host: proxyHost, port: proxyPort, servername: proxyHost })
        : net.connect({ host: proxyHost, port: proxyPort });

    let buf = Buffer.alloc(0);
    const cleanup = () => {
      rawSocket.off('error', onError);
      rawSocket.off('data', onData);
    };
    const onError = (err) => {
      cleanup();
      rawSocket.destroy();
      reject(err);
    };
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const sep = buf.indexOf('\r\n\r\n');
      if (sep === -1) return;
      const head = buf.subarray(0, sep).toString('utf8');
      const statusLine = head.split('\r\n')[0] || '';
      cleanup();
      if (!/\s200\b/.test(statusLine)) {
        rawSocket.destroy();
        reject(new Error(`Proxy CONNECT failed: ${statusLine}`));
        return;
      }
      const tlsSocket = tls.connect({
        socket: rawSocket,
        servername: host
      });
      const onTlsError = (err) => {
        tlsSocket.destroy();
        reject(err);
      };
      tlsSocket.once('error', onTlsError);
      tlsSocket.once('secureConnect', () => {
        tlsSocket.off('error', onTlsError);
        resolve(tlsSocket);
      });
    };

    rawSocket.once('error', onError);
    rawSocket.on('data', onData);
    rawSocket.once(proxy.protocol === 'https:' ? 'secureConnect' : 'connect', () => {
      const lines = [
        `CONNECT ${host}:${port} HTTP/1.1`,
        `Host: ${host}:${port}`
      ];
      if (proxy.username || proxy.password) {
        const creds = Buffer.from(
          `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`
        ).toString('base64');
        lines.push(`Proxy-Authorization: Basic ${creds}`);
      }
      lines.push('', '');
      rawSocket.write(lines.join('\r\n'));
    });
  });
}

function parseHttpDateHeader(headerBlock) {
  const match = headerBlock.match(/^date:\s*(.+)$/im);
  if (!match) return null;
  const parsed = Date.parse(match[1].trim());
  return Number.isFinite(parsed) ? parsed / 1000 : null;
}

function friendlyOpenAiTtsError(status, details) {
  const detail = String(details || '')
    .replace(/\s+/g, ' ')
    .slice(0, 220);
  if (status === 401) return '语音 API Key 无效或已过期（401），请检查设置。';
  if (status === 402) return '语音服务账户余额不足（402）。';
  if (status === 403) return '当前 API Key 没有访问该语音模型的权限（403）。';
  if (status === 404) return '语音接口地址或模型不存在（404），请检查 Base URL 与模型名。';
  if (status === 429) return '语音服务请求过于频繁或额度不足（429），请稍后重试。';
  if (status >= 500) return `OpenAI 语音服务暂时不可用（${status}），请稍后重试。`;
  return detail
    ? `OpenAI 语音合成失败（${status || '错误'}）：${detail}`
    : 'OpenAI 语音合成失败，请检查网络与设置。';
}

function resolveOpenAiTtsEndpoint(baseURL) {
  const normalizedBase = String(baseURL || '').trim().replace(/\/+$/, '');
  const full = /\/audio\/speech$/i.test(normalizedBase)
    ? normalizedBase
    : `${normalizedBase}/audio/speech`;
  const parsed = new URL(full);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('unsupported protocol');
  }
  return parsed.toString();
}

class AudioCache {
  constructor(maxEntries = MAX_CACHE_ENTRIES, maxBytes = MAX_CACHE_BYTES) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
    this.map = new Map();
    this.totalBytes = 0;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  set(key, buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return;
    if (buffer.length > this.maxBytes) return;
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.length;
      this.map.delete(key);
    }
    this.map.set(key, buffer);
    this.totalBytes += buffer.length;
    while (
      this.map.size > this.maxEntries ||
      this.totalBytes > this.maxBytes
    ) {
      const oldestKey = this.map.keys().next().value;
      const oldest = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldest) this.totalBytes -= oldest.length;
    }
  }
}

class TtsService {
  constructor({ fetchImpl, edgeSynthesizeImpl } = {}) {
    this.fetchImpl = fetchImpl || ((...args) => globalThis.fetch(...args));
    this.edgeSynthesizeImpl = edgeSynthesizeImpl || null;
    this.cache = new AudioCache();
    this.clockSkewSeconds = 0;
  }

  async synthesize({ text, lang, settings, timeoutMs } = {}) {
    const normalized = normalizeText(text);
    if (!normalized) {
      throw new TtsError('没有可朗读的文字', 'empty');
    }
    if (normalized.length > MAX_TTS_LENGTH) {
      throw new TtsError(
        `选中的文字超过 ${MAX_TTS_LENGTH} 个字符，请缩短后再朗读`,
        'too_long'
      );
    }

    const spokenLang = lang || detectLanguage(normalized);
    const langInfo = getLanguageInfo(spokenLang);
    const tts = normalizeTtsSettings(settings && settings.tts);
    if (tts.engine === 'browser') {
      return {
        mode: 'browser',
        provider: 'browser',
        lang: langInfo.bcp47,
        rate: tts.rate
      };
    }

    if (tts.engine === 'edge') {
      const voice = resolveEdgeVoiceForLang(spokenLang, tts.edgeVoice);
      const cacheKey = `edge|${voice}|${tts.rate}|${normalized}`;
      const cached = this.cache.get(cacheKey);
      if (cached) {
        return {
          mode: 'audio',
          provider: 'edge',
          voice,
          lang: langInfo.bcp47,
          rate: tts.rate,
          mimeType: 'audio/mpeg',
          audioBase64: cached.toString('base64'),
          cached: true
        };
      }
      const audio = await this._synthesizeEdge(
        normalized,
        voice,
        tts.rate,
        timeoutMs || DEFAULT_EDGE_TIMEOUT_MS
      );
      this.cache.set(cacheKey, audio);
      return {
        mode: 'audio',
        provider: 'edge',
        voice,
        lang: langInfo.bcp47,
        rate: tts.rate,
        mimeType: 'audio/mpeg',
        audioBase64: audio.toString('base64'),
        cached: false
      };
    }

    if (tts.engine === 'openai') {
      const openaiProviders =
        settings && settings.providers && settings.providers.openai
          ? settings.providers.openai
          : {};
      const baseURL =
        tts.openai.baseURL ||
        openaiProviders.baseURL ||
        'https://api.openai.com/v1';
      const apiKey = tts.openai.apiKey || openaiProviders.apiKey || '';
      const model = tts.openai.model || 'gpt-4o-mini-tts';
      const voice = tts.openai.voice || 'coral';

      const cacheKey = `openai|${baseURL}|${model}|${voice}|${tts.rate}|${normalized}`;
      const cached = this.cache.get(cacheKey);
      if (cached) {
        return {
          mode: 'audio',
          provider: 'openai',
          voice,
          lang: langInfo.bcp47,
          rate: tts.rate,
          mimeType: 'audio/mpeg',
          audioBase64: cached.toString('base64'),
          cached: true
        };
      }
      const audio = await this._synthesizeOpenAi({
        text: normalized,
        baseURL,
        apiKey,
        model,
        voice,
        rate: tts.rate,
        timeoutMs: timeoutMs || DEFAULT_OPENAI_TIMEOUT_MS
      });
      this.cache.set(cacheKey, audio);
      return {
        mode: 'audio',
        provider: 'openai',
        voice,
        lang: langInfo.bcp47,
        rate: tts.rate,
        mimeType: 'audio/mpeg',
        audioBase64: audio.toString('base64'),
        cached: false
      };
    }

    throw new TtsError('不支持的朗读引擎', 'config');
  }

  async _synthesizeEdge(text, voice, rate, timeoutMs) {
    const chunks = chunkTtsText(text, EDGE_CHUNK_CHARS);
    const buffers = [];
    for (const chunk of chunks) {
      const buf = this.edgeSynthesizeImpl
        ? await this.edgeSynthesizeImpl({ text: chunk, voice, rate, timeoutMs })
        : await this._requestEdgeChunkWithSkewRetry(chunk, voice, rate, timeoutMs);
      if (Buffer.isBuffer(buf) && buf.length > 0) buffers.push(buf);
    }
    const merged = Buffer.concat(buffers);
    if (merged.length === 0) {
      throw new TtsError('免费神经语音未返回音频，请稍后重试', 'empty_audio');
    }
    return merged;
  }

  async _requestEdgeChunkWithSkewRetry(text, voice, rate, timeoutMs) {
    try {
      return await this._requestEdgeChunk(text, voice, rate, timeoutMs);
    } catch (error) {
      if (error && error.serverDateSeconds) {
        const nowSeconds = Date.now() / 1000 + this.clockSkewSeconds;
        this.clockSkewSeconds += error.serverDateSeconds - nowSeconds;
        return this._requestEdgeChunk(text, voice, rate, timeoutMs);
      }
      throw error;
    }
  }

  async _requestEdgeChunk(text, voice, rate, timeoutMs) {
    const connId = crypto.randomBytes(16).toString('hex');
    const muid = crypto.randomBytes(16).toString('hex').toUpperCase();
    const secMsGec = generateSecMsGecV2(
      Date.now() / 1000 + this.clockSkewSeconds
    );
    const requestPath =
      `${EDGE_PATH}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
      `&ConnectionId=${connId}` +
      `&Sec-MS-GEC=${secMsGec}` +
      `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

    const wsKey = crypto.randomBytes(16).toString('base64');
    const handshake = [
      `GET ${requestPath} HTTP/1.1`,
      `Host: ${EDGE_HOST}`,
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Key: ${wsKey}`,
      'Sec-WebSocket-Version: 13',
      'Pragma: no-cache',
      'Cache-Control: no-cache',
      'Origin: chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
      `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR_VERSION}.0.0.0`,
      'Accept-Language: en-US,en;q=0.9',
      `Cookie: muid=${muid};`,
      '',
      ''
    ].join('\r\n');

    let socket;
    try {
      socket = await openTlsSocket(EDGE_HOST, EDGE_PORT, timeoutMs);
    } catch {
      throw new TtsError('无法连接免费神经语音服务，请检查网络', 'network');
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let upgraded = false;
      let buf = Buffer.alloc(0);
      let fragOpcode = 0;
      let fragChunks = [];
      const audioChunks = [];

      const finish = (err, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.destroy();
        } catch {
          /* ignore */
        }
        if (err) reject(err);
        else resolve(result);
      };

      const timer = setTimeout(() => {
        finish(new TtsError('免费神经语音合成超时，请稍后重试', 'timeout'));
      }, timeoutMs);

      const handleCompleteFrame = (opcode, payload) => {
        if (opcode === 8) {
          if (audioChunks.length > 0) {
            finish(null, Buffer.concat(audioChunks));
          } else {
            finish(new TtsError('免费神经语音连接意外关闭', 'closed'));
          }
          return true;
        }
        if (opcode === 9) {
          socket.write(makeWsFrame(10, payload));
          return false;
        }
        if (opcode === 1) {
          const textMsg = payload.toString('utf8');
          if (textMsg.includes('Path:turn.end')) {
            try {
              socket.write(makeWsFrame(8, Buffer.alloc(0)));
            } catch {
              /* ignore */
            }
            finish(null, Buffer.concat(audioChunks));
            return true;
          }
          return false;
        }
        if (opcode === 2 && payload.length >= 2) {
          const headerLen = payload.readUInt16BE(0);
          if (2 + headerLen <= payload.length) {
            const headerStr = payload.subarray(2, 2 + headerLen).toString('utf8');
            if (headerStr.includes('Path:audio')) {
              const audioData = payload.subarray(2 + headerLen);
              if (audioData.length > 0) audioChunks.push(audioData);
            }
          }
        }
        return false;
      };

      socket.on('data', (chunk) => {
        if (settled) return;
        buf = Buffer.concat([buf, chunk]);

        if (!upgraded) {
          const sep = buf.indexOf('\r\n\r\n');
          if (sep === -1) return;
          const head = buf.subarray(0, sep).toString('utf8');
          buf = buf.subarray(sep + 4);
          const statusLine = head.split('\r\n')[0] || '';
          if (!/\s101\b/.test(statusLine)) {
            const statusMatch = statusLine.match(/\s(\d{3})\b/);
            const statusCode = statusMatch ? Number(statusMatch[1]) : 0;
            const err = new TtsError(
              `免费神经语音服务拒绝连接${statusCode ? `（${statusCode}）` : ''}，请稍后重试`,
              statusCode === 403 ? 'forbidden' : 'handshake'
            );
            if (statusCode === 403) {
              const serverDate = parseHttpDateHeader(head);
              if (serverDate) err.serverDateSeconds = serverDate;
            }
            finish(err);
            return;
          }
          upgraded = true;
          const dateStr = new Date().toUTCString();
          const configMsg =
            `X-Timestamp:${dateStr}\r\n` +
            `Content-Type:application/json; charset=utf-8\r\n` +
            `Path:speech.config\r\n\r\n` +
            `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"${EDGE_OUTPUT_FORMAT}"}}}}\r\n`;
          const reqId = crypto.randomBytes(16).toString('hex');
          const ssmlMsg =
            `X-RequestId:${reqId}\r\n` +
            `Content-Type:application/ssml+xml\r\n` +
            `X-Timestamp:${dateStr}Z\r\n` +
            `Path:ssml\r\n\r\n` +
            buildSsml(text, voice, rate);
          socket.write(makeWsFrame(1, Buffer.from(configMsg, 'utf8')));
          socket.write(makeWsFrame(1, Buffer.from(ssmlMsg, 'utf8')));
        }

        while (buf.length >= 2) {
          const fin = (buf[0] & 0x80) !== 0;
          const opcode = buf[0] & 0x0f;
          const masked = (buf[1] & 0x80) !== 0;
          let payloadLen = buf[1] & 0x7f;
          let offset = 2;
          if (payloadLen === 126) {
            if (buf.length < 4) break;
            payloadLen = buf.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (buf.length < 10) break;
            payloadLen = Number(buf.readBigUInt64BE(2));
            offset = 10;
          }
          const maskLen = masked ? 4 : 0;
          if (buf.length < offset + maskLen + payloadLen) break;
          let payload = buf.subarray(
            offset + maskLen,
            offset + maskLen + payloadLen
          );
          if (masked) {
            const maskKey = buf.subarray(offset, offset + 4);
            const unmasked = Buffer.allocUnsafe(payload.length);
            for (let i = 0; i < payload.length; i += 1) {
              unmasked[i] = payload[i] ^ maskKey[i & 3];
            }
            payload = unmasked;
          }
          buf = buf.subarray(offset + maskLen + payloadLen);

          if (opcode >= 8) {
            if (handleCompleteFrame(opcode, payload)) return;
            continue;
          }

          if (opcode !== 0) {
            if (fin) {
              if (handleCompleteFrame(opcode, payload)) return;
            } else {
              fragOpcode = opcode;
              fragChunks = [payload];
            }
          } else if (fragOpcode) {
            fragChunks.push(payload);
            if (fin) {
              const complete = Buffer.concat(fragChunks);
              const op = fragOpcode;
              fragOpcode = 0;
              fragChunks = [];
              if (handleCompleteFrame(op, complete)) return;
            }
          }
        }
      });

      socket.on('error', () => {
        finish(new TtsError('免费神经语音网络连接失败，请稍后重试', 'network'));
      });

      socket.on('close', () => {
        if (settled) return;
        if (audioChunks.length > 0) {
          finish(null, Buffer.concat(audioChunks));
        } else {
          finish(new TtsError('免费神经语音未返回音频，请稍后重试', 'closed'));
        }
      });

      socket.write(handshake);
    });
  }

  async _synthesizeOpenAi({ text, baseURL, apiKey, model, voice, rate, timeoutMs }) {
    if (!baseURL || !model) {
      throw new TtsError('请先在设置中填写语音服务的 Base URL 与模型名。', 'config');
    }
    let endpoint;
    try {
      endpoint = resolveOpenAiTtsEndpoint(baseURL);
    } catch {
      throw new TtsError('语音服务的 Base URL 格式不正确，请检查设置。', 'config');
    }

    const parsed = new URL(endpoint);
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';
    if (!apiKey && !isLocalHost) {
      throw new TtsError(
        '请先在设置中填写 OpenAI 语音 API Key（或在上方配置 OpenAI 翻译 Key）。',
        'config'
      );
    }

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg'
    };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const speed = Math.min(4.0, Math.max(0.25, normalizeTtsRate(rate)));
    const body = JSON.stringify({
      model,
      input: text,
      voice,
      response_format: 'mp3',
      speed
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal
      });
      if (!response.ok) {
        let details = '';
        try {
          const textBody = await response.text();
          try {
            const parsedError = JSON.parse(textBody);
            details =
              (parsedError && parsedError.error && parsedError.error.message) ||
              (parsedError && parsedError.message) ||
              textBody;
          } catch {
            details = textBody;
          }
        } catch {
          details = response.statusText || '';
        }
        throw new TtsError(
          friendlyOpenAiTtsError(response.status, details),
          `http_${response.status}`
        );
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length === 0) {
        throw new TtsError('语音服务返回了空音频，请稍后重试。', 'empty_audio');
      }
      return buffer;
    } catch (error) {
      if (error instanceof TtsError) throw error;
      if (controller.signal.aborted) {
        throw new TtsError('OpenAI 语音合成超时，请稍后重试。', 'timeout');
      }
      throw new TtsError('无法连接 OpenAI 语音服务，请检查网络与设置。', 'network');
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = {
  TtsService,
  TtsError,
  AudioCache,
  generateSecMsGecV2,
  escapeXml,
  formatEdgeRate,
  inferVoiceLang,
  buildSsml,
  chunkTtsText,
  makeWsFrame,
  resolveOpenAiTtsEndpoint
};
