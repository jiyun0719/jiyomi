// B2~5F 7개 층의 3D 셸·테마 공간·화장실/수유실/미화실을 절차적으로 짓는다.
// 각 층은 하나의 THREE.Group 으로 묶여 층 이동 시 visible 만 전환된다(렉 방지).
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, STAIRS, EXP, spreadGroup, spreadRect, FLOORS, FLOOR_BY_ID, floorY, stripSpans, CEIL_HOLES, PRAMP } from './layout.js';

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
    // 5F 는 다른 층보다 어둡게 보였다 — 벽·바닥 알베도를 올리고 거칠기를 낮춰
    // 간접광이 벽에 부딪혀 퍼지게 한다.
    // 2026-12-15: 분홍 빛을 한 단계 죽인 차분한 시네마 톤(버건디 + 웜 그레이지).
    return {
      floor: new THREE.MeshStandardMaterial({ color: 0x4e403e, roughness: 0.84, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ color: 0x5c504a, roughness: 0.88, envMapIntensity: 0.65 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd8b46c, roughness: 0.28, metalness: 0.72 }),
      cove: new THREE.MeshStandardMaterial({ color: 0xffe2b4, emissive: 0xffc078, emissiveIntensity: 1.8, roughness: 0.5 }),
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
  // 1F 화장실 — 동쪽 외벽을 따라 뒤쪽 서비스 라인으로 내렸다. (CELINNE 매장 정면을 가리지 않게)
  //   수유실·미화실은 유닛 남쪽(1F 남측 로비)에 붙여 두고, 에스컬레이터 승강구(z=1.5)와는 떼어 둔다.
  W.restrooms['1F'] = buildRestroomUnit(scene, W, { floor: 0, x1: 13.55, x2: 17.2, z1: -6.6, z2: -0.2, id: '1F', label: '1F',
    nursingRect: { x1: 13.6, x2: 15.2, z1: 0.0, z2: 1.3 }, janitorRect: { x1: 15.5, x2: 17.1, z1: 0.0, z2: 1.3 } });
  W.restrooms['2F'] = buildRestroomUnit(scene, W, { floor: 1, x1: 13.65, x2: 17.15, z1: -8.6, z2: -2.6, id: '2F', label: '2F',
    nursingRect: { x1: 13.7, x2: 15.2, z1: -2.35, z2: -1.05 }, janitorRect: { x1: 15.5, x2: 17.1, z1: -2.35, z2: -1.05 } });
  for (const [id, z1] of [['3F', 4.0], ['4F', 4.0]]) {
    W.restrooms[id] = buildRestroomUnit(scene, W, { floor: FLOOR_BY_ID[id].code, x1: 13.65, x2: 17.15, z1, z2: z1 + 6.2, id, label: id });
  }
  W.restrooms['5F'] = buildRestroomUnit(scene, W, { floor: 5, x1: 13.65, x2: 17.15, z1: 6.2, z2: 12.2, id: '5F', label: '5F' });
  W.restrooms['B1'] = buildRestroomUnit(scene, W, { floor: -1, x1: 13.65, x2: 17.15, z1: 2.8, z2: 8.8, id: 'B1', label: 'B1' });

  // 1F·2F 는 메인 월드라 층그룹 Y가 0 이지만, 엘리베이터 코어는 7개 층 모두 같은 위치에 있어야 한다
  buildElevatorCore(scene, W, FLOOR_BY_ID['1F'], W.floorGroups['1F'], M);
  const g2f = new THREE.Group(); g2f.position.y = FLOOR_BY_ID['2F'].y; W.floorGroups['2F'].add(g2f);
  buildElevatorCore(scene, W, FLOOR_BY_ID['2F'], g2f, M);

  // 1F 화장실 안내 지점(손님 AI가 쓰는 좌표) — 유닛 서쪽 문 앞
  W.restroom = { x: 13.1, z: -3.4, door: { x: 13.1, z: -3.4 }, floor: 0 };

  W.floorByName = (code) => FLOORS.find((f) => f.code === code) || FLOORS[2];

  W.setFloorView = (code) => {
    for (const def of FLOORS) {
      // 1F·2F 는 아트리움으로 뚫려 있어 위아래가 서로 보여야 한다 —
      //   2F에 있어도 1F 그룹을 끄지 않는다(내려다보면 매장이 사라지던 문제)
      const on = def.code === code || ((code === 0 || code === 1) && (def.code === 0 || def.code === 1));
      const g = W.floorGroups[def.id];
      if (g) g.visible = on;
      for (const l of W.floorLights[def.id] || []) l.visible = on;
    }
    // 1F·2F 부스/계산대/화장실은 그룹으로 옮겨 두었으므로 그룹 visible 로 함께 꺼진다
    if (W.setFloor2Lights) W.setFloor2Lights(code === 1 || code === 2);
    W.viewFloor = code;
  };

  // 천장 오픈 탑뷰 — 위에서 내려다보므로 모든 층의 천장과 위층 슬래브를 숨긴다.
  //   예전엔 현재 층 천장만 숨겨, 1F 화장실 탑뷰를 위에서 보면 2F 천장(7.75m)이 덮고 있었다(제보 25)
  //   탑뷰 위층은 통째로 숨긴다 — 2F 바닥에 선 부스가 아래층 화장실을 가린다.
  W.setTopView = (on, code) => {
    const baseY = floorY(code == null ? 0 : code);
    for (const def of FLOORS) {
      for (const m of W.floorCeils[def.id] || []) m.visible = !on;
      const g = W.floorGroups[def.id];
      if (g && on) g.visible = !(def.y > baseY + 0.01);
    }
    for (const m of W.topBlockers || []) m.visible = !on;
    if (!on) W.setFloorView(code === 2 ? 2 : (code == null ? 0 : code));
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
  // 3F 이상은 아트리움 보이드가 2F 천장에서 닫혔었다 — 지금은 5F 바닥까지 똑같이 뚫어
  //   1층에서 위층까지 시원하게 올려다보이게 한다(제보 24). 둘레에는 층마다 난간을 두른다.
  const atriumOpen = def.code >= 3;
  const aParts = (x1, x2, z1, z2) => {
    if (!atriumOpen) return [[x1, x2, z1, z2]];
    const out = [];
    const ax1 = Math.max(x1, A.x1), ax2 = Math.min(x2, A.x2);
    const az1 = Math.max(z1, A.z1), az2 = Math.min(z2, A.z2);
    out.push([x1, x2, z1, az1]);
    out.push([x1, x2, az2, z2]);
    out.push([x1, ax1, az1, az2]);
    out.push([ax2, x2, az1, az2]);
    return out.filter(([a, b, c, d]) => b - a > 0.05 && d - c > 0.05);
  };
  for (const [a, b, c, d] of aParts(X1, X2, Z1, Z2)) slab(a, b, c, d);

  // ── 외벽 + 천장
  addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z1 - 0.11);
  addBox(g, X2 - X1, H, 0.22, T.wall, 0, H / 2, Z2 + 0.11);
  addBox(g, 0.22, H, Z2 - Z1, T.wall, X1 - 0.11, H / 2, (Z1 + Z2) / 2);
  if (def.id === 'B2') {
    // B2 동벽 — 야외 광장에서 내려오는 경사로 출입구(폭 2.7m)를 뚫는다(제보 14)
    const dz1 = PRAMP.door.z1, dz2 = PRAMP.door.z2;
    const seg = (za, zb) => { if (zb - za > 0.05) addBox(g, 0.22, H, zb - za, T.wall, X2 + 0.11, H / 2, (za + zb) / 2); };
    seg(Z1, dz1);
    seg(dz2, Z2);
    addBox(g, 0.22, H - 2.9, dz2 - dz1, T.wall, X2 + 0.11, 2.9 + (H - 2.9) / 2, (dz1 + dz2) / 2);
    // 문틀 마감
    addBox(g, 0.3, 2.9, 0.16, M.brassDim, X2 + 0.11, 1.45, dz1, { receive: false });
    addBox(g, 0.3, 2.9, 0.16, M.brassDim, X2 + 0.11, 1.45, dz2, { receive: false });
    addBox(g, 0.3, 0.16, dz2 - dz1, M.brassDim, X2 + 0.11, 2.9, (dz1 + dz2) / 2, { receive: false });
  } else {
    addBox(g, 0.22, H, Z2 - Z1, T.wall, X2 + 0.11, H / 2, (Z1 + Z2) / 2);
  }
  // 시네마(5F)는 검은 천장이 층을 어둡게 보이게 했다 — 밝은 로즈 그레이 천장을 따로 쓴다
  const ceilMat = def.theme === 'cinema'
    ? new THREE.MeshStandardMaterial({ color: 0x9a908c, roughness: 0.9, emissive: 0x3a3230, emissiveIntensity: 0.16 })
    : M.ceiling;
  const addCeil = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, ceilMat, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, H, (z1 + z2) / 2);
    g.add(p);
    W.floorCeils[def.id].push(p);
  };
  addCeil(X1, X2, Z1, Z2);
  if (atriumOpen) {
    // 천장도 같은 구멍을 뚫는다 — 이미 깔은 판을 지우고 조각으로 다시 깐다 (최상층 5F 천장은 닫아 둔다)
    if (def.code < 5) {
      const old = W.floorCeils[def.id].pop();
      if (old) { g.remove(old); old.geometry.dispose(); }
      for (const [a, b, c, d] of aParts(X1, X2, Z1, Z2)) addCeil(a, b, c, d);
    }
    // 층 둘레 난간 (유리 + 황동 핸드레일) — 아래층에서 올려다봐도, 이 층에서 내려다봐도 안전하게
    const railY = 0;
    const rail = (x1, x2, z1, z2) => {
      const w = x2 - x1, d = z2 - z1;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.04), 0.9, Math.max(d, 0.04)), M.glass);
      glass.position.set((x1 + x2) / 2, railY + 0.52, (z1 + z2) / 2);
      glass.castShadow = false; glass.receiveShadow = false;
      g.add(glass);
      addBox(g, Math.max(w, 0.06), 0.06, Math.max(d, 0.06), M.brassDim, (x1 + x2) / 2, railY + 0.99, (z1 + z2) / 2, { receive: false });
      W.addCollider(x1 - 0.03, x2 + 0.03, z1 - 0.03, z2 + 0.03, { floor: def.code, tag: 'atrium-rail' });
    };
    rail(A.x1, A.x2, A.z1 - 0.07, A.z1);
    rail(A.x1, A.x2, A.z2, A.z2 + 0.07);
    rail(A.x1 - 0.07, A.x1, A.z1, A.z2);
    rail(A.x2, A.x2 + 0.07, A.z1, A.z2);
  }

  // ── 층 콜라이더 (외벽)
  W.addCollider(X1 - 0.3, X1 + 0.1, Z1, Z2, { floor: def.code, tag: 'wall' });
  if (def.id === 'B2') {
    W.addCollider(X2 - 0.1, X2 + 0.3, Z1, PRAMP.door.z1, { floor: def.code, tag: 'wall' });
    W.addCollider(X2 - 0.1, X2 + 0.3, PRAMP.door.z2, Z2, { floor: def.code, tag: 'wall' });
  } else {
    W.addCollider(X2 - 0.1, X2 + 0.3, Z1, Z2, { floor: def.code, tag: 'wall' });
  }
  W.addCollider(X1, X2, Z1 - 0.3, Z1 + 0.1, { floor: def.code, tag: 'wall' });
  W.addCollider(X1, X2, Z2 - 0.1, Z2 + 0.3, { floor: def.code, tag: 'wall' });

  // ── 코브 조명 — 아트리움 보이드 위를 가로지르지 않게 구간을 나눠 배치
  const coveHoles = def.code >= 3 ? [CEIL_HOLES[0]] : [];
  for (const x of [-8.4, -2.8, 2.8, 8.4]) {
    for (const [za, zb] of stripSpans('z', x, -0.5 - (Z2 - Z1 - 3.4) / 2, -0.5 + (Z2 - Z1 - 3.4) / 2, 0.08, coveHoles)) {
      addBox(g, 0.08, 0.05, zb - za, T.cove, x, H - 0.1, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  for (const z of [-9.0, -3.0, 3.0, 9.0]) {
    for (const [xa, xb] of stripSpans('x', z, -(X2 - X1 - 3.0) / 2, (X2 - X1 - 3.0) / 2, 0.08, coveHoles)) {
      addBox(g, xb - xa, 0.05, 0.08, T.cove, (xa + xb) / 2, H - 0.1, z, { cast: false, receive: false });
    }
  }
  const lights = [];
  const cine = def.theme === 'cinema';
  const amb = new THREE.HemisphereLight(cine ? 0xd6c8c2 : 0xfff2e0, cine ? 0x8f8a86 : 0x8a8078, cine ? 3.6 : 2.5);
  amb.position.set(0, H - 0.2, 0);
  g.add(amb);
  const amb2 = new THREE.AmbientLight(0xfff4e8, cine ? 3.2 : 2.0);
  g.add(amb2);
  lights.push(amb, amb2);
  for (const [x, z] of [[-8.0, 7.0], [-8.0, -6.0], [8.0, -6.0], [8.0, 7.0], [0, 0.5]]) {
    const l = new THREE.PointLight(cine ? 0xffcf9a : 0xffeed6, cine ? 115 : 52, 36, 2);
    l.position.set(x, H - 0.55, z);
    g.add(l);
    lights.push(l);
  }
  // 밤 시간대 실내 보광(applySkyTime)이 되돌릴 수 있게 기준 세기를 남긴다
  for (const l of lights) l.userData.baseI = l.intensity;
  // 시네마(5F) 벽면 간접조명 — 벽 상단 코브 아래에 발광 띠를 붙여 벽이 검게 죽지 않게 한다
  if (cine) {
    const wash = new THREE.MeshBasicMaterial({ color: 0xffdca8, transparent: true, opacity: 0.5, depthWrite: false });
    for (const z of [-10.5, -5.0, 0.5, 6.0]) {
      for (const [wx, ry] of [[X1 + 0.02, Math.PI / 2], [X2 - 0.02, -Math.PI / 2]]) {
        const w = plane(4.6, 0.5, wash, { ry, receive: false });
        w.position.set(wx, H - 0.52, z);
        g.add(w);
      }
    }
    for (const x of [-6.0, 0.0, 6.0]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.6), new THREE.MeshBasicMaterial({ color: 0xffe4bc, transparent: true, opacity: 0.42, depthWrite: false }));
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, H - 0.05, -1.0);
      g.add(panel);
      const panel2 = panel.clone();
      panel2.position.set(x, H - 0.05, -11.6);
      g.add(panel2);
    }
  }
  W.floorLights[def.id] = lights;
  // 천장 라이트 패널(발광) — 어두운 층이 검게 죽지 않게
  for (const [px, pz] of [[-6.5, -6.0], [6.5, -6.0], [-6.5, 6.0], [6.5, 6.0], [0, 0]]) {
    addBox(g, 2.2, 0.04, 0.5, M.lightPanel, px, H - 0.06, pz, { cast: false, receive: false });
  }

  // ── 층 사인 (남쪽 벽) — 둘 중 하나만 남겨 겹치지 않게 한다
  const s = signPlane(5.2, 1.0, `${def.id} ${def.en}`, null, {
    tone: def.theme === 'cinema' ? 'light' : 'dark', bar: true, glow: 0.3, mesh: { ry: Math.PI },
  });
  s.position.set(0, 2.85, Z2 - 0.02);
  g.add(s);

  // ── 엘리베이터 코어 (모든 층 공통 위치)
  buildElevatorCore(scene, W, def, g, M);

  // ── 테마별 공간
  //    손으로 찍어 둔 소품 좌표(설계 좌표)를 확장 배율만큼 바깥으로 펼친다.
  //    구조물(외벽·슬래브·천장·엘리베이터)은 L 값으로 이미 확장된 좌표라 건드리지 않는다.
  const cg = new THREE.Group();
  g.add(cg);
  const origAdd = W.addCollider;
  if (def.theme !== 'parking') {
    W.addCollider = (x1, x2, z1, z2, o = {}) => origAdd(...spreadRect(x1, x2, z1, z2), o);
  }
  try {
    if (def.theme === 'food') buildFoodHall(scene, W, def, cg, M, T);
    else if (def.theme === 'living') buildLivingHall(scene, W, def, cg, M, T);
    else if (def.theme === 'culture') buildCultureHall(scene, W, def, cg, M, T);
    else if (def.theme === 'cinema') buildCinema(scene, W, def, cg, M, T);
    else if (def.theme === 'parking') buildGarage(scene, W, def, g, M, T);
  } finally {
    W.addCollider = origAdd;
  }
  if (def.theme !== 'parking') spreadGroup(cg);

  // ── 바닥 분수/광장 소품은 1F 야외라 여기선 생략
  void isBasement;
}

