/* PR #48 — 1F 스타터룸(LUMIÈRE) 계산대·매대 자유 배치 모드 MVP (2027-01-02)
   · 영업 전(!G.open) 1F에서 B 로 배치 모드 ON/OFF. 계산대(c_bo_lum)·아일랜드 매대(bo_lum_island)를
     겨냥해 클릭/E 로 들고 → 시선 바닥 스냅(0.25m) → R 90° 회전 → 클릭/E 놓기, Esc/우클릭 취소 시 원복.
   · 초록(가능)/빨강(불가) 고스트: 해금 1F 구역 안 + 벽·가구·화분·정문 겹침 0 + 정문 매트(0, 19.6) ↔
     계산대(=손님·캐셔·대기열 자리)·매대(스탠드) 격자 길찾기 열림(nav.blocked[0] 기준 BFS).
   · 이 파일의 순수 함수(스냅·회전·겹침·구역·격자 BFS·세이브 해석)는 THREE 없이 Node 단위 테스트에서 바로 쓴다.
     런타임 시스템(createPlacementSystem)은 game.js 가 만든 ctx(THREE·scene·W·nav·G…)를 받아 동작한다.

   PR #49 — 1F 스타터룸(LUMIÈRE) 카운터 존 vs 매대 설치 구역 분리 (2027-01-02 · 지윤 님 승인: "슈퍼마켓 투게더처럼
   카운터랑 설치구역 나누면 좋을듯" → 바닥 톤/테두리선 구분 + 구역별 배치 제한)
   · 스타터룸 실내 바닥 = x [-17.00, -4.90] · z [4.35, 13.50] (서벽 내면 · 동벽 내면 · 북벽 내면 · 남측 열린 전면).
     - 카운터 존(앞쪽 · z 10.0~13.5 · 12.1m × 3.5m = 42.35㎡): 기본 계산대 c_bo_lum(-10.825, 11.01)·손님 대기열 쪽. 계산대(register) 전용.
     - 설치 구역(안쪽 · z 4.35~10.0 · 12.1m × 5.65m = 68.365㎡): 기본 아일랜드 매대 bo_lum_island(-8.6, 7.42)와 회전·이동 여유. 매대(shelf) 전용.
     두 구역은 경계 z=10.0 에서 맞닿기만 하고 겹침 0(면적 합 = 실내 110.715㎡ 그대로).
   · 평소: 바닥 톤(카운터=차분한 웜 그레이 타일 / 설치 구역=따뜻한 아이보리·샌드) + 얇은 테두리선(황동/브론즈), polygonOffset 으로 z-fighting 0.
   · B 배치 모드에서 유닛을 들면: 허용 구역만 초록 틴트 + 0.25m 격자선(지연 생성), 금지 구역은 붉은 틴트. 구역 밖 후보는 SUBZONE 으로 거절.
   · 구역 밖 저장값(구세이브)은 복원 시 기본 자리(home)로 폴백하고 안내 토스트를 띄운다(resolvePlacementSave report). */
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
  SUBZONE: '허용 구역 밖',
  OVERLAP: '벽·가구와 겹침',
  ANCHOR: '손님·직원 자리 막힘',
  PATH: '통로를 막아 길찾기 끊김',
  FLOOR: '바닥을 조준하세요',
});

