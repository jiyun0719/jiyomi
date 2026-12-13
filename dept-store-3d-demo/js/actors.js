// 사람다운 비율의 3D 휴머노이드 — 관절 그룹·얼굴·헤어·백화점 착장·직원 유니폼
import * as THREE from 'three';
import { bubbleTex, blobShadowTex, vipBadgeTex, textureFrom } from './textures.js';
import { surfaceY } from './layout.js';

const bubbleCache = new Map();
function getBubble(text) {
  if (!bubbleCache.has(text)) bubbleCache.set(text, bubbleTex(text));
  return bubbleCache.get(text);
}
const R = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

const matCache = new Map();
function mat(color, rough = 0.7, metal = 0.02) {
  const k = color + '|' + rough + '|' + metal;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal, envMapIntensity: 0.55 }));
  return matCache.get(k);
}
const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
function capsule(key, r, len) {
  return geo(key, () => new THREE.CapsuleGeometry(r, len, 5, 12));
}

const SKIN = ['#f1d3b8', '#e8c1a0', '#d9a97f', '#c68f66', '#a8734f', '#f6ddc6'];
const HAIRC = ['#1c1512', '#2e211a', '#3f2c1f', '#151515', '#5a4030', '#7a5a3a', '#8f8f8f', '#4a2a24'];
const COAT = ['#c9b18c', '#3b4250', '#5a4a3a', '#2e3a34', '#7a3b3b', '#8a8f96', '#4a4f5a', '#b9a88e', '#6b5b7a', '#2f3b45'];
const KNIT = ['#cbbfa6', '#8f9aa8', '#a8857a', '#5c6a5a', '#d8cfc0', '#7a6a86', '#3f4a58', '#b9876a'];
const BOTTOM = ['#2b3242', '#3a3a3a', '#4b4038', '#2f3b45', '#5a4a3a', '#1f2228', '#6b6459'];
const SHOES = ['#1b1b1e', '#3a2a1e', '#8f8375', '#25262a'];
const BAGS = ['#3a2a1e', '#7a5a3a', '#1f1f22', '#a8825a', '#5a4a5a', '#cbbfa6'];
const HAIRSTYLE = ['bob', 'long', 'ponytail', 'crop', 'wavy', 'bun', 'part'];

function shade(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}

