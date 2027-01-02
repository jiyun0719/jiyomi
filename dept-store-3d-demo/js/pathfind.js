// 격자 기반 A* 길찾기 — B2~5F 7개 층 + 에스컬레이터 램프(2) 레이어를 하나의 그래프로 연결한다.
import { L, STAIRS, B1_STAIRS, surfaceY, inRamp, INTERIOR_LAYERS, FLOOR_BY_CODE, inPRampLanding, ELEV_CAB, elevCabOf, inElevCabRegion, inRestBlock, inLoadingDockWalk, F1_SERVICE_STRIP } from './layout.js';

// 에스컬레이터 방향 분리 — 0→1(올라가기)은 UP 계단만, 1→0(내려가기)은 DOWN 계단만 탄다.
// 1F↔B1 도 0→-1 은 DOWN 계단, -1→0 은 UP 계단만.
// end: 'top' = 램프가 닿는 위층 쪽 끝(s.top) · 'bot' = 아래층 쪽 끝.
//   UP 계단은 아래층 끝(bot)에서 타서 위층 끝(top)에서 내리고, DOWN 계단은 위층 끝(top)에서 타서 아래층 끝(bot)에서 내린다.
//   MGD-ESCALATOR-TWIN-001: B1▼ 동쪽 유닛은 1F 쪽 끝이 z2(남) — 좌표를 고정하지 않고 유닛의 top 기준으로 판정한다.
function onStair(list, x, z, wantUp, end) {
  for (const s of list) {
    if (!!s.isUp !== !!wantUp) continue;
    if (!(x > s.x1 && x < s.x2 && z > s.z1 - 0.7 && z < s.z2 + 0.7)) continue;
    const topIsZ1 = s.top === 'z1';
    const nearZ1 = topIsZ1 === (end === 'top');
    if (nearZ1 && z > s.z1 + 0.95) continue;
    if (!nearZ1 && z < s.z2 - 0.95) continue;
    return true;
  }
  return false;
}

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142],
];

export class NavWorld {
  constructor(bounds, cell = 0.5) {
    this.b = bounds;
    this.cell = cell;
    this.nx = Math.round((bounds.x2 - bounds.x1) / cell);
    this.nz = Math.round((bounds.z2 - bounds.z1) / cell);
    this.layers = [...INTERIOR_LAYERS, 2, 7, 6];   // 2 = 1F↔2F 램프 · 7 = 1F↔B1 램프 · 6 = 야외↔B2 지하주차장 경사로
    this.blocked = {};
    for (const ly of this.layers) this.blocked[ly] = new Uint8Array(this.nx * this.nz);
    this.colliders = [];
    this.colsByLayer = {};   // 층별 활성 콜라이더 목록 — pointFree·스티어링 레이 체크를 가볍게
    this.radius = 0.26;
    this.version = 0;
    // MGD-006 1F A안 — 1F(layer 0) 단계 게이트(x,z)=>통행 가능 여부. game.js 가 단계 상태로 주입한다.
    //   null 이면 기존과 동일(게이트 없음). 잠긴 단계 구역은 격자·pointFree·clearDist 모두에서 통행 불가.
    this.l0Gate = null;
    // MGD-EXPANSION-WALL-001 — 잠긴 층(레이어) 게이트(ly)=>통행 가능 여부. game.js 가 해금 상태로 주입한다.
    //   잠긴 층의 격자 전체가 막히고 pointFree·clearDist·findPath 가 모두 거졸한다.
    this.layerGate = null;
    // 2027-01-03 PR #61 — 1F(layer 0) 창고 5칸 해금 게이트(x,z)=>통행 가능 여부(관리실 벽 보드 1클릭 해금 연결용 훅).
    //   null(기본)이면 기존 2단계 게이트(l0Gate) 그대로 — 해금 상태를 꽂으면 layout.js f1WarehouseGateFn(state) 를 넣는다.
    this.warehouseGate = null;
  }

  layerOpen(ly) { return !this.layerGate || !!this.layerGate(ly); }

  /* ---------- 좌표 ---------- */
  cx(i) { return this.b.x1 + (i + 0.5) * this.cell; }
  cz(j) { return this.b.z1 + (j + 0.5) * this.cell; }
  ix(x) { return Math.floor((x - this.b.x1) / this.cell); }
  iz(z) { return Math.floor((z - this.b.z1) / this.cell); }
  inGrid(i, j) { return i >= 0 && j >= 0 && i < this.nx && j < this.nz; }
  idx(i, j) { return j * this.nx + i; }

