// MGD-008 경제 시스템 V3 — 거래 재실행 방지(워터마크·복구 epoch·영구키·쓰기 실패) 단위 테스트
// 대상: dept-store-3d-demo/js/economy.js (순수 모듈)
// TC-R3-01~11 (V3 설계) + TC-R3-12~15 (FB-008-R2-06 GPT 추가 경계 조건)
// 실행: node --test dept-store-3d-demo/tests/economy_r3_unit_test.mjs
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
  constructor(init, failKeys = []) { super(init); this.failKeys = failKeys; this.fail = false; }
  setItem(k, v) { if (this.fail && this.failKeys.includes(k)) throw new Error('QuotaExceededError'); super.setItem(k, v); }
}

function makeG(money = 100) {
  return {
    day: 1, time: 10, money, stats: {}, inv: Econ.createEconomyState(money),
    orders: [], customers: [], registers: [],
  };
}
function baseInv(over = {}) {
  return { ...Econ.createEconomyState(50000), ...over };
}
function saveBody(over = {}) {
  const { inv: invOver, ...rest } = over;
  return {
    v: 2, at: 1, saveName: 'x', name: 'X', money: 50000, pt: 0, day: 3, dayElapsed: 0,
    brands: ['lumiere'], floors: { '1F': true }, shelves: [], booths: [], stats: { daySales: 0 },
    orders: [], ...rest, inv: baseInv(invOver || {}),
  };
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const GFromSave = (data) => ({
  day: data.day || 1, time: 0, money: data.money || 50000, stats: {}, recoveryEpoch: Number(data.recoveryEpoch) || 0,
  inv: Econ.hydrateInv(clone(data.inv)), orders: clone(data.orders || []), customers: [], registers: [],
});

/* ---------------- TC-R3-01: 31일 경과 경계 ---------------- */
test('TC-R3-01 31일 경과 경계: DAY 1 완료 거래가 DAY 32 prune 후 워터마크로 차단, 잔고·매출 변동 0', () => {
  const G = makeG(1000);
  G.day = 1; G.inv.txSeq = 5;
  const tx = 'pos-d1-5';
  assert.equal(Econ.claimTx(G, tx), true);
  const cash = Econ.recordCash(G, 'pos_sale', 5000, '결제', tx);
  G.money += cash;
  const moneyAfter = G.money;
  const cashRows = G.inv.cash.length;
  G.day = 32;
  const r = Econ.pruneEconomyMaps(G);
  assert.equal(r.txRemoved >= 1, true, 'day 1 거래 정리');
  assert.equal(G.inv.txSeen[tx], undefined, 'txSeen 에서 제거');
  assert.equal(G.inv.txWatermarkDay, 1);
  assert.equal(G.inv.txWatermarkSeq, 5);
  // 재호출: 워터마크((1,5) 이하)로 차단 + 잔고·원장 변화 0
  assert.equal(Econ.claimTx(G, tx), false, '정리 후 재호출 차단');
  assert.equal(Econ.recordCash(G, 'pos_sale', 5000, '결제', tx), 0);
  assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '결제', tx), 0);
  assert.equal(G.money, moneyAfter, '잔고 변동 0');
  assert.equal(G.inv.cash.length, cashRows, '원장 추가 0');
  assert.equal(Econ.claimTx(G, 'pos-d32-6'), true, '새 거래는 정상 통과');
});

/* ---------------- TC-R3-02: 5,001건 초과 & 동일일 신규 거래 ---------------- */
test('TC-R3-02 5,001건 초과·동일일 신규: seq 1~5 만 정리, seq 1 차단·seq 5006 정상 통과', () => {
  const G = makeG(0);
  G.day = 7;
  for (let i = 1; i <= 5005; i++) assert.equal(Econ.claimTx(G, `pos-d7-${i}`), true);
  G.inv.txSeq = 5005;
  const r = Econ.pruneEconomyMaps(G);
  assert.equal(r.txRemoved, 5, '상한 초과 5건만 정리');
  assert.equal(r.wmDay, 7);
  assert.equal(r.wmSeq, 5);
  assert.equal(Object.keys(G.inv.txSeen).length, 5000);
  assert.equal(G.inv.txSeen['pos-d7-1'], undefined);
  assert.equal(Object.keys(G.inv.txSeen).length, Econ.MAP_MAX_ENTRIES);
  assert.equal(Econ.claimTx(G, 'pos-d7-1'), false, '정리된 seq 1 재호출 차단');
  assert.equal(Econ.claimTx(G, 'pos-d7-6'), false, '보존된 기존 거래도 차단');
  // 같은 날 신규 seq 5006 은 워터마크 초과 → 정상 통과 (동일일 신규 거래 오차단 제거)
  const fresh = Econ.nextTxId(G, 'pos');
  assert.equal(fresh, 'pos-d7-5006');
  assert.equal(Econ.claimTx(G, fresh), true, '동일일 신규 seq 5006 정상 통과');
  assert.equal(Econ.claimTx(G, 'pos-d7-5007', null, { epoch: 0 }), true, '같은 날 더 큰 seq 도 통과');
});

