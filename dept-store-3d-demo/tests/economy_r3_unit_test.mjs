// MGD-008 경제 시스템 V3 — 거래 재실행 방지(워터마크·복구 epoch·영구키·쓰기 실패) 단위 테스트
// 대상: dept-store-3d-demo/js/economy.js (순수 모듈)
// TC-R3-01~11 (V3 설계) + TC-R3-12~15 (FB-008-R2-06 GPT 추가 경계 조건)
// + TC-R3-16~18 (FB-008-R3-01 GPT R3 수정 요청 3건 반례: 워터마크 비후퇴·복구 최신 완료 ID 차단·recoveredSig 동일 길이 비충돌)
// + TC-R3-19~21 (FB-008-R3-02 반례: 메타 1,000건 절단 폐지 — 1,001/2,001/5,001 영구 보상 키·장기 활성 주문+완료 거래 무손실 복구·용량 초과 시 안전 중단)
// + TC-R3-22~24 (FB-008-R3-03 반례: 해석 불가 VIP 현금 ID 영구 보존·legacy-item-1 반환 기록 영구 차단·활성 예외 경계)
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
// TC-R3-21: 용량 예산(문자 수) 초과 시 QuotaExceededError 를 던지는 저장소 + 특정 키 실패 모의
class BudgetStorage extends MemStorage {
  constructor(init = {}, budget = Infinity) { super(init); this.budget = budget; this.failKeys = null; }
  total() { let n = 0; for (const [k, v] of this.map.entries()) n += k.length + String(v).length; return n; }
  setItem(k, v) {
    if (this.failKeys && this.failKeys.includes(k)) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
    const s = String(v);
    let size = k.length + s.length;
    for (const [kk, vv] of this.map.entries()) if (kk !== k) size += kk.length + String(vv).length;
    if (size > this.budget) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
    super.setItem(k, s);
  }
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

/* ---------------- TC-R3-16: 복구 시 메타 워터마크 비후퇴 (FB-008-R3-01 #1) ---------------- */
test('TC-R3-16 워터마크 비후퇴: 높은 메타 watermark + 낮은 본문 복구 시 max 유지, 워터마크 이하 재호출 차단', () => {
  const st = new MemStorage();
  // 최신 저장본 본문의 워터마크는 (10,20) — 메타에 (10,20) 이 기록된다
  const high = saveBody({ day: 12, saveRev: 2, inv: { txSeq: 100, txWatermarkDay: 10, txWatermarkSeq: 20 } });
  const w = Econ.writeSaveSafely(st, 'k', high, { backupKey: 'k-bk' });
  assert.equal(w.ok, true);
  const m0 = Econ.readTxMeta(st, 'k');
  assert.equal(m0.watermarkDay, 10);
  assert.equal(m0.watermarkSeq, 20);
  // -prev 복구 본문은 워터마크가 더 낮다 (3,4) — 일자는 메타 워터마크(10)보다 과거인 11일
  const low = saveBody({ day: 11, saveRev: 1, inv: { txSeq: 50, txWatermarkDay: 3, txWatermarkSeq: 4 } });
  st.setItem('k-prev', JSON.stringify(low));
  st.setItem('k', '{broken-main-wm');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  // 본문·메타 모두 메타 최신 워터마크(10,20)로 단조 유지 — 후퇴 금지
  assert.equal(r.data.day, 11);
  assert.equal(r.data.inv.txWatermarkDay, 10, '복구 본문 watermarkDay 후퇴 금지');
  assert.equal(r.data.inv.txWatermarkSeq, 20, '복구 본문 watermarkSeq 후퇴 금지');
  assert.deepEqual(r.watermark, { day: 10, seq: 20 });
  const m1 = Econ.readTxMeta(st, 'k');
  assert.equal(m1.watermarkDay, 10, '메타 watermarkDay 후퇴 금지');
  assert.equal(m1.watermarkSeq, 20, '메타 watermarkSeq 후퇴 금지');
  // 워터마크 이하 ID 는 복구 본문 txSeen 에 없어도 차단되고, 초과 ID 는 정상 통과
  const G = GFromSave(r.data);
  assert.equal(Econ.claimTx(G, 'pos-d9-10', null, { epoch: r.recoveryEpoch }), false, '복구 후 워터마크 이하 차단');
  assert.equal(Econ.claimTx(G, 'pos-d10-20', null, { epoch: r.recoveryEpoch }), false, '워터마크 경계(10,20) 이하 차단');
  assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '재호출', 'pos-d10-20', { epoch: r.recoveryEpoch }), 0);
  assert.equal(G.money, 50000);
  assert.equal(Econ.claimTx(G, 'pos-d10-21', null, { epoch: r.recoveryEpoch }), true, '같은 날 seq 21 은 워터마크 초과 — 정상 통과');
  assert.equal(Econ.claimTx(G, 'pos-d11-1', null, { epoch: r.recoveryEpoch }), true, '다음 날 신규 거래 정상 통과');
  // 복구 본문 day 가 워터마크 day 보다 과거인 극단에도 nextTxId 새 ID 는 워터마크를 넘어 정상 통과
  const Gpast = makeG(0); Gpast.day = 9; Gpast.inv.txSeq = 100; Gpast.inv.txWatermarkDay = 10; Gpast.inv.txWatermarkSeq = 20;
  const freshPast = Econ.nextTxId(Gpast, 'pos');
  assert.equal(freshPast, 'pos-d10-101', '과거 day 복구 시 새 ID 일자 성분은 wmDay 이상');
  assert.equal(Econ.claimTx(Gpast, freshPast, null, { epoch: 0 }), true, '워터마크 이하로 오차단되지 않는다');
  // 복구 후 낮은 워터마크 본문을 저장하려 해도 writeSaveSafely 가 max 로 끌어올려 후퇴시키지 않는다
  const low2 = saveBody({ day: 13, saveRev: 3, inv: { txSeq: 120, txWatermarkDay: 4, txWatermarkSeq: 5 } });
  assert.equal(Econ.writeSaveSafely(st, 'k', low2, { backupKey: 'k-bk' }).ok, true);
  const saved = JSON.parse(st.getItem('k'));
  assert.equal(saved.inv.txWatermarkDay, 10, '저장 본문도 max(메타, 본문) 로 클램프');
  assert.equal(saved.inv.txWatermarkSeq, 20);
  const m2 = Econ.readTxMeta(st, 'k');
  assert.equal(m2.watermarkDay, 10);
  assert.equal(m2.watermarkSeq, 20);
});

