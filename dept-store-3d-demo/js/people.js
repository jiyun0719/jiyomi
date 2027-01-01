// 실사 비율 3D 인물 시스템 — Microsoft Rocketbox 16종 (7~8등신, MIT License)
// 공용 스켈레톤(Bip01) 애니메이션(idle · walk · stroll · sit)을 그대로 재생한다.
// ※ 예전 대두 3등신 모델(rpm·male·male2·old·female·female2·michelle·doctor)은 완전히 제거됨.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';

const BASE = './assets/models/rocketbox/';
const ANIM_F = BASE + 'rocketbox-anims-female.glb';
const ANIM_M = BASE + 'rocketbox-anims-male.glb';

/* ================= 16종 모델 ================= */
// role: customer(손님·행인) / staff(정장 직원·캐셔) / guard(보안요원) / delivery(창고·배달) / child(어린이)
const MODELS = {
  f_adult_01: { file: 'Female_Adult_01.low.glb', sex: 'f', role: 'customer' },
  f_adult_02: { file: 'Female_Adult_02.low.glb', sex: 'f', role: 'customer' },
  f_adult_03: { file: 'Female_Adult_03.low.glb', sex: 'f', role: 'customer' },
  f_adult_05: { file: 'Female_Adult_05.low.glb', sex: 'f', role: 'customer' },
  m_adult_01: { file: 'Male_Adult_01.low.glb', sex: 'm', role: 'customer' },
  m_adult_02: { file: 'Male_Adult_02.low.glb', sex: 'm', role: 'customer' },
  m_adult_03: { file: 'Male_Adult_03.low.glb', sex: 'm', role: 'customer' },
  m_adult_05: { file: 'Male_Adult_05.low.glb', sex: 'm', role: 'customer' },
  biz_f_01: { file: 'Business_Female_01.low.glb', sex: 'f', role: 'staff' },
  biz_f_02: { file: 'Business_Female_02.low.glb', sex: 'f', role: 'staff' },
  biz_m_01: { file: 'Business_Male_01.low.glb', sex: 'm', role: 'staff' },
  biz_m_02: { file: 'Business_Male_02.low.glb', sex: 'm', role: 'staff' },
  sec_m_01: { file: 'Security_Male_01.low.glb', sex: 'm', role: 'guard' },
  del_m_01: { file: 'Delivery_Male_01.low.glb', sex: 'm', role: 'delivery' },
  child_f_01: { file: 'Female_Child_01.low.glb', sex: 'f', role: 'child' },
  child_m_01: { file: 'Male_Child_01.low.glb', sex: 'm', role: 'child' },
};

const ADULT_F = ['f_adult_01', 'f_adult_02', 'f_adult_03', 'f_adult_05'];
const ADULT_M = ['m_adult_01', 'm_adult_02', 'm_adult_03', 'm_adult_05'];
const STAFF_F = ['biz_f_01', 'biz_f_02'];
const STAFF_M = ['biz_m_01', 'biz_m_02'];
const KIDS_F = ['child_f_01'];
const KIDS_M = ['child_m_01'];

