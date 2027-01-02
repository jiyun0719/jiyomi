/* PR #46 첫 3분 재미 대수술 (A+B+C 통합) 단위·회귀 검증 — 2027-01-02
   실행: node --test dept-store-3d-demo/tests/pr46_first3min_fun_unit_test.mjs
   A. 계산 줄 영구 정지(데드락) — advanceQueues: 전 층 공통 queueWait>1.6 승격(거리 조건 제거)
   B. 잠긴 구역 돌발 이벤트 차단 — eventSpotUsable/usableEventSpots + 진상·분실물 후보 필터 + Day 1 해금 자리
      · 시작 스폰(-8.6, 16.8 · yaw 0 = 북쪽 LUMIÈRE 매장 정면) · 4단계 온보딩 힌트 · 하역장 안내/빛 기둥 · 문구 정정 · 선물 포장 안내
   C. 시작 잔고 80,000원 · 매대 꾹 누르기 연속 진열(STOCK_HOLD 0.15s 간격 · 1클릭=1개 유지)
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(root, 'js', 'i18n.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);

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

/* ================= A. 계산 줄 영구 정지 (advanceQueues) ================= */
test('A1. advanceQueues — 거리 조건 제거 · 전 층(queueWait>1.6) 승격 (1F bo_lum 0.52m 정지 재현 포함)', () => {
  const fn = extractFn(gameSrc, 'advanceQueues');
  assert.ok(fn);
  assert.doesNotMatch(fn, /isB1/);
  assert.doesNotMatch(fn, /distOk/);
  assert.doesNotMatch(fn, /> 0\.6/);
  const run = (regs) => new Function('env', `with (env) {\n${fn}\nadvanceQueues();\n}`)({ G: { registers: regs }, Math, console });
  for (const floor of [0, 1, -1, 3, 4]) {
    const calls = [];
    const c = { alive: true, moving: false, state: 'queue', queueWait: 2.4, pos: { x: 0, z: 12.18 }, goTo(x, z, l) { calls.push([x, z, l]); return true; } };
    const reg = { active: true, customer: null, q: [c], def: { customer: { x: 0, z: 11.66 }, floor } };
    run([reg]);
    assert.equal(c.state, 'toRegister', `floor ${floor} 승격`);
    assert.equal(c.queueWait, 0);
    assert.deepEqual(calls, [[0, 11.66, floor]]);
  }
  // 1.6초 이하 · 이동 중 · 계산 중이면 승격 안 함
  const c2 = { alive: true, moving: false, state: 'queue', queueWait: 1.6, pos: { x: 0, z: 12.18 }, goTo() { throw new Error('no'); } };
  run([{ active: true, customer: null, q: [c2], def: { customer: { x: 0, z: 11.66 }, floor: 0 } }]);
  assert.equal(c2.state, 'queue');
  const c3 = { alive: true, moving: true, state: 'queue', queueWait: 9, pos: { x: 0, z: 12.18 }, goTo() { throw new Error('no'); } };
  run([{ active: true, customer: null, q: [c3], def: { customer: { x: 0, z: 11.66 }, floor: 0 } }]);
  assert.equal(c3.state, 'queue');
  const c4 = { alive: true, moving: false, state: 'queue', queueWait: 9, pos: { x: 0, z: 12.18 }, goTo() { throw new Error('no'); } };
  run([{ active: true, customer: { alive: true }, q: [c4], def: { customer: { x: 0, z: 11.66 }, floor: 0 } }]);
  assert.equal(c4.state, 'queue');
});