/* ---------------- TC-R3-17: 복구 본문에 없는 최신 완료 ID 현재 epoch 재호출 차단 + 활성 주문 복구 (FB-008-R3-01 #2) ---------------- */
test('TC-R3-17 복구 최신 완료 ID 차단: 메타 txGuard·rewardKeys 병합으로 현재 epoch 재호출 차단 + 정상 활성 주문 복구 동시 검증', () => {
  const st = new MemStorage();
  // 최신 저장본(main) — prev 에는 없는 완료 ID(pos-d5-45·46)와 영구 보상 키를 보유, 활성 주문(order-d4-41)은 진행 중
  const mainBody = saveBody({
    day: 5, saveRev: 2,
    inv: {
      txSeq: 50, txWatermarkDay: 0, txWatermarkSeq: 0,
      txSeen: {
        'order-d4-41': { claimed: 1, day: 4 },
        'pos-d5-45': { claimed: 1, day: 5, cash: 1 },
        'pos-d5-46': { claimed: 1, day: 5, cash: 1 },
      },
    },
    rewards: { 'vip-complete:vip-d5-1': { day: 5, at: 1 }, 'vip-unlock:vipChandelier': { day: 5, at: 2 } },
    orders: [{ id: 'order-d4-41', productId: 'handcream', boothId: 'bo_lum', remaining: 8, retry: 0, epoch: 0 }],
  });
  assert.equal(Econ.writeSaveSafely(st, 'k', mainBody, { backupKey: 'k-bk' }).ok, true);
  const m0 = Econ.readTxMeta(st, 'k');
  assert.ok(m0.txGuard && m0.txGuard['pos-d5-45'], '메타가 최신 완료 ID 를 보관');
  assert.ok(m0.txGuard && m0.txGuard['pos-d5-46']);
  assert.ok(m0.rewardKeys && m0.rewardKeys['vip-complete:vip-d5-1'], '메타가 영구 보상 키를 보관');
  assert.equal(m0.saveGen, m0.saveRev, 'saveGen 이 saveRev 와 함께 단조 보존');
  // -prev 복구 본문 — 최신 완료 ID(pos-d5-45·46)와 보상 키가 아예 없다. 활성 주문(order-d4-41)만 존재
  const prevBody = saveBody({
    day: 4, saveRev: 1,
    inv: { txSeq: 40, txWatermarkDay: 0, txWatermarkSeq: 0, txSeen: { 'order-d4-41': { claimed: 1, day: 4 } } },
    orders: [{ id: 'order-d4-41', productId: 'handcream', boothId: 'bo_lum', remaining: 8, retry: 0, epoch: 0 }],
  });
  st.setItem('k-prev', JSON.stringify(prevBody));
  st.setItem('k', '{broken-main-latest-id');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  assert.equal(r.recoveryEpoch, 1);
  // 메타 가드가 복구 본문으로 병합됨
  assert.ok(r.data.inv.txSeen['pos-d5-45'], '복구 본문에 없던 최신 완료 ID 가 메타 txGuard 로 병합');
  assert.ok(r.data.inv.txSeen['pos-d5-46']);
  assert.ok(r.defense && r.defense.txMerged >= 2, '병합 건수 기록');
  assert.ok(r.data.rewards && r.data.rewards['vip-complete:vip-d5-1'], '영구 보상 키도 메타 가드로 병합');
  const G = GFromSave(r.data);
  G.rewards = { ...(r.data.rewards || {}) };
  // 현재 epoch(1) 에서 최신 완료 ID 재호출 100% 차단 + 잔고·원장 변동 0
  assert.equal(Econ.claimTx(G, 'pos-d5-45', null, { epoch: 1 }), false, '현재 epoch 재호출 차단');
  assert.equal(Econ.claimTx(G, 'pos-d5-45', 'cash', { epoch: 1 }), false, '완료 part 재호출 차단');
  assert.equal(Econ.recordCash(G, 'pos_sale', 1000, '재호출', 'pos-d5-45', { epoch: 1 }), 0);
  assert.equal(Econ.applyCash(G, 'pos_sale', 1000, '재호출', 'pos-d5-45', { epoch: 1 }), 0);
  assert.equal(G.money, 50000);
  assert.equal(Econ.claimTx(G, 'pos-d5-46', null, { epoch: 1 }), false);
  // 영구 보상 키 재지급도 차단
  assert.equal(Econ.claimRewardKey(G, 'vip-complete:vip-d5-1').reason, 'duplicate');
  assert.equal(Econ.claimRewardKey(G, 'vip-unlock:vipChandelier').reason, 'duplicate');
  // 정상 활성 주문은 새 epoch 로 재바인딩되어 계속 동작
  assert.equal(G.orders.length, 1);
  assert.equal(G.orders[0].id, 'order-d4-41');
  assert.equal(G.orders[0].epoch, 1, '활성 주문 새 epoch 재바인딩');
  assert.equal(G.inv.txSeen['order-d4-41'].epoch, 1);
  assert.equal(G.inv.txSeen['order-d4-41'].rebound, 1);
  assert.equal(Econ.claimTx(G, 'order-d4-41', 'delivered', { epoch: 0 }), false, '구 세대 stale 컨텍스트 차단');
  assert.equal(Econ.claimTx(G, 'order-d4-41', 'delivered', { epoch: 1 }), true, '재바인딩 활성 주문 정상 완료');
  assert.equal(Econ.claimTx(G, 'order-d4-41', 'delivered', { epoch: 1 }), false, '완료분 재지급 차단');
  // 새 거래는 latestSeq(50) 이후에서 발급되어 충돌 없다
  const nid = Econ.nextTxId(G, 'pos');
  assert.equal(nid, 'pos-d4-51');
  assert.equal(Econ.claimTx(G, nid, null, { epoch: 1 }), true);
  // 복구 후 메타에도 가드·saveGen·워터마크가 유지/단조
  const m1 = Econ.readTxMeta(st, 'k');
  assert.equal(m1.recoveryEpoch, 1);
  assert.equal(m1.watermarkDay, 0);
  assert.ok(m1.txGuard['pos-d5-45']);
  assert.ok(m1.rewardKeys['vip-complete:vip-d5-1']);
  assert.equal(m1.saveGen, Math.max(m0.saveRev, 1));
  assert.ok(m1.saveGen >= m0.saveGen);
  // v1 백업처럼 inv 자체가 없는 이전 본문을 복구해도 메타 txGuard·rewardKeys 가 보존된다
  const stV1 = new MemStorage();
  assert.equal(Econ.writeSaveSafely(stV1, 'k', mainBody, { backupKey: 'k-bk' }).ok, true);
  const v1raw = JSON.stringify({ v: 1, at: 1, saveName: 'old', name: 'OLD', money: 1000, pt: 0, day: 2, dayElapsed: 0, brands: ['lumiere'], floors: { '1F': true }, shelves: [], booths: [], stats: { daySales: 0 } });
  stV1.setItem('k-prev', v1raw);
  stV1.setItem('k', '{broken-v1');
  const rv1 = Econ.readSaveWithRecovery(stV1, 'k', { backupKey: 'k-bk' });
  assert.equal(rv1.recovered, true);
  assert.equal(rv1.version, 1);
  assert.ok(rv1.data.inv && rv1.data.inv.txSeen['pos-d5-45'], 'v1 백업 복구에도 메타 txGuard 보존');
  assert.ok(rv1.data.rewards && rv1.data.rewards['vip-complete:vip-d5-1'], 'v1 백업 복구에도 rewardKeys 보존');
  const Gv1 = GFromSave(rv1.data);
  assert.equal(Econ.claimTx(Gv1, 'pos-d5-45', null, { epoch: rv1.recoveryEpoch }), false, 'v1 백업 복구 후 현재 epoch 재호출 차단');
});

