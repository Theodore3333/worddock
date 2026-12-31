'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const electronVersion = require('electron/package.json').version;
const platform = process.platform;
const arch = process.arch;

function findFile(directory, filename, depth = 4) {
  if (!directory || depth < 0) return null;
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isFile() && entry.name === filename) return fullPath;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const found = findFile(path.join(directory, entry.name), filename, depth - 1);
    if (found) return found;
  }
  return null;
}

function findElectronZip() {
  const zipName = `electron-v${electronVersion}-${platform}-${arch}.zip`;
  const directories = [
    process.env.ELECTRON_ZIP_DIR,
    path.join(root, '.electron-cache'),
    path.join(os.homedir(), 'Library', 'Caches', 'electron'),
    path.join(os.homedir(), '.cache', 'electron'),
    path.join(os.homedir(), 'AppData', 'Local', 'electron', 'Cache')
  ].filter(Boolean);
  for (const directory of directories) {
    const found = findFile(directory, zipName);
    if (found) return found;
  }
  return null;
}

function makeElectronZipFromInstalled() {
  if (platform !== 'darwin') return null;
  const installedDist = path.join(root, 'node_modules', 'electron', 'dist');
  if (!fs.existsSync(path.join(installedDist, 'Electron.app'))) return null;
  const cacheDir = path.join(root, '.electron-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const targetZip = path.join(
    cacheDir,
    `electron-v${electronVersion}-${platform}-${arch}.zip`
  );
  console.log('Repacking installed Electron for packager:', targetZip);
  execFileSync(
    'ditto',
    [
      '-c',
      '-k',
      '--norsrc',
      '--noextattr',
      '--noqtn',
      '--noacl',
      installedDist,
      targetZip
    ],
    { stdio: 'ignore' }
  );
  return targetZip;
}

async function main() {
  const { packager } = await import('@electron/packager');

  let zipPath = findElectronZip();
  if (!zipPath) zipPath = makeElectronZipFromInstalled();
  const ignore = [
    /^\/\.test-userdata($|\/)/,
    /^\/\.playwright-browsers($|\/)/,
    /^\/\.electron-cache($|\/)/,
    /^\/docs($|\/)/,
    /^\/android($|\/)/,
    /^\/\.github($|\/)/,
    /^\/test($|\/)/,
    /^\/scripts($|\/)/,
    /^\/dist($|\/)/,
    /^\/extension($|\/)/,
    /^\/node_modules($|\/)/,
    /^\/package-lock\.json$/,
    /^\/README\.md$/,
    /^\/\.gitignore$/,
    /^\/\.DS_Store$/
  ];

  const options = {
    dir: root,
    out: path.join(root, 'dist'),
    name: 'WordDock',
    electronVersion,
    platform,
    arch,
    overwrite: true,
    asar: true,
    prune: true,
    icon: path.join(root, 'assets', 'icon.icns'),
    appBundleId: 'com.worddock.app',
    appVersion: pkg.version,
    buildVersion: pkg.version,
    appCategoryType: 'public.app-category.productivity',
    appCopyright: '把英文，收进词坞。',
    extendInfo: {
      CFBundleDisplayName: '词坞',
      NSHumanReadableCopyright: '把英文，收进词坞。'
    },
    extraResource: [path.join(root, 'extension')],
    ignore,
    osxSign: false,
    quiet: false
  };

  if (zipPath) {
    options.electronZipDir = path.dirname(zipPath);
    console.log(`Using cached Electron zip: ${zipPath}`);
  } else {
    options.download = {
      cacheRoot: path.join(root, '.electron-cache')
    };
    console.log('Electron zip not found in cache; packager will download it.');
  }

  const appPaths = await packager(options);
  console.log('Packaged:', appPaths);

  if (platform === 'darwin') {
    for (const outputPath of appPaths) {
      const appPath = outputPath.endsWith('.app')
        ? outputPath
        : (() => {
            const app = fs
              .readdirSync(outputPath, { withFileTypes: true })
              .find((entry) => entry.isDirectory() && entry.name.endsWith('.app'));
            if (!app) throw new Error(`No .app bundle found in ${outputPath}`);
            return path.join(outputPath, app.name);
          })();
      const outputDir = path.dirname(appPath);

      const extensionPath = path.join(
        appPath,
        'Contents',
        'Resources',
        'extension',
        'manifest.json'
      );
      if (!fs.existsSync(extensionPath)) {
        throw new Error(`Extension was not copied into the app: ${extensionPath}`);
      }

      // Put a plain, selectable copy next to the application. Chrome cannot
      // select a folder inside a macOS .app bundle from its directory picker.
      const externalExtension = path.join(outputDir, 'extension');
      fs.rmSync(externalExtension, { recursive: true, force: true });
      fs.cpSync(path.join(root, 'extension'), externalExtension, {
        recursive: true
      });

      // The packager uses the bundle name for Finder; keep the pretty product
      // name in Finder while the executable and bundle stay ASCII-safe.
      const infoPlist = path.join(appPath, 'Contents', 'Info.plist');
      try {
        execFileSync('/usr/libexec/PlistBuddy', [
          '-c',
          'Set :CFBundleDisplayName 词坞',
          infoPlist
        ]);
      } catch (error) {
        console.warn('Could not set CFBundleDisplayName:', error.message);
      }

      const installText = [
        `词坞 WordDock ${pkg.version}`,
        '',
        '1. 把 WordDock.app 拖进「应用程序」并打开；首次打开若被系统拦截，请右键应用 → 打开。',
        '2. 打开 Chrome 或 Edge 的扩展管理页，开启右上角的「开发者模式」。',
        '3. 点击「加载已解压的扩展程序」，选择本文件夹里的 extension 文件夹。',
        '   也可以在应用面板里点「安装浏览器扩展」，应用会把扩展复制到数据目录并在引导中提供「复制路径」。',
        '   请选择带 manifest.json 的 extension 文件夹，不要选择 WordDock.app。',
        '   只需要加载一个词坞扩展副本；重复加载多个路径会出现多个浮框。',
        '4. 刷新已经打开的文章页，选中或复制英文即可。',
        '',
        '安装或更新扩展后需要重新加载扩展并刷新文章页。',
        '数据目录（macOS）：~/Library/Application Support/WordDock/',
        '扩展副本（macOS）：~/Library/Application Support/WordDock/extension/'
      ].join('\n');
      fs.rmSync(path.join(outputDir, '安装说明.txt'), { force: true });
      fs.writeFileSync(path.join(outputDir, 'INSTALL.txt'), installText, 'utf8');

      const zipFile = path.join(
        root,
        'dist',
        `WordDock-${pkg.version}-${platform}-${arch}.zip`
      );
      if (fs.existsSync(zipFile)) fs.rmSync(zipFile);
      // Ditto zips the folder contents at the archive root, so the zip has
      // WordDock.app, extension/ and INSTALL.txt side by side.
      execFileSync(
        'ditto',
        [
          '-c',
          '-k',
          '--norsrc',
          '--noextattr',
          '--noqtn',
          '--noacl',
          outputDir,
          zipFile
        ],
        { stdio: 'inherit' }
      );
      console.log('App bundle:', appPath);
      console.log('Selectable extension folder:', externalExtension);
      console.log('App zip:', zipFile);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
