# mdview 프로젝트 설계서 (v04)

- **작성일**: 2026-11-26
- **설계서 버전**: v04
- **앱 버전**: 0.2.0.261126 (`Major.Minor.Build.YYMMDD`)
- **상태**: 확정본 — Phase 1 MVP 전체 기능(안전 편집/저장/닫기/종료 수명주기 + 즐겨찾기/폴더 탐색기 + 멀티 탭 + 포맷별 뷰어) 반영
- **목적**: v03의 상단 툴바/동일 수평선 UI 구조를 계승하면서, 실수 편집 방지형 **읽기전용(`읽기전용`/`편집가능`) + 깜빡이는 `저장` 버튼 + 미저장 탭 경고 수명주기**, **즐겨찾기·폴더 탐색 UI**, **다중 파일 포맷 뷰어** 및 **세션 자동 복원** 아키텍처를 확정 명세

---

## 1. v03 대비 추가·변경 사항 요약

| 변경 영역 | v03 상태 | v04 Phase 1 MVP 확정 구조 |
|---|---|---|
| **에디터 모드 배지** | `Read`/`Write` 전역 플래그 | `'에디터'` 라벨 다음 위치에 **`읽기전용`(회색, 기본값)** / **`편집가능`(빨강)** 배치 — **탭별 독립 상태(`EditorTab.readOnly`)** 관리 |
| **저장 버튼 및 자동 잠금** | 미구현 | `UTF-8 · LF` 왼쪽에 `[저장]` 버튼 배치 (`읽기전용`·미수정 시 회색 비활성, **수정 시 빨강 깜빡임**), 저장 성공 시 **`읽기전용` 자동 복귀** |
| **미저장 보호 6종** | 미구현 | 미저장 탭 빨강 글자 + `*` 표시, `편집가능→읽기전용` 3버튼 확인, `Ctrl+S`, `Ctrl+Z` 원복 시 dirty 자동 해제, 저장 실패 시 편집가능 유지, 탭 닫기(`×`/중간 클릭/`Ctrl+W`) 및 **앱 종료(`onCloseRequested`)** 시 미저장 탭 순차 활성화·질의 |
| **즐겨찾기·파일 탐색기** | 빈 목록 플레이스홀더 | 즐겨찾기 `[+ 폴더]` / `[+ 파일]` / `[★]` / `[×]` 및 경로 존재 검증(`check_paths_exist`), 폴더 선택(`[📂 폴더]`), 상위 이동(`[⬆]`), 새로고침(`[↻]`), 하위 폴더·텍스트 파일 탐색 |
| **멀티 탭 및 뷰어** | `welcome.md` 단일 마크다운 | 경로 중복 방지 멀티 탭, 확장자별 뷰어 (**Markdown+KaTeX**, **HTML 미리보기/소스 전환**, **JSON Pretty-Print+에러 배너**, **코드·텍스트 highlight.js**) 및 세션(`open_tabs`, `active_tab`, `last_folder`) 자동 복원 |

---

## 2. 안전 편집 · 저장 · 닫기 · 종료 수명주기

### 2.1 탭별 상태 모델 (`src/types.ts`)
- 각 탭(`EditorTab`)은 `id`, `path`, `name`, `extension`, `content`, `savedContent`, `lineEnding("LF" | "CRLF")`, `readOnly`, `isVirtual`, `htmlMode`를 독립 보관합니다.
- `isTabDirty(tab)`는 가상 환영 탭(`welcome.md`)을 제외한 탭에서 `tab.content !== tab.savedContent`로 계산됩니다.
- 모든 실파일 탭은 열릴 때 기본값이 **`readOnly = true` (`읽기전용`)**이며, **`welcome.md` 가상 탭은 항상 읽기전용**입니다.

