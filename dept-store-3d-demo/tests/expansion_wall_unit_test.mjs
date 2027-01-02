/* MGD-EXPANSION-WALL-001 (Phase 1) — 미해금 가벽 봉쇄 단위 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/expansion_wall_unit_test.mjs
   A. 가벽 포인트 9개(층 6 + 1F 구역 3) 독립 해금 — 서로 따로 열림 · NEXT(다음 해금) 판정
   B. 새 게임: 1F 외 전 층 잠금 · 잠긴 레이어 게이트 · B1·B2·2F·3F~5F 가벽 콜라이더
   C. 실제 NavWorld: 새 게임 1F↔B1·광장↔B2·1F↔2F 경로 0 · 해금 즉시 복구 · 게이트 단독 방어 · 잠긴 구역 NPC 목표 거절
   D. ?master=1 전 층·전 구역 개방(가벽 0 · 게이트 전부 열림 · NEXT 0)
   E. 구세이브 호환: floors/zones 불일치 보정 · 기본값 · 멱등 · applySave 연결 · SAVE_VERSION 유지
   F. NPC 방어: elevatorRide·goTo·escapeToFreeNode 잠금 검사 소스 · 잠긴 층 목표는 길찾기 전 거절
   G. draw call 절감 구조: 1F 가림막 16개 → 2메시(단계 2·4) 병합 · 포인트별 1메시 · 새 게임 1F 가벽 메시 ≤10
   H. 2F 잠금 시 임시 천장 · B2 경사로 가벽 · 2F·B1 진입구 가벽 정의 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const layoutSrc = read('layout.js');
const storeSrc = read('store.js');
const gameSrc = read('game.js');
const floorsSrc = read('floors.js');
const actorsSrc = read('actors.js');
const pathSrc = read('pathfind.js');
const expansionSrc = read('expansion_walls.js');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const Econ = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);

const P = Layout.EXPANSION_WALL_POINTS;
const NEW_GAME = {
  floors: { '1F': true, '2F': false, '3F': false, '4F': false, '5F': false, B1: false, B2: false },
  zones: { starter: true, fashion: false, food: false, floor2: false, floor3: false, floor4: false, floor5: false, b1: false, b2: false },
  f1Unlocked: 1,
};
const ALL_OPEN = {
  floors: { '1F': true, '2F': true, '3F': true, '4F': true, '5F': true, B1: true, B2: true },
  zones: { starter: true, fashion: true, food: true, floor2: true, floor3: true, floor4: true, floor5: true, b1: true, b2: true },
  f1Unlocked: 4,
};

/* 실제 게임과 같은 방식으로 콜라이더를 세운 NavWorld (확장 가벽 + 1F 단계 가림막 + 2F 게이트) */
function buildWorld(state, opts = {}) {
  const cols = [];
  if (opts.withExpansionColliders !== false) {
    for (const p of P) {
      if (Layout.expansionWallOpen(p.id, state)) continue;
      for (const r of (Layout.EXPANSION_WALL_COLLIDERS[p.id] || [])) cols.push({ ...r, tag: 'expansion-wall-' + p.id, active: true, kind: 'expansion-wall' });
    }
  }
  const f1 = state.f1Unlocked || 1;
  if (opts.withStageBarriers !== false) {
    for (const b of Layout.F1_STAGE_BARRIERS) {
      if (f1 < b.until) cols.push({ x1: b.rect[0], x2: b.rect[1], z1: b.rect[2], z2: b.rect[3], floor: 0, tag: 'f1stage-barrier-' + b.id, active: true });
    }
  }
  // floor2-gate · partition-stairs 콜라이더: 2027-01-02 PR #42 — B1·2F 둘 다 잠금이면 웰이 대리석 슬래브로 덮인 평평한 바닥이라
  //   게임(expansion_walls.applyColliders)이 끄고, B1 만 열고 2F 가 잠길 때만(gateOn) 켜진다.
  //   이 테스트 세계는 B1 이 잠금인 상태만 다루므로 게이트 콜라이더를 세우지 않는다(실제 Day-1 월드와 동일).
  const nav = new PF.NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => Layout.f1StageGate(x, z, f1);
  nav.layerGate = (ly) => Layout.expansionLayerOpen(ly, state);
  nav.rebuild(cols);
  return nav;
}
const layersOf = (p) => p ? [...new Set(p.map((q) => q.layer))] : null;

