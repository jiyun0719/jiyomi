/* GPT PR #20 사후 검수 HOLD 해제 — _restoreOverflowOne 예외 방어 반례 회귀 테스트 (2027-01-01)
   실행: node --test dept-store-3d-demo/tests/restore_overflow_guard_test.mjs

   G1. overflowAdd 예외(throw·매대 경로 load_shelf): 조용히 0 반환하지 않는다 —
       실패 건·수량·상품 집계(G.restoreOverflowFail) + G.restoreSaveGuard 보호 플래그 + G.saveBlocked ·
       콘솔 에러 명시 · 원본 세이브를 <saveKey>-restore-guard-backup 키에 1회 보존(원본 키 무수정) · 사용자 경고 토스트 1회
   G2. overflowAdd 예외(부스 경로 load_booth·2건): 실패 2건·수량 7개 누적 집계 · 토스트는 1회만 · 성공분(eggs 8)은 overflow 유지
   G3. logMove 예외(throw): 상품(overflow)은 보존·복원 유지, 원장 누락만 logCount/logQty/logItems 로 집계 —
       상품 실패(count) 0 이므로 저장 차단 없음(정상 저장 가능)
   G4. 호출부(L8536·8576) 확인 → 실패 1건 이상이면 원본 세이브 자동/수동 덮어쓰기 차단:
       saveGame(false)=false · reason 'restore_guard' · 저장소 스냅샷 무손상 · saveRev 불변 · 수동 저장은 경고 토스트
       (대조군: guard 를 끄면 같은 저장이 정상 성공하고 백업 키의 원본은 그대로 남는다)
   G5. 정상 복원 무영향: 집계 0 · 보호 플래그 false · 백업 키 생성 0 · 토스트/에러 0 · 저장 정상 성공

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

/* ---------- 원문 추출: _restoreOverflowOne 가드 3함수 + applySave 진열·창고 복원 구간 ---------- */
const GUARD_FNS = ['_restoreOverflowStat', '_restoreOverflowOne', '_restoreSaveGuard'];
const guardFnsSrc = GUARD_FNS.map((n) => extractFn(gameSrc, n)).join('\n');
const restoreStart = gameSrc.indexOf('// 진열 재고 복원 — 구세이브 변형');
const restoreEnd = gameSrc.indexOf('  // 직원\n  if (d.staff && d.staff.stocker) createStocker', restoreStart);
assert.ok(restoreStart > 0 && restoreEnd > restoreStart, 'applySave 진열·창고 복원 구간 추출 실패');
const restoreSnippet = gameSrc.slice(restoreStart, restoreEnd);
assert.ok(restoreSnippet.includes('_restoreSaveGuard(pid, 1, \'load_shelf\')'), '매대 호출부(L8536) 가드 호출 누락');
assert.ok(restoreSnippet.includes('_restoreSaveGuard(it.pid, units, \'load_booth\')'), '부스 호출부(L8576) 가드 호출 누락');
const restoreRunner = new Function('env', 'd', `with (env) {\n${guardFnsSrc}\n${restoreSnippet}\n}`);

/* ---------- 원문 추출: saveGame 파이프라인 ---------- */
const SAVE_FNS = ['saveBackupKey', 'serializeInv', 'collectUnpaid', 'serializeVipShopper', 'saveGame'];
// PR #52 — saveGame payload 의 security·guards 정규화 헬퍼(같은 스코프에 컴파일, env 에는 자리 목록 길이만 공급)
const SAVE_HELPERS = ['normalizeSecurityLevel', 'securityGuardCount'];
const saveFnSrcs = SAVE_FNS.map((n) => extractFn(gameSrc, n)).concat(SAVE_HELPERS.map((n) => extractFn(gameSrc, n)));
const saveHarness = new Function('env', `with (env) {\n${saveFnSrcs.join('\n')}\nreturn { ${SAVE_FNS.join(', ')} };\n}`);

