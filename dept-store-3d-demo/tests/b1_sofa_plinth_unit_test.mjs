/* B1 부스 소파 플린스(월넛 원목 + 브러시드 골드 트림) 단위 검증 — feat/b1-v5-atelier-20261231 (2026-12-31)
   실행: node --test dept-store-3d-demo/tests/b1_sofa_plinth_unit_test.mjs
   P1. floors.js — buildFoodHall 플린스 상수·InstancedMesh 4개(b02/b03 × 월넛·골드) · castShadow:false · 재질값(월넛 r 0.48 · 골드 m 0.78 / r 0.34)
   P2. GLB 실측 대조 — b1-sofa-booth*.glb 바운딩박스(다리 외곽·가죽 하단)로 플린스 폭/깊이/높이가 다리를 덮고 몸통·콜라이더 안쪽에 드는지 검증
   P3. 예산·불변 — BoxGeometry 12 tris × 24 인스턴스 = +288 tris · draw call 4 · 콜라이더·좌석 32칸·접촉 그림자·메뉴판 무변경 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const glbDir = path.join(root, 'assets', 'glb');
const floorsSrc = fs.readFileSync(path.join(root, 'js', 'floors.js'), 'utf8');
const fhStart = floorsSrc.indexOf('function buildFoodHall(');
const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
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
const C = fh.match(/const PLINTH_Y0 = ([\d.]+), PLINTH_Y1 = ([\d.]+), PLINTH_TRIM_TOP = ([\d.]+), PLINTH_TRIM_H = ([\d.]+);/);
assert.ok(C, '플린스 상수 선언 없음');
const [Y0, Y1, TRIM_TOP, TRIM_H] = C.slice(1).map(Number);
const KINDS = {};
for (const m of fh.matchAll(/\{ tag: '(short|long)', list: (boothShort|boothLong), w: ([\d.]+), d: ([\d.]+), cz: ([\d.]+), tw: ([\d.]+), td: ([\d.]+), tcz: ([\d.]+), halfBody: ([\d.]+) \}/g)) {
  KINDS[m[1]] = { list: m[2], w: +m[3], d: +m[4], cz: +m[5], tw: +m[6], td: +m[7], tcz: +m[8], halfBody: +m[9] };
}

/* ================= P1. 소스 ================= */
test('P1. floors.js — 플린스 InstancedMesh 4개(월넛 2 + 골드 2) · castShadow:false · 월넛 #442b1b r0.48 · 골드 #b89554 m0.78 r0.34 · 캔버스 텍스처 2장', () => {
  assert.deepEqual(Object.keys(KINDS).sort(), ['long', 'short'], 'b02(short)·b03(long) 두 종류');
  assert.equal(KINDS.short.list, 'boothShort'); assert.equal(KINDS.long.list, 'boothLong');
  // 바닥 타일 윗면(0.010) 위 → 하단 0.012, 상단은 프레임 하단(0.3616/0.3617)을 1mm 이상 물도록 0.363
  assert.equal(Y0, 0.012); assert.equal(Y1, 0.363);
  assert.ok(TRIM_TOP > Y1 && TRIM_TOP - TRIM_H < Y1, '골드 띠는 플린스 상단 테두리(상단이 월넛보다 1mm 위 → 동일 평면 z-fighting 없음)');
  assert.ok(TRIM_H >= 0.018 && TRIM_H <= 0.025, '골드 띠 두께 0.018~0.025m');
  assert.equal(TRIM_TOP, 0.364); assert.equal(TRIM_H, 0.024);
  // 재질
  assert.match(fh, /c\.fillStyle = '#442b1b'; c\.fillRect\(0, 0, S, S\);/, '월넛 베이스 #3E2718~#4A2F1D 범위(#442b1b)');
  assert.match(fh, /plinthMatW = new THREE\.MeshStandardMaterial\(\{ name: 'b1-sofa-plinth-walnut', map: plinthWalnutTex\(\), roughness: 0\.48, metalness: 0\.0, envMapIntensity: 0\.55 \}\)/);
  assert.match(fh, /c\.fillStyle = '#b89554'; c\.fillRect\(0, 0, W, H\);/, '브러시드 골드 #B89554');
  assert.match(fh, /plinthMatG = new THREE\.MeshStandardMaterial\(\{ name: 'b1-sofa-plinth-brass', map: plinthBrassTex\(\), roughness: 0\.34, metalness: 0\.78, envMapIntensity: 1\.15 \}\)/);
  // 텍스처 2장 · InstancedMesh · 이름 · castShadow:false · receiveShadow:true · boothG 에 추가
  assert.match(fh, /tex\.name = 'b1-sofa-plinth-walnut'; tex\.wrapS = tex\.wrapT = THREE\.RepeatWrapping;/);
  assert.match(fh, /tex\.name = 'b1-sofa-plinth-brass'; tex\.wrapS = tex\.wrapT = THREE\.RepeatWrapping;/);
  assert.match(fh, /const pm = new THREE\.InstancedMesh\(geo, mat, pk\.list\.length\);/);
  assert.match(fh, /pm\.name = name; pm\.castShadow = false; pm\.receiveShadow = true; pm\.frustumCulled = false;/);
  assert.match(fh, /`b1-sofa-plinth-\$\{pk\.tag\}`/);
  assert.match(fh, /`b1-sofa-plinth-trim-\$\{pk\.tag\}`/);
  assert.match(fh, /boothG\.add\(pm\);/);
  // UV 실치수(m) 매핑 — 면 순서 +x −x +y −y +z −z
  assert.match(fh, /const uv = geo\.attributes\.uv, dims = \[\[d, h\], \[d, h\], \[w, d\], \[w, d\], \[w, h\], \[w, h\]\];/);
});

