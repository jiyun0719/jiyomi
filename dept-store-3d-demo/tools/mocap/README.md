# tools/mocap — 3인칭 사장 모캡 오프라인 베이크 (MGD-PLAYER-3P-MIXAMO-001)

`assets/models/rocketbox/rocketbox-mocap.glb` 를 다시 굽는 도구 모음. 게임 실행에는 쓰이지 않는다(순수 오프라인 제작 도구).

## 산출물
- `assets/models/rocketbox/rocketbox-mocap.glb` — **437 KB (447,436 B)**, 메시·스킨·텍스처 없음(뼈대 노드 80 + 애니메이션 트랙만)
  - 클립 12개(30 fps 키): `Idle_Loop`, `Walk_Loop`, `Jog_Loop`, `SlowRun_Loop`, `Run_Loop`, `Kneel_Idle_Loop`,
    `Crouch_Walk_Loop`, `Carry_Walk_Loop`, `Carry_Idle_Loop`, `Jump_Start`, `Jump_Loop`, `Jump_Land`
  - 클립당 채널 23 = 본 회전 22 + 골반 위치 1. 손가락 본은 리타깃에서 뺀다(Rocketbox 의 자연스러운 휴식 손가락 유지 → 과도한 갈고리 굽힘 방지).
  - 노드 이름은 Rocketbox 모델의 `Bip01 …` 을 공백→`_` 로 바꾼 것과 동일(`Bip01_Pelvis` 등) → 게임의 `Business_Male_01`(여성 등 16종 공용 리그)에 이름으로 그대로 바인딩된다.

| 클립 | 원본 FBX (Mixamo 라이브러리 이름) | 길이 | 키 | 접지 모드 | 보정 전→후 발끝 최저(m) | 자연 속도(m/s)¹ | 게임 상태 · timeScale |
|---|---|---|---|---|---|---|---|
| `Idle_Loop` | `Breathing_Idle.fbx` (Breathing Idle) | 9.9333s | 299 | plant | −0.0068 → 0.0024 | 0 | `idle` ×1 |
| `Walk_Loop` | `Walking.fbx` (Walking — Male Standard Walk) | 1.2333s | 38 | plant | −0.0012 → 0.0024 | 0.969 | 대체 클립(미사용) — 3.6 m/s 에 3.7배 필요 |
| `Jog_Loop` | `Jogging.fbx` (Jogging — 3사이클) | 2.5667s | 78 | plant | −0.0262 → 0.0024 | 1.645 | 대체 클립(미사용) |
| `SlowRun_Loop` | `Slow_Run.fbx` (Slow Run Forward) | 0.7333s | 23 | plant | −0.0296 → 0.0024 | 2.748 | 대체 클립(미사용) |
| `Run_Loop` | `Running.fbx` (Running — Running Forward Quickly) | 0.7s | 22 | plant | −0.0249 → 0.0024 | 3.348 | `walk` ×1.075 · `sprint` ×1.673 |
| `Kneel_Idle_Loop` | `Kneeling_Idle.fbx` (Kneeling Idle) | 4.2667s | 129 | none | 0.0886 → 0.0886 (무릎 0.0477) | 0 | `crouchIdle` ×1 |
| `Crouch_Walk_Loop` | `Crouched_Walking.fbx` (Crouched Walking — Crouched Walk) | 1.0333s | 32 | ground | −0.0010 → −0.0016 | 1.244 | `crouchWalk` ×1.5 (1.9/1.244=1.53 상한) |
| `Carry_Walk_Loop` | `Box_Walk_Arc.fbx` (Box Walk Arc — Walking In A Left Arc Carrying A Box) | 1.2333s | 38 | ground | −0.0205 → −0.0016 | 1.048 | `carry` ×1.5 (3.6/1.048=3.44 상한) |
| `Carry_Idle_Loop` | `Box_Idle.fbx` (Box Idle — Carrying A Box) | 6.3s | 190 | plant | −0.0111 → 0.0024 | 0 | `carryIdle` ×1 |
| `Jump_Start` | `Unarmed_Jump.fbx` (Unarmed Jump — Jumping And Landing In Place) f23~45 | 0.7333s | 23 | none | (공중 클립) | — | `jumpStart` ×1.125 (0.7333/0.652s) |
| `Jump_Loop` | `Unarmed_Jump.fbx` f31~37 파생 루프 | 0.2s | 7 | lift | 0.2607 (공중) | — | `jumpLoop` ×1.25 |
| `Jump_Land` | `Unarmed_Jump.fbx` f45~66 | 0.7s | 22 | lift | −0.0016 → −0.0008 | — | `jumpLand` ×1.15 (0.609s 유지) |

