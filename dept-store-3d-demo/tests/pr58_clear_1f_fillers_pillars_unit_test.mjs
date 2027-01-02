/* PR #58 — 1F 확장 구역 장식 가구 · LOUNGE · 남은 흰 링 장식 기둥 전부 제거 회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr58_clear_1f_fillers_pillars_unit_test.mjs
   지윤 님 사진 3장 요청:
     photo-c29a0b3a… (LEATHER 카운터 · PERFUME 카운터 · 쇼케이스 · 안내 데스크 · 소파) "열었는데 여 가구들도 다 없었으면 좋겠네"
     photo-ae6e6c66… (흰 링 장식 기둥) / photo-5fad57b8… (앞·뒤 흰 링 기둥 + 매대) "이것도 치워줘"

   A. 기둥 — js/store.js colSpots = [] (서벽 모서리 [-16.85,16.5] · 델리 [-12.7,0.8] · 명품관 [10.8,1.2] 까지 전부 제거)
      · 기둥 루프(단일 출처)는 그대로 — 빈 배열이면 그룹 메시·pillar 콜라이더 모두 0
   B. 장식 가구 — js/layout.js F1_STAGE_FURNITURE = [] (13종 전부) · store.js 에서 프리미티브·GLB 배치(FURN_GLB)·콜라이더(f1stage-furn)·
      간판 title/frontSign · 다크월넛 리스킨(F1_WALNUT_KEYS·f1WalnutMat) 전부 삭제
   C. 라운지 — js/store.js buildFoodCourt(러그·소파·테이블·화분·LOUNGE/REST AREA 안내 스탠드)와 콜라이더 4개·W.lounge·
      바닥 유도선 러그 테두리 삭제
   D. 보존 — 금 프레임 아트(poster_gift) · 벽 포스터 3개 · 벽면 마감 · buildLuxuryFillers(로비 화분) · 1F LUMIÈRE 부스/계산대/아일랜드·
      에스컬레이터·엘리베이터·화장실·B1 계단·2F 라운지·아트리움 바닥 유도선은 그대로
   E. 단계 구조 — 경계 벽 13개·단계 비용 [0,10k,15k,10k] 불변 · applyF1Stage 는 가림막만 토글하고 expansionWalls.applyStage 유지 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const layoutSrc = fs.readFileSync(path.join(jsDir, 'layout.js'), 'utf8');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const storeCode = stripComments(storeSrc);
const layoutCode = stripComments(layoutSrc);
const cnt = (s, re) => (s.match(re) || []).length;

/* ================= A. 흰 링 장식 기둥 3개 전부 제거 ================= */
test('A1. colSpots = [] — 남은 흰 링 기둥 3개(서벽 모서리·델리·명품관) 제거 · 코드에 기둥 좌표 잔존 0', () => {
  const m = storeSrc.match(/const colSpots = (\[[^\]]*\]);/);
  assert.ok(m, 'colSpots 선언을 찾지 못함');
  assert.deepEqual(JSON.parse(m[1].replace(/\s+/g, '')), [], 'colSpots 는 빈 배열');
  for (const coord of ['-16.85', '-12.7', '10.8']) {
    assert.equal(storeCode.includes(coord), false, coord + ' 기둥 좌표가 코드에 남아 있음');
  }
  assert.equal(/16\.5\s*,?\s*\]\s*;/.test(storeCode), false, '(16.5) 기둥 항목 잔존');
});

test('A2. 기둥 루프 단일 출처 — colSpots 루프가 그룹·플루티드 몸통·발광 링·pillar 콜라이더를 함께 만든다(빈 배열이면 0개)', () => {
  const loop = storeSrc.slice(storeSrc.indexOf('for (const [x, z] of colSpots) {'), storeSrc.indexOf('// 벽면 마감'));
  assert.ok(loop.length > 200, 'colSpots 루프 구간');
  assert.ok(loop.includes('new THREE.Group(); g.position.set(x, 0, z); scene.add(g);'));
  assert.ok(loop.includes('new THREE.CylinderGeometry(0.24, 0.24, shaftH, 20)'));
  assert.ok(loop.includes('new THREE.TorusGeometry(0.30, 0.02, 6, 28)'));
  assert.ok(loop.includes("W.addCollider(x - 0.35, x + 0.35, z - 0.35, z + 0.35, { floor: 0, tag: 'pillar' });"));
  // 기둥 콜라이더는 이 루프 1곳에서만 만든다 — 다른 곳에서 pillar 를 추가하지 않는다
  assert.equal(cnt(storeCode, /tag: 'pillar'/g), 1);
  // 루프 밖(외벽 코너·벽 트림 필라스터)은 그대로
  assert.match(storeCode, /buildWallTrim\(scene, M, F, gy\);/);
});

