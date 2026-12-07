import { useEffect } from "react";
import {
  closeEditorSearchPanel,
  navigateSearchMatch,
  openEditorSearchPanel,
} from "../editor/searchAdapter";
import { useEditorStore } from "../store/useEditorStore";
import { useSettingsStore } from "../store/useSettingsStore";
import { formatActiveDocument } from "../utils/formatter";
import { getActiveEditorView } from "../editor/editorInstance";
import { toggleBold } from "../editor/richMarks";
import {
  openFilesFromDialog,
  saveActiveTab,
  saveActiveTabAs,
} from "./useFileActions";

/** 注册全局编辑器快捷按键监听（捕获阶段优先拦截浏览器原生默认按键） */
export function useShortcuts() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const editorState = useEditorStore.getState();
      if (
        editorState.pendingCloseTabId !== null ||
        editorState.pendingWindowExit
      ) {
        return;
      }

      // Shift+Alt+F 一键格式化文档
      if (
        e.altKey &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.code === "KeyF" || e.key.toLowerCase() === "f")
      ) {
        e.preventDefault();
        void formatActiveDocument();
        return;
      }

      // 查找面板打开时处理全局 Esc 关闭与 F3 上下跳转
      if (editorState.search.isOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeEditorSearchPanel();
          return;
        }
        if (e.key === "F3") {
          e.preventDefault();
          navigateSearchMatch(e.shiftKey ? "prev" : "next");
          return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) {
        return;
      }

      const key = e.key.toLowerCase();

      // Ctrl+B 切换选中文本加粗
      if (key === "b" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        const view = getActiveEditorView();
        if (view) {
          toggleBold(view);
        }
        return;
      }

      // Ctrl+F 打开查找浮层
      if (key === "f" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        openEditorSearchPanel(false);
        return;
      }

      // Ctrl+H 打开查找与替换浮层
      if (key === "h" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        openEditorSearchPanel(true);
        return;
      }

      // Ctrl+N 新建空白标签页
      if (key === "n" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        editorState.createNewTab();
        return;
      }

      // Ctrl+O 打开本地文件
      if (key === "o" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void openFilesFromDialog();
        return;
      }

      // Ctrl+Shift+S 另存为
      if (key === "s" && e.shiftKey && !e.altKey) {
        e.preventDefault();
        void saveActiveTabAs();
        return;
      }

      // Ctrl+S 保存当前文件
      if (key === "s" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void saveActiveTab();
        return;
      }

      // Ctrl+W 关闭当前标签页
      if (key === "w" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        editorState.requestCloseTab(editorState.activeTabId);
        return;
      }

      // Ctrl+= / Ctrl++ 放大字号
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        useSettingsStore.getState().zoomIn();
        return;
      }

      // Ctrl+- 缩小字号
      if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        useSettingsStore.getState().zoomOut();
        return;
      }

      // Ctrl+0 重置字号
      if (e.key === "0") {
        e.preventDefault();
        useSettingsStore.getState().resetFontSize();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);
}
