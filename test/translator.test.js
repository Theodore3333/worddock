'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  Translator,
  chunkParagraph,
  decodeEntities,
  cleanModelOutput,
  extractAssistantContent,
  TranslationError,
  ZH_TO_EN_SYSTEM_PROMPT
} = require('../src/main/translator');

function mockResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    async text() {
      return typeof payload === 'string' ? payload : JSON.stringify(payload);
    }
  };
}

function myMemoryPayload(translatedText) {
  return {
    responseData: { translatedText },
    responseStatus: 200,
    quotaFinished: false,
    responseDetails: ''
  };
}

const freeSettings = { mymemoryEmail: '' };

test('chunking keeps each paragraph piece below the API limit', () => {
  const long =
    'The quiet library smelled of old paper and distant rain. '.repeat(40).trim();
  const chunks = chunkParagraph(long, 420);
  assert.ok(chunks.length > 1);
  assert.ok(Math.max(...chunks.map((chunk) => chunk.length)) <= 420);
  assert.equal(
    chunks.join(' ').replace(/\s+/g, ' ').trim(),
    long.replace(/\s+/g, ' ').trim()
  );
});

test('chunking prefers sentence boundaries', () => {
  const text =
    'One short sentence. ' +
    'This second sentence is long enough to force another chunk after it. '.repeat(3);
  const chunks = chunkParagraph(text, 80);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 80);
  }
});

test('chunkParagraph returns a single trimmed chunk for short text', () => {
  assert.deepEqual(chunkParagraph('  hello  ', 420), ['hello']);
  assert.deepEqual(chunkParagraph('', 420), []);
});

test('decodeEntities handles common entities and numerics', () => {
  assert.equal(decodeEntities('Tom &amp; Jerry &quot;x&quot; &#39;y&#39;'), 'Tom & Jerry "x" \'y\'');
  assert.equal(decodeEntities('&#20667;'), '傻');
});

test('translator calls MyMemory and assembles multi-chunk translations', async () => {
  const queries = [];
  const fakeFetch = async (url) => {
    const parsed = new URL(url);
    const query = parsed.searchParams.get('q');
    queries.push(query);
    assert.ok(query.length <= 500);
    return mockResponse(200, myMemoryPayload(`译:${query.slice(0, 4)}`));
  };

  const translator = new Translator({ fetchImpl: fakeFetch });
  const long =
    'The quiet library smelled of old paper and distant rain. '.repeat(14).trim();
  const result = await translator.translate({
    text: long,
    engine: 'free',
    settings: freeSettings
  });
  assert.ok(queries.length > 1);
  assert.ok(result.startsWith('译:'));
  assert.ok(result.includes('译:'));
});

test('translator treats MyMemory quota exhaustion as a friendly error', async () => {
  const fakeFetch = async () =>
    mockResponse(200, {
      responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' },
      responseStatus: 200,
      quotaFinished: true
    });
  const translator = new Translator({ fetchImpl: fakeFetch });
  await assert.rejects(
    translator.translate({
      text: 'hello there',
      engine: 'free',
      settings: freeSettings
    }),
    (error) => error instanceof TranslationError && /额度/.test(error.message)
  );
});

test('translator rejects a query length error from MyMemory', async () => {
  const fakeFetch = async () =>
    mockResponse(403, {
      responseData: { translatedText: 'QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS' },
      responseStatus: 403,
      responseDetails: 'QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS'
    });
  const translator = new Translator({ fetchImpl: fakeFetch });
  await assert.rejects(
    translator.translate({
      text: 'hello there',
      engine: 'free',
      settings: freeSettings
    }),
    /太长|无法处理/
  );
});

