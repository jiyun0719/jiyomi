/* B1 직접 채우기(Supermarket Together식 72칸 곤돌라) 단위 검증 — 2026-12-31
   실행: node --test dept-store-3d-demo/tests/b1_direct_stocking_unit_test.mjs
   A. 곤돌라 규격(3단×8면×깊이3=72 · plan 24면 · 5종) · 기존 chillerIsland 콜라이더 유지
   B. 순수 규칙 — 1개씩 채우기 · 오클릭(다른 상품) 거절+기존 진열 유지 · 앞줄부터 판매 · 저장 복원/overflow(유실 0)
   C. game.js 규칙 — 클릭 1회=1개 · 길게 누르면 연속 · 빈손 클릭=1개 회수 · 오클릭 거절 · 복원 실패 시 overflow
   D. store.js/floors.js/index.html/css 배선 — InstancedMesh·가격표 레일·흰 라벨 ×N·우상단 든 아이템 카드 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const Rules = await import(url.pathToFileURL(path.join(jsDir, 'stocking_rules.js')).href);
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const { GONDOLA, GONDOLA_PRODUCTS, createStacks, stockAt, stockAny, nextColFor, sellFront, freeForPid, totalFree, totalUnits, gondolaColFromPoint, restoreStacks, exportStacks } = Rules;

/* ================= A. 곤돌라 규격 ================= */
test('A1. 3단 × 8면 × 깊이 3 = 72칸 · plan 24면 · 대상 5종(달걀·우유·치즈·요거트·버터)', () => {
  assert.equal(GONDOLA.tiers, 3);
  assert.equal(GONDOLA.faces, 8);
  assert.equal(GONDOLA.depth, 3);
  assert.equal(GONDOLA.capacity, 72);
  assert.equal(GONDOLA.plan.length, 24);
  assert.deepEqual([...GONDOLA_PRODUCTS].sort(), ['butter', 'cheese', 'eggs', 'milk', 'yogurt']);
  for (const pid of GONDOLA_PRODUCTS) assert.ok(GONDOLA.plan.includes(pid), pid + ' plan 포함');
  for (const pid of GONDOLA.plan) assert.ok(GONDOLA_PRODUCTS.includes(pid), 'plan 은 grocer 5종만 사용: ' + pid);
  // 상품별 면 수 × 깊이 3 = 수용량(달걀 4면=12 · 우유 6면=18 · 치즈 4면=12 · 요거트 5면=15 · 버터 5면=15)
  const facings = {}; for (const pid of GONDOLA.plan) facings[pid] = (facings[pid] || 0) + 1;
  assert.deepEqual(facings, { eggs: 4, milk: 6, cheese: 4, yogurt: 5, butter: 5 });
  const cap = Object.values(facings).reduce((n, f) => n + f * GONDOLA.depth, 0);
  assert.equal(cap, 72);
  // 각 단(8면)에 서로 다른 상품이 고루 — 한 단에 5종 중 3종 이상
  for (let t = 0; t < 3; t++) assert.ok(new Set(GONDOLA.plan.slice(t * 8, t * 8 + 8)).size >= 3, `${t}단 상품 다양성`);
});

test('A2. 곤돌라 기하 — 기존 chillerIsland 콜라이더(x -0.45..2.75 · z -15.45..-14.55) 자리 그대로', () => {
  const CH = Layout.B1_ISLAND_COLLIDERS.chillerIsland;
  assert.deepEqual({ ...CH }, { x1: -0.45, x2: 2.75, z1: -15.45, z2: -14.55 });
  // 8면 x 중심이 콜라이더 안, 3줄 z 가 콜라이더 안(깊이 3)
  assert.equal(GONDOLA.colX.length, 8);
  for (const x of GONDOLA.colX) assert.ok(x - 0.1 > CH.x1 && x + 0.1 < CH.x2, 'colX in chiller: ' + x);
  assert.equal(GONDOLA.rowZ.length, 3);
  for (const z of GONDOLA.rowZ) assert.ok(z > CH.z1 && z < CH.z2, 'rowZ in chiller: ' + z);
  assert.ok(GONDOLA.rowZ[0] > GONDOLA.rowZ[1] && GONDOLA.rowZ[1] > GONDOLA.rowZ[2], '0=앞줄(+z, 손님 쪽) → 2=뒷줄');
  assert.ok(GONDOLA.tierY[0] < GONDOLA.tierY[1] && GONDOLA.tierY[1] < GONDOLA.tierY[2], 'tierY 0=아래→2=위');
  // 손님 스탠드는 콜라이더 밖(남쪽)에서 곤돌라(북쪽)를 바라본다
  assert.ok(GONDOLA.stand.z > CH.z2 + 0.4, 'stand 는 콜라이더 남쪽 밖');
  assert.ok(Math.abs(GONDOLA.stand.x - GONDOLA.cx) < 0.01);
});

/* ================= B. 순수 규칙 ================= */
test('B1. 1개씩 채우기(깊이 3) · 다른 상품은 거절 + 기존 진열 유지 · 4번째는 full', () => {
  const st = createStacks();
  const col = GONDOLA.plan.indexOf('milk');   // 우유 면
  for (let i = 0; i < 3; i++) {
    const r = stockAt(st, col, 'milk');
    assert.equal(r.ok, true); assert.equal(r.depth, i, '채우는 자리는 맨 뒤(깊이 count)');
  }
  assert.equal(st[col].length, 3);
  const full = stockAt(st, col, 'milk');
  assert.deepEqual(full, { ok: false, reason: 'full' });
  assert.equal(st[col].length, 3, 'full 거절 후에도 기존 진열 유지');
  // 다른 상품(달걀)로 우유 면을 클릭 → wrong-product, 스택 그대로
  const wrong = stockAt(st, col, 'eggs');
  assert.deepEqual(wrong, { ok: false, reason: 'wrong-product' });
  assert.deepEqual(st[col], ['milk', 'milk', 'milk'], '오클릭에도 기존 진열은 절대 지워지지 않는다');
  // 계획에 없는 상품도 거절
  assert.equal(stockAt(st, col, 'wine').ok, false);
});

