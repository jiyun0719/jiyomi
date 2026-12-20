// 경제 시스템 공통 처리 구조 — P0 V1.1
// 거래 고유 ID·중복 처리 방지, 현금 변동 원장, 상품 재고 이동/반환 원장,
// 미결제 상품 반환·임시 보관(overflow), 세이브 V2 마이그레이션·백업·복구를 담당하는 순수 모듈.
// (three.js·DOM 비의존 — 브라우저 없이 단위 검증 가능)

export const SAVE_VERSION = 2;
export const SAVE_KEY_NORMAL = 'grand-dept-save-v1';
export const SAVE_KEY_MASTER = 'grand-dept-save-master-v1';
// 구버전(v1) 원본 백업 — 일반/마스터 분리
export const SAVE_BACKUP_NORMAL = 'grand-dept-save-v1-backup-normal';
export const SAVE_BACKUP_MASTER = 'grand-dept-save-v1-backup-master';
// 직전 정상 저장본(손상 복구용) / 손상 원본 보관
export const SAVE_PREV_SUFFIX = '-prev';
export const SAVE_CORRUPT_SUFFIX = '-corrupt-';

const LOG_CAP = 800;

/* ================= 공통 상태 ================= */
export function createEconomyState(money = 0) {
  return {
    seq: 0, txSeq: 0, itemSeq: 0,
    txSeen: {},          // txId -> 1 (중복 처리 방지)
    returned: {},        // item uid -> 1 (동일 상품 참조 중복 반환 방지)
    overflow: {},        // pid -> units (재고 반환 실패 시 안전한 임시 보관)
    moves: [],           // 상품 재고 이동 원장
    cash: [],            // 현금 변동 원장
    txLog: [],           // 거래 기록 (POS·자동매출·VIP·도난 …)
    dayCashIn: 0, dayCashOut: 0,
    dayStartMoney: money,
  };
}

export function hydrateInv(raw) {
  const base = createEconomyState(0);
  if (!raw || typeof raw !== 'object') return base;
  return {
    seq: Number(raw.seq) || 0,
    txSeq: Number(raw.txSeq) || 0,
    itemSeq: Number(raw.itemSeq) || 0,
    txSeen: (raw.txSeen && typeof raw.txSeen === 'object') ? { ...raw.txSeen } : {},
    returned: (raw.returned && typeof raw.returned === 'object') ? { ...raw.returned } : {},
    overflow: (raw.overflow && typeof raw.overflow === 'object') ? { ...raw.overflow } : {},
    moves: Array.isArray(raw.moves) ? raw.moves.slice(-LOG_CAP) : [],
    cash: Array.isArray(raw.cash) ? raw.cash.slice(-LOG_CAP) : [],
    txLog: Array.isArray(raw.txLog) ? raw.txLog.slice(-LOG_CAP) : [],
    dayCashIn: Number(raw.dayCashIn) || 0,
    dayCashOut: Number(raw.dayCashOut) || 0,
    dayStartMoney: Number(raw.dayStartMoney) || 0,
  };
}

/* ================= 거래 고유 ID · 중복 방지 ================= */
export function nextTxId(G, kind = 'tx') {
  const inv = G.inv;
  inv.txSeq = (inv.txSeq || 0) + 1;
  return `${kind}-d${G.day}-${inv.txSeq}`;
}
export function claimTx(G, txId) {
  const inv = G.inv;
  if (!txId) return false;
  if (inv.txSeen[txId]) return false;
  inv.txSeen[txId] = 1;
  return true;
}
export function logTx(G, rec) {
  const inv = G.inv;
  const row = { id: rec.id || nextTxId(G, 'tx'), day: G.day, t: +(G.time || 0).toFixed(2), ...rec };
  inv.txLog.push(row);
  if (inv.txLog.length > LOG_CAP) inv.txLog.splice(0, inv.txLog.length - LOG_CAP);
  return row;
}