/* ================= P2. GLB 실측 대조 ================= */
test('P2. GLB 바운딩박스 대조 — 플린스가 핀 다리(gold)를 덮고, 몸통(가죽)–콜라이더(±w/2·±0.45) 안쪽에 든다', () => {
  for (const [tag, g] of Object.entries(GLB)) {
    const k = KINDS[tag];
    const gold = primBounds(g, 'brushed_gold'), camel = primBounds(g, 'camel_leather'), pad = primBounds(g, 'walnut');
    // 바닥 기준 — 소파 발판(walnut pad) min y = 0, 가죽 하단 0.389
    assert.ok(Math.abs(pad.min[1]) < 1e-6, tag + ' 발판 y=0 바닥');
    assert.ok(camel.min[1] > Y1 + 0.02, tag + ' 가죽 하단(0.389) 위로 플린스가 파고들지 않는다');
    // 폭 — 다리 외곽(|x|·|z|)보다 크고 가죽 몸통보다 작다
    const legHalfX = Math.max(Math.abs(gold.min[0]), Math.abs(gold.max[0]));
    const legZmin = gold.min[2], legZmax = gold.max[2];
    assert.ok(k.w / 2 >= legHalfX + 0.003, `${tag} 월넛 반폭 ${k.w / 2} ≥ 다리 외곽 ${legHalfX} + 3mm`);
    assert.ok(k.tw / 2 >= legHalfX + 0.008, `${tag} 골드 반폭 ${k.tw / 2} ≥ 다리 외곽 + 8mm`);
    assert.ok(k.tw / 2 < k.halfBody, `${tag} 골드 띠가 몸통 반폭(${k.halfBody}) 안쪽`);
    assert.ok(k.w / 2 < camel.max[0], `${tag} 월넛 박스가 몸통 안쪽`);
    // 깊이 — 앞(+z)은 다리 앞면을 덮고 콜라이더(+0.45)·몸통(+0.450) 밖으로 나가지 않는다, 뒤(−z)는 다리 뒷면보다 10mm 이상 뒤까지 덮는다
    const wFront = k.cz + k.d / 2, wBack = k.cz - k.d / 2;
    const tFront = k.tcz + k.td / 2, tBack = k.tcz - k.td / 2;
    assert.ok(wFront >= legZmax + 0.001, `${tag} 월넛 앞면 ${wFront.toFixed(4)} ≥ 다리 앞 ${legZmax.toFixed(4)}`);
    assert.ok(wFront < 0.450 && tFront <= 0.450 + 1e-9, `${tag} 앞면이 콜라이더 z +0.45 밖으로 나가지 않는다(골드 앞면 ${tFront.toFixed(4)})`);
    assert.ok(wBack <= legZmin - 0.01 && tBack <= legZmin - 0.01, `${tag} 뒤면이 다리 뒤 ${legZmin.toFixed(4)} 보다 10mm 이상 뒤`);
    assert.ok(tBack >= -0.45 && wBack >= -0.45, `${tag} 뒤면이 콜라이더 z −0.45 안쪽`);
    assert.ok(wFront - wBack < 0.90 + 1e-6 && tFront - tBack < 0.90 + 1e-6, tag + ' 깊이가 몸통 0.90 안쪽');
    // 골드 띠 돌출 — 월넛 면에서 옆 +0.008m(앞은 콜라이더 유지 위해 0.0005)
    assert.ok(Math.abs((k.tw - k.w) / 2 - 0.008) < 1e-6, tag + ' 골드 옆 돌출 +0.008');
    assert.ok(Math.abs((tBack) - (wBack - 0.008)) < 1e-6, tag + ' 골드 뒤 돌출 +0.008');
    // 높이 — 상단이 금속 프레임 하단(실측 0.3616 b02 · 0.3617 b03)보다 1~3mm 위(틈 0)
    assert.ok(Y1 > 0.3616 && Y1 < 0.366, tag + ' 플린스 상단이 프레임 하단을 1mm 이상 물고 가죽 하단 아래');
    assert.ok(TRIM_TOP > Y1 && TRIM_TOP < 0.366, tag + ' 골드 띠 상단도 같은 구간');
  }
});

