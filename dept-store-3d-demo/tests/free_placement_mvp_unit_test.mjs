/* PR #48 — 1F 스타터룸(LUMIÈRE) 계산대·매대 자유 배치 모드 MVP 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/free_placement_mvp_unit_test.mjs

   A. 순수 기하 — 0.25m 스냅 · 90° 회전(가로/세로 교환) · AABB 겹침(여유 포함)
   B. 평가 — 해금 구역 밖(ZONE) · 벽·가구 겹침(OVERLAP) · 손님·직원 자리 막힘(ANCHOR) ·
      통로 막아 길찾기 끊김(PATH, 합성 복도 격자 BFS) · 정상(OK)
   C. 앵커 — 계산대 손님·캐셔·대기열 3칸·벨트 회전 변환 · 아일랜드 매대 스탠드
   D. 세이브 — 기본 배치(필드 없음) 호환 · 저장값 정확 복원(격자 재스냅으로 기본 배치가 밀리지 않음) · 깨진 값 home 폴백
   E. 소스 배선 — placement.js 별도 모듈 · game.js 최소 훅(B/R/E/Esc/Backspace · 영업 중 차단 · 저장/복원/새 게임 초기화 ·
      힌트 문구 · HUD 버튼) · store.js 아일랜드 리그(ig) 분리 · index.html 버튼
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const gameSrc = read('js/game.js');
const storeSrc = read('js/store.js');
const html = read('index.html');
const P = await import(url.pathToFileURL(path.join(root, 'js', 'placement.js')).href);
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);

/* ================= A. 순수 기하 ================= */
test('A1. snapToGrid — 0.25m 격자 반올림(음수 포함) · NaN 방어', () => {
  assert.deepEqual(P.snapToGrid(-6.63, 11.49), { x: -6.75, z: 11.5 });
  assert.deepEqual(P.snapToGrid(-10.825, 11.01), { x: -10.75, z: 11 });
  assert.deepEqual(P.snapToGrid(0.12, -0.13), { x: 0, z: -0.25 });
  assert.deepEqual(P.snapToGrid(-8.6, 7.42, 0.5), { x: -8.5, z: 7.5 });
  assert.equal(P.snapToGrid(NaN, 1), null);
  assert.equal(P.snapToGrid(1, Infinity), null);
});

test('A2. normalizeRot · footprintAABB — 90° 단위 회전에서 홀수 회전만 가로·세로 교환', () => {
  assert.equal(P.normalizeRot(0), 0);
  assert.equal(P.normalizeRot(1), 1);
  assert.equal(P.normalizeRot(4), 0);
  assert.equal(P.normalizeRot(-1), 3);
  assert.equal(P.normalizeRot(5), 1);
  assert.equal(P.normalizeRot('x'), 0);
  const r0 = P.footprintAABB(-6.75, 11.5, 0.99, 0.54, 0);
  assert.ok(Math.abs(r0.w - 0.99) < 1e-9 && Math.abs(r0.d - 0.54) < 1e-9);
  assert.ok(Math.abs(r0.x1 - (-7.245)) < 1e-9 && Math.abs(r0.z2 - 11.77) < 1e-9);
  const r1 = P.footprintAABB(-6.75, 11.5, 0.99, 0.54, 1);
  assert.ok(Math.abs(r1.w - 0.54) < 1e-9 && Math.abs(r1.d - 0.99) < 1e-9, 'rot 1 → 가로/세로 교환');
  assert.ok(Math.abs(r1.x1 - (-7.02)) < 1e-9 && Math.abs(r1.z1 - 11.005) < 1e-9);
  const r2 = P.footprintAABB(0, 0, 0.99, 0.54, 2);
  assert.ok(Math.abs(r2.w - 0.99) < 1e-9, 'rot 2 → 원래 방향');
});

