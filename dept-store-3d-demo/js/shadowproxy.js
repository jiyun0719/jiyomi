// MGD 웹 렉 2차 Step1 — 정적 그림자 대리 메시(Shadow Proxy).
//
// 정지해 있는 정적 캐스터(벽·매대·진열장·집기…)를 material.side 별 대리 메시(최대 2개)로 합쳐,
// 그림자 맵 갱신 프레임에 수백 개가 몰리던 그림자 드로우 콜을 2콜로 줄인다.
// · 대리 메시 재질: colorWrite:false · depthWrite:false → 본 화면의 컬러·깊이에는 영향 없음(그림자 패스 전용).
// · 원본 side(FrontSide → 그림자 BackSide / DoubleSide → DoubleSide)를 그대로 유지해 그림자 모양을 보존한다.
// · 원본 `raycast` 비활성(대리 메시는 클릭·조준 판정에 잡히지 않는다).
// · 문·승강기·사람/NPC·차량·날씨 입자·애니메이션 중인 그룹 등 움직이는 것은 합치지 않고 원본 그대로 둔다.
// · 층 전환(setFloorView) 때 즉시 재생성하고, 단계 해금·장식 배치·GLB 로드 등으로 구성이 바뀌면
//   다음 그림자 갱신 직전 syncBeforeShadow() 가 변화(구성·가시성·행렬)를 감지해 재생성한다.
//
// 주의: `new THREE.Mesh` 를 floors.js/store.js/game.js 에 추가하면 lighting_tone T7(생성자 수 고정)이 깨진다.
//       대리 메시 생성은 반드시 이 파일에서만 한다.
import * as THREE from '../vendor/three.module.js';

const SIDES = [
  { key: 'front', side: THREE.FrontSide, name: 'static-shadow-proxy-front' },
  { key: 'double', side: THREE.DoubleSide, name: 'static-shadow-proxy-double' },
];

/* 후보 메시가 대리 메시로 합칠 수 있는지 — 가능하면 side 키('front'|'double'), 아니면 null.
   원본 그림자 패스(WebGLShadowMap.getDepthMaterial)와 같은 결과가 나오는 조건만 합친다:
   - 단일 재질(배열 아님)·material.visible !== false
   - alphaTest > 0 (컷아웃)·displacementMap·clipShadows(클리핑 평면)·customDepthMaterial 없음
   - side 는 FrontSide/DoubleSide 만 (BackSide 등은 원본 유지)
   - 스킨드·인스턴스드·모프 타깃 없음, position 속성 있음, 월드 행렬식 > 0(거울 반전 없음) */
export function proxySideOf(mesh) {
  if (!mesh || !mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh) return null;
  if (mesh.userData && mesh.userData.shadowProxy) return null;
  if (mesh.customDepthMaterial !== undefined) return null;
  const m = mesh.material;
  if (!m || Array.isArray(m) || m.visible === false) return null;
  if (m.alphaTest > 0) return null;
  if (m.displacementMap && m.displacementScale !== 0) return null;
  if (m.clipShadows === true && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length) return null;
  if (m.side !== THREE.FrontSide && m.side !== THREE.DoubleSide) return null;
  const g = mesh.geometry;
  if (!g || !g.attributes || !g.attributes.position) return null;
  if (g.morphAttributes && Object.keys(g.morphAttributes).length) return null;
  const det = mesh.matrixWorld ? mesh.matrixWorld.determinant() : 1;
  if (!(det > 0) || !Number.isFinite(det)) return null;
  return m.side === THREE.DoubleSide ? 'double' : 'front';
}

function visibleChain(mesh, scene) {
  let p = mesh;
  while (p && p !== scene) { if (!p.visible) return false; p = p.parent; }
  return p === scene;
}

function underDynamic(mesh, scene, dynRoots) {
  let p = mesh;
  while (p && p !== scene) {
    if (p.isSkinnedMesh) return true;
    if (dynRoots && dynRoots.has(p)) return true;
    const u = p.userData;
    if (u && (u.animating || u._spAnim)) return true;
    p = p.parent;
  }
  return false;
}

