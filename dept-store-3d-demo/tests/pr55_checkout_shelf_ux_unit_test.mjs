/* PR #55 — 계산대·매대 5종·결제 UX 통합 수정 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr55_checkout_shelf_ux_unit_test.mjs

   A. 계산대 거리 축소 — REGISTER_ZONE_R === 1.8 · 1.5m 안이면 currentRegister() 잡힘 · 2.5m 면 null · 다른 층이면 null
   B. 하얀 박스(POS·카드 단말·현금 트레이·셀프대) 클릭 — 미스캔 상품이 남아 있으면 결제·스캔 없이 "상품을 먼저 모두 스캔하세요" 안내만
      · 스캔 완료 뒤에는 손님이 고른 결제수단(payMethod)과 같은 기기(또는 POS 모니터)에서만 결제 · 반대 수단 기기는 안내 토스트만
      · 장식 박스(빈 곳) 클릭은 시선 중심의 결제 기기로 결제가 튀지 않는다 · F2/F3(payCurrent)도 손님 수단과 다르면 결제하지 않는다
   C. 손님 결제수단(payMethod) — 스폰 시 카드 60% / 현금 40% · atRegister 에서 없는 손님 1회 보정
      · 계산 바(checkoutBar)는 "손님: 카드/현금 결제" + 해당 수단 칩 1개만 표시(나머지 칩 hidden) · POS 화면 문구도 손님 수단 표시
   D. LUMIÈRE 5종 = 매대 5개 1:1 — bo_lum 에 sunessence 전용 미니 선반(miniShelf) · 기존 벽 3단(21칸)·아일랜드(8칸) 보존
      · store.js buildBoutique 가 bo_lum_mini 매대를 만들고 기존 벽/아일랜드/바닥 콜라이더와 겹치지 않는다
   E. 한 매대에 여러 종류(칸별 다른 상품) — 같은 브랜드 상품은 빈 칸에 혼합 진열(fillShelf) · 다른 브랜드는 거절
      · makeShelfObj 의 addItem/takeItem/pickPid/accepts 가 slotPid[i] 기준으로 정확히 동작 · 저장(slotPid) → 복원 왕복 일치
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const src = (f) => fs.readFileSync(path.join(root, 'js', f), 'utf8');
const gameSrc = src('game.js');
const storeSrc = src('store.js');
const productsSrc = src('products.js');
const actorsSrc = src('actors.js');
const texturesSrc = src('textures.js');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  // 매개변수 괄호를 먼저 정확히 닫은 뒤 본문 '{' 를 찾는다(기본값 opts = {} 의 중괄호에 속지 않게)
  const p0 = source.indexOf('(', idx);
  let depth = 0, p1 = -1;
  for (let k = p0; k < source.length; k++) {
    if (source[k] === '(') depth++;
    else if (source[k] === ')') { depth--; if (depth === 0) { p1 = k; break; } }
  }
  const i = source.indexOf('{', p1);
  depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
function extractBlock(source, startToken, endToken) {
  const i = source.indexOf(startToken);
  assert.ok(i >= 0, `시작 토큰 없음: ${startToken}`);
  const j = source.indexOf(endToken, i);
  assert.ok(j >= 0, `끝 토큰 없음: ${endToken}`);
  return source.slice(i, j + endToken.length);
}

/* ================= A. 계산대 응대 반경 1.8m ================= */
const ZONE_R = (() => {
  const m = /const REGISTER_ZONE_R = ([\d.]+);/.exec(gameSrc);
  assert.ok(m, 'REGISTER_ZONE_R 선언을 찾지 못함');
  return Number(m[1]);
})();
function makeRegisterHarness() {
  const fns = ['registerDist', 'currentRegister', 'registerInView'].map((n) => extractFn(gameSrc, n));
  assert.ok(fns.every(Boolean), 'registerDist/currentRegister/registerInView 추출 실패');
  const G = { registers: [] };
  const player = { floor: 0, pos: { x: 0, z: 0 } };
  const env = { G, player, REGISTER_ZONE_R: ZONE_R, Math, Object };
  const api = new Function('env', `with (env) { ${fns.join('\n')}\nreturn { registerDist, currentRegister, registerInView }; }`)(env);
  const reg = {
    active: true, customer: { id: 'c1' },
    def: { id: 'c_bo_lum', floor: 0, cx: 0, cz: 0, player: { x: 0, z: 0.6 } },
  };
  G.registers.push(reg);
  return { api, G, player, reg };
}

test('A1. REGISTER_ZONE_R === 1.8 (BEFORE 4.4 → AFTER 1.8)', () => {
  assert.equal(ZONE_R, 1.8);
  assert.match(gameSrc, /const REGISTER_ZONE_R = 1\.8;/);
  assert.doesNotMatch(gameSrc, /const REGISTER_ZONE_R = 4\.4;/);
});

test('A2. 계산대 바로 앞·마커 위(0~1.5m)에서는 currentRegister() 가 잡히고, 2.5m 떨어지면 null', () => {
  const H = makeRegisterHarness();
  H.player.pos.x = 0; H.player.pos.z = 0;
  assert.equal(H.api.currentRegister(), H.reg, '카운터 중심 0m — 잡힘');
  H.player.pos.x = 0; H.player.pos.z = 0.6;
  assert.equal(H.api.currentRegister(), H.reg, '계산 위치 마커 위(계산원 자리) — 잡힘');
  H.player.pos.x = 0; H.player.pos.z = 1.8 + 1.5;   // 마커(0.6)에서 1.5m 뒤 — player 까지 1.8m 경계 안쪽(0.01 여유)
  H.player.pos.x = 0; H.player.pos.z = 0.6 + 1.7;   // 마커에서 1.7m 뒤 → player 거리 1.7m (<1.8)
  assert.equal(H.api.currentRegister(), H.reg, '마커 뒤 1.7m — 반경 안');
  H.player.pos.x = 0; H.player.pos.z = 0.6 + 2.5;   // 마커에서 2.5m 뒤 → min(3.1, 2.5) = 2.5m
  assert.equal(H.api.currentRegister(), null, '2.5m 거리 — null(결제 UI·스캔·결제 불가)');
  H.player.pos.x = 2.5; H.player.pos.z = 0;
  assert.equal(H.api.currentRegister(), null, '옆으로 2.5m — null');
  H.player.pos.x = 0; H.player.pos.z = 0.6 + 1.5;   // 1.5m
  assert.equal(H.api.currentRegister(), H.reg, '1.5m — 반경 안');
});

test('A3. 계산대 없는 층에서는 거리가 가까워도 null (registerInView 유지)', () => {
  const H = makeRegisterHarness();
  H.player.pos.x = 0; H.player.pos.z = 0.6;
  H.player.floor = 1;   // 2F 계산대만 있는 층(1F·B1 계산대 없음) — reg.def.floor 0
  H.reg.def.floor = 0;
  assert.equal(H.api.registerInView(H.reg), false);
  assert.equal(H.api.currentRegister(), null);
  H.player.floor = 2;   // 2F 램프 위에서는 0·1F 계산대 보임
  assert.equal(H.api.registerInView(H.reg), true);
});

/* ================= B. 결제 기기(하얀 박스) 클릭 게이팅 ================= */
function makePayHarness() {
  const fns = ['isPayDeviceKind', 'clickInteract', 'interact', 'payCurrent'].map((n) => extractFn(gameSrc, n));
  assert.ok(fns.every(Boolean), 'isPayDeviceKind/clickInteract/interact/payCurrent 추출 실패');
  const log = { toasts: [], scans: [], pays: [], errs: 0, tablet: [], hoverUpdates: 0 };
  const worldReg = { def: { id: 'c_bo_lum' } };
  const G = { phase: 'play', hover: null, secEvent: null, vipShopper: null, trouble: null, holding: null, lostItems: [] };
  const reg = { active: true, customer: null, items: [], def: { id: 'c_bo_lum', cx: 0, cz: 0, player: { x: 0, z: 0.6 }, floor: 0 } };
  const env = {
    G, Math, Object, Array, JSON, Number, String, Infinity,
    PF: { active: false }, PL: { isActive: () => false },
    player: { pos: { x: 0, z: 0.6 }, floor: 0 },
    toast: (m, cls) => log.toasts.push({ m: String(m), cls }),
    audio: { error() { log.errs++; } },
    scanItem: (item) => log.scans.push(item),
    payRegister: (r, method, byStaff) => log.pays.push({ reg: r, method, byStaff }),
    updateHoverUI: () => { log.hoverUpdates++; },
    pointerLocked: () => false,
    eventNdc: () => ({ nx: 0, ny: 0 }),
    gameRegisterOf: (w) => (w === worldReg ? reg : null),
    currentRegister: () => (reg.customer ? reg : null),
    beltRayPick: () => null, beltAimPick: () => null, beltFallbackPick: () => null,
    pickInteractableAt: () => null,
    commitFreePlace: () => {}, catchShoplifter: () => {}, deliverToVipShopper: () => {}, resolveTrouble: () => {},
    pickupBox: () => {}, openPriceTag: () => {}, fillShelf: () => {}, openTablet: (t) => log.tablet.push(t),
    openFloorPicker: () => {}, useRecycler: () => {}, pickupLostItem: () => {}, pickupFreeForMove: () => null, startFreePlace: () => {},
    FREE_ITEMS: {}, BY_ID: {},
  };
  const api = new Function('env', `with (env) { ${fns.join('\n')}\nreturn { isPayDeviceKind, clickInteract, interact, payCurrent }; }`)(env);
  const clickEvent = { clientX: 10, clientY: 10 };
  return { env, api, G, reg, worldReg, log, clickEvent };
}
function mkItems(...flags) { return flags.map((scanned, i) => ({ productId: 'handcream', price: 2800, scanned, slot: i })); }
function setCustomer(H, payMethod) { H.reg.customer = { id: 'c1', payMethod, wantsGift: false }; H.reg.items = mkItems(false, true); return H.reg.customer; }

