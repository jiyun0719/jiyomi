// 건물 배치 상수 — store.js와 game.js·floors.js가 함께 쓴다.
/* ================= 매장 확장 배율 =================
   2026-12-16 2단계 2트랙: 매장 평수·통로를 1.35배로 넓힌다.
   · 홀·외벽·슬래브·에스컬레이터 같은 구조물은 아래 L 값이 이미 확장된 좌표다.
   · 손으로 찍어 둔 가구·소품 좌표(설계 좌표)는 spreadGroup() 으로 같은 배율만큼
     바깥으로 펼친다(크기는 그대로 두고 위치만 이동 → 통로가 넓어진다).
   · 설계 좌표로 적힌 게임 좌표(스폰·동선 등)는 ex()/ez() 로 옮긴다. */
export const EXP = 1.35;
export const ex = (v) => v * EXP;
export const ez = (v) => v * EXP;
// 설계 좌표로 지은 그룹의 자손 위치를 모두 바깥으로 펼친다(회전은 유지, 크기는 유지).
export function spreadGroup(root) {
  root.traverse((o) => {
    if (o === root) return;
    o.position.x *= EXP;
    o.position.z *= EXP;
  });
}
// 콜라이더 사각형을 같은 규칙으로 옮긴다 — 중심은 배율만큼, 크기는 그대로.
export function spreadRect(x1, x2, z1, z2) {
  const cx = (x1 + x2) / 2 * EXP, cz = (z1 + z2) / 2 * EXP;
  const hx = Math.abs(x2 - x1) / 2, hz = Math.abs(z2 - z1) / 2;
  return [cx - hx, cx + hx, cz - hz, cz + hz];
}

/* 엘리베이터 카(전 층 공통 위치) — 서벽에 매립된 카 내부와 문 개구부.
   floors.js(코어 건축·콜라이더) · store.js(서벽 콜라이더 비우기) · pathfind.js(카 내부 통행 허용)가 함께 쓴다. */
export const ELEV_CAB = { x1: -18.29, x2: -16.69, z1: -3.30, z2: -1.70, cz: -2.5, dw: 1.52 };
// 엘리베이터 카 매립 자리(서벽 개구부)의 z 범위 — 카 샤프트 외피(facadeStone) 북/남 바깥면과 일치.
//   2027-01-01: store.js(1F·2F 셸 서벽·벽 마감·외벽 몰딩) · floors.js(3F~5F·B1·B2 서벽)가 함께 쓴다.
//   카를 매립한 서벽을 카 높이만큼 뚫어야 카 안에 벽·벽 장식·외벽 몰딩이 끼어들지 않는다(MGD-ELEVATOR-CLIP-001).
export const ELEV_OPEN = { z1: ELEV_CAB.z1 - 0.21, z2: ELEV_CAB.z2 + 0.21 };
// 벽 z 구간 [z1,z2]에서 엘리베이터 개구부를 빼고 남는 토막(0.05m 초과만)
export function elevOpenSpans(z1, z2, minLen = 0.05) {
  const out = [];
  if (ELEV_OPEN.z1 - z1 > minLen) out.push([z1, ELEV_OPEN.z1]);
  if (z2 - ELEV_OPEN.z2 > minLen) out.push([ELEV_OPEN.z2, z2]);
  return out;
}

export const L = {
  floor: { x1: -17.55, x2: 17.55, z1: -20.25, z2: 20.25, h1: 4.0, h2: 7.75, slabZMax: 2.03 },
  // 에스컬레이터는 좌·우 양옆 대칭 두 대 — 램프는 z2(남·1F)에서 z1(북·2F)로 오른다.
  stair: { x1: 13.0, x2: 15.0, z1: 2.03, z2: 13.5, rise: 4.0, width: 2.0 },
  door: { x1: -5.94, x2: 5.94, z: 20.25, h: 3.6 },
  zones: {
    // 2027-01-02 PR #54 — 스타터 코너 동측 끝을 x=-4.60 → 0.80 으로 확장(스타터룸 동벽 s2-east 를 s3-west 기준선 x=0.80 으로 이동). 명품관(x1 0.80)과 x=0.80 에서 맞닿는다.
    starter: { x1: -17.0, x2: 0.8, z1: 2.2, z2: 13.5, name: '1F 스타터 코너' },
    // 2027-01-02 PR #43 후속 — 로비 정면 1자 직선 정렬: 명품관 전면(z2)을 스타터룸 동벽 s2-east 남면과 같은 z=13.50 으로 당긴다(정면 벽은 잠긴 구역 쪽 [z 13.20~13.50])
    fashion: { x1: 0.8, x2: 11.2, z1: 2.2, z2: 13.5, name: '1F 명품관' },
    food: { x1: -17.0, x2: 17.0, z1: -18.9, z2: 0.0, name: '1F 델리·카페' },
    floor2: { x1: -17.0, x2: 17.0, z1: -18.9, z2: 2.0, name: '2F 패션관' },
    staffRoom: { x1: -17.0, x2: -11.9, z1: 13.8, z2: 19.7, name: '직원휴게실' },
  },
  // 부스 부속 집기 규격 (부스 로컬 좌표 기준, +z가 매장 앞)
  module: {
    // 카운터는 부스 폭 안쪽 모서리에 두고 부스 앞면에 붙여 세운다.
    //   sideGap = 카운터 바깥면과 부스 옆면 사이 여백 (부스 폭을 절대 넘지 않는다)
    //   gap     = 카운터 뒷면과 부스 앞면 사이 — 캐셔·플레이어가 실제로 서는 통로
    counter: { w: 0.95, d: 0.5, sideGap: 0.10, gap: 0.86 },
    rack: { w: 1.15, d: 0.42, inX: 0.62, inZ: 0.46, h: 2.02 },
    shelfInset: 1.28,      // 진열 벽이 랙 쪽에서 비워 두는 폭
    shelfEndPad: 0.16,     // 진열 벽 오른쪽 여백
    shelfMinSpan: 1.15,    // 카운터 쪽을 비울 때도 남겨 두는 최소 진열 폭
    standZ: 0.92,          // 손님이 진열대를 보는 위치
    customerZ: 1.76,       // 카운터 앞 손님 위치 (부스 앞면 기준) = gap + counter.d + 0.40
    cashierZ: 0.44,        // 캐셔가 카운터 뒤에 서는 위치 (부스 앞면 기준) — gap 안쪽
    queueGap: 0.85,
    queueMax: 3,
  },
  atrium: { x1: -5.67, x2: 3.78, z1: -11.88, z2: -2.70 },
  // d35: B2 지하주차장 전용 외곽(내부 기준). 위층(1F~5F)보다 훨씬 넓게 지하에 넓힌다.
  //   동쪽 벽(x2)은 야외 램프 출입문 자리라 그대로 두고 남·북으로 길게 확장.
  b2: { x1: -17.15, x2: 17.15, z1: -35.25, z2: 33.65 },
  parking: {
    // 광장 앞면(건물 남벽)에서 18m 를 비우고 그 너머로 차도가 지난다 — 차가 건물을 가로지르지 않는다.
    x1: -24.3, x2: 24.3, z1: 20.7, z2: 38.0,
    laneZ: 34.6, roadZ: 38.7, walkZ: 21.4,
    // 정문 앞 분수 광장에는 주차 칸을 두지 않는다 — 분수대와 겹침 방지
    bays: (() => {
      const out = [];
      // 동쪽 19.5·22.4 칸은 지하주차장 램프 입구(x 18.3~22.7) 정면 진입로를 막아 제거 — 램프 앞은 완전히 뚫어 둔다
      const xs = [-22.4, -19.5, -16.6, -13.7, -10.8, 10.8, 13.7, 16.6];
      xs.forEach((x, i) => {
        out.push({ x, z: 30.4, dir: 1, idx: i });
        out.push({ x, z: 36.0, dir: -1, idx: i + 100 });
      });
      return out;
    })(),
  },
  breakRoom: { x1: -17.0, x2: -11.9, z1: 13.8, z2: 19.7 },
};

// 두 대의 에스컬레이터(1F↔2F) — MGD-ESCALATOR-TWIN-001(2027-01-01) 1F 동측 쌍둥이 배치
//   1F 에서 북쪽(-z)을 볼 때 오른쪽(동) x 15.2~17.2 = 2F▲ UP · 왼쪽(서) x -15~-13 = 2F▼ DOWN.
//   동쪽 유닛은 옛 B1 웰(x 13~15) 밖으로 나와 1F 바닥 위에 서고, 새 바닥 구멍은 없다.
//   top = 위층(2F)과 닿는 끝 — 두 유닛 모두 북쪽 z1. (램프 높이 rampY 는 z1=4.0 · z2=0 그대로)
export const STAIRS = [
  { ...L.stair, x1: -L.stair.x2, x2: -L.stair.x1, side: 'L', isUp: false, top: 'z1' },   // 서쪽 = 2F→1F 하행(DOWN)
  { ...L.stair, x1: 15.2, x2: 17.2, side: 'R', isUp: true, top: 'z1' },                   // 동쪽 = 1F→2F 상행(UP) · 쌍둥이
];

/* ================= 천장 개구부 ================= */
// 천장 조명 스트립·격자 바는 이 구멍들 위를 지나면 안 된다(허공에 뜬 막대가 된다).
//   아트리움 보이드 · 계단(에스컬레이터) 개구부 — 모든 층 공통 좌표.
export const CEIL_HOLES = [
  { x1: -5.67, x2: 3.78, z1: -11.88, z2: -2.70 },     // 1F 아트리움(2F까지 뚫린 보이드)
  ...STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2 })),  // 서·동 에스컬레이터 개구부
];

// 축 방향 선(axis 'x' = 가로, 'z' = 세로)에서 개구부와 겹치는 구간을 빼고 남은 구간들을 돌려준다.
//   fixed = 선의 고정 좌표(가로선이면 z, 세로선이면 x)
export function stripSpans(axis, fixed, from, to, pad = 0.08, holes = CEIL_HOLES) {
  let spans = [[Math.min(from, to), Math.max(from, to)]];
  for (const h of holes) {
    const lo = axis === 'z' ? h.x1 : h.z1;
    const hi = axis === 'z' ? h.x2 : h.z2;
    if (fixed < lo - pad || fixed > hi + pad) continue;
    const a = axis === 'z' ? h.z1 : h.x1;
    const b = axis === 'z' ? h.z2 : h.x2;
    const out = [];
    for (const [s, e] of spans) {
      if (b <= s || a >= e) { out.push([s, e]); continue; }
      if (a > s) out.push([s, Math.min(a, e)]);
      if (b < e) out.push([Math.max(b, s), e]);
    }
    spans = out;
  }
  return spans.filter(([s, e]) => e - s > 0.12);
}