/* ---------------- TC-R3-03: 장기 미완료 & 순서 역전 ---------------- */
test('TC-R3-03 장기 미완료·순서 역전: 활성 발주 보호, 워터마크가 활성 거래를 앞지르지 않는다', () => {
  const G = makeG(1000);
  G.day = 1;
  const orderTx = 'order-d1-1';
  assert.equal(Econ.claimTx(G, orderTx), true);
  assert.equal(Econ.applyCash(G, 'order', -100, '발주', orderTx), -100);
  G.orders.push({ id: orderTx, productId: 'handcream', boothId: 'bo_lum', at: 999 });
  G.inv.txSeq = 1;   // order-d1-1 이 seq 1 — 이후 5005건은 seq 2~5006
  G.day = 35;
  for (let i = 0; i < 5005; i++) assert.equal(Econ.claimTx(G, Econ.nextTxId(G, 'pos')), true);
  assert.equal(G.inv.txSeq, 5006);
  const r1 = Econ.pruneEconomyMaps(G);
  assert.equal(r1.wmDay, 0, '활성 (1,1) 앞으로 워터마크가 전진하지 않는다');
  assert.equal(r1.wmSeq, 0);
  assert.equal(G.inv.txSeen[orderTx] !== undefined, true, '활성 발주 보존');
  assert.equal(Econ.isTxBelowWatermark(G, orderTx), false, '활성 거래는 워터마크 이하가 아니다');
  assert.equal(Econ.claimTx(G, orderTx, 'delivered'), true, 'DAY 35 에 활성 발주 완료 처리 통과');
  // 활성 거래가 완료되어 activeTxIds 에서 빠지면 워터마크가 한꺼번에 전진·이하 구간 정리
  G.orders = [];
  const r2 = Econ.pruneEconomyMaps(G);
  assert.equal(r2.wmDay, 35);
  assert.equal(r2.wmSeq, 6);
  assert.equal(Object.keys(G.inv.txSeen).length, 5000, '상한까지 정리');
  assert.equal(Econ.claimTx(G, 'pos-d35-2'), false, '정리된 후속 거래 차단');
  assert.equal(Econ.claimTx(G, orderTx), false, '완료된 장기 발주 ID 차단');
  const next = Econ.nextTxId(G, 'pos');
  assert.equal(next, 'pos-d35-5007');
  assert.equal(Econ.claimTx(G, next), true, '새 거래 정상 통과');
});

/* ---------------- TC-R3-04: 다중 part 거래 ---------------- */
test('TC-R3-04 다중 part 거래: 다른 part 허용·같은 part 중복 차단, 정리 후 전 part 차단', () => {
  const G = makeG(0);
  G.day = 1; G.inv.txSeq = 10;
  const tx = 'pos-d1-10';
  assert.equal(Econ.claimTx(G, tx, 'cash'), true);
  assert.equal(Econ.claimTx(G, tx, 'stats'), true, '다른 part 는 정상 허용');
  assert.equal(Econ.claimTx(G, tx, 'cash'), false, '같은 part 중복 차단');
  assert.equal(Econ.claimTx(G, tx), false, '거래 전체 재클레임 차단');
  assert.equal(Econ.claimTx(G, tx, 'inv'), true, '새 part 는 허용');
  G.day = 32;
  Econ.pruneEconomyMaps(G);
  assert.equal(G.inv.txSeen[tx], undefined);
  assert.equal(Econ.claimTx(G, tx, 'stats'), false, '정리 후 어떤 part 도 차단');
  assert.equal(Econ.claimTx(G, tx, 'cash'), false);
  assert.equal(Econ.claimTx(G, tx, 'inv'), false);
  assert.equal(Econ.claimTx(G, tx), false);
});

