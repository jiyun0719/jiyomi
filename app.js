/* ────────────────────────────────────────────────
   피클 비서실 · 꿀뚱이의 픽셀 오피스
   Canvas 픽셀 맵 + 꿀뚱이 애니메이션 + 할 일 보드
   (의존성 없음 · 개인정보 없음)
   ──────────────────────────────────────────────── */
(() => {
  'use strict';

  /* ── 상수 ─────────────────────────────────────── */
  const W = 480, H = 300;
  const FLOOR_TOP = 170;     // 방 바닥이 끝나는 y (복도 시작)
  const CORRIDOR_Y = 232;    // 복도 이동 라인
  const WALL_BOTTOM = 288;

  const MODE_KEY = 'pickle-office-mode-v1';
  const TODO_KEY = 'pickle-office-todos-v1';

  const ROOMS = [
    { key: 'work',    title: '작업실', en: 'WORK DESK',    x: 8,   w: 152, doorX: 84,  seat: { x: 94,  y: 126 }, mode: 'focus'   },
    { key: 'meeting', title: '회의실', en: 'MEETING ROOM', x: 168, w: 144, doorX: 240, seat: { x: 240, y: 132 }, mode: 'meeting' },
    { key: 'lounge',  title: '휴게실', en: 'LOUNGE',       x: 320, w: 152, doorX: 396, seat: { x: 384, y: 146 }, mode: 'rest'    },
  ].map(r => ({ ...r, y: 8, h: FLOOR_TOP - 8 }));

  const MODES = {
    idle: {
      label: '대기', room: -1, color: '#9ec9a6',
      role: '대기 중 · 지시를 기다리는 중',
      lines: ['대기 중이에요. 뭐 도와드릴까요?', '지시 기다리는 중이에요!', '할 일 있으면 보드에 적어 주세요.', '오늘은 뭐부터 할까요?'],
    },
    focus: {
      label: '집중 업무', room: 0, color: '#7fb2e6',
      role: '집중 업무 중 · 데스크',
      lines: ['집중 업무 중이에요.', '메일 정리하는 중…', '자료 조사 중이에요.', '조용히 집중할게요.'],
    },
    meeting: {
      label: '회의', room: 1, color: '#b79ce0',
      role: '회의 중 · 회의실',
      lines: ['회의 중이에요.', '브리핑 준비 중…', '일정 조율하고 있어요.', '회의록 정리 중!'],
    },
    rest: {
      label: '휴식', room: 2, color: '#9ec9a6',
      role: '휴식 중 · 휴게실',
      lines: ['잠깐 쉬는 중이에요.', '커피 한 잔 하고 올게요.', '충전 중… 곧 다시 일할게요!', '소파가 최고예요.'],
    },
  };

  /* ── DOM ──────────────────────────────────────── */
  const canvas = document.getElementById('office');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const speechText = document.getElementById('speechText');
  const modeBtns = [...document.querySelectorAll('.mode-btn')];
  const memberRole = document.getElementById('memberRole');
  const modal = document.getElementById('modal');
  const todoForm = document.getElementById('todoForm');
  const todoInput = document.getElementById('todoInput');
  const todoList = document.getElementById('todoList');
  const todoEmpty = document.getElementById('todoEmpty');
  const todoCount = document.getElementById('todoCount');

  /* ── 작은 도우미 ───────────────────────────────── */
  const pad = (n) => Math.round(n);
  function px(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(pad(x), pad(y), pad(w), pad(h));
  }
  function pixelLine(x0, y0, x1, y1, size, color) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.fillStyle = color;
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      ctx.fillRect(pad(x0 + (x1 - x0) * t), pad(y0 + (y1 - y0) * t), size, size);
    }
  }
  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ── 저장소 ───────────────────────────────────── */
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* 저장 불가 시 무시 */ }
  }

  /* ── 상태 ─────────────────────────────────────── */
  const state = {
    mode: 'idle',
    hoverRoom: -1,
    todos: [],
  };

  const honey = {
    x: ROOMS[0].doorX,
    y: CORRIDOR_Y,
    path: [],
    t: 0,
    arrive: null,
    working: false,
  };

  const bubble = { text: '', until: 0 };

  function say(text, dur = 4200) {
    bubble.text = text;
    bubble.until = performance.now() + dur;
    if (speechText) speechText.textContent = text;
  }

  /* ── 모드 / 이동 ──────────────────────────────── */
  function roomAt(x, y) {
    if (y >= FLOOR_TOP - 6) return -1;
    for (let i = 0; i < ROOMS.length; i++) {
      const r = ROOMS[i];
      if (x >= r.x && x <= r.x + r.w) return i;
    }
    return -1;
  }

  function buildPath(roomIdx) {
    const cur = roomAt(honey.x, honey.y);
    const pts = [];
    if (cur >= 0) {
      pts.push({ x: ROOMS[cur].doorX, y: FLOOR_TOP - 26 });
      pts.push({ x: ROOMS[cur].doorX, y: FLOOR_TOP + 8 });
    }
    if (roomIdx >= 0) {
      if (cur !== roomIdx) {
        pts.push({ x: ROOMS[roomIdx].doorX, y: CORRIDOR_Y });
        pts.push({ x: ROOMS[roomIdx].doorX, y: FLOOR_TOP - 26 });
      }
      pts.push({ x: ROOMS[roomIdx].seat.x, y: ROOMS[roomIdx].seat.y });
    }
    return pts;
  }

  function syncModeUI() {
    const m = MODES[state.mode] || MODES.idle;
    modeBtns.forEach((b) => {
      const on = b.dataset.mode === state.mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (memberRole) memberRole.textContent = m.role;
  }

  function setMode(mode, { announce = true, walk = true } = {}) {
    if (!MODES[mode]) mode = 'idle';
    state.mode = mode;
    syncModeUI();
    saveJSON(MODE_KEY, mode);

    const roomIdx = MODES[mode].room;
    if (!walk) {
      honey.path = [];
      if (roomIdx >= 0) { honey.x = ROOMS[roomIdx].seat.x; honey.y = ROOMS[roomIdx].seat.y; }
      else { honey.x = 240; honey.y = CORRIDOR_Y; }
      return;
    }

    honey.path = buildPath(roomIdx);
    if (roomIdx < 0) honey.path.push({ x: clamp(240 + (Math.random() * 80 - 40), 40, 440), y: CORRIDOR_Y });
    honey.arrive = () => { if (announce) say(pick(MODES[state.mode].lines)); nextAuto = performance.now() + 12000 + Math.random() * 10000; };
    if (!honey.path.length) honey.arrive();
  }

  function visitRoom(roomIdx, { returnAfter = 0 } = {}) {
    honey.path = buildPath(roomIdx);
    honey.arrive = () => {
      say('잠깐 들러 볼게요.', 3000);
      if (returnAfter > 0) {
        const back = MODES[state.mode].room;
        if (back >= 0) pendingReturn = { room: back, at: performance.now() + returnAfter };
      }
    };
    if (!honey.path.length) honey.arrive();
  }

  function wanderCorridor(tx) {
    honey.path = buildPath(-1);
    honey.path.push({ x: clamp(tx, 40, 440), y: CORRIDOR_Y });
    honey.arrive = () => { if (Math.random() < 0.6) say(pick(MODES[state.mode].lines)); };
    if (!honey.path.length) honey.arrive();
  }

  /* ── 자율 이동 ────────────────────────────────── */
  let nextAuto = performance.now() + 9000;
  let pendingReturn = null;

  function tickAuto(now) {
    if (honey.path.length) return;

    if (pendingReturn && now >= pendingReturn.at) {
      const back = pendingReturn.room;
      pendingReturn = null;
      const path = buildPath(back);
      honey.path = path;
      honey.arrive = () => say(pick(MODES[state.mode].lines));
      return;
    }
    if (now < nextAuto) return;
    nextAuto = now + 11000 + Math.random() * 11000;

    const room = MODES[state.mode].room;

    if (room < 0) {
      // 대기: 복도 산책, 가끔 방 구경
      if (Math.random() < 0.28) {
        const target = (Math.random() * 3) | 0;
        visitRoom(target, { returnAfter: 6000 });
      } else {
        wanderCorridor(60 + Math.random() * 360);
      }
    } else if (Math.random() < 0.45) {
      // 집중/회의/휴식 중 잠깐 스트레칭
      wanderCorridor(60 + Math.random() * 360);
      honey.arrive = () => {
        say('잠깐 스트레칭하고 올게요.', 3200);
        pendingReturn = { room, at: performance.now() + 5500 };
      };
    } else {
      say(pick(MODES[state.mode].lines), 3400);
    }
  }

  /* ── 이동 업데이트 ────────────────────────────── */
  const SPEED = 52; // px/sec

  function updateHoney(dt) {
    honey.t += dt;
    if (!honey.path.length) return;

    const target = honey.path[0];
    const dx = target.x - honey.x;
    const dy = target.y - honey.y;
    const dist = Math.hypot(dx, dy);
    const step = SPEED * dt;

    if (dist <= step || dist < 0.6) {
      honey.x = target.x;
      honey.y = target.y;
      honey.path.shift();
      if (!honey.path.length && honey.arrive) {
        const fn = honey.arrive;
        honey.arrive = null;
        fn();
      }
      return;
    }
    honey.x += (dx / dist) * step;
    honey.y += (dy / dist) * step;
  }

  /* ── 그리기: 배경 ──────────────────────────────── */
  const STARS = [];
  (function makeStars() {
    let seed = 7;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 34; i++) STARS.push([rnd() * W, rnd() * H, rnd() < 0.3 ? 2 : 1]);
  })();

  function drawBackdrop() {
    px(0, 0, W, H, '#2b2536');
    STARS.forEach(([x, y, s]) => px(x, y, s, s, s > 1 ? '#463c5e' : '#3a3252'));
  }

  function drawBuildingShell() {
    px(4, 4, 472, 294, '#b9909f');     // 바깥 테두리
    px(6, 6, 468, 290, '#cfa9b8');     // 벽 단면
    // 복도 바닥
    px(8, FLOOR_TOP, 464, WALL_BOTTOM - FLOOR_TOP, '#f6e7df');
    for (let x = 8; x < 472; x += 24) px(x, FLOOR_TOP, 1, WALL_BOTTOM - FLOOR_TOP, '#edd8cf');
    for (let y = FLOOR_TOP; y < WALL_BOTTOM; y += 24) px(8, y, 464, 1, '#edd8cf');
    // 아래 벽
    px(8, WALL_BOTTOM, 464, H - WALL_BOTTOM - 8, '#d8b5c3');
    px(8, WALL_BOTTOM, 464, 2, '#c9a4b3');
  }

  /* ── 그리기: 가구 ──────────────────────────────── */
  function drawWorkRoom(r) {
    const { x, y, w } = r;

    // 벽 상단 + 몰딩
    px(x, y, w, 18, '#f0d9e2');
    px(x, y + 18, w, 2, '#dcc0cb');

    // 벽시계
    px(x + 118, y + 22, 16, 16, '#fff');
    px(x + 118, y + 22, 16, 2, '#cfb3be');
    px(x + 125, y + 26, 2, 6, '#8a7480');
    px(x + 126, y + 31, 4, 2, '#8a7480');

    // 책장(왼쪽)
    px(x + 12, y + 24, 4, 30, '#b98a5d');
    px(x + 16, y + 24, 2, 30, '#c9a58b');
    ['#f2a8bd', '#9cc4de', '#cdb1e6', '#f5d6a0'].forEach((c, i) => px(x + 18, y + 26 + i * 7, 8, 6, c));

    // 러그
    px(x + 34, y + 88, 84, 44, '#fbe4ea');
    px(x + 34, y + 88, 84, 2, '#f6d3dd');
    px(x + 34, y + 130, 84, 2, '#f6d3dd');

    // 책상
    px(x + 24, y + 56, 108, 8, '#dcae7d');
    px(x + 24, y + 64, 108, 12, '#c1935f');
    px(x + 24, y + 56, 108, 2, '#eac49b');
    px(x + 30, y + 76, 5, 11, '#9c7148');
    px(x + 121, y + 76, 5, 11, '#9c7148');

    // 모니터
    px(x + 58, y + 22, 40, 32, '#4a4450');
    px(x + 61, y + 25, 34, 24, '#cdeeff');
    px(x + 65, y + 29, 18, 2, '#a6cfe4');
    px(x + 65, y + 34, 25, 2, '#a6cfe4');
    px(x + 65, y + 39, 13, 2, '#a6cfe4');
    px(x + 75, y + 54, 6, 3, '#33303a');
    px(x + 70, y + 52, 16, 2, '#4a4450');

    // 머그컵 + 서류
    px(x + 106, y + 48, 7, 8, '#ffffff');
    px(x + 113, y + 50, 2, 4, '#ffffff');
    px(x + 40, y + 50, 14, 6, '#fff6f1');
    px(x + 40, y + 50, 14, 1, '#e5cbb9');

    // 의자
    px(x + 66, y + 84, 24, 14, '#c6d3de');
    px(x + 66, y + 84, 24, 2, '#dbe5ec');
    px(x + 68, y + 98, 20, 6, '#a9bacb');
    px(x + 76, y + 104, 4, 6, '#8f9fae');

    // 화분
    px(x + 12, y + 138, 16, 14, '#d99a72');
    px(x + 12, y + 138, 16, 2, '#e8b391');
    px(x + 10, y + 118, 20, 20, '#7cba7c');
    px(x + 14, y + 112, 8, 10, '#8fca8f');
    px(x + 20, y + 120, 8, 8, '#5fa05f');
  }

  function drawMeetingRoom(r) {
    const { x, y, w } = r;

    px(x, y, w, 18, '#f0d9e2');
    px(x, y + 18, w, 2, '#dcc0cb');

    // 화이트보드
    px(x + 14, y + 22, 72, 38, '#bfaeb6');
    px(x + 16, y + 24, 68, 34, '#ffffff');
    px(x + 20, y + 29, 18, 2, '#f2a8bd');
    px(x + 20, y + 34, 26, 2, '#9cc4de');
    px(x + 20, y + 39, 12, 2, '#cdb1e6');
    px(x + 44, y + 28, 32, 22, '#e6dce2');
    px(x + 48, y + 33, 22, 2, '#b7a4ae');
    px(x + 48, y + 38, 16, 2, '#b7a4ae');
    px(x + 48, y + 43, 20, 2, '#b7a4ae');

    // 회의 테이블
    px(x + 20, y + 74, 104, 8, '#dcb98d');
    px(x + 20, y + 74, 104, 2, '#eacaa2');
    px(x + 20, y + 82, 104, 14, '#c39d6d');
    px(x + 26, y + 96, 6, 10, '#a07f55');
    px(x + 112, y + 96, 6, 10, '#a07f55');

    // 노트북 + 컵
    px(x + 62, y + 68, 16, 5, '#c6d3de');
    px(x + 66, y + 66, 8, 3, '#a9bacb');
    px(x + 96, y + 68, 5, 6, '#ffffff');

    // 의자
    [x + 30, x + 92].forEach((cx) => {
      px(cx, y + 60, 18, 8, '#c6d3de');
      px(cx, y + 100, 18, 8, '#c6d3de');
      px(cx + 4, y + 108, 4, 5, '#8f9fae');
    });

    // 화분 (오른쪽)
    px(x + 126, y + 128, 12, 12, '#d99a72');
    px(x + 124, y + 110, 16, 18, '#7cba7c');
    px(x + 128, y + 104, 8, 10, '#8fca8f');
    px(x + 130, y + 118, 8, 8, '#5fa05f');
  }

  function drawLoungeRoom(r) {
    const { x, y, w } = r;

    px(x, y, w, 18, '#f0d9e2');
    px(x, y + 18, w, 2, '#dcc0cb');

    // 벽 액자
    px(x + 116, y + 22, 22, 16, '#fff');
    px(x + 118, y + 24, 18, 12, '#ffd9e3');
    px(x + 124, y + 26, 6, 8, '#f2a8bd');

    // 러그
    px(x + 8, y + 96, 132, 50, '#fbe4ea');
    px(x + 8, y + 96, 132, 2, '#f6d3dd');
    px(x + 8, y + 144, 132, 2, '#f6d3dd');

    // 소파
    px(x + 8, y + 64, 10, 32, '#e08fa6');
    px(x + 106, y + 64, 10, 32, '#e08fa6');
    px(x + 14, y + 56, 96, 16, '#e08fa6');
    px(x + 14, y + 70, 96, 26, '#f2a8bd');
    px(x + 20, y + 74, 40, 16, '#ffc9d8');
    px(x + 64, y + 74, 40, 16, '#ffc9d8');
    px(x + 14, y + 94, 96, 3, '#d9829c');

    // 탁자
    px(x + 34, y + 106, 52, 8, '#dcb98d');
    px(x + 34, y + 106, 52, 2, '#eacaa2');
    px(x + 34, y + 114, 52, 4, '#c39d6d');
    px(x + 40, y + 118, 4, 8, '#a07f55');
    px(x + 76, y + 118, 4, 8, '#a07f55');

    // 커피머신
    px(x + 122, y + 26, 26, 38, '#d3d7de');
    px(x + 122, y + 26, 26, 3, '#e4e7ec');
    px(x + 126, y + 32, 18, 10, '#b3b8c3');
    px(x + 130, y + 34, 6, 6, '#8a909c');
    px(x + 136, y + 34, 4, 4, '#8a909c');
    px(x + 128, y + 46, 8, 7, '#ffffff');
    px(x + 122, y + 58, 26, 4, '#b3b8c3');

    // 화분
    px(x + 120, y + 128, 14, 14, '#d99a72');
    px(x + 118, y + 110, 18, 18, '#7cba7c');
    px(x + 122, y + 104, 8, 10, '#8fca8f');
    px(x + 126, y + 118, 8, 8, '#5fa05f');
  }

  /* ── 그리기: 방 하나 ──────────────────────────── */
  function drawRoom(r, index) {
    const { x, y, w, h } = r;

    // 바닥
    px(x, y, w, h, '#fff7f2');
    for (let gx = x; gx < x + w; gx += 20) px(gx, y + 20, 1, h - 20, '#f8ece6');
    for (let gy = y + 20; gy < y + h; gy += 20) px(x, gy, w, 1, '#f8ece6');

    // 방 테두리
    px(x, y, 2, h, '#cfa9b8');
    px(x + w - 2, y, 2, h, '#cfa9b8');
    px(x, y, w, 2, '#cfa9b8');

    // 아래 벽 + 출입문 구멍
    const doorL = r.doorX - 10, doorR = r.doorX + 10;
    px(x, y + h - 2, doorL - x, 2, '#cfa9b8');
    px(doorR, y + h - 2, x + w - doorR, 2, '#cfa9b8');
    // 문턱
    px(doorL, y + h - 2, 20, 2, '#e2c0cd');

    if (index === 0) drawWorkRoom(r);
    else if (index === 1) drawMeetingRoom(r);
    else drawLoungeRoom(r);

    // 방 이름
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 9px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    ctx.fillStyle = '#6b5560';
    ctx.fillText(r.title, x + 6, y + 13);
    const titleW = ctx.measureText(r.title).width;
    ctx.font = '6px "Courier New", monospace';
    ctx.fillStyle = '#b08d9c';
    ctx.fillText(r.en, x + 10 + titleW, y + 13);
  }

  /* ── 그리기: 복도 소품 ────────────────────────── */
  function drawCorridorProps() {
    // 화분 두 개
    [[24, 262], [444, 262]].forEach(([bx, by]) => {
      px(bx, by, 14, 12, '#d99a72');
      px(bx - 2, by - 16, 18, 16, '#7cba7c');
      px(bx + 2, by - 22, 8, 10, '#8fca8f');
      px(bx + 6, by - 12, 8, 8, '#5fa05f');
    });
    // 안내 표지
    px(220, 260, 40, 14, '#fff6f1');
    px(220, 260, 40, 1, '#e5cbb9');
    ctx.font = 'bold 7px "Malgun Gothic", sans-serif';
    ctx.fillStyle = '#b08d9c';
    ctx.textAlign = 'center';
    ctx.fillText('PICKLE', 240, 270);
    ctx.textAlign = 'left';
  }

  /* ── 그리기: 꿀뚱이 ───────────────────────────── */
  function drawHoney() {
    const walking = honey.path.length > 0;
    const cx = pad(honey.x);
    const phase = honey.t * (walking ? 8.5 : 2.0);
    const bob = walking ? Math.round(Math.sin(phase * 2)) : Math.round(Math.sin(phase));
    const feetY = pad(honey.y) + bob;

    const pink = '#FFB6C1';
    const pinkDark = '#E58BA0';
    const pinkLight = '#FFD8E0';
    const ink = '#3f2b35';

    // 그림자
    ctx.fillStyle = 'rgba(120,80,95,.14)';
    ctx.beginPath();
    ctx.ellipse(pad(honey.x), pad(honey.y) + 1, 11, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // 다리 (ㅊ의 두 획)
    const sway = walking ? Math.round(Math.sin(phase) * 3) : 0;
    pixelLine(cx - 5, feetY - 13, cx - 9 - sway, feetY - 1, 3, pinkDark);
    pixelLine(cx + 5, feetY - 13, cx + 9 + sway, feetY - 1, 3, pinkDark);

    // ㅊ 위쪽 짧은 획
    px(cx - 1, feetY - 31, 3, 5, pinkDark);
    px(cx - 1, feetY - 31, 3, 2, pink);

    // ㅊ 가로획 = 몸통
    roundRectPath(cx - 11, feetY - 26, 22, 11, 4);
    ctx.fillStyle = pink;
    ctx.fill();
    ctx.strokeStyle = pinkDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 하이라이트
    px(cx - 8, feetY - 25, 7, 2, pinkLight);

    // 팔
    const armY = feetY - 23 + (state.mode === 'focus' ? Math.round(Math.sin(honey.t * 7)) : 0);
    px(cx - 14, armY, 3, 6, pink);
    px(cx + 11, armY, 3, 6, pink);

    // 눈 (깜빡임)
    const blink = (honey.t % 3.8) < 0.12;
    if (blink) {
      px(cx - 5, feetY - 21, 3, 1, ink);
      px(cx + 3, feetY - 21, 3, 1, ink);
    } else {
      px(cx - 5, feetY - 22, 2, 3, ink);
      px(cx + 3, feetY - 22, 2, 3, ink);
    }

    // 볼터치
    px(cx - 9, feetY - 19, 3, 2, '#FF9EB5');
    px(cx + 6, feetY - 19, 3, 2, '#FF9EB5');

    // 입
    px(cx - 1, feetY - 18, 2, 1, '#8a5a68');
  }

  /* ── 그리기: 말풍선 ───────────────────────────── */
  function wrapText(text, maxW) {
    const lines = [];
    let line = '';
    for (const ch of text) {
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = ch; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }

  function drawBubble() {
    const now = performance.now();
    if (!bubble.text || now > bubble.until) return;

    ctx.font = '9px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const lines = wrapText(bubble.text, 108);
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bw = Math.min(148, Math.round(textW) + 16);
    const bh = lines.length * 11 + 10;
    const headTop = pad(honey.y) - 36;
    const cx = pad(honey.x);

    let bx = Math.round(clamp(cx - bw / 2, 6, W - bw - 6));
    let by = Math.round(headTop - bh - 6);
    let below = false;
    if (by < 6) { by = Math.round(pad(honey.y) + 6); below = true; }

    // 그림자
    roundRectPath(bx + 1, by + 2, bw, bh, 5);
    ctx.fillStyle = 'rgba(60,40,50,.14)';
    ctx.fill();

    // 본체 + 꼬리 한 경로로
    const tailX = clamp(cx, bx + 8, bx + bw - 8);
    ctx.beginPath();
    const rr = 5;
    ctx.moveTo(bx + rr, by);
    ctx.lineTo(bx + bw - rr, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rr);
    ctx.lineTo(bx + bw, by + bh - rr);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - rr, by + bh);
    if (!below) {
      ctx.lineTo(tailX + 4, by + bh);
      ctx.lineTo(tailX, by + bh + 5);
      ctx.lineTo(tailX - 4, by + bh);
    }
    ctx.lineTo(bx + rr, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - rr);
    ctx.lineTo(bx, by + rr);
    ctx.quadraticCurveTo(bx, by, bx + rr, by);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#4a3a41';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 글자
    ctx.fillStyle = '#4a3a41';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((line, i) => {
      ctx.fillText(line, bx + bw / 2, by + 12 + i * 11);
    });
    ctx.textAlign = 'left';
  }

  /* ── 그리기: 호버 강조 ────────────────────────── */
  function drawHover() {
    if (state.hoverRoom < 0) return;
    const r = ROOMS[state.hoverRoom];
    ctx.fillStyle = 'rgba(255,158,181,.16)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,158,181,.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  }

  /* ── 프레임 ───────────────────────────────────── */
  function draw() {
    drawBackdrop();
    drawBuildingShell();
    ROOMS.forEach((r, i) => drawRoom(r, i));
    drawCorridorProps();
    drawHover();
    drawHoney();
    drawBubble();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateHoney(dt);
    tickAuto(now);
    draw();
    requestAnimationFrame(loop);
  }

  /* ── 입력: 맵 클릭 ────────────────────────────── */
  function canvasPoint(evt) {
    const rect = canvas.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) / rect.width) * W;
    const y = ((evt.clientY - rect.top) / rect.height) * H;
    return { x: clamp(x, 0, W), y: clamp(y, 0, H) };
  }

  canvas.addEventListener('click', (evt) => {
    const p = canvasPoint(evt);
    const room = roomAt(p.x, p.y);
    pendingReturn = null;

    if (room >= 0) {
      setMode(ROOMS[room].mode);
      say(ROOMS[room].title + '으로 이동할게요!', 2600);
      return;
    }

    if (p.y > FLOOR_TOP - 4) {
      setMode('idle');
      const lastPt = honey.path[honey.path.length - 1];
      if (lastPt && Math.abs(lastPt.y - CORRIDOR_Y) < 1) lastPt.x = clamp(p.x, 40, 440);
    }
  });

  function hoverFromEvent(evt) {
    if (evt.pointerType === 'touch') return;
    const p = canvasPoint(evt);
    state.hoverRoom = roomAt(p.x, p.y);
    canvas.style.cursor = state.hoverRoom >= 0 ? 'pointer' : 'default';
  }
  canvas.addEventListener('pointermove', hoverFromEvent);
  canvas.addEventListener('pointerleave', () => { state.hoverRoom = -1; });

  /* ── 모드 버튼 ────────────────────────────────── */
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingReturn = null;
      setMode(btn.dataset.mode);
    });
  });

  /* ── 할 일 보드 ───────────────────────────────── */
  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  const DEFAULT_TODOS = [
    { id: 'demo1', text: '@꿀뚱이 오늘 온 메일 중 중요한 것만 골라서 알려줘', done: false },
    { id: 'demo2', text: '@꿀뚱이 이번 주 일정 한눈에 정리해줘', done: false },
    { id: 'demo3', text: '@꿀뚱이 장보기 목록 메모 (우유, 계란)', done: true },
  ];

  function loadTodos() {
    const saved = loadJSON(TODO_KEY, null);
    state.todos = Array.isArray(saved) ? saved.filter((t) => t && typeof t.text === 'string') : DEFAULT_TODOS.slice();
  }

  function renderTodos() {
    todoList.textContent = '';
    state.todos.forEach((t) => {
      const li = document.createElement('li');
      li.className = 'todo-item' + (t.done ? ' done' : '');

      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'todo-check';
      check.setAttribute('aria-label', t.done ? '완료 취소' : '완료 표시');
      check.setAttribute('aria-pressed', t.done ? 'true' : 'false');
      check.textContent = '✓';
      check.addEventListener('click', () => {
        t.done = !t.done;
        saveJSON(TODO_KEY, state.todos);
        renderTodos();
        if (t.done) say('하나 끝! 잘했어요.', 2400);
      });

      const text = document.createElement('span');
      text.className = 'todo-text';
      t.text.split(/(@꿀뚱이)/g).forEach((part) => {
        if (part === '@꿀뚱이') {
          const tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = part;
          text.appendChild(tag);
        } else if (part) {
          text.appendChild(document.createTextNode(part));
        }
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'todo-del';
      del.setAttribute('aria-label', '삭제');
      del.textContent = '✕';
      del.addEventListener('click', () => {
        state.todos = state.todos.filter((x) => x.id !== t.id);
        saveJSON(TODO_KEY, state.todos);
        renderTodos();
      });

      li.append(check, text, del);
      todoList.appendChild(li);
    });

    const done = state.todos.filter((t) => t.done).length;
    todoCount.textContent = `${done} / ${state.todos.length}`;
    todoEmpty.hidden = state.todos.length > 0;
  }

  todoForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const text = todoInput.value.trim();
    if (!text) return;
    state.todos.unshift({ id: uid(), text, done: false });
    saveJSON(TODO_KEY, state.todos);
    todoInput.value = '';
    renderTodos();
    todoList.scrollTop = 0;
    say('적어 뒀어요. 순서대로 처리할게요!', 3200);
  });

  /* ── 모달 ─────────────────────────────────────── */
  function openModal() {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
  document.getElementById('settingsBtn').addEventListener('click', openModal);
  document.getElementById('settingsBtn2').addEventListener('click', openModal);
  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape' && !modal.hidden) closeModal();
  });

  const resetBtn = document.getElementById('resetBtn');
  resetBtn.addEventListener('click', () => {
    try { localStorage.removeItem(TODO_KEY); localStorage.removeItem(MODE_KEY); } catch (_) {}
    state.todos = DEFAULT_TODOS.slice();
    renderTodos();
    setMode('idle', { walk: false });
    say('데이터를 초기화했어요.', 2600);
    closeModal();
  });

  /* ── 탭 (모바일) ──────────────────────────────── */
  const tabs = [...document.querySelectorAll('.tab')];
  const panes = {
    board: document.getElementById('tab-board'),
    team: document.getElementById('tab-team'),
  };
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle('is-on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      Object.entries(panes).forEach(([key, pane]) => {
        const on = key === tab.dataset.tab;
        pane.classList.toggle('is-on', on);
        pane.hidden = !on;
      });
    });
  });

  // 데스크톱에서는 두 패널 모두 보이게
  const mq = window.matchMedia('(min-width: 900px)');
  function applyPaneVisibility() {
    Object.values(panes).forEach((pane) => { pane.hidden = false; });
  }
  if (mq.matches) applyPaneVisibility();
  mq.addEventListener('change', (e) => {
    if (e.matches) applyPaneVisibility();
    else {
      const activeTab = document.querySelector('.tab.is-on');
      const active = (activeTab && activeTab.dataset.tab) || 'board';
      Object.entries(panes).forEach(([key, pane]) => { pane.hidden = key !== active; });
    }
  });

  // 빈 멤버 슬롯 → 확장 안내
  document.querySelectorAll('.member.is-empty').forEach((el) => el.addEventListener('click', openModal));

  /* ── 시작 ─────────────────────────────────────── */
  function init() {
    loadTodos();
    renderTodos();

    const savedMode = loadJSON(MODE_KEY, 'idle');
    state.mode = MODES[savedMode] ? savedMode : 'idle';
    syncModeUI();

    const roomIdx = MODES[state.mode].room;
    if (roomIdx >= 0) {
      honey.x = ROOMS[roomIdx].seat.x;
      honey.y = ROOMS[roomIdx].seat.y;
      honey.path = [];
    } else {
      honey.x = 240;
      honey.y = CORRIDOR_Y;
      honey.path = [];
    }

    const greeting = {
      idle: '안녕하세요! 오늘도 옆에서 도울게요.',
      focus: '집중 업무 중이에요. 필요하면 불러 주세요!',
      meeting: '회의 중이에요. 끝나면 바로 볼게요.',
      rest: '잠깐 쉬는 중이에요. 금방 돌아올게요!',
    };
    say(greeting[state.mode], 5200);

    requestAnimationFrame((t) => { last = t; loop(t); });
  }

  init();
})();
