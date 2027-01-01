/* MGD-ESCALATOR-TWIN-001 (2027-01-01) 단위·회귀 검증 — 쌍둥이 럭셔리 유리 에스컬레이터(구현 격리 브랜치 feat/escalator-twin-luxury-20270101)
   실행: node --test dept-store-3d-demo/tests/escalator_twin_unit_test.mjs

   A. 배치·방향: 1F 동측 쌍둥이 [B1▼ x 13~15] [2F▲ x 15.2~17.2] · 서쪽 x -15~-13 = [2F▼ + B1▲]
      · STAIRS(1F↔2F): 서=2F→1F▼ isUp=false top z1 / 동=1F→2F▲ isUp=true top z1 (x 15.2~17.2)
      · B1_STAIRS(1F↔B1): 서=B1→1F▲ isUp=true top z1(기존 경사) / 동=1F→B1▼ isUp=false top z2(경사 반대)
      · b1RampY(z, x): 서(x<0) z1=0→z2=-4 · 동(x≥0) z2=0→z1=-4
      · 새 바닥·천장 구멍 0(B1_HOLES/floor1Holes 범위 유지) · B1 화장실 벽(x 16.66~) 침범 0
   B. pathfind 4방향 실제 콜라이더(런타임 덤프 fixture)로 연결 · 램프 레이어(2·7) 경유
   C. 2F 잠금(floor2-gate 활성) 시 1F→2F 경로 0 · 1F→B1 경로 유지(게이트는 램프만 막는다)
   D. 콜라이더 단일 출처: 동쪽 2F▲ 1F 몸체(escalator-ramp) · 동쪽 B1 웰 콜라이더 경사 반영(z 2.9~8.45)
   E. 간판 8개 방향별 정확 표기(승차구 ▲ UP/TO 2F · ▼ DOWN/TO B1 · ▼ DOWN/TO 1F · ▲ UP/TO 1F + 하차구 EXIT · 출구) · 빈 베이지 헤더 제거 · GLB 제외 · 강제 덮어쓰기 제거
   F. B1 계산대 8곳 기본 대기열 24칸 — 실제 콜라이더(r 0.26/0.30) 충돌 0 · 로비 화분 plant1 이 새 동쪽 램프 밖 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const layoutSrc = fs.readFileSync(path.join(jsDir, 'layout.js'), 'utf8');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const pathSrc = fs.readFileSync(path.join(jsDir, 'pathfind.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const productsSrc = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8');
const fx = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'escalator_twin_colliders.json'), 'utf8'));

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
const tmpProducts = path.join(os.tmpdir(), `mgd_esc_twin_products_${process.pid}.mjs`);
fs.writeFileSync(tmpProducts, productStub + productsSrc.replace(/^import .*$/gm, ''));
const Prod = await import(url.pathToFileURL(tmpProducts).href);
fs.unlinkSync(tmpProducts);
const BO1 = Prod.BOOTHS.filter((b) => b.floor === -1);
const r3 = (v) => +v.toFixed(3);
const r4 = (v) => +v.toFixed(4);

const fixtureCols = () => fx.colliders.map(([tag, f, x1, x2, z1, z2]) => ({ tag, floor: f, x1, x2, z1, z2, active: true }));
function buildNav(extra = []) {
  const nav = new PF.NavWorld({ ...fx.navBounds }, fx.cell);
  nav.rebuild(fixtureCols().concat(extra));
  return nav;
}
function gateCols() {
  const out = [];
  for (const S of Layout.STAIRS) {
    out.push({ x1: S.x1 - 0.02, x2: S.x2 + 0.02, z1: S.z2 - 0.16, z2: S.z2 + 0.16, floor: 0, tag: 'floor2-gate', active: true });
    out.push({ x1: S.x1, x2: S.x2, z1: S.z1 - 0.02, z2: S.z1 + 0.22, floor: 1, tag: 'floor2-gate', active: true });
  }
  return out;
}

/* ================= A. 배치·방향 ================= */
test('E1. STAIRS — 서 2F→1F▼(-15~-13) · 동 1F→2F▲(15.2~17.2) · top z1 · 상행 덮어쓰기 제거', () => {
  const [W, E] = Layout.STAIRS;
  assert.equal(Layout.STAIRS.length, 2);
  assert.deepEqual([W.x1, W.x2, W.isUp, W.top], [-15.0, -13.0, false, 'z1']);
  assert.deepEqual([E.x1, E.x2, E.isUp, E.top], [15.2, 17.2, true, 'z1']);
  for (const S of Layout.STAIRS) { assert.deepEqual([S.z1, S.z2, S.rise, S.width], [2.03, 13.5, 4.0, 2.0]); }
  // rampY 는 그대로(z1 북=2F 4.0 · z2 남=1F 0)
  assert.equal(Layout.rampY(13.5), 0);
  assert.equal(Layout.rampY(2.03), 4);
  // 강제 덮어쓰기(S.isUp = S.side === 'L') 제거 — layout 방향이 그대로 적용된다
  assert.ok(!/S\.isUp\s*=\s*S\.side\s*===/.test(storeSrc), 'store.js 에 방향 강제 덮어쓰기 잔존');
  assert.ok(!/S\.isUp\s*=\s*S\.side\s*===/.test(layoutSrc), 'layout.js 에 방향 강제 덮어쓰기 잔존');
  // 1F↔2F 안내: inRamp 는 새 x 범위를 따른다
  assert.equal(Layout.inRamp(16.2, 8.0), true, '동쪽 2F▲ 램프');
  assert.equal(Layout.inRamp(14.0, 8.0), false, '옛 동쪽 웰(13~15)은 2F 램프 아님');
  assert.equal(Layout.inRamp(-14.0, 8.0), true, '서쪽 2F▼ 램프');
});

