/* PR #61 서쪽 창고 5칸 균일 분할·해금형 정리 — 데이터·해금 헬퍼·문 연결성 검증 (2027-01-03)
   실행: node --test dept-store-3d-demo/tests/pr61_warehouse_5bays_unit_test.mjs

   A. 데이터 구조(layout.js) — 창고 1~5 균일(5.85×3.95=23.11㎡≈7평) · 중립 이름(브랜드 고정 이름표 0)
      · 해금 비용/상태 헬퍼(f1WarehouseBoard·Next·Unlocked·Gate·Sign)
   B. 실제 NavWorld(0.5m 격자) — 5칸 내부 문·홀 쪽 문 연결성 · Day 1 봉쇄 유지 · warehouseGate 훅으로 칸별 잠금/해금
   C. 소스 배선 — layout.js · pathfind.js · shop_in_shop.js(창고 사인 0개·민무늬 · applyWarehouseUnlock 상태 기록만 · 직원실·관리실 사인 유지) · PR #60 동쪽 코어/ELV 이동 불변 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const {
  L, ELEV_CAB, ELEV_CAB_1F, elevCabOf, F1_EAST_CORE,
  F1_SERVICE_STRIP, F1_WAREHOUSE_BAYS, F1_WAREHOUSE_UNLOCK, F1_WEST_DOORS, F1_STAGE_BARRIERS,
  f1StageAt, f1StageGate,
  f1WarehouseBay, f1WarehouseUnlockCost, f1WarehouseUnlockedList, f1WarehouseUnlocked,
  f1WarehouseAt, f1WarehouseGate, f1WarehouseGateFn, f1WarehouseNext, f1WarehouseBoard, f1WarehouseSign,
  F1_WAREHOUSE_WALLS, f1WarehouseWall, f1WarehouseWallOpen, f1WarehouseOpenWalls,
} = Layout;
const layoutSrc = read('layout.js');
const pathSrc = read('pathfind.js');
const shopSrc = read('shop_in_shop.js');
/* 주석(// · block)을 제거해 코드·문자열만 검사한다 */
const shopCode = shopSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const S = F1_SERVICE_STRIP;
const EPS = 1e-9;
const BAY_PTS = { 1: [6.0, 6.75], 2: [0.25, 0.25], 3: [-5.6, -6.0], 4: [-11.5, -12.95], 5: [-17.3, -17.3] };

