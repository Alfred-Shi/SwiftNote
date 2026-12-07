use std::io::ErrorKind;
use serde::Serialize;
use thiserror::Error;

/// 应用后端统一错误类型，序列化为可读中文提示返回给前端
#[derive(Debug, Error)]
pub enum AppError {
    #[error("文件不存在: {0}")]
    NotFound(String),

    #[error("无权限访问该文件: {0}")]
    PermissionDenied(String),

    #[error("无法将文件夹作为文本文件打开: {0}")]
    IsDirectory(String),

    #[error("文件体积过大（约 {0} MB），当前最大支持 50 MB")]
    FileTooLarge(u64),

    #[error("不支持的文件编码（非 UTF-8 文本或二进制文件）: {0}")]
    InvalidUtf8(String),

    #[error("文件读写失败: {0}")]
    Io(String),

    #[error("配置文件读写失败: {0}")]
    Config(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

impl AppError {
    /// 将标准库 IO 错误转换为语义明确的中文应用错误
    pub fn from_io_error(err: std::io::Error, target: &str) -> Self {
        match err.kind() {
            ErrorKind::NotFound => AppError::NotFound(target.to_string()),
            ErrorKind::PermissionDenied => AppError::PermissionDenied(target.to_string()),
            _ => AppError::Io(format!("{target} ({err})")),
        }
    }
}
