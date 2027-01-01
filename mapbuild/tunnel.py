"""리저브의 지하: 지휘 벙커와 건물 지하실, D-2 선로, 창고 벙커(Д).

방, 벽, 놓인 물건의 모양은 re3mr 의 리저브 지하 도면을 읽어 옮기고(CC BY-NC-SA 4.0), 구역마다의 바닥 높이는 게임 안 물건과 스폰 자리의 y 값,
계단의 높이는 이어지는 두 구역의 높이에서 가져왔다. 창고 벙커는 정확한 도면이 없어 tarkov-dev-svg-maps 의 윤곽과 re3mr 의 약도를 게임 안 자리에 맞춘 어림이다.
그림 파일은 저장소에 넣지 않는다. 만들 때만 읽는다(RE3MR_PLANS 또는 <svg폴더>/../re3mr/pages).

아래 표의 좌표는 그림의 점(가로 3240)이고 높이는 게임의 m 다. 창고 벙커만 (s 남쪽, t 서쪽) m 로 적었다.
층: -1 은 서로 겹치지 않는 지하 전부, -2 는 펌프실 아래층에서 D-2 탈출구까지, 1 은 창고 벙커로 들어가는 언덕 속 터널.
"""
import math
import os

import numpy as np
import shapely
from PIL import Image
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from svgmap import polygons

PLAN = "re3mrReserveTunnelsMobile.jpg"
# 그림과 월드(X = -게임x, Z) 사이: 탄약 상자와 스폰 자리 377곳에 맞춘 배율(점/m), 기운 각도, 옮긴 만큼
S, ROT, TX, TY = 22.3185961, -0.261263452, -824.576552, 1873.32512
C, N = math.cos(ROT), math.sin(ROT)
WARP = (-83, 305)                                              # D-2 쪽은 펌프실 밑이라 그림에 따로 떼어 그려져 있다. 제자리까지 옮길 점
APART = (1930, 4200, 2960, 4760)
WALL, TALL = .35, 2.4                                          # 벽 두께와 그려 둘 높이(m)
FLOOD, PLANK = 15, 16                                          # 물이 찬 통로와 널빤지 길의 바닥 번호. 앱의 FL 과 같아야 한다

# 글자, 아이콘, 화살표: 바닥으로 읽지 않을 네모
HIDE = [(0, 0, 3240, 390), (0, 3090, 960, 4260), (0, 3900, 1020, 4260), (1955, 4200, 3240, 4500), (2112, 4200, 3240, 4920), (2280, 5490, 3240, 5760), (2910, 300, 3240, 720), (1185, 360, 1470, 645), (30, 990, 270, 1350),
        (510, 2310, 780, 2610), (2925, 2700, 3120, 2955), (1830, 3390, 2025, 3630), (675, 5190, 960, 5430), (1830, 4730, 1985, 4800), (1690, 1470, 1816, 1596),
        (208, 618, 272, 684), (500, 618, 566, 684), (1714, 424, 1778, 488), (2698, 490, 2762, 556), (455, 2066, 522, 2136), (2903, 1740, 2968, 1806), (2903, 2394, 2968, 2460), (1566, 3130, 1632, 3204), (2233, 3130, 2284, 3204), (600, 5600, 730, 5726)]
# 아이콘에 가렸던 바닥
ADD = [(209, 656, 272, 686), (528, 656, 566, 686), (2902, 2443, 2970, 2461)]
# 높이가 다른 두 구역을 가르는 선: 벽이 너무 얇게 그려져 바닥으로 읽히는 곳(1)과, 널빤지 홀의 문턱(0)
CUT = [(1845, 2577, 1995, 2577, 1), (1082, 3608, 1056, 3702, 0)]

# 높이가 정해진 구역의 한 점: (가로, 세로, 높이[, 바닥 번호])
SEED = [(300, 880, -9.9), (1520, 5565, -15.95), (1060, 1230, -14.55), (1095, 1400, -15.2, FLOOD), (1450, 1410, -15.2, FLOOD), (1500, 1305, -15.2, FLOOD), (1400, 1540, -15.2, FLOOD), (985, 1395, -14.55), (1095, 1600, -14.55),
        (2100, 1410, -11.0), (1990, 1150, -11.0), (2648, 1300, -11.0), (2648, 1120, -10.2), (2620, 1550, -11.0), (2000, 780, -9.4), (1700, 2200, -14.55), (2200, 1900, -14.55), (1970, 2450, -14.55),
        (650, 1960, -10.5), (560, 2170, -10.5), (920, 2098, -10.5), (2600, 1711, -10.35), (2610, 2000, -10.35), (2700, 2467, -10.35), (2950, 1900, -9.15), (3100, 1800, -9.15), (2610, 2700, -11.6), (2600, 2870, -11.6),
        (1900, 2850, -10.55), (1870, 2690, -10.55), (1552, 2950, -10.55), (2302, 2950, -10.55), (1700, 3280, -9.2), (1440, 3170, -9.2), (2200, 3170, -9.2), (1560, 3370, -9.2), (1150, 2850, -11.6),
        (1160, 3100, -18.6), (1020, 3560, -19.25), (1500, 3725, -20.95), (1400, 3850, -20.95), (1790, 4250, -16.1), (1780, 4510, -16.1), (1900, 4560, -16.1), (1100, 4480, -14.5), (880, 4420, -14.5), (1600, 4950, -15.55),
        (1200, 5470, 12.55), (900, 5600, 12.55)]
