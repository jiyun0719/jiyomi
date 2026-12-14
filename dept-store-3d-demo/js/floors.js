// B2~5F 7개 층의 3D 셸·테마 공간·화장실/수유실/미화실을 절차적으로 짓는다.
// 각 층은 하나의 THREE.Group 으로 묶여 층 이동 시 visible 만 전환된다(렉 방지).
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, FLOORS, FLOOR_BY_ID, floorY } from './layout.js';

const cache = new Map();
function boxGeo(w, h, d) {
  const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
  if (!cache.has(k)) cache.set(k, new THREE.BoxGeometry(w, h, d));
  return cache.get(k);
}
function addBox(parent, w, h, d, mat, x, y, z, o = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.rx) m.rotation.x = o.rx;
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.receive !== false;
  parent.add(m);
  return m;
}
function plane(w, h, mat, o = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.rotation.x = o.rx ?? 0; m.rotation.y = o.ry ?? 0;
  m.castShadow = false; m.receiveShadow = o.receive ?? true;
  return m;
}
function signMat(tex, i = 0.6) {
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: i,
    roughness: 0.55, metalness: 0.08,
    transparent: true, depthWrite: false, alphaTest: 0.01,
  });
}
// 간판 — 투명 배경 스카시 레터링. 3D 평면 비율에 캔버스를 맞춰 글자 찌그러짐을 없앤다.
function signPlane(w, h, main, sub, o = {}) {
  const { glow = 0.5, px, mesh = {}, ...tex } = o;
  const res = px || Math.min(1024, Math.max(192, Math.round(w * 150)));
  const t = TEX.signTexAspect(main, sub, w / h, { px: res, ...tex });
  const m = plane(w, h, signMat(t, glow), { receive: false, ...mesh });
  m.userData.sign = { main, w, h, aspect: +(w / h).toFixed(3), tex: [t.image.width, t.image.height] };
  return m;
}

/* ================= 재질 ================= */
function themeMaterials(def, M) {
  const t = def.theme;
  if (t === 'food') {
    return {
      floor: new THREE.MeshPhysicalMaterial({ map: TEX.parquetTex(), color: 0xd8b894, roughness: 0.62, metalness: 0.02, clearcoat: 0.2 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xe8dcc6, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x7a5a34, roughness: 0.55 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xfff2da, emissive: 0xffdca8, emissiveIntensity: 1.5, roughness: 0.5 }),
    };
  }
  if (t === 'living') {
    return {
      floor: new THREE.MeshPhysicalMaterial({ map: TEX.parquetTex(), color: 0xd8c0a2, roughness: 0.5, clearcoat: 0.3, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xefe6d6, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x8a6844, roughness: 0.55 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xfff4e4, emissive: 0xffe2b4, emissiveIntensity: 1.5, roughness: 0.5 }),
    };
  }
  if (t === 'culture') {
    return {
      floor: new THREE.MeshPhysicalMaterial({ color: 0xcfc2e2, roughness: 0.5, clearcoat: 0.3, envMapIntensity: 0.6 }),
      wall: new THREE.MeshStandardMaterial({ color: 0xe4dcf0, roughness: 0.92 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x8a5a8a, roughness: 0.5 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xfdf0ff, emissive: 0xe8c2f0, emissiveIntensity: 1.4, roughness: 0.5 }),
    };
  }
  if (t === 'cinema') {
    return {
      floor: new THREE.MeshStandardMaterial({ color: 0xa8405c, roughness: 0.9 }),
      wall: new THREE.MeshStandardMaterial({ color: 0x5e3a46, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.3, metalness: 0.7 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb060, emissiveIntensity: 1.7, roughness: 0.5 }),
    };
  }
  if (t === 'parking') {
    return {
      floor: new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), color: 0x8a8a90, roughness: 0.96 }),
      wall: new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.95 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd8b24a, roughness: 0.5 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe6bc, emissiveIntensity: 1.2, roughness: 0.5 }),
    };
  }
  return {
    floor: new THREE.MeshPhysicalMaterial({ color: 0xe9e2d4, roughness: 0.5, clearcoat: 0.3 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xefe8da, roughness: 0.9 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.6 }),
    cove: new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe2b4, emissiveIntensity: 1.5, roughness: 0.5 }),
  };
}

/* ================= 메인 ================= */
export function buildFloors(scene, W) {
  const M = W.M;
  W.floorGroups = {};
  W.floorCeils = {};
  if (W.ceil2F) W.floorCeils['2F'] = W.ceil2F.slice();
  W.floorLights = {};
  W.floorDefs = FLOOR_BY_ID;
  W.restrooms = {};

  // 1F·2F 는 기존 월드를 쓰므로 그룹만 만들어 두고, 부스·계산대를 나중에 옮겨 담는다.
  for (const def of FLOORS) {
    const g = new THREE.Group();
    g.name = 'floor-' + def.id;
    scene.add(g);
    W.floorGroups[def.id] = g;
    W.floorCeils[def.id] = [];
    W.floorLights[def.id] = [];
  }

  for (const id of ['B2', 'B1', '3F', '4F', '5F']) buildFloor(scene, W, FLOOR_BY_ID[id], M);

  // 1F 화장실(기존 NE 코너 자리) + 나머지 층 화장실
  // 1F 화장실(기존 NE 코너 자리) — 수유실·미화실은 입구 쪽 남벽에 따로
  // 1F 화장실 — 계단·에스컬레이터 입구를 막지 않게 동쪽 뒤편(2F 화장실 바로 아래)으로 옮기고 넓혔다.
  // (예전 위치 x 9.0~12.5 · z 10.75~14.15 는 계단 입구 z=10 바로 앞을 통째로 가로막았다)
  W.restrooms['1F'] = buildRestroomUnit(scene, W, { floor: 0, x1: 8.9, x2: 12.6, z1: -8.8, z2: -2.4, id: '1F', label: '1F',
    nursingRect: { x1: 8.95, x2: 10.6, z1: -2.2, z2: -0.9 }, janitorRect: { x1: 10.8, x2: 12.4, z1: -2.2, z2: -0.9 } });
  W.restrooms['2F'] = buildRestroomUnit(scene, W, { floor: 1, x1: 9.0, x2: 12.5, z1: -8.6, z2: -2.6, id: '2F', label: '2F',
    nursingRect: { x1: 9.1, x2: 10.6, z1: -2.35, z2: -1.05 }, janitorRect: { x1: 10.85, x2: 12.4, z1: -2.35, z2: -1.05 } });
  for (const [id, z1] of [['3F', 4.0], ['4F', 4.0]]) {
    W.restrooms[id] = buildRestroomUnit(scene, W, { floor: FLOOR_BY_ID[id].code, x1: 9.0, x2: 12.5, z1, z2: z1 + 6.2, id, label: id });
  }
  W.restrooms['5F'] = buildRestroomUnit(scene, W, { floor: 5, x1: 9.0, x2: 12.5, z1: 6.2, z2: 12.2, id: '5F', label: '5F' });
  W.restrooms['B1'] = buildRestroomUnit(scene, W, { floor: -1, x1: 9.0, x2: 12.5, z1: 2.8, z2: 8.8, id: 'B1', label: 'B1' });

  // 1F 화장실 안내 지점(손님 AI가 쓰는 좌표)
  W.restroom = { x: 8.3, z: -5.6, door: { x: 8.3, z: -5.6 }, floor: 0 };

  W.floorByName = (code) => FLOORS.find((f) => f.code === code) || FLOORS[2];

  W.setFloorView = (code) => {
    for (const def of FLOORS) {
      const on = def.code === code;
      const g = W.floorGroups[def.id];
      if (g) g.visible = on;
      for (const l of W.floorLights[def.id] || []) l.visible = on;
    }
    // 1F·2F 부스/계산대/화장실은 그룹으로 옮겨 두었으므로 그룹 visible 로 함께 꺼진다
    if (W.setFloor2Lights) W.setFloor2Lights(code === 1 || code === 2);
    W.viewFloor = code;
  };

  // 천장 오픈 탑뷰 — 현재 층 천장과 위층 슬래브를 숨긴다
  W.setTopView = (on, code) => {
    for (const def of FLOORS) {
      for (const m of W.floorCeils[def.id] || []) m.visible = !on || def.code !== code;
    }
    for (const m of W.topBlockers || []) m.visible = !on;
  };

  W.setFloorView(0);
  return W;
}

