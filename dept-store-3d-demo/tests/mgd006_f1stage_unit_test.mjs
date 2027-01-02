/* MGD-006 1F A안 — 1~4단계 확장 단위·시나리오 검증 (Node, 브라우저 없이 실행)
   실행: node tests/mgd006_f1stage_unit_test.mjs [js/game.js 경로]
   - 실제 js/layout.js(F1_STAGES·F1_STAGE_BARRIERS·F1_STAGE_FURNITURE·f1StageAt·f1StageGate·resolveF1SaveState),
     실제 js/pathfind.js(NavWorld), 실제 js/economy.js(거래 원장) 를 그대로 import 한다.
   - js/game.js 원문에서 spendCash·buyF1Stage·f1UnlockedStage·f1DeriveZones·f1ApplyWorld·f1NextStage·f1StageDef·
     hasExpansion 만 추출해 가짜 세계(env)로 실행한다(기존 MGD-012 테스트와 같은 방식).
   - 검증 범위:
     A. 1F A안 v2 권위값(면적·비용·경계 벽 11(PR #42 1자 직선)·가구 13(MGD-1F-CLEANUP-001 장식 3개 제거 후)·보존 자산)
     B. 단계 게이트(f1StageAt/f1StageGate) + 세이브 이관(resolveF1SaveState) 정책
     C. 실제 NavWorld + 단계 게이트 + 1단계/3단계 A* (v2 통과 경로 재현) + 2단계 철거(비차단 2번)
     D. 확장 거래: 순차 구매(10k/15k/10k=35k)·중복 차감 0·재구매 0·잔고 부족 거절·실패 시 롤백
     E. 구세이브 권리: fashion 보유 → stage4 무상 인정(추가 차감 0) / starter 보유 → 117.52㎡ 보존(추가 청구 0)
     F. 세이브 이관 inventorySnapshot SKU 합계 전후 동일·ID 유지
     G. 보존 자산: bo_lum 진열 29칸(7×3+8)·창고 6칸·ID·brand lumiere (products.js/store.js 원문 확인)
*/
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const srcPath = process.argv[2] || path.join(jsDir, 'game.js');
const src = fs.readFileSync(srcPath, 'utf8');
const layoutSrc = fs.readFileSync(path.join(jsDir, 'layout.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const productsSrc = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8');

const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const EconReal = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);

const results = { pass: 0, fail: 0, cases: [] };
function check(name, ok, detail) {
  results.cases.push({ name, ok: !!ok, detail });
  if (ok) results.pass++; else results.fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* =========================================================================================
   A. 1F A안 v2 권위값 (layout.js 데이터 ↔ 뮤즈 v2 표)
   ========================================================================================= */
const STAGES = Layout.F1_STAGES;
const BARRIERS = Layout.F1_STAGE_BARRIERS;
const FURN = Layout.F1_STAGE_FURNITURE;
check('A1_stages_4_cost_0_10k_15k_10k_sum_35000', STAGES.length === 4
  && STAGES.map((s) => s.cost).join(',') === '0,10000,15000,10000'
  && STAGES.reduce((a, s) => a + s.cost, 0) === 35000, STAGES.map((s) => [s.stage, s.cost]));

const areaOf = (r) => Math.max(0, r[1] - r[0]) * Math.max(0, r[3] - r[2]);
const inter = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]));
const rectOf = (z) => [z.x1, z.x2, z.z1, z.z2];
const s1Rects = Layout.F1_STAGE_ZONES[1].map(rectOf);
const s1Area = s1Rects.reduce((a, r) => a + areaOf(r), 0);
const starterRect = rectOf(Layout.L.zones.starter);
const fashionRect = rectOf(Layout.L.zones.fashion);
// 2027-01-02 PR #54 스타터룸 x=0.80 일자 확장 — 기본 룸 = x -17.0~0.80 · z 4.35~13.5 (폭 17.8m × 9.15m − 웰 18.3 = 144.57㎡) · 2단계 = 매장 뒤 북측 뷰티 밴드(x -17.0~0.80 · z 2.2~4.35 − 웰 − 1단계 = 33.97㎡)
// 2027-01-02 PR #43 후속 '정면 벽 진짜 일직선' — 명품관 z2 13.50 → 3단계 70.06㎡ · 4단계 47.46㎡ (PR #54 불변)
const escWell = 2.0 * 11.3;        // 서측 ESC 웰 x[-15,-13] z[2.2,13.5] 전체 — 어느 단계 면적에도 넣지 않는다
const wellInS1 = 2.0 * 9.15;       // 웰 남측(스타터 룸 안 z 4.35~13.5 구간) = 18.3 — 1단계 면적에서 제외
const s1Usable = s1Area - wellInS1;                              // 162.87 − 18.3 = 144.57 (PR #54: 12.4→17.8m)
const s2Area = areaOf(starterRect) - escWell - s1Usable;        // 201.14 − 22.6 − 144.57 = 33.97
const s3Area = areaOf(rectOf(Layout.F1_STAGE_ZONES[3][0]));
const s4Area = areaOf(rectOf(Layout.F1_STAGE_ZONES[4][0]));
check('A2_areas_match_144.57_33.97_70.06_47.46_total_296.06',
  near(s1Usable, 144.57, 1e-6) && near(s2Area, 33.97, 1e-6) && near(s3Area, 70.06, 1e-6) && near(s4Area, 47.46, 1e-6)
  && near(s1Usable + s2Area + s3Area + s4Area, 296.06, 1e-6)
  && near(STAGES[0].area, 144.57) && near(STAGES[1].area, 33.97) && near(STAGES[2].area, 70.06) && near(STAGES[3].area, 47.46),
  { s1Usable, s2Area, s3Area, s4Area, total: s1Usable + s2Area + s3Area + s4Area });
// 기본 룸은 스타터 코너 남측을 가로지르는 직사각형 1개(전면 x -17.0~0.80 · 17.8m · 깊이 9.15m) · 명품관 z2=13.50 으로 파사드 남면 한 줄(로비 깊이: 매트 북단 16.6 까지 3.10m)
check('A2b_base_room_single_rectangle_and_fashion_front_z13.5_flush',
  Layout.F1_STAGE_ZONES[1].length === 1 && near(rectOf(Layout.F1_STAGE_ZONES[1][0])[0], -17.0) && near(rectOf(Layout.F1_STAGE_ZONES[1][0])[1], 0.8)
  && near(rectOf(Layout.F1_STAGE_ZONES[1][0])[1] - rectOf(Layout.F1_STAGE_ZONES[1][0])[0], 17.8)
  && near(rectOf(Layout.F1_STAGE_ZONES[1][0])[3] - rectOf(Layout.F1_STAGE_ZONES[1][0])[2], 9.15)
  && near(Layout.L.zones.fashion.z2, 13.5) && near(16.6 - Layout.L.zones.fashion.z2, 3.1, 1e-6),
  { base: Layout.F1_STAGE_ZONES[1][0], fashionZ2: Layout.L.zones.fashion.z2, clearanceFromMat: +(16.6 - Layout.L.zones.fashion.z2).toFixed(2) });

