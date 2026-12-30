'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SETTINGS,
  normalizeSettings,
  mergeUserSettings
} = require('../src/main/constants');

test('normalizeSettings fills defaults and repairs invalid values', () => {
  const settings = normalizeSettings({
    side: 'somewhere',
    width: 'not-a-number',
    collapsed: 'yes',
    engine: 'mystery',
    providers: { deepseek: { apiKey: '  key  ' } }
  });
  assert.equal(settings.side, 'right');
  assert.equal(settings.width, DEFAULT_SETTINGS.width);
  assert.equal(settings.collapsed, false);
  assert.equal(settings.engine, 'free');
  assert.equal(settings.providers.deepseek.apiKey, 'key');
  assert.equal(
    settings.providers.deepseek.baseURL,
    DEFAULT_SETTINGS.providers.deepseek.baseURL
  );
  assert.equal(settings.providers.custom.baseURL, '');
});

test('mergeUserSettings only updates engine, providers and email', () => {
  const current = normalizeSettings({
    side: 'left',
    width: 460,
    collapsed: true,
    displayId: 7,
    providers: {
      deepseek: { apiKey: 'deepseek-key' },
      custom: { baseURL: 'http://localhost:11434/v1', model: 'local-model' }
    }
  });
  const next = mergeUserSettings(current, {
    engine: 'openai',
    side: 'right',
    width: 999,
    collapsed: false,
    displayId: null,
    providers: { openai: { apiKey: 'openai-key' } },
    mymemoryEmail: 'reader@example.com'
  });
  assert.equal(next.engine, 'openai');
  assert.equal(next.side, 'left');
  assert.equal(next.width, 460);
  assert.equal(next.collapsed, true);
  assert.equal(next.displayId, 7);
  assert.equal(next.providers.deepseek.apiKey, 'deepseek-key');
  assert.equal(next.providers.openai.apiKey, 'openai-key');
  assert.equal(next.providers.custom.model, 'local-model');
  assert.equal(next.mymemoryEmail, 'reader@example.com');
});

test('mergeUserSettings rejects unknown engines without losing provider data', () => {
  const current = normalizeSettings({
    engine: 'free',
    providers: { deepseek: { apiKey: 'key' } }
  });
  const next = mergeUserSettings(current, { engine: 'not-real' });
  assert.equal(next.engine, 'free');
  assert.equal(next.providers.deepseek.apiKey, 'key');
});

test('normalizeSettings and mergeUserSettings handle tts config and clamping', () => {
  const defaults = normalizeSettings({});
  assert.equal(defaults.tts.engine, 'edge');
  assert.equal(defaults.tts.rate, 1.0);
  assert.equal(defaults.tts.edgeVoice, 'en-US-EmmaMultilingualNeural');
  assert.equal(defaults.tts.openai.voice, 'coral');

  const repaired = normalizeSettings({
    tts: {
      engine: 'bogus',
      rate: 9.5,
      edgeVoice: 'bad voice!',
      openai: { voice: '  nova  ', apiKey: '  sk-tts  ' }
    }
  });
  assert.equal(repaired.tts.engine, 'edge');
  assert.equal(repaired.tts.rate, 1.6);
  assert.equal(repaired.tts.edgeVoice, 'en-US-EmmaMultilingualNeural');
  assert.equal(repaired.tts.openai.voice, 'nova');
  assert.equal(repaired.tts.openai.apiKey, 'sk-tts');

  const merged = mergeUserSettings(repaired, {
    tts: {
      engine: 'openai',
      rate: 0.85,
      openai: { model: 'tts-1' }
    }
  });
  assert.equal(merged.tts.engine, 'openai');
  assert.equal(merged.tts.rate, 0.85);
  assert.equal(merged.tts.openai.model, 'tts-1');
  assert.equal(merged.tts.openai.apiKey, 'sk-tts');
  assert.equal(merged.tts.openai.voice, 'nova');
});
