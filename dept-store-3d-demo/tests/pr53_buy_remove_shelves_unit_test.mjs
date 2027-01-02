/* PR #53 — 1F 스타터룸(LUMIÈRE) 매대 추가 구매 · 회수(철거) 확장 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr53_buy_remove_shelves_unit_test.mjs

   A. 카탈로그·환급 규칙 — 3종(진열 스탠드 15,000 · 아일랜드 매대 28,000 · 2단 진열장 36,000) · 회수 환급률 70% ·
      스탠드 거리 · 기본 매대 환급 0
   B. 추가 매대 구매 판정(순수) — 설치 구역(안쪽) OK · 카운터 존(SUBZONE) · 잠긴 구역(ZONE) · 겹침(OVERLAP) ·
      손님·직원 자리(ANCHOR) · 길찾기 끊김(PATH) · 잔액 부족(FUNDS) · 90° 회전 · 알 수 없는 종류
   C. 회수(철거) 판정(순수) — 70% 환불 · 기본 매대 환급 0 · 계산대 회수 불가(REGISTER) · 최소 1개 매대(LAST_UNIT) ·
      재고 남음(STOCK) 가드 · 없는 대상(NOT_FOUND) · 입력 불변
   D. 세이브/복원(순수) — 추가·회수 직렬화 → 해석 왕복 · 구세이브 호환 · 깨진 항목만 버림 · 매대 0개 removed 무시 ·
      PR #48/#49 기존 배치 복원 무영향
   E. 소스 배선 — placement.js/게임.js/store.js/index.html/css · store.js 빌더가 new THREE.Mesh 추가 0 (T7 불변) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const plSrc = read('js/placement.js');
const gameSrc = read('js/game.js');
const storeSrc = read('js/store.js');
const html = read('index.html');
const css = read('css/style.css');
const P = await import(url.pathToFileURL(path.join(root, 'js', 'placement.js')).href);

const DSP = P.PLACE_ZONES.display;
const CTR = P.PLACE_ZONES.counter;

/* ================= A. 카탈로그·환급 규칙 ================= */
test('A1. 추가 매대 카탈로그 3종 — 이름·가격·크기·칸수·기본 상품·70% 환급액', () => {
  assert.equal(P.ADDED_SHELF_REFUND_RATE, 0.7);
  const list = P.ADDED_SHELF_LIST;
  assert.equal(list.length, 3);
  assert.deepEqual(list.map((s) => s.id), ['stand', 'table', 'tier']);
  assert.deepEqual(list.map((s) => s.price), [15000, 28000, 36000]);
  assert.deepEqual(list.map((s) => s.slots), [6, 8, 10]);
  assert.deepEqual(list.map((s) => P.addedShelfRefund(s.id)), [10500, 19600, 25200]);
  assert.deepEqual(list.map((s) => s.tier), ['handcream', 'cleanser', 'perfume']);
  for (const s of list) {
    assert.ok(s.name.includes('LUMIÈRE') && s.desc.length > 0, `${s.id} 이름·설명`);
    assert.ok(s.w > 0.5 && s.d > 0.4 && s.height > 0.8, `${s.id} 크기`);
    // 설치 구역(안쪽 · 12.1m × 5.65m) 안에 기본 배치 가능한 크기
    assert.ok(s.w < DSP.x2 - DSP.x1 - 1 && s.d < DSP.z2 - DSP.z1 - 1, `${s.id} 설치 구역 크기`);
    assert.equal(P.shelfRefund(s.price, true), P.addedShelfRefund(s.id));
  }
  assert.equal(P.ADDED_SHELF_CATALOG.sofa, undefined);
  assert.equal(P.addedShelfPrice('sofa'), 0);
  assert.equal(P.addedShelfRefund('sofa'), 0);
});

test('A2. 스탠드 거리·기본 매대 환급 — standDist=d/2+0.62 · 기본 아일랜드 환급 0', () => {
  assert.ok(Math.abs(P.shelfStandDist(P.ADDED_SHELF_CATALOG.stand) - 0.93) < 1e-9);
  assert.ok(Math.abs(P.shelfStandDist(P.ADDED_SHELF_CATALOG.table) - 1.24) < 1e-9);
  assert.ok(Math.abs(P.shelfStandDist(P.ADDED_SHELF_CATALOG.tier) - 0.95) < 1e-9);
  assert.equal(P.shelfStandDist({ d: 1.0 }), 1.12, 'standGap 없으면 기본 0.62');
  assert.equal(P.shelfRefund(28000, false), 0, '기본 매대는 환급 없음');
  assert.equal(P.shelfRefund(28000, true), 19600);
  assert.equal(P.shelfRefund(0, true), 0);
  assert.equal(P.DEFAULT_ISLAND_ID, 'shelf:bo_lum_island');
  assert.equal(P.DEFAULT_REGISTER_ID, 'reg:c_bo_lum');
  assert.ok(P.ADDED_SHELF_PREFIX === 'shelf:add:');
});