const SAVE_KEY = EconReal.SAVE_KEY_NORMAL;
const GUARD_BACKUP_KEY = SAVE_KEY + '-restore-guard-backup';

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

const fmtArgs = (a) => a.map((x) => {
  if (x instanceof Error) return `${x.name}: ${x.message}`;
  if (typeof x === 'string') return x;
  try { return JSON.stringify(x); } catch (e) { return String(x); }
}).join(' ');

function mkShelf(id, max, o = {}) {
  return {
    id, max, isGondola: !!o.isGondola, active: o.active !== false,
    slotPid: new Array(max).fill(null), items: [], _stacks: [],
    clearItems() { this.items = []; this.slotPid.fill(null); },
    addItem(animate, pid, i) {
      if (o.throwOnSlot === i) throw new Error('boom');
      if (o.rejectAll) return false;
      if (i == null || i < 0 || i >= this.max || this.slotPid[i] != null) return false;
      this.slotPid[i] = pid; this.items.push(pid); return true;
    },
  };
}
function mkBooth(id) {
  return { id, rack: { boxes: [] }, group: { visible: true, remove() {} } };
}

/* 복원 하네스 + saveGame 하네스를 같은 G · localStorage 위에서 함께 돌리는 환경 */
function makeEnv(opts = {}) {
  const calls = { toast: [], warn: [], error: [], renderSaveBlockedUI: 0, updateSaveLabel: 0 };
  const storage = opts.storage || makeStorage();
  const econ = { ...EconReal, ...(opts.econ || {}) };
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
    customers: [], registers: [], vipShopper: null, stats: {}, legacy: {},
    inv: EconReal.createEconomyState(50000), time: 12.5, dayStartMoney: 50000,
    saveBlocked: false, saveRefused: false, saveConfirmBlocked: false, lastSaveResult: null,
    restoreOverflowFail: null, restoreSaveGuard: false,
    ...(opts.G || {}),
  };
  const W = opts.W || { shelves: [], booths: [], interactables: [] };
  const BY_ID = opts.BY_ID || { milk: { id: 'milk', qty: 6, short: '우유' }, eggs: { id: 'eggs', qty: 10, short: '달걀' }, butter: { id: 'butter', qty: 4, short: '버터' } };
  const env = {
    G, W, BY_ID, Econ: econ, MASTER: false, F1_STAGES: [1, 2, 3, 4], playerLook: { hair: 'short' },
    SECURITY_GUARD_POSTS: [{}, {}],   // PR #52 — normalizeSecurityLevel 이 참조하는 보안요원 자리 수(최대 Lv.2)
    JSON, String, Number, Math, Date, Object, Array, Boolean,
    console: {
      log() {},
      warn: (...a) => calls.warn.push(fmtArgs(a)),
      error: (...a) => calls.error.push(fmtArgs(a)),
    },
    saveKey: () => (opts.master ? EconReal.SAVE_KEY_MASTER : EconReal.SAVE_KEY_NORMAL),
    localStorage: storage,
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    renderSaveBlockedUI() { calls.renderSaveBlockedUI++; },
    toast(html, cls) { calls.toast.push([cls || '', String(html)]); },
    updateSaveLabel() { calls.updateSaveLabel++; },
    restoreGondolaFromSave() { return { placed: 0, overflow: 0 }; },
    _gondolaOverflowOne() {},
    addBoxToBooth(b, pid, units) {
      const u = (Number.isFinite(Number(units)) && Number(units) > 0) ? Math.floor(Number(units)) : ((BY_ID[pid] && BY_ID[pid].qty) || 1);
      const box = { productId: pid, units: u, booth: b, group: {} };
      b.rack.boxes.push(box); G.boxes.push(box);
      return box;
    },
  };
  const api = saveHarness(env);
  return {
    env, G, W, storage, api, calls,
    run(d) { restoreRunner(env, d); },
    overflow() { return { ...G.inv.overflow }; },
    overflowTotal() { return Object.values(G.inv.overflow).reduce((a, b) => a + b, 0); },
  };
}

