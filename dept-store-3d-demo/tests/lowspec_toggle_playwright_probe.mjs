/* MGD-QA-035 저사양 ON↔OFF 전환 무손실 실측 프로브 — fix/lowspec-context-loss-20270102
   설정 패널의 '저사양 모드' 스위치(#lowSpecToggle)·HUD 버튼(#btnLowSpec)·L 키로 저사양 ON↔OFF 를
   3왕복 + 버튼 1왕복 + 키 1왕복 전환하며 다음을 실측한다:
   - webglcontextlost / webglcontextrestored 횟수 (목표 0 / 0)
   - '그래픽 연결이 끊겼습니다' 오버레이(#ctxLost) 노출 프레임 (목표 0)
   - pageerror · console error (목표 0)
   - 전환 직후 렌더러 프로그램 수 변화(셰이더 재컴파일 0 확인) · 프레임 갭(ms)
   - 전환 후 상태(lowSpecInfo): on · env · envMap(full/zero) · shadowMap(512/256) · UI 라벨/체크
   실행(예):
     PW_NODE_MODULES=<node_modules> CHROME_PATH=<chrome-headless-shell> node tests/lowspec_toggle_playwright_probe.mjs
   선택 env: PROBE_W/PROBE_H 뷰포트(기본 640x400) · PROBE_Q=low|mid|high 화질 강제 · PROBE_OUT=결과 JSON 경로 · PROBE_ROOT=다른 빌드 폴더(비교용)
   (tests/*_test.mjs 가 아니므로 CI 단위 테스트에는 포함되지 않고, 필요할 때 수동 실행한다) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = process.env.PROBE_ROOT ? path.resolve(process.env.PROBE_ROOT) : path.resolve(here, '..');
const requireFrom = process.env.PW_NODE_MODULES
  ? path.join(process.env.PW_NODE_MODULES, 'noop.js')
  : path.join(here, 'noop.js');
const { chromium } = createRequire(requireFrom)('playwright-core');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.hdr': 'application/octet-stream', '.wasm': 'application/wasm',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};
const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(root, '.' + rel);
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (err) { res.writeHead(500); res.end(String(err)); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const watchdog = setTimeout(() => { console.error('LOWSPEC PROBE TIMEOUT (9m)'); process.exit(2); }, 9 * 60 * 1000);
watchdog.unref?.();

const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
async function launch() {
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({ channel: 'chrome' });
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(p)) attempts.push({ executablePath: p });
  }
  let lastErr;
  for (const opt of attempts) { try { return await chromium.launch({ headless: true, args, ...opt }); } catch (err) { lastErr = err; } }
  throw lastErr || new Error('no Chrome/Chromium executable found');
}

const t0 = Date.now();
const log = (m) => console.log(`[lowspec-probe] ${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
const R = { ok: false, lost: 0, restored: 0, overlayFrames: 0, pageErrors: [], consoleErrors: [], toggles: [], gaps: [] };
let browser;
try {
  browser = await launch();
  log('browser launched');
  const page = await browser.newPage({ viewport: { width: Number(process.env.PROBE_W || 640), height: Number(process.env.PROBE_H || 400) } });
  page.on('pageerror', (e) => R.pageErrors.push(String(e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') R.consoleErrors.push(m.text().slice(0, 400)); });
  page.on('crash', () => log('PAGE CRASH'));
  page.on('dialog', (d) => { log('DIALOG ' + d.type()); d.dismiss().catch(() => {}); });

  await page.goto(`${base}/index.html`, { waitUntil: 'load', timeout: 180000 });
  log('page loaded');
  await page.waitForFunction(() => window.__DEPT__ && typeof window.__DEPT__.state === 'function', null, { timeout: 180000 });
  log('__DEPT__ ready');
  await page.click('#quickStart', { timeout: 60000 });
  await page.waitForFunction(() => window.__DEPT__.state().phase === 'play', null, { timeout: 180000 });
  log('phase play');
  if (process.env.PROBE_Q) {
    await page.evaluate((q) => window.__DEPT__.setQuality(q), process.env.PROBE_Q);
    log('quality forced: ' + process.env.PROBE_Q);
  }
  await page.waitForTimeout(1500);
  // 페이지 안 모니터 — 컨텍스트 로스트/복구 · 오버레이 노출 프레임 · 900ms 초과 프레임 갭
  await page.evaluate(() => {
    window.__ls = { lost: 0, restored: 0, overlayFrames: 0, gaps: [], raf: 0 };
    const cv = document.getElementById('scene');
    cv.addEventListener('webglcontextlost', () => { window.__ls.lost++; });
    cv.addEventListener('webglcontextrestored', () => { window.__ls.restored++; });
    let last = performance.now();
    const mon = () => {
      const n = performance.now(); const g = n - last; last = n; window.__ls.raf++;
      if (g > 900) window.__ls.gaps.push({ t: Math.round(n), gap: Math.round(g) });
      const box = document.getElementById('ctxLost');
      if (box && !box.classList.contains('hidden')) window.__ls.overlayFrames++;
      requestAnimationFrame(mon);
    };
    requestAnimationFrame(mon);
  });
  const snap = () => page.evaluate(() => {
    const box = document.getElementById('ctxLost');
    return {
      lost: window.__ls.lost, restored: window.__ls.restored, overlayFrames: window.__ls.overlayFrames,
      overlayHidden: box ? box.classList.contains('hidden') : null,
      info: window.__DEPT__.lowSpecInfo(), programs: window.__DEPT__.perf().programs,
    };
  });
  // 전환 1회 실행 — UI 요소를 실제로 클릭/입력하고, 호출 직후 프로그램 수와 다음 프레임 간격을 잰다
  const doToggle = async (how) => {
    const r = await page.evaluate((kind) => new Promise((resolve) => {
      const prog = () => window.__DEPT__.perf().programs;
      const before = prog();
      const t0 = performance.now();
      if (kind === 'switch') document.getElementById('lowSpecToggle').click();
      else if (kind === 'button') document.getElementById('btnLowSpec').click();
      else window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', key: 'l', bubbles: true }));
      const callMs = Math.round(performance.now() - t0);
      requestAnimationFrame(() => {
        const t1 = performance.now();
        requestAnimationFrame(() => {
          const t2 = performance.now();
          resolve({ callMs, perfT0: Math.round(t0), frame1: Math.round(t1 - t0), frame2: Math.round(t2 - t1), progBefore: before, progAfter: prog() });
        });
      });
    }), how);
    await page.waitForTimeout(2200);
    const s = await snap();
    return { how, ...r, programsNow: s.programs, programDelta: r.progAfter - r.progBefore, lost: s.lost, restored: s.restored, overlayHidden: s.overlayHidden, info: s.info };
  };
  const stateOf = (i) => ({ on: i.on, env: i.env, envMap: i.envMap, shadowMap: i.shadowMap, shadow: i.shadow, pixelRatio: i.pixelRatio, post: i.post, npcCap: i.npcCap, walkerCap: i.walkerCap, btnLabel: i.btnLabel, btnOn: i.btnOn, toggleChecked: i.toggleChecked, saved: i.saved });

  const base0 = await snap();
  R.baseline = { quality: base0.info.quality, programs: base0.programs, info: stateOf(base0.info) };
  log('baseline ' + JSON.stringify(R.baseline));

  // 설정 패널 열기 (게임 중 ESC → 환경설정)
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const p = document.getElementById('settingsPanel'); return p && !p.classList.contains('hidden'); }, null, { timeout: 30000 });
  log('settings panel open');

  const checks = [];
  const push = (label, r, expectOn) => {
    R.toggles.push({ label, ...r, state: stateOf(r.info) });
    const i = r.info;
    const ok = expectOn
      ? (i.on === true && i.env === false && i.envMap === 'zero' && i.toggleChecked === true && i.btnOn === true && i.btnLabel === '저사양 ON' && i.shadowMap === 256)
      : (i.on === false && i.env === true && i.envMap === 'full' && i.toggleChecked === false && i.btnOn === false && i.btnLabel === '저사양' && i.shadowMap === 512);
    checks.push({ label, stateOk: ok });
    log(`${label} -> on=${i.on} env=${i.env}(${i.envMap}) shadowMap=${i.shadowMap} toggleChecked=${i.toggleChecked} btn="${i.btnLabel}" progDelta=${r.programDelta} frame1=${r.frame1}ms frame2=${r.frame2}ms lost=${r.lost} overlayHidden=${r.overlayHidden}`);
  };

  // ① 설정 스위치 3왕복 (ON → OFF → ON → OFF → ON → OFF)
  for (let c = 0; c < 3; c++) {
    push(`switch#${c + 1}-ON`, await doToggle('switch'), true);
    push(`switch#${c + 1}-OFF`, await doToggle('switch'), false);
  }
  // 설정 패널 닫고 HUD 버튼 1왕복
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('settingsPanel').classList.contains('hidden'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  push('hudButton-ON', await doToggle('button'), true);
  push('hudButton-OFF', await doToggle('button'), false);
  // L 키 1왕복
  push('keyL-ON', await doToggle('key'), true);
  push('keyL-OFF', await doToggle('key'), false);

  const fin = await snap();
  R.lost = fin.lost; R.restored = fin.restored; R.overlayFrames = fin.overlayFrames;
  R.final = stateOf(fin.info);
  R.gaps = await page.evaluate(() => window.__ls.gaps);
  R.maxGap = R.gaps.reduce((m, g) => Math.max(m, g.gap), 0);

  // ② 저장된 lowSpec=true 로 새로 부팅(재접속) — 부팅 직후부터 zeroEnv 로 시작하는지 확인
  await page.evaluate(() => {
    const key = 'grand-dept-settings-v1';
    let s = {}; try { s = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) {}
    s.lowSpec = true; localStorage.setItem(key, JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__DEPT__ && typeof window.__DEPT__.state === 'function', null, { timeout: 180000 });
  await page.evaluate(() => {
    window.__ls2 = { lost: 0, restored: 0 };
    const cv = document.getElementById('scene');
    cv.addEventListener('webglcontextlost', () => { window.__ls2.lost++; });
    cv.addEventListener('webglcontextrestored', () => { window.__ls2.restored++; });
  });
  await page.waitForTimeout(800);
  const bootLow = await page.evaluate(() => ({ info: window.__DEPT__.lowSpecInfo(), overlayHidden: document.getElementById('ctxLost') ? document.getElementById('ctxLost').classList.contains('hidden') : null }));
  R.reloadLowSpec = { on: bootLow.info.on, env: bootLow.info.env, envMap: bootLow.info.envMap, shadowMap: bootLow.info.shadowMap, toggleChecked: bootLow.info.toggleChecked, btnLabel: bootLow.info.btnLabel, overlayHidden: bootLow.overlayHidden };
  await page.evaluate(() => window.__DEPT__.lowSpec(false));
  await page.waitForTimeout(1200);
  const bootOff = await page.evaluate(() => ({ info: window.__DEPT__.lowSpecInfo(), lost: window.__ls2.lost, restored: window.__ls2.restored, overlayHidden: document.getElementById('ctxLost') ? document.getElementById('ctxLost').classList.contains('hidden') : null }));
  R.reloadLowSpec.off = { on: bootOff.info.on, env: bootOff.info.env, envMap: bootOff.info.envMap, shadowMap: bootOff.info.shadowMap, lost: bootOff.lost, restored: bootOff.restored, overlayHidden: bootOff.overlayHidden };
  log('reloadLowSpec ' + JSON.stringify(R.reloadLowSpec));

  R.decode = { toggleCount: R.toggles.length, allStatesOk: checks.every((c) => c.stateOk), statesFail: checks.filter((c) => !c.stateOk).map((c) => c.label), programDeltaTotal: R.toggles.reduce((n, t) => n + t.programDelta, 0), maxToggleFrame1: Math.max(...R.toggles.map((t) => t.frame1)), maxToggleFrame2: Math.max(...R.toggles.map((t) => t.frame2)) };
  const reloadOk = R.reloadLowSpec.on === true && R.reloadLowSpec.env === false && R.reloadLowSpec.envMap === 'zero' && R.reloadLowSpec.overlayHidden === true && R.reloadLowSpec.off.on === false && R.reloadLowSpec.off.envMap === 'full' && R.reloadLowSpec.off.lost === 0;
  R.ok = R.lost === 0 && R.restored === 0 && R.overlayFrames === 0 && R.pageErrors.length === 0 && R.decode.allStatesOk && R.final.on === false && R.final.env === true && reloadOk;
  log('TOTAL lost=' + R.lost + ' restored=' + R.restored + ' overlayFrames=' + R.overlayFrames + ' toggles=' + R.toggles.length + ' statesOk=' + R.decode.allStatesOk + ' progDeltaTotal=' + R.decode.programDeltaTotal + ' maxGap>900ms=' + R.maxGap + ' ok=' + R.ok);
  log('gaps>900ms ' + JSON.stringify(R.gaps));
  log('pageErrors ' + JSON.stringify(R.pageErrors) + ' consoleErrors ' + JSON.stringify(R.consoleErrors.slice(0, 5)));
  if (process.env.PROBE_OUT) fs.writeFileSync(process.env.PROBE_OUT, JSON.stringify(R, null, 2));
  console.log('RESULT_JSON ' + JSON.stringify({ ok: R.ok, lost: R.lost, restored: R.restored, overlayFrames: R.overlayFrames, pageErrors: R.pageErrors.length, consoleErrors: R.consoleErrors.length, ...R.decode, final: R.final, baseline: R.baseline }));
} catch (err) {
  console.error('PROBE ERROR ' + (err && err.stack || err));
  R.error = String(err);
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
process.exit(R.ok ? 0 : 1);
