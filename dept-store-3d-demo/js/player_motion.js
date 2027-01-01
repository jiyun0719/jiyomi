// MGD-PLAYER-MOTION-001 — 1인칭 사장 캐릭터 카메라 모션(헤드밥 · 달리기 FOV · 앉기 · 착지 쿠션) 순수 계산 모듈
// 렌더러·THREE·DOM 비의존. game.js 가 매 프레임 stepPlayerMotion() 을 호출하고, 단위 테스트(tests/player_motion_unit_test.mjs)가 직접 검증한다.
// 추가 draw call 0 — 카메라 위치(x/y/z)·회전(z 롤)·FOV 숫자만 바꾼다. 새 메시·재질·조명 없음.

export const MOTION = Object.freeze({
  BASE_FOV: 70,
  SPRINT_FOV_ADD: 7.5,        // 달리기(Shift) 중 FOV 확장 — 70 → 77.5° (lerp, 멀미 없는 폭)

  STAND_EYE: 1.63,
  CROUCH_EYE: 0.90,
  CROUCH_RATE: 11,            // 앉기/일어서기 지수 감쇠 (1/s) — 약 0.2초에 90% 전환, 스냅 없음

  // 헤드밥 — 걷기: 미세한 8자(수평 1배 주기 + 수직 2배 주기) 흔들림, 달리기: 진폭·주파수↑
  WALK_AMP_Y: 0.013,          // m (걷기 수직 ±1.3cm)
  SPRINT_AMP_Y: 0.021,        // m (달리기 수직 ±2.1cm)
  WALK_AMP_X: 0.006,          // m (걷기 수평 ±0.6cm)
  SPRINT_AMP_X: 0.011,        // m (달리기 수평 ±1.1cm)
  WALK_ROLL: 0.0035,          // rad (걷기 카메라 롤 ±0.20°)
  SPRINT_ROLL: 0.0055,        // rad (달리기 ±0.32°)
  BOB_RATE: 14,               // 흔들림 진폭이 목표로 차오르는 속도 (1/s)
  BOB_STOP_RATE: 18,          // 멈출 때 진폭이 꺼지는 속도 (1/s)

  FOV_IN_RATE: 5,             // 달리기 시작 → FOV 확장 (1/s)
  FOV_OUT_RATE: 4,            // 달리기 종료 → FOV 복귀 (1/s)

  // 착지 쿠션 — 착지 직전 낙하 속도(m/s)에 비례한 스프링 침하 (살짝 내려갔다 복귀)
  LAND_K: 140,                // 스프링 강성 (1/s²)
  LAND_C: 19,                 // 감쇠 (1/s) — 과도한 출렁임 없이 한 번 눌렸다 복귀
  LAND_IMPULSE: 0.34,         // 낙하 속도 → 초기 침하 속도 비례 계수
  LAND_MIN_IMPACT: 1.2,       // m/s — 이보다 느린 착지는 쿠션 생략 (4.4m/s 만점 점프의 27%)
  LAND_MAX_IMPACT: 9,         // m/s — 비정상 낙하 속도 상한
  LAND_MAX_DIP: 0.075,        // m — 최대 침하 상한 (멀미 방지)
  LAND_SUBSTEP: 1 / 240,      // 스프링 적분 고정 서브스텝 (프레임 dt 와 무관하게 같은 곡선)

  // 발소리 간격 — 이동 속도(걷기 3.6 · 달리기 5.6 · 앉기 1.9 m/s)에 맞춘 보폭 계수
  STRIDE_WALK: 0.75,
  STRIDE_SPRINT: 0.84,
  STRIDE_CROUCH: 0.60,
});

// 지수 감쇠 보간 — 프레임레이트와 무관하게 같은 시간 상수로 수렴한다.
export function damp(cur, target, rate, dt) {
  if (!(dt > 0)) return cur;
  const k = 1 - Math.exp(-Math.max(0, rate) * dt);
  return cur + (target - cur) * k;
}

