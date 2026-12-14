// 백화점 텍스처 팩토리 — 외부 이미지 없이 캔버스로 대리석·황동·라벨·간판을 그린다.
import * as THREE from 'three';

// 한글·숫자·UI 글꼴 — Pretendard (SIL Open Font License 1.1). fonts/ 에 woff2 번들.
export const KFONT = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
// 영문 장식 글꼴 — Playfair Display (SIL Open Font License 1.1, latin 서브셋만 번들).
// 한글·원화·별표 등 latin에 없는 글자는 다음 순위인 Pretendard로 자동 대체된다.
export const SFONT = '"Playfair Display","Pretendard","Apple SD Gothic Neo",sans-serif';
// 숫자·금액용 — 영문 장식으로 떨어지지 않게 Pretendard 고정
export const NFONT = KFONT;

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const R = (seed) => { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };

export function textureFrom(canvas, { repeat = [1, 1], srgb = true, wrap = THREE.RepeatWrapping, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = wrap;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function shade(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}
function lum(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}
function speckle(ctx, w, h, n, seed, alpha = 0.1, sizeMax = 2) {
  const r = R(seed);
  for (let i = 0; i < n; i++) {
    const g = 90 + Math.floor(r() * 120);
    ctx.fillStyle = `rgba(${g},${g - 4},${g - 10},${alpha * (0.35 + r() * 0.9)})`;
    ctx.beginPath(); ctx.arc(r() * w, r() * h, 0.4 + r() * sizeMax, 0, 6.2832); ctx.fill();
  }
}

/* ================= 대리석 바닥 ================= */
// 크림·아이보리 칼라카타 대리석 — 큰 슬래브 + 북매칭 결 + 광택 러프니스맵
export function marbleFloorMaps() {
  const S = 1024, T = S / 2;
  const col = cv(S, S), rgh = cv(S, S);
  const c = col.getContext('2d'), r = rgh.getContext('2d');
  const rnd = R(907);
  c.fillStyle = '#e7dfd0'; c.fillRect(0, 0, S, S);
  r.fillStyle = '#3a3a3a'; r.fillRect(0, 0, S, S);

  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const x = tx * T + 2, y = ty * T + 2, w = T - 4, h = T - 4;
    const tone = 232 + Math.floor(rnd() * 8);
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, `rgb(${tone},${tone - 6},${tone - 20})`);
    g.addColorStop(0.45, `rgb(${tone - 4},${tone - 11},${tone - 26})`);
    g.addColorStop(1, `rgb(${tone - 14},${tone - 21},${tone - 36})`);
    c.fillStyle = g; c.fillRect(x, y, w, h);

    // 구름처럼 번지는 대리석 바탕 얼룩
    for (let i = 0; i < 26; i++) {
      const px = x + rnd() * w, py = y + rnd() * h, rad = 30 + rnd() * 150;
      const rg = c.createRadialGradient(px, py, 0, px, py, rad);
      const warm = rnd() > 0.5;
      rg.addColorStop(0, warm ? 'rgba(214,200,176,0.16)' : 'rgba(246,242,232,0.18)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(px, py, rad, 0, 6.2832); c.fill();
    }
    // 굵은 주결 — 부드러운 그림자로 깊이를 준다
    c.save();
    c.shadowBlur = 16; c.shadowColor = 'rgba(120,108,88,0.30)';
    for (let i = 0; i < 6; i++) {
      const startX = x + rnd() * w, startY = y - 20;
      c.strokeStyle = `rgba(${150 + rnd() * 30 | 0},${138 + rnd() * 26 | 0},${118 + rnd() * 22 | 0},${0.20 + rnd() * 0.20})`;
      c.lineWidth = 2 + rnd() * 7;
      c.beginPath(); c.moveTo(startX, startY);
      let px = startX, py = startY;
      for (let k = 0; k < 8; k++) {
        px += (rnd() - 0.45) * 110; py += (h + 40) / 8;
        c.lineTo(px, py);
      }
      c.stroke();
    }
    c.restore();
    // 잔결 — 가느다란 실금
    for (let i = 0; i < 90; i++) {
      c.strokeStyle = `rgba(${170 + rnd() * 40 | 0},${160 + rnd() * 34 | 0},${142 + rnd() * 30 | 0},${0.10 + rnd() * 0.18})`;
      c.lineWidth = 0.6 + rnd() * 1.4;
      let px = x + rnd() * w, py = y + rnd() * h;
      c.beginPath(); c.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += (rnd() - 0.5) * 46; py += (rnd() - 0.5) * 46; c.lineTo(px, py); }
      c.stroke();
    }
    // 밝은 결정 반짝임
    for (let i = 0; i < 500; i++) {
      const px = x + rnd() * w, py = y + rnd() * h;
      c.fillStyle = `rgba(255,252,244,${0.05 + rnd() * 0.16})`;
      c.beginPath(); c.arc(px, py, 0.5 + rnd() * 2.4, 0, 6.2832); c.fill();
    }
    // 표면 광택 하이라이트
    const sheen = c.createLinearGradient(x, y, x + w * 0.4, y + h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(0.4, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(1, 'rgba(255,248,236,0.10)');
    c.fillStyle = sheen; c.fillRect(x, y, w, h);

    // 러프니스: 광택 바닥(짙은 값) + 결을 따라 약간 거친 부분
    r.fillStyle = '#242424'; r.fillRect(x, y, w, h);
    for (let i = 0; i < 900; i++) {
      const v = 30 + Math.floor(rnd() * 46);
      r.fillStyle = `rgba(${v},${v},${v},${0.10 + rnd() * 0.22})`;
      r.beginPath(); r.arc(x + rnd() * w, y + rnd() * h, 2 + rnd() * 7, 0, 6.2832); r.fill();
    }
    // 줄눈 (얇은 골드 그라우트)
    c.strokeStyle = 'rgba(168,148,112,0.5)'; c.lineWidth = 2.5; c.strokeRect(tx * T + 1.2, ty * T + 1.2, T - 2.4, T - 2.4);
  }
  return {
    map: textureFrom(col, { repeat: [3.2, 3.6] }),
    roughnessMap: textureFrom(rgh, { repeat: [3.2, 3.6], srgb: false }),
  };
}

export function parquetTex() {
  const S = 768, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(37);
  x.fillStyle = '#5a3f28'; x.fillRect(0, 0, S, S);
  const bh = 34;
  for (let row = 0; row < S / bh; row++) {
    const off = (row % 2) * 96;
    for (let col = -1; col < S / 192 + 1; col++) {
      const px = col * 192 + off, py = row * bh;
      const t = 0.78 + rnd() * 0.34;
      x.fillStyle = `rgb(${Math.round(126 * t)},${Math.round(88 * t)},${Math.round(56 * t)})`;
      x.fillRect(px + 1, py + 1, 190, bh - 2);
      for (let i = 0; i < 6; i++) {
        x.strokeStyle = `rgba(48,28,12,${0.05 + rnd() * 0.13})`;
        x.lineWidth = 0.8;
        x.beginPath(); x.moveTo(px, py + rnd() * bh);
        for (let s = 1; s <= 4; s++) x.lineTo(px + (190 / 4) * s, py + rnd() * bh);
        x.stroke();
      }
      x.strokeStyle = 'rgba(36,20,10,0.5)'; x.lineWidth = 1.6; x.strokeRect(px, py, 192, bh);
    }
  }
  return textureFrom(c, { repeat: [6, 7] });
}

export function wallTex() {
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f4ece0'); g.addColorStop(0.55, '#e9e0d1'); g.addColorStop(1, '#dcd1be');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(17);
  // 리넨 같은 미세 세로결
  for (let i = 0; i < 2600; i++) {
    const v = 196 + rnd() * 46;
    x.strokeStyle = `rgba(${v},${v - 8},${v - 26},${0.05 + rnd() * 0.08})`;
    x.lineWidth = 0.6;
    x.beginPath(); x.moveTo(rnd() * W, rnd() * H); x.lineTo(rnd() * W, rnd() * H + 24); x.stroke();
  }
  for (let i = 0; i < 1400; i++) {
    const v = 210 + rnd() * 30;
    x.fillStyle = `rgba(${v},${v - 6},${v - 20},${0.03 + rnd() * 0.06})`;
    x.beginPath(); x.arc(rnd() * W, rnd() * H, 1 + rnd() * 4, 0, 6.2832); x.fill();
  }
  return textureFrom(c, { repeat: [3, 1] });
}

export function ceilingTex() {
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#efeade'; x.fillRect(0, 0, W, H);
  const rnd = R(66);
  for (let i = 0; i < 4000; i++) {
    const v = 226 + rnd() * 26;
    x.fillStyle = `rgba(${v},${v - 3},${v - 12},${0.05 + rnd() * 0.08})`;
    x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.5 + rnd() * 2.2, 0, 6.2832); x.fill();
  }
  x.strokeStyle = 'rgba(160,150,132,0.16)'; x.lineWidth = 2;
  x.strokeRect(0, 0, W, H);
  return textureFrom(c, { repeat: [5, 7] });
}


export function brassTex() {
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f3e0b4'); g.addColorStop(0.32, '#d3ad67'); g.addColorStop(0.55, '#f6e8c4'); g.addColorStop(1, '#b08f4e');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(12);
  for (let i = 0; i < 2600; i++) {
    const y = rnd() * H;
    x.strokeStyle = rnd() > 0.45 ? `rgba(255,250,228,${0.02 + rnd() * 0.10})` : `rgba(120,92,40,${0.02 + rnd() * 0.08})`;
    x.lineWidth = 0.5 + rnd() * 1.2;
    x.beginPath(); x.moveTo(rnd() * W, y); x.lineTo(rnd() * W, y + (rnd() - 0.5) * 2.5); x.stroke();
  }
  return textureFrom(c);
}

export function steelTex() {
  const W = 256, H = 256, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#cfd3d6'); g.addColorStop(0.4, '#aeb4ba'); g.addColorStop(1, '#8e959c');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(23);
  for (let i = 0; i < 1400; i++) {
    const y = rnd() * H, al = 0.02 + rnd() * 0.09;
    x.strokeStyle = rnd() > 0.5 ? `rgba(255,255,255,${al})` : `rgba(40,46,54,${al})`;
    x.lineWidth = 0.5 + rnd();
    x.beginPath(); x.moveTo(rnd() * W, y); x.lineTo(rnd() * W, y + (rnd() - 0.5) * 2); x.stroke();
  }
  return textureFrom(c);
}

export function carpetTex() {
  const S = 256, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(9);
  x.fillStyle = '#2f3238'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = 36 + rnd() * 40;
    x.fillStyle = `rgba(${v},${v - 2},${v + 5},${0.25 + rnd() * 0.4})`;
    x.fillRect(rnd() * S, rnd() * S, 1, 1);
  }
  return textureFrom(c, { repeat: [3, 3] });
}