test('A3. rectsOverlap(여유 포함) · rectInsideRect · pointHitsRects', () => {
  const a = { x1: 0, x2: 1, z1: 0, z2: 1 };
  assert.equal(P.rectsOverlap(a, { x1: 1.01, x2: 2, z1: 0, z2: 1 }), false);
  assert.equal(P.rectsOverlap(a, { x1: 1.01, x2: 2, z1: 0, z2: 1 }, 0.02), true, '0.02 여유면 겹침');
  assert.equal(P.rectsOverlap(a, { x1: 0.5, x2: 1.5, z1: 0.5, z2: 1.5 }), true);
  assert.equal(P.rectInsideRect({ x1: 1, x2: 2, z1: 1, z2: 2 }, { x1: 0, x2: 3, z1: 0, z2: 3 }), true);
  assert.equal(P.rectInsideRect({ x1: -0.01, x2: 2, z1: 1, z2: 2 }, { x1: 0, x2: 3, z1: 0, z2: 3 }), false);
  assert.equal(P.rectInsideRect({ x1: 0, x2: 2, z1: 1, z2: 3 }, { x1: 0, x2: 3, z1: 0, z2: 3 }, 0.02), false, '여유(pad) 안쪽까지 들어와야 통과');
  assert.equal(P.pointHitsRects([a], 1.1, 0.5, 0.15), true);
  assert.equal(P.pointHitsRects([a], 1.2, 0.5, 0.15), false);
});

test('A4. unlockedStageRects — 1단계는 스타터룸(enclave)만, 2단계부터 스타터 코너 전체, 3·4단계 명품관', () => {
  const s1 = P.unlockedStageRects(1);
  assert.equal(s1.length, 1);
  assert.deepEqual([s1[0].x1, s1[0].x2, s1[0].z1, s1[0].z2], [-17.0, 0.8, 4.35, 13.5]);
  assert.equal(P.unlockedStageRects(2).length, 2);
  assert.equal(P.unlockedStageRects(4).length, 4);
  assert.deepEqual(P.unlockedStageRects(99).map((r) => r.stage), [1, 2, 3, 4]);
  // Layout 의 실제 F1_STAGE_ZONES 값과 같은 출처 (PR #54: x2 -4.6 → 0.80 스타터룸 확장)
  assert.equal(Layout.F1_STAGE_ZONES[1][0].x2, 0.8);
});

/* ================= B. 평가 ================= */
const GRID = { nx: 40, nz: 40, x1: -10, z1: -10, cell: 0.5 };   // 20m × 20m 합성 바닥
const R = 0.26;
const ZONE = [{ x1: -9, x2: 9, z1: -9, z2: 9 }];
const emptyBase = () => new Uint8Array(GRID.nx * GRID.nz);
const unit = { w: 0.99, d: 0.54 };
const DOOR = { x: 0, z: 8 };
const baseOpts = (over = {}) => ({
  unit, x: 0, z: 0, rot: 0, colliders: [], zones: ZONE, grid: GRID, radius: R,
  blocked: emptyBase(), anchors: [{ x: 0, z: 1 }], otherAnchors: [], door: DOOR, ...over,
});

test('B1. evaluatePlacement — 정상(OK) · 구역 밖(ZONE) · 벽·가구 겹침(OVERLAP)', () => {
  assert.equal(P.evaluatePlacement(baseOpts()).code, 'OK');
  assert.equal(P.evaluatePlacement(baseOpts({ x: 9.5 })).code, 'ZONE', '해금 구역 밖');
  const wall = { x1: -0.6, x2: 0.6, z1: -0.5, z2: 0.5 };
  const ov = P.evaluatePlacement(baseOpts({ colliders: [wall] }));
  assert.equal(ov.valid, false);
  assert.equal(ov.code, 'OVERLAP');
  assert.equal(ov.reason, P.PLACE_REASON.OVERLAP);
  // 0.02 여유로 간신히 안 겹치는 자리
  const near = P.evaluatePlacement(baseOpts({ x: 0.5 + 0.6 + 0.02 + 1, colliders: [wall] }));
  assert.equal(near.code, 'OK');
});

test('B2. evaluatePlacement — 손님·직원 자리 막힘(ANCHOR) · 다른 배치 대상 자리 침범(ANCHOR)', () => {
  const chair = { x1: 0.6, x2: 1.6, z1: 0.8, z2: 1.4 };   // 앵커(0,1) 옆 가구
  const r = P.evaluatePlacement(baseOpts({ colliders: [chair], anchors: [{ x: 1.0, z: 1.0 }] }));
  assert.equal(r.code, 'ANCHOR');
  assert.equal(r.reason, P.PLACE_REASON.ANCHOR);
  // 다른 유닛의 앵커가 후보 발자국(+여유 0.15) 안에 들어가면 거절
  const r2 = P.evaluatePlacement(baseOpts({ otherAnchors: [{ x: 0, z: 0.35 }] }));
  assert.equal(r2.code, 'ANCHOR', '다른 계산대·매대의 자리를 덮으면 거절');
  assert.equal(P.evaluatePlacement(baseOpts({ otherAnchors: [{ x: 0, z: 0.9 }] })).code, 'OK', '충분히 떨어진 다른 앵커는 통과');
});

