# 3D Kit

그림이나 3D 파일을 `input` 폴더에 넣으면, **같은 조명·카메라로 찍은 사진과 웹용 3D, three.js 갤러리**를 자동으로 만들어 주는 도구예요. 어떤 물체든 쓸 수 있어요. 석고상처럼 모두 같은 석고색으로 통일하는 프리셋도 들어 있어요.

2026 폴리텍 졸업전시 웹사이트의 학생 석고상을 만들던 과정을 자동화하면서 시작했어요. 자세한 과정과 배경은 [docs/제작과정.md](docs/제작과정.md)에 있어요.

```
input/이름.png ──▶ ① 3D 만들기 (Hyper3D, 크레딧 사용)
input/이름.glb ──▶ (이미 있는 3D를 넣으면 ①을 건너뜀)
                    ▼
                   ② 통일 촬영 (Blender)                 → output/이름/preview.png
                   ③ 웹용 3D (면 줄이기·압축, 석고면 석고색)  → output/이름/이름.glb
                   ④ 웹용 사진                             → output/이름/이름.webp
                   ⑤ 비교표 (원본 ↔ 결과)                   → output/_비교표.png
                   ⑥ three.js 갤러리 + 3D 뷰어              → output/index.html  (npm run view)
                   ⑦ (선택) 다른 프로젝트로 복사
```

## 프리셋

| 프리셋 | 색 | 촬영 | 쓰임 |
|---|---|---|---|
| `original` (기본) | 3D의 원래 색·재질 그대로 | 3/4 각도, 가로·세로 모두 화면 안에, 1024×1024 | 모든 물체 |
| `plaster` | 모두 같은 따뜻한 석고색 (원래 무늬는 밝기만) | 정면, 높이를 맞춰 크기 통일, 960×1120 | 석고상·조각 전시 |

전체 기본은 `kit.local.json`의 `"preset"`으로, 항목마다 다르게 하려면 `"items": { "이름": { "preset": "plaster" } }`로 정해요. `kit.config.json`의 `presets`에 나만의 프리셋을 더 만들 수도 있어요.

## 준비