/* ================= A. 가벽 포인트 ================= */
test('A1. 가벽 포인트 9개 — 층 6(B1·B2·2F·3F·4F·5F) + 1F 구역 3(s2·s3·s4) 독립 ID', () => {
  assert.equal(P.length, 9);
  assert.equal(new Set(P.map((p) => p.id)).size, 9, '가벽 ID 고유');
  const floors = P.filter((p) => p.kind === 'floor').map((p) => p.id).sort();
  assert.deepEqual(floors, ['floor:2F', 'floor:3F', 'floor:4F', 'floor:5F', 'floor:B1', 'floor:B2']);
  const zones = P.filter((p) => p.kind === 'zone').map((p) => p.id).sort();
  assert.deepEqual(zones, ['zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4']);
  for (const p of P) assert.ok(Layout.EXPANSION_WALL_PANELS[p.id], p.id + ' 시각 스펙');
  // 2027-01-02 PR #54 — 경계 벽 11개(두께 0.30m): 2개(until 2)=zone:1f-s2(뒤 1자 벽 s2-back + 서측 외곽 s2-west-outer) · 2개(until 3)=zone:1f-s3(s3-west·s3-front) · 7개(until 4)=s4 4장 + 북측 외곽선 3장(s2-north-top·s3-north·s4-north)
  const until2 = Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 2).length;
  const until3 = Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 3).length;
  const until4 = Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 4).length;
  assert.equal(Layout.F1_STAGE_BARRIERS.length, 11);
  assert.equal(until2, 2); assert.equal(until3, 2); assert.equal(until4, 7);
  const B = (id) => Layout.F1_STAGE_BARRIERS.find((b) => b.id === id);
  // 2027-01-02 PR #54 — s2-east(구 동벽) · s2-center(구 복도 막이) 삭제: s3-west 가 Day 1~2 스타터룸 동벽을 겸하고, 복도는 스타터룸 실내가 됐다
  assert.equal(B('s2-east'), undefined, 's2-east 삭제(s3-west 로 일원화)');
  assert.equal(B('s2-center'), undefined, 's2-center 삭제(복도 = 스타터룸 실내)');
  // 2027-01-02 PR #43 2차 — 로비 동쪽 끝 봉쇄 s4-east-cap: s4-front 동단(x 11.20) → 1F 동측 외벽 내면(x 17.55) · z 13.20~13.50 · until 4
  const cap = B('s4-east-cap');
  assert.ok(cap && cap.until === 4); assert.deepEqual(cap.rect, [11.20, 17.55, 13.20, 13.50]);
  assert.equal(cap.rect[0], B('s4-front').rect[1], 's4-front 동면 = s4-east-cap 서면 (빈틈 0)');
  assert.equal(cap.rect[1], Layout.EAST_WALL_FACE['1F'], 's4-east-cap 동면 = 1F 동측 외벽 내면 (빈틈 0)');
  assert.equal(cap.rect[3], 13.50, '남면 z=13.50 한 줄');
  // PR #54 — 파사드 한 줄 x 0.80~17.55 (서단 = 스타터룸 동벽 모서리 = s3-front 서단)
  assert.ok(Layout.F1_FRONT_FACADE && Layout.F1_FRONT_FACADE.x1 === 0.80 && Layout.F1_FRONT_FACADE.x2 === 17.55 && Layout.F1_FRONT_FACADE.z1 === 13.20 && Layout.F1_FRONT_FACADE.z2 === 13.50, '파사드 한 줄 상수(PR #54: x1 0.80)');
  assert.equal(Layout.F1_STARTER_EAST_X, 0.80, '스타터룸 동측 기준선 상수');
  assert.equal(Layout.F1_EAST_WALL_FACE, 1.10, '동벽 동면 = 0.80 + 0.30');
  const s3west = B('s3-west'), northTop = B('s2-north-top'), back0 = B('s2-back'), s3north = B('s3-north'), s4north = B('s4-north');
  // 스타터룸 동벽 = s3-west (x 0.80~1.10 · z 2.50~13.20 · until 3) — 3단계 전까지 x>0.80 완전 차단
  assert.deepEqual(s3west.rect, [0.80, 1.10, 2.50, 13.20]);
  assert.equal(s3west.until, 3, 's3-west 는 3단계에서만 철거');
  assert.equal(s3west.rect[0], Layout.F1_STARTER_EAST_X, 's3-west 서면 = 스타터룸 동벽 기준선 0.80');
  assert.equal(s3west.rect[0], Layout.F1_FRONT_FACADE.x1, 's3-west 서면 = 파사드 서단 0.80');
  assert.equal(s3west.rect[3], 13.20, 's3-west 남단 z2=13.20 = 전면 벽 북면');
  // s2-back — x -17.55~0.80 (폭 18.35m) 1자 직선 · 동단 = s3-west 서면(빈틈·겹침 0) · until 2 (2단계에서 철거 → 밴드 z 2.50~4.05 개방, 3단계(x>0.80)는 그대로)
  assert.deepEqual(back0.rect, [-17.55, 0.80, 4.05, 4.35]);
  assert.equal(back0.until, 2, 's2-back: 2단계에서 철거(2단계 직사각형 밴드를 연다)');
  assert.equal(back0.rect[1], s3west.rect[0], 's2-back 동단 = s3-west 서면 (빈틈·겹침 0)');
  assert.equal(B('s2-west-outer').until, 2);
  assert.equal(s3west.rect[2], 2.50, 's3-west 북단 z1=2.50 = s3-north 남면');
  // 북측 외곽선 3장 — z 2.20~2.50 · x -17.55~11.20 · 전부 until 4 (1F 완료 전까지 뒤쪽 홀 z<2.20 이 열리지 않는다)
  assert.deepEqual(northTop.rect, [-17.55, 0.80, 2.20, 2.50]);
  assert.deepEqual(s3north.rect, [0.80, 7.00, 2.20, 2.50]);
  assert.deepEqual(s4north.rect, [7.00, 11.20, 2.20, 2.50]);
  for (const b of [northTop, s3north, s4north]) assert.equal(b.until, 4, b.id + ' 북측 외곽선은 until 4');
  assert.equal(northTop.rect[1], s3west.rect[0], 's2-north-top 동단 = s3-west 서면 (겹침 0 · 틈 0)');
  assert.equal(s3north.rect[3], s3west.rect[2], 's3-north 남면 z=2.50 = s3-west 북단 (겹침 0 · 틈 0)');
  assert.equal(s3north.rect[1], s4north.rect[0], 's3-north 동면 = s4-north 서면');
  assert.equal(s3north.rect[0], northTop.rect[1], 's2-north-top 동면 = s3-north 서면');
  // 전면 벽 3장 남면 z=13.50 한 줄(s3-front·s4-front·s4-east-cap) · 세로 벽(s3-west·s4-divider·s4-east) 남단 z2=13.20(전면 벽 북면에 빈틈 0)
  assert.deepEqual(B('s3-front').rect, [0.80, 7.00, 13.20, 13.50]);
  assert.deepEqual(B('s4-front').rect, [7.00, 11.20, 13.20, 13.50]);
  assert.equal(B('s3-front').rect[0], Layout.F1_STARTER_EAST_X, 's3-front 서단 = 스타터룸 동벽 기준선 0.80');
  assert.equal(B('s4-divider').rect[3], 13.20); assert.equal(B('s4-east').rect[3], 13.20);
  assert.equal(B('s3-front').rect[1], B('s4-front').rect[0], 's3-front 동면 = s4-front 서면 (빈틈 0)');
  assert.equal(B('s4-front').rect[1], B('s4-east').rect[1], 's4-front 동면 = s4-east 동면');
  // 다른 until 그룹끼리 몸통이 겹치지 않는다(기하 겹침 0) — 단 PR #51 서쪽 모서리 키잉(s2-west-outer ↔ s2-back/s2-north-top: x 0.135m 겹침)만 예외
  const rectsOverlap = (a, b) => a[0] < b[1] - 1e-9 && a[1] > b[0] + 1e-9 && a[2] < b[3] - 1e-9 && a[3] > b[2] + 1e-9;
  for (const a of Layout.F1_STAGE_BARRIERS) for (const b of Layout.F1_STAGE_BARRIERS) {
    if (a === b || a.until === b.until) continue;
    if (!rectsOverlap(a.rect, b.rect)) continue;
    if (a.id === 's2-west-outer' || b.id === 's2-west-outer') {
      const w = a.id === 's2-west-outer' ? a : b, o = a.id === 's2-west-outer' ? b : a;
      const ox = Math.min(w.rect[1], o.rect[1]) - Math.max(w.rect[0], o.rect[0]);
      assert.ok(ox > 0 && ox <= 0.135 + 1e-9 && Math.abs(o.rect[0] - Layout.F1_WEST_OUTER) < 1e-9, 'PR #51 서쪽 모서리 키잉만 허용: ' + a.id + '∩' + b.id + ' ox=' + ox.toFixed(3));
      continue;
    }
    assert.equal(rectsOverlap(a.rect, b.rect), false, a.id + '(' + a.until + ') ∩ ' + b.id + '(' + b.until + ') = 0');
  }
  // 2027-01-02 PR #51 사진 2 유지: s2-west-outer 를 1F 외벽 필라스터 면(x=-17.415)에 일치 — 외벽 두께 안으로 0.135m 겹침(틈 0 · 돌출 0), s2-back 서단 = 외벽 안쪽 면(-17.55)
  const westWall = B('s2-west-outer');
  assert.deepEqual(westWall.rect, [-17.715, -17.415, 2.20, 13.50]);
  assert.equal(westWall.rect[1], Layout.F1_WEST_PILASTER_FACE, 's2-west-outer 동면 = 서벽 필라스터 바깥 면(-17.415)');
  assert.equal(westWall.rect[0], Layout.F1_WEST_WALL_FACE, 's2-west-outer 서면(-17.715)');
  assert.equal(Layout.F1_WEST_OUTER, -17.55, '1F 서측 외벽 안쪽 면 = L.floor.x1');
  assert.ok(Math.abs((westWall.rect[1] - westWall.rect[0]) - Layout.F1_WALL_T) < 1e-9 && Math.abs((westWall.rect[1] - westWall.rect[0]) - 0.30) < 1e-9, '두께 0.30 유지');
  assert.ok(westWall.rect[0] < Layout.F1_WEST_OUTER && westWall.rect[1] > Layout.F1_WEST_OUTER, 's2-west-outer 가 외벽 안쪽 면을 0.135m 물고 겹침(외벽과 틈 0)');
  assert.equal(Math.round((westWall.rect[1] - Layout.F1_WEST_OUTER) * 1e3) / 1e3, 0.135, '필라스터 돌출 0.135m = 벽 두께 안으로 겹친 깊이');
  assert.equal(back0.rect[0], Layout.F1_WEST_OUTER, 's2-back 서단 = 외벽 안쪽 면(-17.55)');
  assert.equal(northTop.rect[0], Layout.F1_WEST_OUTER, 's2-north-top 서단 = 외벽 안쪽 면(-17.55)');
  assert.ok(westWall.rect[0] < back0.rect[0] && back0.rect[0] < westWall.rect[1], 's2-back 서단이 s2-west-outer 몸통 안에 0.135m 겹침(모서리 틈 0)');
  assert.ok(Math.abs(Layout.F1_WEST_PILASTER_FACE - (Layout.F1_WEST_OUTER + 0.135)) < 1e-9, '필라스터 면 = 외벽 안쪽 면 + 0.135');
  assert.equal(Layout.EXPANSION_WALL_PANELS['zone:1f-s2'].until, 2);
  assert.equal(Layout.EXPANSION_WALL_PANELS['zone:1f-s3'].until, 3);
  assert.equal(Layout.EXPANSION_WALL_PANELS['zone:1f-s4'].until, 4);
  // 1자 오픈 매장 정면(남측 z=13.5 · 전면 x -17.0~0.80) 앞에는 경계 벽 0 (LUMIÈRE 0% 가림)
  assert.equal(Layout.F1_STAGE_BARRIERS.filter((b) => { const cx = (b.rect[0] + b.rect[1]) / 2; return cx > -17.0 && cx < 0.80 && b.rect[2] > 11.45; }).length, 0);
  // 로비에서 매장 안을 가로질러 보이는 경계 벽면은 s2-back 1장뿐 — PR #54: x -17.55~0.80 폭 18.35m 1자 직선(서단 = 1F 외벽 안쪽 면 · 동단 = s3-west 서면)
  const backWalls = Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 2 && b.rect[2] > 3.9 && (b.rect[0] + b.rect[1]) / 2 > -17.0 && (b.rect[0] + b.rect[1]) / 2 < 0.80);
  assert.equal(backWalls.length, 1); assert.equal(backWalls[0].id, 's2-back');
  assert.deepEqual(backWalls[0].rect, [-17.55, 0.80, 4.05, 4.35]);
});

