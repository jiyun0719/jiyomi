/* PR #62 — 관리실 관통물·문 막힘·사인 잘림 + 창고 해금형 경계 벽 + ELV 동벽 flush + 압축함 이동 단위 검증 (2027-01-03 · PR #65 갱신)
   실행: node --test dept-store-3d-demo/tests/pr62_office_clipping_fix_unit_test.mjs

   A. 서쪽 스트립 관통 외부 오브젝트 0 — 보도·연석·볼라드·화분·가로등을 PR #65 스트립 바깥 x < -26.0 으로 이동(store.js 수치 파싱 검증)
   B. 서벽 개구부(svc-office · svc-w1~w4) 트림 0 — buildWallTrim·OUTW 외벽 몰딩을 실제 실행한 박스 AABB 로 검증 (PR #65 개구부 위치)
   C. PR #65 — 서쪽 스트립 글씨/사인 0개 · 문짝/문틀 0개 (관리실 벽면/문 위 간판·외부 간판·황동 문틀 전부 제거)
   D. PR #65 — 창고 1~5 문 없는 경계 벽 4장(해금형 · 6.75m 칸 경계) · 관리실↔창고 1 고정 분리 벽 + 가운데 열린 통로(2.60m · 잠금 패널) · 금색 내부 문틀 0 · 글씨 0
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
  F1_OFFICE_BOUNDARY, f1OfficeGateOpen,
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
test('A1. 서쪽 보도·연석·볼라드·화분·가로등이 전부 스트립 바깥 x < -26.0 으로 이동(PR #65 2배 폭 · 강제 스트립 영역과 교차 0)', () => {
  const block = storeSrc.slice(storeSrc.indexOf('주차장 서쪽 보도 + 경계석 + 볼라드 + 가로등'), storeSrc.indexOf('// 정문 앞 보도 볼라드'));
  assert.ok(block.length > 300, '서쪽 보도 블록 추출');
  const num = (re) => { const m = block.match(re); assert.ok(m, `상수 누락 ${re}`); return Number(m[1]); };
  const wx = num(/const wx = sx < 0 \? (-?[\d.]+) : 26\.6;/);
  const inner = num(/const inner = sx < 0 \? (-?[\d.]+) : 25\.1;/);
  const bolX = num(/const bolX = sx < 0 \? (-?[\d.]+) : 25\.0;/);
  assert.equal(wx, -27.8); assert.equal(inner, -26.35); assert.equal(bolX, -26.55);
  // 실제 배치된 박스/원기둥/화분의 최대 x — 서쪽(sx=-1) 기준
  const walkMaxX = wx + 1.5;            // 보도 평면 폭 3.0
  const curbMaxX = inner + 0.22 / 2;    // 경계석 폭 0.22
  const bolMaxX = bolX + 0.13;          // 볼라드 + 콜라이더 반폭 0.13
  const lampMaxX = (wx - 0.6) + 0.045;  // 가로등 기둥(폭 0.09)
  const plantMaxX = (wx + 0.7) + 0.42;  // 화분 콜라이더 반폭 0.42 (x = wx - sx*0.7)
  for (const [name, x] of [['보도', walkMaxX], ['경계석', curbMaxX], ['볼라드', bolMaxX], ['가로등', lampMaxX], ['화분', plantMaxX]]) {
    assert.ok(x < -26.0, `${name} 최대 x ${x.toFixed(2)} < -26.0 (스트립 x1 -25.45 바깥)`);
  }
  // 스트립 내부 영역(PR #65 x -25.25~-17.85 · z -20.05~17.80)과 어떤 서쪽 보도 소품도 겹치지 않는다
  const STRIP_IN = { x1: S.inner.x1, x2: S.inner.x2, z1: S.inner.z1, z2: S.inner.z2 };
  assert.equal(S.x1, -25.45);
  for (const x1 of [wx - 1.5, inner - 0.11, bolX - 0.13, wx - 0.7 - 0.42, wx - 0.6 - 0.045]) {
    assert.ok(x1 > STRIP_IN.x2 || (x1 + 0.01) < STRIP_IN.x1, `소품 x ${x1} 스트립 내부 아님`);
  }
  // 보도·가로등·화분은 스트립 서벽을 따라 남→북(z -16.1~13.9) 배치 — 남쪽 배경 상가(z≥16 · x≤-26)와 겹치지 않는다
  assert.ok(block.includes('new THREE.PlaneGeometry(3.0, 30.0)'), '보도 길이 30m');
  assert.ok(block.includes('walk.position.set(wx, 0.03, -1.1);'), '보도 중심 z -1.1');
  assert.ok(block.includes('addBox(scene, 0.22, 0.16, 30.0, M.steel, inner, 0.08, -1.1, { receive: true });'), '연석 길이·중심');
  assert.ok(block.includes('const lz = -14.6 + i * 7.5;'), '가로등·화분 z 간격');
  // 옛 관통 좌표(-20.8 / -19.3 / -19.55 · PR62 -24.2 / -22.7 / -22.95)가 서쪽 보도 상수로 남아 있지 않다
  assert.doesNotMatch(block, /sx < 0 \? -(19\.3|19\.55|20\.8|20\.1|22\.7|22\.95|24\.2)\b/);
});

test('A2. 서벽 포스터(z 10.6)가 서비스 개구부(svc-w1 z 6.95~8.05 등) 정면에서 벗어남 · 서벽 필라스터/조인트 문 회피', () => {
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
  // PR #65 서벽 개구부 5곳(−13.40~−12.41 · −6.55~−5.45 · 0.20~1.30 · 6.95~8.05 · 15.40~16.50)만큼 웨인스코트가 정확히 그 z 구간만 비운다
  const dg = recTrim.boxes.filter((b) => b.mat === 'deepGreen' && b.x > -17.52 && b.x < -17.4).map((b) => [+b.min[2].toFixed(2), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(dg, [[-20.25, -13.4], [-12.41, -6.55], [-5.45, 0.2], [1.3, 6.95], [8.05, 15.4], [16.5, 20.25]]);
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
  // 세로 업라이트(h 2.0)도 모든 개구부 구간 밖 — PR #65: svc-w2(0.20~1.30) 안 +0.25 1개만 제외된 15개
  const ups = west.filter((b) => b.mat === 'brassDim' && Math.abs(b.h - 2.0) < 1e-9);
  assert.equal(ups.length, 15);
  for (const u of ups) for (const d of F1_WEST_DOORS) assert.ok(u.max[2] <= d.z1 || u.min[2] >= d.z2, `업라이트가 ${d.id} 문 안`);
  // 동측 몰딩은 그대로
  assert.equal(recOut.boxes.filter((b) => b.x > 0).length, 41);
});

/* ================= C. PR #65 — 서쪽 스트립 글씨/사인 0개 · 문짝/문틀 0개 ================= */
test('C1. 서쪽 스트립 빌더 — signPlane 호출 0(외부 간판·관리실 벽면 사인·번호판·문 위 간판 전부 제거) · 옛 문구 잔존 0', () => {
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 0, '스트립 signPlane 호출 0개');
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 0);
  assert.doesNotMatch(shopStripSrc, /SERVICE & STAFF/);
  assert.doesNotMatch(shopStripSrc, /outSign/);
  assert.doesNotMatch(shopStripSrc, /const sgn = signPlane/);
  assert.doesNotMatch(shopStripSrc, /const num = signPlane/);
  assert.doesNotMatch(shopStripSrc, /const hs = signPlane/);
  // 라벨/서브 문자열은 데이터(layout.js)에만 남고 화면에 그리는 사인은 0개 — 스트립 코드(주석 제외)에 한국어 '창고'·'관리실' 문자열 0
  assert.doesNotMatch(stripFn, /창고/);
  assert.doesNotMatch(stripFn, /관리실·|확장 지도|스킬 트리|SERVICE & STAFF|직원실/);
  // 창고 5칸 벽 상단 색 띠는 유지(민무늬 벽)
  assert.match(shopStripSrc, /구역 색 띠\(벽 상단\)만 유지/);
});