/* ================= 층 하나 ================= */
function buildFloor(scene, W, def, M) {
  const y = def.y;
  const g = W.floorGroups[def.id];
  g.position.y = y; // 층 높이만큼 그룹을 올리고 내부는 로컬 좌표로 짓는다
  const T = themeMaterials(def, M);
  const X1 = L.floor.x1 + 0.4, X2 = L.floor.x2 - 0.4, Z1 = L.floor.z1 + 0.4, Z2 = L.floor.z2 + 0.9;
  const H = 3.55;
  const isBasement = def.code < 0;
  const A = L.atrium;

  // ── 바닥
  const slab = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, T.floor, { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2, 0.01, (z1 + z2) / 2);
    g.add(p);
    // 걸레받이
    addBox(g, x2 - x1, 0.12, 0.06, T.accent, (x1 + x2) / 2, 0.06, z1 + 0.03, { receive: false });
  };
  if (def.code >= 3) {
    slab(X1, A.x1, Z1, Z2); slab(A.x2, X2, Z1, Z2);
    slab(A.x1, A.x2, Z1, A.z1); slab(A.x1, A.x2, A.z2, Z2);
  } else {
    slab(X1, X2, Z1, Z2);
  }

  // ── 외벽 + 천장
  addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z1 - 0.11);
  addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z2 + 0.11);
  addBox(g, 0.22, H, Z2 - Z1, T.wall, X1 - 0.11, H / 2, (Z1 + Z2) / 2);
  addBox(g, 0.22, H, Z2 - Z1, T.wall, X2 + 0.11, H / 2, (Z1 + Z2) / 2);
  const addCeil = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, M.ceiling, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, H, (z1 + z2) / 2);
    g.add(p);
    W.floorCeils[def.id].push(p);
  };
  if (def.code >= 3) {
    addCeil(X1, A.x1, Z1, Z2); addCeil(A.x2, X2, Z1, Z2);
    addCeil(A.x1, A.x2, Z1, A.z1); addCeil(A.x1, A.x2, A.z2, Z2);
    // 아트리움 난간
    for (const [x1, x2, z1, z2] of [[A.x1, A.x2, A.z1 - 0.06, A.z1], [A.x1, A.x2, A.z2, A.z2 + 0.06], [A.x1 - 0.06, A.x1, A.z1, A.z2], [A.x2, A.x2 + 0.06, A.z1, A.z2]]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(Math.max(x2 - x1, 0.04), 0.95, Math.max(z2 - z1, 0.04)), M.glass);
      glass.position.set((x1 + x2) / 2, 0.55, (z1 + z2) / 2);
      g.add(glass);
      addBox(g, Math.max(x2 - x1, 0.07), 0.06, Math.max(z2 - z1, 0.07), M.brassDim, (x1 + x2) / 2, 1.04, (z1 + z2) / 2, { receive: false });
      W.addCollider(x1 - 0.03, x2 + 0.03, z1 - 0.03, z2 + 0.03, { floor: def.code, tag: 'atrium-rail' });
    }
  } else {
    addCeil(X1, X2, Z1, Z2);
  }

  // ── 층 콜라이더 (외벽)
  W.addCollider(X1 - 0.3, X1 + 0.1, Z1, Z2, { floor: def.code, tag: 'wall' });
  W.addCollider(X2 - 0.1, X2 + 0.3, Z1, Z2, { floor: def.code, tag: 'wall' });
  W.addCollider(X1, X2, Z1 - 0.3, Z1 + 0.1, { floor: def.code, tag: 'wall' });
  W.addCollider(X1, X2, Z2 - 0.1, Z2 + 0.3, { floor: def.code, tag: 'wall' });

  // ── 코브 조명 + 조명
  for (const x of [-8.4, -2.8, 2.8, 8.4]) addBox(g, 0.08, 0.05, Z2 - Z1 - 3.4, T.cove, x, H - 0.1, -0.5, { cast: false, receive: false });
  for (const z of [-9.0, -3.0, 3.0, 9.0]) addBox(g, X2 - X1 - 3.0, 0.05, 0.08, T.cove, 0, H - 0.1, z, { cast: false, receive: false });
  const lights = [];
  const amb = new THREE.HemisphereLight(def.theme === 'cinema' ? 0x60404a : 0xfff2e0, 0x5a5048, 1.15);
  amb.position.set(0, H - 0.2, 0);
  g.add(amb);
  const amb2 = new THREE.AmbientLight(0xfff4e8, def.theme === 'cinema' ? 1.05 : 0.85);
  g.add(amb2);
  lights.push(amb, amb2);
  for (const [x, z] of [[-8.0, 7.0], [-8.0, -6.0], [8.0, -6.0], [8.0, 7.0]]) {
    const l = new THREE.PointLight(def.theme === 'cinema' ? 0xffc890 : 0xffeed6, def.theme === 'cinema' ? 42 : 26, 32, 2);
    l.position.set(x, H - 0.55, z);
    g.add(l);
    lights.push(l);
  }
  W.floorLights[def.id] = lights;

  // ── 층 사인 (남쪽 벽) — 둘 중 하나만 남겨 겹치지 않게 한다
  const s = signPlane(5.2, 1.0, `${def.id} ${def.en.split(' ')[0]}`, `${def.kr} · ${def.en}`, {
    tone: def.theme === 'cinema' ? 'light' : 'dark', bar: true, glow: 0.3, mesh: { ry: Math.PI },
  });
  s.position.set(0, 2.85, Z2 - 0.02);
  g.add(s);

  // ── 엘리베이터 코어 (모든 층 공통 위치)
  buildElevatorCore(scene, W, def, g, M);

  // ── 테마별 공간
  if (def.theme === 'food') buildFoodHall(scene, W, def, g, M, T);
  else if (def.theme === 'living') buildLivingHall(scene, W, def, g, M, T);
  else if (def.theme === 'culture') buildCultureHall(scene, W, def, g, M, T);
  else if (def.theme === 'cinema') buildCinema(scene, W, def, g, M, T);
  else if (def.theme === 'parking') buildGarage(scene, W, def, g, M, T);

  // ── 바닥 분수/광장 소품은 1F 야외라 여기선 생략
  void isBasement;
}

