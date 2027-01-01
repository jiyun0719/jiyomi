/* MGD-QA-035 저사양 ON→OFF 그래픽 끊김(WebGL 컨텍스트 로스트) 회귀 테스트 — 2027-01-02 (기준 origin/main 16e9db1)
   실행: node --test dept-store-3d-demo/tests/lowspec_context_loss_unit_test.mjs
   원인: 저사양 토글이 scene.environment 를 null ↔ PMREM 으로 바꾸면 three.js(r158) 가 setProgram 에서
         materialProperties.envMap !== envMap 을 감지해 모든 MeshStandardMaterial 의 프로그램 키(envMap 유무)를
         바꾸고 씬 전체를 한 프레임에 재컴파일한다 → 저사양/소프트웨어 GL 에서 수초~10초 멈춤 → webglcontextlost.
   수정: 같은 CubeUV 해상도의 검은 PMREM(zeroEnvMap)으로 바꿔 끼워 프로그램 키(envMap·envMapMode·envMapCubeUVHeight)를
         유지(캐시된 프로그램 재사용)하고, 환경광 기여만 0 으로 만든다.
   A. 소스 불변식 — lowSpec ON 이 scene.environment = null 로 가지 않는다 · buildZeroEnvMap 1회 프리빌드 · lowSpecInfo.env 의미 유지
   B. buildZeroEnvMap 하네스 — 캔버스 크기 = fullEnvMap.image.height 기반(2:1 equirect → 같은 cubeSize) · 검은색 · 해상도 불일치 폴백
   C. applyLowSpecVisuals 하네스 — ON→OFF→ON 3회 왕복: full↔zero 교대 · 프로그램 캐시 키 동일 · 그림자 256↔512 · PMREM 1회만 생성 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');

function extractFn(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `game.js function ${name} 추출 실패`);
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
  throw new Error('unclosed function ' + name);
}

/* ── three.js r158 PMREMGenerator 크기 규칙 재현 스텁 ──
   _setSize(equirect.image.width / 4): _cubeSize = 2^floor(log2(cubeSize)) · RT height = 4 × _cubeSize
   (game.js 주석의 'PMREM 렌더타깃 높이 = 4 × cubeSize' 와 같은 식) */