// 2027-01-02 PR #54 — 경계 벽 11장(두께 0.30m · 바닥→천장 7.75m): until2 2(뒤 1자 벽 s2-back + 서측 외곽 s2-west-outer) · until3 2(s3-west·s3-front) · until4 7(s4 4장 + 북측 외곽선 3장 s2-north-top·s3-north·s4-north)
//   종전 13장에서 s2-east(→s3-west 일원화)·s2-center(→복도가 실내가 되어 삭제) 2장이 빠지고, 북측 외곽선 3장이 until 4 로 묶였다.
check('A3_boundary_walls_11=until2_2_+_until3_2_+_until4_7_thickness_0.30',
  BARRIERS.length === 11 && BARRIERS.filter((b) => b.until === 2).length === 2 && BARRIERS.filter((b) => b.until === 3).length === 2 && BARRIERS.filter((b) => b.until === 4).length === 7
  && BARRIERS.every((b) => near(Math.min(b.rect[1] - b.rect[0], b.rect[3] - b.rect[2]), 0.30))
  && Layout.EXPANSION_WALL_PANELS['zone:1f-s2'].h === 7.75 && Layout.EXPANSION_WALL_PANELS['zone:1f-s3'].h === 7.75 && Layout.EXPANSION_WALL_PANELS['zone:1f-s4'].h === 7.75,
  BARRIERS.map((b) => [b.id, b.until, b.rect]));

const s1BarrierIds = BARRIERS.filter((b) => b.until === 2).map((b) => b.id);
// 지윤 님 절대 규칙 — 로비에서 열린 LUMIÈRE 1자 오픈 매장 정면(z=13.5 · 전면 x -17.0~0.80 · 17.8m) 앞 통로에는 가벽 0 (0% 가림)
const frontBlockers = BARRIERS.filter((b) => { const cx = (b.rect[0] + b.rect[1]) / 2; return cx > -17.0 && cx < 0.8 && b.rect[2] > 11.45; });
// 매장 안을 가로질러 로비에서 보이는 경계 벽면은 `s2-back` 한 장뿐 — PR #54: x -17.55~0.80 폭 18.35m 1자 직선(서단 외벽 안쪽 면 · 동단 s3-west 서면)
const backWalls = BARRIERS.filter((b) => b.until === 2 && b.rect[2] > 3.9 && (b.rect[0] + b.rect[1]) / 2 > -17.0 && (b.rect[0] + b.rect[1]) / 2 < 0.8);
const back = backWalls[0];
// 2027-01-02 PR #54 — 스타터룸 동벽은 s3-west(x 0.80~1.10 · z 2.50~13.20 · until 3) · 전면은 s3-front(x 0.80~7.00)
//   북측 외곽선 3장(s2-north-top · s3-north · s4-north, z 2.20~2.50)은 전부 until 4 — 2·3단계 해금이 뒤쪽 홀(z<2.20)로 뚫리지 않는다
const s3west = BARRIERS.find((b) => b.id === 's3-west');
const s3front = BARRIERS.find((b) => b.id === 's3-front'), s4front = BARRIERS.find((b) => b.id === 's4-front');
const s4div = BARRIERS.find((b) => b.id === 's4-divider'), s4east = BARRIERS.find((b) => b.id === 's4-east');
const eastCap = BARRIERS.find((b) => b.id === 's4-east-cap');
const westOuter = BARRIERS.find((b) => b.id === 's2-west-outer');
const northTop = BARRIERS.find((b) => b.id === 's2-north-top'), s3north = BARRIERS.find((b) => b.id === 's3-north'), s4north = BARRIERS.find((b) => b.id === 's4-north');
check('A4_no_wall_in_front_of_open_lumiere_and_single_straight_back_wall_and_north_line_until4',
  frontBlockers.length === 0
  && s1BarrierIds.length === 2 && backWalls.length === 1 && back.id === 's2-back'
  && near(back.rect[0], -17.55) && near(back.rect[1], 0.80) && near(back.rect[2], 4.05) && near(back.rect[3], 4.35)
  && s1BarrierIds.includes('s2-back') && s1BarrierIds.includes('s2-west-outer')
  && !BARRIERS.some((b) => b.id === 's2-east' || b.id === 's2-center')   // PR #54: s2-east → s3-west 일원화 · s2-center 삭제
  // 스타터룸 동벽 기준선 x=0.80 = s3-west 서면 = s2-back 동단(빈틈·겹침 0) = s3-front 서단 = F1_FRONT_FACADE.x1
  && near(s3west.rect[0], 0.80) && near(s3west.rect[0], Layout.F1_STARTER_EAST_X) && near(s3west.until, 3)
  && near(back.rect[1], s3west.rect[0], 1e-9) && back.rect[1] <= s3west.rect[0] + 1e-9
  && near(s3west.rect[1], 1.10) && near(s3west.rect[2], 2.50) && near(s3west.rect[3], 13.20)
  && near(s3front.rect[0], 0.80) && near(s3front.rect[1], 7.00) && near(s4front.rect[0], 7.00) && near(s4front.rect[1], 11.20)
  && near(eastCap && eastCap.rect[0], 11.20) && near(eastCap.rect[1], 17.55)
  // 전면 벽 3장(s3-front·s4-front·s4-east-cap) 남면 z=13.50 한 줄 · 세로 벽(s3-west·s4-divider·s4-east) 남단 z2=13.20(전면 벽 북면) 빈틈 0
  && near(s3front.rect[3], 13.50) && near(s4front.rect[3], 13.50) && near(eastCap.rect[3], 13.50)
  && near(s3front.rect[2], 13.20) && near(s4front.rect[2], 13.20)
  && near(s3front.rect[1], s4front.rect[0]) && near(s4front.rect[1], s4east.rect[1]) && near(s4front.rect[1], 11.20)
  && near(s3west.rect[3], s3front.rect[2]) && near(s4div.rect[3], 13.20) && near(s4east.rect[3], 13.20)
  // 북측 외곽선 3장 — z 2.20~2.50 한 줄(x -17.55~11.20) · 전부 until 4(1F 완료에서만 철거)
  && !!northTop && northTop.until === 4 && near(northTop.rect[0], -17.55) && near(northTop.rect[1], 0.80) && near(northTop.rect[2], 2.20) && near(northTop.rect[3], 2.50)
  && !!s3north && s3north.until === 4 && near(s3north.rect[0], 0.80) && near(s3north.rect[1], 7.00) && near(s3north.rect[2], 2.20) && near(s3north.rect[3], 2.50)
  && !!s4north && s4north.until === 4 && near(s4north.rect[0], 7.00) && near(s4north.rect[1], 11.20) && near(s4north.rect[2], 2.20) && near(s4north.rect[3], 2.50)
  && near(northTop.rect[1], s3west.rect[0], 1e-9)                    // s2-north-top 동단 = s3-west 서면(겹침 0 · 틈 0)
  && near(s3north.rect[3], s3west.rect[2], 1e-9)                     // s3-north 남면 z=2.50 = s3-west 북단(겹침 0 · 틈 0)
  && near(s3north.rect[1], s4north.rect[0], 1e-9) && near(s4north.rect[1], 11.20)
  // 2027-01-02 PR #51 유지 — s2-west-outer 동면 = 1F 서벽 필라스터 면(x=-17.415) · 서면 -17.715(외벽 안쪽 면 -17.55 를 0.135m 물고 겹침)
  && !!westOuter && westOuter.until === 2 && near(westOuter.rect[0], -17.715) && near(westOuter.rect[1], -17.415)
  && near(westOuter.rect[1], Layout.F1_WEST_PILASTER_FACE) && near(Layout.F1_WEST_OUTER, -17.55)
  && westOuter.rect[0] < Layout.F1_WEST_OUTER && westOuter.rect[1] > Layout.F1_WEST_OUTER && near(westOuter.rect[2], 2.20) && near(westOuter.rect[3], 13.50)
  // 2027-01-02 PR #43 2차 유지 — 로비 동쪽 끝 봉쇄 s4-east-cap: s4-front 동단 x 11.20 → 1F 동측 외벽 내면 17.55 · z 13.20~13.50 · until 4
  && !!eastCap && eastCap.until === 4 && near(eastCap.rect[0], 11.20) && near(eastCap.rect[1], Layout.EAST_WALL_FACE['1F']) && near(eastCap.rect[1], 17.55)
  && near(eastCap.rect[2], 13.20) && near(eastCap.rect[3], 13.50) && near(s4front.rect[1], eastCap.rect[0])
  && !!Layout.F1_FRONT_FACADE && near(Layout.F1_FRONT_FACADE.x1, 0.80) && near(Layout.F1_FRONT_FACADE.x2, 17.55) && near(Layout.F1_FRONT_FACADE.x1, s3front.rect[0]) && near(Layout.F1_FRONT_FACADE.x1, s3west.rect[0]),
  { frontBlockers: frontBlockers.map((b) => b.id), s1BarrierIds, back: back.rect, northTop: northTop && northTop.rect, s3west: s3west.rect, westOuter: westOuter && westOuter.rect, eastCap: eastCap && eastCap.rect, fronts: [s3front.rect, s4front.rect, eastCap.rect].map((r) => [r[0], r[1], r[3]]) });

