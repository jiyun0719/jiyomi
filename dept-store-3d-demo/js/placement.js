/* PR #48 — 1F 스타터룸(LUMIÈRE) 계산대·매대 자유 배치 모드 MVP (2027-01-02)
   · 영업 전(!G.open) 1F에서 B 로 배치 모드 ON/OFF. 계산대(c_bo_lum)·아일랜드 매대(bo_lum_island)를
     겨냥해 클릭/E 로 들고 → 시선 바닥 스냅(0.25m) → R 90° 회전 → 클릭/E 놓기, Esc/우클릭 취소 시 원복.
   · 초록(가능)/빨강(불가) 고스트: 해금 1F 구역 안 + 벽·가구·화분·정문 겹침 0 + 정문 매트(0, 19.6) ↔
     계산대(=손님·캐셔·대기열 자리)·매대(스탠드) 격자 길찾기 열림(nav.blocked[0] 기준 BFS).
   · 이 파일의 순수 함수(스냅·회전·겹침·구역·격자 BFS·세이브 해석)는 THREE 없이 Node 단위 테스트에서 바로 쓴다.
     런타임 시스템(createPlacementSystem)은 game.js 가 만든 ctx(THREE·scene·W·nav·G…)를 받아 동작한다. */
import { F1_STAGE_ZONES, F1_STAGE_SPLIT_X } from './layout.js';

export const PLACE_VERSION = 1;
export const PLACE_GRID = 0.25;
export const PLACE_MARGIN = 0.02;      // 콜라이더 겹침 판정 여유(m)
export const PLACE_ZONE_PAD = 0.02;    // 해금 구역 안쪽 여유(m)
export const PLACE_ANCHOR_PAD = 0.15;  // 손님·직원 자리 주변 여유(m)
export const PLACE_REACH_SNAP = 0.75;  // 앵커에서 가장 가까운 도달 칸 허용 거리(m)
export const PLACE_DOOR_MAT = Object.freeze({ x: 0, z: 19.6 });
export const PLACE_HINT_MAIN = '배치 모드 · 클릭/E 들기·놓기 · R 회전 · Esc 취소 · B 종료';
export const PLACE_REASON = Object.freeze({
  BOUNDS: '매장 밖',
  ZONE: '잠긴 구역·매장 밖',
  OVERLAP: '벽·가구와 겹침',
  ANCHOR: '손님·직원 자리 막힘',
  PATH: '통로를 막아 길찾기 끊김',
  FLOOR: '바닥을 조준하세요',
});

