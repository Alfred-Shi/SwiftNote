import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { go } from "@codemirror/lang-go";
import { html } from "@codemirror/lang-html";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { php } from "@codemirror/lang-php";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import { StreamLanguage } from "@codemirror/language";
import { csharp, kotlin } from "@codemirror/legacy-modes/mode/clike";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import type { Extension } from "@codemirror/state";
import type { LanguageMeta, SupportedLanguage } from "../types";

/** 内置支持的 21 种语言列表与扩展名映射 */
export const LANGUAGE_LIST: readonly LanguageMeta[] = [
  {
    id: "plaintext",
    label: "Plain Text",
    extensions: ["txt", "log"],
    formattable: false,
  },
  {
    id: "json",
    label: "JSON",
    extensions: ["json", "jsonc"],
    formattable: true,
  },
  {
    id: "javascript",
    label: "JavaScript",
    extensions: ["js", "jsx", "mjs", "cjs"],
    formattable: true,
  },
  {
    id: "typescript",
    label: "TypeScript",
    extensions: ["ts", "tsx", "mts", "cts"],
    formattable: true,
  },
  {
    id: "java",
    label: "Java",
    extensions: ["java", "gradle"],
    formattable: false,
  },
  {
    id: "python",
    label: "Python",
    extensions: ["py", "pyw", "pyi"],
    formattable: false,
  },
  {
    id: "sql",
    label: "SQL",
    extensions: ["sql", "ddl", "dml"],
    formattable: false,
  },
  {
    id: "yaml",
    label: "YAML",
    extensions: ["yml", "yaml"],
    formattable: true,
  },
  {
    id: "html",
    label: "HTML",
    extensions: ["html", "htm", "xhtml", "vue"],
    formattable: true,
  },
  {
    id: "xml",
    label: "XML",
    extensions: [
      "xml",
      "svg",
      "pom",
      "xsd",
      "xsl",
      "xslt",
      "plist",
      "csproj",
      "vcxproj",
      "wxs",
    ],
    formattable: false,
  },
  {
    id: "css",
    label: "CSS",
    extensions: ["css", "scss", "less"],
    formattable: true,
  },
  {
    id: "markdown",
    label: "Markdown",
    extensions: ["md", "markdown", "mdx"],
    formattable: true,
  },
  {
    id: "cpp",
    label: "C / C++",
    extensions: ["c", "h", "cpp", "hpp", "cc", "cxx", "hxx"],
    formattable: false,
  },
  {
    id: "csharp",
    label: "C#",
    extensions: ["cs"],
    formattable: false,
  },
  {
    id: "kotlin",
    label: "Kotlin",
    extensions: ["kt", "kts"],
    formattable: false,
  },
  {
    id: "go",
    label: "Go",
    extensions: ["go"],
    formattable: false,
  },
  {
    id: "rust",
    label: "Rust",
    extensions: ["rs"],
    formattable: false,
  },
  {
    id: "php",
    label: "PHP",
    extensions: ["php", "phtml"],
    formattable: false,
  },
  {
    id: "shell",
    label: "Shell / Bash",
    extensions: ["sh", "bash", "zsh"],
    formattable: false,
  },
  {
    id: "powershell",
    label: "PowerShell",
    extensions: ["ps1", "psm1", "psd1"],
    formattable: false,
  },
  {
    id: "toml",
    label: "TOML / INI",
    extensions: ["toml", "ini", "properties", "conf", "cfg", "env"],
    formattable: false,
  },
];

/** 获取指定语言的元信息 */
export function getLanguageMeta(id: SupportedLanguage): LanguageMeta {
  return LANGUAGE_LIST.find((item) => item.id === id) ?? LANGUAGE_LIST[0];
}

/** 判断是否为以中文/文档阅读为主的纯文本或 Markdown 模式 */
export function isTextReadingLanguage(id: SupportedLanguage): boolean {
  return id === "plaintext" || id === "markdown";
}

/** 根据文件名后缀自动识别语法高亮语言 */
export function detectLanguageByFileName(fileName: string): SupportedLanguage {
  const lower = fileName.trim().toLowerCase();
  const dotIndex = lower.lastIndexOf(".");
  if (dotIndex === -1 || dotIndex === lower.length - 1) {
    return "plaintext";
  }
  const ext = lower.slice(dotIndex + 1);
  const matched = LANGUAGE_LIST.find((item) => item.extensions.includes(ext));
  return matched ? matched.id : "plaintext";
}

/** 根据语言标识返回对应的 CodeMirror 6 语法扩展 */
export function getLanguageExtension(id: SupportedLanguage): Extension {
  switch (id) {
    case "json":
      return json();
    case "javascript":
      return javascript({ jsx: true });
    case "typescript":
      return javascript({ typescript: true, jsx: true });
    case "java":
      return java();
    case "python":
      return python();
    case "sql":
      return sql();
    case "yaml":
      return yaml();
    case "html":
      return html();
    case "xml":
      return xml();
    case "css":
      return css();
    case "markdown":
      return markdown();
    case "cpp":
      return cpp();
    case "csharp":
      return StreamLanguage.define(csharp);
    case "kotlin":
      return StreamLanguage.define(kotlin);
    case "go":
      return go();
    case "rust":
      return rust();
    case "php":
      return php();
    case "shell":
      return StreamLanguage.define(shell);
    case "powershell":
      return StreamLanguage.define(powerShell);
    case "toml":
      return StreamLanguage.define(toml);
    case "plaintext":
    default:
      return [];
  }
}
