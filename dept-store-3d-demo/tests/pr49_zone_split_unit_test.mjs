/* PR #49 — 1F 스타터룸(LUMIÈRE) 카운터 존 vs 매대 설치 구역 분리 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr49_zone_split_unit_test.mjs

   A. 구역 상수 — 카운터 존(앞쪽 z 10.0~13.5) / 설치 구역(안쪽 z 4.35~10.0) · 비중복 · 실내 바닥과 일치 · 면적
      기본 배치 2종(계산대 홈 / 아일랜드 홈) 각자 자기 구역 안 · 틴트 상태(register→counter 초록 / shelf→display 초록) · 문구
   B. evaluatePlacement 확장 — SUBZONE(계산대를 매대 구역에 → 거절 / 매대를 카운터 존에 → 거절) ·
      기존 ZONE·OVERLAP·ANCHOR·PATH 순서·동작 유지 · subzone 미지정 시 PR #48 동작 그대로
   C. 세이브 — 구역 밖 저장값은 home 폴백 + report(SUBZONE) · 구역 안 저장값은 정확 유지 · 기존 defs 하위 호환
   D. 소스 배선 — 바닥 오버레이(fill/border/grid) · polygonOffset · 지연 격자 · game.js placementZones 훅
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const plSrc = read('js/placement.js');
const gameSrc = read('js/game.js');
const P = await import(url.pathToFileURL(path.join(root, 'js', 'placement.js')).href);
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);

const REG_HOME = { x: -10.825, z: 11.01, rot: 0 };
const ISL_HOME = { x: -8.6, z: 7.42, rot: 0 };
const REG_WD = { w: 0.99, d: 0.54 };
const ISL_WD = { w: 2.24, d: 1.44 };

/* ================= A. 구역 상수 ================= */
test('A1. PLACE_ZONES — 경계 z=10.0 · 두 구역 비중복 · 스타터룸 실내(x -17~0.80 · z 4.35~13.5)와 정확히 일치 (PR #54 x2 -4.9→0.80)', () => {
  const { counter, display } = P.PLACE_ZONES;
  assert.equal(P.PLACE_ZONE_SPLIT_Z, 10.0);
  assert.deepEqual([counter.x1, counter.x2, counter.z1, counter.z2], [-17.0, 0.8, 10.0, 13.5]);
  assert.deepEqual([display.x1, display.x2, display.z1, display.z2], [-17.0, 0.8, 4.35, 10.0]);
  assert.equal(counter.x2, Layout.F1_STARTER_EAST_X, '구역 동측 끝 = 스타터룸 동벽 서면 0.80 (layout 단일 출처)');
  // 겹침 0 — 경계선 z=10.0 에서 맞닿기만 한다
  assert.equal(P.rectsOverlap(counter, display, 0), false, '두 구역은 서로 겹치지 않는다');
  assert.equal(display.z2, counter.z1);
  // 면적 — 합이 스타터룸 실내 면적(17.8 × 9.15 = 162.87㎡)과 0.001㎡ 오차 이내 (PR #54: 12.1 → 17.8m)
  const area = (r) => (r.x2 - r.x1) * (r.z2 - r.z1);
  assert.ok(Math.abs(area(counter) - 62.30) < 1e-9);
  assert.ok(Math.abs(area(display) - 100.57) < 1e-9);
  assert.ok(Math.abs(area(counter) + area(display) - 17.8 * 9.15) < 1e-9);
  // 해금 1단계 구역(F1_STAGE_ZONES[1]) 안에 100% 포함
  const s1 = Layout.F1_STAGE_ZONES[1][0];
  assert.ok(counter.x1 >= s1.x1 && counter.x2 <= s1.x2 && counter.z1 >= s1.z1 && counter.z2 <= s1.z2);
  assert.ok(display.x1 >= s1.x1 && display.x2 <= s1.x2 && display.z1 >= s1.z1 && display.z2 <= s1.z2);
  assert.equal(P.PLACE_REASON.SUBZONE, '허용 구역 밖');
});

