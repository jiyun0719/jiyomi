# PICKLE_ECONOMY_FIX_REPORT_V2 — 마이 그랜드 디파트먼트 경제 시스템 P0 수정 (V1.1)

> **문서 상태**: `feat/economy-p0` 브랜치 구현·실측 완료 보고 (main 병합·라이브 배포 **미실시**)
> **작성**: 2026-12-20 KST · 피클(꿀뚱이) 백그라운드 작업 `📊-경제-시스템-p0-수정-feat-economy-p0-v1-1`
> **지시 기준**: `/workspace/work/ECONOMY_P0_SPEC_V1_1.md`, `/workspace/work/PICKLE_ECONOMY_FIX_REPORT.md`(1차 초안)
> **테스트 브랜치**: `feat/economy-p0` · **워크트리**: `/workspace/work/repo-jiyomi-economy` (원본 리포 `/workspace/repo-jiyomi`는 무변경)
> **대상 소스**: `dept-store-3d-demo/js/economy.js`(신설), `js/game.js`, `js/products.js`, `dept-store-3d-demo/README.md`
> **실측 환경**: Linux 컨테이너 4 vCPU · RAM 3.84GB · GPU 없는 Headless Chromium(Playwright, `--use-angle=swiftshader`, `?noglb=1` 상품 GLB 비활성) · 모든 무거운 실행은 `/workspace/work/tmp/heavy_exec.lock`(`flock`) 직렬화 + `MemAvailable ≥ 800MB` 확인 후 실행. **실기기 GPU·모바일 수치가 아니다.**
> **R2 개정(2026-12-20)**: GPT 1차 검수(`MGD-008-e0bfdc4-GPT-R1`) 지적 전수 수정 — 커밋 `63a40c6` (코드·단위 테스트) + 본 문서 R2 섹션. 상세: `/workspace/work/MGD-008_PICKLE_R2_REPORT_20261220.md`

---

## 0. R2 개정 섹션 — GPT R1 검수 수정·재검증 (2026-12-20, `63a40c6`)

**범위**: `feat/economy-p0` @ `/workspace/work/repo-jiyomi-economy` 만 수정. `origin/main`(`9a21859`) 병합·라이브 배포 없음, MGD-001 미포함.

### 0.1 R1 지적 수정 요약
| R1 지적 | 수정 | 증빙 |
|---|---|---|
| `collectUnpaid` uid/fromShelfId/boothId 미보존, 로드 시 무조건 반환·중복 가능 | `collectUnpaid`에 3필드 보존. `applySave`가 **원장·통계를 먼저 hydrate**한 뒤 uid 기준 `markReturned` 1회 → 원 매대 복원 → 원 부스 → 실패 시 `overflow` 순으로 복원 | 브라우저 T1 같은 uid 2참조 → 1회만 원 매대 복원(shelf 5→6, restored 1/skipped 1), T2 판매된 uid skipped 1, T3 미등록·비활성 부스 overflow 누적(linen 2→4, ghost 1→2), T4 2회 로드 추가 반환 0, T5 1원·1개 보존 |
| `migrateSave` 불명 창고 cushion N개 → unknownItems 1+N 중복 | `fixBoothPid`는 판별만, 호출부에서 `{from:'booth:'+id, units:N}` 1건만 기록 | 단위 4→units 4·1건 / 브라우저 T11 `bo_unknown` units 4·1건 |
| 불명 발주 → `makeup_cushion` 단정 | 해석되는 발주만 변환, 불명은 원본 `cushion` 유지 + `legacy.unknownItems[{from:'order',boothId,units:1}]` | 단위·T11 |
| holding 중복 점검 | 1건만 기록(중복 없음 확인), 원본 보존 | 단위(units 6·1건) |
| `{v:2}` 불완전 JSON을 정상 main 인정 | `validateSaveData` 신설(필수 필드 + v2 `inv` 하위·`orders` 검사). invalid는 `-corrupt-*` 보관 후 `-prev`→backup 복구 | 단위 / T10 `{"v":2}` 주입 → prev에서 money 123456 복구·main 원문 유지·mainReason `missing_money` |
| v3 강제 다운그레이드 | `readSaveWithRecovery` v>SAVE_VERSION은 `refused/future`(로드 거부·원본 무수정), `migrateSave` 원본 반환, `writeSaveSafely` `future_version` 거부, `readSave`/`applySave`/`clearSave` 가드 | 단위 3건 / T9 v3 주입 → 이어하기 숨김·`save()` false·`clearSave()` 후 원본 유지 |
| `backupLegacySave` 실패 무시 | 결과 객체 `{ok, action}` + 쓰기 후 재읽기 검증. `writeSaveSafely(..., {backupKey})`가 v1 main은 백업 `ok:true` 확인 후에만 쓰기(실패 `legacy_backup_failed`, v1 보존) | 단위(QuotaExceeded) / T11 `setItem` 실패 모의 → `G.legacyBackupBlocked`·save false·main v1 유지, 해제 후 save 성공(backup 980=v1 980바이트) |
| `applyCash` 초과 차감 불변식 위반(잔고 10−20) | `applyCash`: `-min(max(0,money), -amt)`만 기록·차감, 불가 시 기록 없이 0, `G.money = before + applied` | 단위(applied −10·money 0·ledger −10) / T6 동일 |
| 거래 ID 매 호출 새 생성·현금 원장 ID 불일치 | `claimTx(txId, part)` + `recordCash(..., txId)` 동일 ID. `payRegister`는 고객 `c._payTxId` 1회 생성·보관·재시도 동일 ID, `autoSalesForFloor`·`deliverToVipShopper`(sh.txId)·`orderBox`·endDay 인건비/팝업 수수료도 동일 ID 원장·txLog | 단위 / T7 `order-d1-4`=orderId=cashId, `pos-d1-5`, `auto-d1-7`, `vip-d1-8` 모두 txId==cashId·금액==잔고 증감 |
| 발주 만료 L7599 `orders` 선삭제 → 입고 실패 시 소실 | `stepSim`: `deliverBox` 성공 시에만 제거, 실패 시 5초 간격 최대 3회 재시도(retry 저장·복원), 최종 실패 시 `overflow`에 `p.qty` 보존 + `logMove{from:'order',to:'overflow',reason:'deliver_failed'}` + `dayReturnsOverflow`. `deliverBox`는 비표시 부스 거부 | T8 부스 비활성 → retry 1→2 유지 → 3차 실패 후 orders 0·overflow.lipstick 6·dayReturnsOverflow +6·move tx=orderId |
| P1 표준원가/발생·지급 인건비 구분 | `dayProfitSummary`에 `cogsBasis:'standard'`(BY_ID.cost 표준원가 기준, 실제 취득원가는 `daySpend`로 별도), `wages`(발생=dayWagesDue)·`wagesPaid`·`wagesUnpaid`. `endDay`가 `dayWagesDue/dayWagesUnpaid` 기록, 영수증 라벨 `인건비 (발생 기준)`·`판매 상품 원가 (표준원가 기준)`·미지급 행 | 단위 / 회귀 core·save 통과 |
| P1 txSeen/returned 무제한 | `pruneEconomyMaps`: 30일 보관·상한 5000건, `claimTx`가 `{claimed, day}`·`markReturned`가 day 저장, `nextDay`에서 호출 | 단위(30일 경계·상한·최근 중복 방지 유지) |
| P1 자동매출 층별 샘플 10개 이상 | `floor_auto_samples.json` **30샘플**(R1/R2 마스터 1일 ×5층 + 1F 봇 10일 ×2). **정책 변경 없음(승인 대기)** | post-R2 마스터 1일 pageerror 0 |