/* ---------------- TC-R3-05: -prev 백업 복구 후 재발급/중복 방지 ---------------- */
test('TC-R3-05 -prev 백업 복구: txSeq=max(restored, latestSeq) 보정으로 재발급 충돌 없음 + 멱등', () => {
  const st = new MemStorage();
  const d1 = saveBody({ day: 4, money: 111, saveRev: 1, inv: { txSeq: 30 } });
  const d2 = saveBody({ day: 5, money: 222, saveRev: 2, inv: { txSeq: 50 } });
  assert.equal(Econ.writeSaveSafely(st, 'k', d1, { backupKey: 'k-bk' }).ok, true);
  assert.equal(Econ.writeSaveSafely(st, 'k', d2, { backupKey: 'k-bk' }).ok, true);
  st.setItem('k', '{broken');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  assert.equal(r.data.day, 4);
  assert.equal(r.data.inv.txSeq, 50, 'restored 30 < latest 50 → 50 으로 보정');
  assert.equal(r.txSeqBumped.before, 30);
  assert.equal(r.txSeqBumped.after, 50);
  assert.equal(r.recoveryEpoch, 1);
  // 다음 발급 ID 는 seq 51 — 31~50 재발급 충돌 없음
  const G = GFromSave(r.data);
  const next = Econ.nextTxId(G, 'pos');
  assert.equal(next, 'pos-d4-51');
  assert.equal(Econ.claimTx(G, next, null, { epoch: 1 }), true);
  // 같은 복구 반복 시 세대 재격상 없음(멱등)
  const r2 = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r2.recoveryEpoch, 1, '반복 복구에도 epoch 동일');
  assert.equal(r2.data.inv.txSeq, 50);
});

/* ---------------- TC-R3-06: 장기 반환 UID (returned) ---------------- */
test('TC-R3-06 장기 반환 UID: 31일 경과·5,001건 이후에도 워터마크 차단, 활성 미결제 uid 보호', () => {
  const G = makeG(0);
  G.day = 1;
  assert.equal(Econ.markReturned(G, 'u1'), true);
  assert.equal(Econ.markReturned(G, 'u1'), false);
  G.customers.push({ basket: [{ pid: 'handcream', uid: 'u3' }] });   // 활성 미결제 uid (seq 3)
  G.day = 35;
  for (let i = 4; i <= 5006; i++) assert.equal(Econ.markReturned(G, 'u' + i), true);
  const r1 = Econ.pruneEconomyMaps(G);
  assert.equal(G.inv.returned.u1, undefined, 'day 1 uid 정리');
  assert.equal(r1.retWm, 2, '활성 uid3 보호 — 워터마크는 seq 3 앞(2)까지만');
  assert.equal(G.inv.returned.u3, undefined);
  assert.ok(G.inv.returned.u4 !== undefined, '워터마크 초과 uid 는 상한 초과여도 보존(예외 보존)');
  assert.ok(Object.keys(G.inv.returned).length > Econ.MAP_MAX_ENTRIES, '활성 보호로 상한 초과 유지');
  assert.equal(Econ.markReturned(G, 'u1'), false, '31일 경과 후에도 워터마크로 재반환 차단');
  assert.equal(Econ.markReturned(G, 'u3'), true, '활성 uid3 은 아직 정상 반환 가능');
  // 활성 해제 후: 워터마크가 전진하며 상한까지 정리, 옛 uid 재반환 영구 차단
  G.customers = [];
  const r2 = Econ.pruneEconomyMaps(G);
  assert.equal(r2.retWm, 7);
  assert.equal(Object.keys(G.inv.returned).length, Econ.MAP_MAX_ENTRIES);
  assert.equal(Econ.markReturned(G, 'u1'), false);
  assert.equal(Econ.markReturned(G, 'u4'), false, '정리된 uid 재반환 차단');
  assert.equal(Econ.markReturned(G, 'u5006'), false, '보존된 최신 uid 도 중복 반환 차단');
});

