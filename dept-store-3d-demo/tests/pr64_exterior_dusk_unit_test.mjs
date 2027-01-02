/* PR #64 — '1번' 황혼 명품 외관 리뉴얼(석재 아치형 파사드 · 블랙 아치 유리창 · 황동 캐노피/다운라이트/3연 회전문 · 석재 광장 · 황혼 하늘) 단위 검증 (2027-01-03)
   실행: node --test dept-store-3d-demo/tests/pr64_exterior_dusk_unit_test.mjs

   A. 외관 모듈(exterior_dusk.js) — 겉피복 전용(콜라이더 0 · 문 개구부/하역장/서쪽 스트립 보존) · 아치창 20(2F 5 + 3F~5F 15) · 필라스터 축이 기존 piers 와 일치 · 60fps 저부하(그림자 캐스터 0 · 점광 2개 · 텍스처 캐시)
   B. sky / 광장 / 시간대 발광 — game.js applySkyTime → W.setExteriorDusk · 하늘 toneMapped:false 블루 아워 · 광장 = 석재 타일(plazaStoneTex) + 데크 3조각 · 새 하늘 그라데이션 지평선 y=H/2
   C. PR #64 스티어링(서쪽 스트립) — signPlane 0개 · 문틀/문짝 0개 · svc-office · svc-w1~w4 개구부/좌표 100% 보존
   D. 절대 보존 — F1_WEST_DOORS 5곳 · LOADING_DOCK.recycler(-20.0, 22.6) · 서쪽 조경 x<-26.0 규칙(PR #65 2배 폭 반영) · buildTower 무수정
   E. 새 텍스처 8종 export · store.js buildEntrance 정리(딥그린 멀리언·옛 캐노피·2F 통유리 멀리언 0 · 자동문 6짝 유지) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const jsDir = path.join(here, '..', 'js');
const read = (f) => fs.readFileSync(path.join(jsDir, f), 'utf8');
const storeSrc = read('store.js');
const gameSrc = read('game.js');
const shopSrc = read('shop_in_shop.js');
const duskSrc = read('exterior_dusk.js');
const texSrc = read('textures.js');
const duskCode = duskSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const shopCode = shopSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const stripFn = shopCode.slice(shopCode.indexOf('export function buildServiceStrip1F'), shopCode.indexOf('export function buildRest2FPlinth'));
const Layout = await import(url.pathToFileURL(path.join(jsDir, 'layout.js')).href);
const { L, F1_WEST_DOORS, F1_SERVICE_STRIP: S, F1_WAREHOUSE_WALLS, LOADING_DOCK, ELEV_OPEN, REST_BLOCKS } = Layout;

const num = (re) => { const m = duskSrc.match(re); return m ? Number(m[1]) : null; };

/* ================= A. 외관 모듈 ================= */
test('A1. exterior_dusk.js — buildExteriorDusk export · store.js 가 buildTower 뒤에 1회 호출', () => {
  assert.match(duskSrc, /export function buildExteriorDusk\(scene, W\)/);
  assert.match(storeSrc, /import \{ buildExteriorDusk \} from '\.\/exterior_dusk\.js';/);
  const iTower = storeSrc.indexOf('buildTower(scene, W, M);');
  const iDusk = storeSrc.indexOf('buildExteriorDusk(scene, W, M);');
  assert.ok(iTower > 0 && iDusk > iTower, 'buildTower → buildExteriorDusk 순서');
  assert.ok(storeSrc.slice(iDusk).indexOf('buildSaleBanners(scene, W, M);') > 0);
});

test('A2. 겉피복 전용 — 새 콜라이더 0 · 경로/충돌 로직 무수정(외관은 시각 피복만)', () => {
  assert.doesNotMatch(duskCode, /addCollider/, '외관 모듈은 콜라이더를 만들지 않는다');
  assert.doesNotMatch(duskCode, /\.colliders|pathfind|navDirty/, '내비·콜라이더 배열 접근 0');
  assert.doesNotMatch(duskCode, /M\.wall\b/, '기존 벽 재질 덮어쓰기 없음');
});

