// MGD-EXPANSION-WALL-001 (Phase 1 + 2027-01-02 스타터룸 완전 밀폐) — 미해금 구역 경계 벽 렌더 + 개폐 + 콜라이더 + 에스컬레이터 토글.
//   · 2027-01-02 재설계(지윤 님 확정 스케치 · Supermarket Together 방식):
//     - 1F 기본 스타터 룸 = 스타터 코너 남측 1자 오픈 매장 [x -17.00~0.80 · z 4.35~13.5] (PR #54: 동벽을 x=0.80 으로 밀어 확장). 남측(z=13.5) 17.8m 전면은 로비로 통째로 열린 입구 — 가벽 0.
//       (PR #42 '1자 직선' 정리 — 잠긴 2단계는 매장 뒤쪽 북측 밴드 하나뿐, 로비에서 보이는 경계 벽은 s2-back 한 장의 직선)
//       (PR #43 후속 — 로비 정면 벽 3장(s2-center·s3-front·s4-front)은 z 13.20~13.50 으로 s2-east 남면(z=13.50)과 일직선)
//       (PR #51 — s2-east 남단 z2 13.50→13.20: 전면 벽 북면(z=13.20)과 일직선으로 당기고 s2-center 서단을 x=-4.90 으로 늘려 파사드 한 줄을 \n//        s2-center~s4-east-cap 으로 이어 붙였다. s2-west-outer·s2-back 서쪽 끝은 1F 외벽 필라스터 면(x=-17.415)·외벽 안쪽 면(-17.55)에 일치.)
//       (PR #54 — 스타터룸 동벽을 x=-4.90 → 0.80(s3-west 서면)으로 밀어 확장: s2-east·s2-center 삭제, s3-west 가 Day 1~2 동벽을 겸하고 파사드 첫 조각은 s3-front(x 0.80~17.55).
//        북측 외곽선(s2-north-top·s3-north·s4-north)은 until 4 — 2·3단계 해금이 뒤쪽 홀(z<2.20)로 뚫리지 않는다.)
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
  L, F1_STAGE_BARRIERS, F1_FRONT_FACADE, EXPANSION_WALL_POINTS, EXPANSION_WALL_PANELS, EXPANSION_WALL_COLLIDERS,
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
  const r = tileInner(key), uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
  }
  uv.needsUpdate = true;
}

/* 아틀라스 칸 경계의 이웃 타일과 섞이지 않도록 1.5텍셀 안쪽으로만 매핑한다 — 벽면 가장자리 1px 이음새(아틀라스 블리드) 방지 */
const ATLAS_INSET_U = 1.5 / ATLAS_W, ATLAS_INSET_V = 1.5 / ATLAS_H;
function tileInner(key) {
  const r = tileUV(key);
  return { u0: r.u0 + ATLAS_INSET_U, u1: r.u1 - ATLAS_INSET_U, v0: r.v0 + ATLAS_INSET_V, v1: r.v1 - ATLAS_INSET_V };
}

/* ---- 1F 로비 정면 파사드(남면 z=13.50) 연속 벽면 (2027-01-02 2차 · PR #51 → PR #54) ----
   · 파사드 = x 0.80~17.55 한 줄: s3-front(x 0.80~7.00) + s4-front + s4-east-cap.
     (PR #51 전에는 왼쪽 끝이 s2-east 남단 캡 → s2-center, PR #54 에서 스타터룸이 x=0.80 까지 열리며 s2-center 도 삭제돼 파사드 첫 조각이 s3-front 로 바뀌었다 — cap 없음(FACADE.cap = null · cap 분기는 호환용으로만 남김).)
   · 각 조각은 해금 단계별 독립 메시(zone:1f-s3/s4)로 남기되,
     ① 남면 UV u 를 파사드 전체 세계 x 기준으로 이어 붙이고(구간 경계에서 텍스처·그라데이션 끊김 0),
     ② 이음매에서는 서쪽 조각(먼저·또는 같은 단계에 철거되는 쪽)의 본체·마감을 동쪽으로 25mm 겹쳐(같은 z·같은 재질·연속 UV 라 어느 쪽이 그려져도 같은 픽셀)
        MSAA 표본 한 칸이 비며 이웃 상자 옆면 어두운 노랑이 보이던 1~2px 세로 줄을 없앤다.
     · 맨 왼쪽 조각(s3-front)은 서단 모서리(스타터룸 동벽 모서리 x=0.80)를 P 만큼 감싸고, 세로 벽 s3-west 는 남단 z2=13.20(전면 벽 북면)에서 마감을 맞댄다. */
