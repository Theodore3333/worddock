'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSettings } = require('../src/main/constants');
const {
  TtsService,
  TtsError,
  generateSecMsGecV2,
  escapeXml,
  formatEdgeRate,
  inferVoiceLang,
  buildSsml,
  chunkTtsText,
  resolveOpenAiTtsEndpoint
} = require('../src/main/tts');

test('generateSecMsGecV2 produces deterministic v2 format within 5-minute windows', () => {
  const tokenA = generateSecMsGecV2(1700000000);
  const tokenB = generateSecMsGecV2(1700000099);
  assert.match(tokenA, /^[0-9A-F]{16}-[0-9A-F]{64}$/);
  assert.equal(tokenA, tokenB);
  const nextWindow = generateSecMsGecV2(1700000400);
  assert.notEqual(tokenA, nextWindow);
});

test('SSML escaping, rate formatting and language inference', () => {
  assert.equal(escapeXml('A & B <"tag"> \'x\'\x00'), 'A &amp; B &lt;&quot;tag&quot;&gt; &apos;x&apos; ');
  assert.equal(formatEdgeRate(1.0), '+0%');
  assert.equal(formatEdgeRate(0.85), '-15%');
  assert.equal(formatEdgeRate(1.25), '+25%');
  assert.equal(inferVoiceLang('en-GB-SoniaNeural'), 'en-GB');
  assert.equal(inferVoiceLang('custom'), 'en-US');

  const ssml = buildSsml('Tom & Jerry', 'en-GB-RyanNeural', 1.1);
  assert.match(ssml, /xml:lang='en-GB'/);
  assert.match(ssml, /name='en-GB-RyanNeural'/);
  assert.match(ssml, /rate='\+10%'/);
  assert.match(ssml, /Tom &amp; Jerry/);
});

test('chunkTtsText splits long text cleanly below chunk limit', () => {
  const sentence = 'The quiet library smelled of old paper and distant rain. ';
  const chunks = chunkTtsText(sentence.repeat(25), 400);
  assert.ok(chunks.length > 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 400);
  }
});

test('TtsService browser mode returns browser directive without network calls', async () => {
  let called = false;
  const service = new TtsService({
    edgeSynthesizeImpl: async () => {
      called = true;
      return Buffer.from([1, 2, 3]);
    }
  });
  const settings = normalizeSettings({ tts: { engine: 'browser', rate: 1.15 } });
  const result = await service.synthesize({ text: 'Hello world', settings });
  assert.equal(called, false);
  assert.deepEqual(result, {
    mode: 'browser',
    provider: 'browser',
    lang: 'en-US',
    rate: 1.15
  });
});

test('TtsService edge engine auto-routes Japanese and Spanish to native neural voices', async () => {
  const usedVoices = [];
  const service = new TtsService({
    edgeSynthesizeImpl: async ({ text, voice }) => {
      usedVoices.push(voice);
      return Buffer.from(`${voice}|${text}`);
    }
  });
  const settings = normalizeSettings({
    tts: { engine: 'edge', edgeVoice: 'en-US-EmmaMultilingualNeural', rate: 1.0 }
  });

  const jp = await service.synthesize({ text: 'こんにちは世界', settings });
  assert.equal(jp.voice, 'ja-JP-NanamiNeural');
  assert.equal(jp.lang, 'ja-JP');

  const es = await service.synthesize({ text: 'Hola, ¿cómo estás?', settings });
  assert.equal(es.voice, 'es-ES-ElviraNeural');
  assert.equal(es.lang, 'es-ES');
  assert.deepEqual(usedVoices, ['ja-JP-NanamiNeural', 'es-ES-ElviraNeural']);
});