test('B1. 미스캔 상품이 남은 상태에서 하얀 박스(POS·카드·현금·셀프)를 클릭하면 결제·스캔 없이 "상품을 먼저 모두 스캔하세요" 안내만', () => {
  for (const kind of ['pos', 'card', 'cash', 'self']) {
    const H = makePayHarness();
    setCustomer(H, 'card');
    H.reg.items = mkItems(false, true);   // 1개 남음
    H.env.pickInteractableAt = () => ({ kind, reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 0, `${kind}: 결제 호출 0`);
    assert.equal(H.log.scans.length, 0, `${kind}: 클릭 스캔도 0`);
    assert.equal(H.G.hover, null, '임시 호버 원복');
    if (kind === 'self') {
      assert.match(H.log.toasts[0].m, /셀프 계산대/);
    } else {
      assert.equal(H.log.toasts.length, 1, `${kind}: 안내 토스트 1건`);
      assert.equal(H.log.toasts[0].cls, 'warn');
      assert.match(H.log.toasts[0].m, /상품을 먼저 모두 스캔하세요/);
      assert.equal(H.log.errs, 1, '거절음');
    }
  }
});

test('B2. 미스캔 상태에서도 기기가 아닌 곳(벨트 방향)을 클릭하면 기존처럼 벨트 상품을 스캔한다', () => {
  const H = makePayHarness();
  setCustomer(H, 'card');
  const item = { productId: 'handcream', scanned: false };
  H.env.pickInteractableAt = () => null;              // 기기 히트 없음
  H.env.beltFallbackPick = () => ({ kind: 'belt', item });
  H.api.clickInteract(H.clickEvent);
  assert.equal(H.log.scans.length, 1, '벨트 스캔 유지');
  assert.equal(H.log.pays.length, 0);
  assert.equal(H.log.toasts.length, 0);
});

test('B3. 스캔 완료 뒤 손님이 고른 결제수단과 같은 기기 클릭 = 결제 · 반대 수단 기기 = 안내 토스트만', () => {
  // 카드 손님
  {
    const H = makePayHarness();
    setCustomer(H, 'card');
    H.reg.items = mkItems(true, true);
    H.env.pickInteractableAt = () => ({ kind: 'card', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 1, '카드 손님 + 카드 단말 클릭 → 결제');
    assert.equal(H.log.pays[0].method, 'card');
  }
  {
    const H = makePayHarness();
    setCustomer(H, 'card');
    H.reg.items = mkItems(true, true);
    H.env.pickInteractableAt = () => ({ kind: 'cash', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 0, '카드 손님 + 현금 트레이 클릭 → 결제 금지');
    assert.equal(H.log.toasts.length, 1);
    assert.match(H.log.toasts[0].m, /카드 결제/);
    assert.equal(H.log.errs, 1);
  }
  // 현금 손님
  {
    const H = makePayHarness();
    setCustomer(H, 'cash');
    H.reg.items = mkItems(true, true);
    H.env.pickInteractableAt = () => ({ kind: 'cash', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 1, '현금 손님 + 현금 트레이 클릭 → 결제');
    assert.equal(H.log.pays[0].method, 'cash');
  }
  {
    const H = makePayHarness();
    setCustomer(H, 'cash');
    H.reg.items = mkItems(true, true);
    H.env.pickInteractableAt = () => ({ kind: 'card', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 0, '현금 손님 + 카드 단말 클릭 → 결제 금지');
    assert.match(H.log.toasts[0].m, /현금 결제/);
  }
  // POS 모니터는 손님이 고른 수단 그대로 결제
  for (const pm of ['card', 'cash']) {
    const H = makePayHarness();
    setCustomer(H, pm);
    H.reg.items = mkItems(true);
    H.env.pickInteractableAt = () => ({ kind: 'pos', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 1, `POS 모니터 + ${pm} 손님 → 결제`);
    assert.equal(H.log.pays[0].method, pm, 'POS 결제는 손님 수단(payMethod) 사용');
  }
  // 셀프 계산대
  {
    const H = makePayHarness();
    setCustomer(H, 'card');
    H.reg.items = mkItems(true);
    H.env.pickInteractableAt = () => ({ kind: 'self', reg: H.worldReg });
    H.api.clickInteract(H.clickEvent);
    assert.equal(H.log.pays.length, 0);
    assert.match(H.log.toasts[0].m, /셀프 계산대/);
  }
});

test('B4. 장식 박스(아무 상호작용 대상 없는 곳) 클릭 — 시선 중심이 결제 기기여도 결제가 튀지 않는다', () => {
  const H = makePayHarness();
  setCustomer(H, 'card');
  H.reg.items = mkItems(true);
  H.G.hover = { kind: 'pos', reg: H.worldReg };
  H.env.pickInteractableAt = () => null;
  H.env.beltFallbackPick = () => null;
  H.api.clickInteract(H.clickEvent);
  assert.equal(H.log.pays.length, 0, '빈 곳 클릭은 결제하지 않는다');
  assert.equal(H.log.tablet.length, 0, '태블릿도 열지 않는다');
  // 시선 중심이 기기가 아니면 기존처럼 interact() 폴백(예: 상자 집기) 유지
  H.G.hover = { kind: 'box', box: { id: 'b1' } };
  let picked = 0;
  H.env.pickupBox = () => { picked++; };
  H.api.clickInteract(H.clickEvent);
  assert.equal(picked, 1, '기기가 아닌 호버는 기존 클릭 상호작용 유지');
});

test('B5. 손님이 없을 때 POS 클릭 = 매장 태블릿 발주 열기(기존 동작 유지)', () => {
  const H = makePayHarness();
  H.reg.customer = null;
  H.env.pickInteractableAt = () => ({ kind: 'pos', reg: H.worldReg });
  H.api.clickInteract(H.clickEvent);
  assert.equal(H.log.tablet[0], 'order');
  assert.equal(H.log.pays.length, 0);
});

test('B6. E(interact) 도 같은 규칙 — 미스캔이면 안내만, 준비되면 손님 수단으로 결제(payRegister 하위 호환 유지)', () => {
  const H = makePayHarness();
  setCustomer(H, 'cash');
  H.reg.items = mkItems(false);
  H.G.hover = { kind: 'card', reg: H.worldReg };
  H.api.interact();
  assert.equal(H.log.pays.length, 0);
  assert.equal(H.log.scans.length, 0);
  assert.match(H.log.toasts[0].m, /상품을 먼저 모두 스캔하세요/);

  H.reg.items = mkItems(true);
  H.G.hover = { kind: 'pos', reg: H.worldReg };
  H.api.interact();
  assert.equal(H.log.pays.length, 1);
  assert.equal(H.log.pays[0].method, 'cash', 'E·POS 도 손님 수단(현금)으로 결제');

  H.log.pays.length = 0;
  H.G.hover = { kind: 'cash', reg: H.worldReg };
  H.api.interact();
  assert.equal(H.log.pays.length, 1);
  assert.equal(H.log.pays[0].method, 'cash', '현금 손님 + 현금 트레이 → cash');
  // payRegister(reg, method) 자체는 명시한 method 로 결제하는 하위 호환 API 유지 — 손님 수단과 다른 method 도 payRegister 안에서는 막지 않는다
  const payFn = extractFn(gameSrc, 'payRegister');
  assert.match(payFn, /function payRegister\(reg, method, byStaff = false\)/);
  assert.doesNotMatch(payFn, /payMethod|payCurrent/, 'payRegister 본문은 손님 수단 검사를 하지 않는다(UI·E·payCurrent 에서만 검사)');
});

test('B7. payCurrent(F2/F3) — 손님 수단과 다른 키는 결제 금지 + 안내, 같은 키는 결제, 미스캔은 스캔 안내', () => {
  const H = makePayHarness();
  setCustomer(H, 'cash');
  H.reg.items = mkItems(true);
  H.api.payCurrent('card');   // F3 — 현금 손님에게 카드
  assert.equal(H.log.pays.length, 0);
  assert.match(H.log.toasts[0].m, /현금 결제/);
  H.api.payCurrent('cash');   // F2
  assert.equal(H.log.pays.length, 1);
  assert.equal(H.log.pays[0].method, 'cash');

  const H2 = makePayHarness();
  setCustomer(H2, 'card');
  H2.reg.items = mkItems(false);
  H2.api.payCurrent('card');
  assert.equal(H2.log.pays.length, 0);
  assert.match(H2.log.toasts[0].m, /상품을 먼저 모두 스캔하세요/);
  H2.reg.items = mkItems(true);
  H2.api.payCurrent('cash');  // F2 — 카드 손님에게 현금
  assert.equal(H2.log.pays.length, 0);
  assert.match(H2.log.toasts[H2.log.toasts.length - 1].m, /카드 결제/);
  H2.api.payCurrent('card');
  assert.equal(H2.log.pays.length, 1);
  assert.equal(H2.log.pays[0].method, 'card');
  // 계산대 밖(반경 밖)이면 payCurrent no-op
  const H3 = makePayHarness();
  setCustomer(H3, 'card');
  H3.reg.items = mkItems(true);
  H3.env.currentRegister = () => null;
  H3.api.payCurrent('card');
  assert.equal(H3.log.pays.length, 0, '계산대 밖에서는 결제 없음');
});

/* ================= C. 손님 결제수단 결정 · 계산 바 UI ================= */
test('C1. 손님 스폰 시 payMethod 카드 60% / 현금 40% — 경계값·옵션 강제 지정', () => {
  const m = /this\.payMethod = (\(opts\.payMethod === 'cash'.*?\));/.exec(actorsSrc);
  assert.ok(m, 'actors.js Customer 의 payMethod 결정식 없음');
  const evalPay = new Function('opts', 'Math', `return ${m[1]};`);
  assert.equal(evalPay({}, { random: () => 0.0 }), 'card');
  assert.equal(evalPay({}, { random: () => 0.599 }), 'card');
  assert.equal(evalPay({}, { random: () => 0.6 }), 'cash');
  assert.equal(evalPay({}, { random: () => 0.999 }), 'cash');
  assert.equal(evalPay({ payMethod: 'cash' }, { random: () => 0.0 }), 'cash', '옵션 강제(테스트·QA)');
  assert.equal(evalPay({ payMethod: 'card' }, { random: () => 0.99 }), 'card');
  // 1000회 분포 대략 60/40 (±10%p)
  let cards = 0;
  for (let i = 0; i < 1000; i++) if (evalPay({}, Math) === 'card') cards++;
  assert.ok(cards > 500 && cards < 700, `카드 비율 ${cards}/1000 이 60% 근처여야 함`);
  // atRegister — payMethod 없는 손님(구세이브·QA) 보정
  assert.match(gameSrc, /if \(c\.payMethod !== 'card' && c\.payMethod !== 'cash'\) c\.payMethod = Math\.random\(\) < 0\.6 \? 'card' : 'cash';/);
  // QA 훅 stageCheckout 도 payMethod 옵션을 넘긴다
  assert.match(gameSrc, /new Customer\(GAME, \{ vip: !!opts\.vip, shady: !!opts\.shady, payMethod: opts\.payMethod \}\)/);
});

test('C2. 계산 바 — 손님이 고른 결제수단 1개만 표시(카드: [카드 결제 확인] / 현금: [현금 수령 · 결제 완료]), 반대 칩 hidden', () => {
  const flags = /pm !== 'cash'/;
  assert.match(gameSrc, flags, '현금 칩은 현금 손님일 때만 표시');
  assert.match(gameSrc, /pm !== 'card'/);
  assert.match(gameSrc, /손님: 현금 결제/);
  assert.match(gameSrc, /손님: 카드 결제/);
  assert.doesNotMatch(gameSrc, /결제 대기 — 현금·카드 버튼/);   // 예전 두 버튼 안내 제거
  assert.match(htmlSrc, /id="coCashBtn"[^>]*>.*?현금 수령 · 결제 완료/);
  assert.match(htmlSrc, /id="coCardBtn"[^>]*>.*?카드 결제 확인/);
  assert.doesNotMatch(htmlSrc, /<button id="coCashBtn"[^>]*><kbd>F2<\/kbd><span>현금<\/span>/);
  assert.doesNotMatch(htmlSrc, /<button id="coCardBtn"[^>]*><kbd>F3<\/kbd><span>카드<\/span>/);
});

function makeCheckoutUIHarness(payMethod, items) {
  const fn = extractFn(gameSrc, 'updateCheckoutUI');
  assert.ok(fn, 'updateCheckoutUI 추출 실패');
  const mkEl = () => ({
    textContent: '', style: {}, hidden: false,
    classes: new Set(),
    classList: {
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); }, _s: null,
    },
    offsetWidth: 0,
  });
  const els = {};
  for (const id of ['checkoutBar', 'checkoutGuide', 'coTitle', 'coSub', 'coTotal', 'coGift', 'coWrap', 'coWrapBtn', 'coCashBtn', 'coCardBtn', 'hintBar', 'coWrapLbl', 'cgTitle', 'cgNote']) {
    els[id] = mkEl(); els[id].classList._s = els[id].classes;
  }
  const reg = { customer: { payMethod, vip: false, wantsGift: false }, items, wrap: false };
  const env = {
    $: (id) => els[id] || null, document: { getElementById: () => null },
    currentRegister: () => reg, registerScannedTotal: (r) => r.items.filter((b) => b.scanned).reduce((s, b) => s + b.price, 0),
    setText: (id, v) => { if (els[id]) els[id].textContent = v; },
    brandName: (b) => String(b), G: { phase: 'play', open: true },
    player: { pos: { x: 0, z: 0 }, floor: 0 }, FLOORS: [{ code: 0, id: '1F' }],
    nearestWaitingRegister: () => null, dockBoxCount: () => 0, LOADING_DOCK: { cx: 0, cz: 0 }, Math, Object, String,
  };
  const api = new Function('env', `with (env) { ${fn}\nreturn { updateCheckoutUI }; }`)(env);
  return { api, els, reg };
}

test('C3. updateCheckoutUI 실제 실행 — 카드 손님: 제목 "손님: 카드 결제" · 카드 칩만 보임/ready · 현금 칩 hidden', () => {
  const A = makeCheckoutUIHarness('card', [{ productId: 'handcream', price: 2800, scanned: true }]);
  A.api.updateCheckoutUI();
  assert.equal(A.els.checkoutBar.classes.has('hidden'), false, '계산 바 표시');
  assert.equal(A.els.coTitle.textContent, '손님: 카드 결제');
  assert.match(A.els.coSub.textContent, /\[카드 결제 확인\]/);
  assert.equal(A.els.coCardBtn.classes.has('hidden'), false, '카드 칩 표시');
  assert.equal(A.els.coCardBtn.classes.has('ready'), true, '스캔 완료 → 금색 강조');
  assert.equal(A.els.coCashBtn.classes.has('hidden'), true, '현금 칩 숨김');
  assert.equal(A.els.coCashBtn.classes.has('ready'), false);
  assert.equal(A.els.coTotal.textContent, (2800).toLocaleString());

  const B = makeCheckoutUIHarness('cash', [{ productId: 'handcream', price: 2800, scanned: true }]);
  B.api.updateCheckoutUI();
  assert.equal(B.els.coTitle.textContent, '손님: 현금 결제');
  assert.match(B.els.coSub.textContent, /\[현금 수령 · 결제 완료\]/);
  assert.equal(B.els.coCashBtn.classes.has('hidden'), false, '현금 칩 표시');
  assert.equal(B.els.coCashBtn.classes.has('ready'), true);
  assert.equal(B.els.coCardBtn.classes.has('hidden'), true, '카드 칩 숨김');
  assert.equal(B.els.coCardBtn.classes.has('ready'), false);

  // 스캔 중 — 아직 ready 아님, 스캔 안내
  const C = makeCheckoutUIHarness('cash', [{ productId: 'handcream', price: 2800, scanned: false }]);
  C.api.updateCheckoutUI();
  assert.equal(C.els.coTitle.textContent, '계산 중');
  assert.match(C.els.coSub.textContent, /벨트 위 상품 1개/);
  assert.equal(C.els.coCashBtn.classes.has('ready'), false, '스캔 전에는 강조 없음');
  assert.equal(C.els.coCashBtn.classes.has('hidden'), false, '현금 손님 칩은 그대로 표시');
  assert.equal(C.els.coCardBtn.classes.has('hidden'), true);
});

test('C4. POS 화면(drawPOS 가로·세로) — payMethod 가 있으면 손님 수단 문구, 없으면 기존 F2/F3 안내(하위 호환)', () => {
  const texBody = texturesSrc.replace(/^import[^\n]*\n/m, '').replace(/^export\s+/gm, '');
  const mkCtx = () => {
    const texts = [];
    const ctx = {
      canvas: { width: 0, height: 0 }, font: '16px', textAlign: 'left', textBaseline: 'alphabetic', fillStyle: '', strokeStyle: '', lineWidth: 1,
      measureText: (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 }),
      fillText: (s) => texts.push(String(s)),
      fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, ellipse() {}, fill() {}, stroke() {}, save() {}, restore() {}, translate() {}, rotate() {}, setLineDash() {},
      createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), _texts: texts,
    };
    return ctx;
  };
  const THREE_STUB = { RepeatWrapping: 1, ClampToEdgeWrapping: 2, SRGBColorSpace: 3, NoColorSpace: 4, CanvasTexture: class {}, Texture: class {}, TextureLoader: class {} };
  const mod = new Function('document', 'THREE', `${texBody}; return { drawPOS };`)({}, THREE_STUB);
  const info = (payMethod) => ({ customer: true, pending: 0, lines: [{ name: '핸드크림', price: 2800, qty: 1 }], total: 2800, brandName: 'LUMIÈRE', payMethod });
  for (const [W, H] of [[352, 448], [512, 320]]) {
    const c1 = mkCtx(); mod.drawPOS(c1, W, H, info('card'));
    assert.ok(c1._texts.some((t) => /손님: 카드 결제/.test(t) && /F3/.test(t)), `${W}x${H} 카드 손님 문구`);
    assert.ok(!c1._texts.some((t) => /F2 현금 결제/.test(t)), `${W}x${H} 카드 손님일 때 현금 결제 문구 없음`);
    const c2 = mkCtx(); mod.drawPOS(c2, W, H, info('cash'));
    assert.ok(c2._texts.some((t) => /손님: 현금 결제/.test(t) && /F2/.test(t)), `${W}x${H} 현금 손님 문구`);
    const c3 = mkCtx(); mod.drawPOS(c3, W, H, info(undefined));
    assert.ok(c3._texts.some((t) => /F2 현금 결제/.test(t) && /F3 카드 결제/.test(t)), `${W}x${H} payMethod 없으면 기존 문구 유지`);
  }
  assert.match(gameSrc, /payMethod: posPayMethod/);
});

/* ================= D. LUMIÈRE 5종 = 매대 5개 1:1 ================= */
function loadBooths() {
  const start = productsSrc.indexOf('export const BOOTHS = ');
  assert.ok(start >= 0, 'BOOTHS 선언 없음');
  const arrStart = productsSrc.indexOf('[', start);
  const end = productsSrc.indexOf('\n];', arrStart);
  assert.ok(end > arrStart, 'BOOTHS 끝을 찾지 못함');
  const arrText = productsSrc.slice(arrStart, end + 3);
  return new Function(`return ${arrText};`)();
}
const BOOTHS = loadBooths();
const LUMIERE_PRODUCTS = (() => {
  const m = /\{ id: 'lumiere'[^}]*products: \[([^\]]*)\] \}/.exec(productsSrc);
  assert.ok(m, 'BRANDS lumiere products 목록 없음');
  return m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
})();