  region(ly) {
    if (ly === 1) return { x1: L.floor.x1 + 0.4, x2: L.floor.x2 - 0.4, z1: L.floor.z1 + 0.4, z2: L.floor.slabZMax - 0.05 };
    if (ly === 2) return null;   // 램프는 두 대(좌·우)라 inRegion 에서 직접 판정한다
    return null;
  }

  inRegion(ly, x, z) {
    // MGD-EXPANSION-WALL-001: 잠긴 층(미해금 가벽 뒤)은 통행 불가
    if (!this.layerOpen(ly)) return false;
    // MGD-006 1F A안: 1F(layer 0)만 단계 게이트를 먼저 적용 — 잠긴 단계 구역은 통행 불가
    if (ly === 0 && this.l0Gate && !this.l0Gate(x, z)) return false;
    // 2027-01-03 PR #61: 1F 창고 5칸 해금 게이트 — 훅 미주입(null)이면 통과, 상태를 주입하면 잠긴 창고 칸만 막는다.
    if (ly === 0 && this.warehouseGate && !this.warehouseGate(x, z)) return false;
    // 엘리베이터 카 내부(d20) — 카 안까지 걸어 들어갈 수 있게 허용.
    //   카 벽·포켓은 콜라이더가, 닫힌 문은 가동 콜라이더(elevator-door)가 막는다.
    //   2027-01-03 PR #60: 층별 카 좌표(elevCabOf) · 문 여는 쪽(dir) 기준 — 1F 는 동쪽 코어 카(문 서쪽), 나머지 층은 서벽 매립 카.
    if (INTERIOR_LAYERS.includes(ly) && inElevCabRegion(elevCabOf(ly), x, z, 0.07, 0.25, 0.05)) return true;
    if (ly === 1) {
      if (inRestBlock(1, x, z)) return true;   // d38: 2F 화장실 매립 블록 내부·수유실
      if (x > L.floor.x1 + 0.35 && x < L.floor.x2 - 0.35 && z > L.floor.z1 + 0.35 && z < L.floor.slabZMax - 0.02) return true;
      // 2F에서 에스컬레이터 승강구로 내려가는 목 — 이 띠가 없으면 2F에선 램프로 진입 자체가 막혔다
      for (const S of STAIRS) {
        if (x > S.x1 + 0.05 && x < S.x2 - 0.05 && z >= L.floor.slabZMax - 0.02 && z < S.z1 + 0.9) return true;
      }
      return false;
    }
    if (ly === 2) {
      // 1F↔2F 에스컬레이터 램프 — 측면 콜라이더 안쪽 폭으로 inRamp 와 같은 경계.
      //   z 는 승강구 전환 지점(꼭대기 z1+0.14 · 바닥 z2-0.05) 밖으로 한 걸음 더 여유를 둔다.
      for (const S of STAIRS) {
        if (x > S.x1 + 0.42 && x < S.x2 - 0.42 && z > S.z1 + 0.02 && z < S.z2 + 0.16) return true;
      }
      return false;
    }
    // 1F: 실내 + 정문 앞 중앙 보도·광장까지.
    //   주차 칸(차 사이 틈)과 외벽 옆 좁은 길로는 지나가지 못하게 중앙 폭만 연다.
    if (ly === 0) {
      if (inRestBlock(0, x, z)) return true;   // d38: 1F 화장실 매립 블록 내부·수유실
      if (x > L.floor.x1 + 0.35 && x < L.floor.x2 - 0.35 && z > L.floor.z1 + 0.35 && z < L.floor.z2 - 0.02) return true;
      // 정문 앞 보도 띠 — 실내와 광장을 잇는 중앙 통로
      if (x > -9.3 && x < 9.3 && z > L.floor.z2 - 0.05 && z < L.floor.z2 + 1.7) return true;
      // 분수 광장 — 정문 정면 중앙만 (분수대는 광장 안쪽, 손님은 그 둘레로 돈다)
      if (x > -9.3 && x < 9.3 && z >= L.floor.z2 && z < L.parking.z2 - 1.4) return true;
      // 동쪽 보도 — 광장에서 지하주차장 경사로 입구까지 (플레이어가 걸어 내려가는 길)
      //   경사로 구덩이(x 18.3~22.7 · z 9.2~25.6)를 피해 서쪽으로 돌아 남쪽 입구로 나간다
      if (z > L.floor.z2 + 0.2 && z < 26.6 && x > 9.0 && x < 18.25) return true;
      if (z >= 25.55 && z < 26.6 && x >= 18.25 && x < 22.9) return true;
      // MGD-WAREHOUSE-001 Phase 1: 1F 서측 하역장 보행 확장 — (-12.0, 22.5) 12자리(Claude CTO #255: 기존 0/12)
      //   기존 보행 영역(x -9.3 끝) 밖이던 서측 포장광장을 x -14.4~-8.8 · z 20.45~24.4 로 연다.
      //   동쪽 끝 -8.8 은 정문 앞 보도 띠(x > -9.3)와 겹쳐 실제 보행이 끊기지 않는다. 남벽·화분·볼라드·압축함은 콜라이더 담당.
      if (inLoadingDockWalk(x, z)) return true;
      // 2027-01-03 PR #60 → PR #61 → PR #65: 1F 서쪽 서비스/창고 스트립(창고 1~5 · 관리실 · 2배 폭 7.90m · 직원실 제거) — 건물 서벽 바깥 1F 전용 통행역.
      //   실제 출입은 서벽 문 5곳(F1_WEST_DOORS — 서벽 콜라이더 공백)으로만: 나머지 구간은 서벽 콜라이더가 막는다.
      //   창고 5 는 홀 쪽 문 없이 창고 4 내부 통로문으로만 들어간다(창고 1~5 개별 해금은 warehouseGate 훅).
      //   x 상한은 1F 실내 경계(L.floor.x1 + 0.35 = -17.2)까지 열어 두어야 문 자리에서 격자(0.5m)가 서벽을 건넌다.
      if (x > F1_SERVICE_STRIP.x1 + 0.30 && x < L.floor.x1 + 0.35 && z > F1_SERVICE_STRIP.z1 + 0.30 && z < F1_SERVICE_STRIP.z2 - 0.30) return true;
      return false;
    }
    // 7 : 1F↔B1 푸드홀 에스컬레이터 램프 위 (승강구 앞 0.65m 완충 — 한 걸음에 레이어가 넘어가게)
    if (ly === 7) {
      // 1F↔2F 램프(layer 2)와 같은 통행 폭 — 난간·단차 콜라이더 안쪽(±0.42m)으로 좁힌다.
      //   예전 ±0.02m 는 1F·B1 바닥 쪽에서는 막힌 가장자리 칸(난간 마진)까지 램프로 인정해
      //   그 칸을 경유지로 잡은 손님이 에스컬레이터 입구·출구에서 제자리에서 비볐다.
      for (const S of B1_STAIRS) {
        if (x > S.x1 + 0.42 && x < S.x2 - 0.42 && z > S.z1 - 0.65 && z < S.z2 + 0.65) return true;
      }
      return false;
    }
    // 6 : 지하주차장으로 내려가는 경사로 위 (d35: 꼭대기에서 1F 광장으로 넘어가게 0.18m 겹침)
    if (ly === 6) {
      return x > 18.32 && x < 22.68 && z > 8.98 && z < 25.78;
    }
    // 3F~5F · B1 · B2: 같은 건물 평면 안쪽 (+ B2 는 동쪽 경사로 착지대까지)
    if (FLOOR_BY_CODE[ly]) {
      if (FLOOR_BY_CODE[ly].id === 'B2') {
        // d35: B2는 확장 외곽(L.b2) + 동쪽 램프 착지대
        if (inPRampLanding(x, z)) return true;
        return x > L.b2.x1 + 0.35 && x < L.b2.x2 - 0.35 && z > L.b2.z1 + 0.35 && z < L.b2.z2 - 0.35;
      }
      if (inRestBlock(ly, x, z)) return true;   // d38: B1·3F~5F 화장실 매립 블록 내부·수유실
      return x > L.floor.x1 + 0.35 && x < L.floor.x2 - 0.35 && z > L.floor.z1 + 0.35 && z < L.floor.z2 - 0.35;
    }
    return false;
  }

