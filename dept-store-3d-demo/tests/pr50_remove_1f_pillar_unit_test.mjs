/* PR #50 1F 로비 동측 장식 기둥(9.0, 16.5) 제거 회귀 검증 — 2027-01-02
   실행: node --test dept-store-3d-demo/tests/pr50_remove_1f_pillar_unit_test.mjs
   A. js/store.js colSpots — PR #50 에서 동측 로비 기둥 [9.0, 16.5] 제거 후, 2027-01-02 PR #58 이 남은 흰 링 장식 기둥 3개
      (서벽 모서리 [-16.85,16.5] · 델리 [-12.7,0.8] · 명품관 [10.8,1.2])까지 전부 제거 → colSpots = [] (0개)
   B. 기둥 그룹(플루티드 대리석·황동 밴드·캐피털·발광 링) 과 콜라이더(tag 'pillar') 가 같은 루프에서 생성되므로
      colSpots 가 비면 메시·콜라이더 모두 사라진다 — 루프가 colSpots 단일 출처를 그대로 쓰는지 확인
   C. 같은 루프 밖의 로비 구성물(벽 포스터 3개·금 프레임 아트·벽면 마감·천장)은 손대지 않았다
   D. mgd006 FIXED 고정물 목록에 기둥(pillar1~4) 항목 0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const storeSrc = fs.readFileSync(path.join(root, 'js', 'store.js'), 'utf8');
const mgd006Src = fs.readFileSync(path.join(root, 'tests', 'mgd006_f1stage_unit_test.mjs'), 'utf8');

function colSpots(source) {
  const m = source.match(/const colSpots = (\[[^\]]*\]);/);
  assert.ok(m, 'colSpots 선언을 찾지 못함');
  return JSON.parse(m[1].replace(/\s+/g, ''));
}

test('A. 1F 장식 기둥 colSpots — PR #50 동측 (9.0,16.5) + PR #58 나머지 3개 전부 제거 → 빈 배열', () => {
  const spots = colSpots(storeSrc);
  assert.deepEqual(spots, [], 'colSpots = [] (남은 기둥 0개)');
  assert.equal(spots.length, 0);
  const codeOnly = storeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const coord of ['-16.85', '-12.7', '10.8', '9.0, 16.5']) {
    assert.equal(codeOnly.includes(coord), false, coord + ' 기둥 좌표 잔존');
  }
});

test('B. 기둥 메시·콜라이더 단일 출처 — colSpots 루프가 그룹(메시)과 콜라이더(tag pillar, ±0.35)를 함께 생성', () => {
  const loop = storeSrc.slice(storeSrc.indexOf('for (const [x, z] of colSpots) {'), storeSrc.indexOf('// 벽면 마감'));
  assert.ok(loop.length > 200, 'colSpots 루프 구간을 찾지 못함');
  assert.ok(loop.includes('new THREE.Group(); g.position.set(x, 0, z); scene.add(g);'), '기둥 그룹 생성 누락');
  assert.ok(loop.includes('new THREE.CylinderGeometry(0.24, 0.24, shaftH, 20)'), '플루티드 대리석 기둥 몸통 누락');
  assert.ok(loop.includes('new THREE.TorusGeometry(0.30, 0.02, 6, 28)'), '발광 업라이트 링 누락');
  assert.ok(loop.includes("W.addCollider(x - 0.35, x + 0.35, z - 0.35, z + 0.35, { floor: 0, tag: 'pillar' });"), '기둥 콜라이더 누락');
  // 주석을 뺀 코드에 (9.0, 16.5) 기둥을 다시 세우는 줄이 없어야 한다
  const codeOnly = storeSrc.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  assert.equal(/9\.0[^\n]*16\.5|16\.5[^\n]*9\.0/.test(codeOnly), false, 'store.js 코드에 제거 대상 좌표가 남아 있음');
});

test('C. 로비 구성물(벽 포스터 3개·금 프레임 아트·벽면 마감·천장) 은 그대로', () => {
  assert.ok(storeSrc.includes("const posters = ["));
  // 2027-01-02 PR #51 — 서벽 가벽 s2-west-outer 면이 -17.00 → -17.415 로 밀려 서벽 포스터(seed 1)도 같은 면(x -17.405 · 백킹 bx -17.44)으로 0.125m 서쪽 이동(포스터 3개·나머지 구성물 그대로)
  assert.ok(storeSrc.includes('{ x: -17.405, z: 10.6, ry: Math.PI / 2, seed: 1, bx: -17.44, bz: 10.6, bw: 0.05, bd: 1.5 },'));   // PR #62: svc-w1 문(z 6.2~7.3) 정면 회피 → z 10.6
  assert.ok(storeSrc.includes('{ x: -11.1, z: 19.96, ry: Math.PI, seed: 3, bx: -11.1, bz: 20.08, bw: 1.5, bd: 0.05 },'));
  assert.ok(storeSrc.includes('{ x: 11.1, z: 19.96, ry: Math.PI, seed: 0, bx: 11.1, bz: 20.08, bw: 1.5, bd: 0.05 },'));
  assert.ok(storeSrc.includes('art(12.92, 2.15, 11.6, -Math.PI / 2, 2);'), '동벽 금 프레임 아트(포스터 gift) 가 손상됨');
  assert.ok(storeSrc.includes('buildWallTrim(scene, M, F, gy);'));
});

test('D. mgd006 FIXED 고정물 — 기둥 항목 0 (PR #50 pillar2 · PR #58 pillar1/3/4 제거)', () => {
  assert.equal(/['"]pillar\d['"]/.test(mgd006Src), false, 'mgd006 FIXED 에 기둥 항목 잔존');
  assert.ok(mgd006Src.includes("['planter', [-4.539, -3.961, 14.011, 14.589]]"), '로비 화분 고정물 유지');
});
