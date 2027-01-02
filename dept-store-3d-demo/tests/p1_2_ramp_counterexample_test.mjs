/* P1-2 반례·회귀 테스트 — 2F 하행 램프 정지 (클로드 CTO 5/5 재현 · 2026-12-30)
   실행: node --test dept-store-3d-demo/tests/p1_2_ramp_counterexample_test.mjs

   원인: Customer.update 의 경유지 스냅 반경 0.45m 가 층 전환 경유지에도 적용됐다.
         2F(layer 1)에서 하행 램프(layer 2) 꼭대기 경유지(13.75·14.25, z=2.25)에 0.45m 이내로 들어오면
         아직 램프 영역(z > 2.05 · x 13.42~14.58)에 들어서기 전에 this.layer = 2 로 바뀌고,
         이후 이동은 nav.pointFree(2, ...) 에 막혀 제자리에서 멈춘다(스턱 복구도 램프 밖이라 무한 실패).

   검증(반례):
     ① 2F → 1F 하행: 실제 pathfind 경로로 출발해 램프(layer 2) 진입·층 전환·1F 도착까지 완주
     ② 1F → 2F 상행: 램프(layer 2) 경유·2F 도착 (양방향 회귀)
     ③ 여러 시작점에서 2F→1F 하행 완주 (반복 5개)
     ④ 층 전환이 일어나는 모든 프레임에서 새 레이어의 현재 위치가 nav.pointFree(새 레이어, x, z, 0.24) = true
        (램프 영역 밖에서 layer 2 로 넘어가지 않는다)

   pathfind.js/layout.js 는 실제 모듈을 그대로 import 하고, actors.js 는 실제 소스에서 Customer.update 와
   스티어링·스턱 복구 함수를 추출해 실행한다. 램프 콜라이더는 store.js(측면 escalator-side·웰 wall·floor2-gate)와
   buildShaft(2F 난간 railing)의 실제 수치를 그대로 옮겨 NavWorld 를 만든다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const actorsSrc = fs.readFileSync(path.join(jsDir, 'actors.js'), 'utf8');
const PF = await import(url.pathToFileURL(path.join(jsDir, 'pathfind.js')).href);
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const { NavWorld } = PF;
const { L, STAIRS, surfaceY } = Layout;

/* ---------- actors.js 추출 ---------- */
function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  let pd = 0, i = source.indexOf('(', idx);
  for (; i < source.length; i++) {
    if (source[i] === '(') pd++;
    else if (source[i] === ')') { pd--; if (pd === 0) break; }
  }
  let j = source.indexOf('{', i), depth = 0;
  for (; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}

const FN_NAMES = ['npcAheadDist', 'npcSteerStep', 'npcStuckTick', 'npcApplyPath', 'npcRecoverStuck'];
const fnSrcs = FN_NAMES.map((n) => extractFn(actorsSrc, n));
assert.ok(fnSrcs.every(Boolean), 'actors.js 스티어링/스턱 함수 추출 실패');

const constStart = actorsSrc.indexOf('const STEER_DEG');
const constEnd = actorsSrc.indexOf('\n', actorsSrc.indexOf('const STUCK_MIN_MOVE'));
assert.ok(constStart >= 0 && constEnd > constStart, 'actors.js 스티어링 상수 추출 실패');
const constsSrc = actorsSrc.slice(constStart, constEnd);
assert.match(constsSrc, /const STEER_DEG/);
assert.match(constsSrc, /const STUCK_MIN_MOVE/);

// isRampLayer 정의(한 줄)
const irlMatch = actorsSrc.match(/const isRampLayer = [^\n]+/);
assert.ok(irlMatch, 'actors.js isRampLayer 정의 추출 실패');
const isRampLayerSrc = irlMatch[0];

