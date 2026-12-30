/* MGD-CTO-ENV-02 V2 회귀 검증 — P1(cushion 중복 ID 잔존·마이그레이션·전체발주 가드) · P2(경로 스무딩) · P3(innerHTML 이스케이프·setPrice NaN·orderNow i18n)
   실행: node --test dept-store-3d-demo/tests/cto_v2_regression_test.mjs
   - products.js 는 three/textures 의존을 스텁으로 바꾼 임시 ESM 사본을 만들어 실제 데이터를 그대로 검사한다.
   - game.js 함수는 기존 MGD-012/MGD-006 테스트와 같은 extractFn + with(env) 방식으로 실제 원문을 실행한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const productsSrc = fs.readFileSync(path.join(jsDir, 'products.js'), 'utf8');
const EconReal = await import(url.pathToFileURL(path.join(jsDir, 'economy.js')).href);
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const I18N = await import(url.pathToFileURL(path.join(jsDir, 'i18n.js')).href);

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
const strippedProducts = productsSrc.replace(/^import .*$/gm, '');
const tmpProducts = path.join(os.tmpdir(), `mgd_cto_v2_products_${process.pid}.mjs`);
fs.writeFileSync(tmpProducts, productStub + strippedProducts);
const Prod = await import(url.pathToFileURL(tmpProducts).href);
fs.unlinkSync(tmpProducts);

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

const FN_ORDER = ['wholesaleOf', 'boxPriceOf', 'boothForProduct', 'orderBox', 'orderBrandAll'];
const FN_LEGACY = ['resolveLegacyProductId', 'migrateLegacySave'];
const fnsOrder = FN_ORDER.map((n) => extractFn(gameSrc, n));
const fnsLegacy = FN_LEGACY.map((n) => extractFn(gameSrc, n));
assert.ok(fnsOrder.every(Boolean) && fnsLegacy.every(Boolean), 'game.js 대상 함수 추출 실패');
const orderHarness = new Function('env', `with (env) {\n${fnsOrder.join('\n')}\nreturn { ${FN_ORDER.join(', ')} };\n}`);
const legacyHarness = new Function('env', `with (env) {\n${fnsLegacy.join('\n')}\nreturn { ${FN_LEGACY.join(', ')} };\n}`);

function makeOrderEnv(opts = {}) {
  const state = { toasts: [], cash: [] };
  const G = {
    day: 1, time: 10, money: opts.money != null ? opts.money : 500000,
    difficulty: 'normal', brands: new Set(opts.brands || ['chic']),
    prices: {}, orders: [], wholesale: { day: 1, map: {} }, stats: {},
    inv: EconReal.createEconomyState(opts.money != null ? opts.money : 500000),
  };
  const boothOf = (id, brand) => ({ id, brand, group: { visible: true }, shelves: [], rack: { boxes: [], slots: new Array(12).fill(0) } });
  const W = { booths: opts.booths || [boothOf('bo_chic', 'chic'), boothOf('bo_terra', 'terra')] };
  const econ = opts.failNote ? {
    ...EconReal,
    applyCash(G2, kind, delta, note = '', txId = null, o = null) {
      if (kind === 'order' && String(note).startsWith(opts.failNote)) return 0;
      return EconReal.applyCash(G2, kind, delta, note, txId, o);
    },
  } : EconReal;
  const env = {
    G, W, Econ: econ, PRODUCTS: Prod.PRODUCTS, BY_ID: Prod.BY_ID, BRAND_BY_ID: Prod.BRAND_BY_ID,
    Math, Number, Object, String, console,
    confirmSaveBlocked: () => true,
    toast(html, cls) { state.toasts.push([cls || '', String(html)]); },
    brandName: (id) => (Prod.BRAND_BY_ID[id] ? Prod.BRAND_BY_ID[id].name : id),
    fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'),
    updateHUD() {}, markSave() {}, statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; },
    ensureInv() { if (!G.inv) G.inv = EconReal.createEconomyState(G.money); return G.inv; },
    audio: { confirm() {}, error() {} },
    diff: () => ({ price: 1 }),
  };
  const api = orderHarness(env);
  return { env, G, W, api, state };
}
const sumBox = (ids) => ids.reduce((s, id) => s + Prod.BY_ID[id].boxPrice, 0);

/* ============================= P1 ============================= */
test('P1-1 상품 ID cushion 중복 0건 — makeup_cushion/linen_cushion 분리 + 영문명·GLB·브랜드·부스 참조 일치', () => {
  const audit = Prod.validateProductData();
  assert.equal(audit.ok, true, JSON.stringify(audit));
  assert.deepEqual(audit.dup, []);
  assert.equal(audit.hasMakeupCushion, true);
  assert.equal(audit.hasLinenCushion, true);
  assert.equal(audit.hasLegacyCushion, false);
  assert.equal(Prod.PRODUCTS.some((p) => p.id === 'cushion'), false);
  const mc = Prod.BY_ID.makeup_cushion, lc = Prod.BY_ID.linen_cushion;
  assert.equal(mc.brand, 'chic'); assert.equal(mc.boxPrice, 74000);   // 18500 × 4
  assert.equal(lc.brand, 'terra'); assert.equal(lc.boxPrice, 72000); // 18000 × 4
  assert.ok(Prod.BRAND_BY_ID.chic.products.includes('makeup_cushion'));
  assert.ok(!Prod.BRAND_BY_ID.chic.products.includes('cushion'));
  assert.ok(Prod.BRAND_BY_ID.terra.products.includes('linen_cushion'));
  const chicBooth = Prod.BOOTHS.find((b) => b.id === 'bo_chic');
  assert.deepEqual(chicBooth.levels.map((l) => l.pid), ['makeup_cushion', 'lipstick', 'makeup_cushion']);
  // bo_terra 진열 레벨에는 쿠션이 없다(브랜드 상품 목록에만 존재) — 부스 참조는 브랜드 fallback 으로 해결된다
  assert.ok(!productsSrc.split('\n').some((ln) => ln.includes("pid: 'cushion'")));
  // 영문명·GLB 표에 legacy cushion 키가 없고 새 키가 있다
  assert.ok(productsSrc.includes("makeup_cushion: ['GLOW CUSHION'"));
  assert.ok(productsSrc.includes("linen_cushion: ['LINEN CUSHION'"));
  assert.ok(!/^\s*cushion:\s*\[/m.test(productsSrc), '영문명/GLB 표에 cushion 키가 남아 있으면 실패');
});

test('P1-2 샤넬라만 입점해도 글로우 쿠션 발주 성공 — 테라 미입점 시 린넨 쿠션은 거부', () => {
  const E = makeOrderEnv({ brands: ['chic'], money: 500000 });
  const A = E.api;
  const before = E.G.money;
  const okMakeup = A.orderBox('makeup_cushion', true, true);
  assert.equal(okMakeup, true);
  assert.equal(E.G.money, before - 74000);
  assert.equal(E.G.orders.length, 1);
  assert.equal(E.G.orders[0].productId, 'makeup_cushion');
  assert.equal(E.G.orders[0].boothId, 'bo_chic');
  assert.ok(!E.state.toasts.some(([, t]) => t.includes('아직 입점하지 않은 브랜드')));
  // 테라 미입점 → 린넨 쿠션 거부
  const beforeLinen = E.G.money;
  const okLinen = A.orderBox('linen_cushion', true, true);
  assert.equal(okLinen, false);
  assert.equal(E.G.money, beforeLinen);
  assert.ok(E.state.toasts.some(([, t]) => t.includes('아직 입점하지 않은 브랜드')));
});

test('P1-3 테라까지 입점하면 린넨 쿠션은 테라 상품(72,000원)으로 처리', () => {
  const E = makeOrderEnv({ brands: ['chic', 'terra'], money: 500000 });
  const before = E.G.money;
  const ok = E.api.orderBox('linen_cushion', true, true);
  assert.equal(ok, true);
  assert.equal(E.G.money, before - 72000);
  assert.equal(E.G.orders[0].productId, 'linen_cushion');
  assert.equal(E.G.orders[0].boothId, 'bo_terra');
});

test('P1-4 샤넬라 전체 구매 — 안내(종수·금액)와 실제 차감액 일치', () => {
  const chicIds = Prod.PRODUCTS.filter((p) => p.brand === 'chic').map((p) => p.id);
  assert.deepEqual(chicIds.sort(), ['lipstick', 'makeup_cushion', 'mascara', 'palette'].sort());
  const total = sumBox(chicIds);
  const E = makeOrderEnv({ brands: ['chic'], money: 500000 });
  const before = E.G.money;
  E.api.orderBrandAll('chic');
  const spent = before - E.G.money;
  assert.equal(spent, total);
  assert.equal(E.G.orders.length, 4);
  assert.equal(E.G.orders.filter((o) => o.productId === 'makeup_cushion').length, 1);
  const okToast = E.state.toasts.find(([cls, t]) => cls === 'ok' && t.includes('전체 구매'));
  assert.ok(okToast, '전체 구매 완료 토스트가 있어야 한다');
  assert.ok(okToast[1].includes('4종'), okToast[1]);
  const fmtTotal = '₩' + Math.round(total).toLocaleString('ko-KR');
  assert.ok(okToast[1].includes(fmtTotal), `안내 금액 ${fmtTotal} 불일치: ${okToast[1]}`);
});

test('P1-5 orderBrandAll 가드 — orderBox 실패 항목은 종수·금액에 집계하지 않는다', () => {
  const chicIds = Prod.PRODUCTS.filter((p) => p.brand === 'chic').map((p) => p.id);
  const total = sumBox(chicIds);
  const lipPrice = Prod.BY_ID.lipstick.boxPrice;
  const E = makeOrderEnv({ brands: ['chic'], money: 500000, failNote: '립스틱 발주' });
  const before = E.G.money;
  E.api.orderBrandAll('chic');
  const spent = before - E.G.money;
  assert.equal(spent, total - lipPrice, '실제 차감액은 성공 3종의 합');
  assert.equal(E.G.orders.length, 3, '발주 성공 3건만 orders 에 기록');
  const okToast = E.state.toasts.find(([cls, t]) => cls === 'ok' && t.includes('전체 구매'));
  assert.ok(okToast, '전체 구매 토스트가 있어야 한다');
  assert.ok(okToast[1].includes('3종'), `성공 3종만 안내해야 함: ${okToast[1]}`);
  assert.ok(!okToast[1].includes('4종'), `실패 항목을 포함해 안내하면 안 됨: ${okToast[1]}`);
  const fmtSpent = '₩' + Math.round(spent).toLocaleString('ko-KR');
  assert.ok(okToast[1].includes(fmtSpent), `안내 금액은 실제 차감액 ${fmtSpent} 와 같아야 함: ${okToast[1]}`);
});

test('P1-6 구세이브 v1 cushion 키 마이그레이션 — 진열·창고·가격·발주 변환/보존 + 멱등', () => {
  const legacyEnv = {
    Econ: EconReal,
    W: { booths: [{ id: 'bo_chic', brand: 'chic' }, { id: 'bo_terra', brand: 'terra' }] },
    String,
  };
  const { migrateLegacySave } = legacyHarness(legacyEnv);
  const v1 = {
    v: 1, at: 1, saveName: '구세이브', name: 'OLD', money: 123456, pt: 5, day: 7, dayElapsed: 10,
    zones: { starter: true }, brands: ['lumiere', 'chic', 'terra'], floors: { '1F': true },
    shelves: [
      { id: 'bo_chic_0', slots: ['cushion', 'lipstick', 'cushion'] },
      { id: 'bo_terra_0', slots: ['cushion', 'vase'] },
      { id: 'bo_chic_island_0', slots: ['cushion'] },
      { id: 'free_0', slots: ['cushion'] },
    ],
    booths: [
      { id: 'bo_chic', stock: [{ pid: 'cushion', units: 8 }] },
      { id: 'bo_terra', stock: [{ pid: 'cushion', units: 4 }] },
      { id: 'bo_other', stock: [{ pid: 'cushion', units: 2 }] },
    ],
    prices: { cushion: 36000, lipstick: 25000 },
    orders: [
      { id: 'o1', productId: 'cushion', boothId: 'bo_chic', remaining: 5 },
      { id: 'o2', productId: 'cushion', boothId: 'bo_terra', remaining: 3 },
    ],
    holding: null,
    stats: { served: 1, sales: 100 },
  };
  const out = migrateLegacySave(v1);
  assert.equal(out.v, 2);
  assert.deepEqual(out.shelves.find((s) => s.id === 'bo_chic_0').slots, ['makeup_cushion', 'lipstick', 'makeup_cushion']);
  assert.deepEqual(out.shelves.find((s) => s.id === 'bo_terra_0').slots, ['linen_cushion', 'vase']);
  assert.deepEqual(out.shelves.find((s) => s.id === 'bo_chic_island_0').slots, ['makeup_cushion']);
  // 소속 불명 진열은 삭제하지 않고 legacy.unknownItems 에 보존
  assert.deepEqual(out.shelves.find((s) => s.id === 'free_0').slots, [null]);
  assert.deepEqual(out.booths.find((b) => b.id === 'bo_chic').stock, [{ pid: 'makeup_cushion', units: 8 }]);
  assert.deepEqual(out.booths.find((b) => b.id === 'bo_terra').stock, [{ pid: 'linen_cushion', units: 4 }]);
  assert.deepEqual(out.booths.find((b) => b.id === 'bo_other').stock, []);
  const unk = out.legacy.unknownItems || [];
  assert.ok(unk.some((u) => u.from === 'shelf:free_0' && u.pid === 'cushion' && u.units === 1));
  assert.ok(unk.some((u) => u.from === 'booth:bo_other' && u.pid === 'cushion' && u.units === 2));
  // 가격 키: 기존 cushion 값이 두 신규 키로 보존되고 legacy 키 제거
  assert.equal(Object.prototype.hasOwnProperty.call(out.prices, 'cushion'), false);
  assert.equal(out.prices.makeup_cushion, 36000);
  assert.equal(out.prices.linen_cushion, 36000);
  assert.equal(out.prices.lipstick, 25000);
  assert.deepEqual(out.legacy.priceKeyCushion, { makeup_cushion: 36000, linen_cushion: 36000 });
  // 발주 변환
  assert.equal(out.orders.find((o) => o.id === 'o1').productId, 'makeup_cushion');
  assert.equal(out.orders.find((o) => o.id === 'o2').productId, 'linen_cushion');
  // 멱등성 — v2 로 한 번 더 변환해도 결과 동일
  const again = migrateLegacySave(out);
  assert.deepEqual(again, out);
  // 변환 후 가격 조회가 새 키를 사용
  const priceOfMigrated = (pid) => again.prices[pid] ?? Prod.BY_ID[pid].price;
  assert.equal(priceOfMigrated('makeup_cushion'), 36000);
  assert.equal(priceOfMigrated('linen_cushion'), 36000);
});

/* ============================= P2 ============================= */
test('P2 경로 스무딩 — 무작위 장애물(시드 고정 1,500회)에서 여유 0.24m 미달·관통 0건', () => {
  const { NavWorld } = PF;
  const { L } = Layout;
  const LY = 3;
  const bounds = { x1: L.floor.x1, x2: L.floor.x2, z1: L.floor.z1, z2: L.floor.z2 };
  let seedState = 7;
  const rand = () => { seedState = (seedState * 1664525 + 1013904223) >>> 0; return seedState / 4294967296; };
  const RR = (a, b) => a + (b - a) * rand();
  const distToRect = (px, pz, c) => {
    const dx = Math.max(c.x1 - px, 0, px - c.x2);
    const dz = Math.max(c.z1 - pz, 0, pz - c.z2);
    if (dx === 0 && dz === 0) return -Math.min(px - c.x1, c.x2 - px, pz - c.z1, c.z2 - pz);
    return Math.hypot(dx, dz);
  };
  const TRIALS = 1500;
  let multi = 0, violations = 0, penetrations = 0, maxDepth = 0, minClrAll = Infinity, found = 0, segments = 0;
  for (let t = 0; t < TRIALS; t++) {
    const nObs = 5 + (Math.floor(RR(0, 1000)) % 20);
    const colliders = [];
    for (let i = 0; i < nObs; i++) {
      const w = RR(0.5, 2.0), d = RR(0.5, 2.0);
      const cx = RR(bounds.x1 + 1.4 + w / 2, bounds.x2 - 1.4 - w / 2);
      const cz = RR(bounds.z1 + 1.4 + d / 2, bounds.z2 - 1.4 - d / 2);
      colliders.push({ x1: cx - w / 2, x2: cx + w / 2, z1: cz - d / 2, z2: cz + d / 2, floor: LY, active: true, tag: 'sim' });
    }
    const nav = new NavWorld(bounds, 0.5);
    nav.rebuild(colliders);
    const pickFree = () => {
      for (let k = 0; k < 200; k++) {
        const x = RR(bounds.x1 + 1.0, bounds.x2 - 1.0), z = RR(bounds.z1 + 1.0, bounds.z2 - 1.0);
        if (nav.pointFree(LY, x, z, 0.3) && !nav.isBlocked(LY, x, z)) return { x, z };
      }
      return null;
    };
    const a = pickFree(), b = pickFree();
    if (!a || !b) continue;
    const p = nav.findPath(a.x, a.z, LY, b.x, b.z, LY);
    if (!p) continue;
    found++;
    if (p.length >= 2) multi++;
    let minClr = Infinity, maxD = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const u = p[i], v = p[i + 1];
      if (u.layer !== LY || v.layer !== LY) continue;
      segments++;
      const len = Math.hypot(v.x - u.x, v.z - u.z);
      const steps = Math.max(2, Math.ceil(len / 0.05));
      for (let s = 0; s <= steps; s++) {
        const k = s / steps;
        const px = u.x + (v.x - u.x) * k, pz = u.z + (v.z - u.z) * k;
        for (const c of colliders) {
          const dd = distToRect(px, pz, c);
          if (dd < minClr) minClr = dd;
          if (dd < 0 && -dd > maxD) maxD = -dd;
        }
      }
    }
    if (p.length >= 2) {
      if (minClr < 0.24) violations++;
      if (maxD > 0) penetrations++;
      if (maxD > maxDepth) maxDepth = maxD;
      if (minClr < minClrAll) minClrAll = minClr;
    }
  }
  assert.equal(found, TRIALS);
  assert.ok(multi > 300, `굽은 경로 표본이 충분해야 한다: ${multi}`);
  assert.equal(violations, 0, `0.24m 여유 미달 ${violations}건`);
  assert.equal(penetrations, 0, `장애물 관통 ${penetrations}건`);
  assert.ok(minClrAll >= 0.24, `최소 여유 ${minClrAll}`);
  console.log(`[P2] trials=${TRIALS} found=${found} multi=${multi} segments=${segments} violations=${violations} penetrations=${penetrations} minClearance=${minClrAll.toFixed(4)}`);
});

