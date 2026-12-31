'use strict';

/**
 * Normalize text captured from a browser selection or manual input.
 * Keeps paragraph breaks but collapses noisy whitespace and strips
 * invisible characters that often leak in from rendered articles.
 */
function normalizeText(value) {
  if (typeof value !== 'string') return '';
  let text = value
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ');

  const lines = text.split('\n').map((line) => line.trim());
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function hasTranslatableEnglish(text) {
  if (!text) return false;
  return /[A-Za-z]{2,}/.test(text);
}

function hasChinese(text) {
  if (!text) return false;
  return /[\u4e00-\u9fff]/.test(text);
}

function isChineseToEnglish(text) {
  if (!text) return false;
  const zhMatches = text.match(/[\u4e00-\u9fff]/g);
  if (!zhMatches || zhMatches.length === 0) return false;
  const enMatches = text.match(/[A-Za-z]/g);
  const enCount = enMatches ? enMatches.length : 0;
  return zhMatches.length * 3 >= enCount;
}

function detectTranslationDirection(text) {
  return isChineseToEnglish(text) ? 'zh-to-en' : 'en-to-zh';
}

function isSingleWord(text) {
  if (!text) return true;
  const visible = text.replace(/\s+/g, ' ').trim();
  return visible.length > 0 && !/\s/.test(visible);
}

function domainFromUrl(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/**
 * Sanitize source metadata coming from the extension. Only http(s) URLs are
 * kept; everything is length-capped to avoid bloating the notebook file.
 */
function sanitizeSource(source) {
  const raw = source && typeof source === 'object' ? source : {};
  let url = '';
  if (typeof raw.url === 'string' && raw.url.length <= 4096) {
    try {
      const parsed = new URL(raw.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        url = raw.url;
      }
    } catch {
      url = '';
    }
  }
  const title =
    typeof raw.title === 'string'
      ? raw.title.replace(/\s+/g, ' ').trim().slice(0, 240)
      : '';
  return {
    url,
    title,
    domain: domainFromUrl(url)
  };
}

module.exports = {
  normalizeText,
  hasTranslatableEnglish,
  hasChinese,
  isChineseToEnglish,
  detectTranslationDirection,
  isSingleWord,
  domainFromUrl,
  sanitizeSource
};
