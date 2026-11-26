import { invoke } from "@tauri-apps/api/core";
import { basicSetup, EditorView } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import DOMPurify from "dompurify";
import hljs from "highlight.js";
import "highlight.js/styles/github.css";
import katex from "katex";
import "katex/dist/katex.min.css";
import "./styles.css";

interface LayoutConfig {
  show_explorer: boolean;
  show_viewer: boolean;
  show_editor: boolean;
  pane_order: "viewer_first" | "editor_first";
  explorer_width: number;
  favorites_ratio: number;
  content_split_ratio: number;
}

interface AppConfig {
  window: {
    width: number;
    height: number;
    x: number;
    y: number;
    maximized: boolean;
  };
  layout: LayoutConfig;
  editor: {
    font_family: string;
    font_size: number;
    tab_size: number;
    word_wrap: boolean;
  };
  viewer: {
    theme: string;
    font_size: number;
  };
  session: {
    last_folder: string;
    open_tabs: string[];
    active_tab: string | null;
  };
  favorites: Array<{
    kind: string;
    name: string;
    path: string;
  }>;
}

const DEFAULT_WELCOME_MD = `# mdview 시작하기

**mdview**는 빠르고 가벼운 마크다운 뷰어 겸 에디터입니다.

- 좌측 사이드바에서 **파일탐색창 · 뷰어창 · 에디터창**을 자유롭게 켜고 끌 수 있습니다.
- \`⇄\` 버튼으로 **뷰어 ↔ 에디터** 좌우 순서를 바꾸고 설정을 유지합니다.

## 수식(KaTeX) 및 표 테스트

인라인 수식: $E = mc^2$

$$
\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}
$$

| 항목 | 상태 |
|---|---|
| Rust + Tauri v2 | 준비 완료 |
| KaTeX 오프라인 수식 | 적용됨 |

\`\`\`python
def hello(name: str) -> str:
    return f"안녕, {name}!"
\`\`\`
`;

const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let currentConfig: AppConfig | null = null;
let editorView: EditorView | null = null;
let renderTimer: number | null = null;

/** DOMPurify 정제 후 KaTeX 및 코드 하이라이팅 순으로 마크다운 미리보기 갱신 */
async function renderMarkdownPreview(source: string, container: HTMLElement): Promise<void> {
  let rawHtml: string;
  if (isTauriRuntime()) {
    rawHtml = await invoke<string>("render_markdown", { content: source });
  } else {
    rawHtml = `<pre>${source.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] ?? c))}</pre>`;
  }

  // KaTeX MathML/SVG 속성이 제거되지 않도록 반드시 DOMPurify를 먼저 수행
  container.innerHTML = DOMPurify.sanitize(rawHtml);

  container.querySelectorAll<HTMLElement>(".math-inline, .math-display").forEach((el) => {
    const expr = el.textContent ?? "";
    const displayMode = el.classList.contains("math-display");
    katex.render(expr, el, { displayMode, throwOnError: false });
  });

  container.querySelectorAll<HTMLElement>("pre code").forEach((block) => {
    hljs.highlightElement(block);
  });
}

/** HTML 파일을 스크립트 차단 샌드박스 iframe으로 렌더링 */
export function renderSandboxedHtml(htmlSource: string, container: HTMLElement): void {
  container.innerHTML = "";
  const frame = document.createElement("iframe");
  frame.className = "sandbox-frame";
  frame.setAttribute("sandbox", "");
  frame.srcdoc = htmlSource;
  container.appendChild(frame);
}