### 0.2 표 11.1 정정(자동 검산) 및 대사
- `reconcile_day10.py`로 `day10.json` 원본 자동 합산·검산(13/13 true). 정정 3곳: 발주 지출 `1,090,964→930,964`(−160,000), 영업이익 `586,900→586,700`(−200), 현금흐름 `+630,966→+748,736`(+117,770). **시작 50,000 + 748,736 = 종료 798,736.** 나머지 합계(총매출 1,615,700 · 상품가 1,548,600 · 결제 105건 · 수량 229개 · 고객 105명 · 기타보상 230,000 · 원가 860,400 · 인건비 101,000 · 재고손실 67,600)는 원래 값과 일치.
- **전일 종료 → 당일 시작 대사**: 10일 모두 `전일 종료 잔고 == 당일 시작 잔고(준비 전)` (DAY1 50,000 → DAY10 723,324), `시작 + 준비 단계 순변동(-발주-고용) == 영업 시작 잔고`, `영업 시작 잔고 + 당일 현금흐름 == 종료 잔고`.
- **거래 사유별 합계**: 유출 = 발주 지출 930,964 + 고용/해금·투자 65,000(부스 캐셔 2명 15,000×2: DAY1·3 + 진열 직원 수습 35,000: DAY4) + 인건비 실지급 101,000(발생=지급, 미지급 0). 유입 = 매출 1,615,700(상품 1,548,600 + 오픈런 보너스 67,100) + 기타 보상 230,000(퀘스트·순위 상승 보상 등, 긴급 지원금 0건). 순현금흐름 +748,736.
- **R2 재시뮬(`day10_r2.json`)**: 난수로 금액은 다르지만(sales 1,619,200 · pay 94 · qty 193 · spend 978,064 · operatingProfit 579,800 · cashFlow 764,136 · 50,000→814,136) 구조 검산 전부 true·5/5 불변식·pageerror 0.

### 0.3 자동매출 층별 비교 샘플 요약(정책 변경 없음)
| 층 | 채널 | 확률(직원) | 매대 단가 평균(최소~최대) | R1 1일 자동 건/금액/평단 | R2 1일차 자동 건/금액/평단 | R1 실고객 | R2 실고객 | R2 자동 비중 |
|---|---|---|---|---|---|---|---|---|
| B1 | 자동+실고객 | 0.65(8) | 29,090 (3,800~185,000) | 27 / 650,800 / 24,104 | 26 / 763,400 / 29,362 | 0/0/0 | 0/0/0 | 100% |
| 1F | 실고객만 | (0.6, 7) | 55,454 (1,200~320,000) | 0/0/0 | 0/0/0 | 19/57/3,744,100 | 17/57/2,388,400 | 0% |
| 2F | 실고객만 | (0.45, 4) | 61,667 (26,000~129,000) | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0% |
| 3F | 자동+실고객 | 0.55(6) | **579,429 (18,000~2,490,000)** | 22 / 8,256,000 / 375,273 | 21 / **15,389,000** / 732,810 | 1/3/199,300 | 2/5/656,100 | **95.9%** |
| 4F | 자동+실고객 | 0.45(4) | 27,508 (6,500~58,000) | 18 / 427,100 / 23,728 | 17 / 499,100 / 29,359 | 0/0/0 | 0/0/0 | 100% |

→ 자동 발생 건수는 기대치(40회×확률)와 일치하나 3F는 매대 단가 분포(최대 249만 원·평균 57.9만 원) 때문에 일간 826만~1,539만 원으로 과대. 3F·4F 유지/축소/제외·고가 상품 제한·확률 하향은 사용자 승인 대기(변경 없음).

### 0.4 R2 검증 결과
- 단위 테스트 `dept-store-3d-demo/tests/economy_r2_unit_test.mjs`: **19/19 통과**.
- R2 브라우저 QA `qa_economy_r2.py` A1/A2/B/C → `r2.json`: **20/20 통과**(T1~T11, pageerror·console error 0).
- 회귀: core **48/48** · save **26/26** · save2 **3/3** · leave **4/4** · regress(C·Shift+C·WebGL·B1 calls **2,386**) **7/7** · stocker34 **3/3** · day10_r2 불변식 **5/5**.
- 변경 파일: `js/economy.js`(292→450줄) · `js/game.js` · 신규 `tests/economy_r2_unit_test.mjs`. 커밋 `63a40c6` + 본 문서 R2 커밋. 상세 증빙·미검증·승인 대기 항목은 `/workspace/work/MGD-008_PICKLE_R2_REPORT_20261220.md`.

---

## 1. 기준 커밋 및 테스트 브랜치

| 구분 | 값 |
|---|---|
| 기준 커밋 (origin/main) | `9a21859` — `dept-store-3d: DEVELOPMENT_REPORT.md P0+P1 라운드 갱신` (2026-12-20, P0+P1 완료 커밋 `43ee7be`·`fea225f`·`e3f52b7` 포함) |
| 작업 브랜치 | `feat/economy-p0` (worktree `/workspace/work/repo-jiyomi-economy`, 원본 `/workspace/repo-jiyomi` worktree 무변경) |
| 비교용 기준 워크트리 | `/workspace/work/repo-jiyomi-base` (detached `9a21859`) — 수정 전후 동일 조건 비교용 |
| main / 라이브 배포 | **미실시** (사용자 최종 승인 전 금지 규칙 준수). 원격 `feat/economy-p0` 푸시만 허용 범위 |
| 신규 파일 | `dept-store-3d-demo/js/economy.js` (291줄, three/DOM 비의존 순수 모듈) |
| 총 변경 | `js/economy.js` +291 · `js/game.js` +1,022/−224 · `js/products.js` 45줄 변경 · `README.md` 2줄 |
| 금지 항목 준수 | 클로드 신규 경제 기획안·제미나이 신규 UI 미적용, `/workspace/work/asset_factory/` 무수정, 기존 P0+P1 성과(C키·Shift+C·WebGL 복구·층별 GLB 로딩·B1 병합·부티크 `shelf.stand` 월드화·도난 마커·뮤즈 버그 14건) 코드 보존 |

---

## 2. 변경 파일 / 함수

### 2.1 신설 모듈 `js/economy.js` — 공통 처리 구조
| 함수/상수 | 역할 |
|---|---|
| `SAVE_VERSION=2`, `SAVE_KEY_NORMAL/MASTER`, `SAVE_BACKUP_NORMAL/MASTER`, `SAVE_PREV_SUFFIX`, `SAVE_CORRUPT_SUFFIX` | 일반/마스터 세이브·백업 키 분리 |
| `createEconomyState`, `hydrateInv` | 거래/현금/재고 원장 상태(거래 시퀀스, `txSeen`, `returned` uid, `overflow`, `moves`, `cash`, `txLog`, 일일 입출금) |
| `nextTxId`, `claimTx`, `logTx` | 거래 고유 ID(`pos-d1-1`, `auto-d1-2`, `vip-…`, `order-…`, `theft-…`)와 중복 처리 방지 |
| `recordCash`, `applyCash` | 현금 변동 원장(종류·금액·메모·거래 ID) · 일일 `dayCashIn/dayCashOut` |
| `nextItemUid`, `markReturned`, `logMove` | 상품 개체 uid · 동일 상품 참조 중복 반환 방지 · 상품 재고 이동 원장 |
| `overflowAdd/Take` | 재고 반환 실패 시 안전한 임시 보관(삭제 금지) |
| `DAILY_STAT_KEYS`, `resetDailyStats`, `STAT_DEFAULTS` | P0-02 분리 통계 일간 초기화 |
| `migrateSave(d, opts)` | 순수·멱등 세이브 마이그레이션(v1→v2, cushion 소속 판별, 가격 키 정책, `legacy.salesMixed`, `legacy.unrecoverable`) |
| `readSaveWithRecovery`, `writeSaveSafely`, `backupLegacySave` | 손상 세이브 격리·직전본(`-prev`)·백업 복구, 직렬화 검증 후 안전 쓰기, v1 원본 1회 백업 |
| `dayProfitSummary` | 영업이익(발생 기준)과 현금흐름(잔고 증감) 분리 계산 |