test('D1. LUMIÈRE 브랜드 상품 5종 = [handcream, lipbalm, perfume, cleanser, sunessence]', () => {
  assert.deepEqual(LUMIERE_PRODUCTS, ['handcream', 'lipbalm', 'perfume', 'cleanser', 'sunessence']);
});

test('D2. bo_lum 매대 = 5개(벽 3단 + 아일랜드 + 미니 선반) — LUMIÈRE 5종 전부 진열 슬롯 존재(1:1)', () => {
  const lum = BOOTHS.find((b) => b.id === 'bo_lum');
  assert.ok(lum, 'bo_lum 부스 없음');
  assert.equal(lum.levels.length, 3, '기존 벽면 3단 유지');
  assert.deepEqual(lum.levels.map((l) => l.slots), [7, 7, 7], '기존 벽면 21칸 보존');
  assert.deepEqual(lum.island, { pid: 'cleanser', slots: 8 }, '기존 아일랜드 8칸 보존');
  assert.deepEqual(lum.miniShelf, { pid: 'sunessence', slots: 3 }, 'PR #55 — sunessence 전용 미니 선반(3칸)');
  const shelfPids = [...lum.levels.map((l) => l.pid), lum.island.pid, lum.miniShelf.pid];
  assert.equal(shelfPids.length, 5, '매대 5개');
  assert.deepEqual([...shelfPids].sort(), [...LUMIERE_PRODUCTS].sort(), 'LUMIÈRE 5종 = 매대 5개 1:1 매칭');
  assert.equal(new Set(shelfPids).size, 5, '중복 상품 없음');
  // sunessence 상품 정의(치수)가 실재하는지
  assert.match(productsSrc, /P\('sunessence', 'lumiere', '데일리 선 에센스', '선에센스'.*0\.05, 0\.16, 0\.05\)/);
});

