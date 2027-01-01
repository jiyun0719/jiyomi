// MGD-PLAYER-3P-JOINTS-001 — 3인칭 사장 캐릭터 관절 모션(걷기·달리기 스윙 · 앉기(한쪽 무릎 꿇기) · 점프 · 착지) 순수 계산 모듈
// 렌더러·THREE·DOM 비의존. game.js 가 매 프레임 stepAvatarMotion() 을 호출하고,
// people.js applyAvatarJoints() 가 기존 스키닝 본(Bip01 어깨·팔꿈치·고관절·무릎·발목·척추)에 회전 오프셋만 더한다.
// → 새 메시·재질·지오메트리·조명 없음 = 추가 draw call 0 (스키닝 본 행렬만 갱신된다).
// 1인칭 카메라 모션(js/player_motion.js)의 상수·감쇠·착지 스프링(MOTION·damp·clamp·landPlayerMotion·stepLandingDip)을 그대로 재사용한다.
//
// 각도 규약(pose 값, 모두 '도'):
//   hipL/hipR      + = 고관절 굴곡(허벅지가 앞으로)
//   hipTurnL/R     + = 허벅지 안쪽 회전(수직축 — 무릎·발끝을 몸 안쪽 정면으로 모음, 앉기 전용)
//   kneeL/kneeR    + = 무릎 굽힘(정강이가 뒤로)
//   footL/footR    + = 발목 배굴(발끝 들림) — 무릎·고관절 회전을 상쇄해 발바닥을 지면에 붙인다
//   shoulderL/R    + = 어깨 굴곡(팔이 앞으로)
//   elbowL/R       + = 팔꿈치 굽힘
//   spreadL/R      + = 팔 옆으로 벌림(외전)
//   clavL/R        + = 쇄골 거상(어깨 올림) — 호흡
//   spine[0..2]    + = 척추 전경(상체 숙임)
//   pelvisDrop(m)  + = 골반 하강, pelvisBack(m) + = 골반 뒤로(무게중심), chestLift(m) + = 상체 상승(호흡)

import { MOTION, damp, clamp, landPlayerMotion, stepLandingDip } from './player_motion.js';

