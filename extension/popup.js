'use strict';

const statusEl = document.getElementById('status');
const statusTextEl = document.getElementById('statusText');
const hintEl = document.getElementById('hint');
const retryButton = document.getElementById('retry');

const DEFAULT_HINT =
  '选中或复制英文，点浮框里的「朗读」听发音，点「发送到词坞」翻译并收入单词本。';

function setStatus(kind, text) {
  statusEl.classList.remove('is-checking', 'is-connected', 'is-offline');
  statusEl.classList.add(`is-${kind}`);
  statusTextEl.textContent = text;
  retryButton.disabled = kind === 'checking';
}

function sendPing() {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: 'WORDDOCK_PING' }, (response) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          resolve({
            ok: false,
            message: '没有找到正在运行的词坞桌面端。'
          });
          return;
        }
        resolve(response || { ok: false, message: '没有找到正在运行的词坞桌面端。' });
      });
    } catch {
      resolve({ ok: false, message: '没有找到正在运行的词坞桌面端。' });
    }
  });
}

async function detect() {
  setStatus('checking', '正在检测词坞…');
  retryButton.disabled = true;

  const response = await sendPing();
  if (response && response.ok) {
    setStatus(
      'connected',
      `已连接词坞${response.port ? ` · 127.0.0.1:${response.port}` : ''}`
    );
    hintEl.textContent =
      '在文章页选中或复制英文，浮框里可以朗读发音或发送到词坞翻译。';
  } else {
    setStatus('offline', '未检测到词坞桌面端');
    hintEl.textContent =
      '请先打开词坞（打开后它会吸附在屏幕侧边），再点「重新检测」。';
  }
  retryButton.disabled = false;
}

retryButton.addEventListener('click', detect);
detect();
