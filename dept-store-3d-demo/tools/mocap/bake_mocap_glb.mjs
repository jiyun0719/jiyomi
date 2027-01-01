/* MGD-PLAYER-3P-MOCAP-001 — 오프라인 모캡 베이크 러너
   Quaternius UAL1 Standard(+선택 UAL2) GLB 의 클립을 Microsoft Rocketbox Bip01 스켈레톤용으로 리타깃해
   클립(뼈대 노드 + 애니메이션 트랙)만 담은 경량 GLB `assets/models/rocketbox/rocketbox-mocap.glb` 로 굽는다.
   - 마네킹 메시·스킨·텍스처는 넣지 않는다 → 게임의 Rocketbox 모델(같은 Bip01 이름)에 그대로 바인딩된다.
   - 계산(리타깃·접지 보정)은 헤드리스 브라우저의 tools/mocap/bake_mocap.html 이 three.js 로 수행하고,
     이 스크립트는 실행·전송·GLB 기록만 한다.
   실행 예:
     PW_NODE_MODULES=<playwright-core node_modules> CHROME_PATH=<chrome-headless-shell> \
     node tools/mocap/bake_mocap_glb.mjs --ual1 <UAL1_Standard.glb> --ual2 <UAL2_Standard.glb> --out assets/models/rocketbox/rocketbox-mocap.glb --report <json>
   원본(CC0 1.0): https://quaternius.itch.io/universal-animation-library · https://quaternius.com/packs/universalanimationlibrary.html
   검증 해시(UAL1_Standard.glb sha256 69591853…4ed67997 · UAL2_Standard.glb 8cee20ab…d7ab88a8) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const demoRoot = path.resolve(here, '../..');   // dept-store-3d-demo

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const UAL1 = arg('ual1', process.env.UAL1_PATH || '/workspace/downloads/mocap-candidates/UAL1_Standard.glb');
const UAL2 = arg('ual2', process.env.UAL2_PATH || '/workspace/downloads/mocap-candidates/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb');
const OUT = path.resolve(arg('out', path.join(demoRoot, 'assets/models/rocketbox/rocketbox-mocap.glb')));
const REPORT = arg('report', '');
const ALIGN = arg('align', 'arc');
const NOALIGN = arg('noalign', '');
const NOFINGER = arg('nofinger', '1');
const CLIPS = arg('clips', '');

if (!fs.existsSync(UAL1)) { console.error('UAL1 파일 없음:', UAL1); process.exit(2); }
const ual2Ok = !!UAL2 && fs.existsSync(UAL2);
const requireFrom = process.env.PW_NODE_MODULES ? path.join(process.env.PW_NODE_MODULES, 'noop.js') : path.join(here, 'noop.js');
const { chromium } = createRequire(requireFrom)('playwright-core');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
};
const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/__src__/ual1.glb') {
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': fs.statSync(UAL1).size, 'Cache-Control': 'no-store' });
      fs.createReadStream(UAL1).pipe(res); return;
    }
    if (rel === '/__src__/ual2.glb') {
      if (!ual2Ok) { res.writeHead(404); res.end('no ual2'); return; }
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': fs.statSync(UAL2).size, 'Cache-Control': 'no-store' });
      fs.createReadStream(UAL2).pipe(res); return;
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(demoRoot, '.' + rel);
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

const b64ToF32 = (b64) => { const buf = Buffer.from(b64, 'base64'); return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4); };

/* ---------- 최소 GLB 작성기 (노드 계층 + 애니메이션만) ---------- */
function buildGlb(result) {
  const json = {
    asset: {
      version: '2.0', generator: 'MGD mocap offline bake (tools/mocap/bake_mocap_glb.mjs)',
      copyright: 'Animations: Quaternius Universal Animation Library 1/2 Standard (CC0 1.0) — retargeted to Microsoft Rocketbox Bip01 skeleton (MIT)',
      extras: { source: 'UAL1_Standard.glb + UAL2_Standard.glb (Quaternius, CC0 1.0)', align: ALIGN, restInfo: result.restInfo, stats: result.stats },
    },
    scene: 0, scenes: [{ name: 'rocketbox-mocap', nodes: [] }],
    nodes: [], animations: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }],
  };
  const chunks = []; let byteLen = 0;
  const addAcc = (f32, type) => {
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const count = f32.length / n;
    while (byteLen % 4) { chunks.push(Buffer.alloc(1)); byteLen += 1; }
    const bv = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: byteLen, byteLength: bv.length });
    chunks.push(bv); byteLen += bv.length;
    const acc = { bufferView: json.bufferViews.length - 1, componentType: 5126, count, type };
    if (type === 'SCALAR') { let mn = Infinity, mx = -Infinity; for (let i = 0; i < f32.length; i++) { if (f32[i] < mn) mn = f32[i]; if (f32[i] > mx) mx = f32[i]; } acc.min = [mn]; acc.max = [mx]; }
    json.accessors.push(acc);
    return json.accessors.length - 1;
  };
  // 노드 (부모→자식 순서는 bake 결과 순서를 신뢰)
  const idx = {};
  for (const n of result.rig.nodes) {
    idx[n.name] = json.nodes.length;
    json.nodes.push({ name: n.name, translation: n.translation, rotation: n.rotation });
    if (n.parent == null) json.scenes[0].nodes.push(idx[n.name]);
    else { const p = json.nodes[idx[n.parent]]; (p.children = p.children || []).push(idx[n.name]); }
  }
  // 애니메이션
  for (const [name, c] of Object.entries(result.clips)) {
    const times = b64ToF32(c.timesB64);
    const tAcc = addAcc(times, 'SCALAR');
    const samplers = [], channels = [];
    for (const [bone, b64] of Object.entries(c.quatsB64)) {
      if (idx[bone] === undefined) throw new Error('GLB: unknown bone ' + bone);
      const q = b64ToF32(b64);
      const oAcc = addAcc(q, 'VEC4');
      samplers.push({ input: tAcc, output: oAcc, interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: idx[bone], path: 'rotation' } });
    }
    const pel = b64ToF32(c.pelvisB64);
    const pAcc = addAcc(pel, 'VEC3');
    samplers.push({ input: tAcc, output: pAcc, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: idx['Bip01_Pelvis'], path: 'translation' } });
    json.animations.push({ name, samplers, channels });
  }
  json.buffers[0].byteLength = byteLen;
  const bin = Buffer.concat(chunks.map((b) => Buffer.isBuffer(b) ? b : Buffer.from(b)));
  while (bin.length % 4) bin[bin.length - 1];   // (이미 4정렬)
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  while (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' ')]);
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const out = Buffer.alloc(total);
  let o = 0;
  out.writeUInt32LE(0x46546C67, o); o += 4; out.writeUInt32LE(2, o); o += 4; out.writeUInt32LE(total, o); o += 4;
  out.writeUInt32LE(jsonBuf.length, o); o += 4; out.writeUInt32LE(0x4E4F534A, o); o += 4; jsonBuf.copy(out, o); o += jsonBuf.length;
  out.writeUInt32LE(bin.length, o); o += 4; out.writeUInt32LE(0x004E4942, o); o += 4; bin.copy(out, o);
  return out;
}

