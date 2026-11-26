import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { html } from "@codemirror/lang-html";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { basicSetup, EditorView } from "codemirror";
import "highlight.js/styles/github.css";
import "katex/dist/katex.min.css";
import "./styles.css";
import { showAlertModal, showConfirmModal, showFavoriteModal } from "./dialogs";
import { createScrollSyncController, getEditorTopLine, getViewerTopLine } from "./scroll_sync";
import {
  basenameOf,
  isTabDirty,
  normalizePath,
  type AppConfig,
  type EditorTab,
  type FavoriteItem,
  type FileEntry,
  type LayoutConfig,
  type TextFileContent,
} from "./types";
import { bindViewerLinkHandler, renderTabViewer } from "./viewer";

const DEFAULT_WELCOME_MD = `# mdview 시작하기

**mdview**는 빠르고 가벼운 마크다운·텍스트 뷰어 겸 에디터입니다.

- 상단 툴바에서 **파일탐색창 · 뷰어창 · 에디터창** 표시 여부와 **좌우 순서(\`⇄\`)**, **설정(\`⚙\`)**을 조정할 수 있습니다.
- 파일탐색창에서 **즐겨찾기(\`+ 폴더\` / \`+ 파일\` / \`★\`)** 및 **폴더 열기(\`📂 폴더\`)**로 원하는 문서를 열어보세요.
- 모든 파일은 실수로 편집되는 것을 막기 위해 기본 **읽기전용**으로 열립니다. 수정이 필요할 때만 **편집가능**으로 전환한 뒤 **저장(\`Ctrl+S\`)**하세요.

## 수식(KaTeX) 및 표 테스트

인라인 수식: $E = mc^2$

$$
\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}
$$

| 항목 | 상태 |
|---|---|
| Rust + Tauri v2 | 준비 완료 |
| KaTeX 오프라인 수식 | 적용됨 |
| 안전 편집 / 저장 잠금 | 활성화 |

\`\`\`python
def hello(name: str) -> str:
    return f"안녕, {name}!"
\`\`\`
`;

const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let currentConfig: AppConfig | null = null;
let editorView: EditorView | null = null;
let tabs: EditorTab[] = [];
let activeTabId = "";
let tabCounter = 0;

let currentFolderPath = "";
let currentParentPath: string | null = null;
let currentFolderEntries: FileEntry[] = [];
const pathExistsMap = new Map<string, boolean>();

let isSyncingEditor = false;
let renderTimer: number | null = null;
let isHandlingWindowClose = false;
let isEditorOpen = false;
const scrollSync = createScrollSyncController();

const readOnlyCompartment = new Compartment();
const wordWrapCompartment = new Compartment();
const tabSizeCompartment = new Compartment();
const languageCompartment = new Compartment();

function createDefaultConfig(): AppConfig {
  return {
    window: { width: 1440, height: 900, x: 120, y: 80, maximized: false },
    layout: {
      show_explorer: true,
      show_viewer: true,
      show_editor: false,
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

function createWelcomeTab(): EditorTab {
  return {
    id: "welcome",
    path: null,
    name: "welcome.md",
    extension: "md",
    content: DEFAULT_WELCOME_MD,
    savedContent: DEFAULT_WELCOME_MD,
    lineEnding: "LF",
    readOnly: true,
    isVirtual: true,
    htmlMode: "preview",
  };
}

function getActiveTab(): EditorTab | undefined {
  return tabs.find((t) => t.id === activeTabId);
}

function getLanguageExtension(ext: string): Extension {
  const lower = ext.toLowerCase();
  if (["md", "markdown", "mdown", "mkd"].includes(lower)) {
    return markdown();
  }
  if (lower === "json") {
    return json();
  }
  if (["html", "htm", "xhtml"].includes(lower)) {
    return html();
  }
  return [];
}

function buildEditorExtensions(tab: EditorTab): Extension[] {
  const config = currentConfig ?? createDefaultConfig();
  return [
    basicSetup,
    languageCompartment.of(getLanguageExtension(tab.extension)),
    wordWrapCompartment.of(config.editor.word_wrap ? EditorView.lineWrapping : []),
    tabSizeCompartment.of(EditorState.tabSize.of(config.editor.tab_size)),
    readOnlyCompartment.of(EditorState.readOnly.of(tab.readOnly)),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged || isSyncingEditor) return;
      const active = getActiveTab();
      if (!active || active.id !== tab.id) return;

      const wasDirty = isTabDirty(active);
      active.content = update.state.doc.toString();
      const nowDirty = isTabDirty(active);

      if (wasDirty !== nowDirty) {
        renderTabs();
        updateEditorControls(active);
      }

      scheduleViewerRender(active);
    }),
  ];
}

function scheduleViewerRender(tab: EditorTab): void {
  if (renderTimer !== null) {
    window.clearTimeout(renderTimer);
  }
  renderTimer = window.setTimeout(() => {
    const active = getActiveTab();
    if (active && active.id === tab.id) {
      void refreshViewer(active, { syncFromEditor: true });
    }
  }, 120);
}

