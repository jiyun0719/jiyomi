/* MGD-ELEVATOR-CLIP-001 — 엘리베이터 카 매립 서벽 개구부 단위 검증 (2027-01-01 · feat/elevator-cutout-fix-20270101)
   진단 REPORT(handoffs/🐛-엘리베이터-내부-기둥-관통-뒷벽-뚫림-원인-진단/REPORT.md) 확정 좌표로 수정한 4곳 + 라이브 감사에서 추가 발견한 1곳을 검증한다.
     개구부 EZ1 = ELEV_CAB.z1 − 0.21 = −3.51 · EZ2 = ELEV_CAB.z2 + 0.21 = −1.49  (layout.js ELEV_OPEN)
     ① store.js 1F·2F 셸 서벽 wallSegZ(holes: 1F y 0~3.63 · 2F y 4.00~7.63)
     ② store.js buildWallTrim 서벽 — 딥그린 웨인스코트·황동 리빌·상단 몰딩 두 토막 분할,
        세로 황동 조인트(t=−2.531)·필라스터+베이스(t=−2.893)는 개구부 안이면 continue
     ③ floors.js 3F~5F·B1·B2 서벽 — Z1~EZ1 · EZ2~Z2 두 토막
     ④ store.js OUTW 외벽 몰딩 — sx<0(서측)에서 z ∈ [EZ1,EZ2] 구간 제외·분할
     ⑤ store.js buildTower 3F~5F 서쪽 외벽 밴드 — ③으로 층 서벽을 뚫자 x −17.85~−17.55 의 석재·유리 리본 밴드가
        카 안을 가로질러 미러 앞을 다시 막았다(라이브 감사에서 발견 · REPORT 누락) → ⑤ 같은 개구부로 분할
   검증은 실제 모듈(layout.js)과 store.js 원본에서 추출해 실행한 빌더 함수(wallSegZ·buildWallTrim·OUTW 루프·buildTower)가
   뱉은 박스 AABB로 한다 — 전 층 엘리베이터 카 내부 부피(AABB)와 교차 0, 개구부 프리즘 교차 0, 벽 커버리지 유지.
   (전체 씬 메시 감사는 Playwright 프로브 별도 — 이 테스트는 수정 빌더 범위. 카 바닥 걸레받이 조각은 별건으로 REPORT에 기재) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const THREE = await import(url.pathToFileURL(path.join(here, '..', 'vendor', 'three.module.js')).href);
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const { L, FLOORS, ELEV_CAB, ELEV_OPEN, elevOpenSpans, REST_BLOCKS, F1_WEST_DOORS, elevCabOf } = Layout;

const EZ1 = ELEV_CAB.z1 - 0.21;
const EZ2 = ELEV_CAB.z2 + 0.21;
const EPS = 1e-6;

/* ---------- 소스 추출 유틸 ---------- */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) throw new Error(`function ${name} 없음`);
  // 매개변수 목록(구조분해 { } 포함)을 건너뛰고 본문 첫 '{'부터 중괄호 짝을 센다
  let i = source.indexOf('(', idx), pd = 0;
  for (; i < source.length; i++) {
    if (source[i] === '(') pd++;
    else if (source[i] === ')') { pd--; if (pd === 0) break; }
  }
  let j = source.indexOf('{', i), depth = 0;
  for (; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error(`unclosed ${name}`);
}

/* addBox와 같은 시그니처로 박스 AABB를 기록한다 */
function makeRecorder() {
  const boxes = [];
  const addBox = (parent, w, h, d, mat, x, y, z, opts = {}) => {
    // 회전 없는 BoxGeometry 가정(수정 4곳은 전부 축 정렬 박스)
    assert.equal(opts.ry, undefined, '개구부 빌더 박스에 ry 회전 없음');
    const box = { w, h, d, mat, x, y, z, min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2] };
    boxes.push(box);
    return box;
  };
  return { boxes, addBox };
}
const overlap = (b, r) => b.min[0] < r.x2 - EPS && b.max[0] > r.x1 + EPS
  && b.min[1] < r.y2 - EPS && b.max[1] > r.y1 + EPS
  && b.min[2] < r.z2 - EPS && b.max[2] > r.z1 + EPS;

const FL = L.floor;
const SHELL_X1 = FL.x1 - 0.15 - 0.15, SHELL_X2 = FL.x1 - 0.15 + 0.15;   // 1F·2F 셸 서벽 x −17.85~−17.55
const H_SHELL = FL.h2;                                                    // 7.75

/* ---------- 실제 빌더 추출 · 실행 ---------- */
// ① 셸 서벽
const wallSegZSrc = extractFn(storeSrc, 'wallSegZ');
const holesMatch = storeSrc.match(/const SHELL_W_HOLES = \[[\s\S]*?\];/);
assert.ok(holesMatch, 'SHELL_W_HOLES 정의 없음');
const SHELL_W_HOLES = new Function('ELEV_OPEN', 'F1_WEST_DOORS', `${holesMatch[0]}; return SHELL_W_HOLES;`)(ELEV_OPEN, F1_WEST_DOORS);