const FACADE_OVERLAP = 0.025;
const FACADE = (() => {
  const F = F1_FRONT_FACADE;
  const segs = F1_STAGE_BARRIERS
    .filter((b) => b.rect[2] === F.z1 && b.rect[3] === F.z2 && (b.rect[1] - b.rect[0]) > 0.30 + 1e-9)
    .sort((a, b) => a.rect[0] - b.rect[0]);
  const first = segs[0], last = segs[segs.length - 1];
  const cap = F1_STAGE_BARRIERS.find((b) => b.rect[0] === F.x1 && b.rect[3] === F.z2 && b.rect[2] < F.z1 && Math.abs(b.rect[1] - first.rect[0]) < 1e-9);
  const byId = new Map();
  for (let i = 0; i < segs.length; i++) {
    const b = segs[i];
    const east = segs[i + 1], west = i === 0 ? cap : segs[i - 1];
    // 이웃이 지금(또는 나보다 늦게)까지 살아 있을 때만 그 쪽으로 겹친다 — 내가 먼저 사라지면 겹침도 함께 사라져 남은 벽 끝은 깨끗하다.
    const extE = !!east && east.until >= b.until && Math.abs(east.rect[0] - b.rect[1]) < 1e-9;
    const extW = !!west && west.until >= b.until && Math.abs(west.rect[1] - b.rect[0]) < 1e-9;
    byId.set(b.id, { kind: 'front', overhangL: b === first, overhangR: b === last, extE, extW });
  }
  if (cap) byId.set(cap.id, { kind: 'cap' });
  // 단계별로 남는 파사드가 시작하는 x — 1단계: 0.80(스타터룸 동벽 모서리 · s3-front부터) · 2단계: 0.80(같음) · 3단계: 7.00(s4부터) · 4단계: 없음
  //   PR #54: 1·2단계 파사드가 같은 x0(0.80)라 스킨 1장을 공유한다(아래 skinRecs 의 stages 배열).
  const facBars = F1_STAGE_BARRIERS.filter((b) => b.rect[3] === F.z2 && b.rect[0] >= F.x1 - 1e-9 && b.rect[1] <= F.x2 + 1e-9 && (b.rect[2] === F.z1 || b.rect[1] - b.rect[0] <= 0.30 + 1e-9));
  const startX = (st) => {
    let x = null;
    for (const b of facBars) {
      if (b.until <= st) continue;
      if (x === null || b.rect[0] < x) x = b.rect[0];
    }
    return x;
  };
  return { F, byId, startX, first: first.id, last: last.id, cap: cap ? cap.id : null };
})();
function facadeOf(b) { return FACADE.byId.get(b.id) || null; }
/* 남쪽(+z) 면의 UV u 를 파사드 세계 x 기준으로 다시 매핑 — 조각 경계에서 텍스처가 이어진다 */
function mapFacadeFaceUV(geo, key, faceZ) {
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  if (!uv || !pos) return;
  const t = tileInner(key), F = FACADE.F, span = F.x2 - F.x1;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(pos.getZ(i) - faceZ) > 1e-4) continue;
    const k = Math.max(0, Math.min(1, (pos.getX(i) - F.x1) / span));
    uv.setXY(i, t.u0 + k * (t.u1 - t.u0), uv.getY(i));
  }
  uv.needsUpdate = true;
}
/* 파사드 마감 4종 스펙 — 걸레받이 · 크라운 몰딩 · 샴페인 골드 라인 · 웨인스코트 허리띠(0.95m) */
function trimSpecs(y0, h) {
  const top = y0 + h;
  return [
    { key: 'baseboard', P: BB_P, H: BB_H, y: y0 + BB_H / 2 },
    { key: 'crown', P: CR_P, H: CR_H, y: top - CR_H / 2 },
    { key: 'brass', P: GL_P, H: GL_H, y: top - CR_H - 0.006 - GL_H / 2 },
    { key: 'brass', P: 0.009, H: 0.035, y: y0 + 0.95 },
  ];
}

/* ---- 2027-01-02 2차 — 로비 정면 '연속 파사드 스킨' (단계별 1장, 세로 이음새 원천 0) ----
   벽 본체·마감(z=13.50) 바로 앞(z=13.502 + 마감 1mm)에, 그 단계에 남아 있는 정면 전체(x0~동측 외벽)를
   내부 경계 없는 단일 평면 1장 + 마감 4종 연속 막대 4개로 덮는 앞면 스킨.
   → 상자 경계·상자 옆면·depth 경쟁이 플레이어에게 보이는 표면에 아예 닿지 않는다.
   · 1단계: x 0.80~17.55(PR #54: 스타터룸 동벽 모서리) · 2단계: 0.80~17.55(1단계와 같은 스킨 공유) · 3단계: 7.00~17.55 · 4단계: 없음(모두 철거).
   · 각 스킨은 자기 단계에서만 보이므로 동시에 보이는 스킨은 항상 1장(+1 draw call). */
