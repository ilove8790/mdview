# 현재 작업 내역 (Current Worklog)

## 🚀 [2026-11-26] - Phase 1 MVP 구현, UI 레이아웃 개편 및 마이너 판올림 (v0.2.0.261126)

- **완료 내역**:
  - **상단 가로 툴바 및 레이아웃 개편**: 좌측 사이드바를 제거하고 `📁 👁 ✏ ⇄ ⚙` 상단 가로 툴바(`#pane-toolbar`), 오버플로우 전용 탭 수평 스크롤(`‹`/`›`, 세로 스크롤 차단), 설정 모달(`#settings-modal`, 기본 `pane_order`·글꼴·탭 크기 등 `config.toml` 영속 저장) 구현 및 설계서 v03·v04([mdview_design_v04_261126.md](file:///D:/AxProjects/mdview/docs/mdview_design_v04_261126.md)) 반영.
  - **안전 편집 · 저장 · 닫기 · 종료 수명주기**: `'에디터'` 라벨 다음 `읽기전용`(회색, 기본값)/`편집가능`(빨강) 탭별 토글, 수정 시 `UTF-8 · LF/CRLF` 왼쪽 `[저장]` 버튼 빨강 깜빡임 및 저장 성공 시 자동 `읽기전용` 복귀, 미저장 탭 빨강+`*` 표기, `Ctrl+Z` 원복 시 dirty 자동 해제, 닫기(`×`/중간 클릭/`Ctrl+W`)·앱 종료(`onCloseRequested`) 시 미저장 탭 순차 확인 구현.
  - **즐겨찾기 · 파일탐색기 · 멀티 탭 · 포맷별 뷰어**: 즐겨찾기 `[+ 폴더]`/`[+ 파일]`/`[★]`/`[×]` CRUD 및 경로 존재 검증(`check_paths_exist`), 폴더 선택(`[📂 폴더]`)·상위 이동(`[⬆]`)·새로고침(`[↻]`), 확장자별 뷰어(Markdown+KaTeX, HTML 미리보기/소스 전환, JSON Pretty-Print, 코드/텍스트 `highlight.js`) 및 세션(`last_folder`, `open_tabs`, `active_tab`) 복원.
  - **마이너 버전 판올림**: `0.1.1.261126` → `0.2.0.261126` (`VERSION`, `Cargo.toml`, `core/Cargo.toml`, `tauri.conf.json`, `package.json`, `package-lock.json` 동기화).

- **다음 작업**:
  1. Phase 2 고도화: 좌우/상하 분할 드래그 리사이저(창 분할 폭 `config.toml` 반영) 및 뷰어 다크 테마 지원.
  2. 최근 열람 문서 기록·본문 검색/찾기 및 `main` 브랜치 병합/릴리즈 태그(`v0.2.0.261126`)·EXE/설치파일 패키징 검증.
