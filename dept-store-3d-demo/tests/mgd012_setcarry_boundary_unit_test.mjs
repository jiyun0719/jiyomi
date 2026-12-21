/* MGD-012 FB-012-FIX-01 경계 반례(setCarry 정리 예외) 독립 Node 모의 단위 테스트
   - 실행: node tests/mgd012_setcarry_boundary_unit_test.mjs [js/game.js 경로]
   - 실제 js/game.js 소스에서 대상 함수(stockerReturnCarried·stockerAbortTask·fireStaff)를 추출해
     가짜 세계(nav/G/W/scene/Econ)에서 실행한다. (외부 파일 없이 함수 원문만 추출)
   - 검증 5종:
     ① 정상 반환            — 상자 12개가 부스 랙으로 복귀, 원장 이동 1건, 소지 0
     ② 반환 중 예외          — 부분 반영 롤백·해고 중단·직원/소지 12 보존·원장 0
     ③ 반환 후 setCarry(null) 정리 예외 — 반환(원장·실재고 12)은 유지, 소지 상태만 해제, 이중 계산 24 금지
     ④ 재시도 후 중복 0      — 실패 후 재시도/재호출에도 상자·원장 중복 0
     ⑤ 저장·복구(Save/Load) — 실제 저장 필드 규칙(staff.grade·booths.stock·stockerCarry)으로 직렬화/복원 시 12 유지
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

const FN_NAMES = ['stockerReturnCarried', 'stockerAbortTask', 'fireStaff'];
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

/* 가짜 세계 — 실제 부스 랙(addBoxToBooth)·원장(Econ.logMove)·Staff.setCarry(actors.js)와 같은 형태 */
function makeEnv(opts = {}) {
  const G = {
    time: 50, day: 1, staff: { stocker: null, cashier: null }, dayClosed: 0,
    inv: { overflow: {}, moves: [] }, boxes: [], lastStaffFire: null, stats: {},
  };
  const booth = { id: 'bo_lum', bill: 1, group: { visible: true, remove() {}, add() {} }, rack: { slots: [{}], boxes: [] } };
  const W = { booths: [booth], M: { walnut: {} }, interactables: [] };
  const toasts = [];
  const BY_ID = { cleanser: { id: 'cleanser', name: '수분 클렌저', qty: 12 } };
  const scene = { added: [], removed: [], add(o) { this.added.push(o); }, remove(o) { this.removed.push(o); } };
  const state = { addThrows: !!opts.addThrows, logThrows: !!opts.logThrows, setCarryThrows: !!opts.setCarryThrows, addCalls: 0, logCalls: 0 };
  const Econ = {
    overflowAdd(G2, pid, u) { G2.inv.overflow[pid] = (G2.inv.overflow[pid] || 0) + u; },
    logMove(G2, mv) {
      state.logCalls++;
      if (state.logThrows && mv && mv.from === 'stocker') throw new Error('logMove boom');
      G2.inv.moves.push(mv);
    },
  };
  const env = {
    G, W, BY_ID, scene, Econ, THREE: {}, Math, Object, console, STOCKER_RETRY_CD: 2.5,
    ensureInv() { if (!G.inv) G.inv = { overflow: {}, moves: [] }; return G.inv; },
    toast(html, cls) { toasts.push({ html, cls }); },
    updateHUD() {}, markSave() {},
    nav: { pointFree: () => true }, surfaceY: () => 0,
    addBoxToBooth(b, pid, units) {
      state.addCalls++;
      if (state.addThrows) throw new Error('addBoxToBooth boom');
      const box = { group: { tag: 'boxGroup' }, mesh: { tag: 'boxMesh' }, productId: pid, units, booth: b, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
      b.rack.boxes.push(box); G.boxes.push(box); W.interactables.push(box.mesh);
      return box;
    },
    returnUnits(pid, units, reason) { env.Econ.overflowAdd(G, pid, units); return { ok: false, overflow: true, moved: units }; },
    boothTakeUnits(boothId, pid, units) { const b = W.booths.find((x) => x.id === boothId); if (b) b.rack.boxes = b.rack.boxes.filter((x) => x.productId !== pid || (x.units -= units) > 0); return units; },
    boothForProduct: () => booth, stockerShelfUsable: () => false,
  };
  const api = harness(env);
  function mkStaff() {
    const s = {
      grade: 1, boxPid: 'cleanser', units: 12, boxFromBooth: 'bo_lum', boxBoothId: 'bo_lum', targetShelf: null,
      carry: null, group: { tag: 'staffGroup', userData: { carryPose: false } }, state: 'toShelf', path: [], moving: false,
      pos: { x: 0, z: 0 }, layer: 0, scene,
      setCarry(o) {   // actors.js Staff.setCarry 와 동일 구현
        if (o === null && state.setCarryThrows) throw new Error('carry cleanup failed');
        if (this.carry) { this.scene.remove(this.carry); this.carry = null; }
        this.carry = o;
        if (this.group && this.group.userData) this.group.userData.carryPose = !!o;
        if (o) this.scene.add(o);
      },
    };
    s.carry = { tag: 'carryMesh' };                      // 이미 상자를 들고 있는 시각 모델
    s.group.userData.carryPose = true;
    scene.add(s.carry);
    G.staff.stocker = s;
    return s;
  }
  const invTotal = () => (G.staff.stocker && G.staff.stocker.units > 0 ? G.staff.stocker.units : 0)
    + booth.rack.boxes.reduce((n, b) => n + b.units, 0) + G.boxes.filter((b) => !b.booth).reduce((n, b) => n + b.units, 0)
    + Object.values(G.inv.overflow).reduce((n, v) => n + v, 0);
  const stockerMoves = () => G.inv.moves.filter((m) => m && m.from === 'stocker');
  return { env, api, G, W, booth, scene, toasts, state, mkStaff, invTotal, stockerMoves };
}

/* 실제 saveGame()/applySave() 규칙을 그대로 반영한 최소 직렬화/복원
   - saveGame: staff.stocker = G.staff.stocker ? grade : 0, booths[].stock = rack.boxes.map(pid,units),
     stockerCarry = (stocker && boxPid && units > 0) ? {productId, units} : null, floorBoxes = !booth boxes
   - applySave: 마지막 부스 상자 복원 + 저장된 stockerCarry 가 있으면 바닥 상자로 추가 */
function saveLoadRoundTrip(env) {
  const { G, W } = env;
  const d = {
    staff: { stocker: G.staff.stocker ? G.staff.stocker.grade : 0 },
    booths: W.booths.map((b) => ({ id: b.id, stock: b.rack.boxes.map((x) => ({ pid: x.productId, units: x.units })) })),
    floorBoxes: G.boxes.filter((b) => !b.booth).map((b) => ({ productId: b.productId, units: b.units })),
    overflow: { ...G.inv.overflow },
    moves: G.inv.moves.map((m) => ({ ...m })),
    stockerCarry: (G.staff.stocker && G.staff.stocker.boxPid && G.staff.stocker.units > 0)
      ? { productId: G.staff.stocker.boxPid, units: G.staff.stocker.units } : null,
  };
  // 복원 후 상태 합산 (applySave 와 같은 순서: 부스 상자 복원 → stockerCarry → 바닥 상자)
  let restoredBooth = 0, restoredFloor = 0;
  for (const rec of d.booths) restoredBooth += rec.stock.reduce((n, x) => n + x.units, 0);
  if (d.stockerCarry && d.stockerCarry.productId && d.stockerCarry.units > 0) restoredFloor += d.stockerCarry.units;   // spawnFloorBox
  for (const fb of d.floorBoxes) restoredFloor += fb.units;
  const restoredOverflow = Object.values(d.overflow).reduce((n, v) => n + v, 0);
  const restoredTotal = restoredBooth + restoredFloor + restoredOverflow;
  return { saved: d, restoredBooth, restoredFloor, restoredOverflow, restoredTotal };
}

if (have.fireStaff && have.stockerReturnCarried) {
  /* ===== ① 정상 반환 ===== */
  {
    const E = makeEnv();
    const s = E.mkStaff();
    const before = E.invTotal();               // 12 (stocker)
    const ok = E.api.fireStaff('stocker');
    const mv = E.stockerMoves();
    check('TC-C1_normal_return_fires_returns_12_to_booth_once',
      ok === true && E.G.staff.stocker === null && E.booth.rack.boxes.length === 1 && E.booth.rack.boxes[0].units === 12
        && before === 12 && E.invTotal() === 12 && mv.length === 1 && mv[0].qty === 12 && mv[0].to === 'booth:bo_lum'
        && mv[0].reason === 'stocker_fire' && s.boxPid === null && s.units === 0 && s.carry === null
        && s.group.userData.carryPose === false && E.scene.removed.includes(s.group) === true,
      { ok, staff: E.G.staff.stocker, rack: E.booth.rack.boxes.map((b) => b.units), before, after: E.invTotal(), moves: mv,
        boxPid: s.boxPid, units: s.units, carry: s.carry, staffRemoved: E.scene.removed.includes(s.group) });
  }

  /* ===== ② 반환 중 예외 ===== */
  {
    const E = makeEnv({ addThrows: true });
    const s = E.mkStaff();
    const before = E.invTotal();
    let ok, err = null;
    try { ok = E.api.fireStaff('stocker'); } catch (e) { err = String(e); }
    const last = E.toasts[E.toasts.length - 1] || { html: '' };
    check('TC-C2a_exception_during_return_aborts_fire_rolls_back_and_preserves_12',
      ok === false && err === null && E.G.staff.stocker === s && s.boxPid === 'cleanser' && s.units === 12 && !!s.carry
        && E.booth.rack.boxes.length === 0 && E.G.boxes.length === 0 && E.W.interactables.length === 0
        && before === 12 && E.invTotal() === 12 && E.stockerMoves().length === 0
        && E.G.lastStaffFire && E.G.lastStaffFire.ok === false && String(E.G.lastStaffFire.detail).includes('addBoxToBooth')
        && String(last.html).includes('해고를 중단') && last.cls === 'warn',
      { ok, err, staffKept: E.G.staff.stocker === s, boxPid: s.boxPid, units: s.units, carry: !!s.carry,
        rack: E.booth.rack.boxes.length, gboxes: E.G.boxes.length, inter: E.W.interactables.length,
        before, after: E.invTotal(), moves: E.stockerMoves().length, lastFire: E.G.lastStaffFire, toast: last.html });
  }
  {
    // addBoxToBooth 성공 뒤 logMove 예외 — 부분 반영 롤백, 원장 기록 0
    const E = makeEnv({ logThrows: true });
    const s = E.mkStaff();
    const before = E.invTotal();
    let ok, err = null;
    try { ok = E.api.fireStaff('stocker'); } catch (e) { err = String(e); }
    check('TC-C2b_exception_on_move_log_rolls_back_partial_box_and_keeps_12',
      ok === false && err === null && E.G.staff.stocker === s && s.boxPid === 'cleanser' && s.units === 12 && !!s.carry
        && E.booth.rack.boxes.length === 0 && E.G.boxes.length === 0 && E.W.interactables.length === 0
        && before === 12 && E.invTotal() === 12 && E.stockerMoves().length === 0
        && E.G.lastStaffFire && E.G.lastStaffFire.ok === false && String(E.G.lastStaffFire.detail).includes('logMove boom'),
      { ok, err, staffKept: E.G.staff.stocker === s, units: s.units, carry: !!s.carry, rack: E.booth.rack.boxes.length,
        gboxes: E.G.boxes.length, inter: E.W.interactables.length, before, after: E.invTotal(),
        moves: E.stockerMoves().length, lastFire: E.G.lastStaffFire });
  }

  /* ===== ③ 반환 후 setCarry(null) 정리 예외 ===== */
  {
    const E = makeEnv({ setCarryThrows: true });
    const s = E.mkStaff();
    const carryMesh = s.carry;
    const before = E.invTotal();                // 12 (stocker)
    let ok, err = null;
    try { ok = E.api.fireStaff('stocker'); } catch (e) { err = String(e); }
    const mv = E.stockerMoves();
    const last = E.toasts[E.toasts.length - 1] || { html: '' };
    check('TC-C3a_setcarry_null_exception_after_return_keeps_single_12_and_fires',
      ok === true && err === null && E.G.staff.stocker === null
        && E.booth.rack.boxes.length === 1 && E.booth.rack.boxes[0].units === 12
        && before === 12 && E.invTotal() === 12 && mv.length === 1 && mv[0].qty === 12 && mv[0].to === 'booth:bo_lum'
        && s.boxPid === null && s.units === 0 && s.carry === null && s.group.userData.carryPose === false
        && E.scene.removed.includes(carryMesh) && E.scene.removed.includes(s.group)
        && E.G.lastStaffFire && E.G.lastStaffFire.ok === true && E.G.lastStaffFire.detail === null
        && E.G.lastStaffFire.carryVisualOk === false
        && String(last.html).includes('오늘 마감 정산부터'),
      { ok, err, staff: E.G.staff.stocker, rack: E.booth.rack.boxes.map((b) => b.units), before, after: E.invTotal(),
        moves: mv, boxPid: s.boxPid, units: s.units, carry: s.carry, carryRemoved: E.scene.removed.includes(carryMesh),
        lastFire: E.G.lastStaffFire, toast: last.html });
  }
  {
    // 직접 호출(해고 아님) — 직원은 남지만 소지 상태 0·부스 12·원장 1건
    const E = makeEnv({ setCarryThrows: true });
    const s = E.mkStaff();
    let ret, err = null;
    try { ret = E.api.stockerReturnCarried(s, 'stocker_full'); } catch (e) { err = String(e); }
    const mv = E.stockerMoves();
    check('TC-C3b_direct_return_setcarry_exception_returns_true_and_clears_hold',
      ret === true && err === null && E.G.staff.stocker === s && s.boxPid === null && s.units === 0 && s.carry === null
        && s.group.userData.carryPose === false && s._carryCleanupFailed === true
        && E.booth.rack.boxes.length === 1 && E.booth.rack.boxes[0].units === 12 && E.invTotal() === 12
        && mv.length === 1 && mv[0].reason === 'stocker_full',
      { ret, err, staffKept: E.G.staff.stocker === s, boxPid: s.boxPid, units: s.units, carry: s.carry,
        flag: s._carryCleanupFailed, rack: E.booth.rack.boxes.map((b) => b.units), total: E.invTotal(), moves: mv });
  }
  /* ===== ④ 재시도 후 중복 0 ===== */
  {
    const E = makeEnv({ addThrows: true });
    const s = E.mkStaff();
    const first = E.api.fireStaff('stocker');       // ② 실패
    const afterFail = { total: E.invTotal(), rack: E.booth.rack.boxes.length, moves: E.stockerMoves().length, staffKept: E.G.staff.stocker === s };
    E.state.addThrows = false;                      // 원인 해소 후 재시도
    const second = E.api.fireStaff('stocker');
    const afterRetry = { total: E.invTotal(), rack: E.booth.rack.boxes.map((b) => b.units), moves: E.stockerMoves().length, staff: E.G.staff.stocker };
    const third = E.api.fireStaff('stocker');       // 해고 후 다시 호출 — 아무 일도 없어야 함
    check('TC-C4a_retry_after_exception_succeeds_once_no_duplicate',
      first === false && afterFail.total === 12 && afterFail.rack === 0 && afterFail.moves === 0 && afterFail.staffKept
        && second === true && afterRetry.total === 12 && afterRetry.rack.length === 1 && afterRetry.rack[0] === 12
        && afterRetry.moves === 1 && afterRetry.staff === null
        && third === false && E.invTotal() === 12 && E.booth.rack.boxes.length === 1 && E.stockerMoves().length === 1
        && E.G.lastStaffFire && E.G.lastStaffFire.detail === 'no_staff',
      { first, afterFail, second, afterRetry, third, total: E.invTotal(), rack: E.booth.rack.boxes.length,
        moves: E.stockerMoves().length, lastFire: E.G.lastStaffFire });
  }
  {
    // setCarry 예외로 한 번 반환된 뒤 재호출(중복 반환 시도) — 상자·원장 중복 0
    const E = makeEnv({ setCarryThrows: true });
    const s = E.mkStaff();
    let r1, r2, e1 = null, e2 = null;
    try { r1 = E.api.stockerReturnCarried(s, 'stocker_fire'); } catch (e) { e1 = String(e); }   // ③ 성공 처리
    try { r2 = E.api.stockerReturnCarried(s, 'stocker_fire'); } catch (e) { e2 = String(e); }   // 재시도 호출
    check('TC-C4b_repeat_return_after_setcarry_exception_no_duplicate',
      e1 === null && e2 === null && r1 === true && r2 === false && E.booth.rack.boxes.length === 1 && E.booth.rack.boxes[0].units === 12
        && E.invTotal() === 12 && E.stockerMoves().length === 1 && s.units === 0 && s.boxPid === null,
      { r1, r2, e1, e2, rack: E.booth.rack.boxes.map((b) => b.units), total: E.invTotal(), moves: E.stockerMoves().length, units: s.units, boxPid: s.boxPid });
  }

  /* ===== ⑤ 저장·복구(Save/Load) ===== */
  {
    const E = makeEnv({ setCarryThrows: true });
    const s = E.mkStaff();
    let ok, e1 = null;
    try { ok = E.api.fireStaff('stocker'); } catch (e) { e1 = String(e); }          // ③ 정리 예외 상황
    const rt = saveLoadRoundTrip(E.env);
    check('TC-C5_save_load_after_cleanup_exception_preserves_single_12',
      e1 === null && ok === true && rt.saved.stockerCarry === null && rt.saved.staff.stocker === 0
        && rt.saved.booths[0].stock.length === 1 && rt.saved.booths[0].stock[0].units === 12
        && rt.restoredBooth === 12 && rt.restoredFloor === 0 && rt.restoredOverflow === 0 && rt.restoredTotal === 12
        && rt.saved.moves.filter((m) => m && m.from === 'stocker').length === 1,
      { ok, e1, saved: rt.saved, restored: { booth: rt.restoredBooth, floor: rt.restoredFloor, overflow: rt.restoredOverflow, total: rt.restoredTotal } });
  }
  {
    // 직접 반환(직원 유지) 후 저장 — stockerCarry null·부스 12 → 복구 후 12
    const E = makeEnv({ setCarryThrows: true });
    const s = E.mkStaff();
    let ret, e1 = null;
    try { ret = E.api.stockerReturnCarried(s, 'stocker_full'); } catch (e) { e1 = String(e); }
    const rt = saveLoadRoundTrip(E.env);
    check('TC-C5b_save_load_after_direct_return_keeps_staff_and_single_12',
      e1 === null && ret === true && rt.saved.stockerCarry === null && rt.saved.staff.stocker === 1
        && rt.restoredBooth === 12 && rt.restoredFloor === 0 && rt.restoredTotal === 12,
      { ret, e1, stockerCarry: rt.saved.stockerCarry, staffGrade: rt.saved.staff.stocker, booth: rt.restoredBooth, floor: rt.restoredFloor, total: rt.restoredTotal });
  }
} else {
  check('TC-C_extract_functions', false, { have });
}

console.log('SUMMARY ' + JSON.stringify({ src: srcPath, pass: results.pass, fail: results.fail, total: results.pass + results.fail }));
process.exit(results.fail ? 1 : 0);
