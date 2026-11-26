use std::fs;
use std::path::Path;

fn main() {
    // 프로젝트 루트 VERSION 파일을 읽어 컴파일 타임 환경변수(MDVIEW_VERSION)로 주입
    let version_path = Path::new("../VERSION");
    println!("cargo:rerun-if-changed=../VERSION");

    let app_version = fs::read_to_string(version_path)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());

    println!("cargo:rustc-env=MDVIEW_VERSION={app_version}");

    tauri_build::build();
}
