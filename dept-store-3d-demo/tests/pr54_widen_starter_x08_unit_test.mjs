/* PR #54 — 1F 스타터룸(LUMIÈRE) 동벽 x=-4.90 → x=0.80 일자 확장 + "확장 1칸씩" 북측 외곽선 until 4 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr54_widen_starter_x08_unit_test.mjs

   A. 좌표·상수 — zones.starter x2 0.80 · F1_STARTER_EAST_X 0.80 · F1_EAST_WALL_FACE 1.10 · F1_FRONT_FACADE x1 0.80
      경계 벽 11장(until2 2 · until3 2 · until4 7) · s2-east/s2-center 삭제 · s2-back 동단 0.80 · s3-west 가 동벽 겸용(until 3)
      북측 외곽선 3장(s2-north-top·s3-north·s4-north) until 4 · 서로 다른 until 그룹끼리 몸통 겹침 0(PR #51 서쪽 모서리 키잉 예외)
   B. 면적 — 1단계 144.57㎡ · 2단계 33.97㎡ · 3단계 70.06㎡ · 4단계 47.46㎡ · 합 296.06㎡
   C. 배치 구역(PR #49) — PLACE_ZONES x2 0.80 · 카운터 존 62.30㎡ · 설치 구역 100.57㎡ · 합 162.87㎡ · 새 동측 경계 판정
   D. 실제 NavWorld 단계별 — Day 1 스타터룸(x -17.0~0.80) 통째로 열림·뒤(z<4.35)·오른쪽(x>0.80) 막힘 ·
      2단계 = 밴드(z 2.50~4.05) 한 칸만(뒤쪽 홀 z<2.20 절대 안 뚫림 · x>0.80 그대로) ·
      3단계 = 명품관 서·중앙만(북측 s3-north 그대로) · 4단계 = 북측 외곽선 철거 후 뒤쪽 홀 연결
   E. 소스 배선 — expansion_walls 코브 띠(북 18.135 · 동 0.76) · 파사드 스킨 1·2단계 공유 · store.js 화분 이동 · placement.js 상수 참조
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(root, 'js', 'pathfind.js')).href);
const P = await import(url.pathToFileURL(path.join(root, 'js', 'placement.js')).href);
const expansionSrc = read('js/expansion_walls.js');
const storeSrc = read('js/store.js');
const placementSrc = read('js/placement.js');
const layoutSrc = read('js/layout.js');

const B = (id) => Layout.F1_STAGE_BARRIERS.find((b) => b.id === id);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/* 실제 게임과 같은 방식으로 콜라이더를 세운 NavWorld — 1F(layer 0)만 열린 상태(다른 층 잠김) */
function buildWorld(f1Unlocked) {
  const cols = [];
  for (const b of Layout.F1_STAGE_BARRIERS) {
    if (f1Unlocked < b.until) cols.push({ x1: b.rect[0], x2: b.rect[1], z1: b.rect[2], z2: b.rect[3], floor: 0, tag: 'f1stage-barrier-' + b.id, active: true });
  }
  // 1F 외벽(서·북·남) — store.js buildShell 과 같은 좌표(문 개구부 제외)
  const F = Layout.L.floor;
  cols.push({ x1: F.x1 - 0.5, x2: F.x1 + 0.35, z1: F.z1, z2: F.z2, floor: 0, tag: 'wall' });
  cols.push({ x1: F.x1, x2: F.x2, z1: F.z1 - 0.5, z2: F.z1 + 0.35, floor: 0, tag: 'wall' });
  const nav = new PF.NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => Layout.f1StageGate(x, z, f1Unlocked);
  nav.layerGate = (ly) => ly === 0;
  nav.rebuild(cols);
  return nav;
}

