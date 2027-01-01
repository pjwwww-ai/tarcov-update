"""땅과 바닥 높이를 맞추는 자리표(points/<맵>.json)에 지금 게임의 자리를 더한다.

사용: python points.py <tarkov.dev 맵 자료.json> [맵 ...]
처음 자리표는 SPT Team 자료(NCSA)에서 온 것이라 그 뒤로 새로 생긴 시작 자리와 상자가 빠져 있다.
json.tarkov.dev 에서 시작 자리, 상자, 놓인 물건의 (x, y, z) 를 읽어 50 cm 안에 아직 없는 것만 더한다.
"""
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
MORE = " + tarkov.dev"


def spots(v):
    """자료 안의 position / positions 를 모두"""
    if isinstance(v, list):
        for a in v:
            yield from spots(a)
    elif isinstance(v, dict):
        if {"x", "y", "z"} <= set(v):
            yield v["x"], v["y"], v["z"]
        else:
            for k in ("position", "positions"):
                if k in v:
                    yield from spots(v[k])


def main(live, only):
    d = json.load(open(live, encoding="utf-8"))
    d = d.get("data", d).get("maps", d.get("data", d))
    for m in d if isinstance(d, list) else d.values():
        f = os.path.join(HERE, "points", str(m.get("normalizedName")) + ".json")
        if not os.path.exists(f) or (only and m["normalizedName"] not in only):
            continue
        o = json.load(open(f, encoding="utf-8"))
        have = np.array(o["spawn"] + o["loot"], float).reshape(-1, 3) / 100
        new = {"spawn": [], "loot": []}
        for s in m.get("spawns") or []:            # 저격수 자리는 지붕이나 탑일 때가 많아 물건처럼 약하게 쓴다
            new["loot" if "sniper" in (s.get("categories") or []) else "spawn"] += spots(s)
        for k in ("lootContainers", "lootLoose"):
            new["loot"] += spots(m.get(k) or [])
        n = []
        for k in ("spawn", "loot"):
            add = []
            for p in sorted(set((round(x, 2), round(y, 2), round(z, 2)) for x, y, z in new[k])):
                if cKDTree(have).query(p)[0] > .5:
                    have = np.vstack([have, p])
                    add.append(p)
            o[k] = o[k] + [int(round(v * 100)) for p in add for v in p]
            n.append(len(add))
        if MORE not in o["source"]:
            o["source"] += MORE
        json.dump(o, open(f, "w", encoding="utf-8"), separators=(",", ":"))
        print(f"{m['normalizedName']:18} 시작 자리 +{n[0]}, 물건 +{n[1]}, 모두 {len(have)}, {os.path.getsize(f) // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
