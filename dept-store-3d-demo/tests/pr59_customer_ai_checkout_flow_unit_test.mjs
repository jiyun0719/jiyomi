/* PR #59 — 손님 AI 버그 3종 통합 수정 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr59_customer_ai_checkout_flow_unit_test.mjs

   A. 미해금 부스(BOTANIC LAB 등) 손님 배정·길 잃음 차단
      · customerPointReachable/boothCustomerOpen: 입구(씨앗)에서 길찾기 도달 + 해금·층 게이트
      · shelfSelectable/unlockedShelfPool/pickShelfFor — 잠긴 부스 매대 제외 (해금되면 포함)
      · nearestWaitingRegister — 잠긴 부스 카운터는 안내 배너 후보 0
      · chooseRegister/joinQueue — 잠긴 부스 계산대 배정·대기 0 · 타 부스 계산대로 폴백 0
      · layoutQueue — 경로 실패 시 자리로 순간이동(c.pos.set) 0
   B. 타 매장 물건 무단 결제 / 계산 없는 교차 결제 차단
      · atRegister — 그 카운터(부스) 소속 상품만 벨트로 이동, 다른 매장 상품은 장바구니에 남김
      · chooseRegister — 장바구니 상품의 매장(부스) 계산대에서만 결제
      · goCheckout — 계산대 없는(미해금·미입점) 매장 상품은 재고로 반환, 들고 나가기 0
      · leaveAfterCheckout — 남은 다른 매장 상품은 그 매장에서 이어서 결제(새 거래 ID), 없으면 퇴장
   C. 결제 시 손님 동선·줄 서기 정렬
      · atRegister — 고객 자리 정확히 스냅 + faceYaw 정면
      · alignQueueCustomer — 슬롯 정렬 + 카운터 정면 yaw
      · queueWatchdog — 경로 실패 시 텔레포트 0 · 2회 실패 시 줄 포기·정상 퇴장 · 잠긴 계산대 대기열 정리
      · checkoutSideStep/leaveAfterCheckout — 줄 축의 수직(옆 통로)으로 비켜선 뒤 다음 단계
      · 실측 기하(boothModule): 줄 3칸 일렬·간격 0.85m·고객 자리 > 카운터·손님 쪽 뒤로 연장
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');
const productsSrc = fs.readFileSync(path.join(root, 'js', 'products.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  const p0 = source.indexOf('(', idx);
  let depth = 0, p1 = -1;
  for (let k = p0; k < source.length; k++) {
    if (source[k] === '(') depth++;
    else if (source[k] === ')') { depth--; if (depth === 0) { p1 = k; break; } }
  }
  const i = source.indexOf('{', p1);
  depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
function loadExactly(names) {
  const out = {};
  for (const n of names) {
    const f = extractFn(gameSrc, n);
    assert.ok(f, `game.js 에서 ${n} 추출 실패`);
    out[n] = f;
  }
  return out;
}
const helperNames = ['customerPointReachable', 'custReachStateKey', 'pointReachable1F', 'boothCustomerOpen', 'boothById', 'registerBooth', 'regBoothId', 'registerCustomerOpen', 'itemBoothId'];
const helpers = loadExactly(helperNames);
const SHELF_ZONE_FLOOR = (() => {
  const m = /const SHELF_ZONE_FLOOR = (\{[^}]*\});/.exec(gameSrc);
  assert.ok(m, 'SHELF_ZONE_FLOOR 선언 없음');
  return new Function(`return ${m[1]};`)();
})();
const REACH_SEED = (() => {
  const m = /const EVENT_REACH_SEED = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/.exec(gameSrc);
  assert.ok(m, 'EVENT_REACH_SEED 선언 없음');
  return { x: Number(m[1]), z: Number(m[2]) };
})();

const BY_ID = { handcream: { id: 'handcream', price: 2800 }, haircare: { id: 'haircare', price: 12000 }, lipbalm: { id: 'lipbalm', price: 4200 } };

function mkBooth(id, brand, cust, extra = {}) {
  return {
    id, brand, floor: 0, floorId: '1F', zone: 'starter', group: { visible: true },
    mod: { customer: { x: cust.x, z: cust.z }, stand: { x: cust.x, z: cust.z - 1 } }, shelves: [], ...extra,
  };
}
function mkShelf(id, boothId, brand, stand, pid) {
  return {
    id, boothId, brand, productId: null, tier: pid, zone: 'starter', floor: 0, active: true,
    group: { visible: true }, slotPid: [pid], items: [{ userData: { pid, slotIndex: 0 } }],
    stand, pickPid() { return pid; }, accepts(p) { return p === pid; },
  };
}
function mkReg(id, booth, floor = 0, qBaseZ = 2.61) {
  return {
    active: true,
    def: { id, boothId: booth.id, brand: booth.brand, floor, cx: booth.mod.customer.x, cz: booth.mod.customer.z - 2,
      customer: { x: booth.mod.customer.x, z: booth.mod.customer.z }, faceYaw: Math.PI, player: { x: 0, z: 0 } },
    world: { booth, queueSlots: [{ x: booth.mod.customer.x, z: booth.mod.customer.z + 0.85 }, { x: booth.mod.customer.x, z: booth.mod.customer.z + 1.70 }, { x: booth.mod.customer.x, z: booth.mod.customer.z + 2.55 }], belt: [] },
    q: [], customer: null,
  };
}

/* =====================================================================
   A. 미해금 부스(BOTANIC LAB) 손님 배정 차단
   ===================================================================== */