async function refreshViewer(
  tab?: EditorTab,
  options: { syncFromEditor?: boolean; resetToTop?: boolean } = {}
): Promise<void> {
  const target = tab ?? getActiveTab();
  const viewerContentEl = document.getElementById("viewer-content");
  const viewerMetaEl = document.getElementById("viewer-meta");
  const htmlToggleEl = document.getElementById("viewer-html-toggle");
  const btnHtmlPreview = document.getElementById("btn-html-preview") as HTMLButtonElement | null;
  const btnHtmlSource = document.getElementById("btn-html-source") as HTMLButtonElement | null;

  if (
    !target ||
    !viewerContentEl ||
    !viewerMetaEl ||
    !htmlToggleEl ||
    !btnHtmlPreview ||
    !btnHtmlSource
  ) {
    return;
  }

  if (!isTauriRuntime() && ["md", "markdown", "mdown", "mkd"].includes(target.extension.toLowerCase())) {
    viewerContentEl.dataset.viewerMode = "code";
    htmlToggleEl.classList.add("hidden");
    viewerContentEl.classList.remove("html-preview-mode");
    viewerContentEl.innerHTML = `<pre class="viewer-code-view"></pre>`;
    const codeEl = viewerContentEl.querySelector("pre");
    if (codeEl) codeEl.textContent = target.content;
    viewerMetaEl.textContent = "Markdown (미리보기)";
  } else {
    await renderTabViewer(
      target,
      viewerContentEl,
      viewerMetaEl,
      htmlToggleEl,
      btnHtmlPreview,
      btnHtmlSource
    );
  }

  if (options.resetToTop) {
    scrollSync.resetScroll(viewerContentEl, editorView);
  } else if (options.syncFromEditor && isEditorOpen && editorView && target.id === activeTabId) {
    scrollSync.syncViewerFromEditor(viewerContentEl, editorView);
  }
}

/** 에디터 헤더의 읽기전용/편집가능 딱지, 저장 버튼 깜빡임, UTF-8/줄바꿈 메타 동기화 */
function updateEditorControls(tab?: EditorTab): void {
  const target = tab ?? getActiveTab();
  const modeBtn = document.getElementById("btn-editor-mode") as HTMLButtonElement | null;
  const saveBtn = document.getElementById("btn-editor-save") as HTMLButtonElement | null;
  const metaEl = document.getElementById("editor-meta");
  const editorHost = document.getElementById("editor-host");

  if (!target) return;

  const isReadOnly = target.isVirtual || target.readOnly;
  const dirty = isTabDirty(target);
  const canSave = !target.isVirtual && !isReadOnly && dirty;

  if (modeBtn) {
    modeBtn.textContent = isReadOnly ? "읽기전용" : "편집가능";
    modeBtn.classList.toggle("read", isReadOnly);
    modeBtn.classList.toggle("write", !isReadOnly);
    modeBtn.title = target.isVirtual
      ? "기본 안내 문서는 항상 읽기전용입니다"
      : isReadOnly
        ? "읽기전용 상태 — 클릭하면 편집가능으로 전환"
        : "편집가능 상태 — 클릭하면 읽기전용으로 전환";
  }

  if (saveBtn) {
    saveBtn.disabled = !canSave;
    saveBtn.classList.toggle("dirty-blink", canSave);
  }

  if (metaEl) {
    metaEl.textContent = `UTF-8 · ${target.lineEnding}`;
  }

  editorHost?.classList.toggle("readonly", isReadOnly);
}

function syncActiveTabToEditor(tab: EditorTab): void {
  if (!editorView) return;
  isSyncingEditor = true;
  try {
    editorView.setState(
      EditorState.create({
        doc: tab.content,
        extensions: buildEditorExtensions(tab),
      })
    );
  } finally {
    isSyncingEditor = false;
  }
  updateEditorControls(tab);
}

/** 현재 레이아웃 설정을 DOM 및 상단 가로 툴바 버튼에 반영 */
function applyLayout(layout: LayoutConfig): void {
  const paneToolbar = document.getElementById("pane-toolbar");
  const paneOrderGroup = document.getElementById("pane-order-group");
  const explorerPane = document.getElementById("explorer-pane");
  const viewerPane = document.getElementById("viewer-pane");
  const editorPane = document.getElementById("editor-pane");
  const panesContainer = document.getElementById("panes-container");

  const btnExplorer = document.getElementById("btn-toggle-explorer");
  const btnViewer = document.getElementById("btn-toggle-viewer");
  const btnEditor = document.getElementById("btn-toggle-editor");
  const btnSwap = document.getElementById("btn-swap-panes");
  const btnViewerEditorToggle = document.getElementById("btn-viewer-editor-toggle");

  document.documentElement.style.setProperty("--explorer-width", `${layout.explorer_width}px`);
  paneToolbar?.classList.toggle("compact", !layout.show_explorer);

  explorerPane?.classList.toggle("hidden", !layout.show_explorer);
  viewerPane?.classList.toggle("hidden", !layout.show_viewer);
  editorPane?.classList.toggle("hidden", !isEditorOpen);

  btnExplorer?.classList.toggle("active", layout.show_explorer);
  btnViewer?.classList.toggle("active", layout.show_viewer);
  btnEditor?.classList.toggle("active", isEditorOpen);

  if (btnViewerEditorToggle) {
    btnViewerEditorToggle.textContent = isEditorOpen ? "에디터 닫기" : "에디터 열기";
    btnViewerEditorToggle.classList.toggle("open", isEditorOpen);
    btnViewerEditorToggle.title = isEditorOpen
      ? "오른쪽 에디터 창 닫기"
      : "오른쪽에 에디터 창 열기";
  }

  const orderClass = layout.pane_order === "editor_first" ? "editor-first" : "viewer-first";
  panesContainer?.classList.remove("viewer-first", "editor-first");
  panesContainer?.classList.add(orderClass);

  paneOrderGroup?.classList.remove("viewer-first", "editor-first");
  paneOrderGroup?.classList.add(orderClass);

  if (btnSwap) {
    btnSwap.title =
      orderClass === "editor-first"
        ? "현재: 에디터 | 뷰어 — 클릭하면 좌우 위치 전환"
        : "현재: 뷰어 | 에디터 — 클릭하면 좌우 위치 전환";
  }

  window.requestAnimationFrame(updateTabScrollButtons);
}

/** 탭 오버플로우 시에만 좌우 수평 스크롤 화살표 표시 및 활성화 제어 */
function updateTabScrollButtons(): void {
  const tabBar = document.getElementById("tab-bar");
  const btnLeft = document.getElementById("btn-tab-scroll-left") as HTMLButtonElement | null;
  const btnRight = document.getElementById("btn-tab-scroll-right") as HTMLButtonElement | null;
  if (!tabBar || !btnLeft || !btnRight) return;

  const hasOverflow = tabBar.scrollWidth > tabBar.clientWidth + 1;
  btnLeft.classList.toggle("hidden", !hasOverflow);
  btnRight.classList.toggle("hidden", !hasOverflow);

  if (hasOverflow) {
    btnLeft.disabled = tabBar.scrollLeft <= 1;
    btnRight.disabled = tabBar.scrollLeft + tabBar.clientWidth >= tabBar.scrollWidth - 1;
  }
}

