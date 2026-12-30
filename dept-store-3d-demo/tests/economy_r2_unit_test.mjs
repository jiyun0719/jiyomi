// MGD-008 경제 P0 R2 단위 테스트 (economy.js 순수 모듈)
// 실행: node --test dept-store-3d-demo/tests/economy_r2_unit_test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Econ from '../js/economy.js';

class MemStorage {
  constructor(init = {}) { this.map = new Map(Object.entries(init)); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
class QuotaStorage extends MemStorage {
  constructor(init, failKeys) { super(init); this.failKeys = failKeys; this.fail = false; }
  setItem(k, v) { if (this.fail && this.failKeys.includes(k)) throw new Error('QuotaExceededError'); super.setItem(k, v); }
}

function makeG(money = 100) {
  return { day: 1, time: 10, money, stats: {}, inv: Econ.createEconomyState(money) };
}
function validV1(over = {}) {
  return {
    v: 1, at: 1, saveName: 'old', name: 'OLD', money: 98765, pt: 12, day: 4, dayElapsed: 30, open: false,
    zones: { starter: true }, brands: ['lumiere', 'chic', 'terra'], parkingCap: 4, floors: { '1F': true },
    shelves: [], booths: [], stats: { served: 10, sales: 777 }, ...over,
  };
}
function validV2(over = {}) {
  return {
    v: 2, at: 1, saveName: 'x', name: 'X', money: 50000, pt: 0, day: 3, dayElapsed: 0,
    brands: ['lumiere'], floors: { '1F': true }, shelves: [], booths: [], stats: { daySales: 0 },
    inv: { seq: 0, txSeq: 0, itemSeq: 0, txSeen: {}, returned: {}, overflow: {}, moves: [], cash: [], txLog: [], dayCashIn: 0, dayCashOut: 0, dayStartMoney: 50000 },
    orders: [], ...over,
  };
}
const clone = (o) => JSON.parse(JSON.stringify(o));
// game.js resolveLegacyProductId 와 동일한 규칙(매대·부스 소속으로 판별, 그 외는 불명)
const resolver = (pid, ctx = {}) => {
  if (pid !== 'cushion') return { pid };
  const shelfId = String(ctx.shelfId || '');
  const boothId = String(ctx.boothId || '');
  if (shelfId.startsWith('bo_chic') || boothId === 'bo_chic') return { pid: 'makeup_cushion' };
  if (shelfId.startsWith('bo_terra') || boothId === 'bo_terra') return { pid: 'linen_cushion' };
  return { pid: 'cushion', unknown: true };
};
const opts = { resolveLegacyPid: resolver };

/* ---------------- 1. migrateSave — 소속 불명 cushion·발주·holding ---------------- */
test('migrateSave: 소속 불명 창고 cushion N개는 정확히 N개만 기록(1+N 중복 없음)', () => {
  const v1 = validV1({
    booths: [
      { id: 'bo_unknown', stock: [{ pid: 'cushion', units: 4 }] },
      { id: 'bo_chic', stock: [{ pid: 'cushion', units: 2 }] },
      { id: 'bo_terra', stock: [{ pid: 'cushion', units: 3 }] },
    ],
    shelves: [{ id: 'bo_unknown_0', slots: ['cushion', 'cushion'] }],
  });
  const out = Econ.migrateSave(v1, opts);
  const unk = out.legacy.unknownItems || [];
  const boothUnk = unk.filter((x) => x.from === 'booth:bo_unknown');
  assert.equal(boothUnk.length, 1, '창고 기록은 1건');
  assert.equal(boothUnk[0].units, 4, 'units 는 4 그대로');
  assert.equal(boothUnk.reduce((s, x) => s + x.units, 0), 4, '합계 4 (5 아님)');
  // 소속 판별 가능한 창고는 정상 변환
  assert.deepEqual(out.booths.find((b) => b.id === 'bo_chic').stock, [{ pid: 'makeup_cushion', units: 2 }]);
  assert.deepEqual(out.booths.find((b) => b.id === 'bo_terra').stock, [{ pid: 'linen_cushion', units: 3 }]);
  // 소속 불명 매대 슬롯 2칸은 각각 1개씩 기록 + 슬롯 비움
  const shelfUnk = unk.filter((x) => x.from === 'shelf:bo_unknown_0');
  assert.equal(shelfUnk.length, 2);
  assert.equal(shelfUnk.reduce((s, x) => s + x.units, 0), 2);
  assert.deepEqual(out.shelves[0].slots, [null, null]);
  // 멱등성
  const out2 = Econ.migrateSave(out, opts);
  assert.equal(JSON.stringify(out2), JSON.stringify(out));
});

test('migrateSave: 소속 불명 발주를 makeup_cushion 으로 단정하지 않는다 + holding 1건 기록', () => {
  const v1 = validV1({
    orders: [
      { productId: 'cushion', boothId: 'bo_unknown_0' },
      { productId: 'cushion', boothId: 'bo_chic' },
      { productId: 'cushion' },
    ],
    holding: { productId: 'cushion', units: 6 },
  });
  const out = Econ.migrateSave(v1, opts);
  assert.equal(out.orders[0].productId, 'cushion', '소속 불명 발주는 변환하지 않음');
  assert.equal(out.orders[1].productId, 'makeup_cushion', 'bo_chic 발주는 정상 변환');
  assert.equal(out.orders[2].productId, 'cushion', 'boothId 없는 발주도 단정하지 않음');
  const unk = out.legacy.unknownItems || [];
  const orderUnk = unk.filter((x) => x.from === 'order');
  assert.equal(orderUnk.length, 2, '소속 불명 발주 2건만 기록');
  assert.equal(orderUnk[0].boothId, 'bo_unknown_0');
  const holdingUnk = unk.filter((x) => x.from === 'holding');
  assert.equal(holdingUnk.length, 1, 'holding 정보는 1건만 기록');
  assert.equal(holdingUnk[0].units, 6);
  assert.equal(out.holding.productId, 'cushion', '소속 불명 holding 은 임의 변환·삭제 금지');
});

test('migrateSave: 미래 버전(v3)은 v2 로 강제 다운그레이드하지 않는다', () => {
  const v3 = { ...validV2(), v: 3, futureField: { a: 1 } };
  const out = Econ.migrateSave(v3);
  assert.equal(out.v, 3);
  assert.deepEqual(out.futureField, { a: 1 });
});

/* ---------------- 2. 스키마 검증 · 미래 버전 · 복구 ---------------- */
test('validateSaveData: 불완전 JSON({v:2})은 invalid, v3 는 future_version, 정상 v1/v2 는 ok', () => {
  assert.equal(Econ.validateSaveData({ v: 2 }).ok, false);
  assert.equal(Econ.validateSaveData({ v: 2, money: 10 }).ok, false);
  assert.equal(Econ.validateSaveData({ v: 2 }).reason, 'missing_money');
  assert.equal(Econ.validateSaveData({ ...validV2(), v: 3 }).reason, 'future_version');
  assert.equal(Econ.validateSaveData(validV2()).ok, true);
  assert.equal(Econ.validateSaveData(validV1()).ok, true);
  // v2 필수 inv 하위 필드 검사
  const badInv = validV2({ inv: { seq: 0, txSeq: 0, itemSeq: 0 } });
  assert.equal(Econ.validateSaveData(badInv).ok, false);
  const badOrders = validV2({ orders: null });
  assert.equal(Econ.validateSaveData(badOrders).ok, false);
  // v2 인데 inv 누락 → '{v:2, money...}' 여전히 무효
  const noInv = validV2(); delete noInv.inv;
  assert.equal(Econ.validateSaveData(noInv).reason, 'missing_inv');
});

test('readSaveWithRecovery: {v:2} 불완전 main 은 정상 prev 를 읽고 원본을 보존한다', () => {
  const prev = validV2({ day: 7, money: 77777 });
  const st = new MemStorage({ 'k': JSON.stringify({ v: 2 }), 'k-prev': JSON.stringify(prev) });
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-backup' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  assert.equal(r.data.day, 7);
  assert.equal(r.mainReason, 'missing_money');
  assert.ok(r.corruptKey && r.corruptKey.startsWith('k-corrupt-'));
  assert.equal(st.getItem('k'), JSON.stringify({ v: 2 }), 'invalid main 원본은 덮어쓰지 않음');
});

test('readSaveWithRecovery: 손상 JSON → 손상 원본 보관 후 정상 prev 복구', () => {
  const prev = validV2({ day: 5 });
  const st = new MemStorage({ 'k': '{broken json', 'k-prev': JSON.stringify(prev) });
  const r = Econ.readSaveWithRecovery(st, 'k');
  assert.equal(r.recovered, true);
  assert.equal(r.data.day, 5);
  assert.equal(st.getItem('k'), '{broken json');
  const keys = [...st.map.keys()];
  assert.ok(keys.some((x) => x.startsWith('k-corrupt-')));
});

test('readSaveWithRecovery: 미래 버전(v3)은 거부하고 원본을 그대로 둔다(prev 로 덮지 않음)', () => {
  const v3raw = JSON.stringify({ ...validV2(), v: 3, day: 99 });
  const prev = validV2({ day: 5 });
  const st = new MemStorage({ 'k': v3raw, 'k-prev': JSON.stringify(prev) });
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-backup' });
  assert.equal(r.data, null);
  assert.equal(r.refused, true);
  assert.equal(r.future, true);
  assert.equal(r.version, 3);
  assert.equal(st.getItem('k'), v3raw, '미래 버전 원본 유지');
  assert.ok(![...st.map.keys()].some((x) => x.startsWith('k-corrupt-')), '미래 버전은 손상 격리하지 않음');
});

test('readSaveWithRecovery: main·prev 손상 시 백업(v1)으로 복구, 모두 무효면 null', () => {
  const v1raw = JSON.stringify(validV1({ money: 12345 }));
  const st = new MemStorage({ 'k': 'not-json', 'k-prev': JSON.stringify({ v: 2 }), 'k-backup': v1raw });
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-backup' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-backup');
  assert.equal(r.data.money, 12345);
  assert.equal(r.version, 1);
  const st2 = new MemStorage({ 'k': JSON.stringify({ v: 2 }), 'k-prev': 'x' });
  const r2 = Econ.readSaveWithRecovery(st2, 'k');
  assert.equal(r2.data, null);
  assert.equal(r2.corrupt, true);
});

/* ---------------- 3. backupLegacySave · writeSaveSafely ---------------- */
test('writeSaveSafely: v1 main 은 백업 성공 후에만 v2 로 덮어쓴다', () => {
  const v1raw = JSON.stringify(validV1());
  const st = new MemStorage({ 'k': v1raw });
  const res = Econ.writeSaveSafely(st, 'k', validV2({ day: 9 }), { backupKey: 'k-backup' });
  assert.equal(res.ok, true);
  assert.equal(st.getItem('k-backup'), v1raw);
  assert.equal(JSON.parse(st.getItem('k')).v, 2);
  assert.equal(JSON.parse(st.getItem('k')).day, 9);
});

test('writeSaveSafely: v1 백업 실패(용량 초과) 시 v1→v2 덮어쓰기를 중단하고 v1 을 보존한다', () => {
  const v1raw = JSON.stringify(validV1());
  const st = new QuotaStorage({ 'k': v1raw }, ['k-backup']);
  st.fail = true;
  const bk = Econ.backupLegacySave(st, 'k', 'k-backup');
  assert.equal(bk.ok, false);
  const res = Econ.writeSaveSafely(st, 'k', validV2({ day: 9 }), { backupKey: 'k-backup' });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'legacy_backup_failed');
  assert.equal(st.getItem('k'), v1raw, '기존 v1 원본 보존');
  assert.equal(st.getItem('k-backup'), null);
});

