// MGD-EXPANSION-WALL-001 (Phase 1) — 미해금 구역/층 가벽(COMING SOON) 렌더 + 개폐 + 콜라이더.
//   · 포인트(해금 단위)마다 가벽 1메시(아틀라스 머티리얼 1개) — 1F 가림막 16개(기존 118 draw call)를
//     2메시(단계 2·단계 4 배치)로 병합하고, B1·B2·2F·1F 3단계 가벽까지 합쳐 새 게임 1F 시야 ≤10콜.
//   · 상태는 layout.js 의 EXPANSION_WALL_POINTS·expansionWallOpen 이 단일 출처(세이브에 새 필드 없음).
//   · 2F 가 잠겨 2F 그룹을 숨길 때 아트리움·열린 로비 위를 덮는 임시 천장 마감판 1장을 함께 관리한다.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import {
  L, F1_STAGE_BARRIERS, EXPANSION_WALL_POINTS, EXPANSION_WALL_PANELS, EXPANSION_WALL_COLLIDERS,
  expansionWallOpen, expansionNextPoints,
} from './layout.js';

const ATLAS_COLS = 4, ATLAS_ROWS = 8, TW = 512, TH = 256;
const ATLAS_W = ATLAS_COLS * TW, ATLAS_H = ATLAS_ROWS * TH;
const TILE_INDEX = {
  charcoal: 0, ivory: 1, brass: 2, badge: 3,
  'zone:1f-s2': 4, 'zone:1f-s3': 5, 'zone:1f-s4': 6,
  'floor:B1': 7, 'floor:B2': 8, 'floor:2F': 9, 'floor:3F': 10, 'floor:4F': 11, 'floor:5F': 12,
};

function tileUV(key) {
  const idx = TILE_INDEX[key] !== undefined ? TILE_INDEX[key] : 0;
  const col = idx % ATLAS_COLS, row = Math.floor(idx / ATLAS_COLS);
  return {
    u0: col / ATLAS_COLS, u1: (col + 1) / ATLAS_COLS,
    v0: 1 - (row + 1) / ATLAS_ROWS, v1: 1 - row / ATLAS_ROWS,
  };
}

function spacedText(x, text, cx, cy, size, spacing, weight, family, fill) {
  const chars = [...String(text)];
  let w = 0;
  for (const ch of chars) w += x.measureText(ch).width + spacing;
  w -= spacing;
  let px = cx - w / 2;
  x.textAlign = 'left'; x.textBaseline = 'middle';
  for (const ch of chars) {
    x.fillStyle = fill;
    x.fillText(ch, px, cy);
    px += x.measureText(ch).width + spacing;
  }
}

