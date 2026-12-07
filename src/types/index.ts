/** 支持的语法高亮语言标识 */
export type SupportedLanguage =
  | "plaintext"
  | "json"
  | "javascript"
  | "typescript"
  | "java"
  | "python"
  | "sql"
  | "yaml"
  | "html"
  | "xml"
  | "css"
  | "markdown"
  | "cpp"
  | "csharp"
  | "kotlin"
  | "go"
  | "rust"
  | "php"
  | "shell"
  | "powershell"
  | "toml";

/** 语言元数据描述 */
export interface LanguageMeta {
  id: SupportedLanguage;
  label: string;
  extensions: readonly string[];
  formattable: boolean;
}

/** 文件编码类型 */
export type FileEncoding = "UTF-8";

/** 换行符格式 */
export type LineEnding = "LF" | "CRLF";

/** 界面与编辑器主题模式 */
export type ThemeMode = "light" | "dark";

/** 应用启动时的主题默认模式：默认亮色启动 / 记住上次关闭前主题 */
export type ThemeStartupMode = "always-light" | "remember";

/** Tab 缩进宽度选项 */
export type TabSizeOption = 2 | 4;

/** 光标位置（行与列均从 1 开始计数） */
export interface CursorPosition {
  line: number;
  col: number;
}

/** 富文本与行级标记类型（加粗 / 字体颜色 / 左侧重要红点） */
export type MarkKind = "bold" | "color" | "dot";

/** 可持久化的富文本标记区间 */
export interface SerializedRichMark {
  from: number;
  to: number;
  kind: MarkKind;
  color?: string;
}

/** 单个标签页文档核心模型 */
export interface TabDocument {
  /** 标签唯一标识 */
  id: string;
  /** 显示标题（如 Untitled-1 或文件名） */
  title: string;
  /** 本地文件绝对路径，未落盘新建文件为 null */
  filePath: string | null;
  /** 当前编辑器内文本内容 */
  content: string;
  /** 最近一次保存或打开时的基准内容 */
  savedContent: string;
  /** 当前文档关联的富文本标记列表 */
  marks: SerializedRichMark[];
  /** 最近一次保存或打开时的基准富文本标记列表 */
  savedMarks: SerializedRichMark[];
  /** 是否存在未保存更改 */
  isDirty: boolean;
  /** 当前语法高亮模式 */
  language: SupportedLanguage;
  /** 文件编码（默认 UTF-8） */
  encoding: FileEncoding;
  /** 换行符格式 */
  lineEnding: LineEnding;
  /** 当前光标位置 */
  cursor: CursorPosition;
}

/** 外观与排版配置模型（持久化至本地配置文件） */
export interface EditorSettings {
  /** 字号大小（10 - 32，默认 14） */
  fontSize: number;
  /** 是否开启自动换行 */
  wordWrap: boolean;
  /** Tab 缩进空格数（2 或 4） */
  tabSize: TabSizeOption;
  /** 界面与编辑器主题 */
  theme: ThemeMode;
  /** 启动时主题默认模式（always-light：默认亮色；remember：记住上次设置） */
  themeStartupMode: ThemeStartupMode;
}

/** 查找模式：普通匹配 / 扩展转义 (\n, \t) / 正则表达式 */
export type SearchMode = "normal" | "extended" | "regex";

/** 查找与替换面板状态 */
export interface SearchState {
  isOpen: boolean;
  showReplace: boolean;
  query: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  wrapAround: boolean;
  searchMode: SearchMode;
  currentMatch: number;
  totalMatches: number;
  regexError: string | null;
}

/** 底部非阻塞提示消息类型 */
export type ToastType = "info" | "success" | "warning" | "error";

/** 底部非阻塞提示消息体 */
export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
}

/** Rust 后端读取文件返回结构 */
export interface FileReadPayload {
  filePath: string;
  fileName: string;
  content: string;
  encoding: FileEncoding;
  lineEnding: LineEnding;
}

/** Rust 后端写入文件返回结构 */
export interface FileWriteResult {
  filePath: string;
  fileName: string;
}