test('E2. B1_STAIRS — 서 B1→1F▲ top z1(기존 경사) · 동 1F→B1▼ top z2(경사 반대) · b1RampY(z, x)', () => {
  const [W, E] = Layout.B1_STAIRS;
  assert.deepEqual([W.x1, W.x2, W.isUp, W.top], [-15.0, -13.0, true, 'z1']);
  assert.deepEqual([E.x1, E.x2, E.isUp, E.top], [13.0, 15.0, false, 'z2']);
  // 서쪽(x<0): z1(북)=1F 0 → z2(남)=B1 -4
  assert.equal(r3(Layout.b1RampY(2.35, -14)), 0);
  assert.equal(r3(Layout.b1RampY(13.5, -14)), -4);
  assert.equal(r3(Layout.b1RampY(7.925, -14)), -2);
  // 동쪽(x≥0): z2(남)=1F 0 → z1(북)=B1 -4
  assert.equal(r3(Layout.b1RampY(13.5, 14)), 0);
  assert.equal(r3(Layout.b1RampY(2.35, 14)), -4);
  assert.equal(r3(Layout.b1RampY(7.925, 14)), -2);
  // surfaceY 레이어 7 이 x 로 유닛을 가른다
  assert.equal(r3(Layout.surfaceY(14, 13.5, 7)), 0);
  assert.equal(r3(Layout.surfaceY(14, 2.35, 7)), -4);
  assert.equal(r3(Layout.surfaceY(-14, 2.35, 7)), 0);
  assert.equal(r3(Layout.surfaceY(-14, 13.5, 7)), -4);
  // inB1Ramp: 서·동 모두 램프 폭 안쪽(x ±0.40) 만
  assert.equal(Layout.inB1Ramp(14, 8), true);
  assert.equal(Layout.inB1Ramp(-14, 8), true);
  assert.equal(Layout.inB1Ramp(16.2, 8), false);
});

test('E3. 새 바닥·천장 구멍 0 · B1 화장실 벽(x 16.66~) 침범 0 · B1 웰 콜라이더 경사 반영', () => {
  // 웰 개구부 x·z 범위는 그대로(B1_HOLES / floor1Holes)
  assert.deepEqual(Layout.B1_HOLES, [{ x1: -15.0, x2: -13.0, z1: 2.35, z2: 13.5 }, { x1: 13.0, x2: 15.0, z1: 2.35, z2: 13.5 }]);
  const o = Layout.B1_ESC_OPENING;
  assert.deepEqual(o.floor1Holes[0], { x1: -15.05, x2: -12.95, z1: 2.35, z2: 13.5 });
  assert.deepEqual(o.floor1Holes[1], { x1: 12.95, x2: 15.05, z1: 2.35, z2: 13.5 });
  assert.equal(o.ceilTotal, 48.9024);
  assert.equal(o.footTotal, 44.6);
  // 바닥 웰(낮은 구간) — 서쪽은 남쪽 절반(기존), 동쪽(경사 반대)은 북쪽 절반으로 이동 · 면적 동일
  assert.deepEqual(o.wells[0], { x1: -15.05, x2: -12.95, z1: 7.4, z2: 12.95 });
  assert.deepEqual(o.wells[1], { x1: 12.95, x2: 15.05, z1: 2.9, z2: 8.45 });
  assert.equal(o.wellEach, 11.655);
  assert.equal(o.wellTotal, 23.31);
  // B1 화장실 블록(x 16.66~)과 겹침 0 — B1 웰·램프는 x ≤ 15.05
  assert.ok(Layout.B1_STAIRS.every((s) => s.x2 <= 15.0));
  assert.ok(o.wells.every((w) => w.x2 <= 15.05 && w.x2 < 16.66));
});

