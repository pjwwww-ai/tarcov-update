"""SVG 도면 + 높이 자료 -> 앱이 읽는 3D 맵 파일(.tnm)

사용: python build.py <svg폴더> <maps.json> <출력폴더> [맵키 ...]
"""
import gzip
import io
import json
import math
import os
import random
import struct
import sys

import mapbox_earcut
import numpy as np
import shapely
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, MultiPolygon, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

from config import MAPS
from svgmap import Georef, SvgMap, load_maps_json, polygons, reproject

# 바닥 재질 번호. 앱의 palette 와 순서가 같아야 한다.
MAT = {"land": 0, "cement": 1, "tarmac": 2, "gravel": 3, "water": 4, "wood": 5, "trees": 6, "rock": 7, "floor": 8,
       "locked": 9, "edge": 10, "danger": 11}
GROUND_CLASS = [("water", "water"), ("land", "land"), ("cement", "cement"), ("tarmac", "tarmac"), ("gravel", "gravel"),
                ("wood", "wood"), ("trees", "trees"), ("road_tarmac", "tarmac"), ("road_gravel", "gravel"), ("floor", "floor"),
                ("structure", "cement")]


def clean(g, eps=0.02):
    g = polygons(g)
    if g.is_empty:
        return g
    g = polygons(shapely.make_valid(g.simplify(eps)))
    return MultiPolygon([p for p in g.geoms if p.area > 0.05])


def ring10(ring):
    """고리를 데시미터 정수 배열로"""
    out = []
    last = None
    for x, y in list(ring.coords)[:-1]:
        p = (round(x * 10), round(y * 10))
        if p != last:
            out += p
            last = p
    return out


def rings10(poly):
    r = [ring10(poly.exterior)] + [ring10(i) for i in poly.interiors if Polygon(i).area > 0.2]
    return [x for x in r if len(x) >= 6]


class Terrain:
    """격자 높이. 삼각형은 (i,j)-(i+1,j+1) 대각선으로 나눈다."""

    def __init__(self, x0, z0, nx, nz, cell, h=None):
        self.x0, self.z0, self.nx, self.nz, self.cell = x0, z0, nx, nz, cell
        self.h = np.zeros((nz + 1, nx + 1), np.float32) if h is None else h

    def at(self, x, z):
        fx = np.clip((np.asarray(x, float) - self.x0) / self.cell, 0, self.nx - 1e-6)
        fz = np.clip((np.asarray(z, float) - self.z0) / self.cell, 0, self.nz - 1e-6)
        i, j = fx.astype(int), fz.astype(int)
        u, v = fx - i, fz - j
        a, b, c, d = self.h[j, i], self.h[j, i + 1], self.h[j + 1, i + 1], self.h[j + 1, i]
        return np.where(u >= v, a + (b - a) * u + (c - b) * v, a + (d - a) * v + (c - d) * u)


