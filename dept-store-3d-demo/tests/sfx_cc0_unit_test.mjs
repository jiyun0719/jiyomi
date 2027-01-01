/* CC0 효과음 베스트 7종 단위 검증 — feat/cc0-sfx-best7-20270102
   + feat/sfx-leather-footsteps-20270102: 발소리를 은은한 가죽 구두 4종(footstep_leather_1~4)으로 교체
   실행: node --test dept-store-3d-demo/tests/sfx_cc0_unit_test.mjs
   A. 에셋 — assets/sfx OGG 10개 · OggS 매직 · 총 용량(~150KB 이내) · LICENSE-SFX.txt CC0 출처
   B. 매니페스트 — 7종/10파일 매핑 · 개별 gain 범위 · 실측 피크 기반 출력 피크(무클리핑·밸런스)
   C. 연결 — game.js 이벤트(발소리·스캔·결제·엘리베이터·상자·클릭·영업 오픈 벨) + audio.js 프리로드/폴백
   D. 무에러 — 무컨텍스트(Node) · fetch 실패/디코드 실패 → 합성음 폴백 · 샘플 재생 gain · 음소거 토글 연동 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { GameAudio, SFX_MANIFEST, SFX_BASE_URL } from '../js/audio.js';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const sfxDir = path.join(root, 'assets', 'sfx');
const audioSrc = fs.readFileSync(path.join(root, 'js', 'audio.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');

const EXPECTED = [
  'footstep_leather_1.ogg', 'footstep_leather_2.ogg', 'footstep_leather_3.ogg', 'footstep_leather_4.ogg',
  'scanner_beep.ogg', 'cash_register_fake.ogg', 'elevator_ding.ogg',
  'impact_02.ogg', 'click_001.ogg', 'point_bell.ogg',
];
/* 원본 파일 ffmpeg volumedetect 실측 피크(dBFS) — assets/sfx 복사본과 동일(무수정, point_bell만 OGG 인코딩) */
const PEAK_DBFS = {
  'footstep_leather_1.ogg': -26.3, 'footstep_leather_2.ogg': -26.0, 'footstep_leather_3.ogg': -26.6, 'footstep_leather_4.ogg': -26.3,
  'scanner_beep.ogg': -18.8, 'cash_register_fake.ogg': -4.2, 'elevator_ding.ogg': -4.3,
  'impact_02.ogg': 0.0, 'click_001.ogg': -1.4, 'point_bell.ogg': -21.7,
};
const GAIN_RANGE = { step: [2.5, 3.5], beep: [2.5, 4.5], cash: [0.5, 1.0], elevator: [0.3, 0.6], thud: [0.55, 0.85], click: [0.2, 0.5], bell: [3.5, 5.5] };
/* 출력 피크(마스터 0.75 적용 후) 허용 범위(dBFS) — 발소리는 은은하게 −18~−20, 나머지는 −15~−4.5 */
const OUT_DB_RANGE = { step: [-20.0, -18.0], default: [-15, -4.5] };
const MASTER = 0.75;
const db = (v) => 20 * Math.log10(v);
const lin = (d) => Math.pow(10, d / 20);

function topFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} 없음`);
  const next = src.indexOf('\nfunction ', start + 10);
  return src.slice(start, next > 0 ? next : undefined);
}

/* ================= A. 에셋 · 라이선스 ================= */
test('A1. assets/sfx — CC0 OGG 10개 정확히 존재 · OggS 매직 · 총 용량 150KB 이내', () => {
  assert.ok(fs.existsSync(sfxDir), 'assets/sfx 폴더 없음');
  const files = fs.readdirSync(sfxDir).filter((f) => f.endsWith('.ogg')).sort();
  assert.deepEqual(files, [...EXPECTED].sort(), 'OGG 10개 구성 일치');
  let total = 0;
  for (const f of EXPECTED) {
    const p = path.join(sfxDir, f);
    const buf = fs.readFileSync(p);
    assert.ok(buf.length > 1000, `${f} 비정상 크기 ${buf.length}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'OggS', `${f} OggS 매직`);
    total += buf.length;
  }
  assert.ok(total <= 150 * 1024, `총 용량 ${total} bytes > 153,600 (150KB)`);
  assert.ok(total >= 90 * 1024, `총 용량 ${total} bytes — 10개 파일치고 너무 작음`);
});