test('TtsService edge engine synthesizes and caches audio by voice and rate', async () => {
  let calls = 0;
  const service = new TtsService({
    edgeSynthesizeImpl: async ({ text, voice, rate }) => {
      calls += 1;
      return Buffer.from(`${voice}|${rate}|${text}`);
    }
  });
  const settings = normalizeSettings({
    tts: {
      engine: 'edge',
      edgeVoice: 'en-US-EmmaMultilingualNeural',
      rate: 0.95
    }
  });

  const first = await service.synthesize({ text: '  Quiet   library ', settings });
  assert.equal(first.mode, 'audio');
  assert.equal(first.provider, 'edge');
  assert.equal(first.cached, false);
  assert.equal(
    Buffer.from(first.audioBase64, 'base64').toString('utf8'),
    'en-US-EmmaMultilingualNeural|0.95|Quiet library'
  );

  const second = await service.synthesize({ text: 'Quiet library', settings });
  assert.equal(second.cached, true);
  assert.equal(second.audioBase64, first.audioBase64);
  assert.equal(calls, 1);

  const differentVoice = normalizeSettings({
    tts: { engine: 'edge', edgeVoice: 'en-GB-SoniaNeural', rate: 0.95 }
  });
  const third = await service.synthesize({
    text: 'Quiet library',
    settings: differentVoice
  });
  assert.equal(third.cached, false);
  assert.equal(calls, 2);
});

test('TtsService openai engine inherits translation OpenAI key/baseURL and formats request', async () => {
  const requests = [];
  const service = new TtsService({
    fetchImpl: async (url, init) => {
      requests.push({ url, init, body: JSON.parse(init.body) });
      const audio = Buffer.from([0xff, 0xf3, 0x64, 0xc4]);
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => audio
      };
    }
  });

  const settings = normalizeSettings({
    providers: {
      openai: {
        baseURL: 'https://api.example.com/v1',
        apiKey: 'sk-inherited'
      }
    },
    tts: {
      engine: 'openai',
      rate: 1.1,
      openai: {
        model: 'gpt-4o-mini-tts',
        voice: 'coral'
      }
    }
  });

  const result = await service.synthesize({ text: 'Old paper', settings });
  assert.equal(result.mode, 'audio');
  assert.equal(result.provider, 'openai');
  assert.equal(result.voice, 'coral');
  assert.equal(result.audioBase64, Buffer.from([0xff, 0xf3, 0x64, 0xc4]).toString('base64'));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://api.example.com/v1/audio/speech');
  assert.equal(requests[0].init.headers.Authorization, 'Bearer sk-inherited');
  assert.deepEqual(requests[0].body, {
    model: 'gpt-4o-mini-tts',
    input: 'Old paper',
    voice: 'coral',
    response_format: 'mp3',
    speed: 1.1
  });
});

test('TtsService openai engine allows localhost without key and rejects remote without key', async () => {
  assert.equal(
    resolveOpenAiTtsEndpoint('http://127.0.0.1:8880/v1/audio/speech'),
    'http://127.0.0.1:8880/v1/audio/speech'
  );

  const service = new TtsService({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Buffer.from([1, 2, 3, 4])
    })
  });

  const remoteNoKey = normalizeSettings({
    tts: { engine: 'openai' }
  });
  await assert.rejects(
    () => service.synthesize({ text: 'Hello', settings: remoteNoKey }),
    (error) => error instanceof TtsError && error.code === 'config'
  );

  const localNoKey = normalizeSettings({
    tts: {
      engine: 'openai',
      openai: { baseURL: 'http://localhost:8880/v1', model: 'kokoro', voice: 'af_bella' }
    }
  });
  const localRes = await service.synthesize({ text: 'Hello', settings: localNoKey });
  assert.equal(localRes.mode, 'audio');
});

test('TtsService rejects empty or oversized input', async () => {
  const service = new TtsService();
  await assert.rejects(
    () => service.synthesize({ text: '   ', settings: normalizeSettings({}) }),
    (error) => error instanceof TtsError && error.code === 'empty'
  );
  await assert.rejects(
    () => service.synthesize({ text: 'a'.repeat(2500), settings: normalizeSettings({}) }),
    (error) => error instanceof TtsError && error.code === 'too_long'
  );
});