¹ 자연 속도 = 인플레이스 클립의 접지 구간에서 발끝이 몸통 뒤로 미끄러지는 속도(중앙값) × 리타깃 다리 비율 0.894 — 타깃(게임 m) 스케일 기준. GLB `asset.extras.stats[clip].srcStride.naturalMps` 와 `js/player_mocap_motion.js` 상수의 근거.

## 원본 (Adobe Mixamo · mixamo.com · 지윤 계정 로그인 세션에서 2027-01-02 내려받음)
모두 **Format: FBX Binary(.fbx) · Skin: Without Skin · Frames per Second: 30 · Keyframe Reduction: none · In Place 체크**(`Box_Walk_Arc.fbx` 만 Mixamo 에 In Place 옵션이 없어 루트 모션 포함 → 베이크에서 전진·요우 제거).

| 파일 | 바이트 | sha256 | Mixamo 표기 |
|---|---|---|---|
| `Breathing_Idle.fbx` | 1,107,456 | `ea713077ff03490793ecd37e85f67069313dc1890e780efb5a88bcd0fcb3ac39` | Breathing Idle |
| `Walking.fbx` | 400,944 | `fc62e0bac5a1e67b7029578b799b04d4a822f4d5121e6bf87ae327c65d30f72f` | Walking — Male Standard Walk |
| `Jogging.fbx` | 547,936 | `b0716686472dcab7ea9e6493c6a56ff5666bd46b200bf63e49fa60c26c7a5064` | Jogging |
| `Slow_Run.fbx` | 345,584 | `f4004be35cb7d428b374ad206188a3e594d3e15fc06f988654b9cd0fac37b3a6` | Slow Run — Slow Run Forward |
| `Running.fbx` | 340,288 | `54f01a5558d11df9ec20c089066683d2ec24b18bcddd7c944c18649642b67f9a` | Running — Running Forward Quickly |
| `Kneeling_Idle.fbx` | 623,456 | `b1cca5dfad20f629d68f0cbadb7dedfe1c48839fa2602314a48152accf1afe7a` | Kneeling Idle |
| `Crouched_Walking.fbx` | 346,112 | `7a4a7d99da12b6186f80c359409c043866c5670b6ffe4ffcb46f63ea3e081e8d` | Crouched Walking — Crouched Walk |
| `Box_Walk_Arc.fbx` | 395,616 | `56be7f5d3ad2eb3e856de4bff1b68750aab0a2d2f3c6a193a86a5ba1cb0b9893` | Box Walk Arc — Walking In A Left Arc Carrying A Box |
| `Box_Idle.fbx` | 771,712 | `ef32fee8735bfa1e79cf1afb98b1e8f2bffa13e3ef771688548843de9b2d962f` | Box Idle — Carrying A Box |
| `Unarmed_Jump.fbx` | 527,024 | `2b56ab5b7bf60df84eff93221e36cb79a3adffe3b61cc9bd950c8a9a09d1069d` | Unarmed Jump — Jumping And Landing In Place |

원본 FBX 는 저장소에 넣지 않는다(위 해시의 파일을 `/workspace/downloads/mixamo-clips/` 에 두고 아래 명령으로 굽는다). 라이선스 원문은 `assets/models/rocketbox/LICENSE-MOCAP.txt`.