function applyEditorSettings(config: AppConfig): void {
  const rootStyle = document.documentElement.style;
  if (config.editor.font_family.trim()) {
    rootStyle.setProperty("--font-mono", config.editor.font_family);
  }
  rootStyle.setProperty("--editor-font-size", `${config.editor.font_size}px`);
  rootStyle.setProperty("--viewer-font-size", `${config.viewer.font_size}px`);

  if (editorView) {
    editorView.dispatch({
      effects: [
        wordWrapCompartment.reconfigure(config.editor.word_wrap ? EditorView.lineWrapping : []),
        tabSizeCompartment.reconfigure(EditorState.tabSize.of(config.editor.tab_size)),
      ],
    });
  }
}

async function persistCurrentConfig(): Promise<void> {
  if (!currentConfig || !isTauriRuntime()) {
    return;
  }
  try {
    await invoke("save_config", { config: currentConfig });
  } catch (error) {
    console.error("config.toml 저장 실패:", error);
  }
}

function syncSessionConfig(): void {
  if (!currentConfig) return;
  const realTabs = tabs.filter((t) => !t.isVirtual && t.path);
  currentConfig.session.open_tabs = realTabs.map((t) => t.path as string);
  const active = getActiveTab();
  currentConfig.session.active_tab = active && !active.isVirtual ? active.path : null;
}

function renderTabs(): void {
  const tabBar = document.getElementById("tab-bar");
  if (!tabBar) return;

  tabBar.innerHTML = "";
  for (const tab of tabs) {
    const dirty = isTabDirty(tab);
    const isActive = tab.id === activeTabId;

    const item = document.createElement("div");
    item.className = "tab-item";
    if (isActive) item.classList.add("active");
    if (dirty) item.classList.add("dirty");
    item.setAttribute("role", "tab");
    item.setAttribute("aria-selected", String(isActive));
    item.title = tab.path ?? tab.name;

    const titleSpan = document.createElement("span");
    titleSpan.className = "tab-title";
    titleSpan.textContent = dirty ? `${tab.name} *` : tab.name;
    item.appendChild(titleSpan);

    if (!tab.isVirtual) {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "tab-close-btn";
      closeBtn.title = "탭 닫기 (Ctrl+W)";
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        void tryCloseTab(tab.id);
      });
      item.appendChild(closeBtn);
    }

    item.addEventListener("click", () => {
      if (tab.id !== activeTabId) {
        setActiveTab(tab.id);
      }
    });

    item.addEventListener("auxclick", (event) => {
      if (event.button === 1 && !tab.isVirtual) {
        event.preventDefault();
        void tryCloseTab(tab.id);
      }
    });

    tabBar.appendChild(item);

    if (isActive) {
      queueMicrotask(() => {
        item.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    }
  }

  window.requestAnimationFrame(updateTabScrollButtons);
}

function setActiveTab(tabId: string, persistSession = true): void {
  const target = tabs.find((t) => t.id === tabId);
  if (!target) return;

  activeTabId = target.id;
  syncActiveTabToEditor(target);

  const viewerContent = document.getElementById("viewer-content");
  if (viewerContent) {
    scrollSync.resetScroll(viewerContent, editorView);
  }

  void refreshViewer(target, { resetToTop: true });
  renderTabs();
  renderFileList();

  if (persistSession) {
    syncSessionConfig();
    void persistCurrentConfig();
  }
}

async function openFileInTab(
  filePath: string,
  options: { activate?: boolean; persistSession?: boolean; silentError?: boolean } = {}
): Promise<boolean> {
  const activate = options.activate ?? true;
  const persistSession = options.persistSession ?? true;

  const existing = tabs.find((t) => t.path && normalizePath(t.path) === normalizePath(filePath));
  if (existing) {
    if (activate) {
      setActiveTab(existing.id, persistSession);
    }
    return true;
  }

  try {
    const loaded = await invoke<TextFileContent>("read_text_file", { path: filePath });
    const fileName = basenameOf(loaded.path);
    const dotIndex = fileName.lastIndexOf(".");
    const extension = dotIndex > 0 ? fileName.slice(dotIndex + 1).toLowerCase() : "";

    const newTab: EditorTab = {
      id: `tab-${++tabCounter}`,
      path: loaded.path,
      name: fileName,
      extension,
      content: loaded.content,
      savedContent: loaded.content,
      lineEnding: loaded.line_ending === "CRLF" ? "CRLF" : "LF",
      readOnly: true,
      isVirtual: false,
      htmlMode: "preview",
    };

    if (tabs.length === 1 && tabs[0].isVirtual) {
      tabs = [];
    }
    tabs.push(newTab);

    if (activate) {
      setActiveTab(newTab.id, persistSession);
    } else {
      renderTabs();
    }
    return true;
  } catch (error) {
    if (!options.silentError) {
      const message = error instanceof Error ? error.message : String(error);
      await showAlertModal("파일 열기 실패", message);
    }
    return false;
  }
}

/** 수정 내용 저장 후 성공 시 자동으로 읽기전용 복귀, 실패 시 편집가능+미저장 유지 */
async function saveTab(tab: EditorTab): Promise<boolean> {
  if (tab.isVirtual || !tab.path || !isTauriRuntime()) {
    return false;
  }

  try {
    await invoke("save_text_file", {
      path: tab.path,
      content: tab.content,
      lineEnding: tab.lineEnding,
    });
    tab.savedContent = tab.content;
    tab.readOnly = true;

    if (tab.id === activeTabId) {
      editorView?.dispatch({
        effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(true)),
      });
      updateEditorControls(tab);
    }
    renderTabs();
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showAlertModal("저장 실패", `파일 저장 중 오류가 발생했습니다.\n\n${message}`);
    return false;
  }
}