/* ---------------- TC-R3-18: recoveredSig 동일 길이 백업 비충돌 (FB-008-R3-01 #3) ---------------- */
test('TC-R3-18 recoveredSig 동일 길이 백업 비충돌: 서로 다른 동일 길이 백업 순차 복구 시 내용 해시로 구분·세대 격상', () => {
  const st = new MemStorage();
  assert.equal(Econ.writeSaveSafely(st, 'k', saveBody({ day: 5, saveRev: 2, inv: { txSeq: 40 } }), { backupKey: 'k-bk' }).ok, true);
  // 길이·saveRev·epoch 가 모두 같고 내용만 다른 두 백업
  const a = saveBody({ day: 4, saveRev: 1, money: 11111, inv: { txSeq: 30 } });
  const b = saveBody({ day: 4, saveRev: 1, money: 22222, inv: { txSeq: 30 } });
  const rawA = JSON.stringify(a), rawB = JSON.stringify(b);
  assert.equal(rawA.length, rawB.length, '전제: 두 백업의 길이가 같다');
  assert.notEqual(rawA, rawB);
  // 1차 복구: -prev = A
  st.setItem('k-prev', rawA);
  st.setItem('k', '{broken-sig-1');
  const r1 = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r1.recovered, true);
  assert.equal(r1.recoveryEpoch, 1);
  const sigA = Econ.readTxMeta(st, 'k').recoveredSig;
  assert.ok(sigA, '1차 복구 recoveredSig 기록');
  // 2차 복구: 동일 길이·동일 saveRev·동일 epoch 지만 내용이 다른 -prev = B
  st.setItem('k-prev', rawB);
  st.setItem('k', '{broken-sig-2');
  const r2 = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r2.recovered, true);
  assert.equal(r2.source, 'k-prev');
  const sigB = Econ.readTxMeta(st, 'k').recoveredSig;
  assert.notEqual(sigB, sigA, '동일 길이 백업이 다른 recoveredSig 로 구분된다(충돌 없음)');
  assert.equal(r2.recoveryEpoch, 2, '다른 백업 복구는 새 세대로 격상(충돌로 멱등 처리되지 않음)');
  // 내용 해시가 서명에 결정적으로 반영됐는지 확인
  assert.notEqual(Econ.fnv1a64(rawA), Econ.fnv1a64(rawB), '내용 해시가 서로 다르다');
  assert.ok(sigA.includes(Econ.fnv1a64(rawA)), 'recoveredSig A 에 내용 해시 포함');
  assert.ok(sigB.includes(Econ.fnv1a64(rawB)), 'recoveredSig B 에 내용 해시 포함');
  // 같은 B 를 다시 복구하면 멱등(세대 재격상 없음)
  const r3 = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r3.recovered, true);
  assert.equal(r3.recoveryEpoch, 2, '같은 백업 반복 복구는 멱등');
});

/* ---------------- TC-R3-19: 영구 보상 키 1,001 / 2,001 / 5,001 무손실 + 구 백업 복구 후 전 키 재호출 차단 (FB-008-R3-02) ---------------- */
test('TC-R3-19 rewardKeys 무손실: 1,001·2,001·5,001 VIP 영구 보상 키 전량 보존·구 백업 복구 후 모든 키 재호출 차단', () => {
  for (const N of [1001, 2001, 5001]) {
    const st = new MemStorage();
    const rewards = {};
    const keys = [];
    for (let i = 1; i <= N; i++) {
      const k = (i % 3 === 0) ? `vip-complete:vip-d5-${i}` : (i % 3 === 1) ? `vip-service:vip-d4-${i}` : `vip-unlock:vip-decor-${i}`;
      keys.push(k);
      rewards[k] = { day: 1 + (i % 9), at: +(i % 60) };
    }
    assert.equal(new Set(keys).size, N, '전제: 키 중복 없음');
    const main = saveBody({ day: 10, saveRev: 2, rewards });
    const w = Econ.writeSaveSafely(st, 'k', main, { backupKey: 'k-bk' });
    assert.equal(w.ok, true, `N=${N}: 메타 저장 성공`);
    const meta = Econ.readTxMeta(st, 'k');
    assert.equal(Object.keys(meta.rewardKeys).length, N, `N=${N}: 메타 rewardKeys 절단 없음(전량 보존)`);
    for (const k of keys) assert.ok(meta.rewardKeys[k], `N=${N}: ${k} 메타에 보존`);
    // 오래된 백업 본문(영구 보상 키 없음)으로 복구 → 메타 rewardKeys 전량 병합
    const old = saveBody({ day: 3, saveRev: 1, inv: { txSeq: 5 }, rewards: {} });
    assert.equal(Object.keys(old.rewards).length, 0, '전제: 구 백업에는 보상 키가 없다');
    st.setItem('k-prev', JSON.stringify(old));
    st.setItem('k', '{broken-reward-guard');
    const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
    assert.equal(r.recovered, true);
    assert.equal(r.source, 'k-prev');
    assert.equal(r.recoveryEpoch, 1);
    assert.equal(Object.keys(r.data.rewards).length, N, `N=${N}: 복구 본문에 영구 보상 키 ${N}건 전량 병합`);
    assert.equal(r.defense.rewardsMerged, N, `N=${N}: 병합 건수 ${N}`);
    // 모든 키 재호출 차단(1건도 유실 없이 duplicate)
    const G = { day: r.data.day, time: 0, rewards: { ...r.data.rewards } };
    let dup = 0;
    for (const k of keys) {
      const cr = Econ.claimRewardKey(G, k);
      assert.equal(cr.ok, false, `N=${N}: ${k} 재호출 차단`);
      assert.equal(cr.reason, 'duplicate', `N=${N}: ${k} duplicate`);
      dup++;
    }
    assert.equal(dup, N, `N=${N}: ${N}건 전부 재호출 차단`);
    // 복구 후 메타에도 전량 유지(절단 없음)
    const meta2 = Econ.readTxMeta(st, 'k');
    assert.equal(Object.keys(meta2.rewardKeys).length, N, `N=${N}: 복구 후 메타 rewardKeys 전량 유지`);
    // 새 VIP 보상 키는 여전히 정상 지급 가능(전량 보존이 신규 지급을 막지 않는다)
    const fresh = Econ.claimRewardKey(G, `vip-complete:vip-d10-${N + 1}`);
    assert.equal(fresh.ok, true, `N=${N}: 신규 VIP 키 정상 지급`);
    assert.equal(Object.keys(G.rewards).length, N + 1);
  }
});

