"""선로의 끝: 산 밑 연구 시설과 그 아래 차량기지를 잰 숫자로 세운다.

연구 구역은 게임 안 벽에 걸린 안내판 도면(NODE-3)에서 벽과 문의 자리를 재어 옮겼다. 도면 10.6칸이 1 m 이고, 게임 자료의
좌표 16곳이 모두 그 방 안에 들어간다(어긋남 1 m 안팎). 차량기지는 게임 안 물건 '배수로 지도'에 그려진 약도를 좌표 50여 곳에
맞춰 옮긴 것이라 몇 m 어긋날 수 있다. 나머지 층은 도면이 없어, 게임 자료의 좌표가 놓인 넓이와 계단만 둔다.
"""
import io
import math

import numpy as np
import shapely
from PIL import Image
from shapely.geometry import LineString, MultiPoint, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

import build as B
from svgmap import polygons

GREY, UNKNOWN, T, Y, P, R, O, G, A = 0, 7, 8, 9, 10, 11, 12, 13, 14          # 바닥 색: 통로, 도면 없음, 보안, 생활, 기술, 연구, 창고, 공용, 사무
TOP = 5.35                                                                    # 연구 구역 바닥 높이
HALF, TALL = .13, 2.6                                                         # 벽 두께의 반, 벽 높이


def plan(u, v):
    """안내판 도면의 칸 -> 월드"""
    return (u - 1121) / 10.6, (v - 401) / 10.6


def mk(g):
    return polygons(shapely.make_valid(g)) if g is not None and not g.is_empty else MultiPolygon()


def rects(*a):
    """u0 v0 u1 v1 네모들"""
    return unary_union([box(*plan(*a[i:i + 2]), *plan(*a[i + 2:i + 4])) for i in range(0, len(a), 4)])


def shape(*a):
    """꼭짓점을 차례로"""
    return Polygon([plan(*a[i:i + 2]) for i in range(0, len(a), 2)])


def spot(x0, x1, z0, z1):
    """게임 좌표 네모 -> 월드"""
    return box(-max(x0, x1), min(z0, z1), -min(x0, x1), max(z0, z1))


def path(*a):
    """게임 좌표 x z 꼭짓점 -> 월드 도형"""
    return Polygon([(-a[i], a[i + 1]) for i in range(0, len(a), 2)])


