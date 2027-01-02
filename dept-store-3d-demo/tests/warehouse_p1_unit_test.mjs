/* MGD-WAREHOUSE-001 Phase 1 — 창고·하역장 루프 + P2 결함 2건 단위 검증 (2027-01-02 · feat/warehouse-p1-20270102)
   실행: node --test dept-store-3d-demo/tests/warehouse_p1_unit_test.mjs
   A. layout 단일 출처: 1F 서측 하역장 (-12.0, 22.5) 12자리 · surfaceY 0.16m · 보행 확장 · 층별 공용 창고 6곳
   B. 실제 NavWorld(pathfind.js): 12/12자리 보행 가능 · 정문/첫 매장 → 하역장 경로 · 보도 띠 연결 · 잠긴 구역 불변
   C. warehouse.js: delivery_box 도착/꺼내기/이동(원자적) · 압축함 카운터 · 미니 재고함 · 구세이브 호환 · 직렬화 왕복
   D. P2 결함 수정 ① spawnFloorBox 비1F 바닥 높이 0 → boxSpawnY(실행 검증) ② overflowTake 미호출 → reclaimOverflow(실행 검증·롤백)
   E. game.js/ store.js/warehouse_world.js 연결 + deliverBox/pickupBox 실제 원문 실행 · InstancedMesh +1콜 구조 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const WH = await import(url.pathToFileURL(path.join(jsDir, 'warehouse.js')).href);
const Econ = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);
const THREE = await import(url.pathToFileURL(path.join(root, 'vendor', 'three.module.js')).href);

const gameSrc = read('game.js');
const pathSrc = read('pathfind.js');
const worldSrc = read('warehouse_world.js');
const storeSrc = read('store.js');
const layoutSrc = read('layout.js');
const { L, FLOOR_Y } = Layout;
const DOCK = Layout.LOADING_DOCK;

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) throw new Error(`function ${name} 없음`);
  let i = source.indexOf('(', idx), pd = 0;
  for (; i < source.length; i++) {
    if (source[i] === '(') pd++;
    else if (source[i] === ')') { pd--; if (pd === 0) break; }
  }
  let j = source.indexOf('{', i), depth = 0;
  for (; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}

/* ================= A. layout 단일 출처 ================= */
test('A1. 1F 서측 하역장 — (-12.0, 22.5) · 12자리 · surfaceY 0.16m · 보행 확장이 기존 보도 띠(x > -9.3)와 0.5m 겹침', () => {
  assert.equal(DOCK.cx, -12.0); assert.equal(DOCK.cz, 22.5);
  assert.equal(DOCK.capacity, 12); assert.equal(DOCK.cols * DOCK.rows, 12);
  assert.equal(DOCK.surfaceY, 0.16, '야외 데크·loading_pallet 데크 상면(0.160m) 기준');
  assert.equal(DOCK.floor, 0); assert.equal(DOCK.floorId, '1F');
  const w = DOCK.walk;
  // 2027-01-03 PR #62: 압축함을 서쪽 스트립 바깥(-20.0, 22.6)으로 옮기며 보행 확장을 서쪽 -21.3 까지 넓혔다
  assert.deepEqual([w.x1, w.x2, w.z1, w.z2], [-21.3, -8.8, 20.45, 24.4]);
  // 기존 inRegion 술어(정문 앞 보도 띠: x > -9.3)는 하역장 중심을 거절했다 (Claude CTO #255 0/12)
  assert.equal(-12.0 > -9.3, false);
  // 동쪽 끝 -8.8 < -9.3 → 기존 보도 띠(x > -9.3 && z 20.2~21.95)와 실제 겹침
  assert.ok(w.x2 > -9.3 && w.x1 < -9.3, '보도 띠와 x 0.5m 겹침');
  assert.ok(w.z1 < L.floor.z2 + 1.7, '보도 띠 z 구간과 겹침');
  // 압축함은 로비 유리창 바로 뒤(-13.75, 21.0)가 아니라 서쪽 스트립 바깥 전용 수거 구역(-20.0, 22.6) — 건물 유리창(x -17.55~) 서쪽 밖이다
  const rc = DOCK.recycler.collider;
  assert.equal(DOCK.recycler.x, -20.0); assert.equal(DOCK.recycler.z, 22.6);
  assert.ok(rc.x2 < L.floor.x1 - 0.5, '압축함이 건물 서벽·로비 유리창(x -17.55~) 밖');
  assert.ok(rc.x1 > w.x1 && rc.x2 < w.x2 && rc.z1 > w.z1 && rc.z2 < w.z2, '압축함이 보행 확장 안');
  // 12자리(x -13.14~-10.86)와 겹치지 않는다
  assert.ok(rc.x2 < -13.14, '압축함이 하역장 12자리 동쪽/서쪽 어느 쪽에도 걸치지 않음');
});

test('A2. 층별 공용 창고 6곳(1F·2F·B1·3F·4F·5F) — Phase 1 은 1F 하역장만 activeP1 · 상위 층 surfaceY=floorY', () => {
  const keys = Object.keys(Layout.FLOOR_DEPOTS).map(Number).sort((a, b) => a - b);
  assert.deepEqual(keys, [-1, 0, 1, 3, 4, 5]);
  assert.equal(Layout.depotDef(0).capacity, 12);
  for (const f of [1, -1, 3, 4, 5]) {
    const d = Layout.depotDef(f);
    assert.equal(d.capacity, 6, `depot ${d.floorId} capacity`);
    assert.equal(d.surfaceY, FLOOR_Y[f], `depot ${d.floorId} surfaceY=floorY`);
    assert.equal(d.activeP1, false);
  }
  assert.equal(Layout.depotDef(0).activeP1, true);
  assert.equal(Layout.depotDef(99).floor, 0, '알 수 없는 층은 1F 하역장 기본');
});

