use std::collections::HashSet;
use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use serde::Serialize;
use tauri::{Emitter, Manager};
use crate::error::AppError;

/// 单文件最大允许读取体积（50 MB）
const MAX_FILE_SIZE_BYTES: u64 = 50 * 1024 * 1024;

/// 读取文本文件返回给前端的数据结构
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReadPayload {
    pub file_path: String,
    pub file_name: String,
    pub content: String,
    pub encoding: String,
    pub line_ending: String,
}

/// 写入文本文件返回给前端的数据结构
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileWriteResult {
    pub file_path: String,
    pub file_name: String,
}

/// 从路径中提取文件名，提取失败时回退使用原始路径
fn extract_file_name(path: &Path, fallback: &str) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| fallback.to_string())
}

/// 启动与第二实例待打开文件队列状态（防止前端监听未就绪前丢弃打开请求）
#[derive(Default)]
pub struct LaunchFileQueue {
    inner: Mutex<LaunchFileState>,
}

#[derive(Default)]
struct LaunchFileState {
    frontend_ready: bool,
    pending_paths: Vec<String>,
}

/// 生成用于去重的路径键（兼容 Windows 盘符大小写与斜杠方向差异）
fn dedup_path_key(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").to_lowercase()
}

/// 从命令行参数列表解析本地文件路径（统一跳过第 0 个程序自身参数并过滤无效项）
pub fn collect_cli_file_paths<I>(args: I, cwd: &Path) -> Vec<String>
where
    I: IntoIterator,
    I::Item: AsRef<OsStr>,
{
    let current_exe_key = std::env::current_exe()
        .ok()
        .map(|exe| dedup_path_key(&exe));
    let mut seen = HashSet::new();
    let mut paths = Vec::new();

    for arg in args.into_iter().skip(1) {
        let raw = arg.as_ref().to_string_lossy();
        // 跳过空参数与命令行开关标志
        if raw.is_empty() || raw.starts_with('-') {
            continue;
        }
        let path = PathBuf::from(arg.as_ref());
        let resolved = if path.is_relative() {
            cwd.join(path)
        } else {
            path
        };
        if !resolved.is_file() {
            continue;
        }
        let key = dedup_path_key(&resolved);
        // 双重保险：忽略可执行文件自身路径
        if current_exe_key.as_deref() == Some(key.as_str()) {
            continue;
        }
        if seen.insert(key) {
            paths.push(resolved.to_string_lossy().into_owned());
        }
    }
    paths
}

/// 向待打开队列按序追加未重复的本地文件路径
fn append_unique_paths(target: &mut Vec<String>, paths: Vec<String>) {
    for path in paths {
        let key = dedup_path_key(Path::new(&path));
        if !target
            .iter()
            .any(|existing| dedup_path_key(Path::new(existing)) == key)
        {
            target.push(path);
        }
    }
}

/// 将首实例冷启动命令行参数写入待打开队列
pub fn seed_initial_launch_files(app: &tauri::AppHandle) {
    let cwd = std::env::current_dir().unwrap_or_default();
    let initial = collect_cli_file_paths(std::env::args_os(), &cwd);
    if initial.is_empty() {
        return;
    }
    let queue = app.state::<LaunchFileQueue>();
    if let Ok(mut state) = queue.inner.lock() {
        append_unique_paths(&mut state.pending_paths, initial);
    }
}

/// 处理后续实例传入的命令行参数：前端已就绪则直接推送事件，否则暂存至启动队列
pub fn handle_second_instance_args(app: &tauri::AppHandle, args: Vec<String>, cwd: &str) {
    let paths = collect_cli_file_paths(args, Path::new(cwd));
    if paths.is_empty() {
        return;
    }

    let should_emit = {
        let queue = app.state::<LaunchFileQueue>();
        if let Ok(mut state) = queue.inner.lock() {
            if state.frontend_ready {
                true
            } else {
                append_unique_paths(&mut state.pending_paths, paths.clone());
                false
            }
        } else {
            true
        }
    };

    if should_emit {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.emit("open-file-request", paths);
        }
    }
}

/// 标记前端监听已就绪并一次性取出启动阶段积压的待打开文件路径列表
#[tauri::command]
pub fn get_launch_file_paths(queue: tauri::State<'_, LaunchFileQueue>) -> Vec<String> {
    if let Ok(mut state) = queue.inner.lock() {
        state.frontend_ready = true;
        return std::mem::take(&mut state.pending_paths);
    }
    Vec::new()
}

/// 读取本地 UTF-8 文本文件，执行大小、目录及二进制安全校验
#[tauri::command]
pub fn read_text_file(path: String) -> Result<FileReadPayload, AppError> {
    let file_path = Path::new(&path);
    let file_name = extract_file_name(file_path, &path);

    let metadata = fs::metadata(file_path).map_err(|err| AppError::from_io_error(err, &path))?;

    if metadata.is_dir() {
        return Err(AppError::IsDirectory(path));
    }

    let file_size = metadata.len();
    if file_size > MAX_FILE_SIZE_BYTES {
        let size_mb = file_size.div_ceil(1024 * 1024);
        return Err(AppError::FileTooLarge(size_mb));
    }

    let bytes = fs::read(file_path).map_err(|err| AppError::from_io_error(err, &path))?;

    // 检查前 8KB 是否包含空字节，防止误将二进制文件当作文本加载
    if bytes.iter().take(8192).any(|&b| b == 0) {
        return Err(AppError::InvalidUtf8(file_name));
    }

    let text = String::from_utf8(bytes).map_err(|_| AppError::InvalidUtf8(file_name.clone()))?;

    // 剥离可能存在的 UTF-8 BOM 头
    let clean_text = text.strip_prefix('\u{FEFF}').unwrap_or(&text);
    let line_ending = if clean_text.contains("\r\n") {
        "CRLF"
    } else {
        "LF"
    };

    // 将换行符统一为 LF 供 CodeMirror 6 内部文档模型使用
    let normalized_content = clean_text.replace("\r\n", "\n");

    Ok(FileReadPayload {
        file_path: path,
        file_name,
        content: normalized_content,
        encoding: "UTF-8".to_string(),
        line_ending: line_ending.to_string(),
    })
}

/// 将文本内容按指定行尾序列写入本地 UTF-8 文件
#[tauri::command]
pub fn write_text_file(
    path: String,
    content: String,
    line_ending: Option<String>,
) -> Result<FileWriteResult, AppError> {
    let file_path = Path::new(&path);
    let file_name = extract_file_name(file_path, &path);

    if let Some(parent) = file_path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|err| AppError::from_io_error(err, &path))?;
        }
    }

    // 先归一化为 LF，再按原文件或指定行尾格式输出
    let lf_content = content.replace("\r\n", "\n");
    let final_content = if line_ending.as_deref() == Some("CRLF") {
        lf_content.replace('\n', "\r\n")
    } else {
        lf_content
    };

    fs::write(file_path, final_content.as_bytes())
        .map_err(|err| AppError::from_io_error(err, &path))?;

    Ok(FileWriteResult {
        file_path: path,
        file_name,
    })
}