/** 읽기전용 ↔ 편집가능 전환 (편집 중 미저장 내용 존재 시 3버튼 확인) */
async function toggleEditorMode(): Promise<void> {
  const tab = getActiveTab();
  if (!tab) return;

  if (tab.isVirtual) {
    await showAlertModal(
      "읽기전용 안내",
      "welcome.md는 기본 안내 문서로 항상 읽기전용입니다.\n파일탐색창에서 파일을 열어 편집해 주세요."
    );
    return;
  }

  if (tab.readOnly) {
    tab.readOnly = false;
    editorView?.dispatch({
      effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(false)),
    });
    updateEditorControls(tab);
    editorView?.focus();
    return;
  }

  if (!isTabDirty(tab)) {
    tab.readOnly = true;
    editorView?.dispatch({
      effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(true)),
    });
    updateEditorControls(tab);
    return;
  }

  const choice = await showConfirmModal({
    title: "읽기전용 전환 확인",
    message: `'${tab.name}' 파일에 저장되지 않은 변경사항이 있습니다.\n저장 후 읽기전용으로 전환할까요?`,
    buttons: [
      { id: "save", label: "저장 후 읽기전용", variant: "primary" },
      { id: "discard", label: "변경사항 버리고 읽기전용", variant: "danger" },
      { id: "cancel", label: "취소", variant: "secondary" },
    ],
    cancelId: "cancel",
  });

  if (choice === "save") {
    await saveTab(tab);
  } else if (choice === "discard") {
    tab.content = tab.savedContent;
    tab.readOnly = true;
    syncActiveTabToEditor(tab);
    void refreshViewer(tab);
    renderTabs();
  }
}

/** 뷰어 현재 줄 위치를 유지하며 오른쪽 에디터 창 열기 */
function openEditorPane(): void {
  if (isEditorOpen || !currentConfig) return;

  const viewerContent = document.getElementById("viewer-content");
  const targetLine =
    viewerContent && editorView
      ? getViewerTopLine(viewerContent, editorView.state.doc.lines)
      : 1;

  isEditorOpen = true;
  currentConfig.layout.show_editor = true;
  applyLayout(currentConfig.layout);
  updateEditorControls();

  if (viewerContent && editorView) {
    const activeEditor = editorView;
    activeEditor.requestMeasure();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (isEditorOpen && editorView === activeEditor) {
          scrollSync.syncBothToLine(targetLine, viewerContent, activeEditor, true);
        }
      });
    });
  }
}

/** 에디터 창 닫기 (미저장 파일 존재 시 순차 저장/폐기/취소 확인 및 읽기전용 초기화) */
async function closeEditorPane(): Promise<boolean> {
  if (!isEditorOpen || !currentConfig) return true;

  const dirtyIds = tabs.filter(isTabDirty).map((t) => t.id);
  const orderedDirtyIds = dirtyIds.includes(activeTabId)
    ? [activeTabId, ...dirtyIds.filter((id) => id !== activeTabId)]
    : dirtyIds;

  for (const id of orderedDirtyIds) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab || !isTabDirty(tab)) continue;

    setActiveTab(tab.id, false);
    const choice = await showConfirmModal({
      title: "에디터 닫기 — 미저장 확인",
      message: `'${tab.name}' 파일에 저장되지 않은 변경사항이 있습니다.\n에디터를 닫기 전에 저장하시겠습니까?`,
      buttons: [
        { id: "save", label: "저장 후 닫기", variant: "primary" },
        { id: "discard", label: "변경사항 버리고 닫기", variant: "danger" },
        { id: "cancel", label: "취소", variant: "secondary" },
      ],
      cancelId: "cancel",
    });

    if (choice === "cancel") {
      return false;
    }
    if (choice === "save") {
      const saved = await saveTab(tab);
      if (!saved) return false;
    } else {
      tab.content = tab.savedContent;
      tab.readOnly = true;
      if (tab.id === activeTabId) {
        syncActiveTabToEditor(tab);
        await refreshViewer(tab);
      }
      renderTabs();
    }
  }

  const viewerContent = document.getElementById("viewer-content");
  const keepLine = editorView ? getEditorTopLine(editorView) : 1;
  const totalLines = editorView ? editorView.state.doc.lines : 1;

  for (const tab of tabs) {
    tab.readOnly = true;
  }
  const active = getActiveTab();
  if (active && editorView) {
    editorView.dispatch({
      effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(true)),
    });
  }

  isEditorOpen = false;
  currentConfig.layout.show_editor = false;
  if (!currentConfig.layout.show_viewer) {
    currentConfig.layout.show_viewer = true;
  }
  applyLayout(currentConfig.layout);
  updateEditorControls(active);

  if (viewerContent) {
    window.requestAnimationFrame(() => {
      scrollSync.syncViewerOnlyToLine(viewerContent, keepLine, totalLines);
    });
  }

  return true;
}

async function toggleEditorPane(): Promise<void> {
  if (isEditorOpen) {
    await closeEditorPane();
  } else {
    openEditorPane();
  }
}

async function promptDirtyTabForClose(tab: EditorTab, contextTitle: string, message: string): Promise<boolean> {
  setActiveTab(tab.id, false);
  const choice = await showConfirmModal({
    title: contextTitle,
    message,
    buttons: [
      { id: "save", label: "저장", variant: "primary" },
      { id: "discard", label: "저장 안 함", variant: "danger" },
      { id: "cancel", label: "취소", variant: "secondary" },
    ],
    cancelId: "cancel",
  });

  if (choice === "cancel") {
    return false;
  }
  if (choice === "save") {
    return saveTab(tab);
  }
  return true;
}