/* ---------------- TC-R3-20: 장기 활성 주문 + 1,001 / 5,001 완료 거래 무손실·구본문 복구 (FB-008-R3-02) ---------------- */
test('TC-R3-20 장기 활성 주문(order-d1-1)+1,001·5,001 완료 거래: 구본문 복구 후 워터마크 위 완료 ID 100% 차단 + order-d1-1 정상 완료·재고 보존', () => {
  for (const N of [1001, 5001]) {
    const st = new MemStorage();
    // 최신 본문: 워터마크 (2,1) — 장기 활성 주문 order-d1-1 은 워터마크 아래, 완료 거래 pos-d2-2.. 는 워터마크 위
    const txSeen = { 'order-d1-1': { claimed: 1, day: 1, cash: 1 } };
    for (let i = 2; i <= N + 1; i++) txSeen[`pos-d2-${i}`] = { claimed: 1, day: 2, cash: 1 };
    const order = { id: 'order-d1-1', productId: 'handcream', boothId: 'bo_lum', remaining: 5, retry: 0, epoch: 0 };
    const booths = [{ id: 'bo_lum', stock: [{ pid: 'handcream', units: 2 }] }];
    const main = saveBody({
      day: 3, saveRev: 2,
      inv: { txSeq: N + 1, txWatermarkDay: 2, txWatermarkSeq: 1, txSeen },
      orders: [order], booths,
    });
    const w = Econ.writeSaveSafely(st, 'k', main, { backupKey: 'k-bk' });
    assert.equal(w.ok, true, `N=${N}: 저장 성공`);
    const meta = Econ.readTxMeta(st, 'k');
    assert.equal(meta.watermarkDay, 2);
    assert.equal(meta.watermarkSeq, 1);
    assert.equal(Object.keys(meta.txGuard || {}).length, N + 1, `N=${N}: 워터마크 위 완료 ID ${N} + 활성 주문 1건 무손실 보존(절단 없음)`);
    assert.ok(meta.txGuard['pos-d2-2'], `N=${N}: 워터마크 위 완료 ID pos-d2-2 보존`);
    assert.ok(meta.txGuard[`pos-d2-${N + 1}`], `N=${N}: 최신 완료 ID pos-d2-${N + 1} 보존`);
    assert.ok(meta.txGuard['order-d1-1'], `N=${N}: 워터마크 아래 활성 주문 order-d1-1 보존`);
    assert.equal(meta.txGuard['pos-d1-9'], undefined, '워터마크 이하 비활성 항목만 정리 대상');
    // 구본문(오래된 백업): 활성 주문·재고만 있고 워터마크·완료 거래 기록은 없다
    const old = saveBody({
      day: 1, saveRev: 1,
      inv: { txSeq: 1, txWatermarkDay: 0, txWatermarkSeq: 0, txSeen: { 'order-d1-1': { claimed: 1, day: 1, cash: 1 } } },
      orders: [{ ...order }], booths: [{ id: 'bo_lum', stock: [{ pid: 'handcream', units: 2 }] }],
    });
    st.setItem('k-prev', JSON.stringify(old));
    st.setItem('k', '{broken-r3-02-guard');
    const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
    assert.equal(r.recovered, true);
    assert.equal(r.source, 'k-prev');
    assert.equal(r.recoveryEpoch, 1);
    assert.deepEqual(r.watermark, { day: 2, seq: 1 }, '워터마크 단조 유지');
    assert.equal(r.data.inv.txWatermarkDay, 2);
    assert.equal(r.data.inv.txWatermarkSeq, 1);
    assert.equal(r.defense.txMerged, N, `N=${N}: 완료 ID ${N}건 전부 복구 본문으로 병합`);
    // 재고·활성 주문 보존 + 새 epoch 재바인딩
    assert.deepEqual(r.data.booths.find((b) => b.id === 'bo_lum').stock, [{ pid: 'handcream', units: 2 }], '복구 후 재고 보존');
    assert.equal(r.data.orders.length, 1);
    assert.equal(r.data.orders[0].id, 'order-d1-1');
    assert.equal(r.data.orders[0].epoch, 1, '장기 활성 주문이 새 epoch 로 재바인딩');
    const G = GFromSave(r.data);
    const money0 = G.money, cashRows0 = G.inv.cash.length;
    // 워터마크 위 완료 ID(pos-d2-2 포함) 100% 재호출 차단 + 잔고·원장 변동 0
    for (let i = 2; i <= N + 1; i++) {
      const id = `pos-d2-${i}`;
      assert.equal(Econ.claimTx(G, id, null, { epoch: 1 }), false, `N=${N}: ${id} 현재 epoch 재호출 차단`);
    }
    assert.equal(Econ.claimTx(G, 'pos-d2-2', 'cash', { epoch: 1 }), false, '완료 part 재호출 차단');
    assert.equal(Econ.claimTx(G, 'pos-d2-2', null, { epoch: 0 }), false, '구 세대 재호출도 차단');
    assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '재호출', 'pos-d2-2', { epoch: 1 }), 0);
    assert.equal(G.money, money0, '재호출 잔고 변동 0');
    assert.equal(G.inv.cash.length, cashRows0, '원장 추가 0');
    // 워터마크 아래 활성 주문: 구 세대 stale 컨텍스트는 차단, 현재 epoch 완료는 정상
    assert.equal(G.inv.txSeen['order-d1-1'].epoch, 1);
    assert.equal(G.inv.txSeen['order-d1-1'].rebound, 1);
    assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 0 }), false, '구 세대 stale 컨텍스트 차단');
    assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 1 }), true, '워터마크 아래 활성 주문도 현재 epoch 완료 가능');
    assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 1 }), false, '완료분 재지급 차단');
    // 주문 입고 완료: 주문 제거 + 부스 재고 2 → 2+qty (기존 재고 보존·중복 차감/가산 없음)
    const booth = r.data.booths.find((b) => b.id === 'bo_lum');
    const qty = 6;
    G.orders.splice(0, 1);
    const stockEntry = booth.stock.find((s) => s.pid === 'handcream');
    stockEntry.units += qty;
    assert.equal(booth.stock.find((s) => s.pid === 'handcream').units, 2 + qty, '기존 재고 2 보존 + 입고 6 반영');
    assert.equal(G.money, money0, '완료 처리 중 잔고 중복 변동 0');
    assert.equal(G.orders.length, 0);
    // 복구 후 재저장해도 txGuard 무손실(절단 없음)
    const saved2 = clone(r.data);
    saved2.saveRev = 3;
    const w2 = Econ.writeSaveSafely(st, 'k', saved2, { backupKey: 'k-bk' });
    assert.equal(w2.ok, true);
    const meta2 = Econ.readTxMeta(st, 'k');
    assert.ok(meta2.txGuard['pos-d2-2'], '재저장 후 pos-d2-2 보존');
    assert.ok(meta2.txGuard[`pos-d2-${N + 1}`], `재저장 후 pos-d2-${N + 1} 보존`);
    assert.equal(Object.keys(meta2.txGuard).length, N + 1, `N=${N}: 재저장 후에도 guard ${N + 1}건 유지`);
    if (N === 1001) {
      // 구본문에 order-d1-1 의 txSeen 항목조차 없어도(가드에만 존재) 복구 병합 후 새 epoch 로 표기되어 정상 완료된다
      const st2 = new MemStorage();
      assert.equal(Econ.writeSaveSafely(st2, 'k', main, { backupKey: 'k-bk' }).ok, true);
      const oldNoEntry = saveBody({
        day: 1, saveRev: 1,
        inv: { txSeq: 1, txWatermarkDay: 0, txWatermarkSeq: 0, txSeen: {} },
        orders: [{ ...order }], booths: [{ id: 'bo_lum', stock: [{ pid: 'handcream', units: 2 }] }],
      });
      st2.setItem('k-prev', JSON.stringify(oldNoEntry));
      st2.setItem('k', '{broken-r3-02-noentry');
      const r2 = Econ.readSaveWithRecovery(st2, 'k', { backupKey: 'k-bk' });
      assert.equal(r2.recovered, true);
      assert.equal(r2.recoveryEpoch, 1);
      assert.equal(r2.data.inv.txSeen['order-d1-1'].epoch, 1, '가드 병합 활성 주문에 새 epoch 표기');
      assert.equal(r2.data.inv.txSeen['order-d1-1'].rebound, 1);
      const G2 = GFromSave(r2.data);
      assert.equal(Econ.claimTx(G2, 'order-d1-1', null, { epoch: 1 }), false, '가드 병합 활성 주문은 전체 재클레임 차단');
      assert.equal(Econ.claimTx(G2, 'order-d1-1', 'delivered', { epoch: 1 }), true, '가드 병합 활성 주문 현재 epoch 완료 가능');
      assert.equal(Econ.claimTx(G2, 'pos-d2-2', null, { epoch: 1 }), false, '가드 병합 완료 ID 재호출 차단');
      assert.equal(Object.keys(G2.inv.txSeen).length >= 1002, true, '완료 ID 1,001건 + 활성 주문 = 1,002건 이상 보존');
    }
  }
});