/* ---------------- TC-R3-07: 기존 V2 세이브 마이그레이션 ---------------- */
test('TC-R3-07 기존 V2 세이브 마이그레이션: txWatermark 미보유·숫자 1 혼재 → 0/0 초기화 후 정상 동작', () => {
  const legacyInv = {
    seq: 0, txSeq: 20, itemSeq: 0,
    txSeen: { 'pos-d1-5': { claimed: 1, day: 1 }, 'order-d1-9': 1 },
    returned: { u1: 1 }, overflow: {}, moves: [], cash: [], txLog: [],
    dayCashIn: 0, dayCashOut: 0, dayStartMoney: 50000,
  };
  const raw = JSON.stringify(saveBody({ day: 2, inv: legacyInv }));
  const st = new MemStorage({ k: raw });
  const r = Econ.readSaveWithRecovery(st, 'k');
  assert.equal(r.source, 'main');
  assert.equal(r.recovered, false);
  assert.equal(r.recoveryEpoch, 0);
  const G = GFromSave(r.data);
  assert.equal(G.inv.txWatermarkDay, 0, '0/0 초기화');
  assert.equal(G.inv.txWatermarkSeq, 0);
  assert.equal(G.inv.returnedWatermark, 0);
  assert.equal(G.inv.recoveryEpoch, 0);
  // 숫자 1 값(구세이브)도 동일하게 중복 차단
  assert.equal(Econ.claimTx(G, 'order-d1-9'), false);
  assert.equal(Econ.claimTx(G, 'pos-d1-5'), false);
  assert.equal(Econ.claimTx(G, 'pos-d2-21'), true, '신규 거래 정상 통과');
  // hydrateInv 는 입력을 변조하지 않는다
  assert.equal(legacyInv.txSeen['order-d1-9'], 1);
  // 정리 정상 동작(오류 없음)
  G.day = 32;
  const pr = Econ.pruneEconomyMaps(G);
  assert.equal(pr.txRemoved, 3);
  assert.equal(G.inv.txWatermarkDay, 2);
  assert.equal(G.inv.txWatermarkSeq, 21);
  assert.equal(Econ.claimTx(G, 'pos-d1-5'), false);
});

/* ---------------- TC-R3-08: 영구키 상한 가드 ---------------- */
test('TC-R3-08 영구키 상한 가드: 개별 키 전량 보존, 상한 도달 후 비VIP 신규만 fail-closed', () => {
  const G = { day: 3, time: 12, rewards: {} };
  for (let i = 0; i < Econ.PERMANENT_MAX_ENTRIES; i++) {
    const r = Econ.claimRewardKey(G, (i % 2) ? `quest:q${i}` : `rank:r${i}`);
    assert.equal(r.ok, true);
  }
  assert.equal(Econ.PERMANENT_MAX_ENTRIES, 2000);
  assert.equal(Object.keys(G.rewards).length, Econ.PERMANENT_MAX_ENTRIES);
  // 상한 도달 후 비VIP 신규 키는 fail-closed + 개수 증가 없음
  const blocked = Econ.claimRewardKey(G, 'quest:q-new');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'permanent_cap');
  assert.equal(Object.keys(G.rewards).length, Econ.PERMANENT_MAX_ENTRIES);
  assert.equal(G.rewardCapBlocked, 1);
  // 기존 개별 키는 전부 보존·중복 차단(archivedCount 압축 폐기 확인)
  assert.equal(Econ.claimRewardKey(G, 'quest:q1').reason, 'duplicate');
  assert.equal(Econ.claimRewardKey(G, 'rank:r0').reason, 'duplicate');
  assert.ok(G.rewards['quest:q1'] !== undefined);
  assert.ok(G.rewards['rank:r0'] !== undefined);
  assert.equal(G.rewards.archivedCount, undefined, '압축 카운터 없음');
});

/* ---------------- TC-R3-09: 장기 활성 정체 + 후속 완료 ID 재호출 (신규 반례) ---------------- */
test('TC-R3-09 장기 활성 정체: DAY 1 seq 1 미완료 + DAY 35까지 5,005건 완료 후 워터마크 0 정체, 후속 완료 ID 전부 차단', () => {
  const G = makeG(0);
  G.day = 1;
  const stuck = 'pos-d1-1';
  assert.equal(Econ.claimTx(G, stuck), true);
  G.customers.push({ _payTxId: stuck });   // 진행 중 결제로 activeTxIds 보호
  G.day = 35;
  for (let i = 2; i <= 5006; i++) {
    assert.equal(Econ.claimTx(G, `pos-d35-${i}`), true);
    if (i === 2) assert.equal(Econ.claimTx(G, 'pos-d35-2', 'cash'), true);   // 완료 거래의 현금 part 기록
  }
  G.inv.txSeq = 5006;
  const r = Econ.pruneEconomyMaps(G);
  assert.equal(r.wmDay, 0, '워터마크 0 정체');
  assert.equal(r.wmSeq, 0);
  assert.equal(r.txRemoved, 0, '워터마크 초과 완료 거래는 상한 초과여도 삭제 금지(예외 보존)');
  assert.equal(Object.keys(G.inv.txSeen).length, 5006, '5000 상한 초과 상태로 전량 보존');
  // 후속 완료 ID(seq 2~5006) 재호출 — 전부 false 차단 + 원장·잔고 변동 0
  for (let i = 2; i <= 5006; i++) assert.equal(Econ.claimTx(G, `pos-d35-${i}`), false, `pos-d35-${i} 재실행 차단`);
  assert.equal(Econ.claimTx(G, 'pos-d35-2'), false);
  assert.equal(Econ.recordCash(G, 'pos_sale', 1000, '결제', 'pos-d35-2'), 0, '이미 기록된 현금 part 재기록 차단');
  assert.equal(Econ.applyCash(G, 'pos_sale', 1000, '결제', 'pos-d35-2'), 0);
  assert.equal(G.money, 0);
  assert.equal(G.inv.cash.length, 0);
  // 신규 거래는 계속 정상 통과
  const fresh = Econ.nextTxId(G, 'pos');
  assert.equal(fresh, 'pos-d35-5007');
  assert.equal(Econ.claimTx(G, fresh), true);
});

