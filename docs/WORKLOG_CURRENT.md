# 현재 작업 내역 (Current Worklog)

## 🚀 [2026-11-26] - 뷰어 기본 구성, 에디터 열기/닫기, 줄 위치 양방향 연동 및 마이너 판올림 (v0.3.0.261126)

- **완료 내역**:
  - **뷰어 기본 구성 · 에디터 열기/닫기 수명주기**: 시작 시 에디터를 숨기고(`LayoutConfig.default().show_editor = false`, `isEditorOpen = false`), 뷰어 헤더 우측 `#btn-viewer-editor-toggle`(`에디터 열기`/`에디터 닫기`)과 상단 툴바 `#btn-toggle-editor`를 통합 연동(설정 모달의 에디터창 체크박스 제거).
  - **에디터 닫기 보호 및 읽기전용 초기화**: `에디터 닫기` 시 미저장 탭 존재 시 `[저장 후 닫기] / [변경사항 버리고 닫기] / [취소]` 확인 모달로 순차 보호하며, 닫기 완료 시 전체 탭을 `읽기전용`으로 초기화해 재오픈 시 항상 읽기전용 상태로 시작하도록 구성.
  - **마크다운 줄 번호 주입 · 양방향 스크롤 연동**: `markdown.rs`의 `Parser::into_offset_iter()` + `LineAnnotatingWriter`로 블록 태그에 `data-source-line` 속성을 주입하고, `src/scroll_sync.ts`에서 마크다운(`DOMPurify` `ADD_ATTR` 보존·선형 보간)/코드(줄 높이)/JSON(비율) 포맷별 양방향 스크롤·열기/닫기 위치 연동 및 `80ms` 반향 잠금 구현.
  - **설계서 v05 및 마이너 판올림**: [mdview_design_v05_261126.md](file:///D:/AxProjects/mdview/docs/mdview_design_v05_261126.md) 작성·[CLAUDE.md](file:///D:/AxProjects/mdview/CLAUDE.md) 링크 갱신, 마이너 버전 `0.2.0.261126` → `0.3.0.261126` 동기화.

- **다음 작업**:
  1. Phase 2 고도화: 좌우/상하 분할 드래그 리사이저(창 분할 폭 `config.toml` 반영) 및 뷰어 다크 테마 지원.
  2. 최근 열람 문서 기록·본문 검색/찾기 및 `main` 브랜치 병합·릴리즈 패키징/태그 검증.
