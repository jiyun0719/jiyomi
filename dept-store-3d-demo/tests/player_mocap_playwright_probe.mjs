/* MGD-PLAYER-3P-MOCAP-001 Playwright 실측 프로브 — feat/player-3p-mocap-ual1-20270101
   실제 게임 화면(작은 뷰포트 560×340 · lowSpec)에서 키 입력으로 3인칭 사장 아바타의 모캡 클립 전환을 측정한다.
   - 3인칭 전환 → rocketbox-mocap.glb 클립 재생(Idle_Loop) · 실제 AnimationMixer 클립명 == 상태 머신 기대 클립
   - KeyW 걷기(Jog_Fwd_Loop ×0.67) · Shift 달리기(Sprint_Loop ×0.68) · KeyC 앉기(Kneel_Fix_Loop) · 앉아 걷기(Crouch_Fwd_Loop ×1.5)
   - Space 점프(Jump_Start → Jump_Land → Idle_Loop) · 1인칭 복귀 시 아바타 숨김 · 오류 0
   실행: PW_NODE_MODULES=<node_modules 경로> CHROME_PATH=<chrome-headless-shell> node tests/player_mocap_playwright_probe.mjs
   선택 env: PROBE_SHOTS=<폴더> · PROBE_JSON=<파일> 이면 결과 JSON 저장 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const requireFrom = process.env.PW_NODE_MODULES ? path.join(process.env.PW_NODE_MODULES, 'noop.js') : path.join(here, 'noop.js');
const { chromium } = createRequire(requireFrom)('playwright-core');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2',
  '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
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
const watchdog = setTimeout(() => { console.error('MOCAP PROBE TIMEOUT (6m)'); process.exit(2); }, 6 * 60 * 1000);
watchdog.unref?.();

async function launch() {
  const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({ channel: 'chrome' });
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(p)) attempts.push({ executablePath: p });
  let lastErr; for (const opt of attempts) { try { return await chromium.launch({ headless: true, args, ...opt }); } catch (err) { lastErr = err; } }
  throw lastErr || new Error('no Chrome/Chromium executable found');
}

const round = (v, n = 3) => (typeof v === 'number' ? +v.toFixed(n) : v);
const t0 = Date.now();
const log = (m) => console.log(`[mocap-probe] ${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
const R = { ok: false, checks: {}, detail: {}, pageErrors: [], consoleErrors: [], requestFailed: [] };
const check = (name, cond, detail) => { R.checks[name] = { pass: !!cond, detail: detail === undefined ? null : detail }; return !!cond; };
const shotDir = process.env.PROBE_SHOTS || null;
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
let browser;
try {
  browser = await launch();
  log('browser launched');
  const page = await browser.newPage({ viewport: { width: Number(process.env.PROBE_W || 560), height: Number(process.env.PROBE_H || 340) } });
  page.on('pageerror', (e) => R.pageErrors.push(String(e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') R.consoleErrors.push(m.text().slice(0, 400)); });
  page.on('requestfailed', (r) => R.requestFailed.push(`${r.url().slice(0, 160)} ${r.failure()?.errorText || ''}`));
  page.on('crash', () => log('PAGE CRASH'));
  page.on('dialog', (d) => { d.dismiss().catch(() => {}); });

  await page.goto(`${base}/index.html`, { waitUntil: 'load', timeout: 180000 });
  log('page loaded');
  await page.waitForFunction(() => window.__DEPT__ && typeof window.__DEPT__.state === 'function', null, { timeout: 180000 });
  await page.click('#quickStart', { timeout: 60000 });
  await page.waitForFunction(() => window.__DEPT__.state().phase === 'play', null, { timeout: 180000 });
  log('phase play');
  await page.evaluate(() => window.__DEPT__.lowSpec(true));

  const guard = (p, tag, ms = 30000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('guard timeout: ' + tag)), ms))]);
  const info = () => guard(page.evaluate(() => window.__DEPT__.avatarMotionInfo()), 'avatarMotionInfo');
  const recStart = () => guard(page.evaluate(() => {
    window.__av = { on: true, out: [], t0: performance.now() };
    const tick = () => {
      if (!window.__av || !window.__av.on) return;
      const i = window.__DEPT__.avatarMotionInfo();
      i.t = Math.round(performance.now() - window.__av.t0);
      window.__av.out.push(i);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return true;
  }), 'recStart');
  const recStop = () => guard(page.evaluate(() => { window.__av.on = false; const o = window.__av.out; window.__av.out = []; return o; }), 'recStop');
  const shot = async (name) => { if (!shotDir) return; try { await page.screenshot({ path: path.join(shotDir, name) }); } catch (e) { log('shot fail ' + name + ' ' + e); } };
  const waitClip = (clip, ms = 15000) => page.waitForFunction((c) => window.__DEPT__.avatarMotionInfo().clip === c, clip, { timeout: ms });

  /* ── 1) 3인칭 전환 → 모캡 Idle ── */
  await page.evaluate(() => window.__DEPT__.third(true));
  await page.waitForFunction(() => { const i = window.__DEPT__.avatarMotionInfo(); return i.skinned && i.mocap === true; }, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  const idle0 = await info();
  R.detail.idle = { key: idle0.key, clip: idle0.clip, actions: idle0.actions, weight: idle0.weight, time: idle0.actionTime, visible: idle0.visible };
  check('third_person_mocap_avatar', idle0.visible === true && idle0.skinned === true && idle0.mocap === true && idle0.clip === 'Idle_Loop', R.detail.idle);
  check('mocap_actions_built', idle0.actions === 10, { actions: idle0.actions });
  await shot('game_3p_idle.png');
  log('idle ok ' + JSON.stringify(R.detail.idle));

  /* ── 2) 걷기(KeyW) → Jog_Fwd_Loop ×0.67 ── */
  await recStart();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1900);
  const walkSamples = await recStop();
  const walkHit = walkSamples.filter((s) => s.key === 'walk');
  R.detail.walk = { frames: walkSamples.length, walkFrames: walkHit.length, clip: walkHit[walkHit.length - 1]?.clip, timeScale: walkHit[walkHit.length - 1]?.timeScale, moving: walkHit[walkHit.length - 1]?.moving, weight: walkHit[walkHit.length - 1]?.weight, actionTime: walkHit[walkHit.length - 1]?.actionTime };
  check('walk_uses_jog_clip', walkHit.length >= 2 && walkHit.every((s) => s.clip === 'Jog_Fwd_Loop'), R.detail.walk);
  check('walk_timescale_067', Math.abs((R.detail.walk.timeScale || 0) - 0.672) < 0.01, { timeScale: R.detail.walk.timeScale });
  await shot('game_3p_walk.png');
  await page.keyboard.up('KeyW');
  await waitClip('Idle_Loop');
  await page.waitForTimeout(500);
  log('walk ok ' + JSON.stringify(R.detail.walk));

  /* ── 3) 달리기(Shift+KeyW) → Sprint_Loop ×0.68 ── */
  await recStart();
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2000);
  const runSamples = await recStop();
  const runHit = runSamples.filter((s) => s.key === 'sprint');
  R.detail.sprint = { frames: runSamples.length, sprintFrames: runHit.length, clip: runHit[runHit.length - 1]?.clip, timeScale: runHit[runHit.length - 1]?.timeScale };
  check('sprint_uses_sprint_clip', runHit.length >= 2 && runHit.every((s) => s.clip === 'Sprint_Loop'), R.detail.sprint);
  check('sprint_timescale_068', Math.abs((R.detail.sprint.timeScale || 0) - 0.679) < 0.01, { timeScale: R.detail.sprint.timeScale });
  await shot('game_3p_sprint.png');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await waitClip('Idle_Loop');
  await page.waitForTimeout(500);
  log('sprint ok ' + JSON.stringify(R.detail.sprint));

  /* ── 4) 앉기(KeyC) → Kneel_Fix_Loop · 앉아 걷기 → Crouch_Fwd_Loop ×1.5 ── */
  await page.keyboard.press('KeyC');
  await waitClip('Kneel_Fix_Loop');
  await page.waitForTimeout(700);
  const c0 = await info();
  R.detail.crouchIdle = { key: c0.key, clip: c0.clip, crouch: c0.crouch, loop: c0.loop, timeScale: c0.timeScale, eyeCur: c0.eyeCur };
  check('crouch_idle_uses_kneel_clip', c0.key === 'crouchIdle' && c0.clip === 'Kneel_Fix_Loop' && c0.crouch === true && c0.loop === true, R.detail.crouchIdle);
  await shot('game_3p_crouch_kneel.png');
  await recStart();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  const cwSamples = await recStop();
  const cwHit = cwSamples.filter((s) => s.key === 'crouchWalk');
  R.detail.crouchWalk = { frames: cwSamples.length, hit: cwHit.length, clip: cwHit[cwHit.length - 1]?.clip, timeScale: cwHit[cwHit.length - 1]?.timeScale };
  check('crouch_walk_uses_crouch_fwd', cwHit.length >= 2 && cwHit.every((s) => s.clip === 'Crouch_Fwd_Loop'), R.detail.crouchWalk);
  check('crouch_walk_timescale_15', Math.abs((R.detail.crouchWalk.timeScale || 0) - 1.5) < 0.01, { timeScale: R.detail.crouchWalk.timeScale });
  await shot('game_3p_crouch_walk.png');
  await page.keyboard.up('KeyW');
  await waitClip('Kneel_Fix_Loop');
  await page.keyboard.press('KeyC');
  await waitClip('Idle_Loop');
  await page.waitForTimeout(400);
  log('crouch ok');

  /* ── 5) 점프(Space) → Jump_Start → Jump_Land → Idle_Loop ──
    * 헤드리스 소프트웨어 렌더는 프레임이 느려(게임 dt 상한 0.1s) 벽시계 고정 대기로는 착지 모션이 끝나기 전에 녹화가 끊긴다 →
    * 상태 머신이 idle 로 돌아올 때까지 기다린 뒤 녹화를 멈춘다. */
  await recStart();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await shot('game_3p_jump.png');
  await page.waitForFunction(() => window.__DEPT__.avatarMotionInfo().airborne === true, null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => window.__DEPT__.avatarMotionInfo().key === 'idle', null, { timeout: 30000 });
  await page.waitForTimeout(200);
  const jumpSamples = await recStop();
  const keysSeen = [...new Set(jumpSamples.map((s) => s.key))];
  R.detail.jump = { frames: jumpSamples.length, keysSeen, startClip: jumpSamples.find((s) => s.key === 'jumpStart')?.clip, landClip: jumpSamples.find((s) => s.key === 'jumpLand')?.clip, airFrames: jumpSamples.filter((s) => s.airborne).length, landFrames: jumpSamples.filter((s) => s.landK > 0).length, lastKey: jumpSamples[jumpSamples.length - 1]?.key };
  check('jump_start_clip', R.detail.jump.startClip === 'Jump_Start' && R.detail.jump.airFrames >= 1, R.detail.jump);
  check('jump_land_clip', R.detail.jump.landClip === 'Jump_Land' && R.detail.jump.landFrames >= 1, R.detail.jump);
  check('jump_back_to_idle', R.detail.jump.lastKey === 'idle', { lastKey: R.detail.jump.lastKey });
  await waitClip('Idle_Loop');
  log('jump ok ' + JSON.stringify(R.detail.jump));

  /* ── 6) 1인칭 복귀 → 아바타 숨김 ── */
  await page.evaluate(() => window.__DEPT__.third(false));
  await page.waitForTimeout(400);
  const fp = await info();
  check('first_person_hides_avatar', fp.visible === false && fp.third === false, { visible: fp.visible, third: fp.third });

  check('no_page_errors', R.pageErrors.length === 0 && R.consoleErrors.length === 0, { pageErrors: R.pageErrors, consoleErrors: R.consoleErrors });
  check('no_failed_requests', R.requestFailed.length === 0, { requestFailed: R.requestFailed });
  R.ok = Object.values(R.checks).every((c) => c.pass);
} catch (e) {
  R.error = String(e && e.stack || e).slice(0, 900);
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
if (process.env.PROBE_JSON) { try { fs.mkdirSync(path.dirname(process.env.PROBE_JSON), { recursive: true }); fs.writeFileSync(process.env.PROBE_JSON, JSON.stringify(R, null, 1)); } catch (e) {} }
console.log(JSON.stringify(R, null, 1));
process.exit(R.ok ? 0 : 1);