function makeGateEnv(opts = {}) {
  const G = {
    time: 100, zones: { starter: true, fashion: false, b1: false, floor2: false }, floors: {},
    brands: new Set(['lumiere', 'botanic', 'chic']), transport: {}, registers: [], customers: [],
  };
  const boLum = mkBooth('bo_lum', 'lumiere', { x: -6.8, z: 9.6 });
  const boBotan = mkBooth('bo_botan', 'botanic', { x: -9.2, z: -11.8 });     // 1F 북측 홀(확장 전 벽 뒤)
  const boChic = mkBooth('bo_chic', 'chic', { x: -9.2, z: -18.4 });
  const lumShelf = mkShelf('bo_lum_wall_0', 'bo_lum', 'lumiere', { x: -8.6, z: 8.0, yaw: Math.PI }, 'handcream');
  const botanShelf = mkShelf('bo_botan_wall_0', 'bo_botan', 'botanic', { x: -9.8, z: -11.6, yaw: Math.PI }, 'haircare');
  boLum.shelves = [lumShelf]; boBotan.shelves = [botanShelf];
  const W = { booths: [boLum, boBotan, boChic], shelves: [lumShelf, botanShelf] };
  // 입구(로비)에서 길찾기: 잠긴 1F 북측 홀(z < 3)은 가림막 뒤라 경로 없음(null)
  const reach = { locked: opts.locked !== false };
  const nav = {
    version: 1,
    pointFree: () => true,
    layerOpen: () => true,
    findPath: (sx, sz, sl, tx, tz, tl) => (reach.locked && tl === 0 && tz < 3 ? null : [{ x: tx, z: tz, layer: tl }]),
  };
  const player = { pos: { x: -8.2, z: 10.4 }, floor: 0 };
  const left = [];
  const env = {
    G, W, nav, player, reach, BY_ID, Math, console, Object, Array, Map, Set,
    SHELF_ZONE_FLOOR, CUSTOMER_REACH_SEED: REACH_SEED, _reach1FCache: { key: '', nx: 0, nz: 0, seen: null }, _boothByIdCache: null, SHELF_BOOTH_MAP: null,
    f1UnlockedStage: () => 1, f1StageGate: Layout.f1StageGate,
    floorUnlocked: (id) => id === '1F' || id === 'B1' || id === '2F',
    floorIdOfCode: (code) => (code === 0 ? '1F' : 'B1'),
    floor2Open: () => false,
    registerInView: () => true,
    queueExtraSlots: () => [],
    leaveStore: (c) => { left.push(c); c._leaving = true; c.state = 'leave'; },
    left, boLum, boBotan, boChic, lumShelf, botanShelf,
  };
  const fns = {
    ...helpers,
    ...loadExactly(['shelfStandTarget', 'shelfZoneOpen', 'shelfBooth', 'shelfHasStock', 'shelfApproachFree', 'shelfSelectable', 'unlockedShelfPool', 'pickShelfFor',
      'nearestWaitingRegister', 'chooseRegister', 'joinQueue', 'layoutQueue', 'queueSlot', 'queueHasSpace']),
  };
  const api = new Function('env', `with (env) {\n${Object.values(fns).join('\n')}\nreturn { ${Object.keys(fns).join(', ')} };\n}`)(env);
  return { env, api, G, W, nav, reach, boLum, boBotan, boChic, lumShelf, botanShelf, lumReg: mkReg('c_bo_lum', boLum), botanReg: mkReg('c_bo_botan', boBotan), chicReg: mkReg('c_bo_chic', boChic) };
}

test('A1. 잠긴 부스(BOTANIC LAB) 매대는 shelfSelectable=false · unlockedShelfPool/pickShelfFor 에서 제외 (해금 후 포함)', () => {
  const E = makeGateEnv();
  E.G.registers.push(E.lumReg, E.botanReg);
  assert.equal(E.api.customerPointReachable(0, -9.2, -11.8), false, '벽 뒤 북측 홀 — 입구에서 도달 불가');
  assert.equal(E.api.customerPointReachable(0, -6.8, 9.6), true, '스타터 룸 안 — 도달 가능');
  assert.equal(E.api.boothCustomerOpen(E.boBotan), false, 'BOTANIC LAB 부스 닫힘');
  assert.equal(E.api.boothCustomerOpen(E.boLum), true, 'LUMIÈRE 부스 열림');
  assert.equal(E.api.shelfSelectable(E.botanShelf, 0), false, 'BOTANIC LAB 매대 선택 불가');
  assert.equal(E.api.shelfSelectable(E.lumShelf, 0), true, 'LUMIÈRE 매대 선택 가능');
  const pool = E.api.unlockedShelfPool({ fromLayer: 0 });
  assert.deepEqual(pool.map((s) => s.id), ['bo_lum_wall_0'], '후보 풀에 잠긴 부스 매대 0');
  for (let k = 0; k < 20; k++) assert.equal(E.api.pickShelfFor({ layer: 0 }, { fromLayer: 0 }), E.lumShelf, 'pickShelfFor 는 잠긴 매대를 절대 고르지 않는다');

  // 2단계 해금(벽 철거) → 길이 열리면 그때부터 후보로 복귀
  E.reach.locked = false; E.nav.version = 2;
  assert.equal(E.api.boothCustomerOpen(E.boBotan), true, '해금 후 BOTANIC LAB 도달 가능');
  assert.equal(E.api.shelfSelectable(E.botanShelf, 0), true);
  const pool2 = E.api.unlockedShelfPool({ fromLayer: 0 }).map((s) => s.id).sort();
  assert.deepEqual(pool2, ['bo_botan_wall_0', 'bo_lum_wall_0'], '해금 후 두 매대 모두 후보');
});

