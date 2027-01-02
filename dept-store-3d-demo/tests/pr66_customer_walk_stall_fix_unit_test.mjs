/* PR #66 — 손님·직원·경비원 제자리 걷기 / LUMIÈRE 카운터 줄(q[0]) 데드락 수정 단위·회귀 검증 (2027-01-03)
   실행: node --test dept-store-3d-demo/tests/pr66_customer_walk_stall_fix_unit_test.mjs

   라이브 제보(지윤 님): LUMIÈRE 카운터 앞 줄에서 맨 앞 손님이 제자리 걷기 → 뒤 줄 전체 계산 불가(매출 0).
   원인: 걷기 포즈·줄 승격·도착 판정이 모두 `moving`(경로 남음) 플래그만 봤고, 스턱 탈출(npcRecoverStuck)이
   우회 경유지로 재경로를 걸면 moving=true 인데 실제 이동은 0 인 상태가 풀리지 않았다.

   A. actors.js — 실측 이동 속도(trackMoveSpeed) 기반 걷기/대기 전환 (손님·직원·행인·경비원 공통)
      · WALK_ANIM_MIN_SPEED === 0.15 · 정지하면 0.15m/s 미만으로 떨어짐 · 순간이동은 속도로 안 셈
      · poseHuman 은 실측 속도 < 임계값이면 walk → idle (스킨드 모델 포함)
      · Customer/Staff/Walker.update + game.js updateAmbient 가 실측 속도를 사용(예전 `this.moving ? 'walk'` 0)
   B. game.js — 스턱 자가 치유(healCustomerStall) · 줄 도착 확정(settleQueueCustomer) · advanceQueues 완화
      · 슬롯 0.5m 안 + 실측 속도 < 0.15 → 즉시 도착 확정(moving=false·슬롯 스냅) → 승격 가능
      · 슬롯 밖 스턱 → 현재 내 슬롯으로 재경로(최대 2회) → 반복 실패 시 가까우면 정착, 아니면 줄 포기·정상 퇴장
      · toRegister·browse(to) 스턱 → 목표 0.7m 안이면 즉시 도착 처리, 아니면 재경로, 실패면 다음 단계 복귀
      · 입장·퇴장 등 공통 이동 스턱 → 재경로, 반복 실패면 안전하게 다음 단계(영구 끼임 0)
   C. store.js — POS 모니터 화면을 관통하던 +x 황동 지지대를 모니터 바깥 x 로 이동
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const src = (f) => fs.readFileSync(path.join(root, 'js', f), 'utf8');
const actorsSrc = src('actors.js');
const gameSrc = src('game.js');
const storeSrc = src('store.js');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `${name} 추출 실패`);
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
const numConst = (source, name) => {
  const m = new RegExp(`const ${name} = ([\\d.]+);`).exec(source);
  assert.ok(m, `${name} 상수 없음`);
  return Number(m[1]);
};

/* ================= A. actors.js — 실측 이동 속도 ================= */
const WALK_MIN = numConst(actorsSrc, 'WALK_ANIM_MIN_SPEED');
const trackMoveSpeedSrc = (() => {
  const m = /export function trackMoveSpeed\(ud, x, z, dt\) \{[\s\S]*?\n\}/.exec(actorsSrc);
  assert.ok(m, 'trackMoveSpeed 함수 추출 실패');
  return m[0].replace('export ', '');
})();
const trackMoveSpeed = new Function(`${trackMoveSpeedSrc}\nreturn trackMoveSpeed;`)();

test('A1. WALK_ANIM_MIN_SPEED — 실측 이동 속도 임계값 0.15m/s', () => {
  assert.equal(WALK_MIN, 0.15);
});