/* ================= 사장님 프리셋 (모두 실사 비율) ================= */
export const PRESETS = {
  ceo_m: { label: '사장님 · 정장 남성', model: 'biz_m_01', sex: 'm', role: 'player' },
  ceo_f: { label: '사장님 · 정장 여성', model: 'biz_f_01', sex: 'f', role: 'player' },
  biz_m_01: { label: '정장 남성 1', model: 'biz_m_01', sex: 'm', role: 'player' },
  biz_m_02: { label: '정장 남성 2', model: 'biz_m_02', sex: 'm', role: 'player' },
  biz_f_01: { label: '정장 여성 1', model: 'biz_f_01', sex: 'f', role: 'player' },
  biz_f_02: { label: '정장 여성 2', model: 'biz_f_02', sex: 'f', role: 'player' },
  m_adult_01: { label: '캐주얼 남성 1', model: 'm_adult_01', sex: 'm', role: 'player' },
  m_adult_02: { label: '캐주얼 남성 2', model: 'm_adult_02', sex: 'm', role: 'player' },
  m_adult_03: { label: '캐주얼 남성 3', model: 'm_adult_03', sex: 'm', role: 'player' },
  m_adult_05: { label: '캐주얼 남성 4', model: 'm_adult_05', sex: 'm', role: 'player' },
  f_adult_01: { label: '캐주얼 여성 1', model: 'f_adult_01', sex: 'f', role: 'player' },
  f_adult_02: { label: '캐주얼 여성 2', model: 'f_adult_02', sex: 'f', role: 'player' },
  f_adult_03: { label: '캐주얼 여성 3', model: 'f_adult_03', sex: 'f', role: 'player' },
  f_adult_05: { label: '캐주얼 여성 4', model: 'f_adult_05', sex: 'f', role: 'player' },
};
export const PLAYER_PRESET_IDS = Object.keys(PRESETS);
// 예전 세이브의 모델 키를 실사 모델로 옮긴다
const LEGACY_MODEL = {
  rpm: 'biz_m_01', male: 'biz_m_01', male2: 'm_adult_01', old: 'm_adult_03',
  female: 'biz_f_01', female2: 'f_adult_01', michelle: 'f_adult_02', doctor: 'f_adult_03',
};
const normalizeModel = (key) => (MODELS[key] ? key : (LEGACY_MODEL[key] || ''));

// (레거시 호환) 색상 상수 — 실사 모델은 텍스처로 의상이 고정되어 있어 쓰지 않는다
export const SKIN = ['#f6e0cd', '#f0d2b6', '#e7c2a2', '#d8ab84', '#c1906a', '#a9744f'];
export const HAIR = ['#141010', '#241a14', '#3a2a1d', '#4d3826', '#6b4a30', '#e8dcc0', '#8d8d92', '#5b2f22'];
export const TOP = ['#20222a', '#2b3a52', '#0f1116', '#c9bda6', '#f2ede2', '#6d2b33', '#3d4a3f', '#4a3b2f', '#5a5f6b'];
export const BOTTOM = ['#1c1e24', '#2e2a26', '#3f4652', '#6b6255', '#232733', '#8b8477'];
export const SHOES = ['#16161a', '#2b211a', '#4a4540', '#6e5b48'];

let lib = null;            // { models: {key: {scene,height,groundY,clips}}, anims: {f:{...}, m:{...}} }
let loading = null;
let fullyLoaded = false;   // 16종이 모두 로드됐는지 (못 받은 모델은 기본 모델로 대체)
let failed = false;
const pending = new Set();
let playerLook = null;

export const peopleReady = () => !!lib;
export const peopleFailed = () => failed;
export const peopleModelCount = () => (lib ? Object.keys(lib.models).length : 0);
export function peopleLibInfo() {
  if (!lib) return null;
  return {
    models: Object.entries(lib.models).map(([k, v]) => ({ key: k, h: +v.height.toFixed(3), groundY: +v.groundY.toFixed(3), role: MODELS[k].role, sex: MODELS[k].sex })),
    anims: Object.fromEntries(Object.entries(lib.anims).map(([s, a]) => [s, Object.keys(a)])),
  };
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

/* ================= 클립 준비 ================= */
// 1) 걷기 클립 루트 모션 제거 — pelvis 의 X/Z 이동만 0으로 (Y 상하 바운스는 유지)
function stripRootMotion(clip) {
  if (!clip) return null;
  for (const tr of clip.tracks) {
    if (!/pelvis/i.test(tr.name) || !/\.(position|translation)$/.test(tr.name)) continue;
    const v = tr.values;
    if (!v || v.length < 3) continue;
    const x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    tr.needsUpdate = true;
  }
  return clip;
}
const findClip = (list, names) => {
  for (const n of names) { const h = (list || []).find((a) => a.name === n); if (h) return h; }
  for (const n of names) { const h = (list || []).find((a) => a.name.toLowerCase().includes(n)); if (h) return h; }
  return null;
};

function buildAnims(gltf) {
  const list = gltf.animations || [];
  const idle = findClip(list, ['idle']);
  const walk = stripRootMotion(findClip(list, ['walk']));
  const stroll = stripRootMotion(findClip(list, ['stroll']));
  const sit = findClip(list, ['sit_chair_idle', 'sit']);
  return { idle, walk: walk || stroll, stroll: stroll || walk, sit };
}

/* ================= 모델 실측 (스킨 반영 바운딩 박스) ================= */
function measureSkinned(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 600));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i);
      if (o.applyBoneTransform) o.applyBoneTransform(i, v);
      else if (o.boneTransform) o.boneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