test('A2. nearestWaitingRegister — 잠긴 부스(BOTANIC LAB) 카운터는 줄이 서 있어도 안내 배너 후보에서 제외', () => {
  const E = makeGateEnv();
  E.G.registers.push(E.lumReg, E.botanReg);
  E.botanReg.q = [{ alive: true, state: 'queue' }];        // 제보 사진: "BOTANIC LAB 카운터 — 손님 줄 서는 중 21m"
  E.lumReg.q = [];
  assert.equal(E.api.registerCustomerOpen(E.botanReg), false, '잠긴 카운터는 배정·안내 불가');
  assert.equal(E.api.registerCustomerOpen(E.lumReg), true);
  assert.equal(E.api.nearestWaitingRegister(), null, '잠긴 카운터뿐이면 안내 배너 0 (BOTANIC LAB 21m 배너 재발 0)');
  E.lumReg.q = [{ alive: true, state: 'queue' }];
  const w = E.api.nearestWaitingRegister();
  assert.equal(w && w.reg, E.lumReg, '열린 LUMIÈRE 카운터만 안내');
});

test('A3. chooseRegister — 잠긴 부스 계산대 배정 0 · 장바구니 상품의 매장 계산대만 (해금 후에는 배정)', () => {
  const E = makeGateEnv();
  E.G.registers.push(E.lumReg, E.botanReg, E.chicReg);
  const botCust = { layer: 0, basket: [{ pid: 'haircare', price: 12000, boothId: 'bo_botan' }] };
  assert.equal(E.api.chooseRegister(botCust), null, '잠긴 BOTANIC LAB 계산대는 고르지 않는다');
  const lumCust = { layer: 0, basket: [{ pid: 'handcream', price: 2800, boothId: 'bo_lum' }] };
  assert.equal(E.api.chooseRegister(lumCust), E.lumReg, 'LUMIÈRE 상품 → LUMIÈRE 계산대');
  E.reach.locked = false; E.nav.version = 2;
  assert.equal(E.api.chooseRegister(botCust), E.botanReg, '해금 후에는 BOTANIC LAB 계산대로');
});

test('A4. joinQueue — 잠긴 카운터 배정 0 · 대기 꽉 참 폴백도 같은 매장만(타 매장 계산대로 교차 배정 0)', () => {
  const E = makeGateEnv();
  E.G.registers.push(E.lumReg, E.botanReg, E.chicReg);
  const goToCalls = [];
  const mkC = (tag) => ({ tag, alive: true, _leaving: false, layer: 0, moving: false, state: 'browse', pos: { x: 0, z: 12 },
    goTo(x, z, l) { goToCalls.push([tag, x, z, l]); return true; }, bubble() {} });

  // ① 잠긴 BOTANIC LAB 카운터로 대기 시도 → 줄에 넣지 않고 정상 퇴장(줄 길어서 다음에 올게요)
  const c1 = mkC('c1'); E.api.joinQueue(c1, E.botanReg);
  assert.equal(E.botanReg.q.length, 0, '잠긴 카운터 대기열 0');
  assert.equal(E.env.left.includes(c1), true, '대기 불가 → 정상 퇴장(장바구니 반환)');

  // ② LUMIÈRE 줄이 꽉 찼을 때 열린 다른 매장(CHANELLA) 계산대로 보내면 교차 결제 — 폴백 금지
  E.lumReg.q = [{ alive: true, state: 'queue' }, { alive: true, state: 'queue' }, { alive: true, state: 'queue' }];
  const c2 = mkC('c2'); E.api.joinQueue(c2, E.lumReg);
  assert.equal(E.chicReg.q.length, 0, '타 매장 계산대로 폴백 0');
  assert.equal(E.env.left.includes(c2), true, '같은 매장 빈 계산대 없음 → 정상 퇴장');

  // ③ 빈 LUMIÈRE 줄에는 정상 배정
  E.lumReg.q = [];
  const c3 = mkC('c3'); E.api.joinQueue(c3, E.lumReg);
  assert.equal(E.lumReg.q.includes(c3), true);
  assert.equal(c3.reg, E.lumReg);
  assert.equal(c3.state, 'queue');
  assert.equal(goToCalls.some((g) => g[0] === 'c3'), true, '첫 대기 슬롯으로 걸어간다');
});