/* ================= 엘리베이터 코어 ================= */
function buildElevatorCore(scene, W, def, g, M) {
  const x1 = -12.05, x2 = -10.45, z1 = -3.3, z2 = -1.7;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const H = 3.55;
  // ── 백화점 엘리베이터 — 까만 상자가 아니라 브러시드 스틸 + 황동 프레임 양문
  const steel = new THREE.MeshStandardMaterial({ color: 0xc3c7cd, metalness: 0.88, roughness: 0.26 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x767c85, metalness: 0.8, roughness: 0.38 });
  // 샤프트 외벽 (스틸 패널)
  addBox(g, 0.14, H, z2 - z1 + 0.22, steelDark, x1 - 0.07, H / 2, cz, { receive: false });
  addBox(g, 0.14, H, z2 - z1 + 0.22, steel, x2 + 0.07, H / 2, cz, { receive: false });
  addBox(g, x2 - x1 + 0.28, H, 0.14, steel, cx, H / 2, z1 - 0.07, { receive: false });
  addBox(g, x2 - x1 + 0.28, H, 0.14, steel, cx, H / 2, z2 + 0.07, { receive: false });
  // 문틀 — 황동
  const dw = 1.52, dh = 2.16;
  addBox(g, 0.12, 0.1, dw + 0.2, M.brass, x2 + 0.14, dh + 0.05, cz, { receive: false });
  for (const s of [-1, 1]) addBox(g, 0.12, dh, 0.1, M.brass, x2 + 0.14, dh / 2, cz + s * (dw / 2 + 0.05), { receive: false });
  // 양문 — 스틸 패널 + 가운데 세로 유리창 + 황동 손잡이
  for (const s of [-1, 1]) {
    addBox(g, 0.08, dh - 0.08, dw / 2 - 0.03, steel, x2 + 0.06, dh / 2, cz + s * (dw / 4 + 0.01), { receive: false });
    const win = plane(0.3, 1.0, M.mirror, { ry: Math.PI / 2, receive: false });
    win.position.set(x2 + 0.11, 1.38, cz + s * (dw / 4 + 0.01));
    g.add(win);
  }
  addBox(g, 0.1, dh - 0.08, 0.03, M.brass, x2 + 0.07, dh / 2, cz, { receive: false });
  // 층 표시등 — 검정 유리 판에 층수 점등
  const indTex = TEX.signTexAspect(def.id, 'ELEVATOR', 0.96 / 0.36, { tone: 'dark', px: 512, glow: 0.85 });
  const ind = plane(0.96, 0.36, signMat(indTex, 0.9), { ry: Math.PI / 2, receive: false });
  ind.position.set(x2 + 0.12, 2.56, cz);
  g.add(ind);
  // 호출 버튼 — 황동 판 + 점등 링
  addBox(g, 0.06, 0.44, 0.2, M.brass, x2 + 0.13, 1.22, cz + 1.1, { receive: false });
  const btn = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  btn.rotation.y = Math.PI / 2; btn.position.set(x2 + 0.17, 1.3, cz + 1.1);
  g.add(btn);
  // 상단 캐노피 조명
  addBox(g, 0.34, 0.06, dw + 0.3, M.brass, x2 + 0.2, dh + 0.24, cz, { cast: false, receive: false });
  // 층 선택 패널 (상호작용)
  const panel = plane(0.5, 1.05, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide }), { ry: Math.PI / 2, receive: false });
  panel.position.set(x2 + 0.05, 1.25, cz + 1.25);
  panel.userData = { kind: 'floorpanel' };
  g.add(panel);
  W.interactables.push(panel);
  const ps = signPlane(0.42, 0.22, 'E', '층 선택', { tone: 'light', px: 256, glow: 0.8, mesh: { ry: Math.PI / 2 } });
  ps.position.set(x2 + 0.04, 2.0, cz + 1.25);
  g.add(ps);
  addBox(g, x2 - x1 + 0.1, 0.28, z2 - z1 + 0.14, M.charcoal, cx, H - 0.16, cz, { receive: false });
  // 1F/2F 기존 월드의 엘리베이터 좌표와 맞춘다
  if (!W.elevatorPad) W.elevatorPad = { x: -10.0, z: -2.5 };
}

/* ================= B1 푸드코트 · 식품관 ================= */
function buildFoodHall(scene, W, def, g, M, T) {
  const y = def.y;
  // 카운터 뒤 주방 벽
  addBox(g, 20, 2.7, 0.18, M.walnut, -0.4, 1.35, -14.15);
  // 식당 테이블 6 — 2열 푸드 부스(z -9.0)와 북쪽 부스(z -13.1) 사이 통로를 비운다.
  // (예전의 z -12.2 테이블 2개는 부스 본체와 겹쳐 있어 뺐다)
  const spots = [[-9.6, -3.4], [-5.6, -3.4], [-1.6, -3.4], [2.4, -3.4], [6.4, -3.4], [10.4, -3.4]];
  for (const [x, z] of spots) {
    addBox(g, 1.1, 0.07, 1.1, M.walnutLight, x, 0.74, z);
    addBox(g, 0.1, 0.72, 0.1, M.darkMetal, x, 0.36, z, { receive: false });
    for (const s of [-1, 1]) {
      addBox(g, 0.34, 0.05, 0.34, M.walnutLight, x + s * 0.82, 0.44, z, { receive: false });
      addBox(g, 0.34, 0.36, 0.06, M.walnutLight, x + s * 0.98, 0.6, z, { receive: false });
    }
    W.addCollider(x - 0.56, x + 0.56, z - 0.56, z + 0.56, { floor: def.code, tag: 'table' });
  }
  // 시장 진열 (중앙 아일랜드)
  for (const [x, z, w] of [[-10.4, 6.4, 3.2], [-6.4, 6.4, 3.2], [2.0, 6.4, 3.2], [5.8, 6.4, 3.2]]) {
    addBox(g, w, 0.7, 1.3, M.walnut, x, 0.35, z);
    addBox(g, w + 0.06, 0.06, 1.36, M.brass, x, 0.72, z, { receive: false });
    for (let i = 0; i < 5; i++) addBox(g, 0.42, 0.2, 0.5, i % 2 ? M.crate : M.walnutLight, x - w / 2 + 0.4 + i * 0.56, 0.85, z, { receive: false });
    W.addCollider(x - w / 2, x + w / 2, z - 0.7, z + 0.7, { floor: def.code, tag: 'display' });
  }
  // 푸드홀 사인 — 월넛 주방벽 앞
  const s = signPlane(5.4, 0.9, 'FOOD HALL', 'B1 푸드코트 · 식품관', { tone: 'light', glow: 0.4 });
  s.position.set(-4.6, 2.9, -13.95);
  g.add(s);
  // 쓰레기 분리수거 · 화분
  for (let i = 0; i < 3; i++) addBox(g, 0.5, 0.9, 0.45, M.steel, 12.0, 0.45, -10.2 + i * 0.55, { receive: false });
  W.addCollider(11.7, 12.3, -10.5, -8.9, { floor: def.code, tag: 'trash' });
  void T;
}