| 필요한 것 | 비고 |
|---|---|
| [Node.js](https://nodejs.org) 20 이상 | |
| [Blender](https://www.blender.org/download/) 4.0 이상 | 5.2에서 확인했어요. 기본 위치에 설치하면 자동으로 찾아요 |
| Hyper3D API 키 (선택) | 그림만 넣어서 3D까지 만들 때 필요. 없으면 `.glb`를 직접 넣어요 |

```
git clone https://github.com/socutesubin-debug/3D_kit.git
cd 3D_kit
npm run setup        ← 설치 + 준비 점검
```

API 키를 쓸 때는 `.env.example`을 `.env`로 복사하고 `HYPER3D_API_KEY=`에 키를 넣어요. 키는 [Hyper3D API 대시보드](https://hyper3d.ai/workspace/api-dashboard)에서 받아요.

> ⚠️ **API 등급 제한**: Gen-2.5-High 같은 높은 등급은 API에서 **Business 이상(Full API) 요금제**가 필요해요. Creator 요금제는 Gen-2.5-Extreme-Low, Gen-2.5-Low만 쓸 수 있어요. 요금제가 낮으면 `kit.local.json`에서 `generation.tier`를 낮추거나, Hyper3D 웹사이트·Claude(MCP)로 만든 `.glb`를 넣어 주세요.

## 쓰는 법

### 1. 파일 넣기

`input` 폴더에 넣어요. **파일 이름이 그대로 결과 이름이 돼요.**

- `이름.png` (또는 jpg, webp): 배경이 투명한 정면 석고상 그림 → Hyper3D로 3D를 만들어요
- `이름.glb`: 이미 만든 3D → 만들기 단계를 건너뛰어요 (크레딧 안 씀)
- 둘 다 넣으면 3D는 `.glb`를 쓰고, 그림은 비교표에만 써요

### 2. 실행

| 명령어 | 하는 일 |
|---|---|
| `npm run make` | input의 모든 파일 처리. 새로 3D를 만들 그림이 있으면 **크레딧을 쓰기 전에 물어봐요** |
| `npm run make -- 이름1 이름2` | 몇 개만 처리 |
| `npm run make -- --yes` | 묻지 않고 바로 만들기 |
| `npm run make -- --force` | 촬영·웹용 파일을 처음부터 다시 만들기 (3D 생성은 다시 안 함) |
| `npm run watch` | **input 폴더를 지켜보다가 파일이 들어오면 자동 처리** (끄려면 Ctrl + C) |
| `npm run view` | **three.js 갤러리를 브라우저로 열기** (http://127.0.0.1:8790) |
| `npm run status` | 항목별 진행 상황 |
| `npm run sheet` | 비교표만 다시 만들기 |
| `npm run deliver` | 결과를 다른 프로젝트로 복사 (아래 "다른 프로젝트로 보내기") |
| `npm run doctor` | 준비 상태 점검 |

`watch`는 크레딧이 드는 3D 생성을 자동으로 하지 않아요. 그림만 넣은 파일은 "생성 대기"로 알려 주니, `npm run make`로 승인해 주세요. 자동으로 만들게 하려면 `kit.local.json`에 `"generation": { "autoApprove": true }`를 넣어요.

### 3. 결과 확인

`output/_비교표.png`에서 원본 그림과 결과를 나란히 보고, 마음에 안 드는 항목만 설정을 바꿔서 `npm run make`를 다시 실행해요. **바뀐 단계만 다시 만들어요.** 3D 생성은 다시 하지 않아서 크레딧이 들지 않아요.

**갤러리 (`npm run view`)**: 모든 결과를 카드로 보여 주고, 누르면 3D 뷰어가 열려요. 끌어서 돌리기, 휠로 확대, 자동 회전, ← → 다음 항목, GLB 받기가 돼요. `index.html#이름`으로 열면 그 항목이 바로 열려서 항목별 링크로 쓸 수 있어요. three.js 0.160.0을 CDN에서 불러와요. `output` 폴더를 통째로 웹 호스팅에 올리면 그대로 온라인 전시가 돼요. 파일을 더블클릭해서 열면 브라우저 보안 때문에 3D가 안 열려요.

```
output/
  index.html           three.js 갤러리 + 3D 뷰어
  _비교표.png          원본 ↔ 결과 한 장
  이름/
    raw.glb            Hyper3D 원본 (약 25~30MB)
    preview.png        통일 촬영 960×1120 투명
    이름.glb           웹용 3D (약 1MB)
    이름.webp          웹용 사진 (약 50KB)
    state.json         진행 기록 (Hyper3D 작업 번호 포함)
```

## 설정

`kit.config.json`이 기본값이에요(저장소에 올라감). 내 컴퓨터에서만 바꿀 값은 `kit.local.json`에 적어요(올라가지 않음). 예시는 `kit.local.example.json`이에요.

### 항목별 조정 (`items`)

```json
{ "items": { "학생A": { "preset": "plaster", "texMix": 0.5 }, "학생B": { "preset": "plaster", "texMix": 0.7, "cut": true }, "의자": { "view": "front" } } }
```

| 값 | 뜻 | 언제 |
|---|---|---|
| `preset` | 이 항목의 프리셋 (`original`, `plaster`, 직접 만든 것) | |
| `view` | `front` 정면 / `three-quarter` 3/4 각도 | 프리셋 각도가 안 맞을 때 |
| `texMix` (0~1, 기본 1.0) | (plaster) 원래 무늬를 남기는 정도. 1.0 = 눈동자·눈썹이 또렷함, 0.5 = 고전 석고상 느낌 | 진한 머리색, 검은 선글라스가 튀면 낮춤 |
| `cut` (true/false) | 받침대 아래 네모 받침 잘라내기 | 3D에 네모 받침이 더 붙어 나왔을 때 |
| `prompt`, `tier` | 이 항목만 다른 Hyper3D 프롬프트·등급 | |

### 전체 모양 (`style`, `render`, `build`, `thumb`)

프리셋이 이 값들 위에 덮어써요.

| 묶음 | 주요 값 | 기본 |
|---|---|---|
| `style` | `color` (original/plaster), `ivory` 석고색(선형 RGB), `roughness`, `subsurface` | 원래 색 / 석고는 `[0.74, 0.66, 0.54]` |
| `render` | 촬영 크기, 샘플 수, 렌즈, 화면 채우는 비율, `view`, `fit` (both = 가로·세로 모두 / height = 높이만) | 1024×1024, 96, 85mm |
| `build` | 남길 면 수, 색 그림 크기·형식·품질, 압축 수준 | 10만, 1024, webp, 80, high |
| `thumb` | 웹 사진 크기, 위 여백, 품질 | 1024×1024, 84 |
| `generation` | Hyper3D 등급, 한 번에 최대 개수, 자동 승인, `extra`(API 옵션 그대로) | Gen-2.5-High, 20개, 끔 |

`style`, `render`, `build`를 바꾸면 해당 단계만 자동으로 다시 만들어요.

## 다른 프로젝트로 보내기 (`deliver`)

웹사이트처럼 번호로 파일을 쓰는 곳에 결과를 바로 복사할 수 있어요.

```json
"deliver": {
  "enabled": true,
  "ids": { "학생A": "04" },
  "model": "C:/작업/내사이트/assets/models/{id}.glb",
  "image": "C:/작업/내사이트/assets/images/busts/{id}.webp",
  "embedJs": true,
  "embedPath": "assets/models/{id}.glb"
}
```

- `{id}`는 `ids`의 번호, `{name}`은 파일 이름으로 바뀌어요.
- `embedJs`: 모델 옆에 `{id}.model.js`도 만들어요. 사이트를 더블클릭(file://)으로 열 때 GLB를 읽는 방식이에요. (`GLB_DATA['embedPath'] = 'data:…base64';`)
- `deliver`가 켜져 있으면 `make`가 끝날 때마다 자동으로 복사해요. 복사한 뒤 사이트 쪽 캐시 번호(`?v=`)는 직접 올려 주세요.

## 문제가 생기면

| 증상 | 해결 |
|---|---|
| `Blender를 찾지 못했어요` | Blender 설치, 또는 `.env`에 `BLENDER_PATH=` |
| `HYPER3D_API_KEY가 없어요` | `.env`에 키, 또는 `이름.glb`를 직접 넣기 |
| `API_SUBSCRIPTION_PLAN_TOO_LOW` | 요금제가 그 등급을 API로 못 씀 → `generation.tier`를 낮추기 |
| `API_PARALLELISM_LIMIT_REACHED` | 동시에 만들 수 있는 개수 초과 → 잠시 뒤 다시 실행 |
| 생성이 오래 걸리다 끊김 | 다시 `npm run make`. 이미 제출한 작업을 이어서 기다려요 (크레딧 다시 안 씀) |
| `colourspace: parameter space not set` | sharp가 두 벌 설치된 경우. `npm install`을 다시 실행 (package.json이 한 벌로 고정) |

## 만든 도구

| 도구 | 쓰임 | 라이선스 |
|---|---|---|
| [Hyper3D Rodin API](https://docs.hyper3d.ai) | 그림 → 3D | 유료 서비스 |
| [Blender](https://www.blender.org) | 석고색, 네모 받침 자르기, 촬영 | GPL |
| [glTF Transform](https://gltf-transform.dev) | GLB 읽기·쓰기, 압축 | MIT |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | 면 줄이기, 압축 | MIT |
| [sharp](https://sharp.pixelplumbing.com) | 사진, 색 그림 webp | Apache-2.0 |

## 폴더 구조

```
kit.config.json        기본 설정
kit.local.json         내 컴퓨터 전용 설정 (git에 안 올라감)
.env                   API 키 (git에 안 올라감)
src/
  cli.mjs              명령어 (make, watch, status, sheet, deliver, doctor)
  pipeline.mjs         한 항목을 처리하는 순서와 "바뀐 단계만 다시" 판단
  hyper3d.mjs          Hyper3D Rodin API (제출 → 상태 → 받기)
  blender.mjs          Blender 찾기·실행
  optimize.mjs         면 줄이기, 압축, 색 그림 webp
  images.mjs           웹 사진, 비교표
  viewer.mjs           three.js 갤러리(index.html) 만들기, npm run view 서버
  deliver.mjs          다른 프로젝트로 복사
  config.mjs, util.mjs 설정 읽기, 상태 파일
blender/
  render.py            통일 촬영
  export.py            석고색을 색 그림에 입혀 내보내기
  kit_common.py        불러오기, 네모 받침 자르기, 크기 맞추기
docs/제작과정.md       처음 손으로 만들었던 과정과 배운 점
```
