/* 이어하기 렉 해결 3건(딱 최소 패치) 단위 검증 — feat/continue-lag-cache-fix-20270101 (2027-01-01)
   실행: node --test dept-store-3d-demo/tests/item_proto_cache_unit_test.mjs
   A. store.js buildItemMeshSafe: 상품 원형(프로토타입) 캐시
      · 같은 p.id → buildItemMesh 1회 호출 · proto.clone(true) 는 매번 별도 인스턴스(자식 포함) · 지오메트리·재질은 공유
      · 호출자가 clone 의 위치·스케일·userData 를 바꿔도 원형·다른 clone 에 영향 없음
      · p 없음(p.id 없음)·buildItemMesh 예외 → 캐시하지 않고 새 빈 Group 폴백(예외 전파 0)
      · addItem 3개 경로(2343·2747·2996) 가 여전히 buildItemMeshSafe(prod) 를 쓴다
   B. game.js applySave: syncTower() 가 W.setFloorView(...) 보다 먼저
      · 실제 shadowProxy 로 순서 효과 재현 — 옥상을 먼저 옮기면 isFresh=true(재빌드 0), 나중에 옮기면 isFresh=false(자동 재빌드)
   C. game.js createStocker/createBoothStaff: 새 액터 전에 기존 모델 scene.remove (타이틀 왕복 이어하기 시 직원 메시 누적 방지) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const THREE = await import(url.pathToFileURL(path.join(root, 'vendor', 'three.module.js')).href);
const SP = await import(url.pathToFileURL(path.join(jsDir, 'shadowproxy.js')).href);

/* ---------- 원문 추출: _itemProtoCache + buildItemMeshSafe ---------- */
const protoStart = storeSrc.indexOf('const _itemProtoCache = new Map();');
const protoEnd = storeSrc.indexOf('function makeMannequin', protoStart);
assert.ok(protoStart > 0 && protoEnd > protoStart, 'store.js 에서 _itemProtoCache 구간 추출 실패');
const protoSnippet = storeSrc.slice(protoStart, protoEnd);

function makeSafeHarness(impl) {
  let calls = 0;
  const seen = [];
  const factory = new Function('buildItemMesh', 'THREE', `${protoSnippet};\nreturn { buildItemMeshSafe, _itemProtoCache };`);
  const api = factory((p) => { calls += 1; seen.push(p && p.id); return impl(p); }, THREE);
  return { ...api, stats: () => ({ calls, seen }) };
}
function realProto(p) {
  const g = new THREE.Group();
  g.name = 'item:' + p.id;
  g.userData.productId = p.id;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.3), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.position.y = 0.1;
  g.add(mesh);
  return g;
}

test('A1. 캐시 히트 — 같은 p.id 는 buildItemMesh 1회 · clone(true) 마다 별도 인스턴스 · 지오메트리/재질 공유', () => {
  const H = makeSafeHarness(realProto);
  const p = { id: 'perfume_rose' };
  const r1 = H.buildItemMeshSafe(p);
  const r2 = H.buildItemMeshSafe(p);
  const r3 = H.buildItemMeshSafe({ id: 'perfume_rose' });
  assert.equal(H.stats().calls, 1, '동일 p.id → buildItemMesh 는 1회만 호출');
  assert.deepEqual(H.stats().seen, ['perfume_rose']);
  assert.equal(H._itemProtoCache.size, 1);
  const proto = H._itemProtoCache.get('perfume_rose');
  for (const r of [r1, r2, r3]) {
    assert.ok(r && r.isGroup, 'clone 은 Group 인스턴스');
    assert.notEqual(r, proto, '캐시된 원형을 그대로 돌려주지 않는다');
    assert.equal(r.children.length, 1, 'clone(true) 재귀 복제 — 자식 메시 포함');
    assert.equal(r.children[0].isMesh, true);
  }
  assert.notEqual(r1, r2, '호출마다 별도 인스턴스');
  assert.notEqual(r2, r3);
  assert.notEqual(r1.children[0], r2.children[0], '자식 메시도 별도 인스턴스');
  assert.equal(r1.children[0].geometry, r2.children[0].geometry, '지오메트리는 원형과 공유(메모리 절약)');
  assert.equal(r1.children[0].material, r2.children[0].material, '재질은 원형과 공유');
  assert.equal(r1.children[0].castShadow, false, 'castShadow=false 유지(그림자 대리 메시 후보에 안 들어감)');
  // 호출자(addItem)는 clone 의 위치·스케일·userData 만 바꾼다 — 원형·다른 clone 에 새지 않아야 캐시 공유가 안전
  r1.position.set(1.5, 0, -2.5); r1.scale.setScalar(1.38); r1.rotation.y = Math.PI; r1.userData.pid = 'perfume_rose'; r1.userData.slotIndex = 3;
  assert.equal(r2.position.x, 0); assert.equal(r2.scale.x, 1); assert.equal(r2.rotation.y, 0);
  assert.equal(r2.userData.pid, undefined); assert.equal(r2.userData.slotIndex, undefined);
  assert.equal(proto.position.x, 0); assert.equal(proto.scale.x, 1); assert.equal(proto.userData.pid, undefined);
});

