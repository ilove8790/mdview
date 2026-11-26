# mdview 프로젝트 설계서 (v02)

- **작성일**: 2026-11-26
- **설계서 버전**: v02
- **앱 버전**: 0.1.0.261126 (`Major.Minor.Build.YYMMDD`)
- **상태**: 확정본 — Phase 1 구현 기준
- **목적**: 설계서 v01 검토에서 확정된 5가지 기술·UI 결정을 반영하여 **Rust + Tauri v2** 기반 초경량 마크다운 뷰어/에디터의 상세 아키텍처, 포맷별 렌더링 파이프라인, 포터블 설정 스키마 및 IPC 인터페이스를 명세

---

## 1. v01 대비 확정 변경 사항 요약

| 결정 항목 | v01 검토 항목 | v02 확정 사항 |
|---|---|---|
| **1. 개발 언어 / 프레임워크** | Rust(Tauri/네이티브) vs Python(`uv`) | **Rust + Tauri v2** (백엔드 Rust + 프론트엔드 Vanilla TS / Vite / CodeMirror 6) |
| **2. `.html` 파일 뷰어** | 샌드박스 미리보기 vs 소스 뷰 | **`<iframe sandbox="" srcdoc="...">` 샌드박스 웹 렌더링** 기본 + `[미리보기 \| 소스]` 전환 토글 |
| **3. 설정 파일 위치** | 포터블(실행파일 위치) vs `%APPDATA%` | **실행파일과 같은 디렉토리 (`exe_dir/config.toml`)** 포터블 방식 |
| **4. Markdown 수식(Math)** | GFM 기본 vs KaTeX 수식 포함 | **포함 확정** (`pulldown-cmark` `ENABLE_MATH` + 프론트엔드 **KaTeX** 오프라인 렌더링) |
| **5. 파일 열기 방식** | 단일 파일 전환 vs 상단 멀티 탭 | **상단 멀티 탭 모드** (독립 편집 버퍼, 미저장 `*` 표시, 닫기 확인, 세션 탭 복원) |

---

## 2. 확정 기술 스택 및 로컬 빌드 환경

### 2.1 백엔드 (Rust — `src-tauri`)
| 크레이트 | 버전 | 용도 |
|---|---|---|
| `tauri` | `2.x` | 초경량 데스크톱 런타임 (OS WebView2 활용) |
| `tauri-plugin-dialog` | `2.x` | 네이티브 폴더/파일 선택 및 저장/확인 대화상자 |
| `tauri-plugin-opener` | `2.x` | 외부 `http(s)` 링크를 OS 기본 브라우저로 열기 |
| `pulldown-cmark` | `0.13.x` | CommonMark + GFM + Math(`$...$`, `$$...$$`) 고속 파서 |
| `serde`, `serde_json` | `1.x` | Tauri IPC 직렬화 및 JSON 처리 |
| `toml` | `1.x` | `config.toml` 읽기 및 저장 |

### 2.2 프론트엔드 (Vanilla TypeScript + Vite)
무거운 UI 프레임워크(React/Vue/Angular) 없이 순수 TypeScript + DOM 모듈로 번들 크기와 메모리 점유를 최소화합니다.

| 패키지 | 버전 | 용도 |
|---|---|---|
| `@tauri-apps/cli`, `@tauri-apps/api` | `^2.12` | Tauri v2 CLI 및 IPC 브리지 |
| `@tauri-apps/plugin-dialog`, `plugin-opener` | `^2.7~2.8` | 다이얼로그 및 외부 URL 실행 JS 바인딩 |
| `codemirror`, `@codemirror/lang-markdown/json/html` | `^6.x` | 줄 번호, 문법 강조, 한글 IME 안정 편집기 |
| `katex` | `^0.19` | 오프라인 LaTeX 수식(`InlineMath` / `DisplayMath`) 렌더링 |
| `dompurify` | `^3.5` | HTML/Markdown 출력 XSS 정제(Sanitization) |
| `highlight.js` | `^11.12` | 코드 블록 및 소스 뷰 구문 강조 |
| `vite`, `typescript` | `^8.3` / `^5.8` | 타입 검증 및 경량 프로덕션 번들링 (`dist/`) |

