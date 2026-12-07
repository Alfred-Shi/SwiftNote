import { useEffect, useRef, useState, type ReactNode } from "react";
import { redo, undo } from "@codemirror/commands";
import {
  Bold,
  Check,
  ChevronDown,
  FilePlus,
  FolderOpen,
  ListOrdered,
  Minus,
  Moon,
  Palette,
  Plus,
  Redo2,
  Save,
  SaveAll,
  Search,
  Sparkles,
  Sun,
  Undo2,
  WrapText,
} from "lucide-react";
import { getActiveEditorView } from "../editor/editorInstance";
import { isTextReadingLanguage } from "../editor/languages";
import { toggleOrderedList } from "../editor/orderedList";
import {
  applyTextColor,
  isMarkActiveAtCursor,
  toggleBold,
} from "../editor/richMarks";
import { openEditorSearchPanel } from "../editor/searchAdapter";
import {
  openFilesFromDialog,
  saveActiveTab,
  saveActiveTabAs,
} from "../hooks/useFileActions";
import { useEditorStore } from "../store/useEditorStore";
import { useSettingsStore } from "../store/useSettingsStore";
import type { ThemeStartupMode } from "../types";
import { formatActiveDocument } from "../utils/formatter";

/** 工具栏按钮属性 */
interface ToolbarButtonProps {
  title: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
}

/** 统一风格的工具栏图标按钮 */
function ToolbarButton({
  title,
  onClick,
  active = false,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`inline-flex h-8 shrink-0 items-center gap-1 rounded px-1.5 text-sm font-medium transition-colors ${active
          ? "bg-blue-500/15 text-blue-600 dark:bg-blue-500/25 dark:text-blue-300"
          : "text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        }`}
    >
      {children}
    </button>
  );
}

/** 分组垂直分割线 */
function ToolbarDivider() {
  return <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700" />;
}

/** 常用预设颜色（含暗色主题适用的白色） */
const PRESET_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#78716c",
  "#0f172a",
  "#e2e8f0",
  "#000000",
] as const;

