// 경제 시스템 공통 처리 구조 — P0 V1.1 (+ R2 검수 수정)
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
// R2: txSeen / returned 맵 장기 용량 정책 — 최근 30일 보관 후 정리, 안전 상한 5000건
export const MAP_KEEP_DAYS = 30;
export const MAP_MAX_ENTRIES = 5000;
// R2: v2 세이브 스키마 필수 필드 (불완전 JSON 을 정상 세이브로 인정하지 않는다)
export const REQUIRED_V1_FIELDS = ['money', 'day', 'brands', 'shelves', 'booths', 'stats', 'floors'];
export const REQUIRED_V2_FIELDS = ['inv', 'orders'];
export const REQUIRED_INV_FIELDS = ['txSeen', 'returned', 'overflow', 'moves', 'cash', 'txLog'];

/* ================= 공통 상태 ================= */
export function createEconomyState(money = 0) {
  return {
    seq: 0, txSeq: 0, itemSeq: 0,
    txSeen: {},          // txId -> { claimed:1, day, cash?:1 } (중복 처리 방지)
    returned: {},        // item uid -> day (동일 상품 참조 중복 반환 방지, 30일 후 정리)
    overflow: {},        // pid -> units (재고 반환 실패 시 안전한 임시 보관)
    moves: [],           // 상품 재고 이동 원장
    cash: [],            // 현금 변동 원장
    txLog: [],           // 거래 기록 (POS·자동매출·VIP·도난 …)
    dayCashIn: 0, dayCashOut: 0,
    dayStartMoney: money,
    mapPrune: null,      // 마지막 맵 정리 기록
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
    mapPrune: (raw.mapPrune && typeof raw.mapPrune === 'object') ? { ...raw.mapPrune } : null,
  };
}

/* ================= 거래 고유 ID · 중복 방지 ================= */
export function nextTxId(G, kind = 'tx') {
  const inv = G.inv;
  inv.txSeq = (inv.txSeq || 0) + 1;
  return `${kind}-d${G.day}-${inv.txSeq}`;
}
/* 거래 게이트 — 같은 txId 는 1회만 통과.
   part 를 주면 같은 거래 ID 의 특정 기록(예: 'cash')이 아직 없을 때만 1회 통과한다.
   txSeen[txId] 는 { claimed:1, day, ...} 객체(구세이브의 숫자 1 값도 호환). */
