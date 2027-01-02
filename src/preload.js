'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return;
  ipcRenderer.on(channel, (_event, payload) => {
    try {
      callback(payload);
    } catch (error) {
      console.error('[worddock] renderer callback failed', error);
    }
  });
}

contextBridge.exposeInMainWorld('worddock', {
  getState: () => ipcRenderer.invoke('app:getState'),

  onEntries: (callback) => subscribe('state:entries', callback),
  onSettings: (callback) => subscribe('state:settings', callback),
  onOpenSettings: (callback) => subscribe('ui:openSettings', callback),
  onOpenGuide: (callback) => subscribe('ui:openGuide', callback),

  setSide: (side) => ipcRenderer.invoke('dock:setSide', side),
  setCollapsed: (collapsed) =>
    ipcRenderer.invoke('dock:setCollapsed', collapsed === true),
  resizePreview: (width) => ipcRenderer.invoke('dock:resizePreview', width),
  commitWidth: (width) => ipcRenderer.invoke('dock:commitWidth', width),
  moveToCursorDisplay: () => ipcRenderer.invoke('dock:moveToCursorDisplay'),

  dragStart: (point) => ipcRenderer.send('window:dragStart', point),
  dragMove: (point) => ipcRenderer.send('window:dragMove', point),
  dragEnd: (point) => ipcRenderer.send('window:dragEnd', point),

  toggleStar: (id) => ipcRenderer.invoke('entries:toggleStar', id),
  deleteEntry: (id) => ipcRenderer.invoke('entries:delete', id),
  retryEntry: (id) => ipcRenderer.invoke('entries:retry', id),
  translateManual: (payload) => ipcRenderer.invoke('entries:translateManual', payload),

  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  testTranslation: (patch) => ipcRenderer.invoke('settings:test', patch),
  synthesizeSpeech: (payload) => ipcRenderer.invoke('tts:synthesize', payload),

  copyText: (text) => ipcRenderer.invoke('app:copyText', text),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  openExtensionFolder: () =>
    ipcRenderer.invoke('app:openExtensionFolder'),
  openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),
  openChromeExtensions: () => ipcRenderer.invoke('app:openChromeExtensions'),
  requestQuit: () => ipcRenderer.invoke('app:requestQuit'),
  quit: () => ipcRenderer.invoke('app:quit')
});
