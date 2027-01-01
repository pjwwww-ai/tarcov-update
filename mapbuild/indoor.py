"""실내 맵(팩토리, 연구소, 미궁, 쇄빙선): 층마다 바닥, 벽, 문, 계단을 만든다.

연구소 도면은 좌표가 맞춰져 있지 않고 서쪽으로 갈수록 길게 그려져 있어서, 게임 안 물건과 잠긴 문이
제 방에 들도록 자리마다 배율을 달리해 옮긴다(config 의 bend). 미궁과 쇄빙선은 도면 파일이 없어 re3mr 2D 지도 그림에서 바닥을 따냈다.
"""
import io
import math
import os

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import LineString, MultiPolygon, Polygon, box
from shapely.ops import unary_union

import build as B
from heights import Levels, load_points, low_cluster
from svgmap import Georef, SvgMap, polygons, reproject

LAB_FLOOR = {"#595959": 0, "#404040": 0, "#6b6348": 2, "#435570": 3, "#337bcc": 3, "#264a73": 3, "#0dcaf2": 3, "#2f6020": 2, "#8c8573": 2,
             "#6b4848": 0, "#4c3333": 0, "#1a1a1a": 0, "#2c8217": 0, "#0d79f2": 3, "#4b8edb": 3}


def mk(g):
    return polygons(shapely.make_valid(g)) if g is not None and not g.is_empty else MultiPolygon()


def levels_factory(cfg, mj, svgdir):
    """넓은 홀 하나에 다리와 난간이 얽힌 공장. 지상은 한 덩어리로 보고, 사무동(cfg["office"])만 따로 들어가 본다"""
    s = SvgMap(os.path.join(svgdir, "Factory.svg"))
    geo = Georef(s.viewbox, mj.get("svgBounds") or mj["bounds"], mj["coordinateRotation"])
    at = {f[0]: f[1] for f in cfg["floors"]}
    W = lambda g: mk(reproject(g, geo.world))
    off = {lv: Polygon(p) for lv, p in cfg["office"].items()}
    steps = {}                                         # 같은 계단이 이어 주는 층들
    for x in s.shapes:
        if "stairs" in x.cls and (x.id or "").startswith("stair-"):
            steps.setdefault(x.id, (W(x.poly), set()))[1].add(at[x.layer])
    for p, lv in steps.values():
        lv |= {l for l in at.values() if min(lv) < l < max(lv)}
    out, floor = [], {}
    for lid, lev, ko, dy in cfg["floors"]:
        L = [x for x in s.shapes if x.layer == lid]
        rooms = W(unary_union([x.poly for x in L if x.poly is not None and ("floor" in x.cls or "cement" in x.cls)] or [Polygon()]))
        up = unary_union([p for p, lv in steps.values() if lev in lv and max(lv) > lev] or [Polygon()])
        down = unary_union([p for p, lv in steps.values() if lev in lv and min(lv) < lev] or [Polygon()])
        floor[lev] = rooms
        rooms = mk(rooms.union(up.difference(down)).difference(down.buffer(.01)))   # 올라가는 계단 밑에는 바닥이 있고, 내려가는 계단 자리는 뚫려 있다
        lines = [reproject(ln, geo.world) for x in L if ("wall" in x.cls) for ln in x.line if ln.length > 0]
        inner = unary_union([ln.buffer(.12, cap_style="square") for ln in lines] or [Polygon()])
        objs = [p for x in L if x.poly is not None and "building" in x.cls and "wall" not in x.cls for p in W(x.poly).geoms if p.area > .15]
        pits = [p for x in L if x.poly is not None and "stairs" in x.cls and not (x.id or "").startswith("stair-") for p in W(x.poly).geoms]   # 뛰어내리는 구멍
        shut = unary_union([off.get(lev, Polygon())] + [box(*b) for b in cfg["rooms2"].get(lev, [])])          # 벽이 있는 방. 나머지 위층은 난간만 있는 다리다
        parts = [(rooms, 0)] if lev < 2 else [(mk(rooms.intersection(shut)), 0), (mk(rooms.difference(shut)), 5)]
        out.append(dict(level=lev, ko=ko, dy=dy, rooms=parts, stairs=mk(up.union(down)), steps=[(7, mk(up.intersection(down))), (8, mk(up.difference(down))), (9, mk(down.difference(up)))],
                        inner=mk(inner), doors=[], glass=MultiPolygon(), objs=objs, pits=pits, off=off.get(lev)))
    cfg["flights"] = [q for p, lv in steps.values() for q in flights(p.geoms[0], sorted(lv), cfg["ybase"], floor, off)]
    cfg["block"] = [(off[lv].buffer(cfg["wall"], join_style="mitre"), y, h) for lv, y, h in cfg["storeys"]]
    return out, geo.rot