test('A2. 기본 배치 2종 — 계산대 홈은 카운터 존 안, 아일랜드 홈은 설치 구역 안(서로 반대 구역에는 없음)', () => {
  assert.equal(P.inSubzone('register', REG_HOME.x, REG_HOME.z, 0, REG_WD.w, REG_WD.d), true, '계산대 기본 자리 = 카운터 존');
  assert.equal(P.inSubzone('register', ISL_HOME.x, ISL_HOME.z, 0, REG_WD.w, REG_WD.d), false, '계산대 기본 자리는 설치 구역 밖');
  assert.equal(P.inSubzone('shelf', ISL_HOME.x, ISL_HOME.z, 0, ISL_WD.w, ISL_WD.d), true, '아일랜드 기본 자리 = 설치 구역');
  assert.equal(P.inSubzone('shelf', REG_HOME.x, REG_HOME.z, 0, ISL_WD.w, ISL_WD.d), false, '아일랜드 기본 자리는 카운터 존 밖');
  // 실제 콜라이더 발자국(PR #48 실측값)으로도 동일
  const regFp = P.footprintAABB(-10.825, 11.01, 0.99, 0.54, 0);
  assert.ok(Math.abs(regFp.z1 - 10.74) < 1e-9 && Math.abs(regFp.z2 - 11.28) < 1e-9);
  assert.equal(P.rectInsideRect(regFp, P.PLACE_ZONES.counter, P.PLACE_ZONE_PAD), true);
  const islFp = P.footprintAABB(-8.6, 7.42, 2.24, 1.44, 0);
  assert.ok(Math.abs(islFp.z1 - 6.7) < 1e-9 && Math.abs(islFp.z2 - 8.14) < 1e-9);
  assert.equal(P.rectInsideRect(islFp, P.PLACE_ZONES.display, P.PLACE_ZONE_PAD), true);
});

test('A3. 경계 판정 — 계산대 rot0 은 중심 z≥10.29 부터, 아일랜드 rot0 은 중심 z≤9.26 까지', () => {
  // 계산대 rot 0: 발자국 z = 중심 ± 0.27 → 중심 10.30 은 z1=10.03 ≥ 10.02 통과 / 중심 10.25 는 z1=9.98 거절
  assert.equal(P.inSubzone('register', -8.0, 10.30, 0, REG_WD.w, REG_WD.d), true);
  assert.equal(P.inSubzone('register', -8.0, 10.25, 0, REG_WD.w, REG_WD.d), false);
  // 계산대 rot 1(90°): 발자국 깊이 0.99 → 중심 10.50 은 z1=10.005 거절 / 10.55 는 z1=10.055 통과
  assert.equal(P.inSubzone('register', -8.0, 10.50, 1, REG_WD.w, REG_WD.d), false);
  assert.equal(P.inSubzone('register', -8.0, 10.55, 1, REG_WD.w, REG_WD.d), true);
  // 아일랜드 rot 0: 발자국 z = 중심 ± 0.72 → 중심 9.25 는 z2=9.97 ≤ 9.98 통과 / 9.30 은 z2=10.02 거절
  assert.equal(P.inSubzone('shelf', -8.0, 9.25, 0, ISL_WD.w, ISL_WD.d), true);
  assert.equal(P.inSubzone('shelf', -8.0, 9.30, 0, ISL_WD.w, ISL_WD.d), false);
  // 동벽 내면(0.80) 경계 — x2 ≤ 0.78 여야 통과 (PR #54: -4.9 → 0.80)
  assert.equal(P.inSubzone('register', -5.45, 11.5, 0, REG_WD.w, REG_WD.d), true);
  assert.equal(P.inSubzone('register', -5.40, 11.5, 0, REG_WD.w, REG_WD.d), true, 'PR #54: 구 동벽(-4.9) 자리도 이제 카운터 존 안');
  assert.equal(P.inSubzone('register', 0.25, 11.5, 0, REG_WD.w, REG_WD.d), true, 'PR #54: 새 동측 끝(0.26 ≤ 0.78) 통행 가능');
  assert.equal(P.inSubzone('register', 0.30, 11.5, 0, REG_WD.w, REG_WD.d), false, 'PR #54: 새 동벽 내면(0.80) 밖은 거절');
  assert.equal(P.inSubzone('shelf', 0.0, 7.0, 0, ISL_WD.w, ISL_WD.d), false, '아일랜드 폭 2.24 → 중심 x 0.0 은 x2=1.12 로 동벽 밖');
  assert.equal(P.inSubzone('shelf', -0.4, 7.0, 0, ISL_WD.w, ISL_WD.d), true, '아일랜드 중심 x -0.4 → x2=0.72 ≤ 0.78 통과');
});