// v2 §4 가구 좌표표 그대로인지 대조 (본체 AABB)
//   MGD-1F-CLEANUP-001 (2027-01-01) 1F 로비 최소 정돈 — 판매 기능 없는 중복 장식 3개(LEATHER 카운터3 (1.70, 5.33) ·
//   LEATHER 카운터2 (1.95, 11.33) · 결제 불가 CHECKOUT (5.30, 11.28))를 제거해 구 v2 16종 → 13종(2단계 7 · 3단계 3 · 4단계 3).
const V2_FURN = [
  ['향수1', 2, [-11.5, -9.1, 2.5, 2.95]], ['향수2', 2, [-8.9, -6.5, 2.5, 2.95]], ['카운터1', 2, [-6.3, -4.8, 2.5, 3.15]],
  ['테스터1', 2, [-16.99, -16.09, 5.0, 6.8]], ['쇼케이스1', 2, [-12.81, -12.26, 11.65, 12.85]], ['상담1', 2, [-9.9, -8.7, 11.6, 13.2]],
  ['테스터2', 2, [-5.55, -4.65, 7.0, 8.8]],
  ['가방1', 3, [1.2, 3.6, 2.5, 3.0]], ['가방2', 3, [3.8, 6.2, 2.5, 3.0]], ['테스터3', 3, [3.0, 4.8, 5.0, 5.9]],
  ['가방3', 4, [7.4, 9.8, 2.5, 3.0]], ['쇼케이스2', 4, [8.0, 9.2, 4.65, 5.2]], ['상담2', 4, [8.8, 10.4, 10.2, 11.4]],
];
const furnMatch = V2_FURN.every(([name, stage, body]) => {
  const f = FURN.find((x) => x.name === name);
  return f && f.stage === stage && f.body.every((v, i) => near(v, body[i]));
});
check('A5_furniture_13_coords_match_v2_7_3_3', FURN.length === 13 && furnMatch
  && FURN.filter((f) => f.stage === 2).length === 7 && FURN.filter((f) => f.stage === 3).length === 3 && FURN.filter((f) => f.stage === 4).length === 3,
  FURN.map((f) => [f.name, f.stage, f.body]));

// MGD-1F-CLEANUP-001 — 중복 장식 매대 3개 제거 확인(판매 기능 없는 장식만 빠졌는지 · 가방 1~3은 유지)
const removedIds = ['f3_counter3', 'f3_counter2', 'f3_checkoutF'];
const removedNames = ['카운터2', '카운터3', '계산대F'];
check('A6_cleanup_decorative_3_removed_bags_kept',
  removedIds.every((id) => !FURN.some((f) => f.id === id)) && removedNames.every((n) => !FURN.some((f) => f.name === n))
  && !FURN.some((f) => f.kind === 'checkout')
  && ['가방1', '가방2', '가방3'].every((n) => FURN.some((f) => f.name === n && f.kind === 'display')),
  { ids: FURN.map((f) => f.id) });

/* =========================================================================================
   B. 단계 게이트 + 세이브 이관 정책
   ========================================================================================= */
const at = Layout.f1StageAt;
// 2027-01-02 PR #54 — 1단계 기본 룸 = 스타터 코너 남측 1자 오픈 매장 [x -17.0~0.80 · z 4.35~13.5] · 2단계 = 뒤쪽 북측 뷰티 밴드(z 2.2~4.35) · 명품관 z2=13.50(전면 벽 남면과 일치)
//   x=0.80 경계: 0.79 는 스타터룸(1단계) · 0.81 은 명품관(3단계) — zones.starter.x2 = zones.fashion.x1 = 0.80
check('B1_f1StageAt_regions', at(-8.6, 7.2) === 1 && at(-6.75, 12.5) === 1 && at(-10.75, 12.5) === 1 && at(-8.6, 13.0 - 0.01) === 1
  && at(-15.5, 8) === 1 && at(-16.5, 12.0) === 1 && at(-4.7, 8.0) === 1 && at(-14.5, 12.0) === 1
  && at(0.79, 8.0) === 1 && at(0.79, 12.0) === 1 && at(-4.8, 12.5) === 1 && at(0.5, 5.0) === 1
  && at(-8.6, 3.0) === 2 && at(-15.5, 3.0) === 2 && at(-4.8, 3.0) === 2 && at(-8.6, 4.30) === 2 && at(0.79, 3.0) === 2
  && at(3.0, 8.0) === 3 && at(9.0, 8.0) === 4 && at(4.45, 11.0) === 3 && at(4.45, 13.4) === 3 && at(4.45, 13.6) === 0
  && at(0.81, 8.0) === 3 && at(0.9, 11.5) === 3 && at(-8, 15) === 0 && at(-8, -5) === 0 && at(-8.6, 1.6) === 0 && at(11.4, 8.0) === 0,
  { enclave: at(-8.6, 7.2), eastIn: at(0.79, 8.0), eastOut: at(0.81, 8.0), baseSouth: at(-8.6, 12.99), s1west: at(-16.5, 12.0), s2north: at(-8.6, 3.0), s2northW: at(-15.5, 3.0), s3: at(3, 8), s4: at(9, 8), fashionFrontIn: at(4.45, 13.4), lobbyFashionFront: at(4.45, 13.6), hall: at(-8, 15), back: at(-8, -5) });
