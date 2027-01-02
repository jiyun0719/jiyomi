/* Mega-Batch PR #15 단위 검증 — 1F 계산대·간판·갤러리아 매대·NPC 발 접지·B1 쟁반 (2026-12-31)
   실행: node --test dept-store-3d-demo/tests/mega_batch_pr15_unit_test.mjs
   A. B1 쟁반 내부 판 톤다운 — 흰 접시와 구분되는 웜 그레이/토프(#c9c2b8) · 흰 톤(0xf3efe6) 아님
   B. 1F 계산대·중앙 매대 다크월넛 리스킨 — 2027-01-02 PR #58 로 장식 매대 13종을 전부 제거해 리스킨(F1_WALNUT_KEYS·f1WalnutMat·onApplied) 폐기 확인
   C. bo_atelier 카운터 행잉 간판 뒷면 — 직원/사장님 쪽 빈 검정 판이던 보드에 뒷면 레터링 평면 추가(양면)
   D. 야외 NPC 발 접지 — outdoorY/surfaceY: 앞 광장 데크 0.16 · 중앙 보행로 0.16 · 인도 0.03 · 아스팔트 0.005 · 건물 안 0 유지 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);

/* ================= A. B1 쟁반 내부 판 ================= */
test('A1. B1 쟁반 내부 판 — 웜 그레이/토프 #c9c2b8 (흰 접시와 경계 또렷)', () => {
  const m = floorsSrc.match(/const trayMat = new THREE\.MeshStandardMaterial\(\{ color: (0x[0-9a-fA-F]+), roughness: ([\d.]+) \}\);/);
  assert.ok(m, 'trayMat 정의 추출 실패');
  assert.equal(m[1].toLowerCase(), '0xc9c2b8');
  assert.ok(Math.abs(Number(m[2]) - 0.6) < 1e-9, 'trayMat roughness 0.6');
  assert.ok(!/trayMat = new THREE\.MeshStandardMaterial\(\{ color: 0xf3efe6/.test(floorsSrc), '기존 흰 톤 제거');
  // 쟁반 내부 판은 그대로 쟁반 addBox 에 물려 있고, 실사 음식 4종 바닥(y 0.817)은 불변
  assert.match(floorsSrc, /addBox\(g, 0\.34, 0\.024, 0\.26, trayMat, trayX, 0\.805, trayZ, \{ receive: false \}\);/);
  assert.match(floorsSrc, /const FOOD_TOP_Y = 0\.817;/);
});

/* ================= B. 1F 다크월넛 리스킨 (2027-01-02 PR #58 — 장식 매대 13종 제거로 폐기) ================= */
const storeCode = storeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
test('B1. PR #58 — 1F 단계 장식 가구 13종 제거: 리스킨 키(F1_WALNUT_KEYS)·GLB 배치(FURN_GLB) 0 · glb.js 레지스트리는 유지', () => {
  assert.ok(!/F1_WALNUT_KEYS/.test(storeCode), 'F1_WALNUT_KEYS 제거');
  assert.ok(!/FURN_GLB/.test(storeCode), 'FURN_GLB 배치 매핑 제거');
  for (const k of ['f1-perfume-counter', 'f1-display-counter', 'f1-tester-stand', 'f1-glass-showcase', 'f1-consultation-desk', 'f1-leather-counter', 'f1-checkout-f']) {
    assert.ok(!storeCode.includes(k), k + ' store.js GLB 배치 잔존');
    assert.ok(glbSrc.includes(`'${k}':`), k + ' glb.js 레지스트리 유지(후속 룸 공사용)');
  }
});

test('B2. PR #58 — 매대 전용 다크월넛 재질(f1WalnutMat) 제거 · 공용 월넛 재질은 유지', () => {
  assert.ok(!/f1WalnutMat|f1_dark_walnut/.test(storeCode), 'f1WalnutMat 제거');
  assert.match(storeSrc, /M\.walnut = new THREE\.MeshStandardMaterial\(\{ map: walnut, color: 0x6f5136, roughness: 0\.55/);
});

test('B3. PR #58 — 장식 가구 콜라이더(f1stage-furn)·등장 애니메이션·GLB onApplied 리스킨 제거', () => {
  assert.ok(!/f1stage-furn/.test(storeCode), 'f1stage-furn 콜라이더 제거');
  assert.ok(!/F1_STAGE_FURNITURE/.test(storeCode), 'store.js 단계 가구 사용 0');
  assert.match(storeCode, /furniture: \[\],/);
});

/* ================= C. 부스 카운터 행잉 간판 뒷면 ================= */
test('C1. buildBoothCounters — 행잉 보드 뒷면(-z)에 브랜드 레터링 평면 추가(양면 간판)', () => {
  const i = storeSrc.indexOf('function buildBoothCounters(');
  const j = storeSrc.indexOf('\n/* ================= B1 식품관', i);
  assert.ok(i > 0 && j > i, 'buildBoothCounters 구간 없음');
  const seg = storeSrc.slice(i, j);
  // 앞면(손님 +z) 레터링 유지
  assert.match(seg, /const sgn = signPlane\(CW \* 0\.88, 0\.19, brand\.brandName, null, \{ tone: 'light', px: 512, glow: 0\.4 \}\);/);
  assert.match(seg, /sgn\.position\.set\(0, 2\.32, -0\.172\);/);
  // 뒷면 레터링 — 보드(z -0.225~-0.175) 뒤쪽 z -0.228 · y 회전 π(직원 쪽에서 정방향)
  assert.match(seg, /const sgnBack = signPlane\(CW \* 0\.88, 0\.19, brand\.brandName, null, \{ tone: 'light', px: 512, glow: 0\.4 \}\);/);
  assert.match(seg, /sgnBack\.position\.set\(0, 2\.32, -0\.228\);/);
  assert.match(seg, /sgnBack\.rotation\.y = Math\.PI;/);
  assert.match(seg, /g\.add\(sgnBack\);/);
  // 보드·기둥(브라운) 위치는 유지 — 빈 판 자체를 없애지 않고 양면화
  assert.match(seg, /addBox\(g, CW \* 1\.02, 0\.34, 0\.05, M\.walnut, 0, 2\.32, -0\.20, \{ receive: false \}\);/);
});

/* ================= D. 야외 광장 NPC 발 접지 ================= */
test('D1. outdoorY — 앞 광장 데크 0.16 · 중앙 보행로 0.16 · 인도 0.03 · 아스팔트 0.005 · 차도 0.002', () => {
  const { outdoorY } = Layout;
  assert.equal(outdoorY(0.6, 22.4), 0.16, '앞 광장 데크(손님 하차 보도)');
  assert.equal(outdoorY(-20, 24.5), 0.16, '데크 서쪽 끝');
  assert.equal(outdoorY(2.0, 30.0), 0.16, '중앙 보행로 (x ±9.3)');
  assert.equal(outdoorY(15.0, 30.0), 0.005, '주차장 아스팔트');
  assert.equal(outdoorY(20.0, 37.0), 0.03, '도로쪽 인도 (중앙 보행로 밖)');
  assert.equal(outdoorY(0.0, 45.0), 0.002, '차도');
  assert.equal(outdoorY(0.0, 52.0), 0.03, '건너편 인도');
  assert.equal(outdoorY(20.5, 22.4), 0, '지하주차장 램프 구멍은 데크 아님(기존 0)');
  assert.equal(outdoorY(0.0, 15.0), null, '건물 안(1F)은 null');
});

test('D2. surfaceY — 1F 바깥은 outdoorY(포장 윗면), 안·타층·램프는 기존 규칙 유지', () => {
  const { surfaceY } = Layout;
  assert.equal(surfaceY(0.6, 22.4, 0), 0.16, '광장 데크 위 손님 발높이');
  assert.equal(surfaceY(0.0, 30.0, 0), 0.16, '중앙 보행로');
  assert.equal(surfaceY(0, 51.9, 0), 0.03, '건너편 인도 행인');
  assert.equal(surfaceY(0.0, 10.0, 0), 0, '건물 안 1F');
  assert.equal(surfaceY(0.0, 10.0, 1), 4.0, '2F');
  assert.equal(surfaceY(0.0, 10.0, -1), -4.0, 'B1');
});

test('D3. game.js — 광장 행인 발높이도 outdoorY 단일 출처(+0.01 여유) · z<23.0 하드코딩 제거', () => {
  assert.match(gameSrc, /import \{[^}]*surfaceY, outdoorY, FLOORS/);
  assert.match(gameSrc, /\{ const oy = outdoorY\(w\.pos\.x, w\.pos\.z\); w\.y = \(oy === null \? 0 : oy\) \+ 0\.01; \}/);
  assert.ok(!/w\.y = w\.pos\.z < 23\.0 \? 0\.17 :/.test(gameSrc), 'z<23.0 하드코딩 제거');
});