/* ================= B. 추가 매대 구매 판정(순수) ================= */
/* 방 실측 콜라이더(PR #48/#49 브라우저 실측값) — 벽면 진열장 · 아일랜드 · 옆 파티션 · 계산대 · 외곽 벽 */
const ROOM_COLLIDERS = [
  { x1: -11.4, x2: -5.8, z1: 4.45, z2: 5.48, tag: 'booth-display' },
  { x1: -9.72, x2: -7.48, z1: 6.7, z2: 8.14, tag: 'island' },
  { x1: -11.4, x2: -11.3, z1: 4.5, z2: 6.2, tag: 'side-w' },
  { x1: -5.9, x2: -5.8, z1: 4.5, z2: 6.2, tag: 'side-e' },
  { x1: -11.32, x2: -10.33, z1: 10.74, z2: 11.28, tag: 'register' },
  { x1: -17.4, x2: -17.0, z1: 4.0, z2: 14.0, tag: 'west-wall' },
  { x1: -4.9, x2: -4.3, z1: 4.0, z2: 14.0, tag: 'east-wall' },
  { x1: -17.4, x2: -4.3, z1: 4.0, z2: 4.35, tag: 'back-wall' },
];
const ROOM_GRID = { nx: 56, nz: 44, x1: -18, z1: 2, cell: 0.5 };   // x -18..10 · z 2..24 (정문 매트 포함)
function roomBlocked() {
  const b = new Uint8Array(ROOM_GRID.nx * ROOM_GRID.nz);
  for (const c of ROOM_COLLIDERS) P.stampRectOnGrid(b, ROOM_GRID, [c], 0.26);
  return b;
}
const REG_ANCHORS = [
  { x: -10.82, z: 11.66 }, { x: -10.82, z: 10.34 }, { x: -10.82, z: 12.51 }, { x: -10.82, z: 13.36 }, { x: -10.82, z: 14.21 },
];
const OTHER_ANCHORS = [...REG_ANCHORS, { x: -8.6, z: 8.64 }];
const roomOpts = (over = {}) => ({
  type: 'stand', money: 80000, x: -14.0, z: 7.5, rot: 0,
  colliders: ROOM_COLLIDERS, zones: P.unlockedStageRects(1),
  grid: ROOM_GRID, radius: 0.26, blocked: roomBlocked(),
  otherAnchors: OTHER_ANCHORS, door: P.PLACE_DOOR_MAT, ...over,
});

test('B1. 구매 성공 — 설치 구역 서쪽 빈 자리 3종 모두 OK · 가격·환급·발자국·스탠드 좌표', () => {
  const st = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -14.0, z: 7.5, rot: 0 }));
  assert.equal(st.ok, true); assert.equal(st.code, 'OK');
  assert.equal(st.price, 15000); assert.equal(st.refund, 10500);
  assert.ok(Math.abs(st.rect.x1 - (-14.75)) < 1e-9 && Math.abs(st.rect.x2 - (-13.25)) < 1e-9);
  assert.ok(Math.abs(st.rect.z1 - 7.19) < 1e-9 && Math.abs(st.rect.z2 - 7.81) < 1e-9);
  assert.ok(Math.abs(st.stand.x - (-14.0)) < 1e-9 && Math.abs(st.stand.z - 8.43) < 1e-9, '스탠드 = 매대 정면 +0.93m');
  const tb = P.evaluateAddedShelfPurchase(roomOpts({ type: 'table', x: -14.0, z: 6.0, rot: 0 }));
  assert.equal(tb.ok, true); assert.equal(tb.price, 28000); assert.equal(tb.refund, 19600);
  assert.ok(Math.abs(tb.stand.z - 7.24) < 1e-9);
  const tr = P.evaluateAddedShelfPurchase(roomOpts({ type: 'tier', x: -14.2, z: 8.7, rot: 0 }));
  assert.equal(tr.ok, true); assert.equal(tr.price, 36000); assert.equal(tr.refund, 25200);
  assert.ok(Math.abs(tr.stand.z - 9.65) < 1e-9);
});

test('B2. 구매 거절 — 카운터 존(SUBZONE) · 잠긴 구역(ZONE)', () => {
  const sub = P.evaluateAddedShelfPurchase(roomOpts({ type: 'table', x: -8.0, z: 11.5, rot: 0 }));
  assert.equal(sub.ok, false); assert.equal(sub.code, 'SUBZONE');
  assert.equal(sub.reason, P.PLACE_SUBZONE.shelf.reject);
  assert.equal(sub.reason, '매대는 안쪽 설치 구역에 배치할 수 있어요');
  const zone = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -8.0, z: 3.0, rot: 0 }));
  assert.equal(zone.ok, false); assert.equal(zone.code, 'ZONE');
  assert.equal(zone.reason, P.PLACE_REASON.ZONE);
  // 해금 1단계 구역 밖(동쪽) → ZONE
  const east = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -3.0, z: 7.5, rot: 0 }));
  assert.equal(east.code, 'ZONE');
});

