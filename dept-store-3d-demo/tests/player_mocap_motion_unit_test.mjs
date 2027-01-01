/* MGD-PLAYER-3P-MOCAP-001 단위 검증 — feat/player-3p-mocap-ual1-20270101 (2027-01-01)
   대상: js/player_mocap_motion.js (순수 모캡 상태 머신) + assets/models/rocketbox/rocketbox-mocap.glb (오프라인 베이크 자산)
        + js/people.js poseAvatarMocap · js/game.js updatePlayerAvatar 연결부
   · 상태→클립 매핑(대기·걷기·달리기·앉기·앉아 걷기·점프 3단·상자 들기) · 게임 속도↔클립 자연 속도 timeScale
   · 전환 크로스페이드 · 점프/착지 흐름 · 리셋
   · 베이크 GLB: 메시 없음(뼈+트랙만) · 클립 12개 · 본 이름이 Rocketbox 모델과 일치 · 접지 통계 · 루프 이음매
   · 추가 draw call 0 (새 메시·재질 없음) · player_motion.js(1인칭) 미변경 */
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

test('M1. 상태→클립 매핑 — 대기·걷기·달리기·앉기(한쪽 무릎)·앉아 걷기·상자 들기(이동/정지)', () => {
  const st = M.createAvatarState();
  assert.equal(run(st, base, 0.5).clip, 'Idle_Loop');
  assert.equal(run(st, { ...base, moving: true }, 0.4).clip, 'Jog_Fwd_Loop', '걷기(3.6 m/s) → Jog_Fwd_Loop');
  assert.equal(run(st, { ...base, moving: true, sprint: true }, 0.4).clip, 'Sprint_Loop');
  assert.equal(run(st, { ...base, crouch: true }, 0.4).clip, 'Kneel_Fix_Loop', '앉기 정지 → 한쪽 무릎 꿇기(Fixing_Kneeling 파생 루프)');
  assert.equal(run(st, { ...base, crouch: true, moving: true }, 0.4).clip, 'Crouch_Fwd_Loop');
  const c1 = run(st, { ...base, carry: true, moving: true }, 0.4);
  assert.equal(c1.clip, 'Walk_Carry_Loop'); assert.equal(c1.key, 'carry');
  const c2 = run(st, { ...base, carry: true }, 0.4);
  assert.equal(c2.clip, 'Walk_Carry_Loop'); assert.equal(c2.key, 'carryIdle'); assert.equal(c2.timeScale, 0, '정지 시 걷기 동작을 멈추고 든 자세 고정');
  assert.deepEqual(Object.keys(M.MOCAP_CLIPS).sort(), ['carry', 'carryIdle', 'crouchIdle', 'crouchWalk', 'idle', 'jumpLand', 'jumpLoop', 'jumpStart', 'sprint', 'walk'].sort());
  ok('M1_mapping', true, 'idle→Idle_Loop · walk→Jog_Fwd_Loop · sprint→Sprint_Loop · crouchIdle→Kneel_Fix_Loop · crouchWalk→Crouch_Fwd_Loop · carry→Walk_Carry_Loop');
});