test('B2. 앞줄부터 판매 — sellFront 는 깊이 0부터 꺼내고 남은 상품은 앞으로 당겨진다', () => {
  const st = createStacks();
  const col = GONDOLA.plan.indexOf('eggs');
  stockAt(st, col, 'eggs'); stockAt(st, col, 'eggs'); stockAt(st, col, 'eggs');
  assert.equal(st[col].length, 3);
  const r1 = sellFront(st, 'eggs');
  assert.deepEqual(r1, { ok: true, pid: 'eggs', col, remaining: 2 });
  assert.equal(st[col].length, 2, '한 번에 1개만');
  assert.deepEqual(sellFront(st, 'eggs'), { ok: true, pid: 'eggs', col, remaining: 1 });
  assert.deepEqual(sellFront(st, 'eggs'), { ok: true, pid: 'eggs', col, remaining: 0 });
  assert.deepEqual(sellFront(st, 'eggs'), { ok: false, pid: null, col: -1, remaining: 0 });
  assert.equal(totalUnits(st), 0);
});

test('B3. freeForPid / totalFree — 72칸 전부 채우면 여유 0(상품별 수용량 12/18/12/15/15)', () => {
  const st = createStacks();
  assert.equal(totalFree(st), 72);
  assert.equal(freeForPid(st, 'milk'), 18);
  assert.equal(freeForPid(st, 'eggs'), 12);
  assert.equal(freeForPid(st, 'cheese'), 12);
  assert.equal(freeForPid(st, 'yogurt'), 15);
  assert.equal(freeForPid(st, 'butter'), 15);
  for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) assert.equal(stockAt(st, i, GONDOLA.plan[i]).ok, true);
  assert.equal(totalUnits(st), 72);
  assert.equal(totalFree(st), 0);
  for (const pid of GONDOLA_PRODUCTS) {
    assert.equal(freeForPid(st, pid), 0);
    assert.deepEqual(stockAny(st, pid), { ok: false, reason: 'full' });
  }
  assert.deepEqual(stockAt(st, 0, GONDOLA.plan[0]), { ok: false, reason: 'full' });
});

test('B4. nextColFor / stockAny — 같은 상품의 빈 면을 preferCol 가까이서 찾는다', () => {
  const st = createStacks();
  const milkCols = GONDOLA.plan.map((p, i) => (p === 'milk' ? i : -1)).filter((i) => i >= 0);
  assert.equal(nextColFor(st, 'milk', -1), milkCols[0]);
  // 한 면을 가득 채우면 다음 같은 상품 면으로 넘어간다
  for (let i = 0; i < 3; i++) assert.equal(stockAny(st, 'milk').col, milkCols[0]);
  assert.equal(nextColFor(st, 'milk', -1), milkCols[1]);
  // 가까운 면 우선
  const near = milkCols[milkCols.length - 1];
  assert.equal(nextColFor(st, 'milk', near), near);
  // milk 6면 × 3 = 18개가 한도
  let n = 3; while (stockAny(st, 'milk').ok) n++;
  assert.equal(n, 18);
  assert.equal(nextColFor(st, 'milk', -1), -1);
});

test('B5. gondolaColFromPoint — 24면(3단×8면) 왕복 판정', () => {
  for (let t = 0; t < 3; t++) for (let f = 0; f < 8; f++) {
    const col = t * 8 + f;
    assert.equal(gondolaColFromPoint(GONDOLA.colX[f], GONDOLA.tierY[t] + 0.18), col, `tier ${t} face ${f}`);
  }
  assert.equal(gondolaColFromPoint(GONDOLA.colX[0] - 0.05, GONDOLA.tierY[0]), 0);
  assert.equal(gondolaColFromPoint(GONDOLA.colX[7] + 0.05, GONDOLA.tierY[2] + 0.1), 23);
});

test('B6. 저장 복원 — 왕복 동일 · plan/칸 축소로 못 넣는 상품은 overflow 반환(유실 0)', () => {
  const st = createStacks();
  for (let i = 0; i < 24; i++) { stockAt(st, i, GONDOLA.plan[i]); stockAt(st, i, GONDOLA.plan[i]); }
  const saved = exportStacks(st);
  assert.equal(saved.length, 24); assert.equal(saved[0].length, 2);
  const r = restoreStacks(saved);
  assert.deepEqual(r.stacks, st, '저장 왕복 그대로');
  assert.equal(r.overflow.length, 0);
  // plan 변경: 0번 면(달걀)에 우유 3개가 저장돼 있으면 → 우유의 빈 면으로 이동(유실 0)
  const saved2 = createStacks(); saved2[0] = ['milk', 'milk', 'milk'];
  const r2 = restoreStacks(saved2);
  assert.equal(r2.overflow.length, 0);
  assert.equal(r2.placed, 3);
  assert.equal(totalUnits(r2.stacks), 3);
  assert.ok(r2.stacks.every((c, i) => c.every((p) => p === GONDOLA.plan[i])), '복원 결과는 항상 면별 plan 을 지킨다');
  // 용량 초과: 우유 30개(수용 18) → 18 placed + 12 overflow, 입력 30 = placed + overflow (유실 0)
  const saved3 = createStacks(); saved3[2] = Array(30).fill('milk');
  const r3 = restoreStacks(saved3);
  assert.equal(r3.placed, 18);
  assert.equal(r3.overflow.length, 12);
  assert.equal(r3.placed + r3.overflow.length, 30);
  assert.ok(r3.overflow.every((p) => p === 'milk'));
  // 24면을 넘는 칸(칸 수 축소 시뮬레이션) + 모르는 상품 → overflow 보존
  const saved4 = Array.from({ length: 26 }, () => []);
  saved4[24] = ['eggs']; saved4[25] = ['milk', 'mystery'];
  const r4 = restoreStacks(saved4);
  assert.equal(r4.placed, 2, 'eggs·milk 는 24면 밖이지만 같은 상품 빈 면으로 복원');
  assert.deepEqual(r4.overflow, ['mystery'], 'plan 에 없는 상품은 overflow');
  assert.equal(totalUnits(r4.stacks) + r4.overflow.length, 3, '입력 3 = placed(2) + overflow(1)');
});

