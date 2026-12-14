// 세미실사형 3D 인물 시스템 — Ready Player Me(rpm.glb) · Mixamo(Michelle.glb)
// + Mixamo 애니메이션(HVGirl.glb의 Idle/Walk)을 레스트 포즈 기준으로 리타겟
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';

const PREFIX = /^mixamorig:?/;
// 손님·직원·사장님이 모두 같은 얼굴이 되지 않도록 여러 모델을 쓴다
const MODELS = {
  rpm: './assets/models/rpm.glb',        // 수염 남성 (기본)
  male: './assets/models/male.glb',      // 정장 남성
  male2: './assets/models/male2.glb',    // 캐주얼 남성
  old: './assets/models/old.glb',        // 중년 신사
  female: './assets/models/female.glb',  // 정장 여성
  female2: './assets/models/female2.glb',// 캐주얼 여성
  michelle: './assets/models/michelle.glb', // 여성 (Mixamo)
  doctor: './assets/models/doctor.glb',  // 젊은 여성 (캐주얼)
};
const SEX_OF = { rpm: 'm', male: 'm', male2: 'm', old: 'm', female: 'f', female2: 'f', michelle: 'f', doctor: 'f' };
const KID_TOP = ['#e8574a', '#f2b21c', '#3aa0d8', '#6ec46a', '#e0699f', '#f7f1e2'];
const KID_BOTTOM = ['#2b3a52', '#8a4a2a', '#3f6a3a', '#4a4f8a', '#b03a4a'];
const ANIM_SRC = './assets/models/HVGirl.glb';

let lib = null;            // { models: {rpm, michelle}, clips: {idle, walk} }
let loading = null;
let failed = false;
const pending = new Set();

export const SKIN = ['#f6e0cd', '#f0d2b6', '#e7c2a2', '#d8ab84', '#c1906a', '#a9744f'];
export const HAIR = ['#141010', '#241a14', '#3a2a1d', '#4d3826', '#6b4a30', '#e8dcc0', '#8d8d92', '#5b2f22'];
export const TOP = ['#20222a', '#2b3a52', '#0f1116', '#c9bda6', '#f2ede2', '#6d2b33', '#3d4a3f', '#4a3b2f', '#5a5f6b'];
export const BOTTOM = ['#1c1e24', '#2e2a26', '#3f4652', '#6b6255', '#232733', '#8b8477'];
export const SHOES = ['#16161a', '#2b211a', '#4a4540', '#6e5b48'];

export const PRESETS = {
  casual_f: { label: '캐주얼 여성', model: 'female2', sex: 'f', skin: '#f0d2b6', hair: '#241a14', top: '#f2ede2', bottom: '#2b3a52', shoes: '#16161a', height: 1.63, build: 0.98 },
  casual_m: { label: '캐주얼 남성', model: 'male2', sex: 'm', skin: '#e7c2a2', hair: '#241a14', top: '#20222a', bottom: '#3f4652', shoes: '#16161a', height: 1.74, build: 1.0 },
  suit_f: { label: '정장 여성', model: 'female', sex: 'f', skin: '#f6e0cd', hair: '#141010', top: '#20222a', bottom: '#1c1e24', shoes: '#16161a', height: 1.65, build: 0.98 },
  suit_m: { label: '정장 남성', model: 'male', sex: 'm', skin: '#e7c2a2', hair: '#241a14', top: '#2b3a52', bottom: '#1c1e24', shoes: '#16161a', height: 1.76, build: 1.0 },
  trendy_f: { label: '트렌디 여성', model: 'female2', sex: 'f', skin: '#f0d2b6', hair: '#4d3826', top: '#c9bda6', bottom: '#6b6255', shoes: '#2b211a', height: 1.62, build: 0.97 },
  ceo_m: { label: '사장님 · 남성', model: 'rpm', sex: 'm', skin: '#e7c2a2', hair: '#141010', top: '#0f1116', bottom: '#16161a', shoes: '#16161a', height: 1.77, build: 1.01 },
  ceo_f: { label: '사장님 · 여성', model: 'female', sex: 'f', skin: '#f6e0cd', hair: '#141010', top: '#0f1116', bottom: '#16111a', shoes: '#16161a', height: 1.66, build: 0.99 },
};

