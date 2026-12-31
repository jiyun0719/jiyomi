/* B1 식품관 실사 음식 4종(chocolate_cake · croissant · hotdog · waffle) 배치 단위 검증 — 격리 브랜치 feat/b1-food-4types-20261231 (2026-12-31)
   실행: node --test dept-store-3d-demo/tests/b1_food_4types_unit_test.mjs
   ※ 2026-12-31 v5 에서 strawberry_cake · coffee_cup 2종이 추가되어 6종(각 2세트 · (열×2+행) mod 6)이 됐다. 이 파일은 기존 4종의 등록·GLB·크레딧과 6종 공통 배치 규칙을 지키고,
       새 2종 파일·크레딧·커피컵 폴백은 tests/b1_food_6types_v5_unit_test.mjs 가 검증한다.
   A. GLB 레지스트리 — 기존 b1-food-4종 등록 유지(fixture·실측 치수)
   B. 에셋 파일 무결성 — meshopt GLB 4개 바이트 크기·sha256 · 프리미티브/삼각형 · 피벗(minY 0 · X/Z 중심 0) · credits.json CC BY 4.0 + 내부 메시 ID
   C. 배치 기하 — 12세트 쟁반 내부 판 윗면(y 0.817) 위 · 종류별 배치·이웃끼리 다른 종류 · 접시가 쟁반 안에 여유로 들고 컵·냅킨과 겹침 0
   D. 폴백·구조 — 종류별 코드 디시 폴백(noMerge→병합)은 그 종류 GLB 가 붙은 순간에만 숨김 · castShadow:false · 생성자 수 불변(T7) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const glbDir = path.join(root, 'assets', 'glb');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const EXP = Layout.EXP;
const fhStart = floorsSrc.indexOf('function buildFoodHall(');
const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
assert.ok(fhStart >= 0 && fhEnd > fhStart, 'buildFoodHall 구간 없음');
const fh = floorsSrc.slice(fhStart, fhEnd);

/* ================= A. GLB 레지스트리 ================= */
const FOOD = [
  { key: 'b1-food-chocolate-cake', file: 'b1-food-chocolate-cake.glb', src: [0.19, 0.088, 0.19], size: 108220, sha: '25f56e24dfccf45c406deee242c439e3d3a72f46d4933d4676a2872312c19af6', tris: 2886, prims: 2, mb: 0.1, meshId: 'sm_food_prepared_cake_a01_mesh_00', ds: 'food_prepared_cake_a01' },
  { key: 'b1-food-croissant', file: 'b1-food-croissant.glb', src: [0.23, 0.074, 0.23], size: 139804, sha: '8ee160fd37b5eac0de2fe740ef7d71f8d76d48d7cda6ea50bac45aca212b2be3', tris: 2924, prims: 2, mb: 0.13, meshId: 'sm_food_prepared_croissant_b01_mesh_00', ds: 'food_prepared_croissant_b01' },
  { key: 'b1-food-hotdog', file: 'b1-food-hotdog.glb', src: [0.27, 0.070, 0.27], size: 110612, sha: '57df105d88ca75700f7fd79324a0e51549e7c2115ff2137ea9f72d3d4223864d', tris: 2948, prims: 3, mb: 0.11, meshId: 'sm_food_prepared_hotDog_a01_mesh_00', ds: 'food_prepared_hotDog_a01' },
  { key: 'b1-food-waffle', file: 'b1-food-waffle.glb', src: [0.27, 0.033, 0.27], size: 125576, sha: '4cd93465b69eeb42f05d5786f7f0857964d61a010e4abc0e7142d3e1aa358a9b', tris: 2986, prims: 2, mb: 0.12, meshId: 'sm_food_produce_waffle_a01_mesh_00', ds: 'food_prepared_waffle_a01' },
];