/** 현재 레이아웃 설정을 DOM 및 사이드바 버튼에 반영 */
function applyLayout(layout: LayoutConfig): void {
  const explorerPane = document.getElementById("explorer-pane");
  const viewerPane = document.getElementById("viewer-pane");
  const editorPane = document.getElementById("editor-pane");
  const panesContainer = document.getElementById("panes-container");

  const btnExplorer = document.getElementById("btn-toggle-explorer");
  const btnViewer = document.getElementById("btn-toggle-viewer");
  const btnEditor = document.getElementById("btn-toggle-editor");
  const btnSwap = document.getElementById("btn-swap-panes");

  explorerPane?.classList.toggle("hidden", !layout.show_explorer);
  viewerPane?.classList.toggle("hidden", !layout.show_viewer);
  editorPane?.classList.toggle("hidden", !layout.show_editor);

  btnExplorer?.classList.toggle("active", layout.show_explorer);
  btnViewer?.classList.toggle("active", layout.show_viewer);
  btnEditor?.classList.toggle("active", layout.show_editor);

  if (panesContainer) {
    panesContainer.classList.remove("viewer-first", "editor-first");
    panesContainer.classList.add(
      layout.pane_order === "editor_first" ? "editor-first" : "viewer-first"
    );
  }
  btnSwap?.classList.toggle("active", layout.pane_order === "editor_first");
}

/** config.toml의 폰트 및 글꼴 크기를 CSS 변수로 반영 */
function applyTypography(config: AppConfig): void {
  const rootStyle = document.documentElement.style;
  if (config.editor.font_family.trim()) {
    rootStyle.setProperty("--font-mono", config.editor.font_family);
  }
  rootStyle.setProperty("--editor-font-size", `${config.editor.font_size}px`);
  rootStyle.setProperty("--viewer-font-size", `${config.viewer.font_size}px`);
}

async function persistCurrentConfig(): Promise<void> {
  if (!currentConfig || !isTauriRuntime()) {
    return;
  }
  await invoke("save_config", { config: currentConfig });
}

function renderWelcomeTab(): void {
  const tabBar = document.getElementById("tab-bar");
  if (!tabBar) return;
  tabBar.innerHTML = `<div class="tab-item active" role="tab" aria-selected="true"><span>welcome.md</span></div>`;
}

async function bootstrap(): Promise<void> {
  const viewerContent = document.getElementById("viewer-content");
  const editorHost = document.getElementById("editor-host");

  if (!viewerContent || !editorHost) {
    return;
  }

  if (isTauriRuntime()) {
    const version = await invoke<string>("get_app_version");
    document.title = `MD View - v${version}`;
    currentConfig = await invoke<AppConfig>("load_config");
  } else {
    currentConfig = {
      window: { width: 1440, height: 900, x: 120, y: 80, maximized: false },
      layout: {
        show_explorer: true,
        show_viewer: true,
        show_editor: true,
        pane_order: "viewer_first",
        explorer_width: 280,
        favorites_ratio: 0.35,
        content_split_ratio: 0.5,
      },
      editor: {
        font_family: '"D2Coding", "Consolas", "Malgun Gothic", monospace',
        font_size: 14,
        tab_size: 2,
        word_wrap: true,
      },
      viewer: { theme: "light", font_size: 15 },
      session: { last_folder: "", open_tabs: [], active_tab: null },
      favorites: [],
    };
  }

  applyTypography(currentConfig);
  applyLayout(currentConfig.layout);
  renderWelcomeTab();

  editorView = new EditorView({
    doc: DEFAULT_WELCOME_MD,
    extensions: [
      basicSetup,
      markdown(),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        if (renderTimer !== null) {
          window.clearTimeout(renderTimer);
        }
        renderTimer = window.setTimeout(() => {
          const text = editorView?.state.doc.toString() ?? "";
          void renderMarkdownPreview(text, viewerContent);
        }, 120);
      }),
    ],
    parent: editorHost,
  });

  await renderMarkdownPreview(DEFAULT_WELCOME_MD, viewerContent);

  document.getElementById("btn-toggle-explorer")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.show_explorer = !currentConfig.layout.show_explorer;
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });

  document.getElementById("btn-toggle-viewer")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.show_viewer = !currentConfig.layout.show_viewer;
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });

  document.getElementById("btn-toggle-editor")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.show_editor = !currentConfig.layout.show_editor;
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });

  document.getElementById("btn-swap-panes")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.pane_order =
      currentConfig.layout.pane_order === "viewer_first" ? "editor_first" : "viewer_first";
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });
}

void bootstrap();