/* ================= 3F 리빙 · 가전관 ================= */
function buildLivingHall(scene, W, def, g, M, T) {
  // 리빙 거실 다이오라마
  const rug = plane(6.2, 4.2, M.carpet, { rx: -Math.PI / 2 });
  rug.position.set(-7.4, 0.03, 3.0);
  g.add(rug);
  const sofa = new THREE.Group(); sofa.position.set(-7.4, 0, 2.0); g.add(sofa);
  addBox(sofa, 2.6, 0.42, 0.95, M.cloth, 0, 0.3, 0);
  addBox(sofa, 2.6, 0.6, 0.22, M.cloth, 0, 0.62, -0.38);
  for (const s of [-1, 1]) addBox(sofa, 0.22, 0.55, 0.95, M.cloth, s * 1.2, 0.55, 0);
  for (let i = 0; i < 3; i++) addBox(sofa, 0.74, 0.15, 0.85, M.ivory, -0.84 + i * 0.84, 0.52, 0, { receive: false });
  W.addCollider(-8.7, -6.1, 1.5, 2.5, { floor: def.code, tag: 'sofa' });
  addBox(g, 1.5, 0.06, 0.8, M.walnutLight, -7.4, 0.42, 0.5);
  for (const [dx, dz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) addBox(g, 0.05, 0.42, 0.05, M.darkMetal, -7.4 + dx, 0.21, 0.5 + dz, { receive: false });
  W.addCollider(-8.2, -6.6, 0.1, 0.9, { floor: def.code, tag: 'table' });
  // TV 월
  addBox(g, 3.4, 2.3, 0.12, M.charcoal, -7.4, 1.5, -1.6);
  addBox(g, 2.4, 1.35, 0.06, new THREE.MeshStandardMaterial({ color: 0x101418, emissive: 0x1a3a5a, emissiveIntensity: 0.5, roughness: 0.3 }), -7.4, 1.6, -1.53, { receive: false });
  W.addCollider(-9.1, -5.7, -1.7, -1.5, { floor: def.code, tag: 'wall' });
  // 침실 세트
  const bed = new THREE.Group(); bed.position.set(-10.2, 0, -6.0); g.add(bed);
  addBox(bed, 2.1, 0.32, 2.6, M.walnut, 0, 0.24, 0);
  addBox(bed, 1.95, 0.24, 2.4, M.ivory, 0, 0.5, 0, { receive: false });
  addBox(bed, 2.1, 0.9, 0.14, M.walnut, 0, 0.66, -1.3);
  W.addCollider(-11.3, -9.1, -7.3, -4.7, { floor: def.code, tag: 'bed' });
  // 키친 세트
  for (const [x, z, w] of [[6.8, -5.6, 3.2], [11.0, -8.4, 1.6]]) {
    addBox(g, w, 0.9, 1.0, M.ivory, x, 0.45, z);
    addBox(g, w, 0.08, 1.04, M.marble, x, 0.94, z, { receive: false });
    for (let i = 0; i < 3; i++) addBox(g, 0.5, 0.02, 0.6, M.steel, x - w / 3 + i * (w / 3), 0.99, z, { receive: false });
    W.addCollider(x - w / 2, x + w / 2, z - 0.52, z + 0.52, { floor: def.code, tag: 'display' });
  }
  // 라운지 + 안내
  const s = signPlane(4.6, 0.8, 'LIVING HALL', '3F 리빙 · 가전관', { tone: 'dark', glow: 0.3 });
  s.position.set(6.2, 2.95, -13.6);
  g.add(s);
  for (const [x, z] of [[-11.8, 12.0], [11.8, 12.0]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.6, 16), T.accent);
    pot.position.set(x, 0.3, z); pot.castShadow = true; g.add(pot);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), M.leaf);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(x + Math.cos(a) * 0.24, 1.1 + Math.sin(i * 1.7) * 0.26, z + Math.sin(a) * 0.24);
      leaf.scale.set(1, 0.65, 0.8); leaf.castShadow = true; g.add(leaf);
    }
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: def.code, tag: 'plant' });
  }
}

/* ================= 4F 컬처 · 키즈관 ================= */
function buildCultureHall(scene, W, def, g, M, T) {
  // 북 카페 · 열람석
  for (const [x, z] of [[-10.6, 4.4], [-7.6, 4.4], [-4.6, 4.4]]) {
    addBox(g, 2.4, 0.06, 0.9, M.walnutLight, x, 0.74, z);
    for (const s of [-1, 1]) {
      addBox(g, 0.42, 0.42, 0.42, T.accent, x + s * 0.8, 0.55, z + 0.8, { receive: false });
      addBox(g, 0.42, 0.06, 0.42, T.accent, x + s * 0.8, 0.32, z + 0.8, { receive: false });
    }
    W.addCollider(x - 1.2, x + 1.2, z - 0.45, z + 0.45, { floor: def.code, tag: 'table' });
  }
  // 책장 벽
  for (const [x, w] of [[-11.6, 1.6], [0.4, 2.4], [9.6, 2.4]]) {
    addBox(g, w, 2.6, 0.4, M.walnut, x, 1.3, -8.2);
    for (let r = 0; r < 4; r++) for (let i = 0; i < Math.floor(w / 0.14); i++) {
      addBox(g, 0.1, 0.34, 0.28, i % 3 === 0 ? M.cloth : i % 3 === 1 ? T.accent : M.ivory, x - w / 2 + 0.12 + i * 0.14, 0.42 + r * 0.55, -8.0, { receive: false });
    }
    W.addCollider(x - w / 2, x + w / 2, -8.45, -7.95, { floor: def.code, tag: 'shelf' });
  }
  // 키즈 놀이방 (볼풀 + 회전목마)
  const play = new THREE.Group(); play.position.set(6.6, 0, 5.4); g.add(play);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.42, 28), T.accent);
  ring.position.y = 0.21; play.add(ring);
  const ballMats = ['#e8899a', '#f2c94c', '#7fc4e8', '#9ad98a', '#c9a0e8'];
  for (let i = 0; i < 40; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: ballMats[i % 5], roughness: 0.45 }));
    const a = Math.random() * Math.PI * 2, r = Math.random() * 2.0;
    b.position.set(Math.cos(a) * r, 0.46, Math.sin(a) * r + 0.1);
    play.add(b);
  }
  W.addCollider(4.3, 8.9, 3.1, 7.7, { floor: def.code, tag: 'ballpit' });
  const horse = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.14, 20), M.brass);
  horse.position.set(6.6, 0.5, -0.9); g.add(horse);
  addBox(g, 0.1, 0.5, 0.1, M.brassDim, 6.6, 0.25, -0.9, { receive: false });
  W.addCollider(5.6, 7.6, -1.9, 0.1, { floor: def.code, tag: 'ride' });
  // 파티션
  addBox(g, 0.12, 2.5, 8.0, M.ivory, 3.4, 1.25, 4.6);
  W.addCollider(3.25, 3.55, 0.6, 8.6, { floor: def.code, tag: 'wall' });
  const s = signPlane(4.6, 0.8, 'CULTURE & KIDS', '4F 컬처 · 키즈관', { tone: 'dark', glow: 0.3 });
  s.position.set(4.6, 2.9, -13.6);
  g.add(s);
  void M; void T;
}