/* ---------------- TC-R3-10: 영구키 상한 도달 후 기존 키 재호출 (신규 반례) ---------------- */
test('TC-R3-10 영구키 상한 도달 후 기존 vip-service:* / quest:* 키 재호출은 계속 false 차단', () => {
  const G = { day: 5, time: 20, rewards: { 'vip-service:vip-d1-1': { day: 1, at: 1 }, 'vip-complete:vip-d1-1': { day: 1, at: 1 }, 'quest:q0': { day: 1, at: 1 } } };
  let n = Object.keys(G.rewards).length;
  for (let i = 0; n < Econ.PERMANENT_MAX_ENTRIES; i++, n++) assert.equal(Econ.claimRewardKey(G, 'rank:r' + i).ok, true);
  assert.equal(Object.keys(G.rewards).length, Econ.PERMANENT_MAX_ENTRIES);
  for (const k of ['vip-service:vip-d1-1', 'vip-complete:vip-d1-1', 'quest:q0', 'rank:r0']) {
    const r = Econ.claimRewardKey(G, k);
    assert.equal(r.ok, false, k + ' 재호출 차단');
    assert.equal(r.reason, 'duplicate');
  }
  // 상한 도달 후에도 정상 신규 VIP 보상 키는 지급 허용(개별 보존)
  const vipNew = Econ.claimRewardKey(G, 'vip-complete:vip-d5-2001');
  assert.equal(vipNew.ok, true);
  assert.equal(Econ.claimRewardKey(G, 'vip-complete:vip-d5-2001').reason, 'duplicate', '동일 VIP 키 재지급은 영구 차단');
  assert.equal(Object.keys(G.rewards).length, Econ.PERMANENT_MAX_ENTRIES + 1);
});

/* ---------------- TC-R3-11: -prev 백업 복구 세대 격리 (신규 반례) ---------------- */
test('TC-R3-11 -prev 백업 복구 세대 격리: 일반 저장은 saveRev만, 롤백에만 recoveryEpoch 격상·구 세대 재시도 차단', () => {
  const st = new MemStorage();
  // 정상 저장 10회: saveRev 만 1→10, recoveryEpoch 는 0 유지
  for (let rev = 1; rev <= 10; rev++) {
    const w = Econ.writeSaveSafely(st, 'k', saveBody({ day: 3, saveRev: rev, inv: { txSeq: 30 + rev * 3 } }), { backupKey: 'k-bk' });
    assert.equal(w.ok, true);
    assert.equal(w.saveRev, rev);
    assert.equal(w.recoveryEpoch, 0, '일반 저장은 recoveryEpoch 를 올리지 않는다');
  }
  const meta10 = Econ.readTxMeta(st, 'k');
  assert.equal(meta10.saveRev, 10);
  assert.equal(meta10.recoveryEpoch, 0);
  assert.equal(meta10.latestSeq, 60);
  // 시나리오: 최신 saveRev 10(main, txSeq 60) · -prev 는 saveRev 8(txSeq 50)
  const prev8 = saveBody({ day: 3, saveRev: 8, inv: { txSeq: 50 } });
  st.setItem('k-prev', JSON.stringify(prev8));
  st.setItem('k', '{corrupt-main');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  assert.equal(r.recoveryEpoch, 1, 'latestEpoch(0) + 1 로 격상');
  assert.equal(r.data.saveRev, 10, '복구본 saveRev 는 최신 리비전으로 연속');
  assert.equal(r.data.inv.txSeq, 60, 'txSeq = max(restored 50, latestSeq 60)');
  const G = GFromSave(r.data);
  // 롤백 이전 세대(epoch 0) 재시도 컨텍스트는 차단
  assert.equal(Econ.claimTx(G, 'pos-d3-61', null, { epoch: 0 }), false, '이전 세대 재시도 차단');
  assert.equal(G.inv.staleTxBlocked, 1);
  // 현재 세대(epoch 1)는 정상 통과
  assert.equal(Econ.claimTx(G, 'pos-d3-61', null, { epoch: 1 }), true);
  // 복구 후 일반 저장(saveRev 11, epoch 1) → main 정상 로드는 epoch 유지
  const after = saveBody({ day: 4, money: 999, saveRev: 11, recoveryEpoch: 1, inv: { txSeq: 70, recoveryEpoch: 1 } });
  assert.equal(Econ.writeSaveSafely(st, 'k', after, { backupKey: 'k-bk' }).ok, true);
  const okMain = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(okMain.recovered, false);
  assert.equal(okMain.recoveryEpoch, 1, '일반 로드는 epoch 를 올리지 않는다');
  assert.equal(okMain.saveRev, 11);
  // 두 번째 롤백 → latestEpoch(1) + 1 = 2
  st.setItem('k', '{broken-again');
  const r2 = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r2.recovered, true);
  assert.equal(r2.recoveryEpoch, 2, '두 번째 롤백은 2 로 격상');
  assert.equal(r2.data.inv.txSeq, 70);
});