export const AVATAR = Object.freeze({
  // ── 걷기/달리기 스윙 — 기존 rocketbox 'walk' 클립의 world pitch 진폭(±) 실측치에 얹는 보강값 ──
  CLIP_LEG_AMP: 20,        // 실측 walk 클립 고관절 스윙 ±20° (thigh world pitch −5°…+35°)
  CLIP_ARM_AMP: 15,        // 실측 walk 클립 어깨 스윙 ±15° (upper arm world pitch range 28~34°)
  WALK_LEG_AMP: 27,        // 걷기 목표 총 진폭 ±27° (사양 25~30)
  WALK_ARM_AMP: 23,        // 걷기 목표 총 진폭 ±23° (사양 20~25)
  RUN_LEG_AMP: 36,         // 달리기 목표 ±36°
  RUN_ARM_AMP: 38,         // 달리기 목표 ±38°
  LEG_PHASE: 0.37,         // 클립 위상에서 왼 다리가 최대로 앞(0.62)에 오는 지점을 sin 정점으로 맞춤
  ARM_PHASE: 0.87,         // 오른 다리가 앞(0.12)일 때 왼팔이 앞 — 반대 팔·다리 스윙
  RUN_LEAN: 8,             // 달리기 상체 전경 8° (사양 6~10)
  RUN_ELBOW: 16,           // 달리기 팔꿈치 굽힘 보강(도)
  RUN_KNEE: 10,            // 달리기 뒤쪽 다리 무릎 굽힘 보강(도)
  SWING_IN: 12, SWING_OUT: 14,   // 이동 엔벨로프 (1/s)
  SPRINT_RATE: 9,
  AIR_IN: 14, AIR_OUT: 20,
  CALM_SWING: 0.45,        // prefers-reduced-motion / 설정 OFF: 스윙 보강·전경·호흡 억제 배율
  CARRY_ARM: 0.3,          // 상자 들고 있을 때 팔 스윙 배율
  SWING_LIFT: 0.0006,      // m/deg — 클립+보강 스윙 시 발끝 관통 보정(루트 미세 상승)
  DEEP_REACH_CAL: 0.02,    // 깊은 굽힘에서 실측 수직 도달이 계산식보다 ~2% 짧다(다리 옆성분) → 최대 2% 보정해 접지 유지

  // ── 대기 호흡 — 아주 은은한 상체 ±0.5~1cm ──
  BREATH_PERIOD: 3.8,      // s
  BREATH_CHEST: 0.006,     // m (상체 ±0.6cm 상승·하강)
  BREATH_SPINE: 0.6,       // deg (척추 미세 신전)
  BREATH_SHOULDER: 0.8,    // deg (쇄골 거상 → 어깨 ±0.3cm)
  BREATH_ARM: 1.5,         // deg (팔 미세 각도)

  // ── 앉기(C) — 한쪽 무릎 꿇기(왼 무릎 세움 + 오른 무릎 바닥) · eyeCur 연동 ──
  //    기본(정지)은 한쪽 무릎 꿇기, 앉은 채 걸으면(sw→1) 좌우 대칭 스쿼트(CROUCH_HIP·CROUCH_KNEE)로 블렌드한다.
  CROUCH_HIP: 62,          // deg 앉아 걷기(대칭 스쿼트) 기준 고관절 굴곡
  CROUCH_KNEE: 90,         // deg 앉아 걷기(대칭 스쿼트) 기준 무릎 굽힘 (정강이 −28° → 발목 배굴 22°)
  CROUCH_LEAN: 14,         // deg 한쪽 무릎 꿇기 상체 전경 — 기존 26° 보다 살짝 세운 우아한 자세 (12~16)
  CROUCH_WALK_LEAN: 26,    // deg 앉아 걷기 상체 숙임 — 걷기 비율(sw)로 블렌드
  CROUCH_ARM: 18,          // deg 팔 앞으로
  CROUCH_ELBOW: 34,        // deg 팔꿈치 굽힘
  CROUCH_SPREAD: -4,       // deg 팔 살짝 안쪽(내전) — 몸통 옆으로 모음
  CROUCH_HIP_TURN: 8,      // deg 앉을 때 허벅지 안쪽 회전(수직축) — idle 클립의 팔자 고관절을 상쇄해 무릎·발끝을 정면으로 모은다
  CROUCH_WALK_HIP: 10,     // deg 앉아 걷기 다리 스윙
  CROUCH_WALK_KNEE: 20,    // deg 앉아 걷기 뒤쪽 다리 무릎 굽힘
  // 한쪽 무릎 꿇기(c=1 · 정지) — 왼(앞)다리 세우고 오른(뒤)무릎을 바닥에
  KNEEL_HIP_F: 96,         // deg 왼(앞) 고관절 굴곡 — 허벅지 수평보다 살짝 위
  KNEEL_KNEE_F: 96,        // deg 왼 무릎 굽힘 — 정강이 수직(발바닥 평평하게 접지, 정면)
  KNEEL_HIP_B: 8,          // deg 오른(뒤) 고관절 — 거의 수직 (0~15)
  KNEEL_KNEE_B: 95,        // deg 오른 무릎 굽힘 — 종아리가 뒤로 수평(−87°), 무릎 관절이 지면에 닿는다
  KNEEL_FOOT_F: -10.5,     // deg 왼 발목 오프셋 — 정강이 수직에서 발바닥이 지면과 나란하도록(허벅지 안쪽 회전·idle 클립 기울기 보정분 포함)
  KNEEL_FOOT_B: -44,       // deg 오른 발목 오프셋 — 종아리를 따라 뒤로 젖혀 발끝이 지면을 짚는다(배굴 − = 발등 쪽)
  KNEEL_HIP_TURN_B: 0,     // deg 오른 허벅지 회전 없음 — 종아리·발끝은 정면 뒤쪽
  KNEEL_KNEE_Y: 0.057,     // m 꿇은 오른 무릎 관절 중심 높이(지면 위) — 무릎 살이 바닥에 닿는 높이(실측 무릎 y ≈ 0.054)
  ANKLE_Y: 0.104,          // m 서기(idle) 발목 관절 중심 높이(지면 위) — 무릎 접지 높이 계산 기준(실측 0.105)
  KNEEL_STEP_KNEE: 58,     // deg 꿇기↔앉아 걷기 전환(sw) 중 오른다리 무릎 임시 굽힘(step tuck) — 발이 들려 발끝이 지면을 파고들지 않는다 (최대 ≈ 21° at sw 2/3)
  KNEEL_STEP_POW: 0.5,     // step tuck 곡선 지수 — sw × (1−sw)^p (p<1: 발을 편 뒤 발바닥으로 빨리 내린다)
  KNEEL_FLAT_FROM: 0.6,    // sw — 이 이상부터 꿇은 오른발을 펴서 발바닥으로 내린다(그 전엔 발끝 방향 유지)

  // ── 점프/착지 ──
  AIR_HIP_L: 26, AIR_KNEE_L: 54, AIR_HIP_R: 20, AIR_KNEE_R: 44,   // 공중 다리 접기(좌우 살짝 비대칭)
  AIR_FALL_EXTEND: 0.45,   // 하강 중(vy<0) 접힘을 풀어 착지 준비
  AIR_ARM: 18,             // deg 팔 앞으로
  AIR_SPREAD: 34,          // deg 팔 벌림(측면)
  AIR_ELBOW: 26,           // deg 팔꿈치 굽힘
  AIR_LEAN: 6,             // deg 상체 살짝 전경
  LAND_HIP: 26, LAND_KNEE: 52,     // 착지 순간 쿠션 최대(도) — player.motion.dip 최대 침하에서
  LAND_ARM: 8,             // deg 착지 시 팔 살짝 앞으로

  // ── 접지(발이 땅을 파고들지 않게) — Rocketbox Bip01 실측 골격 길이(m) ──
  LEG_L1: 0.399,           // 고관절(Bip01 Thigh)→무릎(Bip01 Calf)
  LEG_L2: 0.397,           // 무릎→발목(Bip01 Foot)
  // 실측 idle 클립 기준 다리 world pitch(도, + = 앞): 발끝 y 0.005~0.008m 로 접지된 기준 자세
  IDLE_HIP: [2.9, 10.5],   // [L, R] 고관절 world pitch
  IDLE_SHIN: [-6.1, -4.9], // [L, R] 정강이 world pitch → 무릎 굽힘 = hip − shin
});

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