/* ============================= P3 ============================= */
test('P3-1 저장 이름·매장 이름 innerHTML 이스케이프 — escapeHtml 적용 지점 2곳 + 원문 잔존 0', () => {
  // escapeHtml 함수 원문 추출·실행
  const m = gameSrc.match(/^const escapeHtml = .*$/m);
  assert.ok(m, 'escapeHtml 정의가 있어야 한다');
  const rhs = m[0].slice(m[0].indexOf('=') + 1).trim().replace(/;\s*$/, '');
  const escapeHtml = new Function(`return (${rhs})`)();
  assert.equal(escapeHtml(`<img src=x onerror="alert('1')">&`), '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;');
  assert.equal(escapeHtml('MAISON LUMIÈRE'), 'MAISON LUMIÈRE');
  assert.equal(escapeHtml(null), '');
  // 적용 지점
  assert.ok(gameSrc.includes('${escapeHtml(G.storeName)}'), '영수증 헤더 매장 이름 이스케이프');
  assert.ok(gameSrc.includes("${escapeHtml(d.saveName || '1호점 플레이')}"), '세이브 슬롯 저장 이름 이스케이프');
  // 원문(이스케이프 없는) 템플릿 삽입이 남아 있지 않음
  assert.equal(/\$\{G\.storeName\}/.test(gameSrc), false, '이스케이프 없는 G.storeName 삽입 잔존');
  assert.equal(/\$\{d\.saveName/.test(gameSrc), false, '이스케이프 없는 d.saveName 삽입 잔존');
});

test('P3-2 setPrice — NaN·Infinity·비숫자 입력은 저장하지 않고 현재 가격 유지, 정상값은 기존 범위로 절삭', () => {
  const fnSrc = extractFn(gameSrc, 'setPrice');
  assert.ok(fnSrc, 'setPrice 추출');
  const harness = new Function('env', `with (env) {\n${fnSrc}\nreturn { setPrice };\n}`);
  const BY_ID = { makeup_cushion: { id: 'makeup_cushion', price: 32000 } };
  const G = { prices: {} };
  let hud = 0;
  const { setPrice } = harness({ BY_ID, G, updateHUD: () => { hud++; }, Math, Number });
  // NaN → 저장 안 함, 현재(기본) 가격 반환
  const r1 = setPrice('makeup_cushion', NaN);
  assert.equal(r1, 32000);
  assert.equal(Object.prototype.hasOwnProperty.call(G.prices, 'makeup_cushion'), false);
  for (const bad of [Infinity, -Infinity, undefined, null, '', 'abc', true]) {
    const r = setPrice('makeup_cushion', bad);
    assert.equal(r, 32000, `bad=${String(bad)}`);
    assert.equal(Number.isFinite(G.prices.makeup_cushion ?? 32000), true);
    assert.equal(Object.prototype.hasOwnProperty.call(G.prices, 'makeup_cushion'), false, `bad=${String(bad)} 저장됨`);
  }
  // 정상값: 100 단위 반올림·상한(권장가×3)
  assert.equal(setPrice('makeup_cushion', 41000), 41000);
  assert.equal(G.prices.makeup_cushion, 41000);
  assert.equal(setPrice('makeup_cushion', 999999), 96000);
  assert.equal(G.prices.makeup_cushion, 96000);
  assert.equal(setPrice('makeup_cushion', 0), 100);
  assert.equal(G.prices.makeup_cushion, 100);
  // 숫자 문자열은 기존 입력 흐름과 동일하게 허용
  assert.equal(setPrice('makeup_cushion', '40000'), 40000);
  // 잘못된 뒤 NaNs가 다시 저장되지 않음
  setPrice('makeup_cushion', NaN);
  assert.equal(G.prices.makeup_cushion, 40000);
  assert.ok(hud >= 4);
  // 없는 상품은 null
  assert.equal(setPrice('nope', 1000), null);
});

test('P3-3 orderNow 다국어 — 28개 언어 모두 orderNow 문구 존재(기존 ko·en 외 26개 누락 보완)', () => {
  const langs = I18N.LANGS.map(([c]) => c);
  assert.equal(langs.length, 28);
  const missing = langs.filter((c) => !I18N.T[c] || !I18N.T[c].orderNow);
  assert.deepEqual(missing, []);
  assert.equal(I18N.T.ko.orderNow, '바로 발주 열기');
  assert.equal(I18N.T.en.orderNow, 'Order Now');
  // 모든 언어 표의 키 집합이 ko 와 동일
  const koKeys = Object.keys(I18N.T.ko).sort();
  for (const c of langs) assert.deepEqual(Object.keys(I18N.T[c]).sort(), koKeys, `키 누락 언어: ${c}`);
});