  /* 격자 재계산 — 예전에는 셀(7층 × 7천 칸)마다 콜라이더 150여 개를 전부 훑어
     30~50ms씩 메인 스레드를 막았다(차가 들어오고 나갈 때마다 화면이 멈춤).
     지금은 ① 영역 밖 칸을 채우고 ② 콜라이더 사각형이 덮는 칸만 직접 찍는다. */
  rebuild(colliders) {
    this.colliders = colliders.filter((c) => c.active !== false);
    // 층별 콜라이더 캐시 (floor 미지정 = 모든 레이어) — 전 층 622개를 매번 훑지 않게
    this.colsByLayer = {};
    for (const ly of this.layers) this.colsByLayer[ly] = [];
    for (const c of this.colliders) {
      const lys = (c.floor === null || c.floor === undefined) ? this.layers : [c.floor];
      for (const ly of lys) { const list = this.colsByLayer[ly]; if (list) list.push(c); }
    }
    for (const ly of this.layers) {
      const arr = this.blocked[ly];
      for (let j = 0; j < this.nz; j++) {
        for (let i = 0; i < this.nx; i++) {
          arr[this.idx(i, j)] = this.inRegion(ly, this.cx(i), this.cz(j)) ? 0 : 1;
        }
      }
    }
    const r = this.radius;
    for (const c of this.colliders) {
      // 콜라이더가 적용되는 레이어 목록 (floor 미지정 = 모든 레이어)
      const lys = (c.floor === null || c.floor === undefined) ? this.layers : [c.floor];
      // 콜라이더 AABB가 덮는 셀 범위 (반경 r만큼 확장)
      const i0 = Math.max(0, this.ix(c.x1 - r) - 1), i1 = Math.min(this.nx - 1, this.ix(c.x2 + r) + 1);
      const j0 = Math.max(0, this.iz(c.z1 - r) - 1), j1 = Math.min(this.nz - 1, this.iz(c.z2 + r) + 1);
      if (i1 < i0 || j1 < j0) continue;
      for (const ly of lys) {
        const arr = this.blocked[ly];
        if (!arr) continue;
        for (let j = j0; j <= j1; j++) {
          const z = this.cz(j);
          if (!(z > c.z1 - r && z < c.z2 + r)) continue;
          const row = j * this.nx;
          for (let i = i0; i <= i1; i++) {
            const x = this.cx(i);
            if (x > c.x1 - r && x < c.x2 + r) arr[row + i] = 1;
          }
        }
      }
    }
    this.version++;
  }