test('A2. trackMoveSpeed — 걸으면 0.15 이상 · 제자리면 0.15 미만으로 떨어짐 · 순간이동(>0.6m)은 속도 0 처리', () => {
  const ud = {};
  const dt = 1 / 30;
  // 1.0m/s 로 걷는 손님
  let x = 0, z = 0;
  let spd = trackMoveSpeed(ud, x, z, dt);
  for (let k = 0; k < 30; k++) { x += 1.0 * dt; spd = trackMoveSpeed(ud, x, z, dt); }
  assert.ok(spd >= WALK_MIN, `걷는 중 속도 ${spd} ≥ ${WALK_MIN}`);
  // 경로는 남았는데 몸이 막혀 제자리(0.5초 정지)
  for (let k = 0; k < 15; k++) spd = trackMoveSpeed(ud, x, z, dt);
  assert.ok(spd < WALK_MIN, `제자리 0.5초 뒤 속도 ${spd} < ${WALK_MIN} (idle 전환 조건)`);
  // 순간이동(슬롯 스냅 1.2m) — 한 프레임에 큰 이동은 속도로 세지 않는다
  spd = trackMoveSpeed(ud, x + 1.2, z, dt);
  assert.ok(spd < WALK_MIN, `순간이동 직후 속도 ${spd} < ${WALK_MIN}`);
});

test('A3. poseHuman — 실측 속도가 임계값 미만이면 walk 모드를 idle 로 내려 스킨드 믹서도 걷기 0', () => {
  const poseSrc = extractFn(actorsSrc, 'poseHuman');
  const seen = [];
  const fn = new Function('ud', 't', 'mode', 'dt', 'phase', 'WALK_ANIM_MIN_SPEED', 'poseSkinned', `
    ${poseSrc}
    return poseHuman(ud, t, mode, dt, phase);
  `);
  const poseSkinned = (ud, t, mode) => { seen.push(mode); };
  // 막혀 제자리인데 mode='walk' 로 불러도 idle 로 내려간다
  fn({ skinned: true, moveSpd: 0.04 }, 0, 'walk', 1 / 30, 0, WALK_MIN, poseSkinned);
  fn({ skinned: true, moveSpd: 0.8 }, 0, 'walk', 1 / 30, 0, WALK_MIN, poseSkinned);
  fn({ skinned: true, moveSpd: 0 }, 0, 'sit', 1 / 30, 0, WALK_MIN, poseSkinned);
  assert.deepEqual(seen, ['idle', 'walk', 'sit']);
});

test('A4. 소스 계약 — 손님·직원·행인·경비원 모두 실측 속도로 걷기/대기 결정 (예전 moving ? walk 0)', () => {
  // 손님
  const custUpdate = actorsSrc.slice(actorsSrc.indexOf('export class Customer {'), actorsSrc.indexOf('export class Walker {'));
  assert.ok(custUpdate.includes('const spd = trackMoveSpeed(this.group.userData, this.pos.x, this.pos.z, dt);'), 'Customer.update 실측 속도');
  assert.ok(custUpdate.includes('const walking = !!(this.moving && spd >= WALK_ANIM_MIN_SPEED);'), 'Customer walking 조건');
  assert.ok(custUpdate.includes("poseHuman(this.group.userData, t, walking ? 'walk' : (this.state === 'sit' ? 'sit' : 'idle')"), 'Customer pose 는 walking 기준');
  assert.ok(!custUpdate.includes("poseHuman(this.group.userData, t, this.moving ? 'walk'"), '예전 this.moving ? walk 제거');
  // 직원
  const staffSrc = actorsSrc.slice(actorsSrc.indexOf('export class Staff {'));
  assert.ok(staffSrc.includes('const spd = trackMoveSpeed(this.group.userData, this.pos.x, this.pos.z, dt);'), 'Staff.update 실측 속도');
  assert.ok(staffSrc.includes('const walking = !!(this.moving && spd >= WALK_ANIM_MIN_SPEED);'), 'Staff walking 조건');
  assert.ok(staffSrc.includes("const mode = walking ? 'walk' : (this.state === 'sit' ? 'sit' : (this.state === 'work' ? 'work' : 'idle'));"), 'Staff pose 는 walking 기준');
  // 행인
  const walkerSrc = actorsSrc.slice(actorsSrc.indexOf('export class Walker {'), actorsSrc.indexOf('export class Staff {'));
  assert.ok(walkerSrc.includes('trackMoveSpeed(this.group.userData, this.pos.x, this.pos.z, dt)'), 'Walker 실측 속도');
  // 경비원(game.js updateAmbient) — 하네스 호환 typeof 가드 포함
  const amb = extractFn(gameSrc, 'updateAmbient');
  assert.ok(amb.includes('trackMoveSpeed(ud, a.group.position.x, a.group.position.z, dt)'), 'updateAmbient 실측 속도');
  assert.ok(amb.includes('WALK_ANIM_MIN_SPEED'), 'updateAmbient 임계값 사용');
  // game.js import
  assert.match(gameSrc, /import \{ Customer, Staff, Walker, makeCar, makePerson, poseHuman, trackMoveSpeed, WALK_ANIM_MIN_SPEED \} from '\.\/actors\.js';/);
});

