/* PR #56 — 발주 즉시 하역장 도착(12초→0초) 단위·회귀 검증 (2027-01-02 · feat/instant-dock-delivery-20270102)
   실행: node --test dept-store-3d-demo/tests/pr56_instant_delivery_unit_test.mjs

   A. 문구 전수 정정 — game.js·i18n.js·index.html 에 "12초" 0건 · "즉시 1F 서측 하역장 도착" 문구 존재 · first3minHint 대기 문구
   B. orderBox 즉시 입고(실제 원문 추출 실행 + 실제 warehouse.js/economy.js):
      · orderBox 호출 즉시(시간 진행 0) 1F 서측 하역장에 상자 +1 · G.orders 대기 0 · 원장 supplier→order→dock:1F · txId 일치 · 잔고 차감
      · 비발주(silent=false) 토스트에 "즉시 1F 서측 하역장 도착" · "12초" 0건
   C. 슬롯 만석(12/12) — 13번째 발주는 기존 12초 대기 큐(G.orders)로 안전 폴백(at=G.time+12) · 자리 나면 도착 · 유실 0
   D. 구세이브 G.orders 호환 — 남아 있던 remaining 대기 주문이 정상 도착(오류 0) · remaining 0 은 다음 틱 즉시 도착
   E. 하네스 호환 — deliverBox 가 없는 추출 하네스(cto_v2 등)에서는 기존처럼 G.orders 에 남는다(기존 테스트 계약 유지)
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(jsDir, 'i18n.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const Econ = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);
const WH = await import(url.pathToFileURL(path.join(jsDir, 'warehouse.js')).href);
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);

/* ---------- products.js 실제 데이터 로드 (three/textures 스텁 사본) ---------- */
const productStub = [
  'const THREE = { ClampToEdgeWrapping: 1 };',
  'const productAtlas = () => ({});',
  'const wrapCanvas = () => ({});',
  'const productLabelCanvas = () => ({ toDataURL: () => "" });',
  'const textureFrom = () => ({});',
  'const attachProductGLB = () => {};',
  'const glbEffectiveSize = (k, size) => size;',
  'const L = {};',
  '',
].join('\n');
const strippedProducts = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8').replace(/^import .*$/gm, '');
const tmpProducts = path.join(os.tmpdir(), `mgd_pr56_products_${process.pid}.mjs`);
fs.writeFileSync(tmpProducts, productStub + strippedProducts);
const Prod = await import(url.pathToFileURL(tmpProducts).href);
fs.unlinkSync(tmpProducts);

/* ---------- game.js 함수 추출 하네스 (기본값 괄호 통과 후 본문 중괄호 계산) ---------- */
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

const FN = {
  wholesaleOf: extractFn(gameSrc, 'wholesaleOf'),
  boxPriceOf: extractFn(gameSrc, 'boxPriceOf'),
  orderBox: extractFn(gameSrc, 'orderBox'),
  deliverBox: extractFn(gameSrc, 'deliverBox'),
  dockBoxCount: extractFn(gameSrc, 'dockBoxCount'),
  hasStockedAnyShelf: extractFn(gameSrc, 'hasStockedAnyShelf'),
  first3minStep: extractFn(gameSrc, 'first3minStep'),
  first3minHint: extractFn(gameSrc, 'first3minHint'),
};
for (const [k, v] of Object.entries(FN)) assert.ok(v, `game.js 함수 추출 실패: ${k}`);

