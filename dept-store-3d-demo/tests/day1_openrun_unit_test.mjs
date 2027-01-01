/* PR #37 — 1일차 · 첫 확장 전 OPEN RUN OFF 단위 검증 (2027-01-02)
   실행: node --test dept-store-3d-demo/tests/day1_openrun_unit_test.mjs
   A. 소스 가드 구조 — openRunScheduledToday(): MASTER·R키 예외 → G.day <= 1 차단 → 첫 확장 전 차단 → 기존 조건 유지
   B. 실행 검증 (game.js 원문에서 hasFirstExpansion·openRunScheduledToday·prepareOpenRunForDay 추출)
      B1 1일차(새 게임)는 평판·명성·고급도가 높아도 차단 · 확장 완료 세이브여도 1일차는 차단
      B2 첫 확장 전(새 게임 기본 상태)은 2~6일차 모두 차단(기존 조건 충족이어도)
      B3 확장 하나라도 완료(1F 2단계·구역·B2·주차장·에스컬레이터·엘리베이터) → 홀수 날 정상 발생
      B4 확장 후 Day 2+ 기존 조건(홀수 날·고급도 ★2+·평판 5+·명성 4.3+) 그대로 동작
      B5 MASTER 모드 항상 허용 · R키(forced) 예외 유지
      B6 prepareOpenRunForDay(): 차단 날 reset만 하고 beginOpenRunStandby(대기줄·예고 배너) 미호출
      B7 구세이브 호환: legacy 'starter'/'fashion' 은 확장 권리 보존으로 인정 · 신규 세이브(f1Legacy null)는 차단 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);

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
const FN_NAMES = ['hasFirstExpansion', 'openRunScheduledToday', 'prepareOpenRunForDay'];
const fns = [];
const have = {};
for (const n of FN_NAMES) { const f = extractFn(gameSrc, n); have[n] = !!f; if (f) fns.push(f); }
assert.ok(FN_NAMES.every((n) => have[n]), '추출 실패: ' + FN_NAMES.filter((n) => !have[n]).join(', '));
const harness = new Function('env', `with (env) {\n${fns.join('\n')}\nreturn { ${FN_NAMES.join(', ')} };\n}`);

const NEW_ZONES = { starter: true, fashion: false, food: false, floor2: false, floor3: false, floor4: false, floor5: false, b1: false, b2: false };

function makeEnv(o = {}) {
  const calls = { reset: 0, begin: [] };
  const G = {
    day: o.day != null ? o.day : 1,
    zones: { ...NEW_ZONES, ...(o.zones || {}) },
    floors: { '1F': true, '2F': false, '3F': false, '4F': false, '5F': false, B1: false, B2: false, ...(o.floors || {}) },
    f1Stage: o.f1Stage != null ? o.f1Stage : 1,
    f1Legacy: o.f1Legacy !== undefined ? o.f1Legacy : null,
    parkingCap: o.parkingCap != null ? o.parkingCap : 4,
    transport: { escalator: false, elevator: false, ...(o.transport || {}) },
    rep: o.rep != null ? o.rep : 0,
    rating: o.rating != null ? o.rating : 4.0,
    openRun: o.openRun || { state: 'idle', day: 0, count: 0, forced: false },
    decor: [],
  };
  const env = {
    G, Math,
    MASTER: !!o.master,
    f1UnlockedStage: () => Layout.f1UnlockedStatus(G.f1Stage, G.f1Legacy),
    prestigeLevel: () => (o.prestige != null ? o.prestige : 1),
    resetOpenRun: () => { calls.reset++; return true; },
    beginOpenRunStandby: (forced) => { calls.begin.push(!!forced); return true; },
  };
  const api = harness(env);
  return { G, env, api, calls };
}

/* ================= A. 소스 가드 구조 ================= */
test('A1. openRunScheduledToday() — MASTER·forced 예외 뒤 G.day <= 1 차단 → 첫 확장 전 차단 → 기존 조건 유지', () => {
  const fn = extractFn(gameSrc, 'openRunScheduledToday');
  assert.match(fn, /if \(MASTER\) return true;/, 'MASTER 항상 허용 유지');
  assert.match(fn, /if \(G\.openRun && G\.openRun\.forced && G\.openRun\.day === G\.day\) return true;/, 'R키(forced) 예외 유지');
  assert.match(fn, /if \(G\.day <= 1\) return false;/, 'G.day <= 1 차단 가드');
  assert.equal(/G\.day === 1\) return true/.test(fn), false, '옛 1일차 허용 라인 잔존');
  assert.match(fn, /if \(!hasFirstExpansion\(\)\) return false;/, '첫 확장 전 차단 가드');
  assert.match(fn, /if \(G\.day % 2 === 1\) return true;/, '홀수 날 조건 유지');
  assert.match(fn, /if \(prestigeLevel\(\) >= 2\) return true;/, '고급도 ★2+ 조건 유지');
  assert.match(fn, /if \(\(G\.rep \|\| 0\) >= 5\) return true;/, '평판 5+ 조건 유지');
  assert.match(fn, /if \(\(G\.rating \|\| 0\) >= 4\.3\) return true;/, '명성 4.3+ 조건 유지');
  // 가드 순서: MASTER → forced → day <= 1 → 첫 확장 전 → 나머지
  const order = ['if (MASTER) return true;', 'forced && G.openRun.day === G.day', 'if (G.day <= 1) return false;', 'if (!hasFirstExpansion()) return false;', 'if (G.day % 2 === 1) return true;'];
  let prev = -1;
  for (const s of order) { const i = fn.indexOf(s); assert.ok(i > prev, `가드 순서 어긋남: ${s}`); prev = i; }
});