/* 지금 로드된 모델 중에서 성별에 맞는 것을 고른다 (아직 없으면 rpm) */
export function pickModel(sex) {
  const avail = lib ? Object.keys(lib.models) : [];
  const want = avail.filter((k) => SEX_OF[k] === sex);
  const pool = want.length ? want : (avail.length ? avail : ['rpm']);
  return pool[Math.floor(Math.random() * pool.length)];
}

export function peopleReady() { return !!lib; }
export function peopleFailed() { return failed; }
export const PLAYER_PRESET_IDS = Object.keys(PRESETS).filter((k) => k.startsWith('ceo'));

function makeEntry(gltf, idleSrc, walkSrc, srcScene) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const h = box.max.y - box.min.y;
  const entry = { scene, height: isFinite(h) && h > 0.5 ? h : 1.75, minY: box.min.y };
  const clips = {
    idle: retargetClip(idleSrc, srcScene, scene),
    walk: retargetClip(walkSrc, srcScene, scene),
  };
  return { entry, clips };
}

export function preloadPeople() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  // 1) 기본 모델(rpm) + 애니메이션 먼저 — 게임이 바로 시작할 수 있게
  loading = Promise.all([loader.loadAsync(MODELS.rpm), loader.loadAsync(ANIM_SRC)])
    .then(([rpm, src]) => {
      const idleSrc = src.animations.find((a) => a.name === 'Idle') || src.animations[0];
      const walkSrc = src.animations.find((a) => a.name === 'Walking') || src.animations[0];
      lib = { models: {}, clips: {} };
      const { entry, clips } = makeEntry(rpm, idleSrc, walkSrc, src.scene);
      lib.models.rpm = entry; lib.clips.rpm = clips;
      for (const it of [...pending]) attach(it);
      pending.clear();
      // 2) 나머지 모델은 뒤에서 차례로 — 로드되는 대로 새 인물에 쓰인다
      (async () => {
        for (const [key, url] of Object.entries(MODELS)) {
          if (key === 'rpm') continue;
          try {
            const g = await loader.loadAsync(url);
            const { entry, clips: c2 } = makeEntry(g, idleSrc, walkSrc, src.scene);
            lib.models[key] = entry; lib.clips[key] = c2;
          } catch (e) {
            console.warn('[people] 모델 로드 실패', key, e);
          }
        }
      })();
      return lib;
    })
    .catch((err) => {
      console.warn('[people] 모델 로드 실패', err);
      failed = true;
      pending.clear();
      return null;
    });
  return loading;
}