function makeEntry(key, gltf) {
  const scene = gltf.scene;
  const box = measureSkinned(scene);
  const h = box.max.y - box.min.y;
  const height = Number.isFinite(h) && h > 0.5 ? h : 1.75;
  // 발바닥이 y=0 에 오도록 (어린이 모델은 원본에서 0.16m 떠 있다)
  const groundY = Number.isFinite(box.min.y) ? box.min.y : 0;
  return { key, scene, height, groundY, clips: null };
}

/* ================= 로드 ================= */
export function preloadPeople() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const loadOne = async (key) => {
    const def = MODELS[key];
    const g = await loader.loadAsync(BASE + def.file);
    const entry = makeEntry(key, g);
    entry.clips = lib.anims[def.sex === 'f' ? 'f' : 'm'];
    lib.models[key] = entry;
    return entry;
  };
  // 1) 애니메이션 + 정장 남성 1종을 먼저 — 게임이 바로 시작할 수 있게
  loading = Promise.all([loader.loadAsync(ANIM_F), loader.loadAsync(ANIM_M)])
    .then(([af, am]) => {
      lib = { models: {}, anims: { f: buildAnims(af), m: buildAnims(am) } };
      return loadOne('biz_m_01').then(() => {
        for (const it of [...pending]) { pending.delete(it); attach(it); }
        // 2) 나머지 15종은 뒤에서 차례로 — 하나 받을 때마다 대기 인물을 붙인다
        (async () => {
          for (const key of Object.keys(MODELS)) {
            if (key === 'biz_m_01') continue;
            try { await loadOne(key); } catch (e) { console.warn('[people] 모델 로드 실패', key, e); }
            if (pending.size) {
              const waits = [...pending];
              pending.clear();
              for (const it of waits) attach(it);
            }
          }
          fullyLoaded = true;
          if (pending.size) {
            const waits = [...pending];
            pending.clear();
            for (const it of waits) attach(it);
          }
        })();
        return lib;
      });
    })
    .catch((err) => {
      console.warn('[people] 모델 로드 실패', err);
      failed = true;
      pending.clear();
      return null;
    });
  return loading;
}

/* ================= 룩 선택 ================= */
const recentModels = [];
export function pickModel(sex, opts = {}) {
  const role = opts.role || 'customer';
  let pool;
  if (role === 'staff') pool = sex === 'f' ? STAFF_F : STAFF_M;
  else if (role === 'guard') pool = ['sec_m_01'];
  else if (role === 'delivery') pool = ['del_m_01'];
  else if (role === 'child') pool = sex === 'f' ? KIDS_F : KIDS_M;
  else pool = sex === 'f' ? ADULT_F : ADULT_M;
  const avail = lib ? pool.filter((k) => lib.models[k]) : [];
  const list = avail.length ? avail : pool;
  // 사장님과 똑같은 모델(도플갱어)·방금 쓴 모델은 피한다
  let filtered = list;
  if (filtered.length > 1 && playerLook && filtered.includes(playerLook.model)) filtered = filtered.filter((k) => k !== playerLook.model);
  const fresh = filtered.filter((k) => !recentModels.includes(k));
  if (fresh.length) filtered = fresh;
  const chosen = pick(filtered.length ? filtered : list);
  recentModels.push(chosen);
  while (recentModels.length > 3) recentModels.shift();
  return chosen;
}

