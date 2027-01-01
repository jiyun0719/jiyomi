/* 1F 간판·태블릿·B1 바 코너 마감 수정 단위 검증 — 격리 브랜치 fix/mgd-polish-batch-20261230
   실행: node --test dept-store-3d-demo/tests/polish_batch_unit_test.mjs
   A. 1F 가방 전시 간판 — 가방/가죽 존(3단계·4단계 가방 진열)은 LEATHER (기존 PERFUME 오기 수정), 나머지 가구 문구 유지
      ※ MGD-1F-CLEANUP-001 (2027-01-01): 중복 장식 LEATHER 카운터2·3(f3_counter2·f3_counter3)과 장식 CHECKOUT(구 f3_checkoutF)은 제거되어 그 간판 검사를 가방 진열(f3_bag1·f3_bag2)으로 대체했다.
   B. consultation_desk 태블릿 화면(pos_screen) UV 보정 — GLB 원본 무손상, 런타임 remap 으로 1/16 → 전체 [0,1]²·방향 유지
   C. npcStuckTick — 벽 모서리 조향 락 순환(이동량은 있으나 경유지 진전 0)을 스턱으로 판정 (B1 바 코너 정지 원인) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const glbSrc = fs.readFileSync(path.join(jsDir, 'glb.js'), 'utf8');
const actorsSrc = fs.readFileSync(path.join(jsDir, 'actors.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);

/* ================= A. 1F 간판 문구 ================= */
test('A1. 1F 가방 진열(f3_bag1·f3_bag2·f4_bag3) 간판은 LEATHER — 가방/가죽 존 · 장식 3개(카운터2·3·CHECKOUT)는 제거됨', () => {
  const m = storeSrc.match(/const title = ([^;]+);/);
  assert.ok(m, 'store.js buildF1Stage title 규칙 추출 실패');
  const titleOf = new Function('f', `return (${m[1]});`);
  const byId = Object.fromEntries(Layout.F1_STAGE_FURNITURE.map((f) => [f.id, f]));
  assert.equal(titleOf(byId.f3_bag1), 'LEATHER', 'f3_bag1 간판');
  assert.equal(titleOf(byId.f3_bag2), 'LEATHER', 'f3_bag2 간판');
  assert.equal(titleOf(byId.f4_bag3), 'LEATHER', 'f4_bag3 간판');
  // MGD-1F-CLEANUP-001 — 중복 장식 3개(LEATHER 카운터2·3 · 장식 CHECKOUT)는 단계 가구 목록에서 제거됨
  for (const id of ['f3_counter2', 'f3_counter3', 'f3_checkoutF']) assert.equal(byId[id], undefined, id + ' 제거');
  assert.equal(Layout.F1_STAGE_FURNITURE.some((f) => f.kind === 'checkout'), false, '장식 CHECKOUT 제거');
  // 기존 규칙 유지 — 2단계 뷰티 존 카운터·향수 진열·상담
  assert.equal(titleOf(byId.f2_counter1), 'PERFUME');
  assert.equal(titleOf(byId.f2_perfume1), 'PERFUME');
  assert.equal(titleOf(byId.f2_desk1), 'CONSULTING');
  assert.equal(titleOf(byId.f4_desk2), 'CONSULTING');
  // 1F 단계 가구 13개 전부 문구가 비어있지 않다
  assert.equal(Layout.F1_STAGE_FURNITURE.length, 13);
  for (const f of Layout.F1_STAGE_FURNITURE) assert.ok(typeof titleOf(f) === 'string' && titleOf(f).length > 0, f.id);
});

