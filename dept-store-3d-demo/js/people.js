// 세미실사형 3D 인물 시스템 — Ready Player Me(rpm.glb) · Mixamo(Michelle.glb)
// + Mixamo 애니메이션(HVGirl.glb의 Idle/Walk)을 레스트 포즈 기준으로 리타겟
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';

// Mixamo 프리픽스 변형(mixamorig:·mixamorig1:·mixamorig_ 등)을 모두 걷어낸다
const PREFIX = /^mixamorig[:_]?\d*[:_]?/i;
const cleanName = (n) => String(n || '').replace(PREFIX, '');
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
// 지금까지 로드된 모델 수 — 로딩 대기·검수용
export function peopleModelCount() { return lib ? Object.keys(lib.models).length : 0; }
export function peopleFailed() { return failed; }
export const PLAYER_PRESET_IDS = Object.keys(PRESETS).filter((k) => k.startsWith('ceo'));

/* 클립 이름 찾기 — Idle / Walk(Walking·Run) */
function findClip(list, keys) {
  const arr = list || [];
  for (const k of keys) {
    const hit = arr.find((a) => String(a.name || '').toLowerCase() === k);
    if (hit) return hit;
  }
  for (const k of keys) {
    const hit = arr.find((a) => String(a.name || '').toLowerCase().includes(k));
    if (hit) return hit;
  }
  return null;
}

function makeEntry(gltf, idleSrc, walkSrc, srcScene) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const h = box.max.y - box.min.y;
  const entry = { scene, height: isFinite(h) && h > 0.5 ? h : 1.75, minY: box.min.y };
  // 모델에 자기 Idle·Walk 클립이 있으면 그것을 그대로 쓴다 (리타겟 왜곡 없음)
  const ownIdle = findClip(gltf.animations, ['idle']);
  const ownWalk = findClip(gltf.animations, ['walk', 'walking', 'run']);
  if (ownIdle && ownWalk) {
    return { entry, clips: { idle: ownIdle, walk: ownWalk, own: true, src: 'own' } };
  }
  // 없으면 HVGirl(Mixamo) 클립을 월드 공간 리타겟으로 옮긴다
  const clips = {
    idle: retargetWorld(idleSrc, srcScene, scene),
    walk: retargetWorld(walkSrc, srcScene, scene),
    own: false, src: 'HVGirl',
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

/* ================= 월드 공간 리타겟 =================
   본의 로컬 쿼터니언만 옮기면 부모 본의 축이 다른 모델에서 팔이 앞으로 뻗거나(좀비)
   허리가 꺾인다. 그래서 '월드 회전의 변화량'을 옮긴다:
     deltaWorld(t) = qWorldSrc(t) · inv(qWorldSrcRest)
     qWorldDst(t) = deltaWorld(t) · qWorldDstRest
     qLocalDst(t) = inv(qWorldDstParent(t)) · qWorldDst(t)
   트랙 이름은 대상 본의 실제 이름을 쓴다(프리픽스가 달라도 바인딩되도록). */
function boneHierarchy(root) {
  const list = [];
  const rootQ = new THREE.Quaternion();
  root.updateMatrixWorld(true);
  root.getWorldQuaternion(rootQ);
  root.traverse((o) => {
    if (!o.isBone) return;
    let p = o.parent;
    while (p && !p.isBone) p = p.parent;
    const parent = p ? list.findIndex((x) => x.bone === p) : -1;
    const wq = new THREE.Quaternion();
    o.getWorldQuaternion(wq);
    // 본 위에 붙은 비-본 노드(Armature·Character·Idle 등)의 월드 회전 —
    // 이걸 빼고 계산하면 Z-up(+90°X) 모델이 통째로 눕는다
    const pw = new THREE.Quaternion();
    ((parent >= 0 ? list[parent].bone : o.parent) || root).getWorldQuaternion(pw);
    list.push({ bone: o, key: cleanName(o.name), parent, parentWorld: pw, local: o.quaternion.clone(), world: wq });
  });
  return { list, rootQ };
}

function sampleQuat(track, t, out) {
  const times = track.times, vals = track.values;
  const n = times.length;
  if (n === 0) return out.identity();
  if (t <= times[0]) return out.fromArray(vals, 0);
  if (t >= times[n - 1]) return out.fromArray(vals, (n - 1) * 4);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid; else hi = mid;
  }
  const span = times[hi] - times[lo] || 1;
  const k = (t - times[lo]) / span;
  const a = new THREE.Quaternion().fromArray(vals, lo * 4);
  const b = new THREE.Quaternion().fromArray(vals, hi * 4);
  return out.copy(a).slerp(b, k);
}