test('D3. store.js buildBoutique — bo_lum_mini 매대 생성 · 미니 선반 좌표가 기존 벽/아일랜드/콜라이더/거울·로고와 충돌 0', () => {
  const fn = extractFn(storeSrc, 'buildBoutique');
  assert.ok(fn, 'buildBoutique 추출 실패');
  assert.match(fn, /if \(cfg\.miniShelf\) \{/);
  assert.match(fn, /id: cfg\.id \+ '_mini', level: 4, brand: cfg\.brand, boothId: cfg\.id/);
  assert.match(fn, /tier: ms\.pid/);
  assert.match(fn, /shelves\.push\(makeShelfObj\(W, group, \{[\s\S]*id: cfg\.id \+ '_mini'[\s\S]*\}\)\);/);
  assert.match(fn, /for \(const sh of shelves\) W\.shelves\.push\(sh\);/);
  // 미니 선반은 부스 group(고정)에 붙고 아일랜드 리그(ig, 자유 배치 이동)에는 붙지 않는다
  const miniBlock = fn.slice(fn.indexOf('if (cfg.miniShelf)'));
  assert.match(miniBlock, /makeShelfObj\(W, group, \{/);
  assert.doesNotMatch(miniBlock.slice(0, miniBlock.indexOf('for (const sh of shelves)')), /makeShelfObj\(W, ig/);

  // ── 수치 충돌 검증 (buildBoutique 상수와 bo_lum 치수로 독립 재계산)
  const lum = BOOTHS.find((b) => b.id === 'bo_lum');
  const w = lum.w, d = lum.d, wDisp = 4.0, D = 0.52, H = 2.52;   // boutique 상수(BQ.wallD=0.52 · H lux?2.86:2.52)
  assert.match(storeSrc, /const BQ = \{ wallD: 0\.52, islandW: 2\.0, islandD: 1\.2, islandH: 0\.95, aisle: 1\.8, sideZ: 1\.7 \};/);
  assert.match(fn, /const H = lux \? 2\.86 : 2\.52;/);
  assert.match(fn, /const wDisp = 4\.0;/);
  const zB = -d / 2, zF = zB + D;
  const mw = 0.58, md = 0.28, mx = wDisp / 2 + (w - wDisp) / 4 - 0.03, my = 1.92;
  const mz = zF - 0.04 + md / 2;
  assert.match(fn, /const mw = 0\.58, md = 0\.28, mx = wDisp \/ 2 \+ \(w - wDisp\) \/ 4 - 0\.03, my = 1\.92;/);
  assert.match(fn, /const mz = zF - 0\.04 \+ md \/ 2;/);
  // 1) 가로: 벽면 진열장 몸통 옆면(2.045) ~ 옆 파티션 안쪽(2.70) 안에 들어간다
  assert.ok(mx - mw / 2 >= wDisp / 2 + 0.045, `미니 선반 왼쪽 ${ (mx - mw / 2).toFixed(3) } < 진열장 옆면 2.045`);
  assert.ok(mx + mw / 2 <= w / 2 - 0.10, `미니 선반 오른쪽 ${ (mx + mw / 2).toFixed(3) } > 파티션 안쪽 ${ (w / 2 - 0.10).toFixed(2) }`);
  // 2) 세로: 거울 상단(1.12+0.5=1.62) 위 · 선반 위 선에센스(0.16×2.2) 상단 < 로고판 하단(H+0.46-0.38=2.60)
  const mirrorTop = 1.12 + 0.5;
  assert.ok(my - 0.045 > mirrorTop + 0.2, `선반 아래 ${ (my - 0.045).toFixed(3) } 가 거울 상단 ${ mirrorTop } 와 여유 부족`);
  const sunTop = my + 0.012 + 0.16 * 2.2;
  const logoBottom = H + 0.46 - 0.38;
  assert.ok(sunTop < logoBottom, `선에센스 상단 ${ sunTop.toFixed(3) } >= 로고판 하단 ${ logoBottom.toFixed(2) }`);
  assert.ok(my < H - 0.2, '벽면 진열장 높이 아래');
  // 3) 깊이: 선반 뒤판이 아트 패널 앞면(zF-0.04)에 붙고 앞으로 md 만큼만 나온다
  assert.ok(Math.abs((mz - md / 2) - (zF - 0.04)) < 1e-9, '뒤판 = 아트 패널 앞면');
  assert.ok(mz + md / 2 < zF + 0.46, '기존 진열대 콜라이더(z ≤ zF+0.46) 안쪽 — 바깥 통행 침범 0');
  // 4) 벽면 진열장 조준판(x ±shelfW*1.05/2)과 x 축으로 분리 — 호버/클릭 간섭 0
  const shelfW = wDisp - 0.34;
  const wallAimHalf = shelfW * 1.05 / 2;
  const miniAimHalf = (mw + 0.06) / 2;
  assert.ok(mx - miniAimHalf > wallAimHalf, `미니 조준판 왼쪽 ${ (mx - miniAimHalf).toFixed(3) } <= 벽면 조준판 오른쪽 ${ wallAimHalf.toFixed(3) }`);
  // 5) ESL 히트박스(x = mx + mw/2 - 0.16 ± (0.30+0.07)/2)가 패널/파티션 안
  const eslX = mx + mw / 2 - 0.16;
  assert.ok(eslX + 0.185 < w / 2 - 0.10 && eslX - 0.185 > wallAimHalf, '미니 ESL 히트박스 분리');
  // 6) 칸 간격 ≥ 선에센스 폭(0.05×2.2)
  const mSpan = mw - 0.14;
  const slotGap = mSpan / 3;
  assert.ok(slotGap > 0.05 * 2.2, `미니 선반 칸 간격 ${ slotGap.toFixed(4) } > 선에센스 폭 0.11`);
  // 7) 고객 스탠드가 기존 바닥 콜라이더(진열장·아일랜드·옆 파티션)와 겹치지 않는다 (1F bo_lum yaw 0)
  const standLocalZ = mz + md / 2 + 0.92;
  const standWX = lum.x + mx, standWZ = lum.z + standLocalZ;
  assert.match(fn, /const miniStand = localToWorld\(cfg, mx, mz \+ md \/ 2 \+ 0\.92\);/);
  const cols = {
    display: [-11.4, -5.8, 4.45, 5.48], island: [-9.72, -7.48, 6.7, 8.14], sideE: [-5.9, -5.8, 4.5, 6.2], sideW: [-11.4, -11.3, 4.5, 6.2],
  };
  for (const [tag, c] of Object.entries(cols)) {
    const hit = standWX > c[0] - 0.2 && standWX < c[1] + 0.2 && standWZ > c[2] - 0.2 && standWZ < c[3] + 0.2;
    assert.equal(hit, false, `스탠드(${standWX.toFixed(2)}, ${standWZ.toFixed(2)}) 가 ${tag} 콜라이더 반경 0.2 와 겹침`);
  }
  // 스탠드는 Day 1 스타터룸(enclave x -17.0~-4.6 · z 4.35~13.5) 안
  assert.ok(standWX >= -17.0 && standWX <= -4.6 && standWZ >= 4.35 && standWZ <= 13.5, '스탠드가 Day 1 스타터룸 안');
  // 8) 미니 선반은 새 바닥 콜라이더를 만들지 않는다(addRect 호출은 기존 4개뿐)
  const addRectCalls = [...fn.matchAll(/addRect\(([^\n]*)\);/g)].map((m) => {
    const parts = m[1].split(',');
    return parts[parts.length - 1].trim();
  });
  assert.deepEqual(addRectCalls, ["'booth-display-' + cfg.id", "'booth-island-' + cfg.id", "'booth-side-' + cfg.id"], '기존 콜라이더 4개(옐 파티션 2개는 for 루프 1줄) 뿐 — 미니 선반용 새 콜라이더 0');
  // 9) 미니 선반을 cfg.levels 에 넣지 않아 기존 29칸 보존 테스트(G1)의 levels 합(21)이 그대로다
  const block = productsSrc.slice(productsSrc.indexOf("id: 'bo_lum'"), productsSrc.indexOf('island:', productsSrc.indexOf("id: 'bo_lum'")) + 80);
  const levels = [...block.matchAll(/\{ pid: '(\w+)', y: [\d.]+, slots: (\d+) \}/g)].map((m) => Number(m[2]));
  assert.deepEqual(levels, [7, 7, 7], '기존 levels 3단 21칸만 매칭');
});

/* ================= E. 한 매대에 여러 종류(혼합 진열) ================= */
function makeFillHarness() {
  const fns = ['fillShelf', 'processFill', 'shelfHasOther'].map((n) => extractFn(gameSrc, n));
  assert.ok(fns.every(Boolean), 'fillShelf/processFill/shelfHasOther 추출 실패');
  const state = { toasts: [], tasks: [], plays: 0, fills: 0, errs: 0, confirms: 0, thuds: 0, saves: 0 };
  const G = { guideOrder: true, holding: null, time: 10, fillTasks: [] };
  const BY_ID = {
    handcream: { id: 'handcream', short: '핸드크림', brand: 'lumiere' },
    lipbalm: { id: 'lipbalm', short: '립밤', brand: 'lumiere' },
    perfume: { id: 'perfume', short: '미니향수', brand: 'lumiere' },
    sunessence: { id: 'sunessence', short: '선에센스', brand: 'lumiere' },
    haircare: { id: 'haircare', short: '헤어오일', brand: 'botanic' },
  };
  const heldBox = { visible: false };
  const env = {
    G, BY_ID, heldBox, console, Math, Object, Array, JSON, Number, String, Infinity,
    toast: (html, cls) => state.toasts.push({ html, cls }),
    audio: { error() { state.errs++; }, place() { state.plays++; }, fill() { state.fills++; }, pop() {}, thud() { state.thuds++; }, confirm() { state.confirms++; } },
    updateCarry: () => {}, markSave: () => { state.saves++; }, brandName: (b) => String(b),
    ensureInv: () => {}, statsAdd: () => {}, Econ: { overflowAdd() {}, logMove() {} },
  };
  const api = new Function('env', `with (env) { ${fns.join('\n')}\nreturn { fillShelf, processFill, shelfHasOther }; }`)(env);
  return { env, api, G, state, BY_ID };
}
/* makeShelfObj 실제 로직 하네스 — store.js 의 부티크 매대 인터페이스(addItem/takeItem/pickPid/accepts/clearItems)를 그대로 실행 */
function makeShelfObjHarness() {
  const fn = extractFn(storeSrc, 'makeShelfObj');
  assert.ok(fn, 'store.js makeShelfObj 추출 실패');
  class V3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    clone() { return new V3(this.x, this.y, this.z); }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    sub() { return this; } add() { return this; } multiplyScalar() { return this; }
  }
  const THREE = {
    Vector3: V3,
    Mesh: class { constructor() { this.position = new V3(); this.rotation = { y: 0 }; this.scale = { setScalar() {} }; this.userData = {}; } },
    BoxGeometry: class {}, PlaneGeometry: class {},
    MeshBasicMaterial: class { constructor() { this.opacity = 0; this.color = { setHex() {}, set() {} }; } },
  };
  const BY_ID = {
    handcream: { id: 'handcream', short: '핸드크림', brand: 'lumiere', kind: 'tube', size: [0.055, 0.17, 0.055] },
    lipbalm: { id: 'lipbalm', short: '립밤', brand: 'lumiere', kind: 'lipbalm', size: [0.06, 0.075, 0.02] },
    perfume: { id: 'perfume', short: '미니향수', brand: 'lumiere', kind: 'flacon', size: [0.075, 0.13, 0.06] },
    sunessence: { id: 'sunessence', short: '선에센스', brand: 'lumiere', kind: 'tube', size: [0.05, 0.16, 0.05] },
    haircare: { id: 'haircare', short: '헤어오일', brand: 'botanic', kind: 'haircare', size: [0.06, 0.19, 0.06] },
  };
  const W = { interactables: [], shelves: [], _anims: [], addAnim(sec, fn, cb) { this._anims.push([sec, fn, cb]); if (cb) cb(); } };
  const group = {
    position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 }, _children: [],
    localToWorld(v) { return v; }, add(o) { this._children.push(o); }, remove(o) { this._children = this._children.filter((x) => x !== o); },
  };
  const log = { eslSync: 0 };
  const env = {
    THREE, W, BY_ID, Math, Object, Array, Number, String, Infinity,
    group, M_INVISIBLE: () => ({}),
    addShelfEsl: (W2, g2, shelf, x, y, z, w, h) => { shelf.esl = { pid: shelf.productId || shelf.tier, x, y, z, w, h, hit: { userData: { pid: shelf.productId || shelf.tier } } }; return shelf.esl; },
    syncShelfEsl: (shelf) => { log.eslSync++; const e = shelf.esl; if (!e) return; const pid = shelf.productId || shelf.tier; e.pid = pid; e.hit.userData.pid = pid; },
    buildItemMeshSafe: (prod) => ({ prod, position: new V3(), rotation: { y: 0 }, scale: { setScalar() {} }, userData: {} }),
    fitScaleToSlots: (localSlots, base) => base,
  };
  const api = new Function('env', `with (env) { ${fn}\nreturn { makeShelfObj }; }`)(env);
  function newShelf(over = {}) {
    return api.makeShelfObj(W, group, {
      id: 'bo_lum_mini', level: 4, brand: 'lumiere', boothId: 'bo_lum', zone: 'starter', floor: 0,
      tier: 'sunessence', label: '선에센스',
      localSlots: [new V3(-0.15, 1.93, -2.08), new V3(0, 1.93, -2.08), new V3(0.15, 1.93, -2.08)], cfg: { id: 'bo_lum' },
      stand: { x: -6.23, z: 6.14, yaw: Math.PI },
      hl: { w: 0.57, h: 0.30, x: 2.37, y: 1.97, z: -1.92 },
      aim: { w: 0.64, h: 0.34, d: 0.38, x: 2.37, y: 1.86, z: -2.06 },
      esl: { x: 2.50, y: 1.805, z: -1.92, w: 0.30, h: 0.115 }, itemScale: 2.2, ...over,
    });
  }
  return { api, W, group, log, newShelf, BY_ID };
}

function mkMixShelf(pid0, max) {
  const s = {
    id: 'bo_lum_0', brand: 'lumiere', boothId: 'bo_lum', active: true, max, itemScale: 2.2,
    items: [], slotPid: new Array(max).fill(null), productId: null, tier: pid0, level: 0,
    slots: Array.from({ length: max }, (_, i) => ({ x: i * 0.45, z: 0 })),
  };
  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i); return out; };
  s.free = () => s.emptySlots().length;
  s.addItem = (animate, pid, slotIndex) => {
    const p = pid || s.productId || s.tier;
    if (s.slotPid[slotIndex] != null) return false;
    s.slotPid[slotIndex] = p; s.items.push({ userData: { pid: p, slotIndex } }); s.productId = p; return true;
  };
  s.takeItem = (pid) => {
    const idx = s.items.findIndex((m) => !pid || m.userData.pid === pid);
    if (idx < 0) return null;
    const m = s.items[idx]; s.items.splice(idx, 1); s.slotPid[m.userData.slotIndex] = null;
    if (!s.items.length) s.productId = null;
    return m.userData.pid;
  };
  return s;
}