LOW = 2.55          # 서쪽 통로
MID = 3.35          # 큰 방으로 가는 통로
HALL = .9           # 큰 방 바닥
# 연구 구역의 방: 색, 바닥 높이, 모양
ROOMS = [
    (GREY, LOW, rects(414, 141, 457, 651)), (GREY, LOW, rects(394, 212, 414, 254, 394, 455, 414, 495)),
    (GREY, LOW, rects(303, 205, 394, 258)), (GREY, LOW, rects(303, 447, 394, 500)),
    (GREY, MID, rects(457, 212, 800, 255, 800, 212, 846, 315)), (GREY, 2.6, rects(800, 315, 846, 408)), (GREY, 2.1, rects(780, 408, 847, 492)),
    (GREY, HALL, rects(847, 184, 987, 306)), (GREY, 2.1, rects(847, 328, 987, 494)),
    (GREY, 2.1, rects(988, 402, 1033, 432)), (GREY, TOP, rects(988, 301, 1033, 332, 1033, 306, 1045, 328)),
    (GREY, TOP, rects(1045, 195, 1141, 240)), (GREY, TOP, rects(1045, 240, 1087, 361)), (GREY, TOP, rects(1045, 361, 1087, 427, 1087, 388, 1147, 428)),
    (GREY, TOP, rects(1045, 427, 1087, 493)), (GREY, TOP, rects(1045, 493, 1087, 662, 986, 551, 1045, 596)), (GREY, TOP, rects(998, 597, 1044, 662)),
    (GREY, TOP, rects(998, 662, 1044, 695)), (GREY, TOP, rects(1088, 615, 1135, 662)), (GREY, TOP, rects(1087, 512, 1293, 558)),
    (GREY, TOP, rects(1135, 558, 1283, 590, 1135, 590, 1255, 690)), (GREY, TOP, rects(1293, 467, 1388, 558)),
    (GREY, 5.75, shape(1388, 475, 1421, 475, 1553, 413, 1597, 413, 1597, 458, 1563, 458, 1435, 518, 1388, 518)), (GREY, 6.15, rects(1597, 406, 1645, 462)), (GREY, 6.15, rects(1645, 406, 1706, 462)),
    (T, TOP, shape(752, 463, 781, 463, 781, 493, 846, 493, 846, 551, 752, 551)), (T, TOP, rects(846, 494, 985, 551, 985, 494, 1023, 551).union(shape(985, 447, 1045, 447, 1045, 525, 1023, 551, 985, 551))),
    (T, TOP, rects(933, 551, 985, 595)), (T, TOP, rects(846, 551, 933, 595)), (T, TOP, rects(801, 551, 846, 595)),
    (Y, TOP, rects(627, 466, 751, 553)), (Y, TOP, rects(692, 553, 751, 702)), (Y, TOP, rects(606, 553, 692, 702)), (Y, TOP, rects(606, 702, 751, 804, 580, 702, 606, 744)),
    (G, TOP, rects(752, 553, 800, 703)), (G, TOP, rects(752, 703, 800, 798)), (G, TOP, rects(800, 672, 846, 703)), (GREY, TOP, rects(800, 703, 844, 796)), (G, TOP, rects(846, 597, 888, 797)),
    (G, 4.55, rects(888, 697, 1042, 797)), (G, TOP, rects(1043, 664, 1087, 797)), (G, TOP, rects(752, 797, 1196, 841, 752, 841, 800, 932, 1043, 841, 1087, 932, 752, 932, 1087, 979)), (G, TOP, rects(800, 841, 1043, 932)),
    (A, TOP, rects(888, 597, 997, 696)), (A, TOP, rects(1088, 842, 1379, 980).difference(rects(1138, 887, 1278, 996, 1315, 842, 1379, 920))), (A, TOP, rects(1138, 887, 1278, 996)),
    (A, TOP, rects(1315, 842, 1379, 880)), (A, TOP, rects(1315, 880, 1379, 920)), (A, TOP, rects(1379, 902, 1472, 990)), (A, TOP, rects(1379, 990, 1455, 1021)), (GREY, TOP, rects(1316, 980, 1380, 1063)),
    (O, TOP, shape(1088, 663, 1133, 663, 1133, 690, 1172, 690, 1172, 796, 1088, 796)), (O, TOP, rects(1172, 690, 1252, 796)),
    (O, TOP, shape(1252, 687, 1393, 687, 1393, 796, 1466, 796, 1466, 839, 1197, 839, 1197, 797, 1252, 797)), (O, TOP, rects(1393, 687, 1502, 796)), (O, TOP, rects(1285, 559, 1360, 592, 1257, 592, 1390, 687)),
    (P, TOP, rects(606, 805, 751, 981)), (P, TOP, rects(582, 981, 643, 1060)), (P, TOP, rects(643, 981, 752, 1044)), (P, TOP, rects(632, 1044, 752, 1086, 752, 980, 808, 1090).difference(rects(582, 981, 643, 1060))),
    (P, TOP, rects(808, 980, 850, 1090)), (P, TOP, rects(752, 1090, 850, 1166)), (GREY, TOP, rects(853, 980, 905, 1076)),
    (R, TOP, rects(918, 980, 988, 1095)), (R, TOP, rects(918, 1095, 988, 1214)), (R, TOP, rects(918, 1214, 1017, 1262)), (R, TOP, rects(918, 1262, 967, 1346)), (R, TOP, rects(967, 1262, 1017, 1346)),
    (R, TOP, shape(988, 1018, 1022, 1018, 1022, 1033, 1092, 1033, 1092, 1078, 988, 1078)), (R, TOP, rects(1082, 980, 1136, 1033)), (R, TOP, rects(1278, 980, 1313, 1033)),
    (R, TOP, rects(988, 1078, 1095, 1120, 1092, 1033, 1318, 1120)), (R, TOP, rects(1318, 1064, 1376, 1122)),
    (R, TOP, rects(988, 1120, 1048, 1213)), (R, TOP, rects(1048, 1120, 1118, 1213)), (R, TOP, rects(1118, 1120, 1298, 1213)), (R, TOP, rects(1298, 1122, 1378, 1213)), (R, TOP, rects(1378, 1157, 1436, 1213)),
    (R, TOP, rects(1436, 1077, 1517, 1213)), (R, TOP, rects(1404, 1077, 1436, 1157)), (R, TOP, rects(1517, 1077, 1551, 1213)), (R, TOP, rects(1458, 988, 1607, 1077)),
]
# 문: u v 벽의 방향(h 가로 벽, v 세로 벽) 너비 종류(0 문, 1 잠긴 문, 2 트인 곳)
DOORS = [
    (433, 141, "h", 16, 0), (394, 233, "v", 36, 2), (414, 233, "v", 36, 2), (394, 475, "v", 34, 2), (414, 475, "v", 34, 2), (457, 233, "v", 38, 2), (457, 283, "v", 14, 1),
    (608, 212, "h", 14, 0), (668, 212, "h", 14, 0), (826, 212, "h", 14, 1), (823, 315, "h", 16, 0), (823, 408, "h", 16, 0), (847, 482, "v", 16, 0), (912, 184, "h", 18, 1), (979, 184, "h", 12, 1),
    (987, 418, "v", 24, 2), (1033, 317, "v", 20, 2), (1045, 317, "v", 20, 2), (1062, 195, "h", 14, 0), (1115, 195, "h", 14, 0), (1066, 240, "h", 38, 2), (1066, 361, "h", 16, 0), (1066, 427, "h", 16, 0), (1066, 493, "h", 16, 0),
    (1045, 487, "v", 14, 0), (1044, 628, "v", 16, 0), (1044, 682, "v", 13, 0), (1088, 654, "v", 14, 0), (1087, 535, "v", 38, 2), (1066, 663, "h", 18, 0), (1155, 558, "h", 14, 0), (1230, 558, "h", 14, 0), (1293, 535, "v", 20, 0),
    (1388, 502, "v", 24, 0), (1322, 558, "h", 16, 0), (1597, 435, "v", 36, 2), (1645, 434, "v", 18, 0),
    (846, 538, "v", 16, 0), (776, 552, "h", 16, 0), (824, 551, "h", 14, 0), (866, 551, "h", 14, 0), (985, 585, "v", 12, 0), (933, 585, "v", 12, 0), (866, 596, "h", 14, 0),
    (655, 553, "h", 14, 0), (718, 553, "h", 14, 0), (751, 644, "v", 14, 0), (692, 694, "v", 12, 0), (751, 771, "v", 14, 0), (751, 909, "v", 14, 0), (660, 981, "h", 14, 0), (682, 1044, "h", 14, 0), (643, 1053, "v", 12, 0),
    (752, 1065, "v", 36, 2), (776, 980, "h", 14, 0), (808, 1049, "v", 13, 0), (776, 1090, "h", 14, 0), (800, 1166, "h", 14, 0),
    (776, 703, "h", 16, 0), (800, 688, "v", 24, 2), (846, 688, "v", 24, 2), (818, 703, "h", 14, 0), (888, 664, "v", 14, 0), (888, 752, "v", 34, 2), (866, 797, "h", 16, 0), (776, 797, "h", 44, 2), (1042, 757, "v", 34, 2), (1066, 797, "h", 16, 0),
    (886, 841, "h", 70, 2), (943, 932, "h", 74, 2), (1088, 697, "v", 14, 1), (1088, 925, "v", 14, 0), (1196, 818, "v", 16, 0), (1184, 797, "h", 13, 0), (874, 980, "h", 14, 0), (946, 980, "h", 14, 0),
    (1204, 887, "h", 14, 0), (1315, 874, "v", 11, 0), (1315, 912, "v", 11, 0), (1379, 957, "v", 14, 0), (1394, 990, "h", 13, 0), (1107, 980, "h", 14, 0), (1295, 980, "h", 14, 0), (1107, 1033, "h", 14, 0), (1295, 1033, "h", 14, 0), (1341, 1063, "h", 14, 0),
    (1230, 690, "h", 14, 0), (1252, 735, "v", 14, 0), (1393, 757, "v", 14, 0), (1322, 687, "h", 30, 2), (1466, 816, "v", 14, 1),
    (952, 1095, "h", 14, 0), (988, 1108, "v", 14, 0), (949, 1214, "h", 14, 0), (942, 1262, "h", 13, 0), (991, 1262, "h", 13, 0), (1040, 1078, "h", 14, 0), (1318, 1109, "v", 14, 0), (1341, 1122, "h", 14, 0), (1078, 1120, "h", 14, 0),
    (1048, 1197, "v", 13, 0), (1118, 1197, "v", 13, 0), (1298, 1197, "v", 13, 0), (1378, 1197, "v", 13, 0), (1436, 1197, "v", 13, 0), (1436, 1106, "v", 12, 0), (1490, 1077, "h", 14, 0), (1532, 1077, "h", 14, 0), (1533, 1213, "h", 14, 0), (1517, 1197, "v", 13, 0),
]
# 놓인 것: 네모와 높이
THINGS = [(rects(888, 384, 944, 437), 2.3), (rects(676, 484, 692, 530), 2.0), (rects(1318, 790, 1327, 797), 2.6), (rects(622, 888, 632, 908), 2.6), (rects(668, 888, 678, 908), 2.6), (rects(714, 888, 724, 908), 2.6)]
# 한 층 안의 계단: 네모, 낮은 쪽 높이, 높은 쪽 높이, 오르는 쪽(u+ u- v+ v-), 단 수
FLIGHTS = [((988, 332, 1033, 402), 2.1, TOP, "v-", 12), ((891, 306, 930, 328), HALL, 2.1, "v+", 5)]
LEDGE = [(847, 306, 891, 328), (930, 306, 987, 328)]                              # 큰 방 단차 옆의 턱
# 층을 잇는 계단: 도면 네모, 계단참(도면 네모), 잇는 층. 바로 아래 기지의 승강장에 내려선다
SHAFTS = dict(
    west1=((303, 205, 394, 258), (376, 205, 394, 258), (-1, 0, 1)), west2=((303, 447, 394, 500), (376, 447, 394, 500), (-1, 0, 1)),
    east=((1645, 406, 1706, 462), (1645, 406, 1660, 462), (-1, 0, 1)), south=((853, 980, 905, 1076), (853, 980, 905, 1000), (-1, 0, 1)),
    middle=((998, 597, 1044, 662), (1030, 597, 1044, 662), (1, 2, 3, 4)), here=((800, 703, 844, 796), (800, 703, 844, 722), (1, 2)), lab=((1316, 980, 1380, 1063), (1316, 1042, 1380, 1063), (1, 2)))