test('A2. 상품별 캐시 — 다른 p.id 는 따로 1회씩만 만든다', () => {
  const H = makeSafeHarness(realProto);
  const a1 = H.buildItemMeshSafe({ id: 'lipstick_red' });
  const b1 = H.buildItemMeshSafe({ id: 'hand_cream' });
  const a2 = H.buildItemMeshSafe({ id: 'lipstick_red' });
  const b2 = H.buildItemMeshSafe({ id: 'hand_cream' });
  assert.equal(H.stats().calls, 2, '서로 다른 id 2종 → buildItemMesh 2회');
  assert.equal(H._itemProtoCache.size, 2);
  assert.notEqual(a1, b1);
  assert.notEqual(a1, a2); assert.notEqual(b1, b2);
  assert.equal(a1.children[0].geometry, a2.children[0].geometry);
  assert.notEqual(a1.children[0].geometry, b1.children[0].geometry);
});

test('A3. 폴백 — p 없음/예외는 캐시하지 않고 새 빈 Group(예외 전파 0), 다음 성공 호출은 다시 캐시', () => {
  let fail = true;
  let attempts = 0, throws = 0;
  const H = makeSafeHarness((p) => {
    if (!p || !p.id) throw new TypeError('product required');
    attempts += 1;
    if (fail) { throws += 1; throw new Error('boom'); }
    return realProto(p);
  });
  assert.equal(H.buildItemMeshSafe(null).isGroup, true, 'p=null → 빈 Group 폴백');
  assert.equal(H.buildItemMeshSafe(undefined).isGroup, true, 'p=undefined → 빈 Group 폴백');
  assert.equal(H.buildItemMeshSafe({ name: 'no id' }).isGroup, true, 'p.id 없음 → 빈 Group 폴백');
  assert.equal(H._itemProtoCache.size, 0, 'p 없음은 캐시하지 않는다');
  const g1 = H.buildItemMeshSafe({ id: 'broken' });
  const g2 = H.buildItemMeshSafe({ id: 'broken' });
  assert.equal(g1.isGroup, true); assert.equal(g2.isGroup, true);
  assert.notEqual(g1, g2, '예외 폴백은 호출마다 새 Group');
  assert.equal(g1.children.length, 0, '빈 Group (빈 fallback)');
  assert.equal(H._itemProtoCache.size, 0, '예외 결과는 캐시하지 않는다(다음 호출 재시도)');
  assert.equal(attempts, 2, '예외 시 buildItemMesh 재호출(실패 2회)');
  assert.equal(throws, 2);
  // 이후 정상 빌드가 되면 그때 캐시하고 재사용한다
  fail = false;
  const ok1 = H.buildItemMeshSafe({ id: 'broken' });
  const ok2 = H.buildItemMeshSafe({ id: 'broken' });
  assert.equal(attempts, 3, '실패 2회 + 성공 1회');
  assert.equal(ok1.children.length, 1); assert.notEqual(ok1, ok2);
  assert.equal(H._itemProtoCache.size, 1);
  assert.equal(H.stats().calls, 6, '성공 캐시 후 재호출 없음(폴백 3 + 실패 2 + 성공 1)');
});

