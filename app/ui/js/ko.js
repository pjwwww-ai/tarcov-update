// 지도 이름표의 한국어. 없는 것은 원래 이름을 그대로 쓴다.
export const MAPS = [
  // key, 이름, 게임 안 이름(로그), 묶음
  ['ground-zero', '그라운드 제로', ['sandbox', 'sandbox_high', 'sandbox_start']], ['factory', '팩토리', ['factory4_day', 'factory4_night']], ['customs', '세관', ['bigmap']],
  ['interchange', '인터체인지', ['interchange']], ['woods', '삼림', ['woods']], ['shoreline', '해안선', ['shoreline']], ['reserve', '리저브', ['rezervbase']],
  ['lighthouse', '등대', ['lighthouse']], ['streets-of-tarkov', '스트리트', ['tarkovstreets']], ['the-lab', '연구소', ['laboratory']], ['the-labyrinth', '미궁', ['labyrinth']],
  ['terminal', '터미널', ['terminal']], ['icebreaker', '쇄빙선', ['icebreaker']], ['end-of-the-line', '선로의 끝', ['end_of_line']],
];
export const FLAT = new Set([]); // 아직 3D 지도가 없는 맵
export const mapName = (key) => MAPS.find((m) => m[0] === key)?.[1] || key;
export const mapByGameId = (id) => { const q = String(id || '').toLowerCase(); return MAPS.find((m) => m[2].includes(q))?.[0] || MAPS.find((m) => m[2].some((n) => q.startsWith(n)))?.[0] || null; };