test('A2. hasFirstExpansion() — 1F 2단계 이상 · 구역(명품·식품·2F~5F·B1·B2) · B2 층 · 주차장 8면+ · 에스컬레이터/엘리베이터', () => {
  const fn = extractFn(gameSrc, 'hasFirstExpansion');
  assert.match(fn, /f1UnlockedStage\(\) >= 2/, '1F 2단계 이상');
  assert.match(fn, /\['fashion', 'food', 'floor2', 'floor3', 'floor4', 'floor5', 'b1', 'b2'\]/, '구역 플래그 목록');
  assert.match(fn, /G\.floors\.B2/, 'B2 주차장 층');
  assert.match(fn, /G\.parkingCap \|\| 0\) >= 8/, '주차장 확장(4→8면)');
  assert.match(fn, /G\.transport\.escalator \|\| G\.transport\.elevator/, '에스컬레이터/엘리베이터');
});

test('A3. prepareOpenRunForDay() — resetOpenRun 뒤 openRunScheduledToday() 일 때만 beginOpenRunStandby() 호출', () => {
  const fn = extractFn(gameSrc, 'prepareOpenRunForDay');
  assert.match(fn, /resetOpenRun\(\);[\s\S]*if \(!openRunScheduledToday\(\)\) return false;[\s\S]*return beginOpenRunStandby\(false\);/, '기존 흐름 유지');
});

/* ================= B. 실행 검증 ================= */
test('B1. 1일차 — 새 게임은 물론 확장·고평판 세이브여도 오픈런 미발생', () => {
  const fresh = makeEnv({ day: 1 });
  assert.equal(fresh.api.openRunScheduledToday(), false, '새 게임 1일차 차단');
  const boosted = makeEnv({ day: 1, rep: 9, rating: 5, prestige: 4, f1Stage: 2 });
  assert.equal(boosted.api.openRunScheduledToday(), false, '1일차는 조건 충족이어도 차단');
  const fullyOpen = makeEnv({ day: 1, f1Stage: 4, zones: { fashion: true, floor2: true }, parkingCap: 12, transport: { elevator: true } });
  assert.equal(fullyOpen.api.openRunScheduledToday(), false, '1일차 확장 완료 세이브도 차단');
  const zero = makeEnv({ day: 0 });
  assert.equal(zero.api.openRunScheduledToday(), false, 'day 0(타이틀) 차단');
});

test('B2. 첫 확장 전(새 게임 기본 상태) — 2~6일차 모두 차단(평판·명성·고급도 조건을 채워도)', () => {
  for (const day of [2, 3, 4, 5, 6]) {
    const e1 = makeEnv({ day });
    assert.equal(e1.api.openRunScheduledToday(), false, `day ${day} 기본 차단`);
    const e2 = makeEnv({ day, rep: 9, rating: 5, prestige: 4 });
    assert.equal(e2.api.openRunScheduledToday(), false, `day ${day} 고조건이어도 차단`);
    assert.equal(e2.api.hasFirstExpansion(), false, '첫 확장 전 판정');
  }
});

test('B3. 확장 하나라도 완료 — 홀수 날(3일차) 오픈런 정상 발생', () => {
  const variants = [
    ['1F 2단계', { f1Stage: 2 }],
    ['1F 4단계', { f1Stage: 4 }],
    ['명품관(fashion)', { zones: { fashion: true } }],
    ['B1 식품관', { zones: { b1: true, food: true }, floors: { B1: true } }],
    ['2F 패션관', { zones: { floor2: true, fashion: true }, floors: { '2F': true } }],
    ['B2 층', { floors: { B2: true } }],
    ['주차장 8면', { parkingCap: 8 }],
    ['주차장 12면', { parkingCap: 12 }],
    ['에스컬레이터', { transport: { escalator: true } }],
    ['엘리베이터', { transport: { elevator: true } }],
  ];
  for (const [label, o] of variants) {
    const e = makeEnv({ day: 3, ...o });
    assert.equal(e.api.hasFirstExpansion(), true, `${label}: 확장 인정`);
    assert.equal(e.api.openRunScheduledToday(), true, `${label}: 3일차 오픈런 허용`);
  }
  const e4 = makeEnv({ day: 4, f1Stage: 2 });
  assert.equal(e4.api.openRunScheduledToday(), false, '확장 후 4일차(짝수·조건 미달)는 기존처럼 미발생');
});

