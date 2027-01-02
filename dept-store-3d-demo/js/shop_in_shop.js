// 1F 샵인샵 Step 1 (PR #60 · 2027-01-03 → PR #61 서쪽 창고 5칸 균일·해금형·창고 글씨 제거) — 동쪽 코어 화장실(남향)·ELV 타워 + 서쪽 서비스/창고 스트립 + 2F 화장실 기단.
//   · 좌표 단일 출처: layout.js 의 F1_REST_LAYOUT · F1_EAST_CORE · F1_SERVICE_STRIP · F1_WEST_DOORS · F1_REST_2F_PLINTH.
//   · 기존 store.js/floors.js 의 개체 생성 수 가드(lighting_tone T7)를 건드리지 않도록 새 구조물은 이 모듈에서만 짓는다.
//   · 콜라이더는 모두 floor 0(1F) 이며 기존 외벽 콜라이더 띠(서벽 x -18.05~-17.2 · 동벽 17.2~18.05 · 북벽 z -20.75~-19.9)와
//     겹치지 않게 안쪽 경계에서 잘라 등록한다.
import * as THREE from 'three';
import * as TEX from './textures.js';
import {
  L, F1_REST_LAYOUT as RS, F1_SERVICE_STRIP as SP, F1_WEST_DOORS, F1_REST_2F_PLINTH as PL,
  ELEV_CAB_1F, F1_WAREHOUSE_WALLS, f1WarehouseWallOpen, f1WarehouseUnlockedList,
} from './layout.js';
import { mergeStaticGroup } from './floors.js';

/* ---------- 헬퍼 (floors.js 와 같은 시그니처 — 메시 생성은 여기서만) ---------- */
const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function addBox(parent, w, h, d, mat, x, y, z, o = {}) {
  if (w <= 0 || h <= 0 || d <= 0) return null;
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
    side: THREE.DoubleSide,
  });
}
function signPlane(w, h, main, sub, o = {}) {
  const { glow = 0.5, px, mesh = {}, ...tex } = o;
  const res = TEX.signRes(w, h, px);
  const t = TEX.signTexAspect(main, sub, w / h, { px: res, ...tex });
  const m = plane(w, h, signMat(t, glow), { receive: false, ...mesh });
  m.userData.sign = { main, sub: sub || '', tone: tex.tone || 'light', w, h, aspect: +(w / h).toFixed(3) };
  return m;
}
const topHider = (W) => {
  const arr = (W.floorCeils && W.floorCeils['1F']) ? W.floorCeils['1F'] : null;
  return (m) => { if (m && arr) arr.push(m); return m; };
};
const rug = (g, w, h, color, x, z, y, o = {}) => {
  const m = plane(w, h, new THREE.MeshStandardMaterial({ color, roughness: 0.9, transparent: o.opacity !== undefined, opacity: o.opacity ?? 1, depthWrite: o.opacity === undefined, side: THREE.DoubleSide, ...(o.emissive ? { emissive: o.emissive, emissiveIntensity: o.ei ?? 0.4 } : {}) }), { rx: -Math.PI / 2, receive: false });
  m.position.set(x, y, z);
  g.add(m);
  return m;
};

/* ==========================================================================================
   1. 1F 화장실 — 동북 코너 실내 · 남향 출입 (x 13.60~17.55 · z -20.25~-13.05)
   ========================================================================================== */
