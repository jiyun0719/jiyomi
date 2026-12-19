# My Grand Department — Development Report

> 이 문서는 피클(꿀뚱이)의 구현·QA 결과와 GPT의 코드·디자인 검토를 연결하기 위한 공식 개발 리포트입니다.
> 완료되지 않았거나 직접 검증하지 않은 항목은 완료로 표기하지 않습니다.

---

## 1. 작업 날짜 및 버전
- **작성 시각**: 2026-12-20 07:05 KST
- **이번 작업 코드·에셋·스크린샷 커밋**: `42cb2a5` (`main`, B1 식품관(g9) 개편)
- **직전 라이브 커밋**: `296ff89` (게임 코드 기준 `7d9a889`, `296ff89`·`b6e43f3`은 문서 커밋)
- **라이브 URL**: `https://jiyun0719.github.io/jiyomi/dept-store-3d-demo/?master=1`
- **라이브 반영 확인(푸시 후 실측)**:
  - `js/floors.js` 200 · 192,598 bytes · `buildB1Modern` 4회 매치
  - `js/store.js` 200 · `buildFoodBooth` 2회 매치
  - `assets/glb/bar-back-spirit.glb` HTTP 200 (`content-type: model/gltf-binary`)
  - Playwright 라이브 진입(`?master=1&noglb=1`, 900×560): `floorView()` = B1 only, `b1-modern-foodhall` 존재, GLB 등록 91키, 콜라이더 638개, **pageerror 0 · console error 0 · requestfailed 0** → `docs/screenshots/b1_foodhall_live.png`

