/* MGD-CTO P2-2 · P2-3 반례 단위 테스트 (클로드 CTO V1 검수 권고 · 지윤 님 승인 #74452)
   실행: node --test dept-store-3d-demo/tests/cto_p2_counterexample_test.mjs

   P2-2  payRegister 거래 ID 선점(claimTx) 후 롤백 없음
         - recordCash 실패(0 반환) 또는 예외 시: 오픈런 카운터·c.openRunPaid 가 증가하면 실패
         - 실패한 뒤 같은 거래 ID(_payTxId)로 재시도가 막히면(선점 잔존) 실패
   P2-3  saveGame 데이터 구성부(serializeInv·collectUnpaid·serializeVipShopper 등) try 밖
         - 직렬화 예외가 saveGame 밖으로 전파되면 실패
         - 예외 시 saveBlocked=true · lastSaveResult.reason='serialize' · 기존 저장본 무손상 · 배너 경로 호출이어야 통과

   game.js 함수는 기존 MGD-012/MGD-006/CTO-V2 테스트와 같은 extractFn + with(env) 방식으로 실제 원문을 실행한다. */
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
  // 매개변수 괄호를 먼저 통과한 뒤(기본값 {} 때문) 본문 중괄호를 센다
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
   P2-2 — payRegister 반례 하네스
   ============================================================ */
const payFnSrc = extractFn(gameSrc, 'payRegister');
assert.ok(payFnSrc, 'game.js payRegister 함수 추출 실패');
const payHarness = new Function('env', `with (env) {\n${payFnSrc}\nreturn { payRegister };\n}`);

function makePayEnv() {
  const calls = { toast: [], rollbackProbe: 0 };
  const econ = { ...EconReal };
  const G = {
    phase: 'play', day: 1, time: 12, money: 10000, pt: 0, rep: 50,
    popup: null, openRun: { state: 'rush', served: 0, bonusPt: 0, bonusSales: 0 },
    inv: EconReal.createEconomyState(10000),
    customers: [], registers: [], orders: [], boxes: [], stats: {},
  };
  G.stats = {
    daySales: 0, dayGoods: 0, dayOpenRunServed: 0, dayOpenRunBonus: 0, openRunServed: 0, openRunBonus: 0,
    dayGiftTip: 0, dayPopBonus: 0, brandSales: {}, served: 0, dayServed: 0, gift: 0, dayGift: 0, tips: 0,
    vip: 0, pt: 0, dayPt: 0, dayPayCount: 0, payCount: 0, dayItemQty: 0, itemQty: 0,
    dayServedCustomers: 0, servedCustomers: 0, dayCogs: 0, cogs: 0,
  };
  const customer = {
    openRunner: true, openRunPaid: false, openRunPt: 2, wantsGift: false,
    basket: [], group: { remove() {} }, openRunSprite: { material: { dispose() {} } },
    bubble() {},
  };
  const makeItems = () => [{ productId: 'lipstick', price: 12000, scanned: true, uid: 'u1', snapSale: false, group: { scale: { setScalar() {} } } }];
  const reg = { def: { id: 'r_pos_beauty', brand: 'lumiere', kind: 'card' }, customer, items: makeItems(), wrap: false };
  G.registers = [reg];
  const env = {
    G, Econ: econ, OPENRUN_BONUS_RATE: 0.10, BY_ID: {},
    registerTotal: (r) => (r.items || []).reduce((s, b) => s + b.price, 0),
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    confirmSaveBlocked: () => true,
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    prestigeLevel: () => 1,
    registerPopupSpot: () => null,
    registerInView: () => false,
    applyPromoOnSale() {},
    popupFX: { show() {} },
    comboMeter: { hit: () => ({ step: 0 }) },
    popupText() {},
    audio: { confirm() {}, error() {}, checkout() {}, cash() {}, card() {} },
    spawnGiftBox() {},
    refreshPOS() {},
    later() {},
    leaveStore() {},
    advanceQueues() {},
    layoutQueue() {},
    updateHUD() {},
    renderTablet() {},
    scene: { remove() {} },
    W: { addAnim(_s, cb) { try { cb(1); } catch (e) {} } },
  };
  let beltMeshes = [];
  Object.defineProperty(env, 'beltMeshes', { get: () => beltMeshes, set: (v) => { beltMeshes = v; }, enumerable: true });
  const api = payHarness(env);
  return { env, G, econ, reg, customer, api, calls, realRecordCash: EconReal.recordCash, makeItems };
}