/* ============ 사람 모델 ============ */
export function makePerson(cfg = {}) {
  const role = cfg.role || 'customer';
  const isStaff = role === 'staff';
  const isVip = role === 'vip';
  const grade = cfg.grade || 1;
  const g = new THREE.Group();

  const sex = cfg.sex || (Math.random() > 0.5 ? 'f' : 'm');
  const skin = cfg.skin || R(SKIN);
  const hairColor = cfg.hairColor || R(HAIRC);
  const height = cfg.height || (sex === 'f' ? rnd(0.955, 1.02) : rnd(0.985, 1.055));
  const build = cfg.build || rnd(0.94, 1.1);

  let outerColor, bottomColor, shoeColor, hairStyle, bagColor = null, hasGlasses = Math.random() < 0.24, hasBag = false;
  let outfit = cfg.outfit || R(['trench', 'coat', 'knit', 'suit', 'dress', 'shirt']);
  if (sex === 'm' && outfit === 'dress') outfit = 'suit';
  if (isVip) { outfit = 'trench'; outerColor = R(['#c9a45c', '#2a2620', '#5a4632']); hasBag = true; bagColor = '#2a2620'; hasGlasses = true; hairStyle = R(['bob', 'long', 'bun', 'part']); }
  if (isStaff) {
    outfit = 'uniform';
    outerColor = grade >= 3 ? '#2b2a33' : grade === 2 ? '#243447' : '#6b6257';
    bottomColor = grade >= 3 ? '#26252b' : '#2b3242';
    shoeColor = '#1b1b1e';
    hasGlasses = Math.random() < 0.3;
    hasBag = false;
    hairStyle = R(['bob', 'ponytail', 'crop', 'bun', 'part']);
  } else if (!isVip) {
    outerColor = R(COAT);
    bottomColor = R(BOTTOM);
    shoeColor = R(SHOES);
    hairStyle = R(HAIRSTYLE);
    hasBag = Math.random() < 0.62;
    bagColor = R(BAGS);
    if (outfit === 'dress') bottomColor = null;
  }
  if (!bottomColor) bottomColor = R(BOTTOM);

  const skinM = mat(skin, 0.72);
  const hairM = mat(hairColor, 0.82);
  const outerM = mat(outerColor, outfit === 'trench' ? 0.78 : 0.72);
  const bottomM = mat(bottomColor, 0.85);
  const shoeM = mat(shoeColor, 0.5, 0.15);
  const shirtM = mat('#f4f0e8', 0.7);

  const body = new THREE.Group();
  g.add(body);

  /* --- 다리 --- */
  const legs = [], knees = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * 0.088 * build, 0.90, 0);
    const thigh = mesh(capsule('thigh', 0.070 * build, 0.34), bottomM, 0, -0.19, 0);
    thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.40, 0);
    const shin = mesh(capsule('shin', 0.052 * build, 0.30), bottomM, 0, -0.17, 0);
    shin.castShadow = true;
    knee.add(shin);
    // 발목 · 구두
    const ankle = mesh(capsule('ankle', 0.038, 0.04), mat(sex === 'f' && outfit === 'dress' ? skin : bottomColor, 0.75), 0, -0.36, 0);
    knee.add(ankle);
    const shoe = mesh(geo('shoe', () => new THREE.BoxGeometry(0.088, 0.058, 0.215)), shoeM, 0, -0.395, 0.038);
    shoe.castShadow = true;
    knee.add(shoe);
    const toe = mesh(geo('toe', () => new THREE.BoxGeometry(0.082, 0.042, 0.06)), shoeM, 0, -0.4, 0.155);
    knee.add(toe);
    hip.add(knee);
    body.add(hip);
    legs.push(hip); knees.push(knee);
  }

  /* --- 골반 · 허리 --- */
  const pelvis = mesh(geo('pelvis', () => new THREE.CylinderGeometry(0.125, 0.115, 0.16, 14)), outfit === 'dress' ? outerM : bottomM, 0, 0.96, 0);
  pelvis.scale.z = 0.72; pelvis.castShadow = true;
  body.add(pelvis);

  const spine = new THREE.Group();
  spine.position.set(0, 1.02, 0);
  body.add(spine);

  const waist = mesh(geo('waist', () => new THREE.CylinderGeometry(0.112, 0.108, 0.12, 14)), outfit === 'dress' ? outerM : bottomM, 0, 0.0, 0);
  waist.scale.z = 0.7;
  spine.add(waist);

  /* --- 상체 --- */
  const chest = new THREE.Group();
  chest.position.y = 0.10;
  spine.add(chest);
  const torsoMat = outfit === 'uniform' ? outerM : (outfit === 'knit' || outfit === 'shirt' ? outerM : outerM);
  const torso = mesh(geo('torso', () => new THREE.CylinderGeometry(0.172, 0.128, 0.34, 16)), torsoMat, 0, 0.19, 0);
  torso.scale.set(build, 1, 0.68); torso.castShadow = true;
  chest.add(torso);
  const upperChest = mesh(geo('uchest', () => new THREE.CylinderGeometry(0.178, 0.17, 0.12, 16)), torsoMat, 0, 0.345, 0);
  upperChest.scale.set(build, 1, 0.7);
  chest.add(upperChest);

  // 셔츠/블라우스 브이
  const vNeck = mesh(geo('vneck', () => new THREE.ConeGeometry(0.055, 0.16, 3)), shirtM, 0, 0.33, 0.096);
  vNeck.rotation.set(Math.PI, Math.PI, 0); vNeck.scale.set(build, 1, 0.5);
  chest.add(vNeck);

  // 재킷 라펠
  if (outfit === 'suit' || outfit === 'uniform' || outfit === 'trench' || outfit === 'coat') {
    for (const s of [-1, 1]) {
      const lapel = mesh(geo('lapel', () => new THREE.BoxGeometry(0.06, 0.20, 0.012)), mat(shade(outerColor, 0.86), 0.7), s * 0.072, 0.33, 0.104);
      lapel.rotation.z = s * 0.24; lapel.rotation.y = s * 0.12;
      chest.add(lapel);
    }
    for (let i = 0; i < 2; i++) {
      const btn = mesh(geo('btn', () => new THREE.SphereGeometry(0.010, 8, 6)), mat('#c9a45c', 0.3, 0.7), 0.02, 0.19 - i * 0.075, 0.116);
      chest.add(btn);
    }
  }
  if (outfit === 'knit') {
    const collar = mesh(geo('knitcollar', () => new THREE.TorusGeometry(0.075, 0.022, 6, 16)), mat(shade(outerColor, 1.06), 0.85), 0, 0.38, 0.01);
    collar.rotation.x = Math.PI / 2; chest.add(collar);
  }
  // 트렌치 벨트 · 코트 하단
  if (outfit === 'trench' || outfit === 'coat') {
    const belt = mesh(geo('belt', () => new THREE.CylinderGeometry(0.135, 0.135, 0.035, 16)), mat('#2a2018', 0.6), 0, 0.02, 0);
    belt.scale.z = 0.74; spine.add(belt);
    const buckle = mesh(geo('buckle', () => new THREE.BoxGeometry(0.04, 0.028, 0.012)), mat('#c9a45c', 0.3, 0.7), 0, 0.02, 0.108);
    spine.add(buckle);
    const skirt = mesh(geo('coatskirt', () => new THREE.CylinderGeometry(0.145, 0.20, 0.42, 16, 1, true)), mat(outerColor, 0.8), 0, -0.20, 0);
    skirt.scale.z = 0.78; skirt.material.side = THREE.DoubleSide;
    spine.add(skirt);
  }
  if (outfit === 'dress') {
    const skirt = mesh(geo('dresskirt', () => new THREE.CylinderGeometry(0.13, 0.24, 0.44, 18, 1, true)), mat(outerColor, 0.8), 0, -0.19, 0);
    skirt.material.side = THREE.DoubleSide; skirt.scale.z = 0.82;
    spine.add(skirt);
  }

  /* --- 어깨 · 팔 --- */
  const shoulders = [], elbows = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(s * 0.178 * build, 0.225, 0);
    const pad = mesh(geo('shoulder', () => new THREE.SphereGeometry(0.062, 12, 10)), torsoMat, 0, 0.0, 0);
    pad.scale.set(1, 0.85, 0.9); pad.castShadow = true;
    sh.add(pad);
    const upper = mesh(capsule('upperarm', 0.045 * build, 0.20), torsoMat, 0, -0.135, 0);
    upper.castShadow = true;
    sh.add(upper);
    const el = new THREE.Group();
    el.position.set(0, -0.265, 0);
    const fore = mesh(capsule('forearm', 0.038 * build, 0.185), outfit === 'shirt' ? torsoMat : (outfit === 'dress' ? skinM : torsoMat), 0, -0.115, 0);
    fore.castShadow = true;
    el.add(fore);
    const hand = mesh(geo('hand', () => new THREE.BoxGeometry(0.048, 0.082, 0.028)), skinM, 0, -0.25, 0);
    hand.castShadow = true;
    el.add(hand);
    sh.add(el);
    chest.add(sh);
    shoulders.push(sh); elbows.push(el);
  }

  /* --- 목 · 머리 --- */
  const neck = mesh(geo('neck', () => new THREE.CylinderGeometry(0.043, 0.05, 0.09, 12)), skinM, 0, 0.41, 0.005);
  chest.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 0.47, 0);
  chest.add(head);
  const skull = mesh(geo('skull', () => new THREE.SphereGeometry(0.104, 20, 16)), skinM, 0, 0.085, 0);
  skull.scale.set(0.94, 1.07, 0.98); skull.castShadow = true;
  head.add(skull);
  // 턱
  const jaw = mesh(geo('jaw', () => new THREE.SphereGeometry(0.075, 14, 12)), skinM, 0, 0.028, 0.012);
  jaw.scale.set(0.98, 0.72, 0.94);
  head.add(jaw);
  // 귀
  for (const s of [-1, 1]) {
    const ear = mesh(geo('ear', () => new THREE.SphereGeometry(0.019, 8, 6)), skinM, s * 0.098, 0.085, 0.0);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
  }
  // 눈
  const eyeWhiteM = mat('#f7f5f2', 0.3);
  const irisM = mat(cfg.eyeColor || R(['#3a2a1e', '#241a14', '#4a6a7a', '#5a4a2a']), 0.25);
  for (const s of [-1, 1]) {
    const white = mesh(geo('eyew', () => new THREE.SphereGeometry(0.021, 10, 8)), eyeWhiteM, s * 0.040, 0.098, 0.088);
    white.scale.set(1.0, 0.62, 0.5);
    head.add(white);
    const iris = mesh(geo('iris', () => new THREE.SphereGeometry(0.0105, 8, 6)), irisM, s * 0.040, 0.098, 0.101);
    iris.scale.set(1, 1, 0.55);
    head.add(iris);
    const lid = mesh(geo('lid', () => new THREE.BoxGeometry(0.045, 0.006, 0.008)), mat(shade(skin, 0.86), 0.7), s * 0.040, 0.111, 0.099);
    lid.rotation.z = s * 0.06;
    head.add(lid);
    const brow = mesh(geo('brow', () => new THREE.BoxGeometry(0.042, 0.007, 0.008)), hairM, s * 0.041, 0.128, 0.093);
    brow.rotation.z = s * (sex === 'f' ? 0.12 : 0.05);
    head.add(brow);
  }
  // 코
  const nose = mesh(geo('nose', () => new THREE.ConeGeometry(0.013, 0.032, 6)), mat(shade(skin, 1.03), 0.7), 0, 0.079, 0.104);
  nose.rotation.x = Math.PI / 2.1;
  head.add(nose);
  // 입술
  const lipM = mat(cfg.lip || (sex === 'f' ? '#b5746f' : '#a8706a'), 0.6);
  const lips = mesh(geo('lips', () => new THREE.BoxGeometry(0.032, 0.010, 0.008)), lipM, 0, 0.044, 0.098);
  head.add(lips);
  const upperLip = mesh(geo('ulip', () => new THREE.BoxGeometry(0.026, 0.007, 0.006)), lipM, 0, 0.052, 0.097);
  head.add(upperLip);

  /* --- 헤어 --- */
  if (isVip || hairStyle) {
    const capGeo = geo('haircap', () => new THREE.SphereGeometry(0.11, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56));
    const cap = mesh(capGeo, hairM, 0, 0.092, -0.002);
    cap.scale.set(1.0, 1.06, 1.04);
    head.add(cap);
    if (hairStyle === 'bob') {
      for (const s of [-1, 1]) {
        const side = mesh(geo('bobside', () => new THREE.SphereGeometry(0.055, 10, 8)), hairM, s * 0.078, 0.045, 0.0);
        side.scale.set(0.7, 1.5, 1.0);
        head.add(side);
      }
      const back = mesh(geo('bobback', () => new THREE.SphereGeometry(0.10, 14, 10)), hairM, 0, 0.06, -0.03);
      back.scale.set(0.95, 1.2, 0.8);
      head.add(back);
    } else if (hairStyle === 'long') {
      const back = mesh(geo('longback', () => new THREE.CylinderGeometry(0.10, 0.075, 0.40, 14)), hairM, 0, -0.1, -0.055);
      back.scale.z = 0.65;
      head.add(back);
      for (const s of [-1, 1]) {
        const side = mesh(geo('longside', () => new THREE.SphereGeometry(0.05, 10, 8)), hairM, s * 0.088, 0.02, 0.01);
        side.scale.set(0.55, 2.0, 0.9);
        head.add(side);
      }
    } else if (hairStyle === 'ponytail') {
      const tie = mesh(geo('tie', () => new THREE.SphereGeometry(0.026, 8, 6)), hairM, 0, 0.06, -0.115);
      head.add(tie);
      const tail = mesh(geo('tail', () => new THREE.CylinderGeometry(0.030, 0.016, 0.28, 10)), hairM, 0, -0.06, -0.16);
      tail.rotation.x = -0.35;
      head.add(tail);
    } else if (hairStyle === 'crop') {
      cap.scale.set(0.99, 0.92, 1.0);
    } else if (hairStyle === 'wavy') {
      for (let i = 0; i < 5; i++) {
        const a = -1.2 + i * 0.6;
        const curl = mesh(geo('curl', () => new THREE.SphereGeometry(0.045, 8, 6)), hairM, Math.sin(a) * 0.095, 0.02 - Math.abs(i - 2) * 0.01, Math.cos(a) * 0.04 - 0.03);
        curl.scale.set(1, 1.5, 0.8);
        head.add(curl);
      }
      const back = mesh(geo('waveback', () => new THREE.SphereGeometry(0.10, 12, 10)), hairM, 0, 0.04, -0.045);
      back.scale.set(1.0, 1.5, 0.7);
      head.add(back);
    } else if (hairStyle === 'bun') {
      const bun = mesh(geo('bun', () => new THREE.SphereGeometry(0.05, 12, 10)), hairM, 0, 0.14, -0.085);
      bun.scale.set(1, 0.9, 0.9);
      head.add(bun);
      const band = mesh(geo('bunband', () => new THREE.TorusGeometry(0.035, 0.006, 6, 14)), mat('#c9a45c', 0.4, 0.4), 0, 0.11, -0.075);
      band.rotation.x = 0.5;
      head.add(band);
    } else if (hairStyle === 'part') {
      for (const s of [-1, 1]) {
        const half = mesh(geo('parthalf', () => new THREE.SphereGeometry(0.105, 14, 10, 0, Math.PI, 0, Math.PI * 0.5)), hairM, s * 0.012, 0.10, 0);
        half.scale.set(1.01, 0.9, 1.02);
        half.rotation.y = s > 0 ? Math.PI : 0;
        head.add(half);
      }
      const side = mesh(geo('partside', () => new THREE.SphereGeometry(0.06, 10, 8)), hairM, 0.088, 0.02, 0.01);
      side.scale.set(0.55, 1.7, 0.9);
      head.add(side);
    }
  }

  /* --- 안경 --- */
  if (hasGlasses) {
    const frameM = mat(isVip ? '#c9a45c' : '#2a2a2e', 0.3, 0.5);
    for (const s of [-1, 1]) {
      const rim = mesh(geo('grim', () => new THREE.TorusGeometry(0.028, 0.004, 5, 14)), frameM, s * 0.041, 0.098, 0.106);
      rim.scale.set(1.15, 1, 1);
      head.add(rim);
    }
    const bridge = mesh(geo('bridge', () => new THREE.BoxGeometry(0.018, 0.004, 0.004)), frameM, 0, 0.104, 0.108);
    head.add(bridge);
    if (isVip) {
      for (const s of [-1, 1]) {
        const lens = mesh(geo('glens', () => new THREE.CircleGeometry(0.026, 12)), mat('#2a2018', 0.1, 0.2), s * 0.041, 0.098, 0.105);
        lens.scale.set(1.15, 1, 1);
        head.add(lens);
      }
    }
  }

  /* --- 직원 명찰 · 등급 배지 --- */
  if (isStaff) {
    const tag = mesh(geo('nametag', () => new THREE.BoxGeometry(0.052, 0.022, 0.004)), mat('#f7f1e4', 0.5), 0.075, 0.30, 0.108);
    tag.rotation.z = -0.04;
    chest.add(tag);
    const gradeColor = grade >= 3 ? '#e8c98a' : grade === 2 ? '#c9ccd2' : '#c58b62';
    for (let i = 0; i < 3; i++) {
      const star = mesh(geo('star', () => new THREE.BoxGeometry(0.008, 0.008, 0.003)), mat(gradeColor, 0.35, 0.6), 0.06 + i * 0.011, 0.322, 0.109);
      star.visible = i < grade;
      chest.add(star);
    }
    // 유니폼 스카프
    const scarf = mesh(geo('scarf', () => new THREE.TorusGeometry(0.062, 0.012, 6, 16)), mat(grade >= 3 ? '#8a1f2a' : '#7a3b4a', 0.7), 0, 0.40, 0.01);
    scarf.rotation.x = Math.PI / 2;
    chest.add(scarf);
  }

  /* --- 가방 --- */
  if (hasBag) {
    const bagM = mat(bagColor || '#3a2a1e', 0.55, 0.05);
    const bag = new THREE.Group();
    bag.position.set(0.20, 0.98, 0.02);
    const bodyB = mesh(geo('bagbody', () => new THREE.BoxGeometry(0.16, 0.20, 0.07)), bagM, 0, 0, 0);
    bodyB.castShadow = true;
    bag.add(bodyB);
    const flap = mesh(geo('bagflap', () => new THREE.BoxGeometry(0.165, 0.09, 0.012)), mat(shade(bagColor || '#3a2a1e', 0.8), 0.5), 0, 0.04, 0.04);
    bag.add(flap);
    const handle = mesh(geo('baghandle', () => new THREE.TorusGeometry(0.06, 0.008, 5, 14, Math.PI)), bagM, 0, 0.10, 0);
    bag.add(handle);
    body.add(bag);
    g.userData.bag = bag;
  }

  const scl = height;
  g.scale.setScalar(scl);
  g.userData = {
    ...g.userData,
    role, sex, legs, knees, shoulders, elbows, chest, spine, head, body, hairStyle, isStaff, grade,
    phase: Math.random() * 6.28, vip: isVip,
    outerColor, bottomColor, skin, hairColor,
  };
  return g;
}