test('B3. evaluatePlacement — 통로를 막아 길찾기 끊김(PATH): 합성 복도 그리드 BFS', () => {
  const g = { nx: 12, nz: 12, x1: -3, z1: -3, cell: 0.5 };   // 6m × 6m
  // 복도 벽: x = -0.55 .. 0.55 밖은 전부 벽(셀 BFS 로 막힘을 표현) — 골목 통로 1.0m
  const base = new Uint8Array(g.nx * g.nz);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const x = g.x1 + (i + 0.5) * g.cell, z = g.z1 + (j + 0.5) * g.cell;
    if (Math.abs(x) > 0.8 && z < 1.5) base[j * g.nx + i] = 1;   // z<1.5 구간은 |x|<=0.8 복도만 열림
  }
  // 벽 없이 복도 통과 OK
  const ok = P.evaluatePlacement({ unit: { w: 0.6, d: 0.6 }, x: 0, z: -0.25, rot: 0, colliders: [], zones: [{ x1: -2.5, x2: 2.5, z1: -2.5, z2: 2.5 }], grid: g, radius: R, blocked: base, anchors: [{ x: 0, z: -1 }], otherAnchors: [], door: { x: 0, z: 2.25 } });
  assert.equal(ok.code, 'OK', '복도 폭 1.0m 에 0.6m 유닛 + 반경 여유 → 통과');
  // 같은 복도를 0.6m 유닛이 아니라 문을 막는 넓은 2.4m 매대로 가로막으면 BFS 차단 → PATH
  //   (colliders 로 직접 막는 게 아니라 후보 AABB 자체가 복도 폭을 덮도록 x=0, w=2.4)
  const blocked = P.evaluatePlacement({ unit: { w: 2.4, d: 0.6 }, x: 0, z: -0.25, rot: 0, colliders: [], zones: [{ x1: -2.5, x2: 2.5, z1: -2.5, z2: 2.5 }], grid: g, radius: R, blocked: base, anchors: [{ x: 0, z: -1 }], otherAnchors: [], door: { x: 0, z: 2.25 } });
  assert.equal(blocked.valid, false);
  assert.equal(blocked.code, 'PATH');
  assert.equal(blocked.reason, P.PLACE_REASON.PATH);
  // floodReach·stampRectOnGrid 직접 확인 — 후보를 찍으면 목표 칸에 닿지 못한다
  const g2 = base.slice();
  P.stampRectOnGrid(g2, g, [P.footprintAABB(0, -0.25, 2.4, 0.6, 0)], R);
  const vis = P.floodReach(g2, g, 0, 2.25);
  assert.equal(P.reachableNear(vis, g, 0, -1, 0.75), false, '막힌 뒤에는 목표 도달 불가');
  const vis0 = P.floodReach(base, g, 0, 2.25);
  assert.equal(P.reachableNear(vis0, g, 0, -1, 0.75), true, '막기 전에는 도달 가능');
});

test('B4. stampRectOnGrid — NavWorld.rebuild 와 같은 셀 규칙(반경 부풀림)', () => {
  const g = { nx: 10, nz: 10, x1: 0, z1: 0, cell: 0.5 };
  const arr = new Uint8Array(100);
  P.stampRectOnGrid(arr, g, [{ x1: 1.0, x2: 2.0, z1: 1.0, z2: 2.0 }], 0.26);
  const blockedAt = (x, z) => arr[Math.floor(z / 0.5) * 10 + Math.floor(x / 0.5)];
  assert.equal(blockedAt(1.25, 1.25), 1, '안쪽 셀 막힘');
  assert.equal(blockedAt(0.75, 1.25), 1, '반경 0.26 여유로 앞 셀(중심 0.75)도 막힘');
  assert.equal(blockedAt(0.25, 1.25), 0, '두 칸 밖은 열림');
  assert.equal(blockedAt(4.25, 4.25), 0);
});