/* ================= A. 좌표·상수 ================= */
test('A1. 스타터룸 동측 기준선 x=0.80 — zones.starter · F1_STAGE_ZONES[1]/[2] · 상수 · 파사드 x1', () => {
  assert.equal(Layout.F1_STARTER_EAST_X, 0.80);
  assert.equal(Layout.F1_EAST_WALL_FACE, 1.10);
  assert.equal(Layout.F1_NORTH_LINE_Z, 2.20);
  assert.equal(Layout.F1_WALL_T, 0.30);
  assert.equal(Layout.F1_FRONT_FACADE.x1, 0.80, '파사드 서단 = 스타터룸 동벽 기준선');
  assert.equal(Layout.F1_FRONT_FACADE.x2, 17.55);
  assert.deepEqual([Layout.F1_FRONT_FACADE.z1, Layout.F1_FRONT_FACADE.z2], [13.20, 13.50]);
  const st = Layout.L.zones.starter;
  assert.deepEqual([st.x1, st.x2, st.z1, st.z2], [-17.0, 0.80, 2.2, 13.5], 'zones.starter x2 0.80 (명품관 x1 0.80 과 맞닿음)');
  assert.equal(Layout.L.zones.fashion.x1, 0.80);
  const s1 = Layout.F1_STAGE_ZONES[1][0], s2 = Layout.F1_STAGE_ZONES[2][0];
  assert.deepEqual([s1.x1, s1.x2, s1.z1, s1.z2], [-17.0, 0.80, 4.35, 13.5], '1단계 기본 룸 x -17.0~0.80 · z 4.35~13.5');
  assert.deepEqual([s2.x1, s2.x2, s2.z1, s2.z2], [-17.0, 0.80, 2.2, 13.5], '2단계 스타터 코너 전체');
  // x=0.80 경계 판정 — 0.79 는 스타터룸 · 0.81 은 명품관
  assert.equal(Layout.f1StageAt(0.79, 8.0), 1);
  assert.equal(Layout.f1StageAt(0.79, 3.0), 2);
  assert.equal(Layout.f1StageAt(0.81, 8.0), 3);
  assert.equal(Layout.f1StageAt(0.81, 3.0), 3);
  assert.equal(Layout.f1StageAt(-8.6, 2.1), 0, '북측 외곽선 바깥(z<2.20)은 뒤쪽 홀(단계 0)');
  assert.equal(Layout.f1StageAt(0.5, 12.5), 1, '구 가운데 복도(x -4.6~0.80)는 이제 1단계 스타터룸');
});

test('A2. 경계 벽 11장 — s2-east/s2-center 삭제 · s3-west 동벽 겸용(until 3) · s2-back 동단 0.80(until 2) · 북측 외곽선 3장 until 4', () => {
  assert.equal(Layout.F1_STAGE_BARRIERS.length, 11);
  assert.equal(Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 2).map((b) => b.id).sort().join(','), 's2-back,s2-west-outer');
  assert.equal(Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 3).map((b) => b.id).sort().join(','), 's3-front,s3-west');
  assert.equal(Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 4).length, 7);
  assert.equal(B('s2-east'), undefined, 's2-east 삭제(s3-west 와 같은 자리 중복 → 일원화)');
  assert.equal(B('s2-center'), undefined, 's2-center 삭제(복도가 스타터룸 실내가 됨)');
  // 스타터룸 동벽 = s3-west (x 0.80~1.10 · z 2.50~13.20 · until 3) — 3단계 전까지 x>0.80 완전 차단
  assert.deepEqual(B('s3-west').rect, [0.80, 1.10, 2.50, 13.20]);
  assert.equal(B('s3-west').until, 3);
  // 뒤쪽 1자 벽 s2-back — x -17.55~0.80 (폭 18.35m) · until 2 (2단계에서 철거)
  assert.deepEqual(B('s2-back').rect, [-17.55, 0.80, 4.05, 4.35]);
  assert.equal(B('s2-back').until, 2);
  assert.equal(B('s2-back').rect[1], B('s3-west').rect[0], 's2-back 동단 = s3-west 서면 (빈틈·겹침 0)');
  assert.equal(B('s2-back').rect[0], Layout.F1_WEST_OUTER, 's2-back 서단 = 외벽 안쪽 면(-17.55)');
  // 북측 외곽선 3장 — z 2.20~2.50 · x -17.55~11.20 · 전부 until 4
  assert.deepEqual(B('s2-north-top').rect, [-17.55, 0.80, 2.20, 2.50]);
  assert.deepEqual(B('s3-north').rect, [0.80, 7.00, 2.20, 2.50]);
  assert.deepEqual(B('s4-north').rect, [7.00, 11.20, 2.20, 2.50]);
  for (const id of ['s2-north-top', 's3-north', 's4-north']) assert.equal(B(id).until, 4, id + ' until 4 (1F 완료에서만 철거)');
  assert.equal(B('s2-north-top').rect[1], B('s3-west').rect[0], 's2-north-top 동단 = s3-west 서면');
  assert.equal(B('s3-north').rect[3], B('s3-west').rect[2], 's3-north 남면 = s3-west 북단 (z=2.50 맞댐 · 겹침 0)');
  assert.equal(B('s3-north').rect[0], B('s2-north-top').rect[1], 's2-north-top 동면 = s3-north 서면');
  assert.equal(B('s3-north').rect[1], B('s4-north').rect[0], 's3-north 동면 = s4-north 서면');
  // 다른 until 그룹끼리 몸통 겹침 0 (PR #51 서쪽 모서리 키잉 0.135m 만 예외)
  const ov = (a, b) => a[0] < b[1] - 1e-9 && a[1] > b[0] + 1e-9 && a[2] < b[3] - 1e-9 && a[3] > b[2] + 1e-9;
  for (const a of Layout.F1_STAGE_BARRIERS) for (const b of Layout.F1_STAGE_BARRIERS) {
    if (a === b || a.until === b.until || !ov(a.rect, b.rect)) continue;
    const w = a.id === 's2-west-outer' ? a : b.id === 's2-west-outer' ? b : null;
    assert.ok(w, 'until 이 다른 벽 몸통 겹침 0: ' + a.id + ' ∩ ' + b.id);
    const ox = Math.min(w.rect[1], (w === a ? b : a).rect[1]) - Math.max(w.rect[0], (w === a ? b : a).rect[0]);
    assert.ok(ox > 0 && ox <= 0.135 + 1e-9, a.id + ' ∩ ' + b.id + ' 는 서쪽 모서리 키잉(0.135m)만');
  }
  // 안내 배지·명판 — 모두 새 벽 범위 안
  const p2 = Layout.EXPANSION_WALL_PANELS['zone:1f-s2'];
  assert.ok(p2.badge.x > -17.55 && p2.badge.x < 0.80);
  for (const q of p2.plaques) assert.ok(q.x > -17.55 && q.x < 0.80, 'p2 명판 새 s2-back 범위 안');
  const q3 = Layout.EXPANSION_WALL_PANELS['zone:1f-s3'].plaques[1];
  assert.ok(near(q3.x, 0.788, 1e-6) && q3.z > 2.50 && q3.z < 13.20, 's3-west 서면 명판(x=0.788)이 스타터룸 동벽 위에 있다');
});

