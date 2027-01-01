"""인터체인지 쇼핑몰의 지하 주차장과 뒤쪽 하역장.

주차장 윤곽과 매장 층은 tarkov-dev-svg-maps 의 도면을 쓰고, 도면에 없는 안쪽 벽, 기둥, 보도, 문, 스캐브 캠프로 내려가는 통로는
re3mr 의 주차장 도면에서 자리를 옮겨 왔다(둘 다 CC BY-NC-SA 4.0). 바닥 높이는 게임 안 스폰 자리의 y 값이다.
홀과 주차장 사이 유리문의 자리만은 도면에 보이지 않아 어림으로 두었다. 좌표는 모두 월드(X = -게임x, Z), 단위 m.
"""
import numpy as np
import shapely
from shapely.geometry import LineString, MultiLineString, Polygon, box
from shapely.ops import unary_union

from svgmap import polygons

FLOOR, SHOP, UPPER, CAMP = 21.38, 27.06, 36.56, 18.7        # 주차장, 1층 매장, 2층 매장, 스캐브 캠프
DOOR = 4.6                                                   # 차가 드나드는 입구의 높이


def R(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


# 바깥과 트인 곳 (x0, z0, x1, z1, 높이): 차가 드나드는 입구 열두 곳과 손님 홀의 문 네 곳
OPEN = [(-96.5, -241.5, -90.5, -214, DOOR), (-103.5, -114, -97.5, -82, DOOR), (-103.5, -28.5, -97.5, 3.5, DOOR), (-96.5, 112, -90.5, 140, DOOR),   # 서쪽
        (-60, 190, -16, 196, DOOR), (60, 201.5, 104, 207.5, DOOR), (-52, -308.5, 9, -302.5, DOOR), (57, -318, 104, -312, DOOR),                      # 남쪽, 북쪽
        (155, -270, 161, -237.5, DOOR), (155, 127, 161, 159.5, DOOR), (194, -148, 200, -98, DOOR), (194, -13, 200, 38, DOOR),                        # 동쪽 (앞의 둘은 하역 마당)
        (-99, -274, -90.5, -261.5, 3.4), (-96.5, -192, -90.5, -183.5, 3), (-99, 78.5, -90.5, 92, 3.4), (-111, -63, -106, -50, 3.6)]
GATES = 12
# 도면의 주차장 윤곽에 더하고 빼는 곳
ADD = [R(-96.5, -277, -92.5, -258.5), R(-93.2, 71.5, -76.5, 82), R(37.5, -69, 47, -42.5), R(-101, -76, -89.5, -60),
       Polygon([(-99, -71.5), (-104.5, -71.5), (-108.6, -63.5), (-108.6, -49.5), (-105, -42), (-99, -42)])]
CUT = [R(-97, -254.5, -88.5, -246), R(-97, 92.5, -92.2, 100)]
SAFE = R(42, 41, 53, 45.3)                                   # 세이프룸
HALL = Polygon([(73, -68), (84, -68), (84.5, -69.5), (94.5, -69.5), (94.5, -75.5), (100.5, -75.5), (100.5, -67.5), (105.5, -62.5), (126, -62.5), (126, -49),
                (105.5, -49), (98.5, -42), (84.5, -42), (84, -43.5), (73, -43.5)])
# 비탈: 낮은 곳에서 높은 곳으로 (x0, y0, z0, x1, y1, z1, 너비)
TUNNEL = [(73, CAMP, -62, 47, FLOOR, -62, 4), (73, CAMP, -50, 47, FLOOR, -50, 4), (126, CAMP, -55.75, 134.4, FLOOR, -55.75, 12.6)]
RAMP = [(192.6, FLOOR, -294, 158, SHOP, -294, 10.6), (186.7, FLOOR, -230, 186.7, SHOP, -198.2, 11), (186.7, FLOOR, 121, 186.7, SHOP, 88, 11), (192.6, FLOOR, 183.2, 158, SHOP, 183.2, 10.6)]
# 계단과 에스컬레이터: (아래층, x0, z0, x1, z1). 두 층의 같은 자리를 잇는다
STAIRS = [(1, -72.5, -271, -59.5, -261.5), (1, -86, -189.3, -60.8, -184.6), (1, 0, -179, 13, -174), (1, -97, -61, -83.5, -49.5), (1, 189.8, -60.8, 194.5, -48.3),
          (1, 0.3, 6.2, 5, 20.5), (1, 1, 61.5, 13, 67.8), (1, 29.4, 75.4, 53, 79.6), (1, -73.6, 80.3, -58.5, 90.8), (1, 97, -188.5, 106, -183.2),
          (2, -68, -172, -56, -166.8), (2, -64.5, -57.8, -52.5, -52.2), (2, -23.5, -57.8, -11.5, -52.2), (2, 17, -57.8, 29.5, -52.2), (2, -68, 56.6, -56, 61.6)]
# 안쪽 벽 (x0, z0, x1, z1)과 유리벽
WALL = [(54.5, -180.2, 64, -180.2), (76, -180.2, 87, -180.2), (64, -185, 64, -180.2), (76, -185, 76, -180.2), (21.7, -180, 21.7, -177.8), (21.7, -172, 21.7, -169.5),
        (5.5, -142.3, 5.5, -136), (17.5, -142.3, 17.5, -136), (57, 69.2, 72, 69.2), (90, 69.2, 107, 69.2), (72, 66.5, 72, 74), (90, 66.5, 90, 74),
        (132.8, 40, 132.8, 46.7), (132.8, 62, 132.8, 69.5), (133, -32.8, 143.5, -32.8), (151, -32.8, 181, -32.8), (133, -79.3, 142.7, -79.3), (158, -79.3, 181, -79.3),
        (133, -124, 145, -124), (154, -121.8, 166, -121.8), (181.7, -149, 181.7, -139), (7, -63.8, 16.5, -63.8), (7, -47.6, 17, -47.6),
        (-69.3, -262, -69.3, -256.5), (-67.3, -254.8, -60, -254.8), (-80, -193.8, -59, -193.8), (-80, -181.4, -59, -181.4), (-88.5, -254.5, -88.5, -246),
        (-0.3, 5.5, 5.7, 5.5), (-0.3, 5.5, -0.3, 20.5), (5.7, 5.5, 5.7, 20.5), (21.5, 58.5, 21.5, 60.5), (21.5, 66.5, 21.5, 69.5), (24, 72, 24, 74), (24, 80.8, 24, 82.5)]
GLASS = [(-88.5, -246, -80.5, -246), (-76.5, -246, -59.5, -246), (-59.5, -254.8, -59.5, -246), (-94, -210.6, -88.5, -210.6), (-84.5, -210.6, -79.6, -210.6), (-79.6, -210.6, -79.6, -204),
         (-79.6, -200, -79.6, -193.8), (-79.6, -181.4, -79.6, -176), (-79.6, -172, -79.6, -165), (-92.2, 100.2, -87, 100.2), (-83, 100.2, -73, 100.2)]
# 기둥
COL = ([(x, -286.2) for x in (-30.1, -6.3)] + [(x, -261.2) for x in (-30, -6.3)] + [(x, -240.1) for x in (-74.5, -53.6, -30.1, -6.3)] + [(x, -211.2) for x in (-74.5, -53.6, -30.1, -6.3)]
       + [(x, -161.2) for x in (-53.6, -30.1, 41, 64.5)] + [(x, -136.2) for x in (-53.6, -30.1)] + [(x, -111.2) for x in (-76.8, -53.6, -30)] + [(x, -86.2) for x in (-76.8, -53.6, -30)]
       + [(x, z) for z in (-63.7, -47.5) for x in (-29.9, -6.3)] + [(40.2, z) for z in (-64.3, -58.6, -52.8, -47.1)] + [(x, z) for z in (-25.7, -0.3) for x in (-77, -53.4, -29.9)]
       + [(x, z) for z in (23.9, 48.6) for x in (-30, -6.3, 17.4)] + [(x, z) for z in (97.4, 122.4, 147.4) for x in (-30, -6.3, 17.4)] + [(x, 122.4) for x in (-75, -53.6)] + [(-53.6, 147.4)]
       + [(x, 171.6) for x in (-53.6, -29.8)] + [(x, -273.3) for x in (76, 107.8)] + [(76.1, -234.7), (76.1, -205.7)]
       + [(x, z) for z in (-151.7, -95.6, -16.3, 11.1, 40) for x in (140.6, 158.8, 175.6)] + [(x, -122.9) for x in (140.6, 159.3, 175.6)] + [(x, z) for z in (-68.2, -43.3) for x in (141.6, 158.8, 176.6)]
       + [(183.7, z) for z in (-144, -123, -103.5, -8.6, 11.1, 32.3)] + [(x, z) for z in (91.1, 123.6, 161.4, 191.5) for x in (72.2, 89.9)] + [(107.8, 161.4)]
       # 입구에 늘어선 기둥
       + [(-93.4, z) for z in (-233.5, -221)] + [(-100.3, z) for z in (-103.4, -94.4, -17.9, -8.9)] + [(-93.4, z) for z in (119, 133)] + [(-52, 192.6), (-28, 192.6)]
       + [(x, -305) for x in (-41, -30, -12, -1)] + [(x, -314.5) for x in (69, 92)] + [(157.6, z) for z in (-259, -248, 137, 149)] + [(196.4, z) for z in (-136, -123, -110, 0, 12.5, 25)]
       + [(x, 204.2) for x in (71, 93)])
# 차도보다 밝은 보도
WALK = [R(-53.5, -305, -25, -298.5), R(-18, -305, 10.8, -298.5), R(-88, -246, -56, -241.3), R(-59.3, -252, -56, -241.3), R(-93.2, -241.3, -90, -231.3), R(-93.2, -223, -90, -210.8),
        R(-93.2, -214.2, -75.7, -210.8), R(-79.4, -214.2, -75.7, -194), R(-79.4, -199, -48.8, -194), R(-79.4, -181.2, -48.8, -178.3), R(-79.4, -181.2, -75.7, -111.5), R(-101, -115.5, -75.7, -111.5),
        R(-101, -85, -32.5, -81), R(-36.5, -85, -32.5, -27), R(-101, -30.4, -32.5, -27), R(-92, 100.4, -55, 104.3), R(-92.5, 100.4, -85, 122), R(-93.2, 130.6, -45.5, 134), R(-92.5, 130.6, -85, 148),
        R(-7.5, 50, 26.5, 58.3), R(-7.5, 50, -0.8, 87), R(-7.5, 70.6, 23.5, 87), R(21.8, 58.3, 26.5, 69), R(26, 63.5, 41, 69), R(-62, 173.5, -44, 192.5), R(-35, 173.5, -15, 192.5)]
# 하역장과 매장 사이가 트인 곳
DOCK = [R(115.5, -307, 124.5, -303), R(129.5, -193.5, 133, -185.5), R(166, -183, 174.5, -177), R(183, -82, 190.5, -76.5), R(185, -34, 191, -28.5), R(166.5, 66.5, 174, 73), R(129.5, 72.5, 133, 82)]


def line(q):
    return LineString([(q[0], q[1]), (q[2], q[3])])


def strip(r):
    """비탈이 땅에 놓이는 네모"""
    return line((r[0], r[2], r[3], r[5])).buffer(r[6] / 2, cap_style="flat")


class Garage:
    """SVG 도형에서 주차장(level 1), 하역장, 매장 층을 만든다."""

    def __init__(self, s, body):
        self.body = max(polygons(body).geoms, key=lambda p: p.area)                                               # 쇼핑몰 몸통
        by = lambda lay, word: unary_union([x.poly for x in s.shapes if x.layer == lay and x.poly is not None and any(word in str(p) for p in x.path)])
        svg = by("Ground_Level", "Garage")
        deck = polygons(by("First_Floor", "Pavament"))
        self.shop = polygons(by("First_Floor", "Floor-1").difference(deck.buffer(.05)))
        self.deck = polygons(deck.buffer(.75, join_style="mitre").difference(self.shop.buffer(.88, join_style="mitre")))
        self.lobby = polygons(unary_union(ADD[-2:]).buffer(.45, join_style="mitre"))                             # 정문 홀과 북서쪽 현관. 몰 바깥으로 튀어나온다
        self.porch = polygons(ADD[0].buffer(.45, join_style="mitre"))
        low = unary_union([HALL] + [strip(r) for r in TUNNEL])
        self.camp = polygons(low)
        self.park = polygons(shapely.make_valid(unary_union([svg, *ADD]).difference(unary_union(CUT)).buffer(.01)))
        self.walls = unary_union([line(w) for w in WALL])
        self.glass = unary_union([line(w) for w in GLASS])
        self.open = unary_union([R(*o[:4]) for o in OPEN])
        self.all = polygons(unary_union([self.park, self.camp, SAFE, R(50.9, 45, 52.9, 46)]))
        self.ramps = [strip(r) for r in RAMP]
        self.zone = unary_union([self.body, self.deck]).buffer(1.5)

    def parts(self):
        """몰 몸통에서 따로 떼어 낼 덩어리: 하역장 바닥, 지붕만 있는 하역장, 정문 홀, 북서쪽 현관"""
        return [(self.deck.buffer(.6, join_style="mitre").difference(self.shop.buffer(.85, join_style="mitre")), round(SHOP - FLOOR + .05, 2), "deck"), (R(181.3, -79.2, 198, -30.8), 11, "ind"),
                (self.lobby, 18.5, "tower"), (self.porch.difference(self.body), 4.6, "shop")]

    def merge(self, B):
        """덩어리를 나누다 남은 실 같은 조각은 맞닿은 큰 덩어리에 도로 붙인다"""
        big = [b for b in B if b[0].area > 400 and b[0].intersects(self.zone)]
        out = []
        for b in B:
            if b in big or not b[0].intersects(self.zone) or not b[0].buffer(-.7).is_empty:
                out.append(b)
                continue
            to = max(big, key=lambda q: q[0].intersection(b[0].buffer(.1)).area)
            to[0] = max(polygons(unary_union([to[0], b[0]]).buffer(.02, join_style="mitre").buffer(-.02, join_style="mitre")).geoms, key=lambda p: p.area)
        B[:] = [b for b in B if b in big] + [b for b in out if b not in big]

    def level1(self, rings10):
        """주차장 층. 방마다 바닥 높이를 따로 적는다"""
        y = FLOOR - .02
        J = dict(level=1, ko="지하 주차장", s="지하", u=1, y=y, dy=0, cut=.3)
        cut = lambda g: [dict(r=rings10(p), y=y) for p in polygons(g).geoms if p.area > .1]
        tun = [strip(r) for r in TUNNEL]
        J["rooms"] = [dict(r=rings10(p), y=y, k=6) for p in polygons(self.park.difference(unary_union(tun))).geoms] + [dict(r=rings10(SAFE), y=y, k=1)] + [dict(r=rings10(HALL), y=CAMP, k=6)]
        for (x0, y0, z0, x1, y1, z1, w) in TUNNEL:                                                                # 내려가는 통로는 토막마다 높이를 달리
            n = 5 if abs(x1 - x0) > 12 else 3
            for i in range(n):
                a, b = i / n, (i + 1) / n
                p = line((x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * b, z1)).buffer(w / 2, cap_style="flat")
                J["rooms"].append(dict(r=rings10(polygons(p).geoms[0]), y=round(y0 + (y1 - y0) * (a + b) / 2, 2), k=6, t=1))
        rim = self.all.buffer(.45, join_style="mitre").difference(self.all)
        hull = unary_union([self.body, self.lobby, self.porch, self.deck.buffer(.4, join_style="mitre")]).buffer(-.12, join_style="mitre")
        rim = unary_union([rim.intersection(hull), self.all.difference(self.all.buffer(-.45, join_style="mitre")).intersection(hull).difference(hull.buffer(-.5, join_style="mitre"))])       # 바깥벽은 안쪽으로 세워 건물 밖으로 삐져나오지 않게
        thick = unary_union([rim, self.walls.buffer(.28, cap_style="square")]).difference(self.open).difference(R(50.9, 44.5, 52.9, 46.5))
        deep = self.camp.buffer(.6)
        J["walls"] = cut(thick.difference(deep)) + [dict(w, b=CAMP, t=y + .12) for w in cut(thick.intersection(deep))]   # 캠프 쪽은 땅 높이까지만 세워 안이 들여다보이게
        J["solid"] = cut(polygons(unary_union([self.body, self.deck.buffer(.35, join_style="mitre")])).difference(self.all.buffer(.4, join_style="mitre")))       # 주차장이 없는 자리
        J["glass"] = cut(self.glass.buffer(.12, cap_style="square").intersection(hull))
        J["cols"] = [[round(x * 10), round(z * 10)] for x, z in COL]
        J["walk"] = cut(unary_union([w for w in WALK]).intersection(self.park).difference(self.walls.buffer(.3)).difference(unary_union([R(*q[1:]) for q in STAIRS if q[0] == 1])))
        J["stairs"] = [dict(r=rings10(R(*q)), y=y, c=8) for lo, *q in STAIRS if lo == 1]
        J["tops"] = [dict(r=rings10(p)) for p in self.tops()]                                                      # 경사로의 꼭대기에서 하역장(1층)으로 넘어간다
        return J

    def level2(self, J, rings10):
        """1층 매장에 하역장을 붙인다: 난간, 트인 문, 오르내리는 경사로"""
        J.update(s="1층", cut=round(SHOP - FLOOR + .3, 2), y=SHOP)
        for q in J["rooms"] + J["walls"]:
            q["y"] = SHOP
        near = self.shop.buffer(.9, join_style="mitre")
        dock = polygons(unary_union([self.deck, *[strip(r) for r in RAMP]]).difference(near))
        self.dock = dock
        gate = []                                                                                                 # 비스듬한 하역문: 트럭이 들어오는 쪽만 트여 있다
        for p in self.shop.geoms:
            for ring in [p.exterior, *p.interiors]:
                c = list(ring.coords)
                for (ax, az), (bx, bz) in zip(c, c[1:]):
                    dx, dz = bx - ax, bz - az
                    if min(ax, bx) > 129 and max(ax, bx) < 138 and abs(dx) > 1.2 and abs(dz) > 1.2 and (dx * dz < 0) == (az < 0) and np.hypot(dx, dz) > 2:
                        gate.append(LineString([(ax, az), (bx, bz)]).buffer(1.1, cap_style="flat"))
        way = unary_union([*DOCK, *gate])
        mid = near.difference(self.shop).intersection(unary_union([self.deck, *DOCK]).buffer(.2))                 # 매장과 하역장 사이의 벽 자리
        J["rooms"] += [dict(r=rings10(p), y=SHOP, k=5) for p in dock.difference(unary_union(self.ramps)).geoms if p.area > 2]
        J["walls"] += [dict(r=rings10(p), y=SHOP) for p in polygons(mid.difference(way)).geoms if p.area > .15]
        gates = polygons(mid.intersection(way))
        J["doors"] = [dict(r=rings10(p), y=SHOP) for p in polygons(gates.buffer(.15, join_style="mitre")).geoms if p.area > .4]
        J["ways"] = [dict(r=rings10(p)) for p in polygons(gates.buffer(.75, join_style="mitre")).geoms if p.area > .4]           # 길찾기에서 벽을 뚫는 자리
        out = self.deck.buffer(-.2, join_style="mitre").boundary.difference(self.shop.buffer(1.6)).difference(unary_union([r.buffer(.4) for r in self.ramps]))
        J["low"] = [dict(r=rings10(p), y=SHOP) for p in polygons(out.buffer(.22, cap_style="square")).geoms if p.area > .15]
        J["stairs"] = [dict(r=rings10(R(*q)), y=SHOP, c=9 if lo == 1 else 8) for lo, *q in STAIRS] + [dict(r=rings10(p), y=SHOP, c=9, t=1) for p in self.tops()]
        return J

    def level3(self, J, rings10):
        J.update(s="2층", cut=round(UPPER - FLOOR + .3, 2), y=UPPER)
        for q in J["rooms"] + J["walls"]:
            q["y"] = UPPER
        J["stairs"] = [dict(r=rings10(R(*q)), y=UPPER, c=9) for lo, *q in STAIRS if lo == 2]
        return J

    def tops(self):
        """경사로가 하역장에 닿는 끝 3 m. 여기서 위층과 땅을 잇는다"""
        out = []
        for x0, y0, z0, x1, y1, z1, w in RAMP:
            L = np.hypot(x1 - x0, z1 - z0)
            ux, uz = (x1 - x0) / L, (z1 - z0) / L
            out.append(line((x1 - ux * 3, z1 - uz * 3, x1 + ux * 1.2, z1 + uz * 1.2)).buffer(w / 2 - .6, cap_style="flat"))
        return out

    def flatten(self, ter, footprint):
        """몰 둘레는 게임에서 평평하다(스폰 자리 y 21.4). 표본이 물건 위에 얹혀 물결치던 땅을 고른다"""
        zone = unary_union([footprint, *self.ramps]).buffer(26)
        X, Z = np.meshgrid(ter.x0 + np.arange(ter.nx + 1) * ter.cell, ter.z0 + np.arange(ter.nz + 1) * ter.cell)
        d = shapely.distance(shapely.points(X.ravel(), Z.ravel()), zone).reshape(X.shape)
        t = np.clip(d / 34, 0, 1)
        t = t * t * (3 - 2 * t)
        ter.h = (FLOOR * (1 - t) + ter.h * t).astype(np.float32)

    def gaps(self, rings):
        """건물 둘레 가운데 주차장이 지나가거나 바깥으로 트인 토막: [고리, 변, 시작, 끝, 높이] (dm)"""
        out = []
        inner = self.all.buffer(-.45)
        zones = [(R(*o[:4]), o[4]) for o in OPEN] + [(inner, DOOR)]
        for i, r in enumerate(rings):
            n = len(r) // 2
            for j in range(n):
                a = (r[j * 2] / 10, r[j * 2 + 1] / 10)
                k = (j + 1) % n
                b = (r[k * 2] / 10, r[k * 2 + 1] / 10)
                e = LineString([a, b])
                if e.length < 1:
                    continue
                spans = []
                for g, h in zones:
                    if not e.intersects(g):
                        continue
                    q = e.intersection(g)
                    for ln in getattr(q, "geoms", [q]):
                        if ln.geom_type == "LineString" and ln.length > .8:
                            s = sorted(e.project(shapely.geometry.Point(c)) for c in (ln.coords[0], ln.coords[-1]))
                            spans.append([s[0], s[1], h])
                spans.sort()
                join = []
                for s in spans:
                    if join and s[0] <= join[-1][1] + .3:
                        join[-1][1], join[-1][2] = max(join[-1][1], s[1]), max(join[-1][2], s[2])
                    else:
                        join.append(s)
                out += [[i, j, round(s0 * 10), round(s1 * 10), round(h * 10)] for s0, s1, h in join]
        return out

    def nav(self, nav, raster, nw, nh, nf):
        """걷기 격자(땅 한 층)에 주차장을 판다. 벽과 경사로의 옆은 막고 입구는 튼다"""
        from PIL import Image, ImageDraw

        def lines(geoms, v):
            im = Image.new("L", (nw, nh), 0)
            d = ImageDraw.Draw(im)
            for g in geoms:
                for ln in getattr(g, "geoms", [g]):
                    if ln.geom_type in ("LineString", "LinearRing") and ln.length > .2:
                        d.line([nf(*p) for p in ln.coords], fill=1, width=1)
            nav[np.asarray(im) > 0] = v
        nav[(nav == 40) & (raster([self.body, self.lobby, self.porch, self.deck], nw, nh, nf, scale=2) > 0)] = 42       # 문 자리가 다 그려져 있으니 벽을 뚫고 안내하지 않는다
        nav[raster([self.lobby.buffer(.5), self.porch], nw, nh, nf, scale=2) > 0] = 42
        nav[raster([self.all], nw, nh, nf, scale=1) > 0] = 5
        edge = self.all.boundary.difference(self.open.buffer(.01))
        lines([edge, self.walls, self.glass], 42)
        for o in OPEN:                                                                                             # 입구: 벽 두께만큼 남은 칸까지 튼다
            m = raster([R(*o[:4])], nw, nh, nf, scale=1) > 0
            nav[m & (nav == 42)] = 5
        for r, (x0, y0, z0, x1, y1, z1, w) in zip(self.ramps, RAMP):
            nav[raster([r], nw, nh, nf, scale=1) > 0] = 2
            L = np.hypot(x1 - x0, z1 - z0)
            ux, uz = (x1 - x0) / L, (z1 - z0) / L
            h = w / 2
            c = [(x0 + uz * h, z0 - ux * h), (x1 + uz * h, z1 - ux * h), (x1 - uz * h, z1 + ux * h), (x0 - uz * h, z0 + ux * h)]
            lines([LineString(c)], 42)

    def extra(self):
        return dict(ramps=[[round(v, 2) for v in r] for r in RAMP], tunnels=[[round(v, 2) for v in r] for r in TUNNEL])
