import { _electron as electron } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const extManifest = JSON.parse(
  fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8')
);
const platform = process.platform;
const arch = process.arch;
const userData = path.join(root, '.test-userdata', `packaged-${Date.now()}`);
fs.mkdirSync(userData, { recursive: true });

function packagedExecutable() {
  const output = path.join(root, 'dist', `WordDock-${platform}-${arch}`);
  if (platform === 'darwin') {
    return path.join(
      output,
      'WordDock.app',
      'Contents',
      'MacOS',
      'WordDock'
    );
  }
  if (platform === 'win32') {
    return path.join(output, 'WordDock.exe');
  }
  return path.join(output, 'WordDock');
}

const executablePath = packagedExecutable();
assert.ok(fs.existsSync(executablePath), `packaged app not found: ${executablePath}`);

const env = { ...process.env, WORDDOCK_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;

const app = await electron.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-gpu'],
  env
});

try {
  const page = await app.firstWindow();
  page.on('pageerror', (error) => console.log('[packaged pageerror]', error.message));
  await page.waitForFunction(
    () => !document.getElementById('app').classList.contains('is-loading'),
    null,
    { timeout: 20000 }
  );
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const shown = await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      return Boolean(win && win.isVisible());
    });
    if (shown) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  const info = await app.evaluate(({ app: electronApp, BrowserWindow }) => ({
    packaged: electronApp.isPackaged,
    name: electronApp.getName(),
    version: electronApp.getVersion(),
    appPath: electronApp.getAppPath(),
    windows: BrowserWindow.getAllWindows().map((win) => ({
      visible: win.isVisible(),
      alwaysOnTop: win.isAlwaysOnTop(),
      bounds: win.getBounds()
    }))
  }));
  console.log(JSON.stringify(info, null, 2));
  assert.equal(info.packaged, true);
  assert.equal(info.version, pkg.version);
  assert.ok(info.windows[0].visible);
  assert.equal(info.windows[0].alwaysOnTop, true);

  const state = await page.evaluate(() => window.worddock.getState());
  console.log('extensionDir:', state.meta.extensionDir);
  console.log('port:', state.meta.port);
  assert.equal(state.meta.packaged, true);
  assert.equal(
    state.meta.extensionDir,
    path.join(path.resolve(userData), 'extension'),
    'packaged app should expose the user-selectable extension copy'
  );
  const extensionManifestPath = path.join(
    state.meta.extensionDir,
    'manifest.json'
  );
  assert.ok(fs.existsSync(extensionManifestPath));
  assert.equal(
    JSON.parse(fs.readFileSync(extensionManifestPath, 'utf8')).version,
    extManifest.version
  );
  assert.ok(Number.isInteger(state.meta.port));

  const health = await fetch(`http://127.0.0.1:${state.meta.port}/health`);
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.name, 'WordDock');

  const tts = await fetch(`http://127.0.0.1:${state.meta.port}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'The quiet library.' })
  });
  assert.equal(tts.status, 200);
  const ttsJson = await tts.json();
  assert.equal(ttsJson.ok, true);
  assert.equal(ttsJson.mode, 'audio');
  assert.ok(Buffer.from(ttsJson.audioBase64, 'base64').length > 2000);

  await page.waitForTimeout(300);
  const size = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }));
  await page.mouse.move(
    Math.round(size.width / 2),
    Math.max(20, size.height - 12)
  );
  await page.waitForTimeout(80);
  await page.screenshot({
    path: path.join(root, 'docs', 'screenshots', '13-packaged-app.png'),
    animations: 'disabled'
  });
  console.log('Packaged app E2E passed.');
} finally {
  await app.close().catch(() => {});
}