/* ================= 5F 영화관 · VIP ================= */
function buildCinema(scene, W, def, g, M, T) {
  // 카펫 러너
  const runner = plane(5.0, 20, new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0x8a2a3a, roughness: 0.95 }), { rx: -Math.PI / 2 });
  runner.position.set(0, 0.03, 1.0);
  g.add(runner);
  // 벽 사콘 (골드 발광)
  const X1 = L.floor.x1 + 0.46, X2 = L.floor.x2 - 0.46;
  const sconce = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffb060, emissiveIntensity: 1.6, roughness: 0.4 });
  for (const z of [-6.0, -2.0, 2.0, 6.0, 10.0]) {
    for (const x of [X1 + 0.06, X2 - 0.06]) {
      addBox(g, 0.1, 0.5, 0.14, sconce, x, 2.15, z, { cast: false, receive: false });
    }
  }
  // 매표소
  addBox(g, 3.2, 1.1, 0.8, M.walnut, -9.6, 0.55, 6.4);
  addBox(g, 3.3, 0.08, 0.9, M.brass, -9.6, 1.12, 6.4, { receive: false });
  addBox(g, 3.0, 1.6, 0.08, M.glass, -9.6, 1.9, 6.9, { receive: false });
  W.addCollider(-11.3, -7.9, 5.9, 6.9, { floor: def.code, tag: 'counters' });
  const tsign = signPlane(3.4, 0.6, 'TICKET', '매표소 · TICKETS', { tone: 'light', glow: 0.6, mesh: { ry: Math.PI } });
  tsign.position.set(-9.6, 3.0, 6.95);
  g.add(tsign);
  // 팝콘 · 스낵 바
  addBox(g, 3.0, 1.05, 1.4, M.charcoal, -5.4, 0.52, 6.6);
  addBox(g, 3.1, 0.08, 1.5, M.brass, -5.4, 1.08, 6.6, { receive: false });
  for (let i = 0; i < 3; i++) {
    addBox(g, 0.5, 0.42, 0.4, M.ivory, -6.3 + i * 0.9, 1.3, 6.5, { receive: false });
    const pop = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf4e0b0, roughness: 0.9 }));
    pop.position.set(-6.3 + i * 0.9, 1.56, 6.5); pop.scale.y = 0.7; g.add(pop);
  }
  W.addCollider(-6.9, -3.9, 5.9, 7.3, { floor: def.code, tag: 'counters' });
  const psign = signPlane(3.0, 0.6, 'POPCORN', '팝콘 · 음료', { tone: 'light', glow: 0.6, mesh: { ry: Math.PI } });
  psign.position.set(-5.4, 3.0, 7.35);
  g.add(psign);
  // 상영관 입구 2개 (북쪽)
  for (const [i, x] of [[1, -6.0], [2, 1.2]].entries()) {
    const sx = x[1];
    addBox(g, 3.0, 2.6, 0.3, M.charcoal, sx, 1.3, -9.4);
    addBox(g, 1.4, 2.3, 0.1, new THREE.MeshStandardMaterial({ color: 0x14101a, roughness: 0.7 }), sx, 1.15, -9.22, { receive: false });
    const num = signPlane(2.0, 0.55, `SCREEN ${i + 1}`, i === 0 ? '1관 · 210석' : '2관 · 140석', { tone: 'light', glow: 0.7 });
    num.position.set(sx, 2.9, -9.2);
    g.add(num);
    W.addCollider(sx - 1.6, sx + 1.6, -9.6, -9.1, { floor: def.code, tag: 'wall' });
  }
  // 포스터 월
  for (let i = 0; i < 6; i++) {
    const px = -2.0 + i * 2.2;
    const p = plane(1.2, 1.7, new THREE.MeshStandardMaterial({ map: TEX.posterTex(i + 7), roughness: 0.85 }), { receive: false });
    p.position.set(px, 1.9, -9.24);
    g.add(p);
  }
  // 상영관 앞 안내
  addBox(g, 1.6, 0.9, 0.3, M.brassDim, -2.4, 0.45, -8.2, { receive: false });
  W.addCollider(-3.2, -1.6, -8.4, -8.0, { floor: def.code, tag: 'stand' });
  // VIP 라운지
  const rug = plane(6.4, 4.0, M.carpet, { rx: -Math.PI / 2 });
  rug.position.set(-6.2, 0.04, 0.2);
  g.add(rug);
  for (const [x, z, ry] of [[-8.2, -0.6, 0], [-4.2, -0.6, 0], [-6.2, 1.4, Math.PI]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
    addBox(c, 1.3, 0.42, 0.8, M.cloth, 0, 0.3, 0);
    addBox(c, 1.3, 0.55, 0.18, M.cloth, 0, 0.6, -0.31);
    for (const s of [-1, 1]) addBox(c, 0.16, 0.52, 0.8, M.cloth, s * 0.58, 0.5, 0);
    W.addCollider(x - 0.7, x + 0.7, z - 0.45, z + 0.45, { floor: def.code, tag: 'sofa' });
  }
  addBox(g, 1.2, 0.06, 0.7, M.marbleDark, -6.2, 0.42, 0.2);
  addBox(g, 0.08, 0.42, 0.08, M.brass, -6.2, 0.21, 0.2, { receive: false });
  // VIP 사인 + 골드 로프
  const vs = signPlane(3.2, 0.66, 'VIP LOUNGE', '5F · 초청 고객 전용', { tone: 'light', glow: 0.6 });
  vs.position.set(-6.2, 2.6, 2.6);
  g.add(vs);
  for (const s of [-1, 1]) {
    addBox(g, 0.09, 1.0, 0.09, M.brass, -6.2 + s * 1.4, 0.5, 2.5, { receive: false });
  }
  const rope = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.02, 6, 24, Math.PI), M.cloth);
  rope.rotation.x = Math.PI; rope.rotation.z = 0; rope.position.set(-6.2, 0.98, 2.5);
  g.add(rope);
  // 대형 트리(겨울 시즌에 켜지는 오브제 자리)
  const tree = new THREE.Group(); tree.position.set(7.4, 0, 3.4); g.add(tree);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 10), M.walnut);
  trunk.position.y = 0.6; tree.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1f5a3a, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5 - i * 0.3, 1.3, 12), leafMat);
    cone.position.y = 1.3 + i * 0.75; tree.add(cone);
  }
  for (let i = 0; i < 22; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshStandardMaterial({ color: i % 3 ? 0xffd27a : 0xff6a6a, emissive: 0xffc060, emissiveIntensity: 0.5, roughness: 0.4 }));
    const a = Math.random() * Math.PI * 2, r = Math.random() * 1.3, yy = 0.9 + Math.random() * 2.6;
    b.position.set(Math.cos(a) * r * (1 - yy / 6), yy, Math.sin(a) * r * (1 - yy / 6));
    tree.add(b);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffd060, emissiveIntensity: 1.4, roughness: 0.2 }));
  star.position.y = 4.2; tree.add(star);
  W.cinemaTree = tree;
  W.addCollider(6.0, 8.8, 2.0, 4.8, { floor: def.code, tag: 'tree' });
  void T;
}

