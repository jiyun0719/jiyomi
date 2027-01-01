// MGD-WAREHOUSE-001 Phase 1 — 창고·하역장·매장 미니 재고함 순수 데이터 모듈.
//   · THREE·DOM 의존 없음 → Node 단위 테스트가 그대로 import 한다 (렌더는 warehouse_world.js).
//   · delivery_box: 발주 상자는 부스 창고 직행이 아니라 층별 공용 창고(= Phase 1 은 1F 서측 하역장)에 도착한다.
//       1F 하역장은 야외 데크 윗면 surfaceY = 0.16m(loading_pallet 데크 상면 0.160m 기준)에 놓인다.
//   · 상태 구조: depots[층 코드].slots[슬롯] = delivery_box | null, recycle { count, pending }.
//     G.boxes(부스 랙·바닥 상자)와 분리한다 — 섞으면 진열 직원(stocker)이 공용 창고 상자를 집어 가기 때문(Claude #255).
//   · 구세이브 호환: warehouse 필드가 없는 세이브는 createWarehouseState() 기본값으로 시작한다(유실 0).
import { FLOOR_DEPOTS, DEPOT_FLOORS, depotDef, depotSlotWorld, LOADING_DOCK, inLoadingDockWalk, surfaceY } from './layout.js';

export const WAREHOUSE_VERSION = 1;
export const DELIVERY_BOX_TYPE = 'delivery_box';
export const MINI_STOCK_DEFAULT_CAP = 6;

export { FLOOR_DEPOTS, DEPOT_FLOORS, depotDef, depotSlotWorld, LOADING_DOCK };

function emptySlots(def) { return new Array(def.capacity).fill(null); }

/* 새 창고 상태 — 모든 층 공용 창고 슬롯은 비어 있고 압축함 카운터 0 (구세이브 기본값과 동일). */
export function createWarehouseState() {
  const depots = {};
  for (const f of DEPOT_FLOORS) depots[f] = emptySlots(depotDef(f));
  return { v: WAREHOUSE_VERSION, seq: 0, depots, recycle: { count: 0, pending: 0 }, directShip: {} };
}

function cleanRecord(r, state) {
  if (!r || typeof r !== 'object') return null;
  const pid = typeof r.productId === 'string' ? r.productId : '';
  const units = Math.floor(Number(r.units));
  if (!pid || !(units > 0)) return null;
  let id = typeof r.id === 'string' && r.id ? r.id : '';
  if (!id) id = `wbox:${++state.seq}`;
  const m = /^wbox:(\d+)$/.exec(id);
  if (m) state.seq = Math.max(state.seq, Number(m[1]) || 0);
  return {
    id, productId: pid, units,
    txId: (typeof r.txId === 'string' && r.txId) ? r.txId : null,
    boothId: (typeof r.boothId === 'string' && r.boothId) ? r.boothId : null,
    day: Math.max(0, Math.floor(Number(r.day) || 0)),
  };
}

/* 구세이브·손상 데이터 정규화. 어떤 경우에도 상자를 버리지 않는다 —
   슬롯 용량 밖으로 밀린 기록은 state.spill 로 돌려주어 호출부(game.js applySave)가 overflow 로 보관한다. */
export function normalizeWarehouseState(raw) {
  const st = createWarehouseState();
  st.spill = [];
  if (!raw || typeof raw !== 'object') return st;
  st.seq = Math.max(0, Math.floor(Number(raw.seq) || 0));
  if (raw.recycle && typeof raw.recycle === 'object') {
    st.recycle.count = Math.max(0, Math.floor(Number(raw.recycle.count) || 0));
    st.recycle.pending = Math.max(0, Math.floor(Number(raw.recycle.pending) || 0));
  }
  if (raw.directShip && typeof raw.directShip === 'object') {
    for (const f of DEPOT_FLOORS) if (raw.directShip[f]) st.directShip[f] = true;
  }
  const rd = (raw.depots && typeof raw.depots === 'object') ? raw.depots : {};
  const seen = new Set();
  for (const f of DEPOT_FLOORS) {
    const def = depotDef(f);
    let arr = rd[f];
    if (arr === undefined) arr = rd[def.floorId];
    if (arr && !Array.isArray(arr) && Array.isArray(arr.slots)) arr = arr.slots;
    if (!Array.isArray(arr)) continue;
    for (let i = 0; i < arr.length; i++) {
      const rec = cleanRecord(arr[i], st);
      if (!rec) continue;
      if (seen.has(rec.id)) rec.id = `wbox:${++st.seq}`;
      seen.add(rec.id);
      if (i < def.capacity && !st.depots[f][i]) st.depots[f][i] = rec;
      else st.spill.push({ floor: f, record: rec });
    }
  }
  // 슬롯이 중간에 비어 있으면 앞으로 당기지 않는다 — 원래 슬롯 위치 보존(저장 왕복 안정)
  return st;
}
export function restoreWarehouse(raw) { return normalizeWarehouseState(raw); }

