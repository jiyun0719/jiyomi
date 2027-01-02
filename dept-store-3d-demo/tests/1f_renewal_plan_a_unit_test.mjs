/* MGD-1F-RENEWAL-001 시안 A (클린 대칭 표준안) 단위 검증 — 2027-01-01
   실행: node --test dept-store-3d-demo/tests/1f_renewal_plan_a_unit_test.mjs
   A. 보존 — 계산대 7곳(C1~C7) 좌표·대기열 3칸 불변 (layout.boothModule) · 1F 단계 구조(16 가림막·13 가구 — MGD-1F-CLEANUP-001 장식 3개 제거 후) 불변
   B. 시즌 전시 — 겨울 트리 1F 중앙홀(-2.6, 0.4) → 앞 광장 데크로 이동
   C. 중앙 아트리움 — 천장형 골드 샹들리에(절차적·병합) · 기존 은빛 모빌 제거 · 메시/조명 생성 수 불변
   D. 바닥 유도선 — 무광 황동 · y 오프셋 0.027(z-fighting) · 중앙 홀/에스컬레이터 한정 · 1메시 병합
   E. 층별 안내도 키오스크 — 정문 쪽 로비 우측 (4.95, 14.90) · userData.kind='kiosk' · E/클릭 상호작용 연결
   F. DIORR 행잉 기둥 시야 간섭 정리 — bo_atelier만 보드·기둥·암 숨김 + POS 스탠드, 계산대 좌표 유지
   G. 우측 뒤 빈 검정 판 — bo_atelier 월넛 옆 파티션(메시·콜라이더) 완전 제거
   H. 톤 조화 — 샴페인·아이보리-골드 완충 재질(LUMIÈRE 부스·뷰티 카운터·중앙 매대 플린스)
   I. 휴게 라운지 — 아트리움 옆 밀착(LX 5.88 · 러그 서측 4.18) + 러그 공간 구분 + 시각·콜라이더 일치 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const storeSrc = read('store.js');
const gameSrc = read('game.js');
const seasonSrc = read('season.js');
const layoutSrc = read('layout.js');
const productsSrc = read('products.js');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const cnt = (s, re) => (s.match(re) || []).length;

/* ================= A. 보존 — 계산대 7곳(C1~C7) ================= */
test('A1. 1F 브랜드 계산대 7곳 — boothModule 좌표·대기열 3칸 불변 (C1~C7)', () => {
  const BO = [
    ['bo_lum', { id: 'bo_lum', brand: 'lumiere', kind: 'boutique', x: -8.60, z: 7.20, face: 'S', w: 5.6, d: 5.4, cs: -1 }, [-10.825, 11.01], [[-10.825, 12.51], [-10.825, 13.36], [-10.825, 14.21]]],
    ['bo_botan', { id: 'bo_botan', brand: 'botanic', kind: 'boutique', x: -14.65, z: -9.60, face: 'E', w: 5.6, d: 5.4, cs: 1 }, [-10.84, -11.825], [[-9.34, -11.825], [-8.49, -11.825], [-7.64, -11.825]]],
    ['bo_chic', { id: 'bo_chic', brand: 'chic', kind: 'boutique', x: -14.65, z: -16.20, face: 'E', w: 5.6, d: 5.4, cs: 1 }, [-10.84, -18.425], [[-9.34, -18.425], [-8.49, -18.425], [-7.64, -18.425]]],
    ['bo_atelier', { id: 'bo_atelier', brand: 'atelier', kind: 'boutique-lux', x: 7.97, z: 7.29, face: 'W', w: 5.6, d: 5.4, cs: 1 }, [4.16, 9.515], [[2.66, 9.515], [1.81, 9.515], [0.96, 9.515]]],
    ['bo_maisonH', { id: 'bo_maisonH', brand: 'maisonH', kind: 'boutique-lux', x: 2.70, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: -1 }, [0.475, -13.69], [[0.475, -12.19], [0.475, -11.34], [0.475, -10.49]]],
    ['bo_ode', { id: 'bo_ode', brand: 'ode', kind: 'boutique-lux', x: 10.80, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: -1 }, [8.575, -13.69], [[8.575, -12.19], [8.575, -11.34], [8.575, -10.49]]],
    ['bo_urban', { id: 'bo_urban', brand: 'urban', kind: 'boutique-lux', x: -5.40, z: -17.50, face: 'S', w: 5.6, d: 5.4, cs: 1 }, [-3.175, -13.69], [[-3.175, -12.19], [-3.175, -11.34], [-3.175, -10.49]]],
  ];
  for (const [id, cfg, counter, queue] of BO) {
    const m = Layout.boothModule(cfg);
    assert.ok(Math.abs(m.counter.x - counter[0]) < 0.006 && Math.abs(m.counter.z - counter[1]) < 0.006, id + ' 카운터 좌표 ' + JSON.stringify(m.counter));
    assert.equal(m.queue.length, 3, id + ' 대기열 3칸');
    m.queue.forEach((q, i) => {
      assert.ok(Math.abs(q.x - queue[i][0]) < 0.006 && Math.abs(q.z - queue[i][1]) < 0.006, `${id} 대기열 ${i} ${JSON.stringify(q)}`);
    });
  }
  // products.js 1F 부티크 7곳 그대로 · store.js 계산대 등록은 기존 1곳(W.registers.push)뿐 (신규 추가 0)
  const boutiques = productsSrc.match(/kind: 'boutique(?:-lux)?'/g) || [];
  assert.ok(boutiques.length >= 7, '1F 부티크 7곳 정의');
  for (const id of ['bo_lum', 'bo_botan', 'bo_chic', 'bo_atelier', 'bo_maisonH', 'bo_ode', 'bo_urban']) assert.ok(productsSrc.includes(`id: '${id}'`), id + ' 유지');
  assert.equal(cnt(storeSrc, /W\.registers\.push\(/g), 1, '계산대 등록은 기존 1곳만');
  // layout.js 1F 4단계 구조(13 경계 벽 — 2027-01-02 PR #43 가운데 복도 밀폐 s2-center + PR #43 2차 로비 동쪽 끝 봉쇄 s4-east-cap 추가: 두께 0.30m 직선 경계 벽 5+3+5 · 13 가구 · 4단계 비용) 불변
  assert.equal(Layout.F1_STAGE_BARRIERS.length, 13); assert.equal(Layout.F1_STAGE_FURNITURE.length, 13);
  assert.deepEqual(Layout.F1_STAGES.map((s) => s.cost), [0, 10000, 15000, 10000]);
});

/* ================= B. 시즌 전시 제외 ================= */
test('B1. 겨울 트리 — 1F 중앙홀(-2.6, 0.4) 제거 → 앞 광장 서쪽 데크(-14.5, 0.16, 23.8)로 이동', () => {
  const i = seasonSrc.indexOf('mkWinterTree() {');
  assert.ok(i > 0, 'mkWinterTree 없음');
  const seg = seasonSrc.slice(i, i + 700);
  assert.match(seg, /g\.position\.set\(-14\.5, 0\.16, 23\.8\);/);
  assert.ok(!/g\.position\.set\(-2\.6, 0, 0\.4\)/.test(seasonSrc), '중앙홀 시즌 전시 좌표 잔존');
  const { outdoorY } = Layout;
  assert.equal(outdoorY(-14.5, 23.8), 0.16, '광장 데크 높이 0.16 위');
});

/* ================= C. 중앙 아트리움 천장형 골드 샹들리에 ================= */
test('C1. buildAtriumChandelier — 아트리움 중심·5F 천장(18.78) 스템·3단 황동 링·mergeStaticGroup 병합', () => {
  const i = storeSrc.indexOf('function buildAtriumChandelier(');
  const j = storeSrc.indexOf('\nfunction buildStairs(', i);
  assert.ok(i > 0 && j > i, 'buildAtriumChandelier 구간 없음');
  const seg = storeSrc.slice(i, j);
  assert.match(seg, /const CEIL_Y = 18\.78, CROWN_Y = 7\.62;/);
  assert.match(seg, /new THREE\.Mesh\(new THREE\.TorusGeometry\(r, tube, 8, 48\), gold\)/);
  assert.match(seg, /new THREE\.Mesh\(new THREE\.CylinderGeometry\(0\.022, 0\.022, stemLen, 8\), goldDim\)/);
  assert.match(seg, /mergeStaticGroup\(g, \{ skip: new Set\(\[halo\]\) \}\);/);
  assert.match(seg, /name: 'f1-chandelier-gold'/, '골드 재질');
  // buildAtrium 에서 호출 + 기존 은빛 모빌 제거 (기존 glow 점광은 유지)
  const ai = storeSrc.indexOf('function buildAtrium(');
  const aj = storeSrc.indexOf('function buildAtriumChandelier(', ai);
  const at = storeSrc.slice(ai, aj);
  assert.match(at, /buildAtriumChandelier\(scene, W, M, A\);/);
  assert.match(at, /const glow = new THREE\.PointLight\(0xfff3dd, 12, 14, 2\);/);
  assert.ok(!/W\.atriumMobile = mob/.test(storeSrc), '은빛 모빌 제거');
  assert.ok(!/const silver = new THREE\.MeshStandardMaterial/.test(storeSrc), '은빛 모빌 재질 제거');
  // 씬 생성 수 — 163 + MGD-B1-RENEWAL-001 아치 게이트 보우(TorusGeometry) 1개 = 164
  //   → 152: MGD-ESCALATOR-TWIN-001(2027-01-01) A안 — 에스컬레이터 코드 메쉬 12개(installEscalator 6 · buildShaft 원통 유리 1 · buildB1Escalator 4 · mountEscalatorsGLB 1)를 지우고
  //      재질별 InstancedMesh 6개(buildEscalatorLux: frame·glass·gold·tread·led·landing)로 교체. (lighting_tone T7 · shadow_proxy S9 정합)
  assert.equal(cnt(storeSrc, /new THREE\.Mesh\(/g), 152, 'store.js Mesh 생성 수 152 (에스컬레이터 InstancedMesh 6콜 전환)');
  assert.equal(cnt(storeSrc, /new THREE\.PointLight\(/g), 12, 'store.js PointLight 생성 수 12 유지');
});

/* ================= D. 무광 황동 바닥 유도선 ================= */
test('D1. buildFloorGuides — 무광 황동·y 0.027·중앙 홀/에스컬레이터 한정·1메시 병합·콜라이더 0', () => {
  const i = storeSrc.indexOf('function buildFloorGuides(');
  const j = storeSrc.indexOf('function buildFloorKiosk(', i);
  assert.ok(i > 0 && j > i, 'buildFloorGuides 구간 없음');
  const seg = storeSrc.slice(i, j);
  assert.match(seg, /name: 'f1-matte-brass-guide', color: 0xb79a62, roughness: 0\.62, metalness: 0\.52, envMapIntensity: 0\.45/);
  assert.match(seg, /const strip = \(x1, x2, z1, z2, y = 0\.027\) =>/);
  assert.match(seg, /box4\(-5\.96, 4\.10, -12\.22, -2\.26, 0\.027\);/, '아트리움 둘레 프레임');
  assert.match(seg, /strip\(-2\.19, -2\.12, -2\.26, 13\.95\);/, '중앙 홀 축(서)');
  assert.match(seg, /strip\(0\.26, 0\.33, 14\.02, 16\.55\);/, '중앙 홀 축(동)');
  assert.match(seg, /for \(const \[a, b\] of \[\[-15\.42, -12\.58\], \[12\.58, 15\.42\]\]\)/, '에스컬레이터 좌·우 웰 주변만');
  assert.match(seg, /strip\(-15\.42, 15\.42, 13\.95, 14\.02\);/, '횡선 연결');
  assert.match(seg, /mergeStaticGroup\(g, \{ skip: new Set\(\) \}\);/);
  assert.ok(!/addCollider/.test(seg), '유도선은 콜라이더 없음');
  // strip() 기본 y 0.027 은 바닥(0) 위 — 평면 z-fighting 방지
  assert.match(seg, /const p = plane\(x2 - x1, z2 - z1, mat, \{ rx: -Math\.PI \/ 2, receive: true \}\);\n    p\.position\.set\(\(x1 \+ x2\) \/ 2, y, \(z1 \+ z2\) \/ 2\);/);
  // 호출 위치
  assert.match(storeSrc, /buildFloorGuides\(scene, W, M\);/);
});

/* ================= E. 층별 안내도 키오스크 ================= */
test('E1. buildFloorKiosk — (4.95, 14.90) 정문 쪽 로비 우측 · kind=kiosk · E/클릭 토스트 연결', () => {
  const i = storeSrc.indexOf('function buildFloorKiosk(');
  const j = storeSrc.indexOf('/* ================= 샹들리에 · CCTV 모델', i);
  assert.ok(i > 0 && j > i, 'buildFloorKiosk 구간 없음');
  const seg = storeSrc.slice(i, j);
  assert.match(seg, /const KX = 4\.95, KZ = 14\.90;/);
  assert.match(seg, /hit\.userData = \{ kind: 'kiosk' \};/);
  assert.match(seg, /W\.interactables\.push\(hit\);/);
  assert.match(seg, /W\.addCollider\(KX - 0\.46, KX \+ 0\.46, KZ - 0\.46, KZ \+ 0\.46, \{ floor: 0, tag: 'kiosk' \}\);/);
  assert.match(seg, /'FLOOR GUIDE'/);
  assert.match(storeSrc, /buildFloorKiosk\(scene, W, M\);/);
  // 중앙 통로(x -2.19~0.33 축) 밖 + 정문(x ±5.94) 안쪽 옆자리
  assert.ok(4.95 - 0.46 > 0.33, '중앙축 유도선 바깥');
  assert.ok(14.90 - 0.46 > 13.54, '단계 가림막(z 13.46~13.54) 북측 여유');
  // game.js — E/클릭 상호작용
  assert.match(gameSrc, /function openFloorGuide\(\)/);
  assert.match(gameSrc, /if \(h\.kind === 'kiosk'\) return openFloorGuide\(\);/);
  assert.match(gameSrc, /else if \(h\.kind === 'kiosk'\) \{ action = '층별 안내도';/);
  assert.match(gameSrc, /else if \(h\.kind === 'kiosk'\) hint = 'E 또는 클릭 — 층별 안내도 \(B2~5F 매장 안내\)';/);
  assert.match(gameSrc, /🏛 층별 안내 · 현재 \$\{cur\}/);
});

/* ================= F. DIORR 행잉 기둥 시야 간섭 정리 ================= */
test('F1. buildBoothCounters — bo_atelier 만 행잉 보드·기둥·암 숨김 + POS 황동 스탠드, 계산대 코드는 유지', () => {
  const i = storeSrc.indexOf('function buildBoothCounters(');
  const j = storeSrc.indexOf('\n/* ================= B1 식품관', i);
  const seg = storeSrc.slice(i, j);
  // MGD-1F-CLEANUP-001 — 모니터 0.22×0.28m 세로형 · 중심 1.20m · x 0.42(직원 얼굴 가림 0%). 행잉 암도 그 상단(1.36m)까지 내려온다.
  assert.match(seg, /const POS_X = 0\.42, POS_Y = 1\.20, POS_W = 0\.22, POS_H = 0\.28;/);
  assert.match(seg, /const posArm = addBox\(g, 0\.04, 0\.78, 0\.04, M\.darkMetal, POS_X, 1\.74, -0\.17\);/);
  assert.match(seg, /const posArm2 = addBox\(g, 0\.16, 0\.04, 0\.04, M\.darkMetal, POS_X - 0\.06, 2\.10, -0\.17, \{ receive: false \}\);/);
  assert.match(seg, /addBox\(g, POS_W \+ 0\.04, POS_H \+ 0\.04, 0\.03, M\.black, POS_X, POS_Y, -0\.14\);/);
  assert.match(seg, /const screen = plane\(POS_W, POS_H, pmat, \{ receive: false \}\);/);
  assert.match(seg, /screen\.position\.set\(POS_X, POS_Y, -0\.162\);/);
  assert.match(seg, /const screenBack = plane\(POS_W, POS_H, pmat, \{ receive: false \}\);/);
  assert.match(seg, /screenBack\.position\.set\(POS_X, POS_Y, -0\.118\);/);
  assert.match(seg, /pos: mkHit\(POS_W \+ 0\.06, POS_H \+ 0\.08, 0\.08, POS_X, POS_Y, -0\.14, 'pos'\)/);
  // 영수증·봉투도 새 모니터 자리(하단 1.04m)와 겹치지 않게 카운터 앞쪽으로 이동
  assert.match(seg, /addBox\(g, 0\.14, 0\.12, 0\.14, M\.ivory, POS_X, 0\.975, 0\.17, \{ receive: false \}\);/);
  assert.match(seg, /addBox\(g, 0\.16, 0\.24, 0\.03, M\.paper, -0\.40, 1\.04, 0\.15, \{ receive: false \}\);/);
  assert.match(seg, /const hangRods = \[\];\n    for \(const sx of \[-1, 1\]\) hangRods\.push\(addBox\(g, 0\.03, 1\.34, 0\.03, M\.brassDim/);
  assert.match(seg, /const hangBoard = addBox\(g, CW \* 1\.02, 0\.34, 0\.05, M\.walnut, 0, 2\.32, -0\.20, \{ receive: false \}\);/);
  assert.match(seg, /if \(b\.id === 'bo_atelier'\) \{\n      for \(const o of \[posArm, posArm2, hangBoard, hangTrimT, hangTrimB, sgn, sgnBack, \.\.\.hangRods\]\) o\.visible = false;/);
  assert.match(seg, /addBox\(g, 0\.05, 0\.14, 0\.05, M\.brassDim, POS_X, 0\.985, -0\.14, \{ receive: false \}\);/);
  assert.match(seg, /addBox\(g, 0\.16, 0\.04, 0\.16, M\.brassDim, POS_X, 0\.935, -0\.14, \{ receive: false \}\);/);
  // 행잉 간판·암은 bo_atelier 1곳만 숨김(다른 6곳 유지) · 계산대 정의·좌표 유지
  assert.equal(cnt(storeSrc, /for \(const b of W\.booths\) \{/g) >= 1, true);
  assert.match(seg, /const def = \{\n      id: 'c_' \+ b\.id,/, '계산대 정의·좌표 유지');
});

/* ================= F2. MGD-1F-CLEANUP-001 — 캐노피 숨김 · POS 세로 화면 ================= */
test('F2. buildBoutique — bo_lum·bo_atelier 지붕(캐노피)만 visible=false 숨김, 나머지 5곳은 유지', () => {
  const i = storeSrc.indexOf('function buildBoutique(');
  const j = storeSrc.indexOf('/* 부티크·부스 공용 진열대 객체', i);
  const seg = storeSrc.slice(i, j);
  assert.match(seg, /const hideCanopy = cfg\.id === 'bo_lum' \|\| cfg\.id === 'bo_atelier';/);
  assert.match(seg, /canopyParts\.push\(addBox\(group, w \+ 0\.16, 0\.14, d \+ 0\.16, lux \? M\.cream : M\.champagneLight, 0, yCanopy, 0, \{ cast: false, receive: true \}\)\);/);
  assert.match(seg, /if \(hideCanopy\) for \(const m of canopyParts\) m\.visible = false;/);
  // 캐노피 생성 호출 5곳(슬래브 · 딥그린 상판 · 황동 테두리 4개 루프 · 코브 2)이 모두 canopyParts 로 담겨 숨김 목록에 포함된다
  assert.equal(cnt(seg, /canopyParts\.push\(addBox\(/g), 5, '캐노피 생성 호출(슬래브·상판·테두리 루프·코브 2) = 5곳');
});
test('F3. POS 세로형 — posCanvas 352×448 · drawPOS 가 h>w 일 때 세로 배치로 분기', () => {
  const texSrc = read('textures.js');
  assert.match(texSrc, /const POS_PORTRAIT_W = 352, POS_PORTRAIT_H = 448;/);
  assert.match(texSrc, /if \(h > w\) return drawPOSPortrait\(ctx, w, h, info\);/);
  assert.match(texSrc, /function drawPOSPortrait\(ctx, w, h, info\) \{/);
  assert.match(gameSrc, /TEX\.drawPOS\(pos\.ctx, pos\.canvas\.width, pos\.canvas\.height, info\);/);
});

/* ================= G. 우측 뒤 빈 검정 판 제거 ================= */
test('G1. bo_atelier 옆 월넛 파티션(좌·우) 메시·콜라이더 완전 제거 — 다른 부티크는 유지', () => {
  const i = storeSrc.indexOf('function buildBoutique(');
  const j = storeSrc.indexOf('/* 부티크·부스 공용 진열대 객체', i);
  assert.ok(i > 0 && j > i, 'buildBoutique 구간 없음');
  const seg = storeSrc.slice(i, j);
  assert.equal(cnt(seg, /if \(cfg\.id === 'bo_atelier'\) continue;/g), 2, '파티션 루프 + 콜라이더 루프 각각 1개');
  assert.match(seg, /\/\/ ── 옆 파티션 \(부티크 경계\) \+ 상단 캐노피\n  for \(const sx of \[-1, 1\]\) \{\n    \/\/ MGD-1F-RENEWAL-001[^\n]*\n    if \(cfg\.id === 'bo_atelier'\) continue;/);
  assert.match(seg, /for \(const sx of \[-1, 1\]\) \{\n    if \(cfg\.id === 'bo_atelier'\) continue;[^\n]*\n    addRect\(sx \* \(w \/ 2 - 0\.10\), sx \* \(w \/ 2\), zB, zB \+ BQ\.sideZ, 'booth-side-' \+ cfg\.id\);/);
});

/* ================= H. 톤 조화 (샴페인·아이보리-골드) ================= */
test('H1. 샴페인 완충 재질 — LUMIÈRE(비럭셔리) 부티크·뷰티 카운터·중앙 매대 플린스에 적용', () => {
  assert.match(storeSrc, /M\.champagne = new THREE\.MeshStandardMaterial\(\{ color: 0xd9c29b, roughness: 0\.46, metalness: 0\.42, envMapIntensity: 0\.9 \}\);/);
  assert.match(storeSrc, /M\.champagneStone = new THREE\.MeshStandardMaterial\(\{ map: fluted, color: 0xe7d4b0,/);
  assert.match(storeSrc, /M\.champagneOak = new THREE\.MeshStandardMaterial\(\{ map: oak, color: 0xa9885c,/);
  const bi = storeSrc.indexOf('function buildBoutique(');
  const bj = storeSrc.indexOf('/* 부티크·부스 공용 진열대 객체', bi);
  const seg = storeSrc.slice(bi, bj);
  assert.match(seg, /lux \? M\.floor2 : M\.champagneMarble/);
  assert.match(seg, /lux \? M\.cream : M\.champagneLight/);
  assert.match(seg, /lux \? M\.walnut : M\.champagneStone/);
  assert.match(seg, /lux \? M\.wallPanel : M\.champagnePanel/);
  // 뷰티(스타터) 1F 카운터 몸통 — 샴페인 오크
  assert.match(storeSrc, /const beauty1F = b\.floorId === '1F' && b\.zone === 'starter';\n    const bodyMat = beauty1F \? M\.champagneOak : M\.walnut;\n    \/\/ 카운터 본체\n    addBox\(g, CW, 0\.86, CD, bodyMat, 0, 0\.43, 0\);/);
  // 중앙 매대(13종 · MGD-1F-CLEANUP-001 중복 장식 3개 제거 후) 플린스 — GLB 적용과 무관하게 유지되는 addBox
  assert.match(storeSrc, /addBox\(g, w \+ 0\.10, 0\.045, d \+ 0\.10, M\.champagne, 0, 0\.0225, 0, \{ receive: false, cast: false \}\);/);
  // f1WalnutMat 정의는 불변(기존 mega_batch B2 테스트 보존)
  assert.match(storeSrc, /name: 'f1_dark_walnut', map: TEX\.woodTex\('#3d281a', \[1\.4, 1\.4\], 33\), color: 0xffffff, roughness: 0\.72/);
});

/* ================= I. 휴게 라운지 ================= */
test('I1. buildFoodCourt — 아트리움 동측 밀착(LX 5.88 · 러그 서측 4.18) + 러그 3.4×3.6 + 시각·콜라이더 일치', () => {
  const i = storeSrc.indexOf('function buildFoodCourt(');
  const j = storeSrc.indexOf('function buildAtriumChandelier(', i) > 0 ? storeSrc.indexOf('function makeChandelierMesh(', i) : -1;
  const k = storeSrc.indexOf('/* ================= 1F 무광 황동 바닥 유도선', i);
  assert.ok(i > 0 && k > i, 'buildFoodCourt 구간 없음');
  const seg = storeSrc.slice(i, k);
  assert.match(seg, /const LX = 5\.88, LZ = -6\.90;/);
  assert.match(seg, /const rug = plane\(3\.4, 3\.6, M\.carpet, \{ rx: -Math\.PI \/ 2, receive: true \}\);/);
  assert.match(seg, /rug\.position\.y = 0\.02; g\.add\(rug\);/);
  assert.match(seg, /W\.addCollider\(LX - 1\.15, LX \+ 1\.15, LZ \+ sofaZ - 0\.51, LZ \+ sofaZ \+ 0\.45, \{ floor: 0, tag: 'bench' \}\);/);
  assert.match(seg, /W\.addCollider\(LX - 0\.48, LX \+ 0\.48, LZ \+ 0\.62 - 0\.48, LZ \+ 0\.62 \+ 0\.48, \{ floor: 0, tag: 'table' \}\);/);
  const LX = 5.88, LZ = -6.90, sofaZ = -0.76;
  const rug = [LX - 1.7, LX + 1.7, LZ - 1.8, LZ + 1.8];
  assert.ok(rug[0] > 4.10, '러그 서측(4.18)이 아트리움 유도선(4.10) 밖에 밀착');
  assert.ok(rug[0] > Layout.L.atrium.x2, '아트리움 경계(3.78) 밖');
  const inside = (r) => r[0] >= rug[0] && r[1] <= rug[1] && r[2] >= rug[2] && r[3] <= rug[3];
  assert.ok(inside([LX - 1.15, LX + 1.15, LZ + sofaZ - 0.51, LZ + sofaZ + 0.45]), '소파 콜라이더 러그 안');
  assert.ok(inside([LX - 0.48, LX + 0.48, LZ + 0.62 - 0.48, LZ + 0.62 + 0.48]), '테이블 콜라이더 러그 안');
  assert.ok(inside([LX + 1.18 - 0.36, LX + 1.18 + 0.36, LZ + 1.34 - 0.36, LZ + 1.34 + 0.36]), '화분 콜라이더 러그 안');
  assert.ok(inside([LX - 1.22 - 0.21, LX - 1.22 + 0.21, LZ + 1.34 - 0.31, LZ + 1.34 + 0.31]), 'LOUNGE 스탠드 콜라이더 러그 안');
  // content() 확장 배율을 더 이상 타지 않는다 (시각·콜라이더 불일치 원인 제거)
  assert.match(storeSrc, /\n  buildFoodCourt\(scene, W, M\);\n  content\(\(g\) => buildFloor2\(g, W, M\)\);/);
  assert.ok(!/content\(\(g\) => buildFoodCourt/.test(storeSrc));
  // 무게중심 통로 확인용 — 라운지는 아트리움 동쪽, 중앙축(x -2.19~0.33) 침범 없음
  assert.ok(rug[0] > 0.33);
});
