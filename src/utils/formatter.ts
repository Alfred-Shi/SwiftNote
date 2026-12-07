import { isolateHistory } from "@codemirror/commands";
import type { Plugin } from "prettier";
import { formatWithCursor } from "prettier/standalone";
import { getActiveEditorView } from "../editor/editorInstance";
import { getLanguageMeta } from "../editor/languages";
import { useEditorStore } from "../store/useEditorStore";
import { useSettingsStore } from "../store/useSettingsStore";
import type { SupportedLanguage } from "../types";

/** 正在格式化标记，防止短时间重复并发触发 */
let isFormatting = false;

/** 解析语言对应的 Prettier parser 与按需加载的插件列表 */
async function resolvePrettierConfig(
  language: SupportedLanguage,
): Promise<{ parser: string; plugins: Plugin[] } | null> {
  switch (language) {
    case "json": {
      const [babel, estree] = await Promise.all([
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
      ]);
      return {
        parser: "json",
        plugins: [babel as unknown as Plugin, estree as unknown as Plugin],
      };
    }
    case "javascript": {
      const [babel, estree] = await Promise.all([
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
      ]);
      return {
        parser: "babel",
        plugins: [babel as unknown as Plugin, estree as unknown as Plugin],
      };
    }
    case "typescript": {
      const [ts, estree] = await Promise.all([
        import("prettier/plugins/typescript"),
        import("prettier/plugins/estree"),
      ]);
      return {
        parser: "typescript",
        plugins: [ts as unknown as Plugin, estree as unknown as Plugin],
      };
    }
    case "css": {
      const postcss = await import("prettier/plugins/postcss");
      return {
        parser: "css",
        plugins: [postcss as unknown as Plugin],
      };
    }
    case "html": {
      const [html, postcss, babel, estree] = await Promise.all([
        import("prettier/plugins/html"),
        import("prettier/plugins/postcss"),
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
      ]);
      return {
        parser: "html",
        plugins: [
          html as unknown as Plugin,
          postcss as unknown as Plugin,
          babel as unknown as Plugin,
          estree as unknown as Plugin,
        ],
      };
    }
    case "markdown": {
      const [md, babel, estree, ts, postcss, html] = await Promise.all([
        import("prettier/plugins/markdown"),
        import("prettier/plugins/babel"),
        import("prettier/plugins/estree"),
        import("prettier/plugins/typescript"),
        import("prettier/plugins/postcss"),
        import("prettier/plugins/html"),
      ]);
      return {
        parser: "markdown",
        plugins: [
          md as unknown as Plugin,
          babel as unknown as Plugin,
          estree as unknown as Plugin,
          ts as unknown as Plugin,
          postcss as unknown as Plugin,
          html as unknown as Plugin,
        ],
      };
    }
    case "yaml": {
      const yamlPlugin = await import("prettier/plugins/yaml");
      return {
        parser: "yaml",
        plugins: [yamlPlugin as unknown as Plugin],
      };
    }
    default:
      return null;
  }
}

/** 从 Prettier 语法报错中提取清晰简短的首行原因 */
function extractSyntaxErrorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return "文档存在语法错误";
  }
  return firstLine.length > 140 ? `${firstLine.slice(0, 140)}...` : firstLine;
}

/** 使用 Prettier Standalone 格式化当前激活文档 */
export async function formatActiveDocument(): Promise<void> {
  if (isFormatting) {
    return;
  }

  const editorStore = useEditorStore.getState();
  const activeTab = editorStore.tabs.find(
    (tab) => tab.id === editorStore.activeTabId,
  );
  const view = getActiveEditorView();

  if (!activeTab || !view) {
    return;
  }

  const meta = getLanguageMeta(activeTab.language);
  const prettierConfig = await resolvePrettierConfig(activeTab.language);
  if (!prettierConfig) {
    editorStore.pushToast(
      "warning",
      `当前语言（${meta.label}）暂不支持自动格式化，支持 JSON / JS / TS / HTML / CSS / Markdown / YAML`,
    );
    return;
  }

  const source = view.state.doc.toString();
  if (source.trim().length === 0) {
    editorStore.pushToast("info", "当前文档内容为空，无需格式化");
    return;
  }

  isFormatting = true;
  try {
    const tabWidth = useSettingsStore.getState().tabSize;
    const cursorOffset = view.state.selection.main.head;

    const result = await formatWithCursor(source, {
      parser: prettierConfig.parser,
      plugins: prettierConfig.plugins,
      tabWidth,
      useTabs: false,
      cursorOffset,
    });

    if (result.formatted === source) {
      useEditorStore.getState().pushToast("info", "当前文档已是规范格式");
      return;
    }

    const nextCursor = Math.min(
      Math.max(0, result.cursorOffset),
      result.formatted.length,
    );

    view.dispatch({
      changes: {
        from: 0,
        to: view.state.doc.length,
        insert: result.formatted,
      },
      selection: { anchor: nextCursor },
      annotations: isolateHistory.of("full"),
      userEvent: "format",
    });

    view.focus();
    useEditorStore.getState().pushToast("success", "文档格式化完成");
  } catch (err) {
    useEditorStore
      .getState()
      .pushToast("error", `格式化失败：${extractSyntaxErrorReason(err)}`);
  } finally {
    isFormatting = false;
  }
}
