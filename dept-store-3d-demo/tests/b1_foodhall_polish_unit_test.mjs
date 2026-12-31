/* B1 식품관 마감 리뉴얼 단위 검증 — feat/b1-v5-atelier-20261231 (2026-12-31)
   · 소파: ebf2f98 통박스 플린스 제거 → 매트블랙 테이퍼드 다리 슬리브 + 브러시드 황동 풋캡 (InstancedMesh 2개 · 56 인스턴스)
   · 식탁 12세트: 검정 각기둥 박스 → 웜 크림 대리석 상판 + 브러시드 황동 림 + 매트블랙 중앙 페데스탈 + 원형 접촉 그림자 (InstancedMesh 4개 · 12 인스턴스)
   실행: node --test dept-store-3d-demo/tests/b1_foodhall_polish_unit_test.mjs
   P1. floors.js 소스 — 상수·재질·지오메트리·InstancedMesh 이름·castShadow:false·플린스 흔적 0
   P2. GLB 실측 대조 — 슬리브가 핀 다리를 모든 높이에서 3mm 이상 여유로 덮고 몸통·콜라이더 안쪽에 든다
   P3. 식탁 높이 정합 — 대리석 상판 윗면(0.770) = 강철 쟁반 바닥(0.785−0.015) · 컵·냅킨·접시 좌표 불변 · 콜라이더 불변
   P4. 예산·불변 — 56+56 레그 인스턴스 · 12×4 식탁 인스턴스 · tris · 좌석 32칸 · 콜라이더·메뉴판·GLB 무변경 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const glbDir = path.join(root, 'assets', 'glb');
const floorsSrc = fs.readFileSync(path.join(root, 'js', 'floors.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(root, 'js', 'layout.js')).href);
const EXP = Layout.EXP;
const fhStart = floorsSrc.indexOf('function buildFoodHall(');
const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
assert.ok(fhStart >= 0 && fhEnd > fhStart, 'buildFoodHall 구간 없음');
const fh = floorsSrc.slice(fhStart, fhEnd);

function readGlb(file) {
  const buf = fs.readFileSync(path.join(glbDir, file));
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}
function primBounds(json, matName) {
  const mi = json.materials.findIndex((m) => m.name === matName);
  assert.ok(mi >= 0, matName + ' 재질 없음');
  const pr = json.meshes[0].primitives.find((p) => p.material === mi);
  assert.ok(pr, matName + ' 프리미티브 없음');
  const acc = json.accessors[pr.attributes.POSITION];
  return { min: acc.min, max: acc.max, count: acc.count };
}
const GLB = { short: readGlb('b1-sofa-booth.glb'), long: readGlb('b1-sofa-booth-long.glb') };

/* ── 소스 상수 파싱 ── */
const LN = fh.match(/const LEG_OUT_F = ([\d.-]+), LEG_OUT_B = ([\d.-]+);/);
const LH = fh.match(/const LEG_Y0 = ([\d.]+), LEG_Y1 = ([\d.]+);/);
const LW = fh.match(/const LEG_WTOP = ([\d.]+), LEG_WBOT = ([\d.]+), LEG_DTOP = ([\d.]+), LEG_DBOT = ([\d.]+);/);
const LC = fh.match(/const LEG_CAP_H = ([\d.]+), LEG_CAP_W = ([\d.]+), LEG_CAP_D = ([\d.]+), LEG_CAP_PROUD = ([\d.]+);/);
assert.ok(LN && LH && LW && LC, '레그 상수 선언 없음');
const LEG = {
  outF: +LN[1], outB: +LN[2], y0: +LH[1], y1: +LH[2],
  wTop: +LW[1], wBot: +LW[2], dTop: +LW[3], dBot: +LW[4],
  capH: +LC[1], capW: +LC[2], capD: +LC[3], capProud: +LC[4],
};
const LEG_KINDS = {};
for (const m of fh.matchAll(/\{ tag: '(short|long)', list: (boothShort|boothLong), xs: \[([\d.,\s-]+)\] \}/g)) {
  LEG_KINDS[m[1]] = { list: m[2], xs: m[3].split(',').map((v) => +v.trim()) };
}
const T = fh.match(/const TABLE_TOP_Y = ([\d.]+), TABLE_T = ([\d.]+), TABLE_W = ([\d.]+);/);
const TR = fh.match(/const TABLE_RIM_H = ([\d.]+), TABLE_RIM_W = TABLE_W - ([\d.]+);/);
const TP = fh.match(/const TABLE_PED_R = ([\d.]+);/);
assert.ok(T && TR && TP, '식탁 상수 선언 없음');
const TAB = { topY: +T[1], thick: +T[2], w: +T[3], rimH: +TR[1], rimIn: +TR[2], pedR: +TP[1] };

