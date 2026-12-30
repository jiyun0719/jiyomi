/* MGD-CTO V1.2.1 반례·회귀 테스트 — 신규 P2 · A1 · A2 (2026-12-30)
   실행: node --test dept-store-3d-demo/tests/cto_v121_p2_a1_a2_counterexample_test.mjs

   신규 P2  payRegister: 원장 확정 뒤 예외(통계 statsAdd · 효과음 audio.checkout · 포장 spawnGiftBox · 화면 updateHUD)
            - 예외 뒤에도 현금·원장·txLog·결제건수·손님 퇴장 각 1회, 계산대 해제, 결제 상품 재고 복귀 0
            - 재시도해도 중복 결제·중복 퇴장·재고 복귀 0
            - Before(197f8d8): statsAdd/audio.checkout/spawnGiftBox 예외 시 계산대 점유 + returnBelt 재고 복귀 1개
   A1        visitRestroom: 평판 7 에서 화장실 이용 1회 → 7 유지 (Before: 7 → 5). 5 이하는 기존처럼 상한 5 클램프.
   A2        completeVipShopper: 지급 실패(현금 원장 예외) 시에만 보상 키 되돌림 → 재시도 성공.
            지급 성공 후 연출 예외(popupText · updateHUD) 시 현금·PT·vipDone·보상 키 각 1회 유지, 재지급 0건.

   game.js 함수는 기존 CTO-P2/P1-1 테스트와 같은 extractFn + with(env) 방식으로 실제 원문을 실행한다. */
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

/* ============================================================
   신규 P2 — payRegister 원장 확정 후 예외 하네스
   ============================================================ */
const P2_FNS = ['payRegister', 'returnBelt', 'returnItemUnit'];
const p2FnSrcs = P2_FNS.map((n) => extractFn(gameSrc, n));
assert.ok(p2FnSrcs.every(Boolean), 'game.js P2 대상 함수 추출 실패: ' + P2_FNS.join(', '));
const p2Harness = new Function('env', `with (env) {\n${p2FnSrcs.join('\n')}\nreturn { ${P2_FNS.join(', ')} };\n}`);

