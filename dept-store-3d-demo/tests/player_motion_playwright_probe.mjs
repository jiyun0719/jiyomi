/* MGD-PLAYER-MOTION-001 Playwright 실측 프로브 — feat/player-motion-1p-20270101
   실제 키 입력(KeyW · ShiftLeft · KeyC · Space · Tab)으로 1인칭 사장 모션을 측정한다.
   - 걷기/달리기 헤드밥(camera.position.y · camera.position.x 변화) · 달리기 FOV(camera.fov)
   - 앉기(C) ease(camera.position.y · eyeCur) · 점프/착지 쿠션(camera.position.y · dip)
   - 안전장치: 태블릿·층 선택 패널·엘리베이터 이동/카 내부·카메라 흔들림 OFF → 헤드밥/FOV 0 고정
   샘플은 페이지 안 rAF 루프가 매 프레임 기록한다(헤드리스 소프트웨어 렌더가 느려도 실시간 키 입력을 놓치지 않음).
   실행: PW_NODE_MODULES=<node_modules 경로> CHROME_PATH=<chrome-headless-shell 경로> node tests/player_motion_playwright_probe.mjs
   선택 env: PROBE_W/PROBE_H 뷰포트(기본 640x400) · PROBE_LOWSPEC=1 이면 저사양 모드로 렌더 부하를 더 낮춘다
   (tests/*_test.mjs 가 아니므로 CI 단위 테스트에는 포함되지 않고, 필요할 때 수동 실행한다) */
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

const watchdog = setTimeout(() => { console.error('MOTION PROBE TIMEOUT (8m)'); process.exit(2); }, 8 * 60 * 1000);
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

const round = (v, n = 4) => (typeof v === 'number' ? +v.toFixed(n) : v);
const maxOf = (arr, f) => arr.reduce((m, s) => Math.max(m, Math.abs(f(s))), 0);
const minOf = (arr, f) => arr.reduce((m, s) => Math.min(m, f(s)), Infinity);
const maxVal = (arr, f) => arr.reduce((m, s) => Math.max(m, f(s)), -Infinity);
const rangeOf = (arr, f) => (arr.length ? round(maxVal(arr, f) - minOf(arr, f)) : null);