SEED2 = [(2000, 4330, -19.6), (2150, 4340, -19.6), (2400, 4380, -18.5), (2560, 4430, -18.5), (2700, 4480, -18.5), (2850, 4570, -18.5), (2760, 4680, -18.5)]

# 오르내리는 곳: (이름, 낮은 끝이나 시작 u, v, 높이, 끝 u, v, 높이, 너비, 꼴[, 층]). 꼴은 s 계단, r 비탈. 층은 안 적으면 -1, 'up' 은 지상으로, 'down' 은 -2 로 이어진다
WAYS = [
    ("화이트 비숍 서쪽", 256, 749, -9.9, 256, 656, -6.6, 34, "s", "up"), ("화이트 비숍 동쪽", 513.5, 749, -9.9, 513.5, 656, -6.6, 33, "s", "up"),
    ("블랙 비숍 서쪽", 1650, 461, -9.4, 1757, 461, -6.2, 40, "s", "up"), ("블랙 비숍 동쪽", 2700, 525, -9.4, 2790, 525, -6.3, 60, "s", "up"),
    ("킹", 589, 2116, -10.5, 483, 2116, -6.7, 32, "s", "up"), ("블랙 폰 북쪽", 2994, 1771, -9.15, 2880, 1771, -6.0, 34, "s", "up"), ("블랙 폰 남쪽", 2994, 2426, -9.15, 2880, 2426, -6.0, 33, "s", "up"),
    ("화이트 폰 서쪽", 1595, 3243, -9.2, 1595, 3125, -6.1, 28, "s", "up"), ("화이트 폰 동쪽", 2254, 3243, -9.2, 2254, 3125, -6.1, 28, "s", "up"), ("퀸", 815.7, 5671, 12.55, 690, 5704, 18.7, 28, "s", "up"),
    ("", 650, 1160, -9.9, 1030, 1160, -14.5, 90, "r"), ("", 1092, 1321, -14.55, 1092, 1330, -15.2, 110, "r"), ("", 1092, 1508, -14.55, 1092, 1498, -15.2, 110, "r"),
    ("", 1007, 1394.5, -14.55, 1020, 1394.5, -15.2, 66, "s"), ("", 2609, 1660, -11.0, 2609, 1676, -10.35, 26, "s"), ("", 1465, 1600, -14.55, 1465, 1576, -15.2, 22, "s"), ("", 1650, 1408, -15.2, 1910, 1408, -11.0, 86, "r"), ("", 2200, 1512, -11.0, 2200, 1760, -14.55, 96, "r"),
    ("", 1990, 1085, -11.0, 1990, 1012, -9.4, 62, "s"), ("", 2648, 1234, -11.0, 2648, 1200, -10.2, 68, "s"), ("", 2648, 1052, -10.2, 2648, 1010, -9.4, 62, "s"),
    ("", 2343, 1828, -14.55, 2415, 1828, -11.8, 30, "s"), ("", 2415, 1794, -11.8, 2349, 1794, -9.05, 30, "s"), ("", 2421, 1711, -9.05, 2467, 1711, -10.35, 62, "s"),
    ("", 2772, 1715, -10.35, 2815, 1715, -9.15, 50, "s"), ("", 2772, 2468, -10.35, 2815, 2468, -9.15, 54, "s"), ("", 2610, 2536, -10.35, 2610, 2572, -11.6, 52, "s"), ("", 2036, 2467, -14.55, 2460, 2467, -10.35, 92, "r"),
    ("", 1440, 2850, -11.6, 1488, 2850, -10.55, 50, "s"), ("", 2372, 2850, -10.55, 2414, 2850, -11.6, 50, "s"), ("", 1552, 3014, -10.55, 1552, 3055, -9.2, 50, "s"), ("", 2302, 3014, -10.55, 2302, 3055, -9.2, 50, "s"),
    ("", 1110, 2420, -14.55, 1110, 2716, -11.6, 88, "r"), ("", 1913, 2630, -10.55, 1951, 2630, -12.5, 28, "s"), ("", 1951, 2593, -12.5, 1903, 2593, -14.55, 28, "s"),
    ("", 977, 2100.5, -10.5, 1011, 2100.5, -11.65, 91, "s"), ("", 1064, 2123, -11.65, 1064, 2087, -13.1, 24, "s"), ("", 1097, 2087, -13.1, 1097, 2127, -14.55, 25, "s"),
    ("", 1133, 2909, -11.6, 1080, 2909, -13.85, 30, "s"), ("", 1080, 2947, -13.85, 1152, 2947, -17.1, 32, "s"), ("", 1183, 2979, -17.1, 1150, 2979, -18.6, 30, "s"), ("", 1048, 3452, -18.6, 1038, 3492, -19.25, 64, "s"),
    ("", 1788.5, 3933.5, -19.25, 1766, 4018, -16.1, 21, "s"), ("", 1504, 4668.2, -14.5, 1543, 4678.8, -15.5, 27, "s"),
    ("펌프실 북쪽 계단", 1714, 4520, -16.1, 1649.4, 4503.5, -18.5, 25, "s", "down"), ("펌프실 남쪽 계단", 1565, 4669.5, -15.5, 1582, 4606, -18.5, 27, "s", "down"),
    ("", 2058.5, 4703, -16.1, 2041, 4769, -18.4, 34, "s"), ("기계실 계단", 2021, 4777, -18.4, 1985, 4768, -19.6, 34, "s", "down")]