test('A3. 슬롯 12자리 월드 좌표 — 행 우선(row-major) · 모두 보행 확장 안 · y=0.16', () => {
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const p = Layout.depotSlotWorld(0, i);
    assert.equal(p.y, 0.16);
    assert.ok(p.x > DOCK.walk.x1 + 0.2 && p.x < DOCK.walk.x2 - 0.2, `slot ${i} x`);
    assert.ok(p.z > DOCK.walk.z1 + 0.2 && p.z < DOCK.walk.z2 - 0.2, `slot ${i} z`);
    const k = p.x + ',' + p.z;
    assert.ok(!seen.has(k), '슬롯 좌표 고유'); seen.add(k);
  }
  assert.deepEqual(Layout.depotSlotWorld(0, 0), { x: -13.14, z: 21.8, y: 0.16 });
  assert.deepEqual(Layout.depotSlotWorld(0, 5), { x: -12.38, z: 22.5, y: 0.16 });
  assert.deepEqual(Layout.depotSlotWorld(0, 11), { x: -10.86, z: 23.2, y: 0.16 });
  assert.deepEqual(Layout.depotSlotWorld(1, 0), { x: -15.7, z: -0.36, y: 4.0 });
});

/* ================= B. 실제 NavWorld(pathfind.js) ================= */
function buildNav() {
  const F = L.floor, d = L.door;
  const cols = [];
  // 1F 남벽(문 개구부 제외) — store.js 와 같은 좌표
  cols.push({ x1: F.x1, x2: d.x1, z1: F.z2 - 0.25, z2: F.z2 + 0.3, floor: 0, tag: 'wall', active: true });
  cols.push({ x1: d.x2, x2: F.x2, z1: F.z2 - 0.25, z2: F.z2 + 0.3, floor: 0, tag: 'wall', active: true });
  // 1F 1단계 가림막(until > 1)
  for (const b of Layout.F1_STAGE_BARRIERS) {
    if (b.until > 1) cols.push({ x1: b.rect[0], x2: b.rect[1], z1: b.rect[2], z2: b.rect[3], floor: 0, tag: 'f1stage-barrier-' + b.id, active: true });
  }
  // 광장 화분·정문 볼라드·하역장 압축함·벤치
  for (const [px, pz] of [[-11.5, 21.0], [11.5, 21.0], [-16.5, 21.0], [16.5, 21.0]]) cols.push({ x1: px - 0.45, x2: px + 0.45, z1: pz - 0.45, z2: pz + 0.45, floor: 0, tag: 'planter', active: true });
  for (let i = -4; i <= 4; i++) { const bx = i * 3.1; if (Math.abs(bx) < 4.6) continue; cols.push({ x1: bx - 0.14, x2: bx + 0.14, z1: L.parking.z1 - 0.49, z2: L.parking.z1 - 0.21, floor: 0, tag: 'bollard', active: true }); }
  const rc = DOCK.recycler.collider;
  cols.push({ x1: rc.x1, x2: rc.x2, z1: rc.z1, z2: rc.z2, floor: 0, tag: 'warehouse-recycler', active: true });
  for (const [bx, bz] of [[-7.5, 24.6], [7.5, 24.6]]) cols.push({ x1: bx - 1.2, x2: bx + 1.2, z1: bz - 0.4, z2: bz + 0.4, floor: 0, tag: 'bench', active: true });
  const nav = new PF.NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => Layout.f1StageGate(x, z, 1);   // 새 게임 1F 1단계
  nav.rebuild(cols);
  return nav;
}

test('B1. inRegion 1F 서측 확장 — 하역장 중심(-12, 22.5)이 정상 보행 구역(기존 0/12 → 확장 후 true)', () => {
  const nav = buildNav();
  assert.equal(nav.inRegion(0, -12.0, 22.5), true);
  assert.equal(nav.inRegion(0, -13.14, 21.8), true);
  assert.equal(nav.inRegion(0, -10.86, 23.2), true);
  assert.equal(nav.pointFree(0, -12.0, 22.5, 0.29), true, '하역장 중심 자유');
  // 확장 밖은 그대로 거절(서쪽 -21.5, 남쪽 24.6)
  assert.equal(nav.inRegion(0, -21.5, 22.5), false);
  assert.equal(nav.inRegion(0, -20.0, 22.6), true, 'PR #62 압축함 수거 구역 = 보행권 안');
  assert.equal(nav.inRegion(0, -12.0, 24.6), false);
  // 기존 보도 띠·광장은 그대로
  assert.equal(nav.pointFree(0, 0, 21.0, 0.29), true);
  assert.equal(nav.inRegion(0, 8.0, 28.0), true);
});

test('B2. 12/12자리 전부 보행 가능 — 정문 앞(0, 21.3)에서 12자리 각 설 자리까지 A* 경로 존재', () => {
  const nav = buildNav();
  const F = L.floor;
  let okCount = 0;
  for (let i = 0; i < 12; i++) {
    const p = Layout.depotSlotWorld(0, i);
    assert.equal(nav.inRegion(0, p.x, p.z), true, `slot ${i + 1} inRegion`);
    let stand = null;
    for (const [ox, oz] of [[0, 0.62], [0.55, 0.3], [-0.55, 0.3], [0, -0.55], [0.6, 0], [-0.6, 0]]) {
      if (nav.pointFree(0, p.x + ox, p.z + oz, 0.29)) { stand = { x: p.x + ox, z: p.z + oz }; break; }
    }
    assert.ok(stand, `slot ${i + 1} 설 자리 pointFree`);
    const path = nav.findPath(0, 21.3, 0, stand.x, stand.z, 0);
    assert.ok(path && path.length >= 1, `slot ${i + 1} 경로`);
    assert.ok(path.every((q) => q.layer === 0), '1F 레이어');
    const end = path[path.length - 1];
    assert.ok(Math.hypot(end.x - stand.x, end.z - stand.z) < 0.6, `slot ${i + 1} 도착`);
    okCount++;
  }
  assert.equal(okCount, 12);
  void F;
});