let browser;
try {
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.error('[pageerror]', String(e).slice(0, 400)));
  const qs = new URLSearchParams({ align: ALIGN });
  if (NOALIGN) qs.set('noalign', NOALIGN);
  if (NOFINGER) qs.set('nofinger', NOFINGER);
  if (CLIPS) qs.set('clips', CLIPS);
  await page.goto(`${base}/tools/mocap/bake_mocap.html?${qs}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__BAKE_READY__ === true, null, { timeout: 180000 });
  const out = await page.evaluate(() => window.__BAKE_OUT__);
  for (const l of out.log || []) console.log('  [bake]', l);
  if (!out.ok) { throw new Error('bake 실패: ' + (out.error || 'unknown')); }
  const result = await page.evaluate(() => window.__BAKE_RESULT__);
  const glb = buildGlb(result);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, glb);
  console.log(`wrote ${OUT} · ${glb.length} bytes (${(glb.length / 1024).toFixed(1)} KB) · clips ${Object.keys(result.clips).length}`);
  if (REPORT) {
    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    const rep = { out: OUT, bytes: glb.length, align: ALIGN, restInfo: result.restInfo, stats: result.stats, alignDiff: result.alignDiff, rigDump: result.rigDump, restDir: result.restDir, srcDump: result.srcDump };
    fs.writeFileSync(REPORT, JSON.stringify(rep, null, 1));
    console.log('report →', REPORT);
  }
} catch (e) {
  console.error('BAKE ERROR:', e && e.stack || e);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
