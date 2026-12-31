/* B1 v5 부스 소파(b02/b03) + 영문 메뉴판 v4 단위 검증 — 격리 브랜치 feat/b1-v5-atelier-20261231
   실행: node --test dept-store-3d-demo/tests/b1_v5_booth_unit_test.mjs
   A. GLB 레지스트리 — b1-sofa-booth(b02) · b1-sofa-booth-long(b03, b02 텍스처 공유) · b1-menu-stand(v4, texMax 1024)
   B. 에셋 파일 무결성 — meshopt GLB 3개 바이트 크기·sha256 · credits.json NVIDIA SimReady CC BY 4.0 표기
   C. 배치 기하 — 12세트(가운데 열 b03 4개 롱 4인 · 바깥 열 b02 8개 2인), 콜라이더·좌석 슬롯 32칸, 감사 동선 무침범 */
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

/* ================= A. GLB 레지스트리 ================= */
test('A1. glb.js — B1 v5 신규 3키 등록(치수·fixture·texMax·텍스처 공유)', () => {
  assert.match(glbSrc, /'b1-sofa-booth': \{ file: 'b1-sofa-booth\.glb', src: \[2\.26, 0\.97, 0\.90\], fixture: true \}/);
  assert.match(glbSrc, /'b1-sofa-booth-long': \{ file: 'b1-sofa-booth-long\.glb', src: \[3\.10, 0\.97, 0\.90\], fixture: true, reuseTexFrom: 'b1-sofa-booth' \}/);
  assert.match(glbSrc, /'b1-menu-stand': \{ file: 'b1-menu-stand\.glb', src: \[1\.02, 1\.81, 0\.42\], fixture: true, texMax: 1024 \}/);
  // texMax 옵션 — 지정 시 텍스처 축소 상한을 덮어쓴다(영문 메뉴판 1024×384 유지)
  assert.match(glbSrc, /const TEX_MAX = def\.texMax \|\| \(def\.fixture \? 512 : 256\);/);
  assert.match(glbSrc, /if \(def\.reuseTexFrom\)/);
  // ATELIER 7종은 이번 범위에서 제외 — 해당 키가 등록되지 않았는지
  for (const k of ['coat', 'dress', 'scarf', 'fedora', 'gloves', 'clothing_rack', 'hanger']) {
    assert.equal(new RegExp(`'${k}'\\s*:`).test(glbSrc), false, `ATELIER 키 ${k} 미등록이어야 함`);
  }
});

/* ================= B. 에셋 파일·크레딧 ================= */
const FILES = [
  ['b1-sofa-booth.glb', 432380, 'ac2a0d2e225f0c4f2b5d56ef018988590296fef3eb67b401cb773dcc8aeefaa5'],
  ['b1-sofa-booth-long.glb', 465376, '2f408f9462c79ba048cdaba59ba7d07c5224eb57df8887e5bd41613d188cc361'],
  ['b1-menu-stand.glb', 130692, '8076659904d8e9870e969c451f6e55dda7d50418d7c756a4e46a8724f3e4b1d3'],
];
test('B1. meshopt GLB 3개 존재 · 바이트 크기 · sha256 일치', () => {
  for (const [f, size, sha] of FILES) {
    const p = path.join(glbDir, f);
    assert.ok(fs.existsSync(p), f + ' 없음');
    const buf = fs.readFileSync(p);
    assert.equal(buf.length, size, f + ' 크기');
    assert.equal(crypto.createHash('sha256').update(buf).digest('hex'), sha, f + ' sha256');
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', f + ' GLB 매직');
  }
});
test('B2. credits.json — 소파 2종 NVIDIA SimReady CC BY 4.0 출처 + 메뉴판 자체 제작 표기', () => {
  const credits = JSON.parse(fs.readFileSync(path.join(glbDir, 'credits.json'), 'utf8'));
  const by = Object.fromEntries(credits.map((c) => [c.file, c]));
  for (const f of ['b1-sofa-booth.glb', 'b1-sofa-booth-long.glb']) {
    assert.ok(by[f], f + ' 크레딧 없음');
    assert.match(by[f].license, /NVIDIA SimReady/);
    assert.match(by[f].license, /CC BY 4\.0/);
    assert.match(by[f].license, /codepawl\/simready-glb/);
    assert.equal(by[f].source, 'nvidia-simready');
  }
  assert.match(by['b1-sofa-booth-long.glb'].license, /nvidia\/simready-assets/);
  assert.equal(by['b1-menu-stand.glb'].source, 'self');
  assert.match(by['b1-menu-stand.glb'].title, /menu_stand v4/);
});