const CubeUV = 306, Equirect = 303, SRGB = 'srgb';
function pmremCubeSize(widthOrHeight) {
  const lodMax = Math.floor(Math.log2(widthOrHeight / 4));
  return Math.pow(2, lodMax);
}
function makeHarness(opts = {}) {
  const fullHeight = opts.fullHeight === undefined ? 1024 : opts.fullHeight;   // store.js envCanvas 1024×512 → cubeSize 256 → height 1024
  const fullTex = { mapping: CubeUV, image: { width: 3 * (fullHeight / 4), height: fullHeight } };
  const log = { pmremCalls: 0, disposedRT: 0, disposedTex: 0, canvases: [], fills: [] };
  const scene = { environment: opts.noFull ? null : fullTex };
  const shadow = { mapSize: { x: 512, y: 512, set(a, b) { this.x = a; this.y = b; } }, map: opts.shadowMap === null ? null : { dispose() { log.disposedShadowMap = (log.disposedShadowMap || 0) + 1; } }, };
  const W = { sun: { shadow }, hemi: { intensity: 0 }, indoorAmb: { intensity: 0 } };
  const renderer = { shadowMap: { enabled: !!opts.shadowEnabled, needsUpdate: false } };
  const weatherFX = { lowSpec: false };
  const G = opts.walkers ? { walkers: Array.from({ length: opts.walkers }, () => ({ dispose() {} })) } : { walkers: [] };
  const THREE = {
    EquirectangularReflectionMapping: Equirect, SRGBColorSpace: SRGB,
    CanvasTexture: class {
      constructor(img) { this.image = { width: img.width, height: img.height }; this.mapping = 0; this.disposed = false; }
      dispose() { this.disposed = true; log.disposedTex++; }
    },
    PMREMGenerator: class {
      constructor(r) { this.r = r; }
      fromEquirectangular(tex) {
        log.pmremCalls++;
        const width = tex.image.width;
        if (opts.badPMREM) return { texture: { mapping: CubeUV, image: { height: fullHeight * 2 } }, dispose() { log.disposedRT++; } };
        const cube = pmremCubeSize(width);
        return { texture: { mapping: CubeUV, image: { width: 3 * Math.max(cube, 112), height: 4 * cube } }, dispose() { log.disposedRT++; } };
      }
      dispose() { log.pmremDisposed = (log.pmremDisposed || 0) + 1; }
    },
  };
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const c = { width: 0, height: 0, getContext: (kind) => { assert.equal(kind, '2d'); return { set fillStyle(v) { this._fs = v; }, fillRect(x, y, w, h) { log.fills.push({ fill: this._fs, x, y, w, h }); } }; } };
      log.canvases.push(c);
      return c;
    },
  };
  const env = {
    THREE, document, scene, W, renderer, weatherFX, G,
    console, Math,
    SHADOW_FULL: 512, SHADOW_LOWSPEC: 256,
    LOWSPEC_HEMI_BOOST: 1.9, LOWSPEC_AMB_BOOST: 2.2,
    fullEnvMap: opts.noFull ? null : fullTex, fullEnvSaved: !opts.noFull, zeroEnvMap: null, zeroEnvTried: false,
    lowSpec: false,
    hourNow: () => 12,
    walkerCap: () => 4,
    syncLowSpecUI: () => {},
  };
  const src = `${extractFn(gameSrc, 'buildZeroEnvMap')}\n${extractFn(gameSrc, 'applyLowSpecVisuals')}\nreturn { buildZeroEnvMap, applyLowSpecVisuals };`;
  const run = new Function('env', `with (env) {\n${src}\n}`)(env);
  return { env, log, fullTex, shadow, run, scene, W, renderer, G };
}

/* =========================================================================
   A. 소스 불변식
   ========================================================================= */
test('A1. 저사양 ON 이 scene.environment 를 null 로 만들지 않는다 (환경맵 프로그램 키 유지)', () => {
  assert.equal(/lowSpec\s*\?\s*null\s*:\s*fullEnvMap/.test(gameSrc), false, 'lowSpec ? null : fullEnvMap 잔존 0');
  assert.match(gameSrc, /const wantEnv = lowSpec \? \(zeroEnvMap \|\| null\) : fullEnvMap;/);
  assert.match(gameSrc, /if \(!zeroEnvTried\) buildZeroEnvMap\(\);/, '부팅 시 1회 프리빌드');
  assert.match(gameSrc, /function buildZeroEnvMap\(\)/);
  assert.match(gameSrc, /if \(scene\.environment !== wantEnv\) scene\.environment = wantEnv;/);
});

test('A2. 검은 PMREM 은 fullEnvMap 과 같은 CubeUV 해상도(높이)를 강제하고, 다르면 폴백한다', () => {
  const fn = extractFn(gameSrc, 'buildZeroEnvMap');
  assert.match(fn, /const h = \(fullEnvMap && fullEnvMap\.image && fullEnvMap\.image\.height\) \|\| 0;/);
  assert.match(fn, /const cube = h \/ 4;/);
  assert.match(fn, /c\.width = cube \* 4; c\.height = cube \* 2;/);
  assert.match(fn, /rt\.texture\.image\.height !== h/, '해상도 불일치 가드');
  assert.match(fn, /ctx\.fillStyle = '#000'/, '반사 0 = 검은 환경맵');
  assert.match(fn, /tex\.mapping = THREE\.EquirectangularReflectionMapping;/);
  assert.match(fn, /pm\.dispose\(\); tex\.dispose\(\);/, 'PMREM 원본 텍스처 즉시 해제');
});