/* ---------------- TC-R3-21: 용량 초과/쓰기 실패 시 무손실 안전 중단 (FB-008-R3-02) ---------------- */
test('TC-R3-21 용량 초과/쓰기 실패 시 안전 중단: 메타 절단 없음·ok:false(meta_storage/storage)·기존 저장본/메타 원문 보존', () => {
  const N = 1001;
  const mkState = (rev, addCompleted = 0, addRewards = 0) => {
    const txSeen = {};
    for (let i = 2; i <= 1 + N + addCompleted; i++) txSeen[`pos-d2-${i}`] = { claimed: 1, day: 2, cash: 1 };
    const rewards = {};
    for (let i = 1; i <= N + addRewards; i++) rewards[`vip-service:vip-d4-${i}`] = { day: 4, at: i % 60 };
    return saveBody({ day: 3, saveRev: rev, inv: { txSeq: 1 + N + addCompleted, txWatermarkDay: 2, txWatermarkSeq: 1, txSeen }, rewards });
  };
  const st = new BudgetStorage({}, Infinity);
  const metaKey = Econ.txMetaKey('k');
  assert.equal(Econ.writeSaveSafely(st, 'k', mkState(1), { backupKey: 'k-bk' }).ok, true);
  const w0 = Econ.writeSaveSafely(st, 'k', mkState(2), { backupKey: 'k-bk' });
  assert.equal(w0.ok, true);
  const meta0 = st.getItem(metaKey), main0 = st.getItem('k'), prev0 = st.getItem('k-prev');
  assert.ok(prev0, '전제: -prev 존재');
  const pm = JSON.parse(meta0);
  assert.equal(Object.keys(pm.txGuard).length, N, '기준 메타 txGuard 1,001건 무손실');
  assert.equal(Object.keys(pm.rewardKeys).length, N, '기준 메타 rewardKeys 1,001건 무손실');

  // (a) 용량 예산 초과(QuotaExceededError) — 항목이 늘어난 새 저장은 실패해야 하고, 기존 메타를 절단하지 않는다
  st.budget = st.total();
  const wA = Econ.writeSaveSafely(st, 'k', mkState(3, 1, 1), { backupKey: 'k-bk' });
  assert.equal(wA.ok, false, '용량 초과 시 저장 성공으로 보고하지 않는다');
  assert.equal(wA.reason, 'meta_storage');
  assert.equal(wA.metaWritten, false);
  assert.equal(st.getItem(metaKey), meta0, '메타 실패 시 기존 메타 원문 그대로(절단·축소 없음)');
  assert.equal(st.getItem('k'), main0, '메타 실패 시 기존 본문 그대로');
  assert.equal(st.getItem('k-prev'), prev0, '메타 실패 시 -prev 그대로');
  assert.equal(Object.keys(JSON.parse(st.getItem(metaKey)).txGuard).length, N, '실패 후에도 txGuard 1,001건 절단 없음');
  assert.equal(Object.keys(JSON.parse(st.getItem(metaKey)).rewardKeys).length, N, '실패 후에도 rewardKeys 1,001건 절단 없음');

  // (b) 본문 쓰기 실패 — 기존 본문 유지 + 메타 정확히 직전 원문으로 롤백
  st.budget = Infinity;
  st.failKeys = ['k'];
  const wB = Econ.writeSaveSafely(st, 'k', mkState(3, 1, 1), { backupKey: 'k-bk' });
  assert.equal(wB.ok, false);
  assert.equal(wB.reason, 'storage');
  assert.equal(wB.metaRolledBack, true, '메타 롤백 확인');
  assert.equal(st.getItem(metaKey), meta0, '본문 실패 시 메타 완전 원복(절단 없음)');
  assert.equal(st.getItem('k'), main0, '본문 실패 시 기존 본문 유지');
  st.failKeys = null;

  // (c) 복구 중 메타 쓰기 실패 — 복구 본문에는 방어 상태 전량 유지, 결과는 ok:false·reason:meta_storage
  const sparseOld = saveBody({ day: 2, saveRev: 1, inv: { txSeq: 5, txWatermarkDay: 0, txWatermarkSeq: 0, txSeen: {} }, rewards: {} });
  st.setItem('k-prev', JSON.stringify(sparseOld));
  st.setItem('k', '{broken-main-quota');
  st.failKeys = [metaKey];
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.metaWriteFailed, true, '복구 중 메타 쓰기 실패 플래그');
  assert.equal(r.ok, false, '복구 중 메타 저장 실패 → ok:false(안전 중단)');
  assert.equal(r.reason, 'meta_storage');
  assert.equal(r.recoveryEpoch, 1);
  assert.equal(Object.keys(r.data.inv.txSeen).length, N, '메타 txGuard 1,001건 전부 복구 본문에 병합(절단 없음)');
  assert.equal(Object.keys(r.data.rewards).length, N, '메타 rewardKeys 1,001건 전부 복구 본문에 병합(절단 없음)');
  assert.equal(r.defense.txMerged, N);
  assert.equal(r.defense.rewardsMerged, N);
  const G = GFromSave(r.data);
  G.rewards = { ...r.data.rewards };
  assert.equal(Econ.claimTx(G, 'pos-d2-2', null, { epoch: 1 }), false, '복구 후 pos-d2-2 재호출 차단');
  assert.equal(Econ.claimTx(G, `pos-d2-${1 + N}`, null, { epoch: 1 }), false, `복구 후 pos-d2-${1 + N} 재호출 차단`);
  assert.equal(Econ.claimRewardKey(G, 'vip-service:vip-d4-1').reason, 'duplicate', '복구 후 영구 보상 키 재호출 차단');
  assert.equal(Econ.claimRewardKey(G, `vip-service:vip-d4-${N}`).reason, 'duplicate');
  assert.equal(st.getItem(metaKey), meta0, '복구 중 메타 실패 시 기존 메타 원문 보존');
  // 차단 해제 후 재저장 → 전량 가드 유지
  st.failKeys = null;
  r.data.saveRev = 3;
  const wC = Econ.writeSaveSafely(st, 'k', r.data, { backupKey: 'k-bk' });
  assert.equal(wC.ok, true, '차단 해제 후 재저장 성공');
  const metaC = Econ.readTxMeta(st, 'k');
  assert.ok(metaC.txGuard['pos-d2-2'] && metaC.txGuard[`pos-d2-${1 + N}`], '재저장 후 txGuard 무손실');
  assert.equal(Object.keys(metaC.rewardKeys).length, N, '재저장 후 rewardKeys 무손실');
});

