'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const electronPath = require('electron');

const root = path.resolve(__dirname, '..');
const env = { ...process.env };
// Some automation environments export this; it makes the Electron binary act
// as Node instead of starting the app.
delete env.ELECTRON_RUN_AS_NODE;

const extraFlags = (process.env.WORDDOCK_ELECTRON_FLAGS || '')
  .split(/\s+/)
  .filter(Boolean);

const child = spawn(electronPath, [...extraFlags, '.'], {
  cwd: root,
  env,
  stdio: 'inherit'
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code === null ? 0 : code;
});

child.on('error', (error) => {
  console.error(`无法启动词坞：${error.message}`);
  process.exitCode = 1;
});