/* ================= C. game.js 채우기 규칙(소스 추출 하네스) ================= */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  // 기본값 객체(opts = {})의 중괄호를 몸통으로 잘못 세지 않도록 매개변수 괄호를 먼저 맞춘다
  const p0 = source.indexOf('(', idx);
  let pd = 0, p1 = -1;
  for (let k = p0; k < source.length; k++) {
    if (source[k] === '(') pd++;
    else if (source[k] === ')') { pd--; if (pd === 0) { p1 = k; break; } }
  }
  const i = source.indexOf('{', p1);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
function extractBetween(source, a, b) {
  const i = source.indexOf(a), j = source.indexOf(b, i);
  if (i < 0 || j < 0) return null;
  return source.slice(i + a.length, j);
}
const HOLD_BLOCK = extractBetween(gameSrc, '/* B1-STOCK-HOLD-START */', '/* B1-STOCK-HOLD-END */');
const FN_NAMES = ['fillShelf', 'retrieveFromShelf', 'processFill', 'restoreGondolaFromSave', '_gondolaOverflowOne', 'shelfHasOther', 'shelfStockerOk'];
const fns = FN_NAMES.map((n) => extractFn(gameSrc, n)).filter(Boolean);
const harnessBody = `${fns.join('\n')}\n${HOLD_BLOCK || ''}\nreturn { ${FN_NAMES.filter((n) => gameSrc.includes('function ' + n + '(')).join(', ')}, STOCK_HOLD, stockHold, armStockHold, releaseStockHold, cancelStockHold, updateStockHold };`;
const harness = new Function('env', `with (env) { ${harnessBody} }`);

function makeEnv() {
  const state = { toasts: [], tasks: [], returns: [], addCalls: 0, takeCalls: 0, cleared: 0, logs: [], overflow: {}, saves: 0, pops: 0, errs: 0, plays: 0, fills: 0 };
  const G = { guideOrder: true, holding: null, time: 10, fillTasks: [], inv: { overflow: {}, moves: [] }, stats: {} };
  const BY_ID = { eggs: { id: 'eggs', short: '달걀' }, milk: { id: 'milk', short: '우유' }, cheese: { id: 'cheese', short: '치즈' }, yogurt: { id: 'yogurt', short: '요거트' }, butter: { id: 'butter', short: '버터' }, handcream: { id: 'handcream', short: '핸드크림' } };
  const heldBox = { visible: false };
  const env = {
    G, BY_ID, heldBox, console, Math, Object, Array, JSON, Number, String, Infinity,
    toast: (html, cls) => state.toasts.push({ html, cls }),
    audio: { error() { state.errs++; }, place() { state.plays++; }, fill() { state.fills++; }, pop() { state.pops++; }, thud() {}, confirm() {} },
    popupText: () => {},
    updateCarry: () => {},
    markSave: () => { state.saves++; },
    brandName: (b) => ({ lumiere: 'LUMIÈRE' }[b] || String(b)),
    emptyShelfToBooth: () => { state.cleared++; return 0; },
    returnUnits: (pid, units, reason, boothId, from) => { state.returns.push({ pid, units, reason, boothId, from }); return { ok: true, moved: units }; },
    ensureInv: () => {},
    statsAdd: () => {},
    Econ: { overflowAdd(g2, pid, u) { state.overflow[pid] = (state.overflow[pid] || 0) + u; }, logMove(g2, mv) { state.logs.push(mv); } },
    restoreStacks,
  };
  const api = harness(env);
  return { env, api, G, state };
}

/* 일반 진열대 목(mock) — 기존 인터페이스(slotPid·items·emptySlots·addItem·takeItem·free) 그대로 */
function mkPlainShelf(pid0 = 'handcream', max = 4) {
  const s = {
    id: 'bo_lum_0', brand: 'lumiere', boothId: 'bo_lum', active: true, max, itemScale: 1.38,
    items: [], slotPid: new Array(max).fill(null), productId: null, tier: pid0, level: 0,
    slots: Array.from({ length: max }, (_, i) => ({ x: i * 0.3, z: 0 })),
  };
  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i); return out; };
  s.free = () => s.emptySlots().length;
  s.addItem = (animate, pid, slotIndex) => {
    const p = pid || s.productId || s.tier;
    if (s.slotPid[slotIndex] != null) return false;
    s.slotPid[slotIndex] = p; s.items.push({ userData: { pid: p, slotIndex } }); s.productId = p; return true;
  };
  s.takeItem = (pid) => {
    const idx = s.items.findIndex((m) => !pid || m.userData.pid === pid);
    if (idx < 0) return null;
    const m = s.items[idx]; s.items.splice(idx, 1);
    s.slotPid[m.userData.slotIndex] = null;
    if (!s.items.length) s.productId = null;
    return m.userData.pid;
  };
  s.clearItems = () => { s.items = []; s.slotPid.fill(null); s.productId = null; };
  return s;
}
/* 곤돌라 목 — game.js 가 쓰는 plan/colAt/colRoom/freeFor/colCount/free/emptySlots/addItem/takeItem */
function mkGondolaShelf(active = true) {
  const stacks = createStacks();
  const s = {
    id: 'bo_grocer_gondola', brand: 'grocer', boothId: 'bo_grocer', active, isGondola: true, plan: GONDOLA.plan.slice(), depth: GONDOLA.depth,
    max: 24, slotPid: new Array(24).fill(null), items: [], productId: null, tier: null, everStocked: false, cols: stacks,
  };
  s.colAt = (p) => gondolaColFromPoint(p.x, p.y);
  s.colCount = (i) => stacks[i].length;
  s.colRoom = (i) => GONDOLA.depth - stacks[i].length;
  s.freeFor = (pid) => freeForPid(stacks, pid);
  s.free = () => totalFree(stacks);
  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (stacks[i].length < GONDOLA.depth) out.push(i); return out; };
  s.addItem = (animate, pid, col) => {
    if (!s.active) return false;
    if (col == null) col = nextColFor(stacks, pid, -1);
    const r = stockAt(stacks, col, pid);
    if (!r.ok) return false;
    s.items.push({ userData: { pid, slotIndex: col, depth: r.depth } }); s.slotPid[col] = pid; return true;
  };
  s.takeItem = (pid, col) => {
    const r = col != null ? stockAt.length && { ok: true, pid: stacks[col].shift(), col } : sellFront(stacks, pid);
    if (!r.ok) return null;
    s.slotPid[r.col] = stacks[r.col].length ? s.plan[r.col] : null;
    s.items.splice(s.items.findIndex((m) => m.userData.slotIndex === r.col && m.userData.depth === 0), 1);
    for (const m of s.items) if (m.userData.slotIndex === r.col) m.userData.depth -= 1;
    return r.pid;
  };
  s.clearItems = () => { for (const c of stacks) c.length = 0; s.items = []; s.slotPid.fill(null); s.productId = null; s.everStocked = false; };
  return { s, stacks };
}