/* ---------- 게임과 같은 1F 콜라이더 구성(서쪽 스트립·홀·로비 검증용 최소 구성) ---------- */
const BOOTH_ACTIVE = [
  { tag: 'booth-display-bo_lum', x1: -11.4, x2: -5.8, z1: 4.45, z2: 5.48 },
  { tag: 'booth-island-bo_lum', x1: -9.72, x2: -7.48, z1: 6.7, z2: 8.14 },
  { tag: 'booth-display-bo_botan', x1: -17.4, x2: -16.37, z1: -12.4, z2: -6.8 },
  { tag: 'booth-island-bo_botan', x1: -15.15, x2: -13.71, z1: -10.72, z2: -8.48 },
  { tag: 'booth-side-bo_botan', x1: -17.35, x2: -15.65, z1: -6.9, z2: -6.8 },
  { tag: 'booth-side-bo_botan', x1: -17.35, x2: -15.65, z1: -12.4, z2: -12.3 },
  { tag: 'booth-display-bo_chic', x1: -17.4, x2: -16.37, z1: -19.0, z2: -13.4 },
  { tag: 'booth-island-bo_chic', x1: -15.15, x2: -13.71, z1: -17.32, z2: -15.08 },
  { tag: 'booth-side-bo_chic', x1: -17.35, x2: -15.65, z1: -13.5, z2: -13.4 },
  { tag: 'booth-side-bo_chic', x1: -17.35, x2: -15.65, z1: -19.0, z2: -18.9 },
];
function buildColliders1F(opts = {}) {
  const F = L.floor;
  const cols = [];
  const add = (x1, x2, z1, z2, tag, active = true) => cols.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), floor: 0, tag, active });
  // 1) 셸 외벽(store.js 와 같은 규칙 — 서벽은 F1_WEST_DOORS 만큼 뚫는다)
  { let zp = F.z1; for (const d of [...F1_WEST_DOORS].sort((a, b) => a.z1 - b.z1)) { if (d.z1 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, d.z1, 'wall'); zp = d.z2; } if (F.z2 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, F.z2, 'wall'); }
  add(F.x2 - 0.35, F.x2 + 0.5, F.z1, 6.4, 'wall'); add(F.x2 - 0.35, F.x2 + 0.5, 9.1, F.z2, 'wall');
  add(-17.55, 17.55, -20.75, -19.9, 'wall');
  add(-17.55, -5.94, 20.0, 20.55, 'wall'); add(5.94, 17.55, 20.0, 20.55, 'wall');
  // 2) 서쪽 서비스/창고 스트립 (shop_in_shop.js buildServiceStrip1F 와 동일 — PR #62 해금형 경계 벽 + 깔끔한 출입구 2곳)
  {
    const I = S.inner, D = S.doorX, dt = S.divT;
    add(S.x1, I.x1, I.z1, I.z2, 'service-wall'); add(I.x1, -18.05, S.z1, I.z1, 'service-wall'); add(I.x1, -18.05, I.z2, S.z2, 'service-wall');
    for (const w of F1_WAREHOUSE_WALLS) {
      if (f1WarehouseWallOpen(w.id, opts.unlocked || [])) continue;   // 해금된 경계 벽 OFF
      add(I.x1, -18.05, w.z - dt / 2, w.z + dt / 2, 'service-divider');
    }
    for (const zd of S.dividers) {
      if (F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - zd) < 1e-6)) continue;
      add(I.x1, D.x1, zd - dt / 2, zd + dt / 2, 'service-divider'); add(D.x2, -18.05, zd - dt / 2, zd + dt / 2, 'service-divider');
    }
  }
  // 3) 부티크(활성 가정) · 1F 단계 가벽
  for (const b of BOOTH_ACTIVE) add(b.x1, b.x2, b.z1, b.z2, b.tag);
  if (opts.stage) for (const b of F1_STAGE_BARRIERS) if (opts.stage < b.until) add(b.rect[0], b.rect[1], b.rect[2], b.rect[3], 'f1stage-barrier-' + b.id);
  return cols;
}
function navFor(stage, opts = {}) {
  const nav = new PF.NavWorld({ x1: -26, x2: 26, z1: -36, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => f1StageGate(x, z, stage);
  nav.layerGate = (ly) => ly === 0;
  if (opts.warehouseGate !== undefined) nav.warehouseGate = opts.warehouseGate;
  nav.rebuild(buildColliders1F({ stage, ...opts }));
  return nav;
}
const hasPath = (nav, ax, az, bx, bz) => !!nav.findPath(ax, az, 0, bx, bz, 0);

/* ================= A. 데이터 구조 ================= */
test('A1. 창고 5칸 균일 분할 — 한 칸 5.85 × 3.95 = 23.11㎡ ≈ 7평 · 구역 경계 brief 일치 · 7칸 직렬 연결', () => {
  assert.equal(S.x1, -21.50); assert.equal(S.x2, -17.55); assert.equal(S.z1, -20.25); assert.equal(S.z2, 18.00);
  assert.ok(Math.abs((S.x2 - S.x1) - 3.95) < EPS, '스트립 폭 3.95m');
  assert.ok(Math.abs((S.z2 - S.z1) - 38.25) < EPS, '스트립 길이 38.25m');
  assert.equal(S.bayCount, 5);
  assert.equal(F1_WAREHOUSE_BAYS.length, 5);
  assert.deepEqual(S.dividers, [-14.40, -8.55, -2.70, 3.15, 9.00, 13.50]);
  const zoneExpect = { 1: [3.15, 9.00], 2: [-2.70, 3.15], 3: [-8.55, -2.70], 4: [-14.40, -8.55], 5: [-20.25, -14.40] };
  for (const b of F1_WAREHOUSE_BAYS) {
    assert.equal(b.number, zoneExpect[b.number] ? b.number : -1);
    assert.deepEqual([b.zone.z1, b.zone.z2], zoneExpect[b.number], `창고 ${b.number} 구역`);
    const span = b.zone.z2 - b.zone.z1;
    assert.ok(Math.abs(span - 5.85) < EPS, `창고 ${b.number} 한 칸 5.85m`);
    const area = span * (S.x2 - S.x1);
    assert.ok(Math.abs(area - 23.1075) < 1e-6, `창고 ${b.number} 면적 23.11㎡`);
    assert.ok(Math.abs(area / 3.305785 - 6.99) < 0.02, `창고 ${b.number} ≈ 7평`);
    assert.equal(b.kind, 'warehouse');
    assert.equal(b.id, `warehouse-${b.number}`);
  }
  // 직원실(z 9.00~13.50) · 관리실(z 13.50~18.00) 각 4.50m — 방 안쪽은 칸막이 반두께(0.08) 안쪽
  const staff = S.rooms.find((r) => r.id === 'staff-lounge'), office = S.rooms.find((r) => r.id === 'office');
  assert.ok(Math.abs((staff.z2 - staff.z1) - 4.34) < 1e-6 && Math.abs((office.z2 - office.z1) - 4.22) < 1e-6);
  assert.deepEqual(S.rooms.map((r) => r.id), ['warehouse-5', 'warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'staff-lounge', 'office']);
  // 모든 방 경계가 칸막이(또는 안쪽 외벽면)에 빈틈 0
  const divH = S.divT / 2;
  for (let i = 0; i < S.rooms.length - 1; i++) {
    assert.ok(Math.abs(S.rooms[i].z2 - (S.dividers[i] - divH)) < 1e-6, `${S.rooms[i].id} 남단 = 칸막이 북면`);
    assert.ok(Math.abs(S.rooms[i + 1].z1 - (S.dividers[i] + divH)) < 1e-6, `${S.rooms[i + 1].id} 북단 = 칸막이 남면`);
  }
  assert.equal(S.rooms[0].z1, S.inner.z1); assert.equal(S.rooms[6].z2, S.inner.z2);
  assert.equal(new Set(S.rooms.map((r) => r.tone)).size, 7, '구역별 바닥 톤 7색');
  assert.equal(new Set(S.rooms.map((r) => r.stripe)).size, 7, '구역별 색 띠 7색');
});

test('A2. 창고 글씨 전면 제거 — 브랜드 고정 이름표·창고 A/B/C·창고 1~5 사인 문구 0 (직원실·관리실 사인만 유지)', () => {
  for (const b of F1_WAREHOUSE_BAYS) {
    assert.equal(b.label, `창고 ${b.number}`);
    assert.equal(b.lockedLabel, `창고 ${b.number} · 미해금`);
    assert.doesNotMatch(`${b.label} ${b.sub} ${b.lockedLabel} ${b.lockedSub}`, /CHANELLA|BOTANIC|LUMI[ÈE]RE|창고 ?[ABC]/);
  }
  // layout.js 스트립 방 정의 블록(F1_SERVICE_ROOMS)에는 브랜드 고정 이름표가 없다
  const roomsBlock = layoutSrc.slice(layoutSrc.indexOf('const F1_SERVICE_ROOMS'), layoutSrc.indexOf('export const F1_SERVICE_STRIP'));
  assert.ok(roomsBlock.length > 100, 'F1_SERVICE_ROOMS 블록 추출');
  assert.doesNotMatch(roomsBlock, /CHANELLA|BOTANIC|LUMI[ÈE]RE|전용 창고|창고 ?[ABC]/);
  // shop_in_shop.js 전체(사인 조립 포함)에 브랜드 고정 이름표·옛 창고 A/B/C 0
  assert.doesNotMatch(shopSrc, /CHANELLA|BOTANIC|LUMI[ÈE]RE|창고 ?[ABC]|warehouse-[abc]\b/);
  // 2027-01-03 지윤 님 "창고에 글씨 없애달라고" — shop_in_shop.js 코드(주석 제외)에 창고 글씨 자체가 0
  assert.doesNotMatch(shopCode, /창고/, 'shop_in_shop.js 코드·문자열에 창고 글씨 0');
  assert.doesNotMatch(shopCode, /보관 창고|미해금|벽 보드에서 해금|f1WarehouseSign/);
  // 외부 간판(서쪽 주차장 면)은 직원실·관리실만 — 창고 1~5 문구 제거
  assert.match(shopSrc, /'SERVICE & STAFF', '직원실 · 관리실'/);
  assert.doesNotMatch(shopSrc, /'SERVICE & STAFF', '[^']*창고/);
});

test('A3. 해금 비용 — F1_WAREHOUSE_UNLOCK 잠정 기준(10,000원부터 +2,000원씩 · 5칸 합 70,000원)', () => {
  assert.equal(F1_WAREHOUSE_UNLOCK.baseCost, 10000);
  assert.equal(F1_WAREHOUSE_UNLOCK.costStep, 2000);
  assert.equal(F1_WAREHOUSE_UNLOCK.requiresStage, 2);
  assert.deepEqual(F1_WAREHOUSE_UNLOCK.ids, ['warehouse-1', 'warehouse-2', 'warehouse-3', 'warehouse-4', 'warehouse-5']);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => f1WarehouseUnlockCost(n)), [10000, 12000, 14000, 16000, 18000]);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => f1WarehouseUnlockCost(`warehouse-${n}`)), [10000, 12000, 14000, 16000, 18000]);
  assert.equal(F1_WAREHOUSE_BAYS.reduce((s, b) => s + b.unlockCost, 0), 70000);
  assert.equal(f1WarehouseUnlockCost('warehouse-9'), null);
  assert.equal(f1WarehouseBay(3).id, 'warehouse-3');
  assert.equal(f1WarehouseBay('warehouse-9'), null);
});

