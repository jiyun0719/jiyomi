/* MGD-012 FB-012-FIX-01 독립 Node 모의 단위 테스트
   - 실행: node tests/mgd012_queue_fire_unit_test.mjs [js/game.js 경로]
   - 실제 js/game.js 소스에서 대상 함수(queueSlot·queueExtraSlots·queueHasSpace·layoutQueue·joinQueue·
     stockerReturnCarried·stockerAbortTask·fireStaff)를 추출해 가짜 세계(nav/G/W/scene/Econ)에서 실행한다.
   - 검증: ① 추가 슬롯 부족 시 queueSlot 중복 배정(clamp) 금지(null 반환·퇴장/다른 계산대)
           ② 추가칸 0일 때 3·4번째, 정상일 때 4·5번째 손님 위치 비중복
           ③ fireStaff 재고 반환 예외/실패 시 해고 중단·직원/소지 상자 보존·오류 메시지·부분 반영 롤백 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const srcPath = process.argv[2] || path.join(here, '..', 'js', 'game.js');
const src = fs.readFileSync(srcPath, 'utf8');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  let i = source.indexOf('{', idx), depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}

const FN_NAMES = ['queueSlot', 'queueExtraSlots', 'queueHasSpace', 'layoutQueue', 'joinQueue', 'stockerReturnCarried', 'stockerAbortTask', 'fireStaff'];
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

const base3 = () => [{ x: 0, z: 0 }, { x: 0, z: 0.85 }, { x: 0, z: 1.7 }];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function makeQueueEnv(opts = {}) {
  const G = { time: 100, phase: 'play', registers: [], customers: [], __qaQueueExtraCap: opts.cap ?? null };
  const nav = { version: 1, pointFree: opts.pointFree || (() => true) };
  const left = [], bubbles = [];
  function leaveStore(c) { left.push(c); c._leaving = true; c.state = 'leave'; }
  function mkReg(id, floor = 0) {
    const reg = { def: { id, floor }, active: true, world: { queueSlots: base3(), queueExtra: null }, q: [], customer: null };
    G.registers.push(reg);
    return reg;
  }
  function mkCustomer(tag) {
    const c = { tag, alive: true, _leaving: false, state: 'browse', layer: opts.layer ?? 0, moving: false, reg: null, lastPathAt: -1e9, pos: { x: 9, z: 9 } };
    c.pos.set = (x, y, z) => { c.pos.x = x; c.pos.z = z; };
    c.goTo = (x, z) => { c.pos.set(x, 0, z); c.moving = false; return true; };
    c.bubble = (t) => bubbles.push({ tag, t });
    G.customers.push(c);
    return c;
  }
  const env = { G, nav, leaveStore, left, bubbles, mkReg, mkCustomer, Math, Object, console };
  const api = harness(env);
  return { env, api, G, nav, left, bubbles, mkReg, mkCustomer };
}

function flushLayout(api, reg, G) {
  for (let k = 0; k < 4; k++) { G.time += 2; api.layoutQueue(reg); }
}

function pairMinDist(points) {
  let m = Infinity;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) m = Math.min(m, dist(points[i], points[j]));
  return m;
}

/* ================= 1. queueSlot·joinQueue·layoutQueue ================= */
if (have.queueSlot && have.queueExtraSlots && have.joinQueue && have.layoutQueue) {
  // TC-Q1: 정상 공간(추가 슬롯 10칸) — 4·5번째 슬롯 비중복, 13번째(용량 초과) null
  {
    const { api, G, mkReg, mkCustomer } = makeQueueEnv();
    const reg = mkReg('c_test');
    const slots = [];
    for (let i = 0; i < 5; i++) slots.push(api.queueSlot(reg, i));
    const allOk = slots.every((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z));
    const uniq = new Set(slots.map((s) => `${s.x.toFixed(2)},${s.z.toFixed(2)}`)).size;
    const min4_5 = Math.min(...[[3, 4], [3, 0], [3, 1], [3, 2], [4, 0], [4, 1], [4, 2]].map(([a, b]) => dist(slots[a], slots[b])));
    check('TC-Q1a_normal_4th_5th_slots_distinct', allOk && uniq === 5 && min4_5 >= 0.62, { slots, min_dist: +min4_5.toFixed(2) });
    const beyond = api.queueSlot(reg, 13);   // 기본 3 + 추가 10 = 13칸 → 13(14번째)은 null
    check('TC-Q1b_beyond_capacity_returns_null_not_clamp', beyond === null, { slot13: beyond });

    const cs = [0, 1, 2, 3, 4].map((i) => mkCustomer('c' + i));
    for (const c of cs) api.joinQueue(c, reg);
    flushLayout(api, reg, G);
    const pos = reg.q.map((c) => ({ x: c.pos.x, z: c.pos.z }));
    const md = pairMinDist(pos);
    const dup45 = reg.q.length === 5 && dist(reg.q[3].pos, reg.q[4].pos) >= 0.62 && dist(reg.q[3].pos, reg.q[2].pos) >= 0.62 && dist(reg.q[4].pos, reg.q[2].pos) >= 0.62;
    check('TC-Q1c_5_customers_placed_non_overlapping', reg.q.length === 5 && md >= 0.62 && dup45, { q: reg.q.length, pos, min_dist: +md.toFixed(2) });
  }

  // TC-Q2: 추가칸 0 — 3·4번째 중복 배정 금지(4번째는 슬롯 없음 → 대기 불가 퇴장), 3명 위치 비중복
  {
    const { api, G, mkReg, mkCustomer, left, bubbles } = makeQueueEnv({ cap: 0 });
    const reg = mkReg('c_test');
    const s0 = api.queueSlot(reg, 0), s1 = api.queueSlot(reg, 1), s2 = api.queueSlot(reg, 2), s3 = api.queueSlot(reg, 3), s4 = api.queueSlot(reg, 4);
    check('TC-Q2a_zero_extra_3rd_4th_not_duplicate',
      s3 === null && s4 === null && s2 !== null && !(s3 && dist(s3, s2) < 0.62),
      { s2, s3, s4, clamped_to_last: !!(s3 && s2 && dist(s3, s2) < 1e-9) });
    const cs = [0, 1, 2, 3, 4].map((i) => mkCustomer('c' + i));
    for (const c of cs) api.joinQueue(c, reg);
    flushLayout(api, reg, G);
    const pos = reg.q.map((c) => ({ x: c.pos.x, z: c.pos.z }));
    const md = pairMinDist(pos);
    check('TC-Q2b_zero_extra_queue_capped_and_leave_gracefully',
      reg.q.length === 3 && cs.slice(3).every((c) => !reg.q.includes(c)) && left.length === 2 && bubbles.length === 2 && md >= 0.62,
      { q: reg.q.length, left: left.map((c) => c.tag), bubbles: bubbles.map((b) => b.t), pos, min_dist: +md.toFixed(2) });
  }

  // TC-Q3: 추가칸 1 — 4번째는 추가 슬롯, 5번째는 null·퇴장
  {
    const { api, G, mkReg, mkCustomer, left } = makeQueueEnv({ cap: 1 });
    const reg = mkReg('c_test');
    const ex = api.queueExtraSlots(reg);
    const s3 = api.queueSlot(reg, 3), s4 = api.queueSlot(reg, 4);
    check('TC-Q3a_one_extra_4th_ok_5th_null', ex.length === 1 && !!s3 && s4 === null && dist(s3, { x: 0, z: 1.7 }) >= 0.62, { ex, s3, s4 });
    const cs = [0, 1, 2, 3, 4].map((i) => mkCustomer('c' + i));
    for (const c of cs) api.joinQueue(c, reg);
    flushLayout(api, reg, G);
    const pos = reg.q.map((c) => ({ x: c.pos.x, z: c.pos.z }));
    check('TC-Q3b_one_extra_4_in_5_leaves', reg.q.length === 4 && left.length === 1 && left[0] === cs[4] && pairMinDist(pos) >= 0.62, { q: reg.q.length, left: left.map((c) => c.tag), pos });
  }

  // TC-Q4: 다중 계산대 — 한 계산대가 꽉 차면 같은 층 다른 계산대로, 둘 다 차면 퇴장
  {
    const { api, G, mkReg, mkCustomer, left } = makeQueueEnv({ cap: 0 });
    const A = mkReg('c_A'), B = mkReg('c_B');
    for (let i = 0; i < 3; i++) api.joinQueue(mkCustomer('a' + i), A);
    const extraCust = mkCustomer('d');
    api.joinQueue(extraCust, A);
    const movedToB = B.q.length === 1 && B.q[0] === extraCust && A.q.length === 3 && left.length === 0;
    for (let i = 0; i < 2; i++) api.joinQueue(mkCustomer('b' + i), B);   // B도 3명으로 채움
    const last = mkCustomer('e');
    api.joinQueue(last, A);
    check('TC-Q4_multi_register_falls_back_then_leaves',
      movedToB && B.q.length === 3 && A.q.length === 3 && left.length === 1 && left[0] === last,
      { A: A.q.length, B: B.q.length, movedToB, left: left.map((c) => c.tag) });
  }

  // TC-Q5: 장애물 — 줄 연장선이 막히면 옆줄로 피하고, 전부 막히면 중복 없이 null
  {
    const straightBlocked = (rf, x, z) => !(Math.abs(x) < 0.2 && z > 2.0);   // 정면 연장선만 막음(pointFree=true=자유)
    const e1 = makeQueueEnv({ pointFree: straightBlocked });
    const reg1 = e1.mkReg('c_obs');
    const s3 = e1.api.queueSlot(reg1, 3), s4 = e1.api.queueSlot(reg1, 4), s2 = e1.api.queueSlot(reg1, 2);
    const okObs = e1.api.queueExtraSlots(reg1).length > 0 && !!s3 && !!s4 && dist(s3, s4) >= 0.62 && dist(s3, s2) >= 0.62 && straightBlocked(0, s3.x, s3.z) && straightBlocked(0, s4.x, s4.z);
    check('TC-Q5a_obstacle_line_blocked_uses_side_slots', okObs, { s2, s3, s4, extra: e1.api.queueExtraSlots(reg1).slice(0, 3) });

    const allBlocked = (rf, x, z) => !(z > 1.9);   // 슬롯 연장 후보 전부 막음(pointFree=true=자유)
    const e2 = makeQueueEnv({ pointFree: allBlocked });
    const reg2 = e2.mkReg('c_obs2');
    const t3 = e2.api.queueSlot(reg2, 3);
    const c4 = e2.mkCustomer('c4');
    for (let i = 0; i < 3; i++) e2.api.joinQueue(e2.mkCustomer('c' + i), reg2);
    e2.api.joinQueue(c4, reg2);
    check('TC-Q5b_all_blocked_no_duplicate', e2.api.queueExtraSlots(reg2).length === 0 && t3 === null && reg2.q.length === 3 && e2.left.length === 1 && e2.left[0] === c4,
      { extra: e2.api.queueExtraSlots(reg2).length, t3, q: reg2.q.length, left: e2.left.map((c) => c.tag) });
  }
} else {
  check('TC-Q_extract_queue_functions', false, { have });
}