/* ---------------- TC-R3-12: 일반 저장 후 활성 거래 정상 유지 (GPT 추가) ---------------- */
test('TC-R3-12 일반 저장 후 활성 거래 정상 유지: saveRev만 증가, epoch 0 컨텍스트가 저장 후에도 완료 가능', () => {
  const st = new MemStorage();
  const G = makeG(50000);
  G.day = 2; G.inv.txSeq = 10;
  // 진행 중 발주 — epoch 0 바인딩
  const oid = Econ.nextTxId(G, 'order');
  const oEpoch = Econ.currentRecoveryEpoch(G);
  assert.equal(oEpoch, 0);
  assert.equal(Econ.claimTx(G, oid, null, { epoch: oEpoch }), true);
  assert.equal(Econ.applyCash(G, 'order', -1000, '발주', oid, { epoch: oEpoch }), -1000);
  G.orders.push({ id: oid, productId: 'handcream', epoch: oEpoch });
  // 일반 저장 — saveRev 1, recoveryEpoch 0 유지
  const w = Econ.writeSaveSafely(st, 'k', saveBody({ day: 2, saveRev: 1, recoveryEpoch: 0, orders: G.orders, inv: { ...G.inv } }), { backupKey: 'k-bk' });
  assert.equal(w.ok, true);
  assert.equal(w.saveRev, 1);
  assert.equal(w.recoveryEpoch, 0, '일반 저장 후에도 recoveryEpoch 불변');
  const meta = Econ.readTxMeta(st, 'k');
  assert.equal(meta.saveRev, 1);
  assert.equal(meta.recoveryEpoch, 0);
  assert.equal(meta.latestSeq, 11);
  // 저장 직후에도 현재 활성 거래 컨텍스트(epoch 0)가 그대로 유효 — 완료 part 통과
  assert.equal(Econ.currentRecoveryEpoch(G), 0);
  assert.equal(Econ.claimTx(G, oid, 'delivered', { epoch: oEpoch }), true, '일반 저장 후 활성 거래 정상 유지');
  assert.equal(Econ.claimTx(G, oid, 'delivered', { epoch: oEpoch }), false, '완료분 재지급은 차단');
  // main 정상 로드도 epoch 를 올리지 않는다
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, false);
  assert.equal(r.recoveryEpoch, 0);
  const G2 = GFromSave(r.data);
  assert.equal(G2.orders[0].epoch, 0);
  assert.equal(Econ.claimTx(G2, oid, 'delivered', { epoch: 0 }), true, '재로드 후에도 활성 주문이 정상 완료 가능');
});