/* 저장 직렬화 — 층별 floorId 키('1F'·'2F'·'B1'…)의 슬롯 배열. 선택 필드(warehouse)로만 저장해 SAVE_VERSION=2 유지. */
export function serializeWarehouse(state) {
  const s = normalizeWarehouseState(state);
  const depots = {};
  for (const f of DEPOT_FLOORS) {
    depots[depotDef(f).floorId] = s.depots[f].map((r) => (r ? { id: r.id, productId: r.productId, units: r.units, txId: r.txId, boothId: r.boothId, day: r.day } : null));
  }
  return { v: WAREHOUSE_VERSION, seq: s.seq, depots, recycle: { count: s.recycle.count, pending: s.recycle.pending }, directShip: { ...(s.directShip || {}) } };
}

function withWorld(rec, floor, slot) {
  const def = depotDef(floor);
  const p = depotSlotWorld(floor, slot);
  return { ...rec, type: DELIVERY_BOX_TYPE, floor: def.floor, floorId: def.floorId, slot, surfaceY: def.surfaceY, x: p.x, y: p.y, z: p.z };
}

/* 모든 층 공용 창고의 delivery_box 목록(월드 좌표·surfaceY 포함) — 렌더러·상호작용·집계 공용. */
export function listDeliveryBoxes(state) {
  const out = [];
  if (!state || !state.depots) return out;
  for (const f of DEPOT_FLOORS) {
    const def = depotDef(f);
    const arr = state.depots[f] || [];
    for (let i = 0; i < def.capacity; i++) if (arr[i]) out.push(withWorld(arr[i], f, i));
  }
  return out;
}

export function findDeliveryBox(state, boxId) {
  if (!state || !state.depots || !boxId) return null;
  for (const f of DEPOT_FLOORS) {
    const arr = state.depots[f] || [];
    for (let i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === boxId) return { floor: f, slot: i, rec: arr[i] };
  }
  return null;
}

/* 입고 상자 도착 — 해당 층 공용 창고의 첫 빈 슬롯에 delivery_box 를 놓는다.
   가득 차면 { ok:false, reason:'depot_full' } (호출부의 재시도→overflow 정책이 상품을 보존한다). */
export function placeDeliveryBox(state, floor, box) {
  if (!state || !state.depots) return { ok: false, reason: 'no_state' };
  if (!box || typeof box.productId !== 'string' || !(Number(box.units) > 0)) return { ok: false, reason: 'bad_box' };
  const def = depotDef(floor);
  const f = def.floor;
  const slots = state.depots[f] || (state.depots[f] = emptySlots(def));
  let idx = -1;
  for (let i = 0; i < def.capacity; i++) if (!slots[i]) { idx = i; break; }
  if (idx < 0) return { ok: false, reason: 'depot_full', floor: f, capacity: def.capacity };
  const rec = {
    id: `wbox:${++state.seq}`,
    productId: box.productId,
    units: Math.floor(Number(box.units)),
    txId: (typeof box.txId === 'string' && box.txId) ? box.txId : null,
    boothId: (typeof box.boothId === 'string' && box.boothId) ? box.boothId : null,
    day: Math.max(0, Math.floor(Number(box.day) || 0)),
  };
  slots[idx] = rec;
  return { ok: true, box: withWorld(rec, f, idx), slot: idx, floor: f, depot: def };
}

/* 슬롯에서 상자 꺼내기(플레이어 집기·복원 정리). 없으면 null. */
export function takeDeliveryBox(state, boxId) {
  const loc = findDeliveryBox(state, boxId);
  if (!loc) return null;
  state.depots[loc.floor][loc.slot] = null;
  return withWorld(loc.rec, loc.floor, loc.slot);
}

/* 공용 창고 간 이동(한 번에 원자적 — 대상이 가득 차면 원위치 그대로). 원장 기록은 호출부(game.js)가 Econ.logMove 로 남긴다. */
export function moveBox(state, boxId, toFloor) {
  const loc = findDeliveryBox(state, boxId);
  if (!loc) return { ok: false, reason: 'not_found' };
  const def = depotDef(toFloor);
  if (def.floor === loc.floor) return { ok: true, moved: false, box: withWorld(loc.rec, loc.floor, loc.slot) };
  const dest = state.depots[def.floor] || (state.depots[def.floor] = emptySlots(def));
  let idx = -1;
  for (let i = 0; i < def.capacity; i++) if (!dest[i]) { idx = i; break; }
  if (idx < 0) return { ok: false, reason: 'depot_full', floor: def.floor, capacity: def.capacity };
  const rec = loc.rec;
  dest[idx] = rec;
  state.depots[loc.floor][loc.slot] = null;
  return { ok: true, moved: true, box: withWorld(rec, def.floor, idx), fromFloor: loc.floor, toFloor: def.floor };
}