## 다시 굽기
```bash
cd dept-store-3d-demo
PW_NODE_MODULES=<playwright-core node_modules> CHROME_PATH=<chrome-headless-shell> \
LD_LIBRARY_PATH=<chrome 의존 lib 경로> \
node tools/mocap/bake_mocap_glb.mjs \
  --fbx /workspace/downloads/mixamo-clips \
  --out assets/models/rocketbox/rocketbox-mocap.glb --report /tmp/mixamo-bake-report.json
```
- `tools/mocap/bake_mocap.html` 이 three.js `FBXLoader` 로 Mixamo FBX 를 읽어 리타깃·요우 보정·공중 평탄화·접지 보정을 계산하고(브라우저), `bake_mocap_glb.mjs` 가 GLB 로 기록한다.
- 옵션: `--align arc|none|full`(기본 arc) · `--noalign <본,…>` · `--clips <클립,…>`.
- 구운 결과의 실측 통계(발끝·무릎·머리·손·손끝 좌표, 자연 속도, dy 궤적)는 GLB `asset.extras.stats` 와 `--report` JSON 에 들어간다.
- 구조 확인용 프로브: `node tools/mocap/probe_fbx.mjs --dir <fbx 폴더> --out probe.json --summary 1` (FBX 뼈대·rest·클립별 골반/발끝/손 궤적 덤프 — `probe_fbx.html`).

## 미리보기·검증 촬영
```bash
# 클립별 45°/옆/정면 컷 + 시간 스윕(연속 컷) · --carry 1 이면 CARRY_BOX 상자를 함께 띄운다
node tools/mocap/shoot_mocap.mjs --out <폴더> [--carry 1] \
  --spec "Idle_Loop@0.3@45@Idle_45.png;…" --sheet "Run_Loop@45@8;…"
```
- `tools/mocap/preview_mocap.html` 뷰어가 `Business_Male_01.low.glb` 에 GLB 를 물려 렌더한다(게임 코드와 별개).
- 실제 게임에서의 동작(클립 전환·timeScale)은 `tests/player_mocap_playwright_probe.mjs` 로 확인한다.

## 리타깃 방식 (핵심)
1. **소스**: Mixamo `mixamorig*` 65본(T-포즈 rest · 단위 cm · +Z 정면) → Rocketbox `Bip01_*` 22본(+손가락 제외). 표는 `bake_mocap.html` 의 `SRC`/`T_CHILD`/`S_CHILD`.
2. **rest 정렬 A(b)**: Mixamo 는 T-포즈, Rocketbox 는 A-포즈(팔 44° 내림). `targetWorld(t) = C(t) · (srcWorld(t)·inv(srcRestWorld)) · A(b) · tgtRestWorld`, `A(b)` = 목표 rest 뼈 방향 → 소스 rest 뼈 방향 최소 회전(arc).
   뼈 방향 자식은 `T_CHILD`/`S_CHILD` 표로 명시한다 — Rocketbox 는 `Bip01_Spine` 의 첫 자식이 `Bip01_L_Thigh` 라 '첫 자식' 휴리스틱을 쓰면 척추가 143° 틀어진다.
3. **요우 보정 C(t)**: Mixamo 클립은 기본 방향이 정면(+Z)에서 살짝(3~6°) 또는 크게 틀어져 들어온다.
   - `face:'fix0'` — 첫 프레임 골반 요우를 0 으로(전 클립 공통).
   - `face:'unwind'` — 매 프레임 요우를 0 으로(`Carry_Walk_Loop` ← Box Walk Arc: 27° 쌓이는 아크 + 전진 139 cm 제거, `removeTravel`).
   - **`Crouched_Walking.fbx` 는 클립 전체가 왼쪽 43° 틀어진 채** 들어와 `fix0` 로 정면 보정했다(없으면 게임에서 43° 비스듬히 걷는다 — 프로브에서 발견).
4. **골반 위치**: `tgtRestPelvis + C·(srcHips(t) − srcRestHips) × cmToM(0.00894 = m/cm × 다리비율 0.894)`.
   `Crouched Walking`(요우 보정) 은 수평 변위가 43° 돌아가 있으므로 C 회전을 같이 적용한다.