const sumOpenRun = (G) => ({
  paid: G.stats.dayOpenRunServed || 0,
  bonus: G.stats.dayOpenRunBonus || 0,
  served: G.stats.openRunServed || 0,
  totalBonus: G.stats.openRunBonus || 0,
  runServed: G.openRun.served,
  runPt: G.openRun.bonusPt,
  runSales: G.openRun.bonusSales,
});

test('P2-2 반례① recordCash 가 0 을 반환하면 오픈런 카운터·openRunPaid 가 증가하지 않고 선점이 롤백되어 재시도가 성공해야 한다', () => {
  const E = makePayEnv();
  E.econ.recordCash = () => 0; // 현금 원장 기록 실패(0 반환)
  E.api.payRegister(E.reg, 'card');

  // 1) 실패한 결제로 오픈런 보상·응대 수·openRunPaid 가 먼저 증가하면 안 된다
  assert.equal(E.customer.openRunPaid, false, 'recordCash 실패 시 c.openRunPaid 가 true 로 남으면 안 됨');
  assert.deepEqual(sumOpenRun(E.G), { paid: 0, bonus: 0, served: 0, totalBonus: 0, runServed: 0, runPt: 0, runSales: 0 });
  assert.equal(E.customer.openRunSprite != null, true, '실패한 결제에서 오픈런 스프라이트가 제거되면 안 됨');
  assert.equal(E.G.money, 10000);
  assert.equal(E.G.inv.txLog.length, 0);
  assert.equal(E.G.inv.cash.length, 0);
  assert.equal(E.G.lastPay, undefined);

  // 2) 거래 선점(claimTx)이 남아 같은 거래 ID 재시도가 막히면 안 된다
  const txId = E.customer._payTxId;
  assert.ok(txId, '결제 거래 ID 가 발급되어야 함');
  assert.equal(E.G.inv.txSeen[txId], undefined, '실패한 거래의 선점(txSeen)이 남아 있으면 재시도가 영구 차단됨');

  // 3) 재시도 — 같은 거래 ID 로 1회만 정상 결제·오픈런 적립
  E.econ.recordCash = E.realRecordCash;
  E.api.payRegister(E.reg, 'card');
  assert.equal(E.G.money, 10000 + 12000 + 1200, '재시도 성공 시 상품가 + 오픈런 보너스(10%, 최소 1,000)');
  assert.equal(E.customer.openRunPaid, true);
  assert.deepEqual(sumOpenRun(E.G), { paid: 1, bonus: 1200, served: 1, totalBonus: 1200, runServed: 1, runPt: 2, runSales: 1200 });
  assert.equal(E.G.inv.txLog.length, 1);
  assert.equal(E.G.inv.cash.length, 1);
  assert.equal(E.G.inv.cash[0].id, txId);
  assert.equal(E.G.inv.cash[0].amount, 13200);
  assert.equal(E.reg.customer, null);
  assert.equal(E.reg.items.length, 0);
});

test('P2-2 반례② recordCash 가 예외를 던지면 예외가 밖으로 전파되지 않고 상태·선점이 롤백되어야 한다', () => {
  const E = makePayEnv();
  E.econ.recordCash = () => { throw new Error('cash book failed'); };
  let threw = null;
  try { E.api.payRegister(E.reg, 'card'); } catch (e) { threw = e; }
  assert.equal(threw, null, 'recordCash 예외가 payRegister 밖으로 전파되면 안 됨');
  assert.equal(E.customer.openRunPaid, false);
  assert.deepEqual(sumOpenRun(E.G), { paid: 0, bonus: 0, served: 0, totalBonus: 0, runServed: 0, runPt: 0, runSales: 0 });
  assert.equal(E.G.money, 10000);
  assert.equal(E.G.inv.txSeen[E.customer._payTxId], undefined, '예외 시 거래 선점이 남으면 재시도가 막힘');

  E.econ.recordCash = E.realRecordCash;
  E.api.payRegister(E.reg, 'card');
  assert.equal(E.G.money, 23200);
  assert.equal(E.customer.openRunPaid, true);
  assert.equal(E.G.openRun.served, 1);
  assert.equal(E.G.inv.txLog.length, 1);
  assert.equal(E.G.inv.cash.length, 1);
});

