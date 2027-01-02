/* PR #52 — Day 1 로비 기본 경비원 제거(초기 0명) · 태블릿 고용 시 로비 스폰 단위·회귀 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/pr52_day1_guards_zero_unit_test.mjs

   A. Day 1 초기 경비원 0명 — G.security=0 부팅(initAmbientCrew) 시 AMBIENT 0명 · scene 에 경비원 0 · 고정 add('sec_m_01') 잔존 0
   B. 태블릿 고용 — Lv.1(45,000) → 로비 순찰 1명 스폰 · Lv.2(80,000) → + 정문 상주 1명 = 2명 · 중복 sync 시 인원 불변
      · 실제 bindTabBody [data-sechire] 핸들러가 hireSecurity 를 호출 · 잔고 부족 시 미고용 · 고용 후 markSave
   C. 해고(fireSecurity) → 0명 전원 scene 에서 제거 · 재고용 시 다시 스폰
   D. 세이브/로드 — 저장 payload security·guards · applySave 가 G.security 복원 후 syncSecurityGuards 호출
      · 구세이브(security/guards 없음) = 0명 · 비정상 값(문자열·음수·99 등) 0~2 안전 보정 · 레벨별 복원 인원 일치
   E. 0명 상태 이벤트 — 진상 손님: 미고용이면 자동 처리 없음(플레이어 E 제지 경로 유지) · 고용 시 자동 처리
      · 좀도둑: 미고용이면 보안요원 자동 적발 없음 · 고용 시 자동 적발 · 0명에서 예외 0
   F. 순찰 — Lv.1 경비원 updateAmbient 가 로비 레인(x -8.4→8.4 · z 14.4)을 실제로 걷는다 · 0명이면 no-op
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const gameSrc = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  if (idx < 0) return null;
  const i = source.indexOf('{', idx);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    const ch = source[j];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return source.slice(idx, j + 1); }
  }
  throw new Error('unclosed function ' + name);
}
function extractArray(source, name) {
  const m = source.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\n\\]);`));
  assert.ok(m, `${name} 선언을 찾지 못함`);
  return new Function(`return ${m[1]};`)();
}

const POSTS = extractArray(gameSrc, 'SECURITY_GUARD_POSTS');
const FN = {
  normalizeSecurityLevel: extractFn(gameSrc, 'normalizeSecurityLevel'),
  securityGuardCount: extractFn(gameSrc, 'securityGuardCount'),
  syncSecurityGuards: extractFn(gameSrc, 'syncSecurityGuards'),
  initAmbientCrew: extractFn(gameSrc, 'initAmbientCrew'),
  hireSecurity: extractFn(gameSrc, 'hireSecurity'),
  fireSecurity: extractFn(gameSrc, 'fireSecurity'),
  updateAmbient: extractFn(gameSrc, 'updateAmbient'),
  updateTrouble: extractFn(gameSrc, 'updateTrouble'),
  resolveTrouble: extractFn(gameSrc, 'resolveTrouble'),
  updateSecurityEvents: extractFn(gameSrc, 'updateSecurityEvents'),
};

/* 가짜 로비 월드 — scene·makePerson·AMBIENT 를 실제 코드와 같은 계약으로 흉내 낸다 */
function makeWorld() {
  const log = { removed: [], added: [], toasts: [], alerts: [], saved: 0, spent: [] };
  const scene = {
    children: [],
    add(g) { this.children.push(g); g.parent = this; },
    remove(g) { const i = this.children.indexOf(g); if (i >= 0) this.children.splice(i, 1); g.parent = null; log.removed.push(g); },
  };
  const makePerson = (cfg) => ({
    cfg,
    parent: null,
    userData: { look: { model: cfg.model, role: cfg.role } },
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { y: 0 },
  });
  const G = {
    security: 0, money: 300000, time: 0, customers: [], trouble: null, secEvent: null, open: false, phase: 'play',
    rep: 4, rating: 4, stats: { troubleHandled: 0 }, pt: 0,
  };
  const player = { floor: 0, pos: { x: 0, z: 0 } };
  const env = {
    AMBIENT: [], SECURITY_GUARD_POSTS: POSTS, G, scene, makePerson, player, log,
    Math, Number, Set, JSON, console,
    inRamp: () => false, inB1Ramp: () => false,
    toast: (m) => log.toasts.push(String(m)),
    pushAlert: (k, m) => log.alerts.push([k, m]),
    updateHUD: () => {}, markSave: () => { log.saved++; },
    spendCash: (kind, amount, note) => { log.spent.push([kind, amount, note]); G.money -= Math.min(G.money, amount); return amount; },
    later: (sec, fn) => { env._timers.push([sec, fn]); },
    _timers: [],
    audio: {},
    clearTroubleCustomer: (c) => { c.troubleCleared = true; },
    leaveStore: (c) => { c.left = true; },
    nav: { clearDist: () => 99, pointFree: () => true },
    poseHuman: () => {},
  };
  const code = `
    ${FN.normalizeSecurityLevel}
    ${FN.securityGuardCount}
    ${FN.syncSecurityGuards}
    ${FN.initAmbientCrew}
    ${FN.hireSecurity}
    ${FN.fireSecurity}
    ${FN.updateAmbient}
    ${FN.updateTrouble}
    ${FN.resolveTrouble}
    ${FN.updateSecurityEvents}
    return { normalizeSecurityLevel, securityGuardCount, syncSecurityGuards, initAmbientCrew, hireSecurity, fireSecurity, updateAmbient, updateTrouble, resolveTrouble, updateSecurityEvents };
  `;
  const api = new Function('env', `with (env) {\n${code}\n}`)(env);
  return { env, api, scene, G, log, player };
}