WAYS2 = [("", 2222, 4352, -18.5, 2178, 4341, -19.6, 40, "s")]
# 손으로 적는 바닥: 층계참과 그림에서 겹쳐 그린 자리. (점들, 높이[, 층[, 바닥 번호]])
FLAT = [([(1012, 2055), (1050, 2055), (1050, 2123), (1076, 2123), (1076, 2153), (1050, 2153), (1050, 2147), (1012, 2147)], -11.65), ([(1052, 2055), (1110, 2055), (1110, 2087), (1052, 2087)], -13.1),
        ([(1952, 2578), (1988, 2578), (1988, 2645), (1952, 2645)], -12.5), ([(1884, 2540), (1932, 2540), (1932, 2568), (1902, 2568), (1902, 2609), (1884, 2609)], -14.55), ([(962, 1361), (1007, 1361), (1007, 1428), (962, 1428)], -14.55),
        ([(1055, 2895), (1080, 2895), (1080, 2963), (1055, 2963)], -13.85), ([(1152, 2930), (1190, 2930), (1190, 2965), (1230, 2965), (1230, 2995), (1183, 2995), (1183, 2965), (1152, 2965)], -17.1),
        ([(1190, 2890), (1230, 2890), (1230, 2965), (1190, 2965)], -17.1), ([(2415, 1778), (2458, 1778), (2458, 1844), (2415, 1844)], -11.8), ([(2272, 1812), (2343, 1812), (2343, 1843), (2272, 1843)], -14.55),
        ([(2272, 1665), (2420, 1665), (2420, 1757), (2349, 1757), (2349, 1809), (2272, 1809)], -9.05), ([(2017, 4762), (2057, 4772), (2050, 4802), (2010, 4792)], -18.4),
        ([(1515.7, 4657.5), (1684.3, 4700.4), (1676.4, 4727), (1509.3, 4683.6)], -15.5), ([(1750, 4008), (1900, 4047), (1889, 4092), (1822, 4075), (1733, 4052)], -16.1),
        # 널빤지 홀: 바닥의 틀 위에 깔린 널빤지 길
        ([(1062, 3646), (1742, 3824), (1918, 3869), (1911, 3897), (1857, 3888), (1849, 3924), (1888, 3935), (1866, 4013), (1782, 3992), (1797, 3937), (1776, 3932), (1757, 3975), (1670, 3945), (1686, 3884), (1704, 3862), (1054, 3680)], -19.25, -1, PLANK)]
# 돔 밑의 원통: 가운데, 바깥과 안쪽 반지름, 나선 계단이 시작하는 각도와 도는 각도, 바닥과 위쪽 문의 높이
SHAFT = (1475.3, 5419.8, 132.5, 82, 41, -566, -15.95, 12.55)
HALL = [(1068, 4296), (1778, 4477), (1712, 4738), (995, 4551)]  # 펌프실 아래층이 차지하는 자리
LOCK = [(780, 1965), (713, 2190), (1417, 1655), (1927, 1777), (3066, 2343), (3000, 2525)]


