"""지형 높이. points/<맵>.json (게임 안 물건·스폰 좌표)이 있으면 그걸로 땅 높이를 되살리고, 없으면 평지로 둔다."""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))


def terrain_for(key, cfg, x0, z0, nx, nz, cell, mats, Terrain, footprint):
    file = os.path.join(HERE, "points", key + ".json")
    if not os.path.exists(file):
        t = Terrain(x0, z0, nx, nz, cell)
        return t, dict(flat=True, floor_y=lambda lev, dy: dy, room_y=lambda lev, p, dy: dy)
    raise NotImplementedError