test('B3. 보행 연결 — 보도 띠(x > -9.3) ↔ 하역장(x < -8.8) 겹침 구간을 연속 직선(pointFree)으로 통과', () => {
  const nav = buildNav();
  assert.equal(nav.pointFree(0, -9.3, 21.4, 0.26), true, '이음선 위 자유');
  assert.equal(nav.lineFree(0, -9.9, 21.5, -8.2, 21.5, 0.26), true, '띠 ↔ 하역장 연속 이동');
  // 화분(-11.5,21.0)은 콜라이더로 막고, 남쪽으로 돌아간다
  assert.equal(nav.pointFree(0, -11.5, 21.0, 0.26), false);
  // PR #62 압축함 자리(-20.0, 22.6)는 막힘 · 옛 자리(-13.75, 21.0)는 열려 있다 · 하역장→압축함 앞까지 경로 존재
  assert.equal(nav.pointFree(0, -20.0, 22.6, 0.26), false);
  assert.equal(nav.pointFree(0, -13.75, 21.0, 0.26), true);
  const pComp = nav.findPath(0, 21.3, 0, DOCK.recycler.stand.x, DOCK.recycler.stand.z, 0);
  assert.ok(pComp && pComp.length >= 1, '정문 앞 → 압축함 앞 경로');
  assert.ok(nav.pointFree(0, DOCK.recycler.stand.x, DOCK.recycler.stand.z, 0.26), '압축함 앞 설 자리');
});

test('B4. 첫 매장(1F 1단계 LUMIÈRE 입구 -6.75, 12.6) → 하역장(-12, 22.5) 경로 존재 · 잠긴 1F 구역은 그대로 거절', () => {
  const nav = buildNav();
  const p = nav.findPath(-6.75, 12.6, 0, -12.0, 22.5, 0);
  assert.ok(p && p.length >= 2, '경로 존재');
  assert.ok(p.every((q) => q.layer === 0));
  const end = p[p.length - 1];
  assert.ok(Math.abs(end.x + 12) < 0.01 && Math.abs(end.z - 22.5) < 0.01, '하역장 중심 도착');
  // 실제 보행 거리(시작→경유→끝) ≥ 직선거리
  let len = 0; let px = -6.75, pz = 12.6;
  for (const q of p) { len += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; }
  assert.ok(len >= Math.hypot(5.25, 9.9) - 0.1, `경로 길이 ${len.toFixed(1)}m`);
  // 잠긴 1F 스타터 나머지(2단계 구역)는 여전히 보행 불가 — PR #42 1자 정리 후 2단계는 매장 뒤 북측 밴드(z 2.2~4.35)
  assert.equal(Layout.f1StageAt(-15.5, 6.0), 1, '구 2단계 서측 밴드는 1단계 1자 오픈 매장으로 편입');
  assert.equal(Layout.f1StageAt(-15.5, 3.0), 2);
  assert.equal(nav.inRegion(0, -15.5, 3.0), false, '잠긴 1F 2단계 구역(북측 밴드)');
  assert.equal(Layout.f1StageAt(3.0, 8.0), 3);
  assert.equal(nav.inRegion(0, 3.0, 8.0), false, '잠긴 1F 명품관 서·중앙(3단계)');
  assert.equal(Layout.f1StageAt(8.0, 8.0), 4);
  assert.equal(nav.inRegion(0, 8.0, 8.0), false, '잠긴 1F 명품관 동측(4단계)');
});

test('B5. pathfind.js 소스 — inLoadingDockWalk 를 inRegion 1F 분기에 사용(단일 출처)', () => {
  assert.match(pathSrc, /import \{[^}]*inLoadingDockWalk[^}]*\} from '\.\/layout\.js'/);
  assert.match(pathSrc, /if \(inLoadingDockWalk\(x, z\)\) return true;/);
  assert.match(layoutSrc, /export function inLoadingDockWalk/);
});

/* ================= C. warehouse.js 순수 상태 ================= */
test('C1. 새 창고 상태 기본값 — 6개 공용 창고(12+6×5 슬롯) 전부 빈 슬롯 · 압축함 0 · v=1', () => {
  const st = WH.createWarehouseState();
  assert.equal(st.v, 1);
  assert.equal(st.seq, 0);
  assert.deepEqual(st.recycle, { count: 0, pending: 0 });
  assert.equal(st.depots[0].length, 12);
  for (const f of [1, -1, 3, 4, 5]) assert.equal(st.depots[f].length, 6);
  assert.equal(WH.listDeliveryBoxes(st).length, 0);
  assert.equal(WH.DELIVERY_BOX_TYPE, 'delivery_box');
});

test('C2. delivery_box 도착 — 1F 하역장 12자리 순차 · surfaceY 0.16 · 13번째는 depot_full(덮어쓰기 0)', () => {
  const st = WH.createWarehouseState();
  const placed = [];
  for (let i = 0; i < 12; i++) {
    const r = WH.placeDeliveryBox(st, 0, { productId: 'handcream', units: 12, txId: 'tx' + i, boothId: 'bo_lum', day: 1 });
    assert.equal(r.ok, true, `place ${i + 1}`);
    assert.equal(r.slot, i);
    assert.equal(r.box.type, 'delivery_box');
    assert.equal(r.box.floor, 0); assert.equal(r.box.floorId, '1F');
    assert.equal(r.box.surfaceY, 0.16); assert.equal(r.box.y, 0.16);
    const w = Layout.depotSlotWorld(0, i);
    assert.equal(r.box.x, w.x); assert.equal(r.box.z, w.z);
    placed.push(r.box);
  }
  assert.equal(new Set(placed.map((b) => b.id)).size, 12, '상자 ID 고유');
  assert.equal(st.seq, 12);
  const full = WH.placeDeliveryBox(st, 0, { productId: 'lipbalm', units: 12 });
  assert.equal(full.ok, false); assert.equal(full.reason, 'depot_full');
  assert.equal(WH.listDeliveryBoxes(st).length, 12, '가득 찬 뒤에도 12개 유지');
  assert.equal(st.depots[0].filter(Boolean).length, 12);
  // 2F 공용 창고는 별도 슬롯·floorY(4.0)
  const f2 = WH.placeDeliveryBox(st, 1, { productId: 'blouse', units: 8 });
  assert.equal(f2.ok, true); assert.equal(f2.box.y, 4.0); assert.equal(f2.box.floorId, '2F');
  assert.equal(WH.listDeliveryBoxes(st).length, 13);
  // 잘못된 상자 거절
  assert.equal(WH.placeDeliveryBox(st, 0, { productId: '', units: 3 }).ok, false);
  assert.equal(WH.placeDeliveryBox(st, 0, { productId: 'x', units: 0 }).ok, false);
});

