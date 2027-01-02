/* 조명·소재 톤다운 패치 단위 검증 — feat/lighting-tone-calm-20261231 (2026-12-31)
   · 노출·블룸(js/game.js): exposure 0.58 → 0.51 · bloom(0.18, 0.55, 0.94) → (0.11, 0.50, 1.15)
   · B1 재질(js/floors.js): 호닝드 대리석 상판·브러시드 황동·소파 카멜 가죽(런타임 roughness 0.80 · env 0.78)·메뉴판 GLB
   · 1F/2F 표면(js/store.js): M.floor·M.marble·M.marblePlain·M.brass·M.steel·M.gold·M.lightPanel·M.lightStrip·M.cove
   · 층 조명(js/floors.js): B1 점광 62 → 50 · 그 외 52 → 46 · 반구광·환경광 필 소폭 상향
   · 구조 불변: 지오메트리·InstancedMesh·조명 생성자 수 · GLB 파일(무수정) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const glbDir = path.join(root, 'assets', 'glb');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const fhStart = floorsSrc.indexOf('function buildFoodHall(');
const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
assert.ok(fhStart >= 0 && fhEnd > fhStart, 'buildFoodHall 구간 없음');
const fh = floorsSrc.slice(fhStart, fhEnd);

function readGlb(file) {
  const buf = fs.readFileSync(path.join(glbDir, file));
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

test('T1. game.js — 노출 0.51(−12%) · 블룸 strength 0.11 / radius 0.50 / threshold 1.15 (UnrealBloomPass 1개 유지)', () => {
  assert.match(gameSrc, /renderer\.toneMappingExposure = 0\.51;/);
  assert.equal(/toneMappingExposure = 0\.58;/.test(gameSrc), false, '옛 노출 0.58 잔존');
  assert.match(gameSrc, /new UnrealBloomPass\(new THREE\.Vector2\(Math\.round\(window\.innerWidth \* BLOOM_RES\), Math\.round\(window\.innerHeight \* BLOOM_RES\)\), 0\.11, 0\.50, 1\.15\)/);
  assert.equal((gameSrc.match(/new UnrealBloomPass\(/g) || []).length, 1, 'UnrealBloomPass 는 1개');
  assert.equal((gameSrc.match(/composer\.addPass\(/g) || []).length, 2, '패스 수 불변(RenderPass + bloom)');
  // 캐릭터 미리보기 스테이지 노출(1.18)은 별개 — 무변경
  assert.match(gameSrc, /r\.toneMappingExposure = 1\.18;/);
});

test('T2. floors.js — 층 조명 균형: B1 점광 50 · 그 외 46(시네마 115 유지) · 반구광 B1 2.3/그 외 2.7 · 환경광 B1 1.9/그 외 2.15', () => {
  assert.match(floorsSrc, /const amb = new THREE\.HemisphereLight\(cine \? 0xd6c8c2 : 0xfff2e0, cine \? 0x8f8a86 : 0x8a8078, cine \? 3\.6 : b1 \? 2\.3 : 2\.7\);/);
  assert.match(floorsSrc, /const amb2 = new THREE\.AmbientLight\(b1 \? 0xfff0dc : 0xfff4e8, cine \? 3\.2 : b1 \? 1\.9 : 2\.15\);/);
  assert.match(floorsSrc, /const l = new THREE\.PointLight\(b1 \? 0xffdfb5 : cine \? 0xffcf9a : 0xffeed6, b1 \? 50 : cine \? 115 : 46, b1 \? 20 : 36, 2\);/);
  // 옛 수치 잔존 0
  assert.equal(/b1 \? 62 :/.test(floorsSrc), false);
  assert.equal(/cine \? 3\.6 : b1 \? 2\.1 : 2\.5/.test(floorsSrc), false);
  // B1 점광 스팟 좌표·개수(6) 불변 — 조명 개체 추가·삭제 0
  assert.match(floorsSrc, /const b1Spots = \[\[-8\.0, 16\.0\], \[2\.2, 16\.0\], \[12\.6, -15\.6\], \[-7\.0, -16\.8\], \[0\.0, 9\.6\], \[11\.5, 2\.0\]\];/);
});

test('T3. floors.js — B1 식탁·다리 재질: 대리석 호닝드(roughness 0.50 · color 0xf0e9dc · env 0.72) · 황동 0.46/env 0.92 · 페데스탈 0.54 · 슬리브 0.56', () => {
  assert.match(fh, /tableMarbleMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-table-marble', map: tableMarbleTex\(\), color: 0xf0e9dc, roughness: 0\.50, metalness: 0\.02, envMapIntensity: 0\.72 \}\);/);
  assert.match(fh, /legBrassMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-foodhall-brass', map: foodHallBrassTex\(\), roughness: 0\.46, metalness: 0\.78, envMapIntensity: 0\.92 \}\);/);
  assert.match(fh, /tablePedMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-table-pedestal', color: 0x1e1d1c, roughness: 0\.54, metalness: 0\.35, envMapIntensity: 0\.68 \}\);/);
  assert.match(fh, /legBlackMat = new THREE\.MeshStandardMaterial\(\{ name: 'b1-sofa-leg-black', color: 0x1e1d1c, roughness: 0\.56, metalness: 0\.35, envMapIntensity: 0\.68 \}\);/);
  const m = fh.match(/tableMarbleMat = new THREE\.MeshStandardMaterial\(\{[^}]*roughness: ([\d.]+)/);
  assert.ok(m && +m[1] >= 0.42 && +m[1] <= 0.56, '대리석 상판 roughness 0.42~0.56(호닝드 범위)');
  // 대리석 텍스처 베이스·상판/림/페데스탈 인스턴스 이름 불변
  assert.match(fh, /c\.fillStyle = '#ece4d5'; c\.fillRect\(0, 0, S, S\);/);
  assert.match(fh, /addTableInstances\(tableTopGeo, tableMarbleMat, 'b1-table-top'\);/);
  assert.match(fh, /addTableInstances\(tableRimGeo, legBrassMat, 'b1-table-brass-rim'\);/);
});

test('T4. floors.js — 소파 GLB 런타임 재질(SOFA_TONE): camel_leather roughness 0.80 · env 0.78 (실효 0.59~0.80) · walnut 0.62/0.85 · brushed_gold 0.40/0.88', () => {
  const t = floorsSrc.match(/const SOFA_TONE = \{ leatherRough: ([.\d]+), leatherEnv: ([.\d]+), walnutRough: ([.\d]+), walnutEnv: ([.\d]+), goldRough: ([.\d]+), goldEnv: ([.\d]+) \};/);
  assert.ok(t, 'SOFA_TONE 선언 없음');
  const [, lr, le, wr, we, gr, ge] = t.map(Number);
  assert.ok(lr >= 0.68 && lr <= 0.80, '가죽 roughness 0.68~0.80');
  assert.ok(le < 1.0 && le >= 0.70, '가죽 envMapIntensity 소폭 하향');
  assert.ok(wr > 0.58 && we < 1.0, '월넛 거칠기↑·반사↓');
  assert.ok(gr > 0.32 && ge < 1.0, '브러시드 골드 거칠기↑·반사↓');
  // onSofaApplied 가 세 재질에 값을 적용하고, 핀 다리 클리핑 줄은 그대로 유지
  assert.match(floorsSrc, /if \(mat && mat\.name === 'camel_leather'\) \{ mat\.roughness = SOFA_TONE\.leatherRough; mat\.envMapIntensity = SOFA_TONE\.leatherEnv; \}/);
  assert.match(floorsSrc, /else if \(mat && mat\.name === 'walnut'\) \{ mat\.roughness = SOFA_TONE\.walnutRough; mat\.envMapIntensity = SOFA_TONE\.walnutEnv; \}/);
  assert.match(floorsSrc, /else if \(mat && mat\.name === 'brushed_gold'\) \{ mat\.roughness = SOFA_TONE\.goldRough; mat\.envMapIntensity = SOFA_TONE\.goldEnv; \}/);
  assert.match(floorsSrc, /if \(mat && mat\.name === 'brushed_gold'\) \{ mat\.clippingPlanes = \[sofaPinClipPlane\]; mat\.clipShadows = false; mat\.needsUpdate = true; \}/);
  // GLB 파일은 무수정 — 가죽 roughnessFactor 0.56(× roughnessMap 0.74~1.0 = 실효 0.41~0.56) 유지
  for (const f of ['b1-sofa-booth.glb', 'b1-sofa-booth-long.glb']) {
    const g = readGlb(f);
    const m = g.materials.find((x) => x.name === 'camel_leather');
    assert.ok(m, f + ' camel_leather 없음');
    assert.equal(m.pbrMetallicRoughness.roughnessFactor, 0.56, f + ' GLB 원본 roughnessFactor 유지');
    const bcf = m.pbrMetallicRoughness.baseColorFactor || [1, 1, 1, 1];
    assert.ok(bcf.every((v) => v === 1), f + ' baseColorFactor 유지(색은 텍스처)');
  }
});

test('T5. floors.js — 메뉴판 GLB(b1-menu-stand) 도 같은 결: marble 0.48/env 0.75 · brass_plain 0.44/env 0.90 · walnut 0.62/env 0.85 (숨김 처리는 그대로)', () => {
  const blk = floorsSrc.slice(floorsSrc.indexOf("mountGLBInstanced(boothG, 'b1-menu-stand'"), floorsSrc.indexOf("mountGLBInstanced(boothG, 'b1-menu-stand'") + 700);
  assert.match(blk, /for \(const o of menuFallback\) o\.visible = false;/);
  assert.match(blk, /if \(m\.name === 'marble'\) \{ m\.roughness = 0\.48; m\.envMapIntensity = 0\.75; \}/);
  assert.match(blk, /else if \(m\.name === 'brass_plain'\) \{ m\.roughness = 0\.44; m\.envMapIntensity = 0\.90; \}/);
  assert.match(blk, /else if \(m\.name === 'walnut'\) \{ m\.roughness = 0\.62; m\.envMapIntensity = 0\.85; \}/);
});

test('T6. store.js — 1F/2F 표면 재질: 바닥 clearcoat 0.48/0.16 · 대리석 0.40/0.35 · 황동 0.36/env 1.12 · 발광 패널·코브 소폭 하향', () => {
  assert.match(storeSrc, /clearcoat: 0\.48, clearcoatRoughness: 0\.16, envMapIntensity: 1\.0,/);
  assert.match(storeSrc, /M\.brass = new THREE\.MeshStandardMaterial\(\{ map: brass, color: 0xf3dcae, roughness: 0\.36, metalness: 0\.95, envMapIntensity: 1\.12 \}\);/);
  assert.match(storeSrc, /M\.steel = new THREE\.MeshStandardMaterial\(\{ map: steel, roughness: 0\.38, metalness: 0\.9, envMapIntensity: 1\.0 \}\);/);
  assert.match(storeSrc, /M\.marble = new THREE\.MeshPhysicalMaterial\(\{ map: fluted, color: 0xf7f1e5, roughness: 0\.40, metalness: 0\.02, clearcoat: 0\.35, clearcoatRoughness: 0\.2, envMapIntensity: 0\.9 \}\);/);
  assert.match(storeSrc, /M\.marblePlain = new THREE\.MeshPhysicalMaterial\(\{ map: fm\.map, color: 0xf8f3e9, roughness: 0\.38, metalness: 0\.02, clearcoat: 0\.38, clearcoatRoughness: 0\.18, envMapIntensity: 0\.95 \}\);/);
  assert.match(storeSrc, /M\.gold = new THREE\.MeshStandardMaterial\(\{ color: 0xd9b45e, roughness: 0\.32, metalness: 0\.95, envMapIntensity: 1\.15 \}\);/);
  assert.match(storeSrc, /M\.lightPanel = new THREE\.MeshStandardMaterial\(\{ color: 0xfffaf0, emissive: 0xfff0d8, emissiveIntensity: 1\.4, roughness: 0\.4 \}\);/);
  assert.match(storeSrc, /M\.lightStrip = new THREE\.MeshStandardMaterial\(\{ color: 0xfff8ea, emissive: 0xffe2b8, emissiveIntensity: 1\.75, roughness: 0\.5 \}\);/);
  assert.match(storeSrc, /M\.cove = new THREE\.MeshStandardMaterial\(\{ color: 0xfff6e6, emissive: 0xffdcae, emissiveIntensity: 1\.55, roughness: 0\.5 \}\);/);
  assert.match(storeSrc, /M\.coveCool = new THREE\.MeshStandardMaterial\(\{ color: 0xf2f7ff, emissive: 0xdfeaff, emissiveIntensity: 1\.05, roughness: 0\.5 \}\);/);
  // 옛 유광 수치 잔존 0
  assert.equal(/clearcoat: 0\.7, clearcoatRoughness: 0\.10, envMapIntensity: 1\.15/.test(storeSrc), false);
  assert.equal(/roughness: 0\.24, metalness: 0\.02, clearcoat: 0\.6, clearcoatRoughness: 0\.12/.test(storeSrc), false);
});

test('T7. 구조 불변(±0) — 지오메트리·InstancedMesh·조명 개체 생성 수 동일(추가·삭제 0) · GLB 스타일 텍스처 추가 0', () => {
  const cnt = (s, re) => (s.match(re) || []).length;
  // B1 직접 채우기(2026-12-31)로 늘어난 개체는 아래 +값만큼이다(그 외 구조 유지):
  //   · store.js Mesh 157→163 (+6: 곤돌라 유리 스트립·LED 통합 1·가격표 레일 1·조준 타겟 1·외과 하이라이트 1·칸 하이라이트 1)
  //   · store.js Mesh 163→164 (+1: MGD-B1-RENEWAL-001 고메이494 아치 게이트 보우 TorusGeometry 1개 — 프레임·기둥·살대는 addBox 병합)
  //   · store.js InstancedMesh 0→1 (상품·재질별 곤돌라 진열 인스턴스 — 1개 문장이 상품별로 돌며 생성)
  //   · store.js InstancedMesh 1→2 (MGD-ESCALATOR-TWIN-001 2027-01-01 A안 — buildEscalatorLux 의 재질별 룩프 1문장: frame·glass·gold·tread·led·landing 6개를 돌며 생성)
  //   · store.js Mesh 164→152 (−12: 에스컬레이터 코드 메쉬 제거 — installEscalator 6 · buildShaft 원통 유리 1 · buildB1Escalator 4 · mountEscalatorsGLB 1)
  //   · store.js CanvasTexture 4→5 (가격표 레일 캔버스 1) → 5→4 (−1: MGD-ESCALATOR-TWIN-001 A안 — mountEscalatorsGLB 의 손잡이 빛줄기 캔버스 텍스처 제거)
  //   · game.js Mesh 45→46 · CanvasTexture 0→1 (든 박스 흰 라벨 ×N)
  //   · game.js Mesh 46→48 (PR #46 2027-01-02 — 하역장 빛 기둥: 상자 대기 중일 때만 lazy 생성되는 pillar·ring 2개 · 라이트·그림자 0)
  //   · game.js CanvasTexture 1→2 (MGD-QA-035 저사양 검은 환경맵 원본 equirect 캔버스 1개 — PMREM 베이크 직후 dispose, 상주 텍스처 아님)
  //   · store.js CanvasTexture 4→5 (MGD-PRICETAG-001 2027-01-02 — 매대 ESL 상품별 카드 캔버스 1장: eslCard · Mesh 추가 0: plane()/addBox() 헬퍼 재사용)
  assert.equal(cnt(floorsSrc, /new THREE\.InstancedMesh\(/g), 11);
  assert.equal(cnt(floorsSrc, /new THREE\.PointLight\(/g), 10);
  assert.equal(cnt(floorsSrc, /new THREE\.Mesh\(/g), 171);
  assert.equal(cnt(storeSrc, /new THREE\.PointLight\(/g), 12);
  //   · store.js Mesh 152→149 (−3: 2027-01-02 PR #58 — 1F LOUNGE 제거(top·post 2) + 단계 장식 가구 제거(addCyl 1))
  assert.equal(cnt(storeSrc, /new THREE\.Mesh\(/g), 149);
  assert.equal(cnt(storeSrc, /new THREE\.InstancedMesh\(/g), 2);
  assert.equal(cnt(gameSrc, /new THREE\.PointLight\(/g), 1);
  assert.equal(cnt(gameSrc, /new THREE\.Mesh\(/g), 48);
  // 텍스처 생성 호출 수 — B1 직접 채우기 가격표 레일(store) · 든 박스 라벨(game) 각 +1
  assert.equal(cnt(floorsSrc, /new THREE\.CanvasTexture\(/g), 3);
  assert.equal(cnt(storeSrc, /new THREE\.CanvasTexture\(/g), 5);
  assert.equal(cnt(gameSrc, /new THREE\.CanvasTexture\(/g), 2);
});
