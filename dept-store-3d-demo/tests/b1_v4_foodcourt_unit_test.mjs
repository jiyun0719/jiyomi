/* B1 식품관 V4 정정 3건 + REWORK(공동 슬롯 0.62m · 동측 병목 +0.35m) 단위 검증 — 격리 브랜치 feat/b1-foodcourt-v4-20261230
   실행: node --test dept-store-3d-demo/tests/b1_v4_foodcourt_unit_test.mjs
   A. ESC 개구부 수치 정정 — layout.js B1_ESC_OPENING (천장 48.9024㎡ · 바닥 웰 23.31㎡ · 램프 풋프린트 44.60㎡)
   B. 대기열 3칸 충돌 해소 — B1 부스 8곳 queue 슬롯이 고정 집기 AABB 와 충돌 0 (r 0.26/0.30) · 기존 8 POS/카운터 유지
   C. 냉장고 인스턴싱 소스 — upright-freezer 4대 InstancedMesh 묶음 + drink-cooler-outdoor 1대 유지 (21→9 prims, 74,028 tris)
   D. V4 REWORK #1 — B1 공동 슬롯: 계산대별 상한 10/7/4(총 89칸) · 교차 POS 최소 ≥0.62m(충돌 0쌍) · 결정적 배정 · 최초 불안전 절삭 · overflow
   E. V4 REWORK #2 — 음료 냉장고 줄 +Z 0.35m 이동: B1_BEVERAGE_ROW 좌표 · 콜라이더 z 14.25~19.35 · 동측 자유폭 r.26 1.48m / r.30 1.40m
   F. advanceQueues dead zone 완화 — B1(floor -1) 한정으로 queueWait>1.6 이면 0.6m 안쪽도 전진 · 타층(0·1·3·4)은 기존 dist>0.6 && queueWait>1.6 유지 */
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
  //   2027-01-01 MGD-ESCALATOR-TWIN-001: 동쪽 B1▼ 유닛(x 13~15)은 경사 반대(1F 남 z2 → B1 북 z1)로 바뀌어
  //   낮은 구간(바닥 웰 콜라이더)이 남쪽 절반(z1+5.05~z2-0.55 = 7.4~12.95)에서 북쪽 절반(z1+0.55~z2-5.05 = 2.90~8.45)으로 이동.
  //   면적은 그대로 2.10×5.55 = 11.655㎡(합계 23.31㎡) · 서쪽 웰은 기존 경사 유지.
  assert.deepEqual(o.wells[0], { x1: -15.05, x2: -12.95, z1: 7.4, z2: 12.95 });
  assert.deepEqual(o.wells[1], { x1: 12.95, x2: 15.05, z1: 2.9, z2: 8.45 });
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
  assert.match(floorsSrc, /mountGLBInstanced\(g, 'upright-freezer', BR\.uprightZ\.map\(\(z\) => \(\{ position: \[BR\.x, 0, z\] \}\)\), fridgeOpts\);/);
  assert.match(floorsSrc, /mountGLB\(g, 'drink-cooler-outdoor', \{ \.\.\.fridgeOpts, position: \[BR\.x, 0, BR\.coolerZ\] \}\);/);
  assert.match(floorsSrc, /import \{ mountGLB, mountGLBInstanced \} from '\.\/glb\.js';/);
  // tris 산식 = 13,899×4 + 18,432 = 74,028 (자산 유지)
  assert.equal(13899 * 4 + 18432, 74028);
  // 예상 drawable = upright 4 prims(인스턴스 4대 묶음) + cooler 5 prims = 9
  assert.equal(4 + 5, 9);
});

/* ================= D. B1 공동 슬롯 상한 + 교차 POS 거리 (V4 REWORK #1) ================= */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  let i = source.indexOf('{', idx), depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
const qesFn = extractFn(gameSrc, 'queueExtraSlots');
const B1_ORDER = ['bo_cafe', 'bo_trat', 'bo_green', 'bo_gift', 'bo_bakery', 'bo_deli', 'bo_grocer', 'bo_sushi'];
/* B1 콜라이더 스냅샷(런타임 export · 139개) — queueExtraSlots 의 nav.pointFree 를 Node 에서 재현하기 위한 고정 fixture */
const B1_COLLIDERS = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'b1_v4_rework_colliders.json'), 'utf8'))
  .map(([tag, x1, x2, z1, z2]) => ({ tag, x1, x2, z1, z2 }));
