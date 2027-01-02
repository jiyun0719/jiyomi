/* PR #60 1F 샵인샵 Step 1 — 동쪽 코어(1F 화장실 남향 · ELV 타워) + 서쪽 서비스/창고 스트립 구조 검증 (2027-01-03 · PR #65 갱신)
   실행: node --test dept-store-3d-demo/tests/pr60_shop_in_shop_step1_unit_test.mjs

   A. 좌표 단일 출처(layout.js) — 예약 영역 · 남향 화장실 · 동쪽 카 · 서쪽 스트립 6칸(PR #65 2배 폭 7.90m · 창고 1~5 6.75m + 관리실 · 직원실 제거) · 서벽 개구부 5곳 정합
   B. 1F 화장실 API 모양(applyRestroomState 호환) · 소스 연결(store → shop_in_shop → floorGroups['1F'])
   C. 실제 NavWorld(0.5m 격자) — 1단계 잠금(우회 0) · 2단계 개방(문 5곳 통과 · 스트립 일직선 · 화장실 남향 출입 · ELV 문 앞/카 내부)
   D. 동쪽 카 콜라이더 — 닫힘 문 차단 / 열림 통과, 서쪽 카(2F~5F·B1·B2) 불변, 카 내부 판정(inElevCabRegion)
   E. 소스 배선 — store.js 셸/트림/콜라이더 · floors.js buildElevatorCore(elevCabOf) · game.js 층별 패드 · pathfind inRegion · f1StageAt 스트립=2단계 */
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
  L, FLOORS, FLOOR_BY_ID, ELEV_CAB, ELEV_OPEN, ELEV_CAB_1F, elevCabOf, inElevCabRegion,
  F1_EAST_CORE, F1_REST_LAYOUT, F1_SERVICE_STRIP, F1_WEST_DOORS, F1_REST_2F_PLINTH, REST_BLOCKS, F1_STAGE_BARRIERS,
  f1StageAt, f1StageGate, f1WarehouseSign, F1_WAREHOUSE_UNLOCK, F1_WAREHOUSE_WALLS, f1WarehouseWallOpen,
  f1OfficeGateOpen, f1WarehouseGateFn,
} = Layout;
const storeSrc = read('store.js');
const floorsSrc = read('floors.js');
const gameSrc = read('game.js');
const pathSrc = read('pathfind.js');
const shopSrc = read('shop_in_shop.js');

const R = F1_REST_LAYOUT, S = F1_SERVICE_STRIP, CAB1 = ELEV_CAB_1F;
const EPS = 1e-9;
const overlaps = (a, b) => a.x1 < b.x2 - EPS && a.x2 > b.x1 + EPS && a.z1 < b.z2 - EPS && a.z2 > b.z1 + EPS;

/* ---------- 게임과 같은 콜라이더 구성(1F · floor 0) ----------
   기존 게임 콜라이더 중 이번 구조와 상호작용하는 것만 옮긴다(실측 덤프 2027-01-03 기준 좌표). */