test('C3. 상자 꺼내기 — 슬롯 비움 · 나머지 그대로 · 없는 ID null', () => {
  const st = WH.createWarehouseState();
  const a = WH.placeDeliveryBox(st, 0, { productId: 'handcream', units: 12 }).box;
  const b = WH.placeDeliveryBox(st, 0, { productId: 'lipbalm', units: 12 }).box;
  WH.placeDeliveryBox(st, 0, { productId: 'perfume', units: 6 });
  const took = WH.takeDeliveryBox(st, b.id);
  assert.equal(took.id, b.id); assert.equal(took.productId, 'lipbalm'); assert.equal(took.units, 12);
  assert.equal(st.depots[0][1], null);
  assert.equal(st.depots[0][0].id, a.id);
  assert.equal(st.depots[0][2].productId, 'perfume');
  assert.equal(WH.takeDeliveryBox(st, b.id), null, '두 번째 꺼내기 null');
  assert.equal(WH.listDeliveryBoxes(st).length, 2);
  // 빈 슬롯 1번에는 다시 채워진다
  const c = WH.placeDeliveryBox(st, 0, { productId: 'sunessence', units: 8 });
  assert.equal(c.slot, 1);
});

test('C4. moveBox — 공용 창고 간 원자적 이동 · 대상 가득 차면 원위치 유지 · 같은 층 no-op', () => {
  const st = WH.createWarehouseState();
  const a = WH.placeDeliveryBox(st, 0, { productId: 'handcream', units: 12 }).box;
  const same = WH.moveBox(st, a.id, 0);
  assert.equal(same.ok, true); assert.equal(same.moved, false);
  const mv = WH.moveBox(st, a.id, 1);
  assert.equal(mv.ok, true); assert.equal(mv.moved, true);
  assert.equal(mv.fromFloor, 0); assert.equal(mv.toFloor, 1);
  assert.equal(st.depots[0][0], null);
  assert.equal(st.depots[1][0].id, a.id);
  assert.equal(mv.box.y, 4.0);
  // 2F 를 6개로 채운 뒤 7번째(1F 상자) 이동 시도 → 실패, 원위치 그대로
  for (let i = 0; i < 6; i++) WH.placeDeliveryBox(st, 1, { productId: 'blouse', units: 4 });
  const another = WH.placeDeliveryBox(st, 0, { productId: 'lipbalm', units: 12 }).box;
  const fail = WH.moveBox(st, another.id, 1);
  assert.equal(fail.ok, false); assert.equal(fail.reason, 'depot_full');
  assert.equal(st.depots[0][0].id, another.id, '원위치 유지');
  assert.equal(st.depots[1].filter(Boolean).length, 6);
  assert.equal(WH.moveBox(st, 'wbox:nope', 1).ok, false);
});

test('C5. Phase 1 배송 도착지 — 상위 층 부스도 1F 하역장(dock)으로(activeP1 규칙) · Phase 2 directShip 확장 여지', () => {
  for (const bf of [0, 1, -1, 3, 4, 5]) assert.equal(WH.arrivalDepotFloor(bf), 0);
  assert.equal(WH.arrivalDepotFloor(99), 0);
});

test('C6. 빈 박스 재활용 압축함 — 수거 대기(pending) → 압축(count) 누적 카운터 · 되돌림 없음', () => {
  const st = WH.createWarehouseState();
  assert.equal(WH.recycleEmptyAdd(st, 2), 2);
  assert.equal(WH.recycleEmptyAdd(st, 1), 3);
  assert.equal(WH.recycleEmptyAdd(st, 0), 3, '0 이하 무시');
  let r = WH.compactEmptyBoxes(st);
  assert.deepEqual(r, { compacted: 3, total: 3, pending: 0 });
  assert.deepEqual(st.recycle, { count: 3, pending: 0 });
  r = WH.compactEmptyBoxes(st);
  assert.deepEqual(r, { compacted: 0, total: 3, pending: 0 }, '대기 0 이면 누적 유지');
  WH.recycleEmptyAdd(st, 3);
  r = WH.compactEmptyBoxes(st);
  assert.deepEqual(r, { compacted: 3, total: 6, pending: 0 });
});

test('C7. 매장별 미니 재고함 — 부스 랙 6칸 기준 용량·빈자리·수량·품목 요약', () => {
  const booth = { id: 'bo_lum', floor: 0, rack: { slots: new Array(6).fill({}), boxes: [{ productId: 'handcream', units: 8 }, { productId: 'handcream', units: 4 }] } };
  const s = WH.miniStockSummary(booth);
  assert.equal(s.id, 'bo_lum'); assert.equal(s.capacity, 6); assert.equal(s.boxes, 2); assert.equal(s.freeSlots, 4);
  assert.equal(s.units, 12); assert.deepEqual(s.items, { handcream: 12 });
  const full = { id: 'x', rack: { slots: new Array(2).fill({}), boxes: [{ productId: 'a', units: 1 }, { productId: 'b', units: 1 }] } };
  assert.equal(WH.miniStockSummary(full).freeSlots, 0);
  assert.equal(WH.miniStockCapacity(null), 6, '랙 없는 부스는 기본 6칸');
  assert.equal(WH.miniStockCapacity({ rack: { slots: new Array(4) } }), 4);
  assert.equal(WH.miniStockAll([booth, null, {}]).length, 1);
});