test('A4. zoneTintState · subzoneSpecForKind · 안내/거절 문구(지윤 님 스펙 고정)', () => {
  assert.deepEqual(P.zoneTintState(null), { allowed: null, counter: 'normal', display: 'normal' });
  assert.deepEqual(P.zoneTintState('register'), { allowed: 'counter', counter: 'allowed', display: 'forbidden' });
  assert.deepEqual(P.zoneTintState('shelf'), { allowed: 'display', display: 'allowed', counter: 'forbidden' });
  const r = P.subzoneSpecForKind('register');
  assert.equal(r.zone, 'counter'); assert.equal(r.rect, P.PLACE_ZONES.counter);
  const s = P.subzoneSpecForKind('shelf');
  assert.equal(s.zone, 'display'); assert.equal(s.rect, P.PLACE_ZONES.display);
  assert.equal(P.subzoneSpecForKind('other'), null);
  assert.equal(P.PLACE_SUBZONE.register.label, '계산대는 카운터 존(앞쪽)에 놓을 수 있어요');
  assert.equal(P.PLACE_SUBZONE.register.reject, '계산대는 앞쪽 카운터 존에 배치할 수 있어요');
  assert.equal(P.PLACE_SUBZONE.shelf.label, '매대는 설치 구역(안쪽)에 놓을 수 있어요');
  assert.equal(P.PLACE_SUBZONE.shelf.reject, '매대는 안쪽 설치 구역에 배치할 수 있어요');
});

/* ================= B. evaluatePlacement 확장 ================= */
const GRID = { nx: 40, nz: 40, x1: -10, z1: -10, cell: 0.5 };
const R = 0.26;
const ZONE = [{ x1: -9, x2: 9, z1: -9, z2: 9 }];
const SUB_COUNTER = { x1: -9, x2: 9, z1: 0, z2: 9 };
const SUB_DISPLAY = { x1: -9, x2: 9, z1: -9, z2: 0 };
const REG = { w: 0.99, d: 0.54 };
const ISL = { w: 2.24, d: 1.44 };
const emptyBase = () => new Uint8Array(GRID.nx * GRID.nz);
const opts = (over = {}) => ({
  unit: REG, x: 0, z: 3, rot: 0, colliders: [], zones: ZONE, grid: GRID, radius: R,
  blocked: emptyBase(), anchors: [{ x: 0, z: 4 }], otherAnchors: [], door: { x: 0, z: 8 },
  subzone: SUB_COUNTER, subzoneReason: P.PLACE_SUBZONE.register.reject, ...over,
});

test('B1. 계산대 — 카운터 존 안은 OK, 설치 구역(안쪽)으로 가면 SUBZONE 거절(사유 문구 포함)', () => {
  const ok = P.evaluatePlacement(opts());
  assert.equal(ok.valid, true); assert.equal(ok.code, 'OK');
  const bad = P.evaluatePlacement(opts({ z: -3 }));
  assert.equal(bad.valid, false);
  assert.equal(bad.code, 'SUBZONE');
  assert.equal(bad.reason, '계산대는 앞쪽 카운터 존에 배치할 수 있어요');
  assert.ok(bad.rect && Math.abs(bad.rect.z2 - (-2.73)) < 1e-9, '발자국 rect 도 함께 돌려준다');
});

