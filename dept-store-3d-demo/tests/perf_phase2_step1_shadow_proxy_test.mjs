/* MGD 웹 렉 2차 Step1 — 정적 그림자 대리 메시 + _shCache 버그 수정 회귀 테스트 (2027-01-01)
   · js/shadowproxy.js: 정적 캐스터 side 별 대리 메시(최대 2) · colorWrite/depthWrite false · 원본 side 유지 · raycast 비활성
   · 문·승강기·사람/NPC·차량·날씨·이동 파티션·_spAnim 그룹은 합치지 않는다
   · floors.js setFloorView: 캐시 목록을 층 전환마다 재수집(부스 이동 후 누락 버그 수정) + 대리 메시 prepare/refresh 연결
   · game.js: pruneShadowCasters 뒤 대리 메시 생성 · 그림자 갱신 직전 syncBeforeShadow
   · 구조 불변: floors/store/game 에 new THREE.Mesh 추가 0 (lighting_tone T7 정합) · new THREE.InstancedMesh 0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const jsDir = path.join(root, 'js');
const gameSrc = fs.readFileSync(path.join(jsDir, 'game.js'), 'utf8');
const floorsSrc = fs.readFileSync(path.join(jsDir, 'floors.js'), 'utf8');
const storeSrc = fs.readFileSync(path.join(jsDir, 'store.js'), 'utf8');
const proxySrc = fs.readFileSync(path.join(jsDir, 'shadowproxy.js'), 'utf8');
const THREE = await import(url.pathToFileURL(path.join(root, 'vendor', 'three.module.js')).href);
const SP = await import(url.pathToFileURL(path.join(jsDir, 'shadowproxy.js')).href);

function boxMesh({ side = THREE.FrontSide, x = 0, y = 0, z = 0, mat = null, cast = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat || new THREE.MeshStandardMaterial({ side }));
  m.position.set(x, y, z);
  m.castShadow = cast;
  return m;
}

function freshWorld() {
  const scene = new THREE.Scene();
  const W = { viewFloor: 0 };
  return { scene, W };
}

test('S1. 소스 — 대리 메시 재질(colorWrite/depthWrite false · 원본 side 유지) · raycast 비활성 · InstancedMesh 없음', () => {
  assert.match(proxySrc, /colorWrite: false, depthWrite: false, side: s\.side, fog: false, toneMapped: false/);
  assert.match(proxySrc, /\{ key: 'front', side: THREE\.FrontSide, name: 'static-shadow-proxy-front' \}/);
  assert.match(proxySrc, /\{ key: 'double', side: THREE\.DoubleSide, name: 'static-shadow-proxy-double' \}/);
  assert.equal(/new THREE\.InstancedMesh\(/.test(proxySrc), false, '대리 메시는 InstancedMesh 가 아니다');
  assert.match(proxySrc, /mesh\.raycast = \(\) => \{\};/);
  assert.match(proxySrc, /mesh\.castShadow = true;/);
  // 합치면 그림자가 달라지는 재질·메시는 제외
  assert.match(proxySrc, /if \(m\.alphaTest > 0\) return null;/);
  assert.match(proxySrc, /if \(m\.clipShadows === true && Array\.isArray\(m\.clippingPlanes\) && m\.clippingPlanes\.length\) return null;/);
  assert.match(proxySrc, /if \(mesh\.customDepthMaterial !== undefined\) return null;/);
  assert.match(proxySrc, /if \(u && \(u\.animating \|\| u\._spAnim\)\) return true;/);
});

test('S2. 소스 — floors.js setFloorView: 대리 메시 prepareView → 캐시 재수집 → refresh("view") + _shCache 버그 수정', () => {
  const sv = floorsSrc.slice(floorsSrc.indexOf('W.setFloorView = (code) => {'), floorsSrc.indexOf('W.setFloorView = (code) => {') + 3200);
  assert.ok(sv.indexOf("if (W.shadowProxy) W.shadowProxy.prepareView();") > 0, 'prepareView 누락');
  assert.ok(sv.indexOf("W.shadowProxy.refresh('view')") > 0, 'refresh(view) 누락');
  assert.ok(sv.indexOf('prepareView') < sv.indexOf('const lookDown'), 'prepareView 는 캐시 토글 전에');
  // 캐시 목록을 최초 1회만 만들지 않고 매 전환마다 다시 훑는다(부스 이동 후 누락 → 1F에서 2F 부스 그림자 버그)
  assert.equal(/if \(!g\.userData\._shCache\) \{/.test(sv), false, '옛 1회성 캐시 생성 잔존');
  assert.match(sv, /const list = \[\];\s*g\.traverse\(\(o\) => \{ if \(o\.isMesh\) \{ if \(o\.userData\._c0 === undefined\) o\.userData\._c0 = o\.castShadow; if \(o\.userData\._r0 === undefined\) o\.userData\._r0 = o\.receiveShadow; list\.push\(o\); \} \}\);/);
  assert.match(sv, /for \(const m of list\) \{\s*m\.castShadow = cur && m\.userData\._c0;\s*m\.receiveShadow = cur && m\.userData\._r0;\s*\}/);
});

test('S3. 소스 — game.js: pruneShadowCasters 뒤 대리 메시 설치 · 그림자 갱신 직전 syncBeforeShadow · 동적 루트 제외 목록', () => {
  const pPrune = gameSrc.indexOf('const SHADOW_CASTERS_CUT = pruneShadowCasters(scene);');
  const pCreate = gameSrc.indexOf('createShadowProxy(scene, W, { dynamicRoots: shadowDynamicRoots });');
  assert.ok(pPrune > 0 && pCreate > pPrune, '대리 메시 생성은 pruneShadowCasters 뒤');
  assert.match(gameSrc, /import \{ createShadowProxy \} from '\.\/shadowproxy\.js';/);
  assert.match(gameSrc, /if \(W\.shadowProxy\) W\.shadowProxy\.syncBeforeShadow\(\);\s*renderer\.shadowMap\.needsUpdate = true;/);
  for (const pat of [/G\.customers/, /G\.walkers/, /G\.cars/, /G\.traffic/, /G\.boxes/, /G\.boothStaff/, /G\.staff\.stocker/, /W\.autoDoor/, /W\.elevator\b/, /W\.elevatorDoorSets/, /p\.moving/, /'weather-fx'/, /playerAvatar/]) {
    assert.match(gameSrc.slice(pPrune, pCreate + 60), pat, '동적 루트 누락 ' + pat);
  }
});

test('S4. 소스 — store.js: 등장 애니메이션 그룹은 _spAnim 으로 대리 메시 제외 · 파티션 이동 시작 시 재구성', () => {
  // 2027-01-02 PR #58 — 단계 장식 가구 팝업 애니메이션(_spAnim 1지점) 제거로 5→4 (가림막·장식·CCTV·팝업 4지점 유지)
  assert.ok((storeSrc.match(/_spAnim = true;/g) || []).length >= 4, '_spAnim 설정 지점');
  assert.ok((storeSrc.match(/_spAnim = false;/g) || []).length >= 4, '_spAnim 해제 지점');
  assert.match(storeSrc, /if \(W\.shadowProxy\) W\.shadowProxy\.refresh\('partition'\);/);
});

test('S5. 기능 — Front/Double 정적 캐스터만 2개 대리 메시로 합치고 원본 castShadow=false · 위치·정점 보존', () => {
  const { scene, W } = freshWorld();
  const grp = new THREE.Group(); grp.position.set(2, 0, 0); scene.add(grp);
  const a = boxMesh({ x: 1, y: 0, z: 0 }); grp.add(a);                   // world (3,0,0)
  const b = boxMesh({ side: THREE.DoubleSide, x: -2, y: 1, z: 0 }); grp.add(b);
  const alpha = boxMesh({ mat: new THREE.MeshStandardMaterial({ alphaTest: 0.5 }) }); grp.add(alpha);
  const sk = boxMesh({ x: 5 }); sk.isSkinnedMesh = true; grp.add(sk);
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 1); inst.castShadow = true; grp.add(inst);
  const mirror = boxMesh({ x: -5 }); mirror.scale.x = -1; grp.add(mirror);
  const off = boxMesh({ x: 9, cast: false }); grp.add(off);
  const api = SP.createShadowProxy(scene, W, { dynamicRoots: () => [] });
  const st = api.refresh('test');
  assert.equal(st.proxies, 2, '대리 메시 2개');
  assert.equal(st.casters, 2, '정적 캐스터 2개만 병합');
  assert.equal(st.built.front.count, 1);
  assert.equal(st.built.front.tris, 12);
  assert.equal(st.built.double.count, 1);
  const proxies = scene.children.filter((o) => o.userData && o.userData.shadowProxy);
  assert.equal(proxies.length, 2);
  const pf = proxies.find((p) => p.name === 'static-shadow-proxy-front');
  const pd = proxies.find((p) => p.name === 'static-shadow-proxy-double');
  assert.ok(pf && pd);
  assert.equal(pf.material.colorWrite, false); assert.equal(pf.material.depthWrite, false);
  assert.equal(pf.material.side, THREE.FrontSide); assert.equal(pd.material.side, THREE.DoubleSide);
  assert.equal(pf.castShadow, true); assert.equal(pf.receiveShadow, false);
  assert.equal(typeof pf.raycast, 'function'); assert.equal(pf.raycast(new THREE.Raycaster(), []), undefined);
  // 원본: 병합된 2개는 castShadow=false, 나머지는 그대로
  assert.equal(a.castShadow, false); assert.equal(b.castShadow, false);
  assert.equal(alpha.castShadow, true, 'alphaTest 컷아웃은 원본 유지');
  assert.equal(sk.castShadow, true, '스킨드 유지');
  assert.equal(inst.castShadow, true, '인스턴스드 유지');
  assert.equal(mirror.castShadow, true, '음수 스케일(반전) 유지');
  assert.equal(off.castShadow, false);
  // 지오메트리: a 의 박스 정점은 월드 (3,0,0) 중심 → bbox
  const bb = pf.geometry.boundingBox;
  assert.ok(Math.abs(bb.min.x - 2.5) < 1e-5 && Math.abs(bb.max.x - 3.5) < 1e-5, '월드 좌표 반영');
  const bd = pd.geometry.boundingBox;
  assert.ok(Math.abs(bd.min.x + 0.5) < 1e-5 && Math.abs(bd.max.x - 0.5) < 1e-5 && Math.abs(bd.min.y - 0.5) < 1e-5, '그룹 위치 반영');
  // prepareView → 원본 복원, 대리 메시 제거
  api.prepareView();
  assert.equal(scene.children.filter((o) => o.userData && o.userData.shadowProxy).length, 0);
  assert.equal(a.castShadow, true); assert.equal(b.castShadow, true);
});

test('S6. 기능 — 동적 루트(문·사람·승강기 등)·_spAnim 그룹은 병합하지 않는다', () => {
  const { scene, W } = freshWorld();
  const door = new THREE.Group(); scene.add(door); const dm = boxMesh(); door.add(dm);
  const booth = new THREE.Group(); scene.add(booth); const bm = boxMesh(); booth.add(bm);
  const stat = boxMesh({ x: 6 }); scene.add(stat);
  let roots = [door];
  const api = SP.createShadowProxy(scene, W, { dynamicRoots: () => roots });
  let st = api.refresh('t');
  assert.equal(st.casters, 2, '문 제외 정적 2개(booth+stat)');
  assert.equal(dm.castShadow, true, '문 원본 유지');
  // _spAnim 그룹은 제외
  booth.userData._spAnim = true;
  st = api.refresh('t2');
  assert.equal(st.casters, 1, '_spAnim 그룹 제외');
  assert.equal(bm.castShadow, true);
  booth.userData._spAnim = false;
  // 동적 목록에 편입되면 다음 sync 에서 빠진다
  api.refresh('t3');
  roots = [door, booth];
  assert.equal(api.isFresh(), false);
  st = api.syncBeforeShadow();
  assert.equal(st.casters, 1);
  assert.equal(bm.castShadow, true);
});

test('S7. 기능 — syncBeforeShadow 가 새 캐스터 추가·이동·숨김 변화를 감지해 재생성(단계 해금·장식·GLB 대응)', () => {
  const { scene, W } = freshWorld();
  const a = boxMesh({ x: 0 }); scene.add(a);
  const api = SP.createShadowProxy(scene, W, { dynamicRoots: () => [] });
  let st = api.refresh('init');
  assert.equal(st.casters, 1);
  assert.equal(api.isFresh(), true);
  // 1) 새 정적 캐스터 추가(장식·GLB·단계 가구)
  const g = new THREE.Group(); scene.add(g); const deco = boxMesh({ x: 2 }); g.add(deco);
  assert.equal(api.isFresh(), false);
  st = api.syncBeforeShadow();
  assert.equal(st.casters, 2); assert.equal(st.reason, 'auto');
  assert.equal(deco.castShadow, false);
  // 2) 합쳐진 메시가 움직임(행렬 변화)
  deco.position.x += 3;
  assert.equal(api.isFresh(), false);
  st = api.syncBeforeShadow();
  assert.equal(st.casters, 2);
  const pf = scene.children.find((o) => o.name === 'static-shadow-proxy-front');
  assert.ok(Math.abs(pf.geometry.boundingBox.max.x - 5.5) < 1e-5, '이동 반영');
  // 3) 숨김(파티션 상승 후 visible=false) → 병합 대상에서 빠짐
  g.visible = false;
  assert.equal(api.isFresh(), false);
  st = api.syncBeforeShadow();
  assert.equal(st.casters, 1);
  assert.equal(api.isFresh(), true);
  // 4) 변화 없으면 재생성 안 함
  const builds = api.stats().builds;
  api.syncBeforeShadow();
  assert.equal(api.stats().builds, builds);
});

test('S8. 기능 — mergeWorldGeometry: 인덱스/비인덱스 혼합·원근 이동·스케일 반영', () => {
  const a = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2)); a.position.set(10, 0, 0);
  const nonIdx = new THREE.BufferGeometry();
  nonIdx.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  const b = new THREE.Mesh(nonIdx); b.position.set(0, 5, 0); b.scale.setScalar(2);
  a.updateMatrixWorld(true); b.updateMatrixWorld(true);
  const geo = SP.mergeWorldGeometry([a, b]);
  assert.equal(geo.attributes.position.count, 24 + 3);
  assert.equal(geo.index.count, 36 + 3);
  const bb = geo.boundingBox;
  assert.ok(Math.abs(bb.min.x - 0) < 1e-5 && Math.abs(bb.max.x - 11) < 1e-5);
  assert.ok(Math.abs(bb.min.y + 1) < 1e-5 && Math.abs(bb.max.y - 7) < 1e-5, '비인덱스·스케일 반영');
});

test('S9. 구조 불변 — shadowproxy.js 외에 new THREE.Mesh 추가 0 (T7 카운트 유지)', () => {
  const cnt = (s, re) => (s.match(re) || []).length;
  // store.js 163 → 164: P2 Step1 자체는 Mesh 추가 0. MGD-B1-RENEWAL-001 고메이494 아치 게이트 보우(TorusGeometry) 1개 추가분만 반영(T7·C1 정합).
  //   → 164→152(−12) · InstancedMesh 1→2: MGD-ESCALATOR-TWIN-001(2027-01-01) A안 — 에스컬레이터 코드 메쉬 12개를 지우고 재질별 InstancedMesh 6개로 교체(store.js buildEscalatorLux) — P2 Step1 자체는 변경 0.
  //   game.js 46→48: PR #46(2027-01-02) 하역장 빛 기둥(pillar·ring 2개, 하역장 상자 대기 중일 때만 lazy 생성).
  assert.equal(cnt(floorsSrc, /new THREE\.Mesh\(/g), 171);
  //   → 152→149(−3): 2027-01-02 PR #58 — 1F LOUNGE 제거(top·post 2) + 단계 장식 가구 제거(addCyl 1) — P2 Step1 자체는 변경 0.
  assert.equal(cnt(storeSrc, /new THREE\.Mesh\(/g), 149);
  assert.equal(cnt(storeSrc, /new THREE\.InstancedMesh\(/g), 2);
  assert.equal(cnt(gameSrc, /new THREE\.Mesh\(/g), 48);
});
