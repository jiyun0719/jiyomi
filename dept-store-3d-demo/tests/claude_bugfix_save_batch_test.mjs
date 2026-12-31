/* 클로드 CTO 검증 Bugfix Batch 회귀 테스트 — 2027-01-01 (기준 origin/main 528512a)
   실행: node --test dept-store-3d-demo/tests/claude_bugfix_save_batch_test.mjs
   A. P2 B1 소파 착석: 도착 시 좌석 좌표 스냅·_seated=true·2.6초 뒤 원위치·빈 좌석만 배정(seat.by)
      + unstickCustomer·주차 밀어내기 제외 + leaveStore 에서 _seated=false
   B. P3 저녁 1F 로비 조명: setLightOn 이 W.interiorK 를 곱한다 (20시 3.2 → 3.776 · 2F 10 → 11.8 · 낮 3.2)
   C. P3 저사양 그림자: SHADOW_LOWSPEC 256 / SHADOW_FULL 512
   D. P3 자동 결제 재시도: 같은 손님 실패 시 0.6초부터 2배(최대 30초) · 60초 6회 · 손님 변경·성공 시 초기화
   E. 신규 P2 2F 세이브 유실 4종: 매대 ID 변경 7개 · 칸 축소 3개 · 부스 삭제 12개 · 미등록 상품 ID 예외 0
      (모두 Econ.overflowAdd 보관·유실 0 · B1 곤돌라 전용 복원 유지) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const EconReal = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `game.js function ${name} 추출 실패`);
  let i = source.indexOf('(', idx), pd = 0;
  for (; i < source.length; i++) {
    if (source[i] === '(') pd++;
    else if (source[i] === ')') { pd--; if (pd === 0) break; }
  }
  let j = source.indexOf('{', i), depth = 0;
  for (; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}

/* =========================================================================
   A. P2 B1 소파 착석
   ========================================================================= */
const planHarnessSrc = `${extractFn(gameSrc, 'releaseCustomerSeat')}\n${extractFn(gameSrc, 'planShopping')}\n${extractFn(gameSrc, 'unstickCustomer')}`;
const planHarness = new Function('env', `with (env) {\n${planHarnessSrc}\nreturn { planShopping, releaseCustomerSeat, unstickCustomer };\n}`);

