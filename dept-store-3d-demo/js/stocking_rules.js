// B1 직접 채우기(Supermarket Together식 72칸 곤돌라) 순수 규칙 모듈 — THREE/DOM 의존 없음.
// store.js(곤돌라 진열대 객체) · game.js(채우기/회수/저장복원) · 단위 테스트가 함께 쓰는 단일 출처.
//
// · bo_grocer 앞 장식용 냉장 진열대 자리(chillerIsland 콜라이더 그대로)에 남향 1면 오픈 곤돌라.
// · 3단 × 8면 × 깊이 3 = 72개. 기존 진열대 인터페이스(slotPid 24칸)는 그대로 두고,
//   면(칸)마다 지정 상품 plan[24] 과 깊이 3칸 스택을 둔다.
// · 판매는 앞줄(깊이 0)부터, 채우기는 칸 맨 뒤(깊이 count)에 쌓는다 → 칸 안은 항상 앞에서부터 빈틈없이 찬다.

export const GONDOLA_PRODUCTS = Object.freeze(['eggs', 'milk', 'cheese', 'yogurt', 'butter']);

export const GONDOLA = Object.freeze({
  id: 'bo_grocer_gondola',
  boothId: 'bo_grocer',
  brand: 'grocer',
  zone: 'b1',
  floor: -1,
  tiers: 3,
  faces: 8,
  depth: 3,
  capacity: 72,                                   // 3 × 8 × 3
  // 곤돌라 footprint(월드 m) — 기존 chillerIsland 콜라이더(x -0.45..2.75 · z -15.45..-14.55)와 같은 자리
  cx: 1.15, cz: -15.0, width: 3.2, footprintZ: 0.9,
  // 3단 선반 판 윗면 높이(층 바닥 기준 m)
  tierY: Object.freeze([0.40, 0.86, 1.32]),
  // 8면 가로 중심(월드 x) — footprint 안쪽에 균등 배치
  colX: Object.freeze([-0.18, 0.20, 0.58, 0.96, 1.34, 1.72, 2.10, 2.48]),
  // 깊이 3줄(월드 z) — 0 = 앞줄(손님 쪽 +z) → 2 = 뒷줄
  rowZ: Object.freeze([-14.72, -14.98, -15.24]),
  // 손님·직원이 서는 자리(곤돌라 남쪽 정면 중앙, 콜라이더 밖) — yaw π = 북쪽(곤돌라)을 바라봄
  stand: Object.freeze({ x: 1.15, z: -13.80, yaw: Math.PI }),
  // 상품별 진열 배율(칸 폭 0.38 · 단 간격 0.46 안에 들어가고 눈에 잘 띄는 크기)
  // 2027-01-01 고메이494 리뉴얼 — 유제품 과노출·과대 톤다운: milk 1.6→1.35 · yogurt 2.0→1.7 · butter 2.2→1.9
  itemScale: Object.freeze({ eggs: 1.25, milk: 1.35, cheese: 1.2, yogurt: 1.7, butter: 1.9 }),
  // 면별 지정 상품 plan[24] — 인덱스 = tier(0=아래·1=가운데·2=위) * 8 + face(서→동)
  plan: Object.freeze([
    // 0단(아래): 달걀·우유·치즈·버터
    'eggs', 'eggs', 'milk', 'milk', 'cheese', 'cheese', 'butter', 'butter',
    // 1단(가운데): 우유·달걀·치즈·요거트·버터
    'milk', 'milk', 'eggs', 'cheese', 'yogurt', 'yogurt', 'butter', 'yogurt',
    // 2단(위): 요거트·버터·우유·달걀·치즈
    'yogurt', 'yogurt', 'butter', 'butter', 'milk', 'milk', 'eggs', 'cheese',
  ]),
});

export const GONDOLA_SLOTS = GONDOLA.plan.length;   // 24면
export const GONDOLA_CAP = GONDOLA.capacity;        // 72개

/* 24칸 스택 초기화 — 각 칸은 [pid, ...] (앞줄 → 뒷줄 순서, 길이 0..depth) */
export function createStacks() {
  return Array.from({ length: GONDOLA_SLOTS }, () => []);
}

export function colRoom(stacks, col) {
  const c = stacks[col];
  return c ? GONDOLA.depth - c.length : 0;
}

export function freeForPid(stacks, pid) {
  let n = 0;
  for (let i = 0; i < stacks.length; i++) if (GONDOLA.plan[i] === pid) n += GONDOLA.depth - stacks[i].length;
  return n;
}