test('A3. lowSpecInfo().env 는 저사양 ON 일 때 false, OFF 일 때 true (기존 QA 의미 유지)', () => {
  assert.match(gameSrc, /env: !!scene\.environment && scene\.environment !== zeroEnvMap,/);
  assert.match(gameSrc, /envMap: \(zeroEnvMap && scene\.environment === zeroEnvMap\) \? 'zero' : \(scene\.environment \? 'full' : 'none'\)/);
});

test('A4. 그림자 리사이즈 가드 — map 이 있을 때만 dispose 하고 mapSize 256↔512 를 유지한다', () => {
  const fn = extractFn(gameSrc, 'applyLowSpecVisuals');
  assert.match(fn, /const size = lowSpec \? SHADOW_LOWSPEC : SHADOW_FULL;/);
  assert.match(fn, /if \(sm\.map\) \{ try \{ sm\.map\.dispose\(\); \} catch \(e\) \{\} sm\.map = null; \}/);
  assert.match(gameSrc, /const SHADOW_FULL = 512, SHADOW_LOWSPEC = 256;/);
});

/* =========================================================================
   B. buildZeroEnvMap 하네스
   ========================================================================= */
test('B1. 캔버스 1024×512 · #000 · PMREM(PMREM height 1024 = full height) · 이름 LowSpec.zeroEnv', () => {
  const H = makeHarness({ fullHeight: 1024 });
  const tex = H.run.buildZeroEnvMap();
  assert.ok(tex, 'zeroEnv 생성');
  assert.equal(H.log.canvases.length, 1);
  assert.equal(H.log.canvases[0].width, 1024, 'cubeSize 256 × 4');
  assert.equal(H.log.canvases[0].height, 512, 'cubeSize 256 × 2');
  assert.deepEqual(H.log.fills, [{ fill: '#000', x: 0, y: 0, w: 1024, h: 512 }]);
  assert.equal(H.log.pmremCalls, 1);
  assert.equal(H.log.pmremDisposed, 1);
  assert.equal(H.log.disposedTex, 1);
  assert.equal(tex.mapping, CubeUV);
  assert.equal(tex.image.height, H.fullTex.image.height, '프로그램 키 envMapCubeUVHeight 동일');
  assert.equal(tex.name, 'LowSpec.zeroEnv');
  assert.equal(H.env.zeroEnvMap, tex);
});

test('B2. PMREM 출력 높이가 다르면(프로그램 키가 달라짐) 쓰지 않고 null 폴백 + RT dispose', () => {
  const H = makeHarness({ fullHeight: 1024, badPMREM: true });
  const tex = H.run.buildZeroEnvMap();
  assert.equal(tex, null);
  assert.equal(H.env.zeroEnvMap, null);
  assert.equal(H.log.disposedRT, 1, '불일치 RT 즉시 해제');
});

test('B3. fullEnvMap 이 없으면(null) PMREM 을 만들지 않고 null', () => {
  const H = makeHarness({ noFull: true });
  assert.equal(H.run.buildZeroEnvMap(), null);
  assert.equal(H.log.pmremCalls, 0);
  assert.equal(H.log.canvases.length, 0);
});

test('B4. 한 번 만든 zeroEnvMap 은 재사용한다 (PMREM 재생성 0)', () => {
  const H = makeHarness({ fullHeight: 1024 });
  const a = H.run.buildZeroEnvMap();
  const b = H.run.buildZeroEnvMap();
  assert.equal(a, b);
  assert.equal(H.log.pmremCalls, 1, 'PMREM 1회만');
  assert.equal(H.log.canvases.length, 1);
});

/* =========================================================================
   C. applyLowSpecVisuals 하네스 — ON→OFF→ON 3왕복
   ========================================================================= */
