import { getActiveEditorView } from "../editor/editorInstance";
import {
  detectLanguageByFileName,
  getLanguageMeta,
} from "../editor/languages";
import { serializeRichMarks } from "../editor/richMarks";
import { normalizeFilePath, useEditorStore } from "../store/useEditorStore";
import {
  extractErrorMessage,
  loadFileRichMarks,
  pickOpenFilePaths,
  pickSaveFilePath,
  readTextFile,
  saveFileRichMarks,
  writeTextFile,
} from "../utils/tauriBridge";

/** 读取指定标签最新待保存的富文本标记列表 */
function getLatestTabMarks(tabId: string) {
  const state = useEditorStore.getState();
  if (tabId === state.activeTabId) {
    const view = getActiveEditorView();
    if (view) {
      return serializeRichMarks(view.state);
    }
  }
  return state.tabs.find((t) => t.id === tabId)?.marks ?? [];
}

/** 串行化文件打开队列，防止并发双击或连续事件触发时重复打开同一文件 */
let openFileQueue: Promise<unknown> = Promise.resolve();

/** 在下一渲染帧把输入焦点稳定切换至激活编辑区 */
function focusActiveEditorNextFrame(): void {
  requestAnimationFrame(() => {
    getActiveEditorView()?.focus();
  });
}

/** 串行执行单个本地文件读取并在标签页中打开（已打开则直接激活对应标签） */
async function openFileByPathInternal(filePath: string): Promise<boolean> {
  const store = useEditorStore.getState();
  const targetNorm = normalizeFilePath(filePath);
  const existing = store.tabs.find(
    (tab) =>
      tab.filePath !== null && normalizeFilePath(tab.filePath) === targetNorm,
  );

  if (existing) {
    store.setActiveTab(existing.id);
    focusActiveEditorNextFrame();
    return true;
  }

  try {
    const [payload, marks] = await Promise.all([
      readTextFile(filePath),
      loadFileRichMarks(filePath),
    ]);
    const language = detectLanguageByFileName(payload.fileName);
    useEditorStore.getState().openFileInTab(payload, language, marks);
    focusActiveEditorNextFrame();
    return true;
  } catch (err) {
    useEditorStore.getState().pushToast("error", extractErrorMessage(err));
    return false;
  }
}

/** 根据本地文件路径读取文本并在唯一主窗口的标签页中打开 */
export function openFileByPath(filePath: string): Promise<boolean> {
  const task = openFileQueue.then(
    () => openFileByPathInternal(filePath),
    () => openFileByPathInternal(filePath),
  );
  openFileQueue = task;
  return task;
}

/** 弹出系统打开文件对话框并打开选中的一个或多个文件 */
export async function openFilesFromDialog(): Promise<void> {
  try {
    const paths = await pickOpenFilePaths();
    for (const filePath of paths) {
      await openFileByPath(filePath);
    }
  } catch (err) {
    useEditorStore.getState().pushToast("error", extractErrorMessage(err));
  }
}

/** 根据标签当前选定语言推导另存为对话框的默认文件路径与扩展名 */
function resolveDefaultSaveTarget(
  filePath: string | null,
  title: string,
  language: ReturnType<typeof getLanguageMeta>["id"],
): string {
  const meta = getLanguageMeta(language);
  const defaultExt = meta.extensions[0] ?? "txt";

  if (!filePath) {
    return `${title}.${defaultExt}`;
  }

  // 若已有路径的扩展名已匹配当前选定语言，则保留原后缀（如 .pyw / .tsx）
  const lastSlash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  const fileName = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath;
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex >= 0 && dotIndex < fileName.length - 1) {
    const currentExt = fileName.slice(dotIndex + 1).toLowerCase();
    if (meta.extensions.includes(currentExt)) {
      return filePath;
    }
    if (dotIndex > 0) {
      const dir = lastSlash >= 0 ? filePath.slice(0, lastSlash + 1) : "";
      return `${dir}${fileName.slice(0, dotIndex)}.${defaultExt}`;
    }
  }

  return `${filePath}.${defaultExt}`;
}

/** 将指定标签另存为新的本地文件 */
export async function saveTabAs(tabId: string): Promise<boolean> {
  const tab = useEditorStore.getState().tabs.find((t) => t.id === tabId);
  if (!tab) {
    return false;
  }

  try {
    const defaultTarget = resolveDefaultSaveTarget(
      tab.filePath,
      tab.title,
      tab.language,
    );
    const selectedPath = await pickSaveFilePath(defaultTarget, tab.language);
    if (!selectedPath) {
      return false;
    }

    const res = await writeTextFile(selectedPath, tab.content, tab.lineEnding);
    const latestMarks = getLatestTabMarks(tabId);
    useEditorStore.getState().updateTabMarks(tabId, latestMarks);
    await saveFileRichMarks(res.filePath, latestMarks).catch(() => {});

    const detectedLang = detectLanguageByFileName(res.fileName);
    const nextLang =
      tab.language === "plaintext" || detectedLang !== "plaintext"
        ? detectedLang
        : tab.language;

    useEditorStore
      .getState()
      .markTabSaved(tabId, res.filePath, res.fileName, nextLang);
    useEditorStore.getState().pushToast("success", `已保存 ${res.fileName}`);
    return true;
  } catch (err) {
    useEditorStore.getState().pushToast("error", extractErrorMessage(err));
    return false;
  }
}

/** 保存指定标签：已有路径直接覆写，未命名文件自动转入另存为流程 */
export async function saveTabById(tabId: string): Promise<boolean> {
  const tab = useEditorStore.getState().tabs.find((t) => t.id === tabId);
  if (!tab) {
    return false;
  }

  if (!tab.filePath) {
    return saveTabAs(tabId);
  }

  try {
    const res = await writeTextFile(tab.filePath, tab.content, tab.lineEnding);
    const latestMarks = getLatestTabMarks(tabId);
    useEditorStore.getState().updateTabMarks(tabId, latestMarks);
    await saveFileRichMarks(res.filePath, latestMarks).catch(() => {});

    useEditorStore.getState().markTabSaved(tabId, res.filePath, res.fileName);
    useEditorStore.getState().pushToast("success", `已保存 ${res.fileName}`);
    return true;
  } catch (err) {
    useEditorStore.getState().pushToast("error", extractErrorMessage(err));
    return false;
  }
}

/** 保存当前激活的标签页 */
export async function saveActiveTab(): Promise<boolean> {
  const activeTabId = useEditorStore.getState().activeTabId;
  return saveTabById(activeTabId);
}

/** 另存为当前激活的标签页 */
export async function saveActiveTabAs(): Promise<boolean> {
  const activeTabId = useEditorStore.getState().activeTabId;
  return saveTabAs(activeTabId);
}
