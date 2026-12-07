import { useEffect, useRef, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEditorStore } from "../store/useEditorStore";
import { useSettingsStore } from "../store/useSettingsStore";
import {
  getLaunchFilePaths,
  isTauriRuntime,
  listenOpenFileRequest,
  loadAppSettings,
  saveAppSettings,
} from "../utils/tauriBridge";
import { openFileByPath } from "./useFileActions";

let launchFilesInitPromise: Promise<void> | null = null;

/** 启动阶段仅执行一次：读取系统命令行传入的文件路径并在标签页中打开 */
function openLaunchFilesOnce(): Promise<void> {
  if (!launchFilesInitPromise) {
    launchFilesInitPromise = (async () => {
      const paths = await getLaunchFilePaths();
      for (const filePath of paths) {
        await openFileByPath(filePath);
      }
    })();
  }
  return launchFilesInitPromise;
}

/** 监听本地文件拖拽打开、启动参数文件打开与主窗口关闭未保存拦截 */
export function useWindowDragDrop() {
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // 先完成事件监听注册，再一次性拉取启动队列中的文件路径，彻底避免早到事件丢失与 StrictMode 重复执行
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }

    let cancelled = false;
    let unlisten: (() => void) | null = null;

    void listenOpenFileRequest(async (paths) => {
      for (const filePath of paths) {
        await openFileByPath(filePath);
      }
    })
      .then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlisten = fn;
        void openLaunchFilesOnce();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlisten) {
        unlisten();
      }
    };
  }, []);

  // 注册 Tauri 原生文件拖拽打开事件
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }

    let cancelled = false;
    let unlisten: (() => void) | null = null;

    void getCurrentWebviewWindow()
      .onDragDropEvent(async (event) => {
        if (event.payload.type === "enter") {
          setIsDraggingOver(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingOver(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingOver(false);
          for (const path of event.payload.paths) {
            await openFileByPath(path);
          }
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlisten) {
        unlisten();
      }
    };
  }, []);

  // 注册窗口关闭请求拦截，存在未保存标签时弹出确认框
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }

    let cancelled = false;
    let unlisten: (() => void) | null = null;

    void getCurrentWindow()
      .onCloseRequested((event) => {
        const state = useEditorStore.getState();
        const firstDirty = state.tabs.find((tab) => tab.isDirty);
        if (firstDirty) {
          event.preventDefault();
          state.setActiveTab(firstDirty.id);
          state.setPendingWindowExit(true);
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlisten) {
        unlisten();
      }
    };
  }, []);

  return { isDraggingOver };
}

/** 启动时恢复本地配置并在变更时自动持久化 */
export function useSettingsPersistence() {
  const hydratedRef = useRef(false);

  const fontSize = useSettingsStore((state) => state.fontSize);
  const wordWrap = useSettingsStore((state) => state.wordWrap);
  const tabSize = useSettingsStore((state) => state.tabSize);
  const theme = useSettingsStore((state) => state.theme);
  const themeStartupMode = useSettingsStore((state) => state.themeStartupMode);

  const prevNonFontRef = useRef({
    wordWrap,
    tabSize,
    theme,
    themeStartupMode,
  });

  // 启动时从本地配置文件加载并恢复设置
  useEffect(() => {
    let cancelled = false;

    void loadAppSettings()
      .then((loaded) => {
        if (!cancelled && loaded) {
          useSettingsStore.getState().hydrateSettings(loaded);
          const synced = useSettingsStore.getState();
          prevNonFontRef.current = {
            wordWrap: synced.wordWrap,
            tabSize: synced.tabSize,
            theme: synced.theme,
            themeStartupMode: synced.themeStartupMode,
          };
        }
      })
      .finally(() => {
        if (!cancelled) {
          hydratedRef.current = true;
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 主题、启动模式或开关变化立即写盘防丢失；字号连续拖动做 200ms 防抖
  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }

    const payload = {
      fontSize,
      wordWrap,
      tabSize,
      theme,
      themeStartupMode,
    };

    const prev = prevNonFontRef.current;
    const isDiscreteOptionChanged =
      prev.wordWrap !== wordWrap ||
      prev.tabSize !== tabSize ||
      prev.theme !== theme ||
      prev.themeStartupMode !== themeStartupMode;

    prevNonFontRef.current = {
      wordWrap,
      tabSize,
      theme,
      themeStartupMode,
    };

    if (isDiscreteOptionChanged) {
      void saveAppSettings(payload).catch(() => {});
      return;
    }

    const timer = window.setTimeout(() => {
      void saveAppSettings(payload).catch(() => {});
    }, 200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [fontSize, wordWrap, tabSize, theme, themeStartupMode]);
}
