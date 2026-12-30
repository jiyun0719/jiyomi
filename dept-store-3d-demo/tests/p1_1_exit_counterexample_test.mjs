/* P1-1 반례·회귀 테스트 — 3F/4F 결제 후 퇴장 실패 (클로드 CTO 10/10 재현 · 2026-12-30)
   실행: node --test dept-store-3d-demo/tests/p1_1_exit_counterexample_test.mjs

   원인: leaveStore() 가 c._leaving = true 로 둔 채 elevatorRide(c, 0, cb, rideFallback) 를 부르면
         elevatorRide 의 도착 콜백(arrive)과 실패 콜백(fail→onFail=rideFallback) 이
         `c._leaving` 검사에 막혀 둘 다 실행되지 않는다 → 손님이 엘리베이터 승강구 앞에서 영원히 멈춘다.

   검증(반례):
     ① 3F 결제(payRegister) → 0.9s 뒤 leaveStore → 엘리베이터 → 1F 정문 퇴장 완료(alive=false · 목록 제거)
     ② 4F 결제 → 동일 퇴장 완료 (양층 완전 퇴장)
     ③ 엘리베이터 경로 실패 시 rideFallback 으로 1F 출구 경로 복귀 후 완전 퇴장
        (경로 없음 fail / 마지막 경유지가 승강구에서 2.0m 초과 fail 두 경우)
     ④ 퇴장 중 중복 결제 0건 — 결제 원장 1건 · 현금 기록 1회 · 잔고 1회만 증가, leaveStore 중복 호출에도 1회 퇴장
     ⑤ 회귀: 1F 손님 결제 후 퇴장은 기존대로 정상 동작

   game.js 함수는 MGD-012 / CTO-V2 / CTO-P2 테스트와 같은 extractFn + with(env) 방식으로 실제 원문을 실행한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const EconReal = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);

/* ---------- game.js 함수 추출 하네스 ---------- */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  let pd = 0, i = source.indexOf('(', idx);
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

const FN_NAMES = ['endBrowse', 'elevatorRide', 'leaveStore', 'payRegister'];
const fnSrcs = FN_NAMES.map((n) => extractFn(gameSrc, n));
assert.ok(fnSrcs.every(Boolean), 'game.js P1-1 대상 함수 추출 실패: ' + FN_NAMES.join(', '));
const exitHarness = new Function('env', `with (env) {\n${fnSrcs.join('\n')}\nreturn { ${FN_NAMES.join(', ')} };\n}`);

const PAD = { x: -16.4, z: -2.5 };
const CURB = { x: 0.2, z: 21.3 };