/* ================= B. game.js — 스턱 자가 치유 ================= */
const K_STALL = numConst(gameSrc, 'STALL_HEAL_SEC');
const K_REPATH = numConst(gameSrc, 'STALL_REPATH_MAX');
const K_SETTLE = numConst(gameSrc, 'QUEUE_SETTLE_R');
const healCode = [
  `const STALL_HEAL_SEC = ${K_STALL}; const STALL_REPATH_MAX = ${K_REPATH}; const QUEUE_SETTLE_R = ${K_SETTLE}; const WALK_ANIM_MIN_SPEED = ${WALK_MIN};`,
  extractFn(gameSrc, 'queueSlotTakenByOther'),
  extractFn(gameSrc, 'settleQueueCustomer'),
  extractFn(gameSrc, 'healCustomerStall'),
  extractFn(gameSrc, 'advanceQueues'),
].join('\n');
function makeEnv(over = {}) {
  const calls = { goTo: [], leaveStore: [], failBrowse: [], planShopping: [], releaseSeat: [], goCheckout: [], bubble: [] };
  const env = {
    Math, console, Number, Array, Object,
    WALK_ANIM_MIN_SPEED: WALK_MIN,
    G: { registers: [], customers: [] },
    nav: { pointFree: () => true },
    scene: { remove() {} },
    registerCustomerOpen: () => true,
    queueSlot: (reg, i) => (reg.slots && reg.slots[i]) || null,
    leaveStore: (c) => calls.leaveStore.push(c),
    failBrowse: (c, snap) => calls.failBrowse.push(snap),
    planShopping: (c) => calls.planShopping.push(c),
    releaseCustomerSeat: (c) => calls.releaseSeat.push(c),
    goCheckout: (c) => calls.goCheckout.push(c),
    ...over,
  };
  const api = new Function('env', `with (env) {\n${healCode}\nreturn { queueSlotTakenByOther, settleQueueCustomer, healCustomerStall, advanceQueues };\n}`)(env);
  return { env, api, calls };
}
function mkCust(over = {}) {
  const c = {
    alive: true, moving: true, state: 'queue', layer: 0, _actSpeed: 0.02, _stallT: 0, _stallN: 0,
    path: [{ x: 0, z: 0, layer: 0 }], onArrive: null, pos: { x: 0, z: 0 }, group: { rotation: { y: 1.2 } },
    bubble(text) { this.bubbled = text; },
    goTo(tox, toz, l) { this.goToArgs.push([tox, toz, l]); this.path = [{ x: tox, z: toz, layer: l ?? 0 }]; this.moving = true; this.onArrive = null; return true; },
    repath() { this.repathed = (this.repathed || 0) + 1; if (this._repathFail) { this.moving = false; this.path = []; } else { this.moving = true; } },
    ...over,
  };
  c.goToArgs = [];
  c.pos = c.pos || { x: 0, z: 0 };
  if (over.pos) c.pos = over.pos;
  return c;
}
function mkReg(slots, over = {}) {
  return { active: true, customer: null, q: [], world: { queueSlots: slots }, def: { customer: { x: 0, z: 11.66 }, floor: 0, faceYaw: Math.PI }, slots, ...over };
}

