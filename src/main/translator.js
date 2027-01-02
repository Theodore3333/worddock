'use strict';

const { ENGINE_LABELS } = require('./constants');
const { normalizeText, detectTranslationDirection } = require('./text');
const {
  normalizeLanguageCode,
  getLanguageInfo,
  detectLanguage,
  buildSystemPromptForTarget
} = require('./languages');

const MYMEMORY_ENDPOINT = 'https://api.mymemory.translated.net/get';
const FREE_CHUNK_CHARS = 420;
const DEFAULT_DEADLINE_MS = 55_000;
const FREE_REQUEST_TIMEOUT_MS = 20_000;
const AI_REQUEST_TIMEOUT_MS = 30_000;

const SYSTEM_PROMPT = [
  '你是「词坞」的翻译引擎。把用户提供的英文翻译成自然、准确的简体中文。',
  '如果输入是一个单词或固定短语，给出最常用的中文释义（可标注词性），多个义项用「；」分隔。',
  '如果是句子或段落，忠实、通顺地翻译，保留原有的换行与段落结构。',
  '只输出译文本身，不要解释、不要加引号、不要复述原文。如果输入已经是中文，原样返回。'
].join('\n');

const ZH_TO_EN_SYSTEM_PROMPT = [
  '你是「词坞」的翻译引擎。把用户提供的中文翻译成自然、地道的英文。',
  '如果输入是一个中文词或短语，给出最常用、自然的英文表达（多个常用表达可用「 / 」分隔）。',
  '如果是句子或段落，忠实、地道地翻译成流畅英文，保留原有的换行与段落结构。',
  '只输出英文译文本身，不要解释、不要加引号、不要复述中文原文。'
].join('\n');

class TranslationError extends Error {
  constructor(message, code = 'translation') {
    super(message);
    this.name = 'TranslationError';
    this.code = code;
  }
}

class TaskQueue {
  constructor(limit) {
    this.limit = limit;
    this.active = 0;
    this.tasks = [];
  }

  run(task) {
    return new Promise((resolve, reject) => {
      this.tasks.push({ task, resolve, reject });
      this._drain();
    });
  }

