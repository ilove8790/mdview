# mdview 작업 지침

## 프로젝트 설명

마크다운(`.md`) 및 텍스트 기반 파일(`.html`, `.json`, `.txt` 등)을 빠르게 열람하고 동시에 편집할 수 있는 초경량 데스크톱 뷰어/에디터 애플리케이션

## 프로젝트 경로

D:/AxProjects/mdview/

## 프로젝트 설계서 지침

- **경로**: `docs/mdview_design_vXX_YYMMDD.md`
- **최신 버전**: [mdview_design_v05_261126.md](file:///D:/AxProjects/mdview/docs/mdview_design_v05_261126.md)
- **지침**: 새로운 설계 및 아키텍처적 변경을 수행할 때는 반드시 상기 설계서의 다음 버전(`v04`, `v05`, ...)을 신규 작성하고 상시 참고하여 일관성을 보장할 것.

## 기술 스택 및 패키지 관리 지침 (확정)

- **백엔드 / 런타임**: **Rust + Tauri v2** (`src-tauri/`)
  - **빌드/패키지 도구**: `cargo` (`src-tauri/Cargo.toml` 워크스페이스, `src-tauri/core/` `mdview-core` 크레이트)
  - **로컬 툴체인**: `stable-x86_64-pc-windows-gnu` (`.cargo/config.toml`에서 Windows CRL 검증 우회 `check-revoke = false` 설정 유지)
  - **백엔드 단위 테스트**: `cargo test --manifest-path src-tauri/Cargo.toml` (Windows GNU 테스트에서 `rfd`/`comctl32` 매니페스트 의존을 격리하기 위해 순수 로직은 `mdview-core`에서 테스트)
- **프론트엔드**: **Vanilla TypeScript + Vite** (`src/`, `index.html`, `package.json`)
  - **패키지 관리**: `npm` (`package-lock.json` 관리, `node_modules/`는 Git 제외)
  - **주요 라이브러리**: `@tauri-apps/api`, `codemirror`, `katex`, `dompurify`, `highlight.js`
  - **개발/빌드 실행**:
    - 프론트엔드 검증/빌드: `npm run build`
    - Tauri 개발 실행: `npm run tauri dev`
    - Tauri 릴리즈 빌드: `npm run tauri build`
    - 간편 실행 스크립트: `.\mdview.ps1` 또는 `mdview.bat` (`1: Run-Dev`, `2: Make-EXE`, `3: Make-Setup`, `4: Test`)

## 코드 및 개발 원칙

- 주석 한국어 작성
- 에러 시 `logs/` 폴더에 기록 후 안전하게 복구 및 계속 진행
- **Karpathy 개발 가이드라인 4원칙**:
  1. **Think Before Coding**: 가정과 트레이드오프를 숨기지 말고 명시한다. 모호하면 추측하지 말고 질문한다.
  2. **Simplicity First**: 요청된 범위만 최소 코드로 구현한다. 불필요한 추상화나 과도한 설정을 피한다.
  3. **Surgical Changes**: 필요한 곳만 정밀하게 수정한다. 무관한 인접 코드·주석을 임의 수정하지 않고 자신이 만든 미사용 코드만 정리한다.
  4. **Goal-Driven Execution**: 검증 가능한 성공 기준을 정의하고 통과할 때까지 반복 검증한다.

## 브랜치 운영 규칙

- 모든 코드 수정 및 신규 개발 작업은 항상 **`develop` 브랜치**에서 진행합니다.
- 개발 및 기능 구현 검증이 완료된 소스코드는 최종적으로 `main` 브랜치로 병합(Merge)하며 릴리즈를 진행합니다.

## 버전 관리 및 넘버링 규칙

- **형식**: `Major.Minor.Build.YYMMDD` (예: `0.1.0.261126`)
- **위치**: 프로젝트 루트 `VERSION` 파일 (단일 진실 원천, SSOT)
- **Rust / Tauri 매니페스트 연동**:
  - `src-tauri/build.rs`가 `VERSION`을 읽어 `MDVIEW_VERSION`으로 컴파일 타임 주입
  - `src-tauri/Cargo.toml`, `src-tauri/core/Cargo.toml`, `src-tauri/tauri.conf.json`, `package.json`의 SemVer 3자리는 앞 3자리(`Major.Minor.Build`)와 동기화 유지
- **업버전 요청 시 처리 기준** (모든 버전 변경 시 날짜는 항상 변경 당시의 당일 날짜 `YYMMDD`로 갱신):
  - **"메이저 버전 올려줘"**: 메이저 숫자 1 증가 + 마이너 `0` + 빌드번호 `0` + 변경 당시 날짜(`YYMMDD`) 갱신 (예: `0.1.2.261126` → `1.0.0.261127`)
  - **"마이너 버전 올려줘"**: 마이너 숫자 1 증가 + 빌드번호 `0` + 변경 당시 날짜(`YYMMDD`) 갱신 (예: `0.1.2.261126` → `0.2.0.261127`)
  - **"빌드번호 올리자"** 또는 **"빌드버전 올리자"**: 날짜 변경 여부와 무관하게 해당 마이너 버전 내에서 빌드번호 1 누적 증가(메이저/마이너 변경 시 `0`으로 리셋) + 변경 당시 날짜(`YYMMDD`)로 항상 갱신 (예: `0.1.0.261126` → `0.1.1.261126`, 다음 날 증가 시 `0.1.1.261126` → `0.1.2.261127`)
- **Git 태그 반영**:
  - `develop` 브랜치 작업 중에는 태그를 달지 않음
  - `main` 브랜치로 최종 병합(Merge) 완료 시점에만 `main` 브랜치에서 버전 태그(예: `v0.1.0.261126`) 생성 및 반영

## 워크로그 및 커밋 규칙

- 사소한 수정 때마다 잦은 커밋을 하는 것을 철저히 방지합니다.
- 사용자가 직접 **"커밋하자"** 또는 **"/commit"**을 요청하거나 **버전/빌드번호를 올렸을 때**, 반드시 아래 순서를 준수하여 수행합니다:
  1. `docs/WORKLOG_CURRENT.md` 워크로그 최신 갱신 완료
  2. `docs/WORKLOG.md` 상세 이력 누적 기록
  3. 필요 시 `CLAUDE.md` 및 설계서(`docs/mdview_design_vXX_YYMMDD.md`) 갱신 완료
  4. 모든 문서의 갱신 상태가 누락 없이 정리된 것을 확인한 후 최종 일괄 Git 커밋 진행 (버전/빌드번호 업 시 원격 저장소 연결 상태에서 자동 푸시 포함)

## 사용자 설정 영속성 원칙

- 설정 파일은 **실행파일과 같은 디렉토리(`exe_dir/config.toml`)**에 포터블 방식으로 저장합니다.
- 상단 툴바 창 토글 상태(파일탐색창·뷰어창·에디터창 표시 여부), 뷰어↔에디터 배치 순서(`viewer_first` / `editor_first`), 패널 분할 폭, 즐겨찾기 목록, 마지막 선택 폴더 및 **상단 멀티 탭 세션(`open_tabs`, `active_tab`)**을 영구 보존하며 사용자가 변경하기 전까지 이전 설정을 유지합니다.

## 보안 규칙 (필수)

- 작성된 모든 코드와 대화 내용은 외부 노출 금지 및 인공지능 모델 학습에 절대 사용 금지
- API 키·시크릿을 PowerShell·코드·명령어에 직접 하드코딩 절대 금지
- 모든 키는 반드시 `config.env`에서만 로드
- 테스트 명령 실행 시에도 키 값을 화면(터미널)에 노출하지 않음
- 키가 필요한 테스트는 반드시 `config.env`를 파일로 읽는 방식으로만 실행
- `.env` 및 `config.env`는 절대 git 업로드 금지

## 타 프로젝트 참조(Cross-Project Reference) 규칙

- 본 세션은 `mdview` 전용 개발 환경입니다.
- `d:/AxProjects/matools/`, `d:/AxProjects/codmap/` 등 타 프로젝트 폴더는 **코드 분석 및 참고용(Read-Only)**입니다.
- 사용자가 명시적으로 타 프로젝트 수정을 지시하지 않는 한, **타 프로젝트의 코드, 버전, 설정, 문서를 절대로 임의 수정하거나 커밋하지 않습니다.**
- 버전 관리, 커밋, 푸시, 태그 작업은 항상 오직 `mdview` 프로젝트에 대해서만 수행합니다.

## 작업이력 관리 규칙

- 현재 상태: `docs/WORKLOG_CURRENT.md` (자동 로딩, 30~40줄 유지)
- 전체 이력: `docs/WORKLOG.md` (아카이브, 필요 시만 열람)
- "작업이력 정리하자" 또는 "worklog 갱신하자" 요청 시:
  1. `WORKLOG_CURRENT.md` "다음 작업" 섹션 갱신
  2. `WORKLOG_CURRENT.md` "최근 완료" 섹션에 핵심만 요약 추가
  3. `WORKLOG.md` 아카이브에 상세 이력 추가 (날짜 섹션)
  4. `CLAUDE.md`는 그라운드룰 변경이 있을 때만 수정

@docs/WORKLOG_CURRENT.md
