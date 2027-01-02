/* PR #44 (2027-01-02) 단위·회귀 검증 — 상단 HUD 사전 고정 층 이름 탭(zoneChips) 제거
   실행: node --test dept-store-3d-demo/tests/hud_zone_chips_removed_unit_test.mjs

   A. 상단 #zoneChips — 고정 층 이름 8개(1F 뷰티 · 명품관 · 2F 패션 · 3F 리빙 · 4F 컬처 · 5F 영화관 · B1 푸드 · B2 주차) 출력 제거
   B. 팝업 이벤트 활성 시에만 <span class="chip popup">팝업</span> 표시, 없을 때는 빈 상태 + hidden 클래스로 숨김(레이아웃 여백 없음)
   C. 유지 범위 — 우측 층 레일 · #curFloorLabel · #floorTag · 층/구역 데이터는 그대로 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const here = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const game = fs.readFileSync(path.join(root, 'js', 'game.js'), 'utf8');
const fn = (name) => {
  const m = game.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  return m ? m[0] : '';
};
const hud = fn('updateHUD');

test('A1 updateHUD — 사전 고정 층 이름 칩 배열 제거', () => {
  assert.ok(hud.includes("$('zoneChips')"), 'zoneChips 갱신 지점은 유지(팝업 칩용)');
  for (const label of ['1F 뷰티', '명품관', '2F 패션', '3F 리빙', '4F 컬처', '5F 영화관', 'B1 푸드', 'B2 주차']) {
    assert.equal(hud.includes(label), false, `고정 층 이름 칩 제거: ${label}`);
    assert.equal(game.slice(game.indexOf('function updateHUD'), game.indexOf('function updateHUD') + 3000).includes(`'${label}'`), false, `updateHUD 부근 잔재 없음: ${label}`);
  }
  assert.equal(hud.includes('G.zones.floor2') && hud.includes('chips.filter'), false, '잠금 여부로 칩을 거르는 로직 제거');
  assert.equal(hud.includes("chip ${on ? 'on' : 'off'}"), false, '층 이름 칩 마크업 제거');
});

test('B1 팝업 칩만 표시 — G.popup 활성 시 "팝업", 없으면 빈 상태 + hidden', () => {
  assert.ok(hud.includes('popupChipKey = G.popup ? \'P\' : \'\''), '캐시 키는 팝업 유무만 반영');
  assert.ok(hud.includes("zc.innerHTML = G.popup ? '<span class=\"chip popup\">팝업</span>' : '';"), '팝업 활성 시에만 팝업 칩');
  assert.ok(hud.includes("zc.classList.toggle('hidden', !G.popup);"), '팝업 없으면 빈 #zoneChips 숨김');
  assert.ok(/\.hidden\s*\{\s*display:\s*none\s*!important;\s*\}/.test(css), '전역 .hidden 유틸이 숨김을 보장');
});

test('B2 #zoneChips 컨테이너와 팝업 칩 스타일 유지 (HTML/CSS)', () => {
  assert.ok(html.includes('<div class="zone-chips" id="zoneChips"></div>'), 'HUD 스트립 안 #zoneChips 컨테이너 유지');
  assert.ok(css.includes('.chip.popup'), '팝업 칩 스타일 유지');
});

test('C1 유지 범위 — 층 레일·현재 층 라벨·층 태그·층 데이터는 건드리지 않음', () => {
  assert.ok(hud.includes("setText('curFloorLabel'"), '#curFloorLabel 유지');
  assert.ok(hud.includes("$('floorTag')") && hud.includes("fd.textContent"), '#floorTag 유지');
  assert.ok(hud.includes('renderFloorRail()'), '우측 층 레일 렌더 유지');
  assert.ok(html.includes('id="floorRail"'), '우측 층 레일 컨테이너 유지');
  assert.ok(fn('renderFloorRail').includes('FLOORS') || game.includes('function renderFloorRail'), '층 레일 렌더 함수 유지');
});