test('C8. boxSpawnY — P2 높이 수정 단일 출처: 비1F 층은 floorY · 1F 하역장 데크는 0.16 · 실내 0', () => {
  assert.equal(WH.boxSpawnY(0, 10, 0), 0);
  assert.equal(WH.boxSpawnY(-12.0, 22.5, 0), 0.16, '하역장 데크 위');
  assert.equal(WH.boxSpawnY(-13.14, 21.8, 0), 0.16);
  assert.equal(WH.boxSpawnY(0, 10, 1), 4.0, '2F');
  assert.equal(WH.boxSpawnY(-9, -2.5, -1), -4.0, 'B1(이전 0 → 바닥보다 4m 위 결함)');
  assert.equal(WH.boxSpawnY(-10, 8, 3), 7.75, '3F');
  assert.equal(WH.boxSpawnY(-10, 8, 4), 11.5, '4F');
  assert.equal(WH.boxSpawnY(-10, 8, 5), 15.25, '5F');
});

test('C9. 직렬화 왕복·구세이브 호환 — 필드 없음→기본값 · 손상 슬롯 무시 · 용량 밖 spill 보존 · 중복 ID 재발급 · 멱등', () => {
  const st = WH.createWarehouseState();
  WH.placeDeliveryBox(st, 0, { productId: 'handcream', units: 12, txId: 'o1', boothId: 'bo_lum', day: 2 });
  WH.placeDeliveryBox(st, 0, { productId: 'lipbalm', units: 12, txId: 'o2', boothId: 'bo_lum', day: 2 });
  WH.placeDeliveryBox(st, 1, { productId: 'blouse', units: 8, day: 3 });
  WH.recycleEmptyAdd(st, 2); WH.compactEmptyBoxes(st); WH.recycleEmptyAdd(st, 1);
  const json = JSON.parse(JSON.stringify(WH.serializeWarehouse(st)));
  assert.equal(json.v, 1);
  assert.deepEqual(Object.keys(json.depots).sort(), ['1F', '2F', '3F', '4F', '5F', 'B1']);
  assert.deepEqual(json.recycle, { count: 2, pending: 1 });
  assert.equal(Econ.SAVE_VERSION, 2, 'SAVE_VERSION=2 유지(선택 필드 warehouse)');
  const back = WH.restoreWarehouse(json);
  assert.deepEqual(WH.serializeWarehouse(back), json, '왕복 동일');
  assert.deepEqual(WH.serializeWarehouse(WH.restoreWarehouse(WH.serializeWarehouse(back))), json, '멱등');
  assert.equal(WH.listDeliveryBoxes(back).reduce((s, b) => s + b.units, 0), 32);

  // 구세이브(필드 없음·null·빈 객체) → 빈 슬롯 기본값
  for (const raw of [undefined, null, {}, { depots: {} }]) {
    const d = WH.restoreWarehouse(raw);
    assert.equal(WH.listDeliveryBoxes(d).length, 0);
    assert.equal(d.depots[0].length, 12);
    assert.deepEqual(d.recycle, { count: 0, pending: 0 });
  }
  // floorId 키('1F') 로 저장된 형태도 인식 + 손상 슬롯(units 0·productId 없음) 무시
  const raw2 = { v: 1, seq: 5, depots: { '1F': [{ id: 'wbox:1', productId: 'handcream', units: 12 }, null, { id: 'x', productId: 'lipbalm', units: 0 }, { productId: '' }], B1: [{ productId: 'eggs', units: 10 }] }, recycle: { count: 1, pending: 2 } };
  const d2 = WH.restoreWarehouse(raw2);
  assert.equal(d2.depots[0][0].productId, 'handcream');
  assert.equal(d2.depots[0][2], null); assert.equal(d2.depots[0][3], null);
  assert.equal(d2.depots[-1][0].productId, 'eggs');
  assert.equal(d2.seq, 6, 'ID 없는 상자에 wbox:6 발급(seq 5 → 6)');
  assert.deepEqual(d2.recycle, { count: 1, pending: 2 });

  // 용량 밖 상자는 버리지 않고 spill 로 돌려준다(호출부가 overflow 보관)
  const many = Array.from({ length: 14 }, (_, i) => ({ id: 'wbox:' + (i + 1), productId: 'handcream', units: 12 }));
  const d3 = WH.restoreWarehouse({ v: 1, depots: { '1F': many } });
  assert.equal(d3.depots[0].filter(Boolean).length, 12);
  assert.equal(d3.spill.length, 2);
  assert.deepEqual(d3.spill.map((s) => s.record.id), ['wbox:13', 'wbox:14'], '유실 0');
  // 중복 ID 는 새 ID 로
  const d4 = WH.restoreWarehouse({ v: 1, depots: { '1F': [{ id: 'wbox:1', productId: 'a', units: 1 }, { id: 'wbox:1', productId: 'b', units: 1 }] }, seq: 1 });
  assert.notEqual(d4.depots[0][0].id, d4.depots[0][1].id);
});

test('C10. warehouseSummary — 층별 슬롯 사용량·총 박스/수량·압축함·미니 재고함 요약(QA 계약)', () => {
  const st = WH.createWarehouseState();
  WH.placeDeliveryBox(st, 0, { productId: 'handcream', units: 12 });
  WH.placeDeliveryBox(st, 0, { productId: 'lipbalm', units: 12 });
  WH.recycleEmptyAdd(st, 1);
  const sum = WH.warehouseSummary(st, { booths: [{ id: 'bo_lum', floor: 0, rack: { slots: new Array(6).fill({}), boxes: [{ productId: 'handcream', units: 4 }] } }] });
  assert.equal(sum.totalBoxes, 2); assert.equal(sum.totalUnits, 24);
  assert.equal(sum.depots['1F'].used, 2); assert.equal(sum.depots['1F'].capacity, 12); assert.equal(sum.depots['1F'].surfaceY, 0.16);
  assert.equal(sum.depots['2F'].used, 0); assert.equal(sum.depots['B1'].capacity, 6);
  assert.deepEqual(sum.recycle, { count: 0, pending: 1 });
  assert.equal(sum.miniStock[0].id, 'bo_lum'); assert.equal(sum.miniStock[0].units, 4);
  assert.equal(sum.boxes[0].y, 0.16);
});

