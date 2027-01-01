/* MGD-1F-CLEANUP-001 — 계산대 POS 세로형(352×448) 캔버스 배치 단위 검증 (2027-01-01)
   실행: node --test dept-store-3d-demo/tests/1f_cleanup_pos_portrait_unit_test.mjs
   A. posCanvas() 가 세로형 352×448(화면 0.22×0.28m 비율 0.786) 캔버스를 만든다
   B. drawPOS(ctx, 352, 448, info) 세로 배치 — 빈 대기·스캔 중·결제 대기·선물 포장·4종 이상·큰 금액 모두 예외 없이,
      모든 글자가 캔버스 안(0..352 × 0..448)에 들어간다
   C. 가로형 drawPOS(ctx, 512, 320, info) 기존 배치 유지 (가로 512×320 에서도 동작)
   D. store.js·game.js 배선 — posCanvas() 크기로 초기 드로잉, drawPOSLocal 이 캔버스 실크기로 그림 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const texSrc = fs.readFileSync(path.join(jsDir, 'textures.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');

/* textures.js 는 `import * as THREE from 'three'` 한 줄 외에는 모듈 평가 시 THREE·document 를 만지지 않는다.
   import 줄과 export 키워드만 떼어 내고 가짜 document 로 drawPOS·posCanvas 만 실행한다. */
const body = texSrc.replace(/^import[^\n]*\n/m, '').replace(/^export\s+/gm, '');
function makeCtx(W, H) {
  const texts = [];
  let fontPx = 16, align = 'left';
  const ctx = {
    canvas: { width: W, height: H },
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, textBaseline: 'alphabetic',
    get font() { return this._font; },
    set font(v) { this._font = v; const m = /(\d+(?:\.\d+)?)px/.exec(v); if (m) fontPx = Number(m[1]); },
    get textAlign() { return align; },
    set textAlign(v) { align = v; },
    measureText(s) {
      // 한글·기호는 대략 1em, 라틴·숫자는 0.56em 폭으로 어림한다(실제Pretendard 비슷)
      let w = 0;
      for (const ch of String(s)) w += /[\u3131-\uD79D\uAC00-\uD7A3\u00D7\u20A9\u2026·—]/.test(ch) ? fontPx * 1.0 : fontPx * 0.56;
      return { width: w, actualBoundingBoxAscent: fontPx * 0.72, actualBoundingBoxDescent: fontPx * 0.18 };
    },
    fillText(s, x, y) { texts.push({ s: String(s), x, y, w: this.measureText(s).width, align, font: this._font, px: fontPx }); },
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, arc() {}, ellipse() {}, fill() {}, stroke() {}, save() {}, restore() {}, translate() {}, rotate() {},
    setLineDash() {}, createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; },
    get _texts() { return texts; },
  };
  return ctx;
}
const fakeDocument = {
  createElement(tag) {
    const c = { tag, width: 0, height: 0, ctx: null, getContext() { if (!this.ctx) this.ctx = makeCtx(this.width, this.height); return this.ctx; } };
    return c;
  },
};
const THREE_STUB = { RepeatWrapping: 1, ClampToEdgeWrapping: 2, SRGBColorSpace: 3, NoColorSpace: 4, CanvasTexture: class {}, Texture: class {}, TextureLoader: class {} };
const mod = new Function('document', 'THREE', `${body}; return { drawPOS, posCanvas, POS_PORTRAIT_W, POS_PORTRAIT_H, POS_PAD };`)(fakeDocument, THREE_STUB);
const { drawPOS, posCanvas, POS_PORTRAIT_W, POS_PORTRAIT_H } = mod;

function checkBounds(texts, W, H, tag) {
  for (const t of texts) {
    if (!t.s.trim()) continue;
    let x1, x2;
    if (t.align === 'right') { x1 = t.x - t.w; x2 = t.x; }
    else if (t.align === 'center') { x1 = t.x - t.w / 2; x2 = t.x + t.w / 2; }
    else { x1 = t.x; x2 = t.x + t.w; }
    assert.ok(x1 >= -0.51 && x2 <= W + 0.51, `${tag} 가로 넘침 "${t.s}" [${x1.toFixed(1)}, ${x2.toFixed(1)}] > ${W}`);
    assert.ok(t.y >= 0 && t.y <= H, `${tag} 세로 넘침 "${t.s}" y=${t.y} > ${H}`);
  }
}

test('A1. posCanvas() — 세로형 352×448 (화면 0.22×0.28m 비율 0.7857)', () => {
  const pc = posCanvas();
  assert.equal(pc.canvas.width, 352); assert.equal(pc.canvas.height, 448);
  assert.equal(POS_PORTRAIT_W, 352); assert.equal(POS_PORTRAIT_H, 448);
  assert.ok(Math.abs(352 / 448 - 0.22 / 0.28) < 1e-4, '화면 비율 0.22:0.28 과 일치');
});