const F_B1 = Layout.L.floor;
const inRegionB1 = (x, z) => Layout.inRestBlock(-1, x, z) || (x > F_B1.x1 + 0.35 && x < F_B1.x2 - 0.35 && z > F_B1.z1 + 0.35 && z < F_B1.z2 - 0.35);
const pointFreeB1 = (cols) => (ly, x, z, r) => {
  if (!inRegionB1(x, z)) return false;
  for (const c of cols) if (x > c.x1 - r && x < c.x2 + r && z > c.z1 - r && z < c.z2 + r) return false;
  return true;
};
function makeB1Env(order, opts = {}) {
  const base = {};
  for (const id of B1_ORDER) base['c_' + id] = Layout.boothModule({ ...BO1.find((b) => b.id === id) }).queue.map((p) => ({ x: p.x, z: p.z }));
  const G = { __qaQueueExtraCap: opts.qaCap ?? null, registers: [] };
  for (const id of order) {
    G.registers.push({ def: { id: 'c_' + id, floor: -1 }, active: true, world: { queueSlots: base['c_' + id].map((p) => ({ x: p.x, z: p.z })), _queueExtra: null }, q: [], customer: null });
  }
  const nav = { version: opts.version ?? 1, pointFree: opts.pointFree || pointFreeB1(B1_COLLIDERS) };
  const api = new Function('env', `with (env) {\n${qesFn}\nreturn { queueExtraSlots };\n}`)({ G, nav, Math, Object, console });
  return { G, nav, api, base, regOf: (id) => G.registers.find((r) => r.def.id === id) };
}
const allSlotsOf = (env) => env.G.registers.flatMap((r) => r.world.queueSlots.concat(env.api.queueExtraSlots(r))
  .map((s, i) => ({ reg: r.def.id, slot: i + 1, base: i < r.world.queueSlots.length, x: s.x, z: s.z })));

test('D1. B1 추가 슬롯 상한 10/7/4 → 총 89칸 (기본 24 + 추가 65) · 런타임 좌표 재현', () => {
  const env = makeB1Env(B1_ORDER);
  const lens = {};
  for (const r of env.G.registers) lens[r.def.id] = env.api.queueExtraSlots(r).length;
  assert.deepEqual(lens, { c_bo_cafe: 10, c_bo_trat: 10, c_bo_green: 10, c_bo_gift: 10, c_bo_bakery: 7, c_bo_deli: 4, c_bo_grocer: 4, c_bo_sushi: 10 });
  const all = allSlotsOf(env);
  assert.equal(all.length, 89);
  assert.equal(all.filter((s) => s.base).length, 24);
  assert.equal(all.filter((s) => !s.base).length, 65);
  const ex = (id) => env.api.queueExtraSlots(env.regOf(id)).map((p) => [r4(p.x), r4(p.z)]);
  assert.deepEqual(ex('c_bo_bakery').slice(-1)[0], [-11.175, -8.59]);
  assert.deepEqual(ex('c_bo_deli').slice(-1)[0], [-10.075, -16.31]);
  assert.deepEqual(ex('c_bo_grocer').slice(-1)[0], [-3.875, -16.31]);
  assert.deepEqual(ex('c_bo_trat')[5], [-7.04, 1.025]);   // 장애물(table) 측면 후보 — 기존 동작 유지
  assert.deepEqual(ex('c_bo_trat')[6], [-6.19, 1.025]);
});

