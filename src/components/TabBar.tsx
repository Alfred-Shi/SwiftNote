import { useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";

/** 多标签页管理栏 */
export function TabBar() {
  const tabs = useEditorStore((state) => state.tabs);
  const activeTabId = useEditorStore((state) => state.activeTabId);
  const setActiveTab = useEditorStore((state) => state.setActiveTab);
  const requestCloseTab = useEditorStore((state) => state.requestCloseTab);
  const createNewTab = useEditorStore((state) => state.createNewTab);

  const tabRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // 外部打开新标签或切换已打开文件时，自动将当前激活标签滚动至可视区域
  useEffect(() => {
    const activeEl = tabRefs.current.get(activeTabId);
    activeEl?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId]);

  return (
    <div className="flex h-8 shrink-0 items-center border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
      <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              ref={(el) => {
                if (el) {
                  tabRefs.current.set(tab.id, el);
                } else {
                  tabRefs.current.delete(tab.id);
                }
              }}
              role="tab"
              aria-selected={isActive}
              title={tab.filePath ?? tab.title}
              onClick={() => setActiveTab(tab.id)}
              onMouseDown={(e) => {
                // 支持鼠标中键快捷关闭标签页
                if (e.button === 1) {
                  e.preventDefault();
                  requestCloseTab(tab.id);
                }
              }}
              className={`group relative flex h-full max-w-[200px] min-w-[110px] shrink-0 cursor-pointer items-center justify-between gap-2 border-r border-slate-200 px-3 text-xs transition-colors dark:border-slate-800 ${
                isActive
                  ? "bg-white font-medium text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/60 hover:text-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-900/60 dark:hover:text-slate-200"
              }`}
            >
              {/* 激活标签顶部指示条 */}
              {isActive && (
                <span className="absolute inset-x-0 top-0 h-0.5 bg-blue-500" />
              )}

              <div className="flex min-w-0 items-center gap-1.5">
                {tab.isDirty && (
                  <span
                    title="有未保存的更改"
                    className="h-2 w-2 shrink-0 rounded-full bg-amber-500 dark:bg-amber-400"
                  />
                )}
                <span className="truncate">{tab.title}</span>
              </div>

              <button
                type="button"
                title="关闭标签"
                onClick={(e) => {
                  e.stopPropagation();
                  requestCloseTab(tab.id);
                }}
                className={`rounded p-0.5 transition-opacity hover:bg-slate-200 dark:hover:bg-slate-700 ${
                  isActive || tab.isDirty
                    ? "opacity-75 hover:opacity-100"
                    : "opacity-0 group-hover:opacity-75 hover:opacity-100"
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}

        {/* 新建标签按钮 */}
        <button
          type="button"
          title="新建空白文件 (Ctrl+N)"
          onClick={createNewTab}
          className="flex h-full shrink-0 items-center justify-center px-2.5 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
