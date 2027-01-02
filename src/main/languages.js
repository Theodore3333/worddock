'use strict';

const SUPPORTED_LANGUAGES = [
  {
    code: 'zh-CN',
    name: '简体中文',
    englishName: 'Simplified Chinese',
    shortLabel: '中文',
    mymemory: 'zh-CN',
    bcp47: 'zh-CN',
    edgeVoice: 'zh-CN-XiaoxiaoNeural'
  },
  {
    code: 'en',
    name: 'English',
    englishName: 'English',
    shortLabel: '英语',
    mymemory: 'en',
    bcp47: 'en-US',
    edgeVoice: 'en-US-EmmaMultilingualNeural'
  },
  {
    code: 'ja',
    name: '日本語',
    englishName: 'Japanese',
    shortLabel: '日语',
    mymemory: 'ja',
    bcp47: 'ja-JP',
    edgeVoice: 'ja-JP-NanamiNeural'
  },
  {
    code: 'es',
    name: 'Español',
    englishName: 'Spanish',
    shortLabel: '西班牙语',
    mymemory: 'es',
    bcp47: 'es-ES',
    edgeVoice: 'es-ES-ElviraNeural'
  },
  {
    code: 'ko',
    name: '한국어',
    englishName: 'Korean',
    shortLabel: '韩语',
    mymemory: 'ko',
    bcp47: 'ko-KR',
    edgeVoice: 'ko-KR-SunHiNeural'
  },
  {
    code: 'fr',
    name: 'Français',
    englishName: 'French',
    shortLabel: '法语',
    mymemory: 'fr',
    bcp47: 'fr-FR',
    edgeVoice: 'fr-FR-DeniseNeural'
  },
  {
    code: 'de',
    name: 'Deutsch',
    englishName: 'German',
    shortLabel: '德语',
    mymemory: 'de',
    bcp47: 'de-DE',
    edgeVoice: 'de-DE-KatjaNeural'
  },
  {
    code: 'zh-TW',
    name: '繁體中文',
    englishName: 'Traditional Chinese',
    shortLabel: '繁體中文',
    mymemory: 'zh-TW',
    bcp47: 'zh-TW',
    edgeVoice: 'zh-TW-HsiaoChenNeural'
  },
  {
    code: 'pt',
    name: 'Português',
    englishName: 'Portuguese',
    shortLabel: '葡萄牙语',
    mymemory: 'pt',
    bcp47: 'pt-BR',
    edgeVoice: 'pt-BR-FranciscaNeural'
  },
  {
    code: 'ru',
    name: 'Русский',
    englishName: 'Russian',
    shortLabel: '俄语',
    mymemory: 'ru',
    bcp47: 'ru-RU',
    edgeVoice: 'ru-RU-SvetlanaNeural'
  },
  {
    code: 'it',
    name: 'Italiano',
    englishName: 'Italian',
    shortLabel: '意大利语',
    mymemory: 'it',
    bcp47: 'it-IT',
    edgeVoice: 'it-IT-ElsaNeural'
  },
  {
    code: 'ar',
    name: 'العربية',
    englishName: 'Arabic',
    shortLabel: '阿拉伯语',
    mymemory: 'ar',
    bcp47: 'ar-SA',
    edgeVoice: 'ar-SA-ZariyahNeural'
  }
];

const LANGUAGE_MAP = new Map(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));
const DEFAULT_NATIVE_LANGUAGE = 'zh-CN';
const DEFAULT_COMPOSE_TARGET_LANGUAGE = 'en';

const TRADITIONAL_HINT_RE = /[繁體這為與點說裡邊國書學機時間會對開關現經還麼沒讓給聽話問題]/;

const LATIN_STOPWORDS = {
  es: new Set([
    'el', 'la', 'los', 'las', 'una', 'unos', 'unas', 'que', 'por', 'para', 'con',
    'hola', 'gracias', 'buenos', 'buenas', 'como', 'cómo', 'esta', 'está', 'estás',
    'pero', 'muy', 'también', 'porque', 'cuando', 'donde', 'todo', 'todos', 'quiero', 'soy'
  ]),
  fr: new Set([
    'le', 'les', 'des', 'une', 'est', 'sont', 'pour', 'dans', 'avec', 'mais', 'pas',
    'bonjour', 'merci', 'vous', 'nous', 'sur', 'très', 'tout', 'aussi', 'être', 'fait',
    'bien', 'oui', 'non', 'cette', 'comme', 'beaucoup', 'suis', 'je'
  ]),
  de: new Set([
    'der', 'die', 'das', 'und', 'ist', 'nicht', 'ich', 'ein', 'eine', 'einen', 'mit',
    'auf', 'für', 'danke', 'hallo', 'sehr', 'aber', 'oder', 'wir', 'sie', 'auch', 'wie',
    'gut', 'bitte', 'morgen', 'haben', 'sind'
  ]),
  pt: new Set([
    'não', 'você', 'para', 'com', 'uma', 'obrigado', 'obrigada', 'olá', 'muito', 'também',
    'está', 'isso', 'como', 'tudo', 'bem', 'mais', 'mas', 'porque', 'onde', 'quando', 'sou'
  ]),
  it: new Set([
    'che', 'non', 'per', 'sono', 'della', 'delle', 'degli', 'ciao', 'grazie', 'molto',
    'questo', 'questa', 'anche', 'buongiorno', 'buonasera', 'con', 'gli', 'come', 'tutto', 'bene'
  ])
};