test('P2-2 반례③ 원장 기록 전 단계(registerTotal)가 예외를 던져도 선점 롤백 + 오픈런 미증가 · 재시도 성공', () => {
  const E = makePayEnv();
  const realRegisterTotal = E.env.registerTotal;
  E.env.registerTotal = () => { throw new Error('total failed'); };
  let threw = null;
  try { E.api.payRegister(E.reg, 'card'); } catch (e) { threw = e; }
  assert.equal(threw, null, '결제 전 계산 예외가 payRegister 밖으로 전파되면 안 됨');
  assert.equal(E.customer.openRunPaid, false);
  assert.deepEqual(sumOpenRun(E.G), { paid: 0, bonus: 0, served: 0, totalBonus: 0, runServed: 0, runPt: 0, runSales: 0 });
  assert.equal(E.G.inv.txSeen[E.customer._payTxId], undefined, '예외 시 거래 선점이 남으면 재시도가 막힘');

  E.env.registerTotal = realRegisterTotal;
  E.api.payRegister(E.reg, 'card');
  assert.equal(E.G.money, 23200);
  assert.equal(E.customer.openRunPaid, true);
  assert.equal(E.G.openRun.served, 1);
  assert.equal(E.G.inv.txLog.length, 1);
});

test('P2-2 회귀④ 정상 결제 1회 뒤 같은 거래로 재호출해도 중복 결제되지 않는다(선점 유지)', () => {
  const E = makePayEnv();
  E.api.payRegister(E.reg, 'card');
  assert.equal(E.G.money, 23200);
  assert.equal(E.G.inv.txLog.length, 1);
  assert.equal(E.G.inv.cash.length, 1);
  assert.deepEqual(sumOpenRun(E.G), { paid: 1, bonus: 1200, served: 1, totalBonus: 1200, runServed: 1, runPt: 2, runSales: 1200 });

  // 같은 손님·같은 _payTxId 로 재호출(중복 호출 시나리오)
  E.reg.customer = E.customer;
  E.reg.items = E.makeItems();
  E.api.payRegister(E.reg, 'card');
  assert.equal(E.G.money, 23200, '중복 호출로 잔고가 두 번 늘면 안 됨');
  assert.equal(E.G.inv.txLog.length, 1);
  assert.equal(E.G.inv.cash.length, 1);
  assert.deepEqual(sumOpenRun(E.G), { paid: 1, bonus: 1200, served: 1, totalBonus: 1200, runServed: 1, runPt: 2, runSales: 1200 });
});

/* ============================================================
   P2-3 — saveGame 반례 하네스
   ============================================================ */
const SAVE_FNS = ['saveBackupKey', 'serializeInv', 'collectUnpaid', 'serializeVipShopper', 'saveGame'];
// PR #52 — saveGame payload 의 security·guards 정규화 헬퍼(같은 스코프에 컴파일, env 에는 자리 목록 길이만 공급)
const SAVE_HELPERS = ['normalizeSecurityLevel', 'securityGuardCount'];
const saveFnSrcs = SAVE_FNS.map((n) => extractFn(gameSrc, n)).concat(SAVE_HELPERS.map((n) => extractFn(gameSrc, n)));
assert.ok(saveFnSrcs.every(Boolean), 'game.js saveGame 관련 함수 추출 실패');
const saveHarness = new Function('env', `with (env) {\n${saveFnSrcs.join('\n')}\nreturn { ${SAVE_FNS.join(', ')} };\n}`);

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    snapshot: () => JSON.stringify([...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))),
    keys: () => [...map.keys()].sort(),
  };
}