/* ================= B. pathfind 4방향 ================= */
test('E4. 실제 콜라이더에서 1F↔2F · 1F↔B1 4방향 경로 연결 · 램프 레이어(2·7) 경유', () => {
  const nav = buildNav();
  const cases = [
    ['1F->2F', 0, 11.0, 0, 5, -5, 1, 2],
    ['2F->1F', 5, -5, 1, 0, 11.0, 0, 2],
    ['1F->B1', 0, 11.0, 0, 0, -10, -1, 7],
    ['B1->1F', 0, -10, -1, 0, 11.0, 0, 7],
  ];
  for (const [name, x0, z0, l0, x1, z1, l1, ramp] of cases) {
    const p = nav.findPath(x0, z0, l0, x1, z1, l1);
    assert.ok(p && p.length, `${name} 경로 없음`);
    const layers = [...new Set(p.map((q) => q.layer))];
    assert.equal(layers[0], l0, `${name} 시작 레이어`);
    assert.equal(layers[layers.length - 1], l1, `${name} 도착 레이어`);
    assert.ok(layers.includes(ramp), `${name} 램프(${ramp}) 경유 없음: ${JSON.stringify(layers)}`);
  }
});

test('E5. 2F 잠금(floor2-gate 활성) — 1F→2F 경로 0 · 1F↔B1 경로는 유지', () => {
  const nav = buildNav(gateCols());
  assert.equal(nav.findPath(0, 11.0, 0, 5, -5, 1), null, '2F 잠금 중 1F→2F 경로가 있으면 안 된다');
  const b1 = nav.findPath(0, 11.0, 0, 0, -10, -1);
  assert.ok(b1 && b1.length && b1.some((q) => q.layer === 7), '1F→B1 은 게이트와 무관하게 유지');
  const up = nav.findPath(0, -10, -1, 0, 11.0, 0);
  assert.ok(up && up.length && up.some((q) => q.layer === 7), 'B1→1F 유지');
});

