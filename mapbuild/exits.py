"""탈출구 조건표를 만든다 -> app/main/exits.json

쓰는 법: python -I mapbuild/exits.py <SPT 자료의 database 폴더>
출발한 쪽(EntryPoints)과 출발 자리는 SPT 자료(NCSA)에서, 조건은 타르코프 위키의 맵마다 있는 Extractions 표에서 확인해 적었다(2026-12-31).
시즌 2(시즌 PvP)에서 달라진 조건은 위키의 Seasonal change 와 시즌 2 탈출구 안내 글 다섯 곳이 같은 말을 하는 것만 적었다.
t: 0 그냥 열림, 1 닫혀 있는 판이 있음, 2 할 일이 있음, 3 특별한 물건이 있어야 하거나 쓰지 않는 곳, 4 닫힘
need: 사람이 갖춰야 하는 것(app/ui/js/exits.js 의 NEED). 갖추면 t 만 남는다, at: 시작하고 몇 분 뒤에 열리는지, later: 언제인지 모르지만 나중에 열림
solo: 혼자 들어간 판에만 열림, train: [도착 이르면, 도착 늦으면, 서 있는 시간] 분. 앞의 둘은 남은 시간
"""
import gzip, json, math, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))


def X(t=0, how="", *also, old=None, s=None, **kw):
    """also: 자료나 게임에 나오는 다른 이름, old: SPT 자료 속 이름, s: 시즌에서 달라지는 것"""
    return {"t": t, "how": how, "also": also, "old": old, "s": s, **kw}


UN = {"need": ["un"]}
GREEN = "초록 불꽃이 피어 있으면 열린 것"
GONE = "지금은 쓰지 않는 곳"
def coop(*a, **k): return X(2, "스캐브와 함께 나가야 함", *a, s={"t": 4, "how": "이번 시즌에는 협동 탈출구가 닫혀 있음"}, coop=True, **k)
def car(*a, **k): return X(2, "", *a, car=True, **k)
def carUN(*a, **k): return X(2, "", *a, car=True, need=["un"], **k)
def flare(*a, how="", **k): return X(0, how, *a, need=["flare"], **k)
def rebel(*a, **k): return X(0, "", *a, need=["rebel"], **k)
def note(w, *a, **k): return X(3, f"{w} 물건이 있어야 함", *a, **k)
def nobag(*a, t=0, how="", **k): return X(t, how, *a, need=["bag"], **k)


