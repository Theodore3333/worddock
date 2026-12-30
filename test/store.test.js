'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Store, normalizeEntry } = require('../src/main/store');

function tempDataDir(name) {
  const root = path.resolve(__dirname, '..', '.test-userdata');
  fs.mkdirSync(root, { recursive: true });
  return fs.mkdtempSync(path.join(root, `unit-${name}-`));
}

function entry(overrides = {}) {
  const now = new Date().toISOString();
  return {
    id: overrides.id || `id-${Math.random()}`,
    text: 'The quiet library',
    translation: '安静的图书馆',
    status: 'done',
    error: '',
    provider: 'free',
    source: {
      title: 'Article',
      url: 'https://example.com/a',
      domain: 'example.com'
    },
    createdAt: now,
    updatedAt: now,
    capturedAt: now,
    starred: false,
    ...overrides
  };
}

test('store creates data files and defaults to free, right, expanded', () => {
  const dir = tempDataDir('defaults');
  const store = new Store(dir);
  assert.ok(fs.existsSync(path.join(dir, 'settings.json')));
  assert.ok(fs.existsSync(path.join(dir, 'entries.json')));
  assert.equal(store.getSettings().engine, 'free');
  assert.equal(store.getSettings().side, 'right');
  assert.equal(store.getSettings().collapsed, false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('store adds, finds, updates, stars and deletes entries', () => {
  const dir = tempDataDir('crud');
  const store = new Store(dir);
  const saved = store.addEntry(entry({ id: 'one', text: 'Hello world' }));
  assert.equal(store.getEntry('one').id, saved.id);
  assert.equal(store.findByText('Hello world').id, 'one');
  assert.equal(store.findByText('  Hello   world ').id, 'one');
  assert.equal(store.findByText('Another sentence'), null);

  store.updateEntry('one', { translation: '你好，世界', status: 'done' });
  assert.equal(store.getEntry('one').translation, '你好，世界');
  assert.equal(store.setStarred('one', true).starred, true);
  assert.equal(store.deleteEntry('one'), true);
  assert.equal(store.deleteEntry('one'), false);
  assert.equal(store.getEntry('one'), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('entries are ordered by most recent capture', () => {
  const dir = tempDataDir('order');
  const store = new Store(dir);
  store.addEntry(entry({ id: 'old', capturedAt: '2025-01-01T00:00:00.000Z' }));
  store.addEntry(entry({ id: 'new', capturedAt: '2025-06-01T00:00:00.000Z' }));
  assert.deepEqual(
    store.getEntries().map((item) => item.id),
    ['new', 'old']
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('pending entries from a previous run become retryable errors', () => {
  const normalized = normalizeEntry(entry({ status: 'pending', translation: '' }));
  assert.equal(normalized.status, 'error');
  assert.equal(normalized.error, '上次翻译未完成，请重试');
});

test('invalid source and provider values are normalized', () => {
  const normalized = normalizeEntry(
    entry({
      provider: 'evil',
      source: { title: 'x', url: 'javascript:alert(1)' }
    })
  );
  assert.equal(normalized.provider, 'free');
  assert.equal(normalized.source.url, '');
});

test('settings persist across store reloads and are clamped', () => {
  const dir = tempDataDir('settings');
  const store = new Store(dir);
  const next = store.setSettings({
    engine: 'deepseek',
    side: 'left',
    width: 9999,
    collapsed: true,
    providers: {
      deepseek: { apiKey: '  secret-key  ' }
    }
  });
  assert.equal(next.width, 720);
  assert.equal(next.providers.deepseek.apiKey, 'secret-key');
  assert.equal(next.providers.deepseek.baseURL, 'https://api.deepseek.com');
  // Unspecified provider values are retained from defaults.
  assert.equal(next.providers.openai.model, 'gpt-4o-mini');

  const reloaded = new Store(dir);
  assert.equal(reloaded.getSettings().engine, 'deepseek');
  assert.equal(reloaded.getSettings().side, 'left');
  assert.equal(reloaded.getSettings().collapsed, true);
  assert.equal(reloaded.getSettings().providers.deepseek.apiKey, 'secret-key');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('corrupt JSON is moved aside and the store recovers', () => {
  const dir = tempDataDir('corrupt');
  fs.writeFileSync(path.join(dir, 'entries.json'), '{ bad json');
  const store = new Store(dir);
  assert.deepEqual(store.getEntries(), []);
  const corrupt = fs.readdirSync(dir).find((name) => name.startsWith('entries.json.corrupt-'));
  assert.ok(corrupt);
  fs.rmSync(dir, { recursive: true, force: true });
});
