# 현재 작업 내역 (Current Worklog)

## 🚀 [2026-11-26] - 설계서 v02 확정, Rust+Tauri v2 스캐폴딩, 실행 스크립트, 폰트·창제목 개선 및 빌드 판올림 (v0.1.1.261126)

- **완료 내역**:
  - GitHub 원격 저장소(`git@github.com:ilove8790/mdview.git`) 연결 및 초기 `main`/`develop` 브랜치 푸시 완료.
  - 확정 5대 결정(Rust+Tauri v2, HTML 샌드박스, 포터블 `exe_dir/config.toml`, KaTeX 수식, 상단 멀티 탭)을 반영한 설계서 v02([mdview_design_v02_261126.md](file:///D:/AxProjects/mdview/docs/mdview_design_v02_261126.md)) 및 `CLAUDE.md`·`AGENTS.md` 갱신.
  - Rust + Tauri v2 스캐폴딩(`src-tauri/` + `mdview-core` 분리) 및 Vanilla TS/Vite 셸(`src/`) 구축, 실행 스크립트(`mdview.ps1`, `mdview.bat`) 생성.
  - `codmap` 기준 버전 규칙(`Major.Minor.Build.YYMMDD`) 전환, D2Coding 비내장 OS 폴백 고정폭 폰트 정책 적용, 창 제목 `MD View - v{VERSION}` 표시(좌하단 배지 제거) 및 빌드번호 판올림(`0.1.0.261126` → `0.1.1.261126`).
  - `mdview.ps1 4` (`npm run build` + `mdview-core` 테스트 8건) 통과 확인.

- **다음 작업**:
  1. Phase 1 MVP 구현: CodeMirror 6 파일 열기/편집/저장(`Ctrl+S`), 상단 멀티 탭 상태 관리 및 닫기·세션 복원.
  2. 파일탐색창(상단 즐겨찾기 CRUD, 하단 폴더·텍스트 파일 탐색), 분할 리사이저 및 실시간 KaTeX/HTML 샌드박스/JSON/텍스트 뷰어 연동.
