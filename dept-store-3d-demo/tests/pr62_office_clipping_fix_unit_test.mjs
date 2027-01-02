/* PR #62 — 관리실 관통물·문 막힘·사인 잘림 + 창고 해금형 경계 벽 + ELV 동벽 flush + 압축함 이동 단위 검증 (2027-01-03)
   실행: node --test dept-store-3d-demo/tests/pr62_office_clipping_fix_unit_test.mjs

   A. 서쪽 스트립 관통 외부 오브젝트 0 — 보도·연석·볼라드·화분·가로등을 x < -22.0 으로 이동(store.js 수치 파싱 검증)
   B. 서벽 문 개구부(svc-office · svc-w1~w4) 트림 0 — buildWallTrim·OUTW 외벽 몰딩을 실제 실행한 박스 AABB 로 검증
   C. 사인 잘림 수정 — 관리실 벽면 사인(1.90×0.56) · 로비 문 위 간판(1.06×0.26 · y d.h+0.30) 벽/문틀/천장 여백
   D. 창고 1~5 문 없는 경계 벽 4장(해금형) · 깔끔한 출입구 2곳(직원실↔창고1 · 직원실↔관리실) · 금색 내부 문틀 0 · 창고 글씨 0
   E. 1F ELV 타워 동벽(x=17.55) flush(틈 0) · 카·패드 +1.80 이동 · 화장실 남향 문 앞 광장 1.99m 확보(NavWorld)
   F. 압축함 서쪽 스트립 바깥(-20.0, 22.6) 이동 · 로비 유리창 앞 탈피 · 보행 연결 · 벽 너머 호버 차단(소스) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const storeSrc = read('store.js');
const shopSrc = read('shop_in_shop.js');
const gameSrc = read('game.js');
const floorsSrc = read('floors.js');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const {
  L, ELEV_CAB, ELEV_CAB_1F, elevCabOf, inElevCabRegion, F1_REST_LAYOUT: R, F1_SERVICE_STRIP: S, F1_WEST_DOORS,
  F1_WAREHOUSE_BAYS, F1_WAREHOUSE_UNLOCK, F1_WAREHOUSE_WALLS, f1WarehouseWall, f1WarehouseWallOpen, f1WarehouseOpenWalls,
  f1WarehouseGateFn, f1StageGate, LOADING_DOCK, inLoadingDockWalk, F1_STAGE_BARRIERS,
} = Layout;
const shopCode = shopSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const stripFn = shopCode.slice(shopCode.indexOf('export function buildServiceStrip1F'), shopCode.indexOf('export function buildRest2FPlinth'));
const shopStripSrc = shopSrc.slice(shopSrc.indexOf('export function buildServiceStrip1F'), shopSrc.indexOf('export function buildRest2FPlinth'));

const EPS = 1e-6;
const FL = L.floor;
const SHELL_X1 = FL.x1 - 0.3, SHELL_X2 = FL.x1;   // 1F 서벽 x −17.85~−17.55

/* ---------- 소스 추출/실행 유틸 (elevator_cutout 테스트와 같은 방식) ---------- */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) throw new Error(`function ${name} 없음`);
  let i = source.indexOf('(', idx), pd = 0;
  for (; i < source.length; i++) { if (source[i] === '(') pd++; else if (source[i] === ')') { pd--; if (pd === 0) break; } }
  let j = source.indexOf('{', i), depth = 0;
  for (; j < source.length; j++) { if (source[j] === '{') depth++; else if (source[j] === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); } }
  throw new Error(`unclosed ${name}`);
}
function recorder() {
  const boxes = [];
  const addBox = (parent, w, h, d, mat, x, y, z) => {
    const b = { w, h, d, mat, x, y, z, min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2] };
    boxes.push(b); return b;
  };
  return { boxes, addBox };
}
const overlap = (b, r) => b.min[0] < r.x2 - EPS && b.max[0] > r.x1 + EPS && b.min[1] < r.y2 - EPS && b.max[1] > r.y1 + EPS && b.min[2] < r.z2 - EPS && b.max[2] > r.z1 + EPS;

/* buildWallTrim 실행 */
const matNames = ['deepGreen', 'brass', 'brassDim', 'cream', 'wallPanel', 'marble', 'cove', 'stoneTop'];
const M = Object.fromEntries(matNames.map((n) => [n, n]));
const recTrim = recorder();
const buildWallTrim = new Function('addBox', 'REST_BLOCKS', 'L', 'ELEV_OPEN', 'F1_WEST_DOORS', `return (${extractFn(storeSrc, 'buildWallTrim')});`)(recTrim.addBox, Layout.REST_BLOCKS, L, Layout.ELEV_OPEN, F1_WEST_DOORS);
buildWallTrim(null, M, FL, FL.h1 - 0.09);

/* OUTW 외벽 몰딩 루프 실행 */
const outStart = storeSrc.indexOf('const OUTW = L.floor.x2 + 0.17;');
const outEnd = storeSrc.indexOf('// 구름', outStart);
assert.ok(outStart > 0 && outEnd > outStart, 'OUTW 몰딩 블록 추출');
const recOut = recorder();
new Function('addBox', 'L', 'M', 'ELEV_OPEN', 'F1_WEST_DOORS', 'scene', storeSrc.slice(outStart, outEnd))(recOut.addBox, L, M, Layout.ELEV_OPEN, F1_WEST_DOORS, null);

