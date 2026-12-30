/* MGD-012 FB-012-FIX-01 공용 호출자 원자성 단위 테스트 — returnItemUnit / returnBasket / returnBelt / returnShopliftTaken
   - 실행: node tests/mgd012_returnunits_callers_unit_test.mjs [js/game.js 경로] [js/economy.js 경로]
   - 실제 js/game.js 원문에서 returnUnits·returnItemUnit·returnBasket·returnBelt·returnShopliftTaken·
     boothAddUnits·boothTakeUnits·removeBoxFromBooth 를 추출하고, economy.js 의 실제 nextItemUid·markReturned·
     logMove·overflowAdd·createEconomyState 를 사용한다(모의 Econ 대신 실제 구현).
   - 검증 시나리오:
     A1. GPT 반례 A 그대로: 초기 총 4(부스 3 + 미결제 장바구니 u1 1, 원 매대 없음) → 첫 logMove 실패 후 4
         (UID 미마킹·dayReturns 0·원장 0·장바구니 유지) → 재시도 4(부스 4·원장 1·UID 1·dayReturns 1)
     A2. 원 매대(활성 진열대) 경로 실패: 매대 추가 롤백·UID 미마킹 → 재시도 시 매대 1·원장 1(중복 0)
     A3. 장바구니 2개 중 둘째 logMove 실패: 성공 항목 1회만 제거·실패 항목 보존 → 실패 직후 총 5 유지 → 재시도 총 5·원장 2
     A4. 반복 실패 2회 후 성공: 매번 원상복구·총 4 유지 → 성공 시 총 4·원장 1
     B1. GPT 반례 B 그대로: 초기 총 5(부스 3 + ev.taken [p,p], 매대 비활성) → 둘째 logMove 실패 후 5
         (부스 4·원장 1·ev.taken [p] 잔존) → 재시도 5(부스 5·원장 2·ev.taken [])
     B2. 도난 반환 매대 경로 실패: 매대 추가 롤백·ev.taken 원본 보존 → 재시도 매대 2·원장 2
     B3. 미등록 상품 + 정상 상품 혼합 batch: 미등록은 overflow 보존·1회 제거, 정상은 반환
     B4. 반복 실패 2회 후 성공: 무손실·무중복
     N1. 정상 무주입 회귀: 장바구니 반환(부스/매대)·벨트 반환(중복 uid 1회)·도난 반환
*/
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const srcPath = process.argv[2] || path.join(here, '..', 'js', 'game.js');
const econPath = process.argv[3] || path.join(here, '..', 'js', 'economy.js');
const src = fs.readFileSync(srcPath, 'utf8');
const EconReal = await import(url.pathToFileURL(econPath).href);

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

const FN_NAMES = ['returnUnits', 'returnItemUnit', 'returnBasket', 'returnBelt', 'returnShopliftTaken', 'boothAddUnits', 'boothTakeUnits', 'removeBoxFromBooth'];
const fns = [];
const have = {};
for (const n of FN_NAMES) { const f = extractFn(src, n); have[n] = !!f; if (f) fns.push(f); }
const exportsExpr = FN_NAMES.filter((n) => have[n]).join(', ');
const harness = new Function('env', `with (env) {\n${fns.join('\n')}\nreturn { ${exportsExpr} };\n}`);

const results = { src: srcPath, pass: 0, fail: 0, cases: [] };
function check(name, ok, detail) {
  results.cases.push({ name, ok: !!ok, detail });
  if (ok) results.pass++; else results.fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}

