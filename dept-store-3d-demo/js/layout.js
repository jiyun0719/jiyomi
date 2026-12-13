// 건물 배치 상수 — store.js와 game.js가 함께 쓴다.
export const L = {
  floor: { x1: -13, x2: 13, z1: -15, z2: 15, h1: 4.0, h2: 7.75, slabZMax: 1.5 },
  stair: { x1: 8.6, x2: 12.6, z1: 1.5, z2: 10.0, rise: 4.0, width: 4.0 },
  door: { x1: -2.2, x2: 2.2, z: 15, h: 3.2 },
  zones: {
    starter: { x1: -12.6, x2: -3.4, z1: 1.6, z2: 10.0, name: '1F 스타터 코너' },
    fashion: { x1: 0.6, x2: 8.3, z1: 1.6, z2: 10.0, name: '1F 패션·잡화관' },
    food: { x1: -12.6, x2: 12.6, z1: -14.0, z2: 0.0, name: '1F 푸드코트' },
    floor2: { x1: -12.6, x2: 12.6, z1: -14.0, z2: 1.5, name: '2F 리빙·라이프스타일관' },
    staffRoom: { x1: -12.6, x2: -8.8, z1: 10.2, z2: 14.6, name: '직원휴게실' },
  },
  registers: [
    {
      id: 'r1', kind: 'staff', label: '1번 계산대', cx: -8.1, cz: 7.0, w: 4.6, d: 1.0,
      beltZ: 7.0, beltX1: -10.12, beltX2: -6.08, beltY: 0.95,
      player: { x: -8.1, z: 5.55 }, customer: { x: -8.1, z: 8.15 }, faceYaw: 0,
      queueStart: 9.05, queueGap: 1.05, queueMax: 6, zone: 'starter',
    },
    {
      id: 'r2', kind: 'staff', label: '2번 계산대', cx: 3.4, cz: 11.7, w: 3.6, d: 1.0,
      beltZ: 11.7, beltX1: 1.9, beltX2: 4.9, beltY: 0.95,
      player: { x: 3.4, z: 10.3 }, customer: { x: 3.4, z: 12.7 }, faceYaw: 0,
      queueStart: 13.6, queueGap: 1.0, queueMax: 2, zone: 'lobby',
    },
    {
      id: 'k1', kind: 'self', label: '셀프 계산대 1', cx: 8.2, cz: 11.6, w: 1.2, d: 1.1,
      beltZ: 11.45, beltX1: 7.7, beltX2: 8.7, beltY: 1.02,
      player: { x: 8.2, z: 13.0 }, customer: { x: 8.2, z: 12.6 }, faceYaw: Math.PI,
      queueStart: 13.6, queueGap: 1.0, queueMax: 2, zone: 'lobby',
    },
    {
      id: 'k2', kind: 'self', label: '셀프 계산대 2', cx: 10.9, cz: 11.6, w: 1.2, d: 1.1,
      beltZ: 11.45, beltX1: 10.4, beltX2: 11.4, beltY: 1.02,
      player: { x: 10.9, z: 13.0 }, customer: { x: 10.9, z: 12.6 }, faceYaw: Math.PI,
      queueStart: 13.6, queueGap: 1.0, queueMax: 2, zone: 'lobby',
    },
  ],
  parking: {
    x1: -19.5, x2: 19.5, z1: 15.3, z2: 27.2,
    laneZ: 26.2, roadZ: 31.5, walkZ: 15.9,
    bays: (() => {
      const out = [];
      const xs = [-17.1, -14.2, -11.3, -8.4, -5.5, -2.6, 2.6, 5.5, 8.4, 11.3, 14.2, 17.1];
      xs.forEach((x, i) => {
        out.push({ x, z: 18.0, dir: 1, idx: i });
        out.push({ x, z: 23.6, dir: -1, idx: i + 100 });
      });
      return out;
    })(),
  },
  deliveryPad: { x: -4.6, z: 4.5, w: 2.0, d: 2.2 },
  breakRoom: { x1: -12.6, x2: -8.8, z1: 10.2, z2: 14.6 },
};

export const STAIR_RISE = L.stair.rise;
export const STAIR_RUN = L.stair.z2 - L.stair.z1;

export function rampY(z) {
  const t = (L.stair.z2 - z) / STAIR_RUN;
  return Math.max(0, Math.min(1, t)) * STAIR_RISE;
}
export function inRamp(x, z) {
  return x > L.stair.x1 + 0.05 && x < L.stair.x2 - 0.05 && z > L.stair.z1 + 0.05 && z < L.stair.z2 - 0.05;
}
export function surfaceY(x, z, floor) {
  if (inRamp(x, z)) return rampY(z);
  return floor === 1 ? L.floor.h1 : 0;
}
