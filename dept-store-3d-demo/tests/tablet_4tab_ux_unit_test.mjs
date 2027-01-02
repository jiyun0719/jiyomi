/* MGD-TABLET-UX-001 (2027-01-02) 단위·회귀 검증 — 태블릿 4탭 리디자인(주문·확장·직원·현황)
   실행: node --test dept-store-3d-demo/tests/tablet_4tab_ux_unit_test.mjs

   A. 4탭 구조: index.html 의 #tabletTabs 는 정확히 4개(order/expand/staff/stats) · 기존 10탭 버튼 제거 · 기존 id 보존
   B. 기능 100% 보존: TAB_PRIMARY/TAB_SUBS 가 기존 12개 화면 id(order·unify·expand·brand·restroom·place·staff·stats·review·promo·decor·owner)를 모두 4탭 아래에 매핑
   C. 주문 탭: 카테고리 칩(data-obrand) · 수량 스테퍼(data-cartplus/minus) · 장바구니 합계/배송지 · 일괄 발주는 기존 orderBox(pid, silent, confirmed) 경로 · 가격 편집(data-pminus/pplus/pinput) 보존 · orderBrandAll 보존
   D. 확장 탭: 1F 격자(기본 타일 + 3행×5열=15칸) · 실제 해금 포인트 f1:2/f1:3/f1:4 를 실제 F1_STAGES 비용으로 연결(가격 하드코딩 0) · 층별 6타일(B2·2F·B1·3F·4F·5F) 이 실제 EXPANSIONS / hasExpansion / buyExpansion 경로 · 서측 하역장(파랑)·B1 창고 태그 · 상세 패널(data-exptile → #expDetail) · 평면도 보존
   E. 직원 탭: 부스 캐셔(data-booth/firebooth)·진열 직원(data-staff/firestaff)·보안요원(data-sechire/secfire) 핸들러 보존 + 요약 KPI
   F. 현황 탭: 재고 경고(stockAlerts)가 매출 KPI 보다 먼저 · 인기 품목(dayItemSales) · 결제·VIP·자동매출 3경로 기록 · 일간 리셋
   G. 디자인 기준: 화이트·잉크·샴페인 골드 단일 포인트 · word-break: keep-all · 상태 색(열림/확장 가능/창고/잠김/예정) · NEXT 맥동 + prefers-reduced-motion · 옛 킥커(대문자 캡션) 제거 · 모바일 미디어쿼리
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');
const econ = fs.readFileSync(path.join(root, 'js', 'economy.js'), 'utf8');

const tabletBlock = (() => {
  const a = html.indexOf('<div id="tablet"');
  const b = html.indexOf('<!-- ================= 시작 화면', a);
  return html.slice(a, b);
})();
const tabletTabsBlock = tabletBlock.slice(tabletBlock.indexOf('<nav id="tabletTabs"'), tabletBlock.indexOf('<div id="tabBody"'));
const tabletCss = css.slice(css.indexOf('MGD-TABLET-UX-001 — 태블릿 4탭 리디자인'));
const fn = (name) => {
  const m = game.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : '';
};

test('A1 4탭 구조 — #tabletTabs 버튼은 정확히 4개(order·expand·staff·stats)', () => {
  const tabs = [...tabletTabsBlock.matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['order', 'expand', 'staff', 'stats']);
  assert.equal((tabletTabsBlock.match(/role="tab"/g) || []).length, 4);
  for (const legacy of ['brand', 'owner', 'restroom', 'place', 'decor', 'review', 'promo']) {
    assert.equal(tabletTabsBlock.includes(`data-tab="${legacy}"`), false, `기존 탭 버튼 ${legacy} 가 4탭 바에 남아 있으면 안 된다`);
  }
});

test('A2 기존 태블릿 id 보존 — 닫기·자원·본문·상호변경·저장', () => {
  for (const id of ['tablet', 'closeTablet', 'tabletClose2', 'tabMoney', 'tabPt', 'tabPrestige', 'tabSecurity', 'tabletTabs', 'tabBody', 'nameInput', 'nameSave', 'tabSaveBtn', 'tabletTitle']) {
    assert.match(tabletBlock, new RegExp(`id="${id}"`), `${id} 보존`);
  }
  assert.ok(game.includes("$('tabMoney').textContent = fmt(G.money)"), 'updateHUD/renderTablet 의 tabMoney 갱신 유지');
});

test('A3 옛 AI 티 킥커(대문자 캡션) 제거 — MY GRAND DEPARTMENT · STORE TABLET 없음', () => {
  assert.equal(html.includes('MY GRAND DEPARTMENT · STORE TABLET'), false);
  assert.equal(tabletBlock.includes('p-kicker'), false);
});

test('B1 기존 12개 화면이 4탭 아래에 모두 매핑된다', () => {
  const map = fn('primaryOfTab');
  assert.ok(map.length > 0);
  assert.ok(game.includes("const TAB_PRIMARY = {"), 'TAB_PRIMARY');
  const expectPrimary = { order: 'order', unify: 'order', expand: 'expand', brand: 'expand', restroom: 'expand', place: 'expand', staff: 'staff', stats: 'stats', review: 'stats', promo: 'stats', decor: 'stats', owner: 'stats' };
  for (const [view, primary] of Object.entries(expectPrimary)) {
    assert.match(game, new RegExp(`\\b${view}: '${primary}'`), `${view} → ${primary}`);
  }
  const subOf = fn('subOfTab');
  assert.ok(subOf.includes("if (t === 'place' || t === 'restroom') return 'restroom'"));
  for (const sub of ['order', 'unify', 'expand', 'brand', 'restroom', 'stats', 'review', 'promo', 'decor', 'owner']) {
    assert.ok(game.includes(`id: '${sub}'`), `보조 탭 ${sub}`);
  }
  for (const viewFn of ['viewOrderBoard', 'viewShelfUnify', 'viewExpandBoard', 'viewBrands', 'viewRestrooms', 'viewPlace', 'viewStaff', 'viewSecurity', 'viewStats', 'viewReviews', 'viewPromo', 'viewDecor', 'viewOwner', 'viewPlan']) {
    assert.ok(game.includes(`function ${viewFn}(`), `${viewFn} 보존`);
  }
});

test('C1 주문 탭 — 카테고리 칩 · 수량 스테퍼 · 합계/배송지 · 가격 편집 보존', () => {
  const v = fn('viewOrderBoard'), bar = fn('viewOrderCartBar');
  assert.ok(v.includes('data-obrand='), '브랜드(카테고리) 칩');
  assert.ok(v.includes('data-cartplus=') && v.includes('data-cartminus=') && v.includes('class="ord-step"'), '수량 스테퍼 −/+');
  // MGD-PRICETAG-001: 판매가 입력칸은 주문 카드에서 분리됐다(읽기 전용 ord-price 줄) — 수정은 매대 ESL 클릭
  assert.ok(v.includes('class="ord-facts"') && v.includes('class="ord-price"'), '원가·재고·판매가 분리 줄');
  assert.equal(v.includes('data-pinput='), false, '주문 카드 판매가 입력 제거');
  assert.equal(v.includes('data-pminus='), false, '주문 카드 판매가 − 버튼 제거');
  assert.equal(v.includes('data-pplus='), false, '주문 카드 판매가 + 버튼 제거');
  assert.ok(v.includes('data-cartall='), '브랜드 전체 담기');
  assert.ok(v.includes('data-relief='), '긴급 운영 지원금 보존');
  assert.ok(bar.includes('배송지 · ${dest}') && bar.includes('합계') && bar.includes('data-cartbuy') && bar.includes('data-cartclear'), '장바구니 합계/배송지/발주/비우기');
  assert.ok(bar.includes('발주 12초 후 입고'), '예상 배송(12초) 안내');
  assert.match(tabletCss, /#tablet \.ord-list \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/, '주문 탭 3열 카드 그리드');
});

test('C1b 주문 탭 카드 — 썸네일 사진 제거(텍스트 전용) · CSS 잔재 없음', () => {
  const v = fn('viewOrderBoard');
  assert.equal(v.includes('<img'), false, '주문 카드에 <img> 없음');
  assert.equal(v.includes('ord-thumb'), false, 'ord-thumb 마크업 제거');
  assert.equal(v.includes('productThumb'), false, 'productThumb 호출 제거');
  assert.equal(tabletCss.includes('ord-thumb'), false, '.ord-thumb CSS 제거');
  assert.ok(v.includes('class="ord-stock'), '부스 창고 배지 보존');
  assert.ok(v.includes('class="ord-meta"') && v.includes('권장 ${fmt(p.price)}'), '규격·권장가 보존');
});

test('C2 장바구니 발주 — 기존 orderBox(pid, silent, confirmed) 경로 그대로 + 확인 1회', () => {
  const co = fn('orderCartCheckout');
  assert.ok(co.includes("confirmSaveBlocked('장바구니 발주')"), '저장 실패 확인 1회');
  assert.ok(co.includes('orderBox(pid, true, true)'), '상자마다 기존 orderBox 경로');
  assert.ok(co.includes('G.money < boxPriceOf(pid)'), '잔고 부족 가드');
  assert.ok(co.includes('boothForProduct(pid)'), '납품 부스 가드');
  assert.ok(game.includes("function orderBrandAll(bid) {"), 'orderBrandAll 보존(회귀 테스트 대상)');
  assert.ok(fn('orderCartChange').includes('Math.min(ORDER_CART_MAX'), '수량 상한');
});

test('C3 장바구니 배선 — data-cartplus/minus/all/clear/buy 핸들러 존재', () => {
  const bind = fn('bindTabBody') || game.slice(game.indexOf('function bindTabBody()'), game.indexOf('function viewPlan('));
  for (const attr of ['data-cartplus', 'data-cartminus', 'data-cartall', 'data-cartclear', 'data-cartbuy', 'data-subtab', 'data-exptile']) {
    assert.ok(bind.includes(attr), `${attr} 바인딩`);
  }
});

test('D1 확장 격자 — 기본 타일 1칸(세로 3행) + 3행×5열 15칸 + 층별 6타일', () => {
  const order = game.match(/const EXP_1F_ORDER = \[([\s\S]*?)\];/);
  assert.ok(order, 'EXP_1F_ORDER');
  const keys = [...order[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(keys.length, 15, '3행×5열 = 15칸');
  for (const k of ['f1:2', 'f1:3', 'f1:4', 'wh:dock', 'fac:esc', 'fac:ele', 'fac:atrium', 'fac:entrance', 'fac:rest1']) assert.ok(keys.includes(k), `타일 ${k}`);
  assert.equal(keys.filter((k) => k.startsWith('plan:')).length, 6, '예정 칸 6개');
  assert.ok(game.includes("expTileBtn('f1:1', 'exp-base')"), '기본 타일');
  assert.match(css, /#tablet \.exp-1f \{[^}]*grid-template-columns: 1\.2fr repeat\(5, minmax\(0, 1fr\)\)[^}]*grid-template-rows: repeat\(3, 78px\)/, '1+5열 × 3행 격자');
  assert.match(css, /#tablet \.exp-1f \.exp-base \{[^}]*grid-row: 1 \/ span 3;[^}]*grid-column: 1;/, '기본 타일 세로 3행 스팬');
  const floors = game.match(/const EXP_FLOORS = \[([\s\S]*?)\];/);
  const fids = [...floors[1].matchAll(/id: '([a-z0-9]+)'/g)].map((m) => m[1]);
  assert.deepEqual(fids, ['b2', 'floor2', 'b1', 'floor3', 'floor4', 'floor5'], '층별 확장 6타일(가격 오름차순)');
  assert.ok(game.includes('B1 창고'), 'B1 창고 태그');
  assert.ok(game.includes('서측 하역장'), '서측 하역장 타일');
});

test('D2 확장 타일 가격 — 하드코딩 없이 실제 F1_STAGES·EXPANSIONS 비용을 읽는다', () => {
  const t = fn('expTileInfo'), f = fn('expFloorInfo');
  assert.ok(t.includes('d.cost'), '1F 단계 가격 = F1_STAGES cost');
  assert.ok(t.includes('EXPANSIONS[eid]'), '시설 가격 = EXPANSIONS');
  assert.ok(f.includes('EXPANSIONS[def.expId]'), '층 가격 = EXPANSIONS');
  assert.ok(t.includes('hasExpansion(eid)'), '시설 상태 = hasExpansion');
  assert.ok(f.includes('hasExpansion(def.expId)'), '층 상태 = hasExpansion');
  for (const fake of ['2,500', '2_500', '2500', '3,000']) assert.equal(t.includes(fake) || f.includes(fake), false, `임의 가격 ${fake} 하드코딩 금지`);
  assert.ok(game.includes('function expF1LadderHTML()'), '1F 단계별 가격표');
  assert.ok(fn('expF1LadderHTML').includes('deltaText(diff)'), '단계별 가격 차이(+Δ) 표시');
});

test('D3 확장 구매 경로 — 기존 buyExpansion 하나로 연결 · 타일 클릭 → #expDetail 상세 갱신', () => {
  const bd = fn('bindExpandDetail'), sel = fn('selectExpTile'), inner = fn('expandDetailInner');
  assert.ok(bd.includes('buyExpansion(b.dataset.exp)'), '확장하기 = buyExpansion');
  assert.ok(bd.includes('data-restopen') && bd.includes('buyRestroomOpen'), '화장실 개방 경로');
  assert.ok(bd.includes('data-gotofloor') && bd.includes('gotoFloor'), '층 이동 경로');
  assert.ok(bd.includes('data-expsel') && bd.includes('selectExpTile'), '선행 구역 보기');
  assert.ok(sel.includes("body.querySelector('#expDetail')"), '상세 패널 부분 갱신');
  assert.ok(inner.includes('data-exp="${info.expId}"') && inner.includes('확장하기'), '확장하기 버튼');
  assert.ok(inner.includes('.ed-letter') === false);
  assert.ok(inner.includes('data-exp="${nextPark}"'), '주차면 확장(parking2/parking3) 보존');
  assert.ok(fn('viewExpandBoard').includes("viewPlan('expand')"), '2D 평면도 보존');
  assert.ok(fn('renderTablet').includes("if (sub === 'expand' || sub === 'brand') drawPlan(sub);"), '도면 그리기 보존');
});

test('D4 단독 바인딩 — #expDetail 버튼은 bindTabBody 와 중복 바인딩하지 않는다', () => {
  assert.ok(game.includes("if (b.closest('#expDetail')) return; b.addEventListener('click', () => { buyExpansion(b.dataset.exp); renderTablet(); });"));
  assert.ok(game.includes("bindExpandDetail(document.getElementById('expDetail'));"));
  assert.equal((game.match(/e\.stopPropagation\(\); buyExpansion\(b\.dataset\.exp\)/g) || []).length, 1, 'buyExpansion 바인딩은 bindExpandDetail 한 곳만');
});

test('E1 직원 탭 — 요약 KPI + 핸들러(data-booth/firebooth/staff/firestaff) 보존', () => {
  const s = fn('viewStaff'), sec = fn('viewSecurity');
  assert.ok(s.includes('st-sum') && s.includes('st-kpi'), '요약 KPI 4칸');
  assert.ok(s.includes('data-booth="${r.def.boothId}:${sp.grade}"') && s.includes('data-firebooth='), '부스 캐셔');
  assert.ok(s.includes('data-staff="${role}:${sp.grade}"') && s.includes('data-firestaff='), '진열 직원');
  assert.ok(s.includes('boothStaffCost(') && s.includes('STAFF_SPEC'), '실제 비용/스펙');
  assert.ok(sec.includes('data-sechire="1"') && sec.includes('data-sechire="2"') && sec.includes('data-secfire="1"'), '보안요원 고용/승급/해고');
  assert.ok(fn('renderTablet').includes("else if (sub === 'staff') html += viewStaff() + viewSecurity();"));
});

test('F1 현황 탭 — 재고 경고가 최상단, 인기 품목·브랜드 매출·오늘 매출 KPI', () => {
  const v = fn('viewStats');
  const iAlert = v.indexOf('stat-alert'), iKpi = v.indexOf('stat-kpis'), iRank = v.indexOf('인기 품목');
  assert.ok(iAlert >= 0 && iKpi > iAlert && iRank > iKpi, '재고 경고 → 오늘 매출 → 인기 품목 순서');
  assert.ok(v.includes('alerts.slice(0, 5)'), '재고 경고 최대 5개');
  assert.ok(v.includes('품절') && v.includes('부족'), '품절/부족 구분');
  assert.ok(v.includes('dayItemSales') && v.includes('daySales') && v.includes('brandSales'), '실제 통계 필드');
  const sa = fn('stockAlerts');
  assert.ok(sa.includes('s.everStocked && n === 0') && sa.includes("sev: 'out'"), '품절 = everStocked && 0');
  assert.ok(sa.includes("a.sev === 'out' ? -1 : 1"), '품절이 부족보다 먼저');
  assert.ok(game.includes("else if (sub === 'stats') html += viewStats();"));
});

test('F2 인기 품목 기록 — 결제·VIP·자동매출 3경로에서 dayItemSales 누적 + 일간 리셋', () => {
  assert.equal((game.match(/G\.stats\.dayItemSales\[[a-zA-Z.]+\] = \(G\.stats\.dayItemSales\[[a-zA-Z.]+\] \|\| 0\) \+ 1;/g) || []).length, 3, '3경로 누적');
  assert.ok(game.includes('for (const b of _paySold) if (b && b.productId) G.stats.dayItemSales[b.productId]'));
  assert.ok(game.includes('for (const w of got) G.stats.dayItemSales[w.pid]'));
  assert.ok(game.includes('G.stats.dayItemSales[got] = (G.stats.dayItemSales[got] || 0) + 1;'));
  assert.ok(econ.includes('st.dayItemSales = {};'), 'resetDailyStats 초기화');
  assert.ok(game.includes('dayItemSales: {} },'), 'G.stats 기본 템플릿');
});

test('G1 디자인 기준 — 화이트 표면 · 잉크 텍스트 · 샴페인 골드 단일 포인트 · keep-all', () => {
  assert.match(tabletCss, /#tablet\.tp \{[^}]*--tp-bg: #ffffff;[^}]*--tp-ink: #171a1f;/, '화이트/잉크 토큰');
  assert.match(tabletCss, /#tablet\.tp \{[^}]*word-break: keep-all;/, '단어 중간 줄바꿈 방지');
  assert.ok(tabletCss.includes('--tp-gold: #8a6a1f;'), '샴페인 골드');
  assert.equal(/#tablet[^{]*\{[^}]*(linear-gradient|radial-gradient)/.test(tabletCss), false, '표면 그라디언트 금지');
  assert.equal(/text-transform:\s*uppercase/.test(tabletCss), false, '대문자 캡션 금지');
  assert.ok(tabletCss.includes('prefers-reduced-motion: reduce'), '모션 감소 대응');
  assert.ok(tabletCss.includes('@media (max-width: 900px)'), '모바일 반응형');
  assert.ok(tabletCss.includes('min-width: 640px') && tabletCss.includes('overflow-x: auto'), '좁은 화면 격자 가로 스크롤');
});

test('G2 확장 타일 상태 색 — 열림(그린)·확장 가능(골드+맥동)·창고(블루)·잠김(슬레이트)·예정', () => {
  for (const sel of ['.exp-tile.st-open', '.exp-tile.st-next', '.exp-tile.st-wh', '.exp-tile.st-lock', '.exp-tile.st-plan']) {
    assert.ok(tabletCss.includes(sel), `${sel} 상태 스타일`);
  }
  assert.ok(tabletCss.includes('@keyframes tpNext'), 'NEXT 맥동');
  assert.match(tabletCss, /\.st-next \{[^}]*animation: tpNext/, 'NEXT 타일에만 맥동');
  assert.ok(tabletCss.includes('.lg-open') && tabletCss.includes('.lg-next') && tabletCss.includes('.lg-wh') && tabletCss.includes('.lg-lock'), '범례 4색');
  const hasOpen = fn('expTileInfo');
  assert.ok(hasOpen.includes("state: open ? 'open' : next ? 'next' : 'lock'"), '1F 단계 상태 계산');
  assert.ok(hasOpen.includes("ok ? 'next' : 'lock'"), '선행 조건 미충족 = 잠김');
});

test('G3 탭 바 — 굵은 3px 활성 밑줄 · 4탭 알림 배지(장바구니/확장 가능/재고 경고)', () => {
  assert.match(tabletCss, /#tablet \.tp-tab\.active \{[^}]*border-bottom-color: var\(--tp-ink\)/, '활성 탭 굵은 밑줄');
  assert.match(tabletCss, /#tablet \.tp-tab \{[^}]*border-bottom: 3px solid transparent/, '3px 탭 밑줄');
  assert.ok(fn('updateTabBadges').includes("set('order', cart ? String(cart) : '', '')"));
  assert.ok(fn('updateTabBadges').includes("set('expand', String(expNextCount() || ''), 'next')"));
  assert.ok(fn('updateTabBadges').includes("set('stats', String(stockAlerts().length || ''), 'warn')"));
});

test('G4 스크롤 보존 — 같은 화면 재렌더 시 스크롤 유지, 화면 전환 시 맨 위', () => {
  assert.ok(fn('renderTablet').includes("const keepScroll = viewKey === _tabViewKey ? body.scrollTop : 0;"));
  assert.ok(fn('renderTablet').includes('body.scrollTop = keepScroll;'));
  assert.ok(fn('renderTablet').includes('_tabViewKey = viewKey;'));
});