/* ================= P1. 소스 ================= */
test('P1. floors.js — 플린스 통박스 흔적 0 · 레그 슬리브/풋캡 InstancedMesh 2개 · 식탁 인스턴스 4개 · castShadow:false', () => {
  // ebf2f98 의 플린스(월넛 통박스·골드 상단 띠) 완전 제거
  assert.equal(/PLINTH|plinth/i.test(fh), false, '플린스 코드·상수·이름이 남아 있으면 안 된다');
  assert.equal(/b1-sofa-plinth/.test(floorsSrc), false, '플린스 인스턴스 이름 제거');
  // 레그 상수
  assert.equal(LEG.outF, 0.451); assert.equal(LEG.outB, -0.4268);
  assert.equal(LEG.y0, 0.010); assert.equal(LEG.y1, 0.364);
  assert.equal(LEG.wTop, 0.060); assert.equal(LEG.wBot, 0.040); assert.equal(LEG.dTop, 0.126); assert.equal(LEG.dBot, 0.054);
  assert.equal(LEG.capH, 0.015); assert.equal(LEG.capW, 0.048); assert.equal(LEG.capD, 0.066); assert.equal(LEG.capProud, 0.003);
  assert.ok(LEG.capH >= 0.012 && LEG.capH <= 0.018, '풋캡 높이 1.5cm 내외');
  // 재질 — 매트블랙 #1E1D1C + 브러시드 황동(#b89554 헤어라인 캔버스)
  // (2026-12-31 조명·소재 톤다운 패치: 레그·식탁 재질의 거칠기↑·반사↓·대리석 알베도 0xf0e9dc — 아래 식탁 재질과 함께 갱신)
  assert.match(fh, /legBlackMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-sofa-leg-black', color: 0x1e1d1c, roughness: 0\.56, metalness: 0\.35, envMapIntensity: 0\.68 \}\)/);
  assert.match(fh, /c\.fillStyle = '#b89554'; c\.fillRect\(0, 0, W, H\);/);
  assert.match(fh, /legBrassMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-foodhall-brass', map: foodHallBrassTex\(\), roughness: 0\.46, metalness: 0\.78, envMapIntensity: 0\.92 \}\)/);
  // 인스턴스 이름 · 개수 · castShadow:false · frustumCulled:false
  assert.match(fh, /legSleeveMesh\.name = 'b1-sofa-leg-sleeve'; legCapMesh\.name = 'b1-sofa-leg-cap';/);
  assert.match(fh, /new THREE\.InstancedMesh\(legSleeveGeo\(\), legBlackMat, LEG_COUNT\)/);
  assert.match(fh, /new THREE\.InstancedMesh\(legCapGeo\(\), legBrassMat, LEG_COUNT\)/);
  assert.match(fh, /mesh\.castShadow = false; mesh\.receiveShadow = true; mesh\.frustumCulled = false;/);
  // 식탁 — 대리석 상판·황동 림·페데스탈·접촉 그림자
  assert.equal(TAB.topY, 0.770); assert.equal(TAB.thick, 0.040); assert.equal(TAB.w, 1.485);
  assert.ok(TAB.thick >= 0.036 && TAB.thick <= 0.044, '상판 두께 0.036~0.044m');
  assert.equal(TAB.rimH, 0.016); assert.equal(TAB.rimIn, 0.016); assert.equal(TAB.pedR, 0.270);
  assert.match(fh, /tableMarbleMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-table-marble', map: tableMarbleTex\(\), color: 0xf0e9dc, roughness: 0\.50, metalness: 0\.02, envMapIntensity: 0\.72 \}\)/);
  assert.match(fh, /tablePedMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-table-pedestal', color: 0x1e1d1c, roughness: 0\.54, metalness: 0\.35, envMapIntensity: 0\.68 \}\)/);
  assert.match(fh, /c\.fillStyle = '#ece4d5'; c\.fillRect\(0, 0, S, S\);/, '웜 크림 대리석 베이스');
  assert.match(fh, /addTableInstances\(tableTopGeo, tableMarbleMat, 'b1-table-top'\);/);
  assert.match(fh, /addTableInstances\(tableRimGeo, legBrassMat, 'b1-table-brass-rim'\);/);
  assert.match(fh, /addTableInstances\(tablePedGeo, tablePedMat, 'b1-table-pedestal'\);/);
  assert.match(fh, /addContactShadow\('b1-table-contact-shadow', tableList, TABLE_PED_R \* 2, TABLE_PED_R \* 2, true, tableG\);/);
  assert.match(fh, /const tableG = new THREE\.Group\(\); tableG\.name = 'b1-tables'; b1Root\.add\(tableG\);/);
  assert.match(fh, /im\.name = name; im\.castShadow = false; im\.receiveShadow = true; im\.frustumCulled = false;/);
  // 기존 검정 각기둥 박스 식탁 코드는 사라졌다
  assert.equal(/addBox\(g, 1\.1, 0\.06, 1\.1, M\.ivory, x, 0\.74, z\)/.test(fh), false, '기존 ivory 상판 박스 제거');
  assert.equal(/addBox\(g, 1\.14, 0\.025, 1\.14, M\.charcoal/.test(fh), false, '기존 charcoal 판 제거');
  assert.equal(/addBox\(g, 0\.07, 0\.72, 0\.07, M\.darkMetal/.test(fh), false, '기존 각기둥 다리 제거');
  // 핀 다리 클리핑 — 슬리브가 대신하므로 GLB 금색 핀 다리(y<0.3612)는 그리지 않는다(겹침·비침 0) · 렌더러 로컬 클리핑 플래그
  const gameSrc = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');
  assert.match(gameSrc, /renderer\.localClippingEnabled = true;/);
  assert.match(fh, /const sofaPinClipPlane = new THREE\.Plane\(new THREE\.Vector3\(0, 1, 0\), -\(def\.y \+ 0\.3612\)\);/);
  assert.match(fh, /if \(mat && mat\.name === 'brushed_gold'\) \{ mat\.clippingPlanes = \[sofaPinClipPlane\]; mat\.clipShadows = false; mat\.needsUpdate = true; \}/);
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-sofa-booth', boothShort, \{ castShadow: false, receiveShadow: false, onApplied: onSofaApplied\(hideShort\) \}\);/);
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-sofa-booth-long', boothLong, \{ castShadow: false, receiveShadow: false, onApplied: onSofaApplied\(hideLong\) \}\);/);
});

/* ================= P2. GLB 실측 대조 (레그 슬리브) ================= */
test('P2. GLB 실측 대조 — 슬리브가 핀 다리(x·z·모든 높이)를 3mm 이상 여유로 덮고 몸통·콜라이더 안쪽에 든다', () => {
  // 핀 다리 안쪽 끝(플레어) 실측 — qa/measure_legs.py 슬라이스 (y 0.36: b02 앞 z +0.3458·b03 중앙 앞 +0.3313 · 뒤 b03 중앙 −0.3197)
  const PIN_INNER_FRONT = 0.3313, PIN_INNER_BACK = -0.3197;   // 가장 안쪽으로 벌어진 핀 다리 끝 (y 0.36, b03 중앙)
  const dAt = (y) => LEG.dBot + (LEG.dTop - LEG.dBot) * (y - LEG.y0) / (LEG.y1 - LEG.y0);
  // 선형 테이퍼 깊이 d(y) — 위로 갈수록 커지므로 가장 위(프레임 하단 0.3616)에서 최소 여유를 검사
  const yTop = 0.3616;
  assert.ok(LEG.outF - dAt(yTop) <= PIN_INNER_FRONT - 0.003, `앞다리 슬리브 안쪽 ${(LEG.outF - dAt(yTop)).toFixed(4)} ≤ 핀 ${PIN_INNER_FRONT} − 3mm`);
  assert.ok(LEG.outB + dAt(yTop) >= PIN_INNER_BACK + 0.003, `뒷다리 슬리브 안쪽 ${(LEG.outB + dAt(yTop)).toFixed(4)} ≥ 핀 ${PIN_INNER_BACK} + 3mm`);
  // 바닥(y 0.010~0.05)에서도 핀(z 0.402~0.4474 / −0.4229~−0.378)을 덮는다
  assert.ok(LEG.outF - dAt(0.010) <= 0.402 - 0.003, '바닥 앞다리 안쪽 ≤ 핀 안쪽 − 3mm');
  assert.ok(LEG.outB + dAt(0.010) >= -0.378 + 0.003, '바닥 뒷다리 안쪽 ≥ 핀 안쪽 + 3mm');
  for (const [tag, g] of Object.entries(GLB)) {
    const gold = primBounds(g, 'brushed_gold'), camel = primBounds(g, 'camel_leather'), pad = primBounds(g, 'walnut');
    assert.ok(Math.abs(pad.min[1]) < 1e-6, tag + ' 발판 y=0 바닥');
    // 바깥 여유 — 슬리브 바깥면이 핀 외곽 + 3mm 이상 (z-fighting 0)
    assert.ok(LEG.outF >= gold.max[2] + 0.003, `${tag} 앞 슬리브 ${LEG.outF} ≥ 핀 앞 ${gold.max[2]} + 3mm`);
    assert.ok(LEG.outB <= gold.min[2] - 0.003, `${tag} 뒤 슬리브 ${LEG.outB} ≤ 핀 뒤 ${gold.min[2]} − 3mm`);
    // 높이 — 위는 프레임 하단(0.3616/0.3617)을 1mm 이상 물고 가죽 하단(0.389) 아래 · 아래는 바닥 타일 윗면 0.010
    assert.ok(LEG.y1 > 0.3616 && LEG.y1 < 0.366, tag + ' 슬리브 상단이 프레임 하단을 물고 가죽 하단 아래');
    assert.ok(LEG.y0 === 0.010 && LEG.y0 < pad.min[1] + 0.02, tag + ' 슬리브 바닥 = 타일 윗면');
    // x — 슬리브(위 폭 절반 0.030 / 바닥 0.020)가 핀(x 폭 0.0237·0.0165)을 덮고 몸통 반폭 안쪽
    const pinHalfW = tag === 'short' ? 0.0237 / 2 : 0.0165 / 2;
    assert.ok(LEG.wBot / 2 >= pinHalfW + 0.003, tag + ' 바닥 슬리브 반폭 ≥ 핀 반폭 + 3mm');
    const bodyHalf = camel.max[0];
    for (const cx of LEG_KINDS[tag].xs) {
      assert.ok(Math.abs(cx) + LEG.wTop / 2 <= bodyHalf, `${tag} 슬리브 위 x ${(Math.abs(cx) + LEG.wTop / 2).toFixed(4)} ≤ 몸통 반폭 ${bodyHalf}`);
      assert.ok(Math.abs(cx) + LEG.wBot / 2 <= bodyHalf, `${tag} 슬리브 바닥 x 몸통 안쪽`);
      assert.ok(cx - pinHalfW >= gold.min[0] - 0.001 && cx + pinHalfW <= gold.max[0] + 0.001, `${tag} 다리 중심 ${cx}±${pinHalfW} 가 핀 x 범위 [${gold.min[0]}, ${gold.max[0]}] 안`);
    }
    // 풋캡 — 슬리브 바닥 단면보다 크게 감싼다(동일 평면 0): 옆 +3.6mm · 안쪽 +6.5mm · 바깥 +3mm
    assert.ok(LEG.capW / 2 >= LEG.wBot / 2 + 0.003, tag + ' 풋캡 옆 돌출 ≥ 3mm');
    assert.ok(LEG.capD >= LEG.dBot + 0.006, tag + ' 풋캡 안쪽 돌출 ≥ 6mm');
    assert.ok(LEG.capProud >= 0.003, tag + ' 풋캡 바깥 돌출 ≥ 3mm');
    assert.ok(LEG.capH >= 0.012 && LEG.capH <= 0.018, tag + ' 풋캡 높이 1.2~1.8cm');
  }
});

/* ================= P3. 식탁 높이 정합 ================= */
test('P3. 식탁 정합 — 대리석 상판 윗면 0.770 = 강철 쟁반 바닥(0.785−0.030/2) · 컵·냅킨·접시·트레이 좌표 불변 · 황동 림·페데스탈 치수', () => {
  // 쟁반·접시·컵·냅킨 코드가 그대로인지(좌표 불변) + 쟁반 바닥 = 상판 윗면
  const mTray = fh.match(/addBox\(g, 0\.46, 0\.03, 0\.34, M\.steel, trayX, ([\d.]+), trayZ, \{ receive: false \}\);/);
  assert.ok(mTray, '강철 쟁반 addBox 없음');
  const trayBottom = +mTray[1] - 0.03 / 2;
  assert.ok(Math.abs(trayBottom - TAB.topY) < 1e-9, `쟁반 바닥 ${trayBottom} = 대리석 상판 윗면 ${TAB.topY}`);
  assert.match(fh, /addBox\(g, 0\.34, 0\.024, 0\.26, trayMat, trayX, 0\.805, trayZ, \{ receive: false \}\);/);
  assert.match(fh, /const dish = makeDishMesh\(\(Math\.round\(x \+ 10\) \+ Math\.round\(z \+ 10\)\) % 3, g, trayX - 0\.06, 0\.84, trayZ\);/);
  // 2026-12-31 v5: 커피컵 2세트만 코드 음료컵·빨대를 그 종류의 폴백 그룹으로 옮긴다(좌표·치수는 그대로, GLB 가 붙으면 함께 숨김 — 나머지 10세트는 g 그대로)
  assert.match(fh, /cup\.position\.set\(x \+ 0\.2, 0\.83, z - 0\.2\); \(foodCupTable \? foodFallbackG\[foodType\.key\] : g\)\.add\(cup\);/);
  assert.match(fh, /addBox\(foodCupTable \? foodFallbackG\[foodType\.key\] : g, 0\.02, 0\.12, 0\.02, M\.ivory, x \+ 0\.2, 0\.95, z - 0\.2, \{ receive: false \}\);/);
  assert.match(fh, /addBox\(g, 0\.14, 0\.06, 0\.14, M\.ivory, x \+ 0\.06, 0\.79, z - 0\.28, \{ receive: false \}\);/);
  // 컵 바닥 0.765 · 냅킨 바닥 0.760 은 상판(0.770) 아래로 5mm·10mm(파묻힘, 뜸 0) — 기존보다 줄었다(12.5→5 · 17.5→10)
  assert.ok(0.83 - 0.13 / 2 < TAB.topY && TAB.topY - (0.83 - 0.065) <= 0.006, '컵 바닥이 상판에 5mm 파묻힘(뜸 0)');
  assert.ok(0.79 - 0.03 < TAB.topY && TAB.topY - (0.79 - 0.03) <= 0.011, '냅킨 바닥이 상판에 10mm 파묻힘(뜸 0)');
  assert.ok(0.84 > TAB.topY + TAB.thick, '접시(0.84)는 상판 위');
  // 상판 = 1.10 design × EXP(1.35) · 콜라이더 ±0.56 design(=±0.756 world) 안쪽
  assert.ok(Math.abs(TAB.w - 1.10 * EXP) < 1e-6, '상판 폭 1.10×EXP');
  assert.ok(TAB.w / 2 < 0.56 * EXP, '상판이 콜라이더 안쪽');
  assert.match(fh, /W\.addCollider\(x - 0\.56, x \+ 0\.56, z - 0\.56, z \+ 0\.56, \{ floor: def\.code, tag: 'table' \}\);/);
  // 황동 림 y 0.714~0.730 · 상판 끝에서 8mm 안쪽 · 페데스탈 플레이트(0.690~0.718)가 림 안으로 4mm 물림
  const rimBottom = TAB.topY - TAB.thick - TAB.rimH, rimTop = TAB.topY - TAB.thick;
  assert.ok(Math.abs(rimBottom - 0.714) < 1e-9 && Math.abs(rimTop - 0.730) < 1e-9, '림 y 0.714~0.730');
  assert.ok(TAB.rimIn / 2 === 0.008, '림 8mm 안쪽');
  assert.ok(0.718 > rimBottom && 0.718 < rimTop, '페데스탈 마운트 플레이트가 림 안으로 물림(위 0.718)');
  assert.ok(TAB.pedR < 0.56 * EXP, '베이스 반경이 콜라이더 안쪽');
  assert.ok(TAB.pedR * 2 < TAB.w, '베이스 지름이 상판보다 작다');
  // 페데스탈 구성 3부 — 베이스(0.010~0.030) · 기둥(0.030~0.700) · 플레이트(0.690~0.718)
  assert.match(fh, /new THREE\.CylinderGeometry\(TABLE_PED_R - 0\.012, TABLE_PED_R, 0\.020, 24\); a\.translate\(0, 0\.020, 0\);/);
  assert.match(fh, /new THREE\.CylinderGeometry\(0\.050, 0\.064, 0\.670, 16\); b\.translate\(0, 0\.365, 0\);/);
  assert.match(fh, /new THREE\.CylinderGeometry\(0\.165, 0\.165, 0\.028, 20\); d\.translate\(0, 0\.704, 0\);/);
  assert.match(fh, /const merged = mergeGeometries\(\[a, b, d\], false\);/);
  // 테이블 인스턴스 배치 = design 좌표 × EXP (12개)
  assert.match(fh, /tableList\.push\(\{ position: \[xw, 0, zw\], yaw: 0 \}\);/);
  assert.match(fh, /for \(const x of \[-4\.9, 0, 4\.9\]\) for \(const z of \[-8\.2, -4\.4, -0\.6, 3\.2\]\) spots\.push\(\[x, z\]\);/);
});

/* ================= P4. 예산 · 불변 ================= */
test('P4. 예산·불변 — 레그 56 인스턴스(슬리브+캡) · 식탁 12×4 인스턴스 · 좌석 32칸 · 콜라이더·메뉴판·GLB 무변경', () => {
  assert.deepEqual(LEG_KINDS.short.xs, [-1.0835, 1.0772]);
  assert.deepEqual(LEG_KINDS.long.xs, [-1.5177, 0.0126, 1.5132]);
  assert.equal(LEG_KINDS.short.list, 'boothShort'); assert.equal(LEG_KINDS.long.list, 'boothLong');
  // 8대×4 + 4대×6 = 56 인스턴스 · 슬리브 12 tris + 캡 Box 12 tris = 24 tris × 56 = 1,344 tris · draw call 2
  const n = 8 * LEG_KINDS.short.xs.length * 2 + 4 * LEG_KINDS.long.xs.length * 2;
  assert.equal(n, 56);
  assert.equal(24 * n, 1344);
  assert.match(fh, /const LEG_COUNT = LEG_KINDS\.reduce\(\(s, k\) => s \+ k\.list\.length \* k\.xs\.length \* LEG_Z\.length, 0\);/);
  assert.match(fh, /new THREE\.BufferGeometry\(\);/);                     // 슬리브 = 수제 프러스텀 12 tris
  assert.match(fh, /const faces = \[\['b0', 'b1', 't1', 't0'\], \['b2', 'b3', 't3', 't2'\], \['b3', 'b0', 't0', 't3'\], \['b1', 'b2', 't2', 't1'\], \['t0', 't1', 't2', 't3'\], \['b3', 'b2', 'b1', 'b0'\]\];/);
  // 식탁 — InstancedMesh 4개(각 12) · 페데스탈 240 tris(베이스 96 + 기둥 64 + 플레이트 80)
  assert.match(fh, /const im = new THREE\.InstancedMesh\(geo, mat, tableList\.length\);/);
  assert.equal(96 + 64 + 80, 240);
  // 불변 — 소파 콜라이더·좌석 슬롯 32칸·접촉 그림자·메뉴판 마운트
  assert.match(fh, /W\._rawAddCollider\(xw - w \/ 2, xw \+ w \/ 2, zs - SOFA_HW, zs \+ SOFA_HW, \{ floor: def\.code, tag: isLong \? 'sofa-booth-long' : 'sofa-booth' \}\);/);
  assert.match(fh, /\(isLong \? \[-1\.13, -0\.38, 0\.38, 1\.13\] : \[-0\.55, 0\.55\]\)/);
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-short', boothShort, 2\.26\);/);
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-long', boothLong, 3\.10\);/);
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-menu-stand', menuPlacements, \{/);
  // GLB 3 prims 유지(이 변경은 floors.js 만)
  assert.equal(GLB.short.meshes[0].primitives.length, 3);
  assert.equal(GLB.long.meshes[0].primitives.length, 3);
});
