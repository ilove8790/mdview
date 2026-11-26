use pulldown_cmark::{html, Event, Options, Parser};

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

/// GFM 확장(표/각주/취소선/체크리스트) 및 LaTeX 수식 래퍼를 포함한 HTML 변환
pub fn render_markdown_to_html(markdown: &str) -> String {
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_MATH;

    let parser = Parser::new_ext(markdown, options).map(|event| match event {
        Event::InlineMath(tex) => {
            Event::Html(format!(r#"<span class="math-inline">{}</span>"#, escape_html(&tex)).into())
        }
        Event::DisplayMath(tex) => {
            Event::Html(format!(r#"<div class="math-display">{}</div>"#, escape_html(&tex)).into())
        }
        other => other,
    });

    let mut html_output = String::with_capacity(markdown.len() * 2);
    html::push_html(&mut html_output, parser);
    html_output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_gfm_tables_and_tasklists() {
        let md = "| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] 완료\n- [ ] 대기\n";
        let out = render_markdown_to_html(md);

        assert!(out.contains("<table>"));
        assert!(out.contains("type=\"checkbox\""));
        assert!(out.contains("checked=\"\""));
    }

    #[test]
    fn renders_inline_and_display_math_with_escaped_operators() {
        let md = "인라인 $E=mc^2$ 및 비교 $a < b & c > d$\n\n$$\n\\frac{1}{n} \\sum_{i=1}^{n} x_i\n$$\n";
        let out = render_markdown_to_html(md);

        assert!(out.contains(r#"<span class="math-inline">E=mc^2</span>"#));
        assert!(out.contains(r#"<span class="math-inline">a &lt; b &amp; c &gt; d</span>"#));
        assert!(out.contains(r#"<div class="math-display">"#));
        assert!(out.contains(r"\frac{1}{n}"));
    }
}
