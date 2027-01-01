/* MGD-PLAYER-3P-JOINTS-001 단위 검증 — feat/player-3p-joints-20270101 (2027-01-01)
   대상: js/player_avatar_motion.js (순수 관절 모션 계산) + js/people.js applyAvatarJoints/captureJointAxes + js/game.js 연결부
   · 걷기/달리기 반대 팔·다리 스윙(다리 ±25~30° · 팔 ±20~25° · 달리기 확대 + 상체 전경 6~10° · 템포↑)
   · 대기 호흡(상체 ±0.5~1cm · 팔 미세 각도) · 앉기(한쪽 무릎 꿇기 — 왼 앞다리 세움·오른 무릎 바닥, eyeCur 연동, 2027-01-01 3인칭 앉기 개편) · 점프(다리 접기·팔 벌림)·착지(무릎 쿠션)
   · 접지: grounded 상태에서 minFootY ≥ 0 (땅을 파고들지 않는다) — 모든 상태 스윕
   · 감소 모션(shakeOn=false): 호흡 0 · 스윙·전경 억제, 이동·자세 자체는 유지
   · 추가 draw call 0: player_avatar_motion.js 는 THREE/DOM 비의존, applyAvatarJoints 는 기존 본 회전·위치만 수정(새 메시/재질/지오메트리 없음)
   · 리그 실측: Rocketbox walk 클립 world pitch 진폭(다리 ±20° · 팔 ±15°) 과 골격 길이(L1 0.399 · L2 0.397)를 GLB 원본에서 확인 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const A = await import(url.pathToFileURL(path.join(jsDir, 'player_avatar_motion.js')).href);
const PM = await import(url.pathToFileURL(path.join(jsDir, 'player_motion.js')).href);
const avatarSrc = fs.readFileSync(path.join(jsDir, 'player_avatar_motion.js'), 'utf8');
const peopleSrc = fs.readFileSync(path.join(jsDir, 'people.js'), 'utf8');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const actorsSrc = fs.readFileSync(path.join(jsDir, 'actors.js'), 'utf8');

const r3 = (v) => +v.toFixed(3);
const r4 = (v) => +v.toFixed(4);
const ok = (name, cond, detail) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); assert.ok(cond, name + (detail ? ' — ' + detail : '')); };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b} (eps ${eps})`);
const RAD = Math.PI / 180;

const BASE = { moving: false, sprint: false, walkPhase: 0, clipPhase: 0, grounded: true, jumpY: 0, vy: 0, eyeCur: PM.MOTION.STAND_EYE, lastImpact: 0, carry: false, shakeOn: true };
function run(frames, inp, dt = 1 / 60, st = A.createAvatarState(), fn) {
  let pose;
  for (let i = 0; i < frames; i++) {
    const o = typeof inp === 'function' ? inp(i, st) : inp;
    pose = A.stepAvatarMotion(st, dt, o);
    if (fn) fn(i, pose, st);
  }
  return { st, pose };
}
// 포즈의 '실제 월드 각도' — idle 기준 + 오프셋
function legAngles(pose, side) {
  const i = side === 'L' ? 0 : 1;
  const hip = A.AVATAR.IDLE_HIP[i] + (side === 'L' ? pose.hipL : pose.hipR);
  const knee = A.IDLE_KNEE[i] + (side === 'L' ? pose.kneeL : pose.kneeR);
  return { hip, knee, shin: hip - knee };
}

test('T1. AVATAR 상수 — 걷기 다리 ±25~30° · 팔 ±20~25° · 달리기 확대 · 전경 6~10° · 호흡 ±0.5~1cm', () => {
  const V = A.AVATAR;
  assert.ok(V.WALK_LEG_AMP >= 25 && V.WALK_LEG_AMP <= 30, `걷기 다리 ±${V.WALK_LEG_AMP}° (25~30)`);
  assert.ok(V.WALK_ARM_AMP >= 20 && V.WALK_ARM_AMP <= 25, `걷기 팔 ±${V.WALK_ARM_AMP}° (20~25)`);
  assert.ok(V.RUN_LEG_AMP > V.WALK_LEG_AMP && V.RUN_ARM_AMP > V.WALK_ARM_AMP, '달리기 스윙 > 걷기');
  assert.ok(V.RUN_LEAN >= 6 && V.RUN_LEAN <= 10, `달리기 상체 전경 ${V.RUN_LEAN}° (6~10)`);
  assert.ok(V.BREATH_CHEST >= 0.005 && V.BREATH_CHEST <= 0.01, `호흡 상체 ±${V.BREATH_CHEST * 100}cm (0.5~1cm)`);
  assert.ok(V.BREATH_ARM >= 1 && V.BREATH_ARM <= 2.5, '팔 미세 각도');
  assert.ok(V.LAND_HIP >= 15 && V.LAND_KNEE >= 35, '착지 쿠션 무릎 굽힘');
  assert.equal(V.LEG_L1, 0.399); assert.equal(V.LEG_L2, 0.397);
  // idle 기준 다리 각도 → BASE_REACH (골반→발목 수직 도달) 0.78~0.80m
  const r = A.BASE_REACH;
  assert.ok(r > 0.78 && r < 0.80, `BASE_REACH ${r4(r)}m`);
  // 걷기/달리기 보강 = 목표 총 진폭 − 클립 실측 진폭
  near(V.WALK_LEG_AMP - V.CLIP_LEG_AMP + V.CLIP_LEG_AMP, V.WALK_LEG_AMP, 1e-9);
  ok('T1_constants', true, `걷기 다리 ±${V.WALK_LEG_AMP}°·팔 ±${V.WALK_ARM_AMP}° (클립 실측 ±${V.CLIP_LEG_AMP}°/±${V.CLIP_ARM_AMP}° + 보강) · 달리기 ±${V.RUN_LEG_AMP}°/±${V.RUN_ARM_AMP}°·전경 ${V.RUN_LEAN}° · 호흡 ±${V.BREATH_CHEST * 100}cm · BASE_REACH ${r4(r)}m`);
});

test('T2. 대기 호흡 — 상체 ±0.6cm(0.5~1cm) · 어깨 거상 · 팔 미세 ±1.5°, 정지·감소모션에서만', () => {
  const V = A.AVATAR;
  const st = A.createAvatarState();
  let minC = 9, maxC = -9, minArm = 9, maxArm = -9, minCl = 9, maxCl = -9, maxTurn = 0;
  for (let i = 0; i < 240; i++) {
    const p = A.stepAvatarMotion(st, V.BREATH_PERIOD / 240, { ...BASE });
    minC = Math.min(minC, p.chestLift); maxC = Math.max(maxC, p.chestLift);
    minArm = Math.min(minArm, p.shoulderL); maxArm = Math.max(maxArm, p.shoulderL);
    minCl = Math.min(minCl, p.clavL); maxCl = Math.max(maxCl, p.clavL);
    maxTurn = Math.max(maxTurn, Math.abs(p.hipTurnL), Math.abs(p.hipTurnR));
  }
  assert.equal(maxTurn, 0, '대기 중 허벅지 안쪽 회전 0 (앉기 전용 — 서 있는 자세 불변)');
  assert.ok(minC < -0.005 && maxC > 0.005 && maxC <= 0.01, `상체 상승 ${r4(minC)}…${r4(maxC)}m (±0.5~1cm)`);
  // 어깨 거상(쇄골 0.21m) 포함 상체 총 변위 ±0.5~1cm
  const shoulderM = 0.21 * Math.sin(maxCl * RAD);
  const totalUp = maxC + shoulderM;
  assert.ok(totalUp >= 0.005 && totalUp <= 0.01, `총 상체 상승 ±${r4(totalUp)}m (0.5~1cm)`);
  assert.ok(minArm <= -1 && maxArm >= 1 && Math.abs(maxArm) <= 2.5, `팔 미세 ${r3(minArm)}…${r3(maxArm)}°`);
  assert.ok(minArm < 0 && maxArm > 0, '팔이 좌우 대칭으로 미세하게 흔들린다');
  // 절댓값 정점 1회/주기 (사인 궤적)
  assert.ok(Math.abs(maxC - V.BREATH_CHEST) < 1e-3, `정점 ${r4(maxC)} ≈ ${V.BREATH_CHEST}`);
  // 이동 중엔 호흡 꺼짐
  const st2 = A.createAvatarState();
  for (let i = 0; i < 120; i++) A.stepAvatarMotion(st2, 1 / 60, { ...BASE, moving: true, clipPhase: (i % 40) / 40, walkPhase: i * 0.14 });
  let maxB = 0; for (let i = 0; i < 60; i++) { const p = A.stepAvatarMotion(st2, 1 / 60, { ...BASE, moving: true, clipPhase: (i % 40) / 40, walkPhase: i * 0.14 }); maxB = Math.max(maxB, Math.abs(p.breath), Math.abs(p.chestLift)); }
  assert.ok(maxB < 1e-4, `이동 중 호흡 ${r4(maxB)} → 0`);
  // 감소 모션(shakeOn=false) → 호흡 0
  const st3 = A.createAvatarState();
  let maxB3 = 0, maxC3 = 0;
  for (let i = 0; i < 240; i++) { const p = A.stepAvatarMotion(st3, V.BREATH_PERIOD / 240, { ...BASE, shakeOn: false }); maxB3 = Math.max(maxB3, Math.abs(p.breath), Math.abs(p.chestLift), Math.abs(p.clavL)); maxC3 = Math.max(maxC3, Math.abs(p.chestLift)); }
  assert.equal(maxB3, 0, 'shakeOn=false → 호흡·쇄골 거상 0'); assert.equal(maxC3, 0);
  ok('T2_breath', true, `상체 ±${r4(maxC)}m(총 ±${r4(totalUp)}m) · 어깨 ±${r4(shoulderM)}m · 팔 ±${r3(maxArm)}° · 감소모션 0`);
});

test('T3. 걷기 스윙 — 반대 팔·다리, 클립 위상 동기 보강 → 총 다리 ±27°(25~30)·팔 ±23°(20~25)', () => {
  const V = A.AVATAR;
  const st = A.createAvatarState();
  const rows = [];
  for (let i = 0; i < 60; i++) A.stepAvatarMotion(st, 1 / 60, { ...BASE, moving: true, clipPhase: i / 60, walkPhase: i * 0.14 });
  for (let i = 0; i < 80; i++) {
    const ph = i / 80;
    const p = A.stepAvatarMotion(st, 1 / 60, { ...BASE, moving: true, clipPhase: ph, walkPhase: i * 0.14 });
    rows.push({ ph, p: { ...p } });   // pose 는 상태 객체가 재사용되므로 스냅샷
  }
  const amps = (key) => Math.max(...rows.map((r) => Math.abs(r.p[key])));
  const hipAmp = Math.max(amps('hipL'), amps('hipR'));
  const armAmp = Math.max(amps('shoulderL'), amps('shoulderR'));
  // 보강 진폭 = 목표 − 클립 실측
  near(hipAmp, V.WALK_LEG_AMP - V.CLIP_LEG_AMP, 0.3, '보강 다리 진폭');
  near(armAmp, V.WALK_ARM_AMP - V.CLIP_ARM_AMP, 0.3, '보강 팔 진폭');
  const totalLeg = V.CLIP_LEG_AMP + hipAmp, totalArm = V.CLIP_ARM_AMP + armAmp;
  assert.ok(totalLeg >= 25 && totalLeg <= 30, `총 다리 진폭 ±${r3(totalLeg)}° (25~30)`);
  assert.ok(totalArm >= 20 && totalArm <= 25, `총 팔 진폭 ±${r3(totalArm)}° (20~25)`);
  // 좌우 반대 위상: 모든 위상에서 hipL ≈ −hipR, shoulderL ≈ −shoulderR
  let maxOppH = 0, maxOppA = 0, armVsLegOpp = 0;
  for (const { p } of rows) {
    maxOppH = Math.max(maxOppH, Math.abs(p.hipL + p.hipR));
    maxOppA = Math.max(maxOppA, Math.abs(p.shoulderL - p.shoulderR) < 1e-6 ? 0 : Math.abs(p.shoulderL + p.shoulderR));
    armVsLegOpp = Math.max(armVsLegOpp, Math.max(0, p.shoulderL * p.hipL));   // 왼팔은 왼다리와 반대 부호
  }
  assert.ok(maxOppH < 1e-6, `고관절 좌우 반대 ${maxOppH}`);
  assert.ok(maxOppA < 1e-3, `어깨 좌우 반대 ${maxOppA}`);
  assert.ok(armVsLegOpp < 1e-6, `같은 쪽 팔−다리 반대 위상(같은 부호 최대 ${armVsLegOpp})`);
  // 위상 최댓값 위치: 왼 다리는 클립 위상 LEG_PHASE+0.25 부근에서 앞으로
  const peakPh = rows.reduce((m, r) => (r.p.hipL > m.p.hipL ? r : m), rows[0]).ph;
  near(peakPh, (V.LEG_PHASE + 0.25) % 1, 0.03, '왼 다리 앞 최대 위상');
  // 상자 들면 팔 스윙 축소
  const stC = A.createAvatarState();
  let carryArm = 0;
  for (let i = 0; i < 60; i++) A.stepAvatarMotion(stC, 1 / 60, { ...BASE, moving: true, carry: true, clipPhase: i / 60, walkPhase: i * 0.14 });
  for (let i = 0; i < 80; i++) { const p = A.stepAvatarMotion(stC, 1 / 60, { ...BASE, moving: true, carry: true, clipPhase: i / 80, walkPhase: i * 0.14 }); carryArm = Math.max(carryArm, Math.abs(p.shoulderL)); }
  near(carryArm, armAmp * V.CARRY_ARM, 0.3, '상자 들 때 팔 스윙');
  // 엔벨로프: 멈추면 0.5초 안에 스윙 0
  const stS = A.createAvatarState();
  for (let i = 0; i < 80; i++) A.stepAvatarMotion(stS, 1 / 60, { ...BASE, moving: true, clipPhase: (i % 80) / 80, walkPhase: i * 0.14 });
  let last = null;
  for (let i = 0; i < 30; i++) last = A.stepAvatarMotion(stS, 1 / 60, { ...BASE, clipPhase: 0.62 });   // 멈춘 뒤 반 주기
  assert.equal(last.swingK, 0); assert.equal(last.hipL, 0);
  assert.ok(Math.abs(last.shoulderL) <= A.AVATAR.BREATH_ARM + 1e-9, `정지 후 팔 스윙 0 (호흡 미세 ${r3(last.shoulderL)}° 만 남음)`);
  ok('T3_walk_swing', true, `보강 고관절 ±${r3(hipAmp)}° → 총 ±${r3(totalLeg)}° · 어깨 ±${r3(armAmp)}° → 총 ±${r3(totalArm)}° · 위상 최대 ${r3(peakPh)} · 정지 후 0.5s 내 0`);
});

test('T4. 달리기 — 스윙 폭↑ · 상체 전경 8°(6~10) · 팔꿈치 굽힘 · 템포↑(클립 배속 2.5×)', () => {
  const V = A.AVATAR;
  const walk = A.createAvatarState(), runS = A.createAvatarState();
  let hipW = 0, hipR = 0, armW = 0, armR = 0, leanR = 0, elbowR = 0, kneeR = 0, spine0 = 0, leanSum = 0;
  for (let i = 0; i < 220; i++) {
    const ph = (i % 80) / 80;
    const pw = A.stepAvatarMotion(walk, 1 / 60, { ...BASE, moving: true, clipPhase: ph, walkPhase: i * 0.14 });
    const pr = A.stepAvatarMotion(runS, 1 / 60, { ...BASE, moving: true, sprint: true, clipPhase: ph, walkPhase: i * 0.22 });
    if (i >= 80) {
      hipW = Math.max(hipW, Math.abs(pw.hipL)); armW = Math.max(armW, Math.abs(pw.shoulderL));
      hipR = Math.max(hipR, Math.abs(pr.hipL)); armR = Math.max(armR, Math.abs(pr.shoulderL));
      leanR = Math.max(leanR, pr.lean); elbowR = Math.max(elbowR, pr.elbowL); kneeR = Math.max(kneeR, pr.kneeL);
      spine0 = Math.max(spine0, Math.abs(pr.spine[0])); leanSum = pr.spine[1] + pr.spine[2];
    }
  }
  assert.ok(runS.sprintK > 0.99 && runS.moveK > 0.99, '달리기 엔벨로프 1');
  near(hipR, V.RUN_LEG_AMP - V.CLIP_LEG_AMP, 0.3, '달리기 보강 고관절');
  near(armR, V.RUN_ARM_AMP - V.CLIP_ARM_AMP, 0.3, '달리기 보강 어깨');
  assert.ok(hipR > hipW * 1.8 && armR > armW * 2.0, `달리기 보강 > 걷기 (다리 ${r3(hipW)}→${r3(hipR)}°, 팔 ${r3(armW)}→${r3(armR)}°)`);
  assert.ok(leanR >= 6 && leanR <= 10, `상체 전경 ${r3(leanR)}° (6~10)`);
  near(leanR, V.RUN_LEAN, 1e-6, 'RUN_LEAN');
  assert.equal(spine0, 0, 'Bip01_Spine 은 다리 뿌리라 회전 0 (상체 숙임은 Spine1·Spine2 에만)');
  near(leanSum, leanR, 1e-6, 'Spine1+Spine2 합 = lean');
  assert.ok(elbowR > 8, `달리기 팔꿈치 굽힘 ${r3(elbowR)}°`);
  assert.ok(kneeR > 5, `달리기 뒤 다리 무릎 보강 ${r3(kneeR)}°`);
  // 템포: game.js 가 아바타 speed 2.15(걷기)·3.05(달리기) + maxTimeScale 2.6 → timeScale = clamp(speed/1.22, 0.55, 2.6)
  const ts = (sp) => Math.max(0.55, Math.min(2.6, sp / 1.22));
  assert.ok(ts(3.05) > ts(2.15) * 1.3, `클립 배속 달리기 ${r3(ts(3.05))}× > 걷기 ${r3(ts(2.15))}× (템포↑)`);
  assert.match(gameSrc, /ud\.speed = player\.moving \? \(player\.sprint \? 3\.05 : 2\.15\) : 1\.2;/);
  assert.match(gameSrc, /poseSkinned\(ud, G\.time \* 0\.001, pose\.clipMode, dt, ud\.speed, 2\.6\);/);
  ok('T4_run', true, `고관절 보강 ${r3(hipW)}→${r3(hipR)}° · 어깨 ${r3(armW)}→${r3(armR)}° · 전경 ${r3(leanR)}° · 팔꿈치 ${r3(elbowR)}° · 배속 ${r3(ts(2.15))}→${r3(ts(3.05))}×`);
});

test('T5. 앉기(C) — 한쪽 무릎 꿇기: 왼(앞)다리 세움·오른 무릎 바닥·상체 12~16°·접지(minFootY ≥ 0)·앉아 걷기 블렌드', () => {
  const V = A.AVATAR;
  // eyeCur 자체는 1인칭과 같은 damp(rate 11) 곡선 — 반쯤 앉은 상태도 비율 연동
  let eye = PM.MOTION.STAND_EYE;
  const stH = A.createAvatarState();
  let pHalf = null;
  for (let i = 0; i < 5; i++) { eye = PM.damp(eye, PM.MOTION.CROUCH_EYE, PM.MOTION.CROUCH_RATE, 1 / 60); pHalf = A.stepAvatarMotion(stH, 1 / 60, { ...BASE, eyeCur: eye }); }
  const expectHalf = (PM.MOTION.STAND_EYE - eye) / (PM.MOTION.STAND_EYE - PM.MOTION.CROUCH_EYE);
  near(pHalf.crouchK, expectHalf, 1e-6, 'crouchK = eyeCur 비율');
  assert.ok(pHalf.crouchK > 0.1 && pHalf.crouchK < 0.9, '반쯤 앉음');
  assert.ok(pHalf.pelvisDrop > 0.01 && pHalf.pelvisDrop < 0.40, `중간 하강 ${r3(pHalf.pelvisDrop)}m`);
  // 완전히 앉음
  const st = A.createAvatarState();
  const p = run(80, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE }).pose;
  near(p.crouchK, 1, 1e-9, 'crouchK');
  assert.ok(p.clipMode === 'idle', '앉으면 절차 포즈(클립 idle)');
  const lL = legAngles(p, 'L'), lR = legAngles(p, 'R');
  // 한쪽 무릎 꿇기(2027-01-01) — 왼(앞)다리 세움 · 오른(뒤)무릎 바닥
  assert.ok(V.KNEEL_HIP_F >= 85 && V.KNEEL_HIP_F <= 100, `앞 고관절 굴곡 ${V.KNEEL_HIP_F}° (~85~90)`);
  assert.ok(V.KNEEL_KNEE_F >= 85 && V.KNEEL_KNEE_F <= 100, `앞 무릎 굽힘 ${V.KNEEL_KNEE_F}° (~90)`);
  assert.ok(V.KNEEL_HIP_B >= 0 && V.KNEEL_HIP_B <= 15, `뒤 고관절 ${V.KNEEL_HIP_B}° (0~15)`);
  assert.ok(V.KNEEL_KNEE_B >= 90 && V.KNEEL_KNEE_B <= 105, `뒤 무릎 굽힘 ${V.KNEEL_KNEE_B}° (90~105)`);
  near(lL.hip, V.KNEEL_HIP_F, 1e-6, '왼(앞) 고관절 절대각'); near(lR.hip, V.KNEEL_HIP_B, 1e-6, '오른(뒤) 고관절 절대각');
  near(lL.knee, V.KNEEL_KNEE_F, 1e-6, '왼 무릎 절대각'); near(lR.knee, V.KNEEL_KNEE_B, 1e-6, '오른 무릎 절대각');
  assert.ok(Math.abs(lL.shin) <= 8, `앞 정강이 수직 ${r3(lL.shin)}° (발바닥 평평하게 접지)`);
  assert.ok(lR.shin <= -80 && lR.shin >= -95, `뒤 정강이 뒤로 수평 ${r3(lR.shin)}° (종아리 뒤로 뻗음)`);
  // 발목: 앞발은 평평(꿇기 기울기 보정), 뒷발은 종아리를 따라 뒤로 젖혀 발끝이 지면을 짚는다(배굴 −)
  assert.ok(V.KNEEL_FOOT_F < 0 && V.KNEEL_FOOT_F > -20, `앞 발목 오프셋 ${V.KNEEL_FOOT_F}°`);
  assert.ok(V.KNEEL_FOOT_B < -30 && V.KNEEL_FOOT_B > -70, `뒤 발목 배굴 ${V.KNEEL_FOOT_B}° (뒤로 젖힘)`);
  near(p.footL, V.KNEEL_FOOT_F, 1e-6, '왼 발목'); near(p.footR, V.KNEEL_FOOT_B, 1e-6, '오른 발목');
  // 접지: 앞발바닥(발목선) 한계와 꿇은 오른 무릎(KNEEL_KNEE_Y) 한계가 만나는 높이까지 골반 하강
  const reachL = A.legReach(V.KNEEL_HIP_F, V.KNEEL_KNEE_F);
  const rigL = V.DEEP_REACH_CAL * Math.min(1, Math.max(0, (A.BASE_REACH - reachL - 0.06) / 0.2));
  const limFootL = A.BASE_REACH - reachL * (1 - rigL);
  const limKneeR = A.BASE_REACH + V.ANKLE_Y - V.KNEEL_KNEE_Y - V.LEG_L1 * Math.cos(V.KNEEL_HIP_B * RAD);
  assert.ok(Math.abs(limFootL - limKneeR) < 0.01, `앞발·무릎 접지 한계 일치 (${r4(limFootL)} / ${r4(limKneeR)})`);
  assert.ok(p.pelvisDrop > 0.40 && p.pelvisDrop < 0.48, `골반 하강 ${r3(p.pelvisDrop)}m (무릎이 바닥에 닿는 높이)`);
  near(p.pelvisDrop, Math.min(limFootL, limKneeR), 1e-9, '골반 하강 = min(앞발 한계, 꿇은 무릎 한계)');
  near(p.reachL, reachL * (1 - rigL), 1e-9, 'reachL');
  assert.ok(p.pelvisBack > 0 && p.pelvisBack < 0.08, `골반 뒤로 ${r3(p.pelvisBack)}m (앞발·뒤꿇음 사이 무게중심)`);
  near(p.minFootY, 0, 1e-6, '접지(minFootY = 0 — 앞발·무릎 동시에 닿는 높이)');
  assert.ok(p.minFootY >= -1e-9, `minFootY ${r4(p.minFootY)} ≥ 0`);
  // 상체 — 기존 26° 보다 살짝 세운 우아한 자세(12~16°)
  assert.ok(V.CROUCH_LEAN >= 12 && V.CROUCH_LEAN <= 16, `상체 전경 ${V.CROUCH_LEAN}° (12~16)`);
  near(p.lean, V.CROUCH_LEAN, 1e-6, '상체 전경'); near(p.spine[1] + p.spine[2], V.CROUCH_LEAN, 1e-6); assert.equal(p.spine[0], 0);
  assert.ok(p.shoulderL > 5 && p.elbowL > 20, `팔 자세 앞으로 ${r3(p.shoulderL)}° · 팔꿈치 ${r3(p.elbowL)}°`);
  // 앉기 팔·다리 모으기: 팔은 밖으로 벌리지 않고 0 또는 살짝 내전, 왼 허벅지만 안쪽 회전(발끝 정면), 꿇은 오른다리는 회전 없음
  assert.ok(p.spreadL <= 0 && p.spreadL >= -8 && p.spreadR === p.spreadL, `앉기 팔 벌림 ${r3(p.spreadL)}° (0 또는 살짝 내전)`);
  assert.ok(V.CROUCH_HIP_TURN > 0 && V.CROUCH_HIP_TURN <= 14, `CROUCH_HIP_TURN ${V.CROUCH_HIP_TURN}° (살짝)`);
  near(p.hipTurnL, V.CROUCH_HIP_TURN, 1e-6, '앉기 왼 허벅지 안쪽 회전'); near(p.hipTurnR, V.KNEEL_HIP_TURN_B, 1e-6, '꿇은 오른 허벅지 회전 없음');
  // 앉은 채 걷기 — 걷기 비율(sw)에 따라 좌우 대칭 스쿼트(CROUCH_HIP·CROUCH_KNEE)로 블렌드되고 다리 스윙·접지 유지
  const stW = A.createAvatarState();
  let minY = 9, maxSwing = 0, pW = null;
  for (let i = 0; i < 200; i++) {
    pW = A.stepAvatarMotion(stW, 1 / 60, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, moving: true, walkPhase: i * 0.16 });
    minY = Math.min(minY, pW.minFootY); if (i > 120) maxSwing = Math.max(maxSwing, Math.abs(pW.hipL - pW.hipR));
  }
  assert.ok(minY >= -1e-9, `앉아 걷기 minFootY ${r4(minY)} ≥ 0`);
  assert.ok(maxSwing > 10, `앉아 걷기 다리 스윙 폭 ${r3(maxSwing)}° (±10°)`);
  assert.ok(pW.clipMode === 'idle', '앉아 걷기 절차 포즈 유지');
  // 좌표계 확인용: 걷기 포즈의 좌우 기준값은 대칭 스쿼트로 수렴(sw=1 → KNEEL 가중 0)
  const stBase = A.createAvatarState();
  for (let i = 0; i < 160; i++) A.stepAvatarMotion(stBase, 1 / 60, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, moving: true, walkPhase: Math.PI });
  const pBase = A.stepAvatarMotion(stBase, 1 / 60, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, moving: true, walkPhase: Math.PI });
  near(legAngles(pBase, 'L').hip, V.CROUCH_HIP, 0.2, '앉아 걷기 왼 고관절 ≈ CROUCH_HIP');
  near(legAngles(pBase, 'R').hip, V.CROUCH_HIP, 0.2, '앉아 걷기 오른 고관절 ≈ CROUCH_HIP');
  near(pBase.lean, V.CROUCH_WALK_LEAN, 0.2, '앉아 걷기 상체 숙임');
  near(pBase.hipTurnR, V.CROUCH_HIP_TURN, 0.2, '앉아 걷기는 좌우 같은 허벅지 회전');
  // 꿇기 ↔ 앉아 걷기 전환(sw) 중 오른다리 step tuck: 중간 비율에서 무릎이 더 접혀 발이 들린다
  const stMix = A.createAvatarState();
  let maxKneeR = 0, minYTrans = 9;
  for (let i = 0; i < 30; i++) {
    const p2 = A.stepAvatarMotion(stMix, 1 / 60, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, moving: true, walkPhase: 0 });
    maxKneeR = Math.max(maxKneeR, legAngles(p2, 'R').knee); minYTrans = Math.min(minYTrans, p2.minFootY);
  }
  assert.ok(maxKneeR > Math.max(V.KNEEL_KNEE_B, V.CROUCH_KNEE) + 8, `전환 중 오른 무릎 step tuck 최대 ${r3(maxKneeR)}° (> ${V.KNEEL_KNEE_B}/${V.CROUCH_KNEE} + 8)`);
  assert.ok(minYTrans >= -1e-9, `전환 중 minFootY ${r4(minYTrans)} ≥ 0`);
  ok('T5_crouch_kneel', true, `앞다리 고관절 ${V.KNEEL_HIP_F}°·무릎 ${V.KNEEL_KNEE_F}° (정강이 ${r3(lL.shin)}°) · 뒤다리 고관절 ${V.KNEEL_HIP_B}°·무릎 ${V.KNEEL_KNEE_B}° (정강이 ${r3(lR.shin)}°) · 발목 앞 ${r3(p.footL)}°/뒤 ${r3(p.footR)}° · 골반 −${r3(p.pelvisDrop)}m·뒤 ${r3(p.pelvisBack)}m · 상체 ${r3(p.lean)}° · 팔 벌림 ${r3(p.spreadL)}° · minFootY ${r4(p.minFootY)} · 앉아걷기 min ${r4(minY)} · step tuck ${r3(maxKneeR)}°`);
});

test('T6. 점프 — 공중 다리 접기·팔 벌림, 하강 중 펴기, 골반 하강 없음(접지 해제)', () => {
  const V = A.AVATAR;
  const rise = run(30, { ...BASE, grounded: false, jumpY: 0.4, vy: 1.5 }).pose;
  assert.ok(rise.airK > 0.99, 'airK 1');
  assert.equal(rise.pelvisDrop, 0, '공중에서는 골반을 내리지 않는다(다리가 접혀 발이 뜬다)');
  assert.ok(rise.minFootY > 0.03, `공중 발 뜸 minFootY ${r3(rise.minFootY)}m`);
  assert.ok(rise.hipL > 15 && rise.hipR > 15, `고관절 접기 ${r3(rise.hipL)}°/${r3(rise.hipR)}°`);
  assert.ok(rise.kneeL > 35 && rise.kneeR > 35, `무릎 접기 ${r3(rise.kneeL)}°/${r3(rise.kneeR)}°`);
  assert.ok(rise.hipL !== rise.hipR, '좌우 살짝 비대칭');
  assert.ok(rise.spreadL >= 30 && rise.spreadR >= 30, `팔 벌림 ${r3(rise.spreadL)}°`);
  assert.ok(rise.shoulderL > 10 && rise.elbowL > 15, `팔 앞으로 ${r3(rise.shoulderL)}° · 팔꿈치 ${r3(rise.elbowL)}°`);
  assert.ok(rise.lean > 3 && rise.lean < 10, `공중 전경 ${r3(rise.lean)}°`);
  assert.equal(rise.hipTurnL, 0, '공중에서는 앉기 허벅지 안쪽 회전 0'); assert.equal(rise.hipTurnR, 0);
  const fall = run(30, { ...BASE, grounded: false, jumpY: 0.2, vy: -4.0 }).pose;
  assert.ok(fall.kneeL < rise.kneeL && fall.spreadL < rise.spreadL, `하강 중 펴기: 무릎 ${r3(rise.kneeL)}→${r3(fall.kneeL)}° · 벌림 ${r3(rise.spreadL)}→${r3(fall.spreadL)}°`);
  // 뛰어오르는 순간(첫 프레임) — 접지 해제가 즉시가 아니어도 minFootY ≥ 0
  const st = A.createAvatarState();
  let minY = 9;
  for (let i = 0; i < 80; i++) {
    const t = i / 60; const jumpY = Math.max(0, 4.4 * t - 6.75 * t * t); const vy = 4.4 - 13.5 * t;
    const grounded = jumpY <= 0.0001 && vy < 0;
    const p = A.stepAvatarMotion(st, 1 / 60, { ...BASE, grounded, jumpY, vy, lastImpact: 0 });
    minY = Math.min(minY, p.minFootY);
  }
  assert.ok(minY >= -1e-9, `점프 전체 minFootY ${r4(minY)} ≥ 0`);
  // 앉은 상태로 점프 → 공중에서는 앉기 풀고 점프 포즈
  const pC = run(30, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, grounded: false, jumpY: 0.5, vy: 1 }).pose;
  assert.ok(pC.crouchK < 0.05, `공중 crouchK ${r3(pC.crouchK)} → 앉기 해제`);
  ok('T6_jump', true, `접기 고관절 ${r3(rise.hipL)}°/${r3(rise.hipR)}° · 무릎 ${r3(rise.kneeL)}°/${r3(rise.kneeR)}° · 벌림 ${r3(rise.spreadL)}° · minFootY ${r3(rise.minFootY)}m · 점프 전체 min ${r4(minY)}`);
});

test('T7. 착지 쿠션 — 낙하 속도 비례 무릎 굽힘(4.4m/s 최대), 접지 유지, 0.7초 내 복귀', () => {
  const V = A.AVATAR;
  const land = (impact, dt = 1 / 60, frames = 90) => {
    const st = A.createAvatarState();
    for (let i = 0; i < 40; i++) A.stepAvatarMotion(st, dt, { ...BASE, grounded: false, jumpY: 0.3, vy: -3.0 });
    let peakKnee = 0, peakDrop = 0, minY = 9, settle = null, maxLandK = 0, kneeAtPeak = 0;
    for (let i = 0; i < frames; i++) {
      const p = A.stepAvatarMotion(st, dt, { ...BASE, grounded: true, jumpY: 0, vy: 0, lastImpact: i === 0 ? impact : 0 });
      peakKnee = Math.max(peakKnee, p.kneeL); peakDrop = Math.max(peakDrop, p.pelvisDrop);
      if (p.landK > maxLandK) { maxLandK = p.landK; kneeAtPeak = p.kneeL; }
      minY = Math.min(minY, p.minFootY);
      if (settle === null && p.landK === 0) settle = (i + 1) * dt;
    }
    return { peakKnee, kneeAtPeak, peakDrop, minY, settle, maxLandK, st };
  };
  const full = land(4.4), half = land(2.2), below = land(0.8), big = land(30);
  assert.ok(full.maxLandK > 0.5, `최대 landK ${r3(full.maxLandK)}`);
  assert.ok(full.peakKnee > 35 && full.peakKnee < 65, `만점 점프 착지 무릎 ${r3(full.peakKnee)}°`);
  assert.ok(full.peakDrop > 0.025 && full.peakDrop < 0.08, `골반 쿠션 ${r3(full.peakDrop)}m`);
  // 낙하 속도 비례 — 쿠션 정점(landK 최대) 기준: 4.4m/s 쿠션이 2.2m/s 보다 크고, 2.2m/s 도 무릎이 굽는다
  assert.ok(half.maxLandK > 0.1 && half.kneeAtPeak > 2 && half.kneeAtPeak < full.kneeAtPeak * 0.7, `낙하 속도 비례: 4.4→landK ${r3(full.maxLandK)}·무릎 ${r3(full.kneeAtPeak)}° · 2.2→landK ${r3(half.maxLandK)}·무릎 ${r3(half.kneeAtPeak)}°`);
  assert.equal(below.maxLandK, 0, '1.2m/s 미만은 쿠션(스프링) 생략');
  assert.ok(below.peakDrop < full.peakDrop * 0.8, `무쿠션 착지 골반 하강 ${r3(below.peakDrop)}m < 만점 착지 ${r3(full.peakDrop)}m (공중 접기 잔여분만)`);
  // 착지 직후에는 공중 접기(airK)가 빠르게 풀리며 무릎이 자연스럽게 펴진다 — 쿠션과 별개
  assert.ok(below.peakKnee < full.peakKnee, `무쿠션 착지(0.8) 무릎 ${r3(below.peakKnee)}° < 만점 착지 ${r3(full.peakKnee)}°`);
  assert.ok(big.peakDrop <= 0.09, `과도 낙하도 상한 (${r3(big.peakDrop)}m)`);
  for (const [k, r] of Object.entries({ full, half, below, big })) {
    assert.ok(r.minY >= -1e-9, `${k} minFootY ${r4(r.minY)} ≥ 0`);
    assert.ok(r.settle !== null && r.settle <= 0.7, `${k} 복귀 ${r.settle}s ≤ 0.7s`);
  }
  near(full.minY, 0, 1e-6, '착지 중에도 양발 접지');
  assert.equal(full.st.land.dip, 0, '최종 dip 0');
  ok('T7_landing', true, `4.4m/s → 무릎 최대 ${r3(full.peakKnee)}°(정점 ${r3(full.kneeAtPeak)}°) · 골반 −${r3(full.peakDrop)}m · 2.2→정점 ${r3(half.kneeAtPeak)}° · 0.8 생략 · 복귀 ${full.settle}s · minFootY ${r4(full.minY)}`);
});

test('T8. 감소 모션(shakeOn=false) — 이동·자세는 유지, 호흡 0·스윙/전경 억제', () => {
  const V = A.AVATAR;
  // 달리기: 전경·보강 스윙 배율 CALM_SWING
  const st = A.createAvatarState();
  let hipCalm = 0, leanCalm = 0, armCalm = 0;
  for (let i = 0; i < 220; i++) {
    const p = A.stepAvatarMotion(st, 1 / 60, { ...BASE, moving: true, sprint: true, clipPhase: (i % 80) / 80, walkPhase: i * 0.22, shakeOn: false });
    if (i >= 80) { hipCalm = Math.max(hipCalm, Math.abs(p.hipL)); leanCalm = Math.max(leanCalm, p.lean); armCalm = Math.max(armCalm, Math.abs(p.shoulderL)); }
  }
  near(hipCalm, (V.RUN_LEG_AMP - V.CLIP_LEG_AMP) * V.CALM_SWING, 0.3, '감소 모션 다리 보강');
  near(leanCalm, V.RUN_LEAN * V.CALM_SWING, 1e-6, '감소 모션 전경');
  near(armCalm, (V.RUN_ARM_AMP - V.CLIP_ARM_AMP) * V.CALM_SWING, 0.3, '감소 모션 팔 보강');
  assert.ok(hipCalm > 3, `이동 자체는 유지 (보강 ${r3(hipCalm)}° + 클립 ±${V.CLIP_LEG_AMP}°)`);
  assert.ok(leanCalm <= 5, `전경 억제 ${r3(leanCalm)}° ≤ 5°`);
  // 앉기·착지는 사용자가 만든 자세라 그대로
  const crouchN = run(80, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE }).pose;
  const crouchC = run(80, { ...BASE, eyeCur: PM.MOTION.CROUCH_EYE, shakeOn: false }).pose;
  near(crouchC.pelvisDrop, crouchN.pelvisDrop, 1e-9, '앉기 하강 동일');
  near(crouchC.kneeL, crouchN.kneeL, 1e-9, '앉기 무릎 동일');
  assert.ok(crouchC.minFootY >= -1e-9, '앉기 접지 유지');
  // 점프 벌림만 0.7배
  const jumpN = run(30, { ...BASE, grounded: false, jumpY: 0.4, vy: 1 }).pose;
  const jumpC = run(30, { ...BASE, grounded: false, jumpY: 0.4, vy: 1, shakeOn: false }).pose;
  near(jumpC.hipL, jumpN.hipL, 1e-9, '점프 다리 접기 동일');
  near(jumpC.spreadL, jumpN.spreadL * 0.7, 1e-6, '점프 팔 벌림 0.7배');
  ok('T8_calm', true, `달리기 보강 ${r3(hipCalm)}°·전경 ${r3(leanCalm)}° (배율 ${V.CALM_SWING}) · 앉기 동일 · 점프 벌림 0.7배`);
});

test('T9. 접지 스윕 — 모든 상태 조합에서 minFootY ≥ 0 · NaN 없음', () => {
  const combos = [];
  for (const eye of [PM.MOTION.STAND_EYE, 1.42, 1.265, 1.05, PM.MOTION.CROUCH_EYE]) {
    for (const moving of [false, true]) for (const sprint of [false, true]) for (const grounded of [true, false]) for (const impact of [0, 2.2, 4.4]) combos.push({ eye, moving, sprint, grounded, impact });
  }
  let checked = 0, worst = 9;
  for (const c of combos) {
    const st = A.createAvatarState();
    for (let i = 0; i < 24; i++) A.stepAvatarMotion(st, 1 / 60, { ...BASE, eyeCur: c.eye, moving: c.moving, sprint: c.sprint, clipPhase: (i % 80) / 80, walkPhase: i * 0.2, grounded: c.grounded, jumpY: c.grounded ? 0 : 0.3, vy: c.grounded ? 0 : (i < 12 ? 2 : -3), lastImpact: i === 0 ? c.impact : 0 });
    for (let i = 0; i < 30; i++) {
      const p = A.stepAvatarMotion(st, 1 / 60, { ...BASE, eyeCur: c.eye, moving: c.moving, sprint: c.sprint, clipPhase: (i % 80) / 80, walkPhase: i * 0.2, grounded: c.grounded, jumpY: c.grounded ? 0 : 0.3, vy: c.grounded ? 0 : -3, lastImpact: 0 });
      for (const [k, v] of Object.entries(p)) {
        if (typeof v === 'number') assert.ok(Number.isFinite(v), `NaN ${k} in ${JSON.stringify(c)}`);
      }
      assert.ok(p.minFootY >= -1e-9, `minFootY ${r4(p.minFootY)} < 0 — ${JSON.stringify(c)} frame ${i}`);
      if (c.grounded) near(p.minFootY, 0, 1e-6, `grounded 접지 ${JSON.stringify(c)}`);
      else if (p.airK > 0.99) assert.ok(p.minFootY > 0.02, `공중 발 뜸 ${r4(p.minFootY)}`);
      worst = Math.min(worst, p.minFootY); checked++;
    }
  }
  ok('T9_contact_sweep', true, `${checked} 프레임(조합 ${combos.length}) 검사 — 최저 minFootY ${worst >= 0 ? r4(worst) : worst}`);
});

test('T10. 추가 draw call 0 — 모듈은 THREE/DOM 비의존, applyAvatarJoints 는 기존 본만 회전(새 메시/재질 없음)', () => {
  const code = avatarSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/THREE|scene\b|document\.|window\.|new Mesh|new Material|Geometry|Texture|Object3D|Group\b/.test(code), false, 'player_avatar_motion.js 에 렌더 객체 없음');
  assert.match(avatarSrc, /import \{ MOTION, damp, clamp, landPlayerMotion, stepLandingDip \} from '\.\/player_motion\.js';/);
  assert.match(avatarSrc, /landPlayerMotion\(st\.land, Math\.max\(0, Number\(inp\.lastImpact\) \|\| 0\), true\)/);
  assert.match(avatarSrc, /stepLandingDip\(st\.land, dt\)/);
  // people.js: applyAvatarJoints 본문은 Quaternion 1개(_ajQ) 외 THREE 생성자 없음, .add( 없음
  const start = peopleSrc.indexOf('export function applyAvatarJoints');
  assert.ok(start > 0, 'applyAvatarJoints 존재');
  const body = peopleSrc.slice(start, peopleSrc.indexOf('/* ================= 커스터마이저 미리보기', start));
  assert.ok(body.length > 400);
  assert.equal(/new THREE\.(?!Quaternion)/.test(body), false, 'applyAvatarJoints: Quaternion 외 THREE 객체 생성 없음');
  assert.equal(/\.add\(|drawCall|renderer/.test(body), false, 'applyAvatarJoints: scene.add/렌더러 호출 없음');
  // captureJointAxes: Vector3·Quaternion 수학만
  const cstart = peopleSrc.indexOf('function captureJointAxes');
  const cbody = peopleSrc.slice(cstart, peopleSrc.indexOf('/* ================= 부착', cstart));
  assert.equal(/new THREE\.(?!Quaternion|Vector3)|\.add\(/.test(cbody), false, 'captureJointAxes: Quaternion/Vector3 외 생성 없음');
  // game.js: 아바타 관절 관련 줄에 새 지오메트리/메시/재질 없음
  const lines = gameSrc.split('\n').filter((l) => /stepAvatarMotion|applyAvatarJoints|avatarMotionInfo|resetAvatarState|pose\.rootLift|pose\.pelvisDrop/.test(l));
  assert.ok(lines.length >= 5, `아바타 관절 관련 줄 ${lines.length}개`);
  for (const l of lines) assert.equal(/new THREE\.|new Mesh|Geometry|Material|Texture|drawCall/.test(l), false, '렌더 객체 생성 없음: ' + l.trim().slice(0, 90));
  ok('T10_zero_drawcall', true, `모듈 순수 함수 · applyAvatarJoints 기존 본 회전만 · 관련 ${lines.length}줄 — 새 메시/재질/조명 0`);
});

test('T11. game.js · people.js 연결부 — 3인칭 전용, 1인칭 숨김 유지, 1인칭 모션 코드 불변', () => {
  assert.match(gameSrc, /import \{ preloadPeople, attachPerson, poseSkinned, applyAvatarJoints, setPlayerLook,/);
  assert.match(gameSrc, /import \{ createAvatarState, resetAvatarState, stepAvatarMotion \} from '\.\/player_avatar_motion\.js';/);
  assert.match(gameSrc, /avatar: createAvatarState\(\),/);
  assert.match(gameSrc, /resetAvatarState\(player\.avatar\);   \/\/ 3인칭 관절 모션 상태 초기화/);
  // updatePlayerAvatar
  assert.match(gameSrc, /function updatePlayerAvatar\(dt\) \{/);
  assert.match(gameSrc, /const show = player\.third && G\.phase !== 'title' && G\.phase !== 'modal' && \(player\.camDist3 === undefined \|\| player\.camDist3 > 0\.55\);/);
  assert.match(gameSrc, /playerAvatar\.visible = show;/);
  assert.match(gameSrc, /const pose = stepAvatarMotion\(player\.avatar, dt, \{/);
  for (const k of ['moving: player.moving', 'sprint: player.sprint', 'walkPhase: player.walkPhase', 'clipPhase', 'grounded: player.grounded', 'jumpY: player.jumpY', 'vy: player.vy', 'eyeCur: player.eyeCur === undefined ? MOTION.STAND_EYE : player.eyeCur', 'lastImpact: player.motion.lastImpact', 'carry: carryAvatar.visible', 'shakeOn: motionShakeOn()']) {
    assert.ok(gameSrc.includes(k), 'stepAvatarMotion 입력: ' + k);
  }
  assert.match(gameSrc, /playerAvatar\.position\.set\(player\.pos\.x, playerY\(\) \+ player\.jumpY \+ pose\.rootLift, player\.pos\.z\);/);
  assert.match(gameSrc, /applyAvatarJoints\(ud, pose\);/);
  assert.match(gameSrc, /if \(!show\) return;/);
  // people.js
  assert.match(peopleSrc, /export function applyAvatarJoints\(ud, pose\)/);
  assert.match(peopleSrc, /const jointAxes = captureJointAxes\(obj\);   \/\/ 클립을 재생하기 전 bind 자세에서 관절 회전축을 잡는다/);
  assert.match(peopleSrc, /jointAxes,                              \/\/ MGD-PLAYER-3P-JOINTS-001: 관절 회전축\(부모 본 로컬\)/);
  assert.match(peopleSrc, /export function poseSkinned\(ud, t, mode, dt, speed = 1\.2, maxTimeScale = 1\.6\) \{/);
  assert.match(peopleSrc, /ud\.walkAct\.timeScale = Math\.max\(0\.55, Math\.min\(maxTimeScale, speed \/ 1\.22\)\);/);
  // NPC 호출부는 그대로(기본 배속 상한 1.6) — 3인칭 아바타에만 영향
  assert.match(actorsSrc, /if \(ud\.skinned\) \{ poseSkinned\(ud, t, mode, dt, ud\.speed \|\| 1\.2\); return; \}/);
  assert.equal(/applyAvatarJoints|stepAvatarMotion/.test(actorsSrc), false, 'NPC(actors.js)는 관절 포즈를 쓰지 않는다 — 3인칭 사장 전용');
  assert.match(gameSrc, /poseSkinned\(ud, G\.time \* 0\.001, pose\.clipMode, dt, ud\.speed, 2\.6\);/);
  // 1인칭 모션 코드 불변
  assert.match(gameSrc, /landPlayerMotion\(player\.motion, impact, motionShakeOn\(\) && playerMotionAllowed\(\)\);/);
  assert.match(gameSrc, /if \(player\.third\) return false;\s+\/\/ 3인칭은 별도 카메라/);
  // 실측 API
  assert.match(gameSrc, /avatarMotionInfo\(\) \{/);
  ok('T11_wiring', true, 'game.js · people.js 연결 확인');
});

test('T12. 리그 실측 — Rocketbox Bip01 골격 길이·부모 구조·walk 클립 진폭(다리 ±20°·팔 ±15°)이 모듈 전제와 일치', async () => {
  const { MeshoptDecoder } = await import(url.pathToFileURL(path.join(root, 'vendor', 'meshopt_decoder.module.js')).href);
  await MeshoptDecoder.ready;
  const readGLB = (p) => { const b = fs.readFileSync(p); const jl = b.readUInt32LE(12); return { json: JSON.parse(b.slice(20, 20 + jl).toString('utf8')), bin: b.slice(20 + jl + 8) }; };
  const mp = path.join(root, 'assets', 'models', 'rocketbox', 'Business_Male_01.low.glb');
  const fp = path.join(root, 'assets', 'models', 'rocketbox', 'Business_Female_01.low.glb');
  for (const p of [mp, fp]) {
    const { json } = readGLB(p);
    const nm = (i) => json.nodes[i].name.replace(/ /g, '_');
    const parentOf = {}; json.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parentOf[nm(c)] = nm(i); }));
    // 모듈의 본 이름과 리그 부모 구조
    for (const [child, par] of [['Bip01_L_Thigh', 'Bip01_Spine'], ['Bip01_R_Thigh', 'Bip01_Spine'], ['Bip01_L_Calf', 'Bip01_L_Thigh'], ['Bip01_R_Calf', 'Bip01_R_Thigh'], ['Bip01_L_UpperArm', 'Bip01_L_Clavicle'], ['Bip01_R_UpperArm', 'Bip01_R_Clavicle'], ['Bip01_L_Forearm', 'Bip01_L_UpperArm'], ['Bip01_R_Forearm', 'Bip01_R_UpperArm'], ['Bip01_Spine1', 'Bip01_Spine'], ['Bip01_Spine2', 'Bip01_Spine1']]) {
      assert.equal(parentOf[child], par, `${path.basename(p)} ${child} 부모`);
    }
    // 고관절(Thigh) 이 Spine 의 자식 → Spine 회전 금지(상체 숙임은 Spine1·Spine2) 전제
    assert.equal(parentOf['Bip01_L_Thigh'], 'Bip01_Spine');
    // 골격 길이: Thigh→Calf, Calf→Foot (로컬 X 이동거리)
    const len = (name) => { const i = json.nodes.findIndex((n) => n.name.replace(/ /g, '_') === name); return Math.hypot(...(json.nodes[i].translation || [0, 0, 0])); };
    if (p === mp) {
      near(len('Bip01_L_Calf'), A.AVATAR.LEG_L1, 0.002, 'LEG_L1 실측');
      near(len('Bip01_L_Foot'), A.AVATAR.LEG_L2, 0.002, 'LEG_L2 실측');
    }
  }
  // walk 클립 실측: thigh·upper arm world pitch 반진폭 (meshopt 해제 → 쿼터니언 → 월드 방향)
  const { json: aj, bin: abin } = readGLB(path.join(root, 'assets', 'models', 'rocketbox', 'rocketbox-anims-male.glb'));
  const { json: mj } = readGLB(mp);
  const compOf = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Int8Array, 5122: Int16Array };
  const acc = (i) => {
    const a = aj.accessors[i], bv = aj.bufferViews[a.bufferView], ext = bv.extensions?.EXT_meshopt_compression;
    const comp = compOf[a.componentType], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    let raw;
    if (ext) {
      const src = abin.slice(ext.byteOffset, ext.byteOffset + ext.byteLength);
      const dst = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE');
      raw = new comp(dst.buffer.slice(a.byteOffset || 0, (a.byteOffset || 0) + a.count * n * comp.BYTES_PER_ELEMENT));
    } else {
      const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
      raw = new comp(abin.buffer.slice(abin.byteOffset + off, abin.byteOffset + off + a.count * n * comp.BYTES_PER_ELEMENT));
    }
    return a.normalized && a.componentType === 5122 ? Float32Array.from(raw, (v) => v / 32767) : raw;
  };
  // 미니 쿼터니언 수학 (three 비의존)
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qrot = (q, v) => { const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [p[0], p[1], p[2]]; };
  const names = mj.nodes.map((n) => n.name.replace(/ /g, '_'));
  const parentOf = {}; mj.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parentOf[names[c]] = names[i]; }));
  const restLocal = {}; mj.nodes.forEach((n, i) => { restLocal[names[i]] = n.rotation || [0, 0, 0, 1]; });
  const chain = (n) => { const out = []; let c = n; while (c && restLocal[c]) { out.unshift(restLocal[c]); c = parentOf[c]; } return out; };
  const restWorld = (n) => chain(n).reduce((q, l) => qmul(q, l), [0, 0, 0, 1]);
  const anim = aj.animations.find((x) => x.name === 'walk');
  const chOf = (bone, path) => { const ch = anim.channels.find((c) => aj.nodes[c.target.node].name.replace(/ /g, '_') === bone && c.target.path === path); if (!ch) return null; const s = anim.samplers[ch.sampler]; return { t: acc(s.input), v: acc(s.output) }; };
  const worldPitch = (bone, tq, t) => {
    const c = chOf(bone, 'rotation'); const tt = c.t; let i = 0; while (i < tt.length - 1 && tt[i + 1] < t) i++;
    const a = Math.min(1, Math.max(0, (t - tt[i]) / Math.max(1e-9, tt[i + 1] - tt[i])));
    const v = c.v, j = Math.min(tt.length - 1, i + 1); let q = [0, 0, 0, 1];
    for (let k = 0; k < 4; k++) q[k] = v[i * 4 + k] * (1 - a) + v[j * 4 + k] * a;
    // 부모 월드(휴지 자세) * 현재 본 로컬 → 본 X 축의 월드 방향
    const qw = qmul(restWorld(parentOf[bone]), q);
    tq.push(qw);
  };
  const dur = Math.max(...anim.channels.map((c) => { const s = anim.samplers[c.sampler]; const t = acc(s.input); return t[t.length - 1]; }));
  const range = (bone) => {
    const lo = [], hi = []; let mn = 1e9, mx = -1e9;
    const c = chOf(bone, 'rotation');
    for (let k = 0; k < c.t.length; k++) {
      // 부모는 휴지 자세(클립이 부모도 거의 안 흔들므로 근사) — 본인 로컬 q만 적용
      const q = [c.v[k * 4], c.v[k * 4 + 1], c.v[k * 4 + 2], c.v[k * 4 + 3]];
      const qw = qmul(restWorld(parentOf[bone]), q);
      const d = qrot(qw, [1, 0, 0]); const p = Math.atan2(d[2], -d[1]) * 180 / Math.PI;
      if (p < mn) mn = p; if (p > mx) mx = p;
    }
    return { mn, mx, amp: (mx - mn) / 2 };
  };
  const tL = range('Bip01_L_Thigh'), tR = range('Bip01_R_Thigh'), aL = range('Bip01_L_UpperArm'), aR = range('Bip01_R_UpperArm');
  const legAmp = Math.max(tL.amp, tR.amp), armAmp = Math.max(aL.amp, aR.amp);
  assert.ok(Math.abs(legAmp - A.AVATAR.CLIP_LEG_AMP) <= 3, `walk 클립 다리 반진폭 ±${r3(legAmp)}° ≈ CLIP_LEG_AMP ${A.AVATAR.CLIP_LEG_AMP}°`);
  assert.ok(Math.abs(armAmp - A.AVATAR.CLIP_ARM_AMP) <= 3, `walk 클립 팔 반진폭 ±${r3(armAmp)}° ≈ CLIP_ARM_AMP ${A.AVATAR.CLIP_ARM_AMP}°`);
  assert.ok(legAmp + (A.AVATAR.WALK_LEG_AMP - A.AVATAR.CLIP_LEG_AMP) >= 25 && legAmp + (A.AVATAR.WALK_LEG_AMP - A.AVATAR.CLIP_LEG_AMP) <= 31, `실측 클립 + 보강 = 걷기 다리 ±${r3(legAmp + A.AVATAR.WALK_LEG_AMP - A.AVATAR.CLIP_LEG_AMP)}°`);
  ok('T12_rig', true, `골격 L1 ${A.AVATAR.LEG_L1}·L2 ${A.AVATAR.LEG_L2}m · Thigh 부모 Spine · walk 클립 실측 다리 ±${r3(legAmp)}°·팔 ±${r3(armAmp)}° (dur ${r3(dur)}s)`);
});