/* ---------------- TC-R3-13: 복구 시 활성 주문 재바인딩·stale 콜백 차단 (GPT 추가) ---------------- */
test('TC-R3-13 복구 시 활성 주문 재바인딩·stale 콜백 차단: 활성 주문·VIP·미완료 part 는 새 epoch, 구 epoch 재시도는 차단', () => {
  const st = new MemStorage();
  const inv = baseInv({
    txSeq: 20,
    txSeen: { 'order-d4-12': { claimed: 1, day: 4 }, 'pos-d4-11': { claimed: 1, day: 4, cash: 1 } },
  });
  const body = saveBody({
    day: 4, saveRev: 4, inv,
    orders: [{ id: 'order-d4-12', productId: 'handcream', boothId: 'bo_lum', remaining: 8, retry: 0 }],
    vipShopper: { uid: 'vip-d4-2', txId: 'vip-d4-13', wants: [{ pid: 'handcream', price: 100, delivered: false }] },
  });
  assert.equal(Econ.writeSaveSafely(st, 'k', body, { backupKey: 'k-bk' }).ok, true);
  assert.equal(Econ.writeSaveSafely(st, 'k', saveBody({ day: 5, saveRev: 5, inv: { txSeq: 30 } }), { backupKey: 'k-bk' }).ok, true);
  st.setItem('k', '{broken-json');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.recoveryEpoch, 1);
  // 활성 거래 재바인딩 실측
  assert.equal(r.data.orders[0].id, 'order-d4-12');
  assert.equal(r.data.orders[0].epoch, 1, '활성 주문이 새 epoch 로 재바인딩');
  assert.equal(r.data.vipShopper.txEpoch, 1, '진행 중 VIP tx 재바인딩');
  assert.equal(r.data.inv.txSeen['order-d4-12'].epoch, 1);
  assert.equal(r.data.inv.txSeen['order-d4-12'].rebound, 1);
  assert.equal(r.data.inv.txSeen['pos-d4-11'].epoch, 1, '미완료 part 거래 재바인딩');
  assert.equal(r.rebound.orders, 1);
  assert.equal(r.rebound.vipTx, 1);
  assert.equal(r.txSeqBumped.after, 30);
  const G = GFromSave(r.data);
  const curEpoch = Econ.currentRecoveryEpoch(G);
  assert.equal(curEpoch, 1);
  // stale 콜백(구 epoch 0)은 차단 + 카운터 증가
  assert.equal(Econ.claimTx(G, 'order-d4-12', 'cash', { epoch: 0 }), false, 'stale 콜백 차단');
  assert.equal(Econ.claimTx(G, 'vip-d4-13', 'cash', { epoch: 0 }), false);
  assert.equal(G.inv.staleTxBlocked, 2);
  // 재바인딩된 활성 거래는 새 epoch 로 정상 완료(완료분 재지급은 계속 차단)
  assert.equal(Econ.claimTx(G, 'order-d4-12', 'cash', { epoch: curEpoch }), true, '재바인딩된 활성 주문 정상 완료');
  assert.equal(Econ.claimTx(G, 'order-d4-12', 'cash', { epoch: curEpoch }), false, '완료분 재지급 차단');
  assert.equal(Econ.claimTx(G, 'vip-d4-13', 'cash', { epoch: curEpoch }), true, '재바인딩된 VIP tx 정상 완료');
  assert.equal(Econ.claimTx(G, 'pos-d4-11', 'cash', { epoch: curEpoch }), false, '이미 완료된 part 는 재지급 차단');
  // 새 거래: 구 epoch 컨텍스트는 차단, 현재 epoch 는 통과
  const nid = Econ.nextTxId(G, 'pos');
  assert.equal(nid, 'pos-d4-31');
  assert.equal(Econ.claimTx(G, nid, null, { epoch: 0 }), false);
  assert.equal(Econ.claimTx(G, nid, null, { epoch: curEpoch }), true);
});

/* ---------------- TC-R3-14: 정상 VIP 2,000건 초과 정상 지급+중복 차단 (GPT 추가) ---------------- */
test('TC-R3-14 정상 VIP 2,000건 초과: 신규 VIP 보상은 정상 지급, 동일 키 재지급은 영구 차단, 비VIP 신규는 차단', () => {
  const G = { day: 20, time: 5, rewards: {} };
  for (let i = 0; i < 2000; i++) {
    const r = Econ.claimRewardKey(G, `vip-service:vip-d${1 + (i % 19)}-${i + 1}`);
    assert.equal(r.ok, true);
  }
  assert.equal(Object.keys(G.rewards).length, 2000);
  // 2,000건 초과 — 정상 신규 VIP 보상 3종 모두 정상 지급
  assert.equal(Econ.claimRewardKey(G, 'vip-complete:vip-d20-2001').ok, true);
  assert.equal(Econ.claimRewardKey(G, 'vip-service:vip-d20-2001').ok, true);
  assert.equal(Econ.claimRewardKey(G, 'vip-unlock:goldPlanter').ok, true);
  assert.equal(Object.keys(G.rewards).length, 2003);
  // 동일 키 재지급은 영구 차단
  assert.equal(Econ.claimRewardKey(G, 'vip-complete:vip-d20-2001').reason, 'duplicate');
  assert.equal(Econ.claimRewardKey(G, 'vip-service:vip-d20-2001').reason, 'duplicate');
  assert.equal(Econ.claimRewardKey(G, 'vip-unlock:goldPlanter').reason, 'duplicate');
  // 비정상 비VIP 신규 키는 fail-closed
  const b = Econ.claimRewardKey(G, 'quest:q-after-2000');
  assert.equal(b.ok, false);
  assert.equal(b.reason, 'permanent_cap');
  assert.equal(G.rewards['quest:q-after-2000'], undefined);
  // 기존 개별 키 전량 보존
  assert.ok(G.rewards['vip-service:vip-d1-1'] !== undefined);
});