def flights(p, lv, ybase, floor, off):
    """계단 하나를 오르막 띠들로: [아래층, 위층, 아래 끝 x·y·z, 위 끝 x·y·z, 너비, 사무동 안인지]. 가운데에 틈이 있으면 꺾어 오르는 계단이다"""
    c = list(p.minimum_rotated_rectangle.exterior.coords)
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]):
        c = [c[1], c[2], c[3], c[0]]                   # c0-c1, c2-c3 이 긴 쪽이 되게
    mid = lambda a, b, t=.5: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    E = [mid(c[0], c[3]), mid(c[1], c[2])]             # 짧은 쪽 두 끝
    long, wide = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    u = ((E[1][0] - E[0][0]) / long, (E[1][1] - E[0][1]) / long)
    o = int(any(g.contains(p.centroid) for g in off.values()))

    def near(lev, e):                                  # 그 끝을 나서면 그 층 바닥인가
        d = -1 if e == 0 else 1
        pts = [shapely.Point(E[e][0] + u[0] * d * t - u[1] * w * wide, E[e][1] + u[1] * d * t + u[0] * w * wide) for t in (.5, .9) for w in (-.3, 0, .3)]
        return sum(floor[lev].buffer(.02).contains(q) for q in pts) / len(pts)
    out = []
    for a, b in zip(lv, lv[1:]):
        y0, y1 = ybase[a], ybase[b]
        put = lambda A, ya, B, yb, w: out.append([a, b] + [round(v, 2) for v in (A[0], ya, A[1], B[0], yb, B[1], w)] + [o])
        if p.interiors:
            e = int(near(a, 1) + near(b, 1) > near(a, 0) + near(b, 0))   # 드나드는 끝
            d, lane, rest = (1 if e == 0 else -1), wide / 2 - .06, 1.25
            pt = lambda along, side: (E[e][0] + u[0] * d * along - u[1] * d * side, E[e][1] + u[1] * d * along + u[0] * d * side)
            s, m = wide / 4 + .03, (y0 + y1) / 2
            put(pt(rest * .9, s), y0, pt(long - rest, s), m, lane)
            put(pt(long - rest, 0), m, pt(long, 0), m, wide)
            put(pt(long - rest, -s), m, pt(rest * .9, -s), y1, lane)
            put(pt(0, 0), y1, pt(rest * .9, 0), y1, wide)
        else:
            e = int(near(b, 1) + near(a, 0) >= near(b, 0) + near(a, 1))  # 위쪽 끝
            put(E[1 - e], y0, E[e], y1, wide)
    return out