/* =========================================================================
   G1. overflowAdd 예외 — 매대 경로(load_shelf)
   ========================================================================= */
test('G1. overflowAdd throw(매대 경로) — 조용히 0 반환하지 않고 실패 건·수량 집계 · 보호 플래그 · 콘솔 에러 · 원본 백업 보존 · 경고 토스트', () => {
  const ORIGINAL_RAW = JSON.stringify({ v: EconReal.SAVE_VERSION, day: 7, money: 12345, sentinel: 'ORIGINAL-SAVE' });
  const storage = makeStorage({ [SAVE_KEY]: ORIGINAL_RAW });
  const E = makeEnv({
    storage,
    W: { shelves: [mkShelf('bo_mode_0', 4, { rejectAll: true })], booths: [], interactables: [] },
    econ: {
      overflowAdd(G0, pid, units) {
        if (pid === 'milk') throw new Error('overflow store failed');
        return EconReal.overflowAdd(G0, pid, units);
      },
    },
  });
  const d = { shelves: [{ id: 'bo_mode_0', slots: ['milk', 'eggs', 'butter'] }], gondola: [], booths: [] };
  assert.doesNotThrow(() => E.run(d), 'overflowAdd 예외로 불러오기가 중단되면 안 된다');

  // 실패분(milk)은 overflow 에도 못 들어갔고, 성공분(eggs·butter)은 overflow 보관 유지
  assert.deepEqual(E.overflow(), { eggs: 1, butter: 1 });
  assert.equal(E.overflowTotal(), 2);

  // 실패 건·수량·상품 집계(조용한 0 반환 금지)
  const f = E.G.restoreOverflowFail;
  assert.ok(f && typeof f === 'object', 'G.restoreOverflowFail 집계 객체가 있어야 함');
  assert.equal(f.count, 1, '실패 건 1');
  assert.equal(f.qty, 1, '실패 수량 1');
  assert.deepEqual(f.items, [{ pid: 'milk', units: 1, from: 'load_shelf' }], '실패 상품 보존');
  assert.equal(f.logCount, 0);
  assert.equal(f.logQty, 0);

  // 원본 세이브 덮어쓰기 보호 플래그 + 경고 상태
  assert.equal(E.G.restoreSaveGuard, true, '원본 세이브 보호 플래그');
  assert.equal(E.G.saveBlocked, true, '저장 경고(배너·confirm) 상태');
  assert.equal(f.warned, true);
  assert.equal(f.preservedKey, GUARD_BACKUP_KEY, '원본 백업 키 기록');

  // 원본 백업 키에 최초 원본 그대로 1회 보존 · 원본 키는 무수정
  assert.equal(storage.getItem(GUARD_BACKUP_KEY), ORIGINAL_RAW, '백업 키 = 원본 원문');
  assert.equal(storage.getItem(SAVE_KEY), ORIGINAL_RAW, '원본 키 무수정');

  // 콘솔 에러 명시
  assert.ok(E.calls.error.some((t) => t.includes('[restore] overflowAdd 실패') && t.includes('milk') && t.includes('overflow store failed')), 'console.error 기록: ' + JSON.stringify(E.calls.error));

  // 사용자 경고 토스트 1회(warn)
  assert.equal(E.calls.toast.length, 1, '토스트 1회');
  assert.equal(E.calls.toast[0][0], 'warn');
  assert.ok(E.calls.toast[0][1].includes('임시 보관(overflow)에 넣지 못했습니다') && E.calls.toast[0][1].includes('실패 1건 · 1개'), '토스트 문구: ' + E.calls.toast[0][1]);
  assert.ok(E.calls.renderSaveBlockedUI >= 1, '저장 배너 갱신 경로 호출');
});

/* =========================================================================
   G2. overflowAdd 예외 — 부스 경로(load_booth) · 2건 누적
   ========================================================================= */