export function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// 앉기 눈높이 목표 — 앉으면 0.90m, 서면 1.63m
export function crouchEyeTarget(crouch) { return crouch ? MOTION.CROUCH_EYE : MOTION.STAND_EYE; }

// 발소리 간격 계수 (stepAcc 가 이 값을 넘으면 한 걸음) — 달리면 간격이 짧아져 템포↑
export function stepStride(crouch, sprint) {
  if (crouch) return MOTION.STRIDE_CROUCH;
  return sprint ? MOTION.STRIDE_SPRINT : MOTION.STRIDE_WALK;
}

// 달리기 FOV 목표 — 흔들림 OFF(감소 모션·설정 OFF·UI/엘리베이터)면 확장 없음
export function fovTarget(sprint, shakeOn) {
  return MOTION.BASE_FOV + (sprint && shakeOn ? MOTION.SPRINT_FOV_ADD : 0);
}

export function createMotionState() {
  return {
    bobY: 0, bobX: 0, roll: 0,      // 이번 프레임 카메라에 더할 흔들림 (m, m, rad)
    fov: MOTION.BASE_FOV,           // 현재 FOV (1인칭 적용)
    dip: 0, dipV: 0,                // 착지 쿠션 스프링 (m, m/s) — dip ≤ 0
    moveK: 0, sprintK: 0,           // 흔들림 진폭 엔벨로프 (0~1)
    lastImpact: 0, peakDip: 0,      // 최근 착지 낙하 속도 · 최대 침하 기록(검증용)
    shakeOn: true,
  };
}

// 흔들림·FOV·쿠션을 모두 0(기본 FOV)으로 — 일시정지·태블릿·배치·엘리베이터 등에서 '고정'
export function calmMotion(st) {
  st.bobY = 0; st.bobX = 0; st.roll = 0;
  st.fov = MOTION.BASE_FOV;
  st.moveK = 0; st.sprintK = 0;
  st.dip = 0; st.dipV = 0;
  return st;
}

// 착지 순간 호출 — 착지 직전 낙하 속도(impact = -vy, m/s)에 비례한 초기 침하 속도를 스프링에 넣는다.
// 흔들림 OFF·허용되지 않은 상태(UI 열림 등)면 쿠션 없음. 반환: 실제로 넣은 낙하 속도(0 이면 생략).
export function landPlayerMotion(st, impact, shakeOn = true) {
  st.lastImpact = Math.max(0, Number(impact) || 0);
  st.peakDip = 0;
  if (!shakeOn) return 0;
  const v = clamp(st.lastImpact, 0, MOTION.LAND_MAX_IMPACT);
  if (v < MOTION.LAND_MIN_IMPACT) return 0;
  st.dipV -= v * MOTION.LAND_IMPULSE;
  return v;
}

// 착지 스프링 적분 — 고정 서브스텝(1/240s) 준음함수 오일러. 반환: 이번 dt 의 최저 dip.
export function stepLandingDip(st, dt) {
  let lowest = st.dip;
  if (dt <= 0 || (st.dip === 0 && st.dipV === 0)) { st.dip = 0; st.dipV = 0; return lowest; }
  let left = dt;
  const h = MOTION.LAND_SUBSTEP;
  while (left > 1e-9) {
    const step = Math.min(h, left);
    st.dipV += (-MOTION.LAND_K * st.dip - MOTION.LAND_C * st.dipV) * step;
    st.dip += st.dipV * step;
    if (st.dip < -MOTION.LAND_MAX_DIP) { st.dip = -MOTION.LAND_MAX_DIP; if (st.dipV < 0) st.dipV = 0; }
    if (st.dip > 0) { st.dip = 0; if (st.dipV > 0) st.dipV = 0; }   // 복귀 오버슈트는 눈높이 위로 올리지 않는다
    if (st.dip < lowest) lowest = st.dip;
    left -= step;
  }
  if (st.dip < st.peakDip) st.peakDip = st.dip;
  if (Math.abs(st.dip) < 1e-5 && Math.abs(st.dipV) < 1e-4) { st.dip = 0; st.dipV = 0; }
  return lowest;
}