/* ================= 엘리베이터 코어 ================= */
function buildElevatorCore(scene, W, def, g, M) {
  // 샤프트는 외벽 뒤로 밀어 넣고, 매장 안에는 문틀·문·호출 버튼만 벽면과 나란히(flush) 보이게 한다
  // 확장된 서벽에 붙여 매립 — 문면이 실내 벽면에서 0.6m 안쪽
  const DX = -6.24;
  const x1 = -12.05 + DX, x2 = -10.45 + DX, z1 = -3.3, z2 = -1.7;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const H = 3.55;
  // ── 백화점 엘리베이터 — 까만 상자가 아니라 브러시드 스틸 + 황동 프레임 양문
  const steel = new THREE.MeshStandardMaterial({ color: 0xc3c7cd, metalness: 0.88, roughness: 0.26 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x767c85, metalness: 0.8, roughness: 0.38 });
  // ── 전망형(유리) 카 — 제보 7: 카 내부 정면 판·샤프트 뒷벽이 불투명해 바깥이 안 보였다
  //    뒷벽(서)·옆벽(남·북)을 투명 유리 + 황동 창틀로 바꾸고, 문 안쪽도 유리로 뚫는다.
  const shaftGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdceaf2, roughness: 0.06, metalness: 0.06, transparent: true, opacity: 0.14,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5,
  });
  // 뒷벽(서) — 유리 + 황동 창틀
  addBox(g, 0.05, H, z2 - z1 + 0.22, shaftGlass, x1 - 0.03, H / 2, cz, { receive: false, cast: false });
  for (const yy of [0.06, H * 0.5, H - 0.05]) addBox(g, 0.12, 0.08, z2 - z1 + 0.26, M.brassDim, x1 - 0.05, yy, cz, { receive: false });
  for (const zz of [z1 + 0.02, cz, z2 - 0.02]) addBox(g, 0.12, H, 0.08, M.brassDim, x1 - 0.05, H / 2, zz, { receive: false });
  // 옆벽(남·북) — 유리
  addBox(g, x2 - x1 + 0.28, H, 0.05, shaftGlass, cx, H / 2, z1 - 0.03, { receive: false, cast: false });
  addBox(g, x2 - x1 + 0.28, H, 0.05, shaftGlass, cx, H / 2, z2 + 0.03, { receive: false, cast: false });
  for (const zz of [z1 - 0.04, z2 + 0.04]) {
    for (const yy of [0.06, H - 0.05]) addBox(g, x2 - x1 + 0.3, 0.07, 0.1, M.brassDim, cx, yy, zz, { receive: false });
    for (const xx of [x1 - 0.02, cx, x2 - 0.02]) addBox(g, 0.07, H, 0.1, M.brassDim, xx, H / 2, zz, { receive: false });
  }
  // 문이 서는 앞면(x2)은 스틸 패널 유지
  addBox(g, 0.14, H, z2 - z1 + 0.22, steel, x2 + 0.07, H / 2, cz, { receive: false });
  // 카 안 바닥 · 천장 조명 (유리로 뚫려도 승강장으로 보이게)
  addBox(g, x2 - x1 - 0.08, 0.06, z2 - z1 - 0.08, M.charcoal, cx, 0.03, cz, { receive: false });
  addBox(g, x2 - x1 - 0.1, 0.1, z2 - z1 - 0.1, new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffe6b8, emissiveIntensity: 1.1, roughness: 0.5 }), cx, H - 0.12, cz, { receive: false });
  // 문틀 — 황동
  const dw = 1.52, dh = 2.16;
  addBox(g, 0.12, 0.1, dw + 0.2, M.brass, x2 + 0.14, dh + 0.05, cz, { receive: false });
  for (const s of [-1, 1]) addBox(g, 0.12, dh, 0.1, M.brass, x2 + 0.14, dh / 2, cz + s * (dw / 2 + 0.05), { receive: false });
  // ── 양문형 슬라이딩 도어 — 가운데 세로 틈(어두운 홈)이 또렷한 두 짝
  //   샤프트 외벽(스틸 판) 앞면(x2+0.14)에 문틀·문을 얹어야 판에 파묻히지 않는다.
  // 문이 열렸을 때 보이는 승강장 내부 — 발광 텍스처로 밝은 캡 안이 보이게
  // 문 틈 너머 — 예전엔 카 내부 사진(불투명 텍스처)으로 막혀 있었다. 지금은 투명 유리 + 황동 창틀.
  const recess = new THREE.Mesh(new THREE.PlaneGeometry(dw - 0.02, dh - 0.04), shaftGlass);
  recess.rotation.y = Math.PI / 2;
  recess.position.set(x2 + 0.151, dh / 2, cz);
  g.add(recess);
  for (const yy of [0.04, dh * 0.55, dh - 0.06]) addBox(g, 0.05, 0.05, dw, M.brassDim, x2 + 0.155, yy, cz, { receive: false });
  addBox(g, 0.05, dh, 0.05, M.brassDim, x2 + 0.155, dh / 2, cz, { receive: false });
  const leafW = dw / 2 - 0.05;
  const doorGlass = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.9 });
  // 자동 슬라이딩 도어 — 두 짝을 각각 그룹으로 묶어 좌우로 밀어 연다(손잡이 없는 자동문)
  W.elevatorDoorSets = W.elevatorDoorSets || [];
  for (const s of [-1, 1]) {
    const leafX = x2 + 0.195;
    const closedZ = cz + s * (0.05 + leafW / 2);
    const leafG = new THREE.Group();
    leafG.position.set(0, 0, closedZ);
    g.add(leafG);
    addBox(leafG, 0.07, dh - 0.05, leafW, steel, leafX, dh / 2, 0, { receive: false });
    // 도어 가장자리 음각 (두 짝 경계를 한 번 더 또렷하게)
    addBox(leafG, 0.012, dh - 0.05, 0.012, steelDark, leafX + 0.038, dh / 2, -s * (leafW / 2 - 0.04), { receive: false });
    addBox(leafG, 0.012, dh - 0.05, 0.012, steelDark, leafX + 0.038, dh / 2, s * (leafW / 2 - 0.04), { receive: false });
    // 세로 유리창 (어두운 틴트)
    const win = plane(0.24, 0.96, doorGlass, { ry: Math.PI / 2, receive: false });
    win.position.set(leafX + 0.037, 1.42, 0);
    leafG.add(win);
    // 하단 황동 킥플레이트
    addBox(leafG, 0.075, 0.16, leafW - 0.06, M.brassDim, leafX + 0.004, 0.24, 0, { receive: false });
    W.elevatorDoorSets.push({ floor: def.code, group: leafG, closedZ, openZ: closedZ + s * (leafW * 0.94), open: 0, side: s });
  }
  // 문 위 상인방 — 황동 판 위에 ELEVATOR 레터링 + 층수/▲▼ 표시등
  addBox(g, 0.16, 0.74, dw + 0.34, M.brass, x2 + 0.24, dh + 0.37, cz, { receive: false });
  addBox(g, 0.19, 0.03, dw + 0.36, M.brassDim, x2 + 0.25, dh + 0.75, cz, { receive: false });
  const lintel = signPlane(dw * 0.9, 0.2, 'ELEVATOR', null, { tone: 'light', glow: 0.55, px: 512, mesh: { ry: Math.PI / 2 } });
  lintel.position.set(x2 + 0.33, dh + 0.54, cz);
  g.add(lintel);
  // 층 표시등 — 어두운 유리 판에 밝은 글씨로 ▲ 층 ▼
  addBox(g, 0.012, 0.26, 1.06, new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.6, metalness: 0.25 }), x2 + 0.322, dh + 0.16, cz, { receive: false });
  const indTex = TEX.signTexAspect(`▲   ${def.id}   ▼`, null, 0.96 / 0.24, { tone: 'light', px: 512, glow: 1.0, serif: false });
  const ind = plane(0.96, 0.22, signMat(indTex, 1.0), { ry: Math.PI / 2, receive: false });
  ind.position.set(x2 + 0.332, dh + 0.16, cz);
  g.add(ind);
  // 호출 버튼 — 황동 판 + 점등 링
  addBox(g, 0.06, 0.44, 0.2, M.brass, x2 + 0.18, 1.22, cz + 1.1, { receive: false });
  const btn = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  btn.rotation.y = Math.PI / 2; btn.position.set(x2 + 0.22, 1.3, cz + 1.1);
  g.add(btn);
  // 상인방 위 캐노피 조명 (표시등·레터링을 가리지 않게 위로 올림)
  addBox(g, 0.34, 0.06, dw + 0.3, M.brass, x2 + 0.24, dh + 0.86, cz, { cast: false, receive: false });
  // 층 선택 패널 (상호작용)
  const panel = plane(0.5, 1.05, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide }), { ry: Math.PI / 2, receive: false });
  panel.position.set(x2 + 0.05, 1.25, cz + 1.25);
  panel.userData = { kind: 'floorpanel' };
  g.add(panel);
  W.interactables.push(panel);
  const ps = signPlane(0.42, 0.22, 'E', 'FLOOR SELECT', { tone: 'light', px: 256, glow: 0.8, mesh: { ry: Math.PI / 2 } });
  ps.position.set(x2 + 0.04, 2.0, cz + 1.25);
  g.add(ps);
  addBox(g, x2 - x1 + 0.1, 0.28, z2 - z1 + 0.14, M.charcoal, cx, H - 0.16, cz, { receive: false });
  // 1F/2F 기존 월드의 엘리베이터 좌표와 맞춘다
  if (!W.elevatorPad) W.elevatorPad = { x: -16.4, z: -2.5 };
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
    // ── 푸드코트 식탁 — 상판 0.74m, 다리 4개(중심 기둥 하나였을 때보다 제 높이로 서게)
    addBox(g, 1.1, 0.06, 1.1, M.walnutLight, x, 0.74, z);
    addBox(g, 1.14, 0.02, 1.14, M.brass, x, 0.765, z, { receive: false });
    for (const [dx, dz] of [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]]) {
      addBox(g, 0.07, 0.72, 0.07, M.darkMetal, x + dx, 0.36, z + dz, { receive: false });
      addBox(g, 0.11, 0.03, 0.11, M.darkMetal, x + dx, 0.015, z + dz, { receive: false });
    }
    // 쟁반 · 접시 · 음료컵 · 냅킨
    const trayX = x - 0.24, trayZ = z + 0.16;
    addBox(g, 0.46, 0.03, 0.34, M.steel, trayX, 0.785, trayZ, { receive: false });
    addBox(g, 0.34, 0.024, 0.26, new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.5 }), trayX, 0.805, trayZ, { receive: false });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.4 }));
    plate.position.set(trayX - 0.06, 0.822, trayZ); g.add(plate);
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 7), new THREE.MeshStandardMaterial({ color: 0xd8a05a, roughness: 0.85 }));
    food.scale.y = 0.6; food.position.set(trayX - 0.06, 0.845, trayZ); g.add(food);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.13, 12), new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.55 }));
    cup.position.set(x + 0.2, 0.83, z - 0.2); g.add(cup);
    addBox(g, 0.02, 0.12, 0.02, M.ivory, x + 0.2, 0.95, z - 0.2, { receive: false });
    addBox(g, 0.14, 0.06, 0.14, M.ivory, x + 0.06, 0.79, z - 0.28, { receive: false });
    // ── 의자 2개 — 좌판 0.45m + 등판 + 다리 4개
    for (const s of [-1, 1]) {
      const cx = x + s * 0.86;
      addBox(g, 0.44, 0.05, 0.42, M.walnutLight, cx, 0.45, z, { receive: false });
      addBox(g, 0.44, 0.46, 0.06, M.walnutLight, cx, 0.70, z + s * 0.2, { receive: false });
      for (const [ox, oz] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) {
        addBox(g, 0.04, 0.45, 0.04, M.darkMetal, cx + ox, 0.225, z + oz, { receive: false });
      }
    }
    W.addCollider(x - 0.56, x + 0.56, z - 0.56, z + 0.56, { floor: def.code, tag: 'table' });
  }
  // 시장 진열 (중앙 아일랜드) — 민무늬 벽돌 상자 대신 나무 바구니 + 과일·채소 + 가격 팻말
  const FRUIT_COLORS = [0xd9532e, 0xe8b23a, 0x7ba23a, 0x8a3b6a, 0xc94a4a, 0x5a8a4a];
  for (const [x, z, w] of [[-10.4, 6.4, 3.2], [-6.4, 6.4, 3.2], [0.8, 6.4, 3.2], [4.6, 6.4, 3.2]]) {
    addBox(g, w, 0.7, 1.3, M.walnut, x, 0.35, z);
    addBox(g, w + 0.06, 0.06, 1.36, M.brass, x, 0.72, z, { receive: false });
    for (let i = 0; i < 5; i++) {
      const bx = x - w / 2 + 0.4 + i * 0.56;
      // 나무 바구니 (옆판 + 테두리)
      addBox(g, 0.46, 0.18, 0.44, M.crate, bx, 0.81, z, { receive: false });
      addBox(g, 0.5, 0.03, 0.48, M.walnutLight, bx, 0.9, z, { receive: false });
      // 바구니 위 과일·채소 더미
      for (let k = 0; k < 5; k++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.055 + (k % 3) * 0.012, 9, 7),
          new THREE.MeshStandardMaterial({ color: FRUIT_COLORS[(i + k) % FRUIT_COLORS.length], roughness: 0.75 }));
        f.position.set(bx - 0.12 + (k % 3) * 0.12, 0.945 + (k > 2 ? 0.02 : 0), z - 0.08 + Math.floor(k / 3) * 0.15);
        g.add(f);
      }
      // 가격 팻말
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: 0xf7f1e4 }));
      tag.position.set(bx, 1.06, z + 0.2); g.add(tag);
    }
    W.addCollider(x - w / 2, x + w / 2, z - 0.7, z + 0.7, { floor: def.code, tag: 'display' });
  }
  // 푸드홀 사인 — 주방벽(2.7m)에 붙인 탓에 부스(2.95m) 뒤로 가려 잘렸다.
  //   부스 상단과 천장(3.55m) 사이 높이에 매달아 어느 통로에서도 온전히 보이게 한다.
  const s = signPlane(5.0, 0.42, 'B1 FOOD COURT', 'GROCERY · DELI', { tone: 'light', glow: 0.45 });
  s.position.set(-4.6, 3.16, -13.0);
  g.add(s);
  for (const sx of [-6.9, -2.3]) addBox(g, 0.04, 0.4, 0.04, M.brassDim, sx, 3.34, -13.0, { receive: false });
  // 분리수거함 — 본체 + 뚜껑 + 투입구 + 분류 라벨
  const binCols = ['#3a6a8a', '#4a8a5a', '#8a6a3a'];
  const binNames = ['GENERAL', 'PLASTIC', 'CAN'];
  for (let i = 0; i < 3; i++) {
    const bz = -10.2 + i * 0.6;
    addBox(g, 0.46, 0.78, 0.42, M.steel, 12.0, 0.39, bz, { receive: false });
    addBox(g, 0.5, 0.06, 0.46, new THREE.MeshStandardMaterial({ color: binCols[i], roughness: 0.6 }), 12.0, 0.81, bz, { receive: false });
    addBox(g, 0.24, 0.05, 0.05, M.charcoal, 12.0, 0.85, bz, { receive: false });
    const lbl = plane(0.3, 0.1, new THREE.MeshStandardMaterial({ map: TEX.signTexAspect(binNames[i], '', 3, { tone: 'light', px: 256, glow: 0.4 }) }), { ry: -Math.PI / 2, receive: false });
    lbl.position.set(11.76, 0.5, bz); g.add(lbl);
  }
  W.addCollider(11.7, 12.3, -10.5, -9.2, { floor: def.code, tag: 'trash' });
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
  // TV 월 — 서쪽 벽에 납작하게(두께 0.12m) 붙인다. 벽 필라스터(z=-9·-3·3·9)를 피해 z=6.2 로 옮겼다.
  //   (예전엔 가로·세로가 뒤바뀌어 벽에서 2.9m 튀어나와 포스터를 뚫었다)
  addBox(g, 0.12, 1.66, 2.42, M.charcoal, -12.48, 1.45, 6.2, { receive: false });
  addBox(g, 0.16, 0.06, 2.5, M.brassDim, -12.46, 2.30, 6.2, { receive: false });
  addBox(g, 0.16, 0.06, 2.5, M.brassDim, -12.46, 0.60, 6.2, { receive: false });
  const tvTex = TEX.posterTex(11);
  const tvScr = plane(2.1, 1.2, new THREE.MeshStandardMaterial({ map: tvTex, emissive: 0xffffff, emissiveMap: tvTex, emissiveIntensity: 0.35, roughness: 0.35 }), { ry: Math.PI / 2, receive: false });
  tvScr.position.set(-12.41, 1.55, 6.2); g.add(tvScr);
  W.addCollider(-12.62, -12.36, 4.7, 7.7, { floor: def.code, tag: 'display' });
  // 침실 세트
  const bed = new THREE.Group(); bed.position.set(-10.2, 0, -6.0); g.add(bed);
  addBox(bed, 2.1, 0.32, 2.6, M.walnut, 0, 0.24, 0);
  addBox(bed, 1.95, 0.24, 2.4, M.ivory, 0, 0.5, 0, { receive: false });
  addBox(bed, 2.1, 0.9, 0.14, M.walnut, 0, 0.66, -1.3);
  W.addCollider(-11.3, -9.1, -7.3, -4.7, { floor: def.code, tag: 'bed' });
  // ── 키친 쇼룸 (KITCHEN LAB 앞) — 아일랜드 조리대 2대
  //    대리석 상판 위에 인덕션 쿡탑(화구 링)·스텐 냄비·프라이팬·싱크볼·ㄱ자 수전·도마·커피머신·식기를 올린다.
  const kitchenIsland = (x, z, w) => {
    const topY = 0.94;
    addBox(g, w, 0.88, 1.0, M.ivory, x, 0.44, z);
    addBox(g, w + 0.06, 0.07, 1.06, M.marble, x, topY, z, { receive: false });
    // 서랍 손잡이 · 하부 홈
    for (let i = 0; i < 3; i++) {
      addBox(g, w / 3 - 0.08, 0.5, 0.02, M.cream, x - w / 3 + i * (w / 3) + w / 6, 0.52, z + 0.505, { receive: false });
      addBox(g, w / 6, 0.025, 0.04, M.brassDim, x - w / 3 + i * (w / 3) + w / 6, 0.68, z + 0.52, { receive: false });
    }
    addBox(g, w, 0.06, 0.06, M.darkMetal, x, 0.06, z + 0.5, { receive: false });
    // 인덕션 쿡탑 (검은 유리 + 동그란 화구 링 4구 + 터치 버튼)
    const hobW = Math.min(1.1, w * 0.42);
    const hobX = x - w / 2 + hobW / 2 + 0.18;
    addBox(g, hobW, 0.022, 0.62, new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.18, metalness: 0.45 }), hobX, topY + 0.048, z - 0.02, { receive: false });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x8a2a2a, emissive: 0x5a1414, emissiveIntensity: 0.6, roughness: 0.4 });
    for (const [dx, dz, r] of [[-0.26, -0.14, 0.11], [0.26, -0.14, 0.09], [-0.26, 0.16, 0.09], [0.26, 0.16, 0.11]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 20), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.set(hobX + dx, topY + 0.061, z - 0.02 + dz); g.add(ring);
    }
    for (let i = 0; i < 4; i++) addBox(g, 0.05, 0.006, 0.02, new THREE.MeshBasicMaterial({ color: 0xffb060 }), hobX + 0.3, topY + 0.06, z - 0.24 + i * 0.05, { receive: false });
    // 냄비 · 프라이팬
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.17, 16), M.steel);
    pot.position.set(hobX - 0.26, topY + 0.15, z + 0.14); g.add(pot);
    const potLid = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.02, 16), M.steel);
    potLid.position.set(hobX - 0.26, topY + 0.245, z + 0.14); g.add(potLid);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), M.charcoal);
    knob.position.set(hobX - 0.26, topY + 0.265, z + 0.14); g.add(knob);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 18), M.charcoal);
    pan.position.set(hobX + 0.26, topY + 0.085, z - 0.14); g.add(pan);
    addBox(g, 0.22, 0.022, 0.035, M.charcoal, hobX + 0.55, topY + 0.09, z - 0.14, { receive: false });
    // 싱크볼 + ㄱ자 수전
    const sinkX = x + w / 2 - 0.62;
    addBox(g, 0.52, 0.03, 0.4, M.steel, sinkX, topY + 0.04, z + 0.06, { receive: false });
    addBox(g, 0.44, 0.12, 0.32, new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.25, metalness: 0.85 }), sinkX, topY + 0.055, z + 0.06, { receive: false });
    const faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.06, 12), M.steel);
    faucetBase.position.set(sinkX, topY + 0.07, z - 0.16); g.add(faucetBase);
    const faucetPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 10), M.steel);
    faucetPost.position.set(sinkX, topY + 0.24, z - 0.16); g.add(faucetPost);
    addBox(g, 0.02, 0.02, 0.28, M.steel, sinkX, topY + 0.40, z - 0.05, { receive: false });
    addBox(g, 0.02, 0.09, 0.02, M.steel, sinkX, topY + 0.36, z + 0.08, { receive: false });
    // 도마 · 식기 · 커피머신
    addBox(g, 0.34, 0.028, 0.22, plainColor('#c9a06a', M), x + 0.1, topY + 0.05, z + 0.26, { receive: false });
    for (let i = 0; i < 2; i++) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.02, 16), M.ivory);
      plate.position.set(x + w / 2 - 0.55 + i * 0.02, topY + 0.06 + i * 0.022, z - 0.28); g.add(plate);
    }
    if (w > 2) {
      addBox(g, 0.34, 0.4, 0.3, M.charcoal, x + w / 2 - 0.3, topY + 0.22, z + 0.28, { receive: false });
      addBox(g, 0.3, 0.1, 0.02, new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0x8a6a2a, emissiveIntensity: 0.5, roughness: 0.4 }), x + w / 2 - 0.3, topY + 0.3, z + 0.44, { receive: false });
      addBox(g, 0.24, 0.02, 0.2, M.steel, x + w / 2 - 0.3, topY + 0.03, z + 0.18, { receive: false });
    }
    W.addCollider(x - w / 2, x + w / 2, z - 0.52, z + 0.52, { floor: def.code, tag: 'display' });
  };
  kitchenIsland(6.8, -5.6, 3.2);
  kitchenIsland(11.0, -8.4, 1.6);
  // ── 중앙 리빙 쇼룸 — 다이닝 아일랜드 + 펜던트 + 플로어 램프 + 플랜터 (휑하던 중앙 채우기)
  const rug2 = plane(5.0, 3.4, M.carpet, { rx: -Math.PI / 2 });
  rug2.position.set(0.4, 0.028, 4.2); g.add(rug2);
  addBox(g, 2.6, 0.07, 1.3, M.walnutLight, 0.4, 0.76, 4.2, { receive: true });
  addBox(g, 2.64, 0.02, 1.34, M.brass, 0.4, 0.80, 4.2, { receive: false });
  for (const [dx, dz] of [[-1.15, -0.55], [1.15, -0.55], [-1.15, 0.55], [1.15, 0.55]]) {
    addBox(g, 0.08, 0.73, 0.08, M.walnut, 0.4 + dx, 0.365, 4.2 + dz, { receive: false });
  }
  W.addCollider(-0.92, 1.72, 3.53, 4.87, { floor: def.code, tag: 'table' });
  // 의자 6개
  for (const [cx, cz, ry] of [[-0.9, 4.2, Math.PI / 2], [1.7, 4.2, -Math.PI / 2], [0.4, 2.9, 0], [0.4, 5.5, Math.PI], [-0.35, 3.3, 0.7], [1.15, 5.1, -2.4]]) {
    const ch = new THREE.Group(); ch.position.set(cx, 0, cz); ch.rotation.y = ry; g.add(ch);
    addBox(ch, 0.44, 0.06, 0.44, M.cloth, 0, 0.45, 0, { receive: false });
    addBox(ch, 0.44, 0.46, 0.06, M.cloth, 0, 0.68, -0.19, { receive: false });
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) addBox(ch, 0.04, 0.44, 0.04, M.darkMetal, ox, 0.22, oz, { receive: false });
  }
  // 테이블 소품 — 접시·컵·작은 화병
  for (const [dx, dz] of [[-0.7, -0.25], [0.0, 0.2], [0.7, -0.2]]) {
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.02, 16), M.ivory);
    pl.position.set(0.4 + dx, 0.82, 4.2 + dz); g.add(pl);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.08, 12), M.cream);
    cup.position.set(0.4 + dx + 0.04, 0.86, 4.2 + dz + 0.06); g.add(cup);
  }
  const vase3 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 12), M.vaseGlass || M.ivory);
  vase3.position.set(0.9, 0.9, 4.5); g.add(vase3);
  // 펜던트 조명 (테이블 위) — 얇은 줄 + 황동 갓 + 발광
  const pend = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 6), M.brassDim);
  pend.position.set(0.4, 2.85, 4.2); g.add(pend);
  const shade3 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.2, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdcae, emissiveIntensity: 1.0, roughness: 0.6, side: THREE.DoubleSide }));
  shade3.position.set(0.4, 2.12, 4.2); g.add(shade3);
  const pl3 = new THREE.PointLight(0xffdca8, 6.5, 5.2, 2); pl3.position.set(0.4, 2.0, 4.2); g.add(pl3);
  // 플로어 램프 2
  for (const [lx, lz] of [[-3.0, 6.6], [3.2, 1.0]]) {
    addBox(g, 0.34, 0.04, 0.34, M.brassDim, lx, 0.02, lz, { receive: false });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.5, 8), M.brass);
    pole.position.set(lx, 0.77, lz); g.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.27, 0.26, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3e6cc, emissive: 0xffd8a0, emissiveIntensity: 0.95, roughness: 0.7, side: THREE.DoubleSide }));
    shade.position.set(lx, 1.62, lz); g.add(shade);
    W.addCollider(lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2, { floor: def.code, tag: 'lamp' });
  }
  // 플랜터 2
  for (const [px, pz] of [[4.6, 7.0], [-3.6, -0.8]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.52, 16), M.stoneTop);
    pot.position.set(px, 0.26, pz); g.add(pot);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), M.leaf);
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(px + Math.cos(a) * 0.16, 0.72 + Math.sin(i * 1.9) * 0.2, pz + Math.sin(a) * 0.16);
      leaf.scale.set(1, 0.7, 0.85); g.add(leaf);
    }
    W.addCollider(px - 0.34, px + 0.34, pz - 0.34, pz + 0.34, { floor: def.code, tag: 'plant' });
  }
  // 라운지 + 안내 — 부스 앞 통로에 매단 간판(부스 측벽에 가리지 않게)
  hallSign(g, M, '3F LIVING & APPLIANCE', 'LIVING HALL', 6.6, -12.2, 3.55);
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
  // ── 북 카페 열람석 — 상판 + 4다리 + 등받이 의자(좌판·등판·4다리)
  for (const [x, z] of [[-10.6, 4.4], [-7.6, 4.4], [-4.6, 4.4]]) {
    addBox(g, 2.2, 0.07, 0.9, M.walnutLight, x, 0.74, z, { receive: true });
    for (const [dx, dz] of [[-1.0, -0.38], [1.0, -0.38], [-1.0, 0.38], [1.0, 0.38]]) {
      addBox(g, 0.07, 0.71, 0.07, M.darkMetal, x + dx, 0.355, z + dz, { receive: false });
    }
    for (const s of [-1, 1]) {
      const cxx = x + s * 0.82, czz = z + 0.86;
      addBox(g, 0.42, 0.05, 0.42, T.accent, cxx, 0.45, czz, { receive: false });
      addBox(g, 0.42, 0.40, 0.06, T.accent, cxx, 0.66, czz + 0.20, { receive: false });
      for (const [ox, oz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
        addBox(g, 0.04, 0.43, 0.04, M.darkMetal, cxx + ox, 0.215, czz + oz, { receive: false });
      }
    }
    // 상판 소품 — 책 한 권 + 작은 화분 + 트레이
    addBox(g, 0.20, 0.035, 0.14, M.brass, x - 0.55, 0.79, z + 0.05, { receive: false });
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.03, 0.13), plainColor('#8a2a34', M));
    bk.position.set(x - 0.55, 0.82, z + 0.05); g.add(bk);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 10), M.stoneTop);
    pot.position.set(x + 0.6, 0.83, z - 0.1); g.add(pot);
    const fol = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M.leaf);
    fol.position.set(x + 0.6, 0.95, z - 0.1); fol.scale.set(1, 0.8, 1); g.add(fol);
    W.addCollider(x - 1.12, x + 1.12, z - 0.48, z + 0.48, { floor: def.code, tag: 'table' });
    W.addCollider(x - 1.05, x + 1.05, z + 0.6, z + 1.1, { floor: def.code, tag: 'chair' });
  }
  // ── 책장 — 원목 몸체 + 선반 판 + 높낮이·색이 다른 책
  const bookCols = ['#8a2a34', '#2b4a6a', '#c9a45c', '#3a5a3a', '#6a4a8a', '#d8cfc0', '#a8405c', '#2a2a2e', '#5a7a8a'];
  for (const [x, w] of [[-11.6, 1.8], [0.4, 2.4], [9.6, 2.4]]) {
    const d = 0.42, z0 = -8.2;
    addBox(g, w, 2.46, 0.06, M.walnut, x, 1.23, z0 - d / 2 + 0.03);
    addBox(g, w, 0.1, d, M.walnut, x, 0.05, z0);
    addBox(g, w, 0.08, d, M.walnut, x, 2.44, z0);
    for (const sx of [-1, 1]) addBox(g, 0.06, 2.46, d, M.walnut, x + sx * (w / 2 - 0.03), 1.23, z0);
    for (let r = 0; r < 4; r++) {
      const sy = 0.46 + r * 0.58;
      addBox(g, w - 0.12, 0.05, d - 0.04, M.walnutLight, x, sy, z0 + 0.01);
      let px = x - w / 2 + 0.13, i = 0;
      while (px < x + w / 2 - 0.16) {
        const seed = (i * 37 + r * 17) % 11;
        const bw = 0.045 + (seed % 4) * 0.014;
        const bh = 0.22 + (seed % 6) * 0.022;
        const lean = seed % 7 === 0;
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.22 + (seed % 3) * 0.02),
          plainColor(bookCols[(seed + r) % bookCols.length], M));
        b.position.set(px + bw / 2, sy + 0.025 + bh / 2, z0 + 0.02);
        if (lean) b.rotation.z = 0.16;
        g.add(b);
        // 책등 제목 띠
        const band = new THREE.Mesh(new THREE.BoxGeometry(bw * 1.02, 0.018, 0.222),
          plainColor('#e8dcc0', M));
        band.position.set(px + bw / 2, sy + 0.025 + bh * 0.72, z0 + 0.02);
        band.rotation.z = lean ? 0.16 : 0;
        g.add(band);
        px += bw + 0.012 + (seed % 5 === 0 ? 0.09 : 0);
        i++;
      }
    }
    W.addCollider(x - w / 2 - 0.05, x + w / 2 + 0.05, z0 - 0.25, z0 + 0.25, { floor: def.code, tag: 'shelf' });
  }
  // ── 키즈 놀이방 — 쿠션 벽 볼풀 + 키즈 라운지
  const play = new THREE.Group(); play.position.set(6.6, 0, 5.4); g.add(play);
  const radius = 2.1;
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8b8b0, roughness: 0.9 });
  // 바닥 쿠션(바깥 링) — 열린 원통
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.52, 28, 1, true), rimMat);
  rim.position.y = 0.26; rim.material.side = THREE.DoubleSide; play.add(rim);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.02, 0.09, 8, 30), rimMat);
  rimTop.rotation.x = Math.PI / 2; rimTop.position.y = 0.52; play.add(rimTop);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.04, radius - 0.12, 0.30, 28), new THREE.MeshStandardMaterial({ color: 0xb8a8d8, roughness: 0.95 }));
  basin.position.y = 0.15; play.add(basin);
  const ballMats = ['#e8899a', '#f2c94c', '#7fc4e8', '#9ad98a', '#c9a0e8'];
  // 공은 볼풀 내벽 안쪽에만, 바닥(분지 상단 0.30m)에 1~2단으로 쌓아 둔다
  //   예전엔 반경을 넉넉히 잡고 y 를 0.34~0.49 로 띄워 둠어서, 테두리 밖 허공이나 바닥 위에 뜬 공처럼 보였다.
  const BALL_R = 0.105;
  const pitFloor = 0.30;                       // 분지(원통) 윗면
  const innerR = radius - 0.14;                // 내벽 안쪽
  for (let i = 0; i < 34; i++) {
    const layer = i % 3;                       // 0단·1단·2단
    const a = (i / 34) * Math.PI * 2 * 3.1;
    const maxR = Math.max(0.18, innerR - BALL_R - layer * BALL_R * 1.15);
    const r = maxR * Math.sqrt(((i * 37) % 101) / 101);   // 가운데가 큼직하게 퍼지도록
    const b = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 10, 8), new THREE.MeshStandardMaterial({ color: ballMats[i % 5], roughness: 0.45 }));
    b.position.set(Math.cos(a) * r, pitFloor + BALL_R + layer * BALL_R * 1.5, Math.sin(a) * r);
    play.add(b);
  }
  W.addCollider(4.35, 8.85, 3.15, 7.65, { floor: def.code, tag: 'ballpit' });
  // 키즈 라운지 — 둥근 러그 + 낮은 원목 테이블(다리) + 파스텔 쿠션
  const rug = plane(3.6, 2.6, new THREE.MeshStandardMaterial({ color: 0xefe2cf, roughness: 0.98 }), { rx: -Math.PI / 2 });
  rug.position.set(6.6, 0.03, -1.2); g.add(rug);
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 24), M.walnutLight);
  tt.position.set(6.6, 0.44, -1.2); g.add(tt);
  for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
    addBox(g, 0.07, 0.42, 0.07, M.darkMetal, 6.6 + dx, 0.21, -1.2 + dz, { receive: false });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const cx2 = 6.6 + Math.cos(a) * 1.15, cz2 = -1.2 + Math.sin(a) * 0.85;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 16), new THREE.MeshStandardMaterial({ color: ['#e8b8b0', '#b8c8e8', '#c8e0b8', '#f0dcb0'][i], roughness: 0.9 }));
    st.position.set(cx2, 0.17, cz2); g.add(st);
    const cu = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: ['#f0d0c8', '#cfd8f0', '#d8ecd0', '#f6e8c8'][i], roughness: 0.95 }));
    cu.scale.y = 0.45; cu.position.set(cx2, 0.38, cz2); g.add(cu);
  }
  W.addCollider(5.8, 7.4, -2.0, -0.4, { floor: def.code, tag: 'table' });
  // 파티션
  addBox(g, 0.12, 2.5, 8.0, M.ivory, 3.4, 1.25, 4.6);
  W.addCollider(3.25, 3.55, 0.6, 8.6, { floor: def.code, tag: 'wall' });
  // 층 사인 — 부스 앞 통로 쪽에 매단 간판(천장 조명과 겹치지 않게)
  // ── 중앙 컬처 쇼룸 — 신간 평대 2 · 피규어 유리 쇼케이스 · 키즈 블록 코너 · 플랜터 (휑한 중앙 채우기)
  const bookCols4 = ['#8a2a34', '#2b4a6a', '#c9a45c', '#3a5a3a', '#6a4a8a', '#a8405c', '#2a2a2e', '#5a7a8a'];
  const newsTable = (tx, tz, tw, td) => {
    addBox(g, tw, 0.6, td, M.walnutLight, tx, 0.32, tz, { receive: true });
    addBox(g, tw + 0.08, 0.05, td + 0.08, M.walnutLight, tx, 0.64, tz, { receive: false });
    addBox(g, tw - 0.1, 0.02, td - 0.1, M.carpet, tx, 0.665, tz, { receive: false });
    // 책을 낮게 쌓아 평대로 — 등(색 띠)이 보이게 세워 꽂는다
    const rows = 2, cols = Math.max(4, Math.round(tw / 0.34));
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < cols; i++) {
        const seed = (i * 7 + r * 5 + Math.round(tx * 10)) % 11;
        const bw = 0.045 + (seed % 3) * 0.012;
        const bh = 0.2 + (seed % 4) * 0.02;
        const bx = tx - tw / 2 + 0.24 + i * ((tw - 0.44) / (cols - 1));
        const bz = tz - td / 2 + 0.22 + r * (td - 0.42);
        const bk = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.2), plainColor(bookCols4[(seed + r) % bookCols4.length], M));
        bk.position.set(bx, 0.68 + bh / 2, bz); bk.rotation.y = (r ? 0.06 : -0.04); g.add(bk);
        addBox(g, bw * 1.04, 0.016, 0.202, M.cream, bx, 0.68 + bh * 0.74, bz, { receive: false });
      }
    }
    // 소품 — 북마크 카드 · 작은 화분
    addBox(g, 0.16, 0.02, 0.11, M.brass, tx + tw / 2 - 0.28, 0.69, tz + td / 2 - 0.2, { receive: false });
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 10), M.stoneTop);
    pot.position.set(tx - tw / 2 + 0.2, 0.73, tz + td / 2 - 0.18); g.add(pot);
    const fol = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.leaf);
    fol.position.set(tx - tw / 2 + 0.2, 0.84, tz + td / 2 - 0.18); fol.scale.set(1, 0.8, 1); g.add(fol);
    W.addCollider(tx - tw / 2 - 0.05, tx + tw / 2 + 0.05, tz - td / 2 - 0.05, tz + td / 2 + 0.05, { floor: def.code, tag: 'display' });
  };
  newsTable(-1.6, 1.4, 2.3, 1.15);
  newsTable(0.6, 5.6, 1.9, 1.0);
  // 피규어·굿즈 유리 쇼케이스
  const scz = -3.8, scx = -0.8, scw = 2.6;
  addBox(g, scw, 0.62, 0.6, M.walnut, scx, 0.31, scz);
  addBox(g, scw + 0.06, 0.05, 0.66, M.brass, scx, 0.645, scz, { receive: false });
  const caseGlass4 = new THREE.Mesh(new THREE.BoxGeometry(scw - 0.08, 0.95, 0.54), M.glassCase);
  caseGlass4.position.set(scx, 1.15, scz); g.add(caseGlass4);
  addBox(g, scw + 0.04, 0.04, 0.62, M.brassDim, scx, 1.64, scz, { receive: false });
  for (let i = 0; i < 5; i++) {
    const px = scx - scw / 2 + 0.3 + i * ((scw - 0.6) / 4);
    addBox(g, 0.24, 0.05, 0.24, M.brassDim, px, 0.72, scz, { receive: false });
    const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 8), plainColor(['#d97a3a', '#5a9ad8', '#9ad98a', '#e8a0c0', '#f2c94c'][i], M));
    fig.position.set(px, 0.86, scz); g.add(fig);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), plainColor('#f0d6be', M));
    head.position.set(px, 1.0, scz); g.add(head);
  }
  const caseLight = new THREE.PointLight(0xffe2b8, 4.5, 3.2, 2);
  caseLight.position.set(scx, 1.56, scz); g.add(caseLight);
  W.addCollider(scx - scw / 2 - 0.06, scx + scw / 2 + 0.06, scz - 0.36, scz + 0.36, { floor: def.code, tag: 'display' });
  // 키즈 블록 코너 — 컬러 러그 + 블록 테이블 + 인형
  const kx = -1.8, kz = 7.0;
  const kRug = plane(3.0, 2.2, new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.98 }), { rx: -Math.PI / 2 });
  kRug.position.set(kx, 0.026, kz); g.add(kRug);
  addBox(g, 1.2, 0.34, 0.9, M.walnutLight, kx, 0.2, kz);
  addBox(g, 1.24, 0.04, 0.94, M.brassDim, kx, 0.39, kz, { receive: false });
  for (let i = 0; i < 9; i++) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), plainColor(['#e8899a', '#f2c94c', '#7fc4e8', '#9ad98a', '#c9a0e8'][i % 5], M));
    blk.position.set(kx - 0.3 + (i % 3) * 0.22, 0.49 + Math.floor(i / 3) * 0.17, kz - 0.2 + (Math.floor(i / 3) % 2) * 0.25);
    blk.rotation.y = i * 0.3; g.add(blk);
  }
  for (const [px, pz, col] of [[kx - 1.0, kz + 0.6, '#e8c8b0'], [kx + 1.0, kz - 0.6, '#f0d8e0']]) {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), plainColor(col, M));
    body.position.set(px, 0.18, pz); body.scale.set(1, 0.92, 0.9); g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), plainColor(col, M));
    head.position.set(px, 0.4, pz + 0.02); g.add(head);
    for (const ex of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), plainColor(col, M));
      ear.position.set(px + ex * 0.075, 0.49, pz + 0.02); g.add(ear);
    }
    for (const ex of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), plainColor('#3a2f28', M));
      eye.position.set(px + ex * 0.04, 0.42, pz + 0.115); g.add(eye);
    }
  }
  W.addCollider(kx - 0.7, kx + 0.7, kz - 0.52, kz + 0.52, { floor: def.code, tag: 'display' });
  // 플랜터 2
  for (const [px, pz] of [[-2.6, -6.4], [2.2, 8.4]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.52, 16), M.stoneTop);
    pot.position.set(px, 0.26, pz); g.add(pot);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), M.leaf);
      const a = (i / 6) * Math.PI * 2;
      leaf.position.set(px + Math.cos(a) * 0.16, 0.72 + Math.sin(i * 1.9) * 0.2, pz + Math.sin(a) * 0.16);
      leaf.scale.set(1, 0.7, 0.85); g.add(leaf);
    }
    W.addCollider(px - 0.34, px + 0.34, pz - 0.34, pz + 0.34, { floor: def.code, tag: 'plant' });
  }
  hallSign(g, M, '4F CULTURE & KIDS', 'CULTURE HALL', 6.6, -12.2, 3.55);
  void M; void T;
}