/* 여러 메시의 position 을 월드 좌표로 구워 하나의 인덱스 지오메트리로 합친다(그림자 깊이 패스는 position 만 쓴다). */
export function mergeWorldGeometry(list) {
  let vTotal = 0, iTotal = 0;
  for (const mesh of list) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    vTotal += pos.count;
    iTotal += g.index ? g.index.count : pos.count;
  }
  if (!vTotal || !iTotal) return null;
  const positions = new Float32Array(vTotal * 3);
  const indices = vTotal > 65535 ? new Uint32Array(iTotal) : new Uint16Array(iTotal);
  const v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const mesh of list) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const mw = mesh.matrixWorld;
    const n = pos.count;
    const first = vo / 3;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw);
      positions[vo++] = v.x; positions[vo++] = v.y; positions[vo++] = v.z;
    }
    const idx = g.index;
    if (idx) {
      for (let j = 0; j < idx.count; j++) indices[io++] = first + idx.getX(j);
    } else {
      for (let j = 0; j < n; j++) indices[io++] = first + j;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/* 컨트롤러 생성.
   opts.dynamicRoots(): 지금 움직이는 물체(문·승강기·사람·차량·날씨…)의 루트 Object3D 배열을 돌려주는 함수.
   opts.onStats(stats)  : 선택 콜백(디버그용). */
export function createShadowProxy(scene, W, opts = {}) {
  const getDynamicRoots = typeof opts.dynamicRoots === 'function' ? opts.dynamicRoots : () => [];
  const mats = {};
  for (const s of SIDES) {
    mats[s.key] = new THREE.MeshBasicMaterial({
      name: s.name, colorWrite: false, depthWrite: false, side: s.side, fog: false, toneMapped: false,
    });
  }
  const state = {
    proxies: [],       // 현재 활성 대리 메시(최대 2)
    held: [],          // castShadow 를 대리 메시로 넘긴 원본 메시
    heldSet: new Set(),
    heldMatrix: new Map(),   // 원본 메시 → 넘길 당시 matrixWorld 스냅샷(Float32Array 16)
    stats: { builds: 0, last: null },
  };
  state.mats = mats;

  function dynSet() {
    let list = null;
    try { list = getDynamicRoots(); } catch (e) { list = null; }
    const s = new Set();
    if (list) for (const o of list) if (o && o.isObject3D) s.add(o);
    return s;
  }

  function disposeProxies() {
    for (const p of state.proxies) {
      if (p.parent) p.parent.remove(p);
      try { p.geometry.dispose(); } catch (e) {}
    }
    state.proxies.length = 0;
  }

  /* 층 전환 시작 — 이전 뷰의 대리 메시를 버리고 원본 castShadow 를 '원래 의도(_c0)'로 되돌린다.
     이어서 floors.js setFloorView 가 _shCache 로 새 뷰의 castShadow 를 다시 계산한다. */
  function prepareView() {
    disposeProxies();
    for (const m of state.held) {
      m.castShadow = m.userData && m.userData._c0 !== undefined ? !!m.userData._c0 : true;
    }
    state.held.length = 0;
    state.heldSet.clear();
    state.heldMatrix.clear();
  }

  function snapshotMatrix(m) {
    const e = m.matrixWorld.elements;
    const a = new Float32Array(16);
    for (let i = 0; i < 16; i++) a[i] = e[i];
    return a;
  }

  /* 현재 씬 상태(castShadow·가시성·동적 제외·합치기 가능)로 대리 메시를 다시 만든다. */
  function refresh(reason = 'manual') {
    const t0 = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    prepareView();
    try {
      return refreshBody(reason, t0);
    } catch (e) {
      // 실패 시 원본 castShadow 를 되돌리고 대리 메시 없이 기존 렌더 경로로 안전하게 돌아간다.
      try { prepareView(); } catch (e2) {}
      state.stats.last = { reason, error: String(e && e.message || e).slice(0, 160), casters: 0, proxies: 0, buildMs: 0, at: Date.now() };
      return state.stats.last;
    }
  }

  function refreshBody(reason, t0) {
    scene.updateMatrixWorld(true);
    const dyn = dynSet();
    const lists = { front: [], double: [] };
    let casters = 0, skippedDynamic = 0, skippedOther = 0;
    scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
      if (o.userData && o.userData.shadowProxy) return;
      if (!o.castShadow) return;
      if (!visibleChain(o, scene)) return;
      if (underDynamic(o, scene, dyn)) { skippedDynamic++; return; }
      const key = proxySideOf(o);
      if (!key) { skippedOther++; return; }
      lists[key].push(o);
    });
    const built = {};
    for (const s of SIDES) {
      const list = lists[s.key];
      if (!list.length) continue;
      const geo = mergeWorldGeometry(list);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats[s.key]);
      mesh.name = s.name;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = true;
      mesh.raycast = () => {};                      // 클릭·조준 판정 제외
      const tris = geo.index ? geo.index.count / 3 : 0;
      mesh.userData.shadowProxy = { side: s.key, count: list.length, tris, verts: geo.attributes.position.count };
      scene.add(mesh);
      mesh.updateMatrixWorld(true);
      state.proxies.push(mesh);
      for (const o of list) {
        o.castShadow = false;
        state.held.push(o);
        state.heldSet.add(o);
        state.heldMatrix.set(o, snapshotMatrix(o));
      }
      built[s.key] = { count: list.length, verts: geo.attributes.position.count, tris };
      casters += list.length;
    }
    const t1 = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    state.stats.builds++;
    state.stats.last = { reason, floor: W && W.viewFloor, casters, proxies: state.proxies.length, built, skippedDynamic, skippedOther, buildMs: +(t1 - t0).toFixed(2), at: Date.now() };
    if (typeof opts.onStats === 'function') { try { opts.onStats(state.stats.last); } catch (e) {} }
    return state.stats.last;
  }

  /* 대리 메시가 지금 씬 상태와 여전히 같은지 싼 검사 — 구성(합칠 수 있는 캐스터 집합)·가시성·행렬. */
  function isFresh() {
    if (!state.held.length) return state.proxies.length === 0 && countCandidates() === 0;
    scene.updateMatrixWorld(true);
    const dyn = dynSet();
    let count = 0, mismatch = false;
    scene.traverse((o) => {
      if (mismatch || !o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
      if (o.userData && o.userData.shadowProxy) return;
      const held = state.heldSet.has(o);
      if (!o.castShadow && !held) return;
      if (!visibleChain(o, scene)) return;
      if (underDynamic(o, scene, dyn)) return;
      if (!proxySideOf(o)) return;
      count++;
      if (!held) { mismatch = true; return; }
      const snap = state.heldMatrix.get(o);
      const e = o.matrixWorld.elements;
      if (snap) {
        for (let i = 0; i < 16; i++) {
          if (Math.abs(snap[i] - e[i]) > 1e-5) { mismatch = true; return; }
        }
      }
    });
    return !mismatch && count === state.held.length;
  }

  function countCandidates() {
    const dyn = dynSet();
    let n = 0;
    scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
      if (o.userData && o.userData.shadowProxy) return;
      if (!o.castShadow) return;
      if (!visibleChain(o, scene)) return;
      if (underDynamic(o, scene, dyn)) return;
      if (proxySideOf(o)) n++;
    });
    return n;
  }

  /* 그림자 맵 갱신 직전 호출(animate). 바뀐 것이 있으면 재생성. */
  function syncBeforeShadow() {
    let fresh = false;
    try { fresh = isFresh(); } catch (e) { fresh = false; }
    if (!fresh) return refresh('auto');
    return state.stats.last;
  }

  function stats() {
    const last = state.stats.last || null;
    return last ? { ...last, builds: state.stats.builds, live: state.proxies.length, held: state.held.length } : { builds: 0, live: 0, held: 0 };
  }

  const api = { prepareView, refresh, syncBeforeShadow, isFresh, stats, state };
  if (W) W.shadowProxy = api;
  return api;
}