/* ================= D. P2 결함 수정 (실제 함수 실행) ================= */
test('D1. P2 ① spawnFloorBox — 비1F·하역장 바닥 상자 높이: 기존 y=0 → boxSpawnY(B1 -4.0 · 3F 7.75 · 하역장 0.16)', () => {
  const srcD1 = extractFn(gameSrc, 'spawnFloorBox');
  assert.ok(!/g\.position\.set\(x, 0, z\)/.test(srcD1), '기존 y=0 하드코딩 제거(spawnFloorBox)');
  assert.match(srcD1, /g\.position\.set\(x, boxSpawnY\(x, z, floor\), z\)/);
  const added = [];
  const env = {
    THREE, boxSpawnY: WH.boxSpawnY, G: { boxes: [] },
    W: { M: { walnut: {}, cardboard: {} }, interactables: [] },
    scene: { add(o) { added.push(o); } },
    BY_ID: { milk: { name: '우유' } },
  };
  const fn = new Function('env', `with (env) { ${srcD1}; return spawnFloorBox; }`)(env);
  const b1 = fn('milk', 6, -9, -2.5, -1);
  assert.equal(b1.group.position.y, -4.0, 'B1 바닥 = -4.0');
  const f3 = fn('milk', 6, -10, 8, 3);
  assert.equal(f3.group.position.y, 7.75, '3F 바닥 = 7.75');
  const dock = fn('milk', 6, -12.0, 22.5, 0);
  assert.equal(dock.group.position.y, 0.16, '1F 하역장 데크 = 0.16');
  const f1 = fn('milk', 6, 0, 10, 0);
  assert.equal(f1.group.position.y, 0, '1F 실내 = 0');
  assert.equal(env.W.interactables.length, 4);
  assert.equal(env.G.boxes.length, 4);
});

test('D2. P2 ② reclaimOverflow — overflowTake 로 차감 → 부스 미니 재고함 추가 → 원장 1건 · 실패 시 overflow 되돌림 · 자리 없으면 유지', () => {
  assert.match(gameSrc, /Econ\.overflowTake\(G, pid, want\)/, 'overflowTake 실제 호출');
  const src = extractFn(gameSrc, 'reclaimOverflow');
  function makeEnv(opts = {}) {
    const G = { day: 1, time: 12, inv: Econ.createEconomyState(50000), boxes: [] };
    Econ.overflowAdd(G, 'milk', opts.overflow != null ? opts.overflow : 12);
    const rack = { slots: new Array(6).fill({}), boxes: opts.preBoxes || [] };
    const booth = { id: 'bo_bl', brand: 'lumiere', floor: 0, group: { visible: true, remove() {} }, rack, shelves: [] };
    const E = { calls: { markSave: 0, warns: [] } };
    const env = {
      G, Econ, BY_ID: { milk: { id: 'milk', qty: 12, short: '우유' } },
      W: { booths: [booth], interactables: [] },
      ensureInv() { if (!G.inv) G.inv = Econ.createEconomyState(G.money); return G.inv; },
      boothForProduct() { return opts.noBooth ? null : booth; },
      miniStockCapacity: WH.miniStockCapacity,
      console: { warn(...a) { E.calls.warns.push(a.map(String).join(' ')); } },
      markSave() { E.calls.markSave++; },
      Math, Object, Number, Infinity,
    };
    env.addBoxToBooth = opts.addThrows
      ? () => { throw new Error('boom'); }
      : (b, pid, units) => {
          const box = { group: {}, mesh: {}, productId: pid, units, booth: b, slot: b.rack.boxes.length, label: pid };
          if (units == null) box.units = 12;
          b.rack.boxes.push(box); G.boxes.push(box); W_inter.push(box.mesh);
          return box;
        };
    const W_inter = env.W.interactables;
    const fn = new Function('env', `with (env) { ${src}; return reclaimOverflow; }`)(env);
    return { env, G, booth, fn, E };
  }
  // ① 정상 회수 — overflow 12 차감 → 랙 상자 1개(12개) · 원장 overflow→booth · 총량 유지
  {
    const { G, booth, fn, E } = makeEnv();
    const r = fn(2);
    assert.equal(r.count, 1); assert.equal(r.qty, 12);
    assert.deepEqual(r.moved, [{ pid: 'milk', qty: 12, booth: 'bo_bl' }]);
    assert.equal(G.inv.overflow.milk, undefined, 'overflow 차감(키 삭제)');
    assert.equal(booth.rack.boxes.length, 1); assert.equal(booth.rack.boxes[0].units, 12);
    assert.equal(G.boxes.length, 1);
    const mv = G.inv.moves[G.inv.moves.length - 1];
    assert.equal(mv.from, 'overflow'); assert.equal(mv.to, 'booth:bo_bl'); assert.equal(mv.qty, 12); assert.equal(mv.reason, 'overflow_reclaim');
    assert.equal(E.calls.markSave, 1);
    assert.equal(fn(2).count, 0, '두 번째 호출은 회수할 것 없음');
  }
  // ② 같은 상품 상자가 이미 있으면 거기에 합산(새 상자 0)
  {
    const pre = [{ productId: 'milk', units: 2, booth: null }];
    const { G, booth, fn } = makeEnv({ overflow: 6, preBoxes: pre });
    pre[0].booth = booth;
    const r = fn(1);
    assert.equal(r.qty, 6);
    assert.equal(booth.rack.boxes.length, 1); assert.equal(booth.rack.boxes[0].units, 8);
    assert.equal(G.inv.overflow.milk, undefined);
  }
  // ③ addBoxToBooth 예외 → overflow 되돌림(총량 보존) · 원장 미기록
  {
    const { G, booth, fn } = makeEnv({ addThrows: true });
    const movesBefore = G.inv.moves.length;
    const r = fn(2);
    assert.equal(r.count, 0);
    assert.equal(G.inv.overflow.milk, 12, 'overflow 12 복원');
    assert.equal(booth.rack.boxes.length, 0);
    assert.equal(G.inv.moves.length, movesBefore, '원장 0건');
  }
  // ④ 미니 재고함 가득(6/6, 다른 상품) → 회수 보류 · overflow 그대로
  {
    const full = Array.from({ length: 6 }, (_, i) => ({ productId: 'other' + i, units: 1 }));
    const { G, fn, booth } = makeEnv({ overflow: 12, preBoxes: full });
    for (const b of full) b.booth = booth;
    const r = fn(2);
    assert.equal(r.count, 0);
    assert.equal(G.inv.overflow.milk, 12);
    assert.equal(booth.rack.boxes.length, 6);
  }
  // ⑤ 부스 없음 → 변화 없음
  {
    const { G, fn } = makeEnv({ overflow: 12, noBooth: true });
    assert.equal(fn(2).count, 0);
    assert.equal(G.inv.overflow.milk, 12);
  }
});