/* ---------- 가상 시계 + 가짜 세계 하네스 ---------- */
function makeExitEnv(opts = {}) {
  let now = 0, seq = 0, timers = [];
  const calls = { toast: [], popup: [], audio: [], addReview: 0, returnBasket: [], sceneRemove: 0, goTo: [], recordCash: 0, claimTx: 0 };
  function later(delay, fn) {
    const id = ++seq;
    timers.push({ id, at: now + delay, fn, cancelled: false });
    return id;
  }
  function cancelLater(id) {
    const t = timers.find((x) => x.id === id);
    if (t) t.cancelled = true;
  }
  function advance(sec) {
    const target = now + sec;
    for (let guard = 0; guard < 100000; guard++) {
      timers = timers.filter((t) => !t.cancelled);
      const due = timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      now = due.at;
      due.fn();
    }
    now = target;
  }

  const G = {
    phase: 'play', day: 1, time: 12, money: 10000, pt: 0, rep: 50,
    popup: null, openRun: { state: 'none', served: 0, bonusPt: 0, bonusSales: 0 },
    inv: EconReal.createEconomyState(10000),
    customers: [], registers: [], orders: [], boxes: [],
    transport: { elevator: opts.elevator !== false },
    stats: {
      daySales: 0, dayGoods: 0, dayOpenRunServed: 0, dayOpenRunBonus: 0, openRunServed: 0, openRunBonus: 0,
      dayGiftTip: 0, dayPopBonus: 0, brandSales: {}, served: 0, dayServed: 0, gift: 0, dayGift: 0, tips: 0,
      vip: 0, pt: 0, dayPt: 0, dayPayCount: 0, payCount: 0, dayItemQty: 0, itemQty: 0,
      dayServedCustomers: 0, servedCustomers: 0, dayCogs: 0, cogs: 0, lost: 0, dayReturns: 0, returns: 0,
    },
  };

  const BY_ID = { lipstick: { id: 'lipstick', short: '립스틱', cost: 3000, name: '립스틱' } };
  const econ = { ...EconReal };
  econ.recordCash = (...args) => { calls.recordCash++; return EconReal.recordCash(...args); };
  econ.claimTx = (...args) => { calls.claimTx++; return EconReal.claimTx(...args); };

  const scene = { remove(o) { calls.sceneRemove++; } };

  function makeCustomer(layer) {
    const pos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    const c = {
      alive: true, layer, state: 'atRegister', moving: false, _leaving: false, done: false, trouble: false,
      basket: [], basketValue: 0, onArrive: null, lane: 1, car: null,
      pos, group: { position: pos, rotation: { y: 0 }, userData: { bag: { visible: false } } },
      bubble() {},
    };
    c.escapeToFreeNode = () => false;
    // 실제 손님처럼 가상 경로를 따라 도착 타이머를 건다(즉시 이동하지 않음)
    c.goTo = (x, z, layer2, cb) => {
      const tl = layer2 ?? c.layer;
      calls.goTo.push({ x: +Number(x).toFixed(2), z: +Number(z).toFixed(2), layer: tl });
      if (opts.failGoTo && opts.failGoTo(x, z, tl, c)) {
        c.moving = false; c.path = []; c.onArrive = null;
        return false;
      }
      if (c._arriveTimer) cancelLater(c._arriveTimer);
      if (opts.farPath && opts.farPath(x, z, tl, c)) {
        // 마지막 경유지가 대상에서 2.0m 넘게 떨어진 비정상 경로
        c.path = [{ x: x + 3.2, z, layer: tl }];
        c.moving = true; c.onArrive = cb || null;
        c._arriveTimer = null;
        return true;
      }
      c.path = [{ x, z, layer: tl }];
      c.dest = { x, z, layer: tl };
      c.onArrive = cb || null;
      c.moving = true;
      c._arriveTimer = later(opts.travelT ?? 1.0, () => {
        c._arriveTimer = null;
        pos.set(x, 0, z);
        c.layer = tl;
        c.moving = false;
        c.path = [];
        const fn = c.onArrive; c.onArrive = null;
        if (fn) fn(c);
      });
      return true;
    };
    G.customers.push(c);
    return c;
  }

  function makeRegister(c, floor, items) {
    const reg = {
      def: { id: 'r_f' + floor, floor, brand: 'lumiere', kind: 'card' },
      customer: c, wrap: false, q: [], active: true,
      items: items || [{ productId: 'lipstick', price: 12000, scanned: true, uid: 'u1', snapSale: false, group: { scale: { setScalar() {} } } }],
      world: { belt: [], beltY: 0.9, pos: null, cardScreen: null, queueSlots: [] },
    };
    G.registers.push(reg);
    return reg;
  }

  let beltMeshes = [];
  const env = {
    G, scene, BY_ID, Econ: econ, W: { addAnim(_s, cb, done) { try { cb(1); } catch (e) {} if (done) try { done(); } catch (e) {} } },
    Math, Object, Array, JSON, console, String, Number,
    later, cancelLater,
    OPENRUN_BONUS_RATE: 0.10,
    curbSpot: (x, jitter = 0) => ({ x: CURB.x, z: CURB.z }),
    surfaceY: () => 0,
    registerTotal: (r) => (r.items || []).reduce((s, b) => s + b.price, 0),
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    confirmSaveBlocked: () => true,
    addReview(c) { calls.addReview++; },
    returnBasket(c, reason) { calls.returnBasket.push({ layer: c.layer, reason, n: (c.basket || []).length }); return 0; },
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    prestigeLevel: () => 1,
    registerPopupSpot: () => null,
    registerInView: () => false,
    applyPromoOnSale() {},
    popupFX: { show(...a) { calls.popup.push(a); } },
    comboMeter: { hit: () => ({ step: 0 }) },
    popupText() {},
    audio: new Proxy({}, { get: (_t, k) => (...a) => calls.audio.push(String(k)) }),
    spawnGiftBox() {},
    refreshPOS() {},
    advanceQueues() {},
    layoutQueue() {},
    updateHUD() {},
    renderTablet() {},
    leaveStore: null,
  };
  Object.defineProperty(env, 'beltMeshes', { get: () => beltMeshes, set: (v) => { beltMeshes = v; }, enumerable: true });

  const api = exitHarness(env);
  env.leaveStore = api.leaveStore;
  return { env, api, G, calls, makeCustomer, makeRegister, advance, now: () => now };
}

/* 정상 결제 상태의 손님: atRegister 로 넘어가 벨트에 상품이 올라간 상태 */
function paidFlow(envCtx, layer, opts = {}) {
  const { api, G, makeCustomer, makeRegister, advance } = envCtx;
  const c = makeCustomer(layer);
  const reg = makeRegister(c, layer);
  api.payRegister(reg, 'card');       // 결제 완료 → later(0.9, leaveStore(c))
  return { c, reg };
}

test('P1-1 반례① 3F 결제 후 퇴장 — 엘리베이터 도착 후 1F 정문으로 완전 퇴장해야 한다', () => {
  const E = makeExitEnv();
  const { c, reg } = paidFlow(E, 3);
  E.advance(30);

  assert.equal(c._leaving, true, '퇴장 플래그');
  assert.equal(c.alive, false, '3F 손님이 퇴장 완료(alive=false) 여야 함 — Before: 승강구 앞(_leaving)에서 영원히 alive=true 정지');
  assert.equal(E.G.customers.includes(c), false, 'G.customers 에서 제거되어야 함');
  assert.equal(c.layer, 0, '1F(layer 0) 로 내려와야 함');
  assert.ok(c.pos.z > 20.4, '정문 앞 보도(z>20.4)에 도달해야 함: z=' + c.pos.z);
  assert.ok(E.calls.goTo.some((g) => g.x === 0 && g.z === 11.4 && g.layer === 0), '1F 복도 중앙(0,11.4) 경유');
  assert.equal(E.calls.sceneRemove >= 1, true, '씬에서 제거');
  assert.equal(reg.customer, null, '계산대 정리');
});

