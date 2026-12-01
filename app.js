/* ────────────────────────────────────────────────
   피클 합동 비서실 · 꿀뚱이 & 꿀대지의 픽셀 오피스
   Canvas 픽셀 맵 + Firebase Realtime Database REST 동기화
   (의존성 없음 · 개인정보 없음)
   ──────────────────────────────────────────────── */
(() => {
  'use strict';

  /* ── 상수 ─────────────────────────────────────── */
  const W = 480, H = 300;
  const FLOOR_TOP = 170;     // 방 바닥이 끝나는 y (복도 시작)
  const CORRIDOR_Y = 232;    // 복도 이동 라인
  const WALL_BOTTOM = 288;

  const DB_URL = 'https://jiyun07199-default-rtdb.firebaseio.com';
  const CACHE_KEY = 'pickle-office-cache-v3';
  const QUEUE_KEY = 'pickle-office-queue-v3';
  const ACT_KEY = 'pickle-office-acting-v2';
  const POLL_MS = 4000;
  const SHOP_SEED_FLAG = 'pickle-office-shop-seeded-v1';
  const QUICK_SHOPS = ['생수', '두루마리 휴지', '세제', '하늘보리', '우유', '계란'];
  const MENU_SEED_FLAG = 'pickle-office-menu-seeded-v1';
  const DEFAULT_MENUS = ['치킨', '떡볶이', '피자', '제육볶음', '김치찜', '삼겹살', '짜장면', '국밥'];
  // 갑각류(알레르기) · 회 · 샐러드는 목록에 넣지 않아요.
  const MENU_BLOCK_CRUSTACEAN = ['새우', '대하', '꽃게', '게살', '게장', '킹크랩', '랍스터', '크랩', '가재', '크롤피시', '홍합', '전복'];
  const MENU_BLOCK_RAWFISH = ['물회', '회덮밥', '사시미', '초밥', '스시', '생선회', '참치회', '연어회', '광어회', '육회덮밥'];
  const MENU_BLOCK_SALAD = ['샐러드', '샐러트'];
  const MENU_EMOJI = {
    치킨: '🍗', 떡볶이: '🌶️', 피자: '🍕', 제육볶음: '🥘', 김치찜: '🍲',
    삼겹살: '🥓', 짜장면: '🍜', 국밥: '🍚', 돈까스: '🍱', 라면: '🍜',
  };

  /* ── 확장 2 상수 ──────────────────────────────── */
  const NIGHT_KEY = 'pickle-office-night-v1';
  const PEOPLE = ['지윤', '경현'];
  const PET_LEVELS = [
    { min: 0,  name: '낯가림' },
    { min: 10, name: '친구' },
    { min: 25, name: '단짝' },
    { min: 45, name: '가족' },
    { min: 70, name: '찰떡' },
  ];
  const PET_ACTIONS = {
    feed: { gain: 3, key: 'feed', lines: ['냥~ 맛있다!', '밥 최고야 🐟', '한 입만 더…', '츄르 냄새 나!'] },
    pet:  { gain: 2, key: 'pet',  lines: ['그르렁~', '손이 참 좋아…', '한 번 더 해 줘', '냥… (눈 감음)'] },
    play: { gain: 4, key: 'play', lines: ['냥냥! 신난다!', '공 쫓아갈래!', '같이 놀자!', '꼬리 잡아 봐!'] },
  };
  const VERDICTS = {
    jiyun:      { label: '지윤 승',        cls: 'is-win-a' },
    gyeonghyeon:{ label: '경현 승',        cls: 'is-win-b' },
    both:       { label: '쌍방 과실·화해', cls: '' },
  };
  const APPR_STATUS = {
    pending:     { label: '대기',       cls: 'is-pending',   stamp: '' },
    approved:    { label: '승인',       cls: 'is-approved',  stamp: '승인' },
    rejected:    { label: '반려',       cls: 'is-rejected',  stamp: '반려' },
    conditional: { label: '조건부 승인', cls: 'is-conditional', stamp: '조건부 승인' },
  };

  const ROOMS = [
    { key: 'work',    title: '작업실', en: 'WORK DESK',    x: 8,   w: 152, doorX: 84,  seat: { x: 94,  y: 126 }, mode: 'focus'   },
    { key: 'meeting', title: '회의실', en: 'MEETING ROOM', x: 168, w: 144, doorX: 240, seat: { x: 240, y: 132 }, mode: 'meeting' },
    { key: 'lounge',  title: '휴게실', en: 'LOUNGE',       x: 320, w: 152, doorX: 396, seat: { x: 384, y: 146 }, mode: 'rest'    },
  ].map((r) => ({ ...r, y: 8, h: FLOOR_TOP - 8 }));

  const MODES = {
    idle:    { label: '대기',      room: -1, color: '#9ec9a6', role: '지시를 기다리는 중' },
    focus:   { label: '집중 업무', room: 0,  color: '#7fb2e6', role: '데스크에서 집중 업무' },
    meeting: { label: '회의',      room: 1,  color: '#b79ce0', role: '회의실에서 회의 중' },
    rest:    { label: '휴식',      room: 2,  color: '#ff9eb5', role: '휴게실에서 휴식' },
  };

  const CHAR_META = {
    honey: {
      name: '꿀뚱이', glyph: 'ㅊ', badge: '메인 비서', tone: 'pink', seatDx: -14,
      lines: {
        idle:    ['대기 중이에요. 뭐 도와드릴까요?', '지시 기다리는 중이에요!', '할 일 있으면 보드에 적어 주세요.', '오늘은 뭐부터 할까요?'],
        focus:   ['집중 업무 중이에요.', '메일 정리하는 중…', '자료 조사 중이에요.', '조용히 집중할게요.'],
        meeting: ['회의 중이에요.', '브리핑 준비 중…', '일정 조율하고 있어요.', '회의록 정리 중!'],
        rest:    ['잠깐 쉬는 중이에요.', '커피 한 잔 하고 올게요.', '충전 중… 곧 다시 일할게요!', '소파가 최고예요.'],
      },
    },
    kkuldaeji: {
      name: '꿀대지', glyph: 'ㄱ', badge: '파트너 비서', tone: 'red', seatDx: 14,
      lines: {
        idle:    ['대기 중이에요. ㄱ 모양답게 각 잡고 있을게요.', '부르면 바로 갈게요!', '꿀뚱이랑 같이 기다리는 중이에요.', '오늘은 뭐 할까요?'],
        focus:   ['집중 업무 중! 각 잡고 처리할게요.', 'ㄱ자로 깔끔하게 정리 중이에요.', '자료 정리하는 중…', '조용히 집중할게요.'],
        meeting: ['회의 중이에요.', '브리핑 준비 중…', '일정 맞춰 볼게요.', '회의록 정리 중!'],
        rest:    ['잠깐 쉬는 중이에요.', '커피 한 잔 하고 올게요.', '충전 중… 곧 복귀할게요!', '소파가 최고예요.'],
      },
    },
  };
  const ORDER = ['honey', 'kkuldaeji'];

  /* ── DOM ──────────────────────────────────────── */
  const $ = (id) => document.getElementById(id);
  const canvas = $('office');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const speechWho = $('speechWho');
  const speechText = $('speechText');
  const modeBtns = [...document.querySelectorAll('.mode-btn')];
  const modal = $('modal');
  const todoForm = $('todoForm');
  const todoInput = $('todoInput');
  const todoList = $('todoList');
  const todoEmpty = $('todoEmpty');
  const todoCount = $('todoCount');
  const chatList = $('chatList');
  const chatEmpty = $('chatEmpty');
  const chatInput = $('chatInput');
  const chatForm = $('chatForm');
  const chatCount = $('chatCount');
  const chatTabCount = $('chatTabCount');
  const shopForm = $('shopForm');
  const shopName = $('shopName');
  const shopNote = $('shopNote');
  const shopList = $('shopList');
  const shopEmpty = $('shopEmpty');
  const shopCount = $('shopCount');
  const shopTabCount = $('shopTabCount');
  const shopChips = $('shopChips');
  const ddayBar = $('ddayBar');
  const ddayBtn = $('ddayBtn');
  const ddayEmoji = $('ddayEmoji');
  const ddayTitle = $('ddayTitle');
  const ddayBadge = $('ddayBadge');
  const ddayDate = $('ddayDate');
  const ddayForm = $('ddayForm');
  const ddayTitleInput = $('ddayTitleInput');
  const ddayDateInput = $('ddayDateInput');
  const ddayCancel = $('ddayCancel');
  const ddayClear = $('ddayClear');
  const menuCount = $('menuCount');
  const slot = $('slot');
  const slotEmoji = $('slotEmoji');
  const slotName = $('slotName');
  const spinBtn = $('spinBtn');
  const menuShare = $('menuShare');
  const menuLast = $('menuLast');
  const menuChips = $('menuChips');
  const menuForm = $('menuForm');
  const menuInput = $('menuInput');
  const menuEdit = $('menuEdit');
  const nightBtn = $('nightBtn');
  const nightAuto = $('nightAuto');
  const petLevel = $('petLevel');
  const petStage = $('petStage');
  const petGauge = $('petGauge');
  const petGaugeWrap = $('petGaugeWrap');
  const petPoints = $('petPoints');
  const courtForm = $('courtForm');
  const courtTitle = $('courtTitle');
  const courtBy = $('courtBy');
  const courtMemoA = $('courtMemoA');
  const courtMemoB = $('courtMemoB');
  const courtList = $('courtList');
  const courtEmpty = $('courtEmpty');
  const courtMeta = $('courtMeta');
  const courtTabCount = $('courtTabCount');
  const apprForm = $('apprForm');
  const apprItem = $('apprItem');
  const apprReason = $('apprReason');
  const apprBy = $('apprBy');
  const apprAmount = $('apprAmount');
  const apprNote = $('apprNote');
  const apprList = $('apprList');
  const apprEmpty = $('apprEmpty');
  const apprMeta = $('apprMeta');
  const apprTabCount = $('apprTabCount');
  const lawForm = $('lawForm');
  const lawText = $('lawText');
  const lawList = $('lawList');
  const lawEmpty = $('lawEmpty');
  const lawMeta = $('lawMeta');
  const lawTabCount = $('lawTabCount');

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

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* 저장 불가 시 무시 */ }
  }
  function hexA(hex, a) {
    const h = String(hex).replace('#', '');
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  }
  function relTime(at) {
    if (!at) return '기록 없음';
    const diff = Math.max(0, Date.now() - at);
    if (diff < 60000) return '방금 전';
    const m = Math.floor(diff / 60000);
    if (m < 60) return m + '분 전';
    const h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  const clockOf = (at) => new Date(at || Date.now()).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function shortText(text, n = 26) {
    const s = String(text).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  /* ── 멤버(캐릭터) ──────────────────────────────── */
  function makeChar(id, startX) {
    return {
      id, x: startX, y: CORRIDOR_Y, path: [], t: 0, arrive: null,
      mode: 'idle', updatedAt: 0,
      nextAuto: performance.now() + 9000 + Math.random() * 6000,
      pendingReturn: null,
      bubble: { text: '', until: 0 },
    };
  }
  const chars = {
    honey: makeChar('honey', 206),
    kkuldaeji: makeChar('kkuldaeji', 274),
  };

  const state = {
    acting: 'honey',
    hoverRoom: -1,
    todos: {},
    chat: {},
    shopping: {},
    menu: { list: {}, last: null },
    dday: null,
    pet: { intimacy: 0, feed: 0, pet: 0, play: 0, updatedAt: 0, by: '' },
    court: {},
    approvals: {},
    law: {},
  };
  const linesOf = (ch) => (CHAR_META[ch.id].lines[ch.mode] || CHAR_META[ch.id].lines.idle);

  /* ── 말풍선 / 말하기 ──────────────────────────── */
  let lastSpeaker = 'honey';
  function say(ch, text, dur = 4200) {
    ch.bubble.text = text;
    ch.bubble.until = performance.now() + dur;
    lastSpeaker = ch.id;
    if (speechWho) {
      speechWho.textContent = CHAR_META[ch.id].name;
      speechWho.classList.toggle('tone-red', ch.id === 'kkuldaeji');
    }
    if (speechText) speechText.textContent = text;
  }

  /* ── 방 / 경로 ────────────────────────────────── */
  function roomAt(x, y) {
    if (y >= FLOOR_TOP - 6) return -1;
    for (let i = 0; i < ROOMS.length; i++) {
      const r = ROOMS[i];
      if (x >= r.x && x <= r.x + r.w) return i;
    }
    return -1;
  }
  function seatFor(ch, roomIdx) {
    const r = ROOMS[roomIdx];
    return { x: r.seat.x + CHAR_META[ch.id].seatDx, y: r.seat.y };
  }
  function buildPath(ch, roomIdx) {
    const cur = roomAt(ch.x, ch.y);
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
      pts.push(seatFor(ch, roomIdx));
    }
    return pts;
  }
  function placeAt(ch, roomIdx) {
    ch.path = [];
    ch.arrive = null;
    if (roomIdx >= 0) {
      const s = seatFor(ch, roomIdx);
      ch.x = s.x; ch.y = s.y;
    } else {
      ch.y = CORRIDOR_Y;
    }
  }

  /* ── 상태 변경 ────────────────────────────────── */
  function setMode(ch, mode, { announce = true, walk = true, remote = false, silent = false } = {}) {
    if (!MODES[mode]) mode = 'idle';
    const meta = CHAR_META[ch.id];
    const changed = ch.mode !== mode;
    ch.mode = mode;
    if (!remote) {
      ch.updatedAt = Date.now();
      pushMember(ch);
    }
    if (ch.id === state.acting) syncModeUI();
    renderMemberRow(ch);

    const roomIdx = MODES[mode].room;
    if (!walk) {
      placeAt(ch, roomIdx);
      if (announce && changed) say(ch, pick(linesOf(ch)));
      if (!remote && changed) logEvent(`${meta.name} → ${MODES[mode].label}`, silent);
      return;
    }

    ch.pendingReturn = null;
    ch.path = buildPath(ch, roomIdx);
    if (roomIdx < 0) ch.path.push({ x: clamp(ch.x + (Math.random() * 80 - 40), 40, 440), y: CORRIDOR_Y });
    ch.arrive = () => {
      if (announce && changed) say(ch, pick(linesOf(ch)));
      ch.nextAuto = performance.now() + 13000 + Math.random() * 10000;
    };
    if (!ch.path.length) ch.arrive();
    if (!remote && changed) logEvent(`${meta.name} → ${MODES[mode].label}`, silent);
  }

  function visitRoom(ch, roomIdx, returnAfter = 0) {
    ch.path = buildPath(ch, roomIdx);
    ch.arrive = () => {
      say(ch, '잠깐 들러 볼게요.', 3000);
      if (returnAfter > 0) {
        const back = MODES[ch.mode].room;
        if (back >= 0) ch.pendingReturn = { room: back, at: performance.now() + returnAfter };
      }
    };
    if (!ch.path.length) ch.arrive();
  }

  function wander(ch, tx, after) {
    ch.path = buildPath(ch, -1);
    ch.path.push({ x: clamp(tx, 40, 440), y: CORRIDOR_Y });
    ch.arrive = after || (() => { if (Math.random() < 0.6) say(ch, pick(linesOf(ch))); });
    if (!ch.path.length) ch.arrive();
  }

  function tickAuto(ch, now) {
    if (ch.path.length) return;

    if (ch.pendingReturn && now >= ch.pendingReturn.at) {
      const back = ch.pendingReturn.room;
      ch.pendingReturn = null;
      ch.path = buildPath(ch, back);
      ch.arrive = () => say(ch, pick(linesOf(ch)), 3400);
      return;
    }
    if (now < ch.nextAuto) return;
    ch.arrive = null;
    ch.nextAuto = now + 13000 + Math.random() * 13000;

    const room = MODES[ch.mode].room;
    if (room < 0) {
      if (Math.random() < 0.25) visitRoom(ch, (Math.random() * ROOMS.length) | 0, 6000);
      else wander(ch, 60 + Math.random() * 360);
    } else if (Math.random() < 0.4) {
      wander(ch, 60 + Math.random() * 360, () => {
        say(ch, '잠깐 스트레칭하고 올게요.', 3200);
        ch.pendingReturn = { room, at: performance.now() + 5500 };
      });
    } else {
      say(ch, pick(linesOf(ch)), 3400);
    }
  }

  const SPEED = 52; // px/sec
  function updateChar(ch, dt) {
    ch.t += dt;
    if (!ch.path.length) return;
    const target = ch.path[0];
    const dx = target.x - ch.x;
    const dy = target.y - ch.y;
    const dist = Math.hypot(dx, dy);
    const step = SPEED * dt;
    if (dist <= step || dist < 0.6) {
      ch.x = target.x;
      ch.y = target.y;
      ch.path.shift();
      if (!ch.path.length && ch.arrive) {
        const fn = ch.arrive;
        ch.arrive = null;
        fn();
      }
      return;
    }
    ch.x += (dx / dist) * step;
    ch.y += (dy / dist) * step;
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
    px(4, 4, 472, 294, '#b9909f');
    px(6, 6, 468, 290, '#cfa9b8');
    px(8, FLOOR_TOP, 464, WALL_BOTTOM - FLOOR_TOP, '#f6e7df');
    for (let x = 8; x < 472; x += 24) px(x, FLOOR_TOP, 1, WALL_BOTTOM - FLOOR_TOP, '#edd8cf');
    for (let y = FLOOR_TOP; y < WALL_BOTTOM; y += 24) px(8, y, 464, 1, '#edd8cf');
    px(8, WALL_BOTTOM, 464, H - WALL_BOTTOM - 8, '#d8b5c3');
    px(8, WALL_BOTTOM, 464, 2, '#c9a4b3');
  }

  /* ── 그리기: 가구 ──────────────────────────────── */
  function drawWorkRoom(r) {
    const { x, y, w } = r;
    px(x, y, w, 18, '#f0d9e2');
    px(x, y + 18, w, 2, '#dcc0cb');

    px(x + 118, y + 22, 16, 16, '#fff');
    px(x + 118, y + 22, 16, 2, '#cfb3be');
    px(x + 125, y + 26, 2, 6, '#8a7480');
    px(x + 126, y + 31, 4, 2, '#8a7480');

    px(x + 12, y + 24, 4, 30, '#b98a5d');
    px(x + 16, y + 24, 2, 30, '#c9a58b');
    ['#f2a8bd', '#9cc4de', '#cdb1e6', '#f5d6a0'].forEach((c, i) => px(x + 18, y + 26 + i * 7, 8, 6, c));

    px(x + 34, y + 88, 84, 44, '#fbe4ea');
    px(x + 34, y + 88, 84, 2, '#f6d3dd');
    px(x + 34, y + 130, 84, 2, '#f6d3dd');

    px(x + 24, y + 56, 108, 8, '#dcae7d');
    px(x + 24, y + 64, 108, 12, '#c1935f');
    px(x + 24, y + 56, 108, 2, '#eac49b');
    px(x + 30, y + 76, 5, 11, '#9c7148');
    px(x + 121, y + 76, 5, 11, '#9c7148');

    px(x + 58, y + 22, 40, 32, '#4a4450');
    px(x + 61, y + 25, 34, 24, '#cdeeff');
    px(x + 65, y + 29, 18, 2, '#a6cfe4');
    px(x + 65, y + 34, 25, 2, '#a6cfe4');
    px(x + 65, y + 39, 13, 2, '#a6cfe4');
    px(x + 75, y + 54, 6, 3, '#33303a');
    px(x + 70, y + 52, 16, 2, '#4a4450');

    px(x + 106, y + 48, 7, 8, '#ffffff');
    px(x + 113, y + 50, 2, 4, '#ffffff');
    px(x + 40, y + 50, 14, 6, '#fff6f1');
    px(x + 40, y + 50, 14, 1, '#e5cbb9');

    px(x + 66, y + 84, 24, 14, '#c6d3de');
    px(x + 66, y + 84, 24, 2, '#dbe5ec');
    px(x + 68, y + 98, 20, 6, '#a9bacb');
    px(x + 76, y + 104, 4, 6, '#8f9fae');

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

    px(x + 14, y + 22, 72, 38, '#bfaeb6');
    px(x + 16, y + 24, 68, 34, '#ffffff');
    px(x + 20, y + 29, 18, 2, '#f2a8bd');
    px(x + 20, y + 34, 26, 2, '#9cc4de');
    px(x + 20, y + 39, 12, 2, '#cdb1e6');
    px(x + 44, y + 28, 32, 22, '#e6dce2');
    px(x + 48, y + 33, 22, 2, '#b7a4ae');
    px(x + 48, y + 38, 16, 2, '#b7a4ae');
    px(x + 48, y + 43, 20, 2, '#b7a4ae');

    px(x + 20, y + 74, 104, 8, '#dcb98d');
    px(x + 20, y + 74, 104, 2, '#eacaa2');
    px(x + 20, y + 82, 104, 14, '#c39d6d');
    px(x + 26, y + 96, 6, 10, '#a07f55');
    px(x + 112, y + 96, 6, 10, '#a07f55');

    px(x + 62, y + 68, 16, 5, '#c6d3de');
    px(x + 66, y + 66, 8, 3, '#a9bacb');
    px(x + 96, y + 68, 5, 6, '#ffffff');

    [x + 30, x + 92].forEach((cx) => {
      px(cx, y + 60, 18, 8, '#c6d3de');
      px(cx, y + 100, 18, 8, '#c6d3de');
      px(cx + 4, y + 108, 4, 5, '#8f9fae');
    });

    px(x + 126, y + 128, 12, 12, '#d99a72');
    px(x + 124, y + 110, 16, 18, '#7cba7c');
    px(x + 128, y + 104, 8, 10, '#8fca8f');
    px(x + 130, y + 118, 8, 8, '#5fa05f');
  }

  function drawLoungeRoom(r) {
    const { x, y, w } = r;
    px(x, y, w, 18, '#f0d9e2');
    px(x, y + 18, w, 2, '#dcc0cb');

    px(x + 116, y + 22, 22, 16, '#fff');
    px(x + 118, y + 24, 18, 12, '#ffd9e3');
    px(x + 124, y + 26, 6, 8, '#f2a8bd');

    px(x + 8, y + 96, 132, 50, '#fbe4ea');
    px(x + 8, y + 96, 132, 2, '#f6d3dd');
    px(x + 8, y + 144, 132, 2, '#f6d3dd');

    px(x + 8, y + 64, 10, 32, '#e08fa6');
    px(x + 106, y + 64, 10, 32, '#e08fa6');
    px(x + 14, y + 56, 96, 16, '#e08fa6');
    px(x + 14, y + 70, 96, 26, '#f2a8bd');
    px(x + 20, y + 74, 40, 16, '#ffc9d8');
    px(x + 64, y + 74, 40, 16, '#ffc9d8');
    px(x + 14, y + 94, 96, 3, '#d9829c');

    px(x + 34, y + 106, 52, 8, '#dcb98d');
    px(x + 34, y + 106, 52, 2, '#eacaa2');
    px(x + 34, y + 114, 52, 4, '#c39d6d');
    px(x + 40, y + 118, 4, 8, '#a07f55');
    px(x + 76, y + 118, 4, 8, '#a07f55');

    px(x + 122, y + 26, 26, 38, '#d3d7de');
    px(x + 122, y + 26, 26, 3, '#e4e7ec');
    px(x + 126, y + 32, 18, 10, '#b3b8c3');
    px(x + 130, y + 34, 6, 6, '#8a909c');
    px(x + 136, y + 34, 4, 4, '#8a909c');
    px(x + 128, y + 46, 8, 7, '#ffffff');
    px(x + 122, y + 58, 26, 4, '#b3b8c3');

    px(x + 120, y + 128, 14, 14, '#d99a72');
    px(x + 118, y + 110, 18, 18, '#7cba7c');
    px(x + 122, y + 104, 8, 10, '#8fca8f');
    px(x + 126, y + 118, 8, 8, '#5fa05f');
  }

  function drawRoom(r, index) {
    const { x, y, w, h } = r;
    px(x, y, w, h, '#fff7f2');
    for (let gx = x; gx < x + w; gx += 20) px(gx, y + 20, 1, h - 20, '#f8ece6');
    for (let gy = y + 20; gy < y + h; gy += 20) px(x, gy, w, 1, '#f8ece6');

    px(x, y, 2, h, '#cfa9b8');
    px(x + w - 2, y, 2, h, '#cfa9b8');
    px(x, y, w, 2, '#cfa9b8');

    const doorL = r.doorX - 10, doorR = r.doorX + 10;
    px(x, y + h - 2, doorL - x, 2, '#cfa9b8');
    px(doorR, y + h - 2, x + w - doorR, 2, '#cfa9b8');
    px(doorL, y + h - 2, 20, 2, '#e2c0cd');

    if (index === 0) drawWorkRoom(r);
    else if (index === 1) drawMeetingRoom(r);
    else drawLoungeRoom(r);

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

  function drawCorridorProps() {
    [[24, 262], [444, 262]].forEach(([bx, by]) => {
      px(bx, by, 14, 12, '#d99a72');
      px(bx - 2, by - 16, 18, 16, '#7cba7c');
      px(bx + 2, by - 22, 8, 10, '#8fca8f');
      px(bx + 6, by - 12, 8, 8, '#5fa05f');
    });
    px(220, 260, 40, 14, '#fff6f1');
    px(220, 260, 40, 1, '#e5cbb9');
    ctx.font = 'bold 7px "Malgun Gothic", sans-serif';
    ctx.fillStyle = '#b08d9c';
    ctx.textAlign = 'center';
    ctx.fillText('PICKLE', 240, 270);
    ctx.textAlign = 'left';
  }

  /* ── 그리기: 꿀뚱이 (연분홍 ㅊ) ────────────────── */
  function drawHoney(ch) {
    const walking = ch.path.length > 0;
    const cx = pad(ch.x);
    const phase = ch.t * (walking ? 8.5 : 2.0);
    const bob = walking ? Math.round(Math.sin(phase * 2)) : Math.round(Math.sin(phase));
    const feetY = pad(ch.y) + bob;

    const pink = '#FFB6C1';
    const pinkDark = '#E58BA0';
    const pinkLight = '#FFD8E0';
    const ink = '#3f2b35';

    ctx.fillStyle = 'rgba(120,80,95,.14)';
    ctx.beginPath();
    ctx.ellipse(pad(ch.x), pad(ch.y) + 1, 11, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const sway = walking ? Math.round(Math.sin(phase) * 3) : 0;
    pixelLine(cx - 5, feetY - 13, cx - 9 - sway, feetY - 1, 3, pinkDark);
    pixelLine(cx + 5, feetY - 13, cx + 9 + sway, feetY - 1, 3, pinkDark);

    px(cx - 1, feetY - 31, 3, 5, pinkDark);
    px(cx - 1, feetY - 31, 3, 2, pink);

    roundRectPath(cx - 11, feetY - 26, 22, 11, 4);
    ctx.fillStyle = pink;
    ctx.fill();
    ctx.strokeStyle = pinkDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    px(cx - 8, feetY - 25, 7, 2, pinkLight);

    const armY = feetY - 23 + (ch.mode === 'focus' ? Math.round(Math.sin(ch.t * 7)) : 0);
    px(cx - 14, armY, 3, 6, pink);
    px(cx + 11, armY, 3, 6, pink);

    const blink = (ch.t % 3.8) < 0.12;
    if (blink) {
      px(cx - 5, feetY - 21, 3, 1, ink);
      px(cx + 3, feetY - 21, 3, 1, ink);
    } else {
      px(cx - 5, feetY - 22, 2, 3, ink);
      px(cx + 3, feetY - 22, 2, 3, ink);
    }

    px(cx - 9, feetY - 19, 3, 2, '#FF9EB5');
    px(cx + 6, feetY - 19, 3, 2, '#FF9EB5');
    px(cx - 1, feetY - 18, 2, 1, '#8a5a68');
  }

  /* ── 그리기: 꿀대지 (빨간 ㄱ) ──────────────────── */
  function drawKkuldaeji(ch) {
    const walking = ch.path.length > 0;
    const cx = pad(ch.x);
    const phase = ch.t * (walking ? 8.5 : 2.0);
    const bob = walking ? Math.round(Math.sin(phase * 2)) : Math.round(Math.sin(phase));
    const feetY = pad(ch.y) + bob;

    const red = '#FF5A5F';
    const redDark = '#C62E3B';
    const redLight = '#FF9CA0';
    const ink = '#3b1f22';

    ctx.fillStyle = 'rgba(150,50,60,.14)';
    ctx.beginPath();
    ctx.ellipse(pad(ch.x), pad(ch.y) + 1, 12, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // 왼쪽 다리 (걷기 흔들림)
    const sway = walking ? Math.round(Math.sin(phase) * 3) : 0;
    pixelLine(cx + 2, feetY - 12, cx - 2 - sway, feetY - 1, 3, redDark);

    // ㄱ의 세로획 (몸통)
    roundRectPath(cx + 5, feetY - 24, 7, 23, 3);
    ctx.fillStyle = red;
    ctx.fill();
    ctx.strokeStyle = redDark;
    ctx.lineWidth = 1;
    ctx.stroke();

    // ㄱ의 가로획 (머리)
    roundRectPath(cx - 12, feetY - 32, 24, 11, 4);
    ctx.fillStyle = red;
    ctx.fill();
    ctx.strokeStyle = redDark;
    ctx.stroke();

    // 하이라이트
    px(cx - 8, feetY - 31, 9, 2, redLight);

    // 팔
    const armY = feetY - 24 + (ch.mode === 'focus' ? Math.round(Math.sin(ch.t * 7)) : 0);
    px(cx - 16, armY, 3, 6, red);
    px(cx + 13, armY, 3, 6, red);

    // 눈 (깜빡임)
    const blink = (ch.t % 3.4) < 0.12;
    if (blink) {
      px(cx - 7, feetY - 27, 3, 1, ink);
      px(cx + 1, feetY - 27, 3, 1, ink);
    } else {
      px(cx - 7, feetY - 28, 2, 3, ink);
      px(cx + 1, feetY - 28, 2, 3, ink);
    }

    // 볼터치
    px(cx - 11, feetY - 25, 3, 2, redLight);
    px(cx + 8, feetY - 25, 2, 2, redLight);

    // 입
    px(cx - 2, feetY - 25, 4, 1, '#8a222a');
  }

  function drawChar(ch) {
    if (ch.id === 'honey') drawHoney(ch);
    else drawKkuldaeji(ch);

    // 이름표
    ctx.font = '6px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    ctx.fillStyle = 'rgba(74,58,65,.55)';
    ctx.textAlign = 'center';
    ctx.fillText(CHAR_META[ch.id].name, pad(ch.x), pad(ch.y) + 10);
    ctx.textAlign = 'left';
  }

  /* ── 그리기: 말풍선 ───────────────────────────── */
  function wrapText(text, maxW) {
    const lines = [];
    let line = '';
    for (const c of text) {
      if (c === '\n') { lines.push(line); line = ''; continue; }
      const test = line + c;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = c; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }

  function drawBubble(ch) {
    const now = performance.now();
    if (!ch.bubble.text || now > ch.bubble.until) return;

    ctx.font = '9px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const lines = wrapText(ch.bubble.text, 104);
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bw = Math.min(148, Math.round(textW) + 16);
    const bh = lines.length * 11 + 10;
    const isRed = ch.id === 'kkuldaeji';
    const headTop = pad(ch.y) - (isRed ? 40 : 36);
    const cx = pad(ch.x);

    let bx = Math.round(clamp(cx - bw / 2, 6, W - bw - 6));
    let by = Math.round(headTop - bh - 6);
    let below = false;
    if (by < 6) { by = Math.round(pad(ch.y) + 12); below = true; }

    roundRectPath(bx + 1, by + 2, bw, bh, 5);
    ctx.fillStyle = 'rgba(60,40,50,.14)';
    ctx.fill();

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
    ctx.strokeStyle = isRed ? '#C62E3B' : '#4a3a41';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#4a3a41';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((line, i) => ctx.fillText(line, bx + bw / 2, by + 12 + i * 11));
    ctx.textAlign = 'left';
  }

  function drawHover() {
    if (state.hoverRoom < 0) return;
    const r = ROOMS[state.hoverRoom];
    ctx.fillStyle = 'rgba(255,158,181,.16)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(255,158,181,.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  }

  /* ── 🌙 야간 네온 모드 ────────────────────────── */
  let nightOverride = loadJSON(NIGHT_KEY, null);   // null = 자동 · 'on' · 'off'
  let nightT = 0;                                   // 0(낮) → 1(밤) 부드러운 전환
  function autoNightNow() {
    const h = new Date().getHours();
    return h >= 22 || h < 6;                        // 22:00 ~ 05:59
  }
  function isNight() {
    if (nightOverride === 'on') return true;
    if (nightOverride === 'off') return false;
    return autoNightNow();
  }

  function applyNightUI() {
    const on = isNight();
    document.body.classList.toggle('is-night', on);
    if (nightBtn) {
      nightBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const lbl = nightBtn.querySelector('.night-label');
      if (lbl) lbl.textContent = '야간모드';
      nightBtn.title = on
        ? '야간 네온 모드 켜짐 · 누르면 낮 모드로'
        : '야간 네온 모드 (자동 22:00~05:59) · 눌러서 미리보기';
    }
    if (nightAuto) nightAuto.hidden = nightOverride === null;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', on ? '#171334' : '#FFB6C1');
  }

  if (nightBtn) {
    nightBtn.addEventListener('click', () => {
      const wasNight = isNight();
      nightOverride = wasNight ? 'off' : 'on';
      saveJSON(NIGHT_KEY, nightOverride);
      applyNightUI();
      say(chars[state.acting], wasNight
        ? '네온 불 끄고 낮 모드로 볼게요.'
        : '야간 네온 모드 켰어요. 밤 오피스 어때요? 🌙', 3000);
    });
  }
  if (nightAuto) {
    nightAuto.addEventListener('click', () => {
      nightOverride = null;
      saveJSON(NIGHT_KEY, null);
      applyNightUI();
      say(chars[state.acting], '야간모드를 자동(22:00~05:59)으로 되돌렸어요.', 3000);
    });
  }

  function drawNightTint() {
    if (nightT <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(11,9,32,${0.48 * nightT})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawNightWindow(x, y, w, h) {
    ctx.save();
    ctx.globalAlpha = nightT;
    px(x, y, w, h, '#0b1330');
    [[0.14, 0.22], [0.34, 0.58], [0.56, 0.26], [0.72, 0.72], [0.86, 0.4], [0.44, 0.86]].forEach(([sx, sy]) => {
      px(x + sx * w, y + sy * h, 1, 1, '#dfe8ff');
    });
    const mx = x + w - 8, my = y + 4;
    ctx.shadowColor = 'rgba(255,244,200,.9)';
    ctx.shadowBlur = 9 * nightT;
    px(mx, my, 5, 5, '#fff6cf');
    px(mx + 1, my + 1, 3, 3, '#fffdf0');
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(150,200,255,.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.restore();
  }

  function drawNightAccents() {
    if (nightT <= 0.01) return;
    drawNightWindow(69, 33, 34, 24);    // 작업실 창밖 밤하늘
    drawNightWindow(438, 32, 18, 12);   // 휴게실 창밖

    ctx.save();
    ctx.globalAlpha = nightT;
    // 작업실 모니터 불빛
    ctx.shadowColor = '#8ff3ff';
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(160,242,255,.8)';
    ctx.fillRect(74, 92, 24, 14);
    // 회의실 스크린 불빛
    ctx.shadowColor = '#c9a6ff';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(200,170,255,.6)';
    ctx.fillRect(212, 36, 32, 22);

    // 복도 간판 네온
    ctx.font = 'bold 7px "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = '#ff7ad9';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffe1f7';
    ctx.fillText('PICKLE', 240, 270);

    // 방 이름 네온사인
    ctx.font = 'bold 9px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    ctx.textAlign = 'left';
    ROOMS.forEach((r) => {
      ctx.shadowColor = '#7ff0ff';
      ctx.shadowBlur = 9;
      ctx.fillStyle = '#d9fbff';
      ctx.fillText(r.title, r.x + 6, r.y + 13);
    });
    ctx.restore();
  }

  /* ── 🐾 오피스 고양이 ──────────────────────────── */
  const petState = {
    x: 238, y: 256, target: null, dir: 1, t: 0,
    nextMove: performance.now() + 2200,
    nextBlink: performance.now() + 2400, blinkUntil: 0,
    reactUntil: 0,
    bubble: { text: '', until: 0 },
    hearts: [],
  };
  let petLocalAt = 0;

  function petLevelOf(v) {
    let lv = 1;
    for (let i = 0; i < PET_LEVELS.length; i++) if (v >= PET_LEVELS[i].min) lv = i + 1;
    return lv;
  }
  function petStageOf(v) {
    const lv = petLevelOf(v);
    return PET_LEVELS[lv - 1].name;
  }

  function updatePet(dt, now) {
    petState.t += dt;
    if (!petState.target && now >= petState.nextMove && now >= petState.reactUntil) {
      petState.target = {
        x: 26 + Math.random() * 428,
        y: 244 + Math.random() * 30,
      };
      petState.nextMove = now + 5000 + Math.random() * 7000;
    }
    if (petState.target) {
      const dx = petState.target.x - petState.x;
      const dy = petState.target.y - petState.y;
      const dist = Math.hypot(dx, dy);
      const step = (now < petState.reactUntil ? 0 : 24) * dt;
      if (dist <= step || dist < 0.8) {
        petState.x = petState.target.x;
        petState.y = petState.target.y;
        petState.target = null;
        petState.nextMove = now + 3500 + Math.random() * 6000;
      } else if (step > 0) {
        petState.x += (dx / dist) * step;
        petState.y += (dy / dist) * step;
        petState.dir = dx < 0 ? -1 : 1;
      }
    }
    if (now > petState.nextBlink) {
      petState.blinkUntil = now + 130;
      petState.nextBlink = now + 2300 + Math.random() * 3200;
    }
    petState.hearts = petState.hearts.filter((h) => {
      h.life -= dt;
      h.y -= 15 * dt;
      h.x += h.vx * dt;
      return h.life > 0;
    });
  }

  function drawPet() {
    const st = petState;
    const now = performance.now();
    const walking = !!st.target;
    const cx = pad(st.x);
    const hop = now < st.reactUntil ? -Math.abs(Math.sin((st.reactUntil - now) / 150)) * 4 : 0;
    const bob = walking ? Math.round(Math.sin(st.t * 9)) : Math.round(Math.sin(st.t * 2.2));
    const feetY = pad(st.y) + bob + Math.round(hop);
    const d = st.dir >= 0 ? 1 : -1;

    const fur = '#f2b26b', furD = '#cf8a45', cream = '#ffe7c6', ink = '#4a2f22', pink = '#ff9fb0';

    ctx.fillStyle = 'rgba(90,60,35,.16)';
    ctx.beginPath();
    ctx.ellipse(cx, pad(st.y) + 1, 10, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();

    const sway = Math.round(Math.sin(st.t * (walking ? 8 : 3)) * 3);
    pixelLine(cx - d * 7, feetY - 9, cx - d * 13, feetY - 12 + sway, 3, furD);

    const swing = walking ? Math.round(Math.sin(st.t * 9) * 2) : 0;
    px(cx - 6 + swing, feetY - 4, 3, 4, furD);
    px(cx + 3 - swing, feetY - 4, 3, 4, furD);

    roundRectPath(cx - 8, feetY - 12, 16, 9, 3);
    ctx.fillStyle = fur;
    ctx.fill();
    ctx.strokeStyle = furD;
    ctx.lineWidth = 1;
    ctx.stroke();
    px(cx - 4, feetY - 10, 5, 2, cream);
    px(cx - d * 2 + 4, feetY - 12, 2, 2, furD);

    const hx = cx + d * 4;
    roundRectPath(hx - 6, feetY - 21, 13, 11, 4);
    ctx.fillStyle = fur;
    ctx.fill();
    ctx.strokeStyle = furD;
    ctx.stroke();
    px(hx - 6, feetY - 24, 4, 4, fur);
    px(hx + 3, feetY - 24, 4, 4, fur);
    px(hx - 5, feetY - 23, 2, 2, pink);
    px(hx + 4, feetY - 23, 2, 2, pink);
    px(hx - 2, feetY - 20, 4, 2, furD);

    const closed = now < st.blinkUntil;
    if (closed) {
      px(hx - 4, feetY - 17, 3, 1, ink);
      px(hx + 2, feetY - 17, 3, 1, ink);
    } else {
      px(hx - 4, feetY - 18, 2, 3, ink);
      px(hx + 2, feetY - 18, 2, 3, ink);
      px(hx - 4, feetY - 18, 1, 1, '#ffffff');
      px(hx + 2, feetY - 18, 1, 1, '#ffffff');
    }
    px(hx - 1, feetY - 15, 2, 1, pink);
    px(hx - 3, feetY - 14, 1, 1, furD);
    px(hx + 2, feetY - 14, 1, 1, furD);
    px(hx - 6, feetY - 15, 2, 1, pink);
    px(hx + 5, feetY - 15, 2, 1, pink);
  }

  function drawPetHearts() {
    if (!petState.hearts.length) return;
    ctx.save();
    petState.hearts.forEach((h) => {
      ctx.globalAlpha = clamp(h.life / 1.6, 0, 1);
      const x = pad(h.x), y = pad(h.y);
      px(x - 4, y - 3, 3, 3, '#ff7fa6');
      px(x + 1, y - 3, 3, 3, '#ff7fa6');
      px(x - 2, y, 5, 2, '#ff7fa6');
      px(x - 1, y + 2, 3, 2, '#ff7fa6');
    });
    ctx.restore();
  }

  function drawPetBubble() {
    const now = performance.now();
    if (!petState.bubble.text || now > petState.bubble.until) return;
    ctx.font = '8px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const lines = wrapText(petState.bubble.text, 84);
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bw = Math.min(120, Math.round(textW) + 12);
    const bh = lines.length * 10 + 8;
    let bx = Math.round(clamp(pad(petState.x) - bw / 2, 6, W - bw - 6));
    let by = Math.round(pad(petState.y) - 38 - bh);
    if (by < 6) by = Math.round(pad(petState.y) + 6);
    roundRectPath(bx, by, bw, bh, 5);
    ctx.fillStyle = '#fff8ec';
    ctx.fill();
    ctx.strokeStyle = '#cf8a45';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#7a4a24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((line, i) => ctx.fillText(line, bx + bw / 2, by + 11 + i * 10));
    ctx.textAlign = 'left';
  }

  function petSay(text, dur = 2200) {
    petState.bubble.text = text;
    petState.bubble.until = performance.now() + dur;
  }

  let petSig = '';
  function renderPet() {
    const p = state.pet || {};
    const v = clamp(Number(p.intimacy) || 0, 0, 100);
    const lv = petLevelOf(v);
    if (petLevel) petLevel.textContent = 'Lv.' + lv;
    if (petStage) petStage.textContent = petStageOf(v);
    if (petGauge) petGauge.style.width = v + '%';
    if (petGaugeWrap) petGaugeWrap.setAttribute('aria-valuenow', String(Math.round(v)));
    if (petPoints) petPoints.textContent = '친밀도 ' + Math.round(v);
    petSig = String(v);
  }

  function applyRemotePet(remote) {
    let p;
    if (remote && typeof remote === 'object') {
      p = {
        intimacy: clamp(Number(remote.intimacy) || 0, 0, 100),
        feed: Number(remote.feed) || 0,
        pet: Number(remote.pet) || 0,
        play: Number(remote.play) || 0,
        updatedAt: Number(remote.updatedAt) || 0,
        by: remote.by || '',
      };
    } else {
      p = { intimacy: 0, feed: 0, pet: 0, play: 0, updatedAt: 0, by: '' };
    }
    if (p.updatedAt && p.updatedAt < petLocalAt) return;
    state.pet = p;
    renderPet();
  }

  function petAction(kind) {
    const action = PET_ACTIONS[kind];
    if (!action) return;
    const cur = state.pet || {};
    const v = Math.min(100, (Number(cur.intimacy) || 0) + action.gain);
    const payload = {
      intimacy: v,
      feed: Number(cur.feed) || 0,
      pet: Number(cur.pet) || 0,
      play: Number(cur.play) || 0,
      updatedAt: Date.now(),
      by: state.acting,
    };
    payload[action.key] += 1;
    state.pet = payload;
    petLocalAt = payload.updatedAt;
    renderPet();
    write('PATCH', 'pet.json', payload).then((ok) => { if (ok) pollSoon(400); });

    petState.reactUntil = performance.now() + 1400;
    const now = performance.now();
    for (let i = 0; i < 6; i++) {
      petState.hearts.push({
        x: petState.x + (Math.random() * 18 - 9),
        y: petState.y - 18 - Math.random() * 8,
        vx: Math.random() * 16 - 8,
        life: 2.8 + Math.random() * 1.6,
      });
    }
    petState.nextBlink = now + 2500;
    petSay(pick(action.lines), 4200);
    if (v >= 100 && (Number(cur.intimacy) || 0) < 100) {
      petSay('냥! 이제 우리 찰떡이야 💕', 4200);
    }
  }

  document.querySelectorAll('.pet-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      petAction(btn.dataset.pet);
      btn.classList.remove('is-once');
      void btn.offsetWidth;
      btn.classList.add('is-once');
      setTimeout(() => btn.classList.remove('is-once'), 400);
      logEvent(`${CHAR_META[state.acting].name} 님이 고양이와 놀아 줬어요 (${btn.textContent.trim()})`, true);
    });
  });

  function draw() {
    drawBackdrop();
    drawBuildingShell();
    ROOMS.forEach((r, i) => drawRoom(r, i));
    drawCorridorProps();
    drawHover();
    const list = ORDER.map((id) => chars[id]).sort((a, b) => a.y - b.y);
    list.forEach(drawChar);
    drawPet();
    drawNightTint();
    drawNightAccents();
    list.forEach(drawBubble);
    drawPetBubble();
    drawPetHearts();
  }

  /* ── 프레임 루프 ───────────────────────────────── */
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ORDER.forEach((id) => { updateChar(chars[id], dt); tickAuto(chars[id], now); });
    updatePet(dt, now);
    const target = isNight() ? 1 : 0;
    nightT += (target - nightT) * Math.min(1, dt * 2.6);
    if (Math.abs(target - nightT) < 0.01) nightT = target;
    draw();
    requestAnimationFrame(loop);
  }

  /* ── 입력: 맵 ─────────────────────────────────── */
  function canvasPoint(evt) {
    const rect = canvas.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) / rect.width) * W;
    const y = ((evt.clientY - rect.top) / rect.height) * H;
    return { x: clamp(x, 0, W), y: clamp(y, 0, H) };
  }

  canvas.addEventListener('click', (evt) => {
    const p = canvasPoint(evt);
    const room = roomAt(p.x, p.y);
    const ch = chars[state.acting];

    if (room >= 0) {
      setMode(ch, ROOMS[room].mode);
      say(ch, ROOMS[room].title + '으로 이동할게요!', 2600);
      return;
    }
    if (p.y > FLOOR_TOP - 4) {
      setMode(ch, 'idle');
      ch.pendingReturn = null;
      const lastPt = ch.path[ch.path.length - 1];
      if (lastPt && Math.abs(lastPt.y - CORRIDOR_Y) < 1) lastPt.x = clamp(p.x, 40, 440);
    }
  });

  canvas.addEventListener('pointermove', (evt) => {
    if (evt.pointerType === 'touch') return;
    const p = canvasPoint(evt);
    state.hoverRoom = roomAt(p.x, p.y);
    canvas.style.cursor = state.hoverRoom >= 0 ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => { state.hoverRoom = -1; });

  /* ── 멤버 선택 / 모드 버튼 ─────────────────────── */
  function selectActing(id, { silent = false } = {}) {
    if (!chars[id]) id = 'honey';
    state.acting = id;
    saveJSON(ACT_KEY, id);
    document.querySelectorAll('.member[data-member]').forEach((el) => {
      const on = el.dataset.member === id;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const name = CHAR_META[id].name;
    const inline = $('actingInline');
    if (inline) inline.textContent = name;
    speechWho.textContent = name;
    speechWho.classList.toggle('tone-red', id === 'kkuldaeji');
    syncModeUI();
    if (!silent) say(chars[id], '네, 제가 조작 중이에요. 방을 눌러 보세요!', 2600);
  }

  function syncModeUI() {
    const ch = chars[state.acting];
    modeBtns.forEach((b) => {
      const on = b.dataset.mode === ch.mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const ch = chars[state.acting];
      setMode(ch, btn.dataset.mode);
    });
  });

  document.querySelectorAll('.member[data-member]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.member;
      if (id === 'empty1' || !chars[id]) { openModal(); return; }
      selectActing(id);
    });
  });

  /* ── 저장소 / 실시간 DB ───────────────────────── */
  const net = { online: false, status: 'connecting', lastSync: 0, error: '', busy: false };
  const store = {
    queue: loadJSON(QUEUE_KEY, []),
    localAt: {},
    pendingTodos: new Set(),
    pendingChat: new Set(),
    pendingShopping: new Set(),
    pendingMenu: new Set(),
    pendingCourt: new Set(),
    pendingAppr: new Set(),
    pendingLaw: new Set(),
  };
  if (!Array.isArray(store.queue)) store.queue = [];

  const dbPath = (p) => DB_URL + '/' + String(p).replace(/^\/+/, '');

  /* 루트 전체(.json) 스냅샷 대신 노드별로 읽습니다.
     → 보안 규칙에서 루트 읽기를 닫아도 비서실이 계속 동작합니다. */
  const ROOT_NODES = ['members','todos','chat','pet','court','approvals','constitution','shopping','menu','dday'];
  async function readRootSnapshot() {
    const out = {};
    let ok = 0, firstErr = null;
    await Promise.all(ROOT_NODES.map(async (k) => {
      try {
        const v = await api('GET', k + '.json');
        ok++;
        if (v != null) out[k] = v;
      } catch (e) { if (!firstErr) firstErr = e; }
    }));
    // 한 노드도 못 읽었으면 네트워크 문제로 보고 오프라인 처리 (빈 DB로 오인해 다시 시드하지 않도록)
    if (!ok) throw firstErr || new Error('DB 읽기 실패');
    return out;
  }
  async function api(method, path, body) {
    const opts = { method, cache: 'no-store' };
    if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(dbPath(path), opts);
    if (!res.ok) throw new Error('DB HTTP ' + res.status);
    if (res.status === 204) return null;
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  }
  function saveQueue() {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(store.queue)); } catch (_) {}
  }
  function queueWrite(method, path, body) {
    store.queue.push({ method, path, body, at: Date.now() });
    saveQueue();
  }
  async function write(method, path, body) {
    if (!net.online) { queueWrite(method, path, body); return false; }
    try {
      await api(method, path, body);
      return true;
    } catch (e) {
      net.online = false;
      net.status = 'offline';
      net.error = e.message;
      updateStatusUI();
      queueWrite(method, path, body);
      return false;
    }
  }
  async function flushQueue() {
    while (store.queue.length) {
      const item = store.queue[0];
      try { await api(item.method, item.path, item.body); }
      catch (e) { saveQueue(); throw e; }
      store.queue.shift();
      saveQueue();
    }
  }

  let pollTimer = null;
  function pollSoon(ms = 350) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, ms);
  }

  async function poll() {
    if (net.busy) return;
    net.busy = true;
    try {
      if (store.queue.length) await flushQueue();
      // 루트 스냅샷 + 장보기(/shopping) · 메뉴(/menu) · 디데이(/dday) 노드를 함께 읽어요.
      const [data, shopRemote, menuRemote, ddayRemote] = await Promise.all([
        readRootSnapshot(),
        api('GET', 'shopping.json').catch(() => undefined),
        api('GET', 'menu.json').catch(() => undefined),
        api('GET', 'dday.json').catch(() => undefined),
      ]);
      net.online = true;
      net.status = 'online';
      net.error = '';
      net.lastSync = Date.now();
      await applySnapshot(data || {}, shopRemote, menuRemote, ddayRemote);
    } catch (e) {
      net.online = false;
      net.status = 'offline';
      net.error = e.message || '연결 실패';
    } finally {
      net.busy = false;
      updateStatusUI();
    }
  }

  /* ── 스냅샷 반영 ───────────────────────────────── */
  let seeding = false;
  async function applySnapshot(data, shopRemote, menuRemote, ddayRemote) {
    const remoteMembers = (data && data.members) || null;
    const shopData = shopRemote === undefined ? (data && data.shopping) : shopRemote;
    const menuData = menuRemote === undefined ? (data && data.menu) : menuRemote;
    const ddayData = ddayRemote === undefined ? (data && data.dday) : ddayRemote;
    applyRemoteShopping(shopData);
    maybeSeedShopping(shopData);
    applyRemoteMenu(menuData);
    maybeSeedMenu(menuData);
    applyRemoteDday(ddayData);
    applyRemotePet(data && data.pet);
    applyRemoteCourt(data && data.court);
    applyRemoteApprovals(data && data.approvals);
    applyRemoteLaw(data && data.constitution);
    if (!remoteMembers || !Object.keys(remoteMembers).length) {
      await seedAll(shopData, menuData);
      return;
    }
    ORDER.forEach((id) => {
      const m = remoteMembers[id];
      if (m) applyRemoteMember(id, m);
      else ensureMember(id);
    });
    applyRemoteTodos(data.todos);
    applyRemoteChat(data.chat);
    saveJSON(CACHE_KEY, {
      members: data.members || {}, todos: data.todos || {}, chat: data.chat || {},
      shopping: state.shopping, menu: state.menu, dday: state.dday,
      pet: state.pet, court: state.court, approvals: state.approvals, law: state.law,
      at: Date.now(),
    });
    renderMembers();
  }

  function applyRemoteMember(id, m) {
    const ch = chars[id];
    if (!ch || !m || !MODES[m.mode]) return;
    const at = Number(m.updatedAt) || 0;
    const floor = Math.max(ch.updatedAt || 0, store.localAt[id] || 0);
    if (at && at < floor) return;
    if (ch.mode !== m.mode) setMode(ch, m.mode, { announce: false, remote: true });
    ch.updatedAt = at || ch.updatedAt;
    renderMemberRow(ch);
  }

  const DEFAULT_MEMBER = (id) => ({
    id, name: CHAR_META[id].name, glyph: CHAR_META[id].glyph,
    mode: 'idle', room: -1, updatedAt: Date.now(),
  });

  function ensureMember(id) {
    if (!net.online || seeding) return;
    write('PATCH', `members/${id}.json`, DEFAULT_MEMBER(id));
  }

  function seedTodos() {
    const t = Date.now();
    return {
      seed1: { id: 'seed1', text: '@꿀뚱이 오늘 온 메일 중 중요한 것만 골라서 알려줘', done: false, assignee: 'honey', createdAt: t - 3000, updatedAt: t - 3000, by: 'honey' },
      seed2: { id: 'seed2', text: '@꿀대지 내일 일정 브리핑 준비 부탁해', done: false, assignee: 'kkuldaeji', createdAt: t - 2000, updatedAt: t - 2000, by: 'kkuldaeji' },
      seed3: { id: 'seed3', text: '@전체 이번 주 합동 비서실 점검하기', done: true, assignee: 'all', createdAt: t - 1000, updatedAt: t - 1000, by: 'honey' },
    };
  }
  function seedChat() {
    const t = Date.now();
    return {
      seedc1: { id: 'seedc1', who: 'honey', kind: 'chat', text: '꿀대지야, 합동 비서실 오픈했어! 잘 부탁해.', at: t - 90000 },
      seedc2: { id: 'seedc2', who: 'kkuldaeji', kind: 'chat', text: '응! ㄱ 모양답게 각 잡고 도울게.', at: t - 70000 },
    };
  }

  async function seedAll(shopRemote, menuRemote) {
    if (seeding) return;
    seeding = true;
    try {
      const members = {};
      ORDER.forEach((id) => { members[id] = DEFAULT_MEMBER(id); });
      await write('PUT', 'members.json', members);

      let snap = null;
      try { snap = await readRootSnapshot(); } catch (_) { snap = null; }
      if (!snap || !snap.todos) {
        const todos = seedTodos();
        await write('PUT', 'todos.json', todos);
        applyRemoteTodos(todos);
      }
      if (!snap || !snap.chat) {
        const chat = seedChat();
        await write('PUT', 'chat.json', chat);
        applyRemoteChat(chat);
      }
      if (!shopRemote) {
        const shopping = seedShopping();
        await write('PUT', 'shopping.json', shopping);
        applyRemoteShopping(shopping);
        saveJSON(SHOP_SEED_FLAG, true);
      }
      if (!menuRemote) {
        const menu = seedMenu();
        await write('PUT', 'menu.json', menu);
        applyRemoteMenu(menu);
        saveJSON(MENU_SEED_FLAG, true);
      }
      ORDER.forEach((id) => renderMemberRow(chars[id]));
      pollSoon(200);
    } finally {
      seeding = false;
    }
  }

  function applyRemoteTodos(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const t = remote[k];
        if (!t || typeof t.text !== 'string') return;
        next[k] = {
          id: k, text: t.text, done: !!t.done,
          assignee: t.assignee || detectAssignee(t.text),
          createdAt: Number(t.createdAt) || 0,
          updatedAt: Number(t.updatedAt) || 0,
          by: t.by || '',
        };
      });
    }
    store.pendingTodos.forEach((id) => {
      if (next[id]) store.pendingTodos.delete(id);
    });
    store.pendingTodos.forEach((id) => {
      if (!next[id] && state.todos[id]) next[id] = state.todos[id];
    });
    state.todos = next;
    renderTodos();
  }

  function applyRemoteChat(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const m = remote[k];
        if (!m || typeof m.text !== 'string') return;
        next[k] = {
          id: k, who: CHAR_META[m.who] ? m.who : 'honey',
          kind: m.kind === 'log' ? 'log' : 'chat',
          text: m.text, at: Number(m.at) || 0,
        };
      });
    }
    store.pendingChat.forEach((id) => {
      if (next[id]) store.pendingChat.delete(id);
    });
    store.pendingChat.forEach((id) => {
      if (!next[id] && state.chat[id]) next[id] = state.chat[id];
    });
    state.chat = next;
    renderChat();
  }

  /* ── DB 쓰기: 멤버 ────────────────────────────── */
  function pushMember(ch) {
    const meta = CHAR_META[ch.id];
    const mode = MODES[ch.mode] || MODES.idle;
    const payload = {
      id: ch.id, name: meta.name, glyph: meta.glyph,
      mode: ch.mode, room: mode.room, updatedAt: ch.updatedAt,
    };
    store.localAt[ch.id] = ch.updatedAt;
    write('PATCH', `members/${ch.id}.json`, payload).then((ok) => { if (ok) pollSoon(400); });
  }

  /* ── 할 일 ────────────────────────────────────── */
  function detectAssignee(text) {
    if (text.startsWith('@꿀대지')) return 'kkuldaeji';
    if (text.startsWith('@전체')) return 'all';
    if (text.startsWith('@꿀뚱이')) return 'honey';
    if (text.includes('꿀대지')) return 'kkuldaeji';
    if (text.includes('꿀뚱이')) return 'honey';
    return 'all';
  }

  let todoSig = '';
  function renderTodos() {
    const items = Object.values(state.todos)
      .filter((t) => t && typeof t.text === 'string')
      .sort((a, b) => ((a.done ? 1 : 0) - (b.done ? 1 : 0)) || ((b.createdAt || 0) - (a.createdAt || 0)));
    const sig = items.map((t) => t.id + (t.done ? '1' : '0')).join('|');
    const done = items.filter((t) => t.done).length;
    todoCount.textContent = `${done} / ${items.length}`;
    todoEmpty.hidden = items.length > 0;
    if (sig === todoSig) return;
    todoSig = sig;

    const scrollTop = todoList.scrollTop;
    todoList.textContent = '';
    items.forEach((t) => {
      const li = document.createElement('li');
      li.className = 'todo-item ass-' + (t.assignee || 'all') + (t.done ? ' done' : '');

      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'todo-check';
      check.setAttribute('aria-label', t.done ? '완료 취소' : '완료 표시');
      check.setAttribute('aria-pressed', t.done ? 'true' : 'false');
      check.textContent = '✓';
      check.addEventListener('click', () => toggleTodo(t.id));

      const text = document.createElement('span');
      text.className = 'todo-text';
      t.text.split(/(@꿀뚱이|@꿀대지|@전체)/g).forEach((part) => {
        if (!part) return;
        if (part[0] === '@' && (part === '@꿀뚱이' || part === '@꿀대지' || part === '@전체')) {
          const tag = document.createElement('span');
          tag.className = 'tag' + (part === '@꿀대지' ? ' tag-red' : '');
          tag.textContent = part;
          text.appendChild(tag);
        } else {
          text.appendChild(document.createTextNode(part));
        }
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'todo-del';
      del.setAttribute('aria-label', '삭제');
      del.textContent = '✕';
      del.addEventListener('click', () => deleteTodo(t.id));

      li.append(check, text, del);
      todoList.appendChild(li);
    });
    todoList.scrollTop = scrollTop;
  }

  function addTodo(text) {
    const id = newId('t');
    const now = Date.now();
    const item = {
      id, text, done: false,
      assignee: detectAssignee(text),
      createdAt: now, updatedAt: now, by: state.acting,
    };
    state.todos[id] = item;
    store.pendingTodos.add(id);
    todoSig = '';
    renderTodos();
    todoList.scrollTop = 0;
    write('PUT', `todos/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingTodos.delete(id); pollSoon(300); }
    });
    logEvent(`${CHAR_META[state.acting].name} 님이 할 일 추가: "${shortText(text)}"`);
    say(chars[state.acting], '적어 뒀어요. 순서대로 처리할게요!', 3200);
  }

  function toggleTodo(id) {
    const t = state.todos[id];
    if (!t) return;
    t.done = !t.done;
    t.updatedAt = Date.now();
    todoSig = '';
    renderTodos();
    write('PATCH', `todos/${id}.json`, { done: t.done, updatedAt: t.updatedAt }).then((ok) => { if (ok) pollSoon(300); });
    if (t.done) logEvent(`${CHAR_META[state.acting].name} 님이 완료: "${shortText(t.text)}"`);
  }

  function deleteTodo(id) {
    const t = state.todos[id];
    if (!t) return;
    delete state.todos[id];
    todoSig = '';
    renderTodos();
    write('DELETE', `todos/${id}.json`).then((ok) => { if (ok) pollSoon(300); });
  }

  todoForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const text = todoInput.value.trim();
    if (!text) return;
    todoInput.value = '';
    addTodo(text);
  });

  /* ── 🛒 우리 집 장보기 ──────────────────────── */
  function seedShopping() {
    const t = Date.now();
    return {
      seeds1: { id: 'seeds1', name: '생수', note: '2L · 6병', done: false, createdAt: t - 2000, updatedAt: t - 2000, by: 'honey' },
      seeds2: { id: 'seeds2', name: '두루마리 휴지', note: '한 팩', done: false, createdAt: t - 1000, updatedAt: t - 1000, by: 'kkuldaeji' },
    };
  }

  // 장보기 노드(/shopping)가 아예 없을 때만 이 브라우저에서 딱 한 번 가벼운 예시를 심어요.
  // 이미 있었다가 사용자가 다 지운 경우({})엔 다시 심지 않습니다.
  let shopSeedTried = false;
  let shopSeenContent = false;
  function maybeSeedShopping(remote) {
    if (remote && typeof remote === 'object') {
      if (Object.keys(remote).length) shopSeenContent = true;
      return;
    }
    if (remote === undefined) return;
    if (!net.online || seeding || shopSeedTried || shopSeenContent) return;
    if (loadJSON(SHOP_SEED_FLAG, false)) return;
    shopSeedTried = true;
    const shopping = seedShopping();
    applyRemoteShopping(shopping);
    write('PUT', 'shopping.json', shopping).then((ok) => {
      if (ok) { saveJSON(SHOP_SEED_FLAG, true); pollSoon(300); }
    });
  }

  function applyRemoteShopping(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const s = remote[k];
        if (!s || typeof s.name !== 'string' || !s.name.trim()) return;
        next[k] = {
          id: k,
          name: s.name.trim().slice(0, 40),
          note: typeof s.note === 'string' ? s.note.trim().slice(0, 30) : '',
          done: !!s.done,
          createdAt: Number(s.createdAt) || 0,
          updatedAt: Number(s.updatedAt) || 0,
          by: s.by || '',
        };
      });
    }
    store.pendingShopping.forEach((id) => {
      if (next[id]) store.pendingShopping.delete(id);
    });
    store.pendingShopping.forEach((id) => {
      if (!next[id] && state.shopping[id]) next[id] = state.shopping[id];
    });
    state.shopping = next;
    renderShopping();
  }

  let shopSig = '';
  function renderShopping() {
    const items = Object.values(state.shopping)
      .filter((s) => s && typeof s.name === 'string' && s.name.trim())
      .sort((a, b) => ((a.done ? 1 : 0) - (b.done ? 1 : 0)) || ((a.createdAt || 0) - (b.createdAt || 0)));
    const left = items.filter((s) => !s.done).length;
    if (shopCount) shopCount.textContent = items.length ? `남은 ${left}개 / 전체 ${items.length}` : '0개';
    if (shopTabCount) shopTabCount.textContent = String(left);
    if (shopEmpty) shopEmpty.hidden = items.length > 0;

    const sig = items.map((s) => [s.id, s.done ? 1 : 0, s.name, s.note, s.updatedAt].join(':')).join('|');
    if (sig === shopSig) return;
    shopSig = sig;

    const scrollTop = shopList.scrollTop;
    shopList.textContent = '';
    items.forEach((s) => {
      const li = document.createElement('li');
      li.className = 'shop-item' + (s.done ? ' done' : '');
      li.dataset.id = s.id;

      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'shop-check';
      check.setAttribute('aria-label', s.done ? '구매 완료 취소' : '구매 완료 표시');
      check.setAttribute('aria-pressed', s.done ? 'true' : 'false');
      check.textContent = '✓';
      check.addEventListener('click', () => toggleShopItem(s.id));

      const body = document.createElement('span');
      body.className = 'shop-text';
      const name = document.createElement('b');
      name.className = 'shop-name';
      name.textContent = s.name;
      body.appendChild(name);
      if (s.note) {
        const note = document.createElement('span');
        note.className = 'shop-note';
        note.textContent = s.note;
        body.appendChild(note);
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'shop-del';
      del.setAttribute('aria-label', '장보기에서 삭제');
      del.textContent = '✕';
      del.addEventListener('click', () => deleteShopItem(s.id));

      li.append(check, body, del);
      shopList.appendChild(li);
    });
    shopList.scrollTop = scrollTop;
  }

  function addShopItem(name, note) {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return null;
    const cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const id = newId('s');
    const now = Date.now();
    const item = {
      id, name: clean, note: cleanNote, done: false,
      createdAt: now, updatedAt: now, by: state.acting,
    };
    state.shopping[id] = item;
    store.pendingShopping.add(id);
    shopSig = '';
    renderShopping();
    shopList.scrollTop = 0;
    write('PUT', `shopping/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingShopping.delete(id); pollSoon(300); }
    });
    return item;
  }

  function toggleShopItem(id) {
    const s = state.shopping[id];
    if (!s) return;
    s.done = !s.done;
    s.updatedAt = Date.now();
    shopSig = '';
    renderShopping();
    write('PATCH', `shopping/${id}.json`, { done: s.done, updatedAt: s.updatedAt }).then((ok) => {
      if (ok) pollSoon(300);
    });
    if (s.done) logEvent(`${CHAR_META[state.acting].name} 님이 장보기 완료: "${shortText(s.name)}"`);
  }

  function deleteShopItem(id) {
    const s = state.shopping[id];
    if (!s) return;
    delete state.shopping[id];
    store.pendingShopping.delete(id);
    shopSig = '';
    renderShopping();
    write('DELETE', `shopping/${id}.json`).then((ok) => { if (ok) pollSoon(300); });
  }

  function flashShopItem(id) {
    const row = shopList.querySelector('.shop-item[data-id="' + id + '"]');
    if (!row) return;
    row.classList.remove('is-flash');
    void row.offsetWidth;
    row.classList.add('is-flash');
    if (row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    setTimeout(() => row.classList.remove('is-flash'), 900);
  }

  // 자주 사는 품목 원터치 칩 — 이미 담겨 있으면 중복으로 넣지 않고 그 줄을 깜박여 보여 줘요.
  function quickAddShop(name) {
    const already = Object.values(state.shopping)
      .filter((s) => s && !s.done && s.name === name)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    if (already) {
      flashShopItem(already.id);
      say(chars[state.acting], name + '는 이미 장바구니에 있어요.', 2400);
      return;
    }
    const item = addShopItem(name, '');
    if (item) say(chars[state.acting], name + ' 담아 뒀어요!', 2400);
  }

  function renderShopChips() {
    if (!shopChips) return;
    shopChips.textContent = '';
    QUICK_SHOPS.forEach((name) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'shop-chip';
      chip.textContent = name;
      chip.addEventListener('click', () => quickAddShop(name));
      shopChips.appendChild(chip);
    });
  }

  if (shopForm) {
    shopForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const name = shopName.value.trim();
      const note = shopNote.value.trim();
      if (!name) { shopName.focus(); return; }
      shopName.value = '';
      shopNote.value = '';
      const item = addShopItem(name, note);
      if (item) say(chars[state.acting], shortText(item.name, 12) + ' 담아 뒀어요!', 2600);
      shopName.focus();
    });
  }

  /* ── 🍽️ 오늘 뭐 먹지? 미니 룰렛 ───────────────── */
  function emojiOf(name) {
    const n = String(name || '');
    if (MENU_EMOJI[n]) return MENU_EMOJI[n];
    if (n.indexOf('치킨') >= 0) return '🍗';
    if (n.indexOf('피자') >= 0) return '🍕';
    if (n.indexOf('떡볶이') >= 0) return '🌶️';
    if (n.indexOf('국밥') >= 0) return '🍚';
    if (n.indexOf('면') >= 0) return '🍜';
    if (n.indexOf('밥') >= 0) return '🍚';
    return '🍽️';
  }

  function seedMenu() {
    const t = Date.now();
    const list = {};
    DEFAULT_MENUS.forEach((name, i) => {
      const id = 'm' + (i + 1);
      list[id] = { id, name, createdAt: t + i };
    });
    return { list, last: null };
  }

  function menuItems() {
    return Object.values(state.menu.list)
      .filter((m) => m && typeof m.name === 'string' && m.name)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  // /menu 노드가 없을 때만 이 브라우저에서 한 번 기본 메뉴를 심어요.
  let menuSeedTried = false;
  let menuSeenContent = false;
  function maybeSeedMenu(remote) {
    if (remote && typeof remote === 'object') {
      if (remote.list && Object.keys(remote.list).length) menuSeenContent = true;
      return;
    }
    if (remote === undefined) return;
    if (!net.online || seeding || menuSeedTried || menuSeenContent) return;
    if (loadJSON(MENU_SEED_FLAG, false)) return;
    menuSeedTried = true;
    const menu = seedMenu();
    applyRemoteMenu(menu);
    write('PUT', 'menu.json', menu).then((ok) => {
      if (ok) { saveJSON(MENU_SEED_FLAG, true); pollSoon(300); }
    });
  }

  function applyRemoteMenu(remote) {
    const list = {};
    if (remote && typeof remote === 'object' && remote.list && typeof remote.list === 'object') {
      Object.keys(remote.list).forEach((k) => {
        const m = remote.list[k];
        if (!m || typeof m.name !== 'string' || !m.name.trim()) return;
        list[k] = { id: k, name: m.name.trim().slice(0, 16), createdAt: Number(m.createdAt) || 0 };
      });
    }
    store.pendingMenu.forEach((id) => {
      if (list[id]) store.pendingMenu.delete(id);
    });
    store.pendingMenu.forEach((id) => {
      if (!list[id] && state.menu.list[id]) list[id] = state.menu.list[id];
    });
    const lastRaw = remote && typeof remote === 'object' ? remote.last : null;
    const last = lastRaw && typeof lastRaw.name === 'string' && lastRaw.name.trim()
      ? { name: lastRaw.name.trim().slice(0, 16), at: Number(lastRaw.at) || 0, by: lastRaw.by || '' }
      : null;
    state.menu = { list, last };
    renderMenu();
  }

  let menuSig = '';
  function renderMenu() {
    const items = menuItems();
    const last = state.menu.last;
    if (menuCount) menuCount.textContent = items.length + '개';
    if (menuLast) {
      menuLast.textContent = last && last.name
        ? '최근 뽑힌 메뉴: ' + last.name + ' · ' + clockOf(last.at)
        : '아직 뽑은 메뉴가 없어요.';
    }
    if (menuShare) menuShare.hidden = !(last && last.name);

    const sig = items.map((m) => m.id + ':' + m.name).join('|') + '#' + (last ? last.name + '@' + last.at : '');
    if (sig === menuSig) return;
    menuSig = sig;

    if (menuChips) {
      menuChips.textContent = '';
      items.forEach((m) => {
        const chip = document.createElement('span');
        chip.className = 'menu-chip';
        chip.appendChild(document.createTextNode(m.name));
        const del = document.createElement('button');
        del.type = 'button';
        del.setAttribute('aria-label', m.name + ' 삭제');
        del.textContent = '✕';
        del.addEventListener('click', () => deleteMenuItem(m.id));
        chip.appendChild(del);
        menuChips.appendChild(chip);
      });
      if (!items.length) {
        const none = document.createElement('span');
        none.className = 'menu-empty';
        none.textContent = '메뉴가 없어요. 아래에 메뉴를 추가해 주세요.';
        menuChips.appendChild(none);
      }
    }
    if (!spinning && slotName) {
      slotName.textContent = (last && last.name) ? last.name : '돌려 볼까요?';
      if (slotEmoji) slotEmoji.textContent = (last && last.name) ? emojiOf(last.name) : '🍽️';
    }
  }

  function blockedMenuReason(name) {
    const n = String(name || '');
    for (let i = 0; i < MENU_BLOCK_CRUSTACEAN.length; i++) {
      if (n.indexOf(MENU_BLOCK_CRUSTACEAN[i]) >= 0) return '갑각류 알레르기가 있어서 새우·게 메뉴는 넣지 않아요.';
    }
    for (let i = 0; i < MENU_BLOCK_RAWFISH.length; i++) {
      if (n.indexOf(MENU_BLOCK_RAWFISH[i]) >= 0) return '회 메뉴는 넣지 않아요. 다른 메뉴로 골라 주세요!';
    }
    for (let i = 0; i < MENU_BLOCK_SALAD.length; i++) {
      if (n.indexOf(MENU_BLOCK_SALAD[i]) >= 0) return '샐러드는 목록에 넣지 않아요. 다른 메뉴로 골라 주세요!';
    }
    if (/회$/.test(n)) return '회 메뉴는 넣지 않아요. 다른 메뉴로 골라 주세요!';
    return '';
  }

  function addMenuItem(name) {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!clean) return;
    const blocked = blockedMenuReason(clean);
    if (blocked) {
      say(chars[state.acting], blocked, 3600);
      if (menuInput) { menuInput.value = ''; menuInput.focus(); }
      return;
    }
    if (menuItems().some((m) => m.name === clean)) {
      say(chars[state.acting], clean + '은(는) 이미 목록에 있어요.', 2600);
      if (menuInput) menuInput.value = '';
      return;
    }
    const id = newId('mn');
    const item = { id, name: clean, createdAt: Date.now() };
    state.menu.list[id] = item;
    store.pendingMenu.add(id);
    menuSig = '';
    renderMenu();
    write('PUT', 'menu/list/' + id + '.json', item).then((ok) => {
      if (ok) { store.pendingMenu.delete(id); pollSoon(300); }
    });
    say(chars[state.acting], clean + ' 메뉴 추가했어요!', 2400);
  }

  function deleteMenuItem(id) {
    const m = state.menu.list[id];
    if (!m) return;
    delete state.menu.list[id];
    store.pendingMenu.delete(id);
    menuSig = '';
    renderMenu();
    write('DELETE', 'menu/list/' + id + '.json').then((ok) => { if (ok) pollSoon(300); });
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let spinning = false;
  async function spinMenu() {
    if (spinning) return;
    const items = menuItems();
    if (!items.length) {
      say(chars[state.acting], '메뉴를 먼저 추가해 주세요!', 2800);
      if (menuEdit) menuEdit.open = true;
      if (menuInput) menuInput.focus();
      return;
    }
    spinning = true;
    if (spinBtn) { spinBtn.disabled = true; spinBtn.textContent = '돌리는 중…'; }
    if (slot) { slot.classList.remove('is-win'); slot.classList.add('is-spinning'); }

    const pickIdx = Math.floor(Math.random() * items.length);
    const total = items.length * 2 + pickIdx + 1;
    let delay = 52;
    for (let i = 0; i < total; i++) {
      const it = items[i % items.length];
      if (slotName) slotName.textContent = it.name;
      if (slotEmoji) slotEmoji.textContent = emojiOf(it.name);
      if (slot) slot.classList.toggle('tick', i % 2 === 0);
      if (i > total - 10) delay += 20 + (i - (total - 10)) * 18;
      await sleep(delay);
    }
    const win = items[pickIdx];
    if (slotName) slotName.textContent = win.name;
    if (slotEmoji) slotEmoji.textContent = emojiOf(win.name);
    if (slot) { slot.classList.remove('is-spinning'); slot.classList.add('is-win'); }

    const item = { name: win.name, at: Date.now(), by: state.acting };
    state.menu.last = item;
    menuSig = '';
    renderMenu();
    if (menuShare) menuShare.hidden = false;
    write('PUT', 'menu/last.json', item).then((ok) => { if (ok) pollSoon(300); });

    spinning = false;
    if (spinBtn) { spinBtn.disabled = false; spinBtn.textContent = '돌리기!'; }
    say(chars[state.acting], '오늘은 ' + win.name + ' 어때요?', 3800);
  }

  if (spinBtn) spinBtn.addEventListener('click', spinMenu);
  if (menuForm) {
    menuForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const name = menuInput.value.trim();
      if (!name) { menuInput.focus(); return; }
      menuInput.value = '';
      addMenuItem(name);
    });
  }
  if (menuShare) {
    menuShare.addEventListener('click', () => {
      const last = state.menu.last;
      if (!last || !last.name) return;
      sendChat('오늘의 메뉴는 ' + last.name + '! 🍽️');
      menuShare.blur();
    });
  }

  /* ── 💕 한 줄 디데이 배너 ──────────────────────── */
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function ddayInfo(d) {
    if (!d || typeof d !== 'object' || !d.date) return null;
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(d.date));
    if (!m) return null;
    const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(target.getTime())) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
    return {
      title: String(d.title || '').trim().slice(0, 30) || '기념일',
      date: String(d.date),
      diff: diff,
      target: target,
    };
  }
  let ddaySig = '';
  function renderDday() {
    if (!ddayBar) return;
    const info = ddayInfo(state.dday);
    ddayBar.classList.toggle('is-empty', !info);
    if (!info) {
      if (ddayEmoji) ddayEmoji.textContent = '💕';
      if (ddayTitle) ddayTitle.textContent = '기념일을 설정해 보세요';
      if (ddayBadge) { ddayBadge.hidden = true; ddayBadge.textContent = ''; }
      if (ddayDate) ddayDate.textContent = '';
      ddaySig = '';
      return;
    }
    const label = info.diff === 0 ? 'D-DAY' : (info.diff > 0 ? 'D-' + info.diff : 'D+' + (-info.diff));
    const sig = [info.title, info.date, label].join('|');
    if (ddaySig === sig) return;
    ddaySig = sig;
    if (ddayEmoji) ddayEmoji.textContent = info.diff === 0 ? '🎉' : (info.diff > 0 ? '💕' : '💗');
    if (ddayTitle) ddayTitle.textContent = info.title;
    if (ddayBadge) { ddayBadge.hidden = false; ddayBadge.textContent = label; }
    if (ddayDate) {
      const wd = ['일', '월', '화', '수', '목', '금', '토'][info.target.getDay()];
      ddayDate.textContent = (info.target.getMonth() + 1) + '월 ' + info.target.getDate() + '일 (' + wd + ')';
    }
  }

  function applyRemoteDday(remote) {
    if (remote === undefined) return;
    if (remote && typeof remote === 'object' && remote.date) {
      state.dday = {
        title: typeof remote.title === 'string' ? remote.title.slice(0, 30) : '',
        date: String(remote.date),
        updatedAt: Number(remote.updatedAt) || 0,
        by: remote.by || '',
      };
    } else {
      state.dday = null;
    }
    renderDday();
  }

  function openDdayEditor() {
    if (!ddayForm) return;
    const info = ddayInfo(state.dday);
    if (ddayTitleInput) ddayTitleInput.value = info ? (state.dday.title || '') : '';
    if (ddayDateInput) ddayDateInput.value = info ? info.date : todayISO();
    ddayForm.hidden = false;
    if (ddayBar) ddayBar.classList.add('is-editing');
    if (ddayBtn) ddayBtn.setAttribute('aria-expanded', 'true');
    if (ddayTitleInput) ddayTitleInput.focus();
  }
  function closeDdayEditor() {
    if (!ddayForm) return;
    ddayForm.hidden = true;
    if (ddayBar) ddayBar.classList.remove('is-editing');
    if (ddayBtn) ddayBtn.setAttribute('aria-expanded', 'false');
  }

  if (ddayBtn) {
    ddayBtn.addEventListener('click', () => {
      if (ddayForm && ddayForm.hidden) openDdayEditor();
      else closeDdayEditor();
    });
  }
  if (ddayCancel) ddayCancel.addEventListener('click', closeDdayEditor);
  if (ddayForm) {
    ddayForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const title = (ddayTitleInput.value || '').trim() || '기념일';
      const date = ddayDateInput.value;
      if (!date) {
        say(chars[state.acting], '날짜를 골라 주세요.', 2600);
        ddayDateInput.focus();
        return;
      }
      const item = { title: title.slice(0, 30), date: date, updatedAt: Date.now(), by: state.acting };
      state.dday = item;
      ddaySig = '';
      renderDday();
      closeDdayEditor();
      write('PUT', 'dday.json', item).then((ok) => { if (ok) pollSoon(300); });
      say(chars[state.acting], '디데이 저장했어요!', 3000);
    });
  }
  if (ddayClear) {
    ddayClear.addEventListener('click', () => {
      state.dday = null;
      ddaySig = '';
      closeDdayEditor();
      renderDday();
      write('DELETE', 'dday.json').then((ok) => { if (ok) pollSoon(300); });
    });
  }

  /* ── ⚖️ 커플 재판소 ────────────────────────────── */
  let courtSig = null;
  let lawFromCase = null;

  function stampOf(at) {
    if (!at) return '';
    const d = new Date(at);
    return (d.getMonth() + 1) + '.' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function applyRemoteCourt(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const c = remote[k];
        if (!c || typeof c.title !== 'string' || !c.title.trim()) return;
        next[k] = {
          id: k,
          title: c.title.trim().slice(0, 40),
          by: PEOPLE.indexOf(c.by) >= 0 ? c.by : '지윤',
          memoA: typeof c.memoA === 'string' ? c.memoA.slice(0, 180) : '',
          memoB: typeof c.memoB === 'string' ? c.memoB.slice(0, 180) : '',
          status: c.status === 'done' ? 'done' : 'open',
          verdict: VERDICTS[c.verdict] ? c.verdict : '',
          verdictLabel: typeof c.verdictLabel === 'string' ? c.verdictLabel.slice(0, 20) : '',
          decidedAt: Number(c.decidedAt) || 0,
          lawSaved: !!c.lawSaved,
          createdAt: Number(c.createdAt) || 0,
          updatedAt: Number(c.updatedAt) || 0,
        };
      });
    }
    store.pendingCourt.forEach((id) => { if (next[id]) store.pendingCourt.delete(id); });
    store.pendingCourt.forEach((id) => { if (!next[id] && state.court[id]) next[id] = state.court[id]; });
    state.court = next;
    renderCourt();
  }

  function courtItems() {
    return Object.values(state.court)
      .filter((c) => c && c.title)
      .sort((a, b) => ((a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1)) || ((b.createdAt || 0) - (a.createdAt || 0)));
  }

  function memoBlock(label, text, cls) {
    const p = document.createElement('p');
    p.className = 'case-memo ' + cls + (text ? '' : ' is-empty');
    const b = document.createElement('b');
    b.textContent = label;
    p.append(b, document.createTextNode(text || '아직 입장이 없어요'));
    return p;
  }

  function courtRow(c) {
    const li = document.createElement('li');
    li.className = 'case-item ' + (c.status === 'done' ? 'is-done' : 'is-open');
    li.dataset.id = c.id;

    const top = document.createElement('div');
    top.className = 'case-top';
    const title = document.createElement('b');
    title.className = 'case-title';
    title.textContent = c.title;
    const status = document.createElement('span');
    status.className = 'case-status ' + (c.status === 'done' ? 'is-done' : 'is-open');
    status.textContent = c.status === 'done' ? '판결 완료' : '진행 중';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'case-del';
    del.setAttribute('aria-label', '사건 삭제');
    del.textContent = '✕';
    del.addEventListener('click', () => deleteCase(c.id));
    top.append(title, status, del);

    const meta = document.createElement('div');
    meta.className = 'case-meta';
    meta.textContent = '신청 ' + c.by + ' · ' + stampOf(c.createdAt || c.updatedAt);

    const memos = document.createElement('div');
    memos.className = 'case-memos';
    memos.append(memoBlock('원고 입장', c.memoA, 'is-a'), memoBlock('피고 입장', c.memoB, 'is-b'));

    li.append(top, meta, memos);

    if (c.status === 'done') {
      const box = document.createElement('div');
      box.className = 'case-verdict';
      const label = document.createElement('b');
      label.textContent = c.verdictLabel || (VERDICTS[c.verdict] || {}).label || '판결';
      const when = document.createElement('span');
      when.textContent = '판결 완료' + (c.decidedAt ? ' · ' + stampOf(c.decidedAt) : '');
      box.append(document.createTextNode('📢 '), label, document.createTextNode(' '), when);
      li.appendChild(box);
    } else {
      const row = document.createElement('div');
      row.className = 'case-actions';
      const label = document.createElement('span');
      label.className = 'case-label';
      label.textContent = '판결';
      row.appendChild(label);
      Object.keys(VERDICTS).forEach((key) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'verdict-btn ' + (VERDICTS[key].cls || '');
        btn.textContent = VERDICTS[key].label;
        btn.addEventListener('click', () => decideCase(c.id, key));
        row.appendChild(btn);
      });
      li.appendChild(row);
    }

    const lawRow = document.createElement('div');
    lawRow.className = 'case-actions';
    const lawBtn = document.createElement('button');
    lawBtn.type = 'button';
    lawBtn.className = 'law-link';
    lawBtn.textContent = c.lawSaved ? '📜 헌법 등록됨' : '📜 헌법으로 등록';
    lawBtn.disabled = !!c.lawSaved;
    lawBtn.addEventListener('click', () => registerCaseAsLaw(c.id));
    lawRow.appendChild(lawBtn);
    li.appendChild(lawRow);
    return li;
  }

  function renderCourt() {
    if (!courtList) return;
    const items = courtItems();
    const open = items.filter((c) => c.status === 'open').length;
    if (courtMeta) courtMeta.textContent = `진행 중 ${open}건 · 전체 ${items.length}건`;
    if (courtTabCount) courtTabCount.textContent = String(open);
    if (courtEmpty) courtEmpty.hidden = items.length > 0;
    const sig = items.map((c) => [c.id, c.status, c.verdict, c.lawSaved ? 1 : 0, c.title, c.memoA, c.memoB, c.updatedAt].join(':')).join('|');
    if (sig === courtSig) return;
    courtSig = sig;
    const scrollTop = courtList.scrollTop;
    courtList.textContent = '';
    items.forEach((c) => courtList.appendChild(courtRow(c)));
    courtList.scrollTop = scrollTop;
  }

  function addCase(title, by, memoA, memoB) {
    const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return null;
    const id = newId('ct');
    const now = Date.now();
    const item = {
      id, title: clean,
      by: PEOPLE.indexOf(by) >= 0 ? by : '지윤',
      memoA: String(memoA || '').replace(/\s+$/, '').slice(0, 180),
      memoB: String(memoB || '').replace(/\s+$/, '').slice(0, 180),
      status: 'open', verdict: '', verdictLabel: '', decidedAt: 0, lawSaved: false,
      createdAt: now, updatedAt: now,
    };
    state.court[id] = item;
    store.pendingCourt.add(id);
    courtSig = null;
    renderCourt();
    write('PUT', `court/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingCourt.delete(id); pollSoon(300); }
    });
    return item;
  }

  function decideCase(id, verdict) {
    const c = state.court[id];
    if (!c || !VERDICTS[verdict]) return;
    const now = Date.now();
    const patch = {
      status: 'done', verdict,
      verdictLabel: VERDICTS[verdict].label,
      decidedAt: now, updatedAt: now,
    };
    Object.assign(c, patch);
    courtSig = null;
    renderCourt();
    write('PATCH', `court/${id}.json`, patch).then((ok) => { if (ok) pollSoon(300); });
    logEvent(`재판 판결: "${shortText(c.title, 20)}" → ${patch.verdictLabel}`);
    say(chars[state.acting], patch.verdictLabel + ' 판결! 기록에 남겼어요.', 3000);
  }

  function deleteCase(id) {
    const c = state.court[id];
    if (!c) return;
    delete state.court[id];
    store.pendingCourt.delete(id);
    courtSig = null;
    renderCourt();
    write('DELETE', `court/${id}.json`).then((ok) => { if (ok) pollSoon(300); });
  }

  function registerCaseAsLaw(id) {
    const c = state.court[id];
    if (!c) return;
    lawFromCase = id;
    const verdict = c.verdictLabel || (VERDICTS[c.verdict] || {}).label || '';
    if (lawText) lawText.value = (verdict ? `${c.title} 판결: ${verdict}` : `${c.title} 규칙: `).slice(0, 120);
    switchTab('law');
    setTimeout(() => {
      if (!lawText) return;
      lawText.focus();
      try { lawText.setSelectionRange(lawText.value.length, lawText.value.length); } catch (_) {}
    }, 80);
    say(chars[state.acting], '헌법 조항으로 등록할 내용을 확인해 주세요.', 2800);
  }

  if (courtForm) {
    courtForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const title = courtTitle.value.trim();
      if (!title) { courtTitle.focus(); return; }
      const item = addCase(title, courtBy.value, courtMemoA.value, courtMemoB.value);
      if (!item) return;
      courtTitle.value = '';
      courtMemoA.value = '';
      courtMemoB.value = '';
      courtTitle.focus();
      say(chars[state.acting], '사건 접수했어요. 양쪽 입장 들어 볼까요?', 3000);
    });
  }

  /* ── 📝 야식·지름신 결재판 ─────────────────────── */
  let apprSig = null;
  const justStamped = {};

  function applyRemoteApprovals(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const a = remote[k];
        if (!a || typeof a.item !== 'string' || !a.item.trim()) return;
        next[k] = {
          id: k,
          item: a.item.trim().slice(0, 40),
          reason: typeof a.reason === 'string' ? a.reason.slice(0, 60) : '',
          by: PEOPLE.indexOf(a.by) >= 0 ? a.by : '지윤',
          amount: Number(a.amount) > 0 ? Math.min(9999999, Math.round(Number(a.amount))) : 0,
          note: typeof a.note === 'string' ? a.note.slice(0, 40) : '',
          status: APPR_STATUS[a.status] ? a.status : 'pending',
          decidedAt: Number(a.decidedAt) || 0,
          createdAt: Number(a.createdAt) || 0,
          updatedAt: Number(a.updatedAt) || 0,
        };
      });
    }
    store.pendingAppr.forEach((id) => { if (next[id]) store.pendingAppr.delete(id); });
    store.pendingAppr.forEach((id) => { if (!next[id] && state.approvals[id]) next[id] = state.approvals[id]; });
    state.approvals = next;
    renderApprovals();
  }

  function apprItems() {
    return Object.values(state.approvals)
      .filter((a) => a && a.item)
      .sort((a, b) => ((a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1)) || ((b.createdAt || 0) - (a.createdAt || 0)));
  }

  function apprRow(a) {
    const st = APPR_STATUS[a.status] || APPR_STATUS.pending;
    const li = document.createElement('li');
    li.className = 'appr-item ' + st.cls;
    li.dataset.id = a.id;

    const top = document.createElement('div');
    top.className = 'appr-top';
    const name = document.createElement('b');
    name.className = 'appr-item-name';
    name.textContent = a.item;
    top.appendChild(name);
    if (a.amount > 0) {
      const amount = document.createElement('span');
      amount.className = 'appr-amount';
      amount.textContent = '₩' + a.amount.toLocaleString('ko-KR');
      top.appendChild(amount);
    }
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'appr-del';
    del.setAttribute('aria-label', '기안 삭제');
    del.textContent = '✕';
    del.addEventListener('click', () => deleteApproval(a.id));
    top.appendChild(del);

    li.appendChild(top);
    if (a.reason) {
      const reason = document.createElement('p');
      reason.className = 'appr-reason';
      reason.textContent = '사유 · ' + a.reason;
      li.appendChild(reason);
    }

    const meta = document.createElement('div');
    meta.className = 'appr-meta';
    meta.textContent = '기안 ' + a.by + ' · ' + stampOf(a.createdAt || a.updatedAt)
      + (a.note ? ' · ' + a.note : '');
    li.appendChild(meta);

    if (a.status === 'pending') {
      const row = document.createElement('div');
      row.className = 'appr-stamps';
      [['approved', '승인', 'stamp-ok'], ['rejected', '반려', 'stamp-no'], ['conditional', '조건부 승인', 'stamp-cond']].forEach(([key, label, cls]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stamp-btn ' + cls;
        btn.textContent = '[' + label + ']';
        btn.addEventListener('click', () => decideApproval(a.id, key));
        row.appendChild(btn);
      });
      li.appendChild(row);
    } else {
      const stamp = document.createElement('span');
      stamp.className = 'appr-stamp st-' + a.status;
      stamp.textContent = st.stamp;
      if (justStamped[a.id]) {
        li.classList.add('is-slam');
        stamp.classList.add('is-slam');
        setTimeout(() => { delete justStamped[a.id]; }, 800);
      }
      const row = document.createElement('div');
      row.className = 'appr-stamps';
      row.appendChild(stamp);
      li.appendChild(row);
    }
    return li;
  }

  function renderApprovals() {
    if (!apprList) return;
    const items = apprItems();
    const pending = items.filter((a) => a.status === 'pending').length;
    if (apprMeta) apprMeta.textContent = `대기 ${pending}건 · 전체 ${items.length}건`;
    if (apprTabCount) apprTabCount.textContent = String(pending);
    if (apprEmpty) apprEmpty.hidden = items.length > 0;
    const sig = items.map((a) => [a.id, a.status, a.item, a.reason, a.amount, a.note, a.by, a.updatedAt].join(':')).join('|');
    if (sig === apprSig) return;
    apprSig = sig;
    const scrollTop = apprList.scrollTop;
    apprList.textContent = '';
    items.forEach((a) => apprList.appendChild(apprRow(a)));
    apprList.scrollTop = scrollTop;
  }

  function addApproval(item, reason, by, amount, note) {
    const clean = String(item || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean) return null;
    const id = newId('ap');
    const now = Date.now();
    const amt = Number(amount);
    const entry = {
      id, item: clean,
      reason: String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      by: PEOPLE.indexOf(by) >= 0 ? by : '지윤',
      amount: amt > 0 ? Math.min(9999999, Math.round(amt)) : 0,
      note: String(note || '').replace(/\s+/g, ' ').trim().slice(0, 40),
      status: 'pending', decidedAt: 0, createdAt: now, updatedAt: now,
    };
    state.approvals[id] = entry;
    store.pendingAppr.add(id);
    apprSig = null;
    renderApprovals();
    write('PUT', `approvals/${id}.json`, entry).then((ok) => {
      if (ok) { store.pendingAppr.delete(id); pollSoon(300); }
    });
    return entry;
  }

  function decideApproval(id, status) {
    const a = state.approvals[id];
    if (!a || !APPR_STATUS[status] || status === 'pending') return;
    const now = Date.now();
    const patch = { status, decidedAt: now, updatedAt: now };
    Object.assign(a, patch);
    justStamped[id] = true;
    apprSig = null;
    renderApprovals();
    write('PATCH', `approvals/${id}.json`, patch).then((ok) => { if (ok) pollSoon(300); });
    logEvent(`결재: "${shortText(a.item, 18)}" ${APPR_STATUS[status].label}`);
    say(chars[state.acting], APPR_STATUS[status].label + ' 도장 찍었어요!', 2800);
  }

  function deleteApproval(id) {
    const a = state.approvals[id];
    if (!a) return;
    delete state.approvals[id];
    store.pendingAppr.delete(id);
    apprSig = null;
    renderApprovals();
    write('DELETE', `approvals/${id}.json`).then((ok) => { if (ok) pollSoon(300); });
  }

  if (apprForm) {
    apprForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      const item = apprItem.value.trim();
      if (!item) { apprItem.focus(); return; }
      addApproval(item, apprReason.value, apprBy.value, apprAmount.value, apprNote.value);
      apprItem.value = '';
      apprReason.value = '';
      apprAmount.value = '';
      apprNote.value = '';
      apprItem.focus();
      say(chars[state.acting], '기안 올렸어요. 도장은 상대방 몫!', 2800);
    });
  }

  /* ── 📜 우리 집 헌법 ───────────────────────────── */
  let lawSig = null;

  function applyRemoteLaw(remote) {
    const next = {};
    if (remote && typeof remote === 'object') {
      Object.keys(remote).forEach((k) => {
        const l = remote[k];
        if (!l || typeof l.text !== 'string' || !l.text.trim()) return;
        next[k] = {
          id: k,
          text: l.text.trim().slice(0, 120),
          pinned: !!l.pinned,
          by: typeof l.by === 'string' ? l.by : '',
          createdAt: Number(l.createdAt) || 0,
          updatedAt: Number(l.updatedAt) || 0,
        };
      });
    }
    store.pendingLaw.forEach((id) => { if (next[id]) store.pendingLaw.delete(id); });
    store.pendingLaw.forEach((id) => { if (!next[id] && state.law[id]) next[id] = state.law[id]; });
    state.law = next;
    renderLaw();
  }

  function lawItems() {
    return Object.values(state.law)
      .filter((l) => l && l.text)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function lawRow(l, index) {
    const li = document.createElement('li');
    li.className = 'law-item' + (l.pinned ? ' is-pinned' : '');
    li.dataset.id = l.id;

    const no = document.createElement('span');
    no.className = 'law-no';
    no.textContent = '제' + (index + 1) + '조';

    const body = document.createElement('div');
    body.className = 'law-body';
    const text = document.createElement('p');
    text.className = 'law-text';
    text.textContent = l.text;
    if (l.pinned) {
      const pin = document.createElement('span');
      pin.className = 'law-pin';
      pin.textContent = '📌 박제';
      text.appendChild(pin);
    }
    const meta = document.createElement('div');
    meta.className = 'law-meta';
    meta.textContent = (l.by ? l.by + ' · ' : '') + stampOf(l.createdAt || l.updatedAt);
    body.append(text, meta);

    const actions = document.createElement('div');
    actions.className = 'law-actions';
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'law-pin-btn' + (l.pinned ? ' is-on' : '');
    pinBtn.textContent = l.pinned ? '박제 해제' : '박제';
    pinBtn.addEventListener('click', () => toggleLawPin(l.id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'law-del';
    del.setAttribute('aria-label', '조항 삭제');
    del.textContent = '✕';
    del.addEventListener('click', () => deleteLaw(l.id));
    actions.append(pinBtn, del);

    li.append(no, body, actions);
    return li;
  }

  function renderLaw() {
    if (!lawList) return;
    const items = lawItems();
    if (lawMeta) lawMeta.textContent = items.length + '조';
    if (lawTabCount) lawTabCount.textContent = String(items.length);
    if (lawEmpty) lawEmpty.hidden = items.length > 0;
    const sig = items.map((l) => [l.id, l.text, l.pinned ? 1 : 0, l.by, l.updatedAt].join(':')).join('|');
    if (sig === lawSig) return;
    lawSig = sig;
    const scrollTop = lawList.scrollTop;
    lawList.textContent = '';
    items.forEach((l, i) => lawList.appendChild(lawRow(l, i)));
    lawList.scrollTop = scrollTop;
  }

  function addLaw(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!clean) return null;
    const id = newId('law');
    const now = Date.now();
    const item = { id, text: clean, pinned: false, by: '', createdAt: now, updatedAt: now };
    state.law[id] = item;
    store.pendingLaw.add(id);
    lawSig = null;
    renderLaw();
    write('PUT', `constitution/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingLaw.delete(id); pollSoon(300); }
    });
    if (lawFromCase) {
      const cid = lawFromCase;
      lawFromCase = null;
      const c = state.court[cid];
      if (c) {
        c.lawSaved = true;
        courtSig = null;
        renderCourt();
        write('PATCH', `court/${cid}.json`, { lawSaved: true, updatedAt: now })
          .then((ok) => { if (ok) pollSoon(300); });
      }
    }
    return item;
  }

  function toggleLawPin(id) {
    const l = state.law[id];
    if (!l) return;
    l.pinned = !l.pinned;
    l.updatedAt = Date.now();
    lawSig = null;
    renderLaw();
    write('PATCH', `constitution/${id}.json`, { pinned: l.pinned, updatedAt: l.updatedAt })
      .then((ok) => { if (ok) pollSoon(300); });
    say(chars[state.acting], l.pinned ? '조항을 박제했어요. 이제 안 바뀌어요!' : '박제를 풀었어요.', 2600);
  }

  function deleteLaw(id) {
    const l = state.law[id];
    if (!l) return;
    delete state.law[id];
    store.pendingLaw.delete(id);
    lawSig = null;
    renderLaw();
    write('DELETE', `constitution/${id}.json`).then((ok) => { if (ok) pollSoon(300); });
  }

  if (lawForm) {
    lawForm.addEventListener('submit', (evt) => {
      evt.preventDefault();
      if (!lawText.value.trim()) { lawText.focus(); return; }
      const item = addLaw(lawText.value);
      lawText.value = '';
      lawText.focus();
      if (item) say(chars[state.acting], '헌법에 한 조항 추가했어요.', 2600);
    });
  }

  /* ── 실시간 톡 ────────────────────────────────── */
  let chatSig = '';
  function renderChat(forceBottom = false) {
    const items = Object.values(state.chat)
      .filter((m) => m && typeof m.text === 'string')
      .sort((a, b) => (a.at || 0) - (b.at || 0))
      .slice(-80);
    const sig = items.map((m) => m.id).join('|');
    if (sig === chatSig && !forceBottom) return;
    chatSig = sig;

    const nearBottom = forceBottom || (chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 48);
    chatList.textContent = '';
    const frag = document.createDocumentFragment();

    items.forEach((m) => {
      const meta = CHAR_META[m.who] || CHAR_META.honey;
      const row = document.createElement('div');

      if (m.kind === 'log') {
        row.className = 'chat-item is-log';
        const time = document.createElement('span');
        time.className = 'chat-time';
        time.textContent = clockOf(m.at);
        const logText = document.createElement('span');
        logText.className = 'chat-log-text';
        logText.textContent = m.text;
        row.append(time, logText);
      } else {
        row.className = 'chat-item' + (m.who === state.acting ? ' is-mine' : '');
        const av = document.createElement('span');
        av.className = 'chat-avatar tone-' + meta.tone;
        av.setAttribute('aria-hidden', 'true');
        av.textContent = meta.glyph;

        const body = document.createElement('div');
        body.className = 'chat-body';
        const metaRow = document.createElement('div');
        metaRow.className = 'chat-meta';
        const name = document.createElement('b');
        name.className = 'chat-name';
        name.textContent = meta.name;
        const time = document.createElement('span');
        time.className = 'chat-time';
        time.textContent = clockOf(m.at);
        metaRow.append(name, time);
        const text = document.createElement('div');
        text.className = 'chat-text';
        text.textContent = m.text;
        body.append(metaRow, text);
        row.append(av, body);
      }
      frag.appendChild(row);
    });

    chatList.appendChild(frag);
    chatEmpty.hidden = items.length > 0;
    chatCount.textContent = items.length + '개';
    chatTabCount.textContent = String(items.length);
    if (nearBottom) chatList.scrollTop = chatList.scrollHeight;
  }

  function logEvent(text, silent = false) {
    if (silent) return;
    const id = newId('l');
    const item = { id, who: state.acting, kind: 'log', text, at: Date.now() };
    state.chat[id] = item;
    store.pendingChat.add(id);
    renderChat(true);
    write('PUT', `chat/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingChat.delete(id); pollSoon(400); }
    });
  }

  function sendChat(text) {
    const id = newId('c');
    const item = { id, who: state.acting, kind: 'chat', text, at: Date.now() };
    state.chat[id] = item;
    store.pendingChat.add(id);
    renderChat(true);
    write('PUT', `chat/${id}.json`, item).then((ok) => {
      if (ok) { store.pendingChat.delete(id); pollSoon(300); }
    });
    say(chars[state.acting], '톡 남겼어요!', 1800);
  }

  chatForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';
    sendChat(text);
  });

  /* ── 멤버 패널 렌더 ───────────────────────────── */
  function renderMemberRow(ch) {
    const roleEl = $('role-' + ch.id);
    const dotEl = $('dot-' + ch.id);
    if (!roleEl || !dotEl) return;
    const mode = MODES[ch.mode] || MODES.idle;
    const roomName = mode.room >= 0 ? ROOMS[mode.room].title : '복도';
    roleEl.textContent = `${mode.label} · ${roomName} · ${relTime(ch.updatedAt)}`;
    dotEl.style.background = mode.color;
    dotEl.style.boxShadow = `0 0 0 3px ${hexA(mode.color, 0.18)}`;
  }
  function renderMembers() {
    ORDER.forEach((id) => renderMemberRow(chars[id]));
  }

  /* ── 상태 표시 ────────────────────────────────── */
  function updateStatusUI() {
    const badge = $('liveBadge');
    const text = $('liveText');
    if (badge && text) {
      badge.classList.toggle('is-off', !net.online);
      text.textContent = net.online ? '합동 비서실 연결' : (net.status === 'connecting' ? '연결 중…' : '오프라인 저장');
    }
    const tag = $('storageTag');
    if (tag) tag.textContent = net.online ? '실시간 DB 연결됨' : 'localStorage 모드';

    const pill = $('dbPill');
    if (pill) {
      pill.textContent = net.online ? '연결됨' : (net.status === 'connecting' ? '확인 중' : '오프라인');
      pill.className = 'pill ' + (net.online ? 'pill-now' : (net.status === 'connecting' ? 'pill-wait' : 'pill-off'));
    }
    const dbState = $('dbStateText');
    if (dbState) dbState.textContent = net.online ? '실시간 합동 비서실 연결됨' : '연결 대기 중 (오프라인 저장)';
    const dbSync = $('dbSyncText');
    if (dbSync) {
      dbSync.textContent = net.lastSync
        ? `마지막 동기화 ${new Date(net.lastSync).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
        : (net.error ? `오류: ${net.error}` : '아직 동기화 전');
    }
  }

  /* ── 모달 / 탭 / 설정 ─────────────────────────── */
  function openModal() {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    updateStatusUI();
  }
  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
  $('settingsBtn').addEventListener('click', openModal);
  $('settingsBtn2').addEventListener('click', openModal);
  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape' && !modal.hidden) closeModal();
  });

  $('resetBtn').addEventListener('click', () => {
    try { localStorage.removeItem(CACHE_KEY); localStorage.removeItem(QUEUE_KEY); } catch (_) {}
    store.queue = [];
    store.pendingTodos.clear();
    store.pendingChat.clear();
    store.pendingShopping.clear();
    store.pendingMenu.clear();
    store.pendingCourt.clear();
    store.pendingAppr.clear();
    store.pendingLaw.clear();
    state.todos = {};
    state.chat = {};
    state.shopping = {};
    state.menu = { list: {}, last: null };
    state.dday = null;
    state.pet = { intimacy: 0, feed: 0, pet: 0, play: 0, updatedAt: 0, by: '' };
    state.court = {};
    state.approvals = {};
    state.law = {};
    todoSig = ''; chatSig = ''; shopSig = ''; menuSig = ''; ddaySig = '';
    courtSig = null; apprSig = null; lawSig = null;
    renderTodos();
    renderChat(true);
    renderShopping();
    renderMenu();
    renderDday();
    renderPet();
    renderCourt();
    renderApprovals();
    renderLaw();
    closeModal();
    say(chars[state.acting], '캐시를 비웠어요. 실시간 DB에서 다시 불러올게요.', 3200);
    poll();
  });

  $('syncNow').addEventListener('click', () => {
    poll();
    say(chars[state.acting], '최신 상태를 다시 불러올게요.', 2000);
  });

  const tabs = [...document.querySelectorAll('.tab')];
  const panes = {
    board: $('tab-board'),
    shopping: $('tab-shopping'),
    court: $('tab-court'),
    approvals: $('tab-approvals'),
    law: $('tab-law'),
    team: $('tab-team'),
    chat: $('tab-chat'),
  };

  function switchTab(name) {
    if (!panes[name]) name = 'board';
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.classList.toggle('is-on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Object.entries(panes).forEach(([key, pane]) => {
      const on = key === name;
      pane.classList.toggle('is-on', on);
      pane.hidden = !on;
    });
    if (name === 'chat') renderChat(true);
    if (name === 'shopping') renderShopping();
    if (name === 'court') renderCourt();
    if (name === 'approvals') renderApprovals();
    if (name === 'law') renderLaw();
    const onTab = document.querySelector('.tab.is-on');
    if (onTab && onTab.scrollIntoView) onTab.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  /* ── 캐시 즉시 그리기 ─────────────────────────── */
  function applyCache() {
    const cached = loadJSON(CACHE_KEY, null);
    if (!cached) return;
    ORDER.forEach((id) => {
      const m = cached.members && cached.members[id];
      if (m && MODES[m.mode]) {
        const ch = chars[id];
        ch.mode = m.mode;
        ch.updatedAt = Number(m.updatedAt) || 0;
        placeAt(ch, MODES[m.mode].room);
        renderMemberRow(ch);
      }
    });
    if (cached.todos) applyRemoteTodos(cached.todos);
    if (cached.chat) applyRemoteChat(cached.chat);
    if (cached.shopping) applyRemoteShopping(cached.shopping);
    if (cached.menu) applyRemoteMenu(cached.menu);
    if (cached.dday) applyRemoteDday(cached.dday);
    if (cached.pet) applyRemotePet(cached.pet);
    if (cached.court) applyRemoteCourt(cached.court);
    if (cached.approvals) applyRemoteApprovals(cached.approvals);
    if (cached.law) applyRemoteLaw(cached.law);
    syncModeUI();
  }

  /* ── 시작 ─────────────────────────────────────── */
  function init() {
    state.acting = loadJSON(ACT_KEY, 'honey');
    if (!chars[state.acting]) state.acting = 'honey';

    applyCache();
    selectActing(state.acting, { silent: true });
    renderMembers();
    renderShopChips();
    renderMenu();
    renderDday();
    renderTodos();
    renderShopping();
    renderChat(true);
    renderPet();
    renderCourt();
    renderApprovals();
    renderLaw();
    applyNightUI();
    updateStatusUI();

    say(chars.honey, '합동 비서실에 오신 걸 환영해요!', 5200);
    setTimeout(() => say(chars.kkuldaeji, '꿀대지도 왔어요. 잘 부탁해요!', 5200), 2200);

    requestAnimationFrame((t) => { last = t; loop(t); });

    poll();
    setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    setInterval(() => {
      if (net.online) { renderMembers(); renderDday(); }
      applyNightUI();
    }, 30000);
  }

  init();
})();