// 부스 앞 통로에 매다는 층 안내 간판 — 천장에서 내려오는 황동 지지대 포함
function hallSign(g, M, main, sub, x, z, ceilY) {
  const y = 2.72, h = 0.62, w = 4.2;
  const tex = TEX.signTexAspect(main, sub, w / h, { tone: 'dark', px: 1024, glow: 0.3 });
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  panel.position.set(x, y, z);
  g.add(panel);
  addBox(g, w + 0.06, 0.05, 0.05, M.brassDim, x, y + h / 2 + 0.03, z, { receive: false });
  addBox(g, w + 0.06, 0.05, 0.05, M.brassDim, x, y - h / 2 - 0.03, z, { receive: false });
  for (const s of [-1, 1]) addBox(g, 0.035, Math.max(0.15, ceilY - y - h / 2), 0.035, M.brassDim, x + s * (w / 2 - 0.18), (ceilY + y + h / 2) / 2, z, { receive: false });
}

function plainColor(hex, M) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.82, metalness: 0.02 });
}

/* ================= 5F 영화관 · VIP ================= */
function buildCinema(scene, W, def, g, M, T) {
  // 이 홀은 빌드 후 spreadGroup(×1.35)으로 펼쳐지므로, 벽 좌표도 설계 좌표로 나눠 써야 한다
  //   (예전엔 최종 좌표를 그대로 넣어 스콘스·벽워시가 외벽 밖 허공에 떠 있었다 — 제보 11)
  const X1 = (L.floor.x1 + 0.46) / EXP, X2 = (L.floor.x2 - 0.46) / EXP;
  // 카펫 러너(로비 카펫)
  const runner = plane(5.2, 18, new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0x5e2a32, roughness: 0.95 }), { rx: -Math.PI / 2 });
  runner.position.set(-1.0, 0.03, 0.6); g.add(runner);
  const lobbyRug = plane(7.0, 4.0, new THREE.MeshStandardMaterial({ color: 0x6a5850, roughness: 0.98 }), { rx: -Math.PI / 2 });
  lobbyRug.position.set(0.6, 0.028, 1.0); g.add(lobbyRug);
  // 벽 사콘
  const sconce = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffb060, emissiveIntensity: 1.6, roughness: 0.4 });
  for (const z of [-9.0, -5.0, -1.0, 3.0, 10.5, 13.0]) {
    for (const x of [X1 + 0.06, X2 - 0.06]) addBox(g, 0.1, 0.5, 0.14, sconce, x, 2.15, z, { cast: false, receive: false });
  }
  /* ── 매표소 — 카운터를 뒤쪽 벽(z 8.3)으로 물려 앞 로비·대기 동선을 넓힌다 */
  const TKZ = 8.3;
  addBox(g, 3.2, 1.1, 0.8, M.walnut, -9.6, 0.55, TKZ);
  addBox(g, 3.3, 0.08, 0.9, M.brass, -9.6, 1.12, TKZ, { receive: false });
  addBox(g, 3.0, 0.9, 0.08, M.glass, -9.6, 1.92, TKZ + 0.46, { receive: false });
  W.addCollider(-11.3, -7.9, TKZ - 0.5, TKZ + 0.5, { floor: def.code, tag: 'counters' });
  for (const s of [-1, 1]) {
    const mx = -9.6 + s * 0.42;
    addBox(g, 0.1, 0.3, 0.28, M.darkMetal, mx, 1.27, TKZ - 0.08, { receive: false });
    const scr = plane(0.42, 0.26, new THREE.MeshStandardMaterial({ color: 0x16202c, emissive: 0x2a6a9a, emissiveIntensity: 0.55, roughness: 0.3 }), { receive: false });
    scr.position.set(mx, 1.5, TKZ - 0.12); scr.rotation.x = -0.22; g.add(scr);
  }
  addBox(g, 0.24, 0.12, 0.18, M.charcoal, -8.6, 1.2, TKZ - 0.12, { receive: false });   // 카드단말기
  addBox(g, 0.34, 0.34, 0.4, M.steel, -10.55, 1.3, TKZ - 0.1, { receive: false });      // 발권기
  const slot = plane(0.26, 0.03, new THREE.MeshBasicMaterial({ color: 0xffe0a0 }), { receive: false });
  slot.position.set(-10.55, 1.44, TKZ + 0.11); g.add(slot);
  // 상영 시간표 보드 (매표소 뒤 벽) — 벽(카운터 뒤 0.9m)에 붙인다
  const schedTex = TEX.signTexAspect('NOW SHOWING', 'SCREEN 1  10:30 · 13:10 · 16:40 · 19:50\nSCREEN 2  11:20 · 14:00 · 17:30 · 20:40', 1.9 / 0.9, { tone: 'dark', bar: true, px: 1024, glow: 0.2 });
  const sched = plane(1.9, 0.9, new THREE.MeshStandardMaterial({ map: schedTex, emissive: 0xffffff, emissiveMap: schedTex, emissiveIntensity: 0.3, roughness: 0.7 }), { receive: false });
  sched.position.set(-9.6, 1.95, TKZ - 0.62); g.add(sched);
  // TICKET 간판 — 카운터 페시아 앞으로 0.07m 띄워 z-fighting 없이
  addBox(g, 3.3, 0.6, 0.14, M.charcoal, -9.6, 2.58, TKZ - 0.34, { receive: false });
  const tsign = signPlane(3.0, 0.46, 'BOX OFFICE', 'TICKETS', { tone: 'light', plate: true, glow: 0.7 });
  tsign.position.set(-9.6, 2.58, TKZ - 0.26); g.add(tsign);

  /* ── 팝콘 · 스낵 바 — 매표소와 나란히 뒤로 물린다 */
  const PCZ = 8.5;
  addBox(g, 3.0, 1.05, 1.4, M.charcoal, -5.4, 0.52, PCZ);
  addBox(g, 3.1, 0.08, 1.5, M.brass, -5.4, 1.08, PCZ, { receive: false });
  W.addCollider(-6.9, -3.9, PCZ - 0.75, PCZ + 0.75, { floor: def.code, tag: 'counters' });
  const stripeMat = new THREE.MeshStandardMaterial({ map: TEX.posterTex(21), color: 0xc83a3a, roughness: 0.8 });
  for (let i = 0; i < 3; i++) {
    const bx = -6.3 + i * 0.9;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.34, 16), stripeMat);
    cup.position.set(bx, 1.27, PCZ - 0.1); g.add(cup);
    const pop = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf4e0b0, roughness: 0.95 }));
    pop.position.set(bx, 1.46, PCZ - 0.1); pop.scale.y = 0.55; g.add(pop);
  }
  // 유리 팝콘 머신 (뒤쪽)
  addBox(g, 1.5, 0.5, 0.6, M.steel, -5.4, 1.32, PCZ + 0.35, { receive: false });
  const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.5), new THREE.MeshPhysicalMaterial({ color: 0xd8e6ea, roughness: 0.08, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
  glassBox.position.set(-5.4, 1.84, PCZ + 0.35); g.add(glassBox);
  for (let i = 0; i < 7; i++) {
    const p2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf6e6b8, roughness: 0.95 }));
    p2.position.set(-5.95 + (i % 4) * 0.34, 1.7 + (i > 3 ? 0.1 : 0), PCZ + 0.3 + (i % 2) * 0.12); g.add(p2);
  }
  addBox(g, 1.6, 0.06, 0.6, M.brass, -5.4, 2.12, PCZ + 0.35, { receive: false });
  // 음료 컵 3개(빨대)
  for (let i = 0; i < 3; i++) {
    const cup2 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.22, 12), new THREE.MeshStandardMaterial({ color: ['#c83a3a', '#2a5a8a', '#e8dfcc'][i], roughness: 0.5 }));
    cup2.position.set(-4.35, 1.22, PCZ - 0.25 + i * 0.22); g.add(cup2);
    addBox(g, 0.012, 0.22, 0.012, M.ivory, -4.35, 1.4, PCZ - 0.25 + i * 0.22, { receive: false });
  }
  addBox(g, 3.1, 0.6, 0.14, M.charcoal, -5.4, 2.58, PCZ - 0.42, { receive: false });
  const psign = signPlane(2.8, 0.46, 'POPCORN', 'DRINKS · SNACKS', { tone: 'light', plate: true, glow: 0.7 });
  psign.position.set(-5.4, 2.58, PCZ - 0.34); g.add(psign);
  // 카운터 앞 대기선 (황동 바닥 인레이)
  for (const z of [TKZ + 1.1, PCZ + 1.1]) {
    const line = plane(6.2, 0.05, new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.5 }), { rx: -Math.PI / 2, receive: false });
    line.position.set(-7.5, 0.035, z); g.add(line);
  }
  /* ── VIP 대기줄 스탠션 — 바닥에 파묻히던 로프를 기둥 높이(1.0m)에 맞춘다 */
  const VIPZ = 4.4;
  const postXs = [-8.4, -4.0];
  for (const px of postXs) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.06, 16), M.brassDim);
    base.position.set(px, 0.03, VIPZ); g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.0, 10), M.brass);
    pole.position.set(px, 0.53, VIPZ); g.add(pole);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.brass);
    top.position.set(px, 1.06, VIPZ); g.add(top);
    W.addCollider(px - 0.2, px + 0.2, VIPZ - 0.2, VIPZ + 0.2, { floor: def.code, tag: 'stanchion' });
  }
  // 로프 — 기둥 꼭대기(1.06m)에 걸고 아래로 U자 처짐. Torus 반원은 기본이 위로 볼록이라
  //   rotation.z = π 로 뒤집지 않으면 로프가 기둥 위 허공으로 솟는 아치가 된다(5F VIP 라운지 제보).
  const span = Math.abs(postXs[1] - postXs[0]);
  const rope = new THREE.Mesh(new THREE.TorusGeometry(span / 2, 0.028, 6, 28, Math.PI), M.cloth);
  rope.position.set((postXs[0] + postXs[1]) / 2, 1.06, VIPZ);
  rope.rotation.z = Math.PI;                     // 반원을 아래로 뒤집어 매다는 방향으로
  rope.scale.set(1, 0.2, 1);                     // 처짐 깊이 = 반지름 × 0.2 (약 0.44m)
  g.add(rope);

  /* ── SCREEN 1·2관 입구 — 원목 프레임 + 어두운 유리 양문 + 손잡이 + 상단 사인 + 스콘스 */
  const doorZ = -10.5;   // 확장 배율(1.35) 적용 후 -14.2 — 상영관 입구
  const doorGlass = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.86, emissive: 0x0a1a2a, emissiveIntensity: 0.25 });
  for (const [i, sx] of [[0, -6.0], [1, 1.2]]) {
    // 벽 패널(원목) + 포털 프레임
    addBox(g, 3.6, 3.0, 0.16, M.walnut, sx, 1.5, doorZ + 0.1, { receive: false });
    addBox(g, 3.7, 0.1, 0.24, M.brassDim, sx, 2.52, doorZ + 0.16, { receive: false });
    for (const s of [-1, 1]) addBox(g, 0.12, 2.5, 0.24, M.brassDim, sx + s * 1.72, 1.25, doorZ + 0.16, { receive: false });
    // 양문 (어두운 유리 + 황동 테두리 + 손잡이)
    for (const s of [-1, 1]) {
      const dx = sx + s * 0.53;
      const leaf = plane(1.0, 2.1, doorGlass, { receive: false });
      leaf.position.set(dx, 1.05, doorZ + 0.21); g.add(leaf);
      addBox(g, 1.06, 0.06, 0.07, M.brassDim, dx, 2.1, doorZ + 0.21, { receive: false });
      addBox(g, 1.06, 0.06, 0.07, M.brassDim, dx, 0.03, doorZ + 0.21, { receive: false });
      addBox(g, 0.06, 2.1, 0.07, M.brassDim, dx + s * 0.53, 1.05, doorZ + 0.21, { receive: false });
      addBox(g, 0.03, 0.72, 0.05, M.brass, dx - s * 0.12, 1.05, doorZ + 0.26, { receive: false });
      // 유리 안쪽 상영관 번호
      const tag = signPlane(0.42, 0.2, `${i + 1}`, null, { tone: 'light', glow: 0.4, serif: false, px: 256 });
      tag.position.set(dx, 1.62, doorZ + 0.22); g.add(tag);
    }
    // 상단 사인 — 헤더 패널보다 앞으로 0.08m 띄워 잘리지 않게
    addBox(g, 3.6, 0.78, 0.16, M.charcoal, sx, 2.86, doorZ + 0.12, { receive: false });
    addBox(g, 3.7, 0.05, 0.2, M.brassDim, sx, 3.26, doorZ + 0.12, { receive: false });
    const num = signPlane(2.9, 0.5, `SCREEN ${i + 1}`, `AUDI ${i + 1} · 30 SEATS`, { tone: 'light', glow: 0.6 });
    num.position.set(sx, 2.86, doorZ + 0.205); g.add(num);
    // 상영 중 표시등 + 양옆 스콘스
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff5040, emissive: 0xff3020, emissiveIntensity: 1.2, roughness: 0.4 }));
    lamp.position.set(sx + 1.52, 3.02, doorZ + 0.22); g.add(lamp);
    for (const s of [-1, 1]) addBox(g, 0.1, 0.46, 0.12, sconce, sx + s * 2.02, 2.05, doorZ + 0.18, { cast: false, receive: false });
    // 문 양옆 벽만 막고 가운데(문)는 통행 가능 — 상영관에 실제로 들어갈 수 있게
    W.addCollider(sx - 1.8, sx - 0.95, doorZ - 0.1, doorZ + 0.28, { floor: def.code, tag: 'wall' });
    W.addCollider(sx + 0.95, sx + 1.8, doorZ - 0.1, doorZ + 0.28, { floor: def.code, tag: 'wall' });
  }
  // ── 북벽(상영관 앞벽) — 예전엔 문 패널만 있고 벽이 없어, 포스터가 허공에 떠 있었다(제보 11)
  //    홀 폭 전체에 벽을 세우고 상영관 문 자리만 뚫는다. 포스터는 이 벽면에 밀착시킨다.
  //    벽은 문 패널( doorZ+0.1 ) 뒤·상영관 앞벽( doorZ ) 앞에 끼워 넣어 z-fighting 을 피한다.
  const wallH = 3.2;
  const doorGap = 1.46;      // 문 개구부 반폭(설계 좌표)
  const doorCx = [-6.0, 1.2];
  const WALLZ = doorZ - 0.25;
  const wallSpans = [];
  {
    let left = X1 + 0.05;
    for (const dx of doorCx) {
      wallSpans.push([left, dx - doorGap]);
      left = dx + doorGap;
    }
    wallSpans.push([left, X2 - 0.05]);
  }
  for (const [a, b] of wallSpans) {
    if (b - a < 0.05) continue;
    addBox(g, b - a, wallH, 0.2, M.wallWarm, (a + b) / 2, wallH / 2, WALLZ, { receive: true });
    // 상단 몰딩
    addBox(g, b - a, 0.06, 0.26, M.brassDim, (a + b) / 2, wallH - 0.03, WALLZ, { receive: false });
    // 하단 걸레받이
    addBox(g, b - a, 0.12, 0.24, M.walnut, (a + b) / 2, 0.06, WALLZ, { receive: false });
  }
  // ── 북벽 영화 포스터 액자 (문과 겹치지 않는 자리에 벽면 밀착 — 허공에 뜨지 않게)
  const posterX = [-11.4, -9.4, -3.0, 3.4, 5.6, 7.6, 9.4];
  posterX.forEach((px, i) => {
    addBox(g, 1.05, 1.55, 0.06, M.gold, px, 1.95, WALLZ + 0.14, { receive: false });
    const p = plane(0.92, 1.42, new THREE.MeshStandardMaterial({ map: TEX.moviePosterTex(i), roughness: 0.85 }), { receive: false });
    p.position.set(px, 1.95, WALLZ + 0.18); g.add(p);
  });
  /* ── 로비 라운지 (중앙) — 소파 + 테이블 */
  for (const [x, z, ry] of [[-1.4, 2.2, Math.PI], [2.6, 2.2, Math.PI], [0.6, -0.8, 0]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
    addBox(c, 1.3, 0.4, 0.8, M.cloth, 0, 0.28, 0);
    addBox(c, 1.3, 0.55, 0.18, M.cloth, 0, 0.58, -0.31);
    for (const s of [-1, 1]) addBox(c, 0.16, 0.5, 0.8, M.cloth, s * 0.58, 0.48, 0);
    W.addCollider(x - 0.7, x + 0.7, z - 0.45, z + 0.45, { floor: def.code, tag: 'sofa' });
  }
  addBox(g, 1.2, 0.07, 0.7, M.marbleDark, 0.6, 0.42, 0.7);
  for (const [dx, dz] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) addBox(g, 0.06, 0.4, 0.06, M.brass, 0.6 + dx, 0.2, 0.7 + dz, { receive: false });
  W.addCollider(0.0, 1.2, 0.3, 1.1, { floor: def.code, tag: 'table' });
  /* ── VIP 라운지 */
  const rug = plane(6.4, 4.0, new THREE.MeshStandardMaterial({ color: 0x2e3a34, roughness: 0.98 }), { rx: -Math.PI / 2 });
  rug.position.set(-6.2, 0.04, 0.2); g.add(rug);
  for (const [x, z, ry] of [[-8.2, -0.6, 0], [-4.2, -0.6, 0], [-6.2, 1.4, Math.PI]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
    addBox(c, 1.3, 0.42, 0.8, M.cloth, 0, 0.3, 0);
    addBox(c, 1.3, 0.55, 0.18, M.cloth, 0, 0.6, -0.31);
    for (const s of [-1, 1]) addBox(c, 0.16, 0.52, 0.8, M.cloth, s * 0.58, 0.5, 0);
    W.addCollider(x - 0.7, x + 0.7, z - 0.45, z + 0.45, { floor: def.code, tag: 'sofa' });
  }
  addBox(g, 1.2, 0.06, 0.7, M.marbleDark, -6.2, 0.42, 0.2);
  for (const [dx, dz] of [[-0.5, -0.28], [0.5, -0.28], [-0.5, 0.28], [0.5, 0.28]]) addBox(g, 0.06, 0.4, 0.06, M.brass, -6.2 + dx, 0.2, 0.2 + dz, { receive: false });
  // VIP 사인 — 천장에서 매단다
  hallSign(g, M, 'VIP LOUNGE', '5F · INVITATION ONLY', -6.2, 2.9, 3.55);
  // ── 상영관 2관 — 좌석 60석(관당 30석, 인스턴싱)
  buildAuditoriums((W.floorGroups && W.floorGroups[def.id]) || scene, W, M);
  void T;
}

/* ================= B2 지하 주차장 ================= */
function buildGarage(scene, W, def, g, M, T) {
  const bays = [];
  // 남측 두 줄 + 북측 두 줄 + 뒤편 두 줄 — 확장된 홀 폭을 꽉 채운다
  for (const [z0, dir] of [[3.0, 1], [10.4, -1], [-8.6, 1], [-2.2, -1], [16.4, -1], [-14.8, 1]]) {
    for (let i = 0; i < 11; i++) bays.push({ x: -14.5 + i * 2.9, z: z0, dir });
  }
  // 주차선 · 휠 스토퍼
  for (const b of bays) {
    const front = b.z + (b.dir > 0 ? 2.3 : -2.3);
    addBox(g, 2.5, 0.012, 0.1, M.ivory, b.x, 0.02, front, { receive: false, cast: false });
    addBox(g, 0.1, 0.012, 4.4, M.ivory, b.x - 1.25, 0.02, b.z, { receive: false, cast: false });
    addBox(g, 0.1, 0.012, 4.4, M.ivory, b.x + 1.25, 0.02, b.z, { receive: false, cast: false });
    addBox(g, 1.3, 0.09, 0.22, M.steel, b.x, 0.05, b.z + (b.dir > 0 ? 1.9 : -1.9), { receive: false, cast: false });
  }
  // 기둥
  for (const [x, z] of [[-15.0, -6.0], [-7.5, -6.0], [0, -6.0], [7.5, -6.0], [15.0, -6.0], [-15.0, 6.8], [-7.5, 6.8], [0, 6.8], [7.5, 6.8], [15.0, 6.8]]) {
    addBox(g, 0.72, 3.4, 0.72, new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.9 }), x, 1.7, z);
    addBox(g, 0.85, 0.18, 0.85, T.accent, x, 0.1, z, { receive: false });
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: def.code, tag: 'pillar' });
  }
  // 주차된 차량 — 양쪽 구역에 고르게
  const colors = [0x2c3a4a, 0x8a2a2a, 0xe8e8e4, 0x3a3a40, 0x5a6a7a, 0xc9b18c, 0x3c4a58];
  const carIdx = [1, 6, 9, 14, 18, 21, 26, 30, 36, 41, 47, 52, 58, 61];
  for (let i = 0; i < carIdx.length; i++) {
    const b = bays[carIdx[i]];
    const car = new THREE.Group(); car.position.set(b.x, 0, b.z); g.add(car);
    addBox(car, 1.7, 0.62, 3.9, new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.35, metalness: 0.4 }), 0, 0.62, 0);
    addBox(car, 1.55, 0.5, 2.0, new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.15, metalness: 0.3 }), 0, 1.14, -0.2, { receive: false });
    for (const [wx, wz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14), M.black);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.3, wz); car.add(wheel);
    }
    if (b.dir < 0) car.rotation.y = Math.PI;
    W.addCollider(b.x - 0.9, b.x + 0.9, b.z - 2.0, b.z + 2.0, { floor: def.code, tag: 'parked-car', active: false });
  }
  // 기둥 번호 표지 (B2-A1 …)
  const colSigns = [[-15.0, -6.0, 'A1'], [-7.5, -6.0, 'A2'], [0, -6.0, 'A3'], [7.5, -6.0, 'A4'], [15.0, -6.0, 'A5'], [-15.0, 6.8, 'B1'], [-7.5, 6.8, 'B2'], [0, 6.8, 'B3'], [7.5, 6.8, 'B4'], [15.0, 6.8, 'B5']];
  for (const [x, z, lab] of colSigns) {
    const tg = signPlane(0.5, 0.22, `B2-${lab}`, null, { tone: 'light', plate: true, glow: 0.4, serif: false, px: 256 });
    tg.position.set(x, 2.3, z + 0.38); g.add(tg);
    const tg2 = signPlane(0.5, 0.22, `B2-${lab}`, null, { tone: 'light', plate: true, glow: 0.4, serif: false, px: 256 });
    tg2.position.set(x + 0.38, 2.3, z); tg2.rotation.y = Math.PI / 2; g.add(tg2);
  }
  // 진입로 화살표 · 사인
  const ps = signPlane(4.4, 0.8, 'P B2', 'UNDERGROUND PARKING · 66 BAYS', { tone: 'dark', glow: 0.3 });
  ps.position.set(0, 2.7, -13.9);
  g.add(ps);
  for (let i = 0; i < 5; i++) {
    addBox(g, 1.6, 0.012, 0.28, T.accent, -6 + i * 3, 0.03, -0.2, { receive: false, cast: false });
  }
  void M;
}