function makeSaveEnv(opts = {}) {
  const calls = { renderSaveBlockedUI: 0, toast: [], updateSaveLabel: 0 };
  const storage = makeStorage();
  const G = {
    phase: 'play', saveRev: 0, recoveryEpoch: 0, saveName: '1호점 플레이', storeName: '그랜드', money: 50000, pt: 3,
    day: 1, dayElapsed: 12.5, rep: 10, rating: 4.5, reviews: [], lastRank: null, security: 0, promo: {},
    lastDaySummary: null, dayClosed: 0, open: true, closing: false, lastCall: false, lastCallEmpty: false,
    zones: { starter: true }, brands: ['lumiere'], parkingCap: 10, f1Stage: 1, f1Legacy: null,
    floors: { '1F': true }, restrooms: { rf1: { x: 1, z: 2 } }, transport: {}, loungeLevel: 0,
    decor: [], cctv: [], popup: null, cctvUnits: [], cctvStock: 0, props: [], propStock: {},
    unlocked: [], rewards: {}, vipDone: 0, vipSeq: 0, brandStyle: {},
    staff: { stocker: null }, boothStaff: {}, prices: {}, reliefDay: 0, theme: 'default', wholesale: {},
    difficulty: 'normal', region: 'seoul', sale: {}, quest: null, orders: [], holding: null, boxes: [],
    customers: [{ basket: [{ pid: 'lipstick', price: 12000, snapSale: false, uid: 'u1', fromShelfId: 's1', boothId: 'b1' }] }],
    registers: [{ def: { id: 'r1' }, items: [{ productId: 'lipstick', price: 12000, snapSale: false, uid: 'u2', fromShelfId: 's1', boothId: 'b1' }] }],
    vipShopper: null, stats: {}, legacy: {}, inv: EconReal.createEconomyState(50000), time: 12.5,
  };
  const W = {
    shelves: [{ id: 's1', slotPid: ['lipstick'] }],
    booths: [{ id: 'b1', rack: { boxes: [{ productId: 'lipstick', units: 2 }] } }],
  };
  const env = {
    G, W, Econ: EconReal, MASTER: false, F1_STAGES: [1, 2, 3, 4], playerLook: { hair: 'short' },
    SECURITY_GUARD_POSTS: [{}, {}],   // PR #52 — normalizeSecurityLevel 이 참조하는 보안요원 자리 수(최대 Lv.2)
    JSON, String, Number, Math, Date, Object, Array, Boolean,
    saveKey: () => (opts.master ? EconReal.SAVE_KEY_MASTER : EconReal.SAVE_KEY_NORMAL),
    localStorage: storage,
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    renderSaveBlockedUI() { calls.renderSaveBlockedUI++; },
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    updateSaveLabel() { calls.updateSaveLabel++; },
  };
  const api = saveHarness(env);
  return { env, G, W, storage, api, calls };
}

const SAVE_KEY = EconReal.SAVE_KEY_NORMAL;
const META_KEY = EconReal.txMetaKey(SAVE_KEY);

test('P2-3 반례① 데이터 구성부(restrooms 순환 참조) 예외 시 saveGame 이 전파하지 않고 saveBlocked·reason=serialize·기존 저장본 무손상', () => {
  const E = makeSaveEnv();
  // 1) 정상 저장 1회 — 기존 저장본(본문 + tx 메타)을 만든다
  assert.equal(E.api.saveGame(true), true);
  assert.equal(E.G.saveBlocked, false);
  const rawBefore = E.storage.getItem(SAVE_KEY);
  const metaBefore = E.storage.getItem(META_KEY);
  assert.ok(rawBefore && JSON.parse(rawBefore).v === EconReal.SAVE_VERSION, '기존 v2 저장본이 있어야 함');
  assert.ok(metaBefore, '거래 메타가 있어야 함');
  const snapBefore = E.storage.snapshot();
  const revBefore = E.G.saveRev;
  const renderBefore = E.calls.renderSaveBlockedUI;
  const toastBefore = E.calls.toast.length;

  // 2) 데이터 구성부에서 직렬화 예외 유발 — restrooms 순환 참조(JSON.stringify throws)
  E.G.restrooms.self = E.G.restrooms;
  let threw = null, ret;
  try { ret = E.api.saveGame(true); } catch (e) { threw = e; }
  assert.equal(threw, null, '데이터 구성부 예외가 saveGame 밖으로 전파되면 안 됨');
  assert.equal(ret, false, '실패 시 false 반환');
  assert.equal(E.G.saveBlocked, true, 'saveBlocked=true 여야 배너·confirm 가드가 동작');
  assert.ok(E.G.lastSaveResult && E.G.lastSaveResult.ok === false, 'lastSaveResult.ok=false');
  assert.equal(E.G.lastSaveResult.reason, 'serialize', "실패 사유는 'serialize'");
  assert.equal(E.storage.getItem(SAVE_KEY), rawBefore, '기존 저장 본문이 바뀌면 안 됨');
  assert.equal(E.storage.getItem(META_KEY), metaBefore, '기존 tx 메타가 바뀌면 안 됨');
  assert.equal(E.storage.snapshot(), snapBefore, '저장소 전체(본문·prev·메타) 무손상이어야 함');
  assert.ok(E.calls.renderSaveBlockedUI > renderBefore, '배너 표시 경로(renderSaveBlockedUI) 호출');
  assert.ok(E.calls.toast.length > toastBefore, '수동 저장 실패 시 안내 toast');
  assert.equal(E.G.saveRev, revBefore, '실패 시 saveRev 가 올라가면 안 됨');

  // 3) 원상 복구 후 재저장 — 성공하며 경고 해제
  delete E.G.restrooms.self;
  assert.equal(E.api.saveGame(true), true);
  assert.equal(E.G.saveBlocked, false);
  assert.equal(E.G.lastSaveResult.ok, true);
  assert.equal(E.G.saveRev, revBefore + 1);
});