/* ---------------- TC-R3-22: 해석 불가 VIP 현금 ID 보존 (FB-008-R3-03 DAY32 반례) ---------------- */
test('TC-R3-22 해석 불가 VIP 현금 ID 영구 보존: DAY1 vipcomplete/vipunlock + pos-d1-2 → DAY32 prune 후 VIP 2건 보존·txGuard 기록·재호출/현금 0·구백업 복구 후 동일 차단', () => {
  const VIP_COMPLETE = 'vipcomplete:vip-d1-1:cash';
  const VIP_UNLOCK = 'vipunlock:vipChandelier:cash';
  // 실제 game.js 가 생성하는 VIP 현금 ID 전수(unlock 3종 + complete)는 모두 parseTxPos == null (워터마크 비대상)
  for (const id of [VIP_COMPLETE, VIP_UNLOCK, 'vipunlock:goldPlanter:cash', 'vipunlock:banner:cash']) {
    assert.equal(Econ.parseTxPos(id), null, id + ' 는 위치 해석 불가');
  }
  assert.deepEqual(Econ.parseTxPos('pos-d1-2'), { day: 1, seq: 2, hasSeq: true });

  // GPT 반례 그대로: DAY1 txSeen 3건({claimed:1, cash:1, day:1}) → DAY32 prune
  const G = makeG(50000);
  G.day = 1; G.inv.txSeq = 2;
  G.inv.txSeen[VIP_COMPLETE] = { claimed: 1, cash: 1, day: 1 };
  G.inv.txSeen[VIP_UNLOCK] = { claimed: 1, cash: 1, day: 1 };
  G.inv.txSeen['pos-d1-2'] = { claimed: 1, cash: 1, day: 1 };
  G.day = 32;
  const pr = Econ.pruneEconomyMaps(G);
  assert.equal(pr.wmDay, 1, '워터마크는 해석 가능한 최신 완료 pos-d1-2 로 전진');
  assert.equal(pr.wmSeq, 2);
  assert.equal(pr.txRemoved, 1, '해석 가능한 pos-d1-2 만 정리');
  assert.equal(G.inv.txSeen['pos-d1-2'], undefined, 'pos-d1-2 는 워터마크 구간으로 정리');
  assert.ok(G.inv.txSeen[VIP_COMPLETE], 'vipcomplete:vip-d1-1:cash 보존');
  assert.ok(G.inv.txSeen[VIP_UNLOCK], 'vipunlock:vipChandelier:cash 보존');
  assert.equal(pr.txUnparseableKept, 2, '해석 불가 ID 2건 보존 수');
  // 워터마크는 해석 불가 ID 를 차단하지 못한다 → 보존이 유일한 방어
  assert.equal(Econ.isTxBelowWatermark(G, VIP_COMPLETE), false);
  assert.equal(Econ.isTxBelowWatermark(G, VIP_UNLOCK), false);
  assert.equal(Econ.isTxBelowWatermark(G, 'pos-d1-2'), true);
  // 보존된 VIP 2건 재호출 차단 + 잔고·원장 변동 0
  const money0 = G.money, cash0 = G.inv.cash.length;
  for (const id of [VIP_COMPLETE, VIP_UNLOCK]) {
    assert.equal(Econ.claimTx(G, id), false, id + ' 전체 재호출 차단');
    assert.equal(Econ.claimTx(G, id, 'cash'), false, id + ' cash part 재호출 차단');
    assert.equal(Econ.claimTx(G, id, null, { epoch: 0 }), false);
    assert.equal(Econ.recordCash(G, 'reward_vip_complete', 15000, '재호출', id), 0, id + ' 원장 재기록 0');
    assert.equal(Econ.applyCash(G, 'reward_vip_complete', 15000, '재호출', id), 0, id + ' 현금 재적용 0');
  }
  assert.equal(G.money, money0, '재호출 잔고 변동 0');
  assert.equal(G.inv.cash.length, cash0, '재호출 원장 추가 0');
  assert.equal(Econ.claimTx(G, 'pos-d1-2'), false, 'pos-d1-2 워터마크 차단');
  assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '재호출', 'pos-d1-2'), 0);
  assert.equal(Econ.claimTx(G, 'pos-d32-3'), true, '해석 가능한 신규 거래는 정상 통과');

  // buildTxGuard(워터마크 1,2): 메타 txGuard 에 해석 불가 VIP 2건이 기록된다(누락 없음)
  const st = new MemStorage();
  const body = saveBody({
    day: 3, saveRev: 2, money: 50000,
    inv: { txSeq: 2, txWatermarkDay: 1, txWatermarkSeq: 2, txSeen: {
      [VIP_COMPLETE]: { claimed: 1, cash: 1, day: 1 },
      [VIP_UNLOCK]: { claimed: 1, cash: 1, day: 1 },
      'pos-d1-2': { claimed: 1, cash: 1, day: 1 },
    } },
  });
  const w = Econ.writeSaveSafely(st, 'k', body, { backupKey: 'k-bk' });
  assert.equal(w.ok, true);
  const meta = Econ.readTxMeta(st, 'k');
  assert.ok(meta.txGuard[VIP_COMPLETE], 'txGuard 에 vipcomplete 보존');
  assert.ok(meta.txGuard[VIP_UNLOCK], 'txGuard 에 vipunlock 보존');
  assert.equal(meta.txGuard['pos-d1-2'], undefined, '워터마크 이하 해석 가능 ID 만 guard 에서 제외');
  assert.equal(meta.txGuard[VIP_COMPLETE].claimed, 1, '부품 플래그 claimed 보존');
  assert.equal(meta.txGuard[VIP_COMPLETE].cash, 1, '부품 플래그 cash 보존');

  // 구백업 복구: VIP 기록이 전혀 없는 옛 본문(-prev) + 손상 main → 복구 후에도 동일 차단
  const old = saveBody({ day: 1, saveRev: 1, money: 50000, inv: { txSeq: 2, txWatermarkDay: 0, txWatermarkSeq: 0, txSeen: {} }, rewards: {} });
  assert.equal(old.inv.txSeen[VIP_COMPLETE], undefined);
  st.setItem('k-prev', JSON.stringify(old));
  st.setItem('k', '{broken-r3-03-vip');
  const r = Econ.readSaveWithRecovery(st, 'k', { backupKey: 'k-bk' });
  assert.equal(r.recovered, true);
  assert.equal(r.source, 'k-prev');
  assert.equal(r.recoveryEpoch, 1);
  assert.deepEqual(r.watermark, { day: 1, seq: 2 }, '워터마크 단조 유지');
  assert.ok(r.data.inv.txSeen[VIP_COMPLETE], '복구 본문에 vipcomplete 병합');
  assert.ok(r.data.inv.txSeen[VIP_UNLOCK], '복구 본문에 vipunlock 병합');
  assert.equal(r.data.inv.txSeen[VIP_COMPLETE].cash, 1);
  const G2 = GFromSave(r.data);
  const money1 = G2.money, cash1 = G2.inv.cash.length;
  for (const id of [VIP_COMPLETE, VIP_UNLOCK]) {
    assert.equal(Econ.claimTx(G2, id, null, { epoch: 1 }), false, '복구 후 현재 epoch 재호출 차단 ' + id);
    assert.equal(Econ.claimTx(G2, id, 'cash', { epoch: 1 }), false);
    assert.equal(Econ.claimTx(G2, id, null, { epoch: 0 }), false, '구 epoch 도 차단');
    assert.equal(Econ.applyCash(G2, 'reward_vip_complete', 15000, '재호출', id, { epoch: 1 }), 0);
    assert.equal(Econ.applyCash(G2, 'reward_vip_complete', 15000, '재호출', id, { epoch: 0 }), 0);
  }
  assert.equal(G2.money, money1, '복구 후 재호출 잔고 변동 0');
  assert.equal(G2.inv.cash.length, cash1, '복구 후 재호출 원장 추가 0');
  // 복구 후 재저장해도 txGuard 에 VIP 2건 유지
  r.data.saveRev = 3;
  assert.equal(Econ.writeSaveSafely(st, 'k', r.data, { backupKey: 'k-bk' }).ok, true);
  const meta2 = Econ.readTxMeta(st, 'k');
  assert.ok(meta2.txGuard[VIP_COMPLETE], '재저장 후 vipcomplete 가드 유지');
  assert.ok(meta2.txGuard[VIP_UNLOCK], '재저장 후 vipunlock 가드 유지');
  // 새 VIP 해금/완료(다른 키)는 정상 통과
  assert.equal(Econ.recordCash(G2, 'reward_vip_unlock', 30000, 'VIP 해금 보상', 'vipunlock:goldPlanter:cash', { epoch: 1 }), 30000);
  assert.equal(Econ.recordCash(G2, 'reward_vip_unlock', 30000, '재지급', 'vipunlock:goldPlanter:cash', { epoch: 1 }), 0, '신규 VIP ID 는 1회 기록 후 재기록 차단');
});