### 2.3 로컬 빌드 환경 및 최적화 설정
- **Rust 툴체인**: `stable-x86_64-pc-windows-gnu` (MinGW-w64 GCC 16.1.0, `rustc 1.99.1`, `cargo 1.99.1`)
- **사내 네트워크(Schannel) SSL CRL 대응**: Windows 환경에서 `crates.io` 접속 시 `CRYPT_E_NO_REVOCATION_CHECK` 오류가 발생하므로 프로젝트 루트 `.cargo/config.toml`에 `[http]\ncheck-revoke = false`를 적용합니다.
- **버전 단일 진실 원천(SSOT) 연동**: `src-tauri/build.rs`가 프로젝트 루트 `../VERSION` (`0.1.0.261126`, `Major.Minor.Build.YYMMDD` 형식)을 읽어 `MDVIEW_VERSION` 환경변수로 컴파일 타임 주입합니다. `Cargo.toml`, `tauri.conf.json`, `package.json`의 SemVer 3자리(`0.1.0`)와 앞 3자리(`Major.Minor.Build`)를 일치시켜 관리합니다.
- **릴리즈 바이너리 경량화 프로필 (`Cargo.toml`)**:
  ```toml
  [profile.release]
  opt-level = "s"
  lto = true
  codegen-units = 1
  strip = true
  panic = "abort"
  ```

---

## 3. UI/UX 레이아웃 및 상단 멀티 탭 명세

### 3.1 전체 4영역 + 상단 멀티 탭 구조

#### (A) 기본 배치 — 뷰어 중심 (`pane_order = "viewer_first"`)
```text
┌────┬─────────────────┬───────────────────────────────────────────────────────┐
│ 사 │  [파일탐색창]   │ [Tab1: README.md *] [Tab2: index.html] [Tab3: a.json] │
│ 이 │ ┌─────────────┐ ├───────────────────────────┬───────────────────────────┤
│ 드 │ │ 즐겨찾기    │ │         [뷰어창]          │        [에디터창]         │
│ 바 │ │ ★ mdview    │ │                           │                           │
│    │ │ ★ docs/     │ │  # Markdown 렌더링        │  1│ # Markdown 원본       │
│ 📁 │ ├─────────────┤ │  - GFM 표 / 체크박스      │  2│ - 인라인 수식 $E=mc^2$ │
│ 👁 │ │ 파일 리스트 │ │  - KaTeX 수식 블록        │  3│ - 코드 하이라이팅     │
│ ✏ │ │  README.md  │ │  - HTML 샌드박스 미리보기 │  4│ - Ctrl+S 저장         │
│ ⇄ │ │  design.md  │ │                           │                           │
│ ⚙ │ │  data.json  │ │                           │                           │
└────┴─────────────────┴───────────────────────────┴───────────────────────────┘
```

#### (B) 전환 배치 — 에디터 중심 (`pane_order = "editor_first"`)
```text
┌────┬─────────────────┬───────────────────────────────────────────────────────┐
│ 사 │  [파일탐색창]   │ [Tab1: README.md *] [Tab2: index.html] [Tab3: a.json] │
│ 이 │  (즐겨찾기 +    ├───────────────────────────┬───────────────────────────┤
│ 드 │   파일 리스트)  │        [에디터창]         │         [뷰어창]          │
│ 바 │                 │  (원본 텍스트 편집)       │  (실시간 렌더링 미리보기) │
└────┴─────────────────┴───────────────────────────┴───────────────────────────┘
```

