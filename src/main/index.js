'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  screen,
  ipcMain,
  shell,
  clipboard,
  dialog
} = require('electron');

const {
  APP_NAME,
  DEFAULT_WIDTH,
  MAX_TEXT_LENGTH,
  EDGE_TTS_VOICES,
  OPENAI_TTS_VOICES,
  mergeUserSettings
} = require('./constants');
const { Store } = require('./store');
const { Translator } = require('./translator');
const { TtsService, TtsError } = require('./tts');
const { startBridge, HttpError } = require('./bridge');
const {
  normalizeText,
  sanitizeSource
} = require('./text');
const {
  SUPPORTED_LANGUAGES,
  normalizeLanguageCode,
  getLanguageInfo,
  hasTranslatableText,
  detectLanguage,
  resolveCaptureTargetLanguage
} = require('./languages');
const { computeDockBounds, clampDockWidth } = require('./dock');

const APP_DISPLAY_NAME = APP_NAME;
app.setName(APP_DISPLAY_NAME);

const DATA_DIR = process.env.WORDDOCK_USER_DATA
  ? path.resolve(process.env.WORDDOCK_USER_DATA)
  : path.join(app.getPath('appData'), 'WordDock');
app.setPath('userData', DATA_DIR);

let store = null;
let translator = null;
let ttsService = null;
let bridge = null;
let bridgeError = null;
let win = null;
let tray = null;
let isQuitting = false;
let liveWidth = DEFAULT_WIDTH;
let isResizing = false;
let animationTimer = null;
let isAnimating = false;
let pendingJobs = new Map();
let preparedExtensionDir = null;
let windowDrag = null;

const gotTheLock = app.requestSingleInstanceLock();

function nowIso() {
  return new Date().toISOString();
}

function findBundledExtensionDir() {
  const candidates = [
    process.resourcesPath
      ? path.join(process.resourcesPath, 'extension')
      : null,
    path.join(app.getAppPath(), 'extension'),
    path.resolve(__dirname, '../../extension')
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(path.join(candidate, 'manifest.json'))) return candidate;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function extensionCopyDir() {
  return path.join(store ? store.dataDir : DATA_DIR, 'extension');
}

function readExtensionVersion(directory) {
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8')
    );
    return typeof manifest.version === 'string' ? manifest.version : '';
  } catch {
    return '';
  }
}

function extensionFolderComplete(directory) {
  return ['manifest.json', 'background.js', 'content.js', 'popup.html'].every(
    (file) => fs.existsSync(path.join(directory, file))
  );
}

/**
 * Chrome's "Load unpacked" picker cannot enter a macOS .app bundle, so keep a
 * plain, selectable copy of the extension inside the app's data directory.
 */
function prepareExtensionForUser() {
  const source = findBundledExtensionDir();
  if (!source) throw new Error('找不到应用内置的扩展文件');

  const target = extensionCopyDir();
  if (path.resolve(source) === path.resolve(target)) {
    preparedExtensionDir = target;
    return target;
  }

  const sourceVersion = readExtensionVersion(source);
  const targetVersion = readExtensionVersion(target);
  const needsCopy =
    !extensionFolderComplete(target) ||
    !targetVersion ||
    (sourceVersion && sourceVersion !== targetVersion);

  if (needsCopy) {
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(source, target, { recursive: true });
  }

  preparedExtensionDir = target;
  return target;
}

function detectChrome() {
  const candidates =
    process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app',
          path.join(os.homedir(), 'Applications', 'Google Chrome.app')
        ]
      : process.platform === 'win32'
        ? [
            path.join(
              process.env.PROGRAMFILES || '',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe'
            ),
            path.join(
              process.env['PROGRAMFILES(X86)'] || '',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe'
            ),
            path.join(
              process.env.LOCALAPPDATA || '',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe'
            )
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.some((candidate) => candidate && fs.existsSync(candidate));
}