test('A4. store.js 배선 — _itemProtoCache=Map · proto.clone(true) · addItem 3경로가 buildItemMeshSafe(prod) 사용', () => {
  assert.match(storeSrc, /const _itemProtoCache = new Map\(\);/);
  assert.match(storeSrc, /let proto = _itemProtoCache\.get\(p\.id\);/);
  assert.match(storeSrc, /return proto\.clone\(true\);/);
  const calls = storeSrc.match(/buildItemMeshSafe\(prod\)/g) || [];
  assert.equal(calls.length, 3, '매대 addItem 3경로(2343·2747·2996)가 그대로 buildItemMeshSafe(prod) 를 쓴다');
});

/* ---------- B. applySave: syncTower() → W.setFloorView(...) 순서 ---------- */
const applySaveStart = gameSrc.indexOf('function applySave(d) {');
const applySaveEnd = gameSrc.indexOf('/* ================= 거리 풍경', applySaveStart);
assert.ok(applySaveStart > 0 && applySaveEnd > applySaveStart, 'applySave 구간 추출 실패');
const applySaveSrc = gameSrc.slice(applySaveStart, applySaveEnd);
const iTower = applySaveSrc.indexOf('syncTower();');
const iView = applySaveSrc.indexOf("W.setFloorView(player.floor === 2 ? 2 : player.floor)");
const towerFirst = iTower >= 0 && iView >= 0 && iTower < iView;

test('B1. 소스 — applySave 에서 syncTower() 가 W.setFloorView 보다 먼저 호출된다', () => {
  assert.ok(iTower >= 0, 'applySave 안 syncTower() 호출 없음');
  assert.ok(iView >= 0, 'applySave 안 W.setFloorView(player.floor...) 호출 없음');
  assert.ok(iTower < iView, 'syncTower() 가 W.setFloorView 보다 먼저여야 shadowProxy 재빌드가 없다');
  assert.match(applySaveSrc, /if \(G\.floors\['1F'\]\) W\.setFloorView\(player\.floor === 2 \? 2 : player\.floor\);/);
  // setFloorView 바로 앞(같은 문장 블록)에 syncTower 가 있어야 G.floors 복원 뒤·applySeason 뒤다
  const between = applySaveSrc.slice(iTower, iView);
  assert.ok(between.length < 400, 'syncTower 와 setFloorView 사이에 다른 복원 작업이 끼어들지 않는다');
});

test('B2. shadowProxy 실동작 — applySave 의 실제 순서로 옥상을 옮기면 isFresh=true(추가 재빌드 0), 옛 순서면 false', () => {
  function runOrder(orderTowerFirst) {
    const scene = new THREE.Scene();
    const W = { viewFloor: 0 };
    const roof = new THREE.Group();               // buildTower 의 옥상 그룹(그림자 캐스터 포함)
    const m = new THREE.Mesh(new THREE.BoxGeometry(4, 0.5, 4), new THREE.MeshStandardMaterial({ side: THREE.FrontSide }));
    m.castShadow = true;
    roof.add(m);
    scene.add(roof);
    const sp = SP.createShadowProxy(scene, W, { dynamicRoots: () => [] });
    const syncTower = () => { roof.position.y = 19 + 3 * 3.75; };   // 3F~5F 해금 → 옥상 +11.25m (syncTower → setTowerHeight)
    const setFloorView = () => { sp.refresh('view'); };              // floors.js setFloorView 끝의 refresh('view')
    if (orderTowerFirst) { syncTower(); setFloorView(); } else { setFloorView(); syncTower(); }
    return { fresh: sp.isFresh(), builds: sp.stats().builds, held: sp.stats().held };
  }
  const now = runOrder(towerFirst);
  assert.equal(now.fresh, true, 'syncTower 먼저 → 대리 메시가 최종 옥상 위치로 만들어져 isFresh=true');
  assert.equal(now.builds, 1, '대리 메시는 setFloorView 의 refresh(view) 1회만');
  assert.equal(now.held, 1);
  const old = runOrder(false);
  assert.equal(old.fresh, false, '재현: 옛 순서(setFloorView→syncTower)면 isFresh=false → 다음 그림자 갱신에서 자동 재빌드');
});

