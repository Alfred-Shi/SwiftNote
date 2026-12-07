import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import type { SupportedLanguage, ThemeMode } from "../types";
import { isTextReadingLanguage } from "./languages";

/** 亮色编辑器 UI 主题 */
const lightEditorTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "#ffffff",
      color: "#1e293b",
    },
    ".cm-content": {
      caretColor: "#2563eb",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "#2563eb",
      borderLeftWidth: "2px",
    },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      {
        backgroundColor: "#2563eb",
      },
    ".cm-selection-text, .cm-selection-text *": {
      color: "#ffffff !important",
    },
    ".cm-gutters": {
      backgroundColor: "#f8fafc",
      color: "#94a3b8",
      borderRight: "1px solid #e2e8f0",
      minWidth: "46px",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "#e2e8f0",
      color: "#334155",
      fontWeight: "600",
    },
    ".cm-activeLineCustom": {
      backgroundColor: "rgba(241, 245, 249, 0.85)",
    },
    "&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket": {
      backgroundColor: "rgba(37, 99, 235, 0.16)",
      outline: "1px solid rgba(37, 99, 235, 0.45)",
    },
    ".cm-searchMatch": {
      backgroundColor: "rgba(250, 204, 21, 0.35)",
      outline: "1px solid rgba(202, 138, 4, 0.45)",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: "rgba(249, 115, 22, 0.45)",
      outline: "1px solid #ea580c",
    },
  },
  { dark: false },
);

/** 亮色语法高亮配色（覆盖多语言语法节点） */
const lightHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.controlKeyword, tags.moduleKeyword],
    color: "#af00db",
    fontWeight: "500",
  },
  {
    tag: [
      tags.keyword,
      tags.definitionKeyword,
      tags.modifier,
      tags.operatorKeyword,
    ],
    color: "#1d4ed8",
    fontWeight: "500",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.definition(tags.variableName)),
      tags.function(tags.propertyName),
      tags.standard(tags.variableName),
      tags.labelName,
    ],
    color: "#795e26",
    fontWeight: "500",
  },
  {
    tag: [
      tags.typeName,
      tags.className,
      tags.definition(tags.typeName),
      tags.definition(tags.className),
      tags.namespace,
    ],
    color: "#0f766e",
  },
  {
    tag: [
      tags.annotation,
      tags.meta,
      tags.processingInstruction,
      tags.macroName,
    ],
    color: "#b45309",
  },
  { tag: tags.tagName, color: "#be123c" },
  { tag: tags.attributeName, color: "#c2410c" },
  { tag: tags.angleBracket, color: "#64748b" },
  {
    tag: [tags.propertyName, tags.definition(tags.propertyName)],
    color: "#0369a1",
  },
  {
    tag: [
      tags.string,
      tags.docString,
      tags.character,
      tags.attributeValue,
      tags.inserted,
    ],
    color: "#15803d",
  },
  { tag: [tags.escape, tags.regexp], color: "#be185d" },
  { tag: [tags.number, tags.integer, tags.float, tags.unit], color: "#098658" },
  {
    tag: [
      tags.bool,
      tags.null,
      tags.atom,
      tags.self,
      tags.constant(tags.name),
      tags.special(tags.variableName),
    ],
    color: "#dc2626",
  },
  {
    tag: [
      tags.operator,
      tags.compareOperator,
      tags.arithmeticOperator,
      tags.logicOperator,
      tags.definitionOperator,
      tags.typeOperator,
    ],
    color: "#0284c7",
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "#64748b",
    fontStyle: "italic",
  },
  { tag: [tags.name, tags.deleted], color: "#1e293b" },
  { tag: tags.separator, color: "#475569" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "#2563eb", textDecoration: "underline" },
  { tag: tags.heading, fontWeight: "bold", color: "#1d4ed8" },
  { tag: tags.color, color: "#c2410c" },
  { tag: tags.invalid, color: "#dc2626", textDecoration: "underline wavy" },
]);

/** 暗色编辑器 UI 主题 */
const darkEditorTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "#0f172a",
      color: "#e2e8f0",
    },
    ".cm-content": {
      caretColor: "#60a5fa",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "#60a5fa",
      borderLeftWidth: "2px",
    },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      {
        backgroundColor: "#1e40af",
      },
    ".cm-selection-text, .cm-selection-text *": {
      color: "#ffffff !important",
    },
    ".cm-gutters": {
      backgroundColor: "#0b1120",
      color: "#475569",
      borderRight: "1px solid #1e293b",
      minWidth: "46px",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "#1e293b",
      color: "#cbd5e1",
      fontWeight: "600",
    },
    ".cm-activeLineCustom": {
      backgroundColor: "rgba(30, 41, 59, 0.65)",
    },
    "&.cm-focused .cm-matchingBracket, &.cm-focused .cm-nonmatchingBracket": {
      backgroundColor: "rgba(96, 165, 250, 0.22)",
      outline: "1px solid rgba(96, 165, 250, 0.5)",
    },
    ".cm-searchMatch": {
      backgroundColor: "rgba(234, 179, 8, 0.28)",
      outline: "1px solid rgba(250, 204, 21, 0.5)",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: "rgba(249, 115, 22, 0.55)",
      outline: "1px solid #fb923c",
    },
  },
  { dark: true },
);