/* ================= B. 면적 ================= */
test('B1. 면적 — 1단계 144.57 · 2단계 33.97 · 3단계 70.06 · 4단계 47.46 · 합 296.06㎡ (PR #54)', () => {
  const area = (r) => (r.x2 - r.x1) * (r.z2 - r.z1);
  const escWell = 2.0 * 11.3, wellInS1 = 2.0 * 9.15;
  const s1 = area(Layout.F1_STAGE_ZONES[1][0]) - wellInS1;
  const s2 = area(Layout.F1_STAGE_ZONES[2][0]) - escWell - s1;
  const s3 = area(Layout.F1_STAGE_ZONES[3][0]);
  const s4 = area(Layout.F1_STAGE_ZONES[4][0]);
  assert.ok(near(s1, 144.57, 1e-6) && near(s2, 33.97, 1e-6) && near(s3, 70.06, 1e-6) && near(s4, 47.46, 1e-6));
  assert.ok(near(s1 + s2 + s3 + s4, 296.06, 1e-6));
  const ST = Layout.F1_STAGES;
  assert.deepEqual(ST.map((x) => x.area), [144.57, 33.97, 70.06, 47.46]);
  assert.deepEqual(ST.map((x) => x.cumDoc), [144.57, 178.54, 248.60, 296.06]);
  assert.deepEqual(ST.map((x) => x.cost), [0, 10000, 15000, 10000]);
  assert.match(ST[0].desc, /17\.8m/);
  assert.match(ST[1].desc, /북측 벽/);
  assert.match(ST[3].desc, /북측 경계 벽/);
});

