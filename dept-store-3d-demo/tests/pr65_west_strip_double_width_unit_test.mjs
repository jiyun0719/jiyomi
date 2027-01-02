/* PR #65 — 서쪽 스트립 전체 2배 폭 확장(3.95m → 7.90m · x -25.45~-17.55) · 직원실 제거 · 창고 1~5 균일 6.75m × 7.90m
   · 관리실 4.50m × 7.90m · 관리실↔창고 1 영구 고정 분리 벽 + 가운데 열린 통로(2.60m · 잠금 패널) · 글씨/사인 0·문짝/문틀 0
   · 외부 조경 x < -26.0 이동 · pathfind 연결성 (2027-01-03)
   실행: node --test dept-store-3d-demo/tests/pr65_west_strip_double_width_unit_test.mjs */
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
  L, F1_SERVICE_STRIP: S, F1_WAREHOUSE_BAYS, F1_WAREHOUSE_UNLOCK, F1_WAREHOUSE_WALLS, F1_WEST_DOORS,
  F1_OFFICE_BOUNDARY: OB, f1OfficeGateOpen, f1WarehouseWallOpen, f1WarehouseGateFn, f1WarehouseAt,
  f1StageAt, f1StageGate, F1_STAGE_BARRIERS,
} = Layout;
const layoutSrc = read('layout.js');
const shopSrc = read('shop_in_shop.js');
const storeSrc = read('store.js');
const shopCode = shopSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const stripFn = shopCode.slice(shopCode.indexOf('export function buildServiceStrip1F'), shopCode.indexOf('export function buildRest2FPlinth'));
const stripSrc = shopSrc.slice(shopSrc.indexOf('export function buildServiceStrip1F'), shopSrc.indexOf('export function buildRest2FPlinth'));

const EPS = 1e-9;
const OP = OB.passage;
const CX = (S.inner.x1 + S.inner.x2) / 2;   // -21.55

