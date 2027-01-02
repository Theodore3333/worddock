'use strict';

const {
  DEFAULT_NATIVE_LANGUAGE,
  DEFAULT_COMPOSE_TARGET_LANGUAGE,
  normalizeLanguageCode
} = require('./languages');

const APP_NAME = '词坞';
const APP_SLUG = 'WordDock';
const APP_VERSION = '1.1.0';

const DEFAULT_WIDTH = 392;
const MIN_WIDTH = 320;
const MAX_WIDTH = 720;
const COLLAPSED_WIDTH = 56;
const COLLAPSED_HEIGHT = 208;

const BRIDGE_PORT_START = 37621;
const BRIDGE_PORT_END = 37630;

const MAX_TEXT_LENGTH = 4000;
const MAX_TTS_LENGTH = 2000;

const ENGINE_IDS = ['free', 'deepseek', 'openai', 'custom'];
const ENGINE_LABELS = {
  free: '免费翻译',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  custom: '自定义'
};

const TTS_ENGINE_IDS = ['edge', 'openai', 'browser'];
const TTS_ENGINE_LABELS = {
  edge: '免费神经语音',
  openai: 'OpenAI 兼容 TTS',
  browser: '浏览器语音'
};

const EDGE_TTS_VOICES = [
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma · 美式女声（推荐）', lang: 'en-US' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew · 美式男声', lang: 'en-US' },
  { id: 'en-US-AriaNeural', label: 'Aria · 美式女声（自然）', lang: 'en-US' },
  { id: 'en-US-JennyNeural', label: 'Jenny · 美式女声（清晰）', lang: 'en-US' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian · 美式男声（沉稳）', lang: 'en-US' },
  { id: 'en-US-GuyNeural', label: 'Guy · 美式男声（新闻）', lang: 'en-US' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia · 英式女声', lang: 'en-GB' },
  { id: 'en-GB-RyanNeural', label: 'Ryan · 英式男声', lang: 'en-GB' }
];

const OPENAI_TTS_VOICES = [
  { id: 'coral', label: 'Coral · 温暖自然（推荐）' },
  { id: 'nova', label: 'Nova · 明亮清晰' },
  { id: 'alloy', label: 'Alloy · 均衡中性' },
  { id: 'ash', label: 'Ash · 清晰沉稳' },
  { id: 'echo', label: 'Echo · 温和男声' },
  { id: 'sage', label: 'Sage · 冷静知性' },
  { id: 'shimmer', label: 'Shimmer · 轻柔女声' },
  { id: 'onyx', label: 'Onyx · 低沉男声' }
];

const DEFAULT_TTS_RATE = 1.0;
const MIN_TTS_RATE = 0.6;
const MAX_TTS_RATE = 1.6;

const DEFAULT_TTS_SETTINGS = {
  engine: 'edge',
  rate: DEFAULT_TTS_RATE,
  edgeVoice: 'en-US-EmmaMultilingualNeural',
  openai: {
    baseURL: '',
    apiKey: '',
    model: 'gpt-4o-mini-tts',
    voice: 'coral'
  }
};

const DEFAULT_SETTINGS = {
  side: 'right',
  width: DEFAULT_WIDTH,
  collapsed: false,
  engine: 'free',
  providers: {
    deepseek: {
      baseURL: 'https://api.deepseek.com',
      apiKey: '',
      model: 'deepseek-chat'
    },
    openai: {
      baseURL: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini'
    },
    custom: {
      baseURL: '',
      apiKey: '',
      model: ''
    }
  },
  mymemoryEmail: '',
  nativeLanguage: DEFAULT_NATIVE_LANGUAGE,
  composeTargetLanguage: DEFAULT_COMPOSE_TARGET_LANGUAGE,
  languageConfigured: false,
  tts: DEFAULT_TTS_SETTINGS,
  displayId: null
};

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeTtsRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_TTS_RATE;
  const clamped = Math.min(MAX_TTS_RATE, Math.max(MIN_TTS_RATE, num));
  return Math.round(clamped * 100) / 100;
}

function normalizeTtsSettings(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const rawOpenai =
    raw.openai && typeof raw.openai === 'object' ? raw.openai : {};
  const edgeVoiceRaw = cleanString(raw.edgeVoice);
  const edgeVoice = /^[A-Za-z0-9-]+$/.test(edgeVoiceRaw)
    ? edgeVoiceRaw
    : DEFAULT_TTS_SETTINGS.edgeVoice;

  return {
    engine: TTS_ENGINE_IDS.includes(raw.engine)
      ? raw.engine
      : DEFAULT_TTS_SETTINGS.engine,
    rate: normalizeTtsRate(raw.rate),
    edgeVoice,
    openai: {
      baseURL: cleanString(rawOpenai.baseURL),
      apiKey: cleanString(rawOpenai.apiKey),
      model: cleanString(rawOpenai.model) || DEFAULT_TTS_SETTINGS.openai.model,
      voice: cleanString(rawOpenai.voice) || DEFAULT_TTS_SETTINGS.openai.voice
    }
  };
}