/* ---------- 실행 환경 — 실제 warehouse.js·layout.js·economy.js 를 그대로 사용 ---------- */
function makeEnv(opts = {}) {
  const money = opts.money != null ? opts.money : 500000;
  const G = {
    day: 1, time: opts.time != null ? opts.time : 100.5, money, difficulty: 'normal',
    brands: new Set(opts.brands || ['lumiere']),
    prices: {}, orders: opts.orders || [], wholesale: null, stats: {}, phase: 'play',
    warehouse: opts.warehouse || WH.createWarehouseState(),
    inv: Econ.createEconomyState(money), boxes: [],
  };
  const toasts = [], audioLog = [], warns = [];
  const calls = { sync: 0, markSave: 0, hud: 0, reclaim: 0, renderTablet: 0 };
  const booths = opts.booths || [
    { id: 'bo_lum', brand: 'lumiere', floor: 0, group: { visible: true }, rack: { boxes: [], slots: new Array(6).fill({}) } },
  ];
  const env = {
    G, W: { booths, interactables: [] }, Econ,
    PRODUCTS: Prod.PRODUCTS, BY_ID: Prod.BY_ID, BRAND_BY_ID: Prod.BRAND_BY_ID,
    Math, Number, Object, String, Array, JSON,
    console: { warn: (...a) => warns.push(a.map(String).join(' ')), log() {} },
    confirmSaveBlocked: () => true,
    toast(html, cls) { toasts.push([cls || '', String(html)]); },
    brandName: (id) => (Prod.BRAND_BY_ID[id] ? Prod.BRAND_BY_ID[id].name : id),
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    updateHUD() { calls.hud++; },
    markSave() { calls.markSave++; },
    statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    ensureInv() { if (!G.inv) G.inv = Econ.createEconomyState(G.money); return G.inv; },
    audio: { confirm() { audioLog.push('confirm'); }, error() { audioLog.push('error'); }, delivery() { audioLog.push('delivery'); } },
    diff: () => ({ price: 1 }),
    boothForProduct: (pid) => { const p = Prod.BY_ID[pid]; return p ? (booths.find((b) => b.brand === p.brand) || null) : null; },
    depotDef: Layout.depotDef,
    arrivalDepotFloor: WH.arrivalDepotFloor,
    placeDeliveryBox: WH.placeDeliveryBox,
    syncWarehouseBoxes() { calls.sync++; return WH.listDeliveryBoxes(G.warehouse).length; },
    reclaimOverflow() { calls.reclaim++; return { count: 0 }; },
    renderTablet() { calls.renderTablet++; },
    tabletTab: 'order',
  };
  const withDeliver = opts.withDeliver !== false;
  const code = `
    ${FN.wholesaleOf}
    ${FN.boxPriceOf}
    ${FN.orderBox}
    ${withDeliver ? FN.deliverBox : ''}
    return { wholesaleOf, boxPriceOf, orderBox${withDeliver ? ', deliverBox' : ''} };
  `;
  const api = new Function('env', `with (env) {\n${code}\n}`)(env);
  return { env, G, api, toasts, audioLog, warns, calls, booths };
}

/* ================= A. 문구 전수 정정 ================= */
test('A1. "12초" 문구 0건 — game.js · i18n.js · index.html (주문/발주 안내)', () => {
  for (const [name, src] of [['game.js', gameSrc], ['i18n.js', i18nSrc], ['index.html', htmlSrc]]) {
    assert.equal(/12\s*초/.test(src), false, `${name} 에 "12초" 문구가 남아 있으면 실패`);
  }
  // 다른 js 파일에도 12초 안내가 없다
  for (const f of fs.readdirSync(jsDir)) {
    if (!f.endsWith('.js')) continue;
    const s = fs.readFileSync(path.join(jsDir, f), 'utf8');
    assert.equal(/12\s*초/.test(s), false, `${f} 에 "12초" 문구 잔존`);
  }
  // 새 문구 — 즉시 도착 안내
  assert.ok(gameSrc.includes('즉시 1F 서측 하역장 도착'), 'first3minHint 즉시 도착 문구');
  assert.ok(gameSrc.includes('발주한 상자는 즉시 1F 서측 하역장'), '주문 탭 ord-note 즉시 입고 문구');
  assert.ok(gameSrc.includes('발주 즉시 입고'), '장바구니 바 즉시 입고 문구');
  assert.ok(gameSrc.includes('즉시 1F 서측 하역장으로 입고'), '장바구니 일괄 발주 토스트');
  assert.ok(gameSrc.includes('즉시 ${_destId === \'1F\' ? \'1F 서측 하역장\' : _destId + \' 공용 창고\'} 도착'), 'orderBox 토스트 즉시 도착');
  assert.ok(gameSrc.includes('하역장 자리 부족으로 대기 중'), '상태 탭 대기 안내(12초 문구 제거)');
  // 현장 제보 반영 — 실내에서 정문을 나갈 때(+z) 서측 하역장은 오른쪽: "정문 밖 왼쪽" 0건
  assert.equal(/정문 밖 왼쪽/.test(gameSrc), false, 'game.js 에 "정문 밖 왼쪽" 잔존');
  assert.equal(/정문 밖 왼쪽/.test(i18nSrc), false, 'i18n.js 에 "정문 밖 왼쪽" 잔존');
  assert.equal(/정문 밖 왼쪽/.test(htmlSrc), false, 'index.html 에 "정문 밖 왼쪽" 잔존');
  assert.ok(gameSrc.includes('1F 서측 하역장(정문 밖 오른쪽)'), 'deliverBox 입고 토스트 오른쪽');
  assert.ok(gameSrc.includes('발주한 상자는 즉시 1F 서측 하역장(정문 밖 오른쪽)으로 입고됩니다'), '주문 탭 ord-note 오른쪽');
  assert.ok(gameSrc.includes('1F 서측 하역장(정문 밖 오른쪽)에서 상자 수령'), '빈 매장 시작 토스트 오른쪽');
  assert.ok(gameSrc.includes('정문 밖 오른쪽(서측) · ${Math.max(1, Math.round(dd))}m · E로 줍기'), '하역장 방향 안내 오른쪽');
  assert.ok(gameSrc.includes('(정문 밖 오른쪽)  ›  ③ 매대 진열'), 'first3minHint 오른쪽');
});

