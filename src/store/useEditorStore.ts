import { create } from "zustand";
import type {
  CursorPosition,
  FileReadPayload,
  SearchState,
  SerializedRichMark,
  SupportedLanguage,
  TabDocument,
  ToastMessage,
  ToastType,
} from "../types";

/** 创建全局唯一 ID */
function generateId(): string {
  return crypto.randomUUID();
}

/** 归一化本地文件路径，消除斜杠方向与 Windows 盘符大小写差异 */
export function normalizeFilePath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** 比较两份富文本标记数组是否完全一致 */
function areMarksEqual(
  a: SerializedRichMark[],
  b: SerializedRichMark[],
): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const itemA = a[i];
    const itemB = b[i];
    if (
      itemA.from !== itemB.from ||
      itemA.to !== itemB.to ||
      itemA.kind !== itemB.kind ||
      itemA.color !== itemB.color
    ) {
      return false;
    }
  }
  return true;
}

/** 创建默认空白文档标签 */
function createBlankTab(index: number): TabDocument {
  return {
    id: generateId(),
    title: `Untitled-${index}`,
    filePath: null,
    content: "",
    savedContent: "",
    marks: [],
    savedMarks: [],
    isDirty: false,
    language: "plaintext",
    encoding: "UTF-8",
    lineEnding: "LF",
    cursor: { line: 1, col: 1 },
  };
}

/** 计算关闭某标签后的下一个激活标签与剩余列表 */
function computeClosedTabsState(
  tabs: TabDocument[],
  activeTabId: string,
  targetId: string,
  untitledCounter: number,
) {
  const targetIndex = tabs.findIndex((t) => t.id === targetId);
  if (targetIndex === -1) {
    return {
      tabs,
      activeTabId,
      untitledCounter,
      pendingCloseTabId: null,
    };
  }

  const remaining = tabs.filter((t) => t.id !== targetId);
  if (remaining.length === 0) {
    const freshTab = createBlankTab(untitledCounter);
    return {
      tabs: [freshTab],
      activeTabId: freshTab.id,
      untitledCounter: untitledCounter + 1,
      pendingCloseTabId: null,
    };
  }

  let nextActiveId = activeTabId;
  if (activeTabId === targetId) {
    // 就近激活右侧或左侧相邻标签
    const nextIndex = Math.min(targetIndex, remaining.length - 1);
    nextActiveId = remaining[nextIndex].id;
  }

  return {
    tabs: remaining,
    activeTabId: nextActiveId,
    untitledCounter,
    pendingCloseTabId: null,
  };
}

/** 编辑器与标签页状态仓库接口 */
interface EditorStore {
  tabs: TabDocument[];
  activeTabId: string;
  untitledCounter: number;
  pendingCloseTabId: string | null;
  pendingWindowExit: boolean;
  toasts: ToastMessage[];
  search: SearchState;
  searchFocusTick: number;
  richMarksTick: number;

  createNewTab: () => void;
  setActiveTab: (id: string) => void;
  requestCloseTab: (id: string) => void;
  forceCloseTab: (id: string) => void;
  cancelCloseTab: () => void;
  setPendingWindowExit: (pending: boolean) => void;
  updateTabContent: (id: string, content: string) => void;
  updateTabMarks: (id: string, marks: SerializedRichMark[]) => void;
  updateTabCursor: (id: string, cursor: CursorPosition) => void;
  updateTabLanguage: (id: string, language: SupportedLanguage) => void;
  openFileInTab: (
    payload: FileReadPayload,
    language: SupportedLanguage,
    marks?: SerializedRichMark[],
  ) => void;
  markTabSaved: (
    id: string,
    filePath: string,
    title: string,
    language?: SupportedLanguage,
  ) => void;
  pushToast: (type: ToastType, message: string) => void;
  removeToast: (id: string) => void;
  openSearch: (showReplace: boolean, selectedText?: string) => void;
  closeSearch: () => void;
  toggleReplaceVisible: () => void;
  updateSearchOptions: (
    patch: Partial<
      Pick<
        SearchState,
        | "query"
        | "replaceText"
        | "caseSensitive"
        | "wholeWord"
        | "wrapAround"
        | "searchMode"
      >
    >,
  ) => void;
  updateSearchStats: (stats: {
    currentMatch: number;
    totalMatches: number;
    regexError: string | null;
  }) => void;
}

const initialTab = createBlankTab(1);

const initialSearchState: SearchState = {
  isOpen: false,
  showReplace: false,
  query: "",
  replaceText: "",
  caseSensitive: false,
  wholeWord: false,
  wrapAround: true,
  searchMode: "normal",
  currentMatch: 0,
  totalMatches: 0,
  regexError: null,
};