test('C2. 문짝·문틀 0개 — 서벽 개구부 5곳의 황동 문틀(홀 쪽 x -17.55 면·스트립 안쪽 x -17.85 면) addBox 0 · 열린 직각 개구부만 · 서벽 문틀/트림은 layout F1_WEST_DOORS 와 100% 일치', () => {
  assert.ok(shopStripSrc.includes('PR #65: 서쪽 스트립(창고 1~5 · 관리실 · 외부) 글씨/사인 0개 · 문짝/문틀 0개(민무늬 벽 · 열린 개구부만).'));
  assert.ok(shopStripSrc.includes('-17.55 + 0.03') === false, '홀 쪽 문틀 코드 0');
  assert.ok(shopStripSrc.includes('-17.85 - 0.03') === false, '안쪽 문틀 코드 0');
  assert.equal((stripFn.match(/F1_WEST_DOORS/g) || []).length, 0, '서벽 개구부 문틀 루프(for d of F1_WEST_DOORS) 0');
  assert.doesNotMatch(stripFn, /for \(const d of F1_WEST_DOORS\)/);
  // 개구부 자체(서벽 구멍·콜라이더 공백)는 layout F1_WEST_DOORS 5곳 그대로 — 각각 자기 방 안, 칸막이 안 가로지름
  assert.equal(F1_WEST_DOORS.length, 5);
  for (const d of F1_WEST_DOORS) {
    const room = S.rooms.find((r) => r.id === d.room);
    assert.ok(room && d.z1 >= room.z1 && d.z2 <= room.z2 + 0.02, `${d.id} 개구부가 ${d.room} 안`);
    for (const zd of S.dividers) assert.ok(d.z2 <= zd - S.divT / 2 + 1e-9 || d.z1 >= zd + S.divT / 2 - 1e-9, `${d.id} 가 칸막이 z=${zd} 가로지름 0`);
  }
});