test('A2. first3minHint — 미도착 대기 분기가 "즉시 1F 서측 하역장 도착" 안내(12초 0건)', () => {
  const mk = (G, W) => new Function('env', `with (env) {\n${FN.dockBoxCount}\n${FN.hasStockedAnyShelf}\n${FN.first3minStep}\n${FN.first3minHint}\nreturn { first3minStep, first3minHint };\n}`)({ G, W, BY_ID: {}, Math, console });
  const G = { open: false, closing: false, lastCall: false, day: 1, holding: null, orders: [{ productId: 'handcream', at: 112 }], warehouse: { depots: { 0: new Array(12).fill(null) } } };
  const W = { shelves: [{ active: true, floor: 0, items: [] }] };
  const api = mk(G, W);
  assert.equal(api.first3minStep(), 2);
  const hint = api.first3minHint();
  assert.match(hint, /즉시 1F 서측 하역장 도착/);
  assert.equal(/12\s*초/.test(hint), false);
});

test('A3. 소스 계약 — orderBox 가 결제 직후 deliverBox 로 즉시 입고 시도하고 성공 시 G.orders 대기 큐에서 제거', () => {
  const src = FN.orderBox;
  assert.ok(src.includes('G.orders.push({ id: oid, productId: pid, boothId: booth.id, dest: _destId'), '기존 발주 기록 push 보존');
  assert.ok(src.includes('Econ.logMove(G, { pid, qty: p.qty, tx: oid, from: \'supplier\', to: \'order\' })'), '원장 supplier→order 보존');
  const iLog = src.indexOf('from: \'supplier\', to: \'order\'');
  const iDeliver = src.indexOf('deliverBox(booth.id, pid, oid)');
  assert.ok(iDeliver > iLog, '원장 supplier→order 뒤에 즉시 입고 시도(원장 순서 유지)');
  assert.ok(src.includes('typeof deliverBox === \'function\''), 'deliverBox 없는 추출 하네스 안전 가드');
  assert.ok(src.includes('G.orders.splice(_qi, 1)'), '즉시 입고 성공 시 대기 큐에서 제거');
  assert.ok(src.includes('at: G.time + 12'), '슬롯 만석 대비 기존 대기 큐 지연은 안전 폴백으로 유지');
});