test('A2. 층별 독립 개폐 — B1만 열어도 2F·B2·3F~5F는 잠김 (서로 따로 열림)', () => {
  const st = { ...NEW_GAME, floors: { ...NEW_GAME.floors, B1: true }, zones: { ...NEW_GAME.zones, b1: true } };
  const o = (id) => Layout.expansionWallOpen(id, st);
  assert.equal(o('floor:B1'), true);
  for (const id of ['floor:B2', 'floor:2F', 'floor:3F', 'floor:4F', 'floor:5F']) assert.equal(o(id), false, id + ' 는 따로 잠김');
  // 2F만 열기
  const st2 = { ...NEW_GAME, floors: { ...NEW_GAME.floors, '2F': true }, zones: { ...NEW_GAME.zones, floor2: true }, f1Unlocked: 4 };
  assert.equal(Layout.expansionWallOpen('floor:2F', st2), true);
  assert.equal(Layout.expansionWallOpen('floor:B1', st2), false);
  assert.equal(Layout.expansionWallOpen('floor:3F', st2), false);
  // 3F → 4F → 5F 체인도 각자 독립 포인트
  const st3 = { ...ALL_OPEN, floors: { ...ALL_OPEN.floors, '4F': false, '5F': false }, zones: { ...ALL_OPEN.zones, floor4: false, floor5: false } };
  assert.equal(Layout.expansionWallOpen('floor:3F', st3), true);
  assert.equal(Layout.expansionWallOpen('floor:4F', st3), false);
  assert.equal(Layout.expansionWallOpen('floor:5F', st3), false);
});

test('A3. NEXT(다음 해금) 판정 — 새 게임: 1F 뷰티 확장(s2) + B2, 1단계씩 올라감 · 잠긴 상위 층과 구분', () => {
  assert.deepEqual(Layout.expansionNextPoints(NEW_GAME), ['zone:1f-s2', 'floor:B2']);
  const s2 = { ...NEW_GAME, f1Unlocked: 2 };
  assert.deepEqual(Layout.expansionNextPoints(s2), ['zone:1f-s3', 'floor:B2']);
  const s3 = { ...NEW_GAME, f1Unlocked: 3 };
  assert.deepEqual(Layout.expansionNextPoints(s3), ['zone:1f-s4', 'floor:B2']);
  const s4 = { ...NEW_GAME, f1Unlocked: 4 };   // 1F 완료 → B1(식품관) · 2F(패션) · B2 가 다음 해금
  assert.deepEqual(Layout.expansionNextPoints(s4).sort(), ['floor:2F', 'floor:B1', 'floor:B2'].sort());
  // B1 이 열리면 B1 은 다음 목록에서 빠진다
  const b1 = { ...s4, floors: { ...s4.floors, B1: true }, zones: { ...s4.zones, b1: true } };
  assert.ok(!Layout.expansionNextPoints(b1).includes('floor:B1'));
  // 마스터 전부 열림 → NEXT 0
  assert.deepEqual(Layout.expansionNextPoints(ALL_OPEN), []);
});

/* ================= B. 새 게임 잠금 + 콜라이더 ================= */
test('B1. 새 게임 — 1F 외 모든 층 잠금 · 잠긴 레이어 게이트(1·2·7·-1·6·-2·3·4·5)', () => {
  for (const id of ['floor:B1', 'floor:B2', 'floor:2F', 'floor:3F', 'floor:4F', 'floor:5F']) assert.equal(Layout.expansionWallOpen(id, NEW_GAME), false, id);
  for (const ly of [1, 2, 7, -1, 6, -2, 3, 4, 5]) assert.equal(Layout.expansionLayerOpen(ly, NEW_GAME), false, 'layer ' + ly);
  assert.equal(Layout.expansionLayerOpen(0, NEW_GAME), true, '1F 는 항상 열림');
});

test('B2. 가벽 콜라이더 정의 — B1(입구+램프레이어7+B1하차구) · B2(입구+램프6+착지대) · 2F 엘리베이터 · 3F~5F', () => {
  const c = Layout.EXPANSION_WALL_COLLIDERS;
  assert.equal(c['floor:B1'].length, 6, 'B1 1F 입구 2 + 램프(7) 2 + B1 하차구 2');
  assert.deepEqual(c['floor:B1'].map((r) => r.floor).sort(), [-1, -1, 0, 0, 7, 7]);
  assert.ok(c['floor:B1'].some((r) => r.floor === 7 && r.x1 === 12.90 && r.x2 === 15.10), '램프 레이어 7 동측 웰');
  assert.ok(c['floor:B1'].some((r) => r.floor === 7 && r.x1 === -15.10 && r.x2 === -12.90), '램프 레이어 7 서측 웰');
  assert.equal(c['floor:B2'].length, 3);
  assert.deepEqual(c['floor:B2'].map((r) => r.floor).sort(), [-2, 0, 6]);
  assert.ok(c['floor:B2'].some((r) => r.floor === 6 && r.z1 <= 9.2 && r.z2 >= 25.6), 'B2 경사로 전체(9.2~25.6) 막음');
  assert.deepEqual(c['floor:2F'], [{ x1: -16.70, x2: -16.20, z1: -3.45, z2: -1.55, floor: 1 }]);
  for (const [f, ly] of [['floor:3F', 3], ['floor:4F', 4], ['floor:5F', 5]]) assert.equal(c[f][0].floor, ly);
  // 2027-01-02 — 1F 구역(zone:1f-s2/s3/s4) 경계 벽 콜라이더는 F1_STAGE_BARRIERS(두께 0.30m) → buildF1Stage 가 등록한다
  assert.equal(c['zone:1f-s3'], undefined, '구 3단계 빈틈 콜라이더 제거');
  assert.equal(Layout.F1_STAGE_BARRIERS.length, 11, '경계 벽 11개(PR #54: 2+2+7)');
  assert.ok(Layout.F1_STAGE_BARRIERS.every((b) => b.until === 2 || b.until === 3 || b.until === 4));
  assert.match(storeSrc, /tag: 'f1stage-barrier-' \+ b\.id/);
});

