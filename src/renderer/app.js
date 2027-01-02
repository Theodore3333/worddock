(() => {
  'use strict';

  const api = window.worddock;

  const DEFAULT_WIDTH = 392;
  const ENGINE_LABELS = {
    free: '免费翻译',
    deepseek: 'DeepSeek',
    openai: 'OpenAI',
    custom: '自定义'
  };
  const ENGINES = [
    {
      id: 'free',
      name: '免费翻译',
      tag: '免配置',
      recommend: false,
      desc: 'MyMemory · 无需密钥，适合短句与日常阅读'
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      tag: '推荐',
      recommend: true,
      desc: 'OpenAI 兼容 · 中文长文表现好，需要 API Key'
    },
    {
      id: 'openai',
      name: 'OpenAI',
      tag: 'AI',
      recommend: false,
      desc: 'GPT 系列 · 支持自定义模型名'
    },
    {
      id: 'custom',
      name: '自定义',
      tag: '兼容接口',
      recommend: false,
      desc: '任意 OpenAI 兼容接口 · 可接本地模型'
    }
  ];

  const TTS_ENGINE_LABELS = {
    edge: '免费神经语音',
    openai: 'OpenAI 兼容 TTS',
    browser: '浏览器语音'
  };
  const TTS_ENGINES = [
    {
      id: 'edge',
      name: '免费神经语音',
      tag: '推荐',
      recommend: true,
      desc: 'Edge 神经语音 · 免配置，美/英音自然人声，断网自动回退'
    },
    {
      id: 'openai',
      name: 'OpenAI 兼容 TTS',
      tag: 'AI',
      recommend: false,
      desc: 'gpt-4o-mini-tts / tts-1 · 可直接复用上方 OpenAI Key'
    },
    {
      id: 'browser',
      name: '浏览器语音',
      tag: '离线',
      recommend: false,
      desc: '优先高质英语语音，完全离线、零网络请求'
    }
  ];
  const DEFAULT_LANGUAGES = [
    { code: 'zh-CN', name: '简体中文', shortLabel: '中文', bcp47: 'zh-CN' },
    { code: 'en', name: 'English', shortLabel: '英语', bcp47: 'en-US' },
    { code: 'ja', name: '日本語', shortLabel: '日语', bcp47: 'ja-JP' },
    { code: 'es', name: 'Español', shortLabel: '西班牙语', bcp47: 'es-ES' },
    { code: 'ko', name: '한국어', shortLabel: '韩语', bcp47: 'ko-KR' },
    { code: 'fr', name: 'Français', shortLabel: '法语', bcp47: 'fr-FR' },
    { code: 'de', name: 'Deutsch', shortLabel: '德语', bcp47: 'de-DE' },
    { code: 'zh-TW', name: '繁體中文', shortLabel: '繁體中文', bcp47: 'zh-TW' },
    { code: 'pt', name: 'Português', shortLabel: '葡萄牙语', bcp47: 'pt-BR' },
    { code: 'ru', name: 'Русский', shortLabel: '俄语', bcp47: 'ru-RU' },
    { code: 'it', name: 'Italiano', shortLabel: '意大利语', bcp47: 'it-IT' },
    { code: 'ar', name: 'العربية', shortLabel: '阿拉伯语', bcp47: 'ar-SA' }
  ];

  const DEFAULT_EDGE_VOICES = [
    { id: 'en-US-EmmaMultilingualNeural', label: 'Emma · 美式女声（推荐）' },
    { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew · 美式男声' },
    { id: 'en-US-AriaNeural', label: 'Aria · 美式女声（自然）' },
    { id: 'en-US-JennyNeural', label: 'Jenny · 美式女声（清晰）' },
    { id: 'en-US-BrianMultilingualNeural', label: 'Brian · 美式男声（沉稳）' },
    { id: 'en-US-GuyNeural', label: 'Guy · 美式男声（新闻）' },
    { id: 'en-GB-SoniaNeural', label: 'Sonia · 英式女声' },
    { id: 'en-GB-RyanNeural', label: 'Ryan · 英式男声' }
  ];
  const DEFAULT_OPENAI_VOICES = [
    { id: 'coral', label: 'Coral · 温暖自然（推荐）' },
    { id: 'nova', label: 'Nova · 明亮清晰' },
    { id: 'alloy', label: 'Alloy · 均衡中性' },
    { id: 'ash', label: 'Ash · 清晰沉稳' },
    { id: 'echo', label: 'Echo · 温和男声' },
    { id: 'sage', label: 'Sage · 冷静知性' },
    { id: 'shimmer', label: 'Shimmer · 轻柔女声' },
    { id: 'onyx', label: 'Onyx · 低沉男声' }
  ];
  const HIGH_QUALITY_BROWSER_VOICES = [
    'Google US English',
    'Google UK English Female',
    'Google UK English Male',
    'Microsoft Aria Online (Natural) - English (United States)',
    'Microsoft Jenny Online (Natural) - English (United States)',
    'Microsoft Guy Online (Natural) - English (United States)',
    'Microsoft Sonia Online (Natural) - English (United Kingdom)',
    'Microsoft Ryan Online (Natural) - English (United Kingdom)'
  ];
  const STANDARD_BROWSER_VOICES = [
    'Ava',
    'Zoe',
    'Allison',
    'Susan',
    'Evan',
    'Nathan',
    'Tom',
    'Alex',
    'Daniel',
    'Serena',
    'Kate',
    'Oliver',
    'Karen',
    'Moira',
    'Tessa',
    'Samantha'
  ];
  const NOVELTY_BROWSER_VOICES = new Set([
    'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos',
    'fred', 'good news', 'jester', 'junior', 'kathy', 'organ', 'ralph',
    'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox', 'grandma',
    'grandpa', 'eddy', 'flo', 'reed', 'rocko', 'sandy', 'shelley'
  ]);
  const TTS_TEST_SAMPLE = 'The quiet library smelled of old paper and distant rain.';

  const state = {
    loaded: false,
    entries: [],
    settings: null,
    meta: null,
    view: 'list',
    query: '',
    filter: 'all',
    freshIds: new Set(),
    listScrollTop: 0
  };

  const appEl = document.getElementById('app');
  const topbarEl = document.getElementById('topbar');
  const viewEl = document.getElementById('view');
  const footerEl = document.getElementById('footer');
  const railEl = document.getElementById('rail');
  const railExpand = document.getElementById('railExpand');
  const railCount = document.getElementById('railCount');
  const resizeHandle = document.getElementById('resizeHandle');
  const widthBadge = document.getElementById('widthBadge');
  const toastEl = document.getElementById('toast');

  let settingsDraft = null;
  let settingsSaveTimer = null;
  let settingsSaveSeq = 0;
  let settingsSession = 0;
  let testSeq = 0;
  let testState = { status: 'idle', engine: 'free', translation: '', error: '' };
  let ttsTestState = { status: 'idle', engine: 'edge', message: '', error: '' };
  let secretShown = {};
  let guideReturnView = 'list';

  let speechSeq = 0;
  let speechTargetId = null;
  let speechStatus = 'idle';
  let activeAudio = null;
  let activeAudioUrl = null;
  let activeUtterance = null;

  let deleteConfirmId = null;
  let deleteConfirmButton = null;
  let deleteConfirmTimer = null;

  let resizeSession = null;
  let pendingResizeFrame = 0;
  let pendingResizeWidth = null;

  let topbarDrag = null;
  let topbarDragFrame = 0;
  const TOPBAR_DRAG_THRESHOLD = 3;

  let toastTimer = null;
  let lastRailCount = null;

  const ICON_PATHS = {
    sliders:
      '<path d="M4 7h7"/><circle cx="14" cy="7" r="2.2"/><path d="M18.2 7H20"/><path d="M4 17h2"/><circle cx="9" cy="17" r="2.2"/><path d="M13.2 17H20"/>',
    panelLeft:
      '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15"/>',
    panelRight:
      '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M14.5 4.5v15"/>',
    chevronsRight:
      '<path d="m6.5 5 7 7-7 7"/><path d="m13.5 5 7 7-7 7"/>',
    chevronsLeft:
      '<path d="m17.5 5-7 7 7 7"/><path d="m10.5 5-7 7 7 7"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    search: '<circle cx="10.6" cy="10.6" r="6.2"/><path d="m15.2 15.2 4.2 4.2"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    star: '<path d="m12 3.6 2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.58 6.9 19.3l.97-5.68L3.75 9.6l5.7-.83L12 3.6Z"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.4"/><path d="M15.5 5.2V5a2 2 0 0 0-2-2H6.2a2 2 0 0 0-2 2v7.3a2 2 0 0 0 2 2h.3"/>',
    trash:
      '<path d="M4.5 7h15"/><path d="M9.2 7V4.8h5.6V7"/><path d="m6.5 7 .9 12.2h9.2L17.5 7"/><path d="M10 11v4.5M14 11v4.5"/>',
    retry:
      '<path d="M20 11a8 8 0 1 1-2.2-5.6"/><path d="M20 4v5.5h-5.5"/>',
    external:
      '<path d="M13 5h6v6"/><path d="m19 5-8.5 8.5"/><path d="M11 6.5H6.8A2.3 2.3 0 0 0 4.5 8.8v8.4A2.3 2.3 0 0 0 6.8 19.5h8.4a2.3 2.3 0 0 0 2.3-2.3V13"/>',
    eye: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeOff:
      '<path d="M3.2 12S6.5 6.2 12 6.2c2.3 0 4.4.9 6 2.2"/><path d="M20.8 12s-3.3 5.8-8.8 5.8c-2.3 0-4.4-.9-6-2.2"/><path d="m4 4 16 16"/><path d="M10.3 10.3a2.4 2.4 0 0 0 3.4 3.4"/>',
    inbox:
      '<path d="M4 13.5 6 5.5h12l2 8"/><path d="M4 13.5h4.2l1.3 2.5h5l1.3-2.5H20v4.2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.2Z"/>',
    volume:
      '<path d="M4 9.2h3.4L11.4 5.6v12.8l-4-3.6H4z"/><path d="M14.6 9.1a4 4 0 0 1 0 5.8"/><path d="M17.2 6.5a7.6 7.6 0 0 1 0 11"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/>'
  };

  function icon(name, size = 17) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function logoMarkup(size = 34) {
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#25503D"/>
      <rect x="2.5" y="2.5" width="35" height="17" rx="9.5" fill="rgba(255,255,255,0.055)"/>
      <rect x="8.5" y="10" width="13" height="3" rx="1.5" fill="#F5EEDD"/>
      <rect x="8.5" y="16" width="9" height="3" rx="1.5" fill="#F5EEDD" opacity=".78"/>
      <rect x="8.5" y="22" width="13" height="3" rx="1.5" fill="#F5EEDD" opacity=".6"/>
      <rect x="25.5" y="7" width="6.2" height="26" rx="3.1" fill="#E5D5B3"/>
      <circle cx="28.6" cy="12" r="1.7" fill="#D87752"/>
    </svg>`;
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function deepClone(value) {
    return value === null || value === undefined
      ? value
      : JSON.parse(JSON.stringify(value));
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function formatTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function dayKeyOf(date) {
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  }

  function dayLabelOf(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '更早';
    const now = new Date();
    const startToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const startDay = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate()
    ).getTime();
    const diffDays = Math.round((startToday - startDay) / 86400000);
    if (diffDays === 0) return '今天';
    if (diffDays === 1) return '昨天';
    if (date.getFullYear() === now.getFullYear()) {
      return `${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function entryTimestamp(entry) {
    return entry.capturedAt || entry.createdAt || new Date().toISOString();
  }

  function isChineseToEnglishText(text) {
    const raw = String(text || '');
    const zh = raw.match(/[\u4e00-\u9fff]/g);
    if (!zh || !zh.length) return false;
    const en = raw.match(/[A-Za-z]/g);
    return zh.length * 3 >= (en ? en.length : 0);
  }

  function isWordText(text) {
    const trimmed = String(text || '').trim();
    if (isChineseToEnglishText(trimmed)) return false;
    return (
      trimmed.length > 0 &&
      trimmed.length <= 32 &&
      !/\s/.test(trimmed)
    );
  }

  function humanError(error) {
    let message =
      error && error.message
        ? error.message
        : String(error || '操作失败');
    message = message.replace(/^Error invoking remote method '[^']+':\s*/i, '');
    message = message.replace(/^Error:\s*/i, '');
    return message.slice(0, 180);
  }

  function reportError(error) {
    console.error(error);
    showToast(humanError(error), { error: true });
  }

  function shortenHomePath(value) {
    if (!value) return '';
    const home = state.meta && state.meta.homeDir;
    if (!home) return value;
    const separator = value.includes('\\') ? '\\' : '/';
    const normalizedHome = home.replace(/[\\/]+$/, '');
    if (value === normalizedHome) return '~';
    if (value.startsWith(normalizedHome + separator)) {
      return `~${value.slice(normalizedHome.length)}`;
    }
    return value;
  }

  function showToast(message, { error = false, duration = 2400 } = {}) {
    if (!state.settings || state.settings.collapsed) return;
    toastEl.textContent = message;
    toastEl.classList.toggle('is-error', error);
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, duration);
  }

  function getEntry(id) {
    return state.entries.find((entry) => entry.id === id) || null;
  }

  function engineLabel(engine) {
    return ENGINE_LABELS[engine] || '翻译';
  }

  function ttsEngineLabel(engine) {
    return TTS_ENGINE_LABELS[engine] || '朗读语音';
  }

  function languagesList() {
    const list = state.meta && state.meta.languages;
    return Array.isArray(list) && list.length ? list : DEFAULT_LANGUAGES;
  }

  function languageInfo(code) {
    const list = languagesList();
    return list.find((l) => l.code === code) || list[1] || DEFAULT_LANGUAGES[1];
  }

  function sameLangFamily(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    return a.startsWith('zh') && b.startsWith('zh');
  }

  function detectClientLanguage(text) {
    const raw = String(text || '').trim();
    if (!raw) return 'en';
    if (/[\u3040-\u309f\u30a0-\u30ff]/.test(raw)) return 'ja';
    if (/[\uac00-\ud7af\u1100-\u11ff]/.test(raw)) return 'ko';
    if (/[\u0600-\u06ff]/.test(raw)) return 'ar';
    if (/[\u0400-\u04ff]/.test(raw)) return 'ru';
    const zh = raw.match(/[\u4e00-\u9fff]/g);
    if (zh && zh.length) {
      const en = raw.match(/[A-Za-z]/g);
      if (zh.length * 3 >= (en ? en.length : 0)) return 'zh-CN';
    }
    return 'en';
  }

  function isEntryNativeSource(entry) {
    const nativeLang = (state.settings && state.settings.nativeLanguage) || 'zh-CN';
    const src = (entry && entry.sourceLang) || detectClientLanguage(entry && entry.text);
    return sameLangFamily(src, nativeLang);
  }

  function edgeVoicesList() {
    const list = state.meta && state.meta.ttsVoices && state.meta.ttsVoices.edge;
    return Array.isArray(list) && list.length ? list : DEFAULT_EDGE_VOICES;
  }

  function openaiVoicesList() {
    const list = state.meta && state.meta.ttsVoices && state.meta.ttsVoices.openai;
    return Array.isArray(list) && list.length ? list : DEFAULT_OPENAI_VOICES;
  }

  function ensureTtsDraft(draft) {
    if (!draft.tts || typeof draft.tts !== 'object') {
      draft.tts = {
        engine: 'edge',
        rate: 1.0,
        edgeVoice: DEFAULT_EDGE_VOICES[0].id,
        openai: {
          baseURL: '',
          apiKey: '',
          model: 'gpt-4o-mini-tts',
          voice: 'coral'
        }
      };
    }
    if (!draft.tts.openai || typeof draft.tts.openai !== 'object') {
      draft.tts.openai = {
        baseURL: '',
        apiKey: '',
        model: 'gpt-4o-mini-tts',
        voice: 'coral'
      };
    }
    return draft.tts;
  }

  function formatRateLabel(rate) {
    const num = Number(rate);
    const safe = Number.isFinite(num) ? num : 1.0;
    return `${safe.toFixed(2).replace(/0$/, '')}x`;
  }

  /* ------------------------------------------------------------------ */
  /* Speech playback                                                     */
  /* ------------------------------------------------------------------ */

  function supportsBrowserSpeech() {
    return Boolean(
      typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof window.SpeechSynthesisUtterance === 'function'
    );
  }

  function pickBrowserEnglishVoice(voices) {
    const english = (Array.isArray(voices) ? voices : []).filter(
      (voice) =>
        voice &&
        typeof voice.lang === 'string' &&
        /^en(?:[-_]|$)/i.test(voice.lang)
    );
    if (!english.length) return null;

    for (const preferred of HIGH_QUALITY_BROWSER_VOICES) {
      const target = preferred.toLowerCase();
      const match = english.find(
        (voice) => voice.name.toLowerCase() === target
      );
      if (match) return match;
    }

    const premium = english.find((voice) =>
      /\((?:Premium|Enhanced|Natural)\)/i.test(voice.name)
    );
    if (premium) return premium;

    const remoteNatural = english.find(
      (voice) =>
        voice.localService === false &&
        !NOVELTY_BROWSER_VOICES.has(
          voice.name.toLowerCase().replace(/\s*\(.*\)$/, '')
        )
    );
    if (remoteNatural) return remoteNatural;

    for (const fallback of STANDARD_BROWSER_VOICES) {
      const target = fallback.toLowerCase();
      const match = english.find(
        (voice) =>
          voice.name.toLowerCase() === target ||
          voice.name.toLowerCase().startsWith(`${target} (`)
      );
      if (match) return match;
    }

    const natural = english.find((voice) => {
      const simple = voice.name.toLowerCase().replace(/\s*\(.*\)$/, '');
      return !NOVELTY_BROWSER_VOICES.has(simple);
    });
    return natural || english[0];
  }

  function base64ToBlobUrl(base64, mimeType = 'audio/mpeg') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  }

  function updateEntrySpeakButtons() {
    if (state.view !== 'list') return;
    viewEl.querySelectorAll('.entry').forEach((card) => {
      const id = card.getAttribute('data-id');
      const button = card.querySelector('[data-action="speak"]');
      if (!button) return;
      const isTarget = Boolean(id && id === speechTargetId);
      const isPlaying = isTarget && speechStatus === 'playing';
      const isLoading = isTarget && speechStatus === 'loading';
      card.classList.toggle('is-speaking', isPlaying || isLoading);
      button.classList.toggle('is-speaking', isPlaying);
      button.classList.toggle('is-loading', isLoading);
      button.setAttribute('aria-pressed', isPlaying || isLoading ? 'true' : 'false');
      if (isPlaying) {
        button.innerHTML = icon('stop', 13);
        button.title = '停止朗读';
        button.setAttribute('aria-label', '停止朗读');
      } else if (isLoading) {
        button.innerHTML = '<span class="spinner" aria-hidden="true"></span>';
        button.title = '正在合成语音…';
        button.setAttribute('aria-label', '取消朗读');
      } else {
        button.innerHTML = icon('volume', 15);
        button.title = '朗读原文';
        button.setAttribute('aria-label', '朗读原文');
      }
    });
  }

  function stopDesktopSpeech({ keepPreviewState = false } = {}) {
    speechSeq += 1;
    const wasPreview = speechTargetId === '__preview__';
    speechTargetId = null;
    speechStatus = 'idle';
    if (activeAudio) {
      try {
        activeAudio.onended = null;
        activeAudio.onerror = null;
        activeAudio.pause();
        activeAudio.src = '';
      } catch {
        /* ignore */
      }
      activeAudio = null;
    }
    if (activeAudioUrl) {
      try {
        URL.revokeObjectURL(activeAudioUrl);
      } catch {
        /* ignore */
      }
      activeAudioUrl = null;
    }
    if (activeUtterance) {
      activeUtterance.onend = null;
      activeUtterance.onerror = null;
      activeUtterance = null;
      if (supportsBrowserSpeech()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          /* ignore */
        }
      }
    }
    updateEntrySpeakButtons();
    if (wasPreview && !keepPreviewState && ttsTestState.status !== 'error') {
      ttsTestState = {
        ...ttsTestState,
        status: 'idle'
      };
      updateTtsTestUi();
    }
  }

  function pickBrowserVoiceForLang(voices, langTag = 'en-US') {
    const list = Array.isArray(voices) ? voices : [];
    const base = String(langTag || 'en-US').toLowerCase().split(/[-_]/)[0];
    if (base === 'en') return pickBrowserEnglishVoice(list);
    const exact = list.find(
      (v) => v && typeof v.lang === 'string' && v.lang.toLowerCase() === String(langTag).toLowerCase()
    );
    if (exact) return exact;
    const sameBase = list.find(
      (v) => v && typeof v.lang === 'string' && v.lang.toLowerCase().startsWith(base)
    );
    return sameBase || pickBrowserEnglishVoice(list);
  }

  function playWithBrowserSpeech(text, rate, seq, onDone, onError, langTag = 'en-US') {
    if (!supportsBrowserSpeech()) {
      onError('当前环境不支持浏览器语音朗读');
      return;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const voice = pickBrowserVoiceForLang(voices, langTag);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = (voice && voice.lang) || langTag || 'en-US';
    utterance.rate = Number.isFinite(Number(rate)) ? Number(rate) : 1.0;
    utterance.pitch = 1;
    if (voice) utterance.voice = voice;

    activeUtterance = utterance;
    speechStatus = 'playing';
    updateEntrySpeakButtons();

    utterance.onend = () => {
      if (seq !== speechSeq) return;
      activeUtterance = null;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onDone) onDone();
    };
    utterance.onerror = () => {
      if (seq !== speechSeq) return;
      activeUtterance = null;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onError) onError('浏览器语音朗读失败');
    };
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      if (seq !== speechSeq) return;
      activeUtterance = null;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onError) onError('浏览器语音朗读失败');
    }
  }

  function playBase64Audio(audioBase64, mimeType, seq, onDone, onError) {
    let url;
    try {
      url = base64ToBlobUrl(audioBase64, mimeType || 'audio/mpeg');
    } catch {
      onError('音频解码失败');
      return;
    }
    const audio = new Audio(url);
    activeAudio = audio;
    activeAudioUrl = url;
    speechStatus = 'playing';
    updateEntrySpeakButtons();

    const cleanup = () => {
      if (activeAudio === audio) activeAudio = null;
      if (activeAudioUrl === url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
        activeAudioUrl = null;
      }
    };

    audio.onended = () => {
      cleanup();
      if (seq !== speechSeq) return;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onDone) onDone();
    };
    audio.onerror = () => {
      cleanup();
      if (seq !== speechSeq) return;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onError) onError('音频播放失败');
    };
    audio.play().catch(() => {
      cleanup();
      if (seq !== speechSeq) return;
      speechTargetId = null;
      speechStatus = 'idle';
      updateEntrySpeakButtons();
      if (onError) onError('音频播放被阻止');
    });
  }

  async function speakEntry(id) {
    const entry = getEntry(id);
    if (!entry || !entry.text) return;

    const nativeSource = isEntryNativeSource(entry);
    const speakText =
      nativeSource && entry.status === 'done' && entry.translation
        ? entry.translation
        : entry.text;
    const speakLang = nativeSource
      ? (entry.targetLang || detectClientLanguage(entry.translation))
      : (entry.sourceLang || detectClientLanguage(entry.text));
    const speakBcp47 = languageInfo(speakLang).bcp47;

    if (nativeSource && (entry.status !== 'done' || !entry.translation)) {
      showToast('译文生成后即可朗读外语发音');
      return;
    }

    if (speechTargetId === id && speechStatus !== 'idle') {
      stopDesktopSpeech();
      return;
    }

    stopDesktopSpeech();
    const seq = ++speechSeq;
    speechTargetId = id;
    speechStatus = 'loading';
    updateEntrySpeakButtons();

    try {
      const result = await api.synthesizeSpeech({ text: speakText, lang: speakLang });
      if (seq !== speechSeq) return;

      if (result && result.ok && result.mode === 'audio' && result.audioBase64) {
        playBase64Audio(
          result.audioBase64,
          result.mimeType,
          seq,
          null,
          () => {
            showToast('音频播放失败，已回退浏览器语音');
            const rate =
              (state.settings && state.settings.tts && state.settings.tts.rate) ||
              1.0;
            speechTargetId = id;
            playWithBrowserSpeech(speakText, rate, seq, null, (err) =>
              showToast(err, { error: true }), result.lang || speakBcp47
            );
          }
        );
        return;
      }

      if (result && result.ok && result.mode === 'browser') {
        playWithBrowserSpeech(speakText, result.rate, seq, null, (err) =>
          showToast(err, { error: true }), result.lang || speakBcp47
        );
        return;
      }

      // Network / upstream error -> fallback smoothly to browser speech
      const fallbackRate =
        (state.settings && state.settings.tts && state.settings.tts.rate) || 1.0;
      showToast(
        `${(result && result.error) || '在线语音暂不可用'}，已回退浏览器语音`
      );
      playWithBrowserSpeech(speakText, fallbackRate, seq, null, (err) =>
        showToast(err, { error: true }), speakBcp47
      );
    } catch {
      if (seq !== speechSeq) return;
      const fallbackRate =
        (state.settings && state.settings.tts && state.settings.tts.rate) || 1.0;
      playWithBrowserSpeech(speakText, fallbackRate, seq, null, (err) =>
        showToast(err, { error: true }), speakBcp47
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Topbar, footer, rail                                                */
  /* ------------------------------------------------------------------ */

  function renderTopbar() {
    if (!state.settings) return;
    const side = state.settings.side === 'left' ? 'left' : 'right';

    if (state.view === 'list') {
      topbarEl.classList.remove('is-subpage');
      topbarEl.innerHTML = `
        <div class="brand">
          <span class="brand-mark">${logoMarkup(34)}</span>
          <span class="brand-text">
            <span class="brand-name">词坞</span>
            <span class="brand-sub">WORDDOCK</span>
          </span>
        </div>
        <div class="topbar-actions">
          <button type="button" class="icon-btn" data-action="toggle-side" title="${side === 'right' ? '停靠到左侧' : '停靠到右侧'}" aria-label="${side === 'right' ? '停靠到左侧' : '停靠到右侧'}">
            ${icon(side === 'right' ? 'panelLeft' : 'panelRight', 17)}
          </button>
          <button type="button" class="icon-btn" data-action="open-settings" title="设置" aria-label="设置">
            ${icon('sliders', 17)}
          </button>
          <button type="button" class="icon-btn" data-action="collapse" title="收起为侧边条" aria-label="收起为侧边条">
            ${icon(side === 'right' ? 'chevronsRight' : 'chevronsLeft', 17)}
          </button>
        </div>
      `;
      return;
    }

    const title = state.view === 'settings' ? '设置' : '安装浏览器扩展';
    topbarEl.classList.add('is-subpage');
    topbarEl.innerHTML = `
      <div class="topbar-heading">
        <button type="button" class="icon-btn back-btn" data-action="back" title="返回" aria-label="返回">
          ${icon('arrowLeft', 18)}
        </button>
        <span class="topbar-title">${title}</span>
      </div>
      <div class="topbar-actions">
        <button type="button" class="icon-btn" data-action="collapse" title="收起为侧边条" aria-label="收起为侧边条">
          ${icon(side === 'right' ? 'chevronsRight' : 'chevronsLeft', 17)}
        </button>
      </div>
    `;
  }

  function renderFooter() {
    const visible = state.view === 'list';
    footerEl.hidden = !visible;
    if (!visible) return;

    const meta = state.meta || {};
    const port = meta.port;
    const bridgeError = meta.bridgeError;
    const off = !port || Boolean(bridgeError);
    const serviceText = port
      ? `本机桥接 :${port}`
      : bridgeError
        ? '本机桥接未启动'
        : '本机桥接启动中';
    const serviceTitle = bridgeError || serviceText;

    footerEl.innerHTML = `
      <div class="service" title="${escapeHtml(serviceTitle)}">
        <span class="service-dot${off ? ' is-off' : ''}" aria-hidden="true"></span>
        <span class="service-text">${escapeHtml(serviceText)}</span>
      </div>
      <button type="button" class="footer-link" data-action="open-guide" title="查看浏览器扩展安装步骤">扩展安装</button>
    `;
  }

  function renderRailCount() {
    const total = state.entries.length;
    railCount.textContent = String(total);
    if (lastRailCount !== null && total > lastRailCount) {
      railCount.classList.remove('is-bumped');
      void railCount.offsetWidth;
      railCount.classList.add('is-bumped');
    }
    lastRailCount = total;
  }

  function applySettings(settings) {
    const previous = state.settings;
    state.settings = settings;
    if (!settings) return;
    document.body.dataset.side = settings.side === 'left' ? 'left' : 'right';
    appEl.classList.toggle('is-collapsed', settings.collapsed === true);
    resizeHandle.setAttribute(
      'aria-valuenow',
      String(Math.round(settings.width || DEFAULT_WIDTH))
    );
    if (settings.collapsed && !toastEl.hidden) {
      clearTimeout(toastTimer);
      toastEl.hidden = true;
    }
    if (
      speechTargetId &&
      speechTargetId !== '__preview__' &&
      !incoming.some((entry) => entry.id === speechTargetId)
    ) {
      stopDesktopSpeech();
    }

    renderRailCount();
    if (previous && previous.side !== settings.side) {
      renderTopbar();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Entry list                                                          */
  /* ------------------------------------------------------------------ */

  function filteredEntries() {
    const query = state.query.trim().toLowerCase();
    let list = state.entries;
    if (state.filter === 'starred') {
      list = list.filter((entry) => entry.starred);
    }
    if (query) {
      list = list.filter((entry) => {
        const haystack = [
          entry.text,
          entry.translation,
          entry.source && entry.source.title,
          entry.source && entry.source.domain
        ]
          .filter(Boolean)
          .join('\n')
          .toLowerCase();
        return haystack.includes(query);
      });
    }
    return list;
  }

  function updateToolbarState() {
    const toolbar = viewEl.querySelector('.list-toolbar');
    if (!toolbar) return;

    const total = state.entries.length;
    const starred = state.entries.filter((entry) => entry.starred).length;
    const row = toolbar.querySelector('.toolbar-row');
    if (row) row.hidden = total === 0;

    const allCount = toolbar.querySelector('[data-count="all"]');
    if (allCount) allCount.textContent = String(total);
    const starredCount = toolbar.querySelector('[data-count="starred"]');
    if (starredCount) starredCount.textContent = String(starred);

    toolbar.querySelectorAll('.chip').forEach((chip) => {
      const active = chip.dataset.filter === state.filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const countEl = toolbar.querySelector('#listCount');
    if (countEl) {
      const filteredCount = filteredEntries().length;
      countEl.textContent =
        state.query || state.filter !== 'all'
          ? `找到 ${filteredCount} 条`
          : `共 ${total} 条`;
    }

    const clearButton = toolbar.querySelector('.search-clear');
    if (clearButton) clearButton.hidden = !state.query;
  }

  function onboardingMarkup() {
    return `
      <div class="list-empty">
        <div class="onboarding">
          <div class="onboarding-mark">${logoMarkup(70)}</div>
          <span class="eyebrow">READ · SELECT · KEEP</span>
          <h1>把英文，收进词坞</h1>
          <p class="lede">在浏览器里选中或复制英文，点一下文字上方的浮框，译文就会落进这个侧边本。</p>
          <ol class="steps">
            <li>
              <span class="step-num">1</span>
              <div><strong>把扩展装进浏览器</strong><span>Chrome / Edge 都可以，只需安装一次。</span></div>
            </li>
            <li>
              <span class="step-num">2</span>
              <div><strong>选中或复制英文</strong><span>文字上方会出现「发送到词坞」浮框。</span></div>
            </li>
            <li>
              <span class="step-num">3</span>
              <div><strong>译文自动落进这里</strong><span>可以搜索、收藏、复制，随时回看。</span></div>
            </li>
          </ol>
          <button type="button" class="primary-btn onboarding-cta" data-action="open-guide">安装浏览器扩展</button>
          <p class="onboarding-foot">已安装？刷新一下文章页，选中英文试试。</p>
        </div>
      </div>
    `;
  }

  function noResultsMarkup() {
    return `
      <div class="list-empty">
        <div class="no-results">
          <span class="no-results-mark">${icon('inbox', 22)}</span>
          <h3>这里还没有这样的词</h3>
          <p>换个关键词，或者清除筛选，看看全部记录。</p>
          <button type="button" class="secondary-btn" data-action="clear-filters">清除筛选</button>
        </div>
      </div>
    `;
  }

  function entryMarkup(entry) {
    const nativeSource = isEntryNativeSource(entry);
    const targetInfo = entry.targetLang ? languageInfo(entry.targetLang) : null;
    const classes = ['entry'];
    if (nativeSource) classes.push('is-zh-to-en');
    if (!nativeSource && isWordText(entry.text)) classes.push('is-word');
    if (entry.status === 'pending') classes.push('is-pending');
    if (entry.status === 'error') classes.push('is-error');
    if (state.freshIds.has(entry.id)) classes.push('is-new');

    const timestamp = entryTimestamp(entry);
    const starred = entry.starred === true;
    const source = entry.source || {};
    const provider = engineLabel(entry.provider);

    let sourceMarkup;
    if (source.url && source.domain) {
      const tooltip = source.title
        ? `打开来源：${source.title} · ${provider}`
        : `打开来源 · ${provider}`;
      sourceMarkup = `
        <button type="button" class="source-link" data-action="source" title="${escapeHtml(tooltip)}">
          <span class="source-name">${escapeHtml(source.domain)}</span>
          ${icon('external', 10)}
        </button>
      `;
    } else {
      const fallbackTag = targetInfo ? `译为${targetInfo.shortLabel}` : '本地';
      sourceMarkup = `<span class="source-plain">${escapeHtml(source.domain || source.title || fallbackTag)}</span>`;
    }

    let translationMarkup;
    if (entry.status === 'done') {
      const transLangAttr = (targetInfo && targetInfo.bcp47) || (nativeSource ? 'en' : 'zh-CN');
      translationMarkup = `<div class="entry-translation" lang="${escapeHtml(transLangAttr)}">${escapeHtml(entry.translation)}</div>`;
    } else if (entry.status === 'pending') {
      translationMarkup = `
        <div class="entry-translation is-pending" aria-label="正在翻译">
          <div class="skeleton-line w-92"></div>
          <div class="skeleton-line w-78"></div>
          <div class="skeleton-line w-54"></div>
          <div class="pending-label"><span class="spinner" aria-hidden="true"></span>正在翻译…</div>
        </div>
      `;
    } else {
      translationMarkup = `<div class="entry-translation is-error-text" lang="zh-CN">翻译失败：${escapeHtml(entry.error || '请重试')}</div>`;
    }

    const isSpeaking = speechTargetId === entry.id && speechStatus === 'playing';
    const isSpeakLoading =
      speechTargetId === entry.id && speechStatus === 'loading';
    if (isSpeaking || isSpeakLoading) classes.push('is-speaking');

    const speakLabel = isSpeaking
      ? '停止朗读'
      : isSpeakLoading
        ? '正在合成语音…'
        : nativeSource
          ? `朗读${targetInfo ? targetInfo.shortLabel : '外语'}`
          : '朗读原文';
    const copyLabel = targetInfo && nativeSource ? `复制${targetInfo.shortLabel}` : '复制译文';

    const speakButton = `<button type="button" class="mini-btn speak-btn${isSpeaking ? ' is-speaking' : ''}${isSpeakLoading ? ' is-loading' : ''}" data-action="speak" title="${escapeHtml(speakLabel)}" aria-label="${escapeHtml(speakLabel)}" aria-pressed="${isSpeaking || isSpeakLoading ? 'true' : 'false'}">${isSpeaking ? icon('stop', 13) : isSpeakLoading ? '<span class="spinner" aria-hidden="true"></span>' : icon('volume', 15)}</button>`;
    const copyButton =
      entry.status === 'done'
        ? `<button type="button" class="mini-btn" data-action="copy" title="${escapeHtml(copyLabel)}" aria-label="${escapeHtml(copyLabel)}">${icon('copy', 15)}</button>`
        : '';
    const retryButton =
      entry.status === 'error'
        ? `<button type="button" class="mini-btn" data-action="retry" title="重新翻译" aria-label="重新翻译">${icon('retry', 15)}</button>`
        : '';
    const deleteButton = `<button type="button" class="mini-btn" data-action="delete" title="删除" aria-label="删除">${icon('trash', 15)}</button>`;

    const origLangAttr = entry.sourceLang ? languageInfo(entry.sourceLang).bcp47 : (nativeSource ? 'zh-CN' : 'en');
    return `
      <article class="${classes.join(' ')}" data-id="${escapeHtml(entry.id)}">
        <div class="entry-head">
          <p class="entry-text" lang="${escapeHtml(origLangAttr)}">${escapeHtml(entry.text)}</p>
          <button type="button" class="mini-btn star-btn${starred ? ' is-on' : ''}" data-action="star" title="${starred ? '取消收藏' : '收藏'}" aria-label="${starred ? '取消收藏' : '收藏'}" aria-pressed="${starred ? 'true' : 'false'}">
            ${icon('star', 16)}
          </button>
        </div>
        ${translationMarkup}
        <div class="entry-foot">
          <div class="entry-meta">
            ${sourceMarkup}
            <span class="meta-dot">·</span>
            <time class="entry-time" datetime="${escapeHtml(timestamp)}">${escapeHtml(formatTime(timestamp))}</time>
          </div>
          <div class="entry-actions">
            ${speakButton}
            ${copyButton}
            ${retryButton}
            ${deleteButton}
          </div>
        </div>
      </article>
    `;
  }

  function renderEntriesInto(container) {
    if (!container) return;

    if (state.entries.length === 0) {
      container.innerHTML = onboardingMarkup();
      state.freshIds.clear();
      return;
    }

    const entries = filteredEntries();
    if (entries.length === 0) {
      container.innerHTML = noResultsMarkup();
      state.freshIds.clear();
      return;
    }

    const groups = [];
    const byKey = new Map();
    for (const entry of entries) {
      const timestamp = entryTimestamp(entry);
      const date = new Date(timestamp);
      const key = Number.isNaN(date.getTime()) ? 'unknown' : dayKeyOf(date);
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          label: Number.isNaN(date.getTime()) ? '更早' : dayLabelOf(timestamp),
          items: []
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(entry);
    }

    let html = '';
    groups.forEach((group, index) => {
      html += `<div class="day-heading${index === 0 ? ' is-first' : ''}">${escapeHtml(group.label)}</div>`;
      for (const entry of group.items) {
        html += entryMarkup(entry);
      }
    });
    container.innerHTML = html;
    state.freshIds.clear();
  }

  function autoResizeQuickInput(input) {
    if (!input) return;
    const maxHeight = 132;
    input.style.height = 'auto';
    const nextHeight = Math.min(input.scrollHeight, maxHeight);
    input.style.height = `${Math.max(36, nextHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }

  function languageSetupBannerMarkup() {
    if (!state.settings || state.settings.languageConfigured) return '';
    const currentNative = state.settings.nativeLanguage || 'zh-CN';
    const quickCodes = ['zh-CN', 'en', 'ja', 'ko', 'es', 'fr', 'de'];
    const pills = quickCodes
      .map((code) => {
        const info = languageInfo(code);
        return `<button type="button" class="lang-pill${code === currentNative ? ' is-active' : ''}" data-action="pick-native-lang" data-lang="${escapeHtml(code)}">${escapeHtml(info.name)}</button>`;
      })
      .join('');
    return `
      <div class="lang-setup-banner" id="langSetupBanner">
        <div class="lang-setup-head">
          <span>选择你的常用语言 · My Language</span>
          <button type="button" class="lang-setup-close" data-action="dismiss-lang-banner" title="稍后在设置中修改" aria-label="关闭">×</button>
        </div>
        <div class="lang-setup-pills">
          ${pills}
          <button type="button" class="lang-pill is-more" data-action="open-settings">更多…</button>
        </div>
      </div>
    `;
  }

  function targetLangOptionsMarkup(selectedCode) {
    return languagesList()
      .map((lang) => {
        const label =
          lang.name === lang.shortLabel
            ? lang.name
            : `${lang.name} · ${lang.shortLabel}`;
        return `<option value="${escapeHtml(lang.code)}"${lang.code === selectedCode ? ' selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('');
  }

  function renderListView() {
    const composeTarget =
      (state.settings && state.settings.composeTargetLanguage) || 'en';
    viewEl.innerHTML = `
      <div class="list-view">
        <div class="list-toolbar">
          ${languageSetupBannerMarkup()}
          <div class="search-wrap">
            <span class="search-icon" aria-hidden="true">${icon('search', 15)}</span>
            <input id="searchInput" class="search-input" type="search" placeholder="搜索历史原文、译文或来源" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="搜索单词本">
            <button type="button" class="search-clear" data-action="clear-search" title="清除搜索" aria-label="清除搜索" hidden>${icon('close', 13)}</button>
          </div>
          <form id="quickTranslateForm" class="quick-translate-form" autocomplete="off">
            <textarea id="quickTranslateInput" class="quick-translate-input" rows="1" placeholder="输入或粘贴任意语言，一键翻译为目标语言…" autocomplete="off" spellcheck="false" aria-label="输入任意语言翻译"></textarea>
            <div class="quick-translate-controls">
              <label class="quick-lang-wrap" for="quickTargetLang" title="选择翻译目标语言">
                <span class="quick-lang-arrow" aria-hidden="true">→</span>
                <select id="quickTargetLang" class="quick-lang-select" aria-label="目标语言">
                  ${targetLangOptionsMarkup(composeTarget)}
                </select>
              </label>
              <button type="submit" id="quickTranslateBtn" class="quick-translate-btn">翻译</button>
            </div>
          </form>
          <div class="toolbar-row" hidden>
            <div class="chips" role="group" aria-label="筛选">
              <button type="button" class="chip is-active" data-action="filter" data-filter="all" aria-pressed="true">全部 <span class="chip-count" data-count="all">0</span></button>
              <button type="button" class="chip" data-action="filter" data-filter="starred" aria-pressed="false">收藏 <span class="chip-count" data-count="starred">0</span></button>
            </div>
            <span class="list-count" id="listCount"></span>
          </div>
        </div>
        <div class="list-scroll" id="listScroll" tabindex="-1"></div>
      </div>
    `;

    const searchInput = viewEl.querySelector('#searchInput');
    if (searchInput) searchInput.value = state.query;
    const quickInput = viewEl.querySelector('#quickTranslateInput');
    if (quickInput) autoResizeQuickInput(quickInput);
    const scroller = viewEl.querySelector('#listScroll');
    renderEntriesInto(scroller);
    updateToolbarState();
    if (scroller) scroller.scrollTop = state.listScrollTop;
  }

  function captureEntryFocus() {
    const active = document.activeElement;
    if (!active || !viewEl.contains(active)) return null;
    const card = active.closest ? active.closest('.entry') : null;
    if (!card) return null;
    const action = active.getAttribute('data-action');
    if (!action) return null;
    return { id: card.getAttribute('data-id'), action };
  }

  function restoreEntryFocus(info) {
    if (!info) return;
    const cards = viewEl.querySelectorAll('.entry');
    const card = Array.from(cards).find(
      (item) => item.getAttribute('data-id') === info.id
    );
    if (!card) return;
    const button = card.querySelector(`[data-action="${info.action}"]`);
    if (button) button.focus({ preventScroll: true });
  }

  function refreshEntriesArea({
    preserveScroll = true,
    preserveFocus = true
  } = {}) {
    if (state.view !== 'list') return;
    const scroller = viewEl.querySelector('.list-scroll');
    if (!scroller) return;
    const scrollTop = preserveScroll ? scroller.scrollTop : 0;
    const focusInfo = preserveFocus ? captureEntryFocus() : null;

    renderEntriesInto(scroller);
    updateToolbarState();
    scroller.scrollTop = scrollTop;
    state.listScrollTop = scroller.scrollTop;
    restoreEntryFocus(focusInfo);
  }

  function rememberListScroll() {
    if (state.view !== 'list') return;
    const scroller = viewEl.querySelector('.list-scroll');
    if (scroller) state.listScrollTop = scroller.scrollTop;
  }

  function resetListFilters() {
    state.query = '';
    state.filter = 'all';
    state.listScrollTop = 0;
    const input = viewEl.querySelector('#searchInput');
    if (input) input.value = '';
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  function engineOptionsMarkup(activeEngine) {
    return ENGINES.map(
      (engine) => `
        <label class="engine-option${engine.id === activeEngine ? ' is-active' : ''}">
          <input type="radio" name="engine" value="${engine.id}"${engine.id === activeEngine ? ' checked' : ''}>
          <span class="radio-dot" aria-hidden="true"></span>
          <span class="engine-body">
            <span class="engine-line">
              <span class="engine-name">${engine.name}</span>
              ${engine.tag ? `<span class="engine-tag${engine.recommend ? ' is-recommend' : ''}">${engine.tag}</span>` : ''}
            </span>
            <span class="engine-desc">${engine.desc}</span>
          </span>
        </label>
      `
    ).join('');
  }

  function engineFieldsMarkup(draft) {
    if (draft.engine === 'free') {
      return `
        <div class="field">
          <label class="field-label" for="mymemoryEmail">MyMemory 邮箱（可选）</label>
          <input id="mymemoryEmail" class="text-input" type="email" data-field="mymemoryEmail" placeholder="name@example.com" autocomplete="off" spellcheck="false" value="${escapeHtml(draft.mymemoryEmail || '')}">
          <span class="hint">免费通道无需配置，每天约 5000 字符。填写邮箱可申请更高额度；长段落建议换用 AI。</span>
        </div>
      `;
    }

    const engine = draft.engine;
    const config = (draft.providers && draft.providers[engine]) || {};
    const label = ENGINE_LABELS[engine] || 'AI';
    const placeholders = {
      deepseek: {
        base: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        key: 'sk-...'
      },
      openai: {
        base: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        key: 'sk-...'
      },
      custom: {
        base: 'https://your-endpoint/v1',
        model: 'model-name',
        key: '可留空'
      }
    }[engine] || { base: '', model: '', key: '' };

    const keyType = secretShown[engine] ? 'text' : 'password';
    const eyeTitle = secretShown[engine] ? '隐藏' : '显示';
    const keyId = `apiKey-${engine}`;
    const hints = {
      deepseek:
        '接口需兼容 OpenAI Chat Completions，密钥只保存在本机。',
      openai:
        '接口需兼容 OpenAI Chat Completions，密钥只保存在本机。',
      custom:
        '可接本地模型（如 Ollama）。Base URL 示例：http://localhost:11434/v1；本地服务可留空 API Key。'
    };
    const keyLinks = {
      deepseek:
        '<button type="button" class="text-link" data-action="open-url" data-url="https://platform.deepseek.com/api_keys">获取 API Key</button>',
      openai:
        '<button type="button" class="text-link" data-action="open-url" data-url="https://platform.openai.com/api-keys">获取 API Key</button>',
      custom: ''
    };

    return `
      <div class="field">
        <label class="field-label" for="baseURL-${engine}">Base URL</label>
        <input id="baseURL-${engine}" class="text-input" type="text" inputmode="url" data-provider="${engine}" data-prop="baseURL" placeholder="${placeholders.base}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(config.baseURL || '')}">
      </div>
      <div class="field">
        <label class="field-label" for="${keyId}">API Key</label>
        <div class="input-wrap">
          <input id="${keyId}" class="text-input has-action" type="${keyType}" data-provider="${engine}" data-prop="apiKey" placeholder="${placeholders.key}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(config.apiKey || '')}">
          <button type="button" class="input-action" data-action="toggle-secret" data-target="${keyId}" title="${eyeTitle}" aria-label="${eyeTitle}">${icon(secretShown[engine] ? 'eyeOff' : 'eye', 15)}</button>
        </div>
      </div>
      <div class="field">
        <label class="field-label" for="model-${engine}">模型名</label>
        <input id="model-${engine}" class="text-input" type="text" data-provider="${engine}" data-prop="model" placeholder="${placeholders.model}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(config.model || '')}">
      </div>
      <p class="hint">${hints[engine]} ${keyLinks[engine]}</p>
    `;
  }

  function ttsOptionsMarkup(activeEngine) {
    return TTS_ENGINES.map(
      (engine) => `
        <label class="engine-option${engine.id === activeEngine ? ' is-active' : ''}">
          <input type="radio" name="ttsEngine" value="${engine.id}"${engine.id === activeEngine ? ' checked' : ''}>
          <span class="radio-dot" aria-hidden="true"></span>
          <span class="engine-body">
            <span class="engine-line">
              <span class="engine-name">${engine.name}</span>
              ${engine.tag ? `<span class="engine-tag${engine.recommend ? ' is-recommend' : ''}">${engine.tag}</span>` : ''}
            </span>
            <span class="engine-desc">${engine.desc}</span>
          </span>
        </label>
      `
    ).join('');
  }

  function ttsRateFieldMarkup(rate) {
    const safeRate = Number.isFinite(Number(rate)) ? Number(rate) : 1.0;
    return `
      <div class="field">
        <div class="field-row">
          <label class="field-label" for="ttsRate">朗读语速</label>
          <span class="range-value" id="ttsRateValue">${escapeHtml(formatRateLabel(safeRate))}</span>
        </div>
        <div class="range-row">
          <span class="range-edge">慢</span>
          <input id="ttsRate" class="range-input" type="range" min="0.6" max="1.6" step="0.05" data-tts-field="rate" value="${escapeHtml(String(safeRate))}">
          <span class="range-edge">快</span>
        </div>
      </div>
    `;
  }

  function ttsFieldsMarkup(draft) {
    const tts = ensureTtsDraft(draft);

    if (tts.engine === 'edge') {
      const voices = edgeVoicesList();
      const hasCurrent = voices.some((item) => item.id === tts.edgeVoice);
      const options = hasCurrent
        ? voices
        : [{ id: tts.edgeVoice, label: tts.edgeVoice }, ...voices];
      return `
        <div class="field">
          <label class="field-label" for="ttsEdgeVoice">英语音色</label>
          <select id="ttsEdgeVoice" class="text-input select-input" data-tts-field="edgeVoice">
            ${options
              .map(
                (voice) =>
                  `<option value="${escapeHtml(voice.id)}"${voice.id === tts.edgeVoice ? ' selected' : ''}>${escapeHtml(voice.label)}</option>`
              )
              .join('')}
          </select>
        </div>
        ${ttsRateFieldMarkup(tts.rate)}
        <p class="hint">使用微软 Edge 免费神经网络人声，无需配置密钥；相同句子会自动缓存，断网时自动回退到浏览器语音。</p>
      `;
    }

    if (tts.engine === 'openai') {
      const openai = tts.openai || {};
      const voices = openaiVoicesList();
      const currentVoice = openai.voice || 'coral';
      const hasCurrent = voices.some((item) => item.id === currentVoice);
      const options = hasCurrent
        ? voices
        : [{ id: currentVoice, label: currentVoice }, ...voices];
      const keyShown = Boolean(secretShown['tts-openai']);
      const keyId = 'ttsOpenaiApiKey';
      return `
        <div class="field">
          <label class="field-label" for="ttsOpenaiVoice">音色</label>
          <select id="ttsOpenaiVoice" class="text-input select-input" data-tts-openai="voice">
            ${options
              .map(
                (voice) =>
                  `<option value="${escapeHtml(voice.id)}"${voice.id === currentVoice ? ' selected' : ''}>${escapeHtml(voice.label)}</option>`
              )
              .join('')}
          </select>
        </div>
        ${ttsRateFieldMarkup(tts.rate)}
        <div class="field">
          <label class="field-label" for="ttsOpenaiModel">模型名</label>
          <input id="ttsOpenaiModel" class="text-input" type="text" data-tts-openai="model" placeholder="gpt-4o-mini-tts" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(openai.model || 'gpt-4o-mini-tts')}">
        </div>
        <div class="field">
          <label class="field-label" for="ttsOpenaiBaseURL">Base URL（可选）</label>
          <input id="ttsOpenaiBaseURL" class="text-input" type="text" inputmode="url" data-tts-openai="baseURL" placeholder="留空则复用上方 OpenAI 翻译地址" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(openai.baseURL || '')}">
        </div>
        <div class="field">
          <label class="field-label" for="${keyId}">API Key（可选）</label>
          <div class="input-wrap">
            <input id="${keyId}" class="text-input has-action" type="${keyShown ? 'text' : 'password'}" data-tts-openai="apiKey" data-secret-key="tts-openai" placeholder="留空则复用上方 OpenAI API Key" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(openai.apiKey || '')}">
            <button type="button" class="input-action" data-action="toggle-secret" data-target="${keyId}" title="${keyShown ? '隐藏' : '显示'}" aria-label="${keyShown ? '隐藏' : '显示'}">${icon(keyShown ? 'eyeOff' : 'eye', 15)}</button>
          </div>
        </div>
        <p class="hint">调用 OpenAI 兼容的 <code>/audio/speech</code> 接口（支持 gpt-4o-mini-tts、tts-1 或本地 Kokoro-FastAPI）。</p>
      `;
    }

    return `
      ${ttsRateFieldMarkup(tts.rate)}
      <p class="hint">仅使用浏览器与系统内置语音，完全离线。词坞会自动优先选择 Chrome Google 英语语音或 macOS 增强/优质音色，避开机械感搞怪音色。</p>
    `;
  }

  function renderSettingsView() {
    const meta = state.meta || {};
    const extensionDir = meta.extensionDir;
    viewEl.innerHTML = `
      <div class="pane settings-pane" id="settingsPane">
        <section class="section">
          <div class="section-heading">
            <span class="section-title">语言设置 · Languages</span>
            <span id="saveStatus" class="save-status"><span class="save-dot"></span><span id="saveStatusText">已保存</span></span>
          </div>
          <div class="form-card">
            <div class="field">
              <label class="field-label" for="nativeLanguageSelect">我的常用语言 / My Language</label>
              <select id="nativeLanguageSelect" class="text-input select-input" data-field="nativeLanguage">
                ${targetLangOptionsMarkup(settingsDraft.nativeLanguage || 'zh-CN')}
              </select>
              <span class="hint">划选或抓取其他国家文字时，将自动翻译成此语言，并朗读原外语发音。</span>
            </div>
            <div class="field">
              <label class="field-label" for="composeTargetSelect">输入框默认译为 / Compose Target</label>
              <select id="composeTargetSelect" class="text-input select-input" data-field="composeTargetLanguage">
                ${targetLangOptionsMarkup(settingsDraft.composeTargetLanguage || 'en')}
              </select>
              <span class="hint">在输入框输入任意语言时默认翻译为此语言（默认英语，随时可在输入框旁切换）。</span>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-heading">
            <span class="section-title">翻译引擎</span>
          </div>
          <div class="engine-options" id="engineOptions"></div>
          <div class="form-card" id="engineFields"></div>
          <div class="test-row">
            <button type="button" class="secondary-btn" data-action="test-translation">测试翻译</button>
            <span class="test-hint">用一句话验证当前引擎</span>
          </div>
          <div id="testPanel"></div>
        </section>

        <section class="section">
          <div class="section-heading"><span class="section-title">朗读语音</span></div>
          <div class="engine-options" id="ttsOptions"></div>
          <div class="form-card" id="ttsFields"></div>
          <div class="test-row">
            <button type="button" class="secondary-btn" data-action="test-tts">试听语音</button>
            <span class="test-hint">播放一句英文，检查音色与语速</span>
          </div>
          <div id="ttsTestPanel"></div>
        </section>

        <section class="section">
          <div class="section-heading"><span class="section-title">浏览器扩展</span></div>
          <div class="panel-card">
            <p class="section-desc">安装扩展后，在网页里选中或复制英文，会出现「发送到词坞」浮框，点击即可翻译并入本。</p>
            <div class="button-row">
              <button type="button" class="secondary-btn" data-action="open-guide">安装引导</button>
              <button type="button" class="secondary-btn" data-action="open-extension-folder"${extensionDir ? '' : ' disabled'}>打开扩展文件夹</button>
              <button type="button" class="secondary-btn" data-action="copy-extension-path"${extensionDir ? '' : ' disabled'}>复制路径</button>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-heading"><span class="section-title">数据</span></div>
          <div class="panel-card">
            <p class="section-desc">单词本保存在本机，不会上传到词坞服务器。</p>
            <div class="data-path" id="dataPath"></div>
            <div class="button-row">
              <button type="button" class="secondary-btn" data-action="open-data-folder">打开数据文件夹</button>
            </div>
          </div>
        </section>

        <section class="section">
          <div class="section-heading"><span class="section-title">关于</span></div>
          <div class="panel-card">
            <div class="about-line">
              <strong>词坞 WordDock</strong>
              <span id="aboutVersion"></span>
            </div>
            <p class="section-desc">把英文，收进侧边本。选中即译，吸附在屏幕边缘，读到哪里，记到哪里。</p>
          </div>
        </section>

        <div class="danger-zone">
          <div class="danger-text">
            <strong>退出词坞</strong>
            <span>退出后将暂停接收浏览器划词。</span>
          </div>
          <button type="button" class="danger-btn" data-action="quit">退出</button>
        </div>
      </div>
    `;

    const engineOptions = viewEl.querySelector('#engineOptions');
    if (engineOptions) engineOptions.innerHTML = engineOptionsMarkup(settingsDraft.engine);
    const engineFields = viewEl.querySelector('#engineFields');
    if (engineFields) engineFields.innerHTML = engineFieldsMarkup(settingsDraft);

    const ttsDraft = ensureTtsDraft(settingsDraft);
    const ttsOptions = viewEl.querySelector('#ttsOptions');
    if (ttsOptions) ttsOptions.innerHTML = ttsOptionsMarkup(ttsDraft.engine);
    const ttsFields = viewEl.querySelector('#ttsFields');
    if (ttsFields) ttsFields.innerHTML = ttsFieldsMarkup(settingsDraft);

    const dataPath = viewEl.querySelector('#dataPath');
    if (dataPath) {
      dataPath.textContent = meta.dataDir || '未知数据目录';
      dataPath.title = meta.dataDir || '';
    }
    const aboutVersion = viewEl.querySelector('#aboutVersion');
    if (aboutVersion) aboutVersion.textContent = `v${meta.version || '1.0.0'}`;

    setSaveStatus('saved', '已保存');
    updateTestUi();
    updateTtsTestUi();
  }

  function refreshEngineSection() {
    viewEl.querySelectorAll('#engineOptions .engine-option').forEach((option) => {
      const input = option.querySelector('input[name="engine"]');
      const active = Boolean(input && input.value === settingsDraft.engine);
      option.classList.toggle('is-active', active);
      if (input) input.checked = active;
    });
    const engineFields = viewEl.querySelector('#engineFields');
    if (engineFields) engineFields.innerHTML = engineFieldsMarkup(settingsDraft);
  }

  function refreshTtsSection() {
    const ttsDraft = ensureTtsDraft(settingsDraft);
    viewEl.querySelectorAll('#ttsOptions .engine-option').forEach((option) => {
      const input = option.querySelector('input[name="ttsEngine"]');
      const active = Boolean(input && input.value === ttsDraft.engine);
      option.classList.toggle('is-active', active);
      if (input) input.checked = active;
    });
    const ttsFields = viewEl.querySelector('#ttsFields');
    if (ttsFields) ttsFields.innerHTML = ttsFieldsMarkup(settingsDraft);
  }

  function setSaveStatus(kind, text) {
    const statusEl = viewEl.querySelector('#saveStatus');
    if (!statusEl) return;
    statusEl.classList.toggle('is-saving', kind === 'saving');
    statusEl.classList.toggle('is-error', kind === 'error');
    const textEl = statusEl.querySelector('#saveStatusText');
    if (textEl) textEl.textContent = text;
  }

  function readFieldInput(input) {
    if (!settingsDraft || !input) return;
    const field = input.dataset.field;
    const provider = input.dataset.provider;
    const prop = input.dataset.prop;
    const ttsField = input.dataset.ttsField;
    const ttsOpenai = input.dataset.ttsOpenai;

    if (field === 'mymemoryEmail') {
      settingsDraft.mymemoryEmail = input.value;
      return;
    }
    if (field === 'nativeLanguage') {
      settingsDraft.nativeLanguage = input.value;
      settingsDraft.languageConfigured = true;
      return;
    }
    if (field === 'composeTargetLanguage') {
      settingsDraft.composeTargetLanguage = input.value;
      return;
    }
    if (provider && prop) {
      if (!settingsDraft.providers[provider]) {
        settingsDraft.providers[provider] = {};
      }
      settingsDraft.providers[provider][prop] = input.value;
      return;
    }
    if (ttsField) {
      const tts = ensureTtsDraft(settingsDraft);
      if (ttsField === 'rate') {
        tts.rate = Number(input.value);
        const rateLabel = viewEl.querySelector('#ttsRateValue');
        if (rateLabel) rateLabel.textContent = formatRateLabel(tts.rate);
      } else {
        tts[ttsField] = input.value;
      }
      return;
    }
    if (ttsOpenai) {
      const tts = ensureTtsDraft(settingsDraft);
      tts.openai[ttsOpenai] = input.value;
    }
  }

  function syncDraftFromForm() {
    if (!settingsDraft) return;
    viewEl
      .querySelectorAll('[data-field], [data-prop], [data-tts-field], [data-tts-openai]')
      .forEach((input) => readFieldInput(input));
  }

  function settingsPayload() {
    return {
      engine: settingsDraft.engine,
      providers: settingsDraft.providers,
      mymemoryEmail: settingsDraft.mymemoryEmail,
      tts: ensureTtsDraft(settingsDraft)
    };
  }

  function flushSettingsSave() {
    if (settingsSaveTimer) {
      clearTimeout(settingsSaveTimer);
      settingsSaveTimer = null;
    }
    if (!settingsDraft || !state.view) return;
    syncDraftFromForm();
    const session = settingsSession;
    const seq = ++settingsSaveSeq;
    setSaveStatus('saving', '保存中…');
    api
      .updateSettings(settingsPayload())
      .then(() => {
        if (session !== settingsSession || seq !== settingsSaveSeq) return;
        setSaveStatus('saved', '已保存');
      })
      .catch((error) => {
        if (session !== settingsSession || seq !== settingsSaveSeq) return;
        setSaveStatus('error', '保存失败');
        reportError(error);
      });
  }

  function scheduleSettingsSave() {
    if (!settingsDraft) return;
    // Invalidate any in-flight save response so it cannot briefly display
    // "已保存" while newer keystrokes still await their debounce.
    settingsSaveSeq += 1;
    setSaveStatus('saving', '保存中…');
    if (settingsSaveTimer) clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => {
      settingsSaveTimer = null;
      flushSettingsSave();
    }, 650);
  }

  function invalidateTest() {
    if (testState.status === 'idle') return;
    testSeq += 1;
    testState = {
      status: 'idle',
      engine: settingsDraft ? settingsDraft.engine : 'free',
      translation: '',
      error: ''
    };
    updateTestUi();
  }

  function testPanelMarkup() {
    if (testState.status === 'idle') return '';
    const label = engineLabel(testState.engine);

    if (testState.status === 'loading') {
      return `
        <div class="test-result">
          <div class="test-result-head">
            <span class="eyebrow">TESTING</span>
            <span class="test-engine">${escapeHtml(label)}</span>
          </div>
          <div class="skeleton-line w-92"></div>
          <div class="skeleton-line w-78"></div>
          <div class="pending-label"><span class="spinner" aria-hidden="true"></span>正在测试当前引擎…</div>
        </div>
      `;
    }

    if (testState.status === 'error') {
      return `
        <div class="test-result is-error">
          <div class="test-result-head">
            <span class="eyebrow">TEST FAILED</span>
            <span class="test-engine">${escapeHtml(label)}</span>
          </div>
          <p class="test-error">${escapeHtml(testState.error || '测试失败，请检查设置')}</p>
        </div>
      `;
    }

    return `
      <div class="test-result">
        <div class="test-result-head">
          <span class="eyebrow">TEST RESULT</span>
          <span class="test-engine">${escapeHtml(label)}</span>
        </div>
        <p class="test-original" lang="en">The quiet library smelled of old paper.</p>
        <p class="test-translation" lang="zh-CN">${escapeHtml(testState.translation)}</p>
      </div>
    `;
  }

  function updateTestUi() {
    const panel = viewEl.querySelector('#testPanel');
    if (panel) panel.innerHTML = testPanelMarkup();
    const button = viewEl.querySelector('[data-action="test-translation"]');
    if (button) {
      const loading = testState.status === 'loading';
      button.disabled = loading;
      button.textContent = loading ? '测试中…' : '测试翻译';
    }
  }

  function invalidateTtsTest() {
    if (speechTargetId === '__preview__') {
      stopDesktopSpeech();
    }
    if (ttsTestState.status === 'idle') return;
    ttsTestState = {
      status: 'idle',
      engine: settingsDraft ? ensureTtsDraft(settingsDraft).engine : 'edge',
      message: '',
      error: ''
    };
    updateTtsTestUi();
  }

  function ttsTestPanelMarkup() {
    if (ttsTestState.status === 'idle') return '';
    const label = ttsEngineLabel(ttsTestState.engine);

    if (ttsTestState.status === 'loading') {
      return `
        <div class="test-result">
          <div class="test-result-head">
            <span class="eyebrow">SYNTHESIZING</span>
            <span class="test-engine">${escapeHtml(label)}</span>
          </div>
          <div class="pending-label"><span class="spinner" aria-hidden="true"></span>正在合成试听语音…</div>
        </div>
      `;
    }

    if (ttsTestState.status === 'error') {
      return `
        <div class="test-result is-error">
          <div class="test-result-head">
            <span class="eyebrow">TTS FAILED</span>
            <span class="test-engine">${escapeHtml(label)}</span>
          </div>
          <p class="test-error">${escapeHtml(ttsTestState.error || '试听失败，请检查设置')}</p>
        </div>
      `;
    }

    return `
      <div class="test-result">
        <div class="test-result-head">
          <span class="eyebrow">${ttsTestState.status === 'playing' ? 'PLAYING' : 'READY'}</span>
          <span class="test-engine">${escapeHtml(ttsTestState.message || label)}</span>
        </div>
        <p class="test-original" lang="en">${escapeHtml(TTS_TEST_SAMPLE)}</p>
      </div>
    `;
  }

  function updateTtsTestUi() {
    const panel = viewEl.querySelector('#ttsTestPanel');
    if (panel) panel.innerHTML = ttsTestPanelMarkup();
    const button = viewEl.querySelector('[data-action="test-tts"]');
    if (button) {
      const loading = ttsTestState.status === 'loading';
      const playing = ttsTestState.status === 'playing';
      button.disabled = loading;
      button.textContent = loading
        ? '合成中…'
        : playing
          ? '停止试听'
          : '试听语音';
    }
  }

  async function runTestTts() {
    if (!settingsDraft) return;
    if (speechTargetId === '__preview__' && speechStatus !== 'idle') {
      stopDesktopSpeech();
      return;
    }

    syncDraftFromForm();
    flushSettingsSave();
    stopDesktopSpeech({ keepPreviewState: true });

    const tts = ensureTtsDraft(settingsDraft);
    const seq = ++speechSeq;
    const session = settingsSession;
    speechTargetId = '__preview__';
    speechStatus = 'loading';
    ttsTestState = {
      status: 'loading',
      engine: tts.engine,
      message: '',
      error: ''
    };
    updateTtsTestUi();

    try {
      const result = await api.synthesizeSpeech({
        text: TTS_TEST_SAMPLE,
        patch: settingsPayload()
      });
      if (state.view !== 'settings' || session !== settingsSession || seq !== speechSeq) {
        return;
      }

      if (!result || !result.ok) {
        speechTargetId = null;
        speechStatus = 'idle';
        ttsTestState = {
          status: 'error',
          engine: tts.engine,
          message: '',
          error: (result && result.error) || '试听失败，请检查设置'
        };
        updateTtsTestUi();
        return;
      }

      const engineName = ttsEngineLabel(result.provider || tts.engine);
      const detail = result.voice ? `${engineName} · ${result.voice}` : engineName;

      if (result.mode === 'browser') {
        ttsTestState = {
          status: 'playing',
          engine: tts.engine,
          message: detail,
          error: ''
        };
        updateTtsTestUi();
        playWithBrowserSpeech(
          TTS_TEST_SAMPLE,
          result.rate,
          seq,
          () => {
            if (state.view !== 'settings' || session !== settingsSession) return;
            ttsTestState = { status: 'done', engine: tts.engine, message: detail, error: '' };
            updateTtsTestUi();
          },
          (err) => {
            if (state.view !== 'settings' || session !== settingsSession) return;
            ttsTestState = { status: 'error', engine: tts.engine, message: '', error: err };
            updateTtsTestUi();
          }
        );
        return;
      }

      ttsTestState = {
        status: 'playing',
        engine: tts.engine,
        message: detail,
        error: ''
      };
      updateTtsTestUi();
      playBase64Audio(
        result.audioBase64,
        result.mimeType,
        seq,
        () => {
          if (state.view !== 'settings' || session !== settingsSession) return;
          ttsTestState = { status: 'done', engine: tts.engine, message: detail, error: '' };
          updateTtsTestUi();
        },
        (err) => {
          if (state.view !== 'settings' || session !== settingsSession) return;
          ttsTestState = { status: 'error', engine: tts.engine, message: '', error: err };
          updateTtsTestUi();
        }
      );
    } catch (error) {
      if (state.view !== 'settings' || session !== settingsSession || seq !== speechSeq) {
        return;
      }
      speechTargetId = null;
      speechStatus = 'idle';
      ttsTestState = {
        status: 'error',
        engine: tts.engine,
        message: '',
        error: humanError(error)
      };
      updateTtsTestUi();
    }
  }

  function runTestTranslation() {
    if (!settingsDraft) return;
    syncDraftFromForm();
    flushSettingsSave();
    testSeq += 1;
    const seq = testSeq;
    const session = settingsSession;
    testState = {
      status: 'loading',
      engine: settingsDraft.engine,
      translation: '',
      error: ''
    };
    updateTestUi();
    api
      .testTranslation(settingsPayload())
      .then((result) => {
        if (
          state.view !== 'settings' ||
          session !== settingsSession ||
          seq !== testSeq
        ) {
          return;
        }
        if (result && result.ok) {
          testState = {
            status: 'done',
            engine: result.engine || settingsDraft.engine,
            translation: result.translation || '',
            error: ''
          };
        } else {
          testState = {
            status: 'error',
            engine: (result && result.engine) || settingsDraft.engine,
            translation: '',
            error: (result && result.error) || '测试失败，请检查设置'
          };
        }
        updateTestUi();
      })
      .catch((error) => {
        if (
          state.view !== 'settings' ||
          session !== settingsSession ||
          seq !== testSeq
        ) {
          return;
        }
        testState = {
          status: 'error',
          engine: settingsDraft.engine,
          translation: '',
          error: humanError(error)
        };
        updateTestUi();
      });
  }

  /* ------------------------------------------------------------------ */
  /* Guide                                                               */
  /* ------------------------------------------------------------------ */

  function renderGuideView() {
    const meta = state.meta || {};
    const extensionDir = meta.extensionDir;
    const hasChrome = Boolean(meta.chromeInstalled);
    const chooseHint =
      meta.platform === 'darwin'
        ? '在 Chrome 的「选择文件夹」窗口按 ⌘⇧G，粘贴路径后回车；也可以从打开的文件夹直接拖入。'
        : meta.platform === 'win32'
          ? '在「选择文件夹」窗口的地址栏粘贴路径后回车；也可以从打开的文件夹直接拖入。'
          : '在「选择文件夹」窗口粘贴路径；也可以从打开的文件夹直接拖入。';

    viewEl.innerHTML = `
      <div class="pane guide-pane">
        <div class="guide-hero">
          <span class="eyebrow">BROWSER EXTENSION</span>
          <h2>把浮框装进浏览器</h2>
          <p>面板已经贴在屏幕边上了。再花一分钟装好扩展，选中或复制英文时就会出现「发送到词坞」的小浮框。</p>
        </div>

        <ol class="guide-steps">
          <li class="guide-step">
            <span class="step-num">1</span>
            <div class="guide-step-body">
              <strong>打开扩展管理页</strong>
              <p>在 Chrome 地址栏输入 <code>chrome://extensions</code>，或使用下面的按钮。</p>
              <div class="button-row">
                ${hasChrome ? '<button type="button" class="secondary-btn" data-action="open-chrome-extensions">打开 Chrome 扩展页</button>' : ''}
                <button type="button" class="secondary-btn" data-action="copy-chrome-url">复制地址</button>
              </div>
            </div>
          </li>
          <li class="guide-step">
            <span class="step-num">2</span>
            <div class="guide-step-body">
              <strong>打开「开发者模式」</strong>
              <p>在扩展管理页的右上角打开开关。</p>
            </div>
          </li>
          <li class="guide-step">
            <span class="step-num">3</span>
            <div class="guide-step-body">
              <strong>加载已解压的扩展程序</strong>
              <p>点击「加载已解压的扩展程序」，选择下面这个词坞准备好的文件夹。<strong>不要选择 WordDock.app</strong>。</p>
            </div>
          </li>
          <li class="guide-step">
            <span class="step-num">4</span>
            <div class="guide-step-body">
              <strong>刷新文章页，开始划词</strong>
              <p>选中或复制英文，点浮框里的「朗读」可以直接听发音，点「发送到词坞」会翻译并收进这里。</p>
            </div>
          </li>
        </ol>

        <div class="folder-card">
          <div class="folder-info">
            <span class="eyebrow">扩展文件夹 · 可直接选择</span>
            <code id="extensionPath"></code>
            <p class="hint">${chooseHint}</p>
          </div>
          <div class="button-row">
            <button type="button" class="secondary-btn" data-action="open-extension-folder"${extensionDir ? '' : ' disabled'}>打开扩展文件夹</button>
            <button type="button" class="secondary-btn" data-action="copy-extension-path"${extensionDir ? '' : ' disabled'}>复制路径</button>
          </div>
        </div>

        <div class="tips-card">
          <strong>小提示</strong>
          <ul>
            <li>Edge 的地址是 <code>edge://extensions</code>，步骤相同。</li>
            <li>安装或更新扩展后，需要刷新已经打开的文章页。</li>
            <li>只加载一个词坞扩展副本；重复加载多个路径会出现多个浮框。</li>
            <li>如果浮框提示连接失败，请确认词坞仍在运行。</li>
          </ul>
          <div class="button-row">
            <button type="button" class="secondary-btn" data-action="copy-edge-url">复制 Edge 地址</button>
          </div>
        </div>

        <button type="button" class="primary-btn guide-done" data-action="back">知道了，开始划词</button>
      </div>
    `;

    const pathEl = viewEl.querySelector('#extensionPath');
    if (pathEl) {
      pathEl.textContent = extensionDir
        ? shortenHomePath(extensionDir)
        : '未找到扩展文件夹';
      pathEl.title = extensionDir || '';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Navigation                                                          */
  /* ------------------------------------------------------------------ */

  function renderCurrentView() {
    renderTopbar();
    renderFooter();
    if (state.view === 'settings') {
      renderSettingsView();
    } else if (state.view === 'guide') {
      renderGuideView();
    } else {
      renderListView();
    }
    const pane = viewEl.querySelector('.pane');
    if (pane) pane.scrollTop = 0;
  }

  function setView(nextView, { focus = true } = {}) {
    if (!state.settings) return;
    if (!['list', 'settings', 'guide'].includes(nextView)) return;
    if (state.view === nextView) return;

    const previous = state.view;
    if (previous === 'list') rememberListScroll();
    if (previous === 'settings') {
      if (speechTargetId === '__preview__') stopDesktopSpeech();
      flushSettingsSave();
      settingsSession += 1;
      testSeq += 1;
      testState = {
        status: 'idle',
        engine: 'free',
        translation: '',
        error: ''
      };
      ttsTestState = {
        status: 'idle',
        engine: 'edge',
        message: '',
        error: ''
      };
      settingsDraft = null;
    }

    state.view = nextView;

    if (nextView === 'settings') {
      settingsDraft = deepClone(state.settings);
      const tts = ensureTtsDraft(settingsDraft);
      settingsSession += 1;
      settingsSaveSeq = 0;
      testSeq += 1;
      testState = {
        status: 'idle',
        engine: settingsDraft.engine,
        translation: '',
        error: ''
      };
      ttsTestState = {
        status: 'idle',
        engine: tts.engine,
        message: '',
        error: ''
      };
      secretShown = {};
    }

    renderCurrentView();
    if (focus) viewEl.focus({ preventScroll: true });
  }

  function openSettingsView() {
    if (!state.settings) return;
    if (state.view !== 'settings') setView('settings');
    if (state.settings.collapsed) {
      api.setCollapsed(false).catch(reportError);
    }
  }

  function openGuideView(returnView = 'list') {
    if (!state.settings) return;
    guideReturnView = returnView === 'settings' ? 'settings' : 'list';
    if (state.view !== 'guide') setView('guide');
    if (state.settings.collapsed) {
      api.setCollapsed(false).catch(reportError);
    }
  }

  function goBackFromGuide() {
    setView(guideReturnView === 'settings' ? 'settings' : 'list');
  }

  function handleBack() {
    if (state.view === 'guide') {
      goBackFromGuide();
      return;
    }
    if (state.view === 'settings') {
      setView('list');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Data updates                                                        */
  /* ------------------------------------------------------------------ */

  function resetDeleteConfirm() {
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = null;
    }
    if (deleteConfirmButton && deleteConfirmButton.isConnected) {
      resetDeleteButton(deleteConfirmButton);
    }
    deleteConfirmId = null;
    deleteConfirmButton = null;
  }

  function resetDeleteButton(button) {
    if (!button) return;
    button.classList.remove('is-confirm');
    button.innerHTML = icon('trash', 15);
    button.title = '删除';
    button.setAttribute('aria-label', '删除');
  }

  function handleEntries(entries) {
    const incoming = Array.isArray(entries) ? entries : [];
    const previousIds = new Set(state.entries.map((entry) => entry.id));
    const newIds = incoming
      .filter((entry) => !previousIds.has(entry.id))
      .map((entry) => entry.id);

    state.entries = incoming;
    if (state.loaded) {
      newIds.forEach((id) => state.freshIds.add(id));
    }

    if (incoming.length === 0) {
      resetListFilters();
      state.freshIds.clear();
    }

    if (
      speechTargetId &&
      speechTargetId !== '__preview__' &&
      !incoming.some((entry) => entry.id === speechTargetId)
    ) {
      stopDesktopSpeech();
    }

    renderRailCount();

    if (state.view === 'list') {
      resetDeleteConfirm();
      refreshEntriesArea({
        preserveScroll: incoming.length > 0,
        preserveFocus: incoming.length > 0
      });
    }
  }

  function handleSettings(settings) {
    if (!settings) return;
    applySettings(settings);
  }

  function handleOpenSettings() {
    openSettingsView();
  }

  function handleOpenGuide() {
    openGuideView(state.view === 'settings' ? 'settings' : 'list');
  }

  /* ------------------------------------------------------------------ */
  /* Actions                                                             */
  /* ------------------------------------------------------------------ */

  function clearSearch({ focus = true } = {}) {
    state.query = '';
    state.listScrollTop = 0;
    const input = viewEl.querySelector('#searchInput');
    if (input) {
      input.value = '';
      if (focus) input.focus();
    }
    if (state.view === 'list') {
      updateToolbarState();
      refreshEntriesArea({ preserveScroll: false, preserveFocus: false });
    }
  }

  function clearFilters() {
    state.query = '';
    state.filter = 'all';
    state.listScrollTop = 0;
    const input = viewEl.querySelector('#searchInput');
    if (input) {
      input.value = '';
      input.focus();
    }
    if (state.view === 'list') {
      updateToolbarState();
      refreshEntriesArea({ preserveScroll: false, preserveFocus: false });
    }
  }

  function handleCopy(id) {
    const entry = getEntry(id);
    if (!entry || !entry.translation) return;
    const targetInfo = entry.targetLang ? languageInfo(entry.targetLang) : null;
    const nativeSource = isEntryNativeSource(entry);
    api
      .copyText(entry.translation)
      .then(() =>
        showToast(
          nativeSource && targetInfo
            ? `已复制${targetInfo.shortLabel}`
            : '已复制译文'
        )
      )
      .catch(reportError);
  }

  async function handleQuickTranslateSubmit(event) {
    event.preventDefault();
    const input = viewEl.querySelector('#quickTranslateInput');
    const targetSelect = viewEl.querySelector('#quickTargetLang');
    const button = viewEl.querySelector('#quickTranslateBtn');
    if (!input) return;
    const raw = (input.value || '').trim();
    if (!raw) {
      input.focus();
      showToast('请输入要翻译的内容');
      return;
    }
    if (button && button.disabled) return;

    const targetLang =
      (targetSelect && targetSelect.value) ||
      (state.settings && state.settings.composeTargetLanguage) ||
      'en';
    const prevText = raw;
    input.value = '';
    autoResizeQuickInput(input);
    if (button) {
      button.disabled = true;
      button.textContent = '翻译中…';
    }
    if (state.query || state.filter !== 'all') {
      resetListFilters();
      updateToolbarState();
    }
    const scroller = viewEl.querySelector('#listScroll');
    if (scroller) scroller.scrollTop = 0;

    try {
      await api.translateManual({ text: prevText, targetLang });
      const nextScroller = viewEl.querySelector('#listScroll');
      if (nextScroller) nextScroller.scrollTop = 0;
    } catch (error) {
      input.value = prevText;
      autoResizeQuickInput(input);
      reportError(error);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = '翻译';
      }
      input.focus();
    }
  }

  function handleSource(id) {
    const entry = getEntry(id);
    if (!entry || !entry.source || !entry.source.url) return;
    api
      .openExternal(entry.source.url)
      .then((opened) => {
        if (!opened) showToast('无法打开来源链接', { error: true });
      })
      .catch(reportError);
  }

  function handleDeleteClick(id, button) {
    if (deleteConfirmId === id) {
      resetDeleteConfirm();
      if (speechTargetId === id) stopDesktopSpeech();
      api.deleteEntry(id).catch(reportError);
      return;
    }

    resetDeleteConfirm();
    deleteConfirmId = id;
    deleteConfirmButton = button;
    button.classList.add('is-confirm');
    button.innerHTML = '确认删除';
    button.title = '再点一次确认删除';
    button.setAttribute('aria-label', '确认删除');
    deleteConfirmTimer = setTimeout(() => {
      resetDeleteConfirm();
    }, 2600);
  }

  function openChromeExtensions() {
    api
      .openChromeExtensions()
      .then((result) => {
        if (!result || !result.ok) {
          reportError(
            new Error(
              (result && result.error) ||
                '无法打开 Chrome，请复制地址后手动打开'
            )
          );
        }
      })
      .catch(reportError);
  }

  function openExtensionFolder() {
    api
      .openExtensionFolder()
      .then(() => showToast('已打开扩展文件夹'))
      .catch(reportError);
  }

  function openDataFolder() {
    api
      .openDataFolder()
      .then(() => showToast('已打开数据文件夹'))
      .catch(reportError);
  }

  function handleActionClick(event) {
    const target = event.target.closest
      ? event.target.closest('[data-action]')
      : null;
    if (!target) return;
    if (target.disabled) return;

    const action = target.getAttribute('data-action');
    const entryCard = target.closest('.entry');
    const entryId = entryCard ? entryCard.getAttribute('data-id') : null;

    switch (action) {
      case 'toggle-side': {
        if (!state.settings) return;
        api
          .setSide(state.settings.side === 'right' ? 'left' : 'right')
          .catch(reportError);
        break;
      }
      case 'open-settings':
        openSettingsView();
        break;
      case 'open-guide':
        openGuideView(
          state.view === 'settings' ? 'settings' : 'list'
        );
        break;
      case 'collapse':
        api.setCollapsed(true).catch(reportError);
        break;
      case 'back':
        handleBack();
        break;
      case 'filter': {
        const filter = target.getAttribute('data-filter');
        if (filter !== 'all' && filter !== 'starred') return;
        state.filter = filter;
        state.listScrollTop = 0;
        updateToolbarState();
        refreshEntriesArea({ preserveScroll: false, preserveFocus: false });
        break;
      }
      case 'clear-search':
        clearSearch();
        break;
      case 'clear-filters':
        clearFilters();
        break;
      case 'pick-native-lang': {
        const chosen = target.getAttribute('data-lang');
        if (!chosen) return;
        const nextCompose =
          chosen === 'en'
            ? (state.settings && state.settings.composeTargetLanguage !== 'en'
                ? state.settings.composeTargetLanguage
                : 'en')
            : 'en';
        api
          .updateSettings({
            nativeLanguage: chosen,
            composeTargetLanguage: nextCompose,
            languageConfigured: true
          })
          .then(() => {
            const info = languageInfo(chosen);
            showToast(`常用语言已设为 ${info.name}`);
            if (state.view === 'list') renderListView();
          })
          .catch(reportError);
        break;
      }
      case 'dismiss-lang-banner':
        api
          .updateSettings({ languageConfigured: true })
          .then(() => {
            const banner = viewEl.querySelector('#langSetupBanner');
            if (banner) banner.remove();
          })
          .catch(reportError);
        break;
      case 'star':
        if (entryId) api.toggleStar(entryId).catch(reportError);
        break;
      case 'speak':
        if (entryId) speakEntry(entryId);
        break;
      case 'copy':
        if (entryId) handleCopy(entryId);
        break;
      case 'source':
        if (entryId) handleSource(entryId);
        break;
      case 'retry':
        if (entryId) {
          api
            .retryEntry(entryId)
            .then(() => showToast('正在重新翻译…'))
            .catch(reportError);
        }
        break;
      case 'delete':
        if (entryId) handleDeleteClick(entryId, target);
        break;
      case 'test-translation':
        runTestTranslation();
        break;
      case 'test-tts':
        runTestTts();
        break;
      case 'toggle-secret': {
        const targetId = target.getAttribute('data-target');
        const input = targetId ? document.getElementById(targetId) : null;
        if (!input) return;
        const secretKey =
          input.getAttribute('data-secret-key') ||
          input.getAttribute('data-provider') ||
          '';
        secretShown[secretKey] = !secretShown[secretKey];
        input.type = secretShown[secretKey] ? 'text' : 'password';
        const title = secretShown[secretKey] ? '隐藏' : '显示';
        target.innerHTML = icon(secretShown[secretKey] ? 'eyeOff' : 'eye', 15);
        target.title = title;
        target.setAttribute('aria-label', title);
        break;
      }
      case 'open-url': {
        const url = target.getAttribute('data-url');
        if (!url) return;
        api
          .openExternal(url)
          .then((opened) => {
            if (!opened) showToast('无法打开链接', { error: true });
          })
          .catch(reportError);
        break;
      }
      case 'open-chrome-extensions':
        openChromeExtensions();
        break;
      case 'open-extension-folder':
        openExtensionFolder();
        break;
      case 'open-data-folder':
        openDataFolder();
        break;
      case 'copy-chrome-url':
        api
          .copyText('chrome://extensions')
          .then(() => showToast('已复制 chrome://extensions'))
          .catch(reportError);
        break;
      case 'copy-edge-url':
        api
          .copyText('edge://extensions')
          .then(() => showToast('已复制 edge://extensions'))
          .catch(reportError);
        break;
      case 'copy-extension-path':
        if (state.meta && state.meta.extensionDir) {
          api
            .copyText(state.meta.extensionDir)
            .then(() => showToast('已复制扩展文件夹路径'))
            .catch(reportError);
        }
        break;
      case 'quit':
        api.requestQuit().catch(reportError);
        break;
      case 'reload':
        window.location.reload();
        break;
      default:
        break;
    }
  }

  function handleViewInput(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (state.view === 'list' && target.id === 'searchInput') {
      state.query = target.value || '';
      state.listScrollTop = 0;
      updateToolbarState();
      refreshEntriesArea({ preserveScroll: false, preserveFocus: false });
      return;
    }

    if (state.view === 'list' && target.id === 'quickTranslateInput') {
      autoResizeQuickInput(target);
      return;
    }

    if (
      state.view === 'settings' &&
      target.matches('[data-field], [data-prop], [data-tts-field], [data-tts-openai]')
    ) {
      readFieldInput(target);
      if (target.matches('[data-tts-field], [data-tts-openai]')) {
        invalidateTtsTest();
      } else {
        invalidateTest();
      }
      scheduleSettingsSave();
    }
  }

  function handleViewChange(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (state.view === 'list' && target.id === 'quickTargetLang') {
      const nextTarget = target.value;
      api
        .updateSettings({ composeTargetLanguage: nextTarget })
        .catch(reportError);
      return;
    }

    if (state.view !== 'settings' || !settingsDraft) return;

    if (target.matches('input[name="engine"]')) {
      const nextEngine = target.value;
      if (!ENGINE_LABELS[nextEngine]) return;
      syncDraftFromForm();
      settingsDraft.engine = nextEngine;
      testSeq += 1;
      testState = {
        status: 'idle',
        engine: nextEngine,
        translation: '',
        error: ''
      };
      refreshEngineSection();
      updateTestUi();
      flushSettingsSave();
      return;
    }

    if (target.matches('input[name="ttsEngine"]')) {
      const nextEngine = target.value;
      if (!TTS_ENGINE_LABELS[nextEngine]) return;
      syncDraftFromForm();
      const tts = ensureTtsDraft(settingsDraft);
      tts.engine = nextEngine;
      invalidateTtsTest();
      refreshTtsSection();
      updateTtsTestUi();
      flushSettingsSave();
      return;
    }

    if (target.matches('[data-field], [data-prop], [data-tts-field], [data-tts-openai]')) {
      readFieldInput(target);
      if (target.matches('[data-tts-field], [data-tts-openai]')) {
        invalidateTtsTest();
      } else {
        invalidateTest();
      }
      flushSettingsSave();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Resize                                                              */
  /* ------------------------------------------------------------------ */

  function updateWidthBadge(width) {
    const rounded = Math.max(0, Math.round(width));
    widthBadge.textContent = `${rounded} px`;
    resizeHandle.setAttribute('aria-valuenow', String(rounded));
  }

  function previewWidth(width) {
    pendingResizeWidth = width;
    if (pendingResizeFrame) return;
    pendingResizeFrame = requestAnimationFrame(async () => {
      pendingResizeFrame = 0;
      const next = pendingResizeWidth;
      pendingResizeWidth = null;
      if (next === null || !resizeSession) return;
      try {
        const result = await api.resizePreview(next);
        if (resizeSession && result && Number.isFinite(result.width)) {
          resizeSession.lastWidth = result.width;
          updateWidthBadge(result.width);
        }
      } catch {
        /* keep dragging; final commit reports any real problem */
      }
    });
  }

  function finishResize(finalWidth) {
    if (!resizeSession) return;
    if (pendingResizeFrame) {
      cancelAnimationFrame(pendingResizeFrame);
      pendingResizeFrame = 0;
    }
    pendingResizeWidth = null;
    const session = resizeSession;
    resizeSession = null;
    appEl.classList.remove('is-resizing');
    widthBadge.hidden = true;

    if (resizeHandle.hasPointerCapture && resizeHandle.hasPointerCapture(session.pointerId)) {
      try {
        resizeHandle.releasePointerCapture(session.pointerId);
      } catch {
        /* ignore */
      }
    }

    const width = Number.isFinite(finalWidth) ? finalWidth : session.lastWidth;
    api.commitWidth(width).catch(reportError);
  }

  function resizeWidthFromScreenX(screenX) {
    if (!resizeSession) return resizeSession ? resizeSession.lastWidth : DEFAULT_WIDTH;
    const delta = screenX - resizeSession.startScreenX;
    return resizeSession.side === 'left'
      ? resizeSession.startWidth + delta
      : resizeSession.startWidth - delta;
  }

  function topbarDragHitsControl(target) {
    return Boolean(
      target &&
        typeof target.closest === 'function' &&
        target.closest(
          'button, a, input, textarea, select, option, [contenteditable="true"], [data-no-drag]'
        )
    );
  }

  function finishTopbarDrag(event) {
    if (!topbarDrag) return;
    const drag = topbarDrag;
    const point =
      event && Number.isFinite(event.screenX) && Number.isFinite(event.screenY)
        ? { screenX: event.screenX, screenY: event.screenY }
        : { screenX: drag.lastScreenX, screenY: drag.lastScreenY };
    topbarDrag = null;
    if (topbarDragFrame) {
      cancelAnimationFrame(topbarDragFrame);
      topbarDragFrame = 0;
    }
    topbarEl.classList.remove('is-dragging');
    document.body.classList.remove('is-window-dragging');
    try {
      if (
        topbarEl.hasPointerCapture &&
        topbarEl.hasPointerCapture(drag.pointerId)
      ) {
        topbarEl.releasePointerCapture(drag.pointerId);
      }
    } catch {
      /* ignore */
    }
    if (drag.started) {
      api.dragEnd(point);
    }
  }

  function sendTopbarDragMove() {
    topbarDragFrame = 0;
    if (!topbarDrag || !topbarDrag.started) return;
    api.dragMove({
      screenX: topbarDrag.lastScreenX,
      screenY: topbarDrag.lastScreenY
    });
  }

  function handleTopbarPointerDown(event) {
    if (event.button !== 0) return;
    if (!api || !state.settings || state.settings.collapsed) return;
    if (topbarDragHitsControl(event.target)) return;
    if (topbarDrag) finishTopbarDrag();
    topbarDrag = {
      pointerId: event.pointerId,
      startScreenX: event.screenX,
      startScreenY: event.screenY,
      lastScreenX: event.screenX,
      lastScreenY: event.screenY,
      started: false
    };
    try {
      topbarEl.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers and some platforms may not support capture */
    }
  }

  function handleTopbarPointerMove(event) {
    if (!topbarDrag || event.pointerId !== topbarDrag.pointerId) return;
    topbarDrag.lastScreenX = event.screenX;
    topbarDrag.lastScreenY = event.screenY;

    if (!topbarDrag.started) {
      const dx = event.screenX - topbarDrag.startScreenX;
      const dy = event.screenY - topbarDrag.startScreenY;
      if (Math.hypot(dx, dy) < TOPBAR_DRAG_THRESHOLD) return;
      topbarDrag.started = true;
      topbarEl.classList.add('is-dragging');
      document.body.classList.add('is-window-dragging');
      api.dragStart({
        screenX: topbarDrag.startScreenX,
        screenY: topbarDrag.startScreenY
      });
      // Send the first move immediately so a fast flick still follows the
      // pointer; later moves are coalesced onto animation frames.
      sendTopbarDragMove();
      return;
    }

    if (!topbarDragFrame) {
      topbarDragFrame = requestAnimationFrame(sendTopbarDragMove);
    }
  }

  function handleTopbarPointerUp(event) {
    if (!topbarDrag || event.pointerId !== topbarDrag.pointerId) return;
    finishTopbarDrag(event);
  }

  function handleTopbarPointerCancel(event) {
    if (!topbarDrag || event.pointerId !== topbarDrag.pointerId) return;
    finishTopbarDrag(event);
  }

  function handleTopbarLostPointerCapture(event) {
    if (!topbarDrag || event.pointerId !== topbarDrag.pointerId) return;
    finishTopbarDrag(event);
  }

  function handleTopbarWindowBlur() {
    if (topbarDrag) finishTopbarDrag();
  }

  function handleResizePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (!state.settings || state.settings.collapsed) return;
    event.preventDefault();
    resizeSession = {
      pointerId: event.pointerId,
      startScreenX: event.screenX,
      startWidth: window.innerWidth,
      side: state.settings.side === 'left' ? 'left' : 'right',
      lastWidth: window.innerWidth
    };
    try {
      resizeHandle.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    appEl.classList.add('is-resizing');
    widthBadge.hidden = false;
    updateWidthBadge(window.innerWidth);
  }

  function handleResizePointerMove(event) {
    if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
    previewWidth(resizeWidthFromScreenX(event.screenX));
  }

  function handleResizePointerUp(event) {
    if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
    const width = resizeWidthFromScreenX(event.screenX);
    finishResize(width);
  }

  function handleResizePointerCancel(event) {
    if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
    finishResize(resizeSession.lastWidth);
  }

  function handleResizeLostPointerCapture(event) {
    if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
    finishResize(resizeSession.lastWidth);
  }

  function handleResizeKeydown(event) {
    if (!state.settings || state.settings.collapsed) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const side = state.settings.side === 'left' ? 'left' : 'right';
    const step = event.shiftKey ? 60 : 20;
    let delta = 0;
    if (event.key === 'ArrowLeft') {
      delta = side === 'right' ? step : -step;
    } else {
      delta = side === 'left' ? step : -step;
    }
    api.commitWidth(window.innerWidth + delta).catch(reportError);
  }

  function handleResizeDoubleClick() {
    if (!state.settings || state.settings.collapsed) return;
    api.commitWidth(DEFAULT_WIDTH).catch(reportError);
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */

  function handleKeydown(event) {
    const metaKey = event.metaKey || event.ctrlKey;

    if (metaKey && event.key.toLowerCase() === 'f') {
      if (state.view === 'list' && state.entries.length > 0) {
        const input = viewEl.querySelector('#searchInput');
        if (input) {
          event.preventDefault();
          input.focus();
          input.select();
        }
      }
      return;
    }

    if (event.key !== 'Escape') return;

    if (state.view !== 'list') {
      event.preventDefault();
      handleBack();
      return;
    }

    if (state.query) {
      event.preventDefault();
      clearSearch();
      return;
    }

    const active = document.activeElement;
    if (active && active.id === 'searchInput') {
      active.blur();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */

  function showBootError(message) {
    appEl.classList.remove('is-loading');
    topbarEl.innerHTML = '';
    viewEl.innerHTML = `
      <div class="list-empty">
        <div class="no-results">
          <span class="no-results-mark">${icon('inbox', 22)}</span>
          <h3>词坞界面没有准备好</h3>
          <p>${escapeHtml(message)}</p>
          <button type="button" class="secondary-btn" data-action="reload">重新加载</button>
        </div>
      </div>
    `;
  }

  async function boot() {
    document.addEventListener('click', handleActionClick);

    if (!api) {
      showBootError('请从词坞桌面端打开这个界面。');
      return;
    }

    viewEl.addEventListener('input', handleViewInput);
    viewEl.addEventListener('change', handleViewChange);
    viewEl.addEventListener('keydown', (event) => {
      const target = event.target;
      if (
        target &&
        target.id === 'quickTranslateInput' &&
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.isComposing
      ) {
        handleQuickTranslateSubmit(event);
      }
    });
    viewEl.addEventListener('submit', (event) => {
      if (event.target && event.target.id === 'quickTranslateForm') {
        handleQuickTranslateSubmit(event);
      }
    });
    document.addEventListener('keydown', handleKeydown);
    resizeHandle.addEventListener('pointerdown', handleResizePointerDown);
    resizeHandle.addEventListener('pointermove', handleResizePointerMove);
    resizeHandle.addEventListener('pointerup', handleResizePointerUp);
    resizeHandle.addEventListener('pointercancel', handleResizePointerCancel);
    resizeHandle.addEventListener('lostpointercapture', handleResizeLostPointerCapture);
    resizeHandle.addEventListener('keydown', handleResizeKeydown);
    resizeHandle.addEventListener('dblclick', handleResizeDoubleClick);
    topbarEl.addEventListener('pointerdown', handleTopbarPointerDown);
    window.addEventListener('pointermove', handleTopbarPointerMove);
    window.addEventListener('pointerup', handleTopbarPointerUp);
    window.addEventListener('pointercancel', handleTopbarPointerCancel);
    topbarEl.addEventListener('lostpointercapture', handleTopbarLostPointerCapture);
    window.addEventListener('blur', handleTopbarWindowBlur);
    window.addEventListener('resize', () => {
      if (state.view === 'list') {
        autoResizeQuickInput(viewEl.querySelector('#quickTranslateInput'));
      }
    });
    railExpand.addEventListener('click', () => {
      api.setCollapsed(false).catch(reportError);
    });
    railEl.addEventListener('click', (event) => {
      if (event.target === railEl) {
        api.setCollapsed(false).catch(reportError);
      }
    });

    api.onEntries((entries) => {
      if (!state.loaded) return;
      handleEntries(entries);
    });
    api.onSettings((settings) => {
      if (!state.loaded) return;
      handleSettings(settings);
    });
    api.onOpenSettings(() => {
      if (!state.loaded) return;
      handleOpenSettings();
    });
    api.onOpenGuide(() => {
      if (!state.loaded) return;
      handleOpenGuide();
    });

    try {
      const payload = await api.getState();
      state.meta = payload.meta || {};
      state.entries = Array.isArray(payload.entries) ? payload.entries : [];
      state.settings = payload.settings || null;
      state.loaded = true;

      if (!state.settings) {
        showBootError('读不到设置文件，请重新打开词坞。');
        return;
      }

      applySettings(state.settings);
      renderCurrentView();
      appEl.classList.remove('is-loading');
    } catch (error) {
      console.error(error);
      showBootError(humanError(error));
    }
  }

  boot();
})();