/* ================= B. orderBox 즉시 입고 ================= */
test('B1. orderBox 호출 즉시(0초) — 하역장 상자 +1 · G.orders 대기 0 · 1F 서측 하역장 slot 0 · y 0.16 · 원장 순서', () => {
  const E = makeEnv();
  const p = Prod.BY_ID.handcream;
  const cost = p.boxPrice;
  const money0 = E.G.money;
  const time0 = E.G.time;
  const ok = E.api.orderBox('handcream', true, true);
  assert.equal(ok, true);
  assert.equal(E.G.time, time0, '시간이 한 틱도 진행되지 않았다(0초 도착)');
  assert.equal(E.G.orders.length, 0, '대기 큐 없음 — 12초 기다리지 않는다');
  assert.equal(E.G.money, money0 - cost, '상자 값 차감');
  const boxes = WH.listDeliveryBoxes(E.G.warehouse);
  assert.equal(boxes.length, 1, '하역장 상자 +1');
  const b = boxes[0];
  assert.equal(b.type, 'delivery_box');
  assert.equal(b.productId, 'handcream');
  assert.equal(b.units, p.qty);
  assert.equal(b.floor, 0); assert.equal(b.floorId, '1F');
  assert.equal(b.slot, 0);
  assert.equal(b.y, 0.16, '1F 하역장 데크 표면');
  assert.equal(b.txId, 'order-d1-1', '발주 거래 ID 와 상자 txId 일치');
  assert.equal(b.boothId, 'bo_lum');
  // 원장: supplier→order 다음 order→dock:1F (둘 다 같은 tx)
  const moves = E.G.inv.moves;
  assert.equal(moves.length, 2);
  assert.deepEqual([moves[0].from, moves[0].to, moves[0].tx, moves[0].qty], ['supplier', 'order', 'order-d1-1', p.qty]);
  assert.deepEqual([moves[1].from, moves[1].to, moves[1].tx, moves[1].qty], ['order', 'dock:1F', 'order-d1-1', p.qty]);
  assert.equal(E.calls.sync, 1, 'InstancedMesh 동기화 1회');
  assert.ok(E.audioLog.includes('delivery') && E.audioLog.includes('confirm'));
  assert.ok(E.calls.markSave >= 1);
  assert.equal(E.warns.length, 0, '예외·경고 0');
});

test('B2. 비발주 토스트 — "즉시 1F 서측 하역장 도착" · "12초" 0건 · 입고 토스트(슬롯 1/12)', () => {
  const E = makeEnv();
  E.api.orderBox('lipbalm', false, true);
  const all = E.toasts.map(([, t]) => t).join('\n');
  assert.ok(all.includes('즉시 1F 서측 하역장 도착'), all);
  assert.equal(/12\s*초/.test(all), false, all);
  assert.ok(all.includes('1F 서측 하역장(정문 밖 오른쪽) (1/12)'), 'deliverBox 입고 토스트');
  assert.equal(E.G.orders.length, 0);
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 1);
});

test('B3. 여러 상자 연속 발주 — 순서대로 slot 0..11 즉시 도착 · 12개까지 대기 0', () => {
  const E = makeEnv();
  for (let i = 0; i < 12; i++) assert.equal(E.api.orderBox('handcream', true, true), true);
  assert.equal(E.G.orders.length, 0, '12개 모두 즉시 도착');
  const boxes = WH.listDeliveryBoxes(E.G.warehouse);
  assert.equal(boxes.length, 12);
  assert.deepEqual(boxes.map((b) => b.slot), Array.from({ length: 12 }, (_, i) => i));
  assert.ok(boxes.every((b) => b.floorId === '1F' && b.y === 0.16));
  assert.equal(new Set(boxes.map((b) => b.id)).size, 12, '상자 ID 고유');
  assert.equal(new Set(boxes.map((b) => b.txId)).size, 12, 'txId 고유');
});

