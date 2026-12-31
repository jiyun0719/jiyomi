/* B1 식품관 실사 음식 6종 완전체 — 2026-12-31 v5 추가 2종(strawberry_cake · coffee_cup) 배치 단위 검증
   실행: node --test dept-store-3d-demo/tests/b1_food_6types_v5_unit_test.mjs
   E. v5 2종 — glb.js 등록(6종 완전체) · meshopt GLB 무결성(치수·tris·피벗·텍스처) · credits.json(mint.gg CC0 1.0)
   F. 배치 — (열×2+행) mod 6 6종 2세트씩 · 딸기케이크(r2/r0)·커피컵(r3/r1) 자리 · 쟁반 윗면 y 0.817 에 바닥 정확히 안착
   G. 커피컵 폴백 — 접시 없는 테이크아웃 컵: 테이블 위 코드 음료컵·빨대를 그 종류의 폴백 그룹에 넣어 GLB 가 붙으면 함께 숨김(컵 2개 방지) */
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

/* ================= E. v5 2종 등록 · GLB 무결성 · 크레딧 ================= */
const V5 = [
  { key: 'b1-food-strawberry-cake', file: 'b1-food-strawberry-cake.glb', src: [0.24, 0.133, 0.24], size: 246904, sha: '05ebabe1f3fbd05c0051697a6d6cabf3f922c74efae17aaf04a7a550909cd46d', tris: 4717, prims: 2, mb: 0.24, plate: true, mat: 'strawberry_cake', url: 'https://mint.gg/free-3d-models/strawberry-layer-cake', title: 'Strawberry Layer Cake' },
  { key: 'b1-food-coffee-cup', file: 'b1-food-coffee-cup.glb', src: [0.0995, 0.14, 0.10], size: 247176, sha: '91b3004c0e3b7c704ea6c5f65071b09b4c5ff3a54a52feca2a626f9f8011258f', tris: 4708, prims: 1, mb: 0.24, plate: false, mat: 'coffee_cup', url: 'https://mint.gg/free-3d-models/paper-takeaway-coffee-cup', title: 'Paper Takeaway Coffee Cup' },
];
const OLD4 = ['b1-food-chocolate-cake', 'b1-food-croissant', 'b1-food-hotdog', 'b1-food-waffle'];
const ALL6 = [...OLD4, 'b1-food-strawberry-cake', 'b1-food-coffee-cup'];