/* ================= B. 확장 구역 장식 가구 13종 전부 제거 ================= */
test('B1. layout.js F1_STAGE_FURNITURE = [] — 판매 기능 없는 1F 장식 가구 13종 전부 제거', () => {
  assert.deepEqual(Layout.F1_STAGE_FURNITURE, [], '단계 가구 빈 배열');
  assert.match(layoutCode, /export const F1_STAGE_FURNITURE = \[\];/);
  for (const id of ['f2_perfume1', 'f2_perfume2', 'f2_counter1', 'f2_tester1', 'f2_tester2', 'f2_showcase1', 'f2_desk1',
    'f3_bag1', 'f3_bag2', 'f3_tester3', 'f4_bag3', 'f4_showcase2', 'f4_desk2', 'f3_counter2', 'f3_counter3', 'f3_checkoutF']) {
    assert.equal(layoutCode.includes(id), false, id + ' 잔존');
  }
  for (const kind of ["kind: 'display'", "kind: 'counter'", "kind: 'tester'", "kind: 'showcase'", "kind: 'desk'", "kind: 'checkout'"]) {
    assert.equal(layoutCode.includes(kind), false, kind + ' 잔존');
  }
});

test('B2. store.js — 가구 프리미티브·GLB 배치(FURN_GLB)·f1stage-furn 콜라이더·간판 title/frontSign·addCyl 전부 삭제', () => {
  for (const tok of ['FURN_GLB', 'f1stage-furn', 'frontSign', 'addCyl', 'f1-perfume-counter', 'f1-leather-counter', 'f1-tester-stand',
    'f1-glass-showcase', 'f1-consultation-desk', 'f1-display-counter', 'f1-checkout-f']) {
    assert.equal(storeCode.includes(tok), false, tok + ' 잔존');
  }
  assert.equal(/const title = /.test(storeCode), false, '매대 간판 title 규칙 잔존');
  assert.equal(/F1_STAGE_FURNITURE/.test(storeCode), false, 'store.js 가 단계 가구 목록을 쓰지 않음');
  // buildF1Stage 안에는 addBox(가구 프리미티브) 가 없다 — 경계 벽 콜라이더만 만든다
  const i = storeSrc.indexOf('function buildF1Stage(');
  const j = storeSrc.indexOf('  /* 단계 적용 — stage 1..4', i);
  assert.ok(i > 0 && j > i, 'buildF1Stage 구간');
  const seg = storeSrc.slice(i, j);
  assert.equal(cnt(seg, /addBox\(/g), 0, 'buildF1Stage 가구 addBox 0');
  assert.equal(cnt(seg, /W\.addCollider\(/g), 1, '가림막 콜라이더 loop 1곳');
  assert.equal(cnt(seg, /mountGLB\(/g), 0, 'GLB 배치 0');
  // f1StageInfo 는 furniture: [] (QA 스냅샷 호환)
  assert.match(storeCode, /furniture: \[\],/);
});

test('B3. GLB 레지스트리(glb.js)는 유지 — 후속 룸 공사용 정의는 지우지 않는다', () => {
  for (const k of ['f1-perfume-counter', 'f1-leather-counter', 'f1-tester-stand', 'f1-glass-showcase', 'f1-consultation-desk', 'f1-display-counter', 'f1-checkout-f']) {
    assert.ok(glbSrc.includes(`'${k}':`), k + ' 레지스트리 유지');
  }
});

/* ================= C. 1F LOUNGE 휴게 구역 제거 ================= */
test('C1. buildFoodCourt(러그·소파·테이블·화분·LOUNGE 안내 스탠드) 삭제 · 콜라이더 4개·W.lounge·바닥 테두리 0', () => {
  assert.equal(/buildFoodCourt/.test(storeCode), false, 'buildFoodCourt 제거');
  assert.equal(/W\.lounge\s*=/.test(storeCode), false, 'W.lounge 메타 제거');
  assert.equal(/'LOUNGE', 'REST AREA'/.test(storeCode), false, 'LOUNGE / REST AREA 표지 제거');
  assert.equal(/tag: 'sign-stand'/.test(storeCode), false, '안내 스탠드 콜라이더 제거');
  assert.equal(/floor: 0, tag: 'table'/.test(storeCode), false, '라운지 테이블 콜라이더 제거');
  assert.equal(/sofaZ/.test(storeCode), false, '라운지 소파 좌표(sofaZ) 잔존');
  assert.equal(/LX - 1\.15|LZ \+ sofaZ|LZ \+ 1\.34/.test(storeCode), false, '라운지 시각·콜라이더 좌표 잔존');
  assert.equal(storeCode.includes('5.88'), false, '라운지 중심 x(5.88) 잔존');
  assert.equal(storeCode.includes('-6.90'), false, '라운지 중심 z(-6.90) 잔존');
  // 바닥 유도선의 러그 테두리 황동 라인(box4 5.88…)도 함께 제거
  assert.equal(/box4\(5\.88/.test(storeCode), false, '러그 테두리 유도선 잔존');
  assert.match(storeCode, /buildFloorGuides\(scene, W, M\);/);
});

test('C2. 화분·소파에 쓰던 makePlant 는 다른 곳에서 계속 사용 — 남은 호출 유지', () => {
  assert.ok(cnt(storeCode, /makePlant\(/g) >= 5, 'makePlant 다른 사용처 유지');
  assert.ok(storeCode.includes('function makePlant('), 'makePlant 정의 유지');
});

/* ================= D. 보존 구성물 ================= */
test('D1. 금 프레임 아트·벽 포스터 3개·벽면 마감·buildLuxuryFillers(로비 화분) 그대로', () => {
  assert.ok(storeSrc.includes('art(12.92, 2.15, 11.6, -Math.PI / 2, 2);'), '동벽 금 프레임 아트(poster_gift) 유지');
  assert.ok(storeSrc.includes('{ x: -17.405, z: 10.6, ry: Math.PI / 2, seed: 1, bx: -17.44, bz: 10.6, bw: 0.05, bd: 1.5 },'));   // PR #62: svc-w1 문(z 6.2~7.3) 정면 회피 → z 10.6
  assert.ok(storeSrc.includes('{ x: -11.1, z: 19.96, ry: Math.PI, seed: 3, bx: -11.1, bz: 20.08, bw: 1.5, bd: 0.05 },'));
  assert.ok(storeSrc.includes('{ x: 11.1, z: 19.96, ry: Math.PI, seed: 0, bx: 11.1, bz: 20.08, bw: 1.5, bd: 0.05 },'));
  assert.match(storeCode, /content\(\(g\) => buildLuxuryFillers\(g, W, M\)\);/);
  assert.match(storeCode, /function buildLuxuryFillers\(scene, W, M\) \{/);
  assert.match(storeCode, /const plantSpots = \[\n\s*\[-4\.25 \/ EXP, 14\.30 \/ EXP, 0\.85\],/);
});

test('D2. 1F LUMIÈRE 부스·계산대·아일랜드·에스컬레이터·엘리베이터·화장실·B1 계단 배선 유지', () => {
  // 부스·계산대·아일랜드(bo_lum + bo_lum_mini)
  assert.match(storeCode, /buildBooths\(scene, W, M\);/);
  assert.match(storeCode, /buildBoothCounters\(scene, W, M\);/);
  assert.ok(storeCode.includes('if (cfg.miniShelf) {'), 'bo_lum 미니 매대(miniShelf) 유지');
  assert.ok(storeCode.includes("cfg.id === 'bo_lum'"), 'bo_lum 부티크 유지');
  // 에스컬레이터·엘리베이터·B1 계단·화장실(floors.js)
  assert.match(storeCode, /buildEscalatorLux\(scene, W, M\);/);
  assert.match(storeCode, /buildB1Escalator\(scene, W, M\);/);
  assert.match(storeCode, /function buildShaft\(scene, W, M\)/);
  assert.match(storeCode, /W\.applyRestroom = applyRestroomState;/);
  assert.match(storeCode, /buildStairs\(scene, W, M\);/);
  assert.match(storeCode, /buildShaft\(scene, W, M\);/);
  // 아트리움·계단·층 가구(2F~) 그대로
  assert.match(storeCode, /content\(\(g\) => buildFloor2\(g, W, M\)\);/);
  assert.match(storeCode, /buildB1GourmetArch|b1-gourmet-arch/, 'B1 아치 게이트 유지');
  // 2F 라운지(GL 체어·피팅) 유지
  assert.ok(storeCode.includes('2f-lounge-chair') && storeCode.includes('lounge-mirror'), '2F 라운지 유지');
  // 아트리움 바닥 유도선 유지
  assert.match(storeCode, /box4\(-5\.96, 4\.10, -12\.22, -2\.26, 0\.027\);/);
  assert.match(storeCode, /strip\(-2\.19, -2\.12, -2\.26, 13\.95\);/);
});

/* ================= E. 단계 구조 불변 ================= */
test('E1. 경계 벽 13개·단계 비용 불변 · applyF1Stage 는 가림막만 토글하고 expansionWalls.applyStage 유지', () => {
  assert.equal(Layout.F1_STAGE_BARRIERS.length, 13);
  assert.deepEqual(Layout.F1_STAGES.map((s) => s.cost), [0, 10000, 15000, 10000]);
  const i = storeSrc.indexOf('W.applyF1Stage = (stage, opts = {}) => {');
  const j = storeSrc.indexOf('W.f1StageInfo = () =>', i);
  const seg = storeSrc.slice(i, j);
  assert.match(seg, /for \(const b of S\.barriers\) \{\n\s*const on = st < b\.until;\n\s*for \(const c of b\.colliders\) c\.active = on;\n\s*\}/);
  assert.match(seg, /if \(W\.expansionWalls\) W\.expansionWalls\.applyStage\(st, \{ animate \}\);/);
  assert.match(seg, /S\.current = st;\n\s*W\.navDirty = true;\n\s*return st;/);
});