/* ================= A. Day 1 초기 경비원 0명 ================= */
test('A1. 부팅(Day 1 · G.security=0) — initAmbientCrew 후 로비 경비원 0명 · scene 경비원 0', () => {
  const { env, api, scene } = makeWorld();
  assert.equal(env.G.security, 0);
  api.initAmbientCrew();
  assert.equal(env.AMBIENT.length, 0, 'Day 1 기본 상주 NPC 0명');
  assert.equal(scene.children.length, 0, '씬에 경비원 메시 0');
  assert.equal(api.syncSecurityGuards(), 0);
  assert.equal(env.AMBIENT.length, 0);
});

test('A2. game.js 에 고정 경비원 2명 배치(add(sec_m_01 …) 두 줄)가 남아 있지 않다', () => {
  // 과거 initAmbientCrew 는 add('sec_m_01', -3.6, 17.4, …) · add('sec_m_01', -8.4, 14.4, …) 두 명을 무조건 스폰했다
  const codeOnly = gameSrc.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  assert.equal(/add\('sec_m_01'/.test(codeOnly), false, '고정 add(sec_m_01) 잔존');
  const init = FN.initAmbientCrew;
  assert.ok(init.includes('syncSecurityGuards()'), 'initAmbientCrew 는 고용 상태 동기화만 수행');
  assert.equal(/makePerson|scene\.add/.test(init), false, 'initAmbientCrew 에 무조건 스폰 없음');
  // 자리 목록은 정확히 2곳(순찰 1 + 정문 상주 1) — 순찰이 0번(Lv.1), 정문 상주가 1번(Lv.2 추가)
  assert.equal(POSTS.length, 2);
  assert.equal(POSTS[0].mode, 'walk');
  assert.deepEqual([POSTS[0].x, POSTS[0].z], [-8.4, 14.4]);
  assert.deepEqual(POSTS[0].patrol, { from: -8.4, to: 8.4, z: 14.4 });
  assert.equal(POSTS[1].mode, 'idle');
  assert.deepEqual([POSTS[1].x, POSTS[1].z], [-3.6, 17.4]);
});

/* ================= B. 태블릿 고용 → 로비 스폰 ================= */
test('B1. Lv.1 고용(45,000) → 로비 순찰 경비원 1명 스폰 · Lv.2 업그레이드(80,000) → 총 2명', () => {
  const { env, api, scene, log } = makeWorld();
  api.initAmbientCrew();
  // Lv.1
  assert.equal(api.hireSecurity(1), true);
  assert.equal(env.G.security, 1);
  assert.equal(env.AMBIENT.length, 1);
  assert.equal(scene.children.length, 1);
  const g1 = env.AMBIENT[0];
  assert.equal(g1.kind, 'guard');
  assert.equal(g1.slot, 0);
  assert.equal(g1.mode, 'walk');
  assert.equal(g1.group.parent, scene, '씬에 부착');
  assert.deepEqual([g1.group.position.x, g1.group.position.z], [-8.4, 14.4], '로비 순찰 시작 좌표');
  assert.equal(g1.group.userData.look.model, 'sec_m_01');
  assert.deepEqual(log.spent[0], ['security_hire', 45000, '보안요원 Lv.1']);
  assert.equal(env.G.money, 255000);
  assert.ok(log.saved >= 1, '고용 즉시 저장(markSave)');
  assert.match(log.toasts.at(-1), /로비에 1명 배치/);
  // 같은 레벨 재호출은 중복 스폰·중복 차감 없음
  assert.equal(api.hireSecurity(1), false);
  assert.equal(env.AMBIENT.length, 1);
  assert.equal(env.G.money, 255000);
  // Lv.2 업그레이드
  assert.equal(api.hireSecurity(2), true);
  assert.equal(env.G.security, 2);
  assert.equal(env.AMBIENT.length, 2);
  assert.deepEqual(env.AMBIENT.map((a) => a.slot), [0, 1]);
  assert.equal(env.AMBIENT[0].mode, 'walk');
  assert.equal(env.AMBIENT[1].mode, 'idle');
  assert.deepEqual([env.AMBIENT[1].group.position.x, env.AMBIENT[1].group.position.z], [-3.6, 17.4]);
  assert.deepEqual(log.spent[1], ['security_hire', 80000, '보안요원 Lv.2']);
  assert.match(log.toasts.at(-1), /로비에 2명 배치/);
  // 반복 sync — 인원·씬 불변(중복 스폰 0)
  assert.equal(api.syncSecurityGuards(), 2);
  assert.equal(api.syncSecurityGuards(), 2);
  assert.equal(env.AMBIENT.length, 2);
  assert.equal(scene.children.length, 2);
});

test('B2. 잔고 부족 시 고용 거절 — 0명·차감 0·저장 0', () => {
  const { env, api, scene, log } = makeWorld();
  env.G.money = 44999;
  assert.equal(api.hireSecurity(1), false);
  assert.equal(env.G.security, 0);
  assert.equal(env.AMBIENT.length, 0);
  assert.equal(scene.children.length, 0);
  assert.equal(log.spent.length, 0);
  assert.equal(log.saved, 0);
  assert.match(log.toasts.at(-1), /잔고가 부족/);
});

test('B3. 태블릿 직원 탭 배선 — [data-sechire] → hireSecurity · [data-secfire] → fireSecurity · 버튼/비용 유지', () => {
  assert.ok(gameSrc.includes("document.querySelectorAll('[data-sechire]').forEach((b) => b.addEventListener('click', () => {\n    hireSecurity(Number(b.dataset.sechire));\n    renderTablet();\n  }));"), 'data-sechire 핸들러가 hireSecurity 호출');
  assert.ok(gameSrc.includes("document.querySelectorAll('[data-secfire]').forEach((b) => b.addEventListener('click', () => { fireSecurity(); renderTablet(); }));"));
  assert.ok(FN.hireSecurity.includes('const price = level === 1 ? 45000 : 80000;'), '기존 고용 비용(45,000 · 80,000) 유지');
  assert.ok(gameSrc.includes('data-sechire="1"') && gameSrc.includes('data-sechire="2"') && gameSrc.includes('data-secfire="1"'), '태블릿 보안요원 고용/승급/해고 버튼');
});

/* ================= C. 해고 → 0명 ================= */
test('C1. fireSecurity — Lv.2 해고 시 2명 모두 scene 제거 · AMBIENT 0 · 재고용 시 다시 스폰', () => {
  const { env, api, scene, log } = makeWorld();
  api.initAmbientCrew();
  api.hireSecurity(1); api.hireSecurity(2);
  assert.equal(env.AMBIENT.length, 2);
  const spawned = env.AMBIENT.map((a) => a.group);
  assert.equal(api.fireSecurity(), true);
  assert.equal(env.G.security, 0);
  assert.equal(env.AMBIENT.length, 0, '해고 후 0명');
  assert.equal(scene.children.length, 0, '씬에서 전원 제거');
  assert.equal(log.removed.length, 2);
  for (const g of spawned) assert.equal(g.parent, null, '제거된 경비원 parent=null');
  assert.match(log.toasts.at(-1), /해고/);
  // 미고용 상태에서 해고는 no-op
  assert.equal(api.fireSecurity(), false);
  // 재고용
  env.G.money = 300000;
  assert.equal(api.hireSecurity(1), true);
  assert.equal(env.AMBIENT.length, 1);
  assert.equal(scene.children.length, 1);
});

/* ================= D. 세이브/로드 · 구세이브 호환 ================= */
test('D1. normalizeSecurityLevel — 구세이브·비정상 값 안전 보정 (0~2)', () => {
  const { api } = makeWorld();
  const cases = [[undefined, 0], [null, 0], [0, 0], ['', 0], ['abc', 0], [NaN, 0], [Infinity, 0], [-3, 0], [0.4, 0], [1, 1], ['1', 1], [1.9, 1], [2, 2], [3, 2], [99, 2], [true, 1]];
  for (const [input, want] of cases) {
    assert.equal(api.normalizeSecurityLevel(input), want, `normalizeSecurityLevel(${String(input)})`);
    assert.equal(api.securityGuardCount(input), want, `securityGuardCount(${String(input)})`);
  }
});

test('D2. applySave 복원식 — security 우선 · 없으면 guards · 둘 다 없으면 0명 (구세이브 호환)', () => {
  const m = gameSrc.match(/G\.security = normalizeSecurityLevel\((d\.security[^;]*)\);/);
  assert.ok(m, 'applySave 보안요원 복원식 존재');
  const expr = m[1];
  const { api } = makeWorld();
  const restore = (d) => api.normalizeSecurityLevel(new Function('d', `return ${expr}`)(d));
  assert.equal(restore({}), 0, '보안요원 필드 없는 구세이브 → 0명');
  assert.equal(restore({ v: 1 }), 0);
  assert.equal(restore({ security: 0 }), 0);
  assert.equal(restore({ security: 1 }), 1);
  assert.equal(restore({ security: 2 }), 2);
  assert.equal(restore({ guards: 1 }), 1, 'guards 필드 폴백');
  assert.equal(restore({ security: 2, guards: 2 }), 2);
  assert.equal(restore({ security: 'x' }), 0, '오염 값 → 0명');
  // applySave 가 복원 직후 로비 스폰을 동기화하는지
  const apply = extractFn(gameSrc, 'applySave');
  const iSet = apply.indexOf('G.security = normalizeSecurityLevel(');
  const iSync = apply.indexOf('syncSecurityGuards()', iSet);
  assert.ok(iSet > 0 && iSync > iSet, 'applySave: G.security 복원 후 syncSecurityGuards 호출');
});

test('D3. 저장 payload — security(0~2) · guards(인원수) 기록', () => {
  assert.ok(gameSrc.includes('security: normalizeSecurityLevel(G.security), guards: securityGuardCount(G.security)'), 'saveGame 필드');
  const { env, api } = makeWorld();
  api.initAmbientCrew(); api.hireSecurity(1);
  assert.equal(api.securityGuardCount(env.G.security), 1);
  api.hireSecurity(2);
  assert.equal(api.securityGuardCount(env.G.security), 2);
});

test('D4. 세이브 복원 시나리오 — 레벨별 스폰 인원이 저장 당시와 일치 (0→0 · 1→1 · 2→2) + 새 게임 리셋', () => {
  for (const lv of [0, 1, 2]) {
    const { env, api, scene } = makeWorld();
    // 부팅 직후(0명) 로드가 들어와도 레벨만큼 다시 스폰된다
    api.initAmbientCrew();
    env.G.security = api.normalizeSecurityLevel(lv);
    api.syncSecurityGuards();
    assert.equal(env.AMBIENT.length, lv, `Lv.${lv} 로드 → 경비원 ${lv}명`);
    assert.equal(scene.children.length, lv);
    assert.deepEqual(env.AMBIENT.map((a) => a.slot), Array.from({ length: lv }, (_, i) => i));
  }
  // 새 게임 분기: startGame 이 G.security=0 + syncSecurityGuards() 로 되돌린다
  const start = extractFn(gameSrc, 'startGame');
  assert.ok(start.includes('G.security = 0; syncSecurityGuards();'), '새 게임 경비원 0명 초기화');
  // 마스터 확인 모드는 Lv.2(2명) 스폰 유지
  const master = extractFn(gameSrc, 'applyMasterState');
  assert.ok(master.includes('G.security = 2; syncSecurityGuards();'), '마스터 모드 경비원 2명 스폰');
});

/* ================= E. 0명 상태 진상·좀도둑 이벤트 무에러 ================= */
test('E1. 진상 손님 — 0명(미고용)이면 보안요원 자동 처리 없음 · 고용(Lv.1)이면 자동 처리', () => {
  const mk = () => {
    const w = makeWorld();
    const bubbles = [];
    const c = { alive: true, pos: { x: 5, z: 5 }, state: 'trouble', bubble: (t) => bubbles.push(t) };
    w.env.G.trouble = { customer: c, t: 0, resolved: false, handledBy: null, secT: 0 };
    w.env.G.security = 0;
    return { ...w, c, bubbles };
  };
  // 0명 — 10초(진상 방치 한도 40초 미만) 진행해도 보안요원 처리 없음
  {
    const { env, api, log } = mk();
    for (let i = 0; i < 100; i++) api.updateTrouble(0.1);
    assert.equal(env.G.trouble.resolved, false, '미고용 시 자동 제지 없음');
    assert.equal(env.G.trouble.secT || 0, 0);
    assert.equal(env.AMBIENT.length, 0);
    assert.doesNotThrow(() => api.updateTrouble(0.1));
  }
  // Lv.1 고용 — 자동 제지(resolveTrouble('security')) 후 평판 +0.4
  {
    const { env, api, log } = mk();
    env.G.money = 300000;
    api.hireSecurity(1);
    env.G.security = 1;
    const rep0 = env.G.rep;
    for (let i = 0; i < 100 && !env.G.trouble.resolved; i++) api.updateTrouble(0.1);
    assert.equal(env.G.trouble.resolved, true);
    assert.equal(env.G.trouble.handledBy, 'security');
    assert.ok(Math.abs(env.G.rep - (rep0 + 0.4)) < 1e-9);
    assert.ok(log.alerts.some(([k, m]) => k === 'ok' && /보안요원/.test(m)));
  }
});

test('E2. 좀도둑 — 0명이면 보안요원 자동 적발 없음 · 고용 시 자동 적발 · 0명에서 예외 0', () => {
  const mk = (security) => {
    const w = makeWorld();
    const caught = [];
    const ev = {
      state: 'alert', covered: false, t: 8.5, done: false, taken: ['handcream'], shelf: { id: 'sh1', pickPid: () => null, takeItem: () => null },
      c: { alive: true, pos: { x: 1, z: 1 }, bubble: () => {} }, marker: null,
    };
    w.env.G.secEvent = ev;
    w.env.G.security = security;
    w.env.catchShoplifter = (by) => caught.push(by);
    w.env.finishShopliftEvent = () => {};
    w.env.shopliftSucceed = () => {};
    w.env.returnShopliftTaken = () => 0;
    w.env.updateLostItems = () => {};
    w.env.Econ = { logMove: () => {} };
    w.env.priceOf = () => 1000;
    // updateSecurityEvents 본문이 참조하는 함수들을 env 에 주입한 뒤 재컴파일
    const code = `${FN.updateSecurityEvents}\nreturn updateSecurityEvents;`;
    const fn = new Function('env', `with (env) {\n${code}\n}`)(w.env);
    return { ...w, ev, caught, fn };
  };
  // 미고용(0명) — t=8.5 에서 자동 적발 없음
  {
    const { env, ev, caught, fn } = mk(0);
    assert.doesNotThrow(() => fn(0.1));
    assert.equal(ev.t, 8.6);
    assert.deepEqual(caught, [], '0명 — 보안요원 자동 적발 없음');
    assert.equal(env.AMBIENT.length, 0);
  }
  // 고용(1명) — t>8 이면 보안요원 자동 적발
  {
    const { ev, caught, fn } = mk(1);
    fn(0.1);
    assert.deepEqual(caught, ['security'], '고용 시 보안요원 자동 적발');
  }
});

/* ================= F. 순찰 동작 · 0명 no-op ================= */
test('F1. Lv.1 경비원 — updateAmbient 가 로비 레인(x -8.4→8.4 · z 14.4)을 걷는다', () => {
  const { env, api } = makeWorld();
  api.initAmbientCrew();
  assert.doesNotThrow(() => api.updateAmbient(0.5));   // 0명이면 no-op
  env.G.money = 100000;
  api.hireSecurity(1);
  const g = env.AMBIENT[0].group;
  env.G.time = 1000;
  const x0 = g.position.x;
  for (let i = 0; i < 20; i++) api.updateAmbient(0.5);
  assert.ok(g.position.x > x0 + 1.0, `동쪽으로 순찰 이동 (${x0} → ${g.position.x})`);
  assert.ok(Math.abs(g.position.z - 14.4) < 0.05, '순찰 레인 z 14.4 유지');
  assert.equal(+g.rotation.y.toFixed(4), +(Math.PI / 2).toFixed(4), '이동 방향 정면(+π/2)');
  assert.ok(env.AMBIENT[0].dir === 1);
});

test('F2. 고용 레벨 UI 문구 — 미고용 0명 / 고용 시 경비원 N명 표기', () => {
  const v = extractFn(gameSrc, 'viewSecurity');
  assert.ok(v.includes('경비원 ${guards}명 배치'), '고용 시 인원 표기');
  assert.ok(v.includes('경비원 0명'), '미고용 0명 표기');
  assert.ok(v.includes('로비에 경비원이 바로 배치'), '고용 즉시 로비 배치 안내');
});