/* ================= 화장실·수유실 매립 블록 (d38) =================
   엘리베이터 카처럼 **문틀·간판만 복도 벽에서 살짝(0.35m) 나오게** 하고,
   실제 화장실(남/여 칸·세면대)·수유실·미화실 내부는 동쪽 외벽 바깥쪽으로 깊이(4.8m) 파고들어간다.
   · 1F·2F는 셸 외벽 안쪽 면이 x=17.55, 나머지 층(B1·3F~5F)은 17.15다.
   · 본체는 z1..z2, 부속(수유실+미화실)은 그 바로 남쪽 z2+0.08..z2+1.70 에 붙는다. */
export const REST_PORT_OUT = 0.35;   // 외벽에서 복도로 나오는 문틀 두께
export const REST_DEPTH = 4.8;       // 문틀 앞면부터 바깥쪽으로 파고드는 깊이
export const REST_ANNEX_D = 2.05;   // 본체 남쪽에 붙는 수유실·미화실 띠의 깊이(z) — 수유실 안을 여유 있게
export const EAST_WALL_FACE = { B1: 17.15, '1F': 17.55, '2F': 17.55, '3F': 17.15, '4F': 17.15, '5F': 17.15 };
export const REST_Z = {
  B1: [2.8, 8.8],
  '1F': [-6.6, -0.2],
  '2F': [-8.6, -2.6],
  '3F': [4.0, 10.2],
  '4F': [4.0, 10.2],
  '5F': [6.2, 12.2],
};
export const REST_BLOCKS = (() => {
  const out = {};
  for (const fid of Object.keys(REST_Z)) {
    const wallX = EAST_WALL_FACE[fid];
    const [z1, z2] = REST_Z[fid];
    out[fid] = { id: fid, wallX, x1: wallX - REST_PORT_OUT, x2: wallX + REST_DEPTH, z1, z2, az2: z2 + 0.08 + REST_ANNEX_D };
  }
  return out;
})();
export function restBlockOf(fid) { return REST_BLOCKS[fid] || null; }
// 해당 층의 화장실 블록(본체+부속) 안쪽인가 — 내비·바닥 경계가 외벽 밖 블록까지 통행을 허용한다
export function inRestBlock(floorCode, x, z) {
  for (const fid of Object.keys(REST_BLOCKS)) {
    const b = REST_BLOCKS[fid];
    if (FLOOR_BY_ID[fid].code !== floorCode) continue;
    if (x > b.x1 - 0.02 && x < b.x2 + 0.05 && z > b.z1 - 0.05 && z < b.az2 + 0.05) return true;
  }
  return false;
}

/* ================= 층 정의 (B2 ~ 5F) ================= */
// code: 물리 레이어 번호. 0=1F 1=2F 2=에스컬레이터 램프, 3=3F 4=4F 5=5F, -1=B1, -2=B2
export const FLOOR_Y = { '-2': -8.0, '-1': -4.0, 0: 0, 1: 4.0, 2: 4.0, 3: 7.75, 4: 11.5, 5: 15.25 };

export const FLOORS = [
  { id: 'B2', code: -2, y: -8.0, kr: '지하 주차장', en: 'B2 PARKING', short: 'P', icon: '🅿', theme: 'parking', price: 0, needs: null },
  { id: 'B1', code: -1, y: -4.0, kr: '푸드코트 · 식품관', en: 'FOOD HALL', short: 'F&B', icon: '🍽', theme: 'food', price: 120000, needs: 'food' },
  { id: '1F', code: 0, y: 0, kr: '뷰티 · 명품관', en: 'BEAUTY & LUXURY', short: 'BEAUTY', icon: '💄', theme: 'beauty', price: 0, needs: null },
  { id: '2F', code: 1, y: 4.0, kr: '패션관', en: 'FASHION HALL', short: 'FASHION', icon: '👗', theme: 'fashion', price: 190000, needs: 'fashion' },
  { id: '3F', code: 3, y: 7.75, kr: '리빙 · 가전관', en: 'LIVING & APPLIANCE', short: 'LIVING', icon: '🛋', theme: 'living', price: 260000, needs: 'floor2' },
  { id: '4F', code: 4, y: 11.5, kr: '컬처 · 키즈관', en: 'CULTURE & KIDS', short: 'CULTURE', icon: '🎠', theme: 'culture', price: 340000, needs: 'floor3' },
  { id: '5F', code: 5, y: 15.25, kr: '영화관 · VIP 라운지', en: 'CINEMA & VIP', short: 'CINEMA', icon: '🎬', theme: 'cinema', price: 450000, needs: 'floor4' },
];
export const FLOOR_BY_ID = Object.fromEntries(FLOORS.map((f) => [f.id, f]));
export const FLOOR_BY_CODE = Object.fromEntries(FLOORS.map((f) => [f.code, f]));
export const INTERIOR_LAYERS = FLOORS.map((f) => f.code).filter((c) => c !== 2);
export const floorY = (code) => (FLOOR_Y[code] !== undefined ? FLOOR_Y[code] : 0);
export const floorOf = (code) => FLOOR_BY_CODE[code] || FLOOR_BY_CODE[0];

export const STAIR_RISE = L.stair.rise;

/* ================= 야외 광장 ↔ B2 지하주차장 경사로 (걸어서 오가는 길) =================
   동쪽 옆면을 따라 광장(z 25.6, y 0)에서 B2 바닥(y -8)까지 내려간다.
   레이어 6 = 램프 위. 램프 끝의 착지대는 B2 레이어(동쪽 개구부)에 붙는다. */
export const PRAMP = {
  x1: 18.30, x2: 22.70,
  zTop: 25.60, zBot: 9.20,
  yTop: 0, yBot: -8.0,
  door: { x: L.floor.x2 - 0.5, z1: 6.40, z2: 9.10 },   // (구) 1F 지면·동벽 구멍 기준
  open: { x: 17.05, z1: 4.90, z2: 10.30 },            // B2 주차장 동벽 개구부(넓은 착지대 연결) · 착지대 z1=4.75~z2=9.6
  layer: 6,
};
export function inPRamp(x, z) {
  return x > PRAMP.x1 && x < PRAMP.x2 && z > PRAMP.zBot - 0.05 && z < PRAMP.zTop + 0.05;
}
export function pRampY(z) {
  if (z >= PRAMP.zTop) return PRAMP.yTop;
  if (z <= PRAMP.zBot) return PRAMP.yBot;
  const t = (PRAMP.zTop - z) / (PRAMP.zTop - PRAMP.zBot);
  return PRAMP.yTop + t * (PRAMP.yBot - PRAMP.yTop);
}
// 램프 아래 착지대(= B2 바닥 높이, 동쪽 개구부 앞)
export const inPRampLanding = (x, z) => x > 16.35 && x < PRAMP.x2 && z > 4.80 && z < 9.55;
export const STAIR_RUN = L.stair.z2 - L.stair.z1;
export const FACE_YAW = { S: 0, N: Math.PI, W: -Math.PI / 2, E: Math.PI / 2 };

export function rampY(z) {
  const t = (L.stair.z2 - z) / STAIR_RUN;
  return Math.max(0, Math.min(1, t)) * STAIR_RISE;
}
// 좌·우 두 램프 중 어디든 안쪽이면 램프 위다.
export function inRamp(x, z) {
  for (const s of STAIRS) {
    // d20: 판정 폭을 에스컬레이터 측면 콜라이더 안쪽(플레이어 반경 포함)과 같게 맞춘다 —
    //   예전엔 가장자리(x1+0.05~)에서 inRamp 가 꺼져 발밑 높이가 1F 로 떨어졌다(발판 밑 추락).
    //   꼭대기 쪽은 한 걸음(0.14m) 일찍 램프에서 내려 2F 로 넘긴다(기존 동작 유지).
    if (x > s.x1 + 0.40 && x < s.x2 - 0.40 && z > s.z1 + 0.14 && z < s.z2 - 0.05) return true;
  }
  return false;
}
// 플레이어·AI 가 램프를 벗어날 때 어느 쪽 램프였는지 — 가장 가까운 램프를 돌려준다
export function nearestStair(x, z) {
  let best = STAIRS[0], bd = Infinity;
  for (const s of STAIRS) {
    const cx = Math.min(Math.max(x, s.x1), s.x2);
    const cz = Math.min(Math.max(z, s.z1), s.z2);
    const d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
/* ================= 1F ↔ B1 푸드홀 에스컬레이터 (걸어서 오르내리는 통로) =================
   MGD-ESCALATOR-TWIN-001(2027-01-01): 1F 동측에 B1▼(x 13~15) 와 2F▲(x 15.2~17.2) 를 나란히 세운 쌍둥이 배치.
   · 서쪽 웰(x -15~-13): 2F→1F▼(STAIRS) 아래 B1→1F▲ — 기존 경사 그대로(북 z1=2.35 1F → 남 z2=13.5 B1)
   · 동쪽 웰(x 13~15):  1F→B1▼ — 경사 반대(남 z2=13.5 1F → 북 z1=2.35 B1). B1 쌍은 우측통행 예외(확정): B1▲ 는 서쪽에 남는다.
   · top = 1F 쪽(위층) 끝 — 서쪽 'z1'(1F 북) · 동쪽 'z2'(1F 남). b1RampY(z, x) 가 x 로 유닛을 가른다.
   · 1F 바닥·B1 천장 개구부(B1_HOLES) x·z 범위는 그대로 — 새로 뚫는 구멍 0.
   레이어 7 = B1 램프 위. */
export const B1_STAIR = { x1: 13.0, x2: 15.0, z1: 2.35, z2: 13.5, rise: 4.0, width: 2.0, layer: 7 };
export const B1_STAIRS = [
  { ...B1_STAIR, x1: -15.0, x2: -13.0, side: 'L', isUp: true, top: 'z1' },    // 서쪽 = B1→1F 상행(UP) · 1F 북(z1) 도착
  { ...B1_STAIR, side: 'R', isUp: false, top: 'z2' },                        // 동쪽 = 1F→B1 하행(DOWN) · 1F 남(z2) 출발
];
// 1F 바닥·B1 천장의 개구부 — 두 웰 각각
export const B1_HOLES = B1_STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2 }));
// 두 웰을 모두 아우르는 참고 경계(예전 단일 B1_HOLE 자리)
export const B1_HOLE = { x1: -15.0, x2: 15.0, z1: B1_STAIR.z1, z2: B1_STAIR.z2 };
/* ================= B1↔1F 에스컬레이터 개구부 경계 — 단일 출처 (B1 V4 정정 #1) =================
   문서의 "개구부 44.60㎡(2.0×11.15×2)"는 램프 본체 풋프린트다. 실제 코드 경계는 서로 다르다.
   · 천장 홀 (floors.js buildFloor B1): x ±0.08 · z1-0.12 · z2+0.05 → 2.16×11.32×2 = 48.9024㎡
   · B1 바닥 웰 콜라이더 (store.js buildB1Escalator): x ±0.05 · 낮은 구간 5.55m → 2.10×5.55×2 = 23.31㎡
       서쪽(top z1)=남쪽 절반 z1+5.05 ~ z2-0.55 / 동쪽(top z2, 경사 반대)=북쪽 절반 z1+0.55 ~ z2-5.05
   · 램프 본체 폭 2.0m · 풋프린트 2.0×11.15×2 = 44.60㎡ (구 '개구부' 표기값)
   floors.js · store.js · game.js QA 훅이 모두 이 상수를 쓴다. */