/*
 * 매 프레임 1회 — 카메라 흔들림 상태 갱신.
 * inp = {
 *   moving, sprint, walkPhase,  // updatePlayer 가 계산한 이동 상태
 *   allowed,                    // 탈 것/UI/배치 등으로 흔들림 금지면 false
 *   shakeOn,                    // 설정 '카메라 흔들림' + prefers-reduced-motion 결과
 *   dt
 * }
 * 흔들림 금지(allowed=false): 헤드밥·롤·FOV 확장은 즉시 0(기본 FOV)으로 고정한다. 착지 쿠션 스프링은 남은 감쇠만 마저 풀린다.
 * 흔들림 OFF(shakeOn=false): 헤드밥·FOV·쿠션 모두 0 — 앉기(ease)만 유지.
 */
export function stepPlayerMotion(st, dt, inp) {
  if (!(dt > 0)) dt = 0;
  const allowed = !!inp.allowed && inp.shakeOn !== false;
  st.shakeOn = !!inp.shakeOn;

  if (!allowed) {
    st.bobY = 0; st.bobX = 0; st.roll = 0;
    st.moveK = 0; st.sprintK = 0;
    st.fov = MOTION.BASE_FOV;
    stepLandingDip(st, dt);
    return st;
  }

  const moving = !!inp.moving;
  const sprint = moving && !!inp.sprint;
  const ph = Number(inp.walkPhase) || 0;

  // 1) 흔들림 진폭 엔벨로프 — 움직일 때 차오르고 멈추면 꺼진다
  st.moveK = damp(st.moveK, moving ? 1 : 0, moving ? MOTION.BOB_RATE : MOTION.BOB_STOP_RATE, dt);
  st.sprintK = damp(st.sprintK, sprint ? 1 : 0, MOTION.BOB_RATE, dt);
  if (!moving && st.moveK < 0.002) st.moveK = 0;
  if (st.moveK === 0) { st.bobY = 0; st.bobX = 0; st.roll = 0; }
  else {
    const k = clamp(st.sprintK, 0, 1);
    const ampY = MOTION.WALK_AMP_Y + (MOTION.SPRINT_AMP_Y - MOTION.WALK_AMP_Y) * k;
    const ampX = MOTION.WALK_AMP_X + (MOTION.SPRINT_AMP_X - MOTION.WALK_AMP_X) * k;
    const ampR = MOTION.WALK_ROLL + (MOTION.SPRINT_ROLL - MOTION.WALK_ROLL) * k;
    // 8자 궤적: 수평 = sin(phase), 수직 = sin(2·phase) — 한 걸음에 좌우 1회·상하 2회
    st.bobY = Math.sin(ph * 2) * ampY * st.moveK;
    st.bobX = Math.sin(ph) * ampX * st.moveK;
    st.roll = Math.sin(ph) * ampR * st.moveK;
  }

  // 2) 달리기 FOV — 부드럽게 확장/복귀
  const ft = fovTarget(sprint, true);
  st.fov = damp(st.fov, ft, ft > st.fov ? MOTION.FOV_IN_RATE : MOTION.FOV_OUT_RATE, dt);
  if (Math.abs(st.fov - ft) < 0.01) st.fov = ft;

  // 3) 착지 쿠션 스프링
  stepLandingDip(st, dt);
  return st;
}

// 1인칭 카메라에 더할 오프셋 — 수평 흔들림은 카메라 오른쪽 벡터(cos yaw, -sin yaw)를 따른다.
export function bobOffsetWorld(st, yaw) {
  return { x: Math.cos(yaw) * st.bobX, z: -Math.sin(yaw) * st.bobX };
}
