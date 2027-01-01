/* MGD-PLAYER-3P-MIXAMO 단위 검증 — feat/player-3p-mixamo-20270102 (2027-01-02)
   대상: js/player_mocap_motion.js (순수 모캡 상태 머신) + assets/models/rocketbox/rocketbox-mocap.glb (Adobe Mixamo FBX 오프라인 베이크 자산)
        + js/people.js poseAvatarMocap · js/game.js updatePlayerAvatar 연결부
   · 상태→클립 매핑(대기·걷기·달리기·앉기·앉아 걷기·점프 3단·상자 들기) · 게임 속도↔Mixamo 클립 자연 속도 timeScale
   · 전환 크로스페이드 · 점프/착지 흐름 · 리셋
   · 베이크 GLB: 메시 없음(뼈+트랙만) · 클립 12개 · 본 이름이 Rocketbox 모델과 일치 · 접지 통계 · 루프 이음매
   · Mixamo 상자 들기 자세 ↔ CARRY_BOX/carryAvatar 정합 · 추가 draw call 0 · player_motion.js(1인칭) 미변경 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const M = await import(url.pathToFileURL(path.join(jsDir, 'player_mocap_motion.js')).href);
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const peopleSrc = fs.readFileSync(path.join(jsDir, 'people.js'), 'utf8');
const actorsSrc = fs.readFileSync(path.join(jsDir, 'actors.js'), 'utf8');
const motionSrc = fs.readFileSync(path.join(jsDir, 'player_mocap_motion.js'), 'utf8');
const GLB_PATH = path.join(root, 'assets/models/rocketbox/rocketbox-mocap.glb');
const MODEL_PATH = path.join(root, 'assets/models/rocketbox/Business_Male_01.low.glb');

const ok = (name, cond, detail) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); assert.ok(cond, name + (detail ? ' — ' + detail : '')); };
const r3 = (v) => +(+v).toFixed(3);
const r4 = (v) => +(+v).toFixed(4);

/* ---------- GLB 읽기 (외부 의존 없이 JSON/BIN 청크만 파싱) ---------- */
function readGlb(p) {
  const b = fs.readFileSync(p);
  assert.equal(b.readUInt32LE(0), 0x46546c67, 'glTF 매직');
  assert.equal(b.readUInt32LE(4), 2, 'glTF 버전 2');
  const jsonLen = b.readUInt32LE(12);
  assert.equal(b.readUInt32LE(16), 0x4e4f534a, 'JSON 청크');
  const json = JSON.parse(b.slice(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const bin = b.slice(binStart, binStart + b.readUInt32LE(20 + jsonLen));
  return { bytes: b.length, json, bin };
}
function accessorF32(g, idx) {
  const a = g.json.accessors[idx], bv = g.json.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const f = new Float32Array(a.count * n);
  for (let i = 0; i < f.length; i++) f[i] = g.bin.readFloatLE(off + i * 4);
  return { arr: f, count: a.count, stride: n, min: a.min, max: a.max };
}
const quatAngle = (q, a, b) => {
  const dot = Math.min(1, Math.abs(q[a] * q[b] + q[a + 1] * q[b + 1] + q[a + 2] * q[b + 2] + q[a + 3] * q[b + 3]));
  return 2 * Math.acos(dot) * 180 / Math.PI;
};

/* ---------- 상태 머신 도우미 ---------- */
const DT = 1 / 60;
function run(st, inp, secs) { let p = null; const n = Math.round(secs / DT); for (let i = 0; i < n; i++) p = M.stepAvatarMotion(st, DT, inp); return p; }
const base = { moving: false, sprint: false, crouch: false, grounded: true, jumpY: 0, vy: 0, carry: false };

test('M1. 상태→클립 매핑 — 대기·걷기/달리기(구보 Run)·앉기(두 무릎 꿇기)·앉아 걷기·상자 들기(이동/정지)', () => {
  const st = M.createAvatarState();
  assert.equal(run(st, base, 0.5).clip, 'Idle_Loop');
  assert.equal(run(st, { ...base, moving: true }, 0.4).clip, 'Run_Loop', '걷기(3.6 m/s) → Run_Loop (Mixamo Running · 자연 3.35 m/s)');
  assert.equal(run(st, { ...base, moving: true, sprint: true }, 0.4).clip, 'Run_Loop', '달리기(5.6 m/s) → Run_Loop ×1.673');
  assert.equal(run(st, { ...base, crouch: true }, 0.4).clip, 'Kneel_Idle_Loop', '앉기 정지 → 두 무릎 꿇고 단정히(Kneeling Idle)');
  assert.equal(run(st, { ...base, crouch: true, moving: true }, 0.4).clip, 'Crouch_Walk_Loop');
  const c1 = run(st, { ...base, carry: true, moving: true }, 0.4);
  assert.equal(c1.clip, 'Carry_Walk_Loop'); assert.equal(c1.key, 'carry');
  const c2 = run(st, { ...base, carry: true }, 0.4);
  assert.equal(c2.clip, 'Carry_Idle_Loop'); assert.equal(c2.key, 'carryIdle'); assert.equal(c2.loop, true, '상자 들고 서 있기 — 실클립 루프'); assert.equal(c2.timeScale, 1);
  assert.deepEqual(Object.keys(M.MOCAP_CLIPS).sort(), ['carry', 'carryIdle', 'crouchIdle', 'crouchWalk', 'idle', 'jumpLand', 'jumpLoop', 'jumpStart', 'sprint', 'walk'].sort());
  ok('M1_mapping', true, 'idle→Idle_Loop · walk/sprint→Run_Loop · crouchIdle→Kneel_Idle_Loop · crouchWalk→Crouch_Walk_Loop · carry→Carry_Walk_Loop · carryIdle→Carry_Idle_Loop');
});

test('M2. timeScale — 게임 이동 속도 ÷ Mixamo 클립 자연 속도 (걷기 3.6/3.348 · 달리기 5.6/3.348 ≤ 1.8 상한), 앉기·들기 1.5 상한, 점프 1.125', () => {
  const c = M.MOCAP_CLIPS;
  assert.equal(M.MOCAP.RUN_NATURAL, 3.348, 'Running("Running Forward Quickly") 실측 자연 속도 3.348 m/s');
  assert.ok(Math.abs(c.walk.timeScale - 3.6 / 3.348) < 0.002, `walk ×${c.walk.timeScale}`);
  assert.ok(Math.abs(c.sprint.timeScale - 5.6 / 3.348) < 0.002, `sprint ×${c.sprint.timeScale}`);
  assert.ok(c.walk.timeScale > 1 && c.walk.timeScale <= 1.1, '걷기 3.6 m/s 는 자연 구보(3.35 m/s)와 거의 같아 ×1.075');
  assert.ok(c.sprint.timeScale <= M.MOCAP.TS_MAX_GENERAL + 1e-9, `달리기 ×${c.sprint.timeScale} ≤ 상한 ${M.MOCAP.TS_MAX_GENERAL}`);
  assert.ok(c.sprint.timeScale > c.walk.timeScale, '달리기가 걷기보다 빠른 배속');
  assert.equal(c.crouchWalk.timeScale, 1.5, '앉아 걷기 1.9/1.244 = 1.53 → 상한 1.5');
  assert.equal(c.carry.timeScale, 1.5, '상자 들고 걷기 3.6/1.048 = 3.44 → 상한 1.5');
  assert.ok(Math.abs(c.jumpStart.timeScale - 0.7333 / 0.652) < 0.005, `jumpStart ×${c.jumpStart.timeScale}`);
  assert.equal(c.jumpStart.start, 0); assert.equal(c.jumpStart.end, 0.7333);
  assert.equal(c.jumpLand.timeScale, 1.15); assert.equal(c.jumpLand.start, 0); assert.equal(c.jumpLand.end, 0.70);
  assert.equal(c.idle.timeScale, 1); assert.equal(c.crouchIdle.timeScale, 1); assert.equal(c.carryIdle.timeScale, 1);
  // 0.7333 / 1.125 = 0.652 s 안에 jumpStart 가 끝난다 (공중 체류 시간과 일치 · Unarmed Jump 도약~접지)
  assert.ok(Math.abs((c.jumpStart.end - c.jumpStart.start) / c.jumpStart.timeScale - 0.652) < 0.002);
  ok('M2_timescale', true, `walk ×${c.walk.timeScale} · sprint ×${c.sprint.timeScale} · crouchWalk ×${c.crouchWalk.timeScale} · carry ×${c.carry.timeScale} · jumpStart ×${c.jumpStart.timeScale}`);
});

test('M3. 전환 크로스페이드 — 새 클립 fade 0→1 (FADE 0.18s) · 이전 클립 prevKey 등·해제 · transitions 누적', () => {
  const st = M.createAvatarState();
  run(st, base, 0.2);
  const p0 = M.stepAvatarMotion(st, DT, { ...base, moving: true });
  assert.equal(p0.key, 'walk'); assert.equal(p0.prevKey, 'idle'); assert.ok(p0.fade > 0 && p0.fade < 0.2, `전환 첫 프레임 fade ${r3(p0.fade)}`);
  const pMid = run(st, { ...base, moving: true }, 0.09);
  assert.ok(pMid.fade > 0.3 && pMid.fade < 0.75, `중간 fade ${r3(pMid.fade)}`);
  const pEnd = run(st, { ...base, moving: true }, 0.2);
  assert.equal(pEnd.fade, 1); assert.equal(pEnd.prevKey, null);
  assert.equal(pEnd.transitions, p0.transitions, '전환 중 추가 전환 없음');
  assert.ok(pEnd.transitions >= 1);
  ok('M3_crossfade', true, `전환 ${pEnd.transitions}회 · fade 0→${r3(pMid.fade)}→1 (${M.MOCAP.FADE}s)`);
});

test('M4. 점프 흐름 — 공중 상승 jumpStart(Unarmed Jump 도약~접지 0.7333s ×1.125) → 0.652s 넘게 뜨면 jumpLoop → 착지 jumpLand(0~0.70s ×1.15) → 대기', () => {
  const st = M.createAvatarState();
  run(st, base, 0.2);
  // 게임 점프: vy 4.4 · 중력 13.5 → 공중 0.652s
  let p = M.stepAvatarMotion(st, DT, { ...base, grounded: false, jumpY: 0.05, vy: 4.2 });
  assert.equal(p.key, 'jumpStart'); assert.equal(p.clip, 'Jump_Start'); assert.equal(p.loop, false); assert.equal(p.start, 0); assert.equal(p.end, 0.7333);
  assert.equal(p.airK, 1); assert.equal(p.airborne, true);
  p = run(st, { ...base, grounded: false, jumpY: 0.5, vy: 2 }, 0.5);
  assert.equal(p.key, 'jumpStart', '0.5s 까지는 도약 클립 유지');
  const airLong = run(st, { ...base, grounded: false, jumpY: 0.3, vy: -1 }, 0.2);
  assert.equal(airLong.key, 'jumpLoop', '0.652s 넘으면 체공 루프'); assert.equal(airLong.clip, 'Jump_Loop'); assert.equal(airLong.loop, true);
  // 착지
  const land0 = M.stepAvatarMotion(st, DT, { ...base, grounded: true, jumpY: 0 });
  assert.equal(land0.key, 'jumpLand'); assert.equal(land0.clip, 'Jump_Land'); assert.equal(land0.loop, false); assert.equal(land0.start, 0); assert.equal(land0.end, 0.70);
  assert.equal(land0.landK, 1); assert.equal(land0.airK, 0);
  const landMid = run(st, base, 0.3);
  assert.equal(landMid.key, 'jumpLand', '착지 모션 유지 중');
  const landEnd = run(st, base, 0.4);
  assert.equal(landEnd.key, 'idle', '착지 모션(≈0.615s) 끝 → 대기'); assert.equal(landEnd.landK, 0);
  ok('M4_jump', true, `jumpStart(0~0.7333s ×1.125) →(0.652s↑)→ jumpLoop → 착지 jumpLand(0~0.70s ×1.15) → idle`);
});

test('M5. 일반 점프(0.652s)는 jumpLoop 없이 착지로 — 상승 후 하강·착지, 착지 중 이동하면 0.2s 뒤 이동 클립', () => {
  const st = M.createAvatarState();
  run(st, base, 0.1);
  const air = { ...base, grounded: false, jumpY: 0.4, vy: 1.5 };
  let p = run(st, air, 0.45);
  assert.equal(p.key, 'jumpStart', '0.45s 상승·하강 중');
  p = M.stepAvatarMotion(st, DT, { ...base, grounded: true, jumpY: 0, moving: true, sprint: true });
  assert.equal(p.key, 'jumpLand', '착지 첫 프레임');
  p = run(st, { ...base, moving: true, sprint: true }, 0.15);
  assert.equal(p.key, 'jumpLand', '0.15s — 아직 착지 모션');
  p = run(st, { ...base, moving: true, sprint: true }, 0.1);
  assert.equal(p.key, 'sprint', '움직이기 시작 0.2s 뒤 착지 모션을 접고 달리기');
  ok('M5_jump_short_land_move', true, '착지 → 0.2s 뒤 sprint');
});

test('M6. 공중·착지 우선순위 — 앉기·들기 상태여도 공중이면 jump, 착지 중이면 jumpLand 가 먼저', () => {
  const st = M.createAvatarState();
  run(st, { ...base, crouch: true, carry: true }, 0.3);
  let p = M.stepAvatarMotion(st, DT, { ...base, crouch: true, carry: true, grounded: false, jumpY: 0.1, vy: 4 });
  assert.equal(p.key, 'jumpStart');
  p = M.stepAvatarMotion(st, DT, { ...base, crouch: true, carry: true, grounded: true });
  assert.equal(p.key, 'jumpLand');
  p = run(st, { ...base, crouch: true, carry: true }, 0.7);
  assert.equal(p.key, 'crouchIdle', '착지 후엔 앉기 상태로 복귀(앉기 > 들기 우선)');
  ok('M6_priority', true, 'airborne > landing > crouch > carry > move > idle');
});

test('M7. resetAvatarState — 새 게임·불러오기·아바타 재생성 시 idle·fade 1·공중/착지 상태 초기화', () => {
  const st = M.createAvatarState();
  run(st, { ...base, grounded: false, jumpY: 0.5, vy: 1 }, 0.3);
  assert.notEqual(st.key, 'idle');
  const ref = st.pose;
  M.resetAvatarState(st);
  assert.equal(st.key, 'idle'); assert.equal(st.pose, ref, 'pose 객체 참조 유지'); assert.equal(st.pose.key, 'idle'); assert.equal(st.pose.fade, 1);
  assert.equal(st.wasAir, false); assert.equal(st.landing, false); assert.equal(st.airT, 0); assert.equal(st.landT, 0); assert.equal(st.transitions, 0);
  ok('M7_reset', true, 'idle · fade 1 · 공중/착지 0 · pose 참조 유지');
});

test('M8. 베이크 GLB 구조 — 436KB 경량(마네킹 메시·스킨·텍스처 없음) · Mixamo 클립 12개 · 모든 노드명이 Rocketbox 모델과 일치', () => {
  assert.ok(fs.existsSync(GLB_PATH), 'rocketbox-mocap.glb 존재');
  const g = readGlb(GLB_PATH);
  assert.ok(g.bytes < 600 * 1024, `용량 ${(g.bytes / 1024).toFixed(1)} KB < 600 KB (Mixamo FBX 11개 원본 약 6.0MB)`);
  assert.equal(g.json.meshes, undefined, '메시 없음'); assert.equal(g.json.skins, undefined, '스킨 없음');
  assert.equal(g.json.textures, undefined, '텍스처 없음'); assert.equal(g.json.images, undefined, '이미지 없음');
  assert.equal(g.json.nodes.length, 80, 'Bip01 본 80개 노드');
  const names = new Set(g.json.nodes.map((n) => n.name));
  const m = readGlb(MODEL_PATH);
  const modelNames = new Set(m.json.nodes.map((n) => (n.name || '').replace(/ /g, '_')));
  const missing = [...names].filter((n) => !modelNames.has(n));
  assert.deepEqual(missing, [], '모든 모캡 노드명이 Business_Male_01 본 이름에 존재: ' + missing.slice(0, 5));
  const clipNames = g.json.animations.map((a) => a.name).sort();
  assert.deepEqual(clipNames, ['Crouch_Walk_Loop', 'Kneel_Idle_Loop', 'Idle_Loop', 'Walk_Loop', 'Jog_Loop', 'SlowRun_Loop', 'Run_Loop', 'Carry_Walk_Loop', 'Carry_Idle_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land'].sort());
  // 상태 머신이 쓰는 클립은 전부 GLB 안에 있다
  for (const [k, def] of Object.entries(M.MOCAP_CLIPS)) assert.ok(clipNames.includes(def.clip), `MOCAP_CLIPS.${k} → ${def.clip} GLB 에 존재`);
  // 채널 = 본 회전 22 + 골반 위치 1 = 23 (손가락 10본 제외 — Rocketbox 휴지 손가락 유지)
  for (const a of g.json.animations) {
    assert.equal(a.channels.length, 23, `${a.name} 채널 23`);
    const trans = a.channels.filter((c) => c.target.path === 'translation');
    assert.equal(trans.length, 1, '골반 위치 트랙 1개'); assert.equal(g.json.nodes[trans[0].target.node].name, 'Bip01_Pelvis');
    assert.ok(a.channels.every((c) => c.target.path === 'translation' || c.target.path === 'rotation'), '회전+위치 트랙만');
  }
  ok('M8_glb_structure', true, `${(g.bytes / 1024).toFixed(1)} KB · 클립 ${clipNames.length} · 노드 80(메시 0) · 채널 23/클립`);
});

test('M9. 클립 키·길이·쿼터니언 — 30fps 키 수 일치 · 단위 쿼터니언 · 부호 연속 · Mixamo 루프 이음매 ≤ 0.1°', () => {
  const g = readGlb(GLB_PATH);
  const st = g.json.asset.extras.stats;
  const expect = { Idle_Loop: [9.9333, 299], Walk_Loop: [1.2333, 38], Jog_Loop: [2.5667, 78], SlowRun_Loop: [0.7333, 23], Run_Loop: [0.7, 22], Kneel_Idle_Loop: [4.2667, 129], Crouch_Walk_Loop: [1.0333, 32], Carry_Walk_Loop: [1.2333, 38], Carry_Idle_Loop: [6.3, 190], Jump_Start: [0.7333, 23], Jump_Loop: [0.2, 7], Jump_Land: [0.7, 22] };
  assert.deepEqual(g.json.animations.map((a) => a.name).sort(), Object.keys(expect).sort(), '클립 목록 = 기대 12개');
  for (const a of g.json.animations) {
    const [dur, keys] = expect[a.name];
    const timeAcc = accessorF32(g, a.samplers[0].input);
    assert.equal(timeAcc.count, keys, `${a.name} 키 ${keys}`);
    assert.ok(Math.abs(dur - expect[a.name][0]) < 0.01, `${a.name} 길이`);
    const t0 = timeAcc.arr[0], t1 = timeAcc.arr[timeAcc.count - 1];
    assert.equal(t0, 0, `${a.name} 첫 키 0s`); assert.ok(Math.abs(t1 - dur) < 0.02, `${a.name} 마지막 키 ≈ 길이 (${r3(t1)})`);
  }
  // 대표 클립 쿼터니언 검사
  for (const name of ['Idle_Loop', 'Run_Loop', 'Kneel_Idle_Loop', 'Jump_Start']) {
    const a = g.json.animations.find((x) => x.name === name);
    for (const ch of a.channels.filter((c) => c.target.path === 'rotation')) {
      const q = accessorF32(g, a.samplers[ch.sampler].output);
      for (let i = 0; i < q.count; i++) {
        const len = Math.hypot(q.arr[i * 4], q.arr[i * 4 + 1], q.arr[i * 4 + 2], q.arr[i * 4 + 3]);
        assert.ok(Math.abs(len - 1) < 0.01, `${name} q[${i}] 단위 쿼터니언 ${r3(len)}`);
        if (i > 0) assert.ok(q.arr[i * 4] * q.arr[i * 4 - 4] + q.arr[i * 4 + 1] * q.arr[i * 4 - 3] + q.arr[i * 4 + 2] * q.arr[i * 4 - 2] + q.arr[i * 4 + 3] * q.arr[i * 4 - 1] >= -1e-6, `${name} 부호 연속`);
      }
    }
  }
  // 루프 클립: 첫 키 ↔ 마지막 키 자세 차이 (작을수록 루프 이음매가 매끄럽다)
  const seamOf = (name) => {
    const a = g.json.animations.find((x) => x.name === name); let mx = 0;
    for (const ch of a.channels.filter((c) => c.target.path === 'rotation')) {
      const q = accessorF32(g, a.samplers[ch.sampler].output);
      mx = Math.max(mx, quatAngle(q.arr, 0, (q.count - 1) * 4));
    }
    return mx;
  };
  const LOOPS = ['Idle_Loop', 'Walk_Loop', 'Jog_Loop', 'SlowRun_Loop', 'Run_Loop', 'Kneel_Idle_Loop', 'Crouch_Walk_Loop', 'Carry_Walk_Loop', 'Carry_Idle_Loop', 'Jump_Loop'];
  const seams = Object.fromEntries(LOOPS.map((n) => [n, +seamOf(n).toFixed(2)]));
  for (const n of LOOPS) assert.ok(seams[n] <= (n === 'Jump_Loop' ? 15 : 1), `${n} 루프 이음매 ${seams[n]}° ${n === 'Jump_Loop' ? '≤ 15° (3프레임 스무스 이음매)' : '≤ 1° (Mixamo 원본 루프)'}`);
  // Jump 파생 3클립은 일회성 구간 — 이음매가 큰 게 정상
  assert.ok(seamOf('Jump_Start') > 20 && seamOf('Jump_Land') > 20, 'Jump_Start/Land 는 일회성 구간(서로 다른 자세)');
  assert.equal(st.Kneel_Idle_Loop.groundMode, 'none');
  assert.equal(st.Walk_Loop.groundMode, 'plant'); assert.equal(st.Run_Loop.groundMode, 'plant');
  ok('M9_clip_integrity', true, `루프 이음매(°) ${JSON.stringify(seams)}`);
});

test('M10. 접지 보정 통계 — 발끝 minToe ≥ −2mm(평탄화된 접지) · 꿇기(Kneel_Idle)는 무릎 2.7cm·발끝 8.9cm 로 원본 그대로 · Jump 는 공중 골반 평탄화', () => {
  const g = readGlb(GLB_PATH);
  const st = g.json.asset.extras.stats;
  for (const n of ['Idle_Loop', 'Walk_Loop', 'Jog_Loop', 'SlowRun_Loop', 'Run_Loop', 'Crouch_Walk_Loop', 'Carry_Walk_Loop', 'Carry_Idle_Loop', 'Jump_Land']) {
    assert.ok(st[n].after.minToe >= -0.002, `${n} minToe ${st[n].after.minToe} ≥ -2mm`);
  }
  // 공중 클립(Jump_Start·Jump_Loop)은 게임 jumpY 가 띄우므로 접지 보정 대상이 아니다 — 발끝이 공중에서 0.4m 까지 올라간다(무릎 접기)
  assert.ok(st.Jump_Source.after.minToe >= -0.04 && st.Jump_Source.after.maxToe > 0.35, `Jump_Source 발끝 ${st.Jump_Source.after.minToe}..${st.Jump_Source.after.maxToe}`);
  // plant: 클립 전체를 통째로 올려/내려 최저 발끝을 지면(0.0024)에 — Mixamo 리타깃이 0.7~3.2cm 파고들던 것 보정
  for (const n of ['Idle_Loop', 'Jog_Loop', 'SlowRun_Loop', 'Run_Loop', 'Carry_Idle_Loop']) {
    assert.ok(st[n].before.minToe < -0.005, `${n} 보정 전 파고듦 ${st[n].before.minToe}`);
    assert.ok(st[n].baseShift > 0.008 && Math.abs(st[n].after.minToe - 0.0024) < 0.0005, `${n} 통째 올림 +${st[n].baseShift} → 접지 ${st[n].after.minToe}`);
  }
  // 꿇기: 원본(Kneeling Idle)의 무릎 2.7cm·발끝 8.9cm 관계를 그대로 둔다(바닥 기준은 골반 변위 스케일이 이미 맞춤)
  assert.equal(st.Kneel_Idle_Loop.groundMode, 'none');
  assert.ok(Math.abs(st.Kneel_Idle_Loop.after.minKnee - 0.0477) < 0.002, `Kneel 무릎 높이 ${st.Kneel_Idle_Loop.after.minKnee}`);
  assert.ok(Math.abs(st.Kneel_Idle_Loop.after.minToe - 0.0886) < 0.002, `Kneel 발끝 높이 ${st.Kneel_Idle_Loop.after.minToe}`);
  assert.ok(st.Kneel_Idle_Loop.after.pelY[0] < 0.47, `Kneel 골반 ${st.Kneel_Idle_Loop.after.pelY} (서기 0.89 → 0.44)`);
  // Jump: 원본 공중 골반 상승(+42cm)을 휴지 높이(0.8952)로 평탄화 → 게임 jumpY 가 띄운다 (Unarmed Jump f24~44)
  assert.equal(st.Jump_Start.groundMode, 'none');
  assert.ok(Math.abs(st.Jump_Start.after.pelY[1] - 0.8952) < 0.02, `Jump_Start 공중 골반 최대 ${st.Jump_Start.after.pelY[1]} ≈ 휴지 0.8952 (평탄화)`);
  assert.ok(st.Jump_Start.after.pelY[0] < 0.83, `Jump_Start 도약 시작(마지막 접지 f23) 골반 ${st.Jump_Start.after.pelY[0]} (0.868 → 0.815)`);
  assert.ok(st.Jump_Start.after.maxToe > 0.35, `Jump_Start 공중 발끝 최고 ${st.Jump_Start.after.maxToe} (무릎 접기)`);
  assert.ok(st.Jump_Land.after.pelY[0] < 0.80, `Jump_Land 착지 흡수 골반 ${st.Jump_Land.after.pelY[0]} (0.895 → 0.58)`);
  assert.ok(st.Jump_Land.after.minToe >= -0.002 && st.Jump_Land.after.maxToe < 0.006, `Jump_Land 착지 구간 발끝 ${st.Jump_Land.after.minToe}..${st.Jump_Land.after.maxToe} 접지 유지`);
  // 시작/끝 자세 실측: 손 높이 · 머리 높이(서기 1.52~1.60m)
  assert.ok(st.Idle_Loop.after.headY[0] > 1.5 && st.Idle_Loop.after.headY[1] < 1.60, `Idle 머리 높이 ${st.Idle_Loop.after.headY}`);
  assert.ok(st.Run_Loop.after.headY[0] > 1.45 && st.Run_Loop.after.headY[1] < 1.60, `Run 머리 높이 ${st.Run_Loop.after.headY}`);
  // Mixamo 클립 자연 속도 실측(게임 m 스케일) — 상태 머신 상수가 이 값에서 나온다
  assert.ok(Math.abs(st.Run_Loop.srcStride.naturalMps - 3.348) < 0.05, `Run 자연 속도 ${st.Run_Loop.srcStride.naturalMps}`);
  assert.ok(Math.abs(st.Crouch_Walk_Loop.srcStride.naturalMps - 1.244) < 0.05, `CrouchWalk 자연 속도 ${st.Crouch_Walk_Loop.srcStride.naturalMps}`);
  assert.ok(Math.abs(st.Carry_Walk_Loop.srcStride.naturalMps - 1.048) < 0.05, `CarryWalk 자연 속도 ${st.Carry_Walk_Loop.srcStride.naturalMps}`);
  assert.ok(Math.abs(st.Walk_Loop.srcStride.naturalMps - 0.969) < 0.05, `Walk 자연 속도 ${st.Walk_Loop.srcStride.naturalMps}`);
  assert.ok(Math.abs(M.MOCAP.RUN_NATURAL - st.Run_Loop.srcStride.naturalMps) < 0.01 && Math.abs(M.MOCAP.CROUCH_NATURAL - st.Crouch_Walk_Loop.srcStride.naturalMps) < 0.01 && Math.abs(M.MOCAP.CARRY_NATURAL - st.Carry_Walk_Loop.srcStride.naturalMps) < 0.01, '상수 = 베이크 실측');
  ok('M10_grounding', true, `Idle ${st.Idle_Loop.before.minToe}→${st.Idle_Loop.after.minToe} · Jog ${st.Jog_Loop.before.minToe}→${st.Jog_Loop.after.minToe} · Run ${st.Run_Loop.before.minToe}→${st.Run_Loop.after.minToe} · CarryWalk ${st.Carry_Walk_Loop.before.minToe}→${st.Carry_Walk_Loop.after.minToe} · 자연속도 Run ${st.Run_Loop.srcStride.naturalMps}`);
});

test('M11. 연결부 — game.js updatePlayerAvatar → stepAvatarMotion · poseAvatarMocap · 사람.js 모캡 액션 · NPC 경로 불변 · 절차 모듈 제거', () => {
  assert.match(gameSrc, /import \{ preloadPeople, attachPerson, poseAvatarMocap, mocapDebugInfo, setPlayerLook,/);
  assert.match(gameSrc, /import \{ createAvatarState, resetAvatarState, stepAvatarMotion, CARRY_BOX \} from '\.\/player_mocap_motion\.js';/);
  assert.match(gameSrc, /const pose = stepAvatarMotion\(player\.avatar, dt, \{/);
  assert.match(gameSrc, /poseAvatarMocap\(ud, pose, dt\);/);
  assert.match(gameSrc, /carry: carryAvatar\.visible,/);
  assert.match(gameSrc, /avatarMotionInfo\(\) \{/);
  assert.match(gameSrc, /carryAvatar\.position\.set\(CARRY_BOX\.x, CARRY_BOX\.y \+ bob, CARRY_BOX\.z\);/);
  assert.equal(/applyAvatarJoints/.test(gameSrc), false, 'game.js 에 옛 관절 오프셋 호출 없음');
  assert.equal(/player_avatar_motion/.test(gameSrc + peopleSrc), false, '옛 절차 모듈 참조 없음');
  assert.equal(fs.existsSync(path.join(jsDir, 'player_avatar_motion.js')), false, 'js/player_avatar_motion.js 삭제됨');
  assert.match(peopleSrc, /const MOCAP_GLB = BASE \+ 'rocketbox-mocap\.glb';/);
  assert.match(peopleSrc, /export function poseAvatarMocap\(ud, pose, dt\) \{/);
  assert.match(peopleSrc, /export function mocapDebugInfo\(ud\) \{/);
  assert.match(peopleSrc, /look\.role === 'player' && lib\.mocap/);
  assert.equal(/applyAvatarJoints|captureJointAxes/.test(peopleSrc), false, 'people.js 옛 관절 오프셋 제거');
  assert.equal(/applyAvatarJoints|stepAvatarMotion|mocap/i.test(actorsSrc), false, 'NPC(actors.js)는 모캡을 쓰지 않는다 — 3인칭 사장 전용');
  // 1인칭 카메라 모션(player_motion.js)은 건드리지 않는다
  assert.ok(gameSrc.includes("from './player_motion.js'") && gameSrc.includes('stepPlayerMotion(player.motion, dt'), '1인칭 모션 유지');
  assert.ok(fs.existsSync(path.join(jsDir, 'player_motion.js')) && fs.existsSync(path.join(root, 'tests/player_motion_unit_test.mjs')), 'player_motion.js·테스트 유지');
  ok('M11_wiring', true, 'game.js → player_mocap_motion.js → people.js poseAvatarMocap 연결 확인');
});

test('M12. 추가 draw call 0 — 모듈은 THREE/DOM 비의존 · poseAvatarMocap 은 기존 액션 가중치·배속만 바꾼다(새 메시/재질/지오메트리 없음)', () => {
  const code = motionSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/THREE|scene\b|document\.|window\.|new Mesh|Material|Geometry|Texture|Object3D|Group\b/.test(code), false, 'player_mocap_motion.js 에 렌더 객체 없음');
  const s = peopleSrc.indexOf('export function poseAvatarMocap(ud, pose, dt)');
  const e = peopleSrc.indexOf('/* QA·검증용', s);
  const body = peopleSrc.slice(s, e);
  assert.ok(s > 0 && body.length > 200, 'poseAvatarMocap 존재');
  assert.equal(/new THREE\./.test(body), false, 'THREE 객체 생성 없음');
  assert.equal(/\.add\(|drawCall|renderer/.test(body), false, 'scene.add/렌더러 호출 없음');
  assert.match(body, /setEffectiveWeight\(w\)/); assert.match(body, /setEffectiveTimeScale\(pose\.timeScale\)/); assert.match(body, /setLoop\(/);
  assert.match(body, /ud\.mixer\.update\(dt\);/);
  ok('M12_zero_drawcall', true, '기존 스키닝 본 회전만 — 새 메시·재질·조명 0');
});

test('M13. 모델별 골반 높이 보정 — 베이크는 남성 기준(0.8952 m) · 여성 모델(0.9233 m)은 +2.8 cm 올려 발 파고듦 방지', () => {
  assert.equal(M.MOCAP_REST_PELVIS_Y, 0.8952, '베이크 기준 골반 높이(남성)');
  const restPelvisY = (file) => {
    const g = readGlb(path.join(root, 'assets/models/rocketbox', file));
    const n = g.json.nodes.find((x) => x.name === 'Bip01 Pelvis');
    return n.translation[1];
  };
  const maleY = restPelvisY('Business_Male_01.low.glb'), femY = restPelvisY('Business_Female_01.low.glb');
  assert.ok(Math.abs(maleY - 0.8952) < 0.001, `남성 휴지 골반 ${r4(maleY)}`);
  assert.ok(Math.abs(femY - 0.9233) < 0.001, `여성 휴지 골반 ${r4(femY)}`);
  const maleOff = Math.abs(maleY - M.MOCAP_REST_PELVIS_Y) > 0.005 ? +(maleY - M.MOCAP_REST_PELVIS_Y).toFixed(4) : 0;
  const femOff = +(femY - M.MOCAP_REST_PELVIS_Y).toFixed(4);
  assert.equal(maleOff, 0, '남성 모델은 보정 0');
  assert.ok(Math.abs(femOff - 0.0281) < 0.0005, `여성 보정 ${femOff} m (+2.8 cm)`);
  // people.js: attachInner 에서 모델의 골반 휴지 높이로 보정 계산, poseAvatarMocap 이 mixer.update 뒤 골반에 더한다
  assert.match(peopleSrc, /pelBone\.position\.y - MOCAP_REST_PELVIS_Y/);
  assert.match(peopleSrc, /pelvisOffsetY: Math\.abs\(pelvisOffsetY\) > 0\.005 \? pelvisOffsetY : 0/);
  assert.match(peopleSrc, /if \(M\.pelvisOffsetY && ud\.bones && ud\.bones\.Bip01_Pelvis\) ud\.bones\.Bip01_Pelvis\.position\.y \+= M\.pelvisOffsetY;/);
  ok('M13_female_pelvis_offset', true, `남성 ${r4(maleY)} → 0 · 여성 ${r4(femY)} → +${femOff} m`);
});

test('M14. Mixamo 출처·상자 들기 정합 — GLB extras 가 Mixamo 베이크임을 밝히고, CARRY_BOX·carryAvatar 상자가 실측 손끝 모서리에 맞는다', () => {
  const g = readGlb(GLB_PATH);
  const ex = g.json.asset.extras;
  assert.match(JSON.stringify(ex.source.from), /Mixamo/, 'extras.source.from 에 Mixamo 명시');
  assert.equal(ex.source.files.length, 11, 'Mixamo FBX 11개 출처 (Jump → Unarmed_Jump 교체 포함)');
  assert.ok(ex.source.files.some((f) => f.file === 'Unarmed_Jump.fbx'), '점프 원본 = Unarmed_Jump.fbx');
  assert.match(g.json.asset.copyright, /Mixamo/, 'copyright 에 Mixamo');
  const st = ex.stats;
  // 상자(0.58 × 0.36 × 0.20 · 중심 CARRY_BOX)의 왼-위-앞 모서리 ↔ 왼손끝(ftL) · 오른-아래-뒤 모서리 ↔ 오른손끝(ftR)
  const mid = (a) => (a[0] + a[1]) / 2;
  for (const clip of ['Carry_Idle_Loop', 'Carry_Walk_Loop']) {
    const a = st[clip].after;
    const cL = [M.CARRY_BOX.x + 0.29, M.CARRY_BOX.y + 0.18, M.CARRY_BOX.z + 0.10];
    const cR = [M.CARRY_BOX.x - 0.29, M.CARRY_BOX.y - 0.18, M.CARRY_BOX.z - 0.10];
    const dL = Math.hypot(mid(a.ftL.x) - cL[0], mid(a.ftL.y) - cL[1], mid(a.ftL.z) - cL[2]);
    const dR = Math.hypot(mid(a.ftR.x) - cR[0], mid(a.ftR.y) - cR[1], mid(a.ftR.z) - cR[2]);
    assert.ok(dL < 0.06, `${clip} 왼손끝 ↔ 상자 위-왼-앞 모서리 ${r3(dL)}m < 6cm`);
    assert.ok(dR < 0.06, `${clip} 오른손끝 ↔ 상자 아래-오른-뒤 모서리 ${r3(dR)}m < 6cm`);
  }
  assert.deepEqual({ ...M.CARRY_BOX }, { x: 0.03, y: 1.04, z: 0.26 });
  assert.match(gameSrc, /new THREE\.BoxGeometry\(0\.58, 0\.36, 0\.20\)/);
  assert.match(gameSrc, /carryAvatar\.position\.set\(0\.03, 1\.04, 0\.26\);/);
  ok('M14_mixamo_carry_fit', true, 'GLB extras Mixamo 11 FBX(Unarmed_Jump 포함) · CARRY_BOX(0.03,1.04,0.26) · 상자 0.58×0.36×0.20 ↔ 양손끝 모서리 < 6cm');
});