/* ================= C. 앵커 ================= */
test('C1. registerAnchors — rot 0/1/2/3 에서 캐셔(뒤)·손님·대기열 3칸·벨트가 함께 회전', () => {
  const off = { player: { x: 0, z: -0.67 }, customer: { x: 0, z: 0.65 }, queue: [{ x: 0, z: 1.5 }, { x: 0, z: 2.35 }, { x: 0, z: 3.2 }], belt: [{ x: -0.3, z: 0 }, { x: 0, z: 0 }, { x: 0.3, z: 0 }] };
  const a0 = P.registerAnchors(-6.75, 11.5, 0, off);
  assert.ok(Math.abs(a0.player.z - 10.83) < 1e-9 && Math.abs(a0.customer.z - 12.15) < 1e-9);
  assert.ok(Math.abs(a0.queue[2].z - 14.7) < 1e-9);
  assert.ok(Math.abs(a0.belt[0].x - (-7.05)) < 1e-9 && Math.abs(a0.belt[2].x - (-6.45)) < 1e-9);
  const a1 = P.registerAnchors(0, 0, Math.PI / 2, off);   // +90°: 로컬 +z → 월드 +x
  assert.ok(Math.abs(a1.customer.x - 0.65) < 1e-9 && Math.abs(a1.player.x - (-0.67)) < 1e-9);
  assert.ok(Math.abs(a1.queue[2].x - 3.2) < 1e-9);
  assert.ok(Math.abs(a1.belt[0].z - 0.3) < 1e-9, '벨트 가로축은 세로축으로 회전');
  const a2 = P.registerAnchors(0, 0, Math.PI, off);
  assert.ok(Math.abs(a2.customer.z - (-0.65)) < 1e-9 && Math.abs(a2.player.z - 0.67) < 1e-9);
  const a3 = P.registerAnchors(0, 0, 3 * Math.PI / 2, off);
  assert.ok(Math.abs(a3.customer.x - (-0.65)) < 1e-9 && Math.abs(a3.queue[0].x - (-1.5)) < 1e-9);
});

test('C2. islandStandPoint — 매대 앞 스탠드가 매대 회전을 따라가고 시선 yaw 는 반대 방향', () => {
  const s0 = P.islandStandPoint(-8.6, 7.42, 0, 1.22);
  assert.ok(Math.abs(s0.x - (-8.6)) < 1e-9 && Math.abs(s0.z - 8.64) < 1e-9);
  assert.ok(Math.abs(s0.yaw - Math.PI) < 1e-9);
  const s1 = P.islandStandPoint(-9, 11.5, Math.PI / 2, 1.22);
  assert.ok(Math.abs(s1.x - (-7.78)) < 1e-9 && Math.abs(s1.z - 11.5) < 1e-9);
  assert.ok(Math.abs(s1.yaw - (Math.PI / 2 + Math.PI)) < 1e-9);
});

/* ================= D. 세이브 ================= */
test('D1. resolvePlacementSave — 기존 세이브(필드 없음)·깨진 값은 기본 배치 그대로', () => {
  const defs = [
    { id: 'reg:c_bo_lum', home: { x: -10.825, z: 11.01, rot: 0 } },
    { id: 'shelf:bo_lum_island', home: { x: -8.6, z: 7.42, rot: 0 } },
  ];
  const none = P.resolvePlacementSave(undefined, defs);
  assert.deepEqual(none['reg:c_bo_lum'], { x: -10.825, z: 11.01, rot: 0 });
  assert.deepEqual(none['shelf:bo_lum_island'], { x: -8.6, z: 7.42, rot: 0 });
  const bad = P.resolvePlacementSave({ units: { 'reg:c_bo_lum': { x: 'NaN', z: null, rot: 9 } } }, defs);
  assert.deepEqual(bad['reg:c_bo_lum'], { x: -10.825, z: 11.01, rot: 0 }, '깨진 값은 home');
  const far = P.resolvePlacementSave({ units: { 'reg:c_bo_lum': { x: 999, z: 0, rot: 1 } } }, defs);
  assert.deepEqual(far['reg:c_bo_lum'], { x: -10.825, z: 11.01, rot: 0 }, '범위 밖은 home');
});