test('E1. fillShelf 혼합 진열 — 같은 브랜드(lumiere) 립밤 상자를 핸드크림 선반 빈 칸에 예약 → processFill 이 그 칸에 1개 진열', () => {
  const H = makeFillHarness();
  const shelf = mkMixShelf('handcream', 4);
  shelf.addItem(false, 'handcream', 0);
  H.G.holding = { productId: 'lipbalm', units: 12 };
  const pt = { x: shelf.slots[2].x, z: 0 };   // 3번째 칸 근처 클릭
  H.api.fillShelf(shelf, pt);
  assert.equal(H.state.toasts.length, 0, '거절 토스트 없음');
  assert.equal(H.state.errs, 0);
  assert.equal(H.G.fillTasks.length, 1, '1개 예약');
  assert.equal(H.G.fillTasks[0].pid, 'lipbalm');
  assert.equal(H.G.fillTasks[0].slot, 2, '조준한 빈 칸(2번)에 배치');
  H.G.time += 0.05;
  H.api.processFill();
  assert.deepEqual(shelf.slotPid, ['handcream', null, 'lipbalm', null], 'slotPid: 칸별 다른 상품');
  assert.equal(shelf.items.length, 2);
  assert.equal(H.G.holding.units, 11, '보유 상자 12 → 11');
  assert.equal(shelf.productId, 'lipbalm', 'productId 는 마지막에 올린 상품');
  // 다음 클릭(연속)은 남은 빈 칸(1번, 3번) 중 먼저 찾은 1번으로
  H.G.time += 0.1;
  H.api.fillShelf(shelf, pt);
  H.G.time += 0.05;
  H.api.processFill();
  assert.deepEqual(shelf.slotPid, ['handcream', 'lipbalm', 'lipbalm', null]);
  assert.equal(H.G.holding.units, 10);
});

