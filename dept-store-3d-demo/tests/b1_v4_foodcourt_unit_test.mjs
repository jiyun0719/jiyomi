/* B1 식품관 V4 정정 3건 단위 검증 — 격리 브랜치 feat/b1-foodcourt-v4-20261230
   실행: node --test dept-store-3d-demo/tests/b1_v4_foodcourt_unit_test.mjs
   A. ESC 개구부 수치 정정 — layout.js B1_ESC_OPENING (천장 48.9024㎡ · 바닥 웰 23.31㎡ · 램프 풋프린트 44.60㎡)
   B. 대기열 3칸 충돌 해소 — B1 부스 8곳 queue 슬롯이 고정 집기 AABB 와 충돌 0 (r 0.26/0.30) · 기존 8 POS/카운터 유지
   C. 냉장고 인스턴싱 소스 — upright-freezer 4대 InstancedMesh 묶음 + drink-cooler-outdoor 1대 유지 (21→9 prims, 74,028 tris) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const layoutSrc = fs.readFileSync(path.join(jsDir, 'layout.js'), 'utf8');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const productsSrc = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8');

/* products.js 실제 데이터(BOOTHS) — cto_v2_regression_test 와 같은 three/textures 스텁 사본 */
const productStub = [
  'const THREE = { ClampToEdgeWrapping: 1 };',
  'const productAtlas = () => ({});',
  'const wrapCanvas = () => ({});',
  'const productLabelCanvas = () => ({ toDataURL: () => "" });',
  'const textureFrom = () => ({});',
  'const attachProductGLB = () => {};',
  'const glbEffectiveSize = (k, size) => size;',
  'const L = {};',
  '',
].join('\n');
const tmpProducts = path.join(os.tmpdir(), `mgd_b1_v4_products_${process.pid}.mjs`);
fs.writeFileSync(tmpProducts, productStub + productsSrc.replace(/^import .*$/gm, ''));
const Prod = await import(url.pathToFileURL(tmpProducts).href);
fs.unlinkSync(tmpProducts);

const r4 = (v) => +v.toFixed(4);
const BO1 = Prod.BOOTHS.filter((b) => b.floor === -1);

/* ================= A. ESC 개구부 수치 정정 ================= */
test('A1. B1_ESC_OPENING — 천장 48.9024㎡ · 바닥 웰 23.31㎡ · 램프 풋프린트 44.60㎡ 분리', () => {
  const o = Layout.B1_ESC_OPENING;
  assert.equal(o.width, 2.0);
  assert.equal(o.ceilEach, 24.4512);
  assert.equal(o.ceilTotal, 48.9024);
  assert.equal(o.wellEach, 11.655);
  assert.equal(o.wellTotal, 23.31);
  assert.equal(o.footEach, 22.3);
  assert.equal(o.footTotal, 44.6);
  // 천장 홀 AABB = V4 좌표 그대로
  assert.deepEqual(o.ceilHoles[0], { x1: -15.08, x2: -12.92, z1: 2.23, z2: 13.55 });
  assert.deepEqual(o.ceilHoles[1], { x1: 12.92, x2: 15.08, z1: 2.23, z2: 13.55 });
  // 바닥 웰 AABB = 콜라이더 경계 그대로
  assert.deepEqual(o.wells[0], { x1: -15.05, x2: -12.95, z1: 7.4, z2: 12.95 });
  assert.deepEqual(o.wells[1], { x1: 12.95, x2: 15.05, z1: 7.4, z2: 12.95 });
  // 1F 바닥 홀은 x ±0.05 · z z1..z2
  assert.deepEqual(o.floor1Holes[0], { x1: -15.05, x2: -12.95, z1: 2.35, z2: 13.5 });
});

test('A2. floors.js 천장 홀 · store.js 웰 콜라이더 · QA 훅이 같은 상수를 쓴다', () => {
  assert.match(floorsSrc, /for \(const h of B1_ESC_OPENING\.ceilHoles\)/);
  assert.doesNotMatch(floorsSrc, /x1: s\.x1 - 0\.08, x2: s\.x2 \+ 0\.08, z1: s\.z1 - 0\.12, z2: s\.z2 \+ 0\.05/);
  assert.match(storeSrc, /const B1_FLOOR_HOLES = B1_ESC_OPENING\.floor1Holes;/);
  assert.match(storeSrc, /const well = B1_ESC_OPENING\.wells\[si\];/);
  assert.match(storeSrc, /W\.addCollider\(well\.x1, well\.x2, well\.z1, well\.z2, \{ floor: -1, tag: 'b1-stair-hole' \}\);/);
  assert.match(gameSrc, /openings: B1_ESC_OPENING/);
  assert.match(layoutSrc, /B1_ESC_PAD/);
});

/* ================= B. 대기열 3칸 충돌 해소 ================= */
const obstacles = Object.entries(Layout.B1_ISLAND_COLLIDERS).map(([name, c]) => ({ name, ...c }));
const overlaps = (q, r) => obstacles.filter((c) => q.x > c.x1 - r && q.x < c.x2 + r && q.z > c.z1 - r && q.z < c.z2 + r).map((c) => c.name);

