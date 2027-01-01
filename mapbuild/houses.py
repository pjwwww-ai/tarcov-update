"""큰 건물 묶기: 층 도면이 있는 방들을 건물별로 묶어 app/ui/js/houses.js 를 만든다.

방과 방이 벽 하나(60 cm 안쪽)를 사이에 두고 붙어 있으면 같은 건물로 본다. 넓이가 400 m² 가 넘고 안쪽 구조가 그려진 건물만
골라, 그 안에 들어가면 지도 대신 건물을 보여 준다. 나머지는 '건물 안' 이라고만 알린다.
쓰는 법: python -I mapbuild/houses.py app/maps app/ui/js/houses.js   (shapely 필요)
"""
import gzip
import json
import math
import os
import struct
import sys

import shapely
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

SKIP = {"the-lab", "the-labyrinth", "icebreaker"}              # 맵 전체가 실내라 층별로 보여 준다
MIN, DETAIL = 400, 60                                          # 넓이(m²), 안쪽 구조로 볼 만한 꼭짓점 수
# 이름표가 없거나 이름표로는 헷갈리는 건물: 맵 -> (월드 x, z, 이름). 이름표보다 먼저 쓴다
NAMES = {
    "customs": [(-181, 170, "3층 기숙사"), (-231, 150, "2층 기숙사")],
    "factory": [(-22, 41, "기숙사 (사무동)")],
    "ground-zero": [(-97, 72, "지하 주차장"), (12, 5, "TerraGroup")],
    "interchange": [(44, -55, "쇼핑몰")],
    "reserve": [(108, 53, "지하 벙커"), (-60, -120, "K 창고 지하 벙커")],
    "shoreline": [(252, -119, "요양원")],
    "streets-of-tarkov": [(-10, 7, "지하 공간"), (-212, 376, "콩코르디아 지하 주차장"), (-240, 394, "Concordia")],
}
WHOLE = {"interchange", "shoreline"}                           # 이름표가 안쪽 가게나 동 이름인 건물


def load(path):
    raw = gzip.decompress(open(path, "rb").read())
    assert raw[:4] == b"TNM1"
    return json.loads(raw[8:8 + struct.unpack("<I", raw[4:8])[0]])


def poly(r):
    P = [[(q[i] / 10, q[i + 1] / 10) for i in range(0, len(q), 2)] for q in r]
    return shapely.make_valid(Polygon(P[0], [h for h in P[1:] if len(h) > 2]))


def groups(R):
    """붙어 있는 방끼리 묶는다"""
    if not R:
        return []
    shape = unary_union([it[3].buffer(.3, join_style="mitre") for it in R])
    G = list(getattr(shape, "geoms", [shape]))
    tree = STRtree(G)
    out = [dict(g=g, items=[]) for g in G]
    for it in R:
        c = it[3].representative_point()
        out[next(i for i in tree.query(c) if G[i].covers(c))]["items"].append(it)
    return out