/* ================= C. 실제 NavWorld 경로 ================= */
test('C1. 새 게임 — 1F↔B1 · 광장↔B2 · 1F↔2F·B1↔2F 네 방향 모두 경로 0 · 1F 일반 경로 정상', () => {
  const nav = buildWorld(NEW_GAME);
  assert.equal(nav.findPath(0, 11, 0, 0, -10, -1), null, '1F→B1');
  assert.equal(nav.findPath(0, -10, -1, 0, 11, 0), null, 'B1→1F');
  assert.equal(nav.findPath(0, 20, 0, 0, 7.75, -2), null, '광장→B2');
  assert.equal(nav.findPath(0, 7.75, -2, 0, 20, 0), null, 'B2→광장');
  assert.equal(nav.findPath(0, 11, 0, 0, -5, 1), null, '1F→2F');
  assert.equal(nav.findPath(0, -5, 1, 0, 11, 0), null, '2F→1F');
  assert.equal(nav.findPath(0, 11, -1, 0, -5, 1), null, 'B1→2F');
  const ok = nav.findPath(0, 18, 0, -6.75, 14.25, 0);
  assert.ok(ok && ok.length >= 1, '1F 일반 경로는 유지');
  assert.ok(nav.pointFree(0, 0, 18.2, 0.3), '1F 로비 통행 유지');
  // 콜라이더 없이 레이어 게이트만으로도 잠긴 층은 막힌다(이중 방어)
  const gateOnly = buildWorld(NEW_GAME, { withExpansionColliders: false, withStageBarriers: false });
  assert.equal(gateOnly.findPath(0, 11, 0, 0, -10, -1), null, '게이트 단독 1F→B1 차단');
  assert.equal(gateOnly.findPath(0, 20, 0, 0, 7.75, -2), null, '게이트 단독 광장→B2 차단');
  assert.equal(gateOnly.findPath(0, 11, 0, 0, -5, 1), null, '게이트 단독 1F→2F 차단');
});

test('C2. 해금 즉시 경로 복구 — B1만 열면 1F↔B1(램프 7 경유) 복구 · 2F는 그대로 잠김', () => {
  const st = { ...NEW_GAME, floors: { ...NEW_GAME.floors, B1: true }, zones: { ...NEW_GAME.zones, b1: true } };
  const nav = buildWorld(st);
  // PR #54 — 1단계 잠금 상태에서는 서측 UP 계단(x -15~-13) 1F 도착지가 뒤쪽 홀(z<2.2) 쪽이라, 뒤쪽 홀↔B1 만 이어진다(뒤쪽 홀은 1단계에서 로비와 단절).
  //   동측 DOWN 계단(1F 출발 z2=13.5 남단)은 로비에서 바로 진입한다.
  const down = nav.findPath(0, 11, 0, 0, -10, -1);
  assert.ok(down && down.length && layersOf(down).includes(7), '1F→B1 램프 7 경유(동측 DOWN 계단 — 로비 쪽 출발)');
  const upNorth = nav.findPath(0, -10, -1, -8.6, -5.0, 0);
  assert.ok(upNorth && upNorth.length && layersOf(upNorth).includes(7), 'B1→1F 램프 7 경유(서측 UP 계단 → 1F 뒤쪽 홀)');
  assert.equal(nav.findPath(0, -10, -1, 0, 11, 0), null, '1단계 잠금 상태: UP 도착지(뒤쪽 홀)가 로비와 단절 → 로비 복귀 0');
  assert.equal(nav.findPath(0, 11, 0, 0, -5, 1), null, 'B1 해금만으로 2F 는 열리지 않는다');
  assert.equal(Layout.expansionLayerOpen(1, st), false);
  // 실제 게임처럼 1F 4단계 완료 후 B1 을 열면(floor:B1 선행 조건 = zone:1f-s4) 로비↔B1 왕복이 복구된다
  const st4 = { ...st, f1Unlocked: 4 };
  const nav4 = buildWorld(st4);
  const up4 = nav4.findPath(0, -10, -1, 0, 11, 0);
  assert.ok(up4 && up4.length && layersOf(up4).includes(7), '4단계+B1 해금: B1→1F 램프 7 경유 → 로비');
  assert.equal(nav4.findPath(0, 11, 0, 0, -5, 1), null, '2F 는 여전히 잠김');
});

test('C3. 해금 즉시 경로 복구 — 2F만 열면 1F↔2F(램프 2 경유) 복구 · B1·B2는 그대로 잠김', () => {
  const st = { ...NEW_GAME, f1Unlocked: 4, floors: { ...NEW_GAME.floors, '2F': true }, zones: { ...NEW_GAME.zones, floor2: true } };
  const nav = buildWorld(st);
  const up = nav.findPath(0, 11, 0, 0, -5, 1);
  const down = nav.findPath(0, -5, 1, 0, 11, 0);
  assert.ok(up && up.length && layersOf(up).includes(2), '1F→2F 램프 2 경유');
  assert.ok(down && down.length && layersOf(down).includes(2), '2F→1F 램프 2 경유');
  assert.equal(nav.findPath(0, 11, 0, 0, -10, -1), null, '2F 해금만으로 B1 은 열리지 않는다');
  assert.equal(nav.findPath(0, 20, 0, 0, 7.75, -2), null);
});

test('C4. B2만 열면 광장↔B2(경사로 6 경유) 복구 · B1·2F는 그대로 잠김', () => {
  const st = { ...NEW_GAME, floors: { ...NEW_GAME.floors, B2: true }, zones: { ...NEW_GAME.zones, b2: true } };
  const nav = buildWorld(st);
  const down = nav.findPath(20.5, 26.5, 0, 0, 7.75, -2);
  assert.ok(down && down.length && layersOf(down).includes(6), '광장→B2 경사로 6 경유');
  const up = nav.findPath(0, 7.75, -2, 20.5, 26.5, 0);
  assert.ok(up && up.length, 'B2→광장');
  assert.equal(nav.findPath(0, 11, 0, 0, -10, -1), null);
  assert.equal(nav.findPath(0, 11, 0, 0, -5, 1), null);
});

test('C5. 잠긴 구역 NPC 목표 — 미해금 명품관(3,8) 은 가벽 밖 스냅 대신 실패(null), 해금 후에만 도달', () => {
  const nav = buildWorld(NEW_GAME);
  assert.equal(nav.findPath(0, 11, 0, 3, 8, 0), null, '잠긴 명품관 서·중앙 목표 거절(가짜 도착 0)');
  assert.equal(nav.findPath(0, 11, 0, 9.0, 7.0, 0), null, '잠긴 명품관 동측 목표 거절');
  assert.equal(nav.findPath(0, 11, 0, -8.6, 3.0, 0), null, '잠긴 스타터 북측 밴드(2단계) 목표 거절');
  const nav3 = buildWorld({ ...NEW_GAME, f1Unlocked: 3 });
  assert.ok(nav3.findPath(0, 11, 0, 4.45, 10.75, 0), '3단계 해금 후 명품관 서·중앙 도달');
  assert.equal(nav3.findPath(0, 11, 0, 9.0, 7.0, 0), null, '4단계 전 명품관 동측은 여전히 거절');
});

