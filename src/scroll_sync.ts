import type { EditorView } from "codemirror";

interface ScrollAnchor {
  line: number;
  offset: number;
}

const SYNC_LOCK_RELEASE_MS = 80;

/** CodeMirror 에디터 현재 뷰포트 최상단 기준 논리 줄 번호(소수 포함) 계산 */
export function getEditorTopLine(view: EditorView): number {
  const scrollTop = Math.max(0, view.scrollDOM.scrollTop);
  if (scrollTop <= 0) return 1;

  const block = view.lineBlockAtHeight(scrollTop);
  const lineObj = view.state.doc.lineAt(block.from);
  const frac =
    block.height > 0 ? Math.min(1, Math.max(0, (scrollTop - block.top) / block.height)) : 0;
  return lineObj.number + frac;
}

/** CodeMirror 에디터 스크롤(및 선택 시 커서)을 지정 줄 번호로 이동 */
export function scrollEditorToLine(
  view: EditorView,
  targetLine: number,
  moveCursor = false
): void {
  const totalLines = Math.max(1, view.state.doc.lines);
  const clamped = Math.min(totalLines + 1, Math.max(1, targetLine));
  const lineNo = Math.min(totalLines, Math.max(1, Math.floor(clamped)));
  const frac = clamped >= totalLines ? 0 : Math.min(1, Math.max(0, clamped - lineNo));
  const lineObj = view.state.doc.line(lineNo);

  if (moveCursor) {
    view.dispatch({ selection: { anchor: lineObj.from } });
  }

  const block = view.lineBlockAt(lineObj.from);
  const targetTop = lineNo <= 1 && frac < 0.05 ? 0 : Math.max(0, block.top + block.height * frac);
  view.scrollDOM.scrollTop = targetTop;
}

/** 마크다운 뷰어의 `[data-source-line]` 요소들로부터 단조 증가 앵커 테이블 생성 */
function collectMarkdownAnchors(viewerContent: HTMLElement, totalLines: number): ScrollAnchor[] {
  const containerRect = viewerContent.getBoundingClientRect();
  const baseScroll = viewerContent.scrollTop;
  const anchors: ScrollAnchor[] = [{ line: 1, offset: 0 }];

  const elements = viewerContent.querySelectorAll<HTMLElement>("[data-source-line]");
  for (const el of elements) {
    const lineNum = Number.parseInt(el.dataset.sourceLine ?? "", 10);
    if (!Number.isFinite(lineNum) || lineNum < 1) continue;

    const offset = Math.max(0, el.getBoundingClientRect().top - containerRect.top + baseScroll);
    const last = anchors[anchors.length - 1];
    if (lineNum > last.line && offset >= last.offset) {
      anchors.push({ line: lineNum, offset });
    }
  }

  const endLine = Math.max(totalLines + 1, anchors[anchors.length - 1].line + 1);
  const endOffset = Math.max(anchors[anchors.length - 1].offset, viewerContent.scrollHeight);
  anchors.push({ line: endLine, offset: endOffset });
  return anchors;
}

function interpolateLineFromOffset(anchors: ScrollAnchor[], scrollTop: number): number {
  if (scrollTop <= anchors[0].offset) return anchors[0].line;

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (scrollTop <= b.offset) {
      if (b.offset <= a.offset) return b.line;
      const ratio = (scrollTop - a.offset) / (b.offset - a.offset);
      return a.line + ratio * (b.line - a.line);
    }
  }

  return anchors[anchors.length - 1].line;
}

function interpolateOffsetFromLine(anchors: ScrollAnchor[], targetLine: number): number {
  if (targetLine <= anchors[0].line) return anchors[0].offset;

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (targetLine <= b.line) {
      if (b.line <= a.line) return a.offset;
      const ratio = (targetLine - a.line) / (b.line - a.line);
      return a.offset + ratio * (b.offset - a.offset);
    }
  }

  return anchors[anchors.length - 1].offset;
}

function measureCodeGeometry(viewerContent: HTMLElement): { codeTop: number; lineHeight: number } {
  const pre = viewerContent.querySelector<HTMLElement>(".viewer-code-view");
  if (!pre) {
    return { codeTop: 0, lineHeight: 22.4 };
  }

  const style = window.getComputedStyle(pre);
  const parsedLineHeight = Number.parseFloat(style.lineHeight);
  const parsedFontSize = Number.parseFloat(style.fontSize) || 14;
  const lineHeight = Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
    ? parsedLineHeight
    : parsedFontSize * 1.6;

  const containerRect = viewerContent.getBoundingClientRect();
  const preRect = pre.getBoundingClientRect();
  const codeTop = Math.max(0, preRect.top - containerRect.top + viewerContent.scrollTop);
  return { codeTop, lineHeight };
}