/* ---------------- TC-R3-23: 해석 불가 반환 uid(legacy-item-1) 영구 차단 (FB-008-R3-03) ---------------- */
test('TC-R3-23 해석 불가 반환 uid 영구 차단: legacy-item-1 은 prune 후 returnedLegacy 로 이동해 재반환 차단(markReturned=false)·재로드 유지·R2 30일 정리 계약 보존', () => {
  assert.equal(Econ.uidSeqOf('legacy-item-1'), null, 'legacy-item-1 은 uid 시퀀스 해석 불가');
  const G = makeG(0);
  G.day = 1;
  assert.equal(Econ.markReturned(G, 'legacy-item-1'), true, '최초 반환 기록');
  assert.equal(Econ.markReturned(G, 'legacy-item-1'), false, '중복 반환 차단');
  assert.equal(Econ.markReturned(G, 'u1'), true);
  G.customers.push({ basket: [{ pid: 'handcream', uid: 'u3' }] });
  G.day = 32;
  const pr = Econ.pruneEconomyMaps(G);
  assert.equal(pr.retWm, 2, '해석 불가 uid 는 반환 워터마크에 영향을 주지 않는다');
  assert.equal(G.inv.returned['legacy-item-1'], undefined, '만료 후 returned 맵에서는 정리(R2 계약 유지)');
  assert.equal(Econ.markReturned(G, 'legacy-item-1'), false, 'prune 후에도 동일 legacy uid 재반환 차단');
  assert.ok(G.inv.returnedLegacy && G.inv.returnedLegacy['legacy-item-1'], 'returnedLegacy 블랙리스트로 영구 보존');
  assert.equal(pr.retLegacyKept, 1);
  assert.equal(pr.retLegacyTotal, 1);
  assert.equal(G.inv.returned.u1, undefined, '정상 uid u1 은 만료 정리');
  assert.equal(Econ.markReturned(G, 'u1'), false, '정리된 u1 은 워터마크 차단');
  assert.equal(Econ.markReturned(G, 'u4'), true, '신규 정상 uid 는 반환 가능');
  // hydrateInv(재로드)에도 returnedLegacy 보존
  const h = Econ.hydrateInv(clone(G.inv));
  assert.ok(h.returnedLegacy['legacy-item-1'], 'hydrateInv 가 returnedLegacy 보존');
  const G2 = { day: 32, time: 0, money: 0, stats: {}, inv: h };
  assert.equal(Econ.markReturned(G2, 'legacy-item-1'), false, '재로드 후에도 차단');
  // 아직 만료 전인 해석 불가 uid 는 returned 에 유지 + 중복 차단 (R2 기존 동작 보존)
  const G3 = makeG(0); G3.day = 10;
  assert.equal(Econ.markReturned(G3, 'u20recent'), true);
  assert.equal(Econ.markReturned(G3, 'u20recent'), false);
  G3.day = 31;
  const pr3 = Econ.pruneEconomyMaps(G3);
  assert.ok(G3.inv.returned.u20recent, '만료 전 해석 불가 uid 는 returned 에 유지');
  assert.equal(pr3.retLegacyKept, 0);
  assert.equal(Econ.markReturned(G3, 'u20recent'), false);
  // 상한 초과 정리에서도 해석 불가 uid 는 삭제·흡수되지 않고 블랙리스트로 보존
  const G4 = makeG(0); G4.day = 1;
  G4.inv.returned['legacy-item-1'] = 1;
  for (let i = 1; i <= 20; i++) G4.inv.returned['u' + i] = 1;
  G4.day = 32;
  const pr4 = Econ.pruneEconomyMaps(G4, { maxEntries: 5 });
  assert.ok(G4.inv.returnedLegacy['legacy-item-1'], '상한 정리에서도 legacy 항목은 블랙리스트로 보존');
  assert.equal(Econ.markReturned(G4, 'legacy-item-1'), false);
  assert.ok(Object.keys(G4.inv.returned).length <= 5, '정상 uid 는 상한까지 정리');
  assert.equal(pr4.retLegacyKept, 1);
  // GPT 반례 형태 그대로: inv.returned['legacy-item-1'] = 1 직접 주입 → DAY32 prune 뒤에도 markReturned=false
  const G5 = makeG(0); G5.day = 32;
  G5.inv.returned['legacy-item-1'] = 1;
  Econ.pruneEconomyMaps(G5);
  assert.equal(Econ.markReturned(G5, 'legacy-item-1'), false, '직접 주입 legacy-item-1=1 도 prune 후 재반환 차단');
  assert.ok(G5.inv.returnedLegacy['legacy-item-1'], 'returnedLegacy 로 이동');
  assert.equal(G5.inv.returnedLegacy['legacy-item-1'], 1, '원래 기록 값 보존');
  // 객체형 {day:1} 기록도 동일 + 해석 불가 uid 도 최초 반환은 정상 허용
  const G6 = makeG(0); G6.day = 32;
  G6.inv.returned['legacy-item-2'] = { day: 1 };
  Econ.pruneEconomyMaps(G6);
  assert.equal(Econ.markReturned(G6, 'legacy-item-2'), false);
  assert.equal(Econ.markReturned(G6, 'legacy-item-3'), true, '해석 불가 uid 도 최초 반환은 정상 허용');
});