// Customer 클래스의 update(dt, t) 메서드 본문 추출
const clsIdx = actorsSrc.indexOf('export class Customer {');
const updIdx = actorsSrc.indexOf('\n  update(dt, t) {', clsIdx);
assert.ok(clsIdx >= 0 && updIdx > clsIdx, 'actors.js Customer.update 추출 실패');
{
  const openBrace = actorsSrc.indexOf('{', updIdx);
  let depth = 0, end = -1;
  for (let j = openBrace; j < actorsSrc.length; j++) {
    const ch = actorsSrc[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
  }
  assert.ok(end > 0, 'Customer.update 본문 괄호 매칭 실패');
  const methodSrc = 'update(dt, t) ' + actorsSrc.slice(openBrace, end);
  const updateFactory = new Function('env', `with (env) {\n${isRampLayerSrc}\n${constsSrc}\n${fnSrcs.join('\n')}\nreturn ({ ${methodSrc} }).update;\n}`);
  globalThis.__P1_2_updateFactory = updateFactory;
}
const makeUpdateFn = (env) => globalThis.__P1_2_updateFactory(env);

/* ---------- 실제 수치로 재현한 램프 주변 콜라이더 (store.js / buildShaft) ---------- */
function buildStairColliders() {
  const cols = [];
  for (const S of STAIRS) {
    // buildStairs — 측면 패널 콜라이더 (1F·2F 레이어)
    for (const sx of [S.x1, S.x2]) {
      cols.push({ x1: sx - 0.15, x2: sx + 0.15, z1: S.z1, z2: S.z2, floor: 0, tag: 'escalator-side' });
      cols.push({ x1: sx - 0.15, x2: sx + 0.15, z1: S.z1, z2: S.z2, floor: 1, tag: 'escalator-side' });
    }
    // buildShaft — 웰 측벽 (1F·2F 레이어)
    for (const wx of [S.x1 - 0.09, S.x2 + 0.09]) {
      cols.push({ x1: wx - 0.10, x2: wx + 0.10, z1: S.z1 - 0.1, z2: S.z2, floor: 0, tag: 'wall' });
      cols.push({ x1: wx - 0.10, x2: wx + 0.10, z1: S.z1 - 0.1, z2: S.z2, floor: 1, tag: 'wall' });
    }
    // 2F 잠금 게이트 — 2F 계약(해금) 후에는 비활성
    cols.push({ x1: S.x1 - 0.02, x2: S.x2 + 0.02, z1: S.z2 - 0.16, z2: S.z2 + 0.16, floor: 0, tag: 'floor2-gate', active: false });
    cols.push({ x1: S.x1, x2: S.x2, z1: S.z1 - 0.02, z2: S.z1 + 0.22, floor: 1, tag: 'floor2-gate', active: false });
    // MGD-ESCALATOR-TWIN-001: B1 웰 밖 1F 바닥 위로 옮긴 동쪽 2F▲ 유닛 — store.js buildStairs 의 escalator-ramp 콜라이더
    if (!Layout.B1_STAIRS.some((b) => Math.abs(b.x1 - S.x1) < 0.05 && Math.abs(b.x2 - S.x2) < 0.05) && S.top === 'z1') {
      cols.push({ x1: S.x1, x2: S.x2, z1: S.z1, z2: S.z2 - 0.65, floor: 0, tag: 'escalator-ramp' });
    }
  }
  // buildShaft — 2F 난간 (에스컬레이터 승강구 두 곳만 비운다)
  const F = L.floor, [SL, SR] = STAIRS;
  const railRun = (xa, xb) => {
    if (xb - xa < 0.3) return;
    cols.push({ x1: xa, x2: xb, z1: F.slabZMax - 0.12, z2: F.slabZMax + 0.02, floor: 1, tag: 'railing' });
  };
  railRun(F.x1 + 0.1, SL.x1 - 0.1);
  railRun(SL.x2 + 0.1, SR.x1 - 0.1);
  railRun(SR.x2 + 0.1, F.x2 - 0.1);
  return cols;
}
function buildNav() {
  const nav = new NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
  nav.rebuild(buildStairColliders());
  return nav;
}

/* ---------- Customer.update 를 실행할 가짜 손님 ---------- */
function makeCustomer(nav, x, z, layer) {
  const game = {
    nav,
    G: { transport: { escalator: true, elevator: false }, sale: { active: false }, customers: null },
    speedScale: 1,
    player: { floor: 99, pos: { x: 999, z: 999 }, layer: 99 },
    ambient: [], staff: {}, boothStaff: {},
  };
  const pos = { x, y: 0, z, set(px, py, pz) { this.x = px; this.y = py; this.z = pz; } };
  const c = {
    game, alive: true, layer, state: 'walk', moving: false,
    path: [], onArrive: null, dest: null,
    speed: 1.0, rush: false, _steerAng: 0, _avoidHold: 0, _avoidLockT: 0, _avoidLockAng: 0,
    _stuckT: 0, _stuckSX: undefined, _stuckSZ: undefined, _moveAng: null,
    _animTick: 0, trail: [], trailT: 0, sprite: null, bubbleTimer: 0, shadow: null,
    group: { position: pos, rotation: { y: 0 }, userData: { near: true, phase: 0, phase2: 0 } },
  };
  Object.defineProperty(c, 'pos', { get() { return c.group.position; }, enumerable: true });
  c.blockedByPlayer = (bx, bz, ly) => {
    const pl = c.game.player;
    if (!pl || pl.floor !== ly) return false;
    return Math.hypot(bx - pl.pos.x, bz - pl.pos.z) < 0.95;
  };
  c.separate = () => {};
  c.bubble = () => {};
  c.escapeToFreeNode = () => false;
  game.G.customers = [c];
  return c;
}

function makeEnv(nav) {
  const env = {
    Math, console, Object, Array, Number, JSON, String,
    surfaceY: (x, z, layer) => surfaceY(x, z, layer),
    poseHuman: () => {},
    // PR #66 — actors.js Customer.update 가 실측 이동 속도(trackMoveSpeed)로 걷기/대기를 가른다(램프 경로 테스트는 항상 이동 중)
    trackMoveSpeed: () => 1,
    WALK_ANIM_MIN_SPEED: 0.15,
  };
  const update = makeUpdateFn(env);
  return { env, update };
}

/* 경로를 따라 Customer.update 를 dt=1/30 으로 실행 — 도착/정지까지 추적 */
function runPath(update, nav, startX, startZ, startLayer, targetX, targetZ, targetLayer, maxSeconds = 120) {
  const c = makeCustomer(nav, startX, startZ, startLayer);
  const p = nav.findPath(startX, startZ, startLayer, targetX, targetZ, targetLayer);
  assert.ok(p && p.length, `findPath 실패: ${startX},${startZ}(${startLayer}) → ${targetX},${targetZ}(${targetLayer})`);
  let arrived = false, arrivedAt = null;
  c.path = p.map((q) => ({ x: q.x, z: q.z, layer: q.layer ?? targetLayer }));
  c.onArrive = () => { arrived = true; arrivedAt = { x: c.pos.x, z: c.pos.z, layer: c.layer }; };
  c.dest = { ...c.path[c.path.length - 1] };
  c.moving = true;
  const tr = { start: [startX, startZ, startLayer], waypoints: c.path.length, layers: [], layerChanges: [], layerChangeViolations: [],
    ramp: { minZ: Infinity, maxZ: -Infinity, frames: 0 }, frames: 0, arrived, arrivedAt, final: null };
  let prev = c.layer;
  const dt = 1 / 30;
  const max = Math.ceil(maxSeconds / dt);
  for (let k = 0; k < max; k++) {
    update.call(c, dt, k * dt);
    tr.frames++;
    if (c.layer !== prev) {
      tr.layers.push(c.layer);
      const ok = nav.pointFree(c.layer, c.pos.x, c.pos.z, 0.24);
      const rec = { t: +(k * dt).toFixed(2), from: prev, to: c.layer, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), pointFree: ok };
      tr.layerChanges.push(rec);
      if (!ok) tr.layerChangeViolations.push(rec);
      prev = c.layer;
    }
    if (c.layer === 2) { tr.ramp.frames++; tr.ramp.minZ = Math.min(tr.ramp.minZ, c.pos.z); tr.ramp.maxZ = Math.max(tr.ramp.maxZ, c.pos.z); }
    if (arrived || !c.moving) break;
  }
  tr.arrived = arrived;
  tr.arrivedAt = arrivedAt;
  tr.final = { x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), layer: c.layer, moving: !!c.moving };
  tr.endDist = +Math.hypot(c.pos.x - targetX, c.pos.z - targetZ).toFixed(2);
  return { c, tr };
}

