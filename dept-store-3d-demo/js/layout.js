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
    counter: { w: 0.95, d: 0.5, offX: 0.55, offZ: 1.32 },
    rack: { w: 1.15, d: 0.42, inX: 0.62, inZ: 0.46, h: 2.02 },
    shelfInset: 1.28,      // 진열 벽이 랙 쪽에서 비워 두는 폭
    shelfEndPad: 0.16,     // 진열 벽 오른쪽 여백
    standZ: 0.92,          // 손님이 진열대를 보는 위치
    customerZ: 1.35,       // 카운เตอร์ 앞 손님 위치 (부스 앞면 기준)
    cashierZ: 0.60,        // 캐셔가 카운터 뒤에 서는 위치 (부스 앞면 기준)
    queueGap: 0.8,
    queueMax: 2,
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
  const counterLocal = { x: cs * (w / 2 + M.counter.offX), z: d / 2 + M.counter.offZ };
  const rackLocal = { x: -cs * (w / 2 - M.rack.inX), z: -d / 2 + M.rack.inZ };
  const cashierLocal = { x: cs * (w / 2 + M.counter.offX), z: d / 2 + M.cashierZ };
  const customerLocal = { x: cs * (w / 2 + M.counter.offX), z: d / 2 + M.customerZ };
  const standLocal = { x: cs * 0.15, z: d / 2 + M.standZ };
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
    player: localToWorld(cfg, counterLocal.x, counterLocal.z - 0.72),
    stand: localToWorld(cfg, standLocal.x, standLocal.z),
    queue,
    // 월드 AABB 크기 (회전 90° 단위)
    cw: isVertical ? M.counter.d : M.counter.w,
    cd: isVertical ? M.counter.w : M.counter.d,
    floor: fl,
  };
}