/* ---------- C. createStocker / createBoothStaff — 기존 모델 scene.remove 후 교체 ---------- */
function extractFn(source, name) {
  const idx = source.indexOf('function ' + name + '(');
  if (idx < 0) throw new Error('function not found: ' + name);
  let i = source.indexOf('(', idx), pd = 0;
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
  throw new Error('unclosed function: ' + name);
}
const staffSrc = extractFn(gameSrc, 'createBoothStaff') + '\n' + extractFn(gameSrc, 'createStocker');
const staffFactory = new Function('env', `with (env) {\n${staffSrc}\nreturn { createBoothStaff, createStocker };\n}`);

function makeStaffEnv() {
  const removed = [];
  const live = [];
  const scene = {
    live, removed,
    remove(g) { const k = live.indexOf(g); if (k >= 0) live.splice(k, 1); removed.push(g); },
  };
  class Staff {
    constructor(game, role, grade) {
      this.game = game; this.role = role; this.grade = grade;
      this.group = { role, grade, position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
      live.push(this.group);   // 실제 Staff 생성자는 scene.add(this.group) 를 한다
    }
  }
  const env = {
    scene, Staff, GAME: {},
    G: { staff: { stocker: null }, boothStaff: {} },
    W: { booths: [{ id: 'bo_a', mod: { cashier: { x: 1, z: 2 }, floor: 0 }, floorY: 0 }] },
  };
  const api = staffFactory(env);
  return { ...api, env, scene, removed, live };
}

test('C1. 소스 — 새 액터 생성 전 기존 모델을 scene.remove 한다', () => {
  const boothFn = extractFn(gameSrc, 'createBoothStaff');
  const stockerFn = extractFn(gameSrc, 'createStocker');
  const iBoothRemove = boothFn.indexOf('scene.remove(prev.actor.group)');
  const iBoothNew = boothFn.indexOf('new Staff(GAME');
  assert.ok(iBoothRemove > 0 && iBoothNew > iBoothRemove, 'createBoothStaff: scene.remove(prev.actor.group) → new Staff 순서');
  assert.match(boothFn, /const prev = G\.boothStaff\[boothId\];/);
  const iStockRemove = stockerFn.indexOf('scene.remove(prev.group)');
  const iStockNew = stockerFn.indexOf('new Staff(GAME');
  assert.ok(iStockRemove > 0 && iStockNew > iStockRemove, 'createStocker: scene.remove(prev.group) → new Staff 순서');
  assert.match(stockerFn, /const prev = G\.staff && G\.staff\.stocker;/);
});

test('C2. createStocker — 두 번 불러도 씬에는 진열 직원 1명(이전 모델 remove)', () => {
  const E = makeStaffEnv();
  const s1 = E.createStocker(1);
  assert.equal(E.live.length, 1);
  assert.equal(E.env.G.staff.stocker, s1);
  const s2 = E.createStocker(2);
  assert.equal(E.env.G.staff.stocker, s2, '새 액터로 교체');
  assert.notEqual(s2, s1);
  assert.equal(E.live.length, 1, '씬에 남은 진열 직원 모델은 1개');
  assert.equal(E.removed.length, 1, '이전 모델이 scene.remove 되었다');
  assert.equal(E.removed[0], s1.group);
  assert.equal(s2.group.position.x, -9.3); assert.equal(s2.group.position.z, 8.7);
});

test('C3. createBoothStaff — 같은 부스 재이어하기 시 캐셔 메시 누적 0 · 없는 부스는 기존 캐셔 유지', () => {
  const E = makeStaffEnv();
  const c1 = E.createBoothStaff('bo_a', 1);
  assert.equal(E.env.G.boothStaff.bo_a.actor, c1);
  assert.equal(E.live.length, 1);
  const c2 = E.createBoothStaff('bo_a', 2);
  assert.equal(E.env.G.boothStaff.bo_a.actor, c2);
  assert.equal(E.env.G.boothStaff.bo_a.grade, 2);
  assert.equal(E.live.length, 1, '같은 부스 캐셔는 1명만 남는다');
  assert.equal(E.removed.length, 1);
  assert.equal(E.removed[0], c1.group);
  // 없는 부스 → null, 기존 캐셔는 그대로(remove 0)
  assert.equal(E.createBoothStaff('bo_missing', 3), null);
  assert.equal(E.env.G.boothStaff.bo_a.actor, c2);
  assert.equal(E.live.length, 1);
  assert.equal(E.removed.length, 1);
});