export const B1_ESC_PAD = Object.freeze({
  ceilX: 0.08, ceilZ1: 0.12, ceilZ2: 0.05,
  wellX: 0.05, wellZ1: 5.05, wellZ2: 0.55,
  floor1X: 0.05,
});
export const B1_ESC_OPENING = (() => {
  const ceilHoles = B1_STAIRS.map((s) => ({ x1: s.x1 - B1_ESC_PAD.ceilX, x2: s.x2 + B1_ESC_PAD.ceilX, z1: s.z1 - B1_ESC_PAD.ceilZ1, z2: s.z2 + B1_ESC_PAD.ceilZ2 }));
  // 바닥 웰(낮은 구간): 1F 쪽 끝(top) 반대편 절반 — top='z1' 이면 남쪽 절반, top='z2'(경사 반대)이면 북쪽 절반
  //   좌표는 소수 셋째 자리로 반듯하게 (2.35+0.55=2.9000000000000004 방지)
  const r3 = (v) => +v.toFixed(3);
  const wells = B1_STAIRS.map((s) => (s.top === 'z1'
    ? { x1: r3(s.x1 - B1_ESC_PAD.wellX), x2: r3(s.x2 + B1_ESC_PAD.wellX), z1: r3(s.z1 + B1_ESC_PAD.wellZ1), z2: r3(s.z2 - B1_ESC_PAD.wellZ2) }
    : { x1: r3(s.x1 - B1_ESC_PAD.wellX), x2: r3(s.x2 + B1_ESC_PAD.wellX), z1: r3(s.z1 + B1_ESC_PAD.wellZ2), z2: r3(s.z2 - B1_ESC_PAD.wellZ1) }));
  const floor1Holes = B1_STAIRS.map((s) => ({ x1: s.x1 - B1_ESC_PAD.floor1X, x2: s.x2 + B1_ESC_PAD.floor1X, z1: s.z1, z2: s.z2 }));
  const foot = B1_STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2 }));
  const area = (r) => (r.x2 - r.x1) * (r.z2 - r.z1);
  const sum = (a) => +a.reduce((t, r) => t + area(r), 0).toFixed(4);
  return {
    width: B1_STAIR.width, ceilHoles, wells, floor1Holes, foot,
    ceilEach: +area(ceilHoles[0]).toFixed(4), ceilTotal: sum(ceilHoles),
    wellEach: +area(wells[0]).toFixed(4), wellTotal: sum(wells),
    footEach: +area(foot[0]).toFixed(4), footTotal: sum(foot),
  };
})();
/* B1 대기열 3칸과 정적 충돌했던 고정 집기 AABB — floors.js col() 등록과 테스트가 함께 쓰는 단일 출처 */
export const B1_ISLAND_COLLIDERS = Object.freeze({
  deliIsland: Object.freeze({ x1: -7.9, x2: -4.9, z1: -15.9, z2: -14.9 }),
  chillerIsland: Object.freeze({ x1: -0.45, x2: 2.75, z1: -15.45, z2: -14.55 }),
});
/* ================= B1 동측 음료 냉장고 줄 — 단일 출처 (B1 V4 REWORK #2) =================
   동측 z=13.7~13.8 병목(자유폭 0.53m) 해소: 음료 냉장고 5대(4+1) · 간판/LED/받침 · 천장 조명 레일 ·
   콜라이더(beverage-wall)를 전부 +Z 0.35m(남쪽 · z+ = B1 남벽 방향)로 이동했다.
   · b1-stair-edge z2=13.55 (+r .26 = 13.81) ↔ beverage-wall z1=14.25 (-r .26 = 13.99) → z 겹침 0 (여유 0.18m)
   · 동측 자유폭(z=12.5~14.5): r=0.26 → 1.48m · r=0.30 → 1.40m (기존 0.53m).
   · 계단/충돌 반경은 그대로(축소 금지) · 4+1 자산 구성 유지. */