function retargetWorld(clip, srcRoot, dstRoot, fps = 30) {
  if (!clip) return null;
  const S = boneHierarchy(srcRoot), D = boneHierarchy(dstRoot);
  const tracks = new Map();
  for (const tr of clip.tracks) {
    const [node, prop] = tr.name.split('.');
    if (prop !== 'quaternion') continue;
    const key = cleanName(node);
    if (!tracks.has(key)) tracks.set(key, tr);
  }
  const srcIdx = new Map(S.list.map((x, i) => [x.key, i]));
  const dstIdx = new Map(D.list.map((x, i) => [x.key, i]));
  const sKids = new Map(), dKids = new Map();
  for (let i = 0; i < S.list.length; i++) {
    const p = S.list[i].parent;
    if (p >= 0) { if (!sKids.has(p)) sKids.set(p, []); sKids.get(p).push(i); }
  }
  for (let i = 0; i < D.list.length; i++) {
    const p = D.list[i].parent;
    if (p >= 0) { if (!dKids.has(p)) dKids.set(p, []); dKids.get(p).push(i); }
  }
  const restLocalS = S.list.map((x) => x.local.clone());
  const restLocalD = D.list.map((x) => x.local.clone());

  // 대상 본마다 '방향을 맞출 기준 자식 본'을 정한다 (이름이 양쪽에 있는 자식)
  const aimChild = new Map();  // dst index -> dst child index
  for (let di = 0; di < D.list.length; di++) {
    const si = srcIdx.get(D.list[di].key);
    if (si === undefined) continue;
    const sChildren = sKids.get(si) || [];
    const dChildren = dKids.get(di) || [];
    for (const sc of sChildren) {
      const scName = S.list[sc].key;
      const match = dChildren.find((dc) => D.list[dc].key === scName);
      if (match !== undefined) { aimChild.set(di, match); break; }
    }
  }

  const dur = Math.max(0.01, clip.duration || 0.5);
  const steps = Math.max(2, Math.round(dur * fps));
  const times = new Array(steps);
  const vals = new Map();   // dst index -> Float32Array
  for (const di of aimChild.keys()) vals.set(di, new Float32Array(steps * 4));
  // 대상 본 중 소스에 있는데 자식이 없는 말단(발·손끝)은 로컬 회전을 그대로 옮긴다
  const leafCopy = new Set();
  for (let di = 0; di < D.list.length; di++) {
    if (aimChild.has(di)) continue;
    const si = srcIdx.get(D.list[di].key);
    if (si === undefined) continue;
    if ((dKids.get(di) || []).length === 0) leafCopy.add(di);
  }

  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3();
  const dS = new THREE.Vector3(), dD = new THREE.Vector3();
  const qAim = new THREE.Quaternion(), qWorld = new THREE.Quaternion(), qParent = new THREE.Quaternion(), qLocal = new THREE.Quaternion();
  const srcLocal = S.list.map(() => new THREE.Quaternion());

  for (let f = 0; f < steps; f++) {
    const t = steps === 1 ? 0 : (f / (steps - 1)) * dur;
    times[f] = t;
    // 1) 소스 스켈레톤을 클립 자세로
    for (let i = 0; i < S.list.length; i++) {
      const tr = tracks.get(S.list[i].key);
      if (tr) sampleQuat(tr, t, srcLocal[i]); else srcLocal[i].copy(restLocalS[i]);
      S.list[i].bone.quaternion.copy(srcLocal[i]);
    }
    srcRoot.updateMatrixWorld(true);
    // 2) 대상 스켈레톤을 레스트로 되돌린다
    for (let i = 0; i < D.list.length; i++) D.list[i].bone.quaternion.copy(restLocalD[i]);
    dstRoot.updateMatrixWorld(true);
    // 3) 위에서 아래로, 본이 가리키는 방향을 소스와 맞춘다
    for (let di = 0; di < D.list.length; di++) {
      const ci = aimChild.get(di);
      if (ci === undefined) continue;
      const si = srcIdx.get(D.list[di].key);
      if (si === undefined) continue;
      const sc = (sKids.get(si) || []).find((k) => S.list[k].key === D.list[ci].key);
      if (sc === undefined) continue;
      S.list[si].bone.getWorldPosition(vA); S.list[sc].bone.getWorldPosition(vB);
      D.list[di].bone.getWorldPosition(vC); D.list[ci].bone.getWorldPosition(vD);
      dS.copy(vB).sub(vA); dD.copy(vD).sub(vC);
      if (dS.lengthSq() < 1e-8 || dD.lengthSq() < 1e-8) continue;
      dS.normalize(); dD.normalize();
      qAim.setFromUnitVectors(dD, dS);
      D.list[di].bone.getWorldQuaternion(qWorld);
      D.list[di].bone.parent.getWorldQuaternion(qParent);
      qLocal.copy(qAim).multiply(qWorld);              // 새 월드 회전
      qLocal.premultiply(qParent.invert());            // 로컬로
      D.list[di].bone.quaternion.copy(qLocal);   // 자식 월드행렬은 다음 getWorldPosition 때 갱신된다
    }
    // 4) 결과 로컬 회전 저장
    for (const di of aimChild.keys()) {
      D.list[di].bone.quaternion.toArray(vals.get(di), f * 4);
    }
  }

  const out = [];
  for (const [di, arr] of vals) {
    out.push(new THREE.QuaternionKeyframeTrack(`${D.list[di].bone.name}.quaternion`, times.slice(), Array.from(arr)));
  }
  for (const di of leafCopy) {
    const si = srcIdx.get(D.list[di].key);
    const tr = tracks.get(S.list[si].key);
    if (!tr) continue;
    const arr = new Float32Array(steps * 4);
    for (let f = 0; f < steps; f++) {
      const t = times[f];
      sampleQuat(tr, t, qLocal);
      qLocal.toArray(arr, f * 4);
    }
    out.push(new THREE.QuaternionKeyframeTrack(`${D.list[di].bone.name}.quaternion`, times.slice(), Array.from(arr)));
  }
  return new THREE.AnimationClip(String(clip.name || 'clip'), dur, out);
}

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

