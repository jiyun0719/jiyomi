/* B1 부스 소파 딥 카멜 가죽 톤다운 + AO + 바닥 접촉 그림자 단위 검증 — feat/b1-v5-atelier-20261231 (2026-12-31)
   실행: node --test dept-store-3d-demo/tests/b1_sofa_tone_unit_test.mjs
   A. GLB 재질 — boucle_ivory → camel_leather(딥 카멜 가죽) · roughness 0.45~0.60 · metallic 0 · roughnessMap/normalMap
   B. 텍스처 3장(base/normal/rough) + b02·b03 바이트 동일 → reuseTexFrom 공유 유지(VRAM +1.0 MiB)
   C. 버텍스 AO(COLOR_0) — boucle 프리미티브에 유지 · 지오메트리(정점·삼각형·바운딩박스) 불변 · meshopt 무손실(float) 유지
   D. floors.js — 부스 소파 12대 바닥 접촉 그림자 InstancedMesh 2개(2 draw call) · castShadow:false · 투명·depthWrite:false·polygonOffset */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const glbDir = path.join(root, 'assets', 'glb');
const floorsSrc = fs.readFileSync(path.join(root, 'js', 'floors.js'), 'utf8');

function readGlb(file) {
  const buf = fs.readFileSync(path.join(glbDir, file));
  const magic = buf.subarray(0, 4).toString('ascii');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen + 8;
  const bin = buf.subarray(binOff);
  return { buf, magic, json, bin };
}
function imageBytes(g, name) {
  const im = g.json.images.find((i) => i.name === name);
  assert.ok(im, name + ' 이미지 없음');
  const bv = g.json.bufferViews[im.bufferView];
  return g.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
}
const B02 = readGlb('b1-sofa-booth.glb');
const B03 = readGlb('b1-sofa-booth-long.glb');
const G = { b02: B02, b03: B03 };

/* ================= A. 재질 ================= */
test('A1. 딥 카멜 가죽 재질 — boucle_ivory → camel_leather · roughness 0.45~0.60 · metallic 0 · roughnessMap·normalMap', () => {
  for (const [tag, g] of Object.entries(G)) {
    const names = g.json.materials.map((m) => m.name);
    assert.equal(names.includes('boucle_ivory'), false, tag + ' 구 부클레 재질 제거');
    const m = g.json.materials.find((x) => x.name === 'camel_leather');
    assert.ok(m, tag + ' camel_leather 없음');
    const pbr = m.pbrMetallicRoughness;
    assert.ok(pbr.roughnessFactor >= 0.45 && pbr.roughnessFactor <= 0.60, tag + ' 가죽 roughness 0.45~0.60');
    assert.equal(pbr.metallicFactor, 0, tag + ' metallic 0');
    assert.ok(!pbr.baseColorFactor || pbr.baseColorFactor.every((v) => v === 1), tag + ' baseColorFactor 흰색(색은 텍스처)');
    assert.ok(pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined, tag + ' baseColorTexture');
    assert.ok(pbr.metallicRoughnessTexture && pbr.metallicRoughnessTexture.index !== undefined, tag + ' metallicRoughnessTexture(러프니스)');
    assert.ok(m.normalTexture && m.normalTexture.index !== undefined, tag + ' normalTexture(가죽 그레인)');
    // 월넛·브러시드골드 재질은 그대로
    const w = g.json.materials.find((x) => x.name === 'walnut');
    const gold = g.json.materials.find((x) => x.name === 'brushed_gold');
    assert.equal(w.pbrMetallicRoughness.roughnessFactor, 0.58, tag + ' 월넛 유지');
    assert.equal(gold.pbrMetallicRoughness.metallicFactor, 0.92, tag + ' 황동 유지');
  }
});

/* ================= B. 텍스처 · 공유 ================= */
test('B1. 텍스처 5장 — camel_leather base/normal/rough + walnut 2장 · 모두 WebP 512×512', () => {
  const want = ['camel_leather_base', 'camel_leather_normal', 'camel_leather_rough', 'walnut_base', 'walnut_normal'];
  for (const [tag, g] of Object.entries(G)) {
    assert.equal(g.json.images.length, 5, tag + ' 이미지 5장');
    for (const n of want) {
      const bytes = imageBytes(g, n);
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', n + ' RIFF');
      assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', n + ' WEBP');
      assert.equal(g.json.images.find((i) => i.name === n).mimeType, 'image/webp');
    }
    // 텍스처 → 이미지 연결(EXT_texture_webp)이 모두 유효
    for (const t of g.json.textures) {
      const src = t.extensions.EXT_texture_webp.source;
      assert.ok(src >= 0 && src < g.json.images.length, tag + ' 텍스처 source 인덱스');
    }
    assert.deepEqual(g.json.extensionsRequired.includes('EXT_meshopt_compression'), true);
  }
});
test('B2. b02·b03 텍스처 5장 바이트 동일 + 재질·텍스처 이름 동일 → reuseTexFrom 공유 유지(VRAM +1.0 MiB)', () => {
  for (const n of ['camel_leather_base', 'camel_leather_normal', 'camel_leather_rough', 'walnut_base', 'walnut_normal']) {
    const a = crypto.createHash('sha256').update(imageBytes(B02, n)).digest('hex');
    const b = crypto.createHash('sha256').update(imageBytes(B03, n)).digest('hex');
    assert.equal(a, b, n + ' b02↔b03 바이트 동일해야 reuseTexFrom 이 공유');
  }
  // glb.js reuseTexFrom 키 = material.name | slot | texture.name — 두 파일 재질명 동일 확인
  for (const g of [B02, B03]) assert.ok(g.json.materials.some((m) => m.name === 'camel_leather'));
  // 새 텍스처는 512×512 (fixture 상한 512 → shrink 없음 · 1장당 1.00 MiB)
  const base = imageBytes(B02, 'camel_leather_base');
  assert.ok(base.length > 2000, '평탄 단색(1.3KB)이 아닌 가죽 그레인 텍스처');
  assert.ok(imageBytes(B02, 'camel_leather_normal').length > 10000, '가죽 노멀맵');
  assert.ok(imageBytes(B02, 'camel_leather_rough').length > 10000, '러프니스맵');
});