export function cardboardTex() {
  const S = 256, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(55);
  x.fillStyle = '#c9a878'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = 150 + rnd() * 60;
    x.fillStyle = `rgba(${v + 20},${v},${v - 40},${0.06 + rnd() * 0.12})`;
    x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 3, 1 + rnd() * 2);
  }
  x.strokeStyle = 'rgba(120,90,50,0.5)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, 40); x.lineTo(S, 40); x.stroke();
  return textureFrom(c, { repeat: [1, 1] });
}

/* ================= 우드 베니어 ================= */
export function woodTex(base = '#5a3f28', repeat = [2, 2], seed = 21) {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(seed);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const px = rnd() * S;
    const v = rnd();
    x.strokeStyle = v > 0.5 ? `rgba(255,226,190,${0.02 + rnd() * 0.07})` : `rgba(24,12,4,${0.04 + rnd() * 0.14})`;
    x.lineWidth = 0.7 + rnd() * 2.6;
    x.beginPath();
    let py = -10, pxx = px;
    x.moveTo(pxx, py);
    while (py < S + 10) { py += 24; pxx += (rnd() - 0.5) * 6; x.lineTo(pxx, py); }
    x.stroke();
  }
  // 결눈 (옹이 자국)
  for (let i = 0; i < 5; i++) {
    const px = rnd() * S, py = rnd() * S;
    for (let k = 0; k < 6; k++) {
      x.strokeStyle = `rgba(30,16,6,${0.10 + rnd() * 0.12})`;
      x.lineWidth = 1.2;
      x.beginPath(); x.ellipse(px, py, 4 + k * 3.2, 12 + k * 8, rnd() * 0.4, 0, 6.2832); x.stroke();
    }
  }
  // 패널 이음새
  x.strokeStyle = 'rgba(18,10,4,0.55)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(0, S / 2); x.lineTo(S, S / 2); x.stroke();
  return textureFrom(c, { repeat });
}