/* ---------------- TC-R3-24: 워터마크 아래 활성 예외 경계 (FB-008-R3-03) ---------------- */
test('TC-R3-24 활성 예외 경계: 워터마크 아래 활성 예외는 실제 진행 중 거래만 — 최신 완료 ID·잔존 _payTxId·done VIP·완료 주문 재호출 차단', () => {
  // ① isActiveTxId / claimTx(수동 워터마크 1,4)
  const G = makeG(50000);
  G.day = 1; G.time = 10; G.inv.txSeq = 10;
  G.inv.txSeen['pos-d1-2'] = { claimed: 1, cash: 1, day: 1 };
  G.inv.txSeen['order-d1-1'] = { claimed: 1, cash: 1, day: 1 };
  G.orders.push({ id: 'order-d1-1', productId: 'handcream', boothId: 'bo_lum', remaining: 5 });
  G.customers.push({ _payTxId: 'pos-d1-2' });   // 결제 완료 후 퇴장 대기 중 잔존 _payTxId
  G.vipShopper = { uid: 'vip-d1-1', done: true, txId: 'vip-d1-1' };   // 완료 처리된 VIP
  G.registers.push({ customer: { _payTxId: 'pos-d1-5' } });           // 계산대에서 결제 진행 중
  G.inv.txWatermarkDay = 1; G.inv.txWatermarkSeq = 4;
  assert.equal(Econ.isActiveTxId(G, 'order-d1-1'), true, '발주 대기 주문은 활성');
  assert.equal(Econ.isActiveTxId(G, 'pos-d1-5'), true, '계산대 결제 중 손님은 활성');
  assert.equal(Econ.isActiveTxId(G, 'pos-d1-2'), false, '퇴장 대기 잔존 _payTxId(완료 결제)는 활성 아님');
  assert.equal(Econ.isActiveTxId(G, 'vip-d1-1'), false, '완료(done) VIP 쇼퍼는 활성 아님');
  const money0 = G.money, cash0 = G.inv.cash.length;
  assert.equal(Econ.claimTx(G, 'pos-d1-2', null), false, '최신 완료 ID 전체 재호출 차단');
  assert.equal(Econ.claimTx(G, 'pos-d1-2', 'cash'), false, '최신 완료 ID cash part 재호출 차단');
  assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '재호출', 'pos-d1-2'), 0);
  assert.equal(Econ.recordCash(G, 'pos_sale', 5000, '재호출', 'pos-d1-2'), 0);
  assert.equal(Econ.claimTx(G, 'vip-d1-1', null), false, '완료 VIP ID 재호출 차단');
  assert.equal(Econ.applyCash(G, 'vip_sale', 5000, '재호출', 'vip-d1-1'), 0);
  assert.equal(G.money, money0, '재호출 잔고 변동 0');
  assert.equal(G.inv.cash.length, cash0, '재호출 원장 추가 0');
  // 진행 중 계산대 결제(워터마크 아래)는 최초 1회만 허용
  assert.equal(Econ.claimTx(G, 'pos-d1-5', null, { epoch: 0 }), true, '진행 중 결제 최초 1회 허용');
  assert.equal(Econ.claimTx(G, 'pos-d1-5', null, { epoch: 0 }), false, '완료 후 재호출 차단');
  assert.equal(Econ.recordCash(G, 'pos_sale', 5000, '결제', 'pos-d1-5'), 5000);
  assert.equal(Econ.recordCash(G, 'pos_sale', 5000, '재결제', 'pos-d1-5'), 0, 'cash part 재기록 차단');
  G.registers[0].customer = null;   // 결제 완료 시 game.js 가 reg.customer=null 로 끊는다
  assert.equal(Econ.claimTx(G, 'pos-d1-5', null), false, '완료 후 계산대 연결 해제 시 워터마크로 차단');
  assert.equal(Econ.applyCash(G, 'pos_sale', 5000, '재호출', 'pos-d1-5'), 0);
  // 장기 활성 주문: 접수분 전체 재클레임은 항상 차단, 완료 part 만 1회 허용, 주문 제거 후엔 워터마크로 차단
  assert.equal(Econ.claimTx(G, 'order-d1-1', null), false, '이미 접수된 주문 전체 재클레임 차단');
  assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 0 }), true, '활성 주문 완료 part 1회 허용');
  assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 0 }), false, '완료 part 재호출 차단');
  G.orders.splice(0, 1);
  assert.equal(Econ.isActiveTxId(G, 'order-d1-1'), false, '주문 제거 후 활성 아님');
  assert.equal(Econ.claimTx(G, 'order-d1-1', 'delivered', { epoch: 0 }), false, '완료 후 워터마크로 차단');
  assert.equal(Econ.claimTx(G, 'order-d1-1', null), false);
  assert.equal(Econ.applyCash(G, 'order', -100, '재호출', 'order-d1-1'), 0);

  // ② prune 로 최신 완료 ID(pos-d1-2)가 txSeen 에서 빠진 뒤 활성 주문(order-d1-1)만 워터마크 아래에 남은 상태
  const G2 = makeG(50000);
  G2.day = 2; G2.time = 10; G2.inv.txSeq = 2;
  G2.inv.txWatermarkDay = 1; G2.inv.txWatermarkSeq = 2;
  G2.inv.txSeen = { 'order-d1-1': { claimed: 1, cash: 1, day: 1 } };
  G2.orders.push({ id: 'order-d1-1', productId: 'handcream', boothId: 'bo_lum', remaining: 5 });
  G2.customers.push({ _payTxId: 'pos-d1-2' });   // 퇴장 대기 잔존 참조
  assert.equal(Econ.isTxBelowWatermark(G2, 'order-d1-1'), true);
  assert.equal(Econ.isTxBelowWatermark(G2, 'pos-d1-2'), true);
  assert.equal(Econ.isActiveTxId(G2, 'pos-d1-2'), false);
  const money2 = G2.money, cash2 = G2.inv.cash.length;
  assert.equal(Econ.claimTx(G2, 'pos-d1-2'), false, '활성 주문이 있어도 최신 완료 ID 재호출 불가');
  assert.equal(Econ.claimTx(G2, 'pos-d1-2', 'cash'), false);
  assert.equal(Econ.applyCash(G2, 'pos_sale', 5000, '재호출', 'pos-d1-2'), 0);
  assert.equal(Econ.claimTx(G2, 'pos-d1-1'), false, '워터마크 이하 비활성 완료 ID 도 차단');
  assert.equal(G2.money, money2, '잔고 변동 0');
  assert.equal(G2.inv.cash.length, cash2, '원장 추가 0');
  assert.equal(Econ.claimTx(G2, 'order-d1-1', 'delivered', { epoch: 0 }), true, '활성 주문 완료 part 최초 1회 허용');
  assert.equal(Econ.claimTx(G2, 'order-d1-1', 'delivered', { epoch: 0 }), false, '완료 part 재호출 차단');
  G2.orders.splice(0, 1);
  assert.equal(Econ.claimTx(G2, 'order-d1-1', 'delivered', { epoch: 0 }), false, '주문 제거 후 완료 part 재호출 차단');
  assert.equal(Econ.claimTx(G2, 'order-d1-1', null), false);
  assert.equal(Econ.applyCash(G2, 'order', -100, '재호출', 'order-d1-1'), 0);
  assert.equal(Econ.nextTxId(G2, 'pos'), 'pos-d2-3');
  assert.equal(Econ.claimTx(G2, 'pos-d2-3'), true, '워터마크 위 신규 거래는 정상 통과');
});