// 레스트 포즈 차이를 보정한 회전 전용 리타겟 (위치 트랙은 단위가 달라 제외)
function retargetClip(clip, srcRoot, dstRoot) {
  if (!clip) return null;
  const srcRest = new Map(), dstRest = new Map();
  srcRoot.traverse((o) => { if (o.isBone) srcRest.set(o.name.replace(PREFIX, ''), o.quaternion.clone()); });
  dstRoot.traverse((o) => { if (o.isBone) dstRest.set(o.name.replace(PREFIX, ''), o.quaternion.clone()); });
  const tracks = [];
  for (const tr of clip.tracks) {
    const [node, prop] = tr.name.split('.');
    if (prop !== 'quaternion') continue;
    const clean = node.replace(PREFIX, '');
    const sr = srcRest.get(clean), dr = dstRest.get(clean);
    if (!sr || !dr) continue;
    const vals = tr.values, out = new Float32Array(vals.length);
    const q = new THREE.Quaternion(), qs = sr.clone().invert(), qd = dr.clone();
    for (let i = 0; i < vals.length; i += 4) {
      q.fromArray(vals, i);
      q.premultiply(qs);
      q.premultiply(qd);
      q.toArray(out, i);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${clean}.quaternion`, Array.from(tr.times), out));
  }
  return new THREE.AnimationClip(cleanName(clip.name), clip.duration, tracks);
}
function cleanName(n) { return String(n || 'clip'); }

let playerLook = null;
export function setPlayerLook(look) { playerLook = look ? { ...look } : null; }

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

/* 손님·직원 기본 룩 — 플레이어가 고른 조합은 NPC 풀에서 제외된다 */
export function personLook(cfg = {}) {
  const role = cfg.role || 'customer';
  const isStaff = role === 'staff';
  const isVip = role === 'vip';
  const sex = cfg.sex || (Math.random() > 0.5 ? 'f' : 'm');
  const look = {
    role, sex,
    model: pickModel(sex),
    skin: pick(SKIN), hair: pick(HAIR), top: pick(TOP), bottom: pick(BOTTOM), shoes: pick(SHOES),
    height: sex === 'm' ? rnd(1.66, 1.79) : rnd(1.55, 1.69),
    build: sex === 'm' ? rnd(1.0, 1.08) : rnd(0.94, 1.02),
  };
  // 어린이 손님 — 키 1.1m 안팎, 통통한 비율, 발랄한 원색 옷
  if (cfg.child) {
    look.child = true;
    look.height = rnd(1.06, 1.20);
    look.build = rnd(1.12, 1.20);
    look.top = pick(KID_TOP);
    look.bottom = pick(KID_BOTTOM);
    look.hair = pick(['#141010', '#241a14', '#3a2a1d', '#4d3826']);
    look.shoes = pick(['#e8574a', '#f2b21c', '#3aa0d8', '#f2ede2']);
  }
  if (isStaff) {
    const g = cfg.grade || 1;
    look.top = g >= 3 ? '#1b1d24' : g === 2 ? '#26313f' : '#4a4741';
    look.bottom = g >= 3 ? '#16181e' : '#2a2f38';
    look.shoes = '#141416';
    look.hair = pick(['#141010', '#241a14', '#3a2a1d']);
    look.height = sex === 'm' ? rnd(1.68, 1.78) : rnd(1.56, 1.66);
    look.build = 1.0;
  } else if (isVip) {
    look.top = pick(['#0f1116', '#2b2118', '#3f2a33', '#1f2a33']);
    look.bottom = pick(['#141416', '#231d19']);
    look.shoes = '#101013';
    look.hair = pick(['#141010', '#241a14', '#4d3826']);
  }
  if (cfg.noModel) look.model = cfg.model || look.model;
  // 사장님과 똑같은 NPC(도플갱어) 방지
  if (playerLook) {
    if (look.model === playerLook.model) {
      if (look.model === 'michelle') {
        look.model = 'rpm';
      } else {
        if (look.hair === playerLook.hair) look.hair = pick(HAIR.filter((h) => h !== playerLook.hair));
        if (look.top === playerLook.top) look.top = pick(TOP.filter((t) => t !== playerLook.top));
        if (look.bottom === playerLook.bottom) look.bottom = pick(BOTTOM.filter((b) => b !== playerLook.bottom));
        if (look.sex === playerLook.sex && look.height && Math.abs(look.height - playerLook.height) < 0.04) look.height += 0.05;
      }
    }
  }
  return look;
}

function tint(base, hex, k = 1) {
  const c = new THREE.Color(hex);
  return new THREE.Color(base.r * c.r * k, base.g * c.g * k, base.b * c.b * k);
}

function styleMaterial(mat, look) {
  const name = (mat.name || '').toLowerCase();
  const m = mat.clone();
  if (name.includes('outfit_top')) {
    m.map = null; m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.aoMap = null; m.alphaMap = null;
    m.color = new THREE.Color(look.top);
    m.roughness = 0.78; m.metalness = 0.02;
  } else if (name.includes('outfit_bottom')) {
    m.map = null; m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.aoMap = null;
    m.color = new THREE.Color(look.bottom);
    m.roughness = 0.82; m.metalness = 0.02;
  } else if (name.includes('outfit_footwear') || name.includes('shoe')) {
    m.map = null; m.normalMap = null; m.roughnessMap = null;
    m.color = new THREE.Color(look.shoes);
    m.roughness = 0.5; m.metalness = 0.05;
  } else if (name.includes('hair')) {
    const hairBase = new THREE.Color('#6b4a30');
    const hair = new THREE.Color(look.hair);
    const hr = Math.min(hair.r / hairBase.r, 2.2), hg = Math.min(hair.g / hairBase.g, 2.2), hb = Math.min(hair.b / hairBase.b, 2.2);
    m.color = new THREE.Color(hr, hg, hb);
    m.roughness = 0.7;
  } else if (name.includes('skin') || name.includes('body')) {
    const base = new THREE.Color('#d9b79a');
    const skin = new THREE.Color(look.skin);
    m.color = new THREE.Color(skin.r / base.r, skin.g / base.g, skin.b / base.b);
    m.roughness = 0.62;
  } else if (name.includes('eye') || name.includes('teeth')) {
    m.roughness = 0.25;
  } else if (look.model === 'michelle') {
    // 단일 아틀라스 텍스처 — 옷 색만 살짝 변주
    m.color = new THREE.Color(0xffffff).lerp(new THREE.Color(look.top), 0.18);
    m.roughness = 0.78;
  }
  m.envMapIntensity = 0.5;
  return m;
}

function attach(it) {
  const { group, look } = it;
  if (!lib) { pending.add(it); return; }
  const model = lib.models[look.model] || lib.models.rpm;
  if (!model) { pending.add(it); return; }
  const clips = lib.clips[look.model] || lib.clips.rpm;
  const obj = SkeletonUtils.clone(model.scene);
  const s = look.height / model.height;
  obj.scale.set(s * (look.build || 1), s, s * (look.build || 1));
  obj.position.y = -model.minY * s;
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      o.material = Array.isArray(o.material) ? o.material.map((mm) => styleMaterial(mm, look)) : styleMaterial(o.material, look);
    }
  });
  group.add(obj);
  const mixer = new THREE.AnimationMixer(obj);
  const walkAct = clips.walk ? mixer.clipAction(clips.walk) : null;
  const idleAct = clips.idle ? mixer.clipAction(clips.idle) : null;
  if (walkAct) { walkAct.play(); walkAct.setEffectiveWeight(0); }
  if (idleAct) { idleAct.play(); idleAct.setEffectiveWeight(1); idleAct.time = Math.random() * idleAct.getClip().duration; }
  const bones = {};
  obj.traverse((o) => { if (o.isBone) bones[o.name.replace(PREFIX, '')] = o; });
  const rest = {};
  for (const k of ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']) if (bones[k]) rest[k] = bones[k].quaternion.clone();
  Object.assign(group.userData, {
    skinned: true, model: obj, mixer, walkAct, idleAct, bones, look, armRest: rest,
    baseY: obj.position.y,
    legL: bones.LeftUpLeg, legR: bones.RightUpLeg, shinL: bones.LeftLeg, shinR: bones.RightLeg,
    armL: bones.LeftArm, armR: bones.RightArm, armLa: bones.LeftForeArm, armRa: bones.RightForeArm,
    spine: bones.Spine, headB: bones.Head, phase: Math.random() * 6.28,
  });
}

export function attachPerson(group, look) {
  const it = { group, look };
  if (lib) attach(it);
  else { pending.add(it); preloadPeople(); }
  return it;
}

// A-포즈(양팔 35~40° 벌어짐)를 몸 옆으로 내리는 보정값 — 걷기 클립 위에 매 프레임 더한다
let ARM_DROP = 0.62;
export function setArmDrop(v) { ARM_DROP = v; }
// 걷기 팔 스윙 감쇠 계수 (0.55 = 스윙 폭 55% 감소)
let ARM_SWING = 0.55;
export function setArmSwing(v) { ARM_SWING = v; }
const ARM_FOREARM_DROP = 0.10;

export function poseSkinned(ud, t, mode, dt, speed = 1.2) {
  if (!ud.skinned) return false;
  const target = mode === 'walk' ? 1 : 0;
  const blend = (ud.walkBlend ?? 0) + (target - (ud.walkBlend ?? 0)) * Math.min(1, dt * 7);
  ud.walkBlend = blend;
  if (ud.walkAct) {
    ud.walkAct.setEffectiveWeight(blend);
    ud.walkAct.timeScale = Math.max(0.6, Math.min(1.6, speed / 1.25));
  }
  if (ud.idleAct) ud.idleAct.setEffectiveWeight(1 - blend * 0.92);
  ud.mixer.update(dt);

  const k = (b, ax, v) => { if (b) b.rotation[ax] += v; };
  // ── 팔 스윙 감쇠: 걷기 클립의 큰 팔 휘젓기를 레스트 자세 쪽으로 55% 당겨
  //    백화점 쇼핑객처럼 차분하게 살랑이게 만든다
  const rs = ud.armRest;
  if (rs && blend > 0.01) {
    const k2 = ARM_SWING * blend;
    if (ud.armL && rs.LeftArm) ud.armL.quaternion.slerp(rs.LeftArm, k2);
    if (ud.armR && rs.RightArm) ud.armR.quaternion.slerp(rs.RightArm, k2);
    if (ud.armLa && rs.LeftForeArm) ud.armLa.quaternion.slerp(rs.LeftForeArm, k2 * 0.7);
    if (ud.armRa && rs.RightForeArm) ud.armRa.quaternion.slerp(rs.RightForeArm, k2 * 0.7);
  }
  // ── 기본 자세 보정: 팔을 몸 옆에 자연스럽게 붙인다 (건달/좀비 걸음 방지)
  if (ud.armL) ud.armL.rotation.z += ARM_DROP;
  if (ud.armR) ud.armR.rotation.z -= ARM_DROP;
  if (ud.armLa) ud.armLa.rotation.z += ARM_FOREARM_DROP;
  if (ud.armRa) ud.armRa.rotation.z -= ARM_FOREARM_DROP;
  // 상체 좌우 뒤뚱거림 완화
  if (ud.spine) { ud.spine.rotation.z *= 0.35; ud.spine.rotation.y *= 0.6; }
  if (ud.headB) ud.headB.rotation.z *= 0.3;
  const sit = mode === 'sit';
  ud.sitBlend = (ud.sitBlend ?? 0) + ((sit ? 1 : 0) - (ud.sitBlend ?? 0)) * Math.min(1, dt * 5);
  const sb = ud.sitBlend;
  if (sb > 0.001) {
    k(ud.legL, 'x', -1.28 * sb);
    k(ud.legR, 'x', -1.28 * sb);
    k(ud.shinL, 'x', 1.2 * sb);
    k(ud.shinR, 'x', 1.2 * sb);
    k(ud.spine, 'x', 0.05 * sb);
    if (ud.model) ud.model.position.y = (ud.baseY || 0) - 0.4 * sb * ((ud.look.height || 1.7) / 1.72);
  }
  if (mode === 'work' || mode === 'scan') {
    const a = Math.sin(t * 4.4 + (ud.phase || 0)) * 0.1;
    k(ud.armR, 'x', 0.42 + a);
    k(ud.armRa, 'x', 0.5);
    k(ud.armL, 'x', 0.14);
  }
  return true;
}

/* 커스터마이저 미리보기용 — 단독 모델 생성 */
export function buildPreviewModel(look) {
  if (!lib) return null;
  const model = lib.models[look.model] || lib.models.rpm;
  const obj = SkeletonUtils.clone(model.scene);
  const s = (look.height || model.height) / model.height;
  obj.scale.set(s, s, s);
  obj.position.y = -model.minY * s;
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = Array.isArray(o.material) ? o.material.map((mm) => styleMaterial(mm, look)) : styleMaterial(o.material, look);
    }
  });
  const mixer = new THREE.AnimationMixer(obj);
  const clips = lib.clips[look.model] || lib.clips.rpm;
  if (clips.idle) { const a = mixer.clipAction(clips.idle); a.play(); }
  return { obj, mixer };
}

export function disposePerson(group) {
  const ud = group.userData;
  if (ud && ud.mixer) { try { ud.mixer.stopAllAction(); } catch (e) {} }
}