test('P1-1 반례② 4F 결제 후 퇴장 — 4F 도 동일하게 완전 퇴장해야 한다', () => {
  const E = makeExitEnv();
  const { c } = paidFlow(E, 4);
  E.advance(30);

  assert.equal(c.alive, false, '4F 손님이 완전 퇴장해야 함 — Before: 승강구 앞 정지');
  assert.equal(E.G.customers.includes(c), false);
  assert.equal(c.layer, 0, '1F 도착');
  assert.ok(c.pos.z > 20.4, '정문 앞 보도 도달: z=' + c.pos.z);
});

test('P1-1 반례③ 퇴장 경로 복귀 — 엘리베이터 경로 실패 시 rideFallback 으로 1F 출구로 복귀해야 한다 (경로 없음)', () => {
  const E = makeExitEnv({
    failGoTo: (x, z, layer) => layer === 3 && Math.abs(x - PAD.x) < 1.5 && Math.abs(z - PAD.z) < 1.5,
  });
  const { c } = paidFlow(E, 3);
  E.advance(30);

  assert.ok(E.calls.goTo.some((g) => g.x === 0 && g.z === 11.4 && g.layer === 0), '실패 후 rideFallback 이 1F 복도 중앙으로 복귀');
  assert.equal(c.alive, false, '복귀 퇴장 완료 — Before: fail() 의 _leaving 검사에 막혀 onFail 미호출, 영구 정지');
  assert.equal(E.G.customers.includes(c), false);
  assert.equal(c.layer, 0);
  assert.ok(c.pos.z > 20.4, '정문 앞 보도 도달');
});

test('P1-1 반례③b 퇴장 경로 복귀 — 승강구에서 2.0m 넘게 떨어진 경로(비정상)도 rideFallback 으로 복귀해야 한다', () => {
  const E = makeExitEnv({
    farPath: (x, z, layer) => layer === 3 && Math.abs(x - PAD.x) < 1.5 && Math.abs(z - PAD.z) < 1.5,
  });
  const { c } = paidFlow(E, 3);
  E.advance(30);

  assert.ok(E.calls.goTo.some((g) => g.x === 0 && g.z === 11.4 && g.layer === 0), '2.0m 초과 경로는 fail → rideFallback');
  assert.equal(c.alive, false, '복귀 퇴장 완료 — Before: 영구 정지');
  assert.equal(E.G.customers.includes(c), false);
});

test('P1-1 반례④ 퇴장 중 중복 결제 0건 — 결제 원장 1건·현금 1회·잔고 1회 증가, leaveStore 중복 호출에도 1회만 퇴장', () => {
  const E = makeExitEnv();
  const { c, reg } = paidFlow(E, 3);
  assert.equal(E.G.money, 10000 + 12000, '결제 직후 잔고 +12,000');
  assert.equal(E.G.inv.txLog.length, 1, '거래 원장 1건');
  assert.equal(E.calls.recordCash, 1, '현금 기록 1회');

  E.advance(0.9 + 0.5);             // leaveStore 후 엘리베이터 승강구로 이동 중
  assert.equal(c._leaving, true, '퇴장 진행 중');
  assert.equal(c.moving, true, '승강구로 이동 중');
  E.api.leaveStore(c);              // 중복 퇴장 호출 — 무시되어야 함
  E.advance(30);

  assert.equal(c.alive, false, '완전 퇴장');
  assert.equal(E.G.money, 22000, '퇴장 과정에서 잔고가 또 늘거나 줄면 안 됨(중복 결제 0건)');
  assert.equal(E.G.inv.txLog.length, 1, '거래 원장 중복 0건');
  assert.equal(E.calls.recordCash, 1, '현금 기록 중복 0건');
  assert.equal(E.calls.claimTx, 1, '거래 선점 중복 0건');
  assert.equal(reg.customer, null);
  assert.equal(reg.items.length, 0, '벨트 정리');
  assert.equal(E.calls.returnBasket.length, 1, '장바구니 반환(leave) 1회만');
  assert.equal(E.calls.addReview, 1, '리뷰 작성 1회만');
  assert.equal(E.G.stats.daySales, 12000, '매출 중복 적립 0');
});

test('P1-1 회귀⑤ 1F 손님 결제 후 퇴장은 기존대로 정상 동작한다', () => {
  const E = makeExitEnv();
  const { c } = paidFlow(E, 0);
  E.advance(30);
  assert.equal(c.alive, false);
  assert.equal(E.G.customers.includes(c), false);
  assert.equal(E.G.money, 22000);
  assert.equal(E.calls.recordCash, 1);
});