def levels_labs(cfg, mj, svgdir):
    """도면의 u 는 게임 z, v 는 게임 x 쪽이다. 도면이 고르지 않아 눈금(cfg["bend"])마다 배율이 다르다"""
    s = SvgMap(os.path.join(svgdir, "Labs.svg"))
    (gz, gu), (gx, gv) = (np.array(cfg["bend"][k], float).T for k in "zx")

    def W(g):                                       # 그림 -> 월드 (X = -게임 x, Z = 게임 z). 빗금과 둥근 선은 잘게 나눠 옮긴다
        g = mk(g)
        return g if g.is_empty else mk(shapely.transform(g.segmentize(8), lambda c: np.stack([-np.interp(c[:, 1], gv, gx), np.interp(c[:, 0], gu, gz)], 1)))

    G = lambda x0, z0, x1, z1: box(-x1, z0, -x0, z1)   # 게임 좌표 네모 -> 월드
    out = []
    for lid, lev, ko, dy in cfg["floors"]:
        move = [(box(*b), du, dv) for b, du, dv in cfg.get("nudge", {}).get(lev, [])]

        def nudge(g, mine):
            for b, du, dv in move:
                if mine and b.contains(g):
                    return shapely.affinity.translate(g, du, dv)
            return g
        L, walls = [], Polygon()                        # 벽은 그린 차례대로: 나중에 칠한 바닥과 문이 검은 선을 덮으면 그 자리는 트인 곳이다
        for x in s.shapes:
            if x.layer != lid:
                continue
            f, line = str(x.fill), x.line if str(x.stroke) == "#000" and (x.width or 0) >= 1 else None
            mine = f in ("red", "#f30000", "#8c737c") or (line and f != "#ccc")
            if x.poly is not None and not x.poly.is_empty:
                p = mk(unary_union([nudge(p, mine) for p in polygons(x.poly).geoms]))
                L.append((f if x.fill is not None else None, p, x))
                if x.fill is None:                          # 계단 화살표의 세모 테두리는 벽이 아니다
                    walls = walls.union(unary_union([q for q in p.geoms if not (q.interiors and len(q.convex_hull.simplify(.4).exterior.coords) == 4)] or [Polygon()]))
                elif f in LAB_FLOOR or f == "#ccc":
                    walls = walls.difference(p)
            if line and not (f == "none" and lid == "Technical_Level" and x.poly is not None and x.poly.area > 400 and x.poly.bounds[3] < 480):
                walls = walls.union(unary_union([nudge(ln, mine).buffer(.9, cap_style="square", join_style="mitre") for ln in line if ln.length > 0]))
        doors = [p for f, p, x in L if f == "#8c737c"] + [box(*b) for b in cfg.get("doors", {}).get(lev, [])]
        keyed = [q for f, p, x in L if f in ("red", "#f30000") for q in p.geoms if q.area > 14 and q.area / q.minimum_rotated_rectangle.area > .9]
        arrow = [(f == "#0bb300", q.centroid) for f, p, x in L if f in ("red", "#f30000", "#0bb300") for q in p.geoms if q.area / q.minimum_rotated_rectangle.area < .9]   # 계단 화살표: 초록은 위로, 빨강은 아래로
        stairs = mk(unary_union([p for f, p, x in L if f == "#ccc"] or [Polygon()]))
        glass = mk(unary_union([p for f, p, x in L if f == "#4da1b3"] or [Polygon()]))
        pits = [p for f, p, x in L if f == "none" and lid == "Technical_Level" and p.area > 400 and p.bounds[3] < 480]       # 물 저장조와 가운데 구멍
        dd = unary_union(doors + keyed) if doors or keyed else Polygon()
        groups = {}
        for f, p, x in L:     # 뒤에 그린 것이 위에 온다
            if f in LAB_FLOOR:
                for c in groups:
                    groups[c] = groups[c].difference(p)
                groups[LAB_FLOOR[f]] = groups.get(LAB_FLOOR[f], Polygon()).union(p)
        walls = mk(walls.difference(dd).difference(glass).buffer(-.15, join_style="mitre").buffer(.15, join_style="mitre"))      # 실오라기만 한 벽은 버린다
        rooms = [(W(mk(g.union(dd.intersection(g.buffer(3))) if c == 0 else g).difference(walls)), c) for c, g in groups.items()]
        inner, shut, door = W(walls), [W(d) for d in keyed], [W(d) for d in doors]
        m = cfg.get("more", {}).get(lev, {})
        if m:                                      # 도면에 없는 방: 게임 좌표로 적은 네모들. 맞닿은 방 사이에는 문 말고는 벽이 선다
            new = [(unary_union([G(*b) for b in q]), k) for k, q in m["rooms"]]
            bars = [LineString([(-x, z) for x, z in ln]).buffer(.15, cap_style="square", join_style="mitre") for ln in m.get("walls", [])]
            extra = [G(*b) for b in m.get("doors", [])]
            shut += [G(*b) for b in m.get("keyed", [])]
            door += extra
            gates = unary_union(extra + shut)
            every = unary_union([g for g, _ in new])
            free = unary_union([G(*b) for b in m.get("open", [])] or [Polygon()])          # 도면의 방과 이어 붙이느라 벽을 허무는 자리
            inner = mk(unary_union([inner.difference(free), *bars]).difference(gates))
            rooms += [(mk(g.union(gates.intersection(g.buffer(1.6))).union(free.intersection(g.buffer(3))).difference(unary_union(bars or [Polygon()]))), k) for g, k in new]
        way = lambda p: {u for u, c in arrow if p.buffer(1).contains(c)}
        steps = [(c, W(unary_union([p for p in stairs.geoms if way(p) in t] or [Polygon()]))) for c, t in ((7, (set(), {True, False})), (8, ({True},)), (9, ({False},)))]
        out.append(dict(level=lev, ko=ko, dy=dy, rooms=rooms, stairs=W(stairs), steps=steps, inner=inner, glass=W(glass), doors=[(d, 0) for d in door] + [(d, 1) for d in shut], objs=[], pits=[W(p) for p in pits]))
    return out, 270


