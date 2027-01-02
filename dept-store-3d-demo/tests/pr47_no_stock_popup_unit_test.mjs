/* PR #47 매대 진열 팝업 문구 제거 회귀 검증 — 2027-01-02
   실행: node --test dept-store-3d-demo/tests/pr47_no_stock_popup_unit_test.mjs
   A. js/game.js(전 js/*.js) 에 `popupText(`${BY_ID[pid].short} 진열`, 'info')` 호출 0건
   B. fillShelf(곤돌라·일반 진열대) — popupText 호출 0 · 진열 효과음(audio.place) 유지 · fillTasks 예약 유지
      → processFill 후 선반 상품 표시 + 보유 상자 개수 감소(×10 → ×9) 유지
   C. 진열 실패/가득 참 경고(toast + audio.error) 유지
   D. 다른 용도 popupText(계산 `+₩` 등)는 그대로 유지 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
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

const FN_NAMES = ['fillShelf', 'processFill', 'shelfHasOther'];
const fns = FN_NAMES.map((n) => extractFn(gameSrc, n)).filter(Boolean);
const harness = new Function('env', `with (env) { ${fns.join('\n')}\nreturn { ${FN_NAMES.join(', ')} }; }`);

function makeEnv() {
  const state = { toasts: [], pops: [], plays: 0, fills: 0, errs: 0, thuds: 0, confirms: 0, saves: 0 };
  const G = { guideOrder: true, holding: null, time: 10, fillTasks: [] };
  const BY_ID = {
    eggs: { id: 'eggs', short: '달걀' }, milk: { id: 'milk', short: '우유' }, cheese: { id: 'cheese', short: '치즈' },
    handcream: { id: 'handcream', short: '핸드크림' }, cleanser: { id: 'cleanser', short: '클렌저' },
  };
  const heldBox = { visible: true };
  const env = {
    G, BY_ID, heldBox, console, Math, Object, Array, JSON, Number, String, Infinity,
    toast: (html, cls) => state.toasts.push({ html, cls }),
    audio: {
      error() { state.errs++; }, place() { state.plays++; }, fill() { state.fills++; },
      thud() { state.thuds++; }, confirm() { state.confirms++; },
    },
    popupText: (text, cls) => state.pops.push({ text, cls }),
    updateCarry: () => {},
    markSave: () => { state.saves++; },
    brandName: (b) => String(b),
  };
  const api = harness(env);
  return { env, api, G, state };
}

/* 일반 진열대 목(mock) — slotPid·items·emptySlots()·addItem()·takeItem()·free() */
function mkPlainShelf(pid0 = 'milk', max = 4) {
  const s = {
    id: 'bo_lum_0', brand: 'lumiere', boothId: 'bo_lum', active: true, max, itemScale: 1,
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
  return s;
}

/* 곤돌라 목(mock) — plan/colAt/colRoom/colCount/freeFor/free/addItem (깊이 2, 4면) */
function mkGondolaShelf(plan = ['milk', 'milk', 'eggs', 'cheese'], depth = 2) {
  const stacks = plan.map(() => []);
  const s = {
    id: 'bo_grocer_gondola', brand: 'grocer', boothId: 'bo_grocer', active: true, isGondola: true,
    plan: plan.slice(), depth, max: plan.length, slotPid: new Array(plan.length).fill(null),
    items: [], productId: null, tier: null, cols: stacks,
  };
  s.colAt = () => 0;
  s.colCount = (i) => stacks[i].length;
  s.colRoom = (i) => depth - stacks[i].length;
  s.freeFor = (pid) => plan.reduce((n, p, i) => n + (p === pid ? depth - stacks[i].length : 0), 0);
  s.free = () => stacks.reduce((n, c) => n + (depth - c.length), 0);
  s.emptySlots = () => stacks.map((c, i) => (c.length < depth ? i : -1)).filter((i) => i >= 0);
  s.addItem = (animate, pid, col) => {
    if (col == null || plan[col] !== pid || stacks[col].length >= depth) return false;
    stacks[col].push(pid);
    s.items.push({ userData: { pid, slotIndex: col, depth: stacks[col].length - 1 } });
    s.slotPid[col] = pid; return true;
  };
  return { s, stacks };
}

/* ================= A. 진열 popupText 전수 제거 ================= */
test('A1. js/game.js — `진열` 문구 popupText 호출 0건 (곤돌라·일반 진열대 모두 제거)', () => {
  assert.doesNotMatch(gameSrc, /popupText\([^)]*진열/);
  assert.doesNotMatch(gameSrc, /`\$\{BY_ID\[pid\]\.short\} 진열`/);
  // 전 js/*.js 파일에도 동일 진열 팝업이 없다
  for (const f of jsFiles) {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.doesNotMatch(src, /popupText\([^)]*진열/, f + ' 에 진열 popupText 잔존');
  }
});

/* ================= B. 진열 동작 유지 ================= */
test('B1. 곤돌라 fillShelf — popupText 0 · audio.place 유지 · fillTasks 예약 → processFill 로 1개 진열·보유 감소(×10→×9)', () => {
  const E = makeEnv();
  const { s, stacks } = mkGondolaShelf();
  E.G.holding = { productId: 'milk', units: 10 };
  E.api.fillShelf(s, null);
  assert.equal(E.state.pops.length, 0, '진열 popupText 호출 0');
  assert.equal(E.state.plays, 1, '진열 효과음 유지');
  assert.equal(E.G.fillTasks.length, 1, 'fillTasks 예약 유지');
  assert.equal(E.G.fillTasks[0].pid, 'milk');
  E.G.time += 0.2;
  E.api.processFill();
  assert.equal(stacks[0].length, 1, '선반 상품 1개 표시');
  assert.equal(s.items.length, 1);
  assert.equal(E.G.holding.units, 9, '보유 상자 10 → 9');
  assert.equal(E.state.pops.length, 0, 'processFill 후에도 popupText 0');
});

test('B2. 일반 진열대 fillShelf — popupText 0 · audio.place 유지 · fillTasks 예약 → processFill 로 1개 진열·보유 감소(×10→×9)', () => {
  const E = makeEnv();
  const shelf = mkPlainShelf('milk', 4);
  E.G.holding = { productId: 'milk', units: 10 };
  E.api.fillShelf(shelf, null);
  assert.equal(E.state.pops.length, 0, '진열 popupText 호출 0');
  assert.equal(E.state.plays, 1, '진열 효과음 유지');
  assert.equal(E.G.fillTasks.length, 1);
  E.G.time += 0.2;
  E.api.processFill();
  assert.equal(shelf.items.length, 1, '선반 상품 1개 표시');
  assert.equal(shelf.slotPid[0], 'milk');
  assert.equal(E.G.holding.units, 9, '보유 상자 10 → 9');
  assert.equal(E.state.pops.length, 0, 'processFill 후에도 popupText 0');
});

/* ================= C. 진열 실패/가득 참 경고 유지 ================= */
test('C1. 일반 진열대 가득 참 — toast(warn) + audio.error 유지 · popupText 0 · 예약 0', () => {
  const E = makeEnv();
  const shelf = mkPlainShelf('milk', 2);
  shelf.slotPid = ['milk', 'milk']; shelf.items = [{ userData: { pid: 'milk', slotIndex: 0 } }, { userData: { pid: 'milk', slotIndex: 1 } }];
  shelf.productId = 'milk';
  E.G.holding = { productId: 'milk', units: 5 };
  E.api.fillShelf(shelf, null);
  assert.equal(E.state.pops.length, 0);
  assert.equal(E.G.fillTasks.length, 0);
  assert.equal(E.state.errs, 1);
  assert.equal(E.state.toasts.length, 1);
  assert.equal(E.state.toasts[0].cls, 'warn');
  assert.match(E.state.toasts[0].html, /가득 찼습니다/);
});

test('C2. 곤돌라 다른 상품 자리 클릭 — 거절 toast(warn) + audio.error 유지 · popupText 0', () => {
  const E = makeEnv();
  const { s } = mkGondolaShelf(['milk', 'milk', 'eggs', 'cheese']);
  s.colAt = () => 2; // eggs 자리
  E.G.holding = { productId: 'milk', units: 5 };
  E.api.fillShelf(s, { x: 0, z: 0 });
  assert.equal(E.state.pops.length, 0);
  assert.equal(E.G.fillTasks.length, 0);
  assert.equal(E.state.errs, 1);
  assert.equal(E.state.toasts.length, 1);
  assert.equal(E.state.toasts[0].cls, 'warn');
  assert.match(E.state.toasts[0].html, /자리입니다/);
});

/* ================= D. 다른 용도 popupText 유지 ================= */
test('D1. 진열 외 popupText(계산 +₩·TIME SALE·OPEN RUN 등)와 함수 정의는 유지', () => {
  assert.match(gameSrc, /function popupText\(text, cls = 'info'\)/);
  assert.match(gameSrc, /popupText\('\+' \+ unitPrice\.toLocaleString\(\), 'beep'\)/);
  const calls = gameSrc.split('\n').filter((l) => l.includes('popupText(') && !l.includes('function popupText(') && !l.trim().startsWith('//') && !l.trim().startsWith('*'));
  assert.ok(calls.length >= 7, `다른 용도 popupText 호출 유지(현재 ${calls.length}건)`);
});
