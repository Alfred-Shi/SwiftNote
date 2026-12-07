import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FileDown } from "lucide-react";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { SearchReplacePanel } from "./components/SearchReplacePanel";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { Toast } from "./components/Toast";
import { Toolbar } from "./components/Toolbar";
import { CodeEditor } from "./editor/CodeEditor";
import { useShortcuts } from "./hooks/useShortcuts";
import {
  useSettingsPersistence,
  useWindowDragDrop,
} from "./hooks/useWindowDragDrop";
import { useEditorStore } from "./store/useEditorStore";
import { useSettingsStore } from "./store/useSettingsStore";
import { isTauriRuntime } from "./utils/tauriBridge";

/** SwiftNote 主应用四段式布局容器 */
function App() {
  useShortcuts();
  useSettingsPersistence();
  const { isDraggingOver } = useWindowDragDrop();

  const tabs = useEditorStore((state) => state.tabs);
  const activeTabId = useEditorStore((state) => state.activeTabId);
  const theme = useSettingsStore((state) => state.theme);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];

  // 同步 Tailwind 暗色模式根节点类名
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  // 动态同步窗口标题：默认显示 SwiftNote，已关联本地文件时显示 文件名 - SwiftNote
  useEffect(() => {
    const windowTitle = activeTab?.filePath
      ? `${activeTab.title} - SwiftNote`
      : "SwiftNote";

    document.title = windowTitle;
    if (isTauriRuntime()) {
      getCurrentWindow().setTitle(windowTitle).catch(() => {});
    }
  }, [activeTab?.filePath, activeTab?.title]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      {/* 第一段：顶部精简工具栏 */}
      <Toolbar />

      {/* 第二段：多标签页切换栏 */}
      <TabBar />

      {/* 第三段：主编辑区（相对定位以预留右上角查找替换浮层与拖拽提示层） */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <CodeEditor />
        <SearchReplacePanel />

        {/* 本地文件拖拽悬停提示层 */}
        {isDraggingOver && (
          <div className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-500 bg-blue-500/10 backdrop-blur-[1px]">
            <FileDown className="h-8 w-8 text-blue-500" />
            <span className="text-sm font-medium text-blue-600 dark:text-blue-300">
              松开鼠标以在 SwiftNote 中打开文件
            </span>
          </div>
        )}
      </main>

      {/* 第四段：底部状态栏 */}
      <StatusBar />

      {/* 全局弹窗与非阻塞提示 */}
      <ConfirmDialog />
      <Toast />
    </div>
  );
}

export default App;