test('C1. 클릭 1회 = 1개 진열 — fillShelf 1회는 fillTasks 를 1건만 예약한다(우유 8/8 한 번에 채우기 버그 수정)', () => {
  const E = makeEnv();
  const shelf = mkPlainShelf('milk', 8);
  E.G.holding = { productId: 'milk', units: 8 };
  E.api.fillShelf(shelf, null);
  assert.equal(E.G.fillTasks.length, 1, '예약은 딱 1건');
  assert.deepEqual({ ...E.G.fillTasks[0], shelf: undefined }, { shelf: undefined, at: E.G.time, pid: 'milk', slot: 0, first: true });
  // 같은 틱에 또 호출해도 중복 예약하지 않는다
  E.api.fillShelf(shelf, null);
  assert.equal(E.G.fillTasks.length, 1);
  // processFill 이 1개만 진열하고 소지 수량을 1 줄인다
  E.api.processFill();
  assert.equal(shelf.items.length, 1, '1개만 진열됨(예전엔 8개가 한 번에)');
  assert.equal(E.G.holding.units, 7);
  assert.equal(E.G.fillTasks.length, 0);
  // 두 번째 클릭 → 또 1개
  E.G.time += 0.1;
  E.api.fillShelf(shelf, null);
  E.api.processFill();
  assert.equal(shelf.items.length, 2);
  assert.equal(E.G.holding.units, 6);
  // 예전 한 번에 채우던 루프(at: G.time + i * 0.09)는 제거됐다
  assert.equal(/at: G\.time \+ i \* 0\.09/.test(gameSrc), false, '한 번에 여러 개 예약하던 루프 제거');
});

test('C2. 다른 상품 들고 오클릭 = 거절 + 기존 진열 유지 (창고로 통째로 날리던 emptyShelfToBooth 호출 0)', () => {
  const E = makeEnv();
  const shelf = mkPlainShelf('eggs', 4);
  shelf.addItem(false, 'eggs', 0); shelf.addItem(false, 'eggs', 1);
  E.G.holding = { productId: 'milk', units: 8 };
  E.api.fillShelf(shelf, null);
  assert.equal(E.G.fillTasks.length, 0, '진열 예약 없음');
  assert.equal(E.state.cleared, 0, '기존 진열을 창고로 비우지 않는다');
  assert.equal(shelf.items.length, 2, '기존 달걀 진열 2개 그대로');
  assert.equal(shelf.items[0].userData.pid, 'eggs');
  assert.equal(E.state.toasts.length, 1);
  assert.equal(E.state.toasts[0].cls, 'warn');
  assert.match(E.state.toasts[0].html, /달걀/);
  assert.equal(E.state.errs, 1, '거절음');
  // 소지 수량도 그대로
  assert.equal(E.G.holding.units, 8);
});

test('C3. 빈손 클릭 = 1개 회수 — 맨 앞 1개를 부스 창고로 반납(returnUnits retrieve) · holding 은 그대로 null', () => {
  const E = makeEnv();
  const shelf = mkPlainShelf('eggs', 4);
  shelf.addItem(false, 'eggs', 0); shelf.addItem(false, 'eggs', 1);
  E.G.holding = null;
  E.api.fillShelf(shelf, null);
  assert.equal(shelf.items.length, 1, '1개만 회수');
  assert.equal(E.state.returns.length, 1);
  assert.deepEqual(E.state.returns[0], { pid: 'eggs', units: 1, reason: 'retrieve', boothId: 'bo_lum', from: 'retrieve' });
  assert.equal(E.G.holding, null, '회수는 손으로 집는 게 아니라 창고 반납');
  assert.equal(E.state.saves, 1);
  assert.match(E.state.toasts[0].html, /회수/);
  // 빈 선반 빈손 클릭 → 안내만, 회수 0
  E.api.fillShelf(shelf, null);   // 1개 더 회수
  assert.equal(shelf.items.length, 0);
  const before = E.state.returns.length;
  E.api.fillShelf(shelf, null);
  assert.equal(E.state.returns.length, before, '빈 선반에서는 회수 없음');
  assert.equal(E.state.toasts[E.state.toasts.length - 1].cls, 'warn');
});

test('C4. 곤돌라 — 다른 상품으로 오클릭하면 거절(진열 유지), 같은 상품이면 그 면에 1개 예약', () => {
  const E = makeEnv();
  const { s: g, stacks } = mkGondolaShelf(true);
  const milkCol = GONDOLA.plan.indexOf('milk');
  const eggsCol = GONDOLA.plan.indexOf('eggs');
  const ptMilk = { x: GONDOLA.colX[milkCol % 8], y: GONDOLA.tierY[Math.floor(milkCol / 8)] + 0.18 };
  const ptEggs = { x: GONDOLA.colX[eggsCol % 8], y: GONDOLA.tierY[Math.floor(eggsCol / 8)] + 0.18 };
  E.G.holding = { productId: 'milk', units: 8 };
  // 우유 면에 우유 → 1개 예약(그 면)
  E.api.fillShelf(g, ptMilk);
  assert.equal(E.G.fillTasks.length, 1);
  assert.equal(E.G.fillTasks[0].slot, milkCol);
  E.api.processFill();
  assert.equal(stacks[milkCol].length, 1);
  assert.equal(E.G.holding.units, 7);
  // 달걀 면에 우유 → 거절 + 기존 진열(우유 1개) 유지
  E.G.time += 0.1;
  E.api.fillShelf(g, ptEggs);
  assert.equal(E.G.fillTasks.length, 0);
  assert.equal(stacks[milkCol].length, 1, '기존 진열 유지');
  assert.equal(stacks[eggsCol].length, 0);
  assert.match(E.state.toasts[E.state.toasts.length - 1].html, /달걀<\/b> 자리/);
  // 우유 18개(6면×3)를 다 채우면 가득 안내
  E.G.holding = { productId: 'milk', units: 30 };
  for (let k = 0; k < 40; k++) { E.G.time += 0.05; E.api.fillShelf(g, ptMilk); E.api.processFill(); }
  assert.equal(freeForPid(stacks, 'milk'), 0);
  assert.equal(stacks[milkCol].length, 3);
  assert.match(E.state.toasts[E.state.toasts.length - 1].html, /가득/);
});