test('B1. 세로형 drawPOS — 빈 대기·스캔 중·결제 대기·선물 포장·외 N종·큰 금액 모두 캔버스 안에 그린다', () => {
  const cases = [
    { name: '빈 대기', info: { lines: [], total: 0, customer: false } },
    { name: '빈 손님', info: { lines: [], total: 0, customer: true, pending: 0 } },
    { name: '스캔 중 2종', info: { customer: true, pending: 1, lines: [{ name: '핸드크림', price: 12000, qty: 2 }, { name: '립밤', price: 8900, qty: 1 }], total: 32900, brandName: 'MY GRAND DEPARTMENT' } },
    { name: '결제 대기 + 선물 포장', info: { customer: true, pending: 0, wrap: true, lines: [{ name: '선글라스', price: 189000, qty: 1 }, { name: '카드 홀더', price: 96000, qty: 3 }], total: 477000, brandName: 'DIORR' } },
    { name: '4종 이상 + 최대 금액', info: { customer: true, pending: 0, lines: [{ name: '가방', price: 3900000, qty: 1 }, { name: '코트', price: 1290000, qty: 2 }, { name: '향수', price: 159000, qty: 5 }, { name: '장갑', price: 89000, qty: 1 }], total: 9999999, brandName: 'LUMIÈRE' } },
    { name: '긴 브랜드명', info: { customer: false, lines: [], total: 0, brandName: 'MY GRAND DEPARTMENT' } },
  ];
  for (const c of cases) {
    const ctx = makeCtx(352, 448);
    assert.doesNotThrow(() => drawPOS(ctx, 352, 448, c.info), c.name + ' 드로잉');
    const texts = ctx._texts;
    assert.ok(texts.length > 0, c.name + ' 글자 없음');
    checkBounds(texts, 352, 448, c.name);
    // 상단 헤더(딥그린 0..50) 아래 상태 배지, 하단 배너(380..428) 안 — 화면 밖 y 없음
    for (const t of texts) assert.ok(t.y >= 0 && t.y <= 428, c.name + ' y=' + t.y);
  }
});

test('B2. 세로형 — 상태 문구·금액·수량이 실제로 그려진다', () => {
  const ctx = makeCtx(352, 448);
  drawPOS(ctx, 352, 448, { customer: true, pending: 2, lines: [{ name: '핸드크림', price: 12000, qty: 2 }], total: 24000, brandName: 'DIORR' });
  const all = ctx._texts.map((t) => t.s).join('|');
  assert.match(all, /DIORR/); assert.match(all, /스캔 중 · 남은 2개/); assert.match(all, /핸드크림/); assert.match(all, /×2/); assert.match(all, /24,000/); assert.match(all, /클릭 · E 스캔/);
  const ctx2 = makeCtx(352, 448);
  drawPOS(ctx2, 352, 448, { customer: true, pending: 0, lines: [{ name: '선글라스', price: 189000, qty: 1 }], total: 189000, wrap: true, brandName: 'DIORR' });
  const all2 = ctx2._texts.map((t) => t.s).join('|');
  assert.match(all2, /결제 대기/); assert.match(all2, /결제 금액 · 선물 포장 ON/); assert.match(all2, /F2 현금 결제/);
  const ctx3 = makeCtx(352, 448);
  drawPOS(ctx3, 352, 448, { customer: false, lines: [], total: 0 });
  assert.match(ctx3._texts.map((t) => t.s).join('|'), /대기 중/);
});

test('C1. 가로형 drawPOS(ctx, 512, 320) 기존 배치 유지 — 금액·안내가 512×320 안에 들어간다', () => {
  const ctx = makeCtx(512, 320);
  drawPOS(ctx, 512, 320, { customer: true, pending: 0, lines: [{ name: '핸드크림', price: 12000, qty: 2 }], total: 24000, brandName: 'DIORR' });
  const texts = ctx._texts;
  assert.ok(texts.some((t) => /결제 금액/.test(t.s)), '가로형 합계 라벨');
  checkBounds(texts, 512, 320, '가로형');
});

test('D1. 배선 — store.js 는 posCanvas() 실크기로 초기 드로잉, game.js drawPOSLocal 도 캔버스 실크기로 그린다', () => {
  const si = storeSrc.indexOf('function buildBoothCounters(');
  const sj = storeSrc.indexOf('\n/* ================= B1 식품관', si);
  const seg = storeSrc.slice(si, sj);
  assert.match(seg, /TEX\.drawPOS\(pcanvas\.ctx, pcanvas\.canvas\.width, pcanvas\.canvas\.height, \{ lines: \[\], total: 0, customer: false \}\);/);
  assert.match(gameSrc, /TEX\.drawPOS\(pos\.ctx, pos\.canvas\.width, pos\.canvas\.height, info\);/);
  assert.ok(!/TEX\.drawPOS\([^)]*(512, 320)/.test(storeSrc + gameSrc), '가로 512×320 하드코딩 잔존 0');
});