/* ================= A-2. 대기열 유령(퇴장 손님) 자가 치유 ================= */
test('A2. 맨 앞에 퇴장·사망한 유령 손님이 있어도 advanceQueues 가 걷어내고 다음 손님을 승격 · leaveStore 는 대기열에서 즉시 제거', () => {
  const fn = extractFn(gameSrc, 'advanceQueues');
  assert.ok(fn);
  const run = (regs) => new Function('env', `with (env) {\n${fn}\nadvanceQueues();\n}`)({ G: { registers: regs }, Math, console });
  for (const ghost of [
    { alive: false, moving: false, state: 'leave', queueWait: 9 },
    { alive: true, moving: true, state: 'leave', _leaving: true, queueWait: 9 },
    { alive: true, moving: false, state: 'leave', _leaving: true, queueWait: 9 },
  ]) {
    const calls = [];
    const next = { alive: true, moving: false, state: 'queue', queueWait: 3, pos: { x: 0, z: 12.18 }, goTo(x, z, l) { calls.push([x, z, l]); return true; } };
    const reg = { active: true, customer: null, q: [ghost, next], def: { customer: { x: 0, z: 11.66 }, floor: 0 } };
    run([reg]);
    assert.equal(reg.q.length, 1, '유령 항목 제거');
    assert.equal(reg.q[0], next);
    assert.equal(next.state, 'toRegister', '다음 손님 승격');
    assert.deepEqual(calls, [[0, 11.66, 0]]);
  }
  // 모든 대기열이 유령 뿐이면 에러 없이 비운다
  const r2 = { active: true, customer: null, q: [{ alive: false, state: 'leave' }], def: { customer: { x: 0, z: 0 }, floor: 0 } };
  run([r2]);
  assert.equal(r2.q.length, 0);
  // leaveStore — 퇴장 시 모든 계산대 대기열에서 즉시 제거(좀도둑 이벤트 종료 등 강제 퇴장 포함)
  const leave = extractFn(gameSrc, 'leaveStore');
  assert.ok(leave);
  assert.match(leave, /if \(G\.registers\) for \(const r of G\.registers\) if \(r\.q && r\.q\.includes\(c\)\) r\.q = r\.q\.filter\(\(x\) => x !== c\);/);
});

/* ================= B. 잠긴 구역 돌발 이벤트 필터 ================= */test('B1. eventSpotUsable/usableEventSpots — 잠금 구역·벽 뒤 고립·충돌 자리 제외, 해금+통행+도달만 통과', () => {
  const usable = extractFn(gameSrc, 'eventSpotUsable');
  const filterFn = extractFn(gameSrc, 'usableEventSpots');
  assert.ok(usable && filterFn);
  const calls = [];
  const env = {
    EVENT_REACH_SEED: { x: -2, z: 14.2 },
    f1UnlockedStage: () => 1,
    f1StageGate: (x, z, st) => Layout.f1StageGate(x, z, st),
    nav: {
      pointFree: (f, x, z, r) => !(x === -8.4 && z === 7.4),                         // 그 자리는 콜라이더 안
      // 1F 로비(z ≥ 13.5)에서 스타터 룸(x ≤ -4.6)으로만 진입 가능 — x > -4.6 의 z<13 구역은 가림막 벽 뒤 고립
      findPath: (x0, z0, l0, x, z, l) => { calls.push([x, z]); return (z < 13 && x > -4.6) ? null : [{ x, z }]; },
    },
    Math,
  };
  const api = new Function('env', `with (env) {\n${usable}\n${filterFn}\nreturn { eventSpotUsable, usableEventSpots };\n}`)(env);
  const trouble = [[-0.5, 8.5], [2.6, 6.4], [-8.4, 7.4], [-6.2, 3.4], [6.6, 4.2], [-10.6, 2.6], [-8.4, 11.4], [-12.5, 11.5], [-6.1, 11.5]];
  const ok = api.usableEventSpots(trouble).map((p) => p.join(','));
  assert.deepEqual(ok, ['-8.4,11.4', '-12.5,11.5', '-6.1,11.5']);
  // lost 는 { x, z } 객체 배열 — 같은 필터가 그대로 동작
  const lost = [{ x: 0.4, z: 11.4 }, { x: -6.0, z: 11.2 }, { x: -10.4, z: 8.6 }, { x: 6.6, z: 9.2 }];
  assert.deepEqual(api.usableEventSpots(lost).map((s) => `${s.x},${s.z}`), ['-6,11.2', '-10.4,8.6']);
  assert.ok(calls.length > 0);
});