test('B1. advanceQueues — q[0] 이 슬롯 0.5m 안에서 실제 이동 0(moving=true)이면 도착 확정 후 승격한다', () => {
  const { env, api, calls } = makeEnv();
  const reg = mkReg([{ x: 0, z: 12.51 }, { x: 0, z: 13.36 }]);
  const c = mkCust({ state: 'queue', moving: true, path: [{ x: 0, z: 12.51, layer: 0 }], _actSpeed: 0.02, queueWait: 9, pos: { x: 0.1, z: 12.6 } });
  reg.q = [c]; env.G.registers = [reg]; env.G.customers = [c];
  api.advanceQueues();
  assert.equal(c.state, 'toRegister', '정지한 맨 앞 손님 승격');
  assert.deepEqual(c.goToArgs, [[0, 11.66, 0]], '고객 자리로 이동 지시');
  assert.equal(c.pos.x, 0); assert.equal(c.pos.z, 12.51, '슬롯 스냅');
  assert.equal(c.group.rotation.y, Math.PI, '카운터 정면(faceYaw)');
});

test('B2. advanceQueues — 실제로 걷는 중(0.9m/s)·슬롯에서 먼 정지(2m)·이동 중(비정지)은 승격하지 않는다', () => {
  const { env, api } = makeEnv();
  // ① 실제로 걷는 중 — 건드리지 않는다
  let reg = mkReg([{ x: 0, z: 12.51 }]);
  let c = mkCust({ moving: true, _actSpeed: 0.9, queueWait: 9, pos: { x: 0.1, z: 12.6 } });
  reg.q = [c]; env.G.registers = [reg]; env.G.customers = [c];
  api.advanceQueues();
  assert.equal(c.state, 'queue', '걷는 중 승격 0');
  assert.equal(c.moving, true);
  // ② 슬롯에서 2m 떨어진 곳에서 정지 — 승격하지 않는다(도착 확정 아님)
  reg = mkReg([{ x: 0, z: 12.51 }]);
  c = mkCust({ moving: true, _actSpeed: 0.02, queueWait: 9, pos: { x: 0, z: 14.5 } });
  reg.q = [c]; env.G.registers = [reg]; env.G.customers = [c];
  api.advanceQueues();
  assert.equal(c.state, 'queue', '먼 정지 승격 0');
  assert.equal(c.moving, true);
  // ③ 이미 계산 중(reg.customer) 이면 승격 0
  reg = mkReg([{ x: 0, z: 12.51 }], { customer: { alive: true, pos: { x: 0, z: 11.66 } } });
  c = mkCust({ moving: false, queueWait: 9, pos: { x: 0, z: 12.51 } });
  reg.q = [c]; env.G.registers = [reg]; env.G.customers = [c];
  api.advanceQueues();
  assert.equal(c.state, 'queue');
});

test('B3. settleQueueCustomer — 자리가 비고 통행 가능하면 슬롯 스냅, 다른 손님이 0.5m 안에 있으면 스냅하지 않는다', () => {
  const { env, api } = makeEnv();
  const reg = mkReg([{ x: 0, z: 12.51 }]);
  const c = mkCust({ pos: { x: 0.3, z: 12.6 } });
  env.G.customers = [c];
  api.settleQueueCustomer(c, reg, { x: 0, z: 12.51 });
  assert.deepEqual([c.pos.x, c.pos.z], [0, 12.51]);
  assert.equal(c.moving, false); assert.deepEqual(c.path, []); assert.equal(c._stallN, 0);
  // 다른 손님이 슬롯을 점유
  const c2 = mkCust({ pos: { x: 0.3, z: 12.6 } });
  const blocker = { alive: true, layer: 0, pos: { x: 0.1, z: 12.5 } };
  env.G.customers = [c2, blocker];
  api.settleQueueCustomer(c2, reg, { x: 0, z: 12.51 });
  assert.equal(c2.moving, false, '경로는 정리');
  assert.deepEqual([c2.pos.x, c2.pos.z], [0.3, 12.6], '점유된 슬롯으로는 스냅하지 않는다');
});