/** 뷰어 현재 스크롤 위치에 대응하는 소스 줄 번호(1-based) 추정 */
export function getViewerTopLine(viewerContent: HTMLElement, totalLines: number): number {
  const mode = viewerContent.dataset.viewerMode ?? "markdown";
  const safeTotal = Math.max(1, totalLines);
  const scrollTop = Math.max(0, viewerContent.scrollTop);
  if (scrollTop <= 0) return 1;

  if (mode === "html-preview") {
    return 1;
  }

  if (mode === "code") {
    const { codeTop, lineHeight } = measureCodeGeometry(viewerContent);
    if (scrollTop <= codeTop) return 1;
    return Math.min(safeTotal, 1 + (scrollTop - codeTop) / lineHeight);
  }

  if (mode === "json-formatted") {
    const maxScroll = Math.max(0, viewerContent.scrollHeight - viewerContent.clientHeight);
    const ratio = maxScroll > 0 ? Math.min(1, scrollTop / maxScroll) : 0;
    return 1 + ratio * Math.max(0, safeTotal - 1);
  }

  const anchors = collectMarkdownAnchors(viewerContent, safeTotal);
  return Math.min(safeTotal + 1, Math.max(1, interpolateLineFromOffset(anchors, scrollTop)));
}

/** 뷰어 스크롤을 지정 소스 줄 번호 위치로 이동 */
export function scrollViewerToLine(
  viewerContent: HTMLElement,
  targetLine: number,
  totalLines: number
): void {
  const mode = viewerContent.dataset.viewerMode ?? "markdown";
  if (mode === "html-preview") return;

  const safeTotal = Math.max(1, totalLines);
  const clamped = Math.min(safeTotal + 1, Math.max(1, targetLine));

  if (clamped <= 1.05) {
    viewerContent.scrollTop = 0;
    return;
  }

  if (mode === "code") {
    const { codeTop, lineHeight } = measureCodeGeometry(viewerContent);
    viewerContent.scrollTop = Math.max(0, codeTop + (clamped - 1) * lineHeight);
    return;
  }

  if (mode === "json-formatted") {
    const maxScroll = Math.max(0, viewerContent.scrollHeight - viewerContent.clientHeight);
    const ratio = safeTotal > 1 ? Math.min(1, Math.max(0, (clamped - 1) / (safeTotal - 1))) : 0;
    viewerContent.scrollTop = ratio * maxScroll;
    return;
  }

  const anchors = collectMarkdownAnchors(viewerContent, safeTotal);
  viewerContent.scrollTop = Math.max(0, interpolateOffsetFromLine(anchors, clamped));
}

export interface ScrollSyncController {
  bind: (
    viewerContent: HTMLElement,
    getEditorView: () => EditorView | null,
    isSyncActive: () => boolean
  ) => void;
  syncBothToLine: (
    targetLine: number,
    viewerContent: HTMLElement,
    view: EditorView,
    moveCursor?: boolean
  ) => void;
  syncViewerFromEditor: (viewerContent: HTMLElement, view: EditorView) => void;
  syncViewerOnlyToLine: (viewerContent: HTMLElement, targetLine: number, totalLines: number) => void;
  resetScroll: (viewerContent: HTMLElement, view: EditorView | null) => void;
}

/** 뷰어 ↔ 에디터 양방향 실시간 스크롤 연동 및 루프 방지 락 컨트롤러 */
export function createScrollSyncController(): ScrollSyncController {
  let lockSource: "viewer" | "editor" | null = null;
  let releaseTimer: number | null = null;

  const acquireLock = (source: "viewer" | "editor") => {
    lockSource = source;
    if (releaseTimer !== null) {
      window.clearTimeout(releaseTimer);
    }
    releaseTimer = window.setTimeout(() => {
      lockSource = null;
      releaseTimer = null;
    }, SYNC_LOCK_RELEASE_MS);
  };

  return {
    bind(viewerContent, getEditorView, isSyncActive) {
      viewerContent.addEventListener(
        "scroll",
        () => {
          if (!isSyncActive() || lockSource === "editor") return;
          if (viewerContent.dataset.viewerMode === "html-preview") return;
          const view = getEditorView();
          if (!view) return;

          acquireLock("viewer");
          const line = getViewerTopLine(viewerContent, view.state.doc.lines);
          scrollEditorToLine(view, line, false);
        },
        { passive: true }
      );

      const view = getEditorView();
      view?.scrollDOM.addEventListener(
        "scroll",
        () => {
          if (!isSyncActive() || lockSource === "viewer") return;
          if (viewerContent.dataset.viewerMode === "html-preview") return;
          const currentView = getEditorView();
          if (!currentView) return;

          acquireLock("editor");
          const line = getEditorTopLine(currentView);
          scrollViewerToLine(viewerContent, line, currentView.state.doc.lines);
        },
        { passive: true }
      );
    },

    syncBothToLine(targetLine, viewerContent, view, moveCursor = false) {
      acquireLock("editor");
      scrollEditorToLine(view, targetLine, moveCursor);
      scrollViewerToLine(viewerContent, targetLine, view.state.doc.lines);
    },

    syncViewerFromEditor(viewerContent, view) {
      if (viewerContent.dataset.viewerMode === "html-preview") return;
      acquireLock("editor");
      const line = getEditorTopLine(view);
      scrollViewerToLine(viewerContent, line, view.state.doc.lines);
    },

    syncViewerOnlyToLine(viewerContent, targetLine, totalLines) {
      acquireLock("editor");
      scrollViewerToLine(viewerContent, targetLine, totalLines);
    },

    resetScroll(viewerContent, view) {
      acquireLock("editor");
      viewerContent.scrollTop = 0;
      if (view) {
        view.scrollDOM.scrollTop = 0;
      }
    },
  };
}
