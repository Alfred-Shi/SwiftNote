import { isolateHistory } from "@codemirror/commands";
import {
  closeSearchPanel,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  searchPanelOpen,
  SearchQuery,
  setSearchQuery,
} from "@codemirror/search";
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEditorStore } from "../store/useEditorStore";
import { getActiveEditorView } from "./editorInstance";

/** 单次统计匹配项的安全上限，防止极端全局正则造成界面卡顿 */
const MAX_MATCH_COUNT = 20000;

/** 匹配区间描述 */
interface MatchRange {
  from: number;
  to: number;
}

/** 校验正则表达式语法合法性，合法返回 null，非法返回中文错误提示 */
export function validateSearchRegex(
  pattern: string,
  caseSensitive: boolean,
): string | null {
  if (!pattern) {
    return null;
  }
  try {
    new RegExp(pattern, caseSensitive ? "u" : "iu");
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    return `正则表达式无效：${raw}`;
  }

  const probe = new SearchQuery({
    search: pattern,
    regexp: true,
    caseSensitive,
  });
  if (!probe.valid) {
    return "正则表达式语法无效";
  }
  return null;
}

/** 安全收集当前文档中符合查询条件的全部匹配区间 */
function collectMatches(view: EditorView, query: SearchQuery): MatchRange[] {
  if (!query.valid) {
    return [];
  }
  const matches: MatchRange[] = [];
  const cursor = query.getCursor(view.state.doc);
  let prevFrom = -1;
  let prevTo = -1;

  while (matches.length < MAX_MATCH_COUNT) {
    const step = cursor.next();
    if (step.done) {
      break;
    }
    const { from, to } = step.value;
    if (from === prevFrom && to === prevTo) {
      break;
    }
    matches.push({ from, to });
    prevFrom = from;
    prevTo = to;
  }

  return matches;
}

/** 根据当前 store 查询参数构造 CodeMirror SearchQuery 实例 */
function buildSearchQueryFromStore(): SearchQuery {
  const { search } = useEditorStore.getState();
  const isRegex = search.searchMode === "regex";
  // 普通模式保持字面量匹配；扩展模式允许 \n、\r、\t、\\ 转义解析
  const isLiteral = search.searchMode === "normal";

  return new SearchQuery({
    search: search.query,
    replace: search.replaceText,
    caseSensitive: search.caseSensitive,
    wholeWord: search.wholeWord,
    regexp: isRegex,
    literal: isLiteral,
  });
}

/** 派发空查询以清空文档内残留的搜索高亮 */
function clearEditorSearchQuery(view: EditorView): void {
  const emptyQuery = new SearchQuery({ search: "" });
  if (!getSearchQuery(view.state).eq(emptyQuery)) {
    view.dispatch({ effects: setSearchQuery.of(emptyQuery) });
  }
}

/**
 * 将查找面板状态同步至当前激活的 CodeMirror 视图，并刷新匹配计数
 * @param options.autoSelectNearest 无精确选中匹配时是否自动跳转至光标后最近匹配项
 */
export function syncSearchToEditor(options?: {
  autoSelectNearest?: boolean;
}): void {
  const view = getActiveEditorView();
  if (!view) {
    return;
  }

  const { search, updateSearchStats } = useEditorStore.getState();

  if (!search.isOpen) {
    if (searchPanelOpen(view.state)) {
      closeSearchPanel(view);
    }
    return;
  }

  if (!searchPanelOpen(view.state)) {
    openSearchPanel(view);
  }

  if (search.query.length === 0) {
    clearEditorSearchQuery(view);
    updateSearchStats({
      currentMatch: 0,
      totalMatches: 0,
      regexError: null,
    });
    return;
  }

  if (search.searchMode === "regex") {
    const regexError = validateSearchRegex(search.query, search.caseSensitive);
    if (regexError) {
      clearEditorSearchQuery(view);
      updateSearchStats({
        currentMatch: 0,
        totalMatches: 0,
        regexError,
      });
      return;
    }
  }

  const cmQuery = buildSearchQueryFromStore();
  if (!getSearchQuery(view.state).eq(cmQuery)) {
    view.dispatch({ effects: setSearchQuery.of(cmQuery) });
  }

  const matches = collectMatches(view, cmQuery);
  if (matches.length === 0) {
    updateSearchStats({
      currentMatch: 0,
      totalMatches: 0,
      regexError: null,
    });
    return;
  }

  const mainSel = view.state.selection.main;
  let matchIndex = matches.findIndex(
    (item) => item.from === mainSel.from && item.to === mainSel.to,
  );

  if (matchIndex === -1 && options?.autoSelectNearest) {
    const nearestIdx = matches.findIndex((item) => item.from >= mainSel.from);
    const targetIdx =
      nearestIdx !== -1 ? nearestIdx : search.wrapAround ? 0 : -1;

    if (targetIdx !== -1) {
      const target = matches[targetIdx];
      view.dispatch({
        selection: EditorSelection.single(target.from, target.to),
        effects: EditorView.scrollIntoView(target.from, { y: "center" }),
        userEvent: "select.search",
      });
      matchIndex = targetIdx;
    }
  }

  updateSearchStats({
    currentMatch: matchIndex >= 0 ? matchIndex + 1 : 0,
    totalMatches: matches.length,
    regexError: null,
  });
}

