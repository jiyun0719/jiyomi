/* MGD CI — 헤드리스 Playwright 스모크 (선택·비차단)
   - dept-store-3d-demo 를 로컬 정적 서버로 띄우고 headless Chromium 으로
     index.html 부팅 → "바로 게임 시작"(#quickStart) → phase 'play' 진입까지 확인한다.
   - 브라우저 다운로드 없이 시스템 Chrome(channel: 'chrome')을 사용한다(CI: ubuntu-latest 내장 Chrome).
   - 로컬 실행: PW_NODE_MODULES=<node_modules 경로> CHROME_PATH=<chromium/headless-shell 경로> node tests/ci_playwright_smoke.mjs
   - 검증: window.__DEPT__ 준비 · 타이틀 phase 'title' · 시작 화면/캔버스 표시 · phase 'play' 전환 · HUD 표시 · pageerror 0 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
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
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': fs.statSync(file).size,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    res.writeHead(500); res.end(String(err));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

// 9분 안전장치(워크플로 job timeout 15분보다 짧게)
const watchdog = setTimeout(() => { console.error('SMOKE TIMEOUT (9m)'); process.exit(2); }, 9 * 60 * 1000);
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
  for (const opt of attempts) {
    try {
      return await chromium.launch({ headless: true, args, ...opt });
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('no Chrome/Chromium executable found');
}

const t0 = Date.now();
const result = { ok: false, bootOk: false, playOk: false, pageErrors: [], consoleErrors: [], requestFailed: [], detail: {} };
let browser;
try {
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => result.pageErrors.push(String(e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') result.consoleErrors.push(m.text().slice(0, 400)); });
  page.on('requestfailed', (r) => result.requestFailed.push(`${r.url().slice(0, 200)} ${r.failure()?.errorText || ''}`));

  await page.goto(`${base}/index.html`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__DEPT__ && typeof window.__DEPT__.state === 'function', null, { timeout: 180000 });
  const boot = await page.evaluate(() => {
    const st = window.__DEPT__.state();
    const s = document.getElementById('startScreen');
    const c = document.getElementById('scene');
    const r = s ? s.getBoundingClientRect() : null;
    return {
      ready: window.__DEPT__.ready === true,
      phase: st.phase,
      startVisible: !!(r && r.width > 0 && r.height > 0),
      canvas: c ? { w: c.width, h: c.height } : null,
    };
  });
  result.detail.boot = boot;
  result.bootOk = boot.ready && boot.phase === 'title' && boot.startVisible && !!boot.canvas && boot.canvas.w > 0 && boot.canvas.h > 0;

  await page.click('#quickStart', { timeout: 30000 });
  await page.waitForFunction(() => window.__DEPT__.state().phase === 'play', null, { timeout: 180000 });
  const play = await page.evaluate(() => {
    const st = window.__DEPT__.state();
    const hud = document.getElementById('hud');
    return { phase: st.phase, hudVisible: !!hud && !hud.classList.contains('hidden'), money: st.money, day: st.day };
  });
  result.detail.play = play;
  result.playOk = play.phase === 'play' && play.hudVisible;
  result.ok = result.bootOk && result.playOk && result.pageErrors.length === 0 && result.requestFailed.length === 0;
} catch (err) {
  result.detail.error = String(err && err.message ? err.message : err).slice(0, 800);
} finally {
  try { if (browser) await browser.close(); } catch (err) {}
  server.close();
}
result.seconds = +((Date.now() - t0) / 1000).toFixed(1);

console.log(`[smoke] ok=${result.ok} boot=${result.bootOk} play=${result.playOk} seconds=${result.seconds}`);
console.log(`[smoke] detail=${JSON.stringify(result.detail)}`);
if (result.pageErrors.length) console.log(`[smoke] pageErrors(${result.pageErrors.length})=${JSON.stringify(result.pageErrors.slice(0, 5))}`);
if (result.requestFailed.length) console.log(`[smoke] requestFailed(${result.requestFailed.length})=${JSON.stringify(result.requestFailed.slice(0, 5))}`);
if (result.consoleErrors.length) console.log(`[smoke] consoleErrors(${result.consoleErrors.length})=${JSON.stringify(result.consoleErrors.slice(0, 5))}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '',
    '### 4) Playwright 헤드리스 스모크 (선택 · 비차단)',
    `- 결과: **${result.ok ? 'PASS' : 'FAIL'}** · 소요 ${result.seconds}s`,
    `- 타이틀 부팅: ${result.bootOk} (${JSON.stringify(result.detail.boot || null)})`,
    `- 바로 시작 → play: ${result.playOk} (${JSON.stringify(result.detail.play || null)})`,
    `- pageerror ${result.pageErrors.length} · requestfailed ${result.requestFailed.length} · console error ${result.consoleErrors.length}`,
  ];
  if (result.detail.error) lines.push(`- 오류: \`${result.detail.error.replace(/`/g, "'").slice(0, 300)}\``);
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}
process.exit(result.ok ? 0 : 1);