test('B4. healCustomerStall(queue) — 1.5초 미만 무시 · 슬롯 0.5m 안 1.5초 스턱 → 즉시 도착 확정(승격 가능)', () => {
  const { env, api } = makeEnv();
  const reg = mkReg([{ x: 0, z: 12.51 }, { x: 0, z: 13.36 }]);
  const c = mkCust({ queueWait: 5, pos: { x: 0.2, z: 12.7 }, _actSpeed: 0.02 });
  c.reg = reg; reg.q = [c]; env.G.registers = [reg]; env.G.customers = [c];
  // 1/30 초 × 40 = 1.33초 (< 1.5) → 아직 그대로
  for (let k = 0; k < 40; k++) api.healCustomerStall(c, 1 / 30);
  assert.equal(c.moving, true, '1.5초 전에는 건드리지 않는다');
  // 나머지 0.3초 → 도착 확정
  for (let k = 0; k < 12; k++) api.healCustomerStall(c, 1 / 30);
  assert.equal(c.moving, false, '스턱 1.5초 → 도착 확정(moving=false·idle)');
  assert.deepEqual(c.path, []);
  assert.equal(c.pos.x, 0); assert.equal(c.pos.z, 12.51, '슬롯 스냅');
  // 이어서 advanceQueues 가 승격한다
  api.advanceQueues();
  assert.equal(c.state, 'toRegister');
});

test('B5. healCustomerStall(queue) — 슬롯 밖 스턱 → 현재 내 슬롯으로 재경로(최대 2회), 반복 실패 뒤 1.5m 밖이면 줄 포기·정상 퇴장', () => {
  const { env, api, calls } = makeEnv();
  const reg = mkReg([{ x: 0, z: 12.51 }, { x: 0, z: 13.36 }]);
  // q[1] 로 줄 번호가 바뀌었는데 낡은 목적지로 가고 있던 손님
  const c1 = mkCust({ moving: true, queueWait: 3, pos: { x: 4, z: 12.51 }, _actSpeed: 0.02 });
  const c2 = mkCust({ moving: false, queueWait: 0, pos: { x: 0, z: 13.36 } });
  c1.reg = reg; c2.reg = reg; reg.q = [c2, c1]; env.G.registers = [reg]; env.G.customers = [c2, c1];
  const tick = (c, n = 46) => { for (let k = 0; k < n; k++) api.healCustomerStall(c, 1 / 30); };
  tick(c1);
  assert.deepEqual(c1.goToArgs.at(-1), [0, 13.36, 0], '1회차 — 지금 내 슬롯(13.36)으로 재경로');
  tick(c1);
  assert.equal(c1.goToArgs.length, 2, '2회차 — 재경로 재시도');
  assert.equal(c1.moving, true);
  tick(c1);   // 3회차 — 반복 실패, 슬롯에서 4m 떨어져 있음 → 줄 포기
  assert.equal(c1.reg, null);
  assert.deepEqual(reg.q, [c2], '대기열에서 제거');
  assert.equal(calls.leaveStore.length, 1, '정상 퇴장(leaveStore)');
  assert.equal(c1.bubbled, '줄이 길어서 다음에 올게요');
});