async function tryCloseTab(tabId: string): Promise<boolean> {
  const index = tabs.findIndex((t) => t.id === tabId);
  if (index === -1) return false;

  const target = tabs[index];
  if (target.isVirtual) return false;

  if (isTabDirty(target)) {
    const canProceed = await promptDirtyTabForClose(
      target,
      "미저장 파일 닫기",
      `'${target.name}' 파일의 변경사항이 저장되지 않았습니다.\n닫기 전에 저장하시겠습니까?`
    );
    if (!canProceed) return false;
  }

  const removeIdx = tabs.findIndex((t) => t.id === tabId);
  if (removeIdx === -1) return false;
  tabs.splice(removeIdx, 1);

  if (tabs.length === 0) {
    const welcome = createWelcomeTab();
    tabs = [welcome];
    setActiveTab(welcome.id);
    return true;
  }

  if (activeTabId === tabId) {
    const nextTab = tabs[Math.min(removeIdx, tabs.length - 1)];
    setActiveTab(nextTab.id);
  } else {
    renderTabs();
    syncSessionConfig();
    void persistCurrentConfig();
  }
  return true;
}

/** 즐겨찾기 경로 존재 여부 일괄 점검 */
async function refreshFavoritesExistence(): Promise<void> {
  pathExistsMap.clear();
  if (!currentConfig || !isTauriRuntime() || currentConfig.favorites.length === 0) {
    return;
  }
  const paths = currentConfig.favorites.map((fav) => fav.path);
  try {
    const existsList = await invoke<boolean[]>("check_paths_exist", { paths });
    paths.forEach((p, idx) => {
      pathExistsMap.set(normalizePath(p), existsList[idx] ?? true);
    });
  } catch (error) {
    console.error("즐겨찾기 경로 확인 실패:", error);
  }
}

function getFavoriteIcon(kind: string): string {
  if (kind === "project") return "🗂";
  if (kind === "file") return "📄";
  return "📁";
}

function renderFavorites(): void {
  const container = document.getElementById("favorites-list");
  if (!container) return;

  const favorites = currentConfig?.favorites ?? [];
  if (favorites.length === 0) {
    container.innerHTML = `<div class="empty-hint">상단 [+ 폴더] / [+ 파일] 또는 파일 리스트의 [★] 버튼으로 즐겨찾기를 등록하세요.</div>`;
    return;
  }

  container.innerHTML = "";
  favorites.forEach((fav, idx) => {
    const exists = pathExistsMap.get(normalizePath(fav.path)) ?? true;
    const isSelectedFolder =
      fav.kind !== "file" &&
      Boolean(currentFolderPath) &&
      normalizePath(fav.path) === normalizePath(currentFolderPath);

    const row = document.createElement("div");
    row.className = "list-item";
    if (!exists) row.classList.add("missing");
    if (isSelectedFolder) row.classList.add("selected");
    row.title = exists ? fav.path : `${fav.path} (경로를 찾을 수 없음)`;

    const icon = document.createElement("span");
    icon.className = "list-item-icon";
    icon.textContent = getFavoriteIcon(fav.kind);

    const label = document.createElement("span");
    label.className = "list-item-label";
    label.textContent = fav.name || basenameOf(fav.path);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "list-item-delete";
    deleteBtn.title = "즐겨찾기에서 제거";
    deleteBtn.textContent = "×";
    deleteBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      void removeFavorite(idx);
    });

    row.appendChild(icon);
    row.appendChild(label);
    row.appendChild(deleteBtn);

    row.addEventListener("click", () => {
      if (!exists) {
        void showAlertModal("경로 없음", `즐겨찾기 경로를 찾을 수 없습니다.\n\n${fav.path}`);
        return;
      }
      if (fav.kind === "file") {
        void openFileInTab(fav.path);
      } else {
        void loadFolder(fav.path);
      }
    });

    container.appendChild(row);
  });
}

async function addFavoriteWithModal(
  targetPath: string,
  defaultKind: "folder" | "project" | "file",
  lockKind: boolean
): Promise<void> {
  if (!currentConfig) return;

  const normalized = normalizePath(targetPath);
  const duplicate = currentConfig.favorites.find((f) => normalizePath(f.path) === normalized);
  if (duplicate) {
    await showAlertModal(
      "중복 알림",
      `이미 즐겨찾기에 등록된 항목입니다.\n이름: ${duplicate.name}\n경로: ${duplicate.path}`
    );
    return;
  }

  const result = await showFavoriteModal({
    path: targetPath,
    defaultName: basenameOf(targetPath),
    defaultKind,
    lockKind,
  });
  if (!result) return;

  const newFav: FavoriteItem = {
    kind: result.kind,
    name: result.name,
    path: targetPath,
  };
  currentConfig.favorites.push(newFav);
  await refreshFavoritesExistence();
  renderFavorites();
  await persistCurrentConfig();
}

async function removeFavorite(index: number): Promise<void> {
  if (!currentConfig) return;
  currentConfig.favorites.splice(index, 1);
  renderFavorites();
  await persistCurrentConfig();
}

async function pickFavoriteFolder(): Promise<void> {
  if (!isTauriRuntime()) return;
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title: "즐겨찾기에 추가할 폴더 선택",
    defaultPath: currentFolderPath || undefined,
  });
  if (typeof selected === "string" && selected) {
    await addFavoriteWithModal(selected, "folder", false);
  }
}

async function pickFavoriteFile(): Promise<void> {
  if (!isTauriRuntime()) return;
  const selected = await openDialog({
    directory: false,
    multiple: false,
    title: "즐겨찾기에 추가할 파일 선택",
    defaultPath: currentFolderPath || undefined,
  });
  if (typeof selected === "string" && selected) {
    await addFavoriteWithModal(selected, "file", true);
  }
}

async function favoriteCurrentFolder(): Promise<void> {
  if (!currentFolderPath) {
    await showAlertModal("폴더 미선택", "먼저 파일 리스트에서 폴더를 선택하세요.");
    return;
  }
  await addFavoriteWithModal(currentFolderPath, "folder", false);
}

