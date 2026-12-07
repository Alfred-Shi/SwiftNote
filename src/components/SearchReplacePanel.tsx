import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import {
  closeEditorSearchPanel,
  executeReplaceAll,
  executeReplaceCurrent,
  navigateSearchMatch,
  syncSearchToEditor,
} from "../editor/searchAdapter";
import { useEditorStore } from "../store/useEditorStore";
import type { SearchMode } from "../types";

/** 将浮层坐标钳制在编辑区边界范围内 */
function clampPanelPos(
  left: number,
  top: number,
  panel: HTMLElement,
  parent: HTMLElement,
): { left: number; top: number } {
  const maxLeft = Math.max(parent.clientWidth - panel.offsetWidth, 0);
  const maxTop = Math.max(parent.clientHeight - panel.offsetHeight, 0);
  return {
    left: Math.min(Math.max(left, 0), maxLeft),
    top: Math.min(Math.max(top, 0), maxTop),
  };
}

/** Notepad++ 风格查找与替换浮层 */
export function SearchReplacePanel() {
  const search = useEditorStore((state) => state.search);
  const searchFocusTick = useEditorStore((state) => state.searchFocusTick);
  const toggleReplaceVisible = useEditorStore(
    (state) => state.toggleReplaceVisible,
  );
  const updateSearchOptions = useEditorStore(
    (state) => state.updateSearchOptions,
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  /** 拖拽期间的起点坐标与浮层初始位置 */
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originLeft: number;
    originTop: number;
  } | null>(null);
  /** 浮层相对编辑区的自定义位置，null 时保持默认右上角定位 */
  const [panelPos, setPanelPos] = useState<{
    left: number;
    top: number;
  } | null>(null);

  // 每次按 Ctrl+F / Ctrl+H 唤起时自动聚焦并选中查找框文本
  useEffect(() => {
    if (!search.isOpen) {
      return;
    }
    const frameId = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [search.isOpen, searchFocusTick]);

  // 拖拽移动浮层：mousemove 持续更新位置并约束在编辑区边界内，window blur 兜底重置
  useEffect(() => {
    if (!search.isOpen) {
      return;
    }
    const handleMove = (e: MouseEvent) => {
      const drag = dragStateRef.current;
      const panel = panelRef.current;
      const parent = panel?.parentElement;
      if (!drag || !panel || !parent) {
        return;
      }
      setPanelPos(
        clampPanelPos(
          drag.originLeft + (e.clientX - drag.startX),
          drag.originTop + (e.clientY - drag.startY),
          panel,
          parent,
        ),
      );
    };
    const handleUp = () => {
      dragStateRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseup", handleUp);
    window.addEventListener("blur", handleUp);
    return () => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);
      window.removeEventListener("blur", handleUp);
      handleUp();
    };
  }, [search.isOpen]);

  // 窗口缩放或面板高度变化（展开替换栏/出现错误提示）时自动重新钳制坐标防溢出
  useEffect(() => {
    if (!search.isOpen || panelPos === null) {
      return;
    }
    const reclamp = () => {
      const panel = panelRef.current;
      const parent = panel?.parentElement;
      if (!panel || !parent) {
        return;
      }
      setPanelPos((prev) => {
        if (!prev) {
          return null;
        }
        const clamped = clampPanelPos(prev.left, prev.top, panel, parent);
        if (clamped.left === prev.left && clamped.top === prev.top) {
          return prev;
        }
        return clamped;
      });
    };
    const frameId = window.requestAnimationFrame(reclamp);
    window.addEventListener("resize", reclamp);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", reclamp);
    };
  }, [search.isOpen, search.showReplace, search.regexError, panelPos !== null]);

  // 查询条件或匹配选项变化时同步编辑器高亮并自动定位最近匹配
  useEffect(() => {
    if (!search.isOpen) {
      return;
    }
    syncSearchToEditor({ autoSelectNearest: true });
  }, [
    search.isOpen,
    search.query,
    search.caseSensitive,
    search.wholeWord,
    search.searchMode,
    search.wrapAround,
  ]);

  // 替换文本变化时同步底层 SearchQuery（不移动当前光标与选区）
  useEffect(() => {
    if (!search.isOpen) {
      return;
    }
    syncSearchToEditor({ autoSelectNearest: false });
  }, [search.isOpen, search.replaceText]);

  if (!search.isOpen) {
    return null;
  }

  const hasRegexError = Boolean(search.regexError);
  const hasMatches = search.totalMatches > 0 && !hasRegexError;

  const progressText = (() => {
    if (hasRegexError) {
      return "正则语法错误";
    }
    if (search.query.length === 0) {
      return "0 / 0";
    }
    if (search.totalMatches === 0) {
      return "无匹配结果";
    }
    return `匹配: ${search.currentMatch} / ${search.totalMatches}`;
  })();

  const replacePlaceholder = (() => {
    switch (search.searchMode) {
      case "regex":
        return "替换为（支持 $1, $2 捕获组）";
      case "extended":
        return "替换为（支持 \\n, \\t 转义）";
      case "normal":
      default:
        return "替换为";
    }
  })();

  const searchModeOptions: ReadonlyArray<{
    id: SearchMode;
    label: string;
    title: string;
  }> = [
    {
      id: "normal",
      label: "普通",
      title: "按字面字符精确查找",
    },
    {
      id: "extended",
      label: "扩展 (\\n, \\t)",
      title: "支持 \\n、\\r、\\t、\\\\ 转义字符",
    },
    {
      id: "regex",
      label: "正则表达式",
      title: "使用正则表达式匹配与捕获组替换",
    },
  ];

  /** 按住顶部栏空白处开始拖拽浮层（按钮与输入框不触发） */
  const handleDragStart = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, input, label")) {
      return;
    }
    const panel = panelRef.current;
    const parent = panel?.parentElement;
    if (!panel || !parent) {
      return;
    }
    const rect = panel.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left - parentRect.left,
      originTop: rect.top - parentRect.top,
    };
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
  };

  return (
    <div
      ref={panelRef}
      role="search"
      aria-label="查找与替换"
      style={panelPos ? { left: panelPos.left, top: panelPos.top } : undefined}
      className={`absolute z-20 flex w-[440px] max-w-[calc(100%-2rem)] flex-col gap-2 rounded-lg border border-slate-200 bg-white/95 p-2.5 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-800/95 ${
        panelPos ? "" : "top-2.5 right-4"
      }`}
    >
      {/* 顶部栏：查找 / 替换模式标签切换 + 实时匹配进度 + 关闭按钮（按住空白处可拖动浮层） */}
      <div
        onMouseDown={handleDragStart}
        className="-mx-1 flex cursor-grab items-center justify-between rounded border-b border-slate-200 px-1 pb-1.5 dark:border-slate-700"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (search.showReplace) {
                toggleReplaceVisible();
              }
            }}
            className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
              !search.showReplace
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            查找
          </button>
          <button
            type="button"
            onClick={() => {
              if (!search.showReplace) {
                toggleReplaceVisible();
              }
            }}
            className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
              search.showReplace
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            替换
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[11px] tabular-nums ${
              hasRegexError ||
              (search.query.length > 0 && search.totalMatches === 0)
                ? "font-medium text-red-500 dark:text-red-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {progressText}
          </span>
          <button
            type="button"
            title="关闭 (Esc)"
            onClick={closeEditorSearchPanel}
            className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 查找输入与上一个/下一个跳转行 */}
      <div className="flex items-center gap-1.5">
        <input
          ref={searchInputRef}
          type="text"
          value={search.query}
          placeholder="查找目标"
          onChange={(e) => updateSearchOptions({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              navigateSearchMatch(e.shiftKey ? "prev" : "next");
            } else if (e.key === "Escape") {
              e.preventDefault();
              closeEditorSearchPanel();
            }
          }}
          className={`h-7 min-w-0 flex-1 rounded border bg-slate-50 px-2 text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
            hasRegexError
              ? "border-red-500 ring-1 ring-red-500/40"
              : "border-slate-300 focus:border-blue-500 dark:border-slate-600 dark:focus:border-blue-400"
          }`}
        />

        <button
          type="button"
          title="查找上一个 (Shift+Enter)"
          disabled={!hasMatches}
          onClick={() => navigateSearchMatch("prev")}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
        >
          <ArrowUp className="h-3 w-3" />
          <span>上一个</span>
        </button>
        <button
          type="button"
          title="查找下一个 (Enter)"
          disabled={!hasMatches}
          onClick={() => navigateSearchMatch("next")}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
        >
          <ArrowDown className="h-3 w-3" />
          <span>下一个</span>
        </button>
      </div>

      {/* 替换输入与替换按钮行 */}
      {search.showReplace && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={search.replaceText}
            placeholder={replacePlaceholder}
            onChange={(e) =>
              updateSearchOptions({ replaceText: e.target.value })
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                executeReplaceCurrent();
              } else if (e.key === "Escape") {
                e.preventDefault();
                closeEditorSearchPanel();
              }
            }}
            className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-2 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
          />

          <button
            type="button"
            title="替换当前选中项并跳至下一项"
            disabled={!hasMatches}
            onClick={executeReplaceCurrent}
            className="h-7 shrink-0 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
          >
            替换
          </button>
          <button
            type="button"
            title="全部替换（支持单次 Ctrl+Z 完整撤销）"
            disabled={!hasMatches}
            onClick={executeReplaceAll}
            className="h-7 shrink-0 rounded bg-blue-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-40"
          >
            全部替换
          </button>
        </div>
      )}

      {/* 非法正则轻量错误提示 */}
      {search.regexError && (
        <div className="text-[11px] leading-tight text-red-500 dark:text-red-400">
          {search.regexError}
        </div>
      )}

      {/* Notepad++ 风格底部中文可视化选项区 */}
      <div className="flex flex-col gap-1.5 border-t border-slate-200 pt-1.5 text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-300">
        {/* 第一行：匹配条件复选框 */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <label
            title="到达文档末尾或开头后自动循环继续查找"
            className="inline-flex cursor-pointer items-center gap-1.5 select-none"
          >
            <input
              type="checkbox"
              checked={search.wrapAround}
              onChange={(e) =>
                updateSearchOptions({ wrapAround: e.target.checked })
              }
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>循环查找</span>
          </label>

          <label
            title="严格区分英文字母大小写"
            className="inline-flex cursor-pointer items-center gap-1.5 select-none"
          >
            <input
              type="checkbox"
              checked={search.caseSensitive}
              onChange={(e) =>
                updateSearchOptions({ caseSensitive: e.target.checked })
              }
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>区分大小写</span>
          </label>

          <label
            title="仅匹配完整单词"
            className="inline-flex cursor-pointer items-center gap-1.5 select-none"
          >
            <input
              type="checkbox"
              checked={search.wholeWord}
              onChange={(e) =>
                updateSearchOptions({ wholeWord: e.target.checked })
              }
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>全词匹配</span>
          </label>
        </div>

        {/* 第二行：查找模式单选框 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-slate-500 dark:text-slate-400">查找模式:</span>
          {searchModeOptions.map((mode) => (
            <label
              key={mode.id}
              title={mode.title}
              className="inline-flex cursor-pointer items-center gap-1 select-none"
            >
              <input
                type="radio"
                name="swiftnote-search-mode"
                checked={search.searchMode === mode.id}
                onChange={() => updateSearchOptions({ searchMode: mode.id })}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              <span>{mode.label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
