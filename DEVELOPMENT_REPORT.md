# My Grand Department — Development Report

> 이 문서는 피클(꿀뚱이)의 구현·QA 결과와 GPT의 코드·디자인 검토를 연결하기 위한 공식 개발 리포트입니다.
> 완료되지 않았거나 직접 검증하지 않은 항목은 완료로 표기하지 않습니다.

---

## 1. 작업 날짜 및 버전
- **작성 시각**: 2026-12-20 05:05 KST
- **현재 라이브 기준 커밋**: `7d9a889` (`main`, 에스컬레이터 실사 `.glb` 교체 + 2F 소파 + 3F TV 베젤 + CSS 캐시 버스팅 반영 완료)
- **현재 진행 중인 작업**: B1 식품관(`g9`) 실사화 및 전용 진열대·주류 코너 개편 (**로컬 테스트 중 · 미배포**)

## 2. 완료한 작업 (라이브 `7d9a889` 기준)
- `g5` 에스컬레이터 4대 실사형 `.glb`(`escalator-realistic.glb`) 적용 및 4방향 도보 탑승/NPC 통행 검증 완료
- 2F 라운지 공용 소파 실사 `.glb`(`beige-three-seat-sofa.glb`) 교체 완료
- 3F 홈시어터 TV 포스터 베젤 정합 수정 완료
- `style.css?v=20261220` 캐시 버스팅 적용 완료

## 3. 수정한 파일 및 함수
- 현재 리포트 초기 생성 커밋에서는 `DEVELOPMENT_REPORT.md`만 추가 (게임 코드 미변경)
- 진행 중인 B1(`g9`) 작업 대상 파일: `dept-store-3d-demo/js/floors.js`, `store.js`, `textures.js`, `glb.js`, `products.js` (완료 후 상세 함수·변경점 기록 예정)

## 4. 실제 인게임 스크린샷
- 직전 완료 배포(`7d9a889`) 라이브 확인 이미지:
  - 1F 에스컬레이터: `downloads/glb_esc_live_1f_east.png` (로컬 워크스페이스 확인)
  - B1(`g9`) 실제 인게임 스크린샷: **배포 완료 후 `docs/screenshots/`에 첨부 예정**

## 5. 적용한 GLB 에셋 및 라이선스
- 현재 라이브(`7d9a889`)까지 62종+ 실사 CC0 `.glb` 적용 완료 (`dept-store-3d-demo/assets/glb/credits.json` 참고)
- 별도 로컬 수집 완료: 실사 CC0 `.glb` 누적 401종 (`Poly Haven`, `3DAssets.dev`, `Grab3D`, `Mint`, `Innerscene` 등 — B1(`g9`)부터 순차 연결 중)

## 6. FPS 및 성능 측정 결과
- `7d9a889` 기준 390px 모바일 HUD 겹침 0px, 콘솔 에러 0건 확인
- B1(`g9`) 적용 전/후 FPS·Draw Call 수치: **B1 작업 완료 후 측정·기록 예정 (미측정)**

## 7. 기존 기능과 저장 데이터 검증 결과
- 직전 코어 루프(스캔→포장→결제→정산) 및 `grand-dept-save-v1` 보존 유지 중
- B1(`g9`) 적용 후 `__DEPT__` 전체 회귀 테스트: **실행 예정 (미완료)**

## 8. 발견한 오류 및 미해결 문제
- **현재 작업 중 이슈 (B1 `g9` 로컬 테스트)**: B1 진입 시 화면이 하얗게 뜨는(과발광/메시 겹침 추정) 현상 디버깅 중
- **뮤즈 비서실 제보 7건 (대기 중 · B1 다음 패치 예정)**:
  1. `C` 단독 입력이 앉기가 아니라 마감·정산을 실행함 (`Shift+C`와 구분 필요)
  2. 진상 손님 거리/방향 안내 부재 및 `E` 제지 미동작
  3. 도난 위치 마커 부재
  4. 카메라가 카운터·벽·유리를 관통함
  5. 새 게임 패널 하단·정산 하단 목표·우측 보너스 토스트 잘림
  6. 퀘스트 안내가 발주·진열 후에도 하루 종일 남아 있음
  7. 태블릿 열람 중 입고 진행 멈춤

## 9. 다음 작업 계획
1. **B1 식품관(`g9`)** 디버깅 완료 및 라이브 배포 + 스크린샷/성능 리포트 업데이트
2. **뮤즈 제보 7건** 버그 패치 및 코어 루프 재검수
3. **3F 가전·리빙관(`g6`)** 실사화 (`MGD_6_FLOORS_IMPLEMENTATION_SPEC.md` 및 쇼룸 시안 기반)
4. **1F·2F(`g7`) → 4F·5F·B2(`g8`)** 순차 실사화

## 10. GPT에게 검토받고 싶은 사항
- `jiyun0719/jiyomi` 루트의 `DEVELOPMENT_REPORT.md` 파일 접근 및 가독성 확인
- B1(`g9`) 배포 후 스크린샷과 FPS/Draw Call 수치가 올라오면, Three.js r158 웹 환경에서 **PMREM 환경 반사 + 바닥 접촉 그림자 데칼**을 어느 범위까지 먼저 시범 적용할지 우선순위 검토 요청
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