/* ================= 홈을 판 세로 플루트 ================= */
export function flutedTex(base = '#f2ebdd', ribs = 14) {
  const W = 512, H = 256, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, W, H);
  const bw = W / ribs;
  for (let i = 0; i < ribs; i++) {
    const g = x.createLinearGradient(i * bw, 0, (i + 1) * bw, 0);
    g.addColorStop(0, 'rgba(30,24,16,0.34)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.86, 'rgba(60,48,32,0.20)');
    g.addColorStop(1, 'rgba(30,24,16,0.34)');
    x.fillStyle = g; x.fillRect(i * bw, 0, bw, H);
  }
  return textureFrom(c, { repeat: [1, 1] });
}

/* ================= 짙은 석재 상판 ================= */
export function stoneTex(base = '#2a2a2e') {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(404);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) {
    x.strokeStyle = `rgba(226,220,206,${0.05 + rnd() * 0.16})`;
    x.lineWidth = 0.6 + rnd() * 2.4;
    let px = rnd() * S, py = rnd() * S;
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 5; k++) { px += (rnd() - 0.5) * 120; py += (rnd() - 0.5) * 120; x.lineTo(px, py); }
    x.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    const v = 30 + rnd() * 40;
    x.fillStyle = `rgba(${v},${v},${v},${0.1 + rnd() * 0.2})`;
    x.beginPath(); x.arc(rnd() * S, rnd() * S, 0.6 + rnd() * 2, 0, 6.2832); x.fill();
  }
  return textureFrom(c, { repeat: [2, 2] });
}

/* ================= 테라조 타일 ================= */
export function terrazzoTex(base = '#eae2d3') {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(76);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const chips = ['rgba(120,104,84,0.55)', 'rgba(72,64,56,0.5)', 'rgba(255,252,244,0.85)', 'rgba(176,150,112,0.55)', 'rgba(150,158,150,0.45)'];
  for (let i = 0; i < 900; i++) {
    x.fillStyle = chips[Math.floor(rnd() * chips.length)];
    const px = rnd() * S, py = rnd() * S, rr = 1.4 + rnd() * 6.5;
    x.beginPath();
    x.moveTo(px + rr, py);
    for (let k = 1; k < 6; k++) {
      const a = (k / 6) * 6.2832, rad = rr * (0.6 + rnd() * 0.7);
      x.lineTo(px + Math.cos(a) * rad, py + Math.sin(a) * rad);
    }
    x.closePath(); x.fill();
  }
  for (let i = 0; i <= 2; i++) {
    x.strokeStyle = 'rgba(160,148,128,0.35)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(i * S / 2, 0); x.lineTo(i * S / 2, S); x.stroke();
    x.beginPath(); x.moveTo(0, i * S / 2); x.lineTo(S, i * S / 2); x.stroke();
  }
  return textureFrom(c, { repeat: [2, 2] });
}

