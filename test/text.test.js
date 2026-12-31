'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeText,
  hasTranslatableEnglish,
  hasChinese,
  isChineseToEnglish,
  detectTranslationDirection,
  isSingleWord,
  domainFromUrl,
  sanitizeSource
} = require('../src/main/text');

test('normalizeText collapses whitespace but keeps paragraphs', () => {
  const raw = '  Hello\u00a0world  \r\n\r\n\r\n  Next\tline\u200b  ';
  assert.equal(normalizeText(raw), 'Hello world\n\nNext line');
});

test('normalizeText handles non-strings', () => {
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  assert.equal(normalizeText(123), '');
});

test('English detection requires two Latin letters', () => {
  assert.equal(hasTranslatableEnglish('AI'), true);
  assert.equal(hasTranslatableEnglish('hello world'), true);
  assert.equal(hasTranslatableEnglish('a'), false);
  assert.equal(hasTranslatableEnglish('你好世界'), false);
});

test('Chinese detection and translation direction heuristics', () => {
  assert.equal(hasChinese('你好'), true);
  assert.equal(hasChinese('hello'), false);
  assert.equal(isChineseToEnglish('安静的图书馆'), true);
  assert.equal(isChineseToEnglish('用 DeepSeek 翻译这段话'), true);
  assert.equal(isChineseToEnglish('The quiet library smelled of old paper.'), false);
  assert.equal(isChineseToEnglish('The quiet library (图书馆)'), false);
  assert.equal(detectTranslationDirection('灵感总是在安静阅读时出现'), 'zh-to-en');
  assert.equal(detectTranslationDirection('serendipity'), 'en-to-zh');
});

test('single-word detection', () => {
  assert.equal(isSingleWord('serendipity'), true);
  assert.equal(isSingleWord('a quiet library'), false);
  assert.equal(isSingleWord(''), true);
});

test('domain extraction strips www and rejects non-http URLs', () => {
  assert.equal(domainFromUrl('https://www.example.com/a/b'), 'example.com');
  assert.equal(domainFromUrl('http://news.site.org/article'), 'news.site.org');
  assert.equal(domainFromUrl('javascript:alert(1)'), '');
  assert.equal(domainFromUrl('not a url'), '');
});

test('source sanitization drops bad URLs and caps titles', () => {
  const source = sanitizeSource({
    title: '  A   long\n title  ',
    url: 'https://www.example.com/story'
  });
  assert.equal(source.url, 'https://www.example.com/story');
  assert.equal(source.title, 'A long title');
  assert.equal(source.domain, 'example.com');

  assert.deepEqual(sanitizeSource({ title: 'x', url: 'javascript:alert(1)' }), {
    url: '',
    title: 'x',
    domain: ''
  });
  assert.equal(sanitizeSource({ title: 'x'.repeat(500) }).title.length, 240);
  assert.deepEqual(sanitizeSource(null), { url: '', title: '', domain: '' });
});