test('C1. ON→OFF 3왕복: environment 가 full↔zero 만 교대(null 0회) · PMREM 1회 · 프로그램 키 튜플 불변', () => {
  const H = makeHarness({ fullHeight: 1024, shadowEnabled: true, walkers: 12 });
  // three.js WebGLPrograms.getParameters 가 env 관련으로 넣는 3값
  const envKey = (scene) => {
    const envMap = scene.environment;
    return JSON.stringify([!!envMap, envMap ? envMap.mapping : null, envMap && envMap.mapping === CubeUV ? envMap.image.height : null]);
  };
  const fullKey = envKey(H.scene);
  const seen = [];
  for (let cycle = 0; cycle < 3; cycle++) {
    H.env.lowSpec = true;
    H.run.applyLowSpecVisuals();
    assert.ok(H.scene.environment, `cycle${cycle} ON: environment non-null`);
    assert.equal(H.scene.environment, H.env.zeroEnvMap, `cycle${cycle} ON: zeroEnv`);
    seen.push(envKey(H.scene));
    assert.equal(H.shadow.mapSize.x, 256);
    assert.equal(H.G.walkers.length, 4, '행인 상한 4');
    H.env.lowSpec = false;
    H.run.applyLowSpecVisuals();
    assert.equal(H.scene.environment, H.fullTex, `cycle${cycle} OFF: fullEnv 복원`);
    seen.push(envKey(H.scene));
    assert.equal(H.shadow.mapSize.x, 512);
  }
  assert.equal(seen.every((k) => k === fullKey), true, `env 프로그램 키 6회 전환 모두 동일: ${JSON.stringify(seen)}`);
  assert.equal(H.log.pmremCalls, 1, 'PMREM 생성은 부팅 프리빌드 1회뿐 (전환 6회 재생성 0)');
  assert.equal(H.log.canvases.length, 1);
  assert.equal(H.log.disposedShadowMap, H.log.disposedShadowMap, 'sanity');
});

test('C2. 그림자 맵이 아직 없을 때(shadowMap null) 도 예외 없이 mapSize 만 맞춘다', () => {
  const H = makeHarness({ fullHeight: 1024, shadowEnabled: false, shadowMap: null });
  assert.doesNotThrow(() => { H.env.lowSpec = true; H.run.applyLowSpecVisuals(); });
  assert.equal(H.shadow.mapSize.x, 256);
  assert.equal(H.shadow.map, null);
  assert.equal(H.renderer.shadowMap.needsUpdate, false, '그림자 꺼짐이면 needsUpdate 안 함');
});

test('C3. zeroEnv 생성 실패(null) 시 기존 동작(scene.environment = null)으로 안전하게 폴백', () => {
  const H = makeHarness({ fullHeight: 1024, badPMREM: true });
  H.env.lowSpec = true;
  H.run.applyLowSpecVisuals();
  assert.equal(H.scene.environment, null, '폴백: 기존 null 전환');
  assert.equal(H.env.zeroEnvMap, null);
  H.env.lowSpec = false;
  H.run.applyLowSpecVisuals();
  assert.equal(H.scene.environment, H.fullTex, 'OFF 복원');
});

test('C4. 밝기 보정(hemi ×1.9 · indoorAmb ×2.2) 과 OFF 복원은 그대로', () => {
  const H = makeHarness({ fullHeight: 1024 });
  H.env.lowSpec = true; H.run.applyLowSpecVisuals();
  // 낮 12시 hemi 기본 0.2 × 1.9 = 0.38 · indoorAmb 0.19 × 2.2 = 0.418
  assert.ok(Math.abs(H.W.hemi.intensity - 0.38) < 1e-9);
  assert.ok(Math.abs(H.W.indoorAmb.intensity - 0.418) < 1e-9);
  H.env.lowSpec = false; H.run.applyLowSpecVisuals();
  assert.ok(Math.abs(H.W.hemi.intensity - 0.2) < 1e-9);
  assert.ok(Math.abs(H.W.indoorAmb.intensity - 0.19) < 1e-9);
  assert.equal(H.env.weatherFX.lowSpec, false);
});
