'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_SETTINGS, ENGINE_IDS, normalizeSettings } = require('./constants');
const { normalizeText, sanitizeSource } = require('./text');

function isoOr(value, fallback) {
  if (typeof value === 'string') {
    const time = Date.parse(value);
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return fallback;
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = normalizeText(raw.text);
  if (!text) return null;

  const now = new Date().toISOString();
  const createdAt = isoOr(raw.createdAt, now);
  const updatedAt = isoOr(raw.updatedAt, createdAt);
  const capturedAt = isoOr(raw.capturedAt, createdAt);

  let status = ['pending', 'done', 'error'].includes(raw.status)
    ? raw.status
    : 'done';
  let error = typeof raw.error === 'string' ? raw.error.slice(0, 500) : '';
  let translation =
    typeof raw.translation === 'string' ? raw.translation.trim() : '';

  if (status === 'done' && !translation) {
    status = 'error';
    error = error || '上次翻译没有返回结果，请重试';
  }
  if (status === 'pending') {
    // No translation job survives an app restart; make the entry retryable.
    status = 'error';
    error = error || '上次翻译未完成，请重试';
  }

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : null,
    text,
    translation,
    sourceLang: typeof raw.sourceLang === 'string' ? raw.sourceLang.trim() : '',
    targetLang: typeof raw.targetLang === 'string' ? raw.targetLang.trim() : '',
    status,
    error,
    provider: ENGINE_IDS.includes(raw.provider) ? raw.provider : 'free',
    source: sanitizeSource(raw.source),
    createdAt,
    updatedAt,
    capturedAt,
    starred: raw.starred === true
  };
}

function byCapturedAtDesc(a, b) {
  return Date.parse(b.capturedAt) - Date.parse(a.capturedAt);
}

class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.entriesFile = path.join(dataDir, 'entries.json');
    this.settingsFile = path.join(dataDir, 'settings.json');

    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

    this.entries = [];
    this.settings = normalizeSettings(DEFAULT_SETTINGS);

    this._loadSettings();
    this._loadEntries();
  }

  _readJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      console.error(`[worddock] 无法读取 ${file}: ${error.message}`);
      try {
        fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        /* ignore */
      }
      return fallback;
    }
  }

  _writeJson(file, value) {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    fs.renameSync(temp, file);
  }

  _loadSettings() {
    const loaded = this._readJson(this.settingsFile, null);
    this.settings = normalizeSettings(loaded || DEFAULT_SETTINGS);
    if (!fs.existsSync(this.settingsFile) || loaded === null) {
      this._writeJson(this.settingsFile, this.settings);
    }
  }

  _loadEntries() {
    const loaded = this._readJson(this.entriesFile, null);
    const list = Array.isArray(loaded)
      ? loaded
      : loaded && Array.isArray(loaded.entries)
        ? loaded.entries
        : [];
    const normalized = [];
    const seen = new Set();
    for (const raw of list) {
      const entry = normalizeEntry(raw);
      if (!entry || !entry.id || seen.has(entry.id)) continue;
      seen.add(entry.id);
      normalized.push(entry);
    }
    this.entries = normalized.sort(byCapturedAtDesc);
    if (!fs.existsSync(this.entriesFile)) {
      this.saveEntries();
    }
  }

  saveEntries() {
    this.entries.sort(byCapturedAtDesc);
    this._writeJson(this.entriesFile, {
      version: 1,
      entries: this.entries
    });
  }

  saveSettings() {
    this._writeJson(this.settingsFile, this.settings);
  }

  getEntries() {
    return this.entries.slice().sort(byCapturedAtDesc);
  }

  getEntry(id) {
    return this.entries.find((entry) => entry.id === id) || null;
  }

  findByText(text) {
    const normalized = normalizeText(text);
    return this.entries.find((entry) => entry.text === normalized) || null;
  }

  findByTextAndTarget(text, targetLang) {
    const normalized = normalizeText(text);
    const target = typeof targetLang === 'string' ? targetLang.trim() : '';
    return (
      this.entries.find(
        (entry) =>
          entry.text === normalized &&
          (!target || !entry.targetLang || entry.targetLang === target)
      ) || null
    );
  }

  addEntry(entry) {
    this.entries.unshift(entry);
    this.saveEntries();
    return entry;
  }

  updateEntry(id, patch) {
    const entry = this.getEntry(id);
    if (!entry) return null;
    Object.assign(entry, patch);
    entry.updatedAt = new Date().toISOString();
    this.saveEntries();
    return entry;
  }

  deleteEntry(id) {
    const before = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.id !== id);
    if (this.entries.length === before) return false;
    this.saveEntries();
    return true;
  }

  setStarred(id, starred) {
    const entry = this.getEntry(id);
    if (!entry) return null;
    entry.starred = starred === true;
    entry.updatedAt = new Date().toISOString();
    this.saveEntries();
    return entry;
  }

  getSettings() {
    return this.settings;
  }

  setSettings(settings) {
    this.settings = normalizeSettings(settings);
    this.saveSettings();
    return this.settings;
  }
}

module.exports = { Store, normalizeEntry, isoOr };