test('A4. 해금 상태 헬퍼 — 정규화(배열·Set·{unlocked}·null) · unlocked · next · 벽 보드 5행 상태/조건', () => {
  assert.deepEqual(f1WarehouseUnlockedList(null), []);
  assert.deepEqual(f1WarehouseUnlockedList(['warehouse-3', 'warehouse-1', 'warehouse-3', 'bogus', 2]), ['warehouse-1', 'warehouse-2', 'warehouse-3']);
  assert.deepEqual(f1WarehouseUnlockedList(new Set(['warehouse-5'])), ['warehouse-5']);
  assert.deepEqual(f1WarehouseUnlockedList({ unlocked: ['warehouse-4'] }), ['warehouse-4']);
  assert.equal(f1WarehouseUnlocked(2, ['warehouse-2']), true);
  assert.equal(f1WarehouseUnlocked('warehouse-2', null), false, '상태 미지정(null) = 해금 전 기본값');
  assert.equal(f1WarehouseUnlocked('warehouse-2', ['warehouse-1']), false);
  assert.equal(f1WarehouseNext(['warehouse-1', 'warehouse-2']).number, 3);
  assert.equal(f1WarehouseNext(F1_WAREHOUSE_UNLOCK.ids), null);

  // 기본(배열만) — 2단계 충족 가정: 창고 1만 'next', 나머지 'lock'
  const b0 = f1WarehouseBoard(['warehouse-1']);
  assert.equal(b0.length, 5);
  assert.deepEqual(b0.map((r) => r.state), ['open', 'next', 'lock', 'lock', 'lock']);
  assert.deepEqual(b0.map((r) => r.canUnlock), [false, true, false, false, false]);
  assert.deepEqual(b0.map((r) => r.cost), [10000, 12000, 14000, 16000, 18000]);
  assert.equal(b0[1].label, '창고 2'); assert.equal(b0[1].lockedLabel, '창고 2 · 미해금');
  // 1단계 — Day 1 우회 차단 가드와 동일하게 구매 불가(stageOk false)
  const b1 = f1WarehouseBoard({ unlocked: [], stage: 1, money: 999999 });
  assert.equal(b1.every((r) => r.stageOk === false && r.canUnlock === false && r.state === 'lock'), true);
  // 2단계 · 돈 부족(11,000원) — 창고 1(10,000)만 next, 창고 2 이상은 순번 잠금
  const b2 = f1WarehouseBoard({ unlocked: [], stage: 2, money: 11000 });
  assert.deepEqual(b2.map((r) => r.canUnlock), [true, false, false, false, false]);
  assert.equal(b2[0].afford, true); assert.equal(b2[1].afford, false);
  // 2단계 · 돈 충분 — 번호순 한 칸씩: 창고 1 만 canUnlock
  const b3 = f1WarehouseBoard({ unlocked: [], stage: 2, money: 50000 });
  assert.deepEqual(b3.map((r) => r.canUnlock), [true, false, false, false, false]);
  // 5칸 전부 해금 — 전부 open
  const b4 = f1WarehouseBoard(F1_WAREHOUSE_UNLOCK.ids);
  assert.deepEqual(b4.map((r) => r.state), ['open', 'open', 'open', 'open', 'open']);
  assert.equal(b4.every((r) => r.unlocked && !r.canUnlock), true);
});