/** 字体颜色选择弹层：预设色卡 + 自定义取色 + 清除颜色 */
function ColorPickerButton() {
  const [open, setOpen] = useState(false);
  /** 弹层 fixed 定位坐标（依据触发按钮实时位置计算，规避工具栏 overflow 裁剪） */
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // 点击弹层外部时关闭（弹层 DOM 仍挂在 wrapRef 内，contains 判定有效）
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleMouseDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open]);

  /** 依据按钮当前位置计算弹层坐标，窗口右缘做钳制防止溢出 */
  const toggleOpen = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.min(rect.left, Math.max(window.innerWidth - 240, 8));
      const top = rect.bottom + 6 < window.innerHeight - 140
        ? rect.bottom + 6
        : Math.max(rect.top - 140, 8);
      setPos({ left, top });
    }
    setOpen((v) => !v);
  };

  const apply = (color: string | null) => {
    const view = getActiveEditorView();
    if (view) {
      applyTextColor(view, color);
      view.focus();
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <ToolbarButton
        title="字体颜色：为选中文本设置自定义颜色"
        onClick={toggleOpen}
      >
        <Palette className="h-4 w-4" />
        <span className="hidden sm:inline">颜色</span>
      </ToolbarButton>
      {open && pos && (
        <div
          style={{ left: pos.left, top: pos.top }}
          className="fixed z-50 w-56 rounded-lg border border-slate-200 bg-white/95 p-2.5 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-800/95"
        >
          <div className="grid grid-cols-6 gap-1.5">
            {PRESET_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                onClick={() => {
                  apply(color);
                  setOpen(false);
                }}
                className="h-6 w-6 rounded border border-slate-300 transition-transform hover:scale-110 dark:border-slate-600"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
            <input
              type="color"
              defaultValue="#3b82f6"
              onChange={(e) => apply(e.target.value)}
              className="h-7 w-10 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-600"
              title="自定义颜色"
            />
            <button
              type="button"
              onClick={() => {
                apply(null);
                setOpen(false);
              }}
              className="rounded px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-slate-200/80 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              清除颜色
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 主题切换与默认启动模式配置控件 */
function ThemeSettingsControl() {
  const theme = useSettingsStore((state) => state.theme);
  const themeStartupMode = useSettingsStore((state) => state.themeStartupMode);
  const toggleTheme = useSettingsStore((state) => state.toggleTheme);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const setThemeStartupMode = useSettingsStore(
    (state) => state.setThemeStartupMode,
  );

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleMouseDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [open]);

  const toggleMenu = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const panelWidth = 256;
      const left = Math.max(
        8,
        Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8),
      );
      const top = rect.bottom + 6;
      setPos({ left, top });
    }
    setOpen((v) => !v);
  };

  const startupOptions: ReadonlyArray<{
    id: ThemeStartupMode;
    label: string;
    desc: string;
  }> = [
    {
      id: "always-light",
      label: "选项 A：默认使用亮色主题",
      desc: "每次启动应用时重置为亮色主题",
    },
    {
      id: "remember",
      label: "选项 B：记住上次主题",
      desc: "首次默认亮色，重启后恢复上次关闭前主题",
    },
  ];

  return (
    <div ref={wrapRef} className="relative flex items-center">
      <ToolbarButton
        title={theme === "dark" ? "切换为亮色主题" : "切换为暗色主题"}
        onClick={toggleTheme}
      >
        {theme === "dark" ? (
          <Sun className="h-4 w-4 text-amber-400" />
        ) : (
          <Moon className="h-4 w-4 text-slate-600" />
        )}
      </ToolbarButton>

      <button
        type="button"
        title="配置主题与启动默认模式"
        onClick={toggleMenu}
        className={`inline-flex h-8 w-5 shrink-0 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
          open ? "bg-slate-200/80 dark:bg-slate-800" : ""
        }`}
      >
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {open && pos && (
        <div
          style={{ left: pos.left, top: pos.top }}
          className="fixed z-50 w-64 rounded-lg border border-slate-200 bg-white/95 p-2.5 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-800/95"
        >
          <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            当前主题
          </div>
          <div className="mb-2.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                theme === "light"
                  ? "border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300"
                  : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>亮色</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                theme === "dark"
                  ? "border-blue-500 bg-blue-50 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300"
                  : "border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>暗色</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-2 dark:border-slate-700">
            <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              启动默认模式配置
            </div>
            <div className="flex flex-col gap-1">
              {startupOptions.map((item) => {
                const selected = themeStartupMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setThemeStartupMode(item.id);
                      setOpen(false);
                    }}
                    className={`flex items-start justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                      selected
                        ? "bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700/70"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium">{item.label}</div>
                      <div className="mt-0.5 text-[10px] leading-snug opacity-75">
                        {item.desc}
                      </div>
                    </div>
                    {selected && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 顶部菜单与精简工具栏 */
export function Toolbar() {
  const createNewTab = useEditorStore((state) => state.createNewTab);

  const fontSize = useSettingsStore((state) => state.fontSize);
  const wordWrap = useSettingsStore((state) => state.wordWrap);
  const tabSize = useSettingsStore((state) => state.tabSize);
  const zoomIn = useSettingsStore((state) => state.zoomIn);
  const zoomOut = useSettingsStore((state) => state.zoomOut);
  const resetFontSize = useSettingsStore((state) => state.resetFontSize);
  const toggleWordWrap = useSettingsStore((state) => state.toggleWordWrap);
  const setTabSize = useSettingsStore((state) => state.setTabSize);

  const handleUndo = () => {
    const view = getActiveEditorView();
    if (view) {
      undo(view);
      view.focus();
    }
  };

  const handleRedo = () => {
    const view = getActiveEditorView();
    if (view) {
      redo(view);
      view.focus();
    }
  };

  const handleToggleOrderedList = () => {
    const state = useEditorStore.getState();
    const activeTab = state.tabs.find((t) => t.id === state.activeTabId);
    if (!activeTab || !isTextReadingLanguage(activeTab.language)) {
      state.pushToast(
        "info",
        "有序列表仅支持在 Plain Text 或 Markdown 模式下使用",
      );
      return;
    }
    const view = getActiveEditorView();
    if (view) {
      toggleOrderedList(view);
      view.focus();
    }
  };

  const handleToggleBold = () => {
    const view = getActiveEditorView();
    if (view) {
      toggleBold(view);
      view.focus();
    }
  };

  // 光标或富文本标记变化时自动刷新加粗按钮 active 态（兼容工具栏点击、Ctrl+B 及 Ctrl+Z/Y）
  useEditorStore((state) => {
    return state.tabs.find((tab) => tab.id === state.activeTabId)?.cursor;
  });
  useEditorStore((state) => state.richMarksTick);
  const boldActive = (() => {
    const view = getActiveEditorView();
    return view ? isMarkActiveAtCursor(view.state, "bold") : false;
  })();

  return (
    <header className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-0.5 overflow-x-auto">
        <span className="mr-1.5 select-none text-sm font-semibold tracking-wide text-slate-700 dark:text-slate-200">
          SwiftNote
        </span>
        <ToolbarDivider />

        {/* 文件操作 */}
        <ToolbarButton title="新建文件 (Ctrl+N)" onClick={createNewTab}>
          <FilePlus className="h-4 w-4" />
          <span className="hidden sm:inline">新建</span>
        </ToolbarButton>
        <ToolbarButton
          title="打开文件 (Ctrl+O)"
          onClick={() => {
            void openFilesFromDialog();
          }}
        >
          <FolderOpen className="h-4 w-4" />
          <span className="hidden sm:inline">打开</span>
        </ToolbarButton>
        <ToolbarButton
          title="保存 (Ctrl+S)"
          onClick={() => {
            void saveActiveTab();
          }}
        >
          <Save className="h-4 w-4" />
          <span className="hidden sm:inline">保存</span>
        </ToolbarButton>
        <ToolbarButton
          title="另存为 (Ctrl+Shift+S)"
          onClick={() => {
            void saveActiveTabAs();
          }}
        >
          <SaveAll className="h-4 w-4" />
          <span className="hidden md:inline">另存为</span>
        </ToolbarButton>

        <ToolbarDivider />

        {/* 编辑与格式化 */}
        <ToolbarButton title="撤销 (Ctrl+Z)" onClick={handleUndo}>
          <Undo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="重做 (Ctrl+Y)" onClick={handleRedo}>
          <Redo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          title="格式化文档 (Shift+Alt+F)"
          onClick={() => {
            void formatActiveDocument();
          }}
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden sm:inline">格式化</span>
        </ToolbarButton>
        <ToolbarButton
          title="有序列表：选中行一键转换；输入 1. 开头自动识别，回车自动续号，Tab 缩进分级 (1.1.)"
          onClick={handleToggleOrderedList}
        >
          <ListOrdered className="h-4 w-4" />
          <span className="hidden sm:inline">列表</span>
        </ToolbarButton>
        <ToolbarButton
          title="加粗 (Ctrl+B)：切换选中文本加粗样式"
          active={boldActive}
          onClick={handleToggleBold}
        >
          <Bold className="h-4 w-4" />
          <span className="hidden sm:inline">加粗</span>
        </ToolbarButton>
        <ColorPickerButton />
        <ToolbarButton
          title="查找与替换 (Ctrl+F / Ctrl+H)"
          onClick={() => openEditorSearchPanel(false)}
        >
          <Search className="h-4 w-4" />
          <span className="hidden md:inline">查找</span>
        </ToolbarButton>
      </div>

      {/* 排版与外观设置 */}
      <div className="flex shrink-0 items-center gap-0.5">
        <ToolbarButton
          title="切换自动换行"
          active={wordWrap}
          onClick={toggleWordWrap}
        >
          <WrapText className="h-4 w-4" />
          <span className="hidden md:inline">换行</span>
        </ToolbarButton>

        <ToolbarButton
          title="切换 Tab 缩进宽度 (2 或 4 空格)"
          onClick={() => setTabSize(tabSize === 4 ? 2 : 4)}
        >
          <span>Tab: {tabSize}</span>
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton title="缩小字号 (Ctrl+-)" onClick={zoomOut}>
          <Minus className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton title="重置字号为 14px (Ctrl+0)" onClick={resetFontSize}>
          <span className="min-w-[2.2rem] text-center tabular-nums">
            {fontSize}px
          </span>
        </ToolbarButton>
        <ToolbarButton title="放大字号 (Ctrl+=)" onClick={zoomIn}>
          <Plus className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarDivider />

        <ThemeSettingsControl />
      </div>
    </header>
  );
}
