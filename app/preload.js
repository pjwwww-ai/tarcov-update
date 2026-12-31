'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('navi', {
  kind: 'pc', get: () => ipcRenderer.invoke('get'), act: (type, data) => ipcRenderer.invoke('act', type, data),
  onLook: (f) => { ipcRenderer.on('look', (_, o) => f(o)); }, seen: (t) => ipcRenderer.send('seen', t), // 화면 오른쪽 위 탈출구 목록 읽기
  onWatch: (f) => { ipcRenderer.on('watch', (_, o) => f(o)); }, saw: (r) => ipcRenderer.send('saw', r), // 화면 그림으로 위치 따라가기
  on: (f) => { ipcRenderer.on('patch', (_, p) => f(p)); }, onOcr: (f) => { ipcRenderer.on('ocr', async (_, id, png) => { let t = null; try { t = await f(png); } catch (e) { t = { error: String(e) }; } ipcRenderer.send('ocr', id, t); }); },
});