test('B3. 구매 거절 — 겹침(OVERLAP): 기본 아일랜드·벽면 진열장·계산대', () => {
  const isl = P.evaluateAddedShelfPurchase(roomOpts({ type: 'table', x: -8.6, z: 7.42, rot: 0 }));
  assert.equal(isl.ok, false); assert.equal(isl.code, 'OVERLAP'); assert.equal(isl.reason, P.PLACE_REASON.OVERLAP);
  const wall = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -9.0, z: 5.2, rot: 0 }));
  assert.equal(wall.code, 'OVERLAP');
  // 카운터 존은 SUBZONE 이 먼저라 계산대 겹침까지 가지 않는다(검사 순서 유지)
  const reg = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -10.8, z: 11.0, rot: 0 }));
  assert.equal(reg.code, 'SUBZONE');
});

test('B4. 구매 거절 — 손님·직원 자리(ANCHOR): 내 스탠드가 막힘 / 다른 매대 스탠드를 덮음', () => {
  // 스탠드 지점(-8.6, 7.08)이 아일랜드 콜라이더 안 → ANCHOR
  const a1 = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -8.6, z: 6.15, rot: 0 }));
  assert.equal(a1.ok, false); assert.equal(a1.code, 'ANCHOR'); assert.equal(a1.reason, P.PLACE_REASON.ANCHOR);
  // 후보 발자국이 기본 아일랜드의 스탠드(-8.6, 8.64)를 덮음 → ANCHOR
  const a2 = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -8.6, z: 8.85, rot: 0 }));
  assert.equal(a2.code, 'ANCHOR');
  // 계산대 손님 자리 근처(다른 앵커) — 자리 자체가 후보 발자국 안이면 ANCHOR
  const a3 = P.evaluateAddedShelfPurchase(roomOpts({
    type: 'stand', x: -10.82, z: 12.2, rot: 0, colliders: [{ x1: -20, x2: 0, z1: 0, z2: 10.2, tag: 'test-front' }],
    zones: [CTR, DSP], otherAnchors: [],
  }));
  assert.equal(a3.code, 'SUBZONE', '카운터 존은 SUBZONE 우선');
});

test('B5. 구매 거절 — 잔액 부족(FUNDS) · 잔액 정확히 같으면 OK · 지오메트리 거절이 잔액보다 먼저', () => {
  const poor = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', money: 14999 }));
  assert.equal(poor.ok, false); assert.equal(poor.code, 'FUNDS');
  assert.match(poor.reason, /잔고가 부족합니다/);
  assert.equal(poor.price, 15000); assert.equal(poor.refund, 10500);
  const exact = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', money: 15000 }));
  assert.equal(exact.ok, true);
  const tierPoor = P.evaluateAddedShelfPurchase(roomOpts({ type: 'tier', money: 35999, x: -14.2, z: 8.7 }));
  assert.equal(tierPoor.code, 'FUNDS');
  assert.equal(tierPoor.price, 36000);
  // 잔액 0이어도 자리가 나쁘면 배치 사유가 먼저
  const both = P.evaluateAddedShelfPurchase(roomOpts({ type: 'table', x: -8.0, z: 11.5, rot: 0, money: 0 }));
  assert.equal(both.code, 'SUBZONE');
  const nanMoney = P.evaluateAddedShelfPurchase(roomOpts({ money: NaN }));
  assert.equal(nanMoney.code, 'FUNDS');
});

test('B6. 90° 회전 — 발자국 가로·세로 교환 · 스탠드가 회전 방향(+x)으로 이동 · 스탠드 yaw', () => {
  const r1 = P.evaluateAddedShelfPurchase(roomOpts({ type: 'table', x: -14.0, z: 7.0, rot: 1 }));
  assert.equal(r1.ok, true);
  assert.ok(Math.abs(r1.rect.w - 1.24) < 1e-9 && Math.abs(r1.rect.d - 2.14) < 1e-9, 'rot1 → 가로·세로 교환');
  assert.ok(Math.abs(r1.stand.x - (-12.76)) < 1e-9 && Math.abs(r1.stand.z - 7.0) < 1e-9);
  assert.ok(Math.abs(r1.stand.yaw - (Math.PI / 2 + Math.PI)) < 1e-9);
  const r3 = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -14.0, z: 7.5, rot: 3 }));
  assert.equal(r3.ok, true);
  assert.ok(Math.abs(r3.stand.x - (-14.93)) < 1e-9, 'rot3 → 스탠드가 -x 쪽');
  const r4 = P.evaluateAddedShelfPurchase(roomOpts({ type: 'stand', x: -14.0, z: 7.5, rot: 4 }));
  assert.deepEqual([r4.rect.w, r4.rect.d], [1.5, 0.62], 'rot 4 = 0 정규화');
});