/* ================= A. 서쪽 스트립 관통 외부 오브젝트 0 ================= */
test('A1. 서쪽 보도·연석·볼라드·화분·가로등이 전부 스트립 바깥 x < -22.0 으로 이동(강제 스트립 영역과 교차 0)', () => {
  const block = storeSrc.slice(storeSrc.indexOf('주차장 서쪽 보도 + 경계석 + 볼라드 + 가로등'), storeSrc.indexOf('// 정문 앞 보도 볼라드'));
  assert.ok(block.length > 300, '서쪽 보도 블록 추출');
  const num = (re) => { const m = block.match(re); assert.ok(m, `상수 누락 ${re}`); return Number(m[1]); };
  const wx = num(/const wx = sx < 0 \? (-?[\d.]+) : 26\.6;/);
  const inner = num(/const inner = sx < 0 \? (-?[\d.]+) : 25\.1;/);
  const bolX = num(/const bolX = sx < 0 \? (-?[\d.]+) : 25\.0;/);
  assert.equal(wx, -24.2); assert.equal(inner, -22.7); assert.equal(bolX, -22.95);
  // 실제 배치된 박스/원기둥/화분의 최대 x — 서쪽(sx=-1) 기준
  const walkMaxX = wx + 1.5;            // 보도 평면 폭 3.0
  const curbMaxX = inner + 0.22 / 2;    // 경계석 폭 0.22
  const bolMaxX = bolX + 0.13;          // 볼라드 + 콜라이더 반폭 0.13
  const lampMaxX = (wx - 0.6) + 0.045;  // 가로등 기둥(폭 0.09)
  const plantMaxX = (wx + 0.7) + 0.42;  // 화분 콜라이더 반폭 0.42 (x = wx - sx*0.7)
  for (const [name, x] of [['보도', walkMaxX], ['경계석', curbMaxX], ['볼라드', bolMaxX], ['가로등', lampMaxX], ['화분', plantMaxX]]) {
    assert.ok(x < -22.0, `${name} 최대 x ${x.toFixed(2)} < -22.0 (스트립 x1 -21.50 바깥)`);
  }
  // 스트립 내부 영역(x -21.30~-17.85 · z -20.05~17.80)과 어떤 서쪽 보도 소품도 겹치지 않는다
  const STRIP_IN = { x1: S.inner.x1, x2: S.inner.x2, z1: S.inner.z1, z2: S.inner.z2 };
  for (const x1 of [wx - 1.5, inner - 0.11, bolX - 0.13, wx - 0.7 - 0.42, wx - 0.6 - 0.045]) {
    assert.ok(x1 > STRIP_IN.x2 || (x1 + 0.01) < STRIP_IN.x1, `소품 x ${x1} 스트립 내부 아님`);
  }
  // 옛 관통 좌표(-20.8 / -19.3 / -19.55)가 서쪽 보도 상수로 남아 있지 않다
  assert.doesNotMatch(block, /sx < 0 \? -(19\.3|19\.55|20\.8|20\.1)\b/);
});

test('A2. 서벽 포스터가 서비스 문 svc-w1(z 6.20~7.30) 정면에서 벗어남 · 서벽 필라스터/조인트 문 회피', () => {
  const m = storeSrc.match(/\{ x: (-?[\d.]+), z: ([\d.]+), ry: Math\.PI \/ 2, seed: 1, bx: (-?[\d.]+), bz: ([\d.]+), bw: 0\.05, bd: ([\d.]+) \},/);
  assert.ok(m, '서벽 포스터 정의');
  const [px, pz, bx, bz, bd] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  assert.equal(px, -17.405); assert.equal(pz, 10.6); assert.equal(bz, 10.6);
  const z1 = pz - bd / 2, z2 = pz + bd / 2;
  for (const d of F1_WEST_DOORS) assert.ok(z2 <= d.z1 || z1 >= d.z2, `포스터가 ${d.id} 문을 가리지 않는다(z ${z1}~${z2})`);
  // 필라스터·조인트가 서벽 문 구간 안에 서지 않는다 — buildWallTrim 산출 박스로 실측
  const doorPrisms = F1_WEST_DOORS.map((d) => ({ id: d.id, x1: FL.x1 - 0.15, x2: FL.x1 + 0.15, y1: 0.02, y2: d.h - 0.02, z1: d.z1 + 0.02, z2: d.z2 - 0.02 }));
  for (const b of recTrim.boxes) {
    if (b.mat !== 'wallPanel' && !(b.mat === 'brassDim' && Math.abs(b.h - 0.1) < 1e-9)) continue;   // 필라스터 + 베이스
    for (const p of doorPrisms) assert.equal(overlap(b, p), false, `필라스터가 ${p.id} 문 프리즘 침범`);
  }
});

