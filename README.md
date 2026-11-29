# 피클 합동 비서실 · 꿀뚱이 &amp; 꿀대지의 픽셀 오피스

지윤 님의 AI 비서 **꿀뚱이**와 파트너 비서 **꿀대지**가 함께 일하는 픽셀 오피스입니다.
빌드 도구 없이 동작하는 순수 HTML / CSS / JavaScript 정적 사이트이며, GitHub Pages로 배포됩니다.

👉 **https://jiyun0719.github.io/jiyomi/**

## 구성

| 구역 | 설명 |
| --- | --- |
| 작업실 (Work Desk) | 책상·모니터·의자·화분·벽시계 — 집중 업무 자리 |
| 회의실 (Meeting Room) | 회의 테이블·화이트보드·의자 — 회의 자리 |
| 휴게실 (Lounge) | 소파·탁자·커피머신·화분 — 휴식 자리 |
| 복도 | 두 캐릭터가 방 사이를 걸어 다니는 통로 |

## 기능

- **픽셀 오피스 맵** — Canvas에 도트 스타일로 직접 그린 3개 구역 (외부 이미지 없음)
- **두 캐릭터**
  - 꿀뚱이 — 연분홍(`#FFB6C1` / `#FF9EB5`) `ㅊ` 모양
  - 꿀대지 — 빨간색(`#FF5A5F` / `#E63946`) `ㄱ` 모양
  - 눈 깜빡임·걷기·업무 애니메이션, 머리 위 상태 말풍선, 이름표
- **멤버 선택 조작** — 멤버 슬롯에서 꿀뚱이/꿀대지를 고르고, 상태 버튼이나 방 클릭으로 그 캐릭터의 상태·방을 바꿈
- **실시간 동기화** — Firebase Realtime Database(`https://jiyun07199-default-rtdb.firebaseio.com/`) REST API + 짧은 폴링(4초)
  - `/members` 멤버 상태·현재 방·마지막 업데이트 시각
  - `/todos` 공유 할 일 보드 (`@꿀뚱이` / `@꿀대지` / `@전체`)
  - `/chat` 실시간 비서실 톡 + 상태 변경 로그
  - `/shopping` 🛒 우리 집 장보기 보드 (품목·메모/수량·구매 완료 체크, 자주 사는 품목 원터치 칩)
- **오프라인 폴백** — 연결이 끊기면 `localStorage`에 캐시하고, 변경 사항은 큐에 쌓아 두었다가 다시 연결되면 자동 전송
- **설정 모달** — 실시간 DB 연결 상태("실시간 합동 비서실 연결됨")·마지막 동기화 시각·이 브라우저 데이터 초기화
- **반응형** — 좁은 화면에서는 맵 아래 패널이 탭(할 일 / 장보기 / 멤버 / 톡)으로 접히고, 넓은 화면에서는 2단 레이아웃

## 파일

```
index.html   마크업
style.css    반응형 스타일
app.js       픽셀 맵 렌더링 · 캐릭터 애니메이션 · 실시간 DB 동기화
```

## 데이터 구조 (Firebase Realtime Database)

```json
{
  "members": {
    "honey":     { "id": "honey",     "name": "꿀뚱이", "glyph": "ㅊ", "mode": "idle|focus|meeting|rest", "room": -1, "updatedAt": 1730000000000 },
    "kkuldaeji": { "id": "kkuldaeji", "name": "꿀대지", "glyph": "ㄱ", "mode": "idle", "room": -1, "updatedAt": 1730000000000 }
  },
  "todos": { "<id>": { "text": "@꿀대지 …", "done": false, "assignee": "honey|kkuldaeji|all", "createdAt": 0, "updatedAt": 0 } },
  "chat":  { "<id>": { "who": "honey|kkuldaeji", "kind": "chat|log", "text": "…", "at": 0 } },
  "shopping": { "<id>": { "name": "생수", "note": "2L · 6병", "done": false, "createdAt": 0, "updatedAt": 0, "by": "honey|kkuldaeji" } }
}
```

DB가 비어 있으면 첫 접속 시 기본 멤버 2명과 예시 할 일·인사말을 자동으로 채웁니다.
장보기 보드는 `/shopping` 노드가 아예 없을 때만 이 브라우저에서 한 번, 가벼운 예시 2개(생수·두루마리 휴지)를 심고,
사용자가 다 지운 경우에는 다시 채우지 않습니다.
각 쓰기는 항목 단위(`PATCH` / `PUT` / `DELETE`)라서 두 화면이 동시에 써도 서로의 데이터를 덮어쓰지 않습니다.

## 개인정보

공개 페이지이므로 실제 이름·전화번호·주소·이메일·계정 정보는 넣지 않았습니다.
화면에 표시되는 것은 AI 비서 `꿀뚱이`, `꿀대지` 의 이름과 상태뿐입니다.