export function buildRestroom1FSouth(scene, W, host) {
  const M = W.M;
  const R = RS;
  const EX1 = R.x1, EX2 = R.x2, EZ1 = R.z1, EZ2 = R.z2;
  const WT = R.wt;
  const FD = R.facadeD;
  const IX1 = EX1 + WT, IX2 = EX2 - WT;        // 13.72 .. 17.43
  const IZ1 = EZ1 + WT, IZ2 = EZ2 - FD;        // -20.13 .. -13.20
  const DX1 = R.dividerX - 0.06, DX2 = R.dividerX + 0.06;   // 15.19 .. 15.31
  const AZ1 = R.annexZ - 0.06, AZ2 = R.annexZ + 0.06;       // -18.16 .. -18.04
  const TOP = 2.95, ROOF_T = 3.88;
  const g = new THREE.Group(); g.name = 'restroom-1F'; host.add(g);
  const hideTop = topHider(W);
  const tile = new THREE.MeshStandardMaterial({ color: 0xd2d8da, roughness: 0.42, metalness: 0.04 });
  const tileDark = new THREE.MeshStandardMaterial({ color: 0x8f979a, roughness: 0.6, emissive: 0x202426, emissiveIntensity: 0.6 });
  const stone = M.facadeStone || M.wall;
  const ML = R.menRoom, WL = R.womenRoom, JL = R.janitorRect, NL = R.nursingRect;

  // 바닥 타일 (실내 전체)
  const fl = plane(IX2 - IX1, IZ2 - IZ1, tile, { rx: -Math.PI / 2 });
  fl.position.set((IX1 + IX2) / 2, 0.022, (IZ1 + IZ2) / 2);
  g.add(fl);

  // ── 구조 벽 (타일 마감)
  addBox(g, WT, TOP, EZ2 - EZ1, tileDark, EX1 + WT / 2, TOP / 2, (EZ1 + EZ2) / 2, { receive: false });   // 서쪽 마감벽
  addBox(g, WT, TOP, EZ2 - EZ1, tileDark, EX2 - WT / 2, TOP / 2, (EZ1 + EZ2) / 2, { receive: false });   // 동쪽 마감벽
  addBox(g, EX2 - EX1, TOP, WT, tileDark, (EX1 + EX2) / 2, TOP / 2, EZ1 + WT / 2, { receive: false });   // 북쪽 마감벽
  addBox(g, DX2 - DX1, TOP, IZ2 - AZ1 + 0.06, tileDark, R.dividerX, TOP / 2, (AZ1 + IZ2) / 2);          // 남/여 칸막이 (부속 앞벽까지)
  // 부속 띠 앞벽 — 미화실 앞은 통짜, 수유실 문 자리(x 16.20~17.12)만 뚫는다
  addBox(g, DX1 - IX1, TOP, AZ2 - AZ1, tileDark, (IX1 + DX1) / 2, TOP / 2, R.annexZ);                    // 미화실 앞 (13.72~15.19)
  const ND = R.nursingDoor;
  addBox(g, ND.x1 - DX2, TOP, AZ2 - AZ1, tileDark, (DX2 + ND.x1) / 2, TOP / 2, R.annexZ);                // 수유실 문 왼쪽 (15.31~16.20)
  addBox(g, IX2 - ND.x2, TOP, AZ2 - AZ1, tileDark, (ND.x2 + IX2) / 2, TOP / 2, R.annexZ);                // 수유실 문 오른쪽 (17.12~17.43)
  addBox(g, ND.x2 - ND.x1, TOP - ND.h, AZ2 - AZ1, tileDark, ND.cx, ND.h + (TOP - ND.h) / 2, R.annexZ);   // 수유실 문 위 인방

  // ── 서쪽 외벽 마감 — 홀에서 보이는 서면 남쪽 노출부(bo_ode 앞 z -14.86~-13.05)를 석재 + 딥그린 웨인스코트로 닫는다
  //   (그 북쪽 z -20.25~-14.86 은 bo_ode 부티크가 바짝 붙어 있어 보이지 않는다 — 부티크 면과 z-파이팅 없게 손대지 않는다)
  {
    const sx1 = -14.86, sz1 = EZ2 - sx1, szc = (sx1 + EZ2) / 2;
    addBox(g, 0.03, TOP, sz1, stone, EX1 + 0.014, TOP / 2, szc, { receive: false });
    addBox(g, 0.05, 0.95, sz1, M.deepGreen, EX1 - 0.006, 0.475, szc, { receive: false });
    addBox(g, 0.06, 0.04, sz1, M.brass, EX1 - 0.011, 0.98, szc, { receive: false });
    addBox(g, 0.07, 0.12, sz1, M.cream, EX1 - 0.016, TOP - 0.1, szc, { receive: false });
    const wsign = signPlane(1.35, 0.34, 'RESTROOM →', 'MEN · WOMEN · 1F', { tone: 'light', glow: 0.75, px: 512, mesh: { ry: -Math.PI / 2 } });
    wsign.position.set(EX1 - 0.03, 2.05, -13.72);
    g.add(wsign);
  }

  // ── 남쪽 정면 파사드 (석재) — 문 2곳만 뚫는다
  const MD = R.menDoor, WD_ = R.womenDoor;
  const FZ = EZ2 - FD / 2;
  const facadeSeg = (xa, xb, ya, yb) => addBox(g, xb - xa, yb - ya, FD, stone, (xa + xb) / 2, (ya + yb) / 2, FZ);
  facadeSeg(EX1, MD.x1, 0, TOP);
  facadeSeg(MD.x2, WD_.x1, 0, TOP);
  facadeSeg(WD_.x2, EX2, 0, TOP);
  facadeSeg(MD.x1, MD.x2, R.doorH, TOP);
  facadeSeg(WD_.x1, WD_.x2, R.doorH, TOP);
  // 파사드 상단 처마 몰딩 · 하단 베이스
  addBox(g, EX2 - EX1 + 0.08, 0.09, 0.20, M.brass, (EX1 + EX2) / 2, TOP - 0.02, EZ2 - 0.05, { receive: false });
  addBox(g, EX2 - EX1, 0.12, 0.05, M.deepGreen, (EX1 + EX2) / 2, 0.06, EZ2 + 0.02, { receive: false });

  // 출입문 2개 (남=블루 · 여=로즈) — 불투명 도어 패널 + 황동 문틀 + 명판
  const doorMatMen = new THREE.MeshStandardMaterial({ color: 0x8fb9d8, roughness: 0.42, metalness: 0.08 });
  const doorMatWomen = new THREE.MeshStandardMaterial({ color: 0xe0a3b8, roughness: 0.42, metalness: 0.08 });
  for (const [D, which, label] of [[MD, 'MEN', '♂ RESTROOM'], [WD_, 'WOMEN', '♀ RESTROOM']]) {
    addBox(g, D.x2 - D.x1 + 0.10, 0.06, 0.19, M.brass, D.cx, R.doorH + 0.03, EZ2 - 0.07, { receive: false });          // 상단 황동 문틀
    for (const s of [-1, 1]) addBox(g, 0.06, R.doorH, 0.19, M.brass, D.cx + s * (R.doorW / 2 + 0.03), R.doorH / 2, EZ2 - 0.07, { receive: false });
    addBox(g, D.x2 - D.x1 - 0.04, R.doorH - 0.05, 0.06, which === 'MEN' ? doorMatMen : doorMatWomen, D.cx, (R.doorH - 0.05) / 2 + 0.01, EZ2 - 0.10, { receive: false });
    addBox(g, 0.03, 0.36, 0.05, M.brassDim, D.cx + R.doorW / 2 - 0.16, 1.04, EZ2 - 0.055, { receive: false });
    const plqTex = TEX.signTexAspect(which, label, 0.86 / 0.32, { tone: 'light', px: TEX.signRes(0.86, 0.32), glow: 0.8 });
    const plq = plane(0.78, 0.29, signMat(plqTex, 0.8), { receive: false });
    plq.position.set(D.cx, 1.58, EZ2 - 0.04);
    g.add(plq);
    // 문 앞 바닥 색 띠(남=파랑 / 여=분홍) + 안내 매트
    rug(g, 1.0, 0.62, which === 'MEN' ? 0x4f8fd0 : 0xd06696, D.cx, EZ2 + 0.42, 0.032, { opacity: 0.85 });
  }
  // 복도 안내 간판 — 문 위 딥그린 판 + 골드 레터링
  addBox(g, 2.9, 0.56, 0.06, new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.7 }), 15.3, 2.50, EZ2 + 0.03, { receive: false });
  addBox(g, 2.96, 0.04, 0.08, M.brassDim, 15.3, 2.79, EZ2 + 0.04, { receive: false });
  addBox(g, 2.96, 0.04, 0.08, M.brassDim, 15.3, 2.21, EZ2 + 0.04, { receive: false });
  const bigTex = TEX.signTexAspect('RESTROOM · 1F', 'MEN · WOMEN · NURSING · JANITOR', 2.8 / 0.5, { tone: 'light', px: TEX.signRes(2.8, 0.5), glow: 0.9 });
  const big = plane(2.8, 0.5, signMat(bigTex, 0.9), { receive: false });
  big.position.set(15.3, 2.50, EZ2 + 0.065);
  g.add(big);

  // ── 천장(2.86) · 상부 채움 블록(지붕) — 탑뷰에서는 숨긴다
  const ceilBlk = plane(IX2 - IX1, IZ2 - IZ1, M.ceiling, { rx: Math.PI / 2, receive: false });
  ceilBlk.position.set((IX1 + IX2) / 2, 2.86, (IZ1 + IZ2) / 2);
  g.add(hideTop(ceilBlk));
  const roofBlk = addBox(g, EX2 - EX1, ROOF_T - 2.92, EZ2 - EZ1, stone, (EX1 + EX2) / 2, (ROOF_T + 2.92) / 2, (EZ1 + EZ2) / 2, { cast: false, receive: false });
  hideTop(roofBlk);

  // ── 방 안 구조: mkRoom(which, rx1, rx2) — 변기 3칸(북벽 rz1 쪽) + 세면대 3개(벽 쪽)
  const mkRoom = (which, rx1, rx2) => {
    const stalls = [], sinks = [];
    const rz1 = AZ2, rz2 = IZ2;                 // -18.04 .. -13.20
    const roomW = rx2 - rx1;
    const stallW = roomW / 3, stallDepth = 1.20, stallFrontZ = rz1 + stallDepth;
    const stallH = 2.0;
    for (let i = 0; i < 3; i++) {
      const sx1 = rx1 + stallW * i, sx2 = sx1 + stallW, scx = (sx1 + sx2) / 2;
      const st = new THREE.Group(); g.add(st);
      if (i < 2) addBox(st, 0.045, stallH, stallDepth, tile, sx2, stallH / 2 + 0.02, rz1 + stallDepth / 2, { receive: false });   // 칸막이(오른쪽 경계)
      addBox(st, Math.min(0.40, stallW - 0.14), 0.42, 0.2, M.ivory, scx, 0.62, rz1 + 0.11, { receive: false });                  // 탱크
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.135, 0.38, 14), M.ivory); bowl.position.set(scx, 0.19, rz1 + 0.54); st.add(bowl);
      const seat = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.028, 6, 14), M.ivory); seat.rotation.x = Math.PI / 2; seat.position.set(scx, 0.40, rz1 + 0.54); st.add(seat);
      addBox(st, stallW - 0.07, 1.95, 0.04, tileDark, scx, 1.0, stallFrontZ, { receive: false });                                  // 칸 문(닫힘)
      const bd = addBox(st, 0.24, 0.08, 0.30, new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.25, metalness: 0.3 }), scx, 0.36, rz1 + 0.80, { receive: false });
      bd.visible = false;
      st.visible = false;
      // 칸 콜라이더는 칸막이 안쪽으로 0.06 물린다 — 옆 통행 칸(x 16.25 열 · 여자 방)이 막히지 않도록
      const col = W.addCollider(sx1 + 0.02, Math.min(sx2 - 0.06, 17.20), rz1, stallFrontZ, { floor: 0, tag: 'stall', active: false });
      stalls.push({ group: st, bidet: bd, pos: { x: scx, z: rz1 + 0.6 }, collider: col });
    }
    // 세면대 3개 — 남자: 서쪽 벽 · 여자: 동쪽 벽
    const sinkZ0 = stallFrontZ + 0.64;
    for (let i = 0; i < 3; i++) {
      const scz = sinkZ0 - i * 0.92;
      const sg = new THREE.Group(); g.add(sg);
      if (which === 'men') {
        addBox(sg, 0.52, 0.10, 0.68, M.marble, 13.98, 0.84, scz, { receive: false });
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.11, 16), M.ivory); basin.position.set(13.98, 0.78, scz); sg.add(basin);
        addBox(sg, 0.05, 0.24, 0.05, M.steel, 13.82, 1.00, scz, { receive: false });
        addBox(sg, 0.16, 0.80, 0.52, M.marble, 13.80, 0.42, scz, { receive: false });   // 하부 캐비닛
        const mir = plane(0.62, 0.8, M.mirror, { ry: Math.PI / 2, receive: false }); mir.position.set(13.731, 1.65, scz); g.add(mir);
        sg.visible = false;
        const scol = W.addCollider(13.72, 14.26, scz - 0.35, scz + 0.35, { floor: 0, tag: 'sink', active: false });
        sinks.push({ group: sg, mirror: mir, pos: { x: 13.98, z: scz }, collider: scol });
      } else {
        addBox(sg, 0.52, 0.10, 0.68, M.marble, 17.17, 0.84, scz, { receive: false });
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.11, 16), M.ivory); basin.position.set(17.17, 0.78, scz); sg.add(basin);
        addBox(sg, 0.05, 0.24, 0.05, M.steel, 17.33, 1.00, scz, { receive: false });
        addBox(sg, 0.16, 0.80, 0.52, M.marble, 17.35, 0.42, scz, { receive: false });
        const mir = plane(0.62, 0.8, M.mirror, { ry: -Math.PI / 2, receive: false }); mir.position.set(17.419, 1.65, scz); g.add(mir);
        sg.visible = false;
        const scol = W.addCollider(16.90, 17.20, scz - 0.35, scz + 0.35, { floor: 0, tag: 'sink', active: false });
        sinks.push({ group: sg, mirror: mir, pos: { x: 17.17, z: scz }, collider: scol });
      }
    }
    // 방 바닥 색 안내 타일(탑뷰에서 남/여 구분)
    rug(g, roomW - 0.1, rz2 - rz1 - 0.1, which === 'men' ? 0x5fa8e0 : 0xe07aa6, (rx1 + rx2) / 2, (rz1 + rz2) / 2, 0.031, { opacity: 0.16 });

    // 핸드드라이기 (벽걸이) — 남: 서벽 · 여: 칸막이(서쪽 벽)
    const dryer = new THREE.Group(); g.add(dryer);
    const dx = which === 'men' ? 13.80 : 15.385, dz = -16.68;
    addBox(dryer, 0.16, 0.36, 0.18, M.steel, dx, 1.15, dz, { receive: false });
    addBox(dryer, 0.18, 0.06, 0.22, M.darkMetal, dx + 0.04, 1.0, dz, { receive: false });
    dryer.visible = false;

    // 파우더룸 (여자 화장실 — 칸막이 벽 화장대 + 거울)
    const powder = new THREE.Group(); g.add(powder);
    if (which === 'women') {
      const px = 15.56, pz = -15.0;
      addBox(powder, 0.50, 0.10, 1.4, M.marble, px, 0.86, pz, { receive: false });
      addBox(powder, 0.46, 0.80, 1.36, M.marble, px, 0.43, pz, { receive: false });
      for (let i = 0; i < 3; i++) {
        const mir = plane(0.42, 0.75, M.mirror, { ry: Math.PI / 2, receive: false });
        mir.position.set(15.32, 1.6, pz - 0.44 + i * 0.44);
        powder.add(mir);
      }
      const stl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12), M.cloth);
      stl.position.set(16.0, 0.21, pz - 0.42); powder.add(stl);
    }
    powder.visible = false;
    return { rz1, rz2, stalls, sinks, dryer, powder, bidetOn: false, dryerOn: false, powderOn: false };
  };
  const men = mkRoom('men', ML.x1, ML.x2);
  const women = mkRoom('women', WL.x1, WL.x2);

  // ── 미화실 (청소도구함) — 부속 띠 서쪽(13.72~15.19). 문 없는 닫힌 벽장(개방 시 소품·간판 표시 + 콜라이더 활성)
  const jan = new THREE.Group(); g.add(jan);
  const jsign = signPlane(0.95, 0.28, 'JANITOR', 'CLEANING SUPPLIES', { tone: 'light', px: 512, glow: 0.6 });
  jsign.position.set(14.45, 1.85, R.annexZ + 0.065);
  jan.add(jsign);
  for (let i = 0; i < 3; i++) addBox(jan, 0.26, 0.46, 0.3, M.steel, 14.02 + i * 0.30, 0.23, -18.46, { receive: false });
  addBox(jan, 0.42, 1.5, 0.36, new THREE.MeshStandardMaterial({ color: 0x4a7a8a, roughness: 0.6 }), 14.90, 0.75, -18.55, { receive: false });
  addBox(jan, 0.9, 0.05, 0.3, M.walnutLight, 14.45, 1.45, -19.4, { receive: false });
  jan.visible = false;
  const janitorCol = W.addCollider(JL.x1, JL.x2, -19.90, JL.z2, { floor: 0, tag: 'janitor', active: false });

  // ── 수유실 (NURSING ROOM) — 부속 띠 동쪽(15.31~17.43). 문은 남쪽 앞벽(개방 전 닫힘 콜라이더)
  const nurse = new THREE.Group(); g.add(nurse);
  // 문짝 · 문틀(황동) · 손잡이 · 간판 — 항상 보이는 고정부
  addBox(nurse, ND.x2 - ND.x1 - 0.06, ND.h - 0.05, 0.06, M.deepGreen, ND.cx, ND.h / 2 + 0.01, R.annexZ, { receive: true });
  addBox(nurse, 0.50, 0.56, 0.065, M.marblePlain, ND.cx, 1.34, R.annexZ, { receive: false });
  addBox(nurse, 0.05, 0.34, 0.05, M.brass, ND.x2 - 0.14, 1.02, R.annexZ + 0.05, { receive: false });
  for (const sx of [ND.x1 + 0.03, ND.x2 - 0.03]) addBox(nurse, 0.06, ND.h + 0.04, 0.10, M.brass, sx, (ND.h + 0.04) / 2, R.annexZ, { receive: false, cast: false });
  addBox(nurse, ND.x2 - ND.x1 + 0.06, 0.08, 0.10, M.brass, ND.cx, ND.h + 0.04, R.annexZ, { receive: false, cast: false });
  addBox(nurse, 0.95, 0.28, 0.06, M.deepGreen, ND.cx, 2.32, R.annexZ + 0.03, { receive: false, cast: false });
  const nsign = signPlane(0.88, 0.24, 'NURSING ROOM · 1F', 'BABY CARE · PRIVATE', { tone: 'light', px: TEX.signRes(0.88, 0.24), glow: 0.9 });
  nsign.position.set(ND.cx, 2.32, R.annexZ + 0.065);
  nurse.add(nsign);
  // 내부 소품 (개방 시 표시)
  const nurseInner = new THREE.Group(); nurse.add(nurseInner);
  addBox(nurseInner, 0.95, 0.30, 0.60, M.walnut, 15.84, 0.27, -19.78, { receive: true, cast: false });
  addBox(nurseInner, 0.90, 0.12, 0.55, M.cloth, 15.84, 0.48, -19.78, { receive: false, cast: false });
  addBox(nurseInner, 0.95, 0.50, 0.12, M.cloth, 15.84, 0.78, -20.03, { receive: false, cast: false });
  // 기저귀 교환대 — 북동 코너(문 앞 통행 칸 x 16.75 열을 막지 않게 방 안쪽으로)
  addBox(nurseInner, 0.50, 0.78, 0.56, M.ivory, 17.10, 0.39, -19.62, { receive: true, cast: false });
  addBox(nurseInner, 0.53, 0.06, 0.60, M.brassDim, 17.10, 0.81, -19.62, { receive: false, cast: false });
  addBox(nurseInner, 0.46, 0.07, 0.52, new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.9 }), 17.10, 0.86, -19.62, { receive: false, cast: false });
  addBox(nurseInner, 0.34, 0.04, 0.34, M.walnutLight, 15.58, 0.5, -18.55, { receive: false, cast: false });
  addBox(nurseInner, 0.05, 0.48, 0.05, M.brassDim, 15.58, 0.24, -18.55, { receive: false, cast: false });
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.14, 12), new THREE.MeshStandardMaterial({ color: 0xfff0d2, emissive: 0xffd9a0, emissiveIntensity: 0.8, roughness: 0.7 }));
  lampShade.position.set(15.58, 0.66, -18.55); nurseInner.add(lampShade);
  addBox(nurseInner, 0.9, 0.04, 0.2, M.walnutLight, 15.84, 1.5, -20.02, { receive: false, cast: false });
  rug(nurseInner, 1.1, 0.8, 0xe8d8c8, 16.37, -19.1, 0.03);
  nurseInner.visible = false;

  // ── 콜라이더 (floor 0) — 전부 기존 외벽 콜라이더 안쪽 경계에 맞춰 등록(겹침 0)
  W.addCollider(EX1, IX1, -19.90, EZ2, { floor: 0, tag: 'restroom-wall' });                    // 서쪽 마감벽 (z -20.25~-19.9 구간은 기존 북벽 콜라이더가 막는다)
  W.addCollider(EX1, MD.x1, IZ2, EZ2, { floor: 0, tag: 'restroom-wall' });                     // 정면 서쪽 조각
  W.addCollider(MD.x2, WD_.x1, IZ2, EZ2, { floor: 0, tag: 'restroom-wall' });                  // 정면 중앙 조각
  W.addCollider(WD_.x2, EX2, IZ2, EZ2, { floor: 0, tag: 'restroom-wall' });                    // 정면 동쪽 조각
  W.addCollider(DX1, DX2, -19.90, IZ2, { floor: 0, tag: 'restroom-wall' });                    // 남/여 칸막이
  W.addCollider(IX1, DX1, AZ1, AZ2, { floor: 0, tag: 'restroom-wall' });                       // 미화실 앞벽
  W.addCollider(DX2, ND.x1, AZ1, AZ2, { floor: 0, tag: 'restroom-wall' });                     // 수유실 앞벽(왼쪽)
  W.addCollider(ND.x2, 17.20, AZ1, AZ2, { floor: 0, tag: 'restroom-wall' });                   // 수유실 앞벽(오른쪽)
  const nursingCol = W.addCollider(ND.x1, ND.x2, AZ1, AZ2, { floor: 0, tag: 'nursing-door' }); // 수유실 문(개방 전 잠금)
  const nurseFurnCols = [W.addCollider(16.85, 17.20, -19.88, -19.34, { floor: 0, tag: 'nursing-furn', active: false })];

  // 조명 (2개 — 옛 1F 매립 화장실 4개를 대신한다)
  const lightHost = W.floorLights && W.floorLights['1F'] ? W.floorLights['1F'] : null;
  const addLight = (x, y, z, color, intensity, dist) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z); g.add(l);
    if (lightHost) lightHost.push(l);
    return l;
  };
  addLight(14.45, 2.55, -15.8, 0xe8f6ff, 15, 8);
  addLight(16.4, 2.55, -16.2, 0xfff2e0, 15, 8);

  const unit = {
    id: '1F', floor: 0, group: g, x1: EX1, x2: EX2, z1: EZ1, z2: EZ2, az2: EZ2, south: true,
    men, women, janitor: jan, nursing: nurse, nursingInner: nurseInner,
    janitorCol, nursingCol, nurseFurnCols,
    janRect: { x1: JL.x1, x2: JL.x2, z1: JL.z1, z2: JL.z2 },
    nurseRect: { x1: NL.x1, x2: NL.x2, z1: NL.z1, z2: NL.z2 },
  };
  // 정적 메시 병합 (동적 그룹은 유지)
  const dyn = new Set([jan, nurseInner, ceilBlk, roofBlk, nurse]);
  for (const room of [men, women]) {
    for (const s of room.stalls) { dyn.add(s.group); if (s.bidet) dyn.add(s.bidet); }
    for (const s of room.sinks) { dyn.add(s.group); if (s.mirror) dyn.add(s.mirror); }
    dyn.add(room.dryer); dyn.add(room.powder);
  }
  const stats = mergeStaticGroup(g, { skip: new Set(W.interactables || []), skipSubtree: dyn });
  if (!W.restroomMerge) W.restroomMerge = {};
  W.restroomMerge['1F'] = stats;
  return unit;
}