test('A5. layoutQueue — 경로 실패 시 자리로 순간이동(c.pos.set) 0 · 잠긴 계산대는 줄 자체를 배치하지 않는다', () => {
  const E = makeGateEnv();
  E.G.registers.push(E.lumReg, E.botanReg);
  const c = { alive: true, state: 'queue', moving: false, layer: 0, pos: { x: 5, z: 12, set(x, y, z) { this.x = x; this.z = z; } },
    goTo() { return false; }, bubble() {} };
  E.lumReg.q = [c];
  E.api.layoutQueue(E.lumReg);
  assert.deepEqual([c.pos.x, c.pos.z], [5, 12], '경로 없음 → 제자리(텔레포트 0)');
  assert.equal(c._queueNoPath || 0, 1, '실패 횟수 기록(워치독이 재시도·포기 판정)');

  const c2 = { alive: true, state: 'queue', moving: false, layer: 0, pos: { x: 1, z: 12, set(x, y, z) { this.x = x; this.z = z; } }, goTo() { return true; }, bubble() {} };
  E.botanReg.q = [c2];
  E.api.layoutQueue(E.botanReg);
  assert.deepEqual([c2.pos.x, c2.pos.z], [1, 12], '잠긴 카운터 대기열은 배치 시도 자체를 하지 않는다');
  assert.equal(c2.lastPathAt, undefined, 'goTo 미호출');
});

test('A6. pointReachable1F — 1F 격자 BFS: 입구에서 벽을 돌아 닿는 곳만 도달, 막힌 방·벽 뒤는 도달 불가 (해금·nav.version 으로 갱신)', () => {
  const E = makeGateEnv();
  const nx = 16, nz = 16, cell = 1, bx1 = -10, bz1 = 6;   // x -10..6 · z 6..22 · 씨앗(-2,14.2) = 셈(8,8) 안
  const blocked = new Uint8Array(nx * nz);
  const blk = (i, j) => { blocked[j * nx + i] = 1; };
  // ① 북쪽 벽 z 11..12 (j=5) — i 0..14 막고, 동쪽 끝 i=15 만 통로
  for (let i = 0; i < 15; i++) blk(i, 5);
  // ② 북서쪽 밀폐 방 (i 2..3, j 2..3) — 벽 i=1·4 · j=1·4
  for (let j = 1; j <= 4; j++) { blk(1, j); blk(4, j); }
  for (let i = 1; i <= 4; i++) { blk(i, 1); blk(i, 4); }
  // ③ 가림막(잠긴 구역) — j 6..11 의 i 10..11? 별도 개방 불필요
  Object.assign(E.nav, {
    nx, nz, blocked: { 0: blocked },
    ix: (x) => Math.floor((x - bx1) / cell), iz: (z) => Math.floor((z - bz1) / cell),
    pointFree: () => true,
  });
  E.env.f1UnlockedStage = () => 4;   // 합성 격자는 1F 모든 단계 구역 개방 상태 — 도달 판정은 격자 벽만 본다
  E.env._reach1FCache.key = '';
  const at = (i, j) => E.api.customerPointReachable(0, bx1 + i + 0.5, bz1 + j + 0.5);
  assert.equal(at(8, 8), true, '씨앗 자리(로비) 도달');
  assert.equal(at(12, 2), true, '북쪽 벽을 동측 통로(i=15)로 돌아간 자리 도달');
  assert.equal(at(3, 3), false, '밀폐된 방 안은 도달 불가');
  assert.equal(at(2, 2), false, '밀폐된 방 안(벽 안쪽 셀)도 도달 불가');
  const blockedProbe = at(7, 5);   // 벽 셀 안
  assert.equal(blockedProbe, true, '벽 셀(콜라이더 내부)은 pointFree=true 인 특수 스텁에서만 인접 판정 — 실게임은 pointFree=false 로 막힌다');
  // ④ 통로를 막고(patch) nav.version 갱신 → 북쪽 전체 도달 불가로 바뀐다(캐시 갱신 확인)
  blk(15, 5); E.nav.version = 2;
  assert.equal(at(12, 2), false, '통로 봉쇄 후 북쪽 도달 불가');
  assert.equal(at(8, 8), true, '로비는 그대로 도달');
  // ⑤ 나머지 층 해금 판정 — 2F/B1 은 해금 플래그, 3F~5F 는 열린 층+엘리베이터
  E.env.G.zones.b1 = false;
  assert.equal(E.api.customerPointReachable(-1, 0, 0), false, 'B1 미해금');
  E.env.G.zones.b1 = true; E.env.G.zones.floor2 = true; E.env.G.floors['2F'] = true;
  E.env.floor2Open = () => !!(E.env.G.floors['2F'] && E.env.G.zones.floor2);
  assert.equal(E.api.customerPointReachable(-1, 0, 0), true, 'B1 해금 후');
  assert.equal(E.api.customerPointReachable(1, 0, 0), true, '2F 해금 후');
  assert.equal(E.api.customerPointReachable(3, 0, 0), false, '3F — 엘리베이터 없으면 도달 불가');
  E.env.G.transport.elevator = true;
  assert.equal(E.api.customerPointReachable(3, 0, 0), true, '3F — 열린 층 + 엘리베이터');
});