/* ================= 현금 변동 원장 ================= */
/* 실제로 G.money 를 바꾸는 곳에서 호출한다. txId 를 주면 같은 거래 ID 는 1회만 기록·반영. */
export function recordCash(G, kind, delta, note = '', txId = null) {
  const inv = G.inv;
  if (txId && !claimTx(G, txId)) return 0;
  const amt = Math.round(Number(delta) || 0);
  inv.cash.push({ id: txId || nextTxId(G, 'cash'), day: G.day, t: +(G.time || 0).toFixed(2), kind, amount: amt, note });
  if (inv.cash.length > LOG_CAP) inv.cash.splice(0, inv.cash.length - LOG_CAP);
  if (amt >= 0) inv.dayCashIn += amt; else inv.dayCashOut += -amt;
  return amt;
}
/* 현금 반영 + 기록을 함께 수행(중복 txId 면 아무것도 하지 않고 0 반환) */
export function applyCash(G, kind, delta, note = '', txId = null) {
  const amt = recordCash(G, kind, delta, note, txId);
  if (!amt) return 0;
  G.money = Math.max(0, G.money + amt);
  return amt;
}

/* ================= 상품 재고 이동 · 개별 수량 추적 ================= */
export function nextItemUid(G) {
  G.inv.itemSeq = (G.inv.itemSeq || 0) + 1;
  return `u${G.inv.itemSeq}`;
}
/* 같은 상품 참조(uid)를 두 번 반환하지 않는다 — 이미 반환/판매/손실 처리된 uid 면 false */
export function markReturned(G, uid) {
  if (!uid) return true;
  const inv = G.inv;
  if (inv.returned[uid]) return false;
  inv.returned[uid] = 1;
  return true;
}
export function logMove(G, mv) {
  const inv = G.inv;
  inv.moves.push({ day: G.day, t: +(G.time || 0).toFixed(2), ...mv });
  if (inv.moves.length > LOG_CAP) inv.moves.splice(0, inv.moves.length - LOG_CAP);
}
export function overflowAdd(G, pid, units) {
  if (!pid || units <= 0) return;
  G.inv.overflow[pid] = (G.inv.overflow[pid] || 0) + units;
}
export function overflowTake(G, pid, units) {
  const cur = G.inv.overflow[pid] || 0;
  const t = Math.min(cur, units);
  if (t <= 0) return 0;
  G.inv.overflow[pid] = cur - t;
  if (!G.inv.overflow[pid]) delete G.inv.overflow[pid];
  return t;
}

/* ================= 일간 경제 집계 초기 정의 ================= */
export const DAILY_STAT_KEYS = [
  'daySales', 'dayServed', 'dayGift', 'dayPt', 'dayCaught', 'dayStolen', 'dayVipPay', 'daySpend', 'dayShoplift',
  'dayStolenLoss', 'dayGoods', 'dayFloorSales', 'dayGiftTip', 'dayPopBonus',
  'dayOpenRunServed', 'dayOpenRunBonus', 'dayOpenRunQty',
  // P0-02: 분리 집계
  'dayPayCount', 'dayItemQty', 'dayServedCustomers', 'dayAutoCount', 'dayAutoAmount',
  'dayVipGoods', 'dayVipBonus', 'dayVipServiceCount', 'dayOtherIncome', 'dayCashExpense',
  'dayCogs', 'dayInventoryLoss', 'dayCashLoss', 'dayStolenItems', 'dayReturns', 'dayReturnsOverflow', 'dayWages', 'dayPopFee',
];
export function resetDailyStats(st) {
  for (const k of DAILY_STAT_KEYS) st[k] = 0;
  st.brandSales = {};
  return st;
}
/* 신설 누적 필드 기본값 (구세이브에 없어도 0으로 시작) */
export const STAT_DEFAULTS = {
  payCount: 0, itemQty: 0, servedCustomers: 0,
  goodsSales: 0, autoSalesCount: 0, autoSalesAmount: 0,
  vipGoodsSales: 0, vipBonusSales: 0, vipServiceCount: 0,
  otherIncome: 0, cashExpense: 0, cogs: 0, inventoryLoss: 0, cashLoss: 0, stolenItems: 0, returns: 0,
};