/* ============ 걷기 · 대기 · 업무 · 좌식 포즈 ============ */
export function poseHuman(ud, t, mode, dt, phase) {
  const p = ud.phase;
  const walk = mode === 'walk' ? 1 : 0;
  ud.walkBlend = (ud.walkBlend ?? 0) + (walk - (ud.walkBlend ?? 0)) * Math.min(1, dt * 9);
  const w = ud.walkBlend;
  const sw = Math.sin(p) * 0.62 * w;
  ud.legs[0].rotation.x = sw;
  ud.legs[1].rotation.x = -sw;
  const kneeL = Math.max(0, Math.sin(p + 1.2)) * 0.55 * w;
  const kneeR = Math.max(0, Math.sin(p + 1.2 + Math.PI)) * 0.55 * w;
  ud.knees[0].rotation.x = kneeL;
  ud.knees[1].rotation.x = kneeR;
  ud.shoulders[0].rotation.x = -sw * 0.72;
  ud.shoulders[1].rotation.x = sw * 0.72;
  ud.shoulders[0].rotation.z = 0.06 + Math.abs(sw) * 0.1;
  ud.shoulders[1].rotation.z = -0.06 - Math.abs(sw) * 0.1;
  ud.elbows[0].rotation.x = -0.12 - Math.max(0, -sw) * 0.5;
  ud.elbows[1].rotation.x = -0.12 - Math.max(0, sw) * 0.5;
  ud.spine.rotation.z = Math.sin(p) * 0.02 * w;
  ud.spine.rotation.x = 0.02 + w * 0.02;
  ud.chest.position.y = 0.10 + Math.abs(Math.sin(p)) * 0.012 * w;
  ud.head.rotation.y = Math.sin(t * 0.6 + ud.phase) * 0.08 * (1 - w);

  if (mode === 'idle') {
    ud.shoulders[0].rotation.z = 0.07 + Math.sin(t * 0.9) * 0.012;
    ud.shoulders[1].rotation.z = -0.07 - Math.sin(t * 0.9) * 0.012;
    ud.chest.position.y = 0.10 + Math.sin(t * 1.1) * 0.003;
    ud.head.rotation.y = Math.sin(t * 0.5 + ud.phase) * 0.16;
    ud.chest.rotation.y = Math.sin(t * 0.4 + ud.phase) * 0.05;
  } else if (mode === 'work') {
    const a = Math.sin(t * 5.2 + ud.phase);
    ud.shoulders[1].rotation.x = -0.55 + a * 0.32;
    ud.elbows[1].rotation.x = -0.7 + a * 0.25;
    ud.shoulders[0].rotation.x = -0.2 + Math.sin(t * 2.2) * 0.05;
    ud.head.rotation.x = 0.22;
    ud.chest.rotation.y = -0.08;
  } else if (mode === 'sit') {
    ud.legs[0].rotation.x = -1.45; ud.legs[1].rotation.x = -1.45;
    ud.knees[0].rotation.x = 1.35; ud.knees[1].rotation.x = 1.35;
    ud.shoulders[0].rotation.x = -0.35; ud.shoulders[1].rotation.x = -0.3;
    ud.elbows[0].rotation.x = -0.7; ud.elbows[1].rotation.x = -0.65;
    ud.spine.rotation.x = 0.04;
    ud.head.rotation.y = Math.sin(t * 0.7) * 0.2;
  } else if (mode === 'scan') {
    const a = Math.sin(t * 6.4 + ud.phase);
    ud.shoulders[1].rotation.x = -0.9 + a * 0.4;
    ud.elbows[1].rotation.x = -0.6;
    ud.head.rotation.x = 0.25;
  }
  if (mode !== 'sit') {
    ud.body.position.y = Math.abs(Math.sin(p * 2)) * 0.02 * w;
  }
}

