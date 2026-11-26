use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

/// 선두 바이트 검사 크기 (8KB)
const HEADER_SAMPLE_BYTES: usize = 8192;

/// 탐색 단계에서 즉시 건너뛸 디렉토리 이름
const IGNORED_DIRS: &[&str] = &[
    ".git",
    "target",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    "dist",
    "build",
];

/// 1단계에서 즉시 텍스트로 허용할 확장자 (소문자)
const TEXT_EXTENSIONS: &[&str] = &[
    "md", "markdown", "html", "htm", "json", "txt", "yaml", "yml", "toml", "xml", "csv", "tsv",
    "log", "ini", "conf", "rs", "py", "js", "ts", "go", "css", "sql", "sh", "ps1",
];

/// 1단계에서 즉시 제외할 바이너리 확장자 (소문자)
const BINARY_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "exe", "dll", "so", "pdb", "lib", "a",
    "zip", "7z", "tar", "gz", "rar", "pdf", "docx", "xlsx", "pptx", "mp3", "mp4", "wav", "avi",
    "mkv", "sqlite", "db", "wasm",
];

/// 파일탐색창 리스트 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: String,
    pub size_bytes: u64,
}

/// 미등록·무확장자 파일의 선두 바이트를 검사해 텍스트 열람 가능 여부를 판별
pub fn is_likely_text_file(path: &Path) -> bool {
    let Ok(mut file) = File::open(path) else {
        return false;
    };

    let mut buf = [0u8; HEADER_SAMPLE_BYTES];
    let Ok(n) = file.read(&mut buf) else {
        return false;
    };

    if n == 0 {
        return true;
    }

    let sample = &buf[..n];
    if sample.contains(&0x00) {
        return false;
    }

    // 샘플 경계에서 멀티바이트 UTF-8 문자가 잘린 경우 유효 접두사까지만 검사
    let valid_prefix = match std::str::from_utf8(sample) {
        Ok(s) => s.as_bytes(),
        Err(err) => {
            if err.error_len().is_some() {
                return false;
            }
            &sample[..err.valid_up_to()]
        }
    };

    if valid_prefix.is_empty() {
        return false;
    }

    let control_count = valid_prefix
        .iter()
        .filter(|&&b| b < 0x20 && b != b'\t' && b != b'\n' && b != b'\r')
        .count();

    // 제어 문자 비율이 5% 초과 시 바이너리로 간주
    control_count * 20 <= valid_prefix.len()
}

/// 지정 폴더 직속 항목 중 무시 폴더·바이너리 파일을 제외한 목록을 반환
pub fn list_viewable_entries(dir_path: &Path) -> Result<Vec<FileEntry>, String> {
    if !dir_path.is_dir() {
        return Err(format!("유효한 폴더가 아닙니다: {}", dir_path.display()));
    }

    let read_dir = fs::read_dir(dir_path)
        .map_err(|e| format!("폴더를 읽을 수 없습니다 ({}): {e}", dir_path.display()))?;

    let mut entries = Vec::new();
    for item in read_dir {
        let Ok(entry) = item else {
            continue;
        };
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();

        let Ok(meta) = entry.metadata() else {
            continue;
        };

        if meta.is_dir() {
            if IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            entries.push(FileEntry {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir: true,
                extension: String::new(),
                size_bytes: 0,
            });
            continue;
        }

        if !meta.is_file() {
            continue;
        }

        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        if BINARY_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }

        let is_viewable = TEXT_EXTENSIONS.contains(&ext.as_str()) || is_likely_text_file(&path);
        if !is_viewable {
            continue;
        }

        entries.push(FileEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_dir: false,
            extension: ext,
            size_bytes: meta.len(),
        });
    }

    // 폴더 우선, 같은 유형 내에서는 대소문자 무시 오름차순 정렬
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });

    Ok(entries)
}

/// 지정 경로의 상위 디렉토리 경로를 반환 (루트이거나 부모가 없으면 None)
pub fn get_parent_dir(path: &Path) -> Option<String> {
    path.parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(|p| p.to_string_lossy().to_string())
}

/// 전달된 경로 목록 각각의 파일시스템 존재 여부를 순서대로 반환
pub fn check_paths_exist(paths: &[String]) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).exists()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_scan_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("시계 오류")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("mdview_scan_{tag}_{nanos}"));
        fs::create_dir_all(&dir).expect("임시 폴더 생성 실패");
        dir
    }

    #[test]
    fn filters_ignored_dirs_and_binary_files() {
        let root = temp_scan_dir("filter");
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::create_dir_all(root.join("target")).unwrap();
        fs::create_dir_all(root.join("docs")).unwrap();

        fs::write(root.join("README.md"), "# mdview\n").unwrap();
        fs::write(root.join("page.html"), "<h1>Hi</h1>").unwrap();
        fs::write(root.join("data.json"), "{}").unwrap();
        fs::write(root.join("image.png"), b"\x89PNG\r\n\x1a\n").unwrap();
        fs::write(root.join("LICENSE"), "MIT License\n한글 테스트").unwrap();
        fs::write(root.join("raw_blob"), b"\x00\x01\x02\x03binary").unwrap();

        let entries = list_viewable_entries(&root).expect("스캔 실패");
        let names: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();

        assert_eq!(names, vec!["docs", "data.json", "LICENSE", "page.html", "README.md"]);

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn gets_parent_dir_and_checks_paths_exist() {
        let root = temp_scan_dir("parent");
        let child = root.join("sub");
        fs::create_dir_all(&child).unwrap();
        let missing = root.join("missing.txt");

        assert_eq!(
            get_parent_dir(&child),
            Some(root.to_string_lossy().to_string())
        );
        assert_eq!(get_parent_dir(Path::new("single_segment")), None);

        let exists = check_paths_exist(&[
            child.to_string_lossy().to_string(),
            missing.to_string_lossy().to_string(),
        ]);
        assert_eq!(exists, vec![true, false]);

        let _ = fs::remove_dir_all(root);
    }
}