### 2.2 상태 전이 및 엣지 케이스
```text
[읽기전용] ──(배지 클릭)──▶ [편집가능] ──(내용 수정)──▶ [편집가능 + dirty] (탭: 빨강+* / 저장 버튼: 빨강 깜빡임)
    ▲                           │                                  │
    │                   (수정 없이 배지 클릭)               (저장 버튼 / Ctrl+S)
    └───────────────────────────┴──────────────────────────────────┘
                                       성공: savedContent 갱신 + 자동 읽기전용 복귀
                                       실패: 에러 모달 표시 + 편집가능/dirty 그대로 유지
```
1. **편집 중 `읽기전용` 복귀 클릭**: dirty 상태이면 `[저장 후 읽기전용] / [변경사항 버리고 읽기전용] / [취소]` 3버튼 확인 모달(`showConfirmModal`)을 표시합니다.
2. **`Ctrl+S` 저장**: 현재 탭이 `편집가능`이고 dirty 상태일 때만 동작하며 `[저장]` 버튼과 동일하게 저장 후 자동으로 `읽기전용`으로 전환합니다.
3. **`Ctrl+Z` 원복**: CodeMirror `updateListener`에서 매 수정마다 `tab.content !== savedContent`를 비교하므로 최초 본문으로 되돌리면 dirty·깜빡임·탭 `*` 표시가 즉시 해제됩니다.
4. **탭 전환 & Undo 격리**: 탭 전환 시 `EditorState.create(...)`로 에디터 상태를 재구성해 다른 파일의 변경 이력으로 Undo가 넘어가지 않도록 분리합니다.
5. **탭 닫기 (`tryCloseTab`)**: dirty 탭 닫기 시 해당 탭을 먼저 활성화한 뒤 `[저장] / [저장 안 함] / [취소]`를 묻고, 마지막 실파일 탭이 닫히면 `welcome.md`를 복원합니다.
6. **앱 종료 (`getCurrentWindow().onCloseRequested`)**:
   - `capabilities/default.json`에 `"core:window:allow-close"`, `"core:window:allow-destroy"` 권한을 부여합니다.
   - 종료 이벤트 수신 즉시 동기적으로 `event.preventDefault()`를 호출한 뒤, 모든 dirty 탭을 순회·활성화하여 하나씩 저장 여부를 묻습니다. `[취소]` 또는 저장 실패 시 종료를 중단하며, 모두 처리되면 세션 저장 후 `appWindow.destroy()`로 종료합니다.

---

## 3. 파일 탐색기 및 백엔드 확장

### 3.1 추가된 Rust Tauri IPC (`src-tauri/core/src/fs_scanner.rs`, `src-tauri/src/lib.rs`)
- `get_parent_directory(path: String) -> Option<String>`: 현재 작업 폴더의 상위 폴더 경로 반환(루트 시 `None`).
- `check_paths_exist(paths: Vec<String>) -> Vec<bool>`: 즐겨찾기 목록 및 `session.last_folder`의 파일시스템 존재 여부 일괄 점검.

### 3.2 즐겨찾기 · 폴더 탐색 동작 (`src/main.ts`, `src/dialogs.ts`)
- **즐겨찾기 상단**: `[+ 폴더]` / `[+ 파일]` 클릭 시 `@tauri-apps/plugin-dialog`의 `open()`으로 OS 선택창을 띄우고, 별칭·분류(`folder` / `project` / `file`) 모달(`#favorite-modal`)을 거쳐 중복 검사 후 `config.toml`에 영구 저장합니다. 존재하지 않는 경로는 `.missing` 취소선·경고 상태로 표시되며 `[×]`로 삭제합니다.
- **파일 리스트 하단**: `[📂 폴더]`로 작업 폴더 선택, `[★]`로 현재 폴더 즐겨찾기 등록, `[⬆]`로 상위 폴더 이동, `[↻]`로 목록 새로고침을 수행합니다. 폴더 클릭 시 하위 디렉토리 탐색, 파일 클릭 시 탭 중복 검사 후 열기를 수행합니다.

---

## 4. 프론트엔드 모듈 구조 및 단축키

| 모듈 | 주요 책임 |
|---|---|
| [types.ts](file:///D:/AxProjects/mdview/src/types.ts) | `AppConfig`(Rust `config.rs` 1:1 매칭), `EditorTab`, `FileEntry`, `TextFileContent`, `isTabDirty`, `normalizePath`, `basenameOf` |
| [dialogs.ts](file:///D:/AxProjects/mdview/src/dialogs.ts) | 공용 확인/알림 모달(`showConfirmModal`, `showAlertModal`), 즐겨찾기 입력 모달(`showFavoriteModal`) |
| [viewer.ts](file:///D:/AxProjects/mdview/src/viewer.ts) | `renderTabViewer` (Markdown `pulldown-cmark`→`DOMPurify`→`KaTeX`→`highlight.js`, HTML `sandbox iframe` 미리보기/소스 전환, JSON Pretty-Print+에러 배너, 코드/텍스트), `openUrl` 외부 링크 연결 |
| [main.ts](file:///D:/AxProjects/mdview/src/main.ts) | 멀티 탭 상태, 에디터 `읽기전용`/`편집가능`/저장 제어, 탐색기/즐겨찾기 UI, 설정 모달, 세션 복원, 종료 인터셉트 |

### 4.1 지원 단축키
- `Ctrl+S`: 현재 탭 저장 (편집가능 + dirty 상태일 때 저장 후 자동 읽기전용)
- `Ctrl+W`: 현재 탭 닫기 (미저장 시 확인)
- `Ctrl+Tab` / `Ctrl+Shift+Tab`: 열려 있는 탭 순환 이동
- `Ctrl+B`: 좌측 파일탐색창 표시/숨김 토글
- `Esc`: 열린 모달(`#settings-modal`, `#confirm-modal`, `#favorite-modal`) 닫기