### 3.2 상단 멀티 탭 동작 규칙
- **탭 위치**: 파일탐색창 오른쪽 작업 영역(뷰어창 + 에디터창 상단)을 가로지르는 상단 탭 바에 배치합니다.
- **자리 바꿈(`⇄`) 적용 범위**: 뷰어↔에디터 위치 전환은 탭 바 **아래 콘텐츠 영역에만** 적용되며 상단 탭 바 위치는 고정됩니다.
- **중복 열기 방지**: 이미 열린 파일 경로를 파일탐색창이나 즐겨찾기에서 다시 클릭하면 새 탭을 만들지 않고 기존 탭을 활성화합니다.
- **독립 탭 상태 관리**: 각 탭은 다음 상태를 독립적으로 보관합니다.
  - `path`, `title`, `content`, `savedContent`, `dirty` (`content !== savedContent`)
  - `lineEnding` (`"CRLF"` | `"LF"`), `htmlViewMode` (`"preview"` | `"source"`), 뷰어/에디터 스크롤 위치
- **탭 닫기 및 단축키**:
  - 탭의 `[×]` 버튼, 마우스 휠(가운데) 클릭, `Ctrl+W`로 닫기
  - `dirty == true`인 탭을 닫으려 할 때 `[저장 후 닫기 | 변경사항 버리기 | 취소]` 확인 대화상자 표시
  - `Ctrl+Tab` / `Ctrl+Shift+Tab` 순환 전환, 탭이 많아질 경우 마우스 휠 및 좌우 스크롤 지원
- **앱 종료 시 보호 및 복원**:
  - 미저장 탭이 존재하면 종료 전 저장 확인을 수행하고, 열려 있던 탭 경로 목록(`open_tabs`)과 활성 탭(`active_tab`)을 `config.toml`에 저장해 재실행 시 자동 복원합니다.

---

## 4. 포맷별 뷰어 파이프라인

### 4.1 Markdown (`.md`, `.markdown`) — GFM + KaTeX 수식
1. **Rust 파싱 (`pulldown-cmark 0.13`)**:
   - 활성화 옵션: `ENABLE_TABLES | ENABLE_FOOTNOTES | ENABLE_STRIKETHROUGH | ENABLE_TASKLISTS | ENABLE_MATH`
   - `Event::InlineMath(tex)` → `<span class="math-inline">{html_escape(tex)}</span>`
   - `Event::DisplayMath(tex)` → `<div class="math-display">{html_escape(tex)}</div>`
   - 이후 `pulldown_cmark::html::push_html()`로 안전하게 HTML 조각 생성
2. **프론트엔드 정제 및 수식·코드 렌더링 순서 (필수 준수)**:
   - **1단계 (`DOMPurify.sanitize`)**: 생성된 HTML 조각을 먼저 DOMPurify로 정제합니다. (KaTeX가 생성하는 MathML/SVG 속성이 정제 과정에서 손실되지 않도록 **반드시 KaTeX 렌더링 이전에** 실행)
   - **2단계 (`katex.render`)**: DOM 내 `.math-inline`과 `.math-display` 요소의 `textContent`를 꺼내 `katex.render(expr, el, { displayMode, throwOnError: false })`로 오프라인 렌더링합니다. 잘못된 LaTeX 문법 입력 시 앱 크래시 없이 오류 식을 붉은색 인라인 텍스트로 안전 표시합니다.
   - **3단계 (`highlight.js`)**: `<pre><code>` 블록에 구문 강조를 적용합니다.

### 4.2 HTML (`.html`, `.htm`) — 샌드박스 웹 렌더링 + 소스 토글
- **기본 모드 (`preview`)**: 뷰어 상단 미니 툴바와 함께 `<iframe sandbox="" srcdoc="...">`로 렌더링합니다.
  - `sandbox=""` 빈 속성으로 스크립트 실행(`allow-scripts` 미부여), 팝업, 폼 제출, 상위 프레임 접근(`allow-same-origin` 미부여)을 원천 차단합니다.
- **소스 모드 (`source`)**: 미니 툴바의 `[미리보기 | 소스]` 토글로 원본 HTML 코드를 `highlight.js` 구문 강조 뷰로 전환합니다.