export const useEditorStore = create<EditorStore>((set, get) => ({
  tabs: [initialTab],
  activeTabId: initialTab.id,
  untitledCounter: 2,
  pendingCloseTabId: null,
  pendingWindowExit: false,
  toasts: [],
  search: initialSearchState,
  searchFocusTick: 0,
  richMarksTick: 0,

  createNewTab: () =>
    set((state) => {
      const nextTab = createBlankTab(state.untitledCounter);
      return {
        tabs: [...state.tabs, nextTab],
        activeTabId: nextTab.id,
        untitledCounter: state.untitledCounter + 1,
      };
    }),

  setActiveTab: (id) =>
    set((state) => {
      const exists = state.tabs.some((tab) => tab.id === id);
      if (!exists || state.activeTabId === id) {
        return state;
      }
      return { activeTabId: id };
    }),

  requestCloseTab: (id) => {
    const target = get().tabs.find((tab) => tab.id === id);
    if (!target) {
      return;
    }
    if (target.isDirty) {
      set({ pendingCloseTabId: id });
      return;
    }
    set((state) =>
      computeClosedTabsState(
        state.tabs,
        state.activeTabId,
        id,
        state.untitledCounter,
      ),
    );
  },

  forceCloseTab: (id) =>
    set((state) =>
      computeClosedTabsState(
        state.tabs,
        state.activeTabId,
        id,
        state.untitledCounter,
      ),
    ),

  cancelCloseTab: () =>
    set({
      pendingCloseTabId: null,
    }),

  setPendingWindowExit: (pending) =>
    set({
      pendingWindowExit: pending,
    }),

  updateTabContent: (id, content) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        if (tab.id !== id) {
          return tab;
        }
        const textDirty =
          tab.filePath === null
            ? content.length > 0
            : content !== tab.savedContent;
        const marksDirty = !areMarksEqual(tab.marks, tab.savedMarks);
        return {
          ...tab,
          content,
          isDirty: textDirty || marksDirty,
        };
      }),
    })),

  updateTabMarks: (id, marks) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        if (tab.id !== id) {
          return tab;
        }
        if (areMarksEqual(tab.marks, marks)) {
          return tab;
        }
        const textDirty =
          tab.filePath === null
            ? tab.content.length > 0
            : tab.content !== tab.savedContent;
        const marksDirty = !areMarksEqual(marks, tab.savedMarks);
        return {
          ...tab,
          marks,
          isDirty: textDirty || marksDirty,
        };
      }),
      richMarksTick: state.richMarksTick + 1,
    })),

  updateTabCursor: (id, cursor) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        if (tab.id !== id) {
          return tab;
        }
        if (tab.cursor.line === cursor.line && tab.cursor.col === cursor.col) {
          return tab;
        }
        return {
          ...tab,
          cursor,
        };
      }),
    })),

  updateTabLanguage: (id, language) =>
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === id ? { ...tab, language } : tab,
      ),
    })),

  openFileInTab: (payload, language, marks = []) =>
    set((state) => {
      // 若文件已在某个标签中打开，直接聚焦该标签避免重复打开
      const targetNorm = normalizeFilePath(payload.filePath);
      const existing = state.tabs.find(
        (tab) =>
          tab.filePath !== null &&
          normalizeFilePath(tab.filePath) === targetNorm,
      );
      if (existing) {
        return {
          activeTabId: existing.id,
        };
      }

      const newTab: TabDocument = {
        id: generateId(),
        title: payload.fileName,
        filePath: payload.filePath,
        content: payload.content,
        savedContent: payload.content,
        marks,
        savedMarks: marks,
        isDirty: false,
        language,
        encoding: payload.encoding,
        lineEnding: payload.lineEnding,
        cursor: { line: 1, col: 1 },
      };

      // 若当前仅有一个未修改且空内容的未命名标签，替换为新标签并分配全新 ID（确保生成干净的撤销栈）
      if (
        state.tabs.length === 1 &&
        state.tabs[0].filePath === null &&
        !state.tabs[0].isDirty &&
        state.tabs[0].content.length === 0
      ) {
        return {
          tabs: [newTab],
          activeTabId: newTab.id,
        };
      }

      return {
        tabs: [...state.tabs, newTab],
        activeTabId: newTab.id,
      };
    }),

  markTabSaved: (id, filePath, title, language) =>
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === id
          ? {
              ...tab,
              filePath,
              title,
              savedContent: tab.content,
              savedMarks: tab.marks,
              isDirty: false,
              language: language ?? tab.language,
            }
          : tab,
      ),
    })),

  pushToast: (type, message) => {
    const id = generateId();
    set((state) => ({
      toasts: [...state.toasts, { id, type, message }],
    }));
    // 3.5 秒后自动移除非阻塞提示
    window.setTimeout(() => {
      get().removeToast(id);
    }, 3500);
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),

  openSearch: (showReplace, selectedText) =>
    set((state) => ({
      search: {
        ...state.search,
        isOpen: true,
        showReplace,
        query:
          selectedText && selectedText.length > 0
            ? selectedText
            : state.search.query,
      },
      searchFocusTick: state.searchFocusTick + 1,
    })),

  closeSearch: () =>
    set((state) => ({
      search: {
        ...state.search,
        isOpen: false,
      },
    })),

  toggleReplaceVisible: () =>
    set((state) => ({
      search: {
        ...state.search,
        showReplace: !state.search.showReplace,
      },
    })),

  updateSearchOptions: (patch) =>
    set((state) => ({
      search: {
        ...state.search,
        ...patch,
      },
    })),

  updateSearchStats: (stats) =>
    set((state) => {
      if (
        state.search.currentMatch === stats.currentMatch &&
        state.search.totalMatches === stats.totalMatches &&
        state.search.regexError === stats.regexError
      ) {
        return state;
      }
      return {
        search: {
          ...state.search,
          currentMatch: stats.currentMatch,
          totalMatches: stats.totalMatches,
          regexError: stats.regexError,
        },
      };
    }),
}));
