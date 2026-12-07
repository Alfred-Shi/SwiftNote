import type { EditorView } from "@codemirror/view";

/** 全局当前激活的 CodeMirror EditorView 实例引用 */
let currentView: EditorView | null = null;

/** 注册或清除当前激活的编辑器视图实例 */
export function setActiveEditorView(view: EditorView | null): void {
  currentView = view;
}

/** 获取当前激活的编辑器视图实例（供工具栏撤销/重做与查找替换调用） */
export function getActiveEditorView(): EditorView | null {
  return currentView;
}