// 색은 '곱하기(<=1)'로만 만진다 — 나눗셈으로 1.0을 넘기면 형광 하얗게 타 버린다
const clamp01 = (c) => new THREE.Color(Math.min(1, Math.max(0, c.r)), Math.min(1, Math.max(0, c.g)), Math.min(1, Math.max(0, c.b)));
function toneOf(hex, k = 1) { const c = new THREE.Color(hex); return new THREE.Color(c.r * k, c.g * k, c.b * k); }

function styleMaterial(mat, look) {
  const name = (mat.name || '').toLowerCase();
  const m = mat.clone();
  const single = (hex, rough) => {
    m.map = null; m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.aoMap = null; m.alphaMap = null;
    m.color = toneOf(hex); m.roughness = rough; m.metalness = 0.02;
  };
  const isTop = /outfit_top|shirt|torso|jacket|hoodie|main|cloth/.test(name);
  const isBottom = /outfit_bottom|pants|trouser|bottom|skirt|jeans/.test(name);
  const isShoe = /outfit_footwear|shoe|boot/.test(name);
  const isHair = /hair|hat|cap/.test(name);
  const isSkin = /skin|body|face|head/.test(name);
  const isAtlas = !!m.map && /body|atlas|ch0/.test(name);
  if (isAtlas) {
    // 단일 아틀라스(미셸 등) — 텍스처는 살리고 옷 톤만 아주 옅게
    m.color = new THREE.Color(0xffffff).lerp(new THREE.Color(look.top), 0.16);
    m.roughness = 0.78;
  } else if (isTop) {
    single(look.top, 0.78);
  } else if (isBottom) {
    single(look.bottom, 0.82);
  } else if (isShoe) {
    single(look.shoes, 0.5);
  } else if (isSkin) {
    // 피부: 텍스처가 있으면 밝기만 곱해서 살리고(<=1), 단색 모델은 톤을 그대로 준다
    if (m.map) {
      const base = new THREE.Color('#d9b79a');
      const want = new THREE.Color(look.skin);
      m.color = clamp01(new THREE.Color(want.r / base.r, want.g / base.g, want.b / base.b));
    } else {
      m.color = toneOf(look.skin);
    }
    m.roughness = 0.62;
  } else if (isHair) {
    if (m.map) {
      const base = new THREE.Color('#6b4a30');
      const hair = new THREE.Color(look.hair);
      m.color = clamp01(new THREE.Color(hair.r / base.r, hair.g / base.g, hair.b / base.b));
    } else {
      m.color = toneOf(look.hair);
    }
    m.roughness = 0.7;
  } else if (name.includes('eye') || name.includes('teeth')) {
    m.roughness = 0.25;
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
  // 본 이름 별칭 — Mixamo(rpm·michelle)와 Quaternius(male·old·…) 리그를 함께 지원한다
  const bones = {};
  obj.traverse((o) => { if (o.isBone) bones[cleanName(o.name)] = o; });
  const alias = {
    LeftArm: 'UpperArm.L', RightArm: 'UpperArm.R',
    LeftForeArm: 'LowerArm.L', RightForeArm: 'LowerArm.R',
    LeftUpLeg: 'UpperLeg.L', RightUpLeg: 'UpperLeg.R',
    LeftLeg: 'LowerLeg.L', RightLeg: 'LowerLeg.R',
    Spine: 'Torso', Head: 'Head',
    LeftHand: 'Fist.L', RightHand: 'Fist.R',
  };
  for (const [k, alt] of Object.entries(alias)) if (!bones[k] && bones[alt]) bones[k] = bones[alt];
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

// (레거시) 예전 팔 내림/스윙 보정 훅 — 자세는 이제 클립·리타겟이 결정하므로 값만 보관한다
export function setArmDrop(v) { return v; }
export function setArmSwing(v) { return v; }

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
  // 자세는 클립(자체 클립 또는 월드 리타겟)이 그대로 결정한다.
  // 예전의 ARM_DROP(rotation.z 가산) · 레스트 A-포즈로 되돌리는 slerp는 오히려
  // 팔을 벌리고 손목을 꺾어 없앴다 — 리타겟이 정확해진 지금은 쓰지 않는다.
  // 상체 좌우 뒤뚱거림만 살짝 눌러 준다.
  if (ud.spine) { ud.spine.rotation.z *= 0.6; ud.spine.rotation.y *= 0.8; }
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
