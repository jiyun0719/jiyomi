/* MGD-PLAYER-3P-JOINTS-001 Playwright 실측 프로브 — feat/player-3p-joints-20270101
   실제 키 입력(KeyV 3인칭 · KeyW · ShiftLeft · KeyC · Space)으로 3인칭 사장 아바타의 관절 포즈를 측정한다.
   - 대기 호흡(chestLift) · 걷기/달리기 스윙 보강(고관절·어깨) · 달리기 전경·팔꿈치·배속 · 앉기(한쪽 무릎 꿇기: 왼 앞다리 세움·오른 무릎 바닥·접지, 3p_crouch_kneel.png)
   - 점프(접기·벌림·골반 하강 0) → 착지(landK 쿠션) · minFootY ≥ 0 전 구간 · 1인칭 전환 시 아바타 숨김
   샘플은 페이지 안 rAF 루프가 매 프레임 window.__DEPT__.avatarMotionInfo() 를 기록한다(헤드리스 렌더가 느려도 실시간 키 입력을 놓치지 않음).
   실행: PW_NODE_MODULES=<node_modules 경로> CHROME_PATH=<chrome-headless-shell 경로> node tests/player_avatar_joints_playwright_probe.mjs
   선택 env: PROBE_W/PROBE_H 뷰포트(기본 560x340) · PROBE_SHOTS=<폴더> 이면 스크린샷 3장 저장 · PROBE_LOWSPEC=1 저사양 */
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
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (err) { res.writeHead(500); res.end(String(err)); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const watchdog = setTimeout(() => { console.error('AVATAR PROBE TIMEOUT (8m)'); process.exit(2); }, 8 * 60 * 1000);
watchdog.unref?.();

const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
async function launch() {
  const attempts = [];
  if (process.env.CHROME_PATH) attempts.push({ executablePath: process.env.CHROME_PATH });
  attempts.push({ channel: 'chrome' });
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) if (fs.existsSync(p)) attempts.push({ executablePath: p });
  let lastErr;
  for (const opt of attempts) { try { return await chromium.launch({ headless: true, args, ...opt }); } catch (err) { lastErr = err; } }
  throw lastErr || new Error('no Chrome/Chromium executable found');
}

const round = (v, n = 3) => (typeof v === 'number' ? +v.toFixed(n) : v);
const minOf = (arr, f) => arr.reduce((m, s) => Math.min(m, f(s)), Infinity);
const maxVal = (arr, f) => arr.reduce((m, s) => Math.max(m, f(s)), -Infinity);
const rangeOf = (arr, f) => (arr.length ? round(maxVal(arr, f) - minOf(arr, f), 3) : null);