test('A1. glb.js — 기존 B1 실사 음식 4키 등록 유지(fixture·실측 치수) · 6종은 v5 테스트에서', () => {
  assert.match(glbSrc, /'b1-food-chocolate-cake': \{ file: 'b1-food-chocolate-cake\.glb', src: \[0\.19, 0\.088, 0\.19\], fixture: true \},/);
  assert.match(glbSrc, /'b1-food-croissant': \{ file: 'b1-food-croissant\.glb', src: \[0\.23, 0\.074, 0\.23\], fixture: true \},/);
  assert.match(glbSrc, /'b1-food-hotdog': \{ file: 'b1-food-hotdog\.glb', src: \[0\.27, 0\.070, 0\.27\], fixture: true \},/);
  assert.match(glbSrc, /'b1-food-waffle': \{ file: 'b1-food-waffle\.glb', src: \[0\.27, 0\.033, 0\.27\], fixture: true \},/);
  // 2026-12-31 v5 부터 strawberry_cake · coffee_cup 2종이 함께 등록돼 6종 완전체 — 2종의 키·파일 검증은 tests/b1_food_6types_v5_unit_test.mjs
  // 기존 b1 3키(소파 2·메뉴판 1)는 그대로
  assert.match(glbSrc, /'b1-sofa-booth': \{ file: 'b1-sofa-booth\.glb', src: \[2\.26, 0\.97, 0\.90\], fixture: true \},/);
  assert.match(glbSrc, /'b1-menu-stand': \{ file: 'b1-menu-stand\.glb', src: \[1\.02, 1\.81, 0\.42\], fixture: true, texMax: 1024 \},/);
});

/* ================= B. 에셋 파일·크레딧 ================= */
function readGlb(file) {
  const buf = fs.readFileSync(path.join(glbDir, file));
  const jsonLen = buf.readUInt32LE(12);
  return { buf, json: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

test('B1. meshopt GLB 4개 존재 · 바이트 크기 · sha256 · GLB 매직 일치', () => {
  for (const f of FOOD) {
    const p = path.join(glbDir, f.file);
    assert.ok(fs.existsSync(p), f.file + ' 없음');
    const buf = fs.readFileSync(p);
    assert.equal(buf.length, f.size, f.file + ' 크기');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), f.sha, f.file + ' sha256');
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', f.file + ' GLB 매직');
  }
});

test('B2. GLB 실측 — 프리미티브(2·2·3·2 → draw call 9) · tris(2,886·2,924·2,948·2,986) · 실치수 · 피벗(minY 0 · X/Z 중심 0) · 접시 재질 포함', () => {
  let totalPrims = 0, totalTris = 0;
  for (const f of FOOD) {
    const { json } = readGlb(f.file);
    const prims = [];
    let tris = 0, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const m of json.meshes) for (const p of m.primitives) {
      const acc = json.accessors[p.indices];
      const pa = json.accessors[p.attributes.POSITION];
      prims.push({ mesh: m.name, mat: json.materials[p.material].name, tris: acc.count / 3, min: pa.min, max: pa.max });
      tris += acc.count / 3;
      for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], pa.min[i]); mx[i] = Math.max(mx[i], pa.max[i]); }
    }
    assert.equal(prims.length, f.prims, f.file + ' 프리미티브 수');
    assert.equal(tris, f.tris, f.file + ' tris');
    // 실치수 = glb.js src([w,h,d]) 와 4자리 일치
    const dims = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(dims[i] - f.src[i]) < 1e-3, `${f.file} dim[${i}] ${dims[i].toFixed(4)} ≈ ${f.src[i]}`);
    // 피벗: 바닥 y=0 · X/Z 중심 0(접시가 대칭 원판) → 쟁반 윗면 y 에 그대로 안착
    assert.ok(Math.abs(mn[1]) < 1e-6, f.file + ' minY 0');
    assert.ok(Math.abs(mn[0] + mx[0]) < 1e-4 && Math.abs(mn[2] + mx[2]) < 1e-4, f.file + ' X/Z 중심 0');
    // 자체 제작 세라믹 접시(프리미티브 1개, 720 tris) + 음식 재질
    const plate = prims.filter((p) => p.mat === 'ceramic_ivory_matte');
    assert.equal(plate.length, 1, f.file + ' 접시 프리미티브 1개');
    assert.equal(plate[0].tris, 720, f.file + ' 접시 720 tris');
    assert.ok(Math.abs(plate[0].min[1]) < 1e-6, f.file + ' 접시 바닥이 피벗 y 0');
    // 접시 지름 = 최대 반지름(0.19·0.23·0.27·0.27) — 음식은 접시 위(y ≥ 0.008)
    assert.ok(Math.abs((plate[0].max[0] - plate[0].min[0]) - f.src[0]) < 1e-3, f.file + ' 접시 = 최대 지름');
    // NVIDIA SimReady 내부 메시 ID 유지
    assert.ok(json.meshes.some((m) => m.name === f.meshId), f.file + ' 내부 메시 ID ' + f.meshId);
    // 텍스처는 WebP(meshopt) 2장(알베도·노멀)
    assert.equal(json.images.length, 2, f.file + ' 텍스처 2장');
    assert.ok(json.extensionsUsed.includes('EXT_meshopt_compression') && json.extensionsUsed.includes('EXT_texture_webp'));
    totalPrims += prims.length; totalTris += tris;
  }
  assert.equal(totalPrims, 9, '기존 4종 draw call = 종류별 프리미티브 합 9');
  assert.equal(totalTris, 11744, '기존 4종 합계 tris');
});