/** 在当前文档中跳转到下一个或上一个匹配项（受“循环查找”选项控制） */
export function navigateSearchMatch(direction: "next" | "prev"): void {
  const view = getActiveEditorView();
  if (!view) {
    return;
  }

  const { search, updateSearchStats, pushToast } = useEditorStore.getState();
  if (!search.isOpen || search.query.length === 0) {
    return;
  }

  if (
    search.searchMode === "regex" &&
    validateSearchRegex(search.query, search.caseSensitive)
  ) {
    return;
  }

  if (!searchPanelOpen(view.state)) {
    openSearchPanel(view);
  }

  const cmQuery = buildSearchQueryFromStore();
  if (!getSearchQuery(view.state).eq(cmQuery)) {
    view.dispatch({ effects: setSearchQuery.of(cmQuery) });
  }

  const matches = collectMatches(view, cmQuery);
  if (matches.length === 0) {
    updateSearchStats({
      currentMatch: 0,
      totalMatches: 0,
      regexError: null,
    });
    return;
  }

  const mainSel = view.state.selection.main;
  const exactIdx = matches.findIndex(
    (item) => item.from === mainSel.from && item.to === mainSel.to,
  );

  let nextIdx = -1;
  if (exactIdx !== -1) {
    if (direction === "next") {
      if (exactIdx + 1 < matches.length) {
        nextIdx = exactIdx + 1;
      } else if (search.wrapAround) {
        nextIdx = 0;
      } else {
        pushToast("info", "已到达文档末尾（未勾选循环查找）");
        return;
      }
    } else if (exactIdx - 1 >= 0) {
      nextIdx = exactIdx - 1;
    } else if (search.wrapAround) {
      nextIdx = matches.length - 1;
    } else {
      pushToast("info", "已到达文档开头（未勾选循环查找）");
      return;
    }
  } else if (direction === "next") {
    const found = matches.findIndex((item) => item.from >= mainSel.to);
    if (found !== -1) {
      nextIdx = found;
    } else if (search.wrapAround) {
      nextIdx = 0;
    } else {
      pushToast("info", "已到达文档末尾（未勾选循环查找）");
      return;
    }
  } else {
    let found = -1;
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      if (matches[i].to <= mainSel.from) {
        found = i;
        break;
      }
    }
    if (found !== -1) {
      nextIdx = found;
    } else if (search.wrapAround) {
      nextIdx = matches.length - 1;
    } else {
      pushToast("info", "已到达文档开头（未勾选循环查找）");
      return;
    }
  }

  const target = matches[nextIdx];
  view.dispatch({
    selection: EditorSelection.single(target.from, target.to),
    effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    userEvent: "select.search",
  });

  updateSearchStats({
    currentMatch: nextIdx + 1,
    totalMatches: matches.length,
    regexError: null,
  });
}

/** 替换当前匹配项并自动跳转至下一个匹配项（支持捕获组 $1, $2） */
export function executeReplaceCurrent(): void {
  const view = getActiveEditorView();
  if (!view) {
    return;
  }

  const { search } = useEditorStore.getState();
  if (!search.isOpen || search.query.length === 0) {
    return;
  }

  if (
    search.searchMode === "regex" &&
    validateSearchRegex(search.query, search.caseSensitive)
  ) {
    return;
  }

  if (!searchPanelOpen(view.state)) {
    openSearchPanel(view);
  }

  const cmQuery = buildSearchQueryFromStore();
  if (!getSearchQuery(view.state).eq(cmQuery)) {
    view.dispatch({ effects: setSearchQuery.of(cmQuery) });
  }

  replaceNext(view);
  syncSearchToEditor({ autoSelectNearest: false });
}

/** 一次性全部替换所有匹配项（作为单次操作记入撤销栈） */
export function executeReplaceAll(): void {
  const view = getActiveEditorView();
  if (!view) {
    return;
  }

  const { search, pushToast } = useEditorStore.getState();
  if (!search.isOpen || search.query.length === 0) {
    return;
  }

  if (
    search.searchMode === "regex" &&
    validateSearchRegex(search.query, search.caseSensitive)
  ) {
    return;
  }

  if (!searchPanelOpen(view.state)) {
    openSearchPanel(view);
  }

  const cmQuery = buildSearchQueryFromStore();
  if (!getSearchQuery(view.state).eq(cmQuery)) {
    view.dispatch({ effects: setSearchQuery.of(cmQuery) });
  }

  const matches = collectMatches(view, cmQuery);
  if (matches.length === 0) {
    return;
  }

  // 先用空事务隔离前序连续输入历史，再由 transactionExtender 标记本次全量替换为独立撤销组
  view.dispatch({ annotations: isolateHistory.of("full") });
  const replaced = replaceAll(view);
  if (replaced) {
    syncSearchToEditor({ autoSelectNearest: false });
    pushToast("success", `已全部替换 ${matches.length} 处匹配项`);
  }
}

/** 打开自定义查找或替换浮层；若编辑器存在单行选中文本则自动填入查找框 */
export function openEditorSearchPanel(showReplace: boolean): void {
  const view = getActiveEditorView();
  let selectedText: string | undefined;

  if (view) {
    const sel = view.state.selection.main;
    if (!sel.empty && sel.to - sel.from <= 200) {
      const candidate = view.state.sliceDoc(sel.from, sel.to);
      if (!candidate.includes("\n") && !candidate.includes("\r")) {
        selectedText = candidate;
      }
    }
  }

  useEditorStore.getState().openSearch(showReplace, selectedText);
  syncSearchToEditor({ autoSelectNearest: true });
}

/** 关闭查找浮层、清除高亮并将输入焦点交回编辑器 */
export function closeEditorSearchPanel(): void {
  useEditorStore.getState().closeSearch();
  const view = getActiveEditorView();
  if (view) {
    if (searchPanelOpen(view.state)) {
      closeSearchPanel(view);
    }
    view.focus();
  }
}
