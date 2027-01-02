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
  // 2026-12-19 Phase A: 0.6px 세로 리넨 결(2600줄)이 실기기 원거리·비스듬한 각도에서 빗살 무아레로 깨졌다.
  //   고주파 패턴을 빼고 아주 큰 저주파 얼룩만 남긴 매끈한 석회/스투코 톤으로 교체.
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f2eadd'); g.addColorStop(0.55, '#e9e0d1'); g.addColorStop(1, '#dfd5c3');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(17);
  for (let i = 0; i < 26; i++) {
    const px = rnd() * W, py = rnd() * H, rad = 90 + rnd() * 170;
    const rg = x.createRadialGradient(px, py, 0, px, py, rad);
    const warm = rnd() > 0.5;
    rg.addColorStop(0, warm ? 'rgba(214,200,176,0.10)' : 'rgba(250,246,238,0.12)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill();
  }
  const t = textureFrom(c, { repeat: [1, 1] });
  t.anisotropy = 4;
  return t;
}

export function ceilingTex() {
  // Phase A: 잔 점·테두리 반복(2×3)이 천장을 올려다볼 때 간섭무늬로 일렁였다.
  //   반복 1×1 · 아주 큰 저주파 얼룩만 남긴다(고주파 요소 0).
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#ede7da'; x.fillRect(0, 0, W, H);
  const rnd = R(66);
  for (let i = 0; i < 14; i++) {
    const px = rnd() * W, py = rnd() * H, rad = 120 + rnd() * 200;
    const rg = x.createRadialGradient(px, py, 0, px, py, rad);
    rg.addColorStop(0, rnd() > 0.5 ? 'rgba(255,252,244,0.08)' : 'rgba(216,206,188,0.07)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill();
  }
  const t = textureFrom(c, { repeat: [1, 1] });
  t.anisotropy = 4;
  return t;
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

  // 상단 브랜드 바 — 상표는 전부 영어
  x.fillStyle = p.accent; x.fillRect(0, 0, W, 66);
  x.fillStyle = lum(p.accent) > 0.55 ? '#22201c' : '#fff';
  x.font = `600 26px ${SFONT}`; x.textBaseline = 'middle';
  x.fillText(p.brandName || p.brand, 22, 34);
  x.font = `600 15px ${KFONT}`; x.textAlign = 'right';
  x.fillText(p.deptName, W - 22, 35); x.textAlign = 'left';

  // 이름 — 영어 상표
  x.textBaseline = 'alphabetic'; x.fillStyle = ink;
  x.font = `600 46px ${SFONT}`;
  const lines = wrapText(x, p.en || p.name, W - 70, 46, '600', SFONT);
  let ny = 150;
  lines.forEach((line) => { x.fillText(line, 30, ny); ny += 50; });
  x.font = `500 20px ${KFONT}`; x.globalAlpha = 0.8; x.fillText(p.subEn || '', 32, ny + 4); x.globalAlpha = 1;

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

function wrapText(ctx, text, maxW, size, weight, family = KFONT) {
  ctx.font = `${weight || 600} ${size}px ${family}`;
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
  x.font = `600 34px ${SFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(p.en || p.name, W * 0.25, 128); x.fillText(p.en || p.name, W * 0.75, 128);
  x.font = `500 16px ${SFONT}`; x.fillText(p.brandName || p.brand, W * 0.25, 30); x.fillText(p.brandName || p.brand, W * 0.75, 30);
  x.textAlign = 'left';
  return c;
}

export function priceRailTex(p) {
  const W = 512, H = 64, c = cv(W, H), x = c.getContext('2d');
  x.fillStyle = '#faf6ec'; x.fillRect(0, 0, W, H);
  x.fillStyle = p.accent; x.fillRect(0, 0, 8, H);
  x.fillStyle = '#2a2620'; x.font = `600 25px ${KFONT}`; x.textBaseline = 'middle';
  x.fillText(p.en || p.name, 20, H / 2 + 1);
  x.fillStyle = '#efe3c9'; x.fillRect(W - 150, 6, 140, H - 12);
  x.fillStyle = '#7a5a20'; x.font = `700 23px ${KFONT}`; x.textAlign = 'right';
  x.fillText('KRW ' + p.price.toLocaleString(), W - 20, H / 2 + 1);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* ================= 간판 ================= */
// 백화점 스카시(입체 글자) 레터링 — 검정 배경 판·금색 이중 테두리·모노그램 없이
// 투명 배경(알파) 위에 골드/브론즈/화이트 글자만 얹는다. 벽 앞에서는 글자 그림자로 살짝 뜬 느낌.
//   tone 'light' = 어두운 월넛·파사드·글래스 앞 → 샴페인 골드·크림 화이트 메탈 글자
//   tone 'dark'  = 밝은 대리석·아이보리 벽 앞 → 진한 샴페인 브론즈·차콜 글자
const SIGN_TONE = {
  light: {
    hi: '#fffdf4', mid: '#f0d9ab', lo: '#b3873f',
    edge: 'rgba(255,247,226,0.55)',
    sub: '#efe2c6', rule: 'rgba(232,210,166,0.72)',
    shadow: 'rgba(0,0,0,0.55)', glow: 'rgba(255,231,178,0.34)',
    bar: 'rgba(255,241,216,0.055)', barEdge: 'rgba(255,241,216,0.16)',
    panel: ['#33312c', '#191816'], panelEdge: 'rgba(214,196,164,0.30)',
  },
  dark: {
    hi: '#5d3f1e', mid: '#2c2011', lo: '#0b0805',
    edge: 'rgba(22,15,8,0.28)',
    sub: '#43331f', rule: 'rgba(112,86,48,0.55)',
    shadow: 'rgba(40,28,14,0.26)', glow: null,
    bar: 'rgba(56,42,24,0.045)', barEdge: 'rgba(96,74,42,0.22)',
    panel: ['#f6eee0', '#e3d7c1'], panelEdge: 'rgba(120,96,60,0.26)',
  },
};

// 글자 하나씩 자간을 넣어 그린다(캔버스 letterSpacing 미지원 대비) — 채우기·테두리를 각각 그린 뒤 전체 폭을 돌려준다.
function drawSpaced(ctx, str, cx, cy, size, sp, weight, family, paint = {}, align = 'center') {
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const chs = [...str];
  if (!chs.length) return 0;
  const ws = chs.map((ch) => ctx.measureText(ch).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (chs.length - 1);
  let px = align === 'center' ? cx - total / 2 : cx;
  for (let i = 0; i < chs.length; i++) {
    if (paint.fill) { ctx.fillStyle = paint.fill; ctx.fillText(chs[i], px, cy); }
    if (paint.stroke) { ctx.strokeStyle = paint.stroke; ctx.lineWidth = paint.lineWidth || 1; ctx.strokeText(chs[i], px, cy); }
    px += ws[i] + sp;
  }
  return total;
}

// 3D 평면(w×h)의 가로세로 비율에 캔버스 픽셀을 맞춘다 — 글자가 가로로 늘어나거나 찌그러지지 않게.
/* d22: 전 층 간판 텍스처·타이포 공통 규칙(통일)
   · 해상도: 긴 변 = clamp(512, 1536, max(px, 긴 변 미터 × 200px/m)) — 작은 간판도 최소 512px,
     큰 간판은 200px/m 로 올려 멀리서도 또렷하게. 메모리 상한 1536px.
   · 여백 0.86w · 메인 글자 0.46h(서브 없으면 0.56h) · 서브 0.16h(메인의 0.44 이하) · 두께는
     번들된 Pretendard(600·700)/Playfair(600) 만 사용하고 비등방성 필터(aniso 16)로 비스듬한 시선도 선명하게. */
export const SIGN = {
  minPx: 512, maxPx: 1536, pxPerMeter: 200, aniso: 16,
  margin: 0.80, mainH: 0.46, mainHNoSub: 0.56, subH: 0.16, subRatio: 0.44,
};
export function signRes(w, h, px) {
  const bySize = Math.round(Math.max(w || 0, h || 0) * SIGN.pxPerMeter);
  return Math.min(SIGN.maxPx, Math.max(SIGN.minPx, Math.round(px || 0), bySize));
}
export function signTexAspect(main, sub, aspect, opts = {}) {
  const long = Math.min(SIGN.maxPx, Math.max(SIGN.minPx, Math.round(opts.px || 1024)));
  const a = Math.min(24, Math.max(0.05, aspect || 1));
  const minSide = 96;
  let w, h;
  // 긴 변이 정확히 long 픽셀이 되게 맞춘다(반올림으로 511px 이 되는 것 방지)
  if (a >= 1) { w = long; h = Math.max(minSide, Math.round(long / a)); }
  else { h = long; w = Math.max(minSide, Math.round(long * a)); }
  // d22: 글자·비율·해상도·옵션이 같은 간판은 텍스처 하나를 공유한다(STOCK·STAFF·E 등 22개씩 중복 생성 방지)
  const key = [main, sub, opts.sub2 || '', (Math.round(aspect * 1000) / 1000), long, opts.tone || 'light', opts.serif === false ? 0 : 1,
    opts.plate ? 1 : 0, opts.bar ? 1 : 0, opts.align || 'center', opts.accent || '', opts.glow ?? ''].join('|');
  if (signTexCache.has(key)) return signTexCache.get(key);
  const t = signTex(main, sub, { ...opts, w, h });
  signTexCache.set(key, t);
  return t;
}
const signTexCache = new Map();

export function signTex(main, sub, opts = {}) {
  const {
    tone = 'light', w = 1024, h = 256, serif = true,
    plate = false, bar = false, accent = null, align = 'center', sub2 = null,
  } = opts;
  const T = SIGN_TONE[tone] || SIGN_TONE.light;
  const c = cv(w, h), x = c.getContext('2d');
  const mainStr = String(main == null ? '' : main).trim();
  const subList = [sub, sub2]
    .flatMap((s) => (s == null ? [] : String(s).split('\n')))
    .map((s) => s.trim()).filter(Boolean);
  const hasSub = subList.length > 0;
  const family = serif ? SFONT : KFONT;
  const weight = serif ? 600 : 700;   // 번들된 두께(Playfair 600 · Pretendard 600/700)만 사용 — 가는 합성 굵기 금지

  // ── 크기·자리 계산 (폭을 넘으면 자동 축소)
  const aspect = w / h;
  let size = Math.round(Math.min(h * (hasSub ? SIGN.mainH : SIGN.mainHNoSub), w * (aspect > 6 ? 0.17 : 0.22)));
  let sp = size * (serif ? 0.12 : 0.07);
  const maxW = w * SIGN.margin;
  x.font = `${weight} ${size}px ${family}`;
  const measure = () => {
    const chs = [...mainStr];
    if (!chs.length) return 0;
    return chs.reduce((a, ch) => a + x.measureText(ch).width, 0) + sp * (chs.length - 1);
  };
  let mainW = measure();
  if (mainW > maxW) {
    const k = maxW / mainW;
    size = Math.max(10, Math.floor(size * k));
    sp = size * (serif ? 0.12 : 0.07);
    x.font = `${weight} ${size}px ${family}`;
    mainW = measure();
  }
  const subSize = Math.max(11, Math.round(Math.min(h * SIGN.subH, size * SIGN.subRatio)));
  const lineH = subSize * 1.5;
  const blockH = size * 0.74 + (hasSub ? subSize * 0.9 + lineH * subList.length : 0);
  const top = (h - blockH) / 2;
  const mainCy = top + size * 0.38;
  const subTop = top + size * 0.74 + subSize * 0.95;
  const cx = align === 'center' ? w / 2 : w * 0.08 + mainW / 2;

  // ── 배경 (판 또는 얇은 백킹 바)
  if (plate) {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, T.panel[0]); g.addColorStop(1, T.panel[1]);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const rnd = R(mainStr.length * 17 + 7);
    for (let i = 0; i < 220; i++) {
      x.strokeStyle = `rgba(255,255,255,${0.01 + rnd() * 0.025})`;
      x.lineWidth = 0.6;
      const yy = rnd() * h;
      x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke();
    }
    x.strokeStyle = T.panelEdge; x.lineWidth = Math.max(1, h * 0.006);
    x.strokeRect(w * 0.028, h * 0.07, w * 0.944, h * 0.86);
  } else if (bar) {
    const pad = size * 0.5;
    const bw = Math.max(mainW, w * 0.2) + pad * 2;
    const bh = blockH + subSize * 0.6;
    const bx = w / 2 - bw / 2, by = (h - bh) / 2;
    x.fillStyle = T.bar;
    roundRect(x, bx, by, bw, bh, Math.min(h * 0.06, 10)); x.fill();
    x.strokeStyle = T.barEdge; x.lineWidth = Math.max(1, h * 0.005);
    x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + bw, by); x.stroke();
    x.beginPath(); x.moveTo(bx, by + bh); x.lineTo(bx + bw, by + bh); x.stroke();
  }

  // ── 메인 레터링 (글로우 → 그림자 → 금속 그라디언트 → 엣지 하이라이트)
  if (mainStr) {
    const grad = x.createLinearGradient(0, mainCy - size * 0.55, 0, mainCy + size * 0.5);
    grad.addColorStop(0, T.hi); grad.addColorStop(0.52, T.mid); grad.addColorStop(1, T.lo);
    if (T.glow) {
      x.save();
      x.shadowColor = T.glow; x.shadowBlur = size * 0.55; x.shadowOffsetY = 0;
      drawSpaced(x, mainStr, cx, mainCy, size, sp, weight, family, { fill: 'rgba(0,0,0,0.012)' }, align);
      x.restore();
    }
    x.save();
    x.shadowColor = T.shadow; x.shadowBlur = Math.max(2, size * 0.16); x.shadowOffsetY = Math.max(1, size * 0.05);
    drawSpaced(x, mainStr, cx, mainCy, size, sp, weight, family, { fill: grad }, align);
    x.restore();
    // 금속 엣지 — 글자 테두리에 얇은 하이라이트
    x.save();
    x.shadowColor = 'transparent';
    drawSpaced(x, mainStr, cx, mainCy - Math.max(0.6, size * 0.012), size, sp, weight, family,
      { stroke: T.edge, lineWidth: Math.max(1, size * 0.014) }, align);
    x.restore();
  }

  // ── 서브 텍스트 (Pretendard · 자간 넓게)
  if (hasSub) {
    const ruleW = Math.min(Math.max(mainW * 0.22, w * 0.1), w * 0.22);
    x.fillStyle = T.rule;
    x.fillRect(w / 2 - ruleW / 2, subTop - subSize * 0.82, ruleW, Math.max(1, h * 0.006));
    x.save();
    x.shadowColor = T.shadow; x.shadowBlur = Math.max(1, subSize * 0.2); x.shadowOffsetY = 1;
    subList.forEach((line, i) => {
      const sSize = Math.min(subSize, Math.max(10, Math.round(subSize * Math.min(1, (w * SIGN.margin) / Math.max(1, line.length * subSize * 0.72)))));
      drawSpaced(x, line, w / 2, subTop + i * lineH + sSize * 0.5, sSize, sSize * 0.16, 600, KFONT, { fill: accent || T.sub }, align);
    });
    x.restore();
  }
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping, aniso: SIGN.aniso });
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

export function hoardingTex(label = 'COMING SOON', sub = 'UNDER RENOVATION') {
  const W = 1024, H = 512, c = cv(W, H), x = c.getContext('2d');
  // 프로스트 유리 시트지 — 검정 판 대신 밝은 반투명 패널 위 진한 브론즈 레터링
  const g = x.createLinearGradient(0, 0, W * 0.35, H);
  g.addColorStop(0, '#f7f2e8'); g.addColorStop(0.5, '#efe7d8'); g.addColorStop(1, '#e4dac7');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 세로 플루트 유리 결
  const ribs = 26, bw = W / ribs;
  for (let i = 0; i < ribs; i++) {
    const rg = x.createLinearGradient(i * bw, 0, (i + 1) * bw, 0);
    rg.addColorStop(0, 'rgba(255,255,255,0.45)');
    rg.addColorStop(0.5, 'rgba(255,255,255,0.06)');
    rg.addColorStop(1, 'rgba(120,104,78,0.10)');
    x.fillStyle = rg; x.fillRect(i * bw, 0, bw, H);
  }
  // 상단 사광
  const top = x.createLinearGradient(0, 0, 0, H * 0.5);
  top.addColorStop(0, 'rgba(255,255,255,0.55)'); top.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = top; x.fillRect(0, 0, W, H * 0.5);
  // 얇은 헤어라인 테두리 (이중 금테 아님)
  x.strokeStyle = 'rgba(126,100,58,0.38)'; x.lineWidth = 2; x.strokeRect(28, 28, W - 56, H - 56);
  x.fillStyle = 'rgba(126,100,58,0.55)';
  x.fillRect(W / 2 - 46, H * 0.30, 92, 1.6);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const T = SIGN_TONE.dark;
  const grad = x.createLinearGradient(0, H * 0.34, 0, H * 0.46);
  grad.addColorStop(0, T.hi); grad.addColorStop(0.6, T.mid); grad.addColorStop(1, T.lo);
  x.save();
  x.shadowColor = T.shadow; x.shadowBlur = 6; x.shadowOffsetY = 2;
  drawSpaced(x, label, W / 2, H * 0.40, 84, 10, 500, SFONT, { fill: grad });
  x.restore();
  x.fillStyle = 'rgba(84,66,38,0.86)';
  x.font = `500 32px ${KFONT}`;
  drawSpaced(x, sub, W / 2, H * 0.53, 32, 5, 500, KFONT, { fill: 'rgba(84,66,38,0.86)' });
  drawSpaced(x, 'MAISON JIYUN  ·  DEPARTMENTS', W / 2, H * 0.66, 20, 5, 500, SFONT, { fill: 'rgba(126,100,58,0.72)' });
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

/* 실사형 럭셔리 화보 포스터 — assets/posters/*.jpg 를 TextureLoader 로 불러오고,
   로딩 전·실패 시에는 기존 추상 posterTex(seed) 캔버스를 그대로 사용한다(fallback). */
const POSTER_PHOTOS = ['poster_perfume.jpg', 'poster_fashion.jpg', 'poster_gift.jpg', 'poster_cinema.jpg'];
const posterPhotoCache = new Map();
export function posterPhotoTex(seed = 1) {
  const idx = ((Math.floor(seed) % POSTER_PHOTOS.length) + POSTER_PHOTOS.length) % POSTER_PHOTOS.length;
  const file = POSTER_PHOTOS[idx];
  if (posterPhotoCache.has(file)) return posterPhotoCache.get(file);
  const fb = posterTex(seed);
  const tex = new THREE.Texture(fb.image);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  try {
    new THREE.TextureLoader().load(`assets/posters/${file}`, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      tex.image = t.image; tex.needsUpdate = true;
    }, undefined, () => { /* 로딩 실패 — 기존 텍스처 유지 */ });
  } catch (e) { /* ignore */ }
  posterPhotoCache.set(file, tex);
  return tex;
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

export function moviePosterTex(seed = 0) {
  const W = 512, H = 720, c = cv(W, H), x = c.getContext('2d');
  const rnd = R(seed * 17 + 7);
  const tints = ['#1c1420', '#101a22', '#221410', '#141c14', '#1e1626', '#241a10', '#0f1620'];
  x.fillStyle = tints[seed % tints.length]; x.fillRect(0, 0, W, H);
  // 배경 광원
  const gr = x.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.42, W * 0.75);
  gr.addColorStop(0, `rgba(${180 + rnd() * 60},${120 + rnd() * 80},${70 + rnd() * 60},0.55)`);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, W, H);
  // 실루엣/오브제
  for (let i = 0; i < 4; i++) {
    x.fillStyle = `rgba(${20 + rnd() * 60},${18 + rnd() * 50},${22 + rnd() * 60},${0.55 + rnd() * 0.35})`;
    x.beginPath();
    x.ellipse(W / 2 + (rnd() - 0.5) * 220, H * 0.5 + (rnd() - 0.5) * 200, 40 + rnd() * 90, 60 + rnd() * 130, rnd() * 3, 0, 6.2832);
    x.fill();
  }
  // 상단·하단 띠
  x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(0, 0, W, 96);
  x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, H - 120, W, 120);
  x.textAlign = 'center';
  x.fillStyle = '#e8d6b0'; x.font = `600 54px ${SFONT}`;
  const titles = ['NIGHT TRAIN', 'GOLD HOUR', 'MIDNIGHT', 'THE VISITOR', 'LUMIERE', 'LAST SHOW', 'SEVENTH FLOOR'];
  x.fillText(titles[seed % titles.length], W / 2, 62);
  x.fillStyle = '#c9a45c'; x.font = `500 22px ${KFONT}`;
  x.fillText(['MELODRAMA', 'THRILLER', 'ROMANCE', 'ANIMATION', 'DOCUMENTARY', 'FANTASY', 'DRAMA'][(seed + 3) % 7], W / 2, 150);
  x.fillStyle = 'rgba(240,232,214,0.85)'; x.font = `500 20px ${KFONT}`;
  x.fillText('NOW SHOWING · 5F CINEMA', W / 2, H - 52);
  x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* 계산대 POS 캔버스 — 2027-01-01 MGD-1F-CLEANUP-001: 모니터 화면이 0.22×0.28m 세로형(비율 0.786)으로 바뀌어
   캔버스도 세로형 352×448(0.7857)로 만든다. 가로 512×320 시절 비율로 늘리면 글자가 가로로 짜부라진다. */
export function posCanvas() {
  const W = POS_PORTRAIT_W, H = POS_PORTRAIT_H, c = cv(W, H);
  return { canvas: c, ctx: c.getContext('2d') };
}
const POS_PORTRAIT_W = 352, POS_PORTRAIT_H = 448;


/* 캔버스 글자 폭에 맞춰 자르고 말줄임 — 긴 상품명이 화면 밖으로 넘치지 않게 */
function fitText(ctx, text, maxW) {
  const s = String(text == null ? '' : text);
  if (ctx.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

/* 계산대 POS 모니터 — 밝은 크림 바탕 · 딥그린 헤더 · 실제 상품명/수량/합계/결제 안내
   2026-12-19 2차: 상품명 34~38px(36px) · 좌우 안전 패딩 36px · 금액은 폭에 맞춰 자동 축소해
   ₩ 기호 왼쪽 끝까지 3D 정면·측면 어느 각도에서도 잘리지 않게 한다. */
export const POS_PAD = 36;
// ₩ 기호 — Pretendard 의 ₩ 는 가로선 2줄이 W 획과 뭉쳐 'W' 처럼 보인다(뮤즈 검수).
//   'W' 글자를 그린 뒤 가로선 2줄을 또렷하게 그려 넣는다. 현재 textBaseline 기준 정렬점 yAligned 사용.
function drawWon(ctx, xLeft, yAligned, size, color) {
  const prevA = ctx.textAlign;
  ctx.textAlign = 'left'; ctx.fillStyle = color;
  const m = ctx.measureText('W');
  const asc = m.actualBoundingBoxAscent || size * 0.36;
  const desc = m.actualBoundingBoxDescent || 0;
  const ww = m.width;
  ctx.fillText('W', xLeft, yAligned);
  const top = yAligned - asc, hgt = asc + desc;
  // ₩ 가로선 2줄 — 일반 거리 3D 모니터에서도 W 와 구분되게 더 두껍고 좌우로 더 뻗치게 (뮤즈 검수 피드백)
  const bh = Math.max(3.4, size * 0.12);
  for (const f of [0.41, 0.65]) ctx.fillRect(xLeft - ww * 0.11, top + hgt * f - bh / 2, ww * 1.22, bh);
  ctx.textAlign = prevA;
  return ww * 1.22;
}
export function drawPOS(ctx, W, H, info) {
  const w = W || 512, h = H || 320;
  if (h > w) return drawPOSPortrait(ctx, w, h, info);   // 세로형 모니터(0.22×0.28m) — 아래 세로 배치
  info = info || {};
  const PAD = POS_PAD;
  const lines = Array.isArray(info.lines) ? info.lines : [];
  const total = Math.max(0, Math.round(info.total || 0));
  const customer = !!info.customer;
  const pending = Math.max(0, info.pending || 0);
  const wrap = !!info.wrap;
  const scanned = lines.reduce((s, l) => s + (l.qty || 1), 0);
  const payReady = customer && scanned > 0 && pending === 0;

  // 배경 — 밝은 흰 바탕(최대 대비)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#fffdf7'); bg.addColorStop(1, '#f3ecda');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  // 헤더 바 — 짙은 딥그린 + 골드 브랜드명
  ctx.fillStyle = '#0c3327'; ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#ffdf94'; ctx.font = `700 26px ${SFONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, info.brandName || 'MY GRAND DEPARTMENT', 258), 20, 30);
  const badge = !customer ? { t: '대기 중', bg: '#cfc6b0', fg: '#26231b' }
    : payReady ? { t: '결제 대기', bg: '#19b56a', fg: '#03210f' }
      : { t: `스캔 중 · 남은 ${pending}개`, bg: '#ffd23f', fg: '#2a1d00' };
  ctx.font = `800 21px ${KFONT}`;
  const bw = Math.min(240, ctx.measureText(badge.t).width + 30);
  ctx.fillStyle = badge.bg; roundRect(ctx, w - bw - 16, 11, bw, 36, 18); ctx.fill();
  ctx.fillStyle = badge.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(badge.t, w - 16 - bw / 2, 30);

  // 상품 목록 — 상품명 36px · 최근 3줄(넘치면 마지막 줄 강조 + '외 N종')
  const listTop = 64;
  const rowH = 50;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let more = 0;
  if (!lines.length) {
    ctx.fillStyle = '#0c3327'; ctx.font = `800 36px ${KFONT}`; ctx.textAlign = 'center';
    ctx.fillText('상품을 스캔하세요', w / 2, 116);
    ctx.fillStyle = '#2f4a40'; ctx.font = `700 21px ${KFONT}`;
    ctx.fillText(customer ? '벨트 위 상품을 클릭하거나 조준 후 E' : '손님이 오면 여기서 스캔 · 결제합니다', w / 2, 160);
    ctx.textAlign = 'left';
  } else {
    const shown = lines.slice(-3);
    more = lines.length - shown.length;
    shown.forEach((l, i) => {
      const y = listTop + 25 + i * rowH;
      if (i === shown.length - 1) {
        ctx.fillStyle = 'rgba(255,205,70,0.55)'; roundRect(ctx, 11, y - 24, w - 22, 48, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(12,51,39,0.35)'; ctx.lineWidth = 2; roundRect(ctx, 11, y - 24, w - 22, 48, 10); ctx.stroke();
      }
      // 금액(오른쪽 정렬, 좌우 36px 안전 여백) — ₩ 는 W+가로선 2줄로 직접 그리고, 길면 자동 축소
      const priceNum = Math.round(l.price).toLocaleString('ko-KR');
      let pfs = 31;
      ctx.font = `800 ${pfs}px ${KFONT}`;
      let numW = ctx.measureText(priceNum).width, wTextW = ctx.measureText('W').width, wonW = wTextW * 1.22, gapW = pfs * 0.09;
      let pw = numW + gapW + wonW;
      while (pfs > 22 && pw > 186) { pfs -= 1; ctx.font = `800 ${pfs}px ${KFONT}`; numW = ctx.measureText(priceNum).width; wTextW = ctx.measureText('W').width; wonW = wTextW * 1.22; gapW = pfs * 0.09; pw = numW + gapW + wonW; }
      const pRight = w - PAD;
      ctx.textAlign = 'right'; ctx.fillStyle = '#05502d';
      ctx.fillText(priceNum, pRight, y);
      drawWon(ctx, pRight - numW - gapW - wTextW * 1.11, y, pfs, '#05502d');
      // 수량 ×N — 금액 왼쪽에 붙이고 이름 영역을 침범하지 않게
      const qtyStr = '×' + (l.qty || 1);
      ctx.font = `800 25px ${KFONT}`;
      const qw = ctx.measureText(qtyStr).width;
      ctx.fillStyle = '#1c4a3b';
      ctx.fillText(qtyStr, pRight - pw - 12, y);
      // 상품명 40px(기본) — 남은 폭에 안 들어가면 38→36px 로 낮춰 말줄임을 피한다
      const nameMax = Math.max(60, (pRight - pw - 12 - qw - 10) - PAD);
      let nfs = 40;
      ctx.textAlign = 'left'; ctx.fillStyle = '#111612'; ctx.font = `800 ${nfs}px ${KFONT}`;
      while (nfs > 36 && ctx.measureText(l.name).width > nameMax) { nfs -= 2; ctx.font = `800 ${nfs}px ${KFONT}`; }
      ctx.fillText(fitText(ctx, l.name, nameMax), PAD, y);
      if (i < shown.length - 1) { ctx.strokeStyle = 'rgba(12,51,39,0.22)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, y + 25); ctx.lineTo(w - PAD, y + 25); ctx.stroke(); }
    });
  }

  // 합계 — 굵은 구분선 + 큰 금액 (좌우 36px 여백, 금액이 길면 글자 크기 자동 축소)
  ctx.strokeStyle = 'rgba(12,51,39,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(20, 216); ctx.lineTo(w - 20, 216); ctx.stroke();
  const payLabel = (payReady ? '결제 금액' : '합계') + (more > 0 ? ` (외 ${more}종)` : '');
  ctx.fillStyle = '#243d34'; ctx.font = `800 24px ${KFONT}`; ctx.textBaseline = 'alphabetic';
  ctx.fillText(payLabel, PAD, 253);
  const labW = ctx.measureText(payLabel).width;
  const totalNum = total.toLocaleString('ko-KR');
  let tfs = 54;
  ctx.font = `800 ${tfs}px ${KFONT}`;
  const maxTW = (w - PAD) - (PAD + labW + 14);
  let tnW = ctx.measureText(totalNum).width, tGap = tfs * 0.08, tWTextW = ctx.measureText('W').width, tWonW = tWTextW * 1.22;
  while (tfs > 24 && (tnW + tGap + tWonW) > maxTW) { tfs -= 2; ctx.font = `800 ${tfs}px ${KFONT}`; tnW = ctx.measureText(totalNum).width; tGap = tfs * 0.08; tWTextW = ctx.measureText('W').width; tWonW = tWTextW * 1.22; }
  const tColor = payReady ? '#067a3c' : '#0a1a14';
  ctx.textAlign = 'right'; ctx.fillStyle = tColor;
  ctx.fillText(totalNum, w - PAD, 260);
  drawWon(ctx, w - PAD - tnW - tGap - tWTextW * 1.11, 260, tfs, tColor);
  ctx.textAlign = 'left';

  // 하단 안내 배너 — 지금 해야 할 일을 한 줄로(큰 흰/노란 글씨)
  const by = 270, bh = 42;
  const foot = !customer ? { t: '손님을 기다리는 중 — 영업 대기', bg: '#d9d0ba', fg: '#26231b' }
    : pending > 0 ? { t: `클릭 · E 스캔  (남은 ${pending}개)`, bg: '#0c3327', fg: '#ffe58f' }
      : { t: (info.payMethod === 'cash' ? '손님: 현금 결제  ·  F2 현금 수령' : info.payMethod === 'card' ? '손님: 카드 결제  ·  F3 카드 확인' : 'F2 현금 결제  ·  F3 카드 결제'), bg: '#0a8a4c', fg: '#ffffff' };
  ctx.fillStyle = foot.bg; roundRect(ctx, 14, by, w - 28, bh, 12); ctx.fill();
  let ft = foot.t + (wrap ? '  ·  선물 포장 ON' : '');
  let fs = 23;
  ctx.font = `800 ${fs}px ${KFONT}`;
  while (fs > 15 && ctx.measureText(ft).width > w - 56) { fs -= 1; ctx.font = `800 ${fs}px ${KFONT}`; }
  ctx.fillStyle = foot.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ft, w / 2, by + bh / 2 + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/* 계산대 POS 세로형(352×448) — MGD-1F-CLEANUP-001: 0.22×0.28m 세로 화면용 배치.
   구성은 가로형과 같다(밝은 크림 바탕 · 딥그린 헤더 · 골드 브랜드명 · 상태 배지 · 최근 3줄 · 합계 · 하단 안내).
   좁은 폭에 맞춰 금액과 상품명을 한 줄에 나란히 놓고 글자 크기를 자동 축소한다. */
function drawPOSPortrait(ctx, w, h, info) {
  info = info || {};
  const PAD = 16;
  const lines = Array.isArray(info.lines) ? info.lines : [];
  const total = Math.max(0, Math.round(info.total || 0));
  const customer = !!info.customer;
  const pending = Math.max(0, info.pending || 0);
  const wrap = !!info.wrap;
  const scanned = lines.reduce((s, l) => s + (l.qty || 1), 0);
  const payReady = customer && scanned > 0 && pending === 0;

  // 배경 — 밝은 흰 바탕(가로형과 동일한 그라디언트)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#fffdf7'); bg.addColorStop(1, '#f3ecda');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  // ① 헤더 바 — 짙은 딥그린 + 골드 브랜드명 한 줄
  ctx.fillStyle = '#0c3327'; ctx.fillRect(0, 0, w, 50);
  ctx.fillStyle = '#ffdf94'; ctx.font = `700 21px ${SFONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, info.brandName || 'MY GRAND DEPARTMENT', w - PAD * 2), PAD, 26);

  // ② 상태 배지 — 헤더 아래 전체 폭 알약
  const badge = !customer ? { t: '대기 중', bg: '#cfc6b0', fg: '#26231b' }
    : payReady ? { t: '결제 대기', bg: '#19b56a', fg: '#03210f' }
      : { t: `스캔 중 · 남은 ${pending}개`, bg: '#ffd23f', fg: '#2a1d00' };
  let bfs = 17;
  ctx.font = `800 ${bfs}px ${KFONT}`;
  const badgeMaxW = w - PAD * 2 - 24;
  while (bfs > 12 && ctx.measureText(badge.t).width > badgeMaxW) { bfs -= 1; ctx.font = `800 ${bfs}px ${KFONT}`; }
  ctx.fillStyle = badge.bg; roundRect(ctx, PAD, 58, w - PAD * 2, 30, 15); ctx.fill();
  ctx.fillStyle = badge.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(badge.t, w / 2, 74);

  // ③ 상품 목록 — 최근 3줄(행 52px). 한 줄에 상품명(왼쪽) · 수량 · 금액(오른쪽)을 모두 넣는다
  const listTop = 100, rowH = 52;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let more = 0;
  if (!lines.length) {
    ctx.fillStyle = '#0c3327'; ctx.font = `800 26px ${KFONT}`; ctx.textAlign = 'center';
    ctx.fillText('상품을 스캔하세요', w / 2, 156);
    ctx.fillStyle = '#2f4a40'; ctx.font = `700 15px ${KFONT}`;
    ctx.fillText(customer ? '벨트 위 상품을 클릭하거나' : '손님이 오면 여기서', w / 2, 196);
    ctx.fillText(customer ? '조준 후 E' : '스캔 · 결제합니다', w / 2, 218);
    ctx.textAlign = 'left';
  } else {
    const shown = lines.slice(-3);
    more = lines.length - shown.length;
    shown.forEach((l, i) => {
      const y = listTop + 26 + i * rowH;
      if (i === shown.length - 1) {
        ctx.fillStyle = 'rgba(255,205,70,0.55)'; roundRect(ctx, 7, y - 24, w - 14, 48, 9); ctx.fill();
        ctx.strokeStyle = 'rgba(12,51,39,0.35)'; ctx.lineWidth = 2; roundRect(ctx, 7, y - 24, w - 14, 48, 9); ctx.stroke();
      }
      // 금액 — 오른쪽 정렬, ₩ 는 W+가로선 2줄로 직접 그리고 길면 자동 축소
      const priceNum = Math.round(l.price).toLocaleString('ko-KR');
      let pfs = 20;
      ctx.font = `800 ${pfs}px ${KFONT}`;
      let numW = ctx.measureText(priceNum).width, wTextW = ctx.measureText('W').width, wonW = wTextW * 1.22, gapW = pfs * 0.08;
      let pw = numW + gapW + wonW;
      while (pfs > 13 && pw > 112) { pfs -= 1; ctx.font = `800 ${pfs}px ${KFONT}`; numW = ctx.measureText(priceNum).width; wTextW = ctx.measureText('W').width; wonW = wTextW * 1.22; gapW = pfs * 0.08; pw = numW + gapW + wonW; }
      const pRight = w - PAD;
      ctx.textAlign = 'right'; ctx.fillStyle = '#05502d';
      ctx.fillText(priceNum, pRight, y);
      drawWon(ctx, pRight - numW - gapW - wTextW * 1.11, y, pfs, '#05502d');
      // 수량 ×N — 금액 왼쪽에 붙인다
      const qtyStr = '×' + (l.qty || 1);
      ctx.font = `800 15px ${KFONT}`;
      const qw = ctx.measureText(qtyStr).width;
      ctx.fillStyle = '#1c4a3b';
      ctx.fillText(qtyStr, pRight - pw - 6, y);
      // 상품명 — 남은 폭에 안 들어가면 22→16px 로 낮춘 뒤 말줄임
      const nameMax = Math.max(40, (pRight - pw - 6 - qw - 6) - PAD);
      let nfs = 22;
      ctx.textAlign = 'left'; ctx.fillStyle = '#111612'; ctx.font = `800 ${nfs}px ${KFONT}`;
      while (nfs > 16 && ctx.measureText(l.name).width > nameMax) { nfs -= 1; ctx.font = `800 ${nfs}px ${KFONT}`; }
      ctx.fillText(fitText(ctx, l.name, nameMax), PAD, y);
      if (i < shown.length - 1) { ctx.strokeStyle = 'rgba(12,51,39,0.22)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, y + 26); ctx.lineTo(w - PAD, y + 26); ctx.stroke(); }
    });
  }

  // ④ 합계 — 구분선 + 라벨 한 줄 + 금액 큰 글씨(카드에서 내려온 사용자 제보: 세로 폭 전체 사용 · 길면 자동 축소)
  ctx.strokeStyle = 'rgba(12,51,39,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(12, 270); ctx.lineTo(w - 12, 270); ctx.stroke();
  const payLabel = (payReady ? '결제 금액' : '합계') + (more > 0 ? ` (외 ${more}종)` : '') + (wrap ? ' · 선물 포장 ON' : '');
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let lfs = 17;
  ctx.font = `800 ${lfs}px ${KFONT}`;
  while (lfs > 12 && ctx.measureText(payLabel).width > w - PAD * 2) { lfs -= 1; ctx.font = `800 ${lfs}px ${KFONT}`; }
  ctx.fillStyle = '#243d34'; ctx.fillText(payLabel, PAD, 298);
  const totalNum = total.toLocaleString('ko-KR');
  let tfs = 46;
  ctx.font = `800 ${tfs}px ${KFONT}`;
  const maxTW = w - PAD * 2;
  let tnW = ctx.measureText(totalNum).width, tGap = tfs * 0.08, tWTextW = ctx.measureText('W').width, tWonW = tWTextW * 1.22;
  while (tfs > 22 && (tnW + tGap + tWonW) > maxTW) { tfs -= 2; ctx.font = `800 ${tfs}px ${KFONT}`; tnW = ctx.measureText(totalNum).width; tGap = tfs * 0.08; tWTextW = ctx.measureText('W').width; tWonW = tWTextW * 1.22; }
  const tColor = payReady ? '#067a3c' : '#0a1a14';
  ctx.textAlign = 'right'; ctx.fillStyle = tColor;
  ctx.fillText(totalNum, w - PAD, 350);
  drawWon(ctx, w - PAD - tnW - tGap - tWTextW * 1.11, 350, tfs, tColor);
  ctx.textAlign = 'left';

  // ⑤ 하단 안내 배너 — 지금 해야 할 일을 한 줄로(큰 글씨)
  const by = 380, bh = 48;
  const foot = !customer ? { t: '손님을 기다리는 중 — 영업 대기', bg: '#d9d0ba', fg: '#26231b' }
    : pending > 0 ? { t: `클릭 · E 스캔  (남은 ${pending}개)`, bg: '#0c3327', fg: '#ffe58f' }
      : { t: (info.payMethod === 'cash' ? '손님: 현금 결제  ·  F2 현금 수령' : info.payMethod === 'card' ? '손님: 카드 결제  ·  F3 카드 확인' : 'F2 현금 결제  ·  F3 카드 결제'), bg: '#0a8a4c', fg: '#ffffff' };
  ctx.fillStyle = foot.bg; roundRect(ctx, 12, by, w - 24, bh, 13); ctx.fill();
  let fs = 19;
  ctx.font = `800 ${fs}px ${KFONT}`;
  while (fs > 12 && ctx.measureText(foot.t).width > w - 24 - 24) { fs -= 1; ctx.font = `800 ${fs}px ${KFONT}`; }
  ctx.fillStyle = foot.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(foot.t, w / 2, by + bh / 2 + 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/* 🍿 영화관 팝콘 컵 — 빨간/흰 세로 줄무늬 + POPCORN 라벨 (캔버스 텍스처) */
export function popcornCupTex() {
  const W = 512, H = 256, c = cv(W, H), x = c.getContext('2d');
  const st = 32;
  for (let i = 0; i < W / st; i++) {
    x.fillStyle = i % 2 ? '#f4efe2' : '#c8322e';
    x.fillRect(i * st, 0, st, H);
  }
  x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, H * 0.66, W, H * 0.34);
  // 흰 띠 라벨 + POPCORN
  x.fillStyle = '#faf5e6'; x.fillRect(0, H * 0.36, W, H * 0.3);
  x.strokeStyle = '#c9a45c'; x.lineWidth = 6;
  for (const yy of [H * 0.36, H * 0.66]) { x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
  x.fillStyle = '#b3261f'; x.font = `700 ${Math.round(H * 0.16)}px ${SFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 2; i++) x.fillText('POPCORN', W * (0.25 + i * 0.5), H * 0.515);
  x.fillStyle = '#8a1f18'; x.font = `600 ${Math.round(H * 0.075)}px ${KFONT}`;
  for (let i = 0; i < 2; i++) x.fillText('FRESH & HOT', W * (0.25 + i * 0.5), H * 0.83);
  return textureFrom(c, { wrap: THREE.RepeatWrapping });
}

/* 계산대 바닥 마커 — 원형 글로우 + 이중 링 + 점선 링 (플레이어가 서야 할 자리) */
export function checkoutMarkerTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  const cx = S / 2, cy = S / 2;
  const g = x.createRadialGradient(cx, cy, 30, cx, cy, 250);
  g.addColorStop(0, 'rgba(255,224,150,0.62)');
  g.addColorStop(0.42, 'rgba(255,205,110,0.32)');
  g.addColorStop(1, 'rgba(255,190,90,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // 바깥 링
  x.strokeStyle = 'rgba(255,240,200,0.98)'; x.lineWidth = 16; x.beginPath(); x.arc(cx, cy, 206, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = 'rgba(214,160,62,0.95)'; x.lineWidth = 8; x.beginPath(); x.arc(cx, cy, 178, 0, Math.PI * 2); x.stroke();
  // 안쪽 점선 링
  x.setLineDash([26, 18]); x.lineWidth = 10; x.strokeStyle = 'rgba(255,248,224,0.9)'; x.beginPath(); x.arc(cx, cy, 136, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
  // 중앙 발자국(두 개) — 어느 쪽을 보든 '서는 자리'로 읽히게
  x.fillStyle = 'rgba(255,246,220,0.92)';
  const foot = (fx, fy, rot) => { x.save(); x.translate(fx, fy); x.rotate(rot); x.beginPath(); x.ellipse(0, 0, 16, 30, 0, 0, Math.PI * 2); x.fill(); x.beginPath(); x.ellipse(0, 38, 13, 12, 0, 0, Math.PI * 2); x.fill(); x.restore(); };
  foot(cx - 26, cy - 12, -0.12); foot(cx + 26, cy - 12, 0.12);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* 계산대 머리 위 안내 표지 — '계산 위치 · 여기에 서서 계산' (컴팩트 태그: 작고 단정하게)
   2026-12-19: 640x160 → 560x140 · 글자 38px — 3D 스프라이트를 0.6배로 줄여 캐셔 얼굴·간판을 가리지 않는다 */
export function checkoutLabelTex(text = '계산 위치 · 여기에 서서 계산') {
  const W = 560, H = 140, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H); x.save();
  x.shadowColor = 'rgba(0,0,0,0.4)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
  x.beginPath(); roundRect(x, 10, 8, W - 20, 88, 40);
  x.fillStyle = 'rgba(14,30,24,0.92)'; x.fill();
  x.restore();
  roundRect(x, 10, 8, W - 20, 88, 40);
  x.lineWidth = 4; x.strokeStyle = '#e7c173'; x.stroke();
  // 아래쪽 작은 화살표 꼬리
  x.beginPath(); x.moveTo(W / 2 - 14, 94); x.lineTo(W / 2 + 14, 94); x.lineTo(W / 2, 116); x.closePath();
  x.fillStyle = 'rgba(14,30,24,0.92)'; x.fill();
  x.fillStyle = '#ffe6aa'; x.font = `700 38px ${KFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, W / 2, 53);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* NPC 말풍선 — Dark Luxury Capsule (2026-12-31 리디자인)
   고정 384×168 크림 박스 + 짙은 그림자 + 큰 삼각 꼬리 → 글자 실측 폭에 맞춘 다크 캡슐.
   · 딥 차콜/옵시디언 알약(rgba(22,22,25,0.90)) + 얇은 샴페인 골드 테두리, warm-white 글자
   · gold=true(VIP): 다크 에스프레소 + 브러시드 골드 테두리, 샴페인 글자 — 별도 틴트 없이 자체 완성
   · 2× 캔버스 해상도로 굽고 texture.userData.aspect(=W/H)·lines 를 남겨 actors.js 스프라이트가 비율대로 그린다 */
const BUBBLE = {
  ss: 2,          // 캔버스 해상도 배율(2×) — 3D 스프라이트에서도 글자가 또렷하게
  font: 27,       // 논리 px 글자 크기(캔버스 54px)
  weight: 600,
  lh: 34,         // 줄 간격
  padX: 36,       // 좌우 여백
  minW: 120,      // 캡슐 최소 폭
  maxW: 440,      // 캡슐 최대 폭 — 넘으면 2줄로 접힌다
  h1: 60,         // 1줄 캡슐 높이
  h2: 92,         // 2줄 캡슐 높이
  r2: 22,         // 2줄 모서리 반지름(1줄은 h/2 완전 알약)
  tailW: 14,      // 아래 포인터 노치 밑변
  tailH: 8,       // 포인터 노치 높이
  margin: 4,      // 테두리 잘림 방지 여백
};
let bubbleMeasureCtx = null;

// 말풍선 줄 나눔 — 공백 단위로 먼저 접고, 한 낱말이 한 줄 폭을 넘으면 글자 단위로 쪼갠다.
function bubbleWrap(ctx, str, maxTextW) {
  if (ctx.measureText(str).width <= maxTextW) return [str];
  const pieces = [];
  for (const word of str.split(/\s+/).filter(Boolean)) {
    if (ctx.measureText(word).width <= maxTextW) { pieces.push({ s: word, sp: true }); continue; }
    let chunk = '', first = true;
    for (const ch of word) {
      if (chunk && ctx.measureText(chunk + ch).width > maxTextW) { pieces.push({ s: chunk, sp: first }); first = false; chunk = ch; }
      else chunk += ch;
    }
    if (chunk) pieces.push({ s: chunk, sp: first });
  }
  const lines = []; let line = '';
  for (const p of pieces) {
    const cand = line ? (p.sp ? line + ' ' + p.s : line + p.s) : p.s;
    if (!line || ctx.measureText(cand).width <= maxTextW) line = cand;
    else { lines.push(line); line = p.s; }
  }
  if (line) lines.push(line);
  return lines;
}

// 캡슐 + 아래 포인터 노치를 한 패스로 — 테두리가 꼬리까지 끊김 없이 이어진다.
function bubblePath(x, x0, y0, w, h, r, tailCx, tailW, tailH) {
  const rr = Math.min(r, w / 2, h / 2);
  const x1 = x0 + w, y1 = y0 + h;
  x.beginPath();
  x.moveTo(x0 + rr, y0);
  x.lineTo(x1 - rr, y0);
  x.quadraticCurveTo(x1, y0, x1, y0 + rr);
  x.lineTo(x1, y1 - rr);
  x.quadraticCurveTo(x1, y1, x1 - rr, y1);
  if (tailH > 0) {
    x.lineTo(tailCx + tailW / 2, y1);
    x.lineTo(tailCx, y1 + tailH);
    x.lineTo(tailCx - tailW / 2, y1);
  }
  x.lineTo(x0 + rr, y1);
  x.quadraticCurveTo(x0, y1, x0, y1 - rr);
  x.lineTo(x0, y0 + rr);
  x.quadraticCurveTo(x0, y0, x0 + rr, y0);
  x.closePath();
}

export function bubbleTex(text, gold = false) {
  const B = BUBBLE;
  if (!bubbleMeasureCtx) bubbleMeasureCtx = cv(8, 8).getContext('2d');
  const mc = bubbleMeasureCtx;
  const str = String(text == null ? '' : text);
  const maxTextW = B.maxW - B.padX * 2;
  // 2줄을 넘는 아주 긴 문구만 글자를 살짝 줄여 2줄 안에 넣는다(게임 문구는 전부 27px 2줄 이내).
  let fs = B.font, lines;
  for (;;) {
    mc.font = `${B.weight} ${fs}px ${KFONT}`;
    lines = bubbleWrap(mc, str, maxTextW);
    if (lines.length <= 2 || fs <= 16) break;
    fs -= 2;
  }
  if (lines.length > 2) lines = [lines[0], lines.slice(1).join(' ')];
  const two = lines.length > 1;
  let textW = 0;
  for (const l of lines) textW = Math.max(textW, mc.measureText(l).width);
  const boxW = Math.round(Math.min(B.maxW, Math.max(B.minW, textW + B.padX * 2)));
  const boxH = two ? B.h2 : B.h1;
  const W = boxW + B.margin * 2;
  const H = boxH + B.tailH + B.margin * 2;
  const c = cv(Math.round(W * B.ss), Math.round(H * B.ss)), x = c.getContext('2d');
  x.scale(B.ss, B.ss);
  x.clearRect(0, 0, W, H);
  const bx = B.margin, by = B.margin;
  const r = two ? Math.min(B.r2, boxH / 2) : boxH / 2;
  bubblePath(x, bx, by, boxW, boxH, r, bx + boxW / 2, B.tailW, B.tailH);
  // 필 — 위가 아주 살짝 밝은 수직 그라디언트로 깊이만 준다(무거운 shadowBlur 없음)
  const fill = x.createLinearGradient(0, by, 0, by + boxH);
  if (gold) {
    fill.addColorStop(0, 'rgba(40, 32, 18, 0.95)');
    fill.addColorStop(0.5, 'rgba(28, 23, 15, 0.94)');
    fill.addColorStop(1, 'rgba(20, 16, 10, 0.94)');
  } else {
    fill.addColorStop(0, 'rgba(34, 34, 39, 0.92)');
    fill.addColorStop(0.5, 'rgba(22, 22, 25, 0.90)');
    fill.addColorStop(1, 'rgba(15, 15, 18, 0.90)');
  }
  x.fillStyle = fill;
  x.fill();
  // 얇은 금박 테두리
  x.lineJoin = 'round';
  x.lineWidth = gold ? 2 : 1.75;
  if (gold) {
    const stroke = x.createLinearGradient(bx, by, bx + boxW, by + boxH);
    stroke.addColorStop(0, 'rgba(246, 223, 166, 0.95)');
    stroke.addColorStop(0.5, 'rgba(228, 190, 115, 0.90)');
    stroke.addColorStop(1, 'rgba(188, 146, 72, 0.88)');
    x.strokeStyle = stroke;
  } else {
    x.strokeStyle = 'rgba(212, 175, 110, 0.45)';
  }
  x.stroke();
  // 글자 — warm white / VIP 샴페인
  x.fillStyle = gold ? '#FCE7B2' : '#F8F6F2';
  x.font = `${B.weight} ${fs}px ${KFONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const cy = by + boxH / 2;
  lines.forEach((l, i) => x.fillText(l, bx + boxW / 2, cy + (i - (lines.length - 1) / 2) * B.lh));
  const t = textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
  t.userData = { aspect: W / H, lines: lines.length, gold: !!gold };
  return t;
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
    // PR #64 — 1번 원화의 블루 아워(황혼) 하늘: 짙은 남청 → 청회색 → 지평선의 부드러운 살구빛
    //   ※ 하늘 구체(Sphere 200)에서 보이는 하늘은 캔버스 위쪽 절반(V 0.5~1 = y 0~H/2)이다 — 지평선 색은 정확히 y=H/2 에 둔다.
    g.addColorStop(0, '#1a2a48'); g.addColorStop(0.16, '#2b4268'); g.addColorStop(0.32, '#46618a');
    g.addColorStop(0.44, '#7c90ac'); g.addColorStop(0.50, '#c9a590'); g.addColorStop(0.56, '#dcb493'); g.addColorStop(1, '#c9a88e');
  } else {
    g.addColorStop(0, '#dfeaf5'); g.addColorStop(0.7, '#f2e6d4'); g.addColorStop(1, '#f7d9b0');
  }
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rnd = R(88);
  if (dusk) {
    // 옅은 저녁 구름 띠(가로로 길게 늘어진 소프트 브러시) — 원화의 잔잔한 구름결
    for (let i = 0; i < 26; i++) {
      const cy = H * (0.10 + rnd() * 0.38), cx0 = rnd() * W, rw = 90 + rnd() * 220, rh = 5 + rnd() * 13;
      const cg = x.createRadialGradient(cx0, cy, 0, cx0, cy, rw);
      cg.addColorStop(0, i % 3 ? 'rgba(176,190,214,0.16)' : 'rgba(232,200,178,0.13)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      x.save(); x.translate(cx0, cy); x.scale(1, rh / rw); x.translate(-cx0, -cy);
      x.fillStyle = cg; x.beginPath(); x.arc(cx0, cy, rw, 0, 6.2832); x.fill(); x.restore();
    }
  }
  for (let i = 0; i < 120; i++) {
    const y = rnd() * H * 0.5;
    const a = (0.12 + rnd() * 0.5 * (1 - y / H)) * (dusk ? 0.32 : 1);
    x.fillStyle = `rgba(255,250,240,${a})`;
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

/* 낮에 보는 주변 상가 외벽 — 밝은 석재 + 유리창 (밤 빌딩 텍스처와 별개) */
export function dayFacadeTex(seed = 11) {
  const W = 512, H = 512, c = cv(W, H), x = c.getContext('2d');
  const rnd = R(seed);
  const base = x.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#e6e0d2'); base.addColorStop(1, '#cfc7b6');
  x.fillStyle = base; x.fillRect(0, 0, W, H);
  // 가로 줄눈
  x.strokeStyle = 'rgba(120,110,96,0.22)'; x.lineWidth = 2;
  for (let y = 0; y < H; y += 64) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
  const cols = 5, rows = 6, cw = W / cols, ch = H / rows;
  for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
    const px = cc * cw + 14, py = r * ch + 16, w = cw - 28, h = ch - 30;
    const g = x.createLinearGradient(px, py, px, py + h);
    if (rnd() < 0.28) { g.addColorStop(0, '#f8ecd0'); g.addColorStop(1, '#dcc49a'); }
    else { g.addColorStop(0, '#9fb0bd'); g.addColorStop(1, '#6e8090'); }
    x.fillStyle = g; x.fillRect(px, py, w, h);
    x.strokeStyle = 'rgba(70,64,56,0.5)'; x.lineWidth = 3; x.strokeRect(px, py, w, h);
    x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px, py + h * 0.45); x.lineTo(px + w, py + h * 0.45); x.stroke();
  }
  // 1층 상가 띠
  x.fillStyle = 'rgba(90,74,58,0.85)'; x.fillRect(0, H - 74, W, 74);
  x.fillStyle = 'rgba(255,232,190,0.55)'; x.fillRect(8, H - 66, W - 16, 58);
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
  x.fillStyle = 'rgba(201,164,92,0.72)'; x.font = `600 66px ${SFONT}`; x.textAlign = 'center'; x.fillText('DELIVERY', S / 2, S / 2 + 4);
  x.font = `500 28px ${SFONT}`; x.fillText('DROP ZONE', S / 2, S / 2 + 52); x.textAlign = 'left';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

/* 엘리베이터 안 — 문이 열렸을 때 보이는 승강장 내부(브러시드 스틸·미러·황동 손잡이·천장 조명) */
export function elevatorCabTex() {
  const W = 512, H = 640, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3a3f45'); g.addColorStop(0.35, '#5d646b'); g.addColorStop(1, '#2c3035');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 브러시드 결
  const rnd = R(77);
  for (let i = 0; i < 160; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.015 + rnd() * 0.03})`;
    x.lineWidth = 1;
    const yy = rnd() * H;
    x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke();
  }
  // 뒷벽 미러
  const mg = x.createLinearGradient(0, 140, 0, 470);
  mg.addColorStop(0, 'rgba(210,225,235,0.5)'); mg.addColorStop(0.5, 'rgba(150,170,185,0.35)'); mg.addColorStop(1, 'rgba(90,105,120,0.45)');
  x.fillStyle = mg; x.fillRect(64, 130, W - 128, 330);
  x.strokeStyle = 'rgba(232,210,166,0.75)'; x.lineWidth = 5; x.strokeRect(64, 130, W - 128, 330);
  // 천장 조명
  const lg = x.createLinearGradient(0, 0, 0, 60);
  lg.addColorStop(0, '#fff6e0'); lg.addColorStop(1, '#d8b478');
  x.fillStyle = lg; x.fillRect(W * 0.18, 18, W * 0.64, 26);
  x.fillStyle = 'rgba(255,236,190,0.35)'; x.fillRect(W * 0.1, 44, W * 0.8, 60);
  // 황동 손잡이 (뒷벽 가로 바)
  x.fillStyle = '#d8b46c'; x.fillRect(96, 352, W - 192, 14);
  x.fillStyle = 'rgba(255,240,200,0.55)'; x.fillRect(96, 352, W - 192, 4);
  // 바닥
  x.fillStyle = '#1b1e22'; x.fillRect(0, H - 96, W, 96);
  x.fillStyle = 'rgba(201,164,92,0.35)'; x.fillRect(0, H - 100, W, 4);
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
  x.font = `500 22px ${KFONT}`; x.fillText('TODAY ONLY · FINAL HOURS', W / 2, 208);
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

/* 오픈런 대기·돌진 손님 머리 위 배지 — 주황·골드 리본 */
export function openRunBadgeTex() {
  const W = 256, H = 128, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 12;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#ffe0a0'); g.addColorStop(0.5, '#ff9a3a'); g.addColorStop(1, '#c9421a');
  x.fillStyle = g; roundRect(x, 6, 24, W - 12, 80, 14); x.fill();
  x.restore();
  x.fillStyle = '#2a1308'; x.font = `700 42px ${SFONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('OPEN RUN', W / 2, 64);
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

/* ================= B1 식품관 (g9) — 적벽돌 · 그레이 스톤 타일 · 메시 ================= */
/* 적벽돌 — 기준 팔레트 #925747. 1m×1m 에 벽돌 4장(0.25m) × 13줄. 줄눈은 밝은 모르타르. */
export function brickTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(913);
  x.fillStyle = '#c9b9a8'; x.fillRect(0, 0, S, S);           // 모르타르 바탕
  const rows = 13, bw = S / 4, bh = S / rows, gap = 4;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) ? -bw / 2 : 0;
    for (let k = -1; k <= 4; k++) {
      const bx = k * bw + off, by = r * bh;
      const t = 0.82 + rnd() * 0.34;
      const R0 = Math.round(0x92 * t), G0 = Math.round(0x57 * t), B0 = Math.round(0x47 * t);
      x.fillStyle = `rgb(${Math.min(255, R0)},${Math.min(255, G0)},${Math.min(255, B0)})`;
      x.fillRect(bx + gap / 2, by + gap / 2, bw - gap, bh - gap);
      // 벽돌 표면 얼룩·소성 결
      for (let i = 0; i < 5; i++) {
        x.fillStyle = rnd() > 0.5 ? `rgba(60,28,20,${0.05 + rnd() * 0.1})` : `rgba(232,196,168,${0.04 + rnd() * 0.08})`;
        x.fillRect(bx + gap + rnd() * (bw - gap * 3), by + gap + rnd() * (bh - gap * 2.4), 10 + rnd() * 26, 3 + rnd() * 6);
      }
      x.strokeStyle = 'rgba(52,24,16,0.42)'; x.lineWidth = 1.4;
      x.strokeRect(bx + gap / 2, by + gap / 2, bw - gap, bh - gap);
    }
  }
  const t = textureFrom(c, { repeat: [1, 1] });
  t.anisotropy = 8;
  return t;
}

/* 대형 그레이 스톤 바닥 타일 — 기준 #92918D · 타일 약 0.9×0.9m (캔버스 1장 = 2×2 타일 = 1.8m) */
export function stoneTileTex() {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(527);
  x.fillStyle = '#83827e'; x.fillRect(0, 0, S, S);           // 줄눈 바탕
  const n = 2, tw = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const px = i * tw, py = j * tw;
    const t = 0.92 + rnd() * 0.16;
    x.fillStyle = `rgb(${Math.round(0x92 * t)},${Math.round(0x91 * t)},${Math.round(0x8d * t)})`;
    x.fillRect(px + 3, py + 3, tw - 6, tw - 6);
    // 석재 무늬 — 옅은 구름 결 + 미세 반점
    for (let k = 0; k < 10; k++) {
      const gx = px + rnd() * tw, gy = py + rnd() * tw, rad = 24 + rnd() * 70;
      const rg = x.createRadialGradient(gx, gy, 0, gx, gy, rad);
      rg.addColorStop(0, rnd() > 0.5 ? 'rgba(214,212,206,0.07)' : 'rgba(70,68,64,0.07)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = rg; x.beginPath(); x.arc(gx, gy, rad, 0, 6.2832); x.fill();
    }
    for (let k = 0; k < 70; k++) {
      x.fillStyle = rnd() > 0.5 ? 'rgba(60,58,56,0.10)' : 'rgba(230,228,222,0.08)';
      x.fillRect(px + 4 + rnd() * (tw - 8), py + 4 + rnd() * (tw - 8), 1 + rnd() * 2.4, 1 + rnd() * 2.4);
    }
    x.strokeStyle = 'rgba(48,47,45,0.5)'; x.lineWidth = 2.4; x.strokeRect(px + 3, py + 3, tw - 6, tw - 6);
    x.strokeStyle = 'rgba(206,204,198,0.22)'; x.lineWidth = 1; x.strokeRect(px + 5, py + 5, tw - 10, tw - 10);
  }
  const t = textureFrom(c, { repeat: [19, 22] });
  t.anisotropy = 8;
  return t;
}

/* 블랙 철제 메쉬 (푸드코트 상부 선반 패널용) — 알파 컷아웃 */
export function meshTex() {
  const S = 128, c = cv(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  x.strokeStyle = '#1b1b1e'; x.lineWidth = 4;
  for (let i = 0; i <= 8; i++) {
    const p = i * (S / 8);
    x.beginPath(); x.moveTo(p, 0); x.lineTo(p, S); x.stroke();
    x.beginPath(); x.moveTo(0, p); x.lineTo(S, p); x.stroke();
  }
  const t = textureFrom(c, { repeat: [3, 2] });
  t.anisotropy = 4;
  return t;
}

/* ================= PR #64 (2027-01-03) — 황혼 명품 외관: 석재·아치창·광장·난간·업라이트 =================
   1번 원화(0-01-exterior-dusk.png) 분위기를 게임 외관에 그대로 옮기기 위한 캔버스 텍스처 모음.
   · 전부 절차적(외부 이미지 0) · 작은 캔버스(≤512px) 위주로 가볍게 · 기존 텍스처는 건드리지 않고 새로만 추가한다. */

// 웜 아이보리 석재(limestone) 애슐러 블록 — 512px 타일 = 3.2m(0.8m 코스 4단) · 엇갈린 세로 줄눈 · 부드러운 결
export function limestoneTex(seed = 5) {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(seed);
  x.fillStyle = '#d8c9ac'; x.fillRect(0, 0, S, S);
  const rows = 4, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * rh, off = (r % 2) * (S / 4);
    for (let k = -1; k < 2; k++) {
      const bx = k * (S / 2) + off, bw = S / 2;
      const v = Math.round(rnd() * 15 - 7);
      const gg = x.createLinearGradient(0, y0, 0, y0 + rh);
      gg.addColorStop(0, `rgb(${238 + v},${227 + v},${204 + v})`);
      gg.addColorStop(0.55, `rgb(${229 + v},${216 + v},${190 + v})`);
      gg.addColorStop(1, `rgb(${214 + v},${200 + v},${172 + v})`);
      x.fillStyle = gg; x.fillRect(bx + 1.5, y0 + 1.5, bw - 3, rh - 3);
      x.fillStyle = 'rgba(255,250,236,0.20)'; x.fillRect(bx + 1.5, y0 + 1.5, bw - 3, 3);
      for (let q = 0; q < 4; q++) {
        x.strokeStyle = `rgba(${rnd() > 0.5 ? '255,246,228' : '150,132,104'},${0.04 + rnd() * 0.06})`;
        x.lineWidth = 1 + rnd();
        const yy = y0 + 10 + rnd() * (rh - 20);
        x.beginPath(); x.moveTo(bx + 8, yy);
        x.bezierCurveTo(bx + bw * 0.3, yy + (rnd() - 0.5) * 6, bx + bw * 0.7, yy + (rnd() - 0.5) * 6, bx + bw - 8, yy + (rnd() - 0.5) * 4);
        x.stroke();
      }
    }
    x.fillStyle = 'rgba(136,118,92,0.52)'; x.fillRect(0, r * rh - 1, S, 2.4);
    x.fillStyle = 'rgba(255,248,234,0.32)'; x.fillRect(0, r * rh + 1.4, S, 1.4);
  }
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (S / 4);
    for (let k = -1; k < 2; k++) {
      const vx = k * (S / 2) + off;
      x.fillStyle = 'rgba(136,118,92,0.48)'; x.fillRect(vx - 1, r * rh, 2.2, rh);
      x.fillStyle = 'rgba(255,248,234,0.26)'; x.fillRect(vx + 1.2, r * rh, 1.3, rh);
    }
  }
  speckle(x, S, S, 1200, seed + 9, 0.03, 1.1);
  const t = textureFrom(c, { repeat: [1, 1] });
  t.anisotropy = 4;
  return t;
}

// 넓은 석재 타일 광장 — 따뜻한 회갈색 큰 판석(512px 타일 = 4.8m · 판석 1.2m 4×4) · 줄눈 · 옅은 습기 얼룩
export function plazaStoneTex(seed = 12) {
  const S = 512, c = cv(S, S), x = c.getContext('2d');
  const rnd = R(seed);
  x.fillStyle = '#75695c'; x.fillRect(0, 0, S, S);
  const n = 4, t = S / n;
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
    const v = Math.round(rnd() * 34 - 17);
    x.fillStyle = `rgb(${156 + v},${148 + v},${134 + v})`;
    x.fillRect(q * t + 2.5, r * t + 2.5, t - 5, t - 5);
    const gg = x.createRadialGradient(q * t + rnd() * t, r * t + rnd() * t, 0, q * t + t / 2, r * t + t / 2, t * 0.72);
    gg.addColorStop(0, rnd() > 0.5 ? 'rgba(78,70,62,0.22)' : 'rgba(214,202,186,0.14)');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gg; x.fillRect(q * t + 2.5, r * t + 2.5, t - 5, t - 5);
    // 판석 가장자리 하이라이트(위·왼) + 그늘(아래·오른)
    x.fillStyle = 'rgba(236,226,208,0.16)'; x.fillRect(q * t + 2.5, r * t + 2.5, t - 5, 2.5);
    x.fillRect(q * t + 2.5, r * t + 2.5, 2.5, t - 5);
    x.fillStyle = 'rgba(60,54,46,0.20)'; x.fillRect(q * t + 2.5, r * t + t - 4.5, t - 5, 2);
  }
  x.strokeStyle = 'rgba(48,42,36,0.9)'; x.lineWidth = 4.5;
  for (let i = 0; i <= n; i++) {
    const p = i * t;
    x.beginPath(); x.moveTo(p, 0); x.lineTo(p, S); x.stroke();
    x.beginPath(); x.moveTo(0, p); x.lineTo(S, p); x.stroke();
  }
  speckle(x, S, S, 2400, seed + 3, 0.045, 1.5);
  for (let i = 0; i < 12; i++) {
    const px = rnd() * S, py = rnd() * S, rad = 30 + rnd() * 64;
    const gg = x.createRadialGradient(px, py, 0, px, py, rad);
    gg.addColorStop(0, 'rgba(52,46,40,0.15)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gg; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill();
  }
  const tx = textureFrom(c, { repeat: [1, 1] });
  tx.anisotropy = 8;
  return tx;
}

// 석재 난간동자(baluster) — 알파 컷아웃 2개/256px. 천장 위 난간(발러스트레이드) 평면에 반복.
export function balustradeTex() {
  const W = 256, H = 128, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  for (let i = 0; i < 2; i++) {
    const cx = 64 + i * 128;
    const g = x.createLinearGradient(cx - 24, 0, cx + 24, 0);
    g.addColorStop(0, '#b9a888'); g.addColorStop(0.35, '#f2e6cf'); g.addColorStop(0.62, '#e0d1b4'); g.addColorStop(1, '#9d8d70');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(cx - 9, 0); x.lineTo(cx + 9, 0);
    x.bezierCurveTo(cx + 9, 16, cx + 23, 26, cx + 23, 50);
    x.bezierCurveTo(cx + 23, 72, cx + 10, 80, cx + 9, 94);
    x.bezierCurveTo(cx + 8, 106, cx + 21, 110, cx + 22, 122);
    x.lineTo(cx + 22, 128); x.lineTo(cx - 22, 128); x.lineTo(cx - 22, 122);
    x.bezierCurveTo(cx - 21, 110, cx - 8, 106, cx - 9, 94);
    x.bezierCurveTo(cx - 10, 80, cx - 23, 72, cx - 23, 50);
    x.bezierCurveTo(cx - 23, 26, cx - 9, 16, cx - 9, 0);
    x.closePath(); x.fill();
    // 목(neck) 홈 그림자
    x.fillStyle = 'rgba(90,74,52,0.35)'; x.fillRect(cx - 12, 26, 24, 2.5); x.fillRect(cx - 12, 96, 24, 2.5);
  }
  return textureFrom(c, { repeat: [1, 1], wrap: THREE.RepeatWrapping });
}

// 건물 업라이트(아래→위로 번지는 따뜻한 빛기둥) — 가산(Additive) 평면용 세로 그라데이션
export function uplightTex() {
  const W = 64, H = 256, c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, 'rgba(255,216,152,0.62)');
  g.addColorStop(0.3, 'rgba(255,200,124,0.26)');
  g.addColorStop(0.68, 'rgba(255,190,112,0.07)');
  g.addColorStop(1, 'rgba(255,186,108,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'destination-out';
  const hg = x.createLinearGradient(0, 0, W, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0.96)'); hg.addColorStop(0.34, 'rgba(0,0,0,0.12)');
  hg.addColorStop(0.5, 'rgba(0,0,0,0)'); hg.addColorStop(0.66, 'rgba(0,0,0,0.12)'); hg.addColorStop(1, 'rgba(0,0,0,0.96)');
  x.fillStyle = hg; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping });
}

// 1F 쇼윈도 블랙 프레임 그리드(알파 컷아웃) — 유리 자리는 투명, 프레임·멀리언·트랜섬만 검정 + 황동 하이라이트
export function showWindowFrameTex() {
  const W = 512, H = 248, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  const f = 11;
  const bar = (bx, by, bw, bh) => {
    bx = Math.round(bx); by = Math.round(by);
    x.fillStyle = '#141519'; x.fillRect(bx, by, bw, bh);
    x.fillStyle = 'rgba(205,178,126,0.42)'; x.fillRect(bx, by, bw, 1.6); x.fillRect(bx, by, 1.6, bh);
  };
  bar(0, 0, W, f); bar(0, H - f, W, f); bar(0, 0, f, H); bar(W - f, 0, f, H);
  bar(Math.round(W / 3) - f / 2, 0, f, H); bar(Math.round(2 * W / 3) - f / 2, 0, f, H);
  const ty = Math.round(H * 0.74);
  bar(0, ty - f / 2, W, f);
  // 유리 가장자리 은은한 반사(프레임 옆 얇은 빛줄)
  x.fillStyle = 'rgba(255,240,210,0.07)';
  x.fillRect(f, f, Math.round(W / 3) - f * 1.5, 3); x.fillRect(Math.round(W / 3) + f / 2, f, Math.round(W / 3) - f, 3);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping, aniso: 4 });
}

// 2F~5F 대형 아치 유리창 — 검정 프레임 + 황금빛 실내 발광(알파 컷아웃: 아치 바깥은 투명 → 뒤 석재가 보인다)
//   variant 0=부티크(샹들리에·마네킹) 1=리빙(램프·소파) 2=컬처(모빌·선반) 3=시네마(붉은 좌석·스크린)
export function archWindowTex({ wM = 4.4, hM = 3.05, variant = 0 } = {}) {
  const W = 384, H = Math.max(120, Math.round(W * (hM / wM)));
  const c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  const rnd = R(101 + variant * 37);
  const ins = 2;
  const Lx = ins, Rx = W - ins, top = ins, bot = H - ins, rad = (Rx - Lx) / 2, cx = W / 2, cy = top + rad;
  const arch = () => {
    x.beginPath();
    x.moveTo(Lx, bot); x.lineTo(Lx, cy);
    x.arc(cx, cy, rad, Math.PI, 0, false);
    x.lineTo(Rx, bot); x.closePath();
  };
  // ── 실내 발광(황금빛)
  x.save(); arch(); x.clip();
  const pal = [
    ['#fff6d8', '#f6d79a', '#dfae70'],   // 0 부티크
    ['#fff2cf', '#f1cc8a', '#d4a065'],   // 1 리빙
    ['#fff7dc', '#f3d595', '#d8aa6c'],   // 2 컬처
    ['#ffecc2', '#eebf7f', '#c48c58'],   // 3 시네마
  ][variant % 4];
  const g = x.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, pal[0]); g.addColorStop(0.42, pal[1]); g.addColorStop(1, pal[2]);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 천장 코브(위쪽 밝은 띠) + 2층 난간 띠(아치 하단 쪽 수평 띠)
  const coveY = Math.round(cy - rad * 0.30);
  const cg = x.createLinearGradient(0, coveY, 0, coveY + H * 0.10);
  cg.addColorStop(0, 'rgba(255,250,232,0.85)'); cg.addColorStop(1, 'rgba(255,246,224,0)');
  x.fillStyle = cg; x.fillRect(0, coveY, W, H * 0.10);
  const mezzY = Math.round(top + (bot - top) * 0.58);
  x.fillStyle = 'rgba(120,84,46,0.30)'; x.fillRect(0, mezzY, W, Math.max(2, H * 0.018));
  x.fillStyle = 'rgba(255,244,214,0.35)'; x.fillRect(0, mezzY - H * 0.03, W, H * 0.028);
  // 실내 실루엣 — 바닥 쪽 진열·가구(어두운 따뜻한 갈색)
  const sil = 'rgba(96,60,28,0.34)';
  const nSil = 3 + (variant % 2);
  for (let i = 0; i < nSil; i++) {
    const sw = W * (0.10 + rnd() * 0.10), sh = (bot - mezzY) * (0.35 + rnd() * 0.45);
    const sx = Lx + rad * 0.25 + (i + 0.2 + rnd() * 0.5) * ((Rx - Lx - rad * 0.5) / nSil);
    x.fillStyle = sil;
    x.fillRect(sx, bot - sh, sw, sh);
  }
  // 샹들리에/램프 불빛 점 — 위쪽 1~2줄
  for (let row = 0; row < 2; row++) {
    const n = 4 + variant;
    for (let i = 0; i < n; i++) {
      const lx = Lx + (Rx - Lx) * ((i + 0.5) / n + (row ? 0.05 : 0));
      const ly = coveY + H * (0.06 + row * 0.10);
      const rg = x.createRadialGradient(lx, ly, 0, lx, ly, W * 0.05);
      rg.addColorStop(0, 'rgba(255,252,236,0.95)'); rg.addColorStop(0.35, 'rgba(255,236,186,0.5)'); rg.addColorStop(1, 'rgba(255,226,160,0)');
      x.fillStyle = rg; x.beginPath(); x.arc(lx, ly, W * 0.05, 0, 6.2832); x.fill();
    }
  }
  // variant 3 시네마: 붉은 좌석 띠 + 스크린 빛
  if (variant % 4 === 3) {
    x.fillStyle = 'rgba(140,40,34,0.45)'; x.fillRect(Lx, mezzY + H * 0.05, Rx - Lx, bot - mezzY - H * 0.05);
    x.fillStyle = 'rgba(215,235,255,0.40)'; x.fillRect(cx - rad * 0.55, mezzY - H * 0.12, rad * 1.1, H * 0.16);
  }
  // 유리 반사 하이라이트(옅은 사선 두 줄)
  x.globalAlpha = 0.10; x.fillStyle = '#ffffff';
  x.beginPath(); x.moveTo(Lx + rad * 0.5, top); x.lineTo(Lx + rad * 0.95, top); x.lineTo(Lx + rad * 0.2, bot); x.lineTo(Lx, bot); x.closePath(); x.fill();
  x.globalAlpha = 1;
  x.restore();

  // ── 검정 프레임(아치 바깥 테두리) — 굵게, 황동빛 얇은 하이라이트
  x.save(); arch();
  x.lineWidth = Math.max(4, W * 0.036); x.strokeStyle = '#111216'; x.stroke();
  x.lineWidth = Math.max(1, W * 0.008); x.strokeStyle = 'rgba(196,164,104,0.45)'; x.stroke();
  x.restore();
  // ── 멀리언(세로 2개 · 가로 3개) — 아치 안쪽만
  x.save(); arch(); x.clip();
  const barW = Math.max(3, W * 0.026), barW2 = Math.max(3, W * 0.022);
  x.fillStyle = '#111216';
  for (const k of [1 / 3, 2 / 3]) x.fillRect(Math.round(Lx + (Rx - Lx) * k - barW / 2), top, barW, bot - top);
  for (const f of [0.30, 0.56, 0.80]) {
    const yy = Math.round(top + (bot - top) * f);
    x.fillRect(Lx, yy - barW2 / 2, Rx - Lx, barW2);
  }
  // 아치 처마(스프링 라인) 가로대
  x.fillRect(Lx, Math.round(cy) - barW2 / 2, Rx - Lx, barW2);
  x.fillStyle = 'rgba(206,176,118,0.30)';
  for (const k of [1 / 3, 2 / 3]) x.fillRect(Math.round(Lx + (Rx - Lx) * k - barW / 2), top, 1.6, bot - top);
  x.restore();
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping, aniso: 4 });
}

