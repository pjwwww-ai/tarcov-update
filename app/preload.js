'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('navi', {
  kind: 'pc', get: () => ipcRenderer.invoke('get'), act: (type, data) => ipcRenderer.invoke('act', type, data),
  on: (f) => { ipcRenderer.on('patch', (_, p) => f(p)); }, onOcr: (f) => { ipcRenderer.on('ocr', async (_, id, png) => { let t = null; try { t = await f(png); } catch (e) { t = { error: String(e) }; } ipcRenderer.send('ocr', id, t); }); },
});
