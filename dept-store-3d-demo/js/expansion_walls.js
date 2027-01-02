// MGD-EXPANSION-WALL-001 (Phase 1 + 2027-01-02 스타터룸 완전 밀폐) — 미해금 구역 경계 벽 렌더 + 개폐 + 콜라이더 + 에스컬레이터 토글.
//   · 2027-01-02 재설계(지윤 님 확정 스케치 · Supermarket Together 방식):
//     - 1F 기본 스타터 룸 = 스타터 코너 남측 1자 오픈 매장 [x -17.00~-4.60 · z 4.35~13.5]. 남측(z=13.5) 12.1m 전면은 로비로 통째로 열린 입구 — 가벽 0.
//       (PR #42 '1자 직선' 정리 — 잠긴 2단계는 매장 뒤쪽 북측 밴드 하나뿐, 로비에서 보이는 경계 벽은 s2-back 한 장의 직선)
//       (PR #43 후속 — 로비 정면 벽 3장(s2-center·s3-front·s4-front)은 z 13.20~13.50 으로 s2-east 남면(z=13.50)과 일직선)
//     - 미개방 구역(스타터 나머지 · 명품관 서/동측)은 잠긴 동안에만 **두께 0.30m 진짜 벽**(바닥→천장 7.75m)으로
//       빈틈 0 봉쇄한다. 해금되면 그 구역 벽이 통째로 사라져 열린 매장으로 이어진다(직선 경계 벽이 바깥으로 밀려나는 방식).
//     - floor:B1 / floor:2F: 잠금 중에는 에스컬레이터·유리 난간·안내 간판·바닥 구멍을 전부 숨기고 대리석 슬래브로 덮는다.
//       해금(B1 또는 2F, ?master=1) 시 그 층 에스컬레이터 세트와 바닥 구멍이 깔끔하게 다시 나타난다.
//   · 포인트(해금 단위)마다 경계 벽 1메시(아틀라스 머티리얼 1개) — 새 게임 1F 시야 ≤10콜.
//   · 상태는 layout.js 의 EXPANSION_WALL_POINTS·expansionWallOpen 이 단일 출처(세이브에 새 필드 없음).
//   · 2F 가 잠겨 2F 그룹을 숨길 때 아트리움·열린 로비 위를 덮는 임시 천장 마감판 1장을 함께 관리한다.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import {
  L, F1_STAGE_BARRIERS, EXPANSION_WALL_POINTS, EXPANSION_WALL_PANELS, EXPANSION_WALL_COLLIDERS,
  expansionWallOpen, expansionNextPoints, setF1RampActive,
} from './layout.js';

const ATLAS_COLS = 4, ATLAS_ROWS = 8, TW = 512, TH = 256;
const ATLAS_W = ATLAS_COLS * TW, ATLAS_H = ATLAS_ROWS * TH;
const TILE_INDEX = {
  plaster: 0, crown: 1, brass: 2, badge: 3,
  'zone:1f-s2': 4, 'zone:1f-s3': 5, 'zone:1f-s4': 6,
  'floor:B1': 7, 'floor:B2': 8, 'floor:2F': 9, 'floor:3F': 10, 'floor:4F': 11, 'floor:5F': 12,
  baseboard: 13, spare: 14,
};
/* 표면별 러프니스·메탈릭(아틀라스 보조 텍스처 1장 — G=roughness · B=metalness) */
const TILE_PBR = {
  plaster: [0.92, 0.0], crown: [0.58, 0.0], brass: [0.36, 0.55], badge: [0.42, 0.35],
  baseboard: [0.68, 0.0], spare: [0.9, 0.0],
  sign: [0.48, 0.30],
};
/* 벽 마감 치수 (m) — 본체 두께는 rect 그대로, 마감재만 살짝 앞으로 나온다 */
const BB_H = 0.16, BB_P = 0.026;             // 걸레받이 높이 · 돌출
const CR_H = 0.14, CR_P = 0.040;             // 크라운 몰딩 높이 · 돌출
const GL_H = 0.030, GL_P = 0.048;            // 샴페인 골드 라인 높이 · 돌출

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