/* ================= 2. fireStaff 재고 반환 실패/예외 ================= */
if (have.fireStaff && have.stockerReturnCarried) {
  function makeFireEnv(opts = {}) {
    const G = {
      time: 50, day: 1, staff: { stocker: null, cashier: null }, dayClosed: 0,
      inv: { overflow: {}, moves: [] }, boxes: [], lastStaffFire: null, stats: {},
    };
    const booth = { id: 'bo_lum', group: { visible: true, remove() {}, add() {} }, rack: { slots: [{}], boxes: [] } };
    const W = { booths: [booth], M: { walnut: {} }, interactables: [] };
    const toasts = [];
    const BY_ID = { cleanser: { id: 'cleanser', name: '수분 클렌저', qty: 12 } };
    const scene = { add() {}, remove() {} };
    let failLog = false;
    const Econ = {
      overflowAdd(G2, pid, u) { G2.inv.overflow[pid] = (G2.inv.overflow[pid] || 0) + u; },
      logMove(G2, mv) { if (failLog && mv && mv.from === 'stocker') throw new Error('logMove boom'); G2.inv.moves.push(mv); },
    };
    const env = {
      G, W, BY_ID, scene, Econ, THREE: {}, Math, Object, console, STOCKER_RETRY_CD: 2.5,
      ensureInv() { if (!G.inv) G.inv = { overflow: {}, moves: [] }; return G.inv; },
      toast(html, cls) { toasts.push({ html, cls }); },
      updateHUD() {}, markSave() {},
      nav: { pointFree: () => true }, surfaceY: () => 0,
      addBoxToBooth(b, pid, units) {
        if (opts.addThrows) throw new Error('addBoxToBooth boom');
        const box = { group: {}, mesh: {}, productId: pid, units, booth: b, slot: 0, label: 'x', stand: { x: 0, z: 0 } };
        b.rack.boxes.push(box); G.boxes.push(box); W.interactables.push(box.mesh);
        if (opts.addThenFail) failLog = true;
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
        carry: { tag: 'carryMesh' }, group: { tag: 'staffGroup' }, state: 'toShelf', path: [], moving: false,
        setCarry(o) { if (this.carry) this.carry = null; this.carry = o; },
      };
      G.staff.stocker = s;
      return s;
    }
    const invTotal = () => (G.staff.stocker && G.staff.stocker.units > 0 ? G.staff.stocker.units : 0)
      + booth.rack.boxes.reduce((n, b) => n + b.units, 0) + G.boxes.filter((b) => !b.booth).reduce((n, b) => n + b.units, 0)
      + Object.values(G.inv.overflow).reduce((n, v) => n + v, 0);
    return { env, api, G, W, booth, toasts, mkStaff, invTotal };
  }

  // TC-F1: addBoxToBooth 예외 — 해고 중단, 직원·소지 상자·캐리 모델 보존, 오류 토스트/결과, 재고 유실 0
  {
    const { api, G, toasts, mkStaff, invTotal, W, booth } = makeFireEnv({ addThrows: true });
    const s = mkStaff();
    const before = invTotal();   // 12 (stocker)
    let ok, err = null;
    try { ok = api.fireStaff('stocker'); } catch (e) { err = String(e); }
    const after = invTotal();
    const last = toasts[toasts.length - 1] || { html: '' };
    check('TC-F1a_exception_aborts_fire_and_preserves_staff_box',
      ok === false && err === null && G.staff.stocker === s && s.boxPid === 'cleanser' && s.units === 12 && !!s.carry && before === 12 && after === 12
        && booth.rack.boxes.length === 0 && G.boxes.length === 0 && W.interactables.length === 0,
      { ok, err, staffKept: G.staff.stocker === s, boxPid: s.boxPid, units: s.units, carry: !!s.carry, before, after, rack: booth.rack.boxes.length, gboxes: G.boxes.length });
    check('TC-F1b_exception_error_message_shown_and_recorded',
      String(last.html).includes('해고를 중단') && String(last.html).includes('보존') && last.cls === 'warn' && G.lastStaffFire && G.lastStaffFire.ok === false && String(G.lastStaffFire.detail).includes('addBoxToBooth'),
      { toast: last.html, lastStaffFire: G.lastStaffFire });
  }

  // TC-F2: addBoxToBooth 성공 후 logMove 예외 — 부분 반영 롤백(부스 상자 제거)·직원 보존·재고 12 유지
  {
    const { api, G, mkStaff, invTotal, W, booth } = makeFireEnv({ addThenFail: true });
    const s = mkStaff();
    const before = invTotal();
    let ok, err = null;
    try { ok = api.fireStaff('stocker'); } catch (e) { err = String(e); }
    const after = invTotal();
    check('TC-F2_partial_add_rolled_back_staff_preserved',
      ok === false && err === null && G.staff.stocker === s && s.boxPid === 'cleanser' && s.units === 12 && !!s.carry
        && booth.rack.boxes.length === 0 && G.boxes.length === 0 && W.interactables.length === 0 && before === after && after === 12,
      { ok, err, before, after, rack: booth.rack.boxes.length, gboxes: G.boxes.length, inter: W.interactables.length, staffUnits: s.units, carry: !!s.carry });
  }

  // TC-F3: 정상 반환 — 해고 완료, 부스 창고 12개 복귀, 메시지 '오늘 마감 정산부터'
  {
    const { api, G, toasts, mkStaff, invTotal, booth } = makeFireEnv();
    const s = mkStaff();
    const ok = api.fireStaff('stocker');
    const last = toasts[toasts.length - 1] || { html: '' };
    check('TC-F3a_success_returns_box_and_fires',
      ok === true && G.staff.stocker === null && s.carry === null && booth.rack.boxes.length === 1 && booth.rack.boxes[0].units === 12 && invTotal() === 12,
      { ok, staff: G.staff.stocker, rack: booth.rack.boxes.map((b) => b.units), inv: invTotal() });
    check('TC-F3b_fire_toast_matches_same_day_closing_wage', String(last.html).includes('오늘 마감 정산부터'), { toast: last.html });
  }

  // TC-F4: stockerAbortTask 반환 실패 — 예외가 아니라 상자 보존·idle 재시도 상태로 정리
  if (have.stockerAbortTask) {
    const { api, G, mkStaff } = makeFireEnv({ addThrows: true });
    const s = mkStaff();
    let err = null;
    try { api.stockerAbortTask(s, true, 'stocker_full'); } catch (e) { err = String(e); }
    check('TC-F4_abort_return_failure_keeps_carry_and_sets_retry',
      err === null && s.boxPid === 'cleanser' && s.units === 12 && !!s.carry && s.state === 'idle' && s.retryT > 0 && s.retrySoft === false,
      { err, boxPid: s.boxPid, units: s.units, carry: !!s.carry, state: s.state, retryT: s.retryT, retrySoft: s.retrySoft });
  }
} else {
  check('TC-F_extract_fire_functions', false, { have });
}

console.log('SUMMARY ' + JSON.stringify({ src: srcPath, pass: results.pass, fail: results.fail, total: results.pass + results.fail }));
process.exit(results.fail ? 1 : 0);