### 2.2 `js/game.js` — 항목별 주요 변경
| 커밋 | 주요 함수 |
|---|---|
| 공통 | `takeFromShelf`(basket uid·fromShelfId), `addBeltItem`(uid/fromShelfId/boothId), `payRegister`(판매 uid 확정), `leaveStore`·`closeStore`·`clearFloor`·`purgeCustomers`·`updateCustomers`(인내심 만료)·`resolveTheft`(반환/손실 처리), `returnUnits`/`returnItemUnit`/`returnBasket`/`returnBelt`/`spawnFloorBox`/`inventorySnapshot`/`productDataAudit`, `statsAdd`/`spendCash`/`gainCash`, `orderBox`(발주 ID·현금 원장), `deliverBox`(발주 ID 연결) |
| P0-01 | `autoSalesForFloor`, `autoSaleChanceFor`, `updateFloorSales`, `AUTO_SALE` 상수 |
| P0-02 | `payRegister`, `endDay`(인건비·팝업·순위 보상 원장), `nextDay`(`Econ.resetDailyStats`), `questAward`·`grantRelief`, `dayReceiptBreakdown`, `dayReceiptHtml`, `expense` 12곳 `spendCash` 전환, QA 훅 `dayReport`·`priceReport` |
| P0-03 | `shopperPool`, `spawnVipShopper`, `vipBonusQuote`, `renderVipCard`, `deliverToVipShopper`, `completeVipShopper`, `unlockRewardDecor`, `restoreVipShopper`, 상수 `VIP_BONUS_RATE=4`·`VIP_BONUS_CAP=250000` |
| P0-04 | `products.js` ID·EN·PRODUCT_GLB·BRANDS·BOOTHS 전수 분리, `validateProductData`/`PRODUCT_DATA_AUDIT`, `resolveLegacyProductId`, `migrateLegacySave` |
| P0-05 | `saveGame`(v2), `applySave`(전 필드 복원·발주·운반·바닥 박스·미결제 반환·VIP 복원·마감 모달), `readSave`, `serializeInv`/`collectUnpaid`/`serializeVipShopper`, `endDay`(`dayClosed` 가드) |
| P0-06 | `updateStocker`, `staffGoTo`, `staffTeleportFloor`, `stockerShelfFor`, `stockerReturnUnits`, `staffFloorOfShelf` |
| P0-07 | `resolveTheft`(자유 CCTV+레거시 OR, 재고 반환, 현금 차감 금지), `catchShoplifter`, `shopliftSucceed`, `updateSecurityEvents`, `returnShopliftTaken`, `spawnShoplifter`(층 코드) |
| 추가발견 | `startGame`(D: MASTER 선확정), `startGame`/`applySave`/`buyExpansion`/`admitBrand`/`unlockedShelfPool`/`unlockFloor`(B), QA 훅 `orderRaw`·`qaFloorBox`·`productAudit`·`inventory`·`economyInfo`·`autoSaleForce`·`autoSaleChance`·`vipSpawnFor`·`stockerInfo`·`saveInfo`·`migrateSaveRaw`·`lastTx`·`lastCash` |

### 2.3 `js/products.js` · `README.md`
- `cushion`(chic, 글로우 쿠션) → **`makeup_cushion`**, `cushion`(terra, 린넨 쿠션) → **`linen_cushion`**: 상품 정의 2, `EN` 2, `PRODUCT_GLB` 2(`cosmetic-jar` / `throw_pillows_01_1k`), `BRANDS`(chic·terra `products`), `BOOTHS` `bo_chic` levels 2곳.
- 모듈 로드 시 `validateProductData()`: ID 중복·EN 누락/고아·GLB 키 고아·브랜드/매대 참조 검사(오류 시 console.error + `PRODUCT_DATA_AUDIT`).
- `README.md` L33·L50 pid 표기 갱신. (gitignored QA 스크립트 4종 `qa_pay_pos_patch/live/visual.py`, `qa_scan_fix.py`의 `'cushion'` → `'makeup_cushion'`도 `/workspace/repo-jiyomi/dept-store-3d-demo/`에서 갱신 — 저장소 비추적 파일)

---

## 3. 항목별 커밋 (`9a21859..0f9e6c7`, `feat/economy-p0`)

| # | 커밋 | 내용 |
|---|---|---|
| 0 | `ec35e1d` | 공통 처리 구조: 거래 고유 ID·중복 방지, 현금 원장, 재고 이동/반환 원장(uid 중복 반환 방지), 미결제 반환·overflow 임시 보관, 상품별 수량 스냅샷, 일반/마스터 키 분리 |
| 1 | `90a8f6d` | **P0-04** 상품 ID 충돌 해체 + 자동 무결성 검사 + 구세이브 소속 판별 마이그레이션 |
| 2 | `ff49006` | **P0-01** 층별 자동매출 정상화(재고 차감 후 매출, 정상/세일가, 직원 수→확률, 별도 거래 기록) |
| 3 | `cf063a4` | **P0-02** 판매 통계 분리 + `legacy.salesMixed` 보존 + 영업이익/현금흐름 + 영수증 + 현금 원장 연동 |
| 4 | `a6ddbbc` | **P0-03** VIP 보상(상품가/서비스 보너스 분리, 요청 누적 상한 250,000원 테스트 후보, 완료 시 1회 PT/평판/별점, 혼합 브랜드 귀속, 잠긴 층 제외, 가격 스냅샷) |
| 5 | `82fbea8` | **P0-06** 진열 직원(실제 층 코드·엘리베이터, 플레이어 holding 분리, 실패/취소/가득 참 반환, 삭제 금지) |
| 6 | `322dced` | **P0-05** 세이브 V2(누락 필드·발주·운반·바닥 박스·미결제·VIP 보존, 백업·멱등 마이그레이션·안전 저장·손상 복구, 같은 날 마감 중복 차단) |
| 7 | `721d7e2` | **P0-07** 도난·CCTV(자유 CCTV + 레거시 OR, 층·월드 좌표, 적발 재고 반환, 미적발 재고 손실만·현금 차감 금지, 손실액=실제 차감 수량, 포상 유지) |
| 8 | `c958768` | 추가발견 A·B·C·D (B: B1 잠금↔`zones.food` 일치, D: MASTER 선확정, A 잔여 확인, C P0-07 반영) |
| 9 | `0f9e6c7` | QA 보강: 숨김 부스 반환은 overflow, QA 훅 `orderRaw`·`qaFloorBox` |

---

## 4. 수정 전후 동일 조건 비교 (base `9a21859` vs feat `0f9e6c7`)

동일 스크립트 `qa_before_after.py`를 두 워크트리에서 각각 실행 → `ba_before.json` / `ba_after.json`.

