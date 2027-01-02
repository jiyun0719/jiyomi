// PR #64 (2027-01-03) — '1번' 황혼 명품 백화점 3D 외관 리뉴얼 (석재 아치형 파사드 · 블랙 프레임 아치 유리창 · 황동 캐노피 + 다운라이트 + 3연 회전문 · 석재 광장 + 황혼 하늘).
//   · 전부 '겉피복(overlay)' — 기존 콜라이더·문 개구부(svc-office · svc-w1~w4)·하역장(LOADING_DOCK.recycler −20.0, 22.6)·서쪽 스트립·출입문 동선을 하나도 건드리지 않는다(새 콜라이더 0 · 문 개구부 0).
//   · 과도한 지오메트리 대신 고해상도 캔버스 텍스처(아치창·석재·난간) + 얇은 입체 몰딩(필라스터·처마·난간)으로 60fps 가볍게.
//   · 그림자 캐스터 0 · 동적 조명은 문 앞 포인트 2개뿐 · 나머지는 발광(emissive)·가산(Additive) 스프라이트.
import * as THREE from 'three';
import * as TEX from './textures.js';
import { L, REST_BLOCKS, ELEV_OPEN } from './layout.js';

const F = L.floor;
const ZF = F.z2 + 0.31;        // 20.56 — 1F·2F 남벽 바깥면(20.55) 앞 1cm
const ZU = F.z2 + 1.16;        // 21.41 — 3F~5F 남벽(21.39) 앞 2cm
const XE = F.x2 + 0.31;        // 17.86 — 동측 스킨
const XW = F.x1 - 0.31;        // -17.86 — 서측 스킨
const H2 = F.h2;               // 7.75
const TOPY = 19.0;             // 5F 상단(옥상 파라펫 시작)
// 5개 아치창 열 — 3F~5F 기존 창 개구부 중심(-13.475 · -6.70 · 0 · 6.70 · 13.475)과 일치
export const DUSK_COLS = Object.freeze([-13.475, -6.70, 0, 6.70, 13.475]);
// 3F~5F 필라스터 축 — floors.js 기존 기둥(pierXs)과 일치해 옛 창틀·기둥을 그대로 덮는다
export const DUSK_PIERS = Object.freeze([-16.9, -10.05, -3.35, 3.35, 10.05, 16.9]);
const FLY = [7.75, 11.5, 15.25];                 // 3F · 4F · 5F 바닥 높이

