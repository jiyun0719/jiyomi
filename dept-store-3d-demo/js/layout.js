// 건물 배치 상수 — store.js와 game.js·floors.js가 함께 쓴다.
export const L = {
  floor: { x1: -13, x2: 13, z1: -15, z2: 15, h1: 4.0, h2: 7.75, slabZMax: 1.5 },
  stair: { x1: 8.6, x2: 12.6, z1: 1.5, z2: 10.0, rise: 4.0, width: 4.0 },
  door: { x1: -4.4, x2: 4.4, z: 15, h: 3.6 },
  zones: {
    starter: { x1: -12.6, x2: -3.4, z1: 1.6, z2: 10.0, name: '1F 스타터 코너' },
    fashion: { x1: 0.6, x2: 8.3, z1: 1.6, z2: 10.0, name: '1F 명품관' },
    food: { x1: -12.6, x2: 12.6, z1: -14.0, z2: 0.0, name: '1F 델리·카페' },
    floor2: { x1: -12.6, x2: 12.6, z1: -14.0, z2: 1.5, name: '2F 패션관' },
    staffRoom: { x1: -12.6, x2: -8.8, z1: 10.2, z2: 14.6, name: '직원휴게실' },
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
  atrium: { x1: -4.2, x2: 2.8, z1: -8.8, z2: -2.0 },
  parking: {
    x1: -19.5, x2: 19.5, z1: 15.3, z2: 27.2,
    laneZ: 26.2, roadZ: 31.5, walkZ: 15.9,
    // 정문 앞 분수 광장에는 주차 칸을 두지 않는다 — 분수대와 겹침 방지
    bays: (() => {
      const out = [];
      const xs = [-17.1, -14.2, -11.3, -8.6, 8.6, 11.3, 14.2, 17.1];
      xs.forEach((x, i) => {
        out.push({ x, z: 18.0, dir: 1, idx: i });
        out.push({ x, z: 23.6, dir: -1, idx: i + 100 });
      });
      return out;
    })(),
  },
  breakRoom: { x1: -12.6, x2: -8.8, z1: 10.2, z2: 14.6 },
};

/* ================= 천장 개구부 ================= */
// 천장 조명 스트립·격자 바는 이 구멍들 위를 지나면 안 된다(허공에 뜬 막대가 된다).
//   아트리움 보이드 · 계단(에스컬레이터) 개구부 — 모든 층 공통 좌표.
export const CEIL_HOLES = [
  { x1: -4.2, x2: 2.8, z1: -8.8, z2: -2.0 },   // 1F 아트리움(2F까지 뚫린 보이드)
  { x1: 8.6, x2: 12.6, z1: 1.5, z2: 10.0 },    // 계단·에스컬레이터 개구부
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
export const STAIR_RUN = L.stair.z2 - L.stair.z1;
export const FACE_YAW = { S: 0, N: Math.PI, W: -Math.PI / 2, E: Math.PI / 2 };

export function rampY(z) {
  const t = (L.stair.z2 - z) / STAIR_RUN;
  return Math.max(0, Math.min(1, t)) * STAIR_RISE;
}
export function inRamp(x, z) {
  return x > L.stair.x1 + 0.05 && x < L.stair.x2 - 0.05 && z > L.stair.z1 + 0.05 && z < L.stair.z2 - 0.05;
}
export function surfaceY(x, z, floor) {
  const c = floor === null || floor === undefined ? 0 : floor;
  if (c === 2 || ((c === 0 || c === 1) && inRamp(x, z))) return rampY(z);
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
  const queue = [];
  for (let i = 0; i < M.queueMax; i++) {
    queue.push(localToWorld(cfg, customerLocal.x, customerLocal.z + (i + 1) * M.queueGap));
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