test('writeSaveSafely: backupKey 없이 v1 main 덮어쓰기 거부, v3 main 은 future_version 거부', () => {
  const v1raw = JSON.stringify(validV1());
  const st = new MemStorage({ 'k': v1raw });
  const r1 = Econ.writeSaveSafely(st, 'k', validV2());
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'legacy_backup_required');
  assert.equal(st.getItem('k'), v1raw);
  const v3raw = JSON.stringify({ ...validV2(), v: 3 });
  const st3 = new MemStorage({ 'k': v3raw });
  const r3 = Econ.writeSaveSafely(st3, 'k', validV2(), { backupKey: 'k-backup' });
  assert.equal(r3.ok, false);
  assert.equal(r3.reason, 'future_version');
  assert.equal(st3.getItem('k'), v3raw);
});

test('writeSaveSafely: v2 → v2 저장 시 -prev 남기고, 용량 초과(QuotaExceeded) 시 기존 유지', () => {
  const prev2 = validV2({ day: 2 });
  const st = new QuotaStorage({ 'k': JSON.stringify(prev2) }, ['k']);
  const r1 = Econ.writeSaveSafely(st, 'k', validV2({ day: 3 }), { backupKey: 'k-backup' });
  assert.equal(r1.ok, true);
  assert.equal(JSON.parse(st.getItem('k')).day, 3);
  assert.equal(JSON.parse(st.getItem('k-prev')).day, 2);
  const rawBefore = st.getItem('k');
  st.fail = true;
  const r2 = Econ.writeSaveSafely(st, 'k', validV2({ day: 4 }), { backupKey: 'k-backup' });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'storage');
  assert.equal(st.getItem('k'), rawBefore, '실패 시 기존 세이브 유지');
});

