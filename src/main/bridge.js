'use strict';

const http = require('node:http');
const {
  APP_SLUG,
  APP_VERSION,
  BRIDGE_PORT_START,
  BRIDGE_PORT_END,
  MAX_TEXT_LENGTH,
  MAX_TTS_LENGTH
} = require('./constants');

const MAX_BODY_BYTES = 256 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return /^(chrome-extension|moz-extension|safari-web-extension):\/\//i.test(origin);
}

function responseHeaders(origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '600';
    headers.Vary = 'Origin';
  }
  return headers;
}

function sendJson(res, status, payload, origin) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, responseHeaders(origin));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(new HttpError(413, '提交的内容过大'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => reject(error));
  });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ host: '127.0.0.1', port });
  });
}

function buildHandler({ onCapture, onSpeak }) {
  return async function handle(req, res) {
    let origin = '';
    try {
      origin = req.headers.origin || '';
      if (!isAllowedOrigin(origin)) {
        sendJson(res, 403, { ok: false, error: '不允许的请求来源' }, origin);
        return;
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204, responseHeaders(origin));
        res.end();
        return;
      }

      let url;
      try {
        url = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        throw new HttpError(400, '请求地址不正确');
      }

      if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/api/health')) {
        sendJson(
          res,
          200,
          {
            ok: true,
            name: APP_SLUG,
            app: '词坞',
            version: APP_VERSION,
            api: 1
          },
          origin
        );
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/capture') {
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (!contentType.startsWith('application/json')) {
          throw new HttpError(415, '请求格式必须是 application/json');
        }
        const raw = await readBody(req);
        let payload;
        try {
          payload = JSON.parse(raw);
        } catch {
          throw new HttpError(400, '请求内容不是有效的 JSON');
        }
        if (!payload || typeof payload !== 'object') {
          throw new HttpError(400, '请求内容不正确');
        }
        if (typeof payload.text !== 'string') {
          throw new HttpError(400, '缺少要翻译的文字');
        }
        if (Buffer.byteLength(payload.text, 'utf8') > MAX_TEXT_LENGTH * 4) {
          throw new HttpError(413, '选中的文字太长，请分段翻译');
        }
        if (typeof payload.source === 'object' && payload.source !== null) {
          if (typeof payload.source.title === 'string' && payload.source.title.length > 1000) {
            throw new HttpError(400, '页面标题过长');
          }
          if (typeof payload.source.url === 'string' && payload.source.url.length > 4096) {
            throw new HttpError(400, '页面地址过长');
          }
        }

        const result = await onCapture(payload);
        sendJson(
          res,
          200,
          {
            ok: true,
            entry: result.entry,
            duplicate: result.duplicate === true
          },
          origin
        );
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/tts') {
        if (typeof onSpeak !== 'function') {
          throw new HttpError(501, '朗读服务未启用');
        }
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (!contentType.startsWith('application/json')) {
          throw new HttpError(415, '请求格式必须是 application/json');
        }
        const raw = await readBody(req);
        let payload;
        try {
          payload = JSON.parse(raw);
        } catch {
          throw new HttpError(400, '请求内容不是有效的 JSON');
        }
        if (!payload || typeof payload !== 'object') {
          throw new HttpError(400, '请求内容不正确');
        }
        if (typeof payload.text !== 'string') {
          throw new HttpError(400, '缺少要朗读的文字');
        }
        if (Buffer.byteLength(payload.text, 'utf8') > MAX_TTS_LENGTH * 4) {
          throw new HttpError(413, '选中的文字太长，请缩短后再朗读');
        }

        const result = await onSpeak(payload);
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      throw new HttpError(404, '接口不存在');
    } catch (error) {
      if (res.writableEnded) return;
      if (error instanceof HttpError) {
        sendJson(res, error.status, { ok: false, error: error.message }, origin);
        return;
      }
      console.error('[worddock] 本地桥接请求出错:', error);
      sendJson(
        res,
        500,
        { ok: false, error: '词坞处理请求时出错，请稍后重试' },
        origin
      );
    }
  };
}

/**
 * Start the loopback bridge. It scans a short port range so a second local
 * service cannot permanently break the browser extension.
 */
async function startBridge(options = {}) {
  const {
    onCapture,
    onSpeak,
    portStart = BRIDGE_PORT_START,
    portEnd = BRIDGE_PORT_END
  } = options;
  if (typeof onCapture !== 'function') {
    throw new Error('startBridge requires onCapture');
  }

  let lastError = null;
  for (let port = portStart; port <= portEnd; port += 1) {
    const server = http.createServer(buildHandler({ onCapture, onSpeak }));
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
    try {
      await listen(server, port);
    } catch (error) {
      lastError = error;
      server.close();
      if (error && (error.code === 'EADDRINUSE' || error.code === 'EACCES')) {
        continue;
      }
      throw error;
    }

    server.on('error', (error) => {
      console.error('[worddock] 本地桥接服务错误:', error);
    });

    return {
      port,
      server,
      close: () =>
        new Promise((resolve) => {
          if (!server.listening) {
            resolve();
            return;
          }
          server.close(() => resolve());
          server.closeAllConnections?.();
        })
    };
  }

  throw lastError || new Error('无法找到可用的本地端口');
}

module.exports = {
  startBridge,
  buildHandler,
  HttpError,
  isAllowedOrigin
};