/* ================= 5F 상영관 (관당 30석) ================= */
function buildAuditoriums(host, W, M) {
  const rooms = [
    { cx: -8.1, w: 5.8, label: 'AUDI 1' },
    { cx: 1.7, w: 5.8, label: 'AUDI 2' },
  ];
  const zFront = -14.15, zBack = -19.75;
  const seatGeo = new THREE.BoxGeometry(0.52, 0.12, 0.5);
  const backGeo = new THREE.BoxGeometry(0.52, 0.62, 0.12);
  const legGeo = new THREE.BoxGeometry(0.09, 0.36, 0.09);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a2230, roughness: 0.85 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.55, metalness: 0.5 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.9, emissive: 0x59606c, emissiveIntensity: 0.35 });
  for (const rm of rooms) {
    const x1 = rm.cx - rm.w / 2, x2 = rm.cx + rm.w / 2;
    // 상영관 벽 — 입구 쪽만 열어 두고 나머지는 막는다
    addBox(host, rm.w, 3.2, 0.18, M.wallWarm, rm.cx, 1.6, zBack - 0.09, { receive: true });
    for (const [wx, side] of [[x1, -1], [x2, 1]]) {
      addBox(host, 0.18, 3.2, zFront - zBack, M.wallWarm, wx, 1.6, (zFront + zBack) / 2, { receive: true });
      W.addCollider(wx - 0.12, wx + 0.12, zBack, zFront, { floor: 5, tag: 'auditorium-wall' });
    }
    // 앞벽 — 문 양옆만 (문은 열어 둔다)
    addBox(host, 1.1, 3.2, 0.16, M.wallWarm, x1 + 0.55, 1.6, zFront, { receive: true });
    addBox(host, 1.1, 3.2, 0.16, M.wallWarm, x2 - 0.55, 1.6, zFront, { receive: true });
    addBox(host, rm.w, 0.6, 0.16, M.wallWarm, rm.cx, 2.9, zFront, { receive: true });
    // 천장 — 어두운 상영관 톤
    const ac = plane(rm.w, zFront - zBack, new THREE.MeshStandardMaterial({ color: 0x241f22, roughness: 0.95 }), { rx: Math.PI / 2, receive: false });
    ac.position.set(rm.cx, 3.15, (zFront + zBack) / 2);
    host.add(ac);
    // 스크린
    const scr = plane(rm.w - 0.9, 2.05, screenMat, { receive: false });
    scr.position.set(rm.cx, 1.9, zBack + 0.02);
    host.add(scr);
    addBox(host, rm.w - 0.7, 0.16, 0.16, M.charcoal, rm.cx, 0.88, zBack + 0.06, { receive: false });
    // 경사 바닥 — 뒤로 갈수록 올라간다
    const rake = plane(rm.w, zFront - zBack, new THREE.MeshStandardMaterial({ color: 0x3a3034, roughness: 0.95 }), { rx: -Math.PI / 2 + 0.06 });
    rake.position.set(rm.cx, 0.28, (zFront + zBack) / 2);
    host.add(rake);
    // 좌석 30석 — 5열 × 6석 (InstancedMesh 3개로 draw call 억제)
    const rows = 5, cols = 6;
    const seatCount = rows * cols;
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, seatCount);
    const backs = new THREE.InstancedMesh(backGeo, seatMat, seatCount);
    const legs = new THREE.InstancedMesh(legGeo, frameMat, seatCount * 2);
    seats.castShadow = backs.castShadow = false;
    seats.receiveShadow = backs.receiveShadow = false;
    const mtx = new THREE.Matrix4();
    let li = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const k = r * cols + c;
        const sx = rm.cx - (rm.w - 1.5) / 2 + (c * (rm.w - 1.5)) / (cols - 1);
        const sz = zFront - 0.9 - r * 0.86;
        const sy = 0.34 + r * 0.075;
        mtx.makeTranslation(sx, sy, sz);
        seats.setMatrixAt(k, mtx);
        mtx.makeTranslation(sx, sy + 0.3, sz - 0.22);
        backs.setMatrixAt(k, mtx);
        for (const dx of [-0.2, 0.2]) {
          mtx.makeTranslation(sx + dx, sy - 0.24, sz);
          legs.setMatrixAt(li++, mtx);
        }
      }
    }
    seats.instanceMatrix.needsUpdate = true;
    backs.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    host.add(seats, backs, legs);
    // 좌석 콜라이더 — 무대 쪽 통로만 남긴다
    W.addCollider(x1 + 0.4, x2 - 0.4, zBack + 0.4, zFront - 0.7, { floor: 5, tag: 'auditorium-seats' });
    // 입구 안내
    const sgn = signPlane(2.2, 0.36, rm.label, '30 SEATS · SCREEN', { tone: 'light', glow: 0.5 });
    sgn.position.set(rm.cx, 3.34, zBack + 0.12);
    host.add(sgn);
  }
}