function chromeExecutable() {
  if (process.platform === 'darwin') {
    const appPath = ['/Applications/Google Chrome.app', path.join(os.homedir(), 'Applications', 'Google Chrome.app')].find(
      (candidate) => fs.existsSync(candidate)
    );
    return appPath || null;
  }
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.PROGRAMFILES || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe')
    ];
    return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
  }
  return ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((candidate) =>
    fs.existsSync(candidate)
  ) || null;
}

function getMeta() {
  return {
    name: APP_NAME,
    version: app.getVersion(),
    platform: process.platform,
    port: bridge ? bridge.port : null,
    bridgeError,
    dataDir: store ? store.dataDir : DATA_DIR,
    extensionDir: preparedExtensionDir || findBundledExtensionDir(),
    homeDir: os.homedir(),
    chromeInstalled: detectChrome(),
    packaged: app.isPackaged,
    languages: SUPPORTED_LANGUAGES,
    ttsVoices: {
      edge: EDGE_TTS_VOICES,
      openai: OPENAI_TTS_VOICES
    }
  };
}

function buildState() {
  return {
    entries: store ? store.getEntries() : [],
    settings: store ? store.getSettings() : null,
    meta: getMeta()
  };
}

function safeSend(channel, payload) {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.send(channel, payload);
  } catch (error) {
    console.error('[worddock] 无法向界面发送消息:', error.message);
  }
}

function sendToRenderer(channel, payload) {
  if (!win || win.isDestroyed()) return;
  const contents = win.webContents;
  if (contents.isLoading()) {
    if (channel.startsWith('ui:')) {
      contents.once('did-finish-load', () => safeSend(channel, payload));
    }
    return;
  }
  safeSend(channel, payload);
}

function broadcastEntries() {
  if (!store) return;
  sendToRenderer('state:entries', store.getEntries());
}

function broadcastSettings() {
  if (!store) return;
  sendToRenderer('state:settings', store.getSettings());
  rebuildTrayMenu();
}

function displayFromSettings() {
  const all = screen.getAllDisplays();
  if (store && store.settings.displayId !== null) {
    const saved = all.find((display) => display.id === store.settings.displayId);
    if (saved) return saved;
  }
  if (win && !win.isDestroyed()) {
    const matched = screen.getDisplayMatching(win.getBounds());
    if (matched) return matched;
  }
  return screen.getPrimaryDisplay();
}

function displayForWindow() {
  if (win && !win.isDestroyed()) {
    return screen.getDisplayMatching(win.getBounds());
  }
  return displayFromSettings();
}

function dockBoundsFor(display, options = {}) {
  const settings = store.settings;
  const collapsed =
    options.collapsed !== undefined ? options.collapsed : settings.collapsed;
  const width =
    options.width !== undefined
      ? options.width
      : isResizing
        ? liveWidth
        : settings.width;
  return computeDockBounds({
    workArea: display.workArea,
    side: options.side || settings.side,
    width,
    collapsed
  });
}

function cancelAnimation() {
  if (animationTimer) {
    clearInterval(animationTimer);
    animationTimer = null;
  }
  isAnimating = false;
}