/** 暗色语法高亮配色（覆盖多语言语法节点） */
const darkHighlightStyle = HighlightStyle.define([
  {
    tag: [tags.controlKeyword, tags.moduleKeyword],
    color: "#c084fc",
    fontWeight: "500",
  },
  {
    tag: [
      tags.keyword,
      tags.definitionKeyword,
      tags.modifier,
      tags.operatorKeyword,
    ],
    color: "#818cf8",
    fontWeight: "500",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.definition(tags.variableName)),
      tags.function(tags.propertyName),
      tags.standard(tags.variableName),
      tags.labelName,
    ],
    color: "#60a5fa",
    fontWeight: "500",
  },
  {
    tag: [
      tags.typeName,
      tags.className,
      tags.definition(tags.typeName),
      tags.definition(tags.className),
      tags.namespace,
    ],
    color: "#2dd4bf",
  },
  {
    tag: [
      tags.annotation,
      tags.meta,
      tags.processingInstruction,
      tags.macroName,
    ],
    color: "#fbbf24",
  },
  { tag: tags.tagName, color: "#fb7185" },
  { tag: tags.attributeName, color: "#fbbf24" },
  { tag: tags.angleBracket, color: "#94a3b8" },
  {
    tag: [tags.propertyName, tags.definition(tags.propertyName)],
    color: "#7dd3fc",
  },
  {
    tag: [
      tags.string,
      tags.docString,
      tags.character,
      tags.attributeValue,
      tags.inserted,
    ],
    color: "#4ade80",
  },
  { tag: [tags.escape, tags.regexp], color: "#f472b6" },
  { tag: [tags.number, tags.integer, tags.float, tags.unit], color: "#fb923c" },
  {
    tag: [
      tags.bool,
      tags.null,
      tags.atom,
      tags.self,
      tags.constant(tags.name),
      tags.special(tags.variableName),
    ],
    color: "#f87171",
  },
  {
    tag: [
      tags.operator,
      tags.compareOperator,
      tags.arithmeticOperator,
      tags.logicOperator,
      tags.definitionOperator,
      tags.typeOperator,
    ],
    color: "#38bdf8",
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
    color: "#64748b",
    fontStyle: "italic",
  },
  { tag: [tags.name, tags.deleted], color: "#e2e8f0" },
  { tag: tags.separator, color: "#cbd5e1" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "#60a5fa", textDecoration: "underline" },
  { tag: tags.heading, fontWeight: "bold", color: "#93c5fd" },
  { tag: tags.color, color: "#fb923c" },
  { tag: tags.invalid, color: "#f87171", textDecoration: "underline wavy" },
]);

/** 获取对应明暗主题组合扩展 */
export function getThemeExtension(theme: ThemeMode): Extension {
  return theme === "dark"
    ? [darkEditorTheme, syntaxHighlighting(darkHighlightStyle)]
    : [lightEditorTheme, syntaxHighlighting(lightHighlightStyle)];
}

/** 生成动态字号样式扩展 */
export function getFontSizeExtension(fontSize: number): Extension {
  return EditorView.theme({
    "&": {
      fontSize: `${fontSize}px`,
    },
    ".cm-content": {
      lineHeight: "1.6",
    },
    ".cm-gutters": {
      fontSize: `${fontSize}px`,
      lineHeight: "1.6",
    },
  });
}

/** 根据语言类型切换阅读字体与字符左右间距（纯文本/Markdown 使用微软雅黑，代码语言使用等宽字体） */
export function getEditorFontFamilyExtension(
  language: SupportedLanguage,
): Extension {
  const isReading = isTextReadingLanguage(language);
  const fontFamily = isReading
    ? '"Microsoft YaHei UI", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif'
    : '"JetBrains Mono", "Cascadia Code", Consolas, "Courier New", monospace';
  const letterSpacing = isReading ? "1.5px" : "0.8px";

  return EditorView.theme({
    ".cm-scroller": {
      fontFamily,
    },
    ".cm-content, .cm-line": {
      letterSpacing,
    },
  });
}
