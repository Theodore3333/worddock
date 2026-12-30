import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, '.playwright-browsers');
const { chromium, _electron: electron } = await import('playwright-core');

const userData = path.join(root, '.test-userdata', `ext-${Date.now()}`);
const chromeProfile = path.join(root, '.test-userdata', `chrome-profile-${Date.now()}`);
const screenshots = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(userData, { recursive: true });
fs.mkdirSync(chromeProfile, { recursive: true });
fs.mkdirSync(screenshots, { recursive: true });

function findChromeForTesting() {
  const candidates = [
    process.env.WORDDOCK_CHROME_PATH,
    path.join(
      root,
      '.test-userdata',
      'chrome-cft',
      'chrome-mac-arm64',
      'Google Chrome for Testing.app',
      'Contents',
      'MacOS',
      'Google Chrome for Testing'
    ),
    path.join(
      root,
      '.playwright-browsers',
      'chromium-1260',
      'chrome-mac-arm64',
      'Google Chrome for Testing.app',
      'Contents',
      'MacOS',
      'Google Chrome for Testing'
    )
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

let app = null;
let appPage = null;
let context = null;
let articleServer = null;
let browserPage = null;
let chromePath = null;
let extensionId = null;
let bridgePort = null;

async function launchApp() {
  const env = { ...process.env, WORDDOCK_USER_DATA: userData };
  delete env.ELECTRON_RUN_AS_NODE;

  app = await electron.launch({
    executablePath: require('electron'),
    args: ['--no-sandbox', '--disable-gpu', '.'],
    cwd: root,
    env
  });
  appPage = await app.firstWindow();
  appPage.on('console', (message) => {
    if (message.type() === 'error') {
      console.log('[app console]', message.text());
    }
  });
  appPage.on('pageerror', (error) => {
    console.log('[app pageerror]', error.message);
  });
  await appPage.waitForFunction(
    () => !document.getElementById('app').classList.contains('is-loading'),
    null,
    { timeout: 20000 }
  );
  bridgePort = (
    await appPage.evaluate(() => window.worddock.getState())
  ).meta.port;
}

async function waitForBridgeClosed(port) {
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
  throw new Error('app bridge did not close after quitting');
}

async function closeApp() {
  if (!app) return;
  const instance = app;
  const port = bridgePort;
  app = null;
  appPage = null;
  bridgePort = null;
  await instance.close().catch(() => {});
  await waitForBridgeClosed(port);
}

async function startArticleServer() {
  const articlePath = path.join(root, 'scripts', 'fixtures', 'article.html');
  const html = fs.readFileSync(articlePath, 'utf8');
  articleServer = http.createServer((request, response) => {
    if (request.url === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    response.end(html);
  });
  await new Promise((resolve) => articleServer.listen(0, '127.0.0.1', resolve));
  const port = articleServer.address().port;
  return `http://127.0.0.1:${port}/article`;
}

async function closeArticleServer() {
  if (!articleServer) return;
  const server = articleServer;
  articleServer = null;
  await new Promise((resolve) => server.close(resolve));
}

async function waitForServiceWorker(randomContext) {
  let [worker] = randomContext.serviceWorkers();
  if (worker) return worker;
  worker = await randomContext.waitForEvent('serviceworker', { timeout: 20000 });
  return worker;
}

async function waitForBubble(page, mode, timeout = 5000) {
  await page.waitForFunction(
    (expectedMode) => {
      const host = document.getElementById('worddock-selection-host');
      const shadow = host && host.shadowRoot;
      const bubble = shadow && shadow.querySelector('.wd-bubble');
      if (!bubble || bubble.hidden) return false;
      if (expectedMode && bubble.dataset.mode !== expectedMode) return false;
      return true;
    },
    mode,
    { timeout }
  );
}

async function waitForBubbleHidden(page) {
  await page.waitForFunction(
    () => {
      const host = document.getElementById('worddock-selection-host');
      const shadow = host && host.shadowRoot;
      const bubble = shadow && shadow.querySelector('.wd-bubble');
      return !bubble || bubble.hidden;
    },
    null,
    { timeout: 5000 }
  );
}

async function selectText(page, text, triggerMouseUp = true) {
  const info = await page.evaluate(
    ({ target, mouseup }) => {
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;
            if (parent.closest('script, style, noscript')) {
              return NodeFilter.FILTER_REJECT;
            }
            return node.nodeValue && node.nodeValue.trim()
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_SKIP;
          }
        }
      );
      let node = null;
      let index = -1;
      while ((node = walker.nextNode())) {
        index = node.nodeValue.indexOf(target);
        if (index !== -1) break;
      }
      if (!node || index === -1) {
        throw new Error(`text not found in a single text node: ${target}`);
      }

      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + target.length);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);

      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      );
      const rect = rects[rects.length - 1] || range.getBoundingClientRect();

      if (mouseup) {
        document.dispatchEvent(
          new MouseEvent('mouseup', {
            bubbles: true,
            cancelable: true,
            view: window,
            button: 0,
            clientX: rect.left + 1,
            clientY: rect.top + 1
          })
        );
      }

      return {
        text: target,
        rect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom
        }
      };
    },
    { target: text, mouseup: triggerMouseUp }
  );
  await page.waitForTimeout(120);
  return info;
}