## 2. 완료한 작업 (B1 식품관 g9)
- **표기 원칙**: 간판·UI·코드 어디에도 실존 브랜드 명칭을 쓰지 않고 **"식품관"**(영문 `FOOD HALL` / `WINE & LIQUOR` / `BAKERY` / `FRESH MARKET` / `FOOD COURT` / `BEVERAGE`)만 사용. 기존 시집 상품 설명 "현대 시선" → "모던 시선"으로 정리.
- **공간 톤**: B1 바닥 스톤 타일(`stoneTileTex`, #92918D), 적벽돌 기둥 5개(`brickTex` + 블랙 스틸 베이스·코너 앵글·캡, 콜라이더), 다크 차콜 천장(#262626) + 블랙 노출 트러스·환기 덕트·레일 스포트라이트, 웜 포인트라이트 6개(`0xffdfb5`, castShadow=false).
- **음식별 전용 진열대 (`buildFoodBooth`, 부스 ID별)** — 기존 3단 레벨·슬롯 좌표(z=0.31)·수용량 그대로:
  - `bo_bakery`(베이커리): 우드 하부장·화이트 상판·하단 웜 LED·경사 유리 쇼케이스·블랙 스틸 프레임, `bo_cafe`(CAFÉ NOIR): 대리석 하부·원목 슬랫·유리 쇼케이스 + 에스프레소 머신 GLB,
  - `bo_trat`/`bo_deli`/`bo_sushi`: 스테인리스 조리대·유리 가드·냄비/팬 소품·오픈키친 창, `bo_grocer`: 화이트 세로형 유리 도어 냉장 진열장 + 쿨 LED, `bo_green`: 블랙 스틸 하부·원목 경사 크레이트·하단 LED, `bo_gift`: 블랙 스틸 와인 셀러·원목 선반·와인잔 걸이·간접 조명.
  - 선반 판 윗면을 상품 바닥(`lv.y + 0.026`)에 정확히 맞춰 뜸/파묻힘 제거.
- **식품관 아일랜드**:
  - **BAKERY**(좌측 전경): 대리석 하단 + 웜 LED + 경사 유리 2단 쇼케이스(우드 트레이) + 웜 백패널 + 실사 빵·케이크(코드 메시 + GLB 하이브리드) + 상단 `BAKERY` 백라이트 간판. 서벽에 실사형 GLB 쇼케이스 6대(`wicker-basket-display`, `bread-shelf-bakery`, `pastry-case`, `cake-showcase`, `bread-display-bay`…) + `BAKERY` 간판.
  - **FRESH MARKET**(중앙): 실사형 `produce-display`(과일 5종 코드 메시 bbox 정렬) + 원목 크레이트·라탄 바구니(`apple-crate`, `vegetable-crate`, `dovetail-wooden-crate`, `wicker_basket_01_1k`, `wicker-basket-display`) + `FRESH MARKET` 간판. 적벽돌 기둥에 `FRESH` 세로 사인.
  - **FOOD COURT**(안쪽 중앙): 화이트 상판 + 다크우드 ㄷ자 바 카운터(우드 슬랫, 하단 웜 LED) + 원형 우드 스툴 8개 + 블랙 철제 메쉬 상부 조명 선반(바구니·그리너리·스포트 4개) + 오픈키친 창(웜 조명 recess) + `FOOD COURT` 사인. 기존 중앙 원형/사각 테이블 12개는 그대로 유지(상판만 아이보리+차콜 트림).
  - **BEVERAGE**(동벽 남쪽): 세로형 유리 도어 냉장고 4대 + 레트로 소다 쿨러 1대(`upright-freezer`×4, `drink-cooler-outdoor`) + `BEVERAGE` 간판.
  - **WINE & LIQUOR**(북동 모서리): 백바 6베이(`bar-back-spirit`×2, `bar-mirrored-bay`, `bar-bottle-steps`, `bar-glass-run`, `bar-fridge-bay`) + `bar-wine-rack`×3 + 프로모션 우드 박스 아일랜드 + 히어로 상품(아이스 버킷·샴페인·골드 선물박스·와인·위스키·맥주·샴페인 플루트) + `WINE & LIQUOR` / `PROMOTION` 간판. 병 진열은 `InstancedMesh` 3개(몸통·목·라벨)로 저비용 렌더.
  - 신선·델리 아일랜드: `deli-counter` GLB + `refrigerated-display` 오픈 칠러 2대(유제품).
  - 그리너리 화분 5개(코드 화분+잎 클러스터), 천장 행잉 양면 배너 3개(`B1 FOOD HALL`, `FRESH MARKET`, `BEVERAGE`).
  - 월드 좌표 전용 그룹 `b1-modern-foodhall`을 `W.floorGroups['B1']`에, 천장 디테일(`b1-ceiling-detail`)은 `W.floorCeils['B1']`에 등록 → 배치모드 탑뷰(`setTopView(true)`)에서 천장과 함께 숨김. 콜라이더는 `W._rawAddCollider`로 확장 배율 없이 등록(에스컬레이터·엘리베이터·화장실·기존 부스 좌표 불간섭).
- **상품 GLB 매핑**: `wine` → `green-wine-bottle`, `sparkling` → `new-year-champagne-bottle`, `gift_set` → `gold-gift-box` (상품 ID·가격·브랜드 구성 불변).
- **GLB 등록**: 신규 28개 파일 추가, 등록 키 91개(진열대 33 + 상품 58), 전부 `credits.json` CC0 1.0 기록.

## 3. 수정한 파일 및 함수
- `dept-store-3d-demo/js/textures.js`
  - 추가: `brickTex()`(적벽돌 캔버스 텍스처), `stoneTileTex()`(그레이 스톤 타일), `meshTex()`(철제 메쉬 알파 텍스처)
- `dept-store-3d-demo/js/floors.js`
  - 수정: `themeMaterials('food')`(스톤 바닥·웜 월), `buildFloor`(B1 차콜 천장·B1 웜 포인트라이트 6개·`W._rawAddCollider` 저장), `buildFoodHall`(테이블 상판 톤, 기존 STANDS 제거 → `buildB1Modern` 호출, 사인 문구 `B1 FOOD HALL` / `FRESH MARKET · BAKERY · WINE`)
  - 추가: `buildB1Modern(scene, W, def, M, T, H_)` — 트러스/덕트/스포트 레일, 적벽돌 기둥, BAKERY·FRESH MARKET·FOOD COURT·BEVERAGE·WINE & LIQUOR·델리/칠러 아일랜드, 인스턴싱 병 진열, 화분·배너, 콜라이더
- `dept-store-3d-demo/js/store.js`
  - 수정: `buildBooths`의 `cfg.kind === 'food'` 분기 → `buildFoodBooth(group, cfg, M, w, d, h)` 호출, `buildGLBFixtures`의 기존 B1 북동쪽 캐비닛·원목 선반장 제거(WINE & LIQUOR 코너로 대체)
  - 추가: `foodBoothMats(M)`, `buildFoodBooth(group, cfg, M, w, d, h)` (부스 ID별 8종 스타일)
- `dept-store-3d-demo/js/glb.js`
  - 수정: GLB 레지스트리에 신규 21개 진열대(`fixture: true`) + 7개 상품 키 등록(총 91키). 텍스처 축소·`ImageBitmap.close()` 기존 규칙 유지.
- `dept-store-3d-demo/js/products.js`
  - 수정: `PRODUCT_GLB.wine/sparkling/gift_set` 매핑, `'현대 시선 · 양장'` → `'모던 시선 · 양장'`
- `dept-store-3d-demo/assets/glb/` 신규 `.glb` 28개 + `credits.json`(91건)
- `docs/screenshots/b1_foodhall_*.png` (아래 4번), `DEVELOPMENT_REPORT.md`

## 4. 실제 인게임 스크린샷 (저장소 `docs/screenshots/` 커밋)
| 화면 | 파일 | 촬영 조건 |
|---|---|---|
| B1 도착 전경(신선·기둥·푸드코트) | `docs/screenshots/b1_foodhall_hall_glb_early.png` (1280×800) · `docs/screenshots/b1_foodhall_fresh.png` | master=1, 텍스처 512/256 축소 GLB 로드 중 촬영. **배너 위치 수정(17.3m) 이전 캡처** |
| B1 전경(1024×640, 최신) | `docs/screenshots/b1_foodhall_hall.png` | 최신 코드, 신선 아일랜드 GLB 7종 로드 |
| 베이커리 쇼케이스 근접 | `docs/screenshots/b1_foodhall_bakery.png` (900×560) | 최신 코드. 확대 크롭에서 빵·타르트·케이크가 트레이 위에 얹혀 보임 확인 |
| 푸드코트 ㄷ자 바 | `docs/screenshots/b1_foodhall_foodcourt.png` (1280×800) | 최신 코드, 바·메쉬 선반·키친 창·간판 |
| 음료 냉장고 줄 | `docs/screenshots/b1_foodhall_beverage.png` (900×560) | 최신 코드, `upright-freezer`×4 + `drink-cooler-outdoor` + 간판 |
| WINE & LIQUOR 코너 | `docs/screenshots/b1_foodhall_wine.png` (1280×800) | 최신 코드, **GLB 백바 3베이만 로드**(나머지 3베이는 헤드리스 GPU 한계로 미로드 상태 — 벽면 인스턴싱 병만 보임) |
| 북쪽 부스(델리·그로서 등) | `docs/screenshots/b1_foodhall_booths_north.png` (1024×640) | 브랜드 활성·진열(코드 폴백 메시) |
| 서쪽 부스(CAFÉ NOIR·트라토리아) | `docs/screenshots/b1_foodhall_booths_west.png` (1024×640) | 브랜드 활성·진열 |
| 390px 모바일 HUD | `docs/screenshots/b1_foodhall_mobile.png` (390×844) | 신선 아일랜드 GLB 7종, HUD 겹침 없음 확인 |
| 배치모드 탑뷰(천장·트러스 숨김) | `docs/screenshots/b1_foodhall_topview.png` (1280×800) | `startPlace('bidet')` + pos(0,-4,11.4), 카메라 fy+3.15m·fov96 |
| 라이브 배포 확인 | `docs/screenshots/b1_foodhall_live.png` (900×560) | GitHub Pages `?master=1&noglb=1` |

- **검수 결과**: 파묻힘 0건(베이커리 트레이는 높이를 1.20/1.58m로 낮춘 뒤 확대 크롭으로 확인), 공중 뜸 0건(과일·크레이트·베이커리 bbox 정렬), 통로 막힘 0건(아래 7번 `navFree`·`navPath` 7경로 통과), 390px HUD 겹침 0건.
- **한계(정직 표기)**: 헤드리스 소프트웨어 렌더러(GPU 없음, 4 vCPU·4GB 공유, 부하 평균 4~5)에서 **전체 GLB 91종을 한 화면에 올린 1280×800 캡처는 실패**(WebGL 프로그램 검증 실패/컨텍스트 로스트, 8번 참조). 위 스크린샷은 화면별로 필요한 GLB만 허용한 세션에서 촬영했고, 전체 91종 로드 성공 여부는 `glbInfo()`로 별도 확인(91/91, 실패 0).

## 5. 적용한 GLB 에셋 및 라이선스
- 신규 28개(전부 **CC0 1.0**, `dept-store-3d-demo/assets/glb/credits.json` 91건):
  - **3dassets.dev(13)**: `deli-counter`, `refrigerated-display`, `bread-shelf-bakery`, `pastry-case`, `cake-showcase`, `bread-display-bay`, `bar-back-spirit`, `bar-bottle-steps`, `bar-wine-rack`, `bar-glass-run`, `bar-mirrored-bay`, `bar-fridge-bay`, `espresso-machine`
  - **Grab3D(5)**: `upright-freezer`, `drink-cooler-outdoor`, `produce-display`, `dovetail-wooden-crate`, `grab3d-champagne-ice-bucket`
  - **Mint(9)**: `green-wine-bottle`, `new-year-champagne-bottle`, `gold-gift-box`, `glass-whiskey-bottle`, `brown-beer-bottle`, `champagne-flute`, `vegetable-crate`, `wicker-basket-display`, `wicker_basket_01_1k`
  - **Poly Haven(1)**: `apple-crate` (※ `credits.json` source 기준 집계 — 91건 전체 CC0 1.0)
- 등록 키: 91개 = 진열대 33 + 상품 58. 텍스처 512px(상품 256px) 축소 + `ImageBitmap.close()` 기존 규칙 유지(`texShrunk 294`).
- 미사용·과중으로 판단해 뺀 후보 5종: `bar-counter`, `tiered-produce-riser`, `deli-display-case`, `bar-foot-rail`, `wooden-produce-crate` (등록·파일 제외)
- 기존 `green-wine-bottle`/`new-year-champagne-bottle` 등은 `PRODUCT_GLB` 상품 GLB로도 재사용.

## 6. FPS 및 성능 측정 결과 (`__DEPT__.perf()`)
| 조건 | 결과 |
|---|---|
| B1, `?master=1&noglb=1`(GLB 미로드), 640×420, SwiftShader | **rAF 평균 4.0 fps**, `calls 4338`, `tris 346,191`, `meshes 17,402`, `programs 105`, `textures 469`, B1 층 meshes 3,370 · casters 503 · tris 146,813 |
| 1F, 전체 GLB 91/91 로드, 640×420, SwiftShader | rAF 평균 **60.3 fps**(rAF 상한), `instances 442`, `swaps 353`, `texShrunk 294`, 로드 완료까지 160s |
| B1, 이전 전체 로드·전 부스 활성·전 선반 3개 진열 상태(구 96키) | `calls 3329`, `tris 2,248,954`, `geometries 1625`, `textures 417`, B1 tris 2,440,932 (진열 상품 코드/GLB 메시 포함) |
| 회귀 세션(noglb, 1F→B1 왕복 후) | `calls 1917`, `tris 255,922`, `hoverMs 0.21`, `navMs 14.8`, `hudMs 0.5`, `post false`, `pixelRatio 0.62` |
- **실기기 GPU FPS는 여전히 미측정**(이 서버는 GPU 없는 Headless 컨테이너, 위 fps는 CPU 소프트웨어 렌더러 수치로 실기기 성능 대표값이 아님).
- 경량화 조치: 베이커리 아일랜드 빵·케이크 20개 중 5개만 GLB, 나머지 코드 메시(로드 시 숨김) / 병 진열은 `InstancedMesh` 3개 / 미사용 GLB 5종 제외 / B1 그림자 캐스터 `castShadow: false` 유지.

## 7. 기존 기능과 저장 데이터 검증 결과
- **저장 데이터 호환성**: 상품 ID·부스 구성·가격·슬롯 수·경제 로직·저장 키(`grand-dept-save-v1`, master `grand-dept-save-master-v1`) 변경 없음. 새 저장 필드 없음. (기존 세이브 파일을 직접 불러오는 테스트는 미실시 — 스키마 무변경으로 호환 추정)
- **회귀 테스트 실측** (`?master=1&noglb=1`, 800×600):
  - `floorView()` B1 단독 표시 · `colliders 638` · `tables()` B1 12개(중앙 테이블 보존)
  - `navPath` 7개 경로 전부 경로 반환: 에스컬레이터 도착(−14,14.3)→신선 앞 / →베이커리 앞 / 신선→푸드코트 / →베이커리 부스(−12.6,−16.9) / →와인 코너(12.6,−12.0) / →음료 앞(14.5,18.4) / →에스컬레이터 도착(순환)
  - `navFree`: 통로(0,19.0 / −6,19.0 / 0,13.0 / 바 내부 0,10.5 / 에스컬레이터 랜딩 −14,13.8) = true, 막힘(적벽돌 기둥 −1.6,14.6 / 베이커리·신선·프로모션 아일랜드 / 백바 / 음료 냉장고 줄 / 에스컬레이터 개구부) = false
  - 진열 상호작용: `activateBooths('bakery')` → `bo_bakery_0` 슬롯 8/8, `takeItem()` → `'baguette'` 반환 ✓ (`addItem`은 만석으로 false — 정상)
  - `shelfInfo()` 활성 87개 중 B1 10개 · `lowSpec(true/false)` 정상 전환(그림자 512/env off ↔ 1024/env on) · `checkoutInfo()` 정상 · `escalatorInfo()` 4대 구조 유지 · `elevatorInfo` 존재
  - 전체 GLB 로드: `glbInfo()` **total 91 / loaded 91 / failed 0** · pageerror 0 · console error 0
- **미검증**: 실제 주문→픽업→진열→스캔→결제→정산까지의 풀 코어 루프 시나리오 플레이(이번에는 컴포넌트 단위·경로 단위 확인만), 기존 세이브 파일 직접 로드.

## 8. 발견한 오류 및 미해결 문제
- **B1 백화(하얀 화면) 현상의 실제 원인 — 결론: 씬 재질(과발광·transmission·블룸) 문제가 아니라 헤드리스 SwiftShader의 WebGL 프로그램/컨텍스트 실패였음.**
  - 근거 1(배제): `lowSpecInfo()` = `quality 'low'`, `post false`, `shadow false` → **Bloom 미사용**. `ACESFilmicToneMapping`·Exposure 0.58(게임.js 94~95행)·`buildEnvironment()` PMREM(store.js)은 기존 시스템 그대로 사용, 새로 추가하지 않음. `transmission` 재질 없음, `depthWrite:false`는 기존 사인·유리와 동일.
  - 근거 2(직접 증거): 백화 순간 콘솔에 `THREE.WebGLProgram: Shader Error 0 / 1282 - VALIDATE_STATUS false`(Program Info Log 빈 문자열) → `WebGL: INVALID_OPERATION: useProgram: program not valid` → `CONTEXT_LOST_WEBGL`이 연쇄 발생. 다른 세션에서는 `Page.screenshot: Unable to capture screenshot`, `Page.evaluate: Target crashed`로 브라우저 탭 자체가 크래시. 흰 화면은 캔버스가 컨텍스트를 잃어 투명해지며 페이지 배경(밝은 그라디언트)이 드러난 것.
  - 근거 3(환경 요인): GPU 없는 4 vCPU·3.84GB 컨테이너(공유, 부하 평균 4~5)에서 소프트웨어 렌더러로 GLB 텍스처를 40종 이상 올리면(textures 398~469) 재현. 같은 카메라·같은 코드가 적은 GLB 세션에서는 정상 렌더(예: `b1_foodhall_beverage.png`, `b1_foodhall_foodcourt.png`, `b1_foodhall_hall.png`).
  - 대응: 화면별 GLB 허용목록으로 세션당 GLB 수를 줄여 검증, 코드 쪽은 베이커리 GLB 인스턴스 20→5, 미사용 GLB 5종 제거로 상시 로드량을 줄임.
- **미해결 1**: 실기기 GPU에서의 B1 fps·전체 GLB(91종) 동시 렌더 스크린샷 미확인.
- **미해결 2**: `b1_foodhall_hall_glb_early.png`·`b1_foodhall_fresh.png`는 배너 위치 수정 전 캡처(당시 배너 텍스트가 상단 HUD에 가려 빈 판처럼 보임). 수정 후 텍스트 정상 표시는 `b1_foodhall_mobile.png`에서 확인.
- **미해결 3**: 와인 코너 스크린샷은 백바 3베이만 GLB가 올라간 상태(나머지 3베이·`bar-wine-rack`·히어로 상품 GLB 6종의 동시 렌더 미확인). 단일 `bar-back-spirit` 렌더에서 선반 높이와 인스턴싱 병(1.02/1.42/1.80m) 정렬은 확인.
- **미해결 4**: 서벽 BAKERY GLB 쇼케이스 5종(`bread-shelf-bakery`, `pastry-case`, `cake-showcase`, `bread-display-bay`, `wicker-basket-display`)의 인게임 스크린샷 미촬영(코드 작성·로드 91/91 확인만).
- **미해결 5**: 배치모드 탑뷰는 카메라가 지면 위 3.15m·fov96 고정이라 B1 중심부(푸드코트)만 촬영됨 — 층 전체 탑뷰는 미제공.
- **기존 대기 제보(이번 작업 범위 밖, 유지)**: 뮤즈 비서실 제보 7건(`C` 단독 입력 마감 실행, 진상 손님 안내·제지 미동작, 도난 마커 부재, 카메라 관통, 패널 잘림, 퀘스트 안내 잔존, 태블릿 열람 중 입고 정지).

## 9. 다음 작업 계획
1. 실기기(또는 GPU 있는 환경)에서 B1 91키 전량 로드 상태 스크린샷·fps 재측정, 미촬영 화면(서벽 BAKERY GLB 행, WINE & LIQUOR 전체 베이) 보완
2. 뮤즈 제보 7건 버그 패치 및 코어 루프(픽업→진열→스캔→결제→정산) 재검수
3. 3F 가전·리빙관(g6) → 1F·2F(g7) → 4F·5F·B2(g8) 순차 실사화
4. B1 성능 최적화(정적 메시 병합·GLB 인스턴싱 확대·draw call 감축)

## 10. GPT에게 검토받고 싶은 사항
- SwiftShader 백화 대응으로 **GLB 텍스처 상한(현재 진열대 512px·상품 256px)을 낮추거나, 새로운 GLB 등록 시 텍스처 수·키 총량을 제한**하는 정책이 타당한지
- B1 `calls 4338`(noglb, 소프트웨어 렌더러)을 줄이기 위한 우선순위: 정적 아일랜드 메시 병합 / 천장 트러스·스포트 `InstancedMesh`화 / GLB 서브메시 단순화 중 무엇을 먼저 할지
- `b1-modern-foodhall` 월드 좌표 빌더(확장 배율 미적용)와 기존 `cg` 설계 좌표계 병존 구조가 이후 층 개편(g6~g8)에도 유지해도 되는지

---

## [서버 개발 환경 점검 및 도구 설치 보고]

- **점검 시각**: 2026-12-20 05:24~05:31 KST
- **설치 위치**: `/workspace/work/tools/` (영구 보존), **테스트 위치**: `/workspace/tmp/tools-test/`
- **기존 자산 보존**: `/workspace/repo-jiyomi`, `/workspace/tmp/blender-test/`는 읽기만 했고 변경하지 않음. 기존 설치 도구(`ffmpeg`, `Pillow`, `numpy`, `cv2`, `playwright`, `pytest`)는 중복 설치하지 않음.
- **공통 환경**: `source /workspace/work/tools/env.sh` (POSIX sh는 `. /workspace/work/tools/env.sh`)
  - `PATH`에 `/workspace/work/tools/bin`, `/workspace/work/tools/node/bin` 추가
  - `PYTHONPATH=/workspace/work/tools/pylibs`, `LD_LIBRARY_PATH=/workspace/work/tools/lib`, `FONTCONFIG_FILE=/workspace/work/tools/etc-fonts.conf`, `PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright`
  - 래퍼: `/workspace/work/tools/bin/{node,npm,npx,gltf-transform,vitest,eslint,gltfpack,gltf_validator,ktx,toktx,ktx2check,ktxinfo,ktxsc,ktx2ktx2,magick}`
  - 상세 목록: `/workspace/work/tools/README.md`

### 1. 서버 사양 (8항목)

| # | 항목 | 실측 |
|---|---|---|
| 1 | CPU | AMD EPYC 9R14 96-Core Processor, 4 vCPU 할당 (`nproc` = 4) |
| 2 | RAM | 4,023,796 kB (~3.84 GB), MemAvailable 초기 ~1.35 GB. 작업 중 다른 작업 영향으로 0.26~2.56 GB 사이 변동 관측 → 무거운 작업 병렬 실행 금지 |
| 3 | GPU / CUDA | 없음 (`nvidia-smi` 없음, `/dev/nvidia*` 없음) → CPU 전용 Headless 컨테이너 |
| 4 | 디스크 | `/workspace` ext4 254 GB 중 242 GB 가용(재시작 후 영구 보존), `/usr` overlay 1.9 GB, `/tmp` tmpfs 128 MB → 대용량 다운로드·압축 해제는 `/workspace/work/tools/.tmp` 사용 후 비움 |
| 5 | 권한 | `uid=1000`, `sudo` 없음 → 전부 비루트 사용자 공간 설치 |
| 6 | GUI / Headless | `DISPLAY=` 없음, `Xvfb` 없음, `/dev/dri` 없음 (Headless 전용) |
| 7 | 기존 설치 확인 도구 | Python 3.12.16, pip 25.0.1, FFmpeg n9.0.2, Pillow 13.0.0, numpy 2.5.4, opencv-python-headless 5.0.0, playwright 1.65.2, pytest 9.2.0 |
| 8 | OS / 아키텍처 | Linux x86_64, Debian 13 계열, glibc 2.41 (`ldd --version`) |

### 2. 1순위 설치 도구 (실제 실행 검증 완료)

| 도구 | 버전 | 설치 경로 | 실제 실행 테스트 결과 | 주요 사용 기능 | 라이선스 · 상업 이용 |
|---|---|---|---|---|---|
| **trimesh** (Python) | 5.2.5 | `/workspace/work/tools/pylibs/trimesh` | `fridge_B_silver.glb` 로드 성공: geometry 49개, vertices 4,641, faces 3,098, bounds `[-0.455, 0, -0.35]~[0.455, 1.871, 0.45]`, 1.39s / 최대 RSS 64.8MB. 내장 텍스처 PNG 3장(1024×1024×2, 256×128×1) 추출 성공 | GLB/OBJ/STL 로드·경계/면 수 검사·텍스처 추출·메시 가공 | MIT · **가능** |
| **Node.js / npm** | v26.15.1 LTS (Lithium) / 11.21.3 | `/workspace/work/tools/node` | `node --version` v26.15.1, `npm --version` 11.21.3. 총 351MB (node 바이너리 포함) | JS 런타임·npm 패키지 실행 | MIT · **가능** |
| **@gltf-transform/cli** (`gltf-transform`) | 4.5.1 | `/workspace/work/tools/node/lib/node_modules/@gltf-transform/cli` (bin: `tools/bin/gltf-transform`) | `gltf-transform inspect fridge_B_silver.glb` 성공: 2.65s / 최대 RSS 115.8MB. Scene 0, renderVertexCount 9,294 / uploadVertexCount 4,641, 텍스처 3장(Nrm_B·Rgh_B 1024×1024 gpuSize 5.59MB씩, UI_B 256×128), 확장 `KHR_materials_emissive_strength`. `gltf-transform validate` ERROR 0 / WARNING 4(`MESH_PRIMITIVE_GENERATED_TANGENT_SPACE`) | glTF/GLB 검사·최적화·텍스처/메시 가공 | MIT · **가능** |
| **Vitest** | 5.1.2 | `/workspace/work/tools/node/lib/node_modules/vitest` (bin: `tools/bin/vitest`) | `vitest --version` → `vitest/5.1.2 linux-x64 node-v26.15.1` (45MB) | JS/TS 단위 테스트 | MIT · **가능** |
| **ESLint** | 10.17.0 | `/workspace/work/tools/node/lib/node_modules/eslint` (bin: `tools/bin/eslint`) | `eslint --version` → `v10.17.0` (16MB) | JS 코드 정적 검사 | MIT · **가능** |
| **gltfpack** (meshoptimizer) | 1.3 | `/workspace/work/tools/gltfpack/gltfpack` | `gltfpack -i fridge_B_silver.glb -o fridge_B_silver_packed.glb` rc=0, 0.10s / 최대 RSS 10.9MB, **1,625,580 → 1,467,004 bytes (-9.8%)**. `-cc` 옵션 1,452,540 bytes (-10.6%). 결과물 `gltf_validator` 재검증 0 errors / 2 warnings | 메시 양자화·인덱스 최적화, Meshopt/Draco 압축(`-cc`), 텍스처 리사이즈 등 GLB 경량화 | MIT · **가능** |
| **gltf_validator** (Khronos glTF-Validator) | 2.0.0-dev.3.10 (최신 릴리스가 dev/pre-release 태그) | `/workspace/work/tools/gltf-validator/gltf_validator` | `gltf_validator fridge_B_silver.glb` rc=0, 검증 20ms(측정 0.50s / 최대 RSS 17.7MB): **Errors 0, Warnings 4**(`MESH_PRIMITIVE_GENERATED_TANGENT_SPACE` 4건), **Infos 44**(`UNUSED_OBJECT` TEXCOORD_0 44건), Hints 0. `.report.json` 생성 | glTF 2.0 규격 검증·리포트 JSON 생성 | Apache-2.0 · **가능** |
| **KTX-Software** (`ktx`, `toktx`, `ktx2check`, `ktxinfo`, `ktxsc`, `ktx2ktx2`) | 4.4.2 | `/workspace/work/tools/ktx/KTX-Software-4.4.2-Linux-x86_64/bin` (전체 19MB) | 1024×1024 PNG → `toktx --t2 --encode etc1s --genmipmap` rc=0, 1.00s / 최대 RSS 63.8MB, **53,870 bytes** KTX2, `ktx2check` 통과, `ktxinfo`에서 `supercompressionScheme: KTX_SS_BASIS_LZ`, `levelCount: 11` 확인. `--encode uastc --uastc_quality 2 --zcmp 15` rc=0, 0.79s, 491,284 bytes | PNG → KTX2 GPU 텍스처 압축(ETC1S/UASTC)·검증 | Apache-2.0 · **가능** |
| **ImageMagick** | 7.1.2-38 Q16-HDRI | `/workspace/work/tools/imagemagick/squashfs-root` (105MB), 래퍼 `/workspace/work/tools/bin/magick` | 공식 `ImageMagick-7.1.2-38-x86_64.AppImage`를 `--appimage-extract`로 배치. 초기 `AppRun` 실행 시 `libharfbuzz.so.0`, `libfribidi.so.0` 누락 오류 → 기존 workspace의 browserlibs에 있던 두 라이브러리를 `squashfs-root/usr/lib/`에 복사해 번들 자립 실행 성공. `magick -version` 정상(Delegates: png jpeg webp tiff heic openexr freetype raqm zlib 등). 1024×1024 PNG → 512×512 WebP 1,046 bytes(0.43s / 최대 RSS 40.1MB), JPG 7,052 bytes, `magick identify` 정상 | 이미지 변환·리사이즈·포맷 압축·배치 편집 | ImageMagick License (Apache-2.0 계열) · **가능** |

- 참고: `trimesh` 설치 시 pip가 의존성으로 `numpy 2.5.5`를 `pylibs`에 함께 설치(시스템 numpy 2.5.4는 그대로). `env.sh`로 `PYTHONPATH`를 걸면 `pylibs`의 numpy 2.5.5가 우선 사용됨. `pylibs` 전체 145MB.

### 3. 2순위 확인 및 설치

- **Playwright 1.65.2 + Chromium Headless Shell 159.0.8154.6**
  - 실행 파일: `/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell` (기존 경로 확인)
  - `LD_LIBRARY_PATH="/workspace/.libs/root/usr/lib/x86_64-linux-gnu:/workspace/.libs/root/lib/x86_64-linux-gnu"` + `--use-angle=swiftshader --enable-unsafe-swiftshader --no-sandbox`로 실행 성공
  - 테스트: 페이지 로드·WebGL 2.0 컨텍스트 확인·스크린샷 `playwright_test.png` 4,672 bytes 생성, 총 1.92s 소요
  - 라이선스: Apache-2.0 · 상업 이용 가능
- **pytest 9.2.0**: 기존 설치 확인 완료(중복 설치 안 함), MIT.
- **Vitest 5.1.2 / ESLint 10.17.0**: 위 Node 영역에 설치하고 `--version` 출력 확인 완료(MIT). `repo-jiyomi` 미변경 원칙에 따라 프로젝트 테스트·린트 실행은 하지 않음.

### 4. 추가 경량 도구 (Python `/workspace/work/tools/pylibs`)

| 도구 | 버전 | 패키지 용량 | import RSS 증가 | 동작 테스트 결과 | 라이선스 · 상업 이용 |
|---|---|---|---|---|---|
| **psutil** | 7.2.2 | 900KB | +4.2MB | `virtual_memory()` → total 3.84GB / available 0.82GB / percent 78.5, `cpu_count()` 4, `Process().memory_info()` 정상 | BSD-3-Clause · **가능** |
| **fonttools** | 4.69.1 | 35MB | +6.4MB | `/workspace/.fonts/NSKR-Regular.ttf` 로드: fullName "Noto Sans KR Regular", glyph 24,964개, tables 19개 | MIT · **가능** |
| **cairosvg** (+의존성: cairocffi 1.7.1, cffi 2.1.1, tinycss2 1.5.1, cssselect2 0.10.1, defusedxml 0.7.1, webencodings 0.6.1, pycparser 3.12) | 2.9.1 | 약 3.7MB (cairosvg 412K, cairocffi 772K, cffi 884K, _cffi_backend 349K 등) | +22.1MB | **시스템 `libcairo2` 없음 확인** (`ldconfig -p` 및 `/usr/lib/x86_64-linux-gnu`에 `libcairo` 없음 → 기본 상태로는 import 실패). 기존 workspace의 `libcairo.so.2.11804.4`, `libpixman-1.so.0.44.0`, `libXrender.so.1.3.0`, `libxcb-render.so.0.0.0`를 `/workspace/work/tools/lib`(2.1MB)로 복사하고 `env.sh`의 `LD_LIBRARY_PATH`에 등록 → SVG(120×80) → 240×160 PNG 6,191 bytes 변환 성공 | CairoSVG LGPL-3.0-or-later, cairocffi BSD, cffi MIT-0, 나머지 MIT/BSD/PSFL · **가능**(LGPL 동적 링크·고지 조건 준수) |
| **xatlas** | 0.0.11 | 579KB (단일 `.so`) | +2.2MB | cp312 manylinux wheel 설치·호환 성공. `fridge_B_silver` 첫 메시 2개를 멀티 메시 아틀라스(1024)로 패킹: 각 vmap 64, indices 156, UV 0~1 범위, atlas 2개 생성 확인 | MIT · **가능** |
| **OpenImageIO** (`import OpenImageIO as oiio`) | 3.2.3.0 | 20MB | +35.4MB | PyPI 패키지명 `OpenImageIO`로 wheel 설치 성공(`oiio`는 배포 없음). 1024×1024 RGB PNG 읽기(pixels 1024×1024×3, uint8), 64×64 이미지 생성·쓰기 276 bytes 성공 | Apache-2.0 · **가능** |

- 참고: `cairosvg` 의존성으로 `pylibs`에 중복 설치된 Pillow 13.0.0은 삭제하고 기존 시스템 Pillow 13.0.0을 사용함(중복 설치 금지 준수). FFmpeg n9.0.2도 기존 시스템 것을 그대로 사용.
- `pylibs` 전체 145MB (trimesh, numpy 2.5.5, 위 패키지 포함).

### 5. 서버 안정성 기준 및 Blender `-t 2` 메모리·OOM 점검

- 무거운 작업(pip/npm 설치, 이미지·텍스처 변환, Blender)은 동시 실행하지 않고 순차 실행함.
- Blender 4.2.23 LTS(`/workspace/tmp/blender-test/blender/blender`, 변경 없음), `LD_LIBRARY_PATH="/workspace/work/chromedeps:/workspace/.local/lib"`, `-b --factory-startup -t 2`로 실행.
- 0.05초 간격으로 `/proc/<pid>/status`의 VmRSS·VmHWM과 `/proc/meminfo`의 MemAvailable을 샘플링(`/workspace/tmp/tools-test/run_monitored.py`, psutil과 동일 지표).

| 테스트 | 실행 옵션 | 종료 | 소요 | Blender 최대 RSS | MemAvailable 전 → 최소 | 산출물 |
|---|---|---|---|---|---|---|
| GLB export 스모크 (Bevel 큐브 + Subsurf 5단계 평면, 렌더 스레드 2 확인) | `-b --factory-startup -t 2 -P blender_smoke.py` | rc=0 | 4.61s (샘플 91회) | 239.0MB (VmHWM 동일) | 2,556.5 → 1,992.5MB | `blender_smoke_out.glb` 2,764 bytes |
| Cycles CPU 렌더 (160×120, 8 samples) | `-b --factory-startup -t 2 -P blender_render_smoke.py` | rc=0 | 3.23s (샘플 64회) | 311.0MB (VmHWM 동일) | 1,860.3 → 1,624.4MB | `blender_render.png` 12,604 bytes |

- **OOM 없음**: 두 실행 모두 rc=0, 산출물 정상 생성, MemAvailable이 0에 가까워지지 않음. 단 MemAvailable은 다른 작업 영향으로 0.26GB까지 내려간 시점도 관측됨 → Blender 등 무거운 작업은 실행 전 가용 메모리 확인, `-t 2` 유지, 병렬 실행 금지를 권장.
- 기타 도구 최대 RSS(단일 명령 기준): `gltf-transform inspect` 115.8MB, trimesh GLB 로드 64.8MB, `toktx` 63.8MB, `magick` 40.1MB, `gltf_validator` 17.7MB, `gltfpack` 10.9MB.

### 6. 3순위 설치 가능성 검토 (설치 강행 안 함)

- **Material Maker 1.8** (2026-10-25 릴리스, Linux tar.gz 98.9MB): Godot 엔진 기반 GUI·GPU 렌더링 도구. 본 서버는 `DISPLAY`·`Xvfb` 없음, `/dev/dri` 없음, Vulkan ICD(`/usr/share/vulkan/icd.d`) 없음 → 실행·텍스처 베이크 불가로 판단, 미설치.
- **GIMP 3.2.8** (2026-11-02, 공식 x86_64 AppImage, 지원 OS "Debian 13 이상" — 본 서버 glibc 2.41과 일치): `-i --no-interface --batch-interpreter=python-fu-eval -b "..." --quit` 헤드리스 배치 옵션을 제공하므로 AppImage `--appimage-extract`로 비루트 설치 가능성이 있음. 3순위라 미설치이며, 필요 시 배치 보정용으로 도입 가능. 대부분 작업은 ImageMagick 7.1.2 + Pillow/OpenCV/OpenImageIO로 대체 가능.
- **Inkscape**: 공식 Linux AppImage가 존재하나 CLI `--export-type=png`가 빌드에 따라 X11 디스플레이/Xvfb를 요구할 수 있고, 본 서버에는 Xvfb와 root 권한이 없음 → 위험. SVG→PNG 래스터화는 이미 설치·검증한 **cairosvg 2.9.1**로 대체.
- **대체 파이프라인**: Blender 4.2.23 LTS(절차적 재질·베이크) + Python(Pillow·numpy·OpenCV·OpenImageIO·cairosvg·fontTools·trimesh·xatlas) + ImageMagick + glTF 툴체인(gltf-transform·gltfpack·gltf_validator) + KTX-Software(toktx).

### 7. GPU 미보유로 보류된 AI 모델 (미다운로드)

- ComfyUI, Hunyuan3D, Stable Fast 3D 등 이미지·3D 생성 AI 모델은 GPU/VRAM이 필수.
- 본 서버는 `nvidia-smi` 없음·`/dev/nvidia*` 없음·CUDA 미설치 CPU 전용 컨테이너이고 RAM도 3.84GB(가용 ~1.35GB)뿐이라 모델 로드·추론이 불가능 → 다운로드·설치하지 않음.
- 실사형 GLB 제작은 Blender 4.2 절차적 모델링·기존 CC0 GLB·텍스처 파이프라인으로 진행.

### 8. 테스트 산출물 (로컬)

- `/workspace/tmp/tools-test/`: `fridge_B_silver.glb`(원본 복사본), `fridge_B_silver.glb.report.json`, `fridge_B_silver_packed.glb`(+`.report.json`), `fridge_B_silver_packed_cc.glb`, `gt_inspect.txt`, `tex/extract_0_etc1s.ktx2`, `tex/extract_0_uastc.ktx2`, `tex/extract_0_512.webp`, `tex/extract_0_512.jpg`, `tex/extract_0.png`(GLB 내장 텍스처), `blender_smoke_out.glb`, `blender_render.png`, `playwright_test.png`, `pylibs-test/cairosvg_measure.png`, `tex/oiio_write_test.png`
- 재현 스크립트: `run_monitored.py`, `runmeasure.py`, `measure_pylibs.py`, `test_playwright.py`, `blender_smoke.py`, `blender_render_smoke.py`
- 실행법: `source /workspace/work/tools/env.sh` 후 각 래퍼 명령 실행.
