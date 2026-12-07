use tauri::Manager;
use tauri_plugin_single_instance::init as single_instance_init;

mod commands;
mod error;

/// 聚焦唯一主窗口：仅在最小化或隐藏时才还原显示，避免正常窗口无谓闪烁
fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_minimized().unwrap_or(false) {
            let _ = window.unminimize();
        }
        if !window.is_visible().unwrap_or(true) {
            let _ = window.show();
        }
        let _ = window.set_focus();
    }
}

/// 注册 Tauri 插件与原生文件读写、配置持久化命令
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(commands::fs_ops::LaunchFileQueue::default())
        // 单实例插件必须最先注册：后续实例立即退出并把启动参数转发给首实例
        .plugin(single_instance_init(|app, args, cwd| {
            commands::fs_ops::handle_second_instance_args(app, args, &cwd);
            focus_main_window(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            commands::fs_ops::seed_initial_launch_files(app.handle());
            // 运行时显式设置主窗口图标，避免标题栏与任务栏沿用旧图标缓存
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_icon(tauri::include_image!("icons/128x128.png"));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::fs_ops::get_launch_file_paths,
            commands::fs_ops::read_text_file,
            commands::fs_ops::write_text_file,
            commands::config_ops::load_settings,
            commands::config_ops::save_settings,
            commands::config_ops::load_file_rich_marks,
            commands::config_ops::save_file_rich_marks,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