  _drain() {
    while (this.active < this.limit && this.tasks.length > 0) {
      const { task, resolve, reject } = this.tasks.shift();
      this.active += 1;
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          this.active -= 1;
          this._drain();
        });
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeEntities(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/**
 * Split a long sentence/paragraph into word-safe pieces.
 */
function splitLongPiece(piece, maxChars) {
  const words = piece.split(/\s+/).filter(Boolean);
  const pieces = [];
  let buffer = '';
  for (const word of words) {
    if (word.length > maxChars) {
      if (buffer) {
        pieces.push(buffer);
        buffer = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        pieces.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = buffer ? `${buffer} ${word}` : word;
    if (candidate.length > maxChars && buffer) {
      pieces.push(buffer);
      buffer = word;
    } else {
      buffer = candidate;
    }
  }
  if (buffer) pieces.push(buffer);
  return pieces;
}

function splitSentences(text) {
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
      const parts = Array.from(segmenter.segment(text), (item) => item.segment);
      if (parts.length > 0) return parts;
    }
  } catch {
    /* fall through to the regex splitter */
  }
  const matches = text.match(/[^.!?;:。！？；：]+[.!?;:。！？；：]+["')\]”’】）]*\s*|[^.!?;:。！？；：]+$/g);
  return matches && matches.length > 0 ? matches : [text];
}

/**
 * Chunk a paragraph so each request stays comfortably below MyMemory's
 * 500-character per-query limit. Boundaries prefer sentence ends.
 */
function chunkParagraph(paragraph, maxChars = FREE_CHUNK_CHARS) {
  if (!paragraph) return [];
  if (paragraph.length <= maxChars) return [paragraph.trim()];
  const chunks = [];
  let buffer = '';
  for (const sentence of splitSentences(paragraph)) {
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (buffer.trim()) {
        chunks.push(buffer.trim());
        buffer = '';
      }
      const pieces = splitLongPiece(sentence, maxChars);
      for (let i = 0; i < pieces.length - 1; i += 1) chunks.push(pieces[i]);
      buffer = pieces[pieces.length - 1] || '';
      continue;
    }
    if ((buffer + sentence).length > maxChars && buffer.trim()) {
      chunks.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer += sentence;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks.filter(Boolean);
}

function joinTranslatedParts(parts) {
  let output = '';
  for (const rawPart of parts) {
    const part = String(rawPart || '').trim();
    if (!part) continue;
    if (
      output &&
      /[A-Za-z0-9]$/.test(output) &&
      /^[A-Za-z0-9]/.test(part)
    ) {
      output += ' ';
    }
    output += part;
  }
  return output;
}

async function fetchText(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      text
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new TranslationError('翻译请求超时，请稍后重试', 'timeout');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function retryableStatus(status) {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function isNetworkError(error) {
  return (
    error instanceof TypeError ||
    ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_SOCKET'].includes(
      error && error.code
    ) ||
    /fetch failed|network|socket|aborted/i.test(error && error.message ? error.message : '')
  );
}

function friendlyMyMemoryError(details, status) {
  const text = String(details || '');
  if (/USED ALL AVAILABLE FREE TRANSLATIONS|QUOTA|LIMIT.*TRANSLATION/i.test(text)) {
    return '免费翻译今日额度已用完，请改用 DeepSeek / OpenAI，或明天再试。';
  }
  if (/QUERY LENGTH LIMIT|MAX ALLOWED QUERY/i.test(text)) {
    return '这段文字太长，免费翻译无法处理，请缩短内容或改用 AI 翻译。';
  }
  if (/PLEASE SELECT TWO DISTINCT LANGUAGES/i.test(text)) {
    return '没有识别到需要翻译的英文内容。';
  }
  if (status === 429 || /TOO MANY REQUESTS|RATE LIMIT/i.test(text)) {
    return '免费翻译请求过于频繁，请稍后再试。';
  }
  return `免费翻译暂时不可用${status ? `（${status}）` : ''}，请稍后重试。`;
}

function friendlyAiError(status, details) {
  const detail = String(details || '')
    .replace(/\s+/g, ' ')
    .slice(0, 240);
  if (status === 401) return 'API Key 无效或已过期（401），请检查设置。';
  if (status === 402) return 'AI 服务账户余额不足（402）。';
  if (status === 403) return '当前 API Key 没有访问该模型的权限（403）。';
  if (status === 404) return '接口地址或模型不存在（404），请检查 Base URL 与模型名。';
  if (status === 429) return 'AI 服务请求过于频繁或额度不足（429），请稍后重试。';
  if (status >= 500) return `AI 翻译服务暂时不可用（${status}），请稍后重试。`;
  if (status === 400) {
    return detail
      ? `AI 服务拒绝了请求（400）：${detail}`
      : 'AI 服务拒绝了请求（400），请检查模型名与接口地址。';
  }
  return detail
    ? `AI 翻译失败（${status || '未知错误'}）：${detail}`
    : 'AI 翻译失败，请检查网络与设置。';
}

function extractAssistantContent(payload) {
  const message = payload && payload.choices && payload.choices[0]
    ? payload.choices[0].message
    : null;
  if (!message) return '';
  if (typeof message.content === 'string') return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  return '';
}

function cleanModelOutput(value) {
  let output = String(value || '').trim();
  const fenced = output.match(/^```(?:[a-zA-Z]+)?\s*\n([\s\S]*?)\n```$/);
  if (fenced) output = fenced[1].trim();
  return output;
}

class Translator {
  constructor({ fetchImpl } = {}) {
    this.fetchImpl =
      fetchImpl || ((...args) => globalThis.fetch(...args));
    this.queues = new Map([
      ['free', new TaskQueue(1)],
      ['deepseek', new TaskQueue(2)],
      ['openai', new TaskQueue(2)],
      ['custom', new TaskQueue(2)]
    ]);
  }

  _queueFor(engine) {
    return this.queues.get(engine) || this.queues.get('openai');
  }

  /**
   * @param {{text:string, engine:string, settings:object, timeoutMs?:number, direction?:string, sourceLang?:string, targetLang?:string}} options
   * @returns {Promise<string>}
   */
  async translate({ text, engine, settings, timeoutMs = DEFAULT_DEADLINE_MS, direction, sourceLang, targetLang }) {
    const normalized = normalizeText(text);
    if (!normalized) {
      throw new TranslationError('没有可翻译的内容', 'empty');
    }
    const detectedSource = sourceLang
      ? normalizeLanguageCode(sourceLang, detectLanguage(normalized))
      : detectLanguage(normalized);
    let resolvedTarget;
    if (targetLang) {
      resolvedTarget = normalizeLanguageCode(targetLang, 'en');
    } else if (direction === 'zh-to-en') {
      resolvedTarget = 'en';
    } else if (direction === 'en-to-zh') {
      resolvedTarget = 'zh-CN';
    } else {
      const legacyDir = detectTranslationDirection(normalized);
      resolvedTarget = legacyDir === 'zh-to-en' ? 'en' : 'zh-CN';
    }

    const safeEngine = this.queues.has(engine) ? engine : 'free';
    const queue = this._queueFor(safeEngine);
    const deadline = Date.now() + timeoutMs;

    return queue.run(async () => {
      if (Date.now() > deadline) {
        throw new TranslationError('翻译排队超时，请稍后重试', 'timeout');
      }
      try {
        if (safeEngine === 'free') {
          return await this._translateFree(
            normalized,
            settings,
            deadline,
            detectedSource,
            resolvedTarget
          );
        }
        return await this._translateAi(
          normalized,
          safeEngine,
          settings,
          deadline,
          resolvedTarget
        );
      } catch (error) {
        if (error instanceof TranslationError) throw error;
        if (isNetworkError(error)) {
          throw new TranslationError('网络连接失败，请检查网络后重试', 'network');
        }
        throw new TranslationError('翻译失败，请稍后重试', 'unknown');
      }
    });
  }

  async _translateFree(text, settings, deadline, sourceLang = 'en', targetLang = 'zh-CN') {
    const srcInfo = getLanguageInfo(sourceLang);
    const dstInfo = getLanguageInfo(targetLang);
    const effectiveSrc = srcInfo.mymemory === dstInfo.mymemory
      ? (dstInfo.mymemory === 'en' ? 'zh-CN' : 'en')
      : srcInfo.mymemory;
    const langpair = `${effectiveSrc}|${dstInfo.mymemory}`;
    const paragraphs = text.split('\n');
    const translatedParagraphs = [];

    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) {
        translatedParagraphs.push('');
        continue;
      }
      const chunks = chunkParagraph(paragraph);
      const translatedChunks = [];
      for (let index = 0; index < chunks.length; index += 1) {
        const translated = await this._requestMyMemory(
          chunks[index],
          settings && settings.mymemoryEmail,
          deadline,
          langpair
        );
        translatedChunks.push(translated);
        if (index < chunks.length - 1) await sleep(120);
      }
      translatedParagraphs.push(joinTranslatedParts(translatedChunks));
    }

    return translatedParagraphs.join('\n').trim();
  }

  async _requestMyMemory(chunk, email, deadline, langpair = 'en|zh-CN') {
    const url = new URL(MYMEMORY_ENDPOINT);
    url.searchParams.set('q', chunk);
    url.searchParams.set('langpair', langpair);
    if (email) url.searchParams.set('de', email);

    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (Date.now() > deadline) {
        throw new TranslationError('翻译超时，请稍后重试', 'timeout');
      }
      try {
        const response = await fetchText(
          this.fetchImpl,
          url.toString(),
          {
            method: 'GET',
            headers: { Accept: 'application/json' }
          },
          FREE_REQUEST_TIMEOUT_MS
        );

        let payload = null;
        try {
          payload = JSON.parse(response.text);
        } catch {
          /* handled below */
        }

        const details =
          (payload && payload.responseDetails) ||
          (payload && payload.responseData && payload.responseData.translatedText) ||
          response.text;

        if (!response.ok) {
          if (retryableStatus(response.status) && attempt < 2) {
            lastError = new TranslationError(
              friendlyMyMemoryError(details, response.status)
            );
            await sleep(700 * (attempt + 1));
            continue;
          }
          throw new TranslationError(
            friendlyMyMemoryError(details, response.status)
          );
        }

        if (!payload) {
          throw new TranslationError('免费翻译返回了无法解析的内容，请稍后重试');
        }

        if (
          payload.quotaFinished === true ||
          /USED ALL AVAILABLE FREE TRANSLATIONS/i.test(String(details || ''))
        ) {
          throw new TranslationError(
            '免费翻译今日额度已用完，请改用 DeepSeek / OpenAI，或明天再试。',
            'quota'
          );
        }

        const status = Number(payload.responseStatus || 0);
        if (status && status !== 200) {
          throw new TranslationError(friendlyMyMemoryError(details, status));
        }

        const translated =
          payload.responseData && payload.responseData.translatedText;
        if (typeof translated !== 'string' || !translated.trim()) {
          throw new TranslationError(friendlyMyMemoryError(details, status));
        }
        if (/MYMEMORY WARNING|QUERY LENGTH LIMIT EXCEEDED/i.test(translated)) {
          throw new TranslationError(friendlyMyMemoryError(translated, status));
        }

        return decodeEntities(translated).trim();
      } catch (error) {
        if (error instanceof TranslationError) {
          if (error.code === 'timeout' && attempt < 2) {
            lastError = error;
            continue;
          }
          throw error;
        }
        if (isNetworkError(error) && attempt < 2) {
          lastError = error;
          await sleep(700 * (attempt + 1));
          continue;
        }
        throw error;
      }
    }

    throw lastError || new TranslationError('免费翻译暂时不可用，请稍后重试');
  }

  async _requestAi(text, engine, settings, deadline, targetLang = 'zh-CN') {
    const label = ENGINE_LABELS[engine] || 'AI';
    const config =
      settings && settings.providers && settings.providers[engine]
        ? settings.providers[engine]
        : {};
    const baseURL = String(config.baseURL || '').trim();
    const model = String(config.model || '').trim();
    const apiKey = String(config.apiKey || '').trim();

    if (!baseURL || !model) {
      throw new TranslationError(
        `请先在设置中填写 ${label} 的 Base URL 与模型名。`,
        'config'
      );
    }
    if (engine !== 'custom' && !apiKey) {
      throw new TranslationError(
        `请先在设置中填写 ${label} 的 API Key。`,
        'config'
      );
    }

    let endpoint;
    try {
      const normalizedBase = baseURL.replace(/\/+$/, '');
      const full = /\/chat\/completions$/i.test(normalizedBase)
        ? normalizedBase
        : `${normalizedBase}/chat/completions`;
      const parsed = new URL(full);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('unsupported protocol');
      }
      endpoint = parsed.toString();
    } catch {
      throw new TranslationError(
        `${label} 的 Base URL 格式不正确，请检查设置。`,
        'config'
      );
    }

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const systemPrompt =
      targetLang === 'en'
        ? ZH_TO_EN_SYSTEM_PROMPT
        : targetLang === 'zh-CN'
          ? SYSTEM_PROMPT
          : buildSystemPromptForTarget(targetLang);
    const body = JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text }
      ],
      stream: false
    });

    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (Date.now() > deadline) {
        throw new TranslationError('翻译超时，请稍后重试', 'timeout');
      }
      try {
        const response = await fetchText(
          this.fetchImpl,
          endpoint,
          { method: 'POST', headers, body },
          AI_REQUEST_TIMEOUT_MS
        );

        let payload = null;
        try {
          payload = JSON.parse(response.text);
        } catch {
          /* handled below */
        }

        if (!response.ok) {
          const details =
            (payload && payload.error && payload.error.message) ||
            (payload && payload.message) ||
            response.text;
          if (retryableStatus(response.status) && attempt < 1) {
            lastError = new TranslationError(friendlyAiError(response.status, details));
            await sleep(900);
            continue;
          }
          throw new TranslationError(friendlyAiError(response.status, details));
        }

        if (!payload) {
          throw new TranslationError('AI 翻译返回了无法解析的内容，请稍后重试。');
        }
        if (payload.error) {
          const details = payload.error.message || JSON.stringify(payload.error);
          throw new TranslationError(friendlyAiError(0, details));
        }

        const choice = payload.choices && payload.choices[0];
        if (choice && choice.finish_reason === 'length') {
          throw new TranslationError(
            'AI 译文被截断，请缩短选中的文字后重试。',
            'truncated'
          );
        }
        const content = cleanModelOutput(extractAssistantContent(payload));
        if (!content) {
          throw new TranslationError('AI 没有返回译文，请稍后重试。');
        }
        return content;
      } catch (error) {
        if (error instanceof TranslationError) {
          if (error.code === 'timeout' && attempt < 1) {
            lastError = error;
            continue;
          }
          throw error;
        }
        if (isNetworkError(error) && attempt < 1) {
          lastError = error;
          await sleep(700);
          continue;
        }
        throw error;
      }
    }

    throw lastError || new TranslationError('AI 翻译暂时不可用，请稍后重试。');
  }

  async _translateAi(text, engine, settings, deadline, targetLang = 'zh-CN') {
    return this._requestAi(text, engine, settings, deadline, targetLang);
  }
}

module.exports = {
  Translator,
  TranslationError,
  TaskQueue,
  chunkParagraph,
  splitSentences,
  joinTranslatedParts,
  decodeEntities,
  extractAssistantContent,
  cleanModelOutput,
  SYSTEM_PROMPT,
  ZH_TO_EN_SYSTEM_PROMPT,
  FREE_CHUNK_CHARS
};