5. **Jump 공중 평탄화**: Mixamo `Unarmed Jump` 는 공중 정점(f34)에서 골반이 원본 +42 cm 솟는 진짜 점프(무릎 접기 tuck)다. 게임은 `jumpY`(vy 4.4 · g 13.5 → 0.652 s · 최고 0.72 m)로 띄우므로 **f24~44 골반 y 를 휴지 높이(0.8952 m)로 평탄화**해 이중 상승을 막았다(공중 구간은 접지 보정도 하지 않는다).
   파생 3클립: `Jump_Start` = f23~45(마지막 접지~착지 접지 0.7333 s · 정점 f34 가 게임 공중 정점 0.326 s 에 정확히 대응), `Jump_Loop` = f31~37(0.20 s · 정점 중심 루프, 뒤 3프레임을 첫 자세로 smoothstep 수렴, 이음매 3.46°), `Jump_Land` = f45~66(착지 흡수~기립 0.70 s · Start 마지막 프레임 f45 와 같은 자세에서 시작해 이음매 0°).
   (구 `Jump.fbx` — Jumping In Place 는 공중에서 팔을 좌우로 크게 벌리는 파쿠르 폼이라 `Unarmed Jump` 로 교체했다. `Jump.fbx` 는 원본 폴더에 남아 있지만 베이크에는 쓰지 않는다.)
6. **접지 보정(클립별 모드)**
   - `plant`(Idle·Walk·Jog·SlowRun·Run·Carry_Idle): 클립 전체를 통째로 올리거나 내려 최저 발끝이 지면(rest 발끝 0.0024 m)에 닿게 한다(일정 shift → 골반 출렁임 없음). Mixamo 리타깃 원본은 0.7~3.2 cm 파고들었다.
   - `ground`(Crouch_Walk·Carry_Walk): 평균 파고듦만큼 통째로 올리고, 남는 파고듦은 프레임별 보정 + 3탭 스무딩 + 4 mm 초과분만 재보정(골반 튐 ≤ 4 mm).
   - `lift`(Jump_Source 접지 구간·Jump_Loop·Jump_Land): 파고드는 프레임만 올림(내리지 않음).
   - `none`(Kneel_Idle_Loop·Jump_Start): 그대로. **꿇기는 원본(Kneeling Idle)의 무릎 2.7 cm·발끝 8.9 cm 관계를 유지**해야 한다(무릎을 0 으로 내리면 무릎이 바닥에 4.6 cm 박힌다).
7. 쿼터니언 부호 연속(`q[f]·q[f−1] ≥ 0`) 보장.

## 게임 연결
- `js/player_mocap_motion.js` — 상태→클립·배속·구간 상태 머신(순수 함수). 클립 매핑·timeScale 상수는 여기(`MOCAP.RUN_NATURAL 3.348` 등).
- `js/people.js` — `poseAvatarMocap()`(크로스페이드·배속·구간 적용), `mocapDebugInfo()`, `preloadPeople()` 가 GLB 로드. NPC 경로(`poseSkinned`)는 기존 클립 그대로.
- `js/game.js` — `updatePlayerAvatar()` 가 `stepAvatarMotion()` → `poseAvatarMocap()`, `avatarMotionInfo()` QA API. 3인칭 든 상자(`carryAvatar`)는 Mixamo 상자 들기 자세 실측에 맞춘 **0.58 × 0.36 × 0.20 m · 중심 (0.03,1.04,0.26)**.
- 골반 높이: GLB 는 남성 기준(휴지 0.8952 m). 여성 모델(0.9233 m)은 `attachInner` 이 차이(+0.0281 m)를 계산해 `poseAvatarMocap` 이 mixer.update 뒤 골반 y 에 더한다(발끝 파고듦 방지).
- 단위 검증 `tests/player_mocap_motion_unit_test.mjs` (M1~M14), 실게임 프로브 `tests/player_mocap_playwright_probe.mjs`.