/* ================= C. 배치 구역(PR #49) ================= */
test('C1. PLACE_ZONES — x2 0.80 · 카운터 존 62.30㎡ · 설치 구역 100.57㎡ · 합 162.87㎡ · 새 동측 경계 판정', () => {
  const { counter, display } = P.PLACE_ZONES;
  assert.deepEqual([counter.x1, counter.x2, counter.z1, counter.z2], [-17.0, 0.80, 10.0, 13.5]);
  assert.deepEqual([display.x1, display.x2, display.z1, display.z2], [-17.0, 0.80, 4.35, 10.0]);
  const area = (r) => (r.x2 - r.x1) * (r.z2 - r.z1);
  assert.ok(near(area(counter), 62.30, 1e-9) && near(area(display), 100.57, 1e-9));
  assert.ok(near(area(counter) + area(display), 162.87, 1e-9));
  assert.equal(P.rectsOverlap(counter, display, 0), false);
  assert.equal(counter.x2, Layout.F1_STARTER_EAST_X);
  // 해금 1단계 구역 안에 100% 포함
  const s1 = Layout.F1_STAGE_ZONES[1][0];
  assert.ok(counter.x1 >= s1.x1 && counter.x2 <= s1.x2 && display.x2 <= s1.x2);
  // 배치 판정 — 계산대(w 0.99·rot 0 → x±0.495)는 새 동벽 내면(0.80-PAD 0.02=0.78) 까지
  assert.equal(P.inSubzone('register', 0.25, 11.5, 0, 0.99, 0.54), true);
  assert.equal(P.inSubzone('register', 0.30, 11.5, 0, 0.99, 0.54), false);
  assert.equal(P.inSubzone('register', -5.0, 11.5, 0, 0.99, 0.54), true, '구 동벽(-4.9) 자리도 이제 허용');
  // 기본 자리(home)는 새 구역 안 그대로
  assert.equal(P.inSubzone('register', -10.825, 11.01, 0, 0.99, 0.54), true);
  assert.equal(P.inSubzone('shelf', -8.6, 7.42, 0, 2.24, 1.44), true);
  assert.match(placementSrc, /import \{ F1_STAGE_ZONES, F1_STAGE_SPLIT_X, F1_STARTER_EAST_X \} from '\.\/layout\.js';/);
  assert.match(placementSrc, /x1: -17\.0, x2: F1_STARTER_EAST_X, z1: PLACE_ZONE_SPLIT_Z, z2: 13\.5/);
});

/* ================= D. 실제 NavWorld 단계별 ================= */
test('D1. Day 1 — 스타터룸 x -17.0~0.80 통째로 열림 · 뒤(z<4.35)·오른쪽(x>0.80)은 벽으로 막힘', () => {
  const nav = buildWorld(1);
  // 열림 — 넓어진 동측(x -4.6~0.80) 포함 매장 안 전체 · 로비에서 정면 직선 진입
  for (const [x, z] of [[-14.0, 8.0], [-8.6, 8.0], [-4.75, 8.0], [-4.75, 13.1], [0.5, 8.0], [0.5, 12.5], [0.0, 13.3], [0.5, 13.3]]) {
    assert.equal(nav.pointFree(0, x, z, 0.26), true, `Day 1 매장 안 (${x},${z})`);
  }
  assert.equal(nav.lineFree(0, 0, 14.4, 0, 9.0, 0.30), true, 'Day 1 로비→매장(0,9) 직선 통행');
  assert.equal(nav.lineFree(0, -4.75, 14.4, -4.75, 9.0, 0.30), true, 'Day 1 로비→구 복도 자리 직선 통행');
  assert.ok(nav.findPath(0, 14.4, 0, 0.5, 8.0, 0), 'Day 1 로비→넓어진 동측 매장 경로');
  // 막힘 — 뒤쪽 s2-back 이 x -17.55~0.80 전 구간을 막는다
  for (const x of [-17.0, -12.0, -8.6, -4.75, -2.0, 0.0, 0.5, 0.78]) {
    assert.match(String(nav.insideCollider(0, x, 4.2)), /s2-back/, `Day 1 s2-back 이 x=${x} 를 막음`);
    assert.equal(nav.pointFree(0, x, 3.0, 0.05), false, `Day 1 밴드 z=3.0 (${x}) 막힘`);
  }
  // 막힘 — 오른쪽 x>0.80 은 s3-west
  assert.match(String(nav.insideCollider(0, 0.95, 8.0)), /s3-west/);
  assert.equal(nav.pointFree(0, 0.95, 8.0, 0.05), false, 'Day 1 x=0.95 (동벽 몸통)');
  assert.equal(nav.pointFree(0, 1.4, 8.0, 0.05), false, 'Day 1 x=1.4 (명품관 게이트)');
  // 막힘 — 북측 외곽선(z 2.20~2.50)
  assert.match(String(nav.insideCollider(0, -8.6, 2.35)), /s2-north-top/);
  assert.match(String(nav.insideCollider(0, 3.0, 2.35)), /s3-north/);
  // 우회 경로 0 — 로비에서 뒤쪽 홀(z<2.2)·명품관으로 갈 수 없다
  assert.equal(nav.findPath(0, 14.4, 0, -8.6, -5.0, 0), null, 'Day 1 로비→뒤쪽 홀 0');
  assert.equal(nav.findPath(0, 14.4, 0, 3.0, 8.0, 0), null, 'Day 1 로비→명품관 0');
  assert.equal(nav.findPath(0, 14.4, 0, -8.6, 3.0, 0), null, 'Day 1 로비→뷰티 밴드 0');
});