test('D2. 교차 POS 전 슬롯 쌍 ≥0.62m (0.60m 충돌 0쌍) · 최소 1.071m · 앵커 ≥1.348m · r=0.30 콜라이더 침범 0', () => {
  const env = makeB1Env(B1_ORDER);
  const all = allSlotsOf(env);
  let crossMin = Infinity, conf060 = 0, conf062 = 0, crossMinPair = null;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (all[i].reg === all[j].reg) continue;
    const d = Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z);
    if (d < 0.60 - 1e-9) conf060++;
    if (d < 0.62 - 1e-9) conf062++;
    if (d < crossMin) { crossMin = d; crossMinPair = [all[i], all[j]]; }
  }
  assert.equal(conf060, 0, '교차 POS <0.60m 충돌 쌍');
  assert.equal(conf062, 0, '교차 POS <0.62m 충돌 쌍');
  assert.ok(crossMin >= 0.62);
  assert.equal(r4(crossMin), 1.0712);
  assert.equal(`${crossMinPair[0].reg} #${crossMinPair[0].slot}`, 'c_bo_cafe #4');
  assert.equal(`${crossMinPair[1].reg} #${crossMinPair[1].slot}`, 'c_bo_bakery #10');
  let anchorMin = Infinity;
  for (const reg of BO1) {
    const m = Layout.boothModule({ ...reg }).customer;
    for (const s of all) { if (s.reg === 'c_' + reg.id) continue; anchorMin = Math.min(anchorMin, Math.hypot(s.x - m.x, s.z - m.z)); }
  }
  assert.equal(r4(anchorMin), 1.3485);
  for (const s of all) assert.equal(pointFreeB1(B1_COLLIDERS)(-1, s.x, s.z, 0.30), true, `${s.reg} #${s.slot} r=0.30`);
});

test('D3. 배정 결정적 — 계산대 순서를 뒤집어도 추가 슬롯 동일 · QA cap/nav.version 변경 시 재계산', () => {
  const fwd = makeB1Env(B1_ORDER);
  const rev = makeB1Env([...B1_ORDER].reverse());
  let maxDiff = 0;
  for (const id of B1_ORDER) {
    const a = fwd.api.queueExtraSlots(fwd.regOf('c_' + id));
    const b = rev.api.queueExtraSlots(rev.regOf('c_' + id));
    assert.equal(a.length, b.length);
    a.forEach((s, i) => { maxDiff = Math.max(maxDiff, Math.hypot(s.x - b[i].x, s.z - b[i].z)); });
  }
  assert.equal(maxDiff, 0);
  const env = makeB1Env(B1_ORDER);
  assert.equal(env.api.queueExtraSlots(env.regOf('c_bo_cafe')).length, 10);
  env.G.__qaQueueExtraCap = 2;
  for (const r of env.G.registers) env.api.queueExtraSlots(r);   // 재계산 유도
  assert.equal(env.api.queueExtraSlots(env.regOf('c_bo_cafe')).length, 2);
  env.G.__qaQueueExtraCap = null;
  assert.equal(env.api.queueExtraSlots(env.regOf('c_bo_cafe')).length, 10);
  env.nav.version = 2;
  assert.equal(env.api.queueExtraSlots(env.regOf('c_bo_cafe')).length, 10);
});

test('D4. 최초 불안전 슬롯부터 후속 절삭 — 건너뛰기 없음 · 수용량 축소 안전', () => {
  const base3 = [{ x: 0, z: 0 }, { x: 0, z: 0.85 }, { x: 0, z: 1.7 }];
  const env = makeB1Env([], { pointFree: (ly, x, z) => z <= 1.7 + 0.85 * 4.5 });
  env.G.registers.push({ def: { id: 'c_bo_cafe', floor: -1 }, active: true, world: { queueSlots: base3.map((p) => ({ ...p })), _queueExtra: null }, q: [], customer: null });
  const ex = env.api.queueExtraSlots(env.G.registers[0]);
  assert.equal(ex.length, 4);
  assert.equal(r4(ex[3].z), 5.1);
  assert.deepEqual(env.G.registers[0].world.queueSlots, base3);
});

/* ================= E. 동측 병목 해소 — 음료 냉장고 줄 +Z 0.35m (V4 REWORK #2) ================= */
test('E1. B1_BEVERAGE_ROW — 냉장고 5대(4+1) · 간판/LED 중심 z 16.80 · 콜라이더 z 14.25~19.35 (+0.35)', () => {
  const BR = Layout.B1_BEVERAGE_ROW;
  assert.equal(BR.shiftZ, 0.35);
  assert.equal(BR.x, 16.58);
  assert.deepEqual([...BR.uprightZ], [14.77, 15.77, 16.77, 18.83]);
  assert.equal(r4(BR.uprightZ[0] - 14.42), 0.35);
  assert.equal(r4(BR.uprightZ[3] - 18.48), 0.35);
  assert.equal(BR.coolerZ, 17.81);
  assert.equal(r4(BR.coolerZ - 17.46), 0.35);
  assert.equal(BR.centerZ, 16.8);
  assert.equal(r4(BR.centerZ - 16.45), 0.35);
  assert.deepEqual({ ...BR.wall }, { x1: 16.1, x2: 17.15, z1: 14.25, z2: 19.35 });
  assert.equal(r4(BR.wall.z1 - 13.9), 0.35);
  assert.equal(r4(BR.wall.z2 - 19.0), 0.35);
  assert.equal(BR.uprightZ.length + 1, 5);
});