test('E1. glb.js — v5 2키 등록(fixture·실측 치수) · 음식 키 6종 완전체(기존 4종 유지)', () => {
  assert.match(glbSrc, /'b1-food-strawberry-cake': \{ file: 'b1-food-strawberry-cake\.glb', src: \[0\.24, 0\.133, 0\.24\], fixture: true \},/);
  assert.match(glbSrc, /'b1-food-coffee-cup': \{ file: 'b1-food-coffee-cup\.glb', src: \[0\.0995, 0\.14, 0\.10\], fixture: true \},/);
  // 음식 키 6종(중복·누락 0) — 기존 4종 그대로 + 새 2종
  const foodKeys = [...glbSrc.matchAll(/'(b1-food-[a-z-]+)':\s*\{/g)].map((m) => m[1]);
  assert.equal(foodKeys.length, 6, 'b1-food 키 6개');
  assert.deepEqual([...new Set(foodKeys)].sort(), [...ALL6].sort());
  for (const k of ALL6) assert.match(glbSrc, new RegExp(`'${k}': \\{ file: '${k}\\.glb', src: \\[[^\\]]+\\], fixture: true \\},`), k);
  // LOD1 변형은 등록하지 않는다(같은 패키지의 별도 파일 — 저장소에 없음)
  for (const f of ['b1-food-strawberry-cake-lod1.glb', 'b1-food-coffee-cup-lod1.glb']) assert.equal(fs.existsSync(path.join(glbDir, f)), false, f + ' 없어야 함');
});

function readGlb(file) {
  const buf = fs.readFileSync(path.join(glbDir, file));
  const jsonLen = buf.readUInt32LE(12);
  return { buf, json: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')), bin0: 20 + jsonLen + 8 };
}
function webpDims(b) {
  const ck = b.subarray(12, 16).toString('ascii');
  if (ck === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (ck === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  if (ck === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error('알 수 없는 WebP 청크 ' + ck);
}

test('E2. v5 meshopt GLB 2개 — 크기·sha256·GLB 매직 · 프리미티브(2·1) · tris(4,717·4,708) · 치수 · 피벗(minY 0 · X/Z 중심 0)', () => {
  let totalPrims = 0, totalTris = 0;
  for (const f of V5) {
    const p = path.join(glbDir, f.file);
    assert.ok(fs.existsSync(p), f.file + ' 없음');
    const buf = fs.readFileSync(p);
    assert.equal(buf.length, f.size, f.file + ' 크기');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), f.sha, f.file + ' sha256');
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', f.file + ' GLB 매직');
    const { json } = readGlb(f.file);
    const prims = [];
    let tris = 0, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const m of json.meshes) for (const pr of m.primitives) {
      const acc = json.accessors[pr.indices];
      const pa = json.accessors[pr.attributes.POSITION];
      prims.push({ mat: json.materials[pr.material].name, tris: acc.count / 3, min: pa.min, max: pa.max });
      tris += acc.count / 3;
      for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], pa.min[i]); mx[i] = Math.max(mx[i], pa.max[i]); }
    }
    assert.equal(prims.length, f.prims, f.file + ' 프리미티브 수');
    assert.equal(tris, f.tris, f.file + ' tris');
    const dims = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(dims[i] - f.src[i]) < 1e-3, `${f.file} dim[${i}] ${dims[i].toFixed(4)} ≈ ${f.src[i]}`);
    // 피벗: 바닥 y=0 · X/Z 중심 0 → 쟁반 윗면 y 에 그대로 안착
    assert.ok(Math.abs(mn[1]) < 1e-6, f.file + ' minY 0');
    assert.ok(Math.abs(mn[0] + mx[0]) < 1e-4 && Math.abs(mn[2] + mx[2]) < 1e-4, f.file + ' X/Z 중심 0');
    // 본체 재질 1개(정면 +Z · 단일 메시) + 딸기케이크만 자체 제작 세라믹 접시(720 tris, 바닥 y 0)
    assert.equal(prims[0].mat, f.mat, f.file + ' 본체 재질 ' + f.mat);
    const plates = prims.filter((pr) => pr.mat === 'ceramic_ivory_matte');
    if (f.plate) {
      assert.equal(plates.length, 1, f.file + ' 접시 프리미티브 1개');
      assert.equal(plates[0].tris, 720, f.file + ' 접시 720 tris');
      assert.ok(Math.abs(plates[0].min[1]) < 1e-6, f.file + ' 접시 바닥이 피벗 y 0');
      assert.ok(Math.abs((plates[0].max[0] - plates[0].min[0]) - f.src[0]) < 1e-3, f.file + ' 접시 = 최대 지름 0.24');
    } else {
      assert.equal(plates.length, 0, f.file + ' 접시 없음(테이크아웃 컵)');
      assert.equal(prims.length, 1, f.file + ' 단일 프리미티브');
    }
    // 텍스처 3장 WebP — 알베도 512² · 노멀 512² · ORM 256² (v2 4종의 노멀 256²와 다름)
    const { bin0 } = readGlb(f.file);
    assert.equal(json.images.length, 3, f.file + ' 텍스처 3장');
    const dimsTex = json.images.map((im) => { const bv = json.bufferViews[im.bufferView]; const d = buf.subarray(bin0 + (bv.byteOffset || 0), bin0 + (bv.byteOffset || 0) + bv.byteLength); assert.equal(im.mimeType, 'image/webp'); return webpDims(d); });
    assert.deepEqual(dimsTex, [[512, 512], [512, 512], [256, 256]], f.file + ' 텍스처 크기 alb 512 · nor 512 · orm 256');
    assert.ok(json.extensionsUsed.includes('EXT_meshopt_compression') && json.extensionsUsed.includes('EXT_texture_webp'));
    totalPrims += prims.length; totalTris += tris;
  }
  assert.equal(totalPrims, 3, 'v5 2종 draw call = 프리미티브 2+1');
  assert.equal(totalTris, 9425, 'v5 2종 합계 tris');
});