| 항목 | 수정 전 (`9a21859`) | 수정 후 (`feat/economy-p0`) |
|---|---|---|
| 새 게임 `zones.food` (B1 잠금 `floors.B1=false`) | `true` (불일치) | `false` (일치) |
| B1 잠금 상태에서 `admit('cafe')` | **입점 성공** | **차단** |
| 자동매출 1회(3F 램프, `Math.random=0` 동일 조건) | 재고 4→3, **현금 +4,800**(정가 32,000의 15%), `served +1`, `stats.sales +4,800`, `dayAutoCount` 없음 | 재고 4→3, **현금 +32,000**(정가 100%), `served +0`, `stats.sales +0`, 별도 `dayAutoCount +1` |
| VIP **부분** 전달(마지막 요청 상품 매대 비움) | 1종 전달에 **PT +8 · 평판 +0.35 · 별점 +0.08 즉시 지급**, `dayVipPay` 160,000(상품가 4배 보너스 포함·분리 없음) | PT/평판/별점 **0**(완료 전), `dayVipGoods`·`dayVipBonus` 분리(부분 결제만) |
| 계산대 도난 미적발(립스틱 21,000원 1개) | **현금 −21,000**(이중 손실) | **현금 0**, 재고 손실만 기록 |
| 계산대 도난 — 자유 설치 CCTV(같은 층 반경 내 1대) | 적발 0 (미적발) | **적발 1** |
| 영업 마감 시 미결제 벨트 상품 | 창고 재고 +0 (소실) | **창고 재고 +1** (반환) |
| 진열 직원이 박스를 집을 때 플레이어 holding | `null` (초기화·소실) | **유지** |
| 발주 직후 저장(perfume) | `v:1`, orders 필드 없음, 로드 후 입고 0 | `v:2`, orders 1, 로드 후 13초 뒤 **입고 6개** |
| 평판·별점·보안요원·프로모션 저장/복원 | 4.0 / 4.0 / 0 / false (리셋) | **6.5 / 4.6 / 1 / true** 복원 |
| 이름 `master` 입력 후 이어하기 (일반 세이브 day 3 / 마스터 day 9 공존) | 일반 세이브(day 3, ₩111,111) 로드 — **키 선택 오류** | 마스터 세이브(day 9, ₩50,000,000) 로드 |

---

## 5. 실제 브라우저 QA 결과 (QA 14항목)

QA 스크립트: `/workspace/work/qa_economy/` — `qa_economy_core.py`(48/48), `qa_economy_save.py`(26/26), `qa_economy_save2.py`(3/3), `qa_economy_leave.py`(4/4), `qa_economy_regress.py`(7/7), `qa_stocker_34.py`(3/3), `qa_economy_day10.py`(5/5), `qa_before_after.py`, `qa_floor_throughput.py`. 모두 실제 Chromium(Playwright)에서 실행, pageerror 0·console error 0(SwiftShader 고유 `THREE.WebGLProgram: Shader Error` 제외).

| # | 필수 QA 항목 | 판정 | 근거(실측값) | 테스트 구분 |
|---|---|---|---|---|
| 1 | 수정 전후 동일 조건 비교 | **통과** | §4 표 11항목 전부 before≠after(기대 방향) — `ba_before.json`/`ba_after.json` | 정상 플레이 흐름 + 상태 조작(3F 램프·Math.random 고정) |
| 2 | 상품 수량 1개 단위 | **통과** | 자동매출 재고 4→3(±1), 적발 시 벨트 1개 반환 `tx.returned=1`, 인내심 만료 1개 반환 `dayReturns=1`, 발주 상자 `units` 보존, 재고 스냅샷 수량 일치 | QA 훅 강제 + 시뮬레이션 |
| 3 | 현금 변동 1원 단위 | **통과** | POS `moneyDelta=25,200 = lastPay.paid(23,800+1,400tip)`, 자동매출 `dayAutoAmount Δ=unitPrice`, 현금 원장 `pos_sale 25,200`, 영수증 내역 합계=총매출(1원), DAY1~10 `cashFlow = moneyEnd − dayStartMoney` 10/10 | QA 훅(stageCheckout)+실제 `payRegister` 경로, DAY시뮬 |
| 4 | VIP 전체/분할 전달 비교 | **통과** | 전체: 상품가 34,800 + 보너스 139,200 = 174,000, PT +16(서비스 8+완료 3+해금 5), 혼합 브랜드 귀속 chic 160,000/lumiere 14,000. 분할: 부분 전달 PT 0·보너스 128,000, 완료 시 1회(서비스 8·완료 3·해금2 8=19)·총 보너스 139,200(전체와 동일). 상한: 3배 가격 분할 시 1차 보너스 250,000 상한, 2차 보너스 0. 스폰 후 가격 2배 변경 무시(스냅샷 32,000) | QA 훅(`vipSpawnFor`·`vipDeliver`·`setPrice`) 강제 |
| 5 | 발주 직후 저장·새로고침 | **통과** | 저장 `orders=1 remaining≈12s` → 새로고침→이어하기 `orders=1` → 13.3초 후 perfume 6개 입고(창고 `bo_lum`), 재고 총합 46 보존 | 실제 새로고침 + 이어하기 |
| 6 | 직원 운반 중 저장·복원 | **통과** | `stockerCarry{handcream,5}` 저장 → 로드 시 직원 위치 바닥 박스로 보존(floorBoxes 2개), 재고 총합 46 동일 | 실제 새로고침 + 이어하기 |
| 7 | 미결제 고객 퇴장 | **통과** | 인내심 만료: 립스틱 1개 재고 +1·현금 0; 영업 마감: 벨트 2개+장바구니 1개 반환(재고 소실 0, `dayReturns` 4), 벨트 0; 같은 uid 장바구니 복제 시 1회만 반환(`returns=1`, 재고 +1) | QA 훅 강제(patience=0.05, 중복 uid) + 실제 `closeStore` 경로 |
| 8 | 도난 적발/미적발 | **통과** | 미적발: 현금 0, `dayStolenItems=2`, 재고 손실(원가) 30,000, 판매가 참고 53,000, `dayCashLoss=0`; 자유 CCTV 반경 밖(20m)·다른 층 미적발, 같은 층 반경 5m·레거시 존(starter) 적발 `returned=1`; 좀도둑 적발: 포상 2,500(기타 보상), `ev.taken` 반환(재고 원복), 마커 제거; 미적발: 실제 차감 수량(2) 기준 판매가 64,000·원가 37,000, 현금 0 | QA 훅(`stageCheckout shady`·`spawnThief`·`catchThief`) + 시뮬레이션 |
| 9 | 동일 날짜 마감 반복 실행 | **통과** | `endDay` 2회 호출 시 money 불변·`dayClosed=1`; 마감 후 저장 → 새로고침 시 `phase=modal`·결산 모달 복원(재마감·인건비 중복 0); 다음 날 → DAY 2, `dayClosed=0` | QA 훅(`endDayNow`) + 실제 새로고침 |
| 10 | 구버전 세이브 마이그레이션 | **통과** | v1:`bo_chic_0` `cushion`→`makeup_cushion`(2칸), `bo_terra_0`→`linen_cushion`, 미지 매대 `bo_unknown_0`→`legacy.unknownItems` 보존(삭제 안 함); 창고 `bo_chic`→makeup 4·`bo_terra`→linen 3; `prices.cushion=40000`→두 키 복제+정책 기록; `stats.sales 777`→`legacy.salesMixed`(stats.sales 0); v1 원본 `grand-dept-save-v1-backup-normal`과 바이트 일치; 2회 연속 변환 동일(멱등); v1 누락 필드 기본값(rep 4.0·rating 4.0·security 0) + `legacy.unrecoverable` 명시 | 실제 v1 JSON 주입 + 새로고침 |
| 11 | 일반/마스터 모드 분리 | **통과** | 마스터 저장은 `grand-dept-save-master-v1`, 일반 `grand-dept-save-v1` 동시 공존·일반 내용 불변; 이름 `master` 입력 이어하기가 마스터 키 로드(day 9, ₩50M) | 실제 새로고침·2페이지(같은 컨텍스트) |
| 12 | 층별 이동·자동 진열 | **통과** | 마스터 모드: 진열 직원 layers `[-1,1,3,4]` 모두 방문, 비운 매대 보충 B1 `bo_cafe_0` 0→8, 2F `bo_mode_0` 0→7, 3F `bo_maison_0` 0→4, 4F `bo_page_0` 0→4 (테스트 1차 60초에서는 B1·2F 완료 후 3F 진행 중이었고, 집중 테스트에서 336틱에 4개 층 전부 확인) | QA 훅(`stockerInfo`·`clearItems`) + 게임 시뮬 |
| 13 | C키·Shift+C·WebGL 회귀 | **통과** | C: 앉기 ON/OFF, Shift+C 1차=확인만(play), 2차=closing→모달(`dayClosed=1`), 도움말 문구 유지; `WEBGL_lose_context` → `lost=1`·오버레이 표시 → restore → `restored=1`·오버레이 숨김. 기준 커밋 대비 기능 동일(기준은 `dayClosed` 필드만 없음) | 실제 키보드 입력(Playwright)·컨텍스트 API |
| 14 | B1 Draw Call·FPS 회귀 | **통과(참고 수치)** | B1 `?noglb=1` 마스터 1280×800 QA_CAM: **calls 2,381**(기준 `9a21859` 2,386, P1 문서 2,375 대비 ±0.3% 변동 없음), tris 319,894(기준 315,845), `qaRenderBench` 704.6ms(기준 329.0ms — SwiftShader·공유 CPU 부하로 회차 변동 큼), rAF 3초 0.31fps(기준 2.16fps, 노이즈) → **draw call 회귀 없음**, FPS는 헤드리스 노이즈로 결론 불가 | 실제 브라우저 측정(헤드리스) |