/* ================= C. 콜라이더 단일 출처(런타임 덤프) ================= */
test('E6. 런타임 콜라이더 — 동쪽 2F▲ 몸체(escalator-ramp) · 동쪽 B1 웰(z 2.9~8.45) · B1 대기열 24칸 충돌 0', () => {
  const has = (tag, f, x1, x2, z1, z2) => fx.colliders.some((c) => c[0] === tag && c[1] === f && Math.abs(c[2] - x1) < 1e-6 && Math.abs(c[3] - x2) < 1e-6 && Math.abs(c[4] - z1) < 1e-6 && Math.abs(c[5] - z2) < 1e-6);
  assert.ok(has('escalator-ramp', 0, 15.2, 17.2, 2.03, 12.85), '동쪽 2F▲ 1F 몸체 콜라이더(남쪽 입구 0.65m 열림)');
  assert.ok(has('b1-stair-hole', 0, 13, 15, 2.3, 13.0), '동쪽 B1▼ 1F — 북쪽 낙하구 막음·남쪽 0.5m 입구');
  assert.ok(has('b1-stair-hole', -1, 12.95, 15.05, 2.9, 8.45), '동쪽 B1▼ B1 웰(경사 반대 → 북쪽 절반)');
  assert.ok(has('b1-stair-hole', 0, -15, -13, 2.85, 12.85), '서쪽 웰 1F');
  assert.ok(has('b1-stair-hole', -1, -15.05, -12.95, 7.4, 12.95), '서쪽 웰 B1');
  // store.js 단일 출처 — buildB1Escalator 가 layout.B1_ESC_OPENING.wells[si] 를 쓴다
  assert.match(storeSrc, /const well = B1_ESC_OPENING\.wells\[si\];/);
  assert.match(storeSrc, /if \(S\.top === 'z1'\) \{/);
  // B1 계산대 8곳 기본 대기열 3칸 = 24칸, 실제 콜라이더에 r 0.26/0.30 충돌 0
  assert.equal(BO1.length, 8);
  const cols = fixtureCols();
  const hits = (x, z, r, ly) => cols.filter((c) => (c.floor === null || c.floor === ly) && x > c.x1 - r && x < c.x2 + r && z > c.z1 - r && z < c.z2 + r).map((c) => c.tag);
  let checked = 0;
  for (const cfg of BO1) {
    const m = Layout.boothModule({ ...cfg });
    assert.equal(m.queue.length, 3);
    for (const q of m.queue) for (const r of [0.26, 0.30]) { checked++; assert.deepEqual(hits(q.x, q.z, r, -1), [], `${cfg.id} (${r3(q.x)},${r3(q.z)}) r=${r}`); }
    assert.deepEqual(hits(m.customer.x, m.customer.z, 0.26, -1), [], `${cfg.id} 손님 자리`);
  }
  assert.equal(checked, 48);
});

/* ================= D. 간판·헤더·빌더 ================= */
test('E7. 간판 8개 방향별 정확 표기 · 빈 베이지 헤더 제거 · GLB 제외 · 인스턴스 빌더', () => {
  assert.match(storeSrc, /function buildEscalatorLux\(scene, W, M\)/);
  assert.match(storeSrc, /new THREE\.InstancedMesh\(unitBox, matOf\[k\], arr\.length\)/);
  // 승차구 4개(CTO 확정 문구 그대로)
  assert.match(storeSrc, /addSign\('▲ UP', 'TO 2F'/);
  assert.match(storeSrc, /addSign\('▼ DOWN', 'TO B1'/);
  assert.match(storeSrc, /addSign\('▼ DOWN', 'TO 1F'/);
  assert.match(storeSrc, /addSign\('▲ UP', 'TO 1F'/);
  // 하차구 4개 — EXIT · 출구 (2027-01-01: NO ENTRY → EXIT · 출구 교체)
  assert.equal((storeSrc.match(/NO ENTRY/g) || []).length, 0, '하차구 NO ENTRY 잔존');
  assert.equal((storeSrc.match(/addSign\('[^']+', 'EXIT · 출구'/g) || []).length, 4, '하차구 EXIT · 출구 4개');
  assert.match(storeSrc, /addSign\('▲ UP · 2F ARRIVAL', 'EXIT · 출구'/);
  assert.match(storeSrc, /addSign\('▼ DOWN · 1F ARRIVAL', 'EXIT · 출구'/);
  assert.match(storeSrc, /addSign\('▼ DOWN · B1 ARRIVAL', 'EXIT · 출구'/);
  assert.match(storeSrc, /addSign\('▲ UP · 1F ARRIVAL', 'EXIT · 출구'/);
  // 빈 베이지 헤더 판자 · 원통 유리 · 옛 코드 메쉬/빛줄기 제거
  assert.ok(!/headY = 3\.55/.test(storeSrc), '상단 빈 베이지 헤더 판자 잔존');
  assert.ok(!/mountEscalatorsGLB/.test(storeSrc), '옛 에스컬레이터 GLB 마운트 잔존');
  assert.ok(!/W\.escGlide/.test(storeSrc), '옛 빛줄기 잔존');
  assert.ok(!/M\.deepGreen\);\n\s*panel\.position/.test(storeSrc), '딥그린 패널 잔존');
  // glb.js 레지스트리에서 escalator-realistic 제외(파일은 보존) · mountEscalatorGLB 제거
  assert.ok(!/'escalator-realistic': \{/.test(glbSrc), 'GLB 레지스트리 잔존');
  assert.ok(!/export function mountEscalatorGLB/.test(glbSrc));
  // 조명 객체 추가 0 — 새 빌더는 PointLight/SpotLight 를 만들지 않는다
  const seg = storeSrc.slice(storeSrc.indexOf('function buildEscalatorLux('), storeSrc.indexOf('function buildPartitions('));
  assert.ok(!/new THREE\.(PointLight|SpotLight|DirectionalLight)\(/.test(seg), '에스컬레이터 빌더가 조명 객체를 만든다');
  assert.match(seg, /emissive: 0xffb469/, '따뜻한 발밑 LED 발광 재질');
  assert.match(seg, /transparent: true, opacity: 0\.22, depthWrite: false/, '투명 유리 난간(alpha)');
  // 물리 픽처: pathfind 는 유닛의 top/bot 기준 · game.js B1 승하차도 top/bot 기준
  assert.match(pathSrc, /onStair\(STAIRS, rx, rz, true, 'bot'\)/);
  assert.match(pathSrc, /onStair\(B1_STAIRS, rx, rz, false, 'top'\)/);
  assert.match(gameSrc, /const topZ = S\.top === 'z1' \? S\.z1 : S\.z2;/);
});

test('E8. 로비 화분 plant1 — 새 동쪽 2F▲ 램프 footprint(x 15.2~17.2 · z 2.03~13.5) 밖', () => {
  const p = Prod.DECOR.find((d) => d.id === 'plant1');
  assert.ok(p, 'plant1 없음');
  const ramp = Layout.STAIRS[1];
  const inside = p.x > ramp.x1 - 0.7 && p.x < ramp.x2 + 0.7 && p.z > ramp.z1 - 0.7 && p.z < ramp.z2 + 0.7;
  assert.equal(inside, false, `plant1 (${p.x}, ${p.z}) 이 동쪽 램프와 겹침`);
  assert.match(storeSrc, /\[\.\.\.B1_HOLES, \.\.\.STAIRS\]\.some/);
});