test('A5. 해금 게이트 — f1WarehouseAt 5칸 판정 · state 가 null 이면 기존 2단계 동작 그대로(전 칸 true) · 배열이면 잠긴 칸만 false', () => {
  for (const b of F1_WAREHOUSE_BAYS) {
    const zMid = (b.zone.z1 + b.zone.z2) / 2;
    assert.equal(f1WarehouseAt(-19.6, zMid).id, b.id, `창고 ${b.number} 안`);
    assert.equal(f1WarehouseAt(-17.25, zMid).id, b.id, `창고 ${b.number} 문턱(x -17.25)`);
    assert.equal(f1WarehouseAt(-21.55, zMid), null, '스트립 밖(서쪽)');
    assert.equal(f1WarehouseAt(-16.75, zMid), null, '홀 안');
  }
  // 창고 밖(직원실·관리실·홀)은 창고 칸이 아니다
  assert.equal(f1WarehouseAt(-19.6, 11.2), null); assert.equal(f1WarehouseAt(-19.0, 16.0), null); assert.equal(f1WarehouseAt(-16.0, 0.25), null);
  // 구역 경계 — 남측 경계 9.00 은 창고 1(z<9.00), 경계값 9.00 은 창고 밖
  assert.equal(f1WarehouseAt(-19.6, 8.99).id, 'warehouse-1');
  assert.equal(f1WarehouseAt(-19.6, 9.00), null);
  // state 미지정(null/undefined) = 기존 2단계 게이트 그대로 전 칸 통행
  for (const n of [1, 2, 3, 4, 5]) {
    const zMid = (F1_WAREHOUSE_BAYS[n - 1].zone.z1 + F1_WAREHOUSE_BAYS[n - 1].zone.z2) / 2;
    assert.equal(f1WarehouseGate(-19.6, zMid, null), true, `null 상태 창고 ${n} 통행(기존 동작)`);
    assert.equal(f1WarehouseGate(-19.6, zMid, undefined), true);
    assert.equal(f1WarehouseGate(-19.6, zMid, []), false, `빈 해금 목록 창고 ${n} 잠금`);
  }
  // 일부만 해금 — 그 칸만 true
  const st = ['warehouse-2', 'warehouse-4'];
  const expectOpen = { 1: false, 2: true, 3: false, 4: true, 5: false };
  for (const b of F1_WAREHOUSE_BAYS) {
    const zMid = (b.zone.z1 + b.zone.z2) / 2;
    assert.equal(f1WarehouseGate(-19.6, zMid, st), expectOpen[b.number], `창고 ${b.number}`);
  }
  // 창고 밖은 state 와 무관하게 항상 true
  assert.equal(f1WarehouseGate(-19.6, 11.2, []), true, '직원실');
  assert.equal(f1WarehouseGate(-19.0, 16.0, []), true, '관리실');
  assert.equal(f1WarehouseGate(-16.0, 0.25, []), true, '홀');
  const fn = f1WarehouseGateFn(['warehouse-1']);
  assert.equal(fn(-19.6, 6.0), true); assert.equal(fn(-19.6, 0.25), false);
});

test('A6. 사인 문구 — 열림: 창고 N / 보관 창고 · 잠금: 창고 N · 미해금 / 관리실 벽 보드에서 해금', () => {
  for (const b of F1_WAREHOUSE_BAYS) {
    assert.deepEqual(f1WarehouseSign(b.number, true), { main: `창고 ${b.number}`, sub: '보관 창고', locked: false });
    assert.deepEqual(f1WarehouseSign(b.id, false), { main: `창고 ${b.number} · 미해금`, sub: '관리실 벽 보드에서 해금', locked: true });
    assert.equal(f1WarehouseSign(b.number).locked, false, '기본값 = 열림 표기');
  }
  assert.equal(f1WarehouseSign('warehouse-9', true), null);
});