### 4.3 JSON / 일반 텍스트 / 소스 코드
- **JSON (`.json`)**: 유효한 JSON은 2칸 들여쓰기 Pretty-Print + 구문 강조 표시, 파싱 오류가 있는 경우 오류 메시지 배너와 원본 텍스트를 함께 표시합니다.
- **일반 텍스트 / 설정 / 코드 (`.txt`, `.csv`, `.toml`, `.yaml`, `.log`, `.rs`, `.py`, `.ts`, `.go` 등)**: 확장자 기반 `highlight.js` 강조(또는 일반 텍스트) 및 자동 줄바꿈 토글을 지원합니다.

### 4.4 타이포그래피 및 폰트 정책 (비내장 OS 우선)
- **폰트 비내장 원칙**: 실행파일 크기 증가(`+1.5~8 MB`)를 피하기 위해 폰트 파일을 바이너리에 내장하지 않고 OS에 설치된 폰트를 우선 사용합니다.
- **일반 문서 본문 (가변폭)**: Markdown 본문(제목·문단·표 등)은 가독성이 좋은 가변폭 기본 폰트(`"Pretendard", "Malgun Gothic", "Segoe UI", sans-serif`)를 사용합니다.
- **에디터 및 코드·소스·텍스트 뷰어 (고정폭 필수)**: 에디터창 전체와 뷰어창 내 모든 코드·데이터 영역(Markdown 인라인/블록 코드, `.py`/`.ts`/`.go`/`.rs`/`.txt`/`.csv`/`.json`/HTML 소스 뷰)은 반드시 고정폭 폴백 체인(`"D2Coding", "Consolas", "Malgun Gothic", monospace`)을 적용하여, `D2Coding` 설치 PC에서는 이를 최우선 사용하고 미설치 PC에서도 영문·기호 정렬(`Consolas`)과 한글 가독성(`맑은 고딕`)을 동시에 유지합니다.

---

## 5. 포터블 설정 파일(`exe_dir/config.toml`) 스키마

- **경로 결정 규칙**: `std::env::current_exe()`로 현재 실행파일의 부모 디렉토리를 구해 `exe_dir/config.toml`에 저장합니다.
  - 개발 모드(`target/debug/mdview.exe`)에서는 `target/debug/config.toml`에 생성·읽기되므로 Git 작업 트리를 오염시키지 않으면서 배포 포터블 환경과 동일하게 검증할 수 있습니다.
- **저장 전략**: 임시 파일(`config.toml.tmp`)에 기록한 뒤 교체하는 원자적 저장을 사용하며, 모든 구조체 필드에 `#[serde(default)]`를 적용해 하위 호환성을 유지합니다.

```toml
[window]
width = 1440
height = 900
x = 120
y = 80
maximized = false

[layout]
show_explorer = true
show_viewer = true
show_editor = true
pane_order = "viewer_first"        # "viewer_first" | "editor_first"
explorer_width = 280
favorites_ratio = 0.35
content_split_ratio = 0.50

[editor]
font_family = "\"D2Coding\", \"Consolas\", \"Malgun Gothic\", monospace"
font_size = 14
tab_size = 2
word_wrap = true

[viewer]
theme = "light"                    # "light" | "dark"
font_size = 15

[session]
last_folder = ""
open_tabs = []                     # 마지막으로 열려 있던 파일 경로 목록
active_tab = ""                    # 마지막 활성 탭 파일 경로

[[favorites]]
kind = "project"                   # "project" | "folder" | "file"
name = "mdview 문서"
path = "D:/AxProjects/mdview/docs"
```

---

## 6. Tauri IPC 커맨드 인터페이스 명세