/* ================= D. 창고 1~5 해금형 경계 벽 · 문틀 없는 출입구 ================= */
test('D1. 경계 벽 데이터(PR #65) — 창고 사이 4장(−13.50·−6.75·0.00·6.75) · 양옆 두 칸 해금 시 OFF · 잠김 기본 ON · 관리실 경계(z 13.50)는 고정 분리 벽+가운데 통로', () => {
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.z), [-13.50, -6.75, 0.00, 6.75]);
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.between), [
    ['warehouse-5', 'warehouse-4'], ['warehouse-4', 'warehouse-3'], ['warehouse-3', 'warehouse-2'], ['warehouse-2', 'warehouse-1'],
  ]);
  assert.equal(f1WarehouseWall('warehouse-wall-3-2').z, 0.00);
  assert.equal(f1WarehouseWall(-6.75).id, 'warehouse-wall-4-3');
  // 기본(null/[]/undefined) = 잠김 → 경계 벽 ON(false)
  assert.equal(f1WarehouseWallOpen('warehouse-wall-2-1', null), false);
  assert.equal(f1WarehouseWallOpen(6.75, []), false);
  assert.equal(f1WarehouseWallOpen(6.75, ['warehouse-1']), false, '한쪽만 해금 → 벽 유지');
  assert.equal(f1WarehouseWallOpen(6.75, ['warehouse-1', 'warehouse-2']), true, '양옆 해금 → 경계 벽 OFF');
  assert.equal(f1WarehouseWallOpen(-13.50, ['warehouse-4', 'warehouse-5']), true);
  assert.equal(f1WarehouseWallOpen(-6.75, ['warehouse-4', 'warehouse-5']), false, '창고 3 미해금 → 4|3 벽 유지');
  assert.deepEqual(f1WarehouseOpenWalls([]), []);
  assert.deepEqual(f1WarehouseOpenWalls(['warehouse-1', 'warehouse-2']), ['warehouse-wall-2-1']);
  assert.equal(f1WarehouseOpenWalls(F1_WAREHOUSE_UNLOCK.ids).length, 4);
  // 관리실↔창고 1 경계 — 해금형 토글에 속하지 않는 영구 고정 분리 벽 + 가운데 열린 통로(2.60m) + 잠금 패널(창고 1 해금 시 OFF)
  assert.equal(F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - 13.50) < 1e-9), false);
  assert.equal(F1_OFFICE_BOUNDARY.z, 13.50);
  assert.ok(Math.abs(F1_OFFICE_BOUNDARY.passage.w - 2.60) < 1e-9);
  assert.equal(f1OfficeGateOpen(null), false);
  assert.equal(f1OfficeGateOpen(['warehouse-2']), false);
  assert.equal(f1OfficeGateOpen(['warehouse-1']), true);
  assert.equal(f1OfficeGateOpen(F1_WAREHOUSE_UNLOCK.ids), true);
});