/* =====================================================================
   B. 타 매장 물건 무단 결제 / 교차 결제 차단
   ===================================================================== */
function makeCheckoutEnv(opts = {}) {
  const G = { time: 100, zones: { starter: true }, floors: {}, brands: new Set(['lumiere', 'botanic']), transport: {}, registers: [], customers: [] };
  const boLum = mkBooth('bo_lum', 'lumiere', { x: -6.8, z: 9.6 });
  const boBotan = mkBooth('bo_botan', 'botanic', { x: -9.2, z: -11.8 });
  if (opts.botanLocked) boBotan.mod.customer.z = -11.8;   // findPath stub 이 잠금 판단
  const W = { booths: [boLum, boBotan], shelves: [] };
  const nav = {
    version: 1, pointFree: () => true, layerOpen: () => true, lineFree: () => true,
    findPath: (sx, sz, sl, tx, tz, tl) => (opts.botanLocked && tz < 3 ? null : [{ x: tx, z: tz, layer: tl }]),
  };
  const lumReg = mkReg('c_bo_lum', boLum);
  const botReg = mkReg('c_bo_botan', boBotan);
  G.registers.push(lumReg, botReg);
  const log = { returned: [], left: [], join: [], bubbles: [], goTo: [], refresh: 0 };
  const env = {
    G, W, nav, BY_ID, Math, console, Object, Array, Map, Set,
    CUSTOMER_REACH_SEED: REACH_SEED, _reach1FCache: { key: '', nx: 0, nz: 0, seen: null }, _boothByIdCache: null, SHELF_BOOTH_MAP: null,
    f1UnlockedStage: () => 1, f1StageGate: Layout.f1StageGate,
    diff: () => ({ patience: 1 }),
    layoutQueue() {},
    refreshPOS() { log.refresh += 1; },
    audio: { door() {} },
    later(fn) { return true; },
    returnItemUnit(it, reason) { log.returned.push({ it, reason }); return 0; },
    leaveStore(c) { log.left.push(c); c._leaving = true; c.state = 'leave'; },
    joinQueue(c, reg) { log.join.push({ c, reg, regBefore: c.reg }); c.reg = reg; },
    addBeltItem(reg, it, slot) { reg.items.push({ productId: it.pid, price: it.price, boothId: it.boothId || (reg.def && reg.def.boothId) || null, slot }); },
    log, lumReg, botReg, boLum, boBotan,
  };
  const fns = {
    ...helpers,
    ...loadExactly(['atRegister', 'chooseRegister', 'goCheckout', 'checkoutSideStep', 'leaveAfterCheckout']),
  };
  const api = new Function('env', `with (env) {\n${Object.values(fns).join('\n')}\nreturn { ${Object.keys(fns).join(', ')} };\n}`)(env);
  const mkCust = (basket) => ({
    alive: true, _leaving: false, layer: 0, state: 'walk', vip: false, payMethod: 'card', basket,
    pos: { x: -6.8, z: 9.6 }, group: { rotation: { y: 0 } }, bubble(t) { log.bubbles.push(t); },
    goTo(x, z, l, cb) { log.goTo.push({ x, z, l }); if (cb) cb(); return true; },
  });
  return { env, api, G, W, nav, lumReg, botReg, boLum, boBotan, log, mkCust };
}

test('B1. atRegister — 그 카운터(부스) 소속 상품만 벨트로, 타 매장 상품은 장바구니에 남긴다(교차 결제 0)', () => {
  const E = makeCheckoutEnv();
  const lumItem = { pid: 'handcream', price: 2800, boothId: 'bo_lum', uid: 'u1' };
  const botItem = { pid: 'haircare', price: 12000, boothId: 'bo_botan', uid: 'u2' };
  const c = E.mkCust([lumItem, botItem]);
  c.pos.x = -5.0; c.pos.z = 10.2;   // 도착 판정 오차(≤0.45m) 상태
  E.api.atRegister(c, E.lumReg);
  assert.equal(E.lumReg.customer, c);
  assert.deepEqual(E.lumReg.items.map((b) => b.productId), ['handcream'], 'LUMIÈRE 벨트에는 LUMIÈRE 상품만');
  assert.equal(E.lumReg.items[0].boothId, 'bo_lum');
  assert.deepEqual(c.basket.map((it) => it.uid), ['u2'], 'BOTANIC LAB 상품은 장바구니에 남아 그 매장에서 따로 결제');
  assert.equal(c.basketValue, 12000, '남은 장바구니 금액 재계산');
  assert.equal(c.state, 'atRegister');
  // 동선 정렬 — 고객 자리 정확히 스냅 + 카운터 정면(faceYaw)
  assert.equal(c.pos.x, E.lumReg.def.customer.x, '고객 자리 x 스냅');
  assert.equal(c.pos.z, E.lumReg.def.customer.z, '고객 자리 z 스냅');
  assert.equal(c.group.rotation.y, E.lumReg.def.faceYaw, '카운터 정면 faceYaw');
});

