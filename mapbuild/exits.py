"""탈출구 조건표를 만든다 -> app/main/exits.json

쓰는 법: python -I mapbuild/exits.py <SPT 자료의 database 폴더>
출발한 쪽(EntryPoints)과 출발 자리는 SPT 자료(NCSA)에서, 지금 버전의 이름과 조건은 re3mr 지도 범례에서 확인해 적었다.
t: 0 그냥 열림, 1 닫혀 있는 판이 있음, 2 준비물이나 할 일이 있음, 3 특별한 물건이 있어야 함
"""
import gzip, json, math, os, re, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
COOP = (2, "스캐브와 함께 나가야 함")
FLARE = "초록 신호탄(RSP-30)을 하늘로 쏴야 함"
CLIMB = (2, "Red Rebel 아이스 바일과 Paracord가 있어야 하고 방탄복은 벗어야 함")
car = lambda won: (2, f"돈을 내는 차. {won}루블쯤, 4명까지. 차가 없는 판도 있음")
note = lambda w: (3, f"{w} 물건이 있어야 함")
MAYBE = (1, "닫혀 있는 판도 있음")

# 맵: (SPT 폴더, {자료 속 이름: (등급, 조건, 다른 이름들)})
MAPS = {
    "customs": ("bigmap", {
        "Crossroads": (0, ""), "RUAF Roadblock": (0, ""), "Trailer Park": (0, ""), "ZB-1011": (0, ""),
        "Old Gas Station": (1, "초록 불꽃이 피어 있으면 열린 것"), "Dorms V-Ex": (*car("5,000"), "UN Dorms V-Ex"),
        "EXFIL_ZB013": (2, "창고 4의 전원을 켜고 Factory emergency exit key로 열어야 함", "ZB-1013", "ZB-013"),
        "customs_sniper_exit": (2, FLARE + ". 그다음 가운데 선로로", "Railroad Passage"), "Custom_scav_pmc": (*COOP, "Boiler Room Basement"),
        "customs_secret_voron_boat": (*note("Note with code word Voron"), "Smugglers' Boat", "Smuggler's Boat"),
        "customs_secret_voron_bunker": (*note("Note with code word Voron"), "Smugglers' Bunker", "ZB-1012")}),
    "interchange": ("interchange", {
        "NW Exfil": (0, "", "Railway Exfil"), "SE Exfil": (0, "", "Emercom Checkpoint"), "PP Exfil": (*car("20,000"), "Power Station V-Ex", "Powerstation V-Ex", "Power Station"),
        "Saferoom Exfil": (2, "전기를 켜고 버거 스팟 소변기의 물을 내린 뒤 Object #11SR keycard로 들어가 안에서 잠가야 함"),
        "Hole Exfill": (2, "배낭을 버려야 함", "Hole in the Fence", "Hole in fence"), "Interchange Cooperation": (*COOP, "Scav Camp"), "+river": (2, FLARE + ". 그다음 서쪽 흙길로", "Path to River")}),
    "woods": ("woods", {
        "Outskirts": (0, ""), "UN Roadblock": (0, ""), "un-sec": (0, "", "Northern UN Roadblock"), "ZB-016": MAYBE, "RUAF Gate": MAYBE, "ZB-014": (2, "ZB-014 key가 있어야 함"),
        "South V-Ex": (*car("5,000"), "Bridge V-Ex"), "Factory Gate": (*COOP, "Friendship Bridge"), "wood_sniper_exit": (2, FLARE, "Power Line Passage"), "woods_secret_minefield": (*note("Minefield map (Woods)"), "Railway Bridge to Tarkov")}),
    "shoreline": ("shoreline", {
        "Tunnel": (0, ""), "Road to Customs": (0, ""), "Lighthouse_pass": (0, "", "Path to Lighthouse"), "Road_at_railbridge": (0, "", "Railway Bridge"),
        "Pier Boat": (1, "초록 불꽃이 피어 있으면 열린 것"), "CCP Temporary": MAYBE, "Rock Passage": (3, "요즘은 열리지 않음"), "Shorl_V-Ex": (*car("20,000"), "Road to North V-Ex"),
        "RedRebel_alp": (*CLIMB, "Climber's Trail"), "Smugglers_Trail_coop": (*COOP, "Smugglers' Path", "Smuggler's Path"), "shoreline_secret_heartbeat": (*note("Note with code word Heartbeat"), "Mountain Bunker")}),
    "reserve": ("rezervbase", {
        "EXFIL_Train": (2, "레이드가 20분에서 10분쯤 남았을 때 와서 7분쯤 서 있음", "Armored Train"), "Alpinist": (*CLIMB, "Cliff Descent"), "EXFIL_ScavCooperation": (*COOP, "Scav Lands"),
        "EXFIL_Bunker": (2, "발전기 전원을 켜야 문이 열림. 알람이 울림", "Bunker Hermetic Door"), "EXFIL_vent": (2, "배낭 없이 들어가야 함", "Sewer Manhole"),
        "EXFIL_Bunker_D2": (2, "지휘소에서 D-2 전원을 켠 뒤 문 버튼을 눌러야 함", "D-2"), "reserve_secret_minefield": (*note("Minefield map (Reserve)"), "Exit to Woods")}),
    "lighthouse": ("lighthouse", {
        "Nothern_Checkpoint": (0, "", "Northern Checkpoint"), "Coastal_South_Road": (0, "", "Southern Road"), "Shorl_free": (0, "", "Path to Shoreline"),
        "EXFIL_Train": (2, "레이드가 절반쯤 지나면 와서 몇 분 서 있음", "Armored Train"), "Alpinist_light": (*CLIMB, "Mountain Pass"), "tunnel_shared": (*COOP, "Side Tunnel"),
        " V-Ex_light": (*car("5,000"), "Road to Military Base V-Ex"), "lighthouse_secret_minefield": (*note("Minefield map (Lighthouse)"), "Passage by the Lake")}),
    "streets-of-tarkov": ("tarkovstreets", {
        "E1": (0, "", "Stylobate Building Elevator"), "E2": (0, "", "Sewer River"), "E3": (0, "", "Damaged House"), "E4": (0, "", "Crash Site"), "E5": (0, "", "Collapsed Crane"), "E7": (0, "", "Expo Checkpoint"),
        "E8": (*MAYBE, "Cardinal Apartment Complex"), "E6": (3, "요즘은 열리지 않음", "Scav Checkpoint"), "E8_yard": (*MAYBE, "Courtyard"), "E7_car": (*car("5,000"), "Primorsky Ave Taxi V-Ex"),
        "E9_sniper": (2, FLARE, "Klimov Street"), "Exit_E10_coop": (*COOP, "Pinewood Basement"), "streets_secret_onyx": (*note("Note with code word Onyx"), "Smugglers' Basement")}),
    "ground-zero": ("sandbox_high", {
        "Unity_free_exit": (0, "", "Emercom Checkpoint"), "Nakatani_stairs_free_exit": (0, "", "Nakatani Basement Stairs"), "Sandbox_VExit": (*car("5,000"), "Police Cordon V-Ex"),
        "Sniper_exit": (2, FLARE, "Mira Ave"), "Scav_coop_exit": (*COOP, "Scav Checkpoint"), "groundzero_secret_adaptation": (*note("Note with code word Adaptation"), "Tartowers Sales Office")}),
    "factory": ("factory4_day", {
        "Gate 3": (0, ""), "Gate 0": (0, ""), "Gate_o": (0, "", "Courtyard Gate"), "Cellars": (2, "Factory emergency exit key가 있어야 함"), "Gate m": (2, "Factory emergency exit key가 있어야 함", "Med Tent Gate"),
        "factory_secret_ark": (*note("Note with code word Ark"), "Smugglers' Passage")}),
    "the-lab": ("laboratory", {
        "lab_Parking_Gate": (2, "2층에서 버튼을 눌러 문을 열어야 함", "Parking Gate"), "lab_Hangar_Gate": (2, "2층에서 버튼을 눌러 문을 열어야 함", "Hangar Gate"),
        "lab_Elevator_Med": (2, "가까운 전원 버튼을 켜고 엘리베이터를 불러야 함", "Medical Block Elevator"), "lab_Elevator_Main": (2, "가까운 전원 버튼을 켜고 엘리베이터를 불러야 함", "Main Elevator"),
        "lab_Elevator_Cargo": (2, "기술층에서 전원 버튼을 켜고 엘리베이터를 불러야 함", "Cargo Elevator"), "lab_Under_Storage_Collector": (2, "펌프를 켜서 물을 빼야 함", "Sewage Conduit"), "lab_Vent": (2, "배낭 없이 들어가야 함", "Ventilation Shaft")}),
    "the-labyrinth": ("labyrinth", {"labir_exit": (0, "레이드가 시작되고 15분이 지나야 열림", "The Way Up"), "labyrinth_secret_tagilla_key": (*note("Ariadne symbol key"), "Ariadne's Path")}),
    "icebreaker": (None, {"+heli": (2, "초록 신호탄(RSP-30)을 하늘로 쏘고 한 사람에 2,400유로를 내야 함", "Helicopter")}),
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
            ex = {e["Name"]: e for e in b["exits"]}; known = set(ex) | {e["Name"] for e in b.get("secretExits") or []}
            for n in table: assert n in known or n[0] == "+", (key, n)
            left = known - set(table); print(key, {k: len(v) for k, v in sides.items()}, "표에 없음:", left or "-")
        L = []
        for n, (t, how, *also) in table.items():
            frm = {x.strip() for x in ex.get(n, {}).get("EntryPoints", "").split(",") if x.strip()} & set(sides); many = len(sides) > 1 and frm and frm < set(sides)
            r = {"k": n, "n": sorted({norm(x) for x in (n, *also)}), "t": t}
            if how: r["how"] = how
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
            print("  ", {s: (v["ko"], len(v["at"]) // 2) for s, v in m["sides"].items()})
        out[key] = m
    p = f"{HERE}/../app/main/exits.json"; json.dump(out, open(p, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":")); print(os.path.getsize(p), "bytes")


main(sys.argv[1])