**QA 훅 강제 테스트 vs 정상 플레이 테스트 구분**
- 정상 플레이 경로: 새 게임(quickStart)→발주→빠른배달→진열(unify)→손님 계산(플레이어 스캔/결제 또는 부스 캐셔)→마감→다음 날, 실제 reload+이어하기, 키보드(C/Shift+C), WebGL 컨텍스트 소실, DAY1~10 봇(플레이어 계산 응대).
- QA 훅 강제: `autoSaleForce`(확률 무시), `vipSpawnFor`/`vipDeliver`(요청 상품 고정), `setPrice`(3배 가격 상한 시험), `stageCheckout({shady:true})`(계산대 도난 직접), `spawnThief`/`catchThief`, `qaFloorBox`(바닥 박스 생성), `giveBox`, `endDayNow`, `migrateSaveRaw`, `unlockFloor`, `clearItems`(매대 비움). 각 결과 표에 구분 기재.

---

## 6. 현금·재고 보존 검증표

| 시나리오 | 재고(단위) | 현금(1원) | 통계/원장 | 판정 |
|---|---|---|---|---|
| POS 결제 2개(핸드크림 2,800 + 립스틱 21,000, 포장 팁 1,400) | 벨트 2개 → 판매 확정(`returned` 등록), 매대 원재고는 `takeFromShelf` 시 차감 | `+25,200` = paid | `dayPayCount 1`·`dayItemQty 2`·`dayGoods 23,800`·`dayCogs 13,000`·`dayGiftTip 1,400`·현금원장 `pos_sale 25,200`·tx `pos_sale` | 통과 |
| 자동매출 1회(3F 램프 32,000) | 매대 4→3 (**차감 성공 후** 매출), 실패 시 매출 0 | `+32,000`(세일 시 24,000) | `auto_sale` tx qty 1·`dayAutoCount+1`·`dayAutoAmount+32,000`·`served/dayServed +0`·`stats.sales 0` | 통과 |
| VIP 혼합 브랜드 전체(34,800) | 매대 liquidity 각 -1, `sold_vip` 이동 | `+174,000` 결제 + `+15,000` 완료 보상(+장식 해금 20,000/5PT) | `dayVipGoods 34,800`·`dayVipBonus 139,200`·`dayVipPay 174,000`·서비스 보상 1회(`vip-service:<uid>`)·브랜드 귀속 chic 160,000/lumiere 14,000 | 통과 |
| VIP 분할(부분→완료) | 각 1개 `sold_vip` | 부분 `+160,000`(보너스 128,000), 완료 `+14,000`(+보상) | 부분: PT/평판/별점 0·서비스 카운트 0 / 완료: 1회, 총 보너스 139,200 | 통과 |
| VIP 상한(3배 가격 분할 96,000+63,000) | 각 1개 | 1차 상품가 96,000+보너스 250,000=346,000, 2차 63,000(보너스 0) | `bonusPaid 250,000` 상한 고정 | 통과 |
| 계산대 도난 미적발(2개 53,000/원가 30,000) | 벨트 2개 손실 확정(`lost`), 매대 반환 없음 | **변동 0** | `dayStolen 1`·`dayStolenItems 2`·`dayStolenLoss 53,000`(판매가 참고)·`dayInventoryLoss 30,000`(원가)·`dayCashLoss 0` | 통과 |
| 계산대 도난 적발(자유 CCTV 5m/같은 층, 레거시 존) | 벨트 → 매대/창고 반환(`returned=1`) | 변동 0, PT +1 | `dayCaught+1`·tx `theft_caught`·`by cctv_unit/cctv_zone` | 통과 |
| 좀도둑 적발(직접 제지, t>9 상품 2개 집은 뒤) | `ev.taken` 매대로 반환, 마커 제거 | `+2,500`(기타 보상·현금원장) | `dayCaught+1`·`dayOtherIncome 2,500` | 통과 |
| 좀도둑 미적발(t>13) | 실제 차감 수량 2개 손실 | **변동 0** | tx `shoplift_lost` qty 2·value 64,000(=priceOf 1배 합)·cost 37,000·`cashLoss 0` | 통과 |
| 인내심 만료(벨트 립스틱 1개) | 재고 +1 | 0 | `dayReturns 1`·벨트 0 | 통과 |
| 영업 마감(벨트 2 + 장바구니 1) | 재고 +3(소실 0) | 0 | `dayReturns 4`·벨트 0·`phase modal` | 통과 |
| 같은 상품 참조(uid) 벨트+장바구니 중복 | 1개만 반환(재고 +1), 중복 참조는 스냅샷에서만 제거 | 0 | `returns 1` | 통과 |
| 직원 진열 실패(매대 없는 `linen_cushion` 4개) | overflow `linen_cushion +4`, 스냅샷 +4 보존(삭제 0) | 0 | `dayReturnsOverflow 4` | 통과 |
| 저장/복원(발주 대기·운반 상자·바닥 박스·holding·미결제) | 로드 전후 총합 **46 = 46** | 동일 | `S1_inventory_conserved_across_save` | 통과 |
| DAY 1~10 | 일별 `inventory` 스냅샷 기록, `breakdown.sum==total` 10/10, `cashFlow == moneyEnd − dayStart` 10/10, `cogs == breakdown.cogs` 10/10 | — | `day10.json` | 통과 |