function animateToBounds(target, duration = 190) {
  if (!win || win.isDestroyed()) return;
  cancelAnimation();
  const start = win.getBounds();
  const started = Date.now();
  isAnimating = true;
  animationTimer = setInterval(() => {
    if (!win || win.isDestroyed()) {
      cancelAnimation();
      return;
    }
    const progress = Math.min(1, (Date.now() - started) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const mixed = {
      x: Math.round(start.x + (target.x - start.x) * eased),
      y: Math.round(start.y + (target.y - start.y) * eased),
      width: Math.round(start.width + (target.width - start.width) * eased),
      height: Math.round(start.height + (target.height - start.height) * eased)
    };
    win.setBounds(mixed);
    if (progress >= 1) {
      cancelAnimation();
      win.setBounds(target);
    }
  }, 16);
}

function setBoundsNow(target) {
  if (!win || win.isDestroyed()) return;
  cancelAnimation();
  win.setBounds(target);
}

function snapToDock({ animate = false } = {}) {
  if (!win || win.isDestroyed() || !store) return;
  const display = displayForWindow();
  const target = dockBoundsFor(display);
  if (animate) animateToBounds(target);
  else setBoundsNow(target);
}

function recordDisplay(display) {
  if (!store || !display) return;
  if (store.settings.displayId !== display.id) {
    store.settings.displayId = display.id;
    store.saveSettings();
  }
}

function handleDisplayChange() {
  if (!win || win.isDestroyed() || !store) return;
  const display = displayForWindow();
  recordDisplay(display);
  snapToDock({ animate: false });
}

function createWindow() {
  const settings = store.settings;
  const display = displayFromSettings();
  const initialBounds = computeDockBounds({
    workArea: display.workArea,
    side: settings.side,
    width: settings.width,
    collapsed: settings.collapsed
  });
  recordDisplay(display);

  win = new BrowserWindow({
    ...initialBounds,
    show: false,
    title: APP_NAME,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  win.setMenuBarVisibility(false);
  win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      skipTransformProcessType: true
    });
  } else if (process.platform === 'linux') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  win.setFullScreenable(false);

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  win.once('ready-to-show', () => {
    if (!win || win.isDestroyed()) return;
    win.showInactive();
  });

  win.on('show', () => {
    if (!win || win.isDestroyed()) return;
    win.setAlwaysOnTop(true, 'floating');
  });

  win.on('moved', () => {
    if (!win || win.isDestroyed() || isAnimating || !store || windowDrag) return;
    const desired = dockBoundsFor(displayForWindow());
    const current = win.getBounds();
    const differs =
      Math.abs(desired.x - current.x) > 2 ||
      Math.abs(desired.y - current.y) > 2 ||
      Math.abs(desired.width - current.width) > 2 ||
      Math.abs(desired.height - current.height) > 2;
    if (differs) animateToBounds(desired, 160);
  });

  win.on('maximize', () => {
    if (!win || win.isDestroyed()) return;
    win.unmaximize();
    snapToDock({ animate: false });
  });

  win.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    if (win && !win.isDestroyed()) win.hide();
  });

  win.on('blur', () => {
    if (windowDrag) finishWindowDrag();
  });

  win.on('closed', () => {
    windowDrag = null;
    win = null;
  });

  win.loadFile(path.join(__dirname, '../renderer/index.html'));

  return win;
}

function ensureWindow() {
  if (!win || win.isDestroyed()) {
    createWindow();
    return true;
  }
  return false;
}

function showWindow({ focus = true } = {}) {
  if (process.platform === 'darwin' && typeof app.isHidden === 'function' && app.isHidden()) {
    app.show();
  }
  ensureWindow();
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) {
    win.showInactive();
  }
  win.setAlwaysOnTop(true, 'floating');
  if (focus) {
    win.focus();
  }
  snapToDock({ animate: false });
}

function applySide(side, { animate = true } = {}) {
  if (!store) return null;
  const nextSide = side === 'left' ? 'left' : 'right';
  const display = displayForWindow();
  store.settings.side = nextSide;
  recordDisplay(display);
  isResizing = false;
  liveWidth = store.settings.width;
  store.saveSettings();
  const target = dockBoundsFor(display, { side: nextSide });
  if (animate) animateToBounds(target);
  else setBoundsNow(target);
  broadcastSettings();
  return store.settings;
}

function applyCollapsed(collapsed, { animate = false } = {}) {
  if (!store) return null;
  const display = displayForWindow();
  store.settings.collapsed = collapsed === true;
  recordDisplay(display);
  isResizing = false;
  liveWidth = store.settings.width;
  store.saveSettings();
  const target = dockBoundsFor(display, { collapsed: store.settings.collapsed });
  if (animate) animateToBounds(target);
  else setBoundsNow(target);
  broadcastSettings();
  return store.settings;
}

function normalizeScreenPoint(point) {
  if (!point || typeof point !== 'object') return null;
  const screenX = Number(point.screenX);
  const screenY = Number(point.screenY);
  if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) return null;
  return { screenX, screenY };
}

