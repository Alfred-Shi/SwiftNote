import {
  Compartment,
  EditorState,
  type Extension,
} from "@codemirror/state";
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  isolateHistory,
} from "@codemirror/commands";
import {
  bracketMatching,
  indentOnInput,
  indentUnit,
} from "@codemirror/language";
import { search } from "@codemirror/search";
import type {
  CursorPosition,
  EditorSettings,
  SerializedRichMark,
  SupportedLanguage,
  TabSizeOption,
} from "../types";
import { getLanguageExtension, isTextReadingLanguage } from "./languages";
import { orderedListExtension } from "./orderedList";
import {
  activeLineHighlightExtension,
  hasRichMarksChanged,
  redDotGutterExtension,
  richMarksExtension,
  selectionHighlightExtension,
  serializeRichMarks,
} from "./richMarks";
import {
  getEditorFontFamilyExtension,
  getFontSizeExtension,
  getThemeExtension,
} from "./themes";

/** 可热更新的 CodeMirror Compartment 集合 */
export interface EditorCompartments {
  language: Compartment;
  orderedList: Compartment;
  theme: Compartment;
  fontSize: Compartment;
  wordWrap: Compartment;
  tabSize: Compartment;
}

/** 创建一组供标签状态复用的 Compartment 实例 */
export function createCompartments(): EditorCompartments {
  return {
    language: new Compartment(),
    orderedList: new Compartment(),
    theme: new Compartment(),
    fontSize: new Compartment(),
    wordWrap: new Compartment(),
    tabSize: new Compartment(),
  };
}

/** 生成与语言绑定的语法高亮及阅读/代码字体组合扩展 */
export function getLanguageBundleExtension(
  language: SupportedLanguage,
): Extension {
  return [
    getLanguageExtension(language),
    getEditorFontFamilyExtension(language),
  ];
}

/** 仅在纯文本与 Markdown 模式下启用有序列表自动续号与重排 */
export function getOrderedListExtension(
  language: SupportedLanguage,
): Extension {
  return isTextReadingLanguage(language) ? orderedListExtension() : [];
}

/** 生成自动换行扩展 */
export function getWordWrapExtension(wordWrap: boolean): Extension {
  return wordWrap ? EditorView.lineWrapping : [];
}

/** 生成 Tab 缩进宽度扩展 */
export function getTabSizeExtension(tabSize: TabSizeOption): Extension {
  return [
    EditorState.tabSize.of(tabSize),
    indentUnit.of(" ".repeat(tabSize)),
  ];
}

/** 组装编辑器扩展的入参接口 */
interface BaseExtensionsOptions {
  compartments: EditorCompartments;
  language: SupportedLanguage;
  initialMarks?: SerializedRichMark[];
  settings: EditorSettings;
  onDocChange: (content: string) => void;
  onMarksChange?: (marks: SerializedRichMark[]) => void;
  onCursorChange: (cursor: CursorPosition) => void;
  onSearchSync?: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

/** 组装 CodeMirror 6 基础编辑扩展与动态配置槽位 */
export function createBaseExtensions(
  options: BaseExtensionsOptions,
): Extension[] {
  const {
    compartments,
    language,
    initialMarks,
    settings,
    onDocChange,
    onMarksChange,
    onCursorChange,
    onSearchSync,
    onZoomIn,
    onZoomOut,
  } = options;

  return [
    // 有序列表槽位需先于 defaultKeymap 注册，保证仅在纯文本/Markdown 下拦截 Enter 续号
    compartments.orderedList.of(getOrderedListExtension(language)),
    // 富文本标记：选中文本的加粗与字体颜色装饰（支持持久化初始化与历史撤销重做）
    richMarksExtension(initialMarks),
    // 选区文字反白：与深蓝选区底色形成高对比
    selectionHighlightExtension(),
    // 光标行高亮：有选区时自动跳过，避免遮罩选区底色
    activeLineHighlightExtension(),
    lineNumbers(),
    redDotGutterExtension(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    rectangularSelection(),
    crosshairCursor(),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),

    // 注册 @codemirror/search 状态与高亮装饰，隐藏默认原生面板由自定义浮层接管 UI
    search({
      createPanel: () => {
        const dom = document.createElement("div");
        dom.style.display = "none";
        return { dom };
      },
    }),

    // 确保通过 replaceAll 派发的全部替换操作独立成单次可完整撤销的历史记录
    EditorState.transactionExtender.of((tr) =>
      tr.isUserEvent("input.replace.all")
        ? { annotations: isolateHistory.of("full") }
        : null,
    ),

    // 可动态热更新的配置槽位
    compartments.language.of(getLanguageBundleExtension(language)),
    compartments.theme.of(getThemeExtension(settings.theme)),
    compartments.fontSize.of(getFontSizeExtension(settings.fontSize)),
    compartments.wordWrap.of(getWordWrapExtension(settings.wordWrap)),
    compartments.tabSize.of(getTabSizeExtension(settings.tabSize)),

    // 监听文档内容、富文本标记与光标位置变化
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onDocChange(update.state.doc.toString());
      }
      if (hasRichMarksChanged(update.startState, update.state)) {
        onMarksChange?.(serializeRichMarks(update.state));
      }
      if (update.selectionSet || update.docChanged) {
        const head = update.state.selection.main.head;
        const lineInfo = update.state.doc.lineAt(head);
        onCursorChange({
          line: lineInfo.number,
          col: head - lineInfo.from + 1,
        });
        onSearchSync?.();
      }
    }),

    // 支持 Ctrl + 鼠标滚轮放大缩小字号
    EditorView.domEventHandlers({
      wheel(event) {
        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          if (event.deltaY < 0) {
            onZoomIn();
          } else if (event.deltaY > 0) {
            onZoomOut();
          }
          return true;
        }
        return false;
      },
    }),
  ];
}
