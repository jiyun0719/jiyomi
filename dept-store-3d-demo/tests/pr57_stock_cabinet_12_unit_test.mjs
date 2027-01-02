/* PR #57 — 1F 부티크 진열장 하부 스톡 캐비닛 6칸 → 12칸(2줄×6열) 확장 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr57_stock_cabinet_12_unit_test.mjs

   A. 배치 기하 — store.js 원문의 캐비닛 조립 코드를 실제 실행(three.js Vector3)해 rack.slots 12개 확인
      · 2줄(0.58 / 0.12) × 6열 균등 간격(0.60m) · 위줄 우선(0~5 = 0.58 · 6~11 = 0.12)
      · 상자 몸체(0.42×0.30×0.34)가 캐비닛 내부 폭(±1.91)·높이(밑판 0.10 ~ 선반 판 0.92) 안에 수납
      · 최대 회전(±0.08rad)을 포함해도 인접 상자 겹침 0 · 황동 구분판(±0.60)과 간섭 0 · 측판 여유 > 0
   B. 실제 게임 함수 실행(game.js 원문 추출 + three.js)
      · addBoxToBooth 12번 → 슬롯 0~11 순서·좌표 일치, 13번째는 기존 바닥 쌓기 폴백
      · 꺼내기(removeBoxFromBooth·boothTakeUnits) → 빈 자리 재사용 · boothAddUnits 합산/신규
      · 세이브 → 이어하기 복원: 12상자 round-trip · 기존 6칸 세이브(6상자) 무에러 호환(위줄 0~5 · 빈칸 6)
   C. 연동 지점 — 미니 재고함 용량·UI 카운터·회수 상한이 rack.slots.length 파생(하드코딩 6 없음)
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const THREE = await import(url.pathToFileURL(path.join(root, 'vendor', 'three.module.js')).href);
const WH = await import(url.pathToFileURL(path.join(jsDir, 'warehouse.js')).href);
const storeSrc = read('store.js');
const gameSrc = read('game.js');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `function ${name} 없음`);
  const i = source.indexOf('{', idx);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
function sliceBetween(source, from, to) {
  const a = source.indexOf(from);
  assert.ok(a >= 0, `시작 마커 없음: ${from}`);
  const b = source.indexOf(to, a);
  assert.ok(b > a, `끝 마커 없음: ${to}`);
  return source.slice(a, b + to.length);
}
function numRe(src, re, label) {
  const m = re.exec(src);
  assert.ok(m, `원문 패턴 없음: ${label}`);
  return m.slice(1).map(Number);
}
function arrRe(src, re, label) {
  const m = re.exec(src);
  assert.ok(m, `원문 배열 없음: ${label}`);
  return m[1].split(',').map((s) => s.trim()).filter(Boolean).map(Number);
}

/* ---------- store.js 캐비닛 조립 원문(실행 대상) ---------- */
const bqStart = storeSrc.indexOf('function buildBoutique(');
const bqEnd = storeSrc.indexOf('/* 부티크·부스 공용 진열대 객체', bqStart);
const bqSeg = storeSrc.slice(bqStart, bqEnd);

const W_DISP = numRe(bqSeg, /const wDisp = ([\d.]+);/, 'wDisp')[0];
const RACK_YS = arrRe(bqSeg, /const rackYs = \[([^\]]+)\]/, 'rackYs');
const RACK_XS = arrRe(bqSeg, /const rackXs = \[([^\]]+)\]/, 'rackXs');
const RACK_SNIPPET = sliceBetween(bqSeg, 'const rack = { slots: [], boxes: [] };', 'rack.shelfYs = rackYs;');
const RACK_FN = new Function('THREE', 'group', 'zB', `${RACK_SNIPPET}\nreturn rack;`);