test('D2. 2단계 — 밴드(z 2.50~4.05) 한 칸만 열림 · 뒤쪽 홀(z<2.20) 절대 안 뚫림 · 오른쪽 x>0.80 그대로', () => {
  const nav = buildWorld(2);
  // 2단계에서 철거되는 벽은 s2-back · s2-west-outer 2장뿐
  assert.equal(nav.insideCollider(0, -8.6, 4.2), null, 's2-back 철거');
  assert.equal(nav.insideCollider(0, 0.5, 4.2), null, 's2-back 동단(0.5)도 철거');
  // 밴드 안 통행 가능 (z 2.50~4.05)
  for (const [x, z] of [[-15.5, 3.0], [-11.0, 3.4], [-8.6, 3.6], [0.5, 3.5]]) assert.equal(nav.pointFree(0, x, z, 0.26), true, `2단계 밴드 (${x},${z})`);
  assert.ok(nav.findPath(0, 14.4, 0, -8.6, 3.6, 0), '2단계 로비→뷰티 코너 경로');
  assert.ok(nav.findPath(0, 14.4, 0, 0.5, 3.5, 0), '2단계 로비→밴드 동측(x 0.5) 경로');
  // 뒤쪽 홀 — 북측 외곽선 s2-north-top(z 2.20~2.50)이 그대로 막는다
  assert.match(String(nav.insideCollider(0, -8.6, 2.35)), /s2-north-top/, '2단계 s2-north-top 유지');
  assert.match(String(nav.insideCollider(0, -17.2, 2.35)), /s2-north-top/, '2단계 s2-north-top 서단 유지');
  assert.match(String(nav.insideCollider(0, 0.5, 2.35)), /s2-north-top/, '2단계 s2-north-top 동단(0.5) 유지');
  assert.equal(nav.pointFree(0, -8.6, 2.1, 0.26), false, '2단계 뒤쪽 홀 경계(z 2.1) 막힘');
  assert.equal(nav.pointFree(0, 0.5, 2.1, 0.26), false, '2단계 뒤쪽 홀 경계 동측(x 0.5) 막힘');
  assert.equal(nav.findPath(0, 14.4, 0, -8.6, -5.0, 0), null, '2단계 로비→뒤쪽 홀(z<2.2) 경로 0');
  assert.equal(nav.findPath(0, 14.4, 0, -12.0, 2.0, 0), null, '2단계 로비→뒤쪽 홀(z 2.0) 경로 0');
  // 오른쪽 x>0.80 — s3-west(until 3) 그대로
  assert.match(String(nav.insideCollider(0, 0.95, 8.0)), /s3-west/, '2단계 s3-west 유지');
  assert.match(String(nav.insideCollider(0, 0.95, 3.5)), /s3-west/, '2단계 s3-west 남북 전체(밴드 구간 포함)');
  assert.equal(nav.pointFree(0, 0.95, 3.5, 0.05), false);
  assert.equal(nav.findPath(0, 14.4, 0, 3.0, 8.0, 0), null, '2단계 로비→명품관 0');
});

