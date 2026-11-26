# mdview 프로젝트 설계서 (v05)

- **작성일**: 2026-11-26
- **설계서 버전**: v05
- **앱 버전**: 0.3.0.261126 (`Major.Minor.Build.YYMMDD`)
- **상태**: 확정본 — 뷰어 우선 기본 레이아웃, `에디터 열기`/`닫기` 토글 및 줄 위치 양방향 스크롤 연동 반영
- **목적**: v04의 안전 편집/저장/탐색기 아키텍처를 계승하되, **뷰어를 기본 화면 구성으로 하여 시작 시 에디터를 숨기고 뷰어 헤더 우측의 `에디터 열기`/`에디터 닫기` 버튼으로 여닫으며, 열기·닫기·스크롤·실시간 편집 전체 과정에서 뷰어 화면 위치와 에디터 줄(Line) 위치가 양방향 연동**되도록 개편된 구조 명세

---

## 1. v04 대비 변경 사항 요약

| 변경 영역 | v04 상태 | v05 확정 구조 |
|---|---|---|
| **초기 화면 구성** | 파일탐색창 + 뷰어창 + 에디터창 동시 표시 | **뷰어 기본 구성**: 시작 시 에디터 창 숨김(`isEditorOpen = false`, `LayoutConfig.default().show_editor = false`) |
| **에디터 열기/닫기 제어** | 상단 툴바의 에디터 아이콘 및 설정 체크박스 | 뷰어 헤더 우측 **`에디터 열기` / `에디터 닫기`** 버튼(`#btn-viewer-editor-toggle`) + 상단 툴바 `#btn-toggle-editor` 통합 연동 (설정 모달의 `에디터창` 기본 표시 체크박스 제거) |
| **에디터 닫기 시 보호** | 닫기 개념 없음 (패널 숨김만 존재) | 미저장(dirty) 탭 존재 시 `[저장 후 닫기] / [변경사항 버리고 닫기] / [취소]` 순차 확인 후 닫기, 닫힌 뒤 전체 탭 `읽기전용` 잠금 복귀 |
| **줄 위치 양방향 연동** | 스크롤 위치 독립 | `data-source-line` 마크다운 블록 주석 + `src/scroll_sync.ts`로 열기/닫기/실시간 스크롤/실시간 편집 간 **뷰어 ↔ 에디터 줄 위치 동기화** |

---

## 2. 뷰어 기본 구성 및 `에디터 열기`/`에디터 닫기` 수명주기

### 2.1 기본 레이아웃 (`pane_order = "viewer_first"`, 시작 시 에디터 숨김)
```text
┌──────────────────────┬────────────────────────────────────────────────────┐
│ 📁 👁 ✏ ⇄ ⚙        │ [Tab1: README.md] [Tab2: design.md]           ‹ › │  ← #top-bar (✏ 비활성 표시)
├──────────────────────┼────────────────────────────────────────────────────┤
│ 즐겨찾기  [+폴더][+파일]│ 뷰어                  Markdown+KaTeX [에디터 열기] │  ← 뷰어 단독 확장
├──────────────────────┼────────────────────────────────────────────────────┤
│ 📁 mdview            │  # mdview 시작하기                                  │
│                      │                                                    │
│ 파일 리스트   [★][📂폴더]│  (전체 작업 폭으로 문서 열람)                        │
│ 📁 docs/             │                                                    │
│ 📄 README.md         │                                                    │
└──────────────────────┴────────────────────────────────────────────────────┘
```

### 2.2 열기 · 닫기 상태 전이 (`src/main.ts`)
1. **앱 시작 (`bootstrap`)**:
   - 기존 `config.toml`에 `show_editor = true`가 남아 있더라도 런타임 초기값은 항상 `isEditorOpen = false`로 시작하고 `show_viewer = true`를 보장합니다.
   - `#btn-toggle-viewer`는 에디터가 닫혀 있을 때 뷰어를 꺼서 화면이 비는 것을 방지합니다.
2. **`에디터 열기` (`openEditorPane`)**:
   - 레이아웃 전환 직전(뷰어 전체 폭 기준) `getViewerTopLine(viewerContent, editorView.state.doc.lines)`로 현재 보던 소스 줄 번호를 측정합니다.
   - `isEditorOpen = true` 적용 후 에디터가 레이아웃 측정(`requestMeasure()`)을 마치면 `syncBothToLine(targetLine, ..., moveCursor = true)`를 호출해 에디터 스크롤 및 커서와 폭이 좁아진 뷰어의 스크롤을 동일 줄에 정렬합니다.
   - 에디터는 항상 **`읽기전용`** 배지 상태로 열리며, 사용자가 배지를 눌러 **`편집가능`**으로 전환해야 편집할 수 있습니다.
