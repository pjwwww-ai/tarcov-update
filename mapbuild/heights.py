"""지형 높이와 층 높이를 실제 좌표 표본에서 되살린다.

points/<맵>.json 은 게임 안 물건과 스폰 자리의 (x, y, z) 를 cm 로 적은 것이다.
땅은 '가장 낮은 쪽에 붙는' 매끈한 면으로 맞춘다. 물건은 탁자나 위층에도 있으므로
땅보다 위에 있는 점은 약하게, 아래에 있는 점은 강하게 당긴다. 지하 시설의 점은 뺀다.
"""
import json
import os

import numpy as np
import shapely
from scipy import sparse
from scipy.sparse.linalg import spsolve
from shapely.geometry import Point

HERE = os.path.dirname(os.path.abspath(__file__))


def load_points(key):
    """월드 좌표 (X, Z, y, 종류) 배열. 종류 1 = 스폰 자리"""
    f = os.path.join(HERE, "points", key + ".json")
    if not os.path.exists(f):
        return None
    d = json.load(open(f, encoding="utf-8"))
    out = []
    for name, k in (("spawn", 1), ("loot", 0)):
        a = np.array(d[name], float).reshape(-1, 3) / 100
        out.append(np.stack([-a[:, 0], a[:, 2], a[:, 1], np.full(len(a), k)], 1))
    return np.concatenate(out)


class Levels:
    """tarkov-dev maps.json 의 층 높이 범위"""

    def __init__(self, mj, layer_level):
        self.rows = []
        for lay in mj.get("layers", []):
            lev = layer_level.get(lay.get("svgLayer")) if lay.get("svgLayer") else layer_level.get(lay["name"])
            if lev is None:
                continue
            for e in lay.get("extents", []):
                bs = []
                for b in e.get("bounds") or []:
                    (ax, az), (bx, bz) = b[0], b[1]
                    bs.append((min(-ax, -bx), min(az, bz), max(-ax, -bx), max(az, bz)))
                self.rows.append((lev, e["height"][0], e["height"][1], bs))

    def range(self, lev, x, z):
        best = None
        for l, lo, hi, bs in self.rows:
            if l != lev:
                continue
            if not bs:
                best = best or (lo, hi)
            elif any(a <= x <= c and b <= z <= d for a, b, c, d in bs):
                return lo, hi
        return best

    def ceiling(self, x, z):
        """1층 위쪽 끝: 그 자리에서 가장 낮은 위층의 시작 높이"""
        v = [r[0] for r in (self.range(l, x, z) for l in range(2, 8)) if r and r[0] > -900]
        return min(v) if v else None

    def under(self, x, z):
        r = self.range(-1, x, z)
        return r[1] if r else None


def fit(px, pz, py, w0, nx, nz, cell, x0, z0, lam, iters=14, tension=0.002, fixed=None):
    """낮은 쪽에 붙는 매끈한 면. fixed 인 점은 버리지 않는다."""
    n = (nx + 1) * (nz + 1)
    fx = np.clip((px - x0) / cell, 0, nx - 1e-6)
    fz = np.clip((pz - z0) / cell, 0, nz - 1e-6)
    i, j = fx.astype(int), fz.astype(int)
    u, v = fx - i, fz - j
    s = nx + 1
    rows = np.repeat(np.arange(len(px)), 4)
    cols = np.stack([j * s + i, j * s + i + 1, (j + 1) * s + i, (j + 1) * s + i + 1], 1).ravel()
    vals = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], 1).ravel()
    A = sparse.csr_matrix((vals, (rows, cols)), (len(px), n))
    d2 = lambda m: sparse.diags([1., -2., 1.], [0, 1, 2], shape=(m - 2, m))
    d1 = lambda m: sparse.diags([-1., 1.], [0, 1], shape=(m - 1, m))
    I = sparse.identity
    X2, Z2 = sparse.kron(I(nz + 1), d2(nx + 1)), sparse.kron(d2(nz + 1), I(nx + 1))
    XZ = sparse.kron(d1(nz + 1), d1(nx + 1))
    X1, Z1 = sparse.kron(I(nz + 1), d1(nx + 1)), sparse.kron(d1(nz + 1), I(nx + 1))
    R = lam * (X2.T @ X2 + Z2.T @ Z2 + 2 * XZ.T @ XZ) + tension * (X1.T @ X1 + Z1.T @ Z1) + 1e-7 * I(n)
    w = w0.copy()
    h = np.full(n, np.average(py, weights=w0))
    scales = np.geomspace(7, .45, iters)
    for sc in scales:
        W = sparse.diags(w)
        h = spsolve((A.T @ W @ A + R * max(1, sc / 2)).tocsc(), A.T @ (w * py))
        r = py - A @ h
        up = np.where(r > 0, .55 * sc, 1.6 * sc)  # 위쪽 점은 더 빨리 버린다
        w = w0 / (1 + (r / up) ** 2) ** 2 * np.where(r > sc * .7, .35, 1)
        if fixed is not None:
            w = np.where(fixed, w0, w)
    return h.reshape(nz + 1, nx + 1), py - A @ h