test('C5. 곤돌라 빈손 클릭 = 조준한 면의 맨 앞 1개 회수 · 빈 면은 안내만', () => {
  const E = makeEnv();
  const { s: g, stacks } = mkGondolaShelf(true);
  const milkCol = GONDOLA.plan.indexOf('milk');
  const eggsCol = GONDOLA.plan.indexOf('eggs');
  const ptMilk = { x: GONDOLA.colX[milkCol % 8], y: GONDOLA.tierY[Math.floor(milkCol / 8)] + 0.18 };
  const ptEggs = { x: GONDOLA.colX[eggsCol % 8], y: GONDOLA.tierY[Math.floor(eggsCol / 8)] + 0.18 };
  g.addItem(false, 'milk', milkCol); g.addItem(false, 'milk', milkCol); g.addItem(false, 'milk', milkCol);
  E.G.holding = null;
  E.api.fillShelf(g, ptMilk);
  assert.equal(stacks[milkCol].length, 2, '깊이 3 → 2 (맨 앞 1개 회수)');
  assert.deepEqual(E.state.returns[0], { pid: 'milk', units: 1, reason: 'retrieve', boothId: 'bo_grocer', from: 'retrieve' });
  assert.equal(g.slotPid[milkCol], 'milk', '남은 2개는 면 점유 유지');
  // 빈 달걀 면 → 회수 없음 + 안내
  const n0 = E.state.returns.length;
  E.api.fillShelf(g, ptEggs);
  assert.equal(E.state.returns.length, n0);
  assert.match(E.state.toasts[E.state.toasts.length - 1].html, /빈 진열 칸/);
});

test('C6. 길게 누르면 연속 채우기 — 420ms 뒤부터 150ms 간격으로 fillShelf(repeat) · 놓으면 마우스업 클릭 1회는 생략', () => {
  const E = makeEnv();
  const { s: g, stacks } = mkGondolaShelf(true);
  const milkCol = GONDOLA.plan.indexOf('milk');
  const ptMilk = { x: GONDOLA.colX[milkCol % 8], y: GONDOLA.tierY[Math.floor(milkCol / 8)] + 0.18 };
  E.G.holding = { productId: 'milk', units: 8 };
  E.G.phase = 'play';
  E.G.hover = { kind: 'shelf', shelf: g, point: ptMilk };
  assert.equal(E.api.STOCK_HOLD.delayMs, 420);
  assert.equal(E.api.STOCK_HOLD.intervalMs, 150);
  E.api.armStockHold(1000);
  assert.equal(E.api.updateStockHold(1100), 0, '누른 직후(딜레이 전)는 아직');
  assert.equal(E.api.updateStockHold(1420), 1, '420ms 뒤 첫 연속 채우기');
  E.api.processFill();
  assert.equal(stacks[milkCol].length, 1);
  assert.equal(E.api.updateStockHold(1500), 0, '간격(150ms) 전');
  assert.equal(E.api.updateStockHold(1570), 1);
  E.api.processFill();
  assert.equal(stacks[milkCol].length, 2);
  assert.equal(E.G.holding.units, 6);
  // 마우스업 — 이미 연속 채우기가 됐으면 true(클릭 1회 추가 진열 생략), 안 됐으면 false
  assert.equal(E.api.releaseStockHold(), true);
  assert.equal(E.api.releaseStockHold(), false, '이미 해제됨');
  E.api.armStockHold(2000);
  assert.equal(E.api.releaseStockHold(), false, '짧게 누르면 일반 클릭 1회로 처리');
  // 진열대를 안 보고 있으면 채우지 않는다
  E.api.armStockHold(3000);
  E.G.hover = { kind: 'pos' };
  assert.equal(E.api.updateStockHold(3500), 0);
  assert.equal(E.G.fillTasks.length, 0);
  // 상자를 다 비우면(holding null) 자동 종료
  E.G.hover = { kind: 'shelf', shelf: g, point: ptMilk };
  E.G.holding = null;
  E.api.updateStockHold(3700);
  assert.equal(E.api.updateStockHold(3800), 0);
  assert.equal(E.api.stockHold.down, false);
});

test('C7. 직원 보충 규칙 — 곤돌라는 plan 상품이면 언제든 보충 가능(다른 상품 섞임 검사 예외)', () => {
  const E = makeEnv();
  const { s: g } = mkGondolaShelf(true);
  g.addItem(false, 'milk', GONDOLA.plan.indexOf('milk'));
  assert.equal(E.api.shelfStockerOk(g, 'milk'), true);
  assert.equal(E.api.shelfStockerOk(g, 'yogurt'), true, '같은 곤돌라에 여러 상품이 공존해도 plan 상품이면 OK');
  assert.equal(E.api.shelfStockerOk(g, 'handcream'), false, 'plan 에 없는 상품은 거절');
  // 일반 진열대 규칙은 그대로
  const shelf = mkPlainShelf('handcream', 4);
  shelf.addItem(false, 'handcream', 0);
  assert.equal(E.api.shelfStockerOk(shelf, 'handcream'), true);
  assert.equal(E.api.shelfStockerOk(shelf, 'milk'), false);
  assert.equal(E.api.shelfHasOther(shelf, 'milk'), true);
  assert.equal(E.api.shelfHasOther(shelf, 'handcream'), false);
});