/* ---------------- TC-R3-15: 메타/본문 쓰기 실패 시 안전 중단 (GPT 추가) ---------------- */
test('TC-R3-15 메타/본문 쓰기 실패 시 안전 중단: 예외 삼킴·상태 플래그 반환·기존 저장본 유지', () => {
  const st = new QuotaStorage({}, []);
  const v3 = saveBody({ day: 8, saveRev: 3, inv: { txSeq: 15 } });
  assert.equal(Econ.writeSaveSafely(st, 'k', v3, { backupKey: 'k-bk' }).ok, true);
  const mainBefore = st.getItem('k');
  const prevBefore = st.getItem('k-prev');
  const metaBefore = st.getItem(Econ.txMetaKey('k'));
  // (a) 메타 쓰기 실패 → 본문·prev 미변경, 명시적 오류 반환
  st.fail = true; st.failKeys = [Econ.txMetaKey('k')];
  const wMeta = Econ.writeSaveSafely(st, 'k', saveBody({ day: 9, saveRev: 4, inv: { txSeq: 16 } }), { backupKey: 'k-bk' });
  assert.equal(wMeta.ok, false);
  assert.equal(wMeta.reason, 'meta_storage');
  assert.equal(wMeta.metaWritten, false);
  assert.equal(st.getItem('k'), mainBefore, '메타 실패 시 본문 미변경');
  assert.equal(st.getItem('k-prev'), prevBefore, '메타 실패 시 prev 미변경');
  assert.equal(st.getItem(Econ.txMetaKey('k')), metaBefore, '기존 메타 유지');
  // (b) 본문 쓰기 실패 → 기존 main 유지 + 메타 직전 상태로 롤백
  st.failKeys = ['k'];
  const wBody = Econ.writeSaveSafely(st, 'k', saveBody({ day: 9, saveRev: 4, inv: { txSeq: 16 } }), { backupKey: 'k-bk' });
  assert.equal(wBody.ok, false);
  assert.equal(wBody.reason, 'storage');
  assert.equal(st.getItem('k'), mainBefore, '본문 실패 시 기존 main 유지');
  assert.equal(st.getItem(Econ.txMetaKey('k')), metaBefore, '메타 롤백');
  // (c) 메타 손상 JSON → 예외 없이 null 처리, 정상 main 로드
  st.fail = false;
  st.setItem(Econ.txMetaKey('k'), '{broken-meta');
  assert.equal(Econ.readTxMeta(st, 'k'), null);
  const ok = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(ok.source, 'main');
  assert.equal(ok.data.day, 8);
  // (d) 복구 중 메타 쓰기 실패 → 복구 데이터 반환 + metaWriteFailed 플래그
  const st2 = new MemStorage();
  Econ.writeSaveSafely(st2, 'k', saveBody({ day: 1, saveRev: 1, inv: { txSeq: 5 } }), { backupKey: 'k-bk' });
  Econ.writeSaveSafely(st2, 'k', saveBody({ day: 1, saveRev: 2, inv: { txSeq: 6 } }), { backupKey: 'k-bk' });
  st2.setItem('k', '{broken');
  const origSet = st2.setItem.bind(st2);
  st2.setItem = (k, v) => { if (k === Econ.txMetaKey('k')) throw new Error('QuotaExceededError'); return origSet(k, v); };
  const rMeta = Econ.readSaveWithRecovery(st2, 'k', { backupKey: 'k-bk' });
  assert.equal(rMeta.recovered, true);
  assert.equal(rMeta.metaWriteFailed, true, '메타 실패 플래그 반환');
  assert.equal(rMeta.recoveryEpoch, 1);
  assert.equal(rMeta.data.inv.txSeq, 6);
});
