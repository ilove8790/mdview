use pulldown_cmark::{html, Event, Options, Parser, Tag};
use std::cell::Cell;
use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TagInjectState {
    Idle,
    AwaitOpenAngle(usize),
    InTagName(usize),
}

/// HTML 출력 스트림의 지정된 블록 시작 태그에 `data-source-line` 속성을 1회 주입하는 라이터
struct LineAnnotatingWriter<'a> {
    out: &'a mut String,
    state: &'a Cell<TagInjectState>,
}

impl fmt::Write for LineAnnotatingWriter<'_> {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        if self.state.get() == TagInjectState::Idle {
            self.out.push_str(s);
            return Ok(());
        }

        for ch in s.chars() {
            match self.state.get() {
                TagInjectState::Idle => {
                    self.out.push(ch);
                }
                TagInjectState::AwaitOpenAngle(line) => {
                    self.out.push(ch);
                    if ch == '<' {
                        self.state.set(TagInjectState::InTagName(line));
                    }
                }
                TagInjectState::InTagName(line) => {
                    if matches!(ch, ' ' | '\t' | '\n' | '\r' | '/' | '>') {
                        let _ = write!(self.out, " data-source-line=\"{line}\"");
                        self.out.push(ch);
                        self.state.set(TagInjectState::Idle);
                    } else {
                        self.out.push(ch);
                    }
                }
            }
        }
        Ok(())
    }
}

/// 각 줄의 시작 바이트 오프셋 테이블 생성
fn compute_line_starts(markdown: &str) -> Vec<usize> {
    let mut starts = vec![0];
    for (idx, byte) in markdown.bytes().enumerate() {
        if byte == b'\n' {
            starts.push(idx + 1);
        }
    }
    starts
}

/// 바이트 오프셋을 1-based 줄 번호로 변환
fn offset_to_line(line_starts: &[usize], offset: usize) -> usize {
    line_starts.partition_point(|&start| start <= offset).max(1)
}

/// 블록 시작 이벤트가 소스 줄 번호 매핑 대상인지 판별
fn should_annotate_event(event: &Event<'_>) -> bool {
    match event {
        Event::Start(tag) => matches!(
            tag,
            Tag::Paragraph
                | Tag::Heading { .. }
                | Tag::BlockQuote(_)
                | Tag::CodeBlock(_)
                | Tag::Item
                | Tag::Table(_)
                | Tag::TableHead
                | Tag::TableRow
        ),
        Event::Rule => true,
        _ => false,
    }
}

/// 수식 텍스트 내 HTML 특수문자를 이스케이프해 DOMPurify/브라우저 파싱 오작동 방지
fn escape_html(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

/// GFM 확장(표/각주/취소선/체크리스트), LaTeX 수식 래퍼 및 소스 줄 번호(`data-source-line`)를 포함한 HTML 변환
pub fn render_markdown_to_html(markdown: &str) -> String {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_MATH;

    let line_starts = compute_line_starts(markdown);
    let inject_state = Cell::new(TagInjectState::Idle);

    let events = Parser::new_ext(markdown, options)
        .into_offset_iter()
        .map(|(event, range)| {
            inject_state.set(TagInjectState::Idle);
            let line = offset_to_line(&line_starts, range.start);

            match event {
                Event::InlineMath(tex) => Event::Html(
                    format!(r#"<span class="math-inline">{}</span>"#, escape_html(&tex)).into(),
                ),
                Event::DisplayMath(tex) => Event::Html(
                    format!(
                        r#"<div class="math-display" data-source-line="{line}">{}</div>"#,
                        escape_html(&tex)
                    )
                    .into(),
                ),
                other => {
                    if should_annotate_event(&other) {
                        inject_state.set(TagInjectState::AwaitOpenAngle(line));
                    }
                    other
                }
            }
        });

    let mut html_output = String::with_capacity(markdown.len() * 2);
    let mut writer = LineAnnotatingWriter {
        out: &mut html_output,
        state: &inject_state,
    };
    let _ = html::write_html_fmt(&mut writer, events);
    html_output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_gfm_tables_and_tasklists() {
        let md = "| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] 완료\n- [ ] 대기\n";
        let out = render_markdown_to_html(md);

        assert!(out.contains(r#"<table data-source-line="1">"#));
        assert!(out.contains("type=\"checkbox\""));
        assert!(out.contains("checked=\"\""));
    }

    #[test]
    fn renders_inline_and_display_math_with_escaped_operators() {
        let md = "인라인 $E=mc^2$ 및 비교 $a < b & c > d$\n\n$$\n\\frac{1}{n} \\sum_{i=1}^{n} x_i\n$$\n";
        let out = render_markdown_to_html(md);

        assert!(out.contains(r#"<span class="math-inline">E=mc^2</span>"#));
        assert!(out.contains(r#"<span class="math-inline">a &lt; b &amp; c &gt; d</span>"#));
        assert!(out.contains(r#"<div class="math-display" data-source-line="3">"#));
        assert!(out.contains(r"\frac{1}{n}"));
    }

    #[test]
    fn attaches_source_line_attributes_to_markdown_blocks() {
        let md = concat!(
            "# 제목\n",           // 1
            "\n",                 // 2
            "첫 문단입니다.\n",   // 3
            "\n",                 // 4
            "## 소제목\n",        // 5
            "- 항목 1\n",         // 6
            "- 항목 2\n",         // 7
            "\n",                 // 8
            "```rust\n",          // 9
            "let x = 1;\n",       // 10
            "```\n",              // 11
            "\n",                 // 12
            "$$\n",               // 13
            "x^2\n",              // 14
            "$$\n",               // 15
            "\n",                 // 16
            "---\n",              // 17
        );
        let out = render_markdown_to_html(md);

        assert!(out.contains(r#"<h1 data-source-line="1">"#));
        assert!(out.contains(r#"<p data-source-line="3">"#));
        assert!(out.contains(r#"<h2 data-source-line="5">"#));
        assert!(out.contains(r#"<li data-source-line="6">"#));
        assert!(out.contains(r#"<li data-source-line="7">"#));
        assert!(out.contains(r#"<pre data-source-line="9">"#));
        assert!(out.contains(r#"<div class="math-display" data-source-line="13">"#));
        assert!(out.contains(r#"<hr data-source-line="17" />"#));
    }
}