/* 아틀라스 1장 — 밝은 웜화이트 석고(plaster) · 크라운 몰딩 · 샴페인 골드 · 걸레받이 · 패널 조인트
   + NEXT · OPEN SOON 금색 배지 + 포인트별 작은 안내 명판(2:1) */
function buildAtlas() {
  const c = document.createElement('canvas');
  c.width = ATLAS_W; c.height = ATLAS_H;
  const x = c.getContext('2d');
  const aux = document.createElement('canvas');
  aux.width = ATLAS_W; aux.height = ATLAS_H;
  const ax = aux.getContext('2d');
  const SF = "'Playfair Display', 'Times New Roman', serif";
  const KF = "Pretendard, 'Noto Sans KR', sans-serif";
  const cell = (key) => {
    const i = TILE_INDEX[key] !== undefined ? TILE_INDEX[key] : 0;
    return { x: (i % ATLAS_COLS) * TW, y: Math.floor(i / ATLAS_COLS) * TH };
  };
  const pbr = (key, kind) => {
    const p = cell(key);
    const v = TILE_PBR[kind || key] || TILE_PBR.spare;
    ax.fillStyle = `rgb(${Math.round(v[0] * 255)},${Math.round(v[0] * 255)},${Math.round(v[1] * 255)})`;
    ax.fillRect(p.x, p.y, TW, TH);
  };
  // 미지정 칸은 중립 회색으로 채워 둔다
  ax.fillStyle = '#e6e6e6'; ax.fillRect(0, 0, ATLAS_W, ATLAS_H);
  x.fillStyle = '#EDE8DF'; x.fillRect(0, 0, ATLAS_W, ATLAS_H);

  // ── 1) plaster — 밝고 깨끗한 웜 화이트/아이보리 석고 (위 #F5F2EC → 아래 #E7E1D5)
  {
    const p = cell('plaster');
    const g = x.createLinearGradient(0, p.y, 0, p.y + TH);
    g.addColorStop(0, '#F5F2EC'); g.addColorStop(0.5, '#F0ECE4'); g.addColorStop(1, '#E7E1D5');
    x.fillStyle = g; x.fillRect(p.x, p.y, TW, TH);
    // 아주 옅은 석고 얼룩(큰 면에 은은한 결)
    for (let i = 0; i < 16; i++) {
      const rx = p.x + ((i * 137 + 61) % TW), ry = p.y + ((i * 71 + 23) % TH);
      const r = 70 + ((i * 53) % 90);
      const rg = x.createRadialGradient(rx, ry, 0, rx, ry, r);
      rg.addColorStop(0, i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(186,176,158,0.06)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = rg; x.fillRect(p.x, p.y, TW, TH);
    }
    pbr('plaster');
  }
  // ── 2) crown — 천장 몰딩 프로파일 (위: 천장 접합 그늘 · 아래: 분리 섀도 립)
  {
    const p = cell('crown');
    const bands = [[0.00, 0.14, '#E9E2D5'], [0.14, 0.28, '#FBF9F4'], [0.28, 0.68, '#F5F1EA'], [0.68, 0.80, '#FCFAF6'], [0.80, 1.00, '#D4CBBB']];
    for (const [a, b, col] of bands) { x.fillStyle = col; x.fillRect(p.x, p.y + a * TH, TW, (b - a) * TH); }
    const sh = x.createLinearGradient(0, p.y + 0.28 * TH, 0, p.y + 0.68 * TH);
    sh.addColorStop(0, 'rgba(255,255,255,0.20)'); sh.addColorStop(1, 'rgba(190,180,162,0.16)');
    x.fillStyle = sh; x.fillRect(p.x, p.y + 0.28 * TH, TW, 0.40 * TH);
    pbr('crown');
  }
  // ── 3) brass — 샴페인 골드 얇은 라인
  {
    const p = cell('brass');
    const g = x.createLinearGradient(0, p.y, 0, p.y + TH);
    g.addColorStop(0, '#F4DFAF'); g.addColorStop(0.42, '#DDB875'); g.addColorStop(0.72, '#CBA45B'); g.addColorStop(1, '#B48D46');
    x.fillStyle = g; x.fillRect(p.x, p.y, TW, TH);
    pbr('brass');
  }
  // ── 4) baseboard — 은은한 웜그레이/토프 걸레받이 (위: 상단 캡 하이라이트 · 아래: 바닥 그늘)
  {
    const p = cell('baseboard');
    const g = x.createLinearGradient(0, p.y, 0, p.y + TH);
    g.addColorStop(0, '#D9D1C3'); g.addColorStop(0.14, '#C9BFAE'); g.addColorStop(0.5, '#BAAE9B'); g.addColorStop(0.86, '#AB9F8B'); g.addColorStop(1, '#938875');
    x.fillStyle = g; x.fillRect(p.x, p.y, TW, TH);
    pbr('baseboard');
  }
  {
    const p = cell('spare');
    x.fillStyle = '#EFEBE3'; x.fillRect(p.x, p.y, TW, TH);
    pbr('spare');
  }

  // ── 6) NEXT · OPEN SOON 금색 배지 (다음 해금 포인트 위에만)
  {
    const p = cell('badge');
    const g = x.createLinearGradient(p.x, p.y, p.x, p.y + TH);
    g.addColorStop(0, '#F1DCA6'); g.addColorStop(0.48, '#D9B66C'); g.addColorStop(1, '#B9924A');
    x.fillStyle = g; x.fillRect(p.x, p.y, TW, TH);
    x.strokeStyle = 'rgba(38,31,20,0.78)'; x.lineWidth = 5; x.strokeRect(p.x + 9, p.y + 9, TW - 18, TH - 18);
    x.strokeStyle = 'rgba(255,246,224,0.55)'; x.lineWidth = 2; x.strokeRect(p.x + 17, p.y + 17, TW - 34, TH - 34);
    x.font = `700 66px ${SF}`;
    spacedText(x, 'NEXT', p.x + TW / 2, p.y + 92, 66, 9, 700, SF, '#1f1a12');
    x.fillStyle = 'rgba(31,26,18,0.55)'; x.fillRect(p.x + TW / 2 - 30, p.y + 136, 60, 3);
    x.font = `700 40px ${KF}`;
    spacedText(x, 'OPEN SOON', p.x + TW / 2, p.y + 178, 40, 6, 700, KF, '#2a2114');
    pbr('badge');
  }

  // ── 7) 포인트별 작은 안내 명판 — 웜화이트 새틴 판 + 차콜/골드 헤어라인 + Playfair 제목 + 한글 서브
  const pt = Object.fromEntries(EXPANSION_WALL_POINTS.map((p) => [p.id, p]));
  for (const id of Object.keys(TILE_INDEX)) {
    if (TILE_INDEX[id] < 4 || TILE_INDEX[id] > 12) continue;
    const p = cell(id), d = pt[id] || { title: 'COMING SOON', sub: '' };
    const bg = x.createLinearGradient(p.x, p.y, p.x, p.y + TH);
    bg.addColorStop(0, '#FEFDFA'); bg.addColorStop(1, '#F5F2EB');
    x.fillStyle = bg; x.fillRect(p.x, p.y, TW, TH);
    // 바깥 차콜 헤어라인 · 안쪽 샴페인 골드 헤어라인
    x.strokeStyle = 'rgba(44,40,34,0.72)'; x.lineWidth = 3; x.strokeRect(p.x + 9, p.y + 9, TW - 18, TH - 18);
    x.strokeStyle = 'rgba(196,160,94,0.92)'; x.lineWidth = 2; x.strokeRect(p.x + 17, p.y + 17, TW - 34, TH - 34);
    // 제목 (Playfair · 차콜) — 폭에 맞게 자동 축소
    let size = 62;
    x.font = `600 ${size}px ${SF}`;
    while (size > 26 && x.measureText(d.title).width + d.title.length * 5 > TW - 96) { size -= 2; x.font = `600 ${size}px ${SF}`; }
    spacedText(x, d.title, p.x + TW / 2, p.y + 94, size, 5, 600, SF, '#211f1c');
    // 골드 구분선
    x.fillStyle = 'rgba(190,150,80,0.98)'; x.fillRect(p.x + TW / 2 - 34, p.y + 132, 68, 3);
    // 한글 서브 (웜그레이)
    x.font = `600 30px ${KF}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(66,57,44,0.96)';
    x.fillText(d.sub || '', p.x + TW / 2, p.y + 166);
    // 아주 작은 COMING SOON (골드)
    x.font = `700 19px ${KF}`;
    spacedText(x, 'COMING SOON', p.x + TW / 2, p.y + 213, 19, 5, 700, KF, 'rgba(146,110,48,0.98)');
    pbr(id, 'sign');
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const auxTex = new THREE.CanvasTexture(aux);
  auxTex.colorSpace = THREE.NoColorSpace;
  auxTex.anisotropy = 1;
  auxTex.needsUpdate = true;
  return { map: tex, pbr: auxTex };
}

function mapUV(geo, key) {
  const r = tileUV(key), uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
  }
  uv.needsUpdate = true;
}

/* 벽 세그먼트 1개(석고 본체 + 걸레받이 + 크라운 몰딩 + 샴페인 골드 라인)를 지오메트리 배열에 추가.
   월드 좌표(1F 그룹 y=0 기준). opt = { y0, h }. rect = [x1,x2,z1,z2] 풋프린트 전체가 벽 두께(보통 0.30m)다. */
function addWallGeoms(geos, rect, opt) {
  const [x1, x2, z1, z2] = rect;
  const w = x2 - x1, d = z2 - z1;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const y0 = opt.y0 || 0, h = opt.h, top = y0 + h;
  // 본체 — 밝은 웜화이트 석고 (세로 그라데이션 타일을 면 전체에 매핑)
  const body = new THREE.BoxGeometry(w, h, d);
  mapUV(body, 'plaster');
  body.translate(cx, y0 + h / 2, cz);
  geos.push(body);
  // 걸레받이 — 웜그레이/토프 (양면으로 BB_P 만큼 돌출)
  const bb = new THREE.BoxGeometry(w + BB_P * 2, BB_H, d + BB_P * 2);
  mapUV(bb, 'baseboard');
  bb.translate(cx, y0 + BB_H / 2, cz);
  geos.push(bb);
  // 상단 크라운 몰딩 — 천장에 닿는 밝은 몰딩
  const cr = new THREE.BoxGeometry(w + CR_P * 2, CR_H, d + CR_P * 2);
  mapUV(cr, 'crown');
  cr.translate(cx, top - CR_H / 2, cz);
  geos.push(cr);
  // 크라운 바로 아래 샴페인 골드 얇은 라인
  const gl = new THREE.BoxGeometry(w + GL_P * 2, GL_H, d + GL_P * 2);
  mapUV(gl, 'brass');
  gl.translate(cx, top - CR_H - 0.006 - GL_H / 2, cz);
  geos.push(gl);
  // 중간 웨인스코트 허리띠(0.92m) — 큰 벽면을 리드미컬하게 나눠 '빈 두부 블록' 느낌을 없앤다
  const wl = new THREE.BoxGeometry(w + 0.018, 0.035, d + 0.018);
  mapUV(wl, 'brass');
  wl.translate(cx, y0 + 0.95, cz);
  geos.push(wl);
}

export function buildExpansionWalls(scene, W, M) {
  const atlas = buildAtlas();
  const mat = new THREE.MeshStandardMaterial({
    name: 'expansion-wall-atlas', map: atlas.map, roughnessMap: atlas.pbr, metalnessMap: atlas.pbr,
    roughness: 1.0, metalness: 1.0, envMapIntensity: 0.55,
  });
  const host1F = (W.floorGroups && W.floorGroups['1F']) || scene;

  // ── 0) 기본 스타터 룸(직사각형 1칸 · LUMIÈRE 부티크) 안의 따뜻한 조명 — 황동 2단 샹들리에 + 크라운 코브 발광 띠
  //   (추가 조명 객체 0 · 병합 메시 2개: 황동 1 + 발광 1 · 해금 후에도 계속 기본 부티크 조명으로 남는다)
  {
    const M = W.M || {};
    const goldGeos = [], glowGeos = [];
    const cx = -8.6, cz = 7.1;
    for (const [geo, ty] of [[new THREE.CylinderGeometry(0.022, 0.022, 2.0, 8), 6.78], [new THREE.CylinderGeometry(0.10, 0.06, 0.08, 12), 7.70]]) {
      geo.translate(cx, ty, cz); goldGeos.push(geo);
    }
    for (const [r, tube, y] of [[0.95, 0.035, 5.72], [0.58, 0.030, 5.18]]) {
      const t = new THREE.TorusGeometry(r, tube, 8, 40); t.rotateX(Math.PI / 2); t.translate(cx, y, cz); goldGeos.push(t);
    }
    for (const [r, y, n] of [[0.95, 5.60, 12], [0.58, 5.06, 8]]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const sx = cx + Math.cos(a) * r, sz = cz + Math.sin(a) * r;
        const s = new THREE.SphereGeometry(0.065, 8, 6); s.translate(sx, y, sz); glowGeos.push(s);
        const cnd = new THREE.CylinderGeometry(0.028, 0.032, 0.16, 8); cnd.translate(sx, y + 0.10, sz); goldGeos.push(cnd);
      }
    }
    const cap = new THREE.CylinderGeometry(0.10, 0.16, 0.22, 12); cap.translate(cx, 5.40, cz); goldGeos.push(cap);
    const ball = new THREE.SphereGeometry(0.12, 10, 8); ball.translate(cx, 5.05, cz); glowGeos.push(ball);
    // 크라운 코브 발광 띠 — 기본 룸 3면(북 s2-back · 서 s2-west-outer · 동 s2-east) 벽면 상단(y 7.42, PR #42 1자 오픈 매장 폭 12.1m 기준)
    const strip = (w, d, x, y, z) => { const b = new THREE.BoxGeometry(w, 0.05, d); b.translate(x, y, z); glowGeos.push(b); };
    strip(11.96, 0.05, -10.95, 7.42, 4.38); strip(0.05, 9.05, -16.96, 7.42, 8.93); strip(0.05, 9.05, -4.94, 7.42, 8.93);
    const g = new THREE.Group(); g.name = 'starter-boutique-chandelier';
    const merge = (arr, mat, name) => {
      if (!mat || !arr.length) return;
      let geo; try { geo = arr.length === 1 ? arr[0] : mergeGeometries(arr, false); } catch (e) { geo = null; }
      if (!geo) return;
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false;
      g.add(mesh);
    };
    merge(goldGeos, M.brass || M.gold, 'starter-chandelier-brass');
    merge(glowGeos, M.cove || M.coveCool || M.lightStrip, 'starter-chandelier-glow');
    host1F.add(g);
    W.starterChandelier = g;
  }
  const recs = {};   // id -> { group, baseY, colliders, lift }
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
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    recs[id].group.add(mesh);
    for (const g of geos) { if (g !== merged) g.dispose(); }
  };

  // ── 1) 포인트별 경계 벽 메시 (해금 단위 = 독립 메시 1개)
  for (const p of EXPANSION_WALL_POINTS) {
    const spec = EXPANSION_WALL_PANELS[p.id];
    if (!spec) continue;
    const host = (W.floorGroups && W.floorGroups[spec.floor]) || host1F;
    recs[p.id] = mkPointGroup(p.id, host);
    recs[p.id].lift = (spec.h || 3.0) + 1.5;
    const geos = [];
    if (spec.kind === 'stageBarriers') {
      // 1F 구역 경계 벽 — until 배치(2·3·4)별로 1메시 병합, 두께 0.30m · 바닥→천장(spec.h = 7.75)
      for (const b of F1_STAGE_BARRIERS) {
        if (b.until !== spec.until) continue;
        addWallGeoms(geos, b.rect, { y0: 0, h: spec.h || 7.75 });
      }
    } else {
      for (const rect of spec.rects || []) {
        addWallGeoms(geos, rect, { y0: 0, h: spec.h || 2.7 });
      }
    }
    // 포인트별 작은 안내 명판(2:1) — 벽면에 12mm 앞으로 띄워 붙인다
    for (const q of spec.plaques || []) {
      const pw = q.w || 1.0;
      const g = new THREE.PlaneGeometry(pw, pw * 0.5);
      mapUV(g, p.id);
      if (q.ry) g.rotateY(q.ry);
      g.translate(q.x, q.y, q.z);
      geos.push(g);
    }
    finalizeGroup(recs[p.id], geos, p.id);
  }

  // ── 2) 콜라이더 (층 단위 가벽 포인트별 active 토글)
  //   zone:1f-* 경계 벽 콜라이더는 F1_STAGE_BARRIERS → buildF1Stage 가 등록한다(중복 등록 금지).
  for (const [id, list] of Object.entries(EXPANSION_WALL_COLLIDERS)) {
    if (!recs[id]) recs[id] = mkPointGroup(id, host1F);
    for (const r of list) {
      const c = W.addCollider(r.x1, r.x2, r.z1, r.z2, { floor: r.floor, tag: 'expansion-wall-' + id, active: true, kind: 'expansion-wall' });
      c.expansionPoint = id;
      // floor:B1 의 1F(floor 0) 승강구 콜라이더 — 잠금 중엔 에스컬레이터·구멍을 숨기고 덮으므로 항상 비활성
      if (id === 'floor:B1' && r.floor === 0) c.escFloor0 = true;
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
      const lift = rec.lift || 3.2;
      W.addAnim(0.85, (k) => { g.position.y = rec.baseY + k * k * lift; }, () => { g.visible = false; g.position.y = rec.baseY; g.userData.animating = false; });
    } else if (!g.userData.animating) {
      g.visible = false;
      g.position.y = rec.baseY;
    }
  }

  function applyColliders(openMap) {
    for (const id of Object.keys(recs)) {
      const open = !!openMap[id];
      for (const c of recs[id].colliders) c.active = c.escFloor0 ? false : !open;
    }
    // 2F: 기존 buildShaft 게이트(W.floor2Gate) · 계단 파티션 콜라이더('partition-stairsL'·'partition-stairsR').
    //   · 2027-01-02 PR #42 — 1자 오픈 매장 안으로 서측 웰 자리가 들어온다. B1·2F 가 둘 다 잠금이면 웰은 대리석 슬래브로 덮인
    //     평평한 바닥이므로(에스컬레이터·램프·구멍 전부 숨김) 이 게이트를 끄고 매장 안을 자유롭게 걷는다.
    //   · B1 만 열고 2F 가 잠긴 상태(=예전과 같은 조건, !o2)에는 서측 웰 남측 승강구를 예전처럼 게이트로 막는다.
    //   · 2F 가 열리면 기존과 같이 비활성 — 램프·측면 콜라이더 escalator-side/ramp · escShaft 가 그 역할을 맡는다.
    const gateOn = !!openMap['floor:B1'] && !openMap['floor:2F'];
    if (W.floor2Gate) for (const c of W.floor2Gate) c.active = gateOn;
    for (const c of W.colliders) if (String(c.tag).indexOf('partition-stairs') === 0) c.active = gateOn;
  }

  function refreshRenderable(openMap) {
    W.floorRenderable = (fid) => fid === '1F' || !!openMap['floor:' + fid];
    for (const p of W.partitions || []) {
      if (p.id && p.id.indexOf('stairs') === 0) for (const g2 of p.groups || []) g2.visible = false;
    }
  }

  function applyEscalators(openMap) {
    const oB1 = !!openMap['floor:B1'];
    const o2F = !!openMap['floor:2F'];
    if (typeof W.applyEscalatorVisibility === 'function') W.applyEscalatorVisibility(oB1, o2F);
  }

  const api = {
    get state() { return state; },
    badgeMesh,
    recs,
    /* 층·구역 해금 상태 반영 (floors·zones·f1Unlocked) — 가벽·콜라이더·배지·에스컬레이터·층 렌더 가능 여부를 한 번에 */
    applyState(st, opts = {}) {
      state = { floors: { ...(st && st.floors) }, zones: { ...(st && st.zones) }, f1Unlocked: Math.max(1, Math.min(4, Math.round(Number(st && st.f1Unlocked) || 1))) };
      const openMap = {};
      for (const p of EXPANSION_WALL_POINTS) openMap[p.id] = expansionWallOpen(p.id, state);
      // 2027-01-02 PR #42 — 2F 잠금 중엔 램프·에스컬레이터 숨김 + 슬래브 덮개 → 1F surfaceY 가 덮인 웰 바닥을 램프로 보지 않는다
      setF1RampActive(!!openMap['floor:2F']);
      for (const p of EXPANSION_WALL_POINTS) setPointVisible(p.id, !openMap[p.id], !!opts.animate);
      applyColliders(openMap);
      refreshRenderable(openMap);
      applyEscalators(openMap);
      updateBadges(state);
      // 2F 가 잠김↔해금으로 바뀌면 지금 보는 층 뷰를 다시 적용한다(2F 그룹·내부 마감·임시 천장·ceil2F 표시)
      const open2F = openMap['floor:2F'];
      if (prevOpen2F !== null && prevOpen2F !== open2F && typeof W.setFloorView === 'function' && W.viewFloor !== undefined) {
        W.setFloorView(W.viewFloor === 2 ? 2 : W.viewFloor);
      }
      prevOpen2F = open2F;
      return openMap;
    },
    /* 1F 단계(1..4) 개방 — 1F 구역 경계 벽 포인트(s2·s3·s4)만 갱신 */
    applyStage(stage, opts = {}) {
      const base = state || { floors: {}, zones: {}, f1Unlocked: 1 };
      state = { ...base, f1Unlocked: Math.max(1, Math.min(4, Math.round(Number(stage) || 1))) };
      const openMap = {};
      for (const p of EXPANSION_WALL_POINTS) openMap[p.id] = expansionWallOpen(p.id, state);
      setF1RampActive(!!openMap['floor:2F']);
      for (const id of ['zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4']) setPointVisible(id, !openMap[id], !!opts.animate);
      for (const id of ['zone:1f-s2', 'zone:1f-s3', 'zone:1f-s4']) for (const c of (recs[id] ? recs[id].colliders : [])) c.active = c.escFloor0 ? false : !openMap[id];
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
        escalators: { B1: !!(W.escLuxB1 && W.escLuxB1.visible), '2F': !!(W.escLux2F && W.escLux2F.visible), holeCover: !!(W.escHoleCovers && W.escHoleCovers.visible) },
        floorRenderable: { '1F': true, '2F': !!(state && expansionWallOpen('floor:2F', state)), B1: !!(state && expansionWallOpen('floor:B1', state)), B2: !!(state && expansionWallOpen('floor:B2', state)) },
      };
    },
  };
  W.expansionWalls = api;
  W.applyExpansionWalls = api.applyState;
  return api;
}