test('G2. overflowAdd throw(부스 경로) 2건 — 실패 2건·7개 누적 · 성공분(eggs 8) 보존 · 토스트는 1회만 · 백업 키는 최초 원본 유지', () => {
  const ORIGINAL_RAW = '{"v":2,"day":3,"sentinel":"BOOTH-ORIGINAL"}';
  const storage = makeStorage({ [SAVE_KEY]: ORIGINAL_RAW });
  const E = makeEnv({
    storage,
    W: { shelves: [], booths: [mkBooth('bo_other')], interactables: [] },
    econ: {
      overflowAdd(G0, pid, units) {
        if (pid === 'milk') throw new Error('quota');
        return EconReal.overflowAdd(G0, pid, units);
      },
    },
  });
  const d = {
    shelves: [], gondola: [],
    booths: [
      { id: 'bo_mode_deleted', stock: [{ pid: 'milk', units: 5 }, { pid: 'eggs', units: 8 }] },   // 부스 삭제됨 → 전부 overflow 경로
      { id: 'bo_mode_deleted_2', stock: [{ pid: 'milk', units: 2 }] },
    ],
  };
  assert.doesNotThrow(() => E.run(d));
  const f = E.G.restoreOverflowFail;
  assert.equal(f.count, 2, '실패 2건');
  assert.equal(f.qty, 7, '실패 수량 5+2=7');
  assert.deepEqual(f.items, [
    { pid: 'milk', units: 5, from: 'load_booth' },
    { pid: 'milk', units: 2, from: 'load_booth' },
  ]);
  assert.deepEqual(E.overflow(), { eggs: 8 }, '성공분은 overflow 보관 유지');
  assert.equal(E.G.restoreSaveGuard, true);
  assert.equal(E.calls.toast.length, 1, '경고 토스트는 1회만(스팸 금지)');
  assert.ok(E.calls.toast[0][1].includes('실패 1건 · 5개'), '첫 실패 시점 문구: ' + E.calls.toast[0][1]);
  assert.equal(storage.getItem(GUARD_BACKUP_KEY), ORIGINAL_RAW, '백업은 최초 원본 그대로');
  assert.equal(E.calls.error.length, 2, '실패마다 console.error 2건');
  assert.ok(E.calls.error.every((t) => t.includes('[restore] overflowAdd 실패') && t.includes('load_booth')));
});

/* =========================================================================
   G3. logMove 예외 — 상품 보존 · 원장 누락 감지 · 저장 차단 없음
   ========================================================================= */
test('G3. logMove throw — 상품(overflow) 보존·복원 유지 · 원장 누락만 logCount/logQty/logItems 집계 · 저장 차단 없음', () => {
  const ORIGINAL_RAW = '{"v":2,"day":5,"sentinel":"LOG-ORIGINAL"}';
  const storage = makeStorage({ [SAVE_KEY]: ORIGINAL_RAW });
  const E = makeEnv({
    storage,
    W: { shelves: [mkShelf('bo_mode_0', 4, { rejectAll: true })], booths: [], interactables: [] },
    econ: { logMove() { throw new Error('ledger down'); } },
  });
  const d = { shelves: [{ id: 'bo_mode_0', slots: ['milk', 'eggs'] }], gondola: [], booths: [] };
  assert.doesNotThrow(() => E.run(d));

  // 상품 복원 자체는 유지 — overflow 에 둘 다 보관
  assert.deepEqual(E.overflow(), { milk: 1, eggs: 1 }, 'logMove 예외여도 상품 보존');
  assert.equal(E.overflowTotal(), 2);

  const f = E.G.restoreOverflowFail;
  assert.equal(f.count, 0, '상품 보관 실패 0');
  assert.equal(f.qty, 0);
  assert.deepEqual(f.items, []);
  assert.equal(f.logCount, 2, '원장 누락 2건 감지');
  assert.equal(f.logQty, 2, '원장 누락 수량 2');
  assert.deepEqual(f.logItems, [
    { pid: 'milk', units: 1, from: 'load_shelf' },
    { pid: 'eggs', units: 1, from: 'load_shelf' },
  ]);
  assert.equal(E.G.restoreSaveGuard, false, '상품 유실 아님 → 저장 차단 없음');
  assert.notEqual(E.G.saveBlocked, true);
  assert.equal(f.warned, false);
  assert.equal(E.calls.toast.length, 0, '토스트 없음(복원 유지)');
  assert.equal(storage.getItem(GUARD_BACKUP_KEY), null, '백업 키 생성 없음');
  assert.ok(E.calls.warn.some((t) => t.includes('[restore] logMove 실패') && t.includes('ledger down')), 'console.warn 누락 감지 기록');
  assert.equal(E.calls.error.length, 0);

  // 저장 차단 없음 — 자동 저장이 정상 성공한다
  assert.equal(E.api.saveGame(false), true, 'logMove 누락만으로 저장이 막히면 안 된다');
  assert.equal(E.G.lastSaveResult.ok, true);
});