test('A2. LICENSE-SFX.txt — CC0 1.0 원문 링크 · 10개 파일 출처 · 제작자 6인 표기', () => {
  const p = path.join(sfxDir, 'LICENSE-SFX.txt');
  assert.ok(fs.existsSync(p), 'LICENSE-SFX.txt 없음');
  const txt = fs.readFileSync(p, 'utf8');
  assert.match(txt, /CC0 1\.0 Universal/);
  assert.match(txt, /creativecommons\.org\/publicdomain\/zero\/1\.0\/legalcode/);
  for (const f of EXPECTED) assert.ok(txt.includes(f), `${f} 출처 누락`);
  for (const creator of ['HaelDB', 'kalisemorrison', 'CapsLok', 'fvcalderan', 'StarNinjas', 'Kenney']) {
    assert.ok(txt.includes(creator), `${creator} 제작자 표기 누락`);
  }
  assert.equal(txt.includes('GboxMikeFozzy'), false, '삭제된 지하철 발소리 출처(GboxMikeFozzy) 잔존');
  for (const src of [
    'opengameart.org/content/footsteps-leather-cloth-armor',
    'freesound.org/people/kalisemorrison/sounds/202530',
    'freesound.org/people/CapsLok/sounds/184438',
    'opengameart.org/content/elevator-ding',
    'opengameart.org/content/10-impactshield-blocks',
    'opengameart.org/content/interface-sounds',
    'opengameart.org/content/point-bell',
  ]) assert.ok(txt.includes(src), `원본 URL 누락: ${src}`);
});

/* ================= B. 매니페스트 · gain 밸런스 ================= */
test('B1. SFX_MANIFEST — 7종/10파일 1:1 매핑 · 발소리 랜덤 4종 · 나머지 단일 파일', () => {
  assert.deepEqual(Object.keys(SFX_MANIFEST).sort(), ['beep', 'bell', 'cash', 'click', 'elevator', 'step', 'thud']);
  assert.deepEqual(SFX_MANIFEST.step.files.map((f) => f.file), ['footstep_leather_1.ogg', 'footstep_leather_2.ogg', 'footstep_leather_3.ogg', 'footstep_leather_4.ogg']);
  const seen = [];
  for (const [key, def] of Object.entries(SFX_MANIFEST)) {
    assert.ok(Array.isArray(def.files) && def.files.length >= 1, `${key} files 누락`);
    for (const e of def.files) {
      assert.ok(fs.existsSync(path.join(sfxDir, e.file)), `${key}: ${e.file} 없음`);
      seen.push(e.file);
    }
  }
  assert.deepEqual(seen.sort(), [...EXPECTED].sort(), '10개 파일 정확히 1:1 매핑');
  for (const k of ['beep', 'cash', 'elevator', 'thud', 'click', 'bell']) assert.equal(SFX_MANIFEST[k].files.length, 1, `${k} 단일 파일`);
  assert.match(SFX_BASE_URL, /\/assets\/sfx\/$/);
});

test('B2. 개별 gain 범위 · 실측 피크 기준 출력 피크(마스터 0.75) 무클리핑 · 발소리 4종 피크 균일(−19 dBFS 은은)', () => {
  for (const [key, def] of Object.entries(SFX_MANIFEST)) {
    for (const e of def.files) {
      const [lo, hi] = GAIN_RANGE[key];
      assert.ok(typeof e.gain === 'number' && Number.isFinite(e.gain) && e.gain >= lo && e.gain <= hi,
        `${key}/${e.file} gain ${e.gain} ∉ [${lo}, ${hi}]`);
      const outPeak = lin(PEAK_DBFS[e.file]) * e.gain * MASTER;
      const outDb = db(outPeak);
      assert.ok(outPeak < 0.7, `${e.file} 출력 피크 ${outDb.toFixed(1)} dBFS — 클리핑 위험`);
      const [oLo, oHi] = OUT_DB_RANGE[key] || OUT_DB_RANGE.default;
      assert.ok(outDb >= oLo && outDb <= oHi, `${e.file} 출력 피크 ${outDb.toFixed(1)} dBFS ∉ [${oLo}, ${oHi}] dBFS`);
    }
  }
  const stepDb = SFX_MANIFEST.step.files.map((e) => db(lin(PEAK_DBFS[e.file]) * e.gain * MASTER));
  assert.ok(Math.max(...stepDb) - Math.min(...stepDb) <= 0.3, `발소리 4종 피크 편차 ${(Math.max(...stepDb) - Math.min(...stepDb)).toFixed(2)} dB > 0.3`);
  // impact_02: 원본 피크 0.0 dBFS → gain 0.70(−3.1 dB) 조절
  const impactGain = SFX_MANIFEST.thud.files[0].gain;
  assert.ok(Math.abs(db(impactGain) + 3.1) < 0.2, `impact gain ${db(impactGain).toFixed(2)} dB ≠ −3.1 dB`);
  // 발소리: 원본 −26 dBFS대 → 은은한 최종 −19 dBFS 목표(+9.3~+10.3 dB 부스트)
  for (const e of SFX_MANIFEST.step.files) {
    const gDb = db(e.gain);
    assert.ok(gDb >= 9.3 && gDb <= 10.3, `발소리 gain ${gDb.toFixed(1)} dB ∉ [9.3, 10.3]`);
    const outDb = db(lin(PEAK_DBFS[e.file]) * e.gain * MASTER);
    assert.ok(Math.abs(outDb + 19.0) <= 0.2, `발소리 ${e.file} 최종 피크 ${outDb.toFixed(2)} dBFS ≠ −19.0±0.2`);
  }
});