test('B3. credits.json — 4종 NVIDIA SimReady CC BY 4.0 출처(라이선스 링크·데이터셋 ID·내부 메시 ID) + 크기·tris', () => {
  const credits = JSON.parse(fs.readFileSync(path.join(glbDir, 'credits.json'), 'utf8'));
  const by = Object.fromEntries(credits.map((c) => [c.file, c]));
  for (const f of FOOD) {
    const c = by[f.file];
    assert.ok(c, f.file + ' 크레딧 없음');
    assert.equal(c.source, 'nvidia-simready');
    assert.match(c.title, /MGD B1 PROP/);
    assert.match(c.title, /v2/);
    assert.match(c.license, /CC BY 4\.0/);
    assert.match(c.license, /https:\/\/creativecommons\.org\/licenses\/by\/4\.0\//);
    assert.match(c.license, /nvidia\/simready-assets/);
    assert.match(c.license, /codepawl\/simready-glb/);
    assert.ok(c.license.includes(f.ds), f.file + ' 데이터셋 파일명 ' + f.ds);
    assert.ok(c.license.includes(f.meshId), f.file + ' 내부 메시 ID ' + f.meshId);
    assert.match(c.license, /self-made ceramic plate/i, f.file + ' 자체 제작 접시 표기');
    assert.equal(c.mb, f.mb);
    assert.equal(c.tris, f.tris);
    assert.deepEqual(c.extensions, ['EXT_meshopt_compression', 'EXT_texture_webp']);
    assert.ok(c.url.startsWith('https://huggingface.co/datasets/'));
  }
});

/* ================= C. 배치 기하 (floors.js 소스 상수와 동일 식) ================= */
function placements() {
  // 소스 상수 고정(드리프트 방지)
  const mTop = fh.match(/const FOOD_TOP_Y = ([\d.]+);/);
  assert.ok(mTop, 'FOOD_TOP_Y 선언 없음');
  assert.match(fh, /const FOOD_TYPES = \[\n\s+\{ key: 'b1-food-chocolate-cake', size: 0\.19 \},\n\s+\{ key: 'b1-food-croissant', size: 0\.23 \},\n\s+\{ key: 'b1-food-hotdog', size: 0\.27 \},\n\s+\{ key: 'b1-food-waffle', size: 0\.27 \},\n\s+\{ key: 'b1-food-strawberry-cake', size: 0\.24 \},\n\s+\{ key: 'b1-food-coffee-cup', size: 0\.10 \},\n\s*\];/);
  assert.match(fh, /const foodCol = \[-4\.9, 0, 4\.9\]\.indexOf\(x\), foodRow = \[-8\.2, -4\.4, -0\.6, 3\.2\]\.indexOf\(z\);/);
  assert.match(fh, /const foodType = FOOD_TYPES\[\(foodCol \* 2 \+ foodRow\) % 6\];/);
  assert.match(fh, /const foodYaw = \(\(\(\(foodCol \* 4 \+ foodRow\) \* 5\) % 9\) - 4\) \* 0\.12;/);
  assert.match(fh, /foodPlaces\[foodType\.key\]\.push\(\{ position: \[trayX \* EXP, FOOD_TOP_Y, trayZ \* EXP\], yaw: foodYaw \}\);/);
  assert.match(fh, /foodFallbackG\[foodType\.key\]\.add\(dish\);/);
  return { topY: +mTop[1] };
}
const keys = FOOD.map((f) => f.key);
const ALL6 = [...keys, 'b1-food-strawberry-cake', 'b1-food-coffee-cup'];

test('C1. 12세트 배치 — 6종 각 2세트(기존 4종 포함) · 가로·세로 이웃끼리 다른 종류 · 종류별 2개씩 InstancedMesh', () => {
  const { topY } = placements();
  assert.equal(topY, 0.817);
  const spots = [];
  for (const x of [-4.9, 0, 4.9]) for (const z of [-8.2, -4.4, -0.6, 3.2]) spots.push([x, z]);
  assert.equal(spots.length, 12);
  const grid = {}; const counts = Object.fromEntries(ALL6.map((k) => [k, 0]));
  const yaws = new Set();
  for (const [x, z] of spots) {
    const col = [-4.9, 0, 4.9].indexOf(x), row = [-8.2, -4.4, -0.6, 3.2].indexOf(z);
    const key = ALL6[(col * 2 + row) % 6];
    grid[`${col},${row}`] = key;
    counts[key]++;
    yaws.add(+(((((col * 4 + row) * 5) % 9) - 4) * 0.12).toFixed(3));
  }
  assert.deepEqual(counts, Object.fromEntries(ALL6.map((k) => [k, 2])), '6종 각 2세트');
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
    if (c < 2) assert.notEqual(grid[`${c},${r}`], grid[`${c + 1},${r}`], `가로 이웃 (${c},${r})`);
    if (r < 3) assert.notEqual(grid[`${c},${r}`], grid[`${c},${r + 1}`], `세로 이웃 (${c},${r})`);
  }
  assert.ok(yaws.size >= 9, `yaw ${yaws.size}가지(식탁마다 다르게)`);
  for (const y of yaws) assert.ok(Math.abs(y) <= 0.48 + 1e-9, `yaw ${y} ∈ ±0.48rad`);
});