async function bubbleGeometry(page) {
  return page.evaluate(() => {
    const selection = window.getSelection();
    const range = selection.getRangeAt(0);
    const rects = Array.from(range.getClientRects()).filter(
      (rect) => rect.width > 0 && rect.height > 0
    );
    const visible = rects.filter(
      (rect) =>
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth
    );
    const anchor = visible[visible.length - 1] || rects[rects.length - 1];
    const host = document.getElementById('worddock-selection-host');
    const shadow = host && host.shadowRoot;
    const bubble = shadow && shadow.querySelector('.wd-bubble');
    if (!bubble) return null;
    const box = bubble.getBoundingClientRect();
    return {
      anchor: {
        left: anchor.left,
        top: anchor.top,
        right: anchor.right,
        bottom: anchor.bottom
      },
      bubble: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      mode: bubble.dataset.mode,
      isInViewport:
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= window.innerWidth &&
        box.bottom <= window.innerHeight
    };
  });
}

async function getAppState() {
  return appPage.evaluate(() => window.worddock.getState());
}

async function waitForAppEntry(text, predicate, timeout = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const state = await getAppState();
    const entry = state.entries.find((item) => item.text === text);
    if (entry && predicate(entry, state)) return { entry, state };
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`app entry timed out: ${text}`);
}

async function shot(page, filename, delay = 300) {
  await page.waitForTimeout(delay);
  const size = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }));
  if (size.width > 200) {
    await page.mouse.move(
      Math.round(size.width / 2),
      Math.max(20, size.height - 12)
    );
    await page.waitForTimeout(80);
  }
  await page.screenshot({
    path: path.join(screenshots, filename),
    animations: 'disabled'
  });
  console.log('screenshot', filename);
}

async function step(name, action) {
  process.stdout.write(`• ${name}... `);
  await action();
  console.log('ok');
}