test('D2. resolvePlacementSave — 저장값 정확 복원(격자 재스냅 없음) · rot 정규화 · 없는 유닛은 home', () => {
  const defs = [{ id: 'reg:c_bo_lum', home: { x: -10.825, z: 11.01, rot: 0 } }, { id: 'shelf:bo_lum_island', home: { x: -8.6, z: 7.42, rot: 0 } }];
  const data = { v: 1, units: { 'reg:c_bo_lum': { x: -10.825, z: 11.01, rot: 0 }, 'shelf:bo_lum_island': { x: -9, z: 11.5, rot: 1 } } };
  const out = P.resolvePlacementSave(data, defs);
  assert.deepEqual(out['reg:c_bo_lum'], { x: -10.825, z: 11.01, rot: 0 }, '기본 배치 좌표가 0.25 격자로 밀리지 않는다(자체검증에서 발견한 버그)');
  assert.deepEqual(out['shelf:bo_lum_island'], { x: -9, z: 11.5, rot: 1 });
  const out2 = P.resolvePlacementSave({ units: { 'shelf:bo_lum_island': { x: -7.5, z: 12.25, rot: 5 } } }, defs);
  assert.deepEqual(out2['shelf:bo_lum_island'], { x: -7.5, z: 12.25, rot: 1 }, 'rot 5 → 1');
  assert.deepEqual(out2['reg:c_bo_lum'], { x: -10.825, z: 11.01, rot: 0 }, '저장 없는 유닛은 home');
});