// idle 기준 무릎 굽힘(도) [L, R]
export const IDLE_KNEE = Object.freeze([
  AVATAR.IDLE_HIP[0] - AVATAR.IDLE_SHIN[0],
  AVATAR.IDLE_HIP[1] - AVATAR.IDLE_SHIN[1],
]);

// 고관절 world pitch(hipDeg)·무릎 굽힘(kneeDeg)일 때 골반→발목 수직 거리(m)
export function legReach(hipDeg, kneeDeg) {
  const shin = hipDeg - kneeDeg;
  return AVATAR.LEG_L1 * Math.cos(hipDeg * RAD) + AVATAR.LEG_L2 * Math.cos(shin * RAD);
}
// 골반 기준 발목의 앞(+)/뒤(-) 위치(m)
export function ankleZ(hipDeg, kneeDeg) {
  const shin = hipDeg - kneeDeg;
  return AVATAR.LEG_L1 * Math.sin(hipDeg * RAD) + AVATAR.LEG_L2 * Math.sin(shin * RAD);
}
// idle 자세의 최대 다리 수직 도달거리 = 지면에 닿는 가장 낮은 발목 기준선
export const BASE_REACH = Math.max(legReach(AVATAR.IDLE_HIP[0], IDLE_KNEE[0]), legReach(AVATAR.IDLE_HIP[1], IDLE_KNEE[1]));
const IDLE_Z = [ankleZ(AVATAR.IDLE_HIP[0], IDLE_KNEE[0]), ankleZ(AVATAR.IDLE_HIP[1], IDLE_KNEE[1])];

