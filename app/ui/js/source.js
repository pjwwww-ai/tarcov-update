// 맵마다 건물 구조(방, 벽, 계단, 층)를 어디서 얻었는지. README 의 표와 같게 둔다.
export const DEV = 'https://github.com/the-hideout/tarkov-dev-svg-maps', R3 = 'https://reemr.se/';
// [맵, 담긴 층, 근거, 주소]
export const SOURCE = [
  ['customs', '지하에서 3층까지', 'Customs.svg', DEV], ['factory', '지하에서 3층까지', 'Factory.svg', DEV], ['ground-zero', '지하에서 3층까지. 원본에 계단이 없음', 'GroundZero.svg', DEV],
  ['streets-of-tarkov', '지하에서 5층까지', 'StreetsOfTarkov.svg', DEV], ['shoreline', '요양원 지하에서 3층까지. 계단 여섯 곳은 re3mr 요양원 도면에서 옮김', 'Shoreline.svg', DEV],
  ['interchange', '쇼핑몰 지하 주차장과 1층, 2층 매장. 지하의 안쪽 벽, 기둥, 계단, 스캐브 캠프 통로는 re3mr 주차장 도면에서 옮겼고, 홀 유리문 몇 곳은 어림', 'Interchange.svg', DEV], ['reserve', '지하 벙커 두 층(지휘 벙커, 건물 지하실, D-2)과 창고 벙커. 높이는 게임 안 좌표에 맞췄고, 창고 벙커는 정확한 도면이 없어 어림', '리저브 지하 도면', R3], ['terminal', '1층만', 'Terminal.svg', DEV],
  ['the-lab', '지하, 1층, 2층. 게임 안 물건 좌표 1,585개로 자리를 맞춤', 'Labs.svg', DEV], ['the-labyrinth', '1층과 2호실 위층. 그림을 따라 그림', '미궁 도면', R3], ['icebreaker', '14개 층. 그림을 따라 그림', '쇄빙선 도면', R3],
  ['end-of-the-line', '차량기지와 연구 구역. 연구 구역은 게임 안 안내판 도면, 기지는 게임 안 배수로 지도에서 옮김(몇 m 어긋날 수 있음). 위쪽 세 층은 도면이 없어 넓이와 계단만', '선로의 끝 도면', 'https://escapefromtarkov.fandom.com/wiki/End_of_the_Line'],
  ['lighthouse', '안쪽 도면 없음. 바깥 모양만', 'Lighthouse.svg', DEV], ['woods', '안쪽 도면 없음. 바깥 모양만', 'Woods.svg', DEV],
];