export function personLook(cfg = {}) {
  const role = cfg.role || 'customer';
  const isStaff = role === 'staff';
  const isVip = role === 'vip';
  const isChild = !!cfg.child || role === 'child';
  const sex = cfg.sex || (Math.random() > 0.5 ? 'f' : 'm');
  let model = normalizeModel(cfg.model) || pickModel(isChild ? (Math.random() > 0.5 ? 'f' : 'm') : sex, { role: isChild ? 'child' : isStaff ? 'staff' : role });
  if (isStaff && !cfg.model) model = pickModel(sex, { role: 'staff' });
  const look = {
    role, sex, model,
    child: isChild,
    vip: isVip,
    // (레거시 필드 — 실사 모델은 텍스처로 고정)
    skin: pick(SKIN), hair: pick(HAIR), top: pick(TOP), bottom: pick(BOTTOM), shoes: pick(SHOES),
    height: MODEL_H(model) || (isChild ? 1.4 : sex === 'm' ? 1.78 : 1.65),
    build: 1,
    gait: isChild ? 'walk' : (Math.random() < 0.28 ? 'stroll' : 'walk'),
  };
  return look;
}

function MODEL_H(key) {
  const m = lib && lib.models[key];
  return m ? m.height : 0;
}

/* 룩을 실사 모델 키로 정규화 (세이브·프리셋 호환) */
export function normalizeLook(look) {
  const out = { ...(look || {}) };
  out.model = normalizeModel(out.model) || 'biz_m_01';
  out.sex = MODELS[out.model].sex;
  out.role = out.role || 'player';
  return out;
}

export function setPlayerLook(look) {
  playerLook = look ? normalizeLook({ ...look }) : null;
}

/* ================= MGD-PLAYER-3P-JOINTS-001: 사장 아바타 관절 회전축 =================
   기존 스키닝 리그(Rocketbox Bip01)의 어깨·팔꿈치·고관절·무릎·발목·척추 본을 그대로 회전 피벗으로 쓴다 — 새 메시·재질 없음(추가 draw call 0).
   각 항목: [키, 본 이름, 모델 기준 회전축(+X=캐릭터 왼쪽, +Z=정면)] → 부착 시점의 부모 본 로컬 좌표축으로 변환해 둔다.
   (도형·수치는 js/player_avatar_motion.js 가 계산하고, 이 파일은 축 변환과 쿠터니언 적용만 담당한다.) */
const JOINT_AXES = [
  ['hipL', 'Bip01_L_Thigh', [1, 0, 0]], ['hipR', 'Bip01_R_Thigh', [1, 0, 0]],       // 고관절 굴곡(옆축)
  ['hipTurnL', 'Bip01_L_Thigh', [0, 1, 0]], ['hipTurnR', 'Bip01_R_Thigh', [0, 1, 0]], // 고관절 안쪽 회전(수직축 — 앉을 때 무릎·발끝 정면)
  ['kneeL', 'Bip01_L_Calf', [1, 0, 0]], ['kneeR', 'Bip01_R_Calf', [1, 0, 0]],         // 무릎 굽힘(옆축)
  ['footL', 'Bip01_L_Foot', [1, 0, 0]], ['footR', 'Bip01_R_Foot', [1, 0, 0]],         // 발목(옆축)
  ['shoulderL', 'Bip01_L_UpperArm', [1, 0, 0]], ['shoulderR', 'Bip01_R_UpperArm', [1, 0, 0]],   // 어깨 앞뒤 스윙(옆축)
  ['spreadL', 'Bip01_L_UpperArm', [0, 0, 1]], ['spreadR', 'Bip01_R_UpperArm', [0, 0, 1]],       // 어깨 벌림(정면축)
  ['elbowL', 'Bip01_L_Forearm', [1, 0, 0]], ['elbowR', 'Bip01_R_Forearm', [1, 0, 0]],           // 팔꿈치 굽힘(옆축)
  ['clavL', 'Bip01_L_Clavicle', [0, 0, 1]], ['clavR', 'Bip01_R_Clavicle', [0, 0, 1]],           // 쇄골 거상(정면축)
  ['spine1', 'Bip01_Spine1', [1, 0, 0]], ['spine2', 'Bip01_Spine2', [1, 0, 0]],                 // 상체 숙임·전경(옆축)
];
// 부착 직후(클립 재생 전 bind 자세)에 1회 — 각 본의 회전축을 부모 본 로컬 좌표로 기록
function captureJointAxes(obj) {
  const byName = {}, modelQuat = {};
  const walk = (o, q) => {
    const wq = q.clone().multiply(o.quaternion);
    if (o.isBone) { byName[o.name] = o; modelQuat[o.name] = wq; }
    for (const c of o.children) walk(c, wq);
  };
  walk(obj, new THREE.Quaternion());
  const out = {};
  for (const [key, boneName, wa] of JOINT_AXES) {
    const b = byName[boneName];
    if (!b || !b.parent) continue;
    const pq = (modelQuat[b.parent.name] || new THREE.Quaternion()).clone().invert();
    out[key] = new THREE.Vector3(wa[0], wa[1], wa[2]).applyQuaternion(pq).normalize();
  }
  return out;
}

