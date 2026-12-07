fn main() {
    // 监听图标文件变更，确保替换图标后重新嵌入 Windows 资源
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/128x128.png");
    tauri_build::build()
}