/* ================= C. 게임 연결 · 프리로드/폴백 구조 ================= */
test('C1. game.js — 7종 이벤트 연결 (발소리·스캔·결제·엘리베이터·상자 집기/내려놓기·UI 클릭·영업 오픈 벨)', () => {
  const gotoFloor = topFn(gameSrc, 'gotoFloor');
  assert.match(gotoFloor, /audio\.elevator\(\);/, '엘리베이터 도착 → audio.elevator()');
  assert.equal(/audio\.door\(\)/.test(gotoFloor), false, 'gotoFloor 에 옛 audio.door() 잔존');
  const openStore = topFn(gameSrc, 'openStore');
  assert.match(openStore, /audio\.bell\(\);/, '영업 오픈 → audio.bell()');
  assert.equal(/audio\.door\(\)/.test(openStore), false, 'openStore 에 옛 audio.door() 잔존');
  assert.match(topFn(gameSrc, 'scanItem'), /audio\.beep\(\);/, '바코드 스캔 → audio.beep()');
  assert.match(topFn(gameSrc, 'pickupBox'), /audio\.pick\(\);/, '상자 집기 → audio.pick()');
  assert.match(topFn(gameSrc, 'dropHeld'), /audio\.thud\(\);/, '상자 내려놓기 → audio.thud()');
  assert.match(gameSrc, /audio\.cash\(\);/, '계산대 결제 → audio.cash()');
  assert.match(gameSrc, /audio\.step\(\);/, '플레이어 발걸음 → audio.step()');
  assert.match(gameSrc, /audio\.click \? audio\.click\(\) : audio\.pop\(\)/, 'UI 버튼 클릭 → audio.click()');
  assert.match(gameSrc, /const audio = new GameAudio\(\);/, 'GameAudio 인스턴스 유지');
});