/* ============ 손님 ============ */
export class Customer {
  constructor(game, opts = {}) {
    this.game = game;
    this.scene = game.scene;
    this.vip = !!opts.vip;
    this.shady = !!opts.shady;
    this.group = makePerson({ role: this.vip ? 'vip' : 'customer', sex: opts.sex });
    this.scene.add(this.group);
    this.group.position.set(opts.x ?? 0, 0, opts.z ?? 26);
    this.group.rotation.y = opts.yaw ?? Math.PI;
    this.speed = rnd(0.92, 1.12) * (this.vip ? 0.95 : 1);
    this.path = [];
    this.layer = opts.layer ?? 0;
    this.onArrive = null;
    this.moving = false;
    this.state = 'enter';
    this.basket = [];
    this.wants = this.vip ? 3 + Math.floor(Math.random() * 3) : 1 + (Math.random() > 0.55 ? 1 : 0);
    this.wantsGift = this.vip ? true : Math.random() < 0.34;
    this.patience = 999;
    this.alive = true;
    this.trail = [];
    this.trailT = 0;
    this.bubbleTimer = 0;
    this.sprite = null;
    this.car = null;
    this.carBay = null;
    this.browseCount = 0;
    this.ate = false;
    this.satisfied = false;
    this.startedShopping = false;
    this.zone = null;

    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.36, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.82), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.shadow.renderOrder = 2;
    this.shadow.material.depthTest = true;
    this.group.add(this.shadow);