---

## 7. 세이브 호환성

- **포맷 버전**: `v: 2` (`Econ.SAVE_VERSION`). 키 이름 유지: 일반 `grand-dept-save-v1` / 마스터 `grand-dept-save-master-v1`.
- **v1 원본 백업(분리 키)**: 로드 시 원본을 `grand-dept-save-v1-backup-normal` / `…-backup-master`에 **1회만** 보존(이미 있으면 유지). 실측 바이트 일치.
- **직전 정상본**: 저장 성공 때마다 직전 raw를 `…-prev`에 보존. **손상 세이브 복구**: 본 키 JSON 파싱 실패 시 원본을 `…-corrupt-<timestamp>`로 보존(삭제 안 함) 후 `-prev` → 구버전 백업 순 복구. 실측: `{broken json` 주입 → `-prev`에서 복구·phase play·손상 원본 키 존재.
- **저장 실패 시 기존 세이브 유지**: `JSON.stringify` → 재파싱 검증 → `setItem` 순; `setItem` 예외(QuotaExceededError 모의) 시 `save()` false 반환, 기존 raw 불변 확인.
- **멱등 마이그레이션**: `migrateSave` 순수 함수(깊은 복사·입력 불변). 같은 raw 2회 변환 결과 완전 동일(`migrateSaveRaw.idempotent=true`).
- **v1 → v2 변환 규칙**
  - 상품: `shelves[].slots` `cushion` → 매대 id `bo_chic*`=`makeup_cushion`, `bo_terra*`=`linen_cushion`; `booths[].stock` → 부스 `bo_chic`=`makeup_cushion`, `bo_terra`=`linen_cushion`; `orders`/`holding` 소속 판별. **소속 불명은 변환·삭제하지 않고 `legacy.unknownItems`에 기록**(해당 슬롯은 비움).
  - 가격: `prices.cushion` 값을 두 새 키에 복제(둘 다 없을 때만), 정책을 `legacy.priceKeyCushion`에 기록.
  - 통계: `stats.sales`(금액·건수 혼용 오염값) → `legacy.salesMixed` 보존, `stats.sales=0`(복원·재계산 안 함).
  - 복구 불가 명시: v1에는 저장된 적 없는 `rep·rating·reviews·lastRank·security·promo·orders·holding·floorBoxes·stockerCarry·vipShopper` → `legacy.unrecoverable` 배열에 기록, 기본값(평판 4.0·별점 4.0·보안 0·프로모션 off)으로 시작.
- **보존/복원 항목(v2)**: money·pt·rep·rating·reviews(최근 60)·lastRank·security·promo·lastDaySummary·dayClosed·open·zones/floors/restrooms/transport/brands/prices/wholesale/difficulty/region/theme/loungeLevel·decor/cctv/cctvUnits/cctvStock/props/propStock/brandStyle·unlocked/rewards/vipDone/vipSeq·staff(stocker/booths)·shelves·booths·stats·legacy·inv(원장·returned·overflow·txSeen)·sale·quest·character·**orders(남은 시간)**·**holding**·**floorBoxes**·**stockerCarry**·**unpaid(baskets/belts → 로드 시 재고 반환)**·**vipShopper(uid·wants·delivered·bonusPaid·serviceRewarded)**.
- **마감 후 저장본**: `dayClosed === day`이면 로드 시 `phase='modal'` + 저장된 결산 모달 복원 → 재마감·인건비 중복 불가. `nextDay()`에서 `dayClosed=0`·일간 통계·원장 일일 입출금 초기화.
- **일반/마스터 분리**: 마스터 모드 자동 저장 금지 유지, 수동 저장은 마스터 키. 이어하기 시 `MASTER`를 `readSave()`보다 먼저 확정(추가발견 D)해 이름 `master` 세션도 마스터 키를 읽는다.
- **기존 코드 보존**: `applySave` 끝 `if (_glbBooted) preloadGLBsForFloor(currentFloorId())` 유지, WebGL 컨텍스트 로스트 오버레이·복구 코드 무변경(회귀 테스트 통과).

---

## 8. 성능 영향

| 지표 (B1, 마스터, 1280×800, `?noglb=1`, QA_CAM `(0,-2.20,13.6 → 0,-2.65,-12.0)`) | 기준 `9a21859` | `feat/economy-p0` | 변화 |
|---|---|---|---|
| Draw calls (`perf().calls`) | 2,386 | **2,381** | −5 (−0.2%) — 회귀 없음 |
| Triangles | 315,845 | 319,894 | +1.3% (손님·상태 변동분) |
| `qaRenderBench(5)` 평균 ms | 329.0 | 704.6 | SwiftShader·공유 CPU(부하 평균 3)로 회차 변동 큼 — 결론 불가 |
| rAF 3초 FPS | 2.16 | 0.31 | 헤드리스 노이즈(기존 문서에서도 0.17~2.57 변동 기록) |
| B1 `floorView` 단독 표시·GLB 층별 로딩 | 정상 | 정상 (`glbFloorInfo`·`gotoFloor('1F'/'B1')` 확인) | 동일 |
| JS 번들 | — | `economy.js` +291줄, `game.js` 순증 약 +800줄(원장 호출·세이브 v2·QA 훅 포함) | 로직 비용은 이벤트 시점(결제·발주·저장) 중심, 매 프레임 루프의 신규 연산 없음(자동매출은 12초 주기 기존 그대로) |
| 세이브 크기 | v1… | v2: 원장 `moves/cash/txLog` 각 최근 300건·`reviews` 60건 상한으로 증가폭 제한(저장 때마다 원장 800건 상한 유지) | 미검증: 장기 10일 이상 원장 누적 시 크기 실측은 미실시 |

---

## 9. 미검증 사항

- 실기기 GPU(모바일·데스크톱) FPS·프레임타임, GLB 전량 로드 상태의 성능 — 헤드리스 SwiftShader 수치만 있음.
- 실제 마우스 포인터락·클릭 스캔·드래그 조작으로의 수동 플레이(모든 계산 응대는 `scanReg/payReg` 훅 호출로 대체).
- 모바일 390×844 레이아웃·터치 UI에서의 영수증 표 추가 행(줄 수 증가) 표시.
- 실제 사람의 10일 장기 플레이 밸런스(DAY 1~10은 자동화 봇 시나리오 1회).
- 3F·4F·B1·5F·B2의 자동매출·도난·CCTV 좌표 조합 전수(1F 계산대 + 3F 자동매출 강제 1회, 자유 CCTV 경계는 1F에서 검증). 마스터 1일 처리량 측정은 실제 고객 표본이 적음(3F 1건, B1/4F 0건).
- `overflow` 임시 보관분을 플레이어가 다시 꺼내 쓰는 UI/동선(현재는 수량 보존·통계 노출만, 자동 재투입 없음). 추후 승인 정책에 따라 복구 동선 필요.
- 발주 대기 `orders`가 여러 건일 때 저장/복원(1건 시나리오만 실측).
- 세이브 총 용량 장기 증가(원장 300건 상한 초과 후) 및 `localStorage` 5MB 근접 시 동작.

---

## 10. 남은 오류 / 알려진 한계