test('C2. audio.js — init 에서 버퍼 프리로드 · 샘플 우선 재생 · 미로드 시 기존 합성음 폴백', () => {
  assert.match(audioSrc, /this\.startAmbience\(\);\s*\n\s*this\.preloadSfx\(\);/, 'init → preloadSfx 호출');
  assert.match(audioSrc, /async _loadSample\(/, '_loadSample 비동기 로더');
  assert.match(audioSrc, /try \{[\s\S]*?await fetch\(new URL\(entry\.file, SFX_BASE_URL\)\.href\)[\s\S]*?\} catch \(e\) \{[\s\S]*?this\.sfxLoadState\.failed\+\+/, 'fetch 실패 catch → 합성음 폴백');
  assert.match(audioSrc, /decodeAudioData\(data, ok, no\)/, 'decodeAudioData 콜백+프로미스 양립');
  assert.match(audioSrc, /_playSample\(key\) \{[\s\S]*?if \(!this\._ok\(\)\) return false;[\s\S]*?try \{[\s\S]*?g\.gain\.setValueAtTime\(pick\.gain, t\);[\s\S]*?src\.start\(t\);[\s\S]*?\} catch \(e\) \{\s*return false;/, '_playSample 이득 적용·예외 시 false');
  // 각 공개 메서드의 샘플 우선 + 합성 폴백 패턴
  for (const [method, sampleKey] of [['step', 'step'], ['thud', 'thud'], ['pick', 'thud'], ['beep', 'beep'], ['cash', 'cash'], ['click', 'click'], ['elevator', 'elevator'], ['bell', 'bell']]) {
    const re = new RegExp(`\\n  ${method}\\(\\) \\{\\s*\\n\\s*if \\(this\\._playSample\\('${sampleKey}'\\)\\) return;`);
    assert.match(audioSrc, re, `${method}() → _playSample('${sampleKey}') 우선 + 폴백`);
  }
  // 폴백 합성음이 실제로 남아 있는지(메서드 본문에 기존 _tone/_noise/door 호출)
  for (const method of ['step', 'thud', 'pick', 'beep', 'cash', 'click']) {
    const body = audioSrc.slice(audioSrc.indexOf(`\n  ${method}() {`));
    const block = body.slice(0, body.indexOf('\n  }') + 4);
    assert.match(block, /this\._(tone|noise)\(/, `${method} 합성 폴백 유지`);
  }
  for (const method of ['elevator', 'bell']) {
    const body = audioSrc.slice(audioSrc.indexOf(`\n  ${method}() {`));
    const block = body.slice(0, body.indexOf('\n  }') + 4);
    assert.match(block, /this\.door\(\);/, `${method} door 합성 폴백 유지`);
  }
});

/* ================= D. 런타임 무에러·폴백·음소거 ================= */
function makeMockAC() {
  const log = { sources: [], oscs: [], gains: [], resumes: 0 };
  class Param {
    constructor(v) { this.value = v; this.target = undefined; this.at = undefined; }
    setTargetAtTime(v, t) { this.target = v; this.at = t; }
    setValueAtTime(v, t) { this.value = v; this.at = t; }
    exponentialRampToValueAtTime(v, t) { this.ramp = v; this.rampAt = t; }
  }
  class Node {
    constructor(kind) { this.kind = kind; this.connections = []; }
    connect(n) { this.connections.push(n); return n; }
    disconnect() { this.disconnected = true; }
  }
  class MockAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 1; this.sampleRate = 48000; this.destination = { name: 'destination' }; }
    resume() { log.resumes++; return Promise.resolve(); }
    createGain() { const n = new Node('gain'); n.gain = new Param(1); log.gains.push(n); return n; }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { channels, length, sampleRate, numberOfChannels: channels, getChannelData: (i) => data[i] };
    }
    createBufferSource() {
      const n = new Node('source'); n.buffer = null; n.loop = false;
      n.start = (t) => { n.startedAt = t; }; n.stop = () => {};
      log.sources.push(n); return n;
    }
    createBiquadFilter() { const n = new Node('filter'); n.frequency = { value: 0 }; n.Q = { value: 0 }; return n; }
    createOscillator() {
      const n = new Node('osc');
      n.type = 'sine'; n.frequency = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
      n.start = () => {}; n.stop = () => {};
      log.oscs.push(n); return n;
    }
    decodeAudioData(data) { return Promise.resolve({ decoded: true, bytes: data.byteLength }); }
  }
  return { AC: MockAudioContext, log };
}

async function withEnv({ windowVal, fetchVal }, fn) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevFetch = globalThis.fetch;
  if (windowVal === undefined) delete globalThis.window; else globalThis.window = windowVal;
  if (fetchVal === undefined) delete globalThis.fetch; else globalThis.fetch = fetchVal;
  try { return await fn(); } finally {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow); else delete globalThis.window;
    if (prevFetch === undefined) delete globalThis.fetch; else globalThis.fetch = prevFetch;
  }
}

test('D1. 무컨텍스트(Node) — init·unlock·전체 효과음 메서드 무에러', async () => {
  await withEnv({ windowVal: undefined, fetchVal: undefined }, async () => {
    const a = new GameAudio();
    assert.doesNotThrow(() => { a.init(); a.unlock(); });
    assert.equal(a.ctx, null);
    for (const m of ['step', 'thud', 'pick', 'beep', 'cash', 'click', 'elevator', 'bell', 'door', 'fill', 'register', 'card', 'error', 'pop', 'coin', 'delivery', 'place', 'confirm', 'checkout', 'setEnabled', 'setVolume']) {
      assert.equal(typeof a[m], 'function', `${m} 메서드 없음`);
    }
    assert.doesNotThrow(() => {
      a.step(); a.thud(); a.pick(); a.beep(); a.cash(); a.click(); a.elevator(); a.bell();
      a.door(); a.fill(); a.register(); a.card(); a.error(); a.pop(); a.coin(); a.delivery(); a.place(); a.confirm(); a.checkout(2);
      a.setEnabled(false); a.setEnabled(true); a.setVolume(0.5);
    });
    const st = await a.preloadSfx();
    assert.equal(st.loaded, 0);
    assert.equal(a._playSample('step'), false);
  });
});