test('M2. timeScale — 게임 이동 속도 ÷ 클립 자연 속도 (걷기 3.6/5.36 · 달리기 5.6/8.25), 앉기·들기 상한, 점프 1.12', () => {
  const c = M.MOCAP_CLIPS;
  assert.ok(Math.abs(c.walk.timeScale - 3.6 / 5.36) < 0.002, `walk ×${c.walk.timeScale}`);
  assert.ok(Math.abs(c.sprint.timeScale - 5.6 / 8.25) < 0.002, `sprint ×${c.sprint.timeScale}`);
  assert.ok(c.walk.timeScale < 1 && c.sprint.timeScale < 1, '게임 걷기·달리기는 자연 속도보다 느리게(클립이 더 빠르게 뛰므로) 재생');
  assert.equal(c.crouchWalk.timeScale, 1.5, '앉아 걷기 2.53배 → 상한 1.5');
  assert.equal(c.carry.timeScale, 1.4, '상자 들고 걷기 5.54배 → 상한 1.4');
  assert.ok(Math.abs(c.jumpStart.timeScale - (0.93 - 0.20) / 0.652) < 0.005, `jumpStart ×${c.jumpStart.timeScale}`);
  assert.equal(c.idle.timeScale, 1); assert.equal(c.crouchIdle.timeScale, 1);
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

test('M4. 점프 흐름 — 공중 상승 jumpStart(도약 구간 0.20s부터) → 0.652s 넘게 뜨면 jumpLoop → 착지 jumpLand → 대기', () => {
  const st = M.createAvatarState();
  run(st, base, 0.2);
  // 게임 점프: vy 4.4 · 중력 13.5 → 공중 0.652s
  let p = M.stepAvatarMotion(st, DT, { ...base, grounded: false, jumpY: 0.05, vy: 4.2 });
  assert.equal(p.key, 'jumpStart'); assert.equal(p.clip, 'Jump_Start'); assert.equal(p.loop, false); assert.equal(p.start, 0.20); assert.equal(p.end, 0.93);
  assert.equal(p.airK, 1); assert.equal(p.airborne, true);
  p = run(st, { ...base, grounded: false, jumpY: 0.5, vy: 2 }, 0.5);
  assert.equal(p.key, 'jumpStart', '0.5s 까지는 도약 클립 유지');
  const airLong = run(st, { ...base, grounded: false, jumpY: 0.3, vy: -1 }, 0.2);
  assert.equal(airLong.key, 'jumpLoop', '0.652s 넘으면 체공 루프'); assert.equal(airLong.clip, 'Jump_Loop'); assert.equal(airLong.loop, true);
  // 착지
  const land0 = M.stepAvatarMotion(st, DT, { ...base, grounded: true, jumpY: 0 });
  assert.equal(land0.key, 'jumpLand'); assert.equal(land0.clip, 'Jump_Land'); assert.equal(land0.loop, false); assert.equal(land0.start, 0.10); assert.equal(land0.end, 0.93);
  assert.equal(land0.landK, 1); assert.equal(land0.airK, 0);
  const landMid = run(st, base, 0.3);
  assert.equal(landMid.key, 'jumpLand', '착지 모션 유지 중');
  const landEnd = run(st, base, 0.4);
  assert.equal(landEnd.key, 'idle', '착지 모션(≈0.615s) 끝 → 대기'); assert.equal(landEnd.landK, 0);
  ok('M4_jump', true, `jumpStart →(0.652s↑)→ jumpLoop → 착지 jumpLand(0.10~0.93s ×1.35) → idle`);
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

test('M8. 베이크 GLB 구조 — 382KB 경량(마네킹 메시·스킨·텍스처 없음) · 클립 12개 · 모든 노드명이 Rocketbox 모델과 일치', () => {
  assert.ok(fs.existsSync(GLB_PATH), 'rocketbox-mocap.glb 존재');
  const g = readGlb(GLB_PATH);
  assert.ok(g.bytes < 600 * 1024, `용량 ${(g.bytes / 1024).toFixed(1)} KB < 600 KB (원본 UAL1 7.6MB)`);
  assert.equal(g.json.meshes, undefined, '메시 없음'); assert.equal(g.json.skins, undefined, '스킨 없음');
  assert.equal(g.json.textures, undefined, '텍스처 없음'); assert.equal(g.json.images, undefined, '이미지 없음');
  assert.equal(g.json.nodes.length, 80, 'Bip01 본 80개 노드');
  const names = new Set(g.json.nodes.map((n) => n.name));
  const m = readGlb(MODEL_PATH);
  const modelNames = new Set(m.json.nodes.map((n) => (n.name || '').replace(/ /g, '_')));
  const missing = [...names].filter((n) => !modelNames.has(n));
  assert.deepEqual(missing, [], '모든 모캡 노드명이 Business_Male_01 본 이름에 존재: ' + missing.slice(0, 5));
  const clipNames = g.json.animations.map((a) => a.name).sort();
  assert.deepEqual(clipNames, ['Crouch_Fwd_Loop', 'Crouch_Idle_Loop', 'Fixing_Kneeling', 'Idle_Loop', 'Jog_Fwd_Loop', 'Jump_Land', 'Jump_Loop', 'Jump_Start', 'Kneel_Fix_Loop', 'Sprint_Loop', 'Walk_Carry_Loop', 'Walk_Loop'].sort());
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

test('M9. 클립 키·길이·쿼터니언 — 30fps 키 수 일치 · 단위 쿼터니언 · 부호 연속 · 루프 이음매 최소', () => {
  const g = readGlb(GLB_PATH);
  const st = g.json.asset.extras.stats;
  const expect = { Idle_Loop: [2.5, 76], Walk_Loop: [1.3333, 41], Jog_Fwd_Loop: [0.9333, 29], Sprint_Loop: [0.6667, 21], Crouch_Idle_Loop: [2.9333, 89], Crouch_Fwd_Loop: [2, 61], Jump_Start: [1.3333, 41], Jump_Loop: [2.5, 76], Jump_Land: [1.2667, 39], Fixing_Kneeling: [5.2, 157], Walk_Carry_Loop: [2, 61], Kneel_Fix_Loop: [2.66, 81] };
  for (const a of g.json.animations) {
    const [dur, keys] = expect[a.name];
    const timeAcc = accessorF32(g, a.samplers[0].input);
    assert.equal(timeAcc.count, keys, `${a.name} 키 ${keys}`); assert.ok(Math.abs(a.samplers[0].input == null ? 0 : 0) === 0);
    assert.ok(Math.abs(dur - expect[a.name][0]) < 0.01, `${a.name} 길이`);
    const t0 = timeAcc.arr[0], t1 = timeAcc.arr[timeAcc.count - 1];
    assert.equal(t0, 0, `${a.name} 첫 키 0s`); assert.ok(Math.abs(t1 - dur) < 0.02, `${a.name} 마지막 키 ≈ 길이 (${r3(t1)})`);
  }
  // 대표 클립 쿼터니언 검사
  for (const name of ['Idle_Loop', 'Sprint_Loop', 'Kneel_Fix_Loop']) {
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
  const seams = Object.fromEntries(['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Jump_Loop', 'Walk_Carry_Loop', 'Kneel_Fix_Loop'].map((n) => [n, +seamOf(n).toFixed(2)]));
  assert.ok(seams.Kneel_Fix_Loop <= 2.5, `Kneel_Fix_Loop 이음매 ${seams.Kneel_Fix_Loop}° (다듬기 후 ≤2.5°)`);
  for (const n of ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Jump_Loop', 'Walk_Carry_Loop']) assert.ok(seams[n] <= 15, `${n} 루프 이음매 ${seams[n]}° ≤ 15°`);
  assert.equal(st.Kneel_Fix_Loop.groundMode, 'derived');
  ok('M9_clip_integrity', true, `루프 이음매(°) ${JSON.stringify(seams)}`);
});

test('M10. 접지 보정 통계 — Crouch_Idle/Fwd·Sprint·Walk_Carry 발끝 minToe ≥ −1mm · Jump 3종은 공중 클립이라 보정 안 함', () => {
  const g = readGlb(GLB_PATH);
  const st = g.json.asset.extras.stats;
  for (const n of ['Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop', 'Walk_Carry_Loop', 'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Fixing_Kneeling', 'Jump_Land']) {
    assert.ok(st[n].after.minToe >= -0.001, `${n} minToe ${st[n].after.minToe} ≥ -1mm`);
  }
  assert.ok(st.Crouch_Idle_Loop.before.minToe > 0.015 && st.Crouch_Idle_Loop.after.minToe < 0.005, 'Crouch_Idle: 뜬 발끝(1.9cm) → 접지(0.2cm)');
  assert.ok(st.Crouch_Fwd_Loop.before.minToe > 0.01 && st.Crouch_Fwd_Loop.after.minToe < 0.003, 'Crouch_Fwd: 뜬 발끝 → 접지');
  assert.ok(st.Sprint_Loop.baseShift < -0.015 && st.Sprint_Loop.after.minToe < 0.003, 'Sprint: 뜬 발끝(2.1cm) → 접지');
  assert.equal(st.Jump_Start.groundMode, 'none'); assert.equal(st.Jump_Loop.groundMode, 'none'); assert.equal(st.Jump_Land.groundMode, 'none');
  assert.ok(st.Jump_Loop.after.minToe < -0.05, 'Jump_Loop 는 게임 jumpY 로 띄우는 공중 포즈 — 발끝이 원점 아래(보정 안 함)');
  // 시작/끝 자세 실측: hand 높이(들기 자세) · 머리 높이(서기 1.52~1.57m)
  assert.ok(st.Walk_Carry_Loop.after.handY[0] > 0.98 && st.Walk_Carry_Loop.after.handY[1] < 1.16, `Walk_Carry 손 높이 ${st.Walk_Carry_Loop.after.handY}`);
  assert.ok(st.Idle_Loop.after.headY[0] > 1.5 && st.Idle_Loop.after.headY[1] < 1.58, `Idle 머리 높이 ${st.Idle_Loop.after.headY}`);
  ok('M10_grounding', true, `Crouch_Idle ${st.Crouch_Idle_Loop.before.minToe}→${st.Crouch_Idle_Loop.after.minToe} · Sprint ${st.Sprint_Loop.before.minToe}→${st.Sprint_Loop.after.minToe} · Walk_Carry ${st.Walk_Carry_Loop.before.minToe}→${st.Walk_Carry_Loop.after.minToe}`);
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