test('E2. 다른 브랜드 상품(botanic 헤어오일)은 기존처럼 거절 + 기존 진열 유지(혼합은 같은 브랜드만)', () => {
  const H = makeFillHarness();
  const shelf = mkMixShelf('handcream', 4);
  shelf.addItem(false, 'handcream', 0);
  H.G.holding = { productId: 'haircare', units: 6 };
  H.api.fillShelf(shelf, null);
  assert.equal(H.G.fillTasks.length, 0, '진열 예약 0');
  assert.equal(H.state.errs, 1, '거절음');
  assert.equal(H.state.toasts.length, 1);
  assert.equal(H.state.toasts[0].cls, 'warn');
  assert.match(H.state.toasts[0].html, /다른 상품은 진열할 수 없습니다/);
  assert.deepEqual(shelf.slotPid, ['handcream', null, null, null], '기존 진열 그대로');
  assert.equal(H.G.holding.units, 6);
});

test('E3. 같은 상품 기존 플레이 유지 · 가득 참 안내 · 빈 선반에 sunessence 진열', () => {
  const H = makeFillHarness();
  // 빈 미니 선반(선에센스)에 선에센스 상자
  const mini = mkMixShelf('sunessence', 3);
  H.G.holding = { productId: 'sunessence', units: 12 };
  H.api.fillShelf(mini, { x: mini.slots[0].x, z: 0 });
  H.G.time += 0.05; H.api.processFill();
  assert.deepEqual(mini.slotPid, ['sunessence', null, null]);
  assert.equal(H.G.holding.units, 11);
  // 같은 상품으로 나머지 칸도 그대로 채움
  for (const k of [1, 2]) { H.G.time += 0.1; H.api.fillShelf(mini, { x: mini.slots[1].x, z: 0 }); H.G.time += 0.05; H.api.processFill(); }
  assert.deepEqual(mini.slotPid, ['sunessence', 'sunessence', 'sunessence']);
  assert.equal(H.G.holding.units, 9);
  // 가득 찬 선반에 다른 같은 브랜드 상품 → 가득 참 안내
  const before = H.state.toasts.length;
  H.G.holding = { productId: 'lipbalm', units: 5 };
  H.G.time += 0.1;
  H.api.fillShelf(mini, null);
  assert.equal(H.G.fillTasks.length, 0, '예약 0(가득 참)');
  assert.equal(H.state.toasts.length, before + 1);
  assert.match(H.state.toasts[H.state.toasts.length - 1].html, /가득 찼습니다/);
  // 빈 맨 앞 칸이 생기면 다시 혼합 진열 가능
  mini.takeItem('sunessence');
  H.G.time += 0.1;
  H.api.fillShelf(mini, null);
  assert.equal(H.G.fillTasks.length, 1, '빈 칸 생기면 같은 브랜드 혼합 예약');
  assert.equal(H.G.fillTasks[0].pid, 'lipbalm');
});

