/* MGD-PLAYER-3P-MOCAP-001 — 베이크 GLB 시각 검증 촬영기 (헤드리스 Chromium · tools/mocap/preview_mocap.html)
   사용:
     PW_NODE_MODULES=... CHROME_PATH=... node tools/mocap/shoot_mocap.mjs --bake <glb> --out <dir> --spec "Idle_Loop@0.5@45@idle_45.png; ..." [--sheet "Crouch_Idle_Loop@45@8"]
   --spec 항목: clip@frac@view@filename  (view: 45 | side | front | back)
   --sheet 항목: clip@view@count[@prefix] → 클립 전체 시간을 count 등분한 연속 컷 (동작 흐름 확인용)
   결과 JSON(stdout 마지막 줄): 각 컷의 파일·클립·시간·주요 본 월드 좌표 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const demoRoot = path.resolve(here, '../..');
function arg(name, def) { const i = process.argv.indexOf('--' + name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def; }
const BAKE = path.resolve(arg('bake', path.join(demoRoot, 'assets/models/rocketbox/rocketbox-mocap.glb')));
const OUT = path.resolve(arg('out', '/workspace/player-mocap-evidence/shots'));
const SPEC = arg('spec', '');
const SHEET = arg('sheet', '');
const W = Number(arg('w', 480)), H = Number(arg('h', 480));
if (!fs.existsSync(BAKE)) { console.error('bake glb 없음:', BAKE); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const requireFrom = process.env.PW_NODE_MODULES ? path.join(process.env.PW_NODE_MODULES, 'noop.js') : path.join(here, 'noop.js');
const { chromium } = createRequire(requireFrom)('playwright-core');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    const rel = decodeURIComponent(u.pathname);
    if (rel === '/__bake__/mocap.glb') { res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': fs.statSync(BAKE).size, 'Cache-Control': 'no-store' }); fs.createReadStream(BAKE).pipe(res); return; }
    let r2 = rel.endsWith('/') ? rel + 'index.html' : rel;
    const file = path.resolve(demoRoot, '.' + r2);
    if (!file.startsWith(demoRoot + path.sep) && file !== demoRoot) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

async function launch() {
  const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({ channel: 'chrome' });
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(p)) attempts.push({ executablePath: p });
  let lastErr; for (const opt of attempts) { try { return await chromium.launch({ headless: true, args, ...opt }); } catch (e) { lastErr = e; } }
  throw lastErr || new Error('no chrome');
}

const report = { bake: BAKE, bytes: fs.statSync(BAKE).size, out: OUT, shots: [], sheets: [], errors: [] };
let browser;
try {
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => report.errors.push('pageerror ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push('console ' + m.text().slice(0, 300)); });
  const q = new URLSearchParams({ bake: '/__bake__/mocap.glb', w: String(W), h: String(H) });
  if (arg('model', '')) q.set('model', arg('model', ''));
  if (arg('pelvis', '')) q.set('pelvisY', arg('pelvis', ''));
  await page.goto(`${base}/tools/mocap/preview_mocap.html?${q}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__PREVIEW__ && (window.__PREVIEW__.ready || window.__PREVIEW__.error), null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__PREVIEW__.error);
  if (err) throw new Error('preview error: ' + err);
  report.clips = await page.evaluate(() => window.__PREVIEW__.list());
  report.modelBounds = await page.evaluate(() => window.__PREVIEW__.modelBounds);
  if (arg('carry', '') === '1') await page.evaluate(() => window.__PREVIEW__.setCarry(true));

  const spec = SPEC ? SPEC.split(';').map((s) => s.trim()).filter(Boolean) : [];
  for (const item of spec) {
    const [clip, fracS, view, file] = item.split('@');
    const frac = Number(fracS);
    const r = await page.evaluate(([c, f, v]) => window.__PREVIEW__.setClip(c, f, v), [clip, frac, view || '45']);
    await page.screenshot({ path: path.join(OUT, file) });
    const bonePos = await page.evaluate(() => window.__PREVIEW__.bonePos());
    report.shots.push({ file, clip, frac, t: r.t, view: view || '45', bonePos });
  }
  const sheets = SHEET ? SHEET.split(';').map((s) => s.trim()).filter(Boolean) : [];
  for (const item of sheets) {
    const [clip, view = '45', countS = '8', prefix] = item.split('@');
    const count = Number(countS);
    const pre = prefix || `${clip}_${view}`;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0;
      const r = await page.evaluate(([c, f, v]) => window.__PREVIEW__.setClip(c, f, v), [clip, Math.min(frac, 1), view]);
      const file = `sheet_${pre}_${String(i).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      report.sheets.push({ file, clip, frac: +frac.toFixed(3), t: r.t, view });
    }
  }
} catch (e) {
  report.errors.push(String(e && e.stack || e).slice(0, 600));
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
console.log(JSON.stringify(report));