/* ---------- 1F 콜라이더 최소 구성 (PR #61/62 테스트와 같은 규칙, PR #65 관리실 경계 반영) ---------- */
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
  { let zp = F.z1; for (const d of [...F1_WEST_DOORS].sort((a, b) => a.z1 - b.z1)) { if (d.z1 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, d.z1, 'wall'); zp = d.z2; } if (F.z2 - zp > 0.05) add(F.x1 - 0.5, F.x1 + 0.35, zp, F.z2, 'wall'); }
  add(F.x2 - 0.35, F.x2 + 0.5, F.z1, 6.4, 'wall'); add(F.x2 - 0.35, F.x2 + 0.5, 9.1, F.z2, 'wall');
  add(-17.55, 17.55, -20.75, -19.9, 'wall');
  add(-17.55, -5.94, 20.0, 20.55, 'wall'); add(5.94, 17.55, 20.0, 20.55, 'wall');
  const I = S.inner, dt = S.divT;
  add(S.x1, I.x1, I.z1, I.z2, 'service-wall'); add(I.x1, -18.05, S.z1, I.z1, 'service-wall'); add(I.x1, -18.05, I.z2, S.z2, 'service-wall');
  for (const w of F1_WAREHOUSE_WALLS) {
    if (f1WarehouseWallOpen(w.id, opts.unlocked || [])) continue;
    add(I.x1, -18.05, w.z - dt / 2, w.z + dt / 2, 'service-divider');
  }
  // 관리실↔창고 1 경계: 양쪽 날개 고정 · 가운데 통로는 창고 1 해금 시에만 열린다
  add(I.x1, OP.x1, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
  add(OP.x2, -18.05, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
  if (!f1OfficeGateOpen(opts.unlocked || [])) add(OP.x1, OP.x2, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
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

/* ================= A. 치수 실측 ================= */
test('A1. 스트립 2배 폭 — x -25.45~-17.55 (폭 7.90m = 3.95×2) · 안쪽 폭 7.40m · 길이 38.25m', () => {
  assert.equal(S.x1, -25.45); assert.equal(S.x2, -17.55);
  assert.equal(S.z1, -20.25); assert.equal(S.z2, 18.00);
  assert.ok(Math.abs((S.x2 - S.x1) - 7.90) < EPS, '폭 7.90m');
  assert.ok(Math.abs((S.x2 - S.x1) - 3.95 * 2) < EPS, '정확히 2배');
  assert.equal(S.inner.x1, -25.25); assert.equal(S.inner.x2, -17.85);
  assert.ok(Math.abs((S.inner.x2 - S.inner.x1) - 7.40) < EPS, '안쪽 폭 7.40m');
  assert.equal(S.wall, 0.20); assert.equal(S.height, 3.60); assert.equal(S.ceilY, 3.45);
  assert.ok(Math.abs((S.z2 - S.z1) - 38.25) < EPS);
  // 옛 폭(-21.50) 좌표가 스트립 상수에 남아 있지 않다
  assert.doesNotMatch(layoutSrc, /x1: -21\.50, x2: -17\.55, z1: -20\.25, z2: 18\.00/);
  assert.doesNotMatch(layoutSrc, /Object\.freeze\(\{ x1: -21\.30, x2: -17\.85/);
});

test('A2. 창고 1~5 = 6.75m × 7.90m (53.33㎡ · 16.1평) 균일 5칸 · 관리실 = 4.50m × 7.90m (35.55㎡ · 10.8평) · 직원실 제거', () => {
  assert.equal(S.rooms.length, 6);
  assert.deepEqual(S.rooms.map((r) => r.id), ['warehouse-5', 'warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'office']);
  assert.equal(S.rooms.some((r) => r.id === 'staff-lounge' || r.kind === 'staff'), false, '직원실·휴게실 0');
  assert.equal(S.rooms.some((r) => /직원/.test(r.label || '')), false, '직원실 라벨 0');
  assert.deepEqual(S.dividers, [-13.50, -6.75, 0.00, 6.75, 13.50]);
  const zoneExpect = { 1: [6.75, 13.50], 2: [0.00, 6.75], 3: [-6.75, 0.00], 4: [-13.50, -6.75], 5: [-20.25, -13.50] };
  let sumSpan = 0;
  for (const b of F1_WAREHOUSE_BAYS) {
    assert.deepEqual([b.zone.z1, b.zone.z2], zoneExpect[b.number], `창고 ${b.number} 구역`);
    const span = b.zone.z2 - b.zone.z1;
    assert.ok(Math.abs(span - 6.75) < EPS, `창고 ${b.number} 6.75m`);
    assert.ok(Math.abs(span * 7.90 - 53.325) < 1e-6, '53.33㎡');
    assert.ok(Math.abs(span * 7.90 / 3.305785 - 16.13) < 0.05, '≈16.1평');
    sumSpan += span;
    // 방 안쪽 z1/z2 = 구역 경계 ± 칸막이 반두께(0.08) (북단 창고 5·남단 창고 1 끝은 안쪽 외벽면)
    if (b.number !== 5) assert.ok(Math.abs(b.z1 - (b.zone.z1 + 0.08)) < 1e-6);
    if (b.number !== 1) assert.ok(Math.abs(b.z2 - (b.zone.z2 - 0.08)) < 1e-6);
  }
  assert.ok(Math.abs(sumSpan - 33.75) < EPS, '창고 5칸 합 33.75m (= 기존 29.25 + 직원실 4.50)');
  assert.equal(S.bayCount, 5); assert.equal(S.baySpan, 6.75); assert.equal(S.bayWidth, 7.90);
  assert.equal(S.bayArea, 53.33); assert.equal(S.bayPyeong, 16.1);
  const office = S.rooms.find((r) => r.id === 'office');
  assert.equal(office.zone, undefined, '관리실은 창고 칸이 아니다');
  assert.equal(office.z1, 13.58); assert.equal(office.z2, 17.80);
  assert.ok(Math.abs((S.z2 - 13.50) - 4.50) < EPS, '관리실 4.50m');
  assert.ok(Math.abs(4.50 * 7.90 - 35.55) < 1e-9, '관리실 35.55㎡ ≈ 10.8평');
  assert.equal(S.officeSpan, 4.50); assert.equal(S.officeWidth, 7.90); assert.equal(S.officeArea, 35.55); assert.equal(S.officePyeong, 10.8);
  assert.ok(Math.abs((sumSpan + 4.50) - 38.25) < EPS, '33.75 + 4.50 = 38.25m');
  assert.equal(new Set(S.rooms.map((r) => r.tone)).size, 6);
  assert.equal(new Set(S.rooms.map((r) => r.stripe)).size, 6);
});

/* ================= B. 관리실 ↔ 창고 1 고정 분리 벽 + 가운데 열린 통로 ================= */
test('B1. 관리실↔창고 1 경계(z 13.50) — 양쪽 날개 벽 2.40m×2 영구 고정 · 가운데 열린 통로 2.60m (바닥~천장) · 통로 잠금 패널은 창고 1 해금 시 OFF', () => {
  assert.equal(OB.z, 13.50);
  assert.ok(Math.abs(OP.w - 2.60) < EPS && Math.abs((OP.x2 - OP.x1) - 2.60) < EPS);
  assert.ok(OP.x1 > -25.0 && OP.x2 < -18.0, '통로가 안쪽 폭 안');
  assert.ok(Math.abs((OP.x1 + OP.x2) / 2 - CX) < EPS, '통로가 안쪽 폭 정중앙');
  assert.equal(OB.wingWest.x1, S.inner.x1); assert.ok(Math.abs(OB.wingWest.x2 - OP.x1) < EPS);
  assert.ok(Math.abs(OP.x2 - OB.wingEast.x1) < EPS); assert.equal(OB.wingEast.x2, S.inner.x2);
  assert.ok(Math.abs((OB.wingWest.x2 - OB.wingWest.x1) - 2.40) < EPS);
  assert.ok(Math.abs((OB.wingEast.x2 - OB.wingEast.x1) - 2.40) < EPS);
  assert.ok(Math.abs((OB.wingWest.w + OP.w + OB.wingEast.w) - 7.40) < EPS, '날개 2.40 + 통로 2.60 + 날개 2.40 = 7.40');
  // 영구 고정 — F1_WAREHOUSE_WALLS(해금형 4장)에 관리실 경계는 없다
  assert.equal(F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - OB.z) < 1e-9), false);
  assert.equal(F1_WAREHOUSE_WALLS.length, 4);
  // 잠금 패널: 창고 1 해금 시에만 열림
  assert.equal(f1OfficeGateOpen(null), false); assert.equal(f1OfficeGateOpen([]), false);
  assert.equal(f1OfficeGateOpen(['warehouse-2', 'warehouse-3']), false);
  assert.equal(f1OfficeGateOpen(['warehouse-1']), true);
  assert.equal(f1OfficeGateOpen(F1_WAREHOUSE_UNLOCK.ids), true);
  // 소스 — shop_in_shop.js 고정 날개 2장(addBox+콜라이더) + 통로 잠금 패널(동적 그룹) · applyWarehouseUnlock 이 패널만 토글
  assert.ok(stripFn.includes('const OB = S.officeBoundary, OP = OB.passage;'));
  assert.ok(stripFn.includes('addBox(g, OP.x1 - I.x1, H, dt, wallIn, (I.x1 + OP.x1) / 2, H / 2, OB.z);'));
  assert.ok(stripFn.includes('addBox(g, I.x2 - OP.x2, H, dt, wallIn, (OP.x2 + I.x2) / 2, H / 2, OB.z);'));
  assert.ok(stripFn.includes("W.addCollider(I.x1, OP.x1, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  assert.ok(stripFn.includes("W.addCollider(OP.x2, -18.05, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  assert.ok(stripFn.includes("const officeGateGroup = new THREE.Group(); officeGateGroup.name = 'office-boundary-gate'; g.add(officeGateGroup);"));
  assert.ok(stripFn.includes('addBox(officeGateGroup, OP.x2 - OP.x1, H, dt, wallIn, (OP.x1 + OP.x2) / 2, H / 2, OB.z);'));
  assert.ok(stripFn.includes("const officeGateCol = W.addCollider(OP.x1, OP.x2, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  assert.ok(stripFn.includes('const officeOpen = f1OfficeGateOpen(next);\n    officeGate.group.visible = !officeOpen;\n    officeGate.collider.active = !officeOpen;\n    officeGate.open = officeOpen;'));
  assert.ok(stripFn.includes('skipSubtree: new Set([...toggleWalls.map((w) => w.group), officeGate.group])'), '통로 패널 그룹은 정적 병합 제외');
  assert.ok(stripFn.includes('W.applyWarehouseUnlock(null);'), '기본 = 전 칸 잠김(패널 ON)');
  // 문짝·문틀·금속판·글씨 0 (개구부는 바닥~천장 H 그대로 — 인방·문틀 addBox 없음)
  assert.ok(stripSrc.includes('가운데 열린 통로(폭 2.60m · 바닥~천장 · 문짝·문틀·금속판·글씨 0)'));
});

/* ================= C. 서벽 개구부 5곳 (건물 서벽 x -17.85~-17.55, z 위치만 이동) ================= */
test('C1. 홀 쪽 개구부 5곳 — 각 방 안 · 칸막이/관리실 경계 벽 가로지름 0 · 경계 벽 날개와 0.10m+ 여유 · 격자 통행 칸 확보', () => {
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.id), ['svc-w4', 'svc-w3', 'svc-w2', 'svc-w1', 'svc-office']);
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.room), ['warehouse-4', 'warehouse-3', 'warehouse-2', 'warehouse-1', 'office']);
  const divH = S.divT / 2;
  for (const d of F1_WEST_DOORS) {
    const room = S.rooms.find((r) => r.id === d.room);
    assert.ok(d.z1 >= room.z1 && d.z2 <= room.z2 + 1e-9, `${d.id} 개구부가 ${d.room} 방 안`);
    assert.ok(Math.abs((d.z2 - d.z1) - d.w) < 0.011 && d.z2 - d.z1 >= 0.9, `${d.id} 폭 = w ≥ 0.9`);
    for (const zd of S.dividers) {
      const gap = Math.max((zd - divH) - d.z2, d.z1 - (zd + divH));
      const minGap = d.id === 'svc-w4' ? 0.02 : 0.10;   // svc-w4 는 두 부티크 사이 통로(-13.40)에 맞춰 경계 벽 날개면(-13.42)과 0.02m 여유(겹침 0)
      assert.ok(gap >= minGap - 1e-9, `${d.id} 개구부가 경계 벽 z=${zd} 와 ${gap.toFixed(2)}m 여유(≥${minGap})`);
    }
  }
  // 격자(0.5m) 통행 칸 — 실제 NavWorld 로 확인(전 칸 해금)
  const nav = navFor(2, { unlocked: F1_WAREHOUSE_UNLOCK.ids });
  for (const d of F1_WEST_DOORS) {
    const zs = [];
    for (let z = -20.25 + 0.25; z < 18.0; z += 0.5) if (z > d.z1 && z < d.z2) zs.push(z);
    const ok = zs.some((z) => nav.pointFree(0, -17.75, z, 0.26) && nav.pointFree(0, -17.25, z, 0.26) && nav.pointFree(0, -16.75, z, 0.26) && nav.pointFree(0, -18.25, z, 0.26));
    assert.ok(ok, `${d.id} 문 통과 격자 열 z∈{${zs.join(',')}}`);
  }
  // svc-w4 = 두 부티크 사이 통로(–13.40~–12.40) 안 · 격자 칸 z –12.75
  const d4 = F1_WEST_DOORS.find((d) => d.id === 'svc-w4');
  assert.ok(d4.z1 >= -13.40 - 1e-9 && d4.z2 <= -12.40 + 1e-9);
  assert.ok(d4.z1 < -12.75 && d4.z2 > -12.75);
  // 창고 5 는 홀 쪽 개구부 없음
  assert.equal(F1_WEST_DOORS.some((d) => d.room === 'warehouse-5'), false);
});

/* ================= D. 글씨/사인 0개 · 문짝/문틀 0개 (서쪽 스트립 전체) ================= */
test('D1. 서쪽 스트립 글씨/사인 0개 · 문짝/문틀 0개 — signPlane 0 · 황동 문틀 addBox 0 · 옛 문구 0 · 민무늬 벽 + 색 띠만', () => {
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 0, '스트립 signPlane 0');
  assert.equal((stripSrc.match(/signPlane\(/g) || []).length, 0, '주석 포함 원문에도 signPlane 호출 0');
  assert.doesNotMatch(shopCode, /SERVICE & STAFF|확장 지도|스킬 트리|보관 창고|미해금|벽 보드에서 해금|STAFF LOUNGE|1F SERVICE/);
  assert.equal(stripSrc.includes('-17.55 + 0.03'), false, '홀 쪽 문틀 0');
  assert.equal(stripSrc.includes('-17.85 - 0.03'), false, '안쪽 문틀 0');
  assert.equal((stripFn.match(/F1_WEST_DOORS/g) || []).length, 0, '개구부 문틀 루프 0');
  // 주석을 뺀 스트립 코드에 한국어 라벨 문자열 0 (창고·관리실·직원실)
  assert.doesNotMatch(stripFn, /창고|관리실|직원실/);
  // 구역 색 띠만 유지
  assert.ok(stripFn.includes('new THREE.MeshStandardMaterial({ color: r.stripe, roughness: 0.5, emissive: r.stripe, emissiveIntensity: 0.25 })'));
  assert.match(stripSrc, /구역 색 띠\(벽 상단\)만 유지/);
  // shop_in_shop.js 에 직원실/휴게실 잔존 0 (데이터·코드·문자열)
  assert.doesNotMatch(shopCode, /staff-lounge|직원실|휴게실/);
  assert.doesNotMatch(layoutSrc, /staff-lounge/);
});

/* ================= E. 외부 조경 x < -26.0 이동 (관통 0) ================= */
test('E1. 서쪽 보도·연석·볼라드·화분·가로등 전부 x < -26.0 (스트립 서벽 -25.45 바깥) · 스트립 footprint(x -25.45~-17.55 · z -20.25~18.0) 교차 0', () => {
  const block = storeSrc.slice(storeSrc.indexOf('주차장 서쪽 보도 + 경계석 + 볼라드 + 가로등'), storeSrc.indexOf('// 정문 앞 보도 볼라드'));
  assert.ok(block.length > 300);
  const num = (re) => { const m = block.match(re); assert.ok(m, `상수 누락 ${re}`); return Number(m[1]); };
  const wx = num(/const wx = sx < 0 \? (-?[\d.]+) : 26\.6;/);
  const inner = num(/const inner = sx < 0 \? (-?[\d.]+) : 25\.1;/);
  const bolX = num(/const bolX = sx < 0 \? (-?[\d.]+) : 25\.0;/);
  const halfWalkW = Number((block.match(/new THREE\.PlaneGeometry\(([\d.]+), 30\.0\)/) || [])[1] || 3.0) / 2;
  const walkZc = num(/walk\.position\.set\(wx, 0\.03, (-?[\d.]+)\);/);
  const walkLen = Number((block.match(/new THREE\.PlaneGeometry\(3\.0, ([\d.]+)\)/) || [])[1]);
  // 모든 서쪽 소품의 최대 x < -26.0
  const maxes = {
    보도: wx + halfWalkW, 연석: inner + 0.11, 볼라드: bolX + 0.13,
    가로등기둥: wx - 0.6 + 0.045, 가로등헤드: wx + 0.17, 화분: wx + 0.7 + 0.42,
  };
  for (const [name, x] of Object.entries(maxes)) assert.ok(x < -26.0, `${name} 최대 x ${x.toFixed(2)} < -26.0`);
  // 스트립 footprint 와 교차 0 (x 범위가 아예 서쪽)
  assert.ok(wx + halfWalkW < S.x1 - 0.5, '보도 오른쪽 끝이 스트립 서벽(-25.45)에서 0.5m+ 바깥');
  assert.ok(bolX + 0.13 < S.x1, '볼라드가 스트립 서벽 바깥');
  // 가로등·화분 z 가 스트립 서벽을 따라(z -20.25~18.0 범위 안쪽) 남쪽 배경 상가(z≥16)와 안 겹친다
  const lzM = block.match(/const lz = (-?[\d.]+) \+ i \* ([\d.]+);/);
  assert.ok(lzM, '가로등 z 식');
  const lz0 = Number(lzM[1]), lzStep = Number(lzM[2]);
  const zs = [0, 1, 2, 3].map((i) => lz0 + i * lzStep);
  for (const z of zs) {
    assert.ok(z > S.z1 && z + 1.7 + 0.42 < 16.0, `가로등·화분 z ${z} 스트립 옆 · 배경 상가(z≥16) 북쪽`);
  }
  assert.ok(walkZc - walkLen / 2 > S.z1 && walkZc + walkLen / 2 < 16.0, '보도 z 구간이 스트립 옆 · 배경 상가(z≥16)와 겹침 0');
});

/* ================= F. pathfind 연결성 · 해금/잠금 ================= */
test('F1. 1단계(Day 1) — 스트립 전체(새 x -25.45 포함) 2단계 게이트로 막힘 · 로비→관리실/창고 우회 0', () => {
  assert.equal(f1StageAt(-25.0, 0), 2, '스트립 서쪽 끝도 2단계 구역');
  assert.equal(f1StageAt(-25.6, 0), 0, '스트립 바깥(서쪽)은 공용 아님');
  assert.equal(f1StageAt(-21.55, 16.0), 2, '관리실 = 2단계');
  const nav = navFor(1, { warehouseGate: f1WarehouseGateFn(null), unlocked: [] });
  assert.equal(hasPath(nav, -8.6, 16.8, CX, 16.0), false, '1단계 로비→관리실 0');
  assert.equal(hasPath(nav, -8.6, 16.8, CX, 10.1), false, '1단계 로비→창고 1 0');
  assert.equal(hasPath(nav, -16.0, 7.5, CX, 7.5), false, '1단계 홀→창고 1 개구부 0');
});

test('F2. 2단계 잠김 기본 — 관리실만 열림 · 창고 1~5 잠김 · 관리실↔창고 1 가운데 통로 패널 막힘 · 분리 벽 날개 2장 고정', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn([]), unlocked: [] });
  assert.ok(hasPath(nav, -8.6, 16.8, CX, 16.0), '로비→관리실');
  assert.equal(hasPath(nav, CX, 16.0, CX, 10.1), false, '관리실→창고 1 막힘');
  assert.equal(nav.pointFree(0, CX, OB.z, 0.26), false, '가운데 통로 잠금 패널');
  assert.equal(nav.pointFree(0, -24.0, OB.z, 0.26), false, '서쪽 날개 벽(고정)');
  assert.equal(nav.pointFree(0, -19.0, OB.z, 0.26), false, '동쪽 날개 벽(고정)');
  for (const w of F1_WAREHOUSE_WALLS) {
    assert.equal(nav.pointFree(0, CX, w.z, 0.26), false, `경계 벽 z=${w.z}`);
    assert.equal(nav.lineFree(0, CX, w.z - 0.6, CX, w.z + 0.6, 0.2), false, `경계 벽 z=${w.z} 직선 통과 0`);
  }
  assert.equal(f1WarehouseAt(CX, 10.1).id, 'warehouse-1');
  assert.equal(f1WarehouseAt(CX, 16.0), null, '관리실은 창고 아님');
});

test('F3. 부분 해금 — 창고 1만 해금 시 관리실↔창고 1 통로가 열리고 창고 2~5 는 그대로 잠김 · 창고 4+5 해금 시 4↔5 만 열림', () => {
  const one = navFor(2, { warehouseGate: f1WarehouseGateFn(['warehouse-1']), unlocked: ['warehouse-1'] });
  assert.ok(hasPath(one, CX, 16.0, CX, 10.1), '창고 1 해금 → 관리실↔창고 1 가운데 통로 열림');
  assert.ok(one.pointFree(0, CX, OB.z, 0.26), '통로 열림');
  assert.equal(one.pointFree(0, -24.0, OB.z, 0.26), false, '서쪽 날개는 그대로');
  assert.equal(one.pointFree(0, -19.0, OB.z, 0.26), false, '동쪽 날개는 그대로');
  assert.equal(hasPath(one, CX, 10.1, CX, 3.4), false, '창고 1→2 막힘(창고 2 잠김)');
  assert.equal(hasPath(one, -16.0, 7.5, CX, 7.5), true, '홀→창고 1 개구부(svc-w1)');
  assert.equal(hasPath(one, -16.0, 0.75, CX, 0.75), false, '홀→창고 2 개구부 막힘(창고 2 잠김)');
  const wh45 = navFor(2, { warehouseGate: f1WarehouseGateFn(['warehouse-4', 'warehouse-5']), unlocked: ['warehouse-4', 'warehouse-5'] });
  assert.ok(hasPath(wh45, -16.0, -12.9, CX, -16.9), '홀→창고 4→창고 5');
  assert.equal(hasPath(wh45, CX, 16.0, CX, 10.1), false, '관리실→창고 1 통로 패널 유지(창고 1 잠김)');
});

test('F4. 전 칸 해금 — 경계 벽 4장 + 관리실 통로 패널 모두 열려 관리실↔창고 1~5 일직선 · 홀 개구부 4곳 연결 · 고정 날개 벽 2장은 그대로', () => {
  const nav = navFor(2, { warehouseGate: f1WarehouseGateFn(F1_WAREHOUSE_UNLOCK.ids), unlocked: F1_WAREHOUSE_UNLOCK.ids });
  assert.ok(hasPath(nav, -8.6, 16.8, CX, 16.0), '로비→관리실');
  assert.ok(hasPath(nav, CX, 16.0, CX, 10.1), '관리실→가운데 통로→창고 1');
  assert.ok(hasPath(nav, CX, 10.1, CX, -16.9), '창고 1→2→3→4→5 일직선');
  assert.ok(hasPath(nav, CX, -16.9, -16.0, -12.9), '창고 5→4→홀(svc-w4)');
  for (const d of F1_WEST_DOORS.filter((x) => x.id.startsWith('svc-w'))) {
    const zc = (d.z1 + d.z2) / 2;
    assert.ok(hasPath(nav, -16.0, zc, CX, zc), `${d.id} ↔ 창고`);
  }
  for (const w of F1_WAREHOUSE_WALLS) assert.ok(nav.pointFree(0, CX, w.z, 0.26), `경계 z=${w.z} 열림`);
  assert.ok(nav.lineFree(0, CX, OB.z - 0.8, CX, OB.z + 0.8, 0.2), '가운데 통로 직선 통과');
  for (const z of [-1.0, 0.0, 1.0]) assert.ok(nav.pointFree(0, CX + z, OB.z, 0.26), `통로 폭 안 x ${(CX + z).toFixed(2)}`);
  // 영구 고정 분리 벽 날개
  for (const x of [-24.0, -23.0, -19.0, -18.2]) {
    assert.equal(nav.pointFree(0, x, OB.z, 0.26), false, `고정 날개 x=${x}`);
    assert.equal(nav.lineFree(0, x, OB.z - 0.6, x, OB.z + 0.6, 0.2), false, `고정 날개 x=${x} 직선 통과 0`);
  }
  // 해금 상태와 무관하게 f1OfficeGateOpen 은 창고 1 기준
  assert.equal(f1OfficeGateOpen(F1_WAREHOUSE_UNLOCK.ids), true);
});