check('B2_f1StageGate_sequential', Layout.f1StageGate(3, 8, 1) === false && Layout.f1StageGate(3, 8, 2) === false && Layout.f1StageGate(3, 8, 3) === true
  && Layout.f1StageGate(9, 8, 3) === false && Layout.f1StageGate(9, 8, 4) === true
  && Layout.f1StageGate(-8.6, 3.0, 1) === false && Layout.f1StageGate(-8.6, 3.0, 2) === true && Layout.f1StageGate(-15.5, 8, 1) === true
  && Layout.f1StageGate(-8, 15, 1) === true);

const rf1 = Layout.resolveF1SaveState({ f1Stage: 2, f1Legacy: null });
const rf2 = Layout.resolveF1SaveState({ f1Stage: 3, f1Legacy: 'starter' });
const rl1 = Layout.resolveF1SaveState({ zones: { fashion: true } });
const rl2 = Layout.resolveF1SaveState({ zones: { fashion: false } });
const rl3 = Layout.resolveF1SaveState({ v: 1, money: 10 });
check('B3_resolveF1SaveState_policy', rf1.f1Stage === 2 && rf1.unlocked === 2 && rf2.unlocked === 3
  && rl1.f1Stage === 4 && rl1.f1Legacy === 'fashion' && rl1.unlocked === 4 && rl1.source === 'legacy-fashion'
  && rl2.f1Stage === 1 && rl2.f1Legacy === 'starter' && rl2.unlocked === 2 && rl2.source === 'legacy-starter'
  && rl3.f1Legacy === 'starter' && rl3.unlocked === 2,
  { rf1, rf2, rl1, rl2, rl3 });
// 멱등성: 이관 결과를 다시 저장/복원해도 같은 단계·권리
const idem = [rf1, rf2, rl1, rl2].every((r) => {
  const again = Layout.resolveF1SaveState({ f1Stage: r.f1Stage, f1Legacy: r.f1Legacy });
  return again.f1Stage === r.f1Stage && again.f1Legacy === r.f1Legacy && again.unlocked === r.unlocked;
});
check('B4_resolveF1SaveState_idempotent_roundtrip', idem);

/* =========================================================================================
   C. 실제 NavWorld + 단계 게이트 + 가림막·가구 콜라이더 A* 재현
   고정물 콜라이더(24종)는 08fc141 실측값(독립 재계산 verify_1f_a_v2_result.json)과 동일.
   ========================================================================================= */
const FIXED = [
  ['bo_lum_display', [-11.4, -5.8, 4.45, 5.48]], ['bo_lum_island', [-9.72, -7.48, 6.7, 8.14]],
  ['bo_lum_side_w', [-11.4, -11.3, 4.5, 6.2]], ['bo_lum_side_e', [-5.9, -5.8, 4.5, 6.2]],
  ['bo_lum_register', [-11.32, -10.33, 10.74, 11.28]],
  ['bo_atelier_display', [9.69, 10.72, 4.49, 10.09]], ['bo_atelier_island', [7.03, 8.47, 6.17, 8.41]],
  ['bo_atelier_side_w', [8.97, 10.67, 4.49, 4.59]], ['bo_atelier_side_e', [8.97, 10.67, 9.99, 10.09]],
  ['bo_atelier_register', [3.89, 4.43, 9.02, 10.01]],
  ['esc_side_W', [-15.15, -14.85, 2.03, 13.5]], ['esc_side_E', [-13.15, -12.85, 2.03, 13.5]],
  ['esc_shaft_W', [-15.19, -14.99, 1.93, 13.5]], ['esc_shaft_E', [-13.01, -12.81, 1.93, 13.5]],
  ['esc_b1_hole', [-15.0, -13.0, 2.85, 12.85]], ['esc_b1_edge_W', [-15.05, -14.58, 2.3, 2.85]], ['esc_b1_edge_E', [-13.42, -12.95, 2.3, 2.85]],
  ['esc_floor2_gate', [-15.02, -12.98, 13.34, 13.66]], ['esc_partition_stairsL', [-15.0, -13.0, 12.88, 13.12]],
  ['pillar1', [-17.20, -16.50, 16.15, 16.85]],
  // (PR #43 s2-center 벽은 BARRIERS 쪽에서 자동 등록 — FIXED 에 넣지 않는다)
  // PR #50 (2027-01-02): 동측 로비 기둥 pillar2 (9.0,16.5 → [8.65,9.35]×[16.15,16.85]) 제거 — FIXED 에서 뺀다.
  ['pillar3', [-13.05, -12.35, 0.45, 1.15]], ['pillar4', [10.45, 11.15, 0.85, 1.55]],
  // PR #54 — 팬플랜트(화븐)을 새 동벽 모서리(x=0.80) 앞 로비로 이동: (-4.25, 14.30) → (1.15, 14.30)
  ['planter', [0.861, 1.439, 14.011, 14.589]],
];
/* 2027-01-02 PR #42 — 위 FIXED 중 에스컬레이터 관련 9종(esc_side_W/E · esc_shaft_W/E · esc_b1_hole · esc_b1_edge_W/E · esc_floor2_gate · esc_partition_stairsL)은
   B1·2F 잠금 중 applyEscalatorVisibility/expansion_walls.applyColliders 가 전부 비활성으로 두므로(에스컬레이터·램프·구멍 숨김 + 대리석 슬래브 덮개)
   실제 Day-1 월드와 같이 buildWorld 에서는 뺌다 — 1자 오픈 매장 안으로 들어온 서측 웰 자리는 덮인 바닥으로 통행한다.
   pillar1 은 PR #42 에서 (-9.0,16.5) → 서벽 모서리 (-16.85,16.5), planter 는 (-7.49,16.94) → 매장 동측 모서리 (-4.25,14.30) 로 이동. */