/* =========================================================================
   G4. 호출부 확인 → 실패 1건 이상이면 원본 세이브 덮어쓰기 차단
   ========================================================================= */
test('G4. 복원 실패 1건 이상 → 원본 세이브 자동·수동 덮어쓰기 차단(reason restore_guard) · 저장소 무손상 · 대조군(guard off)은 정상 저장', () => {
  const E = makeEnv({
    W: { shelves: [mkShelf('bo_mode_0', 4, { rejectAll: true })], booths: [mkBooth('bo_mode')], interactables: [] },
    econ: {
      overflowAdd(G0, pid, units) {
        if (pid === 'milk') throw new Error('overflow store failed');
        return EconReal.overflowAdd(G0, pid, units);
      },
    },
  });
  // 1) 먼저 정상 저장본을 만들어 둔다(원본 세이브)
  assert.equal(E.api.saveGame(true), true, '사전 정상 저장');
  const originalRaw = E.storage.getItem(SAVE_KEY);
  assert.ok(originalRaw && JSON.parse(originalRaw).v === EconReal.SAVE_VERSION, '원본 세이브 존재');
  const revBefore = E.G.saveRev;

  // 2) 복원 실패(overflowAdd throw) — 호출부(L8536 매대 경로)가 가드를 켠다
  E.run({ shelves: [{ id: 'bo_mode_0', slots: ['milk', 'eggs'] }], gondola: [], booths: [] });
  assert.equal(E.G.restoreSaveGuard, true, '가드 활성');
  assert.equal(E.G.restoreOverflowFail.count, 1);
  assert.equal(E.storage.getItem(GUARD_BACKUP_KEY), originalRaw, '실패 시점 원본이 백업 키에 보존');
  assert.equal(E.storage.getItem(SAVE_KEY), originalRaw, '원본 키 무수정');
  const snapAfterGuard = E.storage.snapshot();
  const toastBefore = E.calls.toast.length;
  const renderBefore = E.calls.renderSaveBlockedUI;

  // 3) 자동 저장(쓰로틀·틱) → 차단, 저장소 무손상
  const autoRet = E.api.saveGame(false);
  assert.equal(autoRet, false, '자동 저장 차단');
  assert.equal(E.G.lastSaveResult.ok, false);
  assert.equal(E.G.lastSaveResult.reason, 'restore_guard');
  assert.equal(E.G.saveRev, revBefore, 'saveRev 불변');
  assert.equal(E.storage.snapshot(), snapAfterGuard, '자동 저장 시도 후 저장소 무손상');
  assert.ok(E.calls.renderSaveBlockedUI > renderBefore, '배너 갱신 호출');
  assert.equal(E.calls.toast.length, toastBefore, '자동 저장 차단은 토스트 없음');

  // 4) 수동 저장 → 차단 + 경고 토스트, 저장소 무손상
  const manRet = E.api.saveGame(true);
  assert.equal(manRet, false, '수동 저장도 원본 보호 중에는 차단');
  assert.equal(E.G.lastSaveResult.reason, 'restore_guard');
  assert.equal(E.storage.snapshot(), snapAfterGuard, '수동 저장 시도 후 저장소 무손상');
  assert.equal(E.calls.toast.length, toastBefore + 1, '수동 저장 차단 경고 1회');
  assert.equal(E.calls.toast.at(-1)[0], 'warn');
  assert.ok(E.calls.toast.at(-1)[1].includes('저장을 멈췄습니다'));
  assert.equal(E.storage.getItem(GUARD_BACKUP_KEY), originalRaw, '백업 원본 그대로');

  // 5) 대조군: 가드를 끄면 같은 수동 저장이 정상 성공하고, 백업 키의 원본은 그대로 남는다
  E.G.restoreSaveGuard = false;
  const ctrlRet = E.api.saveGame(true);
  assert.equal(ctrlRet, true, '대조군 저장 성공');
  assert.equal(E.G.lastSaveResult.ok, true);
  assert.equal(E.G.saveRev, revBefore + 1);
  assert.notEqual(E.storage.getItem(SAVE_KEY), originalRaw, '대조군은 새로 저장됨(차단 원인이 가드임을 증명)');
  assert.equal(E.storage.getItem(GUARD_BACKUP_KEY), originalRaw, '백업 키의 원본은 덮여도 그대로 보존');
});