test('A7. 홀 쪽 문 5곳 — 창고 1~4 + 관리실 · 칸막이 가로지름 0 · 창고 5 는 홀 문 없음(창고 4 내부 문으로만)', () => {
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.id), ['svc-w4', 'svc-w3', 'svc-w2', 'svc-w1', 'svc-office']);
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.room), ['warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'office']);
  const divH = S.divT / 2;
  for (const d of F1_WEST_DOORS) {
    const room = S.rooms.find((r) => r.id === d.room);
    assert.ok(room && d.z1 >= room.z1 && d.z2 <= room.z2 + 0.02, `${d.id} 문이 ${d.room} 범위 안`);
    assert.ok(d.z2 - d.z1 >= 0.9 - EPS && Math.abs((d.z2 - d.z1) - d.w) < 0.011, `${d.id} 폭`);
    for (const zd of S.dividers) assert.ok(d.z2 <= zd - divH + 1e-9 || d.z1 >= zd + divH - 1e-9, `${d.id} 문이 칸막이 z=${zd} 가로지름`);
  }
  assert.equal(F1_WEST_DOORS.some((d) => d.room === 'warehouse-5'), false, '창고 5 홀 문 0');
  assert.equal(S.dividers.length, 6, '구획 경계 6장 = 창고 사이 해금형 경계 벽 4장 + 깔끔한 출입구 2곳');
  // PR #62 — 문틀 없는 경계 벽 4장(창고 1~5 사이) · 직원실↔창고1 · 직원실↔관리실은 출입구
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.z), [-14.40, -8.55, -2.70, 3.15]);
  assert.equal(f1WarehouseWallOpen(-14.40, ['warehouse-4', 'warehouse-5']), true, '양옆 두 칸 해금 → 경계 벽 OFF');
  assert.equal(f1WarehouseWallOpen(-14.40, ['warehouse-4']), false, '한쪽만 해금 → 경계 벽 ON');
  assert.equal(f1WarehouseWallOpen(3.15, null), false, '기본(잠김) = 경계 벽 ON');
  assert.deepEqual(f1WarehouseOpenWalls(F1_WAREHOUSE_UNLOCK.ids).length, 4, '전 칸 해금 = 경계 벽 4장 전부 OFF');
  assert.equal(f1WarehouseWall('warehouse-wall-2-1').z, 3.15);
  // 옛 svc-a(ELV_OPEN) · svc-b · svc-c id 잔존 0
  for (const old of ['svc-a', 'svc-b', 'svc-c']) assert.equal(F1_WEST_DOORS.some((d) => d.id === old), false, `${old} 잔존`);
});

/* ================= B. 실제 NavWorld 경로 ================= */
test('B1. 2단계 기본(해금 전) — 경계 벽 4장은 막힌 벽 · 직원실↔창고1·관리실 출입구와 홀 문 4곳은 열림 · 창고 5는 막힘', () => {
  const nav = navFor(2, { unlocked: [] });
  const P = [
    ['로비→관리실(svc-office)', -8.6, 16.8, -19.0, 16.0],
    ['관리실→직원실', -19.0, 16.0, -19.6, 11.2],
    ['직원실→창고 1(깔끔한 출입구 z 9.0)', -19.6, 11.2, -19.6, 6.0],
    ['창고 1 문↔홀(svc-w1)', -16.0, 6.75, -19.6, 6.75],
    ['창고 2 문↔홀(svc-w2)', -16.0, 0.25, -19.6, 0.25],
    ['창고 3 문↔홀(svc-w3)', -16.0, -6.0, -19.6, -6.0],
    ['창고 4 문↔홀(svc-w4)', -16.0, -12.95, -19.6, -12.95],
  ];
  for (const [name, ax, az, bx, bz] of P) assert.ok(hasPath(nav, ax, az, bx, bz), name);
  // 창고 1~5 사이 경계 벽 4장은 막힙니다 — 스트립 안에서 바로 건너가지 못한다(벽을 가로지르는 직선 불가)
  for (const w of F1_WAREHOUSE_WALLS) {
    assert.equal(nav.lineFree(0, -19.75, w.z - 0.6, -19.75, w.z + 0.6, 0.2), false, `경계 벽 z=${w.z} 직선 통과 불가`);
  }
  // 창고 5 는 홀 문이 없고 창고 4|5 경계 벽도 막혀 있어 밖에서 들어갈 길이 없다
  assert.equal(hasPath(nav, -16.0, -12.95, -19.6, -17.3), false, '홀→창고 4 문→창고 5 막힘');
  assert.equal(hasPath(nav, -19.6, 6.0, -19.6, -17.3), false, '창고 1→경계 벽→창고 5 막힘');
  // 깔끔한 출입구 2곳(z 9.00 · 13.50)은 항상 통행 · 경계 벽 z 4곳은 통행 불가
  for (const zd of [9.00, 13.50]) assert.ok(nav.pointFree(0, -19.75, zd, 0.26), `출입구 z=${zd} 통행`);
  for (const w of F1_WAREHOUSE_WALLS) assert.equal(nav.pointFree(0, -19.75, w.z, 0.26), false, `경계 벽 z=${w.z} 막힘`);
  // 홀 쪽 문 4곳 — 0.5m 격자 통행 칸이 문 안에 들어온다(부티크 활성 최악 조건)
  for (const d of F1_WEST_DOORS.filter((x) => x.id.startsWith('svc-w'))) {
    const zs = []; for (const z of [-20.25 + 0.25, ...Array.from({ length: 76 }, (_, i) => -19.75 + i * 0.5)]) if (z > d.z1 && z < d.z2) zs.push(z);
    assert.ok(zs.some((z) => nav.pointFree(0, -17.75, z, 0.26) && nav.pointFree(0, -17.25, z, 0.26)), `${d.id} 문 통행 칸`);
  }
  // 창고 5 는 홀 쪽 서벽이 막혀 있고(문 없음) 창고 4|5 경계 벽도 막혀 밖에서 들어갈 길이 없다
  assert.equal(nav.pointFree(0, -17.75, -17.3, 0.26), false, '창고 5 홀 쪽 벽 통행 0');
  assert.equal(nav.pointFree(0, -17.75, -15.0, 0.26), false, '창고 4·5 사이 홀 쪽 벽 통행 0');
});