function renderFileList(): void {
  const container = document.getElementById("file-list");
  if (!container) return;

  if (!currentFolderPath) {
    container.innerHTML = `<div class="empty-hint">우측 상단 [📂 폴더]를 눌러 폴더를 선택하세요.</div>`;
    return;
  }

  if (currentFolderEntries.length === 0) {
    container.innerHTML = `<div class="empty-hint">표시할 하위 폴더나 텍스트 파일이 없습니다.</div>`;
    return;
  }

  const active = getActiveTab();
  const activeNormalized = active?.path ? normalizePath(active.path) : null;

  container.innerHTML = "";
  for (const entry of currentFolderEntries) {
    const row = document.createElement("div");
    row.className = "list-item";
    if (!entry.is_dir && activeNormalized && normalizePath(entry.path) === activeNormalized) {
      row.classList.add("selected");
    }
    row.title = entry.path;

    const icon = document.createElement("span");
    icon.className = "list-item-icon";
    icon.textContent = entry.is_dir ? "📁" : "📄";

    const label = document.createElement("span");
    label.className = "list-item-label";
    label.textContent = entry.name;

    row.appendChild(icon);
    row.appendChild(label);

    if (!entry.is_dir && entry.extension) {
      const extMeta = document.createElement("span");
      extMeta.className = "list-item-meta";
      extMeta.textContent = entry.extension.toUpperCase();
      row.appendChild(extMeta);
    }

    row.addEventListener("click", () => {
      if (entry.is_dir) {
        void loadFolder(entry.path);
      } else {
        void openFileInTab(entry.path);
      }
    });

    container.appendChild(row);
  }
}

async function loadFolder(dirPath: string, persist = true): Promise<void> {
  if (!isTauriRuntime()) return;

  const pathLabel = document.getElementById("current-folder-path");
  const upBtn = document.getElementById("btn-folder-up") as HTMLButtonElement | null;
  const refreshBtn = document.getElementById("btn-folder-refresh") as HTMLButtonElement | null;

  try {
    const [entries, parentPath] = await Promise.all([
      invoke<FileEntry[]>("list_directory", { dirPath }),
      invoke<string | null>("get_parent_directory", { path: dirPath }),
    ]);

    currentFolderPath = dirPath;
    currentParentPath = parentPath;
    currentFolderEntries = entries;

    if (pathLabel) {
      pathLabel.textContent = dirPath;
      pathLabel.title = dirPath;
    }
    if (upBtn) upBtn.disabled = !parentPath;
    if (refreshBtn) refreshBtn.disabled = false;

    renderFileList();
    renderFavorites();

    if (persist && currentConfig) {
      currentConfig.session.last_folder = dirPath;
      await persistCurrentConfig();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showAlertModal("폴더 열기 실패", message);
  }
}

async function pickWorkingFolder(): Promise<void> {
  if (!isTauriRuntime()) return;
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title: "파일 리스트에 표시할 폴더 선택",
    defaultPath: currentFolderPath || undefined,
  });
  if (typeof selected === "string" && selected) {
    await loadFolder(selected);
  }
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function fillSettingsForm(config: AppConfig): void {
  const paneOrderRadios = document.querySelectorAll<HTMLInputElement>('input[name="setting-pane-order"]');
  paneOrderRadios.forEach((radio) => {
    radio.checked = radio.value === config.layout.pane_order;
  });

  const showExplorerEl = document.getElementById("setting-show-explorer") as HTMLInputElement | null;
  const showViewerEl = document.getElementById("setting-show-viewer") as HTMLInputElement | null;
  const fontFamilyEl = document.getElementById("setting-font-family") as HTMLInputElement | null;
  const editorFontSizeEl = document.getElementById("setting-editor-font-size") as HTMLInputElement | null;
  const viewerFontSizeEl = document.getElementById("setting-viewer-font-size") as HTMLInputElement | null;
  const tabSizeEl = document.getElementById("setting-tab-size") as HTMLInputElement | null;
  const wordWrapEl = document.getElementById("setting-word-wrap") as HTMLInputElement | null;

  if (showExplorerEl) showExplorerEl.checked = config.layout.show_explorer;
  if (showViewerEl) showViewerEl.checked = config.layout.show_viewer;
  if (fontFamilyEl) fontFamilyEl.value = config.editor.font_family;
  if (editorFontSizeEl) editorFontSizeEl.value = String(config.editor.font_size);
  if (viewerFontSizeEl) viewerFontSizeEl.value = String(config.viewer.font_size);
  if (tabSizeEl) tabSizeEl.value = String(config.editor.tab_size);
  if (wordWrapEl) wordWrapEl.checked = config.editor.word_wrap;
}

async function openSettingsModal(): Promise<void> {
  if (!currentConfig) return;
  fillSettingsForm(currentConfig);

  const configPathEl = document.getElementById("setting-config-path");
  if (configPathEl) {
    if (isTauriRuntime()) {
      try {
        configPathEl.textContent = await invoke<string>("get_config_path");
      } catch {
        configPathEl.textContent = "실행파일과 같은 폴더의 config.toml";
      }
    } else {
      configPathEl.textContent = "브라우저 미리보기 모드 (Tauri 실행 시 exe_dir/config.toml에 저장)";
    }
  }

  document.getElementById("settings-modal")?.classList.remove("hidden");
}

function closeSettingsModal(): void {
  document.getElementById("settings-modal")?.classList.add("hidden");
}