test('C6. 1F 경계 벽 — Day 1 스타터룸(x -17.0~0.80) 동벽·뒤쪽 벽·북측 외곽선이 막고, 2·3단계는 한 칸씩만 열린다 (PR #54)', () => {
  // PR #54 — Day 1: 스타터룸 = x -17.0~0.80 · z 4.35~13.5 (17.8m 전면이 통째로 열림) · 동벽 s3-west(x 0.80~1.10 · until 3) · 뒤쪽 1자 벽 s2-back(z 4.05~4.35 · x -17.55~0.80 · until 2)
  const day1 = buildWorld(NEW_GAME);
  assert.equal(day1.pointFree(0, 0, 14.4, 0.26), true, '벽 앞 로비 통행');
  assert.equal(day1.lineFree(0, 0, 14.4, 0, 9.0, 0.30), true, 'Day 1 로비→스타터룸 직선 통행(전면 17.8m 열림)');
  assert.equal(day1.pointFree(0, 0, 13.3, 0.26), true, 'Day 1 복도 자리(z 13.3)는 이제 스타터룸 실내');
  assert.equal(day1.pointFree(0, -4.75, 13.1, 0.05), true, 'Day 1 구 s2-east 자리(-4.75, 13.1)는 매장 안 통행');
  assert.equal(day1.pointFree(0, 0.5, 8.0, 0.26), true, 'Day 1 x -4.6~0.80 도 매장 안 통행');
  assert.match(String(day1.insideCollider(0, -8.6, 4.2)), /s2-back/, 'Day 1 뒤쪽 1자 벽 s2-back(z 4.05~4.35 · x -17.55~0.80)');
  assert.match(String(day1.insideCollider(0, 0.4, 4.2)), /s2-back/, 'Day 1 s2-back 동단이 0.80까지 연장(구 복도 뒤쪽도 막힘)');
  assert.equal(day1.pointFree(0, -8.6, 3.0, 0.26), false, 'Day 1 밴드(z 2.2~4.35) 잠김');
  assert.equal(day1.pointFree(0, 0.4, 3.0, 0.26), false, 'Day 1 밴드 동측(x 0.4)도 잠김');
  assert.equal(day1.pointFree(0, -8.6, 2.1, 0.26), false, 'Day 1 북측 외곽선 s2-north-top(z 2.20~2.50) 막힘');
  assert.match(String(day1.insideCollider(0, 0.95, 8.0)), /s3-west/, 'Day 1 동벽 s3-west(x 0.80~1.10)');
  assert.equal(day1.pointFree(0, 0.95, 8.0, 0.05), false, 'Day 1 x>0.80 막힘');
  assert.ok(day1.findPath(0, 14.4, 0, 0.5, 8.0, 0), 'Day 1 로비→넓어진 동측 매장 안 경로');
  assert.equal(day1.findPath(-14.0, 15.0, 0, 0, -5.0, 0), null, 'Day 1 로비→북측 홀 우회 경로 0');
  assert.equal(day1.findPath(0, 14.4, 0, 3.0, 8.0, 0), null, 'Day 1 로비→명품관 우회 경로 0');
  assert.ok(!/s2-east|s2-center/.test(String(day1.insideCollider(0, -17.2, 8.0))), 'PR #51 Day1 서쪽 0.2m(구 벽 자리)은 매장 안 통행');
  assert.match(String(day1.insideCollider(0, -17.55, 8.0)), /s2-west-outer/, 'PR #51 s2-west-outer 서면이 -17.55(외벽 안쪽 면)에서 시작');
  assert.equal(day1.pointFree(0, -17.6, 8.0, 0.05), false, 'PR #51 s2-west-outer 몸통(x -17.715~-17.415) 막힘');

  // 2단계 — s2-back · s2-west-outer 2장만 철거: 스타터룸 + 밴드(z 2.50~4.05) 한 칸만 열리고
  //   뒤쪽 홀(z<2.20)은 s2-north-top(until 4), 오른쪽(x>0.80)은 s3-west(until 3)가 그대로 막는다
  const day2 = buildWorld({ ...NEW_GAME, f1Unlocked: 2 });
  assert.ok(!/s2-back/.test(String(day2.insideCollider(0, -8.6, 4.2))), '2단계 해금 후 s2-back 철거');
  assert.ok(!/s2-back/.test(String(day2.insideCollider(0, 0.4, 4.2))), '2단계: s2-back 동단(0.4)도 함께 철거');
  assert.equal(day2.pointFree(0, -8.6, 3.0, 0.26), true, '2단계: 뒤 북측 밴드(뷰티 코너) 열림');
  assert.ok(day2.findPath(-6.75, 14.25, 0, -11.0, 3.4, 0), '2단계 로비→향수 접근');
  assert.equal(day2.pointFree(0, -8.6, 2.1, 0.26), false, '2단계: 북측 외곽선 s2-north-top(until 4) 그대로 막힘');
  assert.match(String(day2.insideCollider(0, -8.6, 2.35)), /s2-north-top/, '2단계: s2-north-top 콜라이더 유지');
  assert.match(String(day2.insideCollider(0, 0.4, 2.35)), /s2-north-top/, '2단계: s2-north-top 동단(x 0.4) 콜라이더 유지');
  assert.equal(day2.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0), null, '2단계: 뒤쪽 홀(z<2.2) 도달 경로 0 (PR #54)');
  assert.equal(day2.pointFree(0, 0.95, 8.0, 0.26), false, '2단계: x>0.80 은 s3-west 로 막힘');
  assert.equal(day2.pointFree(0, 3.0, 8.0, 0.26), false, '2단계에서도 명품관은 여전히 잠김');

  // 2단계 명품관 전면·모서리(PR #43·#51 유지)
  assert.match(String(day2.insideCollider(0, 3.9, 13.3)), /s3-front/, '잠금 중 명품관 전면 벽 콜라이더');
  assert.equal(day2.pointFree(0, 4.6, 11.0, 0.2), false, '잠금 중 명품관 서·중앙 진입 불가');
  assert.equal(day2.pointFree(0, 3.0, 14.2, 0.2), true, '전면 벽 앞 로비(매트 앞 3m+)는 열린 통행');
  assert.match(String(day2.insideCollider(0, 0.95, 13.35)), /s3-front/, '2단계 s3-west↔s3-front 모서리 빈틈 0');
  assert.equal(day2.pointFree(0, 0.95, 13.1, 0.05), false, '2단계 s3-west 남단 콜라이더');
  assert.equal(day2.pointFree(0, 7.15, 13.35, 0.1), false, '2단계에도 s4-front 잠김');
  assert.equal(day2.pointFree(0, -11.39, 12.0, 0.26), true);
  assert.equal(day2.pointFree(0, -5.5, 8.0, 0.26), true, '1자 오픈 매장 동측 통행');
  assert.equal(day2.pointFree(0, 0.5, 8.0, 0.26), true, 'PR #54 넓어진 동측(x -4.6~0.80) 통행');
  assert.equal(day1.pointFree(0, -8.6, 12.5, 0.2), true, '기본 룸 남측(로비 쪽 열린 입구)도 열림');

  // 3단계 — s3-west · s3-front 만 철거: 명품관 서·중앙(x 0.80~7.00)이 열리고, 북측 s3-north(until 4)는 그대로 막는다
  const open3 = buildWorld({ ...NEW_GAME, f1Unlocked: 3 });
  assert.ok(!/s3-front/.test(String(open3.insideCollider(0, 3.9, 13.3))), '3단계 해금 후 명품관 전면 벽 철거');
  assert.ok(!/s3-west/.test(String(open3.insideCollider(0, 0.95, 8.0))), '3단계 해금 후 s3-west 철거');
  assert.equal(open3.pointFree(0, 4.6, 13.3, 0.1), true, '3단계 해금 후 전면 벽 자리 통행');
  assert.equal(open3.pointFree(0, 0.5, 8.0, 0.26), true, '3단계: 스타터룸 ↔ 명품관 서·중앙 이어짐');
  assert.ok(open3.findPath(4.75, 14.25, 0, 4.45, 10.75, 0), '3단계 로비→명품관 경로');
  assert.match(String(open3.insideCollider(0, 3.0, 2.35)), /s3-north/, '3단계: 북측 s3-north(until 4) 그대로 막힘');
  assert.equal(open3.findPath(4.75, 14.25, 0, 3.0, -5.0, 0), null, '3단계: 뒤쪽 홀(z<2.2) 도달 경로 0 (PR #54)');
  assert.match(String(open3.insideCollider(0, 7.15, 13.35)), /s4-front/, '3단계 s4-divider↔s4-front 모서리 빈틈 0');
  assert.match(String(open3.insideCollider(0, 7.15, 13.1)), /s4-divider/, '3단계 s4-divider 남단 콜라이더');
  assert.equal(open3.pointFree(0, 9.0, 7.0, 0.2), false, '4단계 전 명품관 동측은 잠김');

  // 2027-01-02 PR #43 2차 — 로비 동쪽 끝 봉쇄 s4-east-cap (x 11.20~17.55 · z 13.20~13.50, until 4): Day 1~3 동측 띠→북측 홀 우회 진입 차단
  assert.match(String(day1.insideCollider(0, 16.0, 13.35)), /s4-east-cap/, '1단계 로비 동쪽 끝 벽 콜라이더');
  assert.equal(day1.pointFree(0, 16.0, 13.35, 0.26), false, '1단계 동쪽 끝 벽 자리 통행 불가');
  assert.equal(day1.findPath(0, 18.0, 0, 16.5, 12.0, 0), null, '1단계 로비→동측 띠 우회 경로 0');
  assert.equal(day1.findPath(0, 18.0, 0, 0, 9.0, 0) !== null, true, '1단계 로비→매장 안(0,9)은 이제 정면으로 열림(PR #54)');
  assert.equal(day2.pointFree(0, 16.0, 13.35, 0.26), false, '2단계에도 동쪽 끝 벽 잠김');
  assert.equal(day2.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30), false, '2단계에도 로비 동쪽 끝 직선 통행은 벽에 막힘');
  assert.equal(open3.pointFree(0, 16.0, 13.35, 0.26), false, '3단계에도 동쪽 끝 벽 잠김');
  assert.equal(open3.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30), false, '3단계에도 로비 동쪽 끝 직선 통행은 벽에 막힘');
  assert.equal(day1.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30), false, '1단계 동쪽 끝 벽에 막힘');
  const open4 = buildWorld({ ...NEW_GAME, f1Unlocked: 4 });
  assert.ok(!/s4-east-cap/.test(String(open4.insideCollider(0, 16.0, 13.35))), '4단계 해금 후 동쪽 끝 벽 철거');
  assert.equal(open4.pointFree(0, 16.0, 13.35, 0.26), true, '4단계 해금 후 동쪽 끝 통행');
  assert.equal(open4.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30), true, '4단계 해금 후 동쪽 끝 직선 통행');
  assert.ok(open4.findPath(0, 18.0, 0, 16.5, 12.0, 0), '4단계 해금 후 로비→동측 띠 경로 복구');
  // 4단계(1F 완료) — 북측 외곽선 3장(s2-north-top·s3-north·s4-north)이 비로소 철거되어 뒤쪽 홀(z<2.2)과 이어진다
  assert.equal(open4.pointFree(0, -8.6, 2.1, 0.26), true, '4단계: s2-north-top 철거');
  assert.ok(open4.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0), '4단계: 로비→뒤쪽 홀(z<2.2) 경로 열림');
  assert.ok(open4.findPath(4.75, 14.25, 0, 3.0, -5.0, 0), '4단계: 명품관→뒤쪽 홀 경로 열림');
});
/* ================= D. master 모드 ================= */
test('D1. ?master=1 전 층·전 구역 개방 — 가벽 전부 열림 · 레이어 게이트 전부 열림 · NEXT 0', () => {
  for (const p of P) assert.equal(Layout.expansionWallOpen(p.id, ALL_OPEN), true, p.id);
  for (const ly of [0, 1, 2, 3, 4, 5, 6, 7, -1, -2]) assert.equal(Layout.expansionLayerOpen(ly, ALL_OPEN), true, 'layer ' + ly);
  assert.deepEqual(Layout.expansionNextPoints(ALL_OPEN), []);
  const nav = buildWorld(ALL_OPEN);
  assert.ok(nav.findPath(0, 11, 0, 0, -10, -1), 'B1 열림');
  assert.ok(nav.findPath(0, 11, 0, 0, -5, 1), '2F 열림');
  assert.ok(nav.findPath(20.5, 26.5, 0, 0, 7.75, -2), 'B2 열림');
  // master 새 게임·applyMasterState 가 실제로 전 층/구역 플래그를 세우는지 소스로 확인
  assert.match(gameSrc, /for \(const k of Object\.keys\(G\.floors\)\) G\.floors\[k\] = true;/);
  assert.match(gameSrc, /G\.zones\.starter = G\.zones\.fashion = G\.zones\.food = true;\s*\n\s*G\.zones\.floor2 = G\.zones\.floor3 = G\.zones\.floor4 = G\.zones\.floor5 = true;/);
  assert.match(gameSrc, /G\.zones\.b1 = G\.zones\.b2 = true;/);
});