function emptyPose() {
  return {
    clipMode: 'idle', procK: 0, crouchK: 0, airK: 0, landK: 0, swingK: 0, sprintK: 0, breath: 0,
    hipL: 0, hipR: 0, kneeL: 0, kneeR: 0, footL: 0, footR: 0,
    shoulderL: 0, shoulderR: 0, elbowL: 0, elbowR: 0, spreadL: 0, spreadR: 0,
    hipTurnL: 0, hipTurnR: 0,
    clavL: 0, clavR: 0, spine: [0, 0, 0], lean: 0,
    pelvisDrop: 0, pelvisBack: 0, chestLift: 0,
    reachL: 0, reachR: 0, minFootY: 0, legL: 0, legR: 0,
    landDip: 0, landImpact: 0,
  };
}

export function createAvatarState() {
  return {
    moveK: 0, sprintK: 0, airK: 0, breathT: 0, wasAir: false, landK: 0, landImpact: 0,
    // 착지 쿠션 스프링 — player_motion.js 의 landPlayerMotion/stepLandingDip 를 그대로 쓰는 하위 상태
    land: { dip: 0, dipV: 0, lastImpact: 0, peakDip: 0 },
    pose: emptyPose(),
  };
}

// 아바타 재생성·시점 전환·층 이동 시 상태 초기화 (pose 객체 참조는 유지)
export function resetAvatarState(st) {
  const pose = st.pose || emptyPose();
  Object.assign(st, createAvatarState(), { pose });
  Object.assign(pose, emptyPose());
  return st;
}

/*
 * 매 프레임 1회 — 3인칭 사장 아바타 관절 포즈 계산.
 * inp = {
 *   moving, sprint, walkPhase,     // updatePlayer() 가 갱신한 이동 상태 (walkPhase: rad)
 *   clipPhase,                     // 0..1 — 현재 walk 클립의 주기 내 위상(스윙 보강을 클립과 동기)
 *   grounded, jumpY, vy,           // 점프 상태
 *   eyeCur,                        // 1.63(서기) ↔ 0.90(앉기) — 앉기 비율의 근거
 *   lastImpact,                    // 착지 직전 낙하 속도(m/s) — player.motion.lastImpact
 *   carry,                         // 상자 들고 있음
 *   shakeOn,                       // 설정 '카메라 흔들림' && !prefers-reduced-motion
 * }
 */
