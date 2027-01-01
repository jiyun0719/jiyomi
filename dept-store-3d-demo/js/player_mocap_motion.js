// MGD-PLAYER-3P-MOCAP-001 — 3인칭 사장 캐릭터 모캡 모션 상태 머신 (순수 계산 모듈 · THREE/DOM 비의존)
// ---------------------------------------------------------------------------------------------
// 절차적 관절 각도 계산(구 player_avatar_motion.js)을 실제 모션캡처 클립으로 통째 교체한다.
//   자산: assets/models/rocketbox/rocketbox-mocap.glb
//         ← Quaternius UAL1/UAL2 Standard(CC0 1.0)를 Rocketbox Bip01 스켈레톤으로 오프라인 리타깃해 구운 경량 GLB
//         (마네킹 메시 없이 뼈 회전 + 골반 위치 트랙만 · tools/mocap/bake_mocap_glb.mjs)
//   이 모듈은 "지금 게임 상태 → 어느 클립을 어떤 속도·시작 위치로" 만 결정한다.
//   실제 AnimationMixer 가중치·크로스페이드는 people.js poseAvatarMocap() 이 적용한다.
//   game.js updatePlayerAvatar() 가 매 프레임 stepAvatarMotion(st, dt, inp) 을 호출한다.
//
// 클립 자연 속도 실측(루트모션판 기준) → 게임 속도에 맞춘 timeScale:
//   걷기   게임 3.6 m/s ↔ Jog_Fwd_Loop  5.36 m/s → ×0.67
//   달리기 게임 5.6 m/s ↔ Sprint_Loop   8.25 m/s → ×0.68
//   앉아 걷기 게임 1.9 m/s ↔ Crouch_Fwd_Loop 0.75 m/s → ×2.53 은 너무 빠르다 → 상한 ×1.5
//   상자 들고 걷기 게임 3.6 m/s ↔ Walk_Carry_Loop 0.65 m/s → ×5.5 는 너무 빠르다 → 상한 ×1.4
//   점프   게임 공중 시간 2×4.4/13.5 = 0.652 s ↔ Jump_Start 도약~접지 구간 0.20~0.93s(0.73s) → ×1.12
//          (점프 클립 3종은 공중 동작이라 게임이 jumpY 로 띄운다 — 접지 보정을 굽지 않았다)

export const MOCAP = Object.freeze({
  FADE: 0.18,              // s — 클립 전환 크로스페이드
  JUMP_AIR_TIME: 0.652,    // s — 게임 점프(vy 4.4 · 중력 13.5) 공중 체류 시간
  LAND_MIN_MOVE: 0.20,     // s — 착지 후 움직이기 시작하면 이 시간 뒤엔 착지 모션을 접고 이동 클립으로 넘어간다
  LAND_MAX: 0.62,          // s — 착지 모션 최대 유지(착지 클립 0.10→0.93s / 1.35 ≈ 0.615s)
  WALK_SPEED: 3.6, SPRINT_SPEED: 5.6, CROUCH_SPEED: 1.9,   // js/game.js updatePlayer() 이동 속도(m/s)
  WALK_NATURAL: 5.36, SPRINT_NATURAL: 8.25, CROUCH_NATURAL: 0.75, CARRY_NATURAL: 0.65,
  CROUCH_TS_MAX: 1.5,
  CARRY_TS_MAX: 1.4,
});