test('E4. makeShelfObj(실제 store.js 로직) — 같은 브랜드 혼합 addItem · 다른 브랜드 거절 · slotPid 기준 takeItem/pickPid/accepts', () => {
  const H = makeShelfObjHarness();
  const s = H.newShelf();
  s.active = true;
  assert.deepEqual(s.slotPid, [null, null, null]);
  assert.equal(s.addItem(false, 'sunessence', 1), true, '기본 상품(sunessence) 1번 칸');
  assert.equal(s.addItem(false, 'handcream', 0), true, 'PR #55 — 같은 브랜드(handcream) 빈 칸 혼합 진열');
  assert.equal(s.addItem(false, 'lipbalm', 2), true, '같은 브랜드(lipbalm) 2번 칸');
  assert.deepEqual(s.slotPid, ['handcream', 'sunessence', 'lipbalm']);
  assert.equal(s.items.length, 3);
  assert.equal(s.items.every((m, i) => s.slotPid[m.userData.slotIndex] === m.userData.pid), true, '모든 상품이 자기 칸 slotPid 와 일치');
  // 다른 브랜드 상품은 빈 칸에도 거절
  s.clearItems(); s.addItem(false, 'handcream', 0);
  assert.equal(s.addItem(false, 'haircare', 1), false, '다른 브랜드(botanic) 거절');
  assert.equal(s.accepts('haircare'), false, 'accepts 도 다른 브랜드 거절');
  assert.equal(s.accepts('lipbalm'), true, '같은 브랜드 + 빈 칸 → accepts');
  assert.equal(s.accepts('handcream'), true);
  // 같은 칸 점유 중에는 거절
  assert.equal(s.addItem(false, 'lipbalm', 0), false, '이미 점유된 칸 거절');

  // 픽업 — pickPid 는 실제 진열된 상품 중 하나, takeItem(pid) 는 그 상품만 회수하고 slotPid 를 비운다
  const s2 = H.newShelf(); s2.active = true;
  s2.addItem(false, 'handcream', 0); s2.addItem(false, 'handcream', 1); s2.addItem(false, 'lipbalm', 2);
  const picked = s2.pickPid();
  assert.ok(['handcream', 'lipbalm'].includes(picked));
  assert.equal(s2.takeItem('handcream'), 'handcream');
  assert.equal(s2.takeItem('handcream'), 'handcream');
  assert.deepEqual(s2.slotPid, [null, null, 'lipbalm'], '핸드크림 2칸 비고 립밤 칸은 유지');
  assert.equal(s2.items.length, 1);
  assert.equal(s2.productId, 'lipbalm', '남은 상품 기준으로 productId 보정');
  assert.equal(s2.takeItem('lipbalm'), 'lipbalm');
  assert.equal(s2.productId, null);
  assert.deepEqual(s2.slotPid, [null, null, null]);

  // 저장(slotPid 복원) 왕복 — 혼합 진열이 칸 그대로 복원된다
  const saved = ['handcream', null, 'lipbalm'];
  const s3 = H.newShelf(); s3.active = true;
  for (let i = 0; i < saved.length; i++) if (saved[i]) assert.equal(s3.addItem(false, saved[i], i), true, `복원 칸 ${i}`);
  assert.deepEqual(s3.slotPid, saved, '저장 → 복원 slotPid 일치');
  assert.equal(s3.items.length, 2);
});

test('E5. 고객 픽업·재고 정합 — 혼합 선반에서 픽업한 pid 의 slotPid 가 비고, 가격은 그 상품 기준(남은 재고 = items 와 slotPid 일치)', () => {
  const H = makeShelfObjHarness();
  const s = H.newShelf(); s.active = true;
  for (let i = 0; i < 3; i++) s.addItem(false, i === 2 ? 'lipbalm' : 'sunessence', i);
  // shelfHasStock(실제 게임 규칙): items 중 slotPid[slotIndex] === pid 인 것이 하나라도 있으면 재고 있음
  const hasStock = (sh) => sh.items.some((m) => { const ud = m.userData; return ud && ud.pid && sh.slotPid[ud.slotIndex] === ud.pid; });
  assert.equal(hasStock(s), true);
  // 고객이 pickPid 로 고른 상품을 takeItem 으로 want 개수만큼 집는다(실제 browse 로직과 같은 계약)
  const pid0 = 'lipbalm';
  const got = [s.takeItem(pid0)];
  assert.deepEqual(got, ['lipbalm']);
  assert.equal(hasStock(s), true, '선에센스 2개 남아 재고 유지');
  assert.deepEqual(s.slotPid, ['sunessence', 'sunessence', null]);
  assert.equal(s.pickPid(), 'sunessence', '남은 상품만 픽업 후보');
  assert.equal(s.free(), 1, '빈 칸 1개');
  s.takeItem('sunessence'); s.takeItem('sunessence');
  assert.equal(hasStock(s), false, '다 팔리면 재고 없음');
  assert.deepEqual(s.slotPid, [null, null, null]);
  assert.equal(s.free(), 3);
});

/* ================= F. 매대 회수/되담기 조작 변경 (추가 현장 요청) =================
   · 빈손 좌클릭·E 회수 제거(실수 회수 방지) · 박스 들고 우클릭(RMB, button === 2) = 매대 → 박스 회수(같은 상품/빈 박스) */
function makeRetrieveHarness() {
  const fns = ['retrieveToHolding', 'rightClickInteract'].map((n) => extractFn(gameSrc, n));
  assert.ok(fns.every(Boolean), 'retrieveToHolding/rightClickInteract 추출 실패');
  const log = { toasts: [], errs: 0, pops: 0, saves: 0, carry: 0 };
  const G = { phase: 'play', placing: false, holding: null, hover: null, time: 10 };
  const BY_ID = {
    handcream: { id: 'handcream', short: '핸드크림', brand: 'lumiere' },
    lipbalm: { id: 'lipbalm', short: '립밤', brand: 'lumiere' },
    sunessence: { id: 'sunessence', short: '선에센스', brand: 'lumiere' },
    milk: { id: 'milk', short: '우유', brand: 'grocer' },
    eggs: { id: 'eggs', short: '달걀', brand: 'grocer' },
  };
  const env = {
    G, BY_ID, Math, Object, Array, JSON, Number, String, Infinity, console,
    toast: (m, cls) => log.toasts.push({ m: String(m), cls }),
    audio: { error() { log.errs++; }, pop() { log.pops++; } },
    updateCarry: () => { log.carry++; }, markSave: () => { log.saves++; },
    PL: { isActive: () => false }, PF: { active: false },
    pointerLocked: () => false, eventNdc: () => ({ nx: 0, ny: 0 }),
    pickInteractableAt: () => null,
  };
  const api = new Function('env', `with (env) { ${fns.join('\n')}\nreturn { retrieveToHolding, rightClickInteract }; }`)(env);
  return { env, api, G, log };
}
function mkRetShelf(slotPid) {
  const max = slotPid.length;
  const s = {
    id: 'bo_lum_0', brand: 'lumiere', boothId: 'bo_lum', active: true, max, productId: null, tier: 'handcream',
    slotPid: slotPid.slice(), items: [],
    slots: Array.from({ length: max }, (_, i) => ({ x: i * 0.45, y: 1.0, z: 0 })),
  };
  slotPid.forEach((p, i) => { if (p) { s.items.push({ userData: { pid: p, slotIndex: i } }); s.productId = p; } });
  s.emptySlots = () => s.slotPid.map((p, i) => (p == null ? i : -1)).filter((i) => i >= 0);
  s.free = () => s.emptySlots().length;
  s.addItem = (animate, pid, slotIndex) => {
    const p = pid || s.productId || s.tier;
    const si = slotIndex != null ? slotIndex : s.emptySlots()[0];
    if (si == null || s.slotPid[si] != null) return false;
    s.slotPid[si] = p; s.items.push({ userData: { pid: p, slotIndex: si } }); s.productId = p; return true;
  };
  s.takeItem = (pid) => {
    const idx = s.items.findIndex((m) => !pid || m.userData.pid === pid);
    if (idx < 0) return null;
    const m = s.items[idx]; s.items.splice(idx, 1); s.slotPid[m.userData.slotIndex] = null;
    if (!s.items.length) s.productId = null;
    else if (!s.items.some((x) => x.userData.pid === m.userData.pid)) s.productId = s.items[0].userData.pid;
    return m.userData.pid;
  };
  return s;
}