/* ================= 부착 ================= */
function attach(it) {
  try { return attachInner(it); } catch (e) { (window.__PEOPLE_ERR = window.__PEOPLE_ERR || []).push(String(e && e.stack || e).slice(0, 400)); console.warn('[people] attach 실패', e); pending.add(it); return false; }
}
function attachInner(it) {
  const { group, look } = it;
  if (!lib) { pending.add(it); return; }
  const key = normalizeModel(look.model) || 'biz_m_01';
  // 아직 그 모델이 안 받아졌으면 기다렸다가 붙인다 (전부 끝난 뒤에만 기본 모델로 대체)
  const model = lib.models[key] || (fullyLoaded ? lib.models.biz_m_01 : null);
  if (!model) { pending.add(it); return; }
  if (!lib.models[key]) look.model = model.key;
  const obj = SkeletonUtils.clone(model.scene);
  // 실사 모델은 원래 실측 키(1.6~1.9m) 그대로 — 인위적 스케일 없음
  obj.position.y = -model.groundY;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      // Rocketbox 의 WebP 텍스처(색·노멀·러프니스)를 그대로 살린다 — 단색 덮어쓰기 금지
      m.envMapIntensity = 0.35;
      if (m.map) m.map.anisotropy = 4;
      m.needsUpdate = true;
    }
  });
  group.add(obj);
  const jointAxes = captureJointAxes(obj);   // 클립을 재생하기 전 bind 자세에서 관절 회전축을 잡는다

  const clips = model.clips || (lib.anims[MODELS[key].sex === 'f' ? 'f' : 'm']);
  const mixer = new THREE.AnimationMixer(obj);
  const walkClip = clips[look.gait === 'stroll' ? 'stroll' : 'walk'];
  const walkAct = walkClip ? mixer.clipAction(walkClip) : null;
  const idleAct = clips.idle ? mixer.clipAction(clips.idle) : null;
  const sitAct = clips.sit ? mixer.clipAction(clips.sit) : null;
  for (const a of [walkAct, sitAct]) if (a) { a.play(); a.setEffectiveWeight(0); }
  if (idleAct) { idleAct.play(); idleAct.setEffectiveWeight(1); idleAct.time = Math.random() * idleAct.getClip().duration; }
  if (walkAct) walkAct.time = Math.random() * walkAct.getClip().duration;
  if (sitAct) sitAct.time = Math.random() * sitAct.getClip().duration;
  // 부착 즉시 idle 자세를 한 프레임 반영 — 첫 프레임에 모델 기본 A-포즈(팔 45도)가 보이지 않게
  mixer.update(0.01);

  const bones = {};
  obj.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  Object.assign(group.userData, {
    skinned: true, model: obj, mixer, walkAct, idleAct, sitAct, bones, look,
    baseY: obj.position.y,
    legL: bones.Bip01_L_Thigh, legR: bones.Bip01_R_Thigh,
    shinL: bones.Bip01_L_Calf, shinR: bones.Bip01_R_Calf,
    armL: bones.Bip01_L_UpperArm, armR: bones.Bip01_R_UpperArm,
    armLa: bones.Bip01_L_Forearm, armRa: bones.Bip01_R_Forearm,
    spine: bones.Bip01_Spine, spine2: bones.Bip01_Spine2, headB: bones.Bip01_Head,
    heightM: model.height, groundY: model.groundY,
    phase: Math.random() * 6.28,
    jointAxes,                              // MGD-PLAYER-3P-JOINTS-001: 관절 회전축(부모 본 로컬)
    spine1BaseX: bones.Bip01_Spine1 ? bones.Bip01_Spine1.position.x : 0.153,   // 호흡 상체 상승 기준값
  });
}