# 창고 벙커. 축: s 는 언덕에서 남쪽으로, t 는 서쪽으로(m). 저장고 바닥은 -12.25, 언덕 속 터널은 땅과 같은 -6.95
ORG, AXS, AXT = (-62.6, -194.8), (-.26181945, .96511687), (-.96511687, -.26181945)
STORE, GATE = -12.25, -6.95
# 바닥: (s0, t0, s1, t1)
STORES = [(-12.3, -47, 8.8, 3.6), (8.8, -33.8, 22.4, -9.8), (22.4, -47, 121, 3.6), (83.2, 3.6, 88.9, 40), (88.9, 22.4, 89.7, 26.9), (89.7, 16.7, 105.7, 30.7), (91.3, -61.4, 97.4, -47), (97.4, -61.4, 105, -56), (98.1, -61.4, 109, -49.5)]
SPLIT = [(48.3, -9.8, 48.3, 3.6), (48.3, -9.8, 72.8, -9.8), (72.8, -9.8, 72.8, 3.6), (96.3, -9.8, 96.3, 3.6), (96.3, -9.8, 121, -9.8), (48.3, -47, 48.3, -34), (48.3, -34, 72.8, -34), (72.8, -47, 72.8, -34), (96.3, -47, 96.3, -34), (96.3, -34, 121, -34),
         (88.9, 30.7, 105.7, 30.7), (97.75, -56, 97.75, -49.5)]
DOORS = [(48.3, -4.3), (48.3, -38.2), (72.8, -.8), (72.8, -40), (96.3, -4.5), (96.3, -38.3)]   # 잠긴 방 네 곳의 문
GATES = [(-1, -10.2, 35.2, 2.2), (-1, -46.3, 35.2, -34.3)]                                     # 서문과 동문의 터널
BLOCK = (-1, -34.3, 34, -10.2)                                                                 # 두 터널 사이의 방들. 안쪽 도면이 없다
# 계단: (s0, t0, 높이, s1, t1, 높이, 너비, 꼴, 이어지는 층)
CLIMB = [(10, -1.6, STORE, 28.3, -1.6, GATE, 2.4, "s", "gate"), (10, -42.5, STORE, 28.3, -42.5, GATE, 2.4, "s", "gate"), (121, -23.9, STORE, 142, -23.9, -15.5, 24.4, "r", ""),
         (105.7, 28.95, STORE, 115, 28.95, -9.1, 3.4, "s", ""), (116.9, 27.2, -9.1, 116.9, 20.6, -6.4, 3.6, "s", "up"),
         (109, -51.3, STORE, 113.3, -51.3, -9.9, 3.4, "s", ""), (115.1, -52.9, -9.9, 115.1, -61.2, -5.6, 3.5, "s", "up")]
REST = [((115, 27.2, 118.8, 30.7), -9.1), ((113.3, -53, 116.9, -49.5), -9.9), ((142, -36.2, 158, -11.7), -15.5)]


def W(u, v):
    a, b = (np.asarray(u, float) - TX) / S, (np.asarray(v, float) - TY) / S
    return C * a + N * b, -N * a + C * b


def world(g):
    return shapely.transform(g, lambda q: np.stack(W(q[:, 0], q[:, 1]), 1))


def quad(x0, y0, x1, y1, w, a=0., b=1.):
    """길쭉한 네모. a, b 는 잘라 낼 구간(0~1)"""
    return LineString([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)]).buffer(w / 2, cap_style="flat")


def read(path):
    """도면 그림 -> 바닥, 밝은 바닥(아래층으로 트인 자리), 물건"""
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
    hi, lo = a.max(2), a.min(2)
    gray = hi - lo < 10
    floor = ~ndimage.binary_opening(hi < 64, structure=np.ones((6, 6)))
    return floor, gray & (abs(hi - 172) <= 12), gray & (hi >= 92) & (hi <= 114)


def trace(mask, simplify=1.6, hole=150, small=300):
    """켜진 점들 -> 도형(그림 좌표)"""
    from skimage import measure
    out = Polygon()
    for c in measure.find_contours(np.pad(mask, 1).astype(np.uint8), .5):
        if len(c) > 8:
            p = Polygon(np.stack([c[:, 1] - .5, c[:, 0] - .5], 1))
            out = out.symmetric_difference(p if p.is_valid else p.buffer(0))
    g = polygons(shapely.make_valid(polygons(out).simplify(simplify)))
    return polygons(unary_union([Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > hole]) for p in g.geoms if p.area > small]))


def biggest(mask, n=12000):
    lab, k = ndimage.label(mask)
    return np.isin(lab, 1 + np.flatnonzero(ndimage.sum(mask, lab, np.arange(1, k + 1)) > n))


def site(s, t):
    """창고 벙커의 (s, t) -> 월드"""
    return ORG[0] + AXS[0] * s + AXT[0] * t, ORG[1] + AXS[1] * s + AXT[1] * t


def area(s0, t0, s1, t1):
    return Polygon([site(s0, t0), site(s1, t0), site(s1, t1), site(s0, t1)])