def trace(mask, sx, fx, simplify=.12, minarea=1.2):
    """그림의 켜진 부분을 도형으로. fx(px, py) -> 월드"""
    from skimage import measure
    m = np.pad(mask.astype(np.uint8), 1)
    polys = []
    for c in measure.find_contours(m.astype(float), .5):
        if len(c) < 6:
            continue
        c = c - 1
        X, Z = fx(c[:, 1] + .5, c[:, 0] + .5)
        p = Polygon(np.stack([X, Z], 1))
        if p.is_valid and p.area > .05:
            polys.append(p)
        elif p.area > .05:
            polys += [q for q in polygons(p.buffer(0)).geoms if q.area > .05]
    polys.sort(key=lambda p: -p.area)
    out = Polygon()
    for p in polys:          # 바깥 테두리와 구멍이 번갈아 나온다
        out = out.symmetric_difference(p)
    g = mk(mk(out).simplify(simplify))
    return MultiPolygon([Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > .5]) for p in g.geoms if p.area > minarea])


def build(key, cfg, mj, svgdir, imgdir, outdir):
    maker = globals()["levels_" + cfg["maker"]]
    lv, rot = maker(cfg, mj, svgdir) if cfg["maker"] in ("factory", "labs") else maker(cfg, mj, imgdir)
    P = load_points(key)
    rng = Levels(mj, {**{f[0]: f[1] for f in cfg["floors"]}, **cfg.get("layer_level", {})})
    all_r = unary_union([r for f in lv for r, _ in f["rooms"]] + [f["stairs"] for f in lv])
    x0, z0, x1, z1 = all_r.bounds
    pad, cell = 4, cfg.get("cell", 4)
    x0, z0 = math.floor((x0 - pad) / cell) * cell, math.floor((z0 - pad) / cell) * cell
    nx, nz = math.ceil((x1 + pad - x0) / cell), math.ceil((z1 + pad - z0) / cell)
    W, D = nx * cell, nz * cell
    r = cfg.get("nav", .5)
    nw, nh = int(round(W / r)), int(round(D / r))
    nf = lambda x, z: ((x - x0) / r, (z - z0) / r)
    floors, navs = [], []

    def ypts(poly, lo, hi, need=2):
        if P is None:
            return None
        b = poly.bounds
        s = P[(P[:, 0] >= b[0]) & (P[:, 0] <= b[2]) & (P[:, 1] >= b[1]) & (P[:, 1] <= b[3]) & (P[:, 2] >= lo) & (P[:, 2] < hi)]
        if not len(s):
            return None
        s = s[shapely.contains_xy(poly.buffer(.3), s[:, 0], s[:, 1])]
        return low_cluster(s[:, 2], need) if len(s) else None

    for f in lv:
        lo, hi = cfg["yrange"][f["level"]]
        base = cfg["ybase"][f["level"]]
        rooms, y = [], round(base, 2)
        whole = unary_union([g for g, _ in f["rooms"]])
        t, off = cfg.get("wall", .3), f.get("off")

        def put(geoms, least, grow=0, whole_piece=False, **k):
            """바닥 조각들을 적는다. 사무동에 드는 것은 o=1 로 따로 적는다"""
            out = []
            for g in geoms:
                zone = off.buffer(grow, join_style="mitre") if off is not None else None
                cut = [(g, 0)] if zone is None else [(g, int(zone.contains(g.centroid)))] if whole_piece else [(g.difference(zone), 0), (g.intersection(zone), 1)]
                out += [dict(r=B.rings10(p), y=y, **k, **(dict(o=1) if o else {})) for q, o in cut for p in B.clean(mk(q), .03).geoms if p.area > least]
            return out
        for g, c in f["rooms"]:
            rooms += put([g], .6, k=c)
        solid = unary_union([whole.buffer(.02), f["stairs"]])
        outer = mk(solid.buffer(t, join_style="mitre").difference(solid.buffer(.01)))
        inner = f["inner"]
        doors = unary_union([d for d, _ in f["doors"]]) if f["doors"] else Polygon()
        deck = unary_union([g for g, c in f["rooms"] if c == 5] or [Polygon()])
        low = MultiPolygon()
        if not deck.is_empty:          # 바깥 갑판 둘레는 낮은 난간
            low = mk(outer.difference(unary_union([g for g, c in f["rooms"] if c != 5] + [f["stairs"]]).buffer(t + .06, join_style="mitre")))
            outer = mk(outer.difference(low))
        walls = mk(unary_union([outer.difference(inner.buffer(.05)), inner]).difference(doors).difference(f["glass"]).difference(cfg_open(f)))
        tall = lambda p: next((h for x, z, h in cfg.get("tall", []) if f["level"] == 1 and p.contains(shapely.Point(x, z))), None)
        rec = dict(level=f["level"], ko=f["ko"], y=y, dy=f["dy"], rooms=rooms, walls=put([walls], .06, t + .05), low=put([low], .1, t + .05), stairs=put(f["stairs"].geoms, .3, whole_piece=True),
                   doors=[q for d, c in f["doors"] for q in put([d], .1, k=c)], glass=put([f["glass"]], .05),
                   objs=[q for p in f["objs"] for q in put([p], 0, whole_piece=True, h=tall(p) or round(min(3.2, .9 + .32 * math.sqrt(p.area)), 1))], pits=put(f.get("pits", []), 0, whole_piece=True))
        floors.append(rec)
        nav = np.zeros((nh, nw), np.uint8)
        nav[B.raster([solid], nw, nh, nf, scale=2) > 0] = 5
        if not inner.is_empty:
            nav[B.raster([inner], nw, nh, nf, scale=2) > 0] = 40
        if f["objs"]:
            nav[B.raster(f["objs"], nw, nh, nf, scale=2) > 0] = 20
        if f["doors"]:
            nav[B.raster([doors], nw, nh, nf, scale=2) > 0] = 5
        for code, g in f.get("steps", [(7, f["stairs"])]):     # 7 오르내림, 8 올라가기만, 9 내려가기만
            if not g.is_empty:
                nav[B.raster([g], nw, nh, nf, scale=2) > 0] = code
        navs.append(nav)
        hits = None if P is None else sum(1 for q in P if lo <= q[2] < hi and whole.buffer(.3).contains(shapely.geometry.Point(q[0], q[1])))
        tot = None if P is None else int(((P[:, 2] >= lo) & (P[:, 2] < hi)).sum())
        print(f"   {f['ko']}: 방 {len(rooms)} 벽 {len(rec['walls'])} 문 {len(rec['doors'])} 계단 {len(rec['stairs'])} 물건 {len(rec['objs'])}, 좌표 표본 {hits}/{tot} 이 바닥 안", flush=True)
    T = []
    for lb in mj.get("labels", []):
        gx, gz = lb["position"]
        T.append(dict(t=lb["text"], x=round(-gx, 1), z=round(gz, 1), r=float(lb.get("rotation") or 0), top=lb.get("top"), bottom=lb.get("bottom")))
    img = Image.new("L", (4, 4), 220)
    bio = io.BytesIO()
    img.save(bio, "WEBP")
    J = dict(v=1, key=key, ko=cfg["ko"], id=cfg.get("id"), x0=x0, z0=z0, cell=cell, nx=nx, nz=nz, rot=rot, indoor=True, city=False, flat=True, style=cfg.get("style", "lab"),
             nav=dict(w=nw, h=nh, r=r, levels=[f["level"] for f in floors]), light=dict(w=4, h=4), buildings=[], floors=floors, fences=[], rails=[], wires=[], pylons=[],
             props=[], danger=[], border=[], labels=T, roads=[], extra=dict(ranges={str(k): v for k, v in cfg["yrange"].items()}, **cfg.get("extra", {})))
    if cfg.get("block"):
        J.update(hall=True, flights=cfg["flights"], buildings=[dict(r=r, b=y, h=h, s="res", f=1) for g, y, h in cfg["block"] for r in [B.rings10(g)]])
    if cfg.get("hull"):
        J["extra"]["hull"] = [B.rings10(Polygon(p.exterior)) for p in B.clean(cfg["hull"], .1).geoms]
    bufs = dict(pos=b"", mat=b"", idx=b"", height=np.full((nz + 1, nx + 1), cfg.get("ground", 0), "<f4").tobytes(), light=bio.getvalue(),
                nav=np.concatenate([n.ravel() for n in navs]).tobytes(), trees=b"", rpos=b"", ridx=b"")
    size, head = B.save(J, bufs, outdir, key)
    print(f"{key}: 층 {[f['level'] for f in floors]} 크기 {size//1024}KB (머리 {head//1024}KB)", flush=True)