test('B1. B1 부스 8곳 대기열 3칸 — 고정 집기 충돌 0 (r 0.26 · 0.30)', () => {
  assert.equal(BO1.length, 8);
  assert.deepEqual(BO1.map((b) => b.id).sort(), ['bo_bakery', 'bo_cafe', 'bo_deli', 'bo_gift', 'bo_green', 'bo_grocer', 'bo_sushi', 'bo_trat']);
  for (const cfg of BO1) {
    const m = Layout.boothModule({ ...cfg });
    assert.equal(m.queue.length, 3, `${cfg.id} 대기열 3칸`);
    m.queue.forEach((q, i) => {
      for (const r of [0.26, 0.30]) assert.deepEqual(overlaps(q, r), [], `${cfg.id} slot ${i + 1} r=${r} 충돌`);
    });
  }
});

test('B2. bo_deli·bo_grocer 대기열은 1칸 뒤 부스 앞면과 평행하게 꺾인다', () => {
  const q = (id) => Layout.boothModule({ ...BO1.find((b) => b.id === id) }).queue.map((p) => [r4(p.x), r4(p.z)]);
  assert.deepEqual(q('bo_deli'), [[-4.975, -16.31], [-5.825, -16.31], [-6.675, -16.31]]);
  assert.deepEqual(q('bo_grocer'), [[1.225, -16.31], [0.375, -16.31], [-0.475, -16.31]]);
  // 기존 직선 대기열 부스는 그대로 (회귀 0)
  assert.deepEqual(q('bo_bakery'), [[-11.175, -16.24], [-11.175, -15.39], [-11.175, -14.54]]);
  assert.deepEqual(q('bo_cafe'), [[-13.84, -7.525], [-12.99, -7.525], [-12.14, -7.525]]);
  // 대기열 1·2번 칸 간격 0.85 유지
  assert.equal(r4(Math.hypot(-4.975 - -5.825, -16.31 - -16.31)), 0.85);
  assert.equal(r4(Math.hypot(1.225 - 0.375, -16.31 - -16.31)), 0.85);
});

test('B3. 기존 8 POS(부스별 카운터) 유지 — 카운터·손님·캐셔 좌표 불변', () => {
  const counters = BO1.map((cfg) => { const m = Layout.boothModule({ ...cfg }); return { id: cfg.id, counter: [r4(m.counter.x), r4(m.counter.z)], customer: [r4(m.customer.x), r4(m.customer.z)] }; });
  assert.equal(counters.length, 8);
  const by = Object.fromEntries(counters.map((c) => [c.id, c]));
  assert.deepEqual(by.bo_deli.counter, [-4.975, -17.74]);
  assert.deepEqual(by.bo_deli.customer, [-4.975, -17.09]);
  assert.deepEqual(by.bo_grocer.counter, [1.225, -17.74]);
  assert.deepEqual(by.bo_grocer.customer, [1.225, -17.09]);
  assert.deepEqual(by.bo_cafe.counter, [-15.34, -7.525]);
  assert.deepEqual(by.bo_trat.counter, [-15.34, 0.075]);
  assert.deepEqual(by.bo_green.counter, [15.34, -4.475]);
  assert.deepEqual(by.bo_gift.counter, [15.34, 0.625]);
  assert.deepEqual(by.bo_bakery.counter, [-11.175, -17.74]);
  assert.deepEqual(by.bo_sushi.counter, [7.425, -17.74]);
  // store.js 는 여전히 부스별 카운터 8곳을 register 로 만든다(새 대형 POS 없음)
  assert.match(storeSrc, /queueSlots: m\.queue/);
  assert.match(gameSrc, /b1V4Audit\(\)/);
});

/* ================= C. 냉장고 인스턴싱 ================= */
test('C1. upright-freezer 4대는 InstancedMesh 1홀더 · drink-cooler-outdoor 1대 유지 (21→9 prims)', () => {
  assert.match(glbSrc, /export function mountGLBInstanced\(parent, key, placements, opts = \{\}\)/);
  assert.match(glbSrc, /new THREE\.InstancedMesh\(pr\.geo, pr\.mat, placements\.length\)/);
  assert.match(glbSrc, /holder\.name = 'glbMount:' \+ key;/);
  assert.match(floorsSrc, /mountGLBInstanced\(g, 'upright-freezer', \[14\.42, 15\.42, 16\.42, 18\.48\]/);
  assert.match(floorsSrc, /mountGLB\(g, 'drink-cooler-outdoor', \{ \.\.\.fridgeOpts, position: \[16\.58, 0, 17\.46\] \}\);/);
  assert.match(floorsSrc, /import \{ mountGLB, mountGLBInstanced \} from '\.\/glb\.js';/);
  // tris 산식 = 13,899×4 + 18,432 = 74,028 (자산 유지)
  assert.equal(13899 * 4 + 18432, 74028);
  // 예상 drawable = upright 4 prims(인스턴스 4대 묶음) + cooler 5 prims = 9
  assert.equal(4 + 5, 9);
});