PLAT, BED, TRUCK, DEEP = -20.95, -22.25, -27.25, -31.5                         # 승강장, 선로, 화물 구역, 물에 잠기는 출구
X0, X1, Z0, Z1 = -72, 88, -51.5, 37.7                                          # 승강장 큰 방
TRACK = [(-27.6, -22.4), (-5.6, -.4), (15.9, 21.1)]


def depot():
    """차량기지: (색, 높이, 도형) 과 문(도형, 종류), 물건"""
    R, D = [], []
    z = Z0
    for a, b in TRACK:
        R += [(GREY, PLAT, spot(X0, X1, z, a)), (6, BED, spot(X0, X1, a, b))]
        z = b
    R.append((GREY, PLAT, spot(X0, X1, z, Z1)))
    for a, b in ((-31.5, -18.5), (-9.5, 3.5), (12, 25)):                       # 위쪽 굴 셋
        R.append((6, BED, spot(X1, 132, a, b)))
    R += [(6, BED, spot(X0, -131.5, -31.5, -19)), (6, BED, spot(X0, -107, -9, 2)), (6, BED, path(-107, -9, -107, 2, -134, -8, -134, -21)), (6, BED, spot(X0, -131.5, 12, 24)),
          (GREY, BED, spot(-134, -191, -38, -7)), (6, BED, spot(-131.5, -134, -31.5, -21)), (GREY, BED, spot(-145, -203, 6.8, 32)), (UNKNOWN, BED, spot(-131.5, -145, 12, 24)), (UNKNOWN, BED, spot(-101, -107, -45, -31.5))]
    R += [(GREY, -20.85, spot(-23.5, 17, -119, Z0)), (UNKNOWN, PLAT, spot(-54, -58, -94, Z0).union(spot(-41, -58, -96, -89)))]
    R += [(UNKNOWN, PLAT, unary_union([spot(32, 46, Z1, 44), spot(42, 46, 44, 57), spot(42, 60, 57, 72), spot(25.3, 42, 57, 63), spot(60, 80.8, 62, 66)])),   # 동쪽 문에서 계단과 시작 자리까지
          (GREY, -21.6, unary_union([spot(97, 102, 25, 62), spot(84.6, 106, 62, 69), spot(80.8, 84.6, 62, 69)])), (GREY, -24.4, spot(79, 86, 69, 105)), (GREY, TRUCK, spot(47, 92.7, 105, 112))]
    n, a, b = 22, Z1, 101                                                      # 화물차 경사로: 승강장 높이에서 화물 구역까지
    for i in range(n):
        q0, q1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        t = min(1, max(0, ((q0 + q1) / 2 - 51) / 44))
        R.append((6, round(PLAT + (TRUCK - PLAT) * t, 2), spot(-5.9, 17.8, q0, q1)))
    R += [(UNKNOWN, TRUCK, spot(-31.6, -8.6, 43, 101)), (GREY, TRUCK, spot(-72.5, 47, 101, 224))]
    R += [(GREY, TRUCK, spot(-77.6, -72.5, 101, 163.5)), (GREY, TRUCK, spot(-122, -72.5, 163.5, 179.7)), (GREY, TRUCK, spot(-113, -102, 179.7, 193)), (GREY, TRUCK, spot(-112, -100.5, 108, 163.5))]
    c = [(-57, 53), (-106, 108)]                                               # 비스듬한 굴: 승강장 쪽에서 화물 구역 쪽으로 내려간다
    dx, dz = c[1][0] - c[0][0], c[1][1] - c[0][1]
    L = math.hypot(dx, dz)
    px, pz = -dz / L * 5, dx / L * 5
    for i in range(12):
        p, q = i / 12, (i + 1) / 12
        e = .0 if i < 11 else .06
        R.append((GREY, round(PLAT + (TRUCK - PLAT) * (i + .5) / 12, 2), path(c[0][0] + dx * p + px, c[0][1] + dz * p + pz, c[0][0] + dx * (q + e) + px, c[0][1] + dz * (q + e) + pz, c[0][0] + dx * (q + e) - px, c[0][1] + dz * (q + e) - pz, c[0][0] + dx * p - px, c[0][1] + dz * p - pz)))
    R.append((UNKNOWN, PLAT, spot(-62, -52, Z1, 52)))
    R.append((GREY, -24, spot(-93.8, -84.3, 24, 112)))
    R.append((UNKNOWN, TRUCK, spot(-127, -122.5, 63, 110).union(spot(-122.5, -112, 105.5, 110))))
    for i in range(8):
        R.append((UNKNOWN, round(TRUCK + (DEEP - TRUCK) * (i + .5) / 8, 2), spot(-127, -122.2, 63 - .82 * i, 63 - .82 * (i + 1))))
    R.append((UNKNOWN, DEEP, spot(-127, -122.2, 53, 56.5)))
    gap = lambda x0, x1, z0, z1, k: D.append((spot(x0, x1, z0, z1), k))
    for a, b in ((-31.5, -18.5), (-9.5, 3.5), (12, 25)):
        gap(X1 - .7, X1 + .7, a + .3, b - .3, 2)
    gap(X0 - .7, X0 + .7, -31.2, -19.3, 2), gap(X0 - .7, X0 + .7, -8.7, 1.7, 2), gap(X0 - .7, X0 + .7, 12.3, 23.7, 2)
    gap(-106.3, -107.7, -8.7, 1.7, 2), gap(-130.8, -134.7, -31.2, -21.3, 2), gap(-133.3, -134.7, -20.7, -8.3, 2), gap(-130.8, -132.2, 12.3, 23.7, 2), gap(-144.3, -145.7, 12.3, 23.7, 2), gap(-101.3, -106.7, -32.2, -30.8, 2)
    gap(-9, 3, Z0 - .7, Z0 + .7, 2), gap(-55.2, -57, Z0 - .7, Z0 + .7, 1)
    gap(43, 45, Z1 - .7, Z1 + .7, 1), gap(80.1, 81.5, 63.2, 64.8, 1), gap(97.3, 101.7, 24.3, 25.7, 2), gap(80, 85.3, 68.3, 69.7, 2), gap(80, 85.3, 104.3, 105.7, 2), gap(46.3, 47.7, 106, 111, 2)
    gap(-5.6, 17.5, Z1 - .7, Z1 + .7, 2), gap(-5.6, 17.5, 100.3, 101.7, 2), gap(-31.3, -8.9, 100.3, 101.7, 2)
    gap(-71.8, -73.2, 102.5, 104.5, 0), gap(-71.8, -73.2, 168, 175, 2), gap(-77.3, -72.8, 162.8, 164.2, 2), gap(-102.3, -112.7, 179, 180.4, 2), gap(-111.7, -100.8, 162.8, 164.2, 2)
    gap(-61.7, -52.3, Z1 - .7, Z1 + .7, 2), gap(-61.7, -52.3, 49.5, 53.5, 2), gap(-93.5, -84.6, 23.3, 24.7, 2), gap(-111.3, -112.7, 105.8, 109.7, 2), gap(-122.8, -126.7, 62.3, 63.7, 2), gap(-122.5, -126.7, 55.8, 57.2, 2)
    return R, D