const SKIN_Z = 0.002, SKIN_TRIM_EPS = 0.001, SKIN_Y_EPS = 0.0006, SKIN_X_EPS = 0.0008;
/* 스킨 머티리얼은 같은 아틀라스를 쓰되 polygonOffset 으로 깊이를 앞당긴다 — 뒤에 있는 벽 상자·옆면과의
   깊이 경쟁(하드웨어 깊이 정밀도에 따른 1~2px 세로 줄)을 재질 단계에서 확실히 이긴다.
   ※ 파사드에 붙는 안내 명판·배지는 이 바이어스보다 앞에 뜨도록 FACADE_SKIN_FLOAT 만큼 앞으로 옮긴다. */
const SKIN_POLY_FACTOR = -1, SKIN_POLY_UNITS = -1000, FACADE_SKIN_FLOAT = 0.045;
function buildFacadeSkinGeos(x0, x1, h) {
  const F = FACADE.F, y0 = 0, geos = [];
  const span = F.x2 - F.x1, cx = (x0 + x1) / 2, pw = x1 - x0;
  // 1) 석고 평면 1장 — 세계 x 연속 UV
  const pl = new THREE.PlaneGeometry(pw, h);
  mapUV(pl, 'plaster');
  {
    const uv = pl.attributes.uv, pos = pl.attributes.position, t = tileInner('plaster');
    for (let i = 0; i < uv.count; i++) {
      const k = Math.max(0, Math.min(1, (pos.getX(i) + cx - F.x1) / span));
      uv.setXY(i, t.u0 + k * (t.u1 - t.u0), uv.getY(i));
    }
    uv.needsUpdate = true;
  }
  pl.translate(cx, y0 + h / 2, F.z2 + SKIN_Z);
  geos.push(pl);
  // 2) 마감 4종 — 스킨과 같은 x 범위로 한 줄씩 연속 생성(원래 마감보다 앞 1mm · 상하 0.6mm 크게 덮는다)
  for (const t of trimSpecs(y0, h)) {
    const tx1 = (Math.abs(x0 - F.x1) < 1e-9 ? F.x1 - t.P : x0) + SKIN_X_EPS;
    const tx2 = F.x2 + t.P;
    const zf = F.z2 + t.P + SKIN_TRIM_EPS, zb = F.z1 - t.P;
    const g = new THREE.BoxGeometry(tx2 - tx1, t.H + SKIN_Y_EPS * 2, zf - zb);
    mapUV(g, t.key);
    g.translate((tx1 + tx2) / 2, t.y, (zb + zf) / 2);
    mapFacadeFaceUV(g, t.key, zf);
    geos.push(g);
  }
  return geos;
}

/* 벽 세그먼트 1개(석고 본체 + 걸레받이 + 크라운 몰딩 + 샴페인 골드 라인)를 지오메트리 배열에 추가.
   월드 좌표(1F 그룹 y=0 기준). opt = { y0, h }. rect = [x1,x2,z1,z2] 풋프린트 전체가 벽 두께(보통 0.30m)다. */