function startWindowDrag(point) {
  if (!win || win.isDestroyed() || !store) return null;
  if (store.settings.collapsed) return null;
  const p = normalizeScreenPoint(point);
  if (!p) return null;

  // Replace a stale drag rather than leaving the window half-moved.
  windowDrag = null;
  cancelAnimation();
  isResizing = false;
  liveWidth = store.settings.width;
  if (!win.isFocused()) win.focus();

  const bounds = win.getBounds();
  const startDisplay = screen.getDisplayNearestPoint({
    x: p.screenX,
    y: p.screenY
  });
  windowDrag = {
    startScreenX: p.screenX,
    startScreenY: p.screenY,
    startX: bounds.x,
    startY: bounds.y,
    width: bounds.width,
    height: bounds.height,
    startDisplayId: startDisplay.id,
    lastScreenX: p.screenX,
    lastScreenY: p.screenY
  };
  return windowDrag;
}

function moveWindowDrag(point) {
  if (!win || win.isDestroyed() || !windowDrag) return;
  const p = normalizeScreenPoint(point);
  if (!p) return;

  windowDrag.lastScreenX = p.screenX;
  windowDrag.lastScreenY = p.screenY;
  const target = {
    x: Math.round(windowDrag.startX + (p.screenX - windowDrag.startScreenX)),
    y: Math.round(windowDrag.startY + (p.screenY - windowDrag.startScreenY)),
    width: windowDrag.width,
    height: windowDrag.height
  };
  const current = win.getBounds();
  if (
    Math.abs(target.x - current.x) < 1 &&
    Math.abs(target.y - current.y) < 1 &&
    Math.abs(target.width - current.width) < 1 &&
    Math.abs(target.height - current.height) < 1
  ) {
    return;
  }
  win.setBounds(target);
}

function finishWindowDrag(point) {
  if (!win || win.isDestroyed() || !windowDrag || !store) return null;
  const p = normalizeScreenPoint(point) || {
    screenX: windowDrag.lastScreenX,
    screenY: windowDrag.lastScreenY
  };
  const drag = windowDrag;
  windowDrag = null;

  const targetDisplay = screen.getDisplayNearestPoint({
    x: p.screenX,
    y: p.screenY
  });
  // Dropping on another display docks to that display's right edge. The
  // left/right toggle remains available afterwards.
  if (targetDisplay.id !== drag.startDisplayId) {
    store.settings.side = 'right';
  }
  recordDisplay(targetDisplay);
  isResizing = false;
  liveWidth = store.settings.width;
  store.saveSettings();
  animateToBounds(dockBoundsFor(targetDisplay), 180);
  broadcastSettings();
  return { side: store.settings.side, displayId: targetDisplay.id };
}

function moveToCursorDisplay() {
  if (!store) return null;
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  store.settings.displayId = display.id;
  store.saveSettings();
  isResizing = false;
  liveWidth = store.settings.width;
  const target = dockBoundsFor(display);
  animateToBounds(target);
  return store.settings;
}

function setSideFromUi(side) {
  return applySide(side, { animate: true });
}

function previewWidth(width) {
  if (!store) return { width: store ? store.settings.width : DEFAULT_WIDTH };
  if (store.settings.collapsed) return { width: liveWidth };
  const display = displayForWindow();
  const clamped = clampDockWidth(width, display.workArea.width);
  liveWidth = clamped;
  isResizing = true;
  const target = computeDockBounds({
    workArea: display.workArea,
    side: store.settings.side,
    width: liveWidth,
    collapsed: false
  });
  setBoundsNow(target);
  return { width: clamped };
}

function commitWidth(width) {
  if (!store) return null;
  const display = displayForWindow();
  const clamped = clampDockWidth(width, display.workArea.width);
  liveWidth = clamped;
  isResizing = false;
  store.settings.width = clamped;
  recordDisplay(display);
  store.saveSettings();
  setBoundsNow(
    computeDockBounds({
      workArea: display.workArea,
      side: store.settings.side,
      width: clamped,
      collapsed: false
    })
  );
  broadcastSettings();
  return store.settings;
}