def rails():
    """선로: 레일 두 줄과 침목"""
    out = []
    runs = [(132, -134, -25), (132, -107, -3), (132, -145, 18.5)]
    for a, b, c in runs:
        out += [(spot(b, a, c + s - .08, c + s + .08), BED + .12, .18) for s in (-.76, .76)]
        out += [(spot(x, x + .3, c - 1.3, c + 1.3), BED + .1, .08) for x in np.arange(b + 1, a - 1, 3)]
    return out


def steps(q, y0, y1, way, n):
    """계단을 단마다 잘라 높이를 준다"""
    u0, v0, u1, v1 = q
    for i in range(n):
        a, b = i / n, (i + 1) / n
        y = y0 + (y1 - y0) * (i + .5) / n
        if way[0] == "v":
            s, e = (v0 + (v1 - v0) * a, v0 + (v1 - v0) * b) if way[1] == "+" else (v1 - (v1 - v0) * b, v1 - (v1 - v0) * a)
            yield round(y, 2), rects(u0, s, u1, e)
        else:
            s, e = (u0 + (u1 - u0) * a, u0 + (u1 - u0) * b) if way[1] == "+" else (u1 - (u1 - u0) * b, u1 - (u1 - u0) * a)
            yield round(y, 2), rects(s, v0, e, v1)