/* ================= C. 버텍스 AO · 지오메트리 불변 ================= */
test('C1. 버텍스 AO(COLOR_0) 유지 · 지오메트리·바운딩박스·삼각형 수 불변 · meshopt 무손실(float)', () => {
  const exp = {
    b02: { verts: 4146, idx: 21486, min: [-1.1299999952316284, 0.3890979588031769, -0.44999998807907104], max: [1.1299999952316284, 0.9700000286102295, 0.44999998807907104] },
    b03: { verts: 4399, idx: 21258, min: [-1.5499999523162842, 0.3893696367740631, -0.44999998807907104], max: [1.5499999523162842, 0.9700000286102295, 0.44999998807907104] },
  };
  for (const [tag, g] of Object.entries(G)) {
    const e = exp[tag];
    const mat = g.json.materials.findIndex((m) => m.name === 'camel_leather');
    const pr = g.json.meshes[0].primitives.find((p) => p.material === mat);
    assert.ok(pr, tag + ' camel_leather 프리미티브');
    for (const k of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TANGENT', 'COLOR_0']) assert.ok(pr.attributes[k] !== undefined, tag + ' ' + k);
    const pos = g.json.accessors[pr.attributes.POSITION];
    const col = g.json.accessors[pr.attributes.COLOR_0];
    assert.equal(pos.count, e.verts, tag + ' 정점 수');
    assert.equal(col.count, e.verts, tag + ' COLOR_0 = POSITION 수');
    assert.equal(pos.componentType, 5126, tag + ' POSITION float32(양자화 없음)');
    assert.equal(col.componentType, 5126, tag + ' COLOR_0 float32');
    assert.deepEqual(pos.min, e.min, tag + ' min 불변');
    assert.deepEqual(pos.max, e.max, tag + ' max 불변');
    assert.equal(g.json.accessors[pr.indices].count, e.idx, tag + ' 인덱스 수(삼각형 불변)');
    assert.equal(g.json.extensionsUsed.includes('KHR_mesh_quantization'), false, tag + ' 양자화 미도입');
    // meshopt 는 버퍼뷰 확장(압축) + fallback 버퍼만 — 원본과 같은 방식
    assert.equal(g.json.extensionsRequired.includes('EXT_meshopt_compression'), true);
    assert.ok(g.json.buffers.some((b) => b.extensions && b.extensions.EXT_meshopt_compression && b.extensions.EXT_meshopt_compression.fallback), tag + ' meshopt fallback 버퍼');
    // 월넛·황동 프리미티브 수 유지(3 prims)
    assert.equal(g.json.meshes[0].primitives.length, 3, tag + ' 3 prims');
  }
});

/* ================= D. 바닥 접촉 그림자 (floors.js) ================= */
test('D1. 소스 — 부스 소파 12대 접촉 그림자 InstancedMesh 2개(2 draw call) · castShadow:false · transparent/depthWrite:false/polygonOffset', () => {
  const fhStart = floorsSrc.indexOf('function buildFoodHall(');
  const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
  const fh = floorsSrc.slice(fhStart, fhEnd);
  assert.ok(fhStart >= 0 && fhEnd > fhStart);
  // 종류별 1 call — b02 8대 · b03 4대
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-short', boothShort, 2\.26\);/);
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-long', boothLong, 3\.10\);/);
  assert.match(fh, /new THREE\.InstancedMesh\(geo, mat, list\.length\)/);
  // 성능 원칙 — castShadow:false 유지 · 그림자 패스 비용 0
  assert.match(fh, /im\.castShadow = false; im\.receiveShadow = false;/);
  assert.match(fh, /im\.name = name;/);
  // 투명 알파 텍스처 · depthWrite:false · polygonOffset · y 0.010
  assert.match(fh, /transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2/);
  assert.match(fh, /v\.set\(pl\.position\[0\], 0\.010, pl\.position\[2\]\)/);
  assert.match(fh, /new THREE\.CanvasTexture\(cv\)/);
  assert.match(fh, /const PAD = 0\.30/);
  assert.match(fh, /boothG\.add\(im\);/);
  // 12대 배치 목록(boothShort 8 · boothLong 4)은 기존 mountGLBInstanced 그대로
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-sofa-booth', boothShort, \{/);
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-sofa-booth-long', boothLong, \{/);
});