export const B1_BEVERAGE_ROW = Object.freeze({
  shiftZ: 0.35,
  x: 16.58,                                                  // 냉장고 5대 중심 x (고정)
  uprightZ: Object.freeze([14.77, 15.77, 16.77, 18.83]),     // upright-freezer ×4 (구 14.42/15.42/16.42/18.48 + 0.35)
  coolerZ: 17.81,                                            // drink-cooler-outdoor ×1 (구 17.46 + 0.35)
  // 고메이494 glass_fridge v1.1.1 ×4 (1.20 폭 × 1.24 피치) — 적용 시 구 냉장고 5대(4+1)를 숨긴다. wall z 14.25~19.35 안에 들어간다(14.27~19.19).
  glassFridgeZ: Object.freeze([14.87, 16.11, 17.35, 18.59]),
  centerZ: 16.8,                                             // 받침·LED·간판 중심 z (구 16.45 + 0.35)
  railX: 15.9,                                               // 천장 조명 레일 x (고정)
  wall: Object.freeze({ x1: 16.1, x2: 17.15, z1: 14.25, z2: 19.35 }),   // beverage-wall 콜라이더 (구 13.90~19.00)
});
export function inB1Ramp(x, z) {
  for (const s of B1_STAIRS) {
    if (x > s.x1 + 0.40 && x < s.x2 - 0.40 && z > s.z1 - 0.30 && z < s.z2 + 0.30) return true;
  }
  return false;
}
export function nearestB1Stair(x, z) {
  let best = B1_STAIRS[0], bd = Infinity;
  for (const s of B1_STAIRS) {
    const cx = Math.min(Math.max(x, s.x1), s.x2);
    const cz = Math.min(Math.max(z, s.z1), s.z2);
    const d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
export function b1RampY(z, x) {
  // 유닛별 경사(2027-01-01 쌍둥이): 서쪽(x<0, B1▲) = 북 z1 1F(0) → 남 z2 B1(-4) · 동쪽(x≥0, B1▼) = 남 z2 1F(0) → 북 z1 B1(-4)
  const t = x >= 0
    ? (B1_STAIR.z2 - z) / (B1_STAIR.z2 - B1_STAIR.z1)
    : (z - B1_STAIR.z1) / (B1_STAIR.z2 - B1_STAIR.z1);
  return -B1_STAIR.rise * Math.max(0, Math.min(1, t));
}
/* 야외(1F 남측 앞 광장) 포장 윗면 높이 — 2026-12-31 Mega-Batch(외부 NPC 발 접지):
   buildParking·buildExterior 가 깐 포장면 수치를 그대로 옮긴다. 예전엔 surfaceY 가 건물 밖에서도 0 을 돌려줘
   앞 광장 석재 데크(0.16m) 위를 걷는 손님의 발이 포장 속에 0.16m 박혔다(발목까지 잠김).
   · 앞 광장 석재 데크: z 20.25~25.65 · x -26~26 (지하주차장 램프 구멍 x 18.3~22.7 제외) → 윗면 0.16
   · 중앙 보행로: x -9.3~9.3 · z 25.9~38.3 → 윗면 0.16
   · 도로쪽 인도: z 36.1~38.7 · 건너편 인도: z 50.8~53.8 → 윗면 0.03
   · 주차장 아스팔트: z ~38.6 → 0.005 · 차도: z ~50.7 → 0.002
   건물 안(또는 앞 광장 밖)이면 null — 호출부는 기존 floorY 를 그대로 쓴다. */
export function outdoorY(x, z) {
  if (z <= L.floor.z2) return null;
  if (z <= 25.65 && Math.abs(x) <= 26 && !(x > PRAMP.x1 && x < PRAMP.x2)) return 0.16;
  if (z > 25.9 && z <= 38.3 && Math.abs(x) <= 9.3) return 0.16;
  if (z > 36.1 && z <= 38.7) return 0.03;
  if (z > 50.8 && z <= 53.8) return 0.03;
  if (z <= 26.2) return 0;       // 데크~아스팔트 사이 틈(평면 -0.03) — 기존 0 유지
  if (z <= 38.6) return 0.005;
  if (z <= 50.7) return 0.002;
  return null;
}
/* 2027-01-02 PR #42 — 2F 잠금 중에는 2F 에스컬레이터·램프를 아예 숨기고 1F 웰 바닥을 대리석 슬래브로 덮어 평평한 바닥이다.
   (1자 오픈 매장 안으로 서측 웰 자리 x -15~-13 · z 4.35~13.5 가 들어온다)
   → 1F(floor 0)의 surfaceY 가 덮인 바닥을 램프 높이(rampY)로 올려 잡지 않도록 "2F 램프 활성" 스위치 하나를 둔다.
   expansion_walls.applyState 가 floor:2F 개방 여부로 갱신하고, 기본값 true = 기존 동작(2F 개방·테스트 단독 실행). */
let f1RampActive = true;
export function setF1RampActive(on) { f1RampActive = !!on; }
export function f1RampActiveNow() { return f1RampActive; }
export function surfaceY(x, z, floor) {
  const c = floor === null || floor === undefined ? 0 : floor;
  if (c === 6) return pRampY(z);
  if (c === 7) return b1RampY(z, x);
  if (c === 2 || (inRamp(x, z) && (c === 1 || (c === 0 && f1RampActive)))) return rampY(z);
  if (c === 0) { const oy = outdoorY(x, z); if (oy !== null) return oy; }   // 1F 바깥 광장 포장 높이
  return floorY(c);
}

// 진열 벽이 실제로 쓰는 x 범위 (부스 로컬). 카운터가 서는 쪽 끝은 카운터 폭만큼 비켜 준다.
//   cs        = 창고(랙)가 붙는 쪽의 반대쪽 … 랙은 -cs 쪽에 붙는다
//   counterSide = 카운터가 붙는 쪽 (기본 = cs). 옆에 식탁·가벽이 있으면 반대쪽으로 돌린다
export function shelfSpanLocal(cfg) {
  const M = L.module;
  const cs = cfg.cs === -1 ? -1 : 1;
  const cc = cfg.counterSide === undefined ? cs : (cfg.counterSide === -1 ? -1 : 1);
  const w = cfg.w;
  const inset = M.shelfInset, endPad = M.shelfEndPad;
  const base = w - inset - endPad;
  const reserve = Math.max(0, Math.min(M.counter.w + 0.30, base - M.shelfMinSpan));
  const rackLeft = cs < 0, counterLeft = cc < 0;
  const margin = (sideLeft) => {
    const isRack = rackLeft === sideLeft, isCounter = counterLeft === sideLeft;
    return (isRack ? inset : 0) + (isCounter ? reserve : 0) + (!isRack && !isCounter ? endPad : 0);
  };
  const left = margin(true), right = margin(false);
  return { x1: -w / 2 + left, x2: w / 2 - right, left, right, reserve, span: w - left - right };
}

// 부스 로컬 좌표 → 월드 좌표 (회전은 90° 단위)
export function localToWorld(cfg, lx, lz) {
  const yaw = FACE_YAW[cfg.face] || 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: cfg.x + lx * c + lz * s, z: cfg.z - lx * s + lz * c };
}

// 부스 하나의 전용 카운터·창고·대기열 좌표를 만든다.
export function boothModule(cfg) {
  const M = L.module;
  const cs = cfg.cs === -1 ? -1 : 1;
  const w = cfg.w, d = cfg.d;
  // 카운터는 부스 폭 안쪽 모서리 — 유리벽·파티션·복도로 절대 나가지 않는다.
  const cc = cfg.counterSide === undefined ? cs : (cfg.counterSide === -1 ? -1 : 1);
  const counterX = cc * (w / 2 - M.counter.w / 2 - M.counter.sideGap);
  const counterLocal = { x: counterX, z: d / 2 + M.counter.gap + M.counter.d / 2 };
  const rackLocal = { x: -cs * (w / 2 - M.rack.inX), z: -d / 2 + M.rack.inZ };
  const cashierLocal = { x: counterX, z: d / 2 + M.cashierZ };
  const customerLocal = { x: counterX, z: d / 2 + M.customerZ };
  const shelf = shelfSpanLocal(cfg);
  const standLocal = { x: (shelf.x1 + shelf.x2) / 2, z: d / 2 + M.standZ };
  // 대기열 3칸 — 기본은 카운터 정면(+z) 직선. cfg.queueTurn 이 있으면 straight 칸 뒤로 부스 앞면과
  //   평행하게 꺾는다(B1 V4 정정 #2: bo_deli·bo_grocer 앞 고정 집기와의 대기열 충돌 해소).
  //   queueTurn = { straight: 1, side: -1, row: 0.78, gap: 0.85 } → 첫 1칸까지는 앞면 직선,
  //   그 칸이 customerLocal.z + row 에 서고, 나머지는 같은 줄에서 로컬 x side 방향 gap 간격.
  const queue = [];
  const qt = cfg.queueTurn || null;
  const qgap = qt && qt.gap ? qt.gap : M.queueGap;
  const qrow = qt && qt.row ? qt.row : qgap;
  const qStraight = qt ? Math.max(0, qt.straight | 0) : M.queueMax;
  for (let i = 0; i < M.queueMax; i++) {
    let lx, lz;
    if (i < qStraight) {
      lx = customerLocal.x; lz = customerLocal.z + qrow + i * qgap;
    } else {
      const k = i - qStraight + 1;
      lx = customerLocal.x + (qt.side === undefined ? -1 : (qt.side < 0 ? -1 : 1)) * qgap * k;
      lz = customerLocal.z + qrow + Math.max(0, qStraight - 1) * qgap;
    }
    queue.push(localToWorld(cfg, lx, lz));
  }
  const counter = localToWorld(cfg, counterLocal.x, counterLocal.z);
  const isVertical = cfg.face === 'E' || cfg.face === 'W';
  const fl = cfg.floor === undefined ? 0 : cfg.floor;
  return {
    cs,
    counterLocal, rackLocal, cashierLocal, customerLocal, standLocal,
    counter,
    customer: localToWorld(cfg, customerLocal.x, customerLocal.z),
    cashier: localToWorld(cfg, cashierLocal.x, cashierLocal.z),
    player: localToWorld(cfg, counterX, d / 2 + M.cashierZ),
    stand: localToWorld(cfg, standLocal.x, standLocal.z),
    queue,
    shelf,
    // 월드 AABB 크기 (회전 90° 단위)
    cw: isVertical ? M.counter.d : M.counter.w,
    cd: isVertical ? M.counter.w : M.counter.d,
    floor: fl,
  };
}

/* ==========================================================================================
   MGD-006 1F A안 — 1~4단계 확장 지오메트리 (2026-12-22 뮤즈 「MGD006 1F A안 좌표·접근표 v2」 권위값)
   · 단일 좌표 권위: 이 블록의 수치가 store.js(가림막·단계 가구 렌더/콜라이더) · game.js(단계 해금·
     세이브 이관·동선 게이트) · pathfind.js(NavWorld.inRegion 1F 게이트)의 유일한 출처다.
   · 보존 자산(무변경): bo_lum(ID·진열 29칸·창고 6칸·brand lumiere), bo_atelier, 기존 1F 고정물.
   · 단계 비용 0/10,000/15,000/10,000 = 35,000원은 잠정 기준(로컬 QA fixture)이다 —
     정책 확정 전까지 2F/B1 개방 조건·후반 확장비·3F 자동매출 정책은 현행 유지.
   ========================================================================================== */
/* 2027-01-02 스타터룸 완전 밀폐 + 에스컬레이터 봉쇄 (지윤 님 확정 스케치)
   · 미개방 구역(스타터 나머지 · 명품관 서/동측)은 잠긴 동안에만 바닥→천장(7.75m)까지 꽉 막힌 두께 0.30m 경계 벽으로 둘러싼다.
     해금되면 그 구역의 경계 벽이 통째로 사라져 열린 매장으로 이어진다(직선 경계 벽이 바깥으로 밀려나는 방식).
   · 2027-01-02 PR #42 스타터룸 '1자 직선' 정리 (지윤 님 피드백: "가운데 말고 그냥 1자로 쭉")
     — 기본 스타터 룸을 스타터 코너 남측 전체 [x -17.00~-4.60 · z 4.35~13.5] 한 칸으로 펼쳤다.
       남측 z=13.5 전면 12.1m(서벽 안쪽 -17.00 ~ 동벽 안쪽 -4.90)가 통째로 로비로 열린 1자 오픈 매장이고,
       좌우로 튀어나오던 기본 룸 3면 벽(구 base-west/north/east)과 전면 벽조각(front-west/front-east)은 없앴다.
     — 잠긴 2단계(뷰티 코너)는 매장 뒤쪽 북측 밴드 [x -17.00~-4.60 · z 2.20~4.35] 하나만 남는다.
       로비에서 매장 안을 가로질러 보이는 유일한 경계 벽면 = `s2-back` 한 장(x -17.30~-4.60 · z 4.05~4.35)의 1자 직선.
   · 2027-01-02 PR #43 가운데 복도 완전 밀폐 (지윤 님 지시: "가운데막자고") — 당시 z 11.15~11.45.
   · 2027-01-02 PR #43 후속 '정면 벽 진짜 일직선' (지윤 님 지적: "니가보기엔 일직선이니? 튀어나왔잖아" · 선택: 전부 z=13.5 로 앞으로 당김)
     — `s2-center` · `s3-front` · `s4-front` 세 전면 벽을 전부 z [13.20~13.50] 으로 당겨, 남쪽 외벽 면이 스타터룸 동벽 `s2-east` 남면(z=13.50)과 0.00m 오차로 이어진다:
       로비 정면은 x -4.90 ~ 11.20 까지 한 줄(ㄱ자 돌출 0). 남단이 잘려 있던 `s3-west` · `s4-divider` · `s4-east` 는 새 정면 벽 북면(z=13.20)까지 빈틈 0 으로 연장한다.
       해금은 기존 그대로 s2-center until 2 · s3-front until 3 · s4-front until 4 — 2단계에서 s2-east·s2-center 가 함께 철거되고 s3-front/s3-west 모서리가 남는다.
     — 명품관 구역(zones.fashion) z2 도 새 남면 z=13.50 으로 맞춰, 열린 뒤 명품관 실제 면적이 2.05m 깊이만큼 늘어난다(3단계 57.35→70.06㎡ · 4단계 38.85→47.46㎡).
   · 2027-01-02 PR #51 모서리·끝단 일자 정렬 (지윤 님 지적: "여기 일자로 쭉 뚫리게 못하나" · "여긴 그냥 일자로 맞추면 되는데 왜 저렇게 한겨"
     · 선택: "왼쪽 LUMIÈRE 뒤쪽 선에 맞춰 가벽을 뒤로 평평하게 일자로 밀기") — 사진 1·2의 단차·틈·돌출을 좌표로 정리(자세한 수치는 F1_STAGE_BARRIERS 주석).
     — 스타터 룸 구역(F1_STAGE_ZONES·zones.starter = x -17.0~-4.6 · z 4.35~13.5, 면적 95.16㎡)은 그대로 둔다(PR #49 배치 구역·세이브 호환).
       PR #51 에서 바뀐 것은 경계 '벽' 좌표뿐: s2-east 남단 13.50→13.20 · s2-center 서단 -4.60→-4.90(합집합 동일) ·
       s2-west-outer x -17.30~-17.00 → -17.715~-17.415(외벽 필라스터 면 일치) · s2-back 서단 -17.30→-17.55(외벽 안쪽 면).
       Day 1 매장 서쪽은 벽면이 -17.00 → -17.415 로 0.415m 넓어지므로(구역 밖은 공용 동선으로 통행) 서벽 코브 띄 위치도 expansion_walls.js 에서 같이 옮겼다.
   · 2027-01-02 PR #54 스타터룸 x=0.80 일자 확장 (지윤 님 사진 + 선택: "1F LUMIÈRE 스타터룸 동측 경계 벽(s2-east)을 오른쪽 x=0.8(zone:1f-s2 끝선)까지 밀어 스타터룸을 일자로 넓히기")
     — Day 1 스타터룸 동벽을 x=-4.90(동벽 서면)에서 x=0.80(명품관 서벽 `s3-west` 서면 = `zones.fashion.x1`)까지 5.70m 밀어, 스타터룸을 x -17.0~0.80 · z 4.35~13.5 (폭 17.8m · 162.87㎡ · ESC 웰 제외 144.57㎡) 한 칸 직사각형으로 넓혔다.
       · 동벽(두께 0.30m · x 0.80~1.10)은 이미 그 자리에 서 있는 `s3-west`(until 3)가 그대로 맡는다 → 종전 `s2-east`(until 2)와 같은 자리에 벽을 겹쳐 세우면 z-fighting·2단계 중복 해금(빈 해금)이 되므로 `s2-east` 는 `s3-west` 로 일원화(삭제).
       · 종전 가운데 복도( x -4.60~0.80 · z 2.20~13.20)는 이제 스타터룸 실내가 된다 → 복도 남쪽을 막던 `s2-center`(until 2)는 삭제, 로비 정면 개구부는 x -17.0~0.80(17.8m)로 열린다.
       · `s2-back`(매장 뒤쪽 1자 벽)은 서단 -17.55(외벽 안쪽 면) ~ 동단 0.80(`s3-west` 서면)까지 17.55m+0.80=18.35m 직선으로 연장 — 동단은 `s3-west` 서면과 빈틈·겹침 0 으로 맞닿고(벽 두께를 넘어 1.10까지 겹치지 않는다), 서단은 PR #51 그대로 `s2-west-outer` 몸통 안에 0.135m 물려 모서리 틈 0.
       · 로비 정면 파사드(`F1_FRONT_FACADE`) 서단도 -4.90 → 0.80: 파사드 첫 조각은 `s3-front`(x 0.80~7.00 · z 13.20~13.50)이고, 그 서면(x=0.80 · z 13.20~13.50)이 `s3-west` 서면(x=0.80)과 같은 평면이라 스타터룸 동벽이 z=4.35~13.50 까지 한 줄로 이어진다(돌출·틈 0).
       · 배치 구역(PR #49)도 실내 폭에 맞춰 x2 -4.9 → 0.80 (카운터 존 17.8×3.5=62.30㎡ · 설치 구역 17.8×5.65=100.57㎡ · 합 162.87㎡).
     — 2027-01-02 PR #54 [지윤 님 현장 제보 반영: "2일차되면서 옆에 확장을 했는데 뒤에까지 다 뚫리더라 · 벽을 한칸한칸씩 다 해야될듯"]
       종전에는 2단계(zone:1f-s2) 해금이 `s2-back` 과 함께 뒤쪽 북측 외곽 `s2-north-top`(z 2.20~2.50)까지 철거해, z<2.20 의 1F 뒤쪽 홀(상시 개통 구역 = 단계 0)로 그대로 뚫렸다.
       → 북측 외곽선(z 2.20~2.50) 세 장(`s2-north-top` · `s3-north` · `s4-north`)을 전부 until 4(1F 완료 단계)로 묶어 **2·3단계 해금 때는 뒤쪽 홀이 열리지 않는다**:
         · 2단계: 스타터룸 뒤쪽 뷰티 코너 밴드(z 2.50~4.35)만 열린다 — 북쪽은 `s2-north-top`(z 2.20~2.50)이 그대로 막고, 동쪽은 `s3-west`(until 3)가 막는다(한 칸만 열림).
         · 3단계: 명품관 서·중앙( x 0.80~7.00 )만 열린다 — 북쪽은 `s3-north`(until 4)가 그대로 막는다(한 칸만 열림).
         · 4단계(1F 완료): 북측 외곽선 3장이 한꺼번에 철거되어 1F 뒤쪽 홀과 이어진다.
       `s3-north` 가 until 4 로 옮겨지면서 `s3-west`(until 3)와 모서리가 겹치던 [0.80~1.10 × 2.20~2.50] 은 `s3-north` 가 맡고 `s3-west` 는 z 2.50~13.20 으로 줄여 맞댔다(겹침 0 · 틈 0).
       ※ 1F 전체를 1칸(구역)씩 더 잘게 나누는 '확장 1칸씩 별도 단계 분리'는 단계·가격·세이브 정책 변경이라 이 PR 범위 밖 → 후속 과제(보고서에 좌표 목록 명시). */
const F1_S1_ENCL  = { id: 'enclave',  x1: -17.0, x2: 0.8, z1: 4.35,  z2: 13.5 };       // 기본 스타터 룸 = 스타터 코너 남측 1자 오픈 매장(전면 17.8m · x2 = 동벽 s3-west 서면 0.80)
const F1_SPLIT_X = 7.0;                                                                  // 3단계(서·중앙) / 4단계(동측) 경계

// 단계 구역 — 1: 기본 스타터 룸(남측 1자 오픈 매장), 2: 스타터 코너 나머지(북측 밴드 · ESC 웰 제외), 3: 명품관 서·중앙, 4: 명품관 동측
export const F1_STAGE_ZONES = {
  1: [F1_S1_ENCL],
  2: [{ id: 'starter_rest', x1: L.zones.starter.x1, x2: L.zones.starter.x2, z1: L.zones.starter.z1, z2: L.zones.starter.z2 }],
  3: [{ id: 'fashion_w', x1: L.zones.fashion.x1, x2: F1_SPLIT_X, z1: L.zones.fashion.z1, z2: L.zones.fashion.z2 }],
  4: [{ id: 'fashion_e', x1: F1_SPLIT_X, x2: L.zones.fashion.x2, z1: L.zones.fashion.z1, z2: L.zones.fashion.z2 }],
};
export const F1_STAGE_SPLIT_X = F1_SPLIT_X;
export const F1_STAGE_ANCHORS = { enclave: F1_S1_ENCL, entrance: F1_S1_ENCL, wait: F1_S1_ENCL };

// 4단계 정의 — cost 는 잠정 기준(총액 35,000원 = 현행 EXPANSIONS.fashion 35,000원과 동일)
// 2027-01-02 PR #54 — 스타터룸 x=0.80 확장: 1단계 17.8×9.15−웰 18.3 = 144.57㎡ · 2단계 밴드 17.8×2.15−웰 4.3 = 33.97㎡ · 합계 296.06㎡
export const F1_STAGES = [
  { stage: 1, cost: 0, area: 144.57, areaDoc: 144.57, cumDoc: 144.57,
    label: '1F 1단계 · LUMIÈRE 스타터 룸',
    desc: 'LUMIÈRE 부티크 스타터 룸(1자 오픈 매장 · x -17.0~0.80 · 144.57㎡). 로비에 17.8m 전면이 통째로 열린 기본 개방 구역입니다.' },
  { stage: 2, cost: 10000, area: 33.97, areaDoc: 33.97, cumDoc: 178.54,
    label: '1F 2단계 · 뷰티 코너 확장',
    desc: '스타터룸 뒤쪽 뷰티 코너(33.97㎡)와 향수·카운터·테스터·쇼케이스·상담 가구 7종. 매장 뒤쪽 1자 경계 벽을 철거해 스타터 코너 전체(178.54㎡)를 엽니다. 뒤쪽 홀과 이어지는 북측 벽(z=2.20)은 그대로 남습니다.' },
  { stage: 3, cost: 15000, area: 70.06, areaDoc: 70.06, cumDoc: 248.60,
    label: '1F 3단계 · 명품관 서·중앙',
    desc: '명품관 서·중앙(70.06㎡)과 테스터·가방 가구 3종. bo_atelier 예약구역은 보존(비활성)됩니다. 북측 벽(z=2.20)은 그대로 남습니다.' },
  { stage: 4, cost: 10000, area: 47.46, areaDoc: 47.46, cumDoc: 296.06,
    label: '1F 4단계 · 명품관 동측',
    desc: '명품관 동측(47.46㎡) 개방 — 가방·쇼케이스·상담 가구 3종과 bo_atelier(명품 브랜드 입점). 1F 마지막 단계라 북측 경계 벽(z 2.20~2.50)도 함께 철거되어 1F 뒤쪽 홀과 이어집니다.' },
];

/* 1F 경계 벽(진짜 벽 0.30m 두께 · 높이 7.75m = 2F 천장까지) — until = 이 단계 이상에서 철거(충돌 비활성 + 벽 메시 철거).
   · rect [x1,x2,z1,z2] 는 벽이 차지하는 풋프린트(잠긴 구역 쪽에 세운다 — 열린 매장·로비 쪽 면이 경계선에 딱 맞는다).
   · 2027-01-02 PR #54 — 스타터룸 동벽을 x=0.80 으로 밀어 확장한 최종 배치(11장):
     · zone:1f-s2 (until 2 · 2장): 서측 외곽 `s2-west-outer` + 매장 뒤쪽 1자 경계 벽 `s2-back`(x -17.55~0.80).
       잠긴 2단계(뷰티 코너) = 뒤쪽 북측 밴드 [x -17.55~0.80 · z 2.20~4.35] 하나 — 사방(북 s2-north-top · 서 s2-west-outer · 동 s3-west · 남 s2-back)이 바닥→천장 벽으로 완전 밀폐된다.
     · zone:1f-s3 (until 3 · 2장): 동벽 `s3-west`(x 0.80~1.10 · z 2.50~13.20 — Day 1~2 스타터룸 동벽을 겸한다) + 전면 `s3-front`(x 0.80~7.00 · z 13.20~13.50).
     · zone:1f-s4 (until 4 · 7장): 명품관 동측(`s4-divider`·`s4-east`·`s4-front`·`s4-east-cap`) + 북측 외곽선(`s2-north-top`·`s3-north`·`s4-north`, z 2.20~2.50 · x -17.55~11.20).
     · 종전 `s2-east`(x -4.90~-4.60 · until 2)는 `s3-west` 와 같은 자리에 겹치게 되므로 삭제(일원화), 종전 가운데 복도 막이 `s2-center`(x -4.90~0.80 · z 13.20~13.50 · until 2)는 복도가 스타터룸 실내가 되면서 삭제.
     · 전면 벽 조각(`s3-front`·`s4-front`·`s4-east-cap`)은 모두 z [13.20~13.50] — 남면 z=13.50 한 줄. 세로 벽(`s3-west`·`s4-divider`·`s4-east`)은 전면 벽 북면 z=13.20 에서 빈틈 0 으로 맞닿는다(겹침 0).
       `s3-front` 서면(x=0.80 · z 13.20~13.50)은 `s3-west` 서면(x=0.80)과 같은 평면 → 스타터룸 동벽이 z=4.35~13.50 한 줄로 이어진다.
     · 2027-01-02 PR #54 [지윤 님 제보: "2일차되면서 옆에 확장을 했는데 뒤에까지 다 뚫리더라 · 벽을 한칸한칸씩 다 해야될듯"] — 북측 외곽선 3장(z 2.20~2.50)을 전부 until 4(1F 완료)로 묶었다:
       2단계는 밴드(z 2.50~4.35)만 · 3단계는 명품관 서·중앙(x 0.80~7.00)만 열리고, 뒤쪽 홀(z<2.20 · 단계 0 상시 구역)로는 4단계 전까지 뚫리지 않는다.
     · zone:1f-s4 확장(2027-01-02 2차): `s4-east-cap` — s4-front 동단(x 11.20)에서 1F 동측 외벽 내면(x 17.55)까지 z 13.20~13.50 으로 연장해
       로비 동쪽 끝(x 11.20~17.55)의 열린 통로를 4단계 전까지 완전히 막는다. Day 1~3 에는 로비→동측 띠→북측 홀 우회 진입 자체가 막히고,
       4단계에서 s4 벽과 함께 통째로 철거된다(B1·2F 에스컬레이터는 4단계 후에만 열리므로 충돌 0).
       → 로비 정면 파사드 = `s3-front` + `s4-front` + `s4-east-cap` = x 0.80~17.55 한 줄(빈틈 0).
     · 2027-01-02 PR #51(유지) — 서쪽 끝단: `s2-west-outer` x -17.715~-17.415 (동면 = 1F 서벽 필라스터 면 -17.415 · 외벽 안쪽 면 -17.55 에 0.135m 겹침 · 틈 0 · 돌출 0),
       `s2-back` 서단 -17.55 (외벽 안쪽 면). 모서리 상자·틈 0 원칙은 PR #54 에서도 그대로다(동단은 `s3-west` 서면 0.80 에서 빈틈·겹침 0).
   · 잠금 중에는 s3벽 ∪ s4벽 = 명품관 전체 외곽 박스, 3단계 해금 후에는 s4 벽만 남아 동측 칸을 닫는다. */
/* 1F 확장 가벽 정렬 기준면 (PR #51 단일 출처 · PR #54 에서 동측 기준선 추가) */
export const F1_WALL_T = 0.30;                              // 경계 벽 두께
export const F1_WEST_OUTER = L.floor.x1;                   // -17.55 · 1F 서측 외벽 안쪽 면
export const F1_WEST_PILASTER_FACE = -17.415;              // 서벽 플루티드 필라스터 바깥 면 = -17.55 + 0.055(off) + 0.03 + 0.05(반두께 0.10)
export const F1_WEST_WALL_FACE = F1_WEST_PILASTER_FACE - F1_WALL_T; // -17.715 · s2-west-outer 서면(외벽 두께 안)
export const F1_FACADE_FRONT_Z = 13.50;                    // 파사드 남면
export const F1_STARTER_EAST_X = 0.80;                     // PR #54 · 스타터룸 동측 기준선 = s3-west 서면 = zones.fashion.x1 = zone:1f-s2 끝선
export const F1_EAST_WALL_FACE = F1_STARTER_EAST_X + F1_WALL_T; // 1.10 · 동벽(s3-west) 동면
export const F1_NORTH_LINE_Z = 2.20;                       // 북측 외곽선(z 2.20~2.50) — 1F 완료(4단계)에서만 철거

export const F1_STAGE_BARRIERS = [
  // ── zone:1f-s2 — until 2 (2개): 매장 뒤쪽 1자 경계 벽 + 서측 외곽 (동벽은 s3-west 가 겸한다)
  { id: 's2-west-outer', section: '스타터 서측 외곽(매장 서벽 · 1F 외벽 필라스터 면 일치)', until: 2, rect: [-17.715, -17.415, 2.20, 13.50] },
  { id: 's2-back',       section: '매장 뒤쪽 1자 경계 벽(2단계 밴드 앞 · 서단 외벽 안쪽 면 ~ 동단 동벽 서면)', until: 2, rect: [-17.55, 0.80, 4.05, 4.35] },
  // ── zone:1f-s3 — until 3 (2개): 명품관 서·중앙 서벽(=스타터룸 동벽 겸용) + 전면
  { id: 's3-west',       section: '명품관 서측(중앙 통로 쪽 · 스타터룸 동벽 겸용)', until: 3, rect: [0.80, 1.10, 2.50, 13.20] },
  { id: 's3-front',      section: '명품관 서·중앙 전면',     until: 3, rect: [0.80, 7.00, 13.20, 13.50] },
  // ── 북측 외곽선 z 2.20~2.50 — until 4 (1F 완료 시에만 철거 · 2·3단계 해금이 뒤쪽 홀 z<2.20 으로 뚫리지 않는다)
  { id: 's2-north-top',  section: '스타터 북측 외곽(2단계 밴드 뒤 · 1F 완료 시 철거)', until: 4, rect: [-17.55, 0.80, 2.20, 2.50] },
  { id: 's3-north',      section: '명품관 서·중앙 북측(1F 완료 시 철거)', until: 4, rect: [0.80, 7.00, 2.20, 2.50] },
  { id: 's4-north',      section: '명품관 동측 북측',        until: 4, rect: [7.00, 11.20, 2.20, 2.50] },
  // ── zone:1f-s4 — until 4 (나머지 4개): 명품관 동측 칸막이·동측 외곽·전면·로비 동쪽 끝
  { id: 's4-divider',    section: '명품관 중앙 칸막이 x=7',  until: 4, rect: [7.00, 7.30, 2.20, 13.20] },
  { id: 's4-east',       section: '명품관 동측 외곽',        until: 4, rect: [10.90, 11.20, 2.20, 13.20] },
  { id: 's4-front',      section: '명품관 동측 전면',        until: 4, rect: [7.00, 11.20, 13.20, 13.50] },
  { id: 's4-east-cap',   section: '로비 동쪽 끝 봉쇄(동측 외벽까지)', until: 4, rect: [11.20, EAST_WALL_FACE['1F'], 13.20, 13.50] },
];

/* 1F 로비 정면 파사드 한 줄 (2027-01-02 · PR #51 → PR #54) — 딱 이 띠의 남면(z=13.50)을 expansion_walls.js 가 한 장의 연속 벽면으로 그린다(세로 이음새 0).
   · x 0.80(s3-front 서단 = 스타터룸 동벽 모서리) ~ 17.55(1F 동측 외벽 내면). 남면이 z=13.50 인 경계 벽 전부가 여기 속한다.
   · 파사드 안쪽 구간 경계(x 7.00·11.20)는 몰딩·본체를 맞대고 UV u 를 파사드 세계 x 로 이어 붙인다.
   · PR #54: 스타터룸이 x=0.80 까지 열려 파사드 첫 조각은 `s3-front`(x 0.80~7.00) — 종전 캡(s2-east 남단)·s2-center 조각은 없다. */
export const F1_FRONT_FACADE = Object.freeze({ x1: F1_STARTER_EAST_X, x2: EAST_WALL_FACE['1F'], z1: 13.20, z2: 13.50 });

/* 단계 가구 13종 — body(본체 AABB, 콜라이더) · access(접근 공간, 비충돌)
   좌표는 v2 §4 가구 좌표표 그대로. 신규 3D 모델 없이 기존 프리미티브로만 렌더한다.
   ※ MGD-1F-CLEANUP-001 (2027-01-01) — 1F 로비 최소 정돈: 판매 기능 없는 중복 장식 매대 3개를 제거했다.
     · LEATHER 카운터3 (1.70, 5.33) = 구 f3_counter3 · LEATHER 카운터2 (1.95, 11.33) = 구 f3_counter2
     · CHECKOUT (5.30, 11.28) = 구 f3_checkoutF — 결제 불가 장식인데 실제 DIORR 계산대 (4.16, 9.52) 바로 옆이라 계산대가 둘로 보였다.
     가방 1~3은 이미 z 2.5~3.0 한 줄이라 유지하고, 안내 키오스크 (4.95, 14.9)도 유지한다. 16종 → 13종(2단계 7 · 3단계 3 · 4단계 3). */
export const F1_STAGE_FURNITURE = [
  // 2단계 (7종)
  { id: 'f2_perfume1',  stage: 2, name: '향수1',     kind: 'display',  body: [-11.5, -9.1, 2.5, 2.95],   access: [[-11.5, -9.1, 2.95, 3.85]] },
  { id: 'f2_perfume2',  stage: 2, name: '향수2',     kind: 'display',  body: [-8.9, -6.5, 2.5, 2.95],    access: [[-8.9, -6.5, 2.95, 3.85]] },
  { id: 'f2_counter1',  stage: 2, name: '카운터1',   kind: 'counter',  body: [-6.3, -4.8, 2.5, 3.15],    access: [[-6.3, -4.8, 3.15, 4.05]] },
  { id: 'f2_tester1',   stage: 2, name: '테스터1',   kind: 'tester',   body: [-16.99, -16.09, 5.0, 6.8], access: [[-16.09, -15.19, 5.0, 6.8]] },
  { id: 'f2_showcase1', stage: 2, name: '쇼케이스1', kind: 'showcase', body: [-12.81, -12.26, 11.65, 12.85], access: [[-12.26, -11.36, 11.65, 12.85]] },
  { id: 'f2_desk1',     stage: 2, name: '상담1',     kind: 'desk',     body: [-9.9, -8.7, 11.6, 13.2],   access: [[-8.7, -7.8, 11.6, 13.2]] },
  { id: 'f2_tester2',   stage: 2, name: '테스터2',   kind: 'tester',   body: [-5.55, -4.65, 7.0, 8.8],  access: [[-4.65, -3.75, 7.0, 8.8]] },
  // 3단계 (6종)
  { id: 'f3_bag1',      stage: 3, name: '가방1',     kind: 'display',  body: [1.2, 3.6, 2.5, 3.0],      access: [[1.2, 3.6, 3.0, 3.9]] },
  { id: 'f3_bag2',      stage: 3, name: '가방2',     kind: 'display',  body: [3.8, 6.2, 2.5, 3.0],      access: [[3.8, 6.2, 3.0, 3.9]] },
  { id: 'f3_tester3',   stage: 3, name: '테스터3',   kind: 'tester',   body: [3.0, 4.8, 5.0, 5.9],      access: [[3.0, 4.8, 4.1, 5.0], [3.0, 4.8, 5.9, 6.8]] },
  // 4단계 (3종)
  { id: 'f4_bag3',      stage: 4, name: '가방3',     kind: 'display',  body: [7.4, 9.8, 2.5, 3.0],      access: [[7.4, 9.8, 3.0, 3.9]] },
  { id: 'f4_showcase2', stage: 4, name: '쇼케이스2', kind: 'showcase', body: [8.0, 9.2, 4.65, 5.2],     access: [[8.0, 9.2, 5.2, 6.1]] },
  { id: 'f4_desk2',     stage: 4, name: '상담2',     kind: 'desk',     body: [8.8, 10.4, 10.2, 11.4],   access: [[8.8, 10.4, 11.4, 12.3]] },
];

// 1F 도면의 점 (x,z)가 속한 단계 — 0 = 단계 구역 아님(1F 공용: 남측 홀·중앙 홀·뒤쪽 라운지 등), 1..4 = 해당 단계 구역
export function f1StageAt(x, z) {
  const st = L.zones.starter, fs = L.zones.fashion;
  if (x >= st.x1 && x <= st.x2 && z >= st.z1 && z <= st.z2) {
    for (const r of F1_STAGE_ZONES[1]) if (x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2) return 1;
    return 2;
  }
  if (x >= fs.x1 && x <= fs.x2 && z >= fs.z1 && z <= fs.z2) return x < F1_SPLIT_X ? 3 : 4;
  return 0;
}
// 단계 게이트 — 잠긴 단계 구역은 통행 불가(1F 레이어 0 전용)
export function f1StageGate(x, z, unlockedStage) {
  const s = f1StageAt(x, z);
  return s === 0 || s <= unlockedStage;
}

/* 세이브 → 1F 단계 단일 권위 복원(구세이브 이관 정책)
   · 신규 세이브(f1Stage 필드 있음): 저장된 단계 + legacy 그대로.
   · 구세이브 + zones.fashion=true (35,000원 결제) → stage4 완료권 무상 인정(legacy 'fashion', 추가 청구 0).
   · 구세이브 + fashion 미보유 → 기존 starter 권리 보존(legacy 'starter', unlocked 2 = 117.52㎡ 유지).
     ※ starter→stage2 매핑은 새 정책으로 확정한 것이 아니라 구세이브 권리 보존 처리다(정책 확정 시 별도 확인). */
export function f1UnlockedStatus(stage, legacy) {
  let st = Math.max(1, Math.min(F1_STAGES.length, Math.round(Number(stage)) || 1));
  if (legacy === 'fashion') st = Math.max(st, 4);
  else if (legacy === 'starter') st = Math.max(st, 2);
  return st;
}
export function resolveF1SaveState(d) {
  const hasF1 = !!(d && d.f1Stage != null && Number.isFinite(Number(d.f1Stage)));
  if (hasF1) {
    const stage = Math.max(1, Math.min(F1_STAGES.length, Math.round(Number(d.f1Stage))));
    const legacy = (d.f1Legacy === 'fashion' || d.f1Legacy === 'starter') ? d.f1Legacy : null;
    return { f1Stage: stage, f1Legacy: legacy, unlocked: f1UnlockedStatus(stage, legacy), source: 'field' };
  }
  if (d && d.zones && d.zones.fashion) return { f1Stage: 4, f1Legacy: 'fashion', unlocked: 4, source: 'legacy-fashion' };
  return { f1Stage: 1, f1Legacy: 'starter', unlocked: 2, source: 'legacy-starter' };
}


/* ==========================================================================================
   MGD-EXPANSION-WALL-001 (Phase 1) — 미해금 가벽 포인트 (2027-01-02)
   · 해금 단위(포인트)마다 독립된 가벽 ID·콜라이더·개폐 상태를 가진다.
     - floor:*  : 층 잠금 — B1 · B2 · 2F · 3F · 4F · 5F 각각 따로 열린다
     - zone:*   : 1F 단계 구역 — 뷰티 확장(s2) · 명품관 서·중앙(s3) · 명품관 동측(s4)
   · 상태는 저장하지 않고 G.floors · G.zones · f1Stage 에서 매번 계산한다(SAVE_VERSION=2 유지 · 새 세이브 필드 0).
   · 좌표는 월드 m. 렌더(병합 가벽)는 js/expansion_walls.js, 충돌·길찾기 게이트는 여기 정의를 단일 출처로 쓴다. */
export const EXPANSION_WALL_POINTS = [
  { id: 'zone:1f-s2', kind: 'zone',  target: '1f-s2', order: 1, name: '1F 뷰티 확장',       title: '1F BEAUTY',       sub: '뷰티 코너 확장',      ownerFloor: '1F' },
  { id: 'zone:1f-s3', kind: 'zone',  target: '1f-s3', order: 2, name: '1F 명품관 서·중앙',   title: '1F LUXURY WEST',  sub: '명품관 서·중앙',      ownerFloor: '1F' },
  { id: 'zone:1f-s4', kind: 'zone',  target: '1f-s4', order: 3, name: '1F 명품관 동측',      title: '1F LUXURY EAST',  sub: '명품관 동측',         ownerFloor: '1F' },
  { id: 'floor:B2',   kind: 'floor', target: 'B2',    order: 4, name: 'B2 지하 주차장',      title: 'B2 PARKING',      sub: '지하 주차장',         ownerFloor: '1F' },
  { id: 'floor:B1',   kind: 'floor', target: 'B1',    order: 5, name: 'B1 식품관',          title: 'B1 FOOD HALL',    sub: '식품관 · 푸드코트',   ownerFloor: '1F' },
  { id: 'floor:2F',   kind: 'floor', target: '2F',    order: 6, name: '2F 패션관',          title: '2F FASHION',      sub: '패션관',              ownerFloor: '1F' },
  { id: 'floor:3F',   kind: 'floor', target: '3F',    order: 7, name: '3F 리빙·가전관',      title: '3F LIVING',       sub: '리빙·가전관',         ownerFloor: '3F' },
  { id: 'floor:4F',   kind: 'floor', target: '4F',    order: 8, name: '4F 컬처·키즈관',      title: '4F CULTURE',      sub: '컬처·키즈관',         ownerFloor: '4F' },
  { id: 'floor:5F',   kind: 'floor', target: '5F',    order: 9, name: '5F 영화관·VIP',       title: '5F CINEMA',       sub: '영화관·VIP 라운지',   ownerFloor: '5F' },
];

/* 선행 해금 포인트 — 모두 열려야 그 포인트가 "다음 해금" 대상이 된다. */
export const EXPANSION_WALL_REQUIRES = {
  'zone:1f-s2': [],
  'zone:1f-s3': ['zone:1f-s2'],
  'zone:1f-s4': ['zone:1f-s3'],
  'floor:B2': [],
  'floor:B1': ['zone:1f-s4'],     // 기존 EXPANSIONS.b1 requires: ['fashion'] = 1F 4단계 완료
  'floor:2F': ['zone:1f-s4'],     // 기존 EXPANSIONS.floor2 requires: ['fashion']
  'floor:3F': ['floor:2F'],
  'floor:4F': ['floor:3F'],
  'floor:5F': ['floor:4F'],
};

/* 벽 포인트 하나가 지금 열려 있는가 — state = { floors, zones, f1Unlocked } */
export function expansionWallOpen(id, state) {
  const st = state || {};
  const floors = st.floors || {};
  const zones = st.zones || {};
  const f1 = Math.max(1, Math.min(F1_STAGES.length, Math.round(Number(st.f1Unlocked) || 1)));
  switch (id) {
    case 'zone:1f-s2': return f1 >= 2;
    case 'zone:1f-s3': return f1 >= 3;
    case 'zone:1f-s4': return f1 >= 4;
    case 'floor:B1': return !!(floors.B1 && zones.b1);
    case 'floor:B2': return !!(floors.B2 || zones.b2);
    case 'floor:2F': return !!(floors['2F'] && zones.floor2);
    case 'floor:3F': return !!(floors['3F'] && zones.floor3);
    case 'floor:4F': return !!(floors['4F'] && zones.floor4);
    case 'floor:5F': return !!(floors['5F'] && zones.floor5);
    default: return true;
  }
}

/* 다음에 열 수 있는(잠겨 있고 선행 조건이 모두 충족된) 포인트 ID 목록 */
export function expansionNextPoints(state) {
  const open = (id) => expansionWallOpen(id, state);
  const out = [];
  for (const p of EXPANSION_WALL_POINTS) {
    if (open(p.id)) continue;
    const req = EXPANSION_WALL_REQUIRES[p.id] || [];
    if (req.every(open)) out.push(p.id);
  }
  return out;
}

/* 길찾기 레이어 ↔ 가벽 포인트 — 잠긴 층은 레이어 전체가 통행 불가(NavWorld.layerGate) */
export function expansionLayerOpen(ly, state) {
  if (ly === 0) return true;                                   // 1F — 단계 구역 게이트(l0Gate)가 따로 막는다
  if (ly === 1 || ly === 2) return expansionWallOpen('floor:2F', state);    // 2F · 1F↔2F 램프
  if (ly === -1 || ly === 7) return expansionWallOpen('floor:B1', state);   // B1 · 1F↔B1 램프
  if (ly === -2 || ly === 6) return expansionWallOpen('floor:B2', state);   // B2 · 야외↔B2 경사로
  if (ly === 3) return expansionWallOpen('floor:3F', state);
  if (ly === 4) return expansionWallOpen('floor:4F', state);
  if (ly === 5) return expansionWallOpen('floor:5F', state);
  return true;
}

/* 미해금 가벽 콜라이더 (월드 m · x 좌우 대칭).
   · 2027-01-02 스타터룸 완전 밀폐: 1F 구역(zone:1f-s2/s3/s4)의 경계 벽 콜라이더는 F1_STAGE_BARRIERS(두께 0.30m 벽)를
     buildF1Stage 가 그대로 등록한다. 여기에는 층 단위(floor:*) 콜라이더만 둔다.
   · B1: 램프(레이어 7) 전체 + B1 양쪽 웰 하차구. 1F(floor 0) 항목 2개는 스케줄러가 항상 비활성으로 둔다
     — 잠금 중에는 에스컬레이터·바닥 구멍을 아예 숨기고 대리석 슬래브로 덮기 때문에 1F 에 막을 것이 없다.
   · B2: 광장 쪽 경사로 입구(1F 레이어 0) + 경사로(레이어 6) 전체 + B2 착지대(레이어 -2)
   · 2F: 1F 승차구·2F 하차구 게이트는 buildShaft 의 W.floor2Gate(4개)가 막고, 여기엔 2F 엘리베이터 문 앞만 둔다
   · 3F~5F: 엘리베이터 문 앞(그 층 자체가 잠겨 있어 진입로가 없다 — 논리 포인트·게이트 완결용) */
export const EXPANSION_WALL_COLLIDERS = {
  'floor:B1': [
    { x1: -15.10, x2: -12.90, z1: 1.54, z2: 2.85, floor: 0 },
    { x1: 12.90, x2: 15.10, z1: 12.95, z2: 14.31, floor: 0 },
    { x1: -15.10, x2: -12.90, z1: 1.55, z2: 14.30, floor: 7 },
    { x1: 12.90, x2: 15.10, z1: 1.55, z2: 14.30, floor: 7 },
    { x1: -15.10, x2: -12.90, z1: 12.95, z2: 14.31, floor: -1 },
    { x1: 12.90, x2: 15.10, z1: 1.54, z2: 2.85, floor: -1 },
  ],
  'floor:B2': [
    { x1: 18.25, x2: 22.90, z1: 25.50, z2: 26.70, floor: 0 },
    { x1: 18.00, x2: 23.00, z1: 8.90, z2: 25.90, floor: 6 },
    { x1: 17.00, x2: 22.80, z1: 8.85, z2: 9.75, floor: -2 },
  ],
  'floor:2F': [
    { x1: -16.70, x2: -16.20, z1: -3.45, z2: -1.55, floor: 1 },
  ],
  'floor:3F': [{ x1: -16.70, x2: -16.20, z1: -3.45, z2: -1.55, floor: 3 }],
  'floor:4F': [{ x1: -16.70, x2: -16.20, z1: -3.45, z2: -1.55, floor: 4 }],
  'floor:5F': [{ x1: -16.70, x2: -16.20, z1: -3.45, z2: -1.55, floor: 5 }],
};

/* 가벽 시각 스펙 — rect [x1,x2,z1,z2] (두께 = 짧은 변), floor = 붙는 층 그룹, h = 높이, y0 = 바닥 기준.
   kind:'stageBarriers' 는 F1_STAGE_BARRIERS 중 until 이 같은 경계 벽을 그 포인트로 병합한다(두께 0.30m · 높이 7.75m).
   badge = 그 포인트가 "다음 해금(NEXT · OPEN SOON)"일 때 띄우는 금색 배지 앵커(월드 m · +z 면).
   · 2027-01-02 스타터룸 완전 밀폐: 1F 구역(s2·s3·s4)은 1F 로비 천장(임시 천장 7.70 · 2F 천장 7.75)까지
     꽉 차는 두께 0.30m 웜화이트 석고 경계 벽(H1F_CEIL = 7.75)으로 세운다.
   · floor:B1 · floor:2F 는 벽 대신 에스컬레이터 세트 + 바닥 구멍(+대리석 덮개) 표시를 토글한다(rects 없음).
   · plaques = 벽면에 붙는 작은 안내판(가로:세로 2:1 · w = 가로 폭 m · ry = 면 방향, 0=+z · π/2=+x · -π/2=-x · π=-z). */
export const EXPANSION_WALL_H1F_CEIL = 7.75;
export const EXPANSION_WALL_PANELS = {
  'zone:1f-s2': { kind: 'stageBarriers', until: 2, floor: '1F', h: 7.75, badge: { x: -14.2, y: 2.17, z: 4.362 },
    plaques: [{ x: -14.6, y: 1.42, z: 4.362, ry: 0, w: 1.3 }, { x: -5.35, y: 1.42, z: 4.362, ry: 0, w: 0.7 }] },
  'zone:1f-s3': { kind: 'stageBarriers', until: 3, floor: '1F', h: 7.75, badge: { x: 3.9, y: 2.17, z: 13.512 },
    plaques: [{ x: 3.9, y: 1.42, z: 13.512, ry: 0, w: 1.3 }, { x: 0.788, y: 1.42, z: 7.0, ry: -Math.PI / 2, w: 1.3 }] },
  'zone:1f-s4': { kind: 'stageBarriers', until: 4, floor: '1F', h: 7.75, badge: { x: 9.1, y: 2.17, z: 13.512 },
    plaques: [{ x: 9.1, y: 1.42, z: 13.512, ry: 0, w: 1.3 }, { x: 11.212, y: 1.42, z: 7.0, ry: Math.PI / 2, w: 1.3 }] },
  'floor:B1': { rects: [], floor: '1F', h: 0, badge: null, plaques: [] },
  'floor:B2': { rects: [[18.25, 22.90, 25.50, 25.80]], floor: '1F', h: 3.66, badge: { x: 20.5, y: 2.86, z: 25.812 },
    plaques: [{ x: 20.5, y: 1.55, z: 25.812, ry: 0, w: 1.05 }] },
  'floor:2F': { rects: [], floor: '1F', h: 0, badge: null, plaques: [] },
  'floor:3F': { rects: [[-16.62, -16.48, -3.43, -1.57]], floor: '3F', h: 2.55, badge: null,
    plaques: [{ x: -16.468, y: 1.42, z: -2.5, ry: Math.PI / 2, w: 0.9 }] },
  'floor:4F': { rects: [[-16.62, -16.48, -3.43, -1.57]], floor: '4F', h: 2.55, badge: null,
    plaques: [{ x: -16.468, y: 1.42, z: -2.5, ry: Math.PI / 2, w: 0.9 }] },
  'floor:5F': { rects: [[-16.62, -16.48, -3.43, -1.57]], floor: '5F', h: 2.55, badge: null,
    plaques: [{ x: -16.468, y: 1.42, z: -2.5, ry: Math.PI / 2, w: 0.9 }] },
};

/* 구세이브 호환 — floors/zones 가 없는 세이브도 기본값으로 안전 보정.
   · 1F 는 항상 열림. 나머지 층은 floors 또는 대응 zones 중 하나라도 참이면 둘 다 참으로 맞춘다(불일치 보정).
   · B1 이 열려 있지 않으면 food 구역(false) — 기존 P0 추가발견 B(B1 계약 전 food 비활성) 유지.
   · 반환값의 zones.fashion 은 자리표시(false) — 실제 값은 applySave 의 f1DeriveZones() 가 f1Stage 로 채운다. */
export function normalizeExpansionFlags(d) {
  const f = (d && d.floors && typeof d.floors === 'object') ? d.floors : {};
  const z = (d && d.zones && typeof d.zones === 'object') ? d.zones : {};
  const floors = {
    '1F': true,
    '2F': !!(f['2F'] || z.floor2),
    '3F': !!(f['3F'] || z.floor3),
    '4F': !!(f['4F'] || z.floor4),
    '5F': !!(f['5F'] || z.floor5),
    'B1': !!(f.B1 || z.b1),
    'B2': !!(f.B2 || z.b2),
  };
  const b1 = floors.B1;
  const zones = {
    starter: z.starter !== false,
    fashion: false,
    food: b1,
    floor2: floors['2F'], floor3: floors['3F'], floor4: floors['4F'], floor5: floors['5F'],
    b1,
    b2: floors.B2,
  };
  return { floors, zones };
}

/* ================= MGD-WAREHOUSE-001 Phase 1 — 1F 서측 하역장 · 층별 공용 창고 =================
   단일 좌표 권위: pathfind.js(inRegion 1F 서측 확장) · warehouse.js(슬롯·상태) · warehouse_world.js(외관·InstancedMesh) · 테스트.
   · 1F 하역장(dock): 기존 포장광장 서측 (-12.0, 22.5) — 12자리(4열×3행), 데크 윗면 surfaceY 0.16m(파렛트 데크 기준).
   · Claude CTO #255: 기존 보행 영역이 x -9.3 에서 끝나 그 자리(0/12)를 걸어갈 수 없었다 → walk 확장.
     동쪽 끝을 -8.8 로 두어 정문 앞 보도 띠(x > -9.3)와 0.5m 겹친다 — 격자·연속 이동 모두 실제로 연결된다.
     (남벽·화분·정문 볼라드·압축함은 콜라이더가 막는다.)
   · 층별 공용 창고(depot): 1F·2F·B1·3F·4F·5F 각 1곳 — Phase 1 은 1F 하역장만 월드·배송 활성(activeP1),
     나머지 층은 상태 슬롯·직배송 훅(Phase 2 월드·운반 직원)까지 데이터로만 관리한다. */
export const LOADING_DOCK = Object.freeze({
  id: 'dock-1F', floor: 0, floorId: '1F',
  cx: -12.0, cz: 22.5,
  surfaceY: 0.16,                    // 야외 석재 데크(두께 0.16) 윗면 = loading_pallet 데크 상면(0.160m)과 같은 기준
  walk: Object.freeze({ x1: -14.4, x2: -8.8, z1: 20.45, z2: 24.4 }),
  cols: 4, rows: 3, pitchX: 0.76, pitchZ: 0.70, capacity: 12,
  // 빈 박스 재활용 압축함 — 하역장 북측(건물 남벽 옆) 수거 거점
  recycler: Object.freeze({
    x: -13.75, z: 21.0, w: 0.9, d: 0.88,
    collider: Object.freeze({ x1: -14.2, x2: -13.3, z1: 20.56, z2: 21.44 }),
    stand: Object.freeze({ x: -13.1, z: 21.95 }),
  }),
});

export const FLOOR_DEPOTS = Object.freeze({
  0: Object.freeze({ floor: 0, floorId: '1F', id: 'dock-1F', kind: 'dock', cx: LOADING_DOCK.cx, cz: LOADING_DOCK.cz,
    surfaceY: LOADING_DOCK.surfaceY, cols: LOADING_DOCK.cols, rows: LOADING_DOCK.rows, pitchX: LOADING_DOCK.pitchX, pitchZ: LOADING_DOCK.pitchZ,
    capacity: 12, activeP1: true }),
  1: Object.freeze({ floor: 1, floorId: '2F', id: 'depot-2F', kind: 'depot', cx: -15.0, cz: 0.0,
    surfaceY: floorY(1), cols: 3, rows: 2, pitchX: 0.70, pitchZ: 0.72, capacity: 6, activeP1: false }),
  '-1': Object.freeze({ floor: -1, floorId: 'B1', id: 'depot-B1', kind: 'depot', cx: -9.0, cz: -2.5,
    surfaceY: floorY(-1), cols: 3, rows: 2, pitchX: 0.70, pitchZ: 0.72, capacity: 6, activeP1: false }),
  3: Object.freeze({ floor: 3, floorId: '3F', id: 'depot-3F', kind: 'depot', cx: -14.5, cz: -5.0,
    surfaceY: floorY(3), cols: 3, rows: 2, pitchX: 0.70, pitchZ: 0.72, capacity: 6, activeP1: false }),
  4: Object.freeze({ floor: 4, floorId: '4F', id: 'depot-4F', kind: 'depot', cx: -15.0, cz: 0.5,
    surfaceY: floorY(4), cols: 3, rows: 2, pitchX: 0.70, pitchZ: 0.72, capacity: 6, activeP1: false }),
  5: Object.freeze({ floor: 5, floorId: '5F', id: 'depot-5F', kind: 'depot', cx: -14.0, cz: -0.5,
    surfaceY: floorY(5), cols: 3, rows: 2, pitchX: 0.70, pitchZ: 0.72, capacity: 6, activeP1: false }),
});
export const DEPOT_FLOORS = Object.keys(FLOOR_DEPOTS).map(Number);
export function depotDef(floor) { return FLOOR_DEPOTS[floor] || FLOOR_DEPOTS[0]; }
export function depotByFloorId(floorId) {
  for (const k of DEPOT_FLOORS) if (FLOOR_DEPOTS[k].floorId === floorId) return FLOOR_DEPOTS[k];
  return FLOOR_DEPOTS[0];
}
export function inLoadingDockWalk(x, z) {
  const w = LOADING_DOCK.walk;
  return x > w.x1 && x < w.x2 && z > w.z1 && z < w.z2;
}
/* 슬롯 인덱스 → 월드 좌표 (y = 데크·바닥 윗면 surfaceY). 행 우선(row-major): index = row*cols + col */
export function depotSlotWorld(floor, index) {
  const d = depotDef(floor);
  const i = Math.max(0, Math.min(d.capacity - 1, index | 0));
  const col = i % d.cols, row = Math.floor(i / d.cols);
  return {
    x: +(d.cx + (col - (d.cols - 1) / 2) * d.pitchX).toFixed(3),
    z: +(d.cz + (row - (d.rows - 1) / 2) * d.pitchZ).toFixed(3),
    y: d.surfaceY,
  };
}