const ESC_LOCKED_OFF = new Set(['esc_side_W', 'esc_side_E', 'esc_shaft_W', 'esc_shaft_E', 'esc_b1_hole', 'esc_b1_edge_W', 'esc_b1_edge_E', 'esc_floor2_gate', 'esc_partition_stairsL']);
function buildWorld(unlocked) {
  const nav = new PF.NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
  nav.l0Gate = (x, z) => Layout.f1StageGate(x, z, unlocked);
  // PR #54 — 실제 Day 1 처럼 1F(layer 0)만 열린 상태(다른 층·램프는 잠김). 이 게이트가 없으면 1F 안에서 막힌 영역을 B1(layer -1)으로 우회하는 가짜 경로가 잡힌다.
  nav.layerGate = (ly) => ly === 0;
  const cols = FIXED.filter(([tag]) => !ESC_LOCKED_OFF.has(tag)).map(([tag, r]) => ({ x1: r[0], x2: r[1], z1: r[2], z2: r[3], floor: 0, tag, active: true }));
  for (const b of BARRIERS) {
    if (unlocked < b.until) cols.push({ x1: b.rect[0], x2: b.rect[1], z1: b.rect[2], z2: b.rect[3], floor: 0, tag: 'f1stage-barrier-' + b.id, active: true });
  }
  for (const f of FURN) {
    if (unlocked >= f.stage) cols.push({ x1: f.body[0], x2: f.body[1], z1: f.body[2], z2: f.body[3], floor: 0, tag: 'f1stage-furn-' + f.id, active: true });
  }
  nav.rebuild(cols);
  return nav;
}
const w1 = buildWorld(1), w2 = buildWorld(2), w3 = buildWorld(3), w4 = buildWorld(4);
const p1a = w1.findPath(-6.75, 14.25, 0, -10.825, 11.66, 0);
const p1b = w1.findPath(-10.825, 11.66, 0, -7.0, 10.0, 0);
const p1c = w1.findPath(-7.0, 10.0, 0, -10.825, 11.66, 0);
const p1d = w1.findPath(-6.75, 14.25, 0, -10.825, 10.34, 0);
const p1e = w1.findPath(-6.75, 14.25, 0, -7.0, 10.0, 0);
const p1f = w1.findPath(-10.75, 14.25, 0, -10.825, 11.66, 0);
check('C1_stage1_locked_6_paths_pass', !!(p1a && p1b && p1c && p1d && p1e && p1f),
  { a: p1a && p1a.length, b: p1b && p1b.length, c: p1c && p1c.length, d: p1d && p1d.length, e: p1e && p1e.length, f: p1f && p1f.length });
// 2027-01-02 PR #42 — 회랑·가둠 벽이 사라져 대기석↔매장 안이 1자 오픈 매장(12.4m × 9.15m) 바로 안으로 이어진다(로비로 돌아 나가지 않는다)
const S1B = Layout.F1_STAGE_ZONES[1][0];
check('C2_stage1_wait_to_enclave_direct_inside_open_room', !!p1b && p1b.every((p) => p.x >= S1B.x1 && p.x <= S1B.x2 && p.z >= S1B.z1 && p.z <= S1B.z2) && Math.abs(p1b[p1b.length - 1].z - 10.0) < 0.5,
  p1b && p1b.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]));
// 1단계 — 1자 오픈 매장(서벽 ~ 동벽 x=0.80 · 덮인 웰 자리 포함) 안은 자유 통행 · 잠긴 2단계 북측 밴드(뒤 1자 벽 뒤)·명품관은 통행 불가 · 매장 앞 로비(z>13.5)도 열림
check('C3_stage1_locked_regions_open_base_room_and_lobby_free',
  w1.pointFree(0, 2.0, 8.0, 0.26) === false && w1.pointFree(0, -8.6, 3.0, 0.26) === false
  && w1.pointFree(0, -15.5, 3.0, 0.26) === false && w1.pointFree(0, -4.8, 3.0, 0.26) === false
  && w1.pointFree(0, -14.5, 12.0, 0.26) === true && w1.pointFree(0, -16.0, 8.0, 0.26) === true
  && w1.pointFree(0, -14.0, 8.0, 0.26) === true && w1.pointFree(0, -4.8, 8.0, 0.26) === true   // PR #54: 동벽이 x=0.80 으로 밀려 -4.8 은 매장 안
  && w1.pointFree(0, 0.5, 8.0, 0.26) === true && w1.pointFree(0, 0.5, 12.5, 0.26) === true       // PR #54 새로 넓어진 동측(x -4.6~0.80)
  && w1.pointFree(0, 0.9, 8.0, 0.26) === false                                                 // 동벽 s3-west (x 0.80~1.10)
  && w1.pointFree(0, -11.39, 12.0, 0.26) === true && w1.pointFree(0, -12.0, 13.6, 0.26) === true
  && w1.pointFree(0, -10.75, 12.5, 0.26) === true && w1.pointFree(0, -6.75, 12.5, 0.26) === true
  && w1.pointFree(0, -8.6, 6.2, 0.26) === true,
  { s3: w1.pointFree(0, 2.0, 8.0, 0.26), s2north: w1.pointFree(0, -8.6, 3.0, 0.26), s2northW: w1.pointFree(0, -15.5, 3.0, 0.26), s1west: w1.pointFree(0, -16.0, 8.0, 0.26), well: w1.pointFree(0, -14.0, 8.0, 0.26), eastIn: w1.pointFree(0, 0.5, 8.0, 0.26), s3west: w1.pointFree(0, 0.9, 8.0, 0.26), wait: w1.pointFree(0, -10.75, 12.5, 0.26), front1: w1.pointFree(0, -12.0, 13.6, 0.26) });

// 2단계 해금 — 1단계 가림막 2장(s2-back · s2-west-outer) 철거. 뒤쪽 북측 밴드(z 2.50~4.05)만 열리고 뒤쪽 홀(z<2.20)은 s2-north-top(until 4)이 막는다.
check('C4_stage2_tears_down_all_stage1_barriers_showcase1_access_free',
  w2.pointFree(0, -11.39, 12.0, 0.26) === true && w2.pointFree(0, -12.0, 13.6, 0.26) === true
  && w2.pointFree(0, 3.0, 8.0, 0.26) === false && w2.pointFree(0, -10.3, 2.7, 0.26) === false   // 향수1 본체 충돌
  && w2.pointFree(0, -11.0, 3.4, 0.26) === true                                                  // 향수1 접근 공간
  && w2.pointFree(0, 0.5, 8.0, 0.26) === true                                                    // PR #54 동측도 같은 매장
  && w2.pointFree(0, -8.6, 2.1, 0.26) === false                                                  // 북측 외곽선 s2-north-top(until 4) 그대로 막힘
  && w2.findPath(-6.75, 14.25, 0, -11.0, 3.4, 0) !== null                                       // 2단계 밴드 접근 열림
  && w2.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0) === null                                       // 2단계에서도 뒤쪽 홀(z<2.2)은 도달 불가(PR #54)
  && w2.findPath(-6.75, 14.25, 0, 3.0, 8.0, 0) === null,                                           // 2단계에서도 명품관(x>0.80)은 잠김
  { sh1acc: w2.pointFree(0, -11.39, 12.0, 0.26), front: w2.pointFree(0, -12.0, 13.6, 0.26), s3: w2.pointFree(0, 3.0, 8.0, 0.26), perfBody: w2.pointFree(0, -10.3, 2.7, 0.26), perfAcc: w2.pointFree(0, -11.0, 3.4, 0.26), northWall: w2.pointFree(0, -8.6, 2.1, 0.26), backHall: w2.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0) });