- **오류(실패) 0건**: 모든 QA 스크립트 pageerror 0·console error(Shader 제외) 0.
- 한계 1(설계): 자동매출은 정상가 100% 기준으로 전환됐고 3F 고가 상품(램프·TV 등)에서 매출 기여가 매우 큼(§11.2). 이는 지시서 “정상 판매 단가” 적용 결과이며 밸런스 정책은 §12 승인 필요.
- 한계 2: `stats.dayServed`(응대 손님)는 이제 실제 고객만 집계하고 자동매출은 `dayAutoCount`로 분리됐다. 기존 퀘스트 `dayServed` 목표는 자동매출의 도움을 못 받게 되어 난이도가 사실상 상승(DAY1~10에서 손님 6명 목표 달성은 자동 응대 봇 기준 가능).
- 한계 3: `overflow` 보관분은 재고 스냅샷·`economyInfo().overflowStored`에 보존되지만, 플레이어가 직접 회수하는 UI는 아직 없다(기본적으로 정상 부스가 있으면 booth로 반환되어 발생하지 않음; 비활성 브랜드/부스 없음 상황에서만 발생).
- 한계 4: 영수증 행이 늘어나 모바일에서 스크롤이 길어질 수 있음(레이아웃 미검증).
- 한계 5: 기존 P0+P1 문서의 `dayFloorSales` 명칭은 호환 별칭으로 유지(`dayAutoAmount`와 동일 값으로 적립). 외부 QA가 `dayFloorSales`를 읽어도 동작.
- 한계 6: P1 문서의 예전 `Shift+C` QA는 `dayClosed` 필드가 없던 시절 기준 — 새 필드는 1일 마감 시 1로 설정, 다음 날 0.

---

## 11. DAY 1~10 경제 실측 (일반 모드, 기본 시작 자금 ₩50,000, 자동화 봇)

**시나리오**: 새 게임(일반)·1F 루미에르 부스 캐셔 1명 + (DAY 3 샤넬라 입점 후) bo_chic 캐셔, 매일 필요한 박스만 발주→빠른배달→`unify` 진열, 여유 시 진열 직원 고용(DAY 6부터). 플레이어가 개점 후 계산대를 즉시 스캔·결제하는 것으로 가정(직원 캐셔 없는 계산대 한정). 하루 480초(10:00–22:00)를 dt=0.25 시뮬레이션, 종료 후 `endDay`. 자동매출 0(3F·B1·4F 미해금 1F 진행). 산출: `/workspace/work/qa_economy/day10.json`.

| DAY | 총매출 | 상품가 | 결제건수 | 판매수량 | 고객수 | 자동건/금액 | VIP 상품/보너스 | 기타보상 | 원가 | 인건비 | 발주지출 | 재고손실 | 영업이익 | 현금흐름 | 종료잔고 | 재고총합 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 22,600 | 19,600 | 3 | 7 | 3 | 0/0 | 0/0 | 0 | 10,500 | 2,500 | 18,000 | 0 | 9,600 | −12,900 | 37,100 | 5 |
| 2 | 49,800 | 49,800 | 9 | 16 | 9 | 0/0 | 0/0 | 0 | 26,700 | 2,500 | 19,548 | 3,000 | 17,600 | +27,752 | 64,852 | 5 |
| 3 | 64,600 | 58,600 | 5 | 18 | 5 | 0/0 | 0/0 | 10,000 | 31,500 | 5,000 | 32,940 | 0 | 28,100 | +21,660 | 86,512 | 5 |
| 4 | 59,000 | 59,000 | 10 | 21 | 10 | 0/0 | 0/0 | 15,000 | 31,500 | 13,000 | 25,200 | 1,200 | 13,300 | +800 | 87,312 | 0 |
| 5 | 78,600 | 72,600 | 13 | 27 | 13 | 0/0 | 0/0 | 0 | 38,700 | 13,000 | 39,960 | 3,000 | 23,900 | +25,640 | 112,952 | 1 |
| 6 | 197,100 | 197,100 | 13 | 29 | 13 | 0/0 | 0/0 | 60,000 | 110,900 | 13,000 | 99,028 | 3,000 | 70,200 | +145,072 | 258,024 | 4 |
| 7 | 272,600 | 257,100 | 14 | 29 | 14 | 0/0 | 0/0 | 0 | 143,900 | 13,000 | 182,960 | 27,200 | 88,500 | +76,640 | 334,664 | 9 |
| 8 | 47,500 | 47,500 | 6 | 11 | 6 | 0/0 | 0/0 | 10,000 | 25,600 | 13,000 | 178,640 | 1,200 | 7,700 | −134,140 | 200,524 | 36 |
| 9 | 564,500 | 527,900 | 19 | 47 | 19 | 0/0 | 0/0 | 135,000 | 294,900 | 13,000 | 163,700 | 23,000 | 233,600 | +522,800 | 723,324 | 15 |
| 10 | 259,400 | 259,400 | 13 | 24 | 13 | 0/0 | 0/0 | 0 | 146,200 | 13,000 | 170,988 | 6,000 | 94,200 | +75,412 | 798,736 | 29 |
| 합계 | 1,615,700 | 1,548,600 | 105 | 229 | 105 | 0/0 | 0/0 | 230,000 | 860,400 | 101,000 | **930,964** | 67,600 | **586,700** | **+748,736** | **798,736** | — |

- 검증(10/10): `breakdown.sum == total`, `profit.cashFlow == moneyEnd − dayStartMoney(준비 전)`, `cogs == breakdown.cogs`, pageerror 0.
- **R2 정정(자동 검산 13/13 true)**: 합계 행의 발주지출 `1,090,964→930,964`(−160,000), 영업이익 `586,900→586,700`(−200), 현금흐름 `+630,966→+748,736`(+117,770), 종료잔고 `798,736`(= 시작 50,000 + 748,736). 일별 값과 총매출·결제건수·수량은 원래 값이 맞음. 전일→당일 잔고 대사·거래 사유별 분리표는 상단 R2 개정 섹션 0.2 및 `/workspace/work/MGD-008_PICKLE_R2_REPORT_20261220.md` §6 참조.
- 관찰: 1F 실제 고객·부스 캐셔만으로 DAY 6~10 매출 20~56만 원대, 재고손실(도난)은 DAY 7·9에 각 23,000~27,200원(원가) 발생. VIP 퍼스널 쇼퍼·자동매출은 이 1F 봇 경로에서 0건(발생 확률 이벤트 미발생 또는 잠긴 층 없음). DAY 8 현금흐름 −134,140은 발주 선지출(178,640)이 매출(47,500)보다 큰 날로 정상 계산.

### 11.2 해금 층 자동매출 vs 실제 고객 처리량 (마스터 QA 훅, 1일 480초, `throughput.json`)
| 층 | 실제 고객 POS(건/수량/금액) | 자동매출(건/금액) |
|---|---|---|
| 1F (code 0) | 19건 / 57개 / 3,744,100 | 제외(실고객 AI 전담) |
| B1 (code -1) | 0건 / 0개 / 0 | 27건 / 650,800 |
| 3F (code 3) | 1건 / 3개 / 199,300 | 22건 / 8,256,000 |
| 4F (code 4) | 0건 / 0개 / 0 | 18건 / 427,100 |
| 일 합계 | `dayPayCount 20`·`dayItemQty 60`·`servedCustomers 20`·`dayGoods 3,666,700` | `dayAutoCount 67`·`dayAutoAmount 9,333,900` |

