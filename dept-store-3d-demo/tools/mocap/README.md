# tools/mocap — 3인칭 사장 모캡 오프라인 베이크 (MGD-PLAYER-3P-MOCAP-001)

`assets/models/rocketbox/rocketbox-mocap.glb` 를 다시 굽는 도구 모음. 게임 실행에는 쓰이지 않는다(순수 오프라인 제작 도구).

## 산출물
- `assets/models/rocketbox/rocketbox-mocap.glb` — **382 KB**, 메시·스킨·텍스처 없음(뼈대 노드 80 + 애니메이션 트랙만)
  - 클립 12개(30 fps 키): `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Crouch_Idle_Loop`, `Crouch_Fwd_Loop`,
    `Fixing_Kneeling`, `Kneel_Fix_Loop`(파생 루프), `Jump_Start`, `Jump_Loop`, `Jump_Land`, `Walk_Carry_Loop`
  - 클립당 채널 23 = 본 회전 22 + 골반 위치 1. 손가락 10본은 리타깃에서 뺀다(Rocketbox 의 자연스러운 휴식 손가락 유지).
  - 노드 이름은 Rocketbox 모델의 `Bip01 …` 을 공백→`_` 로 바꾼 것과 동일(`Bip01_Pelvis` 등) → 게임의 `Business_Male_01`(여성 등 16종 공용 리그)에 이름으로 그대로 바인딩된다.

## 원본 (CC0 1.0 · 로그인 불필요)
| 파일 | sha256 | 출처 |
|---|---|---|
| `UAL1_Standard.glb` (7,618,436 B · 43클립) | `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997` | Quaternius Universal Animation Library 1 Standard — https://quaternius.itch.io/universal-animation-library |
| `UAL2_Standard.glb` (8,091,444 B · 43클립) | `8cee20ab1bc55130092447e810e26df22dd2803eccc54f52137a7d54d7ab88a8` | Quaternius Universal Animation Library 2 Standard — https://quaternius.com/packs/universalanimationlibrary.html |

원본 GLB 는 저장소에 넣지 않는다(위 해시의 파일을 로컬에 두고 아래 명령으로 굽는다). 라이선스 원문은 `assets/models/rocketbox/LICENSE-MOCAP.txt`.

## 다시 굽기
```bash
cd dept-store-3d-demo
PW_NODE_MODULES=<playwright-core node_modules> CHROME_PATH=<chrome-headless-shell> \
LD_LIBRARY_PATH=<chrome 의존 lib 경로> \
node tools/mocap/bake_mocap_glb.mjs \
  --ual1 <UAL1_Standard.glb> --ual2 <UAL2_Standard.glb> \
  --out assets/models/rocketbox/rocketbox-mocap.glb --report /tmp/mocap-bake-report.json
```
- `tools/mocap/bake_mocap.html` 이 three.js 로 리타깃·접지 보정을 계산하고(브라우저), `bake_mocap_glb.mjs` 가 GLB 로 기록한다.
- 옵션: `--align arc|none|full`(기본 arc) · `--nofinger 1|0`(기본 1=손가락 제외) · `--noalign <본,…>` · `--clips <A,B,…>`.
- 구운 결과의 실측 통계(발끝 최소 높이·머리/손 높이·클립별 키 수)는 GLB `asset.extras.stats` 와 `--report` JSON 에 들어간다.

## 미리보기·검증 촬영
```bash
# 클립별 45°/옆/정면 컷 + 시간 스윕(연속 컷)
node tools/mocap/shoot_mocap.mjs --out <폴더> \
  --spec "Idle_Loop@0.3@45@Idle_Loop_45.png;…" --sheet "Sprint_Loop@45@8;…"
```
- `tools/mocap/preview_mocap.html` 뷰어가 `Business_Male_01.low.glb` 에 GLB 를 물려 렌더한다(게임 코드와 별개).
- 실제 게임에서의 동작(클립 전환·timeScale)은 `tests/player_mocap_playwright_probe.mjs` 로 확인한다.

## 리타깃 방식 (핵심)
1. **rest 정렬 A(b)**: UAL 은 T-포즈, Rocketbox 는 A-포즈라 rest 만큼 팔이 이미 44° 내려가 있다.
   `targetWorld(t) = (srcWorld(t)·inv(srcRestWorld)) · A(b) · tgtRestWorld` 에서
   `A(b)` = 목표 rest 뼈 방향(자식 뼈로 향하는 월드 벡터) → 소스 rest 뼈 방향으로 옮기는 최소 회전(arc).
   A(b) 를 빼면(구 프로브 `rest-delta` 만) 팔이 어깨에서 44° 더 돌아가 **몸통 뒤로 사라진다**(Crouch_Idle 등).
   뼈 방향 기준 자식은 `T_CHILD`/`S_CHILD` 표로 명시한다 — Rocketbox 는 `Bip01_Spine` 의 첫 자식이 `Bip01_L_Thigh` 라 '첫 자식' 휴리스틱을 쓰면 척추가 143° 틀어진다.
2. **골반 위치**: `tgtRestPelvis + (srcPelvis(t) − srcRestPelvis) × hipScale(0.958)`. 골반은 월드 위치에서 아래 접지 보정을 더한 뒤 부모 rest 역행렬로 로컬 변환.
3. **접지 보정(클립별 모드)**
   - `float`(Idle·Walk·Jog·Sprint): 클립 최저 발끝이 지면보다 8 mm 넘게 뜨면 그만큼 전체를 내림(Sprint −18 mm).
   - `ground`(Crouch_Idle·Crouch_Fwd·Walk_Carry): 전체가 뜬 클립은 평균만큼 내리고, 3 mm 넘게 파고드는 프레임은 발끝이 지면에 닿게 올림.
   - `lift`(Fixing_Kneeling): 3 mm 넘게 파고드는 프레임만 올림.
   - `none`(Jump_Start·Jump_Loop·Jump_Land): 공중 클립 — 게임이 `jumpY` 로 띄우므로 보정하지 않는다(원본의 발끝 −8 cm 는 공중 자세).
4. **파생 루프 `Kneel_Fix_Loop`**: `Fixing_Kneeling`(서기→꿇기→정리→일어서기 5.2s) 중 꿇고 정리하는 1.08~3.74s 구간을 잘라 30 fps 로 다시 샘플링하고,
   뒤쪽 10프레임을 첫 프레임 자세로 smoothstep 수렴시켜 이음매를 없앴다(잔여 이음매 1.2°).
5. 쿼터니언 부호 연속(`q[f]·q[f−1] ≥ 0`) 보장.

## 게임 연결
- `js/player_mocap_motion.js` — 상태→클립·배속·구간 상태 머신(순수 함수). 클립 매핑·timeScale 상수는 여기.
- `js/people.js` — `poseAvatarMocap()`(크로스페이드·배속·구간 적용), `mocapDebugInfo()`, `preloadPeople()` 가 GLB 로드. NPC 경로(`poseSkinned`)는 기존 클립 그대로.
- `js/game.js` — `updatePlayerAvatar()` 가 `stepAvatarMotion()` → `poseAvatarMocap()`, `avatarMotionInfo()` QA API.
- 골반 높이: GLB 는 남성 기준(휴지 0.8952 m). 여성 모델(0.9233 m)은 `attachInner` 이 차이(+0.0281 m)를 계산해 `poseAvatarMocap` 이 mixer.update 뒤 골반 y 에 더한다(발끝 파고듦 방지).
- 단위 검증 `tests/player_mocap_motion_unit_test.mjs` (M1~M12), 실게임 프로브 `tests/player_mocap_playwright_probe.mjs`.