test('C8. 저장 복원 — 72개 그대로 · 못 넣은 상품은 overflow 보관(유실 0) · 비활성 매대면 전부 overflow', () => {
  const E = makeEnv();
  const { s: g, stacks } = mkGondolaShelf(true);
  const saved = createStacks();
  for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) stockAt(saved, i, GONDOLA.plan[i]);
  assert.equal(totalUnits(saved), 72);
  const r = E.api.restoreGondolaFromSave(g, exportStacks(saved));
  assert.deepEqual(r, { placed: 72, overflow: 0 });
  assert.equal(g.items.length, 72);
  assert.equal(g.free(), 0);
  assert.deepEqual(stacks, saved);
  // 못 넣는 상품: 우유 24개 저장(수용 18) → 18 placed + 6 overflow, 로그·통계 반영
  g.clearItems();
  const saved2 = createStacks(); saved2[2] = Array(24).fill('milk');
  const r2 = E.api.restoreGondolaFromSave(g, exportStacks(saved2));
  assert.deepEqual(r2, { placed: 18, overflow: 6 });
  assert.equal(E.state.overflow.milk, 6, 'overflow 에 보존(유실 0)');
  assert.equal(E.state.logs.filter((m) => m.to === 'overflow' && m.from === 'load_gondola').length, 6);
  assert.equal(totalUnits(stacks) + (E.state.overflow.milk || 0), 24, '들어온 24 = 매대 18 + overflow 6');
  // 비활성 매대(복원 불가) → 전부 overflow
  g.clearItems(); g.active = false;
  E.state.overflow = {};
  const saved3 = createStacks(); stockAt(saved3, 0, 'eggs'); stockAt(saved3, 0, 'eggs');
  const r3 = E.api.restoreGondolaFromSave(g, exportStacks(saved3));
  assert.deepEqual(r3, { placed: 0, overflow: 2 });
  assert.equal(E.state.overflow.eggs, 2);
});