/* ================= 화장실 · 수유실 · 미화실 ================= */
export function buildRestroomUnit(scene, W, opts) {
  const { floor, x1, x2, z1, z2, id, label } = opts;
  const y = floorY(floor);
  const g = new THREE.Group();
  g.name = 'restroom-' + id;
  // 층 그룹에 넣어 층 전환 시 함께 꺼진다
  const floorId = (Object.keys(FLOOR_BY_ID).find((k) => FLOOR_BY_ID[k].code === floor)) || '1F';
  const host = (W.floorGroups && W.floorGroups[floorId]) ? W.floorGroups[floorId] : scene;
  host.add(g);
  // 2F는 1F/2F 월드에서 층그룹 Y가 0이라, 유닛을 월드 층고만큼 올린다(예전엔 2F 화장실이 1F에 묻혀 있었다)
  g.position.y = y - (host.position.y || 0);

  const M = W.M;
  const w = x2 - x1, d = z2 - z1;
  const zm = z1 + d * 0.5;
  const tile = new THREE.MeshStandardMaterial({ color: 0xd2d8da, roughness: 0.42, metalness: 0.04 });
  const tileDark = new THREE.MeshStandardMaterial({ color: 0x9aa1a3, roughness: 0.6, emissive: 0x24282a, emissiveIntensity: 0.6 });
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
  // 복도 안내 — 밝은 회색 벽에 흰 글씨라 안 보이던 문제.
  //   어두운 대리석 판을 뒤에 대고 금색 글씨를 올려 어느 조명에서도 읽히게 한다.
  addBox(g, 0.07, 0.62, 2.14, new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.7 }), x1 - 0.10, 2.36, (doorZm + doorZw) / 2, { receive: false });
  addBox(g, 0.09, 0.04, 2.2, M.brassDim, x1 - 0.11, 2.69, (doorZm + doorZw) / 2, { receive: false });
  addBox(g, 0.09, 0.04, 2.2, M.brassDim, x1 - 0.11, 2.03, (doorZm + doorZw) / 2, { receive: false });
  const bigTex = TEX.signTexAspect(`RESTROOM · ${label}`, 'MEN · WOMEN · NURSING · JANITOR', 2.0 / 0.46, { tone: 'light', px: 1024, glow: 0.9 });
  const bigMat = signMat(bigTex, 0.9);
  const big = plane(2.0, 0.46, bigMat, { ry: -Math.PI / 2, receive: false });
  big.position.set(x1 - 0.135, 2.36, (doorZm + doorZw) / 2);
  g.add(big);
  // 바닥 안내 매트
  const mat2 = plane(0.9, 2.2, new THREE.MeshStandardMaterial({ color: 0x2a3238, roughness: 0.95 }), { rx: -Math.PI / 2 });
  mat2.position.set(x1 - 0.6, 0.028, (doorZm + doorZw) / 2);
  g.add(mat2);
  // 남쪽 외벽 안내판 — 홀에서 봐도 화장실임을 알 수 있게 (영문만)
  const sideTex = TEX.signTexAspect(`RESTROOM · ${label}`, 'MEN · WOMEN', 2.0 / 0.46, { tone: 'light', px: 1024, glow: 0.7 });
  const sideSign = plane(1.6, 0.37, signMat(sideTex, 0.7), { receive: false });
  sideSign.position.set((x1 + x2) / 2, 2.30, z2 + 0.175);
  g.add(sideSign);
  addBox(g, 1.7, 0.5, 0.05, new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.7 }), (x1 + x2) / 2, 2.30, z2 + 0.14, { receive: false });
  addBox(g, 1.76, 0.03, 0.06, M.brassDim, (x1 + x2) / 2, 2.56, z2 + 0.14, { receive: false });
  addBox(g, 1.76, 0.03, 0.06, M.brassDim, (x1 + x2) / 2, 2.04, z2 + 0.14, { receive: false });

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
  const jsign = signPlane(1.0, 0.3, 'JANITOR', 'CLEANING SUPPLIES', { tone: 'light', px: 512, glow: 0.5 });
  jsign.position.set((jx1 + jx2) / 2, 1.85, jz1 - 0.055);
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
  const nsign = signPlane(1.1, 0.34, 'NURSING ROOM', 'BABY CARE', { tone: 'light', px: 512, glow: 0.5 });
  nsign.position.set((nx1 + nx2) / 2, 1.86, nz1 - 0.055);
  g.add(nsign);
  const nurseCol = W.addCollider(nx1, nx2, nz1, nz2, { floor, tag: 'nursing', active: false });
  nurse.visible = false;

  // 조명
  // 조명 — 탑뷰에서 바닥이 타버리지 않게 강도를 낮춘다
  const rl = new THREE.PointLight(0xe8f6ff, 18, 11, 2);
  rl.position.set((x1 + x2) / 2, 2.6, (z1 + z2) / 2);
  g.add(rl);
  const rl2 = new THREE.PointLight(0xffffff, 12, 9, 2);
  rl2.position.set((x1 + x2) / 2, 2.4, z1 + 1.2);
  g.add(rl2);
  const rl3 = new THREE.PointLight(0xffffff, 12, 9, 2);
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
