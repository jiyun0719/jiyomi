/* MGD-PLAYER-3P-MIXAMO — Mixamo FBX 구조 확인 프로브(개발 도구)
   사용: PW_NODE_MODULES=<playwright-core node_modules> CHROME_PATH=<chrome-headless-shell> \
        node tools/mocap/probe_fbx.mjs --dir <fbx 폴더> --out <json> [--files a.fbx,b.fbx] [--summary 1]
   FBX 를 three.js FBXLoader 로 읽어 뼈대 계층·rest 월드 좌표·애니메이션 트랙 길이를 JSON 으로 덤프한다. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const demoRoot = path.resolve(here, '../..');
function arg(name, def) { const i = process.argv.indexOf('--' + name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def; }
const DIR = path.resolve(arg('dir', '/workspace/downloads/mixamo-clips'));
const OUT = arg('out', '');
const SUMMARY = arg('summary', '0') === '1';
let FILES = arg('files', '').split(',').filter(Boolean);
if (!FILES.length) FILES = fs.readdirSync(DIR).filter((f) => /\.fbx$/i.test(f)).sort();

const requireFrom = process.env.PW_NODE_MODULES ? path.join(process.env.PW_NODE_MODULES, 'noop.js') : path.join(here, 'noop.js');
const { chromium } = createRequire(requireFrom)('playwright-core');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    const rel = decodeURIComponent(u.pathname);
    if (rel.startsWith('/__src__/')) {
      const f = path.join(DIR, path.basename(rel.slice('/__src__/'.length)));
      if (!fs.existsSync(f)) { res.writeHead(404); res.end('no fbx'); return; }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res); return;
    }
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
let browser;
try {
  const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({ channel: 'chrome' });
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(p)) attempts.push({ executablePath: p });
  let lastErr; for (const opt of attempts) { try { browser = await chromium.launch({ headless: true, args, ...opt }); break; } catch (e) { lastErr = e; } }
  if (!browser) throw lastErr || new Error('no chrome');
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  page.on('pageerror', (e) => console.error('[pageerror]', String(e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[console]', m.text().slice(0, 300)); });
  await page.goto(`${base}/tools/mocap/probe_fbx.html?files=${encodeURIComponent(FILES.join(','))}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__PROBE_READY__ === true, null, { timeout: 180000 });
  const out = await page.evaluate(() => window.__PROBE__);
  if (out.error) throw new Error(out.error);
  if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); console.log('wrote', OUT); }
  if (SUMMARY) {
    for (const [f, d] of Object.entries(out.files)) {
      console.log('==', f, '· bones', d.bones.length, '· box', JSON.stringify(d.box), '· rootScale', JSON.stringify(d.rootScale));
      console.log('   bone names:', d.bones.map((b) => b.name.replace('mixamorig', '')).join(' '));
      if (d.dyn) { const { frames, ...rest } = d.dyn; console.log('   dyn', JSON.stringify(rest)); }
    }
  }
} catch (e) {
  console.error('PROBE ERROR:', e && e.stack || e);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