// 게임 상태 키 → 클립 사양
//   clip: rocketbox-mocap.glb 안 클립 이름 · loop: 반복 여부 · timeScale: 재생 배속
//   start/end: (초) 클립 안에서 실제로 쓰는 구간 — 시작 위치와 구간 길이(점프 도약·착지, 들고 서기 고정 자세)
export const MOCAP_CLIPS = Object.freeze({
  idle:       { clip: 'Idle_Loop',        loop: true,  timeScale: 1 },
  walk:       { clip: 'Jog_Fwd_Loop',     loop: true,  timeScale: +(MOCAP.WALK_SPEED / MOCAP.WALK_NATURAL).toFixed(3) },
  sprint:     { clip: 'Sprint_Loop',      loop: true,  timeScale: +(MOCAP.SPRINT_SPEED / MOCAP.SPRINT_NATURAL).toFixed(3) },
  crouchIdle: { clip: 'Kneel_Fix_Loop',   loop: true,  timeScale: 1 },                                        // 한쪽 무릎 꿇고 진열대 정리(앉기 정지)
  crouchWalk: { clip: 'Crouch_Fwd_Loop',  loop: true,  timeScale: Math.min(MOCAP.CROUCH_TS_MAX, +(MOCAP.CROUCH_SPEED / MOCAP.CROUCH_NATURAL).toFixed(2)) },
  jumpStart:  { clip: 'Jump_Start',       loop: false, timeScale: +((0.93 - 0.20) / MOCAP.JUMP_AIR_TIME).toFixed(3), start: 0.20, end: 0.93 },   // 도약~접지
  jumpLoop:   { clip: 'Jump_Loop',        loop: true,  timeScale: 1.25 },                                    // 공중 체공(더 오래 떠 있을 때)
  jumpLand:   { clip: 'Jump_Land',        loop: false, timeScale: 1.35, start: 0.10, end: 0.93 },            // 착지(접지 0.10s) → 기립(0.93s)
  carry:      { clip: 'Walk_Carry_Loop',  loop: true,  timeScale: Math.min(MOCAP.CARRY_TS_MAX, +(MOCAP.WALK_SPEED / MOCAP.CARRY_NATURAL).toFixed(2)) },
  carryIdle:  { clip: 'Walk_Carry_Loop',  loop: false, timeScale: 0, start: 0.04, end: 0.04 },               // 상자 들고 정지 — 두 손 앞으로 든 자세 고정(발 모은 프레임)
});

// 상자 위치(아바타 로컬 m) — Walk_Carry_Loop 손 위치 실측(양손 x ±0.2~0.25 · y 1.03~1.12 · z 0.20~0.24)에 맞춘 상자 중심
export const CARRY_BOX = Object.freeze({ x: 0, y: 1.05, z: 0.22 });

const CLIP_KEYS = Object.keys(MOCAP_CLIPS);

// 게임 상태 키 → 어느 본 클립을 쓰는지 (단위 테스트·QA 용)
export const CLIP_BY_KEY = Object.freeze(Object.fromEntries(CLIP_KEYS.map((k) => [k, MOCAP_CLIPS[k].clip])));

// 모캡 GLB 는 남성 기준 골반 높이(rest pelvis y 0.8952 m)로 굽어 있다. Rocketbox 16종은 같은 Bip01 이지만
// 여성 모델은 골반 휴지 높이가 0.9233 m(다리 길이 0.834 vs 남 0.802) — 그 차이만큼 골반을 올려야 발이 땅을 파고들지 않는다.
// (비슷한 성별 모델끼리는 이 값이 같아 사람.js attachInner 에서 모델별로 한 번 계산한다.)
export const MOCAP_REST_PELVIS_Y = 0.8952;

function emptyPose() {
  return {
    key: 'idle', prevKey: null, clip: MOCAP_CLIPS.idle.clip, loop: true, timeScale: 1, start: 0, end: null,
    fade: 1, airK: 0, landK: 0, crouchK: 0, carry: false, carryPose: false,
    airborne: false, grounded: true, rootLift: 0, transitions: 0,
  };
}

export function createAvatarState() {
  return {
    key: 'idle', prevKey: null, fade: 1, transitions: 0,
    airT: 0, wasAir: false, airPhase: 'start', landT: 0, landing: false,
    crouchK: 0,
    pose: emptyPose(),
  };
}

