// 백화점 건물(1F·2F·에스컬레이터·주차장·외부 도심)을 절차적으로 짓는다.
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, STAIRS, EXP, ex, ez, spreadGroup, spreadRect, surfaceY, rampY, FACE_YAW, localToWorld, boothModule, shelfSpanLocal, floorY, floorOf, FLOORS, stripSpans, CEIL_HOLES, PRAMP, pRampY, B1_STAIRS, B1_HOLE, B1_HOLES, B1_ESC_OPENING, b1RampY, ELEV_CAB, ELEV_OPEN, elevOpenSpans, REST_BLOCKS, EAST_WALL_FACE, FLOOR_BY_ID, F1_STAGE_BARRIERS, F1_STAGE_FURNITURE } from './layout.js';
import { BOOTHS, BY_ID, BRAND_BY_ID, DECOR, CCTV_SPOTS, POPUP_SPOT, buildItemMesh, productEffSize } from './products.js';
import { mountGLB, onGLB } from './glb.js';
import { buildFloors, applyRestroomState, rectMinusHole, mergeStaticGroup } from './floors.js';
import { buildExpansionWalls } from './expansion_walls.js';
import { buildWarehouseWorld } from './warehouse_world.js';
import { buildCarModel } from './carmodel.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { GONDOLA, GONDOLA_PRODUCTS, nextColFor, stockAt, sellFront, freeForPid, totalFree, gondolaColFromPoint, exportStacks } from './stocking_rules.js';

const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function addBox(parent, w, h, d, matl, x, y, z, opts = {}) {
  const m = new THREE.Mesh(boxGeo(w, h, d), matl);
  m.position.set(x, y, z);
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  parent.add(m);
  return m;
}
function plane(w, h, matl, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), matl);
  m.rotation.x = opts.rx ?? 0;
  m.rotation.y = opts.ry ?? 0;
  m.rotation.z = opts.rz ?? 0;
  m.castShadow = false;
  m.receiveShadow = opts.receive ?? true;
  return m;
}
function signMat(tex, intensity = 0.5) {
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: intensity,
    roughness: 0.55, metalness: 0.08,
    transparent: true, depthWrite: false, alphaTest: 0.01,
    side: THREE.DoubleSide,
  });
}
// 간판 — 투명 배경 스카시 레터링. 3D 평면(w×h) 비율에 캔버스를 맞춰 글자 찌그러짐을 없앤다.
//   o.tone 'light'(어두운 배경 위 밝은 글자) / 'dark'(밝은 벽 위 진한 글자), o.glow 발광 강도
/* 양면 간판 — 앞/뒤 각각 정방향 텍스처를 가진 독립 평면 2장 (뒤에서 봐도 글자가 좌우 반전되지 않는다) */
function signBoth(w, h, main, sub, o = {}) {
  const g = new THREE.Group();
  const f = signPlane(w, h, main, sub, o);
  f.material.side = THREE.FrontSide; f.position.z = 0.012; g.add(f);
  const b = signPlane(w, h, main, sub, o);
  b.material.side = THREE.FrontSide; b.rotation.y = Math.PI; b.position.z = -0.012; g.add(b);
  return g;
}
function signPlane(w, h, main, sub, o = {}) {
  const { glow = 0.5, px, mesh = {}, ...tex } = o;
  // d22: 전 층 간판 공통 해상도 규칙 — 최소 512px · 200px/m · 최대 1536px (textures.js SIGN)
  const res = TEX.signRes(w, h, px);
  const t = TEX.signTexAspect(main, sub, w / h, { px: res, ...tex });
  const m = plane(w, h, signMat(t, glow), { receive: false, ...mesh });
  m.userData.sign = { main, sub: sub || '', tone: tex.tone || 'light', w, h, aspect: +(w / h).toFixed(3), tex: [t.image.width, t.image.height] };
  return m;
}
// 2F 사인 띠 — 2F 슬래브 앞면에 다는 마감 띠. 천장 조명·격자 바를 이 구간에서는 끊어 글씨를 가리지 않게 한다.
const FASCIA = { x1: -12.6, x2: -6.0, z1: 1.79, z2: 2.03, y: 3.56 };
// 큰 사각형에서 구멍 사각형들을 빼고 남은 조각들을 돌려준다 (천장·슬래브 개구부용)
function rectsMinus(base, holes) {
  let rects = [base];
  for (const h of holes) {
    const out = [];
    for (const r of rects) {
      if (h.x2 <= r.x1 || h.x1 >= r.x2 || h.z2 <= r.z1 || h.z1 >= r.z2) { out.push(r); continue; }
      if (h.x1 > r.x1) out.push({ x1: r.x1, x2: h.x1, z1: r.z1, z2: r.z2 });
      if (h.x2 < r.x2) out.push({ x1: h.x2, x2: r.x2, z1: r.z1, z2: r.z2 });
      const cx1 = Math.max(r.x1, h.x1), cx2 = Math.min(r.x2, h.x2);
      if (h.z1 > r.z1) out.push({ x1: cx1, x2: cx2, z1: r.z1, z2: h.z1 });
      if (h.z2 < r.z2) out.push({ x1: cx1, x2: cx2, z1: h.z2, z2: r.z2 });
    }
    rects = out;
  }
  return rects.filter((r) => r.x2 - r.x1 > 0.1 && r.z2 - r.z1 > 0.1);
}

const blobTex = TEX.blobShadowTex();
// z 방향 벽(고정 x · 두께 thick)을 y·z 직사각 개구부(holes: [{z1,z2,y1,y2}])를 빼고 조각으로 세운다
function wallSegZ(parent, { x, thick, z1, z2, y1, y2, mat, holes = [], opts = {} }) {
  const cuts = new Set([z1, z2]);
  for (const h of holes) {
    if (h.z2 > z1 + 0.01 && h.z1 < z2 - 0.01) { cuts.add(Math.max(z1, h.z1)); cuts.add(Math.min(z2, h.z2)); }
  }
  const zs = [...cuts].sort((a, b) => a - b);
  for (let i = 0; i < zs.length - 1; i++) {
    const za = zs[i], zb = zs[i + 1];
    if (zb - za < 0.03) continue;
    const zc = (za + zb) / 2;
    const blocks = holes
      .filter((h) => h.z1 < zb - 0.02 && h.z2 > za + 0.02)
      .map((h) => [Math.max(y1, h.y1), Math.min(y2, h.y2)])
      .filter(([a, b]) => b > a + 0.02)
      .sort((a, b) => a[0] - b[0]);
    let cur = y1;
    for (const [ha, hb] of blocks) {
      if (ha > cur + 0.03) addBox(parent, thick, ha - cur, zb - za, mat, x, (cur + ha) / 2, zc, opts);
      cur = Math.max(cur, hb);
    }
    if (y2 > cur + 0.03) addBox(parent, thick, y2 - cur, zb - za, mat, x, (cur + y2) / 2, zc, opts);
  }
}
function contactShadow(scene, w, d, x, z, opacity = 0.4) {
  const mat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.01, z);
  m.renderOrder = 1;
  scene.add(m);
  return m;
}

export function buildStore(scene, renderer) {
  const W = {
    scene, renderer,
    shelves: [], interactables: [], colliders: [], anims: [], booths: [], partitions: [],
    registers: [], cctvs: [], decorSlots: [], tables: [], staffRoom: {},
    lights: {}, time: 0, storeName: 'MAISON LUMIÈRE',
  };
  W.M = makeMaterials();
  const M = W.M;
  W.buildProp = makePropFactory(scene, W, M);

  W.addCollider = (x1, x2, z1, z2, opts = {}) => {
    const c = { x1: Math.min(x1, x2), x2: Math.max(x1, x2), z1: Math.min(z1, z2), z2: Math.max(z1, z2), floor: opts.floor ?? null, tag: opts.tag || 'wall', active: opts.active !== false, kind: opts.kind || 'static' };
    W.colliders.push(c);
    return c;
  };
  W.addAnim = (dur, fn, done) => {
    const a = { t: 0, dur, fn, done };
    W.anims.push(a);
    return a;
  };

  // 손으로 찍어 둔 1F·2F 소품/가구는 '설계 좌표'다 — 확장 배율만큼 바깥으로 펼쳐 놓는다.
  //   (구조물은 L 값으로 이미 확장 좌표. 부스는 products.js 에서 확장 좌표로 직접 지정)
  const content = (fn) => {
    const g = new THREE.Group();
    scene.add(g);
    const orig = W.addCollider;
    W.addCollider = (x1, x2, z1, z2, o = {}) => orig(...spreadRect(x1, x2, z1, z2), o);
    try { fn(g); } finally { W.addCollider = orig; }
    spreadGroup(g);
    return g;
  };
  buildEnvironment(scene, W);
  buildShell(scene, W, M);
  buildLighting(scene, W, M);
  // 2F 내부 마감(슬래브·난간·천장) 호스트 — 2F 잠금 시 통째로 숨긴다(setFloorView → W.floorRenderable)
  W.floor2Decor = new THREE.Group();
  W.floor2Decor.name = 'floor-2F-decor';
  scene.add(W.floor2Decor);
  buildShaft(scene, W, M);
  buildStairs(scene, W, M);
  buildB1Escalator(scene, W, M);
  buildEscalatorLux(scene, W, M);
  buildPartitions(scene, W, M);
  buildBooths(scene, W, M);
  buildBoothCounters(scene, W, M);
  buildFoodCourt(scene, W, M);
  content((g) => buildFloor2(g, W, M));
  buildFloorGuides(scene, W, M);
  W.staffRoom = staffRestSpot();
  buildDecorSlots(scene, W, M);
  buildPopup(scene, W, M);
  buildCCTVSpots(scene, W, M);
  buildEntrance(scene, W, M);
  content((g) => buildLuxuryFillers(g, W, M));
  buildParking(scene, W, M);
  buildExterior(scene, W, M);
  buildTower(scene, W, M);

  /* ================= Phase C — 타임세일 간판 =================
     · 세일 중: 입구·홀에 매다는 TIME SALE 배너 표시 + 기존 간판 emissiveIntensity 강조(광원 추가 없음)
     · 종료 시: 배너 숨김 + 모든 간판 발광 강도를 원래 값(base) 그대로 원복 */
  buildSaleBanners(scene, W, M);
  W.signGlowMats = [];
  {
    const seen = new Set();
    scene.traverse((o) => {
      const m = o && o.material;
      if (!m || seen.has(m) || typeof m.emissiveIntensity !== 'number') return;
      if (o.userData && o.userData.sign) { seen.add(m); W.signGlowMats.push({ mat: m, base: m.emissiveIntensity }); }
    });
    for (const m of [W.fasciaMat, W.innerSignMat]) {
      if (m && !seen.has(m)) { seen.add(m); W.signGlowMats.push({ mat: m, base: m.emissiveIntensity }); }
    }
  }

  W.update = (dt, t, playerPos, doorNear) => {
    W.time = t;
    // 자동문
    if (W.autoDoor) {
      const near = doorNear;
      W.autoDoor.open += ((near ? 1 : 0) - W.autoDoor.open) * Math.min(1, dt * 9.5);
      for (const p of W.autoDoor.panels) {
        const dir = p.userData.dir;
        p.position.x = p.userData.baseX + dir * 1.9 * W.autoDoor.open;
      }
    }
    // 파티션 애니메이션
    for (const p of W.partitions) {
      if (!p.moving) continue;
      p.t += dt;
      const k = Math.min(1, p.t / 1.3);
      const e = k * k * (3 - 2 * k);
      for (const g of p.groups) g.position.y = g.userData.baseY + e * 3.6;
      if (k >= 1) {
        p.moving = false;
        for (const g of p.groups) g.visible = false;
        for (const c of p.colliders) c.active = false;
      }
    }
    // 애니메이션
    for (let i = W.anims.length - 1; i >= 0; i--) {
      const a = W.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k);
      if (k >= 1) { a.done && a.done(); W.anims.splice(i, 1); }
    }
    // CCTV LED 점멸
    for (const c of W.cctvs) {
      if (c.active && c.led) c.led.material.color.setHex(Math.sin(t * 4.2) > 0 ? 0xff3020 : 0x521008);
    }
    // 에스컬레이터 발밑 LED — 은은한 숨쉬기(발광 재질 1개만 갱신 · 조명 객체 추가 0)
    if (W.escLedMat) W.escLedMat.emissiveIntensity = (W.escOn ? 1.75 : 1.3) + Math.sin(t * 2.1) * 0.07;
    // 샹들리에 회전
    if (W.chandelier) W.chandelier.rotation.y = t * 0.05;
    if (W.atriumMobile) W.atriumMobile.rotation.y = t * 0.08;
    if (W.updateFountain) W.updateFountain(dt);
    // 조명 미세 흔들림
    if (W.lightStripMat) W.lightStripMat.emissiveIntensity = 1.5 + Math.sin(t * 3.1) * 0.04;
    // 타임세일 중 간판 발광 펄스 — 끄면 setSaleMode(false)가 원래 값(base)으로 되돌린다
    if (W.saleOn && W.signGlowMats) {
      const k = 1.72 + Math.sin(t * 5.4) * 0.16;
      for (const s of W.signGlowMats) s.mat.emissiveIntensity = s.base * k + 0.16;
    }
  };

  W.setStoreName = (name) => {
    W.storeName = name;
    if (W.fasciaMat) {
      const tex = TEX.signTexAspect(name, 'DEPARTMENT STORE · 1F', 14.4 / 1.7, { tone: 'dark', bar: true, px: TEX.signRes(14.4, 1.7) });
      W.fasciaMat.map = tex; W.fasciaMat.emissiveMap = tex; W.fasciaMat.needsUpdate = true;
    }
    if (W.innerSignMat) {
      const small = TEX.signTexAspect(name, 'WELCOME · 1F', 8.8 / 0.85, { tone: 'dark', bar: true, px: TEX.signRes(8.8, 0.85) });
      W.innerSignMat.map = small; W.innerSignMat.emissiveMap = small; W.innerSignMat.needsUpdate = true;
    }
  };

  W.activateBooths = (brandId) => {
    for (const b of W.booths) {
      if (b.brand !== brandId) continue;
      b.group.visible = true;
      b.group.scale.set(1, 0.02, 1);
      b.group.userData._spAnim = true;   // P2 Step1: 스케일 등장 중에는 정적 그림자 대리 메시에서 제외
      W.addAnim(0.5, (k) => { b.group.scale.y = 0.02 + k * 0.98; }, () => { b.group.scale.y = 1; b.group.userData._spAnim = false; });
      for (const s of b.shelves) { s.active = true; }
      for (const c of b.colliders) c.active = true;
      for (const r of W.registers) {
        if (r.booth !== b) continue;
        r.active = true;
        r.group.visible = true;
        if (r.marker) r.marker.root.visible = true;
        for (const c of r.colliders) c.active = true;
      }
    }
  };

  W.isBoothActive = (brandId) => W.booths.some((b) => b.brand === brandId && b.group.visible);

  // 브랜드 부스 1개씩 꾸미기 — 패널 색 · 톤 조명 · 바닥 톤
  W.applyBrandStyle = (boothId, st = {}) => {
    const b = W.booths.find((x) => x.id === boothId);
    if (!b) return false;
    const t = b.group.userData.styleTargets || {};
    if (st.panel && t.panelMat) t.panelMat.color.set(st.panel);
    if (st.base && t.baseMat) t.baseMat.color.set(st.base);
    if (st.tint && t.toneMat) {
      t.toneMat.color.set(st.tint);
      t.toneMat.emissive.set(st.tint);
      t.toneMat.emissiveIntensity = st.dim ? 0.55 : 1.15;
      if (t.toneStrip) t.toneStrip.visible = true;
    }
    b.style = { ...(b.style || {}), ...st };
    return true;
  };

  W.openPartition = (id) => {
    const p = W.partitions.find((x) => x.id === id);
    if (!p || p.open) return;
    p.open = true;
    p.moving = true;
    p.t = 0;
    for (const c of p.colliders) c.active = false;
    W.navDirty = true;
    // P2 Step1: 움직이는 파티션은 그림자 대리 메시에서 빼고 원본이 직접 그림자를 그리게 재구성한다
    if (W.shadowProxy) W.shadowProxy.refresh('partition');
  };

  W.activateRegister = (id) => {
    const r = W.registers.find((x) => x.def.id === id);
    if (!r) return;
    r.group.visible = true;
    r.active = true;
    if (r.marker) r.marker.root.visible = true;
    for (const c of r.colliders) c.active = true;
  };

  W.installDecor = (id) => {
    const d = W.decorSlots.find((x) => x.id === id);
    if (!d) return;
    d.group.visible = true;
    d.installed = true;
    if (d.collider) d.collider.active = true;
    d.group.scale.set(1, 0.4, 1);
    d.group.userData._spAnim = true;   // P2 Step1: 스케일 등장 중에는 정적 그림자 대리 메시에서 제외
    W.addAnim(0.45, (k) => { d.group.scale.y = 0.4 + k * 0.6; }, () => { d.group.scale.y = 1; d.group.userData._spAnim = false; });
    if (id === 'chandelier') W.chandelier = d.group;
  };

  /* 타임세일 간판 모드 — 켜면 배너 표시 + 간판 발광 강조, 끄면 정확히 원복 */
  W.setSaleMode = (on) => {
    W.saleOn = !!on;
    if (W.saleGroup) W.saleGroup.visible = !!on;
    for (const s of (W.signGlowMats || [])) s.mat.emissiveIntensity = on ? (s.base * 1.88 + 0.2) : s.base;
    if (W.saleBannerMat) W.saleBannerMat.emissiveIntensity = on ? 0.72 : 0.42;
    return W.saleOn;
  };

  W.installCCTV = (id) => {
    const c = W.cctvs.find((x) => x.id === id);
    if (!c) return;
    c.active = true;
    c.group.visible = true;
    c.group.scale.setScalar(0.4);
    c.group.userData._spAnim = true;   // P2 Step1: 스케일 등장 중에는 정적 그림자 대리 메시에서 제외
    W.addAnim(0.4, (k) => { c.group.scale.setScalar(0.4 + k * 0.6); }, () => { c.group.userData._spAnim = false; });
  };

  W.setPopupBrand = (name, kor, color) => {
    if (!W.popup) return;
    const tex = TEX.signTexAspect(name, 'POP-UP STORE', W.popup.aspect || 2.2, { tone: 'dark' });
    W.popup.signMat.map = tex;
    W.popup.signMat.emissiveMap = tex;
    W.popup.signMat.needsUpdate = true;
  };
  W.setPopupOpen = (on) => {
    if (!W.popup) return;
    W.popup.group.visible = on;
    W.popup.collider.active = on;
    W.popup.open = on;
    if (on) {
      W.popup.group.scale.set(1, 0.3, 1);
      W.popup.group.userData._spAnim = true;   // P2 Step1: 스케일 등장 중에는 정적 그림자 대리 메시에서 제외
      W.addAnim(0.5, (k) => { W.popup.group.scale.y = 0.3 + k * 0.7; }, () => { W.popup.group.scale.y = 1; W.popup.group.userData._spAnim = false; });
    }
  };
  W.installEscalator = () => {
    // MGD-ESCALATOR-TWIN-001: 외형(럭셔리 유리형 4대)은 buildEscalatorLux 가 월드 생성 때 이미 세운다.
    //   확장 '에스컬레이터 설치'(G.transport.escalator)는 발밑 LED 를 밝히고 2F 이동 속도 +45% 효과를 켠다(actors.js).
    W.escOn = true;
    if (W.escLedMat) W.escLedMat.emissiveIntensity = 1.75;
    return W.escalatorLux || null;
  };

  W.installElevator = () => {
    if (W.elevatorPad) return;
    const g = new THREE.Group();
    scene.add(g);
    // 샤프트를 외벽 뒤로 밀어 넣는다 — 매장 안에는 문·층표시등·호출 패널만 벽면과 나란히 보이게
    const DX = -6.41;
    const x1 = -12.0 + DX, x2 = -10.6 + DX, z1 = -3.2, z2 = -1.8;
    const pad = { x: x2 + 0.45, z: -2.5 };
    W.elevatorPad = pad;
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    // 샤프트 (1F·2F) + 층 선택 패널
    for (const lv of [{ id: '1F', y: 0 }, { id: '2F', y: L.floor.h1 }]) {
      const y0 = lv.y;
      addBox(g, x2 - x1, L.floor.h1, 0.06, M.glass, cx, y0 + L.floor.h1 / 2, z1, { receive: false });
      addBox(g, x2 - x1, L.floor.h1, 0.06, M.glass, cx, y0 + L.floor.h1 / 2, z2, { receive: false });
      addBox(g, 0.06, L.floor.h1, z2 - z1, M.glass, x1, y0 + L.floor.h1 / 2, cz, { receive: false });
      const doorTex = TEX.signTexAspect(lv.id, 'ELEVATOR', 0.62 / 2.0, { tone: 'light', plate: true, px: TEX.signRes(0.62, 2.0) });
      const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, emissive: 0xffffff, emissiveMap: doorTex, emissiveIntensity: 0.7, roughness: 0.5, metalness: 0.4 });
      for (const s of [-1, 1]) {
        const d1 = plane(0.62, 2.0, doorMat, { ry: Math.PI / 2, receive: false });
        d1.position.set(x2 + 0.02, y0 + 1.05, cz + s * 0.33);
        g.add(d1);
      }
      const ind = plane(0.5, 0.22, new THREE.MeshBasicMaterial({ color: 0xffc35a }), { ry: Math.PI / 2, receive: false });
      ind.position.set(x2 + 0.03, y0 + 2.35, cz);
      g.add(ind);
      const panel = plane(0.5, 1.05, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide }), { ry: Math.PI / 2, receive: false });
      panel.position.set(x2 + 0.05, y0 + 1.25, cz + 1.25);
      panel.userData = { kind: 'floorpanel' };
      g.add(panel);
      W.interactables.push(panel);
      const ps = signPlane(0.42, 0.22, 'E', null, { tone: 'light', px: 256, glow: 0.8, mesh: { ry: Math.PI / 2 } });
      ps.position.set(x2 + 0.04, y0 + 2.0, cz + 1.25);
      g.add(ps);
      W.addCollider(x1 - 0.05, x2 + 0.03, z1 - 0.05, z2 + 0.05, { floor: lv.y ? 1 : 0, tag: 'elevator' });
    }
    addBox(g, x2 - x1 + 0.2, 0.3, z2 - z1 + 0.2, M.charcoal, cx, L.floor.h2 - 0.2, cz, { receive: false });
    const sgn = signPlane(1.6, 0.46, 'ELEVATOR', 'B2 ↔ 5F', { tone: 'light', glow: 0.6 });
    sgn.position.set(x2 + 0.05, 2.95, cz);
    sgn.rotation.y = Math.PI / 2;
    g.add(sgn);
    W.elevator = g;
  };

  W.setLoungeLevel = (lvl) => {
    if (W.loungeLv2) W.loungeLv2.visible = lvl >= 2;
    if (W.loungeLv3) W.loungeLv3.visible = lvl >= 3;
  };

  /* P1 최적화(2026-12-31): three.js WebGLRenderer 는 intensity=0 인 조명도 셰이더의 NUM_POINT_LIGHTS 에
     그대로 넣고 프래그먼트마다 순회한다. 꺼진 조명은 visible=false 로 내려 셰이더 조명 루프에서 완전히 뺀다.
     (켤 때는 visible=true + intensity 복원 — 화면 밝기는 종전과 같다) */
  const setLightOn = (l, on, mx) => {
    l.userData.max = mx;
    l.visible = !!on;
    // P3: 밤(interiorK>1)에 존 조명을 다시 켤 때도 applySkyTime 이 올려 둔 밤 보정을 유지한다 — 3.2 → 3.2×1.18=3.776
    l.intensity = on ? mx * (W.interiorK || 1) : 0;
  };
  W.setFloor2Lights = (on) => {
    if (!W.lights.floor2) return;
    for (const l of W.lights.floor2) setLightOn(l, on, l.userData.max || 10);
    if (W.lights.floor2Cove) W.lights.floor2Cove.emissiveIntensity = on ? 1.5 : 0.0;
  };

  // 존 조명은 해금 상태(G.zones)뿐 아니라 '현재 층 뷰'에도 묶는다 — B1·B2 를 볼 때 1F/2F 존 조명(3.35m·7.0m)은
  //   빛이 거의 닿지 않는 지하인데도 셰이더 조명 루프만 차지하므로 visible=false 로 내린다(C·P1 최적화).
  W.zoneWanted = W.zoneWanted || {};
  W.zoneLightsAllowed = true;
  W.applyZoneLight = (zone) => {
    const arr = W.lights[zone];
    if (!arr || !Array.isArray(arr)) return;
    if (arr === W.lights.floor2) return;   // 2F 조명은 setFloor2Lights 가 따로 관리
    // 명시적으로 존 on/off 를 건드린 적 없는 존(lobby·starter 등)은 기본 켜짐으로 본다
    const want = W.zoneWanted[zone] !== undefined ? !!W.zoneWanted[zone] : true;
    const on = want && W.zoneLightsAllowed !== false;
    for (const l of arr) {
      const mx = l.userData.max || 6;
      setLightOn(l, on, mx);
    }
    if (W.zoneCove && W.zoneCove[zone]) W.zoneCove[zone].emissiveIntensity = want ? 1.5 : 0.08;
  };
  W.setZoneLights = (zone, on) => {
    if (!W.lights[zone]) return;
    W.zoneWanted[zone] = !!on;
    W.applyZoneLight(zone);
  };
  W.setZoneLightsEnabled = (allow) => {
    allow = allow !== false;
    if (W.zoneLightsAllowed === allow) return;
    W.zoneLightsAllowed = allow;
    for (const z of Object.keys(W.lights || {})) W.applyZoneLight(z);
  };

  W.setFloor2Lights(false);
  W.setZoneLights('fashion', false);
  W.setZoneLights('food', true);   // 1F 뒤쪽은 이제 상시 오픈 라운지
  W.setLoungeLevel(1);

  // ── B2~5F 7개 층 + 화장실 시스템
  buildFloors(scene, W);
  buildB1GourmetArch(scene, W, M);   // MGD-B1-RENEWAL-001 — B1 식품관 진입 구역 다크차콜 아치 게이트(콜라이더 없음)
  if (W.ceil1F && W.floorCeils) W.floorCeils['1F'] = (W.floorCeils['1F'] || []).concat(W.ceil1F);
  W.applyRestroom = applyRestroomState;

  // 2F 라운지·집기(구 씬 직접 추가)를 2F 층 그룹으로 — 2F 잠금 시 함께 숨긴다
  if (W.floorGroups && W.floorGroups['2F'] && W.f2ContentGroup) W.floorGroups['2F'].add(W.f2ContentGroup);
  // 1F·2F 부스·계산대를 층 그룹으로 옮겨 담는다(층 전환 시 함께 꺼짐)
  for (const b of W.booths) {
    const fg = W.floorGroups[b.floorId || '1F'];
    if (!fg) continue;
    fg.add(b.group);
    b.group.position.set(b.x, floorY(b.floor) - (fg.position.y || 0), b.z); // 층 그룹 기준 로컬 좌표
  }
  for (const r of W.registers) {
    const b = r.booth;
    const fid = b ? (b.floorId || '1F') : '1F';
    const fg = W.floorGroups[fid];
    if (!fg || !r.group) continue;
    const wy = r.group.position.y;
    fg.add(r.group);
    r.group.position.set(r.def?.cx ?? r.group.position.x, wy - (fg.position.y || 0), r.def?.cz ?? r.group.position.z);
  }
  if (W.elevator) W.floorGroups['1F'].add(W.elevator);

  // MGD-006 1F A안 — 1~4단계 가림막(16개)·단계 가구(13종 · MGD-1F-CLEANUP-001 중복 장식 3개 제거). 기본 상태 = 1단계(가림막 전체 활성·가구 숨김)
  buildF1Stage(scene, W, M);
  // MGD-EXPANSION-WALL-001 — 해금 포인트별 미해금 가벽(COMING SOON)·콜라이더·NEXT 배지·2F 임시 천장
  buildExpansionWalls(scene, W, M);
  // MGD-WAREHOUSE-001 Phase 1 — 1F 서측 하역장 마킹·간판·재활용 압축함 + 입고 상자 InstancedMesh 렌더러(W.warehouse)
  buildWarehouseWorld(scene, W, M);
  // 2F 잠금 시 아트리움·열린 로비 위를 덮는 임시 천장 마감판 1장 (표시는 expansion_walls.setView 가 관리)
  {
    const FW = L.floor.x2 - L.floor.x1, FD = L.floor.z2 - L.floor.z1;
    const tc = new THREE.Mesh(new THREE.PlaneGeometry(FW, FD), new THREE.MeshStandardMaterial({ name: 'expansion-temp-ceiling', color: 0xf3ede2, roughness: 1.0, emissive: 0xfff0dc, emissiveIntensity: 0.34, side: THREE.DoubleSide }));
    tc.name = 'expansion-temp-ceiling';
    tc.rotation.x = Math.PI / 2;
    tc.position.set((L.floor.x1 + L.floor.x2) / 2, L.floor.h2 - 0.05, (L.floor.z1 + L.floor.z2) / 2);
    tc.visible = false; tc.receiveShadow = false;
    W.floor2TempCeil = tc;
    (W.floorGroups && W.floorGroups['1F'] ? W.floorGroups['1F'] : scene).add(tc);
  }

  buildGLBFixtures(scene, W, M);
  tameEnvironment(scene);

  /* 2027-01-02 스타터룸 완전 밀폐 — 에스컬레이터 세트·바닥 구멍 덮개·관련 콜라이더를 해금 상태에 맞춰 한 번에 토글.
     · floor:B1 해금 → B1 세트(서▲ · 동▼ · 웰 난간 · B1 간판) + 바닥 구멍(덮개 ON/OFF) + b1-stair-hole/edge · 램프 콜라이더
     · floor:2F 해금 → 2F 세트(서▼ · 동▲ · 2F 간판) + escalator-side/ramp 콜라이더
     · 둘 다 잠금 → 에스컬레이터·간판·구멍 전부 숨기고 대리석 슬래브로 덮음(잡동사니 0 · 구멍 0) */
  W.applyEscalatorVisibility = (openB1, open2F) => {
    const oB1 = !!openB1, o2F = !!open2F;
    if (W.escLuxB1) W.escLuxB1.visible = oB1;
    if (W.escLux2F) W.escLux2F.visible = o2F;
    if (W.escHoleCovers) W.escHoleCovers.visible = !oB1;
    for (const c of W.colliders) {
      if (c.escShaft) c.active = !!(oB1 || o2F);
      else if (c.tag === 'escalator-side' || c.tag === 'escalator-ramp') c.active = o2F;
      else if (c.tag === 'b1-stair-hole' || c.tag === 'b1-stair-edge') {
        // 1F(floor 0) 승강구 펜스 — 서측 웰(x<0)은 2F▼ 램프가 걸쳐 있어 2F 해금만으로도 펜스가 필요하고,
        //   동측 웰(x 13~15)은 B1▼ 전용이라 B1 해금 때만 필요하다. 둘 다 잠금이면 덮인 바닥을 자유 통행.
        if (c.floor === 0) c.active = ((c.x1 + c.x2) / 2 < 0) ? !!(oB1 || o2F) : oB1;
      }
    }
    W.navDirty = true;
  };
  return W;
}

/* ================= 실사형 GLB 고정 집기 (2F·B1 벽면 갭 — 월드 좌표 · 층 그룹과 같은 방식으로 scene 에 둔다) =================
   · 기존 부스/매대·통행 콜라이더와 겹치지 않는 벽면 빈 곳에만 둔다. 콜라이더도 함께 추가해 관통하지 않게. */
function buildGLBFixtures(scene, W, M) {
  // 2F 북벽 갭(bo_street 과 bo_sport 사이 x -2.5~2.1) — 강철 프레임 + 원목 선반 진열대
  {
    const g = new THREE.Group(); g.position.set(-0.2, floorY(1), -19.56); scene.add(g);
    mountGLB(g, 'steel_frame_shelves_03_1k', { position: [0, 0, 0], size: [2.2, 2.3, 0.7], mode: 'height', maxW: 2.2, castShadow: true, receiveShadow: true, shadowMaxTris: 5000 });
    W.addCollider(-1.32, 0.92, -19.92, -19.18, { floor: 1, tag: 'glb-shelf-2f' });
  }
  // B1 북동쪽 벽면 캐비닛·원목 선반장은 g9 WINE & LIQUOR 코너(floors.js buildB1Modern)로 교체됨
}

/* ================= 재질 ================= */
function makeMaterials() {
  const fm = TEX.marbleFloorMaps();
  const brass = TEX.brassTex();
  const steel = TEX.steelTex();
  const wall = TEX.wallTex();
  const ceil = TEX.ceilingTex();
  const walnut = TEX.woodTex('#3f2b1d', [1.6, 1.6], 31);
  const oak = TEX.woodTex('#7b5b3c', [2, 2], 47);
  const fluted = TEX.flutedTex('#efe7d8', 12);
  const stone = TEX.stoneTex('#2b2b30');
  const terrazzo = TEX.terrazzoTex();
  const M = {};
  // 2026-12-31 조명·소재 톤다운 패치 — 1F/2F 표면(대리석·황동·강철)의 유광·거울반사를 한 단계 낮춰 '플라스틱/쨍한' 광택을 없앤다.
  //   (노출 0.58 → 0.51(−12%)과 함께 쓸어 — 클리어코트·거칠기·금속 반사량만 조정, 색·텍스처·지오메트리 불변)
  // 바닥 — 크림 대리석 (호닝드 광택 + 은은한 결)
  M.floor = new THREE.MeshPhysicalMaterial({
    map: fm.map, color: 0xc3b8a4, roughnessMap: fm.roughnessMap, roughness: 1.0, metalness: 0.02,
    clearcoat: 0.48, clearcoatRoughness: 0.16, envMapIntensity: 1.0,
    side: THREE.DoubleSide,   // Phase A: B2·B1에서 위층 바닥 아랫면이 뻥 뚫려 보이지 않게 양면
  });
  M.floor2 = new THREE.MeshPhysicalMaterial({
    map: TEX.parquetTex(), roughness: 0.62, metalness: 0.02, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.55,
    side: THREE.DoubleSide,
  });
  M.brass = new THREE.MeshStandardMaterial({ map: brass, color: 0xf3dcae, roughness: 0.36, metalness: 0.95, envMapIntensity: 1.12 });
  M.brassDim = new THREE.MeshStandardMaterial({ map: brass, color: 0xbb9a5c, roughness: 0.42, metalness: 0.85, envMapIntensity: 1.0 });
  M.steel = new THREE.MeshStandardMaterial({ map: steel, roughness: 0.38, metalness: 0.9, envMapIntensity: 1.0 });
  M.darkMetal = new THREE.MeshStandardMaterial({ color: 0x24232a, roughness: 0.38, metalness: 0.75 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.5, metalness: 0.35 });
  M.wall = new THREE.MeshStandardMaterial({ map: wall, color: 0xd9cfbb, roughness: 0.94, metalness: 0.0 });
  M.wallWarm = new THREE.MeshStandardMaterial({ color: 0xe8dfcd, roughness: 0.86 });
  M.wallPanel = new THREE.MeshStandardMaterial({ map: fluted, color: 0xf6efe1, roughness: 0.66, metalness: 0.02, envMapIntensity: 0.7 });
  // Phase A: 천장은 고주파 텍스처를 뺀 매끈한 크림 톤 + 양면(DoubleSide) — 아래에서 올려다볼 때 무아레·뒷면 컬링 없음
  M.ceiling = new THREE.MeshStandardMaterial({ map: ceil, color: 0xf2ecdf, roughness: 0.96, side: THREE.DoubleSide });
  M.ceilingCoffer = new THREE.MeshStandardMaterial({ map: ceil, color: 0xf4efe4, roughness: 0.96, side: THREE.DoubleSide });
  M.ceiling2 = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.95, side: THREE.DoubleSide });
  M.cream = new THREE.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.74 });
  M.ivory = new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.6 });
  M.marble = new THREE.MeshPhysicalMaterial({ map: fluted, color: 0xf7f1e5, roughness: 0.40, metalness: 0.02, clearcoat: 0.35, clearcoatRoughness: 0.2, envMapIntensity: 0.9 });
  M.marblePlain = new THREE.MeshPhysicalMaterial({ map: fm.map, color: 0xf8f3e9, roughness: 0.38, metalness: 0.02, clearcoat: 0.38, clearcoatRoughness: 0.18, envMapIntensity: 0.95 });
  M.marbleDark = new THREE.MeshPhysicalMaterial({ map: stone, color: 0x4a4a52, roughness: 0.36, metalness: 0.1, clearcoat: 0.4, envMapIntensity: 0.85 });
  // 파사드 밴드 — 예전 검은 석재 띠가 '정문 위 검정 띠'로 보였다 → 밝은 트래버틴
  M.facadeStone = new THREE.MeshStandardMaterial({ map: wall, color: 0xe4d9c4, roughness: 0.72, metalness: 0.06 });
  M.stoneTop = new THREE.MeshPhysicalMaterial({ map: stone, color: 0x3c3c42, roughness: 0.34, metalness: 0.12, clearcoat: 0.45, clearcoatRoughness: 0.18, envMapIntensity: 0.9 });
  M.terrazzo = new THREE.MeshStandardMaterial({ map: terrazzo, color: 0xf3ece0, roughness: 0.4, metalness: 0.02, envMapIntensity: 0.7 });
  M.charcoal = new THREE.MeshStandardMaterial({ color: 0x221f1c, roughness: 0.72 });
  M.walnut = new THREE.MeshStandardMaterial({ map: walnut, color: 0x6f5136, roughness: 0.55, metalness: 0.02, envMapIntensity: 0.6 });
  M.walnutLight = new THREE.MeshStandardMaterial({ map: oak, color: 0x8f6b46, roughness: 0.5, metalness: 0.02, envMapIntensity: 0.6 });
  M.glass = new THREE.MeshPhysicalMaterial({
    color: 0xe4eef0, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.13,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: 0.02,
  });
  M.glassCase = new THREE.MeshPhysicalMaterial({
    color: 0xe6f2f4, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.09,
    side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.6,
  });
  M.lightPanel = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff0d8, emissiveIntensity: 1.4, roughness: 0.4 });
  M.lightStrip = new THREE.MeshStandardMaterial({ color: 0xfff8ea, emissive: 0xffe2b8, emissiveIntensity: 1.75, roughness: 0.5 });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xe6eef0, roughness: 0.04, metalness: 0.96, envMapIntensity: 2.0 });
  M.cloth = new THREE.MeshStandardMaterial({ color: 0x6f5548, roughness: 0.9 });
  M.leaf = new THREE.MeshStandardMaterial({ color: 0x35563a, roughness: 0.8 });
  M.soil = new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.95 });
  M.paper = new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.9 });
  M.screen = new THREE.MeshBasicMaterial({ color: 0x9fffc4 });
  M.red = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xd9b45e, roughness: 0.32, metalness: 0.95, envMapIntensity: 1.15 });
  // ── Phase A 공용 팔레트 (크림 · 딥그린 · 골드) — 로비·복도·에스컬레이터·엘리베이터 프레임 등 '공용 건축'에만 쓴다.
  //    브랜드 부스 로고·고유색·진열 상품 색은 절대 이 재질로 덮지 않는다(카운터 경계 분리).
  M.deepGreen = new THREE.MeshStandardMaterial({ color: 0x1d3b31, roughness: 0.46, metalness: 0.18, envMapIntensity: 0.85 });
  M.deepGreenMatte = new THREE.MeshStandardMaterial({ color: 0x22423a, roughness: 0.8, metalness: 0.05 });
  M.creamSmooth = new THREE.MeshStandardMaterial({ color: 0xf0e8d8, roughness: 0.88, side: THREE.DoubleSide });
  M.carpet = new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0x9a9a9a, roughness: 0.98 });
  // ── MGD-1F-RENEWAL-001 시안 A — 샴페인·아이보리-골드 완충 톤 (좌측 LUMIÈRE 아이보리 ↔ 중앙 다크월넛 단절 완화)
  M.champagne = new THREE.MeshStandardMaterial({ color: 0xd9c29b, roughness: 0.46, metalness: 0.42, envMapIntensity: 0.9 });
  M.champagneLight = new THREE.MeshStandardMaterial({ color: 0xf0e4cf, roughness: 0.78, metalness: 0.02 });
  M.champagneStone = new THREE.MeshStandardMaterial({ map: fluted, color: 0xe7d4b0, roughness: 0.56, metalness: 0.04, envMapIntensity: 0.55 });
  M.champagneMarble = new THREE.MeshPhysicalMaterial({ map: fm.map, color: 0xefdfc2, roughness: 0.42, metalness: 0.02, clearcoat: 0.32, clearcoatRoughness: 0.22, envMapIntensity: 0.85 });
  M.champagneOak = new THREE.MeshStandardMaterial({ map: oak, color: 0xa9885c, roughness: 0.52, metalness: 0.02, envMapIntensity: 0.6 });
  M.champagnePanel = new THREE.MeshStandardMaterial({ map: fluted, color: 0xecd9b6, roughness: 0.64, metalness: 0.04, envMapIntensity: 0.6 });
  M.cardboard = new THREE.MeshStandardMaterial({ map: TEX.cardboardTex ? TEX.cardboardTex() : null, color: 0xcba879, roughness: 0.9 });
  M.hoarding = new THREE.MeshStandardMaterial({ map: TEX.hoardingTex(), color: 0xffffff, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.9, emissive: 0x120f0c, emissiveIntensity: 0.5 });
  M.invisible = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  M.cove = new THREE.MeshStandardMaterial({ color: 0xfff6e6, emissive: 0xffdcae, emissiveIntensity: 1.55, roughness: 0.5 });
  M.coveCool = new THREE.MeshStandardMaterial({ color: 0xf2f7ff, emissive: 0xdfeaff, emissiveIntensity: 1.05, roughness: 0.5 });
  return M;
}

/* ================= 환경맵 ================= */
function buildEnvironment(scene, W) {
  const canvas = TEX.envCanvas();
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(W.renderer);
  const rt = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  tex.dispose();
  scene.environment = rt.texture;
  W.envRT = rt;
}

/* ================= 외곽 ================= */
function buildShell(scene, W, M) {
  scene.background = new THREE.Color(0x0b0d12);
  scene.fog = new THREE.Fog(0x1a1a22, 60, 150);
  const F = L.floor;

  // 1F 바닥 — 양쪽 1F↔2F 웰 아래로 옮긴 1F↔B1 에스컬레이터 구멍(B1_HOLES)을 빼고 깐다(d37)
  const B1_FLOOR_HOLES = B1_ESC_OPENING.floor1Holes;
  for (const r of rectsMinus({ x1: F.x1, x2: F.x2, z1: F.z1, z2: F.z2 }, B1_FLOOR_HOLES)) {
    const floor = plane(r.x2 - r.x1, r.z2 - r.z1, M.floor, { rx: -Math.PI / 2 });
    floor.position.set((r.x1 + r.x2) / 2, 0, (r.z1 + r.z2) / 2);
    floor.receiveShadow = true;
    scene.add(floor);
  }
  // 2027-01-02 스타터룸 완전 밀폐 — B1 에스컬레이터를 숨긴 동안 1F 바닥 구멍 2곳을 매끈한 대리석 슬래브로 덮는다
  //   (표시는 W.applyEscalatorVisibility 가 B1 해금 상태에 따라 토글 · 같은 대리석 재질이라 이음이 거의 보이지 않는다)
  W.escHoleCovers = new THREE.Group(); W.escHoleCovers.name = 'esc-hole-covers';
  for (const h of B1_FLOOR_HOLES) {
    const cover = plane(h.x2 - h.x1, h.z2 - h.z1, M.floor, { rx: -Math.PI / 2 });
    const uv = cover.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.85, uv.getY(i) * 0.30);   // 주변 대리석 타일과 비슷한 결 크기
    uv.needsUpdate = true;
    cover.position.set((h.x1 + h.x2) / 2, 0.004, (h.z1 + h.z2) / 2);
    cover.receiveShadow = true;
    cover.name = 'esc-hole-cover';
    W.escHoleCovers.add(cover);
  }
  scene.add(W.escHoleCovers);
  // 1F 화장실 블록이 외벽을 뚫고 밖으로 파고들 수 있게 외벽에 개구부(d38)
  const RB1 = REST_BLOCKS['1F'], RB2 = REST_BLOCKS['2F'];
  const SHELL_E_HOLES = [
    { z1: RB1.z1 - 0.12, z2: RB1.az2 + 0.12, y1: 0, y2: 3.12 },
    { z1: RB2.z1 - 0.12, z2: RB2.az2 + 0.12, y1: F.h1, y2: F.h1 + 3.12 },
  ];

  // 외벽 (남쪽은 입구 개구부)
  const H = F.h2;
  addBox(scene, F.x2 - F.x1 + 0.6, H, 0.3, M.wall, 0, H / 2, F.z1 - 0.15);
  // 2027-01-01 (MGD-ELEVATOR-CLIP-001): 서벽은 엘리베이터 카가 매립된 z 구간(ELEV_OPEN)을 카 높이만큼 뚫는다.
  //   예전엔 통짜 벽이 카 안을 가로질러 미러를 가리고, 카메라가 벽 속으로 들어가면 backface 컬링으로 '뒷벽 뚫림'이 보였다.
  //   남는 벽: z [F.z1-0.3, EZ1]·[EZ2, F.z2+0.3] · 1F/2F 사이 y 3.63~4.00 · 상단 y 7.63~7.75.
  //   개구 끝단은 카 샤프트 외피(facadeStone)가 그대로 막는다.
  const SHELL_W_HOLES = [
    { z1: ELEV_OPEN.z1, z2: ELEV_OPEN.z2, y1: 0, y2: 3.63 },     // 1F 카 (샤프트 상단까지)
    { z1: ELEV_OPEN.z1, z2: ELEV_OPEN.z2, y1: 4.00, y2: 7.63 },  // 2F 카 (4.0 + 샤프트 상단)
  ];
  wallSegZ(scene, { x: F.x1 - 0.15, thick: 0.3, z1: F.z1 - 0.3, z2: F.z2 + 0.3, y1: 0, y2: H, mat: M.wall, holes: SHELL_W_HOLES });
  wallSegZ(scene, { x: F.x2 + 0.15, thick: 0.3, z1: F.z1 - 0.3, z2: F.z2 + 0.3, y1: 0, y2: H, mat: M.wall, holes: SHELL_E_HOLES });
  const d = L.door;
  // 남벽 — 1F 쇼윈도(0.42~3.58m)와 2F 정면 통유리(5.50~7.42m) 자리는 벽을 비우고 유리만 남긴다.
  //   예전엔 남벽이 통짜라 유리 뒤가 벽으로 막혀, 안에서는 뿌연 판처럼 보이고 밖 풍경이 전혀 비치지 않았다.
  const win1 = { y1: 0.42, y2: 3.58 };     // 1F 양옆 쇼유리
  const win2 = { y1: 5.50, y2: 7.42 };     // 2F 정면 통유리
  const southWall = (x1, x2, y1, y2) => {
    if (x2 - x1 < 0.05 || y2 - y1 < 0.03) return;
    addBox(scene, x2 - x1, y2 - y1, 0.3, M.wall, (x1 + x2) / 2, (y1 + y2) / 2, F.z2 + 0.15);
  };
  for (const [xa, xb] of [[F.x1, d.x1], [d.x2, F.x2]]) {
    southWall(xa, xb, 0, win1.y1);           // 유리 아래 걸레받이
    southWall(xa, xb, win1.y2, win2.y1);     // 1F·2F 사이 파사드
    southWall(xa, xb, win2.y2, H);           // 창 위 머리 벽
  }

  // 서벽 — 엘리베이터 카가 매립된 자리(ELEV_CAB z 범위)는 비워 둔다(d20).
  //   이 벽 콜라이더는 전 층(floor:null)이라 카 문 개구부까지 막고 있었다 그 자리는 엘리베이터 코어가 자기 벽 콜라이더로 막는다.
  // d35: 이 외곽 벽 콜라이더는 1F 전용이다(floor 0). 예전엔 floor 미지정=전 층이라
  //   지하로 넓힌 B2 안(z ±20 부근)에 보이지 않는 벽 사각형이 생겨 주차장을 가로질러 막았다.
  W.addCollider(F.x1 - 0.5, F.x1 + 0.35, F.z1, ELEV_CAB.z1 - 0.16, { floor: 0, tag: 'wall' });
  W.addCollider(F.x1 - 0.5, F.x1 + 0.35, ELEV_CAB.z2 + 0.16, F.z2, { floor: 0, tag: 'wall' });
  // 동벽 — B2 지하주차장 경사로 출입구 자리(z 6.4~9.1)와 1F·2F 화장실 블록 개구부는 비워 둔다(제보 14·d38)
  W.addCollider(F.x2 - 0.35, F.x2 + 0.5, F.z1, PRAMP.door.z1, { floor: 0, tag: 'wall' });
  W.addCollider(F.x2 - 0.35, F.x2 + 0.5, PRAMP.door.z2, F.z2, { floor: 0, tag: 'wall' });
  // 화장실 블록 z 구간만 빼고 동쪽 외벽 콜라이더를 다시 건다(1F 블록은 floor 0 — z -6.72~1.70 비움)
  W.colliders = W.colliders.filter((c) => !(c.tag === 'wall' && c.floor === 0 && Math.abs(c.x1 - (F.x2 - 0.35)) < 0.02));
  {
    const zr = [[F.z1, RB1.z1 - 0.12], [RB1.az2 + 0.12, PRAMP.door.z1], [PRAMP.door.z2, F.z2]];
    for (const [za, zb] of zr) if (zb - za > 0.05) W.addCollider(F.x2 - 0.35, F.x2 + 0.5, za, zb, { floor: 0, tag: 'wall' });
  }
  W.addCollider(F.x1, F.x2, F.z1 - 0.5, F.z1 + 0.35, { floor: 0, tag: 'wall' });
  W.addCollider(F.x1, d.x1, F.z2 - 0.25, F.z2 + 0.3, { floor: 0, tag: 'wall' });
  W.addCollider(d.x2, F.x2, F.z2 - 0.25, F.z2 + 0.3, { floor: 0, tag: 'wall' });

  // 하단 우드 베이스 · 상단 크라운
  for (const yy of [0.09]) {
    addBox(scene, F.x2 - F.x1, 0.18, 0.06, M.walnut, 0, yy, F.z2 - 0.03, { receive: false });
  }
  addBox(scene, F.x2 - F.x1, 0.1, 0.08, M.brass, 0, H - 0.3, F.z2 - 0.06, { receive: false });

  // 1F 천장 (계단 샤프트는 비움)
  //   gy 를 2F 슬래브 바로 아래(0.09m)까지 내려 슬래브 바닥과의 z-fighting 깜빡임을 없앤다.
  //   2F 슬래브가 열린 로비(z > slabZMax) 위로는 1F 천장을 깔지 않는다 — 2F 난간에서 내려다보면 뚫려 있다.
  const gy = F.h1 - 0.09;
  const OPEN_LOBBY = { x1: -20, x2: 20, z1: F.slabZMax, z2: F.z2 + 1 };
  const ceilMat = M.ceiling;
  W.ceil1F = W.ceil1F || [];
  const addCeil = (x1, x2, z1, z2) => {
    const p = plane(x2 - x1, z2 - z1, ceilMat, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, gy, (z1 + z2) / 2);
    scene.add(p);
    W.ceil1F.push(p);
  };
  const AT = L.atrium;
  addCeil(F.x1, AT.x1, F.z1, F.slabZMax);
  addCeil(AT.x2, F.x2, F.z1, F.slabZMax);
  addCeil(AT.x1, AT.x2, F.z1, AT.z1);
  addCeil(AT.x1, AT.x2, AT.z2, F.slabZMax);

  // 천장 코브 조명 — 아트리움·에스컬레이터 개구부와 2F 사인 띠 위를 가로지르지 않게 잘라 배치한다
  //   (FASCIA 띠는 천장 밑까지 올라오므로 그 구간에는 조명·격자 바를 넣지 않는다)
  const stripHoles = CEIL_HOLES.concat([{ x1: FASCIA.x1, x2: FASCIA.x2, z1: FASCIA.z1, z2: FASCIA.z2 }, OPEN_LOBBY]);
  for (const x of [-13.0, -6.2, 6.2, 13.0]) {
    for (const [za, zb] of stripSpans('z', x, -19.4, 1.9, 0.08, stripHoles)) {
      addBox(scene, 0.1, 0.06, zb - za, M.lightStrip, x, gy - 0.08, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  for (const z of [-16.5, -7.0, -1.0]) {
    for (const [xa, xb] of stripSpans('x', z, -16.6, 16.6, 0.08, stripHoles)) {
      addBox(scene, xb - xa, 0.06, 0.1, M.lightStrip, (xa + xb) / 2, gy - 0.08, z, { cast: false, receive: false });
    }
  }
  W.lightStripMat = M.lightStrip;

  // 천장 코퍼 · 다운라이트
  buildCeilingDetail(scene, M, F, gy);

  // 로비 매트
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 3.0), new THREE.MeshStandardMaterial({ map: TEX.matTex(), roughness: 0.95 }));
  // 안쪽(매장)에서 정문을 바라보는 시점에 글자가 바로 읽히도록 180° 회전
  mat.rotation.set(-Math.PI / 2, 0, Math.PI); mat.position.set(0, 0.014, 18.1); mat.receiveShadow = true;
  scene.add(mat);

  // 기둥 — 플루티드 대리석 + 황동 베이스·캐피털 + 업라이트
  // 정문 발판 앞 로비를 비우기 위해 앞쪽 기둥은 좌우로 물린다
  // 2027-01-02 PR #42 — 서측 앞 기둥(-9.0, 16.5)이 스타터룸 1자 오픈 매장 정면 한가운데 시야를 가리었다.
  //   서벽 쪽(벽면 콜라이더 -17.20 맞닿음 · 모서리)으로 옮겨 정문→매장 1자 시야를 비운다. (콜라이더 [-17.20,-16.50] × [16.15,16.85])
  // 2027-01-02 PR #50 — 동측 로비 기둥(9.0, 16.5)을 제거한다(지윤 님 제보 사진: 동벽 금 프레임 아트 왼쪽 앞을 가리던 기둥).
  //   메시(그룹 전체)와 콜라이더 [8.65, 9.35] × [16.15, 16.85] 를 함께 제거 — 남은 기둥은 서벽 모서리·델리·명품관 3개뿐.
  const colSpots = [[-16.85, 16.5], [-12.7, 0.8], [10.8, 1.2]];
  for (const [x, z] of colSpots) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    addBox(g, 0.66, 0.16, 0.66, M.charcoal, 0, 0.08, 0);
    addBox(g, 0.58, 0.24, 0.58, M.stoneTop, 0, 0.28, 0, { receive: false });
    // d36: 기동은 베이스(0.40m)부터 천장(gy)까지 끊김 없이 닿게 쌓는다 — 예전엔 3.55m 기준으로 지어
    //   천장이 3.91m 로 내려온 뒤 상단 캐피탈 위 0.34m 가 허공에 끊겨 보였다.
    const shaftTop = gy - 0.16;                      // 캐피탈이 앉을 높이
    const shaftH = shaftTop - 0.40;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, shaftH, 20), M.marble);
    col.position.y = 0.40 + shaftH / 2; col.castShadow = true; col.receiveShadow = true; g.add(col);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.05, 20), M.brass);
    band.position.y = 0.42; g.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.26, 0.18, 20), M.brassDim);
    cap.position.y = gy - 0.08; g.add(cap);            // 0.16~0.18m 두께 — 윗면이 천장 gy 에 딱 닿는다
    // 기동 상단 업라이트 링 — 천장에 빛이 번진다
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.02, 6, 28), M.cove);
    ring.rotation.x = Math.PI / 2; ring.position.y = gy - 0.22; g.add(ring);
    // 1F 기둥 — floor 를 비우면 2F~5F·B1 내비까지 막아 '투명 벽'이 된다
    W.addCollider(x - 0.35, x + 0.35, z - 0.35, z + 0.35, { floor: 0, tag: 'pillar' });
  }
  // 벽면 마감 (우드 웨인스코트 · 황동 리빌 · 플루티드 필라스터 · 크라운)
  buildWallTrim(scene, M, F, gy);

  // 벽 포스터 (동벽 포스터는 화장실 블록 자리여서 뺐다 — d38)
  // 벽 포스터 — 백킹 판과 겹쳐 z-fighting 하지 않게 실내 쪽으로 8cm 띄우고, 실내를 향하게 돌린다
  const posters = [
    // 2027-01-02 PR #51 — 서벽 가벽 s2-west-outer 면이 x=-17.00 → -17.415(1F 외벽 필라스터 면)로 밀려서, 서벽 포스터도 같은 면에 앞면이 붙도록 0.125m 서쪽으로 옮김
    //   (백킹 x -17.465~-17.415 = 새 벽면에 뒤를 묻고 맞닿음 · 포스터 면 -17.405 = 백킹 앞 1cm · 기존엔 가벽 뒤에 숨어 있던 것)
    { x: -17.405, z: 6.4, ry: Math.PI / 2, seed: 1, bx: -17.44, bz: 6.4, bw: 0.05, bd: 1.5 },
    { x: -11.1, z: 19.96, ry: Math.PI, seed: 3, bx: -11.1, bz: 20.08, bw: 1.5, bd: 0.05 },
    // 2026-12-19: 화보 포스터 4종 중 향수(seed 0 = poster_perfume)가 어디에도 걸리지 않아 남쪽 벽 동측(서측과 대칭)에 건다
    { x: 11.1, z: 19.96, ry: Math.PI, seed: 0, bx: 11.1, bz: 20.08, bw: 1.5, bd: 0.05 },
  ];
  for (const q of posters) {
    addBox(scene, q.bw, 2.1, q.bd, M.charcoal, q.bx, 2.0, q.bz, { receive: false });
    const p = plane(1.4, 2.0, new THREE.MeshStandardMaterial({ map: TEX.posterPhotoTex(q.seed), roughness: 0.8 }), { ry: q.ry, receive: false });
    p.position.set(q.x, 2.0, q.z);
    scene.add(p);
  }
}


/* ================= 벽 마감 ================= */
function buildWallTrim(scene, M, F, gy) {
  const H = F.h2;
  const panelH = 0.95;
  // d38: 동쪽 벽은 1F 화장실 블록 자리(1F 높이)를 비우고 구간으로 나눠 붙인다
  const RB1 = REST_BLOCKS['1F'];
  const eastSpans = [
    [F.z1, RB1.z1 - 0.14],
    [RB1.az2 + 0.14, F.z2],
  ].filter(([a, b]) => b - a > 0.4);
  const walls = [
    { axis: 'x', at: F.z1, from: F.x1, to: F.x2, n: 1 },              // 북
    { axis: 'x', at: F.z2, from: F.x1, to: L.door.x1, n: -1 },        // 남(좌)
    { axis: 'x', at: F.z2, from: L.door.x2, to: F.x2, n: -1 },        // 남(우)
    { axis: 'z', at: F.x1, from: F.z1, to: F.z2, n: 1 },              // 서
    ...eastSpans.map(([a, b]) => ({ axis: 'z', at: F.x2, from: a, to: b, n: -1 })),  // 동(화장실 블록 비움)
  ];
  for (const w of walls) {
    const len = Math.abs(w.to - w.from);
    if (len < 0.4) continue;
    const off = 0.055 * w.n;
    // 2027-01-01 (MGD-ELEVATOR-CLIP-001): 서벽은 엘리베이터 카 개구부(ELEV_OPEN z)를 비운다 —
    //   연속 띠(웨인스코트·황동 리빌·상단 몰딩)는 [from, EZ1] / [EZ2, to] 두 토막으로 나눠 붙인다.
    const isWest = w.axis === 'z' && w.at === F.x1;
    const bands = isWest ? [[w.from, ELEV_OPEN.z1], [ELEV_OPEN.z2, w.to]] : [[w.from, w.to]];
    const placeSpan = (thick, y, h, mat, extra, a, b) => {
      const sl = Math.abs(b - a);
      if (sl < 0.05) return;
      const sc = (a + b) / 2;
      if (w.axis === 'x') addBox(scene, sl, h, thick, mat, sc, y, w.at + off + extra * w.n, { receive: false });
      else addBox(scene, thick, h, sl, mat, w.at + off + extra * w.n, y, sc, { receive: false });
    };
    for (const [a, b] of bands) {
      // Phase A — 공용 로비·복도 웨인스코트: 딥그린 락커 + 황동 리빌(크림 벽·골드 몰딩과 3색 통일)
      placeSpan(0.07, panelH / 2, panelH, M.deepGreen, 0, a, b);
      // 황동 리빌
      placeSpan(0.085, panelH + 0.03, 0.035, M.brass, 0, a, b);
      // 상단 몰딩
      placeSpan(0.12, H - 0.42, 0.14, M.cream, 0, a, b);
      placeSpan(0.14, H - 0.5, 0.03, M.brassDim, 0, a, b);
    }
    // 웨인스코트 세로 황동 조인트 — 서벽 개구부 안(t ∈ ELEV_OPEN)이면 세우지 않는다
    const step = 2.6;
    const n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const t = w.from + ((w.to - w.from) * i) / n;
      if (isWest && t >= ELEV_OPEN.z1 && t <= ELEV_OPEN.z2) continue;
      if (w.axis === 'x') addBox(scene, 0.035, panelH, 0.09, M.brass, t, panelH / 2, w.at + off, { receive: false });
      else addBox(scene, 0.09, panelH, 0.035, M.brass, w.at + off, panelH / 2, t, { receive: false });
    }
    // 플루티드 필라스터 (벽면 리듬) — 서벽 개구부 안 필라스터(황동 베이스 포함)는 세우지 않는다
    const pn = Math.max(1, Math.round(len / 6.2));
    for (let i = 1; i < pn; i++) {
      const t = w.from + ((w.to - w.from) * i) / pn;
      if (isWest && t >= ELEV_OPEN.z1 && t <= ELEV_OPEN.z2) continue;
      if (w.axis === 'x') {
        addBox(scene, 0.62, H - 0.6, 0.1, M.wallPanel, t, (H - 0.6) / 2, w.at + off + 0.03 * w.n, { receive: false });
        addBox(scene, 0.7, 0.1, 0.14, M.brassDim, t, 0.06, w.at + off, { receive: false });
      } else {
        addBox(scene, 0.1, H - 0.6, 0.62, M.wallPanel, w.at + off + 0.03 * w.n, (H - 0.6) / 2, t, { receive: false });
        addBox(scene, 0.14, 0.1, 0.7, M.brassDim, w.at + off, 0.06, t, { receive: false });
      }
    }
  }
}

/* ================= 천장 코퍼 · 다운라이트 ================= */
function buildCeilingDetail(scene, M, F, gy) {
  const sx1 = F.x1 + 1.0, sx2 = F.x2 - 1.0;
  const sz1 = F.z1 + 1.0, sz2 = F.z2 - 1.0;
  const A = L.atrium;
  // 2F 슬래브가 열린 로비(z > slabZMax) 위에는 1F 천장 부속(다운라이트·격자)을 두지 않는다
  //   에스컬레이터 개구부는 CEIL_HOLES(서·동 STAIRS + 아트리움) 기준으로 비운다 — 동쪽 유닛이 x 15.2~17.2 로 이동
  const blocked = (x, z) =>
    z > F.slabZMax - 0.1 ||
    (x > A.x1 - 0.6 && x < A.x2 + 0.6 && z > A.z1 - 0.6 && z < A.z2 + 0.6) ||
    CEIL_HOLES.some((h) => x > h.x1 - 0.4 && x < h.x2 + 0.4 && z > h.z1 - 0.4 && z < h.z2 + 0.4);
  // 다운라이트 (작은 원형 발광 + 주변 링)
  const discGeo = new THREE.CircleGeometry(0.085, 14);
  const ringGeo = new THREE.RingGeometry(0.10, 0.135, 18);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xcbb287, roughness: 0.35, metalness: 0.9, side: THREE.DoubleSide });
  const stepX = 2.55, stepZ = 2.55;
  for (let x = sx1; x <= sx2 + 0.001; x += stepX) {
    for (let z = sz1; z <= sz2 + 0.001; z += stepZ) {
      if (blocked(x, z)) continue;
      const d = new THREE.Mesh(discGeo, M.lightPanel);
      d.rotation.x = Math.PI / 2; d.position.set(x, gy - 0.035, z);
      scene.add(d);
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.rotation.x = Math.PI / 2; r.position.set(x, gy - 0.030, z);
      scene.add(r);
    }
  }
  // 코퍼 프레임 (천장 격자 라인) — 개구부·2F 사인 띠 위를 가로지르지 않게 구간을 나눠 배치
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 0.45, metalness: 0.6 });
  const gridHoles = CEIL_HOLES.concat([{ x1: FASCIA.x1, x2: FASCIA.x2, z1: FASCIA.z1, z2: FASCIA.z2 }, { x1: -20, x2: 20, z1: F.slabZMax, z2: F.z2 + 1 }]);
  for (let x = sx1; x <= sx2 + 0.001; x += stepX) {
    for (const [za, zb] of stripSpans('z', x, sz1, sz2, 0.08, gridHoles)) {
      addBox(scene, 0.05, 0.03, zb - za, frameMat, x, gy - 0.03, (za + zb) / 2, { cast: false, receive: false });
    }
  }
  for (let z = sz1; z <= sz2 + 0.001; z += stepZ) {
    for (const [xa, xb] of stripSpans('x', z, sx1, sx2, 0.08, gridHoles)) {
      addBox(scene, xb - xa, 0.03, 0.05, frameMat, (xa + xb) / 2, gy - 0.03, z, { cast: false, receive: false });
    }
  }
}

/* ================= 바닥 라이트 풀 ================= */
function buildLightPools(scene) {
  const tex = TEX.glowTex();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe6c0 });
  const geo = new THREE.PlaneGeometry(5.2, 5.2);
  const spots = [
    [0, 12.2], [-6.4, 12.2], [6.4, 12.2],
    [-8.0, 6.2], [-8.0, 9.4], [4.4, 5.8], [4.4, 9.2],
    [-3.0, -5.4], [-3.0, -11.0],
  ];
  for (const [x, z] of spots) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    m.renderOrder = 1;
    scene.add(m);
  }
}

/* ================= 환경광 세기 조절 ================= */
// 환경맵(IBL)이 모든 확산 재질을 밝히면 장면이 밋밋해진다.
// 금속만 반사를 온전히 받고, 천·대리석·목재는 은은하게만 받도록 낮춘다.
function tameEnvironment(scene) {
  const seen = new Set();
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
        const metal = m.metalness ?? 0;
        if (metal < 0.5) m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.18);
        else m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 1.25);
      }
    }
  });
}


/* ================= 고급 집기 · 그린 · 아트 ================= */
function buildLuxuryFillers(scene, W, M) {
  // 대형 화분 + 관엽식물 — 정문 진입 동선을 비키게 벽 가장자리로만 둔다
  // Phase A: 에스컬레이터 옆 화장실 복도(x≈12)를 가로막던 화분 3개는 뺀다 — 복도 통행을 완전히 비운다
  // 2026-12-19: 에스컬레이터 옆 좁은 복도(동쪽 x≈16.9) 화분 2개 제거 — 통로를 막던 문제
  // 2027-01-02 PR #42 — 스타터룸 1자 오픈 매장 정면(로비 가운데)을 비운다: 화분을 매장 동측 벽 모서리 옆으로 옮김.
  //   ※ 이 블록은 content() 확장 배율(EXP 1.35)을 타므로 설계 좌표 = 월드 좌표 ÷ EXP (월드 (-4.25, 14.30)).
  const plantSpots = [
    [-4.25 / EXP, 14.30 / EXP, 0.85],
  ];
  for (const [x, z, sc] of plantSpots) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.30 * sc, 0.24 * sc, 0.52 * sc, 18), M.stoneTop);
    pot.position.y = 0.26 * sc; pot.castShadow = true; pot.receiveShadow = true; g.add(pot);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.30 * sc, 0.022 * sc, 6, 22), M.brassDim);
    lip.rotation.x = Math.PI / 2; lip.position.y = 0.52 * sc; g.add(lip);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27 * sc, 0.27 * sc, 0.03, 16), M.soil);
    soil.position.y = 0.52 * sc; g.add(soil);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * sc, 0.055 * sc, 0.85 * sc, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
    trunk.position.y = 0.95 * sc; trunk.castShadow = true; g.add(trunk);
    const rnd2 = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(rnd2(0.20, 0.32) * sc, 8, 6), M.leaf);
      const a = (i / 9) * Math.PI * 2 + Math.random();
      leaf.position.set(Math.cos(a) * rnd2(0.06, 0.30) * sc, 1.5 * sc + rnd2(-0.12, 0.34) * sc, Math.sin(a) * rnd2(0.06, 0.30) * sc);
      leaf.scale.set(1, rnd2(0.7, 1.1), 1);
      leaf.castShadow = true;
      g.add(leaf);
    }
    W.addCollider(x - 0.34 * sc, x + 0.34 * sc, z - 0.34 * sc, z + 0.34 * sc, { floor: 0, tag: 'planter' });
  }

  // 벤치 (월넛 + 크림 쿠션) — 정문 통로를 막지 않게 벽 가장자리로 옮겼다
  const bench = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    addBox(g, 1.85, 0.12, 0.62, M.walnut, 0, 0.40, 0);
    addBox(g, 1.75, 0.10, 0.55, M.ivory, 0, 0.50, 0, { receive: false });
    for (const s2 of [-1, 1]) addBox(g, 0.10, 0.34, 0.52, M.brassDim, s2 * 0.80, 0.18, 0, { receive: false });
    addBox(g, 1.85, 0.04, 0.05, M.brass, 0, 0.34, 0.30, { receive: false });
    W.addCollider(x - 0.95, x + 0.95, z - 0.36, z + 0.36, { floor: 0, tag: 'bench' });
  };
  // Phase A: 1F 계단 옆 RESTROOM 복도 한가운데 떠 있던 벤치(11.9, 8.0) 제거 — 통로를 가로막았다

  // 월 아트 (골드 프레임 + 추상 캔버스)
  const art = (x, y, z, ry, seed) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
    addBox(g, 1.55, 2.05, 0.09, M.gold, 0, 0, 0, { receive: false });
    const tex = TEX.posterPhotoTex(seed);
    const canvas = plane(1.36, 1.86, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }), { receive: false });
    canvas.position.z = 0.055;
    g.add(canvas);
    addBox(g, 1.62, 0.05, 0.16, M.brassDim, 0, -1.06, 0.02, { receive: false });
  };
  // 필라스터는 z=-9,-3,3,9 에 서므로 액자는 그 사이 빈 벽면에만 건다
  art(12.92, 2.15, 11.6, -Math.PI / 2, 2);
  // 서벽 액자는 부티크(bo_lum·bo_botan·bo_chic)가 벽을 차지해 안에서 보이지 않는다 — 제거

  // (허공에 뜬 액자·화장실 벽을 뚫던 아트월/층안내판은 제거 — 벽면에 붙은 것만 남긴다)
  // 2027-01-02 PR #45 — 서벽 층 안내 디렉토리(구 FLOOR GUIDE 7개 층 · x -17.47, z 11.6) 제거:
  //   해금 전 층 이름을 미리 알려 주지 않는다. 층 안내 표지는 전 층 해금 후 인테리어로 다시 추가 예정.

  // 입구 중앙 마네킹 단상은 제거 — 정문 동선·시야를 비운다
}

function buildMannequinPodium(scene, W, M, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  // 3단 원형 대리석 단상 + 황동 링
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.18, 0.16, 36), M.stoneTop);
  b1.position.y = 0.08; b1.castShadow = true; b1.receiveShadow = true; g.add(b1);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.06, 0.16, 36), M.marblePlain);
  b2.position.y = 0.24; b2.castShadow = true; g.add(b2);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.025, 6, 40), M.brass);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.32; g.add(ring);
  // 단상 위 마네킹 2구 (서로 다른 방향)
  const m1 = makeMannequin(M);
  m1.position.set(-0.34, 0.32, 0.10); m1.rotation.y = 0.34; g.add(m1);
  const m2 = makeMannequin(M, 'gown');
  m2.position.set(0.40, 0.32, -0.12); m2.rotation.y = -2.5; m2.scale.setScalar(0.98); g.add(m2);
  W.addCollider(x - 1.16, x + 1.16, z - 1.16, z + 1.16, { floor: 0, tag: 'podium' });
  // 단상 사인 — 바닥에 눕힌 작은 황동 명판
  const pl = signPlane(1.1, 0.14, 'MANNEQUIN', '1F LUXURY', { tone: 'light', glow: 0.2, px: 512 });
  pl.position.set(0, 0.335, 0.98);
  pl.rotation.x = -Math.PI / 2;
  g.add(pl);
  return g;
}

/* ================= 조명 ================= */
function buildLighting(scene, W, M) {
  // 얕고 따뜻한 실내광 — 밝기보다 대비와 깊이를 살린다
  const hemi = new THREE.HemisphereLight(0xb9cddc, 0x2e2418, 0.26);
  scene.add(hemi);
  W.hemi = hemi;
  // 실내 기본광 — 너무 어두워 매장이 갈색으로 죽던 문제(제보 26) 완화. 저사양 모드 밝기 보정(game.js applyLowSpecVisuals)이 참조한다
  W.indoorAmb = new THREE.AmbientLight(0xffeed6, 0.19);
  scene.add(W.indoorAmb);
  W.outdoorAmb = new THREE.AmbientLight(0xfff2e0, 0.42);
  scene.add(W.outdoorAmb);

  const sun = new THREE.DirectionalLight(0xffdfb4, 0.75);
  sun.position.set(9, 16, 24);
  sun.target.position.set(0, 0, 2);
  sun.castShadow = true;
  // P1 최적화(2026-12-31): 1024 → 512 — 그림자 맵 텍셀을 키워(≈10cm) 그림자 패스 필레이트·메모리를 절감.
  //   Phase A(성능·떨림 방지): 2048 → 1024 로 줄이고 그림자 범위도 건물+광장에 맞게 조여 texel 밀도를 유지.
  //   광원·타겟은 고정 좌표(카메라 추적 없음) — 그림자 경계가 매 프레임 흔들리지 않는다.
  sun.shadow.mapSize.set(512, 512);
  sun.position.set(24, 46, 62);
  sun.target.position.set(0, 0, 2);
  sun.shadow.camera.left = -27; sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -32;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 170;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.045;   // 천장·벽 줄무늬(섀도우 아크네)·접촉면 떨림 억제
  sun.shadow.radius = 2;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun); scene.add(sun.target);
  W.sun = sun;

  // 로비 다운라이트 풀
  const down = (x, z, color = 0xffe7c2, intensity = 12, dist = 11) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, 3.35, z);
    l.userData.max = intensity;   // 존 조명 on/off 시 복원할 기준값 (없으면 intensity가 undefined가 된다)
    scene.add(l);
    return l;
  };
  const add = (zone, l) => { (W.lights[zone] = W.lights[zone] || []).push(l); return l; };
  add('lobby', down(0, 12.2, 0xffe9c6, 3.2, 13));
  add('lobby', down(-6.4, 12.2, 0xffe6bd, 2.4, 10));
  add('lobby', down(6.4, 12.2, 0xffe6bd, 2.4, 10));
  // 1F 뷰티관(서벽 부티크 3) · 명품관(동측 플래그십 + 북 갤러리 3)
  add('starter', down(-8.6, 10.6, 0xffe4bb, 4.0, 13));
  add('starter', down(-8.6, 2.2, 0xffe4bb, 4.0, 13));
  add('starter', down(-8.6, -6.6, 0xffe4bb, 3.8, 13));
  add('fashion', down(5.6, 5.4, 0xffe2b8, 4.0, 13));
  add('fashion', down(-4.0, -10.4, 0xffe2b8, 6.4, 14));
  add('fashion', down(4.2, -10.4, 0xffe2b8, 6.4, 14));
  add('fashion', down(9.6, -10.4, 0xffe2b8, 5.6, 12));
  add('food', down(-3.0, -5.4, 0xffe6c2, 6.0, 15));
  add('food', down(-9.2, -2.2, 0xffe6c2, 4.0, 12));

  // 상단 코브에서 떨어지는 부드러운 확산광
  const wash = new THREE.SpotLight(0xfff0d4, 5.2, 26, Math.PI * 0.42, 0.9, 1.6);
  wash.position.set(0, 3.9, 11.0);
  wash.target.position.set(0, 0, 6.0);
  scene.add(wash); scene.add(wash.target);

  // 2F 조명 (해금 시 점등)
  const f2 = [];
  for (const [x, z] of [[-7, -6], [6, -6], [-7, -12], [6, -12]]) {
    const l = new THREE.PointLight(0xffe8c8, 4, 12, 2);
    l.position.set(x, 7.0, z);
    l.userData.max = 10;
    scene.add(l);
    f2.push(l);
  }
  W.lights.floor2 = f2;
  const cove2 = M.cove.clone();
  W.lights.floor2Cove = cove2;
  for (const x of [-9, -3, 3, 9]) {
    // 아트리움 개구부 위를 가로지르지 않게 구간을 나눠 배치 (x ±3 이 개구부 안을 지나던 문제)
    for (const [za, zb] of stripSpans('z', x, -13.4, 0.6, 0.1, [CEIL_HOLES[0]])) addBox(scene, 0.1, 0.06, zb - za, cove2, x, 7.55, (za + zb) / 2, { cast: false, receive: false });
  }

  W.zoneCove = {};
  // 바닥 라이트 풀 (다운라이트가 대리석에 떨어지는 느낌)
  buildLightPools(scene);
}

/* ================= 계단 · 2F ================= */
function buildShaft(scene, W, M) {
  const F = L.floor;
  const f2h = W.floor2Decor || scene;   // 2F 내부 마감(잠금 시 숨김)
  W.floor2Gate = [];
  // ── 서·동 에스컬레이터 웰 — MGD-ESCALATOR-TWIN-001: 베이지 측벽·원통 유리·상단 빈 헤더 판자 제거
  //    (외형은 buildEscalatorLux 의 럭셔리 유리형 4대가 그리고, 여기서는 웰 경계 콜라이더만 세운다)
  for (const S of STAIRS) {
    // 웰 측면 콜라이더 — 층을 지정하지 않으면 B1·B2·3F~5F 격자에도 '보이지 않는 벽'이 생긴다 → 1F·2F 에만 건다
    //   2027-01-02: escShaft 표식 — B1·2F 에스컬레이터가 모두 숨겨진 동안엔 이 벽도 꺼서 덮인 바닥을 자유롭게 걷는다
    for (const wx of [S.x1 - 0.09, S.x2 + 0.09]) {
      W.addCollider(wx - 0.10, wx + 0.10, S.z1 - 0.1, S.z2, { floor: 0, tag: 'wall' }).escShaft = true;
      W.addCollider(wx - 0.10, wx + 0.10, S.z1 - 0.1, S.z2, { floor: 1, tag: 'wall' }).escShaft = true;
    }
    // 2F 잠금 게이트 — 2F 계약 전에는 램프 입구를 완전히 막는다 (계약하면 비활성)
    W.floor2Gate.push(
      W.addCollider(S.x1 - 0.02, S.x2 + 0.02, S.z2 - 0.16, S.z2 + 0.16, { floor: 0, tag: 'floor2-gate' }),
      W.addCollider(S.x1, S.x2, S.z1 - 0.02, S.z1 + 0.22, { floor: 1, tag: 'floor2-gate' }),
    );
    // 상단 빈 베이지 헤더 판자·황동 띠(구 1191~1194행) 제거 · 2F 승강구 간판은 buildEscalatorLux 로 통합
  }

  // 2F 슬래브 — 중앙 아트리움(보이드)을 비워 둔다
  const A = L.atrium;
  const slabPiece = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, M.floor2, { rx: -Math.PI / 2 });
    p.position.set((x1 + x2) / 2, F.h1 + 0.02, (z1 + z2) / 2);
    p.receiveShadow = true;
    f2h.add(p);
    // 슬래브 두께
    addBox(f2h, x2 - x1, 0.22, 0.1, M.cream, (x1 + x2) / 2, F.h1 - 0.1, z1 + 0.05, { receive: false });
    addBox(f2h, 0.1, 0.22, z2 - z1, M.cream, x1 + 0.05, F.h1 - 0.1, (z1 + z2) / 2, { receive: false });
  };
  slabPiece(F.x1, A.x1, F.z1, F.slabZMax);
  slabPiece(A.x2, F.x2, F.z1, F.slabZMax);
  slabPiece(A.x1, A.x2, F.z1, A.z1);
  slabPiece(A.x1, A.x2, A.z2, F.slabZMax);
  buildAtrium(scene, W, M, A);
  // 1F 탑뷰에서 위를 가리는 2F 슬래브는 따로 기억해 두었다가 숨긴다
  W.topBlockers = W.topBlockers || [];
  scene.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && Math.abs(o.rotation.x + Math.PI / 2) < 0.01 && Math.abs(o.position.y - (F.h1 + 0.02)) < 0.03) W.topBlockers.push(o);
  });
  // 슬래브 하단 마감
  addBox(f2h, F.x2 - F.x1, 0.18, 0.14, M.cream, 0, F.h1 - 0.09, F.slabZMax - 0.07, { receive: false });

  // ── 2F 난간 — 슬래브 앞 가장자리를 따라, 두 에스컬레이터 승강구만 비운다
  const railRun = (xa, xb) => {
    if (xb - xa < 0.3) return;
    const c = (xa + xb) / 2, len = xb - xa;
    addBox(f2h, len, 0.06, 0.06, M.brassDim, c, F.h1 + 1.02, F.slabZMax - 0.05, { receive: false });
    const g = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.03), M.glass);
    g.position.set(c, F.h1 + 0.5, F.slabZMax - 0.05);
    f2h.add(g);
    for (let x = xa + 0.2; x <= xb - 0.1; x += 1.1) {
      addBox(f2h, 0.04, 1.0, 0.04, M.brassDim, x, F.h1 + 0.5, F.slabZMax - 0.05, { receive: false, cast: false });
    }
    W.addCollider(xa, xb, F.slabZMax - 0.12, F.slabZMax + 0.02, { floor: 1, tag: 'railing' });
  };
  const [SL, SR] = STAIRS;
  railRun(F.x1 + 0.1, SL.x1 - 0.1);
  railRun(SL.x2 + 0.1, SR.x1 - 0.1);
  railRun(SR.x2 + 0.1, F.x2 - 0.1);

  // 2F 천장 — 중앙 아트리움 자리를 비워 둔다. 이 구멍이 있어야 1F부터 5F까지 보이드가 이어진다(제보 24).
  const ceil2Parts = [];
  const c2add = (x1, x2, z1, z2) => {
    if (x2 - x1 < 0.05 || z2 - z1 < 0.05) return;
    const p = plane(x2 - x1, z2 - z1, M.ceiling2, { rx: Math.PI / 2, receive: false });
    p.position.set((x1 + x2) / 2, F.h2, (z1 + z2) / 2);
    f2h.add(p);
    ceil2Parts.push(p);
  };
  c2add(F.x1, A.x1, F.z1, F.slabZMax);
  c2add(A.x2, F.x2, F.z1, F.slabZMax);
  c2add(A.x1, A.x2, F.z1, A.z1);
  c2add(A.x1, A.x2, A.z2, F.slabZMax);
  // 2F 남쪽 천장 (보이드 위) — 이 띠가 빠져 있어서 2F에서 위를 올려다보면 하늘이 뚫려 보였다
  const c2s = plane(F.x2 - F.x1, F.z2 - F.slabZMax, M.ceiling2, { rx: Math.PI / 2, receive: false });
  c2s.position.set(0, F.h2, (F.slabZMax + F.z2) / 2);
  f2h.add(c2s);
  W.ceil2F = (W.ceil2F || []).concat(ceil2Parts, [c2s]);
  for (const x of [-13, -5, 5, 13]) addBox(f2h, 0.1, 0.06, F.z2 - F.slabZMax - 1.4, M.cove, x, F.h2 - 0.16, (F.slabZMax + F.z2) / 2, { cast: false, receive: false });
  // Phase A: 1F 천장 라인 조명과 겹쳐 있던 옛 중앙 '2F FASHION / FASHION HALL' 간판·아치 잔재 제거.
  //   (지금은 양옆 에스컬레이터 입구 헤더에 '2F FASHION ↑ ESCALATOR' 사인이 따로 있다)
}

/* ================= 중앙 아트리움 ================= */
function buildAtrium(scene, W, M, A) {
  const y2 = L.floor.h1;
  const host = W.floor2Decor || scene;   // 2F 난간 — 2F 잠금 시 숨김
  const cx = (A.x1 + A.x2) / 2, cz = (A.z1 + A.z2) / 2;
  // 2F 난간 (유리 + 황동 핸드레일) — 네 면
  const rail = (x1, x2, z1, z2, axis) => {
    const w = x2 - x1, d = z2 - z1;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.04), 0.92, Math.max(d, 0.04)), M.glass);
    glass.position.set((x1 + x2) / 2, y2 + 0.5, (z1 + z2) / 2);
    host.add(glass);
    const len = axis === 'x' ? w : d;
    addBox(host, axis === 'x' ? len : 0.07, 0.06, axis === 'x' ? 0.07 : len, M.brassDim, (x1 + x2) / 2, y2 + 0.98, (z1 + z2) / 2, { receive: false });
    addBox(host, axis === 'x' ? len : 0.05, 0.05, axis === 'x' ? 0.05 : len, M.cove, (x1 + x2) / 2, y2 + 0.96, (z1 + z2) / 2, { cast: false, receive: false });
    W.addCollider(x1 - 0.04, x2 + 0.04, z1 - 0.04, z2 + 0.04, { floor: 1, tag: 'atrium-rail' });
  };
  // d33: 2F 난간은 아트리움 개구부 둘레에 두른다.
  rail(A.x1, A.x2, A.z1 - 0.06, A.z1, 'x');
  rail(A.x1, A.x2, A.z2, A.z2 + 0.06, 'x');
  rail(A.x1 - 0.06, A.x1, A.z1, A.z2, 'z');
  rail(A.x2, A.x2 + 0.06, A.z1, A.z2, 'z');
  // 1F 바닥 대리석 인레이 (원형 문양 + 황동 링)
  const inlay = new THREE.Mesh(new THREE.CircleGeometry(4.3, 48), new THREE.MeshPhysicalMaterial({ color: 0xfbf7ef, roughness: 0.12, clearcoat: 0.8, envMapIntensity: 1.2 }));
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.set(cx, 0.022, cz);
  scene.add(inlay);
  for (const [r, t] of [[4.3, 0.06], [3.1, 0.045], [1.7, 0.04]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 64), M.brass);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.03, cz);
    scene.add(ring);
  }
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.85, 8), new THREE.MeshPhysicalMaterial({ color: 0x2b2b30, roughness: 0.2, metalness: 0.3, clearcoat: 0.7 }));
  star.rotation.x = -Math.PI / 2; star.position.set(cx, 0.031, cz);
  scene.add(star);
  // MGD-1F-RENEWAL-001 시안 A — 기존 '매달린 은빛 모빌(시즌 오브제)' 자리에 상시 천장형 골드 샹들리에 1개
  buildAtriumChandelier(scene, W, M, A);
  const glow = new THREE.PointLight(0xfff3dd, 12, 14, 2);
  glow.position.set(cx, 6.0, cz);
  scene.add(glow);
  W.atrium = { x1: A.x1, x2: A.x2, z1: A.z1, z2: A.z2, cx, cz };
}

/* ================= 중앙 아트리움 천장형 골드 샹들리에 (시안 A) =================
   · 5F 천장(y 18.78) 캐노피 → 아트리움 상단(y 7.6)까지 긴 골드 스템으로 내려와, 로비에서 올려다보이는
     아트리움 개구부(y 5.6~7.6)에 3단 황동 링·촛불 전구·드롭을 매단다.
   · 황동 링 3개(Torus)·스템(Cylinder)·은은한 발광(halo) 외의 암·촛대·전구·드롭은 addBox 조각으로 쌓고
     mergeStaticGroup 으로 재질별 1메시로 병합 → draw call 4(gold·goldDim·bulb·halo). 콜라이더 없음(공중). */
function buildAtriumChandelier(scene, W, M, A) {
  const cx = (A.x1 + A.x2) / 2, cz = (A.z1 + A.z2) / 2;
  const g = new THREE.Group(); g.name = 'atrium-chandelier-gold'; g.position.set(cx, 0, cz); scene.add(g);
  const gold = new THREE.MeshStandardMaterial({ name: 'f1-chandelier-gold', color: 0xd8b055, roughness: 0.32, metalness: 0.92, envMapIntensity: 1.15 });
  const goldDim = new THREE.MeshStandardMaterial({ name: 'f1-chandelier-gold-dim', color: 0xb8933f, roughness: 0.44, metalness: 0.85, envMapIntensity: 0.95 });
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffedc2 });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.22, depthWrite: false });
  const opt = { cast: false, receive: false };
  const CEIL_Y = 18.78, CROWN_Y = 7.62;
  // 3단 황동 링 (위 0.74 → 아래 1.68)
  for (const [r, tube, y] of [[0.74, 0.05, 7.40], [1.20, 0.06, 6.84], [1.68, 0.075, 6.20]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 48), gold);
    ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.castShadow = false; ring.receiveShadow = false;
    g.add(ring);
  }
  // 5F 천장 캐노피 → 아트리움 상단까지 내려오는 긴 골드 스템(케이블)
  const stemLen = CEIL_Y - CROWN_Y;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, stemLen, 8), goldDim);
  stem.position.y = CROWN_Y + stemLen / 2; stem.castShadow = false; stem.receiveShadow = false; g.add(stem);
  addBox(g, 0.62, 0.06, 0.62, gold, 0, CEIL_Y, 0, opt);
  addBox(g, 0.28, 0.12, 0.28, goldDim, 0, CEIL_Y - 0.08, 0, opt);
  // 상단 크라운 + 링 연결 스트럿
  addBox(g, 0.46, 0.14, 0.46, goldDim, 0, CROWN_Y - 0.04, 0, opt);
  addBox(g, 0.30, 0.10, 0.30, gold, 0, CROWN_Y - 0.16, 0, opt);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    addBox(g, 0.034, 7.40 - 6.84, 0.034, goldDim, cs * 0.96, (7.40 + 6.84) / 2, sn * 0.96, opt);
    addBox(g, 0.04, 6.84 - 6.20, 0.04, goldDim, cs * 1.44, (6.84 + 6.20) / 2, sn * 1.44, opt);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    addBox(g, 0.04, CROWN_Y - 0.14 - 7.40, 0.04, goldDim, cs * 0.74, (CROWN_Y - 0.14 + 7.40) / 2, sn * 0.74, opt);
  }
  // 방사형 암 12개 + 촛불 전구(하단 링 위) — 가는 박스 조각
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    addBox(g, 1.30, 0.032, 0.038, goldDim, cs * 0.86, 6.30, sn * 0.86, { ...opt, ry: -a });
    addBox(g, 0.07, 0.05, 0.07, gold, cs * 1.68, 6.28, sn * 1.68, opt);
    addBox(g, 0.045, 0.13, 0.045, goldDim, cs * 1.68, 6.38, sn * 1.68, opt);
    addBox(g, 0.065, 0.09, 0.065, bulb, cs * 1.68, 6.50, sn * 1.68, opt);
    if (i % 3 === 0) {
      addBox(g, 0.06, 0.05, 0.06, gold, cs * 1.20, 6.92, sn * 1.20, opt);
      addBox(g, 0.04, 0.11, 0.04, goldDim, cs * 1.20, 7.00, sn * 1.20, opt);
      addBox(g, 0.055, 0.08, 0.055, bulb, cs * 1.20, 7.09, sn * 1.20, opt);
    }
  }
  // 드롭 (하단 링 아래) — 밝은 발광 화이트박스
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    const len = 0.14 + (i % 3) * 0.08;
    addBox(g, 0.034, len, 0.034, bulb, cs * 1.58, 6.03 - len / 2, sn * 1.58, opt);
  }
  // 중앙 피니얼 + 바닥 드롭
  addBox(g, 0.16, 0.30, 0.16, gold, 0, 6.00, 0, opt);
  addBox(g, 0.08, 0.44, 0.08, goldDim, 0, 5.64, 0, opt);
  addBox(g, 0.11, 0.14, 0.11, bulb, 0, 5.80, 0, opt);
  // 은은한 중심 발광 (투명 → 병합 제외, draw call 1)
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.30, 12, 10), haloMat);
  halo.position.y = 6.3; g.add(halo);
  // 나머지 조각은 재질별 1메시로 병합 → draw call 4 (gold·goldDim·bulb·halo)
  mergeStaticGroup(g, { skip: new Set([halo]) });
  for (const m of g.children) if (m.isMesh) m.name = 'atrium-chandelier-merged';
  W.atriumChandelier = g;
  return g;
}

function buildStairs(scene, W, M) {
  /* 1F↔2F 에스컬레이터 2대 — 외형(프레임·유리·골드 핸드레일·디딤판·LED)은 buildEscalatorLux 가 그린다.
     여기는 통행 콜라이더만 세운다(MGD-ESCALATOR-TWIN-001).
     · 서쪽 x -15~-13 = 2F→1F▼ · 동쪽 x 15.2~17.2 = 1F→2F▲ (옛 B1 웰 밖, 1F 바닥 위로 이동 · 새 바닥 구멍 0)
     · 동쪽 유닛은 아래에 B1 웰이 없어 1F(floor 0)에서 램프 몸체를 직접 막는다 — 남쪽 입구(z2) 0.65m 만 연다. */
  for (const S of STAIRS) {
    for (const sx of [S.x1, S.x2]) {
      W.addCollider(sx - 0.15, sx + 0.15, S.z1, S.z2, { floor: 0, tag: 'escalator-side' });
      W.addCollider(sx - 0.15, sx + 0.15, S.z1, S.z2, { floor: 1, tag: 'escalator-side' });
    }
    const overB1Well = B1_STAIRS.some((b) => Math.abs(b.x1 - S.x1) < 0.05 && Math.abs(b.x2 - S.x2) < 0.05);
    if (!overB1Well && S.top === 'z1') {
      W.addCollider(S.x1, S.x2, S.z1, S.z2 - 0.65, { floor: 0, tag: 'escalator-ramp' });
    }
  }
}

/* ================= 1F ↔ B1 푸드홀 에스컬레이터 (통행 콜라이더) =================
   MGD-ESCALATOR-TWIN-001: 외형은 buildEscalatorLux 가 그리고, 여기서는 웰 콜라이더만 세운다.
   · 서쪽 웰(x -15~-13) = B1→1F▲ (top z1, 기존 경사): 1F 입구 북쪽(z1, 0.5m) · B1 입구 남쪽(z2, 0.55m)
   · 동쪽 웰(x 13~15)  = 1F→B1▼ (top z2, 경사 반대): 1F 입구 남쪽(z2, 0.5m) · B1 입구 북쪽(z1, 0.55m)
   · B1(floor -1) 웰 콜라이더 = 램프가 낮아 머리 여유 1.9m 미만인 구간(layout.js B1_ESC_OPENING.wells 단일 출처)만 막고,
     높은 구간은 에스컬레이터 아래로 통행 가능. */
function buildB1Escalator(scene, W, M) {
  for (let si = 0; si < B1_STAIRS.length; si++) {
    const S = B1_STAIRS[si];
    const well = B1_ESC_OPENING.wells[si];
    if (S.top === 'z1') {
      // 1F 입구 = 북쪽(z1) · 남쪽(z2) 끝은 1F↔2F 램프 승강구와 겹치도록 0.65m 열어 둔다
      W.addCollider(S.x1, S.x2, S.z1 + 0.5, S.z2 - 0.65, { floor: 0, tag: 'b1-stair-hole' });
      W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z1 - 0.05, S.z1 + 0.5, { floor: 0, tag: 'b1-stair-edge' });
      W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z1 - 0.05, S.z1 + 0.5, { floor: 0, tag: 'b1-stair-edge' });
      W.addCollider(well.x1, well.x2, well.z1, well.z2, { floor: -1, tag: 'b1-stair-hole' });
      W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z2 - 0.55, S.z2 + 0.05, { floor: -1, tag: 'b1-stair-edge' });
      W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z2 - 0.55, S.z2 + 0.05, { floor: -1, tag: 'b1-stair-edge' });
    } else {
      // 1F 입구 = 남쪽(z2, 쌍둥이 승강구) · 북쪽(z1) 끝은 4m 낙하구라 1F 에서 완전히 막는다
      W.addCollider(S.x1, S.x2, S.z1 - 0.05, S.z2 - 0.5, { floor: 0, tag: 'b1-stair-hole' });
      W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z2 - 0.5, S.z2 + 0.05, { floor: 0, tag: 'b1-stair-edge' });
      W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z2 - 0.5, S.z2 + 0.05, { floor: 0, tag: 'b1-stair-edge' });
      W.addCollider(well.x1, well.x2, well.z1, well.z2, { floor: -1, tag: 'b1-stair-hole' });
      W.addCollider(S.x1 - 0.05, S.x1 + 0.42, S.z1 - 0.05, S.z1 + 0.55, { floor: -1, tag: 'b1-stair-edge' });
      W.addCollider(S.x2 - 0.42, S.x2 + 0.05, S.z1 - 0.05, S.z1 + 0.55, { floor: -1, tag: 'b1-stair-edge' });
    }
  }
}

/* ================= 럭셔리 유리 에스컬레이터 (A안 · MGD-ESCALATOR-TWIN-001) =================
   B1~2F 4대 통일(3F~5F 신설 없음). 베이지 측벽·딥그린 패널·황동 띠·구불거리는 노란 봉이 들어 있던 실사형 GLB(escalator-realistic)와
   옛 코드 메쉬(트레드 30개씩·패널·데크)를 코드 제작 럭셔리 유리형으로 교체한다.
   · 다크차콜 무광 프레임(스커트·트러스 데크·난간 포스트·웰 플린지) · 투명 유리 난간(alpha) · 샴페인골드 핸드레일·노징
   · 다크 메탈 디딤판 · 따뜻한 발밑 LED 스트립(발광 재질 · 추가 조명 객체 0) · 샴페인 스톤 착지판
   · 재질별 InstancedMesh 1개(단위 박스 1개를 인스턴스 행렬로 스케일) — 4대 합계 draw call 6 · 텍스처 0 → VRAM 1MB 미만
   · 1F 바닥 개구부(웰) 둘레 유리 난간: 서쪽 웰 양옆 / 동쪽 웰 양옆 + 북쪽 낙하구(남쪽은 B1▼ 승강구로 열림)
   · 간판 8개(유닛별 1F 쪽 1 + 반대층 1): 승차구 ▲ UP/TO 2F · ▼ DOWN/TO B1 · ▼ DOWN/TO 1F · ▲ UP/TO 1F, 하차구 ○○ ARRIVAL · EXIT · 출구 */
function buildEscalatorLux(scene, W, M) {
  const g = new THREE.Group(); g.name = 'escalator-lux-glass'; scene.add(g);
  // 단위 박스 1개를 세트(2F · B1)별 6개 InstancedMesh 가 공유한다(지오메트리 1개 · 텍스처 0)
  //   2027-01-02 스타터룸 완전 밀폐: B1 세트(서▲B1→1F · 동▼1F→B1 · 웰 난간 · B1 간판)와
  //   2F 세트(서▼2F→1F · 동▲1F→2F · 2F 간판)를 분리해, 잠긴 층의 에스컬레이터는 통째로 숨긴다.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const frameMat = new THREE.MeshStandardMaterial({ name: 'esc-lux-frame', color: 0x24242a, roughness: 0.86, metalness: 0.22, envMapIntensity: 0.6 });
  const glassMat = new THREE.MeshPhysicalMaterial({ name: 'esc-lux-glass', color: 0xdcf0ee, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.0 });   // FrontSide — 박스 양면 모두 그려지고 DoubleSide 2패스(드로우콜 +1)를 피한다
  const goldMat = new THREE.MeshStandardMaterial({ name: 'esc-lux-champagne', color: 0xd9c08a, roughness: 0.28, metalness: 0.92, envMapIntensity: 1.15 });
  const treadMat = new THREE.MeshStandardMaterial({ name: 'esc-lux-tread', color: 0x34343c, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.7 });
  const ledMat = new THREE.MeshStandardMaterial({ name: 'esc-lux-led', color: 0xffe4bc, emissive: 0xffb469, emissiveIntensity: 1.3, roughness: 0.5 });
  const landingMat = new THREE.MeshStandardMaterial({ name: 'esc-lux-landing', color: 0xcfc5b2, roughness: 0.36, metalness: 0.28, envMapIntensity: 0.8 });
  W.escLedMat = ledMat;
  const matOf = { frame: frameMat, glass: glassMat, gold: goldMat, tread: treadMat, led: ledMat, landing: landingMat };
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpM = new THREE.Matrix4(), tmpE = new THREE.Euler();
  const STEPS = 24;
  const allInst = {};
  const sets = {};

  /* 세트 1개(2F 또는 B1) — 유닛별 프레임·유리·골드 핸드레일·LED·디딤판·착지판 + 간판 + (B1)웰 난간 */
  const buildSet = (name, units, withGuards) => {
    const setG = new THREE.Group(); setG.name = name; g.add(setG);
    const lists = { frame: [], glass: [], gold: [], tread: [], led: [], landing: [] };
    // [두께 w, 높이 h, 길이 d] 단위 박스 인스턴스 — rx 로 경사 회전
    const add = (k, w, h, d, x, y, z, rx = 0) => { lists[k].push({ w, h, d, x, y, z, rx }); };
    for (const { S, isB1 } of units) {
      const cx = (S.x1 + S.x2) / 2, w = S.x2 - S.x1;
      const run = S.z2 - S.z1, rise = S.rise;
      const zc = (S.z1 + S.z2) / 2;
      const yAt = isB1 ? (z) => b1RampY(z, cx) : (z) => rampY(z);
      const yMid = (yAt(S.z1) + yAt(S.z2)) / 2;
      const ang = (S.top === 'z1' ? 1 : -1) * Math.atan2(rise, run);   // rotation.x: +z 끝이 아래로 내려가는 부호
      const Ls = Math.hypot(run, rise);
      const sideX = [S.x1 + 0.07, S.x2 - 0.07];   // 난간·스커트 중심 x (유닛 양 끝)
      for (let si = 0; si < 2; si++) {
        const sx = sideX[si], inward = si === 0 ? 1 : -1;
        add('frame', 0.14, 0.50, Ls - 0.2, sx, yMid + 0.10, zc, ang);            // 다크차콜 스커트(발판 옆 프레임)
        add('glass', 0.03, 0.84, Ls - 0.5, sx, yMid + 0.77, zc, ang);            // 투명 유리 난간
        add('gold', 0.11, 0.075, Ls - 0.15, sx, yMid + 1.225, zc, ang);          // 샴페인골드 핸드레일
        add('led', 0.05, 0.034, Ls - 0.35, sx + inward * 0.09, yMid + 0.345, zc, ang);  // 발밑 LED 스트립(스커트 안쪽)
        for (const ze of [S.z1 + 0.17, S.z2 - 0.17]) {                          // 난간 양끝 다크차콜 포스트
          add('frame', 0.13, 1.0, 0.13, sx, yAt(ze) + 0.5, ze);
        }
      }
      add('frame', w - 0.30, 0.24, Ls - 0.1, cx, yMid - 0.15, zc, ang);         // 발판 아래 트러스 데크
      // 디딤판(수평 계단) + 샴페인 노징
      const stepD = run / STEPS;
      const downDir = yAt(S.z2) < yAt(S.z1) ? 1 : -1;   // 아래로 내려가는 z 방향(2F 계단·서쪽 B1▲ = +z · 동쪽 B1▼ = -z)
      for (let i = 0; i < STEPS; i++) {
        const z = S.z1 + stepD * (i + 0.5), y = yAt(z);
        add('tread', w - 0.34, 0.055, stepD + 0.008, cx, y - 0.008, z);
        add('gold', w - 0.36, 0.02, 0.04, cx, y + 0.022, z + downDir * (stepD * 0.5 - 0.022));
      }
      // 착지판 — 위층·아래층 끝 바로 바깥 바닥 위(램프면과 겹치지 않게 바깥쪽)
      for (const e of ['z1', 'z2']) {
        const ze = S[e];
        const outer = e === 'z1' ? -0.255 : 0.255;
        add('landing', w - 0.28, 0.024, 0.49, cx, yAt(ze) + 0.014, ze + outer);
      }
    }
    // ── 1F 바닥 개구부(웰) 둘레 유리 난간 — 옛 베이지 웰 측벽·원통 유리(0.95~3.65m) 대체 (B1 웰 전용)
    //   가드 세그먼트(1.07m): 다크차콜 플린지 + 투명 유리 + 샴페인골드 캡
    const guard = (x1, x2, z1, z2) => {
      const w = x2 - x1, d = z2 - z1, alongX = w >= d;
      const len = alongX ? w : d, gx = (x1 + x2) / 2, gz = (z1 + z2) / 2;
      add('frame', alongX ? len : 0.12, 0.14, alongX ? 0.12 : len, gx, 0.07, gz);
      add('glass', alongX ? len - 0.04 : 0.035, 0.92, alongX ? 0.035 : len - 0.04, gx, 0.60, gz);
      add('gold', alongX ? len : 0.08, 0.06, alongX ? 0.08 : len, gx, 1.07, gz);
    };
    if (withGuards) {
      guard(-15.12, -15.06, 1.93, 13.5);   // 서쪽 웰 서변
      guard(-12.94, -12.88, 1.93, 13.5);   // 서쪽 웰 동변
      guard(12.88, 12.94, 2.30, 13.5);     // 동쪽 웰 서변
      guard(15.06, 15.12, 2.30, 13.5);     // 동쪽 웰 동변
      guard(12.88, 15.12, 2.24, 2.30);     // 동쪽 웰 북변(4m 낙하구) — 남쪽(z2)은 B1▼ 승강구로 열어 둔다
    }
    // ── 재질별 InstancedMesh 1개씩: frame · glass · gold · tread · led · landing = 세트당 draw call 6
    const inst = {};
    for (const k of Object.keys(matOf)) {
      const arr = lists[k];
      if (!arr.length) continue;
      const im = new THREE.InstancedMesh(unitBox, matOf[k], arr.length);
      im.name = 'esc-lux-' + name + '-' + k;
      im.castShadow = false; im.receiveShadow = (k !== 'glass' && k !== 'led');
      im.frustumCulled = false; im.userData.noMerge = true;
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        tmpP.set(it.x, it.y, it.z); tmpS.set(it.w, it.h, it.d);
        tmpQ.setFromEuler(tmpE.set(it.rx || 0, 0, 0));
        im.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS));
      }
      im.instanceMatrix.needsUpdate = true;
      setG.add(im); inst[name + '.' + k] = im; allInst[name + '.' + k] = im;
    }

    // ── 간판 — 방향별 정확 표기(승차구 = 방향·목적지 / 하차구 = ○○ ARRIVAL · EXIT · 출구)
    const addSign = (main, sub, x, y, z, faceNorth) => {
      const s = signPlane(2.1, 0.52, main, sub, { tone: 'light', plate: true, glow: 0.82 });
      s.position.set(x, y, z);
      if (faceNorth) s.rotation.y = Math.PI;
      s.material.side = THREE.FrontSide;
      setG.add(s);
      return s;
    };
    for (const { S, isB1 } of units) {
      const cx = (S.x1 + S.x2) / 2;
      if (!isB1) {
        // 1F↔2F: 위층 끝 = z1(2F, world y 4.0) · 아래층 끝 = z2(1F, y 0)
        if (S.isUp) {
          addSign('▲ UP', 'TO 2F', cx, 2.30, S.z2 + 0.06, false);                  // 1F 승차구(동쪽)
          addSign('▲ UP · 2F ARRIVAL', 'EXIT · 출구', cx, 6.20, S.z1 + 0.24, true);   // 2F 하차구
        } else {
          addSign('▼ DOWN · 1F ARRIVAL', 'EXIT · 출구', cx, 2.30, S.z2 + 0.06, false); // 1F 하차구(서쪽)
          addSign('▼ DOWN', 'TO 1F', cx, 6.20, S.z1 + 0.24, true);                 // 2F 승차구
        }
      } else if (S.top === 'z2') {
        // B1▼ 동쪽(1F→B1): 1F 끝 = z2(남) · B1 끝 = z1(북)
        addSign('▼ DOWN', 'TO B1', cx, 2.30, S.z2 + 0.06, false);                  // 1F 승차구(쌍둥이 왼쪽)
        addSign('▼ DOWN · B1 ARRIVAL', 'EXIT · 출구', cx, -0.92, S.z1 - 0.06, true);  // B1 하차구
      } else {
        // B1▲ 서쪽(B1→1F): 1F 끝 = z1(북) · B1 끝 = z2(남)
        addSign('▲ UP · 1F ARRIVAL', 'EXIT · 출구', cx, 2.30, S.z1 - 0.06, true);     // 1F 하차구
        addSign('▲ UP', 'TO 1F', cx, -0.92, S.z2 + 0.06, false);                  // B1 승차구
      }
    }
    sets[name] = setG;
    return setG;
  };
  W.escLux2F = buildSet('2F', STAIRS.map((S) => ({ S, isB1: false })), false);
  W.escLuxB1 = buildSet('B1', B1_STAIRS.map((S) => ({ S, isB1: true })), true);
  W.escalatorLuxInst = allInst;
  W.escalatorLux = g;
}

/* ================= 파티션 ================= */
function buildPartitions(scene, W, M) {
  // MGD-EXPANSION-WALL-001 — 2F 계단 입구 가벽은 expansion_walls.js 의 병합 가벽(COMING SOON)이 그린다.
  //   여기서는 기존 해제 경로(openPartition · partition-stairs 콜라이더) 호환용 파티션 레코드만 만든다(시각 메시 0 → draw call 절감).
  const mk = (cfg) => {
    const { id, axis, at, from, to, floor = 0 } = cfg;
    const p = { id, groups: [], colliders: [], open: false, moving: false, t: 0 };
    const col = W.addCollider(
      axis === 'x' ? from : at - 0.12, axis === 'x' ? to : at + 0.12,
      axis === 'x' ? at - 0.12 : from, axis === 'x' ? at + 0.12 : to,
      { floor, tag: 'partition-' + id },
    );
    p.colliders.push(col);
    W.partitions.push(p);
    return p;
  };
  for (const [i, S] of STAIRS.entries()) {
    mk({ id: 'stairs' + (i ? 'R' : 'L'), axis: 'x', at: S.z2 - 0.5, from: S.x1, to: S.x2 });
    const stairP = W.partitions.find((p) => p.id === 'stairs' + (i ? 'R' : 'L'));
    for (const c of stairP.colliders) c.floor = 0;
  }
}

/* ================= MGD-006 1F A안 — 1~4단계 가림막 · 단계 가구 =================
   좌표·치수의 유일한 출처는 layout.js F1_STAGE_BARRIERS·F1_STAGE_FURNITURE (뮤즈 v2 권위값).
   · 가림막 16개(1단계 12 · 3단계 4, 두께 0.08m) — until 단계 이상에서 철거(충돌 비활성 + 패널 제거)
     비차단 2번: 2단계 해금 시 대기 회랑 측벽·z=13.5 전면(1단계 구간)까지 전부 철거(until: 2).
   · 단계 가구 13종 — 해금 전 숨김·무충돌, 해금 시 표시 + 본체(body) AABB 만 콜라이더(접근 공간은 비충돌)
   · 1F 명품관 단계 가구 13개 전부 실사형 GLB(FURN) 로 교체 — 1차 4종 8개(향수 2·가방 3·테스터 3) + 2차 3종 5개(카운터1·쇼케이스1·2·상담1·2)
     기존 프리미티브는 GLB 로드 전/실패 폴백으로 남기고 적용 시 숨긴다(간판 frontSign 은 유지). bo_lum·bo_atelier 등 보존 자산은 건드리지 않는다.
   · MGD-1F-CLEANUP-001 (2027-01-01) — 로비 최소 정돈: 판매 기능 없는 중복 장식 매대 3개(LEATHER 카운터2·3, 결제 불가 CHECKOUT)를 layout.js 에서 빼면서
     그 GLB 매핑도 함께 정리했다(1차 계산대F 1개 · 2차 카운터 2개 빠짐). */
function buildF1Stage(scene, W, M) {
  const fg = (W.floorGroups && W.floorGroups['1F']) || scene;
  const S = { current: 1, barriers: [], furniture: [] };
  W.f1Stage = S;

  // ── 1F 경계 벽 13개(두께 0.30m · 높이 7.75m) — 시각 메시는 expansion_walls.js 가 until 배치(2·3·4)별 1메시로 병합해 그린다.
  //   (2027-01-02 PR #42 스타터룸 1자 직선 정리 — until 2는 4개: 뒤 s2-back 1자 벽 + 외곽 3면)
  //   (2027-01-02 PR #43 가운데 복도 완전 밀폐 — until 2에 s2-center 1장 추가 → until 2는 5개)
  //   (2027-01-02 PR #43 후속 정면 벽 일직선 — s2-center·s3-front·s4-front 를 전부 z 13.20~13.50 으로 당겨 남면 z=13.50 한 줄 · s3-west·s4-divider·s4-east 는 z2 13.20 연장)
  //   (2027-01-02 PR #43 2차 동쪽 끝 봉쇄 — until 4에 s4-east-cap [11.20~17.55 × 13.20~13.50] 추가 → until 4는 5개 · 로비 정면 파사드 x -4.90~17.55 한 줄)
  //   (2027-01-02 PR #51 모서리·끝단 일자 정렬 — s2-east 남단 z2 13.50→13.20 + s2-center 서단 x1 -4.60→-4.90(합집합 풋프린트·콜라이더 동일) ·
  //    s2-west-outer 를 1F 외벽 필라스터 면(x=-17.415)에 밀어 넣고(x -17.715~-17.415) · s2-back 서단 -17.30→-17.55(외벽 안쪽 면)로 확장)
  //   여기서는 해금 단계별 콜라이더와 QA 메타만 만든다(충돌 활성 상태는 applyF1Stage 에서만 바뀐다).
  for (const b of F1_STAGE_BARRIERS) {
    const [x1, x2, z1, z2] = b.rect;
    const col = W.addCollider(x1, x2, z1, z2, { floor: 0, tag: 'f1stage-barrier-' + b.id, active: true, kind: 'f1stage-barrier' });
    S.barriers.push({ id: b.id, section: b.section, until: b.until, rect: [x1, x2, z1, z2], group: null, colliders: [col] });
  }

  // ── 단계 가구 13종 (본체 중심 로컬 좌표로 프리미티브 조립)
  const addCyl = (g, r, h, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat);
    m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = false; g.add(m); return m;
  };
  const frontSign = (g, dir, w, d, y, text) => {
    const horiz = dir === '+z' || dir === '-z';
    const sw = Math.min((horiz ? w : d) * 0.72, 1.5);
    if (sw < 0.3) return;
    const s = signPlane(sw, 0.17, text, null, { tone: 'light', glow: 0.35, px: 256 });
    const e = 0.014;
    if (dir === '+z') s.position.set(0, y, d / 2 + e);
    else if (dir === '-z') { s.position.set(0, y, -d / 2 - e); s.rotation.y = Math.PI; }
    else if (dir === '+x') { s.position.set(w / 2 + e, y, 0); s.rotation.y = Math.PI / 2; }
    else { s.position.set(-w / 2 - e, y, 0); s.rotation.y = -Math.PI / 2; }
    g.add(s);
  };
  /* 1F 명품관 단계 가구 13개 GLB(FURN) 매핑 — 1차 4종 8개 + 2차 3종 5개 전부 교체. key = glb.js GLB 키, front = 모델 정면 축
     (PERFUME·LEATHER·TESTER·DISPLAY COUNTER·GLASS SHOWCASE·CONSULTATION DESK 모두 +Z · 쇼케이스1·상담1 은 본체가 세로(Z) 배치라 접근 방향(+x)에 맞춰 yaw 90° 회전)
     ※ MGD-1F-CLEANUP-001 — 제거된 장식 3개(f3_checkoutF·f3_counter3·f3_counter2)의 매핑은 삭제(GLB 파일 레지스트리는 후속 룸 공사용으로 유지). */
  const FURN_GLB = {
    f2_perfume1: { key: 'f1-perfume-counter', front: '+z' },
    f2_perfume2: { key: 'f1-perfume-counter', front: '+z' },
    f3_bag1: { key: 'f1-leather-counter', front: '+z' },
    f3_bag2: { key: 'f1-leather-counter', front: '+z' },
    f4_bag3: { key: 'f1-leather-counter', front: '+z' },
    f2_tester1: { key: 'f1-tester-stand', front: '+z' },
    f2_tester2: { key: 'f1-tester-stand', front: '+z' },
    f3_tester3: { key: 'f1-tester-stand', front: '+z' },
    // 2차 3종(5개) — 카운터 1 · 쇼케이스 2 · 상담 데스크 2
    f2_counter1: { key: 'f1-display-counter', front: '+z' },
    f2_showcase1: { key: 'f1-glass-showcase', front: '+z' },
    f4_showcase2: { key: 'f1-glass-showcase', front: '+z' },
    f2_desk1: { key: 'f1-consultation-desk', front: '+z' },
    f4_desk2: { key: 'f1-consultation-desk', front: '+z' },
  };
  const dirAngle = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 };
  /* 2026-12-31 Mega-Batch — 1F 갤러리아 명품관 무드 통일:
     중앙 아일랜드 매대(향수·진열·테스터·쇼케이스·상담)와 계산대 F(GLBs)의 평면 블랙 락커 몸통(black_lacquer)을
     왼쪽 LEATHER 카운터와 같은 리치 다크월넛(#3d281a 계열 · 세미매트 roughness 0.72)으로 바꾼다.
     · f1-leather-counter 는 몸통이 이미 walnut 재질 — 그 안의 black_lacquer 는 가방 소품이라 건드리지 않는다.
     · mergeMat 로 재질별 1메시가 된 버킷의 재질 참조만 바꾼다 — 지오메트리·UV·충돌·상품 좌표 불변. */
  const F1_WALNUT_KEYS = new Set(['f1-perfume-counter', 'f1-display-counter', 'f1-tester-stand', 'f1-glass-showcase', 'f1-consultation-desk', 'f1-checkout-f']);
  const f1WalnutMat = new THREE.MeshStandardMaterial({
    name: 'f1_dark_walnut', map: TEX.woodTex('#3d281a', [1.4, 1.4], 33), color: 0xffffff, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.6,
  });
  W.f1WalnutMat = f1WalnutMat;
  for (const f of F1_STAGE_FURNITURE) {
    const [x1, x2, z1, z2] = f.body;
    const w = x2 - x1, d = z2 - z1, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.visible = false;
    fg.add(g);
    // 접근 방향 (본체 중심 → 첫 접근 공간)
    const a = f.access[0];
    const dx = (a[0] + a[1]) / 2 - cx, dz = (a[2] + a[3]) / 2 - cz;
    const adir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? '+x' : '-x') : (dz > 0 ? '+z' : '-z');
    // 간판 문구는 실제 배치 존과 맞춘다 — 가방 진열(f3_bag1·f3_bag2·f4_bag3)은 LEATHER, 2단계 카운터·향수·테스터는 PERFUME
    const title = f.kind === 'desk' ? 'CONSULTING' : f.kind === 'checkout' ? 'CHECKOUT' : (/bag/.test(f.id) || (f.stage === 3 && f.kind === 'counter')) ? 'LEATHER' : 'PERFUME';
    if (f.kind === 'display') {
      addBox(g, w, 0.82, d, M.walnut, 0, 0.41, 0);
      addBox(g, w + 0.04, 0.05, d + 0.04, M.brassDim, 0, 0.845, 0, { receive: false });
      addBox(g, w - 0.14, 0.02, d - 0.14, M.marblePlain, 0, 0.88, 0, { receive: false });
      for (let i = 0; i < 3; i++) {
        const px = (i - 1) * (w / 3.3);
        addBox(g, 0.24, 0.26, Math.min(0.2, d - 0.14), [M.deepGreen, M.cloth, M.gold][i % 3], px, 1.02, 0, { receive: false, cast: false });
      }
      frontSign(g, adir, w, d, 0.7, title);
    } else if (f.kind === 'counter' || f.kind === 'checkout') {
      addBox(g, w, 0.9, d, M.walnut, 0, 0.45, 0);
      addBox(g, w + 0.06, 0.05, d + 0.06, M.marblePlain, 0, 0.925, 0, { receive: false });
      addBox(g, w + 0.02, 0.05, d + 0.02, M.brassDim, 0, 0.05, 0, { receive: false });
      if (f.kind === 'checkout') {
        // POS 모니터 (직원 쪽 = 접근 반대편)
        const sx = adir === '-x' ? 0.12 : adir === '+x' ? -0.12 : 0;
        const sz = adir === '-z' ? 0.12 : adir === '+z' ? -0.12 : 0;
        addBox(g, sx ? 0.05 : 0.42, 0.3, sx ? 0.42 : 0.05, M.black, sx, 1.12, sz, { receive: false });
      }
      frontSign(g, adir, w, d, 0.55, title);
    } else if (f.kind === 'tester') {
      addBox(g, w, 0.86, d, M.marblePlain, 0, 0.43, 0);
      addBox(g, w + 0.03, 0.04, d + 0.03, M.brass, 0, 0.88, 0, { receive: false });
      const along = w >= d;
      for (let i = -1; i <= 1; i++) {
        const px = along ? i * (w / 3.4) : 0, pz = along ? 0 : i * (d / 3.4);
        addCyl(g, 0.05, 0.16, M.glassCase, px, 0.98, pz);
      }
      // 중앙 유리 라이저 (거울·안내)
      addBox(g, along ? w * 0.5 : 0.06, 0.34, along ? 0.06 : d * 0.5, M.glassCase, 0, 1.07, 0, { cast: false, receive: false });
      frontSign(g, adir, w, d, 0.62, 'TESTER');
    } else if (f.kind === 'showcase') {
      addBox(g, w, 0.42, d, M.walnut, 0, 0.21, 0);
      addBox(g, w + 0.03, 0.04, d + 0.03, M.brassDim, 0, 0.44, 0, { receive: false });
      addBox(g, w - 0.04, 0.95, d - 0.04, M.glassCase, 0, 0.44 + 0.475, 0, { cast: false, receive: false });
      addBox(g, w, 0.04, d, M.brass, 0, 1.41, 0, { receive: false });
      const along = w >= d;
      for (let i = -1; i <= 1; i += 2) {
        const px = along ? i * (w / 4) : 0, pz = along ? 0 : i * (d / 4);
        addBox(g, 0.16, 0.16, 0.14, i < 0 ? M.gold : M.deepGreen, px, 0.72, pz, { receive: false, cast: false });
      }
    } else if (f.kind === 'desk') {
      addBox(g, w, 0.74, d, M.walnut, 0, 0.37, 0);
      addBox(g, w + 0.05, 0.05, d + 0.05, M.marblePlain, 0, 0.765, 0, { receive: false });
      addBox(g, w * 0.35, 0.04, Math.min(0.24, d * 0.5), M.paper, 0, 0.81, 0, { receive: false, cast: false });
      frontSign(g, adir, w, d, 0.52, title);
    }
    const glbDef = FURN_GLB[f.id];
    let glbMountInfo = null;
    if (glbDef) {
      // 기존 addBox 메시 = 폴백(적용 시 숨김). 간판(userData.sign)은 그대로 둔다.
      const codeMeshes = g.children.filter((c) => !(c.userData && c.userData.sign));
      const yaw = dirAngle[adir] - dirAngle[glbDef.front];
      const holder = mountGLB(g, glbDef.key, {
        position: [0, 0, 0], yaw, castShadow: true, receiveShadow: true,
        onApplied: (inst) => {
          for (const c of codeMeshes) c.visible = false;
          const reskin = F1_WALNUT_KEYS.has(glbDef.key);
          // 유리(투명) 재질은 그림자 캐스터에서 제외 — 코드 폴백의 glassCase(cast:false)와 같은 규칙
          // 다크월넛 리스킨(2026-12-31): black_lacquer 버킷만 공용 월넛 재질로 교체
          inst.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            if (reskin && o.material.name === 'black_lacquer') o.material = f1WalnutMat;
            if (o.material.transparent || o.material.opacity < 1) o.castShadow = false;
          });
        },
      });
      glbMountInfo = { key: glbDef.key, yaw: +yaw.toFixed(4), holder };
    }
    // MGD-1F-RENEWAL-001 시안 A — 다크월넛 매대 밑에 샴페인-골드 0.045m 플린스(완충 톤 · 코드 폴백과 무관하게 유지)
    addBox(g, w + 0.10, 0.045, d + 0.10, M.champagne, 0, 0.0225, 0, { receive: false, cast: false });
    const col = W.addCollider(x1, x2, z1, z2, { floor: 0, tag: 'f1stage-furn-' + f.id, active: false, kind: 'f1stage-furn' });
    S.furniture.push({ id: f.id, stage: f.stage, name: f.name, kind: f.kind, body: [x1, x2, z1, z2], group: g, colliders: [col], glb: glbMountInfo });
  }

  /* 단계 적용 — stage 1..4 (실제 개방 단계). opts.animate 면 방금 개방된 가림막을 위로 들어올려 철거하고
     새 가구를 팝업시킨다. 가림막·가구 콜라이더 활성 상태는 항상 여기서만 바뀐다. */
  W.applyF1Stage = (stage, opts = {}) => {
    const st = Math.max(1, Math.min(4, Math.round(Number(stage)) || 1));
    const animate = !!opts.animate;
    for (const b of S.barriers) {
      const on = st < b.until;
      for (const c of b.colliders) c.active = on;
    }
    for (const f of S.furniture) {
      const on = st >= f.stage;
      for (const c of f.colliders) c.active = on;
      if (on) {
        if (!f.group.visible) {
          f.group.visible = true;
          if (animate) {
            f.group.scale.set(1, 0.02, 1);
            f.group.userData._spAnim = true;   // P2 Step1: 스케일 등장 중에는 정적 그림자 대리 메시에서 제외
            W.addAnim(0.5, (k) => { f.group.scale.y = 0.02 + k * 0.98; }, () => { f.group.scale.y = 1; f.group.userData._spAnim = false; });
          } else f.group.scale.set(1, 1, 1);
        }
      } else { f.group.visible = false; f.group.scale.set(1, 1, 1); }
    }
    // 가림막 시각(병합 메시)·1F 3단계 가벽 포인트·NEXT 배지는 expansion_walls 가 단계 상태로 갱신한다
    if (W.expansionWalls) W.expansionWalls.applyStage(st, { animate });
    S.current = st;
    W.navDirty = true;
    return st;
  };
  W.f1StageInfo = () => ({
    current: S.current,
    barriers: S.barriers.map((b) => ({ id: b.id, section: b.section, until: b.until, rect: b.rect.slice(), active: b.colliders.every((c) => c.active !== false),
      visible: W.expansionWalls ? W.expansionWalls.pointVisible(b.until === 2 ? 'zone:1f-s2' : b.until === 3 ? 'zone:1f-s3' : 'zone:1f-s4') : true })),
    furniture: S.furniture.map((f) => ({ id: f.id, stage: f.stage, name: f.name, kind: f.kind, body: f.body.slice(), visible: f.group.visible, active: f.colliders.every((c) => c.active !== false),
      glb: f.glb ? (() => { let meshes = 0; f.glb.holder.traverse((o) => { if (o.isMesh) meshes++; }); return { key: f.glb.key, yaw: f.glb.yaw, applied: !!f.glb.holder.userData.glbApplied, meshes }; })() : null })),
  });
  return S;
}

/* ================= 부스 전용 카운터 ================= */
function buildBoothCounters(scene, W, M) {
  for (const b of W.booths) {
    const m = b.mod;
    const yaw = FACE_YAW[b.face];
    const y0 = b.floorY;
    const g = new THREE.Group();
    g.position.set(m.counter.x, y0, m.counter.z);
    g.rotation.y = yaw;
    g.visible = false;
    scene.add(g);
    const CW = L.module.counter.w, CD = L.module.counter.d;
    // MGD-1F-RENEWAL-001 시안 A — 1F 뷰티(스타터) 카운터는 샴페인-오크 톤으로 (아이보리 부스↔다크월넛 완충)
    const beauty1F = b.floorId === '1F' && b.zone === 'starter';
    const bodyMat = beauty1F ? M.champagneOak : M.walnut;
    // 카운터 본체
    addBox(g, CW, 0.86, CD, bodyMat, 0, 0.43, 0);
    addBox(g, CW + 0.05, 0.09, CD + 0.05, M.charcoal, 0, 0.06, 0);
    addBox(g, CW + 0.1, 0.05, CD + 0.1, M.brass, 0, 0.89, 0, { receive: false });
    addBox(g, CW - 0.06, 0.44, 0.03, M.walnutLight, 0, 0.5, CD / 2 + 0.015);
    // 브랜드 플레이트 (손님 쪽) — 월넛 카운터 위 진한 판이므로 밝은 레터링 한 줄만
    const brand = BY_ID[b.levels[0].pid];
    const plate = signPlane(CW * 0.86, 0.19, brand.brandName, null, { tone: 'light', px: 512, glow: 0.45 });
    plate.position.set(0, 0.62, CD / 2 + 0.035);
    g.add(plate);
    /* POS 모니터 (캐셔 쪽) — MGD-1F-CLEANUP-001 (2027-01-01) 직원 얼굴 가림 53% → 0% 로 교체.
       · Phase C 안(0.40×0.25 가로 화면 · 중심 1.63m · x 0.25)은 캐셔 머리(1.52m)와 거의 같은 높이라
         손님 쪽 시점 189곳 중 53%에서 직원 얼굴 일부를 가렸다(클로드 CTO 실측).
       · → 0.22×0.28m 세로형 화면 · 중심 높이 1.20m · 카운터 기준 x 0.42 로 이동(얼굴 가림 0% · 상품 벨트 시야 유지).
         화면 하단 1.04m · 상단 1.36m — 상단 간판 판자(2.13m) 아래 행잉 암이 이 높이까지 내려온다.
         화면 비율이 세로(0.22:0.28 = 0.786)가 되므로 POS 캔버스·글자 배치도 세로형으로 그린다(textures.js drawPOS 세로 분기).
       · 클릭 판정(r.hitOf.pos) · 영수증 · 봉투 위치도 새 모니터 자리에 맞춰 함께 옮겼다(모니터 하단과 겹치지 않게 카운터 앞쪽으로). */
    const POS_X = 0.42, POS_Y = 1.20, POS_W = 0.22, POS_H = 0.28;
    // 상단 간판 판자(2.13m) 아래 행잉 암 — 모니터 상단(1.36m)까지 내려온다. 카운터 위 세로 기둥이 없어야 벨트 시선을 가리지 않는다.
    const posArm = addBox(g, 0.04, 0.78, 0.04, M.darkMetal, POS_X, 1.74, -0.17);
    const posArm2 = addBox(g, 0.16, 0.04, 0.04, M.darkMetal, POS_X - 0.06, 2.10, -0.17, { receive: false });
    // POS 모니터 하우징 — 얇게(0.03) 두고 화면판을 계산원 쪽(−z)과 손님 쪽(+z) 양면에 따로 붙인다.
    //   검은 박스 현상 근본 원인: 예전엔 화면판이 계산원 쪽(−z) 한 면뿐이라 손님 쪽·옆 각도에서
    //   앞면 컬링(FrontSide)으로 화면이 사라지고 검은 하우징 박스만 보였다. 양면 모두 같은 캔버스 텍스처를 공유한다.
    addBox(g, POS_W + 0.04, POS_H + 0.04, 0.03, M.black, POS_X, POS_Y, -0.14);
    const pcanvas = TEX.posCanvas();
    TEX.drawPOS(pcanvas.ctx, pcanvas.canvas.width, pcanvas.canvas.height, { lines: [], total: 0, customer: false });
    const ptex = new THREE.CanvasTexture(pcanvas.canvas);
    ptex.colorSpace = THREE.SRGBColorSpace;
    ptex.anisotropy = 8;
    // 항상 밝은 크림 바탕: 무광원 MeshBasicMaterial + toneMapped:false (ACES 노출·저사양·조명과 무관하게 원본 색 그대로)
    const pmat = new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false });
    const screen = plane(POS_W, POS_H, pmat, { receive: false });
    screen.position.set(POS_X, POS_Y, -0.162);      // 하우징 앞면(−0.155)보다 7mm 앞
    screen.rotation.y = Math.PI;
    g.add(screen);
    const screenBack = plane(POS_W, POS_H, pmat, { receive: false });
    screenBack.position.set(POS_X, POS_Y, -0.118);  // 하우징 뒷면(−0.125)보다 7mm 앞 — 손님 쪽 정면
    g.add(screenBack);
    // 카드 단말기·현금 트레이 (양면 — 계산원 쪽·손님 쪽 어느 쪽에서 조준해도 결제 판정)
    //   Phase C: 벨트 왼쪽 칸(-0.30)을 가리지 않게 카운터 왼쪽 끝(-0.41)으로 붙였다.
    addBox(g, 0.17, 0.05, 0.12, M.darkMetal, -0.41, 0.94, 0.04);
    addBox(g, 0.15, 0.11, 0.09, M.black, -0.41, 1.02, 0.02);
    const cs2 = plane(0.11, 0.055, new THREE.MeshBasicMaterial({ color: 0x9fffc4, side: THREE.DoubleSide, toneMapped: false }), { receive: false });
    cs2.position.set(-0.41, 1.03, 0.07);
    g.add(cs2);
    // 현금 트레이
    const cash = plane(0.16, 0.09, new THREE.MeshBasicMaterial({ color: 0xe8c98a, toneMapped: false }), { receive: false });
    cash.position.set(-0.40, 0.925, -0.08);
    cash.rotation.x = -Math.PI / 2;
    g.add(cash);
    // 클릭 판정 확대용 보이지 않는 히트 박스 — 작은 카드 단말·현금 트레이·POS 모니터를 마우스로 직접 눌러도 잡히게.
    //   (카드·현금 히트 박스는 서로 겹치지 않게 분리 — 현금 트레이 레이에 카드 판정이 먼저 걸리지 않도록)
    const mkHit = (w, h, d, x, y, z, kind) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, z);
      m.userData = { kind, reg: r };
      g.add(m);
      W.interactables.push(m);
      return m;
    };
    // 영수증 · 봉투 — MGD-1F-CLEANUP-001: 모니터가 x 0.42 · 높이 1.20(하단 1.04)로 내려오면서 그 자리와 겹쳐 카운터 앞쪽으로 옮겼다.
    //   영수증 더미는 모니터 아래 앞쪽(오른쪽 끝 · 상단 1.03 < 모니터 하단 1.04), 봉투는 카드 단말 옆 왼쪽 앞 모서리(모니터·벨트 시야 무관).
    addBox(g, 0.14, 0.12, 0.14, M.ivory, POS_X, 0.975, 0.17, { receive: false });
    addBox(g, 0.16, 0.24, 0.03, M.paper, -0.40, 1.04, 0.15, { receive: false });
    // 매다는 사인 — 예전엔 글자만 허공에 떠 있어 간판으로 보이지 않았다(제보 31).
    //   카운터 위 판자에 레터링을 앉히고 황동 지지대로 받친다.
    //   Y(지윤 님 제보): 판자가 낮아(1.56~1.92m) 뒤에 선 캐셔 NPC 의 얼굴을 통째로 가렸다 →
    //   지지대를 길게 올려 판자를 2.15m 위로 올렸다(캐셔 얼굴·상반신이 정면에서 또렷이 보임).
    const hangRods = [];
    for (const sx of [-1, 1]) hangRods.push(addBox(g, 0.03, 1.34, 0.03, M.brassDim, sx * (CW / 2 - 0.022), 1.58, -0.20, { receive: false }));
    const hangBoard = addBox(g, CW * 1.02, 0.34, 0.05, M.walnut, 0, 2.32, -0.20, { receive: false });
    const hangTrimT = addBox(g, CW * 1.05, 0.035, 0.07, M.brass, 0, 2.51, -0.20, { receive: false });
    const hangTrimB = addBox(g, CW * 1.05, 0.035, 0.07, M.brass, 0, 2.13, -0.20, { receive: false });
    const sgn = signPlane(CW * 0.88, 0.19, brand.brandName, null, { tone: 'light', px: 512, glow: 0.4 });
    sgn.position.set(0, 2.32, -0.172);
    g.add(sgn);
    // 2026-12-31 Mega-Batch: 보드 뒷면(직원·사장님 쪽 — 1F CHECKOUT 계산대 직원 시점에서 바로 보임)이
    //   빈 검정 판으로 보이던 문제 → 뒷면에도 같은 브랜드 레터링을 붙여 양면 간판으로 만든다(보드 z -0.225~-0.175).
    const sgnBack = signPlane(CW * 0.88, 0.19, brand.brandName, null, { tone: 'light', px: 512, glow: 0.4 });
    sgnBack.position.set(0, 2.32, -0.228);
    sgnBack.rotation.y = Math.PI;
    g.add(sgnBack);
    /* MGD-1F-RENEWAL-001 시안 A — CHECKOUT(F) 바로 옆 DIORR(bo_atelier) 카운터의 2m 높이 행잉 간판·지지 기둥이
       로비 정면 시야를 가로막았다. 이 카운터만 행잉 보드·기둥·암을 숨기고(브랜드 명판은 카운터 앞 plate 가 유지)
       POS 모니터를 카운터 위 짧은 황동 스탠드로 받친다. 계산대 좌표·대기열·상호작용 판정은 그대로.
       MGD-1F-CLEANUP-001 — 모니터가 1.20m 로 내려와 스탠드도 그 하단(1.04m)까지만 올라오게 줄인다. */
    if (b.id === 'bo_atelier') {
      for (const o of [posArm, posArm2, hangBoard, hangTrimT, hangTrimB, sgn, sgnBack, ...hangRods]) o.visible = false;
      addBox(g, 0.05, 0.14, 0.05, M.brassDim, POS_X, 0.985, -0.14, { receive: false });
      addBox(g, 0.16, 0.04, 0.16, M.brassDim, POS_X, 0.935, -0.14, { receive: false });
    }
    // 벨트(카운터 위 스캔 자리) — 상품을 키워 간격을 0.30m 로 넓혔다
    const belt = [];
    for (const dx of [-0.30, 0, 0.30]) {
      const p = localToWorld(b, m.counterLocal.x + dx, m.counterLocal.z);
      belt.push({ x: p.x, z: p.z });
    }
    const def = {
      id: 'c_' + b.id, kind: 'staff', label: `${brand.brandName} 카운터`,
      boothId: b.id, brand: b.brand, zone: b.zone,
      cx: m.counter.x, cz: m.counter.z, w: m.cw, d: m.cd, yaw,
      player: m.player, customer: m.customer, faceYaw: yaw + Math.PI,
      queueMax: L.module.queueMax, floor: m.floor,
      beltY: y0 + 0.93, beltZ: m.counter.z,
    };
    const r = { def, group: g, active: false, colliders: [], belt, beltY: def.beltY, booth: b, queueSlots: m.queue };
    screen.userData = { kind: 'pos', reg: r };
    screenBack.userData = { kind: 'pos', reg: r };
    W.interactables.push(screen);
    W.interactables.push(screenBack);
    r.pos = { tex: ptex, canvas: pcanvas.canvas, ctx: pcanvas.ctx, screen, screenBack, mat: pmat };
    cs2.userData = { kind: 'card', reg: r };
    W.interactables.push(cs2);
    r.cardScreen = cs2;
    cash.userData = { kind: 'cash', reg: r };
    W.interactables.push(cash);
    r.hitOf = {
      pos: mkHit(POS_W + 0.06, POS_H + 0.08, 0.08, POS_X, POS_Y, -0.14, 'pos'),
      card: mkHit(0.20, 0.17, 0.14, -0.41, 1.01, 0.03, 'card'),
      cash: mkHit(0.20, 0.04, 0.11, -0.40, 0.935, -0.09, 'cash'),
    };
    // 바닥 마커 '여기에 서서 계산' — 플레이어가 서야 하는 자리(m.player)에 원형 글로우 + 머리 위 안내 표지
    const mdx = m.player.x - m.counter.x, mdz = m.player.z - m.counter.z;
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const mlx = mdx * cyaw - mdz * syaw, mlz = mdx * syaw + mdz * cyaw;
    const mg = new THREE.Group();
    mg.position.set(mlx, 0.015, mlz);
    mg.visible = false;                             // 레지스터가 활성일 때만 (activateBooths/activateRegister)
    const discMat = new THREE.MeshBasicMaterial({ map: TEX.checkoutMarkerTex(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.renderOrder = 3;
    mg.add(disc);
    const labelMat = new THREE.SpriteMaterial({ map: TEX.checkoutLabelTex(), transparent: true, depthWrite: false });
    const label = new THREE.Sprite(labelMat);
    label.scale.set(0.88, 0.22, 1);
    label.position.set(0, 1.62, 0);
    label.renderOrder = 4;
    mg.add(label);
    g.add(mg);
    r.marker = { root: mg, disc, label, discMat, labelMat, baseY: 0.015 };
    const col = W.addCollider(m.counter.x - m.cw / 2 - 0.02, m.counter.x + m.cw / 2 + 0.02, m.counter.z - m.cd / 2 - 0.02, m.counter.z + m.cd / 2 + 0.02, {
      floor: m.floor, tag: 'register-' + def.id, active: false, kind: 'register',
    });
    r.colliders.push(col);
    W.registers.push(r);
  }
}


/* ================= B1 식품관 — 부스 ID별 전용 집기 (g9) =================
   cfg.kind === 'food' 인 B1 부스를 부스 ID별로 차별화한다.
   · 기존 3단 진열 레벨(lv.y) · 슬롯 좌표(z=0.31) · 수용량은 그대로 보존한다.
   · 선반 판 윗면을 상품 바닥(lv.y + 0.026)에 정확히 맞춰 상품이 뜨거나 파묻히지 않게 한다.
   · 블랙 스틸 #262626 · 우드 #A47C52 · 웜화이트 #F3E5CF 팔레트 통일, 하단 웜 LED 라인. */
let _fbMat = null;
function foodBoothMats(M) {
  if (_fbMat) return _fbMat;
  _fbMat = {
    oak: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#a47c52', [1.3, 1.3], 53), roughness: 0.55, metalness: 0.02 }),
    oakLight: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#b68d5f', [1.4, 1.4], 61), roughness: 0.58, metalness: 0.02 }),
    darkWood: new THREE.MeshStandardMaterial({ map: TEX.woodTex('#3f2b1d', [1.2, 1.2], 31), roughness: 0.52, metalness: 0.03 }),
    black: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.42, metalness: 0.7, envMapIntensity: 0.9 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf3e5cf, roughness: 0.25, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.85 }),
    marble: new THREE.MeshPhysicalMaterial({ map: M.marblePlain.map, color: 0xeee8dc, roughness: 0.28, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.16, envMapIntensity: 0.9 }),
    steel: M.steel,
    led: new THREE.MeshStandardMaterial({ color: 0xffe1b0, emissive: 0xffcc88, emissiveIntensity: 1.85, roughness: 0.5 }),
    ledCool: new THREE.MeshStandardMaterial({ color: 0xe8f3ff, emissive: 0xcfe4ff, emissiveIntensity: 1.6, roughness: 0.5 }),
    glass: M.glassCase,
    tile: new THREE.MeshStandardMaterial({ color: 0xf1eadc, roughness: 0.55, metalness: 0.02 }),
    panelWarm: new THREE.MeshStandardMaterial({ color: 0xf1e6d0, emissive: 0xffe2b8, emissiveIntensity: 0.32, roughness: 0.8 }),
    panelDark: new THREE.MeshStandardMaterial({ color: 0x2b2620, emissive: 0x4a3826, emissiveIntensity: 0.4, roughness: 0.8 }),
    panelCool: new THREE.MeshStandardMaterial({ color: 0xeef4f6, emissive: 0xd8ecff, emissiveIntensity: 0.5, roughness: 0.8 }),
    panelWine: new THREE.MeshStandardMaterial({ color: 0x2f2a24, emissive: 0x6a4a26, emissiveIntensity: 0.45, roughness: 0.78 }),
    kDark: new THREE.MeshStandardMaterial({ color: 0x2d241c, roughness: 0.8, emissive: 0xffb86a, emissiveIntensity: 0.25 }),
  };
  return _fbMat;
}

function buildFoodBooth(group, cfg, M, w, d, h) {
  const F = foodBoothMats(M);
  const flat = { cast: false, receive: false };
  const STYLE = { bo_cafe: 'cafe', bo_trat: 'trattoria', bo_green: 'produce', bo_gift: 'wine', bo_bakery: 'bakery', bo_deli: 'deli', bo_grocer: 'dairy', bo_sushi: 'sushi' }[cfg.id] || 'generic';
  const backPanel = cfg._backPanel;
  // 스타일별 백패널 톤
  if (backPanel) {
    if (STYLE === 'wine') { backPanel.color.setHex(0x2f2a24); backPanel.emissive.setHex(0x6a4a26); backPanel.emissiveIntensity = 0.32; }
    else if (STYLE === 'dairy') { backPanel.color.setHex(0x2b2620); backPanel.emissive.setHex(0x4a3826); backPanel.emissiveIntensity = 0.22; }   // 고메이494 다크차콜 백패널(웜 틴트)
    else if (STYLE === 'trattoria' || STYLE === 'sushi') { backPanel.color.setHex(0xeae2d2); backPanel.emissive.setHex(0xffe6c2); backPanel.emissiveIntensity = 0.3; }
    else { backPanel.color.setHex(0xf0e3c8); backPanel.emissive.setHex(0xffe4b8); backPanel.emissiveIntensity = 0.36; }
  }
  const baseMatx = {
    bakery: F.oak, cafe: F.marble, trattoria: F.steel, produce: F.black, wine: F.black, deli: F.steel, dairy: F.black, sushi: F.oak, generic: F.oak,
  }[STYLE];
  const topMatx = (STYLE === 'trattoria' || STYLE === 'deli') ? F.steel : (STYLE === 'wine' || STYLE === 'produce' || STYLE === 'dairy') ? F.darkWood : F.white;
  const shelfMatx = (STYLE === 'trattoria' || STYLE === 'deli' || STYLE === 'dairy') ? F.steel : (STYLE === 'wine') ? F.oak : (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'sushi') ? F.oak : F.oakLight;
  const ledStrip = F.led;   // 고메이494 — dairy 포함 전 식품 부스 웜 LED(2,700K 톤) 통일

  // ── 하부 캐비닛 (블랙 스틸 킥 + 음식별 하부장 + 상판 + 하단 웜 LED)
  addBox(group, w - 0.06, 0.08, d - 0.04, F.black, 0, 0.04, 0, flat);
  addBox(group, w - 0.1, 0.88, d - 0.08, baseMatx, 0, 0.52, 0);
  addBox(group, w, 0.06, d, topMatx, 0, 1.0, 0.0);
  addBox(group, w - 0.2, 0.03, 0.025, F.led, 0, 0.115, d / 2 + 0.005, flat);          // 하단 간접 LED
  addBox(group, w - 0.14, 0.028, 0.025, F.led, 0, 0.955, d / 2 + 0.008, flat);       // 상판 아래 웜 LED 라인
  // 하부장 표면 디테일 (스타일별)
  if (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'sushi') {
    for (let i = 0; i < 9; i++) addBox(group, 0.035, 0.80, 0.02, STYLE === 'cafe' ? F.oakLight : F.oakLight, -w / 2 + 0.36 + i * ((w - 0.72) / 8), 0.52, d / 2 - 0.035, flat);
    addBox(group, w - 0.16, 0.045, 0.03, F.black, 0, 0.93, d / 2 - 0.025, flat);
  } else if (STYLE === 'wine' || STYLE === 'produce') {
    for (let i = 0; i < 6; i++) addBox(group, 0.9 - 0.05 * (i % 2), 0.02, 0.02, F.oak, 0, 0.31 + i * 0.10, d / 2 - 0.035, flat);
    for (const sx of [-1, 1]) addBox(group, 0.045, 0.86, 0.035, F.black, sx * (w / 2 - 0.12), 0.52, d / 2 - 0.03, flat);
  } else if (STYLE === 'trattoria' || STYLE === 'deli' || STYLE === 'dairy') {
    for (let i = 0; i < 4; i++) {
      const dx = -w / 2 + 0.5 + i * ((w - 0.7) / 3);
      addBox(group, (w - 0.7) / 3 - 0.1, 0.6, 0.025, STYLE === 'dairy' ? F.black : F.tile, dx, 0.54, d / 2 - 0.035, flat);
      addBox(group, (w - 0.7) / 3 - 0.3, 0.025, 0.04, F.steel, dx, 0.76, d / 2 - 0.015, flat);
    }
  }

  // ── 진열 단 받침판 — 윗면을 상품 바닥(lv.y + 0.026)에 정확히 맞춘다
  for (const lv of cfg.levels) {
    const topY = lv.y + 0.026;
    addBox(group, w - 0.22, 0.05, d * 0.84, shelfMatx, 0, topY - 0.025, 0.08);
    addBox(group, w - 0.22, 0.045, 0.03, STYLE === 'dairy' ? M.brassDim : (STYLE === 'wine' ? F.black : F.oakLight), 0, topY + 0.012, 0.50, flat);   // 앞 턱
    addBox(group, w - 0.30, 0.025, 0.03, ledStrip, 0, topY - 0.062, 0.44, flat);    // 단별 조명 스트립
  }

  // ── 스타일별 상부 구조 (유리 쇼케이스 · 경사 유리 냉장 쇼케이스 · 냉장고 도어 · 와인 선반)
  const yTop = (cfg.levels[cfg.levels.length - 1].y || 1.68) + 0.42;
  if (STYLE === 'bakery' || STYLE === 'cafe' || STYLE === 'deli' || STYLE === 'trattoria' || STYLE === 'sushi') {
    // 경사 유리 쇼케이스 (앞면이 위로 기우는 슬랜트 유리 + 블랙/스틸 프레임)
    const gw = w - 0.26, gh = 1.14, y0 = 1.03, yc = y0 + gh / 2;
    const back = plane(gw, gh, F.glass, { receive: false }); back.position.set(0, yc, -0.14); group.add(back);
    const slant = plane(gw, 1.12, F.glass, { receive: false }); slant.rotation.x = -0.347; slant.position.set(0, yc, d / 2 - 0.29); group.add(slant);
    for (const sx of [-1, 1]) addBox(group, 0.025, gh, d - 0.30, F.glass, sx * (gw / 2), yc, 0.02, flat);
    addBox(group, gw, 0.022, d - 0.5, F.glass, 0, yTop, 0.0, flat);
    const frameM = (STYLE === 'trattoria' || STYLE === 'deli') ? F.steel : F.black;
    for (const dx of [-gw / 2, 0, gw / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 0.04), frameM);
      post.position.set(dx, yc, d / 2 - 0.29); post.rotation.x = -0.347; post.castShadow = false; group.add(post);
    }
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, yTop + 0.02, d / 2 - 0.47);
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, y0, d / 2 - 0.11);
    addBox(group, gw + 0.06, 0.05, 0.05, frameM, 0, yTop + 0.02, -0.14);
    // 상단 내부 코브 조명
    addBox(group, w - 0.4, 0.03, 0.05, ledStrip, 0, yTop - 0.05, -0.02, flat);
  } else if (STYLE === 'wine') {
    // 블랙 스틸 세로 기둥 + 원목 선반 + 간접조명 (와인 셀러)
    for (const sx of [-1, -0.36, 0.36, 1]) addBox(group, 0.045, 1.75, 0.045, F.black, sx * (w / 2 - 0.14), 1.86, d / 2 - 0.06, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.72, d / 2 - 0.06, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.02, d / 2 - 0.06, flat);
    addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, 2.66, d / 2 - 0.02, flat);
    addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, 1.97, d / 2 - 0.02, flat);
    // 상단 와인잔 걸이
    for (let i = 0; i < 6; i++) {
      const gx = -w / 2 + 0.55 + i * ((w - 1.1) / 5);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), F.steel); stem.position.set(gx, 2.42, 0.16); stem.castShadow = false; group.add(stem);
      const bowl = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 10), F.glass); bowl.position.set(gx, 2.30, 0.16); bowl.castShadow = false; group.add(bowl);
    }
  } else if (STYLE === 'dairy') {
    // 고메이494 업소용 냉장 진열장 — 다크차콜 무광 프레임 + 유리 도어 + 웜 LED 내부 조명 (공용 F.white 속성은 불변)
    const y0 = 1.03, gh = 1.75, yc = y0 + gh / 2;
    addBox(group, w - 0.2, 0.07, d - 0.1, F.black, 0, y0 + 0.02, 0.02);
    addBox(group, w - 0.2, 0.07, d - 0.1, F.black, 0, y0 + gh, 0.02);
    for (const sx of [-1, 1]) {
      addBox(group, 0.07, gh, d - 0.1, F.black, sx * (w / 2 - 0.14), yc, 0.02);
      addBox(group, 0.025, gh - 0.14, 0.025, F.led, sx * (w - 0.2) / 2 * 0.9, yc, -0.30, flat);   // 내부 웜 LED 바
    }
    for (const sx of [-1, 1]) {
      const door = plane((w - 0.3) / 2 - 0.02, gh - 0.12, F.glass, { receive: false });
      door.position.set(sx * ((w - 0.3) / 4), yc, d / 2 - 0.02); group.add(door);
      addBox(group, 0.04, gh - 0.1, 0.04, F.steel, sx * 0.06, yc, d / 2 - 0.01, flat);   // 도어 손잡이/중앙 기둥
      addBox(group, 0.035, 0.55, 0.035, F.steel, sx * 0.16, yc + 0.1, d / 2 + 0.02, flat);
    }
    addBox(group, w - 0.26, 0.05, 0.05, F.black, 0, y0 + gh + 0.03, d / 2 - 0.04, flat);
    addBox(group, w - 0.36, 0.03, 0.05, F.led, 0, y0 + gh - 0.06, 0.06, flat);
  } else if (STYLE === 'produce') {
    // 원목 경사형 농산물 진열대: 블랙 스틸 하부 + 단별 경사 원목 크레이트 + 하단 LED
    for (const lv of cfg.levels) {
      const fy = lv.y + 0.10;
      addBox(group, w - 0.24, 0.16, 0.04, F.oak, 0, lv.y - 0.01, d / 2 - 0.04);          // 크레이트 앞판
      addBox(group, w - 0.24, 0.16, 0.04, F.oak, 0, lv.y + 0.10, -0.28);                   // 뒷판
      addBox(group, w - 0.3, 0.03, 0.04, F.led, 0, fy - 0.15, d / 2 - 0.02, flat);
    }
    for (const sx of [-1, 1]) addBox(group, 0.05, 1.78, 0.05, F.black, sx * (w / 2 - 0.13), 1.90, d / 2 - 0.04, flat);
    addBox(group, w - 0.2, 0.05, 0.05, F.black, 0, 2.78, d / 2 - 0.04, flat);
    addBox(group, w - 0.3, 0.035, 0.04, F.led, 0, 2.72, d / 2 - 0.02, flat);
  }

  // ── 스타일별 조리·소품 집기
  if (STYLE === 'cafe') {
    // 에스프레소 머신 (실사형 GLB) — 진열 span 바깥 오른쪽 카운터 쪽
    mountGLB(group, 'espresso-machine', { position: [w / 2 - 0.66, 1.03, -0.02], size: [0.72, 0.6, 0.56], mode: 'fitXH', castShadow: false, receiveShadow: false });
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 10), F.white); c.position.set(w / 2 - 1.32 + (i % 2) * 0.1, 1.09 + Math.floor(i / 2) * 0.11, 0.06); c.castShadow = false; group.add(c); }
    addBox(group, 0.42, 0.045, 0.3, F.oakLight, w / 2 - 1.3, 1.06, 0.24, flat);
  } else if (STYLE === 'trattoria') {
    for (const sx of [-1, 1]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.17, 12), F.steel); pot.position.set(sx * (w / 2 - 0.55), 1.115, 0.18); pot.castShadow = false; group.add(pot);
    }
    addBox(group, 0.46, 0.035, 0.26, F.oakLight, 0, 1.05, 0.2, flat);
    for (const sx of [-0.9, 0.9]) addBox(group, 0.04, 0.36, 0.04, F.steel, sx, 2.14, -d / 2 + 0.16, flat);
    addBox(group, 2.0, 0.04, 0.04, F.steel, 0, 2.32, -d / 2 + 0.16, flat);
    for (let i = 0; i < 3; i++) { const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.085, 0.03, 12), F.steel); ln.rotation.x = Math.PI / 2; ln.position.set(-0.5 + i * 0.5, 2.2, -d / 2 + 0.19); ln.castShadow = false; group.add(ln); }
  } else if (STYLE === 'sushi') {
    // 오픈키친 창 (웜 조명 recess) + 스테인리스 조리대 + 원목 카운터
    addBox(group, w * 0.6, 0.5, 0.05, F.kDark, 0, 2.40, -d / 2 + 0.14, flat);
    addBox(group, w * 0.6 + 0.08, 0.05, 0.07, F.black, 0, 2.68, -d / 2 + 0.15, flat);
    addBox(group, w * 0.6 + 0.08, 0.05, 0.07, F.black, 0, 2.14, -d / 2 + 0.15, flat);
    for (const sx of [-1, 1]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.16, 12), F.steel); pot.position.set(sx * 0.55, 1.11, 0.2); pot.castShadow = false; group.add(pot); }
    addBox(group, 0.5, 0.03, 0.25, F.oakLight, 0, 1.045, 0.18, flat);
    for (let i = 0; i < 4; i++) addBox(group, 0.03, 0.14, 0.03, F.steel, -0.45 + i * 0.3, 1.12, -0.2, flat);
  } else if (STYLE === 'deli') {
    // 스테인리스 조리 공간 — 웜홀드 팬 2개 + 집게 거치대
    for (const sx of [-0.8, 0.8]) addBox(group, 0.5, 0.07, 0.32, F.steel, sx * (w / 5), 1.06, 0.16);
    for (let i = 0; i < 3; i++) addBox(group, 0.035, 0.3, 0.035, F.steel, 1.4 + i * 0.1, 1.13, 0.05, flat);
  } else if (STYLE === 'dairy') {
    // 우유팩·병 실루엣 (냉장고 안쪽 위쪽)
    for (let i = 0; i < 5; i++) { const bx = -w / 2 + 0.7 + i * 0.62; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.2, 10), F.white); b.position.set(bx, 1.73, -0.06); b.castShadow = false; group.add(b); }
  } else if (STYLE === 'produce') {
    // 바구니 소품
    for (const sx of [-1, 1]) { const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.16, 12), F.oakLight); bk.position.set(sx * (w / 2 - 0.65), 2.86, 0.1); bk.castShadow = false; group.add(bk); }
  } else if (STYLE === 'wine') {
    // 상단 선반 위 와인박스·버킷 실루엣
    addBox(group, 0.5, 0.26, 0.26, F.oakLight, -w / 2 + 0.7, 2.85, 0.05);
    addBox(group, 0.42, 0.22, 0.24, F.darkWood, w / 2 - 0.7, 2.83, 0.05);
  }
  // ── 메뉴 보드 (기존 규격 유지)
  const b0 = BY_ID[cfg.levels[0].pid];
  const menuW = Math.min(w * 0.6, 2.3), menuH = 0.46;
  const menuMap = TEX.menuBoardTex(b0.brandName, b0.deptName, cfg.levels.map((l) => [BY_ID[l.pid].shortEn || BY_ID[l.pid].short, BY_ID[l.pid].price.toLocaleString()]));
  const menu = plane(menuW, menuH, new THREE.MeshStandardMaterial({ map: menuMap, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.12, emissiveMap: menuMap }), { receive: false });
  menu.position.set(0, 2.22, -d / 2 + 0.19);
  group.add(menu);
  addBox(group, menuW + 0.06, 0.035, 0.03, F.black, 0, 2.22 + menuH / 2 + 0.02, -d / 2 + 0.19, flat);
  // 냅킨·집게 통
  addBox(group, 0.2, 0.1, 0.16, F.ivory || F.white, -w * 0.28, 1.06, 0.38, flat);
}

/* ================= 부스 ================= */
function buildBooths(scene, W, M) {
  for (const cfg of BOOTHS) {
    if (cfg.kind === 'boutique' || cfg.kind === 'boutique-lux') { buildBoutique(scene, W, M, cfg); continue; }
    const faceYaw = FACE_YAW[cfg.face];
    const fl = cfg.floor === undefined ? 0 : cfg.floor;
    const fdef = floorOf(fl);
    const y0 = floorY(fl);
    const brandInfo = require_brand(cfg.brand);
    const zone = brandInfo ? brandInfo.zone : 'starter';
    const group = new THREE.Group();
    group.position.set(cfg.x, y0, cfg.z);
    group.rotation.y = faceYaw;
    scene.add(group);
    const mod = boothModule({ ...cfg, floor: fl });
    const w = cfg.w, d = cfg.d;
    const h = cfg.kind === 'fashion' ? 3.25 : cfg.kind === 'living' ? 3.7 : cfg.kind === 'food' ? 2.95 : 2.45;
    group.visible = false;

    // 백패널 · 브랜드 플레이트 — 브랜드별 꾸미기를 위해 재질을 부스마다 따로 둔다
    const brand = BY_ID[cfg.levels[0].pid];
    const panelMat = (cfg.kind === 'food' ? M.walnut : M.cream).clone();
    // 푸드홀(62 B1) — 예전엔 백패널이 짙은 월넛+무광이라 진열대 안이 새까맸다.(지윤 님 제보)
    //   밝은 크림-오크 톤 + 약한 자체발광으로 진열 상품이 또렷이 보이게.
    if (cfg.kind === 'food') {
      panelMat.color.setHex(0xe6d3b0);
      panelMat.emissive = new THREE.Color(0xfff0d8);
      panelMat.emissiveIntensity = 0.42;
    }
    addBox(group, w, h, 0.12, panelMat, 0, h / 2, -d / 2 + 0.06);
    const baseMat = (cfg.kind === 'fashion' ? M.walnut : cfg.kind === 'food' ? M.walnut : M.ivory).clone();
    // 브랜드 톤 스트립 (기본은 숨김 — 꾸미기에서 색을 고르면 켜진다)
    const toneMat = new THREE.MeshStandardMaterial({ color: 0xffe8c8, emissive: 0xffe8c8, emissiveIntensity: 1.0, roughness: 0.5 });
    const toneStrip = addBox(group, w - 0.24, 0.03, 0.035, toneMat, 0, h - 0.11, d / 2 - 0.03, { cast: false, receive: false });
    toneStrip.visible = false;
    group.userData.styleTargets = { panelMat, baseMat, toneMat, toneStrip };
    // 매장 상단 레터링 — 백패널(밝은 크림)에 바로 붙는 스카시 글자. 검정 밴드는 두지 않는다.
    const isIsland = cfg.kind === 'beauty';
    if (!isIsland) {
      const header = signPlane(w * 0.8, cfg.kind === 'food' ? 0.34 : 0.4, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: cfg.kind === 'food' ? 'light' : 'dark', glow: 0.25 });
      // 백패널 앞면에서 6cm 띄워 z-fighting 없이, 음식 부스는 h-0.28 로 올린다
      header.position.set(0, cfg.kind === 'food' ? h - 0.26 : h - 0.46, -d / 2 + 0.16);
      group.add(header);
    }
    // 좌우 대리석 파티션 + 황동 몰딩 + 입구 아치 (뷰티 코너는 벽 없이 오픈 아일랜드)
    for (const sx of isIsland ? [] : [-1, 1]) {
      const px = sx * (w / 2 - 0.04);
      addBox(group, 0.09, h, d + 0.06, M.marble, px, h / 2, 0, { receive: true });
      addBox(group, 0.115, 0.06, d + 0.09, M.brassDim, px, h - 0.04, 0, { receive: false });
      addBox(group, 0.115, 0.1, d + 0.09, M.brassDim, px, 0.05, 0, { receive: false });
      addBox(group, 0.13, 2.48, 0.13, M.brassDim, px, 1.24, d / 2 - 0.03, { receive: false });
    }
    if (isIsland) {
      // 오픈 아일랜드 쇼케이스 — 낮은 대리석 베이스 + 유리 케이스 + 매장 위 사인
      addBox(group, w + 0.12, 0.34, d + 0.2, M.marble, 0, 0.17, 0);
      addBox(group, w + 0.16, 0.05, d + 0.24, M.brass, 0, 0.36, 0, { receive: false });
      for (const sx of [-1, 1]) addBox(group, 0.05, 2.7, 0.05, M.brassDim, sx * (w / 2 - 0.05), 1.45, 0.02, { receive: false });
      const capSign = signPlane(w * 0.88, 0.44, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: 'dark', glow: 0.22 });
      capSign.position.set(0, 2.68, 0.05);
      group.add(capSign);
      for (const sx of [-0.5, 0.5]) {
        // 백패널을 직접 때리지 않게 낮추고 매장 앞쪽으로 뺀다 (LUMIÈRE 레터링 눈뽕 방지)
        const lt = new THREE.PointLight(0xfff0d8, 2.2, 3.6, 2);
        lt.position.set(sx * w * 0.3, 2.25, 0.95);
        group.add(lt);
      }
    } else {
      addBox(group, w + 0.02, 0.075, 0.075, M.brassDim, 0, 2.5, d / 2 - 0.03, { receive: false });
      addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, 2.44, d / 2 + 0.02, { cast: false, receive: false });
    }
    // 입구 매트
    addBox(group, w - 0.5, 0.014, 0.5, M.carpet, 0, 0.012, d / 2 + 0.28, { cast: false, receive: true });
    // 프레임
    addBox(group, w, 0.1, d, M.brassDim, 0, 0.05, 0, { receive: false });
    for (const s of [-1, 1]) addBox(group, 0.06, h, d, M.brassDim, (s * (w / 2 - 0.03)), h / 2, 0, { receive: false });

    if (cfg.kind === 'beauty') {
      addBox(group, w - 0.1, 0.9, d - 0.1, M.ivory, 0, 0.45, 0);
      addBox(group, w - 0.06, 0.05, d - 0.04, M.brass, 0, 0.92, 0, { receive: false });
      // 후면 백라이트 패널
      const glowPanel = plane(w * 0.86, 1.9, new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffe8c2, emissiveIntensity: 0.34, roughness: 0.7 }), { receive: false });
      glowPanel.position.set(0, 1.6, -d / 2 + 0.125);
      group.add(glowPanel);
      for (const lv of cfg.levels) {
        if (lv.y > 1.2) addBox(group, w - 0.3, 0.04, d * 0.5, M.brassDim, 0, lv.y - 0.06, 0.02, { receive: false });
      }
      // 소형 거울
      const mirror = plane(0.34, 0.5, M.mirror, { receive: false });
      mirror.position.set(w * 0.33, 1.9, -d / 2 + 0.14);
      group.add(mirror);
      for (let i = 0; i < 3; i++) {
        addBox(group, w * 0.7, 0.03, 0.05, M.cove, 0, 1.75 + i * 0.0, 0.12, { cast: false, receive: false });
        break;
      }
    } else if (cfg.kind === 'fashion') {
      addBox(group, w, 0.12, d, M.walnut, 0, 0.06, 0, { receive: false });
      let railDone = false;   // 실사형 옷 행거는 가장 낮은 옷걸이 단 한 곳에만 (서 있는 행거 GLB)
      for (const lv of cfg.levels) {
        const lvProd = BY_ID[lv.pid];
        if (lvProd && lvProd.kind === 'garment') {
          // 행거형 의류 칸 — 가로 선반을 빼고 상단 행거 봉만 둔다(옷이 판을 관통하지 않게)
          addBox(group, w - 0.2, 0.03, 0.4, M.walnutLight, 0, lv.y - 0.03, -d * 0.18);
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w - 0.24, 11), M.brass);
          rod.rotation.z = Math.PI / 2; rod.position.set(0, lv.y + 0.60, 0.34);
          group.add(rod);
          const rodStrip = addBox(group, w - 0.2, 0.035, 0.035, M.lightStrip, 0, lv.y + 0.67, 0.34, { cast: false, receive: false });
          // 1차 실사형 교체: 낮은 옷걸이 단(lv.y=1.05) — 부스 바닥 플린스(0.12) 위에 서는 open-clothes-rail 로 봉·조명 스트립 교체
          //   높이 = 기존 봉 높이(lv.y+0.60) - 0.12 → 상품 옷걸이 높이와 정렬, 너비는 진열 span 에 맞춤(maxW)
          if (!railDone && lv.y < 1.4) {
            railDone = true;
            const sp = shelfSpanLocal(cfg);
            mountGLB(group, 'open-clothes-rail', {
              position: [(sp.x1 + sp.x2) / 2, 0.12, 0.34], size: [w, lv.y + 0.60 - 0.12, 0.5], mode: 'height', maxW: (sp.x2 - sp.x1) + 0.22,
              castShadow: true, receiveShadow: false, shadowMaxTris: 2000,
              onApplied: () => { rod.visible = false; rodStrip.visible = false; },
            });
          }
          continue;
        }
        addBox(group, w - 0.2, 0.06, d * 0.72, M.walnutLight, 0, lv.y - 0.05, 0.02);
        addBox(group, w - 0.2, 0.02, d * 0.74, M.brass, 0, lv.y - 0.012, 0.02, { receive: false });
        addBox(group, w - 0.2, 0.035, 0.035, M.lightStrip, 0, lv.y - 0.09, d * 0.34, { cast: false, receive: false });
      }
      // 마네킹은 다단 진열판 안에 세우면 판을 관통한다 — 부스 안 마네킹을 빼고
      //   진열판 위에는 소품 트레이만 놓는다 (마네킹은 꾸미기 소품으로 바닥에 따로 배치)
      addBox(group, w * 0.5, 0.05, d * 0.4, M.brass, w * 0.2, cfg.levels[0].y - 0.02, 0.02, { receive: false });
      for (const s of [-1, 1]) addBox(group, 0.05, h - 0.3, 0.05, M.brassDim, s * (w / 2 - 0.12), h / 2, d / 2 - 0.05, { receive: false });
    } else if (cfg.kind === 'food') {
      // g9: B1 식품관 — 부스 ID별 전용 집기 (베이커리·케이크 쇼케이스 / 델리 냉장 쇼케이스 / 과일 원목 진열 / 음료 냉장고 / 와인 셀러 / 오픈키친)
      cfg._backPanel = panelMat;
      buildFoodBooth(group, cfg, M, w, d, h);
    } else if (cfg.kind === 'living') {
      addBox(group, w, 0.14, d, M.walnutLight, 0, 0.07, 0, { receive: false });
      for (const lv of cfg.levels) {
        addBox(group, w - 0.2, 0.05, d * 0.7, M.walnut, 0, lv.y - 0.04, 0.02);
        addBox(group, w - 0.2, 0.02, d * 0.72, M.brass, 0, lv.y - 0.005, 0.02, { receive: false });
      }
      const rug = plane(w * 0.8, d * 0.5, M.carpet, { rx: -Math.PI / 2, receive: true });
      rug.position.set(0, 0.02, d * 0.1);
      group.add(rug);
    }
    group.updateMatrixWorld(true);

    // 전용 스톡 랙(창고) — 부스 안쪽 한쪽 끝
    const rack = buildStockRack(group, M, mod, cfg, fl, W);

    // shelves + slots (스톡 랙 반대쪽에 진열)
    const shelves = [];
    const spanInfo = shelfSpanLocal(cfg);
    const sx1 = spanInfo.x1, sx2 = spanInfo.x2;
    const span = sx2 - sx1, midX = (sx1 + sx2) / 2;
    cfg.levels.forEach((lv, li) => {
      const prod = BY_ID[lv.pid];
      const slots = [];
      const locals = [];
      for (let i = 0; i < lv.slots; i++) {
        const t = (i + 0.5) / lv.slots;
        // food 부스는 상품을 선반 앞쪽(황동 턱 바로 뒤)에 올려 아래에서 올려다볼 때 턱에 가려 파묻힌 것처럼 보이지 않게
        const local = new THREE.Vector3(sx1 + span * t, lv.y + 0.008 + (cfg.kind === 'food' ? 0.018 : 0), cfg.kind === 'food' ? 0.31 : cfg.kind === 'beauty' && lv.y > 1.2 ? -0.05 : 0.02);
        const world = group.localToWorld(local.clone());
        world.y = group.position.y + local.y;
        slots.push(world);
        locals.push(local);
      }
      const s = {
        id: cfg.id + '_' + li, boothId: cfg.id, brand: cfg.brand, productId: null, tier: prod.id,
        rod: prod.kind === 'garment',   // 옷걸이 봉 단 — 선반 판이 없으니 옷걸이 상품만
        zone, floor: fl,
        max: lv.slots, items: [], slots, localSlots: locals, active: false, level: li, y: lv.y,
        label: prod.short, booth: cfg, group, slotPid: new Array(lv.slots).fill(null), everStocked: false,
      };
      // 인터랙션 타깃
      const target = new THREE.Mesh(new THREE.BoxGeometry(span * 1.05, 0.4, d * 0.7), M.invisible);
      target.position.set(midX, lv.y - 0.1, 0.1);
      target.userData = { kind: 'shelf', shelf: s };
      group.add(target);
      W.interactables.push(target);
      // 하이라이트
      const hMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.95, 0.36), hMat);
      hl.position.set(midX, lv.y + 0.06, d / 2 + 0.02);
      group.add(hl);
      s.highlight = hl; s.hlMat = hMat; s.target = target;
      // 매대 ESL 가격표 — 선반 앞면 오른쪽 끝 (음식 부스 턱 z=0.50 · 패션/리빙 선반 앞 z≈0.38)
      const eslZ = cfg.kind === 'food' ? 0.545 : (prod && prod.kind === 'garment' ? 0.50 : 0.44);
      addShelfEsl(W, group, s, midX + span / 2 - 0.20, lv.y - 0.105, eslZ, 0.34, 0.128);
      // 빈 칸(슬롯) 목록
      s.emptySlots = () => {
        const out = [];
        for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i);
        return out;
      };
      // 상품을 특정 칸에 진열한다 (칸 번호 없으면 빈 칸 아무 데나)
      s.addItem = (animate = true, pid = null, slotIndex = null) => {
        if (!s.active) return false;
        const p = pid || s.productId || s.tier;
        if (!p) return false;
        // 선반 판이 있는 단에 긴 옷걸이 상품을 꽂으면 옷이 판을 뚫는다 → 거절(다른 칸으로)
        if (BY_ID[p] && BY_ID[p].kind === 'garment' && !s.rod) return false;
        let si = slotIndex;
        if (si == null) {
          const empties = s.emptySlots();
          if (!empties.length) return false;
          si = empties[0];
        }
        if (si < 0 || si >= s.max || s.slotPid[si] != null) return false;
        const prod = BY_ID[p];
        const mesh = buildItemMeshSafe(prod);
        const local = s.localSlots[si];
        mesh.position.copy(local);
        // 자로 잰 듯 가지런히 — 흩뿌리기·랜덤 회전 없이 칸 중앙에 정면 정렬.
        // 칸이 많을수록 상품을 조금씩 줄이고, 칸 간격보다 넓은 상품은 더 줄여
        //   이웃 칸·옆 기둥·가벽을 뚫지 않게 한다.
        let SC = s.max <= 6 ? 1.38 : 1.38 * Math.pow(6 / s.max, 0.55);
        SC = fitScaleToSlots(s.localSlots, SC, prod);
        // 옷걸이형은 봉 앞으로 내밀고 높이를 줄여 위 선반 판을 뚫지 않게 한다
        if (prod.kind === 'garment') { mesh.position.z += 0.32; SC = Math.min(SC, 0.95); }
        mesh.rotation.y = Math.PI;
        mesh.userData.slotIndex = si;
        mesh.userData.pid = p;
        mesh.userData.shelfRef = s;
        group.add(mesh);
        s.items.push(mesh);
        s.slotPid[si] = p;
        s.productId = p;
        s.label = prod.short;
        s.everStocked = true;          // 한 번이라도 진열된 적 있어야 ‘품절’로 센다 (빈 새 진열대는 품절 아님)
        syncShelfEsl(s);
        mesh.scale.setScalar(SC);
        if (animate) {
          mesh.scale.setScalar(0.05);
          W.addAnim(0.24, (k) => { mesh.scale.setScalar((0.05 + k * 0.95 + Math.sin(k * Math.PI) * 0.05) * SC); }, () => mesh.scale.setScalar(SC));
        }
        return true;
      };
      // 재고 0이 된 칸은 다시 '비어 있음'으로 돌아간다
      s.takeItem = (pid = null) => {
        const cand = s.items.filter((m) => !pid || m.userData.pid === pid);
        if (!cand.length) return null;
        const mesh = cand[Math.floor(Math.random() * cand.length)];
        const idx = s.items.indexOf(mesh);
        if (idx >= 0) s.items.splice(idx, 1);
        const si = mesh.userData.slotIndex;
        if (!s.items.some((m) => m.userData.slotIndex === si)) s.slotPid[si] = null;
        const got = mesh.userData.pid;
        W.addAnim(0.2, (k) => { mesh.scale.setScalar(1 - k); }, () => group.remove(mesh));
        if (!s.items.length) { s.productId = null; s.label = ''; }
        else if (s.productId === got && !s.items.some((m) => m.userData.pid === got)) s.productId = s.items[0].userData.pid;
        syncShelfEsl(s);
        return got;
      };
      s.pickPid = () => (s.items.length ? s.items[Math.floor(Math.random() * s.items.length)].userData.pid : null);
      s.free = () => s.emptySlots().length;
      s.accepts = (pid) => (!BY_ID[pid] || BY_ID[pid].kind !== 'garment' || s.rod) && (s.emptySlots().length > 0 || s.slotPid.includes(pid));
      s.clearItems = () => {
        for (const m of [...s.items]) group.remove(m);
        s.items = [];
        s.slotPid.fill(null);
        s.productId = null;
        s.everStocked = false;        // 재고를 창고로 되돌리는 등 ‘비운’ 상태는 품절이 아니다
        syncShelfEsl(s);
      };
      shelves.push(s);
      W.shelves.push(s);
    });
    // B1 직접 채우기 — bo_grocer 앞 72칸(3단×8면×깊이3) 냉장 곤돌라를 같은 부스 진열대 목록에 추가한다
    if (cfg.id === GONDOLA.boothId) {
      const gs = buildGrocerGondola(W, group, cfg, M);
      shelves.push(gs);
      W.shelves.push(gs);
    }
    // 입구 스탠드 지점
    for (const s of shelves) {
      if (s.isGondola) continue;   // 곤돌라 스탠드는 곤돌라 남쪽 정면(자기 stand 유지)
      s.stand = { x: mod.stand.x, z: mod.stand.z, yaw: faceYaw + Math.PI };
    }
    // 콜라이더
    const halfW = (cfg.face === 'S' || cfg.face === 'N') ? w / 2 : d / 2;
    const halfD = (cfg.face === 'S' || cfg.face === 'N') ? d / 2 : w / 2;
    const col = W.addCollider(cfg.x - halfW - 0.04, cfg.x + halfW + 0.04, cfg.z - halfD - 0.04, cfg.z + halfD + 0.04, {
      floor: fl, tag: 'booth-' + cfg.id, active: false, kind: 'booth',
    });
    /* P1: B1 식품 부스의 정적 고정물(하부장·진열 단·프레임·창고 벽)을 재질별로 병합한다.
       이 시점의 부스 그룹에는 상품 슬롯 아이템·재고 상자(나중에 동적 추가)가 없고, 하이라이트(투명)·상호작용
       타깃(W.interactables)·유리·발광 LED·메뉴판·간판(투명)·GLB 마운트는 mergeStaticGroup 이 분리 유지한다. */
    if (fdef.id === 'B1') {
      W.boothMerge = W.boothMerge || {};
      W.boothMerge[cfg.id] = mergeStaticGroup(group, { skip: new Set(W.interactables || []) });
    }
    W.booths.push({
      ...cfg, group, shelves, colliders: [col], mod, rack,
      floorY: y0, floor: fl, floorId: fdef.id,
      zone,
    });
  }
}

function require_brand(id) {
  return BRAND_BY_ID[id] || null;
}

/* ================= 1F 부티크 프리팹 (1구역 1브랜드) =================
   · 벽면 풀 진열장 8칸(3+3+2) + 중앙 아일랜드 매대 6칸 = 14칸
   · 대리석·유리·골드 톤, 벽면 백월 스카시 로고, 테스터·거울, 하부 스톡 캐비닛
   · 아일랜드 사방 1.8m 통로 — 진열장·아일랜드·옆 파티션에만 콜라이더(부스 안쪽은 걷는다)
   · 작은 소품은 castShadow=false (PC 프레임 보호) */
const BQ = { wallD: 0.52, islandW: 2.0, islandD: 1.2, islandH: 0.95, aisle: 1.8, sideZ: 1.7 };

function buildBoutique(scene, W, M, cfg) {
  const fl = cfg.floor === undefined ? 0 : cfg.floor;
  const fdef = floorOf(fl);
  const y0 = floorY(fl);
  const faceYaw = FACE_YAW[cfg.face];
  const lux = cfg.kind === 'boutique-lux';
  const brand = BY_ID[cfg.levels[0].pid];
  const binfo = BRAND_BY_ID[brand.brand];
  const zone = binfo ? binfo.zone : 'starter';
  const w = cfg.w, d = cfg.d;
  const group = new THREE.Group();
  group.position.set(cfg.x, y0, cfg.z);
  group.rotation.y = faceYaw;
  group.visible = false;
  scene.add(group);
  const mod = boothModule({ ...cfg, floor: fl });
  const bo = { colliders: [] };

  const H = lux ? 2.86 : 2.52;           // 벽면 진열장 높이
  const D = BQ.wallD;
  const zB = -d / 2;                     // 건물 벽 쪽
  const zF = zB + D;                     // 진열장 앞면
  const islW = BQ.islandW, islD = BQ.islandD, islH = BQ.islandH;
  const islZ = zF + BQ.aisle + islD / 2; // 아일랜드 중심 (뒤 1.8m 확보)
  const yCanopy = 3.58;
  const flat = { cast: false, receive: false };
  const wDisp = 4.0;                     // 벽면 진열장 몸통 폭 (양옆은 대리석 아트 패널)
  const shelfW = wDisp - 0.34;
  const shelfZ = zF + 0.05;

  // ── 바닥 인서트 (브랜드 구역)
  const inset = plane(w - 0.12, d - 0.12, lux ? M.floor2 : M.champagneMarble, { rx: -Math.PI / 2, receive: true });
  inset.position.set(0, 0.016, 0);
  group.add(inset);
  // 입구 황동 문턱
  addBox(group, w - 1.1, 0.026, 0.10, M.brass, 0, 0.02, d / 2 - 0.05, flat);

  // ── 벽면 진열장: 백패널 + 백라이트 니치 + 상단 크라운
  addBox(group, w, H, 0.07, lux ? M.cream : M.champagneLight, 0, H / 2, zB + 0.035);
  const nicheMat = new THREE.MeshStandardMaterial({ color: 0xfdf8ee, emissive: 0xffe7c2, emissiveIntensity: 0.42, roughness: 0.75 });
  const nicheH = H - 1.26;
  const niche = plane(wDisp - 0.26, nicheH, nicheMat, { receive: false });
  niche.position.set(0, 0.96 + nicheH / 2, zB + 0.076);
  group.add(niche);
  // 진열장 몸통 좌우 + 양옆 대리석 아트 패널
  for (const sx of [-1, 1]) {
    addBox(group, 0.09, H, D, lux ? M.walnut : M.champagneStone, sx * (wDisp / 2 - 0.045), H / 2, zB + D / 2);
    addBox(group, (w - wDisp) / 2 - 0.05, H - 0.1, D - 0.04, lux ? M.wallPanel : M.champagnePanel, sx * (wDisp / 2 + (w - wDisp) / 4), (H - 0.1) / 2, zB + D / 2 - 0.02, { cast: true, receive: true });
    addBox(group, (w - wDisp) / 2 - 0.02, 0.03, D, M.brassDim, sx * (wDisp / 2 + (w - wDisp) / 4), H - 0.03, zB + D / 2, flat);
  }
  addBox(group, w, 0.20, D + 0.05, lux ? M.cream : M.champagneLight, 0, H - 0.10, zB + D / 2);
  addBox(group, w + 0.03, 0.035, D + 0.07, M.brass, 0, H + 0.015, zB + D / 2, flat);
  // 하부 스톡 캐비닛 (앞면 열림)
  addBox(group, wDisp, 0.10, D, lux ? M.walnut : M.champagneOak, 0, 0.05, zB + D / 2);
  addBox(group, wDisp, 0.06, D - 0.02, M.brassDim, 0, 0.95, zB + D / 2);
  // S1: 캐비닛 안이 너무 어두워 상자가 안 보이던 문제 — 밝은 우드 백판(약한 자체발광) + 중간 조명 스트립 추가
  const cabBackMat = M.walnutLight.clone();
  cabBackMat.color.setHex(0xb9986c);
  cabBackMat.emissive = new THREE.Color(0xfff0d8);
  cabBackMat.emissiveIntensity = 0.32;
  addBox(group, wDisp - 0.10, 0.86, 0.03, cabBackMat, 0, 0.52, zB + 0.11, flat);
  addBox(group, wDisp - 0.26, 0.02, 0.03, M.lightStrip, 0, 0.86, zB + D - 0.06, flat);
  addBox(group, wDisp - 0.26, 0.02, 0.03, M.lightStrip, 0, 0.50, zB + D - 0.07, flat);
  for (const sx of [-0.66, 0.66]) addBox(group, 0.035, 0.84, D - 0.08, M.brassDim, sx, 0.52, zB + D / 2 - 0.02, flat);

  // ── 벽면 진열 선반 3단 — 단의 상품이 옷걸이형(garment)이면 선반 판을 빼고 행거 봉만 둔다
  //   (예전엔 코트·원피스가 아래 선반 판을 그대로 뚫고 내려왔다)
  for (const lv of cfg.levels) {
    const lvP = BY_ID[lv.pid];
    if (lvP && lvP.kind === 'garment') {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, shelfW, 10), M.brass);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, lv.y + 0.60, shelfZ + 0.46);
      group.add(rod);
      addBox(group, shelfW, 0.03, 0.035, M.lightStrip, 0, lv.y + 0.67, shelfZ + 0.46, flat);
      addBox(group, shelfW, 0.05, 0.42, M.brassDim, 0, lv.y - 0.62, shelfZ + 0.16, { cast: false, receive: true });
      continue;
    }
    addBox(group, shelfW, 0.045, 0.42, M.brassDim, 0, lv.y - 0.02, shelfZ + 0.16, { cast: false, receive: true });
    addBox(group, shelfW - 0.18, 0.022, 0.04, M.lightStrip, 0, lv.y - 0.075, shelfZ + 0.315, flat);
  }

  // 진열 칸 단상 — 상품마다 작은 황동 플린스 (옷걸이 단은 봉에 거니 생략)
  for (const lv of cfg.levels) {
    const lvP0 = BY_ID[lv.pid];
    if (lvP0 && lvP0.kind === 'garment') continue;
    const n = lv.slots;
    const span = shelfW - 0.72;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      addBox(group, 0.30, 0.026, 0.26, M.brassDim, -span / 2 + span * t, lv.y + 0.014, shelfZ + 0.16, flat);
    }
  }

  // ── 백월 스카시 로고 (발광 패널 + 금속 레터링)
  const logoY = H + 0.46;
  addBox(group, w * 0.82, 0.76, 0.05, lux ? M.ivory : M.champagneLight, 0, logoY, zB + 0.10, flat);
  addBox(group, w * 0.82 + 0.04, 0.028, 0.065, M.brass, 0, logoY + 0.39, zB + 0.10, flat);
  addBox(group, w * 0.82 + 0.04, 0.028, 0.065, M.brass, 0, logoY - 0.39, zB + 0.10, flat);
  const logo = signPlane(w * 0.76, 0.54, brand.brandName, `${brand.deptName} · ${fdef.id}`, { tone: 'dark', glow: 0.3 });
  logo.position.set(0, logoY, zB + 0.13);
  group.add(logo);

  // ── 옆 파티션 (부티크 경계) + 상단 캐노피
  for (const sx of [-1, 1]) {
    // MGD-1F-RENEWAL-001 시안 A — bo_atelier 의 좌·우 월넛 옆 파티션(로비에서 '빈 검정 판'처럼 보이던 판)을 통째 제거(메시·콜라이더)
    if (cfg.id === 'bo_atelier') continue;
    addBox(group, 0.10, 2.46, BQ.sideZ, lux ? M.walnut : M.champagneStone, sx * (w / 2 - 0.05), 1.23, zB + BQ.sideZ / 2);
    addBox(group, 0.14, 0.05, BQ.sideZ + 0.02, M.brass, sx * (w / 2 - 0.05), 2.48, zB + BQ.sideZ / 2, flat);
    addBox(group, 0.16, 0.08, BQ.sideZ + 0.02, M.brassDim, sx * (w / 2 - 0.05), 0.04, zB + BQ.sideZ / 2, flat);
  }
  /* MGD-1F-CLEANUP-001 (2027-01-01) — bo_lum·bo_atelier 부티크 지붕(캐노피 yCanopy 3.51~3.65m) 숨김.
     · 2F 바닥이 z 2.03 에서 끝나 이 두 부티크 지붕은 로비 위에 판자만 떠 있었고, 지붕이 백월 로고판(높이 2.93~3.71)을 가로질러
       DIORR 글자 윗부분을 잘라먹었다(2F 천장·임시 천장과는 별개 문제 — 임시 천장은 WALL-001 설계대로 유지).
     · 이 두 곳만 지붕 판자 구성(메인 슬래브 · 딥그린 상판 · 황동 테두리 4개 · 코브 등 2개)을 visible=false 로 숨겨 로고를 온전히 노출한다.
       메시를 아예 안 만들면 Merge·테스트·후속 룸 공사에서 다시 켤 수 없으므로 유지하고 숨김만 한다(그림자 대리 메시·드로우콜에서도 빠짐).
     · 룸 전환(2차 PR)으로 벽이 지붕을 받치게 되면 이 목록만 다시 켜면 된다. */
  const hideCanopy = cfg.id === 'bo_lum' || cfg.id === 'bo_atelier';
  const canopyParts = [];
  canopyParts.push(addBox(group, w + 0.16, 0.14, d + 0.16, lux ? M.cream : M.champagneLight, 0, yCanopy, 0, { cast: false, receive: true }));
  // 2026-12-19: 캐노피 윗면 마감 — 2F(에스컬레이터 상단)에서 내려다보면 맨 크림 판 윗면이 '떠 있는 회색 슬래브'처럼 보였다.
  //   딥그린 지붕 + 황동 테두리로 마감해 2F에서도 부티크 지붕으로 읽히게 한다(1F 아래에서는 안 보임).
  canopyParts.push(addBox(group, w - 0.12, 0.05, d - 0.12, M.deepGreen, 0, yCanopy + 0.095, 0, { cast: false, receive: false }));
  for (const [bw, bd, bx, bz] of [[w - 0.02, 0.07, 0, d / 2 - 0.06], [w - 0.02, 0.07, 0, -d / 2 + 0.06], [0.07, d - 0.18, w / 2 - 0.06, 0], [0.07, d - 0.18, -w / 2 + 0.06, 0]]) {
    canopyParts.push(addBox(group, bw, 0.07, bd, M.brassDim, bx, yCanopy + 0.10, bz, { cast: false, receive: false }));
  }
  canopyParts.push(addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, yCanopy - 0.10, d / 2 - 0.35, flat));
  canopyParts.push(addBox(group, w - 0.3, 0.03, 0.05, M.cove, 0, yCanopy - 0.10, zB + 0.30, flat));
  if (hideCanopy) for (const m of canopyParts) m.visible = false;
  W.boothCanopy = W.boothCanopy || {};
  W.boothCanopy[cfg.id] = { hidden: hideCanopy, parts: canopyParts.length };

  // ── 중앙 아일랜드 매대 (테스터 · 거울 · 6칸)
  const ig = new THREE.Group();
  ig.name = 'booth-island-rig:' + cfg.id;
  ig.position.set(0, 0, islZ);
  group.add(ig);
  // 실사형 1차 교체: 아일랜드 몸통은 GLB 로 바뀐다(준비 전·실패 시 아래 대리석 몸통이 폴백)
  const islBody = [];
  islBody.push(addBox(ig, islW + 0.08, 0.07, islD + 0.08, M.brassDim, 0, 0.035, 0, flat));
  islBody.push(addBox(ig, islW, islH - 0.10, islD, M.marblePlain, 0, (islH - 0.10) / 2 + 0.07, 0));
  islBody.push(addBox(ig, islW + 0.10, 0.06, islD + 0.10, M.marblePlain, 0, islH, 0, { cast: true, receive: true }));
  islBody.push(addBox(ig, islW + 0.12, 0.025, islD + 0.12, M.brass, 0, islH - 0.035, 0, flat));
  const iPlate = signPlane(islW * 0.62, 0.17, brand.brandName, null, { tone: 'light', glow: 0.35, px: 512 });
  iPlate.position.set(0, islH - 0.34, islD / 2 + 0.012);
  ig.add(iPlate);
  // 뒤쪽 유리 라이저 + 거울 + 테스터 트레이
  const rz = -islD / 2 + 0.11;
  addBox(ig, islW - 0.36, 0.32, 0.05, M.glassCase, 0, islH + 0.18, rz, flat);
  addBox(ig, islW - 0.34, 0.04, 0.20, M.brassDim, 0, islH + 0.35, rz, flat);
  const mir = plane(islW - 0.52, 0.24, M.mirror, { receive: false });
  mir.position.set(0, islH + 0.19, rz + 0.035);
  ig.add(mir);
  for (const sx of [-1, 1]) addBox(ig, 0.035, 0.32, 0.05, M.brassDim, sx * (islW / 2 - 0.20), islH + 0.18, rz, flat);
  // 라이저 위 테스터 3병 + 카드
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.12, 10), M.glassCase);
    b.position.set(-0.42 + i * 0.24, islH + 0.42, rz);
    b.castShadow = false; b.receiveShadow = false;
    ig.add(b);
  }
  const tester = signPlane(0.40, 0.10, 'TESTER', null, { tone: 'light', glow: 0.25, serif: false, px: 256 });
  tester.position.set(islW * 0.30, islH - 0.19, islD / 2 + 0.014);
  ig.add(tester);
  // 아일랜드 좌우 모서리 화장품 스탠드 (작은 그림자 없는 소품) — GLB 상판(0.98m) 위 높이로
  addBox(ig, 0.30, 0.02, 0.24, M.brassDim, -islW / 2 + 0.28, islH + 0.04, -0.18, flat);
  addBox(ig, 0.30, 0.02, 0.24, M.brassDim, islW / 2 - 0.28, islH + 0.04, -0.18, flat);

  /* 실사형 아일랜드 GLB — 뷰티 부티크 = island-display-table(전자제품 더미 제거) · 명품 부티크 = glass-jewelry-display-case
     · 크기 [islW=2.0, 0.98, 1.08] · 상판 0.98m(기존 상판 윗면 0.98 · 상품 슬롯 0.995 와 정합) · 앞면 +0.54
     · 붙으면 대리석 몸통을 숨기고 브랜드 명판·TESTER 표기를 새 앞면에 맞춘다(라이저는 기존 rz 그대로 새 깊이 안에 들어온다) */
  {
    const ISL_D2 = 1.08, frontZ = ISL_D2 / 2;
    mountGLB(ig, lux ? 'glass-jewelry-display-case' : 'island-display-table', {
      position: [0, 0, 0], size: [islW, 0.98, ISL_D2], mode: 'stretch', castShadow: true, receiveShadow: false,
      onApplied: () => {
        for (const m of islBody) m.visible = false;
        iPlate.position.z = frontZ + 0.012;
        tester.position.z = frontZ + 0.014;
      },
    });
    // 명품 부티크 아일랜드 앞 띠(슬롯과 겹치지 않는 모서리)에 선글라스 실물 소품 2점
    if (lux) {
      mountGLB(ig, 'sunglasses', { position: [-0.80, 0.985, 0.43], yaw: 0.42, size: [0.20, 0.07, 0.175], mode: 'contain', castShadow: false, receiveShadow: false });
      mountGLB(ig, 'sunglasses', { position: [0.82, 0.985, 0.42], yaw: -0.5, size: [0.20, 0.07, 0.175], mode: 'contain', castShadow: false, receiveShadow: false });
    }
  }
  // 벽면 진열장 양옆 대리석 아트 패널에 실사형 벽걸이 거울 (ornate_mirror_01_1k · 높이 1.0m)
  for (const sx of [-1, 1]) {
    mountGLB(group, 'ornate_mirror_01_1k', {
      position: [sx * (wDisp / 2 + (w - wDisp) / 4), 1.12, zF - 0.02], yaw: 0,
      size: [0.66, 1.0, 0.04], mode: 'height', castShadow: false, receiveShadow: false,
    });
  }

  group.updateMatrixWorld(true);

  // ── 스톡 캐비닛 6칸 (진열장 하부)
  const rack = { slots: [], boxes: [] };
  const rackYs = [0.58, 0.12];   // S1: 위 칸(손닿는 높이)부터 채운다 — 예전엔 맨 아래 0.12m 부터 차서 어두운 바닥 쪽 상자가 안 보였다
  for (const y of rackYs) for (const sx of [-1.2, 0, 1.2]) rack.slots.push({ local: new THREE.Vector3(sx, y, zB + 0.34) });
  rack.group = group;
  rack.shelfYs = rackYs;
  mod.boxStand = localToWorld(cfg, 0, zF + 0.92);

  // ── 진열대(벽면 8칸 + 아일랜드 6칸)
  const shelves = [];
  // P1: 월드 좌표로 변환 — 예전엔 부티크만 로컬(0, z) 스탠드라 손님 시선·도난 마커·재고 직원 좌표가 어긋났다
  const _wsW = localToWorld(cfg, 0, zF + 1.16);
  const wallStand = { x: _wsW.x, z: _wsW.z, yaw: faceYaw + Math.PI };
  cfg.levels.forEach((lv, li) => {
    const n = lv.slots;
    const locals = [];
    const span = shelfW - 0.36;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      locals.push(new THREE.Vector3(-span / 2 + span * t, lv.y + 0.012, shelfZ + 0.16));
    }
    shelves.push(makeShelfObj(W, group, {
      id: cfg.id + '_' + li, level: li, brand: cfg.brand, boothId: cfg.id, zone, floor: fl,
      tier: lv.pid, label: BY_ID[lv.pid].short, localSlots: locals, stand: wallStand, cfg,
      hl: { w: shelfW * 0.98, h: 0.32, x: 0, y: lv.y + 0.05, z: zF + 0.40 },
      aim: { w: shelfW * 1.05, h: 0.38, d: 0.5, x: 0, y: lv.y - 0.06, z: shelfZ + 0.16 },
      // 매대 ESL — 선반 앞면 오른쪽 끝. 옷걸이 단은 옷 앞에 뜨는 행잉 태그로
      esl: (() => { const lp = BY_ID[lv.pid]; const garm = lp && lp.kind === 'garment';
        return { x: shelfW / 2 - 0.26, y: garm ? lv.y + 0.05 : lv.y - 0.105, z: garm ? zF + 0.56 : zF + 0.44, w: 0.34, h: 0.128 }; })(),
      itemScale: 2.2,
    }));
  });
  // Phase A: 아일랜드 매대도 촘촘하게 — 2줄 × 4개 = 8칸(한 줄에 같은 상품만)
  const islLocals = [];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 4; i++) {
      islLocals.push(new THREE.Vector3(-0.72 + i * 0.48, islH + 0.045, islZ + (r === 0 ? 0.26 : -0.14)));
    }
  }
  /* PR #48 자유 배치 MVP — 아일랜드 매대의 조준판·하이라이트·ESL·진열 상품을 아일랜드 전용 리그(ig)에 매단다.
     ig 를 옮기거나 90° 돌리면 자식(상품 포함)이 통째로 따라오고, s.group 은 가시성 판정용으로 부스 group 을 그대로 둔다.
     좌표(zOffset=islZ)는 부스 로컬 → ig 로컬로 makeShelfObj 안에서 옮긴다. */
  shelves.push(makeShelfObj(W, ig, {
    id: cfg.id + '_island', level: 3, brand: cfg.brand, boothId: cfg.id, zone, floor: fl,
    tier: cfg.island.pid, label: BY_ID[cfg.island.pid].short, localSlots: islLocals, cfg, island: true,
    visGroup: group, zOffset: islZ,
    stand: (() => { const w = localToWorld(cfg, 0, islZ + islD / 2 + 0.62); return { x: w.x, z: w.z, yaw: faceYaw + Math.PI }; })(),
    hl: { w: islW - 0.2, h: islD - 0.2, x: 0, y: islH + 0.06, z: islZ, flat: true },
    aim: { w: islW + 0.1, h: 0.52, d: islD + 0.1, x: 0, y: islH - 0.04, z: islZ },
    // 매대 ESL — 아일랜드 앞면 오른쪽 아래
    esl: { x: islW / 2 - 0.22, y: 0.80, z: islZ + islD / 2 + 0.03, w: 0.34, h: 0.128 },
    itemScale: 1.7,
  }));
  for (const sh of shelves) W.shelves.push(sh);

  // ── 콜라이더: 진열장 · 아일랜드 · 옆 파티션 (부스 안쪽은 통행)
  const addRect = (lx1, lx2, lz1, lz2, tag) => {
    const yaw = group.rotation.y;
    const co = Math.cos(yaw), sn = Math.sin(yaw);
    const pts = [[lx1, lz1], [lx1, lz2], [lx2, lz1], [lx2, lz2]].map(([lx, lz]) => [cfg.x + lx * co + lz * sn, cfg.z - lx * sn + lz * co]);
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const col = W.addCollider(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), { floor: fl, tag, active: false, kind: 'booth' });
    bo.colliders.push(col);
    return col;
  };
  // Phase A: 선반 판 깊이(0.42m)까지 콜라이더를 늘려 플레이어가 진열장 안으로 파고들지 못하게 한다
  addRect(-w / 2, w / 2, zB - 0.05, zF + 0.46, 'booth-display-' + cfg.id);
  const islandCol = addRect(-islW / 2 - 0.12, islW / 2 + 0.12, islZ - islD / 2 - 0.12, islZ + islD / 2 + 0.12, 'booth-island-' + cfg.id);
  for (const sx of [-1, 1]) {
    if (cfg.id === 'bo_atelier') continue;   // bo_atelier 옆 파티션 제거에 맞춰 콜라이더도 뺴다
    addRect(sx * (w / 2 - 0.10), sx * (w / 2), zB, zB + BQ.sideZ, 'booth-side-' + cfg.id);
  }

  W.booths.push({
    ...cfg, group, shelves, colliders: bo.colliders, mod, rack,
    island: { group: ig, collider: islandCol },   // PR #48 자유 배치 — 아일랜드 매대 리그·콜라이더(bo_lum MVP 대상)
    floorY: y0, floor: fl, floorId: fdef.id, zone, boutique: true,
  });
}

/* 부티크·부스 공용 진열대 객체 — buildBooths 의 진열대와 같은 API */
function makeShelfObj(W, group, o) {
  // PR #48 — zOffset: 부스 로컬 좌표로 적힌 옵션(hl·aim·esl·localSlots)을 부모 group(아일랜드 리그) 로컬로 옮긴다.
  const _zo = o.zOffset || 0;
  const localSlots = _zo ? o.localSlots.map((v) => new THREE.Vector3(v.x, v.y, v.z - _zo)) : o.localSlots;
  const n = localSlots.length;
  const slots = localSlots.map((v) => {
    const wv = group.localToWorld(v.clone());
    wv.y = group.position.y + v.y;
    return wv;
  });
  const s = {
    id: o.id, boothId: o.boothId, brand: o.brand, productId: null, tier: o.tier, zone: o.zone, floor: o.floor,
    max: n, items: [], slots, localSlots, active: false, level: o.level || 0, y: localSlots[0].y,
    label: o.label, booth: o.cfg, group: o.visGroup || group, slotPid: new Array(n).fill(null), everStocked: false,
    stand: o.stand || { x: group.position.x, z: group.position.z, yaw: group.rotation.y + Math.PI },
    isIsland: !!o.island,
  };
  // 조준 타깃
  const aim = o.aim;
  const target = new THREE.Mesh(new THREE.BoxGeometry(aim.w, aim.h, aim.d), M_INVISIBLE());
  target.position.set(aim.x, aim.y, aim.z - _zo);
  target.userData = { kind: 'shelf', shelf: s };
  group.add(target);
  W.interactables.push(target);
  // 하이라이트
  const hMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const hl = o.hl.flat ? new THREE.Mesh(new THREE.PlaneGeometry(o.hl.w, o.hl.h), hMat) : new THREE.Mesh(new THREE.PlaneGeometry(o.hl.w, o.hl.h), hMat);
  if (o.hl.flat) hl.rotation.x = -Math.PI / 2;
  hl.position.set(o.hl.x, o.hl.y, o.hl.z - _zo);
  group.add(hl);
  s.highlight = hl; s.hlMat = hMat; s.target = target;
  // 매대 ESL 가격표 — 선반 앞면 카드 + 클릭 히트박스(kind 'pricetag')
  if (o.esl) addShelfEsl(W, group, s, o.esl.x, o.esl.y, o.esl.z - _zo, o.esl.w || 0.34, o.esl.h || 0.128);

  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (s.slotPid[i] == null) out.push(i); return out; };
  s.addItem = (animate = true, pid = null, slotIndex = null) => {
    if (!s.active) return false;
    const p = pid || s.productId || s.tier;
    if (!p) return false;
    // 한 선반(1단)에는 한 가지 상품만 — 다른 상품이 이미 진열돼 있으면 거부한다
    if (s.items.some((m) => m.userData.pid !== p)) return false;
    let si = slotIndex;
    if (si == null) { const empties = s.emptySlots(); if (!empties.length) return false; si = empties[0]; }
    if (si < 0 || si >= s.max || s.slotPid[si] != null) return false;
    const prod = BY_ID[p];
    const mesh = buildItemMeshSafe(prod);
    mesh.position.copy(s.localSlots[si]);
    let base = o.itemScale || 1.38;
    let SC = s.max <= 6 ? base : base * Math.pow(6 / s.max, 0.55);
    SC = fitScaleToSlots(s.localSlots, SC, prod);
    // 옷걸이형은 봉 앞(shelfZ+0.46)으로 내밀고 높이를 줄여 위 선반 판을 뚫지 않게 한다
    if (prod.kind === 'garment') { mesh.position.z += 0.30; SC = Math.min(SC, 0.95); }
    mesh.rotation.y = Math.PI;
    mesh.userData.slotIndex = si;
    mesh.userData.pid = p;
    mesh.userData.shelfRef = s;
    group.add(mesh);
    s.items.push(mesh);
    s.slotPid[si] = p;
    s.productId = p;
    s.label = prod.short;
    s.everStocked = true;
    syncShelfEsl(s);
    mesh.scale.setScalar(SC);
    if (animate) {
      mesh.scale.setScalar(0.05);
      W.addAnim(0.24, (k) => { mesh.scale.setScalar((0.05 + k * 0.95 + Math.sin(k * Math.PI) * 0.05) * SC); }, () => mesh.scale.setScalar(SC));
    }
    return true;
  };
  s.takeItem = (pid = null) => {
    const cand = s.items.filter((m) => !pid || m.userData.pid === pid);
    if (!cand.length) return null;
    const mesh = cand[Math.floor(Math.random() * cand.length)];
    const idx = s.items.indexOf(mesh);
    if (idx >= 0) s.items.splice(idx, 1);
    const si = mesh.userData.slotIndex;
    if (!s.items.some((m) => m.userData.slotIndex === si)) s.slotPid[si] = null;
    const got = mesh.userData.pid;
    W.addAnim(0.2, (k) => { mesh.scale.setScalar(1 - k); }, () => group.remove(mesh));
    if (!s.items.length) { s.productId = null; s.label = ''; }
    else if (s.productId === got && !s.items.some((m) => m.userData.pid === got)) s.productId = s.items[0].userData.pid;
    syncShelfEsl(s);
    return got;
  };
  s.pickPid = () => (s.items.length ? s.items[Math.floor(Math.random() * s.items.length)].userData.pid : null);
  s.free = () => s.emptySlots().length;
  s.accepts = (pid) => s.emptySlots().length > 0 || s.slotPid.includes(pid);
  s.clearItems = () => {
    for (const m of [...s.items]) group.remove(m);
    s.items = [];
    s.slotPid.fill(null);
    s.productId = null;
    s.everStocked = false;
    syncShelfEsl(s);
  };
  return s;
}

/* 칸 간격·양끝 여유에 맞춰 상품 스케일을 줄인다 — 선반 밖/기둥 안으로 삐져나오지 않게 */
function fitScaleToSlots(localSlots, base, prod) {
  if (!localSlots || localSlots.length < 2 || !prod || !prod.size) return base;
  // 가장 가까운 두 칸 사이 거리(같은 줄 안에서)를 기준으로 한다
  let step = 1e9;
  for (let i = 0; i < localSlots.length; i++) {
    for (let j = i + 1; j < localSlots.length; j++) {
      const a = localSlots[i], b = localSlots[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 0.01 && d < step) step = d;
    }
  }
  if (!(step < 1e8)) return base;
  // 실사형 GLB 로 교체된 상품은 정규화된 실제 크기(glbEffSize)로 간격을 맞춘다
  const sz = productEffSize(prod);
  const widest = Math.max(sz[0], sz[2], 0.02);
  const fit = (step * 0.88) / widest;
  return Math.min(base, Math.max(0.35, fit));
}

let _invMat = null;
function M_INVISIBLE() {
  if (!_invMat) _invMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  return _invMat;
}

/* ================= 매대 ESL(전자 가격표) — 가격표 클릭 수정(MGD-PRICETAG-001) =================
   · 진열대 선반 앞면마다 작은 ESL 카드 1장 + 조준용 히트박스(userData.kind='pricetag')를 붙인다.
   · 상품별 카드 텍스처는 1장을 공유하고, 판매가가 바뀌면 refreshEslCards(pid) 가 그 자리에서 다시 그린다.
   · B1 고메이494 곤돌라 레일(24칸)도 같은 가격 소스로 다시 그린다.
   · 가격 단일 소스는 game.js 의 priceOf(pid) — buildStore 뒤 setEslPriceLookup(priceOf) 로 꽂는다. */
const ESL_TAGS = { cards: new Map(), rails: [] };
let _eslPriceLookup = null;
const ESL_FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
export function setEslPriceLookup(fn) { _eslPriceLookup = typeof fn === 'function' ? fn : null; }
export function eslPriceOf(pid) {
  const p = BY_ID[pid];
  if (!p) return 0;
  if (_eslPriceLookup) { const v = Number(_eslPriceLookup(pid)); if (Number.isFinite(v)) return v; }
  return p.price;
}
function eslRoundRect(x, px, py, pw, ph, r) {
  x.beginPath(); x.moveTo(px + r, py); x.lineTo(px + pw - r, py); x.quadraticCurveTo(px + pw, py, px + pw, py + r);
  x.lineTo(px + pw, py + ph - r); x.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
  x.lineTo(px + r, py + ph); x.quadraticCurveTo(px, py + ph, px, py + ph - r);
  x.lineTo(px, py + r); x.quadraticCurveTo(px, py, px + r, py); x.closePath();
}
function drawEslCard(c, pid) {
  const p = BY_ID[pid];
  if (!p) return;
  const price = eslPriceOf(pid);
  c.price = price;
  const x = c.ctx, cw = c.cv.width, ch = c.cv.height;
  x.clearRect(0, 0, cw, ch);
  const pad = 8, r = 26;
  // 매트 웜 아이보리 카드 + 얇은 브론즈 헤어라인 (B1 고메이494 ESL 카드와 같은 톤)
  const cg = x.createLinearGradient(0, pad, 0, ch - pad);
  cg.addColorStop(0, '#f8f4eb'); cg.addColorStop(0.55, '#f0ebe1'); cg.addColorStop(1, '#e8e1d4');
  eslRoundRect(x, pad, pad, cw - pad * 2, ch - pad * 2, r);
  x.fillStyle = cg; x.fill();
  x.lineWidth = 4; x.strokeStyle = 'rgba(60,50,38,0.46)'; x.stroke();
  // 왼쪽 얇은 브론즈 액센트 틱
  x.fillStyle = 'rgba(168,135,74,0.95)'; eslRoundRect(x, 24, 34, 8, ch - 68, 4); x.fill();
  x.textAlign = 'left'; x.textBaseline = 'middle';
  // 품목명 — 카드 폭에 맞게 자동 축소
  let nameSize = 44;
  x.font = '600 ' + nameSize + 'px ' + ESL_FONT;
  while (nameSize > 26 && x.measureText(p.short).width > cw - 118) { nameSize -= 2; x.font = '600 ' + nameSize + 'px ' + ESL_FONT; }
  x.fillStyle = '#443d33';
  x.fillText(p.short, 46, 62);
  // 판매가 — 또렷한 800 웨이트
  const priceTxt = '₩' + Math.round(price).toLocaleString('ko-KR');
  let priceSize = 68;
  x.font = '800 ' + priceSize + 'px ' + ESL_FONT;
  while (priceSize > 36 && x.measureText(priceTxt).width > cw - 112) { priceSize -= 3; x.font = '800 ' + priceSize + 'px ' + ESL_FONT; }
  x.fillStyle = '#14120e';
  x.fillText(priceTxt, 44, 136);
  // 권장가 대비 비율 — 오른쪽 아래 작게
  const ratio = p.price ? Math.round(price / p.price * 100) : 100;
  x.textAlign = 'right'; x.font = '600 30px ' + ESL_FONT;
  x.fillStyle = ratio > 105 ? '#a63b2a' : ratio < 90 ? '#1f7a4d' : '#6b6257';
  x.fillText(ratio + '%', cw - 34, 152);
}
function eslCard(pid) {
  let c = ESL_TAGS.cards.get(pid);
  if (c) return c;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  c = { cv, ctx: cv.getContext('2d'), tex, mat, pid };
  drawEslCard(c, pid);
  ESL_TAGS.cards.set(pid, c);
  return c;
}
/* 판매가 변경 직후 — 해당 상품 카드(없으면 전체)와 곤돌라 레일을 즉시 다시 그린다 */
export function refreshEslCards(pid) {
  let n = 0;
  if (pid != null) {
    const c = ESL_TAGS.cards.get(pid);
    if (c) { drawEslCard(c, pid); c.tex.needsUpdate = true; n++; }
  } else {
    for (const [id, c] of ESL_TAGS.cards) { drawEslCard(c, id); c.tex.needsUpdate = true; n++; }
  }
  for (const r of ESL_TAGS.rails) {
    if (pid == null || r.pids.includes(pid)) { r.redraw(); n++; }
  }
  return n;
}
/* 진열대 선반 앞면에 ESL 카드 1장 + 조준 히트박스 + 호버 하이라이트를 붙인다 */
function addShelfEsl(W, group, shelf, x, y, z, w = 0.34, h = 0.128) {
  const pid = shelf.productId || shelf.tier;
  if (!BY_ID[pid]) return null;
  const card = eslCard(pid);
  const mesh = plane(w, h, card.mat, { receive: false });
  mesh.position.set(x, y, z);
  mesh.userData.noMerge = true;
  mesh.name = 'esl-card:' + shelf.id;
  group.add(mesh);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const hl = plane(w + 0.055, h + 0.04, hlMat, { receive: false });
  hl.position.set(x, y, z - 0.004);
  hl.userData.noMerge = true; hl.visible = false;
  group.add(hl);
  // 조준용 히트박스 — 카드보다 살짝 크고 앞(z+0.02)에 두어 시선을 두면 진열대 조준판보다 먼저 잡힌다
  const hit = addBox(group, w + 0.07, h + 0.045, 0.05, M_INVISIBLE(), x, y, z + 0.02, { cast: false, receive: false });
  hit.userData = { kind: 'pricetag', shelf, pid, esl: null };
  W.interactables.push(hit);
  shelf.esl = { mesh, hit, hl, hlMat, pid, card };
  hit.userData.esl = shelf.esl;
  return shelf.esl;
}
/* 진열 상품이 바뀌면 ESL 카드도 그 상품 것으로 교체 */
function syncShelfEsl(shelf) {
  const e = shelf && shelf.esl;
  if (!e) return;
  const pid = shelf.productId || shelf.tier;
  e.hit.userData.pid = BY_ID[pid] ? pid : null;
  if (!BY_ID[pid]) { e.mesh.visible = false; return; }
  e.mesh.visible = true;
  if (e.pid !== pid) { e.pid = pid; e.mesh.material = eslCard(pid).mat; }
}

/* ================= PR #53 — 1F 스타터룸(LUMIÈRE) 매대 추가 구매용 독립 매대 빌더 =================
   · buildBoutique 아일랜드에서 이미 쓰는 대리석·황동·유리 연출(addBox/signPlane)과 makeShelfObj(슬롯·진열·ESL·조준·하이라이트)를
     그대로 재사용한다. 신규 GLB 의존 0 — new THREE.Mesh 생성자 추가 0(addBox·plane 헬퍼만 사용, lighting_tone T7 불변).
   · 리그(rig)는 1F 층 그룹에 월드 좌표로 놓고, placement.js 가 applyUnitTransform 으로 이동·회전·스탠드·슬롯을 동기화한다.
   · spec = placement.js ADDED_SHELF_CATALOG 항목 { id, tier, w, d, height, ... } · id = 'shelf:add:<type>_<n>' */
export function buildAddedShelf(W, spec, id) {
  const M = W.M;
  const booth = W.booths.find((b) => b.id === 'bo_lum') || null;
  const host = (W.floorGroups && W.floorGroups['1F']) || W.scene || (booth && booth.group) || null;
  if (!host) return null;
  const rig = new THREE.Group();
  rig.name = 'added-shelf:' + id;
  host.add(rig);
  const flat = { cast: false, receive: false };
  const bw = spec.w - 0.14, bd = spec.d - 0.14;   // 몸통은 콜라이더 발자국보다 사방 0.07m 작게
  const localSlots = [];
  let hl = null, aim = null, esl = null;
  const tier = BY_ID[spec.tier] ? spec.tier : null;
  if (spec.id === 'stand') {
    const topY = 0.82;
    addBox(rig, bw + 0.06, 0.06, bd + 0.06, M.brassDim, 0, 0.03, 0, flat);
    addBox(rig, bw, 0.71, bd, M.marblePlain, 0, 0.415, 0);
    addBox(rig, bw + 0.06, 0.05, bd + 0.06, M.marblePlain, 0, topY - 0.025, 0, { cast: true, receive: true });
    addBox(rig, bw + 0.08, 0.025, bd + 0.08, M.brass, 0, topY - 0.062, 0, flat);
    addBox(rig, bw - 0.20, 0.24, 0.04, M.glassCase, 0, topY + 0.12, -bd / 2 + 0.06, flat);
    addBox(rig, bw - 0.18, 0.03, 0.16, M.brassDim, 0, topY + 0.255, -bd / 2 + 0.06, flat);
    const plate = signPlane(bw * 0.42, 0.11, 'LUMIÈRE', null, { tone: 'light', glow: 0.22, px: 256 });
    plate.position.set(0, topY - 0.26, bd / 2 + 0.012);
    rig.add(plate);
    for (let i = 0; i < 6; i++) localSlots.push(new THREE.Vector3(-0.525 + i * 0.21, topY + 0.012, 0.02));
    hl = { w: bw - 0.16, h: bd - 0.16, x: 0, y: topY + 0.05, z: 0, flat: true };
    aim = { w: bw + 0.1, h: 0.52, d: bd + 0.1, x: 0, y: topY - 0.04, z: 0 };
    esl = { x: bw / 2 - 0.22, y: topY - 0.13, z: bd / 2 + 0.03, w: 0.34, h: 0.128 };
  } else if (spec.id === 'table') {
    const topY = 0.95;
    addBox(rig, bw + 0.08, 0.07, bd + 0.08, M.brassDim, 0, 0.035, 0, flat);
    addBox(rig, bw, topY - 0.10, bd, M.marblePlain, 0, (topY - 0.10) / 2 + 0.07, 0);
    addBox(rig, bw + 0.10, 0.06, bd + 0.10, M.marblePlain, 0, topY, 0, { cast: true, receive: true });
    addBox(rig, bw + 0.12, 0.025, bd + 0.12, M.brass, 0, topY - 0.035, 0, flat);
    const plate = signPlane(bw * 0.42, 0.15, 'LUMIÈRE', null, { tone: 'light', glow: 0.25, px: 512 });
    plate.position.set(0, topY - 0.34, bd / 2 + 0.012);
    rig.add(plate);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) localSlots.push(new THREE.Vector3(-0.72 + i * 0.48, topY + 0.045, r === 0 ? 0.26 : -0.14));
    hl = { w: bw - 0.2, h: bd - 0.2, x: 0, y: topY + 0.06, z: 0, flat: true };
    aim = { w: bw + 0.1, h: 0.52, d: bd + 0.1, x: 0, y: topY - 0.04, z: 0 };
    esl = { x: bw / 2 - 0.22, y: 0.80, z: bd / 2 + 0.03, w: 0.34, h: 0.128 };
  } else {
    // tier — 2단 진열장 (아래 1단 5칸 + 위 2단 5칸)
    const baseY = 0.85, topY = 1.43;
    addBox(rig, bw + 0.06, 0.06, bd + 0.06, M.brassDim, 0, 0.03, 0, flat);
    addBox(rig, bw, 0.76, bd, M.marblePlain, 0, 0.44, 0);
    addBox(rig, bw + 0.06, 0.045, bd + 0.06, M.marblePlain, 0, baseY - 0.0225, 0, { cast: true, receive: true });
    addBox(rig, bw + 0.08, 0.025, bd + 0.08, M.brass, 0, baseY - 0.06, 0, flat);
    addBox(rig, bw, 0.90, 0.05, M.marblePlain, 0, 1.27, -bd / 2 + 0.03, { receive: false });
    addBox(rig, bw - 0.04, 0.04, bd - 0.06, M.marblePlain, 0, topY - 0.02, 0.02, { cast: true, receive: true });
    addBox(rig, bw + 0.02, 0.025, bd, M.brass, 0, topY - 0.058, 0.02, flat);
    addBox(rig, bw + 0.04, 0.06, bd + 0.04, M.brass, 0, 1.73, 0, flat);
    addBox(rig, bw - 0.28, 0.025, 0.04, M.lightStrip, 0, topY - 0.11, -bd / 2 + 0.075, flat);
    addBox(rig, bw - 0.28, 0.025, 0.04, M.lightStrip, 0, 1.18, -bd / 2 + 0.075, flat);
    const plate = signPlane(bw * 0.44, 0.13, 'LUMIÈRE', null, { tone: 'light', glow: 0.25, px: 256 });
    plate.position.set(0, 0.45, bd / 2 + 0.012);
    rig.add(plate);
    for (let i = 0; i < 5; i++) localSlots.push(new THREE.Vector3(-0.52 + i * 0.26, baseY + 0.012, 0.02));
    for (let i = 0; i < 5; i++) localSlots.push(new THREE.Vector3(-0.52 + i * 0.26, topY + 0.012, 0.05));
    hl = { w: bw - 0.16, h: 1.05, x: 0, y: 1.16, z: bd / 2 + 0.03 };
    aim = { w: bw + 0.1, h: 1.5, d: bd + 0.1, x: 0, y: 0.92, z: 0 };
    esl = { x: bw / 2 - 0.22, y: 0.66, z: bd / 2 + 0.03, w: 0.34, h: 0.128 };
  }
  rig.updateMatrixWorld(true);
  const shelf = makeShelfObj(W, rig, {
    id, boothId: 'bo_lum', brand: 'lumiere', tier: tier || spec.tier, label: tier && BY_ID[tier] ? BY_ID[tier].short : '',
    level: spec.id === 'tier' ? 1 : 0, zone: 'starter', floor: 0, cfg: booth,
    localSlots, stand: { x: 0, z: bd / 2 + 0.62, yaw: Math.PI },
    hl, aim, esl, itemScale: spec.itemScale || 1.6, island: true,
  });
  shelf.added = true;
  shelf.type = spec.id;
  shelf.price = spec.price;
  shelf.active = true;
  const collider = W.addCollider(-spec.w / 2, spec.w / 2, -spec.d / 2, spec.d / 2, { floor: 0, tag: 'added-shelf:' + id, active: true, kind: 'added-shelf' });
  W.shelves.push(shelf);
  if (booth && Array.isArray(booth.shelves)) booth.shelves.push(shelf);
  return { shelf, rig, collider, booth };
}

/* ================= B1 직접 채우기 — bo_grocer 앞 72칸(3단×8면×깊이3) 냉장 곤돌라 =================
   · 기존 장식용 냉장 진열대(chillerIsland 콜라이더 x -0.45..2.75 · z -15.45..-14.55) 자리를 그대로 쓴다.
   · 남향 1면 오픈(손님 쪽 +z) · 유리 프레임 · 흰 프레임 냉장 곤돌라. 정적 프레임은 부스 그룹에 넣어
     mergeStaticGroup 으로 병합되고, 진열 상품은 상품·재질별 InstancedMesh 로 그려 72개가 꽉 차도 draw call 이 거의 늘지 않는다.
   · 기존 진열대 인터페이스(slotPid 24칸 · items · addItem/takeItem/pickPid/free/accepts/clearItems)를 그대로 제공한다.
     면별 지정 상품은 GONDOLA.plan(24칸), 깊이 3칸 스택 규칙은 stocking_rules.js 단일 출처. */
function buildGrocerGondola(W, group, cfg, M) {
  const GD = GONDOLA;
  const F = foodBoothMats(M);
  const flat = { cast: false, receive: false };
  const lxOf = (wx) => wx - cfg.x;             // face 'S'(yaw 0) — 부스 로컬 = 월드 - 부스 원점
  const lzOf = (wz) => wz - cfg.z;
  const CX = lxOf(GD.cx), CZ = lzOf(GD.cz);   // 1.35, 4.40
  const W2 = GD.width;
  const frontZ = lzOf(GD.rowZ[0]);            // 4.68 (가장 앞줄)
  const backZ = lzOf(GD.rowZ[2]);             // 4.16 (가장 뒷줄)
  // 고메이494 업소용 다크차콜 무광 쇼케이스 — 공용 foodBoothMats 의 흰색 재질 정의는 그대로 두고(절대 수정 금지) 곤돌라 전용 재질만 새로 만든다.
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x26252a, roughness: 0.68, metalness: 0.28, envMapIntensity: 0.72 });   // 다크차콜 무광 외장
  const charcoalDeep = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.82, metalness: 0.14, envMapIntensity: 0.5 }); // 플린스·루버(검정)
  const warmLed = new THREE.MeshStandardMaterial({ color: 0xffe6c4, emissive: 0xffb469, emissiveIntensity: 1.2, roughness: 0.55 }); // 2,700K 은은한 웜 LED 띠(과노출 없음)
  const brass = M.brassDim;                   // 브러시드 황동 슬림 레일·기둥
  const wood = F.darkWood;                    // 웜우드 수납 도어
  const GONDOLA_TINT = { milk: 0.78, yogurt: 0.74, butter: 0.78 };   // 곤돌라 전용 재질 복제 후 color 곱 — 유제품 과노출 톤다운

  // ── 1) 정적 프레임(다크차콜 무광 + 웜우드 + 황동 → 부스 정적 병합에 함께 들어감)
  //    하부 0~0.40m(보존 계약 tierY[0]=0.40 아래): 닫힌 다크차콜/웜우드 수납 패널 + 하단 검은 루버 통풍구
  addBox(group, W2, 0.10, 0.90, charcoalDeep, CX, 0.05, CZ, flat);                                  // 하부 킥 플린스(검정)
  for (let i = 0; i < 4; i++) addBox(group, W2 - 0.56, 0.011, 0.014, charcoal, CX, 0.022 + i * 0.019, CZ + 0.452, flat);   // 하단 검은 루버 통풍구 4줄
  addBox(group, W2 - 0.10, 0.28, 0.86, charcoal, CX, 0.22, CZ, flat);                               // 하부 캐비닛(닫힌 다크차콜)
  for (let i = 0; i < 3; i++) {
    const dw = (W2 - 0.34) / 3 - 0.05, dx = CX + (i - 1) * ((W2 - 0.34) / 3);
    addBox(group, dw, 0.21, 0.02, wood, dx, 0.215, CZ + 0.44, flat);                                // 웜우드 수납 도어 3장
    addBox(group, 0.016, 0.10, 0.016, brass, dx + dw / 2 - 0.06, 0.20, CZ + 0.447, flat);            // 도어 황동 손잡이
  }
  addBox(group, W2 - 0.10, 1.80, 0.06, charcoal, CX, 1.02, backZ - 0.14, flat);                     // 뒤판(다크차콜)
  addBox(group, W2, 0.10, 0.90, charcoal, CX, 1.95, CZ, flat);                                      // 상단 캡(다크차콜)
  addBox(group, W2 + 0.02, 0.02, 0.92, brass, CX, 1.895, CZ, flat);                                 // 상단 캡 아래 황동 헤어라인
  for (let t = 0; t < GD.tiers; t++) {
    addBox(group, W2 - 0.16, 0.045, 0.84, charcoal, CX, GD.tierY[t] - 0.0225, CZ, flat);            // 선반 판(다크차콜)
    addBox(group, W2 - 0.14, 0.06, 0.04, brass, CX, GD.tierY[t] - 0.06, frontZ + 0.15, flat);        // 앞 가격표 레일(브러시드 황동 슬림)
  }
  // 옆판 — 황동 기둥 4개 + 유리 사이드(상단 유리 프레임 스트립과 함께 1메시로 병합)
  const glassGeos = [];
  {
    const gTop = new THREE.PlaneGeometry(W2 - 0.16, 0.20);
    gTop.translate(CX, 1.80, frontZ + 0.165);
    glassGeos.push(gTop);
    for (const sx of [-1, 1]) {
      for (const zz of [CZ - 0.39, CZ + 0.39]) addBox(group, 0.05, 1.82, 0.05, brass, CX + sx * (W2 / 2 - 0.04), 1.01, zz, flat);   // 황동 기둥 4개
      const gSide = new THREE.PlaneGeometry(0.72, 1.50);
      gSide.rotateY(sx * Math.PI / 2);
      gSide.translate(CX + sx * (W2 / 2 - 0.04), 1.13, CZ);
      glassGeos.push(gSide);
    }
  }
  const glassStrip = new THREE.Mesh(mergeGeometries(glassGeos, false), F.glass);
  glassStrip.castShadow = false; glassStrip.receiveShadow = false;
  group.add(glassStrip);
  // 선반 하단 간접 2,700K 웜 LED 띠(각 단 아래 얇게 + 상단 캡 하단) → 1개 메시로 병합(발광은 정적 병합 대상이 아니므로 직접 합친다)
  {
    const ledGeos = [];
    const pushLed = (w, h, d, x, y, z) => { const gg = new THREE.BoxGeometry(w, h, d); gg.translate(x, y, z); ledGeos.push(gg); };
    for (let t = 0; t < GD.tiers; t++) pushLed(W2 - 0.44, 0.012, 0.012, CX, GD.tierY[t] - 0.112, frontZ + 0.185);   // 각 단 ESL 카드 바로 아래 얇은 웜 LED 스트립
    pushLed(W2 - 0.40, 0.014, 0.02, CX, 1.877, frontZ + 0.16);                                                    // 상단 캡 하단 웜 라인
    const ledMesh = new THREE.Mesh(mergeGeometries(ledGeos, false), warmLed);
    ledMesh.castShadow = false; ledMesh.receiveShadow = false; ledMesh.userData.noMerge = true;
    ledMesh.name = 'gondola-warm-led';
    group.add(ledMesh);
  }

  // ── 2) 개별 슬림 ESL 전자라벨(빈 칸에도 항상 보임) — 2× 고해상도 3072×576 · anisotropy 8 · 1 draw call
  //    · 통짜 시꺼먼/주황 띠 폐기: 아주 얇은 브러시드 다크 브론즈/차콜 슬림 프레임 위에,
  //      상품 칸마다 좌우 여백이 확실히 보이는 작고 얇은 개별 ESL 카드(매트 웜 아이보리 #f0ebe1)를 따로 붙인다.
  //    · 품목명은 얇고 정갈한 Pretendard 600, 가격 숫자는 또렷한 700. 빈 슬롯은 흐린 `품절` 폴백.
  const cw = 3072, ch = 576;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const railCtx = cv.getContext('2d');
  const RAIL_FACEW = cw / GD.faces, RAIL_ROWH = ch / GD.tiers;
  /* 판매가 변경 시 이 캔버스를 다시 그린다 — 가격 숫자는 priceOf(pid) 단일 소스(eslPriceOf) */
  const drawGondolaRail = () => {
    const x = railCtx;
    x.clearRect(0, 0, cw, ch);
    const faceW = RAIL_FACEW, rowH = RAIL_ROWH;
    const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    const rr = (px, py, pw, ph, r) => {
      x.beginPath(); x.moveTo(px + r, py); x.lineTo(px + pw - r, py); x.quadraticCurveTo(px + pw, py, px + pw, py + r);
      x.lineTo(px + pw, py + ph - r); x.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
      x.lineTo(px + r, py + ph); x.quadraticCurveTo(px, py + ph, px, py + ph - r);
      x.lineTo(px, py + r); x.quadraticCurveTo(px, py, px + r, py); x.closePath();
    };
    for (let t = 0; t < GD.tiers; t++) {
      const rowTop = (GD.tiers - 1 - t) * rowH, cy = rowTop + rowH / 2;   // 캔버스 위쪽 = 위 단(2단)
      // ① 아주 얇은 브러시드 다크 브론즈/차콜 슬림 레일 프레임(전 폭)
      const railH = 54, railW = cw - 36, railX = 18, railY = cy - railH / 2;
      const railG = x.createLinearGradient(0, railY, 0, railY + railH);
      railG.addColorStop(0, '#302b25'); railG.addColorStop(0.5, '#1e1b18'); railG.addColorStop(1, '#151311');
      x.fillStyle = railG; rr(railX, railY, railW, railH, 6); x.fill();
      x.lineWidth = 2; x.strokeStyle = 'rgba(190,158,106,0.42)'; x.stroke();
      // ② 각 단 아래 간접 2,700K 웜 LED 띠 — 카드 아래 얇은 발광선 + 부드러운 아래 확산(과노출 없음)
      {
        const ly = rowTop + 168, lh = 6, lx = 30, lw = cw - 60;
        const lg = x.createLinearGradient(0, ly, 0, ly + lh + 10);
        lg.addColorStop(0, 'rgba(255,190,130,0)'); lg.addColorStop(0.32, 'rgba(255,206,152,0.92)');
        lg.addColorStop(0.42, 'rgba(255,186,118,0.55)'); lg.addColorStop(1, 'rgba(255,170,95,0)');
        x.fillStyle = lg; x.fillRect(lx, ly, lw, lh + 10);
      }
      // ③ 상품 칸마다 좌우 여백(22px+22px=44px)이 확실한 작고 얇은 개별 ESL 카드
      for (let f = 0; f < GD.faces; f++) {
        const pid = GD.plan[t * GD.faces + f];
        const p = BY_ID[pid];
        const cellX = f * faceW;
        const cardX = cellX + 22, cardW = faceW - 44, cardH = 112, cardY = cy - cardH / 2;
        if (!p) {
          // 빈 슬롯 — 흐린 `품절` 폴백 카드
          x.fillStyle = 'rgba(240,235,225,0.38)'; rr(cardX, cardY, cardW, cardH, 10); x.fill();
          x.lineWidth = 2; x.strokeStyle = 'rgba(120,110,96,0.45)'; x.stroke();
          x.fillStyle = 'rgba(70,62,52,0.55)'; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.font = '600 44px ' + FONT;
          x.fillText('품절', cellX + faceW / 2, cy + 2);
          continue;
        }
        // 매트 웜 아이보리 카드 + 얇은 브론즈 헤어라인
        const cg = x.createLinearGradient(0, cardY, 0, cardY + cardH);
        cg.addColorStop(0, '#f6f2e9'); cg.addColorStop(0.55, '#f0ebe1'); cg.addColorStop(1, '#e8e1d4');
        x.fillStyle = cg; rr(cardX, cardY, cardW, cardH, 10); x.fill();
        x.lineWidth = 2; x.strokeStyle = 'rgba(60,50,38,0.40)'; x.stroke();
        // 왼쪽 얇은 브론즈 액센트 틱
        x.fillStyle = 'rgba(168,135,74,0.92)'; rr(cardX + 12, cardY + 16, 4, cardH - 32, 2); x.fill();
        // 품목명(얇고 정갈) + 가격 숫자(또렷) — 좌측 정렬
        x.textAlign = 'left'; x.textBaseline = 'middle';
        x.fillStyle = '#443d33'; x.font = '600 40px ' + FONT;
        x.fillText(p.short, cardX + 30, cardY + 35);
        x.fillStyle = '#14120e'; x.font = '700 52px ' + FONT;
        x.fillText('₩' + Math.round(eslPriceOf(pid)).toLocaleString('ko-KR'), cardX + 30, cardY + 84);
      }
    }
  };
  drawGondolaRail();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  ESL_TAGS.rails.push({ pids: [...new Set(GD.plan)], redraw: () => { drawGondolaRail(); tex.needsUpdate = true; } });
  {
    const railGeos = [];
    for (let t = 0; t < GD.tiers; t++) {
      const g2 = new THREE.PlaneGeometry(W2 - 0.18, 0.135);
      const uv = g2.attributes.uv;
      const r = GD.tiers - 1 - t;                                   // 캔버스 행(위=0)
      const v0 = 1 - (r + 1) / GD.tiers, v1 = 1 - r / GD.tiers;     // 아래→위
      for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
      uv.needsUpdate = true;
      g2.translate(CX, GD.tierY[t] - 0.06, frontZ + 0.178);
      railGeos.push(g2);
    }
    const railMesh = new THREE.Mesh(mergeGeometries(railGeos, false), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    railMesh.castShadow = false; railMesh.receiveShadow = false; railMesh.userData.noMerge = true;
    railMesh.name = 'gondola-price-rail';
    group.add(railMesh);
  }

  // ── 3) 상품 InstancedMesh — 상품·재질별 1개(정점 72개가 차도 상품 draw call 고정)
  const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const cellMatrix = (col, depth, out) => {
    const pid = GD.plan[col];
    const sc = GD.itemScale[pid] || 1.3;
    tmpP.set(lxOf(GD.colX[col % GD.faces]), GD.tierY[Math.floor(col / GD.faces)] + 0.004, lzOf(GD.rowZ[depth]));
    tmpQ.identity(); tmpS.set(sc, sc, sc);
    return out.compose(tmpP, tmpQ, tmpS);
  };
  const inst = {};
  for (const pid of GONDOLA_PRODUCTS) {
    const prod = BY_ID[pid];
    if (!prod) continue;
    const cols = [];
    for (let i = 0; i < GD.plan.length; i++) if (GD.plan[i] === pid) cols.push(i);
    const cap = cols.length * GD.depth;
    const tpl = buildItemMeshSafe(prod);
    tpl.updateMatrixWorld(true);
    // 유제품 과노출 톤다운 — 곤돌라용 재질만 복제해 color 를 곱한다(공용 matCache 원본 불변 · 텍스처는 공유 → VRAM 추가 0)
    const tint = GONDOLA_TINT[pid] || 0;
    const tintedMats = new Map();
    const byMat = new Map();
    tpl.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.material) return;
      let om = o.material;
      if (tint > 0 && tint < 1) {
        let cm = tintedMats.get(om.uuid);
        if (!cm) {
          cm = om.clone();
          cm.color = cm.color.clone().multiplyScalar(tint);
          tintedMats.set(om.uuid, cm);
        }
        om = cm;
      }
      const key = om.uuid;
      let b = byMat.get(key);
      if (!b) { b = { mat: om, geoms: [] }; byMat.set(key, b); }
      let gg = o.geometry.clone();
      gg.applyMatrix4(o.matrixWorld);
      if (gg.index) { const ng = gg.toNonIndexed(); gg.dispose(); gg = ng; }
      b.geoms.push(gg);
    });
    const meshes = [];
    for (const b of byMat.values()) {
      let geo = null;
      try { geo = b.geoms.length === 1 ? b.geoms[0] : mergeGeometries(b.geoms, false); } catch (e) { geo = null; }
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, b.mat, cap);
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.userData.noMerge = true;
      for (let i = 0; i < cap; i++) im.setMatrixAt(i, ZERO_M);
      im.instanceMatrix.needsUpdate = true;
      im.name = 'gondola-inst:' + pid + ':' + meshes.length;
      group.add(im);
      meshes.push(im);
    }
    inst[pid] = { cols, cap, meshes };
  }

  // ── 4) 진열대 객체(기존 인터페이스) — slotPid 24칸 · 깊이 3칸 스택(규칙은 stocking_rules.js)
  const s = {
    id: GD.id, boothId: cfg.id, brand: cfg.brand, booth: cfg, zone: 'b1', floor: GD.floor,
    isGondola: true, plan: GD.plan.slice(), depth: GD.depth,
    productId: null, tier: null, label: '유제품 냉장', max: GD.plan.length, items: [],
    active: false, level: 0, y: GD.tierY[0], everStocked: false, group, stand: { ...GD.stand },
    slots: [], localSlots: [],
  };
  s._stacks = Array.from({ length: GD.plan.length }, () => []);   // 24칸 × [pid...] (앞줄→뒷줄)
  s.slotPid = new Array(GD.plan.length).fill(null);                // 기존 진열대 인터페이스(24칸 점유 상품)
  for (let i = 0; i < GD.plan.length; i++) {
    const local = new THREE.Vector3(lxOf(GD.colX[i % GD.faces]), GD.tierY[Math.floor(i / GD.faces)] + 0.02, frontZ);
    s.localSlots.push(local);
    s.slots.push(new THREE.Vector3(GD.colX[i % GD.faces], floorY(GD.floor) + local.y, GD.rowZ[0]));
  }

  // 조준 타깃(남향 정면 전체) · 하이라이트(외곽 + 조준한 칸)
  const target = new THREE.Mesh(new THREE.BoxGeometry(W2 - 0.10, 1.78, 0.50), M_INVISIBLE());
  target.position.set(CX, 0.96, CZ + 0.20);
  target.userData = { kind: 'shelf', shelf: s };
  group.add(target); W.interactables.push(target); s.target = target;
  /* 진열 칸(24면) ESL 클릭 히트박스 — 가격표에 시선을 두고 E/클릭 → 판매가 미니 팝업 */
  {
    const faceWm = (W2 - 0.18) / GD.faces;
    const hits = [];
    for (let t = 0; t < GD.tiers; t++) {
      for (let f = 0; f < GD.faces; f++) {
        const col = t * GD.faces + f;
        const hx = CX + (f - (GD.faces - 1) / 2) * faceWm, hy = GD.tierY[t] - 0.06;
        const hit = addBox(group, faceWm - 0.05, 0.135, 0.05, M_INVISIBLE(), hx, hy, frontZ + 0.198, { cast: false, receive: false });
        hit.userData = { kind: 'pricetag', shelf: s, pid: GD.plan[col], col, gondola: true };
        W.interactables.push(hit);
        hits.push(hit);
      }
    }
    s.eslHits = hits;
  }
  const hMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const hl = new THREE.Mesh(new THREE.PlaneGeometry(W2 - 0.02, 1.84), hMat);
  hl.position.set(CX, 0.97, frontZ + 0.20);
  group.add(hl); s.highlight = hl; s.hlMat = hMat;
  const colHlMat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const colHl = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.40), colHlMat);
  colHl.position.set(CX, GD.tierY[0] + 0.18, frontZ + 0.21); colHl.visible = false;
  group.add(colHl); s.colHl = colHl; s.colHlMat = colHlMat;

  /* 한 칸의 인스턴스 행렬을 스택 길이에 맞춰 갱신(빈 자리는 scale 0) */
  s._syncCol = (col) => {
    const pid = GD.plan[col];
    const I = pid ? inst[pid] : null;
    if (!I) return;
    const k = I.cols.indexOf(col);
    if (k < 0) return;
    const n = s._stacks[col].length;
    for (const im of I.meshes) {
      for (let d = 0; d < GD.depth; d++) im.setMatrixAt(k * GD.depth + d, d < n ? cellMatrix(col, d, tmpM) : ZERO_M);
      im.instanceMatrix.needsUpdate = true;
    }
  };
  s._syncAll = () => { for (let i = 0; i < s.max; i++) s._syncCol(i); };
  const mkItem = (pid, col, depth) => {
    const o = new THREE.Object3D();
    o.userData = { pid, slotIndex: col, depth, shelfRef: s };
    o.position.set(GD.colX[col % GD.faces], floorY(GD.floor) + GD.tierY[Math.floor(col / GD.faces)] + 0.004, GD.rowZ[depth]);
    return o;
  };
  /* 기존 addItem(animate, pid, slotIndex) 호환 — pid 없으면 첫 빈 칸의 지정 상품, slotIndex 없으면 같은 상품의 빈 칸 */
  s.addItem = (animate = true, pid = null, slotIndex = null) => {
    if (!s.active) return false;
    let p = pid;
    if (!p) {
      const c0 = s._stacks.findIndex((st) => st.length < GD.depth);
      if (c0 < 0) return false;
      p = GD.plan[c0];
      if (slotIndex == null) slotIndex = c0;
    }
    if (slotIndex == null) slotIndex = nextColFor(s._stacks, p, -1);
    if (slotIndex < 0 || slotIndex >= s.max) return false;
    const r = stockAt(s._stacks, slotIndex, p);
    if (!r.ok) return false;
    s.items.push(mkItem(p, slotIndex, r.depth));
    s.slotPid[slotIndex] = p;
    s.everStocked = true;
    s.label = BY_ID[p] ? BY_ID[p].short : p;
    s._syncCol(slotIndex);
    return true;
  };
  /* 기존 takeItem(pid, col?) 호환 — 앞줄(깊이 0)부터 1개, 나머지는 앞으로 당긴다 */
  s.takeItem = (pid = null, col = null) => {
    let r;
    if (col != null && s._stacks[col] && s._stacks[col].length && (!pid || GD.plan[col] === pid)) {
      r = { ok: true, pid: s._stacks[col].shift(), col };
    } else {
      r = sellFront(s._stacks, pid);
    }
    if (!r.ok) return null;
    const ci = r.col;
    const idx = s.items.findIndex((m) => m.userData.slotIndex === ci && m.userData.depth === 0);
    if (idx >= 0) s.items.splice(idx, 1);
    for (const m of s.items) if (m.userData.slotIndex === ci) { m.userData.depth -= 1; m.position.z = GD.rowZ[m.userData.depth]; }
    s.slotPid[ci] = s._stacks[ci].length ? GD.plan[ci] : null;
    if (!s.items.length) { s.productId = null; s.label = '유제품 냉장'; }   // 품절 표시는 everStocked 로 유지
    s._syncCol(ci);
    return r.pid;
  };
  s.pickPid = () => { for (let i = 0; i < s.max; i++) if (s._stacks[i].length) return GD.plan[i]; return null; };
  s.colCount = (i) => (s._stacks[i] ? s._stacks[i].length : 0);
  s.colRoom = (i) => (s._stacks[i] ? GD.depth - s._stacks[i].length : 0);
  s.freeFor = (pid) => freeForPid(s._stacks, pid);
  s.free = () => totalFree(s._stacks);
  s.emptySlots = () => { const out = []; for (let i = 0; i < s.max; i++) if (s._stacks[i].length < GD.depth) out.push(i); return out; };
  s.accepts = (pid) => GD.plan.includes(pid) && freeForPid(s._stacks, pid) > 0;
  s.colAt = (p) => gondolaColFromPoint(p.x, p.y - floorY(GD.floor));
  s.exportCols = () => exportStacks(s._stacks);
  s.clearItems = () => {
    s.items = [];
    for (const st of s._stacks) st.length = 0;
    s.slotPid.fill(null);
    s.productId = null; s.label = '유제품 냉장'; s.everStocked = false;
    s._syncAll();
  };
  return s;
}

/* 전용 스톡룸 — 부스 옆 가벽 뒤 직원 전용 공간 (홀에서는 선반·박스가 보이지 않는다)
   · 부스 옆 통로 쪽에 3면 가벽(대리석 아트월) + 안쪽 가림벽, 문은 앞 모서리 0.6m 하나뿐
   · 문 옆에 작은 STAFF 표식, 안쪽에 스톡 랙 6칸 */
function buildStockRack(group, M, mod, cfg, is2F, W) {
  const R = L.module.rack;
  // 건물 내부 가용 경계 (벽 두께 0.3 + 여유) — 확장 배율이 바뀌어도 여기만 따라가면 된다
  const IN_X1 = L.floor.x1 + 0.62, IN_X2 = L.floor.x2 - 0.62;
  const IN_Z1 = L.floor.z1 + 0.62, IN_Z2 = L.floor.z2 - 0.62;
  const rack = { slots: [], boxes: [] };
  const cs = mod.cs;
  const side = -cs;                            // 랙이 놓이는 쪽
  const edge = side * (cfg.w / 2);             // 부스 옆면
  const bw = 1.40, bd = cfg.d + 0.5, bh = 2.28;   // d20/S1: 폭 1.24→1.40 — 창고 안 동선이 좁아 벽에 끼던 문제
  let cx = edge + side * (bw / 2);             // 스톡룸 중심
  // 부스가 외벽에 붙어 있으면 창고가 벽 밖으로 삐져나가 상자가 안 보인다 → 안쪽으로 당긴다
  const yawW = group.rotation.y;
  const ccos = Math.cos(yawW), csin = Math.sin(yawW);
  const toWorldX = (lx, lz) => group.position.x + lx * ccos + lz * csin;
  const toWorldZ = (lx, lz) => group.position.z - lx * csin + lz * ccos;
  const roomHalf = bw / 2, roomHalfD = (cfg.d + 0.5) / 2;
  // Phase A — 창고를 2D 로 안전 배치: 가로(옆) 우선, 벽에 막히면 앞뒤(z)로도 당긴다.
  //   예전엔 x 만 옮겨서 북벽 부스(3F TECHNO 등) 창고가 부스 진열대를 관통했다.
  let lz = 0.06;
  const halfXw = Math.abs(ccos) > 0.5 ? roomHalf : roomHalfD;
  const halfZw = Math.abs(ccos) > 0.5 ? roomHalfD : roomHalf;
  for (let it = 0; it < 24; it++) {
    const wx = toWorldX(cx, lz), wz = toWorldZ(cx, lz);
    let dxw = 0, dzw = 0;
    if (wx - halfXw < IN_X1) dxw = IN_X1 - (wx - halfXw);
    if (wx + halfXw > IN_X2) dxw = IN_X2 - (wx + halfXw);
    if (wz - halfZw < IN_Z1) dzw = IN_Z1 - (wz - halfZw);
    if (wz + halfZw > IN_Z2) dzw = IN_Z2 - (wz + halfZw);
    if (Math.abs(dxw) < 1e-4 && Math.abs(dzw) < 1e-4) break;
    // 월드 이동량 → 부스 로컬 이동량 (역회전)
    const dlx = dxw * ccos - dzw * csin;
    const dlz = dxw * csin + dzw * ccos;
    cx += dlx; lz += dlz;
    // 부스 옆에 붙어 있게 유지(부스 몸체 안으로는 절대 못 들어간다)
    const minSide = cfg.w / 2 + roomHalf + 0.02;
    if (side > 0) cx = Math.max(cx, minSide); else cx = Math.min(cx, -minSide);
  }
  const g = new THREE.Group();
  g.position.set(cx, 0, lz);
  group.add(g);

  const c = side;                              // 바깥 방향 부호
  const half = bw / 2, halfD = bd / 2;
  // 창고 안쪽은 홀 조명이 안 들어와 새까매서 상자가 안 보였다 —
  //   벽 재질에 약한 자체 발광을 주고 천장에 발광 패널을 크게 깐다.
  const roomWall = M.marble.clone();
  roomWall.emissive = new THREE.Color(0xffeacb);
  roomWall.emissiveIntensity = 0.22;
  // 바깥 가벽
  addBox(g, 0.07, bh, bd, roomWall, c * half, bh / 2, 0);
  addBox(g, 0.11, 0.05, bd + 0.02, M.brassDim, c * half, bh - 0.03, 0, { receive: false });
  // 뒤 가벽
  addBox(g, bw, bh, 0.07, roomWall, 0, bh / 2, -halfD);
  // 부스 쪽 가벽
  addBox(g, 0.07, bh, bd, roomWall, -c * half, bh / 2, 0);
  // 앞면 가벽 — 출입구 1.24m 를 비운다 (예전 0.95m — 문폭이 좁아 상자를 들고 들어가다 벽에 끼었다)
  const DOOR_GAP = 1.24;
  addBox(g, bw - DOOR_GAP, bh, 0.07, M.marble, -c * (half - (bw - DOOR_GAP) / 2), bh / 2, halfD);
  addBox(g, bw - DOOR_GAP + 0.02, 0.05, 0.11, M.brassDim, -c * (half - (bw - DOOR_GAP) / 2), bh - 0.03, halfD, { receive: false });
  // 문 안쪽 가림벽은 없앴다 — 문으로 들어서면 상자가 보여야 집을 수 있다
  // 상단 캡
  addBox(g, bw + 0.02, 0.05, bd + 0.02, M.walnutLight, 0, bh, 0, { receive: false });

  // ── 스톡 랙 6칸 (뒤쪽 벽에 붙여)
  const rw = Math.min(R.w, bw - 0.18), rd = R.d, rh = R.h;
  const rg = new THREE.Group();
  rg.position.set(0, 0, -halfD + 0.30);
  g.add(rg);
  for (const sx of [-1, 1]) addBox(rg, 0.05, rh, rd, M.brassDim, sx * (rw / 2 - 0.03), rh / 2, 0, { receive: false });
  addBox(rg, rw, 0.06, rd + 0.02, M.brassDim, 0, rh - 0.03, 0, { receive: false });
  addBox(rg, rw, 0.05, rd + 0.02, M.brassDim, 0, 0.02, 0, { receive: false });
  addBox(rg, rw - 0.08, 0.05, 0.03, M.brassDim, 0, rh * 0.5, -rd / 2 + 0.02, { receive: false });
  const shelfYs = [0.24, 0.86, 1.48];
  for (const y of shelfYs) addBox(rg, rw - 0.06, 0.035, rd - 0.03, M.walnutLight, 0, y, 0, { receive: false });
  const stockSign = signPlane(rw * 0.8, 0.085, 'STOCK', null, { tone: 'dark', px: 512, glow: 0.1, serif: false });
  stockSign.position.set(0, rh + 0.06, 0.26);
  rg.add(stockSign);
  const rackZ = lz - halfD + 0.30;
  // 상자 자리 — 눈높이(위 칸)부터 채운다. 예전엔 맨 아래 칸(0.24m)부터 차서 어두운 바닥 쪽 상자가 안 보였다.
  //   높이는 선반 판 윗면에 딱 닿게(+0.02), 앞쪽으로 살짝 내밀어 문 앞에서도 보이게(rackZ+0.04).
  for (let r = shelfYs.length - 1; r >= 0; r--) {
    for (const sx of [-1, 1]) {
      rack.slots.push({ local: new THREE.Vector3(cx + sx * 0.27, shelfYs[r] + 0.02, rackZ + 0.04) });
    }
  }
  rack.group = rg;
  rack.shelfYs = shelfYs;

  // ── 출입구 쪽 STAFF 표식 + 조명
  const staff = signPlane(0.44, 0.12, 'STAFF', null, { tone: 'light', glow: 0.35, serif: false });
  staff.position.set(c * (half - 0.26), 1.62, halfD + 0.045);
  g.add(staff);
  // 창고 안은 발광 패널로 밝힌다 (포인트 라이트는 개수 부담이 커서 쓰지 않는다)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.12, bd - 0.2), new THREE.MeshBasicMaterial({ color: 0xfff3dc }));
  glow.rotation.x = Math.PI / 2;
  glow.position.set(0, bh - 0.06, 0);
  g.add(glow);
  const glow2 = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.3, 0.9), new THREE.MeshBasicMaterial({ color: 0xffe9c8, transparent: true, opacity: 0.55, depthWrite: false }));
  glow2.position.set(0, 1.45, -halfD + 0.05);
  g.add(glow2);

  // ── 콜라이더 (가벽 4면 + 가림벽, 문은 열어 둔다)
  if (W) {
    const worldRect = (lx1, lx2, lz1, lz2) => {
      const yaw = group.rotation.y;
      const co = Math.cos(yaw), sn = Math.sin(yaw);
      const pts = [[lx1, lz1], [lx1, lz2], [lx2, lz1], [lx2, lz2]].map(([lx, lz]) => [
        group.position.x + lx * co + lz * sn,
        group.position.z - lx * sn + lz * co,
      ]);
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    };
    const wall = (lx1, lx2, lz1, lz2) => {
      const [x1, x2, z1, z2] = worldRect(lx1, lx2, lz1, lz2);
      W.addCollider(x1, x2, z1, z2, { floor: cfg.floor || 0, tag: 'stock-wall' });
    };
    wall(cx + c * half - 0.035, cx + c * half + 0.035, lz - halfD, lz + halfD);
    wall(cx - half, cx + half, lz - halfD - 0.04, lz - halfD + 0.05);
    wall(cx - c * half - 0.035, cx - c * half + 0.035, -halfD, halfD);
    const fx1 = -c * half, fx2 = c * (half - DOOR_GAP);
    wall(cx + Math.min(fx1, fx2), cx + Math.max(fx1, fx2), halfD - 0.05, halfD + 0.05);
  }
  return rack;
}

/* 이어하기 렉 해결(2027-01-01): 상품 메시 원형(프로토타입) 캐시.
   buildItemMesh 는 호출마다 지오메트리·일부 재질·캔버스 라벨을 새로 만들어, 이어하기(applySave) 때 진열 상품 수천 개를
   다시 지으면서 수 초가 걸렸다. 같은 p.id 는 원형을 1회만 만들고 clone(true) 로 복제한다(지오메트리·재질은 공유 — 같은 파일의
   재질 캐시 plain/labelMat 과 같은 공유 방식이며, 호출자 addItem 은 위치·회전·스케일·userData 만 바꾸고 재질·지오메트리는 건드리지 않는다).
   p.id 가 없거나 buildItemMesh 가 예외를 던지면 캐시하지 않고 기존처럼 빈 Group 으로 폴백한다. */
const _itemProtoCache = new Map();
function buildItemMeshSafe(p) {
  if (!p || !p.id) { try { return buildItemMesh(p); } catch (e) { return new THREE.Group(); } }
  let proto = _itemProtoCache.get(p.id);
  if (!proto) {
    try { proto = buildItemMesh(p); } catch (e) { return new THREE.Group(); }
    _itemProtoCache.set(p.id, proto);
  }
  return proto.clone(true);
}

function makeMannequin(M, variant = 'tailored') {
  // 테일러드 토르소 마네킹 — 샴페인 골드 스틸 스탠드 + LatheGeometry(둥근 어깨·잘록한 허리·골반) + 재킷 라펠/벨트/스커트
  const g = new THREE.Group();
  const linen = new THREE.MeshStandardMaterial({ color: variant === 'gown' ? 0x2f3b34 : 0xe9dfcf, roughness: 0.74 });
  const clothM = new THREE.MeshStandardMaterial({ color: variant === 'gown' ? 0x5c3a5e : 0x6b5440, roughness: 0.82 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9bb82, metalness: 0.9, roughness: 0.24 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 0.9, roughness: 0.22 });
  // 스틸 베이스 + 기둥
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.035, 26), steel); base.position.y = 0.018; g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 6, 26), brass); ring.rotation.x = Math.PI / 2; ring.position.y = 0.036; g.add(ring);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.82, 12), steel); pole.position.y = 0.44; g.add(pole);
  // 토르소 (Lathe — 아래에서 위 순서로 [반지름, y])
  const pts = [[0.175, 0.96], [0.215, 1.02], [0.212, 1.12], [0.17, 1.26], [0.152, 1.36], [0.168, 1.44], [0.215, 1.56], [0.236, 1.68], [0.224, 1.76], [0.16, 1.82], [0.062, 1.855]];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 30), linen);
  torso.scale.z = 0.68; g.add(torso);
  // 목 캡
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.05, 16), brass); neck.position.y = 1.875; g.add(neck);
  // 스커트 플레어 (속이 빈 원뿔 껍질) — 허리에서 자연스럽게 퍼진다
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, variant === 'gown' ? 0.34 : 0.27, variant === 'gown' ? 0.92 : 0.62, 28, 1, true), clothM);
  skirt.scale.z = 0.78; skirt.position.y = variant === 'gown' ? 0.66 : 0.82; g.add(skirt);
  if (variant === 'gown') { const hem = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.012, 6, 28), brass); hem.rotation.x = Math.PI / 2; hem.scale.z = 0.78; hem.position.y = 0.2; g.add(hem); }
  // 재킷 라펠 2장 (앞쪽 +z)
  for (const sx of [-1, 1]) {
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.34, 0.016), clothM);
    lap.position.set(sx * 0.062, 1.62, 0.168); lap.rotation.z = sx * 0.3; lap.rotation.x = -0.08; g.add(lap);
  }
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.36, 0.014), clothM); placket.position.set(0, 1.5, 0.172); g.add(placket);
  // 벨트 + 버클
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.045, 24, 1, true), brass); belt.scale.z = 0.7; belt.position.y = 1.4; g.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.016), brass); buckle.position.set(0, 1.4, 0.118); g.add(buckle);
  // 어깨 캡 (매끈한 둥근 어깨 마감)
  for (const sx of [-1, 1]) { const sh = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), linen); sh.scale.z = 0.7; sh.position.set(sx * 0.2, 1.765, 0); g.add(sh); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  // 실사형 마네킹(드레스 폼) — 준비되면 기존 코드 마네킹을 숨기고 같은 자리·높이(1.9m)로 교체
  mountGLB(g, 'dress-form-mannequin', {
    position: [0, 0, 0], size: [0.6, 1.9, 0.6], mode: 'height', castShadow: true, receiveShadow: false,
    onApplied: () => { for (const c of g.children) if (c.isMesh) c.visible = false; },
  });
  return g;
}

/* ================= 아트리움 옆 휴게 라운지 (MGD-1F-RENEWAL-001 시안 A) =================
   1F 뒤쪽(z<0)은 오픈 아트리움 라운지로 쓴다.
   · 예전엔 content() 확장 배율(spreadGroup/spreadRect)을 타서 화면의 소파·테이블·스탠드와
     충돌 박스가 서로 다른 자리에 있했다 → 아트리움 동측 가장자리(x=3.78)에 밀착한 월드 좌표로 다시 세운다.
   · 러그(3.4×3.6)로 공간을 구분하고 소파·테이블·화분·LOUNGE 안내 스탠드를 러그 안에만 둔다(통로 침범 0).
     러그 서측 가장자리 x=4.18 — 아트리움 바닥 유도선(4.03~4.10) 바로 밖에 붙는다. */
function buildFoodCourt(scene, W, M) {
  const LX = 5.88, LZ = -6.90;          // 러그 중심
  const g = new THREE.Group(); g.position.set(LX, 0, LZ); scene.add(g);
  const rug = plane(3.4, 3.6, M.carpet, { rx: -Math.PI / 2, receive: true });
  rug.position.y = 0.02; g.add(rug);
  // 소파 — 등받이 북쪽(-z), 좌석은 남쪽(+z)을 바라본다. 뒷면 z=-8.17 · 앞면 z=-7.21 (모두 러그 안)
  const sofaZ = -0.76;
  addBox(g, 2.26, 0.1, 0.9, M.walnut, 0, 0.06, sofaZ);
  addBox(g, 2.2, 0.42, 0.85, M.cloth, 0, 0.3, sofaZ);
  addBox(g, 2.2, 0.5, 0.22, M.cloth, 0, 0.72, sofaZ - 0.40);
  for (const sx of [-1, 1]) {
    addBox(g, 0.22, 0.58, 0.9, M.cloth, sx * 1.03, 0.42, sofaZ);
    addBox(g, 0.4, 0.1, 0.88, M.cloth, sx * 0.82, 0.66, sofaZ, { receive: false });   // 좌석 쿠션(팔걸이에 맞닿게)
  }
  // 원형 대리석 테이블 (소파 앞·라운지 중앙)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), M.marble);
  top.position.set(0, 0.46, 0.62); top.castShadow = true; g.add(top);
  addBox(g, 0.09, 0.44, 0.09, M.brassDim, 0, 0.22, 0.62, { receive: false });
  // 화분 (남동쪽 모서리 — 러그 안)
  const pl = makePlant(M, 1.25); pl.position.set(1.18, 0, 1.34); g.add(pl);
  // 충돌 박스 — 시각 위치와 동일한 월드 좌표 (그룹 원점 LX/LZ 기준)
  W.addCollider(LX - 1.15, LX + 1.15, LZ + sofaZ - 0.51, LZ + sofaZ + 0.45, { floor: 0, tag: 'bench' });
  W.addCollider(LX + 1.18 - 0.36, LX + 1.18 + 0.36, LZ + 1.34 - 0.36, LZ + 1.34 + 0.36, { floor: 0, tag: 'planter' });
  W.addCollider(LX - 0.48, LX + 0.48, LZ + 0.62 - 0.48, LZ + 0.62 + 0.48, { floor: 0, tag: 'table' });
  // LOUNGE 안내 스탠드 (러그 남서쪽 모서리 · 아트리움을 향해 서쪽으로)
  const SX = LX - 1.22, SZ = LZ + 1.34;
  const stand = new THREE.Group();
  stand.position.set(SX, 0, SZ);
  stand.rotation.y = -Math.PI / 2;
  scene.add(stand);
  addBox(stand, 0.62, 0.07, 0.42, M.marblePlain, 0, 0.035, 0, { receive: true });
  addBox(stand, 0.5, 0.03, 0.32, M.brass, 0, 0.075, 0, { receive: false });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.32, 10), M.brassDim);
  post.position.y = 0.74; stand.add(post);
  addBox(stand, 1.02, 0.46, 0.05, M.walnut, 0, 1.54, 0.03, { receive: false });
  addBox(stand, 1.06, 0.05, 0.07, M.brass, 0, 1.78, 0.03, { receive: false });
  addBox(stand, 1.06, 0.05, 0.07, M.brass, 0, 1.30, 0.03, { receive: false });
  const st = signPlane(0.96, 0.4, 'LOUNGE', 'REST AREA', { tone: 'light', px: 512, glow: 0.45 });
  st.position.set(0, 1.54, 0.061);
  stand.add(st);
  W.addCollider(SX - 0.21, SX + 0.21, SZ - 0.31, SZ + 0.31, { floor: 0, tag: 'sign-stand' });
  W.lounge = { x: LX, z: LZ, rug: [LX - 1.7, LX + 1.7, LZ - 1.8, LZ + 1.8] };
}

/* ================= 1F 무광 황동 바닥 유도선 (MGD-1F-RENEWAL-001 시안 A) =================
   바닥 전체가 아니라 중앙 홀(아트리움 둘레 + 정문→아트리움 축)과 에스컬레이터 주변에만 얇게(0.07m) 깐다.
   · 무광 황동 재질 — roughness 0.62 · metalness 0.52 · envMapIntensity 0.45 (번들거리지 않는 라인).
   · y = 0.027 — 바닥(0)·현관 매트(0.014)·아트리움 인레이(0.022) 위로 오프셋해 z-fighting 없음.
     러그 테두리만 러그 윗면(0.02) 위 0.024. 조각끼리 겹치는 모서리 없이 배치.
   · PlaneGeometry 조각을 mergeStaticGroup 으로 1메시로 병합 → draw call 1. 콜라이더 없음(평면 장식). */
function buildFloorGuides(scene, W, M) {
  const g = new THREE.Group(); g.name = 'f1-floor-guides'; scene.add(g);
  const mat = new THREE.MeshStandardMaterial({ name: 'f1-matte-brass-guide', color: 0xb79a62, roughness: 0.62, metalness: 0.52, envMapIntensity: 0.45 });
  const WID = 0.07;
  const strip = (x1, x2, z1, z2, y = 0.027) => {
    const p = plane(x2 - x1, z2 - z1, mat, { rx: -Math.PI / 2, receive: true });
    p.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    p.castShadow = false; p.receiveShadow = true;
    g.add(p);
  };
  const box4 = (x1, x2, z1, z2, y) => {           // 사각 테두리 4줄 — 세로줄은 가로줄 안쪽에만 두어 모서리 겹침 0
    strip(x1, x1 + WID, z1 + WID, z2 - WID, y); strip(x2 - WID, x2, z1 + WID, z2 - WID, y);
    strip(x1, x2, z1, z1 + WID, y); strip(x1, x2, z2 - WID, z2, y);
  };
  // 1) 아트리움 둘레 프레임 (인레이 원 r=4.3 바깥 · 아트리움 x -5.67~3.78 / z -11.88~-2.70 바깥 0.25m)
  box4(-5.96, 4.10, -12.22, -2.26, 0.027);
  // 2) 정문 → 아트리움 중앙 홀 축 2줄 (현관 매트 북단 z=16.55 → 아트리움 프레임 · 횡선 앞뒤로 분할)
  strip(-2.19, -2.12, -2.26, 13.95);
  strip(-2.19, -2.12, 14.02, 16.55);
  strip(0.26, 0.33, -2.26, 13.95);
  strip(0.26, 0.33, 14.02, 16.55);
  // 3) 에스컬레이터 좌·우 웰 주변 프레임 (웰 x ±13~15 · z 2.03~13.5 바깥 0.42m) + 남측 연결 횡선
  for (const [a, b] of [[-15.42, -12.58], [12.58, 15.42]]) {
    strip(a, a + WID, 1.68, 13.95);
    strip(b - WID, b, 1.68, 13.95);
    strip(a, b, 1.61, 1.68);
  }
  strip(-15.42, 15.42, 13.95, 14.02);            // 좌·우 프레임 남단 + 중앙 홀 축을 잇는 횡선
  // 4) 휴게 라운지 러그 테두리 (러그 윗면 0.02 위 0.024 — 공간 구분을 황동 라인으로 마감)
  box4(5.88 - 1.72, 5.88 + 1.72, -6.90 - 1.82, -6.90 + 1.82, 0.024);
  // 재질별 1메시로 병합 (draw call 1)
  mergeStaticGroup(g, { skip: new Set() });
  for (const m of g.children) if (m.isMesh) m.name = 'f1-matte-brass-guides-merged';
  W.floorGuides = g;
  return g;
}

/* ================= B1 고메이494 — 다크차콜 아치형 철제 프레임 게이트 (MGD-B1-RENEWAL-001) =================
   · B1 식품관 진입 구역 — 1F→B1 에스컬레이터 착지부(z 13.5~14.4) 바로 남쪽 z 14.75, 중앙 x -13.9.
   · 콜라이더 없는 순수 장식(통행·대기열·계산대·에스컬레이터 판정·시야 어떤 것도 바꾸지 않는다).
   · 슬림 다크차콜 철제 기둥 2개 + 낮은 아치 보우(상승 0.42m) + 수직 살대 5개 + 얇은 상단 사인 바(GOURMET 양면).
   · 부스 8곳·72칸·대기열 89칸·SAVE_VERSION 변경 0. */
function buildB1GourmetArch(scene, W, M) {
  const fg = (W.floorGroups && W.floorGroups['B1']) || null;
  if (!fg) return null;
  const g = new THREE.Group(); g.name = 'b1-gourmet-arch'; fg.add(g);   // B1 층 그룹 로컬 좌표(y 0 = B1 바닥)
  const AX = -13.9, AZ = 14.75;
  const HALF = 2.0, POST_H = 2.26, FASCIA_H = 0.28, ARCH_RISE = 0.42, TUBE = 0.036;
  const steel = new THREE.MeshStandardMaterial({ name: 'b1-arch-charcoal', color: 0x26262b, roughness: 0.62, metalness: 0.42, envMapIntensity: 0.8 });
  const flat = { cast: false, receive: false };
  // 기둥 2개 + 베이스 플린스
  for (const sx of [-1, 1]) {
    addBox(g, 0.07, POST_H, 0.07, steel, AX + sx * HALF, POST_H / 2, AZ, flat);
    addBox(g, 0.16, 0.05, 0.16, steel, AX + sx * HALF, 0.025, AZ, flat);
  }
  // 얇은 상단 사인 바(파시아) + 하단 황동 헤어라인
  addBox(g, HALF * 2 + 0.07, FASCIA_H, 0.075, steel, AX, POST_H + FASCIA_H / 2, AZ, flat);
  addBox(g, HALF * 2 + 0.07, 0.012, 0.085, M.brassDim, AX, POST_H + 0.006, AZ, flat);
  // 낮은 아치 보우(원호 — 반지름 R, 상승 0.42m) + 수직 살대 5개
  {
    const R = (HALF * HALF + ARCH_RISE * ARCH_RISE) / (2 * ARCH_RISE);   // 5.2
    const th = Math.asin(HALF / R);                                      // 0.3948 rad
    const yc = POST_H + FASCIA_H + ARCH_RISE - R;                        // 원 중심 y (호 끝 = 파시아 상단)
    const bow = new THREE.Mesh(new THREE.TorusGeometry(R, TUBE, 8, 40, th * 2), steel);
    bow.rotation.z = Math.PI / 2 - th;
    bow.position.set(AX, yc, AZ);
    bow.castShadow = false; bow.receiveShadow = false;
    g.add(bow);
    for (const dx of [-1.5, -0.75, 0, 0.75, 1.5]) {
      const yArc = yc + Math.sqrt(R * R - dx * dx);
      const hh = Math.max(0.04, yArc - (POST_H + FASCIA_H));
      addBox(g, 0.028, hh, 0.028, steel, AX + dx, POST_H + FASCIA_H + hh / 2, AZ, flat);
    }
  }
  // 중앙 사인 플레이트 — 양면(GOURMET) · 검정 판 + 세리프 화이트
  for (const [ry, dz] of [[0, 0.044], [Math.PI, -0.044]]) {
    const sg = signPlane(1.34, 0.24, 'GOURMET', '', { tone: 'light', plate: true, px: 768, glow: 0.5 });
    sg.position.set(AX, POST_H + FASCIA_H / 2, AZ + dz); sg.rotation.y = ry;
    sg.material.side = THREE.FrontSide;
    g.add(sg);
  }
  // 철제 프레임·황동 라인만 재질별 1메시로 병합(사인 투명 평면은 분리 유지)
  mergeStaticGroup(g, { skip: new Set() });
  W.b1GourmetArch = { x: AX, z: AZ, half: HALF, height: +(POST_H + FASCIA_H + ARCH_RISE).toFixed(2), collider: false };
  return g;
}

/* 2027-01-02 PR #45 — 정문 옆 층별 안내도 키오스크(4.95, 14.90) 제거.
   해금 전 층 이름(FLOOR GUIDE · B2~5F)을 미리 알려 주지 않도록 표지·상호작용 히트박스·콜라이더를 함께 뺐다.
   층 안내 표지는 전 층 해금 후 인테리어로 다시 추가 예정. */

/* ================= 샹들리에 · CCTV 모델 ================= */
/* 2단 황동 링 + 크리스탈 드롭 + 촛불 전구 — 예전엔 천장에 금색 링 하나뿐이었다.
   천장(y=0)에 매달린 기준으로 아래로 약 0.75m 내려온다. */
function makeChandelierMesh(M) {
  const g = new THREE.Group();
  const brass = M.brass;
  const brassDim = M.brassDim;
  // 천장 고정 원판 + 체인
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.06, 20), brassDim);
  plate.position.y = -0.03; g.add(plate);
  for (let i = 0; i < 3; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 10), brass);
    link.rotation.x = i % 2 ? Math.PI / 2 : 0;
    link.position.y = -0.09 - i * 0.06; g.add(link);
  }
  // 중앙 샤프트
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.30, 12), brass);
  stem.position.y = -0.34; g.add(stem);
  // 1단(큰) · 2단(작은) 황동 링
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 10, 40), brass);
  ring1.rotation.x = Math.PI / 2; ring1.position.y = -0.49; g.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.026, 10, 32), brass);
  ring2.rotation.x = Math.PI / 2; ring2.position.y = -0.70; g.add(ring2);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), brass);
  cap.position.y = -0.76; g.add(cap);
  // 링 연결 살대
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), brassDim);
    arm.position.set(Math.cos(a) * 0.30, -0.60, Math.sin(a) * 0.30);
    arm.rotation.z = Math.cos(a) * 0.62; arm.rotation.x = -Math.sin(a) * 0.62;
    g.add(arm);
  }
  // 크리스탈 드롭 — 링 아래로 늘어지는 유리 기둥
  const crystal = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.82, emissive: 0xcfe2ff, emissiveIntensity: 0.35 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = 0.60;
    const len = 0.16 + (i % 3) * 0.07;
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), crystal);
    drop.scale.set(1, len / 0.026 * 0.5, 1);
    drop.position.set(Math.cos(a) * r, -0.52 - len * 0.5, Math.sin(a) * r);
    g.add(drop);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), crystal);
    bead.position.set(Math.cos(a) * r, -0.50, Math.sin(a) * r);
    g.add(bead);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.15;
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), crystal);
    drop.scale.set(1, 3.2, 1);
    drop.position.set(Math.cos(a) * 0.38, -0.76, Math.sin(a) * 0.38);
    g.add(drop);
  }
  // 촛불형 전구 — 1단 링 위에 12개
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 10), brass);
    cup.position.set(x, -0.46, z); g.add(cup);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), new THREE.MeshStandardMaterial({ color: 0xfdf6e8, roughness: 0.6 }));
    candle.position.set(x, -0.40, z); g.add(candle);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), bulbMat);
    bulb.position.set(x, -0.345, z); g.add(bulb);
  }
  // 은은한 중심 발광
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe6b8, transparent: true, opacity: 0.30, depthWrite: false }));
  halo.position.y = -0.5; g.add(halo);
  const l = new THREE.PointLight(0xffdca0, 12, 8, 2);
  l.position.y = -0.55; g.add(l);
  return g;
}

/* L자 브래킷 + 각도 꺾인 바디 + 렌즈 경통 + 빨간 녹화 LED — '볼트'처럼 보이던 CCTV 교체.
   벽/기둥 상단(y=0)에 붙는 기준으로 +z 를 바라본다. */
function makeCctvMesh(M) {
  const g = new THREE.Group();
  const dark = M.charcoal || M.black;
  const metal = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.85, roughness: 0.3 });
  // 벽면 고정판 + L자 브래킷
  addBox(g, 0.1, 0.14, 0.03, metal, 0, 0, 0.015, { receive: false });
  addBox(g, 0.035, 0.035, 0.22, metal, 0, -0.01, 0.13, { receive: false });
  addBox(g, 0.08, 0.05, 0.06, dark, 0, -0.045, 0.24, { receive: false });
  // 카메라 바디 (아래로 18° 꺾임)
  const body = new THREE.Group();
  body.position.set(0, -0.085, 0.26);
  body.rotation.x = 0.32;
  g.add(body);
  addBox(body, 0.12, 0.115, 0.26, new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.55, metalness: 0.15 }), 0, 0, 0.10, { receive: false });
  addBox(body, 0.125, 0.02, 0.2, metal, 0, 0.062, 0.10, { receive: false });   // 상단 후드
  // 렌즈 경통 + 유리
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.1, 14), dark);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.005, 0.26); body.add(barrel);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.042, 16), new THREE.MeshStandardMaterial({ color: 0x0a1622, roughness: 0.06, metalness: 0.5, emissive: 0x14314a, emissiveIntensity: 0.5 }));
  lens.position.set(0, 0.005, 0.312); body.add(lens);
  const ringLens = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.007, 6, 18), metal);
  ringLens.position.set(0, 0.005, 0.309); body.add(ringLens);
  // 빨간 녹화 LED + 점멸
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2e20 }));
  led.position.set(-0.045, 0.03, 0.235); body.add(led);
  const ledGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (typeof TEX !== 'undefined' && TEX.glowTex) ? TEX.glowTex() : null, color: 0xff4030, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  ledGlow.scale.set(0.16, 0.16, 1);
  ledGlow.position.set(-0.045, 0.03, 0.24); body.add(ledGlow);
  // 케이블
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), dark);
  cable.position.set(0.04, -0.03, 0.05); cable.rotation.x = 0.5; g.add(cable);
  g.userData.led = led;
  g.userData.ledGlow = ledGlow;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

function makePlant(M, scale = 1) {
  const g = new THREE.Group();
  // (Phase A 성능) 화분·잎은 장식 소품 — 그림자 캐스터를 만들지 않는다
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.8 }));
  pot.position.y = 0.25; pot.castShadow = false; g.add(pot);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 16), M.soil);
  soil.position.y = 0.5; g.add(soil);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
  trunk.position.y = 0.82; g.add(trunk);
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M.leaf);
    const a = (i / 9) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.2, 1.05 + Math.sin(i * 1.7) * 0.22, Math.sin(a) * 0.2);
    leaf.scale.set(1, 0.6, 0.8); leaf.castShadow = false;
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

/* ================= 2F ================= */
function buildFloor2(scene, W, M) {
  W.f2ContentGroup = scene;   // content() 가 만든 2F 그룹 — 나중에 2F 층 그룹으로 옮겨 2F 잠금 시 함께 숨긴다
  const F = L.floor;
  // 2F 라운지 (소파 · 테이블 · 러그)
  const lx = 5.6, lz = -5.0;
  const RUG_Y = F.h1 + 0.035;       // 러그 윗면 — 러그 위에 놓는 가구(테이블·체어)는 이 높이에 앉힌다
  // 러그가 검은 판처럼 보이던 문제 — 밝은 웜그레이 톤으로 (제보 28 '우측 검은 바')
  const rug = plane(5.0, 3.6, new THREE.MeshStandardMaterial({ color: 0x9b8a76, roughness: 0.98 }), { rx: -Math.PI / 2, receive: true });
  rug.position.set(lx, RUG_Y, lz); scene.add(rug);
  const sofa = new THREE.Group(); sofa.position.set(lx, F.h1, lz + 1.1); sofa.rotation.y = Math.PI; scene.add(sofa);
  // 2F 라운지 소파 — 좌판(쿠션)이 북쪽 커피 테이블(lz-0.1)을 바라보고 등받이가 바깥(남)을 향하게 180° 돌렸다(지윤 님 제보).
  // 2026-12-20: 코드 블록 소파 → 실사형 GLB(beige-three-seat-sofa) 교체. 콜라이더·위치·회전은 그대로,
  //   GLB 로딩 전/실패 시엔 아래 코드 소파(sofaCode)가 폴백으로 남는다. 바닥은 그룹 y=F.h1 에 맞춰 정렬.
  const sofaCode = new THREE.Group(); sofa.add(sofaCode);
  addBox(sofaCode, 2.4, 0.36, 0.95, M.walnut, 0, 0.18, 0);                      // 베이스(바닥까지)
  addBox(sofaCode, 2.36, 0.12, 0.9, M.cloth, 0, 0.42, 0);                       // 좌판 프레임
  for (const s of [-1, 1]) addBox(sofaCode, 0.22, 0.62, 0.95, M.cloth, s * 1.06, 0.5, 0);   // 팔걸이(몸통 안쪽으로 5cm 물려 결합)
  addBox(sofaCode, 2.4, 0.62, 0.2, M.cloth, 0, 0.72, -0.38);                    // 등받이
  // 쿠션 3개 — 틈 없이 맞대어 깐다
  for (let i = 0; i < 3; i++) addBox(sofaCode, 0.728, 0.16, 0.84, M.ivory, -0.732 + i * 0.732, 0.55, 0.02, { receive: false });
  // 등쿠션 3개
  for (let i = 0; i < 3; i++) addBox(sofaCode, 0.7, 0.42, 0.16, M.ivory, -0.73 + i * 0.73, 0.82, -0.24, { receive: false });
  mountGLB(sofa, 'beige-three-seat-sofa', {
    position: [0, 0, 0], size: [2.4, 0.94, 0.98], mode: 'stretch', castShadow: true, receiveShadow: true, shadowMaxTris: 20000,
    onApplied: () => { sofaCode.visible = false; },
  });
  W.addCollider(lx - 1.25, lx + 1.25, lz + 0.62, lz + 1.58, { floor: 1, tag: 'sofa' });
  // 커피 테이블 — 2026-12-31 SimReady v2 `2f-coffee-table`(1.20×0.45×0.60 · 딥 월넛·브러시드 골드)로 교체.
  //   위치(lx, lz-0.1 · 월드 7.56, -6.885)는 그대로, 기존 코드 테이블은 폴백 tableCode — 적용 시 숨김. 콜라이더 `table` 무변경.
  const table = new THREE.Group(); table.position.set(lx, RUG_Y, lz - 0.1); scene.add(table);
  const tableCode = new THREE.Group(); table.add(tableCode);
  addBox(tableCode, 1.3, 0.06, 0.7, M.walnutLight, 0, 0.42, 0);
  // 다리를 상판 안쪽(8cm 이상 여유)에 확실히 물리고, 상판 밑 프레임(apron)으로 다리와 상판을 이어 준다
  for (const [dx, dz] of [[-0.54, -0.25], [0.54, -0.25], [-0.54, 0.25], [0.54, 0.25]]) addBox(tableCode, 0.05, 0.39, 0.05, M.darkMetal, dx, 0.195, dz, { receive: false });
  for (const dz of [-0.25, 0.25]) addBox(tableCode, 1.12, 0.05, 0.05, M.walnut, 0, 0.365, dz, { receive: false });
  for (const dx of [-0.54, 0.54]) addBox(tableCode, 0.05, 0.05, 0.54, M.walnut, dx, 0.365, 0, { receive: false });
  mountGLB(table, '2f-coffee-table', {
    position: [0, 0, 0], size: [1.20, 0.45, 0.60], mode: 'contain', castShadow: true, receiveShadow: true, shadowMaxTris: 12000,
    onApplied: () => { tableCode.visible = false; },
  });
  W.addCollider(lx - 0.7, lx + 0.7, lz - 0.4, lz + 0.2, { floor: 1, tag: 'table' });
  // 라운지 체어 — 2F 라운지에는 기존 체어가 없어(3인 소파만) 소파·테이블 축 북쪽에 신규 1대 배치.
  //   정면 +Z(남쪽 = 테이블·소파 쪽, yaw 0) · 테이블 북단까지 0.47m · 러그(북단 월드 z -8.55) 안. 콜라이더 `lounge-chair` 신규.
  const chair = new THREE.Group(); chair.position.set(lx, RUG_Y, lz - 0.95); scene.add(chair);
  mountGLB(chair, '2f-lounge-chair', {
    position: [0, 0, 0], size: [0.72, 0.82, 0.76], mode: 'contain', castShadow: true, receiveShadow: true, shadowMaxTris: 12000,
  });
  W.addCollider(lx - 0.36, lx + 0.36, lz - 1.35, lz - 0.55, { floor: 1, tag: 'lounge-chair' });
  // MODE M 진열대 정면을 가리던 화분은 빼고, 통로를 비키는 동쪽 구석에만 둔다
  for (const [x, z] of [[12.0, -12.6]]) {
    const p = makePlant(M, 1.5); p.position.set(x, F.h1, z); scene.add(p);
    W.addCollider(x - 0.42, x + 0.42, z - 0.42, z + 0.42, { floor: 1, tag: 'plant' });
  }
  // 실사형 1차: 2F 라운지 피팅 코너 — 옷 행거 · 전신 거울 · 드레싱 테이블 · 마네킹 (디자인 좌표, content 그룹이 ×1.35 확장)
  {
    const rack = new THREE.Group(); rack.position.set(8.60, F.h1, -4.10); rack.rotation.y = -Math.PI / 2; scene.add(rack);
    mountGLB(rack, 'grab3d-clothes-rack', { position: [0, 0, 0], size: [1.2, 1.66, 0.6], mode: 'height', castShadow: true, receiveShadow: false, shadowMaxTris: 20000 });
    W.addCollider(8.34, 8.86, -4.72, -3.50, { floor: 1, tag: 'lounge-rack' });
    // 전신 거울 — 2026-12-31 SimReady v2 `2f-full-mirror`(0.70×1.80×0.06 벽걸이형)로 교체.
    //   기존 full-length-floor-mirror 자리(월드 11.61, -7.56)는 벽에서 6m 떨어진 개방 공간이라 6cm 벽걸이 판을 세우면 허공에 뜬 판처럼 보인다
    //   → 동벽(x=17.55) 화장실 블록 남쪽(z -8.6 아래)·필라스터(z -13.5) 북쪽의 빈 벽면(z -10.60)에 등면 밀착(yaw -π/2 · 서쪽=라운지 방향).
    //   콜라이더 `lounge-mirror`는 같은 tag 로 새 위치(벽면)에 맞춰 이동(월드 x 17.40~17.55 · z -10.95~-10.25) — content 그룹 안이라 설계 좌표 = 월드/EXP.
    const MIRROR_WX = 17.52, MIRROR_WZ = -10.60;
    const flm = new THREE.Group(); flm.position.set(MIRROR_WX / EXP, F.h1 + 0.02, MIRROR_WZ / EXP); flm.rotation.y = -Math.PI / 2; scene.add(flm);
    mountGLB(flm, '2f-full-mirror', {
      position: [0, 0, 0], size: [0.70, 1.80, 0.06], mode: 'contain', castShadow: true, receiveShadow: false, shadowMaxTris: 12000,
      // 거울 재질 envMapIntensity 2.0 — 매장 다른 거울(M.mirror 2.0)과 같은 반사 밝기로 맞춤(GLB 원본 roughness 0.05·metal 1.0 그대로)
      onApplied: (inst) => { inst.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'mirror') o.material.envMapIntensity = 2.0; }); },
    });
    // spreadRect 는 중심만 ×EXP·크기는 그대로 → 설계 좌표 = (월드중심/EXP) ± 월드 반폭. 월드 x 17.40~17.55 · z -10.95~-10.25.
    const MIRROR_CX = 17.475;   // 콜라이더 중심(거울 앞면 17.49 바로 앞) — 반폭 0.075
    W.addCollider(MIRROR_CX / EXP - 0.075, MIRROR_CX / EXP + 0.075, MIRROR_WZ / EXP - 0.35, MIRROR_WZ / EXP + 0.35, { floor: 1, tag: 'lounge-mirror' });
    const van = new THREE.Group(); van.position.set(9.35, F.h1, -7.20); van.rotation.y = -Math.PI / 2; scene.add(van);
    mountGLB(van, 'dressing-table-mirror', { position: [0, 0, 0], size: [0.85, 1.62, 0.8], mode: 'height', castShadow: true, receiveShadow: false, shadowMaxTris: 20000 });
    W.addCollider(8.96, 9.74, -7.62, -6.78, { floor: 1, tag: 'lounge-vanity' });
    const man = new THREE.Group(); man.position.set(8.15, F.h1, -2.95); man.rotation.y = 0.75; scene.add(man);
    const mane = makeMannequin(M); mane.scale.setScalar(0.98); man.add(mane);
    W.addCollider(7.85, 8.45, -3.25, -2.65, { floor: 1, tag: 'lounge-mannequin' });
  }
  // 2F 가구 3종 바닥 접촉 그림자 — B1 소파·식탁(floors.js)과 같은 페더 알파 기법(가벼운 fake soft contact shadow).
  //   · 발자국보다 사방 0.30m 페더 · 256px 캔버스 1장씩 · 투명(검정) + depthWrite:false + polygonOffset + renderOrder 2.
  //   · draw call 3 · tris 6 · castShadow:false(그림자 패스 비용 0). y = 러그 윗면 +6mm(체어·테이블) / 바닥 +6mm(거울).
  const furShadowTex = (w, d) => {
    const PAD = 0.30, tw = w + PAD * 2, td = d + PAD * 2;
    const TW = 256, TH = Math.max(16, Math.round(TW * td / tw));
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const ctx = cv.getContext('2d'), im = ctx.createImageData(TW, TH);
    const hx = w / 2, hz = d / 2, rr = 0.09;
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      const px = ((x + 0.5) / TW - 0.5) * tw, pz = ((y + 0.5) / TH - 0.5) * td;
      const qx = Math.abs(px) - hx + rr, qz = Math.abs(pz) - hz + rr;
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rr;
      const t = Math.min(1, Math.max(0, (sd + 0.04) / (PAD + 0.04)));
      const a = 0.55 * Math.pow(1 - t, 1.7);
      const i = (y * TW + x) * 4;
      im.data[i] = 0; im.data[i + 1] = 0; im.data[i + 2] = 0; im.data[i + 3] = Math.round(a * 255);
    }
    ctx.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.name = '2f-furn-contact-shadow'; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
    return { tex, tw, td };
  };
  const addFurShadow = (name, w, d, wx, wy, wz) => {
    const { tex, tw, td } = furShadowTex(w, d);
    const geo = new THREE.PlaneGeometry(tw, td); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false, fog: false });
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.position.set(wx / EXP, wy, wz / EXP); m.renderOrder = 2; m.castShadow = false; m.receiveShadow = false;
    scene.add(m);   // scene = content 그룹 — spreadGroup 이 x/z 만 ×EXP, y 는 그대로
    return m;
  };
  addFurShadow('2f-contact-shadow-table', 1.20, 0.60, lx * EXP, RUG_Y + 0.006, (lz - 0.1) * EXP);
  addFurShadow('2f-contact-shadow-chair', 0.72, 0.76, lx * EXP, RUG_Y + 0.006, (lz - 0.95) * EXP);
  addFurShadow('2f-contact-shadow-mirror', 0.70, 0.10, 17.52, F.h1 + 0.026, -10.60);
  // 2F 안내판
  const s2 = signPlane(3.2, 0.7, 'FASHION HALL', '2F · FASHION OBJECTS', { tone: 'dark', glow: 0.3 });
  s2.position.set(8.6, 6.4, -12.5);
  scene.add(s2);
}

/* ================= (직원휴게실 제거) ================= */
// 지윤 님 요청: 3D 매장의 직원휴게실을 없앴다. 직원 피로 회복 동선은 로비 벤치 자리로 옮긴다.
function staffRestSpot() {
  return { seat: { x: -14.3, z: 18.6, yaw: 0 }, idle: { x: -14.3, z: 17.6 } };
}

/* ================= 자유 소품 · CCTV 팩토리 (심즈식 배치용) ================= */
// game.js 의 자유 배치 모드가 프리뷰·실물 모두 이 팩토리를 쓴다.
function makePropFactory(scene, W, M) {
  const cctvMesh = () => makeCctvMesh(M);
  const builders = {
    cctv: cctvMesh,
    plant: () => makePlant(M, 1.15),
    tree: () => {
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 0.5, 16), M.stoneTop);
      pot.position.y = 0.25; g.add(pot);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
      trunk.position.y = 1.0; g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.42 - i * 0.07, 12, 9), M.leaf);
        b.position.set(0, 1.45 + i * 0.36, 0); b.scale.set(1, 0.86, 1); g.add(b);
      }
      return g;
    },
    lamp: () => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.05, 16), M.brassDim);
      base.position.y = 0.03; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.45, 10), M.brass);
      pole.position.y = 0.75; g.add(pole);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 0.3, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6ecd8, emissive: 0xffdcae, emissiveIntensity: 0.9, roughness: 0.7, side: THREE.DoubleSide }));
      shade.position.y = 1.55; g.add(shade);
      const l = new THREE.PointLight(0xffdcae, 2.4, 3.6, 2);
      l.position.y = 1.45; g.add(l);
      return g;
    },
    bench: () => {
      const g = new THREE.Group();
      addBox(g, 1.4, 0.1, 0.5, M.walnut, 0, 0.42, 0);
      addBox(g, 1.32, 0.08, 0.44, M.ivory, 0, 0.5, 0, { receive: false });
      for (const s2 of [-1, 1]) addBox(g, 0.08, 0.32, 0.42, M.brassDim, s2 * 0.6, 0.17, 0, { receive: false });
      return g;
    },
    sofa: () => {
      const g = new THREE.Group();
      addBox(g, 1.75, 0.4, 0.82, M.cloth, 0, 0.3, 0);
      addBox(g, 1.75, 0.5, 0.18, M.cloth, 0, 0.6, -0.32);
      for (const s2 of [-1, 1]) addBox(g, 0.18, 0.44, 0.8, M.cloth, s2 * 0.8, 0.5, 0);
      for (let i = 0; i < 2; i++) addBox(g, 0.7, 0.12, 0.7, M.ivory, -0.35 + i * 0.7, 0.5, 0, { receive: false });
      return g;
    },
    rug: () => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), new THREE.MeshStandardMaterial({ map: TEX.carpetTex(), color: 0xc9b79a, roughness: 0.95 }));
      p.rotation.x = -Math.PI / 2; p.position.y = 0.012; g.add(p);
      return g;
    },
    vase: () => {
      const g = new THREE.Group();
      const v = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.42, 18), new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.35, metalness: 0.1 }));
      v.position.y = 0.21; g.add(v);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0xe8ddc8, roughness: 0.35 }));
      neck.position.y = 0.47; g.add(neck);
      for (let i = 0; i < 5; i++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), M.leaf);
        st.position.set(Math.cos(i * 1.3) * 0.05, 0.72, Math.sin(i * 1.3) * 0.05);
        st.rotation.z = Math.cos(i * 1.3) * 0.22; g.add(st);
      }
      return g;
    },
    chandelier: () => makeChandelierMesh(M),
    /* Phase C — VIP 보상 해금 특별 장식 3종 */
    vipChandelier: () => {
      const g = makeChandelierMesh(M);
      g.scale.setScalar(1.28);
      const gold = new THREE.MeshStandardMaterial({ color: 0xf3d27a, metalness: 0.95, roughness: 0.16, emissive: 0xffcf70, emissiveIntensity: 0.85 });
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 12, 36), gold);
      crown.rotation.x = Math.PI / 2; crown.position.y = -0.86; g.add(crown);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gold);
        star.position.set(Math.cos(a) * 0.34, -0.86, Math.sin(a) * 0.34);
        g.add(star);
      }
      const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), gold);
      drop.scale.set(1, 1.7, 1); drop.position.y = -1.02; g.add(drop);
      return g;
    },
    goldPlanter: () => {
      const g = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: 0xe6c168, metalness: 0.92, roughness: 0.22 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.62, 20), gold);
      pot.position.y = 0.31; g.add(pot);
      for (const yy of [0.3, 0.6]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.285 - (yy > 0.4 ? 0.025 : 0), 0.022, 8, 26), M.brass);
        band.rotation.x = Math.PI / 2; band.position.y = yy; g.add(band);
      }
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 18), M.soil);
      soil.position.y = 0.62; g.add(soil);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.72, 8), new THREE.MeshStandardMaterial({ color: 0x4a3624, roughness: 0.9 }));
      trunk.position.y = 0.98; g.add(trunk);
      for (let i = 0; i < 10; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), M.leaf);
        const a = (i / 10) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.21, 1.2 + Math.sin(i * 1.7) * 0.24, Math.sin(a) * 0.21);
        leaf.scale.set(1, 0.6, 0.8); leaf.castShadow = false;
        g.add(leaf);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), gold);
        berry.position.set(Math.cos(a) * 0.26, 1.38 + (i % 2) * 0.12, Math.sin(a) * 0.26);
        g.add(berry);
      }
      return g;
    },
    banner: () => {
      const g = new THREE.Group();
      addBox(g, 1.6, 0.05, 0.05, M.brass, 0, -0.05, 0, { cast: false, receive: false });
      for (const sx of [-1, 1]) addBox(g, 0.018, 0.16, 0.018, M.brassDim, sx * 0.68, -0.13, 0, { cast: false, receive: false });
      const tex = TEX.signTexAspect('VIP DAY', 'GRAND REWARD · CELEBRATION', 1.5, { tone: 'light', px: 512, glow: 0.4 });
      const mat = signMat(tex, 0.42);
      const p = plane(1.5, 1.0, mat, { receive: false });
      p.position.set(0, -0.71, 0);
      g.add(p);
      addBox(g, 1.56, 0.05, 0.05, M.brass, 0, -1.23, 0, { cast: false, receive: false });
      return g;
    },
    stand: () => {
      const g = new THREE.Group();
      addBox(g, 0.7, 1.5, 0.07, M.stoneTop, 0, 0.78, 0);
      const p = signPlane(0.6, 1.2, 'SALE', 'SEASON OFFER', { tone: 'dark', px: 512, glow: 0.2 });
      p.position.set(0, 0.82, 0.045); g.add(p);
      addBox(g, 0.74, 0.05, 0.34, M.brassDim, 0, 0.03, 0.12, { receive: false });
      return g;
    },
  };
  return (kind) => {
    const fn = builders[kind] || builders.plant;
    const g = fn();
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  };
}

/* ================= 팝업존 ================= */
/* ================= 꾸미기 · CCTV ================= */
function buildDecorSlots(scene, W, M) {
  for (const d of DECOR) {
    // 1F↔B1 에스컬레이터 웰 개구부(B1_HOLES) · 1F↔2F 램프(STAIRS) 안에 걸리는 꾸미기 자리는 뺀다 — 2027-01-01 동쪽 2F▲ 램프(x 15.2~17.2)까지 포함
    if (d.kind === 'plant' && [...B1_HOLES, ...STAIRS].some((h) => d.x > h.x1 - 0.7 && d.x < h.x2 + 0.7 && d.z > h.z1 - 0.7 && d.z < h.z2 + 0.7)) continue;
    const g = new THREE.Group();
    g.position.set(d.x, d.y, d.z);
    scene.add(g);
    g.visible = false;
    let collider = null;
    if (d.kind === 'chandelier') {
      const ch = makeChandelierMesh(M);
      ch.scale.setScalar(1.15);
      g.add(ch);
    } else if (d.kind === 'plant') {
      const p = makePlant(M, 1.55); g.add(p);
      collider = W.addCollider(d.x - 0.42, d.x + 0.42, d.z - 0.42, d.z + 0.42, { floor: 0, tag: 'decor', active: false });
    } else if (d.kind === 'signboard') {
      // 안내 토템 — 대리석 기둥에 진한 브론즈 레터링 (검정 판 대신)
      addBox(g, 0.9, 1.6, 0.08, M.deepGreen, 0, 0.8, 0);
      addBox(g, 0.94, 0.05, 0.1, M.brass, 0, 1.61, 0, { receive: false });
      // 2027-01-02 PR #45 — 층 이름 목록(DIRECTORY · B2~5F) 제거: 해금 전 층 이름을 미리 알려 주지 않는다.
      const p = signPlane(0.8, 1.4, 'WELCOME', 'LOBBY · INFORMATION', { tone: 'light', px: 1024, glow: 0.4, align: 'center', mesh: { } });
      p.position.set(0, 0.85, 0.05); g.add(p);
      const p2 = p.clone(); p2.rotation.y = Math.PI; p2.position.z = -0.05; g.add(p2);
      collider = W.addCollider(d.x - 0.5, d.x + 0.5, d.z - 0.14, d.z + 0.14, { floor: 0, tag: 'decor', active: false });
    } else if (d.kind === 'mannequin') {
      const manne = makeMannequin(M); manne.scale.setScalar(1.05); g.add(manne);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.12, 18), M.brassDim);
      pod.position.y = 0.06; g.add(pod);
      collider = W.addCollider(d.x - 0.36, d.x + 0.36, d.z - 0.36, d.z + 0.36, { floor: 0, tag: 'decor', active: false });
    }
    W.decorSlots.push({ ...d, group: g, collider, installed: false });
  }
}

/* ================= Phase C — 타임세일 배너 (세일 중에만 표시) ================= */
function buildSaleBanners(scene, W, M) {
  const g = new THREE.Group();
  g.name = 'sale-banners';
  g.visible = false;
  scene.add(g);
  const tex = TEX.saleBannerTex();
  const mat = signMat(tex, 0.42);
  W.saleBannerMat = mat;
  // 1F 2층 슬래브(4.0m) 아래에 현수하는 홍보 배너 — 2:1 비율(512×256)
  const spots = [
    { x: 0, y: 3.30, z: 17.0, w: 2.8, h: 1.4 },     // 정문 로비 — 들어오는 손님 정면
    { x: -0.9, y: 3.25, z: 7.6, w: 2.6, h: 1.3 },   // 1F 중앙 아트리움 복도
    { x: -0.9, y: 3.25, z: 0.9, w: 2.4, h: 1.2 },   // 1F 푸드코트 가는 길목
  ];
  for (const s of spots) {
    const p = plane(s.w, s.h, mat, { receive: false });
    p.position.set(s.x, s.y, s.z);
    g.add(p);
    // 뒷면용 한 장 더 — 실내에서 올려다보는 쪽(반대 방향)에서도 글자가 거울처럼 뒤집히지 않는다
    const pb = plane(s.w, s.h, mat, { receive: false });
    pb.rotation.y = Math.PI;
    pb.position.set(s.x, s.y, s.z - 0.006);
    g.add(pb);
    addBox(g, s.w + 0.14, 0.055, 0.055, M.brass, s.x, s.y + s.h / 2 + 0.035, s.z, { cast: false, receive: false });
    addBox(g, s.w + 0.14, 0.055, 0.055, M.brass, s.x, s.y - s.h / 2 - 0.035, s.z, { cast: false, receive: false });
    const top = s.y + s.h / 2 + 0.06;
    const rodH = Math.max(0.08, 4.0 - top);
    for (const sx of [-1, 1]) addBox(g, 0.018, rodH, 0.018, M.brassDim, s.x + sx * (s.w / 2 - 0.16), top + rodH / 2, s.z, { cast: false, receive: false });
  }
  W.saleGroup = g;
}

function buildPopup(scene, W, M) {
  const S = POPUP_SPOT;
  const g = new THREE.Group();
  g.position.set(S.x, 0, S.z);
  scene.add(g);
  g.visible = false;
  // 단상
  addBox(g, S.w + 0.2, 0.12, S.d + 0.2, M.walnut, 0, 0.06, 0);
  addBox(g, S.w + 0.24, 0.03, S.d + 0.24, M.brass, 0, 0.125, 0, { receive: false });
  // 배면 패널 — 검정 판 대신 밝은 대리석 벽
  addBox(g, S.w, 2.5, 0.14, M.marble, 0, 1.35, S.d / 2 - 0.07);
  addBox(g, S.w + 0.06, 0.04, 0.18, M.brassDim, 0, 2.6, S.d / 2 - 0.07, { receive: false });
  const popupAspect = (S.w * 0.92) / 1.5;
  const signTex = TEX.signTexAspect('POP-UP', 'LIMITED BRANDS', popupAspect, { tone: 'dark', glow: 0.2 });
  const signMat2 = signMat(signTex, 0.3);
  const sign = plane(S.w * 0.92, 1.5, signMat2, { receive: false });
  sign.position.set(0, 1.7, S.d / 2 - 0.16);
  sign.rotation.y = Math.PI;
  g.add(sign);
  W.popup = { group: g, signMat: signMat2, aspect: popupAspect, collider: null, open: false };
  // 카운터
  addBox(g, S.w, 0.9, 0.5, M.cream, 0, 0.57, -S.d / 2 + 0.3);
  addBox(g, S.w + 0.04, 0.05, 0.56, M.brass, 0, 1.04, -S.d / 2 + 0.3, { receive: false });
  // 진열 기둥(스탠드) + 상단 소품 — 박스가 기둥 윗면 중앙에 안착하도록 로컬 좌표를 맞춘다(허공 부유 제거)
  const cols = ['#d98a9a', '#e8c98a', '#8ab0c8', '#b0d0a0'];
  const standZ = S.d * 0.12;
  for (let i = 0; i < 2; i++) {
    const sx = -S.w * 0.28 + i * S.w * 0.56;
    addBox(g, 0.52, 0.92, 0.5, M.ivory, sx, 0.58, standZ, { receive: false });
    addBox(g, 0.46, 0.06, 0.44, M.brass, sx, 1.07, standZ, { receive: false });
    // 기둥 윗면(1.10) 위에 소형 패키지 2개씩 나란히 안착
    for (let k = 0; k < 2; k++) {
      const b = addBox(g, 0.17, 0.16, 0.17, new THREE.MeshStandardMaterial({ color: cols[(i * 2 + k) % 4], roughness: 0.6 }), sx + (k ? 0.1 : -0.1), 1.10 + 0.08, standZ, { receive: false });
      b.rotation.y = 0.18 * (k ? 1 : -1);
    }
    // 작은 디저트 돔 1개
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: '#fbf4ec', roughness: 0.45, transparent: true, opacity: 0.85 }));
    dome.position.set(sx, 1.10 + 0.075, standZ + 0.16); g.add(dome);
  }
  // 후광 스트립
  addBox(g, S.w * 0.9, 0.05, 0.06, M.cove, 0, 2.55, -S.d / 2 + 0.4, { cast: false, receive: false });
  // 매다는 사인 — 천장에서 내려오는 얇은 아크릴 블레이드
  const hang = signPlane(1.8, 0.4, 'POP-UP ZONE', 'LIMITED TIME', { tone: 'light', plate: true, glow: 0.6 });
  hang.position.set(S.x, 2.95, S.z - 0.2);
  hang.rotation.y = Math.PI;
  scene.add(hang);
  // 바닥 표시
  const deco = plane(S.w + 1.2, 0.5, new THREE.MeshStandardMaterial({ color: 0xc9a45c, transparent: true, opacity: 0.25 }), { rx: -Math.PI / 2, receive: false });
  deco.position.set(S.x, 0.018, S.z - S.d / 2 - 0.5);
  scene.add(deco);
  W.popup.collider = W.addCollider(S.x - S.w / 2 - 0.08, S.x + S.w / 2 + 0.08, S.z - S.d / 2 - 0.08, S.z + S.d / 2 + 0.08, { floor: 0, tag: 'popup', active: false });
}

function buildCCTVSpots(scene, W, M) {
  for (const c of CCTV_SPOTS) {
    const g = new THREE.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.yaw;
    scene.add(g);
    g.visible = false;
    const cam = makeCctvMesh(M);
    cam.position.set(0, 0.1, 0.02);
    g.add(cam);
    const led = cam.userData.led;
    W.cctvs.push({ ...c, group: g, led, cam, active: false });
  }
}

/* ================= 입구 · 외부 ================= */
function buildEntrance(scene, W, M) {
  const F = L.floor, d = L.door;
  // 유리 커튼월 (입구 좌우)
  for (const [x1, x2] of [[F.x1, d.x1], [d.x2, F.x2]]) {
    const w = x2 - x1, cx = (x1 + x2) / 2;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, 0.05), M.glass);
    glass.position.set(cx, 2.0, F.z2); scene.add(glass);
    // Phase A — 입구 쇼윈도: 딥그린 몰리언 + 골드 캡(브랜드 간판과 겹치지 않는 공용 창틀만)
    const nMol = Math.round(w / 2.2);
    for (let i = 0; i <= nMol; i++) {
      const mx = x1 + (w / nMol) * i;
      addBox(scene, 0.14, 3.3, 0.16, M.deepGreen, mx, 2.0, F.z2, { receive: false });
      addBox(scene, 0.05, 3.3, 0.18, M.brass, mx, 2.0, F.z2, { receive: false });
    }
    addBox(scene, w, 0.5, 0.16, M.deepGreen, cx, 0.68, F.z2, { receive: false });
    addBox(scene, w, 0.08, 0.2, M.brass, cx, 0.96, F.z2, { receive: false });
    addBox(scene, w, 0.12, 0.16, M.deepGreen, cx, 3.6, F.z2, { receive: false });
    addBox(scene, w, 0.05, 0.18, M.brass, cx, 3.67, F.z2, { receive: false });
  }
  // 자동문
  W.autoDoor = { open: 0, panels: [] };
  const PANEL_W = 1.90;
  const mkDoor = (x, dir) => {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.BoxGeometry(PANEL_W - 0.16, 2.66, 0.05), M.glass);
    glass.position.set(0, 2.05, 0); g.add(glass);
    // 뚜렷한 딥그린 문틀 + 황금 트림 — 유리벽과 구분되는 자동문 문짝
    for (const s of [-1, 1]) {
      addBox(g, 0.13, 3.55, 0.11, M.deepGreen, s * (PANEL_W / 2 - 0.065), 1.86, 0, { receive: false });
      addBox(g, 0.035, 3.45, 0.12, M.brass, s * (PANEL_W / 2 - 0.065), 1.86, 0.01, { receive: false });
    }
    addBox(g, PANEL_W, 0.16, 0.12, M.deepGreen, 0, 3.55, 0, { receive: false });
    addBox(g, PANEL_W, 0.04, 0.13, M.brass, 0, 3.46, 0.01, { receive: false });
    // 하단 킥 패널(딥그린) + 황금 띠 — 문짝이 한눈에 보이게
    addBox(g, PANEL_W - 0.24, 0.62, 0.1, M.deepGreen, 0, 0.45, 0, { receive: false });
    addBox(g, PANEL_W - 0.24, 0.04, 0.115, M.brass, 0, 0.78, 0.005, { receive: false });
    addBox(g, PANEL_W, 0.1, 0.12, M.deepGreen, 0, 0.12, 0, { receive: false });
    // 중앙 미팅 스타일 — 문짝 가운데 세로 띠
    addBox(g, 0.05, 2.66, 0.06, M.deepGreen, 0, 2.05, 0, { receive: false });
    // 골드 손잡이 (양쪽면)
    for (const sz of [0.09, -0.09]) addBox(g, 0.04, 1.0, 0.04, M.brass, dir * (PANEL_W / 2 - 0.26), 1.45, sz, { receive: false });
    for (const sz of [0.09, -0.09]) for (const yy of [0.98, 1.92]) addBox(g, 0.05, 0.05, 0.08, M.brass, dir * (PANEL_W / 2 - 0.26), yy, sz * 0.5, { receive: false });
    g.position.set(x, 0, F.z2);
    g.userData.baseX = x;
    g.userData.dir = dir;
    scene.add(g);
    W.autoDoor.panels.push(g);
    return g;
  };
  // 6짝 대형 유리문 (좌우 3짝씩 슬라이딩)
  const doorCenters = [-4.75, -2.85, -0.95, 0.95, 2.85, 4.75];
  doorCenters.forEach((x, i) => mkDoor(x, x < 0 ? -1 : 1));
  W.autoDoor.left = W.autoDoor.panels[2];
  W.autoDoor.right = W.autoDoor.panels[3];
  // 유리문 시트지 (NOW OPEN · 영업시간) — 유리 위 크림 레터링
  const decalTex = TEX.signTexAspect('NOW OPEN', 'AM 10:00 — PM 08:00', 1, { tone: 'light', px: TEX.signRes(0.78, 0.78), glow: 0.4 });
  for (const [dx, s] of [[-0.95, -1], [0.95, 1]]) {
    const decal = plane(0.78, 0.78, new THREE.MeshStandardMaterial({ map: decalTex, transparent: true, depthWrite: false, emissive: 0xffffff, emissiveMap: decalTex, emissiveIntensity: 0.25 }), { receive: false });
    decal.position.set(dx, 2.15, 0.045);
    (s < 0 ? W.autoDoor.left : W.autoDoor.right).add(decal);
  }
  // 문 앞 황동 로고 라인
  addBox(scene, 6.2, 0.06, 0.06, M.gold, 0, 3.62, F.z2 + 0.02, { receive: false });
  addBox(scene, 12.6, 0.22, 0.32, M.steel, 0, 3.74, F.z2, { receive: false });
  // 상단 파사드 · 간판 — 검정 판 대신 석재 밴드 위 브론즈 레터링
  addBox(scene, 24, 1.7, 0.4, M.facadeStone, 0, 4.62, F.z2 + 0.3, { receive: false });
  addBox(scene, 24.2, 0.05, 0.44, M.brassDim, 0, 5.49, F.z2 + 0.3, { receive: false });
  addBox(scene, 24.2, 0.05, 0.44, M.brassDim, 0, 3.75, F.z2 + 0.3, { receive: false });
  const tex = TEX.signTexAspect(W.storeName, 'DEPARTMENT STORE · 1F', 19 / 1.7, { tone: 'dark', bar: true, px: TEX.signRes(19, 1.7) });
  W.fasciaMat = signMat(tex, 0.35);
  const fascia = plane(19, 1.7, W.fasciaMat, { receive: false });
  fascia.position.set(0, 4.62, F.z2 + 0.52);
  scene.add(fascia);
  // 내부 사인 — 문(높이 3.55m) 위로 올려 출입구를 가리지 않게 (문틀 3.74m 위 ~ 파사드 5.6m 사이)
  const innerPanelMat = new THREE.MeshStandardMaterial({ color: 0xf7f0de, emissive: 0xffe6bd, emissiveIntensity: 0.45, roughness: 0.8 });
  addBox(scene, 9.2, 0.95, 0.07, innerPanelMat, 0, 4.32, F.z2 - 0.05, { receive: false });
  addBox(scene, 9.3, 0.04, 0.10, M.brassDim, 0, 4.81, F.z2 - 0.05, { receive: false });
  addBox(scene, 9.3, 0.04, 0.10, M.brassDim, 0, 3.83, F.z2 - 0.05, { receive: false });
  const innerTex = TEX.signTexAspect(W.storeName, 'WELCOME · 1F', 8.8 / 0.85, { tone: 'dark', bar: false, px: TEX.signRes(8.8, 0.85) });
  W.innerSignMat = signMat(innerTex, 0.6);
  const inner = plane(8.8, 0.85, W.innerSignMat, { receive: false });
  inner.position.set(0, 4.32, F.z2 - 0.095); inner.rotation.y = Math.PI;
  scene.add(inner);
  // 캐노피 — 예전 검은 띠(charcoal)가 2F 난간에서 정문 위 검정 띠로 보였다 → 석재 + 황동 마감
  addBox(scene, 9.6, 0.16, 1.7, M.facadeStone, 0, 3.72, F.z2 + 1.15, { receive: false });
  addBox(scene, 9.7, 0.05, 1.74, M.brassDim, 0, 3.63, F.z2 + 1.15, { receive: false });
  // ── 2F 정면 유리 — 1F 커튼월과 한 면으로 이어지게 (파사드 밴드 위 5.5~7.4m)
  for (const [x1, x2] of [[F.x1, F.x2]]) {
    const w = x2 - x1, cx = (x1 + x2) / 2;
    const gl = new THREE.Mesh(new THREE.BoxGeometry(w, 1.92, 0.06), M.glass);
    gl.position.set(cx, 6.46, F.z2 - 0.02);
    scene.add(gl);
    const n = Math.max(3, Math.round(w / 2.2));
    for (let i = 0; i <= n; i++) addBox(scene, 0.09, 2.0, 0.13, M.brassDim, x1 + (w / n) * i, 6.46, F.z2 - 0.02, { receive: false });
    addBox(scene, w, 0.12, 0.15, M.brassDim, cx, 7.42, F.z2 - 0.02, { receive: false });
    addBox(scene, w, 0.12, 0.15, M.brassDim, cx, 5.50, F.z2 - 0.02, { receive: false });
  }
  // 입구 볼라드
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.85, 12), M.brassDim);
    b.position.set(sx * 4.2, 0.43, F.z2 + 1.2); b.castShadow = false; scene.add(b);
    W.addCollider(sx * 4.2 - 0.14, sx * 4.2 + 0.14, F.z2 + 1.2 - 0.14, F.z2 + 1.2 + 0.14, { floor: 0, tag: 'bollard' });
  }
}

/* ================= 화장실 ================= */
function buildRestroom(scene, W, M) {
  const x1 = 9.2, x2 = 12.4, z1 = 11.2, z2 = 14.75;
  const g = new THREE.Group(); scene.add(g);
  // 바닥 (대리석 타일)
  const fl = plane(x2 - x1, z2 - z1, M.marble, { rx: -Math.PI / 2, receive: true });
  fl.position.set((x1 + x2) / 2, 0.024, (z1 + z2) / 2);
  scene.add(fl);
  // 벽 — 천장(4.0m)까지 올려 복도에 회색 상자가 놓인 느낌을 없앤다
  const WH = L.floor.h1;
  addBox(scene, 0.16, WH, z2 - z1, M.marble, x1, WH / 2, (z1 + z2) / 2);
  addBox(scene, 0.16, WH, 0.24, M.marble, 10.05, WH / 2, z1);
  addBox(scene, 1.1, WH, 0.24, M.marble, 11.85, WH / 2, z1);
  // 외벽 마감 — 매장 벽과 같은 크림 톤 + 황동 라인으로 벽체와 일체화
  addBox(scene, 0.05, WH - 0.1, z2 - z1 + 0.02, M.wallWarm, x1 - 0.1, WH / 2, (z1 + z2) / 2, { receive: false });
  addBox(scene, 0.06, 0.05, z2 - z1 + 0.04, M.brassDim, x1 - 0.13, 2.95, (z1 + z2) / 2, { receive: false });
  addBox(scene, x2 - x1 + 0.12, WH - 0.1, 0.06, M.wallWarm, (x1 + x2) / 2, WH / 2, z1 - 0.14, { receive: false });
  addBox(scene, x2 - x1 + 0.14, 0.05, 0.07, M.brassDim, (x1 + x2) / 2, 2.95, z1 - 0.17, { receive: false });
  // 출입 포털 (황동 프레임)
  for (const [px, pw] of [[x1 + 0.02, 0.09], [11.28, 0.09]]) addBox(scene, pw, 2.5, 0.16, M.brass, px, 1.25, z1 - 0.06, { receive: false });
  addBox(scene, 11.37 - x1, 0.1, 0.18, M.brass, (x1 + 11.28) / 2, 2.5, z1 - 0.06, { receive: false });
  // 천장 마감
  const rc = plane(x2 - x1, z2 - z1, M.ceiling, { rx: Math.PI / 2, receive: false });
  rc.position.set((x1 + x2) / 2, WH - 0.02, (z1 + z2) / 2);
  scene.add(rc);
  W.addCollider(x1 - 0.07, x1 + 0.07, z1, z2, { floor: 0, tag: 'restroom-wall' });
  W.addCollider(x1, 10.12, z1 - 0.12, z1 + 0.12, { floor: 0, tag: 'restroom-wall' });
  W.addCollider(11.3, x2, z1 - 0.12, z1 + 0.12, { floor: 0, tag: 'restroom-wall' });
  // 칸막이 3칸
  for (let i = 0; i < 3; i++) {
    const z = z1 + 0.75 + i * 1.0;
    addBox(scene, 1.15, 2.1, 0.06, M.marble, 11.82, 1.05, z, { receive: false });
    addBox(scene, 0.05, 2.0, 0.9, M.marble, 11.28, 1.0, z + 0.47, { receive: false });
    if (i === 0) addBox(scene, 1.15, 2.0, 0.05, M.marble, 11.82, 1.0, z - 0.02, { receive: false });
    W.addCollider(11.24, 12.4, z - 0.06, z + 0.06, { floor: 0, tag: 'restroom-stall', active: true });
    // 변기
    addBox(scene, 0.42, 0.4, 0.6, M.ivory, 12.0, 0.2, z + 0.45, { receive: false });
    addBox(scene, 0.36, 0.5, 0.14, M.ivory, 12.0, 0.62, z + 0.72, { receive: false });
  }
  addBox(scene, 0.06, 2.1, 3.0, M.marble, 11.24, 1.05, 12.75, { receive: false });
  W.addCollider(11.2, 11.28, 11.25, 14.25, { floor: 0, tag: 'restroom-stall' });
  // 세면대 · 거울
  for (const sx of [-0.45, 0.45]) {
    const cx = 10.65 + sx;
    addBox(scene, 0.7, 0.14, 0.5, M.marble, cx, 0.82, 14.35, { receive: false });
    addBox(scene, 0.09, 0.34, 0.09, M.steel, cx, 1.05, 14.55, { receive: false });
    const sink = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.1, 16), M.ivory);
    sink.position.set(cx, 0.78, 14.35); g.add(sink);
    const mirror = plane(0.66, 0.9, M.mirror, { receive: false });
    mirror.position.set(cx, 1.7, 14.66);
    scene.add(mirror);
  }
  // 안내판 — 대리석 벽 위 진한 레터링 (양면)
  const signTex = TEX.signTexAspect('RESTROOM', 'MEN · WOMEN', 2.0 / 0.5, { tone: 'dark', px: TEX.signRes(2.0, 0.5), glow: 0.25 });
  const signMatR = signMat(signTex, 0.3);
  signMatR.side = THREE.DoubleSide;
  const sign = plane(2.0, 0.5, signMatR, { receive: false });
  sign.position.set(10.7, 2.9, z1 + 0.02);
  scene.add(sign);
  const sign2 = plane(2.0, 0.5, signMatR, { receive: false });
  sign2.position.set(10.7, 2.9, z1 - 0.02);
  sign2.rotation.y = Math.PI;
  scene.add(sign2);
  // 조명
  const rl = new THREE.PointLight(0xe8f6ff, 12, 7, 2);
  rl.position.set(10.7, 2.6, 12.9);
  scene.add(rl);
  // 복도 조명 (안내 간판이 잘 보이게)
  const cl = new THREE.PointLight(0xffe9c8, 7, 8, 2);
  cl.position.set(x1 - 1.1, 2.9, (z1 + z2) / 2);
  scene.add(cl);
  // 안내 매트
  addBox(scene, 1.1, 0.012, 0.6, M.carpet, 10.7, 0.028, z1 - 0.4, { cast: false, receive: true });
  W.restroom = { x: 10.7, z: 12.9, door: { x: 10.7, z: z1 - 0.6 } };
}


/* ================= 야외 광장 ↔ B2 지하주차장 경사로 =================
   광장 남동쪽(z 25.6, y 0)에서 건물 동쪽 옆면을 따라 B2 바닥(y -8)까지 내려간다.
   플레이어가 실제로 걸어 내려가 B2 동벽 개구부로 들어간다. */
function buildParkingRamp(scene, W, M) {
  const R = PRAMP;
  const len = R.zTop - R.zBot;
  const drop = R.yTop - R.yBot;                       // 8
  const ang = Math.atan2(drop, len);
  const cx = (R.x1 + R.x2) / 2, cz = (R.zTop + R.zBot) / 2;
  const g = new THREE.Group(); scene.add(g);

  // ── 경사로 바닥 (아스팔트 + 중앙 유도선)
  const rampMat = new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), color: 0x9b989c, roughness: 0.95, side: THREE.DoubleSide });
  const ramp = new THREE.Mesh(new THREE.PlaneGeometry(R.x2 - R.x1, Math.hypot(len, drop)), rampMat);
  ramp.rotation.x = -Math.PI / 2 - ang;
  ramp.position.set(cx, (R.yTop + R.yBot) / 2 - 0.02, cz);
  ramp.receiveShadow = true;
  g.add(ramp);
  // 노면 유도선
  for (let i = 0; i < 7; i++) {
    const z = R.zTop - len * (i / 7 + 0.05);
    const yy = pRampY(z) + 0.03;
    addBox(g, 0.14, 0.02, 1.5, M.ivory, cx - 1.5, yy, z, { receive: false, cast: false });
    addBox(g, 0.14, 0.02, 1.5, M.ivory, cx + 1.5, yy, z, { receive: false, cast: false });
  }
  // ── 옹벽 (양옆) + 상단 연석·난간
  for (const sx of [-1, 1]) {
    const wx = sx < 0 ? R.x1 - 0.2 : R.x2 + 0.2;
    addBox(g, 0.4, drop + 1.2, len + 0.4, M.wallWarm, wx, R.yBot / 2 + 0.3, cz, { receive: true });
    addBox(g, 0.5, 0.12, len + 0.4, M.brassDim, wx, 0.36, cz, { receive: false });
    // 지상 구간 난간 (구덩이로 떨어지지 않게)
    for (let i = 0; i <= 6; i++) {
      const z = R.zTop - (len + 0.2) * (i / 6);
      if (pRampY(z) < -1.4) continue;
      addBox(g, 0.06, 1.0, 0.06, M.brassDim, wx, 0.86, z, { receive: false });
    }
    addBox(g, 0.06, 0.06, len + 0.2, M.brassDim, wx, 1.34, cz, { receive: false });
  }
  // ── 램프 끝 착지대 (B2 바닥 높이) — 폭·깊이를 넓혀 정면이 막힌 느낌 없이 B2 주차장으로 바로 연결
  addBox(g, R.x2 - R.door.x + 0.1, 0.24, 4.9, rampMat, (R.door.x + R.x2) / 2, R.yBot + 0.1, 7.15, { receive: true });
  // 착지대 둘레 벽 (동쪽 외벽만 남기고 북쪽은 뒤로 물림 — 앞이 넓게 트여 보이게)
  addBox(g, 0.36, 3.4, 4.9, M.wallWarm, R.x2 + 0.18, R.yBot + 1.7, 7.15, { receive: false });
  addBox(g, R.x2 - R.door.x + 0.4, 3.4, 0.36, M.wallWarm, (R.door.x + R.x2) / 2, R.yBot + 1.7, 4.6, { receive: false });
  // 착지대 천장(밤하늘 노출 방지) — B2 천장과 같은 높이(-4.45)로 덮는다
  addBox(g, R.x2 - R.door.x + 0.45, 0.16, 5.0, M.ceiling2 || M.ceiling || M.wallWarm, (R.door.x + R.x2) / 2 + 0.12, R.yBot + 3.6, 7.15, { receive: false, cast: false });
  for (let i = 0; i < 2; i++) addBox(g, 0.9, 0.05, 0.28, M.lightPanel, (R.door.x + R.x2) / 2 + (i ? 1.0 : -1.0), R.yBot + 3.5, 7.15, { receive: false, cast: false });
  // ── 램프 입구 간판 (Phase A) — 딥그린 판 + 골드 프레임, 광장(남)과 램프 안(북) 양면에서 선명하게 보인다
  //    (예전엔 판이 램프 안쪽을 향해 광장에서는 빈 문틀처럼 보였다)
  addBox(g, 3.6, 1.06, 0.14, M.deepGreen, cx, 3.08, R.zTop - 0.12, { receive: false, cast: false });
  addBox(g, 3.72, 0.06, 0.18, M.brass, cx, 3.64, R.zTop - 0.12, { receive: false });
  addBox(g, 3.72, 0.06, 0.18, M.brass, cx, 2.52, R.zTop - 0.12, { receive: false });
  for (const sx of [-1, 1]) addBox(g, 0.1, 3.06, 0.1, M.darkMetal, cx + sx * 1.5, 1.53, R.zTop - 0.12, { receive: false });
  const mouthSign = signPlane(3.4, 0.92, 'PARKING B2', 'ENTRANCE · UNDERGROUND · 80 BAYS', { tone: 'light', glow: 0.95 });
  mouthSign.position.set(cx, 3.08, R.zTop - 0.12 + 0.08);
  g.add(mouthSign);
  const mouthSign2 = signPlane(3.4, 0.92, 'PARKING B2', 'DOWN RAMP · EXIT', { tone: 'light', glow: 0.95 });
  mouthSign2.position.set(cx, 3.08, R.zTop - 0.12 - 0.08);
  mouthSign2.rotation.y = Math.PI;
  g.add(mouthSign2);
  const arrow = signBoth(1.9, 0.5, 'P ▼ B2', 'DOWN RAMP', { tone: 'light', plate: true, glow: 0.7 });
  arrow.position.set(R.x1 - 0.42, 2.1, R.zTop - 1.2);
  arrow.rotation.y = -Math.PI / 2;
  g.add(arrow);
  // 램프 옹벽(양옆) — 1F 레이어 충돌: 난간·옹벽을 통과해 램프 구덩이로 들어가지 못하게 한다
  W.addCollider(R.x1 - 0.48, R.x1 + 0.06, R.zBot, R.zTop + 0.15, { floor: 0, tag: 'ramp-wall' });
  W.addCollider(R.x2 - 0.06, R.x2 + 0.48, R.zBot, R.zTop + 0.15, { floor: 0, tag: 'ramp-wall' });
  // ── 램프 조명 (점광 2개 — 그림자·셰이더 부하를 늘리지 않게 최소만)
  for (let i = 0; i < 2; i++) {
    const z = R.zTop - 3.0 - i * 7.0;
    const l = new THREE.PointLight(0xfff2da, 18, 20, 2);
    l.position.set(cx, pRampY(z) + 2.6, z);
    g.add(l);
    addBox(g, 0.9, 0.08, 0.3, M.lightPanel, cx, pRampY(z) + 2.9, z, { cast: false, receive: false });
  }
  // ── B2 동벽 개구부 문틀 (층 안쪽에서도 보이게 밝은 문)
  const doorZ1 = R.door.z1, doorZ2 = R.door.z2;
  const doorCz = (doorZ1 + doorZ2) / 2;
  addBox(g, 0.4, 0.3, doorZ2 - doorZ1 + 0.7, M.brass, R.door.x + 0.1, R.yBot + 2.62, doorCz, { receive: false });
  for (const zz of [doorZ1 - 0.16, doorZ2 + 0.16]) addBox(g, 0.4, 2.62, 0.24, M.brass, R.door.x + 0.1, R.yBot + 1.31, zz, { receive: false });
  addBox(g, 0.06, 0.66, 2.36, M.deepGreen, R.x2 - 0.02, R.yBot + 2.95, doorCz, { receive: false, cast: false });
  addBox(g, 0.08, 0.05, 2.4, M.brass, R.x2 - 0.02, R.yBot + 3.30, doorCz, { receive: false, cast: false });
  addBox(g, 0.08, 0.05, 2.4, M.brass, R.x2 - 0.02, R.yBot + 2.60, doorCz, { receive: false, cast: false });
  const inSign = signPlane(2.2, 0.54, 'PARKING B2', 'EXIT · RAMP UP TO PLAZA', { tone: 'light', glow: 0.95, mesh: { ry: -Math.PI / 2 } });
  inSign.position.set(R.x2 - 0.06, R.yBot + 2.95, doorCz);
  g.add(inSign);
  const doorLight = new THREE.PointLight(0xfff0cf, 11, 14, 2);
  doorLight.position.set(R.x2 - 1.2, R.yBot + 2.3, doorCz);
  g.add(doorLight);
  W.parkingRamp = { x: cx, zTop: R.zTop, zBot: R.zBot, w: R.x2 - R.x1 };
  void M;
}

function buildParking(scene, W, M) {
  const P = L.parking;
  // 주차 차로는 광장 앞쪽(남측)만 아스팔트 — 건물 앞 18m 는 보도 포장 광장으로 남긴다
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(P.x2 - P.x1 + 26, 12.4), new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0.005, P.z2 - 5.6);
  ground.receiveShadow = true;
  scene.add(ground);
  // 앞 광장 포장 — 건물 남벽에서 18m, 두께 있는 석재 데크 (얇은 평면은 아스팔트와 겹쳐 보였다)
  const paveMat = new THREE.MeshStandardMaterial({ color: 0xd3ccba, roughness: 0.88, metalness: 0.02 });
  const paveW = PRAMP.x1 + 26;      // 왼쪽 조각 폭 (x -26 ~ 경사로 서벽)
  const pave = addBox(scene, paveW, 0.16, 5.4, paveMat, -26 + paveW / 2, 0.08, L.floor.z2 + 2.7, { receive: true });
  addBox(scene, 26 - PRAMP.x2, 0.16, 5.4, paveMat, PRAMP.x2 + (26 - PRAMP.x2) / 2, 0.08, L.floor.z2 + 2.7, { receive: true });
  // 중앙 보행로 — 주차 차로를 가로질러 도로까지
  const walkMid = addBox(scene, 18.6, 0.16, 12.4, paveMat, 0, 0.08, P.z2 - 5.9, { receive: true });
  void walkMid;
  // 횡단보도 줄무늬 — 도로를 가로지르는 띠(길이 z)에 줄무늬는 도로와 나란히(x) 놓여야 한다.
  //   예전엔 줄무늬가 도로 진행 방향으로 서 있어 연석과 엇갈려 보였다(제보 17).
  for (let i = 0; i < 9; i++) {
    addBox(scene, 4.6, 0.012, 0.55, M.ivory, 0, 0.068, 38.9 + i * 0.66, { receive: false, cast: false });
  }
  // 광장 벤치 2 + 화분 4
  for (const [bx, bz] of [[-7.5, 24.6], [7.5, 24.6]]) {
    addBox(scene, 2.4, 0.12, 0.7, M.walnut, bx, 0.42, bz, { cast: false });
    addBox(scene, 2.3, 0.1, 0.62, M.ivory, bx, 0.52, bz, { receive: false, cast: false });
    for (const sx of [-1, 1]) addBox(scene, 0.12, 0.36, 0.6, M.brassDim, bx + sx * 1.0, 0.2, bz, { receive: false, cast: false });
    W.addCollider(bx - 1.2, bx + 1.2, bz - 0.4, bz + 0.4, { floor: 0, tag: 'bench' });
  }
  // 화분은 주차 차로·진입로 안에 두지 않는다 — 건물 앞 보도 가장자리로 (제보 16)
  for (const [px, pz] of [[-11.5, 21.0], [11.5, 21.0], [-16.5, 21.0], [16.5, 21.0]]) {
    const pl = makePlant(M, 1.5); pl.position.set(px, 0, pz); scene.add(pl);
    W.addCollider(px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, { floor: 0, tag: 'planter' });
  }
  // 주차선
  for (const b of P.bays) {
    addBox(scene, 2.5, 0.01, 0.1, M.ivory, b.x, 0.015, b.z - 2.3, { receive: false, cast: false });
    addBox(scene, 0.1, 0.01, 4.4, M.ivory, b.x - 1.25, 0.015, b.z, { receive: false, cast: false });
    addBox(scene, 0.1, 0.01, 4.4, M.ivory, b.x + 1.25, 0.015, b.z, { receive: false, cast: false });
  }
  // 휠 스토퍼
  for (const b of P.bays) {
    if (b.dir > 0) addBox(scene, 1.4, 0.1, 0.25, M.steel, b.x, 0.06, b.z - 1.9, { receive: false });
  }
  // 주차 칸에 세워 둔 손님 차량 — 영업 전에도 휑하지 않게
  const parkedCar = (bx, bz, color, flip) => {
    const g = buildCarModel(color, { suv: Math.random() < 0.34 });
    g.position.set(bx, 0, bz + 0.15);
    g.rotation.y = flip ? Math.PI : 0;
    scene.add(g);
    W.addCollider(bx - 1.05, bx + 1.05, bz - 2.15, bz + 2.15, { floor: 0, tag: 'parked-car' });
  };
  const parkColors = ['#dedad2', '#2a3038', '#7a2a30', '#3c4a58', '#b9b2a2'];
  const bayList = L.parking.bays;
  W.parkedBays = [];
  // 램프 정면(x 18.3~22.7)을 가리지 않는 칸에만 미리 세워 둔다 — 칸의 고유 번호(b.idx)로 고른다
  [0, 2, 5, 7, 101, 103, 104, 106].forEach((want, i) => {
    const b = bayList.find((x) => x.idx === want);
    if (!b || W.parkedBays.includes(b.idx)) return;
    if (b.x > 17.5 && b.z < 32) return;   // 램프 진입로(동쪽 앞줄)는 비워 둔다
    W.parkedBays.push(b.idx);
    parkedCar(b.x, b.z, parkColors[i % parkColors.length], b.dir < 0);
  });
  // 주차장 사인 — 바닥 기둥에 붙는 표지 (얇은 블레이드)
  const sign = signBoth(3.6, 0.8, 'P PARKING', 'CUSTOMER PARKING', { tone: 'light', plate: true, glow: 0.5 });
  sign.position.set(-18.6, 2.6, P.z1 + 0.6);
  scene.add(sign);
  // 입구 안내 — 앞(남쪽)·뒤(북쪽) 모두 정방향으로 읽히게 양면
  const arrows = signBoth(3.0, 0.6, 'ENTRANCE →', 'PARKING B2', { tone: 'light', plate: true, glow: 0.5 });
  arrows.position.set(16.4, 2.6, 24.0);
  scene.add(arrows);
  // 보행 통로
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(13.0, 2.6), new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.02, L.floor.z2 + 1.2);
  walk.receiveShadow = true;
  scene.add(walk);
  // 경계 커브
  W.addCollider(P.x1 - 0.4, P.x1 + 0.1, P.z1, P.z2, { floor: 0, tag: 'curb' });
  W.addCollider(P.x2 - 0.1, P.x2 + 0.4, P.z1, P.z2, { floor: 0, tag: 'curb' });
  W.addCollider(P.x1, P.x2, P.z2 - 0.1, P.z2 + 0.3, { floor: 0, tag: 'curb' });
  // ── 야외 광장 ↔ B2 지하주차장 경사로 (동쪽 옆면) — 플레이어가 걸어서 오간다 (제보 14)
  buildParkingRamp(scene, W, M);
  // 1F 안내 — 엘리베이터 옆 '주차장은 B2'
  const inDoor = signBoth(1.9, 0.5, 'PARKING ▼ B2', 'ELEVATOR · WEST LOBBY', { tone: 'light', plate: true, glow: 0.6 });
  inDoor.position.set(-16.16, 2.55, 1.2);
  inDoor.rotation.y = Math.PI / 2;
  scene.add(inDoor);
  // 가로수 — 주차장 안(차로·주차칸)에 서 있던 나무를 주차장 바깥 화단 띠로 옮긴다 (제보 16)
  for (const [x, z] of [[-25.4, 22.6], [25.4, 22.6], [-25.4, 29.4], [25.4, 29.4], [-20.6, 21.2], [17.9, 21.6]]) {
    const p = makePlant(M, 1.3); p.position.set(x, 0, z); scene.add(p);
    W.addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, { floor: 0, tag: 'tree' });
  }
  for (const [x, z] of [[-24.0, 33.0], [24.0, 33.0]]) {
    addBox(scene, 0.14, 5.4, 0.14, M.darkMetal, x, 2.7, z, { receive: false });
    addBox(scene, 1.0, 0.1, 0.12, M.darkMetal, x - Math.sign(x) * 0.5, 5.32, z, { receive: false });
    addBox(scene, 0.36, 0.1, 0.34, M.darkMetal, x - Math.sign(x) * 0.95, 5.22, z, { receive: false });
    addBox(scene, 0.32, 0.06, 0.3, M.lightPanel, x - Math.sign(x) * 0.95, 5.16, z, { receive: false });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xffe0a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(3.4, 3.4, 1); glow.position.set(x - Math.sign(x) * 0.95, 5.1, z); scene.add(glow);
    const pl = new THREE.PointLight(0xffd28a, 10, 12, 2);
    pl.position.set(x - Math.sign(x) * 0.95, 5.0, z); scene.add(pl);
  }
}

/* ================= 상층부 외관(타워) =================
   예전엔 1F·2F 골조(7.75m)까지만 보여 5층 건물이 2층처럼 낮아 보였다.
   3F·4F·5F 는 해금될 때마다 외벽 한 층(3.75m)이 실제로 올라가고, 옥상도 그 위로 따라 올라간다.
   ?master=1 (전 층 해금) 에서는 5층 전체 높이다. */
const TOWER = { band: 3.75, count: 3 };   // 3F · 4F · 5F
function buildTower(scene, W, M) {
  const F = L.floor;
  const baseY = F.h2;                     // 2F 골조 상단
  const X1 = F.x1 - 0.15, X2 = F.x2 + 0.15, Z1 = F.z1 - 0.15, Z2 = F.z2 + 0.15;
  const g = new THREE.Group();
  scene.add(g);
  const stone = new THREE.MeshStandardMaterial({ map: TEX.wallTex(), color: 0xd8cfbd, roughness: 0.9 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8f887c, roughness: 0.92 });
  // 창밴드 — 검게 죽지 않게 밝은 청회색 유리(하늘 반사 톤)
  // Phase A: 3F~5F 리본 창을 불투명 판 → 투명 유리로 (실내 창 개구부 너머 도시 풍경이 보이게)
  const ribbon = new THREE.MeshPhysicalMaterial({ color: 0xcfe6f4, roughness: 0.05, metalness: 0.0, envMapIntensity: 1.6, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a48, roughness: 0.32, metalness: 0.85 });
  W.towerBands = [];
  for (let i = 0; i < TOWER.count; i++) {
    const id = ['3F', '4F', '5F'][i];
    const y0 = baseY + i * TOWER.band;
    const bg = new THREE.Group();
    bg.position.y = y0;
    g.add(bg);
    const H = TOWER.band;
    // 외벽 4면 — 아래 1.0m 석재 띠 + 위 2.35m 유리 리본 + 상단 0.4m 석재 캡
    const face = (len, cx, cz, ry) => {
      const fg = new THREE.Group();
      fg.position.set(cx, 0, cz);
      fg.rotation.y = ry;
      bg.add(fg);
      addBox(fg, len, 1.0, 0.3, stone, 0, 0.5, 0, { receive: false, cast: false });
      addBox(fg, len, 2.35, 0.16, ribbon, 0, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fg, len, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      // 세로 멀리언 · 가로 트랜섬 (외관 장식 — 그림자는 만들지 않는다)
      const n = Math.max(2, Math.round(len / 4.2));
      for (let k = 0; k <= n; k++) addBox(fg, 0.10, 2.35, 0.22, bronze, -len / 2 + (len / n) * k, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fg, len, 0.10, 0.22, bronze, 0, 1.0 + 2.35, 0, { receive: false, cast: false });
    };
    face(X2 - X1, 0, Z1, 0);                  // 북
    face(X2 - X1, 0, Z2, Math.PI);            // 남
    // 2027-01-01 (MGD-ELEVATOR-CLIP-001): 서쪽 외벽 밴드도 엘리베이터 개구부(ELEV_OPEN z)를 비우고 두 토막으로 세운다.
    //   3F~5F 층 서벽을 개구하면 이 외벽 밴드(석재 0~1m · 유리 리본 1~3.35m, x −17.85~−17.55)가 카 안을 가로질러
    //   미러 앞을 막고 핸드레일을 다시 가로지른다 — 층 서벽과 같은 개구 z 구간만 비운다.
    for (const [za, zb] of elevOpenSpans(Z1, Z2)) face(zb - za, X1, (za + zb) / 2, -Math.PI / 2);   // 서(개구부 분할)
    // d38: 동쪽 면 — 화장실 블록이 외벽 밖으로 파고든 구간은 비우고 북·남 조각 + 상단 린텔로 세운다
    {
      const tFid = ['3F', '4F', '5F'][i];
      const tb = REST_BLOCKS[tFid];
      const hz1 = tb.z1 - 0.14, hz2 = tb.az2 + 0.14, hy = 3.12;
      face(Math.max(0.05, hz1 - Z1), X2, (Z1 + hz1) / 2, Math.PI / 2);
      face(Math.max(0.05, Z2 - hz2), X2, (hz2 + Z2) / 2, Math.PI / 2);
      const lg = new THREE.Group(); lg.position.set(X2, 0, (hz1 + hz2) / 2); lg.rotation.y = Math.PI / 2; bg.add(lg);
      addBox(lg, hz2 - hz1, H - hy, 0.3, stone, 0, hy + (H - hy) / 2, 0, { receive: false, cast: false });
      addBox(lg, hz2 - hz1, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      addBox(lg, hz2 - hz1, 0.1, 0.22, bronze, 0, hy + 0.06, 0, { receive: false, cast: false });
      // 2026-12-19: 블록 자리 개구부 덮개 — 화장실 블록은 층 그룹(3F/4F/5F)과 함께 숨겨지므로,
      //   아래층(3F·4F)에서 위를 올려다보면 이 자리가 빈 구멍이 되어 밤하늘(검은 직사각형 판)이 보였다.
      //   같은 석재·리본창 마감의 덮개를 두고, 해당 층 그룹이 보일 때만 숨긴다(setFloorView).
      const fill = new THREE.Group(); fill.position.set(X2, 0, (hz1 + hz2) / 2); fill.rotation.y = Math.PI / 2; bg.add(fill);
      const fLen = hz2 - hz1;
      addBox(fill, fLen, 1.0, 0.3, stone, 0, 0.5, 0, { receive: false, cast: false });
      addBox(fill, fLen, 2.35, 0.16, ribbon, 0, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fill, fLen, 0.4, 0.3, stone, 0, H - 0.2, 0, { receive: false, cast: false });
      const fn = Math.max(2, Math.round(fLen / 4.2));
      for (let k = 0; k <= fn; k++) addBox(fill, 0.10, 2.35, 0.22, bronze, -fLen / 2 + (fLen / fn) * k, 1.0 + 2.35 / 2, 0, { receive: false, cast: false });
      addBox(fill, fLen, 0.10, 0.22, bronze, 0, 1.0 + 2.35, 0, { receive: false, cast: false });
      (W.towerRestFills = W.towerRestFills || []).push({ fid: tFid, group: fill });
    }
    // 모서리 기둥
    for (const [cx, cz] of [[X1, Z1], [X2, Z1], [X1, Z2], [X2, Z2]]) {
      addBox(bg, 0.55, H, 0.55, stoneDark, cx, H / 2, cz, { receive: false, cast: false });
      addBox(bg, 0.62, 0.08, 0.62, bronze, cx, H - 0.04, cz, { receive: false, cast: false });
    }
    // 층 표시등 (외벽 코너) — 밤에 층이 읽히게
    const plate = signPlane(1.5, 0.34, id, W.storeName || 'MAISON LUMIÈRE', { tone: 'light', glow: 0.5, px: 512 });
    plate.position.set(0, 1.55, Z2 + 0.22);
    bg.add(plate);
    W.towerBands.push({ id, group: bg, y0, top: y0 + H });
  }
  // 옥상 — 가장 높이 올라간 층 위로 따라 움직인다
  const roof = new THREE.Group();
  g.add(roof);
  const RF = Math.max(X2 - X1, Z2 - Z1);
  addBox(roof, X2 - X1 + 1.2, 0.5, Z2 - Z1 + 1.2, stoneDark, 0, 0.25, 0, { receive: false, cast: false });
  // 파라펫
  for (const [w, d, x, z] of [[X2 - X1 + 1.2, 0.4, 0, Z1 - 0.4], [X2 - X1 + 1.2, 0.4, 0, Z2 + 0.4], [0.4, Z2 - Z1 + 1.2, X1 - 0.4, 0], [0.4, Z2 - Z1 + 1.2, X2 + 0.4, 0]]) {
    addBox(roof, w, 1.0, d, stone, x, 1.0, z, { receive: false });
    addBox(roof, w + 0.08, 0.1, d + 0.08, bronze, x, 1.52, z, { receive: false });
  }
  // 옥상 설비 — 냉각탑 · 공조기 · 안테나
  for (const [x, z, w, d, h] of [[-9, 6, 4.2, 3.0, 1.6], [1.5, 9, 3.4, 2.4, 1.2], [9.5, -2, 2.6, 2.6, 2.2], [-6, -9, 3.8, 2.2, 1.0]]) {
    addBox(roof, w, h, d, stoneDark, x, 0.5 + h / 2, z, { receive: false });
    addBox(roof, w + 0.2, 0.12, d + 0.2, bronze, x, 0.5 + h + 0.06, z, { receive: false });
  }
  // Phase A: 옥상 남동쪽 모서리 위로 튀어나와 보이던 안테나 마스트·비콘 제거(사용자 제보 — 정면 외관 지붕 위 막대)
  void RF;

  W.tower = { group: g, roof, baseY };
  // n = 해금된 상층부 층수(0~3) · 0 이면 2F 골조까지만
  W.setTowerHeight = (n) => {
    const cnt = Math.max(0, Math.min(TOWER.count, n | 0));
    W.towerBands.forEach((b, i) => { b.group.visible = i < cnt; });
    roof.visible = true;                       // 옥상은 항상 있다 — 상층부가 없으면 2F 골조 위
    roof.position.y = baseY + cnt * TOWER.band;
    W.towerCount = cnt;
  };
  W.setTowerHeight(0);
}

function buildExterior(scene, W, M) {
  const P = L.parking;
  // 하늘
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.MeshBasicMaterial({ map: TEX.skyTex(true), color: 0xbfd8f0, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  W.sky = sky;
  // 바닥 지면 — 사방 320m, 어디서 봐도 끝자락이 보이지 않게.
  //   지하주차장 경사로가 내려가는 구덩이(HOLE)만 비워 두고 네 조각으로 깐다.
  const HOLE = { x1: PRAMP.x1 - 0.05, x2: PRAMP.x2 + 0.05, z1: PRAMP.door.z1 - 0.2, z2: PRAMP.zTop + 0.02 };
  const planeHole = (w, d, cx, cz, y, mat, hole, step = 0) => {
    const add = (x1, x2, z1, z2) => {
      if (x2 - x1 < 0.02 || z2 - z1 < 0.02) return;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), mat);
      p.rotation.x = -Math.PI / 2;
      p.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      scene.add(p);
    };
    const X1 = cx - w / 2, X2 = cx + w / 2, Z1 = cz - d / 2, Z2 = cz + d / 2;
    const vx1 = hole ? Math.max(X1, hole.x1) : X1, vx2 = hole ? Math.min(X2, hole.x2) : X1;
    const vz1 = hole ? Math.max(Z1, hole.z1) : Z1, vz2 = hole ? Math.min(Z2, hole.z2) : Z1;
    if (!hole) { add(X1, X2, Z1, Z2); return; }
    add(X1, X2, Z1, vz1);
    add(X1, X2, vz2, Z2);
    add(X1, vx1 - step, vz1, vz2);
    add(vx2 + step, X2, vz1, vz2);
  };
  // 지면 — 지하주차장 램프 구멍(HOLE)과 양쪽 1F↔B1 에스컬레이터 개구부(B1_HOLES) 자리를 모두 비운다.
  //   예전엔 이 아스팔트 판(y -0.06)이 에스컬레이터 구멍을 그대로 덮어, 1F 에스컬레이터 입구에서 검은 판만 보였다(지윤 님 제보).
  const B1_GAPS = B1_HOLES.map((h) => ({ x1: h.x1 - 0.12, x2: h.x2 + 0.12, z1: h.z1 - 0.12, z2: h.z2 + 0.12 }));
  for (const r of rectsMinus({ x1: -160, x2: 160, z1: -152, z2: 168 }, [{ ...HOLE }, ...B1_GAPS])) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(r.x2 - r.x1, r.z2 - r.z1), new THREE.MeshBasicMaterial({ color: 0x3a3d38 }));
    p.rotation.x = -Math.PI / 2;
    p.position.set((r.x1 + r.x2) / 2, -0.055, (r.z1 + r.z2) / 2);
    scene.add(p);
  }
  // 앞 광장 — 건물 남벽(20.25)에서 도로 앞(38.25)까지 18m 를 비운다
  const plazaMid = (L.floor.z2 + L.parking.roadZ) / 2;
  planeHole(320, L.parking.roadZ - L.floor.z2, 0, plazaMid, -0.03,
    new THREE.MeshBasicMaterial({ map: TEX.sidewalkTex(), color: 0x8a8478 }), HOLE);
  // 도로 — 양쪽 끝(-140~140)까지 길게 이어진다
  const road = new THREE.Mesh(new THREE.PlaneGeometry(300, 12), new THREE.MeshStandardMaterial({ map: TEX.asphaltTex(), roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.002, P.roadZ + 6);
  scene.add(road);
  for (let i = -27; i <= 27; i++) addBox(scene, 2.4, 0.01, 0.16, M.ivory, i * 5.5, 0.02, P.roadZ + 6, { receive: false, cast: false });
  // 인도
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(300, 2.6), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.03, P.roadZ - 1.3);
  scene.add(walk);
  addBox(scene, 300, 0.18, 0.25, M.steel, 0, 0.09, P.roadZ - 0.1, { receive: true });
  // 건너편 인도 · 경계석
  const walk2 = new THREE.Mesh(new THREE.PlaneGeometry(300, 3.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  walk2.rotation.x = -Math.PI / 2;
  walk2.position.set(0, 0.03, P.roadZ + 13.6);
  scene.add(walk2);
  // 지역별 외부 풍경 그룹 (도심 / 소도시 / 분수 광장)
  const cityG = new THREE.Group(); scene.add(cityG);
  W.cityMats = [];   // 낮에는 창문 발광을 끄고 밤에만 켠다
  W.regionGroups = { city: cityG, town: new THREE.Group(), plaza: new THREE.Group() };
  scene.add(W.regionGroups.town); scene.add(W.regionGroups.plaza);
  const seeds = [3, 7, 11, 19, 23, 29, 31, 41, 43, 47];
  for (let i = 0; i < 10; i++) {
    const w = 8 + (i % 3) * 3.5, h = 12 + ((i * 7) % 6) * 4.5, d = 8;
    const x = -56 + i * 12.4;
    // 낮에도 하늘이 휑하지 않게 — 밝은 상가 외벽 + 밤에만 켜지는 창문 발광
    const tex = TEX.dayFacadeTex(seeds[i]);
    const litTex = TEX.buildingTex(seeds[i], 0.4 + (i % 3) * 0.12);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0.0, roughness: 0.9 });
    W.cityMats.push(mat);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, h / 2, 70 + (i % 2) * 8);
    cityG.add(b);
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const tex = TEX.dayFacadeTex(51 + i + (sx > 0 ? 5 : 0));
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(12, 16 + i * 4, 12), mat);
      b.position.set(sx * (44 + i * 14), 8 + i * 2, 44 + i * 12);
      cityG.add(b);
    }
  }
  // 주차장 좌우·뒤 외곽 상가 — 어느 각도에서도 휑한 지평선이 보이지 않게 감싼다
  const flank = [
    // [x, z, w, d, h, seed]
    [-30.5, 22.0, 9, 12, 10, 61], [-33.5, 34.0, 11, 14, 13, 62], [-38.0, 52.0, 12, 12, 16, 63],
    [30.5, 22.0, 9, 12, 9, 64], [33.5, 34.0, 11, 14, 12, 65], [38.0, 52.0, 12, 12, 15, 66],
    [-16.0, 62.0, 13, 10, 8, 67], [0.0, 64.0, 14, 10, 10, 68], [16.0, 62.0, 13, 10, 8, 69],
    [-52.0, 46.0, 14, 12, 12, 71], [52.0, 46.0, 14, 12, 11, 72],
    [-20.0, 72.0, 16, 12, 14, 73], [20.0, 72.0, 16, 12, 13, 74],
  ];
  const dayTexCache = new Map();
  for (const [bx, bz, bw, bd, bh, seed] of flank) {
    const key = seed % 4;
    if (!dayTexCache.has(key)) dayTexCache.set(key, TEX.dayFacadeTex(seed));
    const mat = new THREE.MeshStandardMaterial({ map: dayTexCache.get(key), roughness: 0.9, metalness: 0.02, color: 0xffffff });
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    b.position.set(bx, bh / 2, bz);
    b.castShadow = false; b.receiveShadow = false;
    cityG.add(b);
    // 옥상 파라펫
    addBox(cityG, bw + 0.4, 0.45, bd + 0.4, M.cream, bx, bh + 0.2, bz, { receive: false });
    // 간판 (앞면) — 남쪽을 보는 상가는 회전
    const sign = signPlane(Math.min(bw * 0.72, 6.4), 1.0, ['MART', 'CAFE', 'SALON', 'BOOKS', 'HOTEL'][seed % 5], 'STREET', { tone: 'dark', glow: 0.16 });
    const southFace = bz < 22;
    sign.position.set(bx, 3.0, bz + (southFace ? bd / 2 + 0.14 : -bd / 2 - 0.14));
    if (!southFace) sign.rotation.y = Math.PI;
    cityG.add(sign);
  }
  // 주차장 서쪽 보도 + 경계석 + 볼라드 + 가로등 — 동쪽 보도·연석·볼라드는 램프 입구를 막고 있어 걷어냈다
  for (const sx of [-1]) {
    // Phase A: 동쪽 보도(·가로등·화분·볼라드)는 지하주차장 램프(x 18.3~22.7)와 겹쳐 공중에 떠 있었다 → 램프 바깥(동쪽)으로 옮긴다
    const wx = sx < 0 ? -20.8 : 26.6;
    const inner = sx < 0 ? -19.3 : 25.1;
    const bolX = sx < 0 ? -19.55 : 25.0;
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 14.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(wx, 0.03, 21.5);
    scene.add(walk);
    addBox(scene, 0.22, 0.16, 14.0, M.steel, inner, 0.08, 21.5, { receive: true });
    for (let i = 0; i < 4; i++) {
      const lz = 16.4 + i * 3.6;
      addBox(scene, 0.09, 4.6, 0.09, M.darkMetal, wx + sx * 0.6, 2.3, lz, { receive: false });
      addBox(scene, 0.9, 0.09, 0.09, M.darkMetal, wx + sx * 0.2, 4.55, lz, { receive: false });
      addBox(scene, 0.34, 0.1, 0.24, M.lightPanel, wx, 4.5, lz, { receive: false });
      const pl = makePlant(M, 1.25); pl.position.set(wx - sx * 0.7, 0, lz + 1.7); scene.add(pl);
      W.addCollider(wx - sx * 0.7 - 0.42, wx - sx * 0.7 + 0.42, lz + 1.7 - 0.42, lz + 1.7 + 0.42, { floor: 0, tag: 'planter' });
      for (const bz2 of [-0.5, 0.5]) {
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.72, 10), M.brassDim);
        bol.position.set(bolX, 0.36, lz + bz2);
        bol.castShadow = false; scene.add(bol);
        W.addCollider(bolX - 0.13, bolX + 0.13, lz + bz2 - 0.13, lz + bz2 + 0.13, { floor: 0, tag: 'bollard' });
      }
    }
  }
  // 정문 앞 보도 볼라드 (차가 보도로 올라오지 못하게) — 콜라이더 포함
  for (let i = -4; i <= 4; i++) {
    const bx = i * 3.1;
    if (Math.abs(bx) < 4.6) continue;
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.78, 10), M.brassDim);
    bol.position.set(bx, 0.39, P.z1 - 0.35);
    bol.castShadow = false; scene.add(bol);
    W.addCollider(bx - 0.14, bx + 0.14, P.z1 - 0.49, P.z1 - 0.21, { floor: 0, tag: 'bollard' });
  }
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(30, 1.0), new THREE.MeshStandardMaterial({ map: TEX.sidewalkTex(), roughness: 0.9 }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.set(0, 0.035, P.z1 - 0.9);
  scene.add(edge);

  // ── 지방 소도시: 낮은 집 · 언덕 · 나무
  const T = W.regionGroups.town;
  for (let i = 0; i < 12; i++) {
    const hx = -52 + i * 9.4, hz = 60 + (i % 3) * 9;
    const hh = 5 + (i % 3) * 1.6;
    addBox(T, 7, hh, 6, M.cream, hx, hh / 2, hz, { receive: false });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 2.6, 4), new THREE.MeshStandardMaterial({ color: 0x7a4a3a, roughness: 0.85 }));
    roof.position.set(hx, hh + 1.2, hz); roof.rotation.y = Math.PI / 4; T.add(roof);
    const tr = makePlant(M, 1.7); tr.position.set(hx + 4.2, 0, hz - 1.5); T.add(tr);
  }
  for (const [hx, hh, hz] of [[-40, 16, 86], [8, 22, 96], [44, 14, 82]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(hh, 20, 14), new THREE.MeshStandardMaterial({ color: 0x5a7a4a, roughness: 1 }));
    hill.position.set(hx, -hh * 0.45, hz); hill.scale.set(1.7, 1, 1);
    T.add(hill);
  }
  // ── 분수 광장: 넓은 대리석 광장 + 분수대 + 벤치
  //    분수대는 정문 바로 앞(z 20.4)을 가로막고 있었다 → 광장 안쪽(z 25.8)으로 옮기고
  //    지름도 줄여, 정문에서 10m 앞까지가 텅 빈 넓은 진입 광장이 되게 한다.
  const PZ = W.regionGroups.plaza;
  const FCX = 0, FCZ = 25.8, FS = 0.72;        // 분수 중심·축소율
  const apron = plane(30, 15, M.marble, { rx: -Math.PI / 2, receive: true });
  apron.position.set(0, 0.03, 22.0); PZ.add(apron);
  const fh = new THREE.Group();
  fh.position.set(FCX, 0, FCZ);
  fh.scale.setScalar(FS);
  PZ.add(fh);
  // ── 3단 석재 분수대 — 수반 턱 + 물웅덩이 + 중앙 수반
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x8fc6e0, roughness: 0.03, metalness: 0.15, transparent: true, opacity: 0.86, envMapIntensity: 1.6, emissive: 0x184a63, emissiveIntensity: 0.5 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.5, 0.62, 40, 1, true), M.marble);
  rim.position.set(0, 0.31, 0); rim.castShadow = true; fh.add(rim);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(3.33, 0.11, 8, 48), M.stoneTop);
  rimTop.rotation.x = Math.PI / 2; rimTop.position.set(0, 0.62, 0); fh.add(rimTop);
  const floorOfBasin = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.12, 40), M.marbleDark);
  floorOfBasin.position.set(0, 0.06, 0); fh.add(floorOfBasin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(3.26, 3.26, 0.06, 44), waterMat);
  water.position.set(0, 0.50, 0); fh.add(water);
  // 중앙 기둥 + 2단·3단 수반
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 1.0, 24), M.marble);
  pedestal.position.set(0, 1.0, 0); pedestal.castShadow = true; fh.add(pedestal);
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.15, 0.34, 32), M.stoneTop);
  bowl2.position.set(0, 1.62, 0); bowl2.castShadow = true; fh.add(bowl2);
  const water2 = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.05, 32), waterMat);
  water2.position.set(0, 1.79, 0); fh.add(water2);
  const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.30, 0.55, 20), M.marble);
  stem2.position.set(0, 2.03, 0); fh.add(stem2);
  const bowl3 = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.55, 0.22, 26), M.stoneTop);
  bowl3.position.set(0, 2.38, 0); bowl3.castShadow = true; fh.add(bowl3);
  const water3 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 26), waterMat);
  water3.position.set(0, 2.49, 0); fh.add(water3);
  const nozzleTop = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.10, 0.22, 12), M.brass);
  nozzleTop.position.set(0, 2.60, 0); fh.add(nozzleTop);
  // 수중 은은한 조명
  for (const [dx, dz] of [[1.9, 1.9], [-1.9, -1.9]]) {
    const l = new THREE.PointLight(0x9fe0ff, 5.5, 6.0, 2);
    l.position.set(dx, 0.62, dz);
    fh.add(l);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0xd8f4ff }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(dx, 0.54, dz); fh.add(disc);
  }
  // ── 물줄기 파티클 (중앙 제트 + 8방향 아치) — 분수 그룹 안 로컬 좌표
  const dropTex = TEX.glowTex ? TEX.glowTex() : null;
  const dropMat = new THREE.PointsMaterial({ map: dropTex, color: 0xdff2ff, size: 0.085, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const ARCS = 8, PER = 16, JET = 46;
  const total = ARCS * PER + JET;
  const fgeo = new THREE.BufferGeometry();
  const fpos = new Float32Array(total * 3);
  fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const fountain = new THREE.Points(fgeo, dropMat);
  fountain.frustumCulled = false;
  fh.add(fountain);
  const streams = [];
  for (let a = 0; a < ARCS; a++) {
    const ang = (a / ARCS) * Math.PI * 2;
    streams.push({ kind: 'arc', ang, phase: Math.random() });
  }
  const fx = { pts: fountain, geo: fgeo, streams, t: 0, dropTex };
  W.fountainFx = fx;
  W.fountainJet = bowl3;
  W.updateFountain = (dt) => {
    if (!fountain.visible) return;
    fx.t += dt;
    const p = fgeo.attributes.position.array;
    let i = 0;
    for (const st of streams) {
      for (let k = 0; k < PER; k++, i++) {
        const u = ((fx.t * 0.55 + st.phase + k / PER) % 1);
        const spread = 0.55 + u * 0.45;
        const r = 0.55 + u * 2.55;
        const y = 2.55 + Math.sin(u * Math.PI) * 1.15 - u * 1.95;
        p[i * 3] = Math.cos(st.ang) * r * spread;
        p[i * 3 + 1] = Math.max(0.55, y);
        p[i * 3 + 2] = Math.sin(st.ang) * r * spread;
      }
    }
    for (let k = 0; k < JET; k++, i++) {
      const u = ((fx.t * 1.15 + k / JET) % 1);
      const y = 2.62 + Math.sin(u * Math.PI) * 0.95 - u * 0.95;
      p[i * 3] = Math.cos(u * 9.0) * 0.06;
      p[i * 3 + 1] = Math.max(2.5, y);
      p[i * 3 + 2] = Math.sin(u * 9.0) * 0.06;
    }
    fgeo.attributes.position.needsUpdate = true;
  };
  // 광장 벤치 — 정문~분수 통로를 비우고, 광장 좌우 뒤편에만 놓는다
  W.plazaCols = [];
  for (const [bx, bz, ry] of [[-6.3, 20.6, Math.PI / 2], [6.3, 20.6, -Math.PI / 2]]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz); bench.rotation.y = ry; PZ.add(bench);
    addBox(bench, 1.6, 0.12, 0.5, M.walnutLight, 0, 0.45, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, -0.64, 0.22, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, 0.64, 0.22, 0, { receive: false });
    addBox(bench, 0.12, 0.45, 0.42, M.darkMetal, 0, 0.22, 0, { receive: false });
    W.plazaCols.push(W.addCollider(bx - 0.32, bx + 0.32, bz - 0.85, bz + 0.85, { floor: 0, tag: 'plaza-bench', active: false }));
  }
  // 분수 콜라이더 — 축소·이동한 새 위치 기준 (x ±2.52, z 23.3~28.3)
  W.fountainCol = W.addCollider(FCX - 3.5 * FS, FCX + 3.5 * FS, FCZ - 3.5 * FS, FCZ + 3.5 * FS, { floor: 0, tag: 'fountain', active: false });
  W.setRegion = (id) => {
    const r = id || 'city';
    for (const k of Object.keys(W.regionGroups)) W.regionGroups[k].visible = (k === r);
    if (W.fountainCol) { W.fountainCol.active = (r === 'plaza'); }
    if (W.plazaCols) for (const c of W.plazaCols) c.active = (r === 'plaza');
    W.currentRegion = r;
    if (W.navDirty !== undefined) W.navDirty = true;
  };
  // 가로등 · 가로수 (도로변)
  for (let i = -11; i <= 11; i++) {
    if (i === 0) continue;   // x=0 기둥은 광장 분수대 정면에 겹쳐 보여 제외
    const x = i * 12;
    // 기둥 → 앞으로 뻗는 암 → 암 끝에 매달린 등 머리 (셋이 실제로 붙어 있게)
    addBox(scene, 0.14, 6.0, 0.14, M.darkMetal, x, 3.0, P.roadZ - 1.6, { receive: false });
    addBox(scene, 0.1, 0.12, 1.3, M.darkMetal, x, 5.94, P.roadZ - 1.6 + 0.65, { receive: false });
    addBox(scene, 0.34, 0.16, 0.46, M.darkMetal, x, 5.9, P.roadZ - 0.3, { receive: false });
    addBox(scene, 0.3, 0.06, 0.4, M.lightPanel, x, 5.8, P.roadZ - 0.3, { receive: false });
    const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xffe0a0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    lampGlow.scale.set(1.8, 1.8, 1); lampGlow.position.set(x, 5.75, P.roadZ - 0.3); scene.add(lampGlow);
    if (i % 2 === 0) {
      const p = makePlant(M, 1.5); p.position.set(x + 6, 0, P.roadZ - 3.4); scene.add(p);
      W.addCollider(x + 6 - 0.4, x + 6 + 0.4, P.roadZ - 3.8, P.roadZ - 3.0, { floor: 0, tag: 'tree' });
    }
  }
  // 건물 외벽 몰딩 · 간접등 — 민무늬 베이지 벽이 밋밋하지 않게
  //   ※ 2단계 2트랙(매장 1.35배 확장) 이후에도 이 띠만 옛 좌표(x = ±13.16)에 남아 있었다.
  //      그 값은 확장 전 외벽(반폭 13.0) 자리라 매장 안으로 들어와 26m 검은 석재 바와
  //      주름 패널·황동 기둥이 1F 홀을 가로질렀다. 지금 외벽(L.floor.x2) 바깥면에만 깐다.
  const OUTW = L.floor.x2 + 0.17;
  const bandZ1 = L.floor.z1 + 1.8, bandZ2 = L.floor.z2 - 1.8;
  const segN = Math.max(1, Math.round((bandZ2 - bandZ1) / 4.4));
  const segStep = (bandZ2 - bandZ1) / segN;
  for (const sx of [-1, 1]) {
    const wx = sx * OUTW;
    // 2027-01-01 (MGD-ELEVATOR-CLIP-001): 서측(sx<0) 몰딩은 서벽 두께(−17.85~−17.55) 안에 박혀 있어
    //   지금까지 안 보였지만, 서벽 엘리베이터 개구부를 뚫으면 카 안에 떠 보인다(1F 대리석·황동·코브, 2F 검은 석재 띠).
    //   sx<0 에서는 z ∈ [ELEV_OPEN.z1, ELEV_OPEN.z2] 구간을 빼고 분할한다.
    const cut = (za, zb) => {
      if (!(sx < 0) || zb <= ELEV_OPEN.z1 || za >= ELEV_OPEN.z2) return [[za, zb]];
      return [[za, Math.min(zb, ELEV_OPEN.z1)], [Math.max(za, ELEV_OPEN.z2), zb]].filter(([a, b]) => b - a > 0.05);
    };
    const inCut = (zz) => sx < 0 && zz > ELEV_OPEN.z1 - 0.08 && zz < ELEV_OPEN.z2 + 0.08;
    for (let i = 0; i < segN; i++) {
      const z = bandZ1 + segStep * (i + 0.5);
      for (const [za, zb] of cut(z - (segStep - 0.4) / 2, z + (segStep - 0.4) / 2)) {
        addBox(scene, 0.08, 0.55, zb - za, M.marble, wx, 1.05, (za + zb) / 2, { receive: false });
      }
      for (const [za, zb] of cut(z - (segStep - 0.3) / 2, z + (segStep - 0.3) / 2)) {
        addBox(scene, 0.1, 0.06, zb - za, M.brassDim, wx, 1.36, (za + zb) / 2, { receive: false });
      }
      for (const [za, zb] of cut(z - (segStep - 0.5) / 2, z + (segStep - 0.5) / 2)) {
        addBox(scene, 0.08, 0.04, zb - za, M.cove, wx + sx * 0.03, 3.34, (za + zb) / 2, { cast: false, receive: false });
      }
      // 세로 황동 업라이트(z −4.36 / −0.25)는 개구부 밖 — 그래도 개구부 안이면 세우지 않는다
      if (!inCut(z - segStep / 2 + 0.25)) addBox(scene, 0.06, 2.0, 0.16, M.brassDim, wx + sx * 0.02, 2.3, z - segStep / 2 + 0.25, { receive: false });
      if (!inCut(z + segStep / 2 - 0.25)) addBox(scene, 0.06, 2.0, 0.16, M.brassDim, wx + sx * 0.02, 2.3, z + segStep / 2 - 0.25, { receive: false });
    }
    for (const [za, zb] of cut(bandZ1, bandZ2)) {
      addBox(scene, 0.12, 0.22, zb - za, M.stoneTop, wx, 4.9, (za + zb) / 2, { receive: false });
    }
  }
  // 구름
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowTex(), color: 0xf6e6d2, transparent: true, opacity: 0.28, depthWrite: false }));
    c.scale.set(22 + Math.random() * 26, 8 + Math.random() * 5, 1);
    c.position.set(-80 + Math.random() * 160, 24 + Math.random() * 18, 70 + Math.random() * 30);
    scene.add(c);
  }
  // 맞은편 상가 — 유리 쇼윈도 · 창문 불빛으로 밤에도 통짜 박스로 보이지 않게
  for (let i = 0; i < 4; i++) {
    const sx = -36 + i * 24;
    const facadeTex = TEX.dayFacadeTex(70 + i);
    const litTex2 = TEX.buildingTex(70 + i, 0.55);
    const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, emissive: 0xffffff, emissiveMap: litTex2, emissiveIntensity: 0.0, roughness: 0.85 });
    W.cityMats.push(facadeMat);
    const b = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 10), facadeMat);
    b.position.set(sx, 4.5, P.roadZ + 14);
    scene.add(b);
    // 1층 유리 쇼윈도 — 은은한 발광
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffe8c0, emissive: 0xffd9a0, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.2 });
    for (let k = 0; k < 3; k++) {
      addBox(scene, 3.4, 2.3, 0.12, winMat, sx - 5.4 + k * 5.4, 1.45, P.roadZ + 9.0, { receive: false });
    }
    addBox(scene, 16.2, 0.25, 0.6, M.brassDim, sx, 3.05, P.roadZ + 8.95, { receive: false });
    const t = signPlane(11, 2.2, ['CAFE', 'MARKET', 'BOOKS', 'CINEMA'][i], 'STREET', { tone: 'light', glow: 0.45 });
    t.position.set(sx, 6.4, P.roadZ + 8.95);
    t.rotation.y = Math.PI;
    scene.add(t);
    // 상가 옆 가로수 (허공 방지 + 원경 실루엣)
    for (const dx of [-9.2, 9.2]) {
      const tr = makePlant(M, 1.9); tr.position.set(sx + dx, 0, P.roadZ + 9.6); scene.add(tr);
    }
  }
}