test('D2. 프리로드 404(fetch ok:false) → 무에러 · 합성음 폴백 실행', async () => {
  const { AC, log } = makeMockAC();
  await withEnv({ windowVal: { AudioContext: AC }, fetchVal: async () => ({ ok: false, status: 404 }) }, async () => {
    const a = new GameAudio();
    assert.doesNotThrow(() => a.init());
    const st = await a.preloadSfx();
    assert.equal(st.requested, 10);
    assert.equal(st.loaded, 0);
    assert.equal(st.failed, 10);
    assert.equal(a.samples.step.length, 4);
    assert.ok(a.samples.step.every((s) => s === null));
    const osc0 = log.oscs.length;
    assert.doesNotThrow(() => { a.step(); a.thud(); a.pick(); a.beep(); a.cash(); a.click(); a.elevator(); a.bell(); });
    assert.equal(log.sources.filter((s) => s.buffer && s.buffer.decoded).length, 0, '미로드 샘플 재생 0');
    assert.ok(log.oscs.length > osc0, '합성음 폴백(_tone) 실행됨');
    assert.ok(log.sources.length > 0, '합성음 폴백(_noise/door) 실행됨');
  });
});

test('D3. fetch 네트워크 예외 · decodeAudioData 거부 → 무에러 · 전부 실패 처리', async () => {
  const { AC } = makeMockAC();
  await withEnv({ windowVal: { AudioContext: AC }, fetchVal: async () => { throw new Error('offline'); } }, async () => {
    const a = new GameAudio();
    a.init();
    const st = await a.preloadSfx();
    assert.equal(st.loaded, 0);
    assert.equal(st.failed, 10);
    assert.equal(a._playSample('beep'), false);
  });
  class BadDecode extends makeMockAC().AC {}
  BadDecode.prototype.decodeAudioData = function () { return Promise.reject(new Error('decode fail')); };
  await withEnv({ windowVal: { AudioContext: BadDecode }, fetchVal: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }) }, async () => {
    const a = new GameAudio();
    a.init();
    const st = await a.preloadSfx();
    assert.equal(st.loaded, 0);
    assert.equal(st.failed, 10);
    assert.equal(a._playSample('cash'), false);
    assert.doesNotThrow(() => a.cash());
  });
});