test('B7. 구매 거절 — 길찾기 끊김(PATH): 좁은 통로를 매대로 막으면 안쪽 손님 자리 도달 불가', () => {
  // 합성 방: 통로 x -15..-13 · z 2..7 (2m) + 남쪽 방 x -17..-11 · z 7..10.5, 정문 (-14, 9.2)
  const CG = { nx: 16, nz: 20, x1: -18, z1: 1, cell: 0.5 };
  const corridorBlocked = () => {
    const b = new Uint8Array(CG.nx * CG.nz).fill(1);
    for (let j = 0; j < CG.nz; j++) for (let i = 0; i < CG.nx; i++) {
      const x = CG.x1 + (i + 0.5) * CG.cell, z = CG.z1 + (j + 0.5) * CG.cell;
      const corridor = (x > -15.0 && x < -13.0 && z > 2.0 && z < 7.0);
      const chamber = (x > -17.0 && x < -11.0 && z > 7.0 && z < 10.5);
      if (corridor || chamber) b[j * CG.nx + i] = 0;
    }
    return b;
  };
  const corr = (over = {}) => ({
    type: 'stand', money: 80000, x: -14.0, z: 8.8, rot: 0,
    colliders: [], zones: P.unlockedStageRects(1), grid: CG, radius: 0.26, blocked: corridorBlocked(),
    otherAnchors: [{ x: -14.0, z: 3.0 }], door: { x: -14.0, z: 9.2 }, ...over,
  });
  // 남쪽 방에 놓으면 통로가 열린 채 → OK
  const ok = P.evaluateAddedShelfPurchase(corr());
  assert.equal(ok.ok, true); assert.equal(ok.code, 'OK');
  // 통로 한가운데(x -14, z 5.5)를 막으면 안쪽 손님 자리(-14, 3.0) 도달 불가 → PATH
  const blocked = P.evaluateAddedShelfPurchase(corr({ x: -14.0, z: 5.5 }));
  assert.equal(blocked.ok, false); assert.equal(blocked.code, 'PATH');
  assert.equal(blocked.reason, P.PLACE_REASON.PATH);
  // 통로에 놓여도 스탠드가 정문 쪽(남쪽)에 있어 손님 자리는 닿지만, 다른 앵커가 안쪽이라 막힌다 — 앵커가 없으면 OK
  const noOther = P.evaluateAddedShelfPurchase(corr({ x: -14.0, z: 5.5, otherAnchors: [] }));
  assert.equal(noOther.code, 'OK');
});

test('B8. 구매 판정 — 알 수 없는 종류(UNKNOWN_TYPE) · 기본값 방어 · 결과에 spec/stand 포함', () => {
  const unk = P.evaluateAddedShelfPurchase(roomOpts({ type: 'sofa' }));
  assert.equal(unk.ok, false); assert.equal(unk.code, 'UNKNOWN_TYPE');
  assert.equal(unk.price, 0); assert.equal(unk.refund, 0);
  assert.equal(P.evaluateAddedShelfPurchase(null).code, 'UNKNOWN_TYPE');
  const ok = P.evaluateAddedShelfPurchase(roomOpts());
  assert.equal(ok.spec.id, 'stand');
  assert.ok(ok.stand && typeof ok.stand.x === 'number' && typeof ok.stand.yaw === 'number');
  assert.equal(ok.code, 'OK'); assert.equal(ok.reason, '');
});

/* ================= C. 회수(철거) 판정(순수) ================= */
const ISL_UNIT = { id: 'shelf:bo_lum_island', kind: 'shelf', added: false, price: 0, stock: 0, removed: false };
const REG_UNIT = { id: 'reg:c_bo_lum', kind: 'register', added: false, price: 0, stock: 0, removed: false };
const mkAdded = (type, n, over = {}) => ({
  id: `shelf:add:${type}_${n}`, kind: 'shelf', added: true, type,
  price: P.addedShelfPrice(type), stock: 0, removed: false, ...over,
});

test('C1. 최소 1개 매대 가드(LAST_UNIT) · 계산대 회수 불가(REGISTER)', () => {
  // 기본 아일랜드 매대 하나뿐 → 회수 불가
  const only = P.quoteShelfRemoval(ISL_UNIT, [ISL_UNIT]);
  assert.equal(only.ok, false); assert.equal(only.code, 'LAST_UNIT');
  assert.equal(only.reason, P.SHELF_REMOVE_REASON.LAST_UNIT);
  assert.match(only.reason, /마지막 매대/);
  // 계산대는 언제나 회수 불가
  const reg = P.quoteShelfRemoval(REG_UNIT, [ISL_UNIT, mkAdded('stand', 1)]);
  assert.equal(reg.ok, false); assert.equal(reg.code, 'REGISTER');
  assert.match(reg.reason, /계산대는 회수할 수 없어요/);
  // 매대가 아니거나 없는 대상
  assert.equal(P.quoteShelfRemoval(null, [ISL_UNIT]).code, 'NOT_FOUND');
  assert.equal(P.quoteShelfRemoval({ id: 'x', kind: 'other' }, [ISL_UNIT]).code, 'NOT_FOUND');
});