    if (this.vip) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: vipBadgeTex(), transparent: true, depthWrite: false }));
      sp.scale.set(0.52, 0.26, 1);
      sp.position.set(0, 2.28, 0);
      this.group.add(sp);
      this.vipSprite = sp;
    }
  }

  get pos() { return this.group.position; }

  setPath(points, cb, layerHint = null) {
    this.path = points.map((p) => ({ x: p.x, z: p.z, layer: p.layer ?? layerHint ?? this.layer }));
    this.onArrive = cb || null;
    this.moving = this.path.length > 0;
    if (this.path.length) this.dest = { ...this.path[this.path.length - 1] };
  }

  repath() {
    if (!this.dest || !this.moving) return;
    const p = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, this.dest.x, this.dest.z, this.dest.layer);
    if (p && p.length) { this.path = p; this.moving = true; }
    else { this.moving = false; this.path = []; }
  }

  goTo(x, z, layer, cb) {
    const path = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, x, z, layer ?? this.layer);
    if (!path || !path.length) { this.moving = false; if (cb) cb(this); return false; }
    this.setPath(path, cb, layer ?? this.layer);
    return true;
  }

  bubble(text, seconds = 2.6, gold = false) {
    if (this.sprite) { this.group.remove(this.sprite); this.sprite.material.dispose(); this.sprite = null; }
    const m = new THREE.SpriteMaterial({ map: getBubble(text), transparent: true, depthWrite: false });
    if (gold) m.color.setHex(0xffe3a8);
    const sp = new THREE.Sprite(m);
    sp.scale.set(1.2, 0.52, 1);
    sp.position.set(0, 2.28, 0);
    sp.renderOrder = 6;
    this.group.add(sp);
    this.sprite = sp;
    this.bubbleTimer = seconds;
  }

  update(dt, t) {
    if (!this.alive) return;
    if (this.moving && this.path.length) {
      const target = this.path[0];
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.13) {
        this.layer = target.layer;
        this.path.shift();
        if (!this.path.length) {
          this.moving = false;
          const cb = this.onArrive; this.onArrive = null;
          if (cb) cb(this);
        }
      } else {
        const rampBoost = ((this.layer === 2 || target.layer === 2) && this.game.G && this.game.G.transport.escalator) ? 1.45 : 1;
        const step = Math.min(dist, this.speed * dt * this.game.speedScale * rampBoost);
        const nx = this.pos.x + (dx / dist) * step;
        const nz = this.pos.z + (dz / dist) * step;
        const ly = target.layer;
        // 축 분리 이동 + 로컬 회피
        if (this.game.nav.pointFree(ly, nx, this.pos.z, 0.24)) this.pos.x = nx;
        if (this.game.nav.pointFree(ly, this.pos.x, nz, 0.24)) this.pos.z = nz;
        // 손님끼리 겹침 방지
        for (const o of this.game.customers) {
          if (o === this || !o.alive) continue;
          const ddx = this.pos.x - o.pos.x, ddz = this.pos.z - o.pos.z;
          const d2 = Math.hypot(ddx, ddz);
          if (d2 < 0.46 && d2 > 0.001 && this.layer === o.layer) {
            const push = (0.46 - d2) * 0.5;
            const px = this.pos.x + (ddx / d2) * push, pz = this.pos.z + (ddz / d2) * push;
            if (this.game.nav.pointFree(ly, px, pz, 0.2)) { this.pos.x = px; this.pos.z = pz; }
          }
        }
        const wantYaw = Math.atan2(dx, dz);
        let diff = wantYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(1, dt * 9);
        this.group.userData.phase += dt * this.speed * 6.4;
        this.group.userData.phase2 = this.group.userData.phase;
      }
    }
    const gy = surfaceY(this.pos.x, this.pos.z, this.layer);
    this.group.position.y = gy;
    if (this.shadow) this.shadow.position.y = 0.012;
    poseHuman(this.group.userData, t, this.moving ? 'walk' : (this.state === 'sit' ? 'sit' : 'idle'), dt);
    if (this.sprite) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) { this.group.remove(this.sprite); this.sprite.material.dispose(); this.sprite = null; }
    }
    this.trailT -= dt;
    if (this.trailT <= 0) {
      this.trailT = 0.2;
      this.trail.push({ x: this.pos.x, z: this.pos.z, layer: this.layer, t });
      if (this.trail.length > 900) this.trail.shift();
    }
  }

  dispose() {
    this.alive = false;
    this.scene.remove(this.group);
  }
}