test('B2. 1단계(Day 1) — warehouseGate 를 전 칸 열림으로 둬도 2단계 스트립 게이트가 막는다(우회 0)', () => {
  const nav = navFor(1, { warehouseGate: f1WarehouseGateFn(null), unlocked: [] });
  assert.equal(hasPath(nav, -8.6, 16.8, -19.0, 16.0), false, '로비→관리실 0');
  assert.equal(hasPath(nav, -8.6, 16.8, -19.6, 0.25), false, '로비→창고 2 0');
  assert.equal(hasPath(nav, -16.0, 6.75, -19.6, 6.75), false, '홀→창고 1 문 0');
  assert.equal(hasPath(nav, -8.6, 16.8, 0, -5.0), false, '로비→북측 홀 0');
  for (const b of F1_WAREHOUSE_BAYS) assert.equal(f1StageAt(-19.6, (b.zone.z1 + b.zone.z2) / 2), 2, `창고 ${b.number} = 2단계 구역`);
});

test('B3. 2단계 + 해금 목록 빈 배열 — 관리실·직원실만 열리고 창고 1~5 는 전부 잠김(홀 문 앞도 막힘)', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn([]), unlocked: [] });
  assert.ok(hasPath(nav, -8.6, 16.8, -19.0, 16.0), '로비→관리실');
  assert.ok(hasPath(nav, -19.0, 16.0, -19.6, 11.2), '관리실→직원실');
  for (const b of F1_WAREHOUSE_BAYS) {
    const zMid = (b.zone.z1 + b.zone.z2) / 2;
    assert.equal(f1WarehouseGate(-19.6, zMid, []), false, `창고 ${b.number} 잠김`);
    assert.equal(nav.pointFree(0, -19.6, zMid, 0.26), false, `창고 ${b.number} 안 통행 불가`);
  }
  assert.equal(hasPath(nav, -19.6, 11.2, -19.6, 6.0), false, '직원실→창고 1 0');
  assert.equal(hasPath(nav, -16.0, 6.75, -19.6, 6.75), false, '홀→창고 1 문 0');
  assert.equal(hasPath(nav, -16.0, 0.25, -19.6, 0.25), false, '홀→창고 2 문 0');
  assert.equal(hasPath(nav, -16.0, -6.0, -19.6, -6.0), false, '홀→창고 3 문 0');
  assert.equal(hasPath(nav, -16.0, -12.95, -19.6, -12.95), false, '홀→창고 4 문 0');
});

test('B4. 부분 해금 — 창고 4만 열림: 홀→창고 4 만 통하고 창고 1~3·5 는 그대로 잠김', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn(['warehouse-4']), unlocked: ['warehouse-4'] });
  assert.ok(hasPath(nav, -16.0, -12.95, -19.6, -12.95), '홀→창고 4 문(svc-w4)');
  assert.ok(hasPath(nav, -19.0, 16.0, -19.6, 11.2), '관리실→직원실 유지');
  assert.equal(hasPath(nav, -19.6, -11.5, -19.6, -17.3), false, '창고 4→창고 5 0(창고 5 잠김)');
  assert.equal(hasPath(nav, -19.6, -11.5, -19.6, -5.6), false, '창고 4→창고 3 0');
  assert.equal(hasPath(nav, -19.6, 11.2, -19.6, 6.0), false, '직원실→창고 1 0');
  assert.equal(hasPath(nav, -16.0, 6.75, -19.6, 6.75), false, '홀→창고 1 문 0');
  // 홀에서 창고 4 문을 거쳐 다른 창고로 우회 불가
  assert.equal(hasPath(nav, -16.0, -12.95, -19.6, -17.3), false, '홀→창고 4→창고 5 우회 0');
  assert.equal(hasPath(nav, -16.0, -12.95, -19.6, 0.25), false, '홀→창고 4→창고 2 우회 0');
});

test('B5. 창고 4+5 해금 — 경계 벽(z −14.40)이 열려 홀→창고 4→창고 5 도달 · 창고 1~3 은 잠김', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn(['warehouse-4', 'warehouse-5']), unlocked: ['warehouse-4', 'warehouse-5'] });
  assert.ok(hasPath(nav, -16.0, -12.95, -19.6, -17.3), '홀→창고 4→창고 5');
  assert.ok(hasPath(nav, -19.6, -11.5, -19.6, -17.3), '창고 4→창고 5 경계 열림');
  assert.equal(hasPath(nav, -19.6, -11.5, -19.6, -5.6), false, '창고 4→창고 3 0');
  assert.equal(hasPath(nav, -16.0, -6.0, -19.6, -6.0), false, '홀→창고 3 문 0');
});