/* ================= C. 배치 기하 (floors.js 소스 상수와 동일 식) ================= */
function placements() {
  // 소스 상수 고정(드리프트 방지)
  assert.match(floorsSrc, /const SOFA_GAP = 0\.30, SOFA_HW = 0\.45, TABLE_HALF = 0\.56 \* EXP;/);
  assert.match(floorsSrc, /const menuSpots = \[\[3\.3, 6\.9\], \[-3\.3, 6\.9\]\];/);
  const SOFA_GAP = 0.30, SOFA_HW = 0.45, TABLE_HALF = 0.56 * EXP;
  const OFF = TABLE_HALF + SOFA_GAP + SOFA_HW;
  const spots = [];
  for (const x of [-4.9, 0, 4.9]) for (const z of [-8.2, -4.4, -0.6, 3.2]) spots.push([x, z]);
  const out = [];
  for (const [x, z] of spots) {
    const xw = x * EXP, zw = z * EXP, isLong = x === 0, w = isLong ? 3.10 : 2.26;
    const northRow = z === -8.2;
    const yaw = northRow ? Math.PI : 0;
    const zs = zw + (northRow ? OFF : -OFF);
    out.push({ kind: isLong ? 'long' : 'short', xw, zw, zs, yaw, w, box: { x1: xw - w / 2, x2: xw + w / 2, z1: zs - SOFA_HW, z2: zs + SOFA_HW },
      table: { x1: xw - TABLE_HALF, x2: xw + TABLE_HALF, z1: zw - TABLE_HALF, z2: zw + TABLE_HALF },
      seats: (isLong ? [-1.13, -0.38, 0.38, 1.13] : [-0.55, 0.55]).map((dx) => ({ x: xw + dx, z: zs, yaw })) });
  }
  return out;
}
const B = placements();
const inter = (a, b, m = 0) => a.x1 < b.x2 + m && a.x2 > b.x1 - m && a.z1 < b.z2 + m && a.z2 > b.z1 - m;