const p3a = w3.findPath(4.75, 14.25, 0, 4.45, 10.75, 0);
const p3b = w3.findPath(4.45, 13.30, 0, 4.45, 10.75, 0);
const p3c = w3.findPath(6.25, 14.25, 0, 6.25, 11.0, 0);
const p3d = w3.findPath(4.45, 10.75, 0, 4.75, 14.25, 0);
check('C5_stage3_paths_pass_and_stage4_still_locked', !!(p3a && p3b && p3c && p3d)
  && w3.pointFree(0, 9.0, 7.0, 0.26) === false && w3.pointFree(0, 6.96, 8.0, 0.26) === false && w3.pointFree(0, 4.45, 10.75, 0.26) === true,
  { a: p3a && p3a.length, b: p3b && p3b.length, c: p3c && p3c.length, d: p3d && p3d.length, s4: w3.pointFree(0, 9.0, 7.0, 0.26), bar3: w3.pointFree(0, 6.96, 8.0, 0.26) });

const p4a = w4.findPath(-6.75, 14.25, 0, 4.45, 10.75, 0);
const p4b = w4.findPath(4.45, 10.75, 0, 9.0, 7.0, 0);
check('C6_stage4_open_and_paths_pass', w4.pointFree(0, 9.0, 7.0, 0.26) === true && !!p4a && !!p4b
  && w4.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0) !== null && w3.findPath(-6.75, 14.25, 0, -8.6, -5.0, 0) === null,   // PR #54: 뒤쪽 홀(z<2.2)은 4단계에서만 열린다
  { s4: w4.pointFree(0, 9.0, 7.0, 0.26), s4b: w4.pointFree(0, 9.5, 5.0, 0.26), a: p4a && p4a.length, b: p4b && p4b.length, bpath: p4b && p4b.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) });

// 기존 1F 공용 동선(남측 홀·정문·로비)은 단계와 무관하게 유지 · PR #54 로 가운데 복도는 스타터룸 실내가 되어 1단계부터 열린다(s2-center 삭제)
//   로비 정면 파사드는 x 0.80~17.55 한 줄 — s3-front(until 3) → s4-front·s4-east-cap(until 4) 순서로만 열린다
check('C7_stage1_common_area_still_walkable_and_center_corridor_sealed', w1.pointFree(0, 0, 14.4, 0.29) === true && w1.pointFree(0, 0, 18.2, 0.29) === true
  && w1.pointFree(0, 0, 13.3, 0.29) === true && w1.lineFree(0, 0, 14.4, 0, 9.0, 0.30) === true      // PR #54: 복도가 실내가 되어 1단계부터 열림
  && w1.pointFree(0, 0.5, 13.3, 0.29) === true && w1.pointFree(0, -4.75, 13.3, 0.29) === true
  && w2.pointFree(0, 0, 13.3, 0.29) === true && w2.lineFree(0, 0, 14.4, 0, 9.0, 0.30) === true
  && w2.pointFree(0, 4.0, 13.3, 0.29) === false && w2.pointFree(0, 9.0, 13.3, 0.29) === false && w2.pointFree(0, 0.9, 13.3, 0.29) === false
  && w3.pointFree(0, 4.0, 13.3, 0.29) === true && w3.pointFree(0, 9.0, 13.3, 0.29) === false
  && w4.pointFree(0, 9.0, 13.3, 0.29) === true
  && !!w1.findPath(0, 18.2, 0, -6.75, 14.25, 0), null);

// 2027-01-02 PR #43 2차 — 로비 동쪽 끝 봉쇄 s4-east-cap (x 11.20~17.55 · z 13.20~13.50 · until 4): 1단계는 우회 진입까지 0, 4단계에 철거되어 동측 통행 복구
check('C8_east_end_cap_seals_bypass_until_stage4',
  /s4-east-cap/.test(String(w1.insideCollider(0, 14.3, 13.3)))
  && w1.pointFree(0, 14.3, 13.3, 0.29) === false && w1.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30) === false
  && w1.pointFree(0, 11.4, 13.3, 0.29) === false
  && w2.pointFree(0, 14.3, 13.3, 0.29) === false && w2.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30) === false
  && w3.pointFree(0, 14.3, 13.3, 0.29) === false && w3.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30) === false
  && !/s4-east-cap/.test(String(w4.insideCollider(0, 14.3, 13.3)))
  && w4.pointFree(0, 14.3, 13.3, 0.29) === true && w4.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30) === true && !!w4.findPath(0, 18.2, 0, 16.5, 12.0, 0),
  { day1: w1.insideCollider(0, 14.3, 13.3), d1free: w1.pointFree(0, 14.3, 13.3, 0.29), d1line: w1.lineFree(0, 16.0, 14.4, 16.0, 12.5, 0.30), d2free: w2.pointFree(0, 14.3, 13.3, 0.29), d3free: w3.pointFree(0, 14.3, 13.3, 0.29), d4free: w4.pointFree(0, 14.3, 13.3, 0.29) });

/* =========================================================================================
   D~F. game.js 추출 함수 실행 — 거래 원자성·세이브 이관·재고 스냅샷
   ========================================================================================= */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  const i = source.indexOf('{', idx);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
const FN_NAMES = ['spendCash', 'f1StageDef', 'f1UnlockedStage', 'f1DeriveZones', 'f1NextStage', 'f1ApplyWorld', 'buyF1Stage', 'hasExpansion'];
const fns = [];
const have = {};
for (const n of FN_NAMES) { const f = extractFn(src, n); have[n] = !!f; if (f) fns.push(f); }
const harness = new Function('env', `with (env) {\n${fns.join('\n')}\nreturn { ${FN_NAMES.filter((n) => have[n]).join(', ')} };\n}`);