test('backupLegacySave: 이미 백업이 있으면 덮어쓰지 않고 exists 반환, 다른 내용이면 실패 처리', () => {
  const v1raw = JSON.stringify(validV1());
  const st = new MemStorage({ 'k': v1raw, 'k-backup': v1raw });
  const r = Econ.backupLegacySave(st, 'k', 'k-backup');
  assert.equal(r.ok, true);
  assert.equal(r.action, 'exists');
  const st2 = new MemStorage({ 'k': v1raw, 'k-backup': JSON.stringify(validV1({ money: 1 })) });
  const r2 = Econ.backupLegacySave(st2, 'k', 'k-backup');
  assert.equal(r2.ok, false);
  assert.equal(r2.action, 'exists-mismatch');
});

/* ---------------- 4. applyCash · 거래 ID ---------------- */
test('applyCash: 잔고 10 에서 20 차감 → 실제 차감액 10 만 원장·잔고에 반영 (불변식)', () => {
  const G = makeG(10);
  const applied = Econ.applyCash(G, 'order', -20, 'test');
  assert.equal(applied, -10);
  assert.equal(G.money, 0);
  assert.equal(G.inv.cash.length, 1);
  assert.equal(G.inv.cash[0].amount, -10);
  assert.equal(G.inv.dayCashOut, 10);
  const ledger = G.inv.cash.reduce((s, r) => s + r.amount, 0);
  assert.equal(ledger, G.money - 10, '원장 합계 == 실제 잔고 증감');
  // 잔고 0 에서 추가 차감은 거절(기록 없음)
  const again = Econ.applyCash(G, 'order', -5, 'test2');
  assert.equal(again, 0);
  assert.equal(G.inv.cash.length, 1);
  assert.equal(G.money, 0);
});