/* ================= 환경 반사 (에쿼레엑트) ================= */
export function envCanvas() {
  const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#211d18');
  g.addColorStop(0.24, '#4a3f31');
  g.addColorStop(0.44, '#a8916f');
  g.addColorStop(0.52, '#fff0d2');
  g.addColorStop(0.62, '#e2c9a2');
  g.addColorStop(0.78, '#8c7a5f');
  g.addColorStop(1, '#2b261f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 천장 조명 밴드 (반사에 길게 비친다)
  const rnd = R(12);
  for (let i = 0; i < 7; i++) {
    const y = 40 + i * 22;
    x.fillStyle = `rgba(255,244,220,${0.10 + rnd() * 0.12})`;
    x.fillRect(0, y, W, 3 + rnd() * 5);
  }
  // 유리 쇼윈도 느낌의 세로 하이라이트
  for (let i = 0; i < 24; i++) {
    const px = rnd() * W, w = 8 + rnd() * 46;
    const grd = x.createLinearGradient(px, 0, px + w, 0);
    grd.addColorStop(0, 'rgba(255,240,214,0)');
    grd.addColorStop(0.5, `rgba(255,246,228,${0.06 + rnd() * 0.12})`);
    grd.addColorStop(1, 'rgba(255,240,214,0)');
    x.fillStyle = grd; x.fillRect(px, 120 + rnd() * 90, w, 150 + rnd() * 90);
  }
  // 따뜻한 램프 글로우
  for (let i = 0; i < 10; i++) {
    const px = rnd() * W, py = 150 + rnd() * 140, rad = 40 + rnd() * 90;
    const rg = x.createRadialGradient(px, py, 0, px, py, rad);
    rg.addColorStop(0, 'rgba(255,238,206,0.55)');
    rg.addColorStop(1, 'rgba(255,238,206,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill();
  }
  return c;
}

/* ================= 상품 라벨 ================= */
export function productLabelCanvas(p) {
  const W = 512, H = 640, c = cv(W, H), x = c.getContext('2d');
  const light = lum(p.color) > 0.55;
  const ink = light ? '#22201c' : '#fbf6ea';
  const g = x.createLinearGradient(0, 0, W * 0.4, 512);
  g.addColorStop(0, shade(p.color, 1.14)); g.addColorStop(0.55, p.color); g.addColorStop(1, shade(p.color, 0.84));
  x.fillStyle = g; x.fillRect(0, 0, W, 512);

  const rnd = R(p.name.length * 31 + 7);
  x.save(); x.globalAlpha = light ? 0.08 : 0.12;
  for (let i = 0; i < 22; i++) {
    x.strokeStyle = light ? '#000' : '#fff'; x.lineWidth = 1 + rnd() * 2;
    x.beginPath(); x.arc(W * (0.1 + rnd() * 0.8), 300 + rnd() * 190, 30 + rnd() * 90, 0, 6.2832); x.stroke();
  }
  x.restore();

  // 상단 브랜드 바
  x.fillStyle = p.accent; x.fillRect(0, 0, W, 66);
  x.fillStyle = lum(p.accent) > 0.55 ? '#22201c' : '#fff';
  x.font = `600 26px ${SFONT}`; x.textBaseline = 'middle';
  x.fillText(p.brand, 22, 34);
  x.font = `600 15px ${KFONT}`; x.textAlign = 'right';
  x.fillText(p.deptName, W - 22, 35); x.textAlign = 'left';

  // 이름
  x.textBaseline = 'alphabetic'; x.fillStyle = ink;
  x.font = `600 52px ${KFONT}`;
  const lines = wrapText(x, p.name, W - 70, 52, '600');
  let ny = 150;
  lines.forEach((line) => { x.fillText(line, 30, ny); ny += 56; });
  x.font = `500 21px ${KFONT}`; x.globalAlpha = 0.8; x.fillText(p.sub, 32, ny + 4); x.globalAlpha = 1;

  drawIllu(x, p, 190, 388, 1);

  // 가격 배지
  x.save(); x.translate(408, 392);
  x.fillStyle = '#fffdf5'; x.beginPath(); x.arc(0, 0, 62, 0, 6.2832); x.fill();
  x.strokeStyle = p.accent; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 59, 0, 6.2832); x.stroke();
  x.fillStyle = '#22201c'; x.textAlign = 'center';
  x.font = `600 17px ${KFONT}`; x.fillText('PRICE', 0, -18);
  x.font = `600 30px ${KFONT}`; x.fillText(`${p.price.toLocaleString()}`, 0, 16);
  x.font = `600 14px ${KFONT}`; x.fillText('KRW', 0, 38);
  x.restore(); x.textAlign = 'left';

  if (p.badge) {
    x.save(); x.translate(96, 318); x.rotate(-0.1);
    x.fillStyle = '#f4e3b6'; roundRect(x, -48, -24, 96, 46, 8); x.fill();
    x.strokeStyle = '#a9853f'; x.lineWidth = 2.5; roundRect(x, -48, -24, 96, 46, 8); x.stroke();
    x.fillStyle = '#5a4520'; x.font = `700 24px ${KFONT}`; x.textAlign = 'center'; x.fillText(p.badge, 0, 8);
    x.restore(); x.textAlign = 'left';
  }

  // 바코드
  x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(28, 448, 132, 52);
  x.fillStyle = '#1c1c1c';
  const br = R(p.price);
  let bx = 34;
  while (bx < 154) { const bw = 1 + Math.floor(br() * 3); if (br() > 0.3) x.fillRect(bx, 454, bw, 34); bx += bw + 1 + Math.floor(br() * 3); }
  x.font = `600 12px ${KFONT}`; x.fillStyle = '#333'; x.fillText('880' + (p.price % 1000000), 36, 496);

  x.fillStyle = p.color; x.fillRect(0, 512, W, 128);
  x.fillStyle = shade(p.color, 0.9); x.fillRect(0, 512, W, 6);
  return c;
}

function wrapText(ctx, text, maxW, size, weight) {
  ctx.font = `${weight || 600} ${size}px ${KFONT}`;
  const words = text.split(' ');
  const lines = []; let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

function drawIllu(x, p, cx, cy, s) {
  x.save(); x.translate(cx, cy); x.scale(s, s);
  const A = p.accent;
  switch (p.art) {
    case 'tube': {
      x.fillStyle = '#f6f1e6'; roundRect(x, -34, -74, 68, 148, 10); x.fill();
      x.fillStyle = A; x.fillRect(-34, -20, 68, 24);
      x.fillStyle = '#d9d2c4'; roundRect(x, -22, -88, 44, 18, 4); x.fill();
      x.fillStyle = '#2a2620'; x.beginPath(); x.arc(0, 40, 20, 0, 6.28); x.fill();
      x.fillStyle = A; x.beginPath(); x.arc(0, 40, 16, 0, 6.28); x.fill();
      break;
    }
    case 'smallbox': {
      x.fillStyle = A; roundRect(x, -46, -58, 92, 116, 8); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(-46, -6, 92, 16);
      x.fillStyle = '#fff'; x.font = `600 17px ${SFONT}`; x.textAlign = 'center'; x.fillText('BALM', 0, 40); x.textAlign = 'left';
      break;
    }
    case 'flacon': {
      x.fillStyle = 'rgba(240,225,200,0.6)'; roundRect(x, -40, -40, 80, 104, 10); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.55)'; roundRect(x, -34, -32, 14, 86, 7); x.fill();
      x.fillStyle = '#c9a45c'; x.fillRect(-14, -64, 28, 26);
      x.fillStyle = '#8a6b33'; x.fillRect(-17, -72, 34, 10);
      x.fillStyle = 'rgba(255,255,255,0.5)'; x.fillRect(-30, 26, 60, 3);
      break;
    }
    case 'bag': {
      x.fillStyle = A; roundRect(x, -58, -26, 116, 96, 10); x.fill();
      x.strokeStyle = '#3d2a18'; x.lineWidth = 7;
      x.beginPath(); x.arc(0, -26, 32, Math.PI, 0); x.stroke();
      x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(-58, -8, 116, 6);
      x.fillStyle = '#e8c98a'; x.fillRect(-10, -2, 20, 14);
      break;
    }
    case 'fold': {
      for (let i = 0; i < 4; i++) {
        x.fillStyle = i % 2 ? shade(p.color, 0.94) : shade(p.color, 1.06);
        roundRect(x, -62 + i * 2, -34 + i * 20, 124 - i * 4, 18, 5); x.fill();
      }
      x.fillStyle = A; x.fillRect(-62, -14, 124, 6);
      x.strokeStyle = 'rgba(90,70,40,0.35)'; x.lineWidth = 2;
      for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(-60 + i * 12, -34); x.lineTo(-60 + i * 12, 46); x.stroke(); }
      break;
    }
    case 'glasses': {
      x.strokeStyle = '#2b2620'; x.lineWidth = 8;
      x.beginPath(); x.arc(-30, 0, 26, 0, 6.28); x.stroke();
      x.beginPath(); x.arc(30, 0, 26, 0, 6.28); x.stroke();
      x.beginPath(); x.moveTo(-4, 0); x.lineTo(4, 0); x.stroke();
      x.beginPath(); x.moveTo(-56, -4); x.lineTo(-84, -20); x.stroke();
      x.beginPath(); x.moveTo(56, -4); x.lineTo(84, -20); x.stroke();
      x.fillStyle = 'rgba(160,200,220,0.45)';
      x.beginPath(); x.arc(-30, 0, 23, 0, 6.28); x.fill();
      x.beginPath(); x.arc(30, 0, 23, 0, 6.28); x.fill();
      break;
    }
    case 'wallet': {
      x.fillStyle = A; roundRect(x, -54, -34, 108, 76, 8); x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2; x.setLineDash([5, 5]);
      roundRect(x, -46, -26, 92, 60, 6); x.stroke(); x.setLineDash([]);
      x.fillStyle = '#e8c98a'; x.fillRect(-10, 6, 20, 12);
      break;
    }
    case 'cup': {
      x.fillStyle = '#f7f3ea';
      x.beginPath(); x.moveTo(-42, -40); x.lineTo(42, -40); x.lineTo(32, 62); x.lineTo(-32, 62); x.closePath(); x.fill();
      x.fillStyle = A; x.fillRect(-42, -6, 84, 22);
      x.fillStyle = '#4a3524'; x.fillRect(-44, -54, 88, 16);
      x.fillStyle = 'rgba(90,60,40,0.25)'; x.beginPath(); x.ellipse(0, -40, 42, 8, 0, 0, 6.28); x.fill();
      break;
    }
    case 'pastry': {
      x.strokeStyle = '#c98a3c'; x.lineWidth = 34; x.lineCap = 'round';
      x.beginPath(); x.arc(0, 6, 46, Math.PI * 0.15, Math.PI * 0.85, false); x.stroke();
      x.strokeStyle = '#e8b46a'; x.lineWidth = 20;
      x.beginPath(); x.arc(0, 6, 46, Math.PI * 0.18, Math.PI * 0.82, false); x.stroke();
      x.strokeStyle = 'rgba(120,70,30,0.35)'; x.lineWidth = 3;
      for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(-30 + i * 15, -20); x.lineTo(-34 + i * 15, 24); x.stroke(); }
      break;
    }
    case 'plate': {
      x.fillStyle = '#f4efe2'; x.beginPath(); x.ellipse(0, 14, 78, 40, 0, 0, 6.2832); x.fill();
      x.fillStyle = '#e2d9c4'; x.beginPath(); x.ellipse(0, 10, 62, 30, 0, 0, 6.2832); x.fill();
      x.strokeStyle = '#e0a34d'; x.lineWidth = 5; x.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * 0.8 + i * 0.4;
        x.beginPath(); x.arc(Math.cos(a) * 20, 6 + Math.sin(a) * 8, 26, 0, Math.PI * 1.4); x.stroke();
      }
      x.fillStyle = '#c4442f'; x.beginPath(); x.arc(24, -2, 9, 0, 6.28); x.fill();
      x.fillStyle = '#5c8f45'; x.beginPath(); x.arc(-20, -4, 7, 0, 6.28); x.fill();
      break;
    }
    case 'candle': {
      x.fillStyle = 'rgba(180,150,120,0.35)'; roundRect(x, -40, -20, 80, 82, 8); x.fill();
      x.fillStyle = '#f0e6d2'; roundRect(x, -34, -14, 68, 72, 6); x.fill();
      x.fillStyle = '#c9a45c'; x.fillRect(-38, -22, 76, 12);
      x.strokeStyle = '#3a2f24'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -22); x.lineTo(0, -44); x.stroke();
      x.fillStyle = '#ffcf6a'; x.beginPath(); x.ellipse(0, -52, 9, 15, 0, 0, 6.28); x.fill();
      x.fillStyle = 'rgba(255,240,200,0.7)'; x.beginPath(); x.ellipse(0, -50, 4, 8, 0, 0, 6.28); x.fill();
      break;
    }
    case 'lamp': {
      x.fillStyle = '#2c2a26'; x.fillRect(-6, 0, 12, 50);
      x.beginPath(); x.ellipse(0, 52, 30, 8, 0, 0, 6.28); x.fill();
      x.fillStyle = 'rgba(255,232,180,0.85)';
      x.beginPath(); x.moveTo(-44, 6); x.lineTo(44, 6); x.lineTo(28, -46); x.lineTo(-28, -46); x.closePath(); x.fill();
      x.fillStyle = '#c9a45c'; x.fillRect(-30, -48, 60, 6);
      x.fillStyle = 'rgba(255,245,210,0.6)'; x.beginPath(); x.ellipse(0, 2, 30, 8, 0, 0, 6.28); x.fill();
      break;
    }
    case 'vase': {
      x.fillStyle = '#dcd3c2';
      x.beginPath(); x.moveTo(-18, -52); x.lineTo(18, -52); x.bezierCurveTo(46, -20, 44, 30, 26, 56);
      x.lineTo(-26, 56); x.bezierCurveTo(-44, 30, -46, -20, -18, -52); x.fill();
      x.fillStyle = 'rgba(120,110,95,0.25)'; x.beginPath(); x.ellipse(0, 56, 26, 7, 0, 0, 6.28); x.fill();
      x.strokeStyle = '#5c7a4a'; x.lineWidth = 4;
      for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(0, -52); x.bezierCurveTo(-14 + i * 14, -82, 6 + i * 10, -92, -4 + i * 12, -110); x.stroke(); }
      x.fillStyle = '#8fae72'; x.beginPath(); x.arc(-6, -110, 8, 0, 6.28); x.fill();
      break;
    }
    case 'throw': {
      for (let i = 0; i < 3; i++) {
        x.fillStyle = i % 2 ? shade(p.color, 0.92) : shade(p.color, 1.05);
        roundRect(x, -58 + i * 3, 10 + i * 18, 116 - i * 6, 20, 6); x.fill();
      }
      x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 2;
      for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(-54 + i * 17, -24); x.lineTo(-54 + i * 17, 46); x.stroke(); }
      x.fillStyle = A; x.fillRect(-58, -26, 116, 8);
      break;
    }
    default: {
      x.fillStyle = A; x.beginPath(); x.arc(0, 0, 60, 0, 6.28); x.fill();
    }
  }
  x.restore();
}