test('P2-3 반례② 데이터 구성부(dayElapsed.toFixed 예외) 자동 저장에서도 전파 없이 saveBlocked·serialize 처리(무토스트)', () => {
  const E = makeSaveEnv();
  assert.equal(E.api.saveGame(false), true);
  const rawBefore = E.storage.getItem(SAVE_KEY);
  const metaBefore = E.storage.getItem(META_KEY);
  const snapBefore = E.storage.snapshot();
  const renderBefore = E.calls.renderSaveBlockedUI;
  const toastBefore = E.calls.toast.length;

  E.G.dayElapsed = undefined; // data.dayElapsed.toFixed(1) → TypeError
  let threw = null, ret;
  try { ret = E.api.saveGame(false); } catch (e) { threw = e; }
  assert.equal(threw, null, '자동 저장 데이터 구성 예외가 밖(틱 루프)으로 전파되면 안 됨');
  assert.equal(ret, false);
  assert.equal(E.G.saveBlocked, true);
  assert.equal(E.G.lastSaveResult.reason, 'serialize');
  assert.equal(E.storage.getItem(SAVE_KEY), rawBefore);
  assert.equal(E.storage.getItem(META_KEY), metaBefore);
  assert.equal(E.storage.snapshot(), snapBefore);
  assert.ok(E.calls.renderSaveBlockedUI > renderBefore);
  assert.equal(E.calls.toast.length, toastBefore, '자동 저장 실패는 토스트를 띄우지 않는다(기존 규약)');

  E.G.dayElapsed = 12.5;
  assert.equal(E.api.saveGame(false), true);
  assert.equal(E.G.saveBlocked, false);
});

test('P2-3 회귀③ 정상 저장 데이터 구성 — inv·미결제(unpaid)·vipShopper 필드가 기존대로 저장된다', () => {
  const E = makeSaveEnv();
  E.G.vipShopper = {
    uid: 'v1', t: 3.14159, bonusPaid: 1000, rewarded: false, serviceRewarded: false, txId: 'vip-d1-9', txEpoch: 0,
    c: { vipWants: [{ pid: 'lipstick', price: 12000, delivered: false }], pos: { x: 1.234, z: 5.678 }, layer: 0 },
  };
  assert.equal(E.api.saveGame(true), true);
  const saved = JSON.parse(E.storage.getItem(SAVE_KEY));
  assert.equal(saved.v, EconReal.SAVE_VERSION);
  assert.equal(saved.saveRev, 1);
  assert.ok(saved.inv && typeof saved.inv.txSeen === 'object' && Array.isArray(saved.inv.txLog));
  assert.equal(saved.unpaid.baskets.length, 1);
  assert.equal(saved.unpaid.baskets[0].uid, 'u1');
  assert.equal(saved.unpaid.belts.length, 1);
  assert.equal(saved.unpaid.belts[0].regId, 'r1');
  assert.equal(saved.vipShopper.uid, 'v1');
  assert.equal(saved.vipShopper.t, 3.1);
  assert.equal(saved.vipShopper.x, 1.23);
  assert.equal(saved.vipShopper.z, 5.68);
  assert.equal(saved.vipShopper.wants.length, 1);
  assert.equal(saved.shelves[0].slots[0], 'lipstick');
  assert.equal(saved.booths[0].stock[0].pid, 'lipstick');
  assert.equal(saved.booths[0].stock[0].units, 2);
  assert.equal(E.G.saveBlocked, false);
  assert.equal(E.G.lastSaveResult.ok, true);
  assert.equal(E.calls.toast.some(([, t]) => t.includes('저장 완료')), true);
});