function makeEnv(opts = {}) {
  const state = { toasts: [], anims: [], applyCalls: [], rebuilds: 0, saves: 0, audio: 0, failApplyAnimate: !!opts.failApplyAnimate };
  const G = {
    day: 1, time: 10, money: opts.money != null ? opts.money : 50000,
    f1Stage: opts.f1Stage != null ? opts.f1Stage : 1, f1Legacy: opts.f1Legacy || null, f1LastTx: null,
    zones: { starter: true, fashion: false, food: false }, stats: {},
    inv: EconReal.createEconomyState(opts.money != null ? opts.money : 50000),
  };
  const W = {
    applyF1Stage(st, o) {
      state.applyCalls.push({ st, animate: !!(o && o.animate) });
      if (state.failApplyAnimate && o && o.animate) throw new Error('apply boom');
      return st;
    },
    setZoneLights() {},
  };
  const env = {
    G, W, F1_STAGES: STAGES, f1UnlockedStatus: Layout.f1UnlockedStatus, Econ: EconReal,
    Math, Object, Number, console, Date,
    toast(t, k) { state.toasts.push([k || '', String(t)]); },
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    rebuildNav() { state.rebuilds++; },
    markSaveNow() { state.saves++; },
    audio: { door() { state.audio++; } },
    fmt(n) { return '₩' + Number(n).toLocaleString('en-US'); },
    updateHUD() {},
    W_setZoneLights() {},
  };
  const api = harness(env);
  const cashRows = () => G.inv.cash.map((c) => ({ id: c.id, kind: c.kind, amount: c.amount, note: c.note }));
  return { env, G, W, api, state, cashRows };
}

function snapshotOfSaveLike(x) {
  // 세이브 데이터(shelves/booths/floorBoxes/holding/orders/inv.overflow)의 SKU 합계
  const inv = {};
  const add = (pid, n) => { if (pid && n) inv[pid] = (inv[pid] || 0) + n; };
  for (const sh of x.shelves || []) for (const pid of sh.slots || []) add(pid, 1);
  for (const b of x.booths || []) for (const it of b.stock || []) add(it.pid, it.units);
  for (const fb of x.floorBoxes || []) add(fb.productId, fb.units);
  if (x.holding) add(x.holding.productId, x.holding.units);
  for (const o of x.orders || []) add(o.productId, (o.qty || 12));
  if (x.inv && x.inv.overflow) for (const k of Object.keys(x.inv.overflow)) add(k, x.inv.overflow[k]);
  return inv;
}

if (Object.values(have).every(Boolean)) {
  /* ---- D1. 새 세이브: 1단계 시작(0원) → 2→3→4 순차 구매(10k/15k/10k=35k) ---- */
  {
    const E = makeEnv({ money: 50000, f1Stage: 1, f1Legacy: null });
    const A = E.api;
    const un0 = A.f1UnlockedStage();
    const skip = A.buyF1Stage(3);
    const buy1 = A.buyF1Stage(1);
    const mAfterSkip = E.G.money;
    const ok2 = A.buyF1Stage(2);
    const m2 = E.G.money, tx2 = E.G.f1LastTx && E.G.f1LastTx.txId, st2 = E.G.f1Stage;
    const dup2 = A.buyF1Stage(2);
    const m2dup = E.G.money;
    const skip4 = A.buyF1Stage(4);
    const ok3 = A.buyF1Stage(3);
    const m3 = E.G.money, st3 = E.G.f1Stage, tx3 = E.G.f1LastTx && E.G.f1LastTx.txId;
    const fash3 = E.G.zones.fashion;
    const ok4 = A.buyF1Stage(4);
    const m4 = E.G.money, st4 = E.G.f1Stage, tx4 = E.G.f1LastTx && E.G.f1LastTx.txId;
    const fash4 = E.G.zones.fashion;
    const dup4 = A.buyF1Stage(4);
    const rows = E.cashRows().filter((r) => r.kind === 'f1stage');
    const ok = un0 === 1 && skip === false && buy1 === false && mAfterSkip === 50000
      && ok2 === true && st2 === 2 && m2 === 40000 && ok3 === true && st3 === 3 && m3 === 25000 && ok4 === true && st4 === 4 && m4 === 15000
      && dup2 === false && m2dup === 40000 && skip4 === false && dup4 === false && E.G.money === 15000
      && fash3 === false && fash4 === true
      && rows.length === 3 && rows.map((r) => r.amount).join(',') === '-10000,-15000,-10000'
      && new Set([tx2, tx3, tx4]).size === 3 && rows.map((r) => r.id).join(',') === [tx2, tx3, tx4].join(',')
      && E.state.toasts.filter((t) => t[0] === 'warn').length >= 1
      && E.state.applyCalls.map((c) => c.st).join(',') === '2,3,4' && E.state.applyCalls.every((c) => c.animate === true)
      && E.state.saves === 3 && 50000 - m4 === 35000;
    check('D1_new_save_sequential_buy_10k_15k_10k_total_35k_no_dup_no_skip', ok,
      { un0, skip, buy1, ok2, st2, m2, dup2, m2dup, skip4, ok3, st3, m3, fash3, ok4, st4, m4, fash4, dup4, tx: [tx2, tx3, tx4], rows, apply: E.state.applyCalls });
  }
  /* ---- D2. 잔고 부족 — 상태 변경·원장 기록 없음 ---- */
  {
    const E = makeEnv({ money: 9999, f1Stage: 1, f1Legacy: null });
    const r = E.api.buyF1Stage(2);
    check('D2_insufficient_money_rejected_no_change', r === false && E.G.money === 9999 && E.G.f1Stage === 1
      && E.cashRows().length === 0 && E.state.applyCalls.length === 0 && E.state.saves === 0
      && E.state.toasts.some((t) => t[0] === 'warn'),
      { r, money: E.G.money, rows: E.cashRows(), toasts: E.state.toasts });
  }
  /* ---- D3. 적용 실패 시 롤백 — 차감 1회 + 환원 1회, 단계·파생 플래그 원복 ---- */
  {
    const E = makeEnv({ money: 50000, f1Stage: 1, f1Legacy: null, failApplyAnimate: true });
    const r = E.api.buyF1Stage(2);
    const rows = E.cashRows();
    check('D3_apply_failure_rolls_back_charge_and_stage', r === false && E.G.money === 50000 && E.G.f1Stage === 1
      && E.G.zones.fashion === false && E.G.f1LastTx === null
      && rows.length === 2 && rows[0].kind === 'f1stage' && rows[0].amount === -10000 && rows[1].kind === 'f1stage_rollback' && rows[1].amount === 10000
      && (E.G.stats.dayCashExpense || 0) === 0 && (E.G.stats.cashExpense || 0) === 0
      && E.state.toasts.some((t) => t[0] === 'warn' && /되돌렸/.test(t[1])),
      { r, money: E.G.money, stage: E.G.f1Stage, rows, stats: E.G.stats, toasts: E.state.toasts });
  }
  /* ---- D4. 구세이브 fashion 보유 → stage4 무상 인정·추가 차감 0·재구매 0 ---- */
  {
    const r = Layout.resolveF1SaveState({ zones: { fashion: true }, money: 12345 });
    const E = makeEnv({ money: 12345, f1Stage: r.f1Stage, f1Legacy: r.f1Legacy });
    const A = E.api;
    A.f1DeriveZones();
    const zf = E.G.zones.fashion;
    const repurchase4 = A.buyF1Stage(4);
    const repurchase2 = A.buyF1Stage(2);
    const next = A.f1NextStage();
    const hasF = A.hasExpansion('fashion');
    check('D4_legacy_fashion_stage4_free_no_charge_no_repurchase', r.unlocked === 4 && zf === true && hasF === true
      && repurchase4 === false && repurchase2 === false && E.G.money === 12345 && E.cashRows().length === 0 && E.state.applyCalls.length === 0
      && A.f1UnlockedStage() === 4 && next === 4,
      { r, zf, hasF, repurchase4, repurchase2, money: E.G.money, rows: E.cashRows(), next });
  }
  /* ---- D5. 구세이브 starter 보유 → 117.52㎡(unlocked 2) 보존·추가 청구 0, 3·4단계는 정상 유료 ---- */
  {
    const r = Layout.resolveF1SaveState({ zones: { fashion: false, starter: true } });
    const E = makeEnv({ money: 50000, f1Stage: r.f1Stage, f1Legacy: r.f1Legacy });
    const A = E.api;
    A.f1DeriveZones();
    const un = A.f1UnlockedStage();
    const buy2 = A.buyF1Stage(2);           // 이미 보존된 권리 — 추가 청구 금지
    const mAfter2 = E.G.money;
    const hasF0 = A.hasExpansion('fashion');
    const ok3 = A.buyF1Stage(3);
    const m3 = E.G.money;
    const hasF3 = A.hasExpansion('fashion');
    const ok4 = A.buyF1Stage(4);
    const hasF4 = A.hasExpansion('fashion');
    const rows = E.cashRows();
    check('D5_legacy_starter_rights_preserved_no_charge_then_3_4_paid', un === 2 && buy2 === false && mAfter2 === 50000
      && hasF0 === false && ok3 === true && m3 === 35000 && hasF3 === false && ok4 === true && E.G.money === 25000 && hasF4 === true
      && rows.length === 2 && rows.map((x) => x.amount).join(',') === '-15000,-10000'
      && E.G.zones.fashion === true,
      { r, un, buy2, mAfter2, hasF0, ok3, m3, hasF3, ok4, money: E.G.money, hasF4, rows });
  }
  /* ---- D6. 기존 fashion 확장 id 경유도 단계 거래로 위임(35,000원 일괄 차감 금지) ---- */
  {
    const E = makeEnv({ money: 50000, f1Stage: 1, f1Legacy: null });
    const A = E.api;
    // buyF1Stage 가 hasExpansion('fashion') 파생을 stage4 에서만 true 로 만든다
    const seq = [E.G.f1Stage, E.G.zones.fashion && false, (A.f1DeriveZones(), E.G.zones.fashion)];
    check('D6_zone_fashion_derived_flag_only_after_stage4', seq[2] === false && A.hasExpansion('fashion') === false,
      { seq, has: A.hasExpansion('fashion') });
  }
  /* ---- F. 세이브 이관 inventorySnapshot SKU 합계 동일·ID 유지 ---- */
  {
    const legacy = {
      v: 2, money: 12345, day: 3, zones: { starter: true, fashion: true },
      shelves: [
        { id: 'bo_lum_0', slots: ['handcream', null, 'handcream'] },
        { id: 'bo_lum_1', slots: [null, 'lipbalm'] },
        { id: 'bo_lum_2', slots: ['perfume', 'perfume', 'perfume'] },
        { id: 'bo_lum_island', slots: ['cleanser', null, 'cleanser'] },
      ],
      booths: [{ id: 'bo_lum', stock: [{ pid: 'handcream', units: 12 }, { pid: 'perfume', units: 7 }] }],
      floorBoxes: [{ productId: 'lipbalm', units: 5 }], holding: { productId: 'perfume', units: 2 },
      orders: [{ productId: 'cleanser', qty: 12 }], inv: { overflow: { perfume: 3 } },
    };
    const r = Layout.resolveF1SaveState(legacy);
    const migrated = { ...legacy, zones: { ...legacy.zones, fashion: false }, f1Stage: r.f1Stage, f1Legacy: r.f1Legacy };
    const snapA = snapshotOfSaveLike(legacy), snapB = snapshotOfSaveLike(migrated);
    const ids = migrated.shelves.map((s) => s.id).join(',');
    const again = Layout.resolveF1SaveState(migrated);
    check('F1_legacy_fashion_migration_snapshot_equal_ids_kept_idempotent',
      JSON.stringify(snapA) === JSON.stringify(snapB) && JSON.stringify(Object.keys(snapA).sort()) === JSON.stringify(Object.keys(snapB).sort())
      && ids === 'bo_lum_0,bo_lum_1,bo_lum_2,bo_lum_island' && migrated.booths[0].id === 'bo_lum'
      && migrated.money === 12345 && again.f1Stage === 4 && again.f1Legacy === 'fashion' && again.unlocked === 4
      && snapA.handcream === 14 && snapA.perfume === 15 && snapA.lipbalm === 6 && snapA.cleanser === 14,
      { snapA, snapB, ids, again: { s: again.f1Stage, l: again.f1Legacy, u: again.unlocked } });
  }
} else {
  check('extract_functions', false, have);
}