/* ================= E. 구세이브 호환 ================= */
test('E1. floors/zones 없는 구세이브 → 1F 만 열림 · 기본값 안전 보정(예외 0)', () => {
  const a = Layout.normalizeExpansionFlags({ v: 1, money: 1000 });
  assert.deepEqual(a.floors, { '1F': true, '2F': false, '3F': false, '4F': false, '5F': false, B1: false, B2: false });
  assert.equal(a.zones.starter, true);
  assert.equal(a.zones.b1, false);
  assert.equal(a.zones.food, false, 'B1 계약 전 food 비활성 유지');
  const b = Layout.normalizeExpansionFlags(null);
  assert.equal(b.floors['1F'], true);
});

test('E2. floors↔zones 불일치 보정 — 하나라도 참이면 둘 다 참 (zones.floor2만 참인 세이브 등)', () => {
  // zones.floor2 만 참 (floors 없음) → floors['2F']·zones.floor2 모두 참
  const a = Layout.normalizeExpansionFlags({ zones: { floor2: true }, v: 2 });
  assert.equal(a.floors['2F'], true); assert.equal(a.zones.floor2, true);
  // floors.B1 만 참 → zones.b1·food 참
  const b = Layout.normalizeExpansionFlags({ floors: { B1: true } });
  assert.equal(b.zones.b1, true); assert.equal(b.zones.food, true); assert.equal(b.floors.B1, true);
  // zones.b1 만 참 → floors.B1 참
  const c = Layout.normalizeExpansionFlags({ zones: { b1: true } });
  assert.equal(c.floors.B1, true);
  // floors['3F'] 만 참 → zones.floor3 참 · 4F/5F 는 잠김 유지
  const d = Layout.normalizeExpansionFlags({ floors: { '3F': true } });
  assert.equal(d.zones.floor3, true); assert.equal(d.floors['4F'], false); assert.equal(d.zones.floor4, false);
  // floors.B2 참 → zones.b2 참
  const e = Layout.normalizeExpansionFlags({ floors: { B2: true } });
  assert.equal(e.zones.b2, true); assert.equal(e.floors.B2, true);
  // 보정 결과로 가벽 상태를 계산하면 2F 게이트가 열리고 B1·B2·상위는 잠김
  const st = { floors: a.floors, zones: a.zones, f1Unlocked: 2 };
  assert.equal(Layout.expansionWallOpen('floor:2F', st), true);
  assert.equal(Layout.expansionWallOpen('floor:B1', st), false);
});