3. **`에디터 닫기` (`closeEditorPane`)**:
   - 미저장(dirty) 탭이 있으면 현재 활성 탭을 우선으로 순회·활성화하여 `[저장 후 닫기] / [변경사항 버리고 닫기] / [취소]` 3버튼 확인 모달(`#confirm-modal`)을 표시합니다.
   - `[취소]` 또는 저장 실패 시 닫기를 중단합니다.
   - 모든 처리가 완료되면 닫기 직전 에디터 상단 줄(`keepLine`)을 기억하고, 모든 탭의 `readOnly = true`를 초기화한 뒤 에디터를 숨기며(`isEditorOpen = false`), 다음 프레임에 뷰어를 `keepLine` 위치로 재정렬합니다.

---

## 3. 마크다운 줄 매핑 및 양방향 스크롤 연동

### 3.1 Rust 백엔드 줄 번호 주입 (`src-tauri/core/src/markdown.rs`)
- `Parser::new_ext(markdown, options).into_offset_iter()`로 각 이벤트의 소스 바이트 오프셋을 추출하고, `compute_line_starts` / `partition_point`로 1-based 줄 번호로 변환합니다.
- `pulldown_cmark::html::write_html_fmt`와 `Cell<TagInjectState>`를 공유하는 `LineAnnotatingWriter`가 `Paragraph`, `Heading`, `BlockQuote`, `CodeBlock`, `Item`, `Table`, `TableHead`, `TableRow`, `Rule`의 시작 태그에 `data-source-line="{line}"` 속성을 주입하며, `DisplayMath`는 직접 `<div class="math-display" data-source-line="{line}">`로 출력합니다.
- 프론트엔드([viewer.ts](file:///D:/AxProjects/mdview/src/viewer.ts))에서는 `DOMPurify.sanitize(rawHtml, { ADD_ATTR: ["data-source-line"] })`로 해당 속성을 보존합니다.

### 3.2 포맷별 줄 위치 연동 전략 (`src/scroll_sync.ts`)
- **`markdown` (`dataset.viewerMode = "markdown"`)**: DOM 내 `[data-source-line]` 요소들의 스크롤 Y 좌표(`(line, offset)`)로 단조 증가 앵커 테이블을 구성해 양방향 선형 보간을 수행합니다.
- **`code` (`dataset.viewerMode = "code"`, 일반 코드·텍스트·HTML 소스·JSON 오류)**: `.viewer-code-view`의 `lineHeight`와 상단 오프셋 기준으로 1:1 논리 줄 매핑을 수행합니다.
- **`json-formatted`**: Pretty-Print 정렬로 줄 수가 달라지므로 스크롤 비율(`scrollTop / maxScroll`) 기반으로 비례 보간합니다.
- **`html-preview`**: 샌드박스 `iframe` 내부 접근이 차단되어 있어 연동 제외(no-op)로 안전하게 처리합니다.
- **무한 루프 차단**: `ScrollSyncController`가 `syncLockSource` (`"viewer" | "editor" | null`)와 `80ms` 자동 해제 타이머로 양방향 스크롤 이벤트 재귀 호출과 떨림을 방지하며, 실시간 편집 재렌더링 시에는 `syncViewerFromEditor`로 뷰어 스크롤을 에디터 위치에 고정합니다.

---

## 4. 변경된 주요 파일 목록

| 파일 | 역할 |
|---|---|
| [config.rs](file:///D:/AxProjects/mdview/src-tauri/core/src/config.rs) | `LayoutConfig::default().show_editor = false` 및 단위 테스트 보강 |
| [markdown.rs](file:///D:/AxProjects/mdview/src-tauri/core/src/markdown.rs) | `into_offset_iter()` + `LineAnnotatingWriter` 기반 `data-source-line` 주입 및 테스트 |
| [index.html](file:///D:/AxProjects/mdview/index.html) | `#btn-viewer-editor-toggle`(`에디터 열기`/`닫기`) 배치, 초기 `#editor-pane.hidden`, 설정 모달 정리 |
| [styles.css](file:///D:/AxProjects/mdview/src/styles.css) | `.editor-toggle-btn` 및 `.open` 상태 스타일 |
| [viewer.ts](file:///D:/AxProjects/mdview/src/viewer.ts) | `data-source-line` 보존 및 `dataset.viewerMode` 태깅 |
| [scroll_sync.ts](file:///D:/AxProjects/mdview/src/scroll_sync.ts) | 에디터/뷰어 상단 줄 계산, 포맷별 스크롤 이동 및 양방향 연동 컨트롤러 |
| [main.ts](file:///D:/AxProjects/mdview/src/main.ts) | `isEditorOpen`, `openEditorPane`, `closeEditorPane`, `toggleEditorPane`, 탭 전환/편집 중 스크롤 연동 |
