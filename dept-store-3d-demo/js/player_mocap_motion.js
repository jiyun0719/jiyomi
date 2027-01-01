// MGD-PLAYER-3P-MIXAMO — 3인칭 사장 캐릭터 모캡 모션 상태 머신 (순수 계산 모듈 · THREE/DOM 비의존)
// ---------------------------------------------------------------------------------------------
// 절차적 관절 각도 계산(구 player_avatar_motion.js)을 실제 모션캡처 클립으로 통째 교체한다.
//   자산: assets/models/rocketbox/rocketbox-mocap.glb
//         ← Adobe Mixamo(Without Skin · 30 fps · In Place) FBX 클립을 Rocketbox Bip01 스켈레톤으로 오프라인 리타깃해 구운 경량 GLB
//         (마네킹 메시 없이 뼈 회전 + 골반 위치 트랙만 · tools/mocap/bake_mocap_glb.mjs)
//   이 모듈은 "지금 게임 상태 → 어느 클립을 어떤 속도·시작 위치로" 만 결정한다.
//   실제 AnimationMixer 가중치·크로스페이드는 people.js poseAvatarMocap() 이 적용한다.
//   game.js updatePlayerAvatar() 가 매 프레임 stepAvatarMotion(st, dt, inp) 을 호출한다.
//
// 클립 자연 속도 실측(베이크 GLB 의 stride — 접지 구간 발끝 이동 속도, 게임 m 스케일) → 게임 속도에 맞춘 timeScale:
//   걷기   게임 3.6 m/s ↔ Run_Loop(Running"Running Forward Quickly") 3.348 m/s → ×1.075 (자연스러운 구보, 발 미끄러짐 거의 없음)
//   달리기 게임 5.6 m/s ↔ Run_Loop 3.348 m/s → ×1.673 (상한 1.8 이하 · 정확히 속도 일치)
//   앉아 걷기 게임 1.9 m/s ↔ Crouch_Walk_Loop 1.244 m/s → ×1.53 은 상한 → ×1.5
//   상자 들기 게임 3.6 m/s ↔ Carry_Walk_Loop 1.048 m/s → ×3.44 는 너무 빠르다 → 상한 ×1.5
//   점프   게임 공중 시간 2×4.4/13.5 = 0.652 s ↔ Jump_Start 도약~접지 0.7333s → ×1.125 (공중 골반 상승은 게임 jumpY 가 띄운다)
//          착지 Jump_Land 0.70s ×1.15 → 0.609s 동안 유지
//   ※ 자연 Walk(Walking.fbx 0.969 m/s)는 게임 걷기 3.6 m/s 에 3.7배가 필요해 과장 한도를 넘는다 → 구보 Run_Loop 를 쓴다.
//     (Walk_Loop · Jog_Loop · SlowRun_Loop 는 GLB 에 함께 구워 둔 대체 클립 — 상태 머신에서는 쓰지 않는다)

export const MOCAP = Object.freeze({
  FADE: 0.18,              // s — 클립 전환 크로스페이드
  JUMP_AIR_TIME: 0.652,    // s — 게임 점프(vy 4.4 · 중력 13.5) 공중 체류 시간
  LAND_MIN_MOVE: 0.20,     // s — 착지 후 움직이기 시작하면 이 시간 뒤엔 착지 모션을 접고 이동 클립으로 넘어간다
  LAND_MAX: 0.61,          // s — 착지 모션 최대 유지(Jump_Land 0.70s ÷ 1.15 ≈ 0.609s)
  WALK_SPEED: 3.6, SPRINT_SPEED: 5.6, CROUCH_SPEED: 1.9,   // js/game.js updatePlayer() 이동 속도(m/s)
  WALK_NATURAL: 0.97, JOG_NATURAL: 1.65, SLOWRUN_NATURAL: 2.75, RUN_NATURAL: 3.348, CROUCH_NATURAL: 1.244, CARRY_NATURAL: 1.048,   // Mixamo 클립 자연 속도 실측(m/s, 게임 스케일)
  CROUCH_TS_MAX: 1.5,
  CARRY_TS_MAX: 1.5,
  TS_MAX_GENERAL: 1.8,     // 걷기·달리기 배속 상한(과장 한도)
});

// 게임 상태 키 → 클립 사양
//   clip: rocketbox-mocap.glb 안 클립 이름 · loop: 반복 여부 · timeScale: 재생 배속
//   start/end: (초) 클립 안에서 실제로 쓰는 구간 — 시작 위치와 구간 길이(점프 도약·착지)
export const MOCAP_CLIPS = Object.freeze({
  idle:       { clip: 'Idle_Loop',        loop: true,  timeScale: 1 },                                             // Breathing Idle 9.93s
  walk:       { clip: 'Run_Loop',         loop: true,  timeScale: +(MOCAP.WALK_SPEED / MOCAP.RUN_NATURAL).toFixed(3) },     // 3.6 / 3.348 = 1.075 — Running("Running Forward Quickly")
  sprint:     { clip: 'Run_Loop',         loop: true,  timeScale: +(MOCAP.SPRINT_SPEED / MOCAP.RUN_NATURAL).toFixed(3) },   // 5.6 / 3.348 = 1.673
  crouchIdle: { clip: 'Kneel_Idle_Loop',  loop: true,  timeScale: 1 },                                             // 두 무릎 꿇고 단정히 앉기(4.27s)
  crouchWalk: { clip: 'Crouch_Walk_Loop', loop: true,  timeScale: Math.min(MOCAP.CROUCH_TS_MAX, +(MOCAP.CROUCH_SPEED / MOCAP.CROUCH_NATURAL).toFixed(2)) },   // 1.9 / 1.244 = 1.53 → 1.5
  jumpStart:  { clip: 'Jump_Start',       loop: false, timeScale: +(0.7333 / MOCAP.JUMP_AIR_TIME).toFixed(3), start: 0, end: 0.7333 },   // Unarmed Jump 도약~접지 0.7333s ×1.125 = 0.652s (정점 f34 ↔ 게임 정점 0.326s)
  jumpLoop:   { clip: 'Jump_Loop',        loop: true,  timeScale: 1.25 },                                          // 공중 정점(Unarmed Jump f31~37) — 0.2s 루프
  jumpLand:   { clip: 'Jump_Land',        loop: false, timeScale: 1.15, start: 0, end: 0.70 },                     // 착지(접지 f45) → 기립(f66) 0.70s ×1.15 = 0.609s
  carry:      { clip: 'Carry_Walk_Loop',  loop: true,  timeScale: Math.min(MOCAP.CARRY_TS_MAX, +(MOCAP.WALK_SPEED / MOCAP.CARRY_NATURAL).toFixed(2)) },       // 3.6 / 1.048 = 3.44 → 1.5 — Box Walk(상자 들고 걷기)
  carryIdle:  { clip: 'Carry_Idle_Loop',  loop: true,  timeScale: 1 },                                             // 상자 들고 서 있기 6.3s 루프
});

// 상자 위치(아바타 로컬 m) — Mixamo Box Idle/Box Walk(상자 들기) 손 실측에 맞춘 상자 중심.
//   왼손(손끝)이 상자 앞-위-왼 모서리(0.34,1.24,0.36), 오른손이 뒤-아래-오른 모서리(-0.27,0.86,0.14)를 받친다
//   → 상자 0.58 × 0.36 × 0.20 m (game.js carryAvatar) 중심 = (0.03, 1.04, 0.26)
export const CARRY_BOX = Object.freeze({ x: 0.03, y: 1.04, z: 0.26 });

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