def houses(m):
    R = [(f["level"], kind, i, poly(q["r"])) for f in m["floors"] for kind in ("rooms", "stairs") for i, q in enumerate(f[kind]) if q.get("o") or not m.get("hall")]
    if m.get("hall"):                                          # 홀 안의 건물 하나: 맵을 만들 때 표시(o)해 둔 방과 계단
        up, down = [dict(g=unary_union([r[3].buffer(.3, join_style="mitre") for r in R]), items=R)], []
    else:
        up, down = groups([r for r in R if r[0] > 0]), groups([r for r in R if r[0] < 0])
    for d in down:                                             # 지하는 위에 건물이 하나뿐일 때만 그 건물에 붙인다
        on = [u for u in up if u["g"].intersection(d["g"]).area > min(30, .2 * d["g"].area)]
        if len(on) == 1:
            on[0]["items"] += d["items"]
            on[0]["g"] = unary_union([on[0]["g"], d["g"]])
        else:
            up.append(d)
    rings = {(f["level"], kind, i): q["r"] for f in m["floors"] for kind in ("rooms", "stairs") for i, q in enumerate(f[kind])}
    for h in up:
        lv = {}
        for level, kind, i, p in h["items"]:
            lv.setdefault(level, []).append(p)
        h["levels"] = {k: unary_union(v) for k, v in sorted(lv.items())}
        h["area"] = max(u.area for u in h["levels"].values())
        h["detail"] = sum(len(r) // 2 for level, kind, i, p in h["items"] if kind == "rooms" for r in rings[level, kind, i])
    return sorted(up, key=lambda h: -h["area"])


def axis(g):
    """건물의 긴 쪽이 가리키는 방향(도, 월드 -Z 가 0)과 그 방향으로 잰 네모"""
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    a, b = sorted([(math.dist(c[i], c[i + 1]), c[i], c[i + 1]) for i in (0, 1)])
    head = math.degrees(math.atan2(b[2][0] - b[1][0], -(b[2][1] - b[1][1]))) % 180
    for q in (0, 90, 180):                                     # 거의 바르면 바르게 본다
        if abs(head - q) < 1.5:
            head = q % 180
    mid = g.minimum_rotated_rectangle.centroid
    t = math.radians(head)
    u, v = (math.sin(t), -math.cos(t)), (math.cos(t), math.sin(t))
    P = [((x - mid.x) * u[0] + (z - mid.y) * u[1], (x - mid.x) * v[0] + (z - mid.y) * v[1]) for q in getattr(g, "geoms", [g]) for x, z in q.exterior.coords]
    lo, hi = [min(p[i] for p in P) for i in (0, 1)], [max(p[i] for p in P) for i in (0, 1)]
    p, q = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    return [round(mid.x + u[0] * p + v[0] * q, 1), round(mid.y + u[1] * p + v[1] * q, 1), round(hi[0] - lo[0], 1), round(hi[1] - lo[1], 1), round(head, 1)]


def main(src, dst):
    out = {}
    for f in sorted(os.listdir(src)):
        k = f.replace(".tnm", "")
        if k in SKIP or not f.endswith(".tnm"):
            continue
        m = load(os.path.join(src, f))
        L, at = [], {}
        for h in houses(m):
            if not m.get("hall") and (h["area"] < MIN or (len(h["levels"]) < 2 and h["detail"] < DETAIL)):
                continue
            near = h["g"].buffer(8)
            mine = [[n, x, z] for x, z, n in NAMES.get(k, []) if near.covers(Point(x, z))]
            tags = [[t["t"].strip(), t["x"], t["z"]] for t in m["labels"] if near.covers(Point(t["x"], t["z"])) and not t["t"].strip().endswith(("St.", "Ave.", "Alley"))]
            if mine and k in WHOLE:
                names = mine + tags
            else:
                names = mine or tags
            for level, kind, i, p in h["items"]:
                at.setdefault(level, {}).setdefault(kind[0], {})[i] = len(L)
            L.append(dict(n=names, b=axis(h["g"]), l=list(h["levels"]), **(dict(w=1) if mine and k in WHOLE else {})))
            print(f"{k:18} {h['area']:6.0f}m² {L[-1]['b'][2]:.0f}x{L[-1]['b'][3]:.0f} 층{L[-1]['l']} 점{h['detail']:5} 자리({L[-1]['b'][0]:.0f},{L[-1]['b'][1]:.0f})  {' / '.join(n[0] for n in names[:5])}")
        if L:
            full = {f["level"]: f for f in m["floors"]}
            out[k] = dict(h=L, r={str(lv): {c: [d.get(i, -1) for i in range(len(full[lv]["rooms" if c == "r" else "stairs"]))] for c, d in v.items()} for lv, v in at.items()})
    with open(dst, "w", encoding="utf-8") as f:
        f.write("// mapbuild/houses.py 가 만든 표. h: 큰 건물 [n: 이름과 자리, b: 가운데 x·z, 긴 쪽·짧은 쪽 길이, 긴 쪽 방향, l: 층], r: 층마다 방(r)과 계단(s)이 어느 건물인지\n")
        f.write("export default " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