test('F1. 빈손 좌클릭·E 는 매대 상품을 회수하지 않는다 — 상품 유지 + 우클릭 안내만', () => {
  const H = makeFillHarness();
  const shelf = mkMixShelf('handcream', 4);
  shelf.addItem(false, 'handcream', 0); shelf.addItem(false, 'lipbalm', 1);
  H.G.holding = null;
  H.api.fillShelf(shelf, { x: shelf.slots[0].x, z: 0 });
  H.api.fillShelf(shelf, null);
  assert.equal(shelf.items.length, 2, '빈손 클릭으로 회수되지 않는다');
  assert.deepEqual(shelf.slotPid, ['handcream', 'lipbalm', null, null]);
  assert.equal(H.G.fillTasks.length, 0, '진열 예약도 없다');
  assert.equal(H.state.toasts.length, 2);
  assert.equal(H.state.toasts[0].cls, 'info');
  assert.match(H.state.toasts[0].html, /우클릭/);
  assert.equal(H.G.holding, null);
  // E 키(interact) 도 같은 fillShelf 를 타므로 회수 없음 — 소스 계약 확인
  assert.match(gameSrc, /if \(h\.kind === 'shelf'\) return fillShelf\(h\.shelf, h\.point\);/);
  assert.match(gameSrc, /if \(!G\.holding\) \{\s*\n\s*toast\('빈손입니다 — 상자를 든 채 <b>우클릭<\/b>하면 매대 상품을 박스로 회수합니다', 'info'\);\s*\n\s*return;/);
  assert.equal(gameSrc.includes('retrieveFromShelf('), false, '빈손 창고 반납 retrieveFromShelf 호출 제거');
});

test('F2. 박스 들고 우클릭(RMB) — 매대 상품 1개가 박스로 회수(같은 상품만) · 다른 상품·빈손·비매대는 거절', () => {
  // ① 같은 상품(립밤) 박스를 들고 혼합 매대를 우클릭 → 립밤 칸만 1개 회수, 박스 +1
  {
    const H = makeRetrieveHarness();
    const shelf = mkRetShelf(['handcream', 'lipbalm', null]);
    H.G.holding = { productId: 'lipbalm', units: 3 };
    H.env.pickInteractableAt = () => ({ kind: 'shelf', shelf, point: shelf.slots[2] });
    const hit = H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.equal(hit, true, '매대 우클릭 처리');
    assert.deepEqual(shelf.slotPid, ['handcream', null, null], '립밤 칸(1번)만 비었다 — 핸드크림 유지');
    assert.equal(shelf.items.length, 1);
    assert.equal(H.G.holding.productId, 'lipbalm');
    assert.equal(H.G.holding.units, 4, '박스 3 → 4개(되담기)');
    assert.equal(H.log.pops, 1, '회수 효과음');
    assert.equal(H.log.carry, 1, '든 상자 라벨 갱신');
    assert.equal(H.log.saves, 1);
    assert.match(H.log.toasts[0].m, /립밤<\/b> 1개를 박스로 회수/);
    assert.equal(H.log.errs, 0);
  }
  // ② 다른 상품 박스(핸드크림)로 립밤만 있는 매대 우클릭 → 거절(변화 0)
  {
    const H = makeRetrieveHarness();
    const shelf = mkRetShelf([null, 'lipbalm', null]);
    H.G.holding = { productId: 'handcream', units: 5 };
    H.env.pickInteractableAt = () => ({ kind: 'shelf', shelf, point: shelf.slots[1] });
    H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.deepEqual(shelf.slotPid, [null, 'lipbalm', null], '회수 0');
    assert.equal(H.G.holding.units, 5);
    assert.equal(H.log.errs, 1);
    assert.match(H.log.toasts[0].m, /같은 상품만/);
  }
  // ③ 빈손 우클릭 → 회수 없음 + 안내
  {
    const H = makeRetrieveHarness();
    const shelf = mkRetShelf(['handcream', null, null]);
    H.G.holding = null;
    H.env.pickInteractableAt = () => ({ kind: 'shelf', shelf, point: shelf.slots[0] });
    H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.deepEqual(shelf.slotPid, ['handcream', null, null], '변화 0');
    assert.equal(H.G.holding, null);
    assert.match(H.log.toasts[0].m, /우클릭/);
  }
  // ④ 빈 박스(productId 없음·units 0) 우클릭 → 조준한 칸의 상품을 담고 박스가 그 상품이 된다
  {
    const H = makeRetrieveHarness();
    const shelf = mkRetShelf(['handcream', 'sunessence', null]);
    H.G.holding = { productId: null, units: 0 };
    H.env.pickInteractableAt = () => ({ kind: 'shelf', shelf, point: { x: shelf.slots[1].x, z: 0 } });
    H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.deepEqual(shelf.slotPid, ['handcream', null, null]);
    assert.equal(H.G.holding.productId, 'sunessence');
    assert.equal(H.G.holding.units, 1);
  }
  // ⑤ 빈 매대 우클릭 → 회수할 상품 없음 안내
  {
    const H = makeRetrieveHarness();
    const shelf = mkRetShelf([null, null, null]);
    H.G.holding = { productId: 'lipbalm', units: 2 };
    H.env.pickInteractableAt = () => ({ kind: 'shelf', shelf, point: shelf.slots[0] });
    H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.equal(H.G.holding.units, 2);
    assert.equal(H.log.errs, 1);
    assert.match(H.log.toasts[0].m, /빈 진열 칸/);
  }
  // ⑥ 매대가 아닌 대상(상자 등) 우클릭 → 아무 일도 없음
  {
    const H = makeRetrieveHarness();
    H.G.holding = { productId: 'lipbalm', units: 2 };
    H.env.pickInteractableAt = () => ({ kind: 'box', box: {} });
    H.G.hover = null;
    const r = H.api.rightClickInteract({ clientX: 10, clientY: 10 });
    assert.equal(r, false);
    assert.equal(H.log.toasts.length, 0);
    assert.equal(H.G.holding.units, 2);
  }
  // ⑦ 곤돌라(plan) — 같은 상품 박스로 조준한 면 회수 · 다른 상품 박스면 거절
  {
    const H = makeRetrieveHarness();
    const stacks = [[], [], []];
    const g = {
      id: 'bo_grocer_gondola', active: true, isGondola: true, plan: ['milk', 'milk', 'eggs'], depth: 3, max: 3,
      slotPid: ['milk', 'milk', null], items: [], slots: [{ x: 0 }, { x: 1 }, { x: 2 }],
      colAt: (pt) => pt.col, colCount: (i) => stacks[i].length,
    };
    stacks[0].push('milk', 'milk', 'milk'); stacks[2].push('eggs');
    g.items.push({ userData: { pid: 'milk', slotIndex: 0, depth: 0 } }, { userData: { pid: 'eggs', slotIndex: 2, depth: 0 } });
    g.takeItem = (pid, col) => {
      if (col != null) { const i = stacks[col].indexOf(pid); if (i < 0) return null; stacks[col].splice(i, 1); }
      else { const i = stacks.findIndex((st) => st.includes(pid)); if (i < 0) return null; stacks[i].splice(stacks[i].indexOf(pid), 1); }
      return pid;
    };
    g.addItem = () => true;
    H.G.holding = { productId: 'milk', units: 4 };
    H.api.retrieveToHolding(g, { col: 0 });
    assert.equal(stacks[0].length, 2, '우유 면 3 → 2');
    assert.equal(H.G.holding.units, 5);
    H.G.holding = { productId: 'eggs', units: 4 };
    H.api.retrieveToHolding(g, { col: 0 });   // 우유 면에 달걀 박스
    assert.equal(stacks[0].length, 2, '다른 상품 박스는 회수 거절');
    assert.equal(H.G.holding.units, 4);
    assert.match(H.log.toasts[H.log.toasts.length - 1].m, /박스에는/);
  }
  // ⑧ 배선 — mousedown button === 2 → rightClickInteract · contextmenu preventDefault
  assert.match(gameSrc, /if \(e\.button === 2\) \{\s*\n\s*if \(G\.phase === 'play'\) rightClickInteract\(e\);\s*\n\s*return;\s*\n\s*\}/);
  assert.match(gameSrc, /canvas\.addEventListener\('contextmenu', \(e\) => \{ if \(G\.phase === 'play'\) e\.preventDefault\(\); \}\);/);
  assert.match(gameSrc, /if \(e\.button !== 0\) return;/);
});