test('D3. 3단계 — 명품관 서·중앙만 열림(북측 s3-north 유지) · 4단계 — 북측 외곽선 철거 후 뒤쪽 홀 연결', () => {
  const nav3 = buildWorld(3);
  assert.equal(nav3.insideCollider(0, 0.95, 8.0), null, '3단계 s3-west 철거');
  assert.ok(nav3.findPath(0, 14.4, 0, 3.0, 8.0, 0), '3단계 로비→명품관 서·중앙 경로');
  assert.ok(nav3.findPath(0, 14.4, 0, 6.5, 12.0, 0), '3단계 명품관 서·중앙 동측(6.5)');
  assert.match(String(nav3.insideCollider(0, 3.0, 2.35)), /s3-north/, '3단계 s3-north(until 4) 유지');
  assert.match(String(nav3.insideCollider(0, -8.6, 2.35)), /s2-north-top/, '3단계 s2-north-top(until 4) 유지');
  assert.equal(nav3.findPath(0, 14.4, 0, -8.6, -5.0, 0), null, '3단계 로비→뒤쪽 홀 0');
  assert.equal(nav3.findPath(0, 14.4, 0, 3.0, -5.0, 0), null, '3단계 명품관→뒤쪽 홀 0');
  assert.match(String(nav3.insideCollider(0, 7.15, 8.0)), /s4-divider/, '3단계 s4-divider 유지');
  const nav4 = buildWorld(4);
  assert.equal(nav4.insideCollider(0, -8.6, 2.35), null, '4단계 s2-north-top 철거');
  assert.equal(nav4.insideCollider(0, 3.0, 2.35), null, '4단계 s3-north 철거');
  assert.ok(nav4.findPath(0, 14.4, 0, -8.6, -5.0, 0), '4단계 로비→뒤쪽 홀 경로 열림');
  assert.ok(nav4.findPath(0, 14.4, 0, 3.0, -5.0, 0), '4단계 명품관→뒤쪽 홀 경로 열림');
});

/* ================= E. 소스 배선 ================= */
test('E1. expansion_walls.js — 코브 띠 새 폭(북 18.135 · 동 x=0.76) · 파사드 스킨 1·2단계 공유 · 옛 좌표 잔존 0', () => {
  assert.match(expansionSrc, /strip\(18\.135, 0\.05, -8\.3075, 7\.42, 4\.38\); strip\(0\.05, 9\.05, -17\.375, 7\.42, 8\.93\); strip\(0\.05, 9\.05, 0\.76, 7\.42, 8\.93\);/);
  assert.ok(!/strip\(0\.05, 9\.05, -4\.94, 7\.42, 8\.93\)/.test(expansionSrc), '구 동쪽 코브 띠(-4.94) 잔존 0');
  assert.match(expansionSrc, /shared\.stages\.push\(st\); continue;/);
  assert.match(expansionSrc, /s\.rec\.group\.visible = s\.stages\.includes\(st\)/);
  assert.match(expansionSrc, /skinRecs\.push\(\{ stages: \[st\], stage: st, x0, rec \}\);/);
});

test('E2. store.js 화분 — 새 동벽 모서리(x=0.80) 옆 로비로 이동 (월드 1.15, 14.30) · 구 자리(-4.25) 잔존 0', () => {
  assert.match(storeSrc, /\[1\.15 \/ EXP, 14\.30 \/ EXP, 0\.85\]/);
  assert.ok(!/\[-4\.25 \/ EXP, 14\.30 \/ EXP, 0\.85\]/.test(storeSrc), '구 화분 자리(-4.25) 잔존 0');
  assert.match(storeSrc, /PR #54 스타터룸 x=0\.80 일자 확장/);
  assert.match(layoutSrc, /PR #54 스타터룸 x=0\.80 일자 확장/);
});

test('E3. 구세이브 호환 — resolveF1SaveState · SAVE_VERSION 불변 · 2단계 해금은 여전히 유효(빈 해금 아님)', () => {
  assert.deepEqual(Layout.resolveF1SaveState({ f1Stage: 2, f1Legacy: null }), { f1Stage: 2, f1Legacy: null, unlocked: 2, source: 'field' });
  assert.equal(Layout.resolveF1SaveState({ zones: { fashion: false } }).unlocked, 2, '구세이브 starter 권리 보존');
  assert.equal(Layout.resolveF1SaveState({ zones: { fashion: true } }).unlocked, 4);
  // 2단계로 실제로 열리는 벽 2장 + 가구 7종 + 밴드 면적 33.97㎡ → 빈 해금 아님
  assert.equal(Layout.F1_STAGE_BARRIERS.filter((b) => b.until === 2).length, 2);
  assert.equal(Layout.F1_STAGE_FURNITURE.filter((f) => f.stage === 2).length, 7);
  assert.equal(Layout.expansionWallOpen('zone:1f-s2', { floors: {}, zones: {}, f1Unlocked: 1 }), false);
  assert.equal(Layout.expansionWallOpen('zone:1f-s2', { floors: {}, zones: {}, f1Unlocked: 2 }), true);
  assert.equal(Layout.expansionWallOpen('zone:1f-s4', { floors: {}, zones: {}, f1Unlocked: 3 }), false);
  assert.equal(Layout.expansionWallOpen('zone:1f-s4', { floors: {}, zones: {}, f1Unlocked: 4 }), true);
});
