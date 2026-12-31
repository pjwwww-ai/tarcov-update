'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('navi', {
  kind: 'pc', get: () => ipcRenderer.invoke('get'), act: (type, data) => ipcRenderer.invoke('act', type, data),
  onList: (f) => { ipcRenderer.on('list', (_, o) => f(o)); }, seen: (t) => ipcRenderer.send('seen', t), // 화면 오른쪽 위 탈출구 목록 읽기
  onFilm: (f) => { ipcRenderer.on('film', (_, o) => f(o)); }, filmed: (r) => ipcRenderer.send('filmed', r), // 스스로 켠 사람의 시험 영상
  on: (f) => { ipcRenderer.on('patch', (_, p) => f(p)); }, onOcr: (f) => { ipcRenderer.on('ocr', async (_, id, o) => { let t = null; try { t = await f(o); } catch (e) { t = { error: String(e) }; } ipcRenderer.send('ocr', id, t); }); },
});