/* ================= E. 게임 연결(원문 실행 + 소스 계약) ================= */
test('E1. deliverBox 실행 — 발주 상자가 부스 직행이 아니라 1F 하역장 delivery_box(slot 0, y 0.16)로 도착 · 원장 order→dock:1F · 가득 차면 null', () => {
  const src = extractFn(gameSrc, 'deliverBox');
  const toasts = [];
  const G = { day: 1, time: 10, phase: 'play', warehouse: WH.createWarehouseState(), inv: Econ.createEconomyState(50000), boxes: [] };
  const booth = { id: 'bo_lum', brand: 'lumiere', floor: 0, group: { visible: true }, rack: { slots: new Array(6).fill({}), boxes: [] } };
  const env = {
    G, W: { booths: [booth], interactables: [] }, BY_ID: { handcream: { id: 'handcream', qty: 12, short: '핸드크림' } },
    Econ, placeDeliveryBox: WH.placeDeliveryBox, arrivalDepotFloor: WH.arrivalDepotFloor, depotDef: Layout.depotDef,
    syncWarehouseBoxes() { return 1; }, audio: { delivery() {} }, toast(h) { toasts.push(String(h)); },
    reclaimOverflow() { return { count: 0 }; }, boothForProduct: () => booth, console: { warn() {} },
  };
  const fn = new Function('env', `with (env) { ${src}; return deliverBox; }`)(env);
  const box = fn('bo_lum', 'handcream', 'tx-1');
  assert.ok(box && box.id, '상자 반환');
  assert.equal(box.type, 'delivery_box'); assert.equal(box.floor, 0); assert.equal(box.slot, 0);
  assert.equal(box.y, 0.16); assert.equal(box.units, 12); assert.equal(box.txId, 'tx-1');
  assert.equal(WH.listDeliveryBoxes(G.warehouse).length, 1);
  assert.equal(booth.rack.boxes.length, 0, '부스 랙 직행 0');
  assert.equal(G.boxes.length, 0, 'G.boxes 와 분리(진열 직원 오픽업 방지)');
  const mv = G.inv.moves[G.inv.moves.length - 1];
  assert.equal(mv.from, 'order'); assert.equal(mv.to, 'dock:1F'); assert.equal(mv.qty, 12); assert.equal(mv.tx, 'tx-1');
  assert.ok(toasts[0].includes('1F 서측 하역장') && toasts[0].includes('(1/12)'), toasts[0]);
  // 12자리 모두 채우면 다음 입고는 null(호출부 재시도→overflow 로 상품 보존)
  for (let i = 1; i < 12; i++) assert.ok(fn('bo_lum', 'handcream', 'tx-' + i));
  assert.equal(WH.listDeliveryBoxes(G.warehouse).length, 12);
  assert.equal(fn('bo_lum', 'handcream', 'tx-13'), null);
});

test('E2. pickupBox 실행 — 하역장 delivery_box 를 손에 듦(슬롯 비움·원장 dock:1F→holding·인스턴스 갱신)', () => {
  const src = extractFn(gameSrc, 'pickupBox');
  const srcTake = extractFn(gameSrc, 'takeWarehouseBoxToHand');
  const G = { day: 1, time: 10, phase: 'play', holding: null, warehouse: WH.createWarehouseState(), inv: Econ.createEconomyState(50000), boxes: [] };
  const placed = WH.placeDeliveryBox(G.warehouse, 0, { productId: 'handcream', units: 12, txId: 'tx-1' }).box;
  const toasts = []; let synced = 0;
  const env = {
    G, W: { booths: [], interactables: [], warehouse: { boxMesh: {} } }, BY_ID: { handcream: { id: 'handcream', short: '핸드크림', name: '핸드크림' } },
    Econ, takeDeliveryBox: WH.takeDeliveryBox, depotDef: Layout.depotDef, listDeliveryBoxes: WH.listDeliveryBoxes,
    syncWarehouseBoxes() { synced++; return 1; },
    audio: { pick() {}, error() {} }, heldBox: { visible: false }, updateCarry() {}, toast(h) { toasts.push(String(h)); },
    console: { warn() {} },
  };
  const fn = new Function('env', `with (env) { ${srcTake}\n${src}; return pickupBox; }`)(env);
  fn(placed);
  assert.deepEqual(G.holding, { productId: 'handcream', units: 12 });
  assert.equal(WH.listDeliveryBoxes(G.warehouse).length, 0, '슬롯 비움');
  assert.equal(env.heldBox.visible, true);
  assert.ok(synced >= 1, 'InstancedMesh 갱신 호출');
  const mv = G.inv.moves[G.inv.moves.length - 1];
  assert.equal(mv.from, 'dock:1F'); assert.equal(mv.to, 'holding'); assert.equal(mv.qty, 12);
  // 이미 들고 있으면 거절(기존 계약)
  const placed2 = WH.placeDeliveryBox(G.warehouse, 0, { productId: 'handcream', units: 12 }).box;
  fn(placed2);
  assert.equal(G.holding.units, 12, '이미 든 상자 유지');
  assert.equal(WH.listDeliveryBoxes(G.warehouse).length, 1, '두 번째 상자는 슬롯에 그대로');
});