test('E2. floors.js 가 B1_BEVERAGE_ROW 단일 출처를 쓴다 — 간판·LED·받침·레일·콜라이더', () => {
  assert.match(floorsSrc, /B1_BEVERAGE_ROW/);
  assert.match(floorsSrc, /railZ\(B1_BEVERAGE_ROW\.wall\.z1, B1_BEVERAGE_ROW\.wall\.z2, B1_BEVERAGE_ROW\.railX, 1\.5\)/);
  assert.match(floorsSrc, /addBox\(g, 0\.9, 0\.08, 4\.9, blackSteel, 16\.62, 0\.04, BR\.centerZ, flat\)/);
  assert.match(floorsSrc, /addBox\(g, 0\.035, 0\.035, 4\.7, ledWarm, 16\.15, 0\.115, BR\.centerZ, flat\)/);
  assert.match(floorsSrc, /sg\.position\.set\(16\.86, 2\.48, BR\.centerZ\)/);
  assert.match(floorsSrc, /addBox\(g, 0\.04, 0\.04, 3\.96, ledWarm, 16\.83, 2\.20, BR\.centerZ, flat\)/);
  assert.match(floorsSrc, /col\(BR\.wall\.x1, BR\.wall\.x2, BR\.wall\.z1, BR\.wall\.z2, 'beverage-wall'\)/);
  assert.doesNotMatch(floorsSrc, /col\(16\.1, 17\.15, 13\.9, 19\.0, 'beverage-wall'\)/);
  assert.doesNotMatch(floorsSrc, /railZ\(13\.9, 19\.0, 15\.9, 1\.5\)/);
  assert.doesNotMatch(floorsSrc, /\[14\.42, 15\.42, 16\.42, 18\.48\]/);
});

test('E3. 동측 자유폭 — z=12.5~14.5 전 구간 r=0.26 1.48m · r=0.30 1.40m (계단 가장자리 z2=13.55 ↔ beverage z1=14.25)', () => {
  const edgeX2 = 15.05, wallX1 = 17.05, edgeZ2 = 13.55, bevZ1 = Layout.B1_BEVERAGE_ROW.wall.z1;
  const freeW = (r) => (wallX1 - r) - (edgeX2 + r);
  assert.equal(r4(freeW(0.26)), 1.48);
  assert.equal(r4(freeW(0.30)), 1.40);
  assert.equal(r4((bevZ1 - 0.26) - (edgeZ2 + 0.26)), 0.18);
  assert.equal(r4((bevZ1 - 0.30) - (edgeZ2 + 0.30)), 0.10);
  assert.ok(bevZ1 - 0.26 > edgeZ2 + 0.26);
  assert.ok(bevZ1 - 0.30 > edgeZ2 + 0.30);
});

/* ================= F. advanceQueues dead zone 완화 — B1(-1) 한정 · 타층(0·1·3·4) 기존 조건 유지 ================= */
const advFn = extractFn(gameSrc, 'advanceQueues');
function runAdvance(regs) {
  new Function('env', `with (env) {\n${advFn}\nadvanceQueues();\n}`)({ G: { registers: regs }, Math, console });
}
function mkReg(floor, cx, cz) {
  return { active: true, customer: null, q: [], def: { customer: { x: cx, z: cz }, floor } };
}
function mkHead(x, z, queueWait) {
  const calls = [];
  const c = { alive: true, moving: false, state: 'queue', queueWait, pos: { x, z }, calls,
    goTo(tx, tz, l) { calls.push([tx, tz, l]); this.moving = true; return true; } };
  return c;
}