/* ==========================================================================================
   2. ELV 타워(동쪽 코어) 1F 마감 — 카 구조 자체는 floors.js buildElevatorCore(문 서쪽)가 짓는다.
      여기서는 카 뒤·양옆을 석재 블록으로 채워 벽 독립 타워로 마감하고 콜라이더를 보강한다.
   ========================================================================================== */
export function buildElvTower1F(scene, W, host) {
  const M = W.M;
  const g = new THREE.Group(); g.name = 'f1-elv-core'; host.add(g);
  const H = 3.55;
  // 2027-01-03 PR #62 — 카 좌표(ELEV_CAB_1F)에서 파생한다.
  //   동벽(x=17.55)에 빈틈없이 붙였다: BLK_X2 = cab.x2 + 0.21 = 17.55(샤프트 뒤벽 외피와 같은 면) → 동벽 틈 0.
  const CAB = ELEV_CAB_1F;
  const BLK_X1 = CAB.x1 + 0.02, BLK_X2 = CAB.x2 + 0.21;
  const N1 = CAB.z1 - 0.96, N2 = CAB.z1 - 0.21;   // 북쪽 블록 z (문 파사드 상단 판 북끝 ~ 카 북벽)
  const S1 = CAB.z2 + 0.21, S2 = CAB.z2 + 1.48;   // 남쪽 블록 z (카 남벽 ~ 층 선택 패널 남끝)
  const stone = M.facadeStone || M.wall;
  const blk = (z1, z2) => {
    const zc = (z1 + z2) / 2, len = z2 - z1, cx = (BLK_X1 + BLK_X2) / 2, w = BLK_X2 - BLK_X1;
    addBox(g, w, H, len, stone, cx, H / 2, zc, { receive: false });
    // 딥그린 웨인스코트 + 황동 리빌 (노출되는 북·남 두 면 — 동면은 동벽에 flush 라 트림 없음)
    addBox(g, w + 0.04, 0.9, 0.05, M.deepGreen, cx, 0.45, z1 - 0.025, { receive: false });
    addBox(g, w + 0.04, 0.9, 0.05, M.deepGreen, cx, 0.45, z2 + 0.025, { receive: false });
    addBox(g, w + 0.06, 0.04, 0.07, M.brass, cx, 0.98, z1 - 0.035, { receive: false });
    addBox(g, w + 0.06, 0.04, 0.07, M.brass, cx, 0.98, z2 + 0.035, { receive: false });
  };
  blk(N1, N2); blk(S1, S2);
  // 타워 상단 캡(발광 코브 띠)
  const coveX1 = BLK_X1 - 0.16;
  addBox(g, BLK_X2 - coveX1, 0.05, N2 - N1, M.coveCool, (coveX1 + BLK_X2) / 2, H - 0.16, (N1 + N2) / 2, { cast: false, receive: false });
  addBox(g, BLK_X2 - coveX1, 0.05, S2 - S1, M.coveCool, (coveX1 + BLK_X2) / 2, H - 0.16, (S1 + S2) / 2, { cast: false, receive: false });
  // 사인 — 남쪽(에스컬레이터 쪽)과 북쪽(화장실 앞) 양면(동면은 동벽에 붙어 보이지 않아 넣지 않는다)
  const sg1 = signPlane(0.95, 0.28, 'ELEVATOR · B2–5F', null, { tone: 'light', glow: 0.7, px: 512 });
  sg1.position.set((BLK_X1 + BLK_X2) / 2, 2.45, S2 + 0.06);
  g.add(sg1);
  const sg2 = signPlane(0.95, 0.28, 'ELEVATOR ↑ B2–5F', null, { tone: 'light', glow: 0.7, px: 512, mesh: { ry: Math.PI } });
  sg2.position.set((BLK_X1 + BLK_X2) / 2, 2.45, N1 - 0.06);
  g.add(sg2);
  // 콜라이더 (floor 0) — 카 콜라이더(포켓·북/남 벽·뒤벽)와 겹침 0, 동쪽은 동벽 콜라이더와 맞닿음
  W.addCollider(BLK_X1, BLK_X2, N1, N2, { floor: 0, tag: 'elv-core' });
  W.addCollider(BLK_X1, BLK_X2, S1, S2, { floor: 0, tag: 'elv-core' });
  const stats = mergeStaticGroup(g, { skip: new Set(W.interactables || []) });
  W.elvTower1F = { x1: BLK_X1, x2: BLK_X2, z1: N1, z2: S2, eastWallGap: +(L.floor.x2 - BLK_X2).toFixed(4) };
  return stats;
}