test('E3. 게임 연결 계약 — G.warehouse · 저장/복원(구세이브 호환) · 새 게임 리셋 · 발주 dest · 압축함 상호작용 · 미니 재고함 용량', () => {
  assert.match(gameSrc, /import \{ createWarehouseState, serializeWarehouse, restoreWarehouse, listDeliveryBoxes/);
  assert.match(gameSrc, /warehouse: createWarehouseState\(\),/);
  // 저장: 선택 필드 warehouse (추출 하네스처럼 serializeWarehouse 가 없으면 생략)
  assert.match(gameSrc, /typeof serializeWarehouse === 'function' && G\.warehouse\) \? \{ warehouse: serializeWarehouse\(G\.warehouse\) \}/);
  // 복원: restoreWarehouse + 잠긴 층/미등록 상품 overflow 보존 + syncWarehouseBoxes
  assert.match(gameSrc, /G\.warehouse = restoreWarehouse\(d\.warehouse\);/);
  assert.match(gameSrc, /G\.warehouse\.spill/);
  assert.match(gameSrc, /!expansionLayerOpen\(wb\.floor, expansionStateNow\(\)\)/);
  assert.match(gameSrc, /syncWarehouseBoxes\(\);\n\s*\/\/ P0 R2: 미결제 상품/);
  // 새 게임 리셋
  assert.match(gameSrc, /G\.warehouse = createWarehouseState\(\);\n\s*syncWarehouseBoxes\(\);/);
  // 발주: dest 기록
  assert.match(gameSrc, /dest: _destId/);
  assert.match(gameSrc, /G\.orders\.push\(\{ id: oid, productId: pid, boothId: booth\.id, dest: _destId/);
  assert.match(gameSrc, /dest: o\.dest \|\| null/);
  // 압축함 상호작용
  assert.match(gameSrc, /if \(h\.kind === 'recycle'\) return useRecycler\(\);/);
  assert.match(gameSrc, /function useRecycler\(\)[\s\S]*?compactEmptyBoxes\(G\.warehouse\)/);
  assert.match(gameSrc, /else if \(h\.kind === 'recycle'\) \{ action = '빈 박스 재활용 압축함'/);
  // 미니 재고함(부스 랙) 용량 검사 + 빈 매대(tier) 허용
  assert.match(gameSrc, /rack\.boxes\.length >= miniStockCapacity\(b\)\) continue;/);
  assert.match(gameSrc, /sh\.tier === productId/);
  // 빈 박스 수거: 손에 든 상자를 다 비운 순간 + 진열 직원이 마지막 단위 진열 완료한 순간
  assert.match(gameSrc, /warehouseEmptyAdd\(1\);/);
  assert.ok((gameSrc.match(/warehouseEmptyAdd\(1\)/g) || []).length >= 2, '빈 박스 수거 2곳(플레이어·직원)');
  // 재고 감사 버킷 warehouse
  assert.match(gameSrc, /add\(wb\.productId, wb\.units, 'warehouse'\)/);
  // store.js 가 하역장 월드 + 렌더러를 만든다
  assert.match(storeSrc, /import \{ buildWarehouseWorld \} from '\.\/warehouse_world\.js';/);
  assert.match(storeSrc, /buildWarehouseWorld\(scene, W, M\);/);
});

test('E4. InstancedMesh 렌더러 구조 — 상자 32개+를 단일 InstancedMesh(+1 draw call)로 · 상자당 4메시(+128콜) 대체', () => {
  assert.match(worldSrc, /new THREE\.InstancedMesh\(boxGeo, boxMat, BOX_INSTANCE_CAP\)/);
  assert.equal((worldSrc.match(/new THREE\.InstancedMesh\(/g) || []).length, 1, 'InstancedMesh 1개');
  const capM = /export const BOX_INSTANCE_CAP = (\d+);/.exec(worldSrc);
  assert.ok(capM && Number(capM[1]) >= 32, '인스턴스 용량 ≥ 32');
  assert.match(worldSrc, /inst\.name = 'warehouse-delivery-boxes'/);
  assert.match(worldSrc, /inst\.castShadow = false;/);
  assert.match(worldSrc, /inst\.setMatrixAt\(i, dummy\.matrix\)/);
  assert.match(worldSrc, /inst\.setColorAt\(i, tmpCol\)/);
  assert.match(worldSrc, /legacyDrawCalls32: 32 \* 4, instancedDrawCalls32: 1/);
  assert.match(worldSrc, /function preview\(n = 32\)/);
  assert.match(worldSrc, /const cols = 8, rows = Math\.ceil\(count \/ cols\)/);
  assert.match(worldSrc, /function raycast\(raycaster\)/);
  assert.match(worldSrc, /W\.warehouse = api;/);
  // 상자당 4메시를 새로 만들지 않는다(테이프·라벨·하이라이트 메시 없음)
  assert.ok(!/BoxGeometry\(0\.07, 0\.31/.test(worldSrc), '테이프 메시 없음');
  assert.ok(!/PlaneGeometry\(0\.24, 0\.1\)/.test(worldSrc), '라벨 메시 없음');
  // QA 훅: renderStats · warehousePreview · warehouseInfo
  assert.match(gameSrc, /renderStats\(\) \{ const r = renderer\.info; return \{ calls: r\.render\.calls/);
  assert.match(gameSrc, /warehousePreview\(n = 32\)/);
  assert.match(gameSrc, /warehouseInfo\(\) \{/);
  assert.match(gameSrc, /warehouseSync\(\)/);
});