test('C1. 부스 분배 — 12세트 · 가운데 열(4) b03 롱 4인 · 바깥 두 열(8) b02 2인 · 좌석 슬롯 32칸', () => {
  assert.equal(B.length, 12);
  assert.equal(B.filter((b) => b.kind === 'long').length, 4);
  assert.equal(B.filter((b) => b.kind === 'short').length, 8);
  for (const b of B) assert.equal(b.kind === 'long', b.xw === 0, '가운데 열 = 롱 부스');
  assert.equal(B.reduce((s, b) => s + b.seats.length, 0), 32);
  assert.equal(B.filter((b) => b.kind === 'long').reduce((s, b) => s + b.seats.length, 0), 16);
  assert.equal(B.filter((b) => b.kind === 'short').reduce((s, b) => s + b.seats.length, 0), 16);
});
test('C2. 소파 ↔ 식탁 간격 0.30m · 좌석은 소파 쿠션 안 · 서로 겹침 0', () => {
  for (const b of B) {
    const gap = b.zs > b.zw ? b.box.z1 - b.table.z2 : b.table.z1 - b.box.z2;
    assert.ok(Math.abs(gap - 0.30) < 1e-9, '식탁 간격 0.30m');
    // 소파 정면(+Z 회전 yaw)이 식탁을 향한다: yaw 0 → 식탁이 소파보다 +z(남), yaw π → 식탁이 -z(북)
    if (b.yaw === 0) assert.ok(b.zw > b.zs, 'yaw 0 소파는 식탁 북쪽(등이 북)에서 남을 향함');
    else assert.ok(b.zw < b.zs, 'yaw π 소파는 식탁 남쪽에서 북을 향함');
    for (const s of b.seats) {
      assert.ok(s.x > b.box.x1 && s.x < b.box.x2 && s.z > b.box.z1 && s.z < b.box.z2, '좌석이 소파 안');
      assert.equal(s.yaw, b.yaw);
    }
  }
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
    assert.equal(inter(B[i].box, B[j].box), false, `소파 겹침 ${i}/${j}`);
    assert.equal(inter(B[i].box, B[j].table), false, `소파-다른 식탁 겹침 ${i}/${j}`);
  }
});
test('C3. 감사 동선·식탁·메뉴판 무침범 — 중앙 z=12.6 띠 · 북측 z=−13.0 통로 · 메뉴판 자리 여유', () => {
  // 중앙 띠(x −3.5~3.5 · z 12.6 ±0.26)·북측 통로(z −13.0 ±0.26 · x −8~8)와 소파 AABB(안전 여유 0.26) 교차 0
  const bands = [
    { name: 'center_band', x1: -3.5, x2: 3.5, z1: 12.34, z2: 12.86 },
    { name: 'north_aisle', x1: -8, x2: 8, z1: -13.26, z2: -12.74 },
  ];
  for (const b of B) for (const band of bands) assert.equal(inter(b.box, band), false, `${band.name} 침범`);
  // 메뉴판 2대 — 소파·식탁·바(z 8.45~)·남쪽 식탁(z≤5.08)과 여유
  const menus = [[3.3, 6.9], [-3.3, 6.9]].map(([x, z]) => ({ box: { x1: x - 0.51, x2: x + 0.51, z1: z - 0.21, z2: z + 0.21 } }));
  const bar = { x1: -3.95, x2: 3.95, z1: 8.45, z2: 11.72 };
  for (const m of menus) {
    for (const b of B) { assert.equal(inter(m.box, b.box, 0.5), false, '메뉴판-소파 0.5m 여유'); assert.equal(inter(m.box, b.table, 0.5), false, '메뉴판-식탁 0.5m 여유'); }
    assert.equal(inter(m.box, bar, 1.0), false, '메뉴판-바 1.0m 여유');
    assert.ok(Math.abs((m.box.z1 + m.box.z2) / 2 - 6.9) < 1e-9);
  }
  // 소스가 같은 위치에 마운트하는지(문자열 고정)
  assert.match(floorsSrc, /mountGLBInstanced\(boothG, 'b1-sofa-booth', boothShort, \{/);
  assert.match(floorsSrc, /mountGLBInstanced\(boothG, 'b1-sofa-booth-long', boothLong, \{/);
  assert.match(floorsSrc, /mountGLBInstanced\(boothG, 'b1-menu-stand', menuPlacements, \{/);
  // 콜라이더 — 의자 제거 후 소파 12 + 메뉴판 2, 태그 고정 (buildFoodHall 본문 안에서만 검사 — 4F 서가 등 다른 'chair' 는 유지)
  assert.match(floorsSrc, /\{ floor: def\.code, tag: isLong \? 'sofa-booth-long' : 'sofa-booth' \}/);
  assert.match(floorsSrc, /\{ floor: def\.code, tag: 'menu-stand' \}/);
  const fhStart = floorsSrc.indexOf('function buildFoodHall(');
  assert.ok(fhStart >= 0, 'buildFoodHall 없음');
  const fhEnd = floorsSrc.indexOf('\nfunction buildB1Modern(', fhStart);
  assert.ok(fhEnd > fhStart, 'buildFoodHall 끝 없음');
  const fhSrc = floorsSrc.slice(fhStart, fhEnd);
  assert.equal(/tag: 'chair'/.test(fhSrc), false, 'B1 식품관 의자 콜라이더 제거');
  assert.equal(/\/\/ ── 의자 2개/.test(fhSrc), false, '기존 의자 2개 코드 제거');
});