try {
  chromePath = findChromeForTesting();
  assert.ok(
    chromePath,
    'Chrome for Testing was not found. Run: PLAYWRIGHT_BROWSERS_PATH=... node node_modules/playwright-core/cli.js install chromium'
  );
  console.log('Chrome for Testing:', chromePath);

  await launchApp();
  const articleUrl = await startArticleServer();
  const extensionDir = process.env.WORDDOCK_EXTENSION_DIR
    ? path.resolve(process.env.WORDDOCK_EXTENSION_DIR)
    : path.join(root, 'extension');

  await step('bundled Chromium loads the extension and its service worker', async () => {
    context = await chromium.launchPersistentContext(chromeProfile, {
      executablePath: chromePath,
      headless: false,
      viewport: { width: 1280, height: 900 },
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        '--no-sandbox',
        '--disable-gpu',
        `--disable-extensions-except=${extensionDir}`,
        `--load-extension=${extensionDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-search-engine-choice-screen'
      ]
    });
    const worker = await waitForServiceWorker(context);
    assert.match(worker.url(), /^chrome-extension:\/\//);
    extensionId = worker.url().split('/')[2];
    console.log('  extension id:', extensionId);
  });

  await step('article page receives the selection bubble', async () => {
    browserPage = await context.newPage();
    await browserPage.goto(articleUrl, { waitUntil: 'load' });
    await browserPage.waitForTimeout(400);
    const target =
      'The quiet library smelled of old paper and distant rain.';
    await selectText(browserPage, target, true);
    await waitForBubble(browserPage, 'idle', 8000);
    assert.equal(
      await browserPage.locator('.wd-send-text').innerText(),
      '发送到词坞'
    );
    const geometry = await bubbleGeometry(browserPage);
    assert.ok(geometry, 'bubble geometry should be measurable');
    assert.equal(geometry.mode, 'idle');
    assert.ok(
      geometry.bubble.bottom <= geometry.anchor.top + 1,
      'the bubble should sit above the selected text'
    );
    assert.equal(geometry.isInViewport, true);
    await shot(browserPage, '09-extension-bubble.png');
  });

  await step('the selection bubble can read the selected text aloud and stop', async () => {
    await browserPage.keyboard.press('Escape');
    await waitForBubbleHidden(browserPage);
    await selectText(browserPage, 'quiet', true);
    await waitForBubble(browserPage, 'idle', 8000);
    const speak = browserPage.locator('[data-wd-action="speak"]').first();
    assert.equal(await speak.locator('.wd-speak-label').innerText(), '朗读');
    await speak.click();
    await browserPage.waitForFunction(
      () => {
        const host = document.getElementById('worddock-selection-host');
        const label =
          host &&
          host.shadowRoot &&
          host.shadowRoot.querySelector('.wd-speak-label');
        return Boolean(label && label.textContent === '停止');
      },
      null,
      { timeout: 12000 }
    );
    await speak.click();
    await browserPage.waitForFunction(
      () => {
        const host = document.getElementById('worddock-selection-host');
        const label =
          host &&
          host.shadowRoot &&
          host.shadowRoot.querySelector('.wd-speak-label');
        return Boolean(label && label.textContent === '朗读');
      },
      null,
      { timeout: 5000 }
    );
    await browserPage.keyboard.press('Escape');
    await waitForBubbleHidden(browserPage);
    await selectText(
      browserPage,
      'The quiet library smelled of old paper and distant rain.',
      true
    );
    await waitForBubble(browserPage, 'idle', 8000);
  });

  const firstText =
    'The quiet library smelled of old paper and distant rain.';
  await step('clicking the bubble sends, translates and stores the text', async () => {
    await browserPage.locator('[data-wd-action="send"]').click();
    await waitForBubble(browserPage, 'result', 70000);
    const translation = await browserPage
      .locator('.wd-translation')
      .innerText();
    assert.ok(translation.length > 2);
    assert.match(translation, /图书馆|旧纸/);
    assert.equal(
      await browserPage.locator('.wd-badge').innerText(),
      '已存入'
    );
    await shot(browserPage, '10-extension-result.png');

    const { entry } = await waitForAppEntry(
      firstText,
      (item) => item.status === 'done'
    );
    assert.equal(entry.translation, translation);
    assert.equal(entry.source.title, 'On Quiet Reading — The Quiet Library');
    assert.equal(entry.source.domain, '127.0.0.1');
    await shot(appPage, '11-app-from-extension.png');
  });

  await step('copying the translation from the result card works', async () => {
    await browserPage.locator('[data-wd-action="copy"]').click();
    await browserPage.waitForFunction(
      () => {
        const host = document.getElementById('worddock-selection-host');
        const shadow = host && host.shadowRoot;
        const button = shadow && shadow.querySelector('[data-wd-action="copy"]');
        return button && button.textContent.includes('已复制');
      },
      null,
      { timeout: 5000 }
    );
  });

  await step('re-sending the same selection reports an existing entry', async () => {
    await browserPage.keyboard.press('Escape');
    await waitForBubbleHidden(browserPage);
    await selectText(browserPage, firstText, true);
    await waitForBubble(browserPage, 'idle', 8000);
    await browserPage.locator('[data-wd-action="send"]').click();
    await waitForBubble(browserPage, 'result', 30000);
    assert.equal(
      await browserPage.locator('.wd-badge').innerText(),
      '已在词坞'
    );
    const state = await getAppState();
    assert.equal(
      state.entries.filter((entry) => entry.text === firstText).length,
      1
    );
  });

  await step('a browser copy event also opens the floating bubble', async () => {
    await browserPage.keyboard.press('Escape');
    await waitForBubbleHidden(browserPage);
    const secondText =
      'We are told to read more, faster, and with better metrics.';
    await selectText(browserPage, secondText, false);

    let triggeredBy = null;
    await browserPage.keyboard.press(
      process.platform === 'darwin' ? 'Meta+C' : 'Control+C'
    );
    try {
      await waitForBubble(browserPage, 'idle', 2000);
      triggeredBy = 'keyboard';
    } catch {
      const copied = await browserPage.evaluate(() =>
        document.execCommand('copy')
      );
      if (copied) {
        try {
          await waitForBubble(browserPage, 'idle', 2000);
          triggeredBy = 'copy-command';
        } catch {
          /* fall through */
        }
      }
      if (!triggeredBy) {
        await browserPage.evaluate(() => {
          document.dispatchEvent(
            new ClipboardEvent('copy', { bubbles: true, cancelable: true })
          );
        });
        await waitForBubble(browserPage, 'idle', 2000);
        triggeredBy = 'synthetic-copy-event';
      }
    }
    console.log(`  (triggered by ${triggeredBy})`);

    await browserPage.locator('[data-wd-action="send"]').click();
    await waitForBubble(browserPage, 'result', 70000);
    const translation = await browserPage
      .locator('.wd-translation')
      .innerText();
    assert.ok(translation.length > 2);
    const { state } = await waitForAppEntry(
      secondText,
      (item) => item.status === 'done'
    );
    assert.equal(state.entries.length, 2);
  });

  await step('extension popup pings the running desktop app', async () => {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 300, height: 300 });
    await popup.goto(
      `chrome-extension://${extensionId}/popup.html`,
      { waitUntil: 'load' }
    );
    await popup.waitForSelector('#status.is-connected', { timeout: 15000 });
    assert.match(
      await popup.locator('#statusText').innerText(),
      /已连接词坞/
    );
    await shot(popup, '12-extension-popup.png', 200);
    await popup.close();
  });

  await step('the bubble explains when the desktop app is not running', async () => {
    await browserPage.keyboard.press('Escape');
    await waitForBubbleHidden(browserPage);
    await closeApp();
    const offlineText =
      'Attention is the rarest and purest form of generosity.';
    await selectText(browserPage, offlineText, true);
    await waitForBubble(browserPage, 'idle', 8000);
    await browserPage.locator('[data-wd-action="send"]').click();
    await waitForBubble(browserPage, 'error', 20000);
    const errorText = await browserPage.locator('.wd-error').innerText();
    assert.match(errorText, /无法连接词坞/);
    await shot(browserPage, '14-extension-offline.png');
  });

  await context.close();
  context = null;
  await closeApp();
  await closeArticleServer();
  console.log(`\nExtension E2E passed. Screenshots: ${screenshots}`);
  console.log(`App test data: ${userData}`);
} catch (error) {
  console.error('\nExtension E2E failed:', error);
  if (browserPage) {
    await browserPage
      .screenshot({
        path: path.join(screenshots, 'failure-extension.png'),
        animations: 'disabled'
      })
      .catch(() => {});
  }
  if (appPage) {
    await appPage
      .screenshot({
        path: path.join(screenshots, 'failure-extension-app.png'),
        animations: 'disabled'
      })
      .catch(() => {});
  }
  if (context) await context.close().catch(() => {});
  await closeApp().catch(() => {});
  await closeArticleServer().catch(() => {});
  process.exitCode = 1;
}
