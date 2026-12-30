/* MGD-012 FB-012-FIX-01 원자성 경계 반례(returnUnits / 부스 fallback / overflow fallback) 독립 Node 모의 단위 테스트
   - 실행: node tests/mgd012_returnunits_atomic_unit_test.mjs [js/game.js 경로]
   - 실제 js/game.js 소스에서 대상 함수(returnUnits·boothAddUnits·boothTakeUnits·removeBoxFromBooth·
     stockerReturnCarried·stockerAbortTask·fireStaff)를 추출해 가짜 세계(nav/G/W/scene/Econ)에서 실행한다.
   - 검증 시나리오:
     A. 정상(원래 랙 반환) — 부스 12, 원장 1건, 총량 유지, 해고 성공
     B. 원래 부스 소실·비활성 + 대체 활성 부스 동일 SKU 3개(초기 총 15) — 대체 부스 15, overflow 0, 원장 1건(중복 0)
     C. overflow fallback(활성 부스 없음/부스 없음/미등록 상품) — overflow 12, 원장 1건, 총량 유지
     D. 첫 logMove 실패 — 물리 추가 완전 롤백·허위 원장 0·직원 12 보존·해고 중단 → 재시도 성공·중복 0
     E. 둘째 logMove 실패 — 앞선 정상 원장 1건 외 허위 원장 0·롤백·재시도; fallback 경로 logMove 호출 자체가 1회임 확인
     F. 세이브·로드 — 성공/실패 상태 모두 총량 보존(초기 15 유지)·원장 1회 의미
*/
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const srcPath = process.argv[2] || path.join(here, '..', 'js', 'game.js');
const src = fs.readFileSync(srcPath, 'utf8');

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

const FN_NAMES = ['returnUnits', 'boothAddUnits', 'boothTakeUnits', 'removeBoxFromBooth', 'stockerReturnCarried', 'stockerAbortTask', 'fireStaff'];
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