test('applyCash: 입금·중복 txId 처리', () => {
  const G = makeG(100);
  assert.equal(Econ.applyCash(G, 'sale', 50, 'in', 'tx-1'), 50);
  assert.equal(G.money, 150);
  assert.equal(Econ.applyCash(G, 'sale', 50, 'in', 'tx-1'), 0, '같은 거래 ID 중복 입금 차단');
  assert.equal(G.money, 150);
  assert.equal(G.inv.cash.length, 1);
  assert.equal(G.inv.cash[0].id, 'tx-1');
});

test('거래 ID: claimTx 게이트 + 같은 ID 로 현금 원장·txLog 기록 일치, 재시도 차단', () => {
  const G = makeG(0);
  const tx = Econ.nextTxId(G, 'pos');
  assert.equal(tx, 'pos-d1-1');
  assert.equal(Econ.claimTx(G, tx), true);
  assert.equal(Econ.claimTx(G, tx), false, '재시도 시 같은 ID 는 거절');
  const cash = Econ.recordCash(G, 'pos_sale', 3000, '결제', tx);
  assert.equal(cash, 3000);
  G.money += cash;
  assert.equal(Econ.recordCash(G, 'pos_sale', 3000, '결제', tx), 0, '원장 중복 기록 차단');
  assert.equal(G.inv.cash[0].id, tx);
  const rec = Econ.logTx(G, { id: tx, type: 'pos_sale', paid: 3000 });
  assert.equal(rec.id, tx);
  assert.equal(G.inv.txLog[0].id, G.inv.cash[0].id, 'txLog.id == cash.id');
  // hydrateInv 후에도 동일하게 중복 차단
  const G2 = { day: 1, time: 0, money: G.money, stats: {}, inv: Econ.hydrateInv(clone(G.inv)) };
  assert.equal(Econ.recordCash(G2, 'pos_sale', 3000, '결제', tx), 0);
  assert.equal(Econ.claimTx(G2, tx), false);
});