/* ============ 직원 ============ */
export class Staff {
  constructor(game, role, grade = 1) {
    this.game = game;
    this.scene = game.scene;
    this.role = role; // 'cashier' | 'stocker'
    this.grade = grade;
    this.group = makePerson({ role: 'staff', grade, sex: role === 'cashier' ? 'f' : 'm' });
    this.scene.add(this.group);
    this.group.position.set(-6.4, 0, 6.2);
    this.speed = 0.95 + grade * 0.12;
    this.path = [];
    this.layer = 0;
    this.onArrive = null;
    this.moving = false;
    this.state = 'idle';
    this.fatigue = 0;
    this.carry = null;
    this.task = null;
    this.restTimer = 0;
    this.workTimer = 0;
    this.scanT = 0;
    this.facing = 0;

    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadowTex(), transparent: true, opacity: 0.34, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.014;
    this.group.add(this.shadow);
  }

  get pos() { return this.group.position; }

  speedMul() {
    const lounge = this.game.G.loungeLevel || 1;
    return (1 - this.fatigue * 0.4) * (1 + (lounge - 1) * 0.08);
  }

  goTo(x, z, layer, cb) {
    const path = this.game.nav.findPath(this.pos.x, this.pos.z, this.layer, x, z, layer ?? this.layer);
    if (!path || !path.length) { this.moving = false; if (cb) cb(this); return false; }
    this.path = path.map((p) => ({ ...p }));
    this.onArrive = cb || null;
    this.moving = true;
    return true;
  }