function normalizeLanguageCode(code, fallback = DEFAULT_NATIVE_LANGUAGE) {
  const raw = typeof code === 'string' ? code.trim() : '';
  if (LANGUAGE_MAP.has(raw)) return raw;
  const lower = raw.toLowerCase();
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang.code.toLowerCase() === lower) return lang.code;
  }
  if (lower.startsWith('zh-hant') || lower.startsWith('zh-tw') || lower.startsWith('zh-hk')) {
    return 'zh-TW';
  }
  if (lower.startsWith('zh')) return 'zh-CN';
  const base = lower.split(/[-_]/)[0];
  if (LANGUAGE_MAP.has(base)) return base;
  return fallback;
}

function getLanguageInfo(code) {
  return LANGUAGE_MAP.get(normalizeLanguageCode(code, 'en')) || SUPPORTED_LANGUAGES[1];
}

function sameLanguageFamily(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return a.startsWith('zh') && b.startsWith('zh');
}

function hasTranslatableText(text) {
  if (!text) return false;
  // Any non-ASCII letter script (CJK, Kana, Hangul, Cyrillic, Arabic, etc.) or 2+ Latin letters
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(text)) {
    return true;
  }
  return /[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/.test(text);
}

/**
 * Lightweight, dependency-free language detector covering all 12 supported languages.
 */
function detectLanguage(text) {
  const raw = String(text || '').trim();
  if (!raw) return 'en';

  // Japanese (Hiragana or Katakana present)
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(raw)) return 'ja';
  // Korean (Hangul)
  if (/[\uac00-\ud7af\u1100-\u11ff]/.test(raw)) return 'ko';
  // Arabic
  if (/[\u0600-\u06ff]/.test(raw)) return 'ar';
  // Russian / Cyrillic
  if (/[\u0400-\u04ff]/.test(raw)) return 'ru';

  // Chinese (CJK Ideographs)
  const zhMatches = raw.match(/[\u4e00-\u9fff]/g);
  if (zhMatches && zhMatches.length > 0) {
    const latinMatches = raw.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g);
    const latinCount = latinMatches ? latinMatches.length : 0;
    if (zhMatches.length * 3 >= latinCount) {
      return TRADITIONAL_HINT_RE.test(raw) ? 'zh-TW' : 'zh-CN';
    }
  }

  // Latin-script scoring (Spanish, French, German, Portuguese, Italian vs English)
  const scores = { es: 0, fr: 0, de: 0, pt: 0, it: 0 };
  if (/[¿¡ñÑ]/.test(raw)) scores.es += 4;
  if (/[ßäöüÄÖÜ]/.test(raw)) scores.de += 4;
  if (/[ãõÃÕ]/.test(raw)) scores.pt += 4;
  if (/[œæŒÆêèùûîï«»]/.test(raw)) scores.fr += 3;
  if (/[çÇ]/.test(raw)) {
    scores.fr += 1;
    scores.pt += 1;
  }
  if (/[áéíóúÁÉÍÓÚ]/.test(raw)) {
    scores.es += 1;
    scores.pt += 1;
  }
  if (/[àèìòùÀÈÌÒÙ]/.test(raw)) {
    scores.it += 1;
  }

  const words = raw.toLowerCase().match(/[a-zà-öø-ÿ']+/g) || [];
  for (const word of words) {
    for (const lang of Object.keys(LATIN_STOPWORDS)) {
      if (LATIN_STOPWORDS[lang].has(word)) {
        scores[lang] += 2;
      }
    }
  }

  let bestLang = 'en';
  let bestScore = 2; // require >= 3 to override default English
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestLang = lang;
    }
  }
  return bestLang;
}

/**
 * Resolve target language for reading/selection capture.
 * - Foreign text -> translate into user's nativeLanguage.
 * - Text already in user's nativeLanguage -> translate into composeTargetLanguage (or fallback).
 */
