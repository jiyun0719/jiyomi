/* MGD-PLAYER-MOTION-001 단위 검증 — feat/player-motion-1p-20270101 (2027-01-01)
   대상: js/player_motion.js (순수 모션 계산) + js/game.js · index.html 연결부
   · 걷기/달리기 헤드밥 8자 궤적 · 달리기 FOV +7.5° lerp · 앉기 ease(0.90↔1.63) · 착지 스프링 쿠션(낙하 속도 비례)
   · 안전장치: allowed=false(엘리베이터·UI·배치) → 헤드밥/FOV 0 고정 · shakeOn=false(reduced-motion·설정 OFF) → 0
   · 추가 draw call 0: player_motion.js 는 THREE/DOM/scene 비의존, game.js 는 카메라 값만 바꾼다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const M = await import(url.pathToFileURL(path.join(jsDir, 'player_motion.js')).href);
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const motionSrc = fs.readFileSync(path.join(jsDir, 'player_motion.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const r4 = (v) => +v.toFixed(4);
const ok = (name, cond, detail) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); assert.ok(cond, name + (detail ? ' — ' + detail : '')); };

test('T1. MOTION 상수 — 기본 FOV 70 · 달리기 +7.5°(7~8° 범위) · 앉기 0.90/1.63 · 착지 침하 상한 7.5cm', () => {
  assert.equal(M.MOTION.BASE_FOV, 70);
  assert.ok(M.MOTION.SPRINT_FOV_ADD >= 7 && M.MOTION.SPRINT_FOV_ADD <= 8, 'FOV 확장 +7~8°');
  assert.equal(M.MOTION.STAND_EYE, 1.63);
  assert.equal(M.MOTION.CROUCH_EYE, 0.90);
  assert.ok(M.MOTION.LAND_MAX_DIP <= 0.08, '최대 침하 절제(≤8cm)');
  assert.ok(M.MOTION.WALK_AMP_Y < M.MOTION.SPRINT_AMP_Y && M.MOTION.WALK_AMP_X < M.MOTION.SPRINT_AMP_X, '달리기 진폭 > 걷기 진폭');
  ok('T1_constants', true, `FOV +${M.MOTION.SPRINT_FOV_ADD}° · bobY ${M.MOTION.WALK_AMP_Y}→${M.MOTION.SPRINT_AMP_Y}m · bobX ${M.MOTION.WALK_AMP_X}→${M.MOTION.SPRINT_AMP_X}m`);
});

test('T2. damp() — 프레임레이트 무관 지수 감쇠 (1스텝 1/30 == 30스텝 1/900)', () => {
  const a = M.damp(1.63, 0.90, 11, 1 / 30);
  let b = 1.63;
  for (let i = 0; i < 30; i++) b = M.damp(b, 0.90, 11, 1 / 900);
  assert.ok(Math.abs(a - b) < 1e-9, `dt 분할 일치 ${a} vs ${b}`);
  assert.ok(a < 1.63 && a > 0.90, '한 프레임에 스냅되지 않는다');
  assert.equal(M.damp(1.2, 0.9, 11, 0), 1.2, 'dt=0 이면 변화 없음');
  ok('T2_damp', true, `1.63 → ${r4(a)} (1/30s)`);
});

test('T3. 앉기(C) ease — 즉시 스냅 없이 0.90m 로 하강·복귀, 바닥 하한 유지', () => {
  assert.equal(M.crouchEyeTarget(true), 0.90);
  assert.equal(M.crouchEyeTarget(false), 1.63);
  let eye = 1.63, minEye = 99, firstDrop = 0;
  for (let i = 0; i < 60; i++) { // 1초 하강
    eye = M.damp(eye, M.crouchEyeTarget(true), M.MOTION.CROUCH_RATE, 1 / 60);
    if (i === 0) firstDrop = 1.63 - eye;
    minEye = Math.min(minEye, eye);
  }
  assert.ok(firstDrop < 0.2, `첫 프레임 하강 ${r4(firstDrop)}m — 스냅 아님`);
  assert.ok(eye >= 0.90, '0.90 아래로 내려가지 않는다');
  assert.ok(Math.abs(eye - 0.90) < 0.002, `1초 뒤 0.90 수렴 (${r4(eye)})`);
  assert.ok(minEye >= 0.90);
  // 복귀
  for (let i = 0; i < 60; i++) eye = M.damp(eye, M.crouchEyeTarget(false), M.MOTION.CROUCH_RATE, 1 / 60);
  assert.ok(Math.abs(eye - 1.63) < 0.002, `1초 뒤 1.63 복귀 (${r4(eye)})`);
  ok('T3_crouch_ease', true, `첫 프레임 -${r4(firstDrop)}m → 1초 후 ${r4(eye)}m`);
});

test('T4. 발소리 템포 — 달리기 보폭 계수로 걸음 간격이 짧아진다', () => {
  const tWalk = M.stepStride(false, false) / 3.6, tSprint = M.stepStride(false, true) / 5.6, tCrouch = M.stepStride(true, false) / 1.9;
  assert.ok(tSprint < tWalk * 0.8, `달리기 간격 ${r4(tSprint)}s < 걷기 ${r4(tWalk)}s × 0.8`);
  assert.ok(tCrouch > tWalk, '앉아 걸으면 더 느린 템포');
  ok('T4_step_tempo', true, `걷기 ${r4(tWalk)}s/걸음 · 달리기 ${r4(tSprint)}s/걸음 · 앉기 ${r4(tCrouch)}s/걸음`);
});

test('T5. 달리기 FOV — lerp 로 70 → 77.5 확장, 멈추면 70 복귀 (최대 77.5 초과 없음)', () => {
  assert.equal(M.fovTarget(false, true), 70);
  assert.equal(M.fovTarget(true, true), 77.5);
  assert.equal(M.fovTarget(true, false), 70, '흔들림 OFF 면 FOV 확장 없음');
  const st = M.createMotionState();
  // 달리기 0.25초
  for (let i = 0; i < 15; i++) M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.25, allowed: true, shakeOn: true });
  const mid = st.fov;
  assert.ok(mid > 72 && mid < 77.4, `0.25초 중간값 ${r4(mid)} — 부드럽게 확장`);
  for (let i = 0; i < 90; i++) M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.25, allowed: true, shakeOn: true });
  assert.ok(Math.abs(st.fov - 77.5) < 0.011, `달리기 지속 → 77.5 수렴 (${r4(st.fov)})`);
  let peakFov = 0;
  for (let i = 0; i < 120; i++) { M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: false, walkPhase: i * 0.25, allowed: true, shakeOn: true }); peakFov = Math.max(peakFov, st.fov); }
  assert.ok(peakFov <= 77.5 + 1e-6, 'FOV 는 77.5 를 넘지 않는다');
  assert.ok(Math.abs(st.fov - 70) < 0.011, `걷기 복귀 → 70 (${r4(st.fov)})`);
  ok('T5_sprint_fov', true, `0.25s=${r4(mid)}° → 77.5° → 복귀 ${r4(st.fov)}°`);
});

test('T6. 걷기 헤드밥 — 8자 궤적(수평 1배·수직 2배 주기), 미세 진폭(수직 ±1.3cm·수평 ±0.6cm·롤 ±0.20°)', () => {
  const st = M.createMotionState();
  let ph = 0, maxY = 0, maxX = 0, maxR = 0, zcY = 0, zcX = 0, prevY = 0, prevX = 0;
  const dt = 1 / 120;
  for (let i = 0; i < 360; i++) { // 3초 걷기 (발소리 위상 = speed 3.6 × 2.4)
    ph += dt * 3.6 * 2.4;
    M.stepPlayerMotion(st, dt, { moving: true, sprint: false, walkPhase: ph, allowed: true, shakeOn: true });
    maxY = Math.max(maxY, Math.abs(st.bobY)); maxX = Math.max(maxX, Math.abs(st.bobX)); maxR = Math.max(maxR, Math.abs(st.roll));
    if (i > 60) { // 엔벨로프가 찬 뒤의 영점 교차 수
      if ((prevY < 0 && st.bobY >= 0) || (prevY > 0 && st.bobY <= 0)) zcY++;
      if ((prevX < 0 && st.bobX >= 0) || (prevX > 0 && st.bobX <= 0)) zcX++;
    }
    prevY = st.bobY; prevX = st.bobX;
  }
  assert.ok(Math.abs(maxY - 0.013) < 0.0012, `수직 진폭 ${r4(maxY)} ≈ 0.013m`);
  assert.ok(Math.abs(maxX - 0.006) < 0.0008, `수평 진폭 ${r4(maxX)} ≈ 0.006m`);
  assert.ok(Math.abs(maxR - 0.0035) < 0.0005, `롤 진폭 ${r4(maxR)} ≈ 0.0035rad`);
  assert.ok(zcY >= zcX * 1.8 && zcY <= zcX * 2.2, `수직 주기 = 수평의 2배 (영점 교차 수평 ${zcX} · 수직 ${zcY})`);
  // 정지하면 0.4초 안에 0 으로
  for (let i = 0; i < 24; i++) M.stepPlayerMotion(st, 1 / 60, { moving: false, sprint: false, walkPhase: ph, allowed: true, shakeOn: true });
  assert.equal(st.bobY, 0); assert.equal(st.bobX, 0); assert.equal(st.roll, 0);
  ok('T6_walk_bob', true, `maxY ${r4(maxY)}m · maxX ${r4(maxX)}m · roll ${r4(maxR)}rad · 영점교차 X${zcX}/Y${zcY}`);
});

test('T7. 달리기 헤드밥 — 걷기보다 진폭·주파수 증가 (수직 ±2.1cm·수평 ±1.1cm·롤 ±0.32°)', () => {
  const walk = M.createMotionState(), run = M.createMotionState();
  let phW = 0, phR = 0, maxYW = 0, maxYR = 0, maxXR = 0, zcR = 0, zcW = 0, pYW = 0, pYR = 0;
  const dt = 1 / 120;
  for (let i = 0; i < 360; i++) {
    phW += dt * 3.6 * 2.4; phR += dt * 5.6 * 2.4;   // 걷기 3.6 · 달리기 5.6 m/s (game.js updatePlayer 와 동일 식)
    M.stepPlayerMotion(walk, dt, { moving: true, sprint: false, walkPhase: phW, allowed: true, shakeOn: true });
    M.stepPlayerMotion(run, dt, { moving: true, sprint: true, walkPhase: phR, allowed: true, shakeOn: true });
    if (i > 60) {
      maxYW = Math.max(maxYW, Math.abs(walk.bobY)); maxYR = Math.max(maxYR, Math.abs(run.bobY)); maxXR = Math.max(maxXR, Math.abs(run.bobX));
      if ((pYR < 0 && run.bobY >= 0) || (pYR > 0 && run.bobY <= 0)) zcR++;
      if ((pYW < 0 && walk.bobY >= 0) || (pYW > 0 && walk.bobY <= 0)) zcW++;
    }
    pYW = walk.bobY; pYR = run.bobY;
  }
  assert.ok(Math.abs(maxYR - 0.021) < 0.0015, `달리기 수직 ${r4(maxYR)} ≈ 0.021m > 걷기 ${r4(maxYW)}`);
  assert.ok(Math.abs(maxXR - 0.011) < 0.0012, `달리기 수평 ${r4(maxXR)} ≈ 0.011m`);
  assert.ok(maxYR > maxYW * 1.4, '달리기 진폭 > 걷기 × 1.4');
  assert.ok(zcR > zcW * 1.25, `달리기 주파수↑ (걷기 ${zcW} → 달리기 ${zcR})`);
  ok('T7_sprint_bob', true, `수직 ${r4(maxYW)}→${r4(maxYR)}m · 수평 ${r4(maxXR)}m · 주기 ${zcW}→${zcR}`);
});

test('T8. 착지 쿠션 — 낙하 속도에 비례(만점 점프 4.4m/s ≈ 5cm 침하), 한 번 눌렸다 0.6초 내 복귀, 위로 솟지 않음', () => {
  const runLand = (impact, dt = 1 / 60, frames = 90) => {
    const st = M.createMotionState();
    const ret = M.landPlayerMotion(st, impact, true);
    let peak = 0, over = 0, settleAt = null;
    for (let i = 0; i < frames; i++) {
      M.stepPlayerMotion(st, dt, { moving: false, sprint: false, walkPhase: 0, allowed: true, shakeOn: true });
      peak = Math.min(peak, st.dip); over = Math.max(over, st.dip);
      if (settleAt === null && Math.abs(st.dip) < 0.001) settleAt = (i + 1) * dt;
    }
    return { ret, peak, over, settleAt, st };
  };
  const full = runLand(4.4), half = runLand(2.2), tiny = runLand(1.6), below = runLand(0.8), extreme = runLand(30);
  assert.ok(full.peak < -0.042 && full.peak > -0.06, `만점 점프(4.4m/s) 침하 ${r4(full.peak)}m (4.2~6cm)`);
  assert.ok(Math.abs(half.peak / full.peak - 0.5) < 0.03, `낙하 속도 비례(절반 속도 = 절반 침하): 4.4→${r4(full.peak)} / 2.2→${r4(half.peak)}`);
  assert.ok(Math.abs(tiny.peak) > Math.abs(half.peak) * 0.5 && Math.abs(tiny.peak) < Math.abs(half.peak), '1.6m/s < 2.2m/s');
  assert.equal(below.ret, 0, '1.2m/s 미만(계단 한 칸)은 쿠션 생략'); assert.equal(below.peak, 0);
  assert.ok(extreme.peak >= -M.MOTION.LAND_MAX_DIP - 1e-9, `과도 낙하도 상한 ${M.MOTION.LAND_MAX_DIP}m 준수 (${r4(extreme.peak)})`);
  assert.ok(full.over <= 0, '복귀 오버슈트로 눈높이가 위로 솟지 않는다');
  assert.ok(full.settleAt !== null && full.settleAt <= 0.6, `복귀 시간 ${full.settleAt}s (≤0.6s)`);
  assert.equal(full.st.dip, 0, '최종적으로 0 침하');
  // 프레임레이트 무관: 30fps vs 240fps 같은 곡선
  const f30 = runLand(4.4, 1 / 30, 45), f240 = runLand(4.4, 1 / 240, 360);
  assert.ok(Math.abs(f30.peak - f240.peak) < 0.0006, `30fps ${r4(f30.peak)} vs 240fps ${r4(f240.peak)}`);
  ok('T8_landing_dip', true, `4.4m/s → ${r4(full.peak)}m · 2.2m/s → ${r4(half.peak)}m · 1.6m/s → ${r4(tiny.peak)}m · 복귀 ${full.settleAt}s`);
});

test('T9. 안전장치 — allowed=false(엘리베이터·UI·배치) / shakeOn=false(reduced-motion·설정 OFF) 이면 헤드밥·FOV·쿠션 0', () => {
  // allowed=false: 달리는 중이어도 헤드밥·FOV 0 고정
  const st = M.createMotionState();
  for (let i = 0; i < 60; i++) M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.5, allowed: true, shakeOn: true });
  assert.ok(st.fov > 76 && Math.abs(st.bobY) > 0.001, '사전조건: 달리기 중');
  M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: 9, allowed: false, shakeOn: true });
  assert.equal(st.bobY, 0); assert.equal(st.bobX, 0); assert.equal(st.roll, 0); assert.equal(st.fov, 70, 'allowed=false → 즉시 0 고정');
  for (let i = 0; i < 30; i++) M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.5, allowed: false, shakeOn: true });
  assert.equal(st.fov, 70); assert.equal(st.bobY, 0); assert.equal(st.moveK, 0);
  // 허용 복귀 후 다시 차오른다
  for (let i = 0; i < 60; i++) M.stepPlayerMotion(st, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.5, allowed: true, shakeOn: true });
  assert.ok(st.fov > 76, 'allowed 복귀 → FOV 확장 재개');
  // shakeOn=false: 헤드밥·FOV·착지 쿠션 모두 0
  const st2 = M.createMotionState();
  assert.equal(M.landPlayerMotion(st2, 4.4, false), 0, '흔들림 OFF → 착지 임펄스 0');
  for (let i = 0; i < 120; i++) M.stepPlayerMotion(st2, 1 / 60, { moving: true, sprint: true, walkPhase: i * 0.5, allowed: true, shakeOn: false });
  assert.equal(st2.bobY, 0); assert.equal(st2.bobX, 0); assert.equal(st2.roll, 0); assert.equal(st2.fov, 70); assert.equal(st2.dip, 0);
  // calmMotion
  const st3 = M.createMotionState(); st3.bobY = 0.02; st3.fov = 77; st3.dip = -0.05; M.calmMotion(st3);
  assert.equal(st3.bobY, 0); assert.equal(st3.fov, 70); assert.equal(st3.dip, 0);
  ok('T9_gating', true, 'allowed=false → bob/fov 0 고정 · shakeOn=false → 전부 0');
});

test('T10. 수평 흔들림 방향 — 카메라 오른쪽 벡터(cos yaw, -sin yaw), yaw=0 에서 +x', () => {
  const st = M.createMotionState(); st.bobX = 0.006;
  assert.deepEqual(M.bobOffsetWorld(st, 0).x, 0.006);
  assert.ok(Math.abs(M.bobOffsetWorld(st, 0).z) < 1e-12);
  const r = M.bobOffsetWorld(st, Math.PI / 2);
  assert.ok(Math.abs(r.x) < 1e-9 && Math.abs(r.z + 0.006) < 1e-9, 'yaw 90°(서쪽) → 오른쪽은 북쪽(-z)');
  ok('T10_bob_vector', true, '구면 방향 일치');
});

test('T11. game.js 연결부 — updatePlayer/applyFirstPersonCamera/gotoFloor/설정/안전장치', () => {
  assert.match(gameSrc, /import \{ MOTION, damp, crouchEyeTarget, stepStride, createMotionState, calmMotion, landPlayerMotion, stepPlayerMotion, bobOffsetWorld \} from '\.\/player_motion\.js';/);
  assert.match(gameSrc, /motion: createMotionState\(\),/);
  // updatePlayer: 앉기 ease · 발소리 · 착지 임펄스 · 모션 스텝
  assert.match(gameSrc, /player\.eyeCur = player\.eyeCur === undefined \? MOTION\.STAND_EYE : damp\(player\.eyeCur, eyeTarget, MOTION\.CROUCH_RATE, dt\);/);
  assert.match(gameSrc, /if \(player\.stepAcc > stepStride\(player\.crouch, sprint\)\) \{ player\.stepAcc = 0; audio\.step\(\); \}/);
  assert.match(gameSrc, /const impact = -player\.vy;\s*\/\/ 착지 직전 낙하 속도/);
  assert.match(gameSrc, /landPlayerMotion\(player\.motion, impact, motionShakeOn\(\) && playerMotionAllowed\(\)\);/);
  assert.match(gameSrc, /stepPlayerMotion\(player\.motion, dt, \{\s*moving, sprint, walkPhase: player\.walkPhase,\s*allowed: playerMotionAllowed\(\), shakeOn: motionShakeOn\(\),\s*\}\);/);
  assert.match(gameSrc, /player\.bob = player\.motion\.bobY;/);
  // 1인칭 카메라: dip + 수평 bob + 롤 + FOV 반영
  assert.match(gameSrc, /let cy = baseY \+ eyeOff \+ player\.bob \+ player\.jumpY \+ \(player\.motion \? player\.motion\.dip : 0\);/);
  assert.match(gameSrc, /const o = bobOffsetWorld\(player\.motion, player\.yaw\); cx \+= o\.x; cz \+= o\.z;/);
  assert.match(gameSrc, /camera\.rotation\.z = player\.motion \? player\.motion\.roll : 0;/);
  assert.match(gameSrc, /const f = player\.motion \? player\.motion\.fov : MOTION\.BASE_FOV;\s*if \(Math\.abs\(camera\.fov - f\) > 0\.001\) \{ camera\.fov = f; camera\.updateProjectionMatrix\(\); \}/);
  // 3인칭: FOV 기본값 복귀
  assert.match(gameSrc, /if \(Math\.abs\(camera\.fov - MOTION\.BASE_FOV\) > 0\.001\) \{ camera\.fov = MOTION\.BASE_FOV; camera\.updateProjectionMatrix\(\); \}/);
  // 안전장치
  assert.match(gameSrc, /function motionShakeOn\(\) \{ return settings\.motion !== false && !reducedMotion; \}/);
  assert.match(gameSrc, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(gameSrc, /function playerMotionAllowed\(\) \{/);
  for (const g of ["G.phase !== 'play' || G.placing || PF.active", 'player.third', "fp.classList.contains('hidden')", "sp.classList.contains('hidden')", 'G.elevRideUntil', 'inElevatorCab(player.pos.x, player.pos.z)']) {
    assert.ok(gameSrc.includes(g), 'playerMotionAllowed 게이트: ' + g);
  }
  assert.match(gameSrc, /G\.elevRideUntil = performance\.now\(\) \+ 420;/);
  assert.match(gameSrc, /calmMotion\(player\.motion\); player\.bob = 0;/);
  // 설정 토글
  assert.match(gameSrc, /motion: !reducedMotion, lang:/);
  assert.match(gameSrc, /const mtn = \$\('motionToggle'\);/);
  assert.match(gameSrc, /\$\('motionToggle'\)\?\.addEventListener\('change', \(e\) => \{ settings\.motion = !!e\.target\.checked; saveSettings\(\); \}\);/);
  assert.match(htmlSrc, /<input id="motionToggle" type="checkbox" checked \/>/);
  // 실측 API
  assert.match(gameSrc, /motionInfo\(\) \{/);
  ok('T11_wiring', true, 'game.js · index.html 연결 확인');
});

test('T12. 추가 draw call 0 — player_motion.js 는 THREE·scene·DOM 비의존 (숫자 계산만)', () => {
  const motionCode = motionSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');   // 주석 제외한 코드만
  assert.equal(/THREE|scene\b|document\.|window\.|Mesh|Material|Geometry|Texture/.test(motionCode), false, 'player_motion.js 에 렌더 객체 없음');
  // game.js: 모션 때문에 새로 만든 지오메트리/메시/재질 없음 — player_motion 관련 줄에 THREE. 생성자 없음
  const lines = gameSrc.split('\n').filter((l) => /player\.motion|motionShakeOn|playerMotionAllowed|bobOffsetWorld|stepPlayerMotion|landPlayerMotion|calmMotion|MOTION\./.test(l));
  assert.ok(lines.length >= 12, `모션 관련 줄 ${lines.length}개`);
  for (const l of lines) assert.equal(/new THREE\.|new Mesh|\.add\(|drawCall/.test(l), false, '렌더 객체 생성 없음: ' + l.trim().slice(0, 80));
  ok('T12_zero_drawcall', true, `모션 관련 ${lines.length}줄 — 새 메시/재질/조명 0`);
});
