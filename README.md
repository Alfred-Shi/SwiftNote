# SwiftNote

基于 **Tauri v2 + React + TypeScript + CodeMirror 6** 构建的轻量级桌面文本与代码编辑器，支持单实例多标签页打开、免安装绿色单文件运行以及 Windows 安装包分发。

## 核心功能

- **单实例窗口与多标签页管理**
  - 基于 `tauri-plugin-single-instance` 实现单实例机制：应用已运行状态下，通过桌面双击、文件管理器双击或命令行传参打开文件时，不创建新窗口，直接在唯一主窗口中新增标签页加载（若文件已打开则直接跳转至对应标签页），自动还原最小化窗口并聚焦编辑区。
  - 支持多标签页切换、标签中键/按钮关闭、关闭未保存更改拦截提示与窗口拖拽打开文件。
- **本地文件读写与格式选择**
  - 支持读取与保存 UTF-8 文本文件（单文件大小上限 50 MB），自动识别并保留原有 `LF` / `CRLF` 行尾序列。
  - 保存与另存为对话框默认导出 `*.txt`，并支持在下拉列表中单独选择各语言对应的独立文件扩展名。
- **语法高亮与代码格式化**
  - 内置 21 种语言模式：Plain Text（`.txt` / `.log`）以及 JSON、JavaScript、TypeScript、Java、Python、SQL、YAML、HTML、XML、CSS、Markdown、C/C++、C#、Kotlin、Go、Rust、PHP、Shell/Bash、PowerShell、TOML/INI 共 20 种代码语法高亮。
  - 集成 Prettier，支持通过工具栏按钮或 `Shift + Alt + F` 对支持格式化的文档（JSON、JS/TS、HTML、CSS、Markdown、YAML 等）一键排版。
- **阅读优化与轻量批注**
  - **阅读排版**：纯文本与 Markdown 模式自动切换微软雅黑等阅读字体并优化字符间距；支持 `1.` 有序列表回车自动续号、`Tab` 缩进分级（`1.1.`）及行号重排。
  - **富文本标记**：支持为选中文本设置**加粗**（`Ctrl + B`）和**自定义字体颜色**，兼容亮/暗色主题与撤销重做。
  - **左侧重要行红点**：点击行号右侧区域可打上或取消红点标记，复用原有左侧栏宽度（不撑宽边栏），红点随文本增删行自动跟随移动并支持撤销重做。
  - **标记持久化**：已保存文件的加粗、字体颜色与红点标记保存在本地配置目录 `rich_marks.json` 中，重新打开文件自动恢复。
- **查找与替换**
  - 支持普通匹配、扩展转义（`\n`、`\t`）与正则表达式匹配，支持区分大小写、全字匹配、循环查找与一键全部替换。
- **主题与个性化配置**
  - 支持亮色 / 暗色主题切换，提供两种启动主题策略（每次默认亮色启动 / 记住上次关闭前主题）。
  - 支持字号缩放（`10px - 32px`，支持 `Ctrl + 滚轮`）、自动换行开关与 Tab 缩进宽度（2 或 4 空格）切换，设置自动持久化至 `settings.json`。

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + N` | 新建空白标签页 |
| `Ctrl + O` | 打开本地文件 |
| `Ctrl + S` | 保存当前文件 |
| `Ctrl + Shift + S` | 另存为 |
| `Ctrl + W` | 关闭当前标签页 |
| `Ctrl + Z` / `Ctrl + Y` | 撤销 / 重做 |
| `Ctrl + B` | 切换选中文本加粗 |
| `Ctrl + F` | 打开查找面板 |
| `Ctrl + H` | 打开查找与替换面板 |
| `F3` / `Shift + F3` | 跳转到下一个 / 上一个匹配项 |
| `Esc` | 关闭查找替换面板 |
| `Shift + Alt + F` | 格式化当前文档 |
| `Ctrl + =` / `Ctrl + -` / `Ctrl + 0` | 放大 / 缩小 / 重置字号（支持 `Ctrl + 滚轮`） |

## 技术栈

- **桌面宿主**：Tauri v2（Rust）、`tauri-plugin-single-instance`、`tauri-plugin-dialog`、`tauri-plugin-opener`
- **前端框架**：React 18、TypeScript、Vite、Tailwind CSS v4、Zustand、Lucide Icons
- **编辑引擎**：CodeMirror 6、Prettier

## 开发与打包

### 环境要求

- Node.js 与 npm
- Rust 工具链（Cargo / rustc）
- Windows 平台运行依赖 Microsoft Edge WebView2 运行时（Windows 11 及多数 Windows 10 已系统自带；NSIS 安装包已配置 `downloadBootstrapper` 自动引导安装）

### 安装依赖与本地开发

```powershell
npm install
npm run tauri dev
```

### 仅构建前端资源

```powershell
npm run build
```

### 打包 NSIS 安装包（含系统文件关联）

基于 `src-tauri/tauri.conf.json` 中的 `nsis` 目标与 `fileAssociations` 配置生成安装程序：

```powershell
npm run tauri build
```

安装包输出目录位于 `src-tauri/target/release/bundle/nsis/`。

### 打包免安装单文件绿色版（Windows）

跳过安装程序构建，直接编译为可独立运行的单文件可执行程序：

```powershell
npm run tauri build -- --no-bundle
```

单文件产物位于 `src-tauri/target/release/swiftnote.exe`，复制到任意目录即可双击运行。应用配置与文件标记数据默认存储在 `%APPDATA%\com.swiftnote.app` 目录下。

## 目录结构

```text
SwiftNote/
├── public/                 # 应用静态图标资源
├── src/
│   ├── components/         # 工具栏、标签栏、状态栏、查找替换面板及弹窗组件
│   ├── editor/             # CodeMirror 6 扩展、语言高亮、富文本/红点标记、主题配置
│   ├── hooks/              # 文件操作、全局快捷键、单实例/拖拽打开与设置持久化
│   ├── store/              # Zustand 编辑状态与设置状态仓库
│   ├── styles/             # 全局样式与编辑器边栏红点槽布局样式
│   ├── types/              # TypeScript 类型定义
│   └── utils/              # Tauri 桥接封装（含独立保存类型过滤）与格式化工具
└── src-tauri/
    ├── capabilities/       # Tauri 窗口权限配置
    ├── icons/              # 桌面端全套应用图标
    ├── tauri.conf.json     # 应用标识、窗口参数、NSIS 打包与文件关联配置
    └── src/
        ├── commands/       # 文件读写、启动/单实例队列与配置/标记持久化命令
        └── lib.rs          # 单实例插件、窗口焦点/图标初始化与命令注册
```