function createTray() {
  try {
    const iconName = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
    const iconPath = path.join(__dirname, '../../assets', iconName);
    let image = nativeImage.createFromPath(iconPath);
    if (image.isEmpty()) {
      console.warn('[worddock] 托盘图标为空，跳过托盘创建:', iconPath);
      return;
    }
    if (process.platform === 'darwin') image.setTemplateImage(true);
    tray = new Tray(image);
    tray.setToolTip(`${APP_NAME} WordDock`);
    tray.on('click', () => {
      if (process.platform !== 'darwin') showWindow();
    });
    tray.on('double-click', () => showWindow());
    rebuildTrayMenu();
  } catch (error) {
    console.error('[worddock] 无法创建托盘:', error);
    tray = null;
  }
}

function rebuildTrayMenu() {
  if (!tray || !store) return;
  const settings = store.settings;
  const template = [
    { label: '显示词坞', click: () => showWindow() },
    { type: 'separator' },
    {
      label: settings.side === 'right' ? '停靠到左侧' : '停靠到右侧',
      click: () => applySide(settings.side === 'right' ? 'left' : 'right')
    },
    {
      label: settings.collapsed ? '展开面板' : '收起为侧边条',
      click: () => applyCollapsed(!settings.collapsed)
    },
    { label: '移到当前屏幕', click: () => moveToCursorDisplay() },
    { type: 'separator' },
    {
      label: '安装浏览器扩展…',
      click: () => {
        showWindow();
        sendToRenderer('ui:openGuide');
      }
    },
    {
      label: '设置…',
      click: () => {
        showWindow();
        sendToRenderer('ui:openSettings');
      }
    },
    { type: 'separator' },
    {
      label: '退出词坞',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function requestOpenSettings() {
  showWindow();
  sendToRenderer('ui:openSettings');
}

function requestOpenGuide() {
  showWindow();
  sendToRenderer('ui:openGuide');
}

function quitImmediately() {
  isQuitting = true;
  app.quit();
}

function buildAppMenu() {
  const editMenu = {
    label: '编辑',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' }
    ]
  };

  const appItems = [
    { label: '设置…', accelerator: 'CommandOrControl+,', click: requestOpenSettings },
    { label: '安装浏览器扩展…', click: requestOpenGuide },
    { type: 'separator' },
    { label: '退出词坞', accelerator: 'CommandOrControl+Q', click: quitImmediately }
  ];

  const template =
    process.platform === 'darwin'
      ? [
          {
            label: APP_DISPLAY_NAME,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              ...appItems.slice(0, 2),
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              appItems[appItems.length - 1]
            ]
          },
          editMenu
        ]
      : [
          { label: APP_DISPLAY_NAME, submenu: appItems },
          editMenu
        ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openChromeExtensions() {
  const executable = chromeExecutable();
  if (!executable) {
    return {
      ok: false,
      error: '未检测到 Chrome，请复制 chrome://extensions 后在浏览器地址栏打开'
    };
  }
  try {
    if (process.platform === 'darwin') {
      const child = spawn('open', ['-a', executable, 'chrome://extensions'], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
    } else if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', executable, 'chrome://extensions'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
    } else {
      const child = spawn(executable, ['chrome://extensions'], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `无法打开 Chrome：${error.message}` };
  }
}

async function openExtensionFolder() {
  const directory = prepareExtensionForUser();
  if (!directory) {
    throw new Error('找不到扩展文件夹，请重新安装应用');
  }
  const error = await shell.openPath(directory);
  if (error) throw new Error(error);
  return directory;
}

async function openDataFolder() {
  if (!store) throw new Error('数据目录尚未准备好');
  const error = await shell.openPath(store.dataDir);
  if (error) throw new Error(error);
  return store.dataDir;
}

async function openExternalUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    await shell.openExternal(parsed.toString());
    return true;
  } catch {
    return false;
  }
}

function beginTranslation(entry) {
  const settingsSnapshot = store.getSettings();
  const engine = settingsSnapshot.engine;
  entry.status = 'pending';
  entry.error = '';
  entry.translation = '';
  entry.provider = engine;
  entry.updatedAt = nowIso();
  store.saveEntries();
  broadcastEntries();

  let job;
  job = translator
    .translate({
      text: entry.text,
      engine,
      settings: settingsSnapshot,
      sourceLang: entry.sourceLang || undefined,
      targetLang: entry.targetLang || undefined
    })
    .then((translation) => {
      const current = store.getEntry(entry.id);
      if (!current) return null;
      current.translation = translation;
      current.status = 'done';
      current.error = '';
      current.updatedAt = nowIso();
      store.saveEntries();
      broadcastEntries();
      return current;
    })
    .catch((error) => {
      const current = store.getEntry(entry.id);
      if (!current) return null;
      current.status = 'error';
      current.translation = '';
      current.error = (error && error.message) || '翻译失败，请重试';
      current.updatedAt = nowIso();
      store.saveEntries();
      broadcastEntries();
      return current;
    })
    .finally(() => {
      if (pendingJobs.get(entry.id) === job) pendingJobs.delete(entry.id);
    });

  pendingJobs.set(entry.id, job);
  return job;
}

async function handleCapture(payload) {
  if (!store) throw new HttpError(503, '词坞还没有准备好，请稍后重试');
  const text = normalizeText(payload && payload.text);
  if (!text) throw new HttpError(400, '没有可翻译的文字');
  if (text.length > MAX_TEXT_LENGTH) {
    throw new HttpError(413, `选中的文字超过 ${MAX_TEXT_LENGTH} 个字符，请分段翻译`);
  }
  if (!hasTranslatableText(text)) {
    throw new HttpError(400, '请选择可翻译的文字');
  }

  const settings = store.getSettings();
  const explicitTarget =
    payload && typeof payload.targetLang === 'string' && payload.targetLang.trim()
      ? normalizeLanguageCode(payload.targetLang, settings.composeTargetLanguage)
      : '';
  const resolved = explicitTarget
    ? { sourceLang: detectLanguage(text), targetLang: explicitTarget }
    : resolveCaptureTargetLanguage(text, settings);

  const source = sanitizeSource(payload.source);
  const now = nowIso();

  let entry = store.findByTextAndTarget(text, resolved.targetLang);
  let duplicate = false;

  if (entry) {
    duplicate = true;
    entry.capturedAt = now;
    entry.updatedAt = now;
    if (!entry.sourceLang) entry.sourceLang = resolved.sourceLang;
    if (!entry.targetLang) entry.targetLang = resolved.targetLang;
    store.saveEntries();
    broadcastEntries();

    if (entry.status === 'done') {
      return { entry, duplicate };
    }
    if (entry.status === 'pending' && pendingJobs.has(entry.id)) {
      await pendingJobs.get(entry.id);
      return { entry: store.getEntry(entry.id) || entry, duplicate };
    }
    const finished = await beginTranslation(entry);
    return {
      entry: finished || store.getEntry(entry.id) || entry,
      duplicate
    };
  }

  entry = {
    id: crypto.randomUUID(),
    text,
    translation: '',
    sourceLang: resolved.sourceLang,
    targetLang: resolved.targetLang,
    status: 'pending',
    error: '',
    provider: settings.engine,
    source,
    createdAt: now,
    updatedAt: now,
    capturedAt: now,
    starred: false
  };
  store.addEntry(entry);
  const finished = await beginTranslation(entry);
  return {
    entry: finished || store.getEntry(entry.id) || entry,
    duplicate: false
  };
}

async function handleSpeak(payload) {
  if (!store || !ttsService) {
    throw new HttpError(503, '词坞还没有准备好，请稍后重试');
  }
  try {
    return await ttsService.synthesize({
      text: payload && payload.text,
      lang: payload && typeof payload.lang === 'string' ? payload.lang : undefined,
      settings: store.getSettings()
    });
  } catch (error) {
    if (error instanceof TtsError) {
      const status =
        error.code === 'too_long'
          ? 413
          : error.code === 'empty' || error.code === 'config'
            ? 400
            : 502;
      throw new HttpError(status, error.message);
    }
    throw error;
  }
}

function retryEntry(id) {
  const entry = store.getEntry(id);
  if (!entry) throw new Error('找不到这条记录');
  if (pendingJobs.has(entry.id)) return entry;
  beginTranslation(entry);
  return entry;
}

function toggleStar(id) {
  const entry = store.getEntry(id);
  if (!entry) throw new Error('找不到这条记录');
  const updated = store.setStarred(id, !entry.starred);
  broadcastEntries();
  return updated;
}

function deleteEntry(id) {
  const removed = store.deleteEntry(id);
  if (removed) {
    broadcastEntries();
  }
  return { ok: removed };
}

function setupIpc() {
  ipcMain.handle('app:getState', () => buildState());

  ipcMain.handle('app:openExternal', async (_event, url) => {
    return openExternalUrl(url);
  });

  ipcMain.handle('app:copyText', (_event, text) => {
    clipboard.writeText(typeof text === 'string' ? text : '');
    return true;
  });

  ipcMain.handle('app:openExtensionFolder', async () => {
    return openExtensionFolder();
  });

  ipcMain.handle('app:openDataFolder', async () => {
    return openDataFolder();
  });

  ipcMain.handle('app:openChromeExtensions', () => openChromeExtensions());

  ipcMain.handle('app:requestQuit', async () => {
    const result = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['继续使用', '退出词坞'],
      defaultId: 0,
      cancelId: 0,
      message: '退出词坞？',
      detail: '退出后将暂停浏览器划词翻译，直到下次启动。'
    });
    if (result.response === 1) {
      quitImmediately();
      return { quit: true };
    }
    return { quit: false };
  });

  ipcMain.handle('app:quit', () => {
    quitImmediately();
  });

  ipcMain.handle('dock:setSide', (_event, side) => setSideFromUi(side));

  ipcMain.handle('dock:setCollapsed', (_event, collapsed) =>
    applyCollapsed(collapsed === true)
  );

  ipcMain.handle('dock:resizePreview', (_event, width) => previewWidth(width));

  ipcMain.handle('dock:commitWidth', (_event, width) => commitWidth(width));

  ipcMain.handle('dock:moveToCursorDisplay', () => moveToCursorDisplay());

  const fromMainWindow = (event) =>
    Boolean(win && !win.isDestroyed() && event.sender === win.webContents);

  ipcMain.on('window:dragStart', (event, point) => {
    if (!fromMainWindow(event)) return;
    startWindowDrag(point);
  });

  ipcMain.on('window:dragMove', (event, point) => {
    if (!fromMainWindow(event)) return;
    moveWindowDrag(point);
  });

  ipcMain.on('window:dragEnd', (event, point) => {
    if (!fromMainWindow(event)) return;
    finishWindowDrag(point);
  });

  ipcMain.handle('entries:toggleStar', (_event, id) => toggleStar(id));

  ipcMain.handle('entries:delete', (_event, id) => deleteEntry(id));

  ipcMain.handle('entries:retry', (_event, id) => {
    const entry = retryEntry(id);
    return { entry };
  });

  ipcMain.handle('entries:translateManual', async (_event, payload) => {
    const rawText =
      typeof payload === 'string'
        ? payload
        : payload && typeof payload.text === 'string'
          ? payload.text
          : '';
    const text = normalizeText(rawText);
    const settings = store.getSettings();
    const targetLang =
      payload && typeof payload === 'object' && typeof payload.targetLang === 'string' && payload.targetLang.trim()
        ? normalizeLanguageCode(payload.targetLang, settings.composeTargetLanguage)
        : settings.composeTargetLanguage;
    const targetInfo = getLanguageInfo(targetLang);
    return handleCapture({
      text,
      targetLang,
      source: { title: `译为${targetInfo.shortLabel}`, url: '' }
    });
  });

  ipcMain.handle('settings:update', (_event, patch) => {
    const next = mergeUserSettings(store.getSettings(), patch);
    const saved = store.setSettings(next);
    broadcastSettings();
    return saved;
  });

  ipcMain.handle('settings:test', async (_event, patch) => {
    const candidate = mergeUserSettings(store.getSettings(), patch);
    const targetLang = candidate.nativeLanguage || 'zh-CN';
    const sampleText =
      targetLang === 'en'
        ? 'La bibliothèque silencieuse sentait le vieux papier.'
        : 'The quiet library smelled of old paper.';
    const sampleSource = targetLang === 'en' ? 'fr' : 'en';
    try {
      const translation = await translator.translate({
        text: sampleText,
        engine: candidate.engine,
        settings: candidate,
        sourceLang: sampleSource,
        targetLang,
        timeoutMs: 40_000
      });
      return { ok: true, translation, engine: candidate.engine };
    } catch (error) {
      return {
        ok: false,
        error: (error && error.message) || '测试失败，请检查设置',
        engine: candidate.engine
      };
    }
  });

  ipcMain.handle('tts:synthesize', async (_event, payload) => {
    if (!store || !ttsService) {
      return { ok: false, error: '词坞还没有准备好，请稍后重试' };
    }
    const text = payload && typeof payload.text === 'string' ? payload.text : '';
    const lang = payload && typeof payload.lang === 'string' ? payload.lang : undefined;
    const candidate =
      payload && payload.patch
        ? mergeUserSettings(store.getSettings(), payload.patch)
        : store.getSettings();
    try {
      const result = await ttsService.synthesize({
        text,
        lang,
        settings: candidate
      });
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        error: (error && error.message) || '语音合成失败，请稍后重试',
        code: (error && error.code) || 'tts'
      };
    }
  });
}

