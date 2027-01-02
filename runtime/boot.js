'use strict';
// 시작 파일. 설치할 때 한 번 놓이고, versions 폴더에서 가장 새 프로그램 묶음을 골라 연다.
// 새 버전이 제대로 켜지지 않으면 앞 버전으로 돌아간다.
const { app, dialog } = require('electron'); const path = require('path'); const fs = require('original-fs');
const RUNTIME = 1, home = process.env.NAVI_HOME || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'TarkovNavi'), versions = path.join(home, 'versions'), mark = path.join(versions, 'state.json');
const cmp = (a, b) => { const A = a.split('.').map(Number), B = b.split('.').map(Number); return A[0] - B[0] || A[1] - B[1] || A[2] - B[2]; };
fs.mkdirSync(path.join(home, 'data', 'web'), { recursive: true }); app.setPath('userData', path.join(home, 'data', 'web')); app.setName('타르코프 내비');
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  let st = {}; try { st = JSON.parse(fs.readFileSync(mark, 'utf8')); } catch {} st.bad ||= {};
  const keep = () => { try { fs.writeFileSync(mark, JSON.stringify(st)); } catch {} };
  if (st.trying && st.tries >= 3) { st.bad[st.trying] = Date.now(); st.trying = null; } // 세 번 켜도 화면이 안 뜬 버전
  let all = []; try { all = fs.readdirSync(versions).filter((f) => /^\d+\.\d+\.\d+\.asar$/.test(f)).map((f) => f.slice(0, -5)).sort(cmp).reverse(); } catch {} const good = all.filter((v) => !st.bad[v]), v = good[0] || all[0];
  if (!v) { app.whenReady().then(() => { dialog.showErrorBox('타르코프 내비', '프로그램 파일이 없습니다. 설치 파일을 다시 받아 설치해 주세요.\nhttps://github.com/pjwwww-ai/tarcov-update'); app.exit(1); }); } else {
    st.tries = st.trying === v ? (st.tries || 0) + 1 : 1; st.trying = v; keep();
    global.naviBoot = { runtime: RUNTIME, home, versions, version: v, confirm() { if (!st.trying) return; st.trying = null; st.tries = 0; keep(); for (const o of all.filter((x) => cmp(x, v) < 0).slice(1)) { try { fs.unlinkSync(path.join(versions, o + '.asar')); } catch {} } } };
    try { require(path.join(versions, v + '.asar', 'main', 'index.js')); } catch (e) { // 막 받은 파일을 백신이 붙들고 있어 한 번 못 열었을 수도 있다. 세 번까지는 같은 버전을 다시 열어 본다
      try { fs.appendFileSync(path.join(home, 'data', 'log.txt'), `${new Date().toISOString()} ${v} 을 열지 못함 ${st.tries}번째 ${String((e && e.stack) || e).slice(0, 500)}\n`); } catch {} if (st.tries >= 3) { st.bad[v] = Date.now(); st.trying = null; } keep(); const more = all.filter((x) => !st.bad[x]).length; if (more) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500); app.whenReady().then(() => { if (more) app.relaunch(); else dialog.showErrorBox('타르코프 내비', '프로그램을 열지 못했습니다. 설치 파일을 다시 받아 설치해 주세요.\n\n' + String(e && e.message)); app.exit(1); }); }
  }
}