  faceTo(x, z) {
    const yaw = Math.atan2(x - this.pos.x, z - this.pos.z);
    let d = yaw - this.group.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.group.rotation.y += d * 0.25;
  }

  update(dt, t) {
    if (this.moving && this.path.length) {
      const target = this.path[0];
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.14) {
        this.layer = target.layer;
        this.path.shift();
        if (!this.path.length) {
          this.moving = false;
          const cb = this.onArrive; this.onArrive = null;
          if (cb) cb(this);
        }
      } else {
        const step = Math.min(dist, this.speed * this.speedMul() * dt);
        const nx = this.pos.x + (dx / dist) * step, nz = this.pos.z + (dz / dist) * step;
        if (this.game.nav.pointFree(target.layer, nx, this.pos.z, 0.24)) this.pos.x = nx;
        if (this.game.nav.pointFree(target.layer, this.pos.x, nz, 0.24)) this.pos.z = nz;
        const wantYaw = Math.atan2(dx, dz);
        let diff = wantYaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += diff * Math.min(1, dt * 8);
        this.group.userData.phase += dt * this.speed * 6.2;
      }
    }
    this.group.position.y = surfaceY(this.pos.x, this.pos.z, this.layer);
    const mode = this.moving ? 'walk' : (this.state === 'sit' ? 'sit' : (this.state === 'work' ? 'work' : 'idle'));
    poseHuman(this.group.userData, t, mode, dt);
    if (this.carry) {
      this.carry.position.set(this.pos.x, surfaceY(this.pos.x, this.pos.z, this.layer) + 0.55, this.pos.z);
      this.carry.rotation.y = this.group.rotation.y;
    }
  }

  setCarry(obj) {
    if (this.carry) { this.scene.remove(this.carry); this.carry = null; }
    this.carry = obj;
    if (obj) this.scene.add(obj);
  }
}

