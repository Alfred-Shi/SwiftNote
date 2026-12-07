import { useEffect, useRef, useState } from "react";
import { Check, ChevronUp } from "lucide-react";
import { getActiveEditorView } from "../editor/editorInstance";
import { getLanguageMeta, LANGUAGE_LIST } from "../editor/languages";
import { useEditorStore } from "../store/useEditorStore";
import {
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  useSettingsStore,
} from "../store/useSettingsStore";
import type { SupportedLanguage } from "../types";

/** 底部状态栏（显示行列、字符数、编码、语言与字号调整） */
export function StatusBar() {
  const tabs = useEditorStore((state) => state.tabs);
  const activeTabId = useEditorStore((state) => state.activeTabId);
  const updateTabLanguage = useEditorStore((state) => state.updateTabLanguage);

  const fontSize = useSettingsStore((state) => state.fontSize);
  const wordWrap = useSettingsStore((state) => state.wordWrap);
  const tabSize = useSettingsStore((state) => state.tabSize);
  const setFontSize = useSettingsStore((state) => state.setFontSize);
  const zoomIn = useSettingsStore((state) => state.zoomIn);
  const zoomOut = useSettingsStore((state) => state.zoomOut);
  const resetFontSize = useSettingsStore((state) => state.resetFontSize);
  const toggleWordWrap = useSettingsStore((state) => state.toggleWordWrap);
  const setTabSize = useSettingsStore((state) => state.setTabSize);

  const [openMenu, setOpenMenu] = useState<"language" | "fontSize" | null>(
    null,
  );
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const languageMeta = getLanguageMeta(activeTab.language);

  // 点击外部区域时自动关闭语言或字号弹出面板
  useEffect(() => {
    if (!openMenu) {
      return;
    }
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [openMenu]);

  const handleSelectLanguage = (langId: SupportedLanguage) => {
    updateTabLanguage(activeTab.id, langId);
    setOpenMenu(null);
    getActiveEditorView()?.focus();
  };

  return (
    <footer
      ref={menuContainerRef}
      className="relative flex h-7 shrink-0 items-center justify-between border-t border-slate-200 bg-slate-100 px-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
    >
      {/* 左侧光标与文本统计 */}
      <div className="flex items-center gap-4 tabular-nums">
        <span>
          Ln {activeTab.cursor.line}, Col {activeTab.cursor.col}
        </span>
        <span>{activeTab.content.length} 字符</span>
      </div>

      {/* 右侧排版、编码、语言模式与字号 */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="切换 Tab 缩进宽度"
          onClick={() => setTabSize(tabSize === 4 ? 2 : 4)}
          className="rounded px-2 py-0.5 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          空格: {tabSize}
        </button>

        <button
          type="button"
          title="切换自动换行"
          onClick={toggleWordWrap}
          className="rounded px-2 py-0.5 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          换行: {wordWrap ? "开" : "关"}
        </button>

        <span className="px-2 py-0.5" title="当前文件编码">
          {activeTab.encoding}
        </span>

        <span className="px-1.5 py-0.5" title="当前行尾序列">
          {activeTab.lineEnding}
        </span>

        {/* 语言模式切换按钮 */}
        <div className="relative">
          <button
            type="button"
            title="点击切换语法高亮语言"
            onClick={() =>
              setOpenMenu((prev) => (prev === "language" ? null : "language"))
            }
            className="flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <span>{languageMeta.label}</span>
            <ChevronUp className="h-3 w-3 opacity-70" />
          </button>

          {openMenu === "language" && (
            <div className="absolute right-0 bottom-7 z-30 max-h-72 w-44 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              {LANGUAGE_LIST.map((item) => {
                const selected = item.id === activeTab.language;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectLanguage(item.id)}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors ${
                      selected
                        ? "bg-blue-50 font-medium text-blue-600 dark:bg-blue-500/20 dark:text-blue-300"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700/70"
                    }`}
                  >
                    <span>{item.label}</span>
                    {selected && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 字号调整按钮 */}
        <div className="relative">
          <button
            type="button"
            title="点击调整编辑器字号"
            onClick={() =>
              setOpenMenu((prev) => (prev === "fontSize" ? null : "fontSize"))
            }
            className="flex items-center gap-1 rounded px-2 py-0.5 tabular-nums transition-colors hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <span>{fontSize}px</span>
            <ChevronUp className="h-3 w-3 opacity-70" />
          </button>

          {openMenu === "fontSize" && (
            <div className="absolute right-0 bottom-7 z-30 w-52 rounded-md border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>编辑器字号</span>
                <span className="tabular-nums text-blue-600 dark:text-blue-400">
                  {fontSize}px
                </span>
              </div>

              <input
                type="range"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="mb-2.5 w-full accent-blue-600"
              />

              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={zoomOut}
                  className="flex-1 rounded border border-slate-200 py-1 text-xs hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  缩小
                </button>
                <button
                  type="button"
                  onClick={resetFontSize}
                  className="flex-1 rounded border border-slate-200 py-1 text-xs hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {DEFAULT_FONT_SIZE}px
                </button>
                <button
                  type="button"
                  onClick={zoomIn}
                  className="flex-1 rounded border border-slate-200 py-1 text-xs hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  放大
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
