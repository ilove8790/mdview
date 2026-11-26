# mdview 프로젝트 설계서 (v03)

- **작성일**: 2026-11-26
- **설계서 버전**: v03
- **앱 버전**: 0.1.1.261126 (`Major.Minor.Build.YYMMDD`)
- **상태**: 확정본 — UI 레이아웃 개편 반영
- **목적**: v02의 기술 스택·렌더링·설정·폰트 정책을 계승하되, **좌측 세로 사이드바를 폐지하고 창 제어 아이콘들을 즐겨찾기 바로 위 상단 바에 가로 배치**하여 `즐겨찾기`·`뷰어`·`에디터` 헤더를 동일 수평선상에 정렬한 최신 UI 구조를 명세

---

## 1. v02 대비 변경 사항 요약

| 변경 항목 | v02 구조 | v03 확정 구조 |
|---|---|---|
| **창 제어 아이콘 위치** | 맨 왼쪽 세로 사이드바(`#sidebar`, 46px) | **제거** → 상단 통합 바(`#top-bar`) 좌측 가로 툴바(`#pane-toolbar`)로 이동 |
| **수평 정렬 구조** | 파일탐색창 상단이 탭 바 높이만큼 위로 돌출 | `즐겨찾기` · `뷰어` · `에디터` 제목 헤더가 **모두 동일 수평선**에 정렬 |
| **탐색창 숨김 시 툴바** | 별도 사이드바가 항상 고정 | `#pane-toolbar.compact` (`width: auto`)로 축소되어 상단 좌측에 항상 접근 가능 유지 |
| **창 제목 버전 표기** | 좌하단 사이드바 버전 배지 | 메인 창 제목 바 `MD View - v{VERSION}` 표시 (배지 제거) |