/**
 * Normalize settings read from disk or received from the renderer.
 * Keeps a stable shape even if the file is edited by hand.
 */
function normalizeSettings(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const rawProviders =
    raw.providers && typeof raw.providers === 'object' ? raw.providers : {};

  let width = Number(raw.width);
  if (!Number.isFinite(width)) width = DEFAULT_WIDTH;
  width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));

  const providers = {};
  for (const id of ['deepseek', 'openai', 'custom']) {
    const base = DEFAULT_SETTINGS.providers[id];
    const incoming =
      rawProviders[id] && typeof rawProviders[id] === 'object'
        ? rawProviders[id]
        : {};
    providers[id] = {
      baseURL: cleanString(incoming.baseURL) || base.baseURL,
      apiKey: cleanString(incoming.apiKey),
      model: cleanString(incoming.model) || base.model
    };
  }

  let displayId = raw.displayId;
  if (displayId === null || displayId === undefined || displayId === '') {
    displayId = null;
  } else {
    displayId = Number(displayId);
    if (!Number.isFinite(displayId)) displayId = null;
  }

  return {
    side: raw.side === 'left' ? 'left' : 'right',
    width,
    collapsed: raw.collapsed === true,
    engine: ENGINE_IDS.includes(raw.engine) ? raw.engine : 'free',
    providers,
    mymemoryEmail: cleanString(raw.mymemoryEmail),
    nativeLanguage: normalizeLanguageCode(
      raw.nativeLanguage,
      DEFAULT_NATIVE_LANGUAGE
    ),
    composeTargetLanguage: normalizeLanguageCode(
      raw.composeTargetLanguage,
      DEFAULT_COMPOSE_TARGET_LANGUAGE
    ),
    languageConfigured: raw.languageConfigured === true,
    tts: normalizeTtsSettings(raw.tts),
    displayId
  };
}

/**
 * Deep-merge only the user-facing settings that the renderer is allowed to
 * change. Docking geometry is deliberately excluded.
 */
function mergeUserSettings(current, patch) {
  const safePatch = patch && typeof patch === 'object' ? patch : {};
  const next = { ...current };
  if (safePatch.engine !== undefined) next.engine = safePatch.engine;
  if (safePatch.mymemoryEmail !== undefined) {
    next.mymemoryEmail = safePatch.mymemoryEmail;
  }
  if (safePatch.nativeLanguage !== undefined) {
    next.nativeLanguage = safePatch.nativeLanguage;
  }
  if (safePatch.composeTargetLanguage !== undefined) {
    next.composeTargetLanguage = safePatch.composeTargetLanguage;
  }
  if (safePatch.languageConfigured !== undefined) {
    next.languageConfigured = safePatch.languageConfigured === true;
  }
  if (safePatch.providers && typeof safePatch.providers === 'object') {
    next.providers = {};
    for (const id of ['deepseek', 'openai', 'custom']) {
      next.providers[id] = {
        ...current.providers[id],
        ...(safePatch.providers[id] &&
        typeof safePatch.providers[id] === 'object'
          ? safePatch.providers[id]
          : {})
      };
    }
  }
  if (safePatch.tts && typeof safePatch.tts === 'object') {
    const currentTts = normalizeTtsSettings(current.tts);
    next.tts = {
      ...currentTts,
      ...safePatch.tts,
      openai: {
        ...currentTts.openai,
        ...(safePatch.tts.openai && typeof safePatch.tts.openai === 'object'
          ? safePatch.tts.openai
          : {})
      }
    };
  }
  return normalizeSettings(next);
}

module.exports = {
  APP_NAME,
  APP_SLUG,
  APP_VERSION,
  DEFAULT_WIDTH,
  MIN_WIDTH,
  MAX_WIDTH,
  COLLAPSED_WIDTH,
  COLLAPSED_HEIGHT,
  BRIDGE_PORT_START,
  BRIDGE_PORT_END,
  MAX_TEXT_LENGTH,
  MAX_TTS_LENGTH,
  ENGINE_IDS,
  ENGINE_LABELS,
  TTS_ENGINE_IDS,
  TTS_ENGINE_LABELS,
  EDGE_TTS_VOICES,
  OPENAI_TTS_VOICES,
  DEFAULT_TTS_RATE,
  MIN_TTS_RATE,
  MAX_TTS_RATE,
  DEFAULT_TTS_SETTINGS,
  DEFAULT_SETTINGS,
  normalizeTtsRate,
  normalizeTtsSettings,
  normalizeSettings,
  mergeUserSettings
};