function saveSettingsFromForm(): void {
  if (!currentConfig) return;
  const defaults = createDefaultConfig();

  const selectedOrder = document.querySelector<HTMLInputElement>(
    'input[name="setting-pane-order"]:checked'
  )?.value;
  currentConfig.layout.pane_order =
    selectedOrder === "editor_first" ? "editor_first" : "viewer_first";

  const showExplorerEl = document.getElementById("setting-show-explorer") as HTMLInputElement | null;
  const showViewerEl = document.getElementById("setting-show-viewer") as HTMLInputElement | null;
  const fontFamilyEl = document.getElementById("setting-font-family") as HTMLInputElement | null;
  const editorFontSizeEl = document.getElementById("setting-editor-font-size") as HTMLInputElement | null;
  const viewerFontSizeEl = document.getElementById("setting-viewer-font-size") as HTMLInputElement | null;
  const tabSizeEl = document.getElementById("setting-tab-size") as HTMLInputElement | null;
  const wordWrapEl = document.getElementById("setting-word-wrap") as HTMLInputElement | null;

  if (showExplorerEl) currentConfig.layout.show_explorer = showExplorerEl.checked;
  if (showViewerEl) currentConfig.layout.show_viewer = showViewerEl.checked;
  if (!isEditorOpen && !currentConfig.layout.show_viewer) {
    currentConfig.layout.show_viewer = true;
  }
  currentConfig.layout.show_editor = isEditorOpen;

  const fontFamily = fontFamilyEl?.value.trim() ?? "";
  currentConfig.editor.font_family = fontFamily || defaults.editor.font_family;
  currentConfig.editor.font_size = clampInt(
    editorFontSizeEl?.value ?? "",
    10,
    32,
    defaults.editor.font_size
  );
  currentConfig.viewer.font_size = clampInt(
    viewerFontSizeEl?.value ?? "",
    10,
    32,
    defaults.viewer.font_size
  );
  currentConfig.editor.tab_size = clampInt(tabSizeEl?.value ?? "", 1, 8, defaults.editor.tab_size);
  if (wordWrapEl) currentConfig.editor.word_wrap = wordWrapEl.checked;

  applyLayout(currentConfig.layout);
  applyEditorSettings(currentConfig);
  void persistCurrentConfig();
  closeSettingsModal();
}

function isAnyModalOpen(): boolean {
  const modalIds = ["settings-modal", "confirm-modal", "favorite-modal"];
  return modalIds.some((id) => {
    const el = document.getElementById(id);
    return el !== null && !el.classList.contains("hidden");
  });
}

async function restoreSession(): Promise<void> {
  if (!currentConfig || !isTauriRuntime()) return;

  if (currentConfig.session.last_folder) {
    try {
      const [exists] = await invoke<boolean[]>("check_paths_exist", {
        paths: [currentConfig.session.last_folder],
      });
      if (exists) {
        await loadFolder(currentConfig.session.last_folder, false);
      }
    } catch {
      // 이전 폴더 접근 실패 시 무시하고 진행
    }
  }

  for (const tabPath of currentConfig.session.open_tabs) {
    await openFileInTab(tabPath, {
      activate: false,
      persistSession: false,
      silentError: true,
    });
  }

  const realTabs = tabs.filter((t) => !t.isVirtual);
  if (realTabs.length > 0) {
    const targetPath = currentConfig.session.active_tab;
    const matched = targetPath
      ? realTabs.find((t) => t.path && normalizePath(t.path) === normalizePath(targetPath))
      : undefined;
    setActiveTab(matched ? matched.id : realTabs[0].id, false);
  }
}

async function setupWindowCloseHandler(): Promise<void> {
  if (!isTauriRuntime()) return;
  const appWindow = getCurrentWindow();

  await appWindow.onCloseRequested((event) => {
    // Tauri close interception requires synchronous preventDefault before any await
    event.preventDefault();
    if (isHandlingWindowClose) return;
    isHandlingWindowClose = true;

    void (async () => {
      try {
        const dirtyIds = tabs.filter(isTabDirty).map((t) => t.id);
        for (const id of dirtyIds) {
          const tab = tabs.find((t) => t.id === id);
          if (!tab || !isTabDirty(tab)) continue;

          const canClose = await promptDirtyTabForClose(
            tab,
            "프로그램 종료 — 미저장 확인",
            `'${tab.name}' 파일의 변경사항이 저장되지 않았습니다.\n종료 전에 저장하시겠습니까?`
          );
          if (!canClose) {
            isHandlingWindowClose = false;
            return;
          }
        }

        syncSessionConfig();
        await persistCurrentConfig();
        await appWindow.destroy();
      } catch (error) {
        console.error("종료 처리 오류:", error);
        isHandlingWindowClose = false;
      }
    })();
  });
}

function registerKeyboardShortcuts(): void {
  window.addEventListener("keydown", (event) => {
    const settingsModal = document.getElementById("settings-modal");
    if (
      event.key === "Escape" &&
      settingsModal &&
      !settingsModal.classList.contains("hidden")
    ) {
      closeSettingsModal();
      return;
    }

    if (isAnyModalOpen()) return;

    const isModifier = event.ctrlKey || event.metaKey;
    if (!isModifier) return;

    const lowerKey = event.key.toLowerCase();

    if (lowerKey === "s") {
      event.preventDefault();
      const active = getActiveTab();
      if (isEditorOpen && active && !active.readOnly && isTabDirty(active)) {
        void saveTab(active);
      }
      return;
    }

    if (lowerKey === "w") {
      event.preventDefault();
      const active = getActiveTab();
      if (active && !active.isVirtual) {
        void tryCloseTab(active.id);
      }
      return;
    }

    if (event.key === "Tab" && tabs.length > 1) {
      event.preventDefault();
      const currentIdx = tabs.findIndex((t) => t.id === activeTabId);
      if (currentIdx === -1) return;
      const offset = event.shiftKey ? -1 : 1;
      const nextIdx = (currentIdx + offset + tabs.length) % tabs.length;
      setActiveTab(tabs[nextIdx].id);
      return;
    }

    if (lowerKey === "b") {
      event.preventDefault();
      if (!currentConfig) return;
      currentConfig.layout.show_explorer = !currentConfig.layout.show_explorer;
      applyLayout(currentConfig.layout);
      void persistCurrentConfig();
    }
  });
}