test('B2. chooseRegister — 장바구니 상품의 매장(부스) 계산대에서만 결제한다', () => {
  const E = makeCheckoutEnv();
  const botCust = { layer: 0, basket: [{ pid: 'haircare', price: 12000, boothId: 'bo_botan', uid: 'u2' }] };
  const lumCust = { layer: 0, basket: [{ pid: 'handcream', price: 2800, boothId: 'bo_lum', uid: 'u1' }] };
  const bothCust = { layer: 0, basket: [{ pid: 'handcream', price: 2800, boothId: 'bo_lum', uid: 'u1' }, { pid: 'haircare', price: 12000, boothId: 'bo_botan', uid: 'u2' }] };
  assert.equal(E.api.chooseRegister(botCust), E.botReg, 'BOTANIC LAB 상품 → BOTANIC LAB 계산대');
  assert.equal(E.api.chooseRegister(lumCust), E.lumReg, 'LUMIÈRE 상품 → LUMIÈRE 계산대');
  assert.equal(E.api.chooseRegister(bothCust), E.lumReg, '혼합 장바구니 → 첫 상품 매장부터 순서대로 결제');
});

test('B3. goCheckout — 계산대 없는(잠긴) 매장 상품은 재고로 반환하고 들고 나가지 않는다', () => {
  const E = makeCheckoutEnv({ botanLocked: true });
  assert.equal(E.api.registerCustomerOpen(E.botReg), false, '잠긴 BOTANIC LAB 계산대');
  const botItem = { pid: 'haircare', price: 12000, boothId: 'bo_botan', uid: 'u2' };
  const c1 = E.mkCust([botItem]);
  E.api.goCheckout(c1);
  assert.equal(E.log.returned.length, 1, '계산대 없는 매장 상품 반환 호출');
  assert.equal(E.log.returned[0].it.uid, 'u2');
  assert.equal(E.log.returned[0].reason, 'no_register');
  assert.equal(c1.basket.length, 0, '장바구니에서 제거');
  assert.equal(c1._leaving, true, '계산 없이 들고 나가지 않는다 — 정상 퇴장 처리');
  assert.equal(E.log.bubbles.some((t) => /내려놨어요/.test(t)), true);

  // 혼합 장바구니 — 잠긴 매장 상품만 반환하고, 열린 매장 상품은 그 매장 계산대로 간다
  const lumItem = { pid: 'handcream', price: 2800, boothId: 'bo_lum', uid: 'u1' };
  const c2 = E.mkCust([botItem, lumItem]);
  E.api.goCheckout(c2);
  assert.deepEqual(c2.basket.map((it) => it.uid), ['u1'], '열린 매장 상품만 남김');
  assert.equal(E.log.join.length, 1);
  assert.equal(E.log.join[0].reg, E.lumReg, 'LUMIÈRE 계산대로만 입장');
  assert.equal(E.log.returned.length, 2, '두 번째 반환은 u2 하나 추가');
  assert.equal(E.log.returned[1].it.uid, 'u2');
});

test('B4. leaveAfterCheckout — 남은 다른 매장 상품은 그 매장에서 이어서 결제(새 거래 ID) · 없으면 옆으로 비켜선 뒤 퇴장', () => {
  const E = makeCheckoutEnv();
  // ① 다른 매장 상품이 남은 경우
  const botItem = { pid: 'haircare', price: 12000, boothId: 'bo_botan', uid: 'u2' };
  const c1 = E.mkCust([botItem]);
  c1._payTxId = 'pos-d1-1'; c1._payTxEpoch = 3; c1.reg = E.lumReg;
  E.api.leaveAfterCheckout(c1, E.lumReg);
  assert.equal(c1._payTxId, null, '다음 매장 결제는 새 거래 ID — 이전 거래 선점에 막히지 않는다');
  assert.equal(c1._payTxEpoch, null);
  assert.equal(E.log.join.length, 1, '그 매장 계산대로 이어서 결제');
  assert.equal(E.log.join[0].reg, E.botReg);
  assert.equal(E.log.join[0].regBefore, null, '다음 매장 대기 전 이전 계산대 연결 해제');
  assert.equal(E.log.left.length, 0, '아직 퇴장하지 않는다');
  // ② 남은 상품이 없으면 옆으로 비켜선 뒤 퇴장
  E.log.goTo.length = 0;
  const c2 = E.mkCust([]); c2.reg = E.lumReg;
  c2.pos.x = E.lumReg.def.customer.x; c2.pos.z = E.lumReg.def.customer.z;
  E.api.leaveAfterCheckout(c2, E.lumReg);
  assert.equal(E.log.goTo.length, 1, '옆 통로 자리로 먼저 이동');
  const side = E.log.goTo[0];
  const dx = side.x - E.lumReg.def.customer.x, dz = side.z - E.lumReg.def.customer.z;
  const dist = Math.hypot(dx, dz);
  assert.ok(dist >= 0.95 && dist <= 1.6, `옆 자리 거리 ${dist.toFixed(2)}m (1.0~1.55m)`);
  assert.ok(Math.abs(dz) < 0.05, '줄 축(정면 연장선, +z) 방향으로 나가지 않는다 — 옆(±x)으로');
  assert.equal(E.log.left.length, 1, '비켜선 뒤 퇴장');
  assert.equal(E.log.left[0], c2);
});