test('C2. 추가 매대 회수 — 구매가의 70% 환불 · 기본 매대 회수 — 환급 0', () => {
  const stand = mkAdded('stand', 1), table = mkAdded('table', 1), tier = mkAdded('tier', 1);
  const units = [ISL_UNIT, stand, table, tier];
  const qs = P.quoteShelfRemoval(stand, units);
  assert.equal(qs.ok, true); assert.equal(qs.code, 'OK'); assert.equal(qs.refund, 10500); assert.equal(qs.price, 15000);
  assert.equal(P.quoteShelfRemoval(table, units).refund, 19600);
  assert.equal(P.quoteShelfRemoval(tier, units).refund, 25200);
  // 기본 아일랜드 매대 — 추가 매대가 하나라도 있으면 철거 가능하지만 환급은 0
  const qi = P.quoteShelfRemoval(ISL_UNIT, units);
  assert.equal(qi.ok, true); assert.equal(qi.refund, 0); assert.equal(qi.price, 0);
  // 다른 매대 유닛이 removed 로 남아 있으면 활성 매대 수에 세지 않는다 → 마지막 매대라 회수 불가
  const qOnlyRemovedOther = P.quoteShelfRemoval(stand, [stand, mkAdded('table', 1, { removed: true })]);
  assert.equal(qOnlyRemovedOther.ok, false); assert.equal(qOnlyRemovedOther.code, 'LAST_UNIT');
  const last = P.quoteShelfRemoval(stand, [{ ...ISL_UNIT, removed: true }, stand]);
  assert.equal(last.ok, false); assert.equal(last.code, 'LAST_UNIT');
});

test('C3. 재고 가드(STOCK) — 진열 상품이 남은 매대는 회수 불가(추가·기본 모두)', () => {
  const stand = mkAdded('stand', 1), other = mkAdded('table', 1);
  const stocked = { ...stand, stock: 2 };
  const q = P.quoteShelfRemoval(stocked, [ISL_UNIT, stocked, other]);
  assert.equal(q.ok, false); assert.equal(q.code, 'STOCK');
  assert.equal(q.reason, P.SHELF_REMOVE_REASON.STOCK);
  assert.equal(q.refund, 0);
  // 기본 아일랜드에 재고가 있으면 추가 매대가 있어도 철거 불가
  const islStocked = { ...ISL_UNIT, stock: 1 };
  assert.equal(P.quoteShelfRemoval(islStocked, [islStocked, stand]).code, 'STOCK');
  // 재고 0이면 OK
  assert.equal(P.quoteShelfRemoval({ ...stocked, stock: 0 }, [ISL_UNIT, stand, other]).ok, true);
});

test('C4. 회수 판정은 입력을 변경하지 않는다 · type 만 있어도 가격 복원', () => {
  const stand = mkAdded('stand', 1);
  delete stand.price;   // price 누락돼도 type 으로 가격 복원
  const units = [ISL_UNIT, stand];
  const snapshot = JSON.stringify(units);
  const q = P.quoteShelfRemoval(stand, units);
  assert.equal(q.ok, true); assert.equal(q.price, 15000); assert.equal(q.refund, 10500);
  assert.equal(JSON.stringify(units), snapshot, '입력 불변');
});

/* ================= D. 세이브/복원(순수) ================= */
test('D1. buildAddedShelvesSave — 추가 매대(x,z,rot 3자리)와 회수한 기본 매대를 직렬화', () => {
  const units = [
    REG_UNIT,
    { ...ISL_UNIT, removed: true },
    { id: 'shelf:add:stand_1', added: true, type: 'stand', x: -14.0004, z: 7.5, rot: 0 },
    { id: 'shelf:add:tier_1', added: true, type: 'tier', x: -14.2, z: 8.7, rot: 5 },
  ];
  const out = P.buildAddedShelvesSave(units);
  assert.deepEqual(out.added, [
    { id: 'shelf:add:stand_1', type: 'stand', x: -14.0, z: 7.5, rot: 0 },
    { id: 'shelf:add:tier_1', type: 'tier', x: -14.2, z: 8.7, rot: 1 },
  ]);
  assert.deepEqual(out.removed, ['shelf:bo_lum_island']);
  assert.deepEqual(P.buildAddedShelvesSave([]), { added: [], removed: [] });
  assert.deepEqual(P.buildAddedShelvesSave(undefined), { added: [], removed: [] });
});

test('D2. 구세이브 호환 — placement 필드 없음 · PR #48/#49 세이브(added/removed 없음)는 빈 목록', () => {
  assert.deepEqual(P.resolveAddedShelvesSave(undefined), { added: [], removed: [], dropped: 0 });
  assert.deepEqual(P.resolveAddedShelvesSave(null), { added: [], removed: [], dropped: 0 });
  const legacy = { v: 1, units: { 'reg:c_bo_lum': { x: -10.825, z: 11.01, rot: 0 }, 'shelf:bo_lum_island': { x: -8.6, z: 7.42, rot: 0 } } };
  assert.deepEqual(P.resolveAddedShelvesSave(legacy), { added: [], removed: [], dropped: 0 });
  assert.deepEqual(P.resolveAddedShelvesSave({ v: 1, units: {}, added: 'nope', removed: 3 }), { added: [], removed: [], dropped: 0 });
});

