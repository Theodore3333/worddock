import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screenshots = path.join(root, 'docs', 'screenshots');
const userData = path.join(root, '.test-userdata', `e2e-${Date.now()}`);
fs.mkdirSync(screenshots, { recursive: true });
fs.mkdirSync(userData, { recursive: true });

const SHOTS = {
  empty: '01-empty.png',
  list: '02-list.png',
  settings: '03-settings.png',
  settingsAi: '04-settings-ai.png',
  listedGuide: '05-extension-guide.png',
  left: '06-left-dock.png',
  collapsed: '07-collapsed.png',
  relaunch: '08-relaunch.png'
};

let current = null;
let activeBridgePort = null;

async function launchApp() {
  const env = { ...process.env, WORDDOCK_USER_DATA: userData };
  delete env.ELECTRON_RUN_AS_NODE;

  const app = await electron.launch({
    executablePath: require('electron'),
    // The development sandbox on this machine cannot initialize Chromium's
    // own sandbox; normal desktop launches do not pass these flags.
    args: ['--no-sandbox', '--disable-gpu', '.'],
    cwd: root,
    env
  });

  const page = await app.firstWindow();
  page.on('console', (message) => {
    if (message.type() === 'error') {
      console.log('[renderer console]', message.text());
    }
  });
  page.on('pageerror', (error) => {
    console.log('[renderer pageerror]', error.message);
  });

  await page.waitForFunction(
    () => !document.getElementById('app').classList.contains('is-loading'),
    null,
    { timeout: 20000 }
  );
  activeBridgePort = (
    await page.evaluate(() => window.worddock.getState())
  ).meta.port;
  current = { app, page };
  return current;
}

async function closeApp() {
  if (!current) return;
  const { app } = current;
  const port = activeBridgePort;
  current = null;
  activeBridgePort = null;
  await app.close();
  await waitForPortToClose(port);
}

async function waitForPortToClose(port) {
  if (!port) return;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(250)
      });
      await new Promise((resolve) => setTimeout(resolve, 150));
    } catch {
      return;
    }
  }
  throw new Error('bridge port did not close after quitting');
}

async function waitForState(page, check, timeout = 8000) {
  const started = Date.now();
  let lastState = null;
  while (Date.now() - started < timeout) {
    lastState = await getState(page);
    if (check(lastState)) return lastState;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error(
    `state condition timed out; last state: ${JSON.stringify({
      settings: lastState && lastState.settings,
      entries: lastState && lastState.entries && lastState.entries.length
    })}`
  );
}

async function windowMeta(app) {
  return app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows()[0];
    const bounds = win.getBounds();
    const display = screen.getDisplayMatching(bounds);
    return {
      bounds,
      workArea: display.workArea,
      displayId: display.id,
      alwaysOnTop: win.isAlwaysOnTop(),
      visibleOnAllWorkspaces: win.isVisibleOnAllWorkspaces(),
      visible: win.isVisible(),
      resizable: win.isResizable(),
      movable: win.isMovable()
    };
  });
}

async function getDisplays(app) {
  return app.evaluate(({ screen }) =>
    screen.getAllDisplays().map((display) => ({
      id: display.id,
      bounds: display.bounds,
      workArea: display.workArea,
      scaleFactor: display.scaleFactor
    }))
  );
}

async function getState(page) {
  return page.evaluate(() => window.worddock.getState());
}

