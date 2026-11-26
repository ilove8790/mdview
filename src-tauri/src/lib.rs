use mdview_core::config::{load_config_from, resolve_config_path, save_config_to, AppConfig};
use mdview_core::file_io::{read_text_file_impl, save_text_file_impl, TextFileContent};
use mdview_core::fs_scanner::{
    check_paths_exist as check_paths_exist_impl, get_parent_dir, list_viewable_entries, FileEntry,
};
use mdview_core::markdown::render_markdown_to_html;
use std::path::Path;
use tauri::Manager;

#[tauri::command]
fn get_app_version() -> String {
    env!("MDVIEW_VERSION").to_string()
}

#[tauri::command]
fn get_config_path() -> Result<String, String> {
    resolve_config_path().map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn load_config() -> Result<AppConfig, String> {
    let path = resolve_config_path()?;
    load_config_from(&path)
}

#[tauri::command]
fn save_config(config: AppConfig) -> Result<(), String> {
    let path = resolve_config_path()?;
    save_config_to(&path, &config)
}

#[tauri::command]
fn list_directory(dir_path: String) -> Result<Vec<FileEntry>, String> {
    list_viewable_entries(Path::new(&dir_path))
}

#[tauri::command]
fn get_parent_directory(path: String) -> Option<String> {
    get_parent_dir(Path::new(&path))
}

#[tauri::command]
fn check_paths_exist(paths: Vec<String>) -> Vec<bool> {
    check_paths_exist_impl(&paths)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<TextFileContent, String> {
    read_text_file_impl(Path::new(&path))
}

#[tauri::command]
fn save_text_file(path: String, content: String, line_ending: String) -> Result<(), String> {
    save_text_file_impl(Path::new(&path), &content, &line_ending)
}

#[tauri::command]
fn render_markdown(content: String) -> String {
    render_markdown_to_html(&content)
}

/// Tauri v2 애플리케이션 진입 런타임 실행
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(&format!("MD View - v{}", env!("MDVIEW_VERSION")));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            get_config_path,
            load_config,
            save_config,
            list_directory,
            get_parent_directory,
            check_paths_exist,
            read_text_file,
            save_text_file,
            render_markdown,
        ])
        .run(tauri::generate_context!())
        .expect("mdview Tauri 애플리케이션 실행 중 오류가 발생했습니다.");
}
