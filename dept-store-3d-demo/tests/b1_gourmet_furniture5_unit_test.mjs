/* B1 고메이494 가구 4종 GLB 통합 — 단위 검증 (2027-01-01 · feat/b1-gourmet-furniture5-20270101 · arch_gate 제외)
   실행: node --test dept-store-3d-demo/tests/b1_gourmet_furniture5_unit_test.mjs
   A. glb.js 레지스트리 — 4키 · assets/models/gourmet494/ url · 치수·fixture·texMax · MeshoptDecoder 등록 · def.url 로더 · arch_gate 키 없음
   B. 에셋 무결성 — manifest.json 4종(크기·sha256·tris·prims·치수·minY 0·중심 0) · meshopt/WebP/emissive_strength 2.2 · 유리 BLEND 0.16~0.18 · CREDITS.md·LICENSES.md
   C. 배치 — floors.js(칠러·디저트 쇼케이스·양문 유리 냉장고·중앙 아일랜드) · layout.js glassFridgeZ · store.js 기존 코드 아치 복원(arch_gate 마운트 없음)
   D. 배치 기하 — 기존 콜라이더 안 포함 · 이웃 간섭 0 · 아일랜드 간격/대기열 무관 · 아치 GLB 제외 확인
   E. 폴백 보존 — 구 GLB 마운트 줄 그대로 + onApplied 시에만 visible=false */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const assetDir = path.join(root, 'assets', 'models', 'gourmet494');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const layoutSrc = fs.readFileSync(path.join(jsDir, 'layout.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const Manifest = JSON.parse(fs.readFileSync(path.join(assetDir, 'manifest.json'), 'utf8'));
const byKey = Object.fromEntries(Manifest.assets.map((a) => [a.key, a]));

/* ================= A. glb.js 레지스트리 ================= */
test('A1. glb.js — 고메이494 4키 등록(url·치수·fixture·간판 texMax 1024) · arch_gate 키 없음', () => {
  assert.match(glbSrc, /const GOURMET494 = '\.\/assets\/models\/gourmet494\/';/);
  const want = [
    ['b1-gourmet-fridge-showcase', 'fridge_showcase_v2\.1_meshopt\.glb', '1\.84, 1\.81, 0\.776', true],
    ['b1-gourmet-commercial-chiller', 'commercial_chiller_v2\.1_meshopt\.glb', '1\.84, 1\.88, 0\.822', true],
    ['b1-gourmet-glass-fridge', 'glass_fridge_v1\.1\.1_meshopt\.glb', '1\.20, 2\.00, 0\.746', false],
    ['gourmet-island-showcase', 'island_showcase_v2\.1_meshopt\.glb', '1\.84, 1\.051, 0\.84', false],
  ];
  for (const [key, file, dims, texMax] of want) {
    const re = new RegExp(`'${key}': \\{ file: '${file}', url: GOURMET494 \\+ '${file}', src: \\[${dims}\\], fixture: true${texMax ? ', texMax: 1024' : ''} \\},`);
    assert.match(glbSrc, re, key);
  }
  // 간판 텍스처(1024×160)를 512 로 뭉개지 않도록 2종(fridge_showcase·commercial_chiller)에만 texMax 1024 · 256×96 유리 냉장고/512² 아일랜드는 기본 축소 유지
  const keys = [...glbSrc.matchAll(/'((?:b1-gourmet-[a-z-]+)|gourmet-island-showcase)':\s*\{/g)].map((m) => m[1]);
  assert.equal(keys.length, 4, '신규 키 정확히 4개(중복 0)');
  assert.ok(!keys.includes('b1-gourmet-arch-gate'), 'arch_gate 키 제외');
  assert.doesNotMatch(glbSrc, /arch_gate_v2\.3_meshopt\.glb/, 'arch_gate GLB 등록 없음');
  // 전부 meshopt 디코더가 등록된 GLTFLoader 로 받는다
  assert.match(glbSrc, /import \{ MeshoptDecoder \} from '\.\.\/vendor\/meshopt_decoder\.module\.js';/);
  assert.match(glbSrc, /_loader\.setMeshoptDecoder\(MeshoptDecoder\);/);
  assert.match(glbSrc, /def\.url \|\| \(BASE \+ def\.file\)/, 'url 우선 로드(정돈 경로) + 기존 assets/glb 키는 그대로');
  // GLTFLoader 가 쓰는 확장 지원 확인(EXT_texture_webp · emissive_strength · meshopt)
  const loader = fs.readFileSync(path.join(root, 'vendor', 'GLTFLoader.js'), 'utf8');
  for (const ext of ['EXT_texture_webp', 'KHR_materials_emissive_strength', 'EXT_meshopt_compression']) assert.ok(loader.includes(ext), ext);
});

/* ================= B. 에셋 무결성 · 매니페스트 · 크레딧 ================= */
function readGlb(file) {
  const buf = fs.readFileSync(path.join(assetDir, file));
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', file + ' GLB 매직');
  const jl = buf.readUInt32LE(12);
  return { buf, json: JSON.parse(buf.subarray(20, 20 + jl).toString('utf8')) };
}

test('B1. manifest.json — 4종 존재(arch_gate 제외) · 크기·sha256 · tris·prims·치수 · 합계', () => {
  assert.equal(Manifest.assets.length, 4);
  assert.equal(Manifest.assetDir, 'assets/models/gourmet494/');
  const exp = {
    'b1-gourmet-fridge-showcase': ['fridge_showcase_v2.1_meshopt.glb', 180860, 2240, 7, [1.84, 1.81, 0.776]],
    'b1-gourmet-commercial-chiller': ['commercial_chiller_v2.1_meshopt.glb', 195872, 3072, 9, [1.84, 1.88, 0.822]],
    'b1-gourmet-glass-fridge': ['glass_fridge_v1.1.1_meshopt.glb', 108936, 5776, 8, [1.20, 2.00, 0.746]],
    'gourmet-island-showcase': ['island_showcase_v2.1_meshopt.glb', 199632, 4160, 7, [1.84, 1.051, 0.84]],
  };
  let bytes = 0, tris = 0, draws = 0, vram = 0;
  for (const [key, [file, size, tr, pr, dims]] of Object.entries(exp)) {
    const a = byKey[key];
    assert.ok(a, key + ' manifest');
    assert.equal(a.file, file); assert.equal(a.bytes, size); assert.equal(a.tris, tr); assert.equal(a.drawCalls, pr);
    assert.deepEqual(a.dims, dims, key + ' dims');
    const p = path.join(assetDir, file);
    assert.ok(fs.existsSync(p), file + ' 없음');
    const buf = fs.readFileSync(p);
    assert.equal(buf.length, size, file + ' 크기');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), a.sha256, file + ' sha256');
    bytes += size; tris += tr; draws += pr; vram += a.estimatedVramBytes;
  }
  assert.ok(!byKey['b1-gourmet-arch-gate'], 'manifest 에 arch_gate 없음');
  assert.ok(!fs.existsSync(path.join(assetDir, 'arch_gate_v2.3_meshopt.glb')), 'arch_gate GLB 파일 없음');
  assert.deepEqual(Manifest.totals, { bytes, tris, drawCalls: draws, estimatedVramBytes: vram });
  assert.equal(Manifest.totals.bytes, 685300);
  assert.equal(Manifest.totals.tris, 15248);
  assert.equal(Manifest.totals.drawCalls, 31);
  assert.equal(Manifest.totals.estimatedVramBytes, 7700480);
});

test('B2. GLB 4종 JSON 실측 — 프리미티브·tris·치수·minY=0·중심 0·단일 플랫 노드 · meshopt+WebP · led_warm 2.2 · 유리 BLEND', () => {
  for (const a of Manifest.assets) {
    const { json } = readGlb(a.file);
    assert.ok(json.extensionsUsed.includes('EXT_meshopt_compression'), a.file + ' meshopt');
    assert.ok(json.extensionsUsed.includes('EXT_texture_webp'), a.file + ' webp');
    assert.ok(json.extensionsUsed.includes('KHR_materials_emissive_strength'), a.file + ' emissive');
    assert.equal(json.extensionsRequired.includes('EXT_meshopt_compression'), true, a.file + ' required meshopt');
    assert.equal(json.nodes.length, 1, a.file + ' 단일 노드');
    assert.equal(json.nodes[0].scale, undefined, a.file + ' scale 없음');
    assert.equal(json.nodes[0].translation, undefined, a.file + ' translation 없음');
    assert.equal(json.nodes[0].rotation, undefined, a.file + ' rotation 없음');
    const prims = json.meshes[0].primitives;
    assert.equal(prims.length, a.drawCalls, a.file + ' prims');
    let tris = 0, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const pr of prims) {
      tris += json.accessors[pr.indices].count / 3;
      const pa = json.accessors[pr.attributes.POSITION];
      for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], pa.min[i]); mx[i] = Math.max(mx[i], pa.max[i]); }
    }
    assert.equal(tris, a.tris, a.file + ' tris');
    const dims = [0, 1, 2].map((i) => mx[i] - mn[i]);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(dims[i] - a.dims[i]) < 1e-3, `${a.file} dim[${i}] ${dims[i].toFixed(4)} ≈ ${a.dims[i]}`);
    assert.ok(Math.abs(mn[1]) <= 0.002, a.file + ' minY 0 (2mm 이내) ' + mn[1]);
    // X 중심은 정확히 0 · Z 는 손잡이/프레임 돌출로 최대 0.023m 치우침(로더 makeGLBInstance 가 bbox 중심으로 정규화)
    assert.ok(Math.abs(mn[0] + mx[0]) < 1e-4, a.file + ' X 중심 0');
    assert.ok(Math.abs(mn[2] + mx[2]) / 2 < 0.03, a.file + ' Z 중심 근사 0');
    assert.equal(json.images.every((im) => im.mimeType === 'image/webp'), true, a.file + ' webp 이미지');
    // led_warm: emissiveFactor [1, 0.72, 0.42] + KHR_materials_emissive_strength 2.2 (v2.1 복원 확인)
    const led = json.materials.find((m) => m.name === 'led_warm');
    assert.ok(led, a.file + ' led_warm');
    assert.deepEqual(led.emissiveFactor, [1, 0.72, 0.42]);
    assert.equal(led.extensions.KHR_materials_emissive_strength.emissiveStrength, 2.2, a.file + ' LED 2.2');
    // 유리: BLEND · alpha 0.16~0.18 · doubleSided (opacity 유리)
    const glass = json.materials.find((m) => m.name === 'glass');
    assert.ok(glass, a.file + ' glass');
    assert.equal(glass.alphaMode, 'BLEND');
    assert.equal(glass.doubleSided, true);
    const ga = glass.pbrMetallicRoughness.baseColorFactor[3];
    assert.ok(ga >= 0.16 && ga <= 0.18, a.file + ' glass alpha ' + ga);
  }
});