const recWall = makeRecorder();
const wallSegZ = new Function('addBox', `return (${wallSegZSrc});`)(recWall.addBox);
wallSegZ(null, { x: FL.x1 - 0.15, thick: 0.3, z1: FL.z1 - 0.3, z2: FL.z2 + 0.3, y1: 0, y2: H_SHELL, mat: 'wall', holes: SHELL_W_HOLES });

// ② 벽 마감
const trimSrc = extractFn(storeSrc, 'buildWallTrim');
const recTrim = makeRecorder();
const matNames = ['deepGreen', 'brass', 'brassDim', 'cream', 'wallPanel', 'marble', 'cove', 'stoneTop'];
const M = Object.fromEntries(matNames.map((n) => [n, n]));
const buildWallTrim = new Function('addBox', 'REST_BLOCKS', 'L', 'ELEV_OPEN', 'F1_WEST_DOORS', `return (${trimSrc});`)(recTrim.addBox, REST_BLOCKS, L, ELEV_OPEN, F1_WEST_DOORS);
buildWallTrim(null, M, FL, 3.91);

// ④ OUTW 외벽 몰딩 루프(서·동 외벽)
const outStart = storeSrc.indexOf('const OUTW = L.floor.x2 + 0.17;');
const outEnd = storeSrc.indexOf('// 구름', outStart);
assert.ok(outStart > 0 && outEnd > outStart, 'OUTW 몰딩 블록 추출 실패');
const outSrc = storeSrc.slice(outStart, outEnd);
const recOut = makeRecorder();
const buildOutTrim = new Function('addBox', 'L', 'M', 'ELEV_OPEN', 'F1_WEST_DOORS', 'scene', outSrc);
buildOutTrim(recOut.addBox, L, M, ELEV_OPEN, F1_WEST_DOORS, null);

// ⑤ buildTower 3F~5F 외벽 밴드 — 실제 함수를 THREE 그룹 변환(회전 −π/2) 그대로 실행해 월드 AABB로 편다
const TOWER_CONST = storeSrc.match(/const TOWER = \{[^}]*\};/);
assert.ok(TOWER_CONST, 'TOWER 상수 없음');
const towerSrc = extractFn(storeSrc, 'buildTower');
const towerScene = new THREE.Scene();
const towerRec = [];
const towerAddBox = (parent, w, h, d, mat, x, y, z, opts = {}) => {
  assert.equal(opts.ry, undefined, 'buildTower 박스 로컬 회전 없음(그룹 회전만)');
  towerRec.push({ parent, w, h, d, mat, local: new THREE.Box3(new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)) });
  return towerRec[towerRec.length - 1];
};
const towerW = { storeName: 'TEST' };
const buildTower = new Function('THREE', 'TEX', 'REST_BLOCKS', 'L', 'ELEV_OPEN', 'elevOpenSpans', 'signPlane', 'W', 'scene', 'M', 'addBox',
  `${TOWER_CONST[0]}\n${towerSrc}\nbuildTower(scene, W, M);`);
buildTower(THREE, { wallTex: () => null }, REST_BLOCKS, L, ELEV_OPEN, elevOpenSpans, () => new THREE.Object3D(), towerW, towerScene, M, towerAddBox);
towerW.setTowerHeight(3);   // 3F~5F 전부 해금 상태(실제 플레이 시 상층부 3밴드 표시 — 옥상은 5F 위로 올라간다)
towerScene.updateMatrixWorld(true);
const towerBoxes = towerRec.map((b) => { const bb = b.local.clone().applyMatrix4(b.parent.matrixWorld); return { ...b, min: bb.min.toArray(), max: bb.max.toArray() }; });
const TOWER_BAND = 3.75;

// ③ 바닥층(3F~5F·B1·B2) 서벽 — elevOpenSpans(Z1,Z2)로 만든 두 토막을 실제 buildFloor 좌표 규칙대로 박스화
const floorWalls = [];
for (const def of FLOORS) {
  if (def.id === '1F' || def.id === '2F') continue;   // 1F·2F는 별도 셸(store.js)
  const FB = def.id === 'B2' ? L.b2 : L.floor;
  const X1 = def.id === 'B2' ? FB.x1 : FB.x1 + 0.4;
  const Z1 = def.id === 'B2' ? FB.z1 : FB.z1 + 0.4, Z2 = def.id === 'B2' ? FB.z2 : FB.z2 + 0.9;
  const H = 3.55;
  const spans = elevOpenSpans(Z1, Z2);
  const boxes = spans.map(([za, zb]) => ({ def, za, zb, x: X1 - 0.11, thick: 0.22, H,
    min: [X1 - 0.22, 0, za], max: [X1, H, zb] }));
  floorWalls.push({ def, X1, Z1, Z2, H, spans, boxes });
}