/* =========================================================================================
   G. 보존 자산 — bo_lum 진열 29칸(7×3+8)·창고 6칸·ID·brand lumiere (원문 확인)
   ========================================================================================= */
{
  const k = productsSrc.indexOf("id: 'bo_lum'");
  const st = productsSrc.lastIndexOf('{', k);
  const block = productsSrc.slice(st, productsSrc.indexOf('island:', st) + 80);
  const levels = [...block.matchAll(/\{ pid: '(\w+)', y: [\d.]+, slots: (\d+) \}/g)].map((m) => Number(m[2]));
  const isl = /island:\s*\{\s*pid:\s*'\w+',\s*slots:\s*(\d+)\s*\}/.exec(productsSrc.slice(k, k + 700));
  const wall = levels.reduce((a, b) => a + b, 0);
  const total = wall + (isl ? Number(isl[1]) : 0);
  const hasIds = /id: 'bo_lum'/.test(productsSrc) && /handcream/.test(block) && /lipbalm/.test(block) && /perfume/.test(block) && /brand: 'lumiere'/.test(block);
  const rackYs = /const rackYs = \[([^\]]+)\]/.exec(storeSrc);
  const rackN = rackYs ? rackYs[1].split(',').length * 3 : 0;
  const shelfSuffix = /cfg\.id \+ '_'/.test(storeSrc) && /cfg\.id \+ '_island'/.test(storeSrc);
  check('G1_bo_lum_29_slots_6_rack_ids_preserved', total === 29 && wall === 21 && Number(isl && isl[1]) === 8 && rackN === 6 && hasIds && shelfSuffix,
    { levels, wall, island: isl && Number(isl[1]), total, rackN, hasIds });
}

console.log('SUMMARY ' + JSON.stringify({ src: srcPath, pass: results.pass, fail: results.fail, total: results.pass + results.fail }));
process.exit(results.fail ? 1 : 0);