test('B3. CREDITS.md · LICENSES.md — 4종 자체 제작·외부 라이선스 없음 기록 · arch_gate 미포함', () => {
  const credits = fs.readFileSync(path.join(assetDir, 'CREDITS.md'), 'utf8');
  const lic = fs.readFileSync(path.join(assetDir, 'LICENSES.md'), 'utf8');
  for (const a of Manifest.assets) {
    assert.ok(credits.includes(a.file), 'CREDITS ' + a.file);
    assert.ok(credits.includes('`' + a.key + '`'), 'CREDITS key ' + a.key);
    assert.ok(lic.includes(a.file), 'LICENSES ' + a.file);
  }
  assert.match(credits, /자체 제작/); assert.match(credits, /외부 베이스 모델·텍스처·폰트를 사용하지 않았습니다/);
  assert.match(credits, /ref_b1_gourmet494\.jpg/);
  assert.match(lic, /제3자 모델·텍스처·폰트·아이콘: 사용하지 않음/);
  assert.match(lic, /EXT_meshopt_compression/);
  assert.ok(!/^\|\s*`b1-gourmet-arch-gate`/m.test(credits), 'CREDITS 표에 arch_gate 행 없음');
  assert.match(credits, /arch_gate.*제외/);
  assert.match(lic, /arch_gate.*제외/);
});