test('P1-2 반례① 2F → 1F 하행: 램프 진입·층 전환 후 1F 목적지까지 완주해야 한다', () => {
  const nav = buildNav();
  const { update } = makeEnv(nav);
  const { tr } = runPath(update, nav, 5, -5, 1, 0, 11.4, 0, 120);

  assert.equal(tr.arrived, true, `1F 목적지 도착 실패 — Before: (13.6, 1.9) 부근 layer 2 정지. final=${JSON.stringify(tr.final)}`);
  assert.ok(tr.layers.includes(2), 'layer 2(램프) 를 경유해야 함: ' + JSON.stringify(tr.layers));
  assert.equal(tr.final.layer, 0, '최종 레이어 1F(0)');
  assert.ok(tr.ramp.frames > 0 && tr.ramp.maxZ >= 12.5, `하행 램프를 끝까지 내려가야 함(maxZ=${tr.ramp.maxZ})`);
  assert.ok(tr.ramp.minZ <= 3.0, `램프 꼭대기에서 진입해야 함(minZ=${tr.ramp.minZ})`);
  assert.equal(tr.layerChangeViolations.length, 0, '층 전환은 대상 층이 pointFree 인 위치에서만: ' + JSON.stringify(tr.layerChangeViolations));
  assert.ok(tr.endDist < 0.5, '목적지 도착 거리 < 0.5m: ' + tr.endDist);
});