test('B2. 아일랜드 매대 — 설치 구역(안쪽) 안은 OK, 카운터 존(앞쪽)으로 가면 SUBZONE 거절', () => {
  const base = { unit: ISL, subzone: SUB_DISPLAY, subzoneReason: P.PLACE_SUBZONE.shelf.reject, anchors: [{ x: 0, z: -2 }] };
  const ok = P.evaluatePlacement(opts({ ...base, z: -4 }));
  assert.equal(ok.valid, true); assert.equal(ok.code, 'OK');
  const bad = P.evaluatePlacement(opts({ ...base, z: 4 }));
  assert.equal(bad.valid, false);
  assert.equal(bad.code, 'SUBZONE');
  assert.equal(bad.reason, '매대는 안쪽 설치 구역에 배치할 수 있어요');
});

test('B3. 검사 순서 — BOUNDS → ZONE → SUBZONE → OVERLAP → ANCHOR → PATH (기존 검사 전부 유지)', () => {
  // 해금 구역 밖이면 subzone 보다 ZONE 이 먼저
  assert.equal(P.evaluatePlacement(opts({ x: 9.5, z: -3 })).code, 'ZONE');
  // 잘못된 구역 + 벽 겹침이어도 SUBZONE 이 먼저
  const wall = { x1: -0.6, x2: 0.6, z1: -3.5, z2: -2.5 };
  assert.equal(P.evaluatePlacement(opts({ z: -3, colliders: [wall] })).code, 'SUBZONE');
  // 올바른 구역이면 기존 검사가 그대로 동작 — OVERLAP
  const ov = P.evaluatePlacement(opts({ colliders: [{ x1: -0.6, x2: 0.6, z1: 2.5, z2: 3.5 }] }));
  assert.equal(ov.code, 'OVERLAP'); assert.equal(ov.reason, P.PLACE_REASON.OVERLAP);
  // ANCHOR — 손님 자리 막힘
  const an = P.evaluatePlacement(opts({ colliders: [{ x1: 0.6, x2: 1.6, z1: 3.8, z2: 4.4 }], anchors: [{ x: 1.0, z: 4.0 }] }));
  assert.equal(an.code, 'ANCHOR');
  // PATH — 합성 복도(PR #48 B3 와 같은 조건)는 subzone 없이 기존처럼 PATH
  const g = { nx: 12, nz: 12, x1: -3, z1: -3, cell: 0.5 };
  const base = new Uint8Array(g.nx * g.nz);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const x = g.x1 + (i + 0.5) * g.cell, z = g.z1 + (j + 0.5) * g.cell;
    if (Math.abs(x) > 0.8 && z < 1.5) base[j * g.nx + i] = 1;
  }
  const blocked = P.evaluatePlacement({ unit: { w: 2.4, d: 0.6 }, x: 0, z: -0.25, rot: 0, colliders: [], zones: [{ x1: -2.5, x2: 2.5, z1: -2.5, z2: 2.5 }], grid: g, radius: R, blocked: base, anchors: [{ x: 0, z: -1 }], otherAnchors: [], door: { x: 0, z: 2.25 } });
  assert.equal(blocked.code, 'PATH');
});

test('B4. subzone 미지정(또는 null) — PR #48 기존 호출/테스트 동작 그대로', () => {
  const o = opts({ subzone: undefined, subzoneReason: undefined });
  delete o.subzone; delete o.subzoneReason;
  assert.equal(P.evaluatePlacement(o).code, 'OK');
  assert.equal(P.evaluatePlacement(opts({ subzone: null, z: -3 })).code, 'OK', 'subzone 없으면 구역 제한 없음');
});

/* ================= C. 세이브 ================= */
const DEFS = [
  { id: 'reg:c_bo_lum', home: REG_HOME, ...REG_WD, zone: P.PLACE_ZONES.counter },
  { id: 'shelf:bo_lum_island', home: ISL_HOME, ...ISL_WD, zone: P.PLACE_ZONES.display },
];