export function totalFree(stacks) {
  let n = 0;
  for (let i = 0; i < stacks.length; i++) n += GONDOLA.depth - stacks[i].length;
  return n;
}

export function totalUnits(stacks) {
  let n = 0;
  for (const c of stacks) n += c.length;
  return n;
}

/* 한 칸에 1개 넣기.
   · 칸의 지정 상품(plan[col])과 다른 상품이면 거절 — 기존 진열은 절대 건드리지 않는다(wrong-product).
   · 칸이 이미 depth(3)개로 가득 차도 거절(full).
   · 넣는 자리는 칸 맨 뒤(깊이 = 현재 개수) → 손님은 앞줄(깊이 0)부터 집어 간다. */
export function stockAt(stacks, col, pid) {
  if (!pid) return { ok: false, reason: 'no-pid' };
  if (col < 0 || col >= stacks.length) return { ok: false, reason: 'bad-col' };
  if (GONDOLA.plan[col] !== pid) return { ok: false, reason: 'wrong-product' };
  const c = stacks[col];
  if (c.length >= GONDOLA.depth) return { ok: false, reason: 'full' };
  c.push(pid);
  return { ok: true, col, depth: c.length - 1 };
}

/* 같은 상품을 넣을 수 있는 칸 중 preferCol 과 가장 가까운 칸(없으면 -1) */
export function nextColFor(stacks, pid, preferCol = -1) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < stacks.length; i++) {
    if (GONDOLA.plan[i] !== pid || stacks[i].length >= GONDOLA.depth) continue;
    const d = preferCol >= 0 ? Math.abs(i - preferCol) : i;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/* 같은 상품의 아무 빈 자리에 1개 넣기(직원 보충·복원·디버그용) */
export function stockAny(stacks, pid, preferCol = -1) {
  const col = nextColFor(stacks, pid, preferCol);
  if (col < 0) return { ok: false, reason: 'full' };
  return stockAt(stacks, col, pid);
}

/* 앞줄부터 판매 — pid 가 있으면 그 상품 칸만, 없으면 아무 칸이나 가장 앞 칸(index 낮은 순)의 맨 앞 아이템을 꺼낸다. */
export function sellFront(stacks, pid = null) {
  for (let i = 0; i < stacks.length; i++) {
    const c = stacks[i];
    if (!c.length) continue;
    if (pid && GONDOLA.plan[i] !== pid) continue;
    const got = c.shift();
    return { ok: true, pid: got, col: i, remaining: c.length };
  }
  return { ok: false, pid: null, col: -1, remaining: 0 };
}

/* 조준점(월드 x, 층 바닥 기준 높이 yRel)에서 가장 가까운 면(칸) 인덱스 — 3단 × 8면 */
export function gondolaColFromPoint(px, yRel) {
  let fi = 0, fd = Infinity;
  for (let i = 0; i < GONDOLA.colX.length; i++) {
    const d = Math.abs(GONDOLA.colX[i] - px);
    if (d < fd) { fd = d; fi = i; }
  }
  let ti = 0, td = Infinity;
  for (let t = 0; t < GONDOLA.tierY.length; t++) {
    const d = Math.abs((GONDOLA.tierY[t] + 0.18) - yRel);   // 단 중앙 높이(아이템 중심 부근)
    if (d < td) { td = d; ti = t; }
  }
  return ti * GONDOLA.faces + fi;
}

/* 저장 복원 — 저장된 cols(24칸 × [pid...])를 규칙대로 다시 쌓는다.
   · plan 이 바뀌었거나 칸 수/깊이가 줄어 저장 자리에 못 넣는 상품은 같은 상품의 다른 빈 칸을 먼저 찾고,
     그래도 못 넣으면 overflow 배열로 돌려준다(버리지 않는다 — 호출자가 overflow 보관). */
export function restoreStacks(savedCols) {
  const stacks = createStacks();
  const overflow = [];
  let placed = 0;
  const cols = Array.isArray(savedCols) ? savedCols : [];
  for (let i = 0; i < cols.length; i++) {
    const list = Array.isArray(cols[i]) ? cols[i] : [];
    for (const pid of list) {
      if (!pid) continue;
      let r = stockAt(stacks, i, pid);
      if (!r.ok) r = stockAny(stacks, pid);
      if (r.ok) placed++;
      else overflow.push(pid);
    }
  }
  return { stacks, overflow, placed };
}

/* 저장용 직렬화 — 24칸 × [pid...] (앞줄→뒷줄) */
export function exportStacks(stacks) {
  return stacks.map((c) => c.slice());
}