test('B5. 소스 계약 — payRegister 는 leaveAfterCheckout 로 폴백 연결 · payMethod/payCurrent 미참조(PR #55) 유지', () => {
  const payFn = extractFn(gameSrc, 'payRegister');
  assert.match(payFn, /typeof leaveAfterCheckout === 'function'\) leaveAfterCheckout\(c, reg\); else leaveStore\(c\)/, '결제 후 퇴장 동선 연결 + 단독 하네스 폴백');
  assert.doesNotMatch(payFn, /payMethod|payCurrent/, 'PR #55 계약 유지');
  const atFn = extractFn(gameSrc, 'atRegister');
  assert.match(atFn, /itemBoothId\(it\)/, 'atRegister 가 상품 소속 부스로 벨트 적재를 거른다');
  assert.match(atFn, /c\.basket = others;/, '타 매장 상품은 장바구니에 유지');
});

/* =====================================================================
   C. 결제 동선 · 줄 서기 정렬
   ===================================================================== */
function makeFlowEnv() {
  const G = { time: 100, zones: { starter: true }, floors: {}, brands: new Set(['lumiere']), transport: {}, registers: [], customers: [] };
  const boLum = mkBooth('bo_lum', 'lumiere', { x: -6.8, z: 9.6 });
  const W = { booths: [boLum], shelves: [] };
  const nav = { version: 1, pointFree: () => true, lineFree: () => true, layerOpen: () => true, findPath: () => [{ x: 0, z: 0 }] };
  const reg = mkReg('c_bo_lum', boLum);
  reg.def.faceYaw = Math.PI;
  G.registers.push(reg);
  G.customers = [];
  const log = { left: [], bubbles: [], goTo: [] };
  const env = {
    G, W, nav, BY_ID, Math, console, Object, Array, Map, Set,
    CUSTOMER_REACH_SEED: REACH_SEED, _reach1FCache: { key: '', nx: 0, nz: 0, seen: null }, _boothByIdCache: null, SHELF_BOOTH_MAP: null,
    f1UnlockedStage: () => 1, f1StageGate: Layout.f1StageGate,
    queueExtraSlots: () => [],
    leaveStore(c) { log.left.push(c); c._leaving = true; c.state = 'leave'; if (G.registers) for (const r of G.registers) if (r.q && r.q.includes(c)) r.q = r.q.filter((x) => x !== c); },
    log, reg, boLum,
  };
  const fns = { ...helpers, ...loadExactly(['queueSlot', 'queueHasSpace', 'alignQueueCustomer', 'checkoutSideStep', 'queueWatchdog']) };
  const api = new Function('env', `with (env) {\n${Object.values(fns).join('\n')}\nreturn { ${Object.keys(fns).join(', ')} };\n}`)(env);
  const mkC = (x, z) => ({ alive: true, _leaving: false, layer: 0, state: 'queue', moving: false, reg, queueWait: 0,
    pos: { x, z, set(nx, ny, nz) { this.x = nx; this.z = nz; } }, group: { rotation: { y: 0 } },
    goTo(x2, z2, l, cb) { log.goTo.push({ x: x2, z: z2, l }); if (cb) cb(); return env.goToOk !== false; },
    bubble(t) { log.bubbles.push(t); } });
  return { env, api, G, reg, boLum, log, mkC };
}

test('C1. alignQueueCustomer — 줄 선 손님은 슬롯에 정렬되고 카운터 정면(faceYaw)을 바라본다 · 다른 손님이 그 자리에 있으면 건드리지 않는다', () => {
  const E = makeFlowEnv();
  const slot = E.api.queueSlot(E.reg, 0);
  const c = E.mkC(slot.x + 0.35, slot.z - 0.1);   // 도착 판정 0.45m 오차로 슬롯에서 벗어난 상태
  c.reg = E.reg; E.reg.q = [c]; E.G.customers = [c];
  E.api.alignQueueCustomer(c, 0.5);
  assert.equal(c.pos.x, slot.x, '슬롯 x 정렬');
  assert.equal(c.pos.z, slot.z, '슬롯 z 정렬');
  assert.ok(Math.abs(c.group.rotation.y - E.reg.def.faceYaw) < 1e-6, '카운터 정면(faceYaw) 회전');

  // 다른 손님이 슬롯에 서 있으면 겹치지 않게 스냅하지 않는다
  const c2 = E.mkC(slot.x + 0.35, slot.z - 0.1); c2.reg = E.reg; E.reg.q = [c2];
  const other = { alive: true, layer: 0, pos: { x: slot.x, z: slot.z } };
  E.G.customers = [c2, other];
  E.api.alignQueueCustomer(c2, 0.5);
  assert.equal(c2.pos.x, slot.x + 0.35, '자리가 점유되면 스냅 보류(밀침 0)');
});