/* ================= B2 지하 주차장 ================= */
function buildGarage(scene, W, def, g, M, T) {
  const bays = [];
  for (let i = 0; i < 8; i++) bays.push({ x: -10.4 + i * 2.9, z: 3.0, dir: 1 });
  for (let i = 0; i < 8; i++) bays.push({ x: -10.4 + i * 2.9, z: 10.4, dir: -1 });
  // 주차선
  for (const b of bays) {
    if (b.dir > 0) {
      addBox(g, 2.5, 0.012, 0.1, M.ivory, b.x, 0.02, b.z + 2.3, { receive: false, cast: false });
      addBox(g, 0.1, 0.012, 4.4, M.ivory, b.x - 1.25, 0.02, b.z, { receive: false, cast: false });
      addBox(g, 0.1, 0.012, 4.4, M.ivory, b.x + 1.25, 0.02, b.z, { receive: false, cast: false });
    }
  }
  // 기둥
  for (const [x, z] of [[-11.6, -6.0], [-4.2, -6.0], [3.2, -6.0], [10.6, -6.0], [-11.6, 6.8], [-4.2, 6.8], [3.2, 6.8], [10.6, 6.8]]) {
    addBox(g, 0.72, 3.4, 0.72, new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 }), x, 1.7, z);
    addBox(g, 0.85, 0.18, 0.85, T.accent, x, 0.1, z, { receive: false });
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: def.code, tag: 'pillar' });
  }
  // 주차된 차량 5대
  const colors = [0x2c3a4a, 0x8a2a2a, 0xe8e8e4, 0x3a3a40, 0x5a6a7a];
  for (let i = 0; i < 5; i++) {
    const b = bays[i * 2];
    const car = new THREE.Group(); car.position.set(b.x, 0, b.z); g.add(car);
    addBox(car, 1.7, 0.62, 3.9, new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.35, metalness: 0.4 }), 0, 0.62, 0);
    addBox(car, 1.55, 0.5, 2.0, new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.15, metalness: 0.3 }), 0, 1.14, -0.2, { receive: false });
    for (const [wx, wz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14), M.black);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.3, wz); car.add(wheel);
    }
  }
  // 진입로 화살표 · 사인
  const ps = signPlane(4.0, 0.8, 'P B2', '지하 주차장 · 16면', { tone: 'dark', glow: 0.3 });
  ps.position.set(0, 2.7, -13.9);
  g.add(ps);
  for (let i = 0; i < 5; i++) {
    addBox(g, 1.6, 0.012, 0.28, T.accent, -6 + i * 3, 0.03, -0.2, { receive: false, cast: false });
  }
  void M;
}