/* ================= 순수 기하 ================= */
export function snapToGrid(x, z, step = PLACE_GRID) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x: Math.round(x / step) * step, z: Math.round(z / step) * step };
}
export function normalizeRot(rot) {
  let r = Math.round(Number(rot) || 0) % 4;
  if (r < 0) r += 4;
  return r;
}
/* 회전(90° 단위) 반영 AABB — rot 홀수면 가로·세로가 바뀐다 */
export function footprintAABB(x, z, w, d, rot) {
  const r = normalizeRot(rot);
  const sw = r % 2 === 0 ? w : d;
  const sd = r % 2 === 0 ? d : w;
  return { x1: x - sw / 2, x2: x + sw / 2, z1: z - sd / 2, z2: z + sd / 2, w: sw, d: sd };
}
export function rectsOverlap(a, b, margin = 0) {
  return a.x1 < b.x2 + margin && a.x2 > b.x1 - margin && a.z1 < b.z2 + margin && a.z2 > b.z1 - margin;
}
export function rectInsideRect(inner, outer, pad = 0) {
  return inner.x1 >= outer.x1 + pad && inner.x2 <= outer.x2 - pad && inner.z1 >= outer.z1 + pad && inner.z2 <= outer.z2 - pad;
}
export function pointInRect(r, x, z, pad = 0) {
  return x > r.x1 + pad && x < r.x2 - pad && z > r.z1 + pad && z < r.z2 - pad;
}
export function pointHitsRects(rects, x, z, pad = 0) {
  for (const c of rects) if (x > c.x1 - pad && x < c.x2 + pad && z > c.z1 - pad && z < c.z2 + pad) return true;
  return false;
}
/* 1F 해금 단계(1..4)까지 열린 단계 구역 목록 — 배치 가능 구역(스타터룸/뷰티/명품관) */
export function unlockedStageRects(unlockedStage) {
  const n = Math.max(1, Math.min(4, Math.round(Number(unlockedStage) || 1)));
  const out = [];
  for (let s = 1; s <= n; s++) {
    for (const r of (F1_STAGE_ZONES[s] || [])) out.push({ x1: r.x1, x2: r.x2, z1: r.z1, z2: r.z2, stage: s });
  }
  return out;
}
/* 부스 로컬 → 월드 (yaw 는 Three.js rotation.y 와 같은 부호: local (0,+z) 가 yaw=+90° 에서 +x) */
export function localPoint(x, z, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}
export function worldOffsetToLocal(cx, cz, yaw, px, pz) {
  const dx = px - cx, dz = pz - cz, c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function registerAnchors(x, z, yaw, off) {
  const tf = (o) => localPoint(x, z, yaw, o.x, o.z);
  return {
    player: tf(off.player), customer: tf(off.customer),
    queue: off.queue.map(tf), belt: off.belt.map(tf),
  };
}
export function islandStandPoint(x, z, yaw, dist) {
  const p = localPoint(x, z, yaw, 0, dist);
  return { x: p.x, z: p.z, yaw: yaw + Math.PI };
}

/* ================= 격자 길찾기(순수) — NavWorld.rebuild 와 같은 셀 규칙 ================= */
/* 후보 콜라이더 AABB 를 nav.blocked[0] 사본에 반경(radius)만큼 부풀려 찍는다 */
export function stampRectOnGrid(blocked, grid, rects, radius) {
  const { nx, nz, x1: bx1, z1: bz1, cell } = grid;
  const ix = (x) => Math.floor((x - bx1) / cell);
  const iz = (z) => Math.floor((z - bz1) / cell);
  for (const c of rects) {
    const i0 = Math.max(0, ix(c.x1 - radius) - 1), i1 = Math.min(nx - 1, ix(c.x2 + radius) + 1);
    const j0 = Math.max(0, iz(c.z1 - radius) - 1), j1 = Math.min(nz - 1, iz(c.z2 + radius) + 1);
    for (let j = j0; j <= j1; j++) {
      const z = bz1 + (j + 0.5) * cell;
      if (!(z > c.z1 - radius && z < c.z2 + radius)) continue;
      const row = j * nx;
      for (let i = i0; i <= i1; i++) {
        const x = bx1 + (i + 0.5) * cell;
        if (x > c.x1 - radius && x < c.x2 + radius) blocked[row + i] = 1;
      }
    }
  }
  return blocked;
}
/* (sx,sz) 에서 가장 가까운 열린 칸을 찾아 8방향 BFS(대각선 모서리 막힘 규칙은 A* 와 동일) */
export function floodReach(blocked, grid, sx, sz, maxSearch = 3) {
  const { nx, nz, x1: bx1, z1: bz1, cell } = grid;
  const visited = new Uint8Array(nx * nz);
  const si = Math.floor((sx - bx1) / cell), sj = Math.floor((sz - bz1) / cell);
  let start = -1;
  for (let rad = 0; rad <= maxSearch && start < 0; rad++) {
    let best = -1, bd = 1e9;
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
      const i = si + di, j = sj + dj;
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const idx = j * nx + i;
      if (blocked[idx]) continue;
      const d = Math.hypot(bx1 + (i + 0.5) * cell - sx, bz1 + (j + 0.5) * cell - sz);
      if (d < bd) { bd = d; best = idx; }
    }
    if (best >= 0) start = best;
  }
  if (start < 0) return visited;
  const queue = new Int32Array(nx * nz);
  let qh = 0, qt = 0;
  queue[qt++] = start; visited[start] = 1;
  while (qh < qt) {
    const cur = queue[qh++];
    const j = Math.floor(cur / nx), i = cur % nx;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const nk = b * nx + a;
      if (visited[nk] || blocked[nk]) continue;
      if (di && dj && (blocked[j * nx + a] || blocked[b * nx + i])) continue;   // 모서리 사이 통과 금지
      visited[nk] = 1; queue[qt++] = nk;
    }
  }
  return visited;
}
/* (x,z) 반경 snap 안에 도달 가능한 칸이 하나라도 있는가 */
export function reachableNear(visited, grid, x, z, snap = PLACE_REACH_SNAP) {
  const { nx, nz, x1: bx1, z1: bz1, cell } = grid;
  if (!visited) return false;
  const i0 = Math.max(0, Math.floor((x - snap - bx1) / cell)), i1 = Math.min(nx - 1, Math.floor((x + snap - bx1) / cell));
  const j0 = Math.max(0, Math.floor((z - snap - bz1) / cell)), j1 = Math.min(nz - 1, Math.floor((z + snap - bz1) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!visited[j * nx + i]) continue;
    const cx = bx1 + (i + 0.5) * cell, cz = bz1 + (j + 0.5) * cell;
    if (Math.hypot(cx - x, cz - z) <= snap) return true;
  }
  return false;
}