test('E3. 보정 멱등 · SAVE_VERSION=2 유지 · applySave 가 normalizeExpansionFlags 를 탄다', () => {
  const d = { floors: { B1: true }, zones: { floor2: true, floor3: true } };
  const n1 = Layout.normalizeExpansionFlags(d);
  const n2 = Layout.normalizeExpansionFlags(n1);
  assert.deepEqual(n2, n1, '멱등');
  assert.equal(Econ.SAVE_VERSION, 2, 'SAVE_VERSION 유지(새 필드 0)');
  assert.match(gameSrc, /const _flags = normalizeExpansionFlags\(d\);\s*\n\s*G\.floors = _flags\.floors;\s*\n\s*G\.zones = _flags\.zones;/);
  assert.match(gameSrc, /syncExpansionWalls\(\{ skipNav: true \}\);\s*\n\s*enforceUnlockedActors\(\);/);
});

/* ================= F. NPC 방어 ================= */
test('F1. 길찾기·액터 방어 — 잠긴 층은 탐색 전 거절 · goTo/elevatorRide/escape 잠금 검사', () => {
  assert.match(pathSrc, /if \(!this\.layerOpen\(aly\) \|\| !this\.layerOpen\(bly\)\) return null;/);
  assert.match(pathSrc, /if \(!this\.inRegion\(aly, ax, az\) && startOff > 0\.75\) return null;/);
  assert.match(pathSrc, /if \(!this\.inRegion\(bly, bx, bz\) && goalOff > 0\.75\) return null;/);
  assert.match(pathSrc, /layerOpen\(ly\) \{ return !this\.layerGate \|\| !!this\.layerGate\(ly\); \}/);
  // 손님·직원 goTo: 잠긴 목적지 거절(도착 콜백 금지)
  const goToGuards = (actorsSrc.match(/if \(!_nav\.layerOpen\(_tl\) \|\| !_nav\.layerOpen\(this\.layer\)\)/g) || []).length;
  assert.ok(goToGuards >= 2, 'Customer·Staff goTo 잠금 가드 2곳');
  assert.match(actorsSrc, /if \(!nav\.layerOpen\(this\.layer\)\) \{/);
  // 엘리베이터: 잠긴 층으로는 태우지 않는다
  assert.match(gameSrc, /typeof nav !== 'undefined' && nav && typeof nav\.layerOpen === 'function' && !nav\.layerOpen\(floor\)/);
  // applySave: 잠긴 층에 남은 직원은 1F 로
  assert.match(gameSrc, /function enforceUnlockedActors\(\)/);
  assert.match(gameSrc, /if \(!a\.escapeToFreeNode\(\)\) \{ a\.layer = 0; a\.pos\.set\(0, 0, 13\.2\);/);
  // 잠긴 층에 놓였던 상자는 overflow 보관
  assert.match(gameSrc, /if \(expansionLayerOpen\(fb\.floor \|\| 0, expansionStateNow\(\)\)\) spawnFloorBox/);
});

test('F2. 액터 스크립트 정적 검사 — 잠긴 레이어 목적지는 NavWorld.findPath 단계에서 null', () => {
  const nav = buildWorld(NEW_GAME);
  assert.equal(nav.layerOpen(-1), false);
  assert.equal(nav.layerOpen(1), false);
  assert.equal(nav.layerOpen(0), true);
  assert.equal(nav.findPath(0, 11, 0, 0, -10, -1), null);
  assert.equal(nav.findPath(0, 11, 0, 0, -5, 1), null);
});

/* ================= G. draw call 절감 구조 ================= */
test('G1. 1F 가림막 16개 → 단계 배치(2·4)별 1메시 병합 · 포인트별 가벽 메시 1개(단일 아틀라스 머티리얼)', () => {
  // store.js: 가림막 16개는 콜라이더·메타만 만들고 시각 메시를 만들지 않는다
  const f1Start = storeSrc.indexOf('function buildF1Stage(');
  const f1End = storeSrc.indexOf('// ── 단계 가구 13종', f1Start);
  const seg = storeSrc.slice(f1Start, f1End);
  assert.ok(!/addBox\(/.test(seg), '가림막 개별 addBox 메시 0');
  assert.ok(!/hoardingTex\(/.test(seg), '가림막 개별 텍스처/재질 0');
  assert.equal((seg.match(/W\.addCollider\(/g) || []).length, 1, '가림막 콜라이더는 loop 1곳에서 16개');
  // expansion_walls.js: 단일 아틀라스 머티리얼 + mergeGeometries 로 포인트당 1메시
  assert.match(expansionSrc, /const mat = new THREE\.MeshStandardMaterial\(\{[\s\S]*?name: 'expansion-wall-atlas'/);
  assert.equal((expansionSrc.match(/mergeGeometries\(/g) || []).length >= 2, true, '병합 경로 존재');
  assert.match(expansionSrc, /if \(spec\.kind === 'stageBarriers'\)[\s\S]*?for \(const b of F1_STAGE_BARRIERS\)[\s\S]*?if \(b\.until !== spec\.until\) continue;[\s\S]*?addWallGeoms\(geos, b\.rect/);
  assert.match(expansionSrc, /const mesh = new THREE\.Mesh\(merged, mat\);\s*\n\s*mesh\.name = 'expansion-wall-mesh-' \+ id;/);
  // 분리 파티션 시각 메시 제거(계단 가벽은 병합 가벽이 그림)
  const partStart = storeSrc.indexOf('function buildPartitions(');
  const partEnd = storeSrc.indexOf('/* ================= MGD-006 1F A안', partStart);
  assert.ok(!/new THREE\.Mesh\(/.test(storeSrc.slice(partStart, partEnd)), '계단 파티션 개별 메시 0');
});

test('G2. 새 게임 1F 시야 가벽 메시 예산 ≤10콜 — 가림막 2(단계 2·4) + 1F 구역 1 + B1·B2·2F 각 1 + NEXT 배지 1 + 임시 천장 1 = 8', () => {
  // 새 게임(NEW_GAME)에서 잠겨 1F 에 보이는 포인트
  const shown1F = P.filter((p) => !Layout.expansionWallOpen(p.id, NEW_GAME) && Layout.EXPANSION_WALL_PANELS[p.id].floor === '1F');
  assert.deepEqual(shown1F.map((p) => p.id).sort(), ['floor:2F', 'floor:B1', 'floor:B2', 'zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4'].sort());
  const meshPerPoint = shown1F.length;                               // 포인트당 병합 메시 1개
  const badges = Layout.expansionNextPoints(NEW_GAME).filter((id) => (Layout.EXPANSION_WALL_PANELS[id].floor || '1F') === '1F').length > 0 ? 1 : 0;
  const tempCeil = 1;                                                // 2F 잠금 → 임시 천장 마감판 1장
  const total = meshPerPoint + badges + tempCeil;
  assert.equal(meshPerPoint, 6);
  assert.equal(total, 8, '새 게임 1F 가벽 draw call 예산 8 ≤ 10');
  assert.ok(total <= 10, '≤10콜');
  // 기존 1F 가림막 단독 118콜 대비: 16개 개별 메시가 2개 배치 메시로 줄어 -116콜(모듈 info 의 기준값과 일치)
  assert.match(expansionSrc, /stageBarrierDrawBefore: 118/);
});

/* ================= H. 2F 임시 천장 · B2·B1·2F 가벽 ================= */
test('H1. 2F 잠금 시 임시 천장 마감판 1장 · 2F 내부(슬래브·난간·천장·라운지) 숨김 배선', () => {
  // store.js: 2F 내부 마감 호스트 + 임시 천장 1메시(2F 잠금 시에만 표시)
  assert.match(storeSrc, /W\.floor2Decor = new THREE\.Group\(\);/);
  assert.match(storeSrc, /const tc = new THREE\.Mesh\(new THREE\.PlaneGeometry\(FW, FD\), new THREE\.MeshStandardMaterial\(\{ name: 'expansion-temp-ceiling'/);
  assert.match(storeSrc, /W\.floor2TempCeil = tc;/);
  assert.match(storeSrc, /W\.floorGroups\['2F'\]\.add\(W\.f2ContentGroup\)/);
  // floors.js: 잠긴 층은 그룹 숨김 · 2F 내부 마감·천장 숨김 · setView 로 임시 천장 토글
  assert.match(floorsSrc, /const renderable = \(id\) => !W\.floorRenderable \|\| W\.floorRenderable\(id\);/);
  assert.match(floorsSrc, /const on = \(def\.code === code \|\| pair12 \|\| fromAbove\) && renderable\(def\.id\);/);
  assert.match(floorsSrc, /if \(W\.floor2Decor\) W\.floor2Decor\.visible = on2F && \(code === 0 \|\| code === 1 \|\| lookDown\);/);
  assert.match(floorsSrc, /for \(const m of W\.floorCeils\['2F'\] \|\| \[\]\) m\.visible = on2F;/);
  assert.match(floorsSrc, /W\.expansionWalls\.setView\(code, \{ top: false \}\);/);
  // expansion_walls.js: 임시 천장은 2F 잠금 + 1F 뷰 + 탑뷰 아님일 때만
  assert.match(expansionSrc, /if \(tc\) tc\.visible = locked2F && !opts\.top && code === 0;/);
  // 2F 해금/잠금 전환 시 뷰 재적용 + 계단 파티션 태그(partition-stairsL·R) 접두 일치
  assert.match(expansionSrc, /String\(c\.tag\)\.indexOf\('partition-stairs'\) === 0/);
  assert.match(expansionSrc, /if \(prevOpen2F !== null && prevOpen2F !== open2F[\s\S]*?W\.setFloorView\(W\.viewFloor === 2 \? 2 : W\.viewFloor\);/);
  // B1 근접 표시도 잠금 시 차단
  assert.match(gameSrc, /const show = b1OpenNow && \(player\.floor === 7 \|\| nearB1Well\);/);
  assert.match(gameSrc, /const show = b2OpenNow && player\.floor === 6;/);
});

test('H2. 1F 경계 벽 패널(두께 0.30 · 높이 7.75) · B1/2F 에스컬레이터 토글 · B2 경사로 · 3F~5F 엘리베이터 앞', () => {
  const pS2 = Layout.EXPANSION_WALL_PANELS['zone:1f-s2'], pS3 = Layout.EXPANSION_WALL_PANELS['zone:1f-s3'], pS4 = Layout.EXPANSION_WALL_PANELS['zone:1f-s4'];
  assert.ok(pS2.kind === 'stageBarriers' && pS2.until === 2 && pS2.h === 7.75 && pS2.floor === '1F');
  assert.ok(pS3.kind === 'stageBarriers' && pS3.until === 3 && pS3.h === 7.75 && pS4.until === 4 && pS4.h === 7.75);
  assert.equal(Layout.EXPANSION_WALL_H1F_CEIL, 7.75);
  // B1 · 2F 는 벽 패널 없이 에스컬레이터 세트 + 바닥 구멍(대리석 덮개) 표시를 토글한다
  assert.equal(Layout.EXPANSION_WALL_PANELS['floor:B1'].rects.length, 0);
  assert.equal(Layout.EXPANSION_WALL_PANELS['floor:2F'].rects.length, 0);
  assert.match(storeSrc, /W\.applyEscalatorVisibility = \(openB1, open2F\) => \{/);
  assert.match(storeSrc, /if \(W\.escLuxB1\) W\.escLuxB1\.visible = oB1;/);
  assert.match(storeSrc, /if \(W\.escLux2F\) W\.escLux2F\.visible = o2F;/);
  assert.match(storeSrc, /if \(W\.escHoleCovers\) W\.escHoleCovers\.visible = !oB1;/);
  assert.match(storeSrc, /W\.escHoleCovers = new THREE\.Group\(\);/);
  assert.match(storeSrc, /for \(const h of B1_FLOOR_HOLES\) \{\s*\n\s*const cover = plane\(h\.x2 - h\.x1/);
  assert.match(storeSrc, /else if \(c\.tag === 'escalator-side' \|\| c\.tag === 'escalator-ramp'\) c\.active = o2F;/);
  assert.match(expansionSrc, /if \(typeof W\.applyEscalatorVisibility === 'function'\) W\.applyEscalatorVisibility\(oB1, o2F\);/);
  const pB2 = Layout.EXPANSION_WALL_PANELS['floor:B2'];
  assert.equal(pB2.rects.length, 1);
  assert.ok(pB2.rects[0][0] <= 18.3 && pB2.rects[0][1] >= 22.8, 'B2 경사로 입구 전체 폭(18.3~22.7)');
  assert.ok(pB2.rects[0][2] >= 25.5 && pB2.rects[0][2] <= 26.0 && pB2.rects[0][3] <= 26.0, '경사로 입구 z 25.5~26');
  for (const id of ['floor:3F', 'floor:4F', 'floor:5F']) {
    const sp = Layout.EXPANSION_WALL_PANELS[id];
    assert.equal(sp.floor, id.slice(6));
    assert.deepEqual(sp.rects[0], [-16.62, -16.48, -3.43, -1.57], id + ' 엘리베이터 문 앞');
  }
  // NEXT 배지 — 금색 배지 타일 + 다음 해금 포인트 앵커(1F 표시분 · B1/2F 는 에스컬레이터 자체가 열리면 표시)
  assert.match(expansionSrc, /spacedText\(x, 'NEXT',[\s\S]*?spacedText\(x, 'OPEN SOON'/);
  assert.ok(pB2.badge && pS2.badge && pS3.badge && pS4.badge);
  assert.equal(Layout.EXPANSION_WALL_PANELS['floor:B1'].badge, null);
  assert.equal(Layout.EXPANSION_WALL_PANELS['floor:2F'].badge, null);
});

test('H3. game.js 배선 — buyExpansion·unlockFloor·syncFloor2Gate·applySave 가 syncExpansionWalls 를 탄다', () => {
  const calls = (gameSrc.match(/syncExpansionWalls\(/g) || []).length;
  assert.ok(calls >= 6, 'syncExpansionWalls 호출부: ' + calls);
  assert.match(gameSrc, /if \(typeof syncExpansionWalls === 'function'\) syncExpansionWalls\(\{ skipNav: true \}\);/);
  assert.match(gameSrc, /function syncFloor2Gate\(opts = \{\}\) \{\s*\n\s*\/\/ MGD-EXPANSION-WALL-001: 2F 게이트·파티션·가벽을 통합 가벽 동기화로 처리한다/);
  assert.match(gameSrc, /syncExpansionWalls\(\{ skipNav: true \}\);\s*\n\s*if \(id === '2F'\) syncFloor2Gate\(\);/);
  assert.match(gameSrc, /nav\.layerGate = \(ly\) => expansionLayerOpen\(ly, st\);/);
  assert.match(gameSrc, /if \(W\.applyExpansionWalls\) W\.applyExpansionWalls\(st, \{ animate: !!opts\.animate \}\);/);
  // 새 게임은 모든 구역을 리셋(이전 판 잔여 플래그로 가벽이 열리지 않게)
  assert.match(gameSrc, /G\.zones = \{ starter: true, fashion: false, food: false, floor2: false, floor3: false, floor4: false, floor5: false, b1: false, b2: false \};/);
  // QA 훅
  assert.match(gameSrc, /expansionWalls\(\) \{ return W\.expansionWalls \? W\.expansionWalls\.info\(\) : null; \},/);
  assert.match(expansionSrc, /wallMeshes1F: mesh1F/);
});