/* ================= 화장실 · 수유실 · 미화실 ================= */
export function buildRestroomUnit(scene, W, opts) {
  const { floor, x1, x2, z1, z2, id, label } = opts;
  const y = floorY(floor);
  const g = new THREE.Group();
  g.position.y = 0; // 층 그룹 안에 들어가므로 로컬 좌표
  g.name = 'restroom-' + id;
  // 층 그룹에 넣어 층 전환 시 함께 꺼진다
  const floorId = (Object.keys(FLOOR_BY_ID).find((k) => FLOOR_BY_ID[k].code === floor)) || '1F';
  (W.floorGroups && W.floorGroups[floorId] ? W.floorGroups[floorId] : scene).add(g);

  const M = W.M;
  const w = x2 - x1, d = z2 - z1;
  const zm = z1 + d * 0.5;
  const tile = new THREE.MeshStandardMaterial({ color: 0xdfe4e6, roughness: 0.35, metalness: 0.05 });
  const tileDark = new THREE.MeshStandardMaterial({ color: 0x6a7478, roughness: 0.55 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xd8e6ea, roughness: 0.06, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });

  // 바닥 타일
  const fl = plane(w, d, tile, { rx: -Math.PI / 2 });
  fl.position.set((x1 + x2) / 2, 0.022, (z1 + z2) / 2);
  g.add(fl);
  // 서쪽 입구 벽 — 남/여 문 자리를 비우고 3개 구간으로 세운다
  const doorZm = zm - Math.min(1.05, d * 0.22);
  const doorZw = zm + Math.min(1.05, d * 0.22);
  const wallSeg = (za, zb) => {
    if (zb - za < 0.05) return;
    addBox(g, 0.12, 2.9, zb - za, tileDark, x1 - 0.06, 1.45, (za + zb) / 2);
  };
  wallSeg(z1, doorZm - 0.55);
  wallSeg(doorZm + 0.55, doorZw - 0.55);
  wallSeg(doorZw + 0.55, z2);
  // 남/여 칸막이
  addBox(g, w, 2.9, 0.12, tileDark, (x1 + x2) / 2, 1.45, zm);
  // 마감 벽 (동/남/북)
  addBox(g, 0.12, 2.9, d, tileDark, x2 + 0.06, 1.45, (z1 + z2) / 2);
  addBox(g, w, 2.9, 0.12, tileDark, (x1 + x2) / 2, 1.45, z1 - 0.06);
  addBox(g, w, 2.9, 0.12, tileDark, (x1 + x2) / 2, 1.45, z2 + 0.06);
  // 콜라이더 — 문이 있는 서쪽 벽은 두 방 문 위치를 비운다
  W.addCollider(x1 - 0.14, x1 + 0.02, z1, doorZm - 0.55, { floor, tag: 'restroom-wall' });
  W.addCollider(x1 - 0.14, x1 + 0.02, doorZm + 0.55, doorZw - 0.55, { floor, tag: 'restroom-wall' });
  W.addCollider(x1 - 0.14, x1 + 0.02, doorZw + 0.55, z2, { floor, tag: 'restroom-wall' });
  W.addCollider(x1, x2, zm - 0.1, zm + 0.1, { floor, tag: 'restroom-wall' });
  W.addCollider(x1, x2, z1 - 0.14, z1 + 0.02, { floor, tag: 'restroom-wall' });
  W.addCollider(x1, x2, z2 - 0.02, z2 + 0.14, { floor, tag: 'restroom-wall' });
  W.addCollider(x2 - 0.02, x2 + 0.14, z1, z2, { floor, tag: 'restroom-wall' });

  // 출입문 — 복도에서 내부가 보이지 않게 불투명 프로스트 패널 + 문 상부 벽
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xdfe6e8, roughness: 0.45, metalness: 0.08 });
  for (const [dz] of [[doorZm], [doorZw]]) {
    addBox(g, 0.07, 2.06, 0.88, doorMat, x1, 1.05, dz, { receive: false });
    addBox(g, 0.11, 0.05, 0.92, M.brassDim, x1, 2.10, dz, { receive: false });
    addBox(g, 0.11, 0.05, 0.92, M.brassDim, x1, 0.03, dz, { receive: false });
    addBox(g, 0.05, 0.9, 0.03, M.brassDim, x1 - 0.05, 1.05, dz + 0.34, { receive: false });
    // 문 위 벽 (문틈으로 안이 보이지 않게)
    addBox(g, 0.12, 0.8, 1.12, tileDark, x1 - 0.06, 2.52, dz);
  }
  // 복도 안내 — 작고 정갈한 스카시 표식 하나만
  const bigTex = TEX.signTexAspect(`RESTROOM · ${label}`, '남/여 · 수유실 · 미화실', 2.3 / 0.52, { tone: 'dark', px: 1024, glow: 0.25 });
  const bigMat = signMat(bigTex, 0.3);
  const big = plane(2.3, 0.52, bigMat, { ry: -Math.PI / 2, receive: false });
  big.position.set(x1 - 0.04, 2.86, (doorZm + doorZw) / 2);
  g.add(big);
  // 바닥 안내 매트
  const mat2 = plane(0.9, 2.2, new THREE.MeshStandardMaterial({ color: 0x2a3238, roughness: 0.95 }), { rx: -Math.PI / 2 });
  mat2.position.set(x1 - 0.6, 0.028, (doorZm + doorZw) / 2);
  g.add(mat2);

  const mkRoom = (which, rz1, rz2) => {
    const stalls = [];
    const sinks = [];
    const bedets = [];
    const rzc = (rz1 + rz2) / 2;
    const stallDepth = Math.min(1.25, (rz2 - rz1) * 0.62);
    // 3칸 슬롯 (동쪽 벽을 등지고 서쪽을 바라봄)
    for (let i = 0; i < 3; i++) {
      const sz = rz1 + (rz2 - rz1) * (0.19 + i * 0.27);
      const sx = x2 - stallDepth / 2 - 0.06;
      const st = new THREE.Group();
      g.add(st);
      // 칸막이
      const part = addBox(st, 0.05, 2.05, (rz2 - rz1) * 0.25, tile, sx, 1.03, sz - (rz2 - rz1) * 0.135, { receive: false });
      const part2 = addBox(st, 0.05, 2.05, (rz2 - rz1) * 0.25, tile, sx, 1.03, sz + (rz2 - rz1) * 0.135, { receive: false });
      const doorP = addBox(st, 0.04, 1.95, (rz2 - rz1) * 0.26, tileDark, sx - stallDepth / 2, 1.0, sz, { receive: false });
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.4, 14), M.ivory);
      bowl.position.set(sx + 0.18, 0.2, sz); st.add(bowl);
      const tank = addBox(st, 0.36, 0.35, 0.5, M.ivory, x2 - 0.2, 0.62, sz, { receive: false });
      const seat = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 14), M.ivory);
      seat.rotation.x = Math.PI / 2; seat.position.set(sx + 0.18, 0.42, sz); st.add(seat);
      // 비데 (유료 업그레이드 시 표시)
      const bd = addBox(st, 0.24, 0.08, 0.3, new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.25, metalness: 0.3 }), sx + 0.18, 0.35, sz + 0.24, { receive: false });
      bd.visible = false;
      st.visible = false;
      stalls.push({ group: st, parts: [part, part2, doorP, bowl, tank, seat], bidet: bd, pos: { x: sx, z: sz } });
      // 콜라이더 (설치 시 활성)
      const col = W.addCollider(sx - stallDepth / 2, x2, sz - (rz2 - rz1) * 0.14, sz + (rz2 - rz1) * 0.14, { floor, tag: 'stall', active: false });
      stalls[stalls.length - 1].collider = col;
    }
    // 세면대 3개 (서쪽 벽)
    for (let i = 0; i < 3; i++) {
      const sz = rz1 + (rz2 - rz1) * (0.2 + i * 0.3);
      const sg = new THREE.Group(); g.add(sg);
      const counter = addBox(sg, 0.55, 0.1, 0.8, M.marble, x1 + 0.34, 0.84, sz, { receive: false });
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.12, 16), M.ivory);
      basin.position.set(x1 + 0.36, 0.8, sz); sg.add(basin);
      const tap = addBox(sg, 0.05, 0.24, 0.05, M.steel, x1 + 0.14, 1.0, sz, { receive: false });
      const mir = plane(0.62, 0.8, M.mirror, { ry: Math.PI / 2, receive: false });
      mir.position.set(x1 + 0.06, 1.65, sz); g.add(mir);
      sg.visible = false;
      const scol = W.addCollider(x1, x1 + 0.62, sz - 0.42, sz + 0.42, { floor, tag: 'sink', active: false });
      sinks.push({ group: sg, parts: [counter, basin, tap], mirror: mir, pos: { x: x1 + 0.36, z: sz }, collider: scol });
    }
    // 핸드드라이기 (벽걸이)
    const dryer = new THREE.Group(); g.add(dryer);
    addBox(dryer, 0.26, 0.36, 0.18, M.steel, x1 + 0.16, 1.15, rzc + 1.0, { receive: false });
    addBox(dryer, 0.2, 0.06, 0.22, M.darkMetal, x1 + 0.2, 1.0, rzc + 1.0, { receive: false });
    dryer.visible = false;
    // 파우더룸 (여자 화장실)
    const powder = new THREE.Group(); g.add(powder);
    if (which === 'women') {
      addBox(powder, 0.9, 0.1, 0.6, M.marble, x2 - 0.9, 0.86, rz1 + 0.45, { receive: false });
      addBox(powder, 0.09, 0.8, 0.5, M.marble, x2 - 0.9, 0.43, rz1 + 0.45, { receive: false });
      for (let i = 0; i < 3; i++) {
        const mir = plane(0.5, 0.75, M.mirror, { ry: Math.PI, receive: false });
        mir.position.set(x2 - 1.6 + i * 0.7, 1.6, rz1 + 0.6);
        g.add(mir); powder.add(mir);
      }
      const stl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), M.cloth);
      stl.position.set(x2 - 1.4, 0.21, rz1 + 1.1); powder.add(stl);
    }
    powder.visible = false;
    return { rz1, rz2, stalls, sinks, dryer, powder, bidetOn: false, dryerOn: false, powderOn: false };
  };
  const men = mkRoom('men', z1 + 0.12, zm - 0.12);
  const women = mkRoom('women', zm + 0.12, z2 - 0.12);

  // 방 표시 바닥
  for (const [rz1, rz2, col] of [[z1 + 0.12, zm - 0.12, 0x7fb6e8], [zm + 0.12, z2 - 0.12, 0xe8a0c0]]) {
    const p = plane(w * 0.5, 0.05, new THREE.MeshBasicMaterial({ color: col }), { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2 + 0.9, 0.028, (rz1 + rz2) / 2);
    g.add(p);
  }
  // 청소도구함 (미화실)
  const jan = new THREE.Group(); g.add(jan);
  const jr = opts.janitorRect || { x1: x2 - 1.55, x2: x2 - 0.05, z1: z2 + 0.2, z2: z2 + 1.45 };
  const jx1 = jr.x1, jx2 = jr.x2, jz1 = jr.z1, jz2 = jr.z2;
  addBox(jan, jx2 - jx1, 2.3, 0.08, tileDark, (jx1 + jx2) / 2, 1.15, jz2, { receive: false });
  addBox(jan, 0.08, 2.3, jz2 - jz1, tileDark, jx1, 1.15, (jz1 + jz2) / 2, { receive: false });
  addBox(jan, jx2 - jx1, 2.3, 0.08, tileDark, (jx1 + jx2) / 2, 1.15, jz1, { receive: false });
  const jsign = signPlane(1.1, 0.32, 'JANITOR', '미화실 · 청소도구', { tone: 'light', px: 512, glow: 0.4 });
  jsign.position.set((jx1 + jx2) / 2, 1.85, jz1 - 0.02);
  g.add(jsign);
  for (let i = 0; i < 3; i++) addBox(jan, 0.28, 0.5, 0.3, M.steel, jx1 + 0.3 + i * 0.32, 0.25, jz2 - 0.35, { receive: false });
  addBox(jan, 0.5, 1.5, 0.35, new THREE.MeshStandardMaterial({ color: 0x4a7a8a, roughness: 0.6 }), jx2 - 0.32, 0.75, jz2 - 0.5, { receive: false });
  const janCol = W.addCollider(jx1, jx2, jz1, jz2, { floor, tag: 'janitor', active: false });
  jan.visible = false;

  // 수유실
  const nurse = new THREE.Group(); g.add(nurse);
  const nr = opts.nursingRect || { x1: x1 + 0.05, x2: x1 + 1.55, z1: z2 + 0.2, z2: z2 + 1.7 };
  const nx1 = nr.x1, nx2 = nr.x2, nz1 = nr.z1, nz2 = nr.z2;
  addBox(nurse, nx2 - nx1, 2.3, 0.08, M.ivory, (nx1 + nx2) / 2, 1.15, nz2, { receive: false });
  addBox(nurse, 0.08, 2.3, nz2 - nz1, M.ivory, nx2, 1.15, (nz1 + nz2) / 2, { receive: false });
  addBox(nurse, 0.08, 2.3, nz2 - nz1, M.ivory, nx1, 1.15, (nz1 + nz2) / 2, { receive: false });
  addBox(nurse, nx2 - nx1, 2.3, 0.08, M.ivory, (nx1 + nx2) / 2, 1.15, nz1, { receive: false });
  addBox(nurse, 0.7, 0.42, 0.9, M.cloth, nx1 + 0.45, 0.3, (nz1 + nz2) / 2, { receive: false });
  addBox(nurse, 0.7, 0.5, 0.12, M.cloth, nx1 + 0.45, 0.55, (nz1 + nz2) / 2 - 0.4, { receive: false });
  addBox(nurse, 0.4, 0.5, 0.4, M.ivory, nx2 - 0.4, 0.6, nz2 - 0.4, { receive: false });
  const nsign = signPlane(1.3, 0.4, 'NURSING ROOM', '수유실 · 유아 휴게', { tone: 'dark', px: 512, glow: 0.25 });
  nsign.position.set((nx1 + nx2) / 2, 1.9, nz1 - 0.02);
  g.add(nsign);
  const nurseCol = W.addCollider(nx1, nx2, nz1, nz2, { floor, tag: 'nursing', active: false });
  nurse.visible = false;

  // 조명
  const rl = new THREE.PointLight(0xe8f6ff, 22, 10, 2);
  rl.position.set((x1 + x2) / 2, 2.6, (z1 + z2) / 2);
  g.add(rl);
  const rl2 = new THREE.PointLight(0xffffff, 14, 8, 2);
  rl2.position.set((x1 + x2) / 2, 2.4, z1 + 1.2);
  g.add(rl2);
  const rl3 = new THREE.PointLight(0xffffff, 14, 8, 2);
  rl3.position.set((x1 + x2) / 2, 2.4, z2 - 1.2);
  g.add(rl3);
  for (const l of [rl, rl2, rl3]) (W.floorLights[floorId] || []).push(l);
  (W.floorLights[Object.keys(FLOOR_BY_ID).find((k) => FLOOR_BY_ID[k].code === floor)] || []).push(rl);

  const unit = {
    id, floor, group: g, x1, x2, z1, z2, men, women, janitor: jan, nursing: nurse,
    janitorCol: janCol,
    nursingCol: nurseCol,
    janRect: { x1: jx1, x2: jx2, z1: jz1, z2: jz2 },
    nurseRect: { x1: nx1, x2: nx2, z1: nz1, z2: nz2 },
  };
  return unit;
}

// 화장실 상태(칸/비데/드라이어/파우더/수유실/미화실)를 3D에 반영한다
export function applyRestroomState(unit, st) {
  if (!unit || !st) return;
  for (const [room, n] of [[unit.men, st.men || 0], [unit.women, st.women || 0]]) {
    room.stalls.forEach((s, i) => {
      const on = i < n;
      s.group.visible = on;
      if (s.collider) s.collider.active = on;
    });
    room.sinks.forEach((s, i) => {
      const on = i < n;
      s.group.visible = on;
      if (s.mirror) s.mirror.visible = on;
      if (s.collider) s.collider.active = on;
    });
    const bidet = room === unit.men ? !!st.bidetMen : !!st.bidetWomen;
    for (const s of room.stalls) s.bidet.visible = bidet;
    room.dryer.visible = !!st.dryer;
    room.powder.visible = !!st.powder && room === unit.women;
  }
  unit.nursing.visible = !!st.nursing;
  unit.janitor.visible = !!st.janitor;
  if (unit.nursingCol) unit.nursingCol.active = !!st.nursing;
  if (unit.janitorCol) unit.janitorCol.active = !!st.janitor;
  unit.state = { ...st };
}