const FLOOR_LIST = FLOORS.map((f) => ({ id: f.id, code: f.code, y: f.y }));

/* ================= 테스트 ================= */
test('E1. 개구부 확정 좌표 — ELEV_OPEN z1=−3.51 · z2=−1.49 · 전 층 공통 상수에서 파생', () => {
  assert.equal(EZ1, -3.51);
  assert.equal(EZ2, -1.49);
  assert.equal(ELEV_OPEN.z1, -3.51);
  assert.equal(ELEV_OPEN.z2, -1.49);
  assert.ok(Math.abs(EZ1 - (ELEV_CAB.z1 - 0.21)) < 1e-12);
  assert.ok(Math.abs(EZ2 - (ELEV_CAB.z2 + 0.21)) < 1e-12);
  // elevOpenSpans — 일반 층(Z1 −19.85 · Z2 21.15) / B2(−35.25 · 33.65) 모두 두 토막
  for (const [z1, z2] of [[-19.85, 21.15], [-35.25, 33.65]]) {
    const s = elevOpenSpans(z1, z2);
    assert.deepEqual(s, [[z1, -3.51], [-1.49, z2]]);
  }
});

test('E2. store.js 셸 서벽(1F·2F) — [PR #61] 1F 서비스 문 5곳 + 2F 엘리베이터 개구부 · 1F 옛 카 자리는 벽으로 닫힘 · 개구부 프리즘 교차 0', () => {
  assert.match(storeSrc, /const SHELL_W_HOLES = \[\s*\.\.\.F1_WEST_DOORS\.map\(\(d\) => \(\{ z1: d\.z1, z2: d\.z2, y1: 0, y2: d\.h \}\)\),\s*\{ z1: ELEV_OPEN\.z1, z2: ELEV_OPEN\.z2, y1: 4\.00, y2: 7\.63 \},[^\n]*\n\s*\];/);
  assert.match(storeSrc, /wallSegZ\(scene, \{ x: F\.x1 - 0\.15, thick: 0\.3, z1: F\.z1 - 0\.3, z2: F\.z2 \+ 0\.3, y1: 0, y2: H, mat: M\.wall, holes: SHELL_W_HOLES \}\);/);
  // 옛 통짜 서벽 addBox 잔존 0
  assert.equal(/addBox\(scene, 0\.3, H, F\.z2 - F\.z1 \+ 0\.6, M\.wall, F\.x1 - 0\.15, H \/ 2, 0\)/.test(storeSrc), false, '옛 통짜 서벽 잔존');
  // 2027-01-03 PR #60 → PR #61 — 1F 엘리베이터가 동쪽 코어로 이동: 1F 개구부는 서비스 문 5곳(창고 1~4 + 관리실)뿐, 2F 카 개구부는 그대로
  // PR #65 — 6.75m 창고 칸 경계로 이동: svc-w4(-13.40~-12.41) · svc-w3(-6.55~-5.45) · svc-w2(0.20~1.30) · svc-w1(6.95~8.05) · svc-office(15.40~16.50)
  assert.deepEqual(SHELL_W_HOLES, [
    { z1: -13.40, z2: -12.41, y1: 0, y2: 2.30 },
    { z1: -6.55, z2: -5.45, y1: 0, y2: 2.30 },
    { z1: 0.20, z2: 1.30, y1: 0, y2: 2.30 },
    { z1: 6.95, z2: 8.05, y1: 0, y2: 2.30 },
    { z1: 15.40, z2: 16.50, y1: 0, y2: 2.40 },
    { z1: -3.51, z2: -1.49, y1: 4.00, y2: 7.63 },
  ]);
  // 산출 박스 — 서벽 x −17.85~−17.55 안: 1F 문 5곳 인방 5 + 2F 카 개구부 위·아래 2조각 포함 14개
  assert.equal(recWall.boxes.length, 14, `셸 서벽 조각 ${recWall.boxes.length}개`);
  for (const b of recWall.boxes) {
    assert.ok(Math.abs(b.min[0] - SHELL_X1) < 1e-9 && Math.abs(b.max[0] - SHELL_X2) < 1e-9, '서벽 두께 x 불변');
  }
  // 커버리지: 격자 표본 — 1F 문 5곳(y < d.h) · 2F 카(y 4.00~7.63 · z ELEV_OPEN)만 비고 나머지는 벽
  const inAny = (z, y) => recWall.boxes.some((b) => z > b.min[2] + 1e-3 && z < b.max[2] - 1e-3 && y > b.min[1] + 1e-3 && y < b.max[1] - 1e-3);
  let miss = 0, leak = 0, n = 0;
  for (let z = FL.z1 - 0.3 + 0.02; z < FL.z2 + 0.3; z += 0.05) {
    for (let y = 0.02; y < H_SHELL; y += 0.05) {
      const doorOpen = F1_WEST_DOORS.some((d) => z > d.z1 && z < d.z2 && y < d.h);
      const cabOpen = z > EZ1 && z < EZ2 && y > 4.00 && y < 7.63;
      const open = doorOpen || cabOpen;
      const cov = inAny(z, y);
      n++;
      if (!open && !cov) miss++;
      if (open && cov) leak++;
    }
  }
  assert.equal(miss, 0, `벽 커버리지 누락 표본 ${miss}`);
  assert.equal(leak, 0, `개구부 안 벽 표본 ${leak}`);
  assert.ok(n > 40000, `표본 ${n}`);
  // 옛 1F 엘리베이터 자리(z ELEV_OPEN) 에서 1F 높이는 이제 통짜 벽(서비스 문 아님 — 창고 2|3 칸막이 z −2.70 과 겹쳐 PR #61 에서 뺐다) — 2F 카 개구부(y 4.00~7.63)만 뚫린다
  const spansCutZ = recWall.boxes.filter((b) => b.min[2] < EZ2 - 0.01 && b.max[2] > EZ1 + 0.01);
  const ys = spansCutZ.map((b) => [+b.min[1].toFixed(3), +b.max[1].toFixed(3)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(ys, [[0, 4], [7.63, 7.75]]);
});

test('E3. buildWallTrim — [PR #61] 서벽 하단은 1F 문 5곳 분할·2F 엘리베이터 상단 몰딩 분할 · 동벽 하단 연속·2F 화장실 상단 분할 · 개구부 프리즘 교차 0', () => {
  assert.match(storeSrc, /const bottomSpans = isWest \? cutBy\(\[\[w\.from, w\.to\]\], westDoorCuts\) : \[\[w\.from, w\.to\]\];/);
  assert.match(storeSrc, /const topSpans = isWest \? cutBy\(\[\[w\.from, w\.to\]\], \[\[ELEV_OPEN\.z1, ELEV_OPEN\.z2\]\]\)\n\s*: isEast \? cutBy\(\[\[w\.from, w\.to\]\], \[\[RB2\.z1 - 0\.14, RB2\.az2 \+ 0\.14\]\]\) : \[\[w\.from, w\.to\]\];/);
  assert.ok(storeSrc.includes("if (isWest && westDoorCuts.some(([a, b]) => t + 0.045 > a && t - 0.045 < b)) continue;"), '조인트 skip — 서쪽 1F 문 5곳(조인트 폭 여유 포함 · PR #62)');
  // 서쪽 개구부 프리즘(서벽 두께 x −17.85~−17.55 · z −3.51~−1.49 · y 0~7.75)과 교차하는 박스 0
  const prism = { x1: SHELL_X1, x2: SHELL_X2, y1: 0, y2: H_SHELL, z1: EZ1, z2: EZ2 };
  const hits = recTrim.boxes.filter((b) => overlap(b, prism));
  assert.equal(hits.length, 0, `개구부 프리즘 교차 ${hits.length}개`);
  // 1F 서비스 문 5곳 프리즘(문 높이까지)과도 교차 0
  for (const d of F1_WEST_DOORS) {
    const dp = { x1: SHELL_X1, x2: SHELL_X2, y1: 0.02, y2: d.h - 0.02, z1: d.z1 + 0.02, z2: d.z2 - 0.02 };
    assert.equal(recTrim.boxes.filter((b) => overlap(b, dp)).length, 0, `${d.id} 문 프리즘 교차`);
  }
  // 서벽(x −17.565~−17.415 밴드) 박스만 추려 분할·개수 확인
  const west = recTrim.boxes.filter((b) => b.x > -17.52 && b.x < -17.4);
  const dg = west.filter((b) => b.mat === 'deepGreen').map((b) => [+b.min[2].toFixed(3), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
  // PR #65 — 1F 서비스 개구부 5곳(−13.40~−12.41 · −6.55~−5.45 · 0.20~1.30 · 6.95~8.05 · 15.40~16.50)만큼 잘린 6토막
  assert.deepEqual(dg, [[-20.25, -13.4], [-12.41, -6.55], [-5.45, 0.2], [1.3, 6.95], [8.05, 15.4], [16.5, 20.25]], '서벽 웨인스코트 = 문 5곳 분할 6토막');
  // 하단 황동 리빌(y 0.962~0.998) 6토막 · 상단 몰딩 2종은 2F 엘리베이터 개구부만 분할한 2토막
  const rev = west.filter((b) => b.mat === 'brass' && Math.abs(b.y - 0.98) < 1e-9).map((b) => [+b.min[2].toFixed(3), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(rev, [[-20.25, -13.4], [-12.41, -6.55], [-5.45, 0.2], [1.3, 6.95], [8.05, 15.4], [16.5, 20.25]], '하단 황동 리빌 6토막');
  for (const [mat, yc] of [['cream', H_SHELL - 0.42], ['brassDim', H_SHELL - 0.5]]) {
    const sp = west.filter((b) => b.mat === mat && Math.abs(b.y - yc) < 1e-9)
      .map((b) => [+b.min[2].toFixed(3), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(sp, [[-20.25, -3.51], [-1.49, 20.25]], `${mat}@y${yc} 2F 카 개구부 분할 2토막`);
  }
  // 세로 황동 조인트: 서벽 t = −20.25 + 40.5·i/16 (i=0..16) 중 PR #65 개구부에 걸리는 2곳(−12.65625 = svc-w4 · 7.59375 = svc-w1)만 빠지고 15개
  //   (옛 ELV 개구부 −2.53125 는 1F 문이 아니게 되어 조인트가 다시 서고 · svc-w2 가 0.20~1.30 으로 옮겨 조인트 0 도 다시 선다 · 2F 개구부는 상단 몰딩만 분할)
  const joints = west.filter((b) => b.mat === 'brass' && Math.abs(b.h - 0.95) < 1e-9);
  assert.equal(joints.length, 15);
  const jz = joints.map((b) => b.z).sort((a, b) => a - b);
  assert.ok(jz.some((z) => Math.abs(z - 0) < 1e-9), '조인트 0 복귀(svc-w2 가 0.20~1.30 로 이동)');
  assert.ok(jz.some((z) => Math.abs(z - -12.65625) < 1e-9) === false, '조인트 −12.65625 제외(svc-w4 −13.40~−12.41)');
  assert.ok(jz.some((z) => Math.abs(z - 7.59375) < 1e-9) === false, '조인트 7.59375 제외(svc-w1 6.95~8.05)');
  assert.ok(jz.some((z) => Math.abs(z - -2.53125) < 1e-9), '옛 ELV 개구부 조인트 −2.53125 복귀');
  for (const t of [-20.25, -17.71875, -5.0625, 5.0625, 20.25]) assert.ok(jz.some((z) => Math.abs(z - t) < 1e-9), `조인트 ${t} 유지`);
  // 필라스터: pn=7 → t = −20.25 + 40.5·i/7 (i=1..6) 중 −2.8929(i=3)만 빠지고 5개 × (루버+베이스)
  //   (PR #62: 1F 서비스 문과 겹치는 필라스터가 있으면 함께 제외하도록 조건을 넓혔다 — 현재 7분할 위치 중 문과 겹치는 것 0)
  const pil = west.filter((b) => b.mat === 'wallPanel');
  assert.equal(pil.length, 5);
  for (const b of pil) { assert.ok(b.z < EZ1 || b.z > EZ2, '필라스터가 개구부 안'); assert.ok(Math.abs((b.max[2] - b.min[2]) - 0.62) < 1e-9, '필라스터 폭 0.62 유지'); }
  assert.deepEqual(pil.map((b) => +b.z.toFixed(3)).sort((a, b) => a - b), [-14.464, -8.679, 2.893, 8.679, 14.464]);
  // PR #62: 어떤 서벽 필라스터도 1F 서비스 문 다섯 곳의 z 범위를 가로지르지 않는다
  for (const p of pil) for (const d of F1_WEST_DOORS) assert.ok(p.max[2] <= d.z1 || p.min[2] >= d.z2, `${d.id} 문과 필라스터 겹침 0`);
  const bases = west.filter((b) => b.mat === 'brassDim' && Math.abs(b.h - 0.1) < 1e-9);
  assert.equal(bases.length, 5, '필라스터 황동 베이스 5개(제외 필라스터 베이스도 없음)');
  for (const b of bases) assert.ok(b.z < EZ1 || b.z > EZ2);
  // 다른 벽(북·남2·동): 서 6토막 + 북·남L·남R·동 각 1토막 = 10개 하단 웨인스코트
  assert.equal(recTrim.boxes.filter((b) => b.mat === 'deepGreen').length, 10);
  // 동벽 — 하단 웨인스코트는 통짜(1F 화장실이 실내로 이동) · 상단 몰딩은 2F 화장실 매립 블록 자리만 분할
  const east = recTrim.boxes.filter((b) => b.x < -17.54 && b.x > -17.47 && b.mat !== 'deepGreen');
  const eastDg = recTrim.boxes.filter((b) => b.mat === 'deepGreen' && Math.abs(b.x - (FL.x2 - 0.055)) < 1e-6);
  assert.equal(eastDg.length, 1, '동벽 하단 웨인스코트 1토막(연속)');
  assert.deepEqual([+eastDg[0].min[2].toFixed(3), +eastDg[0].max[2].toFixed(3)], [-20.25, 20.25]);
  const RB2 = REST_BLOCKS['2F'];
  const eastTop = recTrim.boxes.filter((b) => Math.abs(b.x - (FL.x2 - 0.055)) < 1e-6 && b.mat === 'cream' && Math.abs(b.y - (H_SHELL - 0.42)) < 1e-9)
    .map((b) => [+b.min[2].toFixed(2), +b.max[2].toFixed(2)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(eastTop, [[-20.25, +(RB2.z1 - 0.14).toFixed(2)], [+(RB2.az2 + 0.14).toFixed(2), 20.25]], '동벽 상단 몰딩 2F 화장실 블록 자리 분할');
  void east;
});

test('E4. floors.js 3F~5F·B1·B2 서벽 — Z1~−3.51 · −1.49~Z2 두 토막 · 개구부 프리즘 교차 0', () => {
  assert.match(floorsSrc, /for \(const \[za, zb\] of elevOpenSpans\(Z1, Z2\)\) addBox\(g, 0\.22, H, zb - za, T\.wall, X1 - 0\.11, H \/ 2, \(za \+ zb\) \/ 2\);/);
  assert.equal(/addBox\(g, 0\.22, H, Z2 - Z1, T\.wall, X1 - 0\.11, H \/ 2, \(Z1 \+ Z2\) \/ 2\);/.test(floorsSrc), false, '옛 통짜 층 서벽 잔존');
  assert.match(floorsSrc, /import \{[^}]*ELEV_CAB, elevOpenSpans, REST_BLOCKS/);
  assert.equal(floorWalls.length, 5, 'B2·B1·3F·4F·5F 5개 층');
  for (const fw of floorWalls) {
    assert.deepEqual(fw.spans, [[fw.Z1, -3.51], [-1.49, fw.Z2]], `${fw.def.id} 토막`);
    assert.equal(fw.boxes.length, 2);
    const prism = { x1: fw.X1 - 0.22, x2: fw.X1, y1: 0, y2: fw.H, z1: EZ1, z2: EZ2 };
    const hits = fw.boxes.filter((b) => overlap(b, prism));
    assert.equal(hits.length, 0, `${fw.def.id} 개구부 프리즘 교차`);
    // 커버리지: Z1~EZ1 · EZ2~Z2 길이 합 = 전체 − 개구부
    const covLen = fw.boxes.reduce((s, b) => s + (b.max[2] - b.min[2]), 0);
    assert.ok(Math.abs(covLen - ((fw.Z2 - fw.Z1) - (EZ2 - EZ1))) < 1e-9, `${fw.def.id} 서벽 길이 보존`);
  }
});

test('E5. store.js OUTW 외벽 몰딩 — [PR #62] 서측(sx<0)은 2F ELV 개구부 + 1F 서비스 문 5곳을 뺀다 · 동측·개수·좌표 불변', () => {
  assert.ok(storeSrc.includes('const westCuts = { lower: [[ELEV_OPEN.z1, ELEV_OPEN.z2], ...F1_WEST_DOORS.map((d) => [d.z1, d.z2])], upper: [[ELEV_OPEN.z1, ELEV_OPEN.z2]] };'), 'PR #62 서측 몰딩 컷 정의');
  const west = recOut.boxes.filter((b) => b.x < 0), east = recOut.boxes.filter((b) => b.x > 0);
  assert.equal(east.length, 8 * 5 + 1, '동측 몰딩 41개 불변');
  // 서측 개구부 프리즘: 2F ELV(z −3.51~−1.49, y 4.0 이상) + 1F 서비스 문 5곳 — 어느 몰딩 박스도 가로질러지지 않는다
  for (const b of west) {
    // 상단 코브(y 3.34)는 1F 문 높이보다 위 — ELV 개구부만 피한다
    const cutList = b.mat === 'cove' || b.mat === 'stoneTop'
      ? [[EZ1, EZ2]]
      : [[EZ1, EZ2], ...F1_WEST_DOORS.map((d) => [d.z1, d.z2])];
    for (const [a, c] of cutList) assert.ok(b.max[2] <= a + 1e-9 || b.min[2] >= c - 1e-9, `서측 몰딩(${b.mat})이 개구부 z ${a}~${c} 침범: z ${b.min[2]}~${b.max[2]}`);
  }
  // 동측은 개구부와 무관하게 전 구간 유지
  assert.equal(east.filter((b) => b.mat === 'stoneTop').length, 1);
  assert.equal(east.filter((b) => b.mat === 'marble').length, 8);
  // 서측 세로 황동 업라이트(y 1.3~3.3)는 1F 개구부 안·ELV 개구부 안에 서지 않는다 — PR #65: svc-w2(0.20~1.30) 안의 +0.25 1개만 제외된 15개(−0.25 는 이제 문 밖이라 유지)
  const ups = west.filter((b) => b.mat === 'brassDim' && Math.abs(b.h - 2.0) < 1e-9);
  assert.equal(ups.length, 15, '업라이트 15개(서비스 문 svc-w2 안 +0.25 1개 제외 · PR #65)');
  for (const u of ups) {
    assert.ok(u.max[2] <= EZ1 || u.min[2] >= EZ2, '업라이트 ELV 회피');
    for (const d of F1_WEST_DOORS) assert.ok(u.max[2] <= d.z1 || u.min[2] >= d.z2, `${d.id} 문 안 업라이트 0`);
  }
  const uz = ups.map((b) => +b.z.toFixed(4)).sort((a, b) => a - b);
  assert.ok(uz.includes(-4.3625) && uz.includes(-0.25) && !uz.includes(0.25), '업라이트 −4.3625·−0.25 유지 · +0.25(svc-w2 0.20~1.30 문 안) 제외');
  // 2F 카 높이의 검은 석재 띠(y 4.79~5.01) — ELEV 개구부 분할 후 [−18.45,−3.51] · [−1.49,18.45]
  const st = west.filter((b) => b.mat === 'stoneTop').map((b) => [+b.min[2].toFixed(4), +b.max[2].toFixed(4)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(st, [[-18.45, -3.51], [-1.49, 18.45]]);
  // 서측 대리석 띠(y 1.05) 13토막 · 황동 띠(y 1.36) 14토막 · 코브 9토막 — PR #65 개구부 위치(분할·병합)에 따른 실측값
  assert.equal(west.filter((b) => b.mat === 'marble').length, 13);
  assert.equal(west.filter((b) => b.mat === 'brassDim' && Math.abs(b.y - 1.36) < 1e-9).length, 14);
  assert.equal(west.filter((b) => b.mat === 'cove').length, 9);
  // 서측 몰딩 총수 53 = 대리석 13 + 황동 29(y1.36 14 + 업라이트 15) + 코브 9 + 석재 띠 2
  assert.equal(west.length, 53, '서측 몰딩 53개(PR #65)');
});

test('E6. 전 층 엘리베이터 카 내부 AABB 교차 0 — 수정 5곳 산출 박스 × 7개 층(B2~5F)', () => {
  // 카 내부 부피(진단 프로브와 동일): 층별 카(elevCabOf — 1F 는 동쪽 코어 카, 나머지 층은 서벽 매립 카) · x/y/z 각 카 범위
  const rows = [];
  for (const f of FLOOR_LIST) {
    const cd = elevCabOf(f.code);
    const cab = { x1: cd.x1, x2: cd.x2, y1: f.y + 0.05, y2: f.y + 2.40, z1: cd.z1, z2: cd.z2 };
    const layers = [];
    // ①⑦ 셸 서벽(1F·2F, world y 0~7.75)
    for (const b of recWall.boxes) if (overlap(b, cab)) layers.push('shellWall');
    // ② 벽 마감(1F·2F)
    for (const b of recTrim.boxes) if (overlap(b, cab)) layers.push('wallTrim');
    // ④ 외벽 몰딩(world y)
    for (const b of recOut.boxes) if (overlap(b, cab)) layers.push('outTrim');
    // ⑤ buildTower 외벽 밴드(world y — 3F~5F)
    for (const b of towerBoxes) if (overlap(b, cab)) layers.push('towerBand');
    // ③ 바닥층 서벽(층 로컬 y 0~3.55 → world y = def.y + 로컬)
    const fw = floorWalls.find((w) => w.def.id === f.id);
    if (fw) {
      for (const b of fw.boxes) {
        const wb = { min: [b.min[0], f.y + b.min[1], b.min[2]], max: [b.max[0], f.y + b.max[1], b.max[2]] };
        if (overlap(wb, cab)) layers.push('floorWall');
      }
    }
    rows.push({ floor: f.id, hits: layers });
  }
  for (const r of rows) assert.deepEqual(r.hits, [], `${r.floor} 카 내부 교차: ${r.hits.join(',')}`);
  assert.equal(rows.length, 7, '7개 층 전수');
  // 반례 감지 확인 — 수정 전 같은 좌표(통짜 벽·필라스터·외벽 몰딩)라면 반드시 교차로 잡혀야 한다
  const oldShell = { min: [SHELL_X1, 0, FL.z1 - 0.3], max: [SHELL_X2, H_SHELL, FL.z2 + 0.3] };
  const oldPilaster = { min: [-17.515, 0, -3.203], max: [-17.415, 7.15, -2.583] };
  const oldFloorWall = { min: [-17.37, 0, -19.85], max: [-17.15, 3.55, 21.15] };
  const oldOutStone = { min: [-17.78, 4.79, -18.45], max: [-17.66, 5.01, 18.45] };
  const cab1 = { x1: ELEV_CAB.x1, x2: ELEV_CAB.x2, y1: 0.05, y2: 2.40, z1: ELEV_CAB.z1, z2: ELEV_CAB.z2 };
  const cab4 = { ...cab1, y1: 4.05, y2: 6.40 };
  assert.equal(overlap(oldShell, cab1), true);
  assert.equal(overlap(oldPilaster, cab1), true);
  assert.equal(overlap(oldOutStone, cab4), true);
  assert.equal(overlap({ ...oldFloorWall, min: [-17.37, 7.75, -19.85], max: [-17.15, 11.3, 21.15] }, { ...cab1, y1: 7.80, y2: 10.15 }), true);
  // ⑤ 반례 — 타워 밴드 석재/유리(3F 밴드 로컬 y 0~3.35, x −17.85~−17.55)는 수정 전 3F 카를 가로질렀다
  const oldTowerStone = { min: [-17.85, 7.75, -20.4], max: [-17.55, 8.75, 20.4] };
  assert.equal(overlap(oldTowerStone, { ...cab1, y1: 7.80, y2: 10.15 }), true);
});

test('E7. store.js buildTower 3F~5F 서쪽 외벽 밴드 — 개구부 z 분할 · 3밴드 전부 카 내부 교차 0', () => {
  assert.match(storeSrc, /for \(const \[za, zb\] of elevOpenSpans\(Z1, Z2\)\) face\(zb - za, X1, \(za \+ zb\) \/ 2, -Math\.PI \/ 2\);\s*\/\/ 서\(개구부 분할\)/);
  assert.equal(/face\(Z2 - Z1, X1, 0, -Math\.PI \/ 2\);       \/\/ 서/.test(storeSrc), false, '옛 통짜 서쪽 외벽 밴드 잔존');
  const wf = towerBoxes.filter((b) => b.min[0] >= -17.86 && b.max[0] <= -17.54);   // 서쪽 면 박스(x −17.85~−17.55)
  assert.ok(wf.length > 0, '서쪽 외벽 밴드 박스 없음');
  // 개구부 작업영역(샤프트 측면 외피 사이 z −3.35~−1.65)과 카 내부 z(ELEV_CAB.z1~z2) 교차 0
  for (const b of wf) {
    assert.ok(b.max[2] <= -3.35 + 1e-9 || b.min[2] >= -1.65 - 1e-9, `서쪽 밴드가 개구부 작업영역 침범: z ${b.min[2].toFixed(3)}~${b.max[2].toFixed(3)}`);
    assert.ok(b.max[2] <= ELEV_CAB.z1 + 1e-9 || b.min[2] >= ELEV_CAB.z2 - 1e-9, `서쪽 밴드가 카 내부 z 침범: ${b.min[2].toFixed(3)}~${b.max[2].toFixed(3)}`);
  }
  // 3밴드(3F·4F·5F) 각각 석재 하단(y0~y0+1) · 유리 리본(y0+1~y0+3.35) · 석재 캡(y0+3.35~y0+3.75) 두 토막 [−20.4,−3.51] · [−1.49,20.4]
  const baseY = L.floor.h2;
  for (let i = 0; i < 3; i++) {
    const y0 = baseY + i * TOWER_BAND;
    const band = wf.filter((b) => b.min[1] >= y0 - 1e-6 && b.max[1] <= y0 + TOWER_BAND + 1e-6);
    for (const [h, d, label] of [[1.0, 0.3, '석재 하단'], [2.35, 0.16, '유리 리본'], [0.4, 0.3, '석재 캡']]) {
      const sp = band.filter((b) => Math.abs(b.h - h) < 1e-9 && Math.abs(b.d - d) < 1e-9)
        .map((b) => [+b.min[2].toFixed(3), +b.max[2].toFixed(3)]).sort((a, b) => a[0] - b[0]);
      assert.deepEqual(sp, [[-20.4, -3.51], [-1.49, 20.4]], `${['3F', '4F', '5F'][i]} ${label} 두 토막`);
    }
    // 세로 멀리언(0.10×2.35×0.22)은 개구부 경계(z −3.56~−3.46 · −1.54~−1.44)까지 — 카 내부(z −3.30~−1.70) 밖
    const mul = band.filter((b) => Math.abs(b.w - 0.1) < 1e-9 && Math.abs(b.h - 2.35) < 1e-9);
    assert.ok(mul.length >= 4, '멀리언 있음');
    for (const b of mul) assert.ok(b.max[2] <= ELEV_CAB.z1 + 1e-9 || b.min[2] >= ELEV_CAB.z2 - 1e-9, '멀리언이 카 내부 침범');
  }
});
