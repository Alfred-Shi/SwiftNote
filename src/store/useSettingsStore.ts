import { create } from "zustand";
import type {
  EditorSettings,
  TabSizeOption,
  ThemeMode,
  ThemeStartupMode,
} from "../types";
import {
  readLocalCachedSettings,
  writeLocalCachedSettings,
} from "../utils/tauriBridge";

/** 编辑器字号边界与默认值 */
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 32;
export const DEFAULT_FONT_SIZE = 14;

/** 将字号限制在合法区间内并取整 */
function clampFontSize(size: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
}

/** 清洗并规范化配置项，应用首次启动默认使用亮色主题 */
function sanitizeSettings(
  raw: Partial<EditorSettings> | null | undefined,
  applyStartupRule: boolean,
): EditorSettings {
  const themeStartupMode: ThemeStartupMode =
    raw?.themeStartupMode === "always-light" ? "always-light" : "remember";

  const persistedTheme: ThemeMode = raw?.theme === "dark" ? "dark" : "light";
  const theme: ThemeMode =
    applyStartupRule && themeStartupMode === "always-light"
      ? "light"
      : persistedTheme;

  return {
    fontSize:
      typeof raw?.fontSize === "number" && Number.isFinite(raw.fontSize)
        ? clampFontSize(raw.fontSize)
        : DEFAULT_FONT_SIZE,
    wordWrap: typeof raw?.wordWrap === "boolean" ? raw.wordWrap : true,
    tabSize: raw?.tabSize === 2 ? 2 : 4,
    theme,
    themeStartupMode,
  };
}

/** 提取纯 EditorSettings 数据对象（剥离 Zustand action 方法） */
function pickSettings(state: EditorSettings): EditorSettings {
  return {
    fontSize: state.fontSize,
    wordWrap: state.wordWrap,
    tabSize: state.tabSize,
    theme: state.theme,
    themeStartupMode: state.themeStartupMode,
  };
}

/** 设置状态仓库接口 */
interface SettingsStore extends EditorSettings {
  setFontSize: (size: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetFontSize: () => void;
  toggleWordWrap: () => void;
  setTabSize: (size: TabSizeOption) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setThemeStartupMode: (mode: ThemeStartupMode) => void;
  hydrateSettings: (settings: Partial<EditorSettings>) => void;
}

const initialSettings = sanitizeSettings(readLocalCachedSettings(), true);

export const useSettingsStore = create<SettingsStore>((set) => {
  const updateAndCache = (
    updater: (state: SettingsStore) => Partial<EditorSettings>,
  ) =>
    set((state) => {
      const patch = updater(state);
      const next = { ...pickSettings(state), ...patch };
      writeLocalCachedSettings(next);
      return patch;
    });

  return {
    ...initialSettings,

    setFontSize: (size) =>
      updateAndCache(() => ({
        fontSize: clampFontSize(size),
      })),

    zoomIn: () =>
      updateAndCache((state) => ({
        fontSize: clampFontSize(state.fontSize + 1),
      })),

    zoomOut: () =>
      updateAndCache((state) => ({
        fontSize: clampFontSize(state.fontSize - 1),
      })),

    resetFontSize: () =>
      updateAndCache(() => ({
        fontSize: DEFAULT_FONT_SIZE,
      })),

    toggleWordWrap: () =>
      updateAndCache((state) => ({
        wordWrap: !state.wordWrap,
      })),

    setTabSize: (tabSize) =>
      updateAndCache(() => ({
        tabSize,
      })),

    setTheme: (theme) =>
      updateAndCache(() => ({
        theme,
      })),

    toggleTheme: () =>
      updateAndCache((state) => ({
        theme: state.theme === "dark" ? "light" : "dark",
      })),

    setThemeStartupMode: (themeStartupMode) =>
      updateAndCache(() => ({
        themeStartupMode,
      })),

    hydrateSettings: (settings) =>
      set(() => {
        const next = sanitizeSettings(settings, true);
        writeLocalCachedSettings(next);
        return next;
      }),
  };
});