test('C1. 구역 밖 저장값(계산대를 설치 구역에 저장 / 매대를 카운터 존에 저장) → home 폴백 + report SUBZONE', () => {
  const report = [];
  const out = P.resolvePlacementSave({ v: 1, units: {
    'reg:c_bo_lum': { x: -8.6, z: 8.0, rot: 0 },          // 설치 구역 안 → 계산대 금지
    'shelf:bo_lum_island': { x: -9.0, z: 11.5, rot: 1 },   // 카운터 존 안 → 매대 금지
  } }, DEFS, report);
  assert.deepEqual(out['reg:c_bo_lum'], REG_HOME, '계산대는 기본 자리로 폴백');
  assert.deepEqual(out['shelf:bo_lum_island'], ISL_HOME, '매대는 기본 자리로 폴백');
  assert.equal(report.length, 2);
  assert.deepEqual(report.map((r) => r.code), ['SUBZONE', 'SUBZONE']);
  assert.equal(report[0].id, 'reg:c_bo_lum');
  assert.equal(report[1].id, 'shelf:bo_lum_island');
});

test('C2. 구역 안 저장값은 정확히 유지(격자 재스냅 없음) · 구역 밖 유닛만 폴백', () => {
  const report = [];
  const out = P.resolvePlacementSave({ v: 1, units: {
    'reg:c_bo_lum': { x: -6.75, z: 11.5, rot: 0 },         // PR #48 검증에서 실제 이동한 계산대 자리 → 카운터 존 안
    'shelf:bo_lum_island': { x: -10.0, z: 6.0, rot: 1 },   // 설치 구역 안 90° 회전
  } }, DEFS, report);
  assert.deepEqual(out['reg:c_bo_lum'], { x: -6.75, z: 11.5, rot: 0 });
  assert.deepEqual(out['shelf:bo_lum_island'], { x: -10.0, z: 6.0, rot: 1 });
  assert.equal(report.length, 0);
  // 매대만 구역 밖 — 그 유닛만 폴백
  const rep2 = [];
  const out2 = P.resolvePlacementSave({ v: 1, units: {
    'reg:c_bo_lum': { x: -6.75, z: 11.5, rot: 0 },
    'shelf:bo_lum_island': { x: -8.6, z: 11.0, rot: 0 },
  } }, DEFS, rep2);
  assert.deepEqual(out2['reg:c_bo_lum'], { x: -6.75, z: 11.5, rot: 0 });
  assert.deepEqual(out2['shelf:bo_lum_island'], ISL_HOME);
  assert.deepEqual(rep2.map((r) => r.id), ['shelf:bo_lum_island']);
});

test('C3. 구세이브 호환 — placement 없음·zone 없는 기존 defs 는 PR #48 과 완전히 동일', () => {
  const legacy = [{ id: 'reg:c_bo_lum', home: REG_HOME }, { id: 'shelf:bo_lum_island', home: ISL_HOME }];
  const none = P.resolvePlacementSave(undefined, legacy);
  assert.deepEqual(none['reg:c_bo_lum'], REG_HOME);
  assert.deepEqual(none['shelf:bo_lum_island'], ISL_HOME);
  // zone 없는 defs 에는 설치 구역 저장값도 그대로 유지(하위 호환)
  const kept = P.resolvePlacementSave({ units: { 'shelf:bo_lum_island': { x: -9, z: 11.5, rot: 1 } } }, legacy);
  assert.deepEqual(kept['shelf:bo_lum_island'], { x: -9, z: 11.5, rot: 1 });
  // 깨진 값은 report 없이 home
  const rep = [];
  const bad = P.resolvePlacementSave({ units: { 'reg:c_bo_lum': { x: 'NaN', z: null, rot: 9 } } }, DEFS, rep);
  assert.deepEqual(bad['reg:c_bo_lum'], REG_HOME);
  assert.equal(rep.length, 0, '값 자체가 깨진 경우는 SUBZONE report 가 아니다');
});