# 맵: (SPT 폴더, {지금 자료 속 이름: 조건})
MAPS = {
    "customs": ("bigmap", {
        "ex_customs_pmc_crossroads": X(0, "", "UN Checkpoint", "Crossroads", old="Crossroads", s=UN),
        "ex_customs_pmc_trailerpark": X(0, "", "Trailer Park", old="Trailer Park", s={"need": ["gps"]}),
        "ex_customs_pmc_zb1011": X(0, "", "ZB-1011", old="ZB-1011", s={"at": 10}),
        "ex_customs_pmc_rail_milbase": X(0, "", "Railroad to Reserve", s={"at": 10, "solo": True}),
        "ex_customs_pmc_gasstation": X(1, GREEN + ". 지하실에 있음", "Old Gas Station", old="Old Gas Station"),
        "ex_customs_pmc_auto": car("Dorms V-Ex", old="Dorms V-Ex"), "ex_customs_pmc_auto_UN": carUN("UN Dorms V-Ex", old="Dorms V-Ex"),
        "ex_customs_pmc_zb1013": X(2, "크레인 하역장 창고 4에서 레버를 올리고, ZB-1013 key로 문을 열어야 함", "ZB-1013", old="EXFIL_ZB013", pull="ZB-1013 전원 레버"),
        "ex_customs_pmc_flare": flare("Railroad Passage", old="customs_sniper_exit"),
        "ex_customs_coop_boiler": coop("Boiler Room Basement", old="Custom_scav_pmc"),
        "ex_customs_secret_voron_boat": note("Note with code word Voron", "Smugglers' Boat", "Smuggler's Boat"),
        "ex_customs_secret_voron_bunker": note("Note with code word Voron", "Smugglers' Bunker", "ZB-1012")}),
    "interchange": ("interchange", {
        "ex_interchange_pmc_railway": X(0, "", "Railway Exfil", old="NW Exfil", s={"at": 15}),
        "ex_interchange_pmc_emercom": X(0, "", "UN Checkpoint", "Emercom Checkpoint", old="SE Exfil", s=UN),
        "ex_interchange_pmc_auto": car("Power Station V-Ex", old="PP Exfil"), "ex_interchange_pmc_auto_UN": carUN("UN Power Station V-Ex", old="PP Exfil"),
        "ex_interchange_pmc_saferoom": X(2, "발전소 전원을 켜고, 버거 스팟 소변기 물을 내린 뒤 Object #11SR keycard로 들어가 안에서 문을 잠가야 함", "Saferoom Exfil", old="Saferoom Exfil"),
        "ex_interchange_coop_basement": coop("Scav Camp", old="Interchange Cooperation"),
        "ex_interchange_pmc_sniper": flare("Path to River"),
        "ex_interchange_pmc_north_vent": nobag("Roadside Pipeline", s={"need": ["bag", "str7"], "solo": True}),
        "ex_interchange_pmc_southwest": X(0, "", "Exit to Railway", need=["str7"])}),
    "woods": ("woods", {
        "Outskirts": X(old="Outskirts", s={"need": ["gps"]}), "UN Roadblock": X(0, "", "UN Roadblock South", old="UN Roadblock", s=UN),
        "un-sec": X(0, "", "Northern UN Roadblock", "UN Roadblock North", old="un-sec"), "un-sec_vent": nobag("Abandoned UN Post"),
        "ZB-016": X(1, GREEN, old="ZB-016", s={"later": True}), "RUAF Gate": X(1, GREEN, old="RUAF Gate", s={"later": True}), "ZB-014": X(2, GREEN + ". ZB-014 key도 있어야 함", old="ZB-014"),
        "South V-Ex": car("Bridge V-Ex", old="South V-Ex"), "South V-Ex_UN": carUN("UN Bridge V-Ex", old="South V-Ex"), "Factory Gate": coop("Friendship Bridge", old="Factory Gate"),
        "wood_sniper_exit": flare("Power Line Passage", old="wood_sniper_exit"), "woods_swimmer_exit": X(0, "", "Village Ford", need=["end7"]),
        "woods_secret_minefield": note("Minefield map (Woods)", "Railway Bridge to Tarkov")}),
    "shoreline": ("shoreline", {
        "Tunnel": X(old="Tunnel", s={"need": ["int7"]}), "Road to Customs": X(0, "", "UN Checkpoint", old="Road to Customs", s=UN), "Lighthouse_pass": X(0, "", "Path to Lighthouse", old="Lighthouse_pass", s={"need": ["gps"]}),
        "Road_at_railbridge": X(0, "", "Railway Bridge", old="Road_at_railbridge", s={"at": 10, "solo": True}), "Pier Boat": X(1, GREEN, old="Pier Boat", s={"later": True}),
        "CCP Temporary": X(3, GONE, old="CCP Temporary"), "Rock Passage": X(3, GONE, old="Rock Passage"),
        "Shorl_V-Ex": car("Road to North V-Ex", old="Shorl_V-Ex"), "Shorl_V-Ex_UN": carUN("UN Road to North V-Ex", old="Shorl_V-Ex"),
        "RedRebel_alp": rebel("Climber's Trail", old="RedRebel_alp"), "Smugglers_Trail_coop": coop("Smugglers' Path", "Smuggler's Path", old="Smugglers_Trail_coop"),
        "shoreline_secret_heartbeat": note("Note with code word Heartbeat", "Mountain Bunker")}),
    "reserve": ("rezervbase", {
        "EXFIL_Train": X(1, "", "Armored Train", old="EXFIL_Train", train=[16, 12, 7]), "Alpinist": rebel("Cliff Descent", old="Alpinist"), "EXFIL_ScavCooperation": coop("Scav Lands", old="EXFIL_ScavCooperation"),
        "EXFIL_Bunker": X(2, "백 폰 막사 서쪽 작은 건물의 레버를 올리면 4분 동안 열림. 사이렌이 울림", "Bunker Hermetic Door", old="EXFIL_Bunker", pull="벙커 밀폐문 레버"), "EXFIL_vent": nobag("Sewer Manhole", old="EXFIL_vent"),
        "EXFIL_Bunker_D2": X(2, "지하 벙커에서 전원 레버를 올린 뒤 문 옆 버튼을 눌러야 함", "D-2", old="EXFIL_Bunker_D2", pull="D-2 전원 레버"), "reserve_secret_minefield": note("Minefield map (Reserve)", "Exit to Woods")}),
    "lighthouse": ("lighthouse", {
        "Nothern_Checkpoint": X(0, "", "Northern Checkpoint", "UN Checkpoint North", old="Nothern_Checkpoint", s=UN), "Coastal_South_Road": X(0, "", "Southern Road", old="Coastal_South_Road", s={"later": True}),
        "Shorl_free": X(0, "", "Path to Shoreline", old="Shorl_free"), "Shorl_free_vent": nobag("Passage to Shoreline"), "EXFIL_Train": X(1, "", "Armored Train", old="EXFIL_Train", train=[20, 15, 7]),
        "Alpinist_light": rebel("Mountain Pass", old="Alpinist_light"), "tunnel_shared": coop("Side Tunnel", old="tunnel_shared"),
        " V-Ex_light": car("Road to Military Base V-Ex", "Road to Reserve V-Ex", old=" V-Ex_light"), " V-Ex_light_UN": carUN("UN Road to Reserve V-Ex", old=" V-Ex_light"),
        "lighthouse_secret_minefield": note("Minefield map (Lighthouse)", "Passage by the Lake")}),
    "streets-of-tarkov": ("tarkovstreets", {
        "E1": X(0, "", "Stylobate Building Elevator", old="E1", s={"later": True}), "E2": X(0, "", "Sewer River", old="E2"), "E2_vent": nobag("Sewer River"), "E3": X(0, "", "Damaged House", old="E3", s={"later": True}), "E4": X(0, "", "Crash Site", old="E4", s={"later": True}),
        "E5": X(0, "", "Collapsed Crane", old="E5", s={"need": ["per15"]}), "E7": X(0, "", "Expo Checkpoint", "UN Expo Checkpoint", old="E7", s=UN), "E8_yard": X(1, GREEN, "Courtyard", old="E8_yard"), "E6": X(3, GONE, "Scav Checkpoint", old="E6"),
        "E7_car": car("Primorsky Ave Taxi V-Ex", old="E7_car"), "E7_car_UN": carUN("UN Primorsky V-Ex", "UN V-Ex", old="E7_car"), "E9_sniper": flare("Klimov Street", old="E9_sniper"), "Exit_E10_coop": coop("Pinewood Basement", old="Exit_E10_coop"),
        "streets_secret_onyx": note("Note with code word Onyx", "Smugglers' Basement")}),
    "ground-zero": ("sandbox_high", {
        "Unity_free_exit": X(0, "", "Emercom Checkpoint", old="Unity_free_exit", s={"at": 15}), "Nakatani_stairs_free_exit": X(0, "", "Nakatani Basement Stairs", old="Nakatani_stairs_free_exit", s={"need": ["end5"]}),
        "Sandbox_VExit": car("Police Cordon V-Ex", old="Sandbox_VExit"), "Sandbox_VExit_UN": carUN("UN Police Cordon V-Ex", old="Sandbox_VExit"),
        "Sniper_exit": flare("Mira Ave", old="Sniper_exit", how="탈출구 앞 노란 버스에 기댄 시체에 초록 신호탄이 하나 있음"), "Scav_coop_exit": coop("Scav Checkpoint", old="Scav_coop_exit"), "ex_groundzero_pmc_underground_vent": nobag("Meat Truck Hatch"),
        "groundzero_secret_adaptation": note("Note with code word Adaptation", "Tartowers Sales Office")}),
    "factory": ("factory4_day", {
        "Gate 3": X(old="Gate 3"), "Gate 0": X(old="Gate 0"), "Gate_o": X(0, "", "Courtyard Gate", old="Gate_o"), "Cellars": X(old="Cellars", need=["fkey"]), "Gate m": X(0, "", "Med Tent Gate", old="Gate m", need=["fkey"]),
        "factory_secret_ark": note("Note with code word Ark", "Smugglers' Passage")}),
    "the-lab": ("laboratory", {
        "lab_Parking_Gate": X(2, "R22 옆 2층 Y21 방에서 문을 열어야 함. 안 되는 판도 있음", "Parking Gate", old="lab_Parking_Gate", pull="주차장 문 스위치"), "lab_Hangar_Gate": X(2, "격납고 2층 B24 방에서 문을 열어야 함. 안 되는 판도 있음", "Hangar Gate", old="lab_Hangar_Gate", pull="격납고 문 스위치"),
        "lab_Elevator_Med": X(2, "지하 G6 방에서 전원을 켜야 함", "Medical Block Elevator", old="lab_Elevator_Med", pull="의무동 승강기 전원"), "lab_Elevator_Main": X(2, "지하 R4 방 맞은편에서 전원을 켜야 함", "Main Elevator", old="lab_Elevator_Main", pull="중앙 승강기 전원"),
        "lab_Elevator_Cargo": X(2, "지하 G1 방에서 전원을 켜야 함. 한 번만 쓸 수 있음", "Cargo Elevator", old="lab_Elevator_Cargo", pull="화물 승강기 전원"), "lab_Under_Storage_Collector": X(2, "지하 B1 방 왼쪽 스위치로 물을 빼야 함. 80초쯤 걸림", "Sewage Conduit", old="lab_Under_Storage_Collector", pull="물 빼는 스위치"), "lab_Vent": nobag("Ventilation Shaft", old="lab_Vent")}),
    "the-labyrinth": ("labyrinth", {"labir_exit": X(0, "", "The Way Up", old="labir_exit", at=15), "labyrinth_secret_tagilla_key": note("Ariadne symbol key", "Ariadne's Path")}),
    "icebreaker": (None, {"Heli": flare("Helicopter")}),
    "end-of-the-line": (None, {"eol_water_exit": nobag("Flooded Basement", t=2, how="초록 유조차 옆 계단 위 관제실에서 왼쪽 배전반으로 물을 빼야 함"), "secret_note_povod": note("Povodyr's map", "Povodyr's Path")}),
}
UP = {0: 180, 90: 270, 180: 0, 270: 90}  # view.js 와 같다
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", re.sub(r"\(.*?\)|\[.*?\]", "", s.lower()))