test('D3. 세이브 왕복 — 직렬화 → 해석 그대로 복원(추가 2종 + 기본 매대 회수)', () => {
  const units = [
    ISL_UNIT,
    { ...ISL_UNIT, removed: true },
    { id: 'shelf:add:stand_1', added: true, type: 'stand', x: -14.0, z: 7.5, rot: 0 },
    { id: 'shelf:add:table_1', added: true, type: 'table', x: -14.0, z: 6.0, rot: 1 },
  ];
  const saved = P.buildAddedShelvesSave(units);
  const res = P.resolveAddedShelvesSave({ v: 1, units: {}, ...saved });
  assert.equal(res.dropped, 0);
  assert.deepEqual(res.added, [
    { id: 'shelf:add:stand_1', type: 'stand', x: -14.0, z: 7.5, rot: 0 },
    { id: 'shelf:add:table_1', type: 'table', x: -14.0, z: 6.0, rot: 1 },
  ]);
  assert.deepEqual(res.removed, ['shelf:bo_lum_island']);
});

test('D4. 깨진 저장값 — 해당 항목만 버리고(dropped) 정상 항목은 살린다', () => {
  const res = P.resolveAddedShelvesSave({ added: [
    { id: 'shelf:add:stand_1', type: 'stand', x: -14.0, z: 7.5, rot: 0 },     // 정상
    { id: 'shelf:add:stand_1', type: 'stand', x: -14.2, z: 8.7, rot: 0 },     // 중복 id
    { id: 'shelf:add:stand_2', type: 'sofa', x: -14.0, z: 7.5, rot: 0 },      // 없는 종류
    { id: 'bad-prefix', type: 'stand', x: -14.0, z: 7.5, rot: 0 },            // id 형식
    { id: 'shelf:add:table_1', type: 'table', x: -8.0, z: 11.5, rot: 0 },     // 카운터 존(설치 구역 밖)
    { id: 'shelf:add:tier_1', type: 'tier', x: 'NaN', z: 8.7, rot: 0 },       // 좌표 깨짐
    null,
  ], removed: ['shelf:bo_lum_island', 'reg:c_bo_lum'] });
  assert.equal(res.added.length, 1);
  assert.equal(res.added[0].id, 'shelf:add:stand_1');
  assert.equal(res.dropped, 6);
  assert.deepEqual(res.removed, ['shelf:bo_lum_island'], '기본 아일랜드만 인정(계산대 id 무시)');
});

test('D5. 매대 0개 상태 금지 — removed 만 있고 살아남는 추가 매대가 없으면 removed 무시', () => {
  assert.deepEqual(P.resolveAddedShelvesSave({ added: [], removed: ['shelf:bo_lum_island'] }), { added: [], removed: [], dropped: 0 });
  assert.deepEqual(P.resolveAddedShelvesSave({ removed: ['shelf:bo_lum_island'] }), { added: [], removed: [], dropped: 0 });
  // 추가 매대가 있던 세이브라도 전부 깨져서 떨어지면 removed 도 무시
  const res = P.resolveAddedShelvesSave({ added: [{ id: 'shelf:add:table_1', type: 'table', x: 5, z: 5, rot: 0 }], removed: ['shelf:bo_lum_island'] });
  assert.equal(res.added.length, 0); assert.equal(res.dropped, 1); assert.deepEqual(res.removed, []);
});

test('D6. PR #48/#49 기존 배치 복원 무영향 — added/removed 필드가 있어도 기본 유닛 복원 결과 동일', () => {
  const REG_HOME = { x: -10.825, z: 11.01, rot: 0 }, ISL_HOME = { x: -8.6, z: 7.42, rot: 0 };
  const defs = [
    { id: 'reg:c_bo_lum', home: REG_HOME, w: 0.99, d: 0.54, zone: CTR },
    { id: 'shelf:bo_lum_island', home: ISL_HOME, w: 2.24, d: 1.44, zone: DSP },
  ];
  const data = {
    v: 1,
    units: {
      'reg:c_bo_lum': { x: -6.75, z: 11.5, rot: 0 },
      'shelf:bo_lum_island': { x: -10.0, z: 7.0, rot: 1 },
      'shelf:add:stand_1': { x: -14.0, z: 7.5, rot: 0 },
    },
    added: [{ id: 'shelf:add:stand_1', type: 'stand', x: -14.0, z: 7.5, rot: 0 }],
    removed: [],
  };
  const rep = [];
  const tr = P.resolvePlacementSave(data, defs, rep);
  assert.deepEqual(tr['reg:c_bo_lum'], { x: -6.75, z: 11.5, rot: 0 });
  assert.deepEqual(tr['shelf:bo_lum_island'], { x: -10.0, z: 7.0, rot: 1 });
  assert.equal(rep.length, 0);
  assert.equal(Object.keys(tr).length, 2, 'defs 에 없는 추가 매대 키는 섞이지 않는다');
});

