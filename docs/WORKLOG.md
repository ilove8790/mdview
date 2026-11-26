# mdview 작업 이력 (WORKLOG)

이 문서는 `mdview` 프로젝트의 전체 개발 작업 이력을 누적하여 기록하는 마스터 로그입니다.

## 🚀 [2026-11-26] - 뷰어 기본 구성, 에디터 열기/닫기, 줄 위치 양방향 연동 및 마이너 판올림 (v0.3.0.261126)

- **작업 내용**:
  - **뷰어 우선 기본 레이아웃 및 `에디터 열기`/`에디터 닫기` 제어 (`config.rs`, `index.html`, `styles.css`, `main.ts`)**:
    - `LayoutConfig::default().show_editor = false`로 변경하고 시작 시 `isEditorOpen = false`, `show_viewer = true`를 강제해 뷰어 단독 구성으로 시작하도록 개편(에디터 닫힘 상태에서 뷰어 숨김 방지).
    - `#viewer-pane` 헤더 우측에 `#btn-viewer-editor-toggle`(`에디터 열기` ↔ `에디터 닫기`) 버튼을 추가하고 상단 툴바 `#btn-toggle-editor`와 통합, 설정 모달에서 에디터창 기본 표시 체크박스를 제거.
    - 에디터 닫기(`closeEditorPane`) 시 미저장 탭이 있으면 활성 탭 우선 순으로 `[저장 후 닫기] / [변경사항 버리고 닫기] / [취소]` 3버튼 확인 모달로 보호하고, 닫기 완료 시 전체 탭 `readOnly = true`로 초기화.
  - **소스 줄 번호 매핑 및 양방향 스크롤 연동 (`markdown.rs`, `viewer.ts`, `scroll_sync.ts`)**:
    - `markdown.rs`에서 `Parser::into_offset_iter()`와 `LineAnnotatingWriter`(`Cell<TagInjectState>`)로 블록 태그(`h1~h6`, `p`, `blockquote`, `pre`, `li`, `table`/`thead`/`tr`, `hr`, `div.math-display`)에 `data-source-line` 주입 및 테스트(`attaches_source_line_attributes_to_markdown_blocks`) 추가.
    - `viewer.ts`에서 `DOMPurify.sanitize(..., { ADD_ATTR: ["data-source-line"] })` 적용 및 `dataset.viewerMode` 태깅.
    - `scroll_sync.ts`에서 `에디터 열기`(뷰어 상단 줄로 에디터 스크롤·커서·뷰어 동시 정렬), `에디터 닫기`(에디터 줄 위치 유지), 양방향 실시간 스크롤(`80ms` 반향 잠금), 편집 중 뷰어 스크롤 고정을 구현.
  - **설계서 v05 확정 및 마이너 버전 판올림 (`v0.2.0.261126` → `v0.3.0.261126`)**:
    - `docs/mdview_design_v05_261126.md` 신규 작성 및 `CLAUDE.md` 링크 갱신.
    - `VERSION`을 `0.3.0.261126`으로, `Cargo.toml`/`core/Cargo.toml`/`tauri.conf.json`/`package.json`/`package-lock.json`을 `0.3.0`으로 동기화.

## 🚀 [2026-11-26] - Phase 1 MVP 구현, UI 레이아웃 개편 및 마이너 판올림 (v0.2.0.261126)