/* ================= C. 슬롯 만석 → 기존 대기 큐 안전 폴백 ================= */
test('C1. 만석(12/12) 13번째 발주 — 즉시 입고 실패 · G.orders 에 at=G.time+12 로 안전 대기 · 결제·원장 보존 · 유실 0', () => {
  const E = makeEnv({ time: 200 });
  for (let i = 0; i < 12; i++) E.api.orderBox('handcream', true, true);
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 12);
  assert.equal(E.G.orders.length, 0);
  const moneyBefore = E.G.money;
  const ok = E.api.orderBox('lipbalm', false, true);
  assert.equal(ok, true, '발주 자체는 성공(결제 완료)');
  assert.equal(E.G.money, moneyBefore - Prod.BY_ID.lipbalm.boxPrice);
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 12, '덮어쓰기 0 — 12자리 유지');
  assert.equal(E.G.orders.length, 1, '대기 큐로 폴백');
  const o = E.G.orders[0];
  assert.equal(o.productId, 'lipbalm');
  assert.equal(o.at, 212, '기존 12초 대기 큐 규칙 유지');
  assert.equal(o.epoch, 0);
  assert.equal(o.retry, 0);
  assert.equal(o.dest, '1F');
  // 토스트는 12초를 말하지 않는다
  const all = E.toasts.map(([, t]) => t).join('\n');
  assert.ok(all.includes('자리 부족으로 입고 대기'), all);
  assert.equal(/12\s*초/.test(all), false, all);
  // 원장: 마지막이 supplier→order (아직 dock 이동 없음)
  const last = E.G.inv.moves[E.G.inv.moves.length - 1];
  assert.deepEqual([last.from, last.to, last.pid, last.qty], ['supplier', 'order', 'lipbalm', Prod.BY_ID.lipbalm.qty]);
  assert.equal(E.warns.length, 0);
});

test('C2. 만석 대기 주문 — 자리가 나고 12초가 지나면 stepSim 규칙 그대로 도착 · 큐 제거', () => {
  const E = makeEnv({ time: 300 });
  for (let i = 0; i < 12; i++) E.api.orderBox('handcream', true, true);
  E.api.orderBox('lipbalm', true, true);
  assert.equal(E.G.orders.length, 1);
  // stepSim 발주→배송 루프와 같은 규칙(원문 규칙): G.time < o.at 이면 스킵
  const runOrderLoop = () => {
    for (let i = E.G.orders.length - 1; i >= 0; i--) {
      const o = E.G.orders[i];
      if (!o || E.G.time < o.at) continue;
      if (o.epoch != null && o.epoch !== Econ.currentRecoveryEpoch(E.G)) continue;
      if (E.api.deliverBox(o.boothId, o.productId, o.id || null)) E.G.orders.splice(i, 1);
    }
  };
  runOrderLoop();
  assert.equal(E.G.orders.length, 1, '12초 전에는 아직 대기');
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 12);
  // 플레이어가 하역장 상자 1개를 들어 자리를 비운다
  const took = WH.takeDeliveryBox(E.G.warehouse, WH.listDeliveryBoxes(E.G.warehouse)[0].id);
  assert.ok(took);
  E.G.time = 312;   // 12초 경과
  runOrderLoop();
  assert.equal(E.G.orders.length, 0, '대기 주문 도착 후 큐 제거');
  const boxes = WH.listDeliveryBoxes(E.G.warehouse);
  assert.equal(boxes.length, 12);
  assert.equal(boxes[0].productId, 'lipbalm', '비워진 첫 빈 자리(slot 0)에 도착');
  assert.equal(boxes[0].slot, 0);
  assert.equal(boxes[0].txId, 'order-d1-13', '대기 주문 txId 와 일치');
  // source 계약: stepSim 루프 규칙이 그대로 남아 있다
  assert.ok(gameSrc.includes('if (!o || G.time < o.at) continue;'));
  assert.ok(gameSrc.includes('if (deliverBox(o.boothId, o.productId, o.id || null)) { G.orders.splice(i, 1); continue; }'));
});