const BOOTH_ACTIVE = [
  // 스타터 LUMIÈRE (활성) · 뷰티 2관(부티크 개방 시 활성으로 가정 — 최악 조건)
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
  // 1) 셸 외벽 (store.js buildShell 결과와 동일 규칙)
  { let zp = F.z1; for (const d of [...F1_WEST_DOORS].sort((a, b) => a.z1 - b.z1)) { if (d.z1 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, d.z1, 'wall'); zp = d.z2; } if (F.z2 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, F.z2, 'wall'); }
  add(F.x2 - 0.35, F.x2 + 0.5, F.z1, 6.4, 'wall'); add(F.x2 - 0.35, F.x2 + 0.5, 9.1, F.z2, 'wall');
  add(-17.55, 17.55, -20.75, -19.9, 'wall');
  add(-17.55, -5.94, 20.0, 20.55, 'wall'); add(5.94, 17.55, 20.0, 20.55, 'wall');
  // 2) 1F 화장실 (shop_in_shop.js buildRestroom1FSouth 와 동일)
  const EX1 = R.x1, EX2 = R.x2, EZ1 = R.z1, EZ2 = R.z2, IX1 = EX1 + R.wt, IZ2 = EZ2 - R.facadeD;
  const DX1 = R.dividerX - 0.06, DX2 = R.dividerX + 0.06, AZ1 = R.annexZ - 0.06, AZ2 = R.annexZ + 0.06;
  add(EX1, IX1, -19.90, EZ2, 'restroom-wall');
  add(EX1, R.menDoor.x1, IZ2, EZ2, 'restroom-wall'); add(R.menDoor.x2, R.womenDoor.x1, IZ2, EZ2, 'restroom-wall'); add(R.womenDoor.x2, EX2, IZ2, EZ2, 'restroom-wall');
  add(DX1, DX2, -19.90, IZ2, 'restroom-wall');
  add(IX1, DX1, AZ1, AZ2, 'restroom-wall'); add(DX2, R.nursingDoor.x1, AZ1, AZ2, 'restroom-wall'); add(R.nursingDoor.x2, 17.20, AZ1, AZ2, 'restroom-wall');
  add(R.nursingDoor.x1, R.nursingDoor.x2, AZ1, AZ2, 'nursing-door', !opts.nursing);
  add(16.85, 17.20, -19.88, -19.34, 'nursing-furn', false);
  add(13.72, 15.19, -19.90, -18.16, 'janitor', false);
  // 변기 칸(남 0번·여 0번 활성)
  const menW = R.menRoom.x2 - R.menRoom.x1, womW = R.womenRoom.x2 - R.womenRoom.x1;
  for (let i = 0; i < 3; i++) {
    add(R.menRoom.x1 + menW * i / 3 + 0.02, Math.min(R.menRoom.x1 + menW * (i + 1) / 3 - 0.06, 17.20), AZ2, AZ2 + 1.20, 'stall', i === 0);
    add(R.womenRoom.x1 + womW * i / 3 + 0.02, Math.min(R.womenRoom.x1 + womW * (i + 1) / 3 - 0.06, 17.20), AZ2, AZ2 + 1.20, 'stall', i === 0);
  }
  // 세면대(남 서벽 · 여 동벽, 0번 활성)
  const sinkZ0 = AZ2 + 1.20 + 0.64;
  for (let i = 0; i < 3; i++) {
    add(13.72, 14.26, sinkZ0 - i * 0.92 - 0.35, sinkZ0 - i * 0.92 + 0.35, 'sink', i === 0);
    add(16.90, 17.20, sinkZ0 - i * 0.92 - 0.35, sinkZ0 - i * 0.92 + 0.35, 'sink', i === 0);
  }
  // 3) 동쪽 ELV 카(닫힘 문 포함) + 타워 블록
  {
    const cz = CAB1.cz, dw = CAB1.dw, op1 = cz - dw / 2 - 0.05, op2 = cz + dw / 2 + 0.05, ps = 0.86, CT = 0.16;
    const PX = (u) => CAB1.x2 - u, OUT = (d) => CAB1.x1 - d;
    add(PX(-CT), PX(0.04), CAB1.z1 - CT, CAB1.z2 + CT, 'elevator');
    add(PX(-CT), OUT(CT), CAB1.z1 - CT, CAB1.z1 + 0.05, 'elevator');
    add(PX(-CT), OUT(CT), CAB1.z2 - 0.05, CAB1.z2 + CT, 'elevator');
    add(OUT(-0.02), OUT(CT), op1 - ps - 0.05, op1 - 0.02, 'elevator');
    add(OUT(-0.02), OUT(CT), op2 + 0.02, op2 + ps + 0.25, 'elevator');
    add(OUT(0.12), OUT(0.26), op1 - 0.04, op2 + 0.04, 'elevator-door', !opts.doorOpen);
    // PR #62 — ELV 타워 블록도 CAB1 파생(동벽 flush)
    add(CAB1.x1 + 0.02, CAB1.x2 + 0.21, CAB1.z1 - 0.96, CAB1.z1 - 0.21, 'elv-core'); add(CAB1.x1 + 0.02, CAB1.x2 + 0.21, CAB1.z2 + 0.21, CAB1.z2 + 1.48, 'elv-core');
  }
  // 4) 서쪽 서비스/창고 스트립(PR #65) — 창고 1~5 사이 해금형 경계 벽 4장 + 관리실↔창고 1 고정 분리 벽(양쪽 날개 고정 · 가운데 통로는 창고 1 해금 시 열림)
  {
    const I = S.inner, dt = S.divT, OB = S.officeBoundary, OP = OB.passage;
    add(S.x1, I.x1, I.z1, I.z2, 'service-wall'); add(I.x1, -18.05, S.z1, I.z1, 'service-wall'); add(I.x1, -18.05, I.z2, S.z2, 'service-wall');
    for (const wall of F1_WAREHOUSE_WALLS) {
      if (f1WarehouseWallOpen(wall.id, opts.unlocked || [])) continue;   // 해금된 경계 벽 OFF
      add(I.x1, -18.05, wall.z - dt / 2, wall.z + dt / 2, 'service-divider');
    }
    // 관리실↔창고 1 경계(z 13.50): 양쪽 날개 벽은 영구 고정(해금 토글 무관) · 가운데 통로는 창고 1 이 잠긴 동안만 패널로 막힌다
    add(I.x1, OP.x1, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
    add(OP.x2, -18.05, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
    if (!f1OfficeGateOpen(opts.unlocked || [])) add(OP.x1, OP.x2, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
  }
  // 5) 부티크(활성 가정) · 가벽(단계 미달)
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

/* ================= A. 좌표 단일 출처 ================= */
test('A1. 예약 영역 — 화장실(동북) · ELV(화장실 남쪽·에스컬레이터 북쪽) · 서쪽 스트립(건물 서벽 밖)', () => {
  assert.deepEqual(F1_EAST_CORE.rest, { x1: 13.60, x2: 17.55, z1: -20.25, z2: -13.05 });
  assert.deepEqual(F1_EAST_CORE.elv, { x1: 13.60, x2: 17.55, z1: -12.40, z2: -6.20 });
  assert.equal(overlaps(F1_EAST_CORE.rest, F1_EAST_CORE.elv), false, '화장실·ELV 예약 영역 겹침 0');
  assert.ok(F1_EAST_CORE.elv.z2 < 2.03, 'ELV 영역 남단이 에스컬레이터 웰(z 2.03~) 북쪽');
  assert.ok(F1_EAST_CORE.rest.z2 < F1_EAST_CORE.elv.z1, '화장실은 ELV 북쪽');
  assert.equal(F1_EAST_CORE.rest.x2, L.floor.x2, '동쪽 외벽 내면에 붙는다');
  // 스트립(PR #65 2배 폭) — x -25.45 ~ -17.55 (폭 7.90m) · z -20.25 ~ 18.0 · 건물 서벽(x -17.85~-17.55) 바깥
  assert.equal(S.x1, -25.45); assert.equal(S.x2, -17.55); assert.equal(S.z1, -20.25); assert.equal(S.z2, 18.00);
  assert.ok(Math.abs((S.x2 - S.x1) - 7.90) < EPS, '스트립 폭 7.90m = 기존 3.95m × 2');
  assert.equal(S.inner.x1, -25.25); assert.equal(S.inner.x2, -17.85);
  assert.ok(S.inner.x2 <= L.floor.x1 - 0.3, '스트립 안쪽 동면이 건물 서벽 바깥면(-17.85)에 닿음');
  assert.ok(S.inner.x1 > S.x1 && S.inner.z2 < S.z2, '스트립 안쪽은 외벽 두께 안쪽');
  // 기존 정문(door z 20.25)과 분리
  assert.ok(S.z2 < L.floor.z2, '스트립 남단(18.0)이 건물 남벽(20.25) 안쪽 — 정문 광장과 분리');
});

test('A2. 1F 엘리베이터 카 — 동쪽 코어 · 문은 서쪽(-x) · 카 내부 1.6×1.6 · 서쪽 카(다른 층) 불변', () => {
  assert.equal(elevCabOf(0), ELEV_CAB_1F);
  for (const def of FLOORS) if (def.code !== 0) assert.equal(elevCabOf(def.code), ELEV_CAB, `${def.id} 서쪽 카 유지`);
  assert.equal(CAB1.dir, -1);
  assert.ok(Math.abs((CAB1.x2 - CAB1.x1) - 1.6) < EPS && Math.abs((CAB1.z2 - CAB1.z1) - 1.6) < EPS, '카 내부 1.6×1.6');
  assert.ok(CAB1.x1 >= F1_EAST_CORE.elv.x1 && CAB1.x2 <= F1_EAST_CORE.elv.x2 && CAB1.z1 >= F1_EAST_CORE.elv.z1 && CAB1.z2 <= F1_EAST_CORE.elv.z2, '카가 ELV 예약 영역 안');
  assert.ok(CAB1.pad.x < CAB1.x1, '패드(문턱)가 문 쪽(서쪽)');
  assert.ok(Math.abs(CAB1.pad.x - (CAB1.x1 - 0.29)) < EPS, '패드 = 문 앞 0.29 (서쪽 카 OUT(0.29) 규칙과 대칭)');
  assert.equal(CAB1.pad.z, CAB1.cz);
  // 서쪽 카 규격 불변
  assert.equal(ELEV_CAB.x1, -18.29); assert.equal(ELEV_CAB.x2, -16.69); assert.equal(ELEV_CAB.z1, -3.30); assert.equal(ELEV_CAB.z2, -1.70);
  assert.equal(ELEV_OPEN.z1, -3.51); assert.equal(ELEV_OPEN.z2, -1.49);
});

test('A3. 1F 화장실(남향) — 문 2곳이 정면(z=-13.05) 안에 · 칸막이·부속 띠·방 범위 정합', () => {
  assert.equal(R.x1, F1_EAST_CORE.rest.x1); assert.equal(R.x2, F1_EAST_CORE.rest.x2);
  assert.equal(R.z1, F1_EAST_CORE.rest.z1); assert.equal(R.z2, F1_EAST_CORE.rest.z2);
  for (const D of [R.menDoor, R.womenDoor]) {
    assert.ok(D.x1 >= R.x1 + 0.2 && D.x2 <= R.x2 - 0.2, '문이 정면 폭 안');
    assert.ok(Math.abs((D.x2 - D.x1) - R.doorW) < EPS, '문 폭 1.0 유지');
    assert.ok(D.x2 < R.dividerX - 0.06 || D.x1 > R.dividerX + 0.06, '문이 칸막이와 겹치지 않는다');
  }
  assert.ok(R.menDoor.x2 <= R.dividerX - 0.12 && R.womenDoor.x1 >= R.dividerX + 0.3, '남자 문=서쪽 방 · 여자 문=동쪽 방');
  assert.ok(R.menRoom.x2 <= R.dividerX - 0.06 + EPS && R.womenRoom.x1 >= R.dividerX + 0.06 - EPS, '방 경계가 칸막이에 닿음');
  assert.ok(R.annexZ > R.z1 + 1.5 && R.annexZ < R.menRoom.z2, '부속(미화·수유) 띠가 방 북쪽');
  assert.ok(R.janitorRect.x2 <= R.dividerX && R.nursingRect.x1 >= R.dividerX, '미화실(서)·수유실(동)이 칸막이 양쪽');
  assert.ok(R.nursingDoor.x1 >= R.nursingRect.x1 + 0.1 && R.nursingDoor.x2 <= R.nursingRect.x2 - 0.1, '수유실 문이 수유실 앞벽 안');
  assert.equal(R.doorFront.z, R.z2 + 0.80, '손님 AI 화장실 목적지는 정면 0.8m 앞');
  assert.ok(R.doorFront.x >= R.menDoor.x1 && R.doorFront.x <= R.menDoor.x2, '목적지가 남자 문 정면');
  // 손님 목적지가 정면 콜라이더 밖(자유)
  assert.ok(R.doorFront.z > R.z2 + 0.3);
  // 1F 매립 블록은 더 이상 REST_BLOCKS 매립 공식(wallX+REST_DEPTH)을 쓰지 않는다
  assert.equal(REST_BLOCKS['1F'].inside, true);
  assert.ok(REST_BLOCKS['1F'].x2 <= L.floor.x2, 'REST_BLOCKS 1F x2 가 외벽 밖으로 나가지 않음');
  assert.equal(REST_BLOCKS['2F'].x1, 17.2, '2F 매립 블록 불변');
  // 2F 화장실 기단(옛 1F 매립 블록 자리)
  assert.ok(F1_REST_2F_PLINTH.x1 <= 17.55 && F1_REST_2F_PLINTH.x2 >= 22.35 && F1_REST_2F_PLINTH.z1 <= -8.6 && F1_REST_2F_PLINTH.z2 >= -0.47, '기단이 2F 화장실 풋프린트를 받친다');
});

test('A4. 서쪽 스트립 6칸(PR #65) — 창고 1~5 균일(6.75×7.90≈53.3㎡·16.1평) + 관리실(4.50×7.90≈35.6㎡·10.8평) · 직원실 제거 · 개구부 5곳이 각 방 안에 정확히', () => {
  assert.equal(S.rooms.length, 6, '직원실 제거 → 창고 1~5 + 관리실 6칸');
  assert.deepEqual(S.rooms.map((r) => r.id), ['warehouse-5', 'warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'office']);
  assert.equal(S.rooms.some((r) => r.id === 'staff-lounge' || r.kind === 'staff'), false, '직원실(직원휴게실) 정의 없음');
  assert.deepEqual(S.bays.map((b) => b.id), ['warehouse-1', 'warehouse-2', 'warehouse-3', 'warehouse-4', 'warehouse-5']);
  assert.deepEqual(S.dividers, [-13.50, -6.75, 0.00, 6.75, 13.50], '칸 경계 5개 = 해금형 4 + 관리실 고정 분리 벽 1');
  // 칸 경계 = 칸막이(zd ± 0.08)에 빈틈 없이 맞닿음
  const divH = S.divT / 2;
  for (let i = 0; i < S.rooms.length - 1; i++) {
    assert.ok(Math.abs(S.rooms[i].z2 - (S.dividers[i] - divH)) < 1e-6, `${S.rooms[i].id} 남단 = 칸막이 북면`);
    assert.ok(Math.abs(S.rooms[i + 1].z1 - (S.dividers[i] + divH)) < 1e-6, `${S.rooms[i + 1].id} 북단 = 칸막이 남면`);
  }
  assert.equal(S.rooms[0].z1, S.inner.z1); assert.equal(S.rooms[5].z2, S.inner.z2);
  // PR #65 창고 5칸 균일 — 33.75m ÷ 5 = 6.75m × 7.90m = 53.325㎡ ≈ 16.1평
  const zoneExpect = { 1: [6.75, 13.50], 2: [0.00, 6.75], 3: [-6.75, 0.00], 4: [-13.50, -6.75], 5: [-20.25, -13.50] };
  for (const b of S.bays) {
    assert.deepEqual([b.zone.z1, b.zone.z2], zoneExpect[b.number], `창고 ${b.number} 구역`);
    assert.ok(Math.abs((b.zone.z2 - b.zone.z1) - 6.75) < 1e-9, `창고 ${b.number} 칸 폭 6.75m`);
    const area = 6.75 * (S.x2 - S.x1);
    assert.ok(Math.abs(area - 53.325) < 1e-6 && Math.abs(area / 3.305785 - 16.13) < 0.05, '창고 칸 면적 ≈ 53.3㎡ · 16.1평');
    assert.equal(b.label, `창고 ${b.number}`);
  }
  assert.equal(S.bayCount, 5); assert.equal(S.baySpan, 6.75); assert.equal(S.bayWidth, 7.90);
  assert.equal(S.bayArea, 53.33); assert.equal(S.bayPyeong, 16.1);
  assert.ok(Math.abs((S.x2 - S.x1) - 7.90) < 1e-9, '스트립 폭 7.90m');
  const o = S.rooms[5];
  assert.equal(o.z1, 13.58); assert.equal(o.z2, 17.80);
  assert.ok(Math.abs((18.00 - 13.50) - 4.50) < 1e-9, '관리실 4.50m');
  assert.equal(S.officeSpan, 4.50); assert.equal(S.officeArea, 35.55); assert.equal(S.officePyeong, 10.8);
  assert.ok(Math.abs(4.50 * 7.90 - 35.55) < 1e-9, '관리실 35.55㎡ ≈ 10.8평');
  assert.ok(Math.abs((S.rooms[4].zone.z2) - 13.50) < 1e-9, '창고 1 남측 경계 = 관리실 경계 13.50');
  assert.ok(Math.abs((S.z2 - S.z1) - 38.25) < 1e-9, '전체 길이 38.25m = 창고 33.75 + 관리실 4.50');
  // 사인/바닥 톤이 구역마다 다르다
  assert.equal(new Set(S.rooms.map((r) => r.tone)).size, 6, '구역별 바닥 톤 6색');
  assert.equal(new Set(S.rooms.map((r) => r.stripe)).size, 6, '구역별 색 띠 6색');
  for (const r of S.rooms) { assert.ok(r.label && r.sub, '구역 라벨·설명'); }
  assert.match(o.sub, /관리실|확장|스킬/);
  // PR #61 — 브랜드 고정 이름표 완전 제거
  for (const b of S.bays) {
    assert.doesNotMatch(`${b.label} ${b.sub} ${b.lockedLabel} ${b.lockedSub}`, /CHANELLA|BOTANIC|LUMIÈRE|창고 [ABC]/);
    assert.equal(f1WarehouseSign(b.id, true).main, `창고 ${b.number}`);
    assert.equal(f1WarehouseSign(b.id, false).main, `창고 ${b.number} · 미해금`);
  }
  // 관리실↔창고 1 고정 분리 벽 + 가운데 열린 통로(2.60m) — 날개 벽 2장은 영구 고정
  const OB = S.officeBoundary, OP = OB.passage;
  assert.equal(OB.z, 13.50);
  assert.ok(Math.abs(OP.w - 2.60) < 1e-9 && Math.abs((OP.x2 - OP.x1) - 2.60) < 1e-9, '가운데 통로 폭 2.60m');
  assert.ok(OP.w >= 2.2 && OP.w <= 2.6, '통로 2.2~2.6m');
  assert.ok(Math.abs(OB.wingWest.x2 - OP.x1) < 1e-9 && Math.abs(OP.x2 - OB.wingEast.x1) < 1e-9, '날개 벽이 통로 양옆에 빈틈 0');
  assert.equal(OB.wingWest.x1, S.inner.x1); assert.equal(OB.wingEast.x2, S.inner.x2);
  assert.ok(Math.abs((OB.wingWest.x2 - OB.wingWest.x1) - 2.40) < 1e-9 && Math.abs((OB.wingEast.x2 - OB.wingEast.x1) - 2.40) < 1e-9);
  // 서벽 개구부 5곳 — 각각 자기 방의 z 범위 안, 폭 ≥ 0.9, 문끼리 겹침 0, 어떤 칸막이도 가로지르지 않는다
  assert.equal(F1_WEST_DOORS.length, 5);
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.room), ['warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'office']);
  for (const d of F1_WEST_DOORS) {
    const room = S.rooms.find((r) => r.id === d.room);
    assert.ok(room, `${d.id} 대상 방`);
    assert.ok(d.z1 >= room.z1 && d.z2 <= room.z2 + 0.02, `${d.id} 개구부가 ${room.id} 범위 안`);
    assert.ok(d.z2 - d.z1 >= 0.9 - EPS, `${d.id} 폭 ≥ 0.9`);
    assert.ok(Math.abs((d.z2 - d.z1) - d.w) < 0.011, `${d.id} 폭 = w`);
    assert.ok(d.h >= 2.2, `${d.id} 높이`);
    for (const zd of S.dividers) assert.ok(d.z2 <= zd - divH + 1e-9 || d.z1 >= zd + divH - 1e-9, `${d.id} 개구부가 칸막이 z=${zd} 를 가로지르지 않는다`);
  }
  for (let i = 0; i < F1_WEST_DOORS.length; i++) for (let j = i + 1; j < F1_WEST_DOORS.length; j++) {
    const p = F1_WEST_DOORS[i], q = F1_WEST_DOORS[j];
    assert.ok(p.z2 <= q.z1 || q.z2 <= p.z1, `${p.id}·${q.id} 개구부 겹침 0`);
  }
  // 창고 5 는 홀 쪽 문이 없다 — 창고 4|5 경계(z -13.50) 해금 시에만 이어진다
  assert.equal(F1_WEST_DOORS.some((d) => d.room === 'warehouse-5'), false, '창고 5 홀 쪽 문 0');
  const sc = F1_WEST_DOORS.find((d) => d.id === 'svc-w4');
  assert.ok(sc.z2 <= -12.40 + 1e-9 && sc.z1 >= -13.40 - 1e-9, '창고 4 개구부 = 두 부티크 사이 통로(-13.40~-12.40) 안');
  assert.ok(sc.z1 < -12.75 && sc.z2 > -12.75, '격자 통행 칸 z −12.75 가 개구부 안');
  // 옛 1F ELV 개구부(ELEV_OPEN)는 서비스 도어가 아니다 — 어떤 개구부도 겹치지 않는다(2F ELV 개구부는 위층에 그대로)
  assert.equal(F1_WEST_DOORS.some((d) => d.z1 < ELEV_OPEN.z2 && d.z2 > ELEV_OPEN.z1), false, '옛 ELV 개구부 도어 잔존 0');
  // 관리실 개구부는 2단계 가벽(s2-west-outer z 2.2~13.5) 남쪽 로비 구간
  const so = F1_WEST_DOORS.find((d) => d.id === 'svc-office');
  assert.ok(so.z1 > 13.5, '관리실 개구부가 로비 서쪽(가벽 밖)');
});

/* ================= B. API 모양 · 모듈 배선 ================= */
test('B1. shop_in_shop.js 1F 화장실 — applyRestroomState 가 쓰는 필드 모양 전부', () => {
  for (const key of ['id', 'floor', 'group', 'x1', 'x2', 'z1', 'z2', 'az2', 'men', 'women', 'janitor', 'nursing', 'nursingInner', 'janitorCol', 'nursingCol', 'nurseFurnCols', 'janRect', 'nurseRect']) {
    assert.match(shopSrc, new RegExp(`(^|\\s)${key}[,:]`), `unit 필드 ${key}`);
  }
  assert.match(shopSrc, /stalls\.push\(\{ group: st, bidet: bd, pos: \{ x: scx, z: rz1 \+ 0\.6 \}, collider: col \}\);/);
  assert.match(shopSrc, /sinks\.push\(\{ group: sg, mirror: mir, pos: \{ x: [^}]+\}, collider: scol \}\);/);
  assert.match(shopSrc, /return \{ rz1, rz2, stalls, sinks, dryer, powder/);
  assert.match(shopSrc, /export function buildRestroom1FSouth\(/);
  assert.match(shopSrc, /W\.restrooms\['1F'\] = rest;/);
  assert.match(shopSrc, /export function buildShopInShop1F\(scene, W\) \{[\s\S]*?const host = \(W\.floorGroups && W\.floorGroups\['1F'\]\) \|\| scene;/);
  // 수유실 문 콜라이더(개방 전 잠금) · 미화실 콜라이더 · 수유실 가구 콜라이더
  assert.match(shopSrc, /tag: 'nursing-door'/); assert.match(shopSrc, /tag: 'nursing-furn', active: false/); assert.match(shopSrc, /tag: 'janitor', active: false/);
  // store.js 가 buildFloors 뒤 1회 호출 · floors.js 1F 매립 유닛 건설 제외
  assert.match(storeSrc, /import \{ buildShopInShop1F \} from '\.\/shop_in_shop\.js';/);
  assert.match(storeSrc, /buildWarehouseWorld\(scene, W, M\);\n  \/\/ 2027-01-03 PR #60[^\n]*\n  buildShopInShop1F\(scene, W\);/);
  assert.match(floorsSrc, /for \(const fid of \['2F', '3F', '4F', '5F', 'B1'\]\) \{\n    const rb = REST_BLOCKS\[fid\];/);
  assert.doesNotMatch(floorsSrc, /for \(const fid of \['1F', '2F'/);
  // floors.js 손님 AI 화장실 목적지 = 1F 화장실 새 남향 정문 앞
  assert.match(floorsSrc, /W\.restroom = \{ x: F1_REST_LAYOUT\.doorFront\.x, z: F1_REST_LAYOUT\.doorFront\.z, door: \{ x: F1_REST_LAYOUT\.doorFront\.x, z: F1_REST_LAYOUT\.doorFront\.z \}, floor: 0 \};/);
  // 2F 화장실 기단
  assert.match(shopSrc, /export function buildRest2FPlinth\(/);
});

/* ================= C. 실제 NavWorld 경로 ================= */
test('C1. 1단계(Day 1) — 서쪽 스트립 잠금(f1StageAt=2) · 로비→스트립/북측 홀/동쪽 코어 우회 경로 0', () => {
  assert.equal(f1StageAt(-19.6, 0), 2, '창고 2 = 2단계');
  assert.equal(f1StageAt(-19.6, 16), 2, '관리실 = 2단계');
  assert.equal(f1StageAt(-18.0, -19.5), 2, '창고 5 = 2단계');
  assert.equal(f1StageAt(-17.25, 0.25), 2, '서벽 문턱 띠도 2단계');
  assert.equal(f1StageGate(-19.6, 0, 1), false);
  assert.equal(f1StageGate(-19.6, 0, 2), true);
  assert.equal(f1StageAt(-16.75, 16.0), 0, '로비는 공용(불변)');
  assert.equal(f1StageAt(16.5, -12.2), 0, '동쪽 코어 앞 홀은 공용(불변)');
  const nav = navFor(1);
  assert.equal(hasPath(nav, -8.6, 16.8, -19.0, 16.0), false, '1단계 로비→관리실(스트립) 0');
  assert.equal(hasPath(nav, -8.6, 16.8, -19.6, 0.25), false, '1단계 로비→창고 2 0');
  assert.equal(hasPath(nav, -8.6, 16.8, 0, -5.0), false, '1단계 로비→북측 홀 0');
  assert.equal(hasPath(nav, -8.6, 16.8, 16.5, -12.2), false, '1단계 로비→화장실 앞 0 (동측 띠 봉쇄 유지)');
  assert.equal(hasPath(nav, -16.0, 0.25, -19.6, 0.25), false, '1단계 홀→창고 2 문 0');
});

test('C2. 2단계(PR #65) — 로비↔관리실 · 관리실↔창고 1 고정 벽 가운데 통로 · 창고 1~5 연속 해금 시 일직선 · 창고 문 4곳↔홀 · 화장실 남향 출입 · ELV 문 앞까지 도보', () => {
  const nav = navFor(2, { doorOpen: true, unlocked: F1_WAREHOUSE_UNLOCK.ids });
  const P = [
    ['로비→관리실(서벽 svc-office 개구부)', -8.6, 16.8, -21.5, 16.0],
    ['관리실→창고 1(고정 분리 벽 가운데 열린 통로)', -21.5, 16.0, -21.5, 10.0],
    ['창고 1→창고 2', -21.5, 10.0, -21.5, 3.4],
    ['창고 2→창고 3', -21.5, 3.4, -21.5, -3.4],
    ['창고 3→창고 4', -21.5, -3.4, -21.5, -10.1],
    ['창고 4→창고 5', -21.5, -10.1, -21.5, -16.9],
    ['스트립 남단→북단 일직선', -21.5, 16.0, -21.5, -16.9],
    ['창고 1 문↔홀 (svc-w1 z 6.95~8.05)', -16.0, 7.5, -21.5, 7.5],
    ['창고 2 문↔홀 (svc-w2 z 0.20~1.30)', -16.0, 0.75, -21.5, 0.75],
    ['창고 3 문↔홀 (svc-w3 z -6.55~-5.45)', -16.0, -6.0, -21.5, -6.0],
    ['창고 4 문↔홀 (svc-w4 z -13.40~-12.41)', -16.0, -12.9, -21.5, -12.9],
    ['북측 홀→화장실 앞(동쪽 통로 경유)', -16.0, -12.9, 16.5, -12.2],
    ['화장실 남자 문 앞(손님 목적지)', -8.6, 10.0, R.doorFront.x, R.doorFront.z],
    ['화장실 여자 문 앞', 16.5, -12.2, 16.35, -12.4],
    ['화장실 앞→ELV 문 앞 패드', 14.4, -12.2, CAB1.pad.x, CAB1.pad.z],
    ['서쪽 통로→화장실 여자 문 앞', 14.4, -9.3, 16.35, -12.4],
    ['ELV 카 내부(문 열림)', 14.4, -12.2, CAB1.x1 + 0.8, CAB1.cz],
  ];
  for (const [name, ax, az, bx, bz] of P) assert.ok(hasPath(nav, ax, az, bx, bz), name);
  // 남자 방 안(변기 칸 밖) 통행 · 여자 방 안 통행
  assert.equal(nav.pointFree(0, 14.45, -15.0, 0.26), true, '남자 방 안 서 있는 자리');
  assert.equal(nav.pointFree(0, 16.30, -15.0, 0.26), true, '여자 방 안 서 있는 자리');
  // 수유실 — 잠금(기본) 이면 문 콜라이더가 막고, 열면 들어간다
  const navNurse = navFor(2, { doorOpen: true, nursing: true });
  assert.ok(hasPath(navNurse, 16.3, -15.0, 16.5, -18.6), '수유실 개방 후 입장');
  assert.equal(hasPath(nav, 16.3, -15.0, 16.5, -18.6), false, '수유실 잠금 중 입장 0');
  // 변기 칸 0(활성)은 막힘 — 서 있는 자리에서 칸 중심으로 경로 0
  assert.equal(nav.pointFree(0, 14.0, -17.4, 0.26), false, '남자 변기 칸 0 막힘');
});

test('C3. 서벽 개구부 5곳 — 0.5m 격자 통행 칸이 개구부 안에 들어온다(부티크 콜라이더 활성 최악 조건) · 관리실↔창고 1 고정 분리 벽(양쪽 날개 고정 · 가운데 통로만 창고 1 해금 시 열림)', () => {
  const nav = navFor(2, { doorOpen: true, unlocked: F1_WAREHOUSE_UNLOCK.ids });
  const grid = []; for (let j = 0; j < 153; j++) grid.push(-26 + (j + 0.5) * 0.5);
  for (const d of F1_WEST_DOORS) {
    const zs = grid.filter((z) => z > d.z1 && z < d.z2);
    const ok = zs.some((z) => nav.pointFree(0, -17.75, z, 0.26) && nav.pointFree(0, -17.25, z, 0.26));
    assert.ok(ok, `${d.id} 개구부 — 격자 통행 칸 없음(문 z ${d.z1}~${d.z2})`);
  }
  // 창고 1~5 사이 경계 벽 4장은 해금 전 기본 = 막힌 벽
  const locked = navFor(2, { doorOpen: true, unlocked: [] });
  for (const w of F1_WAREHOUSE_WALLS) assert.equal(locked.pointFree(0, -21.55, w.z, 0.26), false, `잠긴 경계 벽 z=${w.z} 통행 불가`);
  const OB = S.officeBoundary, OP = OB.passage;
  // 관리실↔창고 1 경계: 양쪽 날개 벽은 해금 여부와 무관하게 영구 고정(통행 0)
  for (const [label, nav0] of [['잠김', locked], ['전 칸 해금', nav]]) {
    assert.equal(nav0.pointFree(0, -24.0, OB.z, 0.26), false, `${label}: 서쪽 날개 벽 통행 0`);
    assert.equal(nav0.pointFree(0, -19.0, OB.z, 0.26), false, `${label}: 동쪽 날개 벽 통행 0`);
    assert.equal(nav0.lineFree(0, -24.0, OB.z - 0.6, -24.0, OB.z + 0.6, 0.2), false, `${label}: 서쪽 날개 벽 직선 통과 0`);
    assert.equal(nav0.lineFree(0, -19.0, OB.z - 0.6, -19.0, OB.z + 0.6, 0.2), false, `${label}: 동쪽 날개 벽 직선 통과 0`);
  }
  // 가운데 통로: 창고 1 이 잠긴 동안에는 잠금 패널이 막고, 창고 1 해금 시 열린다
  assert.equal(locked.pointFree(0, -21.55, OB.z, 0.26), false, '창고 1 잠김: 관리실↔창고 1 통로 패널 막힘');
  assert.equal(locked.lineFree(0, -21.55, OB.z - 0.8, -21.55, OB.z + 0.8, 0.2), false, '창고 1 잠김: 통로 직선 통과 0');
  const lockedGated = navFor(2, { doorOpen: true, unlocked: [], warehouseGate: f1WarehouseGateFn([]) });
  assert.ok(hasPath(lockedGated, -8.6, 16.8, -21.5, 16.0), '관리실은 창고가 잠겨도 로비 개구부로 들어간다');
  assert.equal(hasPath(lockedGated, -21.5, 16.0, -21.5, 10.0), false, '창고 1 잠김(게이트 포함): 관리실→창고 1 경로 0');
  assert.ok(nav.pointFree(0, -21.55, OB.z, 0.26), '전 칸 해금: 가운데 통로 통행');
  assert.ok(nav.lineFree(0, -21.55, OB.z - 0.8, -21.55, OB.z + 0.8, 0.2), '전 칸 해금: 통로 직선 통과');
  for (const z of [-0.5, 0.5]) assert.ok(nav.pointFree(0, -21.55 + z, OB.z, 0.26), `통로 폭 안 x ${(-21.55 + z).toFixed(2)}`);
});

/* ================= D. 엘리베이터 카 판정 ================= */
test('D1. inElevCabRegion — 1F 카(문 서쪽) · 서쪽 카(문 동쪽) 대칭 판정', () => {
  // 1F 동쪽 카(PR #62: 동벽 flush · x 15.74~17.34)
  const c1x = CAB1.x1 + 0.8;
  assert.equal(inElevCabRegion(CAB1, c1x, -9.3), true, '카 안');
  assert.equal(inElevCabRegion(CAB1, CAB1.x1 - 0.1, -9.3), true, '문 개구부 여유(서쪽 0.25)');
  assert.equal(inElevCabRegion(CAB1, CAB1.x1 - 0.3, -9.3), false, '문 밖');
  assert.equal(inElevCabRegion(CAB1, CAB1.x2 + 0.02, -9.3), false, '뒷벽 너머');
  assert.equal(inElevCabRegion(CAB1, c1x, CAB1.z1 - 0.02), false, '북벽 너머');
  // 서쪽 카(기존 규칙 그대로: x1+0.07 ~ x2+0.25)
  assert.equal(inElevCabRegion(ELEV_CAB, -17.5, -2.5), true);
  assert.equal(inElevCabRegion(ELEV_CAB, ELEV_CAB.x2 + 0.2, -2.5), true);
  assert.equal(inElevCabRegion(ELEV_CAB, ELEV_CAB.x1 - 0.1, -2.5), false);
  assert.equal(inElevCabRegion(ELEV_CAB, ELEV_CAB.x2 + 0.3, -2.5), false);
});

test('D2. ELV 카 콜라이더 — 닫힘 문은 서쪽에서 카 내부 진입 차단 · 열림(문 콜라이더 off) 이면 문 앞 패드→카 내부 통과', () => {
  const closed = navFor(2, { doorOpen: false });
  const c1x = CAB1.x1 + 0.8;
  const doorStripX = CAB1.x1 - 0.19;   // 문 콜라이더 띠(OUT(0.12)~OUT(0.26))
  assert.ok(hasPath(closed, 14.4, -12.2, CAB1.pad.x, CAB1.pad.z), '문 앞 패드까지는 닫힘 상태에서도 도달');
  assert.equal(closed.pointFree(0, c1x, -9.3, 0.26), true, '카 안 자체는 비어 있음');
  assert.equal(hasPath(closed, 12.0, -9.3, c1x, -9.3), false, '닫힘 문 너머로 카 내부 경로 0');
  // 문 콜라이더의 x 띠는 서쪽에서 카로 들어가는 유일한 입구를 막는다
  assert.equal(closed.pointFree(0, doorStripX, -9.3, 0.26), false, '닫힘 문 자리');
  const open = navFor(2, { doorOpen: true });
  assert.equal(hasPath(open, 12.0, -9.3, c1x, -9.3), true, '열림 — 서쪽에서 카 안으로 통과');
  assert.equal(hasPath(open, c1x, -9.3, -16.0, -2.5), true, '카 안 → 서쪽 통로 → 북측 홀');
  // PR #62 — 타워는 동벽에 flush: 서쪽 통로(x 13.6~15.74) 열림 · 타워-동벽 틈(1.45m 통로)은 사라졌다(카 뒤 x 17.4 막힘)
  assert.ok(open.pointFree(0, 14.5, -9.3, 0.26) && open.pointFree(0, 14.5, -11.5, 0.26) && open.pointFree(0, 14.5, -7.0, 0.26), '타워 서쪽 통로 2.1m+');
  assert.equal(open.pointFree(0, 17.45, -9.3, 0.26), false, '타워-동벽 틈 0(동벽 flush)');
  // 화장실 남향 문 앞 광장(타워 북면 z -11.06 앞 z -13.05 까지 1.99m) 확보
  assert.ok(open.pointFree(0, 15.0, -12.2, 0.26) && open.pointFree(0, 16.35, -12.4, 0.26), '화장실 문 앞 광장 확보');
});

/* ================= E. 소스 배선 ================= */
test('E1. floors.js buildElevatorCore — elevCabOf(층)·문 여는 쪽(dir) 대칭 빌더 · 패드 층별 등록', () => {
  assert.match(floorsSrc, /const cab = elevCabOf\(def\.code\);\n  const dir = cab\.dir === -1 \? -1 : 1;/);
  assert.match(floorsSrc, /const PX = \(u\) => \(dir > 0 \? x1 \+ u : x2 - u\);/);
  assert.match(floorsSrc, /const OUT = \(d\) => \(dir > 0 \? x2 \+ d : x1 - d\);/);
  assert.match(floorsSrc, /const pocketX = dir \* 0\.135;/);
  assert.match(floorsSrc, /W\.elevatorPads\[def\.code\] = pad;/);
  assert.match(floorsSrc, /const pad = cab\.pad \? \{ x: cab\.pad\.x, z: cab\.pad\.z \} : \{ x: OUT\(0\.29\), z: cz \};/);
  // 서벽 카의 옛 고정 좌표 잔존 0 (카 x 좌표가 상수 하드코딩에서 cab 파생으로 바뀜)
  assert.doesNotMatch(floorsSrc, /const DX = -6\.24;/);
});

test('E2. game.js — 층별 승하차 패드 · 카 천장/판정 · 미니맵 E/V 사각형', () => {
  assert.match(gameSrc, /function elevatorPadOf\(floorCode\) \{[\s\S]*?return pads\[floorCode\] \|\| \(W && W\.elevatorPad\) \|\| \{ x: -16\.56, z: -2\.5 \};/);
  assert.match(gameSrc, /const p = pads\[cur\] \|\| \(W && W\.elevatorPad\) \|\| \{ x: -16\.56, z: -2\.5 \};\s+\/\/ 지금 층/);
  assert.match(gameSrc, /const pDst = pads\[floor\] \|\| \(W && W\.elevatorPad\) \|\| \{ x: -16\.56, z: -2\.5 \};/);
  assert.match(gameSrc, /c\.pos\.set\(pDst\.x, 0, pDst\.z\);/);
  assert.match(gameSrc, /function staffTeleportFloor\(s, layer\) \{\n  const pads = \(W && W\.elevatorPads\) \|\| \{\};\n  const pad = pads\[layer\] \|\|/);
  assert.match(gameSrc, /for \(const st of sets\) \{\n    const pad = elevatorPadOf\(st\.floor\);/);
  assert.match(gameSrc, /pads: W\.elevatorPads \|\| \{\}/);
  assert.match(gameSrc, /if \(G\.transport\.elevator\) \{ const _cab = elevCabOf\(layer\); rect\(_cab\.x1, _cab\.x2, _cab\.z1, _cab\.z2,/);
  // inElevatorCab — eval 추출 테스트(player_motion T11)가 기대하는 시그니처 유지 + 양쪽 카 판정
  assert.match(gameSrc, /function inElevatorCab\(x, z\) \{\n  \/\/ 2027-01-03 PR #60: 1F 카는 동쪽 코어[^\n]*\n  return inElevCabRegion\(ELEV_CAB, x, z\) \|\| inElevCabRegion\(ELEV_CAB_1F, x, z\);\n\}/);
  assert.ok(gameSrc.includes('inElevatorCab(player.pos.x, player.pos.z)'), 'playerMotionAllowed 게이트 문자열 유지');
  assert.match(gameSrc, /function camCeilY\(floor, x, z, baseY\) \{\n  \/\/ 엘리베이터 카 내부[^\n]*\n  const cab = elevCabOf\(floor\);/);
});

test('E3. pathfind.js inRegion — 층별 카 + 1F 서비스 스트립 통행역', () => {
  assert.match(pathSrc, /if \(INTERIOR_LAYERS\.includes\(ly\) && inElevCabRegion\(elevCabOf\(ly\), x, z, 0\.07, 0\.25, 0\.05\)\) return true;/);
  assert.match(pathSrc, /if \(x > F1_SERVICE_STRIP\.x1 \+ 0\.30 && x < L\.floor\.x1 \+ 0\.35 && z > F1_SERVICE_STRIP\.z1 \+ 0\.30 && z < F1_SERVICE_STRIP\.z2 - 0\.30\) return true;/);
});

test('E4. store.js — 1F 동벽 콜라이더 연속(PRAMP 문만 제외) · 서벽 문 5곳 분할 · 1F 화장실 매립 개구부 제거', () => {
  assert.match(storeSrc, /const zr = \[\[F\.z1, PRAMP\.door\.z1\], \[PRAMP\.door\.z2, F\.z2\]\];/);
  assert.doesNotMatch(storeSrc, /RB1/);
  assert.match(storeSrc, /const SHELL_E_HOLES = \[\n    \{ z1: RB2\.z1 - 0\.12, z2: RB2\.az2 \+ 0\.12, y1: F\.h1, y2: F\.h1 \+ 3\.12 \},\n  \];/);
  assert.match(storeSrc, /for \(const d of \[\.\.\.F1_WEST_DOORS\]\.sort\(\(a, b\) => a\.z1 - b\.z1\)\) \{/);
  // 동벽 2F 화장실 매립 블록 자리 콜라이더 없음(1F 동벽은 연속) — 옛 매립 블록 z 구간을 자르는 INC cut 잔존 0
  assert.doesNotMatch(storeSrc, /RB1\.z1 - 0\.12/);
});