/* 가짜 세계 — 실제 booth 랙(addBoxToBooth 모형)·원장(Econ.logMove)·Staff.setCarry(actors.js)와 같은 형태 */
function makeEnv(opts = {}) {
  const pid = opts.pid || 'cleanser';
  const G = {
    time: 50, day: 1, staff: { stocker: null, cashier: null }, dayClosed: 0,
    inv: { overflow: {}, moves: [] }, boxes: [], lastStaffFire: null, stats: {}, registers: [],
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
  const boOrig = mkBooth('bo_orig', opts.origVisible !== false, opts.origUnits || 0);
  const boAlt = mkBooth('bo_alt', opts.altVisible === true, opts.altUnits || 0);
  const boOther = mkBooth('bo_other', opts.otherVisible === true, 0);
  if (opts.otherVisible === true) {
    const ob = { group: { tag: 'otherBox' }, mesh: { tag: 'otherMesh' }, productId: 'handcream', units: opts.otherUnits || 0, booth: boOther, slot: 0, label: 'y', stand: { x: 0, z: 0 } };
    if (opts.otherUnits > 0) { boOther.rack.boxes.push(ob); G.boxes.push(ob); }
  }
  const W = { booths: [boOrig, boAlt, boOther], M: { walnut: {} }, interactables: [] };
  const toasts = [];
  const BY_ID = { cleanser: { id: 'cleanser', name: '수분 클렌저', qty: 12 }, handcream: { id: 'handcream', name: '핸드크림', qty: 12 } };
  const scene = { added: [], removed: [], add(o) { this.added.push(o); }, remove(o) { this.removed.push(o); } };
  const state = {
    logCalls: 0, addBoxCalls: 0, logThrowsAt: [],
    logCallsSeq: [], setCarryThrows: false,
  };
  const Econ = {
    overflowAdd(G2, p, u) { G2.inv.overflow[p] = (G2.inv.overflow[p] || 0) + u; },
    logMove(G2, mv) {
      state.logCalls++;
      state.logCallsSeq.push({ pid: mv && mv.pid, qty: mv && mv.qty, from: mv && mv.from, to: mv && mv.to, reason: mv && mv.reason });
      if (state.logThrowsAt.includes(state.logCalls)) throw new Error('logMove boom #' + state.logCalls);
      G2.inv.moves.push(mv);
    },
  };
  const boothForProduct = (p) => {
    if (typeof opts.boothForProduct === 'function') return opts.boothForProduct(p, env);
    if (p === pid) {
      if (boAlt.group.visible) return boAlt;
      if (boOrig.group.visible) return boOrig;
    }
    if (p === 'handcream' && boOther.group.visible) return boOther;
    return null;
  };
  const env = {
    G, W, BY_ID, scene, Econ, THREE: {}, Math, Object, console, STOCKER_RETRY_CD: 2.5,
    ensureInv() { if (!G.inv) G.inv = { overflow: {}, moves: [] }; return G.inv; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    toast(html, cls) { toasts.push({ html, cls }); },
    updateHUD() {}, markSave() {},
    nav: { pointFree: () => true }, surfaceY: () => 0,
    addBoxToBooth(b, p, units) {
      state.addBoxCalls++;
      const box = { group: { tag: 'boxGroup' }, mesh: { tag: 'boxMesh' }, productId: p, units: units == null ? 12 : units, booth: b, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
      b.rack.boxes.push(box); G.boxes.push(box); W.interactables.push(box.mesh);
      return box;
    },
    boothForProduct,
    stockerShelfUsable: () => false,
  };
  const api = harness(env);
  function mkStaff(o = {}) {
    const s = {
      grade: 1, boxPid: o.pid || pid, units: o.units != null ? o.units : 12,
      boxFromBooth: o.boxFromBooth !== undefined ? o.boxFromBooth : 'bo_orig',
      boxBoothId: o.boxFromBooth !== undefined ? o.boxFromBooth : 'bo_orig', targetShelf: null,
      carry: null, group: { tag: 'staffGroup', userData: { carryPose: false } }, state: 'toShelf', path: [], moving: false,
      pos: { x: 0, z: 0 }, layer: 0, scene,
      setCarry(obj) {
        if (obj === null && state.setCarryThrows) throw new Error('carry cleanup failed');
        if (this.carry) { this.scene.remove(this.carry); this.carry = null; }
        this.carry = obj;
        if (this.group && this.group.userData) this.group.userData.carryPose = !!obj;
        if (obj) this.scene.add(obj);
      },
    };
    s.carry = { tag: 'carryMesh' };
    s.group.userData.carryPose = true;
    scene.add(s.carry);
    G.staff.stocker = s;
    return s;
  }
  const invTotal = () => {
    let n = G.staff.stocker && G.staff.stocker.units > 0 ? G.staff.stocker.units : 0;
    for (const b of W.booths) if (b.group.visible) for (const x of b.rack.boxes) n += x.units;
    n += G.boxes.filter((x) => !x.booth).reduce((s2, x) => s2 + x.units, 0);
    n += Object.values(G.inv.overflow).reduce((s2, v) => s2 + v, 0);
    return n;
  };
  const stockerMoves = () => G.inv.moves.filter((m) => m && m.from === 'stocker');
  const rackUnits = (b) => b.rack.boxes.filter((x) => x.productId === pid).reduce((s2, x) => s2 + x.units, 0);
  return { env, api, G, W, boOrig, boAlt, boOther, scene, toasts, state, mkStaff, invTotal, stockerMoves, rackUnits };
}

/* 실제 saveGame()/applySave() 규칙을 그대로 반영한 최소 직렬화/복원
   - saveGame: staff.stocker = G.staff.stocker ? grade : 0, booths[].stock = rack.boxes.map(pid,units),
     stockerCarry = (stocker && boxPid && units > 0) ? {productId, units} : null, floorBoxes = !booth boxes
   - applySave: 부스 상자 복원 + 저장된 stockerCarry 가 있으면 바닥 상자로 추가 */
function saveLoadRoundTrip(env) {
  const { G, W } = env;
  const d = {
    staff: { stocker: G.staff.stocker ? G.staff.stocker.grade : 0 },
    booths: W.booths.map((b) => ({ id: b.id, visible: b.group.visible, stock: b.rack.boxes.map((x) => ({ pid: x.productId, units: x.units })) })),
    floorBoxes: G.boxes.filter((b) => !b.booth).map((b) => ({ productId: b.productId, units: b.units })),
    overflow: { ...G.inv.overflow },
    moves: G.inv.moves.map((m) => ({ ...m })),
    stockerCarry: (G.staff.stocker && G.staff.stocker.boxPid && G.staff.stocker.units > 0)
      ? { productId: G.staff.stocker.boxPid, units: G.staff.stocker.units } : null,
  };
  let restoredBooth = 0, restoredFloor = 0;
  for (const rec of d.booths) if (rec.visible) restoredBooth += rec.stock.reduce((n, x) => n + x.units, 0);
  if (d.stockerCarry && d.stockerCarry.productId && d.stockerCarry.units > 0) restoredFloor += d.stockerCarry.units;
  for (const fb of d.floorBoxes) restoredFloor += fb.units;
  const restoredOverflow = Object.values(d.overflow).reduce((n, v) => n + v, 0);
  return { saved: d, restoredBooth, restoredFloor, restoredOverflow, restoredTotal: restoredBooth + restoredFloor + restoredOverflow };
}

if (have.returnUnits && have.boothAddUnits && have.stockerReturnCarried && have.fireStaff) {
  /* ===== A. 정상(원래 랙 반환) ===== */
  {
    const E = makeEnv({ origVisible: true });
    const s = E.mkStaff();
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R1a_normal_orig_booth_fire_returns_12_once', ok === true && E.G.staff.stocker === null
      && E.rackUnits(E.boOrig) === 12 && E.boOrig.rack.boxes.length === 1 && E.invTotal() === 12 && mv.length === 1
      && mv[0].qty === 12 && mv[0].from === 'stocker' && mv[0].to === 'booth:bo_orig' && mv[0].reason === 'stocker_fire'
      && Object.keys(E.G.inv.overflow).length === 0 && s.boxPid === null && s.units === 0 && s.carry === null,
      { ok, rackOrig: E.rackUnits(E.boOrig), total: E.invTotal(), moves: mv });
  }
  {
    const E = makeEnv({ origVisible: true });
    const s = E.mkStaff();
    let ret, err = null;
    try { ret = E.api.stockerReturnCarried(s, 'stocker_full'); } catch (e) { err = String(e); }
    const mv = E.stockerMoves();
    check('TC-R1b_normal_orig_booth_direct_return_once', ret === true && err === null && E.rackUnits(E.boOrig) === 12
      && E.invTotal() === 12 && mv.length === 1 && mv[0].to === 'booth:bo_orig' && mv[0].reason === 'stocker_full' && s.units === 0,
      { ret, err, total: E.invTotal(), moves: mv });
  }

  /* ===== B. 원래 부스 소실·비활성 + 대체 활성 부스 동일 SKU 3개 (초기 총 15) ===== */
  {
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    const before = E.invTotal();                 // 15 (직원 12 + 대체 부스 3)
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R2a_alt_booth_fallback_fire_15_single_ledger', before === 15 && ok === true && E.G.staff.stocker === null
      && E.rackUnits(E.boAlt) === 15 && E.boAlt.rack.boxes.length === 1 && E.rackUnits(E.boOrig) === 0
      && Object.keys(E.G.inv.overflow).length === 0 && E.invTotal() === 15
      && mv.length === 1 && mv[0].qty === 12 && mv[0].from === 'stocker' && mv[0].to === 'booth:bo_alt' && mv[0].reason === 'stocker_fire'
      && E.G.inv.moves.length === 1 && E.G.stats.dayReturnsOverflow == null
      && s.boxPid === null && s.units === 0 && s.carry === null,
      { before, ok, rackAlt: E.rackUnits(E.boAlt), rackOrig: E.rackUnits(E.boOrig), overflow: E.G.inv.overflow, total: E.invTotal(), moves: mv, allMoves: E.G.inv.moves.length });
  }
  {
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    let ret, err = null;
    try { ret = E.api.stockerReturnCarried(s, 'stocker_full'); } catch (e) { err = String(e); }
    const mv = E.stockerMoves();
    check('TC-R2b_alt_booth_fallback_direct_return_15_single_ledger', ret === true && err === null
      && E.rackUnits(E.boAlt) === 15 && E.rackUnits(E.boOrig) === 0 && E.invTotal() === 15
      && mv.length === 1 && mv[0].from === 'stocker' && mv[0].to === 'booth:bo_alt' && mv[0].reason === 'stocker_full'
      && E.G.inv.moves.length === 1
      && E.G.staff.stocker === s && s.units === 0 && s.boxPid === null && s.carry === null,
      { ret, err, rackAlt: E.rackUnits(E.boAlt), total: E.invTotal(), moves: mv, allMoves: E.G.inv.moves, units: s.units });
  }

  /* ===== C. overflow fallback ===== */
  {
    // 원래 부스 비활성 + 대체 활성 부스 없음 + 다른 상품 활성 부스 3개(초기 총 15)
    const E = makeEnv({ origVisible: false, altVisible: false, otherVisible: true, otherUnits: 3 });
    const s = E.mkStaff();
    const before = E.invTotal();
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    const otherUnits = E.boOther.rack.boxes.reduce((n, x) => n + x.units, 0);
    check('TC-R3a_overflow_fallback_fire_keeps_15_single_ledger', before === 15 && ok === true && E.G.staff.stocker === null
      && (E.G.inv.overflow.cleanser || 0) === 12 && Object.keys(E.G.inv.overflow).length === 1
      && E.invTotal() === 15 && otherUnits === 3 && E.rackUnits(E.boOrig) === 0 && E.rackUnits(E.boAlt) === 0
      && mv.length === 1 && E.G.inv.moves.length === 1 && mv[0].qty === 12 && mv[0].from === 'stocker' && mv[0].to === 'overflow' && mv[0].reason === 'stocker_fire'
      && E.G.stats.dayReturnsOverflow === 12 && s.units === 0 && s.boxPid === null,
      { before, ok, overflow: E.G.inv.overflow, otherUnits, total: E.invTotal(), moves: mv, stats: E.G.stats });
  }
  {
    // 바닥 상자(fromBoothId=null) + 살아 있는 부스 없음 → returnUnits overflow
    const E = makeEnv({ origVisible: false, altVisible: false });
    const s = E.mkStaff({ boxFromBooth: null });
    const before = E.invTotal();
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R3b_floorbox_no_live_booth_overflow_fallback_once', before === 12 && ok === true && (E.G.inv.overflow.cleanser || 0) === 12
      && E.invTotal() === 12 && mv.length === 1 && mv[0].from === 'stocker' && mv[0].to === 'overflow' && mv[0].qty === 12,
      { before, ok, overflow: E.G.inv.overflow, total: E.invTotal(), moves: mv });
  }
  {
    // 미등록 상품(!BY_ID) → overflow 보존 (원장 1건)
    const E = makeEnv({ origVisible: false, altVisible: false });
    const s = E.mkStaff({ pid: 'mystery_item', units: 12, boxFromBooth: 'bo_orig' });
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R3c_unregistered_pid_overflow_once', ok === true && (E.G.inv.overflow.mystery_item || 0) === 12
      && mv.length === 1 && mv[0].to === 'overflow' && mv[0].from === 'stocker' && mv[0].qty === 12 && s.units === 0,
      { ok, overflow: E.G.inv.overflow, moves: mv });
  }

  /* ===== D. 첫 logMove 실패 → 완전 롤백 → 재시도 ===== */
  {
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    E.state.logThrowsAt = [1];
    const first = E.api.fireStaff('stocker');
    const afterFail = {
      first, staffKept: E.G.staff.stocker === s, units: s.units, boxPid: s.boxPid, carry: !!s.carry,
      rackAlt: E.rackUnits(E.boAlt), altBoxes: E.boAlt.rack.boxes.length, overflow: { ...E.G.inv.overflow },
      moves: E.G.inv.moves.length, total: E.invTotal(), lastFire: E.G.lastStaffFire,
      toast: (E.toasts[E.toasts.length - 1] || {}).html || '',
    };
    E.state.logThrowsAt = [];
    const second = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R4a_first_logmove_fail_rolls_back_alt_booth_then_retry_once', afterFail.first === false && afterFail.staffKept
      && afterFail.units === 12 && afterFail.boxPid === 'cleanser' && afterFail.carry === true
      && afterFail.rackAlt === 3 && afterFail.altBoxes === 1 && Object.keys(afterFail.overflow).length === 0
      && afterFail.moves === 0 && afterFail.total === 15
      && afterFail.lastFire && afterFail.lastFire.ok === false && String(afterFail.lastFire.detail).includes('logMove boom')
      && afterFail.toast.includes('해고를 중단')
      && second === true && E.G.staff.stocker === null && E.rackUnits(E.boAlt) === 15 && E.boAlt.rack.boxes.length === 1
      && E.invTotal() === 15 && mv.length === 1 && mv[0].to === 'booth:bo_alt' && mv[0].qty === 12,
      { afterFail, second, afterRetry: { rackAlt: E.rackUnits(E.boAlt), total: E.invTotal(), moves: mv } });
  }
  {
    // overflow 경로 첫 logMove 실패 → overflow 0 롤백 → 재시도 12 보존
    const E = makeEnv({ origVisible: false, altVisible: false });
    const s = E.mkStaff();
    E.state.logThrowsAt = [1];
    const first = E.api.fireStaff('stocker');
    const afterFail = { total: E.invTotal(), overflow: { ...E.G.inv.overflow }, moves: E.G.inv.moves.length, staffKept: E.G.staff.stocker === s, units: s.units, stats: { ...E.G.stats } };
    E.state.logThrowsAt = [];
    const second = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R4b_first_logmove_fail_rolls_back_overflow_then_retry_once', first === false && afterFail.staffKept && afterFail.units === 12
      && Object.keys(afterFail.overflow).length === 0 && afterFail.moves === 0 && afterFail.total === 12 && afterFail.stats.dayReturnsOverflow == null
      && second === true && (E.G.inv.overflow.cleanser || 0) === 12 && E.G.inv.moves.length === 1
      && E.G.stats.dayReturnsOverflow === 12 && mv.length === 1 && mv[0].to === 'overflow' && E.invTotal() === 12,
      { first, afterFail, second, overflowAfter: E.G.inv.overflow, movesAfter: mv, total: E.invTotal() });
  }
  {
    // 대체 부스가 비어 있는 경우(새 상자 생성) logMove 실패 → 새 상자·G.boxes·interactables 완전 제거 롤백 → 재시도 성공
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 0 });
    const s = E.mkStaff();
    E.state.logThrowsAt = [1];
    const first = E.api.fireStaff('stocker');
    const afterFail = {
      first, staffKept: E.G.staff.stocker === s, units: s.units, rackAlt: E.rackUnits(E.boAlt), altBoxes: E.boAlt.rack.boxes.length,
      gboxes: E.G.boxes.length, inter: E.W.interactables.length, sceneRemoved: E.scene.removed.length, total: E.invTotal(), moves: E.G.inv.moves.length,
    };
    E.state.logThrowsAt = [];
    const second = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R4c_first_logmove_fail_rolls_back_created_box_then_retry_once', afterFail.first === false && afterFail.staffKept && afterFail.units === 12
      && afterFail.rackAlt === 0 && afterFail.altBoxes === 0 && afterFail.gboxes === 0 && afterFail.inter === 0 && afterFail.total === 12 && afterFail.moves === 0
      && second === true && E.rackUnits(E.boAlt) === 12 && E.boAlt.rack.boxes.length === 1 && E.invTotal() === 12 && mv.length === 1 && mv[0].to === 'booth:bo_alt',
      { afterFail, second, afterRetry: { rackAlt: E.rackUnits(E.boAlt), total: E.invTotal(), moves: mv } });
  }

  /* ===== E. 둘째 logMove 실패 ===== */
  {
    // 시퀀스: ① 정상 원장 1건(원래 부스) → ② 원래 부스 비활성·대체 부스 3개 상태에서 반환 logMove 가 2번째 호출로 throw
    const E = makeEnv({ origVisible: true });
    const s1 = E.mkStaff();
    const fire1 = E.api.fireStaff('stocker');       // logMove #1 (정상)
    const stateAfter1 = { fire1, moves: E.G.inv.moves.length, rackOrig: E.rackUnits(E.boOrig), total: E.invTotal() };
    E.boOrig.group.visible = false;
    E.boAlt.group.visible = true;
    const altBox = { group: { tag: 'altInit' }, mesh: { tag: 'altInitM' }, productId: 'cleanser', units: 3, booth: E.boAlt, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
    E.boAlt.rack.boxes.push(altBox); E.G.boxes.push(altBox);
    const s2 = E.mkStaff();
    E.state.logThrowsAt = [2];                      // 다음 logMove 는 전역 2번째 호출 → throw
    const fire2 = E.api.fireStaff('stocker');
    const afterFail = {
      fire2, staffKept: E.G.staff.stocker === s2, units: s2.units, rackAlt: E.rackUnits(E.boAlt), overflow: { ...E.G.inv.overflow },
      movesAll: E.G.inv.moves.length, moves: E.G.inv.moves.map((m) => ({ qty: m.qty, from: m.from, to: m.to, reason: m.reason })),
      total: E.invTotal(), lastFire: E.G.lastStaffFire,
    };
    E.state.logThrowsAt = [];
    const fire3 = E.api.fireStaff('stocker');       // 재시도 → logMove #3 성공
    const afterRetry = { fire3, staff: E.G.staff.stocker, rackAlt: E.rackUnits(E.boAlt), total: E.invTotal(), movesAll: E.G.inv.moves.length };
    check('TC-R5a_second_logmove_fail_rolls_back_no_false_ledger_then_retry', stateAfter1.fire1 === true && stateAfter1.moves === 1 && stateAfter1.rackOrig === 12
      && afterFail.fire2 === false && afterFail.staffKept && afterFail.units === 12 && afterFail.rackAlt === 3
      && Object.keys(afterFail.overflow).length === 0 && afterFail.movesAll === 1 && afterFail.total === 15
      && afterFail.moves.length === 1 && afterFail.moves[0].to === 'booth:bo_orig' && afterFail.moves[0].reason === 'stocker_fire'
      && afterFail.lastFire && afterFail.lastFire.ok === false && String(afterFail.lastFire.detail).includes('logMove boom #2')
      && afterRetry.fire3 === true && afterRetry.staff === null && afterRetry.rackAlt === 15 && afterRetry.total === 15 && afterRetry.movesAll === 2
      && E.G.inv.moves[1].to === 'booth:bo_alt' && E.G.inv.moves[1].from === 'stocker',
      { stateAfter1, afterFail, afterRetry });
  }
  {
    // GPT 원 반례 그대로: fallback 경로에서 '두 번째 logMove 만 throw' — 수정 후 호출 자체가 1회뿐임을 확인
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    E.state.logThrowsAt = [2];                       // 2번째 logMove 가 있으면 throw
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-R5b_fallback_issues_only_one_logmove_no_second_call', ok === true && E.state.logCalls === 1
      && E.rackUnits(E.boAlt) === 15 && E.invTotal() === 15 && mv.length === 1 && mv[0].from === 'stocker' && mv[0].to === 'booth:bo_alt'
      && E.state.logCallsSeq.length === 1,
      { ok, logCalls: E.state.logCalls, seq: E.state.logCallsSeq, rackAlt: E.rackUnits(E.boAlt), total: E.invTotal(), moves: mv });
  }

  /* ===== F. 세이브·로드 ===== */
  {
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    const ok = E.api.fireStaff('stocker');
    const rt = saveLoadRoundTrip(E.env);
    check('TC-R6a_save_load_after_alt_booth_fallback_15', ok === true && rt.saved.stockerCarry === null && rt.saved.staff.stocker === 0
      && rt.restoredBooth === 15 && rt.restoredFloor === 0 && rt.restoredOverflow === 0 && rt.restoredTotal === 15
      && rt.saved.moves.filter((m) => m && m.from === 'stocker').length === 1,
      { ok, saved: rt.saved, restored: { booth: rt.restoredBooth, floor: rt.restoredFloor, overflow: rt.restoredOverflow, total: rt.restoredTotal } });
  }
  {
    // 첫 logMove 실패 직후(직원이 12 소지한 채 해고 중단) 세이브 → 로드: 부스 3 + 바닥 상자 12 = 15 유지·원장 0
    const E = makeEnv({ origVisible: false, altVisible: true, altUnits: 3 });
    const s = E.mkStaff();
    E.state.logThrowsAt = [1];
    const first = E.api.fireStaff('stocker');
    const rtFail = saveLoadRoundTrip(E.env);
    check('TC-R6b_save_load_after_failed_return_preserves_15', first === false
      && rtFail.saved.staff.stocker === 1 && rtFail.saved.stockerCarry && rtFail.saved.stockerCarry.units === 12
      && rtFail.restoredBooth === 3 && rtFail.restoredFloor === 12 && rtFail.restoredOverflow === 0 && rtFail.restoredTotal === 15
      && rtFail.saved.moves.length === 0,
      { first, saved: rtFail.saved, restored: { booth: rtFail.restoredBooth, floor: rtFail.restoredFloor, overflow: rtFail.restoredOverflow, total: rtFail.restoredTotal } });
    // 이어서 재시도 성공 후 세이브 → 로드: 부스 15·바닥 0·원장 1
    E.state.logThrowsAt = [];
    const retry = E.api.fireStaff('stocker');
    const rtOk = saveLoadRoundTrip(E.env);
    check('TC-R6c_save_load_after_retry_success_15_single_move', retry === true
      && rtOk.saved.staff.stocker === 0 && rtOk.saved.stockerCarry === null
      && rtOk.restoredBooth === 15 && rtOk.restoredFloor === 0 && rtOk.restoredOverflow === 0 && rtOk.restoredTotal === 15
      && rtOk.saved.moves.filter((m) => m && m.from === 'stocker').length === 1,
      { retry, saved: rtOk.saved, restored: { booth: rtOk.restoredBooth, floor: rtOk.restoredFloor, total: rtOk.restoredTotal } });
  }
  {
    // overflow fallback 후 세이브·로드: overflow 12 유지·원장 1
    const E = makeEnv({ origVisible: false, altVisible: false });
    const s = E.mkStaff();
    const ok = E.api.fireStaff('stocker');
    const rt = saveLoadRoundTrip(E.env);
    check('TC-R6d_save_load_after_overflow_fallback_12', ok === true && rt.saved.stockerCarry === null
      && rt.restoredBooth === 0 && rt.restoredFloor === 0 && rt.restoredOverflow === 12 && rt.restoredTotal === 12
      && rt.saved.moves.filter((m) => m && m.from === 'stocker').length === 1,
      { ok, restored: { booth: rt.restoredBooth, floor: rt.restoredFloor, overflow: rt.restoredOverflow, total: rt.restoredTotal } });
  }
} else {
  check('TC-R_extract_functions', false, { have });
}

console.log('SUMMARY ' + JSON.stringify({ src: srcPath, pass: results.pass, fail: results.fail, total: results.pass + results.fail }));
process.exit(results.fail ? 1 : 0);