/* ================= D. 소스 배선 ================= */
test('D1. 바닥 오버레이 — 구역당 fill+border 2메시 · polygonOffset · 격자 지연 · 1F 층 그룹 추종', () => {
  assert.match(plSrc, /group\.name = 'placement-zones'/);
  assert.match(plSrc, /name = 'placement-zone-fill:' \+ id/);
  assert.match(plSrc, /name = 'placement-zone-border:' \+ id/);
  assert.match(plSrc, /name = 'placement-zone-grid:' \+ id/);
  assert.match(plSrc, /polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2/);
  assert.match(plSrc, /polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3/);
  assert.match(plSrc, /const host = \(W\.floorGroups && W\.floorGroups\['1F'\]\) \|\| scene;/);
  assert.match(plSrc, /state\.zones = z;\n    return z;/);
  assert.match(plSrc, /for \(const id of \['counter', 'display'\]\) \{/);
  // 격자는 zoneGrid() 안에서만 만들고 처음엔 숨김(지연 생성)
  assert.match(plSrc, /function zoneGrid\(id\) \{\n    const z = ensureZones\(\);\n    if \(z\.grids\[id\]\) return z\.grids\[id\];/);
  assert.match(plSrc, /lines\.visible = false;/);
  assert.match(plSrc, /const grid = st === 'allowed' \? zoneGrid\(id\) : z\.grids\[id\];/);
  // 상시 생성 + 틴트 전환 지점(enter / pick / clearHold / exit)
  assert.match(plSrc, /try \{ setZoneVisual\(\); \} catch/);
  assert.match(plSrc, /state\.active = true; state\.aim = null; state\.held = null;\n    setZoneVisual\(\);/);
  assert.match(plSrc, /state\.preview = \{ x: unit\.x, z: unit\.z, rot: unit\.rot, valid: true, reason: '', code: 'OK', has: false \};\n    setZoneVisual\(\);/);
  assert.match(plSrc, /if \(state\.ghost\) state\.ghost\.group\.visible = false;\n    state\.preview = \{ x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false \};\n    if \(state\.zones\) setZoneVisual\(\);/);
  // 상수는 단일 소스(PLACE_ZONES) — 런타임·순수 함수 모두 같은 객체 사용
  assert.match(plSrc, /const r = PLACE_ZONES\[id\];/);
  assert.match(plSrc, /const sub = subzoneSpecForKind\(unit\.kind\);/);
});

test('D2. 런타임·안내 문구 — evaluate SUBZONE 전달 · 들기 토스트 · hoverInfo guide · 상태 노출', () => {
  assert.match(plSrc, /subzone: sub \? sub\.rect : null, subzoneReason: sub \? sub\.reject : undefined,/);
  assert.match(plSrc, /\$\{sub \? sub\.label \+ ' · ' : ''\}바닥을 조준해/);
  assert.match(plSrc, /note: `\$\{zoneName\} · 클릭\/E 놓기 · R 회전 · Esc 취소`, hot: true, guide/);
  assert.match(plSrc, /guide: sub \? sub\.label : null, heldZone: sub \? sub\.zone : null,/);
  assert.match(plSrc, /ctx\.toast\('배치 모드 — 계산대 → <b>카운터 존\(앞쪽\)<\/b> · 매대 → <b>설치 구역\(안쪽\)<\/b>/);
  assert.match(plSrc, /if \(fallbacks\.length\) ctx\.toast\('<b>배치 구역 변경<\/b> — 저장된 배치가 새 구역 규칙 밖이라 기본 자리로 되돌렸습니다', 'warn'\);/);
  // restore 가 zone·w·d 를 넘기고 report 를 받아 state.restoreFallbacks 에 남긴다
  assert.match(plSrc, /const defs = state\.units\.map\(\(u\) => \(\{ id: u\.id, home: u\.home, w: u\.w, d: u\.d, zone: zoneForKind\(u\.kind\) \}\)\);/);
  assert.match(plSrc, /const tr = resolvePlacementSave\(data, defs, fallbacks\);/);
  assert.match(plSrc, /state\.restoreFallbacks = fallbacks\.map\(\(f\) => f\.id\);/);
  // game.js __DEPT__ 훅
  assert.match(gameSrc, /placementZones\(\) \{ return PL \? PL\.zoneInfo\(\) : null; \},/);
  assert.match(plSrc, /serialize, restore, resetAll, stateInfo, evaluateAt, zoneInfo,/);
});
