(() => {
  'use strict';

  const HOST_ID = 'worddock-selection-host';
  const MAX_TEXT_LENGTH = 2000;
  const MIN_LATIN_RATIO = 0.35;
  const HOST_MARK = 'data-worddock-content-active';
  const HIGH_QUALITY_SPEECH_VOICES = [
    'Google US English',
    'Google UK English Female',
    'Google UK English Male',
    'Microsoft Aria Online (Natural) - English (United States)',
    'Microsoft Jenny Online (Natural) - English (United States)',
    'Microsoft Guy Online (Natural) - English (United States)',
    'Microsoft Aria Online (Natural) - English (United Kingdom)',
    'Microsoft Sonia Online (Natural) - English (United Kingdom)',
    'Microsoft Ryan Online (Natural) - English (United Kingdom)'
  ];
  const STANDARD_SPEECH_VOICES = [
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
    'Rishi',
    'Microsoft Zira - English (United States)',
    'Microsoft David - English (United States)',
    'Microsoft Mark - English (United States)',
    'Samantha'
  ];
  const NOVELTY_SPEECH_VOICES = new Set([
    'albert',
    'bad news',
    'bahh',
    'bells',
    'boing',
    'bubbles',
    'cellos',
    'fred',
    'good news',
    'jester',
    'junior',
    'kathy',
    'organ',
    'ralph',
    'superstar',
    'trinoids',
    'whisper',
    'wobble',
    'zarvox',
    'grandma',
    'grandpa',
    'eddy',
    'flo',
    'reed',
    'rocko',
    'sandy',
    'shelley'
  ]);

  if (document.documentElement.hasAttribute(HOST_MARK)) return;
  document.documentElement.setAttribute(HOST_MARK, '1');

  const CLOSE_TEXT = '×';

  const CSS = `
    :host { all: initial; }
    [hidden] { display: none !important; }

    .wd-root {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: block;
      pointer-events: none;
      color: #1e2b24;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC",
        "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif;
      font-size: 13px;
      font-style: normal;
      font-weight: 400;
      letter-spacing: normal;
      line-height: 1.5;
      text-align: left;
      text-transform: none;
      direction: ltr;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      -webkit-text-size-adjust: 100%;
      user-select: none;
    }

    .wd-root *,
    .wd-root *::before,
    .wd-root *::after {
      box-sizing: border-box;
    }

    .wd-bubble {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 2147483647;
      max-width: calc(100vw - 16px);
      pointer-events: auto;
      visibility: hidden;
      filter: drop-shadow(0 18px 30px rgba(15, 32, 24, 0.22));
    }

    .wd-pill,
    .wd-card {
      animation: wd-pop 0.16s ease-out both;
    }

    .wd-pill {
      display: flex;
      align-items: center;
      width: max-content;
      min-height: 40px;
      padding: 0 5px 0 7px;
      border-radius: 999px;
      background: #1f4636;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
      color: #f6f0e2;
    }

    .wd-pill-loading {
      gap: 8px;
      min-height: 36px;
      padding: 0 7px 0 13px;
    }

    .wd-send {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding: 0 7px 0 3px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.01em;
      white-space: nowrap;
      cursor: pointer;
      -webkit-appearance: none;
      appearance: none;
      transition: background 0.16s ease;
    }

    .wd-send:hover {
      background: rgba(255, 255, 255, 0.09);
    }

    .wd-send:active {
      background: rgba(255, 255, 255, 0.14);
    }

    .wd-speak {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 34px;
      padding: 0 7px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.01em;
      white-space: nowrap;
      cursor: pointer;
      -webkit-appearance: none;
      appearance: none;
      transition: background 0.16s ease;
    }

    .wd-speak:hover {
      background: rgba(255, 255, 255, 0.09);
    }

    .wd-speak.is-speaking {
      background: rgba(255, 255, 255, 0.17);
    }

    .wd-speak:disabled,
    .wd-btn:disabled {
      cursor: default;
      opacity: 0.55;
    }

    .wd-speak svg,
    .wd-btn svg {
      display: block;
      flex: 0 0 14px;
      width: 14px;
      height: 14px;
    }

    .wd-sep {
      flex: 0 0 1px;
      width: 1px;
      height: 18px;
      background: rgba(255, 255, 255, 0.18);
    }

    .wd-close {
      display: inline-flex;
      flex: 0 0 auto;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: #758078;
      font-family: inherit;
      font-size: 18px;
      font-weight: 400;
      line-height: 1;
      cursor: pointer;
      -webkit-appearance: none;
      appearance: none;
      transition: background 0.16s ease, color 0.16s ease;
    }

    .wd-close:hover {
      background: rgba(30, 43, 36, 0.06);
      color: #1e2b24;
    }

    .wd-pill .wd-close {
      color: rgba(246, 240, 226, 0.72);
    }

    .wd-pill .wd-close:hover {
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
    }

    .wd-mark {
      position: relative;
      display: inline-block;
      flex: 0 0 22px;
      width: 22px;
      height: 22px;
      border-radius: 7px;
      background: #25503d;
    }

    .wd-mark-lines {
      position: absolute;
      left: 4px;
      top: 5px;
      width: 8px;
      height: 2px;
      border-radius: 2px;
      background: #f5eedd;
      box-shadow: 0 4px 0 rgba(245, 238, 221, 0.8), 0 8px 0 rgba(245, 238, 221, 0.6);
    }

    .wd-mark-bar {
      position: absolute;
      right: 3px;
      top: 3px;
      width: 4px;
      height: 16px;
      border-radius: 2px;
      background: #e5d5b3;
    }

    .wd-mark-dot {
      position: absolute;
      right: 4.5px;
      top: 5.5px;
      width: 1.8px;
      height: 1.8px;
      border-radius: 50%;
      background: #d87752;
    }

    .wd-mark.is-light {
      background: transparent;
    }

    .wd-mark.is-light .wd-mark-lines {
      left: 2px;
      top: 5px;
      width: 11px;
      background: #f6f0e2;
      box-shadow: 0 4px 0 rgba(246, 240, 226, 0.78), 0 8px 0 rgba(246, 240, 226, 0.55);
    }

    .wd-mark.is-light .wd-mark-bar {
      right: 2px;
      background: #e5d5b3;
    }

    .wd-card {
      width: 372px;
      max-width: calc(100vw - 16px);
      padding: 13px 14px 12px;
      border: 1px solid rgba(30, 43, 36, 0.1);
      border-radius: 16px;
      background: #fbf7ee;
      color: #1e2b24;
    }

    .wd-head {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-bottom: 10px;
    }

    .wd-brand {
      font-family: "Songti SC", "STSong", "Noto Serif SC", "SimSun", "Iowan Old Style",
        "Palatino Linotype", Georgia, serif;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.06em;
      line-height: 1.2;
    }

    .wd-badge {
      margin-left: auto;
      padding: 3px 7px;
      border-radius: 99px;
      background: #e7efe8;
      color: #25503d;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }

    .wd-badge.is-error {
      background: rgba(178, 73, 48, 0.1);
      color: #a13e2a;
    }

    .wd-badge.is-warn {
      background: rgba(189, 138, 50, 0.13);
      color: #8a611c;
    }

    .wd-translation {
      margin: 0;
      max-height: min(230px, 38vh);
      overflow-y: auto;
      padding-right: 2px;
      color: #324037;
      font-size: 14px;
      line-height: 1.65;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      user-select: text;
      overscroll-behavior: contain;
    }

    .wd-translation::-webkit-scrollbar {
      width: 6px;
    }

    .wd-translation::-webkit-scrollbar-thumb {
      border-radius: 99px;
      background: rgba(30, 43, 36, 0.16);
    }

    .wd-original {
      display: -webkit-box;
      margin-top: 10px;
      padding-top: 9px;
      overflow: hidden;
      border-top: 1px solid rgba(30, 43, 36, 0.08);
      color: #8d968d;
      font-family: "Iowan Old Style", "Palatino Linotype", Georgia, serif;
      font-size: 12px;
      font-style: italic;
      line-height: 1.5;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      user-select: text;
    }

    .wd-foot {
      display: flex;
      justify-content: flex-end;
      gap: 7px;
      margin-top: 11px;
    }

    .wd-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 32px;
      padding: 0 12px;
      border: 0;
      border-radius: 9px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      -webkit-appearance: none;
      appearance: none;
      transition: background 0.16s ease, transform 0.16s ease;
    }

    .wd-btn-primary {
      background: #25503d;
      color: #fbf6ea;
    }

    .wd-btn-primary:hover {
      background: #2f6b52;
    }

    .wd-btn-primary:active {
      transform: translateY(1px);
    }

    .wd-btn-ghost {
      background: #e7efe8;
      color: #25503d;
    }

    .wd-btn-ghost:hover,
    .wd-btn-ghost.is-speaking {
      background: #d8e7dc;
    }

    .wd-btn-ghost:active {
      transform: translateY(1px);
    }

    .wd-spinner {
      flex: 0 0 14px;
      width: 14px;
      height: 14px;
      border: 2px solid rgba(246, 240, 226, 0.22);
      border-top-color: #f6f0e2;
      border-radius: 50%;
      animation: wd-spin 0.8s linear infinite;
    }

    .wd-loading-text {
      color: rgba(246, 240, 226, 0.92);
      font-size: 12.5px;
      font-weight: 500;
      white-space: nowrap;
    }

    .wd-error {
      padding: 9px 10px;
      border-radius: 9px;
      background: rgba(178, 73, 48, 0.06);
      color: #b24930;
      font-size: 12.5px;
      line-height: 1.65;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      user-select: text;
    }

    .wd-error-hint {
      margin-top: 8px;
      color: #8a948b;
      font-size: 11px;
      line-height: 1.55;
    }

    .wd-notice-title {
      margin: 1px 0 6px;
      font-family: "Songti SC", "STSong", "Noto Serif SC", "SimSun", serif;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 0.02em;
      line-height: 1.3;
    }

    .wd-notice-text {
      color: #566158;
      font-size: 12px;
      line-height: 1.65;
    }

    .wd-root button:focus-visible {
      outline: 2px solid rgba(255, 255, 255, 0.55);
      outline-offset: 2px;
    }

    .wd-card button:focus-visible {
      outline-color: rgba(47, 107, 82, 0.5);
    }

    @keyframes wd-pop {
      from {
        opacity: 0;
        transform: translateY(4px) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes wd-spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .wd-pill,
      .wd-card,
      .wd-spinner {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
      }
    }
  `;

  let host = null;
  let shadowRoot = null;
  let bubble = null;

  let mode = 'hidden';
  let currentText = '';
  let currentSource = null;
  let currentAnchor = null;
  let currentTranslation = '';
  let currentSourceLang = '';
  let currentTargetLang = '';
  let currentDuplicate = false;
  let currentError = '';

  let sequence = 0;
  let checkTimer = 0;
  let copyResetTimer = 0;
  let suppressCopyEvent = false;

  let currentUtterance = null;
  let speechState = 'idle';
  let speechErrorTimer = 0;
  let speechRequestSeq = 0;
  let speechWarmupUtterance = null;
  let sharedAudioContext = null;
  let activeAudioSource = null;
  let activeAudioElement = null;

  function normalizeText(value) {
    return String(value || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function looksEnglish(text) {
    const compact = text.replace(/\s+/g, '');
    if (!compact) return false;
    const letters = (compact.match(/[A-Za-z]/g) || []).length;
    if (letters < 2) return false;
    return letters / compact.length >= MIN_LATIN_RATIO;
  }

  function isChineseToEnglish(text) {
    const zh = String(text || '').match(/[\u4e00-\u9fff]/g);
    if (!zh || !zh.length) return false;
    const en = String(text || '').match(/[A-Za-z]/g);
    return zh.length * 3 >= (en ? en.length : 0);
  }

  function looksTranslatable(text) {
    const compact = String(text || '').replace(/\s+/g, '');
    if (!compact) return false;
    if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(compact)) {
      return true;
    }
    return /[A-Za-zÀ-ÖØ-öø-ÿ]{2,}/.test(compact);
  }

  function isNodeInHost(node) {
    if (!node) return false;
    if (node === host) return true;
    if (shadowRoot && (node === shadowRoot || shadowRoot.contains(node))) {
      return true;
    }
    return Boolean(host && host.contains(node));
  }

  function isNodeEditable(node) {
    if (!node) return false;
    const element =
      node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!element || !element.closest) return false;
    return Boolean(
      element.closest(
        'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'
      )
    );
  }

  function eventHitsHost(event) {
    if (!host) return false;
    if (typeof event.composedPath === 'function') {
      try {
        if (event.composedPath().includes(host)) return true;
      } catch {
        /* ignore */
      }
    }
    if (event.target === host) return true;
    return Boolean(
      event.target &&
        typeof host.contains === 'function' &&
        host.contains(event.target)
    );
  }

  function installStyles(root) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
      return;
    } catch {
      /* fall through to a style element */
    }
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
  }

  function el(tag, options = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(options)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') {
        node.className = value;
      } else if (key === 'text') {
        node.textContent = value;
      } else if (key === 'attrs') {
        for (const [name, attributeValue] of Object.entries(value)) {
          if (attributeValue !== undefined && attributeValue !== null && attributeValue !== false) {
            node.setAttribute(name, String(attributeValue));
          }
        }
      } else {
        node.setAttribute(key, String(value));
      }
    }
    appendChildren(node, children);
    return node;
  }

  function appendChildren(parent, children) {
    for (const child of children) {
      if (child === undefined || child === null || child === false) continue;
      if (Array.isArray(child)) {
        appendChildren(parent, child);
        continue;
      }
      if (typeof child === 'string' || typeof child === 'number') {
        parent.appendChild(document.createTextNode(String(child)));
        continue;
      }
      if (child instanceof Node) {
        parent.appendChild(child);
      }
    }
  }

  function buildMark(light = false) {
    return el(
      'span',
      {
        class: `wd-mark${light ? ' is-light' : ''}`,
        attrs: { 'aria-hidden': 'true' }
      },
      el('span', { class: 'wd-mark-lines' }),
      el('span', { class: 'wd-mark-bar' }),
      el('span', { class: 'wd-mark-dot' })
    );
  }

  function buildSpeakerIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const d of [
      'M4 9.2h3.4L11.4 5.6v12.8l-4-3.6H4z',
      'M14.6 9.1a4 4 0 0 1 0 5.8',
      'M17.2 6.5a7.6 7.6 0 0 1 0 11'
    ]) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function buildSpeakButton({ compact = false, label = '朗读' } = {}) {
    const button = el(
      'button',
      {
        class: compact ? 'wd-speak' : 'wd-btn wd-btn-ghost',
        type: 'button',
        attrs: {
          'data-wd-action': 'speak',
          'data-wd-label': label,
          'aria-label':
            label === '朗读' ? '朗读选中内容' : '朗读选中的原文',
          'aria-pressed': 'false',
          title: label === '朗读' ? '朗读选中内容' : '朗读选中的原文'
        }
      },
      buildSpeakerIcon(),
      el('span', { class: 'wd-speak-label' }, label)
    );
    return button;
  }

  function supportsSpeech() {
    return Boolean(
      typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof window.SpeechSynthesisUtterance === 'function'
    );
  }

  function supportsWebAudio() {
    return Boolean(
      typeof window !== 'undefined' &&
        (typeof window.AudioContext === 'function' ||
          typeof window.webkitAudioContext === 'function')
    );
  }

  function unlockAudioContext() {
    if (!supportsWebAudio()) return null;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
        sharedAudioContext = new Ctor();
      }
      if (sharedAudioContext.state === 'suspended') {
        sharedAudioContext.resume().catch(() => {});
      }
      return sharedAudioContext;
    } catch {
      return null;
    }
  }

  function base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function clearSpeechErrorTimer() {
    if (speechErrorTimer) {
      clearTimeout(speechErrorTimer);
      speechErrorTimer = 0;
    }
  }

  function updateSpeechUi() {
    if (!bubble) return;
    for (const button of bubble.querySelectorAll('[data-wd-action="speak"]')) {
      const labelNode = button.querySelector('.wd-speak-label');
      const baseLabel = button.getAttribute('data-wd-label') || '朗读';
      let labelText = baseLabel;
      let ariaLabel =
        baseLabel === '朗读' ? '朗读选中内容' : '朗读选中的原文';
      let title = ariaLabel;
      let pressed = false;

      if (speechState === 'preparing') {
        labelText = '准备中';
        ariaLabel = '取消朗读';
        title = '正在准备朗读…';
        pressed = true;
      } else if (speechState === 'speaking') {
        labelText = '停止';
        ariaLabel = '停止朗读';
        title = ariaLabel;
        pressed = true;
      } else if (speechState === 'error') {
        labelText = '朗读失败';
        ariaLabel = '朗读失败，请重试';
        title = ariaLabel;
      }

      if (labelNode) labelNode.textContent = labelText;
      button.disabled = false;
      button.title = title;
      button.setAttribute('aria-label', ariaLabel);
      button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      button.classList.toggle(
        'is-speaking',
        speechState === 'speaking' || speechState === 'preparing'
      );
      button.dataset.speech = speechState;
    }
    if (currentAnchor) positionBubble();
  }

  function scheduleSpeechErrorReset() {
    clearSpeechErrorTimer();
    speechErrorTimer = setTimeout(() => {
      speechErrorTimer = 0;
      if (speechState === 'error') {
        speechState = 'idle';
        updateSpeechUi();
      }
    }, 1800);
  }

  function stopSpeech() {
    speechRequestSeq += 1;
    clearSpeechErrorTimer();
    const wasSpeaking = speechState === 'speaking';
    const utterance = currentUtterance;
    currentUtterance = null;
    speechState = 'idle';

    if (activeAudioSource) {
      const src = activeAudioSource;
      activeAudioSource = null;
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        /* ignore */
      }
    }

    if (activeAudioElement) {
      const audio = activeAudioElement;
      activeAudioElement = null;
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.src = '';
      } catch {
        /* ignore */
      }
    }

    if ((wasSpeaking || utterance) && supportsSpeech()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
      speechWarmupUtterance = null;
    }
    updateSpeechUi();
  }

  function pickEnglishVoice(voices) {
    const english = (Array.isArray(voices) ? voices : []).filter(
      (voice) =>
        voice &&
        typeof voice.lang === 'string' &&
        /^en(?:[-_]|$)/i.test(voice.lang)
    );
    if (!english.length) return null;

    // 1. Prefer high-quality neural / cloud voices built into Chrome & Edge.
    for (const preferred of HIGH_QUALITY_SPEECH_VOICES) {
      const target = preferred.toLowerCase();
      const match = english.find(
        (voice) => voice.name.toLowerCase() === target
      );
      if (match) return match;
    }

    // 2. Next prefer macOS/OS Premium, Enhanced, or Natural voices.
    const enhanced = english.find((voice) =>
      /\((?:Premium|Enhanced|Natural)\)/i.test(voice.name)
    );
    if (enhanced) return enhanced;

    // 3. Any non-novelty remote neural voice exposed by the browser.
    const remoteNatural = english.find((voice) => {
      const simple = voice.name.toLowerCase().replace(/\s*\(.*\)$/, '');
      return voice.localService === false && !NOVELTY_SPEECH_VOICES.has(simple);
    });
    if (remoteNatural) return remoteNatural;

    // 4. Fall back to known standard system voices, avoiding novelty voices.
    for (const standard of STANDARD_SPEECH_VOICES) {
      const target = standard.toLowerCase();
      const match = english.find(
        (voice) =>
          voice.name.toLowerCase() === target ||
          voice.name.toLowerCase().startsWith(`${target} (`)
      );
      if (match) return match;
    }

    const natural = english.find((voice) => {
      const simple = voice.name
        .toLowerCase()
        .replace(/\s*\(.*\)$/, '');
      return !NOVELTY_SPEECH_VOICES.has(simple);
    });
    return natural || null;
  }

  function warmSpeechVoices() {
    if (!supportsSpeech()) return;
    try {
      if ((window.speechSynthesis.getVoices() || []).length) return;
    } catch {
      return;
    }
    if (speechWarmupUtterance) return;
    try {
      // A silent utterance makes Chrome load its local voice list quickly.
      // Voices are otherwise hidden for a couple of seconds after page load.
      const warm = new SpeechSynthesisUtterance(' ');
      warm.lang = 'en-US';
      warm.volume = 0;
      warm.rate = 2;
      speechWarmupUtterance = warm;
      warm.onend = () => {
        if (speechWarmupUtterance === warm) speechWarmupUtterance = null;
      };
      warm.onerror = () => {
        if (speechWarmupUtterance === warm) speechWarmupUtterance = null;
      };
      window.speechSynthesis.speak(warm);
    } catch {
      speechWarmupUtterance = null;
    }
  }

  async function waitForSpeechVoices(timeoutMs = 2500) {
    if (!supportsSpeech()) return [];
    let voices = [];
    try {
      voices = window.speechSynthesis.getVoices() || [];
    } catch {
      voices = [];
    }
    if (voices.length) return voices;

    warmSpeechVoices();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      try {
        voices = window.speechSynthesis.getVoices() || [];
      } catch {
        voices = [];
      }
      if (voices.length) return voices;
    }
    return voices;
  }

  async function playWithAudioBuffer(audioBase64, mimeType, requestSeq, requestedText) {
    const ctx = unlockAudioContext();
    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const arrayBuffer = base64ToArrayBuffer(audioBase64);
        const decoded = await ctx.decodeAudioData(arrayBuffer);
        if (requestSeq !== speechRequestSeq) {
          return true;
        }
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        source.connect(ctx.destination);
        activeAudioSource = source;
        speechState = 'speaking';
        updateSpeechUi();
        source.onended = () => {
          if (activeAudioSource !== source) return;
          activeAudioSource = null;
          speechState = 'idle';
          updateSpeechUi();
        };
        source.start(0);
        return true;
      } catch {
        /* fall through to HTMLAudioElement */
      }
    }

    try {
      const audio = new Audio(`data:${mimeType || 'audio/mpeg'};base64,${audioBase64}`);
      activeAudioElement = audio;
      speechState = 'speaking';
      updateSpeechUi();
      audio.onended = () => {
        if (activeAudioElement !== audio) return;
        activeAudioElement = null;
        speechState = 'idle';
        updateSpeechUi();
      };
      audio.onerror = () => {
        if (activeAudioElement !== audio) return;
        activeAudioElement = null;
        speechState = 'error';
        updateSpeechUi();
        scheduleSpeechErrorReset();
      };
      await audio.play();
      return true;
    } catch {
      if (activeAudioElement) {
        activeAudioElement = null;
      }
      return false;
    }
  }

  function pickVoiceForLang(voices, langTag = 'en-US') {
    const list = Array.isArray(voices) ? voices : [];
    const base = String(langTag || 'en-US').toLowerCase().split(/[-_]/)[0];
    if (base === 'en') return pickEnglishVoice(list);
    const exact = list.find(
      (v) => v && typeof v.lang === 'string' && v.lang.toLowerCase() === String(langTag).toLowerCase()
    );
    if (exact) return exact;
    const sameBase = list.find(
      (v) => v && typeof v.lang === 'string' && v.lang.toLowerCase().startsWith(`${base}`)
    );
    return sameBase || pickEnglishVoice(list);
  }

  async function speakWithBrowserSpeech(requestSeq, requestedText, rate = 1.0, langTag = 'en-US') {
    if (!supportsSpeech()) {
      speechState = 'error';
      updateSpeechUi();
      scheduleSpeechErrorReset();
      return;
    }

    const voices = await waitForSpeechVoices();
    if (requestSeq !== speechRequestSeq) {
      return;
    }

    const voice = pickVoiceForLang(voices, langTag);
    const utterance = new SpeechSynthesisUtterance(requestedText);
    utterance.lang = (voice && voice.lang) || langTag || 'en-US';
    const numericRate = Number(rate);
    utterance.rate =
      Number.isFinite(numericRate) && numericRate >= 0.5 && numericRate <= 2
        ? numericRate
        : 1.0;
    utterance.pitch = 1;
    if (voice) utterance.voice = voice;

    currentUtterance = utterance;
    speechState = 'speaking';
    updateSpeechUi();

    utterance.onend = () => {
      if (currentUtterance !== utterance) return;
      currentUtterance = null;
      speechState = 'idle';
      updateSpeechUi();
    };
    utterance.onerror = () => {
      if (currentUtterance !== utterance) return;
      currentUtterance = null;
      speechState = 'error';
      updateSpeechUi();
      scheduleSpeechErrorReset();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      if (currentUtterance === utterance) {
        currentUtterance = null;
        speechState = 'error';
        updateSpeechUi();
        scheduleSpeechErrorReset();
      }
    }
  }

  async function toggleSpeech() {
    if (!currentText) return;
    if (speechState === 'speaking' || speechState === 'preparing') {
      stopSpeech();
      return;
    }

    const useTranslated =
      mode === 'result' &&
      currentTranslation &&
      ((currentSourceLang && currentTargetLang && isChineseToEnglish(currentText)) ||
        (!currentSourceLang && isChineseToEnglish(currentText)));
    const requestedText = useTranslated ? currentTranslation : currentText;
    const requestedLang = useTranslated ? currentTargetLang : currentSourceLang;
    if (!requestedText) return;

    clearSpeechErrorTimer();
    unlockAudioContext();
    const requestSeq = ++speechRequestSeq;
    speechState = 'preparing';
    updateSpeechUi();

    let desktopTts = null;
    try {
      desktopTts = await sendCapture({
        type: 'WORDDOCK_TTS',
        text: requestedText,
        lang: requestedLang || undefined
      });
    } catch {
      desktopTts = null;
    }

    if (requestSeq !== speechRequestSeq) {
      return;
    }

    if (desktopTts && desktopTts.ok) {
      if (desktopTts.mode === 'audio' && desktopTts.audioBase64) {
        const played = await playWithAudioBuffer(
          desktopTts.audioBase64,
          desktopTts.mimeType,
          requestSeq,
          requestedText
        );
        if (played) return;
      } else if (desktopTts.mode === 'browser') {
        await speakWithBrowserSpeech(
          requestSeq,
          requestedText,
          desktopTts.rate,
          desktopTts.lang || 'en-US'
        );
        return;
      }
    }

    // Fallback smoothly to browser speechSynthesis when WordDock is offline,
    // network fails, or audio playback cannot start.
    await speakWithBrowserSpeech(
      requestSeq,
      requestedText,
      (desktopTts && desktopTts.rate) || 1.0,
      (desktopTts && desktopTts.lang) || 'en-US'
    );
  }

  function buildClose() {
    return el(
      'button',
      {
        class: 'wd-close',
        type: 'button',
        attrs: {
          'data-wd-action': 'close',
          'aria-label': '关闭词坞浮框',
          title: '关闭'
        }
      },
      CLOSE_TEXT
    );
  }

  function buildHead(badgeText, badgeClass = '') {
    return el(
      'div',
      { class: 'wd-head' },
      buildMark(false),
      el('span', { class: 'wd-brand' }, '词坞'),
      el(
        'span',
        { class: `wd-badge${badgeClass ? ` ${badgeClass}` : ''}` },
        badgeText
      ),
      buildClose()
    );
  }

  function buildIdle() {
    return el(
      'div',
      { class: 'wd-pill' },
      el(
        'button',
        {
          class: 'wd-send',
          type: 'button',
          attrs: {
            'data-wd-action': 'send',
            title: '翻译并存入词坞'
          }
        },
        buildMark(true),
        el('span', { class: 'wd-send-text' }, '发送到词坞')
      ),
      el('span', { class: 'wd-sep', attrs: { 'aria-hidden': 'true' } }),
      buildSpeakButton({ compact: true, label: '朗读' }),
      buildClose()
    );
  }

  function buildLoading() {
    return el(
      'div',
      {
        class: 'wd-pill wd-pill-loading',
        attrs: { role: 'status' }
      },
      el('span', { class: 'wd-spinner', attrs: { 'aria-hidden': 'true' } }),
      el('span', { class: 'wd-loading-text' }, '正在翻译…'),
      buildClose()
    );
  }

  function buildResult() {
    const zhToEn = isChineseToEnglish(currentText);
    const copyLabel = zhToEn ? '复制英文' : '复制译文';
    const card = el(
      'div',
      { class: 'wd-card' },
      buildHead(currentDuplicate ? '已在词坞' : '已存入'),
      el(
        'div',
        {
          class: 'wd-translation',
          attrs: { lang: zhToEn ? 'en' : 'zh-CN', tabindex: '0' }
        },
        currentTranslation
      ),
      currentText
        ? el(
            'div',
            { class: 'wd-original', attrs: { lang: zhToEn ? 'zh-CN' : 'en' } },
            currentText
          )
        : null,
      el(
        'div',
        { class: 'wd-foot' },
        buildSpeakButton({ label: zhToEn ? '朗读英文' : '朗读原文' }),
        el(
          'button',
          {
            class: 'wd-btn wd-btn-primary',
            type: 'button',
            attrs: { 'data-wd-action': 'copy', 'data-wd-copy-label': copyLabel }
          },
          copyLabel
        )
      )
    );
    return card;
  }

  function buildError() {
    const zhToEn = isChineseToEnglish(currentText);
    return el(
      'div',
      { class: 'wd-card' },
      buildHead('翻译失败', 'is-error'),
      el('div', { class: 'wd-error', attrs: { lang: 'zh-CN' } }, currentError || '翻译失败，请稍后重试。'),
      el(
        'div',
        { class: 'wd-error-hint' },
        '确认词坞已打开后重试；也可以在词坞设置里切换翻译引擎。'
      ),
      currentText
        ? el(
            'div',
            { class: 'wd-original', attrs: { lang: zhToEn ? 'zh-CN' : 'en' } },
            currentText
          )
        : null,
      el(
        'div',
        { class: 'wd-foot' },
        !zhToEn ? buildSpeakButton({ label: '朗读原文' }) : null,
        el(
          'button',
          {
            class: 'wd-btn wd-btn-primary',
            type: 'button',
            attrs: { 'data-wd-action': 'retry' }
          },
          '重试'
        )
      )
    );
  }

  function buildNotice() {
    return el(
      'div',
      { class: 'wd-card' },
      buildHead('内容过长', 'is-warn'),
      el('div', { class: 'wd-notice-title' }, '选中的内容太长了'),
      el(
        'div',
        { class: 'wd-notice-text' },
        `请分段选择（最多 ${MAX_TEXT_LENGTH} 字符），再用浮框翻译。`
      ),
      currentText
        ? el('div', { class: 'wd-original', attrs: { lang: 'en' } }, currentText)
        : null
    );
  }

  function markupForMode() {
    if (mode === 'idle') return buildIdle();
    if (mode === 'loading') return buildLoading();
    if (mode === 'result') return buildResult();
    if (mode === 'error') return buildError();
    if (mode === 'notice') return buildNotice();
    return null;
  }

  function hostMountTarget() {
    const fullscreen = document.fullscreenElement;
    const mediaFullscreen =
      fullscreen &&
      ['VIDEO', 'AUDIO', 'IMG', 'CANVAS', 'IFRAME'].includes(
        fullscreen.tagName
      );
    return fullscreen && !mediaFullscreen
      ? fullscreen
      : document.documentElement;
  }

  function ensureHost() {
    if (!host) {
      host = document.createElement('worddock-root');
      host.id = HOST_ID;
      host.style.cssText =
        'all: initial; display: block; position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483647;';
      shadowRoot = host.attachShadow({ mode: 'open' });
      installStyles(shadowRoot);

      const root = el('div', { class: 'wd-root' });
      bubble = el('div', {
        class: 'wd-bubble',
        attrs: {
          role: 'dialog',
          'aria-label': '词坞划词翻译',
          'aria-live': 'polite'
        }
      });
      bubble.hidden = true;
      root.appendChild(bubble);
      shadowRoot.appendChild(root);

      bubble.addEventListener('click', handleBubbleClick);
      for (const type of [
        'pointerdown',
        'pointerup',
        'mousedown',
        'mouseup',
        'click',
        'dblclick',
        'contextmenu'
      ]) {
        bubble.addEventListener(type, (event) => event.stopPropagation());
      }
      bubble.addEventListener(
        'wheel',
        (event) => {
          const scroller = event.target && event.target.closest
            ? event.target.closest('.wd-translation')
            : null;
          if (scroller && scroller.scrollHeight > scroller.clientHeight) {
            event.stopPropagation();
          }
        },
        { passive: true }
      );
    }

    const target = hostMountTarget();
    if (host.parentNode !== target) {
      target.appendChild(host);
    }
    return host;
  }

  function positionBubble() {
    if (!bubble || bubble.hidden || !currentAnchor) return;
    bubble.style.visibility = 'hidden';
    bubble.style.left = '0px';
    bubble.style.top = '0px';
    const rect = bubble.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const margin = 8;
    const gap = 10;
    const anchor = currentAnchor;

    let left =
      anchor.left +
      (anchor.right - anchor.left) / 2 -
      rect.width / 2;
    left = Math.max(
      margin,
      Math.min(left, viewportWidth - rect.width - margin)
    );

    let top = anchor.top - rect.height - gap;
    if (top < margin) {
      top = anchor.bottom + gap;
    }
    top = Math.max(
      margin,
      Math.min(top, viewportHeight - rect.height - margin)
    );

    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
    bubble.style.visibility = 'visible';
  }

  function renderBubble() {
    if (!bubble) return;
    if (mode === 'hidden') {
      bubble.hidden = true;
      bubble.replaceChildren();
      return;
    }
    const content = markupForMode();
    if (!content) {
      bubble.hidden = true;
      bubble.replaceChildren();
      return;
    }
    bubble.replaceChildren(content);
    bubble.hidden = false;
    bubble.dataset.mode = mode;
    positionBubble();
  }

  function clearState() {
    mode = 'hidden';
    currentText = '';
    currentSource = null;
    currentAnchor = null;
    currentTranslation = '';
    currentSourceLang = '';
    currentTargetLang = '';
    currentDuplicate = false;
    currentError = '';
  }

  function hideBubble() {
    stopSpeech();
    if (checkTimer) {
      clearTimeout(checkTimer);
      checkTimer = 0;
    }
    if (copyResetTimer) {
      clearTimeout(copyResetTimer);
      copyResetTimer = 0;
    }
    sequence += 1;
    clearState();
    if (bubble) {
      bubble.hidden = true;
      bubble.replaceChildren();
    }
  }

  function showCandidate(info) {
    ensureHost();
    if (
      bubble &&
      !bubble.hidden &&
      currentText === info.text
    ) {
      return;
    }

    stopSpeech();
    warmSpeechVoices();
    sequence += 1;
    if (copyResetTimer) {
      clearTimeout(copyResetTimer);
      copyResetTimer = 0;
    }
    currentText = info.text;
    currentSource = {
      title: document.title || '',
      url: location.href
    };
    currentAnchor = info.rect;
    currentTranslation = '';
    currentDuplicate = false;
    currentError = '';
    mode = info.tooLong ? 'notice' : 'idle';
    renderBubble();
  }

  function selectionAnchor(range) {
    let rects = [];
    try {
      rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      );
    } catch {
      rects = [];
    }
    if (rects.length === 0) {
      const rect = range.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) rects = [rect];
    }
    if (rects.length === 0) return null;

    const visible = rects.filter(
      (rect) =>
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth
    );
    const rect = visible[visible.length - 1] || rects[rects.length - 1];
    if (!rect) return null;
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom
    };
  }

  function getCandidate() {
    if (document.designMode === 'on') return null;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return null;
    }
    if (isNodeInHost(selection.anchorNode) || isNodeInHost(selection.focusNode)) {
      return null;
    }
    if (
      isNodeEditable(selection.anchorNode) ||
      isNodeEditable(selection.focusNode)
    ) {
      return null;
    }

    const text = normalizeText(selection.toString());
    if (!text || !looksTranslatable(text)) return null;

    const range = selection.getRangeAt(0);
    const rect = selectionAnchor(range);
    if (!rect) return null;

    return {
      text,
      rect,
      tooLong: text.length > MAX_TEXT_LENGTH
    };
  }

  function checkSelection() {
    try {
      const candidate = getCandidate();
      if (!candidate) return;
      showCandidate(candidate);
    } catch {
      /* Never break the page because of a selection check. */
    }
  }

  function scheduleCheck(delay = 20) {
    if (checkTimer) clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      checkTimer = 0;
      checkSelection();
    }, delay);
  }

  function friendlySendError(error) {
    const message =
      (error && error.message) || '发送失败，请稍后重试。';
    if (
      /extension context invalidated/i.test(message) ||
      /reading 'sendMessage'/i.test(message)
    ) {
      return '扩展已更新，请刷新当前网页后重试。';
    }
    if (/receiving end does not exist|message port closed/i.test(message)) {
      return '扩展暂时没有响应，请刷新当前网页后重试。';
    }
    return message;
  }

  function sendCapture(message) {
    return new Promise((resolve, reject) => {
      if (
        typeof chrome === 'undefined' ||
        !chrome.runtime ||
        typeof chrome.runtime.sendMessage !== 'function'
      ) {
        reject(new Error('Extension context invalidated'));
        return;
      }
      try {
        chrome.runtime.sendMessage(message, (response) => {
          const lastError = chrome.runtime && chrome.runtime.lastError;
          if (lastError) {
            reject(new Error(lastError.message || '无法连接扩展后台。'));
            return;
          }
          resolve(response);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function showError(message) {
    mode = 'error';
    currentError = message || '翻译失败，请稍后重试。';
    currentTranslation = '';
    renderBubble();
  }

  function startRequest() {
    if (!currentText) return;
    stopSpeech();
    const seq = ++sequence;
    mode = 'loading';
    currentError = '';
    renderBubble();

    sendCapture({
      type: 'WORDDOCK_CAPTURE',
      text: currentText,
      source: currentSource
    })
      .then((response) => {
        if (seq !== sequence || !bubble || bubble.hidden) return;
        if (!response) {
          showError('没有收到词坞的响应，请稍后重试。');
          return;
        }
        if (response.ok !== true) {
          showError(response.message || '发送失败，请稍后重试。');
          return;
        }
        const entry = response.entry;
        if (!entry) {
          showError('词坞没有返回翻译结果。');
          return;
        }
        if (
          entry.status === 'done' &&
          typeof entry.translation === 'string' &&
          entry.translation.trim()
        ) {
          currentTranslation = entry.translation;
          currentSourceLang = entry.sourceLang || '';
          currentTargetLang = entry.targetLang || '';
          currentDuplicate = response.duplicate === true;
          currentError = '';
          mode = 'result';
          renderBubble();
          return;
        }
        if (entry.status === 'error') {
          showError(entry.error || '翻译失败，请稍后重试。');
          return;
        }
        showError('翻译还在进行，请稍后在词坞里查看。');
      })
      .catch((error) => {
        if (seq !== sequence || !bubble || bubble.hidden) return;
        showError(friendlySendError(error));
      });
  }

  function copyText(text) {
    return new Promise((resolve) => {
      if (!text) {
        resolve(false);
        return;
      }

      const tryFallback = () => {
        const selection = window.getSelection();
        let savedRange = null;
        if (selection && selection.rangeCount > 0) {
          try {
            savedRange = selection.getRangeAt(0).cloneRange();
          } catch {
            savedRange = null;
          }
        }
        const active =
          (shadowRoot && shadowRoot.activeElement) || document.activeElement;

        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('data-worddock-clipboard', '1');
        textarea.style.cssText =
          'position: fixed; left: -9999px; top: 0; width: 1px; height: 1px; opacity: 0;';
        document.body.appendChild(textarea);
        suppressCopyEvent = true;
        let copied = false;
        try {
          textarea.select();
          textarea.setSelectionRange(0, textarea.value.length);
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        } finally {
          suppressCopyEvent = false;
          textarea.remove();
        }
        if (savedRange) {
          try {
            selection.removeAllRanges();
            selection.addRange(savedRange);
          } catch {
            /* ignore */
          }
        }
        if (active && typeof active.focus === 'function') {
          try {
            active.focus({ preventScroll: true });
          } catch {
            /* ignore */
          }
        }
        resolve(copied);
      };

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          () => resolve(true),
          () => tryFallback()
        );
      } else {
        tryFallback();
      }
    });
  }

  function handleBubbleClick(event) {
    const actionNode =
      event.target && event.target.closest
        ? event.target.closest('[data-wd-action]')
        : null;
    if (!actionNode) return;
    const action = actionNode.getAttribute('data-wd-action');

    if (action === 'close') {
      hideBubble();
      return;
    }
    if (action === 'send' || action === 'retry') {
      startRequest();
      return;
    }
    if (action === 'speak') {
      toggleSpeech();
      return;
    }
    if (action === 'copy') {
      if (!currentTranslation) return;
      const defaultLabel = actionNode.getAttribute('data-wd-copy-label') || '复制译文';
      copyText(currentTranslation).then((copied) => {
        if (!actionNode.isConnected) return;
        actionNode.textContent = copied ? '已复制' : '复制失败';
        if (copyResetTimer) clearTimeout(copyResetTimer);
        copyResetTimer = setTimeout(() => {
          if (actionNode.isConnected) actionNode.textContent = defaultLabel;
        }, 1600);
      });
    }
  }

  function handlePointerDown(event) {
    if (eventHitsHost(event)) return;
    hideBubble();
  }

  function handleMouseUp(event) {
    if (event.button !== 0) return;
    if (eventHitsHost(event)) return;
    scheduleCheck(20);
  }

  function handleKeyUp(event) {
    if (eventHitsHost(event)) return;
    const key = event.key;
    const isSelectionKey =
      key === 'Shift' ||
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'Home' ||
      key === 'End' ||
      ((event.metaKey || event.ctrlKey) && key.toLowerCase() === 'a');
    if (isSelectionKey) scheduleCheck(30);
  }

  function handleCopyEvent(event) {
    if (suppressCopyEvent) return;
    if (eventHitsHost(event)) return;
    scheduleCheck(0);
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape' && bubble && !bubble.hidden) {
      hideBubble();
    }
  }

  function handleScroll(event) {
    if (eventHitsHost(event)) return;
    hideBubble();
  }

  function handleResize() {
    hideBubble();
  }

  function handleFullscreenChange() {
    if (!host) return;
    hideBubble();
    ensureHost();
  }

  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('mouseup', handleMouseUp, true);
  document.addEventListener('keyup', handleKeyUp, true);
  document.addEventListener('copy', handleCopyEvent, true);
  document.addEventListener('keydown', handleKeyDown, true);
  document.addEventListener('fullscreenchange', handleFullscreenChange, true);
  window.addEventListener('scroll', handleScroll, true);
  window.addEventListener('resize', handleResize, { passive: true });
  // Kick off Chrome's asynchronous voice-list discovery as soon as the page
  // loads. The list is used only when the user asks to read a selection.
  if (supportsSpeech()) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      /* ignore */
    }
  }
})();
