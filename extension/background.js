'use strict';

const PORT_START = 37621;
const PORT_END = 37630;
const CAPTURE_TIMEOUT_MS = 90000;
const TTS_TIMEOUT_MS = 25000;
const HEALTH_TIMEOUT_MS = 1100;

let cachedPort = null;

function localError(code, message, extra) {
  const error = new Error(message);
  error.code = code;
  if (extra) Object.assign(error, extra);
  return error;
}

async function fetchJson(port, path, options = {}, timeoutMs = HEALTH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      ...options,
      cache: 'no-store',
      signal: controller.signal
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      const message =
        (data && data.error) || `词坞返回了错误（${response.status}）`;
      throw localError('HTTP', message, { status: response.status });
    }
    return data;
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw localError('TIMEOUT', '词坞响应超时，请稍后重试。');
    }
    if (error instanceof TypeError) {
      throw localError('APP_OFFLINE', '无法连接词坞，请先打开桌面端。', {
        network: true
      });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function appOffline() {
  return localError('APP_OFFLINE', '无法连接词坞，请先打开桌面端。', {
    network: true
  });
}

async function scanPorts() {
  const ports = [];
  for (let port = PORT_START; port <= PORT_END; port += 1) ports.push(port);

  const results = await Promise.all(
    ports.map(async (port) => {
      try {
        const health = await fetchJson(port, '/health');
        if (health && health.name === 'WordDock' && health.ok === true) {
          return port;
        }
        return null;
      } catch {
        return null;
      }
    })
  );
  return results.find((port) => port !== null) || null;
}

async function findPort() {
  if (cachedPort) return cachedPort;
  cachedPort = await scanPorts();
  return cachedPort;
}

async function postCapture(port, payload) {
  const data = await fetchJson(
    port,
    '/api/capture',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    },
    CAPTURE_TIMEOUT_MS
  );
  if (!data || data.ok !== true || !data.entry) {
    throw localError('BAD_RESPONSE', '词坞没有返回翻译结果。');
  }
  return data;
}

async function capture(payload) {
  let port = await findPort();
  if (!port) throw appOffline();

  try {
    return await postCapture(port, payload);
  } catch (error) {
    if (error && error.network) {
      cachedPort = null;
      port = await findPort();
      if (!port) throw appOffline();
      return postCapture(port, payload);
    }
    throw error;
  }
}

async function postTts(port, payload) {
  const data = await fetchJson(
    port,
    '/api/tts',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    },
    TTS_TIMEOUT_MS
  );
  if (!data || data.ok !== true) {
    throw localError('BAD_RESPONSE', '词坞没有返回语音数据。');
  }
  return data;
}

async function requestTts(payload) {
  let port = await findPort();
  if (!port) throw appOffline();

  try {
    return await postTts(port, payload);
  } catch (error) {
    if (error && error.network) {
      cachedPort = null;
      port = await findPort();
      if (!port) throw appOffline();
      return postTts(port, payload);
    }
    throw error;
  }
}

function errorResponse(error) {
  const isContextInvalidated =
    error && /extension context invalidated/i.test(error.message || '');
  return {
    ok: false,
    code: isContextInvalidated ? 'EXTENSION_RELOADED' : (error && error.code) || 'UNKNOWN',
    message: isContextInvalidated
      ? '扩展已更新，请刷新文章页后重试。'
      : (error && error.message) || '发送失败，请稍后重试。'
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;

  if (message.type === 'WORDDOCK_CAPTURE') {
    if (typeof message.text !== 'string' || !message.text.trim()) {
      sendResponse({ ok: false, code: 'EMPTY', message: '没有可翻译的文字。' });
      return undefined;
    }

    const payload = {
      text: message.text,
      source: {
        title:
          (message.source && message.source.title) ||
          (sender && sender.tab && sender.tab.title) ||
          '',
        url:
          (message.source && message.source.url) ||
          (sender && sender.tab && sender.tab.url) ||
          ''
      }
    };

    capture(payload)
      .then((data) => {
        sendResponse({
          ok: true,
          entry: data.entry,
          duplicate: data.duplicate === true
        });
      })
      .catch((error) => {
        sendResponse(errorResponse(error));
      });

    return true;
  }

  if (message.type === 'WORDDOCK_TTS') {
    if (typeof message.text !== 'string' || !message.text.trim()) {
      sendResponse({ ok: false, code: 'EMPTY', message: '没有可朗读的文字。' });
      return undefined;
    }
    requestTts({
      text: message.text,
      lang: typeof message.lang === 'string' && message.lang ? message.lang : undefined
    })
      .then((data) => {
        sendResponse({
          ok: true,
          mode: data.mode || 'audio',
          audioBase64: data.audioBase64 || '',
          mimeType: data.mimeType || 'audio/mpeg',
          provider: data.provider || 'edge',
          voice: data.voice || '',
          lang: data.lang || '',
          rate: data.rate || 1.0
        });
      })
      .catch((error) => {
        sendResponse(errorResponse(error));
      });
    return true;
  }

  if (message.type === 'WORDDOCK_PING') {
    findPort()
      .then((port) => {
        if (!port) {
          sendResponse({ ok: false, message: '没有找到正在运行的词坞桌面端。' });
          return;
        }
        sendResponse({ ok: true, port });
      })
      .catch(() => {
        sendResponse({ ok: false, message: '没有找到正在运行的词坞桌面端。' });
      });
    return true;
  }

  return undefined;
});
