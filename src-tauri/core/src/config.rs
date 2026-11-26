use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// 메인 윈도우 위치 및 크기 설정
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct WindowConfig {
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub maximized: bool,
}

impl Default for WindowConfig {
    fn default() -> Self {
        Self {
            width: 1440,
            height: 900,
            x: 120,
            y: 80,
            maximized: false,
        }
    }
}

/// 4영역 패널 표시 여부 및 좌우 배치 순서 설정
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct LayoutConfig {
    pub show_explorer: bool,
    pub show_viewer: bool,
    pub show_editor: bool,
    /// "viewer_first" | "editor_first"
    pub pane_order: String,
    pub explorer_width: u32,
    pub favorites_ratio: f64,
    pub content_split_ratio: f64,
}

impl Default for LayoutConfig {
    fn default() -> Self {
        Self {
            show_explorer: true,
            show_viewer: true,
            show_editor: false,
            pane_order: "viewer_first".to_string(),
            explorer_width: 280,
            favorites_ratio: 0.35,
            content_split_ratio: 0.50,
        }
    }
}

/// 에디터 글꼴 및 편집 동작 설정
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct EditorConfig {
    pub font_family: String,
    pub font_size: u32,
    pub tab_size: u32,
    pub word_wrap: bool,
}

impl Default for EditorConfig {
    fn default() -> Self {
        Self {
            font_family: "\"D2Coding\", \"Consolas\", \"Malgun Gothic\", monospace".to_string(),
            font_size: 14,
            tab_size: 2,
            word_wrap: true,
        }
    }
}

/// 뷰어 테마 및 글꼴 크기 설정
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ViewerConfig {
    /// "light" | "dark"
    pub theme: String,
    pub font_size: u32,
}

impl Default for ViewerConfig {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            font_size: 15,
        }
    }
}

/// 마지막 작업 폴더 및 상단 멀티 탭 세션 복원 정보
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct SessionConfig {
    pub last_folder: String,
    pub open_tabs: Vec<String>,
    pub active_tab: Option<String>,
}

impl Default for SessionConfig {
    fn default() -> Self {
        Self {
            last_folder: String::new(),
            open_tabs: Vec::new(),
            active_tab: None,
        }
    }
}

/// 파일탐색창 상단 즐겨찾기 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct FavoriteItem {
    /// "project" | "folder" | "file"
    pub kind: String,
    pub name: String,
    pub path: String,
}

impl Default for FavoriteItem {
    fn default() -> Self {
        Self {
            kind: "folder".to_string(),
            name: String::new(),
            path: String::new(),
        }
    }
}

/// 포터블 config.toml 루트 구조체
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(default)]
pub struct AppConfig {
    pub window: WindowConfig,
    pub layout: LayoutConfig,
    pub editor: EditorConfig,
    pub viewer: ViewerConfig,
    pub session: SessionConfig,
    pub favorites: Vec<FavoriteItem>,
}

/// 실행파일과 같은 디렉토리의 포터블 config.toml 경로 반환
pub fn resolve_config_path() -> Result<PathBuf, String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("실행파일 경로를 확인할 수 없습니다: {e}"))?;
    let exe_dir = exe_path
        .parent()
        .ok_or_else(|| "실행파일의 상위 디렉토리를 찾을 수 없습니다.".to_string())?;
    Ok(exe_dir.join("config.toml"))
}

/// 지정 경로에서 설정을 읽고, 파일이 없으면 기본 설정 파일 생성 후 반환
pub fn load_config_from(path: &Path) -> Result<AppConfig, String> {
    if !path.exists() {
        let default_cfg = AppConfig::default();
        save_config_to(path, &default_cfg)?;
        return Ok(default_cfg);
    }

    let raw = fs::read_to_string(path)
        .map_err(|e| format!("설정 파일 읽기 실패 ({}): {e}", path.display()))?;
    toml::from_str::<AppConfig>(&raw)
        .map_err(|e| format!("설정 파일 파싱 실패 ({}): {e}", path.display()))
}

/// 임시 파일을 경유하여 설정 파일을 원자적으로 저장
pub fn save_config_to(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("설정 디렉토리 생성 실패 ({}): {e}", parent.display()))?;
    }

    let serialized = toml::to_string_pretty(config)
        .map_err(|e| format!("설정 직렬화 실패: {e}"))?;

    let tmp_name = format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("config.toml")
    );
    let tmp_path = path.with_file_name(tmp_name);

    fs::write(&tmp_path, serialized)
        .map_err(|e| format!("임시 설정 파일 쓰기 실패 ({}): {e}", tmp_path.display()))?;

    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("설정 파일 교체 실패 ({}): {e}", path.display()));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_test_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("시계 오류")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("mdview_cfg_{tag}_{nanos}"));
        fs::create_dir_all(&dir).expect("임시 디렉토리 생성 실패");
        dir
    }

    #[test]
    fn load_creates_default_file_when_missing() {
        let dir = temp_test_dir("missing");
        let cfg_path = dir.join("config.toml");

        assert!(!cfg_path.exists());
        let loaded = load_config_from(&cfg_path).expect("기본 설정 생성 실패");
        assert!(cfg_path.exists());
        assert_eq!(loaded.layout.pane_order, "viewer_first");
        assert!(loaded.layout.show_explorer);
        assert!(loaded.layout.show_viewer);
        assert!(!loaded.layout.show_editor);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn round_trip_preserves_tabs_and_pane_order() {
        let dir = temp_test_dir("roundtrip");
        let cfg_path = dir.join("config.toml");

        let mut cfg = AppConfig::default();
        cfg.layout.pane_order = "editor_first".to_string();
        cfg.layout.show_explorer = false;
        cfg.session.open_tabs = vec![
            "D:/docs/a.md".to_string(),
            "D:/docs/b.html".to_string(),
        ];
        cfg.session.active_tab = Some("D:/docs/b.html".to_string());
        cfg.favorites.push(FavoriteItem {
            kind: "project".to_string(),
            name: "mdview".to_string(),
            path: "D:/AxProjects/mdview".to_string(),
        });

        save_config_to(&cfg_path, &cfg).expect("저장 실패");
        let loaded = load_config_from(&cfg_path).expect("로드 실패");

        assert_eq!(loaded, cfg);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn partial_toml_falls_back_to_defaults() {
        let dir = temp_test_dir("partial");
        let cfg_path = dir.join("config.toml");

        fs::write(
            &cfg_path,
            "[layout]\npane_order = \"editor_first\"\n",
        )
        .expect("부분 설정 쓰기 실패");

        let loaded = load_config_from(&cfg_path).expect("부분 설정 파싱 실패");
        assert_eq!(loaded.layout.pane_order, "editor_first");
        assert!(loaded.layout.show_viewer);
        assert_eq!(loaded.window.width, 1440);

        let _ = fs::remove_dir_all(dir);
    }
}