def door(u, v, way, wide, kind):
    """벽에 낼 구멍과 문틀"""
    a, b = wide / 2, 6.5
    cut = rects(u - a, v - b, u + a, v + b) if way == "h" else rects(u - b, v - a, u + b, v + a)
    leaf = rects(u - a, v - 1.6, u + a, v + 1.6) if way == "h" else rects(u - 1.6, v - a, u + 1.6, v + a)
    return cut, None if kind == 2 else (leaf, kind)


def walls_of(rooms, cut, tol=.05):
    """방 둘레의 벽. 높이가 같은 방끼리 묶고, 계단처럼 이어지는 조각 사이에는 벽을 세우지 않는다"""
    out = []
    for group in rooms:
        whole = unary_union([g.buffer(tol, join_style="mitre") for _, _, g in group]).buffer(-tol, join_style="mitre")
        for _, y, g in group:
            line = g.boundary.intersection(whole.boundary.buffer(.12)) if len(group) > 1 else g.boundary
            w = mk(line.buffer(HALF, cap_style="square", join_style="mitre").difference(cut))
            out += [(p, y) for p in w.geoms if p.area > .03]
    return out


# 짧은 이름. 게임 안에서는 층을 숫자로 부르지 않는다
SHORT = {-1: "기지", 0: "난간", 1: "연구", 2: "생활", 3: "의무", 4: "맨 위"}
# 도면이 없는 층에 무엇이 있는지(안내 글에서 확인한 것만)
NOTE = {0: "물을 빼는 관제실", 2: "식당, 창고", 3: "사무실, 문서 보관실, 약국, 화장장", 4: "나가는 사다리와 삼림으로 가는 굴"}
# 전체를 볼 때 층을 띄우는 높이
APART = {-1: -6, 0: -2, 1: 34, 2: 42, 3: 48, 4: 54}