/* ================= E. 소스 배선 ================= */
test('E1. placement.js — PR #53 순수 규칙·런타임 함수·내보내기', () => {
  assert.match(plSrc, /export const ADDED_SHELF_REFUND_RATE = 0\.7;/);
  assert.match(plSrc, /export const ADDED_SHELF_CATALOG = Object\.freeze\(\{/);
  assert.match(plSrc, /export function evaluateAddedShelfPurchase\(opts\) \{/);
  assert.match(plSrc, /export function quoteShelfRemoval\(target, shelfUnits\) \{/);
  assert.match(plSrc, /export function buildAddedShelvesSave\(units\) \{/);
  assert.match(plSrc, /export function resolveAddedShelvesSave\(data\) \{/);
  assert.match(plSrc, /function startBuy\(type\) \{/);
  assert.match(plSrc, /function cancelBuy\(silent\) \{/);
  assert.match(plSrc, /function commitBuy\(\) \{/);
  assert.match(plSrc, /function removeAimed\(\) \{/);
  assert.match(plSrc, /function restoreShelves\(data\) \{/);
  assert.match(plSrc, /function serializeShelves\(\) \{/);
  assert.match(plSrc, /function updateBuyPreview\(\) \{/);
  assert.match(plSrc, /function applyDefaultRemoval\(unit, on\) \{/);
  assert.match(plSrc, /function destroyAddedUnit\(unit, silent\) \{/);
  assert.match(plSrc, /startBuy, cancelBuy, removeAimed, shopCatalog, shopState, evaluateBuyAt, serializeShelves, restoreShelves, shelvesInfo,/);
  // 구매 확정에서 spendCash·buildShelf 사용 · 실패 시 환급 롤백
  assert.match(plSrc, /const spent = chargeMoney\(ev\.price, `매대 구매 \$\{spec\.name\}`\);/);
  assert.match(plSrc, /built = ctx\.buildShelf\(spec, id\);/);
  assert.match(plSrc, /refundMoney\(spent, `매대 구매 취소 \$\{spec\.name\}`\);/);
  // 회수: 70% 환급·기본 매대 환급 없음 · markSaveNow
  assert.match(plSrc, /if \(wasAdded\) destroyAddedUnit\(u, false\);\n    else applyDefaultRemoval\(u, true\);/);
  assert.match(plSrc, /if \(refundWanted > 0\) refund = refundMoney\(refundWanted, `매대 회수 \$\{label\}`\);/);
  assert.match(plSrc, /구매가의 70% <b>\$\{won\(refund\)\}<\/b> 환급/);
  // 세이브: restore 안에서 restoreShelves 호출 · removed 콜라이더 재활성 방지
  assert.match(plSrc, /restoreShelves\(data\);/);
  assert.match(plSrc, /if \(u\.removed\) continue;/);
  assert.match(plSrc, /for \(const u of state\.units\) if \(!u\.added && u\.removed\) applyDefaultRemoval\(u, true\);/);
  // 기본 배치 초기화: 추가 매대 전액 환급 철거(사용자 초기화만) + 회수한 기본 매대 복구
  assert.match(plSrc, /if \(!silent && price > 0\) refundTotal \+= refundMoney\(price, `기본 배치 초기화 \$\{label\}`\);/);
  assert.match(plSrc, /추가 매대 \$\{removedAdded\}개 철거\(전액 \$\{won\(refundTotal\)\} 환급\)/);
  // 기존 PR #48/#49 문구·검사 순서 보존 확인(회귀)
  assert.equal(P.PLACE_HINT_MAIN, '배치 모드 · 클릭/E 들기·놓기 · R 회전 · Esc 취소 · B 종료');
  assert.ok(P.PLACE_SUBZONE.shelf.reject.includes('안쪽 설치 구역'));
});

test('E2. game.js — 매대 상점 패널·구매/회수 키·저장/복원 훅·ctx 연결', () => {
  assert.match(gameSrc, /import \{ buildStore, setEslPriceLookup, refreshEslCards, buildAddedShelf \} from '\.\/store\.js';/);
  assert.match(gameSrc, /if \(code === 'KeyX'\) \{ e\.preventDefault\(\); if \(!e\.repeat\) PL\.removeAimed\(\); return; \}   \/\/ PR #53/);
  assert.match(gameSrc, /\$\('placeShopList'\)\.addEventListener\('click', \(e\) => \{[\s\S]{0,220}?PL\.startBuy\(b\.dataset\.shelfBuy\);/);
  assert.match(gameSrc, /\$\('placeRemove'\)\.addEventListener\('click', \(e\) => \{[\s\S]{0,140}?PL\.removeAimed\(\); updateHoverUI\(\);/);
  assert.match(gameSrc, /if \(data\.placement && PL && typeof PL\.serializeShelves === 'function'\) Object\.assign\(data\.placement, PL\.serializeShelves\(\)\);/);
  assert.match(gameSrc, /try \{ if \(typeof PL !== 'undefined' && PL && typeof PL\.restoreShelves === 'function'\) PL\.restoreShelves\(d\.placement\); \} catch \(e\) \{ console\.warn\('\[placement\] restoreShelves', e\); \}/);
  assert.match(gameSrc, /spendCash: \(kind, amount, note\) => spendCash\(kind, amount, note\),/);
  assert.match(gameSrc, /gainCash: \(kind, amount, note\) => gainCash\(kind, amount, note\),/);
  assert.match(gameSrc, /buildShelf: \(spec, id\) => buildAddedShelf\(W, spec, id\),/);
  assert.match(gameSrc, /const shop = \$\('placeShop'\); if \(shop\) shop\.classList\.toggle\('hidden', !on\);/);
  assert.match(gameSrc, /function renderPlaceShop\(\) \{/);
  assert.match(gameSrc, /function syncPlaceShopUI\(hv\) \{/);
  assert.match(gameSrc, /syncPlaceShopUI\(hv\);   \/\/ PR #53/);
  assert.match(gameSrc, /placementBuyEvaluate\(type, x, z, rot\) \{ return PL \? PL\.evaluateBuyAt\(type, x, z, rot\) : null; \},/);
  assert.match(gameSrc, /placementShelves\(\) \{ return PL \? PL\.shelvesInfo\(\) : null; \},/);
  assert.match(gameSrc, /placementShelfChecks\(\) \{/);
  // 기존 PR #48/#49 배치 훅이 그대로 남아 있다
  assert.match(gameSrc, /placementState\(\) \{ return PL \? PL\.stateInfo\(\) : null; \},/);
  assert.match(gameSrc, /placementZones\(\) \{ return PL \? PL\.zoneInfo\(\) : null; \},/);
});

test('E3. store.js buildAddedShelf — 기존 makeShelfObj·addBox·signPlane 재사용 · new THREE.Mesh 추가 0(lighting_tone T7 불변)', () => {
  assert.match(storeSrc, /export function buildAddedShelf\(W, spec, id\) \{/);
  assert.match(storeSrc, /const shelf = makeShelfObj\(W, rig, \{\n    id, boothId: 'bo_lum', brand: 'lumiere'/);
  assert.match(storeSrc, /shelf\.added = true;\n  shelf\.type = spec\.id;\n  shelf\.price = spec\.price;/);
  assert.match(storeSrc, /kind: 'added-shelf' \}\);/);
  assert.match(storeSrc, /if \(booth && Array\.isArray\(booth\.shelves\)\) booth\.shelves\.push\(shelf\);/);
  const start = storeSrc.indexOf('export function buildAddedShelf(W, spec, id) {');
  const end = storeSrc.indexOf('\n}\n', start);
  assert.ok(start > 0 && end > start);
  const body = storeSrc.slice(start, end);
  assert.equal(body.includes('new THREE.Mesh('), false, '빌더 안 new THREE.Mesh 생성자 0 (T7 카운트 유지)');
  assert.ok(body.includes('addBox(rig,'), '기존 addBox 헬퍼 재사용');
  assert.ok(body.includes('signPlane('), '기존 signPlane 헬퍼 재사용');
  assert.equal(body.includes('mountGLB('), false, '신규 GLB 의존 없음');
  // 생성자 절대 수 불변 (T7: store.js Mesh 149 — PR #58 이후 기준 · game.js 48)
  assert.equal((storeSrc.match(/new THREE\.Mesh\(/g) || []).length, 149);
  assert.equal((gameSrc.match(/new THREE\.Mesh\(/g) || []).length, 48);
});

test('E4. index.html·css — 매대 상점 패널(#placeShop) · 회수 버튼(#placeRemove) · 반응형 스타일', () => {
  assert.match(html, /<div id="placeShop" class="place-shop hidden" aria-label="매대 상점">/);
  assert.match(html, /<div id="placeShopList" class="ps-list"><\/div>/);
  assert.match(html, /<button id="placeRemove" class="mini-btn ps-remove" type="button" disabled>매대 회수 <kbd>X<\/kbd><\/button>/);
  assert.match(html, /<span id="placeRemoveInfo">/);
  assert.match(html, /<div class="ps-head"><b>매대 상점<\/b><span>설치 구역\(안쪽\) · 클릭으로 고르고 바닥에 배치<\/span><\/div>/);
  assert.match(css, /\.place-shop \{ position: absolute; left: 20px; top: 50%;/);
  assert.match(css, /\.ps-item\.on \{ border-color: var\(--gold-bright\); background: rgba\(201,164,92,0\.16\); \}/);
  assert.match(css, /\.ps-remove\.ready \{/);
  assert.match(css, /@media \(max-width: 760px\) \{ \.place-shop \{/);
  // 기존 PR #48 HUD 버튼은 그대로
  assert.match(html, /<button id="btnPlace" class="ghost-btn" title="[^"]*"><span>배치<\/span><kbd>B<\/kbd><\/button>/);
  assert.match(html, /<button id="btnPlaceReset" class="ghost-btn hidden" title="[^"]*"><span>기본 배치 초기화<\/span><kbd>⌫<\/kbd><\/button>/);
});
