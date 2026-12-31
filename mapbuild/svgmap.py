"""tarkov-dev-svg-maps 의 SVG 도면을 층·재질별 shapely 도형으로 읽는다.

좌표: 화면 세계 좌표 (X, Z) = (-게임x, 게임z), 단위 m, 위쪽은 Y.
게임(Unity)은 왼손 좌표계라 x 를 뒤집어야 three.js 에서 좌우가 맞는다.
"""
import json
import math
import re
import xml.etree.ElementTree as ET

from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.ops import unary_union
from shapely.validation import make_valid
from svgelements import Arc, Close, CubicBezier, Line, Matrix, Move, Path, QuadraticBezier

STROKE = {"road_small": 5, "road_medium": 8, "road_large": 12, "fence": 1, "railroad": 3,
          "powerline": 2, "map_border": 2, "danger": 2, "danger_small": 1, "wall": 0.2}


def tagname(e):
    return e.tag.split("}")[-1]


def style_of(e):
    s = {}
    for part in (e.get("style") or "").split(";"):
        if ":" in part:
            k, v = part.split(":", 1)
            s[k.strip()] = v.strip()
    for k in ("fill", "stroke", "stroke-width", "fill-rule"):
        if e.get(k) is not None and k not in s:
            s[k] = e.get(k)
    return s


def flatten(d, matrix, tol):
    """path 'd' -> [(점목록, 닫힘)]"""
    path = Path(d) * matrix if matrix is not None else Path(d)
    subs, cur, closed = [], [], False
    for seg in path:
        if isinstance(seg, Move):
            if len(cur) > 1:
                subs.append((cur, closed))
            cur, closed = [(seg.end.x, seg.end.y)], False
        elif isinstance(seg, Close):
            closed = True
            if len(cur) > 1:
                subs.append((cur, True))
            end = seg.end if seg.end is not None else None
            cur, closed = ([(end.x, end.y)] if end is not None else []), False
        elif isinstance(seg, Line):
            cur.append((seg.end.x, seg.end.y))
        elif isinstance(seg, (CubicBezier, QuadraticBezier, Arc)):
            try:
                length = seg.length(error=1e-2)
            except Exception:
                length = math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y)
            n = max(2, min(48, int(math.ceil(math.sqrt(max(length, 0.01)) / math.sqrt(tol * 8) * 1.6))))
            for i in range(1, n + 1):
                p = seg.point(i / n)
                cur.append((p.x, p.y))
    if len(cur) > 1:
        subs.append((cur, closed))
    return subs


def evenodd(rings, rule):
    """부분 경로들을 채움 규칙에 맞게 합친다."""
    polys = []
    for r in rings:
        if len(r) >= 3:
            p = Polygon(r)
            if not p.is_valid:
                p = make_valid(p)
            if p.area > 1e-4:
                polys.append((p, signed_area(r)))
    if not polys:
        return None
    if len(polys) == 1:
        return polygons(polys[0][0])
    if rule == "evenodd":
        out = polys[0][0]
        for p, _ in polys[1:]:
            out = out.symmetric_difference(p)
        return polygons(out)
    # nonzero: 바깥과 방향이 반대인 고리는 구멍
    polys.sort(key=lambda t: -t[0].area)
    out = polys[0][0]
    main = polys[0][1] > 0
    for p, a in polys[1:]:
        inside = out.covers(p.representative_point())
        if inside and (a > 0) != main:
            out = out.difference(p)
        else:
            out = out.union(p)
    return polygons(out)


def signed_area(r):
    s = 0.0
    for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
        s += x1 * y2 - x2 * y1
    return s / 2


def polygons(g):
    if g is None or g.is_empty:
        return MultiPolygon()
    if g.geom_type == "Polygon":
        return MultiPolygon([g])
    if g.geom_type == "MultiPolygon":
        return g
    return MultiPolygon([p for x in getattr(g, "geoms", []) for p in polygons(x).geoms])


class Shape:
    __slots__ = ("layer", "group", "cls", "path", "poly", "line", "width", "id", "fill", "stroke")

    def __init__(self, **k):
        for s in self.__slots__:
            setattr(self, s, k.get(s))