test('B2. spawnTrouble·spawnLostItem 은 해금 구역 필터를 타고, 후보 0이면 이벤트를 띄우지 않는다', () => {
  const tr = extractFn(gameSrc, 'spawnTrouble');
  const lo = extractFn(gameSrc, 'spawnLostItem');
  assert.ok(tr && lo);
  assert.match(tr, /usableEventSpots\(TROUBLE_SPOTS\)/);
  assert.match(tr, /if \(!spots\.length\) return null/);
  assert.match(tr, /const free = spots\.filter/);
  assert.match(lo, /usableEventSpots\(LOST_SPOTS\)/);
  assert.match(lo, /if \(!spots\.length\) return null/);
  assert.doesNotMatch(lo, /LOST_SPOTS\[Math\.floor/);
  // TROUBLE_SPOTS 정의 — Day 1 해금(스타터 룸) 안 도달 가능한 자리 3곳 포함 · 기존 잠금 구역 4곳은 gate=false(단계 1)
  const m = gameSrc.match(/const TROUBLE_SPOTS = \[([\s\S]*?)\];/);
  assert.ok(m, 'TROUBLE_SPOTS 정의');
  const pts = [...m[1].matchAll(/\[(-?[\d.]+),\s*(-?[\d.]+)\]/g)].map((x) => [Number(x[1]), Number(x[2])]);
  assert.ok(pts.length >= 9);
  const inStage1 = pts.filter(([x, z]) => Layout.f1StageGate(x, z, 1));
  assert.ok(inStage1.some(([x, z]) => x === -8.4 && z === 11.4));
  assert.ok(inStage1.some(([x, z]) => x === -12.5 && z === 11.5));
  assert.ok(inStage1.some(([x, z]) => x === -6.1 && z === 11.5));
  for (const locked of [[2.6, 6.4], [-6.2, 3.4], [6.6, 4.2], [-10.6, 2.6]]) {
    assert.equal(Layout.f1StageGate(locked[0], locked[1], 1), false, `Day 1 잠금 구역 ${locked}`);
  }
});

/* ================= B. 시작 스폰·시야 / 문구 / 온보딩 / 하역장 안내 / 선물 포장 ================= */
test('B3. 시작 스폰 (-8.6, 16.8) yaw 0 — 1F 로비에서 북쪽 LUMIÈRE 매장 정면, 잠금 구역 아님', () => {
  const m = gameSrc.match(/const START_SPAWN = \{ x: (-?[\d.]+), z: (-?[\d.]+), yaw: (-?[\d.]+), pitch: (-?[\d.]+) \};/);
  assert.ok(m, 'START_SPAWN 상수');
  const [x, z, yaw, pitch] = m.slice(1).map(Number);
  assert.equal(x, -8.6); assert.equal(z, 16.8); assert.equal(yaw, 0); assert.ok(pitch < 0);
  assert.equal(Layout.f1StageAt(x, z), 0, '1F 공용 로비(잠금 구역 아님)');
  assert.equal(Layout.f1StageGate(x, z, 1), true);
  // yaw 0 = -z(북쪽) → bo_lum(-8.6, 7.2) 바로 정면
  assert.ok(z > 13.5 + 2, '매장 전면(z 13.5) 앞 로비');
  assert.ok(Math.abs(x - (-8.60)) < 0.01 && 16.8 - 7.2 > 8, '스폰에서 bo_lum 까지 9.6m 정면');
  assert.match(gameSrc, /player\.yaw = START_SPAWN\.yaw; player\.pitch = START_SPAWN\.pitch;/);
  assert.match(gameSrc, /player\.pos\.set\(START_SPAWN\.x, 0, START_SPAWN\.z\);/);
  assert.doesNotMatch(gameSrc, /player\.pos\.set\(0, 0, 18\.2\);\n  W\.setFloorView\(0\);/);
});

test('B4. 입고 안내문 정정 — "부스 전용 창고" → "1F 서측 하역장" (발주 토스트·장바구니·주문 탭·상태 탭)', () => {
  assert.doesNotMatch(gameSrc, /부스의 전용 창고로 입고/);
  assert.doesNotMatch(gameSrc, /각 부스 창고로 입고/);
  assert.doesNotMatch(gameSrc, /각 부스 창고에 도착/);
  assert.doesNotMatch(gameSrc, /부스 창고 \$\{bids\.size\}곳/);
  const dock1F = (gameSrc.match(/1F 서측 하역장/g) || []).length;
  assert.ok(dock1F >= 6, `1F 서측 하역장 문구 ${dock1F}곳`);
  assert.match(gameSrc, /ord-note">발주한 상자는 12초 뒤 1F 서측 하역장/);
  assert.match(gameSrc, /입고 대기 \$\{G\.orders\.length\}상자 — 발주 후 12초 뒤 1F 서측 하역장에 도착/);
  assert.match(gameSrc, /입고 — \$\{dd\.floorId === '1F' \? '1F 서측 하역장\(정문 밖 왼쪽\)'/);
});

test('B5. first3minStep/first3minHint — ① 발주 → ② 하역장 → ③ 진열(꾹) → ④ 오픈 4단계 전환', () => {
  const names = ['dockBoxCount', 'hasStockedAnyShelf', 'first3minStep', 'first3minHint'];
  const fns = names.map((n) => extractFn(gameSrc, n));
  fns.forEach((f, i) => assert.ok(f, names[i]));
  const mk = (G, W) => new Function('env', `with (env) {\n${fns.join('\n')}\nreturn { dockBoxCount, hasStockedAnyShelf, first3minStep, first3minHint };\n}`)({ G, W, BY_ID: {}, Math, console });
  const baseG = () => ({ open: false, closing: false, lastCall: false, day: 1, holding: null, orders: [], warehouse: { depots: { 0: [null, null, null, null, null, null, null, null, null, null, null, null] } } });
  const W0 = { shelves: [{ active: true, floor: 0, items: [] }] };
  // ① 첫 발주 전
  let api = mk(baseG(), W0);
  assert.equal(api.first3minStep(), 1);
  assert.match(api.first3minHint(), /① Tab 발주/);
  assert.match(api.first3minHint(), /1F 서측 하역장/);
  assert.match(api.first3minHint(), /④ O 영업 오픈/);
  // ② 배송 대기
  let G = baseG(); G.orders = [{ productId: 'handcream', at: 12 }];
  api = mk(G, W0);
  assert.equal(api.first3minStep(), 2);
  assert.match(api.first3minHint(), /12초 뒤 1F 서측 하역장 도착/);
  // ② 하역장 도착(상자 2개)
  G = baseG(); G.warehouse.depots[0][0] = { id: 'wbox:1', productId: 'handcream', units: 12 }; G.warehouse.depots[0][3] = { id: 'wbox:2', productId: 'lipbalm', units: 12 };
  api = mk(G, W0);
  assert.equal(api.dockBoxCount(), 2);
  assert.equal(api.first3minStep(), 2);
  assert.match(api.first3minHint(), /상자 2개 줍기\(정문 밖 왼쪽\)/);
  // ③ 상자 들고 진열
  G = baseG(); G.holding = { productId: 'handcream', units: 12 };
  api = mk(G, W0);
  assert.equal(api.first3minStep(), 3);
  assert.match(api.first3minHint(), /꾹 누르면 연속/);
  // ④ 진열 완료 → 영업 오픈
  api = mk(baseG(), { shelves: [{ active: true, floor: 0, items: [{ userData: { pid: 'handcream' } }] }, { active: false, floor: 0, items: [{ userData: { pid: 'x' } }] }] });
  assert.equal(api.first3minStep(), 4);
  assert.match(api.first3minHint(), /O 영업 오픈/);
  // 영업 시작 후 · Day 2 · 마감 후에는 온보딩 힌트 0
  G = baseG(); G.open = true;
  assert.equal(mk(G, W0).first3minStep(), 0);
  G = baseG(); G.day = 2;
  assert.equal(mk(G, W0).first3minStep(), 0);
  G = baseG(); G.lastCall = true;
  assert.equal(mk(G, W0).first3minStep(), 0);
  // 비활성 매대 재고는 진열 완료로 치지 않는다
  assert.equal(mk(baseG(), { shelves: [{ active: false, floor: 0, items: [1] }] }).first3minStep(), 1);
});

test('B6. 힌트·하역장 방향 안내·빛 기둥·선물 포장 안내 배선', () => {
  // 시작 토스트 4단계 + 힌트 4단계 연결
  assert.match(gameSrc, /toast\('빈 매장 — ① <b>Tab<\/b> 태블릿에서 첫 상품 발주 → ② 1F 서측 하역장\(정문 밖 왼쪽\)에서 상자 수령 → ③ 매대 클릭 진열\(꾹=연속\) → ④ <b>O<\/b> 영업 오픈'/);
  assert.match(gameSrc, /const onboard = first3minStep\(\) \? first3minHint\(\) : null;/);
  assert.match(gameSrc, /꾹 누르면 연속!`;/);
  assert.match(gameSrc, /'좌클릭 = 1개 진열 · 꾹 누르면 연속 · 우클릭 = 1개 회수\(박스로\)'/);   // PR #55: 빈손 회수 제거·우클릭 회수 안내로 갱신
  // 하역장 방향·거리 안내 (checkoutGuide 재사용)
  assert.match(gameSrc, /📦 1F 서측 하역장 — 상자 \$\{dockN\}개 도착/);
  assert.match(gameSrc, /정문 밖 왼쪽\(서측\) · \$\{Math\.max\(1, Math\.round\(dd\)\)\}m · E로 줍기/);
  // 빛 기둥 — 하역장 상자 > 0 일 때만 보이고 stepSim 에서 갱신
  assert.ok(extractFn(gameSrc, 'ensureDockBeacon'));
  assert.ok(extractFn(gameSrc, 'updateDockBeacon'));
  assert.match(gameSrc, /g\.position\.set\(LOADING_DOCK\.cx, LOADING_DOCK\.surfaceY, LOADING_DOCK\.cz\)/);
  assert.match(gameSrc, /queueWatchdog\(dt\);\n  updateDockBeacon\(\);/);
  // 선물 포장 안내 — Day 1 퀘스트 문구 + 계산 바 칩
  assert.match(gameSrc, /label: '선물 포장 2건 \(계산대에서 G\)'/);
  assert.match(gameSrc, /label: '선물 포장 1건 \(계산대에서 G\)'/);
  assert.match(gameSrc, /🎀 선물 포장 요청 — G로 포장/);
});

/* ================= C. 시작 잔고 80,000원 · 꾹 누르기 연속 진열 ================= */
test('C1. 시작 잔고 80,000원 — START_MONEY 상수 · G.money · 경제 상태 · 문구(한국어·다국어)', () => {
  assert.match(gameSrc, /const START_MONEY = 80000;/);
  assert.match(gameSrc, /money: START_MONEY,/);
  assert.match(gameSrc, /inv: Econ\.createEconomyState\(START_MONEY\)/);
  assert.match(gameSrc, /G\.money = d\.money \?\? START_MONEY;/);
  assert.doesNotMatch(gameSrc, /\n  money: 50000,/);
  assert.doesNotMatch(gameSrc, /createEconomyState\(50000\)/);
  // 80,000원으로 첫날 발주 여유 — 최고가 박스 3종(핸드크림 18,000 + 립밤 7,200 + 퍼퓸 18,000 = 43,200)을 사고도 여유
  assert.ok(80000 - 43200 >= 30000);
  // 문구 — index.html·i18n.js 에 50,000 잔존 0
  assert.doesNotMatch(indexSrc, /50,000|5만 원/);
  assert.doesNotMatch(i18nSrc, /50,000|50\.000|50 000|5만 원|5万|5萬/);
  assert.match(indexSrc, /₩80,000/);
  assert.match(indexSrc, /80,000원 시작/);
  assert.match(indexSrc, /8만 원으로 시작/);
  assert.match(i18nSrc, /₩80,000/);
  assert.match(i18nSrc, /8만 원으로 시작/);
});

test('C2. 매대 꾹 누르기 연속 진열 — STOCK_HOLD 간격 0.14~0.18초 · 0.42초 뒤 시작 · 단일 클릭 유지', () => {
  const a = gameSrc.indexOf('/* B1-STOCK-HOLD-START */');
  const b = gameSrc.indexOf('/* B1-STOCK-HOLD-END */');
  assert.ok(a > 0 && b > a, 'STOCK_HOLD 블록');
  const block = gameSrc.slice(a, b);
  const fills = [];
  const G = { phase: 'play', holding: { productId: 'handcream', units: 12 }, hover: { kind: 'shelf', shelf: { active: true }, point: { x: 1, z: 2 } } };
  const api = new Function('env', `with (env) {\n${block}\nreturn { STOCK_HOLD, stockHold, armStockHold, releaseStockHold, cancelStockHold, updateStockHold };\n}`)({ G, fillShelf: (shelf, point, opts) => fills.push(opts), performance: { now: () => 0 }, console });
  assert.ok(api.STOCK_HOLD.intervalMs >= 140 && api.STOCK_HOLD.intervalMs <= 180, '연속 간격 0.14~0.18초');
  assert.ok(api.STOCK_HOLD.delayMs >= 250, '꾹 누르기 인식 지연');
  const t0 = 1000;
  api.armStockHold(t0);
  assert.equal(api.updateStockHold(t0 + 100), 0, '꾹 누르기 인식 전(0.1초) 진열 0');
  assert.equal(fills.length, 0);
  // 0.42초 뒤 1회, 이후 intervalMs 마다 1회씩 반복
  let t = t0 + api.STOCK_HOLD.delayMs;
  assert.equal(api.updateStockHold(t), 1);
  assert.equal(fills.length, 1);
  assert.equal(fills[0].repeat, true, '연속 진열은 repeat:true — 단일 클릭(first)과 구분');
  for (let k = 2; k <= 5; k++) {
    assert.equal(api.updateStockHold(t + 1), 0, '간격 전 중복 진열 0');
    t += api.STOCK_HOLD.intervalMs;
    assert.equal(api.updateStockHold(t), 1, `${k}번째 연속 진열`);
  }
  assert.equal(fills.length, 5);
  // 손을 떼면 멈추고 wasRepeat=true → mouseup 의 단일 클릭 1회는 건너뛴다
  assert.equal(api.releaseStockHold(), true);
  assert.equal(api.updateStockHold(t + 500), 0);
  assert.equal(fills.length, 5);
  // 짧은 클릭(연속 진열 0회) → wasRepeat=false → 기존 1클릭=1개 그대로 동작
  api.armStockHold(t0);
  assert.equal(api.releaseStockHold(), false);
  // 배선 — mousedown 에서 arm, mouseup 에서 release 후 wasRepeat 면 clickInteract 생략
  assert.match(gameSrc, /if \(G\.holding && G\.hover && G\.hover\.kind === 'shelf'\) armStockHold\(performance\.now\(\)\);/);
  assert.match(gameSrc, /const wasRepeat = releaseStockHold\(\);/);
  assert.match(gameSrc, /if \(dragDist < \(pointerLocked\(\) \? 18 : 10\) && !wasRepeat\) clickInteract\(e\);/);
  assert.match(gameSrc, /updateStockHold\(performance\.now\(\)\);/);
  // 1클릭=1개 규칙 유지(주석·fillShelf 예약 1건)
  assert.match(gameSrc, /★ 클릭 1회 = 1개만 예약/);
});