test('E3. credits.json — v5 2종 mint.gg CC0 1.0 출처(URL·라이선스 링크) + 크기·tris · 기존 4종 CC BY 4.0 유지', () => {
  const credits = JSON.parse(fs.readFileSync(path.join(glbDir, 'credits.json'), 'utf8'));
  const by = Object.fromEntries(credits.map((c) => [c.file, c]));
  for (const f of V5) {
    const c = by[f.file];
    assert.ok(c, f.file + ' 크레딧 없음');
    assert.equal(c.source, 'mint-gg');
    assert.match(c.title, /MGD B1 PROP/);
    assert.match(c.title, /v5/);
    assert.equal(c.url, f.url);
    assert.match(c.license, /CC0 1\.0/);
    assert.match(c.license, /https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\//);
    assert.ok(c.license.includes(f.title), f.file + ' 원본 제목 ' + f.title);
    assert.ok(c.license.includes('mint.gg'));
    assert.equal(c.mb, f.mb);
    assert.equal(c.tris, f.tris);
    assert.deepEqual(c.extensions, ['EXT_meshopt_compression', 'EXT_texture_webp']);
  }
  // 기존 4종 크레딧은 손대지 않았다
  for (const k of OLD4) {
    const c = by[k + '.glb'];
    assert.equal(c.source, 'nvidia-simready');
    assert.match(c.license, /CC BY 4\.0/);
  }
});

/* ================= F. 6종 배치 — 12세트 (열×2+행) mod 6 ================= */
test('F1. 6종 배치 — 6종 각 2세트 · 딸기케이크 (가운데 r2 · 동쪽 r0) · 커피컵 (가운데 r3 · 동쪽 r1) · 이웃끼리 다른 종류', () => {
  assert.match(fh, /const foodType = FOOD_TYPES\[\(foodCol \* 2 \+ foodRow\) % 6\];/);
  const cols = [-4.9, 0, 4.9], rows = [-8.2, -4.4, -0.6, 3.2];
  const grid = {}, counts = Object.fromEntries(ALL6.map((k) => [k, 0]));
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
    const key = ALL6[(c * 2 + r) % 6];
    grid[`${c},${r}`] = key; counts[key]++;
  }
  assert.deepEqual(counts, Object.fromEntries(ALL6.map((k) => [k, 2])), '6종 각 2세트');
  // 새 2종 자리 — 가운데 열 남쪽(r2 딸기 → r3 커피) · 동쪽 열 북쪽(r0 딸기 → r1 커피)
  assert.equal(grid['1,2'], 'b1-food-strawberry-cake'); assert.equal(grid['1,3'], 'b1-food-coffee-cup');
  assert.equal(grid['2,0'], 'b1-food-strawberry-cake'); assert.equal(grid['2,1'], 'b1-food-coffee-cup');
  for (let c = 0; c < 3; c++) for (let r = 0; r < 4; r++) {
    if (c < 2) assert.notEqual(grid[`${c},${r}`], grid[`${c + 1},${r}`], `가로 이웃 (${c},${r})`);
    if (r < 3) assert.notEqual(grid[`${c},${r}`], grid[`${c},${r + 1}`], `세로 이웃 (${c},${r})`);
  }
  // 기존 4종도 여전히 2세트씩 남아 있다
  for (const k of OLD4) assert.equal(counts[k], 2, k + ' 2세트');
  void cols; void rows;
});