def cfg_open(f):
    return f.get("open") or Polygon()


# ── 그림에서 따내는 맵 ───────────────────────────
def picture(imgdir, name, width):
    Image.MAX_IMAGE_PIXELS = None
    im = Image.open(os.path.join(imgdir, name)).convert("RGB")
    if im.size[0] != width:
        im = im.resize((width, round(im.size[1] * width / im.size[0])), Image.LANCZOS)
    return np.asarray(im).astype(int)


def fill_icons(floor, a, s, small=.3, big=9):
    """바닥 위에 그려진 글자와 아이콘 자리를 메운다. 안이 새까만 섬은 벽이므로 남긴다."""
    from scipy import ndimage
    lab, n = ndimage.label(~floor)
    sat = a.max(2) - a.min(2)
    dark = a.max(2) < 48
    idx = np.arange(1, n + 1)
    size = ndimage.sum(np.ones_like(lab), lab, idx) / s / s
    ds = ndimage.mean(dark, lab, idx)
    cs = ndimage.mean((sat > 60) & (a.max(2) > 110), lab, idx)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    ok = [i for i, z, d, c in zip(idx, size, ds, cs) if i not in edge and (z < small or (z < big and (c > .22 or d < .12)))]
    return floor | np.isin(lab, ok)


def levels_labyrinth(cfg, mj, imgdir):
    from scipy import ndimage
    a = picture(imgdir, "labyrinth-2d.jpg", 2400)
    s, ax, az = cfg["fit"]
    mx, sat = a.max(2), a.max(2) - a.min(2)
    F = (mx > 52) & (mx < 135) & (sat < 22) & (a[..., 2] >= a[..., 0] - 3)
    F = ndimage.binary_opening(F, iterations=2)
    lab, n = ndimage.label(F)
    F = np.isin(lab, 1 + np.where(ndimage.sum(F, lab, range(1, n + 1)) > 2500)[0])
    red = (a[..., 0] > 130) & (a[..., 1] < 60) & (a[..., 2] < 65)
    red = ndimage.binary_opening(red, iterations=9)          # 위험 구역만 남기고 점선은 버린다
    red = ndimage.binary_dilation(red, iterations=4)
    red[:, :480] = False                                     # 범례의 빨간 동그라미
    F = ndimage.binary_closing(F | red, iterations=3)
    F = fill_icons(F, a, s)
    for x0, y0, x1, y1 in cfg["open"]:                       # 자물쇠 그림에 가린 문
        F[y0:y1, x0:x1] = True
    pit = []
    for x0, y0, x1, y1 in cfg["pits"]:
        F[y0:y1, x0:x1] = True
        pit.append((x0, y0, x1, y1))
    # u = s*z + ax, v = s*x + az,  월드 X = -x
    fx = lambda u, v: (-(np.asarray(v) - az) / s, (np.asarray(u) - ax) / s)
    top = np.zeros_like(F)
    x0, y0, x1, y1 = cfg["upper"]
    dv = cfg["upper_shift"]
    top[y0 + dv:y1 + dv, x0:x1] = F[y0:y1, x0:x1]
    F[y0:y1, x0:x1] = False
    lv = []
    for m, lev, ko in ((F, 1, "1층"), (top, 2, "2호실 위층")):
        g = trace(m, s, fx, .06, 1.5)
        rr = trace(m & red, s, fx, .06, 1.) if lev == 1 else MultiPolygon()
        st = mk(unary_union([box(*sorted_box(fx([x0, x1], [y0, y1]))) for x0, y0, x1, y1 in cfg["stairs"]]))        # 1층과 위층을 잇는 계단
        lv.append(dict(level=lev, ko=ko, dy=0, rooms=[(mk(g.difference(rr).difference(st)), 0), (rr, 4)], stairs=st, steps=[(8 if lev == 1 else 9, st)], inner=MultiPolygon(), doors=[], glass=MultiPolygon(), objs=[],
                       pits=[box(*sorted_box(fx([x0, x1], [y0, y1]))) for x0, y0, x1, y1 in pit] if lev == 1 else []))
    return lv, 270


