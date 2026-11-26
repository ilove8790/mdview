use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

/// 기본 안전 읽기 상한 (10MB)
pub const MAX_SAFE_TEXT_BYTES: u64 = 10 * 1024 * 1024;

/// 파일 읽기 응답 구조체
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TextFileContent {
    pub path: String,
    pub content: String,
    /// 원본 줄바꿈 형식: "CRLF" | "LF"
    pub line_ending: String,
    pub size_bytes: u64,
}

fn detect_line_ending(raw: &str) -> &'static str {
    if raw.contains("\r\n") {
        "CRLF"
    } else {
        "LF"
    }
}

fn apply_line_ending(content: &str, line_ending: &str) -> String {
    let lf_normalized = content.replace("\r\n", "\n");
    if line_ending.eq_ignore_ascii_case("CRLF") {
        lf_normalized.replace('\n', "\r\n")
    } else {
        lf_normalized
    }
}

/// 지정 크기 상한을 적용하여 UTF-8 텍스트 파일을 읽고 줄바꿈 형식을 감지
pub fn read_text_file_with_limit(path: &Path, max_bytes: u64) -> Result<TextFileContent, String> {
    let meta = fs::metadata(path)
        .map_err(|e| format!("파일 정보를 읽을 수 없습니다 ({}): {e}", path.display()))?;

    if !meta.is_file() {
        return Err(format!("파일이 아닙니다: {}", path.display()));
    }

    let size_bytes = meta.len();
    if size_bytes > max_bytes {
        return Err(format!(
            "파일 크기가 안전 제한({max_bytes} bytes)을 초과했습니다 ({size_bytes} bytes): {}",
            path.display()
        ));
    }

    let bytes = fs::read(path)
        .map_err(|e| format!("파일 읽기 실패 ({}): {e}", path.display()))?;

    if bytes.contains(&0x00) {
        return Err(format!("바이너리 파일은 열 수 없습니다: {}", path.display()));
    }

    let raw = String::from_utf8(bytes)
        .map_err(|_| format!("UTF-8 텍스트 파일이 아닙니다: {}", path.display()))?;

    let line_ending = detect_line_ending(&raw).to_string();
    let content = raw.replace("\r\n", "\n");

    Ok(TextFileContent {
        path: path.to_string_lossy().to_string(),
        content,
        line_ending,
        size_bytes,
    })
}

/// 기본 10MB 안전 제한으로 텍스트 파일 읽기
pub fn read_text_file_impl(path: &Path) -> Result<TextFileContent, String> {
    read_text_file_with_limit(path, MAX_SAFE_TEXT_BYTES)
}

/// 원래 줄바꿈 형식(CRLF/LF)을 복원하여 임시 파일 경유 원자적 저장
pub fn save_text_file_impl(path: &Path, content: &str, line_ending: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("상위 폴더 생성 실패 ({}): {e}", parent.display()))?;
    }

    let output = apply_line_ending(content, line_ending);
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.txt");
    let tmp_path = path.with_file_name(format!(".{file_name}.mdview.tmp"));

    fs::write(&tmp_path, output.as_bytes())
        .map_err(|e| format!("임시 파일 저장 실패 ({}): {e}", tmp_path.display()))?;

    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("파일 저장 교체 실패 ({}): {e}", path.display()));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_io_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("시계 오류")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("mdview_io_{tag}_{nanos}"));
        fs::create_dir_all(&dir).expect("임시 폴더 생성 실패");
        dir
    }

    #[test]
    fn preserves_crlf_and_lf_line_endings() {
        let dir = temp_io_dir("eol");
        let crlf_file = dir.join("crlf.md");
        let lf_file = dir.join("lf.md");

        fs::write(&crlf_file, b"line1\r\nline2\r\n").unwrap();
        let read_crlf = read_text_file_impl(&crlf_file).expect("CRLF 읽기 실패");
        assert_eq!(read_crlf.line_ending, "CRLF");
        assert_eq!(read_crlf.content, "line1\nline2\n");

        save_text_file_impl(&crlf_file, "a\nb\n", &read_crlf.line_ending).expect("CRLF 저장 실패");
        assert_eq!(fs::read(&crlf_file).unwrap(), b"a\r\nb\r\n");

        fs::write(&lf_file, b"line1\nline2\n").unwrap();
        let read_lf = read_text_file_impl(&lf_file).expect("LF 읽기 실패");
        assert_eq!(read_lf.line_ending, "LF");
        save_text_file_impl(&lf_file, "x\ny\n", &read_lf.line_ending).expect("LF 저장 실패");
        assert_eq!(fs::read(&lf_file).unwrap(), b"x\ny\n");

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_oversized_and_binary_files() {
        let dir = temp_io_dir("guard");
        let large_file = dir.join("large.txt");
        let bin_file = dir.join("bin.dat");

        fs::write(&large_file, "0123456789abcdef").unwrap();
        let err_large = read_text_file_with_limit(&large_file, 8).unwrap_err();
        assert!(err_large.contains("안전 제한"));

        fs::write(&bin_file, b"abc\x00def").unwrap();
        let err_bin = read_text_file_impl(&bin_file).unwrap_err();
        assert!(err_bin.contains("바이너리"));

        let _ = fs::remove_dir_all(dir);
    }
}