- **작업 내용**:
  - **UI 레이아웃 개편 및 상단 통합 바 구축 (`docs/mdview_design_v03_261126.md`, `index.html`, `src/styles.css`)**:
    - 좌측 세로 사이드바를 제거하고 즐겨찾기 바로 위 상단 가로 툴바(`#pane-toolbar`: 컬러 SVG `[📁][👁][✏][⇄][⚙]`)를 배치하여 `즐겨찾기`·`뷰어`·`에디터` 헤더를 동일 수평선에 정렬.
    - `⇄` 클릭 시 뷰어·에디터 패널과 툴바 아이콘 순서를 동시 전환하고, `⚙` 설정 모달(`#settings-modal`)에서 기본 배치(`viewer_first`/`editor_first`), 표시 창, 글꼴, 줄바꿈 등을 `exe_dir/config.toml`에 저장하도록 연동.
    - 탭 바 상하 스크롤을 차단하고 탭 오버플로우 시에만 좌·우 수평 스크롤 화살표(`‹`/`›`)를 표시.
  - **안전 편집 · 저장 · 닫기 · 종료 수명주기 구현 (`src/main.ts`, `src/dialogs.ts`, `src-tauri/capabilities/default.json`)**:
    - `'에디터'` 라벨 다음 위치에 탭별 **`읽기전용`**(회색, 기본값) / **`편집가능`**(빨강) 토글 배지를 배치하고, `welcome.md` 가상 탭은 항상 읽기전용으로 보호.
    - 편집으로 내용이 변경되면 탭 제목을 빨간색+`*`로 강조하고 `UTF-8 · LF/CRLF` 왼쪽 `[저장]` 버튼을 빨간색 깜빡임으로 활성화하며, 저장 성공 시(버튼 또는 `Ctrl+S`) 자동으로 `읽기전용`으로 복귀(실패 시 `편집가능`+dirty 유지).
    - `Ctrl+Z`로 원본 내용까지 되돌리면 dirty 상태 자동 해제, `편집가능→읽기전용` 전환 및 탭 닫기(`×`/중간 클릭/`Ctrl+W`)·앱 종료(`getCurrentWindow().onCloseRequested` + `allow-close`/`allow-destroy`) 시 미저장 탭을 순차 활성화해 저장/폐기/취소를 확인.
  - **파일탐색기 · 멀티 탭 · 포맷별 뷰어 구현 (`src-tauri/core/src/fs_scanner.rs`, `src-tauri/src/lib.rs`, `src/types.ts`, `src/viewer.ts`)**:
    - 백엔드에 `get_parent_directory`, `check_paths_exist` IPC 추가 및 즐겨찾기(`[+ 폴더]`, `[+ 파일]`, `[★]`, `[×]`, `.missing` 표시)·폴더 탐색(`[📂 폴더]`, `[⬆]`, `[↻]`) 구현.
    - 경로 중복 방지 멀티 탭, 단축키(`Ctrl+S`, `Ctrl+W`, `Ctrl+Tab`/`Ctrl+Shift+Tab`, `Ctrl+B`), 세션 복원(`last_folder`, `open_tabs`, `active_tab`) 및 포맷별 뷰어(Markdown+KaTeX, HTML `sandbox iframe` 미리보기/소스 전환, JSON Pretty-Print+에러 배너, 코드/텍스트 `highlight.js`) 완성.
  - **설계서 v04 확정 및 마이너 버전 판올림 (`v0.1.1.261126` → `v0.2.0.261126`)**:
    - `docs/mdview_design_v04_261126.md` 신규 작성 및 `CLAUDE.md` 최신 설계서 링크 갱신.
    - `VERSION`을 `0.2.0.261126`으로 올리고 `Cargo.toml`, `core/Cargo.toml`, `tauri.conf.json`, `package.json`, `package-lock.json`을 `0.2.0`으로 동기화.

## 🚀 [2026-11-26] - 설계서 v02 확정, Rust+Tauri v2 스캐폴딩, 실행 스크립트, 폰트·창제목 개선 및 빌드 판올림 (v0.1.1.261126)

- **작업 내용**:
  - **Git 원격 저장소 연결 및 초기 푸시**:
    - `origin`을 `git@github.com:ilove8790/mdview.git`로 등록하고 `main`, `develop` 브랜치 최초 푸시 완료.
  - **설계서 v02 확정 및 지침 갱신 (`docs/mdview_design_v02_261126.md`, `CLAUDE.md`)**:
    - 사용자 확정 5대 항목 반영: (1) Rust + Tauri v2(Vanilla TS + Vite), (2) HTML `<iframe sandbox="" srcdoc="...">` 샌드박스 렌더링 + 소스 토글, (3) 실행파일과 동일 폴더 포터블 `exe_dir/config.toml`, (4) Markdown `pulldown-cmark` `ENABLE_MATH` + 오프라인 KaTeX 수식 렌더링(`DOMPurify` 이후 KaTeX 적용), (5) 상단 멀티 탭 모드 및 세션 복원.
    - 8개 Tauri IPC 커맨드 및 Windows GNU 툴체인(`.cargo/config.toml` CRL 검증 우회) 명세화.
  - **Rust + Tauri v2 스캐폴딩 및 핵심 백엔드 모듈 구현**:
    - `src-tauri/`: Workspace 루트 `Cargo.toml`(경량 릴리즈 프로필), `build.rs`(`../VERSION` → `MDVIEW_VERSION`), `tauri.conf.json`, `capabilities/default.json`, `src/lib.rs`(IPC 등록).
    - `src-tauri/core/` (`mdview-core` 크레이트): Windows GNU 테스트 환경의 `comctl32` 매니페스트 제약을 격리하기 위해 순수 로직 분리 및 단위 테스트 구현 (`config.rs`, `fs_scanner.rs`, `file_io.rs`, `markdown.rs`).
    - 프론트엔드 셸(`index.html`, `src/main.ts`, `src/styles.css`): 4영역+상단 탭 바 골격, 사이드바 토글, 뷰어↔에디터 자리 바꿈, KaTeX/DOMPurify/highlight.js 미리보기 파이프라인 연결.
  - **실행 스크립트 추가 및 버전 번호 규칙 전환 (`mdview.ps1`, `mdview.bat`, `VERSION`, `AGENTS.md`, `CLAUDE.md`)**:
    - `matools`를 참고해 `1: Run-Dev`, `2: Make-EXE`, `3: Make-Setup`, `4: Test`를 지원하는 `mdview.ps1`, `mdview.bat` 생성.
    - `codmap` 프로젝트 기준 버전 규칙(`Major.Minor.Build.YYMMDD`)으로 전환하고 `Cargo.toml`/`tauri.conf.json`/`package.json`의 앞 3자리와 동기화 규칙 정립.
  - **폰트 정책·창 제목 개선 및 빌드 판올림 (`v0.1.0.261126` → `v0.1.1.261126`)**:
    - 폰트를 내장하지 않고 일반 본문은 가변폭, 에디터·뷰어 코드 영역은 `"D2Coding", "Consolas", "Malgun Gothic", monospace` 고정폭 폴백으로 적용(`config.rs`, `fs_scanner.rs`, `styles.css`, `main.ts`, 설계서 v02).
    - 좌하단 버전 배지를 제거하고 메인 창 제목을 `MD View - v{MDVIEW_VERSION}` 형식으로 변경(`lib.rs`, `tauri.conf.json`, `index.html`, `main.ts`).
    - 빌드번호 1 증가 (`0.1.0.261126` → `0.1.1.261126`) 및 관련 매니페스트(`VERSION`, `Cargo.toml`, `core/Cargo.toml`, `tauri.conf.json`, `package.json`, `package-lock.json`) 동기화.

