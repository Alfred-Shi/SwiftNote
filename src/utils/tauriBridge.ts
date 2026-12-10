import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save, type DialogFilter } from "@tauri-apps/plugin-dialog";
import { getLanguageMeta, LANGUAGE_LIST } from "../editor/languages";
import type {
  EditorSettings,
  FileReadPayload,
  FileWriteResult,
  LineEnding,
  SerializedRichMark,
  SupportedLanguage,
} from "../types";

const LOCAL_SETTINGS_KEY = "swiftnote_settings";
const LOCAL_MARKS_KEY = "swiftnote_rich_marks";

/** 各语言独立的对话框格式过滤器（将纯文本拆出默认 .txt 与 .log 独立项） */
const INDIVIDUAL_LANGUAGE_FILTERS: DialogFilter[] = [
  { name: "纯文本", extensions: ["txt"] },
  { name: "日志文件", extensions: ["log"] },
  ...LANGUAGE_LIST.filter((meta) => meta.id !== "plaintext").map((meta) => ({
    name: meta.label,
    extensions: [...meta.extensions],
  })),
];

const ALL_SUPPORTED_EXTENSIONS: string[] = Array.from(
  new Set(LANGUAGE_LIST.flatMap((meta) => meta.extensions)),
);

const ALL_FILES_FILTER: DialogFilter = {
  name: "所有文件",
  extensions: ["*"],
};

/** 打开文件对话框过滤器：默认显示全部支持的文本与代码文件，同时保留单格式筛选 */
const OPEN_FILE_DIALOG_FILTERS: DialogFilter[] = [
  {
    name: "文本与代码文件",
    extensions: ALL_SUPPORTED_EXTENSIONS,
  },
  ...INDIVIDUAL_LANGUAGE_FILTERS,
  ALL_FILES_FILTER,
];

/** 保存/另存为对话框过滤器：默认纯文本 (*.txt)，其余语言格式各自独立可选 */
const SAVE_FILE_DIALOG_FILTERS: DialogFilter[] = [
  ...INDIVIDUAL_LANGUAGE_FILTERS,
  ALL_FILES_FILTER,
];

/** 判断当前是否运行于 Tauri 原生桌面容器环境 */
export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** 安全提取未知异常中的可读错误文本 */
export function extractErrorMessage(err: unknown): string {
  if (typeof err === "string") {
    return err;
  }
  if (err instanceof Error) {
    return err.message;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return "操作失败，发生未知错误";
}

/** 调用原生系统打开文件选择框（支持多选） */
export async function pickOpenFilePaths(): Promise<string[]> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面环境中打开本地文件");
  }
  const selected = await open({
    title: "打开文件",
    multiple: true,
    directory: false,
    filters: OPEN_FILE_DIALOG_FILTERS,
  });
  if (selected === null) {
    return [];
  }
  return Array.isArray(selected) ? selected : [selected];
}

/** 根据当前语言生成保存对话框过滤器列表（将当前语言置顶作为默认保存类型） */
function buildSaveDialogFilters(
  language?: SupportedLanguage,
): DialogFilter[] {
  if (!language || language === "plaintext") {
    return SAVE_FILE_DIALOG_FILTERS;
  }

  const meta = getLanguageMeta(language);
  const preferredFilter: DialogFilter = {
    name: meta.label,
    extensions: [...meta.extensions],
  };

  return [
    preferredFilter,
    ...INDIVIDUAL_LANGUAGE_FILTERS.filter((item) => item.name !== meta.label),
    ALL_FILES_FILTER,
  ];
}

/** 调用原生系统保存文件对话框 */
export async function pickSaveFilePath(
  defaultPath?: string,
  language?: SupportedLanguage,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面环境中保存本地文件");
  }
  return save({
    title: "另存为",
    defaultPath,
    filters: buildSaveDialogFilters(language),
  });
}

/** 获取应用启动时通过命令行传入的待打开本地文件路径列表 */
export async function getLaunchFilePaths(): Promise<string[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  try {
    const paths = await invoke<string[]>("get_launch_file_paths");
    return Array.isArray(paths) ? paths : [];
  } catch {
    return [];
  }
}

/** 订阅第二实例转发的文件打开请求事件，返回取消监听函数 */
export async function listenOpenFileRequest(
  handler: (paths: string[]) => void,
): Promise<() => void> {
  const unlisten = await listen<string[]>("open-file-request", (event) => {
    if (Array.isArray(event.payload)) {
      handler(event.payload);
    }
  });
  return unlisten;
}

/** 调用 Rust 后端读取本地 UTF-8 文本文件 */
export async function readTextFile(path: string): Promise<FileReadPayload> {
  if (!isTauriRuntime()) {
    throw new Error("当前运行环境不支持本地文件读取");
  }
  return invoke<FileReadPayload>("read_text_file", { path });
}

/** 调用 Rust 后端将文本内容写入本地文件 */
export async function writeTextFile(
  path: string,
  content: string,
  lineEnding: LineEnding,
): Promise<FileWriteResult> {
  if (!isTauriRuntime()) {
    throw new Error("当前运行环境不支持本地文件写入");
  }
  return invoke<FileWriteResult>("write_text_file", {
    path,
    content,
    lineEnding,
  });
}

/** 从 localStorage 同步读取缓存配置（供首帧初始化与浏览器模式使用） */
export function readLocalCachedSettings(): Partial<EditorSettings> | null {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    return parsed as Partial<EditorSettings>;
  } catch {
    return null;
  }
}

/** 将编辑器配置同步写入 localStorage 缓存 */
export function writeLocalCachedSettings(settings: EditorSettings): void {
  try {
    localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 忽略本地存储受限错误
  }
}

/** 加载本地持久化的编辑器设置 */
export async function loadAppSettings(): Promise<Partial<EditorSettings> | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<EditorSettings>("load_settings");
    } catch {
      return readLocalCachedSettings();
    }
  }
  return readLocalCachedSettings();
}

/** 将编辑器设置持久化至本地配置文件与缓存 */
export async function saveAppSettings(settings: EditorSettings): Promise<void> {
  writeLocalCachedSettings(settings);
  if (isTauriRuntime()) {
    await invoke<void>("save_settings", { settings });
  }
}

/** 读取本地文件关联的持久化富文本标记（不存在时返回空数组） */
export async function loadFileRichMarks(
  path: string,
): Promise<SerializedRichMark[]> {
  if (isTauriRuntime()) {
    try {
      const list = await invoke<SerializedRichMark[]>("load_file_rich_marks", {
        path,
      });
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }
  try {
    const raw = localStorage.getItem(LOCAL_MARKS_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return [];
    }
    const key = path.replace(/\\/g, "/").toLowerCase();
    const record = parsed as Record<string, unknown>;
    return Array.isArray(record[key])
      ? (record[key] as SerializedRichMark[])
      : [];
  } catch {
    return [];
  }
}

/** 保存或清除本地文件关联的富文本标记 */
export async function saveFileRichMarks(
  path: string,
  marks: SerializedRichMark[],
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>("save_file_rich_marks", { path, marks });
    return;
  }
  try {
    const raw = localStorage.getItem(LOCAL_MARKS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    const record: Record<string, SerializedRichMark[]> =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, SerializedRichMark[]>)
        : {};
    const key = path.replace(/\\/g, "/").toLowerCase();
    if (marks.length === 0) {
      delete record[key];
    } else {
      record[key] = marks;
    }
    localStorage.setItem(LOCAL_MARKS_KEY, JSON.stringify(record));
  } catch {
    // 非 Tauri 环境下忽略本地存储受限错误
  }
}