test('B6. healCustomerStall(toRegister) — 1.5초 스턱 → 고객 자리로 재경로, 반복 실패면 moving=false 로 기존 안전 종료 분기에 위임', () => {
  const { env, api } = makeEnv();
  const reg = mkReg([{ x: 0, z: 12.51 }]);
  const c = mkCust({ state: 'toRegister', queueWait: 0, pos: { x: 0, z: 12.3 }, _actSpeed: 0.02 });
  c.reg = reg; env.G.registers = [reg]; env.G.customers = [c];
  const tick = () => { for (let k = 0; k < 46; k++) api.healCustomerStall(c, 1 / 30); };
  tick();
  assert.deepEqual(c.goToArgs.at(-1), [0, 11.66, 0], '고객 자리로 재경로');
  assert.equal(c.moving, true);
  tick(); tick();   // 2회 더 반복 → 위임
  assert.equal(c.moving, false, '반복 실패 — !moving 분기(도착 판정·재시도·10초 포기)로 위임');
  assert.equal(c.state, 'toRegister');
});

test('B7. healCustomerStall(browse to) — 목표 0.7m 안이면 즉시 도착 처리(arrive), 밖이면 재경로, 반복 실패면 failBrowse', () => {
  const { env, api, calls } = makeEnv();
  // ① 도착 처리: 매대 목표 0.4m 앞, 스탠드 1.2m
  let arrived = 0;
  const snap1 = { phase: 'to', sx: 0, sz: 10.82, standX: 0, standZ: 10.82, layer: 0, arrive: () => { arrived++; } };
  const c1 = mkCust({ state: 'browse', pos: { x: 0.2, z: 10.5 }, _actSpeed: 0.02 }); c1._browse = snap1;
  env.G.customers = [c1];
  for (let k = 0; k < 46; k++) api.healCustomerStall(c1, 1 / 30);
  assert.equal(arrived, 1, '진열대 앞 정지 → 도착 콜백으로 구경·집기 시작');
  assert.equal(c1.moving, false);
  // ② 재경로: 목표에서 2m 떨어짐
  const snap2 = { phase: 'to', sx: -8.6, sz: 8.64, standX: -8.6, standZ: 8.64, layer: 0, arrive: () => {} };
  const c2 = mkCust({ state: 'browse', pos: { x: -5.0, z: 8.6 }, _actSpeed: 0.02 }); c2._browse = snap2;
  env.G.customers = [c2];
  for (let k = 0; k < 46; k++) api.healCustomerStall(c2, 1 / 30);
  assert.deepEqual(c2.goToArgs.at(-1), [-8.6, 8.64, 0], '매대 목표로 재경로(도착 콜백 유지)');
  assert.equal(calls.failBrowse.length, 0);
  // ③ 반복 실패 → failBrowse 로 다음 단계 복귀
  for (let k = 0; k < 140; k++) api.healCustomerStall(c2, 1 / 30);
  assert.ok(calls.failBrowse.length >= 1, '반복 스턱 → failBrowse(다음 단계 복귀)');
});

test('B8. healCustomerStall(공통) — enter 스턱 반복 → planShopping · leave 스턱 반복 → leaveStore · repath 실패 시 안전 전환', () => {
  const { env, api, calls } = makeEnv();
  // enter: repath 실패(_repathFail) → 2회차에 planShopping
  const c1 = mkCust({ state: 'enter', pos: { x: 1, z: 12 }, _actSpeed: 0.02, _repathFail: true, dest: { x: 0, z: 10 } });
  env.G.customers = [c1];
  for (let k = 0; k < 46; k++) api.healCustomerStall(c1, 1 / 30);
  assert.equal(c1.repathed, 1, '1회차 repath 시도');
  assert.equal(c1.moving, false, 'repath 실패 → moving=false');
  assert.equal(calls.planShopping.length, 1, '입장 스턱 → 쇼핑 단계로 넘김(영구 정지 0)');
  // leave: _leaving 상태 반복 스턱 → leaveStore 호출
  const c2 = mkCust({ state: 'leave', _leaving: true, pos: { x: 0, z: 15 }, _actSpeed: 0.02, _repathFail: true });
  env.G.customers = [c2];
  for (let k = 0; k < 46; k++) api.healCustomerStall(c2, 1 / 30);
  assert.equal(calls.leaveStore.length >= 1 || c2.alive === false, true, '퇴장 스턱 → 퇴장 재시도 또는 정리');
  assert.equal(c2.moving, false);
  // sit: _seatAbort 복구 호출
  let sat = 0;
  const c3 = mkCust({ state: 'sit', pos: { x: 2, z: 15 }, _actSpeed: 0.02, _repathFail: true, _seatAbort: () => { sat++; } });
  env.G.customers = [c3];
  for (let k = 0; k < 46; k++) api.healCustomerStall(c3, 1 / 30);
  assert.equal(sat, 1, '좌석 스턱 → 예약 해제·다음 단계 복구');
});