async function bootstrap(): Promise<void> {
  const viewerContent = document.getElementById("viewer-content");
  const editorHost = document.getElementById("editor-host");
  if (!viewerContent || !editorHost) return;

  bindViewerLinkHandler(viewerContent);

  if (isTauriRuntime()) {
    const version = await invoke<string>("get_app_version");
    document.title = `MD View - v${version}`;
    currentConfig = await invoke<AppConfig>("load_config");
  } else {
    currentConfig = createDefaultConfig();
  }

  // 뷰어를 기본 화면 구성으로 사용하므로 앱 시작 시 에디터는 항상 숨김 상태로 출발
  isEditorOpen = false;
  currentConfig.layout.show_editor = false;
  if (!currentConfig.layout.show_viewer) {
    currentConfig.layout.show_viewer = true;
  }

  applyEditorSettings(currentConfig);
  applyLayout(currentConfig.layout);

  const welcomeTab = createWelcomeTab();
  tabs = [welcomeTab];
  activeTabId = welcomeTab.id;

  editorView = new EditorView({
    state: EditorState.create({
      doc: welcomeTab.content,
      extensions: buildEditorExtensions(welcomeTab),
    }),
    parent: editorHost,
  });

  scrollSync.bind(viewerContent, () => editorView, () => isEditorOpen);

  renderTabs();
  updateEditorControls(welcomeTab);
  await refreshViewer(welcomeTab);

  await refreshFavoritesExistence();
  renderFavorites();
  renderFileList();
  await restoreSession();

  // 에디터 읽기전용/편집가능 전환 및 저장 버튼
  document.getElementById("btn-editor-mode")?.addEventListener("click", () => {
    void toggleEditorMode();
  });
  document.getElementById("btn-editor-save")?.addEventListener("click", () => {
    const active = getActiveTab();
    if (active && !active.readOnly && isTabDirty(active)) {
      void saveTab(active);
    }
  });

  // HTML 뷰어 미리보기 / 소스 전환
  document.getElementById("btn-html-preview")?.addEventListener("click", () => {
    const active = getActiveTab();
    if (!active) return;
    active.htmlMode = "preview";
    void refreshViewer(active);
  });
  document.getElementById("btn-html-source")?.addEventListener("click", () => {
    const active = getActiveTab();
    if (!active) return;
    active.htmlMode = "source";
    void refreshViewer(active);
  });

  // 파일탐색창 즐겨찾기 및 폴더 제어 버튼
  document.getElementById("btn-fav-add-folder")?.addEventListener("click", () => {
    void pickFavoriteFolder();
  });
  document.getElementById("btn-fav-add-file")?.addEventListener("click", () => {
    void pickFavoriteFile();
  });
  document.getElementById("btn-fav-current-folder")?.addEventListener("click", () => {
    void favoriteCurrentFolder();
  });
  document.getElementById("btn-open-folder")?.addEventListener("click", () => {
    void pickWorkingFolder();
  });
  document.getElementById("btn-folder-up")?.addEventListener("click", () => {
    if (currentParentPath) {
      void loadFolder(currentParentPath);
    }
  });
  document.getElementById("btn-folder-refresh")?.addEventListener("click", () => {
    if (currentFolderPath) {
      void loadFolder(currentFolderPath, false);
    }
  });

  // 탭 바 수평 스크롤 제어
  const tabBar = document.getElementById("tab-bar");
  document.getElementById("btn-tab-scroll-left")?.addEventListener("click", () => {
    tabBar?.scrollBy({ left: -160, behavior: "smooth" });
  });
  document.getElementById("btn-tab-scroll-right")?.addEventListener("click", () => {
    tabBar?.scrollBy({ left: 160, behavior: "smooth" });
  });
  tabBar?.addEventListener("scroll", updateTabScrollButtons);
  tabBar?.addEventListener(
    "wheel",
    (e) => {
      if (tabBar.scrollWidth <= tabBar.clientWidth + 1) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        tabBar.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );
  if (tabBar && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(updateTabScrollButtons).observe(tabBar);
  }
  window.addEventListener("resize", updateTabScrollButtons);

  // 뷰어 헤더 '에디터 열기/닫기' 버튼 및 상단 툴바 창 토글·좌우 순서 교체
  document.getElementById("btn-viewer-editor-toggle")?.addEventListener("click", () => {
    void toggleEditorPane();
  });
  document.getElementById("btn-toggle-explorer")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.show_explorer = !currentConfig.layout.show_explorer;
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });
  document.getElementById("btn-toggle-viewer")?.addEventListener("click", () => {
    if (!currentConfig) return;
    if (!isEditorOpen && currentConfig.layout.show_viewer) {
      return;
    }
    currentConfig.layout.show_viewer = !currentConfig.layout.show_viewer;
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });
  document.getElementById("btn-toggle-editor")?.addEventListener("click", () => {
    void toggleEditorPane();
  });
  document.getElementById("btn-swap-panes")?.addEventListener("click", () => {
    if (!currentConfig) return;
    currentConfig.layout.pane_order =
      currentConfig.layout.pane_order === "viewer_first" ? "editor_first" : "viewer_first";
    applyLayout(currentConfig.layout);
    void persistCurrentConfig();
  });

  // 설정 모달
  document.getElementById("btn-open-settings")?.addEventListener("click", () => {
    void openSettingsModal();
  });
  document.getElementById("btn-settings-close")?.addEventListener("click", closeSettingsModal);
  document.getElementById("btn-settings-cancel")?.addEventListener("click", closeSettingsModal);
  document.getElementById("btn-settings-reset")?.addEventListener("click", () => {
    fillSettingsForm(createDefaultConfig());
  });
  document.getElementById("btn-settings-save")?.addEventListener("click", saveSettingsFromForm);

  const settingsModal = document.getElementById("settings-modal");
  settingsModal?.addEventListener("click", (e) => {
    if (e.target === settingsModal) {
      closeSettingsModal();
    }
  });

  registerKeyboardShortcuts();
  await setupWindowCloseHandler();
}

void bootstrap();