## 🚀 [2026-11-26] - mdview 프로젝트 초기화, 기본 지침 수립 및 설계서 v01 작성 (v0.1.261126.1)

- **배경 및 목적**:
  - 마크다운(`.md`) 및 텍스트 기반 파일(`.html`, `.json`, `.txt` 등)을 빠르게 열람(뷰어)하고 동시에 편집(에디터)할 수 있는 초경량 앱 `mdview` 신규 착수.
  - `d:/AxProjects/matools`의 작업 지침(`AGENTS.md`, `CLAUDE.md`) 및 전역 지침(`GEMINI.md`)을 참고하여 `mdview` 전용 개발 규칙과 버전 관리 체계를 표준화.
- **작업 내용**:
  - **프로젝트 기본 파일 생성 (`VERSION`, `.gitignore`, `AGENTS.md`, `CLAUDE.md`)**:
    - 버전 체계 `Major.Minor.YYMMDD.Build` 적용 및 초기 버전 `0.1.261126.1` 지정(`VERSION`).
    - 언어 확정 전 상태이므로 Rust(Tauri 포함)와 Python(`uv`) 후보를 모두 수용하는 `.gitignore` 구성.
    - `AGENTS.md` 및 `CLAUDE.md`에 한국어 응답 원칙, `docs/` 문서 통합 관리 규칙, 버전 업 시 자동 커밋/푸시 규칙, `develop`/`main` 브랜치 전략, Python 채택 시 `uv` 필수 규칙, 보안 수칙, 타 프로젝트(`matools`) Read-Only 규칙 명문화.
  - **설계서 v01 작성 (`docs/mdview_design_v01_261126.md`)**:
    - 4영역 UI 구조(`사이드바 | 파일탐색창 | 뷰어창 | 에디터창`) 및 뷰어↔에디터 자리 바꿈(`pane_order`), `config.toml` 영속성 스키마 초안 정의.
    - 파일탐색창 상단 즐겨찾기(프로젝트명·폴더명·파일명) 관리 및 하단 2단계 바이너리 제외 필터링·대용량 파일 방어·미저장 보호 정책 명세.
    - 로컬 툴체인(`rustc 1.99.1`, `cargo 1.99.1`, `uv 0.11.26`, `Python 3.12.10`, `WebView2 158.0.4370.33`) 기반 기술 스택 비교표 작성(1순위 추천: Rust + Tauri v2, 대안: Rust 순수 네이티브, Python `uv` + PySide6/`pywebview`).
    - 설계서 v02 확정을 위한 5개 검토 항목 도출.
  - **작업 로그 및 Git 초기화**:
    - `docs/WORKLOG_CURRENT.md`, `docs/WORKLOG.md` 생성.
    - `git init -b main` → 초기 커밋 → `develop` 브랜치 생성 완료.