function addWallGeoms(geos, rect, opt) {
  const [x1, x2, z1, z2] = rect;
  const w = x2 - x1, d = z2 - z1;
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const y0 = opt.y0 || 0, h = opt.h, top = y0 + h;
  const fac = opt.facade || null, F = FACADE.F;
  // 본체 — 밝은 웜화이트 석고 (세로 그라데이션 타일을 면 전체에 매핑)
  //   파사드 조각은 이웃 쪽으로 FACADE_OVERLAP 만큼 x 를 늘려 겹친다(정면 z 는 그대로 — 경계 1~2px 이음매 0).
  const bx1 = fac && fac.extW ? x1 - FACADE_OVERLAP : x1;
  const bx2 = fac && fac.extE ? x2 + FACADE_OVERLAP : x2;
  const body = new THREE.BoxGeometry(bx2 - bx1, h, d);
  mapUV(body, 'plaster');
  body.translate((bx1 + bx2) / 2, y0 + h / 2, cz);
  if (fac) mapFacadeFaceUV(body, 'plaster', F.z2);   // 로비 정면(+z) — 파사드 세계 x 연속 UV
  geos.push(body);
  /* 마감 4종 — 걸레받이 · 크라운 몰딩 · 샴페인 골드 라인 · 허리띠(0.95m)
     · kind 'front'(파사드 조각): 이음매 쪽은 돌출 없이(또는 25mm 겹쳐) 맞대어 세로 줄·단차를 없앤다.
       맨 왼쪽 조각만 s2-east 남단 모서리를 P 만큼 감싸고(F.x1 - P), 맨 오른쪽 조각은 동측 외벽 안쪽으로 P 연장.
     · kind 'cap'(s2-east): 남단 마감을 파사드 마감이 시작하는 z=F.z1 - P 에서 끊어 맞댄다(모서리에서 두 마감이 겹치지 않는다). */
  for (const t of trimSpecs(y0, h)) {
    let tx1, tx2, tz1, tz2;
    if (fac && fac.kind === 'front') {
      tx1 = fac.overhangL ? F.x1 - t.P : (fac.extW ? x1 - FACADE_OVERLAP : x1);
      tx2 = fac.overhangR ? F.x2 + t.P : (fac.extE ? x2 + FACADE_OVERLAP : x2);
      tz1 = F.z1 - t.P; tz2 = F.z2 + t.P;
    } else if (fac && fac.kind === 'cap') {
      tx1 = x1 - t.P; tx2 = x2 + t.P;
      tz1 = z1 - t.P; tz2 = F.z1 - t.P;
    } else {
      tx1 = x1 - t.P; tx2 = x2 + t.P; tz1 = z1 - t.P; tz2 = z2 + t.P;
    }
    const g = new THREE.BoxGeometry(tx2 - tx1, t.H, tz2 - tz1);
    mapUV(g, t.key);
    g.translate((tx1 + tx2) / 2, t.y, (tz1 + tz2) / 2);
    if (fac && fac.kind === 'front') mapFacadeFaceUV(g, t.key, F.z2 + t.P);
    geos.push(g);
  }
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
    // 크라운 코브 발광 띠 — 기본 룸 3면(북 s2-back · 서 s2-west-outer · 동 s3-west) 벽면 상단(y 7.42)
    //   PR #51: 서벽면 -17.415(1F 외벽 필라스터 면)로 밀어 0.04m 간격.
    //   PR #54: 동벽면이 -4.90 → 0.80(s3-west 서면)으로 밀려 동쪽 띄 x=-4.94 → 0.76, 북띠는 x -17.375~0.76 으로 연장(폭 12.435→18.135).
    const strip = (w, d, x, y, z) => { const b = new THREE.BoxGeometry(w, 0.05, d); b.translate(x, y, z); glowGeos.push(b); };
    strip(18.135, 0.05, -8.3075, 7.42, 4.38); strip(0.05, 9.05, -17.375, 7.42, 8.93); strip(0.05, 9.05, 0.76, 7.42, 8.93);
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
        addWallGeoms(geos, b.rect, { y0: 0, h: spec.h || 7.75, facade: facadeOf(b) });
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
      const qz = (q.ry === 0 && q.z > 13.45 && q.z < 13.6) ? q.z + FACADE_SKIN_FLOAT : q.z;
      g.translate(q.x, q.y, qz);
      geos.push(g);
    }
    finalizeGroup(recs[p.id], geos, p.id);
  }

  // ── 1b) 로비 정면 연속 파사드 스킨 (1·2·3단계 각 1장 — 그 단계에서만 보인다)
  const skinMat = mat.clone();
  skinMat.name = 'expansion-wall-facade-skin';
  skinMat.polygonOffset = true; skinMat.polygonOffsetFactor = SKIN_POLY_FACTOR; skinMat.polygonOffsetUnits = SKIN_POLY_UNITS;
  const skinRecs = [];
  for (const st of [1, 2, 3]) {
    const x0 = FACADE.startX(st);
    if (x0 === null) continue;
    // PR #54: 1·2단계는 파사드가 같은 x0(0.80) — 같은 지오메트리를 단계별로 두 번 만들지 않고 1장으로 공유한다(stages 배열).
    const shared = skinRecs.find((s) => Math.abs(s.x0 - x0) < 1e-9);
    if (shared) { shared.stages.push(st); continue; }
    const rec = mkPointGroup('facade-skin-' + st, host1F);
    rec.group.name = 'expansion-wall-facade-skin-' + st;
    rec.group.visible = false;
    recs['facade-skin-' + st] = rec;
    finalizeGroup(rec, buildFacadeSkinGeos(x0, FACADE.F.x2, 7.75), 'facade-skin-' + st);
    rec.group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.material = skinMat; } });
    skinRecs.push({ stages: [st], stage: st, x0, rec });
  }
  function applyFacadeSkins() {
    const st = state ? state.f1Unlocked : 1;
    for (const s of skinRecs) s.rec.group.visible = s.stages.includes(st);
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
      const bz = (b.z > 13.45 && b.z < 13.6) ? b.z + FACADE_SKIN_FLOAT : b.z;
      g.translate(b.x, b.y, bz);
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
      applyFacadeSkins();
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
      applyFacadeSkins();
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
        facadeSkin: skinRecs.filter((s) => s.rec.group.visible).map((s) => ({ stage: s.stage, x0: s.x0, x1: FACADE.F.x2, z: FACADE.F.z2 + SKIN_Z })),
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
