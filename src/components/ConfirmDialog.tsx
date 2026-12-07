import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AlertTriangle } from "lucide-react";
import { saveTabById } from "../hooks/useFileActions";
import { useEditorStore } from "../store/useEditorStore";
import { isTauriRuntime } from "../utils/tauriBridge";

/** 安全销毁当前原生应用窗口 */
async function destroyWindowSafely(): Promise<void> {
  if (isTauriRuntime()) {
    await getCurrentWindow().destroy();
  }
}

/** 未保存更改确认对话框（同时支持单标签关闭拦截与整个窗口退出拦截） */
export function ConfirmDialog() {
  const tabs = useEditorStore((state) => state.tabs);
  const pendingCloseTabId = useEditorStore((state) => state.pendingCloseTabId);
  const pendingWindowExit = useEditorStore((state) => state.pendingWindowExit);
  const forceCloseTab = useEditorStore((state) => state.forceCloseTab);
  const cancelCloseTab = useEditorStore((state) => state.cancelCloseTab);
  const setPendingWindowExit = useEditorStore(
    (state) => state.setPendingWindowExit,
  );
  const setActiveTab = useEditorStore((state) => state.setActiveTab);

  const [isSaving, setIsSaving] = useState(false);

  const targetTab = pendingCloseTabId
    ? tabs.find((tab) => tab.id === pendingCloseTabId)
    : undefined;

  const dirtyTabs = tabs.filter((tab) => tab.isDirty);
  const isSingleTabConfirm = Boolean(targetTab);
  const isWindowExitConfirm =
    !isSingleTabConfirm && pendingWindowExit && dirtyTabs.length > 0;
  const isVisible = isSingleTabConfirm || isWindowExitConfirm;

  // 若待关闭状态已无实际脏标签，自动清理窗口退出标记
  useEffect(() => {
    if (pendingWindowExit && !pendingCloseTabId && dirtyTabs.length === 0) {
      setPendingWindowExit(false);
    }
  }, [pendingWindowExit, pendingCloseTabId, dirtyTabs.length, setPendingWindowExit]);

  // 支持 Esc 键快捷取消关闭
  useEffect(() => {
    if (!isVisible) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        e.preventDefault();
        if (isSingleTabConfirm) {
          cancelCloseTab();
        } else {
          setPendingWindowExit(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isVisible,
    isSaving,
    isSingleTabConfirm,
    cancelCloseTab,
    setPendingWindowExit,
  ]);

  if (!isVisible) {
    return null;
  }

  const handleCancel = () => {
    if (isSaving) {
      return;
    }
    if (isSingleTabConfirm) {
      cancelCloseTab();
    } else {
      setPendingWindowExit(false);
    }
  };

  const handleDiscard = () => {
    if (isSaving) {
      return;
    }
    if (targetTab) {
      forceCloseTab(targetTab.id);
      return;
    }
    setPendingWindowExit(false);
    void destroyWindowSafely();
  };

  const handleSaveAndProceed = async () => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    try {
      if (targetTab) {
        const ok = await saveTabById(targetTab.id);
        if (ok) {
          forceCloseTab(targetTab.id);
        } else {
          cancelCloseTab();
        }
        return;
      }

      // 窗口退出时依次保存所有存在未保存更改的标签
      for (const dirtyTab of dirtyTabs) {
        setActiveTab(dirtyTab.id);
        const ok = await saveTabById(dirtyTab.id);
        if (!ok) {
          setPendingWindowExit(false);
          return;
        }
      }
      setPendingWindowExit(false);
      await destroyWindowSafely();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-[400px] rounded-lg border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-800"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              未保存的更改
            </h3>
            {targetTab ? (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                是否保存对「
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {targetTab.title}
                </span>
                」的更改？如果不保存，您的更改将会丢失。
              </p>
            ) : dirtyTabs.length === 1 ? (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                退出前是否保存对「
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {dirtyTabs[0].title}
                </span>
                」的更改？如果不保存，您的更改将会丢失。
              </p>
            ) : (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                当前有{" "}
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {dirtyTabs.length}
                </span>{" "}
                个未保存文件（{dirtyTabs.map((t) => t.title).join("、")}
                ），是否在退出前保存更改？
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleCancel}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleDiscard}
            className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-400 dark:hover:bg-red-500/25"
          >
            不保存
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => {
              void handleSaveAndProceed();
            }}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {isSaving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