function makePlanEnv(opts = {}) {
  const timers = [];
  let now = 0;
  const events = { afterFood: [], shopRounds: [], bubbles: [], audioPop: 0, goTo: [], leave: [], browse: 0, planOpenRun: [] };
  const seats = opts.seats || [
    { x: -0.55, z: -6.506, yaw: 0 },
    { x: 0.55, z: -6.506, yaw: 0 },
    { x: -0.38, z: -9.506, yaw: Math.PI },
    { x: 0.38, z: -9.506, yaw: Math.PI },
  ];
  const table = opts.table || { x: 0, z: -5, floor: -1, seats };
  const W = { tables: opts.tables || [table] };
  const G = { phase: 'play', zones: { food: true } };
  const standPoint = opts.standPoint || { x: 1.35, z: -5.7 };   // 소파 밖 '걸어서 도착하는' 빈 자리
  const nav = {
    pointFree: opts.pointFree || ((layer, x, z) => Math.hypot(x - standPoint.x, z - standPoint.z) < 0.08),
    insideCollider: opts.insideCollider || ((layer, x, z) => {
      for (const s of seats) if (Math.hypot(x - s.x, z - s.z) < 0.45) return 'sofa-booth';
      return null;
    }),
    nearestFree: opts.nearestFree || (() => ({ i: 0, j: 0 })),
    cx: () => standPoint.x, cz: () => standPoint.z,
  };
  const audio = { pop() { events.audioPop++; } };
  function later(sec, fn) { const t = { at: now + sec, fn, done: false }; timers.push(t); return timers.length; }
  const M = Object.create(Math);
  M.random = opts.random || (() => 0.1);
  function advance(sec, onFrame) {
    const target = now + sec, dt = 1 / 30;
    while (now < target - 1e-9) {
      now = Math.min(target, now + dt);
      for (let guard = 0; guard < 1000; guard++) {
        const due = timers.filter((t) => !t.done && t.at <= now + 1e-9).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.done = true; due.fn();
      }
      if (onFrame) onFrame(now);
    }
  }
  function makeCustomer(tag, layer = -1) {
    const pos = { x: opts.startX ?? 1.35, y: 0, z: opts.startZ ?? -5.2, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    const c = {
      tag, alive: true, _leaving: false, layer, state: 'browse', moving: false, ate: false, basket: [], vip: false, openRunner: false,
      pos, group: { position: pos, rotation: { y: 0 } },
      bubble(text, sec) { events.bubbles.push({ tag, text, sec }); },
      goTo(x, z, l, cb) {
        events.goTo.push({ tag, x, z, layer: l });
        if (opts.failGoTo && opts.failGoTo(tag, x, z, l)) { c.moving = false; c.onArrive = null; return false; }
        // 실제 nav.findPath 처럼 막힌 목표(소파 콜라이더 안)는 가장 가까운 빈 칸(원위치)에서 도착한다
        const arrive = nav.pointFree(l, x, z, 0.29) ? { x, z } : { x: standPoint.x, z: standPoint.z };
        c.onArrive = cb;
        c.moving = true;
        later(0.5, () => {
          pos.set(arrive.x, 0, arrive.z);
          c.layer = l; c.moving = false; c.path = [];
          const fn = c.onArrive; c.onArrive = null;
          if (fn) fn(c);
        });
        return true;
      },
    };
    return c;
  }
  const env = {
    G, W, nav, audio, later, Math: M, console,
    unlockedShelfPool: () => [{ id: 'food_shelf' }],
    pickShelfFor: () => ({ id: 'food_shelf' }),
    browse: (c, s, cb) => { events.browse++; cb(); },
    afterFood: (c) => events.afterFood.push(c.tag),
    shopRounds: (c, n) => events.shopRounds.push([c.tag, n]),
    planOpenRun: (c) => events.planOpenRun.push(c.tag),
    leaveStore: (c) => { events.leave.push(c.tag); c._leaving = true; c.state = 'leave'; },
  };
  const api = planHarness(env);
  return { api, env, events, seats, table, G, W, nav, makeCustomer, advance, now: () => now, timers };
}

test('A1. 도착 시 좌석 좌표로 이동·_seated=true·2.6초 뒤 원위치 · 착석 프레임 전부 좌석 위', () => {
  const H = makePlanEnv();
  const c = H.makeCustomer('c1');
  H.api.planShopping(c);
  assert.equal(H.events.goTo.length, 1, '좌석으로 출발');
  assert.equal(H.events.goTo[0].layer, -1);
  assert.equal(H.seats[0].by, c, '빈 좌석 예약(seat.by)');
  assert.equal(c.state, 'sit');
  H.advance(0.6);
  assert.equal(c._seated, true, '도착 후 착석 플래그');
  assert.equal(c.pos.x, H.seats[0].x, '좌석 x 로 이동');
  assert.equal(c.pos.z, H.seats[0].z, '좌석 z 로 이동');
  assert.equal(c.group.rotation.y, 0, '좌석 yaw');
  assert.equal(c.state, 'sit');
  assert.equal(H.events.bubbles.at(-1).text, '오, 여기 맛있네');
  assert.equal(H.events.audioPop, 1);
  // 2.6초 동안 30fps 프레임마다 unstickCustomer 를 돌려도 좌석 위를 벗어나지 않는다(sofa 콜라이더 안이지만 _seated 제외)
  let seatedFrames = 0, onSeatFrames = 0;
  H.advance(2.45, () => {
    if (!c._seated) return;
    H.api.unstickCustomer(c);
    seatedFrames++;
    if (Math.hypot(c.pos.x - H.seats[0].x, c.pos.z - H.seats[0].z) < 1e-9) onSeatFrames++;
  });
  assert.ok(seatedFrames >= 70, '착석 구간 프레임 수: ' + seatedFrames);
  assert.equal(onSeatFrames, seatedFrames, `좌석 위 프레임 ${onSeatFrames}/${seatedFrames}`);
  assert.equal(H.seats[0].by, c, '앉아 있는 동안 좌석 예약 유지');
  // 2.6초 타이머 발동 → 원위치 복귀 + 예약 해제 + 다음 단계
  H.advance(0.2);
  assert.equal(c._seated, false, '일어선 뒤 _seated=false');
  assert.equal(c.pos.x, 1.35, '원위치 x 복귀');
  assert.equal(c.pos.z, -5.7, '원위치 z 복귀');
  assert.equal(H.seats[0].by, null, '일어선 뒤 좌석 예약 해제');
  assert.equal(c._seat, null);
  assert.equal(c.state, 'walk');
  assert.deepEqual(H.events.afterFood, ['c1'], 'afterFood 로 복귀');
  assert.equal(H.nav.pointFree(-1, c.pos.x, c.pos.z, 0.29), true, '일어난 자리는 빈 자리(끼임 0)');
});

test('A2. 빈 좌석만 배정(seat.by) — 예약된 좌석 제외, 만석이면 착석 없이 afterFood', () => {
  const H = makePlanEnv();
  const c1 = H.makeCustomer('c1'), c2 = H.makeCustomer('c2'), c3 = H.makeCustomer('c3');
  H.api.planShopping(c1);
  H.api.planShopping(c2);
  assert.equal(H.events.goTo.length, 2);
  const s1 = c1._seat, s2 = c2._seat;
  assert.ok(s1 && s2, '두 손님 좌석 예약');
  assert.notEqual(s1, s2, '겹침 0 — 같은 좌석을 두 번 배정하지 않는다');
  assert.equal(s1.by, c1); assert.equal(s2.by, c2);
  // 남은 좌석 2개도 채운 뒤 다섯 번째는 빈 좌석이 없어 즉시 afterFood
  H.api.planShopping(c3);
  const c4 = H.makeCustomer('c4'), c5 = H.makeCustomer('c5');
  H.api.planShopping(c4); H.api.planShopping(c5);
  const allSeats = H.seats.map((s) => s.by);
  assert.equal(new Set(allSeats).size, 4, '4좌석 = 서로 다른 4명');
  assert.equal(H.events.goTo.length, 4, '만석 뒤 추가 출발 0');
  assert.deepEqual(H.events.afterFood, ['c5'], '빈 좌석이 없으면 착석 없이 afterFood');
  assert.equal(c5.state, 'browse', 'c5 는 착석 상태로 바뀌지 않는다');
  // 죽은 손님이 잡고 있던 좌석은 다시 빈 좌석으로 본다
  c1.alive = false;
  const c6 = H.makeCustomer('c6');
  H.api.planShopping(c6);
  assert.equal(c6._seat, s1, '죽은 손님의 예약 좌석은 재사용 가능');
});

test('A3. 착석 경로 실패 시 예약 해제·_seated 아님 · 바로 afterFood', () => {
  const H = makePlanEnv({ failGoTo: () => true });
  const c = H.makeCustomer('cfail');
  H.api.planShopping(c);
  assert.equal(H.events.goTo.length, 1);
  assert.equal(H.seats[0].by, null, '경로 실패 시 좌석 예약 해제');
  assert.equal(c._seat, null);
  assert.ok(!c._seated, '앉은 척하지 않는다(_seated=false)');
  assert.equal(c.state, 'walk');
  assert.deepEqual(H.events.afterFood, ['cfail']);
});

test('A4. _seated 손님은 unstickCustomer 제외 · 주차 밀어내기 제외 · leaveStore 에서 _seated=false', () => {
  const H = makePlanEnv();
  // unstickCustomer: 소파 콜라이더 안(insideCollider='sofa-booth') 이어도 _seated 면 그대로, 아니면 꺼낸다
  const c = H.makeCustomer('cs');
  c.pos.x = H.seats[0].x; c.pos.z = H.seats[0].z;
  c._seated = true;
  assert.equal(H.api.unstickCustomer(c), false, '_seated 는 unstickCustomer 제외');
  assert.equal(c.pos.x, H.seats[0].x); assert.equal(c.pos.z, H.seats[0].z);
  c._seated = false;
  assert.equal(H.api.unstickCustomer(c), true, '_seated 가 아니면 기존대로 꺼낸다');
  // source: 주차 밀어내기(parkCar) 에서 _seated 제외
  assert.match(gameSrc, /for \(const c of G\.customers\) \{\n    if \(c\._seated\) continue;   \/\/ P2: 소파에 앉아 있는 손님은 주차 밀어내기에서 제외/);

  // leaveStore 실제 원문을 최소 하네스에서 실행 — 착석 중 퇴장 시 _seated=false·예약 해제·원위치 복귀·정상 퇴장
  const leaveFn = extractFn(gameSrc, 'leaveStore');
  assert.match(leaveFn, /if \(c\._seated\) \{\n    c\._seated = false;/, 'leaveStore 에서 _seated=false');
  const calls = { endBrowse: 0, returnBasket: 0, remove: 0, firstGoToPos: null };
  const seat = { x: -0.55, z: -6.506, yaw: 0, by: c };
  c._seat = seat; c._seated = true; c._stand = { x: 1.35, z: -5.7 };
  c.pos.set(seat.x, 0, seat.z);
  c.layer = -1; c.lane = 1; c.car = null; c.trouble = false; c.done = false; c.basket = [];
  c.onArrive = null; c.path = []; c.moving = false;
  c.group.userData = { bag: { visible: false } };
  c.escapeToFreeNode = () => false;
  c.goTo = (x, z, layer, cb) => {
    if (calls.firstGoToPos === null) calls.firstGoToPos = { x: c.pos.x, z: c.pos.z };
    c.pos.set(x, 0, z); c.layer = layer ?? c.layer; c.moving = false;
    if (cb) cb();
    return true;
  };
  const G = { customers: [c], transport: { elevator: false } };
  const env = {
    G, Math, console,
    addReview() {}, endBrowse() { calls.endBrowse++; },
    returnBasket() { calls.returnBasket++; },
    curbSpot: () => ({ x: 0.2, z: 21.3 }),
    scene: { remove() { calls.remove++; } },
  };
  const leaveStore = new Function('env', `with (env) {\n${leaveFn}\nreturn leaveStore;\n}`)(env);
  leaveStore(c);
  assert.equal(c._seated, false, '착석 중 퇴장 → _seated=false');
  assert.equal(seat.by, null, '좌석 예약 해제');
  assert.equal(c._seat, null);
  assert.deepEqual(calls.firstGoToPos, { x: 1.35, z: -5.7 }, '퇴장 경로를 잡기 전 원위치(빈 자리)로 복귀');
  assert.equal(c._leaving, true);
  assert.equal(c.alive, false, '착석 중 퇴장 정상 완료');
  assert.equal(G.customers.includes(c), false);
});

/* =========================================================================
   B. P3 저녁 1F 로비 조명 (store.js setLightOn × W.interiorK)
   ========================================================================= */
test('B1. setLightOn — 밤 interiorK 1.18 이면 3.2→3.776 · 2F 10→11.8 · 낮(1) 3.2 · 끄면 0', () => {
  assert.match(storeSrc, /l\.intensity = on \? mx \* \(W\.interiorK \|\| 1\) : 0;/);
  assert.equal(/l\.intensity = on \? mx : 0;/.test(storeSrc), false, '옛 곱셈 없는 수식 잔존 0');
  const m = storeSrc.match(/const setLightOn = \(l, on, mx\) => \{[\s\S]*?\n  \};/);
  assert.ok(m, 'setLightOn 추출 실패');
  const W = {};
  const setLightOn = new Function('W', `${m[0]}; return setLightOn;`)(W);
  const mk = () => ({ userData: {}, visible: false, intensity: 0 });
  const lobby = mk();
  W.interiorK = 1.18;   // 20시 이후 applySkyTime 보정
  setLightOn(lobby, true, 3.2);
  assert.ok(Math.abs(lobby.intensity - 3.776) < 1e-9, `20시 1F 로비 = ${lobby.intensity}`);
  assert.equal(lobby.userData.max, 3.2, '기준값(max)은 3.2 유지(2배 곱 누적 방지)');
  assert.equal(lobby.visible, true);
  setLightOn(lobby, false, 3.2);
  assert.equal(lobby.intensity, 0);
  assert.equal(lobby.visible, false);
  setLightOn(lobby, true, 3.2);
  assert.ok(Math.abs(lobby.intensity - 3.776) < 1e-9, 'B1 왕복 후 재점등도 3.776 유지');
  const f2 = mk();
  setLightOn(f2, true, 10);
  assert.ok(Math.abs(f2.intensity - 11.8) < 1e-9, `20시 2F 조명 = ${f2.intensity}`);
  const day = mk();
  W.interiorK = 1;      // 낮 12시
  setLightOn(day, true, 3.2);
  assert.ok(Math.abs(day.intensity - 3.2) < 1e-9, `낮 12시 로비 = ${day.intensity}`);
  W.interiorK = undefined;
  setLightOn(day, true, 3.2);
  assert.ok(Math.abs(day.intensity - 3.2) < 1e-9, 'interiorK 미설정 시 기본 1');
});

/* =========================================================================
   C. P3 저사양 그림자
   ========================================================================= */
test('C1. SHADOW_LOWSPEC 256 / SHADOW_FULL 512 — 저사양 ON 256, OFF 512 복귀', () => {
  const m = gameSrc.match(/const SHADOW_FULL = (\d+), SHADOW_LOWSPEC = (\d+);/);
  assert.ok(m, 'SHADOW 상수 추출 실패');
  const SHADOW_FULL = Number(m[1]), SHADOW_LOWSPEC = Number(m[2]);
  assert.equal(SHADOW_FULL, 512);
  assert.equal(SHADOW_LOWSPEC, 256);
  assert.match(gameSrc, /const size = lowSpec \? SHADOW_LOWSPEC : SHADOW_FULL;/);
  let lowSpec = true;  const sizeLow = lowSpec ? SHADOW_LOWSPEC : SHADOW_FULL;
  lowSpec = false;     const sizeFull = lowSpec ? SHADOW_LOWSPEC : SHADOW_FULL;
  assert.equal(sizeLow, 256, '저사양 ON');
  assert.equal(sizeFull, 512, '저사양 OFF 복귀');
  assert.equal(/SHADOW_LOWSPEC = 512/.test(gameSrc), false, '옛 512 잔존 0');
});

/* =========================================================================
   D. P3 자동 결제 재시도 백오프
   ========================================================================= */
const updateRegistersFn = extractFn(gameSrc, 'updateRegisters');
function makeAutoPayEnv() {
  const attempts = [];
  let now = 0;
  let payImpl = null;
  const G = { registers: [] };
  const env = {
    G, Math, console,
    BOOTH_STAFF: [{ speed: 0.6 }, { speed: 0.45 }, { speed: 0.3 }],
    scanItem() {},
    payRegister(reg, method, byStaff) {
      attempts.push({ t: +now.toFixed(3), method, byStaff });
      if (payImpl) payImpl(reg, attempts.length);
    },
  };
  const updateRegisters = new Function('env', `with (env) {\n${updateRegistersFn}\nreturn updateRegisters;\n}`)(env);
  function makeReg(cust = { id: 'c1', alive: true, wantsGift: false }) {
    const reg = {
      active: true, customer: cust, autoMode: 'cashier', staff: { grade: 1 }, autoT: 0, items: [{ pid: 'milk', scanned: true }],
      q: [], wrap: false, payRetryCust: null, payFailN: 0, payRetryWait: 0.6,
    };
    G.registers.push(reg);
    return reg;
  }
  function run(seconds, dt = 0.01) {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) { now = +(now + dt).toFixed(6); updateRegisters(dt); }
  }
  return { env, G, attempts, makeReg, run, setPayImpl: (f) => { payImpl = f; }, now: () => now };
}

test('D1. 계속 실패 60초 → 100회가 아니라 6회 (0.6 · 1.8 · 4.2 · 9.0 · 18.6 · 37.8초) · 첫 시도 0.6초 유지', () => {
  const H = makeAutoPayEnv();
  H.makeReg();
  H.run(60);
  const ts = H.attempts.map((a) => a.t);
  assert.equal(ts.length, 6, '60초 실패 시도 횟수 = ' + ts.length + ' (' + ts.join(', ') + ')');
  assert.ok(Math.abs(ts[0] - 0.6) <= 0.02, '첫 시도 0.6초: ' + ts[0]);
  const gaps = ts.slice(1).map((t, i) => +(t - ts[i]).toFixed(3));
  const expected = [1.2, 2.4, 4.8, 9.6, 19.2];
  expected.forEach((e, i) => assert.ok(Math.abs(gaps[i] - e) <= 0.02, `간격 ${i + 1} = ${gaps[i]} (기대 ${e})`));
  assert.equal(H.attempts.every((a) => a.method === 'card' && a.byStaff === true), true, '자동 카드 결제 유지');
});

test('D2. 재시도 간격 최대 30초 상한 — 130초 동안 실패해도 간격 30초를 넘지 않는다', () => {
  const H = makeAutoPayEnv();
  H.makeReg();
  H.run(130);
  const ts = H.attempts.map((a) => a.t);
  assert.equal(ts.length, 9, '130초 시도: ' + ts.join(', '));
  const gaps = ts.slice(1).map((t, i) => +(t - ts[i]).toFixed(3));
  assert.ok(gaps.every((g) => g <= 30.02), '최대 간격 ≤ 30초: ' + gaps.join(', '));
  assert.ok(Math.abs(gaps.at(-1) - 30) <= 0.02, '상한 30초 간격: ' + gaps.at(-1));
});

test('D3. 손님 변경 시 재시도 간격 초기화 — 새 손님은 다시 0.6초 뒤 첫 시도', () => {
  const H = makeAutoPayEnv();
  const reg = H.makeReg({ id: 'c1', alive: true, wantsGift: false });
  H.run(10);
  assert.equal(H.attempts.length, 4, '10초까지 실패 4회');
  reg.customer = { id: 'c2', alive: true, wantsGift: false };
  H.run(0.7);
  assert.equal(H.attempts.length, 5, '손님 변경 뒤 0.7초 안에 새 시도 1회');
  assert.ok(Math.abs((H.attempts[4].t - 10) - 0.6) <= 0.02, '새 손님 첫 시도 간격 0.6초: ' + (H.attempts[4].t - 10).toFixed(3));
});

test('D4. 결제 성공 시 초기화 — 다음 손님도 0.6초 뒤 첫 시도 (이전 실패 백오프 이어받지 않음)', () => {
  const H = makeAutoPayEnv();
  const reg = H.makeReg({ id: 'c1', alive: true, wantsGift: false });
  H.setPayImpl((r, n) => {
    if (n >= 2) { r.customer = null; r.items = []; }   // 2번째 시도(1.8초)에서 성공
  });
  H.run(5);
  assert.equal(H.attempts.length, 2, '실패 1회 → 성공 1회 뒤 추가 시도 0');
  assert.equal(reg.customer, null);
  // 새 손님 도착(스캔 완료 상품)
  reg.customer = { id: 'c2', alive: true, wantsGift: false };
  reg.items = [{ pid: 'eggs', scanned: true }];
  reg.autoMode = 'cashier';
  H.setPayImpl(() => {});   // 계속 실패
  H.run(0.7);
  assert.equal(H.attempts.length, 3, '새 손님 첫 시도 발생');
  assert.ok(Math.abs((H.attempts[2].t - 5) - 0.6) <= 0.02, '성공 뒤 초기화 → 0.6초: ' + (H.attempts[2].t - 5).toFixed(3));
  H.run(1.3);
  assert.equal(H.attempts.length, 4, '실패 1회 뒤 다음 간격은 1.2초');
  assert.ok(Math.abs((H.attempts[3].t - H.attempts[2].t) - 1.2) <= 0.02, '두 번째 간격 1.2초: ' + (H.attempts[3].t - H.attempts[2].t).toFixed(3));
});

/* =========================================================================
   E. 신규 P2 2F 세이브 유실 4종 방지 (진열·창고 복원)
   ========================================================================= */
const restoreOverflowFn = extractFn(gameSrc, '_restoreOverflowOne');
const restoreStart = gameSrc.indexOf('// 진열 재고 복원 — 구세이브 변형');
const restoreEnd = gameSrc.indexOf('  // 직원\n  if (d.staff && d.staff.stocker) createStocker', restoreStart);
assert.ok(restoreStart > 0 && restoreEnd > restoreStart, 'applySave 진열·창고 복원 구간 추출 실패');
const restoreSnippet = gameSrc.slice(restoreStart, restoreEnd);
const restoreRunner = new Function('env', 'd', `with (env) {\n${restoreOverflowFn}\n${restoreSnippet}\n}`);

function makeRestoreEnv(opts = {}) {
  const G = { boxes: [], inv: EconReal.createEconomyState(0), stats: {}, day: 1, time: 10 };
  const warnings = [];
  const placed = [];
  const W = { shelves: opts.shelves || [], booths: opts.booths || [], interactables: [] };
  const BY_ID = { milk: { id: 'milk', qty: 6, short: '우유' }, eggs: { id: 'eggs', qty: 10, short: '달걀' }, butter: { id: 'butter', qty: 4, short: '버터' } };
  const env = {
    W, G, BY_ID, console: { warn: (...a) => warnings.push(a.map((x) => (x instanceof Error ? x.message : String(x))).join(' ')) },
    Econ: EconReal,
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(0); return G.inv; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    restoreGondolaFromSave(sh, cols) { placed.push({ kind: 'gondola', id: sh.id, cols }); return { placed: 1, overflow: 0 }; },
    _gondolaOverflowOne(pid) { EconReal.overflowAdd(G, pid, 1); G.stats.gondolaOverflow = (G.stats.gondolaOverflow || 0) + 1; },
    addBoxToBooth(b, pid, units) {
      if (!BY_ID[pid]) throw new Error('unknown product ' + pid);
      const box = { productId: pid, units: units == null ? BY_ID[pid].qty : units, booth: b };
      b.rack.boxes.push(box); G.boxes.push(box); placed.push({ kind: 'box', id: b.id, pid, units: box.units });
      return box;
    },
  };
  return {
    run(d) { restoreRunner(env, d); },
    G, W, warnings, placed,
    overflow() { return { ...G.inv.overflow }; },
    overflowTotal() { return Object.values(G.inv.overflow).reduce((a, b) => a + b, 0); },
  };
}
function mkShelf(id, max, o = {}) {
  return {
    id, max, isGondola: !!o.isGondola, active: o.active !== false,
    slotPid: new Array(max).fill(null), items: [],
    clearItems() { this.items = []; this.slotPid.fill(null); },
    addItem(animate, pid, i) {
      if (o.throwOnSlot === i) throw new Error('boom');
      if (!this.active) return false;
      if (i == null || i < 0 || i >= this.max || this.slotPid[i] != null) return false;
      if (o.singlePid && this.items.length && this.items[0] !== pid) return false;
      this.slotPid[i] = pid; this.items.push(pid); return true;
    },
  };
}
function mkBooth(id) { return { id, rack: { boxes: [] }, group: { visible: true, remove() {} } }; }

test('E1. ① 매대 ID 변경 — bo_mode_0 진열 7개 전부 overflow 보관(유실 0·예외 0)', () => {
  const E = makeRestoreEnv({ shelves: [mkShelf('bo_mode_0', 8)] });
  const d = { shelves: [{ id: 'bo_mode_0_v2', slots: ['milk', 'milk', 'milk', 'eggs', 'eggs', 'eggs', 'butter'] }], gondola: [], booths: [] };
  assert.doesNotThrow(() => E.run(d));
  assert.equal(E.overflowTotal(), 7, '유실 0 — overflow 7개');
  assert.deepEqual(E.overflow(), { milk: 3, eggs: 3, butter: 1 });
  assert.equal(E.W.shelves[0].items.length, 0, '옛 매대는 빈 상태');
  assert.equal(E.warnings.length, 0);
});

test('E2. ② 칸 축소 — 7칸 저장 → 4칸 매대: 4개 진열 + 초과 3개 overflow(유실 0)', () => {
  const E = makeRestoreEnv({ shelves: [mkShelf('bo_mode_0', 4)] });
  const d = { shelves: [{ id: 'bo_mode_0', slots: ['milk', 'milk', 'milk', 'milk', 'eggs', 'eggs', 'butter'] }], gondola: [], booths: [] };
  assert.doesNotThrow(() => E.run(d));
  assert.equal(E.W.shelves[0].items.length, 4, '새 4칸에 4개 진열');
  assert.equal(E.overflowTotal(), 3, '초과분 3개 overflow');
  assert.deepEqual(E.overflow(), { eggs: 2, butter: 1 });
});

test('E3. ③ 부스 ID 삭제 — 창고 12개(4+8) overflow 보관 · 정상 부스 복원 유지', () => {
  const E = makeRestoreEnv({ booths: [mkBooth('bo_mode')] });
  const d = { shelves: [], gondola: [], booths: [{ id: 'bo_mode_deleted', stock: [{ pid: 'milk', units: 4 }, { pid: 'eggs', units: 8 }] }] };
  assert.doesNotThrow(() => E.run(d));
  assert.equal(E.G.boxes.length, 0, '삭제된 부스에는 상자 0');
  assert.equal(E.overflowTotal(), 12, '유실 0 — 창고 12개 overflow');
  assert.deepEqual(E.overflow(), { milk: 4, eggs: 8 });
  // 정상 부스는 기존처럼 창고 상자로 복원
  const E2 = makeRestoreEnv({ booths: [mkBooth('bo_mode')] });
  E2.run({ shelves: [], gondola: [], booths: [{ id: 'bo_mode', stock: [{ pid: 'milk', units: 4 }] }] });
  assert.equal(E2.G.boxes.length, 1);
  assert.equal(E2.G.boxes[0].units, 4);
  assert.equal(E2.overflowTotal(), 0);
});

test('E4. ④ 미등록 상품 ID — 불러오기 예외 중단 0 · 미등록분 overflow 보관 · 나머지 정상 복원', () => {
  const E = makeRestoreEnv({ shelves: [mkShelf('bo_mode_0', 4)], booths: [mkBooth('bo_mode')] });
  const d = {
    shelves: [{ id: 'bo_mode_0', slots: ['ghost_pid', 'milk', null, 'eggs'] }],
    gondola: [],
    booths: [{ id: 'bo_mode', stock: [{ pid: 'ghost_sku', units: 3 }, { pid: 'milk', units: 2 }] }],
  };
  assert.doesNotThrow(() => E.run(d), '미등록 상품 ID 로 예외 중단되지 않는다');
  assert.equal(E.overflowTotal(), 4, '미등록 shelf 1 + booth 3 = 4 overflow');
  assert.deepEqual(E.overflow(), { ghost_pid: 1, ghost_sku: 3 });
  assert.equal(E.W.shelves[0].items.length, 2, '등록 상품 2개는 정상 진열(milk·eggs)');
  assert.equal(E.G.boxes.length, 1, '등록 상품 상자 1개 정상 복원');
  assert.equal(E.G.boxes[0].productId, 'milk');
  assert.equal(E.G.boxes[0].units, 2);
  // 매대 addItem 이 예외를 던져도 불러오기 전체가 멈추지 않고 그 상품만 overflow 후 다음 칸 계속
  const E2 = makeRestoreEnv({ shelves: [mkShelf('bo_mode_0', 4, { throwOnSlot: 2 })] });
  assert.doesNotThrow(() => E2.run({ shelves: [{ id: 'bo_mode_0', slots: ['milk', 'eggs', 'butter', 'milk'] }], gondola: [], booths: [] }));
  assert.equal(E2.W.shelves[0].items.length, 3, '예외 칸 외 3개 진열');
  assert.deepEqual(E2.overflow(), { butter: 1 }, '예외 칸 상품은 overflow');
  assert.equal(E2.warnings.length, 1, '경고 1회 기록');
});

test('E5. B1 곤돌라 전용 복원 유지 — d.shelves 중복 overflow 0 · 곤돌라 없으면 전부 overflow', () => {
  // 곤돌라 매대가 있는 세이브: d.shelves 와 d.gondola 양쪽에 기록돼도 전용 복원만 1회
  const gs = mkShelf('bo_grocer_gondola', 24, { isGondola: true });
  const E = makeRestoreEnv({ shelves: [gs] });
  E.run({
    shelves: [{ id: 'bo_grocer_gondola', slots: ['milk', 'milk', 'eggs'] }],
    gondola: [{ id: 'bo_grocer_gondola', cols: [['milk', 'milk'], ['eggs']] }],
    booths: [],
  });
  assert.equal(E.placed.filter((x) => x.kind === 'gondola').length, 1, '전용 복원 1회');
  assert.equal(E.overflowTotal(), 0, 'd.shelves 쪽은 건너뛰어 중복 overflow 0');
  assert.equal(gs.items.length, 0, '곤돌라 shelf.addItem 직접 호출 0');
  // 곤돌라 매대 자체가 없는 세이브: d.gondola 기록 전부 overflow (d.shelves 로 중복 계산하지 않음)
  const E2 = makeRestoreEnv({ shelves: [mkShelf('bo_mode_0', 4)] });
  E2.run({
    shelves: [{ id: 'bo_grocer_gondola', slots: ['milk', 'milk', 'eggs'] }],
    gondola: [{ id: 'bo_grocer_gondola', cols: [['milk', 'milk'], ['eggs']] }],
    booths: [],
  });
  assert.equal(E2.overflowTotal(), 3, '곤돌라 상품 3개 overflow (중복 0)');
  assert.deepEqual(E2.overflow(), { milk: 2, eggs: 1 });
});