function makeP2Env(opts = {}) {
  const calls = { toast: [], leave: 0, stockAdds: 0, audio: [], giftBox: 0, hud: 0 };
  let fault = opts.fault || null;
  let fired = false;
  let now = 0, seq = 0, timers = [];
  function later(delay, fn) { const id = ++seq; timers.push({ id, at: now + delay, fn, cancelled: false }); return id; }
  function flush(sec = 30) {
    const target = now + sec;
    for (let guard = 0; guard < 1000; guard++) {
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
    stats: {
      daySales: 0, dayGoods: 0, dayOpenRunServed: 0, dayOpenRunBonus: 0, openRunServed: 0, openRunBonus: 0,
      dayGiftTip: 0, dayPopBonus: 0, brandSales: {}, served: 0, dayServed: 0, gift: 0, dayGift: 0, tips: 0,
      vip: 0, pt: 0, dayPt: 0, dayPayCount: 0, payCount: 0, dayItemQty: 0, itemQty: 0,
      dayServedCustomers: 0, servedCustomers: 0, dayCogs: 0, cogs: 0, dayReturns: 0, returns: 0, dayOtherIncome: 0, otherIncome: 0,
    },
  };

  const shelf = {
    id: 's1', active: true, items: [], slotPid: [],
    accepts: () => true,
    addItem: () => { calls.stockAdds++; return true; },
    takeItem: () => true,
  };
  const W = {
    shelves: [shelf],
    addAnim(_s, cb, done) { try { cb(1); } catch (e) {} if (done) try { done(); } catch (e) {} },
  };
  const scene = { remove() {} };

  const customer = {
    wantsGift: true, basket: [], group: { remove() {} },
    bubble() {},
  };
  const makeItems = () => [{ productId: 'handcream', price: 10000, scanned: true, uid: 'u1', snapSale: false, fromShelfId: 's1', boothId: null, group: { scale: { setScalar() {} } } }];
  const reg = { def: { id: 'r_pos_beauty', brand: 'lumiere', kind: 'card' }, customer, items: makeItems(), wrap: true };
  G.registers = [reg];
  const beltSnapshot = reg.items.slice();   // 결제 전 벨트 상품 참조(재고 복귀 0 검증용)

  const audio = {
    checkout() { calls.audio.push('checkout'); if (fault === 'audio.checkout' && !fired) { fired = true; throw new Error('audio.checkout fault'); } },
    cash() { calls.audio.push('cash'); },
    card() { calls.audio.push('card'); },
    error() { calls.audio.push('error'); },
    coin() { calls.audio.push('coin'); },
  };

  const env = {
    G, W, scene, Econ: EconReal, OPENRUN_BONUS_RATE: 0.10, BY_ID: {},
    later,
    registerTotal: (r) => (r.items || []).reduce((s, b) => s + b.price, 0),
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    confirmSaveBlocked: () => true,
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    statsAdd(k, n) {
      if (fault === 'statsAdd' && !fired) { fired = true; throw new Error('statsAdd fault'); }
      G.stats[k] = (G.stats[k] || 0) + n;
    },
    prestigeLevel: () => 1,
    registerPopupSpot: () => null,
    registerInView: () => false,
    applyPromoOnSale() {},
    popupFX: { show() {} },
    comboMeter: { hit: () => ({ step: 0 }) },
    popupText() {},
    audio,
    spawnGiftBox() { calls.giftBox++; if (fault === 'spawnGiftBox' && !fired) { fired = true; throw new Error('spawnGiftBox fault'); } },
    refreshPOS() {},
    leaveStore() { calls.leave++; },
    advanceQueues() {},
    layoutQueue() {},
    updateHUD() { calls.hud++; if (fault === 'updateHUD' && !fired) { fired = true; throw new Error('updateHUD fault'); } },
    renderTablet() {},
    returnUnits() { calls.stockAdds++; return { ok: true, moved: 1 }; },
  };
  let beltMeshes = [];
  Object.defineProperty(env, 'beltMeshes', { get: () => beltMeshes, set: (v) => { beltMeshes = v; }, enumerable: true });

  const api = p2Harness(env);
  return {
    env, G, reg, customer, calls, api, beltSnapshot, shelf,
    clearFault() { fault = null; },
    fired: () => fired,
    flush,
  };
}

/* 예외 1회 주입 → 예외 끄고 2회 재시도 → 타이머 플러시 후 불변식 검증 */
function runP2FaultCase(faultName) {
  const E = makeP2Env({ fault: faultName });
  let threw = null;
  try { E.api.payRegister(E.reg, 'card'); } catch (e) { threw = e; }
  assert.equal(threw, null, `${faultName}: 예외가 payRegister 밖으로 전파되면 안 됨`);
  assert.equal(E.fired(), true, `${faultName}: 주입한 예외가 1회 발생해야 함`);

  // 예외 끄고 같은 계산대·같은 손님으로 2회 재시도
  E.clearFault();
  E.api.payRegister(E.reg, 'card');
  E.api.payRegister(E.reg, 'card');
  E.flush(30);   // later(0.9, leaveStore) · later(1.2, advanceQueues) 실행

  // 1) 현금 원장 1회 (+10,600 = 상품 10,000 + 선물 포장 팁 600)
  assert.equal(E.G.inv.cash.length, 1, `${faultName}: 현금 원장은 1행이어야 함`);
  assert.equal(E.G.inv.cash[0].amount, 10600, `${faultName}: 현금 원장 금액 10,600`);
  assert.equal(E.G.money, 10000 + 10600, `${faultName}: 잔고는 1회만 증가`);
  // 2) 거래 원장(txLog) 1회 · 금액 10,600
  assert.equal(E.G.inv.txLog.length, 1, `${faultName}: txLog 1행이어야 함`);
  assert.equal(E.G.inv.txLog[0].paid, 10600, `${faultName}: txLog 금액 10,600`);
  assert.equal(E.G.inv.txLog[0].qty, 1, `${faultName}: txLog 수량 1`);
  // 3) 결제건수 각 1회
  assert.equal(E.G.stats.dayPayCount, 1, `${faultName}: dayPayCount 1회`);
  assert.equal(E.G.stats.payCount, 1, `${faultName}: payCount 1회`);
  assert.equal(E.G.stats.daySales, 10600, `${faultName}: daySales 10,600`);
  assert.equal(E.G.stats.dayItemQty, 1, `${faultName}: dayItemQty 1`);
  // 4) 손님 퇴장 1회 (재시도·중복 호출에도 1회)
  assert.equal(E.calls.leave, 1, `${faultName}: 손님 퇴장(leaveStore)은 1회만`);
  // 5) 계산대 해제
  assert.equal(E.reg.customer, null, `${faultName}: 계산대 손님 해제`);
  assert.equal(E.reg.items.length, 0, `${faultName}: 계산대 벨트 비움`);
  assert.equal(E.reg.wrap, false, `${faultName}: 선물 포장 상태 초기화`);
  // 6) 결제 상품 재고 복귀 0 — sold 확정 + returnBelt(원 상품 참조) 0
  assert.ok(E.G.inv.returned['u1'], `${faultName}: 결제 상품 uid 가 sold(returned) 로 확정되어야 함`);
  assert.equal(E.api.returnBelt(E.reg, 'timeout'), 0, `${faultName}: 계산대 returnBelt 재고 복귀 0`);
  assert.equal(E.api.returnBelt({ items: E.beltSnapshot }, 'timeout'), 0, `${faultName}: 원 상품 참조 returnBelt 재고 복귀 0`);
  assert.equal(E.calls.stockAdds, 0, `${faultName}: 매대·부스 재고 추가 0`);
  assert.equal(E.G.inv.overflow && (E.G.inv.overflow.handcream || 0), 0, `${faultName}: overflow 복귀 0`);
}

test('P2 반례① 통계 statsAdd 예외 1회 → 현금·원장·txLog·결제건수·퇴장 각 1회, 계산대 해제, 재고 복귀 0', () => {
  runP2FaultCase('statsAdd');
});

test('P2 반례② 효과음 audio.checkout 예외 1회 → 현금·원장·txLog·결제건수·퇴장 각 1회, 계산대 해제, 재고 복귀 0', () => {
  runP2FaultCase('audio.checkout');
});

test('P2 반례③ 포장 상자 spawnGiftBox 예외 1회 → 현금·원장·txLog·결제건수·퇴장 각 1회, 계산대 해제, 재고 복귀 0', () => {
  runP2FaultCase('spawnGiftBox');
});

test('P2 반례④ 화면 갱신 updateHUD 예외 1회 → 현금·원장·txLog·결제건수·퇴장 각 1회, 계산대 해제, 재고 복귀 0', () => {
  runP2FaultCase('updateHUD');
});

test('P2 회귀⑤ 정상 결제(선물 포장 10,600) — 기존 동작 그대로: 원장 1·txLog 1·퇴장 1·재고 복귀 0', () => {
  const E = makeP2Env();
  E.api.payRegister(E.reg, 'card');
  E.api.payRegister(E.reg, 'card');   // 중복 호출 무시
  E.flush(30);
  assert.equal(E.G.inv.cash.length, 1);
  assert.equal(E.G.inv.cash[0].amount, 10600);
  assert.equal(E.G.money, 20600);
  assert.equal(E.G.inv.txLog.length, 1);
  assert.equal(E.G.inv.txLog[0].paid, 10600);
  assert.equal(E.G.stats.dayPayCount, 1);
  assert.equal(E.G.stats.payCount, 1);
  assert.equal(E.G.stats.dayGiftTip, 600);
  assert.equal(E.calls.leave, 1);
  assert.equal(E.calls.giftBox, 1);
  assert.equal(E.reg.customer, null);
  assert.equal(E.reg.items.length, 0);
  assert.ok(E.G.inv.returned['u1']);
  assert.equal(E.api.returnBelt({ items: E.beltSnapshot }, 'timeout'), 0);
  assert.equal(E.calls.stockAdds, 0);
});

/* ============================================================
   A1 — visitRestroom 평판 상한 클램프
   ============================================================ */
const vrSrc = extractFn(gameSrc, 'visitRestroom');
assert.ok(vrSrc, 'game.js visitRestroom 함수 추출 실패');
const vrHarness = new Function('env', `with (env) {\n${vrSrc}\nreturn { visitRestroom };\n}`);

function runRestroom(rep, extras = {}) {
  const G = { rep, pt: 0, stats: {}, ...extras };
  const W = { restroom: { x: 1, z: 2 } };
  const calls = { bubble: [] };
  const c = {
    alive: true, region: 'seoul', state: 'walk',
    bubble(t) { calls.bubble.push(t); },
    goTo(x, z, layer, cb) { cb && cb(); return true; },
  };
  let cbCount = 0;
  const env = { G, W, Math, console, later(_d, fn) { fn(); } };
  const api = vrHarness(env);
  api.visitRestroom(c, () => { cbCount++; });
  return { G, calls, cbCount };
}

test('A1 반례 — 평판 7 에서 화장실 이용 1회: 7 유지(깎이지 않음) + 화장실 통계·PT·콜백 정상', () => {
  const R = runRestroom(7);
  assert.equal(R.G.rep, 7, '평판 7 이 5 로 깎이면 안 됨');
  assert.equal(R.G.stats.restroom, 1);
  assert.equal(R.G.pt, 0.5);
  assert.equal(R.cbCount, 1);
});

test('A1 회귀 — 평판 5 이하는 기존처럼 +0.03(타운 1.3배) · 상한 5 클램프 유지, 5 초과는 하락 없음', () => {
  const low = runRestroom(2);
  assert.ok(Math.abs(low.G.rep - 2.03) < 1e-9, '평판 2 → 2.03');
  const town = runRestroom(2, { region: 'town' });
  assert.ok(Math.abs(town.G.rep - (2 + 0.03 * 1.3)) < 1e-9, '타운 평판 2 → 2.039');
  const near = runRestroom(4.99);
  assert.equal(near.G.rep, 5, '4.99 → 상한 5 클램프');
  const at = runRestroom(5);
  assert.equal(at.G.rep, 5, '5 → 5 유지');
  const high = runRestroom(7.5);
  assert.equal(high.G.rep, 7.5, '5 초과 평판은 절대 깎지 않음');
  const max = runRestroom(10);
  assert.equal(max.G.rep, 10, '평판 10 유지');
});

/* ============================================================
   A2 — completeVipShopper 보상 지급·연출 분리
   ============================================================ */
const A2_FNS = ['completeVipShopper', 'rewardOnce', 'nextVipUid', 'unlockRewardDecor'];
const a2FnSrcs = A2_FNS.map((n) => extractFn(gameSrc, n));
assert.ok(a2FnSrcs.every(Boolean), 'game.js A2 대상 함수 추출 실패: ' + A2_FNS.join(', '));
const a2Harness = new Function('env', `with (env) {\n${a2FnSrcs.join('\n')}\nreturn { ${A2_FNS.join(', ')} };\n}`);

const VIP_REWARD_DECORS_REAL = [
  { at: 1, kind: 'vipChandelier', name: 'VIP 샹들리에', money: 20000, pt: 5 },
  { at: 2, kind: 'goldPlanter', name: '골드 플랜터', money: 30000, pt: 8 },
  { at: 3, kind: 'banner', name: '축하 배너', money: 50000, pt: 12 },
];

function makeA2Env(opts = {}) {
  const calls = { toast: [], popupText: 0, hud: 0, save: 0, alerts: 0, audio: 0 };
  let fault = opts.fault || null;
  let fired = false;
  const G = {
    day: 1, time: 12, money: 100000, pt: 0, vipDone: 0, vipSeq: 0,
    rewards: {}, unlocked: new Set(['vipChandelier', 'goldPlanter', 'banner']), propStock: {},
    stats: { dayPt: 0, pt: 0, dayOtherIncome: 0, otherIncome: 0 },
    inv: EconReal.createEconomyState(100000),
  };
  const env = {
    G, Econ: EconReal, Math, Object, JSON, console, String, Number,
    VIP_COMPLETE_MONEY: 15000, VIP_COMPLETE_PT: 3, VIP_REWARD_DECORS: VIP_REWARD_DECORS_REAL,
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    propStockOf: (kind) => (G.propStock && G.propStock[kind]) || 0,
    gainCash(kind, amount, note = '', o = {}) {
      if (kind === 'reward_vip_complete' && fault === 'grant' && !fired) { fired = true; throw new Error('vip complete gainCash fault'); }
      const amt = Math.round(Number(amount) || 0);
      if (!amt) return 0;
      const applied = EconReal.recordCash(G, kind, amt, note || kind, o.txId || null, o.epoch != null ? { epoch: o.epoch } : null);
      if (!applied) return 0;
      G.money += applied;
      if (o.other) { G.stats.dayOtherIncome += applied; G.stats.otherIncome += applied; }
      return applied;
    },
    popupText() { calls.popupText++; if (fault === 'popupText' && !fired) { fired = true; throw new Error('popupText fault'); } },
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    pushAlert() { calls.alerts++; },
    audio: { register() { calls.audio++; } },
    markSaveNow() { calls.save++; if (fault === 'markSaveNow' && !fired) { fired = true; throw new Error('markSaveNow fault'); } },
    updateHUD() { calls.hud++; if (fault === 'updateHUD' && !fired) { fired = true; throw new Error('updateHUD fault'); } },
  };
  const api = a2Harness(env);
  const sh = { uid: 'vip-d1-1', rewarded: false };
  return { G, calls, api, sh, clearFault() { fault = null; }, fired: () => fired };
}

test('A2 반례① 보상 지급(gainCash) 예외 1회 — 지급 0·키 반환·vipDone 0, 재시도 시 현금 15,000·PT 3·vipDone 1·키 1회', () => {
  const E = makeA2Env({ fault: 'grant' });
  let threw = null, r1;
  try { r1 = E.api.completeVipShopper(E.sh); } catch (e) { threw = e; }
  assert.equal(threw, null, '지급 예외가 completeVipShopper 밖으로 전파되면 안 됨');
  assert.equal(E.fired(), true, '주입 예외 1회 발생');
  assert.equal(r1, false, '지급 실패 시 성공(false 아님)으로 반환하면 안 됨');
  assert.equal(E.G.money, 100000, '지급 실패 시 현금 0');
  assert.equal(E.G.pt, 0, '지급 실패 시 PT 0');
  assert.equal(E.G.vipDone, 0, '지급 실패 시 vipDone 증가 0');
  assert.equal(E.G.rewards['vip-complete:vip-d1-1'], undefined, '지급 실패 시 보상 키 반환(재시도 가능)');
  assert.equal(E.sh.rewarded, false, '지급 실패 시 rewarded=false');
  assert.equal(E.G.inv.cash.length, 0, '현금 원장 0행');
  assert.equal(E.G.inv.txLog.length, 0, 'txLog 0행');

  // 예외 끄고 재시도 → 정확히 1회 지급
  E.clearFault();
  const r2 = E.api.completeVipShopper(E.sh);
  assert.equal(r2, true, '재시도 성공');
  assert.equal(E.G.money, 115000, '현금 +15,000');
  assert.equal(E.G.pt, 3, 'PT +3');
  assert.equal(E.G.vipDone, 1, 'vipDone 1');
  assert.ok(E.G.rewards['vip-complete:vip-d1-1'], '보상 키 1회 기록');
  assert.equal(E.sh.rewarded, true, 'rewarded=true');
  assert.equal(E.G.inv.cash.length, 1, '현금 원장 1행');
  assert.equal(E.G.inv.cash[0].amount, 15000);
  assert.equal(E.G.inv.txLog.length, 1, 'txLog 1행');
  assert.equal(E.G.inv.txLog[0].type, 'vip_reward_complete');

  // 중복 호출(같은 sh) + rewarded 초기화 후 재호출(재지급 시도) → 모두 거절
  assert.equal(E.api.completeVipShopper(E.sh), false, '중복 호출 거절');
  E.sh.rewarded = false;
  assert.equal(E.api.completeVipShopper(E.sh), false, '보상 키가 재지급 차단');
  assert.equal(E.G.money, 115000, '재지급 0원');
  assert.equal(E.G.pt, 3, '재지급 PT 0');
  assert.equal(E.G.vipDone, 1, 'vipDone 중복 증가 0');
  assert.equal(E.G.inv.cash.length, 1);
  assert.equal(E.G.inv.txLog.length, 1);
});

test('A2 반례② 지급 성공 후 연출(popupText) 예외 1회 — 현금 15,000·PT 3·vipDone 1·보상 키 1회 유지, 재지급 0', () => {
  const E = makeA2Env({ fault: 'popupText' });
  let threw = null, r1;
  try { r1 = E.api.completeVipShopper(E.sh); } catch (e) { threw = e; }
  assert.equal(threw, null, '연출 예외가 밖으로 전파되면 안 됨');
  assert.equal(E.fired(), true);
  assert.equal(r1, true);
  assert.equal(E.G.money, 115000, '현금 +15,000 유지');
  assert.equal(E.G.pt, 3, 'PT +3 유지');
  assert.equal(E.G.vipDone, 1, 'vipDone 1 유지');
  assert.ok(E.G.rewards['vip-complete:vip-d1-1'], '보상 키 유지');
  assert.equal(E.sh.rewarded, true);

  // 재시도 — 키·rewarded 모두 재지급 차단
  assert.equal(E.api.completeVipShopper(E.sh), false);
  E.sh.rewarded = false;
  assert.equal(E.api.completeVipShopper(E.sh), false);
  assert.equal(E.G.money, 115000, '재지급 0원');
  assert.equal(E.G.pt, 3, '재지급 PT 0');
  assert.equal(E.G.vipDone, 1, 'vipDone 중복 0');
  assert.equal(E.G.inv.cash.length, 1);
  assert.equal(E.G.inv.txLog.length, 1);
});

test('A2 반례③ 지급 성공 후 화면 갱신(updateHUD) 예외 1회 — 밖으로 전파 없이 지급·키 1회 유지, 재지급 0', () => {
  const E = makeA2Env({ fault: 'updateHUD' });
  let threw = null, r1;
  try { r1 = E.api.completeVipShopper(E.sh); } catch (e) { threw = e; }
  assert.equal(threw, null, 'updateHUD 예외가 밖으로 전파되면 안 됨');
  assert.equal(E.fired(), true);
  assert.equal(r1, true);
  assert.equal(E.G.money, 115000);
  assert.equal(E.G.pt, 3);
  assert.equal(E.G.vipDone, 1);
  assert.ok(E.G.rewards['vip-complete:vip-d1-1']);
  assert.equal(E.api.completeVipShopper(E.sh), false);
  E.sh.rewarded = false;
  assert.equal(E.api.completeVipShopper(E.sh), false);
  assert.equal(E.G.money, 115000);
  assert.equal(E.G.pt, 3);
  assert.equal(E.G.vipDone, 1);
});

test('A2 회귀④ 정상 완료 — 첫 완료 보상 15,000·3PT + 장식 해금 20,000·5PT 각 1회, 재호출 0건', () => {
  const E = makeA2Env();
  E.G.unlocked = new Set();   // 첫 완료 → vipChandelier 해금 보상 포함
  assert.equal(E.api.completeVipShopper(E.sh), true);
  assert.equal(E.G.money, 100000 + 15000 + 20000, '완료 보상 15,000 + 첫 장식 해금 20,000');
  assert.equal(E.G.pt, 3 + 5, 'PT 3 + 해금 5');
  assert.equal(E.G.vipDone, 1);
  assert.ok(E.G.rewards['vip-complete:vip-d1-1']);
  assert.ok(E.G.rewards['vip-unlock:vipChandelier']);
  assert.equal(E.G.unlocked.has('vipChandelier'), true);
  assert.equal(E.G.inv.txLog.length, 2, '완료 보상 + 해금 보상 원장 각 1행');

  assert.equal(E.api.completeVipShopper(E.sh), false);
  assert.equal(E.G.money, 135000);
  assert.equal(E.G.pt, 8);
  assert.equal(E.G.vipDone, 1);
});
