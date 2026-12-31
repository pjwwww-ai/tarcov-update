// 보이지 않는 창이 게임 화면을 아주 작게(세로 180칸) 1초에 20장 받아 일꾼에게 넘긴다. 그림은 저장하지도 보내지도 않는다.
let cur = null;
// o: { id 화면, w, h 받을 크기, x, y, vw, vh 그 안에서 게임이 있는 자리, fov, mask, on 보고 있음, anchor 정확한 위치를 알게 됨 }. 없으면 그만둔다
export function watch(o, saw) {
  if (!o) { cur?.close(); cur = null; return; } if (o.anchor && !o.id) { cur?.w.postMessage({ anchor: true }); return; } if (o.on != null && !o.id) { cur?.w.postMessage({ on: o.on }); return; }
  const key = JSON.stringify([o.id, o.w, o.h, o.x, o.y, o.vw, o.vh, o.fov]); if (cur?.key === key) { cur.w.postMessage({ on: o.on }); return; } watch(null);
  const J = (cur = { key, w: new Worker(new URL('./eyework.js', import.meta.url), { type: 'module' }), track: null, off: false, close() { this.off = true; this.track?.stop(); this.w.terminate(); } }); J.w.onmessage = (e) => { if (e.data.end || e.data.error) { if (cur === J) watch(null); } if (!J.off || e.data.error) saw(e.data); }; J.w.onerror = (e) => saw({ error: e.message || 'worker' }); J.w.postMessage({ o, on: o.on });
  open(J, o).catch((e) => { saw({ error: String(e?.message || e) }); if (cur === J) watch(null); });
}
async function open(J, o) {
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: o.id, minWidth: o.w, maxWidth: o.w, minHeight: o.h, maxHeight: o.h, maxFrameRate: 20 } } }); J.track = s.getVideoTracks()[0]; if (J.off) return J.track.stop();
  const { readable } = new MediaStreamTrackProcessor({ track: J.track, maxBufferSize: 2 }); J.w.postMessage({ open: readable }, [readable]);
}