const L = {
  // 스트리트
  'Primorsky Ave.': '프리모르스키 대로', 'Kilmov St.': '클리모프 거리', 'Nikitskaya St.': '니키츠카야 거리', 'Verhnyaya St.': '베르흐냐야 거리', 'Malevecha St.': '말레비차 거리', 'Chekannaya St.': '체칸나야 거리',
  'Nizhnyaya St.': '니즈냐야 거리', 'Razvedchikov St.': '라즈베드치코프 거리', 'Zmejskij Alley': '즈메이스키 골목', 'Kamchatskaya St.': '캄차츠카야 거리', 'Kilmov Shopping Mall': '클리모프 쇼핑몰', Beluga: '벨루가 식당',
  'Cardinal Apartments': '카디널 아파트', Construction: '공사장', Lexos: '렉소스', 'Sparja Grocery': '스파르자 마트', Cinema: '영화관', Shestyorochka: '셰스툐로치카', 'Pinewood Hotel': '파인우드 호텔', 'Teppakot / Koener': '테파코트 / 쾨너',
  Concordia: '콩코르디아', 'Cardinal Bank': '카디널 은행', 'LERM Expo': 'LERM 엑스포', 'Sparja Express': '스파르자 익스프레스', 'Burger Spot': '버거 스팟', 'Post Office': '우체국', 'Pharmacy 1': '약국 1', 'Pharmacy 2': '약국 2', 'Pharmacy 3': '약국 3',
  Office: '사무실', 'Corner Restaurant': '모퉁이 식당', Tarbank: '타르뱅크', School: '학교', 'Vet Clinic': '동물병원', Hive: '하이브', 'Family Market': '패밀리 마켓', 'Marked Hotel': '표식방 호텔', 'South Hotel': '남쪽 호텔',
  'Abandon Factory': '버려진 공장', Diner: '식당', 'Primorskij 49': '프리모르스키 49', 'Prestigio Cafe': '프레스티지오 카페', 'Bilbo Coffee': '빌보 커피',
  // 그라운드 제로
  TerraGroup: '테라그룹', Skyside: '스카이사이드', Fusion: '퓨전', Empire: '엠파이어', 'Capital Insight': '캐피탈 인사이트', Nakatani: '나카타니', 'Elemental Global': '엘리멘탈 글로벌', Oasis: '오아시스', 'ASAP Winery': 'ASAP 와인 가게',
  'GAGRIN Hotel': '가가린 호텔', 'M Showroom': 'M 전시장', 'Science Office': '과학 사무실',
  // 세관
  'Big Red': '빅 레드', Dorms: '기숙사', 'New Gas': '새 주유소', 'Old Gas': '옛 주유소', Fortress: '요새', Crackhouse: '폐가', 'Streamer House': '스트리머 하우스', 'Main Bridge': '큰 다리', 'Sniper Hill': '저격 언덕', Storage: '창고 단지',
  'Trailer Park': '트레일러 공원', 'Junk Bridge': '고물 다리', 'Repair Shop': '정비소', 'Sniper Ridge': '저격 능선', 'Old Construction': '옛 공사장', Skeleton: '골조 건물', 'Warehouse 3': '창고 3', Depot: '차고지', 'Warehouse 7': '창고 7',
  'Military Checkpoint': '군 검문소', 'Bus Station': '버스 정류장', 'Warehouse 4': '창고 4', 'Powerline Tower': '송전탑', 'Warehouse 17': '창고 17',
  // 팩토리
  'Office Building': '기숙사 (사무동)', 'Main Office': '본 사무실', 'Breach Room': '부수는 문 방', 'Locked Office': '잠긴 사무실', 'North Stairs': '북쪽 계단', 'South Stairs': '남쪽 계단', 'Sky Bridge': '구름다리', Connector: '연결 통로', 'Locker Rooms': '탈의실',
  Sinks: '세면장', Hole: '구멍', Platform: '승강장', Servers: '서버실', 'Med Tent': '의료 텐트', Silos: '저장탑', 'Heli Crash': '헬기 추락', Pit: '구덩이', 'Underground Stash': '지하 은닉처', 'Scav Bunker': '스캐브 벙커', 'Blue Containers': '파란 컨테이너',
  'Wood Room': '목재 방', 'Glass Hall': '유리 복도', Boilers: '보일러', 'Pumping Station': '펌프장', 'East Halls': '동쪽 복도', Forklifts: '지게차', Rafters: '천장 통로',
  // 인터체인지
  'Power Station': '발전소', 'Go Kart': '고카트', 'Four Camp': '캠프', 'Cargo Containers': '화물 컨테이너', 'Wall Break': '벽 틈', Ramps: '경사로', 'Oli Tower': 'OLI 탑', 'Idea Tower': 'IDEA 탑', 'Scav Camp': '스캐브 캠프', 'Highway Construction': '고속도로 공사장',
  'Garage A': '주차장 A', 'Garage B': '주차장 B', 'Garage C': '주차장 C', 'Garage D': '주차장 D', Goshan: '고샨', 'Book Store': '서점', EMERCOM: '응급구조대', Sports: '스포츠', Generic: '제네릭', Arena: '아레나', 'Dino Clothes': '디노 옷가게', Kiba: '키바', Mantis: '맨티스',
  German: '게르만', Texho: '테크노', 'Top Brand': '탑 브랜드', Viking: '바이킹', Voyage: '보야지', Rasmussen: '라스무센', Avokado: '아보카도', Kostin: '코스틴', 'ТАРЗДРАВ': '타르즈드라프 약국', 'МЕБЕЛЬ МК': '가구점 MK', Intourist: '인투리스트', McDaniels: '맥다니엘', 'Coffee Joy': '커피 조이',
  'ПУШКИН': '푸시킨', 'Burger House': '버거 하우스', 'МУЗЕЙ ИСТОРИИ': '역사 박물관', 'ЗАКРЫТО НА РЕМОНТ': '수리 중', 'НА-СВЯЗИ': '나스뱌지 통신', 'СКОРО ОТКРЫТИЕ': '곧 문 여는 가게', 'АПТЕКА': '약국', 'Fashion Store': '패션 가게', 'Urban Clothes': '어반 옷가게', TECHLIGHT: '테크라이트',
  // 연구소
  Parking: '주차장', 'Vestibules #1': '현관 1', 'Vestibules #2': '현관 2', 'Main Working Area': '중앙 작업장', 'Negotiation Room': '협상실', 'Infirmary Lvl 1': '의무실 1층', 'Infirmary Lvl 2': '의무실 2층', 'Test Room': '실험실', 'Server Room': '서버실',
  'Warehouse Tunnels': '창고 터널', Warehouse: '창고', 'Warehouse Gate': '창고 문', 'Lecture Hall': '강당', 'Recreation Area': '휴게 공간', Gym: '체육관', "Men's Locker Room": '남자 탈의실', "Women's Locker Room": '여자 탈의실', 'Boiler Room': '보일러실',
  'Security Barracks': '경비 숙소', Reception: '접수처', 'Administrative Office': '행정실', 'Security Office': '경비실', 'Security #1': '경비 초소 1', 'Security #2': '경비 초소 2', 'Conference Room': '회의실', Cafeteria: '구내식당', 'Offices #1': '사무실 1', 'Offices #2': '사무실 2',
  'Sterile Laboratory': '무균 실험실', 'Control Room': '관제실', 'Corridor To Building #2': '2동 가는 복도',
  // 등대
  'Train Yard': '기차 기지', 'Drug Lab': '마약 제조소', 'Water Treatment': '정수장', 'Plant 1': '정수장 1동', 'Plant 2': '정수장 2동', 'Plant 3': '정수장 3동', Pipes: '배관', 'Gunner Nest': '기관총 자리', Island: '섬 마을', Cabins: '오두막', Cottages: '별장', Convenience: '편의점', 'Red Brick': '붉은 벽돌집',
  Hillside: '언덕집', Boathouses: '선착장 집', 'Dead Tree': '죽은 나무', 'Pikes Peak Resort': '파이크스 피크 리조트', 'Grand Chalet': '큰 산장', 'Tennis Court': '테니스장', 'Lightkeeper Island': '등대지기 섬', 'Crash Site': '추락 지점',
  // 리저브
  'K Buildings': 'K 창고', 'White Queen': '백 퀸 (돔)', 'White Pawn': '백 폰', 'Black Bishop': '흑 비숍', 'White Bishop': '백 비숍', 'White King': '백 킹', 'Black Knight': '흑 나이트', 'White Knight': '백 나이트', 'White Rook': '백 룩', 'Train Station': '기차역', 'Black Pawn': '흑 폰',
  Barracks: '막사', 'E1 Bunkers': 'E1 벙커', 'E2 Bunkers': 'E2 벙커', 'д - Warehouse Bunkers': 'Д 창고 벙커', Garage: '차고', Mechanic: '정비소', 'Gas Station': '주유소', 'Shipping Yard': '하역장', Dome: '돔', Tarmac: '헬기 광장',
  // 해안선
  Resort: '요양원', 'Weather Station': '기상대', 'Radio Tower': '무선탑', Swamp: '늪지 마을', Village: '마을', 'Tank Bridge': '전차 다리', Pier: '부두', 'Scav Island': '스캐브 섬', 'Bus Stop': '버스 정류장', Bunker: '벙커', Crane: '크레인', 'Scav Farm': '스캐브 농장', 'West Wing': '서관', 'East Wing': '동관', Admin: '본관',
  // 삼림
  Sawmill: '제재소', 'Scav Town': '스캐브 마을', 'Old Sawmill': '옛 제재소', 'Cultist Village': '컬티스트 마을', 'USEC Camp': 'USEC 캠프', 'Military Camp': '군 캠프', Ponds: '연못', Checkpoint: '검문소', Shack: '판잣집', Lumber: '목재 더미', "Jaeger's Camp": '예거 캠프', 'Sniper Rock': '저격 바위', Convoy: '호송대',
  // 스위치, BTR 정류장, 위험 지역
  'ZB-013 Power Switch': 'ZB-013 전원 스위치', 'Lightkeeper Switch': '등대지기 스위치', 'Bunker Hermetic Door Power Switch': '벙커 밀폐문 전원 스위치', 'D-2 Power Switch': 'D-2 전원 스위치', 'D-2 Door Switch': 'D-2 문 스위치', 'Mall Main Power Switch': '쇼핑몰 주 전원 스위치',
  'Non-Kiba Alarms Switch': '경보 스위치 (키바 제외)', 'Alarms Switch': '경보 스위치', 'Saferoom Exfil Switch': '세이프룸 탈출구 스위치', 'Saferoom Exfil Unlock Switch': '세이프룸 탈출구 잠금 푸는 스위치', 'Object 14 Container Switch': '오브젝트 14 컨테이너 스위치',
  'Med Elevator Power Button': '의료동 승강기 전원', 'Med Elevator Call Button': '의료동 승강기 부르기', 'Med Elevator Extract Button': '의료동 승강기 탈출 단추', 'Main Elevator Power Button': '중앙 승강기 전원', 'Main Elevator Call Button': '중앙 승강기 부르기', 'Main Elevator Extract Button': '중앙 승강기 탈출 단추',
  'Cargo Elevator Power Button': '화물 승강기 전원', 'Cargo Elevator Call Button': '화물 승강기 부르기', 'Cargo Elevator Extract Button': '화물 승강기 탈출 단추', 'Hangar Gate Switch': '격납고 문 스위치', 'Parking Gate Switch': '주차장 문 스위치', 'Water Level Switch': '물 높이 스위치', 'Sewage Conduit Pump Button': '하수구 펌프 단추',
  'Alarm Switch': '경보 스위치', 'Containment Block Power Switch': '격리 구역 전원 스위치', 'Sealed Door': '밀폐문', 'Fire Trap Switch': '불 함정 스위치', 'Toxic Pool Trap Switch': '독 웅덩이 함정 스위치', 'Toxic Puddle Trap Switch': '독성 물 함정 스위치', 'Shotgun Trap Switch': '산탄 함정 스위치', 'Steam Trap Switch': '증기 함정 스위치',
  Junction: '갈림길', 'Train Depot': '기차 차고', 'Sunken village': '물에 잠긴 마을', 'Rodina Cinema': '로디나 영화관', Tram: '전차', 'Old Scav Checkpoint': '옛 스캐브 검문소', 'Collapsed Crane': '무너진 크레인', 'City Center': '도심', Hazard: '위험 지역',
};
export const ko = (t) => { const k = t.replace(/\s+/g, ' ').trim(); return L[k] || L[k.replace(/ #?\d+$/, '')] || k; };
// 보스가 나오는 곳의 이름. 여기에 없으면 가까운 이름표로 말한다
export const SPOT = {
  customs: { Stronghold: '요새', 'West Bank Crossroads': '서쪽 강변 갈림길', 'Customs Warehouse': '세관 창고', Dorms: '기숙사', Wade: '강의 얕은 곳', 'New Gas Station': '새 주유소' }, woods: { 'Northwest Scav Bunker': '북서쪽 스캐브 벙커', Village: '마을', 'Woods Mountain': '산', RedHouse: '붉은 집', 'Scav House/Checkpoint Road': '스캐브 집과 검문소 길', 'Lumber Mill': '제재소', 'West of Lumber Mill': '제재소 서쪽', 'Rundown Village': '버려진 마을' },
  lighthouse: { Island: '등대지기 섬', Bridge: '다리', 'Water Treatment Building 1': '정수장 1동', Containers: '컨테이너', DestroyedHouse: '무너진 집', Village: '마을', Chalet: '산장', Rocks: '바위 지대' }, shoreline: { 'Weather Station': '기상대', BusStation: '버스 정류장', 'West Wing': '요양원 서관', 'East Wing': '요양원 동관', 'Hydroelectric Power Station': '수력 발전소', Tunnel: '터널', Pier: '부두', Greenhouses: '온실' },
  reserve: { 'K Buildings': 'K 창고', 'White Knight': '백 나이트', Barracks: '막사', 'Storage Bunker': '창고 벙커', 'Command Bunker': '지휘 벙커' }, interchange: { Center: '쇼핑몰 가운데', OLI: 'OLI', IDEA: 'IDEA', Goshan: '고샨', Tagilla: '고샨', 'IDEA Parking Garage': 'IDEA 쪽 지하 주차장', BearCamp: 'BEAR 야영지' },
  'streets-of-tarkov': { Factory: '공장', 'Zmejskij Alley Block': '즈메이스키 골목', 'Pinewood Hotel': '파인우드 호텔', Concordia_1: '콩코르디아', 'Ministry of the Interior Academy': '내무부 학교', 'Car Dealership': '자동차 매장' }, 'the-lab': { 'First Floor': '1층', 'Second Floor': '2층', Basement: '지하', 'Parking Gate': '주차장 문', 'Hangar Gate': '격납고 문' },
};
// 직접 채운 이름표 (원래 지도에 없는 맵). 월드가 아니라 게임 좌표 x, z
export const EXTRA_LABELS = {
  reserve: [['지휘 벙커', -105.8, 42.1, -1], ['지휘실', -115.3, 36.2, -1], ['물이 찬 통로', -101.7, 5.7, -1], ['백 비숍 지하실', -60.4, -30.8, -1], ['흑 비숍 지하실', -146.1, -21.8, -1], ['백 킹 지하실', -62.9, 20.4, -1], ['흑 폰 지하실', -161.4, 52.7, -1], ['백 폰 지하실', -96.5, 91, -1], ['널빤지 홀', -74, 112.4, -1], ['큰 기계 홀', -60.5, 142.2, -1], ['기계실', -86.5, 149.1, -1], ['나선 계단 (돔으로)', -56.7, 175.5, -1], ['돔 밑 통로', -42.4, 178.6, -1], ['남쪽 통로', -70.8, 159.3, -1], ['기계 홀 아래층', -59.6, 136.8, -2], ['배관실', -87.9, 152, -2], ['침대방', -103.2, 158.9, -2], ['D-2 승강장', -121.3, 171.2, -2], ['저장고', 57.6, -129.2, -1], ['백 나이트 밑 통로', 78.7, -43.7, -1], ['서쪽 문', 62, -173.9, 1], ['동쪽 문', 31.2, -165.5, 1]],
  terminal: [['본관', 83.5, -435.3], ['검문소', 140, -437], ['부두 창고', 274, -219], ['컨테이너 하역장', -60, 60], ['큰 저장탑', 162, 185], ['작은 저장탑', 135, 92], ['항만 창고', 130, -55], ['정비 격납고', -150, 300], ['북쪽 창고', 175, -310], ['사무동', 188, -225]],
  'the-lab': [['격리 구역', -96.8, -434.8, 1], ['거주 구역 7호실', -118.6, -443.8, 1], ['크루글로프 사무실', -265.4, -375.8, 2], ['하수구 배수실', -128, -262, -1]],
  'the-labyrinth': [['1호실 독성 웅덩이', -32.2, 62.3, 1], ['2호실 증기', 3.6, -33.9, 1], ['3호실 불', -37.3, -14.1, 1], ['4호실 산탄 함정', 18, 59.4, 1], ['5호실 독 웅덩이', 30.6, 26.4, 1], ['작전실 (경보 구역)', -7.5, 30, 1], ['시체 방', 9.1, -14.4, 1], ['관찰실', 10.1, 4.2, 1], ['고문실', 21.1, 6.3, 1]],
  'end-of-the-line': [['T1 검문소', 19.3, 11.4, 1], ['T2 무기고', 30.4, 11.4, 1], ['T3 소독실', 15.3, 16.2, 1], ['T4 검색실', 21.9, 16.2, 1], ['T5 물품 보관소', 28.1, 16.2, 1], ['Y1 탈의실', 37.7, 21.4, 1], ['Y2 막사', 44.5, 21.4, 1], ['Y3 주방', 41.6, 33.2, 1], ['P1 서버실', 41.8, 46.4, 1], ['P2 관제실', 40, 57.6, 1], ['P3 회의실', 48, 58.4, 1], ['P4 수리 작업장', 30.2, 68.6, 1], ['G1 로비', 14.7, 32.6, 1], ['G2 휴게실', 18.9, 45.8, 1], ['B1 회의실', 16.9, 23.1, 1], ['B2 사무실', -8.2, 50.9, 1], ['B3 회의실', -28.7, 51.4, 1], ['O1 배전실', -0.8, 32.3, 1], ['O2 경비실', -8.6, 32.3, 1], ['O3 폐기 구역', -30.8, 32.1, 1], ['O4 하역장', -19, 22.5, 1], ['R1 옷방', 15.8, 60, 1], ['R2 주방', 15.8, 71.1, 1], ['R3 안내실', 7.6, 61.7, 1], ['R4 위생 검사실', 3.6, 72.2, 1], ['R4 위생 검사실', -27, 74, 1], ['R5 사무실', -7.9, 63.8, 1], ['R6 실험실 1', -8.2, 72.2, 1], ['R7 실험실 2', -33.5, 70.2, 1], ['R8 수술실', -38.8, 59.5, 1], ['큰 홀', 19.2, -14.2, 1], ['샤워실·화장실', 40.8, 10.2, 1], ['승강기', 0.9, 22.4, 1], ['맨 위층으로 가는 계단', 9.4, 21.6, 1], ['기지로 가는 계단', 72.8, -16, 1], ['기지로 가는 계단', 72.8, 6.8, 1], ['기지로 가는 계단', -52.3, 3.1, 1], ['기지로 가는 계단', 22.8, 59.2, 1], ['승강장', -40, 8, -1], ['1번 선로', 40, -25, -1], ['2번 선로', 40, -3, -1], ['3번 선로', 40, 18.5, -1], ['화물 구역', -13, 162, -1], ['화물차 경사로', 6, 75, -1], ['창고', -3, -85, -1], ['서쪽 끝 굴', -165, -22, -1], ['끝 창고와 계단 (어림)', -124.5, 84, -1]], // 방 이름 앞의 글자와 숫자는 게임 안 벽에 걸린 안내판과 같다
};
export const FLOOR = (m, lv) => m.floors.find((f) => f.level === lv)?.ko || (lv == null ? '지상' : lv < 0 ? `지하 ${-lv}층` : `${lv}층`);
// 이름이 아주 많은 맵(스트리트, 인터체인지)에서 멀리서도 보일 큰 곳
export const FAR = new Set(['Concordia', 'Pinewood Hotel', 'Cinema', 'Lexos', 'Construction', 'Kilmov Shopping Mall', 'Cardinal Bank', 'LERM Expo', 'Tarbank', 'School', 'Shestyorochka', 'Post Office', 'Cardinal Apartments', 'Abandon Factory', 'Teppakot / Koener', 'Vet Clinic',
  'Power Station', 'Go Kart', 'Four Camp', 'Cargo Containers', 'Wall Break', 'Ramps', 'Oli Tower', 'Idea Tower', 'Scav Camp', 'Highway Construction', 'IDEA', 'Goshan', 'OLI', 'Kiba']);