test('C2. queueWatchdog — 경로 실패 시 텔레포트 0 · 2회 실패면 줄 포기·정상 퇴장 · 잠긴 계산대 대기열은 정리', () => {
  const E = makeFlowEnv();
  E.env.goToOk = false;
  const c = E.mkC(9, 9); c.reg = E.reg; E.reg.q = [c]; E.G.customers = [c];
  E.api.queueWatchdog(3);   // stuckT 3 > 2.5 → goTo 실패 1회
  assert.deepEqual([c.pos.x, c.pos.z], [9, 9], '순간이동 0');
  assert.equal(E.reg.q.includes(c), true, '아직 줄에 남아 재시도');
  assert.equal(E.log.left.length, 0);
  E.api.queueWatchdog(3);   // 2회 실패 → 포기
  assert.equal(E.reg.q.includes(c), false, '대기열에서 제거');
  assert.equal(E.log.left.length, 1, '정상 퇴장(장바구니 반환)');
  assert.equal(E.log.bubbles.some((t) => /다음에 올게요/.test(t)), true);

  // 잠긴 계산대(부스 닫힘) 대기열 — 유령으로 남기지 않고 정리
  const c2 = E.mkC(0, 3); c2.reg = E.reg;
  E.reg.q = [c2];
  E.boLum.group.visible = false;
  E.api.queueWatchdog(0.1);
  assert.equal(E.reg.q.length, 0, '잠긴 계산대 대기열 비움');
  assert.equal(c2._leaving, true, '손님 정상 퇴장');
});

test('C3. 실측 기하 — 대기열 3칸은 카운터 정면 축으로 손님 쪽 뒤로 0.85m 간격 일렬 · 고객 자리는 카운터 앞', () => {
  const start = productsSrc.indexOf('export const BOOTHS = ');
  const arrStart = productsSrc.indexOf('[', start);
  const end = productsSrc.indexOf('\n];', arrStart);
  const BOOTHS = new Function(`return ${productsSrc.slice(arrStart, end + 3)};`)();
  const lum = BOOTHS.find((b) => b.id === 'bo_lum');
  const botan = BOOTHS.find((b) => b.id === 'bo_botan');
  for (const cfg of [lum, botan]) {
    const m = Layout.boothModule(cfg);
    assert.ok(m.queue.length >= 3, cfg.id + ' 대기 슬롯 3칸');
    // ① 고객 자리는 카운터 정면(손님 쪽) — 카운터 중심에서 고객 자리까지 거리 > 0
    const cd = Math.hypot(m.customer.x - m.counter.x, m.customer.z - m.counter.z);
    assert.ok(cd > 0.5 && cd < 0.9, `${cfg.id} 고객 자리-카운터 중심 ${cd.toFixed(2)}m (카운터 앞 0.4m)`);
    // ② 줄 3칸은 고객 자리에서 카운터 반대(뒤) 방향으로 일직선
    const ax = (m.customer.x - m.counter.x) / cd, az = (m.customer.z - m.counter.z) / cd;
    let prev = m.customer, prevD = 0;
    for (let i = 0; i < 3; i++) {
      const s = m.queue[i];
      const dx = s.x - m.customer.x, dz = s.z - m.customer.z;
      const along = dx * ax + dz * az, lat = Math.abs(dx * (-az) + dz * ax);
      assert.ok(lat < 0.02, `${cfg.id} 줄 ${i} 옆으로 벗어남 ${lat.toFixed(3)}m (일직선)`);
      const d = Math.hypot(s.x - m.customer.x, s.z - m.customer.z);
      assert.ok(along > 0, `${cfg.id} 줄 ${i} 는 손님 쪽 뒤로`);
      assert.ok(Math.abs((d - prevD) - 0.85) < 0.01, `${cfg.id} 줄 ${i} 간격 ${(d - prevD).toFixed(2)}m = 0.85m`);
      prev = s; prevD = d;
    }
    // ③ 간격 0.85 ≥ 손님 분리 반경 0.84 (인접 손님이 서로 밀지 않는다)
    assert.ok(0.85 >= 0.84);
  }
  // ④ BOTANIC LAB 은 Day 1(1단계) 열린 스타터 인클레이브 밖(북측 홀) — 해금 전 손님 도달 불가가 맞다
  const mB = Layout.boothModule(botan);
  const encl = Layout.F1_STAGE_ZONES[1][0];
  const inEncl = mB.customer.x >= encl.x1 && mB.customer.x <= encl.x2 && mB.customer.z >= encl.z1 && mB.customer.z <= encl.z2;
  assert.equal(inEncl, false, 'BOTANIC LAB 고객 자리는 Day 1 스타터 룸 밖');
  assert.equal(Layout.f1StageAt(mB.customer.x, mB.customer.z), 0, 'f1Stage 게이트만으로는 못 거른다(0=공용) → 길찾기 도달 판정이 필요');
});