function resolveCaptureTargetLanguage(text, settings) {
  const nativeLang = normalizeLanguageCode(
    settings && settings.nativeLanguage,
    DEFAULT_NATIVE_LANGUAGE
  );
  const composeLang = normalizeLanguageCode(
    settings && settings.composeTargetLanguage,
    DEFAULT_COMPOSE_TARGET_LANGUAGE
  );
  const sourceLang = detectLanguage(text);
  if (!sameLanguageFamily(sourceLang, nativeLang)) {
    return { sourceLang, targetLang: nativeLang };
  }
  if (!sameLanguageFamily(composeLang, nativeLang)) {
    return { sourceLang, targetLang: composeLang };
  }
  return {
    sourceLang,
    targetLang: nativeLang === 'en' ? 'zh-CN' : 'en'
  };
}

/**
 * Resolve Edge Neural Voice for a spoken language.
 * Uses the user's preferred English voice for English, and automatically picks
 * a natural native neural voice for every other language.
 */
function resolveEdgeVoiceForLang(langCode, preferredEnglishVoice) {
  const norm = normalizeLanguageCode(langCode, 'en');
  if (norm === 'en' && preferredEnglishVoice) {
    return preferredEnglishVoice;
  }
  return getLanguageInfo(norm).edgeVoice;
}

/**
 * Choose which side of a vocabulary card should be spoken aloud.
 * Always prioritizes the foreign/learning language over the user's native language.
 */
function resolveSpeakTarget(entry, nativeLanguage) {
  if (!entry || !entry.text) return null;
  const nativeLang = normalizeLanguageCode(nativeLanguage, DEFAULT_NATIVE_LANGUAGE);
  const sourceLang = entry.sourceLang
    ? normalizeLanguageCode(entry.sourceLang, detectLanguage(entry.text))
    : detectLanguage(entry.text);
  const targetLang = entry.targetLang
    ? normalizeLanguageCode(entry.targetLang, '')
    : (entry.translation ? detectLanguage(entry.translation) : '');

  if (sameLanguageFamily(sourceLang, nativeLang)) {
    if (entry.status !== 'done' || !entry.translation) return null;
    return {
      text: entry.translation,
      lang: targetLang || detectLanguage(entry.translation)
    };
  }
  return {
    text: entry.text,
    lang: sourceLang
  };
}

function buildSystemPromptForTarget(targetLangCode) {
  const info = getLanguageInfo(targetLangCode);
  if (info.code === 'zh-CN') {
    return [
      '你是「词坞」的翻译引擎。把用户提供的外语文本翻译成自然、准确的简体中文。',
      '如果输入是一个单词或固定短语，给出最常用的中文释义（可标注词性），多个义项用「；」分隔。',
      '如果是句子或段落，忠实、通顺地翻译，保留原有的换行与段落结构。',
      '只输出译文本身，不要解释、不要加引号、不要复述原文。'
    ].join('\n');
  }
  if (info.code === 'zh-TW') {
    return [
      '你是「詞塢」的翻譯引擎。把用戶提供的文本翻譯成自然、準確的繁體中文。',
      '如果輸入是一個單詞或短語，給出最常用的繁體中文釋義（可標註詞性），多個義項用「；」分隔。',
      '如果是句子或段落，忠實、通順地翻譯，保留原有的換行與段落結構。',
      '只輸出譯文本身，不要解釋、不要加引號、不要複述原文。'
    ].join('\n');
  }
  if (info.code === 'en') {
    return [
      'You are WordDock’s translation engine. Translate the user’s text into natural, idiomatic English.',
      'If the input is a single word or short phrase, give the most natural English equivalent (separate common alternatives with " / ").',
      'If it is a sentence or paragraph, translate it accurately and fluently while preserving line breaks and paragraph structure.',
      'Output ONLY the English translation with no explanations, quotes, or original text.'
    ].join('\n');
  }
  return [
    `You are WordDock’s translation engine. Translate the user’s text into natural, idiomatic ${info.englishName} (${info.name}).`,
    `If the input is a single word or short phrase, give the most common ${info.englishName} translation.`,
    'If it is a sentence or paragraph, translate it faithfully and fluently while preserving line breaks and paragraph structure.',
    `Output ONLY the ${info.englishName} translation with no explanations, quotes, or original text.`
  ].join('\n');
}

module.exports = {
  SUPPORTED_LANGUAGES,
  DEFAULT_NATIVE_LANGUAGE,
  DEFAULT_COMPOSE_TARGET_LANGUAGE,
  normalizeLanguageCode,
  getLanguageInfo,
  sameLanguageFamily,
  hasTranslatableText,
  detectLanguage,
  resolveCaptureTargetLanguage,
  resolveEdgeVoiceForLang,
  resolveSpeakTarget,
  buildSystemPromptForTarget
};
