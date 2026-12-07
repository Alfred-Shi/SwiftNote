use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use tauri::Manager;
use crate::error::AppError;

/// 本地持久化编辑器配置结构
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EditorSettings {
    pub font_size: u8,
    pub word_wrap: bool,
    pub tab_size: u8,
    pub theme: String,
    pub theme_startup_mode: String,
}

impl Default for EditorSettings {
    fn default() -> Self {
        Self {
            font_size: 14,
            word_wrap: true,
            tab_size: 4,
            // 默认首次启动使用亮色主题，并开启记住上次主题模式
            theme: "light".to_string(),
            theme_startup_mode: "remember".to_string(),
        }
    }
}

impl EditorSettings {
    /// 对配置字段执行安全边界清洗，防止配置文件被外部篡改导致异常
    pub fn sanitize(self) -> Self {
        Self {
            font_size: self.font_size.clamp(10, 32),
            word_wrap: self.word_wrap,
            tab_size: if self.tab_size == 2 { 2 } else { 4 },
            theme: if self.theme == "dark" {
                "dark".to_string()
            } else {
                "light".to_string()
            },
            theme_startup_mode: if self.theme_startup_mode == "always-light" {
                "always-light".to_string()
            } else {
                "remember".to_string()
            },
        }
    }
}

/// 解析应用配置目录中的 settings.json 文件路径
fn resolve_config_path(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|err| AppError::Config(err.to_string()))?;
    Ok(config_dir.join("settings.json"))
}

/// 读取本地配置文件，文件不存在或格式损坏时安全回退默认配置
#[tauri::command]
pub fn load_settings(app: tauri::AppHandle) -> Result<EditorSettings, AppError> {
    let config_path = resolve_config_path(&app)?;
    if !config_path.exists() {
        return Ok(EditorSettings::default());
    }

    let raw = fs::read_to_string(&config_path)
        .map_err(|err| AppError::Config(format!("读取设置文件失败 ({err})")))?;

    match serde_json::from_str::<EditorSettings>(&raw) {
        Ok(parsed) => Ok(parsed.sanitize()),
        Err(_) => Ok(EditorSettings::default()),
    }
}

/// 将编辑器配置持久化保存到本地 JSON 文件
#[tauri::command]
pub fn save_settings(app: tauri::AppHandle, settings: EditorSettings) -> Result<(), AppError> {
    let config_path = resolve_config_path(&app)?;
    if let Some(parent) = config_path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|err| AppError::Config(format!("创建配置目录失败 ({err})")))?;
        }
    }

    let sanitized = settings.sanitize();
    let json = serde_json::to_string_pretty(&sanitized)
        .map_err(|err| AppError::Config(format!("序列化配置失败 ({err})")))?;

    fs::write(&config_path, json.as_bytes())
        .map_err(|err| AppError::Config(format!("写入设置文件失败 ({err})")))?;

    Ok(())
}

/// 单个文件的富文本标记记录（加粗 / 字体颜色）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RichMarkEntry {
    pub from: usize,
    pub to: usize,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// 归一化本地文件路径键，兼容斜杠方向与 Windows 盘符大小写
fn normalize_path_key(path: &str) -> String {
    path.replace('\\', "/").to_lowercase()
}

/// 解析应用配置目录中的 rich_marks.json 路径
fn resolve_marks_path(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|err| AppError::Config(err.to_string()))?;
    Ok(config_dir.join("rich_marks.json"))
}

/// 读取全量标记索引表，文件不存在或格式损坏时返回空表
fn read_marks_map(marks_path: &PathBuf) -> Result<HashMap<String, Vec<RichMarkEntry>>, AppError> {
    if !marks_path.exists() {
        return Ok(HashMap::new());
    }
    let raw = fs::read_to_string(marks_path)
        .map_err(|err| AppError::Config(format!("读取富文本标记索引失败 ({err})")))?;
    Ok(serde_json::from_str::<HashMap<String, Vec<RichMarkEntry>>>(&raw).unwrap_or_default())
}

/// 读取指定本地文件关联的持久化富文本标记列表
#[tauri::command]
pub fn load_file_rich_marks(
    app: tauri::AppHandle,
    path: String,
) -> Result<Vec<RichMarkEntry>, AppError> {
    let marks_path = resolve_marks_path(&app)?;
    let map = read_marks_map(&marks_path)?;
    let key = normalize_path_key(&path);
    Ok(map.get(&key).cloned().unwrap_or_default())
}

/// 保存或清理指定本地文件关联的持久化富文本标记列表
#[tauri::command]
pub fn save_file_rich_marks(
    app: tauri::AppHandle,
    path: String,
    marks: Vec<RichMarkEntry>,
) -> Result<(), AppError> {
    let marks_path = resolve_marks_path(&app)?;
    if let Some(parent) = marks_path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|err| AppError::Config(format!("创建配置目录失败 ({err})")))?;
        }
    }

    let mut map = read_marks_map(&marks_path)?;
    let key = normalize_path_key(&path);
    if marks.is_empty() {
        map.remove(&key);
    } else {
        map.insert(key, marks);
    }

    let json = serde_json::to_string_pretty(&map)
        .map_err(|err| AppError::Config(format!("序列化富文本标记失败 ({err})")))?;
    fs::write(&marks_path, json.as_bytes())
        .map_err(|err| AppError::Config(format!("写入富文本标记文件失败 ({err})")))?;

    Ok(())
}