// 아바타 재생성·시점 전환·층 이동·새 게임/불러오기 시 상태 초기화 (pose 객체 참조는 유지)
export function resetAvatarState(st) {
  const pose = st.pose || emptyPose();
  Object.assign(st, createAvatarState(), { pose });
  Object.assign(pose, emptyPose());
  return st;
}

/*
 * 매 프레임 1회 — 3인칭 사장 아바타 모캡 상태 갱신.
 * inp = {
 *   moving, sprint, crouch,        // updatePlayer() 가 갱신한 이동·앉기 상태
 *   grounded, jumpY, vy,           // 점프 상태 (game.js)
 *   carry,                         // 상자 들고 있음 (G.holding → carryAvatar.visible)
 * }
 */
export function stepAvatarMotion(st, dt, inp = {}) {
  if (!(dt > 0)) dt = 0;
  const airborne = inp.grounded === false || (Number(inp.jumpY) || 0) > 0.001;
  const moving = !!inp.moving;
  const crouch = !!inp.crouch;
  const carry = !!inp.carry;

  // 착지 감지 — 공중 → 지면 전환 프레임에서 착지 모션 시작
  if (airborne) {
    if (!st.wasAir) { st.airT = 0; st.airPhase = 'start'; st.landing = false; }
    st.wasAir = true; st.airT += dt;
    // 도약 클립이 끝나기 전에 아직 공중이면(높은 곳에서 낙하 등) 체공 루프로
    if (st.airPhase === 'start' && st.airT > (MOCAP_CLIPS.jumpStart.end - MOCAP_CLIPS.jumpStart.start) / MOCAP_CLIPS.jumpStart.timeScale) st.airPhase = 'loop';
  } else {
    if (st.wasAir) { st.wasAir = false; st.landing = true; st.landT = 0; }
    if (st.landing) {
      st.landT += dt;
      const earlyOut = moving && st.landT >= MOCAP.LAND_MIN_MOVE;
      if (st.landT >= MOCAP.LAND_MAX || earlyOut) st.landing = false;
    }
    st.airT = 0; st.airPhase = 'start';
  }

  // 상태 → 클립 키 (우선순위: 공중 > 착지 > 앉기 > 상자 들기 > 이동 > 대기)
  let target;
  if (airborne) target = st.airPhase === 'loop' ? 'jumpLoop' : 'jumpStart';
  else if (st.landing) target = 'jumpLand';
  else if (crouch) target = moving ? 'crouchWalk' : 'crouchIdle';
  else if (carry) target = moving ? 'carry' : 'carryIdle';
  else if (moving) target = inp.sprint ? 'sprint' : 'walk';
  else target = 'idle';

  // 전환 — 새 클립은 fade 0 에서 1 로 (이전 클립 가중치 1→0)
  if (target !== st.key) { st.prevKey = st.key; st.key = target; st.fade = 0; st.transitions++; }
  st.fade = MOCAP.FADE > 0 ? Math.min(1, st.fade + (dt > 0 ? dt / MOCAP.FADE : 1)) : 1;
  if (st.fade >= 1) { st.fade = 1; st.prevKey = null; }

  const def = MOCAP_CLIPS[st.key];
  // 앉기·착지·공중 표시용 비율
  st.crouchK = crouch && !airborne ? 1 : 0;

  const p = st.pose;
  p.key = st.key; p.prevKey = st.prevKey;
  p.clip = def.clip; p.loop = def.loop; p.timeScale = def.timeScale;
  p.start = def.start || 0; p.end = def.end === undefined ? null : def.end;
  p.fade = st.fade;
  p.airK = airborne ? 1 : 0;
  p.landK = st.landing ? 1 : 0;
  p.crouchK = st.crouchK;
  p.carry = carry; p.carryPose = carry;
  p.airborne = airborne; p.grounded = !airborne;
  p.rootLift = 0;
  p.transitions = st.transitions;
  return p;
}
