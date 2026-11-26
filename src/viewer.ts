import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import DOMPurify from "dompurify";
import hljs from "highlight.js";
import katex from "katex";
import type { EditorTab } from "./types";

const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdown", "mkd"]);
const HTML_EXTENSIONS = new Set(["html", "htm", "xhtml"]);

let renderSequence = 0;

/** HTML 문자열 내 특수문자 이스케이프 */
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 뷰어 내 외부 링크 클릭 시 기본 브라우저로 열고 WebView 페이지 이탈 방지 */
export function bindViewerLinkHandler(viewerContentEl: HTMLElement): void {
  viewerContentEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest("a");
    if (!anchor) return;

    const href = anchor.getAttribute("href");
    if (!href) return;

    if (href.startsWith("#")) {
      return;
    }

    event.preventDefault();
    if (href.startsWith("http://") || href.startsWith("https://")) {
      void openUrl(href);
    }
  });
}

/** 현재 탭 확장자와 내용에 맞춰 우측/좌측 뷰어 렌더링 */
export async function renderTabViewer(
  tab: EditorTab,
  viewerContentEl: HTMLElement,
  viewerMetaEl: HTMLElement,
  htmlToggleEl: HTMLElement,
  btnHtmlPreview: HTMLButtonElement,
  btnHtmlSource: HTMLButtonElement
): Promise<void> {
  const seq = ++renderSequence;
  const ext = tab.extension.toLowerCase();

  // HTML 파일: 미리보기(sandbox iframe) / 소스(highlight.js) 전환 지원
  if (HTML_EXTENSIONS.has(ext)) {
    htmlToggleEl.classList.remove("hidden");
    const isPreview = tab.htmlMode === "preview";
    btnHtmlPreview.classList.toggle("active", isPreview);
    btnHtmlSource.classList.toggle("active", !isPreview);

    if (isPreview) {
      viewerContentEl.dataset.viewerMode = "html-preview";
      viewerContentEl.classList.add("html-preview-mode");
      viewerContentEl.innerHTML = "";
      const iframe = document.createElement("iframe");
      iframe.className = "sandbox-frame";
      iframe.setAttribute("sandbox", "");
      iframe.srcdoc = tab.content;
      viewerContentEl.appendChild(iframe);
      viewerMetaEl.textContent = "HTML 미리보기 (sandbox)";
    } else {
      viewerContentEl.dataset.viewerMode = "code";
      viewerContentEl.classList.remove("html-preview-mode");
      const highlighted = hljs.highlight(tab.content, { language: "xml" }).value;
      viewerContentEl.innerHTML = `<pre class="viewer-code-view"><code class="hljs language-xml">${highlighted}</code></pre>`;
      viewerMetaEl.textContent = "HTML 소스";
    }
    return;
  }

  htmlToggleEl.classList.add("hidden");
  viewerContentEl.classList.remove("html-preview-mode");

  // Markdown 파일: Rust pulldown-cmark -> DOMPurify(data-source-line 보존) -> KaTeX -> highlight.js
  if (MARKDOWN_EXTENSIONS.has(ext)) {
    const rawHtml = await invoke<string>("render_markdown", { content: tab.content });
    if (seq !== renderSequence) return;

    viewerContentEl.dataset.viewerMode = "markdown";
    const safeHtml = DOMPurify.sanitize(rawHtml, { ADD_ATTR: ["data-source-line"] });
    viewerContentEl.innerHTML = safeHtml;

    viewerContentEl.querySelectorAll<HTMLElement>(".math-inline").forEach((el) => {
      katex.render(el.textContent ?? "", el, { displayMode: false, throwOnError: false });
    });
    viewerContentEl.querySelectorAll<HTMLElement>(".math-display").forEach((el) => {
      katex.render(el.textContent ?? "", el, { displayMode: true, throwOnError: false });
    });
    viewerContentEl.querySelectorAll<HTMLElement>("pre code").forEach((block) => {
      hljs.highlightElement(block);
    });

    viewerMetaEl.textContent = "Markdown + KaTeX";
    return;
  }

  // JSON 파일: Pretty-Print + syntax highlight, 구문 오류 시 상단 배너 표시
  if (ext === "json") {
    try {
      const parsed: unknown = JSON.parse(tab.content);
      const formatted = JSON.stringify(parsed, null, 2);
      const highlighted = hljs.highlight(formatted, { language: "json" }).value;
      viewerContentEl.dataset.viewerMode = "json-formatted";
      viewerContentEl.innerHTML = `<pre class="viewer-code-view"><code class="hljs language-json">${highlighted}</code></pre>`;
      viewerMetaEl.textContent = "JSON (포맷팅됨)";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      viewerContentEl.dataset.viewerMode = "code";
      viewerContentEl.innerHTML =
        `<div class="viewer-error-banner">JSON 파싱 오류: ${escapeHtml(message)}</div>` +
        `<pre class="viewer-code-view"><code>${escapeHtml(tab.content)}</code></pre>`;
      viewerMetaEl.textContent = "JSON (구문 오류)";
    }
    return;
  }

  // 일반 코드 및 텍스트 파일: 고정폭 코드 뷰어 + highlight.js
  viewerContentEl.dataset.viewerMode = "code";
  if (ext && hljs.getLanguage(ext)) {
    const highlighted = hljs.highlight(tab.content, { language: ext }).value;
    viewerContentEl.innerHTML = `<pre class="viewer-code-view"><code class="hljs language-${escapeHtml(ext)}">${highlighted}</code></pre>`;
    viewerMetaEl.textContent = `${ext.toUpperCase()} 소스`;
    return;
  }

  viewerContentEl.innerHTML = `<pre class="viewer-code-view"><code>${escapeHtml(tab.content)}</code></pre>`;
  viewerMetaEl.textContent = ext ? `${ext.toUpperCase()} · 텍스트` : "텍스트";
}
