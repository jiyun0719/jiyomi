/* MGD-CTO-ENV-02 P2 재현/검증 시뮬레이션 — pathfind.js findPath 경로 스무딩 여유 측정
   실행: node tests/cto_v2_pathfind_sim.mjs [js/pathfind.js 경로] [trials]
   - 3F(layer 3) 무작위 장애물 5~24개, 시드 고정(결정적) 3,000회
   - 반환 경로의 연속 경유지 직선 구간을 0.05m 간격으로 표본화해
     ① 코드 기준 여유 0.24m 미달 경로 수  ② 장애물 내부 관통 경로 수(최대 관통 깊이) 를 센다. */
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const pfPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '..', 'js', 'pathfind.js');
const TRIALS = Number(process.argv[3] || 3000);
const SEED = Number(process.argv[4] || 7);
const PF = await import(url.pathToFileURL(pfPath).href);
const Layout = await import(url.pathToFileURL(path.join(here, '..', 'js', 'layout.js')).href);
const { NavWorld } = PF;
const { L } = Layout;

const LY = 3;
const bounds = { x1: L.floor.x1, x2: L.floor.x2, z1: L.floor.z1, z2: L.floor.z2 };

function distToRect(px, pz, c) {
  // 내부면 관통 깊이(음수), 외부면 가장자리까지 거리(양수)
  const dx = Math.max(c.x1 - px, 0, px - c.x2);
  const dz = Math.max(c.z1 - pz, 0, pz - c.z2);
  if (dx === 0 && dz === 0) {
    return -Math.min(px - c.x1, c.x2 - px, pz - c.z1, c.z2 - pz);
  }
  return Math.hypot(dx, dz);
}

const stats = {
  pfPath: pfPath, trials: TRIALS, seed: SEED, found: 0, multiWaypoint: 0,
  clearanceViolations: 0, penetrations: 0, maxDepth: 0, minClearance: null,
  totalSegments: 0, totalWaypoints: 0, avgWaypoints: 0, violationSamples: [],
};
let seedState = SEED;
function rand() { seedState = (seedState * 1664525 + 1013904223) >>> 0; return seedState / 4294967296; }
const RR = (a, b) => a + (b - a) * rand();
let minClrAll = Infinity;

for (let t = 0; t < TRIALS; t++) {
  const nObs = 5 + (Math.floor(RR(0, 1000)) % 20); // 5~24
  const colliders = [];
  // 안쪽 여백 1.4m 안에 장애물 배치
  for (let i = 0; i < nObs; i++) {
    const w = RR(0.5, 2.0), d = RR(0.5, 2.0);
    const cx = RR(bounds.x1 + 1.4 + w / 2, bounds.x2 - 1.4 - w / 2);
    const cz = RR(bounds.z1 + 1.4 + d / 2, bounds.z2 - 1.4 - d / 2);
    colliders.push({ x1: cx - w / 2, x2: cx + w / 2, z1: cz - d / 2, z2: cz + d / 2, floor: LY, active: true, tag: 'sim' });
  }
  const nav = new NavWorld(bounds, 0.5);
  nav.rebuild(colliders);

  // 시작·목표: 자유 지점 표본
  const pickFree = () => {
    for (let k = 0; k < 200; k++) {
      const x = RR(bounds.x1 + 1.0, bounds.x2 - 1.0), z = RR(bounds.z1 + 1.0, bounds.z2 - 1.0);
      if (nav.pointFree(LY, x, z, 0.3) && !nav.isBlocked(LY, x, z)) return { x, z };
    }
    return null;
  };
  const a = pickFree(), b = pickFree();
  if (!a || !b) continue;
  const p = nav.findPath(a.x, a.z, LY, b.x, b.z, LY);
  if (!p) continue;
  stats.found++;
  stats.totalWaypoints += p.length;
  if (p.length >= 2) stats.multiWaypoint++;
  // 연속 경유지 구간 측정
  let minClr = Infinity, maxDepth = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const u = p[i], v = p[i + 1];
    if (u.layer !== LY || v.layer !== LY) continue;
    stats.totalSegments++;
    const len = Math.hypot(v.x - u.x, v.z - u.z);
    const steps = Math.max(2, Math.ceil(len / 0.05));
    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      const px = u.x + (v.x - u.x) * k, pz = u.z + (v.z - u.z) * k;
      for (const c of colliders) {
        const dd = distToRect(px, pz, c);
        if (dd < minClr) minClr = dd;
        if (dd < 0 && -dd > maxDepth) maxDepth = -dd;
      }
    }
  }
  if (p.length >= 2) {
    if (minClr < 0.24) stats.clearanceViolations++;
    if (maxDepth > 0) stats.penetrations++;
    if (maxDepth > stats.maxDepth) stats.maxDepth = maxDepth;
    if (minClr < minClrAll) minClrAll = minClr;
    if (stats.violationSamples.length < 5 && minClr < 0.24) {
      stats.violationSamples.push({ t, waypoints: p.length, minClr: +minClr.toFixed(4), depth: +maxDepth.toFixed(4), a, b });
    }
  }
}
stats.minClearance = Number.isFinite(minClrAll) ? +minClrAll.toFixed(4) : null;
stats.avgWaypoints = stats.found ? +(stats.totalWaypoints / stats.found).toFixed(3) : 0;
stats.maxDepth = +stats.maxDepth.toFixed(4);
stats.clearanceViolationRate = stats.multiWaypoint ? +(stats.clearanceViolations / stats.multiWaypoint * 100).toFixed(2) : 0;
stats.penetrationRate = stats.multiWaypoint ? +(stats.penetrations / stats.multiWaypoint * 100).toFixed(2) : 0;
console.log(JSON.stringify(stats, null, 2));
