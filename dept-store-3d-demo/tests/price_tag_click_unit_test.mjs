/* MGD-PRICETAG-001 (2027-01-02) 단위·회귀 검증 — 매대 ESL 가격표 클릭 판매가 수정 + 태블릿 주문 탭 판매가 분리
   실행: node --test dept-store-3d-demo/tests/price_tag_click_unit_test.mjs

   A. 주문 탭: 판매가 입력칸(data-pinput/pminus/pplus) 제거 · 원가·현재 재고·수량 중심 · 판매가는 읽기 전용 분리 줄(.ord-price) + "가격표 클릭 수정" 안내
   B. 가격 검증(순수): 빈 값·비숫자·0 이하·음수·100원 미만·권장가 300% 초과 거부 · 100원 단위 반올림 · -10%/적정가/+10% 프리셋
   C. 매대 ESL(store.js): 상품별 공용 카드 텍스처 · addShelfEsl(kind 'pricetag') · makeShelfObj/일반 부스/곤돌라 24칸 히트박스 · 판매가 변경 시 refreshEslCards 즉시 다시 그리기
   D. 클릭·E 상호작용(game.js): pickInteractableAt 가격표 우선(빈손일 때만) · interact → openPriceTag · hover/hint 문구 · 호버 하이라이트
   E. 미니 팝업: 상품명·원가·시장가·현재 판매가·새 판매가 입력·-10%/적정가/+10%·저장/취소 · 기존 setPrice 단일 경로 재사용 · markSaveNow 저장 보존 · ESC/Enter/바깥 클릭 · 모바일 터치
   F. 디자인: 흰 표면 · 잉크 글자 · 샴페인 골드 단일 포인트 · word-break keep-all · 대문자 캡션/그라디언트 없음 · 반응형 */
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
const store = fs.readFileSync(path.join(root, 'js', 'store.js'), 'utf8');
const fn = (name) => {
  const m = game.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : '';
};
const sfn = (name) => {
  const m = store.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : '';
};
const ptModalBlock = (() => {
  const a = html.indexOf('<div id="priceTagModal"');
  const b = html.indexOf('</div>\n</div>', a);
  return a >= 0 ? html.slice(a, b + 12) : '';
})();
const ptCss = css.slice(css.indexOf('MGD-PRICETAG-001 — 매대 ESL 판매가 설정 미니 팝업'));
const orderView = fn('viewOrderBoard');

test('A1 주문 탭 — 판매가 입력칸 제거 · 원가·현재 재고·수량/주문 중심', () => {
  assert.equal(orderView.includes('data-pinput='), false, 'data-pinput 제거');
  assert.equal(orderView.includes('data-pminus='), false, 'data-pminus 제거');
  assert.equal(orderView.includes('data-pplus='), false, 'data-pplus 제거');
  assert.equal(orderView.includes('class="price-edit"'), false, '옛 price-edit 줄 제거');
  assert.ok(orderView.includes('class="ord-facts"'), '원가·재고 요약 줄');
  assert.ok(orderView.includes('<dt>원가</dt>') && orderView.includes('${fmt(p.cost)}'), '원가(개당) 실제 p.cost');
  assert.ok(orderView.includes('<dt>현재 재고</dt>') && orderView.includes('class="ord-stock'), '현재 재고 배지');
  assert.ok(orderView.includes('data-cartplus=') && orderView.includes('data-cartminus='), '수량 스테퍼 보존');
  assert.ok(orderView.includes('class="ord-price"') && orderView.includes('가격표 클릭 수정'), '판매가 읽기 전용 분리 줄 + 수정 안내');
  assert.ok(orderView.includes('${fmt(curP)}') && orderView.includes('${ratio}%'), '현재 판매가·권장가 비율 표시');
  assert.ok(orderView.includes('매장 매대의 ESL 가격표를 클릭해 바꿀 수 있고'), '하단 안내 문구');
  assert.equal(fn('bindTabBody').includes('data-pinput'), false, '옛 판매가 입력 바인딩 제거');
  assert.equal(game.includes('data-pminus'), false, 'data-pminus 바인딩 잔재 없음');
  assert.equal(game.includes('data-pplus'), false, 'data-pplus 바인딩 잔재 없음');
});