/* ================= B. 태블릿 화면 UV ================= */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `function ${name} 추출 실패`);
  const brace = source.indexOf('{', idx);
  let depth = 0;
  for (let j = brace; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
test('B1. glb.js — consultation_desk 만 screenUV 보정 등록 + pos_screen 머티리얼에 적용', () => {
  assert.match(glbSrc, /'f1-consultation-desk': \{[^}]*screenUV: true/);
  assert.match(glbSrc, /if \(def\.screenUV\)/);
  assert.match(glbSrc, /o\.material\.name !== 'pos_screen'/);
  // 다른 GLB 키에는 screenUV 플래그가 없다(영향 범위 = 상담 데스크 1종)
  const keys = [...glbSrc.matchAll(/^\s*'([a-z0-9_-]+)': \{[^\n]*screenUV: true/gm)].map((x) => x[1]);
  assert.deepEqual(keys, ['f1-consultation-desk']);
});
test('B2. remapScreenUV — 1/16 영역(0.625~0.875 · 0.25~0.5) → 전체 [0,1]², 윗면만·방향 유지', () => {
  const fnSrc = extractFn(glbSrc, 'remapScreenUV').replace(/^export\s+/, '');
  const remapScreenUV = new Function(`${fnSrc}; return remapScreenUV;`)();
  // 런타임 실측값(out/probe_glb_desk_before.json, f4_desk2 pos_screen 36정점 중 대표)
  // [uvX, uvY, normalY, posX, posZ] — pos 는 템플릿 좌표(모델 8° 회전 반영)
  const verts = [
    [-0.2154, -0.2999, 1, 0.6249, 0.5001],   // 윗면: +X·근(−Z) 모서리
    [-0.5125, -0.2582, 1, 0.8750, 0.5001],   // 윗면: −X·근 모서리
    [-0.4846, -0.0601, 1, 0.8750, 0.2501],   // 윗면: −X·원(+Z) 모서리
    [-0.1875, -0.1018, 1, 0.6249, 0.2501],   // 윗면: +X·원 모서리
    [-0.5125, -0.2582, 0, 0.3751, 0.7499],   // 측면(변경 금지)
    [-0.2154, -0.2999, -1, 0.1250, 0.5001],  // 밑면(변경 금지)
  ];
  const uv = {
    count: verts.length, needsUpdate: false,
    getX: (i) => verts[i][3], getY: (i) => verts[i][4],
    setXY(i, x, y) { verts[i][3] = x; verts[i][4] = y; },
  };
  const geo = { attributes: { normal: { getY: (i) => verts[i][2] }, uv } };
  const n = remapScreenUV(geo);
  assert.equal(n, 4, '윗면 정점 4개만 보정');
  assert.equal(uv.needsUpdate, true);
  // 윗면 4모서리 = 텍스처 전체 0..1 (방향: +X→u0, +Z(먼 쪽)→v0 — 직원 쪽 −Z 에서 볼 때 글자 바르게)
  assert.deepEqual(verts[0].slice(3), [0, 1]);
  assert.deepEqual(verts[1].slice(3), [1, 1]);
  assert.ok(Math.abs(verts[2][3] - 1) < 1e-3 && verts[2][4] < 1e-3);
  assert.ok(verts[3][3] < 1e-3 && verts[3][4] < 1e-3);
  // 측면·밑면 UV 무변경
  assert.deepEqual(verts[4].slice(3), [0.3751, 0.7499]);
  assert.deepEqual(verts[5].slice(3), [0.125, 0.5001]);
  // 이미 전체를 쓰는 지오메트리(윗면 없음) → 0
  assert.equal(remapScreenUV({ attributes: { normal: { getY: () => 0 }, uv: { count: 1, getX: () => 0, getY: () => 0, setXY() {} } } }), 0);
  assert.equal(remapScreenUV(null), 0);
});

/* ================= C. npcStuckTick — 경유지 진전 판정 ================= */
const stuckSrc = extractFn(actorsSrc, 'npcStuckTick');
const winM = actorsSrc.match(/const STUCK_WINDOW = ([0-9.]+)/);
const minM = actorsSrc.match(/const STUCK_MIN_MOVE = ([0-9.]+)/);
assert.ok(winM && minM, 'STUCK 상수 추출 실패');
const makeStuckTick = () => new Function('STUCK_WINDOW', 'STUCK_MIN_MOVE', `${stuckSrc}; return npcStuckTick;`)(Number(winM[1]), Number(minM[1]));
function mkC(x, z, wp, layer = -1) {
  return { pos: { x, z }, layer, path: wp ? [{ x: wp[0], z: wp[1] }] : [], _stuckT: 0, _stuckSX: undefined, _stuckSZ: undefined, _stuckDW: undefined };
}
const DT = 1 / 30;
function runFor(fn, c, seconds, step) {
  let fired = 0;
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) { step(i * DT); if (fn(c, DT)) fired++; }
  return fired;
}
test('C1. 모서리 조향 락 순환(이동 ≥0.15m 이지만 경유지 진전 <0.15m) → 스턱 판정', () => {
  const fn = makeStuckTick();
  // B1 바 포켓 모서리를 도는 실제 궤적(0.3m 반경 원, 1.4rad/s) · 경유지는 남서 멀리(-8.75, 4.75) 방향
  const c = mkC(0, 0, [100, 100]);
  const r = 0.3, w = 1.4, cx = 0, cz = 0;
  let t = 0;
  const fired = runFor(fn, c, 5, (tt) => { t = tt; c.pos.x = cx + r * Math.cos(w * t); c.pos.z = cz + r * Math.sin(w * t); });
  // 순환 1창(1.25s) 이동량: 2*0.3*sin(0.875)=0.46m (>0.15) — 기존 기준(이동량만)엔 0회로 안 걸리던 케이스
  assert.ok(fired >= 1, `순환 궤적은 스턱으로 판정돼야 함(fired=${fired})`);
  // 기존 기준(창당 순이동 >= 0.15m)으로는 걸리지 않음을 확인
  let moveOnly = 0;
  for (let k = 0; k < 4; k++) {
    const a = { x: r * Math.cos(w * 1.25 * k), z: r * Math.sin(w * 1.25 * k) };
    const b = { x: r * Math.cos(w * 1.25 * (k + 1)), z: r * Math.sin(w * 1.25 * (k + 1)) };
    if (Math.hypot(a.x - b.x, a.z - b.z) < 0.15) moveOnly++;
  }
  assert.equal(moveOnly, 0, '순환 이동량은 매 창 0.15m 이상 — 옛 기준으로는 검출 불가');
});
test('C2. 정상 보행(경유지 거리 0.15m 이상 감소) → 스턱 아님', () => {
  const fn = makeStuckTick();
  const c = mkC(0, 0, [0, -10]);
  const fired = runFor(fn, c, 8, (tt) => { c.pos.z = -tt; });
  assert.equal(fired, 0);
});
test('C3. 제자리 정지(이동량 <0.15m) → 기존 기준 그대로 스턱', () => {
  const fn = makeStuckTick();
  const c = mkC(0, 0, [0, -10]);
  const fired = runFor(fn, c, 4, () => { c.pos.x = 0.01; });
  assert.ok(fired >= 2, `정지는 스턱이어야 함(fired=${fired})`);
});
test('C4. 경유지 없음(path 비어 있음) → 기존 이동량 기준 유지', () => {
  const fn = makeStuckTick();
  const a = mkC(0, 0, null);
  assert.equal(runFor(fn, a, 4, () => {}), 3, '4초(1.25s 창) 정지 → 3회');
  const b = mkC(0, 0, null);
  assert.equal(runFor(fn, b, 4, (tt) => { b.pos.x = tt; }), 0, '정상 이동 거리(4m) → 0회');
});
test('C5. 뒤로 밀리며 경유지 거리가 늘어도(진전 <0.15m) 스턱 — 1창마다 새 기준점으로 재판정', () => {
  const fn = makeStuckTick();
  const c = mkC(0, 0, [0, -10]);
  let fired = 0;
  for (let i = 0; i < 30 * 3; i++) { c.pos.z = i * DT * 0.2; if (fn(c, DT)) fired++; }   // 뒤로 0.2m/s — 창당 0.25m 이동하지만 진전은 음수
  assert.ok(fired >= 1, '경유지에서 멀어지는 이동도 진전 0 → 스턱');
});
test('C6. 타층(layer 0·1·4)은 기존 이동량 기준 그대로 — 진전 판정은 B1(-1) 한정', () => {
  const fn = makeStuckTick();
  for (const ly of [0, 1, 4]) {
    const c = mkC(0, 0, [100, 100], ly);
    const r = 0.3, w = 1.4;
    const fired = runFor(fn, c, 5, (tt) => { c.pos.x = r * Math.cos(w * tt); c.pos.z = r * Math.sin(w * tt); });
    assert.equal(fired, 0, `layer ${ly} 순환은 기존 기준처럼 스턱 아님`);
    const st = mkC(0, 0, [0, -10], ly);
    assert.ok(runFor(fn, st, 4, () => {}) >= 2, `layer ${ly} 제자리 정지는 기존대로 스턱`);
  }
});