/* ==========================================================================================
   3. 서쪽 서비스/창고 스트립 — 창고 1~5(5칸 균일·해금형) · 직원실(휴게실) · 관리실 (x -21.5~-17.85 · z -20.25~18.0)
   ========================================================================================== */
export function buildServiceStrip1F(scene, W, host) {
  const M = W.M, S = SP, I = S.inner;
  const g = new THREE.Group(); g.name = 'f1-service-strip'; host.add(g);
  const H = S.height, CY = S.ceilY, T = S.wall;
  const hideTop = topHider(W);
  const wallIn = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.9 });
  const stone = M.facadeStone || M.wall;
  const cx = (I.x1 + I.x2) / 2;                         // -19.575
  // 2027-01-03 PR #61 — 창고 1~5 벽·문·외부 간판의 글씨(사인/텍스트) 전부 제거(지윤 님 "창고에 글씨 없애달라고").
  //   창고 5칸은 민무늬 벽·문으로만 남기고 사인은 직원실·관리실에만 둔다. 해금 상태는 W.applyWarehouseUnlock(state) 로만 기록한다(그릴 사인 0).
  const warehouseSigns = [];   // 하위 호환용 빈 배열 — 창고 사인 0개

  // ── 구역별 바닥(톤 차이) + 중앙 색 띠 + 천장 패널
  for (const r of S.rooms) {
    const zc = (r.z1 + r.z2) / 2, len = r.z2 - r.z1;
    rug(g, I.x2 - I.x1, len, r.tone, cx, zc, 0.018);
    addBox(g, 0.18, 0.012, len - 0.5, new THREE.MeshStandardMaterial({ color: r.stripe, roughness: 0.5 }), cx, 0.028, zc, { cast: false, receive: false });
    // 천장 발광 패널 — 3.2m 간격
    const n = Math.max(1, Math.round(len / 3.2));
    for (let i = 0; i < n; i++) {
      const pz = r.z1 + len * ((i + 0.5) / n);
      addBox(g, 2.5, 0.05, 0.26, M.lightPanel, cx, CY - 0.05, pz, { cast: false, receive: false });
    }
  }

  // ── 바깥 벽(서·북·남) + 외관 트림
  addBox(g, T, H, S.z2 - S.z1, stone, S.x1 + T / 2, H / 2, (S.z1 + S.z2) / 2, { receive: false });         // 서벽
  addBox(g, S.x2 - S.x1, H, T, stone, (S.x1 + S.x2) / 2, H / 2, S.z1 + T / 2, { receive: false });         // 북벽
  addBox(g, S.x2 - S.x1, H, T, stone, (S.x1 + S.x2) / 2, H / 2, S.z2 - T / 2, { receive: false });         // 남벽
  // 서벽 외관: 딥그린 웨인스코트 + 황동 리빌 + 상단 몰딩
  addBox(g, 0.06, 0.95, S.z2 - S.z1, M.deepGreen, S.x1 - 0.03, 0.475, (S.z1 + S.z2) / 2, { receive: false });
  addBox(g, 0.08, 0.04, S.z2 - S.z1 + 0.02, M.brass, S.x1 - 0.04, 0.98, (S.z1 + S.z2) / 2, { receive: false });
  addBox(g, 0.1, 0.14, S.z2 - S.z1 + 0.02, M.cream, S.x1 - 0.05, H - 0.2, (S.z1 + S.z2) / 2, { receive: false });
  addBox(g, 0.1, 0.03, S.z2 - S.z1 + 0.02, M.brassDim, S.x1 - 0.055, H - 0.31, (S.z1 + S.z2) / 2, { receive: false });
  // 남벽 외관: 같은 트림
  addBox(g, S.x2 - S.x1 + 0.02, 0.95, 0.06, M.deepGreen, (S.x1 + S.x2) / 2, 0.475, S.z2 + 0.03, { receive: false });
  addBox(g, S.x2 - S.x1 + 0.04, 0.04, 0.08, M.brass, (S.x1 + S.x2) / 2, 0.98, S.z2 + 0.04, { receive: false });
  addBox(g, S.x2 - S.x1 + 0.04, 0.14, 0.1, M.cream, (S.x1 + S.x2) / 2, H - 0.2, S.z2 + 0.05, { receive: false });
  // 외부 간판(서쪽 주차장 면)
  const outSign = signPlane(3.0, 0.62, 'SERVICE & STAFF', '직원실 · 관리실', { tone: 'light', glow: 0.6, px: 1024, mesh: { ry: -Math.PI / 2 } });
  outSign.position.set(S.x1 - 0.065, 2.5, 12.6);
  g.add(outSign);

  // ── 지붕 slab(y CY~H) · 천장(CY) — 탑뷰에서는 숨긴다
  const roof = addBox(g, S.x2 - S.x1, H - CY, S.z2 - S.z1, stone, (S.x1 + S.x2) / 2, (CY + H) / 2, (S.z1 + S.z2) / 2, { receive: false });
  hideTop(roof);
  const ceilP = plane(I.x2 - I.x1, S.z2 - S.z1 - 2 * T, new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.95, side: THREE.DoubleSide }), { rx: Math.PI / 2, receive: false });
  ceilP.position.set(cx, CY, (S.z1 + S.z2) / 2);
  g.add(hideTop(ceilP));

  // ── 구획 경계 — 창고 1~5 사이 4장은 해금형 경계 벽(문·금색 문틀 없음) / 직원실↔창고1 · 직원실↔관리실 2곳은 깔끔한 출입구
  //   2027-01-03 PR #62 지윤 님 "창고들 문 다 없애고 이제 해금할때마다 바로 나오는구조로하자"
  const D = S.doorX, dh = S.doorH, dt = S.divT;
  const toggleWalls = [];       // 해금 상태로 여닫는 경계 벽(동적 그룹 — 정적 메시 병합에서 제외)
  for (const wall of F1_WAREHOUSE_WALLS) {
    const zd = wall.z;
    const wg = new THREE.Group(); wg.name = wall.id; g.add(wg);
    addBox(wg, I.x2 - I.x1, H, dt, wallIn, cx, H / 2, zd);
    const col = W.addCollider(I.x1, -18.05, zd - dt / 2, zd + dt / 2, { floor: 0, tag: 'service-divider' });
    toggleWalls.push({ id: wall.id, z: zd, between: wall.between, group: wg, collider: col, open: false });
  }
  const cleanDividers = S.dividers.filter((zd) => !F1_WAREHOUSE_WALLS.some((w) => Math.abs(w.z - zd) < 1e-6));
  for (const zd of cleanDividers) {
    // 깔끔한 출입구: 문 자리 좌우 + 문 위 인방만, 금색 문틀 없음
    addBox(g, D.x1 - I.x1, H, dt, wallIn, (I.x1 + D.x1) / 2, H / 2, zd);
    addBox(g, I.x2 - D.x2, H, dt, wallIn, (D.x2 + I.x2) / 2, H / 2, zd);
    addBox(g, D.x2 - D.x1, H - dh, dt, wallIn, (D.x1 + D.x2) / 2, dh + (H - dh) / 2, zd);
    // 콜라이더: 좌·우 조각 (출입구 자리는 비움) — 건물 서벽 콜라이더(x -18.05~-17.2)와 겹치지 않게 -18.05 까지
    W.addCollider(I.x1, D.x1, zd - dt / 2, zd + dt / 2, { floor: 0, tag: 'service-divider' });
    W.addCollider(D.x2, -18.05, zd - dt / 2, zd + dt / 2, { floor: 0, tag: 'service-divider' });
  }
  // 바깥 벽 콜라이더 (서 · 북 · 남) — 기존 건물 콜라이더와 겹침 0
  W.addCollider(S.x1, I.x1, I.z1, I.z2, { floor: 0, tag: 'service-wall' });
  W.addCollider(I.x1, -18.05, S.z1, I.z1, { floor: 0, tag: 'service-wall' });
  W.addCollider(I.x1, -18.05, I.z2, S.z2, { floor: 0, tag: 'service-wall' });

  // ── 구역별 벽면 사인(서벽 안쪽 면 · 동쪽을 향함) + 입구 간판(홀 쪽 서벽 면) — 창고 1~5 는 민무늬(사인 0)
  const roomByZ = (z) => S.rooms.find((r) => z >= r.z1 && z <= r.z2) || S.rooms[0];
  for (const r of S.rooms) {
    const zc = (r.z1 + r.z2) / 2, len = r.z2 - r.z1;
    const isWarehouse = r.kind === 'warehouse';
    // 큰 벽면 사인 — 직원실·관리실만, 창고는 글씨 없이 민무늬 벽
    //   관리실 사인은 우측(남쪽) "보드" 끝까지 벽 안에 넉넉히 들어오도록 1.90×0.56 으로 줄여 방 가운데 둔다(좌우 여백 1.16m).
    if (!isWarehouse) {
      const isOffice = r.id === 'office';
      const sgn = signPlane(isOffice ? 1.90 : 2.4, isOffice ? 0.56 : 0.66, r.label, r.sub, { tone: 'light', glow: 0.8, px: 1024, mesh: { ry: Math.PI / 2 } });
      sgn.position.set(I.x1 + 0.02, 2.28, zc);
      g.add(sgn);
    }
    // 구역 색 띠(벽 상단) — 창고 포함 7칸 모두 유지
    addBox(g, 0.03, 0.10, len - 0.4, new THREE.MeshStandardMaterial({ color: r.stripe, roughness: 0.5, emissive: r.stripe, emissiveIntensity: 0.25 }), I.x1 + 0.016, 2.78, zc, { cast: false, receive: false });
    // 구역 표지판(바닥 모서리) — 작은 번호판(직원실·관리실만, 창고는 없음)
    if (!isWarehouse) {
      const num = signPlane(0.55, 0.5, r.label, '1F SERVICE', { tone: 'dark', glow: 0.45, px: 512, mesh: { ry: Math.PI / 2 } });
      num.position.set(I.x1 + 0.02, 1.62, r.z1 + 0.42);
      g.add(num);
    }
  }
  // 건물 서벽을 뚫는 문 5곳 — 홀 쪽 간판·문틀(문 자체는 열린 출입구)
  for (const d of F1_WEST_DOORS) {
    const room = roomByZ((d.z1 + d.z2) / 2);
    const dz = (d.z1 + d.z2) / 2, w = d.z2 - d.z1;
    // 홀 쪽(x -17.55 면) 황동 문틀 + 간판
    for (const sz of [d.z1 + 0.04, d.z2 - 0.04]) addBox(g, 0.10, d.h + 0.06, 0.08, M.brass, -17.55 + 0.03, (d.h + 0.06) / 2, sz, { receive: false, cast: false });
    addBox(g, 0.10, 0.08, w + 0.08, M.brass, -17.55 + 0.03, d.h + 0.04, dz, { receive: false, cast: false });
    // 홀 쪽 문 위 간판 — 창고 1~4 문은 민무늬(글씨 0), 관리실 문만 유지
    //   관리실 문 간판은 문틀 상단(2.48m) 위에 작게(1.06×0.26 · 중심 2.70m) — 윗부분이 잘리지 않게 문틀과 여백을 두고 내렸다.
    if (room.kind !== 'warehouse') {
      const isOffice = room.id === 'office';
      const hsW = isOffice ? 1.06 : Math.min(1.3, w + 0.1);
      const hsH = isOffice ? 0.26 : 0.32;
      const hs = signPlane(hsW, hsH, room.label, room.sub, { tone: 'light', glow: 0.75, px: 1024, mesh: { ry: Math.PI / 2 } });
      hs.position.set(-17.535, d.h + (isOffice ? 0.30 : 0.34), dz);
      g.add(hs);
    }
    // 반대편(스트립 안쪽 x -17.85 면)에도 문틀
    for (const sz of [d.z1 + 0.04, d.z2 - 0.04]) addBox(g, 0.10, d.h + 0.06, 0.08, M.brass, -17.85 - 0.03, (d.h + 0.06) / 2, sz, { receive: false, cast: false });
    addBox(g, 0.10, 0.08, w + 0.08, M.brass, -17.85 - 0.03, d.h + 0.04, dz, { receive: false, cast: false });
  }

  /* 창고 5칸 해금 — 경계 벽 개폐 연결(2027-01-03 PR #62 지윤 님 "해금할때마다 바로 나오는구조로하자").
     state = 해금된 창고 id 배열(['warehouse-1', ...]) · Set · { unlocked:[...] } · null/undefined(전부 잠김 기본).
     잠긴 칸 경계 벽 ON(보임·콜라이더 활성) / 양옆 두 칸이 모두 해금된 경계 벽 OFF(숨김·콜라이더 비활성). */
  W.warehouseWalls = toggleWalls;
  W.applyWarehouseUnlock = (state) => {
    const next = state == null ? null : state;
    W.warehouseUnlocked = next;
    const opened = f1WarehouseUnlockedList(next);
    for (const w of toggleWalls) {
      const open = f1WarehouseWallOpen(w.id, next);
      w.group.visible = !open;
      w.collider.active = !open;
      w.open = open;
    }
    if (typeof W.requestNavRebuild === 'function') W.requestNavRebuild();
    return opened;
  };
  W.warehouseSigns = warehouseSigns;   // 항상 빈 배열 — 창고 사인 0
  W.applyWarehouseUnlock(null);        // 기본 = 전 칸 잠김(경계 벽 ON)

  // ── 조명 3개 — 띠처럼 긴 스트립을 11m 간격으로 나눠 담당(옛 1F 화장실 조명 4개 제거와 상계)
  const lightHost = W.floorLights && W.floorLights['1F'] ? W.floorLights['1F'] : null;
  for (const [lx, lz, inten] of [[-19.6, -13.5, 22], [-19.6, 1.5, 26], [-19.6, 13.5, 22]]) {
    const l = new THREE.PointLight(0xfff0dc, inten, 13, 2);
    l.position.set(lx, CY - 0.35, lz);
    g.add(l);
    if (lightHost) lightHost.push(l);
  }

  // 정적 메시 병합 (조명 제외 · 간판 · 해금형 경계 벽 그룹은 제외)
  const stats = mergeStaticGroup(g, { skip: new Set(W.interactables || []), skipSubtree: new Set(toggleWalls.map((w) => w.group)) });
  return stats;
}