/* ================= D. 구세이브 G.orders 호환 ================= */
test('D1. 구세이브 로드식 — remaining → at 매핑 유지 · 남은 대기 주문이 정상 도착(오류 0)', () => {
  const m = gameSrc.match(/G\.orders = \(d\.orders \|\| \[\]\)\.filter\([^\n]*\)\.map\(\(o\) => \(\{[\s\S]*?\}\)\);/);
  assert.ok(m, 'applySave 의 G.orders 복원식 존재');
  assert.ok(m[0].includes('at: G.time + Math.max(0, Number(o.remaining) || 0)'), 'remaining → at 매핑 유지(구세이브 호환)');
  assert.ok(m[0].includes('epoch: o.epoch != null ? Number(o.epoch) : Econ.currentRecoveryEpoch(G)'), 'epoch 복원 유지');
  // 실제 매핑식 실행 — 구세이브 잔여 주문(remaining 5)이 5초 뒤 도착
  const E = makeEnv({ time: 50 });
  const legacy = { id: 'order-d1-7', productId: 'handcream', boothId: 'bo_lum', dest: '1F', remaining: 5, retry: 0, epoch: 0 };
  const mapped = {
    id: legacy.id, productId: legacy.productId, boothId: legacy.boothId, dest: legacy.dest,
    orderedAt: E.G.time, retry: Number(legacy.retry) || 0,
    epoch: legacy.epoch != null ? Number(legacy.epoch) : Econ.currentRecoveryEpoch(E.G),
    at: E.G.time + Math.max(0, Number(legacy.remaining) || 0),
  };
  E.G.orders.push(mapped);
  assert.equal(mapped.at, 55);
  // 5초 전 — 아직 미도착
  assert.equal(E.G.time < mapped.at, true);
  // 5초 뒤 — stepSim 규칙으로 도착
  E.G.time = 55;
  if (E.G.time >= mapped.at) {
    const ok = E.api.deliverBox(mapped.boothId, mapped.productId, mapped.id);
    assert.ok(ok);
    E.G.orders.splice(0, 1);
  }
  assert.equal(E.G.orders.length, 0);
  const boxes = WH.listDeliveryBoxes(E.G.warehouse);
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0].txId, 'order-d1-7');
  assert.equal(boxes[0].productId, 'handcream');
  assert.equal(E.warns.length, 0);
});

test('D2. 잔여 0 구세이브 주문은 다음 틱(같은 시각) 즉시 도착 · 12초 대기 없이 정리', () => {
  const E = makeEnv({ time: 80 });
  E.G.orders.push({ id: 'order-d2-1', productId: 'perfume', boothId: 'bo_lum', dest: '1F', at: E.G.time, orderedAt: 70, retry: 0, epoch: 0 });
  const o = E.G.orders[0];
  assert.equal(E.G.time >= o.at, true);
  const ok = E.api.deliverBox(o.boothId, o.productId, o.id);
  assert.ok(ok);
  E.G.orders.splice(0, 1);
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 1);
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse)[0].txId, 'order-d2-1');
  assert.equal(E.G.orders.length, 0);
});

/* ================= E. 하네스 호환 ================= */
test('E1. deliverBox 가 없는 추출 하네스(cto_v2 등) — orderBox 는 예외 없이 기존처럼 G.orders 에 기록', () => {
  const E = makeEnv({ withDeliver: false });
  const ok = E.api.orderBox('handcream', true, true);
  assert.equal(ok, true);
  assert.equal(E.G.orders.length, 1, 'deliverBox 없으면 대기 큐 유지(기존 테스트 계약)');
  assert.equal(E.G.orders[0].productId, 'handcream');
  assert.equal(E.G.orders[0].boothId, 'bo_lum');
  assert.equal(E.G.orders[0].at, E.G.time + 12);
  assert.equal(E.warns.length, 0);
});

test('E2. deliverBox 가 예외를 던져도 발주는 실패하지 않고 대기 큐로 안전 폴백', () => {
  const E = makeEnv();
  // 즉시 입고 중 예외 발생 상황을 강제(deliverBox 를 던지는 함수로 교체)
  const env2 = E.env;
  const thrower = () => { throw new Error('simulated delivery error'); };
  const code = `${FN.wholesaleOf}\n${FN.boxPriceOf}\n${FN.orderBox}\nreturn { orderBox };\n`;
  env2.deliverBox = thrower;
  const api = new Function('env', `with (env) {\n${code}\n}`)(env2);
  const ok = api.orderBox('handcream', true, true);
  assert.equal(ok, true);
  assert.equal(E.G.orders.length, 1, '예외 시 대기 큐 유지 — 주문 유실 0');
  assert.equal(E.G.orders[0].at, E.G.time + 12);
  assert.ok(E.warns.some((w) => w.includes('즉시 입고 실패')), '경고 로그');
  assert.equal(WH.listDeliveryBoxes(E.G.warehouse).length, 0);
});