/* Phase 1 배송 도착지 — 월드·배송이 켜진(activeP1) 공용 창고가 있으면 그 층, 없으면 1F 하역장(dock).
   Phase 2 에서 상위 층 창고 월드와 직배송을 켜면 그 층 슬롯으로 바로 떨어진다. */
export function arrivalDepotFloor(boothFloor) {
  const d = depotDef(boothFloor);
  return (d && d.activeP1) ? d.floor : 0;
}

/* 빈 박스 재활용 압축함 — pending(수거 대기)·count(누적 압축). 수거 카운터 기반만 마련(경제 수치는 임의 확정 금지). */
export function recycleEmptyAdd(state, n = 1) {
  if (!state || !state.recycle) return 0;
  const cur = Math.max(0, state.recycle.pending | 0);
  if (!(n > 0)) return cur;
  state.recycle.pending = cur + Math.floor(n);
  return state.recycle.pending;
}
export function compactEmptyBoxes(state) {
  if (!state || !state.recycle) return { compacted: 0, total: 0, pending: 0 };
  const n = Math.max(0, state.recycle.pending | 0);
  state.recycle.pending = 0;
  state.recycle.count = Math.max(0, state.recycle.count | 0) + n;
  return { compacted: n, total: state.recycle.count, pending: 0 };
}

/* 매장별 미니 재고함 — 부스 랙(6칸, GPT 기준 2/4/6 중 대형)이 곧 미니 재고함이다. 상태는 랙에서 파생한다. */
export function miniStockCapacity(booth) {
  const n = booth && booth.rack && Array.isArray(booth.rack.slots) ? booth.rack.slots.length : 0;
  return n > 0 ? n : MINI_STOCK_DEFAULT_CAP;
}
export function miniStockSummary(booth) {
  const cap = miniStockCapacity(booth);
  const boxes = (booth && booth.rack && Array.isArray(booth.rack.boxes)) ? booth.rack.boxes : [];
  const items = {};
  let units = 0;
  for (const b of boxes) {
    const u = Math.max(0, b.units | 0);
    units += u;
    if (b.productId) items[b.productId] = (items[b.productId] || 0) + u;
  }
  return {
    id: booth ? booth.id : null,
    floor: booth && booth.floor !== undefined ? booth.floor : 0,
    capacity: cap, boxes: boxes.length, freeSlots: Math.max(0, cap - boxes.length), units, items,
  };
}
export function miniStockAll(booths) {
  return (booths || []).filter((b) => b && b.rack).map(miniStockSummary);
}

/* 바닥 상자 높이 보정용 — 1F 하역장 데크 위면 0.16m, 그 밖은 layout.surfaceY(층 높이·램프). P2: 비1F 높이 0 결함 수정과 같은 출처. */
export function boxSpawnY(x, z, floor) {
  const f = (floor === null || floor === undefined) ? 0 : floor;
  if (f === 0 && inLoadingDockWalk(x, z)) return LOADING_DOCK.surfaceY;
  return surfaceY(x, z, f);
}

/* QA·요약 — 층별 슬롯 사용량·박스 목록·압축함·미니 재고함. */
export function warehouseSummary(state, opts = {}) {
  const boxes = listDeliveryBoxes(state);
  const depots = {};
  for (const f of DEPOT_FLOORS) {
    const def = depotDef(f);
    const slots = (state && state.depots && state.depots[f]) || [];
    depots[def.floorId] = {
      floor: f, id: def.id, kind: def.kind, capacity: def.capacity, used: slots.filter(Boolean).length,
      surfaceY: def.surfaceY, activeP1: !!def.activeP1, center: { x: def.cx, z: def.cz },
      boxes: boxes.filter((b) => b.floor === f).map((b) => ({ id: b.id, slot: b.slot, productId: b.productId, units: b.units, x: b.x, y: b.y, z: b.z })),
    };
  }
  const recycle = state && state.recycle ? { ...state.recycle } : { count: 0, pending: 0 };
  return {
    v: state ? state.v : WAREHOUSE_VERSION,
    totalBoxes: boxes.length,
    totalUnits: boxes.reduce((s, b) => s + b.units, 0),
    depots, recycle,
    miniStock: opts.booths ? miniStockAll(opts.booths) : [],
    boxes,
  };
}