def split_cells(geom, t, out, mat):
    """도형을 지형 삼각형 단위로 잘라 삼각분할한다."""
    def rec(g, i0, j0, i1, j1):
        if g.is_empty:
            return
        x0, z0 = t.x0 + i0 * t.cell, t.z0 + j0 * t.cell
        x1, z1 = t.x0 + i1 * t.cell, t.z0 + j1 * t.cell
        if i1 - i0 == 1 and j1 - j0 == 1:
            full = g.area > (x1 - x0) * (z1 - z0) * 0.99999
            for tri in ([(x0, z0), (x1, z0), (x1, z1)], [(x0, z0), (x1, z1), (x0, z1)]):
                if full:
                    out.append((tri, [0, 1, 2], mat))
                    continue
                for p in polygons(g.intersection(Polygon(tri))).geoms:
                    if p.area < 0.004:
                        continue
                    rings = [list(p.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in p.interiors]
                    pts = [q for r in rings for q in r]
                    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
                    idx = mapbox_earcut.triangulate_float64(np.array(pts, np.float64), ends)
                    if len(idx):
                        out.append((pts, idx.tolist(), mat))
            return
        if i1 - i0 >= j1 - j0:
            im = (i0 + i1) // 2
            xm = t.x0 + im * t.cell
            rec(polygons(g.intersection(box(x0 - 1, z0 - 1, xm, z1 + 1))), i0, j0, im, j1)
            rec(polygons(g.intersection(box(xm, z0 - 1, x1 + 1, z1 + 1))), im, j0, i1, j1)
        else:
            jm = (j0 + j1) // 2
            zm = t.z0 + jm * t.cell
            rec(polygons(g.intersection(box(x0 - 1, z0 - 1, x1 + 1, zm))), i0, j0, i1, jm)
            rec(polygons(g.intersection(box(x0 - 1, zm, x1 + 1, z1 + 1))), i0, jm, i1, j1)
    rec(polygons(geom), 0, 0, t.nx, t.nz)


def raster(geoms, w, h, fx, fill=1, dtype=np.uint8, values=None, scale=2):
    """도형들을 격자에 칠한다."""
    im = Image.new("F" if dtype == np.float32 else "L", (w * scale, h * scale), 0)
    d = ImageDraw.Draw(im)
    for k, g in enumerate(geoms):
        v = values[k] if values is not None else fill
        for p in polygons(g).geoms:
            d.polygon([(a * scale, b * scale) for a, b in (fx(x, y) for x, y in p.exterior.coords)], fill=v)
            for r in p.interiors:
                d.polygon([(a * scale, b * scale) for a, b in (fx(x, y) for x, y in r.coords)], fill=0)
    a = np.asarray(im, np.float32)
    if scale > 1:
        a = a.reshape(h, scale, w, scale)
        a = a.max(axis=(1, 3)) if dtype == np.uint8 and values is None else a.mean(axis=(1, 3))
    return a


def boulders(polys, t, hmax, rnd):
    """바위 도형 안에 점을 뿌려 삼각형 그물을 만든다. 가장자리는 땅에 묻고 안쪽은 솟게 한다."""
    from scipy.spatial import Delaunay
    P, I = [], []
    for p in polys:
        p = Polygon(p.exterior).simplify(.25)
        if p.area < .6 or p.is_empty:
            continue
        r = math.sqrt(p.area)
        step = max(.9, r / 5.5)
        n = max(6, int(p.exterior.length / step))
        ring = np.array([p.exterior.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
        a, b, c, d = p.bounds
        X, Z = np.meshgrid(np.arange(a, c + step, step), np.arange(b, d + step * .87, step * .87))
        X[1::2] += step / 2
        q = np.stack([X.ravel(), Z.ravel()], 1)
        q += np.array([[rnd.uniform(-.28, .28) * step, rnd.uniform(-.28, .28) * step] for _ in range(len(q))])
        q = q[shapely.contains_xy(p.buffer(-step * .35), q[:, 0], q[:, 1])]
        if not len(q):
            c0 = p.representative_point()
            q = np.array([[c0.x, c0.y]])
        pts = np.concatenate([ring, q])
        e = shapely.distance(shapely.points(q), p.exterior)
        inr = max(e.max(), .3)
        h = min(hmax, .7 + r * .42)
        up = h * (1 - (1 - np.clip(e / (inr * .85), 0, 1)) ** 2.2) * np.array([rnd.uniform(.72, 1.12) for _ in e])
        y = t.at(pts[:, 0], pts[:, 1]) + np.concatenate([np.full(len(ring), -.35), up])
        tri = Delaunay(pts).simplices
        m = pts[tri].mean(1)
        tri = tri[shapely.contains_xy(p, m[:, 0], m[:, 1])]
        k = len(P)
        P += [(x, yy, z) for (x, z), yy in zip(pts, y)]
        I += [int(v) + k for tr in tri for v in tr]
    return P, I


def gable(p):
    """네모에 가까운 집이면 용마루 선 [x1, z1, x2, z2, 반폭] (m)"""
    if len(p.interiors) or p.area < 14:
        return None
    r = p.minimum_rotated_rectangle
    if r.geom_type != "Polygon" or p.area / r.area < .82:
        return None
    c = list(r.exterior.coords)[:4]
    e = [math.dist(c[i], c[(i + 1) % 4]) for i in range(4)]
    i = 0 if e[0] < e[1] else 1          # 짧은 변
    m = lambda a, b: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    a, b = m(c[i], c[i + 1]), m(c[(i + 2) % 4], c[(i + 3) % 4])
    return [round(v, 1) for v in (*a, *b, e[i] / 2)]


def load_svg(svgdir, cfg, mj):
    s = SvgMap(os.path.join(svgdir, cfg["svg"] + ".svg"))
    b = cfg.get("bounds") or mj.get("svgBounds") or mj["bounds"]
    g = Georef(s.viewbox, b, cfg.get("rotation", mj["coordinateRotation"]))
    k = g.scale()
    for sh in s.shapes:
        if sh.poly is not None and not sh.poly.is_empty:
            sh.poly = polygons(shapely.make_valid(reproject(sh.poly, g.world)))
        if sh.line:
            sh.line = [reproject(ln, g.world) for ln in sh.line if ln.length > 0]
        sh.width *= k
    return s, g, k


def build(key, svgdir, mapsjson, outdir):
    cfg = MAPS[key]
    if cfg.get("maker") == "line":
        import line
        return line.build(key, cfg, None, svgdir, None, outdir)
    mj = load_maps_json(mapsjson)[key]
    if cfg.get("kind") == "indoor":
        import indoor
        return indoor.build(key, cfg, mj, svgdir, os.path.join(os.path.dirname(mapsjson), "../../public/maps"), outdir)
    s, geo, scale = load_svg(svgdir, cfg, mj)
    rnd = random.Random(7)
    ground_layer = mj.get("svgLayer") or cfg.get("ground", "Ground_Level")
    G = [x for x in s.shapes if x.layer == ground_layer]
    has = lambda x, c: c in x.cls

    # ── 1. 바닥 재질: 그린 순서대로 위에 있는 것이 아래를 덮는다
    layers = []
    for x in G:
        for c, m in GROUND_CLASS:
            if has(x, c):
                if c.startswith("road_"):
                    g = unary_union([ln.buffer(max(x.width, 3) / 2, cap_style="flat") for ln in x.line])
                else:
                    g = x.poly
                if g is not None and not g.is_empty:
                    if layers and layers[-1][0] == m:
                        layers[-1][1].append(g)
                    else:
                        layers.append((m, [g]))
                break
    rocks = [x.poly for x in G if has(x, "rock") and x.poly is not None]
    rock_all = polygons(unary_union(rocks)) if rocks else MultiPolygon()
    big_rock = MultiPolygon([p for p in rock_all.geoms if p.area > cfg.get("bigrock", 900)])
    small_rock = [p for p in rock_all.geoms if p.area <= cfg.get("bigrock", 900) and p.area > 0.6]
    if not big_rock.is_empty:
        layers.append(("rock", [big_rock]))
    mats = {}
    covered = MultiPolygon()
    for m, gs in reversed(layers):
        g = polygons(shapely.make_valid(unary_union(gs)))
        g = polygons(g.difference(covered))
        mats.setdefault(m, []).append(g)
        covered = polygons(unary_union([covered, g]))
    mats = {m: clean(unary_union(v)) for m, v in mats.items()}

    # ── 2. 건물
    bpoly = [x.poly for x in G if has(x, "building") and x.poly is not None and not set(cfg.get("skip", [])) & set(x.path)]
    towers_pl = [x.poly for x in G if "Powerline_Towers" in x.path and x.poly is not None]
    wires = [ln for x in G if has(x, "powerline") for ln in x.line]
    if wires:   # 전선 바로 아래의 작은 네모는 송전탑이다
        wz = unary_union([ln.buffer(5) for ln in wires])
        towers_pl += [p for p in bpoly if 8 < p.area < 75 and wz.contains(p.centroid)]
    if towers_pl:
        tw = unary_union(towers_pl)
        bpoly = [p for p in bpoly if p.intersection(tw).area < 0.5 * p.area]
        towers_pl = [p for p in polygons(tw).geoms]
    for lid in cfg.get("shell_layers", []):
        bpoly += [x.poly for x in s.shapes if x.layer == lid and has(x, "building") and x.poly is not None]
    floors = {}
    for lid, lev, ko, dy in cfg.get("floors", []):
        L = [x for x in s.shapes if x.layer == lid]
        rooms = [x.poly for x in L if x.poly is not None and (has(x, "floor") or has(x, "locked") or has(x, "cement") or has(x, "tarmac"))]
        stairs = [x.poly for x in L if x.poly is not None and has(x, "stairs")]
        if rooms:
            floors[lev] = dict(rooms=polygons(unary_union(rooms)), stairs=stairs, ko=ko, dy=dy,
                               locked=polygons(unary_union([x.poly for x in L if x.poly is not None and has(x, "locked")] or [Polygon()])))
    for levs, *q in cfg.get("stairs", []):                     # 도면에 계단이라고 적히지 않은 계단 (월드 좌표)
        for lev in levs:
            floors[lev]["stairs"].append(polygons(box(*q)))
    gar = None
    if cfg.get("garage"):                                      # 인터체인지: 몰 아래 주차장과 뒤쪽 하역장
        from garage import Garage
        gar = Garage(s, unary_union(bpoly))
        floors[2]["rooms"] = gar.shop
        bpoly += [gar.lobby, gar.porch]
    tun = None
    if cfg.get("tunnel"):                                      # 리저브: 지하 벙커와 선로
        from tunnel import Tunnel
        tun = Tunnel(svgdir)
        cfg = dict(cfg, ground_pins=cfg.get("ground_pins", []) + tun.pins())
    shell_src = list(bpoly)
    for lev, f in floors.items():
        if lev >= 1 and cfg.get("shell_from_floors", True):
            shell_src.append(f["rooms"].buffer(0.35, join_style="mitre"))
    footprint = polygons(unary_union(shell_src).buffer(0.25, join_style="mitre").buffer(-0.25, join_style="mitre")) if shell_src else MultiPolygon()
    ground_all = unary_union(list(mats.values())) if mats else MultiPolygon()
    # 원본 그림에서 도로와 옆 땅 사이에 남은 실틈을 메운다. 그대로 두면 길가에 검은 줄이 보인다
    closed = polygons(shapely.make_valid(ground_all.buffer(.4, join_style="mitre").buffer(-.4, join_style="mitre")))
    slit = polygons(closed.difference(ground_all.buffer(.01)))
    if not slit.is_empty:
        fill = "land" if "land" in mats else max(mats, key=lambda q: mats[q].area)
        mats[fill] = polygons(unary_union([mats[fill], closed.difference(ground_all)]))
        ground_all = unary_union([ground_all, closed])

    x0, z0, x1, z1 = unary_union([ground_all, footprint]).bounds
    pad = cfg.get("pad", 6)
    cell = cfg["cell"]
    x0, z0 = math.floor((x0 - pad) / cell) * cell, math.floor((z0 - pad) / cell) * cell
    nx, nz = math.ceil((x1 + pad - x0) / cell), math.ceil((z1 + pad - z0) / cell)
    from heights import terrain_for
    cfg = dict(cfg, layer_level={**{f[0]: f[1] for f in cfg.get("floors", [])}, **cfg.get("layer_level", {})})
    under = unary_union([f["rooms"] for lev, f in floors.items() if lev < 0]) if any(lev < 0 for lev in floors) else None
    ter, meta = terrain_for(key, cfg, x0, z0, nx, nz, cell, mats, Terrain, footprint, mj, None if tun else under, tun and tun.holds)
    if gar:
        gar.flatten(ter, footprint)
        mats = {m: polygons(g.difference(gar.camp)) for m, g in mats.items()}
    W, D = nx * cell, nz * cell

    inv = _svg_to_world(geo)
    def zone(v):
        el = v[0] == "e"
        v = v[1:] if el else v
        q = shapely.affinity.scale(shapely.geometry.Point((v[0] + v[2]) / 2, (v[1] + v[3]) / 2).buffer(1, 14), (v[2] - v[0]) / 2, (v[3] - v[1]) / 2) if el else box(*v[:4])
        return inv(q), v[4], v[5] if len(v) > 5 else ""
    vols = [zone(v) for v in cfg.get("volumes", [])]
    vols += [(box(-max(v[0], v[2]), min(v[1], v[3]), -min(v[0], v[2]), max(v[1], v[3])), v[4], v[5] if len(v) > 5 else "") for v in cfg.get("gvol", [])]
    if gar:
        vols = gar.parts() + vols
    spots = [(shapely.geometry.Point(-v[0], v[1]), v[2], v[3] if len(v) > 3 else "") for v in cfg.get("bh", [])]
    used = set()
    buildings = []
    rest = footprint
    for zone, h, st in vols:
        part = polygons(rest.intersection(zone))
        if part.is_empty:
            continue
        rest = polygons(rest.difference(zone))
        for p in part.geoms:
            if p.area > 1.5:
                buildings.append([p, h, st])
    for p in rest.geoms:
        if p.area < 0.8:
            continue
        h = cfg.get("small", 4) if p.area < cfg.get("small_area", 160) else cfg["building"]
        if p.area < 12:
            h = min(h, 2.6)
        st = ""
        near = p.buffer(2)
        for k, (q, hh, ss) in enumerate(spots):
            if near.contains(q):
                h, st = hh, ss
                used.add(k)
        buildings.append([p, h, st])
    if gar:
        gar.merge(buildings)
    for k, v in enumerate(spots):
        if k not in used:
            print("   건물을 못 찾은 높이 지정:", cfg["bh"][k])
    for cx, cy, w, d, ang, h in cfg.get("towers", []):
        q = shapely.affinity.rotate(box(-w / 2, -d / 2, w / 2, d / 2), ang)
        X, Z = geo.world(cx, cy)
        buildings.append([shapely.affinity.translate(q, X, Z), h, "tower"])

    # ── 3. 바닥 면
    tris = []
    edge_src = [mats[m] for m in ("tarmac",) if m in mats]
    if edge_src and cfg.get("edges", True):
        e = polygons(unary_union(edge_src).buffer(-0.02).boundary.buffer(0.16, cap_style="flat"))
        for m in list(mats):
            mats[m] = polygons(mats[m].difference(e))
        mats["edge"] = polygons(e.intersection(ground_all.buffer(-0.1)))
    for m, g in mats.items():
        if m == "water" and cfg.get("flat_water"):
            continue
        split_cells(g, ter, tris, MAT[m])
    vmap, verts, vm, idx = {}, [], [], []
    for pts, ix, m in tris:
        loc = []
        for x, z in pts:
            k = (round((x - x0) * 50), round((z - z0) * 50), m)
            if k not in vmap:
                vmap[k] = len(verts)
                verts.append((x, z))
                vm.append(m)
            loc.append(vmap[k])
        for a in range(0, len(ix), 3):
            p, q, r = loc[ix[a]], loc[ix[a + 1]], loc[ix[a + 2]]
            if p == q or q == r or p == r:
                continue
            (ax, az), (bx, bz), (cx, cz) = verts[p], verts[q], verts[r]
            if (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0:   # 위(+Y)를 보도록
                q, r = r, q
            idx += [p, q, r]
    va = np.array(verts, np.float64)
    vy = ter.at(va[:, 0], va[:, 1])
    pos = np.stack([(va[:, 0] - x0) * 32, (vy + 200) * 100, (va[:, 1] - z0) * 32], 1).round().astype(np.uint16)

    # ── 4. 구운 빛: 건물 그늘 + 벽 가까이 어두움
    r = cfg["light"]
    lw, lh = int(W * r), int(D * r)
    fx = lambda x, z: ((x - x0) * r, (z - z0) * r)
    objs = [(b[0], float(b[1])) for b in buildings] + [(p, min(6, 1 + math.sqrt(p.area) * .45)) for p in small_rock]
    objs.sort(key=lambda o: o[1])
    H = raster([o[0] for o in objs], lw, lh, fx, dtype=np.float32, values=[o[1] for o in objs], scale=2)
    yy, xx = np.mgrid[0:lh, 0:lw]
    TH = ter.at(x0 + (xx + .5) / r, z0 + (yy + .5) / r).astype(np.float32)
    top = TH + H
    sh = np.zeros_like(H)
    az, el = math.radians(cfg.get("sun", 312)), math.radians(38)
    dx, dy = math.cos(az), math.sin(az)
    for k in range(1, int(46 * r)):
        d = k / r
        if d * math.tan(el) > 48:
            break
        s2 = ndimage.shift(top, (-dy * k, -dx * k), order=0, mode="nearest", prefilter=False) if False else _shift(top, dx * k, dy * k)
        sh = np.maximum(sh, np.clip((s2 - d * math.tan(el) - TH) / 1.2, 0, 1))
    sh = ndimage.gaussian_filter(sh, 0.8 * r * .6)
    occ = np.clip(H / 9, 0, 1)
    ao = np.clip(ndimage.gaussian_filter(occ, 1.6 * r) * .55 + ndimage.gaussian_filter(occ, 5 * r) * .5, 0, .8)
    light = np.clip((1 - .5 * sh) * (1 - ao), 0, 1)
    img = Image.fromarray((light * 255).astype(np.uint8), "L")
    bio = io.BytesIO()
    img.save(bio, "WEBP", quality=72, method=5)
    lightb = bio.getvalue()

    # ── 5. 길찾기 격자
    nr = cfg["nav"]
    nw, nh = int(math.ceil(W / nr)), int(math.ceil(D / nr))
    nf = lambda x, z: ((x - x0) / nr, (z - z0) / nr)
    # 0 지도 밖, 1 도로, 2 포장, 3 풀밭, 4 숲, 5 실내, 6 비포장, 20 바위, 30 물, 40 벽, 41 울타리, 50 지뢰/저격
    nav = np.zeros((nh, nw), np.uint8)
    for m, v in (("land", 3), ("rock", 20), ("trees", 4), ("cement", 2), ("gravel", 6), ("wood", 2), ("floor", 5), ("tarmac", 1), ("edge", 1), ("water", 30)):
        if m in mats and not mats[m].is_empty:
            a = raster([mats[m]], nw, nh, nf, scale=2)
            nav[(a > 0) & ((nav == 0) | (m not in ("edge",)))] = v
    if small_rock:
        nav[raster(small_rock, nw, nh, nf, scale=2) > 0] = 20
    if not footprint.is_empty:
        nav[raster([footprint], nw, nh, nf, scale=2) > 0] = 40
    if 1 in floors:
        nav[raster([floors[1]["rooms"]], nw, nh, nf, scale=1) > 0] = 5
    if gar:
        gar.nav(nav, raster, nw, nh, nf)
    fences = [ln for x in G if has(x, "fence") for ln in x.line]
    if fences:
        im = Image.new("L", (nw, nh), 0)
        dr = ImageDraw.Draw(im)
        for ln in fences:
            dr.line([nf(*p) for p in ln.coords], fill=1, width=1)
        nav[np.asarray(im) > 0] = 41
    danger = [x.poly for x in G if (has(x, "danger") or has(x, "danger_small")) and x.poly is not None]
    if danger:
        nav[(raster(danger, nw, nh, nf, scale=2) > 0) & (nav != 40)] = 50
    border = [ln for x in G if has(x, "map_border") for ln in x.line]
    lim = [Polygon(ln.coords) for ln in border if ln.is_ring and Polygon(ln.coords).area > 3000]
    if lim and cfg.get("limit", True):
        inside = raster([unary_union([p.buffer(0) for p in lim])], nw, nh, nf, scale=2) > 0
        nav[~inside & (nav != 0)] = 0

    if tun:
        nav = tun.nav(nav, x0, z0, nr)

    # ── 6. 나무
    trees = []
    occupied = STRtree([b[0] for b in buildings] or [Polygon()])
    def plant(area, gap, kind, jitter=.42):
        area = polygons(area)
        if area.is_empty:
            return
        shapely.prepare(area)
        bx0, bz0, bx1, bz1 = area.bounds
        gx = np.arange(bx0, bx1, gap)
        gz = np.arange(bz0, bz1, gap * .866)
        P = [(x + (gap / 2 if j % 2 else 0) + rnd.uniform(-1, 1) * gap * jitter, z + rnd.uniform(-1, 1) * gap * jitter) for j, z in enumerate(gz) for x in gx]
        if not P:
            return
        P = np.array(P)
        ok = shapely.contains_xy(area, P[:, 0], P[:, 1])
        for x, z in P[ok]:
            trees.append((x, z, rnd.uniform(.72, 1.25), kind))
    green = mats.get("land", MultiPolygon())
    avoid = unary_union([b[0].buffer(1.5) for b in buildings] + [ln.buffer(1) for ln in fences]) if buildings else MultiPolygon()
    if cfg.get("trees") == "parks":
        plant(green.buffer(-1.6).difference(avoid), 9, 1)
    elif cfg.get("trees") == "forest":
        roads = [mats[m] for m in ("tarmac", "gravel", "water", "cement") if m in mats]
        keep = green.buffer(-2).difference(unary_union([avoid] + [r2.buffer(3) for r2 in roads] + [q.buffer(1) for q in small_rock]))
        plant(keep, cfg.get("tree_gap", 13), 0)
    if "trees" in mats:
        plant(mats["trees"].buffer(-.8).difference(avoid), cfg.get("wood_gap", 6.5), 0)

    # ── 7. 이름표
    T = []
    for lb in mj.get("labels", []):
        gx, gz = lb["position"]
        T.append(dict(t=lb["text"], x=round(-gx, 1), z=round(gz, 1), r=float(lb.get("rotation") or 0), top=lb.get("top"), bottom=lb.get("bottom")))

    def fl(lev, f):
        rooms = clean(f["rooms"], .03)
        grown = polygons(f["rooms"].buffer(.42, join_style="mitre"))
        walls = clean(grown.difference(f["rooms"]), .03)
        yb = meta["floor_y"](lev, f["dy"])
        return dict(level=lev, ko=f["ko"], y=yb, dy=f["dy"],
                    rooms=[dict(r=rings10(p), y=round(meta["room_y"](lev, p, f["dy"]), 2), k=1 if f["locked"].intersects(p.representative_point()) else 0) for p in rooms.geoms if p.area > .5],
                    walls=[dict(r=rings10(p), y=round(meta["room_y"](lev, p, f["dy"]), 2)) for p in walls.geoms if p.area > .15],
                    stairs=[dict(r=rings10(p), y=round(meta["room_y"](lev, p, f["dy"]), 2)) for q in f["stairs"] for p in q.geoms if p.area > .3])

    def base(p):
        c = np.array(p.exterior.coords)
        return float(np.min(ter.at(c[:, 0], c[:, 1])))

    def bld(q, b):
        st = (b[2] if len(b) > 2 else "") or ("" if cfg.get("city") else cfg.get("style", ""))
        d = dict(r=rings10(q), h=round(b[1], 1), b=round(base(q), 2), s=st)
        if any(f["rooms"].intersects(q.buffer(-1)) for f in floors.values()) or gar and (st == "deck" or gar.park.intersects(q.buffer(-1))):
            d["in"] = 1                    # 안을 볼 수 있는 건물
        if st in ("house", "ind", "brick") and q.area < 2600:
            g = gable(q)
            if g:
                d["g"] = g
        if gar and d.get("in"):
            g = gar.gaps(d["r"])
            if g:
                d["gap"] = g
        return d

    FL = [fl(lev, floors[lev]) for lev in sorted(floors)]
    if gar:
        FL = [gar.level1(rings10), gar.level2(FL[0], rings10), gar.level3(FL[1], rings10)]
    if tun:
        FL = tun.floors(rings10)
    rp, ri = boulders(small_rock, ter, cfg.get("rockmax", 6), rnd)
    rq = np.array([((x - x0) * 32, (y + 200) * 100, (z - z0) * 32) for x, y, z in rp] or np.zeros((0, 3))).round().clip(0, 65535).astype(np.uint16)
    J = dict(
        v=1, key=key, ko=cfg["ko"], id=cfg.get("id"), x0=x0, z0=z0, cell=cell, nx=nx, nz=nz, rot=geo.rot, indoor=bool(cfg.get("indoor")), city=bool(cfg.get("city")),
        flat=meta["flat"], nav=dict(w=nw, h=nh, r=nr, **({"levels": [None, -1, -2]} if tun else {})), light=dict(w=lw, h=lh),
        buildings=[bld(q, b) for b in buildings for q in polygons(b[0].simplify(.05)).geoms if q.area > .8],
        floors=FL,
        fences=[ring_line(ln) for ln in fences], rails=[ring_line(ln) for x in G if has(x, "railroad") for ln in x.line],
        wires=[ring_line(ln) for x in G if has(x, "powerline") for ln in x.line],
        pylons=[[round(p.centroid.x, 1), round(p.centroid.y, 1), round(math.sqrt(p.area), 1)] for p in towers_pl],
        style=cfg.get("style", "city"),
        props=[[k, round(-gx, 1), round(gz, 1), round(float(ter.at(-gx, gz)) + dy0, 2)] + list(r) for k, gx, gz, dy0, *r in cfg.get("props", [])],
        danger=[rings10(p) for q in danger for p in q.geoms], border=[ring_line(ln) for ln in border], labels=T,
        roads=[ring_line(ln) + [round(x.width, 1)] for x in G if has(x, "road_tarmac") for ln in x.line],
        extra=meta.get("extra", {}), **(gar.extra() if gar else {}), **({"deep": 1} if tun else {}))
    bufs = dict(pos=pos.tobytes(), mat=np.array(vm, np.uint8).tobytes(), idx=np.array(idx, np.uint32).tobytes(),
                height=ter.h.astype("<f4").tobytes(), light=lightb, nav=nav.tobytes(), rpos=rq.tobytes(), ridx=np.array(ri, np.uint32).tobytes(),
                trees=np.array([(round((x - x0) * 10), round((z - z0) * 10), round(sc * 100), k) for x, z, sc, k in trees] or np.zeros((0, 4)), np.uint16).tobytes())
    size, head = save(J, bufs, outdir, key)
    print(f"{key}: 정점 {len(verts)} 삼각형 {len(idx)//3} 건물 {len(J['buildings'])} 층 {[f['level'] for f in J['floors']]} 나무 {len(trees)} "
          f"바위 삼각형 {len(ri)//3} 크기 {size//1024}KB (머리 {head//1024}KB)", flush=True)


def save(J, bufs, outdir, key):
    J["buf"] = {}
    blob = b""
    for k, v in bufs.items():
        blob += b"\0" * (-len(blob) % 4)
        J["buf"][k] = [len(blob), len(v)]
        blob += v
    head = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    raw = b"TNM1" + struct.pack("<I", len(head)) + head + blob
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, key + ".tnm")
    with open(path, "wb") as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    return os.path.getsize(path), len(head)


def _svg_to_world(geo):
    return lambda g: polygons(shapely.make_valid(reproject(g, geo.world)))


def ring_line(ln):
    return [round(v * 10) for p in ln.simplify(.05).coords for v in p]


def _shift(a, dx, dy):
    """(dx,dy)만큼 떨어진 곳의 값을 읽는다."""
    dx, dy = int(round(dx)), int(round(dy))
    h, w = a.shape
    out = np.full_like(a, -1e3)
    ys, ye = max(0, -dy), min(h, h - dy)
    xs, xe = max(0, -dx), min(w, w - dx)
    if ys < ye and xs < xe:
        out[ys:ye, xs:xe] = a[ys + dy:ye + dy, xs + dx:xe + dx]
    return out


if __name__ == "__main__":
    import time
    svgdir, mapsjson, outdir = sys.argv[1:4]
    for k in sys.argv[4:] or MAPS:
        t = time.time()
        build(k, svgdir, mapsjson, outdir)
        print("   ", round(time.time() - t, 1), "초", flush=True)