const t0 = Date.now();
const log = (m) => console.log(`[avatar-probe] ${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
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
  if (process.env.PROBE_LOWSPEC === '1') await page.evaluate(() => window.__DEPT__.lowSpec(true));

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
  const steady = (arr, fromMs) => arr.filter((s) => s.t >= fromMs);
  const shot = async (name) => { if (!shotDir) return; try { await page.screenshot({ path: path.join(shotDir, name) }); } catch (e) { log('shot fail ' + name + ' ' + e); } };

  /* ── 0) 3인칭 전환 + 스킨드 아바타 · 관절축 준비 ── */
  await page.evaluate(() => window.__DEPT__.third(true));
  await page.waitForFunction(() => { const i = window.__DEPT__.avatarMotionInfo(); return i.skinned && i.joints >= 16; }, null, { timeout: 90000 });
  await page.waitForTimeout(700);
  const idle0 = await info();
  R.detail.ready = { visible: idle0.visible, skinned: idle0.skinned, third: idle0.third, joints: idle0.joints, clipMode: idle0.clipMode };
  check('third_person_avatar_visible', idle0.visible === true && idle0.skinned === true && idle0.third === true, R.detail.ready);
  check('joint_axes_captured', idle0.joints >= 16, { joints: idle0.joints });

  /* ── 1) 대기 호흡 ── */
  await recStart();
  await page.waitForTimeout(4200);
  const idleAll = await recStop();
  const breathRange = rangeOf(idleAll, (s) => s.chestLift);
  R.detail.idle = { frames: idleAll.length, chestRange: breathRange, clavMax: round(maxVal(idleAll, (s) => Math.abs(s.clavL))), shoulderMax: round(maxVal(idleAll, (s) => Math.abs(s.shoulderL))), avatarY: idleAll[idleAll.length - 1]?.avatarY };
  // 헤드리스 소프트웨어 렌더는 ~3fps(dt 상한 0.1s) → 4.2초 벽시계에 호흡 주기(3.8초)의 일부만 표본된다. 정확한 진폭(±0.6cm)은 단위 테스트 T2 가 검증.
  check('idle_breath_chest', idleAll.length >= 3 && breathRange >= 0.0015 && breathRange <= 0.020 && R.detail.idle.clavMax >= 0.5 && R.detail.idle.shoulderMax >= 1, R.detail.idle);
  await shot('3p_idle.png');
  log('idle done');

  /* ── 2) 걷기 ── */
  await recStart();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2200);
  const walkAll = await recStop();
  const walk = steady(walkAll, 700);
  const wHip = round(maxOfR(walk, (s) => Math.abs(s.hipL)), 2), wArm = round(maxOfR(walk, (s) => Math.abs(s.shoulderL)), 2), wKnee = round(maxOfR(walk, (s) => Math.abs(s.kneeL)), 2);
  R.detail.walk = { frames: walk.length, hipAmp: wHip, armAmp: wArm, kneeAmp: wKnee, hipRange: rangeOf(walk, (s) => s.hipL), minFootY: round(minOf(walkAll, (s) => s.minFootY), 4), timeScale: walk[walk.length - 1]?.timeScale, clipMode: walk[walk.length - 1]?.clipMode, rootLift: walk[walk.length - 1]?.rootLift };
  check('walk_clip_mode', walk.length > 4 && walk.every((s) => s.clipMode === 'walk'), { frames: walk.length, mode: walk[0]?.clipMode });
  check('walk_leg_arm_swing', wHip >= 5.5 && wHip <= 8.5 && wArm >= 6.5 && wArm <= 10.5, { hipAmp: wHip, armAmp: wArm });
  check('walk_clip_timescale', Math.abs((walk[walk.length - 1]?.timeScale || 0) - 1.76) < 0.08, { timeScale: walk[walk.length - 1]?.timeScale });
  check('walk_minfooty_ge0', minOf(walkAll, (s) => s.minFootY) >= -1e-6, { minFootY: R.detail.walk.minFootY });
  await shot('3p_walk.png');
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(1600);
  const stop = await info();
  R.detail.stop = { swingK: stop.swingK, hipL: stop.hipL, shoulderL: stop.shoulderL };
  check('stop_swing_zero', stop.swingK < 0.05 && Math.abs(stop.hipL) < 0.5, R.detail.stop);   // 헤드리스 저프레임이라 0 수렴 직전까지 허용
  log('walk done');

  /* ── 3) 달리기 ── */
  await recStart();
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3200);
  const runAll = await recStop();
  const run = steady(runAll, 1000);
  const rHip = round(maxOfR(run, (s) => Math.abs(s.hipL)), 2), rArm = round(maxOfR(run, (s) => Math.abs(s.shoulderL)), 2);
  R.detail.run = { frames: run.length, hipAmp: rHip, armAmp: rArm, leanMax: round(maxVal(run, (s) => s.lean), 2), elbowMax: round(maxVal(run, (s) => s.elbowL), 2), timeScale: run[run.length - 1]?.timeScale, minFootY: round(minOf(runAll, (s) => s.minFootY), 4), rootLift: run[run.length - 1]?.rootLift };
  check('run_bigger_swing', rHip >= 10.5 && rHip > wHip * 1.5 && rArm >= 14 && rArm > wArm * 1.6, { walkHip: wHip, runHip: rHip, walkArm: wArm, runArm: rArm });
  check('run_lean_6_10', R.detail.run.leanMax >= 5.5 && R.detail.run.leanMax <= 10.5, { lean: R.detail.run.leanMax });
  check('run_elbow_bend', R.detail.run.elbowMax >= 8, { elbow: R.detail.run.elbowMax });
  check('run_clip_tempo_up', (run[run.length - 1]?.timeScale || 0) > (walk[walk.length - 1]?.timeScale || 0) * 1.3, { walkTS: walk[walk.length - 1]?.timeScale, runTS: run[run.length - 1]?.timeScale });
  check('run_minfooty_ge0', minOf(runAll, (s) => s.minFootY) >= -1e-6, { minFootY: R.detail.run.minFootY });
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(1400);
  log('run done');

  /* ── 4) 앉기(C) ── */
  await page.keyboard.press('KeyC');
  await recStart();
  await page.waitForTimeout(2200);
  const crouchAll = await recStop();
  const crouch = await info();
  R.detail.crouch = { crouchK: crouch.crouchK, pelvisDrop: crouch.pelvisDrop, pelvisBack: crouch.pelvisBack, kneeL: crouch.kneeL, kneeR: crouch.kneeR, hipL: crouch.hipL, hipR: crouch.hipR, footL: crouch.footL, footR: crouch.footR, hipTurnL: crouch.hipTurnL, hipTurnR: crouch.hipTurnR, lean: crouch.lean, spine: crouch.spine, clipMode: crouch.clipMode, minFootY: round(minOf(crouchAll, (s) => s.minFootY), 4), eyeCur: crouch.eyeCur };
  // 2027-01-01 한쪽 무릎 꿇기: 왼(앞)다리 세움(고관절 96°·무릎 96° → 오프셋 93·87) · 오른(뒤)무릎 바닥(고관절 8°·무릎 95° → 오프셋 −2.5·80) · 상체 14° · 골반 0.445m
  check('crouch_kneel_pose',
    crouch.crouchK > 0.93 && crouch.pelvisDrop > 0.40 && crouch.pelvisDrop < 0.48 && crouch.pelvisBack > 0 && crouch.pelvisBack < 0.08
    && crouch.hipL > 88 && crouch.hipL < 98 && crouch.kneeL > 80 && crouch.kneeL < 94
    && crouch.hipR > -8 && crouch.hipR < 2 && crouch.kneeR > 74 && crouch.kneeR < 86
    && crouch.footL < -5 && crouch.footL > -16 && crouch.footR < -35 && crouch.footR > -55
    && crouch.lean > 11 && crouch.lean < 17 && Math.abs(crouch.hipTurnL - 8) < 1.5 && Math.abs(crouch.hipTurnR) < 1.5, R.detail.crouch);
  check('crouch_kneel_legs_asymmetric', (crouch.hipL - crouch.hipR) > 80 && (crouch.kneeL - crouch.kneeR) > 4, { hipL: crouch.hipL, hipR: crouch.hipR, kneeL: crouch.kneeL, kneeR: crouch.kneeR });
  check('crouch_clip_idle', crouch.clipMode === 'idle', { clipMode: crouch.clipMode });
  check('crouch_minfooty_ge0', minOf(crouchAll, (s) => s.minFootY) >= -1e-6, { minFootY: R.detail.crouch.minFootY });
  await shot('3p_crouch_kneel.png');
  // 앉아서 걷기(KeyW 1.4s)
  await recStart();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2400);
  const cwAll = await recStop();
  await page.keyboard.up('KeyW');
  check('crouch_walk_minfooty_ge0', cwAll.length >= 2 && minOf(cwAll, (s) => s.minFootY) >= -1e-6 && rangeOf(steady(cwAll, 700), (s) => s.hipL) > 4, { minFootY: round(minOf(cwAll, (s) => s.minFootY), 4), hipRange: rangeOf(steady(cwAll, 700), (s) => s.hipL), frames: cwAll.length });
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(1800);
  const stood = await info();
  check('stand_up_restores', stood.crouchK < 0.06 && Math.abs(stood.pelvisDrop) < 0.004 && Math.abs(stood.lean) < 4, { crouchK: stood.crouchK, pelvisDrop: stood.pelvisDrop, lean: stood.lean });
  log('crouch done');

  /* ── 5) 점프 → 착지 쿠션 ── */
  await recStart();
  await page.keyboard.press('Space');
  await page.waitForTimeout(2400);
  const jumpAll = await recStop();
  const airFrames = jumpAll.filter((s) => s.airK > 0.6);
  const landFrames = jumpAll.filter((s) => s.landK > 0.05);
  R.detail.jump = {
    frames: jumpAll.length, airFrames: airFrames.length,
    airHipMax: round(maxVal(airFrames, (s) => s.hipL), 1), airKneeMax: round(maxVal(airFrames, (s) => s.kneeL), 1), airSpreadMax: round(maxVal(airFrames, (s) => s.spreadL), 1), airDropMax: round(maxVal(airFrames, (s) => s.pelvisDrop), 4),
    landFrames: landFrames.length, landKMax: round(maxVal(jumpAll, (s) => s.landK), 3), landKneeMax: round(maxVal(landFrames, (s) => s.kneeL), 1), landDropMax: round(maxVal(landFrames, (s) => s.pelvisDrop), 4),
    minFootY: round(minOf(jumpAll, (s) => s.minFootY), 4), jumpYMax: round(maxVal(jumpAll, (s) => s.jumpY), 3),
  };
  const highAir = jumpAll.filter((s) => s.airK > 0.95);
  R.detail.jump.highAirFrames = highAir.length; R.detail.jump.highAirDropMax = round(maxVal(highAir, (s) => s.pelvisDrop), 4);
  check('jump_tuck_spread', airFrames.length >= 2 && R.detail.jump.airKneeMax >= 35 && R.detail.jump.airHipMax >= 15 && R.detail.jump.airSpreadMax >= 22 && (highAir.length === 0 || R.detail.jump.highAirDropMax <= 0.005) && R.detail.jump.jumpYMax > 0.3, R.detail.jump);
  check('landing_cushion', landFrames.length >= 1 && R.detail.jump.landKMax >= 0.25 && R.detail.jump.landKneeMax >= 20 && R.detail.jump.landDropMax >= 0.015, { landKMax: R.detail.jump.landKMax, landKneeMax: R.detail.jump.landKneeMax, landDropMax: R.detail.jump.landDropMax });
  check('jump_minfooty_ge0', minOf(jumpAll, (s) => s.minFootY) >= -1e-6, { minFootY: R.detail.jump.minFootY });
  await page.waitForTimeout(600);
  log('jump done');

  /* ── 6) 1인칭 복귀 — 아바타 숨김 유지 ── */
  await page.evaluate(() => window.__DEPT__.third(false));
  await page.waitForTimeout(500);
  const fp = await info();
  R.detail.firstPerson = { visible: fp.visible, third: fp.third };
  check('first_person_hides_avatar', fp.visible === false && fp.third === false, R.detail.firstPerson);

  check('no_page_errors', R.pageErrors.length === 0 && R.consoleErrors.length === 0, { pageErrors: R.pageErrors, consoleErrors: R.consoleErrors });
  R.ok = Object.values(R.checks).every((c) => c.pass);
} catch (e) {
  R.error = String(e && e.stack || e).slice(0, 800);
} finally {
  try { await browser?.close(); } catch (e) {}
  server.close();
}
function maxOfR(arr, f) { return arr.reduce((m, s) => Math.max(m, Math.abs(f(s))), 0); }
console.log(JSON.stringify(R, null, 1));
process.exit(R.ok ? 0 : 1);