export function attachPerson(group, look) {
  const it = { group, look };
  if (lib) attach(it);
  else { pending.add(it); preloadPeople(); }
  return it;
}

// (레거시) 팔 자세 보정 훅 — 이제 클립이 결정한다
export function setArmDrop(v) { return v; }
export function setArmSwing(v) { return v; }

/* ================= 포즈 ================= */
export function poseSkinned(ud, t, mode, dt, speed = 1.2, maxTimeScale = 1.6) {
  if (!ud.skinned) return false;
  const sit = mode === 'sit';
  const walk = mode === 'walk' ? 1 : 0;
  const blend = (ud.walkBlend ?? 0) + (walk - (ud.walkBlend ?? 0)) * Math.min(1, dt * 7);
  ud.walkBlend = blend;
  const sitBlend = (ud.sitBlend ?? 0) + ((sit ? 1 : 0) - (ud.sitBlend ?? 0)) * Math.min(1, dt * 5);
  ud.sitBlend = sitBlend;
  if (ud.walkAct) {
    ud.walkAct.setEffectiveWeight(blend * (1 - sitBlend));
    ud.walkAct.timeScale = Math.max(0.55, Math.min(maxTimeScale, speed / 1.22));   // 3인칭 사장 아바타는 달리기 템포를 위해 상한을 올려 쓴다(maxTimeScale)
  }
  if (ud.idleAct) ud.idleAct.setEffectiveWeight((1 - blend) * (1 - sitBlend));
  if (ud.sitAct) ud.sitAct.setEffectiveWeight(sitBlend);
  ud.mixer.update(dt);
  // 짐(박스)을 들고 있을 때 — 클립 재생 직후 양팔을 앞으로 구부려 받쳐 드는 포즈로 덮어쓴다
  if (ud.carryPose) {
    const bend = (b, x, y, z) => { if (!b) return; b.rotation.x += x; b.rotation.y += y; b.rotation.z += z; };
    // 2026-12-19 시각 검수·손 본 위치 실측: 남·여 모델은 리그 정지 자세가 달라(대기 값이 남 L +0.43 / 여 L -0.03)
    //   같은 각도를 더해도 한쪽 팔이 뒤로 꺾였다 → look.sex 별로 두 손이 상자 옆면(±0.23, 1.03, 0.37)을 받치는 값을 따로 둔다.
    if (ud.look && ud.look.sex === 'f') {
      bend(ud.armL, -0.6, 0.2, -0.3); bend(ud.armR, 1.2, -0.2, 0.3);
      bend(ud.armLa, 0, 0, 0); bend(ud.armRa, 0, 0, 0.2);
    } else {
      bend(ud.armL, 0, -0.4, -0.9); bend(ud.armR, 0, 0, -0.9);
      bend(ud.armLa, -2.0, 0, 0.6); bend(ud.armRa, -1.4, 0, 0.4);
    }
  }
  return true;
}

/* ================= MGD-PLAYER-3P-JOINTS-001: 관절 회전 오프셋 적용 =================
   poseSkinned() 뒤에 호출 — mixer 가 쓴 본 쿠터니언에 회전 오프셋만 곱하고(프리멀티플라이), 골반·Spine1 위치를 살짝 옮긴다.
   새 메시·재질·지오메트리 없음 = 추가 draw call 0. pose 각도 규약은 js/player_avatar_motion.js 머리말 참고. */