/* ================= 세이브 마이그레이션 · 백업 · 복구 ================= */
/* 순수 함수: 같은 입력 → 항상 같은 결과. 이미 v2 인 세이브에 다시 적용해도 결과가 같다(멱등). */
export function migrateSave(d, opts = {}) {
  const resolvePid = opts.resolveLegacyPid || ((pid) => ({ pid, unknown: pid === 'cushion' }));
  const resolvePriceKey = opts.resolveLegacyPrice || ((pid, v) => ({ makeup_cushion: v, linen_cushion: v }));
  const from = Number(d.v) || 1;
  // 입력을 변형하지 않도록 깊은 복사
  const out = JSON.parse(JSON.stringify(d));
  const legacy = (out.legacy && typeof out.legacy === 'object') ? { ...out.legacy } : {};
  const fromV1 = from < SAVE_VERSION;

  if (fromV1) {
    // ── P0-04: 중복 ID 'cushion' → makeup_cushion / linen_cushion (소속 정보로 판별)
    const unknownItems = [];
    const fixShelfPid = (pid, shelfId) => {
      if (pid !== 'cushion') return pid;
      const r = resolvePid('cushion', { shelfId });
      if (r && r.pid && r.pid !== 'cushion') return r.pid;
      unknownItems.push({ pid: 'cushion', from: 'shelf:' + (shelfId || '?'), units: 1 });
      return null; // 소속 불명 — 삭제하지 않고 legacy.unknownItems 에 보존
    };
    const fixBoothPid = (pid, boothId, brand) => {
      if (pid !== 'cushion') return pid;
      const r = resolvePid('cushion', { boothId, brand });
      if (r && r.pid && r.pid !== 'cushion') return r.pid;
      unknownItems.push({ pid: 'cushion', from: 'box:' + (boothId || '?'), units: 1 });
      return null;
    };
    if (Array.isArray(out.shelves)) {
      for (const rec of out.shelves) {
        if (!Array.isArray(rec.slots)) continue;
        rec.slots = rec.slots.map((p) => (p == null ? p : fixShelfPid(p, rec.id)));
      }
    }
    if (Array.isArray(out.booths)) {
      for (const rec of out.booths) {
        if (!Array.isArray(rec.stock)) continue;
        const next = [];
        for (const it of rec.stock) {
          const fixed = fixBoothPid(it.pid, rec.id, opts.brandOfBooth ? opts.brandOfBooth(rec.id) : null);
          if (fixed) next.push({ ...it, pid: fixed });
          else unknownItems.push({ pid: it.pid, from: 'booth:' + rec.id, units: it.units || 0 });
        }
        rec.stock = next;
      }
    }
    if (out.prices && Object.prototype.hasOwnProperty.call(out.prices, 'cushion')) {
      const v = out.prices.cushion;
      const mapped = resolvePriceKey('cushion', v);
      delete out.prices.cushion;
      for (const [k, pv] of Object.entries(mapped)) if (out.prices[k] == null) out.prices[k] = pv;
      legacy.priceKeyCushion = mapped;   // 공통 가격 설정값 변환 정책 기록
    }
    if (out.holding && out.holding.productId === 'cushion') {
      const r = resolvePid('cushion', {});
      if (r && r.pid !== 'cushion') out.holding.productId = r.pid; else unknownItems.push({ pid: 'cushion', from: 'holding', units: out.holding.units || 0 });
    }
    if (Array.isArray(out.orders)) {
      out.orders = out.orders.map((o) => {
        if (o.productId !== 'cushion') return o;
        const r = resolvePid('cushion', { boothId: o.boothId });
        return { ...o, productId: (r && r.pid !== 'cushion') ? r.pid : 'makeup_cushion' };
      });
    }
    if (unknownItems.length) legacy.unknownItems = [...(legacy.unknownItems || []), ...unknownItems];
    legacy.migratedFrom = from;
    legacy.migratedAt = opts.now || Date.now();
    // v1 에서는 저장된 적 없어 복구 불가한 데이터 명시 (rep·rating·reviews·security·promo·orders·holding 등)
    legacy.unrecoverable = ['rep', 'rating', 'reviews', 'lastRank', 'security', 'promo', 'orders', 'holding', 'floorBoxes', 'stockerCarry', 'vipShopper'];
  }

  // ── P0-02: 기존 오염 stats.sales(금액·건수 혼용) → legacy.salesMixed 로 보존, 복원하지 않음
  if (out.stats && typeof out.stats === 'object') {
    if (out.stats.sales && legacy.salesMixed == null) legacy.salesMixed = out.stats.sales;
    if (fromV1) out.stats.sales = 0;
  }
  out.legacy = legacy;
  out.v = SAVE_VERSION;
  return out;
}