test('A3. 아치창 20개 — 2F 5 + 3F~5F 15 · 5개 열/필라스터 축이 기존 3F~5F 창 개구부(중심)와 일치', () => {
  const mCols = duskSrc.match(/export const DUSK_COLS = Object\.freeze\(\[([^\]]+)\]\)/);
  const mPiers = duskSrc.match(/export const DUSK_PIERS = Object\.freeze\(\[([^\]]+)\]\)/);
  assert.ok(mCols && mPiers, 'DUSK_COLS · DUSK_PIERS export');
  const cols = mCols[1].split(',').map((v) => Number(v.trim()));
  const piers = mPiers[1].split(',').map((v) => Number(v.trim()));
  assert.deepEqual(cols, [-13.475, -6.70, 0, 6.70, 13.475]);
  assert.deepEqual(piers, [-16.9, -10.05, -3.35, 3.35, 10.05, 16.9]);   // floors.js pierXs 와 동일
  // 열 중심 = 양옆 필라스터 중심의 평균(대칭)
  assert.equal((piers[0] + piers[1]) / 2, cols[0]);
  assert.equal((piers[1] + piers[2]) / 2, cols[1]);
  assert.equal(cols[2], 0);
  // 2F 5개 루프 · 3F~5F 3층 × 5개 루프(바깥 + 실내 쪽)
  assert.match(duskSrc, /const FLY = \[7\.75, 11\.5, 15\.25\];/);
  assert.equal((duskSrc.match(/addWin\(/g) || []).length >= 4, true);
  assert.match(duskSrc, /for \(let f = 0; f < 3; f\+\+\) \{\s*for \(let i = 0; i < 5; i\+\+\) \{/);
  assert.match(duskSrc, /arches: 20/);
  // 2F/3F~5F 스킨 평면이 기존 창 밴드를 완전히 덮는 크기인지(높이·z)
  const ZF = L.floor.z2 + 0.31, ZU = L.floor.z2 + 1.16;
  assert.match(duskSrc, new RegExp(`const ZF = F\\.z2 \\+ 0\\.31;`));
  assert.match(duskSrc, new RegExp(`const ZU = F\\.z2 \\+ 1\\.16;`));
  assert.ok(ZF > L.floor.z2 + 0.3 && ZF < L.floor.z2 + 0.32, 'ZF = 남벽 바깥면(20.55) 앞 1cm');
  assert.ok(ZU > 21.37 && ZU < 21.43, 'ZU = 3F~5F 남벽(21.39) 앞');
});

test('A4. 60fps 저부하 — 그림자 캐스터 0 · 실시간 점광 2개 · 아치창 텍스처/재질 캐시(20+20 → 8) · 외관 메시 상한', () => {
  assert.doesNotMatch(duskCode, /castShadow = true/, '외관 메시는 그림자를 만들지 않는다');
  assert.equal((duskCode.match(/new THREE\.PointLight\(/g) || []).length, 1, 'PointLight 생성은 루프 1곳뿐(좌우 2개)');
  assert.match(duskCode, /for \(const lx of \[-3\.4, 3\.4\]\) \{[\s\S]{0,120}new THREE\.PointLight\(0xffd6a2, 15, 12, 2\)/);
  assert.doesNotMatch(duskCode, /new THREE\.SpotLight\(|new THREE\.ShadowMaterial\(/);
  // 아치창은 archMat 캐시로 — variant 4종 × 크기 2종 = 재질 8개
  assert.match(duskCode, /const archTexCache = new Map\(\), archMatCache = new Map\(\);/);
  assert.match(duskCode, /if \(!archMatCache\.has\(k\)\)/);
  assert.equal((duskCode.match(/TEX\.archWindowTex\(/g) || []).length, 1, 'archWindowTex 호출은 캐시 안 1곳뿐');
  // 외관 그룹 메시 수 상한(필라스터·처마·난간·창 포함 230 이하)
  const boxCalls = (duskCode.match(/\bbox\(/g) || []).length;
  assert.ok(boxCalls < 120, `box() 호출 ${boxCalls} < 120`);
});

/* ================= B. 하늘 · 광장 · 시간대 발광 ================= */
test('B1. applySkyTime — 황혼(18.2~19.6h) 블루 아워 + W.setExteriorDusk(낮 0.12 → 노을 0.6 → 황혼·밤 1)', () => {
  assert.match(gameSrc, /if \(W\.setExteriorDusk\) W\.setExteriorDusk\(h >= 18\.2 \? 1 : h >= 16\.2 \? 0\.6 : 0\.12\);/);
  assert.match(gameSrc, /else if \(h < 19\.6\) \{ bg = 0x3f5276; fog = 0x4a5876; sunC = 0xffb27e; sunI = 0\.55; tint = 0xe4e9f4; duskMap = true; \}/);
  assert.equal(/bg = 0x6a5566/.test(gameSrc), false, '옛 회색 자주빛 황혼 색 제거');
  // 하늘 구체는 톤매핑 밖(toneMapped:false) — 원화의 블루 아워 색을 그대로
  assert.match(storeSrc, /new THREE\.MeshBasicMaterial\(\{ map: TEX\.skyTex\(true\), color: 0xbfd8f0, side: THREE\.BackSide, fog: false, toneMapped: false \}\)/);
  // skyTex(dusk) — 지평선 살구빛이 캔버스 정확히 중간(y=H/2)에 온다(하늘 구체에서 보이는 부분은 위쪽 절반)
  assert.match(texSrc, /g\.addColorStop\(0, '#1a2a48'\); g\.addColorStop\(0\.16, '#2b4268'\); g\.addColorStop\(0\.32, '#46618a'\);/);
  assert.match(texSrc, /g\.addColorStop\(0\.44, '#7c90ac'\); g\.addColorStop\(0\.50, '#c9a590'\); g\.addColorStop\(0\.56, '#dcb493'\);/);
});

test('B2. 석재 타일 광장 — plazaStoneTex · 데크 3조각(pave)도 같은 석재 타일 · 세계 크기 UV(4.8m) · setExteriorDusk 가 광장 발광 조절', () => {
  assert.match(storeSrc, /const plazaTex = TEX\.plazaStoneTex\(\);/);
  assert.match(storeSrc, /new THREE\.MeshStandardMaterial\(\{ map: plazaTex, emissiveMap: plazaTex, color: 0xffffff, roughness: 0\.86, metalness: 0\.02, emissive: 0xffffff, emissiveIntensity: 0\.5 \}\)/);
  assert.match(storeSrc, /planeHole\(320, L\.parking\.roadZ - L\.floor\.z2, 0, plazaMid, -0\.03, plazaMat, HOLE, 0, 4\.8\);/);
  assert.match(storeSrc, /const mkPaveMat = \(w, d, tint = 0xf4eee2\) => \{/);
  assert.equal((storeSrc.match(/mkPaveMat\(/g) || []).length, 3, '데크 3조각(좌·우·중앙 보행로)에 각각 적용');
  assert.match(duskSrc, /for \(const pm of \(W\.plazaMats \|\| \[W\.plazaMat\]\)\) if \(pm\) pm\.emissiveIntensity = 0\.06 \+ 0\.50 \* k;/);
  // 기존 광장 단색( sidewalkTex + 0x8a8478 ) 잔존 0
  assert.equal(/new THREE\.MeshBasicMaterial\(\{ map: TEX\.sidewalkTex\(\), color: 0x8a8478 \}\)/.test(storeSrc), false);
});

test('B3. setExteriorDusk — level 0~1 클램프 · 석재/아치창/글로우/광장 4계열 조절 · W.exteriorDusk 노출', () => {
  assert.match(duskSrc, /W\.setExteriorDusk = \(level\) => \{/);
  assert.match(duskSrc, /const k = Math\.max\(0, Math\.min\(1, Number\(level\) \|\| 0\)\);/);
  assert.match(duskSrc, /for \(const m of stoneMats\) m\.emissiveIntensity = 0\.05 \+ 0\.20 \* k;/);
  assert.match(duskSrc, /for \(const w of winMats\) w\.mat\.emissiveIntensity = w\.stone \? \(0\.04 \+ 0\.16 \* k\) : \(0\.5 \+ 0\.72 \* k\);/);
  assert.match(duskSrc, /for \(const gm of glowMats\) gm\.mat\.opacity = gm\.base \* \(0\.18 \+ 0\.95 \* k\);/);
  assert.match(duskSrc, /W\.exteriorDusk = \{ group: g, level: 0\.5, arches: 20, columns: DUSK_COLS, piers: DUSK_PIERS, stoneMats, winMats, glowMats \};/);
});

/* ================= C. PR #64 스티어링 — 서쪽 스트립 ================= */
test('C1. 서쪽 스트립 — signPlane 0개(관리실·직원실·창고·외부 간판 전부 제거) · 코드 문자열에 관리실/직원실/창고 0', () => {
  assert.ok(stripFn.length > 400, 'buildServiceStrip1F 추출');
  assert.equal((stripFn.match(/signPlane\(/g) || []).length, 0, '스트립 signPlane 0');
  assert.doesNotMatch(stripFn, /관리실|직원실|창고|SERVICE & STAFF|1F SERVICE|보관 창고/);
  assert.equal(/SERVICE & STAFF/.test(shopSrc), false, '외부 간판 상수 제거');
  // roomByZ·isOffice 같은 사인 조립용 헬퍼 잔재 0
  assert.doesNotMatch(stripFn, /roomByZ|isOffice|isWarehouse/);
});

test('C2. 서쪽 스트립 문 — svc-office · svc-w1~w4 문틀/문짝 0 (황동·나무 프레임 코드 0 · 직각 개구부만)', () => {
  assert.doesNotMatch(stripFn, /F1_WEST_DOORS/, '홀 쪽 문틀·간판 루프 제거');
  assert.doesNotMatch(stripFn, /-17\.55| -17\.85/, '서벽 문틀 x 좌표 코드 0');
  assert.doesNotMatch(stripFn, /M\.brass, sx, \(dh \+ 0\.05\) \/ 2, zd/);
  assert.equal((stripFn.match(/M\.brass(?!Dim)/g) || []).length, 2, '외벽·남벽 황동 리빌 2줄만 유지(문틀 아님)');
  // 문 개구부 자체는 store.js 셸 외벽이 F1_WEST_DOORS 로 뚫는다(보존)
  assert.match(storeSrc, /\.\.\.F1_WEST_DOORS\.map\(\(d\) => \(\{ z1: d\.z1, z2: d\.z2, y1: 0, y2: d\.h \}\)\)/);
  assert.match(storeSrc, /for \(const d of \[\.\.\.F1_WEST_DOORS\]\.sort\(\(a, b\) => a\.z1 - b\.z1\)\) \{/);
});

/* ================= D. 절대 보존 (PR #65 병합 반영: 서쪽 스트립 2배 폭 7.90m · 6.75m 칸 경계 · 조경 x<-26.0) ================= */
test('D1. F1_WEST_DOORS 5곳 좌표 — PR #65 6.75m 칸 경계 기준 재배치 · 개구부 폭·높이 그대로', () => {
  assert.deepEqual(F1_WEST_DOORS.map((d) => d.id), ['svc-w4', 'svc-w3', 'svc-w2', 'svc-w1', 'svc-office']);
  assert.deepEqual(F1_WEST_DOORS.map((d) => [d.z1, d.z2, d.h]), [
    [-13.40, -12.41, 2.30], [-6.55, -5.45, 2.30], [0.20, 1.30, 2.30], [6.95, 8.05, 2.30], [15.40, 16.50, 2.40],
  ]);
});

test('D2. 하역장 — LOADING_DOCK.recycler(-20.0, 22.6) · walk(-21.3~-8.8, 20.45~24.4) 불변 · 서쪽 조경 x<-26.0 규칙 유지(PR #65)', () => {
  assert.equal(LOADING_DOCK.recycler.x, -20.0); assert.equal(LOADING_DOCK.recycler.z, 22.6);
  assert.deepEqual({ ...LOADING_DOCK.walk }, { x1: -21.3, x2: -8.8, z1: 20.45, z2: 24.4 });
  assert.match(storeSrc, /const wx = sx < 0 \? -27\.8 : 26\.6;/);
  assert.match(storeSrc, /const inner = sx < 0 \? -26\.35 : 25\.1;/);
  assert.match(storeSrc, /const bolX = sx < 0 \? -26\.55 : 25\.0;/);
  // 외관 모듈은 하역장/광장 소품 위에 아무것도 두지 않는다(하역장 좌표 참조 0)
  assert.doesNotMatch(duskCode, /LOADING_DOCK|recycler/);
});

test('D3. 서쪽 스트립 구조·창고 해금형 경계 벽 4장 — PR #65 6.75m 칸 경계·2배 폭(7.90m) · 조경·스킨이 1F 서벽 문 개구부를 덮지 않음', () => {
  assert.deepEqual(F1_WAREHOUSE_WALLS.map((w) => w.z), [-13.50, -6.75, 0.00, 6.75]);
  assert.equal(S.x1, -25.45); assert.equal(S.x2, -17.55); assert.equal(S.z1, -20.25); assert.equal(S.z2, 18.00);
  // 서측 스킨은 1F(z −20.25~18.0)에 깔지 않는다 — 남은 조각 z 18.0~20.56 만 석재(문 개구부 보존)
  assert.match(duskSrc, /stonePlane\(2\.56, F\.h1, XW, F\.h1 \/ 2, 18\.0 \+ 1\.28, -Math\.PI \/ 2\);/);
  // 서측 아치창 패널은 2F(4.0) 이상에서만 — 1F 서비스 스트립 위를 침범하지 않는다
  const westCalls = duskSrc.slice(duskSrc.indexOf('서측(west)'));
  assert.doesNotMatch(westCalls, /sidePanel\(-1, [^)]*, 0, F\.h1/);
  // 충돌 판정: 새 스킨·필라스터·아치창은 모두 1F 벽/문 개구부 밖(서측 z 18.0~20.56 조각 제외, 정면은 남벽 z≥20.56)
  assert.match(duskSrc, /const ZF = F\.z2 \+ 0\.31;/);
  assert.ok(F1_WEST_DOORS.every((d) => d.z2 <= 17.0), '모든 서벽 문이 z 17.0 이하 — 서측 스킨(18.0~)과 분리');
});

test('D4. ELV 카 통행 구간(서측 ELEV_OPEN) 제외 · 2F·3F~5F 화장실 블록(REST_BLOCKS) 자리 비움', () => {
  assert.match(duskSrc, /const ez1 = ELEV_OPEN\.z1 - 0\.12, ez2 = ELEV_OPEN\.z2 \+ 0\.12;/);
  assert.ok(ELEV_OPEN.z1 < -3.4 && ELEV_OPEN.z2 > -1.6);
  assert.match(duskSrc, /const rb2 = REST_BLOCKS\['2F'\], rb3 = REST_BLOCKS\['3F'\], rb4 = REST_BLOCKS\['4F'\], rb5 = REST_BLOCKS\['5F'\];/);
  assert.ok(REST_BLOCKS['2F'].z1 > -9 && REST_BLOCKS['2F'].az2 < 0);
});

/* ================= E. 새 텍스처 · buildEntrance 정리 ================= */
test('E1. textures.js — 새 텍스처 8종 export', () => {
  for (const fn of ['limestoneTex', 'plazaStoneTex', 'balustradeTex', 'uplightTex', 'showWindowFrameTex', 'archWindowTex', 'revolvingDoorTex', 'sideFacadeTex']) {
    assert.match(texSrc, new RegExp(`export function ${fn}\\(`), fn);
  }
  // 아치창은 알파 컷아웃(아치 바깥 투명) · 검정 프레임 · 황금빛 실내
  assert.match(texSrc, /x\.clearRect\(0, 0, W, H\);\s*\n\s*const rnd = R\(101 \+ variant \* 37\);/);
  assert.match(texSrc, /x\.lineWidth = Math\.max\(4, W \* 0\.036\); x\.strokeStyle = '#111216'; x\.stroke\(\);/);
});

test('E2. buildEntrance 정리 — 옛 딥그린 멀리언/검은 캐노피/2F 통유리 황동 멀리언 0 · 자동문 6짝·NOW OPEN 시트지·상호 사인 유지', () => {
  const ent = storeSrc.slice(storeSrc.indexOf('function buildEntrance('), storeSrc.indexOf('/* ================= 화장실 ================= */'));
  assert.ok(ent.length > 1000, 'buildEntrance 추출');
  assert.equal((ent.match(/M\.deepGreen/g) || []).length, 0, '딥그린 프레임 제거(블랙 스틸)');
  assert.ok((ent.match(/M\.black/g) || []).length >= 5, '자동문 블랙 스틸 프레임');
  assert.equal(/F\.z2 \+ 1\.15/.test(ent), false, '옛 캐노피(addBox 9.6×1.7 @ +1.15) 제거');
  assert.equal(/for \(const \[x1, x2\] of \[\[F\.x1, F\.x2\]\]\) \{/.test(ent), false, '옛 2F 통유리 황동 멀리언 루프 제거');
  assert.match(ent, /const doorCenters = \[-4\.75, -2\.85, -0\.95, 0\.95, 2\.85, 4\.75\];/);
  assert.match(ent, /signTexAspect\(W\.storeName, 'DEPARTMENT STORE · 1F', 10\.4 \/ 0\.62, \{ tone: 'light', plate: true, px: TEX\.signRes\(10\.4, 0\.62\) \}\)/);
  assert.match(ent, /fascia\.position\.set\(0, 4\.30, F\.z2 \+ 0\.74\);/);
  assert.match(ent, /W\.fasciaMat = signMat\(tex, 0\.45\);/);
  // setStoreName 도 같은 비율로 갱신
  assert.match(storeSrc, /TEX\.signTexAspect\(name, 'DEPARTMENT STORE · 1F', 10\.4 \/ 0\.62, \{ tone: 'light', plate: true, px: TEX\.signRes\(10\.4, 0\.62\) \}\)/);
  // 외관 모듈이 황동 캐노피·다운라이트 8·회전문 3·엔트러블러처를 대신 짓는다
  assert.match(duskSrc, /for \(let i = 0; i < 8; i\+\+\) \{\s*\n\s*const dx = -5\.25 \+ i \* 1\.5;/);
  assert.match(duskSrc, /for \(const cxx of \[-3\.80, 0, 3\.80\]\) \{/);
  assert.match(duskSrc, /const revTex = TEX\.revolvingDoorTex\(\);/);
  assert.match(duskSrc, /box\(13\.4, 0\.62, 0\.42, stoneSoft, 0, 4\.30, ZF \+ 0\.19\);/);
});