  isBlocked(ly, x, z) {
    const i = this.ix(x), j = this.iz(z);
    if (!this.inGrid(i, j)) return true;
    return this.blocked[ly][this.idx(i, j)] === 1;
  }

  /* ---------- 직접 좌표 검사 (원형 반경) ---------- */
  pointFree(ly, x, z, r = 0.26) {
    if (!this.inRegion(ly, x, z)) return false;
    const cols = this.colsByLayer[ly] || this.colliders;
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      if (x > c.x1 - r && x < c.x2 + r && z > c.z1 - r && z < c.z2 + r) return false;
    }
    return true;
  }

  insideCollider(ly, x, z, shrink = 0.0) {
    const cols = this.colsByLayer[ly] || this.colliders;
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      if (x > c.x1 + shrink && x < c.x2 - shrink && z > c.z1 + shrink && z < c.z2 - shrink) return c.tag || 'collider';
    }
    return null;
  }

  lineFree(ly, x0, z0, x1, z1, r = 0.24) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(2, Math.ceil(d / 0.14));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!this.pointFree(ly, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, r)) return false;
    }
    return true;
  }

  /* ---------- NPC 실시간 회피용 레이/박스 체크 (2026-12-19)
     (x,z)에서 단위벡터 (ux,uz) 방향으로 dist까지 원(반경 r)을 밀며
     「처음 막히는 거리」를 돌려준다. 끝까지 뚫려 있으면 dist 그대로.
     0.25m 간격의 가벼운 2D AABB 박스 체크만 쓴다 (층별 콜라이더 캐시). */
  clearDist(ly, x, z, ux, uz, dist, r = 0.28) {
    const cols = this.colsByLayer[ly] || this.colliders;
    const n = Math.max(1, Math.ceil(dist / 0.25));
    const stepLen = dist / n;
    let px = x, pz = z;
    for (let s = 1; s <= n; s++) {
      px = x + ux * stepLen * s; pz = z + uz * stepLen * s;
      if (!this.inRegion(ly, px, pz)) return Math.max(0, stepLen * (s - 1));
      for (let k = 0; k < cols.length; k++) {
        const c = cols[k];
        if (px > c.x1 - r && px < c.x2 + r && pz > c.z1 - r && pz < c.z2 + r) return Math.max(0, stepLen * (s - 1));
      }
    }
    return dist;
  }

  /* 스턱 탈출용 — 지금 서 있는 곳에서 직선으로 닿는 「열린 통로 노드(격자 칸 중심)」 중
     가장 가까운 곳. 주변 8칸 중 5칸 이상이 열려 있는 넓은 칸만 고른다. */
  escapeWaypoint(ly, x, z, r = 0.24) {
    const arr = this.blocked[ly];
    if (!arr) return null;
    const ci = this.ix(x), cj = this.iz(z);
    const maxRad = 10;   // 0.5m 격자 → 최대 5m
    for (let rad = 1; rad <= maxRad; rad++) {
      let best = null, bestScore = 1e9;
      for (let dj = -rad; dj <= rad; dj++) {
        for (let di = -rad; di <= rad; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
          const i = ci + di, j = cj + dj;
          if (!this.inGrid(i, j) || arr[this.idx(i, j)]) continue;
          const px = this.cx(i), pz = this.cz(j);
          const d = Math.hypot(px - x, pz - z);
          if (d < 0.55 || d > 5.2) continue;
          let open = 0;
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            if (!a && !b) continue;
            const ii = i + a, jj = j + b;
            if (this.inGrid(ii, jj) && !arr[this.idx(ii, jj)]) open++;
          }
          if (open < 5) continue;
          if (!this.pointFree(ly, px, pz, r)) continue;
          const score = d - open * 0.08;
          if (score >= bestScore) continue;
          if (!this.lineFree(ly, x, z, px, pz, r)) continue;
          bestScore = score; best = { x: px, z: pz };
        }
      }
      if (best) return best;
    }
    return null;
  }

  nearestFree(ly, x, z) {
    let i = this.ix(x), j = this.iz(z);
    if (this.inGrid(i, j) && !this.blocked[ly][this.idx(i, j)]) return { i, j };
    for (let rad = 1; rad < 14; rad++) {
      for (let di = -rad; di <= rad; di++) {
        for (let dj = -rad; dj <= rad; dj++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
          const a = i + di, b = j + dj;
          if (this.inGrid(a, b) && !this.blocked[ly][this.idx(a, b)]) return { i: a, j: b };
        }
      }
    }
    return null;
  }

  /* ---------- A* ---------- */
  findPath(ax, az, aly, bx, bz, bly) {
    // MGD-EXPANSION-WALL-001: 잠긴 층은 탐색 전에 거절(막힌 길 탐색 7~19ms 낭비 방지)
    if (!this.layerOpen(aly) || !this.layerOpen(bly)) return null;
    const s = this.nearestFree(aly, ax, az);
    const g = this.nearestFree(bly, bx, bz);
    if (!s || !g) return null;
    // MGD-EXPANSION-WALL-001: 목표(또는 출발)가 잠긴 구역·영역 밖이라 0.75m 넘게 스냅되면 가짜 도착 대신 실패.
    //   (잠긴 명품관 (3,8) 목표가 가벽 밖 (0.75, 5.75)로 스냅돼 "도착"으로 오판되던 문제 — 클로드 CTO #248)
    //   ※ 적법한 영역 안의 집기 콜라이더에 걸린 목표(예: B1 소파 위 좌표)는 기존처럼 가장 가까운 빈 칸으로 스냅해 허용한다.
    const startOff = Math.hypot(this.cx(s.i) - ax, this.cz(s.j) - az);
    const goalOff = Math.hypot(this.cx(g.i) - bx, this.cz(g.j) - bz);
    if (!this.inRegion(aly, ax, az) && startOff > 0.75) return null;
    if (!this.inRegion(bly, bx, bz) && goalOff > 0.75) return null;
    const n = this.nx * this.nz;
    const key = (ly, i, j) => ly * n + this.idx(i, j);
    const start = key(aly, s.i, s.j), goal = key(bly, g.i, g.j);
    if (start === goal) return [{ x: bx, z: bz, layer: bly }];

    const open = new MinHeap();
    const gScore = new Map();
    const came = new Map();
    const gi = g.i, gj = g.j, gly = bly, gcx = this.cx(gi), gcz = this.cz(gj);
    const h = (ly, i, j) => {
      const dx = Math.abs(this.cx(i) - gcx), dz = Math.abs(this.cz(j) - gcz);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz) + (ly !== gly ? 1.2 : 0);
    };
    gScore.set(start, 0);
    open.push(start, h(aly, s.i, s.j));

    let guard = 0;
    while (open.size && guard++ < 60000) {
      const cur = open.pop();
      if (cur === goal) break;
      const ly = Math.floor(cur / n);
      const rest = cur - ly * n;
      const j = Math.floor(rest / this.nx), i = rest % this.nx;
      const curG = gScore.get(cur);
      const neigh = [];
      for (const [di, dj, cost] of DIRS) {
        const a = i + di, b = j + dj;
        if (!this.inGrid(a, b)) continue;
        if (this.blocked[ly][this.idx(a, b)]) continue;
        if (di && dj) {
          if (this.blocked[ly][this.idx(i + di, j)] || this.blocked[ly][this.idx(i, j + dj)]) continue;
        }
        neigh.push([ly, a, b, cost]);
      }
      // 층 전환 (램프를 통해서만): 인접 셀의 다른 레이어 — 상행/하행 계단 방향을 지킨다
      for (const ly2 of this.layers) {
        if (ly2 === ly) continue;
        const link2F = (ly === 2 && (ly2 === 0 || ly2 === 1)) || ((ly === 0 || ly === 1) && ly2 === 2);
        const linkB1 = (ly === 7 && (ly2 === 0 || ly2 === -1)) || ((ly === 0 || ly === -1) && ly2 === 7);
        const link6 = (ly === 6 && (ly2 === 0 || ly2 === -2)) || (ly2 === 6 && (ly === 0 || ly === -2));
        if (!link2F && !linkB1 && !link6) continue;
        for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = j + dj;
          if (!this.inGrid(a, b)) continue;
          if (this.blocked[ly2][this.idx(a, b)]) continue;
          if (link2F) {
            const rx = this.cx(a), rz = this.cz(b), curX = this.cx(i), curZ = this.cz(j);
            let ok = true;
            // 1F 는 아래(bot) 승강구에서 타고 2F 는 위(top) 승강구에서 내린다(STAIRS top='z1' → 2F 북쪽)
            if (ly === 0 && ly2 === 2) ok = onStair(STAIRS, rx, rz, true, 'bot');        // 1F→2F: UP 계단 1F 끝
            else if (ly === 1 && ly2 === 2) ok = onStair(STAIRS, rx, rz, false, 'top'); // 2F→1F: DOWN 계단 2F 끝
            else if (ly === 2 && ly2 === 1) ok = onStair(STAIRS, curX, curZ, true, 'top');
            else if (ly === 2 && ly2 === 0) ok = onStair(STAIRS, curX, curZ, false, 'bot');
            if (!ok) continue;
          } else if (linkB1) {
            const rx = this.cx(a), rz = this.cz(b), curX = this.cx(i), curZ = this.cz(j);
            let ok = true;
            // 1F 승강구 = 각 유닛의 top 끝 · B1 승강구 = bot 끝(서·동 유닛의 경사가 서로 다르다)
            if (ly === 0 && ly2 === 7) ok = onStair(B1_STAIRS, rx, rz, false, 'top');      // 1F→B1: DOWN 계단 1F 끝
            else if (ly === -1 && ly2 === 7) ok = onStair(B1_STAIRS, rx, rz, true, 'bot'); // B1→1F: UP 계단 B1 끝
            else if (ly === 7 && ly2 === 0) ok = onStair(B1_STAIRS, curX, curZ, true, 'top');
            else if (ly === 7 && ly2 === -1) ok = onStair(B1_STAIRS, curX, curZ, false, 'bot');
            if (!ok) continue;
          }
          neigh.push([ly2, a, b, 0.45]);
        }
      }
      for (const [ly2, a, b, cost] of neigh) {
        const nk = key(ly2, a, b);
        const ng = curG + cost;
        if (ng < (gScore.get(nk) ?? Infinity)) {
          gScore.set(nk, ng);
          came.set(nk, cur);
          open.push(nk, ng + h(ly2, a, b));
        }
      }
    }
    if (!came.has(goal) && start !== goal) return null;

    const cells = [];
    let cur = goal;
    while (cur !== undefined && cur !== start) {
      const ly = Math.floor(cur / n);
      const rest = cur - ly * n;
      const j = Math.floor(rest / this.nx), i = rest % this.nx;
      cells.push({ x: this.cx(i), z: this.cz(j), layer: ly, i, j });
      cur = came.get(cur);
      if (cur === undefined) break;
    }
    const sLy = Math.floor(start / n), sRest = start - sLy * n;
    cells.push({ x: this.cx(sRest % this.nx), z: this.cz(Math.floor(sRest / this.nx)), layer: sLy });
    cells.reverse();
    // 마지막 목표를 정확한 좌표로 (막힌 지점이면 스냅 셀 유지)
    if (this.pointFree(bly, bx, bz, 0.2)) cells[cells.length - 1] = { ...cells[cells.length - 1], x: bx, z: bz };
    // 스무딩 (같은 레이어 안에서만) — 레이어가 바뀌는 전환 노드(에스컬레이터 램프↔층)는
    //   절대 건너뛰지 않는다. 예전엔 램프(layer 2) 노드에서 바로 2F(layer 1) 먼 셀로 건너뛰어,
    //   손님이 램프 위에서 다음 레이어 판정으로 막혀 멈추는 버그가 있었다(에스컬레이터 위 정지 NPC).
    const out = [];
    let k = 0;   // 직전에 출력한 경유지(처음엔 시작) 칸 인덱스 — 다음 구간의 기준점
    while (k < cells.length - 1) {
      let m = cells.length - 1;
      while (m > k + 1) {
        let sameRun = cells[m].layer === cells[k].layer;
        if (sameRun) for (let q = k + 1; q < m; q++) if (cells[q].layer !== cells[k].layer) { sameRun = false; break; }
        if (sameRun && this.lineFree(cells[k].layer, cells[k].x, cells[k].z, cells[m].x, cells[m].z)) break;
        m--;
      }
      out.push(cells[m]);
      k = m;   // P2: 방금 출력한 경유지를 다음 구간의 기준점으로 삼는다(이전의 k = m + 1 은 실제로 걷는 구간을 건너뛰어 검사했다)
    }
    // 에스컬레이터(램프)에서 층으로 내려선 직후 — 출구 정면 2.6~2.8m 바깥 웨이포인트를 먼저 경유하게 강제한다.
    //   (손님이 출구를 완전히 빠져나오기 전에 옆 난간·매장 쪽으로 직선 조향해 난간에 걸려 제자리 걷던 문제)
    const out2 = [];
    for (let q = 0; q < out.length; q++) {
      const a = out[q], b = out[q + 1];
      out2.push(a);
      if (!b || a.layer === b.layer) continue;
      if (a.layer === 2 || a.layer === 7 || a.layer === 6) {
        const wl = b.layer;
        const dir = b.z < a.z ? -1 : 1;
        const wz = a.z + dir * (a.layer === 6 ? 2.6 : 2.9);
        if (this.inBounds(wl, a.x, wz) && this.pointFree(wl, a.x, wz, 0.3)) out2.push({ x: a.x, z: wz, layer: wl });
      }
    }
    return out2;
  }
  inBounds(ly, x, z) {
    return this.pointFree(ly, x, z, 0.28);
  }
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    this.k.push(key); this.v.push(pri);
    let i = this.k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.v[p] <= this.v[i]) break;
      this.swap(i, p); i = p;
    }
  }
  pop() {
    const top = this.k[0];
    const lk = this.k.pop(), lv = this.v.pop();
    if (this.k.length) {
      this.k[0] = lk; this.v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.k.length && this.v[l] < this.v[m]) m = l;
        if (r < this.k.length && this.v[r] < this.v[m]) m = r;
        if (m === i) break;
        this.swap(i, m); i = m;
      }
    }
    return top;
  }
  swap(a, b) {
    const k = this.k[a]; this.k[a] = this.k[b]; this.k[b] = k;
    const v = this.v[a]; this.v[a] = this.v[b]; this.v[b] = v;
  }
}