export function claimTx(G, txId, part = null) {
  const inv = G.inv;
  if (!txId) return false;
  const cur = inv.txSeen[txId];
  if (part) {
    if (cur && typeof cur === 'object' && cur[part]) return false;
    const next = (cur && typeof cur === 'object') ? { ...cur } : (cur ? { claimed: 1 } : { claimed: 1, day: G.day });
    next[part] = 1;
    if (next.day == null) next.day = G.day;
    inv.txSeen[txId] = next;
    return true;
  }
  if (cur) return false;
  inv.txSeen[txId] = { claimed: 1, day: G.day };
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
/* 실제로 G.money 를 바꾸는 곳에서 호출한다.
   txId 를 주면 같은 거래 ID 의 현금 기록은 1회만 남긴다(현금 원장 row.id == 거래 ID). */
export function recordCash(G, kind, delta, note = '', txId = null) {
  const inv = G.inv;
  const amt = Math.round(Number(delta) || 0);
  if (!amt) return 0;
  let id = txId;
  if (txId) {
    if (!claimTx(G, txId, 'cash')) return 0;
  } else {
    id = nextTxId(G, 'cash');
  }
  inv.cash.push({ id, day: G.day, t: +(G.time || 0).toFixed(2), kind, amount: amt, note });
  if (inv.cash.length > LOG_CAP) inv.cash.splice(0, inv.cash.length - LOG_CAP);
  if (amt >= 0) inv.dayCashIn += amt; else inv.dayCashOut += -amt;
  return amt;
}
/* 현금 반영 + 기록을 함께 수행.
   R2: 잔고보다 큰 차감은 실제 차감 가능액까지만 반영한다(예: 잔고 10, 차감 20 → 10 만 차감·기록).
   따라서 "원장 합계 == 실제 잔고 증감" 불변식이 항상 성립한다. 중복 txId 면 아무것도 하지 않고 0 반환. */
export function applyCash(G, kind, delta, note = '', txId = null) {
  let amt = Math.round(Number(delta) || 0);
  if (!amt) return 0;
  const before = Number(G.money) || 0;
  if (amt < 0) {
    const avail = Math.max(0, before);
    amt = -Math.min(avail, -amt);
    if (!amt) return 0;                      // 차감 불가 — 기록 없이 거절
  }
  const applied = recordCash(G, kind, amt, note, txId);
  if (!applied) return 0;
  G.money = before + applied;                // applied 로만 증감 → 원장 == 실제 잔고 증감
  return applied;
}

/* ================= 상품 재고 이동 · 개별 수량 추적 ================= */
export function nextItemUid(G) {
  G.inv.itemSeq = (G.inv.itemSeq || 0) + 1;
  return `u${G.inv.itemSeq}`;
}
/* 같은 상품 참조(uid)를 두 번 반환하지 않는다 — 이미 반환/판매/손실 처리된 uid 면 false.
   uid 가 처리된 일자를 함께 저장해 30일 정리 기준으로 쓴다. */
export function markReturned(G, uid) {
  if (!uid) return true;
  const inv = G.inv;
  if (inv.returned[uid]) return false;
  inv.returned[uid] = (Number(G.day) || 1);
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

/* R2: txSeen / returned 장기 용량 정책 — 최근 keepDays(기본 30일) 초과 항목을 정리하고,
   안전 상한(MAP_MAX_ENTRIES)을 넘으면 오래된 순으로 제거한다.
   최근 30일 내 중복 방지(tx 1회 처리·uid 1회 반환)는 그대로 유지된다. */
export function pruneEconomyMaps(G, opts = {}) {
  const inv = G.inv;
  if (!inv) return { txRemoved: 0, retRemoved: 0, keptTx: 0, keptRet: 0 };
  const keepDays = opts.keepDays != null ? Math.max(1, Number(opts.keepDays)) : MAP_KEEP_DAYS;
  const curDay = Number(G.day) || 1;
  const cutoff = curDay - keepDays;            // day <= cutoff → 보관 기간 초과
  const entryDay = (val, key) => {
    if (val && typeof val === 'object') {
      if (Number.isFinite(Number(val.day))) return Number(val.day);
      if (Number.isFinite(Number(val.d))) return Number(val.d);
    }
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    const m = /-d(\d+)-/.exec(String(key || ''));
    return m ? Number(m[1]) : null;
  };
  let txRemoved = 0, retRemoved = 0;
  const prune = (map, kind) => {
    for (const k of Object.keys(map)) {
      const d = entryDay(map[k], k);
      if (d != null && d <= cutoff) { delete map[k]; if (kind === 'tx') txRemoved++; else retRemoved++; }
    }
    const rest = Object.keys(map);
    if (rest.length > MAP_MAX_ENTRIES) {
      for (let i = 0; i < rest.length - MAP_MAX_ENTRIES; i++) { delete map[rest[i]]; if (kind === 'tx') txRemoved++; else retRemoved++; }
    }
  };
  prune(inv.txSeen, 'tx');
  prune(inv.returned, 'ret');
  inv.mapPrune = { day: curDay, keepDays, txRemoved, retRemoved, keptTx: Object.keys(inv.txSeen).length, keptRet: Object.keys(inv.returned).length };
  return { txRemoved, retRemoved, day: curDay, keepDays, keptTx: inv.mapPrune.keptTx, keptRet: inv.mapPrune.keptRet };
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
  // P0 R2: 발생 인건비와 실지급 인건비 분리
  'dayWagesDue', 'dayWagesUnpaid',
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
  wagesDue: 0,
};

/* ================= 세이브 스키마 검증 (R2) ================= */
/* 불완전 JSON(예: {v:2})을 정상 세이브로 인정하지 않는다. 미래 버전(v > SAVE_VERSION)은 future_version 으로 거부. */
export function validateSaveData(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, reason: 'not_object' };
  const v = Number(d.v);
  if (!Number.isInteger(v) || v < 1) return { ok: false, reason: 'bad_version' };
  if (v > SAVE_VERSION) return { ok: false, reason: 'future_version', version: v };
  for (const f of REQUIRED_V1_FIELDS) {
    const val = d[f];
    if (f === 'money') { if (typeof val !== 'number' || !Number.isFinite(val)) return { ok: false, reason: 'missing_money' }; }
    else if (f === 'day') { if (typeof val !== 'number' || !Number.isFinite(val) || val < 1) return { ok: false, reason: 'missing_day' }; }
    else if (f === 'brands' || f === 'shelves' || f === 'booths') { if (!Array.isArray(val)) return { ok: false, reason: 'missing_' + f }; }
    else if (val == null || typeof val !== 'object' || Array.isArray(val)) return { ok: false, reason: 'missing_' + f };
  }
  if (v >= 2) {
    if (!d.inv || typeof d.inv !== 'object' || Array.isArray(d.inv)) return { ok: false, reason: 'missing_inv' };
    const inv = d.inv;
    if (typeof inv.seq !== 'number' || typeof inv.txSeq !== 'number' || typeof inv.itemSeq !== 'number') return { ok: false, reason: 'bad_inv_seq' };
    for (const k of ['txSeen', 'returned', 'overflow']) {
      if (!inv[k] || typeof inv[k] !== 'object' || Array.isArray(inv[k])) return { ok: false, reason: 'bad_inv_' + k };
    }
    for (const k of ['moves', 'cash', 'txLog']) {
      if (!Array.isArray(inv[k])) return { ok: false, reason: 'bad_inv_' + k };
    }
    if (!Array.isArray(d.orders)) return { ok: false, reason: 'missing_orders' };
  }
  return { ok: true, version: v };
}

/* ================= 세이브 마이그레이션 · 백업 · 복구 ================= */
/* 순수 함수: 같은 입력 → 항상 같은 결과. 이미 v2 인 세이브에 다시 적용해도 결과가 같다(멱등).
   R2: 미래 버전(v > SAVE_VERSION)은 변환·다운그레이드하지 않고 그대로 반환한다. */
export function migrateSave(d, opts = {}) {
  const resolvePid = opts.resolveLegacyPid || ((pid) => ({ pid, unknown: pid === 'cushion' }));
  const resolvePriceKey = opts.resolveLegacyPrice || ((pid, v) => ({ makeup_cushion: v, linen_cushion: v }));
  const from = Number(d.v) || 1;
  // 입력을 변형하지 않도록 깊은 복사
  const out = JSON.parse(JSON.stringify(d));
  if (from > SAVE_VERSION) return out;   // 미래 버전 — 강제 다운그레이드 금지(호출부에서 로드 거부)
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
    // R2: 소속 불명 기록은 호출부에서 정확히 1회만 남긴다(이전: 1개 + units 중복 기록).
    const fixBoothPid = (pid, boothId, brand) => {
      if (pid !== 'cushion') return pid;
      const r = resolvePid('cushion', { boothId, brand });
      if (r && r.pid && r.pid !== 'cushion') return r.pid;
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
          if (!it) continue;
          const fixed = fixBoothPid(it.pid, rec.id, opts.brandOfBooth ? opts.brandOfBooth(rec.id) : null);
          if (fixed) next.push({ ...it, pid: fixed });
          else {
            // 소속 불명 창고 재고 — units 그대로 정확히 1건만 기록 (중복 금지)
            unknownItems.push({ pid: it.pid || 'cushion', from: 'booth:' + rec.id, units: Number(it.units) || 0 });
          }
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
      if (r && r.pid && r.pid !== 'cushion') out.holding.productId = r.pid;
      else unknownItems.push({ pid: 'cushion', from: 'holding', units: Number(out.holding.units) || 0 });   // 소속 불명 — 1건만 기록
    }
    if (Array.isArray(out.orders)) {
      out.orders = out.orders.map((o) => {
        if (!o || o.productId !== 'cushion') return o;
        const r = resolvePid('cushion', { boothId: o.boothId });
        if (r && r.pid && r.pid !== 'cushion') return { ...o, productId: r.pid };
        // R2: 소속 불명 발주를 makeup_cushion 으로 단정하지 않는다 — 원본 pid 유지 + legacy 에 보존 기록
        unknownItems.push({ pid: 'cushion', from: 'order', boothId: o.boothId || null, units: 1 });
        return o;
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

/* localStorage 에서 읽기 — 손상 세이브는 원본을 따로 보관하고 직전본·백업본 순으로 복구.
   R2: 스키마 필수 필드 검사, 미래 버전(v > SAVE_VERSION)은 로드 거부(원본 무수정·덮어쓰기 금지). */
export function readSaveWithRecovery(storage, key, opts = {}) {
  const inspect = (raw) => {
    if (!raw) return { state: 'missing' };
    let d;
    try { d = JSON.parse(raw); } catch (e) { return { state: 'corrupt', raw }; }
    const v = (d && typeof d === 'object' && !Array.isArray(d)) ? Number(d.v) : NaN;
    if (!Number.isInteger(v) || v < 1) return { state: 'invalid', raw, reason: 'bad_version' };
    if (v > SAVE_VERSION) return { state: 'future', raw, data: d, version: v };
    const sv = validateSaveData(d);
    if (!sv.ok) return { state: 'invalid', raw, reason: sv.reason };
    return { state: 'ok', data: d, raw, version: v };
  };
  const main = inspect(storage.getItem(key));
  if (main.state === 'ok') return { data: main.data, source: 'main', recovered: false, version: main.version };
  if (main.state === 'missing') return { data: null, source: 'none', recovered: false };
  if (main.state === 'future') {
    // 미래 버전 — 다운그레이드·손상 격리 복사·자동 덮어쓰기 모두 하지 않고 원본을 그대로 둔 채 거부
    return { data: null, source: 'future', recovered: false, refused: true, future: true, version: main.version, corrupt: false };
  }
  // 손상·무효 원본은 삭제하지 않고 별도 키로 보관 (같은 원본은 한 번만)
  let corruptKey = null;
  try {
    let dup = false;
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(key + SAVE_CORRUPT_SUFFIX) && storage.getItem(k) === main.raw) { dup = true; break; } }
    if (!dup) { corruptKey = key + SAVE_CORRUPT_SUFFIX + Date.now(); storage.setItem(corruptKey, main.raw); }
  } catch (e) {}
  const chain = [key + SAVE_PREV_SUFFIX, opts.backupKey].filter(Boolean);
  for (const k of chain) {
    const r = inspect(storage.getItem(k));
    if (r.state === 'ok') return { data: r.data, source: k, recovered: true, corruptKey, version: r.version, mainReason: main.reason || main.state };
  }
  return { data: null, source: 'none', recovered: false, corruptKey, corrupt: true, mainReason: main.reason || main.state };
}

/* 안전 저장 — 직전 정상본을 남기고, 실패 시 기존 세이브를 건드리지 않는다.
   R2: ① 미래 버전 세이브는 덮어쓰지 않는다. ② 기존 세이브가 v1 이면 backupKey 로 원본 백업 성공을 확인한 뒤에만 v2 로 쓴다. */
export function writeSaveSafely(storage, key, data, opts = {}) {
  let raw;
  try { raw = JSON.stringify(data); } catch (e) { return { ok: false, reason: 'stringify', error: String(e) }; }
  try { const back = JSON.parse(raw); if (!back || back.v !== SAVE_VERSION) return { ok: false, reason: 'verify' }; }
  catch (e) { return { ok: false, reason: 'verify', error: String(e) }; }
  let prevRaw = null, prevParsed = null, prevCorrupt = false;
  try { prevRaw = storage.getItem(key); } catch (e) { prevRaw = null; }
  if (prevRaw) {
    try {
      prevParsed = JSON.parse(prevRaw);
      if (prevParsed && typeof prevParsed === 'object' && Number(prevParsed.v) > SAVE_VERSION) {
        return { ok: false, reason: 'future_version', version: Number(prevParsed.v) };   // 미래 버전 보호 — 덮어쓰기 거부
      }
    } catch (e) { prevCorrupt = true; }
  }
  // v1 → v2 최초 덮어쓰기: 원본 백업 성공 없이는 쓰지 않는다 (기존 v1 보존)
  if (prevParsed && typeof prevParsed === 'object' && Number(prevParsed.v) < SAVE_VERSION) {
    if (!opts.backupKey) return { ok: false, reason: 'legacy_backup_required' };
    const bk = backupLegacySave(storage, key, opts.backupKey);
    if (!bk || bk.ok !== true) return { ok: false, reason: 'legacy_backup_failed', detail: bk || null };
  }
  try {
    if (prevRaw && !prevCorrupt && prevParsed && Number(prevParsed.v) === SAVE_VERSION) {
      try { storage.setItem(key + SAVE_PREV_SUFFIX, prevRaw); } catch (e) {}
    }
    storage.setItem(key, raw);
    return { ok: true, rawLen: raw.length };
  } catch (e) { return { ok: false, reason: 'storage', error: String(e) }; }
}

/* v1 원본이 아직 남아 있으면 백업 키에 1회만 보존 (일반/마스터 키 분리).
   R2 반환값: { ok:true, action:'backed'|'exists'|'not-legacy'|'none' } 또는 { ok:false, action, reason }
   실패 시 호출부(v1→v2 덮어쓰기)는 저장을 중단하고 기존 v1 을 보존해야 한다. */
export function backupLegacySave(storage, key, backupKey) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { ok: true, action: 'none' };
    let d;
    try { d = JSON.parse(raw); } catch (e) { return { ok: false, action: 'parse', reason: 'parse' }; }
    if (!d || typeof d !== 'object' || Number(d.v) >= SAVE_VERSION) return { ok: true, action: 'not-legacy' };
    const existing = storage.getItem(backupKey);
    if (existing) return { ok: existing === raw, action: existing === raw ? 'exists' : 'exists-mismatch', raw: existing };
    storage.setItem(backupKey, raw);
    if (storage.getItem(backupKey) !== raw) return { ok: false, action: 'verify', reason: 'verify' };
    return { ok: true, action: 'backed', rawLen: raw.length };
  } catch (e) { return { ok: false, action: 'error', reason: 'storage', error: String(e) } };
}

/* 영업 손익 계산 — 영업이익(발생 기준)과 현금흐름(실제 잔고 변동)을 분리.
   R2: cogs 는 표준원가(BY_ID.cost) 기준 매출원가(cogsBasis:'standard') — 실제 발주 취득원가는 발주 지출(daySpend)로 별도 집계.
       인건비는 발생 인건비(wages: dayWagesDue, 없으면 dayWages)와 실지급액(wagesPaid: dayWages)을 분리한다. */
export function dayProfitSummary(G) {
  const st = G.stats || {};
  const inv = G.inv || {};
  const sales = Number(st.daySales) || 0;
  const cogs = Number(st.dayCogs) || 0;                 // 표준원가(BY_ID.cost) 기준 매출원가
  const wagesPaid = Number(st.dayWages) || 0;           // 실지급 인건비(현금 차감분)
  const wagesAccrued = (st.dayWagesDue != null) ? (Number(st.dayWagesDue) || 0) : wagesPaid;   // 발생 인건비
  const wagesUnpaid = Math.max(0, wagesAccrued - wagesPaid);
  const invLoss = Number(st.dayInventoryLoss) || 0;
  const popFee = Number(st.dayPopFee) || 0;
  const operatingProfit = Math.round(sales + popFee - cogs - wagesAccrued - invLoss);
  const cashFlow = Math.round((inv.dayCashIn || 0) - (inv.dayCashOut || 0));
  return {
    sales, cogs, cogsBasis: 'standard',
    wages: wagesAccrued, wagesPaid, wagesUnpaid,
    inventoryLoss: invLoss, popFee, operatingProfit, cashFlow,
    cashIn: inv.dayCashIn || 0, cashOut: inv.dayCashOut || 0,
  };
}