/* 가짜 세계 — 실제 economy.js 로직 + 실제 booth rack/상자 모형 + store.js shelf 모형(takeItem 포함) */
function makeEnv(opts = {}) {
  const pid = opts.pid || 'perfume';
  const G = {
    day: 1, time: 12, stats: {}, boxes: [], registers: [],
    inv: EconReal.createEconomyState(0),
  };
  const mkBooth = (id, visible, initUnits) => {
    const b = {
      id, brand: 'lum', floor: 0, bill: 1,
      group: { visible, children: [], remove(o) { this.children = this.children.filter((x) => x !== o); }, add(o) { this.children.push(o); } },
      rack: { slots: [{}], boxes: [] }, shelves: [],
    };
    if (initUnits > 0) {
      const box = { group: { tag: 'initBox' }, mesh: { tag: 'initMesh' }, productId: pid, units: initUnits, booth: b, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
      b.rack.boxes.push(box); G.boxes.push(box);
    }
    return b;
  };
  const boAlt = mkBooth('bo_alt', opts.boothVisible !== false, opts.boothUnits != null ? opts.boothUnits : 3);
  const W = { booths: [boAlt], shelves: [], M: { walnut: {} }, interactables: [] };
  if (opts.shelf) {
    const max = opts.shelf.max || 4;
    const sh = {
      id: opts.shelf.id || 'sh_orig', active: true, boothId: boAlt.id, items: [], slotPid: new Array(max).fill(null), max,
      accepts(p) { return this.slotPid.includes(null); },
      free() { return this.slotPid.filter((x) => x == null).length; },
      addItem(animate, p, slotIndex = null) {
        const si = slotIndex != null ? slotIndex : this.slotPid.indexOf(null);
        if (si < 0 || this.slotPid[si] != null) return false;
        const mesh = { userData: { pid: p, slotIndex: si, addCount: ++this._addCount } };
        this.items.push(mesh); this.slotPid[si] = p; return true;
      },
      takeItem(p) {
        const idx = this.items.findIndex((m) => !p || m.userData.pid === p);
        if (idx < 0) return null;
        const m = this.items[idx];
        this.items.splice(idx, 1);
        if (!this.items.some((x) => x.userData.slotIndex === m.userData.slotIndex)) this.slotPid[m.userData.slotIndex] = null;
        return m.userData.pid;
      },
      _addCount: 0,
      group: { remove() {} },
    };
    W.shelves.push(sh);
  }
  const BY_ID = { perfume: { id: 'perfume', name: '퍼퓸', qty: 12 }, handcream: { id: 'handcream', name: '핸드크림', qty: 12 } };
  const state = { logCalls: 0, logThrowsAt: [], logSeq: [] };
  const Econ = {
    ...EconReal,
    logMove(G2, mv) {
      state.logCalls++;
      state.logSeq.push({ pid: mv && mv.pid, qty: mv && mv.qty, uid: mv && mv.uid, from: mv && mv.from, to: mv && mv.to });
      if (state.logThrowsAt.includes(state.logCalls)) throw new Error('logMove boom #' + state.logCalls);
      return EconReal.logMove(G2, mv);
    },
  };
  const boothForProduct = (p) => (p === pid && boAlt.group.visible ? boAlt : null);
  const env = {
    G, W, BY_ID, Econ, THREE: {}, Math, Object, console, STOCKER_RETRY_CD: 2.5,
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(0); return G.inv; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    addBoxToBooth(b, p, units) {
      const box = { group: { tag: 'boxGroup' }, mesh: { tag: 'boxMesh' }, productId: p, units: units == null ? 12 : units, booth: b, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
      b.rack.boxes.push(box); G.boxes.push(box); W.interactables.push(box.mesh); return box;
    },
    boothForProduct,
    toast() {}, updateHUD() {}, markSave() {}, nav: { pointFree: () => true }, surfaceY: () => 0,
  };
  const api = harness(env);
  const boothUnits = () => boAlt.rack.boxes.filter((x) => x.productId === pid).reduce((s, x) => s + x.units, 0);
  const shelfCount = () => W.shelves.reduce((s, sh) => s + sh.items.length, 0);
  const overflow = () => Object.values(G.inv.overflow).reduce((s, v) => s + v, 0);
  const ledgerFor = (p = pid) => G.inv.moves.filter((m) => m && m.pid === p);
  const returnedKeys = () => Object.keys(G.inv.returned);
  return { env, api, G, W, boAlt, state, boothUnits, shelfCount, overflow, ledgerFor, returnedKeys };
}

const mkIt = (id, uid, opts = {}) => ({ pid: id, uid, price: 1000, fromShelfId: opts.fromShelfId || null, boothId: opts.boothId || null });

if (have.returnUnits && have.returnItemUnit && have.returnBasket && have.returnShopliftTaken) {
  /* ===== A1. GPT 반례 A 그대로(원 매대 없음, 부스 3 + 장바구니 u1 = 4) ===== */
  {
    const E = makeEnv({ boothUnits: 3 });
    const c = { basket: [mkIt('perfume', 'u1')], basketValue: 1000 };
    const total = () => E.boothUnits() + c.basket.length + E.shelfCount() + E.overflow();
    const before = total();
    E.state.logThrowsAt = [1];
    let err1 = null, r1 = null;
    try { r1 = E.api.returnBasket(c, 'basket'); } catch (e) { err1 = String(e); }
    const afterFail = {
      err: err1, booth: E.boothUnits(), basket: c.basket.length, basketUid: c.basket[0] && c.basket[0].uid,
      overflow: E.overflow(), shelf: E.shelfCount(), moves: E.ledgerFor().length,
      returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, returns: E.G.stats.returns || 0, total: total(),
    };
    E.state.logThrowsAt = [];
    const r2 = E.api.returnBasket(c, 'basket');
    const mv = E.ledgerFor();
    const afterRetry = {
      r2, booth: E.boothUnits(), basket: c.basket.length, basketValue: c.basketValue, overflow: E.overflow(),
      moves: mv.length, move: mv[0], returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, returns: E.G.stats.returns || 0, total: total(),
    };
    const ok = before === 4 && afterFail.err && afterFail.err.includes('logMove boom #1') && r1 === null
      && afterFail.booth === 3 && afterFail.basket === 1 && afterFail.basketUid === 'u1' && afterFail.overflow === 0 && afterFail.shelf === 0
      && afterFail.moves === 0 && afterFail.returned.length === 0 && afterFail.dayReturns === 0 && afterFail.returns === 0 && afterFail.total === 4
      && r2 === 1 && afterRetry.booth === 4 && afterRetry.basket === 0 && afterRetry.basketValue === 0 && afterRetry.overflow === 0
      && afterRetry.moves === 1 && afterRetry.move && afterRetry.move.qty === 1 && afterRetry.move.from === 'basket' && afterRetry.move.to === 'booth:bo_alt'
      && afterRetry.returned.length === 1 && afterRetry.returned[0] === 'u1' && afterRetry.dayReturns === 1 && afterRetry.returns === 1 && afterRetry.total === 4;
    check('TC-A1_basket_u1_first_logmove_fail_4_then_retry_4_uid1_ledger1', ok, { before, afterFail, afterRetry });
  }

  /* ===== A2. 원 매대(활성 진열대) 경로 실패 → 매대 추가 롤백·UID 미마킹 ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: { id: 'sh_orig', max: 4 } });
    const c = { basket: [mkIt('perfume', 'u1', { fromShelfId: 'sh_orig' })], basketValue: 1000 };
    const total = () => E.boothUnits() + c.basket.length + E.shelfCount() + E.overflow();
    const before = total();                                   // 4 (부스3 + 장바구니1)
    E.state.logThrowsAt = [1];
    let err1 = null;
    try { E.api.returnBasket(c, 'basket'); } catch (e) { err1 = String(e); }
    const afterFail = { err: err1, booth: E.boothUnits(), shelf: E.shelfCount(), basket: c.basket.length, slotPid: E.W.shelves[0].slotPid.slice(), returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, moves: E.ledgerFor().length, total: total() };
    E.state.logThrowsAt = [];
    const r2 = E.api.returnBasket(c, 'basket');
    const mv = E.ledgerFor();
    const afterRetry = { r2, booth: E.boothUnits(), shelf: E.shelfCount(), slotPid: E.W.shelves[0].slotPid.slice(), basket: c.basket.length, returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, moves: mv.length, move: mv[0], total: total() };
    const ok = before === 4 && afterFail.err && afterFail.err.includes('logMove boom #1')
      && afterFail.booth === 3 && afterFail.shelf === 0 && afterFail.basket === 1 && afterFail.slotPid.every((x) => x == null)
      && afterFail.returned.length === 0 && afterFail.dayReturns === 0 && afterFail.moves === 0 && afterFail.total === 4
      && r2 === 1 && afterRetry.booth === 3 && afterRetry.shelf === 1 && afterRetry.slotPid[0] === 'perfume' && afterRetry.basket === 0
      && afterRetry.returned.length === 1 && afterRetry.dayReturns === 1 && afterRetry.moves === 1
      && afterRetry.move && afterRetry.move.uid === 'u1' && afterRetry.move.to === 'shelf:sh_orig' && afterRetry.total === 4;
    check('TC-A2_shelf_branch_logmove_fail_rolls_back_shelf_then_retry_once', ok, { before, afterFail, afterRetry });
  }

  /* ===== A3. 장바구니 2개 중 둘째 logMove 실패 — 성공 1개만 제거·실패/나머지 보존 ===== */
  {
    const E = makeEnv({ boothUnits: 3 });
    const c = { basket: [mkIt('perfume', 'u1'), mkIt('perfume', 'u2')], basketValue: 2000 };
    const total = () => E.boothUnits() + c.basket.length + E.shelfCount() + E.overflow();
    const before = total();                                   // 5
    E.state.logThrowsAt = [2];
    let err1 = null;
    try { E.api.returnBasket(c, 'basket'); } catch (e) { err1 = String(e); }
    const afterFail = { err: err1, booth: E.boothUnits(), basket: c.basket.map((x) => x.uid), returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, moves: E.ledgerFor().length, total: total() };
    E.state.logThrowsAt = [];
    const r2 = E.api.returnBasket(c, 'basket');
    const mv = E.ledgerFor();
    const afterRetry = { r2, booth: E.boothUnits(), basket: c.basket.length, returned: E.returnedKeys(), dayReturns: E.G.stats.dayReturns || 0, moves: mv.length, tos: mv.map((m) => m.to), total: total() };
    const ok = before === 5 && afterFail.err && afterFail.err.includes('logMove boom #2')
      && afterFail.booth === 4 && afterFail.basket.length === 1 && afterFail.basket[0] === 'u2'
      && afterFail.returned.length === 1 && afterFail.returned[0] === 'u1' && afterFail.dayReturns === 1 && afterFail.moves === 1 && afterFail.total === 5
      && r2 === 1 && afterRetry.booth === 5 && afterRetry.basket === 0 && afterRetry.returned.length === 2 && afterRetry.dayReturns === 2
      && afterRetry.moves === 2 && afterRetry.tos.every((t) => t === 'booth:bo_alt') && afterRetry.total === 5;
    check('TC-A3_basket_two_items_second_fail_keeps_total_5_then_retry_5_ledger2', ok, { before, afterFail, afterRetry });
  }

  /* ===== A4. 반복 실패 2회 후 성공 ===== */
  {
    const E = makeEnv({ boothUnits: 3 });
    const c = { basket: [mkIt('perfume', 'u1')], basketValue: 1000 };
    const total = () => E.boothUnits() + c.basket.length + E.shelfCount() + E.overflow();
    const fails = [];
    for (let i = 0; i < 2; i++) {
      E.state.logThrowsAt = [E.state.logCalls + 1];
      let err = null; try { E.api.returnBasket(c, 'basket'); } catch (e) { err = String(e); }
      fails.push({ err, total: total(), booth: E.boothUnits(), basket: c.basket.length, returned: E.returnedKeys(), moves: E.ledgerFor().length, dayReturns: E.G.stats.dayReturns || 0 });
    }
    E.state.logThrowsAt = [];
    const r = E.api.returnBasket(c, 'basket');
    const after = { r, total: total(), booth: E.boothUnits(), basket: c.basket.length, returned: E.returnedKeys(), moves: E.ledgerFor().length, dayReturns: E.G.stats.dayReturns || 0 };
    const ok = fails.every((f) => f.err && f.total === 4 && f.booth === 3 && f.basket === 1 && f.returned.length === 0 && f.moves === 0 && f.dayReturns === 0)
      && after.r === 1 && after.total === 4 && after.booth === 4 && after.basket === 0 && after.returned.length === 1 && after.moves === 1 && after.dayReturns === 1;
    check('TC-A4_repeated_fail_x2_no_loss_then_retry_success', ok, { fails, after });
  }

  /* ===== B1. GPT 반례 B 그대로(부스 3 + ev.taken [p,p], 매대 비활성, 초기 총 5) ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: null });
    const shInactive = { id: 'sh_off', active: false, accepts: () => true, addItem: () => { throw new Error('inactive shelf must not add'); }, items: [], boothId: 'bo_alt' };
    const ev = { shelf: shInactive, taken: ['perfume', 'perfume'] };
    const total = () => E.boothUnits() + ev.taken.length + E.overflow();
    const before = total();                                   // 5
    E.state.logThrowsAt = [2];
    let err1 = null, r1 = null;
    try { r1 = E.api.returnShopliftTaken(ev, 'shoplift_caught'); } catch (e) { err1 = String(e); }
    const afterFail = { err: err1, booth: E.boothUnits(), taken: ev.taken.slice(), overflow: E.overflow(), moves: E.ledgerFor().length, total: total() };
    E.state.logThrowsAt = [];
    const r2 = E.api.returnShopliftTaken(ev, 'shoplift_caught');
    const mv = E.ledgerFor();
    const afterRetry = { r2, booth: E.boothUnits(), taken: ev.taken.slice(), overflow: E.overflow(), moves: mv.length, tos: mv.map((m) => m.to), total: total() };
    const ok = before === 5 && afterFail.err && afterFail.err.includes('logMove boom #2') && r1 === null
      && afterFail.booth === 4 && afterFail.taken.length === 1 && afterFail.taken[0] === 'perfume' && afterFail.overflow === 0
      && afterFail.moves === 1 && afterFail.total === 5
      && r2 === 1 && afterRetry.booth === 5 && afterRetry.taken.length === 0 && afterRetry.overflow === 0
      && afterRetry.moves === 2 && afterRetry.tos.every((t) => t === 'booth:bo_alt') && afterRetry.total === 5;
    check('TC-B1_shoplift_taken_p_p_second_logmove_fail_5_then_retry_5_ledger2', ok, { before, afterFail, afterRetry });
  }

  /* ===== B2. 도난 반환 매대 경로 실패 — 매대 추가 롤백·ev.taken 원본 보존 ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: { id: 'sh_orig', max: 4 } });
    const ev = { shelf: E.W.shelves[0], taken: ['perfume', 'perfume'] };
    const total = () => E.boothUnits() + E.shelfCount() + ev.taken.length + E.overflow();
    const before = total();                                   // 5
    E.state.logThrowsAt = [1];
    let err1 = null;
    try { E.api.returnShopliftTaken(ev, 'shoplift_caught'); } catch (e) { err1 = String(e); }
    const afterFail = { err: err1, booth: E.boothUnits(), shelf: E.shelfCount(), slotPid: E.W.shelves[0].slotPid.slice(), taken: ev.taken.slice(), moves: E.ledgerFor().length, total: total() };
    E.state.logThrowsAt = [];
    const r2 = E.api.returnShopliftTaken(ev, 'shoplift_caught');
    const mv = E.ledgerFor();
    const afterRetry = { r2, booth: E.boothUnits(), shelf: E.shelfCount(), taken: ev.taken.slice(), moves: mv.length, tos: mv.map((m) => m.to), total: total() };
    const ok = before === 5 && afterFail.err && afterFail.err.includes('logMove boom #1')
      && afterFail.booth === 3 && afterFail.shelf === 0 && afterFail.slotPid.every((x) => x == null) && afterFail.taken.length === 2 && afterFail.moves === 0 && afterFail.total === 5
      && r2 === 2 && afterRetry.booth === 3 && afterRetry.shelf === 2 && afterRetry.taken.length === 0 && afterRetry.moves === 2
      && afterRetry.tos.every((t) => t === 'shelf:sh_orig') && afterRetry.total === 5;
    check('TC-B2_shoplift_shelf_branch_fail_rolls_back_shelf_keeps_taken_then_retry_once', ok, { before, afterFail, afterRetry });
  }

  /* ===== B3. 미등록 상품 + 정상 상품 혼합 batch ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: null });
    const ev = { shelf: { id: 'sh_off', active: false, boothId: 'bo_alt' }, taken: ['mystery_x', 'perfume'] };
    const r = E.api.returnShopliftTaken(ev, 'shoplift_caught');
    const mv = E.ledgerFor();
    const ok = r === 2 && (E.G.inv.overflow.mystery_x || 0) === 1 && E.boothUnits() === 4 && ev.taken.length === 0 && mv.length === 1 && mv[0].pid === 'perfume';
    check('TC-B3_unregistered_and_normal_mixed_batch', ok, { r, overflow: E.G.inv.overflow, booth: E.boothUnits(), taken: ev.taken, moves: mv });
  }

  /* ===== B4. 반복 실패 2회 후 성공 ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: null });
    const ev = { shelf: { id: 'sh_off', active: false, boothId: 'bo_alt' }, taken: ['perfume', 'perfume'] };
    const total = () => E.boothUnits() + ev.taken.length + E.overflow();
    const fails = [];
    E.state.logThrowsAt = [2];   // 첫 실패는 둘째 항목에서
    try { E.api.returnShopliftTaken(ev, 'shoplift_caught'); } catch (e) {}
    fails.push({ booth: E.boothUnits(), taken: ev.taken.slice(), moves: E.ledgerFor().length, total: total() });
    E.state.logThrowsAt = [E.state.logCalls + 1];   // 재시도에서도 다음 호출 1회 실패
    try { E.api.returnShopliftTaken(ev, 'shoplift_caught'); } catch (e) {}
    fails.push({ booth: E.boothUnits(), taken: ev.taken.slice(), moves: E.ledgerFor().length, total: total() });
    E.state.logThrowsAt = [];
    const r = E.api.returnShopliftTaken(ev, 'shoplift_caught');
    const after = { r, booth: E.boothUnits(), taken: ev.taken.slice(), moves: E.ledgerFor().length, total: total() };
    const ok = fails[0].booth === 4 && fails[0].taken.length === 1 && fails[0].moves === 1 && fails[0].total === 5
      && fails[1].booth === 4 && fails[1].taken.length === 1 && fails[1].moves === 1 && fails[1].total === 5
      && after.r === 1 && after.booth === 5 && after.taken.length === 0 && after.moves === 2 && after.total === 5;
    check('TC-B4_shopflift_repeated_fail_x2_then_retry_no_dup', ok, { fails, after });
  }

  /* ===== N1. 정상 무주입 회귀 ===== */
  {
    const E = makeEnv({ boothUnits: 3, shelf: { id: 'sh_orig', max: 4 } });
    const c = { basket: [mkIt('perfume', 'u1', { fromShelfId: 'sh_orig' }), mkIt('perfume', 'u2', { fromShelfId: 'sh_orig' })], basketValue: 2000 };
    const rA = E.api.returnBasket(c, 'basket');
    const m1 = E.ledgerFor().length;
    const dup = E.api.returnBasket({ basket: [mkIt('perfume', 'u1', { fromShelfId: 'sh_orig' })], basketValue: 0 }, 'basket');   // 이미 반환된 uid 재참조 → 0·원장 증가 0
    const reg = { items: [{ productId: 'perfume', uid: 'u3' }, { productId: 'perfume', uid: 'u3' }, { productId: 'perfume', uid: 'u4' }] };
    const rB = E.api.returnBelt(reg, 'belt');
    const m2 = E.ledgerFor().length;
    const boothAfterB = E.boothUnits();
    const ev = { shelf: { id: 'sh_off', active: false, boothId: 'bo_alt' }, taken: ['perfume'] };
    const rC = E.api.returnShopliftTaken(ev, 'shoplift_caught');
    const mv = E.ledgerFor();
    const ok = rA === 2 && E.shelfCount() === 2 && c.basket.length === 0 && m1 === 2 && dup === 0 && E.ledgerFor().length === 5
      && rB === 2 && m2 === 4 && boothAfterB === 5 && E.shelfCount() === 2 && rC === 1 && ev.taken.length === 0
      && E.G.stats.dayReturns === 4 && E.G.stats.returns === 4 && E.returnedKeys().sort().join(',') === 'u1,u2,u3,u4' && mv.length === 5
      && E.boothUnits() === 6 && E.overflow() === 0;
    check('TC-N1_normal_no_injection_regression_basket_shelf_belt_dup_shoplift', ok, { rA, rB, rC, dup, shelf: E.shelfCount(), booth: E.boothUnits(), moves: mv.map((m) => ({ uid: m.uid || null, to: m.to })), stats: { dayReturns: E.G.stats.dayReturns, returns: E.G.stats.returns }, returned: E.returnedKeys() });
  }
} else {
  check('TC-A_extract_functions', false, { have });
}

console.log('SUMMARY ' + JSON.stringify({ src: srcPath, pass: results.pass, fail: results.fail, total: results.pass + results.fail }));
process.exit(results.fail ? 1 : 0);