def low_cluster(ys, need=2, span=.3):
    """바닥에 놓인 물건 무리의 높이"""
    ys = np.sort(ys)
    if not len(ys):
        return None
    need = max(need, int(len(ys) * .06))
    for k in range(len(ys)):
        if np.searchsorted(ys, ys[k] + span, "right") - k >= need:
            return float(ys[k])
    return float(ys[0])


def grid_in(poly, step):
    a, b, c, d = poly.bounds
    X, Z = np.meshgrid(np.arange(a + step / 2, c, step), np.arange(b + step / 2, d, step))
    X, Z = X.ravel(), Z.ravel()
    m = shapely.contains_xy(poly, X, Z) if len(X) else np.zeros(0, bool)
    return X[m], Z[m]


def water_pins(cfg, mats, t):
    """물은 둘레 땅보다 낮고 평평하게, 물을 건너는 길(다리)은 둑 높이로 잡아 주는 점 (X, Z, y, 무게)"""
    W = mats.get("water")
    if W is None or W.is_empty:
        return np.zeros((0, 4))
    road = shapely.unary_union([mats[m] for m in ("tarmac", "gravel", "cement", "wood") if m in mats])
    bridge = road.intersection(W.buffer(16).buffer(-15.5))
    near = bridge.buffer(5)
    out = []
    for p in W.geoms:
        if p.area < 40:
            continue
        x, z = grid_in(p, t.cell * .75)
        if not len(x):
            c = p.representative_point()
            x, z = np.array([c.x]), np.array([c.y])
        k = ~shapely.contains_xy(near, x, z)
        x, z = x[k], z[k]
        if cfg.get("sea") is not None and p.area > 60000 and cfg.get("sea_ok", lambda q: True)(p):
            out += [(a, b, cfg["sea"], 1.) for a, b in zip(x, z)]
            continue
        n = max(12, int(p.exterior.length / 8))
        q = np.array([p.exterior.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
        by = t.at(q[:, 0], q[:, 1])
        a, b, c, d = p.bounds
        big = max(c - a, d - b) > 170 and p.area < .42 * (c - a) * (d - b)     # 강은 자리마다, 호수는 한 높이로
        drop = cfg.get("water_drop", .7)
        for X, Z in zip(x, z):
            s = by[np.hypot(q[:, 0] - X, q[:, 1] - Z) < 60] if big else by
            out.append((X, Z, (np.percentile(s, 18) if len(s) else np.percentile(by, 18)) - drop, .8))
    if not bridge.is_empty:
        for p in getattr(bridge, "geoms", [bridge]):
            if p.area > 12 and p.geom_type == "Polygon":
                x, z = grid_in(p, 5)
                out += [(a, b, float(y), 1.2) for a, b, y in zip(x, z, t.at(x, z))]
    return np.array(out).reshape(-1, 4)


def rock_lift(cfg, mats, h, g, nx, nz, cell, x0, z0):
    """걸어 다니는 점이 없는 큰 바위 지대는 절벽처럼 솟게 한다."""
    R, top = mats.get("rock"), cfg.get("rock_lift", 0)
    if not top or R is None or R.is_empty:
        return h
    from scipy import ndimage
    from scipy.spatial import cKDTree
    X, Z = np.meshgrid(x0 + np.arange(nx + 1) * cell, z0 + np.arange(nz + 1) * cell)
    m = shapely.contains_xy(R, X.ravel(), Z.ravel()).reshape(X.shape)
    inner = ndimage.distance_transform_edt(np.pad(m, 1, constant_values=True))[1:-1, 1:-1] * cell
    far = cKDTree(g[:, :2]).query(np.stack([X.ravel(), Z.ravel()], 1))[0].reshape(X.shape)
    rng = np.random.default_rng(3)
    n = ndimage.zoom(rng.random((nz // 3 + 3, nx // 3 + 3)), 3, order=1)[:nz + 1, :nx + 1] * .55 + rng.random(X.shape) * .45
    up = np.clip(inner * .75, 0, top) * np.clip((far - cell * .8) / 26, 0, 1)
    return h + up * (.55 + .8 * n)


def terrain_for(key, cfg, x0, z0, nx, nz, cell, mats, Terrain, footprint, mj=None, under=None, below=None):
    P = load_points(key)
    if P is None:
        t = Terrain(x0, z0, nx, nz, cell)
        return t, dict(flat=True, floor_y=lambda lev, dy: dy, room_y=lambda lev, p, dy: dy)
    lv = Levels(mj or {}, cfg.get("layer_level", {}))
    inside = shapely.contains_xy(footprint.buffer(.4), P[:, 0], P[:, 1]) if not footprint.is_empty else np.zeros(len(P), bool)
    g = P[(P[:, 0] > x0) & (P[:, 0] < x0 + nx * cell) & (P[:, 1] > z0) & (P[:, 1] < z0 + nz * cell)]
    ins = shapely.contains_xy(footprint.buffer(.4), g[:, 0], g[:, 1]) if not footprint.is_empty else np.zeros(len(g), bool)
    w = np.where(g[:, 3] == 1, 2.5, 1.0) * np.where(ins, cfg.get("indoor_weight", .12), 1)
    keep = np.ones(len(g), bool)
    for k, (x, z, y, _) in enumerate(g):
        u, c = lv.under(x, z), lv.ceiling(x, z)
        if u is not None and y < u + cfg.get("under_pad", 0):
            keep[k] = False
        if c is not None and y > c and ins[k]:
            keep[k] = False
    if below is not None:                          # 방마다 높이를 아는 지하(리저브): 그 안에 있는 점은 뺀다
        keep &= ~below(g[:, :3])
    if under is not None and not under.is_empty:   # 지하층 도면 아래에 있는 점은 지상 점보다 믿지 않는다
        w = np.where(shapely.contains_xy(under.buffer(1), g[:, 0], g[:, 1]), w * .08, w)
    lo, hi = cfg.get("ground_range", (-1e4, 1e4))
    keep &= (g[:, 2] > lo) & (g[:, 2] < hi)
    for (a, b, c, d), (ylo, yhi) in cfg.get("ground_boxes", []):  # 게임 좌표 네모 안에서만 쓰는 범위
        q = (-g[:, 0] >= a) & (-g[:, 0] <= c) & (g[:, 1] >= b) & (g[:, 1] <= d)
        keep &= ~q | ((g[:, 2] > ylo) & (g[:, 2] < yhi))
    g, w, ins = g[keep], w[keep], ins[keep]
    # 가까이 뭉친 점은 묶어서 한 무리로 본다 (한 방에 수십 개가 몰려 있어도 한 표)
    q = np.round(g[:, :2] / 3).astype(int)
    _, inv, cnt = np.unique(q, axis=0, return_inverse=True, return_counts=True)
    w = w / np.sqrt(cnt[inv.ravel()])
    extra = cfg.get("ground_pins", [])                      # 표본이 없는 곳을 손으로 잡아 주는 점 (게임 x, z, y)
    if extra:
        e = np.array([(-a, b, c, 1) for a, b, c in extra], float)
        g, w, ins = np.concatenate([g, e]), np.concatenate([w, np.full(len(e), 4.)]), np.concatenate([ins, np.zeros(len(e), bool)])
    h, r = fit(g[:, 0], g[:, 1], g[:, 2], w, nx, nz, cell, x0, z0, cfg.get("smooth", .02))
    pins = water_pins(cfg, mats, Terrain(x0, z0, nx, nz, cell, h.astype(np.float32)))
    if len(pins):
        a = np.concatenate([g[:, :3], pins[:, :3]])
        h, r = fit(a[:, 0], a[:, 1], a[:, 2], np.concatenate([w, pins[:, 3]]), nx, nz, cell, x0, z0, cfg.get("smooth", .02),
                   fixed=np.concatenate([np.zeros(len(g), bool), np.ones(len(pins), bool)]))
        r = r[:len(g)]
    h = rock_lift(cfg, mats, h, g, nx, nz, cell, x0, z0)
    if cfg.get("spawn_lift"):
        h -= cfg["spawn_lift"]
    t = Terrain(x0, z0, nx, nz, cell, h.astype(np.float32))
    o = ~ins
    print(f"   땅 표본 {o.sum()} (실내 {ins.sum()}), 야외 점 가운데 땅에서 -0.6~+0.6m: {np.mean(np.abs(r[o]) < .6):.0%}, +0.6m 위: {np.mean(r[o] > .6):.0%}, -0.6m 아래: {np.mean(r[o] < -.6):.0%}; 높이 {h.min():.1f}~{h.max():.1f}")

    A = P[inside]
    memo = {}

    def room_y(lev, poly, dy):
        c = poly.representative_point()
        k = (lev, round(c.x, 1), round(c.y, 1), round(poly.area))
        if k in memo:
            return memo[k]
        near = poly.buffer(.3)
        bx = near.bounds
        s = P[(P[:, 0] >= bx[0]) & (P[:, 0] <= bx[2]) & (P[:, 1] >= bx[1]) & (P[:, 1] <= bx[3])]
        s = s[shapely.contains_xy(near, s[:, 0], s[:, 1])]
        gy = float(t.at(c.x, c.y))
        rg = lv.range(lev, c.x, c.y)
        y = None

        def over(a, up):                           # 그 높이에서 위로 up m 안에 놓인 것의 수
            return int(((s[:, 2] > a - .05) & (s[:, 2] < a + up)).sum())
        if lev == 1:
            ce = lv.ceiling(c.x, c.y)
            un = lv.under(c.x, c.y)
            m = (s[:, 2] > max(gy - cfg.get("floor_drop", 1.2), un if un is not None and un < gy - .3 else -1e9)) & (s[:, 2] < min(gy + 2.6, (ce if ce is not None else 1e9) - .4))
            y = low_cluster(s[m, 2])
            if y is not None and ((over(y, .35) < 2 and y < gy - .6) or (over(y, 1.5) < 5 and y > gy + 1.6)):
                y = None                           # 한두 개뿐이면 지하로 떨어진 것이거나 선반 위에 얹힌 것이다
            y = gy + .15 if y is None else y
        elif rg and (rg[0] > -900 or lev == -1):
            hi2 = min(rg[1], rg[0] + 3.2) if rg[0] > -900 else rg[1]
            m = (s[:, 2] > rg[0] - .2) & (s[:, 2] < hi2 - .2)
            y = low_cluster(s[m, 2], need=3 if lev == -1 else 2)
            if y is not None and lev > 1 and over(y, 1.5) < 3 and y > rg[0] + .8:
                y = None
            if y is None:
                y = rg[0] + .1 if rg[0] > -900 else gy + dy
        else:
            m = np.abs(s[:, 2] - (gy + dy + .4)) < 1.5
            y = low_cluster(s[m, 2])
            y = gy + dy if y is None else y
        memo[k] = y = float(y) - .04
        return y

    return t, dict(flat=False, floor_y=lambda lev, dy: None, room_y=room_y)
