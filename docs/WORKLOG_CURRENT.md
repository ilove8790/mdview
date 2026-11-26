# 현재 작업 내역 (Current Worklog)

## 🚀 [2026-11-26] - mdview 프로젝트 초기화, 기본 지침 수립 및 설계서 v01 작성 (v0.1.261126.1)

- **완료 내역**:
  - 루트 기본 구성 및 버전 관리 체계 수립: `VERSION` (`0.1.261126.1`), `.gitignore` (Rust/Tauri·Python/uv 겸용), `AGENTS.md`, `CLAUDE.md` 생성.
  - 설계서 v01 작성 (`docs/mdview_design_v01_261126.md`):
    - 4영역 UI/UX(세로 사이드바, 상하 분할 파일탐색창, 뷰어창, 에디터창) 및 뷰어↔에디터 위치 전환/설정 영속성 명세.
    - 상단 즐겨찾기(프로젝트/폴더/파일) 및 하단 2단계 바이너리 제외 필터링 알고리즘 정의.
    - 경량화 목표 대비 Rust(`Tauri v2` / 네이티브 GUI) 및 Python(`uv` + `PySide6` / `pywebview`) 비교 분석 및 추천안 정리.
  - Git 저장소 초기화(`main`, `develop` 브랜치) 및 초기 커밋 완료.

- **다음 작업**:
  1. 사용자 설계서 v01 검토 피드백 수렴 및 5개 결정 사항(언어/GUI 스택, HTML 뷰 정책, 설정 경로 등) 확정.
  2. 확정 사항 반영하여 설계서 v02(`docs/mdview_design_v02_YYMMDD.md`) 작성.
  3. 확정된 언어 기준 프로젝트 스캐폴딩(`cargo` 또는 `uv init`) 및 Phase 1 MVP 구현 착수.