// 3연 회전문 실루엣(알파) — 유리 자동문 앞에 얹는 반투명 장식: 청동 개구부 프레임 + 상단 헤더 + 중앙 회전축 + 날개 실루엣
export function revolvingDoorTex() {
  const W = 384, H = 348, c = cv(W, H), x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  const fx1 = 10, fx2 = W - 10, fy1 = 6, fy2 = H - 4, fw = 11;
  const bronze = '#15161a', edge = 'rgba(206,176,118,0.48)';
  // 개구부 프레임(청동)
  x.fillStyle = bronze;
  x.fillRect(fx1, fy1, fx2 - fx1, fw); x.fillRect(fx1, fy2 - fw, fx2 - fx1, fw);
  x.fillRect(fx1, fy1, fw, fy2 - fy1); x.fillRect(fx2 - fw, fy1, fw, fy2 - fy1);
  x.fillStyle = edge;
  x.fillRect(fx1, fy1, fx2 - fx1, 1.6); x.fillRect(fx1, fy1, 1.6, fy2 - fy1);
  // 상단 헤더(트랜섬) — 회전문 드럼 상부 띠
  const hy = Math.round(fy1 + (fy2 - fy1) * 0.19);
  x.fillStyle = bronze; x.fillRect(fx1, hy, fx2 - fx1, 13);
  x.fillStyle = edge; x.fillRect(fx1, hy, fx2 - fx1, 1.4);
  // 드럼 상부 곡면 힌트 — 헤더 아래 옅은 곡선 띠
  x.strokeStyle = 'rgba(20,22,26,0.60)'; x.lineWidth = 5;
  x.beginPath(); x.ellipse(W / 2, hy + 24, (fx2 - fx1) * 0.36, 16, 0, 0, Math.PI); x.stroke();
  // 중앙 회전축 — 헤더 ~ 바닥
  const cx = W / 2;
  x.fillStyle = bronze;
  x.fillRect(cx - 9, hy + 10, 18, fy2 - hy - 10);
  x.fillStyle = edge; x.fillRect(cx - 9, hy + 10, 2, fy2 - hy - 10);
  x.fillRect(cx - 26, hy + 14, 52, 9);
  // 날개(정면에서 얇게 보이는 회전문 날개 2장) — 축 좌우로 살짝 꺾인 반투명 유리 + 청동 테두리
  for (const s of [-1, 1]) {
    const wx = cx + s * (fx2 - fx1) * 0.17;
    const g = x.createLinearGradient(wx - 26, 0, wx + 26, 0);
    g.addColorStop(0, 'rgba(255,232,182,0.07)'); g.addColorStop(0.5, 'rgba(255,240,206,0.24)'); g.addColorStop(1, 'rgba(255,232,182,0.07)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(cx, hy + 16); x.lineTo(wx + s * 22, hy + 26); x.lineTo(wx + s * 22, fy2 - 18); x.lineTo(cx, fy2 - 10); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(21,22,26,0.9)'; x.lineWidth = 5;
    x.beginPath(); x.moveTo(wx + s * 22, hy + 26); x.lineTo(wx + s * 22, fy2 - 18); x.stroke();
    x.strokeStyle = 'rgba(206,176,118,0.30)'; x.lineWidth = 1.2; x.stroke();
  }
  // 바닥 문턱
  x.fillStyle = bronze; x.fillRect(fx1, fy2 - 20, fx2 - fx1, 6);
  return textureFrom(c, { wrap: THREE.ClampToEdgeWrapping, aniso: 4 });
}

// 측면(동·서) 외관 패널 — 석재 + 아치창 줄 + 층별 필라스터를 한 장에 그린다(길이 lenM×높이 hM 미터 비율).
//   반환 { map, emissive }: map = 석재+아치창(불 켜진 실내), emissive = 검은 바탕에 창·업라이트 빛만.
export function sideFacadeTex({ lenM = 24, hM = 3.75, nWin = 4, variant = 0 } = {}) {
  const W = Math.min(1024, Math.max(256, Math.round(lenM * 30)));
  const H = Math.max(96, Math.round(W * (hM / lenM)));
  const cm = cv(W, H), ce = cv(W, H);
  const m = cm.getContext('2d'), e = ce.getContext('2d');
  const rnd = R(311 + Math.round(lenM * 7) + variant * 13);
  // 석재 바탕 + 코스 줄눈(0.8m)
  const g = m.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#e9dcc2'); g.addColorStop(0.6, '#e2d3b7'); g.addColorStop(1, '#d3c2a3');
  m.fillStyle = g; m.fillRect(0, 0, W, H);
  e.fillStyle = '#000000'; e.fillRect(0, 0, W, H);
  const course = H / Math.max(1, hM / 0.8);
  m.strokeStyle = 'rgba(136,118,92,0.42)'; m.lineWidth = 1.4;
  for (let y = course; y < H; y += course) { m.beginPath(); m.moveTo(0, y); m.lineTo(W, y); m.stroke(); }
  for (let y = 0, r = 0; y < H; y += course, r++) {
    const off = (r % 2) * (W / Math.max(2, nWin * 2));
    for (let x = off; x < W; x += W / Math.max(2, nWin)) {
      m.strokeStyle = 'rgba(136,118,92,0.30)'; m.lineWidth = 1.2;
      m.beginPath(); m.moveTo(x, y); m.lineTo(x, Math.min(H, y + course)); m.stroke();
    }
  }
  // 필라스터(세로 기둥) — 칸 경계마다 + 양끝
  const N = Math.max(1, nWin), slot = W / N;
  const pilW = Math.max(6, Math.min(slot * 0.14, W * 0.022));
  const pilAt = (px) => {
    m.fillStyle = 'rgba(255,248,232,0.62)'; m.fillRect(px - pilW / 2, H * 0.02, pilW, H * 0.95);
    const sg = m.createLinearGradient(px - pilW / 2, 0, px - pilW / 2 - Math.max(4, pilW * 0.8), 0);
    sg.addColorStop(0, 'rgba(90,74,52,0.30)'); sg.addColorStop(1, 'rgba(90,74,52,0)');
    m.fillStyle = sg; m.fillRect(px - pilW / 2 - Math.max(4, pilW * 0.8), H * 0.02, Math.max(4, pilW * 0.8), H * 0.95);
    m.fillStyle = 'rgba(120,100,74,0.35)'; m.fillRect(px + pilW / 2, H * 0.02, 1.4, H * 0.95);
  };
  pilAt(Math.max(2, pilW * 0.5));
  pilAt(W - Math.max(2, pilW * 0.5));
  for (let i = 1; i < N; i++) pilAt(slot * i);
  // 상단 처마 몰딩 띠 + 하단 베이스
  m.fillStyle = 'rgba(250,240,220,0.85)'; m.fillRect(0, 0, W, Math.max(3, H * 0.06));
  m.fillStyle = 'rgba(110,92,68,0.45)'; m.fillRect(0, Math.max(3, H * 0.06), W, Math.max(2, H * 0.02));
  m.fillStyle = 'rgba(120,102,78,0.55)'; m.fillRect(0, H - Math.max(3, H * 0.07), W, Math.max(3, H * 0.07));
  // 아치 창 — 칸마다 하나(세로로 선 비율 유지: 폭 = 높이×0.8 이하, 칸 폭의 66% 이하)
  const wh = H * 0.72, wy0 = H * 0.13, wy1 = wy0 + wh;
  const ww = Math.min(wh * 0.86, slot * 0.66);
  for (let i = 0; i < N; i++) {
    const wx = slot * (i + 0.5) - ww / 2;
    const rad = Math.min(ww / 2, wh * 0.5), cx = wx + ww / 2, cy = wy0 + rad;
    const arch = (ctx) => {
      ctx.beginPath(); ctx.moveTo(wx, wy1); ctx.lineTo(wx, cy); ctx.arc(cx, cy, rad, Math.PI, 0, false); ctx.lineTo(wx + ww, wy1); ctx.closePath();
    };
    for (const ctx of [m, e]) {
      ctx.save(); arch(ctx); ctx.clip();
      const gg = ctx.createLinearGradient(0, wy0, 0, wy1);
      gg.addColorStop(0, '#fff4d2'); gg.addColorStop(0.45, '#f0cc8c'); gg.addColorStop(1, '#d2a066');
      ctx.fillStyle = gg; ctx.fillRect(wx, wy0, ww, wh);
      ctx.fillStyle = 'rgba(255,250,230,0.85)';
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(wx + ww * ((k + 0.5) / 4), wy0 + rad * 0.95, Math.max(1.5, ww * 0.035), 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = 'rgba(120,84,46,0.30)'; ctx.fillRect(wx, wy0 + wh * 0.60, ww, Math.max(1.5, wh * 0.02));
      ctx.fillStyle = 'rgba(96,60,28,0.30)';
      for (let k = 0; k < 2; k++) { const sw = ww * (0.16 + rnd() * 0.1); ctx.fillRect(wx + ww * (0.16 + k * 0.36), wy1 - wh * 0.26, sw, wh * 0.26); }
      ctx.restore();
      ctx.save(); arch(ctx); ctx.strokeStyle = '#111216'; ctx.lineWidth = Math.max(2.2, ww * 0.075); ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#111216';
      ctx.fillRect(cx - Math.max(1, ww * 0.025), wy0, Math.max(2, ww * 0.05), wh);
      for (const f of [0.40, 0.72]) ctx.fillRect(wx, wy0 + wh * f - Math.max(1, wh * 0.014), ww, Math.max(2, wh * 0.028));
    }
  }
  const mk = (canvas) => textureFrom(canvas, { wrap: THREE.ClampToEdgeWrapping, aniso: 4 });
  return { map: mk(cm), emissive: mk(ce) };
}