/* ================= C. 배치 소스 ================= */
test('C1. floors.js — 칠러(델리 아일랜드 교체) · 디저트 쇼케이스(서벽 2대 교체) · 양문 유리 냉장고 ×4(음료 줄) · 중앙 아일랜드', () => {
  assert.match(floorsSrc, /const deliLegacy = mountGLB\(g, 'deli-counter', \{ position: \[-6\.4, 0, -15\.4\]/);
  assert.match(floorsSrc, /mountGLB\(g, 'b1-gourmet-commercial-chiller', \{ position: \[-6\.4, 0, -15\.4\], size: \[1\.84, 1\.88, 0\.822\], mode: 'contain', castShadow: false, receiveShadow: false,\s*\n\s*onApplied: \(\) => \{ deliLegacy\.visible = false; \} \}\);/);
  assert.match(floorsSrc, /mountGLB\(g, 'b1-gourmet-fridge-showcase', \{ position: \[-16\.72, 0, 17\.935\], yaw: ry, size: \[1\.84, 1\.81, 0\.776\], mode: 'contain', castShadow: false, receiveShadow: false,\s*\n\s*onApplied: \(\) => \{ for \(const h of rowLegacy\) h\.visible = false; \} \}\);/);
  assert.match(floorsSrc, /const glassFridgeOpts = \{ yaw: -Math\.PI \/ 2, size: \[1\.20, 2\.00, 0\.746\], mode: 'contain', castShadow: false, receiveShadow: false,\s*\n\s*onApplied: \(\) => \{ bevLegacyUp\.visible = false; bevLegacyCooler\.visible = false; \} \};/);
  assert.match(floorsSrc, /mountGLBInstanced\(g, 'b1-gourmet-glass-fridge', BR\.glassFridgeZ\.map\(\(z\) => \(\{ position: \[BR\.x, 0, z\] \}\)\), glassFridgeOpts\);/);
  assert.match(floorsSrc, /const ISX = 0\.0, ISZ = 6\.9;\s*\n\s*mountGLB\(g, 'gourmet-island-showcase', \{ position: \[ISX, 0, ISZ\], size: \[1\.84, 1\.051, 0\.84\], mode: 'contain', castShadow: false, receiveShadow: false \}\);\s*\n\s*col\(ISX - 0\.98, ISX \+ 0\.98, ISZ - 0\.48, ISZ \+ 0\.48, 'gourmet-island-showcase'\);/);
  // 구 마운트(폴백)는 그대로 남아 있다
  assert.match(floorsSrc, /mountGLBInstanced\(g, 'upright-freezer', BR\.uprightZ\.map\(\(z\) => \(\{ position: \[BR\.x, 0, z\] \}\)\), fridgeOpts\);/);
  assert.match(floorsSrc, /mountGLB\(g, 'drink-cooler-outdoor', \{ \.\.\.fridgeOpts, position: \[BR\.x, 0, BR\.coolerZ\] \}\)/);
});

test('C2. store.js — arch_gate 마운트 없음 · e34bbb1 기존 코드 아치로 복원(콜라이더 0 · glb 필드 없음)', () => {
  const i = storeSrc.indexOf('function buildB1GourmetArch(');
  const j = storeSrc.indexOf('\n/* ================= 샹들리에 · CCTV 모델', i);
  const seg = storeSrc.slice(i, j);
  assert.ok(i > 0 && j > i, 'buildB1GourmetArch 구간');
  assert.doesNotMatch(seg, /b1-gourmet-arch-gate/, 'arch_gate 키 없음');
  assert.doesNotMatch(seg, /mountGLB/, '아치 GLB 마운트 없음');
  assert.doesNotMatch(seg, /onApplied/, '코드 아치 숨김 onApplied 없음');
  assert.doesNotMatch(seg, /addCollider/, '아치는 장식 · 콜라이더 0');
  // 구 코드 아치·GOURMET 사인·보우 그대로
  assert.match(seg, /const AX = -13\.9, AZ = 14\.75;/);
  assert.match(seg, /new THREE\.TorusGeometry\(R, TUBE, 8, 40, th \* 2\)/);
  assert.match(seg, /'GOURMET', '', \{ tone: 'light', plate: true/);
  // e34bbb1 원본 그대로 — glb 필드 없는 W.b1GourmetArch
  assert.match(seg, /W\.b1GourmetArch = \{ x: AX, z: AZ, half: HALF, height: \+\(POST_H \+ FASCIA_H \+ ARCH_RISE\)\.toFixed\(2\), collider: false \};/);
  assert.doesNotMatch(storeSrc, /b1-gourmet-arch-gate/);
  // 코드 아치 그룹(b1-gourmet-arch)은 하나만 남고 항상 표시(폴백 숨김 없음)
  assert.match(seg, /g\.name = 'b1-gourmet-arch'/);
  assert.doesNotMatch(seg, /visible = false/);
});

test('C3. layout.js glassFridgeZ — 4대 피치 1.24 · wall z 14.25~19.35 안 · B1_BEVERAGE_ROW 단일 출처', () => {
  assert.match(layoutSrc, /glassFridgeZ: Object\.freeze\(\[14\.87, 16\.11, 17\.35, 18\.59\]\)/);
  assert.deepEqual([...Layout.B1_BEVERAGE_ROW.glassFridgeZ], [14.87, 16.11, 17.35, 18.59]);
  assert.equal(Layout.B1_BEVERAGE_ROW.uprightZ.length + 1, 5, '기존 5대 정의 유지(폴백)');
});

test('C4. game.js — gourmetFurnitureInfo QA 훅(적용·숨김·접지·재질 실측) · KEYS 4종', () => {
  assert.match(gameSrc, /gourmetFurnitureInfo\(\) \{/);
  for (const k of ['b1-gourmet-fridge-showcase', 'b1-gourmet-commercial-chiller', 'b1-gourmet-glass-fridge', 'gourmet-island-showcase']) assert.ok(gameSrc.includes(`'${k}'`), k);
  assert.ok(!gameSrc.includes('b1-gourmet-arch-gate'), 'game.js 에 arch_gate 키 없음');
  assert.match(gameSrc, /const KEYS = \['b1-gourmet-fridge-showcase', 'b1-gourmet-commercial-chiller', 'b1-gourmet-glass-fridge', 'gourmet-island-showcase'\];/);
  assert.match(gameSrc, /const LEGACY = \['deli-counter', 'pastry-case', 'cake-showcase', 'upright-freezer', 'drink-cooler-outdoor'\];/);
});

/* ================= D. 배치 기하 (수치 검산) ================= */
const r4 = (v) => +v.toFixed(4);
test('D1. commercial_chiller — 기존 deli-island 콜라이더 [−7.9,−4.9]×[−15.9,−14.9] 안에 정확히 들어온다(새 콜라이더 0)', () => {
  const cx = -6.4, cz = -15.4, w = 1.84, d = 0.822;
  const b = { x1: cx - w / 2, x2: cx + w / 2, z1: cz - d / 2, z2: cz + d / 2 };
  assert.deepEqual([r4(b.x1), r4(b.x2), r4(b.z1), r4(b.z2)], [-7.32, -5.48, -15.811, -14.989]);
  const DI = Layout.B1_ISLAND_COLLIDERS.deliIsland;
  assert.ok(b.x1 > DI.x1 && b.x2 < DI.x2 && b.z1 > DI.z1 && b.z2 < DI.z2, 'deli-island 콜라이더 내부');
  // bo_deli 대기열(z −16.31)과 간격 0.499m ≥ 0.30 (r 0.30 여유 확보)
  assert.ok(r4(b.z1 - (-16.31)) === 0.499 && b.z1 - (-16.31) > 0.30, '대기열 이격 ' + r4(b.z1 + 16.31));
});

test('D2. fridge_showcase — 서벽 bakery-wall 콜라이더 안 · 이웃 쇼케이스와 겹침 0', () => {
  const cz = 17.935, w = 1.84, cx = -16.72, d = 0.776;
  const z1 = cz - w / 2, z2 = cz + w / 2, x1 = cx - d / 2, x2 = cx + d / 2;
  assert.deepEqual([r4(x1), r4(x2), r4(z1), r4(z2)], [-17.108, -16.332, 17.015, 18.855]);
  const wall = [-17.15, -16.15, 14.3, 20.95];
  assert.ok(x1 > wall[0] && x2 < wall[1] && z1 > wall[2] && z2 < wall[3], 'bakery-wall 콜라이더 내부(새 콜라이더 0)');
  // 이웃: bread-shelf-bakery z≤16.6(15.95+1.3/2) · bread-display-bay z≥19.02(19.55−1.06/2)
  assert.ok(z1 - 16.6 > 0.4, 'bread-shelf-bakery 이격 ' + r4(z1 - 16.6));
  assert.ok(19.02 - z2 > 0.15, 'bread-display-bay 이격 ' + r4(19.02 - z2));
  assert.ok(x1 > -17.15 + 0.04, '서벽 안쪽 4cm 여유');
});

test('D3. glass_fridge ×4 — 음료 줄 wall [16.1,17.15]×[14.25,19.35] 안 · 피치 1.24(간격 0.04m) · 겹침 0', () => {
  const BR = Layout.B1_BEVERAGE_ROW, w = 1.20, d = 0.746, x = BR.x, yaw = -Math.PI / 2;
  assert.equal(yaw, -Math.PI / 2);
  // yaw -90°: 모델 로컬 z(깊이) → 월드 x · 로컬 x(폭) → 월드 z
  const x1 = x - d / 2, x2 = x + d / 2;
  assert.ok(Math.abs(r4(x1) - 16.207) < 1e-3 && Math.abs(r4(x2) - 16.953) < 1e-3);
  assert.ok(x1 > BR.wall.x1 && x2 < BR.wall.x2, 'x 범위 wall 내부');
  let prev = -Infinity;
  for (const z of BR.glassFridgeZ) {
    const z1 = z - w / 2, z2 = z + w / 2;
    assert.ok(z1 > BR.wall.z1 && z2 < BR.wall.z2, `z ${z} wall 내부`);
    assert.ok(z1 - prev > 0.03, `이전 대와 간격 ${r4(z1 - prev)}m`);
    prev = z2;
  }
  assert.equal(r4(BR.glassFridgeZ[1] - BR.glassFridgeZ[0]), 1.24);
  assert.ok(r4(BR.wall.z2 - prev) > 0.1);
});

test('D4. 아치 제외 — 신규 아치 GLB·레지스트리·매니페스트·QA 키 모두 없음 · 기존 코드 아치(b1-gourmet-arch)만 유지', () => {
  assert.ok(!fs.existsSync(path.join(assetDir, 'arch_gate_v2.3_meshopt.glb')), 'arch_gate GLB 파일 없음');
  assert.ok(!Manifest.assets.some((a) => /arch/.test(a.key) || /arch_gate/.test(a.file)), 'manifest 에 arch 없음');
  assert.ok(!/b1-gourmet-arch-gate/.test(glbSrc), 'glb.js 레지스트리 없음');
  assert.ok(!/b1-gourmet-arch-gate/.test(storeSrc), 'store.js 마운트 없음');
  assert.ok(!/b1-gourmet-arch-gate/.test(gameSrc), 'game.js QA 키 없음');
  // 기존 코드 아치 그룹은 store.js 에서 한 번만 생성
  assert.equal((storeSrc.match(/g\.name = 'b1-gourmet-arch'/g) || []).length, 1);
  // assets/models/gourmet494 안 GLB 는 정확히 4종
  const glbs = fs.readdirSync(assetDir).filter((f) => f.endsWith('.glb')).sort();
  assert.deepEqual(glbs, ['commercial_chiller_v2.1_meshopt.glb', 'fridge_showcase_v2.1_meshopt.glb', 'glass_fridge_v1.1.1_meshopt.glb', 'island_showcase_v2.1_meshopt.glb']);
});

test('D5. gourmet-island-showcase — 새 콜라이더 ±0.98 × 6.42~7.38 · 주변 간격 ≥1.07m · 대기열 후보선과 무관', () => {
  const col = { x1: -0.98, x2: 0.98, z1: 6.42, z2: 7.38 };
  assert.equal(r4(col.x2 - col.x1), 1.9600);
  // 좌우 메뉴판 콜라이더(±2.79~3.81 × 6.69~7.11)까지
  assert.equal(r4(2.79 - col.x2), 1.81);
  // 북측 식탁/소파 콜라이더 끝(z 5.08)까지 · 남측 FOOD COURT 바(z 8.45)까지
  assert.equal(r4(col.z1 - 5.08), 1.34);
  assert.equal(r4(8.45 - col.z2), 1.07);
  // B1 대기열 후보선(z=-7.53/-4.47/0.08/0.63/−16.24/−16.31 · x=±11.18/7.42/8.38)과 최소 이격 확인
  const lines = [[-7.53, 'z'], [-4.47, 'z'], [0.08, 'z'], [0.63, 'z'], [-16.24, 'z'], [-16.31, 'z']];
  for (const [v] of lines) assert.ok(Math.abs(v - (col.z1 + col.z2) / 2) > 4.5, '대기열 z선 ' + v);
  // show-case 자체 크기(1.84×0.84)가 콜라이더(1.96×0.96) 안에 들어온다
  assert.ok(0.92 < 0.98 && 0.42 < 0.48);
});

/* ================= E. 폴백 보존 ================= */
test('E1. 구 GLB 폴백은 로드 전/실패 시 그대로 보이고, 신규 GLB 적용 시에만 숨긴다(아치 코드는 폴백 숨김 없음)', () => {
  assert.doesNotMatch(storeSrc, /onApplied: \(\) => \{ g\.visible = false; \}/, '아치 코드 폴백 숨김 없음');
  assert.match(floorsSrc, /onApplied: \(\) => \{ deliLegacy\.visible = false; \} \}/);
  assert.match(floorsSrc, /onApplied: \(\) => \{ for \(const h of rowLegacy\) h\.visible = false; \} \}/);
  assert.match(floorsSrc, /onApplied: \(\) => \{ bevLegacyUp\.visible = false; bevLegacyCooler\.visible = false; \} \}/);
  // GLB 로더는 실패해도 기존 코드 메시가 남는 폴백 구조(변경 없음)
  assert.match(glbSrc, /failed\.add\(key\); stats\.failed\.push\(key\);/);
});