/* ================= 후보 평가(순수) =================
   opts = { unit:{w,d}, x, z, rot, colliders:[AABB…](이동 대상 자신의 콜라이더 제외), zones:[rect…], grid:{nx,nz,x1,z1,cell},
            radius, blocked:Uint8Array(이동 대상 콜라이더를 뺀 baseline), anchors:[{x,z}](이동 대상 필수 자리),
            otherAnchors:[{x,z}](다른 배치 대상 자리), door:{x,z} }
   → { valid, code, reason, rect } */
export function evaluatePlacement(opts) {
  const { unit, x, z, rot, colliders, zones, grid, radius, blocked, anchors = [], otherAnchors = [], door } = opts;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 40 || Math.abs(z) > 40) {
    return { valid: false, code: 'BOUNDS', reason: PLACE_REASON.BOUNDS, rect: null };
  }
  const fp = footprintAABB(x, z, unit.w, unit.d, rot);
  if (!(zones || []).some((r) => rectInsideRect(fp, r, PLACE_ZONE_PAD))) {
    return { valid: false, code: 'ZONE', reason: PLACE_REASON.ZONE, rect: fp };
  }
  for (const c of (colliders || [])) {
    if (rectsOverlap(fp, c, PLACE_MARGIN)) return { valid: false, code: 'OVERLAP', reason: PLACE_REASON.OVERLAP, rect: fp };
  }
  for (const a of anchors) {
    if (pointHitsRects(colliders || [], a.x, a.z, PLACE_ANCHOR_PAD)) {
      return { valid: false, code: 'ANCHOR', reason: PLACE_REASON.ANCHOR, rect: fp };
    }
  }
  for (const a of otherAnchors) {
    if (pointHitsRects([fp], a.x, a.z, PLACE_ANCHOR_PAD)) {
      return { valid: false, code: 'ANCHOR', reason: PLACE_REASON.ANCHOR, rect: fp };
    }
  }
  if (grid && blocked && door) {
    const gridCopy = blocked.slice();
    stampRectOnGrid(gridCopy, grid, [fp], radius);
    const visited = floodReach(gridCopy, grid, door.x, door.z);
    for (const a of [...anchors, ...otherAnchors]) {
      if (!reachableNear(visited, grid, a.x, a.z, PLACE_REACH_SNAP)) {
        return { valid: false, code: 'PATH', reason: PLACE_REASON.PATH, rect: fp };
      }
    }
  }
  return { valid: true, code: 'OK', reason: '', rect: fp };
}

/* ================= 세이브 해석(순수) =================
   기존 세이브(placement 없음) → 모든 유닛 home(기본 배치) 그대로. 값이 깨졌으면 그 유닛만 home.
   저장값은 반올림 없이 그대로 복원한다 — 기본 배치 좌표(-10.825 등)는 0.25 격자에 딱 맞지 않으므로
   격자로 다시 스냅하면 움직이지 않은 기본 배치도 몇 cm 씩 밀린다(PR #48 자체 검증에서 발견). */
export function resolvePlacementSave(data, defs) {
  const out = {};
  const saved = (data && typeof data === 'object' && data.units && typeof data.units === 'object') ? data.units : null;
  for (const def of defs) {
    const home = def.home || { x: 0, z: 0, rot: 0 };
    let t = { x: home.x, z: home.z, rot: normalizeRot(home.rot || 0) };
    const rec = saved ? saved[def.id] : null;
    if (rec && typeof rec === 'object') {
      const x = Number(rec.x), z = Number(rec.z);
      if (Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) < 30 && Math.abs(z) < 40) {
        t = { x, z, rot: normalizeRot(rec.rot) };
      }
    }
    out[def.id] = t;
  }
  return out;
}