→ 자동매출이 정상가 100%로 바뀐 뒤 3F 고가 상품 자동매출(826만)이 1F 실고객 매출(374만)을 크게 웃돈다. 표본이 1일·고객 20명뿐이고 B1/4F 실제 고객 표본이 0이라 **유지/축소/제거 결정은 추가 표본 후 사용자 승인**이 필요(§12-1).

---

## 12. 사용자 승인 필요 경제 정책 (신규 수치·정책)

1. **자동매출 정책 (P0-01)**: 현재 구현 = 재고 차감 성공 후 정상가(타임세일 중엔 세일가) 100%, 발생 확률 테스트 후보 `12초마다 기본 25% + 부스 직원 1명당 +5%`, 대상 층 = 1F·2F 제외한 해금 층(B1·3F·4F; 5F·B2 매대 없음). 실측상 3F 자동매출이 과대(826만/일) → ① 상한/축소 ② 고가 상품 제외 ③ 3F·4F 자동매출 제거 ④ 확률 하향 중 결정 필요. “B1·3F·4F 유지/축소/제거”는 실고객 처리량 추가 검증 후 결정.
2. **VIP 서비스 보너스 (P0-03)**: 배율 4배(총 결제=상품가×5, 기존 정책 유지), **요청 전체 누적 상한 250,000원**은 테스트 후보. PT 8·평판 +0.35·별점 +0.08은 전체 완료 시 1회(기존과 동일 수치, 시점만 완료로 이동). 완료 보상 ₩15,000+PT 3·장식 해금은 기존 유지. 가격 3배 상한(setPrice)에서 보너스 상한이 실질 캡으로 작동하나, 상품가 자체는 스냅샷 가격×수량이라 고가 상품 요청 시 결제액 자체는 큼 — 가격 스냅샷 정책(스폰 시점 고정) 유지 여부 승인 필요.
3. **도난 처리 (P0-07)**: 미적발 도난은 **재고 손실(원가 기준)만 기록하고 현금 차감 없음**(지시서 반영). 좀도둑 손실액은 실제 차감 수량 × 판매가(1배, 기존 2배 폐지). 적발 포상 ₩4,000(CCTV)/₩2,500(직접·보안) 유지·기타 보상 분리. 영수증은 도난 손실(판매가 참고)·현금 손실(0) 분리.
4. **세이브 V2 포맷·마이그레이션 (P0-05)**: v2 전환, v1 원본 백업 키 분리, 손상 원본 `-corrupt-*` 보관. **이 변경은 v1 세이브를 처음 저장하는 순간 영구 전환**되므로 승인 필요. v1에서 저장된 적 없는 값(평판·별점·리뷰·보안요원·프로모션 등)은 기본값으로 시작(복구 불가 명시).
5. **`overflow` 임시 보관분**: 부스가 없거나 비활성일 때만 발생하는 보관분을 (a) 추후 UI로 회수 가능하게 할지 (b) 자동으로 창고 재투입할지 정책 결정 필요.
6. **라이브 배포**: main 병합 및 GitHub Pages 배포는 사용자 최종 승인 전까지 금지 상태 유지.

---

## 13. 추가 발견 A·B·C·D 재현·수정 결과

| # | 내용 | 재현 결과 | 수정 | 검증 |
|---|---|---|---|---|
| **A** | 1F 부티크 `shelf.stand` 로컬/월드 좌표 불일치 | 기준 `9a21859`(e3f52b7 반영)에서 `buildBoutique` 벽면 `wallStand`·아일랜드 `stand` 모두 `localToWorld` **월드 좌표** 확인. 잔여 로컬 사용처 없음(`browse`·`updateStocker`·`spawnShoplifter`·`makeTheftMarker`·`spawnVipShopper` 전부 `shelf.stand`). `core.json extraA`: 부티크 매대 28개 전부 부스 중심과 거리 ≤8m 이내(불량 0) | 추가 수정 불필요 | 통과(`extraA_boutique_stand_world`) |
| **B** | B1 잠금 상태와 `zones.food` 활성화 불일치 | before: 새 게임 `zones.food=true`·B1 잠금인데 `admit('cafe')` 가능. after: 새 게임 일반 모드 `zones.food=false`, `admitBrand`가 food 브랜드 B1 계약 전 차단, `buyExpansion('b1')` 시 `zones.food=true`+기존 food 브랜드 부스 활성화, `applySave`에서 `zones.food = !!floors.B1` 및 food 부스 미활성, `unlockedShelfPool`에 잠긴 층 제외 필터 추가, 1F 라운지 조명(`setZoneLights('food')`)은 상시 유지로 분리 | `c958768` | 통과(`extraB_food_matches_b1_locked`, before/after H) |
| **C** | 좀도둑 손실 금액과 실제 상품 수량 불일치 | before: `auto` 분기에서 `ev.value=priceOf×2`(미차감), `alert` t>9에서 실제 2개 차감 후 1배 합, 매대 도달 실패(48초) 시 `₩0 도난`으로 성공 처리, `shopliftSucceed`에서 현금 추가 차감. after: 손실액 = 실제 차감 `ev.taken` × `priceOf`(1배) 합, `taken` 0건이면 손실 없이 종료, 현금 차감 없음, 원가 기준 재고 손실 분리 | `721d7e2` | 통과(`P0_07_shoplift_uncaught_actual_units`, `P0_07_shoplift_loss_value_matches_taken`) |
| **D** | 마스터 모드 이어하기 저장 키 선택 오류 가능성 | before: 이름에 `master`를 입력하고 이어하기를 눌러도 `readSave()` 시점엔 `MASTER=false`여서 일반 세이브(day 3)를 읽음. after: `startGame(resume)`에서 `MASTER = WANT_MASTER || isMasterName(typedName)`를 `readSave()`보다 먼저 확정 → 마스터 세이브(day 9, ₩50M) 로드, 일반 세이브 불변 | `c958768` | 통과(`extraD_master_name_resume_uses_master_key`, before/after J) |

---

## 14. 부록 — QA 산출물·재실행

- 스크립트/결과: `/workspace/work/qa_economy/`
  - `qa_economy_core.py` → `core.json` (48/48)
  - `qa_economy_save.py` → `save.json` (26/26), `qa_economy_save2.py` → `save2.json` (3/3)
  - `qa_economy_leave.py` → `leave.json` (4/4)
  - `qa_economy_regress.py` → `regress_after.json` (7/7) / `regress_before.json` (6/7 — 기준은 신규 `dayClosed` 필드만 없음)
  - `qa_stocker_34.py` → `stocker34.json` (3/3)
  - `qa_economy_day10.py` → `day10.json` (5/5 invariants)
  - `qa_before_after.py` → `ba_before.json` / `ba_after.json`
  - `qa_floor_throughput.py` → `throughput.json`
- 재실행 예: `flock /workspace/work/tmp/heavy_exec.lock python3 -u /workspace/work/qa_economy/qa_economy_core.py` (스크립트 내부에서 `qa_lab.py` 로컬 서버 8765 포트 사용, 워크트리 `/workspace/work/repo-jiyomi-economy/dept-store-3d-demo` 서빙).
- `qa_lab.py`는 `.gitignore(*.py)` 대상이라 워크트리에만 복사(커밋 안 됨). `__pycache__/qa_lab.cpython-312.pyc`는 커밋 전 원복.
- 커밋 목록: `ec35e1d` → `90a8f6d` → `ff49006` → `cf063a4` → `a6ddbbc` → `82fbea8` → `322dced` → `721d7e2` → `c958768` → `0f9e6c7` (+ 본 리포트 커밋) on `feat/economy-p0` (base `9a21859`).

*문서 끝.*