function setupScreenListeners() {
  const handler = () => handleDisplayChange();
  screen.on('display-metrics-changed', handler);
  screen.on('display-added', handler);
  screen.on('display-removed', handler);
}

async function startLocalBridge() {
  try {
    bridge = await startBridge({
      onCapture: handleCapture,
      onSpeak: handleSpeak
    });
  } catch (error) {
    bridgeError = error.message || '无法启动本地服务';
    console.error('[worddock] 本地桥接服务启动失败:', error);
  }
}

async function initialize() {
  try {
    store = new Store(DATA_DIR);
  } catch (error) {
    dialog.showErrorBox(
      '词坞无法启动',
      `无法初始化数据目录：\n${DATA_DIR}\n\n${error.message}`
    );
    app.quit();
    return;
  }

  liveWidth = store.settings.width;
  translator = new Translator();
  ttsService = new TtsService();

  try {
    prepareExtensionForUser();
  } catch (error) {
    console.error('[worddock] 无法准备可选的扩展文件夹:', error);
  }

  app.setAboutPanelOptions({
    applicationName: APP_NAME,
    applicationVersion: app.getVersion(),
    copyright: '把英文，收进词坞。',
    credits: '一个吸附在屏幕侧边的划词翻译与单词本。'
  });

  setupIpc();
  setupScreenListeners();
  await startLocalBridge();
  createWindow();
  createTray();
  buildAppMenu();

  if (process.platform === 'darwin' && tray) {
    try {
      app.dock.hide();
    } catch {
      /* ignore */
    }
  }

  if (!tray) {
    // Without a tray icon the window must stay reachable via the Dock/taskbar.
    win.setSkipTaskbar(false);
    if (process.platform === 'darwin') app.dock?.show();
  }
}

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(initialize).catch((error) => {
    console.error('[worddock] 初始化失败:', error);
    dialog.showErrorBox('词坞无法启动', String(error && error.message ? error.message : error));
    app.quit();
  });

  app.on('activate', () => {
    showWindow();
  });

  app.on('window-all-closed', () => {
    if (!tray) app.quit();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    cancelAnimation();
    if (bridge) {
      bridge.close().catch(() => {});
      bridge = null;
    }
  });
}
