// 시험에 쓰는 가짜 화면: 창문이 늘어선 네모난 마당(24 × 16 m)과 얼룩진 바닥. 눈높이 1.6 m. 한 화소를 아홉 군데에서 재어 고르게 한다(게임 화면도 크게 그린 것을 줄여서 본다)
let seed = 11; export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, D = Math.PI / 180, W = 320, H = 180;
const spot = Float32Array.from({ length: 256 * 256 }, rnd), stain = (x, z) => { const u = Math.floor(x), v = Math.floor(z), s = x - u, t = z - v, q = (i, j) => spot[(((v + j) & 255) << 8) + ((u + i) & 255)]; return (q(0, 0) * (1 - s) + q(1, 0) * s) * (1 - t) + (q(0, 1) * (1 - s) + q(1, 1) * s) * t; };
// x·z 자리(m), yaw 보는 쪽, pitch 고개(도), fov 세로 시야각, road 바닥에 차선, rough 벽도 얼룩지고 창문마다 밝기가 다르다(모두 같으면 창문 하나만큼 헷갈린다)
export const see = ({ x = 0, z = 0, yaw = 0, pitch = 0, fov = 54, road = false, rough = false }) => {
  const f = H / 2 / Math.tan((fov / 2) * D);
  const Y = new Uint8Array(W * H), sy = Math.sin(yaw * D), cy = Math.cos(yaw * D), sp = Math.sin(pitch * D), cp = Math.cos(pitch * D); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let sum = 0; for (let q = 0; q < 9; q++) {
    const a = (i + (q % 3) / 3 + 1 / 6 - W / 2) / f, b = -(j + Math.floor(q / 3) / 3 + 1 / 6 - H / 2) / f, up = b * cp + sp, go = cp - b * sp, dx = a * cy + go * sy, dz = go * cy - a * sy, tx = dx > 0 ? (12 - x) / dx : (-12 - x) / dx, tz = dz > 0 ? (8 - z) / dz : (-8 - z) / dz, t = Math.min(tx, tz), h = 1.6 + up * t; let c;
    if (h < 0) { const k = -1.6 / up, X = x + dx * k, Z = z + dz * k; c = road ? (Math.abs((((X % 2.4) + 2.4) % 2.4) - 1.2) < 0.1 ? 235 : 70 + 26 * stain(X * 3 + 40, Z * 3 + 40) + 18 * stain(X * 9 + 90, Z * 9 + 7)) : 60 + 70 * stain(X * 3 + 40, Z * 3 + 40) + 50 * stain(X * 9 + 90, Z * 9 + 7); } else if (h > 7) c = 205; else { const w = tx < tz ? z + dz * t : x + dx * t, u = ((w % 2) + 2) % 2, v = h % 2.4, pane = u > 0.6 && u < 1.5 && v > 0.9 && v < 2, side = tx < tz ? (dx > 0 ? 0 : 50) : dz > 0 ? 100 : 150; c = !rough ? (pane ? 35 : 130) : pane ? 25 + 60 * spot[((Math.floor(w / 2) + side + 20) << 3) + Math.floor(h / 2.4)] : 95 + 45 * stain(w * 2 + side, h * 2) + 40 * stain(w * 7 + side, h * 7 + 9); } sum += c / 9;
  } Y[j * W + i] = Math.max(0, Math.min(255, sum + (rnd() - 0.5) * 8)); } return Y;
};