test('C2. 높이 정합 — 접시 바닥 y 0.817 = 쟁반 내부 흰 판 윗면(0.805 + 0.024/2) · 대리석 상판(0.770)·강철 쟁반(0.800) 위 (뜸·파묻힘 0)', () => {
  const { topY } = placements();
  const mInsert = fh.match(/addBox\(g, 0\.34, 0\.024, 0\.26, trayMat, trayX, ([\d.]+), trayZ, \{ receive: false \}\);/);
  const mSteel = fh.match(/addBox\(g, 0\.46, 0\.03, 0\.34, M\.steel, trayX, ([\d.]+), trayZ, \{ receive: false \}\);/);
  assert.ok(mInsert && mSteel, '쟁반 addBox 없음');
  const insertTop = +mInsert[1] + 0.024 / 2, steelTop = +mSteel[1] + 0.03 / 2;
  assert.ok(Math.abs(insertTop - 0.817) < 1e-9, '쟁반 흰 판 윗면 0.817');
  assert.ok(Math.abs(topY - insertTop) < 1e-9, `접시 바닥 ${topY} = 쟁반 흰 판 윗면 ${insertTop}`);
  assert.ok(Math.abs(steelTop - 0.800) < 1e-9 && topY > steelTop, '강철 쟁반 윗면(0.800)보다 위');
  // 대리석 상판 윗면 0.770(쟁반 바닥) 보다 접시 바닥이 위 — 파묻힘 0, 쟁반 판 두께 안에 뜸 0
  const TABLE_TOP_Y = +(fh.match(/const TABLE_TOP_Y = ([\d.]+), TABLE_T = ([\d.]+), TABLE_W = ([\d.]+);/)[1]);
  assert.equal(TABLE_TOP_Y, 0.770);
  assert.ok(topY > TABLE_TOP_Y && topY - TABLE_TOP_Y <= 0.05, '상판 위 4.7cm 이내(쟁반 흰 판 두께)');
});