export function stepAvatarMotion(st, dt, inp = {}) {
  if (!(dt > 0)) dt = 0;
  const airborne = inp.grounded === false || (Number(inp.jumpY) || 0) > 0.001;
  const shakeOn = inp.shakeOn !== false;
  const calmK = shakeOn ? 1 : AVATAR.CALM_SWING;

  // 1) 착지 감지 — 공중 → 지면 전환 프레임에서 낙하 속도(lastImpact)로 쿠션 스프링 가동
  //    (player_motion.js 의 1인칭 착지 스프링과 같은 상수·같은 감쇠 곡선을 재사용)
  if (airborne) st.wasAir = true;
  else if (st.wasAir) {
    st.wasAir = false;
    st.landImpact = landPlayerMotion(st.land, Math.max(0, Number(inp.lastImpact) || 0), true);
  }
  stepLandingDip(st.land, dt);
  st.landK = clamp(-st.land.dip / MOTION.LAND_MAX_DIP, 0, 1);
  if (st.landK < 0.001) st.landK = 0;

  // 2) 엔벨로프 — 이동/달리기/공중
  st.airK = damp(st.airK, airborne ? 1 : 0, airborne ? AVATAR.AIR_IN : AVATAR.AIR_OUT, dt);
  if (st.airK < 0.001) st.airK = 0; else if (st.airK > 0.999) st.airK = 1;
  const moving = !!inp.moving;
  st.moveK = damp(st.moveK, moving ? 1 : 0, moving ? AVATAR.SWING_IN : AVATAR.SWING_OUT, dt);
  if (!moving && st.moveK < 0.002) st.moveK = 0;
  st.sprintK = damp(st.sprintK, moving && inp.sprint ? 1 : 0, AVATAR.SPRINT_RATE, dt);
  if (st.sprintK < 0.001) st.sprintK = 0; else if (st.sprintK > 0.999) st.sprintK = 1;
  st.breathT += dt;

  const sw = clamp(st.moveK, 0, 1);
  const sp = clamp(st.sprintK, 0, 1);
  const a = clamp(st.airK, 0, 1);
  const lk = clamp(st.landK, 0, 1);
  // 앉기 비율 — 1인칭과 같은 eyeCur(1.63→0.90 지수 감쇠)를 그대로 연동. 공중에서는 잠시 풀어 점프 포즈에 넘긴다
  const eye = Number.isFinite(inp.eyeCur) ? inp.eyeCur : MOTION.STAND_EYE;
  const crouchRaw = clamp((MOTION.STAND_EYE - eye) / (MOTION.STAND_EYE - MOTION.CROUCH_EYE), 0, 1);
  const c = crouchRaw * (1 - a);
  const procK = Math.max(c, a, lk);
  const clipOn = (1 - procK) * calmK;   // 클립 위에 얹는 보강 스윙 — 절차 포즈(앉기·점프·착지) 중엔 꺼진다

  // 3) 걷기·달리기 스윙 보강 — 기존 walk 클립 위상(clipPhase)에 동기해 반대 팔·다리로 가산
  //    (클립 실측 ±20°/±15° + 보강 7° → 걷기 총 ±27°/±22°, 달리기 총 ±36°/±38°)
  const legBoostAmp = ((AVATAR.WALK_LEG_AMP - AVATAR.CLIP_LEG_AMP) + ((AVATAR.RUN_LEG_AMP - AVATAR.CLIP_LEG_AMP) - (AVATAR.WALK_LEG_AMP - AVATAR.CLIP_LEG_AMP)) * sp) * sw * clipOn;
  const armBoostAmp = ((AVATAR.WALK_ARM_AMP - AVATAR.CLIP_ARM_AMP) + ((AVATAR.RUN_ARM_AMP - AVATAR.CLIP_ARM_AMP) - (AVATAR.WALK_ARM_AMP - AVATAR.CLIP_ARM_AMP)) * sp) * sw * clipOn * (inp.carry ? AVATAR.CARRY_ARM : 1);
  const phase = Number.isFinite(inp.clipPhase) ? inp.clipPhase : 0;
  const sLeg = Math.sin(TAU * (phase - AVATAR.LEG_PHASE));
  const sArm = Math.sin(TAU * (phase - AVATAR.ARM_PHASE));
  const swingHipL = legBoostAmp * sLeg;
  const swingHipR = -legBoostAmp * sLeg;
  const swingArmL = armBoostAmp * sArm;
  const swingArmR = -armBoostAmp * sArm;
  const swingKneeL = AVATAR.RUN_KNEE * sp * sw * clipOn * Math.max(0, -sLeg);
  const swingKneeR = AVATAR.RUN_KNEE * sp * sw * clipOn * Math.max(0, sLeg);
  const elbowRunL = AVATAR.RUN_ELBOW * sp * sw * clipOn * (0.55 + 0.45 * Math.max(0, sArm));
  const elbowRunR = AVATAR.RUN_ELBOW * sp * sw * clipOn * (0.55 + 0.45 * Math.max(0, -sArm));

  // 4) 대기 호흡 — 정지(이동 엔벨로프 0)·절차 포즈 없음·감소 모션 아님일 때만
  const idleW = (1 - sw) * (1 - procK) * (shakeOn ? 1 : 0);
  const breath = Math.sin((st.breathT / AVATAR.BREATH_PERIOD) * TAU) * idleW;
  const chestLift = AVATAR.BREATH_CHEST * breath;          // m ±0.7cm
  const clavBreath = AVATAR.BREATH_SHOULDER * breath;      // deg
  const armMicro = AVATAR.BREATH_ARM * breath;             // deg
  const spineBreath = -AVATAR.BREATH_SPINE * breath;       // deg (들이쉴 때 살짝 폄)

  // 5) 절차 포즈 — idle 기준 자세에서 고관절·무릎 절대각을 블렌드
  //    앉기는 한쪽 무릎 꿇기(왼 앞다리 세움 · 오른 무릎 바닥)가 기본이고, 앉은 채 걸으면(sw→1) 좌우 대칭 스쿼트로 블렌드한다.
  let hipL = AVATAR.IDLE_HIP[0], hipR = AVATAR.IDLE_HIP[1];
  let knL = IDLE_KNEE[0], knR = IDLE_KNEE[1];
  if (c > 0) {
    const tHipL = AVATAR.KNEEL_HIP_F + (AVATAR.CROUCH_HIP - AVATAR.KNEEL_HIP_F) * sw;
    const tKneeL = AVATAR.KNEEL_KNEE_F + (AVATAR.CROUCH_KNEE - AVATAR.KNEEL_KNEE_F) * sw;
    const tHipR = AVATAR.KNEEL_HIP_B + (AVATAR.CROUCH_HIP - AVATAR.KNEEL_HIP_B) * sw;
    const tKneeR = AVATAR.KNEEL_KNEE_B + (AVATAR.CROUCH_KNEE - AVATAR.KNEEL_KNEE_B) * sw;
    // 뒤(오른)다리 무릎은 초반에 먼저 접혀 발이 들린 뒤 내려온다 — 발끝이 지면을 파고들지 않게(ease-out)
    const cb = 1 - (1 - c) * (1 - c);
    hipL += c * (tHipL - hipL); hipR += c * (tHipR - hipR);
    knL += c * (tKneeL - knL); knR += cb * (tKneeR - knR);
  }
  // 한쪽 무릎 꿇기 비중 — 정지 상태의 앉기(1) ↔ 앉아 걷기(0). 접지·발목·허벅지 회전이 이 비중으로 꿇기 모델과 대칭 스쿼트 사이를 오간다.
  const kneelW = c * (1 - sw);
  // 꿇기 ↔ 앉아 걷기 전환: 오른다리는 무릎을 먼저 접어 발을 들어올리고(step tuck), 발은 다리가 들린 뒤에 편다
  if (c > 0 && sw > 0 && sw < 1) knR += c * AVATAR.KNEEL_STEP_KNEE * sw * Math.pow(1 - sw, AVATAR.KNEEL_STEP_POW);
  if (lk > 0) {
    const lb = lk * (1 - c);   // 착지 쿠션 — 앉아 있으면 절대각 블렌드 대신 추가 굽힘만
    hipL += lb * (AVATAR.LAND_HIP - hipL); hipR += lb * (AVATAR.LAND_HIP - hipR);
    knL += lb * (AVATAR.LAND_KNEE - knL); knR += lb * (AVATAR.LAND_KNEE - knR);
    knL += lk * c * 12; knR += lk * c * 12;
  }
  // 공중 — 다리 살짝 접기(하강 중엔 조금 펴서 착지 준비)
  const fall = clamp(-(Number(inp.vy) || 0) / 4.2, 0, 1);
  const tuck = a * (1 - AVATAR.AIR_FALL_EXTEND * fall);
  hipL += AVATAR.AIR_HIP_L * tuck; knL += AVATAR.AIR_KNEE_L * tuck;
  hipR += AVATAR.AIR_HIP_R * tuck; knR += AVATAR.AIR_KNEE_R * tuck;
  // 앉아 걷기 — 클립이 idle 이므로 player.walkPhase 로 직접 다리 스윙
  const walkPhase = Number(inp.walkPhase) || 0;
  const sW = Math.sin(walkPhase);
  const cw = c * (1 - a) * sw * (0.4 + 0.6 * calmK);
  hipL += AVATAR.CROUCH_WALK_HIP * cw * sW; hipR -= AVATAR.CROUCH_WALK_HIP * cw * sW;
  knL += AVATAR.CROUCH_WALK_KNEE * cw * Math.max(0, -sW);
  knR += AVATAR.CROUCH_WALK_KNEE * cw * Math.max(0, sW);

  // 6) 접지 — 지면에 있는 동안 접지점(발바닥 또는 꿇은 무릎)이 닿을 만큼만 골반을 내린다 → 땅을 파고들지 않음(minY = 0)
  //    공중(a→1)에서는 골반을 내리지 않아 다리를 접은 발이 몸 아래로 뜬다.
  const groundK = 1 - a;
  const shinL = hipL - knL, shinR = hipR - knR;
  const reachL = legReach(hipL, knL), reachR = legReach(hipR, knR);
  //    실측 보정: 깊이 굽힐수록 다리의 옆 성분 때문에 실제 수직 도달이 계산식보다 조금 짧다 → 그만큼만 보정
  const rigOf = (reach) => AVATAR.DEEP_REACH_CAL * clamp((BASE_REACH - reach - 0.06) / 0.2, 0, 1);
  const reachLEff = reachL * (1 - rigOf(reachL));
  const reachREff = reachR * (1 - rigOf(reachR));
  //    다리별 최대 골반 하강 한계 — 왼발은 발바닥(발목선), 오른다리는 꿇을 때 무릎(KNEEL_KNEE_Y)이 지면에 닿는 높이,
  //    앉아 걷기(대칭 스쿼트)에서는 양발 발바닥. 이 최솟값까지 내려 가장 낮은 접지점이 지면에 닿는다.
  const limFootL = BASE_REACH - reachLEff;
  const limFootR = BASE_REACH - reachREff;
  const limKneeR = BASE_REACH + AVATAR.ANKLE_Y - AVATAR.KNEEL_KNEE_Y - AVATAR.LEG_L1 * Math.cos(hipR * RAD);
  const limR = limFootR + (limKneeR - limFootR) * kneelW;
  const pelvisDrop = groundK * Math.max(0, Math.min(limFootL, limR));
  const zL = ankleZ(hipL, knL), zR = ankleZ(hipR, knR);
  // 무게중심: 쪼그려 앉으면 발목이 골반보다 앞으로 나온다 → 골반을 그만큼 뒤로 빼 몸을 접지점 사이에 둔다
  const backShift = Math.max(0, ((zL - IDLE_Z[0]) + (zR - IDLE_Z[1])) / 2);
  const pelvisBack = groundK * backShift;
  // 발목 보정: 정강이 회전을 상쇄해 발바닥을 지면과 나란히(배굴 +)
  //   꿇은 오른발(kneelW)은 종아리를 따라 뒤로 젖혀 발끝이 지면을 짚게 하고, 왼발은 꿇기 자세의 기울기 보정값으로 평평하게 둔다
  const flatFootL = AVATAR.IDLE_SHIN[0] - shinL;
  const flatFootR = AVATAR.IDLE_SHIN[1] - shinR;
  const swFlat = clamp((sw - AVATAR.KNEEL_FLAT_FROM) / (1 - AVATAR.KNEEL_FLAT_FROM), 0, 1);
  const swFlatS = swFlat * swFlat * (3 - 2 * swFlat);
  const wFootR = c * (1 - swFlatS);   // 걷기로 넘어갈 때는 발이 들린 뒤에 펴도록 꿇은 발끝 방향을 유지
  const footL = groundK * (flatFootL + (AVATAR.KNEEL_FOOT_F - flatFootL) * kneelW);
  const footR = groundK * (flatFootR + (AVATAR.KNEEL_FOOT_B - flatFootR) * wFootR);

  // 7) 상체 — 달리기 전경 + 앉기 숙임 + 공중 살짝 + 호흡 미세 신전
  //    ※ Rocketbox Bip01 리그는 고관절(Thigh)이 Bip01_Spine 의 자식이다(엉덩이 뿌리 = Spine).
  //      Spine 을 회전하면 다리까지 함께 돌아가므로 상체 기울임은 Spine 위쪽(Spine1·Spine2)에만 분배한다.
  //    앉기 상체: 한쪽 무릎 꿇기 CROUCH_LEAN(살짝 세움) ↔ 앉아 걷기 CROUCH_WALK_LEAN(숙임) — 걷기 비율 sw 로 블렌드
  const crouchLean = AVATAR.CROUCH_LEAN + (AVATAR.CROUCH_WALK_LEAN - AVATAR.CROUCH_LEAN) * sw;
  const lean = AVATAR.RUN_LEAN * sp * sw * clipOn + crouchLean * c + AVATAR.AIR_LEAN * tuck;
  const leanAll = lean + spineBreath;
  const spine0 = 0, spine1 = leanAll * 0.5, spine2 = leanAll * 0.5;

  // 8) 팔 — 스윙 보강 + 절차 포즈(앉기·공중·착지) + 호흡 미세 각도
  const armSpreadK = shakeOn ? 1 : 0.7;
  const shoulderL = swingArmL + armMicro + AVATAR.CROUCH_ARM * c + AVATAR.AIR_ARM * tuck + AVATAR.LAND_ARM * lk * (1 - c);
  const shoulderR = swingArmR + armMicro + AVATAR.CROUCH_ARM * c + AVATAR.AIR_ARM * tuck + AVATAR.LAND_ARM * lk * (1 - c);
  const elbowL = elbowRunL + AVATAR.CROUCH_ELBOW * c + AVATAR.AIR_ELBOW * tuck;
  const elbowR = elbowRunR + AVATAR.CROUCH_ELBOW * c + AVATAR.AIR_ELBOW * tuck;
  const spreadL = (AVATAR.CROUCH_SPREAD * c + AVATAR.AIR_SPREAD * tuck) * armSpreadK;
  const spreadR = spreadL;
  const clavL = clavBreath, clavR = clavBreath;
  // 앉기 다리 모으기 — CROUCH_ARM 처럼 팔 벌림과 분리해 둔 '허벅지 안쪽 회전'(수직축) 몫. 공중(a→1)에서는 c=0 이라 꺼진다.
  //   왼(앞)다리는 안쪽 회전으로 발끝을 정면에, 꿇은 오른다리는 회전 없이 종아리·발끝을 정면 뒤쪽으로 보낸다.
  const hipTurnL = AVATAR.CROUCH_HIP_TURN * c;
  const hipTurnR = (AVATAR.CROUCH_HIP_TURN + (AVATAR.KNEEL_HIP_TURN_B - AVATAR.CROUCH_HIP_TURN) * kneelW) * c;

  // 9) 결과 포즈 — 관절 회전 오프셋(도) + 골반·척추 위치 오프셋(m)
  const p = st.pose;
  p.procK = procK;
  p.crouchK = c; p.airK = a; p.landK = lk; p.swingK = sw; p.sprintK = sp; p.breath = breath;
  p.clipMode = (moving && procK < 0.15) ? 'walk' : 'idle';
  p.hipL = swingHipL + (hipL - AVATAR.IDLE_HIP[0]);
  p.hipR = swingHipR + (hipR - AVATAR.IDLE_HIP[1]);
  p.kneeL = swingKneeL + (knL - IDLE_KNEE[0]);
  p.kneeR = swingKneeR + (knR - IDLE_KNEE[1]);
  p.footL = footL; p.footR = footR;
  p.shoulderL = shoulderL; p.shoulderR = shoulderR;
  p.elbowL = elbowL; p.elbowR = elbowR;
  p.spreadL = spreadL; p.spreadR = spreadR;
  p.hipTurnL = hipTurnL; p.hipTurnR = hipTurnR;
  p.clavL = clavL; p.clavR = clavR;
  p.spine = [spine0, spine1, spine2];
  p.lean = leanAll;
  p.pelvisDrop = pelvisDrop; p.pelvisBack = pelvisBack; p.chestLift = chestLift;
  p.reachL = reachLEff; p.reachR = reachREff;
  p.legL = hipL; p.legR = hipR;
  // 접지 여유 — 왼발(발목선)·오른다리(꿇으면 무릎, 스쿼트면 발바닥) 중 가장 낮은 접지점. ≥ 0 이면 땅을 파고들지 않는다.
  const clearL = BASE_REACH - pelvisDrop - reachLEff;
  const clearFootR = BASE_REACH - pelvisDrop - reachREff;
  const clearKneeR = BASE_REACH + AVATAR.ANKLE_Y - pelvisDrop - AVATAR.KNEEL_KNEE_Y - AVATAR.LEG_L1 * Math.cos(hipR * RAD);
  const clearR = clearFootR + (clearKneeR - clearFootR) * kneelW;
  p.minFootY = Math.min(clearL, clearR);
  // 클립 위 스윙 보강은 클립 pelvis 애니메이션과 겹쳐 발끝이 수 mm 내려앉을 수 있어, 그만큼 아바타 루트를 살짝 올린다
  p.rootLift = legBoostAmp * AVATAR.SWING_LIFT;      // m — 걷기 ~4mm · 달리기 ~10mm, 잔디/바닥 관통 0 유지
  p.landDip = st.land.dip; p.landImpact = st.landImpact;
  return p;
}
