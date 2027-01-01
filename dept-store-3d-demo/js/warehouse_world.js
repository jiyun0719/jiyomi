// MGD-WAREHOUSE-001 Phase 1 — 1F 서측 하역장 월드 연출 + 입고 상자 InstancedMesh 렌더러.
//   · 상자 32개+를 상자당 4메시(본체·테이프·라벨·하이라이트 = +128 draw call)로 그리지 않고
//     InstancedMesh 1개(+1 draw call)로 그린다 — Claude CTO #255 실측 권고.
//   · 하역장 바닥 12자리 도색 마킹(1메시·캔버스 1장) · LOADING DOCK 간판 · 빈 박스 재활용 압축함(하역장 북측).
//   · 상자는 W.floorGroups['1F'] 에 붙는다 — 다른 층 뷰에서는 1F 그룹과 함께 숨겨진다.
import * as THREE from 'three';
import { LOADING_DOCK, depotSlotWorld, depotDef } from './warehouse.js';

export const BOX_INSTANCE_CAP = 64;

function makeCardboardTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#d8b487'); g.addColorStop(0.55, '#c9a172'); g.addColorStop(1, '#b88e5f');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // 골판지 결 — 가는 가로 결 + 얼룩
  for (let i = 0; i < 28; i++) {
    const y = (i * 37 + 11) % 256;
    x.fillStyle = i % 3 === 0 ? 'rgba(255,240,210,0.07)' : 'rgba(90,62,34,0.06)';
    x.fillRect(0, y, 256, 2 + (i % 3));
  }
  // 모서리 그늘
  const vg = x.createRadialGradient(128, 128, 60, 128, 128, 190);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(40,24,10,0.18)');
  x.fillStyle = vg; x.fillRect(0, 0, 256, 256);
  // 중앙 포장 테이프
  x.fillStyle = 'rgba(240,224,186,0.9)'; x.fillRect(112, 0, 32, 256);
  x.fillStyle = 'rgba(160,128,82,0.55)'; x.fillRect(112, 0, 2, 256); x.fillRect(142, 0, 2, 256);
  // 배송 라벨(오른쪽 아래) — 흰 라벨 + 바코드
  x.fillStyle = '#f6f1e4'; x.fillRect(162, 142, 72, 78);
  x.strokeStyle = 'rgba(70,54,34,0.55)'; x.lineWidth = 2; x.strokeRect(162, 142, 72, 78);
  x.fillStyle = 'rgba(60,48,32,0.8)';
  for (let i = 0; i < 9; i++) x.fillRect(170 + i * 7, 158, i % 3 === 0 ? 3 : 2, 26);
  x.fillStyle = 'rgba(60,48,32,0.55)'; x.fillRect(170, 194, 54, 3); x.fillRect(170, 202, 38, 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* 하역장 바닥 도색 마킹 — 12개 파렛트 자리 테두리 + 번호 + 'LOADING DOCK' 스텐실 + 안전 스트라이프 */
function makeDockMarkingTexture() {
  const w = LOADING_DOCK.walk;
  const W = 1024, H = 720;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const px = (sx) => ((sx - w.x1) / (w.x2 - w.x1)) * W;
  const pz = (sz) => ((sz - w.z1) / (w.z2 - w.z1)) * H;
  const sxScale = W / (w.x2 - w.x1);   // 1m 당 픽셀
  const szScale = H / (w.z2 - w.z1);
  // 바깥 안전 스트라이프(앰버·차콜) — 서·남쪽 가장자리 띠
  const stripe = (x0, y0, x1, y1) => {
    x.save(); x.beginPath(); x.rect(x0, y0, x1 - x0, y1 - y0); x.clip();
    x.fillStyle = 'rgba(238,190,74,0.82)'; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.fillStyle = 'rgba(38,36,32,0.82)';
    for (let k = -H; k < W + H; k += 34) {
      x.beginPath(); x.moveTo(x0 + k, y0); x.lineTo(x0 + k + 17, y0); x.lineTo(x0 + k + 17 - (y1 - y0), y1); x.lineTo(x0 + k - (y1 - y0), y1); x.closePath(); x.fill();
    }
    x.restore();
  };
  stripe(px(w.x1), pz(w.z2) - 14, px(w.x1) + 14, pz(w.z2) - 2);           // 서쪽 띠
  stripe(px(w.x1), pz(w.z2) - 14, px(w.x2), pz(w.z2) - 2);                 // 남쪽 띠
  stripe(px(w.x2) - 14, pz(w.z1) + 42, px(w.x2) - 2, pz(w.z2) - 14);        // 동쪽 띠
  // 스텐실 타이틀(북쪽 띠, x -10.4 .. -8.9 부근은 화분·볼라드로 가려도 무방)
  x.fillStyle = 'rgba(246,238,220,0.86)';
  x.font = '700 34px Pretendard, "Noto Sans KR", sans-serif';
  x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillText('LOADING DOCK · 하역장', px(w.x1) + 34, pz(w.z1) + 26);
  x.font = '600 20px Pretendard, "Noto Sans KR", sans-serif';
  x.fillStyle = 'rgba(246,238,220,0.7)';
  x.fillText('1F 입고 전용 · 12 PALLET BAYS', px(w.x1) + 470, pz(w.z1) + 27);
  // 12개 자리 외곽선 + 번호
  const def = depotDef(0);
  for (let i = 0; i < def.capacity; i++) {
    const p = depotSlotWorld(0, i);
    const cx = px(p.x), cy = pz(p.z);
    const bw = 0.62 * sxScale, bh = 0.52 * szScale;
    x.strokeStyle = 'rgba(250,246,234,0.92)';
    x.lineWidth = 5;
    x.setLineDash([16, 9]);
    x.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
    x.setLineDash([]);
    // 모서리 코너 마크(실선 · 밝은 앰버)
    x.strokeStyle = 'rgba(238,190,74,0.95)'; x.lineWidth = 3;
    for (const [sx2, sy2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      x.beginPath();
      x.moveTo(cx + sx2 * bw / 2, cy + sy2 * bh / 2 - sy2 * 12);
      x.lineTo(cx + sx2 * bw / 2, cy + sy2 * bh / 2);
      x.lineTo(cx + sx2 * bw / 2 - sx2 * 12, cy + sy2 * bh / 2);
      x.stroke();
    }
    // 번호(자리 왼쪽 위 모서리)
    x.fillStyle = 'rgba(250,246,234,0.9)';
    x.font = '700 20px Pretendard, "Noto Sans KR", sans-serif';
    x.textAlign = 'left'; x.textBaseline = 'top';
    x.fillText(String(i + 1).padStart(2, '0'), cx - bw / 2 + 7, cy - bh / 2 + 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSignTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#24443a'); g.addColorStop(1, '#162e27');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 256);
  x.strokeStyle = 'rgba(214,178,104,0.95)'; x.lineWidth = 8; x.strokeRect(12, 12, 1000, 232);
  x.fillStyle = '#f4ecd9';
  x.font = '600 100px "Playfair Display", "Times New Roman", serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('LOADING DOCK', 512, 104);
  x.fillStyle = '#d9b66c';
  x.font = '600 44px Pretendard, "Noto Sans KR", sans-serif';
  x.fillText('하역장 · 입고 전용', 512, 192);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeCompactorTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0, '#2c4f43'); g.addColorStop(0.5, '#35604f'); g.addColorStop(1, '#223d34');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  // 상단 투입구
  x.fillStyle = '#151d1a'; x.fillRect(120, 56, 272, 46);
  x.strokeStyle = 'rgba(214,178,104,0.8)'; x.lineWidth = 5; x.strokeRect(120, 56, 272, 46);
  // 라벨 판
  x.fillStyle = '#f1ead8'; x.fillRect(96, 150, 320, 170);
  x.strokeStyle = 'rgba(40,34,24,0.7)'; x.lineWidth = 3; x.strokeRect(96, 150, 320, 170);
  x.fillStyle = '#2a2a26'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '700 46px Pretendard, "Noto Sans KR", sans-serif';
  x.fillText('빈 박스', 256, 200);
  x.fillText('재활용', 256, 252);
  x.fillStyle = 'rgba(46,90,74,0.95)'; x.font = '700 24px Pretendard, sans-serif';
  x.fillText('RECYCLE · COMPACTOR', 256, 298);
  // 하단 도어 라인
  x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = 4; x.strokeRect(52, 356, 408, 118);
  // 상태 램프
  x.fillStyle = '#8fe3a8'; x.beginPath(); x.arc(440, 40, 10, 0, Math.PI * 2); x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildWarehouseWorld(scene, W, M) {
  const host = (W.floorGroups && W.floorGroups['1F']) || scene;
  const group = new THREE.Group();
  group.name = 'warehouse-1F-dock';
  host.add(group);
  const w = LOADING_DOCK.walk;
  const cx = (w.x1 + w.x2) / 2, cz = (w.z1 + w.z2) / 2;

  // ── 1) 바닥 마킹(1콜) — 야외 데크 윗면(0.16) 위에 살짝 띄운다(z-fighting 방지)
  const markTex = makeDockMarkingTexture();
  const markMat = new THREE.MeshStandardMaterial({ name: 'dock-marking', map: markTex, transparent: true, roughness: 0.92, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(w.x2 - w.x1, w.z2 - w.z1), markMat);
  mark.name = 'dock-marking';
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(cx, LOADING_DOCK.surfaceY + 0.004, cz);
  mark.receiveShadow = false; mark.castShadow = false;
  mark.renderOrder = 1;
  group.add(mark);

  // ── 2) LOADING DOCK 간판(건물 남벽) — 백판 + 글자판 2콜
  const signPlate = new THREE.Mesh(new THREE.BoxGeometry(3.34, 0.96, 0.06), new THREE.MeshStandardMaterial({ color: 0x1b332b, roughness: 0.6, metalness: 0.1 }));
  signPlate.position.set(-11.95, 3.05, 20.60); signPlate.castShadow = false;
  group.add(signPlate);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: makeSignTexture(), roughness: 0.55, metalness: 0.05, emissive: 0x1a1206, emissiveIntensity: 0.25 }));
  sign.name = 'dock-sign';
  sign.position.set(-11.95, 3.05, 20.64);
  sign.castShadow = false;
  group.add(sign);

  // ── 3) 빈 박스 재활용 압축함(하역장 북측·건물 남벽 곁) + 콜라이더 + 상호작용
  const R = LOADING_DOCK.recycler;
  const comp = new THREE.Group();
  comp.name = 'warehouse-recycler';
  comp.position.set(R.x, LOADING_DOCK.surfaceY, R.z);
  const compBody = new THREE.Mesh(new THREE.BoxGeometry(R.w, 1.46, R.d), new THREE.MeshStandardMaterial({ name: 'recycler-body', map: makeCompactorTexture(), roughness: 0.62, metalness: 0.22 }));
  compBody.position.y = 0.73; compBody.castShadow = false; compBody.receiveShadow = true;
  comp.add(compBody);
  const compLid = new THREE.Mesh(new THREE.BoxGeometry(R.w + 0.04, 0.1, R.d + 0.04), new THREE.MeshStandardMaterial({ color: 0x1c2c26, roughness: 0.55, metalness: 0.3 }));
  compLid.position.y = 1.51; compLid.castShadow = false;
  comp.add(compLid);
  group.add(comp);
  compBody.userData = { kind: 'recycle', recycler: true };
  W.interactables.push(compBody);
  if (W.addCollider) W.addCollider(R.collider.x1, R.collider.x2, R.collider.z1, R.collider.z2, { floor: 0, tag: 'warehouse-recycler' });

  // ── 4) 입고 상자 InstancedMesh(+1콜) — 최대 64개. 박스별 4메시(+4콜) 대신 인스턴스 1 draw call.
  const boxGeo = new THREE.BoxGeometry(0.46, 0.30, 0.38);
  boxGeo.translate(0, 0.15, 0);
  const boxMat = new THREE.MeshStandardMaterial({ name: 'warehouse-delivery-box', map: makeCardboardTexture(), roughness: 0.86, metalness: 0.0 });
  const inst = new THREE.InstancedMesh(boxGeo, boxMat, BOX_INSTANCE_CAP);
  inst.name = 'warehouse-delivery-boxes';
  inst.count = 0; inst.visible = false;
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.frustumCulled = false;
  inst.castShadow = false;      // 그림자 패스 추가 콜 없이 +1콜 고정 (저사양·헤드리스 측정 일관)
  inst.receiveShadow = false;
  const WHITE = new THREE.Color(0xffffff);
  const initCol = new THREE.Color(0xd8b98a);
  for (let i = 0; i < BOX_INSTANCE_CAP; i++) inst.setColorAt(i, initCol);
  inst.instanceColor.needsUpdate = true;
  group.add(inst);

  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  let current = [];        // 현재 인스턴스에 올라간 박스 목록(instanceId = index)
  let previewOn = false;

  function applyList(list) {
    const n = Math.min(list && list.length ? list.length : 0, BOX_INSTANCE_CAP);
    for (let i = 0; i < n; i++) {
      const b = list[i];
      const rot = (((b.id ? String(b.id).charCodeAt(String(b.id).length - 1) : i) * 37 + i * 13) % 21 - 10) * 0.014;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tmpCol.set(b.color || '#d8b98a').lerp(WHITE, 0.58);
      inst.setColorAt(i, tmpCol);
    }
    inst.count = n;
    inst.visible = n > 0;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    current = n ? list.slice(0, n) : [];
    return n;
  }

  /* 게임 상태의 delivery_box 목록을 인스턴스에 반영 (game.js syncWarehouseBoxes 가 호출) */
  function sync(list) {
    previewOn = false;
    return applyList((list || []).map((b) => {
      const def = depotDef(b.floor);
      const p = (b.x !== undefined && b.z !== undefined) ? { x: b.x, z: b.z } : depotSlotWorld(b.floor, b.slot || 0);
      return { ...b, x: p.x, y: b.y !== undefined ? b.y : def.surfaceY, z: p.z };
    }));
  }

  /* 렌더러 부하 측정·스크린샷용 — 하역장 안 8×4 격자(32개)에 합성 상자를 올린다(게임 상태와 무관). */
  function preview(n = 32) {
    const count = Math.max(0, Math.min(BOX_INSTANCE_CAP, n | 0));
    if (!count) { previewOn = false; return applyList([]); }
    const palette = ['#e8b4c8', '#b8d8e8', '#e8d8a8', '#c8e0b0', '#d8c0e8', '#f0c8a8'];
    const cols = 8, rows = Math.ceil(count / cols);
    const list = [];
    for (let i = 0; i < count; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      list.push({
        id: 'preview-' + i, productId: 'preview', color: palette[i % palette.length],
        x: +(-12.0 + (c - (cols - 1) / 2) * 0.55).toFixed(3),
        z: +(22.5 + (r - (rows - 1) / 2) * 0.60).toFixed(3),
        y: LOADING_DOCK.surfaceY,
      });
    }
    previewOn = true;
    return applyList(list);
  }

  function raycast(raycaster) {
    if (!inst.visible || inst.count <= 0) return null;
    const hits = raycaster.intersectObject(inst, false);
    for (const h of hits) {
      if (h.instanceId === undefined || h.instanceId === null) continue;
      if (h.instanceId >= current.length) continue;
      return { hit: h, box: current[h.instanceId], instanceId: h.instanceId };
    }
    return null;
  }

  const api = {
    group, boxMesh: inst, sign, compactor: comp, mark,
    maxInstances: BOX_INSTANCE_CAP,
    sync, preview, raycast,
    boxForInstance(id) { return current[id] || null; },
    get previewOn() { return previewOn; },
    info() {
      return {
        instances: inst.count, maxInstances: BOX_INSTANCE_CAP, visible: inst.visible,
        drawCalls: inst.visible ? 1 : 0, meshesPerBoxLegacy: 4,
        legacyDrawCalls32: 32 * 4, instancedDrawCalls32: 1,
        previewOn,
        boxes: current.map((b) => ({ id: b.id, productId: b.productId, x: b.x, y: b.y, z: b.z })),
        dockVisible: !!group.visible,
        recycler: { x: R.x, z: R.z, collider: { ...R.collider } },
        marking: { x1: w.x1, x2: w.x2, z1: w.z1, z2: w.z2 },
      };
    },
  };
  W.warehouse = api;
  return api;
}