def build(key, cfg, mj, svgdir, imgdir, outdir):
    import json
    import os
    pts = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "points", key + ".json"), encoding="utf-8"))["spawn"]
    S = np.array(pts, float).reshape(-1, 3) / 100                              # 게임 x y z
    world = lambda lo, hi: [(-x, z) for x, y, z in S if lo <= y < hi]
    shafts = {k: (rects(*a), rects(*b), lv) for k, (a, b, lv) in SHAFTS.items()}
    floors = []

    def add(level, ko, base, rooms, doors, things=(), group=None, marks=()):
        """한 층을 적는다. rooms: (색, 높이, 도형)"""
        holes = unary_union([a.difference(b) for a, b, lv in shafts.values() if level in lv])
        cut = unary_union([c for c, _ in doors]) if doors else Polygon()
        groups = group or [[r] for r in rooms]
        W = walls_of(groups, cut)
        up = {k: unary_union([a.difference(b) for a, b, lv in shafts.values() if level in lv and f(lv)] or [Polygon()]) for k, f in
              dict(both=lambda lv: min(lv) < level < max(lv), up=lambda lv: level == min(lv), down=lambda lv: level == max(lv)).items()}
        near = lambda g: min(rooms, key=lambda r: r[2].distance(g.centroid))[1]
        floors.append(dict(level=level, ko=ko, y=base, rooms=rooms, holes=holes, cut=cut, walls=W, leaf=[d for _, d in doors if d], things=list(things), steps=up, near=near, marks=list(marks)))

    # ── 차량기지
    R0, D0 = depot()
    thin = lambda g: g if min(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) < .1 else g
    seq = lambda a, b, c: [r for r in R0 if r[0] == a and b <= r[1] <= c]
    hall = [r for r in R0 if r[2].within(spot(X0, X1, Z0, Z1).buffer(.1))]
    ramp = [r for r in R0 if r[2].within(spot(-5.9, 17.8, Z1, 101).buffer(.1))]
    slant = R0[R0.index(next(r for r in R0 if r[2].centroid.distance(Point(59, 55.3)) < 4)):][:12]
    deep = [r for r in R0 if r[0] == UNKNOWN and r[2].within(spot(-127, -122.2, 52, 63.1).buffer(.1))]
    rest = [r for r in R0 if not any(r is q for L in (hall, ramp, slant, deep) for q in L)]
    add(-1, "차량기지", PLAT, R0, [(c, None if k == 2 else (c.buffer(-.45, join_style="mitre") if min(c.bounds[2] - c.bounds[0], c.bounds[3] - c.bounds[1]) > 1.2 else c, k)) for c, k in D0], group=[hall, ramp, slant, deep] + [[r] for r in rest], marks=rails())
    # ── 기지 위쪽 통로(도면 없음): 승강장 위 난간과 조종실이 있는 층
    hull = unary_union([spot(-58, 79, -22.4, 16), spot(18, 46, 16, 64), *(a for a, b, lv in shafts.values() if 0 in lv)])
    add(0, "기지 위 난간", -11.15, [(UNKNOWN, -11.15, mk(hull))], [])
    # ── 연구 구역
    F = [(k, y, mk(g)) for k, y, g in ROOMS]
    runs = []
    for q, a, b, way, n in FLIGHTS:
        run = [(GREY, y, g) for y, g in steps(q, a, b, way, n)]
        runs.append(run)
        F += run
    F += [(GREY, 2.1, rects(*q)) for q in LEDGE]
    cuts = [door(*d) for d in DOORS] + [(rects(989, 328, 1032, 336), None), (rects(989, 398, 1032, 406), None), (rects(848, 322, 986, 332), None), (rects(892, 300, 929, 332), None)]
    add(1, "연구 구역", TOP, F, cuts, THINGS, group=[[r] for r in F if not any(r is q for L in runs for q in L)] + runs)
    # ── 그 위의 층들(도면 없음)
    for level, ko, y, lo, hi, more in ((2, "생활 구역", 9.45, 8.5, 14, []), (3, "의무 구역", 17.55, 15, 19, []), (4, "맨 위층", 25.55, 24, 40, [(-9.9, 38.3), (-7.1, 18.3), (-26.8, 2.2), (-5.8, 35.6), (-14, 41)])):
        pin = [Point(p) for p in world(lo, hi) + more]
        g = MultiPoint(pin).convex_hull.buffer(3, join_style="mitre").union(unary_union([a for a, b, lv in shafts.values() if level in lv])).convex_hull.simplify(.6)
        add(level, ko, y, [(UNKNOWN, y, mk(g))], [])

    # ── 적기
    every = unary_union([r[2] for f in floors for r in f["rooms"]])
    x0, z0, x1, z1 = every.bounds
    pad, cell, r = 4, cfg.get("cell", 4), cfg.get("nav", .5)
    x0, z0 = math.floor((x0 - pad) / cell) * cell, math.floor((z0 - pad) / cell) * cell
    nx, nz = math.ceil((x1 + pad - x0) / cell), math.ceil((z1 + pad - z0) / cell)
    nw, nh = int(round(nx * cell / r)), int(round(nz * cell / r))
    nf = lambda x, z: ((x - x0) / r, (z - z0) / r)
    grid = lambda g: B.raster([g], nw, nh, nf, scale=2) > 0
    ring = lambda g, least=.05: [B.rings10(p) for p in B.clean(mk(g), .03).geoms if p.area > least]
    out, navs = [], []
    for f in floors:
        rooms = [dict(r=q, y=y, k=k) for k, y, g in f["rooms"] for q in ring(g.difference(f["holes"]), .2)]
        empty = all(k == UNKNOWN for k, _, _ in f["rooms"])                         # 도면이 없는 층: 벽 대신 낮은 테두리만
        walls = [dict(r=q, y=y, **(dict(t=round(y + .5, 2)) if empty else {})) for p, y in f["walls"] for q in ring(p, .03)]
        stairs = [dict(r=q, y=f["near"](p), c=c) for c, k in ((7, "both"), (8, "up"), (9, "down")) for p in mk(f["steps"][k]).geoms for q in ring(p)]
        doors = [dict(r=q, y=f["near"](g), k=k) for g, k in f["leaf"] for q in ring(g, .01)]
        objs = [dict(r=q, y=f["near"](g), h=h) for g, h in f["things"] for q in ring(g, .01)]
        marks = [dict(r=q, y=y, h=h) for g, y, h in f["marks"] for q in ring(g, .01)]
        rec = dict(level=f["level"], ko=f["ko"], s=SHORT[f["level"]], y=f["y"], dy=APART[f["level"]], rooms=rooms, walls=walls, low=[], stairs=stairs, doors=doors, glass=[], objs=objs, pits=[], marks=marks)
        if empty:
            rec.update(x=1, n=NOTE[f["level"]])
        out.append(rec)
        nav = np.zeros((nh, nw), np.uint8)
        known = unary_union([g for k, _, g in f["rooms"] if k != UNKNOWN] or [Polygon()])
        blank = unary_union([g for k, _, g in f["rooms"] if k == UNKNOWN] or [Polygon()])
        if not blank.is_empty:
            nav[grid(blank)] = 6
        if not known.is_empty:
            nav[grid(known)] = 5
        if f["walls"]:
            nav[grid(unary_union([p for p, _ in f["walls"]]))] = 40
        if not f["cut"].is_empty:
            m = grid(f["cut"].intersection(every))
            nav[m & (nav != 6)] = 5
        for g, _ in f["things"]:
            nav[grid(g)] = 20
        for c, k in ((7, "both"), (8, "up"), (9, "down")):
            if not f["steps"][k].is_empty:
                nav[grid(f["steps"][k])] = c
        navs.append(nav)
        print(f"   {f['ko']}: 방 {len(rooms)} 벽 {len(walls)} 문 {len(doors)} 계단 {len(stairs)}", flush=True)
    bio = io.BytesIO()
    Image.new("L", (4, 4), 220).save(bio, "WEBP")
    J = dict(v=1, key=key, apart=1, ko=cfg["ko"], id=cfg.get("id"), x0=x0, z0=z0, cell=cell, nx=nx, nz=nz, rot=180, indoor=True, city=False, flat=True, style=cfg.get("style", "lab"),
             nav=dict(w=nw, h=nh, r=r, levels=[f["level"] for f in floors]), light=dict(w=4, h=4), buildings=[], floors=out, fences=[], rails=[], wires=[], pylons=[], props=[], danger=[], border=[], labels=[], roads=[],
             extra=dict(ranges={str(k): v for k, v in cfg["yrange"].items()}))
    bufs = dict(pos=b"", mat=b"", idx=b"", height=np.full((nz + 1, nx + 1), 0, "<f4").tobytes(), light=bio.getvalue(), nav=np.concatenate([n.ravel() for n in navs]).tobytes(), trees=b"", rpos=b"", ridx=b"")
    size, head = B.save(J, bufs, outdir, key)
    print(f"{key}: 층 {[f['level'] for f in floors]} {nx * cell}x{nz * cell} m, 크기 {size // 1024}KB (머리 {head // 1024}KB)", flush=True)