> [!NOTE]
> 백엔드(`mdview-core`), 8개 Tauri IPC 커맨드, KaTeX 수식(`DOMPurify` 선처리), HTML `<iframe sandbox="" srcdoc="...">` 뷰어, 포터블 `exe_dir/config.toml`, D2Coding 비내장 고정폭 폰트 정책은 v02([mdview_design_v02_261126.md](file:///D:/AxProjects/mdview/docs/mdview_design_v02_261126.md))를 그대로 계승합니다.

---

## 2. 개편된 UI/UX 레이아웃 명세

### 2.1 상단 통합 바 + 동일 수평선 3-패널 구조

#### (A) 기본 배치 — 뷰어 중심 (`pane_order = "viewer_first"`)
```text
┌──────────────────────┬────────────────────────────────────────────────────┐
│ 📁 👁 ✏ ⇄ ⚙        │ [Tab1: README.md *] [Tab2: index.html]        ‹ › │  ← #top-bar
├──────────────────────┼────────────────────────┬───────────────────────────┤
│ 즐겨찾기             │ 뷰어    Markdown+KaTeX │ [Write] 에디터 UTF-8 · LF │  ← 동일 수평선 헤더
├──────────────────────┼────────────────────────┼───────────────────────────┤
│ ★ mdview             │                        │                           │
│ ★ docs/              │  # Markdown 렌더링     │  1│ # Markdown 원본       │
├──────────────────────┤  - GFM 표 / 체크박스   │  2│ - 인라인 수식 $E=mc^2$ │
│ 파일 리스트          │  - KaTeX 수식 블록     │  3│ - 고정폭 코드 편집    │
├──────────────────────┤  - 코드 블록 고정폭    │  4│ - Ctrl+S 저장         │
│  README.md           │  - HTML 샌드박스 뷰    │                           │
│  design.md           │                        │                           │
│  data.json           │                        │                           │
└──────────────────────┴────────────────────────┴───────────────────────────┘
```

#### (B) 전환 배치 — 에디터 중심 (`pane_order = "editor_first"`)
```text
┌──────────────────────┬────────────────────────────────────────────────────┐
│ 📁 ✏ 👁 ⇄ ⚙        │ [Tab1: README.md *] [Tab2: index.html]        ‹ › │  ← #top-bar
├──────────────────────┼────────────────────────┬───────────────────────────┤
│ 즐겨찾기             │ [Write] 에디터   UTF-8 │ 뷰어       Markdown+KaTeX │  ← 동일 수평선 헤더
├──────────────────────┼────────────────────────┼───────────────────────────┤
│ (즐겨찾기 +          │  (원본 텍스트 편집)    │  (실시간 렌더링 미리보기) │
│  파일 리스트)        │                        │                           │
└──────────────────────┴────────────────────────┴───────────────────────────┘
```

### 2.2 상단 통합 바 (`#top-bar`) 및 헤더 제어 규칙
1. **좌측 가로 툴바 (`#pane-toolbar`)**:
   - 좌측부터 `[파일탐색창(노란 폴더)] [뷰어(큰 파란 눈)] [에디터(종이 위 45° 사선 연필)] [⇄(위치 전환)] [⚙(환경설정)]` **컬러 인라인 SVG 아이콘(`20×20`)**을 빈 간격 없이 순서대로 배치합니다.
   - `⇄` 버튼을 누르면 하단 창 순서와 함께 뷰어·에디터 아이콘 순서(`[👁][✏]` ↔ `[✏][👁]`)도 동시에 교체됩니다.
   - 맨 우측의 `⚙` 버튼을 클릭하면 별도 모달 설정 창(`#settings-modal`)이 열리며, **뷰어 · 에디터 기본 배치 순서(기본값: `뷰어 → 에디터`, 선택: `에디터 → 뷰어`)**, 기본 표시 창, 고정폭 글꼴·글꼴 크기·탭 간격·줄바꿈 옵션을 설정하고 포터블 `exe_dir/config.toml`에 저장합니다.
   - 탐색창이 열려 있을 때는 폭을 `--explorer-width`(`config.toml`의 `explorer_width`, 기본 `280px`)와 동기화하여 `#explorer-pane` 우측 경계선과 수직 정렬하며, 탐색창을 닫으면 `#pane-toolbar.compact` (`width: auto`)로 축소됩니다.
2. **우측 멀티 탭 바 (`#tab-bar-wrap` / `#tab-bar`)**:
   - 상하 스크롤을 완전히 차단(`overflow-y: hidden`)하고, 탭이 영역 폭을 초과할 때만 좌·우 수평 스크롤 화살표(`‹` / `›`)를 표시합니다.
   - 활성 탭은 상단 액센트 라인으로 강조합니다.
3. **하단 작업 본문 (`#main-body`) 및 에디터 `Read`/`Write` 토글**:
   - `#explorer-pane`와 `#panes-container`가 `#top-bar` 바로 아래 같은 시작선에서 좌우로 배치되므로, `즐겨찾기`·`뷰어`·`에디터` 헤더(`32px`)가 항상 동일한 수평선상에 위치합니다.
   - 에디터 헤더의 `에디터` 라벨 바로 앞에는 읽기전용 **`Read`(회색)** / 쓰기가능 **`Write`(빨강)** 토글 배지를 배치하여 클릭 즉시 편집 가능 여부를 전환(`EditorState.readOnly`)합니다.

---

## 3. DOM · CSS · 상태 연동 요약

- **`index.html`**: `#app` 직계 자식을 `#top-bar` (`#pane-toolbar` + `#tab-bar-wrap`)와 `#main-body` (`#explorer-pane` + `#panes-container`) 2단으로 구성하고, `#pane-order-group`으로 `[뷰어][에디터]`를 묶고 우측 끝에 `⇄`와 `⚙`, 에디터 헤더 앞에 `#btn-editor-mode`(`Write`/`Read`), 하단에 `#settings-modal` 배치.
- **`src/styles.css`**: `#app { flex-direction: column }`, `.pane-order-group.viewer-first`/`.editor-first` CSS `order` 동기화, `#tab-bar` 세로 스크롤 차단 및 `.tab-scroll-btn` 스타일, `.mode-badge.read`(회색)/`.write`(빨강) 및 모달 창 스타일 적용.
- **`src/main.ts`**: `applyLayout(layout)`에서 `--explorer-width`·`compact`·`#pane-order-group` 순서·`updateTabScrollButtons()` 반영, `applyEditorMode()`(`Read`/`Write`) 및 `openSettingsModal()`/`saveSettingsFromForm()`으로 `config.toml` 저장 연동.

---

## 4. 기존 확정 스펙 계승 항목 (요약)
- **버전 체계**: `Major.Minor.Build.YYMMDD` (현재 `0.1.1.261126`), 루트 `VERSION` SSOT + `MDVIEW_VERSION` 주입, 창 제목 `MD View - v{VERSION}`
- **파일 탐색 및 보호**: 2단계 바이너리 제외 필터, 대용량(`10 MB`) 열기 방어, `CRLF`/`LF` 보존 원자적 저장
- **포맷별 뷰어**: Markdown(GFM + KaTeX 오프라인 수식), HTML(`<iframe sandbox="" srcdoc="...">` + 소스 토글), JSON Pretty-Print, 텍스트/코드(`highlight.js`)
- **폰트 정책**: 폰트 비내장 OS 우선 — 일반 본문 가변폭, 에디터·뷰어 코드 영역 `"D2Coding", "Consolas", "Malgun Gothic", monospace` 고정폭 폴백
- **포터블 설정**: `exe_dir/config.toml`에 창 배치·순서·토글·멀티 탭 세션·즐겨찾기 영구 저장