test('B6. 전 칸 해금 — 경계 벽 4장이 모두 열려 창고 1~5 가 하나의 넓은 연속 창고로 이어진다', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn(F1_WAREHOUSE_UNLOCK.ids), unlocked: F1_WAREHOUSE_UNLOCK.ids });
  const P = [
    ['로비→관리실', -8.6, 16.8, -19.0, 16.0],
    ['관리실→직원실→창고 1', -19.0, 16.0, -19.6, 6.0],
    ['창고 1→2→3→4→5', -19.6, 6.0, -19.6, -17.3],
    ['창고 5→창고 4→홀(svc-w4)', -19.6, -17.3, -16.0, -12.95],
    ['홀→창고 1 문(svc-w1)', -16.0, 6.75, -19.6, 6.75],
    ['홀→창고 2 문(svc-w2)', -16.0, 0.25, -19.6, 0.25],
    ['홀→창고 3 문(svc-w3)', -16.0, -6.0, -19.6, -6.0],
  ];
  for (const [name, ax, az, bx, bz] of P) assert.ok(hasPath(nav, ax, az, bx, bz), name);
});

/* ================= C. 소스 배선 ================= */
test('C1. layout.js — F1_SERVICE_STRIP.bays · 해금 헬퍼 export · 홀 문 5곳(옛 svc-a/b/c 제거)', () => {
  for (const sig of ['export const F1_WAREHOUSE_UNLOCK = Object.freeze({', 'export const F1_WAREHOUSE_BAYS = F1_SERVICE_STRIP.bays;', 'export function f1WarehouseBay(', 'export function f1WarehouseUnlockCost(', 'export function f1WarehouseUnlockedList(', 'export function f1WarehouseUnlocked(', 'export function f1WarehouseAt(', 'export function f1WarehouseGate(', 'export function f1WarehouseGateFn(', 'export function f1WarehouseNext(', 'export function f1WarehouseBoard(', 'export function f1WarehouseSign(']) {
    assert.ok(layoutSrc.includes(sig), `layout.js 누락: ${sig}`);
  }
  assert.ok(layoutSrc.includes('f1StripBay(5, -20.25, -14.40,'), '창고 5 경계');
  assert.ok(layoutSrc.includes('f1StripBay(1, 3.15, 9.00,'), '창고 1 경계');
  assert.match(layoutSrc, /if \(ly === 0|f1WarehouseGate\(state\) 가 맡는다/);
  // f1StageAt 스트립 = 2단계 유지(Day 1 우회 차단 가드)
  assert.match(layoutSrc, /if \(x >= F1_SERVICE_STRIP\.x1 && x <= F1_SERVICE_STRIP\.x2 \+ 0\.35 && z >= F1_SERVICE_STRIP\.z1 && z <= F1_SERVICE_STRIP\.z2\) return 2;/);
  assert.doesNotMatch(layoutSrc, /id: 'warehouse-[abc]'|label: '창고 [ABC]'|sub: '[^']*(?:CHANELLA|BOTANIC|LUMI[ÈE]RE)[^']*'/);
});

test('C2. pathfind.js — NavWorld.warehouseGate 훅(기본 null) · inRegion l0Gate 뒤 적용 · 스트립 통행역 유지', () => {
  assert.match(pathSrc, /this\.warehouseGate = null;/);
  assert.match(pathSrc, /if \(ly === 0 && this\.l0Gate && !this\.l0Gate\(x, z\)\) return false;\n    \/\/ 2027-01-03 PR #61: 1F 창고 5칸 해금 게이트[^\n]*\n    if \(ly === 0 && this\.warehouseGate && !this\.warehouseGate\(x, z\)\) return false;/);
  assert.match(pathSrc, /if \(x > F1_SERVICE_STRIP\.x1 \+ 0\.30 && x < L\.floor\.x1 \+ 0\.35 && z > F1_SERVICE_STRIP\.z1 \+ 0\.30 && z < F1_SERVICE_STRIP\.z2 - 0\.30\) return true;/);
  assert.doesNotMatch(pathSrc, /창고 [ABC] ·|창고 C·B·A/);
  // NavWorld 기본 생성 시 warehouseGate null — 기존 호출부 변화 0
  const nav = new PF.NavWorld({ x1: -26, x2: 26, z1: -36, z2: 40.5 }, 0.5);
  assert.equal(nav.warehouseGate, null);
});

test('C3. shop_in_shop.js — [PR #62] 창고 사인 0개(민무늬 벽·문) · 해금형 경계 벽 4장(applyWarehouseUnlock 개폐) · 문틀 없는 깔끔한 출입구 2곳 · 직원실·관리실 사인 유지', () => {
  // import — ELEV_CAB_1F(동벽 flush) · 창고 경계 벽 헬퍼
  assert.match(shopSrc, /L, F1_REST_LAYOUT as RS, F1_SERVICE_STRIP as SP, F1_WEST_DOORS, F1_REST_2F_PLINTH as PL,\n  ELEV_CAB_1F, F1_WAREHOUSE_WALLS, f1WarehouseWallOpen, f1WarehouseUnlockedList,\n\} from '\.\/layout\.js';/);
  assert.doesNotMatch(shopCode, /f1WarehouseSign|f1WarehouseUnlocked\b|setSignText|signTextOf/, '창고 사인 텍스트 생성·갱신 코드 0');
  // 스트립 빌더에서 signPlane 은 총 4개 — 외부 간판(직원실·관리실) + 직원실·관리실 큰 벽면 사인 + 번호판 + 관리실 문 간판. 창고용 사인 호출 0
  const stripFn = shopCode.slice(shopCode.indexOf('export function buildServiceStrip1F'), shopCode.indexOf('export function buildRest2FPlinth'));
  const stripSrc = shopSrc.slice(shopSrc.indexOf('export function buildServiceStrip1F'), shopSrc.indexOf('export function buildRest2FPlinth'));
  assert.ok(stripFn.length > 500, 'buildServiceStrip1F 추출');
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 4, '스트립 사인 4개(전부 직원실·관리실·외부 간판)');
  assert.doesNotMatch(stripFn, /warehouseSigns\.push/, '창고 사인 수집 0');
  // 벽면 큰 사인·번호판은 !isWarehouse 가드, 홀 쪽 문 간판은 room.kind !== 'warehouse' 가드 안에서만
  assert.match(stripFn, /const isWarehouse = r\.kind === 'warehouse';/);
  assert.ok(stripFn.includes("const sgn = signPlane(isOffice ? 1.90 : 2.4, isOffice ? 0.56 : 0.66, r.label, r.sub, { tone: 'light', glow: 0.8, px: 1024, mesh: { ry: Math.PI / 2 } });"), '관리실 벽면 사인 축소(1.90×0.56)');
  assert.ok(stripFn.includes("const num = signPlane(0.55, 0.5, r.label, '1F SERVICE', { tone: 'dark', glow: 0.45, px: 512, mesh: { ry: Math.PI / 2 } });"), '번호판 유지');
  assert.ok(stripFn.includes("const hs = signPlane(hsW, hsH, room.label, room.sub, { tone: 'light', glow: 0.75, px: 1024, mesh: { ry: Math.PI / 2 } });"), '관리실 문 위 간판 유지');
  // PR #62 — 창고 1~5 사이 경계 벽은 동적 그룹 4장(문·금색 문틀 없음) · 직원실↔창고1·관리실 출입구 2곳만 문틀 없이 뚫는다
  assert.ok(stripFn.includes("for (const wall of F1_WAREHOUSE_WALLS) {"), '해금형 경계 벽 빌드');
  assert.ok(stripFn.includes("const cleanDividers = S.dividers.filter((zd) => !F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - zd) < 1e-6));"), '깔끔한 출입구 2곳 분리');
  assert.doesNotMatch(stripFn, /M\.brass, sx, \(dh \+ 0\.05\) \/ 2, zd/, '내부 금색 문틀 제거');
  assert.match(stripFn, /skipSubtree: new Set\(toggleWalls\.map\(\(w\) => w\.group\)\)/);
  // 창고 5칸 벽 상단 색 띠·바닥 톤은 그대로 유지(가드 밖)
  assert.match(stripSrc, /구역 색 띠\(벽 상단\) — 창고 포함 7칸 모두 유지\n    addBox\(g, 0\.03, 0\.10, len - 0\.4, new THREE\.MeshStandardMaterial\(\{ color: r\.stripe/);
  // 해금 개폐 — 잠긴 칸 경계 벽 ON(보임·콜라이더 활성) / 양옆 두 칸 해금 경계 벽 OFF(숨김·콜라이더 비활성)
  assert.ok(stripFn.includes("for (const w of toggleWalls) {\n      const open = f1WarehouseWallOpen(w.id, next);\n      w.group.visible = !open;\n      w.collider.active = !open;\n      w.open = open;\n    }"), 'applyWarehouseUnlock 경계 벽 개폐');
  assert.ok(stripFn.includes("W.applyWarehouseUnlock(null);"), '기본 잠김 초기화');
  assert.ok(stripFn.includes("if (typeof W.requestNavRebuild === 'function') W.requestNavRebuild();"), '길찾기 재빌드 연결');
  assert.match(stripSrc, /const warehouseSigns = \[\];\s+\/\/ 하위 호환용 빈 배열/);
  assert.match(stripSrc, /W\.warehouseSigns = warehouseSigns;\s+\/\/ 항상 빈 배열/);
  // 스트립 빌더 바깥(방 사인 등)에도 브랜드 하드코딩 0
  assert.doesNotMatch(stripFn, /CHANELLA|BOTANIC|LUMI[ÈE]RE|창고 ?[ABC]/);
});

test('C4. PR #60 동쪽 코어·ELV 이동 되돌리기 0 — F1_EAST_CORE·ELEV_CAB_1F·나머지 층 서쪽 카 불변', () => {
  assert.deepEqual(F1_EAST_CORE.rest, { x1: 13.60, x2: 17.55, z1: -20.25, z2: -13.05 });
  assert.deepEqual(F1_EAST_CORE.elv, { x1: 13.60, x2: 17.55, z1: -12.40, z2: -6.20 });
  assert.equal(elevCabOf(0), ELEV_CAB_1F);
  assert.equal(ELEV_CAB_1F.dir, -1);
  assert.ok(ELEV_CAB_1F.x1 >= 13.6 && ELEV_CAB_1F.x2 <= 17.55 && ELEV_CAB_1F.z1 >= -12.4 && ELEV_CAB_1F.z2 <= -6.2, '1F 카 = 동쪽 코어 안');
  assert.equal(ELEV_CAB.x1, -18.29); assert.equal(ELEV_CAB.x2, -16.69); assert.equal(ELEV_CAB.z1, -3.30); assert.equal(ELEV_CAB.z2, -1.70);
  for (const code of [1, 2, 3, 4, 5, -1, -2]) assert.equal(elevCabOf(code), ELEV_CAB, `층 ${code} 서쪽 카 유지`);
});