test('B4. 확장 후 Day 2+ — 기존 발생 조건(고급도 ★2+ · 평판 5+ · 명성 4.3+) 그대로 동작', () => {
  assert.equal(makeEnv({ day: 2, f1Stage: 2 }).api.openRunScheduledToday(), false, 'day 2 기본 조건 미달');
  assert.equal(makeEnv({ day: 2, f1Stage: 2, prestige: 2 }).api.openRunScheduledToday(), true, 'day 2 고급도 ★2+');
  assert.equal(makeEnv({ day: 2, f1Stage: 2, rep: 5 }).api.openRunScheduledToday(), true, 'day 2 평판 5+');
  assert.equal(makeEnv({ day: 2, f1Stage: 2, rating: 4.3 }).api.openRunScheduledToday(), true, 'day 2 명성 4.3+');
  assert.equal(makeEnv({ day: 5, f1Stage: 2 }).api.openRunScheduledToday(), true, 'day 5 홀수 날');
  assert.equal(makeEnv({ day: 4, f1Stage: 2, rating: 4.29, rep: 4, prestige: 1 }).api.openRunScheduledToday(), false, 'day 4 조건 미달');
});

test('B5. MASTER 모드 항상 허용 · R키(forced) 예외 유지', () => {
  const m = makeEnv({ day: 1, master: true });
  assert.equal(m.api.openRunScheduledToday(), true, 'master 1일차 허용');
  assert.equal(makeEnv({ day: 4, master: true }).api.openRunScheduledToday(), true, 'master 짝수 날 허용');
  const forcedDay1 = makeEnv({ day: 1, openRun: { state: 'standby', day: 1, forced: true } });
  assert.equal(forcedDay1.api.openRunScheduledToday(), true, 'R키 소환(day 일치) 예외');
  const forcedMismatch = makeEnv({ day: 3, openRun: { state: 'standby', day: 1, forced: true } });
  assert.equal(forcedMismatch.api.openRunScheduledToday(), false, '이전 날 forced 잔존은 무시(첫 확장 전 day 3 차단)');
});

test('B6. prepareOpenRunForDay() — 차단 날은 reset 만 하고 대기줄·예고 배너(beginOpenRunStandby) 미호출', () => {
  const d1 = makeEnv({ day: 1 });
  assert.equal(d1.api.prepareOpenRunForDay(), false, '1일차 미준비');
  assert.equal(d1.calls.reset, 1, '1일차 reset 1회');
  assert.equal(d1.calls.begin.length, 0, '1일차 beginOpenRunStandby 0회(대기 손님·배너 없음)');

  const noExp = makeEnv({ day: 3 });
  assert.equal(noExp.api.prepareOpenRunForDay(), false, '첫 확장 전 day 3 미준비');
  assert.equal(noExp.calls.reset, 1);
  assert.equal(noExp.calls.begin.length, 0, '첫 확장 전 beginOpenRunStandby 0회');

  const ok = makeEnv({ day: 3, f1Stage: 2 });
  assert.equal(ok.api.prepareOpenRunForDay(), true, '확장 후 day 3 준비');
  assert.equal(ok.calls.reset, 1);
  assert.deepEqual(ok.calls.begin, [false], '확장 후 beginOpenRunStandby(false) 1회');

  const master = makeEnv({ day: 1, master: true });
  assert.equal(master.api.prepareOpenRunForDay(), true, 'master 1일차 준비');
  assert.deepEqual(master.calls.begin, [false]);
});

test('B7. 구세이브 호환 — legacy starter/fashion 은 확장 권리 보존으로 인정 · 신규 세이브는 차단', () => {
  const legacyFashion = makeEnv({ day: 3, f1Stage: 1, f1Legacy: 'fashion' });
  assert.equal(legacyFashion.api.hasFirstExpansion(), true, 'legacy fashion(4단계 무상 인정) → 확장');
  assert.equal(legacyFashion.api.openRunScheduledToday(), true, 'legacy fashion day 3 허용');
  const legacyStarter = makeEnv({ day: 3, f1Stage: 1, f1Legacy: 'starter' });
  assert.equal(legacyStarter.api.hasFirstExpansion(), true, 'legacy starter(2단계 권리 보존) → 확장');
  assert.equal(legacyStarter.api.openRunScheduledToday(), true, 'legacy starter day 3 허용');
  const fresh = makeEnv({ day: 3, f1Stage: 1, f1Legacy: null });
  assert.equal(fresh.api.hasFirstExpansion(), false, '신규 세이브(f1Stage 1 · legacy null) → 첫 확장 전');
  assert.equal(fresh.api.openRunScheduledToday(), false, '신규 세이브 day 3 차단');
});
