'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startBridge } = require('../src/main/bridge');

test('bridge health, CORS, validation and capture contract', async () => {
  const captures = [];
  const speaks = [];
  let port = 0;
  const bridge = await startBridge({
    portStart: 38121,
    portEnd: 38130,
    onCapture: async (payload) => {
      captures.push(payload);
      return {
        entry: {
          id: 'entry-1',
          text: payload.text,
          translation: '译文',
          status: 'done',
          source: { title: '', url: '', domain: '' }
        },
        duplicate: false
      };
    },
    onSpeak: async (payload) => {
      speaks.push(payload);
      return {
        mode: 'audio',
        provider: 'edge',
        voice: 'en-US-EmmaMultilingualNeural',
        rate: 1.0,
        mimeType: 'audio/mpeg',
        audioBase64: Buffer.from([0xff, 0xf3]).toString('base64')
      };
    }
  });
  port = bridge.port;

  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.name, 'WordDock');
    assert.equal(healthJson.app, '词坞');

    const capture = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: '  A   quiet library  ',
        source: { title: 'Story', url: 'https://example.com/story' }
      })
    });
    assert.equal(capture.status, 200);
    const captureJson = await capture.json();
    assert.equal(captureJson.ok, true);
    assert.equal(captureJson.entry.text, '  A   quiet library  ');
    assert.equal(captureJson.duplicate, false);
    assert.equal(captures.length, 1);
    assert.equal(captures[0].source.title, 'Story');

    const extensionOrigin = 'chrome-extension://abcdefghijklmnop';
    const extensionResponse = await fetch(
      `http://127.0.0.1:${port}/api/capture`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: extensionOrigin
        },
        body: JSON.stringify({ text: 'Hello world' })
      }
    );
    assert.equal(extensionResponse.status, 200);
    assert.equal(
      extensionResponse.headers.get('access-control-allow-origin'),
      extensionOrigin
    );

    const blockedOrigin = await fetch(
      `http://127.0.0.1:${port}/api/capture`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example'
        },
        body: JSON.stringify({ text: 'Hello world' })
      }
    );
    assert.equal(blockedOrigin.status, 403);

    const badType = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{"text":"hello"}'
    });
    assert.equal(badType.status, 415);

    const badJson = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json'
    });
    assert.equal(badJson.status, 400);

    const missingText = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 42 })
    });
    assert.equal(missingText.status, 400);

    const tooLong = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(20000) })
    });
    assert.equal(tooLong.status, 413);

    const unknown = await fetch(`http://127.0.0.1:${port}/nope`);
    assert.equal(unknown.status, 404);

    const preflight = await fetch(`http://127.0.0.1:${port}/api/capture`, {
      method: 'OPTIONS',
      headers: {
        Origin: extensionOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type'
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      extensionOrigin
    );

    const ttsResponse = await fetch(`http://127.0.0.1:${port}/api/tts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: extensionOrigin
      },
      body: JSON.stringify({ text: 'The quiet library.' })
    });
    assert.equal(ttsResponse.status, 200);
    const ttsJson = await ttsResponse.json();
    assert.equal(ttsJson.ok, true);
    assert.equal(ttsJson.mode, 'audio');
    assert.equal(ttsJson.provider, 'edge');
    assert.equal(speaks.length, 1);
    assert.equal(speaks[0].text, 'The quiet library.');

    const ttsBlocked = await fetch(`http://127.0.0.1:${port}/api/tts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example'
      },
      body: JSON.stringify({ text: 'Blocked' })
    });
    assert.equal(ttsBlocked.status, 403);
  } finally {
    await bridge.close();
  }
});