/* =========================================================================
   G5. 정상 복원 무영향
   ========================================================================= */
test('G5. 정상 복원 무영향 — 집계 0 · 보호 플래그 false · 백업 키 0 · 토스트/에러 0 · 저장 정상 성공', () => {
  const ORIGINAL_RAW = '{"v":2,"day":9,"sentinel":"NORMAL-ORIGINAL"}';
  const storage = makeStorage({ [SAVE_KEY]: ORIGINAL_RAW });
  const keysBefore = storage.keys();
  const E = makeEnv({ storage, W: { shelves: [mkShelf('bo_mode_0', 8)], booths: [mkBooth('bo_mode')], interactables: [] } });
  const d = {
    shelves: [{ id: 'bo_mode_0_v2', slots: ['milk', 'milk', 'eggs'] }],   // 매대 ID 변경 → 정상 overflow 경로
    gondola: [],
    booths: [{ id: 'bo_mode', stock: [{ pid: 'milk', units: 4 }] }],     // 정상 부스 복원
  };
  assert.doesNotThrow(() => E.run(d));
  assert.deepEqual(E.overflow(), { milk: 2, eggs: 1 }, '정상 overflow 보관 유지');
  assert.equal(E.G.boxes.length, 1, '정상 부스 상자 복원');
  assert.equal(E.G.boxes[0].units, 4);

  const f = E.G.restoreOverflowFail;
  assert.equal(f.count, 0);
  assert.equal(f.qty, 0);
  assert.deepEqual(f.items, []);
  assert.equal(f.logCount, 0);
  assert.equal(f.logQty, 0);
  assert.deepEqual(f.logItems, []);
  assert.equal(f.preservedKey, null);
  assert.equal(f.warned, false);
  assert.equal(E.G.restoreSaveGuard, false, '보호 플래그 꺼짐');
  assert.notEqual(E.G.saveBlocked, true);
  assert.equal(E.calls.toast.length, 0, '토스트 0');
  assert.equal(E.calls.error.length, 0, '에러 0');
  assert.equal(E.calls.warn.length, 0, '경고 0');
  assert.deepEqual(storage.keys(), keysBefore, '백업 키가 새로 생기지 않는다');
  assert.equal(storage.getItem(SAVE_KEY), ORIGINAL_RAW, '복원만으로는 저장소 무수정');

  // 정상 저장 성공
  assert.equal(E.api.saveGame(false), true, '정상 자동 저장 성공');
  assert.equal(E.G.lastSaveResult.ok, true);
  assert.notEqual(storage.getItem(SAVE_KEY), ORIGINAL_RAW, '저장 반영');
});