| 커맨드 | 입력 인자 | 반환 타입 | 역할 |
|---|---|---|---|
| `get_app_version` | 없음 | `String` | `VERSION` 파일 기반 `MDVIEW_VERSION` 반환 |
| `get_config_path` | 없음 | `Result<String, String>` | `exe_dir/config.toml` 절대 경로 반환 |
| `load_config` | 없음 | `Result<AppConfig, String>` | 포터블 `config.toml` 로드 (미존재 시 기본값 생성) |
| `save_config` | `config: AppConfig` | `Result<(), String>` | 포터블 `config.toml` 원자적 저장 |
| `list_directory` | `dir_path: String` | `Result<Vec<FileEntry>, String>` | 무시 폴더 제외 + 2단계 바이너리 필터 적용 파일 목록 |
| `read_text_file` | `path: String` | `Result<TextFileContent, String>` | 10MB 방어 + 줄바꿈(`CRLF`/`LF`) 감지 및 읽기 |
| `save_text_file` | `path, content, line_ending` | `Result<(), String>` | 원래 줄바꿈 포맷 복원 + 원자적 파일 저장 |
| `render_markdown` | `content: String` | `String` | `pulldown-cmark` GFM + Math HTML 변환 |

---

## 7. 확정 디렉토리 구조 및 구현 로드맵

### 7.1 디렉토리 구조
```text
mdview/
├── VERSION                         # 단일 버전 원본 (0.1.0.261126)
├── .cargo/config.toml              # Windows Schannel CRL 우회 설정
├── package.json                    # Vite + TS + Tauri CLI + CM6 + KaTeX + DOMPurify
├── tsconfig.json / vite.config.ts  # 프론트엔드 빌드 설정
├── index.html                      # 메인 4영역 + 멀티 탭 셸
├── src/                            # Vanilla TypeScript 프론트엔드
│   ├── main.ts
│   └── styles.css
├── src-tauri/                      # Rust Tauri v2 백엔드 (Workspace 루트)
│   ├── Cargo.toml
│   ├── build.rs                    # ../VERSION -> MDVIEW_VERSION 주입
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   ├── icons/
│   ├── core/                       # 순수 핵심 로직 크레이트 (mdview-core, GUI 의존성 격리)
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── config.rs           # exe_dir/config.toml 포터블 영속성
│   │       ├── fs_scanner.rs       # 2단계 바이너리 제외 파일 스캐너
│   │       ├── file_io.rs          # 대용량 방어 및 CRLF/LF 원자적 I/O
│   │       └── markdown.rs         # pulldown-cmark + Math HTML 변환
│   └── src/
│       ├── main.rs
│       └── lib.rs                  # Tauri IPC 커맨드 등록 및 앱 실행
└── docs/                           # 설계서 및 작업 로그
    ├── mdview_design_v01_261126.md
    ├── mdview_design_v02_261126.md
    ├── WORKLOG_CURRENT.md
    └── WORKLOG.md
```

### 7.2 단계별 구현 로드맵
- **Phase 0 (현재 스캐폴딩 완료 단계)**:
  - Git `origin` 연결(`main`, `develop` 푸시), 설계서 v02 확정, Rust + Tauri v2 스캐폴딩 및 단위 테스트 통과
- **Phase 1 (핵심 MVP 구현)**:
  - CodeMirror 6 에디터 통합(줄 번호, 문법 강조, `Ctrl+S`, 한글 IME)
  - 상단 멀티 탭 바 전체 기능(열기, 중복 활성화, 미저장 `*`, 닫기 확인, `Ctrl+W`/`Ctrl+Tab`, 세션 복원)
  - 사이드바 창 토글 + 뷰어↔에디터 자리 바꿈(`⇄`) + 드래그 분할 폭 조절(`config.toml` 연동)
  - Markdown(GFM + KaTeX) 실시간 디바운스 미리보기 + HTML 샌드박스/소스 전환 + JSON/TXT 뷰어
- **Phase 2 (파일탐색창 완성 및 감시)**:
  - 상단 즐겨찾기 CRUD(프로젝트·폴더·파일 추가/삭제/별칭/순서/무효 경로 표시)
  - 하단 디렉토리 탐색 및 실시간 필터 검색, 외부 파일 변경 감시(`notify`)
- **Phase 3 (최적화 및 배포)**:
  - `tauri build` 릴리즈 바이너리 크기·콜드 기동·메모리 프로파일링 및 사용 설명서 작성