/* ============ 자동차 ============ */
export function makeCar(color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.28, metalness: 0.6, envMapIntensity: 1.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.12, metalness: 0.4, transparent: true, opacity: 0.85 });
  const body = mesh(geo('carbody', () => new THREE.BoxGeometry(1.72, 0.52, 4.1)), bodyMat, 0, 0.56, 0);
  body.castShadow = true; g.add(body);
  const lower = mesh(geo('carlower', () => new THREE.BoxGeometry(1.78, 0.2, 4.0)), mat('#1b1b1e', 0.6), 0, 0.33, 0);
  g.add(lower);
  const cabin = mesh(geo('carcabin', () => new THREE.BoxGeometry(1.56, 0.46, 2.1)), glassMat, 0, 1.02, -0.1);
  cabin.castShadow = true; g.add(cabin);
  const roof = mesh(geo('carroof', () => new THREE.BoxGeometry(1.58, 0.06, 2.0)), bodyMat, 0, 1.26, -0.1);
  g.add(roof);
  for (const [dx, dz] of [[-0.84, 1.34], [0.84, 1.34], [-0.84, -1.34], [0.84, -1.34]]) {
    const wheel = mesh(geo('wheel', () => new THREE.CylinderGeometry(0.32, 0.32, 0.2, 16)), mat('#141416', 0.85), dx, 0.32, dz);
    wheel.rotation.z = Math.PI / 2;
    g.add(wheel);
    const hub = mesh(geo('hub', () => new THREE.CylinderGeometry(0.12, 0.12, 0.21, 12)), mat('#b9bcc0', 0.3, 0.8), dx, 0.32, dz);
    hub.rotation.z = Math.PI / 2;
    g.add(hub);
  }
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xd23a2a });
  for (const dx of [-0.58, 0.58]) {
    const hl = mesh(geo('headlight', () => new THREE.BoxGeometry(0.32, 0.12, 0.05)), headMat, dx, 0.62, 2.06);
    g.add(hl);
    const tl = mesh(geo('taillight', () => new THREE.BoxGeometry(0.3, 0.1, 0.04)), tailMat, dx, 0.64, -2.06);
    g.add(tl);
  }
  const plate = mesh(geo('plate', () => new THREE.PlaneGeometry(0.36, 0.12)), mat('#f4f4f0', 0.6), 0, 0.42, 2.07);
  g.add(plate);
  g.userData.wheels = [];
  return g;
}