/* 캐비닛 치수 — store.js 원문에서 읽는다 */
const [SIDE_W, SIDE_INSET] = numRe(bqSeg, /addBox\(group, ([\d.]+), H, D, [^\n]+?, sx \* \(wDisp \/ 2 - ([\d.]+)\), H \/ 2, zB \+ D \/ 2\);/, '측판');
const [BASE_H, BASE_Y] = numRe(bqSeg, /addBox\(group, wDisp, ([\d.]+), D, [^\n]+?, 0, ([\d.]+), zB \+ D \/ 2\);/, '밑판');
const [TOP_H, TOP_Y] = numRe(bqSeg, /addBox\(group, wDisp, ([\d.]+), D - 0\.02, M\.brassDim, 0, ([\d.]+), zB \+ D \/ 2\);/, '상판(선반)');
const DIVIDER_XS = arrRe(bqSeg, /for \(const sx of \[([^\]]+)\]\) addBox\(group, ([\d.]+), ([\d.]+), D - 0\.08, M\.brassDim, sx, [\d.]+, zB \+ D \/ 2 - 0\.02/, '구분판');
const [DIV_W, DIV_H] = numRe(bqSeg, /for \(const sx of \[[^\]]+\]\) addBox\(group, ([\d.]+), ([\d.]+), D - 0\.08, M\.brassDim, sx, [\d.]+, zB \+ D \/ 2 - 0\.02/, '구분판 크기');

const INNER_HALF = W_DISP / 2 - SIDE_W;          // 측판 안쪽 면까지 반폭 (4.0/2 - 0.09 = 1.91)
const BASE_TOP = BASE_Y + BASE_H / 2;            // 밑판 윗면 (0.10)
const TOP_BOTTOM = TOP_Y - TOP_H / 2;            // 선반 판 밑면 (0.92)