/* localStorage 에서 읽기 — 손상 세이브는 원본을 따로 보관하고 직전본·백업본 순으로 복구 */
export function readSaveWithRecovery(storage, key, opts = {}) {
  const parse = (raw) => {
    if (!raw) return { state: 'missing' };
    try { const d = JSON.parse(raw); return (d && d.v) ? { state: 'ok', data: d, raw } : { state: 'invalid', raw }; }
    catch (e) { return { state: 'corrupt', raw }; }
  };
  const main = parse(storage.getItem(key));
  if (main.state === 'ok') return { data: main.data, source: 'main', recovered: false };
  if (main.state === 'missing') return { data: null, source: 'none', recovered: false };
  // 손상·무효 원본은 삭제하지 않고 별도 키로 보관 (같은 원본은 한 번만)
  let corruptKey = null;
  try {
    let dup = false;
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(key + SAVE_CORRUPT_SUFFIX) && storage.getItem(k) === main.raw) { dup = true; break; } }
    if (!dup) { corruptKey = key + SAVE_CORRUPT_SUFFIX + Date.now(); storage.setItem(corruptKey, main.raw); }
  } catch (e) {}
  const chain = [key + SAVE_PREV_SUFFIX, opts.backupKey, opts.backupKey ? key + SAVE_PREV_SUFFIX : null].filter(Boolean);
  for (const k of chain) {
    const r = parse(storage.getItem(k));
    if (r.state === 'ok') return { data: r.data, source: k, recovered: true, corruptKey };
  }
  return { data: null, source: 'none', recovered: false, corruptKey, corrupt: true };
}

/* 안전 저장 — 직전 정상본을 남기고, 실패 시 기존 세이브를 건드리지 않는다 */
export function writeSaveSafely(storage, key, data) {
  let raw;
  try { raw = JSON.stringify(data); } catch (e) { return { ok: false, reason: 'stringify', error: String(e) }; }
  try { const back = JSON.parse(raw); if (!back || back.v !== SAVE_VERSION) return { ok: false, reason: 'verify' }; }
  catch (e) { return { ok: false, reason: 'verify', error: String(e) }; }
  try {
    const prev = storage.getItem(key);
    if (prev) { try { const pd = JSON.parse(prev); if (pd && pd.v) storage.setItem(key + SAVE_PREV_SUFFIX, prev); } catch (e) {} }
    storage.setItem(key, raw);
    return { ok: true, rawLen: raw.length };
  } catch (e) { return { ok: false, reason: 'storage', error: String(e) }; }
}

/* v1 원본이 아직 남아 있으면 백업 키에 1회만 보존 (일반/마스터 키 분리) */
export function backupLegacySave(storage, key, backupKey) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return false;
    let d; try { d = JSON.parse(raw); } catch (e) { return false; }
    if (!d || Number(d.v) >= SAVE_VERSION) return false;
    if (storage.getItem(backupKey)) return false;   // 이미 백업됨 — 원본 유지
    storage.setItem(backupKey, raw);
    return true;
  } catch (e) { return false; }
}

/* 영업 손익 계산 — 영업이익(발생 기준)과 현금흐름(실제 잔고 변동)을 분리 */
export function dayProfitSummary(G) {
  const st = G.stats || {};
  const inv = G.inv || {};
  const sales = Number(st.daySales) || 0;
  const cogs = Number(st.dayCogs) || 0;
  const wages = Number(st.dayWages) || 0;
  const invLoss = Number(st.dayInventoryLoss) || 0;
  const popFee = Number(st.dayPopFee) || 0;
  const operatingProfit = Math.round(sales + popFee - cogs - wages - invLoss);
  const cashFlow = Math.round((inv.dayCashIn || 0) - (inv.dayCashOut || 0));
  return { sales, cogs, wages, inventoryLoss: invLoss, popFee, operatingProfit, cashFlow, cashIn: inv.dayCashIn || 0, cashOut: inv.dayCashOut || 0 };
}