const t0 = Date.now();
const log = (m) => console.log(`[motion-probe] ${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);
const R = { ok: false, checks: {}, detail: {}, pageErrors: [], consoleErrors: [], requestFailed: [] };
const check = (name, cond, detail) => { R.checks[name] = { pass: !!cond, detail: detail === undefined ? null : detail }; return !!cond; };
let browser;
try {
  browser = await launch();
  log('browser launched');
  const page = await browser.newPage({ viewport: { width: Number(process.env.PROBE_W || 640), height: Number(process.env.PROBE_H || 400) } });
  page.on('pageerror', (e) => R.pageErrors.push(String(e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') R.consoleErrors.push(m.text().slice(0, 400)); });
  page.on('requestfailed', (r) => R.requestFailed.push(`${r.url().slice(0, 200)} ${r.failure()?.errorText || ''}`));
  page.on('crash', () => log('PAGE CRASH'));
  page.on('dialog', (d) => { log('DIALOG ' + d.type() + ' ' + d.message().slice(0, 80)); d.dismiss().catch(() => {}); });

  await page.goto(`${base}/index.html`, { waitUntil: 'load', timeout: 180000 });
  log('page loaded');
  await page.waitForFunction(() => window.__DEPT__ && typeof window.__DEPT__.state === 'function', null, { timeout: 180000 });
  log('__DEPT__ ready');
  await page.click('#quickStart', { timeout: 60000 });
  await page.waitForFunction(() => window.__DEPT__.state().phase === 'play', null, { timeout: 180000 });
  log('phase play');
  // 헤드리스 소프트웨어 렌더 부하 절감(모션 계산과는 무관) — 기본은 저사양 OFF 유지, PROBE_LOWSPEC=1 일 때만 켠다
  if (process.env.PROBE_LOWSPEC === '1') await page.evaluate(() => window.__DEPT__.lowSpec(true));
  await page.waitForTimeout(1200);

  const guard = (p, tag, ms = 30000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('guard timeout: ' + tag)), ms))]);
  const info = () => guard(page.evaluate(() => window.__DEPT__.motionInfo()), 'motionInfo');
  // 페이지 안 rAF 샘플러 — 매 프레임 motionInfo + 플레이어 좌표를 기록
  const recStart = () => guard(page.evaluate(() => {
    window.__mp = { on: true, out: [], t0: performance.now() };
    const tick = () => {
      if (!window.__mp || !window.__mp.on) return;
      const i = window.__DEPT__.motionInfo();
      const p = window.__DEPT__.playerPos();
      i.t = Math.round(performance.now() - window.__mp.t0);
      i.px = p.x; i.pz = p.z;
      window.__mp.out.push(i);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return true;
  }), 'recStart');
  const recStop = () => guard(page.evaluate(() => { window.__mp.on = false; const o = window.__mp.out; window.__mp.out = []; return o; }), 'recStop');
  // 녹화 시작 후 fromMs 이후(정상 상태) 샘플만
  const steady = (arr, fromMs) => arr.filter((s) => s.t >= fromMs);
  const speedOf = (arr) => {
    if (arr.length < 2) return null;
    const a = arr[0], b = arr[arr.length - 1], dt = (b.t - a.t) / 1000;
    return dt > 0 ? round(Math.hypot(b.px - a.px, b.pz - a.pz) / dt, 2) : null;
  };

  /* ── 0) 기준 상태 ── */
  const idle0 = await info();
  R.detail.idleBaseline = { fov: idle0.fov, camFov: idle0.camFov, camY: idle0.camY, bobY: idle0.bobY, bobX: idle0.bobX, eyeCur: idle0.eyeCur, allowed: idle0.allowed, shakeOn: idle0.shakeOn, reducedMotion: idle0.reducedMotion, settingMotion: idle0.settingMotion };
  check('baseline_fov70_idle', idle0.fov === 70 && idle0.camFov === 70 && idle0.bobY === 0 && idle0.shakeOn === true && idle0.allowed === true, R.detail.idleBaseline);
  log('section 1) 걷기');

  /* ── 1) 걷기 (KeyW) ── */
  await recStart();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1900);
  await page.keyboard.up('KeyW');
  const walkAll = await recStop();
  const walk = steady(walkAll, 450);
  const walkStat = { frames: walk.length, camYRange: rangeOf(walk, (s) => s.camY), camXRange: rangeOf(walk, (s) => s.camX), bobYMax: round(maxOf(walk, (s) => s.bobY)), bobXMax: round(maxOf(walk, (s) => s.bobX)), rollMax: round(maxOf(walk, (s) => s.roll), 5), camFovMin: round(minOf(walk, (s) => s.camFov), 2), camFovMax: round(maxVal(walk, (s) => s.camFov), 2), speed: speedOf(walk) };
  R.detail.walk = walkStat;
  check('walk_headbob_vertical', walkStat.camYRange >= 0.010 && walkStat.camYRange <= 0.034 && walkStat.bobYMax > 0.006, { camYRange: walkStat.camYRange, bobYMax: walkStat.bobYMax });
  check('walk_headbob_horizontal', walkStat.camXRange >= 0.003 && walkStat.camXRange <= 0.020 && walkStat.bobXMax > 0.002, { camXRange: walkStat.camXRange, bobXMax: walkStat.bobXMax });
  check('walk_fov_stays_70', Math.abs(walkStat.camFovMax - 70) < 0.01 && Math.abs(walkStat.camFovMin - 70) < 0.01, { min: walkStat.camFovMin, max: walkStat.camFovMax });

  /* ── 1b) 정지 → 헤드밥 0 복귀 ── */
  await page.waitForTimeout(600);
  const idle1 = await info();
  R.detail.stop = { bobY: idle1.bobY, bobX: idle1.bobX, moveK: idle1.moveK, camFov: idle1.camFov };
  check('stop_settles_zero', Math.abs(idle1.bobY) < 0.0005 && Math.abs(idle1.bobX) < 0.0005 && idle1.moveK === 0 && Math.abs(idle1.camFov - 70) < 0.01, R.detail.stop);
  log('section 2) 달리기');

  /* ── 2) 달리기 (ShiftLeft + KeyW) ── */
  await recStart();
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2400);
  const runAll = await recStop();
  await page.keyboard.up('ShiftLeft');
  const run = steady(runAll, 1100);
  const runStat = { frames: run.length, fovAt: runAll.filter((_, i) => i % Math.max(1, Math.floor(runAll.length / 8)) === 0).map((s) => `${s.t}ms:${round(s.camFov, 2)}`), camYRange: rangeOf(run, (s) => s.camY), bobYMax: round(maxOf(run, (s) => s.bobY)), bobXMax: round(maxOf(run, (s) => s.bobX)), rollMax: round(maxOf(run, (s) => s.roll), 5), camFovMin: round(minOf(run, (s) => s.camFov), 3), camFovMax: round(maxVal(run, (s) => s.camFov), 3), speed: speedOf(run) };
  R.detail.sprint = runStat;
  check('sprint_fov_expands', runStat.camFovMax >= 77.0 && runStat.camFovMax <= 77.6, { fovMax: runStat.camFovMax, ramp: runStat.fovAt });
  check('sprint_headbob_bigger', runStat.camYRange > walkStat.camYRange * 1.2 && runStat.bobYMax > walkStat.bobYMax * 1.25, { walkCamYRange: walkStat.camYRange, runCamYRange: runStat.camYRange, walkBobYMax: walkStat.bobYMax, runBobYMax: runStat.bobYMax });
  check('sprint_lateral_bigger', runStat.bobXMax > walkStat.bobXMax * 1.2, { walk: walkStat.bobXMax, run: runStat.bobXMax });
  check('sprint_speed_faster', walkStat.speed > 2.0 && runStat.speed > walkStat.speed * 1.25, { walk: walkStat.speed, sprint: runStat.speed });
  log('section 3) Shift 해제 → FOV 복귀');

  /* ── 3) Shift 해제 → FOV 70 복귀 (KeyW 유지) ── */
  await page.waitForTimeout(1600);
  const afterRun = await info();
  R.detail.fovReturn = { camFov: afterRun.camFov, moving: afterRun.moving, sprint: afterRun.sprint };
  check('fov_returns_70', Math.abs(afterRun.camFov - 70) < 0.02, R.detail.fovReturn);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(500);
  log('section 4) 앉기');

  /* ── 4) 앉기(C) ease ── */
  const stand = await info();
  await recStart();
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(900);
  const crouchAll = await recStop();
  const crouched = await info();
  const eyeSeq = crouchAll.map((s) => round(s.eyeCur, 3));
  const firstEye = eyeSeq.find((v) => v < stand.eyeCur - 0.0005);
  const firstDrop = firstEye === undefined ? 0 : round(stand.eyeCur - firstEye, 3);
  const crouchDrop = round(crouched.camY - stand.camY, 3);
  R.detail.crouch = { standEye: stand.eyeCur, standCamY: stand.camY, firstDrop, eyeSeq: eyeSeq.filter((_, i) => i % Math.max(1, Math.floor(eyeSeq.length / 10)) === 0 || i < 3), crouchedEye: crouched.eyeCur, crouchedCamY: crouched.camY, camYDrop: crouchDrop, frames: crouchAll.length };
  check('crouch_eases_down', crouchAll.length >= 2 && firstDrop > 0 && firstDrop < 0.35 && Math.abs(crouched.eyeCur - 0.90) < 0.02 && crouchDrop < -0.55, { firstDrop, finalEye: crouched.eyeCur, camYDrop: crouchDrop, frames: crouchAll.length });
  await recStart();
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(900);
  const riseAll = await recStop();
  const risen = await info();
  const riseEye = riseAll.map((s) => round(s.eyeCur, 3));
  R.detail.standBack = { eyeSeq: riseEye.filter((_, i) => i % Math.max(1, Math.floor(riseEye.length / 10)) === 0 || i < 3), finalEye: risen.eyeCur, camY: risen.camY, standCamY: stand.camY };
  check('stand_eases_up', riseAll.length >= 2 && riseEye[0] < 1.55 && Math.abs(risen.eyeCur - 1.63) < 0.02 && Math.abs(risen.camY - stand.camY) < 0.03, { firstEye: riseEye[0], finalEye: risen.eyeCur });
  log('section 5) 점프 + 착지');

  /* ── 5) 점프(Space) + 착지 쿠션 ── */
  await page.waitForTimeout(300);
  const groundCamY = (await info()).camY;
  await recStart();
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500);
  const jumpAll = await recStop();
  const maxJumpY = round(maxVal(jumpAll, (s) => s.jumpY));
  const minDip = round(minOf(jumpAll, (s) => s.dip));
  const maxDipAfter = round(maxVal(jumpAll, (s) => s.dip));
  const dipFrames = jumpAll.filter((s) => s.dip < -0.005).length;
  const landed = jumpAll[jumpAll.length - 1];
  R.detail.jump = { groundCamY, maxJumpY, maxCamY: round(maxVal(jumpAll, (s) => s.camY)), minDip, maxDipAfter, dipFrames, lastLandImpact: landed.lastLandImpact, peakDip: landed.peakDip, finalDip: landed.dip, finalGrounded: landed.grounded, frames: jumpAll.length };
  check('jump_rises', maxJumpY >= 0.5, { maxJumpY });
  check('landing_dip_scales_with_fall', minDip <= -0.025 && minDip >= -0.075 && Math.abs(landed.lastLandImpact) >= 4.0 && Math.abs(landed.lastLandImpact) <= 4.8 && dipFrames >= 2, { minDip, impact: landed.lastLandImpact, dipFrames });
  check('landing_recovers_no_overshoot', maxDipAfter <= 0.0001 && Math.abs(landed.dip) < 0.001 && landed.grounded === true, { maxDipAfter, finalDip: landed.dip });
  log('section 6) 태블릿 게이트');

  /* ── 6) 안전장치 — 달리는 중 태블릿(Tab) 열림 → 헤드밥·FOV 0 고정 ── */
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  await page.waitForTimeout(1300);
  const beforeTab = await info();
  await page.keyboard.press('Tab');
  await page.waitForTimeout(600);
  const tabletOn = await info();
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1300);
  const afterTab = await info();
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  R.detail.tabletGate = { before: { phase: beforeTab.phase, camFov: beforeTab.camFov, allowed: beforeTab.allowed }, tablet: { phase: tabletOn.phase, allowed: tabletOn.allowed, fov: tabletOn.fov, camFov: tabletOn.camFov, camY: tabletOn.camY, bobY: tabletOn.bobY, bobX: tabletOn.bobX }, after: { phase: afterTab.phase, allowed: afterTab.allowed, moving: afterTab.moving, camFov: afterTab.camFov } };
  check('tablet_gate_zero', beforeTab.phase === 'play' && beforeTab.camFov > 74 && tabletOn.phase === 'tablet' && tabletOn.allowed === false && tabletOn.camFov === 70 && tabletOn.bobY === 0 && tabletOn.bobX === 0, R.detail.tabletGate.tablet);
  check('tablet_close_resumes', afterTab.phase === 'play' && afterTab.allowed === true && afterTab.moving === true && afterTab.camFov > 72, R.detail.tabletGate.after);
  await page.waitForTimeout(700);
  log('section 7) 엘리베이터 게이트');

  /* ── 7) 안전장치 — 층 선택 패널(엘리베이터) · 이동 직후 · 카 내부 ── */
  const elev = await guard(page.evaluate(() => {
    const D = window.__DEPT__;
    D.setMoney(999999); D.unlockFloor('2F'); D.buy('elevator');
    const st = D.state();
    D.elevator();
    const fp = document.getElementById('floorPicker');
    return { phase: st.phase, pickerOpen: !!fp && !fp.classList.contains('hidden'), elevator: st.transport ? st.transport.elevator : undefined };
  }), 'elevator open');
  await page.waitForTimeout(250);
  const pickerOn = await info();
  R.detail.elevatorGate = { open: elev, pickerOpen: { allowed: pickerOn.allowed, camFov: pickerOn.camFov, bobY: pickerOn.bobY } };
  check('floorPicker_gate_zero', elev.pickerOpen === true && pickerOn.allowed === false && pickerOn.camFov === 70 && pickerOn.bobY === 0, R.detail.elevatorGate.pickerOpen);
  await guard(page.evaluate(() => { const b = document.querySelector('#floorPicker button[data-floor="2F"]'); if (b) b.click(); return true; }), 'pick 2F');
  await page.waitForTimeout(40);
  const ride = await info();
  await page.waitForTimeout(900);
  const ridden = await info();
  R.detail.elevatorGate.ride = { at40ms: { allowed: ride.allowed, camFov: ride.camFov, bobY: ride.bobY, jumpY: ride.jumpY }, at940ms: { allowed: ridden.allowed, camFov: ridden.camFov } };
  check('elevator_ride_gate_zero', ride.allowed === false && ride.bobY === 0 && ride.camFov === 70 && ridden.allowed === true, R.detail.elevatorGate.ride);
  await guard(page.evaluate(() => window.__DEPT__.tp(-17.49, -2.5, 1)), 'tp cab');
  await page.waitForTimeout(250);
  const cab = await info();
  await guard(page.evaluate(() => window.__DEPT__.gotoFloor('1F')), 'goto 1F');
  await page.waitForTimeout(900);
  const back = await info();
  R.detail.elevatorGate.cab = { allowedInCab: cab.allowed, camFov: cab.camFov, bobY: cab.bobY, backAllowed: back.allowed };
  check('elevator_cab_gate_zero', cab.allowed === false && cab.camFov === 70 && cab.bobY === 0, R.detail.elevatorGate.cab);
  check('back_to_play_allowed', back.allowed === true && back.phase === 'play', { allowed: back.allowed, phase: back.phase });
  log('section 8) 카메라 흔들림 OFF');

  /* ── 8) 안전장치 — 카메라 흔들림 OFF(설정 · reduced-motion 동등) ── */
  await guard(page.evaluate(() => window.__DEPT__.setSetting('motion', false)), 'motion off');
  await recStart();
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  const offAll = await recStop();
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
  const off = steady(offAll, 300);
  const offStat = { frames: off.length, camFovMin: round(minOf(off, (s) => s.camFov), 3), camFovMax: round(maxVal(off, (s) => s.camFov), 3), bobYMax: round(maxOf(off, (s) => s.bobY)), bobXMax: round(maxOf(off, (s) => s.bobX)), shakeOn: off[0] && off[0].shakeOn, moving: off[off.length - 1] && off[off.length - 1].moving };
  await guard(page.evaluate(() => window.__DEPT__.setSetting('motion', true)), 'motion on');
  await page.waitForTimeout(400);
  const onAgain = await info();
  R.detail.shakeOff = { ...offStat, reEnabled: onAgain.shakeOn, toggleExists: await page.evaluate(() => !!document.getElementById('motionToggle')) };
  check('setting_off_zeroes_motion', offStat.shakeOn === false && offStat.camFovMax === 70 && offStat.bobYMax === 0 && offStat.bobXMax === 0 && onAgain.shakeOn === true, R.detail.shakeOff);
  check('setting_toggle_ui', R.detail.shakeOff.toggleExists, {});
  log('section 9) 성능 스냅샷');

  /* ── 9) draw call 참고값 ── */
  R.detail.perf = await guard(page.evaluate(() => { const p = window.__DEPT__.perf(); return { calls: p.calls, tris: p.tris, meshes: p.meshes, materials: p.materials, programs: p.programs }; }), 'perf');
  R.detail.viewport = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight, quality: window.__DEPT__.settings().quality, lowSpec: window.__DEPT__.lowSpec() }));

  R.ok = Object.values(R.checks).every((c) => c.pass) && R.pageErrors.length === 0;
} catch (err) {
  console.log('[motion-probe] ERROR ' + String(err && err.message ? err.message : err).slice(0, 600));
  R.detail.error = String(err && err.stack ? err.stack : err).slice(0, 1200);
} finally {
  try { if (browser) await browser.close(); } catch (err) {}
  server.close();
}
R.seconds = +((Date.now() - t0) / 1000).toFixed(1);
console.log(`[motion-probe] ok=${R.ok} seconds=${R.seconds} checks=${Object.keys(R.checks).length} failed=${Object.entries(R.checks).filter(([, c]) => !c.pass).map(([k]) => k).join(',') || 'none'}`);
for (const [k, c] of Object.entries(R.checks)) console.log(`[motion-probe] ${c.pass ? 'PASS' : 'FAIL'} ${k} ${JSON.stringify(c.detail)}`);
console.log(`[motion-probe] detail=${JSON.stringify(R.detail)}`);
if (R.pageErrors.length) console.log(`[motion-probe] pageErrors(${R.pageErrors.length})=${JSON.stringify(R.pageErrors.slice(0, 5))}`);
if (R.consoleErrors.length) console.log(`[motion-probe] consoleErrors(${R.consoleErrors.length})=${JSON.stringify(R.consoleErrors.slice(0, 5))}`);
if (R.requestFailed.length) console.log(`[motion-probe] requestFailed(${R.requestFailed.length})=${JSON.stringify(R.requestFailed.slice(0, 5))}`);
process.exit(R.ok ? 0 : 1);