test('C3. 수평 정합 — 접시 중심 = 쟁반 중심(월드 trayX·trayZ × EXP) · 접시 최대 반지름 0.135m 가 쟁반 내부(0.459×0.351m) 안에 4cm 여유 · 컵·냅킨·상판 가장자리와 겹침 0', () => {
  const { topY } = placements();
  void topY;
  const TRAY_HW = 0.34 / 2 * EXP, TRAY_HD = 0.26 / 2 * EXP;       // 쟁반 내부 흰 판 반폭·반깊이(월드)
  assert.ok(Math.abs(TRAY_HW - 0.2295) < 1e-9 && Math.abs(TRAY_HD - 0.1755) < 1e-9);
  const TABLE_HALF = 1.10 * EXP / 2;                               // 대리석 상판 반폭 0.7425
  const CUP = [0.2 * EXP, -0.2 * EXP, 0.045 * EXP + 0.004];       // 월드 상대(반지름 0.0608 + 여유 0.004)
  const NAPKIN = [0.06 * EXP, -0.28 * EXP, 0.07 * EXP];            // 네모(반폭 0.0945)
  for (const f of FOOD) {
    const r = f.src[0] / 2;                                        // 접시 반지름(0.095~0.135)
    assert.ok(r <= TRAY_HD - 0.04, `${f.key} 반지름 ${r} ≤ 쟁반 반깊이 ${TRAY_HD.toFixed(4)} − 4cm`);
    assert.ok(r <= TRAY_HW - 0.04, `${f.key} 반지름 ${r} ≤ 쟁반 반폭 ${TRAY_HW.toFixed(4)} − 4cm`);
    // 접시(쟁반 중심) ↔ 컵(상대 +0.2·−0.2 design) 모서리 거리
    const dCup = Math.hypot(CUP[0], CUP[1]) - CUP[2] - r;
    assert.ok(dCup > 0.15, `${f.key} ↔ 컵 여유 ${dCup.toFixed(3)}m`);
    // 접시 ↔ 냅킨(상대 +0.06·−0.28 design, 반폭 0.0945) 사각 거리
    const nx = Math.abs(NAPKIN[0]) - NAPKIN[2], nz = Math.abs(NAPKIN[1]) - NAPKIN[2];
    const dNap = Math.hypot(Math.max(nx, 0), Math.max(nz, 0)) - r;
    assert.ok(dNap > 0.1, `${f.key} ↔ 냅킨 여유 ${dNap.toFixed(3)}m`);
    // 상판 가장자리 안쪽: |x| 0.324 + r ≤ 0.7425 · |z| 0.216 + r ≤ 0.7425
    assert.ok(0.24 * EXP + r <= TABLE_HALF && 0.16 * EXP + r <= TABLE_HALF, `${f.key} 상판 안쪽`);
  }
});

/* ================= D. 폴백 · 구조 불변 ================= */
test('D1. 폴백 — 종류별 코드 디시(noMerge) 병합 · GLB 가 붙은 종류의 폴백만 숨김 · castShadow:false · 기존 코드 접시 좌표 줄 유지', () => {
  assert.match(fh, /const foodFb = new THREE\.Group\(\); foodFb\.name = 'b1-food-fallback:' \+ ft\.key; foodFb\.userData\.noMerge = true; g\.add\(foodFb\);/);
  assert.match(fh, /const foodG = new THREE\.Group\(\); foodG\.name = 'b1-food-6types'; b1Root\.add\(foodG\);/);
  assert.match(fh, /mergeStaticGroup\(foodFb\);/);
  const blk = fh.slice(fh.indexOf('for (const ft of FOOD_TYPES) {\n    const foodFb'), fh.indexOf('// GLB 마운트(월드 스케일, primitive 별 InstancedMesh'));
  assert.match(blk, /mountGLBInstanced\(foodG, ft\.key, foodPlaces\[ft\.key\], \{/);
  assert.match(blk, /castShadow: false, receiveShadow: false,/);
  assert.match(blk, /onApplied: \(\) => \{ foodFb\.visible = false; \},/);
  // 기존 코드 디시 생성 줄·쟁반·컵·냅킨은 좌표 그대로(다른 단위 테스트와 동일 리터럴) — 컵·빨대만 커피컵 2세트에서 폴백 그룹으로 옮긴다
  assert.match(fh, /const dish = makeDishMesh\(\(Math\.round\(x \+ 10\) \+ Math\.round\(z \+ 10\)\) % 3, g, trayX - 0\.06, 0\.84, trayZ\);/);
  assert.match(fh, /cup\.position\.set\(x \+ 0\.2, 0\.83, z - 0\.2\); \(foodCupTable \? foodFallbackG\[foodType\.key\] : g\)\.add\(cup\);/);
  // 생성자 수 불변(lighting_tone_unit_test T7 과 같은 값) — 새 InstancedMesh/Mesh/CanvasTexture 를 floors.js 에 직접 만들지 않는다
  const cnt = (s, re) => (s.match(re) || []).length;
  assert.equal(cnt(floorsSrc, /new THREE\.InstancedMesh\(/g), 11);
  assert.equal(cnt(floorsSrc, /new THREE\.Mesh\(/g), 171);
  assert.equal(cnt(floorsSrc, /new THREE\.CanvasTexture\(/g), 3);
  // GLB 마운트는 종류별 1회(6회) · 12세트가 6종에 2개씩
  assert.equal((fh.match(/mountGLBInstanced\(foodG, ft\.key/g) || []).length, 1);
});