/* ================= B. 서벽 문 개구부 트림 0 ================= */
test('B1. buildWallTrim — svc-office 포함 서벽 문 5곳 개구부 프리즘 교차 박스 0 (웨인스코트·황동 리빌·필라스터·조인트)', () => {
  assert.ok(storeSrc.includes('westDoorCuts.some(([a, b]) => t + 0.045 > a && t - 0.045 < b)'), '세로 조인트 문 회피(폭 여유)');
  assert.ok(storeSrc.includes('westDoorCuts.some(([a, b]) => t + 0.31 > a - 0.02 && t - 0.31 < b + 0.02)'), '필라스터 문 회피');
  for (const d of F1_WEST_DOORS) {
    const prism = { x1: SHELL_X1, x2: SHELL_X2, y1: 0.02, y2: d.h - 0.02, z1: d.z1 + 0.02, z2: d.z2 - 0.02 };
    const hits = recTrim.boxes.filter((b) => overlap(b, prism));
    assert.equal(hits.length, 0, `${d.id} 문 프리즘 교차 ${hits.length}개: ${hits.map((h) => h.mat).join(',')}`);
  }
  // 관리실 문(svc-office z 15.40~16.50)은 웨인스코트가 정확히 그 z 구간만 비운다
  const dg = recTrim.boxes.filter((b) => b.mat === 'deepGreen' && b.x > -17.52 && b.x < -17.4).map((b) => [+b.min[2].toFixed(2), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(dg, [[-20.25, -13.45], [-12.46, -6.55], [-5.45, -0.3], [0.8, 6.2], [7.3, 15.4], [16.5, 20.25]]);
});

test('B2. OUTW 외벽 몰딩 — 서벽 1F 서비스 문 5곳(관리실 포함) 개구부를 가로지르는 대리석·황동·업라이트 0', () => {
  assert.ok(storeSrc.includes('...F1_WEST_DOORS.map((d) => [d.z1, d.z2])'), '외벽 몰딩 컷에 F1_WEST_DOORS 포함');
  const west = recOut.boxes.filter((b) => b.x < 0);
  const isLower = (b) => !(b.mat === 'cove' || b.mat === 'stoneTop');
  for (const d of F1_WEST_DOORS) {
    for (const b of west) {
      if (!isLower(b)) continue;
      // 몰딩이 문 개구부 높이(y < d.h)까지 내려오면 z 가 문 구간과 겹쳐서는 안 된다
      if (b.min[1] >= d.h) continue;
      assert.ok(b.max[2] <= d.z1 + 1e-9 || b.min[2] >= d.z2 - 1e-9, `외벽 몰딩(${b.mat})이 ${d.id} 문 z 를 침범: ${b.min[2]}~${b.max[2]}`);
    }
  }
  // 세로 업라이트(h 2.0)도 모든 문 구간 밖
  const ups = west.filter((b) => b.mat === 'brassDim' && Math.abs(b.h - 2.0) < 1e-9);
  assert.equal(ups.length, 14);
  for (const u of ups) for (const d of F1_WEST_DOORS) assert.ok(u.max[2] <= d.z1 || u.min[2] >= d.z2, `업라이트가 ${d.id} 문 안`);
  // 동측 몰딩은 그대로
  assert.equal(recOut.boxes.filter((b) => b.x > 0).length, 41);
});

/* ================= C. 사인 잘림 수정 ================= */
test('C1. 관리실 벽면 사인 — 1.90×0.56 · 방 가운데(좌우 1.16m 여백) · "보드" 끝까지 벽 안', () => {
  const office = S.rooms.find((r) => r.id === 'office');
  const c = S.rooms.find((r) => r.id === 'office');
  const zc = (c.z1 + c.z2) / 2;
  const w = 1.90, h = 0.56, yc = 2.28, x = S.inner.x1 + 0.02;
  const z1 = zc - w / 2, z2 = zc + w / 2, y1 = yc - h / 2, y2 = yc + h / 2;
  assert.ok(z1 > office.z1 + 1.0, `북쪽 여백 ${(z1 - office.z1).toFixed(2)}m`);
  assert.ok(z2 < office.z2 - 1.0, `남쪽 여백 ${(office.z2 - z2).toFixed(2)}m`);
  assert.ok(y1 > 1.0 && y2 < S.ceilY - 0.5, '천장 여백');
  assert.ok(stripFn.includes("const sgn = signPlane(isOffice ? 1.90 : 2.4, isOffice ? 0.56 : 0.66, r.label, r.sub, { tone: 'light', glow: 0.8, px: 1024, mesh: { ry: Math.PI / 2 } });"));
  assert.ok(shopStripSrc.includes('관리실 사인은 우측(남쪽) "보드" 끝까지 벽 안에 넉넉히 들어오도록 1.90×0.56'));
});

test('C2. 관리실 문 위 로비 간판 — 1.06×0.26 · 문틀 상단(2.48m) 위 0.09m · 중심 2.70m · 문 폭(1.10m) 안', () => {
  const d = F1_WEST_DOORS.find((x) => x.id === 'svc-office');
  const w = 1.06, h = 0.26, yc = d.h + 0.30;
  const frameTop = d.h + 0.08;      // 황동 상단 문틀: addBox 높이 0.08 at d.h + 0.04
  assert.ok(yc - h / 2 > frameTop + 0.05, '문틀 상단 위 여백 0.05m+');
  assert.ok(yc + h / 2 < S.ceilY - 0.5, '스트립 천장(3.45) 아래 여유');
  assert.ok(w <= d.w, '간판 폭이 문 개구부 폭 안');
  assert.ok(stripFn.includes("const hsW = isOffice ? 1.06 : Math.min(1.3, w + 0.1);"));
  assert.ok(stripFn.includes("const hsH = isOffice ? 0.26 : 0.32;"));
  assert.ok(stripFn.includes("hs.position.set(-17.535, d.h + (isOffice ? 0.30 : 0.34), dz);"));
  // 벽면(x -17.55) 앞 1.5cm — 벽에 묻히지 않는다
  assert.ok(-17.535 > FL.x1 - 0.15 + 0.15, '간판 x 가 벽 바깥면 앞');
});

/* ================= D. 창고 1~5 해금형 경계 벽 · 문틀 없는 출입구 ================= */
test('D1. 경계 벽 데이터 — 창고 사이 4장(−14.40·−8.55·−2.70·3.15) · 양옆 두 칸 해금 시 OFF · 잠김 기본 ON', () => {
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.z), [-14.40, -8.55, -2.70, 3.15]);
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.between), [
    ['warehouse-5', 'warehouse-4'], ['warehouse-4', 'warehouse-3'], ['warehouse-3', 'warehouse-2'], ['warehouse-2', 'warehouse-1'],
  ]);
  assert.equal(f1WarehouseWall('warehouse-wall-3-2').z, -2.70);
  assert.equal(f1WarehouseWall(-8.55).id, 'warehouse-wall-4-3');
  // 기본(null/[]/undefined) = 잠김 → 경계 벽 ON(false)
  assert.equal(f1WarehouseWallOpen('warehouse-wall-2-1', null), false);
  assert.equal(f1WarehouseWallOpen(3.15, []), false);
  assert.equal(f1WarehouseWallOpen(3.15, ['warehouse-1']), false, '한쪽만 해금 → 벽 유지');
  assert.equal(f1WarehouseWallOpen(3.15, ['warehouse-1', 'warehouse-2']), true, '양옆 해금 → 경계 벽 OFF');
  assert.equal(f1WarehouseWallOpen(-14.40, ['warehouse-4', 'warehouse-5']), true);
  assert.equal(f1WarehouseWallOpen(-8.55, ['warehouse-4', 'warehouse-5']), false, '창고 3 미해금 → 4|3 벽 유지');
  assert.deepEqual(f1WarehouseOpenWalls([]), []);
  assert.deepEqual(f1WarehouseOpenWalls(['warehouse-1', 'warehouse-2']), ['warehouse-wall-2-1']);
  assert.equal(f1WarehouseOpenWalls(F1_WAREHOUSE_UNLOCK.ids).length, 4);
});