test('B1 가격 프리셋 — 권장가 기준 -10% / 적정가 / +10%, 100원 단위·최소 100원', () => {
  const src = ['priceTagPresets', 'priceTagMax', 'priceTagValidate', 'priceTagRatioText'].map(fn).join('\n');
  assert.ok(src.includes('function priceTagPresets') && src.includes('function priceTagValidate'), '검증 함수 추출');
  const env = { fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'), PRICE_TAG_MIN: 100, BY_ID: { tester: { id: 'tester', price: 2800, cost: 1500 } } };
  const api = new Function('env', `with (env) { ${src}\n return { priceTagPresets, priceTagMax, priceTagValidate, priceTagRatioText }; }`)(env);
  const pre = api.priceTagPresets(2800);
  assert.deepEqual(pre, { '-10': 2500, base: 2800, '+10': 3100 });
  assert.deepEqual(api.priceTagPresets(1200), { '-10': 1100, base: 1200, '+10': 1300 });
  assert.equal(api.priceTagPresets(100)['-10'], 100, '최소 100원 하한');
  assert.equal(api.priceTagMax(2800), 8400);
});

test('B2 판매가 검증 — 빈 값·비숫자·0 이하·음수·100원 미만·300% 초과 거부', () => {
  const src = ['priceTagPresets', 'priceTagMax', 'priceTagValidate', 'priceTagRatioText'].map(fn).join('\n');
  const env = { fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'), PRICE_TAG_MIN: 100, BY_ID: { tester: { id: 'tester', price: 2800, cost: 1500 } } };
  const api = new Function('env', `with (env) { ${src}\n return { priceTagValidate }; }`)(env);
  const bad = ['', '   ', 'abc', '0', '-100', '50', '99', '8401', '999999', 'NaN', 'Infinity'];
  for (const v of bad) {
    const r = api.priceTagValidate(v, 2800);
    assert.equal(r.ok, false, `"${v}" 거부`);
    assert.equal(r.value, null);
    assert.ok(r.msg.length > 0, '안내 문구');
  }
  assert.equal(api.priceTagValidate('2800', 2800).value, 2800);
  assert.equal(api.priceTagValidate('2850', 2800).value, 2900, '100원 단위 반올림');
  assert.equal(api.priceTagValidate('100', 2800).value, 100, '최소 100원 허용');
  assert.equal(api.priceTagValidate('8400', 2800).value, 8400, '권장가 300% 허용');
  assert.equal(api.priceTagValidate(2800, 2800).value, 2800, '숫자 입력 허용');
  assert.ok(api.priceTagValidate('0', 2800).msg.includes('0원보다 커야'));
  assert.ok(api.priceTagValidate('9000', 2800).msg.includes('300%'));
});

test('B3 비율 안내 — 적정가/높음/낮음 + 원가 대비 마진', () => {
  const src = ['priceTagPresets', 'priceTagMax', 'priceTagValidate', 'priceTagRatioText'].map(fn).join('\n');
  const env = { fmt: (n) => '₩' + Math.round(n).toLocaleString('ko-KR'), PRICE_TAG_MIN: 100, BY_ID: { tester: { id: 'tester', price: 2800, cost: 1500 } } };
  const api = new Function('env', `with (env) { ${src}\n return { priceTagRatioText }; }`)(env);
  assert.ok(api.priceTagRatioText('tester', 2800).includes('100%') && api.priceTagRatioText('tester', 2800).includes('적정가'));
  assert.ok(api.priceTagRatioText('tester', 3100).includes('높음'));
  assert.ok(api.priceTagRatioText('tester', 2500).includes('낮음'));
  assert.ok(api.priceTagRatioText('tester', 2800).includes('마진 46%'));
});

test('C1 store.js — ESL 카드·가격표 히트박스·상품 교체 동기화', () => {
  assert.ok(store.includes('export function setEslPriceLookup'), '가격 조회 주입');
  assert.ok(store.includes('export function refreshEslCards'), '즉시 다시 그리기 export');
  const eslPrice = sfn('eslPriceOf') || store.slice(store.indexOf('export function eslPriceOf'), store.indexOf('function eslRoundRect'));
  assert.ok(eslPrice.includes('_eslPriceLookup(pid)'), 'G.prices(priceOf) 단일 소스 사용');
  const add = sfn('addShelfEsl');
  assert.ok(add.includes("kind: 'pricetag'"), 'userData.kind pricetag');
  assert.ok(add.includes('W.interactables.push(hit)'), '레이캐스트 목록 등록');
  assert.ok(add.includes('hit.userData.esl = shelf.esl') && add.includes('shelf.esl ='), 'shelf.esl 연결');
  assert.ok(add.includes('eslCard(pid)'), '상품별 공용 카드');
  assert.ok(add.includes('addBox(group, w + 0.07, h + 0.045, 0.05, M_INVISIBLE(), x, y, z + 0.02'), '조준용 히트박스');
  assert.ok(sfn('syncShelfEsl').includes('eslCard(pid)'), '진열 상품 변경 시 카드 교체');
  assert.ok((store.match(/syncShelfEsl\(s\);/g) || []).length >= 6, 'makeShelfObj·일반 부스 addItem/takeItem/clearItems 6곳 이상');
  const refresh = store.slice(store.indexOf('export function refreshEslCards'), store.indexOf('/* 진열대 선반 앞면에 ESL 카드'));
  assert.ok(refresh.includes('drawEslCard(c, pid)') && refresh.includes('c.tex.needsUpdate = true'), '카드 텍스처 즉시 갱신');
  assert.ok(refresh.includes('r.redraw()'), '곤돌라 레일 즉시 갱신');
});

test('C2 ESL 카드 텍스트 — priceOf 반영(하드코딩 p.price 아님) · 원화 표기', () => {
  const d = sfn('drawEslCard');
  assert.ok(d.includes('eslPriceOf(pid)'), '카드 가격 = eslPriceOf');
  assert.ok(d.includes("'₩' + Math.round(price).toLocaleString('ko-KR')"), '현재 판매가 원화 표기');
  assert.ok(d.includes('p.short'), '상품명 표시');
  assert.ok(d.includes('ratio') && d.includes('%'), '권장가 대비 비율');
});

test('C3 진열대별 ESL 부착 — makeShelfObj(부티크 벽면·아일랜드) + 일반 부스 선반', () => {
  assert.ok(sfn('makeShelfObj').includes('if (o.esl) addShelfEsl(W, group, s, o.esl.x, o.esl.y, o.esl.z'), 'makeShelfObj 옵션 esl');
  assert.ok(store.includes('esl: (() => { const lp = BY_ID[lv.pid]; const garm = lp && lp.kind === \'garment\''), '부티크 벽면 ESL 위치(옷걸이 단 분기)');
  assert.ok(store.includes('esl: { x: islW / 2 - 0.22, y: 0.80, z: islZ + islD / 2 + 0.03'), '부티크 아일랜드 ESL');
  assert.ok(store.includes("const eslZ = cfg.kind === 'food' ? 0.545"), '일반 부스 음식/패션/리빙 ESL');
  assert.ok(store.includes('addShelfEsl(W, group, s, midX + span / 2 - 0.20, lv.y - 0.105, eslZ, 0.34, 0.128)'), '일반 부스 ESL 부착');
});

test('C4 B1 곤돌라 — 24칸 레일 다시 그리기(eslPriceOf) + 칸별 히트박스', () => {
  assert.ok(store.includes('const drawGondolaRail = () => {'), '동적 레일 그리기');
  assert.ok(store.includes("x.fillText('₩' + Math.round(eslPriceOf(pid)).toLocaleString('ko-KR'), cardX + 30, cardY + 84)"), '곤돌라 레일 가격 = eslPriceOf');
  assert.equal(store.includes("x.fillText('₩' + p.price.toLocaleString(), cardX + 30, cardY + 84)"), false, '옛 하드코딩 p.price 제거');
  assert.ok(store.includes('ESL_TAGS.rails.push({ pids: [...new Set(GD.plan)], redraw: () => { drawGondolaRail(); tex.needsUpdate = true; } })'), '레일 redraw 등록');
  assert.ok(store.includes("hit.userData = { kind: 'pricetag', shelf: s, pid: GD.plan[col], col, gondola: true };"), '곤돌라 칸별 pricetag');
  assert.ok(store.includes('for (let t = 0; t < GD.tiers; t++)') && store.includes('for (let f = 0; f < GD.faces; f++)'), '3단×8면=24칸 히트박스');
  assert.ok(store.includes('s.eslHits = hits;'), '곤돌라 ESL 히트 목록');
});

test('D1 game.js — activeInteractables/pickInteractableAt 가격표 우선(빈손일 때만)', () => {
  const ai = fn('activeInteractables');
  assert.ok(ai.includes("ud.kind === 'pricetag'"), 'pricetag 필터');
  assert.ok(ai.includes('!ud.shelf.active') && ai.includes('!ud.pid'), '비활성·빈 상품 제외');
  assert.ok(ai.includes('G.holding'), '상자를 든 동안 가격표 제외(진열 우선)');
  const pick = fn('pickInteractableAt');
  assert.ok(pick.includes("h.object.userData.kind === 'pricetag'"), '가격표 직접 겨냥');
  assert.ok(pick.indexOf("h.object.userData.kind === 'pricetag'") < pick.indexOf('const first = hits.find(inRange)'), '진열대 조준판보다 먼저');
  assert.ok(pick.includes('if (!G.holding)'), '빈손일 때만 가격표 우선');
  assert.ok(pick.includes("return { kind: 'pricetag', ud: udp"), 'pricetag 반환');
});

test('D2 game.js — interact() → openPriceTag · hover/hint · 호버 하이라이트', () => {
  const it = fn('interact');
  assert.ok(it.includes("if (h.kind === 'pricetag')") && it.includes('openPriceTag(tp'), 'E/클릭 → 가격 설정 팝업');
  const hover = fn('updateHoverUI');
  assert.ok(hover.includes("else if (h.kind === 'pricetag')") && hover.includes("action = '판매가 수정'"), 'hoverTag 문구');
  assert.ok(hover.includes('fmt(priceOf(tp.id))'), '현재 판매가 표시');
  const hint = fn('updateHintText');
  assert.ok(hint.includes("else if (h.kind === 'pricetag')") && hint.includes('매대 가격표에서 판매가를 바꿉니다'), '하단 힌트');
  assert.ok(game.includes('const onEsl = !!(G.hover && G.hover.kind === \'pricetag\' && G.hover.ud && G.hover.ud.esl === e);'), '호버 하이라이트');
  assert.ok(game.includes('e.hlMat.opacity += ((onEsl ? 0.55 : 0) - e.hlMat.opacity)'), '호버 금빛 테두리 점등');
});

test('E1 미니 팝업 HTML — 상품명·원가·시장가·현재 판매가·새 판매가·프리셋·저장/취소', () => {
  assert.ok(ptModalBlock.length > 0, '#priceTagModal 존재');
  for (const id of ['ptTitle', 'ptSub', 'ptCost', 'ptMarket', 'ptNow', 'ptInput', 'ptHint', 'ptErr', 'ptSave', 'ptCancel', 'ptClose']) {
    assert.match(ptModalBlock, new RegExp(`id="${id}"`), `${id} 존재`);
  }
  assert.ok(ptModalBlock.includes('data-ptpreset="-10"') && ptModalBlock.includes('data-ptpreset="base"') && ptModalBlock.includes('data-ptpreset="+10"'), '−10% / 적정가 / +10% 버튼');
  assert.ok(ptModalBlock.includes('>−10%<') && ptModalBlock.includes('>적정가<') && ptModalBlock.includes('>+10%<'), '프리셋 라벨');
  assert.ok(ptModalBlock.includes('>원가<') && ptModalBlock.includes('>시장가<') && ptModalBlock.includes('>현재 판매가<') && ptModalBlock.includes('새 판매가'), '라벨');
  assert.ok(ptModalBlock.includes('inputmode="numeric"') && ptModalBlock.includes('min="100"'), '모바일 숫자 키패드·최소 100원');
  assert.ok(ptModalBlock.includes('role="dialog"') && ptModalBlock.includes('aria-modal="true"') && ptModalBlock.includes('role="alert"'), '접근성');
});

test('E2 open/close — 기존 setPrice 재사용 · phase pricetag · 세이브 보존 · ESC/Enter', () => {
  const open = fn('openPriceTag');
  assert.ok(open.includes("G.phase = 'pricetag'") && open.includes('document.exitPointerLock()'), '팝업 중 플레이 입력 정지');
  assert.ok(open.includes("$('ptTitle').textContent = p.name") && open.includes("$('ptCost').textContent = fmt(p.cost)") && open.includes("$('ptMarket').textContent = fmt(p.price)"), '상품명·원가·시장가 채움');
  assert.ok(open.includes('inp.focus(); inp.select();'), '입력칸 자동 포커스');
  assert.ok(open.includes('updatePriceTagPreview()'), '비율 미리보기');
  const commit = fn('commitPriceTag');
  assert.ok(commit.includes('priceTagValidate('), '저장 전 검증');
  assert.ok(commit.includes('setPrice(pid, res.value)'), '기존 setPrice 100% 재사용');
  assert.ok(commit.includes('markSaveNow()'), '세이브 데이터 즉시 보존');
  assert.ok(commit.includes('closePriceTag()'), '저장 후 닫기');
  const close = fn('closePriceTag');
  assert.ok(close.includes("G.phase = 'play'") && close.includes("classList.add('hidden')") && close.includes('requestLock()'), '닫기·포인터락 복원');
  assert.ok(fn('setPrice').includes('refreshEslCards(pid)'), 'setPrice 가 ESL 즉시 갱신');
  assert.ok(game.includes('refreshEslCards();   // MGD-PRICETAG-001 — 불러온 판매가로 매대 ESL 텍스트 동기화'), 'applySave 후 ESL 동기화');
  assert.ok(game.includes('prices: { ...G.prices },'), '세이브에 prices 포함(기존)');
  // 전역 키입력 — 팝업 중 ESC 닫기, 나머지 키는 입력창에 전달, Tab 뺏기 방지
  const kd = game.slice(game.indexOf("window.addEventListener('keydown', (e) => {"), game.indexOf("window.addEventListener('keyup'"));
  assert.ok(kd.indexOf('if (priceTagState)') >= 0 && kd.indexOf('if (priceTagState)') < kd.indexOf("if (code === 'Tab'"), '팝업 중 Tab 뺏기 방지');
  assert.ok(kd.includes("if (code === 'Escape') { e.preventDefault(); closePriceTag(); }"), 'ESC 닫기');
  // 바인딩
  const bind = fn('bindPriceTagUI');
  assert.ok(bind.includes("$('ptSave')?.addEventListener('click', () => commitPriceTag())"), '저장 버튼');
  assert.ok(bind.includes("$('ptCancel')?.addEventListener('click', () => closePriceTag())"), '취소 버튼');
  assert.ok(bind.includes("e.target === modal") && bind.includes('closePriceTag()'), '바깥 클릭 닫기');
  assert.ok(bind.includes("applyPriceTagPreset(b.dataset.ptpreset)"), '프리셋 버튼');
  assert.ok(bind.includes("e.key === 'Enter'") && bind.includes('commitPriceTag()'), 'Enter 저장');
  assert.ok(game.includes('bindPriceTagUI();   // MGD-PRICETAG-001'), '초기화 호출');
  assert.ok(game.includes('#priceTagModal') && game.includes('UI_SEL'), 'UI 클릭 가드');
});

test('E3 프리셋 적용 — 입력칸에 -10%/적정가/+10% 값 반영', () => {
  const ap = fn('applyPriceTagPreset');
  assert.ok(ap.includes('priceTagPresets(p.price)') && ap.includes('pre[key]'), '프리셋 값 사용');
  assert.ok(ap.includes("inp.value = String(pre[key])") && ap.includes('updatePriceTagPreview()'), '입력칸 반영·미리보기');
  const prev = fn('updatePriceTagPreview');
  assert.ok(prev.includes("b.classList.toggle('on', res.ok && Number(res.value) === v)"), '선택 프리셋 강조');
});

test('F1 디자인 기준 — 흰 표면·잉크 글자·샴페인 골드 단일 포인트·keep-all·반응형', () => {
  assert.ok(ptCss.length > 300, 'pt CSS 블록');
  assert.ok(ptCss.includes('#priceTagModal.pt-modal') && ptCss.includes('position: absolute; inset: 0;'), '오버레이');
  assert.ok(ptCss.includes('background: #ffffff; color: #171a1f;'), '흰 표면·잉크 글자');
  assert.ok(ptCss.includes('color: #8a6a1f;'), '샴페인 골드 단일 포인트');
  assert.ok(ptCss.includes('word-break: keep-all;'), '단어 중간 줄바꿈 방지');
  assert.equal(/text-transform:\s*uppercase/.test(ptCss), false, '대문자 캡션 금지');
  assert.equal(/linear-gradient|radial-gradient/.test(ptCss.slice(0, ptCss.indexOf('#priceTagModal.hidden'))), false, '표면 그라디언트 금지');
  assert.ok(ptCss.includes('button:focus-visible, #priceTagModal input:focus-visible'), '키보드 포커스 링');
  assert.ok(ptCss.includes('@media (max-width: 420px)'), '모바일 반응형');
  assert.ok(ptCss.includes('prefers-reduced-motion: reduce'), '모션 감소 대응');
  assert.ok(/\.pt-btn[^}]*min-height: 44px/.test(ptCss), '터치 44px 버튼');
  assert.ok(/\.pt-presets button[^}]*min-height: 38px/.test(ptCss) && /\.pt-x[^}]*width: 34px; height: 34px/.test(ptCss), '터치 버튼 크기');
  // 주문 탭 CSS — 판매가 편집 입력 스타일 제거, 읽기 전용 분리 줄 스타일 추가
  assert.ok(css.includes('#tablet .ord-facts') && css.includes('#tablet .ord-price'), '주문 카드 분리 줄 CSS');
  assert.equal(css.includes('#tablet .ord-row .price-edit'), false, '옛 판매가 편집 CSS 제거');
});