/* ================= PR #49 카운터 존 / 매대 설치 구역 (단일 소스) ================= */
export const PLACE_ZONE_SPLIT_Z = 10.0;   // 카운터 존(앞쪽, z>=10) / 설치 구역(안쪽, z<10) 경계
export const PLACE_ZONES = Object.freeze({
  counter: Object.freeze({ id: 'counter', name: '카운터 존', side: '앞쪽', x1: -17.0, x2: -4.9, z1: PLACE_ZONE_SPLIT_Z, z2: 13.5 }),
  display: Object.freeze({ id: 'display', name: '설치 구역', side: '안쪽', x1: -17.0, x2: -4.9, z1: 4.35, z2: PLACE_ZONE_SPLIT_Z }),
});
export const PLACE_SUBZONE = Object.freeze({
  register: Object.freeze({
    kind: 'register', zone: 'counter', name: '카운터 존(앞쪽)',
    label: '계산대는 카운터 존(앞쪽)에 놓을 수 있어요',
    reject: '계산대는 앞쪽 카운터 존에 배치할 수 있어요',
  }),
  shelf: Object.freeze({
    kind: 'shelf', zone: 'display', name: '설치 구역(안쪽)',
    label: '매대는 설치 구역(안쪽)에 놓을 수 있어요',
    reject: '매대는 안쪽 설치 구역에 배치할 수 있어요',
  }),
});
/* 유닛 종류(register/shelf) → 필수 구역 사양(구역 rect 포함). 배치 대상이 아니면 null */
export function subzoneSpecForKind(kind) {
  const s = PLACE_SUBZONE[kind];
  return s ? { ...s, rect: PLACE_ZONES[s.zone] } : null;
}
export function zoneForKind(kind) {
  const s = PLACE_SUBZONE[kind];
  return s ? PLACE_ZONES[s.zone] : null;
}
/* 후보 발자국(x,z,w,d,rot)이 그 유닛의 허용 구역 안에 있는가 */
export function inSubzone(kind, x, z, rot, w, d) {
  const rect = zoneForKind(kind);
  if (!rect) return true;
  return rectInsideRect(footprintAABB(x, z, w, d, rot), rect, PLACE_ZONE_PAD);
}
/* 배치 모드에서 들고 있는 유닛 종류 → 구역별 틴트 상태(순수) — allowed 존은 초록+격자, 나머지는 붉은 틴트 */
export function zoneTintState(heldKind) {
  const s = PLACE_SUBZONE[heldKind];
  if (!s) return { allowed: null, counter: 'normal', display: 'normal' };
  const other = s.zone === 'counter' ? 'display' : 'counter';
  return { allowed: s.zone, [s.zone]: 'allowed', [other]: 'forbidden' };
}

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
            otherAnchors:[{x,z}](다른 배치 대상 자리), door:{x,z},
            [PR #49] subzone:rect(필수 구역 — 계산대=카운터 존 / 매대=설치 구역), subzoneReason:string }
   → { valid, code, reason, rect } */
export function evaluatePlacement(opts) {
  const { unit, x, z, rot, colliders, zones, grid, radius, blocked, anchors = [], otherAnchors = [], door, subzone, subzoneReason } = opts;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 40 || Math.abs(z) > 40) {
    return { valid: false, code: 'BOUNDS', reason: PLACE_REASON.BOUNDS, rect: null };
  }
  const fp = footprintAABB(x, z, unit.w, unit.d, rot);
  if (!(zones || []).some((r) => rectInsideRect(fp, r, PLACE_ZONE_PAD))) {
    return { valid: false, code: 'ZONE', reason: PLACE_REASON.ZONE, rect: fp };
  }
  // PR #49 구역별 배치 제한 — 계산대는 카운터 존(앞쪽), 매대는 설치 구역(안쪽) 안에서만
  if (subzone && !rectInsideRect(fp, subzone, PLACE_ZONE_PAD)) {
    return { valid: false, code: 'SUBZONE', reason: subzoneReason || PLACE_REASON.SUBZONE, rect: fp };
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
   격자로 다시 스냅하면 움직이지 않은 기본 배치도 몇 cm 씩 밀린다(PR #48 자체 검증에서 발견).
   PR #49 — def 에 zone(+w,d)이 있으면 저장값이 그 유닛의 허용 구역 밖일 때 home 으로 폴백하고 report 배열에
   { id, code:'SUBZONE', x, z, rot } 를 남긴다(구세이브 호환 — 기본 배치·기존 유효 저장값은 그대로 유지). */
export function resolvePlacementSave(data, defs, report) {
  const out = {};
  const saved = (data && typeof data === 'object' && data.units && typeof data.units === 'object') ? data.units : null;
  for (const def of defs) {
    const home = def.home || { x: 0, z: 0, rot: 0 };
    let t = { x: home.x, z: home.z, rot: normalizeRot(home.rot || 0) };
    const rec = saved ? saved[def.id] : null;
    if (rec && typeof rec === 'object') {
      const x = Number(rec.x), z = Number(rec.z);
      if (Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) < 30 && Math.abs(z) < 40) {
        const rot = normalizeRot(rec.rot);
        if (def.zone && def.w && def.d && !rectInsideRect(footprintAABB(x, z, def.w, def.d, rot), def.zone, PLACE_ZONE_PAD)) {
          if (Array.isArray(report)) report.push({ id: def.id, code: 'SUBZONE', x, z, rot });
        } else {
          t = { x, z, rot };
        }
      }
    }
    out[def.id] = t;
  }
  return out;
}

/* ================= PR #53 매대 추가 구매 · 회수(철거) — 순수 규칙 =================
   · 설치 구역(안쪽 · PLACE_ZONES.display) 안의 빈 자리에만 추가 매대를 구매·설치한다(cash -= price).
   · 회수(철거)하면 추가 매대는 구매가의 70% 를 환급하고, 기본 아일랜드 매대는 환급 없이 철거한다.
   · 가드: 계산대(최소 1개)는 회수 불가(REGISTER) · 마지막 매대 1개는 회수 불가(LAST_UNIT) ·
     진열 상품이 남은 매대는 회수 불가(STOCK) · 잔액 부족(FUNDS) · 영업 중 변경 불가(런타임 canEnter/update). */
export const ADDED_SHELF_REFUND_RATE = 0.7;
export const ADDED_SHELF_PREFIX = 'shelf:add:';
export const DEFAULT_ISLAND_ID = 'shelf:bo_lum_island';
export const DEFAULT_REGISTER_ID = 'reg:c_bo_lum';
export const ADDED_SHELF_CATALOG = Object.freeze({
  stand: Object.freeze({ id: 'stand', name: 'LUMIÈRE 진열 스탠드', short: '진열 스탠드', desc: '1단 6칸 · 핸드크림 자리', price: 15000, w: 1.50, d: 0.62, height: 1.10, slots: 6, tier: 'handcream', itemScale: 1.7, standGap: 0.62 }),
  table: Object.freeze({ id: 'table', name: 'LUMIÈRE 아일랜드 매대', short: '아일랜드 매대', desc: '2줄 8칸 · 클렌저 자리', price: 28000, w: 2.14, d: 1.24, height: 1.05, slots: 8, tier: 'cleanser', itemScale: 1.7, standGap: 0.62 }),
  tier: Object.freeze({ id: 'tier', name: 'LUMIÈRE 2단 진열장', short: '2단 진열장', desc: '2단 10칸 · 향수 자리', price: 36000, w: 1.66, d: 0.66, height: 1.76, slots: 10, tier: 'perfume', itemScale: 1.6, standGap: 0.62 }),
});
export const ADDED_SHELF_LIST = Object.freeze(Object.values(ADDED_SHELF_CATALOG));
export const SHELF_REMOVE_REASON = Object.freeze({
  NOT_FOUND: '겨냥한 매대가 없어요 — 매대를 바라보고 X',
  REGISTER: '계산대는 회수할 수 없어요 — 최소 1개 계산대는 남아야 합니다',
  LAST_UNIT: '마지막 매대는 회수할 수 없어요 — 매대가 최소 1개는 있어야 합니다',
  STOCK: '매대에 진열된 상품이 남아 있어 회수할 수 없어요 — 상품을 먼저 회수하세요',
});
export function shelfStandDist(spec) {
  const d = Number(spec && spec.d) || 0;
  const gap = Number(spec && spec.standGap);
  return d / 2 + (Number.isFinite(gap) ? gap : 0.62);
}
export function addedShelfPrice(type) {
  const spec = ADDED_SHELF_CATALOG[type];
  return spec ? spec.price : 0;
}
export function addedShelfRefund(type) {
  return Math.round(addedShelfPrice(type) * ADDED_SHELF_REFUND_RATE);
}
export function shelfRefund(price, added) {
  if (!added) return 0;
  const p = Number(price) || 0;
  return Math.max(0, Math.round(p * ADDED_SHELF_REFUND_RATE));
}
/* 추가 매대 구매 판정(순수) — 설치 구역·겹침·손님 자리·길찾기·잔액을 한 번에 검사한다.
   codes: OK / UNKNOWN_TYPE / BOUNDS / ZONE / SUBZONE / OVERLAP / ANCHOR / PATH / FUNDS
   opts = { type, money, x, z, rot, colliders, zones, grid, radius, blocked, otherAnchors, door } */
export function evaluateAddedShelfPurchase(opts) {
  const o = opts || {};
  const spec = ADDED_SHELF_CATALOG[o.type];
  if (!spec) return { ok: false, code: 'UNKNOWN_TYPE', reason: '알 수 없는 매대 종류예요', price: 0, refund: 0, rect: null, spec: null, stand: null };
  const rot = normalizeRot(o.rot);
  const yaw = rot * Math.PI / 2;
  const price = spec.price, refund = Math.round(price * ADDED_SHELF_REFUND_RATE);
  const stand = islandStandPoint(o.x, o.z, yaw, shelfStandDist(spec));
  const ev = evaluatePlacement({
    unit: { w: spec.w, d: spec.d }, x: o.x, z: o.z, rot,
    colliders: o.colliders || [], zones: o.zones || [], grid: o.grid, radius: o.radius, blocked: o.blocked,
    anchors: [{ x: stand.x, z: stand.z }], otherAnchors: o.otherAnchors || [], door: o.door,
    subzone: PLACE_ZONES.display, subzoneReason: PLACE_SUBZONE.shelf.reject,
  });
  if (!ev.valid) return { ok: false, code: ev.code, reason: ev.reason, price, refund, rect: ev.rect, spec, stand };
  const money = Number(o.money);
  if (!Number.isFinite(money) || money < price) {
    return { ok: false, code: 'FUNDS', reason: `잔고가 부족합니다 — ${spec.name} ${price.toLocaleString('ko-KR')}원 필요`, price, refund, rect: ev.rect, spec, stand };
  }
  return { ok: true, code: 'OK', reason: '', price, refund, rect: ev.rect, spec, stand };
}
/* 회수(철거) 판정(순수) — target { id, kind, added, type, price, stock, removed } · shelfUnits: 배치 유닛 매대 목록
   → { ok, code, reason, refund, price, stock } */
export function quoteShelfRemoval(target, shelfUnits) {
  const none = { ok: false, code: 'NOT_FOUND', reason: SHELF_REMOVE_REASON.NOT_FOUND, refund: 0, price: 0, stock: 0 };
  if (!target) return none;
  if (target.kind === 'register') return { ok: false, code: 'REGISTER', reason: SHELF_REMOVE_REASON.REGISTER, refund: 0, price: 0, stock: 0 };
  if (target.kind !== 'shelf') return none;
  const list = Array.isArray(shelfUnits) ? shelfUnits.filter((s) => s && s.kind === 'shelf' && !s.removed) : [];
  const others = list.filter((s) => s.id !== target.id);
  const price = target.added ? (Number(target.price) || addedShelfPrice(target.type)) : 0;
  if (others.length < 1) return { ok: false, code: 'LAST_UNIT', reason: SHELF_REMOVE_REASON.LAST_UNIT, refund: 0, price, stock: 0 };
  const stock = Math.max(0, Math.floor(Number(target.stock) || 0));
  if (stock > 0) return { ok: false, code: 'STOCK', reason: SHELF_REMOVE_REASON.STOCK, refund: 0, price, stock };
  return { ok: true, code: 'OK', reason: '', refund: shelfRefund(price, !!target.added), price, stock: 0 };
}
/* 세이브에 싣는 추가 매대 상태(순수 — serializeShelves 가 사용) */
export function buildAddedShelvesSave(units) {
  const added = [], removed = [];
  for (const u of (Array.isArray(units) ? units : [])) {
    if (!u) continue;
    if (u.added) added.push({ id: u.id, type: u.type, x: +(+u.x).toFixed(3), z: +(+u.z).toFixed(3), rot: normalizeRot(u.rot) });
    else if (u.removed) removed.push(u.id);
  }
  return { added, removed };
}
/* 세이브의 추가 매대 상태 해석(순수) — 구세이브(필드 없음)는 빈 목록, 깨진 값은 버린다.
   · type 이 카탈로그에 없거나 id 형식/중복/좌표/설치 구역(안쪽) 밖이면 그 항목만 버린다(dropped).
   · removed 는 기본 아일랜드 매대 1개만 인정. 남는 매대가 0개가 되는 removed 는 무시한다(LAST_UNIT 가드). */
export function resolveAddedShelvesSave(data) {
  const out = { added: [], removed: [], dropped: 0 };
  if (!data || typeof data !== 'object') return out;
  const seen = new Set();
  const rawAdded = Array.isArray(data.added) ? data.added : [];
  for (const rec of rawAdded) {
    if (!rec || typeof rec !== 'object') { out.dropped++; continue; }
    const spec = ADDED_SHELF_CATALOG[rec.type];
    const id = (typeof rec.id === 'string' && rec.id.startsWith(ADDED_SHELF_PREFIX) && rec.id.length <= 48) ? rec.id : null;
    const x = Number(rec.x), z = Number(rec.z), rot = normalizeRot(rec.rot);
    if (!spec || !id || seen.has(id) || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 30 || Math.abs(z) > 40) { out.dropped++; continue; }
    if (!rectInsideRect(footprintAABB(x, z, spec.w, spec.d, rot), PLACE_ZONES.display, PLACE_ZONE_PAD)) { out.dropped++; continue; }
    seen.add(id);
    out.added.push({ id, type: rec.type, x, z, rot });
  }
  const rawRemoved = Array.isArray(data.removed) ? data.removed : [];
  for (const id of rawRemoved) if (id === DEFAULT_ISLAND_ID && !out.removed.includes(id)) out.removed.push(id);
  if (out.removed.length && out.added.length < 1) out.removed = [];   // 매대 0개 상태 금지
  return out;
}

/* ================= 런타임 시스템 ================= */
export function createPlacementSystem(ctx) {
  const { THREE, scene, W, G, player, camera, nav } = ctx;
  const state = {
    active: false, held: null, rot: 0, aim: null, buying: null,
    preview: { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false },
    snapshot: null, baseline: null, ghost: null, units: null,
    zones: null, zoneState: null, restoreFallbacks: [],
  };
  const raycaster = new THREE.Raycaster();
  const CENTER = new THREE.Vector2(0, 0);
  const _v3 = new THREE.Vector3();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ctx.floorY(0));

  /* ---------- 유닛 구성(W 실측) ---------- */
  let _proxyMat = null;
  function proxyMat() {
    if (!_proxyMat) _proxyMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    return _proxyMat;
  }
  function makeProxy(unit) {
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(unit.w, unit.height, unit.d), proxyMat());
    proxy.name = 'place-proxy:' + unit.id;
    proxy.userData = { placementProxy: unit.id };
    scene.add(proxy);
    unit.proxy = proxy;
    proxy.position.set(unit.x, (unit.y0 || 0) + unit.height / 2, unit.z);
    proxy.rotation.y = unit.baseYaw || 0;
    return proxy;
  }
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
        added: false, removed: false, type: null, price: 0,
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
        added: false, removed: false, type: null, price: 0,
        colliders: [col], shelf, booth, rig,
        standDist: Math.hypot(shelf.stand.x - wp.x, shelf.stand.z - wp.z),
      });
    }
    // 조준용 보이지 않는 프록시 박스 — 배치 모드에서만 레이캐스트 대상
    for (const u of units) makeProxy(u);
    state.units = units;
    return units;
  }
  function heldUnit() { return state.held ? state.units.find((u) => u.id === state.held) : null; }
  function shelfUnits() { return state.units.filter((u) => u.kind === 'shelf' && !u.removed); }
  function unitQuote(u) {
    return {
      id: u.id, kind: u.kind, added: !!u.added, type: u.type || null, price: Number(u.price) || 0,
      stock: (u.kind === 'shelf' && u.shelf && Array.isArray(u.shelf.items)) ? u.shelf.items.length : 0, removed: !!u.removed,
    };
  }
  function quoteFor(u) { return quoteShelfRemoval(unitQuote(u), shelfUnits()); }
  function removeInteractable(mesh) {
    if (!mesh || !W.interactables) return;
    const i = W.interactables.indexOf(mesh);
    if (i >= 0) W.interactables.splice(i, 1);
  }
  const won = (n) => '₩' + Math.round(Number(n) || 0).toLocaleString('ko-KR');
  function unitAnchors(u) {
    const yaw = u.baseYaw + u.rot * Math.PI / 2;
    if (u.kind === 'register') {
      const a = registerAnchors(u.x, u.z, yaw, u.offsets);
      return [a.customer, a.player, ...a.queue];
    }
    const s = islandStandPoint(u.x, u.z, yaw, u.standDist);
    return [{ x: s.x, z: s.z }];
  }

  /* ---------- PR #49 카운터 존 / 설치 구역 바닥 오버레이 + 배치모드 격자(지연 생성) ----------
     · 상시: 구역당 fill 1메시(바닥 톤 + 1m 타일 이음) + border 1메시(4각 합친 테두리 프레임) = 2메시.
       polygonOffset + depthWrite:false 로 바닥(y=0 · 에스컬레이터 덮개 0.004 · 빛 웅덩이 0.02)과 z-fighting 0.
     · B 모드에서 유닛을 들었을 때만: 허용 구역 fill 색을 초록으로 + 0.25m 격자 LineSegments(그 구역만 지연 생성),
       금지 구역 fill 색을 붉은 틴트로. 유닛을 놓거나 취소하면 두 구역 모두 평소 톤으로 원복. */
  const ZONE_LOOK = {
    fill: { counter: 0x4d463f, display: 0xf2e0bd },              // 평소: 차분한 웜 그레이 / 따뜻한 아이보리·샌드
    tint: { allowed: 0x3ecf85, forbidden: 0xd84a3c },            // 배치 모드: 허용 초록 / 금지 붉은 틴트
    alphaMul: { normal: 1, allowed: 1.05, forbidden: 1.3 },
    border: { counter: 0xc9a45c, display: 0x9c7a4a },            // 무광 황동 / 브론즈
    borderW: 0.06,
  };
  function zoneTileTexture(baseA, seamA, w, d, tile = 1.0) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = `rgba(255,255,255,${baseA})`;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = `rgba(255,255,255,${seamA})`;
    const t = 3;
    g.fillRect(0, 0, 128, t); g.fillRect(0, 128 - t, 128, t);
    g.fillRect(0, 0, t, 128); g.fillRect(128 - t, 0, t, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / tile, d / tile);
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  function zoneFrameGeometry(r, t, y) {
    const q = [
      [r.x1, r.z1, r.x2, r.z1 + t], [r.x1, r.z2 - t, r.x2, r.z2],
      [r.x1, r.z1 + t, r.x1 + t, r.z2 - t], [r.x2 - t, r.z1 + t, r.x2, r.z2 - t],
    ];
    const v = [];
    for (const [x1, z1, x2, z2] of q) v.push(x1, y, z1, x2, y, z1, x2, y, z2, x1, y, z1, x2, y, z2, x1, y, z2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return geo;
  }
  function zoneGrid(id) {
    const z = ensureZones();
    if (z.grids[id]) return z.grids[id];
    const r = PLACE_ZONES[id];
    const y = ctx.floorY(0) + 0.014;
    const p = [];
    const step = PLACE_GRID;
    for (let x = Math.ceil((r.x1 + 1e-6) / step) * step; x <= r.x2 + 1e-6; x += step) p.push(x, y, r.z1, x, y, r.z2);
    for (let zz = Math.ceil((r.z1 + 1e-6) / step) * step; zz <= r.z2 + 1e-6; zz += step) p.push(r.x1, y, zz, r.x2, y, zz);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x9cf2c0, transparent: true, opacity: 0.55, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.name = 'placement-zone-grid:' + id;
    lines.visible = false;
    lines.renderOrder = 4;
    z.group.add(lines);
    z.grids[id] = lines;
    return lines;
  }
  function ensureZones() {
    if (state.zones) return state.zones;
    const group = new THREE.Group();
    group.name = 'placement-zones';
    // 1F 바닥 그룹에 넣어 층 전환(W.setFloorView)을 그대로 따라가게 한다(1F 보일 때만 표시)
    const host = (W.floorGroups && W.floorGroups['1F']) || scene;
    host.add(group);
    const y0 = ctx.floorY(0);
    const z = { group, fills: {}, borders: {}, grids: {} };
    for (const id of ['counter', 'display']) {
      const r = PLACE_ZONES[id];
      const w = r.x2 - r.x1, d = r.z2 - r.z1;
      const tex = zoneTileTexture(id === 'counter' ? 0.30 : 0.34, id === 'counter' ? 0.55 : 0.26, w, d);
      const mat = new THREE.MeshBasicMaterial({
        map: tex, color: ZONE_LOOK.fill[id], transparent: true, opacity: 1.0, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      fill.name = 'placement-zone-fill:' + id;
      fill.rotation.x = -Math.PI / 2;
      fill.position.set((r.x1 + r.x2) / 2, y0 + 0.008, (r.z1 + r.z2) / 2);
      fill.renderOrder = 1;
      fill.castShadow = false; fill.receiveShadow = false;
      group.add(fill);
      const bmat = new THREE.MeshBasicMaterial({
        color: ZONE_LOOK.border[id], transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      });
      const border = new THREE.Mesh(zoneFrameGeometry(r, ZONE_LOOK.borderW, y0 + 0.011), bmat);
      border.name = 'placement-zone-border:' + id;
      border.renderOrder = 2;
      border.castShadow = false; border.receiveShadow = false;
      group.add(border);
      z.fills[id] = { mesh: fill, mat };
      z.borders[id] = { mesh: border, mat: bmat };
    }
    state.zones = z;
    return z;
  }
  function setZoneVisual() {
    const z = ensureZones();
    const unit = heldUnit();
    const t = zoneTintState(unit ? unit.kind : (state.buying ? 'shelf' : null));
    for (const id of ['counter', 'display']) {
      const st = t[id];
      const mat = z.fills[id].mat;
      mat.color.setHex(st === 'normal' ? ZONE_LOOK.fill[id] : ZONE_LOOK.tint[st]);
      mat.opacity = ZONE_LOOK.alphaMul[st];
      const grid = st === 'allowed' ? zoneGrid(id) : z.grids[id];
      if (grid) grid.visible = st === 'allowed';
    }
    state.zoneState = t;
  }
  function zoneInfo() {
    const z = ensureZones();
    const t = state.zoneState || zoneTintState(null);
    const c = z.fills.counter.mat, d = z.fills.display.mat;
    const area = (r) => +((r.x2 - r.x1) * (r.z2 - r.z1)).toFixed(3);
    return {
      splitZ: PLACE_ZONE_SPLIT_Z,
      zones: {
        counter: { ...PLACE_ZONES.counter, area: area(PLACE_ZONES.counter) },
        display: { ...PLACE_ZONES.display, area: area(PLACE_ZONES.display) },
      },
      subzone: {
        register: { zone: 'counter', label: PLACE_SUBZONE.register.label, reject: PLACE_SUBZONE.register.reject },
        shelf: { zone: 'display', label: PLACE_SUBZONE.shelf.label, reject: PLACE_SUBZONE.shelf.reject },
      },
      visual: {
        group: z.group.name, parent: (z.group.parent && z.group.parent.name) || '',
        tint: { ...t }, heldKind: heldUnit() ? heldUnit().kind : null,
        colors: { counter: c.color.getHexString(), display: d.color.getHexString() },
        opacity: { counter: +c.opacity.toFixed(2), display: +d.opacity.toFixed(2) },
        gridVisible: { counter: !!(z.grids.counter && z.grids.counter.visible), display: !!(z.grids.display && z.grids.display.visible) },
        meshes: z.group.children.length,
        polygonOffset: !!c.polygonOffset && !!d.polygonOffset,
      },
    };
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
      if (unit.added) {
        // PR #53 추가 매대 — 1F 층 그룹에 바로 놓인 리그(월드 좌표) · 상품 슬롯·스탠드·ESL 동기화
        rig.position.set(x, unit.rigY || 0, z);
        rig.rotation.y = yaw;
        rig.updateMatrixWorld(true);
        const st = islandStandPoint(x, z, yaw, unit.standDist);
        shelf.stand.x = st.x; shelf.stand.z = st.z; shelf.stand.yaw = st.yaw;
        for (let i = 0; i < shelf.localSlots.length; i++) {
          const wv = rig.localToWorld(shelf.localSlots[i].clone());
          shelf.slots[i].x = wv.x; shelf.slots[i].y = wv.y; shelf.slots[i].z = wv.z;
        }
      } else {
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
    for (const o of state.units) if (o !== unit && !o.removed) otherAnchors.push(...unitAnchors(o));
    const sub = subzoneSpecForKind(unit.kind);   // PR #49 — 계산대=카운터 존 · 매대=설치 구역만 허용
    return evaluatePlacement({
      unit, x, z, rot, colliders: collidersForMove(unit),
      zones: unlockedStageRects(ctx.getUnlockedStage()),
      grid: navGrid(), radius: nav.radius, blocked: baseline,
      anchors, otherAnchors, door: PLACE_DOOR_MAT,
      subzone: sub ? sub.rect : null, subzoneReason: sub ? sub.reject : undefined,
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
    const hits = raycaster.intersectObjects(units.filter((u) => u.proxy && !u.removed).map((u) => u.proxy), false);
    for (const h of hits) {
      if (h.distance > 7.0) continue;
      const u = units.find((x) => x.proxy === h.object && !x.removed);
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
    state.buying = null;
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
    setZoneVisual();
    const sub = PLACE_SUBZONE[unit.kind];
    ctx.toast(`<b>${unit.label}</b> 들기 — ${sub ? sub.label + ' · ' : ''}바닥을 조준해 <b>클릭/E</b> 놓기 · <b>R</b> 회전 · <b>Esc</b> 취소`, 'info');
  }
  function clearHold() {
    state.held = null; state.snapshot = null; state.baseline = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    if (state.zones) setZoneVisual();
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
    if (state.buying) return commitBuy();
    const u = state.aim || aimUnit();
    if (u) { pickUnit(u); return true; }
    ctx.toast('겨냥한 배치 대상이 없습니다 — 계산대·매대를 바라보고 클릭/E · 추가 매대는 왼쪽 매대 상점에서 고르세요', 'info');
    return false;
  }
  function rotate() {
    if (!state.active || (!state.held && !state.buying)) return false;
    state.rot = (state.rot + 1) % 4;
    update();
    return true;
  }
  function escape() {
    if (!state.active) return false;
    if (state.held) { cancelHold(false); return true; }
    if (state.buying) { cancelBuy(false); return true; }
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
    ctx.rebuildNav();
    state.buying = null;
    state.active = true; state.aim = null; state.held = null;
    setZoneVisual();
    if (ctx.onModeChange) ctx.onModeChange(true);
    ctx.toast('배치 모드 — 계산대 → <b>카운터 존(앞쪽)</b> · 매대 → <b>설치 구역(안쪽)</b> · 겨냥해 <b>클릭/E</b> 들기 · <b>R</b> 회전 · <b>Esc</b> 취소 · <b>B</b> 종료 · 추가 매대는 왼쪽 상점 · <b>X</b> 회수', 'info');
    return true;
  }
  function exit(silent) {
    if (!state.active) return;
    if (state.held) cancelHold(true);
    if (state.buying) cancelBuy(true);
    state.active = false; state.aim = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    if (state.zones) setZoneVisual();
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
    if (!unit) {
      if (state.buying) { updateBuyPreview(); return; }
      state.aim = aimUnit(); return;
    }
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

  /* ---------- PR #53 매대 추가 구매 · 회수(철거) ---------- */
  function noise(name) {
    const a = ctx.audio; if (!a || typeof a[name] !== 'function') return;
    try { a[name](); } catch (e) {}
  }
  function chargeMoney(amount, note) {
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    if (!amt) return 0;
    if (typeof ctx.spendCash === 'function') return Number(ctx.spendCash('shelf_buy', amt, note)) || 0;
    if ((Number(G.money) || 0) < amt) return 0;
    G.money -= amt;
    return amt;
  }
  function refundMoney(amount, note) {
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    if (!amt) return 0;
    if (typeof ctx.gainCash === 'function') return Number(ctx.gainCash('shelf_refund', amt, note)) || 0;
    G.money = (Number(G.money) || 0) + amt;
    return amt;
  }
  function activeFloorColliders() {
    const out = [];
    for (const c of W.colliders) {
      if (c.active === false) continue;
      if (c.floor !== null && c.floor !== undefined && c.floor !== 0) continue;
      out.push(c);
    }
    return out;
  }
  function allOtherAnchors(exceptUnit) {
    const out = [];
    for (const o of state.units) {
      if (!o || o.removed || o === exceptUnit) continue;
      out.push(...unitAnchors(o));
    }
    return out;
  }
  function evaluateNewShelf(type, x, z, rot) {
    return evaluateAddedShelfPurchase({
      type, money: G.money, x, z, rot,
      colliders: activeFloorColliders(),
      zones: unlockedStageRects(ctx.getUnlockedStage()),
      grid: navGrid(), radius: nav.radius, blocked: nav.blocked[0],
      otherAnchors: allOtherAnchors(null), door: PLACE_DOOR_MAT,
    });
  }
  function nextAddedId(type) {
    const used = new Set(state.units.map((u) => u.id));
    let n = 1;
    while (used.has(`${ADDED_SHELF_PREFIX}${type}_${n}`)) n++;
    return `${ADDED_SHELF_PREFIX}${type}_${n}`;
  }
  function registerAddedUnit(spec, id, x, z, rot, built) {
    const r0 = normalizeRot(rot);
    const unit = {
      id, kind: 'shelf', added: true, type: spec.id, price: spec.price,
      label: spec.name, short: spec.short, boothId: 'bo_lum',
      w: spec.w, d: spec.d, height: spec.height, baseYaw: 0, y0: 0, rigY: 0,
      x, z, rot: r0, home: { x, z, rot: r0 },
      colliders: [built.collider], shelf: built.shelf, booth: built.booth, rig: built.rig,
      standDist: shelfStandDist(spec), removed: false,
    };
    makeProxy(unit);
    state.units.push(unit);
    applyUnitTransform(unit, x, z, r0);
    return unit;
  }
  function destroyAddedUnit(unit, silent) {
    if (!unit) return false;
    const i = state.units.indexOf(unit);
    if (i >= 0) state.units.splice(i, 1);
    const sh = unit.shelf;
    try { if (sh && sh.clearItems) sh.clearItems(); } catch (e) { console.warn('[placement] clearItems', e); }
    if (sh) {
      sh.active = false;
      const ws = W.shelves ? W.shelves.indexOf(sh) : -1; if (ws >= 0) W.shelves.splice(ws, 1);
      const bs = (unit.booth && Array.isArray(unit.booth.shelves)) ? unit.booth.shelves.indexOf(sh) : -1; if (bs >= 0) unit.booth.shelves.splice(bs, 1);
      removeInteractable(sh.target);
      if (sh.esl) removeInteractable(sh.esl.hit);
    }
    for (const c of (unit.colliders || [])) {
      c.active = false;
      const ci = W.colliders ? W.colliders.indexOf(c) : -1;
      if (ci >= 0) W.colliders.splice(ci, 1);
    }
    if (unit.rig && unit.rig.parent) unit.rig.parent.remove(unit.rig);
    if (unit.proxy) { try { scene.remove(unit.proxy); } catch (e) {} }
    if (state.aim === unit) state.aim = null;
    if (state.held === unit.id) clearHold();
    return true;
  }
  /* 기본 아일랜드 매대 철거(on=true) / 복구(on=false) — 메시·콜라이더·진열대 목록·상호작용을 함께 토글한다 */
  function applyDefaultRemoval(unit, on) {
    if (!unit || unit.added) return false;
    const sh = unit.shelf, booth = unit.booth;
    if (on) {
      unit.removed = true;
      if (state.held === unit.id) cancelHold(true);
      if (sh) {
        sh.active = false;
        const ws = W.shelves ? W.shelves.indexOf(sh) : -1; if (ws >= 0) W.shelves.splice(ws, 1);
        const bs = (booth && Array.isArray(booth.shelves)) ? booth.shelves.indexOf(sh) : -1; if (bs >= 0) booth.shelves.splice(bs, 1);
        removeInteractable(sh.target);
        if (sh.esl) removeInteractable(sh.esl.hit);
      }
      for (const c of (unit.colliders || [])) c.active = false;
      if (unit.rig) unit.rig.visible = false;
      if (state.aim === unit) state.aim = null;
    } else {
      unit.removed = false;
      if (sh) {
        sh.active = true;
        if (W.shelves && W.shelves.indexOf(sh) < 0) W.shelves.push(sh);
        if (booth && Array.isArray(booth.shelves) && booth.shelves.indexOf(sh) < 0) booth.shelves.push(sh);
        if (W.interactables) {
          if (sh.target && W.interactables.indexOf(sh.target) < 0) W.interactables.push(sh.target);
          if (sh.esl && sh.esl.hit && W.interactables.indexOf(sh.esl.hit) < 0) W.interactables.push(sh.esl.hit);
        }
      }
      for (const c of (unit.colliders || [])) c.active = true;
      if (unit.rig) unit.rig.visible = true;
    }
    return true;
  }
  function updateBuyPreview() {
    const spec = ADDED_SHELF_CATALOG[state.buying];
    if (!spec) { state.buying = null; if (state.ghost) state.ghost.group.visible = false; return; }
    const fp = floorPoint();
    if (!fp) {
      state.preview = { x: 0, z: 0, rot: state.rot, valid: false, reason: PLACE_REASON.FLOOR, code: 'FLOOR', has: false };
      if (state.ghost) state.ghost.group.visible = false;
      return;
    }
    const s = snapToGrid(fp.x, fp.z);
    if (!s) return;
    const rot = normalizeRot(state.rot);
    const ev = evaluateNewShelf(state.buying, s.x, s.z, rot);
    state.preview = { x: s.x, z: s.z, rot, valid: !!ev.ok, reason: ev.reason, code: ev.code, has: true };
    const gh = ensureGhost();
    gh.group.visible = true;
    gh.group.position.set(s.x, 0, s.z);
    gh.group.rotation.y = rot * Math.PI / 2;
    gh.group.scale.set(spec.w, spec.height, spec.d);
    gh.fill.material = ev.ok ? gh.matOk : gh.matBad;
    gh.edges.material = ev.ok ? gh.lineOk : gh.lineBad;
  }
  function startBuy(type) {
    if (!state.active) return false;
    const spec = ADDED_SHELF_CATALOG[type];
    if (!spec) return false;
    if (G.phase !== 'play' || G.open || G.closing || G.lastCall) { ctx.toast('영업 중에는 매대를 바꿀 수 없어요', 'warn'); return false; }
    if (state.held) cancelHold(true);
    state.buying = type;
    state.rot = 0;
    state.aim = null;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    setZoneVisual();
    ctx.toast(`<b>${spec.name}</b> 구매·배치 — 설치 구역(안쪽) 바닥을 조준해 <b>클릭/E</b> 확정 (${won(spec.price)}) · <b>R</b> 회전 · <b>Esc</b> 취소`, 'info');
    return true;
  }
  function cancelBuy(silent) {
    if (!state.buying) return false;
    state.buying = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    if (state.zones) setZoneVisual();
    if (!silent) ctx.toast('매대 구매 취소', 'info');
    return true;
  }
  function commitBuy() {
    if (!state.buying) return false;
    const type = state.buying;
    const spec = ADDED_SHELF_CATALOG[type];
    if (!spec) { cancelBuy(true); return false; }
    if (G.phase !== 'play' || G.open || G.closing || G.lastCall) { cancelBuy(true); ctx.toast('영업 중에는 매대를 살 수 없어요', 'warn'); return false; }
    const pv = state.preview;
    if (!pv.has) { ctx.toast(`설치 구역 바닥을 조준하세요 — ${PLACE_REASON.FLOOR}`, 'warn'); return false; }
    const ev = evaluateNewShelf(type, pv.x, pv.z, pv.rot);
    if (!ev.ok) { ctx.toast(`구매할 수 없어요 — ${ev.reason || '배치 불가'}`, 'warn'); noise('error'); return false; }
    if (typeof ctx.buildShelf !== 'function') { ctx.toast('매대 설치 기능을 쓸 수 없어요', 'warn'); return false; }
    const x = pv.x, z = pv.z, rot = pv.rot;
    // ① 결제 — spendCash 로 원장에 기록되고 실제 차감액이 돌아온다
    const spent = chargeMoney(ev.price, `매대 구매 ${spec.name}`);
    if (spent !== ev.price) { ctx.toast('잔고가 부족합니다', 'warn'); noise('error'); return false; }
    // ② 매대 생성·등록 — 실패하면 결제를 되돌린다
    const id = nextAddedId(type);
    let built = null;
    try { built = ctx.buildShelf(spec, id); } catch (e) { console.warn('[placement] buildShelf', e); built = null; }
    if (!built || !built.shelf || !built.rig || !built.collider) {
      refundMoney(spent, `매대 구매 취소 ${spec.name}`);
      ctx.toast('매대를 설치하지 못해 결제를 되돌렸습니다', 'warn');
      return false;
    }
    registerAddedUnit(spec, id, x, z, rot, built);
    state.buying = null;
    state.aim = null;
    if (state.ghost) state.ghost.group.visible = false;
    state.preview = { x: 0, z: 0, rot: 0, valid: false, reason: '', code: '', has: false };
    if (state.zones) setZoneVisual();
    ctx.rebuildNav();
    if (ctx.markSaveNow) ctx.markSaveNow();
    noise('confirm');
    ctx.toast(`<b>${spec.name}</b> 구매·설치 완료 — ${won(ev.price)} 차감 · 회수 시 ${won(Math.round(ev.price * ADDED_SHELF_REFUND_RATE))} 환급(70%)`, 'ok');
    return true;
  }
  function removeAimed() {
    if (!state.active) { ctx.toast('배치 모드(B)에서만 매대를 회수할 수 있어요', 'warn'); return false; }
    if (G.phase !== 'play' || G.open || G.closing || G.lastCall) { ctx.toast('영업 중에는 매대를 바꿀 수 없어요', 'warn'); return false; }
    if (state.held) { ctx.toast('들고 있는 매대를 먼저 놓거나 Esc로 취소하세요', 'warn'); return false; }
    if (state.buying) cancelBuy(true);
    const u = state.aim || aimUnit();
    if (!u) { ctx.toast(SHELF_REMOVE_REASON.NOT_FOUND, 'info'); return false; }
    const quote = quoteFor(u);
    if (!quote.ok) { ctx.toast(quote.reason, 'warn'); noise('error'); return false; }
    const label = u.label;
    const wasAdded = !!u.added;
    const refundWanted = quote.refund;
    if (wasAdded) destroyAddedUnit(u, false);
    else applyDefaultRemoval(u, true);
    let refund = 0;
    if (refundWanted > 0) refund = refundMoney(refundWanted, `매대 회수 ${label}`);
    state.aim = null;
    ctx.rebuildNav();
    if (ctx.markSaveNow) ctx.markSaveNow();
    noise('pop');
    const tail = refund > 0
      ? ` — 구매가의 70% <b>${won(refund)}</b> 환급`
      : (wasAdded ? '' : ' — 기본 매대 · 환급 없음');
    ctx.toast(`<b>${label}</b> 회수 완료${tail}`, 'ok');
    return true;
  }
  function serializeShelves() {
    ensureUnits();
    return buildAddedShelvesSave(state.units);
  }
  /* 세이브의 추가 매대 상태를 월드에 반영 — 이미 같은 구성이면 재생성하지 않는다(진열 복원 뒤 재호출 안전) */
  function restoreShelves(data) {
    ensureUnits();
    const res = resolveAddedShelvesSave(data);
    const curAdded = state.units.filter((u) => u.added);
    const sameAdded = curAdded.length === res.added.length && res.added.every((r, i) => curAdded[i] && curAdded[i].id === r.id && curAdded[i].type === r.type);
    const curRemoved = state.units.filter((u) => !u.added && u.removed).map((u) => u.id).sort();
    const wantRemoved = res.removed.slice().sort();
    const sameRemoved = curRemoved.length === wantRemoved.length && curRemoved.every((id, i) => id === wantRemoved[i]);
    if (sameAdded && sameRemoved) return { added: curAdded.length, removed: wantRemoved.length, dropped: res.dropped, reused: true };
    if (state.held) cancelHold(true);
    if (state.buying) cancelBuy(true);
    for (const u of [...curAdded]) destroyAddedUnit(u, true);
    for (const u of state.units) if (!u.added && u.removed) applyDefaultRemoval(u, false);
    let created = 0;
    for (const rec of res.added) {
      const spec = ADDED_SHELF_CATALOG[rec.type];
      if (!spec) continue;
      if (typeof ctx.buildShelf !== 'function') { console.warn('[placement] ctx.buildShelf 없음 — 추가 매대 복원 건너뜀'); break; }
      let built = null;
      try { built = ctx.buildShelf(spec, rec.id); } catch (e) { console.warn('[placement] buildShelf restore', e); built = null; }
      if (!built || !built.shelf || !built.rig || !built.collider) continue;
      registerAddedUnit(spec, rec.id, rec.x, rec.z, rec.rot, built);
      created++;
    }
    if (res.removed.includes(DEFAULT_ISLAND_ID)) {
      const isl = state.units.find((u) => u.id === DEFAULT_ISLAND_ID && !u.added);
      if (isl) applyDefaultRemoval(isl, true);
    }
    ctx.rebuildNav();
    return { added: created, removed: res.removed.length, dropped: res.dropped, reused: false };
  }
  function shopCatalog() {
    return ADDED_SHELF_LIST.map((s) => ({ id: s.id, name: s.name, short: s.short, desc: s.desc, price: s.price, slots: s.slots, w: s.w, d: s.d, height: s.height, tier: s.tier, refund: Math.round(s.price * ADDED_SHELF_REFUND_RATE) }));
  }
  function shopState() {
    ensureUnits();
    const aim = (state.aim && !state.aim.removed) ? state.aim : null;
    const quote = aim ? quoteFor(aim) : null;
    return {
      active: state.active, buying: state.buying, money: Number(G.money) || 0,
      aim: aim ? { id: aim.id, label: aim.label, kind: aim.kind, added: !!aim.added } : null,
      quote: quote ? { ok: quote.ok, code: quote.code, refund: quote.refund, price: quote.price, reason: quote.reason } : null,
      added: state.units.filter((u) => u.added).length,
      removed: state.units.filter((u) => !u.added && u.removed).map((u) => u.id),
    };
  }
  function shelvesInfo() {
    ensureUnits();
    return {
      ...shopState(),
      refundRate: ADDED_SHELF_REFUND_RATE,
      catalog: shopCatalog(),
      totalShelves: shelfUnits().length,
      units: state.units.filter((u) => u.kind === 'shelf').map((u) => ({
        id: u.id, added: !!u.added, type: u.type || null, label: u.label, removed: !!u.removed,
        x: +u.x.toFixed(3), z: +u.z.toFixed(3), rot: u.rot, price: Number(u.price) || 0,
        refund: shelfRefund(u.price, !!u.added), stock: u.shelf ? u.shelf.items.length : 0, slots: u.shelf ? u.shelf.max : 0,
        active: !!(u.shelf && u.shelf.active), inWorld: !!(u.shelf && W.shelves && W.shelves.indexOf(u.shelf) >= 0),
        colliderActive: !!(u.colliders && u.colliders[0] && u.colliders[0].active),
      })),
    };
  }
  function evaluateBuyAt(type, x, z, rot) { ensureUnits(); return evaluateNewShelf(type, x, z, rot); }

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
    // PR #53 — 추가 매대·회수 상태를 먼저 월드에 반영(같은 구성이면 재생성 없이 통과)
    restoreShelves(data);
    // PR #49 — 구역 밖 저장값(구세이브)은 그 유닛만 기본 자리(home)로 폴백하고 report 에 남긴다
    const defs = state.units.map((u) => ({ id: u.id, home: u.home, w: u.w, d: u.d, zone: zoneForKind(u.kind) }));
    const fallbacks = [];
    const tr = resolvePlacementSave(data, defs, fallbacks);
    state.restoreFallbacks = fallbacks.map((f) => f.id);
    for (const u of state.units) {
      const t = tr[u.id];
      applyUnitTransform(u, t.x, t.z, t.rot);
      if (u.removed) continue;
      for (const c of u.colliders) c.active = true;
    }
    for (const u of state.units) if (!u.added && u.removed) applyDefaultRemoval(u, true);
    if (fallbacks.length) ctx.toast('<b>배치 구역 변경</b> — 저장된 배치가 새 구역 규칙 밖이라 기본 자리로 되돌렸습니다', 'warn');
    return tr;
  }
  function resetAll(silent, save = true) {
    ensureUnits();
    if (state.held) {
      const unit = heldUnit();
      if (unit) for (const c of unit.colliders) c.active = true;
      clearHold();
    }
    if (state.buying) cancelBuy(true);
    // PR #53 — 기본 배치 초기화: 추가 매대는 전액 환급 후 철거(사용자 직접 초기화일 때만 환급 · 새 게임 리셋 silent 는 환급 없음),
    //   회수했던 기본 매대는 되살리고 기본 유닛을 home 자리로 되돌린다.
    let moved = 0, removedAdded = 0, restoredDefault = 0, refundTotal = 0;
    for (const u of [...state.units.filter((x) => x.added)]) {
      const price = Number(u.price) || 0;
      const label = u.label;
      destroyAddedUnit(u, true);
      removedAdded++;
      if (!silent && price > 0) refundTotal += refundMoney(price, `기본 배치 초기화 ${label}`);
    }
    for (const u of state.units) {
      if (u.added || !u.removed) continue;
      applyDefaultRemoval(u, false);
      restoredDefault++;
    }
    for (const u of state.units) {
      if (u.added) continue;
      if (Math.abs(u.x - u.home.x) > 1e-6 || Math.abs(u.z - u.home.z) > 1e-6 || normalizeRot(u.rot) !== normalizeRot(u.home.rot)) moved++;
      applyUnitTransform(u, u.home.x, u.home.z, u.home.rot);
      for (const c of u.colliders) c.active = true;
    }
    ctx.rebuildNav();
    if (save && ctx.markSaveNow) ctx.markSaveNow();
    const changed = moved + removedAdded + restoredDefault;
    if (!silent) ctx.toast(changed
      ? `<b>기본 배치 초기화</b> — 계산대·매대를 원래 자리로 되돌렸습니다${removedAdded ? ` · 추가 매대 ${removedAdded}개 철거(전액 ${won(refundTotal)} 환급)` : ''}`
      : '이미 기본 배치입니다', changed ? 'ok' : 'info');
    return changed;
  }

  /* ---------- UI 문구 ---------- */
  function hintText() {
    if (state.buying) {
      const spec = ADDED_SHELF_CATALOG[state.buying];
      if (spec) return `매대 구매 · ${spec.name} ${won(spec.price)} · 설치 구역(안쪽) 바닥을 조준해 클릭/E 확정 · R 회전 · Esc 취소 · B 종료`;
    }
    return PLACE_HINT_MAIN;
  }
  function hoverInfo() {
    if (!state.active) return null;
    const unit = heldUnit();
    if (unit) {
      const pv = state.preview;
      const sub = PLACE_SUBZONE[unit.kind];
      const zoneName = sub ? sub.name : '';
      const guide = sub ? sub.label : '';
      if (!pv.has) return { action: '바닥을 조준하세요', note: '초록=가능 · 빨강=불가', hot: false, guide, zone: sub ? sub.zone : null };
      return pv.valid
        ? { action: `${unit.short} 배치 가능`, note: `${zoneName} · 클릭/E 놓기 · R 회전 · Esc 취소`, hot: true, guide, zone: sub ? sub.zone : null }
        : { action: `${unit.short} 배치 불가`, note: pv.reason || '이 자리에는 놓을 수 없어요', hot: false, guide, zone: sub ? sub.zone : null };
    }
    if (state.buying) {
      const spec = ADDED_SHELF_CATALOG[state.buying];
      if (!spec) return null;
      const pv = state.preview;
      const guide = PLACE_SUBZONE.shelf.label;
      const price = won(spec.price);
      if (!pv.has) return { action: `${spec.short} 놓을 곳`, note: `${guide} · ${price} · 클릭/E 확정 · R 회전 · Esc 취소`, hot: false, guide, zone: 'display', buying: spec.id };
      return pv.valid
        ? { action: `${spec.short} 구매·설치 가능`, note: `${price} · 클릭/E 확정 · R 회전 · Esc 취소`, hot: true, guide, zone: 'display', buying: spec.id }
        : { action: `${spec.short} 설치 불가`, note: pv.reason || '이 자리에는 놓을 수 없어요', hot: false, guide, zone: 'display', buying: spec.id, code: pv.code };
    }
    if (state.aim) {
      const u = (typeof state.aim === 'object') ? state.aim : state.units.find((x) => x.id === state.aim);
      if (u && !u.removed) {
        if (u.kind === 'register') return { action: `${u.label} 들기`, note: '클릭/E 들기·이동 · R 회전', hot: true };
        const q = quoteFor(u);
        const note = q.ok
          ? `클릭/E 들기·이동 · X 회수${q.refund > 0 ? ` (환급 ${won(q.refund)})` : ' (기본 매대 · 환급 없음)'}`
          : `클릭/E 들기·이동 · X 회수 불가 — ${q.code === 'STOCK' ? '재고 있음' : q.code === 'LAST_UNIT' ? '마지막 매대' : q.reason}`;
        return { action: `${u.label} 들기`, note, hot: true, remove: { ok: q.ok, code: q.code, refund: q.refund, reason: q.reason } };
      }
    }
    return null;
  }
  function stateInfo() {
    ensureUnits();
    const held = heldUnit();
    const sub = held ? PLACE_SUBZONE[held.kind] : null;
    return {
      active: state.active, held: state.held, rot: state.rot, aim: state.aim && typeof state.aim === 'object' ? state.aim.id : state.aim, buying: state.buying,
      preview: { ...state.preview }, hint: hintText(), hover: hoverInfo(),
      guide: sub ? sub.label : null, heldZone: sub ? sub.zone : null,
      zones: {
        splitZ: PLACE_ZONE_SPLIT_Z,
        counter: { ...PLACE_ZONES.counter }, display: { ...PLACE_ZONES.display },
      },
      restoreFallbacks: state.restoreFallbacks.slice(),
      refundRate: ADDED_SHELF_REFUND_RATE,
      catalog: shopCatalog(),
      added: state.units.filter((u) => u.added).map((u) => ({ id: u.id, type: u.type, label: u.label, x: +u.x.toFixed(3), z: +u.z.toFixed(3), rot: u.rot, price: u.price, refund: shelfRefund(u.price, true), stock: u.shelf ? u.shelf.items.length : 0, slots: u.shelf ? u.shelf.max : 0 })),
      removed: state.units.filter((u) => !u.added && u.removed).map((u) => u.id),
      units: state.units.map((u) => ({
        id: u.id, kind: u.kind, label: u.label, w: +u.w.toFixed(3), d: +u.d.toFixed(3),
        x: +u.x.toFixed(3), z: +u.z.toFixed(3), rot: u.rot, home: { ...u.home },
        added: !!u.added, type: u.type || null, price: Number(u.price) || 0, removed: !!u.removed,
        stock: (u.kind === 'shelf' && u.shelf && Array.isArray(u.shelf.items)) ? u.shelf.items.length : 0,
        collider: u.colliders.map((c) => ({ x1: +c.x1.toFixed(3), x2: +c.x2.toFixed(3), z1: +c.z1.toFixed(3), z2: +c.z2.toFixed(3), active: c.active })),
        anchors: u.removed ? [] : unitAnchors(u).map((a) => ({ x: +a.x.toFixed(2), z: +a.z.toFixed(2) })),
        stand: (u.kind === 'shelf' && !u.removed) ? { x: +u.shelf.stand.x.toFixed(3), z: +u.shelf.stand.z.toFixed(3), yaw: +u.shelf.stand.yaw.toFixed(3) } : null,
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

  /* PR #49 — 생성 직후 구역 바닥 오버레이(평소 톤·테두리선)를 바로 만든다(1F 바닥이 보일 때 함께 보인다) */
  try { setZoneVisual(); } catch (e) { console.warn('[placement] zones', e); }

  return {
    ensureUnits, enter, exit, toggle, update, action, rotate, escape,
    serialize, restore, resetAll, stateInfo, evaluateAt, zoneInfo,
    startBuy, cancelBuy, removeAimed, shopCatalog, shopState, evaluateBuyAt, serializeShelves, restoreShelves, shelvesInfo,
    isActive: () => state.active, hintText, hoverInfo,
    setRotation: (r) => { state.rot = normalizeRot(r); if (state.held || state.buying) update(); return state.rot; },
    cancelHold: (silent) => cancelHold(silent),
    aimNow: () => { state.aim = aimUnit(); return state.aim ? state.aim.id : null; },
  };
}

/* 테스트에서 F1_SPLIT_X 미사용 경고 방지(명품관 동측 경계 상수 재수출) */
export { F1_STAGE_SPLIT_X };