def compass(key, pts, all_pts):
    """북쪽이 위인 지도에서 이쪽 출발 자리들이 어느 쪽에 모여 있는지"""
    raw = gzip.open(f"{HERE}/../app/maps/{key}.tnm").read(); head = json.loads(raw[8:8 + struct.unpack("<I", raw[4:8])[0]]); a = math.radians(UP[head["rot"]])
    mid = lambda P: (sum(-p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P)); (x, z), (cx, cz) = mid(pts), mid(all_pts); dx, dz = x - cx, z - cz
    north, east = dx * math.sin(a) - dz * math.cos(a), dx * math.cos(a) + dz * math.sin(a)
    return ("북쪽" if north > 0 else "남쪽") if abs(north) > abs(east) else ("동쪽" if east > 0 else "서쪽")


def main(db):
    out = {}
    for key, (folder, table) in MAPS.items():
        ex, sides = {}, {}
        if folder:
            b = json.load(open(f"{db}/locations/{folder}/base.json", encoding="utf8"))
            for s in b["SpawnPointParams"]:
                if "Player" in s["Categories"] and not set(s["Sides"]) <= {"Savage"} and s["Infiltration"]:
                    sides.setdefault(s["Infiltration"], set()).add((round(s["Position"]["x"]), round(s["Position"]["z"])))
            ex = {e["Name"]: e for e in b["exits"]}
        L = []
        for n, x in table.items():
            assert x["old"] is None or x["old"] in ex, (key, n, x["old"])
            frm = {q.strip() for q in ex.get(x["old"], {}).get("EntryPoints", "").split(",") if q.strip()} & set(sides); many = len(sides) > 1 and frm and frm < set(sides)
            r = {"k": n, "n": sorted({norm(q) for q in (n, *x["also"])}), "t": x["t"]}
            for f in ("how", "need", "at", "later", "solo", "train", "car", "coop", "pull", "s"):
                if x.get(f): r[f] = x[f]
            if many: r["from"] = sorted(frm)
            L.append(r)
        m = {"ex": L}
        if len(sides) > 1:  # 12 m 안의 같은 쪽 자리는 하나로 줄인다
            allp = [p for P in sides.values() for p in P]; m["sides"] = {}
            for s, P in sorted(sides.items()):
                keep = []
                for p in sorted(P):
                    if all(math.dist(p, q) > 12 for q in keep): keep.append(p)
                m["sides"][s] = {"ko": compass(key, P, allp) if len(sides) == 2 else "", "at": [v for p in keep for v in p]}
            print("  ", key, {s: (v["ko"], len(v["at"]) // 2) for s, v in m["sides"].items()})
        out[key] = m
    p = f"{HERE}/../app/main/exits.json"; json.dump(out, open(p, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":")); print(os.path.getsize(p), "bytes")


main(sys.argv[1])
