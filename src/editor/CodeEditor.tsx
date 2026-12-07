import { useEffect, useRef } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEditorStore } from "../store/useEditorStore";
import { useSettingsStore } from "../store/useSettingsStore";
import { setActiveEditorView } from "./editorInstance";
import {
  createBaseExtensions,
  createCompartments,
  getLanguageBundleExtension,
  getOrderedListExtension,
  getTabSizeExtension,
  getWordWrapExtension,
  type EditorCompartments,
} from "./extensions";
import { syncSearchToEditor } from "./searchAdapter";
import { getFontSizeExtension, getThemeExtension } from "./themes";
import type {
  CursorPosition,
  SerializedRichMark,
  SupportedLanguage,
} from "../types";

/** 从 EditorState 计算当前主光标行列 */
function getCursorFromState(state: EditorState): CursorPosition {
  const head = state.selection.main.head;
  const lineInfo = state.doc.lineAt(head);
  return {
    line: lineInfo.number,
    col: head - lineInfo.from + 1,
  };
}

/** CodeMirror 6 主编辑器容器组件（支持多标签状态缓存与热更新配置） */
export function CodeEditor() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const compartmentsRef = useRef<EditorCompartments | null>(null);
  const stateCacheRef = useRef<Map<string, EditorState>>(new Map());
  const prevTabIdRef = useRef<string | null>(null);
  const isSwitchingRef = useRef<boolean>(false);

  const tabs = useEditorStore((state) => state.tabs);
  const activeTabId = useEditorStore((state) => state.activeTabId);
  const updateTabContent = useEditorStore((state) => state.updateTabContent);
  const updateTabMarks = useEditorStore((state) => state.updateTabMarks);
  const updateTabCursor = useEditorStore((state) => state.updateTabCursor);

  const fontSize = useSettingsStore((state) => state.fontSize);
  const wordWrap = useSettingsStore((state) => state.wordWrap);
  const tabSize = useSettingsStore((state) => state.tabSize);
  const theme = useSettingsStore((state) => state.theme);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const activeTabIdRef = useRef<string>(activeTabId);
  activeTabIdRef.current = activeTabId;

  /** 构建绑定了当前全局配置与回调的新 EditorState */
  const buildEditorState = (
    doc: string,
    language: SupportedLanguage,
    initialMarks: SerializedRichMark[],
  ): EditorState => {
    if (!compartmentsRef.current) {
      compartmentsRef.current = createCompartments();
    }
    const settingsSnapshot = useSettingsStore.getState();

    return EditorState.create({
      doc,
      extensions: createBaseExtensions({
        compartments: compartmentsRef.current,
        language,
        initialMarks,
        settings: {
          fontSize: settingsSnapshot.fontSize,
          wordWrap: settingsSnapshot.wordWrap,
          tabSize: settingsSnapshot.tabSize,
          theme: settingsSnapshot.theme,
          themeStartupMode: settingsSnapshot.themeStartupMode,
        },
        onDocChange: (content) => {
          if (isSwitchingRef.current) {
            return;
          }
          updateTabContent(activeTabIdRef.current, content);
        },
        onMarksChange: (marks) => {
          if (isSwitchingRef.current) {
            return;
          }
          updateTabMarks(activeTabIdRef.current, marks);
        },
        onCursorChange: (cursor) => {
          if (isSwitchingRef.current) {
            return;
          }
          updateTabCursor(activeTabIdRef.current, cursor);
        },
        onSearchSync: () => {
          if (isSwitchingRef.current) {
            return;
          }
          if (useEditorStore.getState().search.isOpen) {
            syncSearchToEditor({ autoSelectNearest: false });
          }
        },
        onZoomIn: () => useSettingsStore.getState().zoomIn(),
        onZoomOut: () => useSettingsStore.getState().zoomOut(),
      }),
    });
  };

  // 初始化挂载编辑器视图
  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const initialTab =
      useEditorStore
        .getState()
        .tabs.find((t) => t.id === useEditorStore.getState().activeTabId) ??
      useEditorStore.getState().tabs[0];

    const initialState = buildEditorState(
      initialTab.content,
      initialTab.language,
      initialTab.marks,
    );
    stateCacheRef.current.set(initialTab.id, initialState);
    prevTabIdRef.current = initialTab.id;

    const view = new EditorView({
      state: initialState,
      parent: containerRef.current,
    });

    viewRef.current = view;
    setActiveEditorView(view);
    view.focus();

    return () => {
      setActiveEditorView(null);
      view.destroy();
      viewRef.current = null;
      stateCacheRef.current.clear();
    };
    // 仅在组件首次挂载与卸载时执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 清理已关闭标签对应的 EditorState 缓存，防止内存泄漏
  useEffect(() => {
    const validIds = new Set(tabs.map((t) => t.id));
    for (const cachedId of stateCacheRef.current.keys()) {
      if (!validIds.has(cachedId)) {
        stateCacheRef.current.delete(cachedId);
      }
    }
  }, [tabs]);

  // 切换激活标签时保存旧状态并恢复或创建目标标签状态
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments || !activeTab) {
      return;
    }

    const prevId = prevTabIdRef.current;
    if (prevId === activeTab.id) {
      return;
    }

    const currentTabs = useEditorStore.getState().tabs;
    if (prevId && currentTabs.some((t) => t.id === prevId)) {
      stateCacheRef.current.set(prevId, view.state);
    }

    const cached = stateCacheRef.current.get(activeTab.id);
    const nextState =
      cached && cached.doc.toString() === activeTab.content
        ? cached
        : buildEditorState(
            activeTab.content,
            activeTab.language,
            activeTab.marks,
          );

    const settingsSnapshot = useSettingsStore.getState();

    isSwitchingRef.current = true;
    try {
      view.setState(nextState);
      // 同步最新的语言、有序列表、字体与全局排版外观设置到当前切入的标签状态
      view.dispatch({
        effects: [
          compartments.language.reconfigure(
            getLanguageBundleExtension(activeTab.language),
          ),
          compartments.orderedList.reconfigure(
            getOrderedListExtension(activeTab.language),
          ),
          compartments.theme.reconfigure(
            getThemeExtension(settingsSnapshot.theme),
          ),
          compartments.fontSize.reconfigure(
            getFontSizeExtension(settingsSnapshot.fontSize),
          ),
          compartments.wordWrap.reconfigure(
            getWordWrapExtension(settingsSnapshot.wordWrap),
          ),
          compartments.tabSize.reconfigure(
            getTabSizeExtension(settingsSnapshot.tabSize),
          ),
        ],
      });
    } finally {
      isSwitchingRef.current = false;
    }

    prevTabIdRef.current = activeTab.id;
    stateCacheRef.current.set(activeTab.id, view.state);
    updateTabCursor(activeTab.id, getCursorFromState(view.state));
    syncSearchToEditor({ autoSelectNearest: false });
    view.focus();
    // 依赖 activeTabId 触发切换
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId]);

  // 同步外部直接修改 store 中文档内容的情况（例如格式化或外部覆盖）
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTab) {
      return;
    }
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== activeTab.content) {
      isSwitchingRef.current = true;
      try {
        view.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: activeTab.content,
          },
        });
      } finally {
        isSwitchingRef.current = false;
      }
    }
  }, [activeTab?.content, activeTabId]);

  // 动态更新当前标签语言模式、字体与有序列表能力
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments || !activeTab) {
      return;
    }
    view.dispatch({
      effects: [
        compartments.language.reconfigure(
          getLanguageBundleExtension(activeTab.language),
        ),
        compartments.orderedList.reconfigure(
          getOrderedListExtension(activeTab.language),
        ),
      ],
    });
  }, [activeTab?.language]);

  // 动态更新明暗主题
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments) {
      return;
    }
    view.dispatch({
      effects: compartments.theme.reconfigure(getThemeExtension(theme)),
    });
  }, [theme]);

  // 动态更新字号大小
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments) {
      return;
    }
    view.dispatch({
      effects: compartments.fontSize.reconfigure(
        getFontSizeExtension(fontSize),
      ),
    });
  }, [fontSize]);

  // 动态更新自动换行
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments) {
      return;
    }
    view.dispatch({
      effects: compartments.wordWrap.reconfigure(
        getWordWrapExtension(wordWrap),
      ),
    });
  }, [wordWrap]);

  // 动态更新 Tab 缩进宽度
  useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments) {
      return;
    }
    view.dispatch({
      effects: compartments.tabSize.reconfigure(getTabSizeExtension(tabSize)),
    });
  }, [tabSize]);

  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-hidden bg-white dark:bg-slate-900"
    />
  );
}