test('F2. 높이·수평 정합 — 새 2종도 쟁반 내부 판 윗면 y 0.817 에 바닥이 정확히 닿는다(뜸 0 · 파묻힘 0) · 쟁반 안에 여유', () => {
  assert.match(fh, /const FOOD_TOP_Y = 0\.817;/);
  assert.match(fh, /foodPlaces\[foodType\.key\]\.push\(\{ position: \[trayX \* EXP, FOOD_TOP_Y, trayZ \* EXP\], yaw: foodYaw \}\);/);
  const mInsert = fh.match(/addBox\(g, 0\.34, 0\.024, 0\.26, trayMat, trayX, ([\d.]+), trayZ, \{ receive: false \}\);/);
  assert.ok(mInsert, '쟁반 안쪽 판 addBox 없음');
  assert.ok(Math.abs((+mInsert[1] + 0.024 / 2) - 0.817) < 1e-9, '쟁반 판 윗면 0.817 = FOOD_TOP_Y');
  // 쟁반 내부(0.34×0.26 design = 0.459×0.351m world) — 딸기케이크 접시 r 0.12 · 커피컵 r 0.05
  const TRAY_HW = 0.34 / 2 * EXP, TRAY_HD = 0.26 / 2 * EXP;
  for (const f of V5) {
    const r = Math.max(f.src[0], f.src[2]) / 2;
    assert.ok(r <= TRAY_HD - 0.04, `${f.key} 반지름 ${r} ≤ 쟁반 반깊이 − 4cm`);
    assert.ok(r <= TRAY_HW - 0.04, `${f.key} 반지름 ${r} ≤ 쟁반 반폭 − 4cm`);
    // 쟁반 중심에 단독 배치 — 접시/컵 중심 = 쟁반 중심(월드 trayX·trayZ × EXP)
    assert.ok(TRAY_HD > r && TRAY_HW > r, f.key + ' 쟁반 안');
  }
  // 커피컵은 접시 없이 컵 혼자 쟁반 위에 선다(높이 0.14m → 윗면 0.957, 테이블 위 코드 컵 0.895·빨대 1.01 보다 낮다)
  const cup = V5.find((f) => f.key === 'b1-food-coffee-cup');
  assert.ok(Math.abs(0.817 + cup.src[1] - 0.957) < 1e-6, '커피컵 윗면 0.957');
});

/* ================= G. 커피컵 폴백 — 테이블 위 코드 음료컵·빨대 ================= */
test('G1. 커피컵 2세트 폴백 — 코드 접시·음료컵·빨대를 그 종류의 폴백 그룹에 넣어 GLB 가 붙으면 함께 숨김 · 다른 10세트는 종전 그대로', () => {
  const blk = fh.slice(fh.indexOf('for (const [x, z] of spots) {'), fh.indexOf('// 실사 음식 6종 마운트'));
  assert.match(blk, /const foodCupTable = foodType\.key === 'b1-food-coffee-cup';/);
  assert.match(blk, /cup\.position\.set\(x \+ 0\.2, 0\.83, z - 0\.2\); \(foodCupTable \? foodFallbackG\[foodType\.key\] : g\)\.add\(cup\);/);
  assert.match(blk, /addBox\(foodCupTable \? foodFallbackG\[foodType\.key\] : g, 0\.02, 0\.12, 0\.02, M\.ivory, x \+ 0\.2, 0\.95, z - 0\.2, \{ receive: false \}\);/);
  // 커피컵 폴백 그룹도 다른 종류와 같은 규칙(noMerge 그룹 → 재질별 병합 → GLB 적용 순간 숨김)으로 처리된다
  assert.match(fh, /const foodFb = new THREE\.Group\(\); foodFb\.name = 'b1-food-fallback:' \+ ft\.key; foodFb\.userData\.noMerge = true; g\.add\(foodFb\);/);
  assert.match(fh, /mergeStaticGroup\(foodFb\);/);
  const mountBlk = fh.slice(fh.indexOf('for (const ft of FOOD_TYPES) {\n    const foodFb'), fh.indexOf('// GLB 마운트(월드 스케일, primitive 별 InstancedMesh'));
  assert.match(mountBlk, /mountGLBInstanced\(foodG, ft\.key, foodPlaces\[ft\.key\], \{/);
  assert.match(mountBlk, /onApplied: \(\) => \{ foodFb\.visible = false; \},/);
  // 기존 코드 디시·접시·쟁반·냅킨·콜라이더 줄은 그대로(다른 단위 테스트 리터럴 보존)
  assert.match(blk, /addBox\(g, 0\.46, 0\.03, 0\.34, M\.steel, trayX, 0\.785, trayZ, \{ receive: false \}\);/);
  assert.match(blk, /addBox\(g, 0\.34, 0\.024, 0\.26, trayMat, trayX, 0\.805, trayZ, \{ receive: false \}\);/);
  assert.match(blk, /addBox\(g, 0\.14, 0\.06, 0\.14, M\.ivory, x \+ 0\.06, 0\.79, z - 0\.28, \{ receive: false \}\);/);
  assert.match(blk, /W\.addCollider\(x - 0\.56, x \+ 0\.56, z - 0\.56, z \+ 0\.56, \{ floor: def\.code, tag: 'table' \}\);/);
});