class SvgMap:
    def __init__(self, file, tol=0.12):
        self.tol = tol
        root = ET.parse(file).getroot()
        self.root = root
        vb = [float(v) for v in re.split(r"[ ,]+", root.get("viewBox").strip())]
        self.viewbox = vb
        self.byid = {e.get("id"): e for e in root.iter() if e.get("id")}
        self.shapes = []
        for g in root:
            if tagname(g) == "g":
                self._walk(g, Matrix(g.get("transform") or ""), g.get("id"), [], g.get("class") or "", {})

    def _walk(self, e, m, layer, groups, cls, inherit):
        st = dict(inherit)
        st.update(style_of(e))
        for c in e:
            t = tagname(c)
            cm = Matrix(c.get("transform") or "") * m
            ccls = (cls + " " + (c.get("class") or "")).strip()
            if t == "g":
                self._walk(c, cm, layer, groups + [c.get("id")], ccls, st)
            elif t == "use":
                ref = self.byid.get((c.get("{http://www.w3.org/1999/xlink}href") or c.get("href") or "")[1:])
                if ref is not None:
                    dx, dy = float(c.get("x") or 0), float(c.get("y") or 0)
                    um = Matrix(ref.get("transform") or "") * Matrix(f"translate({dx},{dy})") * cm
                    self._shape(ref, um, layer, groups, ccls + " " + (ref.get("class") or ""), st, c.get("id"))
            else:
                self._shape(c, cm, layer, groups, ccls, st, c.get("id"))

    def _shape(self, e, m, layer, groups, cls, inherit, eid):
        t = tagname(e)
        if t == "path":
            d = e.get("d")
        elif t in ("circle", "ellipse"):
            cx, cy = float(e.get("cx") or 0), float(e.get("cy") or 0)
            rx = float(e.get("r") or e.get("rx") or 0)
            ry = float(e.get("r") or e.get("ry") or 0)
            d = f"M{cx-rx},{cy} A{rx},{ry} 0 1 0 {cx+rx},{cy} A{rx},{ry} 0 1 0 {cx-rx},{cy} Z"
        elif t == "rect":
            x, y = float(e.get("x") or 0), float(e.get("y") or 0)
            w, h = float(e.get("width")), float(e.get("height"))
            d = f"M{x},{y} h{w} v{h} h{-w} Z"
        elif t in ("polygon", "polyline"):
            pts = re.findall(r"-?[\d.]+(?:e-?\d+)?", e.get("points") or "")
            d = "M" + " ".join(pts) + (" Z" if t == "polygon" else "")
        else:
            return
        if not d:
            return
        st = dict(inherit)
        st.update(style_of(e))
        if st.get("display") == "none":
            return
        subs = flatten(d, m, self.tol)
        if not subs:
            return
        scale = math.sqrt(abs(m.a * m.d - m.b * m.c)) or 1
        width = None
        for c in cls.split():
            if c in STROKE:
                width = STROKE[c]
        if st.get("stroke-width"):
            width = float(re.sub(r"[a-z%]+", "", st["stroke-width"]) or 1)
        rule = st.get("fill-rule", "nonzero")
        poly = evenodd([s[0] for s in subs if len(s[0]) >= 3], rule)
        line = [LineString(s[0] + ([s[0][0]] if s[1] else [])) for s in subs if len(s[0]) >= 2]
        self.shapes.append(Shape(layer=layer, group=groups[-1] if groups else layer, cls=cls.split(), path=groups,
                                 poly=poly, line=line, width=(width or 0) * scale, id=eid or e.get("id"),
                                 fill=st.get("fill"), stroke=st.get("stroke")))


class Georef:
    """SVG 좌표 -> 세계 좌표 (X=-게임x, Z=게임z)"""

    def __init__(self, viewbox, bounds, rotation):
        self.vb = viewbox
        (x1, z1), (x2, z2) = bounds
        self.xmin, self.xmax = sorted((x1, x2))
        self.zmin, self.zmax = sorted((z1, z2))
        self.rot = rotation % 360

    def game(self, u, v):
        fu = (u - self.vb[0]) / self.vb[2]
        fv = (v - self.vb[1]) / self.vb[3]
        if self.rot == 180:    # 오른쪽 = -x, 아래 = +z
            return self.xmax - fu * (self.xmax - self.xmin), self.zmin + fv * (self.zmax - self.zmin)
        if self.rot == 90:     # 오른쪽 = -z, 아래 = -x
            return self.xmax - fv * (self.xmax - self.xmin), self.zmax - fu * (self.zmax - self.zmin)
        if self.rot == 270:    # 오른쪽 = +z, 아래 = +x
            return self.xmin + fv * (self.xmax - self.xmin), self.zmin + fu * (self.zmax - self.zmin)
        return self.xmin + fu * (self.xmax - self.xmin), self.zmax - fv * (self.zmax - self.zmin)

    def world(self, u, v):
        x, z = self.game(u, v)
        return -x, z

    def scale(self):
        a, b = self.game(self.vb[0], self.vb[1]), self.game(self.vb[0] + 100, self.vb[1])
        return math.hypot(a[0] - b[0], a[1] - b[1]) / 100


def reproject(geom, f):
    from shapely.ops import transform
    return transform(lambda xs, ys: tuple(zip(*[f(x, y) for x, y in zip(xs, ys)])), geom)


def load_maps_json(file):
    out = {}
    for g in json.load(open(file, encoding="utf-8")):
        for m in g["maps"]:
            if m.get("projection") == "interactive":
                out[g["normalizedName"]] = m
    return out