/* ================= 런타임 시스템 ================= */
export function createPlacementSystem(ctx) {
  const { THREE, scene, W, G, player, camera, nav } = ctx;
  const state = {
    active: false, held: null, rot: 0, aim: null,
    preview: { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false },
    snapshot: null, baseline: null, ghost: null, units: null,
  };
  const raycaster = new THREE.Raycaster();
  const CENTER = new THREE.Vector2(0, 0);
  const _v3 = new THREE.Vector3();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ctx.floorY(0));

  /* ---------- 유닛 구성(W 실측) ---------- */
  function ensureUnits() {
    if (state.units) return state.units;
    const units = [];
    const booth = W.booths.find((b) => b.id === 'bo_lum');
    const wreg = W.registers.find((r) => r.def && r.def.id === 'c_bo_lum');
    const shelf = W.shelves.find((s) => s.id === 'bo_lum_island');
    if (booth && wreg) {
      const yaw0 = wreg.group.rotation.y;
      const col = wreg.colliders[0];
      const w = col.x2 - col.x1, d = col.z2 - col.z1;
      const cx = wreg.group.position.x, cz = wreg.group.position.z;
      const m = booth.mod;
      const off = (p) => worldOffsetToLocal(cx, cz, yaw0, p.x, p.z);
      units.push({
        id: 'reg:c_bo_lum', kind: 'register', label: 'LUMIÈRE 계산대', short: '계산대',
        boothId: 'bo_lum', w, d, height: 1.05, baseYaw: yaw0, y0: wreg.group.position.y,
        x: cx, z: cz, rot: 0, home: { x: cx, z: cz, rot: 0 },
        colliders: wreg.colliders.slice(), wreg, booth,
        offsets: { player: off(m.player), customer: off(m.customer), queue: m.queue.map(off), belt: wreg.belt.map(off) },
      });
    }
    if (booth && shelf && booth.island && booth.island.group && booth.island.collider) {
      const rig = booth.island.group, col = booth.island.collider;
      const w = col.x2 - col.x1, d = col.z2 - col.z1;
      booth.group.updateMatrixWorld(true);
      const wp = rig.getWorldPosition(new THREE.Vector3());
      const yaw0 = booth.group.rotation.y + rig.rotation.y;
      units.push({
        id: 'shelf:bo_lum_island', kind: 'shelf', label: 'LUMIÈRE 아일랜드 매대', short: '아일랜드 매대',
        boothId: 'bo_lum', w, d, height: 1.25, baseYaw: yaw0, y0: wp.y,
        x: wp.x, z: wp.z, rot: 0, home: { x: wp.x, z: wp.z, rot: 0 },
        colliders: [col], shelf, booth, rig,
        standDist: Math.hypot(shelf.stand.x - wp.x, shelf.stand.z - wp.z),
      });
    }
    // 조준용 보이지 않는 프록시 박스 — 배치 모드에서만 레이캐스트 대상
    const proxyMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    for (const u of units) {
      const proxy = new THREE.Mesh(new THREE.BoxGeometry(u.w, u.height, u.d), proxyMat);
      proxy.name = 'place-proxy:' + u.id;
      proxy.userData = { placementProxy: u.id };
      scene.add(proxy);
      u.proxy = proxy;
      u.proxy.position.set(u.x, u.y0 + u.height / 2, u.z);
      u.proxy.rotation.y = u.baseYaw;
    }
    state.units = units;
    return units;
  }
  function heldUnit() { return state.held ? state.units.find((u) => u.id === state.held) : null; }
  function unitAnchors(u) {
    const yaw = u.baseYaw + u.rot * Math.PI / 2;
    if (u.kind === 'register') {
      const a = registerAnchors(u.x, u.z, yaw, u.offsets);
      return [a.customer, a.player, ...a.queue];
    }
    const s = islandStandPoint(u.x, u.z, yaw, u.standDist);
    return [{ x: s.x, z: s.z }];
  }

  /* ---------- 유닛 변환 적용(메시·콜라이더·상호작용·대기열·캐셔·상품 슬롯 동시 동기화) ---------- */
  function applyUnitTransform(unit, x, z, rot) {
    rot = normalizeRot(rot);
    unit.x = x; unit.z = z; unit.rot = rot;
    const yaw = unit.baseYaw + rot * Math.PI / 2;
    const fp = footprintAABB(x, z, unit.w, unit.d, rot);
    for (const c of unit.colliders) { c.x1 = fp.x1; c.x2 = fp.x2; c.z1 = fp.z1; c.z2 = fp.z2; }
    if (unit.kind === 'register') {
      const wreg = unit.wreg, def = wreg.def, m = unit.booth.mod;
      wreg.group.position.set(x, unit.y0, z);
      wreg.group.rotation.y = yaw;
      const a = registerAnchors(x, z, yaw, unit.offsets);
      def.cx = x; def.cz = z; def.yaw = yaw; def.faceYaw = yaw + Math.PI;
      def.player = { x: a.player.x, z: a.player.z };
      def.customer = { x: a.customer.x, z: a.customer.z };
      for (let i = 0; i < wreg.belt.length; i++) { wreg.belt[i].x = a.belt[i].x; wreg.belt[i].z = a.belt[i].z; }
      for (let i = 0; i < wreg.queueSlots.length; i++) { wreg.queueSlots[i].x = a.queue[i].x; wreg.queueSlots[i].z = a.queue[i].z; }
      m.counter = { x, z };
      m.cashier = { x: a.player.x, z: a.player.z };
      m.player = { x: a.player.x, z: a.player.z };
      m.customer = { x: a.customer.x, z: a.customer.z };
      const st = G.boothStaff && G.boothStaff['bo_lum'];
      if (st && st.actor) st.actor.home = { x: a.player.x, z: a.player.z };
    } else if (unit.kind === 'shelf') {
      const booth = unit.booth, rig = unit.rig, shelf = unit.shelf;
      booth.group.updateMatrixWorld(true);
      const local = booth.group.worldToLocal(new THREE.Vector3(x, unit.y0, z));
      rig.position.x = local.x; rig.position.z = local.z;
      rig.rotation.y = yaw - booth.group.rotation.y;
      booth.group.updateMatrixWorld(true);
      const st = islandStandPoint(x, z, yaw, unit.standDist);
      shelf.stand.x = st.x; shelf.stand.z = st.z; shelf.stand.yaw = st.yaw;
      for (let i = 0; i < shelf.localSlots.length; i++) {
        const wv = rig.localToWorld(shelf.localSlots[i].clone());
        shelf.slots[i].x = wv.x; shelf.slots[i].y = wv.y; shelf.slots[i].z = wv.z;
      }
    }
    if (unit.proxy) {
      unit.proxy.position.set(x, unit.y0 + unit.height / 2, z);
      unit.proxy.rotation.y = yaw;
    }
  }

  /* ---------- 후보 평가(실제 콜라이더·해금 구역·nav 기준선 사용) ---------- */
  function navGrid() { return { nx: nav.nx, nz: nav.nz, x1: nav.b.x1, z1: nav.b.z1, cell: nav.cell }; }
  function collidersForMove(unit) {
    const own = new Set(unit.colliders);
    const out = [];
    for (const c of W.colliders) {
      if (c.active === false) continue;
      if (own.has(c)) continue;
      if (c.floor !== null && c.floor !== undefined && c.floor !== 0) continue;
      out.push(c);
    }
    return out;
  }
  function evaluate(unit, x, z, rot, baseline) {
    const yaw = unit.baseYaw + normalizeRot(rot) * Math.PI / 2;
    let anchors = [], otherAnchors = [];
    if (unit.kind === 'register') {
      const a = registerAnchors(x, z, yaw, unit.offsets);
      anchors = [a.customer, a.player, ...a.queue];
    } else {
      const s = islandStandPoint(x, z, yaw, unit.standDist);
      anchors = [{ x: s.x, z: s.z }];
    }
    for (const o of state.units) if (o !== unit) otherAnchors.push(...unitAnchors(o));
    return evaluatePlacement({
      unit, x, z, rot, colliders: collidersForMove(unit),
      zones: unlockedStageRects(ctx.getUnlockedStage()),
      grid: navGrid(), radius: nav.radius, blocked: baseline,
      anchors, otherAnchors, door: PLACE_DOOR_MAT,
    });
  }

  /* ---------- 고스트(반투명 박스 + 윤곽선 · 초록/빨강) ---------- */
  function ensureGhost() {
    if (state.ghost) return state.ghost;
    const matOk = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.32, depthWrite: false });
    const matBad = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.36, depthWrite: false });
    const lineOk = new THREE.LineBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.95 });
    const lineBad = new THREE.LineBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.95 });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const group = new THREE.Group();
    group.name = 'placement-ghost';
    const fill = new THREE.Mesh(box, matOk);
    fill.position.y = 0.5;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), lineOk);
    edges.position.y = 0.5;
    fill.renderOrder = 997; edges.renderOrder = 998;
    group.add(fill, edges);
    group.visible = false;
    scene.add(group);
    state.ghost = { group, fill, edges, matOk, matBad, lineOk, lineBad };
    return state.ghost;
  }

  /* ---------- 레이캐스트 ---------- */
  function aimUnit() {
    const units = ensureUnits();
    if (!units.length) return null;
    raycaster.setFromCamera(CENTER, camera);
    raycaster.far = 8.0;
    const hits = raycaster.intersectObjects(units.map((u) => u.proxy).filter(Boolean), false);
    for (const h of hits) {
      if (h.distance > 7.0) continue;
      const u = units.find((x) => x.proxy === h.object);
      if (u) return u;
    }
    return null;
  }
  function floorPoint() {
    raycaster.setFromCamera(CENTER, camera);
    raycaster.far = 80;
    if (!raycaster.ray.intersectPlane(floorPlane, _v3)) return null;
    if (_v3.distanceTo(camera.position) > 16) return null;
    return { x: _v3.x, z: _v3.z };
  }

  /* ---------- 들기 / 놓기 / 취소 ---------- */
  function pickUnit(unit) {
    state.held = unit.id;
    state.rot = unit.rot;
    state.snapshot = { x: unit.x, z: unit.z, rot: unit.rot };
    state.aim = null;
    for (const c of unit.colliders) c.active = false;
    ctx.rebuildNav();
    state.baseline = nav.blocked[0].slice();
    const gh = ensureGhost();
    gh.group.visible = true;
    gh.group.scale.set(unit.w, unit.height, unit.d);
    state.preview = { x: unit.x, z: unit.z, rot: unit.rot, valid: true, reason: '', code: 'OK', has: false };
    ctx.toast(`<b>${unit.label}</b> 들기 — 바닥을 조준해 <b>클릭/E</b> 놓기 · <b>R</b> 회전 · <b>Esc</b> 취소`, 'info');
  }
  function clearHold() {
    state.held = null; state.snapshot = null; state.baseline = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
  }
  function cancelHold(silent) {
    if (!state.held) return false;
    const unit = heldUnit();
    if (unit && state.snapshot) {
      applyUnitTransform(unit, state.snapshot.x, state.snapshot.z, state.snapshot.rot);
      for (const c of unit.colliders) c.active = true;
    }
    clearHold();
    ctx.rebuildNav();
    if (!silent && unit) ctx.toast(`<b>${unit.label}</b> 배치 취소 — 원래 자리로 돌아갔습니다`, 'info');
    return true;
  }
  function commitHold() {
    if (!state.held) return false;
    const unit = heldUnit();
    const pv = state.preview;
    if (!pv.has || !pv.valid) {
      ctx.toast(`여기에 놓을 수 없어요 — ${pv.has ? (pv.reason || '배치 불가') : PLACE_REASON.FLOOR}`, 'warn');
      return false;
    }
    for (const c of unit.colliders) c.active = true;
    clearHold();
    ctx.rebuildNav();
    if (ctx.markSaveNow) ctx.markSaveNow();
    ctx.toast(`<b>${unit.label}</b> 배치 완료 — 새로고침해도 이 자리에 유지됩니다`, 'ok');
    return true;
  }
  function action() {
    if (!state.active) return false;
    if (state.held) return commitHold();
    const u = state.aim || aimUnit();
    if (u) { pickUnit(u); return true; }
    ctx.toast('겨냥한 배치 대상이 없습니다 — 계산대나 아일랜드 매대를 바라보고 클릭/E', 'info');
    return false;
  }
  function rotate() {
    if (!state.active || !state.held) return false;
    state.rot = (state.rot + 1) % 4;
    update();
    return true;
  }
  function escape() {
    if (!state.active) return false;
    if (state.held) { cancelHold(false); return true; }
    exit(false);
    return true;
  }

  /* ---------- 모드 ON/OFF ---------- */
  function canEnter() {
    if (G.phase !== 'play') return false;
    if (G.open || G.closing || G.lastCall) { ctx.toast('영업 마감 후 배치를 바꿀 수 있어요', 'warn'); return false; }
    if (G.holding) { ctx.toast('손에 든 상자를 먼저 내려놓아 주세요', 'warn'); return false; }
    return true;
  }
  function enter() {
    if (state.active) return true;
    if (!canEnter()) return false;
    if (ctx.cancelOtherPlacement) ctx.cancelOtherPlacement();
    ensureUnits();
    state.active = true; state.aim = null; state.held = null;
    if (ctx.onModeChange) ctx.onModeChange(true);
    ctx.toast('배치 모드 — 계산대·아일랜드 매대를 겨냥해 <b>클릭/E</b> 들기 · <b>R</b> 회전 · <b>Esc</b> 취소 · <b>B</b> 종료', 'info');
    return true;
  }
  function exit(silent) {
    if (!state.active) return;
    if (state.held) cancelHold(true);
    state.active = false; state.aim = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    if (ctx.onModeChange) ctx.onModeChange(false);
    if (!silent) ctx.toast('배치 모드 종료', 'info');
  }
  function toggle() { if (state.active) exit(false); else enter(); return state.active; }

  /* ---------- 프레임 갱신 ---------- */
  function update() {
    if (!state.active) return;
    if (G.phase !== 'play' || G.open || G.closing || G.lastCall) { exit(true); return; }
    ensureUnits();
    const unit = heldUnit();
    if (!unit) { state.aim = aimUnit(); return; }
    const fp = floorPoint();
    if (!fp) {
      state.preview = { x: 0, z: 0, rot: state.rot, valid: false, reason: PLACE_REASON.FLOOR, code: 'FLOOR', has: false };
      if (state.ghost) state.ghost.group.visible = false;
      return;
    }
    const s = snapToGrid(fp.x, fp.z);
    const rot = normalizeRot(state.rot);
    if (!s) return;
    applyUnitTransform(unit, s.x, s.z, rot);
    const ev = evaluate(unit, s.x, s.z, rot, state.baseline);
    state.preview = { x: s.x, z: s.z, rot, valid: ev.valid, reason: ev.reason, code: ev.code, has: true };
    const gh = ensureGhost();
    gh.group.visible = true;
    gh.group.position.set(s.x, unit.y0, s.z);
    gh.group.rotation.y = unit.baseYaw + rot * Math.PI / 2;
    gh.group.scale.set(unit.w, unit.height, unit.d);
    gh.fill.material = ev.valid ? gh.matOk : gh.matBad;
    gh.edges.material = ev.valid ? gh.lineOk : gh.lineBad;
  }

  /* ---------- 저장 / 복원 / 초기화 ---------- */
  function serialize() {
    ensureUnits();
    const units = {};
    for (const u of state.units) units[u.id] = { x: +(+u.x).toFixed(3), z: +(+u.z).toFixed(3), rot: normalizeRot(u.rot) };
    return { v: PLACE_VERSION, units };
  }
  function restore(data) {
    ensureUnits();
    if (state.held) {
      const unit = heldUnit();
      if (unit) for (const c of unit.colliders) c.active = true;
      clearHold();
    }
    const defs = state.units.map((u) => ({ id: u.id, home: u.home }));
    const tr = resolvePlacementSave(data, defs);
    for (const u of state.units) {
      const t = tr[u.id];
      applyUnitTransform(u, t.x, t.z, t.rot);
      for (const c of u.colliders) c.active = true;
    }
    return tr;
  }
  function resetAll(silent, save = true) {
    ensureUnits();
    if (state.held) {
      const unit = heldUnit();
      if (unit) for (const c of unit.colliders) c.active = true;
      clearHold();
    }
    let moved = 0;
    for (const u of state.units) {
      if (Math.abs(u.x - u.home.x) > 1e-6 || Math.abs(u.z - u.home.z) > 1e-6 || normalizeRot(u.rot) !== normalizeRot(u.home.rot)) moved++;
      applyUnitTransform(u, u.home.x, u.home.z, u.home.rot);
      for (const c of u.colliders) c.active = true;
    }
    ctx.rebuildNav();
    if (save && ctx.markSaveNow) ctx.markSaveNow();
    if (!silent) ctx.toast(moved ? '<b>기본 배치 초기화</b> — 계산대·매대를 원래 자리로 되돌렸습니다' : '이미 기본 배치입니다', moved ? 'ok' : 'info');
    return moved;
  }

  /* ---------- UI 문구 ---------- */
  function hintText() { return PLACE_HINT_MAIN; }
  function hoverInfo() {
    if (!state.active) return null;
    const unit = heldUnit();
    if (unit) {
      const pv = state.preview;
      if (!pv.has) return { action: '바닥을 조준하세요', note: '초록=가능 · 빨강=불가', hot: false };
      return pv.valid
        ? { action: `${unit.short} 배치 가능`, note: '클릭/E 놓기 · R 회전 · Esc 취소', hot: true }
        : { action: `${unit.short} 배치 불가`, note: pv.reason || '이 자리에는 놓을 수 없어요', hot: false };
    }
    if (state.aim) {
      const u = state.units.find((x) => x.id === state.aim);
      if (u) return { action: `${u.label} 들기`, note: '클릭/E · R 회전', hot: true };
    }
    return null;
  }
  function stateInfo() {
    ensureUnits();
    return {
      active: state.active, held: state.held, rot: state.rot, aim: state.aim,
      preview: { ...state.preview }, hint: hintText(), hover: hoverInfo(),
      units: state.units.map((u) => ({
        id: u.id, kind: u.kind, label: u.label, w: +u.w.toFixed(3), d: +u.d.toFixed(3),
        x: +u.x.toFixed(3), z: +u.z.toFixed(3), rot: u.rot, home: { ...u.home },
        collider: u.colliders.map((c) => ({ x1: +c.x1.toFixed(3), x2: +c.x2.toFixed(3), z1: +c.z1.toFixed(3), z2: +c.z2.toFixed(3), active: c.active })),
        anchors: unitAnchors(u).map((a) => ({ x: +a.x.toFixed(2), z: +a.z.toFixed(2) })),
        stand: u.kind === 'shelf' ? { x: +u.shelf.stand.x.toFixed(3), z: +u.shelf.stand.z.toFixed(3), yaw: +u.shelf.stand.yaw.toFixed(3) } : null,
      })),
    };
  }
  /* 디버그·테스트용 — 좌표 평가(현재 배치 기준선 없이 콜라이더·구역만으로 미리보기) */
  function evaluateAt(x, z, rot, unitId) {
    ensureUnits();
    const unit = state.units.find((u) => u.id === unitId) || state.units[0];
    if (!unit) return null;
    let baseline = state.baseline;
    if (!baseline || state.held !== unit.id) {
      // 유닛 콜라이더를 잠시 끄고 기준선 캡처 후 원복
      const prev = unit.colliders.map((c) => c.active);
      for (const c of unit.colliders) c.active = false;
      ctx.rebuildNav();
      baseline = nav.blocked[0].slice();
      unit.colliders.forEach((c, i) => { c.active = prev[i]; });
      ctx.rebuildNav();
    }
    return evaluate(unit, x, z, rot, baseline);
  }

  return {
    ensureUnits, enter, exit, toggle, update, action, rotate, escape,
    serialize, restore, resetAll, stateInfo, evaluateAt,
    isActive: () => state.active, hintText, hoverInfo,
    setRotation: (r) => { state.rot = normalizeRot(r); if (state.held) update(); return state.rot; },
    cancelHold: (silent) => cancelHold(silent),
    aimNow: () => { state.aim = aimUnit(); return state.aim ? state.aim.id : null; },
  };
}

/* 테스트에서 F1_SPLIT_X 미사용 경고 방지(명품관 동측 경계 상수 재수출) */
export { F1_STAGE_SPLIT_X };