/* 아틀라스 1장 — 다크차콜 바탕 + 아이보리/골드 미니멀 COMING SOON + 금색 NEXT · OPEN SOON 배지 */
function buildAtlas() {
  const c = document.createElement('canvas');
  c.width = ATLAS_W; c.height = ATLAS_H;
  const x = c.getContext('2d');
  const SF = "'Playfair Display', 'Times New Roman', serif";
  const KF = "Pretendard, 'Noto Sans KR', sans-serif";
  x.fillStyle = '#202328'; x.fillRect(0, 0, ATLAS_W, ATLAS_H);
  const cell = (key) => {
    const i = TILE_INDEX[key];
    return { x: (i % ATLAS_COLS) * TW, y: Math.floor(i / ATLAS_COLS) * TH };
  };
  const solid = (key, color) => {
    const p = cell(key); x.fillStyle = color; x.fillRect(p.x, p.y, TW, TH);
  };
  solid('charcoal', '#24272c');
  solid('ivory', '#ece4d4');
  solid('brass', '#c9a45c');

  // NEXT · OPEN SOON 금색 배지
  {
    const p = cell('badge');
    const g = x.createLinearGradient(p.x, p.y, p.x, p.y + TH);
    g.addColorStop(0, '#eed49a'); g.addColorStop(0.5, '#d8b467'); g.addColorStop(1, '#b58c40');
    x.fillStyle = g; x.fillRect(p.x, p.y, TW, TH);
    x.strokeStyle = 'rgba(32,27,18,0.75)'; x.lineWidth = 6; x.strokeRect(p.x + 10, p.y + 10, TW - 20, TH - 20);
    x.font = `700 70px ${SF}`;
    spacedText(x, 'NEXT', p.x + TW / 2, p.y + 96, 70, 8, 700, SF, '#1f1a12');
    x.font = `700 46px ${KF}`;
    spacedText(x, 'OPEN SOON', p.x + TW / 2, p.y + 176, 46, 6, 700, KF, '#2a2114');
  }

  // 포인트별 COMING SOON 패널 (다크차콜 + 아이보리 레터링 + 골드 룰)
  const pt = Object.fromEntries(EXPANSION_WALL_POINTS.map((p) => [p.id, p]));
  for (const id of Object.keys(TILE_INDEX)) {
    if (TILE_INDEX[id] < 4) continue;
    const p = cell(id), d = pt[id] || { title: 'COMING SOON', sub: '' };
    const bg = x.createLinearGradient(p.x, p.y, p.x + TW * 0.4, p.y + TH);
    bg.addColorStop(0, '#272b31'); bg.addColorStop(1, '#191c20');
    x.fillStyle = bg; x.fillRect(p.x, p.y, TW, TH);
    // 세로 패널 결
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.10)';
      x.fillRect(p.x + i * (TW / 8), p.y, TW / 8, TH);
    }
    x.strokeStyle = 'rgba(236,228,212,0.55)'; x.lineWidth = 4; x.strokeRect(p.x + 16, p.y + 16, TW - 32, TH - 32);
    x.fillStyle = '#c9a45c'; x.fillRect(p.x + TW / 2 - 34, p.y + 92, 68, 3);
    x.font = `600 58px ${SF}`;
    let size = 58;
    while (size > 26 && x.measureText(d.title).width + d.title.length * 5 > TW - 70) { size -= 2; x.font = `600 ${size}px ${SF}`; }
    spacedText(x, d.title, p.x + TW / 2, p.y + 140, size, 5, 600, SF, '#f1e9d9');
    x.fillStyle = 'rgba(201,164,92,0.9)'; x.fillRect(p.x + TW / 2 - 34, p.y + 172, 68, 3);
    x.font = `500 32px ${KF}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(236,228,212,0.82)';
    x.fillText('COMING SOON', p.x + TW / 2, p.y + 204);
    x.font = `500 20px ${KF}`;
    x.fillStyle = 'rgba(201,164,92,0.85)';
    x.fillText(`MY GRAND DEPARTMENT · ${d.sub || ''}`, p.x + TW / 2, p.y + 232);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function collapseUV(geo, key) {
  const r = tileUV(key), uv = geo.attributes.uv;
  if (!uv) return;
  const uc = (r.u0 + r.u1) / 2, vc = (r.v0 + r.v1) / 2;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uc, vc);
  uv.needsUpdate = true;
}
function mapUV(geo, key) {
  const r = tileUV(key), uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
  }
  uv.needsUpdate = true;
}

/* 벽 세그먼트 1개(본체 박스 + 양면 안내 시트)를 지오메트리 배열에 추가. 월드 좌표(1F 그룹 y=0 기준). */
function addWallGeoms(geos, rect, opt) {
  const [x1, x2, z1, z2] = rect;
  const w = x2 - x1, d = z2 - z1;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const len = Math.max(w, d), alongX = w >= d;
  const y0 = opt.y0, h = opt.h;
  // 본체 — 다크차콜 아틀라스 단색 타일
  const body = new THREE.BoxGeometry(w, h, d);
  collapseUV(body, opt.bodyTile || 'charcoal');
  body.translate(cx, y0 + h / 2, cz);
  geos.push(body);
  // 상단 아이보리 캡(얇은 띠) — 몸통 위 3cm
  const cap = new THREE.BoxGeometry(w + 0.02, 0.05, d + 0.02);
  collapseUV(cap, 'brass');
  cap.translate(cx, y0 + h + 0.025, cz);
  geos.push(cap);
  // 양면 안내 시트 (긴 면에만)
  if (!opt.sign || len < 1.25) return;
  const sw = Math.min(len - 0.14, opt.signMax || 3.4);
  const sh = Math.min(opt.signMaxH || 99, sw * 0.5);
  const sy = y0 + h * (opt.signYFrac || 0.52);
  const eps = 0.008;
  const mk = (ry, px, py, pz) => {
    const g = new THREE.PlaneGeometry(sw, sh);
    mapUV(g, opt.signTile);
    if (ry) g.rotateY(ry);
    g.translate(px, py, pz);
    geos.push(g);
  };
  if (alongX) {
    mk(0, cx, sy, z2 + eps);
    mk(Math.PI, cx, sy, z1 - eps);
  } else {
    mk(Math.PI / 2, x2 + eps, sy, cz);
    mk(-Math.PI / 2, x1 - eps, sy, cz);
  }
}

export function buildExpansionWalls(scene, W, M) {
  const atlas = buildAtlas();
  const mat = new THREE.MeshStandardMaterial({
    name: 'expansion-wall-atlas', map: atlas, roughness: 0.74, metalness: 0.05, envMapIntensity: 0.55,
  });
  const host1F = (W.floorGroups && W.floorGroups['1F']) || scene;
  const recs = {};   // id -> { group, baseY, colliders }
  let badgeMesh = null, badgeSig = '';
  let state = null, prevOpen2F = null;
  const tempCeil = () => W.floor2TempCeil || null;

  const mkPointGroup = (id, floorHost) => {
    const host = floorHost || host1F;
    const g = new THREE.Group();
    g.name = 'expansion-wall-' + id;
    const baseY = -(host.position.y || 0);
    g.position.y = baseY;
    host.add(g);
    return { group: g, baseY, colliders: [] };
  };

  const finalizeGroup = (rec, geos, id) => {
    if (!geos.length) return;
    let merged;
    try { merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false); } catch (e) { merged = null; }
    if (!merged) { for (const g of geos) g.dispose(); return; }
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = 'expansion-wall-mesh-' + id;
    mesh.castShadow = true; mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    recs[id].group.add(mesh);
    for (const g of geos) { if (g !== merged) g.dispose(); }
  };

  // ── 1) 포인트별 가벽 메시 (해금 단위 = 독립 메시 1개)
  for (const p of EXPANSION_WALL_POINTS) {
    const spec = EXPANSION_WALL_PANELS[p.id];
    if (!spec) continue;
    const host = (W.floorGroups && W.floorGroups[spec.floor]) || host1F;
    recs[p.id] = mkPointGroup(p.id, host);
    const geos = [];
    if (spec.kind === 'stageBarriers') {
      // 1F 단계 가림막 16개 → until 배치(2·4)별로 1메시 병합 (기존 118 draw call → 2)
      for (const b of F1_STAGE_BARRIERS) {
        if (b.until !== spec.until) continue;
        addWallGeoms(geos, b.rect, { y0: 0.05, h: 2.37, sign: true, signTile: p.id, signYFrac: 0.52, signMaxH: 1.7, bodyTile: 'charcoal' });
      }
    } else {
      for (const rect of spec.rects || []) {
        addWallGeoms(geos, rect, { y0: spec.basePlane ?? 0.02, h: spec.h || 2.7, sign: spec.sign !== false, signTile: p.id, signMax: spec.signMax, signYFrac: spec.floor && spec.floor !== '1F' ? 0.52 : 0.48 });
      }
    }
    finalizeGroup(recs[p.id], geos, p.id);
  }

  // ── 2) 콜라이더 (가벽 포인트별 active 토글)
  for (const [id, list] of Object.entries(EXPANSION_WALL_COLLIDERS)) {
    if (!recs[id]) recs[id] = mkPointGroup(id, host1F);
    for (const r of list) {
      const c = W.addCollider(r.x1, r.x2, r.z1, r.z2, { floor: r.floor, tag: 'expansion-wall-' + id, active: true, kind: 'expansion-wall' });
      c.expansionPoint = id;
      recs[id].colliders.push(c);
    }
  }

  // ── 3) NEXT · OPEN SOON 금색 배지 (다음 해금 포인트 위에만 — 1F 그룹)
  badgeMesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  badgeMesh.name = 'expansion-wall-next-badges';
  badgeMesh.frustumCulled = false;
  badgeMesh.visible = false;
  host1F.add(badgeMesh);

  // ── 4) 2F 잠금 시 임시 천장 마감판 — store.js 가 만든 W.floor2TempCeil 를 setView 가 표시/숨김한다.

  function updateBadges(st) {
    const next = new Set(expansionNextPoints(st));
    const sig = EXPANSION_WALL_POINTS.map((p) => (next.has(p.id) ? '1' : '0')).join('');
    if (sig === badgeSig) return;
    badgeSig = sig;
    const geos = [];
    for (const p of EXPANSION_WALL_POINTS) {
      if (!next.has(p.id)) continue;
      const spec = EXPANSION_WALL_PANELS[p.id];
      const b = spec && spec.badge;
      if (!b) continue;
      if ((spec.floor || '1F') !== '1F') continue;   // 3F~5F 배지는 그 층 그룹이 숨겨져 있어 1F 에 띄우지 않는다
      const g = new THREE.PlaneGeometry(1.0, 0.5);
      mapUV(g, 'badge');
      g.translate(b.x, b.y, b.z);
      geos.push(g);
    }
    const old = badgeMesh.geometry;
    if (geos.length) {
      try {
        badgeMesh.geometry = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      } catch (e) { badgeMesh.geometry = geos[0]; }
      badgeMesh.visible = true;
    } else {
      badgeMesh.geometry = new THREE.BufferGeometry();
      badgeMesh.visible = false;
    }
    for (const g of geos) if (g !== badgeMesh.geometry) g.dispose();
    if (old && old.dispose) old.dispose();
  }

  function setPointVisible(id, visible, animate) {
    const rec = recs[id];
    if (!rec || !rec.group) return;
    const g = rec.group;
    if (visible) {
      g.visible = true;
      if (!g.userData.animating) g.position.y = rec.baseY;
      return;
    }
    if (!g.visible) return;
    if (animate && !g.userData.animating) {
      g.userData.animating = true;
      W.addAnim(0.85, (k) => { g.position.y = rec.baseY + k * k * 3.2; }, () => { g.visible = false; g.position.y = rec.baseY; g.userData.animating = false; });
    } else if (!g.userData.animating) {
      g.visible = false;
      g.position.y = rec.baseY;
    }
  }

  function applyColliders(openMap) {
    for (const id of Object.keys(recs)) {
      const open = !!openMap[id];
      for (const c of recs[id].colliders) c.active = !open;
    }
    // 2F: 기존 buildShaft 게이트(W.floor2Gate) · 계단 파티션 콜라이더도 같은 상태로
    //   (파티션 태그는 'partition-stairsL'·'partition-stairsR' — 접두 일치로 둘 다 처리)
    const o2 = !!openMap['floor:2F'];
    if (W.floor2Gate) for (const c of W.floor2Gate) c.active = !o2;
    for (const c of W.colliders) if (String(c.tag).indexOf('partition-stairs') === 0) c.active = !o2;
  }

  function refreshRenderable(openMap) {
    W.floorRenderable = (fid) => fid === '1F' || !!openMap['floor:' + fid];
    for (const p of W.partitions || []) {
      if (p.id && p.id.indexOf('stairs') === 0) for (const g2 of p.groups || []) g2.visible = false;
    }
  }

  const api = {
    get state() { return state; },
    badgeMesh,
    recs,
    /* 층·구역 해금 상태 반영 (floors·zones·f1Unlocked) — 가벽·콜라이더·배지·층 렌더 가능 여부를 한 번에 */
    applyState(st, opts = {}) {
      state = { floors: { ...(st && st.floors) }, zones: { ...(st && st.zones) }, f1Unlocked: Math.max(1, Math.min(4, Math.round(Number(st && st.f1Unlocked) || 1))) };
      const openMap = {};
      for (const p of EXPANSION_WALL_POINTS) openMap[p.id] = expansionWallOpen(p.id, state);
      for (const p of EXPANSION_WALL_POINTS) setPointVisible(p.id, !openMap[p.id], !!opts.animate);
      applyColliders(openMap);
      refreshRenderable(openMap);
      updateBadges(state);
      // 2F 가 잠김↔해금으로 바뀌면 지금 보는 층 뷰를 다시 적용한다(2F 그룹·내부 마감·임시 천장·ceil2F 표시)
      const open2F = openMap['floor:2F'];
      if (prevOpen2F !== null && prevOpen2F !== open2F && typeof W.setFloorView === 'function' && W.viewFloor !== undefined) {
        W.setFloorView(W.viewFloor === 2 ? 2 : W.viewFloor);
      }
      prevOpen2F = open2F;
      return openMap;
    },
    /* 1F 단계(1..4) 개방 — 1F 구역 가벽 포인트(s2·s3·s4)만 갱신 */
    applyStage(stage, opts = {}) {
      const base = state || { floors: {}, zones: {}, f1Unlocked: 1 };
      state = { ...base, f1Unlocked: Math.max(1, Math.min(4, Math.round(Number(stage) || 1))) };
      const openMap = {};
      for (const p of EXPANSION_WALL_POINTS) openMap[p.id] = expansionWallOpen(p.id, state);
      for (const id of ['zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4']) setPointVisible(id, !openMap[id], !!opts.animate);
      for (const id of ['zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4']) for (const c of (recs[id] ? recs[id].colliders : [])) c.active = !openMap[id];
      updateBadges(state);
      return openMap;
    },
    /* 층 뷰 전환 — 2F 잠금 시 임시 천장 마감판 표시 */
    setView(code, opts = {}) {
      const locked2F = !!state && !expansionWallOpen('floor:2F', state);
      const tc = tempCeil();
      if (tc) tc.visible = locked2F && !opts.top && code === 0;
    },
    pointVisible(id) { return !!(recs[id] && recs[id].group && recs[id].group.visible); },
    info() {
      const openMap = {};
      for (const p of EXPANSION_WALL_POINTS) openMap[p.id] = state ? expansionWallOpen(p.id, state) : false;
      const points = EXPANSION_WALL_POINTS.map((p) => {
        const rec = recs[p.id];
        let meshes = 0;
        if (rec && rec.group) rec.group.traverse((o) => { if (o.isMesh) meshes++; });
        return { id: p.id, kind: p.kind, name: p.name, open: openMap[p.id], visible: !!(rec && rec.group && rec.group.visible), meshes,
          colliders: rec ? rec.colliders.length : 0, collidersActive: rec ? rec.colliders.filter((c) => c.active !== false).length : 0 };
      });
      const vis1F = points.filter((p) => p.visible && (EXPANSION_WALL_PANELS[p.id] || {}).floor === '1F');
      const tc = tempCeil();
      const mesh1F = vis1F.reduce((n, p) => n + p.meshes, 0) + (badgeMesh && badgeMesh.visible ? 1 : 0) + (tc && tc.visible ? 1 : 0);
      return {
        points, next: state ? expansionNextPoints(state) : [], openMap,
        wallMeshes1F: mesh1F, tempCeilingVisible: !!(tc && tc.visible),
        badgeVisible: !!(badgeMesh && badgeMesh.visible), stageBarrierDrawBefore: 118,
        floorRenderable: { '1F': true, '2F': !!(state && expansionWallOpen('floor:2F', state)), B1: !!(state && expansionWallOpen('floor:B1', state)), B2: !!(state && expansionWallOpen('floor:B2', state)) },
      };
    },
  };
  W.expansionWalls = api;
  W.applyExpansionWalls = api.applyState;
  return api;
}