test('D2. shop_in_shop — 금색 내부 문틀 0 · 깔끔한 출입구 2곳(z 9.00 · 13.50)만 · 창고 경계 벽은 동적 그룹 4장(병합 제외)', () => {
  assert.ok(stripFn.includes("for (const wall of F1_WAREHOUSE_WALLS) {"));
  assert.ok(stripFn.includes("const cleanDividers = S.dividers.filter((zd) => !F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - zd) < 1e-6));"));
  // 금색 문틀 코드(예전 for zd of S.dividers 루프의 brass 문틀) 0
  assert.doesNotMatch(stripFn, /M\.brass, sx, \(dh \+ 0\.05\) \/ 2, zd/);
  assert.doesNotMatch(stripFn, /M\.brass, \(D\.x1 \+ D\.x2\) \/ 2, dh \+ 0\.035, zd/);
  // 경계 벽 그룹은 정적 병합 제외
  assert.ok(stripFn.includes("skipSubtree: new Set(toggleWalls.map((w) => w.group))"));
  // 해금 개폐 배선 — applyWarehouseUnlock(state)
  assert.ok(stripFn.includes("for (const w of toggleWalls) {\n      const open = f1WarehouseWallOpen(w.id, next);\n      w.group.visible = !open;\n      w.collider.active = !open;\n      w.open = open;\n    }"));
  assert.ok(stripFn.includes('W.applyWarehouseUnlock(null);'));
  assert.ok(shopStripSrc.includes('W.warehouseSigns = warehouseSigns;'));
  // 창고 글씨 0(사인 호출 4개 전부 직원실·관리실·외부) · 코드에 '창고' 텍스트 0
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 4);
  assert.doesNotMatch(shopCode, /창고/);
});