class Zone:
    """높이가 하나인 바닥. lv 층, k 바닥 번호, t 계단이나 비탈의 토막, h 이 높이까지 트인 방"""
    def __init__(self, g, y, lv=-1, k=0, t=0, h=0):
        self.g, self.y, self.lv, self.k, self.t, self.h = polygons(g), y, lv, k, t, h


class Tunnel:
    def __init__(self, svgdir):
        plan = os.path.join(os.environ.get("RE3MR_PLANS") or os.path.join(svgdir, "../re3mr/pages"), PLAN)
        floor, light, obj = read(plan)
        x0, y0, x1, y1 = APART
        low = np.zeros_like(floor)
        low[y0:y1, x0:x1] = floor[y0:y1, x0:x1]
        for a, b, c, d in HIDE:
            floor[b:d, a:c] = False
        floor = biggest(floor)
        self.zones, self.flights, self.slopes, self.links, self.report = [], [], [], [], []
        main = polygons(unary_union([trace(floor)] + [box(*q) for q in ADD]))
        down = polygons(unary_union([p for p in trace(biggest(low)).geoms if any(p.contains(Point(q[:2])) for q in SEED2)]))
        hall = Polygon(HALL)
        gap = polygons(trace(light & floor, simplify=1.2).intersection(hall.buffer(8)).buffer(2.5).buffer(-1))           # 펌프실 위층 바닥에서 아래층으로 트인 자리
        cx, cy, R, r0, a0, turn, lo, hi = SHAFT
        disc = Point(cx, cy).buffer(R + 1, 32)
        put = [self.way(*w) for w in WAYS] + [self.flat(*f) for f in FLAT] + [disc, gap] + [LineString([q[:2], q[2:4]]).buffer(1.5, cap_style="flat") for q in CUT]
        self.split(main.difference(unary_union(put)), SEED, -1)
        self.zones.append(Zone(world(disc.intersection(main)), lo, h=hi - lo + 4))
        # 아래층: 펌프실 바닥 전체와, 따로 그려진 D-2 쪽
        shift = lambda g: shapely.affinity.translate(g, *WARP)
        put = [self.way(*w, lv=-2, move=WARP) for w in WAYS2]
        self.zones.append(Zone(world(hall.buffer(-5, join_style="mitre")), -18.5, -2))
        self.split(down.difference(unary_union([shapely.affinity.translate(g, -WARP[0], -WARP[1]) for g in put])), SEED2, -2, WARP)
        self.spiral(cx, cy, R, r0, a0, turn, lo, hi)
        self.store()
        self.gap, self.disc = world(gap), world(disc)
        self.objs = self.things(obj & floor, -1, (0, 0)) + self.things(obj & low, -2, WARP)
        self.locks = [Point(*W(*q)) for q in LOCK] + [Point(*site(*q)) for q in DOORS]
        self.fence()

    def way(self, name, u0, v0, ya, u1, v1, yb, w, kind, to="", lv=-1, move=(0, 0)):
        """계단이나 비탈 하나: 토막마다 높이가 다른 바닥으로 나누고, 그릴 선을 적어 둔다. 잘라 낼 자리를 돌려준다"""
        u0, u1, v0, v1 = u0 + move[0], u1 + move[0], v0 + move[1], v1 + move[1]
        self.steps(lambda a, b, pad: world(quad(u0, v0, u1, v1, w + pad, a, b)), (*map(float, W(u0, v0)), *map(float, W(u1, v1))), ya, yb, w / S, kind, to, lv)
        return quad(u0, v0, u1, v1, w + (0 if to == "up" else 8))

    def steps(self, cut, line, ya, yb, w, kind, to, lv):
        n = max(1, math.ceil(abs(yb - ya) / .5))
        parts = [(Zone(cut(i / n, (i + 1) / n, 4 / S), round(ya + (yb - ya) * (i + .5) / n, 2), lv, t=1)) for i in range(n)]
        self.zones += parts
        x0, z0, x1, z1 = line
        rail = 0 if abs(yb - ya) < .8 else 1 if kind == "s" else TALL                                                   # 계단은 난간, 비탈은 벽이 기울기를 따라간다
        rec = [round(v, 2) for v in (x0, ya, z0, x1, yb, z1, w + .1, rail)]
        (self.flights if kind == "s" else self.slopes).append((lv, rec))
        if to == "down":
            self.flights.append((-2, rec))
        if to:
            m = max(2, round(n * .35))                                                                                  # 이어지는 층으로 넘어가는 칸: 위나 아래 끝의 몇 토막
            self.links.append((unary_union([z.g for z in parts[-m:]]), {"up": (0, -1), "gate": (0, -1), "down": (-1, -2)}[to], rec))

    def flat(self, pts, y, lv=-1, k=0):
        g = Polygon(pts)
        self.zones.append(Zone(world(g), y, lv, k))
        return g.buffer(2, join_style="mitre")

    def split(self, g, seeds, lv, move=(0, 0)):
        """계단으로 나뉜 조각마다 씨앗의 높이를 준다"""
        for p in polygons(g).geoms:
            if p.area < 300 or p.buffer(-4).is_empty:
                continue
            S0 = [q for q in seeds if p.contains(Point(q[:2]))]
            if len({q[2] for q in S0}) != 1:
                raise ValueError(f"높이가 하나로 정해지지 않는 구역 {[round(v) for v in p.bounds]}: {S0}")
            self.zones.append(Zone(world(shapely.affinity.translate(p, *move)), S0[0][2], lv, S0[0][3] if len(S0[0]) > 3 else 0))

    def spiral(self, cx, cy, R, r0, a0, turn, lo, hi):
        """돔 밑 원통의 나선 계단: 디딤판마다 부채꼴 하나"""
        n = round((hi - lo) / .3)
        self.treads = []
        at = lambda r, a: (cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))
        for i in range(n):
            a, b = a0 + turn * i / n, a0 + turn * (i + 1) / n
            self.treads.append((world(Polygon([at(r0, a), at(R, a), at(R, b), at(r0, b)])), round(lo + (hi - lo) * (i + 1) / n - .22, 2)))
        end = a0 + turn
        self.treads.append((world(Polygon([at(r0, end + q) for q in range(0, -56, -11)] + [at(R + 3, end + q) for q in range(-55, 1, 11)])), hi - .22))

    def store(self):
        """창고 벙커: 저장고는 -1, 언덕 속 터널은 1"""
        cut = []
        for s0, t0, ya, s1, t1, yb, w, kind, to in CLIMB:
            line = lambda a, b, pad, q=(s0, t0, s1, t1), w=w: shapely.transform(quad(*q, w + pad, a, b), lambda p: np.stack(site(p[:, 0], p[:, 1]), 1))
            self.steps(line, (*site(s0, t0), *site(s1, t1)), ya, yb, w, kind, to, -1)
            cut.append(line(0, 1, .1))
        for r, y in REST:
            self.zones.append(Zone(area(*r), y))
            cut.append(area(*r))
        thin = unary_union([LineString([site(a, b), site(c, d)]).buffer(.16, cap_style="square") for a, b, c, d in SPLIT])
        thin = thin.difference(unary_union([area(s - .5, t - .75, s + .5, t + .75) for s, t in DOORS]))
        for p in polygons(unary_union([area(*q) for q in STORES]).difference(unary_union(cut + [thin]))).geoms:
            if p.area > 1:
                self.zones.append(Zone(p, STORE))
        holes = unary_union([c for c, q in zip(cut, CLIMB) if q[8] == "gate"])
        for q in GATES:
            self.zones.append(Zone(area(*q).difference(holes), GATE, 1))
        self.zones.append(Zone(area(*BLOCK), GATE, 1, 7))

    def things(self, mask, lv, move):
        """그림에서 더 진하게 칠한 물건: 책상, 침대, 상자, 기계"""
        out = []
        Z = [z for z in self.zones if z.lv == lv and not z.t]
        for p in trace(ndimage.binary_opening(mask, structure=np.ones((3, 3))), simplify=2.2, hole=1e9, small=260).geoms:
            g = world(shapely.affinity.translate(p, *move))
            z = next((z for z in Z if z.g.contains(g.representative_point())), None)
            if z is not None and z.y != -19.25 and g.area < 60:
                out.append((g, z.y, lv, 1.15 if g.area > 2.5 else .85))
        return out

    def fence(self):
        """바닥을 두른 벽. 높이가 다른 두 구역 사이의 벽은 낮은 쪽 바닥에서 높은 쪽 벽 끝까지. 원통 위쪽 통로는 아래와 겹치지 않게 따로 센다"""
        self.walls, self.solid = [], {}
        shaft = self.disc.buffer(WALL + .05)
        thin = unary_union([world(LineString([q[:2], q[2:4]]).buffer(2.5, cap_style="flat")) for q in CUT if q[4]])
        doors = unary_union([area(34.5, t0, 36, t1) for _, t0, _, t1 in GATES])                                         # 밖으로 트인 문
        for lv, high in ((1, False), (-1, False), (-1, True), (-2, False)):
            Z = [z for z in self.zones if z.lv == lv and (z.y > 5) == high and not (high and z.h)]
            body = unary_union([z.g for z in Z] + ([self.gap] if lv == -1 else [])).buffer(.1, join_style="mitre").buffer(-.08, join_style="mitre").difference(thin)
            rim = body.buffer(WALL, join_style="mitre").difference(body)
            rim = rim.difference(doors) if lv == 1 else rim.difference(shaft) if high else rim
            self.solid[lv] = unary_union([self.solid.get(lv, Polygon()), body])
            done = []
            for z in Z:                                                                                                 # 계단 옆은 비워 둔다. 난간을 따로 그린다
                if z.t:
                    continue
                lo = hi = z.y
                p, fresh = polygons(rim.intersection(z.g.buffer(WALL + .03, join_style="mitre"))), []
                for q in done:
                    both = polygons(q[0].intersection(p)) if q[0].intersects(p) else None
                    if both is not None and both.area > .02:
                        q[0], p = polygons(q[0].difference(both)), polygons(p.difference(both))
                        fresh.append([both, min(q[1], lo), max(q[2], hi)])
                done += fresh + [[p, lo, hi]]
            self.walls += [(p, lo, hi + TALL, lv) for g, lo, hi in done for p in g.geoms if p.area > .03]

    def holds(self, P):
        """게임 안의 점 (X, Z, y) 가운데 이 지하에 있는 것"""
        out = np.zeros(len(P), bool)
        for z in self.zones:
            g = z.g.buffer(.5, join_style="mitre")
            a, b, c, d = g.bounds
            m = (P[:, 0] > a) & (P[:, 0] < c) & (P[:, 1] > b) & (P[:, 1] < d) & (P[:, 2] > z.y - .8) & (P[:, 2] < z.y + max(2.6, z.h))
            out[m] |= shapely.contains_xy(g, P[m, 0], P[m, 1])
        return out

    def pins(self):
        """언덕 속 터널의 두 문이 있는 건물 자리의 땅. 건물 위층의 점에 끌려 올라가지 않게 잡아 준다 (게임 x, z, y)"""
        return [(-site(31, t)[0], site(31, t)[1], GATE) for t in (-52, -40, -31, -22, -13, -4, 5)]

    def door(self, at):
        """잠긴 문: 그 둘레에서 벽과 벽 사이가 가장 좁은 곳"""
        Z = unary_union([z.g for z in self.zones if z.lv == -1 and not z.h and z.g.distance(at) < 3]).buffer(.03)
        best = None
        for dx in np.arange(-.9, .91, .15):
            for dz in np.arange(-.9, .91, .15):
                c = Point(at.x + dx, at.y + dz)
                if not Z.contains(c):
                    continue
                for a in np.radians(np.arange(0, 180, 7.5) + math.degrees(ROT)):
                    ray = LineString([(c.x - 3 * math.cos(a), c.y - 3 * math.sin(a)), (c.x + 3 * math.cos(a), c.y + 3 * math.sin(a))]).intersection(Z)
                    ln = next((q for q in getattr(ray, "geoms", [ray]) if q.distance(c) < .01), None)
                    if ln is not None and .5 < ln.length < 2.6 and (best is None or ln.length + .1 * c.distance(at) < best[0]):
                        best = (ln.length + .1 * c.distance(at), ln)
        return best and best[1].buffer(.14, cap_style="flat")

    def floors(self, rings10):
        out = []
        cut = lambda g: [r for r in (rings10(p) for p in polygons(g).geoms if p.area > .03) if r]
        for lv, ko, s, y in ((-2, "지하 2층", "지하2", -18.5), (-1, "지하 1층", "지하1", -12), (1, "창고 벙커 입구", "입구", GATE)):
            J = dict(level=lv, ko=ko, s=s, y=y, dy=0, deep=1, stairs=[])
            J["rooms"] = [dict(r=r, y=z.y, k=z.k, **({"t": 1} if z.t else {}), **({"h": round(z.h, 1)} if z.h else {})) for z in self.zones if z.lv == lv for r in cut(z.g)]
            J["walls"] = [dict(r=r, y=round(a, 2), t=round(b, 2)) for p, a, b, l in self.walls if l == lv for r in cut(p)]
            J["objs"] = [dict(r=r, y=y0, h=h) for g, y0, l, h in self.objs if l == lv for r in cut(g)]
            J["flights"] = [q for l, q in self.flights if l == lv]
            J["slopes"] = [q for l, q in self.slopes if l == lv]
            if lv == -1:
                at = lambda g: next((z.y for z in self.zones if z.lv == -1 and not z.t and not z.h and z.g.distance(g) < .01), STORE)
                J["doors"] = [dict(r=r, y=at(g), k=1) for g in filter(None, map(self.door, self.locks)) for r in cut(g)]
                hall = [z for z in self.zones if z.lv == -1 and not z.t and z.g.distance(self.gap) < .2]
                rail = max(self.gap.geoms, key=lambda p: p.area).buffer(.14, join_style="mitre").difference(self.gap).difference(unary_union([z.g for z in self.zones if z.lv == -1 and z.t]).buffer(.25))
                J["low"] = [dict(r=r, y=z.y) for z in hall for r in cut(rail.intersection(z.g))]
                lo, hi = SHAFT[6:]
                ring = self.disc.buffer(WALL).difference(self.disc)
                top = unary_union([z.g for z in self.zones if z.y > 5]).buffer(.1)
                J["glass"] = [dict(r=r, y=a, t=b) for g, a, b in ((ring, lo + TALL, hi), (ring.difference(top), hi, hi + TALL), (ring, hi + TALL, hi + 4.5)) for r in cut(g)]
                J["marks"] = [dict(r=r, y=y0, h=.22) for g, y0 in self.treads for r in cut(g)]
                J["pits"] = [dict(r=r, y=-20.95) for z in self.zones if z.k == PLANK for r in cut(z.g)]                # 널빤지 밑
            out.append(J)
        return out

    def nav(self, ground, x0, z0, r):
        """걷기 격자 세 장: 지상, 지하 1층, 지하 2층"""
        h, w = ground.shape
        G = np.zeros((3, h, w), np.uint8)
        G[0] = ground

        def cells(g):
            a, b, c, d = g.bounds
            i0, j0, i1, j1 = max(0, int((a - x0) / r)), max(0, int((b - z0) / r)), min(w, int((c - x0) / r) + 1), min(h, int((d - z0) / r) + 1)
            X, Z = np.meshgrid(x0 + (np.arange(i0, i1) + .5) * r, z0 + (np.arange(j0, j1) + .5) * r)
            return slice(j0, j1), slice(i0, i1), shapely.contains_xy(g, X.ravel(), Z.ravel()).reshape(X.shape)

        def paint(k, g, v):
            j, i, m = cells(g)
            G[k][j, i] = np.where(m, v, G[k][j, i])
        for lv, k in ((-1, 1), (-2, 2), (1, 0)):
            Z = sorted((z for z in self.zones if z.lv == lv), key=lambda z: (z.t, -z.g.area))                             # 계단을 맨 나중에 칠한다
            paint(k, self.solid[lv].buffer(.6, join_style="mitre"), 42)
            H, A = np.full((h, w), np.nan), np.zeros((h, w))
            for z in Z:
                g = z.g.buffer(.1, join_style="mitre")
                paint(k, g, 6 if z.k == 7 else 5)
                j, i, m = cells(g)
                H[j, i] = np.where(m, np.nan if z.h else z.y, H[j, i])
                A[j, i] = np.where(m, 1e9 if z.t else z.g.area, A[j, i])
            for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):                                                            # 단이 지는 자리는 막는다
                a, b = (slice(0, h - dj), slice(max(0, -di), w - max(0, di))), (slice(dj, h), slice(max(0, di), w + min(0, di)))
                jump = abs(np.nan_to_num(H[a] - H[b])) > np.where((A[a] > 1e8) | (A[b] > 1e8), 1.45, .9)
                big = A[a] >= A[b]
                v = np.where(np.fmin(H[a], H[b]) < -20.5, 20, 42)                                                       # 널빤지 홀의 바닥은 넘어 오르내릴 수 있다
                G[k][a] = np.where(jump & big & (A[a] < 1e9), v, G[k][a])
                G[k][b] = np.where(jump & ~big & (A[b] < 1e9), v, G[k][b])
            for g, y, l, _ in self.objs:
                if l == lv and g.area > 1:
                    paint(k, g.buffer(-.15), 20)
        for _, t0, _, t1 in GATES:
            paint(0, area(33, t0 + .5, 38, t1 - .5), 5)
        free = (ground > 0) & (ground < 20)
        for g, (up, lv), rec in self.links:
            k = -lv
            paint(k, g, 7)
            paint(k - 1, g, 7)
            if up == 0 and not any(area(*q).intersects(g) for q in GATES):                                              # 건물 안 계단: 가장 가까운 바깥까지 길을 터 준다
                j, i = np.nonzero(free)
                c = g.centroid
                d = np.hypot(x0 + (i + .5) * r - c.x, z0 + (j + .5) * r - c.y)
                q = int(np.argmin(d))
                lane = LineString([(c.x, c.y), (x0 + (i[q] + .5) * r, z0 + (j[q] + .5) * r)]).buffer(.8)
                jj, ii, m = cells(lane)
                G[0][jj, ii] = np.where(m & (G[0][jj, ii] >= 20), 5, G[0][jj, ii])
                self.report.append(f"({c.x:.0f},{c.y:.0f}) {d[q]:.1f}m")
        print("   지상으로 나가는 계단에서 건물 밖까지:", " ".join(self.report), flush=True)
        return G