/* ================= E. 소스 배선 ================= */
test('E1. placement.js 모듈 분리 — 힌트 문구 · 영업 마감 후 차단 · 0.25m 스냅 · B/R/E/Esc/Backspace 키', () => {
  assert.ok(P.PLACE_HINT_MAIN.includes('배치 모드 · 클릭/E 들기·놓기 · R 회전 · Esc 취소 · B 종료'));
  assert.equal(P.PLACE_GRID, 0.25);
  const plSrc = read('js/placement.js');
  assert.match(plSrc, /영업 마감 후 배치를 바꿀 수 있어요/);
  assert.match(plSrc, /id: 'reg:c_bo_lum'/);
  assert.match(plSrc, /id: 'shelf:bo_lum_island'/);
  assert.match(plSrc, /name = 'placement-ghost'/);
  assert.match(gameSrc, /import \{ createPlacementSystem \} from '\.\/placement\.js';/);
  assert.match(gameSrc, /PL = createPlacementSystem\(\{/);
  // 키 배선
  assert.match(gameSrc, /if \(code === 'KeyB' && !e\.repeat\) \{ e\.preventDefault\(\); PL\.exit\(false\); return; \}/);
  assert.match(gameSrc, /if \(code === 'KeyR'\) \{ e\.preventDefault\(\); if \(!e\.repeat\) PL\.rotate\(\); return; \}/);
  assert.match(gameSrc, /if \(code === 'KeyE'\) \{ e\.preventDefault\(\); if \(!e\.repeat\) PL\.action\(\); return; \}/);
  assert.match(gameSrc, /if \(code === 'Backspace'\) \{ e\.preventDefault\(\); if \(!e\.repeat\) PL\.resetAll\(false, true\); return; \}/);
  assert.match(gameSrc, /if \(code === 'KeyB'\) \{ e\.preventDefault\(\); if \(!e\.repeat && PL\) PL\.toggle\(\);/);
  assert.match(gameSrc, /if \(PL && PL\.isActive\(\)\) \{ PL\.escape\(\); return; \}/);
  assert.match(gameSrc, /window\.addEventListener\('contextmenu', \(e\) => \{ if \(PL && PL\.isActive\(\)\) \{ e\.preventDefault\(\); PL\.escape\(\); \} \}\);/);
});

test('E2. game.js 훅 — 힌트 바·좌클릭·배치 중 일반 상호작용 차단·태블릿/영업 오픈 시 자동 종료', () => {
  assert.match(gameSrc, /function updateHintText\(h\) \{\n  \/\/ PR #48[^\n]*\n  if \(PL && PL\.isActive\(\)\) \{ setText\('hintText', PL\.hintText\(\)\); return; \}/);
  assert.match(gameSrc, /if \(PF\.active\) \{ if \(dragDist < 12\) commitFreePlace\(\); return; \}\n  if \(PL && PL\.isActive\(\)\) \{ if \(dragDist < 12\) PL\.action\(\); return; \}/);
  assert.match(gameSrc, /function interact\(\) \{\n  if \(PF\.active\) \{ commitFreePlace\(\); return; \}\n  if \(PL && PL\.isActive\(\)\) \{ PL\.action\(\); return; \}/);
  assert.match(gameSrc, /function pickHover\(\) \{\n  if \(PL && PL\.isActive\(\)\) \{ G\.hover = null; return; \}/);
  assert.match(gameSrc, /else if \(PL && PL\.isActive\(\)\) \{ PL\.update\(\); updateHoverUI\(\); \}/);
  assert.match(gameSrc, /if \(PL && PL\.isActive\(\)\) PL\.exit\(true\);   \/\/ PR #48 배치 모드 중 태블릿을 열면/);
  assert.match(gameSrc, /if \(PL && PL\.isActive\(\)\) PL\.exit\(true\);   \/\/ PR #48 영업 오픈 전 배치 모드는 자동 종료/);
});

test('E3. 저장·복원·새 게임 초기화 — 선택 필드(구세이브 호환) · applySave 가 syncExpansionWalls 앞에서 복원', () => {
  assert.match(gameSrc, /placement: \(typeof PL !== 'undefined' && PL && typeof PL\.serialize === 'function'\) \? PL\.serialize\(\) : undefined,/);
  assert.match(gameSrc, /try \{ if \(typeof PL !== 'undefined' && PL\) PL\.restore\(d\.placement\); \} catch \(e\) \{ console\.warn\('\[placement\] restore', e\); \}[^\n]*\n  syncExpansionWalls\(\{ skipNav: true \}\);/);
  assert.match(gameSrc, /if \(PL\) PL\.resetAll\(true, false\);   \/\/ PR #48 새 게임/);
  // placement.js: 기존 세이브 필드 없음 → home, serialize 는 3자리 반올림
  const plSrc = read('js/placement.js');
  assert.match(plSrc, /function serialize\(\) \{/);
  assert.match(plSrc, /rot: normalizeRot\(u\.rot\) \};\n    return \{ v: PLACE_VERSION, units \};/);
  assert.match(plSrc, /function restore\(data\) \{/);
});

test('E4. store.js — 아일랜드 매대 리그(ig)에 조준판·하이라이트·ESL·상품을 매달아 이동/회전 시 통째로 따라오게', () => {
  assert.match(storeSrc, /ig\.name = 'booth-island-rig:' \+ cfg\.id;/);
  assert.match(storeSrc, /shelves\.push\(makeShelfObj\(W, ig, \{\n    id: cfg\.id \+ '_island'/);
  assert.match(storeSrc, /visGroup: group, zOffset: islZ,/);
  assert.match(storeSrc, /island: \{ group: ig, collider: islandCol \},/);
  assert.match(storeSrc, /const islandCol = addRect\(-islW \/ 2 - 0\.12, islW \/ 2 \+ 0\.12, islZ - islD \/ 2 - 0\.12, islZ \+ islD \/ 2 \+ 0\.12, 'booth-island-' \+ cfg\.id\);/);
  // 아일랜드 ESL 옵션 계약(기존 가격표 테스트) 보존 — zOffset 으로 ig 로컬 변환
  assert.ok(storeSrc.includes('esl: { x: islW / 2 - 0.22, y: 0.80, z: islZ + islD / 2 + 0.03'));
  assert.ok(storeSrc.includes('group: o.visGroup || group'));
  assert.ok(storeSrc.includes('if (o.esl) addShelfEsl(W, group, s, o.esl.x, o.esl.y, o.esl.z - _zo'));
});

test('E5. HUD — 배치 버튼(B)·기본 배치 초기화(배치 모드에서만 표시)·기본 배치 초기화 리스너', () => {
  assert.match(html, /<button id="btnPlace" class="ghost-btn" title="[^"]*"><span>배치<\/span><kbd>B<\/kbd><\/button>/);
  assert.match(html, /<button id="btnPlaceReset" class="ghost-btn hidden" title="[^"]*"><span>기본 배치 초기화<\/span><kbd>⌫<\/kbd><\/button>/);
  assert.match(gameSrc, /\$\('btnPlace'\)\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); if \(PL\) \{ PL\.toggle\(\); updateHoverUI\(\); \} \}\);/);
  assert.match(gameSrc, /\$\('btnPlaceReset'\)\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); if \(PL\) PL\.resetAll\(false, true\); \}\);/);
  assert.match(gameSrc, /const rst = \$\('btnPlaceReset'\); if \(rst\) rst\.classList\.toggle\('hidden', !on\);/);
});