test('D2. shop_in_shop(PR #65) — 금색 내부 문틀 0 · 해금형 경계 벽 동적 그룹 4장 + 관리실 경계 고정 날개 2장·통로 패널 1장(병합 제외) · 글씨 0', () => {
  assert.ok(stripFn.includes("for (const wall of F1_WAREHOUSE_WALLS) {"));
  assert.doesNotMatch(stripFn, /cleanDividers|S\.doorX/);
  // 금색 문틀 코드 0
  assert.doesNotMatch(stripFn, /M\.brass, sx, \(dh \+ 0\.05\) \/ 2, zd/);
  assert.doesNotMatch(stripFn, /M\.brass, \(D\.x1 \+ D\.x2\) \/ 2, dh \+ 0\.035, zd/);
  // 경계 벽 그룹·관리실 통로 패널 그룹은 정적 병합 제외
  assert.ok(stripFn.includes("skipSubtree: new Set([...toggleWalls.map((w) => w.group), officeGate.group])"));
  // 해금 개폐 배선 — applyWarehouseUnlock(state): 경계 벽 4장 + 관리실↔창고 1 통로 패널
  assert.ok(stripFn.includes("for (const w of toggleWalls) {\n      const open = f1WarehouseWallOpen(w.id, next);\n      w.group.visible = !open;\n      w.collider.active = !open;\n      w.open = open;\n    }\n    const officeOpen = f1OfficeGateOpen(next);\n    officeGate.group.visible = !officeOpen;\n    officeGate.collider.active = !officeOpen;\n    officeGate.open = officeOpen;"));
  assert.ok(stripFn.includes('W.applyWarehouseUnlock(null);'));
  assert.ok(shopStripSrc.includes('W.warehouseSigns = warehouseSigns;'));
  // 관리실 경계: 양쪽 날개 벽 고정(addBox 2장 + 콜라이더 2장) · 가운데 통로 잠금 패널(동적 그룹 1장 + 콜라이더 1장)
  assert.ok(stripFn.includes("const OB = S.officeBoundary, OP = OB.passage;"));
  assert.equal((stripFn.match(/addBox\(g, OP\.x1 - I\.x1|addBox\(g, I\.x2 - OP\.x2/g) || []).length, 2, '고정 날개 벽 2장');
  assert.ok(stripFn.includes("addBox(officeGateGroup, OP.x2 - OP.x1, H, dt, wallIn, (OP.x1 + OP.x2) / 2, H / 2, OB.z);"));
  assert.ok(stripFn.includes("W.addCollider(I.x1, OP.x1, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  assert.ok(stripFn.includes("W.addCollider(OP.x2, -18.05, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  assert.ok(stripFn.includes("const officeGateCol = W.addCollider(OP.x1, OP.x2, OB.z - dt / 2, OB.z + dt / 2, { floor: 0, tag: 'service-divider' });"));
  // 스트립 글씨 0 — 사인 호출 0개 · 코드에 '창고' 텍스트 0
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 0);
  assert.doesNotMatch(shopCode, /창고/);
});

/* 실제 NavWorld — 잠김/해금 경계 벽 + 관리실 경계 고정 분리 벽/가운데 통로 */
function buildNav(unlocked = [], opts = {}) {
  const cols = [];
  const add = (x1, x2, z1, z2, tag, active = true) => cols.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), floor: 0, tag, active });
  // 셸 서벽(문 5곳 뚫림) + 나머지 외벽
  let zp = FL.z1;
  for (const d of [...F1_WEST_DOORS].sort((a, b) => a.z1 - b.z1)) { if (d.z1 - zp > 0.05) add(FL.x1 - 0.5, FL.x1 + 0.35, zp, d.z1, 'wall'); zp = d.z2; }
  if (FL.z2 - zp > 0.05) add(FL.x1 - 0.5, FL.x1 + 0.35, zp, FL.z2, 'wall');
  add(-17.55, 17.55, -20.75, -19.9, 'wall'); add(FL.x2 - 0.35, FL.x2 + 0.5, FL.z1, 6.4, 'wall'); add(FL.x2 - 0.35, FL.x2 + 0.5, 9.1, FL.z2, 'wall');
  add(-17.55, -5.94, 20.0, 20.55, 'wall'); add(5.94, 17.55, 20.0, 20.55, 'wall');
  // 서쪽 스트립(PR #65): 해금형 경계 벽 4장 + 관리실↔창고 1 고정 분리 벽(양쪽 날개 고정 · 가운데 통로는 창고 1 해금 시 열림)
  const I = S.inner, dt = S.divT, OB = S.officeBoundary, OP = OB.passage;
  add(S.x1, I.x1, I.z1, I.z2, 'service-wall'); add(I.x1, -18.05, S.z1, I.z1, 'service-wall'); add(I.x1, -18.05, I.z2, S.z2, 'service-wall');
  for (const w of F1_WAREHOUSE_WALLS) { if (!f1WarehouseWallOpen(w.id, unlocked)) add(I.x1, -18.05, w.z - dt / 2, w.z + dt / 2, 'service-divider'); }
  add(I.x1, OP.x1, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
  add(OP.x2, -18.05, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
  if (!f1OfficeGateOpen(unlocked)) add(OP.x1, OP.x2, OB.z - dt / 2, OB.z + dt / 2, 'service-divider');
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

test('D3. NavWorld(PR #65) — 잠김 기본: 경계 벽 4장 + 관리실 통로 패널이 막고 · 해금 시 경계가 통째로 열린다 · 관리실 고정 분리 벽 날개 2장은 항상 막힘', () => {
  const locked = buildNav([]);
  const OB = S.officeBoundary, OP = OB.passage;
  // 경계 벽 4장은 막힘
  for (const w of F1_WAREHOUSE_WALLS) {
    assert.equal(locked.pointFree(0, -21.55, w.z, 0.26), false, `경계 벽 z=${w.z} 막힘`);
    assert.equal(locked.lineFree(0, -21.55, w.z - 0.6, -21.55, w.z + 0.6, 0.2), false, `경계 벽 z=${w.z} 직선 통과 불가`);
  }
  // 관리실↔창고 1 경계: 양쪽 날개 벽은 잠김/전 칸 해금 모두 영구 고정 · 가운데 통로는 창고 1 잠김 동안 패널 ON
  assert.equal(locked.pointFree(0, -24.0, OB.z, 0.26), false, '서쪽 날개(잠김) 막힘');
  assert.equal(locked.pointFree(0, -19.0, OB.z, 0.26), false, '동쪽 날개(잠김) 막힘');
  assert.equal(locked.pointFree(0, -21.55, OB.z, 0.26), false, '가운데 통로 패널(창고 1 잠김) 막힘');
  assert.equal(locked.lineFree(0, -21.55, OB.z - 0.8, -21.55, OB.z + 0.8, 0.2), false, '가운데 통로 직선 통과 0');
  // 로비→관리실은 창고가 잠겨도 열림
  assert.ok(pathOk(locked, -8.6, 16.8, -21.5, 16.0), '로비→관리실');
  // 창고 1·2 만 해금 → 2|1 경계(z 6.75)만 열리고 3|2(z 0.00)는 여전히 벽 · 창고 1 해금이므로 관리실 통로 패널도 열린다
  const two = buildNav(['warehouse-1', 'warehouse-2']);
  assert.ok(two.lineFree(0, -21.55, 6.15, -21.55, 7.35, 0.2), '창고 1↔2 경계 z 6.75 열림');
  assert.ok(two.pointFree(0, -21.55, 6.75, 0.26));
  assert.equal(two.pointFree(0, -21.55, 0.00, 0.26), false, '창고 3 경계 z 0.00 막힘');
  assert.ok(two.pointFree(0, -21.55, OB.z, 0.26), '창고 1 해금 → 관리실 통로 열림');
  assert.equal(two.pointFree(0, -24.0, OB.z, 0.26), false, '서쪽 날개는 해금해도 고정');
  assert.equal(two.pointFree(0, -19.0, OB.z, 0.26), false, '동쪽 날개는 해금해도 고정');
  // 전 칸 해금 → 관리실 통로 + 창고 1~5 일직선 연결
  const all = buildNav(F1_WAREHOUSE_UNLOCK.ids);
  assert.ok(pathOk(all, -21.5, 16.0, -21.5, 10.1), '관리실→가운데 통로→창고 1');
  assert.ok(pathOk(all, -21.5, 10.1, -21.5, -16.9), '창고 1→2→3→4→5 일직선');
  for (const w of F1_WAREHOUSE_WALLS) assert.ok(all.pointFree(0, -21.55, w.z, 0.26), `전 칸 해금 경계 z=${w.z} 열림`);
  assert.equal(all.pointFree(0, -24.0, OB.z, 0.26), false, '전 칸 해금 후에도 서쪽 날개 고정');
  assert.equal(all.pointFree(0, -19.0, OB.z, 0.26), false, '전 칸 해금 후에도 동쪽 날개 고정');
  // 홀 쪽 개구부 4곳(svc-w1~w4)은 각 창고로 열림 · 창고 5 는 홀 쪽 문 없음(창고 4|5 해금 시에만 도달)
  for (const d of F1_WEST_DOORS.filter((x) => x.id.startsWith('svc-w'))) {
    const zc = (d.z1 + d.z2) / 2;
    assert.ok(pathOk(all, -16.0, zc, -21.5, zc), `${d.id} ↔ 창고`);
  }
  const onlyLocked = buildNav([]);
  assert.equal(pathOk(onlyLocked, -16.0, -12.9, -21.5, -16.9), false, '잠김 기본: 홀→창고 4→창고 5 도달 0');
  const wh45 = buildNav(['warehouse-4', 'warehouse-5']);
  assert.ok(pathOk(wh45, -16.0, -12.9, -21.5, -16.9), '창고 4+5 해금: 홀→창고 4→창고 5');
  const wh45g = buildNav(['warehouse-4', 'warehouse-5'], { warehouseGate: f1WarehouseGateFn(['warehouse-4', 'warehouse-5']) });
  assert.equal(pathOk(wh45g, -21.5, 16.0, -21.5, 10.1), false, '창고 4+5 만 해금: 관리실→창고 1 통로 패널 막힘(게이트 포함)');
  assert.ok(pathOk(wh45g, -8.6, 16.8, -21.5, 16.0), '관리실은 언제나 로비에서 열림');
  // 게이트 훅(f1WarehouseGateFn)과 함께 쓰면 잠긴 칸 내부 통행까지 차단
  const gated = buildNav([], { warehouseGate: f1WarehouseGateFn([]) });
  assert.equal(pathOk(gated, -16.0, 7.5, -21.5, 7.5), false, '잠긴 창고 1 문 앞 차단');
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