test('D4. 프리로드 성공 → 샘플 재생 · 개별 gain · 발소리 4종 랜덤 · 음소거 토글 연동', async () => {
  const { AC, log } = makeMockAC();
  const fetched = [];
  await withEnv({ windowVal: { AudioContext: AC }, fetchVal: async (u) => { fetched.push(u); return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) }; } }, async () => {
    const a = new GameAudio();
    a.init();
    const st = await a.preloadSfx();
    assert.equal(st.requested, 10);
    assert.equal(st.loaded, 10);
    assert.equal(st.failed, 0);
    assert.equal(a.preloadSfx(), a._sfxPromise, '프리로드 1회만');
    assert.equal(fetched.length, 10);
    for (const u of fetched) assert.ok(u.startsWith(SFX_BASE_URL), `URL 기준 경로 이탈: ${u}`);
    for (const f of EXPECTED) assert.ok(fetched.some((u) => u.endsWith('/' + f)), `fetch 누락: ${f}`);
    for (let i = 0; i < 4; i++) assert.ok(a.samples.step[i], `footstep 슬롯 ${i} 로드`);
    const osc0 = log.oscs.length;

    const last = () => log.sources[log.sources.length - 1];
    const played = (fn, gain) => {
      const n0 = log.sources.length;
      fn();
      assert.equal(log.sources.length, n0 + 1, '샘플 소스 1개 재생');
      const s = last();
      assert.ok(s.buffer && s.buffer.decoded, '디코드된 샘플 버퍼 사용');
      assert.equal(s.startedAt, 1, 'currentTime 즉시 시작');
      const g = s.connections[0];
      assert.equal(g.kind, 'gain');
      assert.equal(g.gain.value, gain, `gain ${gain}`);
      assert.equal(g.connections[0], a.master, 'master 경유(음소거 토글 대상)');
      assert.equal(s.connections.length, 1);
    };
    played(() => a.beep(), 3.5);
    played(() => a.cash(), 0.75);
    played(() => a.elevator(), 0.45);
    played(() => a.thud(), 0.70);
    played(() => a.pick(), 0.70);
    played(() => a.click(), 0.35);
    played(() => a.bell(), 4.5);
    assert.equal(log.oscs.length, osc0, '샘플 재생 시 합성음 0');
    assert.equal(a.samples.step.length, 4, '발소리 4종 슬롯');

    // 발소리: Math.random 스텁으로 4종 모두 선택 확인 + 슬롯별 gain(3.09/2.99/3.20/3.09)
    const origRandom = Math.random;
    try {
      const seq = [0.0, 0.25, 0.5, 0.99];
      let si = 0;
      Math.random = () => seq[si++ % seq.length];
      const picks = [];
      for (let i = 0; i < 4; i++) {
        const n0 = log.sources.length;
        a.step();
        assert.equal(log.sources.length, n0 + 1);
        const s = last();
        picks.push({ buf: s.buffer, gain: s.connections[0].gain.value });
      }
      assert.equal(new Set(picks.map((p) => p.buf)).size, 4, '발소리 4종 모두 랜덤 선택');
      assert.deepEqual(picks.map((p) => p.gain), [3.09, 2.99, 3.20, 3.09], '발소리 슬롯별 gain');
    } finally { Math.random = origRandom; }
    assert.equal(log.oscs.length, osc0, '발소리 샘플 경로에서 합성음 0');

    // 음소거 OFF → master 0 · 소스/합성음 0 · _playSample false
    a.setEnabled(false);
    assert.equal(a.enabled, false);
    assert.equal(a.master.gain.target, 0);
    const srcN = log.sources.length, oscN = log.oscs.length;
    assert.doesNotThrow(() => { a.step(); a.beep(); a.cash(); a.click(); a.thud(); a.pick(); a.elevator(); a.bell(); a.checkout(3); a.pop(); });
    assert.equal(log.sources.length, srcN, '음소거 중 버퍼 소스 0');
    assert.equal(log.oscs.length, oscN, '음소거 중 합성음 0');
    assert.equal(a._playSample('click'), false, '음소거 중 _playSample false');

    // 음소거 ON → master 0.75 복귀 · 다시 재생
    a.setEnabled(true);
    assert.equal(a.enabled, true);
    assert.equal(a.master.gain.target, 0.75);
    const n1 = log.sources.length;
    a.click();
    assert.equal(log.sources.length, n1 + 1, '음소거 해제 후 재생');
    assert.equal(log.oscs.length, oscN, '합성음 아님(샘플)');
  });
});

test('D5. 샘플 재생 중 예외 → 조용히 합성음 폴백 (무에러) · decodeAudioData 콜백형 호환', async () => {
  const { AC, log } = makeMockAC();
  await withEnv({ windowVal: { AudioContext: AC }, fetchVal: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }) }, async () => {
    const a = new GameAudio();
    a.init();
    await a.preloadSfx();
    const realCBS = a.ctx.createBufferSource.bind(a.ctx);
    let failOnce = true;
    a.ctx.createBufferSource = () => { if (failOnce) { failOnce = false; throw new Error('boom'); } return realCBS(); };
    const osc0 = log.oscs.length;
    assert.doesNotThrow(() => a.beep(), '재생 예외 시 합성음 폴백');
    assert.ok(log.oscs.length > osc0, '폴백 _tone 실행');
  });
  // 콜백형 decodeAudioData(Safari 구형) — 프로미스 없이 콜백만 호출해도 로드
  let { AC: AC2 } = makeMockAC();
  class CallbackDecode extends AC2 {}
  CallbackDecode.prototype.decodeAudioData = function (data, ok) { setTimeout(() => ok({ decoded: true, cb: true }), 0); };
  await withEnv({ windowVal: { AudioContext: CallbackDecode }, fetchVal: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }) }, async () => {
    const a = new GameAudio();
    a.init();
    const st = await a.preloadSfx();
    assert.equal(st.loaded, 10);
    assert.equal(st.failed, 0);
    assert.equal(a.samples.click[0].buffer.cb, true);
  });
});