/* ---------------- 5. 반환 맵 · 30일 정리 정책 ---------------- */
test('markReturned + pruneEconomyMaps: 30일 초과 항목 정리, 최근 항목은 유지·중복 방지 유지', () => {
  const G = makeG(0);
  G.day = 1;
  assert.equal(Econ.markReturned(G, 'u1'), true);
  assert.equal(Econ.markReturned(G, 'u1'), false);
  const txOld = Econ.nextTxId(G, 'pos');
  Econ.claimTx(G, txOld);                     // day 1 거래
  G.day = 20;
  assert.equal(Econ.markReturned(G, 'u20recent'), true);   // day 20 반환
  const txMid = Econ.nextTxId(G, 'pos');
  Econ.claimTx(G, txMid);                     // day 20 거래
  G.day = 31;
  Econ.claimTx(G, Econ.nextTxId(G, 'pos'));   // day 31 거래
  const r = Econ.pruneEconomyMaps(G);
  assert.equal(r.day, 31);
  assert.equal(G.inv.returned.u1, undefined, 'day 1 (30일 초과) 정리');
  assert.ok(G.inv.returned.u20recent, 'day 20 (11일 전) 유지');
  assert.equal(G.inv.txSeen[txOld], undefined, 'day 1 거래 정리');
  assert.ok(G.inv.txSeen[txMid], 'day 20 거래 유지');
  // 최근 항목 중복 방지는 유지
  assert.equal(Econ.markReturned(G, 'u20recent'), false);
  assert.equal(Econ.claimTx(G, txMid), false);
  // day 번호 없는 구형 값(1)도 day 1 로 해석해 정리
  G.inv.returned.legacyUid = 1;
  Econ.pruneEconomyMaps(G);
  assert.equal(G.inv.returned.legacyUid, undefined);
  // 보관 기간 경계: day 31 에 day 2 는 29일 전 → 유지
  const G3 = makeG(0); G3.day = 2; Econ.markReturned(G3, 'u2'); G3.day = 31;
  Econ.pruneEconomyMaps(G3);
  assert.ok(G3.inv.returned.u2);
  G3.day = 32;
  Econ.pruneEconomyMaps(G3);
  assert.equal(G3.inv.returned.u2, undefined);
});

test('pruneEconomyMaps: 안전 상한(MAP_MAX_ENTRIES) 초과 시 오래된 항목부터 제거', () => {
  const G = makeG(0);
  G.day = 5;
  for (let i = 0; i < Econ.MAP_MAX_ENTRIES + 7; i++) Econ.markReturned(G, 'u' + i);
  assert.equal(Object.keys(G.inv.returned).length, Econ.MAP_MAX_ENTRIES + 7);
  const r = Econ.pruneEconomyMaps(G);
  assert.equal(r.retRemoved, 7);
  assert.equal(Object.keys(G.inv.returned).length, Econ.MAP_MAX_ENTRIES);
  assert.equal(G.inv.returned.u0, undefined, '가장 오래된 항목 제거');
  assert.ok(G.inv.returned['u' + (Econ.MAP_MAX_ENTRIES + 6)], '최신 항목 유지');
});

/* ---------------- 6. 손익 기준 (표준원가·발생/지급 인건비) ---------------- */
test('dayProfitSummary: 표준원가 기준 매출원가 표기, 발생 인건비/실지급액 분리', () => {
  const G = {
    day: 1, time: 0, money: 0, inv: Econ.createEconomyState(0),
    stats: { daySales: 100000, dayCogs: 30000, dayWagesDue: 25000, dayWages: 10000, dayWagesUnpaid: 15000, dayInventoryLoss: 5000, dayPopFee: 2000 },
  };
  G.inv.dayCashIn = 100000; G.inv.dayCashOut = 40000;
  const p = Econ.dayProfitSummary(G);
  assert.equal(p.cogs, 30000);
  assert.equal(p.cogsBasis, 'standard');
  assert.equal(p.wages, 25000, '발생 인건비');
  assert.equal(p.wagesPaid, 10000, '실지급액');
  assert.equal(p.wagesUnpaid, 15000);
  assert.equal(p.operatingProfit, 100000 + 2000 - 30000 - 25000 - 5000);
  assert.equal(p.cashFlow, 60000);
  // 구세이브(dayWagesDue 없음) 호환 — dayWages 를 발생·지급 동일로 간주
  const G2 = { day: 1, inv: Econ.createEconomyState(0), stats: { daySales: 5000, dayCogs: 1000, dayWages: 500 } };
  const p2 = Econ.dayProfitSummary(G2);
  assert.equal(p2.wages, 500);
  assert.equal(p2.wagesUnpaid, 0);
  assert.equal(p2.operatingProfit, 3500);
});