/* ==========================================================================================
   4. 2F 화장실 기단 — 옛 1F 매립 화장실 자리(x 17.2~22.35 · z -6.6~2.03)에서 1F 유닛을 걷어낸 뒤
      2F 화장실(x 17.2~22.35 · z -8.6~-0.47)이 허공에 뜨지 않게 석재 기단으로 받친다.
   ========================================================================================== */
export function buildRest2FPlinth(scene, W, host) {
  const M = W.M, P = PL;
  const g = new THREE.Group(); g.name = 'f1-rest2f-plinth'; host.add(g);
  const stone = M.facadeStone || M.wall;
  addBox(g, P.x2 - P.x1, P.yTop, P.z2 - P.z1, stone, (P.x1 + P.x2) / 2, P.yTop / 2, (P.z1 + P.z2) / 2, { receive: false, cast: false });
  // 외관 띠: 딥그린 베이스 + 황동 리빌 + 상단 몰딩(동·북·남 세 면)
  addBox(g, 0.06, 0.95, P.z2 - P.z1, M.deepGreen, P.x2 + 0.03, 0.475, (P.z1 + P.z2) / 2, { receive: false });
  addBox(g, 0.08, 0.04, P.z2 - P.z1 + 0.02, M.brass, P.x2 + 0.04, 0.98, (P.z1 + P.z2) / 2, { receive: false });
  addBox(g, P.x2 - P.x1, 0.95, 0.06, M.deepGreen, (P.x1 + P.x2) / 2, 0.475, P.z1 - 0.03, { receive: false });
  addBox(g, P.x2 - P.x1, 0.95, 0.06, M.deepGreen, (P.x1 + P.x2) / 2, 0.475, P.z2 + 0.03, { receive: false });
  addBox(g, P.x2 - P.x1 + 0.04, 0.04, 0.08, M.brass, (P.x1 + P.x2) / 2, 0.98, P.z1 - 0.04, { receive: false });
  addBox(g, P.x2 - P.x1 + 0.04, 0.04, 0.08, M.brass, (P.x1 + P.x2) / 2, 0.98, P.z2 + 0.04, { receive: false });
  addBox(g, P.x2 - P.x1 + 0.06, 0.14, 0.1, M.cream, (P.x1 + P.x2) / 2, P.yTop - 0.25, P.z2 + 0.05, { receive: false });
  return mergeStaticGroup(g, {});
}

/* ==========================================================================================
   엔트리 — store.js buildStore 가 buildFloors 뒤에 1회 호출
   ========================================================================================== */
export function buildShopInShop1F(scene, W) {
  const host = (W.floorGroups && W.floorGroups['1F']) || scene;
  const rest = buildRestroom1FSouth(scene, W, host);
  W.restrooms['1F'] = rest;
  const elv = buildElvTower1F(scene, W, host);
  const strip = buildServiceStrip1F(scene, W, host);
  const plinth = buildRest2FPlinth(scene, W, host);
  W.shopInShop = { rest, elv, strip, plinth };
  return W.shopInShop;
}