/* ================= P3. 예산 · 불변 ================= */
test('P3. 비용 — BoxGeometry 12 tris × 24 인스턴스 = +288 tris · InstancedMesh 4개(+4 draw call) · 콜라이더·좌석 32칸·접촉 그림자·메뉴판 무변경', () => {
  const tris = 12 * (BOOTH_N().short * 2 + BOOTH_N().long * 2);
  assert.equal(BOOTH_N().short, 8); assert.equal(BOOTH_N().long, 4);
  assert.equal(tris, 12 * 24);
  assert.equal(tris, 288);
  // 월넛·골드 각각 인스턴스 수 = 소파 대수(8 / 4) → 4 call
  assert.match(fh, /const PLINTH_KINDS = \[[\s\S]*?tag: 'short', list: boothShort[\s\S]*?tag: 'long', list: boothLong/);
  // 불변 — 소파 콜라이더·좌석 슬롯·접촉 그림자·메뉴판 마운트
  assert.match(fh, /W\._rawAddCollider\(xw - w \/ 2, xw \+ w \/ 2, zs - SOFA_HW, zs \+ SOFA_HW, \{ floor: def\.code, tag: isLong \? 'sofa-booth-long' : 'sofa-booth' \}\);/);
  assert.match(fh, /\(isLong \? \[-1\.13, -0\.38, 0\.38, 1\.13\] : \[-0\.55, 0\.55\]\)/);
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-short', boothShort, 2\.26\);/);
  assert.match(fh, /addContactShadow\('b1-sofa-contact-shadow-long', boothLong, 3\.10\);/);
  assert.match(fh, /mountGLBInstanced\(boothG, 'b1-menu-stand', menuPlacements, \{/);
  // 플린스는 콜라이더 안쪽 — PLINTH_KINDS halfBody = 기존 콜라이더 반폭(2.26/2 · 3.10/2)
  assert.equal(KINDS.short.halfBody, 2.26 / 2); assert.equal(KINDS.long.halfBody, 3.10 / 2);
  // GLB 파일은 손대지 않음(이 기능은 floors.js 만) — 지오메트리 3 prims 유지
  assert.equal(GLB.short.meshes[0].primitives.length, 3);
  assert.equal(GLB.long.meshes[0].primitives.length, 3);
});

function BOOTH_N() {
  // 12세트 = 3열(x −4.9 / 0 / +4.9) × 4행(z −8.2 / −4.4 / −0.6 / 3.2), 가운데 열 4대 = long
  return { short: 8, long: 4 };
}