export function productAtlas(p) {
  return textureFrom(productLabelCanvas(p), { wrap: THREE.ClampToEdgeWrapping });
}

export function wrapCanvas(p) {
  const W = 512, H = 256, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, shade(p.color, 1.1)); g.addColorStop(0.5, p.color); g.addColorStop(1, shade(p.color, 0.86));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = p.accent; x.fillRect(0, 70, W, 14); x.fillRect(0, 168, W, 14);
  x.fillStyle = lum(p.color) > 0.55 ? '#22201c' : '#fff';
  x.font = `600 38px ${KFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(p.name, W * 0.25, 128); x.fillText(p.name, W * 0.75, 128);
  x.font = `500 16px ${SFONT}`; x.fillText(p.brand, W * 0.25, 30); x.fillText(p.brand, W * 0.75, 30);
  x.textAlign = 'left';
  return c;
}

export function priceRailTex(p) {
  const W = 512, H = 64, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#faf6ec'; x.fillRect(0, 0, W, H);
  x.fillStyle = p.accent; x.fillRect(0, 0, 8, H);
  x.fillStyle = '#2a2620'; x.font = `600 25px ${KFONT}`; x.textBaseline = 'middle';
  x.fillText(p.name, 20, H / 2 + 1);
  x.fillStyle = '#efe3c9'; x.fillRect(W - 150, 6, 140, H - 12);
  x.fillStyle = '#7a5a20'; x.font = `700 23px ${KFONT}`; x.textAlign = 'right';
  x.fillText(`${p.price.toLocaleString()}원`, W - 20, H / 2 + 1);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* ================= 간판 ================= */
export function signTex(main, sub, { bg = '#211f1b', fg = '#f4e8cd', accent = '#c9a45c', w = 1024, h = 256, serif = true } = {}) {
  const c = cv(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(bg, 1.35)); g.addColorStop(0.42, bg); g.addColorStop(1, shade(bg, 0.7));
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  // 브러시드 메탈 질감
  const rnd = R(main.length * 17 + 5);
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.012 + rnd() * 0.03})`;
    x.lineWidth = 0.6;
    const yy = rnd() * h;
    x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke();
  }
  // 이중 골드 프레임
  x.strokeStyle = 'rgba(201,164,92,0.85)'; x.lineWidth = 2.5; x.strokeRect(10, 10, w - 20, h - 20);
  x.strokeStyle = 'rgba(201,164,92,0.30)'; x.lineWidth = 1.2; x.strokeRect(17, 17, w - 34, h - 34);
  // 좌측 골드 룰 + 모노그램
  x.fillStyle = accent; x.fillRect(34, h * 0.26, 3, h * 0.48);
  const size0 = Math.round(h * (serif ? 0.3 : 0.31));
  // 우측 모노그램 원(지름 96 @ w-92) 자리를 침범하지 않는 최대 폭 — 넘치면 글자를 줄여 잘림 방지
  const maxW = Math.max(24, w - 62 - 152);
  const fitSize = (text, size, weight, family) => {
    x.font = `${weight} ${size}px ${family}`;
    const wide = x.measureText(text).width;
    if (!wide || wide <= maxW) return size;
    const fit = Math.max(9, Math.floor(size * maxW / wide));
    x.font = `${weight} ${fit}px ${family}`;
    return fit;
  };
  const spaced = main.split('').join('\u2009');
  x.fillStyle = fg; x.textBaseline = 'middle';
  // 자간을 넣어 고급스럽게 — 폭 초과 시 자동 축소
  fitSize(spaced, size0, 600, serif ? SFONT : KFONT);
  x.fillText(spaced, 62, sub ? h * 0.42 : h * 0.5);
  if (sub) {
    x.fillStyle = 'rgba(201,164,92,0.9)';
    x.fillRect(64, h * 0.63, Math.min(120, w * 0.16), 1.6);
    x.fillStyle = fg; x.globalAlpha = 0.72;
    fitSize(sub, Math.round(h * 0.115), 500, KFONT);
    x.fillText(sub, 64, h * 0.78); x.globalAlpha = 1;
  }
  x.strokeStyle = accent; x.lineWidth = 1.6;
  x.beginPath(); x.arc(w - 92, h / 2, 40, 0, 6.2832); x.stroke();
  x.strokeStyle = 'rgba(201,164,92,0.35)';
  x.beginPath(); x.arc(w - 92, h / 2, 48, 0, 6.2832); x.stroke();
  x.fillStyle = accent; x.font = `600 32px ${SFONT}`; x.textAlign = 'center';
  x.fillText('M', w - 92, h / 2 + 2); x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function brandPlateTex(brand, sub) {
  const W = 512, H = 160, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#f7f1e4'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#c9a45c'; x.lineWidth = 4; x.strokeRect(8, 8, W - 16, H - 16);
  x.fillStyle = '#2a2620'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `600 46px ${SFONT}`; x.fillText(brand, W / 2, 66);
  x.fillStyle = '#8a7c62'; x.font = `500 20px ${KFONT}`; x.fillText(sub, W / 2, 116);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function hoardingTex(label = 'COMING SOON', sub = '확장 공사 중') {
  const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, '#2a2622'); g.addColorStop(0.45, '#1d1a17'); g.addColorStop(1, '#141210');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 세로 플루트 유리
  const ribs = 26, bw = W / ribs;
  for (let i = 0; i < ribs; i++) {
    const rg = x.createLinearGradient(i * bw, 0, (i + 1) * bw, 0);
    rg.addColorStop(0, 'rgba(255,240,214,0.05)');
    rg.addColorStop(0.45, 'rgba(255,240,214,0.015)');
    rg.addColorStop(1, 'rgba(0,0,0,0.16)');
    x.fillStyle = rg; x.fillRect(i * bw, 0, bw, H);
  }
  // 상단 은은한 조명
  const top = x.createLinearGradient(0, 0, 0, H * 0.5);
  top.addColorStop(0, 'rgba(255,238,206,0.16)'); top.addColorStop(1, 'rgba(255,238,206,0)');
  x.fillStyle = top; x.fillRect(0, 0, W, H * 0.5);
  // 골드 프레임
  x.strokeStyle = 'rgba(214,178,110,0.85)'; x.lineWidth = 3; x.strokeRect(24, 24, W - 48, H - 48);
  x.strokeStyle = 'rgba(214,178,110,0.25)'; x.lineWidth = 1.4; x.strokeRect(36, 36, W - 72, H - 72);
  x.fillStyle = 'rgba(214,178,110,0.9)';
  x.fillRect(W / 2 - 46, H * 0.28, 92, 2);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#f4e8cd';
  x.font = `500 84px ${SFONT}`;
  x.fillText(label.split('').join('\u2009'), W / 2, H * 0.4);
  x.fillStyle = 'rgba(226,203,160,0.82)';
  x.font = `500 34px ${KFONT}`;
  x.fillText(sub, W / 2, H * 0.53);
  x.fillStyle = 'rgba(214,178,110,0.75)';
  x.font = `500 22px ${SFONT}`;
  x.fillText('MAISON JIYUN  ·  DEPARTMENTS', W / 2, H * 0.68);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function menuBoardTex(title, sub, items) {
  const W = 768, H = 512, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#1d1a16'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(201,164,92,0.45)'; x.lineWidth = 3; x.strokeRect(16, 16, W - 32, H - 32);
  x.fillStyle = '#f4e8cd'; x.font = `600 52px ${SFONT}`; x.fillText(title, 44, 92);
  x.fillStyle = '#c9a45c'; x.font = `500 22px ${KFONT}`; x.fillText(sub, 46, 128);
  x.strokeStyle = 'rgba(201,164,92,0.3)'; x.beginPath(); x.moveTo(44, 152); x.lineTo(W - 44, 152); x.stroke();
  items.forEach((it, i) => {
    const y = 210 + i * 88;
    x.fillStyle = '#f7f1e4'; x.font = `500 34px ${KFONT}`; x.fillText(it[0], 46, y);
    x.fillStyle = '#c9a45c'; x.font = `600 32px ${KFONT}`; x.textAlign = 'right'; x.fillText(it[1], W - 48, y); x.textAlign = 'left';
    x.strokeStyle = 'rgba(255,255,255,0.06)'; x.beginPath(); x.moveTo(44, y + 26); x.lineTo(W - 44, y + 26); x.stroke();
  });
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function posterTex(seed = 1) {
  const W = 512, H = 720, c = cv(W, H), x = c.getContext('2d');
  const rnd = R(seed * 13 + 3);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, ['#f7f0e0', '#efe6d2', '#f2e8d8'][seed % 3]);
  g.addColorStop(1, ['#e5d8bd', '#ddcfb2', '#e8dcc4'][seed % 3]);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = ['#2a2620', '#4a3a28', '#3a2f26'][seed % 3];
  x.font = `600 62px ${SFONT}`; x.textAlign = 'center';
  x.fillText(['MAISON', 'ATELIER', 'ODE'][seed % 3], W / 2, 110);
  x.font = `500 26px ${KFONT}`; x.fillText(['AUTUMN EDIT', 'NEW COLLECTION', 'GIFT GUIDE'][seed % 3], W / 2, 152);
  // 추상 오브제
  x.save(); x.translate(W / 2, 400);
  for (let i = 0; i < 5; i++) {
    x.fillStyle = `rgba(${150 + rnd() * 70},${120 + rnd() * 60},${80 + rnd() * 50},${0.35 + rnd() * 0.4})`;
    x.beginPath(); x.ellipse((rnd() - 0.5) * 180, (rnd() - 0.5) * 180, 30 + rnd() * 70, 30 + rnd() * 90, rnd() * 3, 0, 6.2832); x.fill();
  }
  x.restore();
  x.textAlign = 'left';
  x.fillStyle = '#6b5b42'; x.font = `500 22px ${KFONT}`; x.fillText('1F · 2F  MAISON JIYUN', 40, H - 44);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function posCanvas() {
  const W = 512, H = 320, c = cv(W, H);
  return { canvas: c, ctx: c.getContext('2d') };
}

export function drawPOS(ctx, W, H, info) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#20211c'); g.addColorStop(1, '#13140f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2c2a22'; ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = '#d9bc7d'; ctx.font = `600 19px ${SFONT}`; ctx.fillText('MAISON JIYUN', 16, 31);
  ctx.fillStyle = '#9b8f6f'; ctx.textAlign = 'right'; ctx.font = `500 14px ${KFONT}`;
  ctx.fillText(info.customer ? '고객 응대중' : '대기', W - 16, 30); ctx.textAlign = 'left';

  ctx.fillStyle = '#17180f' === '' ? '#000' : 'rgba(255,255,255,0.04)'; ctx.fillRect(12, 56, W - 24, 158);
  ctx.strokeStyle = 'rgba(201,164,92,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(12, 56, W - 24, 158);
  ctx.font = `500 13px ${KFONT}`; ctx.fillStyle = '#a89a78';
  ctx.fillText('상품', 26, 80); ctx.textAlign = 'right'; ctx.fillText('금액', W - 26, 80); ctx.textAlign = 'left';
  info.lines.slice(-4).forEach((l, i) => {
    const y = 110 + i * 28;
    ctx.fillStyle = '#f0e7d2'; ctx.font = `500 16px ${KFONT}`; ctx.fillText(l.name, 26, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#e2c383'; ctx.font = `500 16px ${KFONT}`; ctx.fillText(l.price.toLocaleString(), W - 26, y); ctx.textAlign = 'left';
  });
  ctx.strokeStyle = 'rgba(201,164,92,0.25)'; ctx.beginPath(); ctx.moveTo(12, 222); ctx.lineTo(W - 12, 222); ctx.stroke();
  ctx.fillStyle = '#a89a78'; ctx.font = `500 13px ${KFONT}`; ctx.fillText('합계', 26, 250);
  ctx.textAlign = 'right'; ctx.fillStyle = '#f3dfa9'; ctx.font = `600 32px ${KFONT}`;
  ctx.fillText('₩' + info.total.toLocaleString(), W - 24, 256); ctx.textAlign = 'left';
  ctx.fillStyle = '#2f6b4a'; roundRect(ctx, W - 172, 268, 146, 40, 8); ctx.fill();
  ctx.fillStyle = '#eaffef'; ctx.font = `600 16px ${KFONT}`; ctx.textAlign = 'center';
  ctx.fillText(info.customer ? (info.wrap ? '선물 포장' : '결제 대기') : '영업중', W - 99, 294); ctx.textAlign = 'left';
}

export function bubbleTex(text) {
  const W = 384, H = 168, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.save(); x.shadowColor = 'rgba(0,0,0,0.4)'; x.shadowBlur = 14; x.shadowOffsetY = 5;
  x.fillStyle = 'rgba(252,248,238,0.97)'; roundRect(x, 12, 12, W - 24, 108, 22); x.fill();
  x.restore();
  x.fillStyle = 'rgba(252,248,238,0.97)';
  x.beginPath(); x.moveTo(W / 2 - 16, 116); x.lineTo(W / 2 + 16, 116); x.lineTo(W / 2, 148); x.closePath(); x.fill();
  x.fillStyle = '#2a2620'; x.font = `600 28px ${KFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const lines = wrapText(x, text, W - 60, 28, '600');
  lines.forEach((l, i) => x.fillText(l, W / 2, 66 + (i - (lines.length - 1) / 2) * 34));
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function blobShadowTex() {
  const S = 128, c = cv(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.55, 'rgba(0,0,0,0.24)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function glowTex() {
  const S = 128, c = cv(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,246,224,1)'); g.addColorStop(0.35, 'rgba(255,235,190,0.45)'); g.addColorStop(1, 'rgba(255,220,160,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function skyTex(dusk = true) {
  const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  if (dusk) {
    g.addColorStop(0, '#0b1026'); g.addColorStop(0.4, '#22304f'); g.addColorStop(0.68, '#7c6a80');
    g.addColorStop(0.86, '#d9945f'); g.addColorStop(1, '#f5c18a');
  } else {
    g.addColorStop(0, '#dfeaf5'); g.addColorStop(0.7, '#f2e6d4'); g.addColorStop(1, '#f7d9b0');
  }
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(88);
  for (let i = 0; i < 120; i++) {
    const y = rnd() * H * 0.5;
    x.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.5 * (1 - y / H)})`;
    x.beginPath(); x.arc(rnd() * W, y, rnd() * 1.2 + 0.3, 0, 6.2832); x.fill();
  }
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function buildingTex(seed = 3, litRatio = 0.5) {
  const W = 512, H = 1024, c = cv(W, H), x = c.getContext('2d');
  const rnd = R(seed);
  x.fillStyle = '#1b2430'; x.fillRect(0, 0, W, H);
  const cols = 6, rows = 14, cw = W / cols, ch = H / rows;
  for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
    const lit = rnd() < litRatio;
    const px = cc * cw + 8, py = r * ch + 8, w = cw - 16, h = ch - 18;
    if (lit) {
      const gr = x.createLinearGradient(px, py, px, py + h);
      if (rnd() > 0.25) { gr.addColorStop(0, '#ffe1a6'); gr.addColorStop(1, '#e8a860'); }
      else { gr.addColorStop(0, '#cfe6ff'); gr.addColorStop(1, '#8fb6d8'); }
      x.fillStyle = gr; x.fillRect(px, py, w, h);
    } else {
      x.fillStyle = `rgba(${26 + rnd() * 20},${34 + rnd() * 22},${44 + rnd() * 26},0.9)`;
      x.fillRect(px, py, w, h);
    }
    x.strokeStyle = 'rgba(10,14,20,0.7)'; x.lineWidth = 2; x.strokeRect(px, py, w, h);
  }
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function asphaltTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(91);
  x.fillStyle = '#33363a'; x.fillRect(0, 0, S, S);
  speckle(x, S, S, 9000, 4, 0.14, 1.5);
  return textureFrom(c, { repeat: [4, 4] });
}

export function sidewalkTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(64);
  x.fillStyle = '#8d8a82'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const px = i * 256 + 3, py = j * 256 + 3;
    x.fillStyle = `rgb(${132 + Math.floor(rnd() * 16)},${128 + Math.floor(rnd() * 16)},${118 + Math.floor(rnd() * 14)})`;
    x.fillRect(px, py, 250, 250);
  }
  return textureFrom(c, { repeat: [3, 2] });
}