export function buildExteriorDusk(scene, W) {
  const g = new THREE.Group();
  g.name = 'exterior-dusk-facade';
  scene.add(g);
  const boxGeoCache = new Map();
  const boxGeo = (w, h, d) => {
    const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
    if (!boxGeoCache.has(k)) boxGeoCache.set(k, new THREE.BoxGeometry(w, h, d));
    return boxGeoCache.get(k);
  };
  const box = (w, h, d, mat, x, y, z, o = {}) => {
    const m = new THREE.Mesh(boxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    if (o.rx) m.rotation.x = o.rx;
    if (o.ry) m.rotation.y = o.ry;
    if (o.rz) m.rotation.z = o.rz;
    m.castShadow = false; m.receiveShadow = false;
    g.add(m);
    return m;
  };

  // ── 0) 공용 재질 (석재는 은은한 자체 발광으로 황혼에도 형태가 읽히게 · setExteriorDusk 가 시간대별로 조절)
  const limestone = TEX.limestoneTex();
  const stoneMat = new THREE.MeshStandardMaterial({ map: limestone, color: 0xffffff, roughness: 0.9, metalness: 0.0, emissive: 0xffd7a2, emissiveIntensity: 0.12, side: THREE.DoubleSide });
  const stonePlain = new THREE.MeshStandardMaterial({ color: 0xf0e4cd, roughness: 0.86, metalness: 0.0, emissive: 0xffd7a2, emissiveIntensity: 0.12 });
  const stoneSoft = new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.84, metalness: 0.0, emissive: 0xffd7a2, emissiveIntensity: 0.12 });
  const stoneBase = new THREE.MeshStandardMaterial({ color: 0xcbb998, roughness: 0.9, metalness: 0.0, emissive: 0xffd7a2, emissiveIntensity: 0.10 });
  const bronzeMatte = new THREE.MeshStandardMaterial({ color: 0x8d7240, roughness: 0.56, metalness: 0.62, emissive: 0x3a2a12, emissiveIntensity: 0.35 });
  const bronzeBright = new THREE.MeshStandardMaterial({ color: 0xc9a45e, roughness: 0.34, metalness: 0.82, envMapIntensity: 1.0 });
  const blackMetal = new THREE.MeshStandardMaterial({ color: 0x131418, roughness: 0.52, metalness: 0.38 });
  const glowTex = TEX.glowTex();
  const upTex = TEX.uplightTex();
  const stoneMats = [stoneMat, stonePlain, stoneSoft, stoneBase];
  const winMats = [];
  const glowMats = [];
  const litMats = [];      // 다운라이트·발광 디스크

  // 아치창 텍스처·재질 캐시 — 같은 (크기·variant) 창은 캔버스 1장·재질 1개를 공유(20+20장 → 8장)
  const archTexCache = new Map(), archMatCache = new Map();
  const archMat = (wM, hM, variant) => {
    const k = `${wM}|${hM}|${variant}`;
    if (!archMatCache.has(k)) {
      const tex = TEX.archWindowTex({ wM, hM, variant });
      archTexCache.set(k, tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.95,
        roughness: 0.58, metalness: 0.0, transparent: false, alphaTest: 0.45, side: THREE.DoubleSide,
      });
      winMats.push({ mat, base: 1.0, v: variant });
      archMatCache.set(k, mat);
    }
    return archMatCache.get(k);
  };
  const addWin = (w, h, x, y, z, variant = 0, flip = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), archMat(w, h, variant));
    m.position.set(x, y, z);
    if (flip) m.rotation.y = Math.PI;      // 실내(로비·3F~5F)에서 바라보는 뒷면 창
    m.castShadow = false; m.receiveShadow = false;
    g.add(m);
    return m;
  };
  // 석재 스킨 평면 — 세계 치수 기준 타일(3.2m = 0.8m 코스 4단)
  const stonePlane = (w, h, x, y, z, ry = 0, tile = 3.2) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (h / tile));
    uv.needsUpdate = true;
    const m = new THREE.Mesh(geo, stoneMat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = false;
    g.add(m);
    return m;
  };
  const addGlow = (w, h, x, y, z, ry = 0, op = 0.22, color = 0xffc98a, tex = upTex) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = false; m.receiveShadow = false; m.renderOrder = 3;
    g.add(m);
    glowMats.push({ mat, base: op });
    return m;
  };

  /* ================= 1) 남측(정면) — 석재 스킨 ================= */
  stonePlane(XE - XW, H2 - F.h1, 0, (F.h1 + H2) / 2, ZF);                    // 2F 밴드 (기존 통유리·황동 멀리언 앞)
  stonePlane(XE - XW, TOPY - H2, 0, (H2 + TOPY) / 2, ZU);                   // 3F~5F 밴드 (기존 남벽 21.37 앞)

  /* ---- 2F 아치창 5개 (4.33~7.55) ---- */
  //   바깥면(ZF+0.014) + 안쪽 면(ZF−0.026 · 로비에서 올려다보는 아치창) — 안쪽 면은 바깥 석재 스킨 뒤라 밖에서는 보이지 않는다
  {
    const w = 4.4, h = 3.22, yc = 4.33 + h / 2;
    for (let i = 0; i < 5; i++) {
      addWin(w, h, DUSK_COLS[i], yc, ZF + 0.014, i % 4);
      addWin(w, h, DUSK_COLS[i], yc, ZF - 0.026, i % 4, true);
    }
  }
  /* ---- 3F~5F 아치창 15개 (층마다 5개 · y0+0.42~y0+3.37) ---- */
  {
    const w = 3.9, h = 2.95;
    for (let f = 0; f < 3; f++) {
      for (let i = 0; i < 5; i++) {
        const v = (f * 2 + i) % 4, yc = FLY[f] + 0.42 + h / 2;
        addWin(w, h, DUSK_COLS[i], yc, ZU + 0.014, v);
        // 실내(3F~5F) 쪽 — 층 남벽 창 개구부(21.15~21.37) 뒤에서 아치창으로 보이게
        addWin(w, h, DUSK_COLS[i], yc, ZU - 0.03, v, true);
      }
    }
  }

  /* ---- 필라스터(세로 기둥) ---- */
  for (const px of DUSK_PIERS) {
    // 2F (4.0~7.75) — z 20.55~20.85
    box(0.95, H2 - F.h1, 0.30, stonePlain, px, (F.h1 + H2) / 2, ZF + 0.14);
    // 3F~5F (7.75~19.0) — z 21.39~21.69
    box(0.95, TOPY - H2, 0.30, stonePlain, px, (H2 + TOPY) / 2, ZU + 0.13);
    for (let f = 0; f < 3; f++) {
      box(1.08, 0.16, 0.34, stoneSoft, px, FLY[f] + 0.12, ZU + 0.12);
      box(1.08, 0.16, 0.34, stoneSoft, px, FLY[f] + 3.42, ZU + 0.12);
    }
  }
  for (const px of DUSK_PIERS) box(1.06, 0.16, 0.34, stoneSoft, px, H2 - 0.08, ZF + 0.14);   // 2F 필라스터 머리
  // 3F~5F 층 경계 얇은 벨트(코스) — 층 리듬을 살짝 나눈다
  for (const f of [1, 2]) box(36.2, 0.16, 0.22, stoneSoft, 0, FLY[f] + 0.02, ZU + 0.12);
  // 1F 기둥 — 창 사이 석재 피어(±10.05) + 모서리 기둥(±16.95) + 정문 좌우 포털 기둥(±6.02)
  for (const sx of [-1, 1]) {
    box(1.0, 3.86, 0.24, stonePlain, sx * 10.05, 1.93, ZF + 0.10);             // 1F 피어 (±10.05)
    box(1.16, 0.5, 0.30, stoneBase, sx * 10.05, 0.25, ZF + 0.12);
    box(1.14, 0.14, 0.30, stoneSoft, sx * 10.05, 3.72, ZF + 0.12);
    // 모서리 기둥 (1F·2F 20.56면 / 3F~5F 21.41면)
    box(1.25, H2, 0.34, stonePlain, sx * 17.02, H2 / 2, ZF + 0.15);
    box(1.25, TOPY - H2, 0.34, stonePlain, sx * 17.02, (H2 + TOPY) / 2, ZU + 0.15);
    box(1.42, 0.5, 0.42, stoneBase, sx * 17.02, 0.25, ZF + 0.18);
    for (let f = 0; f < 3; f++) { box(1.4, 0.18, 0.4, stoneSoft, sx * 17.02, FLY[f] + 0.14, ZU + 0.14); box(1.4, 0.18, 0.4, stoneSoft, sx * 17.02, FLY[f] + 3.4, ZU + 0.14); }
    // 정문 포털 기둥
    box(0.86, 4.06, 0.36, stonePlain, sx * 6.02, 2.03, ZF + 0.15);
    box(1.02, 0.46, 0.44, stoneBase, sx * 6.02, 0.23, ZF + 0.18);
    box(1.02, 0.16, 0.44, stoneSoft, sx * 6.02, 3.94, ZF + 0.16);
    // 1F 걸레받이(플린스) — 날개부만(정문 개구부 제외)
    box(11.61, 0.55, 0.13, stoneBase, sx * 11.745, 0.275, ZF + 0.045);
    // 1F·2F 경계 스트링 코스 (날개부)
    box(11.55, 0.36, 0.40, stoneSoft, sx * 11.7, 3.94, ZF + 0.11);
  }

  /* ---- 1F 쇼윈도 블랙 프레임 4개 (기존 유리 앞 알파 컷아웃 프레임) ---- */
  {
    const frameTex = TEX.showWindowFrameTex();
    const frameMat = new THREE.MeshStandardMaterial({ map: frameTex, transparent: false, alphaTest: 0.45, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide, emissive: 0x2a1c0c, emissiveIntensity: 0.4 });
    const bays = [[-16.42, -10.55], [-9.55, -6.45], [6.45, 9.55], [10.55, 16.42]];
    for (const [x1, x2] of bays) {
      const w = x2 - x1, h = 3.16;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), frameMat);
      m.position.set((x1 + x2) / 2, 0.42 + h / 2, ZF - 0.005);
      m.castShadow = false; m.receiveShadow = false;
      g.add(m);
      // 쇼윈도 안쪽 따뜻한 발광 워시(가산) — 황혼에 진열창이 은은히 빛난다(유리 뒤 z=20.2)
      addGlow(w - 0.3, h - 0.3, (x1 + x2) / 2, 0.42 + h / 2, F.z2 - 0.06, 0, 0.22, 0xffd49a, glowTex);
    }
  }

  /* ---- 정문: 황동 캐노피 · 다운라이트 · 3연 회전문 실루엣 · 엔트러블러처(사인) ---- */
  {
    // 엔트러블러처 — 입구 위 석재 상인방 (3.99~4.61)
    box(13.4, 0.62, 0.42, stoneSoft, 0, 4.30, ZF + 0.19);
    box(13.7, 0.14, 0.5, stoneSoft, 0, 4.68, ZF + 0.23);                        // 처마 상단 캡
    box(13.2, 0.10, 0.46, bronzeMatte, 0, 3.965, ZF + 0.21);                    // 상인방 하단 황동 띠
    // 무광 황동 캐노피 — 몸체(3.64~3.94) · 윗면 밝은 황동 립 · 아랫면 어두운 청동
    box(13.6, 0.30, 2.35, bronzeMatte, 0, 3.79, ZF + 0.02 + 1.175);
    box(13.76, 0.055, 2.41, bronzeBright, 0, 3.955, ZF + 0.02 + 1.175);
    box(13.3, 0.045, 2.15, new THREE.MeshStandardMaterial({ color: 0x6b5530, roughness: 0.6, metalness: 0.55 }), 0, 3.635, ZF + 0.02 + 1.1);
    // 황동 타이 로드 4개 (캐노피 앞 → 2F 벽)
    const rodMat = bronzeBright;
    for (const rx of [-5.6, -1.9, 1.9, 5.6]) {
      box(0.05, 2.28, 0.05, rodMat, rx, 4.40, ZF + 1.02, { rx: -1.162 });
      box(0.14, 0.14, 0.14, rodMat, rx, 4.92, ZF + 0.06);
    }
    // 다운라이트 8개 (캐노피 밑면 원형 발광 + 가산 글로우)
    const discGeo = new THREE.CircleGeometry(0.105, 12);
    const discMat = new THREE.MeshBasicMaterial({ color: 0xffe9c0, fog: false });
    for (let i = 0; i < 8; i++) {
      const dx = -5.25 + i * 1.5;
      const dsc = new THREE.Mesh(discGeo, discMat);
      dsc.rotation.x = Math.PI / 2; dsc.position.set(dx, 3.608, ZF + 1.25);
      g.add(dsc);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffdca4, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.scale.set(1.5, 1.5, 1); sp.position.set(dx, 3.55, ZF + 1.25);
      g.add(sp);
      glowMats.push({ mat: sp.material, base: 0.5 });
    }
    // 문 앞 포인트 라이트 2개 (따뜻한 스팟 느낌 — W.lights.exterior 에 등록해 applySkyTime 이 밤 보정)
    const entLights = [];
    for (const lx of [-3.4, 3.4]) {
      const pl = new THREE.PointLight(0xffd6a2, 15, 12, 2);
      pl.position.set(lx, 3.32, ZF + 1.35);
      pl.userData.baseI = 15;
      g.add(pl); entLights.push(pl);
    }
    (W.lights = W.lights || {}).exterior = entLights;
    // 3연 회전문 실루엣 (반투명 — 기존 자동 유리문 앞)
    const revTex = TEX.revolvingDoorTex();
    const revMat = new THREE.MeshBasicMaterial({ map: revTex, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const cxx of [-3.80, 0, 3.80]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.45), revMat);
      m.position.set(cxx, 1.725, ZF - 0.012);
      m.renderOrder = 2;
      g.add(m);
    }
    // 입구 앞 광장에 번지는 따뜻한 빛 웅덩이
    addGlow(15, 8, 0, 0.035, ZF + 2.9, 0, 0.26, 0xffc98a, glowTex).rotation.x = -Math.PI / 2;
  }

  /* ---- 2F·3F 경계 스트링 코스 (평면 단차 20.56 ↔ 21.41 덮는 선반) ---- */
  box(36.3, 0.32, 1.06, stoneSoft, 0, 7.86, 20.98);
  box(36.5, 0.10, 0.62, stonePlain, 0, 8.06, 21.28);

  /* ---- 상단 클래식 처마(코니스) + 난간(발러스트레이드) ---- */
  box(36.9, 0.46, 0.74, stoneSoft, 0, 18.93, ZU + 0.34);                      // 처마 몸체
  box(37.2, 0.12, 0.96, stonePlain, 0, 19.22, ZU + 0.42);                     // 처마 상단 처마돌
  box(36.2, 0.24, 0.5, stonePlain, 0, 19.42, ZU + 0.2);                       // 난간 하단 받침
  box(36.4, 0.16, 0.44, stoneSoft, 0, 20.44, ZU + 0.2);                       // 난간 상단 손잡이
  {
    const bt = TEX.balustradeTex();
    bt.repeat.set(36.0 / 0.64, 1);
    const bmat = new THREE.MeshStandardMaterial({ map: bt, alphaTest: 0.45, transparent: false, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffd7a2, emissiveIntensity: 0.12 });
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(36.0, 0.78), bmat);
    bp.position.set(0, 19.95, ZU + 0.2);
    bp.castShadow = false; bp.receiveShadow = false;
    g.add(bp);
    winMats.push({ mat: bmat, base: 0.2, stone: true });
  }
  for (const px of [-17.1, -10.05, -3.35, 3.35, 10.05, 17.1]) {
    // 난간 기둥(pedestal)
    box(0.72, 1.42, 0.52, stoneSoft, px, 20.02, ZU + 0.22);
    box(0.86, 0.12, 0.62, stonePlain, px, 20.78, ZU + 0.22);
  }

  /* ================= 2) 좌/우 측면 외벽 — 석재 스킨 + 아치창 + 발광 ================= */
  const sidePanel = (sign, z1, z2, y1, y2, nWin, variant) => {
    const lenM = z2 - z1, hM = y2 - y1;
    const tx = TEX.sideFacadeTex({ lenM, hM, nWin, variant });
    const mat = new THREE.MeshStandardMaterial({ map: tx.map, emissive: 0xffffff, emissiveMap: tx.emissive, emissiveIntensity: 0.95, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    winMats.push({ mat, base: 1.0, side: true });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(lenM, hM), mat);
    m.position.set(sign > 0 ? XE : XW, (y1 + y2) / 2, (z1 + z2) / 2);
    m.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    m.castShadow = false; m.receiveShadow = false;
    g.add(m);
    return m;
  };
  const rb2 = REST_BLOCKS['2F'], rb3 = REST_BLOCKS['3F'], rb4 = REST_BLOCKS['4F'], rb5 = REST_BLOCKS['5F'];
  // 동측(east) — 1F 전체 · 2F(화장실 블록 양옆) · 3F/4F(블록 양옆) · 5F(블록 양옆)
  sidePanel(+1, -20.25, 20.56, 0, F.h1, 8, 0);
  sidePanel(+1, -20.25, rb2.z1 - 0.15, F.h1, H2, 3, 1);
  sidePanel(+1, rb2.az2 + 0.15, 20.56, F.h1, H2, 5, 2);
  for (const [f, rb] of [[0, rb3], [1, rb4]]) {
    sidePanel(+1, -20.25, rb.z1 - 0.15, FLY[f], FLY[f + 1], 5, (f + 1) % 4);
    sidePanel(+1, rb.az2 + 0.15, ZU, FLY[f], FLY[f + 1], 2, f % 4);
  }
  sidePanel(+1, -20.25, rb5.z1 - 0.15, FLY[2], TOPY, 6, 3);
  sidePanel(+1, rb5.az2 + 0.15, ZU, FLY[2], TOPY, 1, 1);
  // 서측(west) — 1F 는 서비스 스트립(z −20.25~18.0) 안쪽이라 스킨을 깔지 않는다(문 개구부·스트립 보존). z 18.0~20.56 남은 조각만 석재.
  stonePlane(2.56, F.h1, XW, F.h1 / 2, 18.0 + 1.28, -Math.PI / 2);
  {
    const ez1 = ELEV_OPEN.z1 - 0.12, ez2 = ELEV_OPEN.z2 + 0.12;   // 엘리베이터 카 통행 구간(서측 매립 카) 제외
    sidePanel(-1, -20.25, ez1, F.h1, H2, 4, 1);
    sidePanel(-1, ez2, 20.56, F.h1, H2, 5, 2);
    for (let f = 0; f < 3; f++) {
      const y1 = FLY[f], y2 = f < 2 ? FLY[f + 1] : TOPY;
      sidePanel(-1, -20.25, ez1, y1, y2, 4, (f + 1) % 4);
      sidePanel(-1, ez2, ZU, y1, y2, 5, f % 4);
    }
  }
  // 측면 상단 처마·난간 (정면 처마와 이어지는 띠)
  {
    const bt2 = TEX.balustradeTex();
    bt2.repeat.set(41.6 / 0.64, 1);
    const bmat2 = new THREE.MeshStandardMaterial({ map: bt2, alphaTest: 0.45, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffd7a2, emissiveIntensity: 0.12 });
    winMats.push({ mat: bmat2, base: 0.2, stone: true });
    for (const sx of [-1, 1]) {
      const xx = sx > 0 ? XE : XW;
      box(0.7, 0.46, 41.9, stoneSoft, xx + sx * 0.32, 18.93, 0.58);
      box(0.9, 0.12, 41.9, stonePlain, xx + sx * 0.42, 19.22, 0.58);
      box(0.46, 0.24, 41.2, stonePlain, xx + sx * 0.2, 19.42, 0.58);
      box(0.42, 0.16, 41.4, stoneSoft, xx + sx * 0.2, 20.44, 0.58);
      const bp = new THREE.Mesh(new THREE.PlaneGeometry(41.2, 0.78), bmat2);
      bp.position.set(xx + sx * 0.2, 19.95, 0.58);
      bp.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      bp.castShadow = false; bp.receiveShadow = false;
      g.add(bp);
    }
  }

  /* ================= 3) 부드러운 건물 업라이트 ================= */
  // 1F·2F 필라스터(±10.05 · ±16.95) 위로 번지는 따뜻한 빛기둥
  for (const sx of [-1, 1]) {
    for (const px of [10.05, 16.95]) addGlow(1.7, 7.2, sx * px, 3.7, ZF + 0.34, 0, 0.20);
    for (const px of [10.05, 16.95]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd49a, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.scale.set(2.6, 2.6, 1); sp.position.set(sx * px, 0.5, ZF + 0.5);
      g.add(sp); glowMats.push({ mat: sp.material, base: 0.42 });
    }
  }
  // 3F~5F 필라스터 축 업라이트 (y 7.8~17.6)
  for (const px of DUSK_PIERS) addGlow(1.5, 9.6, px, 12.7, ZU + 0.33, 0, 0.15);
  // 처마 밑 은은한 코브 글로우 (건물 전체를 살짝 감싸는 따뜻한 띠)
  addGlow(35.8, 0.9, 0, 18.42, ZU + 0.15, 0, 0.16, 0xffc98a, glowTex).rotation.z = 0;

  /* ================= 4) 황혼 시간대 발광 조절 ================= */
  // level 0(낮) ~ 1(황혼·밤) — 게임의 applySkyTime 이 매 시각 호출
  W.setExteriorDusk = (level) => {
    const k = Math.max(0, Math.min(1, Number(level) || 0));
    W.exteriorDusk.level = k;
    for (const m of stoneMats) m.emissiveIntensity = 0.05 + 0.20 * k;
    for (const w of winMats) w.mat.emissiveIntensity = w.stone ? (0.04 + 0.16 * k) : (0.5 + 0.72 * k);
    for (const gm of glowMats) gm.mat.opacity = gm.base * (0.18 + 0.95 * k);
    for (const pm of (W.plazaMats || [W.plazaMat])) if (pm) pm.emissiveIntensity = 0.06 + 0.50 * k;
  };
  W.exteriorDusk = { group: g, level: 0.5, arches: 20, columns: DUSK_COLS, piers: DUSK_PIERS, stoneMats, winMats, glowMats };
  W.setExteriorDusk(0.5);
  return W.exteriorDusk;
}
