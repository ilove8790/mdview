export type PaneOrder = "viewer_first" | "editor_first";
export type FavoriteKind = "project" | "folder" | "file";
export type HtmlViewMode = "preview" | "source";

export interface FavoriteItem {
  kind: FavoriteKind;
  name: string;
  path: string;
}

export interface WindowConfig {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized: boolean;
}

export interface LayoutConfig {
  show_explorer: boolean;
  show_viewer: boolean;
  show_editor: boolean;
  pane_order: PaneOrder;
  explorer_width: number;
  favorites_ratio: number;
  content_split_ratio: number;
}

export interface AppConfig {
  window: WindowConfig;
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
  favorites: FavoriteItem[];
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  extension: string;
  size_bytes: number;
}

export interface TextFileContent {
  path: string;
  content: string;
  line_ending: "LF" | "CRLF";
  size_bytes: number;
}

export interface EditorTab {
  id: string;
  path: string | null;
  name: string;
  extension: string;
  content: string;
  savedContent: string;
  lineEnding: "LF" | "CRLF";
  readOnly: boolean;
  isVirtual: boolean;
  htmlMode: HtmlViewMode;
}

/** 탭 내용이 마지막 저장 상태와 다른지 여부 (가상 환영 탭은 항상 false) */
export function isTabDirty(tab: EditorTab): boolean {
  return !tab.isVirtual && tab.content !== tab.savedContent;
}

/** 경로 중복 비교를 위한 소문자/슬래시 정규화 */
export function normalizePath(targetPath: string): string {
  return targetPath.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/** 경로 끝부분의 파일 또는 폴더명 추출 */
export function basenameOf(targetPath: string): string {
  const trimmed = targetPath.replace(/[\\/]+$/, "");
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || targetPath;
}