async function capture(port, text, source) {
  const response = await fetch(`http://127.0.0.1:${port}/api/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, source })
  });
  const payload = await response.json();
  assert.equal(response.status, 200, payload.error || 'capture failed');
  assert.equal(payload.ok, true);
  assert.ok(payload.entry);
  return payload;
}

async function waitForEntries(page, count) {
  await page.waitForFunction(
    (expected) => document.querySelectorAll('.entry').length === expected,
    count,
    { timeout: 60000 }
  );
}

async function waitForNoPending(page) {
  await page.waitForFunction(
    () => document.querySelectorAll('.entry.is-pending').length === 0,
    null,
    { timeout: 60000 }
  );
}

async function parkPointer(page) {
  const size = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }));
  if (size.width < 200) return;
  await page.mouse.move(
    Math.round(size.width / 2),
    Math.max(20, size.height - 12)
  );
  await page.waitForTimeout(80);
}

async function shot(page, key, delay = 250) {
  await page.waitForTimeout(delay);
  await parkPointer(page);
  await page.screenshot({
    path: path.join(screenshots, SHOTS[key]),
    animations: 'disabled'
  });
  console.log('screenshot', SHOTS[key]);
}

async function step(name, action) {
  process.stdout.write(`• ${name}... `);
  await action();
  console.log('ok');
}

try {
  let { app, page } = await launchApp();

  await step('window starts docked on the right edge, full height', async () => {
    const meta = await windowMeta(app);
    assert.equal(meta.alwaysOnTop, true);
    assert.equal(meta.visibleOnAllWorkspaces, true);
    assert.equal(meta.visible, true);
    assert.equal(meta.resizable, false);
    assert.equal(meta.movable, false);
    assert.equal(meta.bounds.height, meta.workArea.height);
    assert.equal(
      meta.bounds.x + meta.bounds.width,
      meta.workArea.x + meta.workArea.width
    );
    assert.equal(meta.bounds.width, 392);
  });

  await step('empty state renders', async () => {
    await page.locator('.onboarding').waitFor();
    assert.match(await page.locator('.onboarding h1').innerText(), /把英文/);
    await shot(page, 'empty');
  });

  await step('settings: free engine test translation works', async () => {
    await page.locator('[data-action="open-settings"]').click();
    await page.locator('#settingsPane').waitFor();
    assert.equal(await page.locator('.topbar-title').innerText(), '设置');
    await page.locator('[data-action="test-translation"]').click();
    await page.locator('.test-result .test-translation').waitFor({
      timeout: 45000
    });
    const tested = await page.locator('.test-result .test-translation').innerText();
    assert.ok(tested.length > 2, 'test translation should not be empty');
    assert.match(tested, /图书馆|旧纸/);
    await shot(page, 'settings');
  });

  await step('settings: AI provider fields appear', async () => {
    await page
      .locator('.engine-option')
      .filter({ hasText: 'DeepSeek' })
      .click();
    await page.locator('#baseURL-deepseek').waitFor();
    assert.equal(
      await page.locator('#baseURL-deepseek').inputValue(),
      'https://api.deepseek.com'
    );
    await page.locator('#apiKey-deepseek').waitFor();
    await page.locator('#model-deepseek').waitFor();
    await shot(page, 'settingsAi');
  });

  await step('settings: switch back to free and return to list', async () => {
    await page
      .locator('.engine-option')
      .filter({ hasText: '免费翻译' })
      .click();
    await page.locator('#mymemoryEmail').waitFor();
    await page.locator('[data-action="back"]').click();
    await page.locator('.list-view').waitFor();
  });

  const stateAfterSettings = await getState(page);
  const port = stateAfterSettings.meta.port;
  assert.ok(Number.isInteger(port));
  assert.equal(stateAfterSettings.settings.engine, 'free');

  await step('bridge captures word and sentences, translates and stores them', async () => {
    const items = [
      [
        'bibliophile',
        {
          title: 'The Quiet Library',
          url: 'https://example.com/quiet-library'
        }
      ],
      [
        'The quiet library smelled of old paper and distant rain.',
        {
          title: 'The Quiet Library',
          url: 'https://example.com/quiet-library'
        }
      ],
      [
        'Attention is the rarest and purest form of generosity.',
        {
          title: 'Notes on Reading',
          url: 'https://example.org/notes-on-reading'
        }
      ]
    ];
    const results = await Promise.all(
      items.map(([text, source]) => capture(port, text, source))
    );
    assert.equal(results.length, 3);
    assert.ok(results.every((result) => result.entry.status === 'done'));
    await waitForEntries(page, 3);
    await waitForNoPending(page);

    const state = await getState(page);
    assert.equal(state.entries.length, 3);
    assert.ok(state.entries.some((entry) => entry.text === 'bibliophile'));
    assert.ok(
      state.entries.some(
        (entry) =>
          entry.text ===
          'Attention is the rarest and purest form of generosity.'
      )
    );
    await shot(page, 'list');
  });

  await step('star, copy and search work', async () => {
    const word = page.locator('.entry', { hasText: 'bibliophile' });
    await word.locator('[data-action="star"]').click();
    await waitForState(page, (state) =>
      state.entries.some(
        (entry) => entry.text === 'bibliophile' && entry.starred === true
      )
    );
    await page.waitForSelector('.entry .star-btn.is-on', {
      state: 'attached',
      timeout: 10000
    });
    assert.equal(
      await word.locator('[data-action="star"]').getAttribute('aria-pressed'),
      'true'
    );
    assert.equal(
      (await page.locator('.chip[data-filter="starred"] .chip-count').innerText()).trim(),
      '1'
    );

    const sentence = page.locator('.entry', { hasText: 'old paper' });
    await sentence.locator('[data-action="copy"]').click();
    await page.locator('#toast').waitFor({ state: 'visible' });
    assert.match(await page.locator('#toast').innerText(), /已复制译文/);
    const clipboardText = await app.evaluate(({ clipboard }) =>
      clipboard.readText()
    );
    assert.match(clipboardText, /图书馆|旧纸/);

    const search = page.locator('#searchInput');
    await search.fill('rain');
    await page.waitForFunction(
      () => document.querySelectorAll('.entry').length === 1,
      null,
      { timeout: 5000 }
    );
    assert.equal(await page.locator('.entry .entry-text').innerText(), 'The quiet library smelled of old paper and distant rain.');
    await page.locator('[data-action="clear-search"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll('.entry').length === 3,
      null,
      { timeout: 5000 }
    );
    // Let the copy confirmation toast disappear before later screenshots.
    await page.waitForSelector('#toast', { state: 'hidden', timeout: 5000 });
  });

  await step('extension installation guide opens a selectable folder', async () => {
    await page.locator('[data-action="open-guide"]').click();
    await page.locator('.guide-pane').waitFor();
    assert.match(await page.locator('.guide-hero h2').innerText(), /浮框/);

    const meta = (await getState(page)).meta;
    assert.ok(meta.extensionDir, 'extension folder path should be available');
    assert.ok(meta.extensionDir.endsWith(`${path.sep}extension`));
    assert.equal(
      meta.extensionDir.includes(`${path.sep}WordDock.app${path.sep}`),
      false,
      'the guide must not point inside the app bundle'
    );
    assert.ok(fs.existsSync(path.join(meta.extensionDir, 'manifest.json')));
    assert.equal(
      await page.locator('#extensionPath').getAttribute('title'),
      meta.extensionDir
    );
    assert.ok(
      (await page.locator('#extensionPath').innerText()).startsWith('~'),
      'the displayed path should be shortened relative to the home directory'
    );
    await shot(page, 'listedGuide');

    await page
      .locator('.guide-pane [data-action="copy-extension-path"]')
      .click();
    await page.locator('#toast').waitFor({ state: 'visible' });
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    assert.equal(copied, meta.extensionDir);
    await page.waitForSelector('#toast', { state: 'hidden', timeout: 5000 });

    await page.locator('.guide-pane [data-action="back"]').click();
    await page.locator('.list-view').waitFor();
  });

  await step('width can be dragged and adjusted by keyboard while staying docked', async () => {
    await page.evaluate(() => {
      const handle = document.getElementById('resizeHandle');
      const startScreenX = window.screenX + 5;
      const y = Math.round(window.innerHeight / 2);
      const makeEvent = (type, screenX, buttons) =>
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 99,
          pointerType: 'mouse',
          isPrimary: true,
          button: 0,
          buttons,
          screenX,
          clientX: 5,
          clientY: y
        });
      handle.dispatchEvent(makeEvent('pointerdown', startScreenX, 1));
      handle.dispatchEvent(makeEvent('pointermove', startScreenX - 40, 1));
      handle.dispatchEvent(makeEvent('pointerup', startScreenX - 40, 0));
    });
    await waitForState(page, (state) => state.settings.width === 432);
    let meta = await windowMeta(app);
    assert.equal(meta.bounds.width, 432);
    assert.equal(
      meta.bounds.x + meta.bounds.width,
      meta.workArea.x + meta.workArea.width
    );

    await page.locator('#resizeHandle').focus();
    await page.keyboard.press('ArrowRight');
    await waitForState(page, (state) => state.settings.width === 412);
    meta = await windowMeta(app);
    assert.equal(meta.bounds.width, 412);
    assert.equal(
      meta.bounds.x + meta.bounds.width,
      meta.workArea.x + meta.workArea.width
    );
    const state = await getState(page);
    assert.equal(state.settings.width, 412);
  });

  await step('moving the window away still snaps it back to the edge', async () => {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const bounds = win.getBounds();
      win.setBounds({
        x: 140,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height
      });
    });
    await page.waitForTimeout(500);
    const meta = await windowMeta(app);
    assert.equal(meta.bounds.width, 412);
    assert.equal(
      meta.bounds.x + meta.bounds.width,
      meta.workArea.x + meta.workArea.width
    );
  });

  await step('dock side toggles to the left edge', async () => {
    await page.locator('[data-action="toggle-side"]').click();
    await page.waitForFunction(
      () => document.body.dataset.side === 'left',
      null,
      { timeout: 5000 }
    );
    await page.waitForTimeout(350);
    const meta = await windowMeta(app);
    assert.equal(meta.bounds.x, meta.workArea.x);
    assert.equal(meta.bounds.width, 412);
    assert.equal(meta.bounds.height, meta.workArea.height);
    assert.equal(
      await page.locator('[data-action="toggle-side"]').getAttribute('title'),
      '停靠到右侧'
    );
    await shot(page, 'left');
  });

  await step('collapsed rail keeps the count and expands back', async () => {
    await page.locator('[data-action="collapse"]').click();
    await page.waitForFunction(
      () => document.getElementById('app').classList.contains('is-collapsed'),
      null,
      { timeout: 5000 }
    );
    const meta = await windowMeta(app);
    assert.equal(meta.bounds.width, 56);
    assert.equal(meta.bounds.height, 208);
    assert.equal(meta.bounds.x, meta.workArea.x);
    assert.equal(
      meta.bounds.y,
      meta.workArea.y + Math.round((meta.workArea.height - 208) / 2)
    );
    assert.equal(await page.locator('#railCount').innerText(), '3');
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(screenshots, SHOTS.collapsed),
      animations: 'disabled'
    });
    console.log('screenshot', SHOTS.collapsed);

    await page.locator('#railExpand').click();
    await page.waitForFunction(
      () => !document.getElementById('app').classList.contains('is-collapsed'),
      null,
      { timeout: 5000 }
    );
    const expandedMeta = await windowMeta(app);
    assert.equal(expandedMeta.bounds.width, 412);
    assert.equal(expandedMeta.bounds.height, expandedMeta.workArea.height);
    assert.equal(expandedMeta.bounds.x, expandedMeta.workArea.x);
  });

  await step('temporary entry can be deleted with two-step confirmation', async () => {
    const result = await capture(port, 'This sentence is temporary.', {
      title: 'Temporary',
      url: 'https://example.net/temp'
    });
    assert.equal(result.entry.status, 'done');
    await waitForEntries(page, 4);
    const card = page.locator('.entry', {
      hasText: 'This sentence is temporary.'
    });
    const deleteButton = card.locator('[data-action="delete"]');
    await deleteButton.click();
    assert.equal((await deleteButton.innerText()).trim(), '确认删除');
    await deleteButton.click();
    await page.waitForFunction(
      () => document.querySelectorAll('.entry').length === 3,
      null,
      { timeout: 10000 }
    );
    assert.equal(
      (await getState(page)).entries.some(
        (entry) => entry.text === 'This sentence is temporary.'
      ),
      false
    );
  });

  await step('collapse state and width will be persisted across restart', async () => {
    await page.locator('[data-action="collapse"]').click();
    await page.waitForFunction(
      () => document.getElementById('app').classList.contains('is-collapsed'),
      null,
      { timeout: 5000 }
    );
    const state = await getState(page);
    assert.equal(state.settings.side, 'left');
    assert.equal(state.settings.width, 412);
    assert.equal(state.settings.collapsed, true);
    assert.equal(state.settings.engine, 'free');
  });

  await closeApp();
  await step('restart restores collapsed left dock, width, entries and engine', async () => {
    ({ app, page } = await launchApp());
    const state = await getState(page);
    assert.equal(state.settings.side, 'left');
    assert.equal(state.settings.width, 412);
    assert.equal(state.settings.collapsed, true);
    assert.equal(state.settings.engine, 'free');
    assert.equal(state.entries.length, 3);

    const meta = await windowMeta(app);
    assert.equal(meta.bounds.width, 56);
    assert.equal(meta.bounds.height, 208);
    assert.equal(meta.bounds.x, meta.workArea.x);
    assert.equal(meta.alwaysOnTop, true);

    await page.locator('#railExpand').click();
    await page.waitForFunction(
      () => !document.getElementById('app').classList.contains('is-collapsed'),
      null,
      { timeout: 5000 }
    );
    const expanded = await windowMeta(app);
    assert.equal(expanded.bounds.width, 412);
    assert.equal(expanded.bounds.x, expanded.workArea.x);
    assert.equal(expanded.bounds.height, expanded.workArea.height);

    await page.waitForFunction(
      () => document.querySelectorAll('.entry').length === 3,
      null,
      { timeout: 5000 }
    );
    const starOn = await page.locator('.entry .star-btn.is-on').count();
    assert.equal(starOn, 1);
    await shot(page, 'relaunch');
  });

  await step('top bar drag moves to another display and snaps to its right edge', async () => {
    const before = await windowMeta(app);
    const displays = await getDisplays(app);
    const target = displays.find((display) => display.id !== before.displayId);
    if (!target) {
      console.log('only one display available; skipping cross-display drag');
      return;
    }

    const startX = before.bounds.x + 60;
    const startY = before.bounds.y + 30;
    const targetX = target.workArea.x + Math.round(target.workArea.width / 2);
    const targetY = target.workArea.y + Math.round(target.workArea.height / 2);

    await page.evaluate(
      ({ startX, startY }) => {
        const topbar = document.getElementById('topbar');
        topbar.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 88,
            pointerType: 'mouse',
            isPrimary: true,
            button: 0,
            buttons: 1,
            clientX: 60,
            clientY: 30,
            screenX: startX,
            screenY: startY
          })
        );
      },
      { startX, startY }
    );
    await page.waitForTimeout(40);
    await page.evaluate(
      ({ targetX, targetY }) => {
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            cancelable: true,
            pointerId: 88,
            pointerType: 'mouse',
            isPrimary: true,
            button: -1,
            buttons: 1,
            clientX: 60,
            clientY: 30,
            screenX: targetX,
            screenY: targetY
          })
        );
      },
      { targetX, targetY }
    );
    await page.waitForTimeout(120);

    const during = await windowMeta(app);
    assert.notEqual(
      during.bounds.x,
      before.bounds.x,
      'the panel should follow the pointer while the top bar is dragged'
    );

    await page.evaluate(
      ({ targetX, targetY }) => {
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            pointerId: 88,
            pointerType: 'mouse',
            isPrimary: true,
            button: 0,
            buttons: 0,
            clientX: 60,
            clientY: 30,
            screenX: targetX,
            screenY: targetY
          })
        );
      },
      { targetX, targetY }
    );

    await waitForState(
      page,
      (state) => state.settings.side === 'right' && state.settings.displayId === target.id
    );
    await page.waitForFunction(
      () => document.body.dataset.side === 'right',
      null,
      { timeout: 5000 }
    );
    await page.waitForTimeout(450);
    const after = await windowMeta(app);
    assert.equal(after.displayId, target.id);
    assert.equal(after.bounds.width, 412);
    assert.equal(after.bounds.height, target.workArea.height);
    assert.equal(
      after.bounds.x + after.bounds.width,
      target.workArea.x + target.workArea.width
    );
    assert.equal(
      await page.locator('[data-action="toggle-side"]').getAttribute('title'),
      '停靠到左侧'
    );
    console.log('cross-display drag:', before.displayId, '->', target.id);
  });

  await closeApp();
  console.log(`\nDesktop E2E passed. Screenshots: ${screenshots}`);
  console.log(`Test data: ${userData}`);
} catch (error) {
  console.error('\nDesktop E2E failed:', error);
  if (current) {
    try {
      await current.page.screenshot({
        path: path.join(screenshots, 'failure.png'),
        animations: 'disabled'
      });
    } catch {
      /* ignore */
    }
    await current.app.close().catch(() => {});
  }
  process.exitCode = 1;
}