test('P1-2 반례② 1F → 2F 상행: 램프를 거쳐 2F 목적지까지 완주해야 한다(양방향)', () => {
  const nav = buildNav();
  const { update } = makeEnv(nav);
  const { tr } = runPath(update, nav, 0, 11.4, 0, 5, -5, 1, 120);

  assert.equal(tr.arrived, true, `2F 목적지 도착 실패. final=${JSON.stringify(tr.final)}`);
  assert.ok(tr.layers.includes(2), 'layer 2(램프) 경유: ' + JSON.stringify(tr.layers));
  assert.equal(tr.final.layer, 1, '최종 레이어 2F(1)');
  assert.ok(tr.ramp.minZ <= 3.0 && tr.ramp.maxZ >= 12.5, `상행 램프 전 구간 통과(minZ=${tr.ramp.minZ}, maxZ=${tr.ramp.maxZ})`);
  assert.equal(tr.layerChangeViolations.length, 0, '층 전환 pointFree 위반 0: ' + JSON.stringify(tr.layerChangeViolations));
  assert.ok(tr.endDist < 0.5, '목적지 도착 거리 < 0.5m: ' + tr.endDist);
});

test('P1-2 반례③ 여러 2F 시작점에서 1F 하행 완주 (5개 반복)', () => {
  const nav = buildNav();
  const { update } = makeEnv(nav);
  const starts = [[5, -5], [-8, -5], [0, 0], [8, 0], [-14, -8]];
  const results = [];
  for (const [sx, sz] of starts) {
    const { tr } = runPath(update, nav, sx, sz, 1, 0, 11.4, 0, 150);
    results.push({ start: [sx, sz], arrived: tr.arrived, final: tr.final, layers: tr.layers, ramp: { minZ: +tr.ramp.minZ.toFixed(2), maxZ: +tr.ramp.maxZ.toFixed(2) }, violations: tr.layerChangeViolations.length });
    assert.equal(tr.arrived, true, `시작 (${sx},${sz}) 하행 미도착 — final=${JSON.stringify(tr.final)}`);
    assert.ok(tr.layers.includes(2), `시작 (${sx},${sz}) 램프 경유 없음: ${JSON.stringify(tr.layers)}`);
    assert.equal(tr.final.layer, 0, `시작 (${sx},${sz}) 최종 레이어 0`);
    assert.equal(tr.layerChangeViolations.length, 0, `시작 (${sx},${sz}) pointFree 위반: ${JSON.stringify(tr.layerChangeViolations)}`);
  }
  assert.equal(results.length, 5);
});

test('P1-2 반례④ 층 전환 불변식 — 레이어가 바뀌는 매 순간 현재 위치가 새 레이어에서 pointFree 여야 한다', () => {
  const nav = buildNav();
  const { update } = makeEnv(nav);
  const routes = [
    [5, -5, 1, 0, 11.4, 0],
    [0, 11.4, 0, 5, -5, 1],
    [-8, -5, 1, 0, 11.4, 0],
  ];
  const allChanges = [];
  for (const [ax, az, al, bx, bz, bl] of routes) {
    const { tr } = runPath(update, nav, ax, az, al, bx, bz, bl, 150);
    for (const ch of tr.layerChanges) allChanges.push({ route: `${al}->${bl}`, ...ch });
  }
  // 램프(2) 로의 진입 전환이 실제로 있었는지와, 전환 시점의 좌표가 램프 영역 안인지 확인
  const enterRamp = allChanges.filter((x) => x.to === 2);
  assert.ok(enterRamp.length >= 3, '램프 진입 전환은 최소 3회(하행 2·상행 1): ' + JSON.stringify(enterRamp));
  for (const ch of enterRamp) {
    assert.equal(ch.pointFree, true, '램프 진입 전환 위치가 layer 2 pointFree 여야 함: ' + JSON.stringify(ch));
    if (ch.from === 1) {
      // 2027-01-01 쌍둥이 배치: 2F→1F▼ 하행 유닛은 서쪽(x -15~-13)으로 이동 — 램프 영역 x -14.58~-13.42 · z>2.05
      assert.ok(ch.z > 2.05 && ch.x > -14.58 && ch.x < -13.42, '하행 램프 진입은 램프 영역(z>2.05 · x -14.58~-13.42) 안에서: ' + JSON.stringify(ch));
    }
  }
  assert.ok(allChanges.every((ch) => ch.pointFree), '모든 층 전환이 pointFree: ' + JSON.stringify(allChanges.filter((x) => !x.pointFree)));
});