test('AI provider builds a chat-completions request and returns content', async () => {
  let captured;
  const fakeFetch = async (url, init) => {
    captured = { url, init };
    return mockResponse(200, {
      choices: [
        {
          finish_reason: 'stop',
          message: { content: '安静的图书馆里弥漫着旧纸的味道。' }
        }
      ]
    });
  };

  const translator = new Translator({ fetchImpl: fakeFetch });
  const result = await translator.translate({
    text: 'The quiet library smelled of old paper.',
    engine: 'deepseek',
    settings: {
      providers: {
        deepseek: {
          baseURL: 'https://api.deepseek.com',
          apiKey: 'sk-test',
          model: 'deepseek-chat'
        }
      }
    }
  });

  assert.equal(result, '安静的图书馆里弥漫着旧纸的味道。');
  assert.equal(captured.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer sk-test');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.messages[1].content, 'The quiet library smelled of old paper.');
});

test('AI provider accepts an explicit chat-completions endpoint', async () => {
  let capturedUrl = '';
  const fakeFetch = async (url) => {
    capturedUrl = url;
    return mockResponse(200, {
      choices: [{ message: { content: '你好' } }]
    });
  };
  const translator = new Translator({ fetchImpl: fakeFetch });
  await translator.translate({
    text: 'hello',
    engine: 'custom',
    settings: {
      providers: {
        custom: {
          baseURL: 'https://example.com/v1/chat/completions',
          apiKey: '',
          model: 'local-model'
        }
      }
    }
  });
  assert.equal(capturedUrl, 'https://example.com/v1/chat/completions');
});

test('AI provider requires a key for hosted providers but not custom', async () => {
  const translator = new Translator({
    fetchImpl: async () => mockResponse(200, { choices: [{ message: { content: 'x' } }] })
  });

  await assert.rejects(
    translator.translate({
      text: 'hello',
      engine: 'openai',
      settings: {
        providers: { openai: { baseURL: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' } }
      }
    }),
    /API Key/
  );

  const result = await translator.translate({
    text: 'hello',
    engine: 'custom',
    settings: {
      providers: { custom: { baseURL: 'http://localhost:11434/v1', apiKey: '', model: 'llama3' } }
    }
  });
  assert.equal(result, 'x');
});

test('AI errors are translated into actionable messages', async () => {
  const translator = new Translator({
    fetchImpl: async () =>
      mockResponse(401, { error: { message: 'invalid api key' } })
  });
  await assert.rejects(
    translator.translate({
      text: 'hello',
      engine: 'openai',
      settings: {
        providers: { openai: { baseURL: 'https://api.openai.com/v1', apiKey: 'bad', model: 'gpt-4o-mini' } }
      }
    }),
    /API Key 无效/
  );
});

test('network errors are friendly', async () => {
  const translator = new Translator({
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    }
  });
  await assert.rejects(
    translator.translate({
      text: 'hello',
      engine: 'free',
      settings: freeSettings
    }),
    /网络连接失败/
  );
});

test('empty input is rejected before making a request', async () => {
  let called = false;
  const translator = new Translator({
    fetchImpl: async () => {
      called = true;
      return mockResponse(200, myMemoryPayload('x'));
    }
  });
  await assert.rejects(
    translator.translate({
      text: '   ',
      engine: 'free',
      settings: freeSettings
    }),
    /没有可翻译的内容/
  );
  assert.equal(called, false);
});

test('output helpers strip fences and extract array content', () => {
  assert.equal(cleanModelOutput('```text\n你好\n```'), '你好');
  assert.equal(
    extractAssistantContent({
      choices: [
        { message: { content: [{ type: 'text', text: '你' }, { type: 'text', text: '好' }] } }
      ]
    }),
    '你好'
  );
});

test('translator switches to zh-CN|en for Chinese input on MyMemory and AI', async () => {
  let seenLangpair = '';
  const freeTranslator = new Translator({
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      seenLangpair = parsed.searchParams.get('langpair');
      return mockResponse(200, myMemoryPayload('quiet library'));
    }
  });
  const freeOut = await freeTranslator.translate({
    text: '安静的图书馆',
    engine: 'free',
    settings: freeSettings
  });
  assert.equal(seenLangpair, 'zh-CN|en');
  assert.equal(freeOut, 'quiet library');

  let seenPrompt = '';
  const aiTranslator = new Translator({
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      seenPrompt = body.messages[0].content;
      return mockResponse(200, {
        choices: [{ message: { content: 'Inspiration strikes during quiet reading.' } }]
      });
    }
  });
  const aiOut = await aiTranslator.translate({
    text: '灵感总是在安静阅读时出现',
    engine: 'deepseek',
    settings: {
      providers: {
        deepseek: {
          baseURL: 'https://api.deepseek.com',
          apiKey: 'sk-test',
          model: 'deepseek-chat'
        }
      }
    }
  });
  assert.equal(seenPrompt, ZH_TO_EN_SYSTEM_PROMPT);
  assert.equal(aiOut, 'Inspiration strikes during quiet reading.');
});

test('universal multilingual detection and arbitrary target languages', async () => {
  const {
    detectLanguage,
    resolveCaptureTargetLanguage,
    resolveEdgeVoiceForLang
  } = require('../src/main/languages');

  assert.equal(detectLanguage('静かな図書館で本を読む'), 'ja');
  assert.equal(detectLanguage('조용한 도서관에서 책을 읽다'), 'ko');
  assert.equal(detectLanguage('Hola, ¿cómo estás hoy?'), 'es');
  assert.equal(detectLanguage('Bonjour, merci beaucoup pour votre aide'), 'fr');
  assert.equal(detectLanguage('Guten Morgen, ich danke dir sehr'), 'de');
  assert.equal(detectLanguage('Привет, как дела'), 'ru');
  assert.equal(detectLanguage('مرحبا كيف حالك'), 'ar');
  assert.equal(detectLanguage('The quiet library smelled of old paper.'), 'en');

  // Foreign user (English native) selecting Japanese -> translates to English
  assert.deepEqual(
    resolveCaptureTargetLanguage('こんにちは世界', {
      nativeLanguage: 'en',
      composeTargetLanguage: 'es'
    }),
    { sourceLang: 'ja', targetLang: 'en' }
  );

  // Chinese user selecting Spanish -> translates to Chinese
  assert.deepEqual(
    resolveCaptureTargetLanguage('Hola, ¿cómo estás?', {
      nativeLanguage: 'zh-CN',
      composeTargetLanguage: 'en'
    }),
    { sourceLang: 'es', targetLang: 'zh-CN' }
  );

  // Edge neural voice auto-routing per language
  assert.equal(resolveEdgeVoiceForLang('ja', 'en-GB-SoniaNeural'), 'ja-JP-NanamiNeural');
  assert.equal(resolveEdgeVoiceForLang('es', 'en-GB-SoniaNeural'), 'es-ES-ElviraNeural');
  assert.equal(resolveEdgeVoiceForLang('en', 'en-GB-SoniaNeural'), 'en-GB-SoniaNeural');

  // Free engine translates Chinese -> Japanese with zh-CN|ja
  let seenPair = '';
  const freeTranslator = new Translator({
    fetchImpl: async (url) => {
      seenPair = new URL(url).searchParams.get('langpair');
      return mockResponse(200, myMemoryPayload('こんにちは'));
    }
  });
  const jpOut = await freeTranslator.translate({
    text: '你好',
    engine: 'free',
    settings: freeSettings,
    targetLang: 'ja'
  });
  assert.equal(seenPair, 'zh-CN|ja');
  assert.equal(jpOut, 'こんにちは');
});