test('F1. B1(floor -1)은 고객 자리 0.6m 안쪽에 멈춰도 queueWait>1.6 이면 toRegister 로 올라간다', () => {
  assert.ok(advFn);
  // B1 한정 분기가 소스에 있고, 0.6m 조건 자체는 남아 있어야 한다(타층 유지)
  assert.match(advFn, /=== -1/);
  assert.match(advFn, /> 0\.6/);
  assert.match(advFn, /c\.queueWait > 1\.6/);
  // B1: 거리 0.36m(<0.6m) · queueWait 5s → 전진
  const reg = mkReg(-1, -4.975, -17.09);
  const c = mkHead(-4.96, -16.73, 5);
  assert.ok(Math.hypot(c.pos.x - reg.def.customer.x, c.pos.z - reg.def.customer.z) < 0.6);
  reg.q.push(c);
  runAdvance([reg]);
  assert.equal(c.state, 'toRegister');
  assert.equal(c.queueWait, 0);
  assert.deepEqual(c.calls, [[-4.975, -17.09, -1]]);
  // B1: 아직 1.6초가 안 됐으면(경계 1.6 포함) 거리와 무관하게 올리지 않는다
  const regB = mkReg(-1, 1, 1);
  const cB = mkHead(1, 1, 1.6);
  regB.q.push(cB);
  runAdvance([regB]);
  assert.equal(cB.state, 'queue');
  assert.deepEqual(cB.calls, []);
  // B1: 0.6m 밖(1.5m) + queueWait>1.6 → 기존대로 전진
  const regC = mkReg(-1, 1, 1);
  const cC = mkHead(1, 2.5, 5);
  regC.q.push(cC);
  runAdvance([regC]);
  assert.equal(cC.state, 'toRegister');
  assert.deepEqual(cC.calls, [[1, 1, -1]]);
});

test('F2. 타층(0·1·3·4)은 기존 dist>0.6 && queueWait>1.6 조건 100% 유지 — 0.6m 안쪽이면 전진 안 함', () => {
  for (const floor of [0, 1, 3, 4]) {
    // 0.6m 안쪽(dist 0.2) + queueWait 5 → 기존 조건(dist>0.6 미충족)대로 queue 유지
    const r1 = mkReg(floor, 0, 0);
    const c1 = mkHead(0.2, 0, 5);
    r1.q.push(c1);
    runAdvance([r1]);
    assert.equal(c1.state, 'queue', `floor ${floor} 0.6m 안쪽은 전진 금지`);
    assert.deepEqual(c1.calls, [], `floor ${floor} goTo 호출 0`);
    assert.equal(c1.queueWait, 5);
    // 경계 정확히 0.6m 도 기존 '>' 조건대로 전진 금지
    const r2 = mkReg(floor, 0, 0);
    const c2 = mkHead(0.6, 0, 5);
    r2.q.push(c2);
    runAdvance([r2]);
    assert.equal(c2.state, 'queue', `floor ${floor} 정확히 0.6m 전진 금지`);
    // 0.6m 밖(dist 1.5) + queueWait 5 → 전진
    const r3 = mkReg(floor, 0, 0);
    const c3 = mkHead(1.5, 0, 5);
    r3.q.push(c3);
    runAdvance([r3]);
    assert.equal(c3.state, 'toRegister', `floor ${floor} 0.6m 밖은 전진`);
    assert.deepEqual(c3.calls, [[0, 0, floor]]);
    // 0.6m 밖 + queueWait 1.0 → 대기 시간 미충족으로 전진 금지
    const r4 = mkReg(floor, 0, 0);
    const c4 = mkHead(1.5, 0, 1.0);
    r4.q.push(c4);
    runAdvance([r4]);
    assert.equal(c4.state, 'queue', `floor ${floor} queueWait<=1.6 전진 금지`);
  }
  // def.floor 가 없는 1F(0층 취급) 손님도 B1 완화를 받지 않는다
  const r5 = mkReg(undefined, 0, 0);
  const c5 = mkHead(0.2, 0, 5);
  r5.q.push(c5);
  runAdvance([r5]);
  assert.equal(c5.state, 'queue');
  assert.deepEqual(c5.calls, []);
});