const _ajQ = new THREE.Quaternion();
const RAD_DEG = Math.PI / 180;
function _ajRot(bone, axis, deg) {
  if (!bone || !axis || !deg) return;
  _ajQ.setFromAxisAngle(axis, deg * RAD_DEG);
  bone.quaternion.premultiply(_ajQ);
}
export function applyAvatarJoints(ud, pose) {
  if (!ud || !ud.skinned || !ud.jointAxes || !pose) return false;
  const B = ud.bones, A = ud.jointAxes;
  if (!B) return false;
  // 고관절(+앞) · 무릎(+굽힘) · 발목(+배굴) — 옆축 기준 부호는 실측(scripts 검증)으로 확정
  _ajRot(B.Bip01_L_Thigh, A.hipL, -pose.hipL); _ajRot(B.Bip01_R_Thigh, A.hipR, -pose.hipR);
  // 앉을 때 허벅지 안쪽 회전(수직축) — 고관절 굴곡 뒤에 곱해 무릎·정강이·발이 몸 안쪽 정면을 향하게
  _ajRot(B.Bip01_L_Thigh, A.hipTurnL, -pose.hipTurnL); _ajRot(B.Bip01_R_Thigh, A.hipTurnR, pose.hipTurnR);
  _ajRot(B.Bip01_L_Calf, A.kneeL, pose.kneeL); _ajRot(B.Bip01_R_Calf, A.kneeR, pose.kneeR);
  _ajRot(B.Bip01_L_Foot, A.footL, -pose.footL); _ajRot(B.Bip01_R_Foot, A.footR, -pose.footR);
  // 상체 숙임 — Bip01_Spine 은 고관절(Thigh)의 부모라 회전하면 다리까지 돌아간다 → Spine1·Spine2 에만 적용
  _ajRot(B.Bip01_Spine1, A.spine1, pose.spine[1]); _ajRot(B.Bip01_Spine2, A.spine2, pose.spine[2]);
  // 어깨 앞뒤 스윙 · 벌림 · 팔꿈치 · 쇄골(호흡)
  _ajRot(B.Bip01_L_UpperArm, A.shoulderL, -pose.shoulderL); _ajRot(B.Bip01_R_UpperArm, A.shoulderR, -pose.shoulderR);
  _ajRot(B.Bip01_L_UpperArm, A.spreadL, pose.spreadL); _ajRot(B.Bip01_R_UpperArm, A.spreadR, -pose.spreadR);
  _ajRot(B.Bip01_L_Forearm, A.elbowL, -pose.elbowL); _ajRot(B.Bip01_R_Forearm, A.elbowR, -pose.elbowR);
  _ajRot(B.Bip01_L_Clavicle, A.clavL, pose.clavL); _ajRot(B.Bip01_R_Clavicle, A.clavR, -pose.clavR);
  // 골반 하강(접지) · 뒤로(무게중심) — mixer 가 쓴 클립 위치 위에 더한다
  if (B.Bip01_Pelvis) {
    B.Bip01_Pelvis.position.y -= pose.pelvisDrop || 0;
    B.Bip01_Pelvis.position.z -= pose.pelvisBack || 0;
  }
  // 호흡 상체 상승 — Spine.position 은 다리 뿌리라 Spine1 위치로(상체만 ±0.6cm)
  if (B.Bip01_Spine1) B.Bip01_Spine1.position.x = ud.spine1BaseX + (pose.chestLift || 0);
  return true;
}

/* ================= 커스터마이저 미리보기 ================= */
export function buildPreviewModel(look) {
  if (!lib) return null;
  const key = normalizeModel(look.model) || 'biz_m_01';
  const model = lib.models[key] || lib.models.biz_m_01;
  if (!model) return null;
  const obj = SkeletonUtils.clone(model.scene);
  obj.position.y = -model.groundY;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m) { m.envMapIntensity = 0.4; m.needsUpdate = true; }
  });
  const mixer = new THREE.AnimationMixer(obj);
  const clips = model.clips || lib.anims[MODELS[key].sex === 'f' ? 'f' : 'm'];
  if (clips.idle) { const a = mixer.clipAction(clips.idle); a.play(); }
  return { obj, mixer, height: model.height };
}

export function disposePerson(group) {
  const ud = group.userData;
  if (ud && ud.mixer) { try { ud.mixer.stopAllAction(); } catch (e) {} }
}