export function deliveryPadTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  x.fillStyle = 'rgba(201,164,92,0.08)'; x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(201,164,92,0.8)'; x.lineWidth = 12; x.setLineDash([48, 26]);
  x.strokeRect(14, 14, S - 28, S - 28); x.setLineDash([]);
  x.fillStyle = 'rgba(201,164,92,0.72)'; x.font = `600 66px ${KFONT}`; x.textAlign = 'center'; x.fillText('입고', S / 2, S / 2 + 4);
  x.font = `500 28px ${SFONT}`; x.fillText('DELIVERY', S / 2, S / 2 + 52); x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function matTex() {
  const W = 512, H = 256, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2c2a24'); g.addColorStop(1, '#1a1915');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(201,164,92,0.5)'; x.lineWidth = 5; x.strokeRect(18, 18, W - 36, H - 36);
  x.fillStyle = 'rgba(244,232,205,0.86)'; x.font = `600 46px ${SFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('MAISON JIYUN', W / 2, H / 2 - 10);
  x.font = `500 22px ${KFONT}`; x.fillStyle = 'rgba(201,164,92,0.9)'; x.fillText('DEPARTMENT STORE', W / 2, H / 2 + 36);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function saleBannerTex() {
  const W = 512, H = 256, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#7c1f1c'); g.addColorStop(0.5, '#a8281f'); g.addColorStop(1, '#6d1a17');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#e8c98a'; x.lineWidth = 6; x.strokeRect(10, 10, W - 20, H - 20);
  x.fillStyle = '#f7e2b0'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `600 54px ${SFONT}`; x.fillText('TIME SALE', W / 2, 78);
  x.font = `600 76px ${KFONT}`; x.fillText('25% OFF', W / 2, 152);
  x.font = `500 22px ${KFONT}`; x.fillText('마감 타임세일 · 오늘만', W / 2, 208);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function vipBadgeTex() {
  const W = 256, H = 128, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 12;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f6e2a8'); g.addColorStop(0.5, '#d9b45e'); g.addColorStop(1, '#a8842f');
  x.fillStyle = g; roundRect(x, 8, 24, W - 16, 80, 14); x.fill();
  x.restore();
  x.fillStyle = '#2a2113'; x.font = `600 46px ${SFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('VIP', W / 2, 64);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

export function giftWrapTex() {
  const W = 256, H = 256, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#f7f0e0'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(201,164,92,0.55)'; x.lineWidth = 2;
  for (let i = -H; i < W; i += 42) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 18, 0); x.lineTo(i + 18 + H, H); x.lineTo(i + H, H); x.closePath();
    x.fillStyle = 'rgba(201,164,92,0.10)'; x.fill();
  }
  x.strokeStyle = 'rgba(168,132,47,0.5)'; x.lineWidth = 3; x.strokeRect(6, 6, W - 12, H - 12);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}


export function warnTex() {
  const S = 256, c = cv(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  const g = x.createRadialGradient(S/2, S/2, 20, S/2, S/2, S/2);
  g.addColorStop(0, 'rgba(200,40,30,0.95)'); g.addColorStop(0.7, 'rgba(180,30,24,0.9)'); g.addColorStop(1, 'rgba(160,26,20,0)');
  x.fillStyle = g; x.beginPath(); x.arc(S/2, S/2, S/2, 0, 6.2832); x.fill();
  x.strokeStyle = 'rgba(255,230,200,0.9)'; x.lineWidth = 8; x.beginPath(); x.arc(S/2, S/2, S/2 - 16, 0, 6.2832); x.stroke();
  x.fillStyle = '#fff6e6'; x.font = 'bold 130px ' + KFONT; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('!', S/2, S/2 + 8);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}