test('B9. 소스 계약 — updateCustomers 가 c.update 직후 healCustomerStall 호출 · browse snap.arrive 저장 · 상수 1.5초', () => {
  assert.equal(K_STALL, 1.5);
  assert.equal(K_SETTLE, 0.5);
  assert.ok(K_REPATH >= 2);
  const uc = extractFn(gameSrc, 'updateCustomers');
  const iUpd = uc.indexOf('c.update(dt, t);');
  const iHeal = uc.indexOf('healCustomerStall(c, dt);');
  assert.ok(iUpd >= 0 && iHeal > iUpd, 'c.update 다음 줄에서 healCustomerStall 호출(스턱 무한 대기 0)');
  assert.match(gameSrc, /const snap = \{ token, shelfId: shelf\.id, .* failed: false, arrive: null \};/);
  assert.match(gameSrc, /snap\.arrive = onArrive;\n\s*const ok = c\.goTo\(sx2, sz2, layer, onArrive\);/);
  assert.match(gameSrc, /c\._seatAbort = \(\) => \{ if \(!c\.alive \|\| c\._leaving\) return; releaseCustomerSeat\(c\); c\.state = 'walk'; afterFood\(c\); \};/);
});

/* ================= C. store.js — POS 모니터 관통 황동 지지대 ================= */
test('C1. +x 황동 지지대가 POS 모니터 화면(x 0.31~0.53) 바깥으로 이동 — −x 지지대·높이는 그대로', () => {
  const seg = storeSrc.slice(storeSrc.indexOf('const POS_X = 0.42, POS_Y = 1.20'), storeSrc.indexOf('const hangBoard ='));
  const m = /const POS_X = ([\d.]+), POS_Y = ([\d.]+), POS_W = ([\d.]+), POS_H = ([\d.]+);/.exec(seg);
  assert.ok(m, 'POS 상수');
  const [POS_X, , POS_W] = m.slice(1).map(Number);
  const CW = 0.95;                                          // layout.js module.counter.w
  const rod = /for \(const sx of \[-1, 1\]\) hangRods\.push\(addBox\(g, 0\.03, 1\.34, 0\.03, M\.brassDim, sx < 0 \? sx \* \(CW \/ 2 - 0\.022\) : POS_X - POS_W \/ 2 - 0\.11, 1\.58, -0\.20,/;
  assert.match(seg, rod, '지지대 x 식');
  const xPlus = POS_X - POS_W / 2 - 0.11;
  const xMinus = -(CW / 2 - 0.022);
  const mx1 = POS_X - POS_W / 2, mx2 = POS_X + POS_W / 2;   // 모니터 화면 x 범위 0.31~0.53
  assert.ok(xPlus < mx1 - 0.02, `+x 지지대 ${xPlus.toFixed(3)} 가 모니터(${mx1.toFixed(2)}~${mx2.toFixed(2)}) 앞을 지나지 않는다`);
  assert.ok(xMinus < mx1 - 0.5, '−x 지지대는 반대쪽 끝(모니터 무관)');
});