def sorted_box(q):
    (a, b), (c, d) = q
    return min(a, b), min(c, d), max(a, b), max(c, d)


def levels_icebreaker(cfg, mj, imgdir):
    from scipy import ndimage
    a = picture(imgdir, "icebreaker-2d.jpg", 7680)
    s, cy = cfg["fit"]
    lv = []
    hull = None
    for left, lev, ko, y in cfg["decks"]:
        c = a[60:2760, left - 26:left + 517]
        mx, sat = c.max(2), c.max(2) - c.min(2)
        F = (mx > 92) & (c[..., 2] > c[..., 0] - 14)
        white = ndimage.binary_opening((c.min(2) > 188), iterations=3)
        F = ndimage.binary_opening(F, iterations=1)
        F = fill_icons(F, c, s, .12, 12)
        lab, n = ndimage.label(F)
        F = np.isin(lab, 1 + np.where(ndimage.sum(F, lab, range(1, n + 1)) > 500)[0])
        F[(2570 if lev == 1 else 2490) - 60:] = False     # 아래쪽 글자
        fx = lambda u, v: ((np.asarray(u) - 26 - 245.5) / s, (np.asarray(v) + 60 - cy) / s)
        if lev == 1:
            H = (c[..., 2] > c[..., 0] + 9) & (mx > 40)
            hull = trace(ndimage.binary_closing(H, iterations=6), s, fx, .3, 500)
            hull = MultiPolygon([max(hull.geoms, key=lambda p: p.area)])
        if lev >= 4:
            F[:1650 if lev == 10 else 660] = False            # 위쪽 제목과 손전등 그림
        out = F & (c[..., 2] < 170) & (sat > 22)              # 바깥 갑판은 어두운 파랑
        out = ndimage.binary_opening(ndimage.binary_closing(out, iterations=4), iterations=5) & F
        g = trace(F, s, fx, .07, .8)
        deck = trace(out, s, fx, .1, 2.5)
        st = trace(white & F, s, fx, .07, .8)
        st = MultiPolygon([p for p in st.geoms if p.area > .9 and p.area / max(p.minimum_rotated_rectangle.area, .01) > .72 and p.area < 9])
        lv.append(dict(level=lev, ko=ko, dy=y, rooms=[(mk(g.difference(st).difference(deck)), 0), (mk(deck.difference(st)), 5)], stairs=st, inner=MultiPolygon(), doors=[], glass=MultiPolygon(), objs=[]))
    cfg["hull"] = hull
    lv.sort(key=lambda f: f["level"])
    # 밝게 그린 사다리는 그 갑판에서 위로 가는 것이고, 위 갑판에는 같은 자리에 어둡게 그려져 있다
    low = Polygon()
    for f in lv:
        up = f["stairs"]
        mine = unary_union([r for r, _ in f["rooms"]] + [up])
        land = unary_union([p.buffer(.9 if p.buffer(.3).intersection(mine).area > .5 else 1.6, join_style=2).intersection(mine.buffer(.1)) for p in mk(low).geoms] or [Polygon()])   # 사다리 꼭대기에서 바닥으로 내려서는 자리
        both = low.intersection(up)
        down = mk(low.difference(up))
        f["rooms"] = [(mk((r.union(land) if i == 0 else r).difference(unary_union([up, low]))), k) for i, (r, k) in enumerate(f["rooms"])]
        f["steps"] = [(7, mk(both)), (8, mk(up.difference(low))), (9, down)]
        f["stairs"] = mk(up.union(low))
        low = up
    return lv, 180