/* 실제 NavWorld — 잠김/해금 경계 벽 + 깔끔한 출입구 */
function buildNav(unlocked = [], opts = {}) {
  const cols = [];
  const add = (x1, x2, z1, z2, tag, active = true) => cols.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), floor: 0, tag, active });
  // 셸 서벽(문 5곳 뚫림) + 나머지 외벽
  let zp = FL.z1;
  for (const d of [...F1_WEST_DOORS].sort((a, b) => a.z1 - b.z1)) { if (d.z1 - zp > 0.05) add(FL.x1 - 0.5, FL.x1 + 0.35, zp, d.z1, 'wall'); zp = d.z2; }
  if (FL.z2 - zp > 0.05) add(FL.x1 - 0.5, FL.x1 + 0.35, zp, FL.z2, 'wall');
  add(-17.55, 17.55, -20.75, -19.9, 'wall'); add(FL.x2 - 0.35, FL.x2 + 0.5, FL.z1, 6.4, 'wall'); add(FL.x2 - 0.35, FL.x2 + 0.5, 9.1, FL.z2, 'wall');
  add(-17.55, -5.94, 20.0, 20.55, 'wall'); add(5.94, 17.55, 20.0, 20.55, 'wall');
  // 서쪽 스트립
  const I = S.inner, D = S.doorX, dt = S.divT;
  add(S.x1, I.x1, I.z1, I.z2, 'service-wall'); add(I.x1, -18.05, S.z1, I.z1, 'service-wall'); add(I.x1, -18.05, I.z2, S.z2, 'service-wall');
  for (const w of F1_WAREHOUSE_WALLS) { if (!f1WarehouseWallOpen(w.id, unlocked)) add(I.x1, -18.05, w.z - dt / 2, w.z + dt / 2, 'service-divider'); }
  for (const zd of S.dividers) {
    if (F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - zd) < 1e-6)) continue;
    add(I.x1, D.x1, zd - dt / 2, zd + dt / 2, 'service-divider'); add(D.x2, -18.05, zd - dt / 2, zd + dt / 2, 'service-divider');
  }
  // 동쪽 코어: 화장실 + 1F ELV 카/타워 (floors.js·shop_in_shop.js 와 같은 규칙)
  const cab = ELEV_CAB_1F, cz = cab.cz, dw = cab.dw, op1 = cz - dw / 2 - 0.05, op2 = cz + dw / 2 + 0.05, ps = 0.86, CT = 0.16;
  const PX = (u) => cab.x2 - u, OUT = (d) => cab.x1 - d;
  add(PX(-CT), PX(0.04), cab.z1 - CT, cab.z2 + CT, 'elevator');
  add(PX(-CT), OUT(CT), cab.z1 - CT, cab.z1 + 0.05, 'elevator');
  add(PX(-CT), OUT(CT), cab.z2 - 0.05, cab.z2 + CT, 'elevator');
  add(OUT(-0.02), OUT(CT), op1 - ps - 0.05, op1 - 0.02, 'elevator');
  add(OUT(-0.02), OUT(CT), op2 + 0.02, op2 + ps + 0.25, 'elevator');
  add(OUT(0.12), OUT(0.26), op1 - 0.04, op2 + 0.04, 'elevator-door', !opts.doorOpen);
  add(cab.x1 + 0.02, cab.x2 + 0.21, cab.z1 - 0.96, cab.z1 - 0.21, 'elv-core');
  add(cab.x1 + 0.02, cab.x2 + 0.21, cab.z2 + 0.21, cab.z2 + 1.48, 'elv-core');
  // 화장실 1F 남향 (buildRestroom1FSouth)
  const EX1 = R.x1, EX2 = R.x2, EZ1 = R.z1, EZ2 = R.z2, IX1 = EX1 + R.wt, IZ2 = EZ2 - R.facadeD;
  const DX1 = R.dividerX - 0.06, DX2 = R.dividerX + 0.06, AZ1 = R.annexZ - 0.06, AZ2 = R.annexZ + 0.06;
  add(EX1, IX1, -19.90, EZ2, 'restroom-wall');
  add(EX1, R.menDoor.x1, IZ2, EZ2, 'restroom-wall'); add(R.menDoor.x2, R.womenDoor.x1, IZ2, EZ2, 'restroom-wall'); add(R.womenDoor.x2, EX2, IZ2, EZ2, 'restroom-wall');
  add(DX1, DX2, -19.90, IZ2, 'restroom-wall');
  add(IX1, DX1, AZ1, AZ2, 'restroom-wall'); add(DX2, R.nursingDoor.x1, AZ1, AZ2, 'restroom-wall'); add(R.nursingDoor.x2, 17.20, AZ1, AZ2, 'restroom-wall');
  add(R.nursingDoor.x1, R.nursingDoor.x2, AZ1, AZ2, 'nursing-door', true);
  // 스타터/부티크 활성(최악 조건) + 2단계 가벽
  for (const b of [{ x1: -11.4, x2: -5.8, z1: 4.45, z2: 5.48 }, { x1: -9.72, x2: -7.48, z1: 6.7, z2: 8.14 }, { x1: -17.4, x2: -16.37, z1: -12.4, z2: -6.8 }, { x1: -17.4, x2: -16.37, z1: -19.0, z2: -13.4 }]) add(b.x1, b.x2, b.z1, b.z2, 'booth');
  for (const b of F1_STAGE_BARRIERS) if (b.until > (opts.stage || 2)) add(b.rect[0], b.rect[1], b.rect[2], b.rect[3], 'f1stage-barrier-' + b.id);
  const nav = new PF.NavWorld({ x1: -26, x2: 26, z1: -36, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => f1StageGate(x, z, opts.stage || 2);
  nav.layerGate = (ly) => ly === 0;
  if (opts.warehouseGate) nav.warehouseGate = opts.warehouseGate;
  nav.rebuild(cols);
  return nav;
}
const pathOk = (nav, ax, az, bx, bz) => !!nav.findPath(ax, az, 0, bx, bz, 0);

test('D3. NavWorld — 잠김 기본: 경계 벽 4장이 막고, 깔끔한 출입구(9.00·13.50)는 열림 · 해금 시 경계가 통째로 열린다', () => {
  const locked = buildNav([]);
  // 깔끔한 출입구는 항상 열림
  for (const zd of [9.00, 13.50]) assert.ok(locked.pointFree(0, -19.75, zd, 0.26), `출입구 z=${zd} 열림`);
  // 경계 벽 4장은 막힘
  for (const w of F1_WAREHOUSE_WALLS) {
    assert.equal(locked.pointFree(0, -19.75, w.z, 0.26), false, `경계 벽 z=${w.z} 막힘`);
    assert.equal(locked.lineFree(0, -19.75, w.z - 0.6, -19.75, w.z + 0.6, 0.2), false, `경계 벽 z=${w.z} 직선 통과 불가`);
  }
  // 창고 1·2 만 해금 → 2|1 경계(z 3.15)만 열리고 3|2(z -2.70)는 여전히 벽
  const two = buildNav(['warehouse-1', 'warehouse-2']);
  assert.ok(two.lineFree(0, -19.75, 2.2, -19.75, 4.1, 0.2), '창고 1↔2 경계 열림');
  assert.ok(two.pointFree(0, -19.75, 3.15, 0.26));
  assert.equal(two.pointFree(0, -19.75, -2.70, 0.26), false, '창고 3 경계는 막힘');
  // 전 칸 해금 → 스트립 일직선 창고 1~5 + 직원실·관리실 하나로 연결
  const all = buildNav(F1_WAREHOUSE_UNLOCK.ids);
  assert.ok(pathOk(all, -19.0, 16.0, -19.6, -17.3), '관리실→직원실→창고 1→…→창고 5 일직선');
  for (const w of F1_WAREHOUSE_WALLS) assert.ok(all.pointFree(0, -19.75, w.z, 0.26), `전 칸 해금 경계 z=${w.z} 열림`);
  // 홀 문 4곳(svc-w1~w4)은 각 창고로 열림 · 창고 5 는 홀 문 없음(창고 4|5 해금 시에만 도달)
  for (const d of F1_WEST_DOORS.filter((x) => x.id.startsWith('svc-w'))) assert.ok(pathOk(all, -16.0, (d.z1 + d.z2) / 2, -19.6, (d.z1 + d.z2) / 2), `${d.id} ↔ 창고`);
  const onlyLocked = buildNav([]);
  assert.equal(pathOk(onlyLocked, -16.0, -12.95, -19.6, -17.3), false, '잠김 기본: 창고 5 도달 0');
  const wh45 = buildNav(['warehouse-4', 'warehouse-5']);
  assert.ok(pathOk(wh45, -16.0, -12.95, -19.6, -17.3), '창고 4+5 해금: 홀→창고4→창고5');
  // 게이트 훅(f1WarehouseGateFn)과 함께 쓰면 잠긴 칸 내부 통행까지 차단
  const gated = buildNav([], { warehouseGate: f1WarehouseGateFn([]) });
  assert.equal(pathOk(gated, -16.0, 6.75, -19.6, 6.75), false, '잠긴 창고 1 문 앞 차단');
});

/* ================= E. 1F ELV 타워 동벽 flush ================= */
test('E1. ELEV_CAB_1F — 동벽(x 17.55)에 빈틈없이 붙음(x2+0.21=17.55 · 틈 0) · 카 내부 1.6×1.6 · 패드 +1.80 이동', () => {
  assert.equal(ELEV_CAB_1F.x1, 15.74); assert.equal(ELEV_CAB_1F.x2, 17.34);
  assert.equal(ELEV_CAB_1F.z1, -10.10); assert.equal(ELEV_CAB_1F.z2, -8.50); assert.equal(ELEV_CAB_1F.cz, -9.30);
  assert.equal(elevCabOf(0), ELEV_CAB_1F);
  assert.equal(elevCabOf(1), ELEV_CAB, '2F 서쪽 카 불변');
  // 샤프트 뒤벽 외피 두께 0.08 + 카 뒤 여유 0.13 = 0.21 → 동벽 내면(x=17.55)과 정확히 맞닿음
  assert.ok(Math.abs((ELEV_CAB_1F.x2 + 0.21) - FL.x2) < 1e-9, '뒤벽 외피 = 동벽 내면 (틈 0)');
  assert.ok(Math.abs((ELEV_CAB_1F.x2 - ELEV_CAB_1F.x1) - 1.6) < EPS && Math.abs((ELEV_CAB_1F.z2 - ELEV_CAB_1F.z1) - 1.6) < EPS);
  assert.equal(ELEV_CAB_1F.pad.x, 15.45); assert.equal(ELEV_CAB_1F.pad.z, -9.30);
  assert.ok(Math.abs(ELEV_CAB_1F.pad.x - (ELEV_CAB_1F.x1 - 0.29)) < EPS, '패드 = 문 앞 0.29');
  // 이전 좌표(13.94/15.54/13.65)에서 +1.80 이동
  assert.ok(Math.abs(ELEV_CAB_1F.x1 - (13.94 + 1.80)) < EPS && Math.abs(ELEV_CAB_1F.x2 - (15.54 + 1.80)) < EPS && Math.abs(ELEV_CAB_1F.pad.x - (13.65 + 1.80)) < EPS);
});

test('E2. buildElvTower1F — 카 좌표 파생 · BLK_X2 = 동벽 17.55 · 동면 트림/사인 없음 · 콜라이더가 동벽까지 닿음', () => {
  const fn = shopCode.slice(shopCode.indexOf('export function buildElvTower1F'), shopCode.indexOf('export function buildServiceStrip1F'));
  assert.ok(fn.length > 500, 'buildElvTower1F 추출');
  assert.ok(fn.includes('const BLK_X1 = CAB.x1 + 0.02, BLK_X2 = CAB.x2 + 0.21;'), '타워 블록 = 카 좌표 파생');
  assert.ok(fn.includes('const N1 = CAB.z1 - 0.96, N2 = CAB.z1 - 0.21;'));
  assert.ok(fn.includes('const S1 = CAB.z2 + 0.21, S2 = CAB.z2 + 1.48;'));
  assert.doesNotMatch(fn, /BLK_X2 \+ 0\.025|BLK_X2 \+ 0\.035|BLK_X2 \+ 0\.06/, '동면(벽에 묻히는 면) 트림·사인 제거');
  assert.ok(fn.includes('W.addCollider(BLK_X1, BLK_X2, N1, N2, { floor: 0, tag: \'elv-core\' });'));
  assert.ok(fn.includes('eastWallGap: +(L.floor.x2 - BLK_X2).toFixed(4)'), '틈 실측 기록');
  assert.ok(Math.abs((ELEV_CAB_1F.x2 + 0.21) - FL.x2) < 1e-9);
  // floors.js 카·패드도 elevCabOf 파생 그대로 (1F 패드 = 15.45)
  assert.ok(floorsSrc.includes('const pad = cab.pad ? { x: cab.pad.x, z: cab.pad.z } : { x: OUT(0.29), z: cz };'));
  assert.ok(floorsSrc.includes('W.elevatorPads[def.code] = pad;'));
  // 미니맵 E/V 사각형도 elevCabOf(layer) 사용 → 자동 이동
  assert.ok(gameSrc.includes('if (G.transport.elevator) { const _cab = elevCabOf(layer); rect(_cab.x1, _cab.x2, _cab.z1, _cab.z2,'));
});

test('E3. NavWorld — 동벽 flush 후에도 화장실 남향 문 앞 광장(1.99m) · 서쪽 통로(x 13.6~15.74) · ELV 문 앞/카 내부 도보 유지', () => {
  const nav = buildNav([], { doorOpen: true });
  const cab = ELEV_CAB_1F;
  // 화장실 정면(z -13.05) ~ 타워 북측 블록(z -11.06) 사이 광장 깊이 1.99m ≥ 1.8m
  const plazaDepth = (cab.z1 - 0.96) - R.z2;   // -11.06 - (-13.05) = 1.99
  assert.ok(plazaDepth >= 1.8, `화장실 앞 광장 ${plazaDepth.toFixed(2)}m`);
  assert.ok(nav.inRegion(0, 14.5, -12.2) && nav.pointFree(0, 14.5, -12.2, 0.26), '광장 서쪽 자유');
  assert.ok(nav.inRegion(0, 16.35, -12.2) && nav.pointFree(0, 16.35, -12.2, 0.26), '여자 화장실 문 앞 자유');
  assert.ok(nav.inRegion(0, 14.37, -12.25) && nav.pointFree(0, 14.37, -12.25, 0.26), '남자 화장실 문 앞(손님 목적지) 자유');
  // 북측 홀 → 서쪽 통로(x 13.6~15.74) → 화장실 두 문 앞 · ELV 패드 · 카 내부
  assert.ok(pathOk(nav, 12.0, -9.3, 14.37, -12.25), '홀→남자 화장실 문 앞');
  assert.ok(pathOk(nav, 12.0, -9.3, 16.35, -12.4), '홀→여자 화장실 문 앞');
  assert.ok(pathOk(nav, 12.0, -9.3, cab.pad.x, cab.pad.z), '홀→ELV 문 앞 패드');
  assert.ok(pathOk(nav, 12.0, -9.3, cab.x1 + 0.8, cab.cz), '홀→ELV 카 내부(문 열림)');
  // 서쪽 통로 폭(cab.x1 15.74 − 동쪽 코어 서측 여유) — 통행 칸 확보
  for (const z of [-9.3, -11.5, -7.0]) assert.ok(nav.pointFree(0, 14.5, z, 0.26), `서쪽 통로 z=${z}`);
  // 타워-동벽 사이 옛 통로(1.78m)는 이제 막혀 있다(틈 0)
  assert.equal(nav.pointFree(0, 17.45, -9.3, 0.26), false, '카 뒤-동벽 틈 0');
  // 문 닫힘 상태에선 카 내부 진입 0
  const shut = buildNav([], { doorOpen: false });
  assert.equal(pathOk(shut, 12.0, -9.3, cab.x1 + 0.8, cab.cz), false, '닫힘 문 너머 카 내부 0');
});

/* ================= F. 압축함 이동 + 벽 너머 호버 차단 ================= */
test('F1. 압축함 — 로비 유리창 바로 뒤(-13.75, 21.0)에서 서쪽 스트립 바깥(-20.0, 22.6)으로 이동 · 유리창 정면 아님 · 보행 연결', () => {
  const Rc = LOADING_DOCK.recycler;
  assert.equal(Rc.x, -20.0); assert.equal(Rc.z, 22.6);
  assert.ok(Rc.collider.x2 < FL.x1 - 0.5, '건물 서벽(x -17.55) 밖');
  assert.ok(Rc.x < -18.0, '로비 유리창(x -17.55~) 정면이 아니다');
  assert.ok(!(Rc.x > FL.x1 && Rc.x < -5.94), '남벽 유리창 x 구간 밖');
  assert.ok(inLoadingDockWalk(Rc.x, Rc.z), '수거 구역 = 하역장 보행 확장 안');
  assert.ok(inLoadingDockWalk(Rc.stand.x, Rc.stand.z), '설 자리 보행권 안');
  // 보행 확장이 서쪽 -21.3 까지 넓어짐 (보도 띠 x -9.3 · 하역장과 연결)
  assert.deepEqual([LOADING_DOCK.walk.x1, LOADING_DOCK.walk.x2, LOADING_DOCK.walk.z1, LOADING_DOCK.walk.z2], [-21.3, -8.8, 20.45, 24.4]);
  assert.ok(LOADING_DOCK.walk.x1 < Rc.collider.x1 && LOADING_DOCK.walk.x2 > Rc.collider.x2);
  // 데크(포장)가 건물 서남 모서리(-17.55)까지 이어져 압축함 자리 발밑이 void 가 아니다
  assert.ok(storeSrc.includes('const paveW = L.floor.x1 + 26;      // 왼쪽 조각 폭 (x -26 ~ 건물 서남 모서리 -17.55 · PR #62: 압축함 수거 구역까지 데크 연장)'));
});

test('F2. 벽 너머 압축함 호버 차단 — interactBlockedByWall · 외벽 콜라이더 태그 · recycle 히트에 적용', () => {
  assert.ok(gameSrc.includes("const RECYCLE_OCCLUDER_TAGS = new Set(['wall', 'restroom-wall', 'service-wall', 'service-divider', 'elevator', 'elevator-door', 'elv-core', 'stock-wall']);"));
  assert.ok(gameSrc.includes('function interactBlockedByWall(obj) {'));
  assert.ok(gameSrc.includes("if (ud.kind === 'recycle' && interactBlockedByWall(h.object)) return false;"));
  // 소스 블록 추출 실행 — 실내(로비)에서 남벽 콜라이더 너머 압축함 좌표를 향하면 막힘, 야외 같은 편에서는 열림
  const fnSrc = extractFn(gameSrc, 'interactBlockedByWall');
  const Rc0 = LOADING_DOCK.recycler;
  const cols = [
    { x1: FL.x1, x2: L.door.x1, z1: FL.z2 - 0.25, z2: FL.z2 + 0.3, floor: 0, tag: 'wall' },
    { x1: FL.x1 - 0.5, x2: FL.x1 + 0.35, z1: 16.5, z2: FL.z2, floor: 0, tag: 'wall' },
    { x1: Rc0.collider.x1, x2: Rc0.collider.x2, z1: Rc0.collider.z1, z2: Rc0.collider.z2, floor: 0, tag: 'warehouse-recycler' },
  ];
  const nav = { insideCollider(ly, x, z) { const c = cols.find((c) => x > c.x1 && x < c.x2 && z > c.z1 && z < c.z2); return c ? c.tag : null; } };
  const Rc = Rc0;
  const blocked = new Function('THREE', 'player', 'nav', 'RECYCLE_OCCLUDER_TAGS', `${fnSrc}; return interactBlockedByWall;`)(
    { Box3: class { setFromObject(o) { this.c = { x: o.cx, z: o.cz }; return this; } getCenter(v) { v.x = this.c.x; v.z = this.c.z; return v; } }, Vector3: class { constructor() { this.x = 0; this.y = 0; this.z = 0; } } },
    { pos: { x: -12.0, z: 18.0 } }, nav, new Set(['wall', 'restroom-wall', 'service-wall', 'service-divider', 'elevator', 'elevator-door', 'elv-core', 'stock-wall']));
  const comp = { cx: Rc.x, cz: Rc.z };
  assert.equal(blocked(comp), true, '로비 실내 → 유리벽 너머 압축함 = 차단');
  const outside = new Function('THREE', 'player', 'nav', 'RECYCLE_OCCLUDER_TAGS', `${fnSrc}; return interactBlockedByWall;`)(
    { Box3: class { setFromObject(o) { this.c = { x: o.cx, z: o.cz }; return this; } getCenter(v) { v.x = this.c.x; v.z = this.c.z; return v; } }, Vector3: class { constructor() { this.x = 0; this.y = 0; this.z = 0; } } },
    { pos: { x: Rc.stand.x, z: Rc.stand.z - 0.4 } }, nav, new Set(['wall', 'restroom-wall', 'service-wall', 'service-divider', 'elevator', 'elevator-door', 'elv-core', 'stock-wall']));
  assert.equal(outside(comp), false, '야외 압축함 앞에서는 차단 없음');
});