/* ================= D. 배선(정적) ================= */
test('D1. floors.js — 장식용 refrigerated-display 2대 제거 · chillerIsland 콜라이더 그대로 유지', () => {
  assert.equal(/mountGLB\(g, 'refrigerated-display'/.test(floorsSrc), false, '장식 칠러 GLB 마운트 제거');
  assert.match(floorsSrc, /const CH = B1_ISLAND_COLLIDERS\.chillerIsland;\s*\n\s*col\(CH\.x1, CH\.x2, CH\.z1, CH\.z2, 'chiller-island'\);/);
  assert.match(floorsSrc, /store\.js buildGrocerGondola 가 bo_grocer 부스 진열대로 세운다/);
});

test('D2. store.js — 고메이494 다크차콜 업소용 쇼케이스 · 개별 슬림 ESL(3072×576 · anisotropy 8) · InstancedMesh 72칸', () => {
  const i = storeSrc.indexOf('function buildGrocerGondola(');
  assert.ok(i > 0, 'buildGrocerGondola 정의');
  const j = storeSrc.indexOf('\nlet _invMat', i);
  const seg = storeSrc.slice(i, j > i ? j : i + 20000);
  assert.match(seg, /new THREE\.InstancedMesh\(geo, b\.mat, cap\)/, '상품·재질별 InstancedMesh');
  assert.match(seg, /byMat\.get\(key\)/, '같은 재질 부품은 mergeGeometries 로 묶어 재질당 1 InstancedMesh');
  // 고메이494 다크차콜 무광 쇼케이스 — 공용 F.white 정의는 그대로 두고 곤돌라 전용 재질만 만든다
  assert.match(seg, /const charcoal = new THREE\.MeshStandardMaterial\(\{ color: 0x26252a/, '다크차콜 무광 전용 재질');
  assert.doesNotMatch(seg, /F\.white/, '곤돌라 F.white 사용 제거');
  assert.doesNotMatch(seg, /0xf2a51c|#ffc233|#f08c0a/, '옛 주황/노랑 알약형 가격표 폐기');
  assert.match(seg, /M\.brassDim/, '브러시드 황동 슬림 레일·기둥');
  assert.match(seg, /하단 검은 루버 통풍구/, '하단 검은 루버 통풍구');
  assert.match(seg, /const warmLed = new THREE\.MeshStandardMaterial\(\{ color: 0xffe6c4, emissive: 0xffb469/, '2,700K 웜 LED 띠');
  assert.match(seg, /황동 기둥 4개 \+ 유리 사이드/, '황동 기둥 4개 + 유리 사이드(glassStrip 병합)');
  // 개별 슬림 ESL — 3072×576 · anisotropy 8 · 매트 웜 아이보리 #f0ebe1 · Pretendard 폰트 스택 · 품절 폴백
  assert.match(seg, /const cw = 3072, ch = 576;/, '2× 고해상도 ESL 캔버스 3072×576');
  assert.match(seg, /new THREE\.CanvasTexture\(cv\)/, 'ESL 캔버스 텍스처');
  assert.match(seg, /tex\.anisotropy = 8;/, 'anisotropy 8');
  assert.match(seg, /#f0ebe1/, '매트 웜 아이보리 개별 ESL 카드');
  assert.match(seg, /"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif/, 'Pretendard 폰트 스택');
  assert.match(seg, /품절/, '빈 슬롯 흐린 품절 폴백');
  assert.match(seg, /const cardX = cellX \+ 22, cardW = faceW - 44/, '칸마다 좌우 여백이 확실한 개별 카드');
  assert.match(seg, /gondola-price-rail/, 'ESL 레일 메시');
  assert.match(seg, /GD\.plan\[t \* GD\.faces \+ f\]/, '빈 칸에도 plan 상품명·가격 라벨 유지');
  // 유제품 곤돌라 전용 톤다운 — 재질 복제 후 color 곱(공용 재질 불변)
  assert.match(seg, /const GONDOLA_TINT = \{ milk: 0\.78, yogurt: 0\.74, butter: 0\.78 \};/);
  assert.match(seg, /cm = om\.clone\(\);\s*\n\s*cm\.color = cm\.color\.clone\(\)\.multiplyScalar\(tint\);/);
  assert.match(seg, /isGondola: true, plan: GD\.plan\.slice\(\), depth: GD\.depth/);
  assert.match(seg, /s\.colAt = \(p\) => gondolaColFromPoint\(p\.x, p\.y - floorY\(GD\.floor\)\);/);
  // 기존 인터페이스 유지
  for (const k of ['s.addItem =', 's.takeItem =', 's.pickPid =', 's.free =', 's.accepts =', 's.clearItems =', 's.emptySlots =']) assert.ok(seg.includes(k), k);
  // 부스에 붙인다 · 스탠드 덮어쓰기 방지
  assert.match(storeSrc, /if \(cfg\.id === GONDOLA\.boothId\) \{\s*\n\s*const gs = buildGrocerGondola\(W, group, cfg, M\);/);
  assert.match(storeSrc, /if \(s\.isGondola\) continue;   \/\/ 곤돌라 스탠드는/);
});

test('D3. game.js — 저장 필드 gondola 별도 추가 · 곤돌라 전용 복원 · unify/restock 예외', () => {
  assert.match(gameSrc, /gondola: W\.shelves\.filter\(\(sh\) => sh\.isGondola\)\.map\(\(sh\) => \(\{ id: sh\.id, cols: exportStacks\(sh\._stacks\) \}\)\),/);
  assert.match(gameSrc, /if \(_gondolaSaveIds\.has\(rec\.id\) \|\| \(sh && sh\.isGondola\)\) continue;   \/\/ 곤돌라\(깊이 스택\)는 아래 d\.gondola 전용 복원에서 처리/);
  assert.match(gameSrc, /const _gr = restoreGondolaFromSave\(_gsh, cols\);/);
  assert.match(gameSrc, /function restoreGondolaFromSave\(sh, cols\)/);
  assert.match(gameSrc, /Econ\.logMove\(G, \{ pid, qty: 1, from: 'load_gondola', to: 'overflow' \}\);/);
  assert.match(gameSrc, /if \(!shelf \|\| !shelf\.active \|\| !pid \|\| shelf\.isGondola\) return \{ ok: false, filled: 0 \};/);
  assert.match(gameSrc, /const shelves = W\.shelves\.filter\(\(s\) => s\.active && !s\.isGondola\);/);
  assert.match(gameSrc, /gondolaInfo\(\) \{/);
  assert.match(gameSrc, /gondolaStock\(pid, n = 1\) \{/);
});

test('D4. Supermarket Together 3요소 HUD/뷰모델 — 흰 라벨 ×N · 우상단 노랑 테두리 든 아이템 카드 · 하이라이트', () => {
  // ① 빈 칸에도 가격표 레일(D2) ② 손에 든 박스 흰 라벨 + ×N
  assert.match(gameSrc, /x\.fillText\('×' \+ \(units \| 0\), 128, 56\);/);
  assert.match(gameSrc, /label\.name = 'held-box-label';/);
  assert.match(gameSrc, /if \(typeof drawHeldBoxLabel === 'function'\) drawHeldBoxLabel\(G\.holding\.productId, G\.holding\.units\);/);
  // ③ 우상단 든 아이템 카드(아이콘 + 노랑 테두리)
  assert.match(indexSrc, /<div id="heldItemCard" class="hidden" aria-live="polite">/);
  assert.match(indexSrc, /<span class="hi-ico" id="heldIco">/);
  assert.match(indexSrc, /<em id="heldUnits">×8<\/em>/);
  assert.match(cssSrc, /#heldItemCard \{[^}]*top: 112px; right: 112px;[^}]*border: 2px solid #f5c542;/);
  // 층 레일(우측 20px + 버튼 58px = 78px)과 34px 분리 — 1280px에서 5F/4F 와 겹침 0
  {
    const mCard = cssSrc.match(/#heldItemCard \{[^}]*right: (\d+)px;/);
    const mRail = cssSrc.match(/\.floor-rail \{[^}]*right: (\d+)px;/);
    const mBtn = cssSrc.match(/\.floor-btn \{[^}]*width: (\d+)px;/);
    assert.ok(mCard && mRail && mBtn, 'heldItemCard/floor-rail/floor-btn 수치 파싱');
    const gap = Number(mCard[1]) - (Number(mRail[1]) + Number(mBtn[1]));
    assert.ok(gap >= 30, `든 아이템 카드 ↔ 층 레일 간격 ${gap}px (≥30px)`);
  }
  assert.match(gameSrc, /if \(un\) un\.textContent = '×' \+ G\.holding\.units;/);
  assert.match(gameSrc, /const HELD_ICON = \{ eggs: '🥚', milk: '🥛', cheese: '🧀', yogurt: '🍦', butter: '🧈' \};/);
  // 박스를 들고 칸을 바라보면 외곽/칸 하이라이트
  assert.match(gameSrc, /if \(s\.colHl\) \{/);
  assert.match(gameSrc, /ct = heldPid && s\.plan\[ci\] === heldPid \? 0\.32 : 0\.14;/);
});

test('D5. 입력 배선 — mousedown 길게 누르기 시작 · mousemove 드래그 취소 · mouseup 연속 뒤 클릭 생략 · 프레임마다 updateStockHold', () => {
  assert.match(gameSrc, /if \(G\.holding && G\.hover && G\.hover\.kind === 'shelf'\) armStockHold\(performance\.now\(\)\);/);
  assert.match(gameSrc, /if \(stockHold\.down && dragDist > \(pointerLocked\(\) \? 18 : 10\)\) cancelStockHold\(\);/);
  assert.match(gameSrc, /const wasRepeat = releaseStockHold\(\);/);
  assert.match(gameSrc, /if \(dragDist < \(pointerLocked\(\) \? 18 : 10\) && !wasRepeat\) clickInteract\(e\);/);
  assert.match(gameSrc, /updateHoverUI\(\); updateStockHold\(performance\.now\(\)\); \}   \/\/ 길게 누르면 연속 채우기/);
  assert.match(gameSrc, /fillShelf\(h\.shelf, h\.point, \{ repeat: true \}\);/);
});

/* ================= E. MGD-B1-RENEWAL-001 (고메이494) — 상품 리스킨 · 부스 · 아치 게이트 ================= */
test('E1. stocking_rules.js — 유제품 itemScale 톤다운(milk 1.35 · yogurt 1.7 · butter 1.9 · 달걀/치즈 유지) · 72칸 좌표 불변', () => {
  assert.equal(GONDOLA.itemScale.milk, 1.35);
  assert.equal(GONDOLA.itemScale.yogurt, 1.7);
  assert.equal(GONDOLA.itemScale.butter, 1.9);
  assert.equal(GONDOLA.itemScale.eggs, 1.25);
  assert.equal(GONDOLA.itemScale.cheese, 1.2);
  // 보존 계약 — tierY·rowZ·colX·plan(24면) 불변
  assert.deepEqual([...GONDOLA.tierY], [0.40, 0.86, 1.32]);
  assert.deepEqual([...GONDOLA.rowZ], [-14.72, -14.98, -15.24]);
  assert.equal(GONDOLA.colX.length, 8);
  assert.equal(GONDOLA.plan.length, 24);
});

test('E2. products.js — crate 안 달걀(받침 #8c8172 + 10구 계란판 #c99f74) · 치즈(도마 #5a4030 + 웨지 #d3a852), 과일·채소 기존 유지', () => {
  const productsSrc = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8');
  const i = productsSrc.indexOf("case 'crate': {");
  assert.ok(i > 0);
  const seg = productsSrc.slice(i, productsSrc.indexOf("case 'meat': {", i));
  assert.match(seg, /if \(p\.id === 'eggs'\) \{/, '달걀 p.id 분기');
  assert.match(seg, /plain\('#8c8172', 0\.82\)/, '달걀 받침 #8c8172');
  assert.match(seg, /plain\('#c99f74', 0\.52\)/, '자연 갈색란 #c99f74');
  assert.match(seg, /for \(let row = 0; row < 2; row\+\+\) \{\s*\n\s*for \(let col = 0; col < 5; col\+\+\)/, '10구(2줄×5구) 계란판');
  assert.match(seg, /if \(p\.id === 'cheese'\) \{/, '치즈 p.id 분기');
  assert.match(seg, /plain\('#5a4030', 0\.72\)/, '치즈 도마 #5a4030');
  assert.match(seg, /plain\('#d3a852', 0\.46\)/, '치즈 웨지 #d3a852');
  // 과일·채소 크레이트는 기존 그대로(빨강·초록·노랑 공)
  assert.match(seg, /const cols = \['#d94b3a', '#7fb24a', '#e8c25a'\];/, '과일·채소 크레이트 유지');
  assert.match(seg, /new THREE\.BoxGeometry\(w0, h0 \* 0\.7, d0\), plain\('#b08a5a', 0\.85\)/, '기존 크레이트 폴백 유지');
});

test('E3. store.js buildFoodBooth dairy — 다크차콜 프레임/하부장 · 웜우드 상판 · 황동 앞 턱 · 백패널 0x2b2620 (공용 F.white 속성 불변)', () => {
  const i = storeSrc.indexOf("} else if (STYLE === 'dairy') {\n    // 고메이494 업소용 냉장 진열장");
  assert.ok(i > 0, 'dairy 리스킨 분기');
  const seg = storeSrc.slice(i, i + 2200);
  assert.match(seg, /F\.black/, '프레임/하부장 F.black');
  assert.match(seg, /F\.led/, '내부 웜 LED');
  assert.match(storeSrc, /backPanel\.color\.setHex\(0x2b2620\)/, '백패널 0x2b2620');
  assert.match(storeSrc, /dairy: F\.black, sushi: F\.oak/, 'dairy 하부장 F.black');
  assert.match(storeSrc, /\(STYLE === 'wine' \|\| STYLE === 'produce' \|\| STYLE === 'dairy'\) \? F\.darkWood : F\.white/, 'dairy 상판 F.darkWood');
  assert.match(storeSrc, /STYLE === 'dairy' \? M\.brassDim : \(STYLE === 'wine' \? F\.black : F\.oakLight\)/, 'dairy 앞 턱 M.brassDim');
  assert.match(storeSrc, /STYLE === 'dairy' \? F\.black : F\.tile/, 'dairy 하부장 패널 F.black');
  // 공용 foodBoothMats 의 white 재질 정의 자체는 바뀌지 않는다
  assert.match(storeSrc, /white: new THREE\.MeshPhysicalMaterial\(\{ color: 0xf3e5cf, roughness: 0\.25/, '공용 F.white 정의 불변');
});

test('E4. store.js buildB1GourmetArch — 다크차콜 아치 게이트 · GOURMET 양면 사인 · 콜라이더 0', () => {
  const i = storeSrc.indexOf('function buildB1GourmetArch(');
  assert.ok(i > 0, 'buildB1GourmetArch 정의');
  const j = storeSrc.indexOf('\n/* ================= 샹들리에 · CCTV 모델', i);
  const seg = storeSrc.slice(i, j > i ? j : i + 5000);
  assert.match(storeSrc, /buildFloors\(scene, W\);\s*\n\s*buildB1GourmetArch\(scene, W, M\);/, 'buildStore 배선');
  assert.match(seg, /const AX = -13\.9, AZ = 14\.75;/, '에스컬레이터 착지부 바로 남쪽');
  assert.match(seg, /color: 0x26262b/, '다크차콜 철제');
  assert.match(seg, /new THREE\.TorusGeometry\(R, TUBE, 8, 40, th \* 2\)/, '아치 보우');
  assert.match(seg, /'GOURMET', '', \{ tone: 'light', plate: true/, 'GOURMET 사인');
  assert.match(seg, /for \(const \[ry, dz\] of \[\[0, 0\.044\], \[Math\.PI, -0\.044\]\]\)/, '양면 사인');
  assert.match(seg, /collider: false/, '콜라이더 없음');
  assert.doesNotMatch(seg, /addCollider/, '콜라이더 등록 0');
});