/* 상자 몸체 치수 — game.js makeBoxMesh 원문에서 읽는다 */
const boxFnSrc = extractFn(gameSrc, 'makeBoxMesh');
const [BOX_W, BOX_H, BOX_D] = numRe(boxFnSrc, /new THREE\.BoxGeometry\(([\d.]+), ([\d.]+), ([\d.]+)\), W\.M\.cardboard/, '상자 몸체');
const HALO_WH = numRe(boxFnSrc, /const halo = new THREE\.Mesh\(new THREE\.BoxGeometry\(([\d.]+), ([\d.]+), ([\d.]+)\)/, '상자 후광').slice(0, 3); // w,h,d
const HALO_W = HALO_WH[0], HALO_D = HALO_WH[2];
const YAW_RANGE = numRe(extractFn(gameSrc, 'addBoxToBooth'), /g\.rotation\.y = \(Math\.random\(\) - 0\.5\) \* ([\d.]+);/, '상자 회전 범위')[0];
const MAX_YAW = YAW_RANGE / 2;                   // ±0.08 rad

/* 회전한 상자의 x/z 반폭(AABB): hx·cosθ + hz·sinθ */
const rotHalf = (dimW, dimD, theta) => (dimW / 2) * Math.cos(theta) + (dimD / 2) * Math.sin(theta);
const BOX_HX = rotHalf(BOX_W, BOX_D, MAX_YAW);
const BOX_HZ = rotHalf(BOX_D, BOX_W, MAX_YAW);
const HALO_HX = rotHalf(HALO_W, HALO_D, MAX_YAW);
const ZB = -2.0;                                 // 부스 로컬 뒤벽 z(값 자체는 무관 — 상대 z만 확인)

/* 실제 game.js 함수 추출 + 가짜 세계 */
const FN_SRC = ['makeBoxMesh', 'addBoxToBooth', 'removeBoxFromBooth', 'boothTakeUnits', 'boothAddUnits'].map((n) => extractFn(gameSrc, n)).join('\n');
const makeFns = new Function('THREE', 'W', 'G', 'BY_ID', `${FN_SRC}\nreturn { makeBoxMesh, addBoxToBooth, removeBoxFromBooth, boothTakeUnits, boothAddUnits };`);

function makeWorld(rack) {
  const W = { M: { cardboard: new THREE.MeshStandardMaterial(), walnut: new THREE.MeshStandardMaterial() }, interactables: [], booths: [] };
  const G = { boxes: [] };
  const BY_ID = {};
  for (let i = 0; i < 16; i++) BY_ID['p' + i] = { qty: 6, color: '#f7f1e4', name: '테스트상품' + i, short: '상품' + i };
  const booth = { id: 'bo_test', brand: 'lumiere', d: 4.0, group: rack.group, rack, mod: { boxStand: { x: 0, z: 2 } }, floor: 0 };
  W.booths.push(booth);
  const fn = makeFns(THREE, W, G, BY_ID);
  return { W, G, BY_ID, booth, rack, ...fn };
}
function freshRack() {
  const group = new THREE.Group();
  const rack = RACK_FN(THREE, group, ZB);
  return { group, rack };
}

/* ============================ A. 배치 기하 ============================ */

test('A1. 하부 스톡 캐비닛 = 12칸 · 2줄(0.58/0.12) × 6열 균등(0.60m) · 위줄 우선 채움', () => {
  const { rack } = freshRack();
  assert.equal(rack.slots.length, 12, '슬롯 12칸');
  assert.deepEqual(RACK_YS, [0.58, 0.12], '줄 y = 위 0.58 / 아래 0.12');
  assert.equal(RACK_XS.length, 6, '열 6개');
  assert.deepEqual(rack.shelfYs, RACK_YS);
  const xs = rack.slots.map((s) => s.local.x);
  const ys = rack.slots.map((s) => s.local.y);
  // 슬롯 순서: 위줄(0.58) 6칸 → 아래줄(0.12) 6칸
  assert.deepEqual(ys, [0.58, 0.58, 0.58, 0.58, 0.58, 0.58, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12]);
  assert.deepEqual(xs, [...RACK_XS, ...RACK_XS]);
  // 6열 대칭 + 등간격
  for (let i = 0; i < 6; i++) assert.equal(xs[i], -xs[5 - i], `대칭 i=${i}`);
  for (let i = 1; i < 6; i++) assert.ok(Math.abs((xs[i] - xs[i - 1]) - 0.60) < 1e-9, `등간격 0.60 (i=${i})`);
  assert.deepEqual(RACK_XS, [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5]);
  // z 는 모두 zB + 0.34
  for (const s of rack.slots) assert.ok(Math.abs(s.local.z - (ZB + 0.34)) < 1e-9);
  // 슬롯 좌표 서로 중복 0
  assert.equal(new Set(rack.slots.map((s) => `${s.local.x}|${s.local.y}`)).size, 12);
});

test('A2. 캐비닛 폭·높이 안 수납 — 상자 몸체 0.42×0.30×0.34, 회전(±0.08rad) 포함', () => {
  const { rack } = freshRack();
  // 원문 치수 확인
  assert.equal(W_DISP, 4.0);
  assert.equal(INNER_HALF, 1.91, '측판 안쪽 반폭 = 4.0/2 - 0.09');
  assert.ok(Math.abs(BOX_W - 0.42) < 1e-9 && Math.abs(BOX_H - 0.30) < 1e-9 && Math.abs(BOX_D - 0.34) < 1e-9);
  assert.ok(Math.abs(BASE_TOP - 0.10) < 1e-9 && Math.abs(TOP_BOTTOM - 0.92) < 1e-9);
  let minSideMargin = Infinity;
  for (const s of rack.slots) {
    // x: 회전 최대 각도에서도 측판 안쪽 안으로
    const outer = Math.abs(s.local.x) + BOX_HX;
    const margin = INNER_HALF - outer;
    minSideMargin = Math.min(minSideMargin, margin);
    assert.ok(margin > 0.15, `측판 여유 ${margin.toFixed(4)}m (x=${s.local.x})`);
    // x: 후광(0.50×0.42)도 측판 밖으로 나가지 않는다
    assert.ok(Math.abs(s.local.x) + HALO_HX <= INNER_HALF, `후광 x=${s.local.x}`);
    // y: 밑판·선반 판 사이
    assert.ok(s.local.y >= BASE_TOP, `아래줄 바닥 ${s.local.y} ≥ 밑판 ${BASE_TOP}`);
    assert.ok(s.local.y + BOX_H <= TOP_BOTTOM, `위줄 윗면 ${s.local.y + BOX_H} ≤ 선반 판 ${TOP_BOTTOM}`);
    // z: 뒤판 앞면(zB+0.125)보다 앞, 캐비닛 앞면(zB+D=zB+0.52) 안쪽(회전 포함 최대 z = zB+0.34+BOX_HZ)
    assert.ok(s.local.z - BOX_HZ > ZB + 0.125, '뒤판 안 겹침');
    assert.ok(s.local.z + BOX_HZ <= ZB + 0.53, '캐비닛 앞면 밖으로 안 삐져나옴');
  }
  // 위줄 윗면 여유 0.04m · 아래줄 밑면 여유 0.02m
  assert.ok(Math.abs((TOP_BOTTOM - (0.58 + BOX_H)) - 0.04) < 1e-9, '위줄 상단 여유 0.04m');
  assert.ok(Math.abs((0.12 - BASE_TOP) - 0.02) < 1e-9, '아래줄 하단 여유 0.02m');
  // 보고용 실측: 측판 여유 = 1.91 - (1.5 + 0.2229) = 0.1871m
  assert.ok(Math.abs(minSideMargin - 0.18707) < 0.001, `측판 최소 여유 ${minSideMargin.toFixed(4)}`);
});

test('A3. 인접 슬롯 간격 — 상자 겹침 0 · 구분판 간섭 0 · 두 줄 세로 겹침 0', () => {
  const { rack } = freshRack();
  // 같은 줄 인접 간격: 0.60 - 2×회전 반폭(0.2229) = 0.1542m > 0
  for (let row = 0; row < 2; row++) {
    const rowSlots = rack.slots.slice(row * 6, row * 6 + 6);
    for (let i = 1; i < rowSlots.length; i++) {
      const pitch = rowSlots[i].local.x - rowSlots[i - 1].local.x;
      const gap = pitch - 2 * BOX_HX;
      assert.ok(pitch >= BOX_W, `열 간격 ${pitch} ≥ 상자 폭 ${BOX_W}`);
      assert.ok(gap > 0.15, `인접 상자 여유 ${gap.toFixed(4)}m (row ${row}, col ${i})`);
    }
    // 후광까지 겹치지 않는지(0.60 - 2×0.2659 = 0.068m)
    for (let i = 1; i < rowSlots.length; i++) {
      const gapHalo = (rowSlots[i].local.x - rowSlots[i - 1].local.x) - 2 * HALO_HX;
      assert.ok(gapHalo > 0.05, `후광 여유 ${gapHalo.toFixed(4)}m`);
    }
  }
  // 두 줄: 아래줄 윗면(0.12+0.30=0.42) < 위줄 밑면(0.58) → 세로 여유 0.16m
  assert.ok(Math.abs((0.58 - (0.12 + BOX_H)) - 0.16) < 1e-9, '줄 간 세로 여유 0.16m');
  // 황동 구분판 2개(±0.60) — 2·3열 / 4·5열 사이 간격 중앙, 모든 상자와 간섭 0
  assert.equal(DIVIDER_XS.length, 2);
  assert.deepEqual(DIVIDER_XS, [-0.60, 0.60]);
  let minDivGap = Infinity;
  for (const dx of DIVIDER_XS) {
    for (const s of rack.slots) {
      const gap = Math.abs(s.local.x - dx) - BOX_HX - DIV_W / 2;
      minDivGap = Math.min(minDivGap, gap);
      assert.ok(gap > 0.05, `구분판(${dx}) ↔ 상자(${s.local.x}) 여유 ${gap.toFixed(4)}m`);
    }
  }
  assert.ok(Math.abs(minDivGap - 0.05957) < 0.001, `구분판 최소 여유 ${minDivGap.toFixed(4)}`);
  // 구분판 높이 0.84(0.52 중심 → 0.10~0.94)가 캐비닛 안쪽 수납 높이와 맞음
  assert.ok(Math.abs(DIV_H - 0.84) < 1e-9);
});

/* ============================ B. 실제 게임 함수 ============================ */

test('B1. addBoxToBooth 12번 → 슬롯 0~11 순서·좌표 일치 · 13번째는 바닥 쌓기 폴백(무예외)', () => {
  const { rack, group } = freshRack();
  const E = makeWorld(rack);
  for (let i = 0; i < 12; i++) {
    const box = E.addBoxToBooth(E.booth, 'p' + i, 6);
    assert.equal(box.slot, i, `박스 ${i} → 슬롯 ${i}`);
    const at = rack.slots[i].local;
    assert.ok(Math.abs(box.group.position.x - at.x) < 1e-9 && Math.abs(box.group.position.y - at.y) < 1e-9 && Math.abs(box.group.position.z - at.z) < 1e-9, `박스 ${i} 위치 = 슬롯 좌표`);
    assert.equal(box.group.parent, group);
  }
  assert.equal(rack.boxes.length, 12);
  assert.equal(E.G.boxes.length, 12);
  assert.equal(E.W.interactables.length, 12);
  assert.equal(new Set(rack.boxes.map((b) => b.slot)).size, 12, '슬롯 중복 0');
  assert.equal(WH.miniStockCapacity(E.booth), 12, '미니 재고함 용량 12');
  assert.deepEqual(rack.boxes.slice(0, 6).map((b) => b.group.position.y), [0.58, 0.58, 0.58, 0.58, 0.58, 0.58], '위줄 먼저');
  assert.deepEqual(rack.boxes.slice(6).map((b) => b.group.position.y), [0.12, 0.12, 0.12, 0.12, 0.12, 0.12], '아래줄');
  // 13번째 — 자리 없음 → 랙 아래 바닥 쌓기 폴백(기존 동작 유지 · 예외 0)
  const extra = E.addBoxToBooth(E.booth, 'p12', 6);
  assert.equal(extra.slot, 0, '폴백 슬롯 = boxes.length % 12');
  const base = rack.slots[extra.slot].local;
  assert.ok(Math.abs(extra.group.position.x - (base.x + 0.3)) < 1e-9 && extra.group.position.y === 0.02 && Math.abs(extra.group.position.z - (base.z + 0.44)) < 1e-9);
  assert.equal(rack.boxes.length, 13);
});

test('B2. 꺼내기(removeBoxFromBooth·boothTakeUnits) → 빈 자리 재사용 · boothAddUnits 합산/신규', () => {
  const { rack, group } = freshRack();
  const E = makeWorld(rack);
  const boxes = [];
  for (let i = 0; i < 12; i++) boxes.push(E.addBoxToBooth(E.booth, 'p' + i, 6));
  // 중간 슬롯(3번) 꺼내기 — 실제 pickupBox·removeBoxFromBooth 와 같은 제거 경로
  E.removeBoxFromBooth(boxes[3]);
  assert.equal(rack.boxes.length, 11);
  assert.equal(E.W.interactables.length, 11);
  assert.equal(E.G.boxes.length, 11);
  assert.equal(boxes[3].group.parent, null, '씬에서 제거');
  // 새 상자 → 가장 낮은 빈 자리 3번 재사용
  const refill = E.addBoxToBooth(E.booth, 'p11', 6);
  assert.equal(refill.slot, 3);
  assert.ok(Math.abs(refill.group.position.x - rack.slots[3].local.x) < 1e-9 && Math.abs(refill.group.position.y - rack.slots[3].local.y) < 1e-9);
  assert.equal(rack.boxes.length, 12);
  // 재고 직원 — boothTakeUnits 로 한 상자 소진(0) → 제거 → 빈 자리 생김
  const u0 = E.boothTakeUnits('bo_test', 'p0', 6);
  assert.equal(u0, 6);
  assert.equal(rack.boxes.some((b) => b.productId === 'p0'), false);
  assert.equal(rack.boxes.length, 11);
  // boothAddUnits 신규 상품 → 빈 슬롯 0 재사용 · 같은 상품 재호출은 기존 상자에 합산
  E.boothAddUnits('bo_test', 'p13', 4);
  assert.equal(rack.boxes.find((b) => b.productId === 'p13').slot, 0);
  E.boothAddUnits('bo_test', 'p13', 2);
  assert.equal(rack.boxes.find((b) => b.productId === 'p13').units, 6);
  assert.equal(rack.boxes.length, 12);
  // 12칸 전부 채워짐 · 모두 서로 다른 슬롯
  assert.equal(new Set(rack.boxes.map((b) => b.slot)).size, 12);
  // 12번째 상자 소진 시 남은 상자 없이도 예외 0
  for (const b of [...rack.boxes]) E.removeBoxFromBooth(b);
  assert.equal(rack.boxes.length, 0);
  assert.equal(E.G.boxes.length, 0);
  assert.equal(E.W.interactables.length, 0);
  assert.equal(group.children.filter((c) => c.type === 'Group').length, 0, '상자 그룹 전부 제거');
});

test('B3. 세이브·이어하기 — 12칸 round-trip + 기존 6칸 세이브(6상자) 무에러 호환', () => {
  // 저장 원문: boxes → { pid, units } (슬롯 번호는 저장하지 않고 순서로 복원)
  assert.match(gameSrc, /booths: W\.booths\.map\(\(b\) => \(\{ id: b\.id, stock: b\.rack\.boxes\.map\(\(x\) => \(\{ pid: x\.productId, units: x\.units \}\)\) \}\)\)/);
  assert.match(gameSrc, /try \{ addBoxToBooth\(b, it\.pid, it\.units\); placed = true; \} catch/);
  // applySave 복원 루프와 같은 순서로 재실행
  const restore = (booth, rack, stock) => {
    const E = makeWorld(rack);
    E.W.booths[0] = booth;
    const restored = [];
    for (const it of stock) restored.push(E.addBoxToBooth(booth, it.pid, it.units));
    return { E, restored };
  };
  // ① 12칸 세이브 round-trip
  {
    const a = freshRack(); const EA = makeWorld(a.rack);
    for (let i = 0; i < 12; i++) EA.addBoxToBooth(EA.booth, 'p' + i, 4 + i);
    const payload = { id: 'bo_test', stock: EA.rack.boxes.map((x) => ({ pid: x.productId, units: x.units })) };
    assert.equal(payload.stock.length, 12);
    const b = freshRack();
    const { E, restored } = restore({ ...EA.booth, group: b.group, rack: b.rack }, b.rack, payload.stock);
    assert.equal(restored.length, 12);
    assert.deepEqual(restored.map((x) => x.slot), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], '복원 슬롯 0~11');
    assert.deepEqual(b.rack.boxes.map((x) => x.units), [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], '수량 보존');
    assert.equal(E.G.boxes.length, 12);
    assert.equal(E.W.interactables.length, 12);
    assert.equal(WH.miniStockSummary(E.booth).freeSlots, 0);
  }
  // ② 기존 6칸 세이브(예전 6상자 저장분) → 새 12칸에 위줄 0~5 로 무에러 복원, 남은 6칸 빈자리
  {
    const oldSave = { id: 'bo_test', stock: [{ pid: 'p0', units: 8 }, { pid: 'p1', units: 6 }, { pid: 'p2', units: 6 }, { pid: 'p3', units: 4 }, { pid: 'p4', units: 9 }, { pid: 'p5', units: 6 }] };
    const b = freshRack();
    const { E, restored } = restore({ id: 'bo_test', brand: 'lumiere', d: 4.0, group: b.group, rack: b.rack, mod: { boxStand: { x: 0, z: 2 } }, floor: 0 }, b.rack, oldSave.stock);
    assert.equal(restored.length, 6);
    assert.deepEqual(restored.map((x) => x.slot), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(b.rack.boxes.map((x) => x.group.position.y), [0.58, 0.58, 0.58, 0.58, 0.58, 0.58], '예전 6칸과 같은 위줄 자리');
    assert.equal(b.rack.boxes.length, 6);
    const sum = WH.miniStockSummary(E.booth);
    assert.equal(sum.capacity, 12);
    assert.equal(sum.freeSlots, 6, '빈 자리 6칸 남음');
    assert.equal(sum.units, 39, '수량 합 보존');
  }
  // ③ 슬롯 번호 없는 옛 세이브(pid·units만) 도 같은 경로 — 순서대로 12칸에 채워진다
  {
    const b = freshRack();
    const stock = Array.from({ length: 12 }, (_, i) => ({ pid: 'p' + i, units: 2 }));
    const { restored } = restore({ id: 'bo_test', brand: 'lumiere', d: 4.0, group: b.group, rack: b.rack, mod: { boxStand: { x: 0, z: 2 } }, floor: 0 }, b.rack, stock);
    assert.equal(restored.length, 12);
    assert.deepEqual(restored.map((x) => x.slot), Array.from({ length: 12 }, (_, i) => i));
  }
});

/* ============================ C. 연동 지점 ============================ */

test('C1. 미니 재고함 용량·UI 카운터·회수 상한이 rack.slots.length 파생 — 하드코딩 6 없음', () => {
  const { rack } = freshRack();
  const E = makeWorld(rack);
  assert.equal(WH.miniStockCapacity(E.booth), 12);
  assert.equal(WH.miniStockCapacity({ rack: { slots: new Array(6).fill({}) } }), 6, '다른 랙(6칸)은 그대로 6');
  assert.equal(WH.miniStockCapacity(null), 6, '랙 없는 기본값 6 유지');
  // UI: "상자 N/rack.slots.length" · 회수/직원 루프 모두 slots.length 사용
  assert.match(gameSrc, /<span class="obh-stock">창고 \$\{stList\} · 상자 \$\{st\.boxes\}\/\$\{booth && booth\.rack \? booth\.rack\.slots\.length : 0\}<\/span>/);
  assert.match(gameSrc, /if \(b\.rack\.boxes\.length >= b\.rack\.slots\.length\) break;/);
  assert.match(gameSrc, /if \(b\.rack && b\.rack\.boxes\.length >= miniStockCapacity\(b\)\) continue;/);
  assert.match(gameSrc, /const cap = miniStockCapacity\(b\);\n    if \(!prevBox && b\.rack\.boxes\.length >= cap\) continue;/);
  // 게임 함수가 실제로 12칸을 다 채우는지 — miniStockSummary 요약
  for (let i = 0; i < 12; i++) E.addBoxToBooth(E.booth, 'p' + i, 5);
  const sum = WH.miniStockSummary(E.booth);
  assert.equal(sum.capacity, 12);
  assert.equal(sum.boxes, 12);
  assert.equal(sum.freeSlots, 0);
  assert.equal(sum.units, 60);
  // 12칸 다 찼을 때 miniStockCapacity 기준 회수 루프가 더 못 넣음
  assert.ok(rack.boxes.length >= WH.miniStockCapacity(E.booth));
});
